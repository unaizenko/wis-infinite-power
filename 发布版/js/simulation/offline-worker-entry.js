(function startOfflineWorker(WIS) {
  'use strict';
  const P=WIS.Simulation.WorkerProtocol;
  let running=false,stamp=null,engine=null,dirty=false,ack=null,lastStatus=null,retryCount=0,startingDebt=0;
  const post=(type,extra={})=>self.postMessage({type,...stamp,...extra});
  const hostYield=()=>new Promise(resolve=>setTimeout(resolve,0));
  const clockNow=()=>self.performance?.now()??Date.now();
  let ackBlockedMs=0;
  const onlineWatchdogNow=()=>(ack?ack.startedAt:clockNow())-ackBlockedMs;
  async function flush() {
    if(!dirty)return;
    dirty=false;
    const snapshot=engine.snapshot(),recovery=engine.offline.getPersistenceSnapshot();
    const state=WIS.Core.State.cloneForSimulation(snapshot.domain);state.lastUpdateAt=Date.now();
    const status=engine.offline.getCatchUpStatus();lastStatus=status;
    const checkpoint={protocol:1,snapshot,recovery,status,rates:{...WIS.tmp.rates},tick:WIS.tmp.tick,
      confirmed:WIS.Simulation.FixedSegment.confirmed(),onlineConfirmed:engine.step.onlineMetrics()};
    if(status.pendingGameSeconds<startingDebt-1e-10)retryCount=0;
    if(recovery)recovery.workerRecovery={version:1,retries:retryCount,sequence:stamp.sequence+1};
    checkpoint.saveText=WIS.Core.Save.checkedText(WIS.Core.Save.envelope(state,false,{offlineRecoveryOverride:recovery}));
    const payload=P.encode(checkpoint);
    await new Promise(resolve=>{ack={resolve,startedAt:clockNow()};post('checkpoint',{sequence:stamp.sequence+1,payload});});
  }
  setInterval(()=>{if(running)post('heartbeat',{calculation:engine?.offline.getCalculationProgress?.()||null});},250);
  self.onmessage=event=>{
    const message=event.data;
    // A large cold mirror goes through the same private migration, ledger
    // proofs and archive organization as a sliced read on the host.
    if(message?.type==='prepare-mirror'&&!running&&!engine){
      const {build,id,protocol}=message;
      try{
        if(build!==WIS.Core.Build.buildId||protocol!==P.version||typeof message.text!=='string')throw Error('Invalid mirror request');
        const input=JSON.parse(message.text);
        // Legacy backlog disposal owns a host load timestamp. Keep that path local.
        if(!Number.isInteger(input.schemaVersion)||input.schemaVersion<76)throw Error('Legacy mirror');
        const task=WIS.Core.Save.prepareWork(input);
        task.runSync();
        const {state,data,...flags}=task.result();
        const plain=WIS.Core.State.toSerializable(state),domain=P.encode(plain);
        // Decline any wire shape that cannot be restored losslessly. The
        // expanded input data is not needed by bootstrap and stays here.
        if(JSON.stringify(P.decodeMirror(domain))!==JSON.stringify(plain))throw Error('Unsupported mirror shape');
        self.postMessage({type:'mirror-ready',protocol,build,id,domain,flags});
      }catch{self.postMessage({type:'mirror-fallback',protocol,build,id});}
      return;
    }
    // Dedicated read-only instance. No simulation, slot access or ACK authority.
    if(message?.type==='confirmed-mirror'&&!running&&!engine){
      let phase='decode';
      try{
        if(message.build!==WIS.Core.Build.buildId)throw Error('Worker build mismatch');
        const checkpoint=P.decodeFileCheckpoint(message.wire),state=checkpoint.snapshot.domain;
        state.lastUpdateAt=checkpoint.now;
        phase='envelope';
        const file=WIS.Core.Save.envelope(state,false,{
          offlineRecoveryOverride:checkpoint.recovery,pendingTrainingCombo:checkpoint.pendingTrainingCombo,
          trainingComboPrefix:checkpoint.trainingComboPrefix
        });
        if(checkpoint.loop?.lastOnlineFailure)file.lastOnlineFailure=checkpoint.loop.lastOnlineFailure;
        phase='readback';
        const text=WIS.Core.Save.checkedText(file);
        self.postMessage({id:message.id,text});
      }catch(error){
        self.postMessage({id:message.id,phase,code:WIS.Core.Save.diagnosticCode(error),message:String(error.message||error).slice(0,500)});
      }
      return;
    }
    if(message?.type==='ack') {
      if(stamp&&message.jobId===stamp.jobId&&message.generation===stamp.generation&&
        message.sequence===stamp.sequence+1&&message.baseStateVersion===stamp.baseStateVersion+1&&ack){
        stamp.sequence++;stamp.baseStateVersion++;
        ackBlockedMs+=clockNow()-ack.startedAt;
        const {resolve}=ack;ack=null;resolve();
      }
      return;
    }
    if(message?.type!=='start'||running)return;
    stamp={jobId:message.jobId,generation:message.generation,sequence:message.sequence,baseStateVersion:message.baseStateVersion};
    void(async()=>{
      if(message.protocol!==1||message.build!==WIS.Core.Build.buildId)throw Error('离线线程版本不匹配');
      const initial=P.decode(message.payload);
      engine=WIS.Simulation.OfflineHeadless.create(initial.snapshot,{onlineWatchdogNow,checkpoint(){dirty=true;},async yield(){await flush();await hostYield();}});
      if(initial.confirmed)WIS.Simulation.FixedSegment.restoreConfirmed(initial.confirmed);
      if(initial.onlineConfirmed)engine.step.restoreOnlineMetrics(initial.onlineConfirmed);
      if(initial.tick!=null)WIS.tmp.tick=initial.tick;
      const recovery=initial.recovery;
      if(!recovery)throw Error('离线线程缺少剩余时间');
      retryCount=message.retries||0;startingDebt=recovery.tasks.reduce((sum,t)=>sum+t.gameSeconds,0);
      if(!engine.offline.restorePersistenceSnapshot({...recovery,paused:false,pauseReason:null,awaitingStart:false,awaySuspended:false},0,{checkpoint:false}))throw Error('离线线程恢复失败');
      running=true;post('heartbeat');
      await engine.offline.simulateOfflineProgress(0,0);
      dirty=true;await flush();
      running=false;post('done',{report:lastStatus?.report||''});
    })().catch(error=>{running=false;post('error',{message:String(error.message||error),code:error.code||null});});
  };
}(self.WIS));
