'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {launch,host}=require('./startup-browser-helpers.cjs');
const {setup75}=require('./amount-fixture.cjs');
for(const touch of [false,true]) test('martial conversion hold and release with '+(touch?'touch':'mouse'),async t=>{
  const {W}=setup75({targetSchema:76}),s=W.Core.State.fresh();
  s.cultivation.active='martial';
  Object.assign(s.meta.achievements,{powerOne:true,scale2:true,martialGrandHarmony:true});
  for(const id of ['core.joules','core.power','cultivation.martial.qi','cultivation.martial.body','cultivation.martial.heart'])
    W.Core.Resources.replaceExact(id,id.startsWith('core.')?'1e50':id.endsWith('heart')?10:1000,s);
  const browser=await launch();t.after(()=>browser.close());
  const h=await host(browser,{touch,width:touch?390:1280,raw:JSON.stringify(W.Core.Save.envelope(s))});
  t.after(h.close);
  const p=h.page;await p.goto(h.url);await p.waitForFunction(()=>WIS_BOOT.diagnostics().ready);
  const cdp=await p.context().newCDPSession(p);
  for(const key of ['qi','body','heart','soul']){
    const button=p.locator('#martial-convert-'+key);
    await button.evaluate(node=>node.scrollIntoView({block:'center',behavior:'instant'}));
    await button.click({trial:true});
    const box=await button.boundingBox(),x=box.x+box.width/2,y=box.y+box.height/2;
    const read=()=>p.evaluate(k=>String(WIS.Cultivation.Martial.amount(WIS.Game.getState(),k)),key);
    const initial=await read();
    if(touch)await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
    else {await p.mouse.move(x,y);await p.mouse.down();}
    async function next(previous){await p.waitForFunction(([k,v])=>String(WIS.Cultivation.Martial.amount(WIS.Game.getState(),k))!==v,[key,previous],{timeout:5000});return read();}
    await next(await next(initial));
    if(touch)await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});else await p.mouse.up();
    await p.waitForTimeout(250);
    const released=await read();await p.waitForTimeout(550);assert.equal(await read(),released);
  }
  assert.deepEqual(h.errors,[]);
});
