// Production session transport. A published proposal blocks every task until its durable ACK.
(function(W){
 'use strict';
 const P=W.Simulation.WorkerProtocol,protocol='wis-session-v2',build=W.Core.Build.buildId,nativeTimer=self.setTimeout.bind(self),nativeClear=self.clearTimeout.bind(self);
 let oldRewardsThrough=0,replayingRewards=false;
 let engine=null,stamp=null,revision=0,receipts={},high=0,proposal=null,running=false,dirty=false,now=0,dead=false;
 let saveRef=null,lastSaveText=null,incremental=false,acknowledged=null,proposalValue=null;const queue=[],timers=new Map();let timerId=0;const holds={};
 // Private task source: keep both task boundaries and the original ACK gate.
 // Do not expose MessageChannel to the engine: its timers still enter queue.
 const dispatchTask=(()=>{
  if(typeof self.MessageChannel!=='function')return fn=>nativeTimer(fn,0);
  const channel=new self.MessageChannel(),callbacks=[];
  channel.port1.onmessage=()=>{const fn=callbacks.shift();if(fn)fn();};
  return fn=>{callbacks.push(fn);channel.port2.postMessage(0);};
 })();
 Date.now=()=>now;self.MessageChannel=undefined;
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
 function kick(){
  if(running||proposal||dead||!queue.length)return;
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
  let lastRest=began;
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
    const group=(task.clock||task.onlineTimer)&&(slowAck||engine.hasOnlineReservation?.());
    dispatchTask(()=>{
     try{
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
 function enqueueTimer(id,fn){
  if(dead||!timers.has(id))return;
  const task=()=>{if(timers.delete(id))fn();};
  task.onlineTimer=true;queue.push(task);kick();
 }
 self.setTimeout=(fn,delay=0)=>{
  const id=++timerId;
  timers.set(id,nativeTimer(()=>enqueueTimer(id,fn),delay));
  return id;
 };
 // A continuation is posted, never executed, by the private channel.
 // Retain cancellation until actual FIFO dispatch, including across an ACK.
 function postOnlineTask(fn){
  const id=++timerId;
  timers.set(id,null);
  dispatchTask(()=>enqueueTimer(id,fn));
  return id;
 }
 self.clearTimeout=id=>{if(timers.has(id)){if(timers.get(id)!==null)nativeClear(timers.get(id));timers.delete(id);}};
 const host={legacyRewardReplay:()=>replayingRewards,postOnlineTask,onlineWatchdogNow,now:()=>now,setNow:v=>{now=v;},changed(){dirty=true;if(engine&&!running&&!proposal){queue.push(()=>{dirty=true;});kick();}},yield(){return new Promise(resolve=>self.setTimeout(resolve,0));},allowed:kind=>!holds[kind],completed(id,status,value){forceCheckpoint=true;if(receipts[id])receipts[id]={...receipts[id],status,value,...(status==='failed'?{message:String(value)}:{}),completedAt:revision+1};dirty=true;}};
 function publish(){const started=monotonic();engine.flushTrainingCombo();const completed=Object.keys(receipts).filter(id=>receipts[id].status!=='pending').sort((a,b)=>(receipts[a].completedAt||0)-(receipts[b].completedAt||0)||Number(a)-Number(b));for(const id of completed.slice(0,Math.max(0,completed.length-32)))delete receipts[id];const snapshot=engine.checkpoint();
 // Retain the endpoint across a crash between replayed commands. Only the
 // original journal prefix may use previous reward rules.
 snapshot.rewardRule=2;
 if(replayingRewards&&high<oldRewardsThrough)snapshot.legacyRewardThrough=oldRewardsThrough;
 else if(high>=oldRewardsThrough)replayingRewards=false;
 let saveBlob;const text=snapshot.saveText;
if(text!==null&&(!saveRef||text!==lastSaveText)){saveRef=stamp.epoch+':'+(revision+1);lastSaveText=text;saveBlob={id:saveRef,text};}
snapshot.saveText=null;snapshot.saveRef=saveRef;
const frame={engine:snapshot,receipts,high};
let payload,encoding='full';
if(incremental){
 const encoded=P.encodeCheckpoint(frame,!!acknowledged);
 proposalValue=encoded.packed;
 if(acknowledged){
  const delta=JSON.stringify(self.SessionDelta.compactDiff(acknowledged,proposalValue));
  if(delta.length<encoded.minimumLength*.75||delta.length<encoded.text.length*.75){payload=delta;encoding='delta';}
 }
 if(encoding==='full')payload=encoded.text;
}else payload=P.encode(frame);
proposal={type:'checkpoint',revision:revision+1,payload,...(incremental?{encoding,baseRevision:revision}:{}),receipts:JSON.parse(JSON.stringify(receipts)),...(saveBlob?{saveBlob}:{})};proposedAt=monotonic();lastBuildMs=Math.max(0,proposedAt-started);buildMs+=lastBuildMs;
 // Telemetry is not part of the signed payload, save, delta or journal.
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
  high=m.seq;armWake();receipts[m.seq]={signature:sig,status:'pending'};dirty=true;
  try{const result=engine.command(m.body,m.seq);receipts[m.seq]={...receipts[m.seq],...result};if(result.status!=='pending')receipts[m.seq].completedAt=revision+1;}catch(e){
    const detail={...(e.savePhase?{savePhase:e.savePhase}:{}),...(typeof e.code==='string'?{code:e.code}:{}),...(typeof e.reason==='string'?{reason:e.reason}:{})};
    receipts[m.seq]={signature:sig,status:'failed',message:String(e.message||e),...detail,completedAt:revision+1};
  }
 }
 self.onmessage=({data:m})=>{
  if(!m||m.protocol!==protocol||m.build!==build)return;
  if(m.type==='load'&&!engine&&!stamp){
   stamp={slot:m.slot,epoch:m.epoch};revision=m.revision;incremental=m.incremental===true&&!!self.SessionDelta;
   try{if(typeof m.slot!=='string'||!Number.isSafeInteger(m.epoch)||m.epoch<1||!Number.isSafeInteger(revision)||revision<0)throw Error('load identity');const data=P.decode(m.payload);receipts=m.restore?data.receipts:{};high=m.restore?data.high:0;
    for(const [id,r]of Object.entries(receipts))if(r.status==='pending')receipts[id]={...r,status:'cancelled',reason:'worker-restarted-before-commit',completedAt:revision+1};
    const initial=m.restore?data.engine:data;saveRef=initial.saveRef||null;
    if(initial.rewardRule!==undefined&&initial.rewardRule!==2)throw Error('会话挑战规则版本不受支持');
    const end=m.replayThrough??high;
    oldRewardsThrough=initial.legacyRewardThrough??(initial.rewardRule===undefined?end:0);
    if(!Number.isSafeInteger(oldRewardsThrough)||oldRewardsThrough<0||oldRewardsThrough>end)
      throw Error('挑战回放范围与指令不符');
    replayingRewards=oldRewardsThrough>high;
if(m.rebuildExport===true){
 if(!m.restore||!saveRef||m.saveBlob||initial.saveText!=null)throw Error('invalid export rebuild');
 saveRef=null;initial.saveRef=null;
}else if(saveRef){if(!m.saveBlob||m.saveBlob.id!==saveRef||typeof m.saveBlob.text!=='string')throw Error('missing saved export for restore');initial.saveText=m.saveBlob.text;}
else if(m.saveBlob)throw Error('unexpected saved export');lastSaveText=initial.saveText||null;
engine=W.Simulation.SessionEngine.create(initial,{...host,historicalOnline:m.historicalOnline===true});
    // Export only after the checked domain and its time queue have been restored.
    // The first proposal installs the new blob and its reference atomically.
    if(m.rebuildExport===true)engine.rebuildExport();
    wakeEnabled=m.clockWake===true;
    publish();armWake();
   }catch(e){dead=true;emit({type:'fatal',savePhase:e.savePhase,code:typeof e.code==='string'?e.code:undefined,message:String(e.message||e)});}return;
  }
  if(!stamp||m.slot!==stamp.slot||m.epoch!==stamp.epoch)return;
  if(m.type==='query'){if(proposal)emit(proposal);else emit({type:'status',revision,receipts});return;}
  if(m.type==='ack'){if(proposal&&m.revision===proposal.revision){lastAckMs=Math.max(0,monotonic()-proposedAt);ackBlockedMs+=lastAckMs;revision=proposal.revision;acknowledged=proposalValue;proposalValue=null;proposal=null;kick();}return;}
  if(dead)return;
  if(m.type==='input'){const task=()=>processInput(m);task.clock=m.body?.type==='clock';queue.push(task);kick();}
 };
}(self.WIS));
