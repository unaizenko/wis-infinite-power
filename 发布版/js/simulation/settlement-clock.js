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
  WIS.Simulation.SettlementClock=Object.freeze({add,subtract,multiply,divide,remaining});
}(window.WIS));
