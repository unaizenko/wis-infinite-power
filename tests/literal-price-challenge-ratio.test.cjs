'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {W, h} = require('./helpers/challenge-runtime.cjs');
const {State:S, Save, Resources:Q, Amount:A, BigNum:B, Runtime:R} = W.Core;
const X = W.Cultivation.Xiuzhen, M = W.Cultivation.Martial;
const mana = 'cultivation.immortal.mana';
const reload = s => Save.prepare(JSON.parse(JSON.stringify(Save.envelope(s,false,{offlineRecoveryOverride:null})))).state;
const install = s => h.createSimulation(S.toSerializable(s)).getState();
for (const [ability, price] of [['intent','2e50'], ['spirit','5e50']]) {
  test('Xiuzhen charges the configured literal for ' + ability, () => {
    const initial = S.fresh();
    initial.cultivation.active = 'immortal';
    initial.challengeCompletions.mortalTransformation = 1;
    Q.replaceExact(mana,'1e50',initial);
    assert(X.breakthrough(initial));
    const s = reload(initial);
    Q.replaceExact(mana,A.subtract(price,1),s);
    assert.equal(X.buy(s,ability),false);
    Q.replaceExact(mana,A.add(price,1),s);
    assert(X.buy(s,ability));
    assert.equal(A.compare(Q.readExact(mana,reload(s)),1),0);
  });
}
for (const [id,resource,price] of [
  ['stellarSeaGift','core.power','3e54'], ['stellarResonance','core.power','5e56'],
  ['heavenEarthAura',mana,'3e16'], ['auraIntoBody',mana,'2.5e17']
]) test('fixed ability debit ' + id, () => {
  const s = install(S.fresh());
  s.cultivation.active='immortal';
  s.highestScaleIndex=14;
  s.advancedRealmLevel=4;
  const buy=resource===mana?()=>W.Cultivation.ImmortalLogic.buyAbility(id):()=>W.Power.ScaleLogic.buyUpgrade(id);
  const flag=id+(resource===mana?'Unlocked':'Purchased');
  Q.replaceExact(resource,A.subtract(price,1),s);
  buy();
  assert(!s[flag]);
  Q.replaceExact(resource,A.add(price,1),s);
  buy();
  assert(s[flag]);
  assert.equal(A.compare(Q.readExact(resource,reload(s)),1),0);
});
for (const exponent of [1000n,100000000000000000n]) {
  test('converted qi uses the J to power ratio at exponent ' + exponent, () => {
    let s = install(S.fresh());
    s.cultivation.active='martial';
    M.get(s).abilities.innerHarmony=1;
    W.Meta.Challenges.startChallenge('martialQiPower');
    s=R.getState();
    assert.equal(s.activeChallenge,'martialQiPower');
    Q.replaceExact('core.joules','1e'+(exponent+3n),s);
    Q.replaceExact('core.power','1e'+exponent,s);
    s=reload(s);
    assert(B.eq(M.efficiency(s,'qi'),.4));
    assert(B.eq(M.efficiency(s,'body'),1));
    const before=Q.readExact('core.joules',s);
    assert(M.convert(s,'qi'));
    assert(A.compare(Q.readExact('core.joules',reload(s)),before)<0);
  });
}

test('online segment pays the literal cost for a recorded enhancement', () => {
  const s=install(S.fresh()), F=W.Simulation.FixedSegment;
  s.highestScaleIndex=12;
  s.unlockedAchievements.scale6=true;
  s.scaleUpgradeAutomationEnabled=true;
  s.powerSystem.systems.scale.history.manualUpgrades.stellarSeaGiftPurchased=true;
  Q.replaceExact('core.power','3e54',s);
  const unit=F.prepare(s,.1,{runAchievementAutomations:W.Power.ScaleLogic.autoUpgradeEnhancements});
  F.commit(s,unit);
  assert(s.stellarSeaGiftPurchased);
  assert.equal(A.compare(Q.readExact('core.power',s),unit.plan.quantities.power),0);
});

test('tower balances retain a common factor when computing the leading side', () => {
  const s=S.fresh();
  s.cultivation.active='martial';
  s.activeChallenge='martialQiPower';
  Q.replaceExact('core.power','eee20',s);
  for(const [multiplier,qi,body] of [[1,1,2/3],[10,1,1],[1000,.4,1]]){
    Q.replaceExact('core.joules',A.scale('eee20',multiplier),s);
    assert(B.eq(M.efficiency(s,'qi'),qi));
    assert(B.eq(M.efficiency(s,'body'),body));
  }
});
