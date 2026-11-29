'use strict';
const assert=require('node:assert/strict');
const {W,h,setRank}=require('./helpers/challenge-runtime.cjs');
const {State:S,BigNum:B,Save}=W.Core,{Infinity:I,InfinityConfig:C,BigNumbers:N,Achievements:A,Challenges:H}=W.Meta;
function near(actual,expected) {
 const error=B.abs(B.sub(actual,expected));
 assert(B.lte(error,B.mul(B.abs(expected),1e-9)),actual+' != '+expected);
}
const plain=value=>JSON.parse(JSON.stringify(value));
const serial=s=>JSON.stringify(S.toSerializable(s));
function ready(g=1,tree=0){
 const s=S.fresh();
 Object.assign(I.get(s),{unlocked:true,upgradesUnlocked:true,points:B.BN(1000)});
 return setRank(s,{g,tree});
}
function buy(s,id){for(const p of C.nodes[id].prerequisites)if(!I.has(s,p))buy(s,p);assert(I.purchase(s,id),id);}
h.createSimulation(S.toSerializable(S.fresh()));
// Every scale and challenge uses the same black-hole reward; no reward means no change.
for(const active of [null,'blackHole','trueGraham','powerless'])for(const earned of [false,true]){
 const s=ready();s.activeChallenge=active;if(earned)s.challengeCompletions.blackHole=1;
 const before=serial(s);W.Core.Runtime.withState(s,()=>W.Core.Config.scales.forEach((stage,index)=>{
  const expected=earned&&index>0?B.pow(stage.power,.95):stage.power;near(H.blackHoleRewardRequirement(s,index,stage.power),expected);
  const details=W.Power.ScaleLogic.scaleRequirementDetails(index,s);near(details.rewardRequirement,expected);near(details.actualRequirement,B.mul(expected,details.blackHoleMultiplier));
 }));assert.equal(serial(s),before);
}
for(const [id,price,parent] of [['B5-1',8,'B4'],['B5-2',8,'B4'],['D5',12,'D4'],['D6',21,'D5']]){
 assert.equal(C.nodes[id].price,price);assert.deepEqual(Array.from(C.nodes[id].prerequisites),[parent]);const s=ready();assert(!I.purchase(s,id));buy(s,id);const loaded=Save.prepare(JSON.parse(JSON.stringify(Save.envelope(s)))).state;assert(I.has(loaded,id));near(I.get(loaded).points,I.get(s).points);
 const refunded=I.prepareRebirth(loaded,{respec:true});near(I.get(refunded).points,1000);assert.equal(Object.keys(I.get(refunded).upgrades).length,0);
}
const groups={'B5-1':['completeRealm','moonless','planetSuppression'],'B5-2':['solarPower','galaxy','blackHole']};
for(const ids of [[],['B5-1'],['B5-2'],['B5-1','B5-2']])for(const respec of [false,true]){
 const s=ready(1,3);for(const id of ids)buy(s,id);
 const counts={completeRealm:3,moonless:2,planetSuppression:1,solarPower:1,galaxy:1,blackHole:1};Object.assign(s.challengeCompletions,counts);
 const before=serial(s),n=I.prepareRebirth(s,{respec});assert.equal(serial(s),before);
 for(const [id,keys] of Object.entries(groups))for(const key of keys)assert.equal(n.challengeCompletions[key]||0,ids.includes(id)?counts[key]:0,key);
}
// Infinity challenge entry uses the same retention groups, including repeatable counts.
{const s=ready();buy(s,'B5-1');buy(s,'B5-2');for(const id of ['E1','E2-1','E3-1','E4'])assert(I.purchase(s,id));
 Object.assign(s.challengeCompletions,{completeRealm:3,moonless:2,planetSuppression:1,solarPower:1,galaxy:1,blackHole:1});
 const n=I.prepareRebirth(s,{challengeKey:'infinityFast'});assert.equal(n.activeChallenge,'infinityFast');for(const keys of Object.values(groups))for(const key of keys)assert.equal(n.challengeCompletions[key],s.challengeCompletions[key]);}
