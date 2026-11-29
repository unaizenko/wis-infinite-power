'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const {setup} = require('./d7-automation.test.cjs');
const W = setup(), S = W.Core.State, B = W.Core.BigNum, A = W.Core.Amount;
const X = W.Cultivation.Xiuzhen, I = W.Meta.Infinity;
const box = 'infiniteBoxCoefficient';
const exact = (actual, expected) => assert.equal(A.compare(actual, expected), 0);
const near = (actual, expected) => assert(B.lt(B.abs(B.div(actual, expected).sub(1)), '1e-12'), String(actual));

function ready() {
  const s = S.fresh();
  s.cultivation.active = 'immortal';
  Object.assign(X.get(s), {entered: true, realm: 16, highestRealm: 16});
  Object.assign(s.challengeCompletions, {mortalTransformation: 1, yinVoidYangReal: 1, heavenlyFiveDeclines: 1});
  Object.assign(I.get(s), {points: B.BN('1e10'), unlocked: true, upgradesUnlocked: true});
  for (const id of ['C1', 'C2', 'C3', 'C4', 'C5', 'C6']) assert(I.purchase(s, id));
  return s;
}
function stock(s, key, value) {
  Object.assign(X.get(s).resources[key], A.fieldParts(value));
}
function buyBox(s) {
  Object.assign(I.get(s), A.fieldParts('1e9', 'points'));
  assert(I.purchase(s, 'C8'));
}
const reloaded = s => W.Core.Save.prepare(JSON.parse(JSON.stringify(W.Core.Save.envelope(s)))).state;

test('C8 costs exactly 1e9 and gates the manual and automatic tenth breakthrough', () => {
  const s = ready();
  stock(s, 'nieForce', '1e270');
  assert.equal(X.realms[16]?.name, '第十步');
  assert.equal(X.canBreakthrough(s), false);
  s.immortalRealmAutomationEnabled = true;
  s.unlockedAchievements.bodyIntegration = true;
  X.get(s).history.realm = 17;
  assert.equal(X.automation(s, 'realm'), 0);
  Object.assign(I.get(s), A.fieldParts('999999999', 'points'));
  assert.equal(I.purchase(s, 'C8'), false);
  buyBox(s);
  exact(I.quantity(s), 0);
  stock(s, 'nieForce', '9e269');
  assert.equal(X.automation(s, 'realm'), 0);
  stock(s, 'nieForce', '1e270');
  assert.equal(X.automation(s, 'realm'), 1);
  assert.equal(X.get(s).realm, 17);
  exact(X.quantity(s, 'nieForce'), 0);
  assert.equal(X.breakthrough(s), false);
  assert(I.has(reloaded(s), 'C8'));
});

test('十 depends on both resources, and 煌天 raises the final Nie rate only when purchased', () => {
  const s = ready();
  buyBox(s);
  stock(s, 'nieForce', '1e270');
  assert(X.breakthrough(s));
  stock(s, 'universeCoefficient', 99000);
  exact(X.rates(s)[box], 0);
  stock(s, 'universeCoefficient', 0);
  stock(s, 'nieForce', '9e270');
  exact(X.rates(s)[box], 0);
  stock(s, 'universeCoefficient', 99000);
  stock(s, 'nieForce', '1.6e271');
  near(X.rates(s)[box], 4);
  stock(s, 'yuanForce', '1e24');
  const unboosted = X.rates(s).nieForce;
  stock(s, box, 99);
  assert(B.eq(X.rates(s).nieForce, unboosted));
  stock(s, 'nieForce', '4.99e270');
  assert.equal(X.buy(s, 'huangTian'), false);
  stock(s, 'nieForce', '5e270');
  assert(X.buy(s, 'huangTian'));
  exact(X.quantity(s, 'nieForce'), 0);
  exact(A.field(X.get(s).resources.nieForce, 'spent'), '6e270');
  near(X.abilityMultiplier(s, 'huangTian'), 2);
  near(X.rates(s).nieForce, B.pow(unboosted, 2));
  assert.equal(X.buy(s, 'huangTian'), false);
  for (const key of [box, 'nieForce', 'universeCoefficient', 'yuanForce']) stock(s, key, 'ee100');
  assert(B.isFiniteBN(X.rates(s)[box]));
  assert(B.isFiniteBN(X.rates(s).nieForce));
  s.activeChallenge = 'mortalTransformation';
  exact(X.rates(s)[box], 0);
  assert(B.eq(X.abilityMultiplier(s, 'huangTian'), 1));
});

