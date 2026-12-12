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
 function readFunding(raw){
  const r=C.read(raw),tail=raw.fundingTail;
  if(tail===undefined)return r;
  if(!Array.isArray(tail)||tail.some(word=>typeof word!=='string'))throw Error('Invalid rank funding residual');
  return withTail(r,L.safeNormalize(tail));
 }
 function withTail(r,tail){if(tail?.length)r.fundingTail=tail;return r;}
 function fundingWords(r){return L.add([String(r.funding),String(r.acc)],r.fundingTail||[]);}
 function packFunding(r,words){
  const correction=L.subtract(words,[String(r.funding)]);
  let acc;
  try{acc=L.value(correction);}catch(error){
   if(error.capacity!==true)throw error;
   // The scalar error term is optional. Keep the complete signed correction
   // when its scalar projection needs an unavailable tower logarithm.
   return withTail(C.create({...r,acc:0}),correction);
  }
  return withTail(C.create({...r,acc}),L.subtract(correction,[String(acc)]));
 }
 function multiplyFunding(value,factor){return A?.isAmount(value)?A.multiply(value,factor):B.mul(value,factor);}
 function creditFunding(r,input,exactCredit=false){
  const projected=project(input);
  const next=C.credit(r,projected).record;
  if(!exactCredit&&!r.fundingTail?.length&&(!A?.isAmount(input)||!input.tail.length))return next;
  return packFunding(next,L.add(fundingWords(r),A.words(input)));
 }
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
  if(!r.fundingTail?.length)return C.solve(r,curve,options);
  // Each curve fee is a representable Decimal. Its floor comparison
  // is exact even when the budget has more than two signed coordinates.
  const words=fundingWords(r),floor=fundingFloor(words);
  const result=C.solve(C.create({...r,funding:floor,acc:0}),curve,options);
  return {...result,record:r,balance:B.max(0,r.funding.sub(result.spent)),acc:r.acc};
 }
 function reanchorFunding(r,result,context=r.context){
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
  const same=r&&['pricing','d6','reward','challenge','costModel','rewardAboveOne'].every(k=>(r.context[k]??null)===(spec[k]??null))&&B.eq(r.context.treeDelta??0,spec.treeDelta);
  if(!same){
   let money=B.BN(n.superProgress||0),acc=r?.acc||B.ZERO;
   if(r){const previousRules={...r.context,costModel:r.context.costModel??'legacy',rewardAboveOne:r.context.rewardAboveOne===true};const paid=['anchored-v2','anchored-v3','anchored-v4'].includes(r.context.costModel)?G.model(r.n0,previousRules).cost(rank(n.gIndex).sub(r.n0)):G.cost(r.n0,rank(n.gIndex).sub(r.n0),previousRules);money=B.max(0,r.funding.sub(paid));if(r.context.pricing==='base')money=money.mul(M.milestoneMultiplier(n.gIndex));}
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
  n.gBatch=r;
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
  const qRate=seconds>0&&!options.fixedSources?yield ()=>W.Core.Penalties.cultivationGain(state,I.fractalGainMultiplier(state,4)):B.ONE;
  const fixed=seconds>0&&options.fixedSources?yield ()=>M.fractalMultiplier(q,n.beyondFractal):null;
  const speed=seconds>0?yield ()=>I.gSpeedMultiplier(state):B.ONE;
  function at(time){
   if(time===0)return initial;
   const t=A.from(time);
   const exposure=options.fixedSources?A.multiply(A.scale(t,M.BASE_SUPER_SPEED),fixed):
    B.eq(qRate,1)?M.exposureQuantity(q,t,n.beyondFractal):A.divide(M.exposureQuantity(q,A.multiply(t,qRate),n.beyondFractal),qRate);
   let earned=A.multiply(exposure,speed);
   if(pricing==='raw')earned=A.multiply(earned,M.milestoneMultiplier(n.gIndex));
   return creditFunding(initial,earned);
  }
  const final=yield ()=>at(seconds);
  const result=yield ()=>settleFunding(final,curve,{previous:old,limit:maxCount(old,maximum)});
  let crossingSeconds=seconds;
  if(findCrossing&&result.count.gte(64)){
   const target=yield ()=>curve.cost(B.BN(64).sub(initial.n0));
   const paid=yield ()=>curve.cost(old.sub(initial.n0));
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
 function frozenG(n,seconds,profile){if(!profile.active)return;let r=gRecord(n,profile.requirementState,'raw'),earned=profile.quantityRate?A.scale(profile.quantityRate,seconds):B.mul(profile.rate,seconds);r=creditFunding(r,earned);writeG(n,r,settleFunding(r,G.model(r.n0,r.context),{previous:rank(n.gIndex),limit:maxCount(n.gIndex,profile.maximum)}));}
 function treePrice(n,boosted){const target=n.lt(3)?B.BN(3):n.add(1),raw=B.BN(28800).mul(B.BN(1.4).pow(target.sub(3)));if(!boosted)return raw;
  const boost=B.BN(1.2).pow(n);
  if(raw.layer>=2&&raw.eq(boost)){
   // The represented numerator and denominator can coincide even though
   // their exact ratio grows as (7/6)^n. Combine bases before projection.
   return W.Core.RankMath.evaluatePowerRatio([{base:1.4,rank:n,origin:2,anchor:28800}],[{base:1.2,rank:n,origin:0,anchor:1}]);
  }
  return raw.div(boost);
 }
 function treeModel(r){return C.geometric(treePrice(r.n0,r.context.boosted),B.BN(r.context.boosted?7/6:1.4).ln());}
 function treeRecord(t,boosted){
  const current=rank(t.rank);
  let r=t.batch&&readFunding(t.batch);
  // Prior manual completions kept the three-rank award on the ledger.
  // Close exactly the batches already published, using their historical prices.
  if(r&&r.n0.lt(3)&&current.gte(3)){
   const paid=settleFunding(r,treeModel(r),{previous:current,limit:0});
   r=withTail(C.create({n0:current,context:{boosted:r.context.boosted,award:1},funding:paid.balance,acc:r.acc}),r.fundingTail);
  }
  if(r&&r.context.boosted===boosted)return r;
  const price=treePrice(current,boosted);
  let p=B.BN(t.superProgress||0);
  if(t.rankBudget)p=downQ(Budget.view(t.rankBudget).progress);
  if(r){
   const paid=settleFunding(r,treeModel(r),{previous:current,limit:0});
   const factor=B.BN(1.2).pow(current);
   const convert=value=>boosted?value.div(factor):value.mul(factor);
   return withTail(C.create({n0:current,context:{boosted,award:current.lt(3)?3:1},funding:convert(paid.balance),acc:convert(r.acc)}),scaledTail(r,factor,boosted));
  }
  return C.create({n0:current,context:{boosted,award:current.lt(3)?3:1},funding:p.mul(price)});
 }
 function treeIncome(state,seconds,exactCredit=false){
  const t=M.get(state).tree,exposure=M.treeTimeExposure(t.superElapsedSeconds,seconds,I.has(state,'D11-1'));
  const amplify=I.has(state,'D11-2')?M.treeEffect(state,'amplify'):1;
  const entry=M.treeTempoEntryMultiplier(state);
  return exactCredit?A.multiply(entry,A.multiply(amplify,exposure)):B.mul(entry,B.mul(amplify,exposure));
 }
 function completedTreeWork(t){
  const r=readFunding(t.batch),prior=settleFunding(r,treeModel(r),{previous:rank(t.rank),limit:0});
  const balance=A.project(A.fromParts(0,L.subtract(fundingWords(r),[String(prior.spent)])));
  return r.context.boosted?B.mul(balance,B.BN(1.2).pow(rank(t.rank))):balance;
 }
 function writeTree(n,r,result,maximum,stop){
  const t=n.tree,old=rank(t.rank);
  if(result.gained.gt(0))t.rank=result.exactRank??packed(result.count);
  if(r.n0.lt(3)&&result.gained.gt(0)){
   r=reanchorFunding(r,result,{boosted:r.context.boosted,award:1});
  }
  t.batch=r;t.superProgress=result.balance.div(treePrice(result.count,r.context.boosted));
  delete t.rankBudget;delete t.elapsedBudget;
  if(n.rankBasis)n.rankBasis.tree.targetRank=W.Core.RankBasis.target(t.rank);
  if(maximum!=null&&result.count.gte(rank(maximum))){t.phase='complete';t.superProgress=B.ONE;return;}
  if(stop&&result.gained.gt(0)){
   t.phase='explicit';t.superEntryMultiplier=1;t.superElapsedSeconds=B.ZERO;
   if(r.context.boosted){
    // This stopped interval earned the boost of the rank at its start.
    const factor=B.BN(1.2).pow(old),funding=result.balance.mul(factor);
    t.batch=withTail(C.create({n0:result.count,context:{boosted:false,award:1},funding,acc:r.acc.mul(factor)}),scaledTail(r,factor));
    t.superProgress=funding.div(treePrice(result.count,false));
   }
  }
 }
 // A one-target action still has an exact successor when the absolute
 // Decimal counter cannot move by one. Close earlier published work at its
 // existing price, debit ONE current fee and start the new target with the
 // balance. Use the ordinary two-coordinate funding record for persistence.
 function solveTreeBatch(t,r,limit){
  const old=rank(t.rank),model=treeModel(r);
  if(!W.Core.Amount?.enabled()||limit==null||!B.eq(limit,1)||!old.add(1).eq(old))
   return settleFunding(r,model,{previous:old,limit});
  const prior=settleFunding(r,model,{previous:old,limit:0});
  const anchored=reanchorFunding(r,prior),fee=treePrice(old,r.context.boosted);
  if(!fee.gt(0)||(anchored.fundingTail?.length?L.strict.compare(fundingWords(anchored),[String(fee)]):C.compareFunds(anchored,fee))<0)return prior;
  const funds=A.fromParts(0,fundingWords(anchored)),remaining=A.subtract(funds,fee);
  const balance=A.project(remaining),acc=L.value(L.subtract(A.words(remaining),[String(balance)]));
  const exactRank=R.add(t.rank,1),count=rank(exactRank);
  const record=withTail(C.create({n0:count,context:{boosted:r.context.boosted,award:1},funding:balance,acc}),L.subtract(A.words(remaining),[String(balance),String(acc)]));
  return {...prior,record,batches:B.ONE,count,gained:B.ONE,spent:fee,balance,acc,exactRank};
 }
 function settleTree(n,r,maximum,stop,batchLimit=null,seconds=0){
  const old=rank(n.tree.rank);
  let limit=maxCount(old,maximum);
  if(batchLimit!=null)limit=limit==null?B.BN(batchLimit):B.min(limit,batchLimit);
  if(stop)limit=limit==null?B.ONE:B.min(limit,1);
  const first=r.n0.lt(3);
  let x=solveTreeBatch(n.tree,r,first?B.min(limit??1,1):limit);
  if(x.exactRank!==undefined)r=x.record;
  if(first&&x.gained.gt(0)&&!stop&&(maximum==null||rank(maximum).gt(3))&&(batchLimit==null||B.gt(batchLimit,1))){
   r=reanchorFunding(r,x,{boosted:r.context.boosted,award:1});
   let rest=maxCount(x.count,maximum);
   if(batchLimit!=null){const remaining=B.sub(batchLimit,1);rest=rest==null?remaining:B.min(rest,remaining);}
   x=settleFunding(r,treeModel(r),{previous:x.count,limit:rest});
   x={...x,gained:x.count.sub(old)};
  }
  if(seconds>0)n.tree.superElapsedSeconds=B.add(n.tree.superElapsedSeconds,seconds);
  writeTree(n,r,x,maximum,stop);
  return x;
 }
 function advanceTree(state,seconds,maximum,stop=false,boosted=false,frozenIncome=null){
  const n=M.get(state),t=n.tree;
  let r=treeRecord(t,boosted);
  if(seconds>0){
   const current=rank(t.rank),single=stop&&current.add(1).eq(current);
   r=creditFunding(r,frozenIncome===null?treeIncome(state,seconds,single):frozenIncome,single);
  }
  return settleTree(n,r,maximum,stop,null,seconds);
 }
 function advanceTreeSingle(state,seconds,maximum){
  const n=M.get(state),t=n.tree,old=rank(t.rank);
  let r=treeRecord(t,false),x=solveTreeBatch(t,r,B.ONE),used=0,remaining=seconds;
  if(x.gained.eq(0)){
   // A manual target at an indistinguishable absolute rank uses one current
   // fee. Otherwise the record's cost also includes earlier published batches.
   const single=old.add(1).eq(old);
   if(single)r=reanchorFunding(r,x);
   const target=single?treePrice(old,false):treeModel(r).cost(x.batches.add(1));
   const need=A.fromParts(0,L.subtract([String(target)],fundingWords(r)));
   const income=treeIncome(state,seconds,single);
   if(A.compare(income,need)<0){
    used=seconds;remaining=0;
    x=settleTree(n,creditFunding(r,income,single),maximum,true,1,used);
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
    const paid=C.create({...r,funding:target,acc:0});
    x=settleTree(n,paid,maximum,true,1,used);
   }
  }else writeTree(n,x.record,x,maximum,true);
  if(I.has(state,'D8')){const gain=M.treeConstructionQuantityGain(state,used);M.addTreeQuantity(t,'construction',gain);M.addTreeQuantity(t,'totalConstruction',gain);}
  if(t.phase==='explicit'){M.setTreeQuantity(t,'sequenceWork',A.from(0));if(!I.has(state,'D8'))M.setTreeQuantity(t,'construction',A.from(0));const gain=M.treeConstructionQuantityGain(state,remaining);M.addTreeQuantity(t,'construction',gain);M.addTreeQuantity(t,'totalConstruction',gain);M.addTreeQuantity(t,'sequenceWork',M.treeSequenceQuantityGain(state,gain));}return x;
 }
 function frozenTree(n,state,seconds,profile){
  const branch=W.Core.State.shallowBranch(state);branch.meta={...state.meta,bigNumbers:n};
  const boosted=I.has(state,'D11-3'),stop=!I.has(state,'D10')||!state.treeSuperAutomationEnabled;
  const rate=profile.quantities?.super??profile.superRate,fee=treePrice(rank(profile.rank),boosted);
  // A negative tower coordinate is the exact reciprocal of the same positive
  // coordinate. Divide out the matching frozen atom before scaling the time.
  const inverse=fee.layer>=2?B.Decimal.fromComponents_noNormalize(1,fee.layer,-fee.mag):null;
  const fundingRate=profile.quantities?.funding??(inverse&&A.isAmount(rate)&&A.wordView(rate).includes(String(inverse))
   ?A.divide(rate,inverse):multiplyFunding(rate,fee));
  const income=multiplyFunding(fundingRate,seconds);
  return advanceTree(branch,seconds,M.maximumTree(state),stop,boosted,income);
 }
 function bankTree(n,amount){const t=n.tree;let r=treeRecord(t,false);r=creditFunding(r,multiplyFunding(amount,treePrice(rank(t.rank),false)));const x=settleFunding(r,treeModel(r),{previous:rank(t.rank),limit:0});t.batch=r;t.superProgress=x.balance.div(treePrice(rank(t.rank),false));delete t.rankBudget;delete t.elapsedBudget;}
 function resetTree(t,discard=false){delete t.elapsedBudget;if(discard){delete t.batch;delete t.rankBudget;return;}if(t.batch)t.batch=withTail(C.create({n0:rank(t.rank),context:{boosted:false,award:rank(t.rank).lt(3)?3:1},funding:B.BN(t.superProgress).mul(treePrice(rank(t.rank),false)),acc:t.batch.acc}),t.batch.fundingTail);}
 function prepare(state,operation={}){
  const copy=W.Core.State.cloneForSimulation(state),n=M.get(copy),kind=operation.kind;
  if(!M.isUnlocked(copy))throw Error('Closed rank domain is locked');
  const input=operation.funding??B.ZERO;let r,x,limit;
  if(kind==='g-raw'){
   if(n.fractalLevel!==5||rank(n.gIndex).lte(0))throw Error('G work is not active');
   r=creditFunding(gRecord(n,copy,'raw'),input);limit=maxCount(n.gIndex,M.maximumG(copy));if(operation.limit!=null)limit=limit==null?B.BN(operation.limit):B.min(limit,operation.limit);
   x=settleFunding(r,G.model(r.n0,r.context),{previous:rank(n.gIndex),limit});writeG(n,r,x);
  }else if(kind==='tree-raw'){
   if(n.tree.phase!=='super'||!M.treeUnlocked(copy))throw Error('TREE work is not active');
   r=creditFunding(treeRecord(n.tree,false),multiplyFunding(input,treePrice(rank(n.tree.rank),false)));
   x=settleTree(n,r,M.maximumTree(copy),!I.has(copy,'D10')||!copy.treeSuperAutomationEnabled,operation.limit);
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
 function validate(n){if(n.gBatch){C.read(n.gBatch);if(n.gBudget||!B.parseFinite(n.superProgress)||B.lt(n.superProgress,0)||n.superResidual?.length)throw Error('Mixed closed G state');}if(n.tree.batch){C.read(n.tree.batch);if(n.tree.rankBudget||!B.parseFinite(n.tree.superProgress)||B.lt(n.tree.superProgress,0))throw Error('Mixed closed TREE state');}return n;}
 function migrate(state){const n=M.get(state);if(rank(n.gIndex).gt(0)&&!n.gBatch){const r=gRecord(n,state,'raw');n.gBatch=r;delete n.gBudget;n.superResidual=[];n.superProgress=r.funding;}if(!n.tree.batch){const boosted=I.has(state,'D11-3')&&n.tree.phase==='super',r=treeRecord(n.tree,boosted);n.tree.batch=r;delete n.tree.rankBudget;delete n.tree.elapsedBudget;}return n;}
 W.Meta.ClosedRankSettlement=Object.freeze({enabled,readFunding,prepare,prepareWork,advanceGSteps,advanceG,frozenG,advanceTree,advanceTreeSingle,frozenTree,bankTree,resetTree,validate,migrate,treePrice,treeModel,completedTreeWork,downQ});
}(window.WIS));
