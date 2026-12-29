(function(W){
 'use strict';
 const C=W.Core.ClosedFormBatch,B=W.Core.BigNum;
 // Pre-receipt readers charged ceil((stock - origin) / award). At a
 // projection tie this is a historical coordinate, not a new buy-max.
 // Do not expose this fallback to live solves or modern envelopes.
 function historicalCoordinate(record,count){
  if(record.version!==1||count.layer!==1||!count.gt(record.n0))return null;
  try{C.restorePayment(record,count);return null;}
  catch(error){if(error.reason!=='legacy-batch-tie')throw error;}
  const award=B.BN(record.context.award??1);
  if(award.layer||!award.gt(0)||!award.floor().eq(award))return null;
  const m=count.sub(record.n0).div(award).ceil();
  return m.gt(0)&&m.floor().eq(m)?m:null;
 }
 function* historicalSteps(data,source){
  const meta=data.meta;
  if(meta?.closedBatchModel!==2||meta.challenges?.activeChallenge||meta.challenges?.returnPoint)return data;
  const oldPrice=source.imprintPriceVersion===undefined;
  if(!oldPrice&&source.schemaVersion!==77)return data;
  const treasures=meta.treasureBatch;
  let changed=null;
  for(const key of W.Meta.Treasures.keys){
   const raw=treasures?.[key];
   if(!raw||raw.version!==1||raw.context?.type!=='exponential'||raw.sourcePrefix||
      meta.treasureProgressPending?.[key]?.length||meta.treasureProgressStatus?.[key]?.code!=='closed-form-batch'||
      meta.treasureProgressResidualTail?.[key]?.length||meta.treasureProgressFinite?.[key]||
      meta.treasureCredits?.[key])continue;
   const count=B.parseFinite(meta.treasures?.[key]);
   if(!count||count.lt(1e14)||!count.floor().eq(count))continue;
   const replacement=yield ()=>legacyTreasure(meta,key,raw,count,oldPrice);
   if(replacement){
    if(!changed)changed={...treasures};
    changed[key]=replacement;
   }
  }
  const ranks=oldPrice&&meta.bigNumbers?yield ()=>legacyRanks(meta.bigNumbers):null;
  const immortal=data.cultivation?.systems?.immortal;
  const upgraded=oldPrice&&immortal?yield ()=>legacyNatural(immortal):null;
  if(!changed&&!ranks&&!upgraded)return data;
  const result={...data,meta:{...meta,...(changed?{treasureBatch:changed}:{}),...(ranks?{bigNumbers:ranks}:{})}};
  if(upgraded)result.cultivation={...data.cultivation,systems:{...data.cultivation.systems,immortal:upgraded}};
  return result;
 }
 function legacyNatural(owner){
  const rewards=owner.progress?.explorationRewards,raw=rewards?.naturalBatch,point=rewards?.natural;
  if(raw?.version!==1||raw.context?.region!==1||raw.context.award!==1||raw.context.naturalPages!==undefined||
     raw.fundingTail?.length||rewards.levelResidual?.length||point?.version!==1||point.residual?.length)return null;
  const n=B.parseFinite(owner.abilities?.naturalTreasureLevel);
  if(!n||n.layer!==1||!n.floor().eq(n))return null;
  const N=W.Cultivation.ClosedNatural,r=N.readBatch(raw),m=historicalCoordinate(r,n);
  if(!m||!r.n0.add(m).floor().eq(n)||r.acc.sign)return null;
  const curve=N.curve(r),price=curve.cost(m),net=r.funding.sub(price);
  if(net.lt(0)||!C.coversLedger(C.fundingWords(r),curve,m,price))return null;
  const expected=N.point(n,net);
  if(!['requirement','remaining','carry'].every(k=>point[k]===expected[k]))return null;
  const naturalBatch=C.recordPayment(r,{count:n,batches:m});
  N.validatePayment(naturalBatch,n);
  return {...owner,progress:{...owner.progress,explorationRewards:{...rewards,naturalBatch}}};
 }
 function legacyTreasure(meta,key,raw,n,oldPrice){
  const r=C.read(raw),spec=r.context,a=B.BN(spec.award),base=W.Meta.TreasureRules[key];
  if(!base||base.type!=='exponential'||spec.key!==key||!a.gt(0)||a.layer||!a.floor().eq(a)||
     !n.gt(r.n0)||!r.n0.floor().eq(r.n0)||spec.scale!=null||spec.exponent!=null)return null;
  const matches=(b,q)=>spec.base===String(b)&&spec.q===String(q);
  if(!matches(base.base,base.q)&&!(base.immortal&&matches(B.BN(base.base).sqrt(),B.BN(base.q).sqrt())))return null;
  const small=n.layer===0&&a.eq(2)&&spec.q==='0.5'&&key.endsWith('Imprint');
  if(!oldPrice&&(!small||!raw.fundingTail?.length))return null;
  const m=small?n.sub(r.n0).div(a):historicalCoordinate(r,n);
  if(!m||!m.gt(0)||!m.floor().eq(m))return null;
  // Use the persisted curve, not the player's current bonuses.
  const curve=W.Meta.ClosedTreasures.model(null,key,r.n0,a,spec),paid=curve.cost(m);
  const balance=B.parseFinite(meta.treasureProgress?.[key]??0);
  if(!balance||balance.lt(0)||!B.max(0,r.funding.sub(paid)).eq(balance))return null;
  // With an imprint marker, require evidence of an actual scalar debit.
  // Equal projections alone cannot identify that historical reader.
  if(!oldPrice&&(!balance.gt(0)||!balance.lt(r.funding)))return null;
  const record=C.readFunding(raw),words=C.fundingWords(record),L=W.Core.AmountLedger;
  const published=r.n0.add(a.mul(m)).floor();
  if(!small&&published.eq(n)){
   if(!C.coversLedger(words,curve,m,paid))return null;
   return {...raw,...C.recordPayment(r,{count:n,batches:m})};
  }
  if(meta.treasureStockResidual?.[key]?.length||!a.eq(2)||!key.endsWith('Imprint')||
     !B.BN(meta.treasureProgressResidual?.[key]??0).eq(0))return null;
  if(small){
   // Rebase only if exact repricing really rejects the historical order.
   // Consecutive historical prices can round to the same scalar.
   if(!published.eq(n)||!curve.quoteBounds||paid.layer!==1||paid.mag<2**32||
      C.coversLedger(words,curve,m,paid))return null;
   const next=curve.quoteBounds(m.add(1),64);
   if(!next||L.compare(words,next.lo)>=0)return null;
  }else if(spec.q!=='0.1'||!m.layer||!raw.fundingTail?.length||
           paid.layer!==2||paid.mag!==n.mag||published.layer!==n.layer||
           Math.abs(published.mag-n.mag)>Number.EPSILON*n.mag)return null;
  // The old price is debited ONCE from the full signed purse, never from
  // the display alone. A distinct legacy inverse may fail to reproduce the
  // rounded stock. In that case start the new curve at the published stock.
  if(!paid.gt(0)||L.compare(words,[String(paid)])<0)return null;
  const net=L.subtract(words,[String(paid)]),tail=L.subtract(net,[String(balance)]);
  const anchor=C.withTail(C.create({n0:n,context:spec,funding:balance}),tail);
  if(L.compare(C.fundingWords(anchor),net)!==0)return null;
  return anchor;
 }
 function legacyRanks(n){
  const R=W.Core.Rank,closed=W.Meta.ClosedRankSettlement;
  let result=null;
  for(const tree of [false,true]){
   const owner=tree?n.tree:n,stored=tree?owner?.batch:n.gBatch;
   if(stored?.version!==1||stored.fundingTail?.length||owner.rankBudget||owner.gBudget||owner.superResidual?.length)continue;
   const r=C.readFunding(stored);
   if(r.context.challenge||r.context.award!==1)continue;
   const count=R.project(R.read(tree?owner.rank:n.gIndex)),m=historicalCoordinate(r,count);
   if(!m||!r.n0.add(m).floor().eq(count))continue;
   const model=tree?closed.treeModel(r):W.Meta.ClosedRankCost.model(r.n0,r.context);
   const price=model.cost(m),net=r.funding.sub(price);
   const progress=tree?net.div(closed.treePrice(count,r.context.boosted)):
    r.context.pricing==='raw'?net:null;
   if(!progress||net.lt(0)||String(progress)!==String(owner.superProgress)||
      !C.coversLedger(C.fundingWords(r),model,m,price))continue;
   const receipt=C.recordPayment(r,{count,batches:m});
   result=tree?{...(result||n),tree:{...owner,batch:receipt}}:{...n,gBatch:receipt};
  }
  return result;
 }
 function historical(data,source){
  if(![76,77].includes(source.schemaVersion)||source.version!==source.schemaVersion||
     source.numericModelVersion!==2||source.numericTailPolicyVersion!==3||source.numericEconomyPolicyVersion!==1||
     source.settlementRule!==4||source.pricingRuleVersion!==undefined||source.paymentReceiptVersion!==undefined)return data;
  return W.Core.State.normalizationTask('historical-closed-payments',[data,source],()=>historicalSteps(data,source));
 }
 function upgrade(target,legacyPricing=false,legacyReceipt=false,writer=null){
  return W.Core.State.normalizationTask('closed-batch-upgrade',[target,legacyPricing,legacyReceipt,writer],()=>upgradeSteps(target,legacyPricing,legacyReceipt,writer));
 }
 function* upgradeSteps(target,legacyPricing,legacyReceipt,writer){
  if(target.meta.closedBatchModel===2)return yield ()=>validate(target,legacyPricing,legacyReceipt,writer);
  // Keep the copy private across proof suspensions. Never publish an
  // incomplete batch, even if the load is cancelled during validation.
  const state=yield ()=>W.Core.State.cloneForSimulation(target);
  state.meta.closedBatchModel=2;
  yield ()=>W.Meta.ClosedTreasures.ensure(state);
  yield ()=>W.Meta.ClosedRankSettlement.migrate(state);
  const P=W.Cultivation.ExplorationProgress,p=yield ()=>P.ensure(state);
  const level=yield ()=>W.Meta.ClosedTreasures.down(P.levelWords(state)).floor();
  const words=yield ()=>W.Core.Amount.words(W.Core.FiniteProgress.quantity(p.natural));
  const money=yield ()=>W.Meta.ClosedTreasures.down(words);
  const natural=yield ()=>W.Cultivation.ClosedNatural.point(level,money);
  const naturalBatch=yield ()=>C.packFunding(C.create({n0:level,context:{region:level.lt(10)?0:1,award:1},funding:money}),words);
  state.naturalTreasureLevel=level;
  state.explorationRewards={...p,natural,levelResidual:[],naturalBatch};
  state.meta.closedBatchMigration={version:1,fromNumericModel:1,fromSettlementRule:2,accInitializedToZero:true};
  yield ()=>validate(state);
  target.meta=state.meta;
  target.naturalTreasureLevel=state.naturalTreasureLevel;
  target.explorationRewards=state.explorationRewards;
  return target;
 }
 function validate(state,legacyPricing=false,legacyReceipt=false,writer=null){
  if(state.meta.closedBatchModel!==2)return state;
  W.Meta.ClosedTreasures.validate(state,legacyPricing,legacyReceipt,writer);
  W.Meta.ClosedRankSettlement.validate(state.meta.bigNumbers);
  const p=state.explorationRewards;
  if(p?.naturalBatch){
   if(p.levelResidual?.length)throw Error('Closed natural reward still has tails');
   const N=W.Cultivation.ClosedNatural,prior=N.readBatch(p.naturalBatch);
   const r=C.restorePayment(prior,state.naturalTreasureLevel);
   N.validatePayment(r,state.naturalTreasureLevel);
   if(prior!==r)p.naturalBatch=r;
   else if(r.context.naturalPages===1&&p.naturalBatch.fundingTail!==r.fundingTail)
    p.naturalBatch={...p.naturalBatch,fundingTail:r.fundingTail};
  }
  return state;
 }
 function recovery(recovery){if(recovery?.tasks?.length&&(recovery.numericModelVersion!==2||![3,4,5,6,7].includes(recovery.settlementRule)))throw Object.assign(Error('旧结算任务尚未到可转换提交边界；原存档与剩余时间保留，请先用旧开发构建完成或暂停导入'),{code:'CLOSED_RECOVERY_PROTECTED'});}
 // Only an explicit recovery request may reconstruct a tied source. Never
 // dispatch this from prepare(), a save writer, a tick or a pricing query.
 function rescueReceipt(meta,key,raw){
  const rule=W.Meta.TreasureRules[key],spec=raw?.context;
  if(raw?.version!==1||!rule?.immortal||rule.type!=='exponential'||spec?.type!=='exponential'||
     spec.key!==key||spec.scale!=null||spec.exponent!=null||raw.sourcePrefix||
     !raw.fundingTail?.length||meta.treasureProgressPending?.[key]?.length||
     meta.treasureProgressFinite?.[key]||
     meta.treasureProgressResidualTail?.[key]?.length||meta.treasureCredits?.[key]||
     meta.treasureProgressStatus?.[key]?.code!=='closed-form-batch')return null;
  const origin=key==='originImprint',award=Number(spec.award);
  if(![1,2].includes(award)&&!(origin&&Number.isSafeInteger(award)&&award>2&&Number.isInteger(Math.log2(award))))return null;
  const match=(base,q)=>spec.base===String(base)&&spec.q===String(q);
  if(!match(rule.base,rule.q)&&!match(B.BN(rule.base).sqrt(),B.BN(rule.q).sqrt()))return null;
  const r=C.readFunding(raw),n=B.parseFinite(meta.treasures[key]),a=B.BN(award);
  if(n?.layer!==1||!n.gt(r.n0))return null;
  try{C.restorePayment(r,n);return null;}
  catch(e){if(e.reason!=='legacy-batch-tie')throw e;}
  const inverse=n.sub(r.n0).div(a);
  // Preserve the old inverse when payable. A fractional inverse of a
  // multi-award imprint can round up past the funds. Require a bracket.
  const curve=W.Meta.ClosedTreasures.model(null,key,r.n0,a,spec),words=C.fundingWords(r);
  let m=inverse.ceil();
  if(!C.coversLedger(words,curve,m,curve.cost(m))){
   if(!origin||inverse.layer!==0||inverse.floor().eq(m))return null;
   m=inverse.floor();
  }
  if(!m.gt(0)||!r.n0.add(a.mul(m)).floor().eq(n))return null;
  const cost=curve.cost(m),balance=B.parseFinite(meta.treasureProgress[key]);
  if(!cost.gt(0)||!balance||!B.max(0,r.funding.sub(cost)).eq(balance)||
     !C.coversLedger(words,curve,m,cost))return null;
  const receipt=C.recordPayment(r,{count:n,batches:m});
  return {...raw,version:receipt.version,paidBatches:receipt.paidBatches};
 }
 // Upgrade only uniquely reversible old coordinates on the private cold
 // candidate. Ambiguity leaves the whole input intact for explicit recovery.
 function checkpoint(state){
  if(state.meta?.closedBatchModel!==2||state.meta.challenges?.returnPoint||state.meta.challenges?.activeChallenge)return;
  const batches=state.meta.treasureBatch||{};
  const needs=(r,n)=>r?.version===1&&B.BN(n).layer>0&&!B.BN(n).eq(r.n0);
  if(!Object.keys(batches).some(k=>needs(batches[k],state.meta.treasures[k]))&&
     !needs(state.explorationRewards?.naturalBatch,state.naturalTreasureLevel)&&
     state.meta.bigNumbers?.gBatch?.version!==1&&state.meta.bigNumbers?.tree?.batch?.version!==1)return;
  const draft=W.Core.State.cloneForSimulation(state);
  draft.meta={...draft.meta,treasureBatch:{...draft.meta.treasureBatch},
   bigNumbers:{...draft.meta.bigNumbers,tree:{...draft.meta.bigNumbers.tree}}};
  if(draft.explorationRewards)draft.explorationRewards={...draft.explorationRewards};
  validate(draft);
  state.meta=draft.meta;
  if(draft.explorationRewards)state.explorationRewards=draft.explorationRewards;
 }
 W.Core.ClosedBatchMigration=Object.freeze({version:2,rescueReceipt,checkpoint,historical,upgrade,validate,recovery});
}(window.WIS));
