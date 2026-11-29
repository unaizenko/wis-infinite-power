'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const {launch, host} = require('./startup-browser-helpers.cjs');
const {W, setRank} = require('./helpers/challenge-runtime.cjs');

const ids = ['B5-1', 'B5-2', 'D5', 'D6'];
function fixture() {
  const {State, Save, BigNum} = W.Core, {Infinity: I, InfinityConfig: C} = W.Meta;
  const s = setRank(State.fresh(), {g:1, tree:0});
  s.lastUpdateAt = 1800000000000;
  Object.assign(I.get(s), {points:BigNum.BN(1000), upgradesUnlocked:true, unlocked:true});
  function buy(id) {
    for (const p of C.nodes[id].prerequisites) if (!I.has(s,p)) buy(p);
    assert(I.purchase(s,id),id);
  }
  buy('B4');
  buy('D4');
  return JSON.stringify(Save.envelope(s,false,{offlineRecoveryOverride:null}));
}

async function checkWidth(browser,width) {
  const {page,errors,url,close} = await host(browser,{
    raw:fixture(),width,before:() => { Date.now = () => 1800000000000; },
    transform:(file,source) => file === 'game.js'
      ? source.replace('  } = UI);','  } = UI); window.testUI = UI; window.testSession = session;')
      : source
  });
  try {
    await page.goto(url);
    await page.waitForFunction(() => WIS_BOOT.diagnostics().ready && testSession.active() && !testSession.busy() && !testSession.status().locked);
    await page.evaluate(() => {
      testUI.switchPage('upgrades');
      document.getElementById('infinity-upgrades-tab').click();
    });
    for (const id of ids) {
      const remaining = await page.evaluate(id => {
        const {Core,Meta} = WIS, state = Core.Runtime.getState();
        const snapshot = () => JSON.stringify(Core.State.toSerializable(Core.Runtime.getState()));
        const before = snapshot(), node = Meta.InfinityConfig.nodes[id];
        document.querySelector('#infinity-branches [data-branch="'+node.branch+'"]').click();
        document.querySelector('#infinity-tree [data-node="'+id+'"]').click();
        testUI.render({forceGlobal:true,forcePage:true});
        if (document.getElementById('infinity-node-name').textContent !== id+' '+node.name) throw Error('node label '+id);
        if (!document.getElementById('infinity-node-price').textContent.includes(node.price+' 无限点数')) throw Error('price '+id);
        if (before !== snapshot()) throw Error('render mutated state '+id);
        if (document.documentElement.scrollWidth > innerWidth) throw Error('upgrade tree overflow '+id);
        return String(Core.BigNum.sub(Meta.Infinity.get(state).points,node.price));
      },id);
      await page.waitForFunction(() => {
        const button = document.getElementById('infinity-buy');
        if (!WIS.Game.canPerformSavedAction() || testSession.busy() || testSession.status().locked || button.disabled) return false;
        button.click();
        return true;
      });
      await page.waitForFunction(id => WIS.Meta.Infinity.has(WIS.Core.Runtime.getState(),id),id);
      assert.equal(await page.evaluate(() => String(WIS.Meta.Infinity.get(WIS.Core.Runtime.getState()).points)),remaining,id);
    }
    const result = await page.evaluate(ids => {
      const {Core,Meta} = WIS, state = Core.Runtime.getState();
      const loaded = Core.Save.prepare(JSON.parse(JSON.stringify(Core.Save.envelope(state)))).state;
      const snapshot = () => JSON.stringify(Core.State.toSerializable(Core.Runtime.getState()));
      const before = snapshot();
      testUI.switchPage('actions');
      document.getElementById('tree-tab').click();
      testUI.render({forceGlobal:true,forcePage:true});
      const treeVisible = !document.getElementById('tree-tab').hidden && !document.getElementById('tree-panel').hidden;
      const treeRate = document.getElementById('tree-rate').textContent;
      document.getElementById('big-number-tab').click();
      testUI.render({forceGlobal:true,forcePage:true});
      return {saved:ids.filter(id => Meta.Infinity.has(loaded,id)),treeVisible,treeRate,unchanged:before === snapshot(),
        progress:document.getElementById('super-fractal-progress').textContent,
        expected:'0 / '+WIS.UI.Format.number(Meta.Infinity.gRequirement(state,1),4),
        overflow:document.documentElement.scrollWidth > innerWidth};
    },ids);
    assert.deepEqual(result.saved,ids);
    assert(result.treeVisible);
    assert(result.unchanged);
    assert.equal(result.progress,result.expected);
    assert.equal(result.overflow,false);
    assert.match(result.treeRate,/0\.0/);
    if (process.env.WIS_UI_EVIDENCE && width === 320) {
      await page.evaluate(() => {
        testUI.switchPage('upgrades');
        document.getElementById('infinity-upgrades-tab').click();
        document.querySelector('#infinity-branches [data-branch="numbers"]').click();
        document.querySelector('#infinity-tree [data-node="D6"]').click();
      });
      await page.screenshot({path:path.join(process.env.WIS_UI_EVIDENCE,'infinity-expansion-320.png'),fullPage:true});
    }
    assert.deepEqual(errors,[]);
    console.log('PASS browser '+width+'px: four purchases/prices/save, G1 TREE, G requirement, read-only rendering and no overflow');
  } finally {
    await close();
  }
}

(async () => {
  const browser = await launch();
  try {
    for (const width of [320,390,1280]) await checkWidth(browser,width);
  } finally {
    await browser.close();
  }
})().catch(error => {console.error(error);process.exitCode = 1;});