'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const {W} = require('./helpers/challenge-runtime.cjs');
const {State:S, Resources:Q, Amount:A, Save} = W.Core;
const M = W.Cultivation.Martial, key = 'moheImprint';
const eq = (actual, expected) => assert.equal(A.compare(actual, expected), 0);
function ready() {
  const s = S.fresh();
  s.cultivation.active = 'martial';
  s.highestScaleIndex = 6;
  Q.replaceExact('cultivation.martial.soul', 20, s);
  return Save.prepare(Save.envelope(s)).state;
}
test('current city scale gates both purchases, and only actual bonus income earns progress', () => {
  const s = ready(), progress = () => W.Meta.TreasureProgress.view(s,key).progress;
  assert(s.unlockedAchievements.martialMiddleEra);
  const below = S.fresh();
  below.cultivation.active = 'martial';
  below.highestScaleIndex = 5;
  below.lifetimeHighestScaleIndex = 14;
  Q.replaceExact('cultivation.martial.soul', 20, below);
  assert(!M.canBuy(Save.prepare(Save.envelope(below)).state,'wind'));
  assert(M.buy(s,'wind'));
  Q.creditExact('cultivation.martial.body',100,s);
  eq(M.quantity(s,'qi'),10);
  eq(progress(),0);
  assert(M.buy(s,'cloud'));
  assert(s.unlockedAchievements.martialWindCloud);
  eq(M.quantity(s,'soul'),0);
  Q.replaceExact('cultivation.martial.heart',100,s); // Keep this accounting case below both attenuation thresholds.
  M.awardPassive(s,{qi:200,body:100});
  eq(M.quantity(s,'qi'),220);
  eq(M.quantity(s,'body'),220);
  eq(progress(),30);
  Q.replaceExact('cultivation.martial.qi',0,s);
  eq(progress(),30);
  Q.creditExact('cultivation.martial.body',700,s);
  eq(W.Meta.Treasures.count(s,key),1);
  eq(progress(),0);
  const loaded = Save.prepare(JSON.parse(JSON.stringify(Save.envelope(s)))).state;
  eq(W.Meta.Treasures.count(loaded,key),1);
  assert(M.windCloudRatio(loaded).gt(.1));
  loaded.activeChallenge='martialDragon';
  Q.creditExact('cultivation.martial.body',100,loaded);
  eq(M.quantity(loaded,'qi'),70);
});
test('wind and cloud use the receiving stock, including crossings, relief and actual imprint credit', () => {
  for (const [target,source] of [['qi','body'],['body','qi']]) {
    function award(stock, heart, warGod=false) {
      const s=ready();
      assert(M.buy(s,'wind') && M.buy(s,'cloud'));
      if (warGod) M.get(s).abilities.warGod=1;
      Q.replaceExact('cultivation.martial.'+target,stock,s);
      Q.replaceExact('cultivation.martial.heart',heart,s);
      Q.creditExact('cultivation.martial.'+source,100,s);
      const delta=A.subtract(M.quantity(s,target),stock);
      eq(M.quantity(s,source),100);
      const progress=W.Meta.TreasureProgress.view(s,key).progress;
      assert(Math.abs(Number(progress)-Number(A.project(delta)))<1e-10);
      return delta;
    }
    eq(award(40,0),10); // Hits the relative threshold exactly.
    const crossing=award(45,0), relative=award(500,0), absolute=award(2000,1000);
    assert(A.compare(crossing,5)>0 && A.compare(crossing,10)<0);
    assert(A.compare(relative,0)>0 && A.compare(relative,crossing)<0);
    assert(A.compare(absolute,0)>0 && A.compare(absolute,10)<0);
    assert(A.compare(award(500,0,true),relative)>0);
    eq(award(500,1000),10);
  }
});
test('frozen bonuses apply the absolute stock penalty from the beginning of the segment', () => {
  for (const [target,source] of [['qi','body'],['body','qi']]) {
    const s=ready();
    assert(M.buy(s,'wind') && M.buy(s,'cloud'));
    Q.replaceExact('cultivation.martial.heart',1000,s);
    Q.replaceExact('cultivation.martial.'+target,16000,s);
    const start=S.cloneForSimulation(s);
    // 16000 / 1000 = 16, so the absolute fourth-root divisor is 2.
    M.awardPassive(s,{[source]:200},start);
    eq(M.quantity(s,target),16010);
    eq(W.Meta.TreasureProgress.view(s,key).progress,10);
  }
});
test('tower-sized receiving stock can settle large and tiny wind credits online and frozen', () => {
  for(const source of ['eee20','eee-20'])for(const frozen of [false,true]){
    const s=ready();assert(M.buy(s,'wind'));
    Q.replaceExact('cultivation.martial.qi','eee20',s);
    M.awardPassive(s,{body:A.from(source)},frozen?S.cloneForSimulation(s):null);
    const delta=A.subtract(M.quantity(s,'qi'),'eee20');
    assert(A.compare(delta,0)>0 && A.compare(delta,A.multiply(source,.1))<0);
    const loaded=Save.prepare(Save.envelope(s)).state;
    eq(M.quantity(loaded,'qi'),M.quantity(s,'qi'));
  }
});
test('manual and automatic conversions credit the same single bonus and previews are read-only', () => {
  for(const automatic of [false,true]){
    const s=ready();
    assert(M.buy(s,'cloud'));
    Q.replaceExact('core.joules',1000000,s);
    const quote=M.preview(s,'qi');
    eq(M.quantity(s,'body'),0);
    if(automatic){
      s.challengeCompletions.martialStealHeaven=1;
      M.setAutomation(s,'qi',true); M.advance(s,.1); assert(M.automate(s));
    }else assert(M.convert(s,'qi'));
    eq(M.quantity(s,'body'),A.multiply(quote.gainQuantity,.1));
  }
});
test('online and frozen offline passive credits trigger both directions', async () => {
  for(const offline of [false,true]){
    const s=ready();
    assert(M.buy(s,'wind') && M.buy(s,'cloud'));
    M.get(s).abilities.mindPlanet=1;
    Q.replaceExact('cultivation.martial.heart',100,s);
    const h=W.Simulation.OfflineHeadless.create({domain:s},{checkpoint(){},yield:()=>Promise.resolve()});
    const state=h.getState(),profile=M.capturePassive(state);
    const g=M.passiveGains(profile,offline?1:.1,{frozen:offline,state});
    if(offline){
      h.offline.appendCatchUpTask(1,1,{source:'offline',speed:1,sealed:true,randomMode:'state'});
      await h.offline.simulateOfflineProgress(0,0);
    }else h.step.advanceGameStep(.1);
    const end=h.getState();
    eq(M.quantity(end,'qi'),A.add(g.qi,A.multiply(g.body,.1)));
    eq(M.quantity(end,'body'),A.add(g.body,A.multiply(g.qi,.1)));
  }
});
