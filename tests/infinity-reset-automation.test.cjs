'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { h, W, setRank } = require('./helpers/challenge-runtime.cjs');
const S = W.Core.State, I = W.Meta.Infinity, B = W.Core.BigNum;
const Immortal = W.Cultivation.ImmortalLogic, Scale = W.Power.ScaleLogic, X = W.Cultivation.Xiuzhen;
function ready() {
  const s = S.fresh();
  Object.assign(s.unlockedAchievements, { tree3: true, powerOne: true, scale6: true, scale2: true, infantSpirit: true, bodyIntegration: true });
  Object.assign(s.meta.infinity, { unlocked: true, upgradesUnlocked: true });
  setRank(s, { tree: 3 });
  return s;
}
function install(s) {
  h.createSimulation(S.toSerializable(s));
  return W.Core.Runtime.getState();
}

test('Infinity retains manual Scale eligibility and pays to repurchase only known upgrades', () => {
  const old = ready();
  old.powerSystem.systems.scale.history.manualUpgrades.gymPurchased = true;
  old.gymPurchased = true;
  old.scaleUpgradeAutomationEnabled = true;
  old.scaleFitnessAutomationEnabled = old.scaleRockAutomationEnabled = false;
  const s = install(I.prepareRebirth(old));
  assert.equal(s.gymPurchased, false);
  assert.equal(Scale.autoUpgradeEnhancements(), 0, 'no resources means no free upgrade');
  s.power = B.BN(1000000);
  assert.ok(Scale.autoUpgradeEnhancements() > 0, 'earned automation must repurchase after funding');
  assert.equal(s.gymPurchased, true);
  assert.equal(s.exercisePurchased, false, 'never manually bought');
  assert.ok(B.lt(s.power, 1000000));
  assert.equal(old.gymPurchased, true);
});

test('Infinity retains Immortal realm and ability eligibility with live prerequisite and payment gates', () => {
  const old = ready();
  Object.assign(old.cultivation.systems.immortal.history, { manualRealmLevel: 1, manualAbilities: { qiSpellLevel: true } });
  old.immortalRealmAutomationEnabled = old.immortalAbilityAutomationEnabled = true;
  const s = install(I.prepareRebirth(old));
  assert.equal(Immortal.autoBreakthroughImmortalRealms(), 0, 'no active cultivation');
  Immortal.chooseCultivation('仙道');
  assert.equal(Immortal.autoBreakthroughImmortalRealms(), 0, 'no breakthrough funds');
  s.mana = B.BN(1000000);
  assert.equal(Immortal.autoUpgradeImmortalAbilities(), 0, 'Qi refining prerequisite is still required');
  s.power = B.BN(1000000);
  assert.equal(Immortal.autoBreakthroughImmortalRealms(), 1);
  assert.equal(s.qiRefiningUnlocked, true);
  assert.equal(s.foundationUnlocked, false, 'unknown realm cannot be automated');
  assert.equal(Immortal.autoUpgradeImmortalAbilities(), 3);
  assert.equal(s.qiSpellLevel, 3);
  assert.equal(s.immortalLifeUnlocked, false, 'unknown ability cannot be automated');
  assert.ok(B.lt(s.mana, 1000000));
});

test('Infinity preserves disabled switches even with eligible history and sufficient resources', () => {
  const old = ready();
  old.powerSystem.systems.scale.history.manualUpgrades.gymPurchased = true;
  Object.assign(old.cultivation.systems.immortal.history, { manualRealmLevel: 1, manualAbilities: { qiSpellLevel: true } });
  for (const key of ['scaleUpgradeAutomationEnabled', 'scaleFitnessAutomationEnabled', 'scaleRockAutomationEnabled', 'immortalAbilityAutomationEnabled', 'immortalRealmAutomationEnabled']) old[key] = false;
  const s = install(I.prepareRebirth(old));
  Immortal.chooseCultivation('仙道');
  s.power = s.mana = B.BN(1000000);
  s.qiRefiningUnlocked = true;
  assert.equal(Scale.autoUpgradeEnhancements(), 0);
  assert.equal(Immortal.autoUpgradeImmortalAbilities(), 0);
  assert.equal(Immortal.autoBreakthroughImmortalRealms(), 0);
  assert.equal(s.gymPurchased, false);
  assert.equal(s.qiSpellLevel, 0);
});

test('Infinity resets Xiuzhen progress and balances but retains paid automation eligibility', () => {
  const old = ready(), prior = X.get(old);
  prior.entered = true; prior.realm = prior.highestRealm = 2;
  prior.history = { entry: true, realm: 1, abilities: { intent: true } };
  prior.abilities = { intent: true };
  prior.resources.xianForce.amount = B.BN(100);
  old.immortalRealmAutomationEnabled = old.immortalAbilityAutomationEnabled = true;
  const s = install(I.prepareRebirth(old));
  assert.equal(X.get(s).realm, 0);
  assert.equal(X.get(s).highestRealm, 0);
  assert.equal(String(X.amount(s, 'xianForce')), '0');
  Immortal.chooseCultivation('仙道');
  s.mana = B.BN('1e52');
  assert.equal(X.automation(s, 'realm'), 0, 'challenge unlock must be re-earned');
  s.challengeCompletions.mortalTransformation = 1;
  assert.equal(X.automation(s, 'realm'), 1);
  assert.equal(X.get(s).realm, 1);
  assert.equal(X.automation(s, 'ability'), 1);
  assert.equal(X.get(s).abilities.intent, true);
  assert.equal(X.get(s).abilities.spirit, undefined);
  assert.ok(B.lt(s.mana, '1e52'));
});
