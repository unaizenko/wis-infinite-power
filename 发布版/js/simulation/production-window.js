(function defineProductionWindow(WIS) {
  'use strict';
  const A=WIS.Core.Amount,B=WIS.Core.BigNum;
  // Exact owners are immutable. A page index or long tail may be expensive
  // to expand, so only reuse those by identity. Never compare just the head.
  function same(a,b) {
    if(a===b)return true;
    if(a.main!==b.main || a.tail.length!==b.tail.length || a.tail.length>64)return false;
    const indexed=t=>WIS.Core.AmountProducts.isIndexedTail(t) || WIS.Cultivation?.ClosedNatural?.isPageTail?.(t);
    if(a.tail.length && (indexed(a.tail)||indexed(b.tail)))return false;
    for(let i=0;i<a.tail.length;i++)if(a.tail[i]!==b.tail[i])return false;
    return true;
  }
  // Keep only pure rate x duration products in a live domain. Restrict
  // retention to small, plain decimal operands with no hidden aliases.
  const histories=new WeakMap();
  function createHistory(){
    const products=new Map();
    const history=Object.freeze({size:()=>products.size});
    histories.set(history,products);return history;
  }
  function portable(value){
    const words=A.wordView(value);
    return words.length<=4&&!WIS.Core.AmountProducts.isPrepared(words)&&
      words.every(w=>w.length<=256&&/^-?[1-9]\d*e-?\d{1,12}$/.test(w));
  }
  // One reservation owns one graph. A node is refreshed on demand when
  // any input changes. No snapshots, action callbacks or mutable Decimals
  // survive the evaluation, and a failed operation cannot replace a node.
  function create(history) {
    const nodes=new Map(),products=new Map(),prior=histories.get(history);
    function derive(id,inputs,compute) {
      const args=inputs.map(x=>A.from(x)),last=nodes.get(id);
      if(last && args.length===last.inputs.length && args.every((x,i)=>same(x,last.inputs[i])))
        return B.Decimal.fromComponents_noNormalize(last.sign,last.layer,last.mag);
      const value=compute();
      if(B.isFiniteBN(value))nodes.set(id,{inputs:args,sign:value.sign,layer:value.layer,mag:value.mag});
      return value;
    }
    function integrate(key,rate,seconds) {
      const last=products.get(key);
      if(last && last.seconds===seconds && same(rate,last.rate))return last.value;
      const R=WIS.Core.Runtime;
      const share=prior&&typeof key==='string'&&key.length<=64&&Number.isFinite(seconds)&&
        A.enabled()&&!B.coordinateArithmetic.active()&&R.isProjection()&&R.getMathPolicy()===R.MathPolicy.ONLINE_EXACT&&portable(rate);
      if(share){
        const item=prior.get(key)?.find(entry=>entry.seconds===seconds);
        if(item&&item.seconds===seconds){
          const x=A.wordView(rate),y=A.wordView(item.rate);
          if(x.length===y.length&&x.every((w,i)=>w===y[i])){
            products.set(key,item);return item.value;
          }
        }
      }
      const value=A.multiply(rate,seconds),item={rate,seconds,value};
      products.set(key,item);
      if(share&&(prior.has(key)||prior.size<64)&&portable(value)){
        // A short prefix and its complement must not evict the full
        // cadence on every visit. Keep each exact duration distinct.
        const bucket=prior.get(key)||[];
        const at=bucket.findIndex(entry=>entry.seconds===seconds);
        if(at>=0)bucket.splice(at,1);
        bucket.unshift(item);
        if(bucket.length>3)bucket.pop();
        prior.set(key,bucket);
      }
      return value;
    }
    return Object.freeze({derive,integrate});
  }

  // Only the working estimate is approximate. Keep the exact owner for
  // settlement, including its signed correction and original representation.
  const owners=new WeakMap();
  function accrual(input) {
    const exact=A.from(input);
    const entry=(value,error,approximate)=>{
      const item=Object.freeze({value,error,approximate});
      owners.set(item,exact);
      return item;
    };
    if(exact.tail.length && exact.tail.length<=64) {
      try {
        const estimate=A.from(exact.main);
        if(A.compare(estimate,0)>0 && A.compare(exact,0)>0) {
          const loss=A.compare(estimate,exact)>0?A.subtract(estimate,exact):A.subtract(exact,estimate);
          if(A.compare(loss,A.scale(exact,'1e-12'))<=0)return entry(estimate,loss,true);
        }
      }catch(error) {
        if(!['amount-unresolved','amount-formula-unresolved','amount-compaction-unresolved'].includes(error.code))throw error;
      }
    }
    return entry(exact,A.from(0),false);
  }
  function settle(entry) {
    if(!owners.has(entry))throw TypeError('Unrecognized accrual');
    return owners.get(entry);
  }
  // Final credit is opt-in only at the existing continuous-income boundary.
  // An estimate has no authority to decide a purchase or a permanent reward.
  const transaction=value=>owners.get(value)??A.from(value);
  const precision=Object.freeze({
    transaction,accrual,settle,
    continuous:value=>WIS.Core.Amount.boundContinuousGain(transaction(value)),
    display:value=>A.project(owners.has(value)?value.value:value)
  });
  WIS.Simulation.ProductionWindow=Object.freeze({create,createHistory,precision});
}(window.WIS));
