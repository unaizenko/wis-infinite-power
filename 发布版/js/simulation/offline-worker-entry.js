(function startOfflineWorker(WIS) {
  'use strict';
  const P=WIS.Simulation.WorkerProtocol;
  // The client terminates this dedicated reader when its session owner changes.
  // Imports and actual offline settlement never use these mirror proofs.
  const mirrorWriter=Object.freeze({});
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
    checkpoint.saveText=WIS.Core.Save.storageText(WIS.Core.Save.checkedText(WIS.Core.Save.envelope(state,false,{offlineRecoveryOverride:recovery})));
    const payload=P.encode(checkpoint);
    await new Promise(resolve=>{ack={resolve,startedAt:clockNow()};post('checkpoint',{sequence:stamp.sequence+1,payload});});
  }
  setInterval(()=>{if(running)post('heartbeat',{calculation:engine?.offline.getCalculationProgress?.()||null});},250);
  self.onmessage=event=>{
    const message=event.data;
    // A large cold mirror goes through the same private migration, ledger
    // proofs and archive organization as a sliced read on the host.
    if(message?.type==='prepare-mirror'&&!running&&!engine){
      self.postMessage(P.prepareMirror(message));
      return;
    }
    // Dedicated read-only instance. No simulation, slot access or ACK authority.
    if(message?.type==='confirmed-mirror'&&!running&&!engine){
      let phase='decode';
      try{
        if(message.build!==WIS.Core.Build.buildId)throw Error('Worker build mismatch');
        const wire=typeof message.wire==='string'?message.wire:JSON.stringify(message.wire);
        const checkpoint=P.decodeFileCheckpoint(wire),state=checkpoint.snapshot.domain;
        state.lastUpdateAt=checkpoint.now;
        phase='envelope';
        const file=WIS.Core.Save.envelope(state,false,{
          offlineRecoveryOverride:checkpoint.recovery,pendingTrainingCombo:checkpoint.pendingTrainingCombo,
          trainingComboPrefix:checkpoint.trainingComboPrefix
        },mirrorWriter);
        if(checkpoint.loop?.lastOnlineFailure)file.lastOnlineFailure=checkpoint.loop.lastOnlineFailure;
        phase='readback';
        const text=WIS.Core.Save.checkedText(file,undefined,mirrorWriter,{periodic:true,storage:true});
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
