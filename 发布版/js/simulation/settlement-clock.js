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
  WIS.Simulation.SettlementClock=Object.freeze({add,subtract,multiply,divide,remaining,restorePhase,
    nextWindow(available,cadence,barrier=false){
     if(!Number.isFinite(available)||available<0||!(cadence>0)||!Number.isFinite(cadence))throw Error('经济时间非法');
     return available>=cadence?cadence:barrier||cadence-available<=1e-10?available:0;
    }
   });
}(window.WIS));
