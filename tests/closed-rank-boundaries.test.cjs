'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {W,h,setRank} = require('./helpers/challenge-runtime.cjs');
const {State:S, Save, BigNum:B, RankBudget:{Q,Budget}} = W.Core;
const {Infinity:I, InfinityConfig, BigNumbers:N} = W.Meta;
const plain = x => JSON.parse(JSON.stringify(x));
const reload = s => Save.prepare(plain(Save.envelope(s,false,{offlineRecoveryOverride:null}))).state;
h.createSimulation(S.toSerializable(S.fresh()));

function d6State(rank=1) {
 const s=setRank(S.fresh(),{g:rank,tree:0});
 Object.assign(I.get(s),{unlocked:true,upgradesUnlocked:true,points:B.BN(1000)});
 function buy(id) {
  for(const parent of InfinityConfig.nodes[id].prerequisites) if(!I.has(s,parent)) buy(parent);
  assert(I.purchase(s,id),id);
 }
 buy('D6');
 return s;
}

function adjacent(value, direction) {
 const data=new DataView(new ArrayBuffer(8));
 data.setFloat64(0,value);
 data.setBigUint64(0,data.getBigUint64(0)+BigInt(direction));
 return data.getFloat64(0);
}

// Frozen G uses starting-milestone income and raw costs. Online G divides each
// cost by the milestone at that rank. Both sets of sums are exact binary values.
for(const [mode,fifth,sixth] of [['online',244.25,267.75],['frozen',485,579]]) {
 for(const [cost,rank] of [[fifth,6],[sixth,7]]) test(mode+' D6 threshold '+cost,()=>{
  for(const offset of [-1,0,1]) {
   const s=d6State(),funding=adjacent(cost,offset);
   N.get(s).superProgress=B.BN(funding);
   if(mode==='online') N.advance(s,0);
   else s.meta.bigNumbers=N.prepareFrozen(s,0,N.captureFrozen(s));
   const settled=N.get(reload(s));
   assert.equal(settled.gIndex,offset<0?rank-1:rank,String(funding));
   if(offset>=0) {
    const factor=mode==='online'?N.milestoneMultiplier(rank):1;
    assert(B.eq(settled.superProgress,(funding-cost)*factor));
   }
  }
 });
}

test('v3 underpriced published G7 can reload and continue with its actual remainder',()=>{
 const s=d6State(7),n=N.get(s),funding=267.7499999999999;
 const rules={...W.Meta.RankSettlement.rules(s,'base'),treeDelta:'0',award:1,costModel:'anchored-v3',rewardAboveOne:true};
 const oldPaid=267.7499999999998;
 n.gBatch=W.Core.ClosedFormBatch.create({n0:1,context:rules,funding});
 n.superProgress=B.BN((funding-oldPaid)*N.milestoneMultiplier(7));
 const back=reload(s);
 N.advance(back,0);
 const out=N.get(reload(back));
 assert.equal(out.gIndex,7);
 assert.equal(out.gBatch.n0.toNumber(),7);
 assert(B.eq(out.gBatch.funding,funding-oldPaid));
 assert(B.eq(out.superProgress,n.superProgress));
});

for(const name of ['schema72','model1']) test('original '+name+' signed G remainder rounds down on import',()=>{
 const raw=require('./fixtures/closed-migration-'+name+'.json'),before=JSON.stringify(raw);
 const original=raw.data.meta.bigNumbers;
 const q=Q.read({terms:[original.superProgress,...original.superResidual],denominator:'1'});
 const s=Save.prepare(raw).state,r=N.get(s).gBatch;
 assert(Q.compare(Q.decimal(String(r.funding)),q)<=0);
 assert(Q.compare(Q.decimal(String(adjacent(r.funding.toNumber(),1))),q)>0);
 assert.deepEqual(plain(N.get(reload(s))),plain(N.get(s)));
 assert.equal(JSON.stringify(raw),before);
});

for(const hasBudget of [false,true]) test('G1 threshold with signed legacy funding, budget='+hasBudget,()=>{
 for(const tail of ['-1e-30','0','1e-30']) {
  const name=hasBudget?'model1':'schema72';
  const raw=structuredClone(require('./fixtures/closed-migration-'+name+'.json'));
  delete raw.data.meta.infinity;
  delete raw.data.meta.achievements;
  const n=raw.data.meta.bigNumbers,terms=['100',tail],q=Q.read({terms,denominator:'1'});
  Object.assign(n,{gIndex:1,superProgress:'100',superResidual:[tail]});
  if(hasBudget) {
   n.rankBasis=W.Core.RankBasis.create(n);
   n.gBudget=Budget.create({rank:1,mode:'g-polynomial',funding:q});
   n.superResidual=[];
   n.superProgress=String(Q.project(q));
  }
  const s=Save.prepare(raw).state;
  const value=N.get(s).gBatch.funding.toNumber();
  assert(value===(tail.startsWith('-')?adjacent(100,-1):100),tail);
  assert(Q.compare(Q.decimal(String(value)),q)<=0);
  const back=reload(s);
  assert.deepEqual(plain(N.get(back)),plain(N.get(s)));
  assert(B.eq(I.gRequirement(back,1),100));
  N.advance(back,0);
  assert.equal(N.get(reload(back)).gIndex,tail.startsWith('-')?1:2);
 }
});
