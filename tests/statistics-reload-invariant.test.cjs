'use strict';const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),{setup75}=require('./amount-fixture.cjs');
test('runtime statistics establish the same total/peak invariant as reload without altering resource balances',()=>{const {W}=setup75(),S=W.Core.State,A=W.Core.Amount,s=W.Core.Save.prepare(JSON.parse(JSON.stringify(W.Core.Save.envelope(S.fresh(),false,{offlineRecoveryOverride:null})))).state;W.Core.Resources.replaceExact('core.joules',A.fromParts(100,['-1e-20']),s);for(const p of ['lifetime','currentRebirth']){S.setStatistic(s,p+'HighestJ',A.fromParts(100,['-1e-20']));S.setStatistic(s,p+'TotalJ',A.fromParts(100,['-2e-20']));}const resource=JSON.stringify(s.core.resources);S.updateLifetimeStatistics(s,0);for(const p of ['lifetime','currentRebirth'])assert(A.compare(S.readStatistic(s,p+'TotalJ'),S.readStatistic(s,p+'HighestJ'))>=0);assert.equal(JSON.stringify(s.core.resources),resource);const raw=JSON.parse(JSON.stringify(S.toSerializable(s))),loaded=W.Core.Save.prepare(JSON.parse(JSON.stringify(W.Core.Save.envelope(s,false,{offlineRecoveryOverride:null})))).state;assert.deepEqual(JSON.parse(JSON.stringify(S.toSerializable(loaded))),raw);});
test('archived Worker reload preserves all existing fields and installs the later schema defaults',()=>{
 const {W}=setup75({targetSchema:76}),S=W.Core.State,save=W.Core.Save;
 const archive=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../../WIS-项目资源/backlog-blockers-fix-20261107/WORKER-RECOVERY-DIAG.json'),'utf8'));
 const s=S.cloneForSimulation(archive.live),beforeResources=JSON.stringify(s.core.resources);
 const plain=x=>JSON.parse(JSON.stringify(x));
 const reload=state=>save.prepare(plain(save.envelope(state,false,{offlineRecoveryOverride:null}))).state;
 S.updateLifetimeStatistics(s,s.lifetimeHighestCultivationRealmLevel);
 assert.equal(JSON.stringify(s.core.resources),beforeResources);
 const expected=plain(S.toSerializable(s));
 // These fields were introduced after the archived checkpoint. All archived
 // values must still match exactly, including statistics and resource tails.
 const defaults=plain(S.toSerializable(reload(S.fresh())));
 for(const key of ['discardedClock','discardedGame','lastDiscard','pendingDiscard']){
  assert(!Object.hasOwn(expected.core.runtime.timeLedger,key));
  expected.core.runtime.timeLedger[key]=defaults.core.runtime.timeLedger[key];
 }
 const resources=expected.cultivation.systems.immortal.xiuzhen.resources;
 assert(!Object.hasOwn(resources,'infiniteBoxCoefficient'));
 resources.infiniteBoxCoefficient=defaults.cultivation.systems.immortal.xiuzhen.resources.infiniteBoxCoefficient;
 assert(!Object.hasOwn(expected.meta.challenges,'discardedElapsedSeconds'));
 assert(!Object.hasOwn(expected.meta.infinity,'discardedRunElapsed'));
 expected.meta.challenges.discardedElapsedSeconds=0;
 expected.meta.infinity.discardedRunElapsed=0;
 const loaded=reload(s);
 assert.deepEqual(plain(S.toSerializable(loaded)),expected);
 assert.deepEqual(plain(S.toSerializable(reload(loaded))),expected);
});
test('statistics reconciliation does not raise totalPower to a historical highestPower',()=>{const {W}=setup75(),S=W.Core.State,s=W.Core.Save.prepare(JSON.parse(JSON.stringify(W.Core.Save.envelope(S.fresh(),false,{offlineRecoveryOverride:null})))).state;S.setStatistic(s,'highestPower',100);S.setStatistic(s,'totalPower',10);S.updateLifetimeStatistics(s,0);assert.equal(W.Core.Amount.compare(S.readStatistic(s,'totalPower'),10),0);});
test('compacted statistic peaks remain sparse and match reload; late candidate failure leaves the parent untouched',()=>{const {W}=setup75(),S=W.Core.State,A=W.Core.Amount,s=W.Core.Save.prepare(JSON.parse(JSON.stringify(W.Core.Save.envelope(S.fresh(),false,{offlineRecoveryOverride:null})))).state,tail=Array.from({length:30},(_,i)=>'1e-'+(60+i*17));W.Core.Resources.replaceExact('core.joules',A.fromParts(100,tail),s);S.updateLifetimeStatistics(s,0);const plain=x=>JSON.parse(JSON.stringify(x)),again=W.Core.Save.prepare(plain(W.Core.Save.envelope(s,false,{offlineRecoveryOverride:null}))).state;assert.deepEqual(plain(S.toSerializable(again)),plain(S.toSerializable(s)));for(const t of Object.values(s.meta.statistics.amountTails))assert(t.length>0&&t.length<=24);const before=plain(S.toSerializable(s)),draft=S.createDraft(s);W.Core.Resources.replaceExact('core.joules',200,draft.state);let calls=0;W.Core.Amount={...A,compare(...args){if(++calls===9)throw Object.assign(Error('late statistics comparison'),{code:'test-statistics-late'});return A.compare(...args);}};assert.throws(()=>S.updateLifetimeStatistics(draft.state,0),e=>e.code==='test-statistics-late');assert.deepEqual(plain(S.toSerializable(s)),before);W.Core.Amount=A;});
