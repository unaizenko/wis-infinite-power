'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {host, launch} = require('./startup-browser-helpers.cjs');
const {W} = require('./helpers/challenge-runtime.cjs');

test('old WebView starts from an existing save and restores a committed action', async () => {
  const browser = process.env.WIS_OLD_CHROME
    ? await require(process.env.WIS_PLAYWRIGHT || 'playwright').chromium.launch({
        executablePath: process.env.WIS_OLD_CHROME, args:['--headless','--disable-gpu']
      })
    : await launch();
  try {
    const s = W.Core.State.fresh();
    W.Core.Resources.replaceExact('core.joules',1234,s);
    s.lastUpdateAt=Date.now();
    Object.assign(s.core.runtime.timeLedger,{boundaryAt:s.lastUpdateAt,registeredUntil:s.lastUpdateAt});
    const raw = JSON.stringify(W.Core.Save.envelope(s));
    const h = await host(browser,{
      before:() => { delete Object.hasOwn; delete Array.prototype.at; },
      transform:(file,body) => file.endsWith('-worker.js')
        ? 'delete Object.hasOwn;delete Array.prototype.at;\n' + body : body
    });
    try {
      const p = h.page;
      await p.addInitScript(raw => {
        if (!localStorage.getItem('seeded')) {
          localStorage.setItem('wis-infinite-power-save-v2',raw);
          localStorage.setItem('seeded','1');
        }
      },raw);
      async function ready(){
        await p.waitForFunction(() => window.WIS_BOOT &&
          (WIS_BOOT.diagnostics().ready || WIS_BOOT.diagnostics().failed));
        const d = await p.evaluate(() => WIS_BOOT.diagnostics());
        assert.equal(d.ready,true,JSON.stringify(d.firstError));
      }
      await p.goto(h.url);
      await ready();
      await p.waitForFunction(() => {
        const button = document.getElementById('train-button');
        return button && !button.disabled && WIS.Core.BigNum.gte(WIS.Game.getState().joules,1234);
      });
      for (let attempt = 0; attempt < 10; attempt++) {
        if (await p.evaluate(() => WIS.Core.BigNum.gt(WIS.Game.getState().power,0))) break;
        await p.evaluate(() => document.getElementById('train-button').click());
        await p.waitForTimeout(500);
      }
      const trained = () => p.waitForFunction(() => WIS.Core.BigNum.gt(WIS.Game.getState().power,0));
      await trained();
      await p.evaluate(() => WIS.Game.actions.save());
      await p.reload();
      await ready();
      await trained();
      assert.deepEqual(h.errors,[]);
    } finally { await h.close(); }
  } finally { await browser.close(); }
});
