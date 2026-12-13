(function(W){
 'use strict';
 const B=W.Core.BigNum,C=W.Core.ClosedFormBatch,P=W.Cultivation.ExplorationProgress,F=W.Core.FiniteProgress;
 const decimal=x=>W.Core.Amount?.isAmount(x)?W.Core.Amount.project(x):Array.isArray(x)?W.Core.AmountLedger.value(x):B.BN(x);
 const demand=n=>n.lt(10)?B.BN(10).mul(B.ONE.div(.65).pow(n)):B.BN(2000).mul(B.ONE.div(.6).pow(n.sub(10)));
 function curve(r){
  const model=C.geometric(demand(r.n0),B.ONE.div(r.context.region===0?.65:.6).ln());
  // The first region contains at most ten individually published prices.
  if(r.context.unitFees&&r.context.region===0)model.quoteWords=m=>{
   if(!m.gt(0)||m.gt(10))return null;
   const words=[];
   for(let j=0;j<m.toNumber();j++)words.push(String(demand(r.n0.add(j))));
   return words;
  };
  return model;
 }
 function point(level,balance){const req=demand(level);return {version:1,requirement:String(req),remaining:String(B.max(0,req.sub(balance))),carry:String(B.max(0,balance.sub(req))),residual:[]};}
 function readBatch(stored){
  const r=C.readFunding(stored);
  if(![0,1].includes(r.context.region)||!B.eq(r.context.award,1))throw Error('Invalid natural batch');
  return r;
 }
 function natural(s,amount,frozen){const before=s.explorationRewards,oldLevel=s.naturalTreasureLevel;try{
  const p=P.ensure(s),cap=decimal(frozen?.cap||P.capWords(s)),start=decimal(s.naturalTreasureLevel);
  if(!(frozen?.eligible??s.goldenCoreUnlocked)||start.gte(cap))return B.ZERO;
  const A=W.Core.Amount;
  let r=p.naturalBatch?readBatch(p.naturalBatch):C.creditFunding(
   C.create({n0:start,context:{region:start.lt(10)?0:1,award:1,unitFees:true}}),F.quantity(p.natural),true);
  const input=Array.isArray(amount)?A.fromParts(0,amount):A.from(amount);
  r=C.creditFunding(r,input,true);
  let level=start,balance=r.funding,change;
  for(let region=0;region<2;region++){
   const end=r.context.region===0?B.min(cap,10):cap,x=C.settleLedger(r,curve(r),{previous:level,limit:B.max(0,end.sub(level)),retainedDebt:!r.fundingTail?.length});level=x.count;balance=x.balance;change=x.change;
   if(level.gte(10)&&r.context.region===0&&cap.gt(10)){
    // Legacy scalar callers combine two region fees in binary64.
    // Keep their subtraction contract only at this same-call crossing.
    const scalar=!p.naturalBatch&&B.isDecimal(amount)&&r.acc.eq(0)&&!r.fundingTail?.length&&x.batches.eq(1);
    r=scalar?C.reanchor(r,x,{region:1,award:1}):C.rebase(x,{region:1,award:1});continue;}
   const archived=C.archiveFunding(r,x);
   if(archived!==r){
    r=archived;
    change=W.Core.AmountLedger.subtract(C.fundingWords(r),x.debit);
   }
   break;
  }
  // The event scheduler reads the finite point. Preserve sub-ULP deficits
  // there as well, even when the projected balance equals the next price.
  const natural=balance.gt(0)&&balance.layer===0&&demand(level).layer===0?
   F.create(demand(level),A.fromParts(0,change)):point(level,balance);
  s.naturalTreasureLevel=level;s.explorationRewards={...p,naturalBatch:r,natural,levelResidual:[],approximation:{code:'closed-form-batch',exactRemainder:false}};
  const gain=level.sub(start);if(gain.gt(0))W.Core.Effects?.invalidate?.();return gain;
 }catch(e){s.explorationRewards=before;s.naturalTreasureLevel=oldLevel;W.Core.Effects?.invalidate?.();throw e;}}
 function balance(p,level){if(!p.naturalBatch)return F.value(p.natural);const r=readBatch(p.naturalBatch),L=W.Core.AmountLedger;
  const model=curve(r),m=C.paidCount(r,decimal(level));
  return B.max(0,L.value(L.subtract(C.fundingWords(r),C.quoteWords(model,m,model.cost(m)))));}
 W.Cultivation.ClosedNatural=Object.freeze({natural,balance,demand,curve,point,readBatch});
}(window.WIS));
