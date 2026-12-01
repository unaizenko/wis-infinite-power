'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const {launch, host} = require('./startup-browser-helpers.cjs');
const {W} = require('./helpers/challenge-runtime.cjs');

for (const width of [1280, 390, 320]) {
  test('D12 purchase, coefficients and save at width ' + width, async t => {
    const state = W.Core.State.fresh();
    state.unlockedAchievements.scale2 = true;
    state.unlockedAchievements.powerOne = true;
    Object.assign(state.meta.infinity, {
      unlocked: true, upgradesUnlocked: true,
      points: W.Core.BigNum.BN(10000), totalPointsEarned: W.Core.BigNum.BN(10000)
    });
    for (const id of Object.keys(W.Meta.InfinityConfig.nodes)) {
      if (id.startsWith('D') && id !== 'D12') assert(W.Meta.Infinity.purchase(state,id),id);
    }
    for (const resource of state.meta.bigNumbers.resources) {
      Object.assign(resource,W.Core.Amount.fieldParts(W.Core.Amount.from(99)));
    }
    const now = Date.now();
    state.lastUpdateAt = now;
    Object.assign(state.core.runtime.timeLedger, {boundaryAt:now, registeredUntil:now});
    const browser = await launch();
    t.after(() => browser.close());
    const h = await host(browser,{width,raw:JSON.stringify(W.Core.Save.envelope(state))});
    await h.page.addInitScript(timestamp => { Date.now = () => timestamp; }, now);
    t.after(h.close);
    const p = h.page;
    await p.goto(h.url);
    await p.waitForFunction(() => window.WIS_BOOT && WIS_BOOT.diagnostics().ready);
    await p.locator('[data-page="upgrades"]').first().evaluate(button => button.click());
    await p.locator('#infinity-upgrades-tab').click();
    await p.locator('[data-branch="numbers"]').click();
    await p.locator('[data-node="D12"]').click();
    assert.match(await p.locator('#infinity-node-name').innerText(),/超超分形/);
    assert.match(await p.locator('#infinity-node-price').innerText(),/500/);
    const details = await p.locator('#infinity-node-effect').innerText();
    for (const phrase of ['0.025','2、3、4、5 倍','五级倍率相乘','离线开始时']) assert(details.includes(phrase));
    assert(await p.locator('#infinity-buy').isEnabled());
    await p.locator('#infinity-buy').click();
    await p.waitForFunction(() => WIS.Meta.Infinity.has(WIS.Game.getState(),'D12'));
    await p.waitForFunction(() => WIS.Meta.Infinity.has(WIS.Core.Save.read().state,'D12'));
    const multiplier = await p.evaluate(() => String(WIS.Meta.Infinity.gSpeedMultiplier(WIS.Game.getState())));
    assert(Math.abs(Number(multiplier) - 1.992375) < 1e-12,multiplier);
    assert(await p.locator('#infinity-buy').isDisabled());
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(h.errors,[]);
  });
}
