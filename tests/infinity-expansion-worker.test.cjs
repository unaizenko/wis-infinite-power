'use strict';
// Exercises actual production formulas in an isolated worker_threads host.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{Worker}=require('node:worker_threads');
const root=process.env.WIS_GAME_ROOT||path.resolve(__dirname,'..');
const {W,setRank}=require('./helpers/challenge-runtime.cjs');

assert.ok(W.Simulation.OfflineHeadless,'Production headless adapter must exist');
assert.ok(fs.existsSync(path.join(root,'js/simulation/offline-worker-bundle.js')),'Self-contained worker bundle required');
vm.runInNewContext(fs.readFileSync(path.join(root,'js/simulation/offline-worker-bundle.js'),'utf8'),{window:{WIS:W}});
const P=W.Simulation.WorkerProtocol;
async function compare(state,duration,label){
  const sim=W.Simulation.OfflineHeadless.create({domain:state},{checkpoint(){},yield:()=>Promise.resolve()});
  sim.offline.appendCatchUpTask(duration,duration,{source:'offline',randomMode:'state'});
  const initial={snapshot:sim.snapshot(),recovery:sim.offline.getPersistenceSnapshot()};
  await sim.offline.simulateOfflineProgress(0,0);
  const expected=sim.snapshot();
  const bridge=`const {parentPort,workerData}=require('node:worker_threads'),vm=require('node:vm'); const s={console,performance,setTimeout,clearTimeout,setInterval,clearInterval,postMessage:m=>parentPort.postMessage(m)};s.self=s;vm.createContext(s);vm.runInContext(workerData,s);parentPort.on('message',data=>s.onmessage({data}));`;
  const worker=new Worker(bridge,{eval:true,workerData:W.Simulation.OfflineWorkerBundle.source});
  let latest=null,count=0,sequence=0;
  try{await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('worker did not finish')),20000);
    worker.on('error',reject);worker.on('message',m=>{
      if(m.type==='error'){clearTimeout(timer);reject(Error(m.message));}
      if(m.type==='checkpoint'){
        assert.equal(m.sequence,++sequence);assert.equal(m.baseStateVersion,sequence-1);
        latest=P.decode(m.payload);assert.ok(latest.saveText);count++;
        worker.postMessage({type:'ack',jobId:'engine-test',generation:1,sequence,baseStateVersion:sequence});
      }
      if(m.type==='done'){clearTimeout(timer);resolve();}
    });
    worker.postMessage({type:'start',protocol:1,jobId:'engine-test',generation:1,sequence:0,baseStateVersion:0,build:W.Simulation.OfflineWorkerBundle.build,payload:P.encode(initial)});
  });}finally{await worker.terminate();}
  assert.equal(latest.recovery,null);assert.equal(latest.status.phase,'completed');
  // Host wall-clock checkpoint metadata differs; gameplay state must be exact.
  function game(snapshot){const d=W.Core.State.toSerializable(snapshot.domain);delete d.core.runtime.lastUpdateAt;delete d.core.runtime.timeLedger.boundaryAt;return JSON.parse(JSON.stringify(d));}
  assert.deepEqual(game(latest.snapshot),game(expected));
  assert.equal(W.Core.Save.prepare(JSON.parse(latest.saveText)).offlineRecovery,null);
  assert.ok(count>=1);console.log('PASS Worker/local full gameplay state, RNG, totals, debt and save replay: '+label);
}
(async()=>{
 const S=W.Core.State,B=W.Core.BigNum,N=W.Meta.BigNumbers,I=W.Meta.Infinity,A=W.Meta.Achievements;
 for(const [challenge,g] of [[null,1],[null,58],['qiRefiningHundredThousandYears',72],['trueGraham',65]]){
  const s=S.fresh();s.activeChallenge=challenge;
  if(challenge==='qiRefiningHundredThousandYears'){s.cultivation.active='immortal';s.qiRefiningUnlocked=true;s.currentQiLayer=1;}
  Object.assign(I.get(s),{points:B.BN(100),upgradesUnlocked:true,unlocked:true});for(const id of ['D1-1','D1-2','D2-1','D2-2','D3','D4','D5','D6'])assert(I.purchase(s,id));s.challengeCompletions.blackHole=1;
  A.record(s,'trueGraham');
  // TREE4 is still constructing in this scenario. Keep its explicit phase
  // and derive the precision basis from that starting rank.
  if(g===58)N.get(s).tree.rank=4;
  setRank(s,{g});
  N.get(s).superProgress=B.sub(I.gRequirement(s,g),.00001);
  s.immortalAbilityAutomationEnabled=s.immortalRealmAutomationEnabled=s.scaleUpgradeAutomationEnabled=s.scaleActionAutomationEnabled=false;
  await compare(s,2,String(challenge)+' G'+g);
  assert.equal(N.get(W.Core.Runtime.getState()).gIndex,g+1);
  assert(B.gt(N.get(W.Core.Runtime.getState()).tree.construction,0),'early TREE earns resources in production settlement');
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
