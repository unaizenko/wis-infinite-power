(function(g){'use strict';
const D=g.SessionDelta||(typeof require==='function'?require('./session-delta.js'):null);
const copySlot=s=>Object.defineProperties({},Object.getOwnPropertyDescriptors(s));
const clone=x=>JSON.parse(JSON.stringify(x)),bytes=x=>new TextEncoder().encode(JSON.stringify(x)).length;
function create({factory,store,build,onClockWake,onView=()=>{},onError=()=>{},onSlow=()=>{},stopOnCommitError=()=>false,onPresentationError=()=>{},filter=()=>true}){
 let data=null,owner=null,display=null,error=null,presentationError=null,chain=Promise.resolve();const waiters=new Map(),highWatermarks=new Map(),packedBySlot=new Map();
 const loaded=store.load({activeOnly:true}).then(x=>{data=x;});
 const queue=fn=>{const result=chain.then(()=>loaded).then(fn);chain=result.catch(()=>{});return result;};
 // Only root/slot fields are replaced by write callbacks; nested payloads, receipts
 // and journals are immutable here. Copy these ownership boundaries before awaiting
 // storage so an aborted transaction cannot change the published record.
 async function write(change,exported){const next={...data,slots:Object.fromEntries(Object.entries(data.slots).map(([slot,value])=>[slot,copySlot(value)]))};change(next);await store.write(next,exported);data=next;}
 const packet=(o,m)=>({protocol:'wis-session-v2',build,slot:o.slot,epoch:o.epoch,...m});
 function transportFailure(error){return ['InvalidStateError','NetworkError','AbortError'].includes(error?.name);}
 function send(o,m){
  if(o.fatal||!o.worker)return;
  const wire=packet(o,m);
  if(!filter('out',wire))return;
  try{o.worker.postMessage(wire);}
  catch(e){stopWorker(o,e,transportFailure(e));}
 }
 function receiptError(receipt,id){
  const error=Error(receipt.message);
  if(error.message.startsWith('SESSION_CONFIRM:'))error.confirmationId=Number(id);
  if(['envelope','readback'].includes(receipt.savePhase)){
   error.savePhase=receipt.savePhase;error.code=receipt.code;
  }else if(typeof receipt.code==='string'){
   // Only a durable failed command receipt can certify a rejected action.
   error.commandRejected=true;error.code=receipt.code;
  }
  return error;
 }
 function finish(slot,id,r){const k=slot+':'+id,group=waiters.get(k);if(!group)return;waiters.delete(k);for(const w of group)r.status==='failed'?w.reject(receiptError(r,id)):w.resolve(clone(r));}
 function high(slot,s){if(!s.revision)return 0;const cached=highWatermarks.get(slot);if(cached?.revision===s.revision)return cached.high;const value=JSON.parse(s.checkpoint).high;highWatermarks.set(slot,{revision:s.revision,high:value});return value;}
 function stopWorker(o,cause,lostTransport=false){
  if(owner!==o||o.fatal)return;
  const numeric=['closed-form-batch','amount-unresolved','amount-compaction-unresolved',
   'rank-cost-unresolved','economic-policy-unresolved'].includes(cause?.code);
  const detail=cause?.message||cause||'Worker error';
  const failure=Error(numeric?'数值结算未完成，会话已停止。请保留存档并导出诊断。'+detail:
   '会话已停止，操作结果尚未确认，请重试保存以恢复会话。'+detail);
  failure.code=typeof cause?.code==='string'?cause.code:(cause?.name==='QuotaExceededError'?'storage-quota':'session-stopped');
  failure.savePhase=cause?.savePhase;
  if(lostTransport){failure.lostTransport=true;o.lostTransport=true;}
  o.fatal=true;error=failure.message;clearClockTimer(o);try{o.worker?.terminate();}catch{}
  for(const group of waiters.values())for(const waiter of group)waiter.reject(failure);
  waiters.clear();
  o.reject?.(failure);o.resolve=o.reject=null;
  onError(failure);
 }
 function waitFor(slot,seq){const s=data.slots[slot],r=s?.receipts[seq];if(r&&r.status!=='pending')return r.status==='failed'?Promise.reject(receiptError(r,seq)):Promise.resolve(clone(r));if(owner?.fatal)return Promise.reject(Error(error));if(s&&seq<=high(slot,s)&&!r)return Promise.reject(Error('receipt expired; command retired, not retried'));return new Promise((resolve,reject)=>{const k=slot+':'+seq,a=waiters.get(k)||[];a.push({resolve,reject});waiters.set(k,a);});}
 // Count only foreground time actually waiting for the current worker.
 // Storage and suspended tabs have independent lifetimes. A probe is never a commit.
 function checkHealth(elapsed,waiting=false){
  const o=owner;
  if(!o?.loaded||o.fatal||error||o.committing||!(o.resolve||waiting||waiters.size||o.sentClock>o.confirmedHigh)){
   if(o)o.silence=0;
   return;
  }
  if(!(elapsed>0)){o.silence=0;return;}
  const prior=o.silence;
  o.silence+=elapsed;
  if(o.silence>=30000){stopWorker(o,'会话线程无响应',true);return;}
  if(o.silence>=5000)send(o,{type:'query'});
  if(prior<15000&&o.silence>=15000)onSlow();
 }
 function retryPresentation(){
  if(!presentationError)return true;
  if(!display||!owner||owner.fatal||display.epoch!==owner.epoch||display.slot!==owner.slot)return false;
  const packed=packedBySlot.get(display.slot);
  if(packed?.revision!==display.revision)return false;
  onView(display,packed.value);
  presentationError=null;
  return true;
 }
 let quoteId=0;
 // Only requests for the exact displayed checkpoint can use the session.
 // Keep just the listener and revision. In particular never retain the old
 // domain here while newer checkpoints advance the simulation.
 function requestQuote(kind,payload,receive,domain){
  const o=owner,frame=display;
  if(!o?.sessionQuotes||o.fatal||!o.worker||!o.replayed||!frame||frame.epoch!==o.epoch||
     frame.slot!==o.slot||o.quotes.size>=3||!domain||domain!==packedBySlot.get(o.slot)?.value.engine.snapshot.domain)return null;
  const id=++quoteId,revision=frame.revision;
  o.quotes.set(id,{revision,receive});
  send(o,{type:'quote',kind,payload,revision,id});
  return ()=>{
   if(!o.quotes.delete(id))return;
   if(o===owner&&!o.fatal)send(o,{type:'quote-cancel',revision,id});
  };
 }
 let balanceId=0;
 // Only the page's current frozen checkpoint can address its session worker.
 // Do not enqueue optional reads behind durable writes or retain the domain.
 function requestBalance({times,boosted},receive,domain){
  const o=owner;
  if(!o?.sessionBalance)return null;
  const frame=display,packed=packedBySlot.get(o.slot);
  if(o.fatal||!o.worker||!o.replayed||o.balance||!frame||frame.epoch!==o.epoch||
     frame.slot!==o.slot||frame.revision!==packed?.revision||
     !domain||domain!==packed.value.engine.snapshot.domain)throw Error('余额预览已过期');
  const id=++balanceId,revision=frame.revision;
  o.balance={id,revision,receive};
  try{send(o,{type:'balance-preview',id,revision,times,boosted});}
  catch(e){o.balance=null;throw e;}
  return ()=>{
   if(o.balance?.id!==id)return;
   o.balance=null;
   if(owner===o)try{send(o,{type:'balance-cancel',id,revision});}catch{}
  };
 }
 function accept(o,m){if(owner!==o||o.fatal||m.protocol!=='wis-session-v2'||m.build!==build||m.slot!==o.slot||m.epoch!==o.epoch||!filter('in',m))return;
  if(m.type==='quote-result'){
   const q=o.quotes.get(m.id);
   if(q&&q.revision===m.revision){
    o.quotes.delete(m.id);
    q.receive(m.payload);
   }
   return;
  }
  if(m.type==='balance-result'){
   const b=o.balance;
   if(b&&b.id===m.id&&b.revision===m.revision){
    o.balance=null;
    b.receive(display?.revision===m.revision?m.payload:null);
   }
   return;
  }
  if(m.type==='fatal'){stopWorker(o,{code:m.code,savePhase:m.savePhase,message:m.message||'Worker error'});return;}
  if(m.type==='clockWake'){
   if(o.replayed&&m.seq===o.confirmedHigh&&o.reserved===0&&!o.stagedClock&&o.sentClock<=o.confirmedHigh)
    onClockWake?.();
   return;
  }
  if(m.type==='status'){o.silence=0;return;}
  if(m.type!=='checkpoint')return;
  const receivedAt=g.performance?.now?.()??0;
  o.silence=0;o.committing++;
  void queue(async()=>{if(owner!==o||o.fatal)return;const s=o.candidate?.record??data.slots[o.slot];try{
   if(o.candidate&&m.revision!==1)throw Error('replacement checkpoint sequence');
   if(m.revision<s.revision)return;if(m.revision===s.revision){
    if(o.lastWire?(m.payload!==o.lastWire.payload||(m.encoding||'full')!==o.lastWire.encoding||m.baseRevision!==o.lastWire.baseRevision):m.payload!==s.checkpoint)throw Error('revision payload changed');
    if(JSON.stringify(m.receipts)!==JSON.stringify(s.receipts))throw Error('duplicate receipts changed');
    const ref=s.saveRef||null,newExport=ref===o.epoch+':'+m.revision;
    if(newExport){if(!m.saveBlob||m.saveBlob.id!==ref||typeof m.saveBlob.text!=='string')throw Error('duplicate save blob missing or changed');const saved=await store.readSave(o.slot,ref);if(owner!==o)return;if(saved.text!==m.saveBlob.text)throw Error('duplicate save text changed');}
    else if(m.saveBlob)throw Error('unexpected duplicate save blob');
    if(owner!==o||o.fatal)return;error=null;send(o,{type:'ack',revision:m.revision});return;
   }
   if(m.revision!==s.revision+1||typeof m.payload!=='string'||!m.receipts)throw Error('checkpoint sequence');
   const encoding=m.encoding||'full';if(!['full','delta'].includes(encoding))throw Error('checkpoint encoding');
   const base=packedBySlot.get(o.slot);
   if(encoding==='delta'&&(!D||!store.commit||m.baseRevision!==s.revision||base?.revision!==s.revision))throw Error('checkpoint base mismatch');
   let x;
   if(D&&store.commitCheckpoint&&store.commitCheckpoint===store.commit){
    // The durable store validates against its private baseline. Only transaction
    // completion releases that immutable result for the view and the next ACK.
    x=await store.commitCheckpoint(m,o.candidate?.plan);
   }else{
    x=JSON.parse(m.payload);
    if(encoding==='delta')x=D.applyShared(base.value,x);
    else if(D)x=D.freeze(x);
    if(!x?.engine?.snapshot?.domain||JSON.stringify(x.receipts)!==JSON.stringify(m.receipts)||!Number.isSafeInteger(x.high))throw Error('checkpoint framing');
    if(x.engine.saveText!==null)throw Error('inline save text in v2 checkpoint');
    const ref=x.engine.saveRef||null;
    if(m.saveBlob){if(typeof m.saveBlob.text!=='string'||!ref||m.saveBlob.id!==ref)throw Error('save blob framing');}
    else if(ref!==(s.saveRef||null))throw Error('missing new save blob');
    if(D&&store.commit)await store.commit(m);
   }
   const ref=x.engine.saveRef||null;
   let fullText=encoding==='full'?m.payload:null;const text=()=>fullText??(fullText=JSON.stringify(x));
   if(store.commit&&D){
    const z=copySlot(s);Object.assign(z,{revision:m.revision,receipts:clone(m.receipts),journal:s.journal.filter(c=>c.seq>x.high),saveRef:ref,saveText:null});
    Object.defineProperty(z,'checkpoint',{enumerable:true,configurable:true,get:text});
    data={...data,epoch:o.epoch,active:o.slot,slots:{...data.slots,[o.slot]:z}};
    o.candidate=null;
   }else await write(d=>{const z=d.slots[o.slot];z.revision=m.revision;z.checkpoint=text();z.receipts=m.receipts;z.journal=z.journal.filter(c=>c.seq>x.high);z.saveRef=ref;z.saveText=null;d.active=o.slot;},m.saveBlob?{slot:o.slot,blob:m.saveBlob}:undefined);
   // A completed old transaction may be durable, but may not publish into a replacement session.
   if(owner!==o||o.fatal)return;
   packedBySlot.set(o.slot,{revision:m.revision,value:x});
   o.lastWire={payload:m.payload,encoding,baseRevision:m.baseRevision};
   highWatermarks.set(o.slot,{revision:m.revision,high:x.high});o.confirmedHigh=x.high;
   const timing=Object.freeze({...m.timing,confirmationMs:Math.max(0,(g.performance?.now?.()??0)-receivedAt)});
   o.sessionBalance=m.sessionBalance===true;
   o.sessionQuotes=m.sessionQuotes===true;
   display=Object.freeze(Object.defineProperties({slot:o.slot,epoch:o.epoch,revision:m.revision,get payload(){return text();}},{
    timing:{value:timing},incomeReadings:{value:m.incomeReadings}
   }));error=null;
   // The durable revision and its owner are installed. The worker can resume
   // while the main thread decodes and presents the same immutable checkpoint.
   send(o,{type:'ack',revision:m.revision});
   if(o.clockDue&&o.sentClock<=x.high)sendClock(o);
   try{onView(display,x);presentationError=null;}catch(e){presentationError=String(e.message||e);try{onPresentationError(e);}catch{} }
   if(owner!==o)return;
   for(const [id,r]of Object.entries(m.receipts))if(r.status!=='pending')finish(o.slot,id,r);
   if(!o.replayed){o.replayed=true;for(const c of data.slots[o.slot].journal)send(o,{type:'input',...c});}
   // Startup may append return/importRelease only after the old journal prefix
   // has been durably replayed. Publishing its initial snapshot alone is not ready.
   if(o.resolve&&x.high>=o.replayThrough){
    // A replayed action may have been admitted but not committed yet.
    // A new-page return would cancel its private work. Allow this worker
    // to finish it first, except where the recovery needs the page itself.
    const action=x.engine.pendingAction,status=x.engine.status;
    const pending=Number.isSafeInteger(action)&&action>=o.replayFrom&&action<=o.replayThrough&&
      m.receipts[action]?.status==='pending'&&!status?.historicalOnlinePending&&!status?.locked;
    if(!pending){o.resolve(display);o.resolve=o.reject=null;}
   }
  }catch(e){if(owner===o&&!o.fatal){
   globalThis.WIS?.Core?.Save?.diagnose?.('checkpoint',e);
   // A picker owns the normal save/retry controls. Reject its waiters so
   // restoration can replay the journal instead of waiting for a blocked ACK.
   if(o.reject||stopOnCommitError())stopWorker(o,e);
   else{error=String(e.message||e);onError(e);}
  }}finally{o.committing--;}});
 }
 function start(slot,initial,options={}){if(!/^[a-zA-Z0-9_.-]{1,64}$/.test(slot)||['__proto__','constructor','prototype'].includes(slot))return Promise.reject(Error('slot identity'));
  const old=owner;error=null;presentationError=null;clearClockTimer(old);old?.worker?.terminate();old?.reject?.(Error('session replaced'));for(const [key,group]of waiters){for(const w of group)w.reject(Error('session replaced'));waiters.delete(key);}
  const o={slot,quotes:new Map(),silence:0,committing:0,loaded:false,epoch:0,worker:null,replayed:false,reserved:0,stagedClock:null,clockTimer:null,clockDue:false,lastClockAt:null,sentClock:0,confirmedHigh:0};owner=o;
  const ready=new Promise((resolve,reject)=>{o.resolve=resolve;o.reject=reject;});
  void queue(async()=>{
   if(owner!==o)throw Error('session replaced');
   const fresh=()=>({initial,checkpoint:null,revision:0,receipts:{},journal:[],nextSeq:1,saveText:null});
   if(options.replace){
    // This initial frame is private. Until its first complete checkpoint is
    // committed, both the current owner and the previous rollback slot survive.
    if(typeof initial!=='string'||!D||!store.commitCheckpoint||store.commitCheckpoint!==store.commit)
     throw Error('atomic replacement unavailable');
    const plan=await store.prepareReplacement(slot,options.backup);
    if(owner!==o||o.fatal)throw Error('session replaced');
    slot=o.slot=plan.slot;o.epoch=plan.epoch;
    o.candidate={plan,record:fresh()};
   }else{
    const present=()=>Object.prototype.hasOwnProperty.call(data.slots,slot);
    if(!present()&&store.loadSlot){
     const prior=await store.loadSlot(slot);
     if(prior)data.slots[slot]=prior;
     if(owner!==o)throw Error('session replaced');
    }
    if(!present()&&typeof initial!=='string')throw Error('initial snapshot required');
    await write(d=>{
     if(!present())d.slots[slot]=fresh();
     d.epoch++;
    });
    if(owner!==o)throw Error('session replaced');
    o.epoch=data.epoch;
   }
   // Only creation of the transport can be retried here. Storage, ownership,
   // bundle and security failures keep their original stop conditions.
   try{o.worker=factory();}
   catch(e){stopWorker(o,e,transportFailure(e));return;}
   o.worker.onmessage=({data:m})=>accept(o,m);
   o.worker.onerror=e=>{e.preventDefault?.();stopWorker(o,e.message||'Worker error',true);};
   o.worker.onmessageerror=()=>stopWorker(o,'会话线程消息无法读取',true);
   const s=o.candidate?.record??data.slots[slot];o.replayFrom=s.journal[0]?.seq??s.nextSeq;o.replayThrough=s.nextSeq-1;const rebuildExport=store.needsExport?.(slot,s.saveRef)===true;
  const saveBlob=s.saveRef&&!rebuildExport?await store.readSave(slot,s.saveRef):undefined;if(owner!==o)throw Error('session replaced');const historicalOnline=(options.coldStart===true||options.replace===true)&&s.journal.length===0&&!Object.values(s.receipts).some(r=>r.status==='pending');o.loaded=true;send(o,{type:'load',...(o.candidate?{install:true}:{}),...(onClockWake?{clockWake:true}:{}),replayThrough:o.replayThrough,historicalOnline,incremental:!!(D&&store.commit),compactPaths:store.compactPaths===true,revision:s.revision,payload:s.checkpoint||s.initial,restore:!!s.checkpoint,...(rebuildExport?{rebuildExport:true}:{}),...(saveBlob?{saveBlob}:{})});}).catch(e=>stopWorker(o,e));return ready;
 }
 // An admitted heartbeat already survives a crash as an ordinary journal row.
 // While it is still private to admission, adjacent observations can extend it.
 function clearClockTimer(o){
  if(!o)return;
  if(o.clockTimer!==null)clearTimeout(o.clockTimer);
  o.clockTimer=null;o.clockDue=false;
 }
 function scheduleClock(o,clockWindow){
  if(o.clockTimer!==null||o.clockDue)return;
  const seq=o.stagedClock.seq;
  o.clockTimer=setTimeout(()=>{void queue(()=>{
   if(owner!==o||o.fatal||o.stagedClock?.seq!==seq)return;
   o.clockTimer=null;o.clockDue=true;
   if(o.sentClock<=o.confirmedHigh)sendClock(o);
  });},clockWindow);
 }
 function sendClock(o){
  const clock=o.stagedClock;
  if(!clock)return;
  clearClockTimer(o);o.stagedClock=null;o.lastClockAt=clock.body.at;o.sentClock=clock.seq;
  send(o,{type:'input',...clock});
 }
 function submit(body,clockWindow){
  const o=owner;
  if(!o)return Promise.reject(Error('no owner'));
  if(o.fatal)return Promise.reject(Error(error));
  if(bytes(body)>2048)return Promise.reject(Error('command too large'));
  if(o.reserved>=32)return Promise.reject(Error('command queue full'));
  const saved=clone(body),heartbeat=clockWindow!==undefined;
  o.reserved++;
  return queue(async()=>{
   if(owner!==o)throw Error('session replaced before admission');
   if(o.fatal)throw Error(error);
   if(o.candidate)throw Error('import installation pending');
   if(heartbeat&&!o.replayed)throw Error('clock before session replay');
   if(!heartbeat||o.stagedClock&&saved.at<o.stagedClock.body.at)sendClock(o);
   const previous=heartbeat?o.stagedClock:null,s=data.slots[o.slot];
   if(heartbeat&&!previous&&saved.at===o.lastClockAt)return o.sentClock;
   const seq=previous?previous.seq:s.nextSeq;
   if(!previous&&s.journal.length>=32)throw Error('command journal full');
   if(!previous||previous.body.at!==saved.at){
    let admitted;
    try{admitted=await store.append({slot:o.slot,epoch:o.epoch,seq,body:saved,...(previous?{previousClockAt:previous.body.at}:{})});}
    catch(e){e.sessionPhase='admission';throw e;}
    data={...data,slots:{...data.slots,[o.slot]:Object.assign(copySlot(s),admitted)}};
   }
   if(owner===o&&o.replayed&&!o.fatal){
    if(heartbeat){
     o.stagedClock={seq,body:saved};
     const previousSent=o.lastClockAt;
     if(previousSent===null||saved.at<previousSent||
        o.sentClock<=o.confirmedHigh&&saved.at-previousSent>=clockWindow)sendClock(o);
     else scheduleClock(o,clockWindow);
    }else{
     // Player input, speed changes, recovery and lifecycle commands are barriers.
     o.lastClockAt=null;send(o,{type:'input',seq,body:saved});
    }
   }
   return seq;
  }).finally(()=>{o.reserved--;});
 }
 function heartbeat(at,clockWindow){
  if(!Number.isSafeInteger(at)||at<0||!Number.isFinite(clockWindow)||clockWindow<0)return Promise.reject(Error('invalid heartbeat'));
  return submit({type:'clock',at},clockWindow);
 }
 async function command(body){const o=owner,seq=await submit(body);if(owner!==o)throw Error('session replaced after admission');return waitFor(o.slot,seq);}
 return {ready:()=>loaded,requestBalance,requestQuote,retryPresentation,checkHealth,start,submit,command,heartbeat,heartbeatInFlight:()=>!!owner&&owner.sentClock>owner.confirmedHigh,heartbeatPending:()=>!!owner&&(!!owner.stagedClock||owner.sentClock>owner.confirmedHigh),wait:seq=>loaded.then(()=>waitFor(owner?.slot,seq)),query(){if(owner)send(owner,{type:'query'});},hold(kind,value){if(owner)send(owner,{type:'hold',kind,value});},
  async switchTo(slot,initial,at){const old=owner?.slot;if(old)await command({type:'freeze',at});try{return await start(slot,initial);}catch(e){if(old)await start(old);throw e;}},restart(){if(!owner)return Promise.reject(Error('no owner'));return start(owner.slot);},
  replay(seq,body){if(!owner?.replayed)throw Error('session not ready');send(owner,{type:'input',seq,body});},
  exportSave(){const o=owner;return queue(async()=>{if(!o||owner!==o)throw Error('session replaced');const ref=data.slots[o.slot].saveRef;if(!ref)return null;const blob=await store.readSave(o.slot,ref);if(owner!==o)throw Error('session replaced');return blob.text;});},failed:()=>owner?.fatal===true,transportLost:()=>owner?.lostTransport===true,view:()=>display,error:()=>error,presentationError:()=>presentationError,activeSlot:()=>data?.active||null,record:()=>data&&clone(data),idle:()=>chain,
  close(){clearClockTimer(owner);owner?.worker?.terminate();owner?.reject?.(Error('session closed'));owner=null;for(const group of waiters.values())for(const w of group)w.reject(Error('session closed'));waiters.clear();}
 };
}
const api={create};if(typeof module==='object'&&module.exports)module.exports=api;else g.AsyncSessionController=api;
}(typeof window==='object'?window:globalThis));


