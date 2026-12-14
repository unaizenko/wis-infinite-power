(function(W){
 'use strict';
 const C=W.Core.ClosedFormBatch,B=W.Core.BigNum;
 function upgrade(target,legacyPricing=false,legacyReceipt=false){
  return W.Core.State.normalizationTask('closed-batch-upgrade',[target,legacyPricing,legacyReceipt],()=>upgradeSteps(target,legacyPricing,legacyReceipt));
 }
 function* upgradeSteps(target,legacyPricing,legacyReceipt){
  if(target.meta.closedBatchModel===2)return yield ()=>validate(target,legacyPricing,legacyReceipt);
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
 function validate(state,legacyPricing=false,legacyReceipt=false){
  if(state.meta.closedBatchModel!==2)return state;
  W.Meta.ClosedTreasures.validate(state,legacyPricing,legacyReceipt);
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
 function recovery(recovery){if(recovery?.tasks?.length&&(recovery.numericModelVersion!==2||![3,4].includes(recovery.settlementRule)))throw Object.assign(Error('旧结算任务尚未到可转换提交边界；原存档与剩余时间保留，请先用旧开发构建完成或暂停导入'),{code:'CLOSED_RECOVERY_PROTECTED'});}
 W.Core.ClosedBatchMigration=Object.freeze({version:2,upgrade,validate,recovery});
}(window.WIS));
