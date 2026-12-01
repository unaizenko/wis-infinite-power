'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {W} = require('./helpers/challenge-runtime.cjs');
const {State, Resources, Amount} = W.Core;
const M = W.Cultivation.Martial;

function martialState(exponent) {
  const state = State.fresh(), value = '1e' + exponent;
  state.cultivation.active = 'martial';
  state.highestScaleIndex = 4;
  state.meta.achievements.martialGrandHarmony = true;
  state.meta.achievements.martialHarmony = true;
  for (const id of ['martialStealHeaven','martialHeartless','martialSoulWound']) state.challengeCompletions[id] = 1;
  for (const resource of ['joules','power']) Resources.replaceExact('core.'+resource,value,state);
  for (const key of M.resourceKeys) {
    Resources.replaceExact('cultivation.martial.'+key,value,state);
    assert(M.setAutomation(state,key,true),key);
  }
  return state;
}

for (const exponent of [1000,10000]) {
  test('automatic martial conversions credit all four exact balances at e' + exponent, () => {
    const state = martialState(exponent);
    for (const key of M.resourceKeys) {
      const before = M.quantity(state,key);
      const quote = M.preview(state,key);
      assert(quote.allowed,key+' '+quote.reason);
      M.advance(state,.1);
      assert(M.automate(state));
      const received = Amount.subtract(M.quantity(state,key),before);
      assert(Amount.compare(received,0)>0,key);
      assert.equal(Amount.compare(received,quote.gainQuantity),0,key);
    }
  });

  test('mind planet and inner world advance alongside automation at e' + exponent, () => {
    const state = martialState(exponent);
    Object.assign(M.get(state).abilities,{mindPlanet:1,innerWorld:1});
    const host = W.Simulation.OfflineHeadless.create({domain:state},{checkpoint(){},yield:()=>Promise.resolve()});
    const segment = {source:'online',clockRatio:1};
    for (let tick=0;tick<12;tick++) {
      const work = host.step.prepareOnlineWork(.1,segment);
      let prepared;
      do { prepared=work.advance(Infinity); } while (!prepared.done);
      const result = host.step.advanceGameStep(.1,true,{preparedOnlineSegment:prepared.token,timeSegment:segment});
      assert.equal(result.processedSeconds,.1);
    }
    const saved = W.Core.Save.prepare(W.Core.Save.envelope(host.getState())).state;
    for (const key of M.resourceKeys) assert(Amount.compare(M.quantity(saved,key),'1e'+exponent)>0,key);
  });
}
