'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {launch,host}=require('./startup-browser-helpers.cjs'),{readFixture}=require('./helpers/current-fixtures.cjs');
test('portrait resource focus follows the route and preserves desktop controls on rotation',async()=>{
 const raw=readFixture('exploration-compaction'), now=raw.data.core.runtime.lastUpdateAt;
 const browser=await launch(); let h;
 try{
  h=await host(browser,{raw:JSON.stringify(raw),touch:true,width:390});
  const p=h.page;await p.addInitScript(t=>{Date.now=()=>t;},now);await p.goto(h.url);
  await p.waitForFunction(()=>window.WIS_BOOT?.diagnostics().ready);
  const control=p.locator('#toggle-resource-panel'),rows=p.locator('.resource-panel .resource-row:visible');
  await p.locator('[data-page="cultivation"]').click();
  assert.equal(await rows.count(),2,'initial portrait balance count');
  assert(await p.locator('#mana').isVisible());
  assert.equal(await control.getAttribute('aria-expanded'),'false');
  assert((await p.locator('.resource-panel').boundingBox()).height<140);
  if(process.env.WIS_UI_OUTPUT)await p.screenshot({path:path.join(process.env.WIS_UI_OUTPUT,'phone-cultivation.png')});
  await control.click();assert(await rows.count()>2);await control.click();
  await p.locator('[data-page="actions"]').click();assert(await p.locator('#joules').isVisible());assert(await p.locator('#power').isVisible());
  for(const width of [320,430,768,1440]){
   await p.setViewportSize({width,height:850});
   await p.waitForFunction(()=>document.getElementById('toggle-resource-panel').getAttribute('aria-expanded')===(innerWidth<=600?'false':'true'));
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
   if(width>600)assert(await rows.count()>2);else assert.equal(await rows.count(),2);
  }
  await control.click();assert.equal(await rows.count(),0);
  await p.setViewportSize({width:390,height:850});await p.waitForFunction(()=>document.querySelector('.resource-panel').classList.contains('resources-focused'));
  assert.equal(await rows.count(),2);
  await p.locator('[data-page="achievements"]').click();
  assert.equal(await p.locator('#achievement-list [data-catalog-system-group="科技"]:visible').count(),0);
  assert.deepEqual(h.errors,[]);
 }finally{await h?.close();await browser.close();}
});
test('opening action shows the ten-joule goal and leaves the scale readout in the header',async()=>{
 const browser=await launch();let h;
 try{
  h=await host(browser,{width:1440});const p=h.page;await p.goto(h.url);
  await p.waitForFunction(()=>window.WIS_BOOT?.diagnostics().ready);
  assert.equal(await p.locator('#training-meter').count(),1);
  assert(await p.locator('#training-meter').isVisible());
  assert.equal(await p.locator('#training-meter').getAttribute('max'),'10');
  assert.equal(await p.locator('#current-scale').innerText(),'普通人');
  await p.waitForFunction(()=>Number(document.getElementById('training-meter').value)>0);
  for(const [width,name] of [[1440,'desktop-opening'],[390,'phone-opening']]){
   await p.setViewportSize({width,height:850});
   assert.equal(await p.locator('#actions-page .page-header').innerText(),'行动');
   assert(await p.locator('#train-button').isVisible());
   if(process.env.WIS_UI_OUTPUT)await p.screenshot({path:path.join(process.env.WIS_UI_OUTPUT,name+'.png')});
  }
 }finally{await h?.close();await browser.close();}
});

test('treasure cards align quantities with titles and show acquisition details below', async () => {
 const raw = readFixture('exploration-compaction');
 Object.assign(raw.data.meta.achievements, {martialFourPoles: true, martialEnergyLaw: true, martialSoul: true});
 const browser = await launch();
 let h;
 try {
  h = await host(browser, {raw: JSON.stringify(raw)});
  const page = h.page;
  await page.addInitScript(t => { Date.now = () => t; }, raw.data.core.runtime.lastUpdateAt);
  await page.goto(h.url);
  await page.waitForFunction(() => window.WIS_BOOT?.diagnostics().ready);
  await page.locator('[data-page="treasures"]').click();
  await page.locator('#treasure-list details[data-catalog-system-group]').evaluateAll(groups => groups.forEach(group => group.open = true));
  const list = page.locator('#treasure-list');
  assert.deepEqual(await list.locator('article:not(.treasure-card)').evaluateAll(cards => cards.map(card => card.id)), []);
  assert(await list.locator('#will-imprint-treasure').isVisible());
  assert.match(await list.locator('#will-imprint-effect').innerText(), /^炼心、神魂兑换效率 ×1/);
  assert.match(await list.locator('#will-imprint-chance').textContent(), /^来源：获得或失去心/);
  assert.match(await list.locator('#law-imprint-effect').innerText(), /^基因源能倍率额外 ×[^（）]+$/);
  assert.match(await list.locator('#law-imprint-chance').textContent(), /^来源：实际获得气、体\n/);
  assert.match(await list.locator('#god-body-imprint-chance').textContent(), /^来源：实际获得体\n/);
  for (const width of [320, 390, 1280]) {
   await page.setViewportSize({width, height: 850});
   const will = list.locator('#cosmic-will-treasure');
   assert(await will.locator('h2 #cosmic-will-count').isVisible());
   const fold = will.locator('.treasure-details');
   assert.equal(await fold.evaluate(el => el.open), false);
   const summary = fold.locator('summary');
   assert.match(await summary.innerText(), /下一件|暂停|进度收入/);
   await summary.click();
   assert.match(await fold.locator('.treasure-acquisition').innerText(), /^来源：当前量级停留时间\n/);
   await summary.click();
   const layouts = await list.locator('article:visible .item-content').evaluateAll(items => items.map(item => ({
    id: item.parentElement.id,
    icon: getComputedStyle(item, '::before').content,
    padding: getComputedStyle(item).paddingInlineStart,
    overflow: item.scrollWidth - item.clientWidth
   })));
   assert(layouts.some(item => item.id === 'tian-ni-pearl-treasure'));
   assert(layouts.every(item => item.icon === 'none' && item.padding === '0px' && item.overflow <= 1), JSON.stringify(layouts));
  }
  assert.deepEqual(h.errors, []);
 } finally {
  await h?.close();
  await browser.close();
 }
});

