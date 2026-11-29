'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {setup75} = require('./amount-fixture.cjs');

function setup() {
  const {W} = setup75({targetSchema:76});
  const s = W.Simulation.OfflineHeadless.create({domain:W.Core.State.fresh()}, {
    checkpoint(){}, yield:()=>Promise.resolve()
  }).getState();
  return {W, s, A:W.Core.Amount, Q:W.Core.Resources, S:W.Core.State,
    reload:state=>W.Core.Save.prepare(W.Core.Save.envelope(state)).state};
}

for (const [key, threshold] of [['completeRealm','3.2e25'], ['planetSuppression','2.24e31'], ['severEvilCorpse','2.28e40']]) {
  test(key+' records a scale win only at the full threshold', () => {
    for (const tail of [-1,0,1]) {
      const {W,s,Q,A,reload} = setup();
      s.cultivation.active = 'immortal';
      s.activeChallenge = key;
      const target = W.Core.Config.challenges[key].requiredScaleIndex;
      Q.replaceExact('core.power',A.fromParts(threshold,[tail]),s);
      const reached = tail >= 0;
      assert.equal(reload(s).highestScaleIndex, reached ? target : target-1);
      W.Power.ScaleLogic.updateScaleProgress(false);
      assert.equal(s.activeChallenge,reached ? null : key);
      assert.equal(reload(s).challengeCompletions[key]||0, Number(reached));
    }
  });
}

test('scale achievements and cultivation stay locked below the full balance and survive later spending', () => {
  for (const sign of [-1,0,1]) {
    const {W,s,Q,A,reload} = setup();
    Q.replaceExact('core.power', A.fromParts(4184,[sign+'e-60']),s);
    assert.equal(reload(s).wallUnlocked,sign>=0);
    W.Power.ScaleLogic.updateScaleProgress(false);
    W.Meta.Achievements.recordCurrent();
    assert.equal(W.Meta.Achievements.cultivationUnlocked(),sign>=0);
    Q.replaceExact('core.power',0,s);
    const saved = reload(s);
    assert.equal(saved.wallUnlocked,sign>=0);
    assert.equal(saved.unlockedAchievements.scale2===true,sign>=0);
  }
});

test('achievement rewards use exact cumulative, single gain and coefficient balances', () => {
  for (const sign of [-1,0,1]) {
    const {W,s,A,S,reload} = setup();
    S.setStatistic(s,'totalPower',A.fromParts(5,[sign+'e-60']));
    S.setStatistic(s,'maxSinglePowerGain',A.fromParts('3e68',[sign]));
    const x = W.Cultivation.Xiuzhen.get(s);
    Object.assign(x.resources.universeCoefficient,A.fieldParts(A.fromParts(1000,[sign+'e-60'])));
    const initial = reload(s);
    for(const key of ['five','trueScale14']) assert.equal(initial.unlockedAchievements[key]===true,sign>=0,key+' load');
    W.Meta.Achievements.recordCurrent();
    for(const key of ['five','trueScale14','infinityPower']) {
      assert.equal(s.unlockedAchievements[key]===true,sign>=0,key+' runtime');
      assert.equal(reload(s).unlockedAchievements[key]===true,sign>=0,key+' save');
    }
    const bonus = W.Core.Registries.powerSystems.get('scale').getEffects(s).find(e=>e.id==='five');
    assert.equal(bonus.value,sign>=0?1.05:1);
  }
});

test('repeat loading preserves full power and derived statistics at achievement boundaries', () => {
  for (const [threshold,key] of [[5,'five'], ['1e100','googol']]) for (const sign of [-1,0,1]) {
    const {W,s,A,Q,S,reload} = setup();
    const value = A.fromParts(threshold,[sign+'e-60']);
    Q.replaceExact('core.power',value,s);
    let loaded = s;
    for (let i=0;i<2;i++) {
      loaded = reload(loaded);
      for(const stat of ['totalPower','highestPower','lifetimeHighestPower'])
        assert.equal(A.compare(S.readStatistic(loaded,stat),value),0,stat);
      assert.equal(loaded.unlockedAchievements[key]===true,sign>=0,key);
    }
    S.setStatistic(s,'totalPower',value);
    W.Power.ScaleLogic.updateScaleProgress(false);
    W.Meta.Achievements.recordCurrent();
    assert.equal(s.unlockedAchievements[key]===true,sign>=0,key);
  }
});

test('reload derives peaks from the original tower product and preserves a larger recorded peak', () => {
  for (const hasHistory of [false,true]) {
    const {W,s,A,Q,S} = setup();
    const stock = A.multiply('eee20','eee20');
    const peak = hasHistory ? A.add(stock,7) : stock;
    Q.replaceExact('core.joules',stock,s);
    if (hasHistory) S.setStatistic(s,'lifetimeHighestJ',peak);
    let restored = s;
    for(let i=0;i<2;i++) {
      restored = W.Core.Save.prepare(JSON.parse(JSON.stringify(W.Core.Save.envelope(restored)))).state;
      assert.equal(A.compare(Q.readExact('core.joules',restored),stock),0);
      assert.equal(A.compare(S.readStatistic(restored,'lifetimeHighestJ'),peak),0);
      assert.equal(A.compare(S.readStatistic(restored,'lifetimeTotalJ'),peak),0);
      assert.equal(A.compare(S.readStatistic(restored,'currentRebirthHighestJ'),stock),0);
    }
  }
});

test('the black hole reward uses its adjusted threshold including signed tails', () => {
  for (const sign of [-1,0,1]) {
    const {W,s,A,Q,reload} = setup();
    s.challengeCompletions.blackHole=1;
    const target = W.Power.ScaleLogic.scaleRequirement(2,s);
    Q.replaceExact('core.power',A.fromParts(target,[sign+'e-60']),s);
    W.Power.ScaleLogic.updateScaleProgress(false);
    assert.equal(s.wallUnlocked,sign>=0);
    assert.equal(reload(s).wallUnlocked,sign>=0);
  }
});

test('loading an active black hole keeps its recorded tier until the dynamic requirement is evaluated', () => {
  const {s,Q,reload} = setup();
  s.activeChallenge = 'blackHole';
  s.highestScaleIndex = 1;
  Q.replaceExact('core.power','1e60',s);
  assert.equal(reload(s).highestScaleIndex,1);
});

test('black hole loss uses the supplied state even inside another evaluation', () => {
  const {W,s,Q,S} = setup();
  const R = W.Core.Runtime, logic = W.Power.ScaleLogic;
  const candidate = S.fresh();
  candidate.activeChallenge = 'blackHole';
  candidate.runningLevel = 10;
  Q.replaceExact('core.joules','1e80',candidate);
  const snapshot = value => JSON.stringify(S.toSerializable(value));
  const before = [snapshot(s),snapshot(candidate)];
  const reference = R.withEvaluationState(candidate, () => logic.blackHoleGainLossDetails());
  assert(W.Core.BigNum.gt(reference.requirementMultiplier,1));
  R.withEvaluationState(s, () => {
    const details = logic.scaleRequirementDetails(2,candidate);
    assert.deepEqual(details.lossDetails,reference);
    assert(W.Core.BigNum.eq(logic.scaleRequirement(2,candidate),details.actualRequirement));
    assert(W.Core.BigNum.eq(logic.scaleRequirementDetails(2,s).blackHoleMultiplier,1));
    assert.equal(R.getState(),s);
  });
  assert.deepEqual([snapshot(s),snapshot(candidate)],before);
});