for(const g of [0,1,63,64])for(const early of [false,true])for(const achievement of [false,true]){
 const s=ready(g);if(early)buy(s,'D5');if(achievement)A.record(s,'googol');const unlocked=early&&g>=1||achievement&&g>=64;
 assert.equal(N.treeUnlocked(s),unlocked);const rate=N.treeView(s).constructionRate;N.advance(s,1,{fixedSources:true});near(N.get(s).tree.construction,unlocked?rate:0);
}
for(const challenge of [null,'trueGraham','powerless'])for(const reward of [false,true])for(const tree of [0,4,5,7,12]){
 function batchState(start) {
  const state=ready(start,tree);
  buy(state,'D6');
  state.activeChallenge=challenge;
  if(reward) A.record(state,'trueGraham');
  return state;
 }
 const sample=batchState(1);
 for(const g of [1,32,58,63,64,65,80,100,1000,100000]) {
  const raw=B.mul(B.pow(100,challenge==='trueGraham'?1+.01*g:1),B.pow(1+Math.max(0,g-64)/8,2));
  const divided=B.div(B.max(42,B.sub(raw,g)),B.pow(10,Math.max(0,tree-3)));
  // The reward reduces demands above one and preserves smaller demands.
  near(I.gRequirement(sample,g),reward&&B.gt(divided,1)?B.pow(divided,.95):divided);
 }
 for(const [start,count] of [[1,10],[30,50],[60,80],[64,40],[100,100],[1000,100],[100000,40]]) {
  const state=batchState(start);
  let cost=B.ZERO;
  for(let g=start;g<start+count;g++) {
   cost=B.add(cost,B.div(I.gRequirement(state,g),N.milestoneMultiplier(g)));
  }
  const extra=B.div(B.mul(I.gRequirement(state,start+count),.0001),64);
  const funding=B.add(cost,extra);
  N.get(state).superProgress=B.mul(funding,N.milestoneMultiplier(start));
  N.advance(state,0);
  assert.equal(N.get(state).gIndex,start+count,JSON.stringify({challenge,reward,tree,start,count}));
  near(B.add(B.div(N.get(state).superProgress,N.milestoneMultiplier(start+count)),cost),funding);
 }
}
// High-G subtraction now precedes TREE division; verify with integer arithmetic.
for(const [tree,start] of [[17,64000000000154],[18,640000000000154],[19,6400000000000154]]){
 const s=ready(start,tree);buy(s,'D6');let cost=B.ZERO;
 for(let i=0;i<100;i++){
  const g=BigInt(start+i),numerator=25n*(g-56n)**2n-16n*g,denominator=16n*10n**BigInt(tree-3);
  near(I.gRequirement(s,start+i),B.div(String(numerator),String(denominator)));
  cost=B.add(cost,I.gRequirement(s,start+i));
 }
 const extra=B.mul(I.gRequirement(s,start+100),.05);N.get(s).superProgress=B.add(cost,extra);N.advance(s,0);assert.equal(N.get(s).gIndex,start+100,'high-G TREE'+tree);near(B.add(N.get(s).superProgress,cost),B.add(cost,extra));
}
// A million-rank tiny-demand batch still uses a bounded polynomial sum.
{const s=ready(64,1000000);buy(s,'D6');
 const n=1000000n,j=n*(n-1n)/2n,j2=n*(n-1n)*(2n*n-1n)/6n;
 const numerator=25n*(64n*n+16n*j+j2)-16n*(64n*n+j)+96n; // G64 floor adds 6.
 const treeDivisor=B.pow(10,999997),next=64n+n;
 const nextNumerator=25n*(next-56n)**2n-16n*next;
 const cost=B.div(B.div(String(numerator),16),treeDivisor);
 const extra=B.div(B.div(String(nextNumerator),320),treeDivisor);
 const funding=B.add(cost,extra);
 N.get(s).superProgress=funding;
 const start=performance.now();N.advance(s,0);assert.equal(N.get(s).gIndex,1000064);
 assert(performance.now()-start<2000);
 // The funding and the price live on a base-10 logarithmic coordinate near -1e6.
 // Compare the remainder itself against the independent extra, allowing one
 // funding-coordinate ULP for rounding the two operands before subtraction.
 const logUlp=2**(Math.floor(Math.log2(Math.abs(funding.mag)))-52);
 const tolerance=B.mul(funding,Math.expm1(Math.LN10*logUlp));
 assert(B.lt(tolerance,B.mul(extra,.002)));
 assert(B.lte(B.abs(B.sub(N.get(s).superProgress,extra)),tolerance));
}
// Native saves retain registered work and its committed accounting across a round trip.
{
 const state=ready();
 const sim=h.createSimulation(S.toSerializable(state));
 sim.offline.appendCatchUpTask(180,180,{source:'offline',randomMode:'state'});
 const recovery=sim.offline.getPersistenceSnapshot();
 const budget=W.Simulation.CheckpointStrategy.createBudget(60);
 Object.assign(budget,{directWork:123,committedSegments:5});
 recovery.segmentBudget=budget;
 const envelope=Save.envelope(sim.getState(),false,{offlineRecoveryOverride:recovery});
 assert.equal(envelope.numericModelVersion,2);
 const loaded=Save.prepare(JSON.parse(JSON.stringify(envelope)));
 assert.equal(loaded.offlineRecovery.segmentBudget.directWork,123);
 assert.equal(loaded.offlineRecovery.segmentBudget.committedSegments,5);
 assert.equal(loaded.offlineRecovery.segmentBudget.predictor,null);
 const expectedTasks=recovery.tasks.map(({random,...task})=>({...task,fastForward:null}));
 assert.deepEqual(plain(loaded.offlineRecovery.tasks),plain(expectedTasks));
}
// Schema 70 used a different settlement rule. Loading preserves the original
// save and committed resources while discarding its obsolete recovery queue.
{
 const source=structuredClone(require('./fixtures/martial-player-20261003.json'));
 assert(source.offlineRecovery.tasks.length>0);
 const origin={layer:0,value:0};
 source.offlineRecovery.segmentBudget.predictor={
  version:1,mapSignature:'obsolete-black-hole-rules',model:null,observations:[],position:0,
  blockSize:1,confidence:0,trustRegionOrigin:Object.fromEntries(W.Simulation.ResourceGroups.keys.map(key=>[key,origin])),
  largestAccepted:0
 };
 const before=JSON.stringify(source);
 const loaded=Save.prepare(source);
 assert.equal(loaded.legacyBacklogDiscarded.schemaVersion,70);
 assert.equal(loaded.legacyBacklogDiscarded.policy,'discard-on-legacy-load');
 assert.equal(loaded.offlineRecovery,null);
 assert.equal(loaded.state.core.runtime.timeLedger.pendingContinuousTime.length,0);
 assert(B.eq(loaded.state.joules,source.data.core.resources.joules));
 assert.equal(loaded.state.core.runtime.randomState,source.data.core.runtime.randomState);
 assert.equal(JSON.stringify(source),before);
}
console.log('PASS infinity expansion: black-hole ranges, purchases/refunds, retention groups, early TREE, D6 formulas and batches, current and legacy recovery');
