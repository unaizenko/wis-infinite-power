(function(W){
 'use strict';
 if(!W.Core.RankBudget)return;
 const B=W.Core.BigNum,C=W.Core.ClosedFormBatch,G=W.Meta.ClosedRankCost,R=W.Core.Rank,Q=W.Core.RankBudget.Q,Budget=W.Core.RankBudget.Budget,I=W.Meta.Infinity,M=W.Meta.BigNumbers;
 const enabled=s=>s?.meta?.closedBatchModel===2;
 const rank=x=>B.isDecimal(x)?B.BN(x):R.project(x);
 const packed=x=>R.read(x);
 const maxCount=(n,max)=>max==null?null:B.max(0,rank(max).sub(rank(n)));
 const project=x=>W.Core.Amount?.isAmount(x)?W.Core.Amount.project(x):B.BN(x);
 const A=W.Core.Amount,L=W.Core.AmountLedger;
 const {readFunding,withTail,fundingWords,packFunding,creditFunding}=C;
 function multiplyFunding(value,factor){return A?.isAmount(value)?A.multiply(value,factor):B.mul(value,factor);}
 function fundingFloor(words){
  try{return L.strict.sign(words)>0?W.Meta.ClosedTreasures.down(words):B.ZERO;}catch(error){
   if(error.capacity!==true)throw error;
   const credits=[],debits=[];
   for(const word of words){
    if(L.sign([word])<0)debits.push(L.negate([word]));
    else credits.push(word);
   }
   if(!credits.length)return B.ZERO;
   // The full balance cannot exceed the sum of its positive entries. Its
   // affordable Decimal floor therefore cannot exceed that sum's rounded
   // projection. Prove that very candidate affordable before returning it.
   const candidate=L.value(credits),costs=[[String(candidate)],...debits];
   // If one credit covers k times each of k costs, it covers their sum,
   // including every debit and the candidate payment.
   const bounds=costs.map(cost=>L.scale(cost,String(costs.length)));
   for(const word of credits){
    try{if(bounds.every(bound=>L.compare([word],bound)>=0))return candidate;}catch(proof){if(proof.capacity!==true)throw proof;}
   }
   throw error;
  }
 }
 function settleFunding(r,curve,options){
  if(curve.quoteWords)return C.settleLedger(r,curve,options);
  // A single uncapped credit can start before G64 and pay for ranks
  // beyond it. Include every crossed milestone in one polynomial quote.
  const spec=r.context;
  if(spec.mode==='g-polynomial'&&r.n0.lt(64)&&spec.costModel==='anchored-v4'&&
     !spec.challenge&&!spec.reward&&Number.isSafeInteger(Number(spec.treeDelta))&&
     (options.limit==null||B.add(options.previous,options.limit).gt(64))&&
     r.funding.gte(curve.cost(B.BN(64).sub(r.n0)))){
   const exact=G.model(r.n0,{...spec,unitFees:true});
   const first=B.BN(65).sub(r.n0);
   if(C.coversLedger(fundingWords(r),exact,first,exact.cost(first)))
    return {...C.settleLedger(r,exact,options),crossedPolynomial:true};
  }
  if(!r.fundingTail?.length)return C.solve(r,curve,options);
  // Each curve fee is a representable Decimal. Its floor comparison
  // is exact even when the budget has more than two signed coordinates.
  const words=fundingWords(r),floor=fundingFloor(words);
  const result=C.solve(C.create({...r,funding:floor,acc:0}),curve,options);
  return {...result,record:r,balance:B.max(0,r.funding.sub(result.spent)),acc:r.acc};
 }
 function reanchorFunding(r,result,context=r.context){
  if(result.change)return C.rebase(result,context);
  if(!r.fundingTail?.length)return C.reanchor(r,result,context);
  if(!result.batches.gt(0))return readFunding(r);
  return packFunding(C.create({n0:result.count,context,funding:result.balance}),L.subtract(fundingWords(r),[String(result.spent)]));
 }
 function scaledTail(r,factor,divide=false){
  const tail=r?.fundingTail;
  if(!tail?.length||B.eq(factor,1))return tail;
  return divide?L.divide(tail,[String(factor)]):L.multiply(tail,[String(factor)]);
 }
 function downQ(q){let v=Q.project(q);const d=new DataView(new ArrayBuffer(8));for(let j=0;j<=64;j++){if(Q.compare(Q.decimal(String(v)),q)<=0)return B.max(0,v);if(j===64)break;d.setFloat64(0,v.mag);d.setBigUint64(0,d.getBigUint64(0)+(v.mag<0?1n:-1n));v=B.Decimal.fromComponents(v.sign,v.layer,d.getFloat64(0));}throw Error('Cannot safely migrate rank funding');}
 function gRecord(n,s,pricing){const spec={...W.Meta.RankSettlement.rules(s,pricing),award:1,costModel:'anchored-v3',rewardAboveOne:true};spec.treeDelta=String(rank(spec.treeDelta));let r=n.gBatch&&readFunding(n.gBatch);
  // Preserve already-published ranks by closing old anchors at their original debit.
  if(!spec.challenge)spec.costModel='anchored-v4';
  const useUnits=rank(n.gIndex).gte(64)&&!spec.challenge&&!spec.reward&&Number.isSafeInteger(Number(spec.treeDelta));
  if(useUnits)spec.unitFees=true;
  const same=r&&['pricing','d6','reward','challenge','costModel','rewardAboveOne'].every(k=>(r.context[k]??null)===(spec[k]??null))&&B.eq(r.context.treeDelta??0,spec.treeDelta);
  // Close existing purchases at the price recorded when they were made.
  // Repricing converts the complete remainder, including signed corrections.
  if(r&&!n.gBudget&&r.context.costModel==='anchored-v4'&&
     (r.context.unitFees||useUnits)&&(!same||!!r.context.unitFees!==useUnits)){
   const current=rank(n.gIndex),m=C.paidCount(r,current),old=G.model(r.n0,r.context);
   const spent=old.cost(m);
   let change=L.subtract(fundingWords(r),C.quoteWords(old,m,spent));
   if(r.context.pricing!==pricing){
    const factor=[String(M.milestoneMultiplier(n.gIndex))];
    change=pricing==='base'?L.divide(change,factor):L.multiply(change,factor);
   }
   return C.rebase({count:current,balance:B.max(0,L.value(change)),change},spec);
  }
  if(!same){
   let money=B.BN(n.superProgress||0),acc=r?.acc||B.ZERO;
   if(r){const previousRules={...r.context,costModel:r.context.costModel??'legacy',rewardAboveOne:r.context.rewardAboveOne===true};const paid=['anchored-v2','anchored-v3','anchored-v4'].includes(r.context.costModel)?G.model(r.n0,previousRules).cost(C.paidCount(r,rank(n.gIndex))):G.cost(r.n0,C.paidCount(r,rank(n.gIndex)),previousRules);money=B.max(0,r.funding.sub(paid));if(r.context.pricing==='base')money=money.mul(M.milestoneMultiplier(n.gIndex));}
   if(n.gBudget){money=downQ(Budget.available(n.gBudget));if(n.gBudget.gRules.pricing==='base')money=money.mul(M.milestoneMultiplier(n.gIndex));}
   else if(!r&&n.superResidual?.length){
    const progress=Q.read({terms:[String(n.superProgress),...n.superResidual],denominator:'1'});
    money=downQ(progress);
   }
   if(pricing==='base')money=money.div(M.milestoneMultiplier(n.gIndex));
   if(r&&r.context.pricing!==pricing)acc=pricing==='base'?acc.div(M.milestoneMultiplier(n.gIndex)):acc.mul(M.milestoneMultiplier(n.gIndex));
   r=withTail(C.create({n0:rank(n.gIndex),context:spec,funding:money,acc}),r?.context.pricing!==pricing?scaledTail(r,M.milestoneMultiplier(n.gIndex),pricing==='base'):r?.fundingTail);
  }return r;
 }
 function writeG(n,r,result){
  // Without a purchase, count is only the Decimal projection of the
  // published rank. Repacking it can lose integers or exact residuals.
  if(result.gained.gt(0))n.gIndex=packed(result.count);
  r=C.archiveFunding(r,result);
  n.gBatch=result.crossedPolynomial?{...r,context:{...r.context,unitFees:true}}:r;
  n.superProgress=result.balance.mul(r.context.pricing==='base'?M.milestoneMultiplier(n.gIndex):1);
  n.superResidual=[];delete n.gBudget;
 }
 function* advanceGSteps(n,seconds,q,state,options={},maximum=M.maximumG(state),findCrossing=false){
  const old=rank(n.gIndex);
  if(old.eq(0))return {milestoneCrossings:0,crossingSeconds:seconds};
  const pricing=options.fixedSources&&!M.gModifiersActive(state)?'raw':'base';
  // This iterator belongs to one detached candidate. Each successful yield
  // survives later proof suspensions, and cancellation drops the entire plan.
  const initial=yield ()=>gRecord(n,state,pricing);
  const curve=yield ()=>G.model(initial.n0,initial.context);
  const factor=options.productionFactor??1;
  const qRate=seconds>0&&!options.fixedSources?yield ()=>{
   const rate=I.finalBigGain(state,I.fractalGainMultiplier(state,4));
   return factor===1?rate:W.Simulation.Compensation.scale('fractal5',rate,factor);
  }:B.ONE;
  const fixed=seconds>0&&options.fixedSources?yield ()=>M.fractalMultiplier(q,n.beyondFractal):null;
  const speed=seconds>0?yield ()=>I.gSpeedMultiplier(state):B.ONE;
  function at(time){
   if(time===0)return initial;
   const t=A.from(time);
   const exposure=options.fixedSources?A.multiply(A.scale(t,M.BASE_SUPER_SPEED),fixed):
    B.eq(qRate,1)?M.exposureQuantity(q,t,n.beyondFractal):A.divide(M.exposureQuantity(q,A.multiply(t,qRate),n.beyondFractal),qRate);
   let earned=A.multiply(exposure,speed);
   if(pricing==='raw')earned=A.multiply(earned,M.milestoneMultiplier(n.gIndex));
   if(factor!==1)earned=W.Simulation.Compensation.scale('graham',earned,factor);
   // Only the full endpoint is a receipt. Binary search probes are not.
   if(time===seconds&&options.credits)options.credits.graham=pricing==='raw'?earned:B.mul(A.project(earned),M.milestoneMultiplier(n.gIndex));
   return creditFunding(initial,earned,!!initial.context.unitFees);
  }
  const final=yield ()=>at(seconds);
  const result=yield ()=>settleFunding(final,curve,{previous:old,limit:maxCount(old,maximum)});
  let crossingSeconds=seconds;
  if(findCrossing&&result.count.gte(64)){
   const target=yield ()=>curve.cost(B.BN(64).sub(initial.n0));
   const paid=yield ()=>curve.cost(C.paidCount(initial,old));
   // At G63 the capped solver has exactly one new rank it can publish.
   // Use the identical head+compensation or signed-ledger floor comparison.
   // Keep the original solver for multi-rank jumps and flat represented prices.
   const oneRank=old.eq(63)&&target.gt(paid);
   const limit=B.BN(64).sub(old);
   function crosses(record){
    if(!oneRank)return settleFunding(record,curve,{previous:old,limit}).count.gte(64);
    return record.fundingTail?.length?fundingFloor(fundingWords(record)).gte(target):C.compareFunds(record,target)>=0;
   }
   const endCrosses=oneRank?true:yield ()=>crosses(final);
   if(endCrosses){
    let lo=0,hi=seconds;
    const alreadyPaid=oneRank&&(yield ()=>crosses(initial));
    // Keep the original 52 binary64 midpoints even when G64 was already
    // affordable at entry: TREE receives exactly the same time remainder.
    for(let j=0;j<52;j++){
     const mid=(lo+hi)/2;
     if(alreadyPaid)hi=mid;
     else {
      const record=yield ()=>at(mid);
      if(yield ()=>crosses(record))hi=mid;else lo=mid;
     }
    }
    crossingSeconds=hi;
   }
  }
  writeG(n,final,result);
  return {milestoneCrossings:M.MILESTONES.filter(x=>old.lt(x)&&result.count.gte(x)).length,crossingSeconds};
 }
 function advanceG(n,seconds,q,state,options={},maximum=M.maximumG(state)){
  const stages=advanceGSteps(n,seconds,q,state,options,maximum);
  let step=stages.next();
  while(!step.done)step=stages.next(step.value());
  return step.value.milestoneCrossings;
 }
 function frozenG(n,seconds,profile,credits){if(!profile.active)return;let r=gRecord(n,profile.requirementState,'raw'),earned=profile.quantityRate?A.scale(profile.quantityRate,seconds):B.mul(profile.rate,seconds);if(credits)credits.graham=earned;r=creditFunding(r,earned,!!r.context.unitFees);writeG(n,r,settleFunding(r,G.model(r.n0,r.context),{previous:rank(n.gIndex),limit:maxCount(n.gIndex,profile.maximum)}));}
 function treePrice(n,boosted){const target=n.lt(3)?B.BN(3):n.add(1),raw=B.BN(28800).mul(B.BN(1.4).pow(target.sub(3)));if(!boosted)return raw;
  const boost=B.BN(1.2).pow(n);
  if(raw.layer>=2&&raw.eq(boost)){
   // The represented numerator and denominator can coincide even though
   // their exact ratio grows as (7/6)^n. Combine bases before projection.
   return W.Core.RankMath.evaluatePowerRatio([{base:1.4,rank:n,origin:2,anchor:28800}],[{base:1.2,rank:n,origin:0,anchor:1}]);
  }
  return raw.div(boost);
 }
 // For the ordinary integral domain keep powers bounded by the
 // persisted 2048-digit atom budget. Larger ranks use tower coordinates.
 const unitTree=n=>n.gte(3)&&n.layer===0&&Number.isSafeInteger(n.mag)&&n.mag<2048;
 function treeContext(n,boosted){
  return {boosted,award:n.lt(3)?3:1,...(unitTree(n)?{unitFees:true}:{})};
 }
 function treeQuote(n,m,boosted){
  if(!unitTree(n)||!m.gt(0)||m.layer!==0||!Number.isSafeInteger(m.mag)||n.mag+m.mag>2048)return null;
  // 28800 (7/5)^(n-2), optionally divided by (6/5)^n.
  // Sum the geometric progression before dividing, even for a single step.
  const start=BigInt(n.mag),count=BigInt(m.mag),base=boosted?6n:5n;
  const sum=(7n**count-base**count)/(7n-base);
  const numerator=720000n*7n**(start-2n)*sum;
  const denominator=base**(start+count-1n);
  return A.words(A.divide(A.fromParts(0,[String(numerator)]),A.fromParts(0,[String(denominator)])));
 }
 function treeModel(r){
  const boosted=r.context.boosted,curve=C.geometric(treePrice(r.n0,boosted),B.BN(boosted?7/6:1.4).ln());
  if(r.context.unitFees&&unitTree(r.n0)){
   curve.quoteWords=m=>treeQuote(r.n0,m,boosted);
  }
  return curve;
 }
 function treeFunds(value,n,boosted){
  const words=treeQuote(n,B.ONE,boosted);
  return words?A.multiply(value,A.fromParts(0,words)):multiplyFunding(value,treePrice(n,boosted));
 }
 function treeRecord(t,boosted){
  const current=rank(t.rank);
  let r=t.batch&&readFunding(t.batch);
  // Prior manual completions kept the three-rank award on the ledger.
  // Close exactly the batches already published, using their historical prices.
  if(r&&r.n0.lt(3)&&current.gte(3)){
   const paid=settleFunding(r,treeModel(r),{previous:current,limit:0});
   r=withTail(C.create({n0:current,context:{boosted:r.context.boosted,award:1},funding:paid.balance,acc:r.acc}),r.fundingTail);
  }
  if(r&&r.context.boosted===boosted&&(!unitTree(current)||r.context.unitFees))return r;
  if(r&&(r.context.unitFees||unitTree(current))){
   const paid=settleFunding(r,treeModel(r),{previous:current,limit:0});
   let change=paid.change??L.subtract(fundingWords(r),[String(paid.spent)]);
   if(r.context.boosted!==boosted){
    const factor=[String(B.BN(1.2).pow(current))];
    change=boosted?L.divide(change,factor):L.multiply(change,factor);
   }
   return C.rebase({count:current,change,balance:B.max(0,L.value(change))},treeContext(current,boosted));
  }
  const price=treePrice(current,boosted);
  let p=B.BN(t.superProgress||0);
  if(t.rankBudget)p=downQ(Budget.view(t.rankBudget).progress);
  if(r){
   const paid=settleFunding(r,treeModel(r),{previous:current,limit:0});
   const factor=B.BN(1.2).pow(current);
   const convert=value=>boosted?value.div(factor):value.mul(factor);
   return withTail(C.create({n0:current,context:{boosted,award:current.lt(3)?3:1},funding:convert(paid.balance),acc:convert(r.acc)}),scaledTail(r,factor,boosted));
  }
  const fresh=C.create({n0:current,context:treeContext(current,boosted),funding:p.mul(price)});
  return unitTree(current)&&p.gt(0)?packFunding(fresh,A.words(treeFunds(p,current,boosted))):fresh;
 }
 function treeIncome(state,seconds,exactCredit=false,factor=1){
  const t=M.get(state).tree,exposure=M.treeTimeExposure(t.superElapsedSeconds,seconds,I.has(state,'D11-1'));
  const amplify=I.has(state,'D11-2')?M.treeEffect(state,'amplify'):1;
  const entry=M.treeTempoEntryMultiplier(state);
  const gain=exactCredit?A.multiply(entry,A.multiply(amplify,exposure)):B.mul(entry,B.mul(amplify,exposure));
  return factor===1?gain:W.Simulation.Compensation.scale('treeSuper',gain,factor);
 }
 function completedTreeWork(t){
  const r=readFunding(t.batch),prior=settleFunding(r,treeModel(r),{previous:rank(t.rank),limit:0});
  const balance=A.project(A.fromParts(0,prior.change??L.subtract(fundingWords(r),[String(prior.spent)])));
  return r.context.boosted?B.mul(balance,B.BN(1.2).pow(rank(t.rank))):balance;
 }
 function writeTree(state,r,result,maximum,stop){
  const n=M.get(state),t=n.tree,old=rank(t.rank);
  if(result.gained.gt(0))t.rank=result.exactRank??packed(result.count);
  if(r.n0.lt(3)&&result.gained.gt(0)){
   r=reanchorFunding(r,result,treeContext(result.count,r.context.boosted));
  }
  else r=C.archiveFunding(r,result);
  t.batch=r;t.superProgress=result.balance.div(treePrice(result.count,r.context.boosted));
  delete t.rankBudget;delete t.elapsedBudget;
  if(n.rankBasis)n.rankBasis.tree.targetRank=W.Core.RankBasis.target(t.rank);
  if(maximum!=null&&result.count.gte(rank(maximum))){t.phase='complete';t.superProgress=B.ONE;return;}
  if(stop&&result.gained.gt(0)){
   t.phase='explicit';t.superEntryMultiplier=1;t.superElapsedSeconds=B.ZERO;
   // Set the new rank's opening balances before any remaining live income.
   // Frozen settlement and raw funding reach this same transition without a live remainder.
   if(!I.has(state,'D10')){
    M.setTreeQuantity(t,'sequenceWork',A.from(0));
    if(!I.has(state,'D8'))M.setTreeQuantity(t,'construction',A.from(0));
   }
   if(r.context.boosted){
    // This stopped interval earned the boost of the rank at its start.
    const factor=B.BN(1.2).pow(old),funding=result.balance.mul(factor);
    if(result.change){
     const change=L.multiply(result.change,[String(factor)]);
     t.batch=C.rebase({count:result.count,balance:funding,change},treeContext(result.count,false));
    }else t.batch=withTail(C.create({n0:result.count,context:{boosted:false,award:1},funding,acc:r.acc.mul(factor)}),scaledTail(r,factor));
    t.superProgress=funding.div(treePrice(result.count,false));
   }
  }
 }
 // D10 keeps the normal bulk quote whenever it can advance. If the
 // projected count cannot move by one, the exact rank can still advance
 // at the same price as a manual target. Never bypass a zero limit.
 function solveTreeBatch(t,r,limit){
  const old=rank(t.rank),model=treeModel(r);
  if(!A?.enabled()||!old.add(1).eq(old)||(limit!=null&&B.lt(limit,1)))
   return settleFunding(r,model,{previous:old,limit});
  const single=limit!=null&&B.eq(limit,1);
  const prior=settleFunding(r,model,{previous:old,limit:single?0:limit});
  if(prior.gained.gt(0))return prior;
  const anchored=reanchorFunding(r,prior),fee=treePrice(old,r.context.boosted);
  if(!fee.gt(0)||(anchored.fundingTail?.length?L.strict.compare(fundingWords(anchored),[String(fee)]):C.compareFunds(anchored,fee))<0)return prior;
  const funds=A.fromParts(0,fundingWords(anchored)),firstChange=A.subtract(funds,fee);
  // Consecutive manual fees are identical while the projected starting
  // rank is unchanged. Find the end of that run without iterating per rank.
  // Use exact signed quantities for every comparison, never projected funds.
  let steps=1;
  if(!single&&A.compare(firstChange,fee)>=0){
   const fits=m=>(limit==null||B.lte(m,limit))&&
    rank(R.add(t.rank,m-1)).eq(old)&&A.compare(funds,A.scale(fee,m))>=0;
   let high=2;
   while(fits(high)){
    steps=high;
    if(high===Number.MAX_SAFE_INTEGER)break;
    high=Math.min(high*2,Number.MAX_SAFE_INTEGER);
   }
   while(high-steps>1){
    const mid=steps+Math.floor((high-steps)/2);
    if(fits(mid))steps=mid;else high=mid;
   }
  }
  const debit=steps===1?fee:A.scale(fee,steps),remaining=steps===1?firstChange:A.subtract(funds,debit);
  const balance=A.project(remaining),acc=L.value(L.subtract(A.words(remaining),[String(balance)]));
  const exactRank=R.add(t.rank,steps),count=rank(exactRank);
  const record=withTail(C.create({n0:count,context:{boosted:r.context.boosted,award:1},funding:balance,acc}),L.subtract(A.words(remaining),[String(balance),String(acc)]));
  return {...prior,record,batches:B.BN(steps),count,gained:B.BN(steps),spent:project(debit),
   ...(steps>1?{debit:A.words(debit),change:A.words(remaining)}:{}),balance,acc,exactRank};
 }
 function settleTree(state,r,maximum,stop,batchLimit=null,seconds=0){
  const n=M.get(state),old=rank(n.tree.rank);
  let limit=maxCount(old,maximum);
  if(batchLimit!=null)limit=limit==null?B.BN(batchLimit):B.min(limit,batchLimit);
  if(stop)limit=limit==null?B.ONE:B.min(limit,1);
  const first=r.n0.lt(3);
  let x=solveTreeBatch(n.tree,r,first?B.min(limit??1,1):limit);
  if(x.exactRank!==undefined)r=x.record;
  if(first&&x.gained.gt(0)&&!stop&&(maximum==null||rank(maximum).gt(3))&&(batchLimit==null||B.gt(batchLimit,1))){
   r=reanchorFunding(r,x,treeContext(x.count,r.context.boosted));
   let rest=maxCount(x.count,maximum);
   if(batchLimit!=null){const remaining=B.sub(batchLimit,1);rest=rest==null?remaining:B.min(rest,remaining);}
   x=settleFunding(r,treeModel(r),{previous:x.count,limit:rest});
   x={...x,gained:x.count.sub(old)};
  }
  if(seconds>0)n.tree.superElapsedSeconds=B.add(n.tree.superElapsedSeconds,seconds);
  writeTree(state,r,x,maximum,stop);
  return x;
 }
 function advanceTree(state,seconds,maximum,stop=false,boosted=false,frozenIncome=null,factor=1){
  const n=M.get(state),t=n.tree;
  let r=treeRecord(t,boosted);
  if(seconds>0){
   const current=rank(t.rank),exactCredit=current.add(1).eq(current)||!!r.context.unitFees;
   r=creditFunding(r,frozenIncome===null?treeIncome(state,seconds,exactCredit,factor):frozenIncome,exactCredit);
  }
  return settleTree(state,r,maximum,stop,null,seconds);
 }
 function advanceTreeSingle(state,seconds,maximum,factor=1,credits=null){
  const n=M.get(state),t=n.tree,old=rank(t.rank);
  let r=treeRecord(t,false),x=solveTreeBatch(t,r,B.ONE),used=0,remaining=seconds;
  if(x.gained.eq(0)){
   // A manual target at an indistinguishable absolute rank uses one current
   // fee. Otherwise the record's cost also includes earlier published batches.
   const single=old.add(1).eq(old);
   if(single)r=reanchorFunding(r,x);
   const target=single?treePrice(old,false):treeModel(r).cost(x.batches.add(1));
   const debit=single?[String(target)]:C.quoteWords(treeModel(r),x.batches.add(1),target);
   const need=A.fromParts(0,L.subtract(debit,fundingWords(r)));
   const income=treeIncome(state,seconds,single||!!r.context.unitFees,factor);
   if(A.compare(income,need)<0){
    used=seconds;remaining=0;
    x=settleTree(state,creditFunding(r,income,single||!!r.context.unitFees),maximum,true,1,used);
   }else{
    // D11's time-dependent speed requires D10, so funding here is linear.
    // Evaluate the shorter interval directly even when the other rounds to
    // all of seconds. Clock rounding must never reprice the exact purchase.
    const excess=A.subtract(income,need),shorter=A.compare(need,excess)<=0;
    const projectedIncome=project(income);
    const fraction=projectedIncome.eq(0)?0:B.toNumber(B.div(A.project(shorter?need:excess),projectedIncome),0);
    const duration=seconds*Math.min(1,fraction);
    used=shorter?duration:seconds-duration;
    remaining=shorter?seconds-duration:duration;
    const paid=packFunding(C.create({...r,funding:target,acc:0}),debit);
    x=settleTree(state,paid,maximum,true,1,used);
   }
  }else writeTree(state,x.record,x,maximum,true);
  if(I.has(state,'D8')){const gain=M.treeConstructionQuantityGain(state,used,factor);if(credits)credits.construction=gain;M.creditConstruction(t,gain);}
  if(t.phase==='explicit'){
   const gain=M.treeConstructionQuantityGain(state,remaining,factor);
   if(credits)credits.construction=credits.construction?B.add(A.project(credits.construction),A.project(gain)):gain;
   M.creditConstruction(t,gain);
   M.addTreeQuantity(t,'sequenceWork',M.treeSequenceQuantityGain(state,gain));
  }
  return x;
 }
 function frozenTree(n,state,seconds,profile){
  const branch=W.Core.State.shallowBranch(state);branch.meta={...state.meta,bigNumbers:n};
  const boosted=I.has(state,'D11-3'),stop=!I.has(state,'D10')||!state.treeSuperAutomationEnabled;
  const rate=profile.quantities?.super??profile.superRate,fee=treePrice(rank(profile.rank),boosted);
  // A negative tower coordinate is the exact reciprocal of the same positive
  // coordinate. Divide out the matching frozen atom before scaling the time.
  const inverse=fee.layer>=2?B.Decimal.fromComponents_noNormalize(1,fee.layer,-fee.mag):null;
  const fundingRate=profile.quantities?.funding??(inverse&&A.isAmount(rate)&&A.wordView(rate).includes(String(inverse))
   ?A.divide(rate,inverse):treeFunds(rate,rank(profile.rank),boosted));
  const income=multiplyFunding(fundingRate,seconds);
  return advanceTree(branch,seconds,M.maximumTree(state),stop,boosted,income);
 }
 function bankTree(n,amount){const t=n.tree;let r=treeRecord(t,false);r=creditFunding(r,treeFunds(amount,rank(t.rank),false),!!r.context.unitFees);const x=settleFunding(r,treeModel(r),{previous:rank(t.rank),limit:0});t.batch=C.archiveFunding(r,x);t.superProgress=x.balance.div(treePrice(rank(t.rank),false));delete t.rankBudget;delete t.elapsedBudget;}
 function resetTree(t,discard=false){delete t.elapsedBudget;if(discard){delete t.batch;delete t.rankBudget;return;}if(t.batch?.context.unitFees){
   const current=rank(t.rank),r=readFunding(t.batch);
   const paid=settleFunding(r,treeModel(r),{previous:current,limit:0});
   const change=paid.change??L.subtract(fundingWords(r),[String(paid.spent)]);
   const words=r.context.boosted?L.multiply(change,[String(B.BN(1.2).pow(current))]):change;
   const balance=B.max(0,L.value(words));
   t.batch=C.rebase({count:current,change:words,balance},treeContext(current,false));
   t.superProgress=balance.div(treePrice(current,false));
   return;
  }
  if(t.batch)t.batch=withTail(C.create({n0:rank(t.rank),context:{boosted:false,award:rank(t.rank).lt(3)?3:1},funding:B.BN(t.superProgress).mul(treePrice(rank(t.rank),false)),acc:t.batch.acc}),t.batch.fundingTail);}
 function prepare(state,operation={}){
  const copy=W.Core.State.cloneForSimulation(state),n=M.get(copy),kind=operation.kind;
  if(!M.isUnlocked(copy))throw Error('Closed rank domain is locked');
  const input=operation.funding??B.ZERO;let r,x,limit;
  if(kind==='g-raw'){
   if(n.fractalLevel!==5||rank(n.gIndex).lte(0))throw Error('G work is not active');
   r=gRecord(n,copy,'raw');r=creditFunding(r,input,!!r.context.unitFees);limit=maxCount(n.gIndex,M.maximumG(copy));if(operation.limit!=null)limit=limit==null?B.BN(operation.limit):B.min(limit,operation.limit);
   x=settleFunding(r,G.model(r.n0,r.context),{previous:rank(n.gIndex),limit});writeG(n,r,x);
  }else if(kind==='tree-raw'){
   if(n.tree.phase!=='super'||!M.treeUnlocked(copy))throw Error('TREE work is not active');
   const current=rank(n.tree.rank);
   r=treeRecord(n.tree,false);
   r=creditFunding(r,treeFunds(input,current,false),!!r.context.unitFees||current.add(1).eq(current));
   x=settleTree(copy,r,M.maximumTree(copy),!I.has(copy,'D10')||!copy.treeSuperAutomationEnabled,operation.limit);
  }else throw Error('Unknown closed rank operation');
  return {state:copy,result:x};
 }
 function prepareWork(state,operation,{isCurrent=()=>true}={}){
  const key=JSON.stringify(W.Core.State.toSerializable(state));let value=null,cancelled=false;
  const current=()=>!cancelled&&isCurrent()&&JSON.stringify(W.Core.State.toSerializable(state))===key;
  const check=()=>{if(!current()){cancelled=true;throw Object.assign(Error('Closed rank work cancelled or stale'),{code:'rank-work-stale'});}};
  const inner=W.Core.CertifiedRankMath.createWork(()=>prepare(state,operation),{isCurrent:current});
  return Object.freeze({advance(budget={}){check();const result=inner.advance(typeof budget==='number'?{deadline:budget}:budget);if(result.done)value=inner.result();return result;},cancel(){cancelled=true;inner.cancel();value=null;},result(){check();if(!value)throw Error('Closed rank work not completed');return value;}});
 }
 function validate(n){
  const t=n.tree;
  if(n.gBatch&&(n.gBudget||!B.parseFinite(n.superProgress)||B.lt(n.superProgress,0)||n.superResidual?.length))
   throw Error('Mixed closed G state');
  if(t.batch&&(t.rankBudget||!B.parseFinite(t.superProgress)||B.lt(t.superProgress,0)))
   throw Error('Mixed closed TREE state');
  function check(stored,current,model,progress,expected){
   const prior=readFunding(stored);
   let curve;
   const r=C.restorePayment(prior,current,m=>{
    if(curve==null)curve=model(prior);
    const price=curve.cost(m);
    const balance=curve.quoteWords?
     L.value(L.subtract(fundingWords(prior),C.quoteWords(curve,m,price))):
     prior.funding.sub(price);
    return progress(balance,prior).cmp(expected);
   });
   if(r.version===2)settleFunding(r,curve??model(r),{previous:current,limit:0});
   return prior===r?stored:r;
  }
  const g=n.gBatch&&check(n.gBatch,rank(n.gIndex),r=>G.model(r.n0,r.context),
   (v,r)=>v.mul(r.context.pricing==='base'?M.milestoneMultiplier(n.gIndex):1),n.superProgress);
  const tree=t.batch&&check(t.batch,rank(t.rank),treeModel,
   (v,r)=>v.div(treePrice(rank(t.rank),r.context.boosted)),t.superProgress);
  if(g!==n.gBatch)n.gBatch=g;
  if(tree!==t.batch)t.batch=tree;
  return n;
 }
 function migrate(state){const n=M.get(state);if(rank(n.gIndex).gt(0)&&!n.gBatch){const r=gRecord(n,state,'raw');n.gBatch=r;delete n.gBudget;n.superResidual=[];n.superProgress=r.funding;}if(!n.tree.batch){const boosted=I.has(state,'D11-3')&&n.tree.phase==='super',r=treeRecord(n.tree,boosted);n.tree.batch=r;delete n.tree.rankBudget;delete n.tree.elapsedBudget;}return n;}
 W.Meta.ClosedRankSettlement=Object.freeze({enabled,readFunding,prepare,prepareWork,advanceGSteps,advanceG,frozenG,advanceTree,advanceTreeSingle,frozenTree,bankTree,resetTree,validate,migrate,treePrice,treeModel,completedTreeWork,downQ});
}(window.WIS));
