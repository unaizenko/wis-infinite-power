'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { W, h, setRank } = require('./helpers/challenge-runtime.cjs');
const { BigNum:B, State:S, Save, Rank:R, Amount:A } = W.Core;
const { BigNumbers:N, Infinity:I, InfinityConfig, ClosedRankSettlement:C } = W.Meta;
const reload = s => Save.prepare(JSON.parse(JSON.stringify(Save.envelope(s,false,{offlineRecoveryOverride:null})))).state;

function ready(boosted=false) {
 const s=setRank(S.fresh(),{g:64,tree:0});
 h.createSimulation(S.toSerializable(s));
 Object.assign(I.get(s),{unlocked:true,upgradesUnlocked:true,points:B.BN(1000)});
 function buy(id) {
  for(const parent of InfinityConfig.nodes[id].prerequisites) if(!I.has(s,parent)) buy(parent);
  assert(I.purchase(s,id),id);
 }
 buy(boosted?'D11-3':'D10');
 s.treeSuperAutomationEnabled=false;
 N.setTreeQuantity(N.get(s).tree,'sequenceWork',A.from(N.treeSuperThresholdWork(s,3)));
 assert(N.enterTreeSuper(s));
 assert(B.eq(N.get(s).tree.superEntryMultiplier,1));
 return s;
}
const tick=sim=>sim.advanceGameStep(.1,true,{foreground:true,timeSegment:{source:'online',clockRatio:1}});

for(const auto of [false,true]) test('manual first TREE then '+(auto?'automatic':'manual')+' second target after reload',()=>{
 const s=ready();
 C.advanceTree(s,28800,null,true);
 assert.equal(N.get(s).tree.rank,3);
 assert(N.enterTreeSuper(s));
 s.treeSuperAutomationEnabled=auto;
 C.advanceTree(s,40319.95,null,!auto);
 const sim=h.createSimulation(S.toSerializable(reload(s)));
 tick(sim);
 const out=N.get(reload(sim.getState())).tree;
 assert.equal(out.rank,4);
 assert.equal(out.phase,auto?'super':'explicit');
});

test('a saved first-award anchor retains its paid rank and compensation on re-entry',()=>{
 const s=ready(),n=N.get(s);
 n.tree.rank=3;
 n.rankBasis=W.Core.RankBasis.create(n);
 n.tree.batch=W.Core.ClosedFormBatch.create({n0:0,context:{boosted:false,award:3},funding:69120,acc:-1e-8});
 n.tree.superProgress=B.ONE;
 const back=reload(s);
 C.advanceTree(back,0,null,false);
 assert.equal(N.get(back).tree.rank,3);
 C.advanceTree(back,1e-7,null,false);
 assert.equal(N.get(reload(back)).tree.rank,4);
});

test('D11-3 manual exit banks excess at the completed interval multiplier',()=>{
 const s=ready(true);
 C.advanceTree(s,28800.05,null,true,true);
 const t=N.get(reload(s)).tree;
 assert.equal(t.rank,3);
 assert.equal(t.phase,'explicit');
 assert(Math.abs(t.superProgress.toNumber()-.05/40320)<1e-14);
});

test('raw prepared TREE work pays first award once and then single ranks',()=>{
 const s=ready();s.treeSuperAutomationEnabled=true;
 for(const [limit,want] of [[0,0],[1,3],[2,4],[10,4]]) {
  const out=C.prepare(s,{kind:'tree-raw',funding:2.5,limit}).state;
  assert.equal(N.get(out).tree.rank,want);
 }
});

for(const path of ['milestone','online']) test('structured TREE rank survives '+path,()=>{
 const s=ready(),n=N.get(s),rank=R.add('1e5000',1);
 Object.assign(n.tree,{rank,phase:'explicit'});
 n.rankBasis.tree.targetRank=W.Core.RankBasis.target(rank);
 const sim=h.createSimulation(S.toSerializable(reload(s)));
 if(path==='online'){
  tick(sim);
  for(const id of ['tree3','seventhTree'])assert(W.Meta.Achievements.has(sim.getState(),id));
 } else assert.equal(W.Power.ScaleLogic.currentPowerMilestone(),'tree3');
 assert.equal(R.compare(N.get(reload(sim.getState())).tree.rank,rank),0);
});

for(const auto of [false,true]) test('one frozen day settles D10 with automation '+auto,()=>{
 const s=ready();
 s.treeSuperAutomationEnabled=auto;
 const before=JSON.stringify(S.toSerializable(s));
 const result=N.prepareFrozen(s,86400,N.captureFrozen(s));
 assert.equal(JSON.stringify(S.toSerializable(s)),before);
 s.meta.bigNumbers=result;
 const t=N.get(reload(s)).tree;
 assert.equal(t.rank,auto?4:3);
 assert.equal(t.phase,auto?'super':'explicit');
});

test('a failed closed TREE solve leaves elapsed time and the published record intact',()=>{
 const s=ready(),n=N.get(s);
 n.tree.rank=4;
 n.rankBasis.tree.targetRank=W.Core.RankBasis.target(4);
 n.tree.batch=W.Core.ClosedFormBatch.create({n0:3,context:{boosted:false,award:1},funding:0});
 const before=JSON.stringify(S.toSerializable(s));
 assert.throws(()=>C.advanceTree(s,.1,null,false),/Published count exceeds funding/);
 assert.equal(JSON.stringify(S.toSerializable(s)),before);
});
