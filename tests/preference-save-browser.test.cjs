'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { host, launch } = require('./startup-browser-helpers.cjs');
const { W } = require('./amount-fixture.cjs').setup75({targetSchema:76});

for (const [pageName, key, selector] of [
  ['achievements', 'hideUnlockedAchievements', '#toggle-achievement-filter'],
  ['challenges', 'hideCompletedChallenges', '#toggle-challenge-filter'],
  ['automation', 'scaleUpgradeAutomationEnabled', '[data-automation-id="scale-upgrades"]'],
  ['martial automation', 'qi', '[data-automation-id="martial-qi"]']
]) {
  test(pageName + ' preference reports failed copy and retries the confirmed value', async t => {
    const state = W.Core.State.fresh();
    Object.assign(state.unlockedAchievements, {brick:true, scale4:true, scale6:true});
    const automation = pageName.endsWith('automation');
    if (pageName === 'martial automation') {
      state.cultivation.active = 'martial';
      state.highestScaleIndex = 3;
    } else {
      state[key] = false;
    }
    state.lastUpdateAt = 1800000000000;
    Object.assign(state.core.runtime.timeLedger, {boundaryAt:state.lastUpdateAt, registeredUntil:state.lastUpdateAt});
    const raw = JSON.stringify(W.Core.Save.envelope(state, false, {offlineRecoveryOverride:null}));
    const browser = await launch();
    t.after(() => browser.close());
    const h = await host(browser, {raw, width:1280, before:() => { Date.now = () => 1800000000000; }});
    t.after(h.close);
    const p = h.page;
    await p.goto(h.url);
    await p.waitForFunction(() => WIS_BOOT.diagnostics().ready);
    if (automation) {
      await p.locator('#open-settings').click();
      await p.locator('#open-automation-manager').click();
    } else {
      await p.locator('[data-page="' + pageName + '"]').first().click();
    }
    await p.evaluate(key => {
      window.settingValue = state => key === 'qi'
        ? WIS.Cultivation.Martial.get(state).automation.qi : state[key];
      const write = Storage.prototype.setItem;
      Storage.prototype.setItem = function(k, text) {
        if (k === WIS.Core.Config.saveKey && window.settingValue(WIS.Core.Save.prepare(JSON.parse(text)).state)) {
          throw Error('test filter copy failure');
        }
        return write.call(this,k,text);
      };
      window.restoreWrite = () => { Storage.prototype.setItem = write; };
    }, key);
    await p.locator(selector).click();
    await p.waitForFunction(() => WIS.Core.Save.status().unsaved);
    assert.deepEqual(h.errors, []);
    assert.match(await p.locator('#notice').textContent(), /设置已生效，但存档副本尚未确认.*test filter copy failure/);
    const values = () => p.evaluate(() => [
      window.settingValue(WIS.Game.getState()),
      window.settingValue(WIS.Core.Save.prepare(JSON.parse(localStorage.getItem(WIS.Core.Config.saveKey))).state)
    ]);
    assert.deepEqual(await values(), [true, false]);
    if (!automation) assert.equal(await p.locator(selector).getAttribute('aria-pressed'), 'true');
    await p.evaluate(async () => { window.restoreWrite(); await WIS.Core.Runtime.call('save'); });
    assert.deepEqual(await values(), [true, true]);
    assert.deepEqual(h.errors, []);
  });
}

