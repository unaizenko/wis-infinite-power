(function(W){
 'use strict';
 const B=W.Core.BigNum,C=W.Core.ClosedFormBatch,P=W.Cultivation.ExplorationProgress,F=W.Core.FiniteProgress;
 const decimal=x=>W.Core.Amount?.isAmount(x)?W.Core.Amount.project(x):Array.isArray(x)?W.Core.AmountLedger.value(x):B.BN(x);
 const demand=n=>n.lt(10)?B.BN(10).mul(B.ONE.div(.65).pow(n)):B.BN(2000).mul(B.ONE.div(.6).pow(n.sub(10)));
 function curve(r){
  const model=C.geometric(demand(r.n0),B.ONE.div(r.context.region===0?.65:.6).ln());
  if(r.context.region===1&&r.fundingTail?.length>=12&&!paged(r))model.naturalFunding=true;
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
 // A natural batch pays a cumulative price. Its gross deposits are never
 // consumed individually. After a real sum-capacity refusal, keep positive
 // deposits in existing SignedLedger pages; the two estimate fields cancel.
 const pageIndex=new WeakMap(),pageSize=64,maxLeaves=65536;
 const paged=r=>r?.context?.naturalPages===1;
 function unresolved(reason){
  throw Object.assign(Error('Natural funding '+reason),{code:'amount-unresolved',capacityReason:reason});
 }
 function page(words,bins=W.Core.AmountProducts.positiveFundingBins(words)){
  if(!bins||!bins.length||bins.length>pageSize)unresolved('unsupported page');
  return {words:words.slice(),bins,max:bins.reduce((a,b)=>a>b?a:b),text:'@sum:'+words.map(w=>w.length+':'+w).join('')};
 }
 function index(pages){
  const tail=Object.freeze(pages.map(p=>p.text));
  pageIndex.set(tail,pages);
  return tail;
 }
 function readPages(tail){
  if(pageIndex.has(tail))return tail;
  if(!Array.isArray(tail)||!tail.length||tail.length>maxLeaves/pageSize)unresolved('page count');
  return W.Core.State.normalizationTask('natural-pages',[tail],function*(){
   const pages=[];
   for(const text of tail){
    if(typeof text!=='string'||!text.startsWith('@sum:'))unresolved('invalid page');
    const words=W.Core.SignedLedger.archiveChildren(text);
    if(!words||pages.length<tail.length-1&&words.length!==pageSize)unresolved('short page');
    const p=yield ()=>page(words);
    if(p.text!==text)unresolved('invalid page encoding');
    pages.push(p);
   }
   return index(pages);
  });
 }
 function deposit(tail,words){
  if(tail&&!words.length)return tail;
  const pages=tail?pageIndex.get(tail).slice():[];
  const last=pages[pages.length-1],used=last?(pages.length-1)*pageSize+last.words.length:0;
  if(used+words.length>maxLeaves)unresolved('leaf capacity');
  // Check the wire spelling while prepared aliases are still attached.
  let bins=W.Core.AmountProducts.positiveFundingBins(words);
  if(!bins)unresolved('unsupported deposit');
  if(last&&last.words.length<pageSize){
   words=pages.pop().words.concat(words);bins=last.bins.concat(bins);
  }
  for(let i=0;i<words.length;i+=pageSize)pages.push(page(words.slice(i,i+pageSize),bins.slice(i,i+pageSize)));
  return index(pages);
 }
 // Choose a strict upper bound for the sum of *all* omitted positive
 // terms. Two bins above their maximum gives >20000 log10 units of
 // separation at coordinate 16, covering both 4096 and log10(65536).
 function upperWord(bin){
  const text=W.Core.AmountProducts.fundingUpperWord(bin);
  if(!text)unresolved('upper bound');
  return text;
 }
 // Directional loss is charged only to unspent funds. Do not compare
 // against gross deposits, which may already be almost entirely consumed.
 function withinBudget(change,bound){
  const A=W.Core.Amount;
  return A.compare(A.fromParts(0,bound),A.scale(A.fromParts(0,change),'1e-24'))<=0;
 }
 function sameQuote(a,b){
  return a.batches.eq(b.batches)&&a.count.eq(b.count)&&a.spent.eq(b.spent)&&a.balance.eq(b.balance);
 }
 function optionalFold(fn){
  try{return fn();}catch(e){
   if(W.Core.CertifiedRankMath.isSuspension(e))throw e;
   if(['amount-unresolved','amount-compaction-unresolved','rank-cost-unresolved','ledger-capacity'].includes(e.code))return null;
   throw e;
  }
 }
 function pageQuote(r,level,limit,fold=false){
  const pages=pageIndex.get(r.fundingTail),L=W.Core.AmountLedger;
  const max=pages.reduce((b,p)=>p.max>b?p.max:b,0n);
  const model=curve(r),options={previous:level,limit};
  let cutoff=max-8n;
  for(;;){
   const selected=[];let omitted=null;
   function skip(bin){if(omitted===null||bin>omitted)omitted=bin;}
   for(const p of pages){
    if(p.max<cutoff){skip(p.max);continue;}
    for(let j=0;j<p.words.length;j++){
     if(p.bins[j]<cutoff)skip(p.bins[j]);
     else selected.push(p.words[j]);
    }
   }
   // Equal-factor deposits can still combine exactly after a long plateau.
   const lower=L.normalize(selected);
   if(lower.length>4094)unresolved('unseparated funding');
   function solve(fullFunds){
    const x=C.solve(r,model,{...options,fullFunds});
    const change=x.batches.gt(0)?L.subtract(fullFunds,[String(x.spent)]):fullFunds;
    return {...x,change,balance:B.max(0,L.value(change))};
   }
   // The old purchase may need a smaller group than this lower bound.
   // In that case refine it before asking solve to certify the paid count.
   if(omitted!==null){
    const m=C.paidCount(r,level),paid=model.cost(m);
    if(paid.gt(0)&&C.ledgerOrder(lower,model,m,paid)<0){cutoff=omitted-8n;continue;}
   }
   const lo=solve(lower);
   if(omitted===null){
    // On a plateau, identical factors may coalesce without any loss.
    if(fold&&pages.length>1&&lower.length<=pageSize&&W.Core.AmountProducts.positiveFundingBins(lower)){
     const kept=deposit(null,lower);
     if(sameQuote(lo,pageQuote(C.withTail(C.read(r),kept),level,limit)))lo.kept=kept;
    }
    return lo;
   }
   const bound=upperWord(omitted),hi=solve(L.add(lower,[bound]));
   // Every actual purse lies between these two. Both solve calls include
   // the original paid count, cap and first representable successor.
   if(sameQuote(lo,hi)&&lo.balance.layer>=2&&lo.balance.gt(B.BN(bound))){
    if(fold&&pages.length>1)lo.kept=optionalFold(()=>{
     if(!withinBudget(lo.change,[bound]))return null;
     const terms=selected.length<=pageSize?selected:lower;
     if(terms.length>pageSize||!W.Core.AmountProducts.positiveFundingBins(terms))return null;
     const kept=deposit(null,terms);
     return sameQuote(lo,pageQuote(C.withTail(C.read(r),kept),level,limit))?kept:null;
    });
    return lo;
   }
   // Exact cancellation can expose the next group. Never manufacture a
   // zero balance from a rounded head, or pay from the upper bound.
   cutoff=omitted-8n;
  }
 }
 function postPages(record,input,level,cap){
  const A=W.Core.Amount,tail=paged(record)?record.fundingTail:deposit(null,C.fundingWords(record));
  // Old files can fill every slot. Prove a smaller opening purse
  // before admitting another credit, without touching the original.
  const words=A.wordView(input),pages=pageIndex.get(tail);
  const used=pages?.length?(pages.length-1)*pageSize+pages[pages.length-1].words.length:0;
  const opening=used+words.length>maxLeaves&&paged(record)?pageQuote(record,level,0,true).kept:null;
  const next=deposit(opening||tail,words);
  const estimate=B.max(record.funding,A.project(input));
  const r=C.withTail(C.create({...record,context:{...record.context,naturalPages:1},
    funding:estimate,acc:estimate.neg()}),next);
  const result=pageQuote(r,level,B.max(0,cap.sub(level)),A.wordView(input).length>0);
  return {record:C.withTail(C.recordPayment(C.read(r),result),result.kept||next),level:result.count,balance:result.balance,change:result.change};
 }
 function validatePayment(r,level){
  if(paged(r))pageQuote(r,level,0);
  else if(r.version===2)C.settleLedger(r,curve(r),{previous:level,limit:0,retainedDebt:!r.fundingTail?.length});
 }
 function readBatch(stored){
  if(stored?.context?.naturalPages!==undefined&&!paged(stored))unresolved('unknown page version');
  const r=paged(stored)?C.withTail(C.read(stored),readPages(stored.fundingTail)):C.readFunding(stored);
  if(paged(r)&&(r.context.region!==1||!r.funding.eq(r.acc.neg())))unresolved('invalid page header');
  if(![0,1].includes(r.context.region)||!B.eq(r.context.award,1))throw Error('Invalid natural batch');
  return r;
 }
 function credit(r,input){
  const {Amount:A,AmountProducts:products}=W.Core;
  if(r.context.region===1&&A.enabled()&&r.fundingTail?.length>=256&&r.funding.eq(r.acc.neg())){
   const head=A.project(input);
   if(head.layer===2&&head.mag>=16&&head.gt(r.funding)){
    const tail=products.retainFundingTail(r.fundingTail);
    const words=tail&&products.fractionalTowerCredit(tail,A.wordView(input),String(head));
    if(words){
     const next=C.credit(r,head).record;
     if(!next.funding.eq(head))unresolved('unexpected funding head');
     return C.withTail(C.create({...next,acc:head.neg()}),words);
    }
   }
  }
  return C.creditFunding(r,input,true);
 }
 // Only the zero-input retained stage supplies a key. Its private cursor
 // dies with the generator. Check the live owner, header and every tail
 // word before reusing a completed read or credit after a proof yield.
 const retainedWork=new WeakMap();
 function natural(s,amount,frozen,resumeKey){
  const batch=s.explorationRewards?.naturalBatch;
  if(batch?.context?.region===1&&!paged(batch)&&batch.fundingTail?.length>=12)
   return W.Core.SignedLedger.withFundingTail(batch.fundingTail,()=>postNatural(s,amount,frozen,resumeKey));
  return postNatural(s,amount,frozen,resumeKey);
 }
 function postNatural(s,amount,frozen,resumeKey){const before=s.explorationRewards,oldLevel=s.naturalTreasureLevel;try{
  const p=P.ensure(s),cap=decimal(frozen?.cap||P.capWords(s)),start=decimal(s.naturalTreasureLevel);
  if(!(frozen?.eligible??s.goldenCoreUnlocked)||start.gte(cap))return B.ZERO;
  const A=W.Core.Amount;
  const rawBatch=p.naturalBatch;
  const canResume=resumeKey&&typeof resumeKey==='object'&&rawBatch?.context?.region===1&&!rawBatch.context.naturalPages&&rawBatch.fundingTail?.length>=12&&amount===B.ZERO;
  const cursor=canResume&&retainedWork.get(resumeKey);
  const stamp=canResume&&JSON.stringify([rawBatch.kind,rawBatch.version,rawBatch.context,rawBatch.paidBatches,...[rawBatch.n0,rawBatch.funding,rawBatch.acc,cap,start].map(item=>B.isDecimal(item)?[item.sign,item.layer,item.mag]:item)]);
  const reusing=cursor&&cursor.raw===rawBatch&&cursor.stamp===stamp&&cursor.owner===s&&cursor.tail.length===rawBatch.fundingTail.length&&cursor.tail.every((t,j)=>t===rawBatch.fundingTail[j]);
  let r=reusing?cursor.base:p.naturalBatch?readBatch(p.naturalBatch):C.creditFunding(
   C.create({n0:start,context:{region:start.lt(10)?0:1,award:1,unitFees:true}}),F.quantity(p.natural),true);
  const input=Array.isArray(amount)?A.fromParts(0,amount):A.from(amount);
  let level=start,balance=r.funding,change;
  const prior=r;
  function postLong(){
   const result=postPages(prior,input,start,cap);
   r=result.record;level=result.level;balance=result.balance;change=result.change;
  }
  if(paged(prior))postLong();
  else try{
   r=reusing?cursor.credit:credit(r,input);
   if(canResume&&!reusing)retainedWork.set(resumeKey,{raw:rawBatch,stamp,owner:s,tail:rawBatch.fundingTail.slice(),base:prior,credit:r});
   for(let region=0;region<2;region++){
    const previousLevel=level;
    const end=r.context.region===0?B.min(cap,10):cap,x=C.settleLedger(r,curve(r),{previous:level,limit:B.max(0,end.sub(level)),retainedDebt:!r.fundingTail?.length});level=x.count;balance=x.balance;change=x.change;
    if(level.gte(10)&&r.context.region===0&&cap.gt(10)){
     // Legacy scalar callers combine two region fees in binary64.
     // Keep their subtraction contract only at this same-call crossing.
     const scalar=!p.naturalBatch&&B.isDecimal(amount)&&r.acc.eq(0)&&!r.fundingTail?.length&&x.batches.eq(1);
     r=scalar?C.reanchor(r,x,{region:1,award:1}):C.rebase(x,{region:1,award:1});continue;}
    let archived=C.archiveFunding(r,x);
    // Keep region 1 bounded before a flat account ever requires paging.
    // Price the reduced funds from the same prior receipt and cap.
    if(r.context.region===1&&r.fundingTail?.length>=64&&r.funding.eq(r.acc.neg())&&
       r.funding.layer>=2&&A.enabled()&&A.wordView(input).length&&archived.fundingTail===r.fundingTail){
     const reduced=optionalFold(()=>{
      const proposal=W.Core.AmountProducts.boundedTowerFunding(r.fundingTail);
      if(!proposal)return null;
      const candidate=C.withTail(C.read(r),proposal.words);
      const check=C.settleLedger(candidate,curve(candidate),{previous:previousLevel,limit:B.max(0,end.sub(previousLevel))});
      if(!sameQuote(x,check)||!withinBudget(check.change,proposal.errorWords))return null;
      return C.recordPayment(candidate,check);
     });
     if(reduced)archived=reduced;
    }
    // A receipt-only update has already computed this exact change.
    if(archived.fundingTail!==r.fundingTail||archived.funding!==r.funding||archived.acc!==r.acc)
     change=W.Core.AmountLedger.subtract(C.fundingWords(archived),x.debit);
    r=archived;
    break;
   }
  }catch(error){
   if(!error.sumTermCapacity||prior.context.region!==1||!A.enabled()||
      !prior.fundingTail?.length||error.capacityDiagnostic?.stage!=='result')throw error;
   postLong();
  }
  // The event scheduler reads the finite point. Preserve sub-ULP deficits
  // there as well, even when the projected balance equals the next price.
  const natural=balance.gt(0)&&balance.layer===0&&demand(level).layer===0?
   F.create(demand(level),A.fromParts(0,change)):point(level,balance);
  const retained=!paged(r)&&A.enabled()&&W.Core.AmountProducts.retainFundingTail(r.fundingTail);
  if(retained)r={...r,fundingTail:retained};
  s.naturalTreasureLevel=level;s.explorationRewards={...p,naturalBatch:r,natural,levelResidual:[],approximation:{code:'closed-form-batch',exactRemainder:false}};
  const gain=level.sub(start);if(gain.gt(0))W.Core.Effects?.invalidate?.();return gain;
 }catch(e){s.explorationRewards=before;s.naturalTreasureLevel=oldLevel;W.Core.Effects?.invalidate?.();throw e;}}
 function balance(p,level){if(!p.naturalBatch)return F.value(p.natural);const r=readBatch(p.naturalBatch),L=W.Core.AmountLedger;
  if(paged(r))return pageQuote(r,decimal(level),0).balance;
  const model=curve(r),m=C.paidCount(r,decimal(level));
  return B.max(0,L.value(L.subtract(C.fundingWords(r),C.quoteWords(model,m,model.cost(m)))));}
 W.Cultivation.ClosedNatural=Object.freeze({natural,balance,demand,curve,point,readBatch,validatePayment,isPageTail:tail=>pageIndex.has(tail)});
}(window.WIS));
