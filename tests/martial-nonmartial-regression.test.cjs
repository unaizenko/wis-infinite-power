"use strict";
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
process.env.AUDIT_GAME_ROOT=path.resolve(__dirname,'..');
process.env.FIXED_RESULTS ||= path.join(require('node:os').tmpdir(),'wis-martial-compatibility');
const {WIS:W,h}=require('./offline-fixed-20260912-r9/load.cjs'),S=W.Core.State,R=W.Core.Runtime;
const rows=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/pre-martial-nonmartial.json'),'utf8'));
function drain(work){let r;do{r=work.advance(Infinity)}while(!r.done);return r.token;}
function run(initial,offline){const sim=h.createSimulation(initial,{treasures:true});for(let i=0;i<20;i++){
 const token=drain(offline?sim.step.prepareFixedWork(.1,{clockRatio:1}):sim.step.prepareOnlineWork(.1,{source:'online',clockRatio:1}));
 sim.step.advanceGameStep(.1,true,{[offline?'preparedFixedSegment':'preparedOnlineSegment']:token,timeSegment:{source:offline?'offline':'online',clockRatio:1}});
}return S.toSerializable(R.getState());}
function oldFields(v){v=JSON.parse(JSON.stringify(v));
 assert.deepEqual(v.cultivation.systems.martial,JSON.parse(JSON.stringify(W.Cultivation.Martial.fresh())));
 assert.deepEqual(v.meta.martialQualifications,{});delete v.cultivation.systems.martial;delete v.meta.martialQualifications;
 for(const key of ['martialQi','martialBody','martialHeart','martialSoul']){const last=v.core.runtime.lastSettlement;
 if(last){assert.equal(last.gains[key],'0');assert.equal(last.mainChanged[key],false);delete last.gains[key];delete last.mainChanged[key];}}
 for(const k of Object.keys(v.meta.challenges.challengeCompletions))if(k.startsWith('martial')){assert.equal(v.meta.challenges.challengeCompletions[k],0);delete v.meta.challenges.challengeCompletions[k];}return v;
}
async function currentContract(){
 const {W,context}=require('./amount-fixture.cjs').setup75({targetSchema:76});
 require('node:vm').runInContext('Date.now=()=>1800000000000',context);
 const state=W.Core.State, wire=s=>JSON.parse(JSON.stringify(state.toSerializable(s)));
 async function settle(s,mode){
   const sim=W.Simulation.OfflineHeadless.create({domain:s},{checkpoint(){},yield:()=>Promise.resolve()});
   if(mode==='offline'){
     sim.offline.appendCatchUpTask(2,2,{source:'offline',randomMode:'state'});
     await sim.offline.simulateOfflineProgress(0,0);
     assert.equal(sim.offline.getCatchUpStatus().pendingGameSeconds,0);
     assert.equal(sim.offline.getCatchUpStatus().segmentBudget.lastExecutorKind,'frozen-offline');
   }else for(let i=0;i<20;i++){
     const segment={source:'online',clockRatio:1},job=sim.step.prepareOnlineWork(.1,segment);
     sim.step.advanceGameStep(.1,true,{preparedOnlineSegment:drain(job),timeSegment:segment});
   }
   const result=sim.getState();
   assert.notDeepEqual(wire(result),wire(s));
   assert.deepEqual(wire(result).cultivation.systems.martial,wire(s).cultivation.systems.martial);
   for(const key of W.Cultivation.Martial.resourceKeys)assert(W.Core.BigNum.eq(W.Cultivation.Martial.amount(result,key),0));
   return wire(result);
 }
 // Compare the original pre-martial import with its independently recorded full
 // prepared state, migrating both through today's schema at the same load time.
 for(const row of rows){
   const imported=W.Core.Save.prepare(row.envelope).state;
   const canonical=W.Core.Save.prepare({schemaVersion:69,data:row.prepared}).state;
   assert.deepEqual(wire(imported),wire(canonical),row.kind+' migrated state');
   for(const mode of ['online','offline'])assert.deepEqual(await settle(imported,mode),await settle(canonical,mode),row.kind+' '+mode);
 }
 console.log('PASS legacy ordinary/immortal imports and full current online/frozen outcomes');
}
if(W.Core.Config.saveVersion>=76){
 currentContract().catch(error=>{console.error(error);process.exitCode=1;});
}else{
// Expected outputs were captured from the exact pre-merge development code,
// not recalculated with the new implementation or the older lab fork.
for(const row of rows){assert.deepEqual(oldFields(S.toSerializable(W.Core.Save.prepare(row.envelope).state)),row.prepared,row.kind+' old save');
 for(const mode of ['online','offline'])assert.deepEqual(oldFields(run(row.initial,mode==='offline')),row[mode],row.kind+' '+mode);}
console.log('PASS exact pre-merge/post-merge ordinary and immortal saves, online/offline full state incl RNG and clocks; only verified martial defaults added');
}
