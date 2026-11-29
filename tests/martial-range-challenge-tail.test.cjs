'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {setup75} = require('./amount-fixture.cjs');

function fixture(system = 'martial') {
  const {W} = setup75({targetSchema:76});
  const S = W.Core.State, A = W.Core.Amount, Q = W.Core.Resources;
  const initial = S.fresh();
  initial.cultivation.active = system;
  const host = W.Simulation.OfflineHeadless.create({domain:initial}, {checkpoint(){}, yield:()=>Promise.resolve()});
  return {W, S, A, Q, host, s:host.getState(), M:W.Cultivation.Martial};
}

const inputs = {
  qi:['core.joules'], body:['core.power'],
  heart:['cultivation.martial.qi','cultivation.martial.body'],
  soul:['cultivation.martial.qi','cultivation.martial.body','cultivation.martial.heart']
};

for (const [key, ids] of Object.entries(inputs)) {
  test(key+' refuses uncertain conversion or delivers a monotone tower gain', () => {
    const {s,S,A,Q,M} = fixture();
    const target = 'cultivation.martial.'+key;
    for (const stock of [0,1]) {
      Q.replaceExact(target,stock,s);
      let lastGain = A.from(0);
      for (const input of ['ee1000','ee2048','ee2049','ee2050','eee16','eee20']) {
        for (const id of ids) Q.replaceExact(id,A.fromParts(input,['-37']),s);
        const before = JSON.stringify(S.toSerializable(s)), quote = M.preview(s,key);
        assert.equal(JSON.stringify(S.toSerializable(s)),before);
        if (quote.allowed) {
          assert(A.compare(quote.gainQuantity,lastGain)>=0,input+' paid less than a smaller input');
          assert(A.compare(quote.gainQuantity,1000)>0);
          lastGain = quote.gainQuantity;
          assert(M.convert(s,key));
          for (const id of ids) assert.equal(A.compare(Q.readExact(id,s),0),0);
          assert.equal(A.compare(Q.readExact(target,s),A.add(stock,lastGain)),0);
          Q.replaceExact(target,stock,s);
        } else {
          assert(!['ee1000','ee2048'].includes(input),'lost supported range');
          assert.match(quote.reason,/精度|数值范围/);
          assert.equal(M.convert(s,key),false);
          assert.equal(JSON.stringify(S.toSerializable(s)),before);
        }
      }
    }
  });
}

test('challenge completion respects either side of each full resource threshold', () => {
  const cases = [
    ['martialHeartIntent','cultivation.martial.heart','40',{}],
    ['martialIntentQi','core.joules','1e9',{'cultivation.martial.qi':100}],
    ['heavenlyFiveDeclines','core.power','3e68',{'core.joules':'3e68','cultivation.immortal.yuanForce':'1e20'}],
    ['heavenlyFiveDeclines','cultivation.immortal.yuanForce','1e20',{'core.joules':'3e68','core.power':'3e68'}]
  ];
  for (const [key,id,target,others] of cases) for (const tail of ['-1e-60','0','1e-60']) {
    const {W,s,A,Q} = fixture(key==='heavenlyFiveDeclines'?'immortal':'martial');
    s.activeChallenge = key;
    for (const [other,value] of Object.entries(others)) Q.replaceExact(other,value,s);
    Q.replaceExact(id,A.fromParts(target,[tail]),s);
    const reached = tail !== '-1e-60';
    assert.equal(W.Meta.Challenges.checkActiveChallengeCompletion(),reached,key+' '+id);
    assert.equal(s.activeChallenge,reached?null:key);
    const saved = W.Core.Save.prepare(W.Core.Save.envelope(s)).state;
    assert.equal(saved.challengeCompletions[key]||0,Number(reached));
  }
});

test('frozen deadline checks the exact balance at the cutoff', async () => {
  for (const tail of ['-1e-60','0','1e-60']) {
    const {W,s,A,Q,host} = fixture('immortal');
    s.meta.infinity.rebirthCount = 1;
    s.meta.infinity.runElapsed = 4.9;
    s.activeChallenge = 'infinityFast';
    s.activeChallengeElapsedSeconds = 4.9;
    Q.replaceExact('core.power',A.fromParts('3e68',[tail]),s);
    s.highestPower = s.power;
    await host.offline.simulateOfflineProgress(.2,.2);
    assert.equal(host.offline.getCatchUpStatus().phase,'completed');
    assert.equal(host.getState().activeChallenge,null);
    assert.equal(W.Meta.Infinity.rewardUnlocked(host.getState(),'infinityFast'),tail!=='-1e-60');
  }
});
