'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {W}=require('./helpers/challenge-runtime.cjs');
const {State:S,Save,BigNum:B,Resources:Q}=W.Core;
const M=W.Cultivation.Martial,T=W.Meta.Treasures,P=W.Meta.TreasureProgress,scale=W.Power.ScaleLogic;
function ready(){
  const s=S.fresh();s.cultivation.active='martial';s.highestScaleIndex=6;
  Q.replaceExact('cultivation.martial.soul',20,s);
  return Save.prepare(Save.envelope(s)).state;
}
const host=s=>W.Simulation.OfflineHeadless.create({domain:s},{checkpoint(){},yield:()=>Promise.resolve()});
const eq=(actual,value)=>assert(B.eq(actual,value),actual+' != '+value);
test('independent purchases stay unlocked after all rebirths and reloading',()=>{
  const s=ready();
  assert(M.buy(s,'dragonEssence'));assert(!M.buy(s,'dragonEssence'));
  eq(M.amount(s,'soul'),10);
  for(const profile of ['scatter','reincarnation','challenge','infinity']){
    const reset=W.Core.Reset.apply(profile,s,S.fresh);
    const loaded=Save.prepare(Save.envelope(reset)).state;
    loaded.cultivation.active='martial';
    assert.equal(P.qualification(loaded,'dragonEssence'),null);
    assert(P.qualification(loaded,'phoenixEssence'));
    assert.equal(M.abilityView(loaded,'dragonEssence').level,1);
    assert(!M.canBuy(loaded,'dragonEssence'));
  }
  Object.assign(s.meta.infinity,{unlocked:true,upgradesUnlocked:true,points:B.BN(1000),totalPointsEarned:B.BN(1000)});
  for(const id of ['C1','C2','C3','C4'])assert(W.Meta.Infinity.purchase(s,id));
  const ring=W.Meta.Infinity.prepareRebirth(s,{challengeKey:'infinityRing'});
  assert(M.essenceUnlocked(ring,'dragonEssence'));
});
test('failed training and previews give no progress, committed training awards once',()=>{
  const s=host(ready()).getState();
  assert(M.buy(s,'phoenixEssence'));
  P.advance(s,'phoenixEssence',29);
  scale.train(false);
  eq(P.view(s,'phoenixEssence').progress,29);
  Q.replaceExact('core.joules',1000,s);
  const before=scale.trainingPowerSource();
  const gain=scale.conversionGainQuantity();
  eq(P.view(s,'phoenixEssence').progress,29);
  scale.train(true);
  assert.equal(W.Core.Amount.compare(Q.readExact('core.power',s),gain),0);
  eq(T.count(s,'phoenixEssence'),1);
  eq(T.count(s,'dragonEssence'),0);
  Q.replaceExact('core.joules',1000,s);
  assert(B.gt(scale.trainingPowerSource(),before));
  scale.train(false);
  eq(P.view(s,'phoenixEssence').progress,1);
});
test('online and frozen automatic income credit the matching imprints only during production',async()=>{
  for(const offline of [true,false]){
    const s=ready();
    for(const key of M.essenceKeys)assert(M.buy(s,key));
    const h=host(s);
    async function step(){
      if(!offline)return h.step.advanceGameStep(.1);
      h.offline.appendCatchUpTask(1,1,{source:'offline',speed:1,sealed:true,randomMode:'state'});
      await h.offline.simulateOfflineProgress(0,0);
    }
    await step();
    for(const key of M.essenceKeys)eq(P.view(h.getState(),key).progress,0);
    const current=h.getState();
    current.runningLevel=1;current.focusPurchased=true;Q.replaceExact('core.joules',1000,current);
    const initialFitness=scale.fitnessJBonus(),initialFocus=scale.rawFocusPowerPerSecond();
    for(const key of M.essenceKeys)P.advance(current,key,29);
    for(let tick=0;tick<(offline?1:10);tick++)await step();
    const end=h.getState();
    for(const key of M.essenceKeys)eq(T.count(end,key),1);
    Q.replaceExact('core.joules',1000,end);
    assert(B.gt(scale.fitnessJBonus(),initialFitness));
    assert(B.gt(scale.rawFocusPowerPerSecond(),initialFocus));
  }
});
