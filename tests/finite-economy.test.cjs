'use strict';
const assert=require('node:assert/strict'),path=require('node:path');
process.env.AUDIT_GAME_ROOT=path.resolve(__dirname,'..');
const {h,WIS:W}=require('./offline-fixed-20260912-r9/load.cjs');
// The finite-progress and empty residual assertions exercise the last pre-Amount save format.
W.Core.Config=Object.freeze({...W.Core.Config,saveVersion:74});
const B=W.Core.BigNum,S=W.Core.State,R=W.Core.Runtime,A=W.Core.Resources;
const X=W.Cultivation.Xiuzhen,N=W.Meta.BigNumbers,T=W.Meta.TreasureProgress,L=W.Meta.TreasureLedger;
const near=(a,b)=>assert(B.lte(B.abs(B.sub(a,b)),B.mul(B.max(1,b),1e-9)),`${a} != ${b}`);
h.createSimulation(h.initialState('dense'),{treasures:true});let s=R.getState();
for(const key of ['joules','power','mana','immortalPower']){
  const common=['joules','power'].includes(key),set=v=>common?A.set(key,v):A.setSystem('immortal',key,v);
  const add=v=>common?A.add(key,v):A.addSystem('immortal',key,v),spend=v=>common?A.spend(key,v):A.spendSystem('immortal',key,v);
  set('1e8');for(let i=0;i<10000;i++){add(.123456);assert(spend(.023456));}
  near(s[key],100001000);assert(B.eq(s[key+'GainResidual'],0));assert.deepEqual(s[key+'GainResidualTail'],[]);
  set(0);assert(B.eq(s[key],0));
}
console.log('PASS 40000 ordinary income/purchase cycles have no material cumulative balance bias or residual history');

s.highestScaleIndex=20;s.lifetimeHighestScaleIndex=20;s.cultivation.active='immortal';
s.advancedRealmLevel=9;s.mana=B.BN('1e65');s.challengeCompletions.yinVoidYangReal=1;s.challengeCompletions.mortalTransformation=1;
s.cultivation.systems.immortal.xiuzhen=X.fresh();
assert(X.breakthrough(s));assert(X.buy(s,'intent'));assert(X.breakthrough(s));assert(X.buy(s,'xianForce'));
X.get(s).resources.xianForce.amount=B.BN('1e10');assert(X.buy(s,'body'));assert(X.breakthrough(s));
X.get(s).resources.yuanForce.amount=B.BN('1e15');assert(X.breakthrough(s));const n=X.get(s);
for(const key of X.resourceKeys){assert.deepEqual(n.resources[key].residual,[]);assert.deepEqual(n.resources[key].spentResidual,[]);}
assert.deepEqual(n.manaSpentResidual,[]);assert.deepEqual(n.manaDebitResidual,[]);
s.meta.bigNumbers=N.fresh();s.meta.bigNumbers.unlocked=true;
for(let level=1;level<=5;level++){s.meta.bigNumbers.resources[Math.max(0,level-2)].amount=B.BN(10000);assert(N.purchase(s,level));}
for(let i=0;i<10000;i++)N.advance(s,.1);
for(const entry of s.meta.bigNumbers.resources)for(const key of ['residual','spentResidual','totalResidual'])assert.deepEqual(entry[key],[]);
console.log('PASS real Xiuzhen breakthroughs/abilities, coefficient purchases and long accrual use represented balances');

const key='mysteriousGreenBottle';T.ensure(s);L.write(s,key,['.5','1e-50']);
const point=JSON.stringify(s.meta.treasureProgressFinite[key]);
for(const profile of ['scatter','reincarnation','challenge','infinity']){
  const reset=W.Core.Reset.apply(profile,s,S.fresh);
  if(profile==='infinity')assert(B.eq(L.value(L.progress(reset,key)),0));
  else assert.equal(JSON.stringify(reset.meta.treasureProgressFinite[key]),point);
  for(const name of ['joules','power','mana','immortalPower']){
    assert(B.eq(reset[name+'GainResidual'],0));assert.deepEqual(reset[name+'GainResidualTail'],[]);
  }
}
W.Core.Reset.register('finite-test-clear',{clearPaths:['meta.treasures']});
const cleared=W.Core.Reset.apply('finite-test-clear',s,S.fresh);T.ensure(cleared);
assert(B.eq(L.value(L.progress(cleared,key)),0));
const saved=W.Core.Save.envelope(s),restored=W.Core.Save.prepare(saved).state;
assert.equal(JSON.stringify(S.toSerializable(restored)),JSON.stringify(S.toSerializable(W.Core.Save.prepare(W.Core.Save.envelope(restored)).state)));
const malformed=W.Core.Save.envelope(restored);malformed.data.meta.treasureProgressFinite[key].remaining='-1';
assert.throws(()=>W.Core.Save.prepare(malformed),/有限进度/);
console.log('PASS reset profiles preserve/clear bounded treasure progress correctly; migration is idempotent and validates finite records');
