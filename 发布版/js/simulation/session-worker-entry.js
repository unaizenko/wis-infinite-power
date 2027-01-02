// Production session transport. A published proposal blocks every task until its durable ACK.
(function(W){
 'use strict';
 const P=W.Simulation.WorkerProtocol,protocol='wis-session-v2',build=W.Core.Build.buildId,nativeTimer=self.setTimeout.bind(self),nativeClear=self.clearTimeout.bind(self);
 let oldRewardsThrough=0,replayingRewards=false;
 let oldMahayanaThrough=0,replayingMahayana=false;
 let engine=null,stamp=null,revision=0,receipts={},high=0,proposal=null,running=false,dirty=false,now=0,dead=false;
 let saveRef=null,lastSaveText=null,incremental=false,compactPaths=false,acknowledged=null,proposalValue=null;const queue=[],timers=new Map();let timerId=0;const holds={};
 // Private task source: keep both task boundaries and the original ACK gate.
 // Do not expose MessageChannel to the engine: its timers still enter queue.
const dispatchTask=(()=>{
  let channel=null;
  const callbacks=[];
  try{
    if(typeof self.MessageChannel==='function'){
      channel=new self.MessageChannel();
      channel.port1.onmessage=()=>{const fn=callbacks.shift();if(fn)fn();};
    }
  }catch(_){channel=null;}
  return fn=>{
    if(!channel)return nativeTimer(fn,0);
    callbacks.push(fn);
    try{channel.port2.postMessage(0);}
    catch(_){
      // Transfer the pending FIFO once. An already posted message will
      // see an empty queue. All timers still enter the same ACK gate.
      channel=null;
      for(const pending of callbacks.splice(0))nativeTimer(pending,0);
    }
  };
})();
 let checkedMirror=false;
 const emit=m=>self.postMessage({protocol,build,...stamp,...m});
 // An admitted heartbeat already lives in the durable journal. If ACKs are
 // slow, finish adjacent private online slices before proposing one checkpoint.
 // Never cross a player or lifecycle input or execute anything while a proposal awaits ACK.
 const monotonic=()=>self.performance?.now()||0;
 let proposedAt=0,lastAckMs=0,ackBlockedMs=0,forceCheckpoint=false;
 let lastBuildMs=0,buildMs=0;
 // On-demand diagnostics stay outside both the checkpoint and the journal.
 W.Simulation.sessionTiming=()=>({revision,pendingRevision:proposal?.revision??null,
  queued:queue.length,lastAckMs,ackBlockedMs,lastBuildMs,buildMs,save:engine?.lastSaveTiming?.()??null});
 // A published proposal prohibits all engine work. Measure candidate silence
 // on the time the session could run, across any number of durable ACK gates.
 const onlineWatchdogNow=()=>(proposal?proposedAt:monotonic())-ackBlockedMs;
 // One disposable read of the acknowledged revision. This never enters the
 // command queue, arms a clock, extends a checkpoint or posts a receipt.
 let balance=null;
 function finishBalance(job,payload=null,notify=true){
  if(!job||balance!==job)return;
  balance=null;
  try{job.work?.cancel();}catch{}
  if(notify)emit({type:'balance-result',id:job.id,revision:job.revision,payload});
 }
 function idleForBalance(m){
  return !dead&&engine&&!running&&!proposal&&!queue.length&&revision===m.revision&&
    !engine.hasOnlineReservation?.()&&!engine.pending?.();
 }
 function startBalance(m){
  if(!Number.isSafeInteger(m.id)||m.id<=0||!Array.isArray(m.times)||!m.times.length||
     m.times.length>4||typeof m.boosted!=='boolean'||!idleForBalance(m)){
   emit({type:'balance-result',id:m.id,revision:m.revision,payload:null});return;
  }
  finishBalance(balance);
  const job=balance={id:m.id,revision:m.revision,work:null};
  const current=()=>balance===job&&idleForBalance(job);
  const expires=monotonic()+350;
  function advance(){
   if(balance!==job)return;
   try{
    if(!current()||monotonic()>=expires)return finishBalance(job);
    if(!job.work)job.work=engine.createBalancePreview({times:m.times,boosted:m.boosted},current);
    if(!job.work)return finishBalance(job);
    const next=job.work.advance({deadline:monotonic()+4,maximumOperations:512});
    if(next.done)return finishBalance(job,P.encode(job.work.result()));
    dispatchTask(advance);
   }catch{finishBalance(job);}
  }
  dispatchTask(advance);
 }
 // Read only a snapshot already sent to storage. The page supplies no
 // economic data. A later heartbeat may interrupt the work at any slice.
 // Reply for the original snapshot only, and never change the engine owner.
 const quotes=[];
 const quoteKinds=new Set(['source-preview','breathing-preview','martial-preview']);
 let quoteScheduled=false,firstTrainingRead=true,cleanRestore=false,returnHigh=-1;
 let firstReadDeadline=0,clockReplayEnd=-1;
 function endQuote(job,payload=null,notify=true){
  const i=quotes.indexOf(job);
  if(i>=0)quotes.splice(i,1);
  try{job.work?.cancel();}catch{}
  if(notify)emit({type:'quote-result',id:job.id,revision:job.revision,payload});
 }
 function scheduleQuote(){
  if(quoteScheduled||!quotes.length||dead||proposal||running||queue.length)return;
  quoteScheduled=true;
  // Bound one training read on a fresh ACK or a confirmed new-page return.
  // Never prioritize a stale revision or any replayed command.
  const next=quotes[0];
  const firstFrame=revision===1&&high===0;
  const restored=high===returnHigh&&monotonic()<firstReadDeadline;
  if(firstTrainingRead&&(firstFrame||restored)&&next.kind==='source-preview'&&
     next.payload.includes('"training"')&&typeof self.queueMicrotask==='function'){
   firstTrainingRead=false;
   next.until=monotonic()+(W.Core.smallNumericCaches?225:175);
   next.turns=48;
  }
  const advance=()=>{
   quoteScheduled=false;
   if(dead||proposal||running||queue.length||!quotes.length)return;
   const job=quotes[0];
   try{
    if(!job.work){
     // Match MathWorker's wire conversion and legacy field restoration.
     // Creating another engine here would rebind the live runtime.
     const domain=P.decodeValue(job.domain);
     job.domain=null;
     if(domain.core.preferences)delete domain.core.preferences.rollbackSourceJson;
     const snapshot=W.Simulation.OfflineHeadless.restoreCheckpointDomain(domain);
     job.work=W.Simulation.PureMathWork.create(job.kind,snapshot,P.decode(job.payload),{isolated:true});
    }
    const step=job.work.advance({deadline:monotonic()+5,maximumOperations:768,minimumOperations:job.kind==='breathing-preview'?1:64});
    if(step.done)endQuote(job,P.encode(job.work.result()));
    else if(quotes.length>1)quotes.push(quotes.shift());
   }catch{endQuote(job);}
   scheduleQuote();
  };
  if(next.turns>0&&revision===next.revision&&(firstFrame||restored)&&monotonic()<next.until){
   next.turns--;
   self.queueMicrotask(advance);
  }else dispatchTask(advance);
 }
 function startQuote(m){
  const domain=acknowledged?.engine?.snapshot?.domain;
  if(!domain||proposal||!Number.isSafeInteger(m.id)||m.id<=0||m.revision!==revision||
     !quoteKinds.has(m.kind)||typeof m.payload!=='string'||m.payload.length>8192||
     quotes.length>=3||quotes.some(q=>q.id===m.id)){
   emit({type:'quote-result',id:m.id,revision:m.revision,payload:null});return;
  }
  quotes.push({id:m.id,revision,domain,kind:m.kind,payload:m.payload,work:null});
  scheduleQuote();
 }
 function kick(){
  if(running||proposal||dead)return;
  if(!queue.length){scheduleQuote();return;}
  finishBalance(balance);
  running=true;dirty=false;forceCheckpoint=false;
  const slowAck=lastAckMs>=80;
  // With a fast ACK, coalesce only slices of an already started online calculation.
  // Leave the durable journal and the next input boundary intact.
  // Keep the 12 ms yielding cadence. Only defer redundant proposals for
  // the current private reservation, never an action or its completion.
  // If publication itself is expensive, allow a busy calculation a short
  // extension to avoid a second build and ACK just before it completes.
  // Commands and completions always end the group.
  const began=monotonic();
  let lastRest=began,actionPrefixSlices=0,actionPrefixSteps=0,offlineSlices=0;
  const actionPrefixDeadline=began+(slowAck?300:150);
  const budget=400+Math.min(200,2*(lastAckMs+lastBuildMs));
  const deadline=began+(slowAck?Math.max(budget,Math.min(1000,5*lastAckMs)):budget);
  const passive=task=>task.onlineTimer||(task.clock&&(slowAck||engine.hasOnlineReservation?.()));
  function finish(){
   try{if(dirty&&!dead)publish();}catch(e){dead=true;emit({type:'fatal',savePhase:e.savePhase,code:typeof e.code==='string'?e.code:undefined,message:String(e.message||e)});}
   finally{running=false;kick();}
  }
  function run(){
   const task=queue.shift();
   try{
    task();
    const actionPrefix=task.continuation&&!forceCheckpoint&&engine.canGroupAction?.();
    const group=(task.clock||task.onlineTimer)&&(slowAck||engine.hasOnlineReservation?.());
    dispatchTask(()=>{
     try{
      // An offline continuation has already yielded to the FIFO. Publish
      // before any input, explicit checkpoint, completion or long run.
      if(task.offline){
       if(!dead&&!forceCheckpoint&&queue.length===1&&queue[0].offline&&
          ++offlineSlices<16&&monotonic()-began<100)return run();
       return finish();
      }
      // Admission already has its own durable pending receipt. Coalesce only
      // consecutive private slices of that same input. Every slice still yields
      // to the FIFO. A clock, ordinary timer, new command or completion fences it.
      if(actionPrefix){
       // One precise step may take several host turns without a new balance.
       // Count committed steps separately so slow devices get the same cap.
       if(!engine.hasOnlineReservation())actionPrefixSteps++;
       if(!dirty||dead||forceCheckpoint||actionPrefixSteps>=8||++actionPrefixSlices>=32||
          monotonic()>=actionPrefixDeadline)return finish();
       const resume=()=>{
        if(!dead&&queue.length&&queue.every(next=>next.continuation)&&monotonic()<actionPrefixDeadline)return run();
        finish();
       };
       // The loop periodically yields to a real zero-delay timer. Give it
       // one turn, never wait for an unrelated delayed task.
       if(!queue.length&&timers.size)return nativeTimer(resume,0);
       return resume();
      }
      if(!group||!dirty||forceCheckpoint||monotonic()>=deadline||
         !engine.canGroupOnlineCheckpoint()||queue.some(next=>!passive(next)))return finish();
      if(queue.length){
       // A sustained private calculation can yield a few ms without
       // publishing a partial checkpoint. Recheck FIFO after the pause.
       if(queue[0].onlineTimer&&engine.hasOnlineReservation?.()&&monotonic()-lastRest>=150){
        lastRest=monotonic();
        return nativeTimer(()=>{if(monotonic()>=deadline||!queue.every(passive))finish();else run();},3);
       }
       return run();
      }
      if(!timers.size)return finish();
      // A zero-delay continuation can be posted just after MessageChannel.
      // Give it one turn, without waiting for a long scheduled timer.
      nativeTimer(()=>{
       if(queue.length&&queue.every(passive)&&monotonic()<deadline)run();
       else finish();
      },0);
     }catch(e){dead=true;emit({type:'fatal',savePhase:e.savePhase,code:typeof e.code==='string'?e.code:undefined,message:String(e.message||e)});finish();}
    });
   }catch(e){dead=true;emit({type:'fatal',savePhase:e.savePhase,code:typeof e.code==='string'?e.code:undefined,message:String(e.message||e)});finish();}
  }
  dispatchTask(run);
 }
 function enqueueTimer(id,fn,continuation=false){
  if(dead||!timers.has(id))return;
  const task=()=>{if(timers.delete(id))fn();};
  task.onlineTimer=true;task.continuation=continuation;queue.push(task);kick();
 }
 function scheduleTimer(fn,delay=0){
  const id=++timerId;
  timers.set(id,nativeTimer(()=>enqueueTimer(id,fn),delay));
  return id;
 }
 // A continuation is posted, never executed, by the private channel.
 // Retain cancellation until actual FIFO dispatch, including across an ACK.
 function postOnlineTask(fn,yieldTimer=false){
  const id=++timerId;
  const post=()=>enqueueTimer(id,fn,true);
  timers.set(id,yieldTimer?nativeTimer(post,0):null);
  if(!yieldTimer)dispatchTask(post);
  return id;
 }
 function clearTimer(id){if(timers.has(id)){if(timers.get(id)!==null)nativeClear(timers.get(id));timers.delete(id);}}
 const host={legacyRewardReplay:()=>replayingRewards,legacyMahayanaReplay:()=>replayingMahayana,postOnlineTask,onlineWatchdogNow,now:()=>now,setNow:v=>{now=v;},
 changed(checkpoint=false){
  if(checkpoint)forceCheckpoint=true;
  dirty=true;
  if(engine&&!running&&!proposal){queue.push(()=>{dirty=true;});kick();}
 },
 yield(offlineTail){
  if(!offlineTail)return new Promise(resolve=>self.setTimeout(resolve,0));
  return new Promise(resolve=>{
   // Resolution resumes the runner in a microtask after this FIFO task.
   // kick() still blocks the entire queue until the previous ACK.
   const resume=()=>resolve();
   resume.offline=true;
   queue.push(resume);kick();
  });
 },allowed:kind=>!holds[kind],completed(id,status,value,code){
  forceCheckpoint=true;
  const detail=status==='failed'?{message:String(value),...(typeof code==='string'?{code}:{})}:{};
  if(receipts[id])receipts[id]={...receipts[id],status,value,...detail,completedAt:revision+1};
  dirty=true;
 }};
 function publish(){
 const started=monotonic();
 if(high>=oldRewardsThrough)replayingRewards=false;
 if(high>=oldMahayanaThrough)replayingMahayana=false;
 engine.restoreMahayanaReward?.();
 engine.flushTrainingCombo();
 const completed=Object.keys(receipts).filter(id=>receipts[id].status!=='pending').sort((a,b)=>(receipts[a].completedAt||0)-(receipts[b].completedAt||0)||Number(a)-Number(b));for(const id of completed.slice(0,Math.max(0,completed.length-32)))delete receipts[id];const snapshot=engine.checkpoint({borrow:true});
 // checkpoint({borrow:true}) detaches the core container, not its
 // preferences. Omit constants only in this packet, never in live state.
 const core=snapshot.snapshot.domain.core,prefs={...core.preferences};
 for(const key of Object.keys(W.Core.State.fixedOfflinePreferences))delete prefs[key];
 core.preferences=prefs;
 // Each migration preserves only the accepted prefix of its own rule.
 snapshot.rewardRule=3;
 if(replayingRewards)snapshot.legacyRewardThrough=oldRewardsThrough;
 if(replayingMahayana)snapshot.legacyMahayanaThrough=oldMahayanaThrough;
 let saveBlob;const text=snapshot.saveText;
if(text!==null&&(!saveRef||text!==lastSaveText)){saveRef=stamp.epoch+':'+(revision+1);lastSaveText=text;saveBlob={id:saveRef,text};}
snapshot.saveText=null;snapshot.saveRef=saveRef;
const frame={engine:snapshot,receipts,high};
let payload,encoding='full';
if(incremental){
 const encoded=P.encodeCheckpoint(frame,!!acknowledged,acknowledged);
 proposalValue=encoded.packed;
 if(acknowledged){
  const changes=self.SessionDelta.compactDiff(acknowledged,proposalValue);
  const delta=JSON.stringify(compactPaths?self.SessionDelta.preferPaths(changes):changes);
  if(delta.length<encoded.minimumLength*.75||delta.length<encoded.text.length*.75){payload=delta;encoding='delta';}
 }
 if(encoding==='full')payload=encoded.text;
}else payload=P.encode(frame);
proposal={type:'checkpoint',revision:revision+1,payload,...(incremental?{encoding,baseRevision:revision}:{}),receipts:JSON.parse(JSON.stringify(receipts)),...(saveBlob?{saveBlob}:{})};proposedAt=monotonic();lastBuildMs=Math.max(0,proposedAt-started);buildMs+=lastBuildMs;
 // Telemetry is not part of the signed payload, save, delta or journal.
 proposal.sessionQuotes=!!(incremental&&W.Simulation.PureMathWork);
 proposal.sessionBalance=typeof engine.createBalancePreview==='function';
 const readings=engine.loop?.takeReadings?.();
 if(readings)proposal.incomeReadings=readings;
 proposal.timing={lastAckMs,lastBuildMs,ackBlockedMs,buildMs,online:engine.onlineTiming?.()};
 emit(proposal);}
 // A one-shot nudge if the page's next interval is late. It carries no
 // timestamp or economic input and cannot advance an unacknowledged state.
 let wakeEnabled=false,wakeTimer=null;
 function armWake(){
  if(!wakeEnabled)return;
  if(wakeTimer!==null)nativeClear(wakeTimer);
  const seq=high;
  wakeTimer=nativeTimer(()=>{
   wakeTimer=null;
   if(!dead&&seq===high)emit({type:'clockWake',seq});
  },Math.ceil(W.Core.Config.fixedSettlement.discreteCadenceSeconds*1100));
 }
 function processInput(m){
  const sig=JSON.stringify(m.body),old=receipts[m.seq];
  if(old){if(old.signature!==sig)throw Error('command identity changed');dirty=true;return;}
  if(Number.isSafeInteger(m.seq)&&m.seq>0&&m.seq<=high){emit({type:'retired',seq:m.seq,high});return;}
  if(!Number.isSafeInteger(m.seq)||m.seq!==high+1)throw Error('command sequence gap');
  // A clock prefix is complete only once its last receipt is durable.
  // A return inside the journal, an action, or any failed clock disqualifies
  // the whole prefix. Normal replay and historical time policy stay unchanged.
  const confirmedClocks=high===clockReplayEnd&&acknowledged?.high===high;
  if(clockReplayEnd>=0&&(high>=clockReplayEnd||m.body?.type!=='clock'))clockReplayEnd=-1;
  if((cleanRestore||confirmedClocks)&&m.body?.type==='return'&&m.body.newPage===true){
   returnHigh=m.seq;firstReadDeadline=monotonic()+500;
  }
  cleanRestore=false;
  high=m.seq;armWake();receipts[m.seq]={signature:sig,status:'pending'};dirty=true;
  try{
    const input=m.body.confirmationId===undefined?m.body:W.Simulation.SessionActions.resolveConfirmation(m.body,m.seq,receipts);
    const result=engine.command(input,m.seq);
    receipts[m.seq]={...receipts[m.seq],...result};
    if(result.status!=='pending')receipts[m.seq].completedAt=revision+1;
  }catch(e){
    const detail={...(e.savePhase?{savePhase:e.savePhase}:{}),...(typeof e.code==='string'?{code:e.code}:{}),...(typeof e.reason==='string'?{reason:e.reason}:{})};
    receipts[m.seq]={signature:sig,status:'failed',message:String(e.message||e),...detail,completedAt:revision+1};
  }
  if(receipts[m.seq].status!=='done'){clockReplayEnd=-1;returnHigh=-1;}
 }
 self.onmessage=({data:m})=>{
  // Keep the native host clock through a one-shot file check. This returns
  // only serialized data and never installs that candidate into the engine.
  if(!stamp&&!checkedMirror&&m?.type==='prepare-mirror'&&m.protocol===P.version&&m.build===build){
   checkedMirror=true;
   self.postMessage(P.prepareMirror(m));
   return;
  }
  if(!m||m.protocol!==protocol||m.build!==build)return;
  if(m.type==='load'&&!engine&&!stamp){
   Date.now=()=>now;self.MessageChannel=undefined;
   self.setTimeout=scheduleTimer;self.clearTimeout=clearTimer;
   stamp={slot:m.slot,epoch:m.epoch};revision=m.revision;incremental=m.incremental===true&&!!self.SessionDelta;
   compactPaths=incremental&&m.compactPaths===true;
   try{if(typeof m.slot!=='string'||!Number.isSafeInteger(m.epoch)||m.epoch<1||!Number.isSafeInteger(revision)||revision<0)throw Error('load identity');const data=P.decode(m.payload);receipts=m.restore?data.receipts:{};high=m.restore?data.high:0;
    for(const [id,r]of Object.entries(receipts))if(r.status==='pending')receipts[id]={...r,status:'cancelled',reason:'worker-restarted-before-commit',completedAt:revision+1};
    const initial=m.restore?data.engine:data;saveRef=initial.saveRef||null;
    if(initial.rewardRule!==undefined&&initial.rewardRule!==2&&initial.rewardRule!==3)throw Error('会话挑战规则版本不受支持');
    const end=m.replayThrough??high;
    cleanRestore=m.restore===true&&m.historicalOnline===true&&end===high;
    if(m.restore===true&&Number.isSafeInteger(end)&&end>high&&end-high<=32&&
       !initial.pendingAction&&!initial.importHeld&&!initial.reservation)clockReplayEnd=end;
    oldRewardsThrough=initial.legacyRewardThrough??(initial.rewardRule===undefined?end:0);
    if(!Number.isSafeInteger(oldRewardsThrough)||oldRewardsThrough<0||oldRewardsThrough>end)
      throw Error('挑战回放范围与指令不符');
    oldMahayanaThrough=initial.rewardRule===3?(initial.legacyMahayanaThrough??0):end;
    if(!Number.isSafeInteger(oldMahayanaThrough)||oldMahayanaThrough<oldRewardsThrough||oldMahayanaThrough>end)
     throw Error('大乘回放范围与指令不符');
    replayingRewards=oldRewardsThrough>high;
    replayingMahayana=oldMahayanaThrough>high;
if(m.rebuildExport===true){
 if(!m.restore||!saveRef||m.saveBlob||initial.saveText!=null)throw Error('invalid export rebuild');
 saveRef=null;initial.saveRef=null;
}else if(saveRef){if(!m.saveBlob||m.saveBlob.id!==saveRef||typeof m.saveBlob.text!=='string')throw Error('missing saved export for restore');initial.saveText=m.saveBlob.text;}
else if(m.saveBlob)throw Error('unexpected saved export');lastSaveText=initial.saveText||null;
engine=W.Simulation.SessionEngine.create(initial,{...host,historicalOnline:m.historicalOnline===true});
    // Export only after the checked domain and its time queue have been restored.
    // The first proposal installs the new blob and its reference atomically.
    if(m.install===true&&(m.restore||revision!==0||saveRef||!initial.imported))throw Error('invalid replacement frame');
    if(m.rebuildExport===true||m.install===true)engine.rebuildExport();
    wakeEnabled=m.clockWake===true;
    publish();armWake();
   }catch(e){dead=true;emit({type:'fatal',savePhase:e.savePhase,code:typeof e.code==='string'?e.code:undefined,message:String(e.message||e)});}return;
  }
  if(!stamp||m.slot!==stamp.slot||m.epoch!==stamp.epoch)return;
  if(m.type==='query'){if(proposal)emit(proposal);else emit({type:'status',revision,receipts});return;}
  if(m.type==='ack'){if(proposal&&m.revision===proposal.revision){lastAckMs=Math.max(0,monotonic()-proposedAt);ackBlockedMs+=lastAckMs;revision=proposal.revision;acknowledged=proposalValue;proposalValue=null;proposal=null;kick();}return;}
  if(dead)return;
  if(m.type==='quote'){startQuote(m);return;}
  if(m.type==='quote-cancel'){
   const job=quotes.find(q=>q.id===m.id&&q.revision===m.revision);
   if(job)endQuote(job,null,false);
   return;
  }
  if(m.type==='balance-preview'){startBalance(m);return;}
  if(m.type==='balance-cancel'){
   if(balance?.id===m.id&&balance.revision===m.revision)finishBalance(balance,null,false);
   return;
  }
  if(m.type==='input'){const task=()=>processInput(m);task.clock=m.body?.type==='clock';queue.push(task);kick();}
 };
}(self.WIS));