test('statistics put progress first and scope system totals across rebirths', async () => {
 const {W} = require('./helpers/challenge-runtime.cjs');
 const state = W.Core.State.fresh();
 W.Meta.Achievements.record(state, 'trainingUp');
 state.cultivation.active = 'martial';
 Object.assign(W.Cultivation.Martial.get(state).resources.qi, {peak:W.Core.BigNum.BN(8),total:W.Core.BigNum.BN(12)});
 state.meta.statistics.martialHistory = {qi:{peak:'1e100',total:'1e100'}};
 state.immortalSelectionCount = 1;
 const raw = W.Core.Save.envelope(state);
 const browser = await launch();
 let h;
 try {
  h = await host(browser,{raw:JSON.stringify(raw)});
  const p = h.page;
  await p.addInitScript(t => {Date.now=()=>t;},raw.data.core.runtime.lastUpdateAt);
  await p.goto(h.url);
  await p.waitForFunction(()=>window.WIS_BOOT?.diagnostics().ready);
  await p.locator('[data-page="statistics"]').click();
  for (const width of [320,390,1280]) {
   await p.setViewportSize({width,height:844});
   await p.locator('#statistics-total-tab').click();
   assert(await p.locator('#statistics-total-immortal').isVisible());
   assert(await p.locator('#statistics-total-martial').isVisible());
   const miniLabel = p.locator('#statistics-current-martial td small').first();
   const summary = await p.locator('#statistics-total-panel .statistics-summary').boundingBox();
   const table = await p.locator('#statistics-total-panel table').first().boundingBox();
   assert(summary.y+summary.height<=table.y);
   const totalMartial = p.locator('#statistics-total-martial');
   const currentMartial = p.locator('#statistics-current-martial');
   const isOpen = group => group.evaluate(el => el.open);
   assert.equal(await isOpen(totalMartial),false);
   assert.equal(await isOpen(p.locator('#statistics-total-immortal')),false);
   const compactHeight = (await totalMartial.boundingBox()).height;
   assert(compactHeight >= 44 && compactHeight < 64);
   const common = p.locator('#statistics-total-panel details').first();
   assert.equal(await isOpen(common),true);
   await common.locator('summary').click();
   await totalMartial.locator('summary').click();
   assert.equal(await isOpen(common),false);
   assert((await totalMartial.boundingBox()).height > compactHeight);
   assert.match(await p.locator('#statistics-highest-qi').innerText(), /1e100/i);
   await p.locator('#statistics-current-tab').click();
   assert(await p.locator('#statistics-current-immortal').isHidden());
   assert.equal(await isOpen(currentMartial),false);
   await currentMartial.locator('summary').focus();
   await p.keyboard.press('Enter');
   assert.equal(await isOpen(currentMartial),true);
   assert.equal(await miniLabel.isVisible(),width === 320);
   assert.equal(await p.locator('#statistics-current-highest-qi').innerText(),'8');
   assert.equal(await p.locator('#statistics-current-total-qi').innerText(),'12');
   assert.equal(await p.locator('#statistics-current-martial tbody tr').count(),4);
   await currentMartial.locator('summary').click();
   await p.locator('[data-page="actions"]').click();
   await p.locator('[data-page="statistics"]').click();
   await p.locator('#statistics-total-tab').click();
   assert.equal(await isOpen(totalMartial),true);
   assert.equal(await isOpen(common),false);
   await totalMartial.locator('summary').click();
   await common.locator('summary').click();
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
  }
  assert.deepEqual(h.errors,[]);
 } finally {await h?.close();await browser.close();}
});

test('five realms shows single universe in the header and both statistics tabs', async () => {
  const {W} = require('./amount-fixture.cjs').setup75({targetSchema:76});
  const s = W.Core.State.fresh();
  s.cultivation.active = 'martial';
  s.totalElapsedSeconds = 600;
  Object.assign(s.unlockedAchievements, {powerOne:true, scale2:true, trainingUp:true});
  W.Cultivation.Martial.get(s).abilities.fiveRealms = 1;
  const browser = await launch();
  let h;
  try {
    h = await host(browser, {raw:JSON.stringify(W.Core.Save.envelope(s)), width:1280});
    const p = h.page;
    await p.goto(h.url);
    await p.waitForFunction(() => window.WIS_BOOT?.diagnostics().ready);
    await p.locator('[data-page="statistics"]').click();
    for (const width of [1280, 390, 320]) {
      await p.setViewportSize({width,height:850});
      assert.equal(await p.locator('#current-scale').textContent(), '单体宇宙');
      assert(await p.locator('#next-scale-progress').isHidden());
      for (const [tab,id] of [['total','statistics-highest-scale'],['current','statistics-current-highest-scale']]) {
        await p.locator('#statistics-' + tab + '-tab').click();
        assert.equal(await p.locator('#' + id).textContent(), '单体宇宙');
      }
    }
    assert.deepEqual(h.errors, []);
  } finally {
    await h?.close();
    await browser.close();
  }
});
