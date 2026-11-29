'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {launch, host} = require('./startup-browser-helpers.cjs');

const root = path.resolve(__dirname, '..');
const fixture = process.env.WIS_CHECKPOINT_SAVE || path.join(__dirname, 'fixtures', 'infinity-real-high.json');

test('an older IndexedDB session survives the infinite-box upgrade and can export again', async t => {
  const raw = fs.readFileSync(fixture, 'utf8');
  const browser = await launch();
  t.after(() => browser.close());
  let build = 'previous';
  const h = await host(browser, {
    raw,
    width: 1280,
    transform(file, source) {
      if (build === 'previous') source = fs.readFileSync(path.join(root, '发布版', file), 'utf8');
      if (build === 'without-migration' && file === 'js/simulation/offline-worker-bundle.js') {
        const migration = 'WIS.Cultivation.Xiuzhen.restoreCheckpointResources(restored);';
        assert(source.includes(migration));
        // Keep the source length so the generated session bundle uses its ordinary slice offset.
        source = source.replace(migration, ' '.repeat(migration.length));
      }
      if (file === 'game.js') {
        return source.replace('const UI = WIS.UI.App.create({', 'window.testSession = session; const UI = WIS.UI.App.create({');
      }
      return source;
    },
    before: () => {
      const key = 'wis-infinite-power-save-v2';
      const initial = JSON.parse(localStorage.getItem(key));
      window.testNow = +(sessionStorage.getItem('upgrade-now') || initial.data?.core?.runtime?.lastUpdateAt ||
        initial.state?.lastUpdateAt || 1800000000000);
      Date.now = () => testNow;
      const interval = window.setInterval;
      window.setInterval = (fn, ms, ...args) => {
        if (ms === 100) { window.testTick = fn; return -1; }
        return ms === 5000 ? -1 : interval(fn, ms, ...args);
      };
    }
  });
  t.after(h.close);
  const ready = () => h.page.waitForFunction(() => WIS_BOOT.diagnostics().ready && testSession.active() && !testSession.status().locked, null, {timeout:10000});
  await h.page.goto(h.url);
  await ready();
  const original = await h.page.evaluate(async () => {
    await testSession.preference('theme', 'dark');
    await testSession.save({closing:true});
    const s = WIS.Game.getState();
    const x = WIS.Cultivation.Xiuzhen.get(s);
    sessionStorage.setItem('upgrade-now', String(testNow));
    testSession.close();
    return {hasBox:!!x.resources.infiniteBoxCoefficient, realm:x.realm, active:s.cultivation.active};
  });
  assert.equal(original.hasBox, false, 'the older worker produced the on-disk checkpoint');

  build = 'without-migration';
  await h.page.reload();
  await ready();
  await h.page.evaluate(async () => { testNow += 200; await testTick(); });
  await h.page.waitForFunction(() => WIS.Core.Save.diagnostics().some(row => /reading 'amount'/.test(row.message)), null, {timeout:5000});
  await h.page.locator('#open-settings').click();
  await h.page.locator('#export-save').click();
  await h.page.waitForFunction(() => WIS.Core.Save.diagnostics().some(row => row.stage === 'export'), null, {timeout:5000});
  assert.equal(await h.page.locator('#save-export-dialog').evaluate(dialog => dialog.open), false);
  await h.page.evaluate(() => {
    sessionStorage.setItem('upgrade-now', String(testNow));
    testSession.close();
  });

  build = 'fixed';
  await h.page.reload();
  await ready();
  await h.page.evaluate(async () => {
    testNow += 200;
    await testTick();
  });
  await h.page.waitForFunction(() => testSession.view().status.fixedSettlementMetrics.onlineTicks > 0, null, {timeout:8000});
  const outcome = await h.page.evaluate(async () => {
    const s = WIS.Game.getState(), x = WIS.Cultivation.Xiuzhen.get(s);
    const settled = testSession.view().status.fixedSettlementMetrics.onlineTicks;
    let exportError = null;
    try { await Promise.race([testSession.exportSave(), new Promise((_, reject) => setTimeout(() => reject(Error('export timed out')), 3000))]); } catch (error) { exportError = error.message; }
    return {exportError, settled, initialized:!!x.resources.infiniteBoxCoefficient, theme:s.theme, diagnostics:WIS.Core.Save.diagnostics()};
  });
  assert.equal(outcome.exportError, null, JSON.stringify(outcome));
  assert(outcome.settled > 0, JSON.stringify(outcome));
  assert.equal(outcome.initialized, true);
  assert.equal(outcome.theme, 'dark', 'used IndexedDB checkpoint rather than reseeding from JSON');

  await h.page.locator('#open-settings').click();
  await h.page.locator('#export-save').click();
  await h.page.waitForFunction(() => document.getElementById('save-export-dialog').open, null, {timeout:5000});
  const exported = await h.page.evaluate(() => {
    const W = WIS, X = W.Cultivation.Xiuzhen;
    const saved = W.Core.Save.prepare(JSON.parse(document.getElementById('save-export-text').value)).state;
    return {realm:X.get(saved).realm, active:saved.cultivation.active, theme:saved.theme,
      box:String(X.amount(saved,'infiniteBoxCoefficient'))};
  });
  assert.deepEqual(exported, {realm:original.realm, active:original.active, theme:'dark', box:'0'});
  assert.deepEqual(h.errors, []);
  assert.equal(fs.readFileSync(fixture, 'utf8'), raw);
});