test('the box uses ordinary frozen sources, exact resource accounting and compatible save defaults', async () => {
  const s = ready();
  const legacy = JSON.parse(JSON.stringify(S.toSerializable(s)));
  delete legacy.cultivation.systems.immortal.xiuzhen.resources[box];
  const migrated = S.normalizeDomain(legacy);
  exact(X.quantity(migrated, box), 0);
  exact(X.rates(migrated)[box], 0);
  buyBox(s);
  stock(s, 'nieForce', '1e270');
  assert(X.breakthrough(s));
  assert.equal(X.statisticsScaleName(s), '无限盒子');
  assert.equal(X.statisticsRealmName(s), '修真道·第十步');
  stock(s, 'nieForce', '1e270');
  stock(s, 'universeCoefficient', 99000);
  const H = W.Simulation.OfflineHeadless;
  for (const [source, seconds] of [['online', 0.2], ['offline', 60]]) {
    const host = H.create({domain:s}, {checkpoint(){}, yield:()=>Promise.resolve()});
    host.offline.appendCatchUpTask(seconds, seconds, {source, speed:1, sealed:true, randomMode:'state'});
    await host.offline.simulateOfflineProgress(0, 0);
    const result = host.getState(), balance = X.quantity(reloaded(result), box);
    assert.equal(host.offline.getPendingCatchUpSeconds(), 0);
    near(A.project(balance), 2 * seconds);
    exact(W.Core.Resources.readExact('cultivation.immortal.' + box, result), balance);
    exact(A.field(X.get(result).resources[box], 'total'), balance);
    const reset = W.Core.Reset.apply('infinity', result, S.fresh);
    exact(X.quantity(reset, box), 0);
    assert.equal(X.statisticsScaleName(reset), '无限盒子');
    assert.equal(X.statisticsRealmName(reset, true), '修真道·第十步');
  }
});

test('Infinite Box achievement records the lifetime scale and boosts all universe sources', () => {
  const s = ready(), H = W.Meta.HighMultiverse, achievements = W.Meta.Achievements;
  assert.equal(typeof achievements.infiniteBoxExponent, 'function');
  const hosts = W.Simulation.OfflineHeadless.create({domain:s}, {checkpoint(){}, yield:()=>Promise.resolve()});
  const state = hosts.getState();
  stock(state, box, 99);
  assert(B.eq(achievements.infiniteBoxExponent(state), 1));
  assert.equal(achievements.definitions().find(row => row.key === 'infiniteBox').completed, false);
  assert.equal(achievements.definitions().find(row => row.key === 'systemMastery').completed, false);
  buyBox(state);
  stock(state, 'nieForce', '1e270');
  assert(X.breakthrough(state));
  stock(state, box, 0);
  stock(state, 'nieForce', '1e270');
  stock(state, 'universeCoefficient', 99000);
  X.get(state).abilities.emptyGate = true;
  state.meta.highMultiverse = H.normalize({version:1, owner:'immortal', order:'99', amount:'1e8'});
  const readRates = () => {
    const rates = X.rates(state);
    return [rates.universeCoefficient, rates.multiverseCoefficient, H.rate(state), rates[box], rates.nieForce];
  };
  const base = readRates();
  stock(state, box, 99);
  near(achievements.infiniteBoxExponent(state), 1.5);
  const boosted = readRates();
  for (let i = 0; i < 3; i++) {
    assert(B.gt(boosted[i], base[i]));
    near(boosted[i], W.Core.AmountFormulas.powerOnePlusMinusOne(base[i],1.5));
  }
  assert(B.lt(base[2],1));
  assert(B.eq(boosted[3],base[3]));
  assert(B.eq(boosted[4],base[4]));
  assert(achievements.definitions().find(row => row.key === 'infiniteBox').reward.includes('^1.5'));
  achievements.recordCurrent();
  assert(achievements.has(state, 'infiniteBox'));
  assert(achievements.has(state, 'systemMastery'));
  const saved = reloaded(state);
  assert(achievements.has(saved,'infiniteBox'));
  const reset = W.Core.Reset.apply('infinity', saved, S.fresh);
  assert(achievements.has(reset, 'infiniteBox'));
  assert(achievements.has(reset, 'systemMastery'));
  assert(B.eq(achievements.infiniteBoxExponent(reset),1));
  stock(state, box, 'ee100');
  assert(B.isFiniteBN(achievements.infiniteBoxExponent(state)));
});

test('the Infinite Box bonus uses the starting stocks for all three frozen offline rates', async () => {
  const s = ready(), H = W.Meta.HighMultiverse;
  buyBox(s);
  stock(s, 'nieForce', '1e270');
  assert(X.breakthrough(s));
  stock(s, 'nieForce', '1e270');
  stock(s, 'universeCoefficient', 99000);
  stock(s, box, 99);
  X.get(s).abilities.emptyGate = true;
  s.meta.highMultiverse = H.normalize({version:1, owner:'immortal', order:'8', amount:100});
  const host = W.Simulation.OfflineHeadless.create({domain:s}, {checkpoint(){}, yield:()=>Promise.resolve()});
  const start = host.getState(), rates = X.rates(start), highRate = H.rate(start), seconds = 60;
  host.offline.appendCatchUpTask(seconds,seconds,{source:'offline',speed:1,sealed:true,randomMode:'state'});
  await host.offline.simulateOfflineProgress(0,0);
  const end = host.getState();
  assert.equal(host.offline.getPendingCatchUpSeconds(),0);
  for (const key of ['universeCoefficient','multiverseCoefficient',box]) {
    near(A.project(A.field(X.get(end).resources[key],'total')), B.mul(rates[key],seconds));
  }
  near(A.project(A.field(H.get(end),'total')), B.mul(highRate,seconds));
  assert(B.gt(W.Meta.Achievements.infiniteBoxExponent(end),1.5));
});
