(function defineSettlementClock(WIS) {
  'use strict';
  WIS.Simulation=WIS.Simulation||{};
  // Public times, receipts and saves stay in seconds. Do arithmetic on integer
  // microseconds only when both inputs and the result round-trip losslessly.
  // In particular, never snap a legacy balance or an event cutoff to a tick.
  const scale=1e6;
  function ticks(seconds) {
    const n=Math.round(seconds*scale);
    return Number.isSafeInteger(n)&&n/scale===seconds?n:NaN;
  }
  function seconds(n,fallback) {
    return Number.isSafeInteger(n)&&ticks(n/scale)===n?n/scale:fallback;
  }
  function add(a,b) { return seconds(ticks(a)+ticks(b),a+b); }
  function subtract(a,b) { return seconds(ticks(a)-ticks(b),a-b); }

  // This remainder belongs only to the lifetime display statistic. Never
  // feed it to a timer, an income window, a payment or a recovery segment.
  const largeTotal=Number.MAX_SAFE_INTEGER/scale;
  function validElapsedCarry(runtime) {
    const carry=runtime.elapsedCarrySeconds, total=runtime.totalElapsedSeconds;
    return carry===undefined || (Number.isFinite(total)&&total>=largeTotal&&
      Number.isFinite(carry)&&Math.abs(carry)<=Number.EPSILON*total);
  }
  function addElapsed(target,delta,source=target,live=false) {
    const total=source.totalElapsedSeconds;
    if(total<largeTotal) {
      target.totalElapsedSeconds=live?add(total,delta):total+delta;
      return;
    }
    const rt=target.core.runtime;
    const increment=delta+(source.core.runtime.elapsedCarrySeconds||0);
    const sum=total+increment;
    // Fast two-sum, with the larger magnitude first. Only the error from
    // the last rounding survives. A cold load resumes the exact same sum.
    const error=Math.abs(increment)>total?(increment-sum)+total:(total-sum)+increment;
    target.totalElapsedSeconds=sum;
    if(error)rt.elapsedCarrySeconds=error;
    else delete rt.elapsedCarrySeconds;
  }
  function multiply(time,rate) {
    return seconds(ticks(time)*rate,time*rate);
  }
  function divide(time,rate) {
    return seconds(ticks(time)/rate,time/rate);
  }
  function remaining(cadence,elapsed,period,epsilon) {
    const left=subtract(cadence,elapsed);
    if(left>epsilon)return left;
    const tail=seconds((-ticks(left))%ticks(period),(-left)%period);
    return Math.abs(tail)<epsilon||Math.abs(tail-period)<epsilon?period:subtract(period,tail);
  }
  function phasePeriod(){
    const rule=WIS.Core.Config.fixedSettlement;
    return rule.version>=7?rule.phasePeriodSeconds:rule.discreteCadenceSeconds;
  }
  // Derive the next income and automation edge from the saved phase. An
  // action, a save and a compensation cutoff must never restart this grid.
  function liveIncome(runtime,part) {
    const rule=WIS.Core.Config?.fixedSettlement;
    return rule?.version>=7 &&
      !runtime?.legacyPricing && !part?.legacyPricing &&
      !runtime?.halfSecondPricing && !part?.halfSecondPricing;
  }
  function incomeRemaining(cadence,runtime,part) {
    if(!liveIncome(runtime,part))return cadence;
    const rule=WIS.Core.Config.fixedSettlement,step=rule.discreteCadenceSeconds;
    return Math.min(cadence,remaining(step,subtract(phasePeriod(),cadence),step,1e-10));
  }
  function supportedRule(rule) {
    return Number.isInteger(rule)&&rule>=4&&rule<=WIS.Core.Config.fixedSettlement.version;
  }
  // Preserve the price of an admitted V6 interval until it is consumed.
  function carryPricing(part,rule) {
    if(part.halfSecondPricing!==undefined&&
       (rule!==7||part.halfSecondPricing!==true||part.source!=='online'||part.legacyPricing))
      throw Error('旧半秒计价片段无效');
    if(part.source!=='online')return {};
    if(part.legacyPricing||rule===5&&WIS.Core.Config.fixedSettlement.version>=6)return {legacyPricing:true};
    if(part.halfSecondPricing||rule===6&&WIS.Core.Config.fixedSettlement.version>=7)return {halfSecondPricing:true};
    return {};
  }
  function restorePart(part,rule) {
    const flags=carryPricing(part,rule);
    if(!flags.legacyPricing&&!flags.halfSecondPricing)return part;
    // Match normalizeTimeLedger's field order on the very first export.
    const {compensationEligible,...rest}=part;
    return {...rest,...flags,compensationEligible};
  }
  // A partial old tick already earned its prefix. Translate only its
  // remaining phase, never its credited time or an input reservation.
  function restorePhase(value,rule) {
    if(value==null)return value;
    const period=phasePeriod();
    const legacy=rule<5, limit=legacy?0.1:period;
    if(!Number.isFinite(value)||value<0||value>limit)throw Error('结算节拍剩余时间非法');
    return legacy&&value>0 ? add(value,subtract(period,limit)) : value;
  }
  // V5 already used a half-second outer period. Keep the old source pricing
  // only for its unfinished phase and pre-existing online FIFO entries.
  function inheritPricing(runtime,rule) {
    const period=phasePeriod();
    if(runtime.legacyPricing!=null && runtime.legacyPricing!==true)throw Error("无效的旧节拍标记");
    const partial=runtime.onlineCadenceRemaining>0&&runtime.onlineCadenceRemaining<period;
    if(runtime.halfSecondPricing!==undefined&&
       (rule!==7||runtime.halfSecondPricing!==true||!partial||runtime.legacyPricing))
      throw Error("旧半秒计价相位无效");
    if(partial&&rule===5&&WIS.Core.Config.fixedSettlement.version>=6)runtime.legacyPricing=true;
    if(partial&&rule===6&&WIS.Core.Config.fixedSettlement.version>=7&&!runtime.legacyPricing)runtime.halfSecondPricing=true;
    if(runtime.incomeWindow!==undefined){
      if(rule!==6&&rule!==7)throw Error("旧规则不支持分拍计价");
      WIS.Simulation.FixedSources.validateWindow(runtime);
    }
    const ledger=runtime.timeLedger;
    if(ledger?.pendingContinuousTime?.length)
      ledger.pendingContinuousTime=ledger.pendingContinuousTime.map(part=>restorePart(part,rule));
  }
  function balanceWindow(elapsed,remaining){
    const interval=WIS.Core.Config.fixedSettlement.balanceIntervalSeconds;
    if(!Number.isFinite(elapsed)||!Number.isFinite(remaining)||elapsed<=0||remaining<=0)return 0;
    if(elapsed>=remaining)return remaining;
    const period=phasePeriod();
    const start=subtract(period,remaining),end=add(start,elapsed);
    const integral=Number.isSafeInteger(ticks(end))?Math.floor(ticks(end)/ticks(interval)):Math.floor(end/interval);
    return Math.max(0,Math.min(elapsed,subtract(multiply(interval,integral),start)));
  }
  WIS.Simulation.SettlementClock=Object.freeze({exactMicros:t=>Number.isSafeInteger(ticks(t)),phasePeriod,inheritPricing,liveIncome,incomeRemaining,supportedRule,carryPricing,restorePart,balanceWindow,add,addElapsed,validElapsedCarry,subtract,multiply,divide,remaining,restorePhase,
    nextWindow(available,cadence,barrier=false){
     if(!Number.isFinite(available)||available<0||!(cadence>0)||!Number.isFinite(cadence))throw Error('经济时间非法');
     return available>=cadence?cadence:barrier||cadence-available<=1e-10?available:0;
    }
   });
}(window.WIS));
