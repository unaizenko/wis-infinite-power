"use strict";
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
process.env.WIS_TEST_PRODUCTION_ASSEMBLY='1';
process.env.AUDIT_GAME_ROOT=path.resolve(__dirname,'..');
const {WIS:W,h}=require('./offline-fixed-20260912-r9/load.cjs'),S=W.Core.State,B=W.Core.BigNum,M=W.Cultivation.Martial;
assert.equal(W.Core.Config.saveKey,'wis-infinite-power-save-v2');assert.equal(W.Core.Config.saveVersion,76);assert.equal(W.Core.Config.testVariant,undefined);assert(M);
for(const row of require('./fixtures/pre-martial-nonmartial.json')){
 const old=structuredClone(row.envelope);
 Object.assign(old.data.core.resources,{joules:'ee40',power:'1e20'});
 const loaded=W.Core.Save.prepare(old).state;
 assert.equal(loaded.cultivation.active,row.prepared.cultivation.active);
 assert(B.eq(loaded.joules,'ee40'));assert(B.eq(loaded.power,'1e20'));assert(B.eq(M.amount(loaded,'qi'),0));
}
const fixture=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/martial-player-20261003.json'),'utf8'));
const migrated=W.Core.Save.prepare(fixture);assert.equal(migrated.state.cultivation.active,'martial');assert(fixture.offlineRecovery.tasks.length>0);
assert.equal(migrated.legacyBacklogDiscarded.policy,'discard-on-legacy-load');
assert.equal(migrated.offlineRecovery,null);
for(const [key,record] of Object.entries(fixture.data.cultivation.systems.martial.resources)){
 for(const field of ['amount','total','spent','peak'])assert(B.eq(M.get(migrated.state).resources[key][field],record[field]),key+'.'+field);
}
const exported=W.Core.Save.envelope(migrated.state,false,{offlineRecoveryOverride:migrated.offlineRecovery});assert.equal(exported.testVariant,undefined);
const reload=W.Core.Save.prepare(exported);assert.deepEqual(S.toSerializable(reload.state),S.toSerializable(migrated.state));
assert.equal(reload.offlineRecovery,null);
assert.throws(()=>W.Core.Save.prepare({...fixture,testVariant:'unknown-lab'}),/测试/);
const m=S.fresh();m.cultivation.active='martial';m.meta.martialQualifications={innerHarmony:true,innate:true};M.get(m).abilities.innerHarmony=1;M.get(m).resources.qi.amount=B.BN(100);
const reset=W.Core.Reset.apply('challenge',m,S.fresh,{overrides:{activeChallenge:'martialIntentQi',cultivationSystem:'武道'}});
assert(B.eq(M.amount(reset,'qi'),0));assert.equal(M.get(reset).abilities.innerHarmony||0,0);assert(reset.meta.martialQualifications.innerHarmony);
console.log('PASS development storage, old official saves, real martial import/reexport, recovery and reset qualifications');

const ever=S.cloneForSimulation(m);ever.meta.achievements.eternalWitness=true;
for(const profile of ['scatter','reincarnation','infinity']){
 const kept=W.Core.Reset.apply(profile,ever,S.fresh);assert(B.eq(M.amount(kept,'qi'),0));assert.equal(M.get(kept).abilities.innerHarmony||0,0);
}
const challenged=W.Core.Reset.apply('challenge',ever,S.fresh,{overrides:{activeChallenge:'martialIntentQi',cultivationSystem:'武道'}});
assert(B.eq(M.amount(challenged,'qi'),0),'eternalWitness does not exempt challenge reset');
assert.equal(M.get(challenged).abilities.innerHarmony||0,0);assert(challenged.meta.martialQualifications.innerHarmony);

const oldQueued=structuredClone(require('./fixtures/pre-martial-nonmartial.json')[0].envelope);
const oldQueue=JSON.parse(JSON.stringify(fixture.offlineRecovery));
const oldBudget=W.Simulation.CheckpointStrategy.createBudget(60);oldBudget.directWork=123;oldBudget.committedSegments=5;
oldBudget.predictor={version:1,mapSignature:'old-schema69-resource-map',model:null,observations:[],position:0,blockSize:1,confidence:0,trustRegionOrigin:Object.fromEntries(W.Simulation.ResourceGroups.keys.filter(k=>!k.startsWith('martial')).map(k=>[k,{layer:0,value:0}])),largestAccepted:0};
oldQueue.segmentBudget=oldBudget;oldQueued.offlineRecovery=oldQueue;
const oldQueuedLoaded=W.Core.Save.prepare(oldQueued);
assert.equal(oldQueuedLoaded.offlineRecovery,null);
assert.equal(oldQueuedLoaded.legacyBacklogDiscarded.schemaVersion,69);
assert.equal(oldQueuedLoaded.legacyBacklogDiscarded.policy,'discard-on-legacy-load');
assert.deepEqual(oldQueuedLoaded.state.core.runtime.timeLedger.pendingContinuousTime,[]);
assert.equal(oldQueued.offlineRecovery.segmentBudget.directWork,123);
assert.equal(oldQueued.offlineRecovery.segmentBudget.committedSegments,5);
assert.equal(oldQueuedLoaded.state.core.runtime.randomState,oldQueued.data.core?.runtime?.randomState??S.fresh().core.runtime.randomState);
console.log('PASS schema69 legacy debt policy preserves the input and RNG');
