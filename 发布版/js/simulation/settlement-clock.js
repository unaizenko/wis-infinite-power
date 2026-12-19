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
  // A partial old tick already earned its prefix. Translate only its
  // remaining phase, never its credited time or an input reservation.
  function restorePhase(value,rule) {
    if(value==null)return value;
    const period=WIS.Core.Config.fixedSettlement.discreteCadenceSeconds;
    const legacy=rule<5, limit=legacy?0.1:period;
    if(!Number.isFinite(value)||value<0||value>limit)throw Error('结算节拍剩余时间非法');
    return legacy&&value>0 ? add(value,subtract(period,limit)) : value;
  }
  // V5 already used a half-second outer period. Keep the old source pricing
  // only for its unfinished phase and pre-existing online FIFO entries.
  function inheritPricing(runtime,rule) {
    const period=WIS.Core.Config.fixedSettlement.discreteCadenceSeconds;
    if(runtime.legacyPricing!=null && runtime.legacyPricing!==true)throw Error("无效的旧节拍标记");
    if(runtime.incomeWindow!==undefined){
      if(rule!==6)throw Error("旧规则不支持分拍计价");
      WIS.Simulation.FixedSources.validateWindow(runtime);
    }
    if(rule!==5 || WIS.Core.Config.fixedSettlement.version<6)return;
    if(runtime.onlineCadenceRemaining>0 && runtime.onlineCadenceRemaining<period)runtime.legacyPricing=true;
    for(const part of runtime.timeLedger?.pendingContinuousTime||[])if(part.source==="online")part.legacyPricing=true;
  }
  function balanceWindow(elapsed,remaining){
    const interval=WIS.Core.Config.fixedSettlement.balanceIntervalSeconds;
    if(!Number.isFinite(elapsed)||!Number.isFinite(remaining)||elapsed<=0||remaining<=0)return 0;
    if(elapsed>=remaining)return remaining;
    const period=WIS.Core.Config.fixedSettlement.discreteCadenceSeconds;
    const start=subtract(period,remaining),end=add(start,elapsed);
    const integral=Number.isSafeInteger(ticks(end))?Math.floor(ticks(end)/ticks(interval)):Math.floor(end/interval);
    return Math.max(0,Math.min(elapsed,subtract(multiply(interval,integral),start)));
  }
  WIS.Simulation.SettlementClock=Object.freeze({inheritPricing,balanceWindow,add,subtract,multiply,divide,remaining,restorePhase,
    nextWindow(available,cadence,barrier=false){
     if(!Number.isFinite(available)||available<0||!(cadence>0)||!Number.isFinite(cadence))throw Error('经济时间非法');
     return available>=cadence?cadence:barrier||cadence-available<=1e-10?available:0;
    }
   });
}(window.WIS));
