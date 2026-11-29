'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {setup75} = require('./amount-fixture.cjs');
const {host,launch} = require('./startup-browser-helpers.cjs');

for (const unlocked of [false,true]) {
  test(unlocked ? 'system mastery permits both cultivation panels and purchases' : 'concurrent selection requires system mastery', async t => {
    const {W} = setup75({targetSchema:76}), s = W.Core.State.fresh();
    s.cultivation.active = 'martial';
    Object.assign(s.meta.achievements,{infiniteBox:unlocked,scale2:true,powerOne:true});
    W.Core.Resources.replaceExact('core.power','1e10',s);
    W.Core.Resources.replaceExact('cultivation.martial.body',3,s);
    W.Core.Resources.replaceExact('cultivation.martial.soul',3,s);
    s.lastUpdateAt = 1800000000000;
    Object.assign(s.core.runtime.timeLedger,{boundaryAt:s.lastUpdateAt,registeredUntil:s.lastUpdateAt});
    const browser = await launch();
    t.after(()=>browser.close());
    const h = await host(browser,{raw:JSON.stringify(W.Core.Save.envelope(s,false,{offlineRecoveryOverride:null})),
      width:1280,before:()=>{Date.now=()=>1800000000000;}});
    t.after(h.close);
    const p = h.page;
    await p.goto(h.url);
    await p.waitForFunction(()=>WIS_BOOT.diagnostics().ready);
    await p.locator('[data-page="cultivation"]').click();
    const select = p.locator('[data-cultivation="仙道"]');
    await select.waitFor({state:'attached'});
    assert.equal(await select.isVisible(),unlocked);
    assert.equal(await select.textContent(),unlocked ? '兼修仙道' : '未解锁');
    assert.equal(await select.isDisabled(),!unlocked);
    if (unlocked) {
      await select.click();
      await p.waitForFunction(()=>WIS.Core.Registries.isCultivationActive(WIS.Game.getState(),'immortal'));
      await p.locator('[data-system-panel="immortal"]').click();
      const realmGroup = p.locator('details:not([open])').filter({has:p.locator('#unlock-qi-refining')});
      if (await realmGroup.count()) await realmGroup.locator('summary').first().click();
      await p.locator('#unlock-qi-refining').click();
      await p.waitForFunction(()=>WIS.Game.getState().qiRefiningUnlocked);
      await p.locator('[data-system-panel="martial"]').click();
      await p.locator('[data-martial-page="human"]').click();
      const martialGroup = p.locator('details:not([open])').filter({has:p.locator('#martial-buy-mingJin')});
      if (await martialGroup.count()) await martialGroup.locator('summary').first().click();
      await p.locator('#martial-buy-mingJin').click();
      await p.waitForFunction(()=>WIS.Cultivation.Martial.get(WIS.Game.getState()).abilities.mingJin===1);
      await select.click();
      await p.waitForFunction(()=>!WIS.Core.Registries.isCultivationActive(WIS.Game.getState(),'immortal'));
      await select.click();
      await p.waitForFunction(()=>WIS.Core.Registries.isCultivationActive(WIS.Game.getState(),'immortal'));
      assert(await p.evaluate(()=>WIS.Game.getState().qiRefiningUnlocked && WIS.Game.getState().immortalSelectionCount===1));
    }
    assert.deepEqual(h.errors,[]);
  });
}
