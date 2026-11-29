'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),vm=require('vm');
const {setup75}=require('./amount-fixture.cjs'),{readFixture}=require('./helpers/current-fixtures.cjs');
const epoch=1794457000000;
function make(kind='fresh',restored){const {W,context}=setup75({targetSchema:76}),timers=new Map();let id=0,now=epoch;context.performance={now:()=>0};context.__logicalNow=()=>now;vm.runInContext("Date.now=()=>__logicalNow();",context);context.setTimeout=fn=>{timers.set(++id,fn);return id;};context.clearTimeout=id=>timers.delete(id);for(const name of ['loop','session-actions','session-engine'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../js/simulation/'+name+'.js'),'utf8'),context);let state;if(kind==='fresh')state=W.Core.State.fresh();else{const p=W.Core.Save.prepareWork(readFixture(kind));p.runSync();state=p.result().state;}state.lastUpdateAt=epoch;Object.assign(state.core.runtime.timeLedger,{boundaryAt:epoch,registeredUntil:epoch,awaySince:null,pendingContinuousTime:[],pendingDiscard:null});const P=W.Simulation.WorkerProtocol;const initial=restored?P.decode(restored):{snapshot:{domain:state},now:epoch,tick:0,rates:{}};const e=W.Simulation.SessionEngine.create(initial,{now:()=>now,setNow:t=>now=t,changed(){},completed(){},yield:()=>Promise.resolve()});return {e,P,pump(){let n=0;while(timers.size){assert(++n<1000);const [id,fn]=timers.entries().next().value;timers.delete(id);fn();}}};}
test('changing development speed preserves the old prefix and resets only on a new page',()=>{
 const {e,P}=make();
 e.command({type:'devSpeed',value:5,at:epoch+10},1);
 e.command({type:'save',at:epoch+20},2);
 const saved=e.checkpoint();
 assert.deepEqual(Array.from(saved.loop.onlineIntervals,p=>[p.clock,p.speed]),[[.01,1],[.01,5]]);
 const resumed=make('fresh',P.encode(saved)).e;
 assert.equal(resumed.checkpoint().devSpeed,5);
 assert.throws(()=>resumed.command({type:'devSpeed',value:4,at:epoch+20},3));
 resumed.command({type:'return',at:epoch+20,newPage:true},4);
 assert.equal(resumed.checkpoint().devSpeed,1);
 assert.deepEqual(Array.from(resumed.checkpoint().loop.onlineIntervals,p=>p.speed),[1,5]);
});

for(const kind of ['fresh','exploration-compaction'])test(kind+' registration checkpoint aligns pending queues without writing live candidate input',()=>{const r=make(kind),e=r.e;e.command({type:'clock',at:epoch+100},1);const live=e.getState(),ledger=live.core.runtime.timeLedger,before=r.P.encode(live),pending=ledger.pendingContinuousTime;const c=e.checkpoint();assert(c.reservation);assert.equal(c.loop.onlineIntervals[0].clock,.1);assert.equal(r.P.encode(c.snapshot.domain.core.runtime.timeLedger.pendingContinuousTime),r.P.encode(c.loop.onlineIntervals));assert.equal(r.P.encode(live),before);assert.equal(e.getState(),live);assert.equal(ledger.pendingContinuousTime,pending);c.snapshot.domain.core.runtime.timeLedger.pendingContinuousTime[0].clock=99;assert.equal(e.checkpoint().loop.onlineIntervals[0].clock,.1);assert.equal(e.checkpoint().snapshot.domain.core.runtime.timeLedger.pendingContinuousTime[0].clock,.1);});
test('legacy mismatched reservation checkpoint recovers exactly once to the same full snapshot',()=>{const a=make('exploration-compaction');a.e.command({type:'clock',at:epoch+100},1);const old=a.e.checkpoint();old.snapshot.domain.core.runtime.timeLedger.pendingContinuousTime=[];const b=make('fresh',a.P.encode(old));assert.equal(b.P.encode(b.e.checkpoint().snapshot.domain.core.runtime.timeLedger.pendingContinuousTime),b.P.encode(b.e.checkpoint().loop.onlineIntervals));a.pump();b.pump();assert.equal(b.P.encode(b.e.checkpoint().snapshot),a.P.encode(a.e.checkpoint().snapshot));assert.equal(b.e.checkpoint().reservation,null);const done=b.P.encode(b.e.checkpoint().snapshot);b.pump();assert.equal(b.P.encode(b.e.checkpoint().snapshot),done);});

test('pre-infinite-box checkpoint keeps registered time and can settle and export without reimport', () => {
  const baseline=make('exploration-compaction');
  baseline.e.command({type:'clock',at:epoch+100},1);
  const previous=baseline.e.checkpoint(),x=previous.snapshot.domain.cultivation.systems.immortal.xiuzhen;
  delete x.resources.infiniteBoxCoefficient;
  const resumed=make('fresh',baseline.P.encode(previous));
  resumed.pump();
  baseline.pump();
  assert.equal(resumed.P.encode(resumed.e.checkpoint().snapshot),baseline.P.encode(baseline.e.checkpoint().snapshot));
  const result=resumed.e.command({type:'save',at:epoch+100},2);
  assert.equal(result.status,'done');
  const current=resumed.e.checkpoint();
  assert(current.saveText);
  assert.equal(current.loop.onlineIntervals.length,0);
  assert.equal(Object.hasOwn(x.resources,'infiniteBoxCoefficient'),false,'preserves the detached prior checkpoint');
});
