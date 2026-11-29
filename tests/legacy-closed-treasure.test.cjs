'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {W}=require('./helpers/challenge-runtime.cjs');
const {BigNum:B,ClosedFormBatch:C,Save,State:S}=W.Core;
const reload=s=>Save.prepare(JSON.parse(JSON.stringify(Save.envelope(s,false,{offlineRecoveryOverride:null})))).state;

// These record coordinates were produced by release-0.2.3.4-20261120.
test('legacy emperor imprint reloads with its original debt and cannot fund another imprint',()=>{
 const key='emperorImprint',s=S.fresh(),T=W.Meta.ClosedTreasures;
 s.cultivation.active='martial';W.Meta.Achievements.record(s,'martialFourPoles');T.ensure(s);
 const record=C.create({...s.meta.treasureBatch[key],funding:'1e18',acc:'-8182.787780697232'});
 s.meta.treasures[key]=B.ONE;s.meta.treasureBatch[key]=record;
 const loaded=reload(reload(s));
 assert(B.eq(loaded.meta.treasures[key],1));assert(B.eq(loaded.meta.treasureBatch[key].acc,record.acc));
 const curve=T.model(loaded,key,B.ZERO,B.ONE,record.context);
 const exactHead=C.create({...record,funding:curve.cost(B.BN(2))});
 assert(C.solve(exactHead,curve,{previous:1}).count.eq(1));
 s.meta.treasures[key]=B.BN(2);
 assert.throws(()=>reload(s),/unpaid inventory/);
});

test('legacy capped natural treasure carries debt across ascension, online settlement and reload',()=>{
 const s=S.fresh(),N=W.Cultivation.ExplorationProgress;
 s.cultivation.active='immortal';Object.assign(s,{qiRefiningUnlocked:true,foundationUnlocked:true,goldenCoreUnlocked:true,advancedRealmLevel:2,spiritWorldAscensionUnlocked:true});
 const debt='-2.2737367658572913e-21';
 N.ensure(s);s.naturalTreasureLevel=B.BN(10);
 s.explorationRewards.naturalBatch=C.create({context:{region:0,award:1},funding:'1360.8969380180463',acc:debt});
 s.explorationRewards.natural=W.Cultivation.ClosedNatural.point(B.BN(10),B.ZERO);
 const state=reload(s);assert(state.goldenCoreUnlocked);
 const sim=W.Simulation.OfflineHeadless.create({domain:state},{checkpoint(){},yield:()=>Promise.resolve()});
 sim.step.advanceGame(.1);
 const loaded=reload(sim.getState()),record=C.read(loaded.explorationRewards.naturalBatch);
 assert.equal(record.context.region,1);assert(record.n0.eq(10));assert(record.funding.eq(0));assert(record.acc.eq(debt));
 assert(N.natural(loaded,2000).eq(0));assert(N.natural(loaded,B.BN(debt).abs()).eq(1));
 assert(reload(loaded).naturalTreasureLevel.eq(11));
});
