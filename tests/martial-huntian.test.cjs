'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {W} = require('./helpers/challenge-runtime.cjs');
const {State, Resources, Runtime, Amount, Effects, Save, BigNum} = W.Core;
const M = W.Cultivation.Martial, forms = W.Cultivation.MartialConfig.huntianForms;
const crystal = 'skyCrystalImprint';
function ready(tier = 6) {
  const state = State.fresh();
  state.cultivation.active = 'martial';
  state.highestScaleIndex = tier;
  Resources.replaceExact('cultivation.martial.soul',550,state);
  Resources.replaceExact('cultivation.martial.qi',999,state);
  return Save.prepare(Save.envelope(state)).state;
}
const value = (s,id) => Runtime.withEvaluationState(s,() => Effects.withIsolatedState(s,() => Effects.value(id,s)));
const progress = s => W.Meta.TreasureProgress.view(s,crystal).progress;
const eq = (a,b) => assert.equal(Amount.compare(a,b),0);

test('ten purchases affect their own upgrade tier, including all post-star tiers', () => {
  const samples = ['focusRatio','focusRatio','intuition','bulletTime','invulnerable','subtle','bioenergy','continentCollapse','moonfall','selfless'];
  const s = ready(), below = ready(5);
  for (const [id] of forms) assert(!M.canBuy(below,id));
  for (const id of [...samples,'stellarFurnace','galacticReturn','greatAttractor','cosmicWeb']) s[id+'Purchased'] = true;
  Resources.replaceExact('core.power', '1e50',s);
  const upper = ['stellarFurnace','galacticReturn','greatAttractor','cosmicWeb'];
  const baseUpper = upper.map(id => value(s,id));
  for (const [index,[key]] of forms.entries()) {
    // Mental power is the wall-tier contribution to the shared focus ratio.
    const id = index===1 ? 'focusRatio' : samples[index];
    if(index===1) s.mentalPowerPurchased=true;
    const before = value(s,id);
    const other = index===8 ? 'bioenergy' : 'moonfall';
    const unchanged = value(s,other);
    assert(M.buy(s,key),key);
    assert(BigNum.gt(value(s,id),before),key+' '+id);
    eq(value(s,other),unchanged);
  }
  upper.forEach((id,i)=>assert(BigNum.gt(value(s,id),baseUpper[i]),id));
  eq(M.quantity(s,'soul'),0);
  s.activeChallenge='martialDragon';
  eq(value(s,'moonfall'),50);
  s.activeChallenge=null;
  s.moonfallPurchased=false;
  eq(value(s,'moonfall'),1);
  const loaded = Save.prepare(JSON.parse(JSON.stringify(Save.envelope(s)))).state;
  for (const [key] of forms) assert.equal(M.level(loaded,key),1);
});

test('crystal credits actual positive heart once and independently of the rock treasure', () => {
  const s = ready(), before = M.huntianFactor(s,1,true);
  Resources.creditExact('cultivation.martial.heart',60,s);
  eq(progress(s),60);
  assert(Resources.spend('cultivation.martial.heart',10,s));
  eq(progress(s),60);
  M.preview(s,'heart');
  eq(progress(s),60);
  M.awardPassive(s,{heart:40});
  eq(W.Meta.Treasures.count(s,crystal),1);
  eq(W.Meta.Treasures.count(s,'skyCrystal'),0);
  eq(progress(s),0);
  eq(W.Meta.TreasureProgress.view(s,crystal).demand,200);
  assert(M.huntianFactor(s,1,true)>before);
  const loaded = Save.prepare(JSON.parse(JSON.stringify(Save.envelope(s)))).state;
  eq(W.Meta.Treasures.count(loaded,crystal),1);
  eq(progress(loaded),0);
  loaded.cultivation.active='immortal';
  Resources.creditExact('cultivation.martial.heart',10,loaded);
  eq(progress(loaded),0);
});

test('manual and automatic heart conversion accumulate the credited quantity, spending it grants no progress', () => {
  for(const auto of [false,true]){
    const s=ready();
    Resources.replaceExact('cultivation.martial.body',100,s);
    Resources.replaceExact('cultivation.martial.qi',100,s);
    if(auto){
      s.challengeCompletions.martialStealHeaven=1;
      assert(M.setAutomation(s,'heart',true));
      M.get(s).automationTime=BigNum.BN(.1);
      assert(M.automate(s));
    } else assert(M.convert(s,'heart'));
    const gain=M.quantity(s,'heart');
    assert(Amount.compare(gain,0)>0);
    eq(progress(s),gain);
    for(const k of ['qi','body']) Resources.replaceExact('cultivation.martial.'+k,100,s);
    Resources.replaceExact('cultivation.martial.heart',10,s);
    assert(M.convert(s,'soul'));
    eq(progress(s),gain);
  }
});

test('online and frozen offline heart income advances crystal progress by actual heart', async () => {
  for(const offline of [false,true]){
    const s=ready();
    Resources.replaceExact('cultivation.martial.body',50,s);
    M.get(s).abilities.innerWorld=1;
    assert(M.buy(s,'baiYunYan'));
    s.focusPurchased=true;
    const h=W.Simulation.OfflineHeadless.create({domain:s},{checkpoint(){},yield:()=>Promise.resolve()});
    if(offline){
      h.offline.appendCatchUpTask(1,1,{source:'offline',speed:1,sealed:true,randomMode:'state'});
      await h.offline.simulateOfflineProgress(0,0);
    }else h.step.advanceGameStep(.1);
    const end=h.getState(),heart=M.quantity(end,'heart');
    assert(Amount.compare(heart,0)>0);
    eq(progress(end),heart);
  }
});
