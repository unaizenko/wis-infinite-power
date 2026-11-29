'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {setup75} = require('./amount-fixture.cjs');

test('rebirth and Silver Sea pay the same infinity points at the same TREE and order with production concurrent cultivation',()=>{
  const {W}=setup75({targetSchema:76});
  const {Amount:A,State:S}=W.Core, I=W.Meta.Infinity, X=W.Cultivation.Xiuzhen;
  const s=S.fresh();
  s.cultivation.active='immortal';
  Object.assign(s.meta.achievements,{silverSea:true,tree3:true,systemMastery:true});
  Object.assign(X.get(s),{entered:true,realm:16,highestRealm:16});
  I.get(s).unlocked=true;
  W.Meta.BigNumbers.get(s).tree.rank=100;
  const single=I.previewRebirth(s).quantities.points, passive=I.silverSeaQuantityRate(s);
  assert(A.compare(single,0)>0 && A.compare(passive,0)>0);
  s.cultivation.additional=['martial'];
  assert.equal(W.Core.Penalties.cultivationGainExponent(s),0.4);
  assert.equal(A.compare(single,I.previewRebirth(s).quantities.points),0);
  assert.equal(A.compare(passive,I.silverSeaQuantityRate(s)),0);
  const before=I.quantity(s);
  I.awardSilverSea(s,100,I.silverSeaQuantityRate(s));
  assert.equal(A.compare(A.subtract(I.quantity(s),before),single),0);
});

const names = {immortal:'仙道',martial:'武道'};
for (const first of Object.keys(names)) {
  test(`${first} first, production concurrent selection`, () => {
    const {W} = setup75({targetSchema:76});
    const {State:S,Registries:C,Save,Reset} = W.Core, I = W.Cultivation.ImmortalLogic;
    const second = first === 'martial' ? 'immortal' : 'martial';
    const raw = S.toSerializable(S.fresh());
    raw.meta.achievements.scale2 = true;
    if (first === 'martial') raw.meta.achievements.infiniteBox = true;
    else raw.cultivation.systems.immortal.xiuzhen.lifetimeHighestRealm = 17;
    const state = S.normalizeDomain(raw);
    assert(state.meta.achievements.systemMastery, 'backfill from permanent achievement or realm history');
    assert(I.applyCultivationSelection(state,names[first]));
    assert.equal(I.cultivationSelectionStatus(state,second),'ready');
    assert.equal(Boolean(I.applyCultivationSelection(state,names[second])),true);
    const chosen = [first,second];
    assert.deepEqual([...C.activeCultivationIds(state)],chosen);
    assert.equal(I.applyCultivationSelection(state,names[first]),null);
    const saved = Save.prepare(Save.envelope(state)).state;
    assert.deepEqual([...C.activeCultivationIds(saved)],chosen);
    assert.equal(C.getSettlementCultivation(saved).id,'immortal');
    assert.equal(I.applyCultivationSelection(saved,names[second]),null);
    assert.equal(saved.immortalSelectionCount,1);
    saved.qiRefiningUnlocked=true;
    assert(I.stopAdditionalCultivation(saved,second));
    assert(!I.stopAdditionalCultivation(saved,first));
    assert.deepEqual([...C.activeCultivationIds(saved)],[first]);
    const resumed=Save.prepare(Save.envelope(saved)).state;
    assert(I.applyCultivationSelection(resumed,names[second]));
    assert.equal(resumed.immortalSelectionCount,1);
    assert(resumed.qiRefiningUnlocked);
    assert(I.applyCultivationSelection(saved,names[second]));
    const scatter = Reset.apply('scatter',saved,()=>S.fresh());
    assert.deepEqual([...C.activeCultivationIds(scatter)],chosen);
    const locked = Reset.apply('challenge',saved,()=>S.fresh(),{overrides:{activeChallenge:'martialEmperor'}});
    locked.cultivation.active = 'martial';
    assert.deepEqual([...C.activeCultivationIds(locked)],['martial']);
    assert.equal(I.applyCultivationSelection(locked,'仙道'),null);
    const reborn = Reset.apply('infinity',saved,()=>S.fresh());
    assert.deepEqual([...C.activeCultivationIds(reborn)],[]);
    assert(reborn.meta.achievements.systemMastery);
  });
}

test('production exponent compounds once per additional system',()=>{
  const {W}=setup75({targetSchema:76}),P=W.Core.Penalties;
  for(const [i,expected] of [1,0.4,0.16,0.064,0.0256,0.01024].entries()){
    const state={cultivation:{active:'martial',additional:Array.from({length:i},(_,j)=>String(j))}};
    assert(Math.abs(P.cultivationGainExponent(state)-expected)<1e-12);
  }
});
