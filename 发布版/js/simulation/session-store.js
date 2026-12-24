// Isolated v2 store: small command records; exact numerical redo; atomic export reference.
(function(g){'use strict';
const D=g.SessionDelta,empty=()=>({active:null,epoch:0,slots:{}}),validSlot=s=>typeof s==='string'&&/^[a-zA-Z0-9_.-]{1,64}$/.test(s)&&!['__proto__','constructor','prototype'].includes(s),validRef=r=>typeof r==='string'&&/^[1-9]\d*:[1-9]\d*$/.test(r);
const digest=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
const hash=(v,text=JSON.stringify(v))=>digest(new TextEncoder().encode(text));
// Large full checkpoints and export files can each contain the rollback
// archive. Move only JSON/UTF-8 encoding to a private worker. The store owns
// the digest, transaction, version fence and ACK exactly as for small rows.
// The optional binary representation is reversible. All integrity proofs,
// log bounds and recovery still use the original JSON bytes, in key order.
function encodeRecord(value,codec){
 const text=JSON.stringify(value),bytes=new TextEncoder().encode(text);
 let packed=null;
 if(codec)try{packed=codec.encode(text);}catch{} // fall back to the original row
 return {bytes,packed};
}
function createRowEncoder(codec){
 let worker=null,serial=0,disabled=false;
 const jobs=new Map();
 function stop(){
  disabled=true;
  worker?.terminate();worker=null;
  for(const finish of jobs.values())finish(null);
  jobs.clear();
 }
 function encode(value,compact=false){
  const client=g.WIS?.Simulation?.WorkerClient;
  const local=()=>encodeRecord(value,compact?codec:null);
  if(disabled||!client?.spawnBlob)return local();
  if(!worker){
   try{
    const script=new Blob(['"use strict";const codec=',codec?.program||'null',';',encodeRecord.toString(),
     `;self.onmessage=({data:{id,value,compact}})=>{
      const {bytes,packed}=encodeRecord(value,compact?codec:null);
      self.postMessage({id,bytes,packed},packed?[bytes.buffer,packed.buffer]:[bytes.buffer]);
     };`],{type:'text/javascript'});
    worker=client.spawnBlob(script,{name:'wis-checkpoint-encoder'});
    worker.onmessage=({data})=>{
     const finish=jobs.get(data?.id);
     if(!finish||!(data.bytes instanceof Uint8Array)||!data.bytes.length)return stop();
     if(data.packed!=null&&(!(data.packed instanceof Uint8Array)||data.packed.length>=data.bytes.length))return stop();
     finish(data);
    };
    worker.onerror=e=>{e.preventDefault?.();stop();};
    worker.onmessageerror=stop;
   }catch(_){stop();return local();}
  }
  const id=++serial;
  return new Promise(resolve=>{
   const timer=setTimeout(stop,1500);
   jobs.set(id,bytes=>{clearTimeout(timer);jobs.delete(id);resolve(bytes);});
   try{worker.postMessage({id,value,compact});}catch(_){stop();}
  }).then(bytes=>bytes||local());
 }
 return {encode:async value=>(await encode(value)).bytes,checkpoint:value=>encode(value,true),stop};
}
// Exports and redo entries are plain, nonempty objects. Adding the last
// hash field replaces the closing brace with a comma and the field plus brace.
async function prepareHashedRow(blob,encoder,codec){
 const {bytes,packed}=encoder?{bytes:await encoder.encode(blob)}:encodeRecord(blob,codec);
 const hash=await digest(bytes);
 return {row:packed?{hash,packed}:{...blob,hash},size:bytes.length+D.bytes({hash})-1};
}
function commandValue(s){const c={nextSeq:s.nextSeq,journal:D.clone(s.journal)};if(!Number.isSafeInteger(c.nextSeq)||c.nextSeq<1||!Array.isArray(c.journal)||c.journal.length>32||D.bytes(c.journal)>65536)throw Error('command journal full or invalid');for(let i=0;i<c.journal.length;i++){const r=c.journal[i];if(r.seq!==c.nextSeq-c.journal.length+i||!r.body||D.bytes(r.body)>2048)throw Error('command sequence or size');}return c;}
const stateValue=s=>({initial:s.checkpoint?null:s.initial,checkpoint:s.checkpoint?JSON.parse(s.checkpoint):null,revision:s.revision});
// Older games restore same-origin IndexedDB slots directly, bypassing file import checks.
// Keep the wire baseline for later worker deltas. Only the stored branches
// differ. The digest and redo chain must both refer to those stored bytes.
function forStorage(value){
 const project=g.WIS?.Core?.SaveCompatibility?.storageEngine;
 if(!project)return value;
 if(value.checkpoint){
  const engine=project(value.checkpoint.engine);
  return engine===value.checkpoint.engine?value:{...value,checkpoint:{...value.checkpoint,engine}};
 }
 if(typeof value.initial==='string'&&value.initial.includes('"contractClock"')){
  let initial;
  try{initial=JSON.parse(value.initial);}catch{return value;}
  const engine=project(initial);
  if(engine!==initial)return {...value,initial:JSON.stringify(engine)};
 }
 return value;
}
function stateReaderFormat(value){
 const checkpoint=value.checkpoint;
 let engine=checkpoint?.engine;
 if(!checkpoint&&typeof value.initial==='string'){
  try{engine=JSON.parse(value.initial);}catch(_){return 4;} // An opaque initial payload cannot be certified for an older reader.
 }
 if(g.WIS?.Core?.SaveCompatibility?.adventurerFile?.(engine?.snapshot?.domain))return 14;
 if(g.WIS?.Core?.SaveCompatibility?.scienceFile?.(engine?.snapshot?.domain))return 13;
 if(engine?.settlementRule===6)return 12;
 // A rule-4 client would mistake the stored partial phase for a 100 ms tick.
 if(g.WIS?.Core?.SaveCompatibility?.needsChallengeHistory?.(engine?.snapshot?.domain))return 11;
 if(engine?.settlementRule===5)return 10;
 if(g.WIS?.Core?.SaveCompatibility?.needsNaturalPages?.(engine?.snapshot?.domain))return 9;
 if(g.WIS?.Core?.SaveCompatibility?.needsPaidReader?.(engine?.snapshot?.domain))return 8;
 if(engine?.snapshot?.domain?.meta?.challenges?.returnPoint)return 7;
 if(engine?.pendingTrainingCombo===true)return 5;
 if(engine?.pendingAction!=null||Object.values(checkpoint?.receipts||{}).some(receipt=>receipt?.status==='pending'))return 4;
 if(engine?.loop?.onlineAccumulator>0.1+1e-12||engine?.reservation?.seconds>0.1+1e-12)return 4;
 // Standalone store consumers without the game compatibility rules keep the conservative fence.
 return g.WIS?.Core?.SaveCompatibility?.readerFormat(engine?.snapshot?.domain,engine?.recovery)??4;
}
// Even a plain clock can register more income than an older engine can replay. A
// command stays guarded until the same transaction publishes its outcome.
function readableRoot(root){
 if(root.format===15)return root.rowCodec==='ledger-v1';
 return [2,3,4,5,7,8,9,10,11,12,13,14].includes(root.format)||root.format===6&&root.rollbackReader===1;
}
function slotReaderFormat(stateFormat,commands){
 const advInput=v=>v==='adventurer'||v==='职业者'||typeof v==='string'&&/^advQuest[0-8]$/.test(v);
 if(commands.journal.some(({body})=>body.group==='adventurer'||advInput(body.value)||body.args?.some?.(advInput)))return Math.max(stateFormat,14);
 const scienceInput=v=>v==='science'||v==='科幻'||typeof v==='string'&&/^sci(Answer|Brain|Empire|Forest|Heat|Revolt)$/.test(v);
 if(commands.journal.some(({body})=>body.group==='science'||scienceInput(body.value)||body.args?.some?.(scienceInput)))return Math.max(stateFormat,13);
 if(commands.journal.some(row=>row.body.group==='challenges'&&row.body.method==='startChallenge'))return Math.max(stateFormat,7);
 if(commands.journal.some(row=>row.body.type==='trainingCombo'))return Math.max(stateFormat,5);
 return Math.max(stateFormat,commands.journal.length?4:2);
}
async function open({name,recoverExport=false,existingOnly=false,mode='delta',maxRecords=32,maxBytes=524288,compact=false}={}){
 if(!name||!['delta','full'].includes(mode)||!Number.isSafeInteger(maxRecords)||maxRecords<1||!Number.isSafeInteger(maxBytes)||maxBytes<1)throw Error('store options');
 const missingExports=new Map();
 const db=await new Promise((resolve,reject)=>{
  const r=indexedDB.open(name,1);let blocked=false;
  r.onblocked=()=>{blocked=true;reject(Error('存档数据库被占用，请关闭其他游戏页面后重试'));};
  r.onupgradeneeded=()=>{if(blocked||existingOnly)r.transaction.abort();else r.result.createObjectStore('kv');};
  r.onsuccess=()=>{if(blocked)r.result.close();else resolve(r.result);};
  r.onerror=()=>reject(r.error);
 });
 let version=0,manifest=null,cache=new Map(),loaded=false,unavailableSlots=new Set(),unavailableFormat=4,fault=null,legacyLoaded=false;
 const codec=compact?g.WIS?.Core?.Save?.rowCodec:null,encoder=createRowEncoder(codec);
 let packedOnDisk=false;
 function restoreRecord(row,base,integrity,limit){
  if(!row||!Object.prototype.hasOwnProperty.call(row,'packed'))return row;
  const reader=g.WIS?.Core?.Save?.rowCodec;
  // Packed rows are only emitted with chain integrity. Missing metadata
  // must not downgrade a packed base to a pre-chain compatibility path.
  if(!reader||!packedOnDisk||integrity!=='chain-v1'||Object.keys(row).length!==(base?3:2)||
    typeof row.hash!=='string'||base&&!Number.isSafeInteger(row.serial))throw Error('unknown checkpoint encoding');
  const original=JSON.parse(reader.decode(row.packed,limit));
  if(!original||typeof original!=='object'||Array.isArray(original)||'hash' in original)throw Error('invalid checkpoint record');
  return base?{serial:row.serial,value:original,hash:row.hash}:{...original,hash:row.hash};
 }
 const metrics={transactions:0,appends:0,checkpoints:0,deltas:0,logicalBytes:0,prepareMs:0,appendPrepareMs:0,transactionMs:0,maxPrepareMs:0,maxSubmitMs:0,aborts:0,exportWrites:0};
 const key=(slot,part)=>'slot/'+slot+'/'+part;
 function transientAbort(error){
  if(error&&error.name!=='AbortError')return false;
  g.WIS?.Core?.Save?.diagnose?.('storage-retry',error||{code:'storage-abort'});
  return true;
 }
 // Reissue every request together. Results from an aborted transaction must
 // never be mixed with the root or rows of a later one.
 function readTransaction(plan,retry=true){
  return new Promise((resolve,reject)=>{
   const t=db.transaction('kv','readonly'),result=plan(t.objectStore('kv'));
   t.oncomplete=()=>{try{resolve(result());}catch(e){reject(e);}};
   t.onabort=()=>{
    metrics.aborts++;
    if(retry&&transientAbort(t.error))resolve(readTransaction(plan,false));
    else reject(t.error||Error('read aborted'));
   };
  });
 }
 function readRows(){
  return readTransaction(s=>{
   const k=s.getAllKeys(),v=s.getAll();
   return ()=>new Map(k.result.map((key,i)=>[key,v.result[i]]));
  });
 }
 async function checkBlob(blob,id,liveEncoder){
  if(!validRef(id)||!blob||blob.id!==id||typeof blob.text!=='string')throw Error('saved export missing or corrupt');
  const file={id:blob.id,text:blob.text};
  // The periodic full export is read back from IndexedDB before publication.
  // Verify the bytes actually read, without encoding that large file on the
  // UI thread a second time. Startup and rescue need no worker dependency.
  const actual=liveEncoder&&file.text.length>=200000
    ?await digest(await liveEncoder.encode(file)):await hash(file);
  if(actual!==blob.hash)throw Error('saved export missing or corrupt');
  return file;
 }
 async function load({inspectOnly=false,archives=false}={}){loaded=false;const rows=await readRows(),root=rows.get('@root');packedOnDisk=root?.format===15;if(!root){if(rows.size)throw Error('orphan records: root manifest missing');version=0;manifest={active:null,epoch:0,slots:[]};cache=new Map();unavailableSlots=new Set();legacyLoaded=false;loaded=true;return empty();}
  // Tap rollback builds used the same verified rows under a channel-specific root.
  const tapRollback=root.format===6&&root.rollbackReader===1;
  if(root.format!==15&&root.rowCodec!==undefined||root.format!==undefined&&!readableRoot(root))throw Error('store format');
  const next={active:root.active,epoch:root.epoch,slots:{}},c=new Map();
  if(root.active!==null&&(!validSlot(root.active)||!root.slots.includes(root.active)))throw Error('active slot missing');
  const unavailable=new Set();
  async function readSlot(slot){
   const h=rows.get(key(slot,'head')),base=restoreRecord(rows.get(key(slot,'base')),true,h?.integrity);
   if(!h||!base||!Number.isSafeInteger(h.count)||h.count<0||h.count>maxRecords||
      !Number.isSafeInteger(h.bytes)||h.bytes<0||h.bytes>maxBytes||h.baseSerial!==base.serial)throw Error('checkpoint/log bounds');
   let value=D.freeze(base.value),serial=base.serial,size=0,digest=null;
   if(h.integrity!==undefined&&h.integrity!=='chain-v1')throw Error('unknown integrity format');
   if(h.integrity){digest=await hash(value);if(digest!==base.hash)throw Error('base integrity');}
   for(let i=0;i<h.count;i++){const row=restoreRecord(rows.get(key(slot,'log/'+i)),false,h.integrity,h.bytes-size);if(!row||row.previous!==serial||row.serial!==serial+1)throw Error('redo gap');
    if(h.integrity){const {hash:expected,...content}=row;if(row.previousHash!==digest||await hash(content)!==expected)throw Error('redo chain integrity');digest=expected;}
    value=D.applyShared(value,row.ops,packedOnDisk&&h.integrity==='chain-v1'?'stored':false);serial=row.serial;size+=D.bytes(row);
   }
   if(serial!==h.serial||size!==h.bytes||(h.integrity?digest:await hash(value))!==h.hash)throw Error('redo integrity');
   const row=rows.get(key(slot,'commands'));if(root.format!==undefined&&!row)throw Error('missing command metadata');const commands=commandValue(row?row.value:value);if(row&&await hash(commands)!==row.hash)throw Error('command integrity');const ref=value.checkpoint?.engine?.saveRef||null;if(ref){
    try{await checkBlob(rows.get(key(slot,'save')),ref);missingExports.delete(slot);}
    catch(error){
     if(!recoverExport||slot!==root.active||!validRef(ref)||!value.checkpoint?.engine?.snapshot?.domain||
        error.message!=='saved export missing or corrupt')throw error;
     missingExports.set(slot,ref);
    }
   }
   c.set(slot,{head:h,value,stateFormat:stateReaderFormat(value),text:JSON.stringify(value),commands,commandText:JSON.stringify(commands),saveRef:ref});next.slots[slot]={initial:value.initial,checkpoint:value.checkpoint?JSON.stringify(value.checkpoint):null,revision:value.revision,...D.clone(commands),receipts:D.clone(value.checkpoint?.receipts||{}),saveRef:ref,saveText:null};
  }
  for(const slot of root.slots){
   if(!validSlot(slot))throw Error('slot identity');
   try{await readSlot(slot);}catch(error){
    if(!(archives&&inspectOnly)&&(!root.active||slot===root.active))throw error;
    unavailable.add(slot);
   }
  }
  // A separate read-only handle can enumerate intact inactive checkpoints
  // even when the active one is corrupt. Never promote it to a writable cache.
  if(inspectOnly&&archives){
   return root.slots.filter(slot=>slot!==root.active).map(slot=>{
    const entry=c.get(slot),engine=entry?.value.checkpoint?.engine;
    return {slot,pending:entry?.commands.journal.length||0,
     checkpoint:engine?.snapshot?.domain?JSON.stringify(engine):null};
   });
  }
  // Preserve unverifiable inactive records while the healthy active slot continues.
  unavailableFormat=Math.max(4,root.format||2);
  let required=unavailable.size?unavailableFormat:(tapRollback?2:(root.format||2));
  for(const entry of c.values())required=Math.max(required,slotReaderFormat(entry.stateFormat,entry.commands));
  if(!inspectOnly&&(required>(root.format||2)||(tapRollback&&!unavailable.size))){
   // A previous writer may already have put newer data behind a format-2 root.
   // Fence it before handing the caller a usable slot. The version check also
   // stops a tab that loaded the database before this migration from taking it over.
   const legacyRows=[];
   if(root.format===undefined)for(const [slot,entry] of c)if(!rows.has(key(slot,'commands'))){
    legacyRows.push([key(slot,'commands'),{value:entry.commands,hash:await hash(entry.commands,entry.commandText)}]);
   }
   const upgraded={...root,format:required,version:root.version+1};
   if(tapRollback)delete upgraded.rollbackReader;
   await transaction(root.version,upgraded,(_,put)=>{
    for(const [rowKey,row] of legacyRows)put(row,rowKey);
   });
  }else{
   version=root.version;manifest={active:root.active,epoch:root.epoch,slots:[...root.slots]};legacyLoaded=root.format===undefined;
  }
  unavailableSlots=unavailable;cache=c;loaded=true;return next;
 }
 async function transaction(expected,root,work,{queueWrites=false,retryAbort=false}={}){
  // Every writer, including command-only and recovery paths, keeps the
  // reader fence once a binary record has actually been committed.
  if(packedOnDisk||root.format===15){root.format=15;root.rowCodec='ledger-v1';}
  // An unreadable inactive rollback slot still needs the original reader fence.
  if(root.format===6&&unavailableFormat===6)root.rollbackReader=1;
  const t0=performance.now();
  let written=0;
  // Only a completed abort proves the transaction did not take effect.
  // Repeat the same immutable rows once, including the root version fence.
  // Only the current slot's ordinary journal and checkpoint may opt in.
  // Import, slot changes and recovery must surface even the first abort.
  for(let attempt=0;attempt<2;attempt++){
   written=0;
   const committed=await new Promise((resolve,reject)=>{const t=db.transaction('kv','readwrite'),s=t.objectStore('kv');let why=null,first=true;const put=(value,k,size)=>{written+=size??D.bytes(value);const r=s.put(value,k);if(first&&fault==='after-request')r.onsuccess=()=>{why=Error('injected request-success abort');t.abort();};first=false;};
   const submit=()=>{const begin=performance.now();work(s,put);put(root,'@root');metrics.maxSubmitMs=Math.max(metrics.maxSubmitMs,performance.now()-begin);if(fault==='before-complete'){why=Error('injected atomic abort');t.abort();}};
   t.oncomplete=()=>resolve(true);
   t.onabort=()=>{
    metrics.aborts++;
    if(retryAbort&&!attempt&&!why&&transientAbort(t.error)){resolve(false);return;}
    reject(why||t.error||Error('transaction aborted'));
   };
   // Requests run in order, but all writes remain provisional until completion.
   // A stale root aborts this same transaction, including writes queued below.
   s.get('@root').onsuccess=e=>{try{if((e.target.result?.version||0)!==expected)throw Error('stale durable writer');if(!queueWrites)submit();}catch(e){why=e;t.abort();}};
   if(queueWrites)try{submit();}catch(e){why=e;t.abort();}
   });
   if(committed)break;
  }
  packedOnDisk=root.format===15;
  metrics.transactions++;metrics.transactionMs+=performance.now()-t0;metrics.logicalBytes+=written;version=root.version;legacyLoaded=false;manifest={active:root.active,epoch:root.epoch,slots:root.slots};
 }
 function formatAfterUpdate(slot,stateFormat,commands){
  let required=slotReaderFormat(stateFormat,commands);
  for(const [other,entry] of cache)if(other!==slot)required=Math.max(required,slotReaderFormat(entry.stateFormat,entry.commands));
  return unavailableSlots.size?Math.max(unavailableFormat,required):required;
 }
 async function append({slot,epoch,seq,body,previousClockAt}){
  if(!loaded)throw Error('load required');
  if(legacyLoaded)throw Error('legacy layout requires write upgrade');
  const expected=version,start=performance.now(),old=cache.get(slot);
  if(!validSlot(slot)||!old||manifest.epoch!==epoch)throw Error('stale command owner');
  if(!Number.isSafeInteger(seq))throw Error('command sequence');
  if(D.bytes(body)>2048)throw Error('command too large');
  const journal=old.commands.journal.slice();
  if(previousClockAt!==undefined){
   // Only the controller's still-unsent tail may change. Compare its saved
   // timestamp as well as its sequence; an aborted write keeps the old row.
   const tail=journal[journal.length-1];
   if(seq!==old.commands.nextSeq-1||!tail||tail.seq!==seq||tail.body.type!=='clock'||tail.body.at!==previousClockAt||
      Object.keys(tail.body).length!==2||body.type!=='clock'||Object.keys(body).length!==2||!Number.isSafeInteger(previousClockAt)||!Number.isSafeInteger(body.at)||body.at<previousClockAt)throw Error('stale heartbeat watermark');
   journal.pop();
  }else if(seq!==old.commands.nextSeq)throw Error('command sequence');
  journal.push({seq,body});
  const commands=commandValue({nextSeq:seq+1,journal}),text=JSON.stringify(commands),
   root={format:formatAfterUpdate(slot,old.stateFormat,commands),version:expected+1,...manifest,slots:[...manifest.slots]},row={value:commands,hash:await hash(commands,text)};
  metrics.appendPrepareMs+=performance.now()-start;
  await transaction(expected,root,(_,put)=>put(row,key(slot,'commands')),{
   queueWrites:true,retryAbort:manifest.active===slot&&!old.value.checkpoint?.engine?.importHeld&&
    body?.type!=='importHold'&&body?.type!=='importRelease'
  });
  cache.set(slot,{...old,commands,commandText:text});metrics.appends++;return D.clone(commands);
 }
 async function write(next,exported){if(!loaded)throw Error('load required');const expected=version,start=performance.now(),root={format:[...unavailableSlots].some(slot=>!Object.prototype.hasOwnProperty.call(next.slots,slot))?unavailableFormat:2,version:expected+1,active:next.active,epoch:next.epoch,slots:[...new Set([...Object.keys(next.slots),...unavailableSlots])]};
  // Capture all caller-owned inputs before the first async hash.
  const inputs=Object.entries(next.slots).map(([slot,s])=>{if(!validSlot(slot))throw Error('slot identity');return {slot,value:stateValue(s),commands:commandValue(s)};}),exportInput=exported?{slot:exported.slot,blob:{id:exported.blob?.id,text:exported.blob?.text}}:null,changes=[];
  if(exportInput&&!root.slots.includes(exportInput.slot))throw Error('export slot missing');let exportRow=null;
  for(const input of inputs){const {slot,value,commands}=input,text=JSON.stringify(value),commandText=JSON.stringify(commands),old=cache.get(slot),changed=old?.text!==text,ref=value.checkpoint?.engine?.saveRef||null;let state=null;
   const stored=changed?forStorage(value):old.stored||value;
   const stateFormat=changed?stateReaderFormat(value):old.stateFormat;
   root.format=Math.max(root.format,slotReaderFormat(stateFormat,commands));
   if(ref&&!validRef(ref))throw Error('save reference');if(exportInput?.slot===slot){const b=exportInput.blob;if(ref!==b.id||b.id!==root.epoch+':'+value.revision||typeof b.text!=='string'||ref===old?.saveRef)throw Error('save version mismatch');exportRow=await prepareHashedRow(b);}else if(ref!==(old?.saveRef||null))throw Error('missing new saved export');
   if(changed){
    const serial=(old?.head.serial||0)+1;
    let row=null,size=0,full=!old||!!old.head.integrity||mode==='full'||old.head.count>=maxRecords;
    if(!full){
     row={previous:serial-1,serial,ops:D.diff(old.stored||old.value,stored)};
     size=D.bytes(row);
     full=old.head.bytes+size>maxBytes;
    }
    const head={serial,baseSerial:full?serial:old.head.baseSerial,count:full?0:old.head.count+1,bytes:full?0:old.head.bytes+size,hash:await hash(stored,stored===value?text:undefined)};state={row,full,head,size};}
   // Legacy layout has no separate command record even if its text is unchanged.
   const commandsChanged=old?.commandText!==commandText||Object.prototype.hasOwnProperty.call(old?.value||{},'journal')||!old;
   const commandRow=commandsChanged?{value:commands,hash:await hash(commands,commandText)}:null;changes.push({slot,value,stored,stateFormat,text,commands,commandText,old,state,commandRow,saveRef:ref});
  }
  const prep=performance.now()-start;metrics.prepareMs+=prep;metrics.maxPrepareMs=Math.max(metrics.maxPrepareMs,prep);
  await transaction(expected,root,(s,put)=>{for(const c of changes){if(c.state){const {head,row,full}=c.state;if(full){put({serial:head.serial,value:c.stored},key(c.slot,'base'));for(let i=0;i<(c.old?.head.count||0);i++)s.delete(key(c.slot,'log/'+i));}else put(row,key(c.slot,'log/'+c.old.head.count),c.state.size);put(head,key(c.slot,'head'));}if(c.commandRow)put(c.commandRow,key(c.slot,'commands'));}if(exportRow)put(exportRow.row,key(exportInput.slot,'save'),exportRow.size);for(const [slot,old]of cache)if(!root.slots.includes(slot)){for(const p of ['base','head','commands','save'])s.delete(key(slot,p));for(let i=0;i<old.head.count;i++)s.delete(key(slot,'log/'+i));}});
  for(const c of changes){unavailableSlots.delete(c.slot);cache.set(c.slot,{head:c.state?.head||c.old.head,value:c.value,stored:c.stored===c.value?null:c.stored,stateFormat:c.stateFormat,text:c.text,commands:c.commands,commandText:c.commandText,saveRef:c.saveRef});if(c.state)metrics[c.state.full?'checkpoints':'deltas']++;}for(const slot of [...cache.keys()])if(!root.slots.includes(slot))cache.delete(slot);if(exportRow)metrics.exportWrites++;
 }
 // Normal confirmation captures only this immutable wire packet. Other slots
 // and the old cache stay private and untouched until transaction.oncomplete.
 async function commit(packet){
  if(!loaded||legacyLoaded)throw Error('load/upgrade required');
  const {slot,epoch,revision,baseRevision,encoding='full',payload}=packet;
  const expected=version,start=performance.now(),old=cache.get(slot);
  if(!validSlot(slot)||!old||epoch!==manifest.epoch||!Number.isSafeInteger(revision)||revision!==old.value.revision+1)throw Error('stale checkpoint owner/revision');
  if(typeof payload!=='string'||!['full','delta'].includes(encoding))throw Error('checkpoint encoding');
  if(encoding==='delta'&&(!old.value.checkpoint||baseRevision!==old.value.revision))throw Error('checkpoint base mismatch');
  const wire=JSON.parse(payload),checkpoint=encoding==='delta'?D.applyShared(D.freeze(old.value.checkpoint),wire,!!codec):D.freeze(wire);
  if(!checkpoint?.engine?.snapshot?.domain||checkpoint.engine.saveText!==null||!Number.isSafeInteger(checkpoint.high)||checkpoint.high<(old.value.checkpoint?.high||0)||checkpoint.high>=old.commands.nextSeq||JSON.stringify(checkpoint.receipts)!==JSON.stringify(packet.receipts))throw Error('checkpoint framing');
  const value={initial:null,checkpoint,revision},commands=commandValue({nextSeq:old.commands.nextSeq,journal:old.commands.journal.filter(c=>c.seq>checkpoint.high)}),commandText=JSON.stringify(commands);
  const blob=packet.saveBlob?{id:packet.saveBlob.id,text:packet.saveBlob.text}:null,ref=checkpoint.engine.saveRef||null;
  if(ref&&!validRef(ref))throw Error('save reference');
  if(blob){if(ref!==blob.id||ref!==epoch+':'+revision||typeof blob.text!=='string'||ref===old.saveRef)throw Error('save version mismatch');}
  else if(ref!==old.saveRef)throw Error('missing new saved export');
  const stored=forStorage(value);
  const stateFormat=stateReaderFormat(value);
  const root={format:formatAfterUpdate(slot,stateFormat,commands),version:expected+1,...manifest,active:slot,slots:[...manifest.slots]},serial=old.head.serial+1;
  let full=encoding==='full'||mode==='full'||old.head.integrity!=='chain-v1'||old.head.count>=maxRecords,row=null,rowBytes=0;
  // Each digest depends only on the validated packet. Prepare them together,
  // then keep the same single transaction and durable acknowledgement.
  let baseBytes,packedBase;
  async function prepareState(){
   if(!full){
    const patches=stored===value&&!old.stored?wire:
     D.compactDiff((old.stored||old.value).checkpoint,stored.checkpoint);
    const draft=codec&&Array.isArray(patches)&&patches.length>=24?D.packPaths(patches):patches;
    const ops=D.checkpointOps(draft,revision);
    if(!Array.isArray(ops))root.format=15;
    const content={previous:serial-1,serial,previousHash:old.head.hash,ops};
    const encoded=await prepareHashedRow(content,null,codec);
    row=encoded.row;
    rowBytes=encoded.size;
    if(old.head.bytes+rowBytes<=maxBytes)return row.hash;
    full=true;
   }
   const large=payload.length>=200000||checkpoint.engine.snapshot.domain.core?.preferences?.rollbackSourceJson?.length>=200000;
   const {bytes,packed}=large?await encoder.checkpoint(stored):encodeRecord(stored,codec);
   packedBase=packed;
   baseBytes=bytes.length;
   return digest(bytes);
  }
  const [stateHash,commandHash,exportRow]=await Promise.all([prepareState(),
   commandText!==old.commandText?hash(commands,commandText):null,blob?prepareHashedRow(blob,blob.text.length>=200000?encoder:null):null]);
  const head={serial,baseSerial:full?serial:old.head.baseSerial,count:full?0:old.head.count+1,bytes:full?0:old.head.bytes+rowBytes,hash:stateHash,integrity:'chain-v1'};
  if(full?packedBase:row.packed)root.format=15;
  const commandRow=commandHash===null?null:{value:commands,hash:commandHash};
  const prep=performance.now()-start;metrics.prepareMs+=prep;metrics.maxPrepareMs=Math.max(metrics.maxPrepareMs,prep);
  await transaction(expected,root,(s,put)=>{
   if(full){
    // Keep the byte limits in expanded units. Track actual payload bytes separately.
    const record=packedBase?{serial,packed:packedBase,hash:stateHash}:{serial,value:stored,hash:stateHash};
    const size=packedBase?packedBase.byteLength+D.bytes({serial,hash:stateHash}):baseBytes+D.bytes({serial,value:null,hash:stateHash})-4;
    put(record,key(slot,'base'),size);
    for(let i=0;i<old.head.count;i++)s.delete(key(slot,'log/'+i));
   }
   else put(row,key(slot,'log/'+old.head.count),row.packed?row.packed.byteLength+D.bytes({hash:row.hash}):rowBytes);
   put(head,key(slot,'head'));if(commandRow)put(commandRow,key(slot,'commands'));if(exportRow)put(exportRow.row,key(slot,'save'),exportRow.size);
  },{retryAbort:manifest.active===slot&&!old.value.checkpoint?.engine?.importHeld&&!checkpoint.engine.importHeld});
  cache.set(slot,{head,value,stored:stored===value?null:stored,stateFormat,text:null,commands,commandText,saveRef:ref});metrics[full?'checkpoints':'deltas']++;if(exportRow)metrics.exportWrites++;
  return checkpoint;
 }
 async function readSave(slot,id){
  if(!validSlot(slot))throw Error('slot identity');
  if(!id)return null;
  const row=await readTransaction(s=>{
   const request=s.get(key(slot,'save'));
   return ()=>request.result;
  });
  return checkBlob(row,id,encoder);
 }
 // Read the active, durable export without the controller command queue.
 // The immutable checkpoint cache is published only after transaction completion.
 function rescueOwner(){
  const slot=manifest?.active,entry=cache.get(slot);
  if(!loaded||!validSlot(slot)||!entry)throw Object.assign(Error('missing active slot'),{code:'snapshot-unavailable'});
  return {slot,entry,epoch:manifest.epoch};
 }
 function mirrorCheckpoint(){
  const engine=rescueOwner().entry.value.checkpoint?.engine;
  if(!engine?.snapshot?.domain)throw Object.assign(Error('missing checkpoint'),{code:'snapshot-unavailable'});
  return D.freeze(engine);
 }
 function rescueCheckpoint(){return JSON.stringify(mirrorCheckpoint());}
 async function rescueSave(){
  const {slot,entry,epoch}=rescueOwner(),id=entry.saveRef;
  if(!id)throw Object.assign(Error('missing saved file'),{code:'snapshot-unavailable'});
  const result=await readTransaction(s=>{
   const root=s.get('@root'),file=s.get(key(slot,'save'));
   return ()=>({root:root.result,file:file.result});
  });
  const stale=()=>Object.assign(Error('snapshot changed'),{code:'snapshot-changed'});
  if(result.root?.active!==slot||result.root.epoch!==epoch||result.file?.id!==id)throw stale();
  const blob=await checkBlob(result.file,id);
  if(manifest.active!==slot||manifest.epoch!==epoch)throw stale();
  return blob.text;
 }
 // Emergency import is performed by an isolated owner after explicit confirmation.
 // A new slot is published atomically. The old slot and journal remain untouched.
 async function recoveryAnchor(){
  const root=await readTransaction(s=>{
   const request=s.get('@root');
   return ()=>request.result;
  });
  if(!root||!readableRoot(root)||!Number.isSafeInteger(root.version)||
     !Number.isSafeInteger(root.epoch)||!Array.isArray(root.slots)||!root.slots.every(validSlot)||
     !root.slots.includes(root.active))throw Error('无法确认活动槽版本，仅可检查和备份');
  return root;
 }
 async function stageRecovery(anchor,initial){
  const prior=await recoveryAnchor();
  if(JSON.stringify(prior)!==JSON.stringify(anchor)||typeof initial!=='string')throw Error('检查期间进度已切换，请重新检查');
  const slot='recovered-'+(prior.version+1);
  if(prior.slots.includes(slot)||!Number.isSafeInteger(prior.version+1)||!Number.isSafeInteger(prior.epoch+1))throw Error('恢复槽已占用');
  const value=forStorage({initial,checkpoint:null,revision:0}),commands={nextSeq:1,journal:[]};
  const digest=await hash(value),commandHash=await hash(commands);
  const next={format:Math.max(10,prior.format||0,stateReaderFormat(value)),version:prior.version+1,epoch:prior.epoch+1,active:slot,slots:[...prior.slots,slot]};
  await transaction(prior.version,next,(store)=>{
   store.add({serial:1,value,hash:digest},key(slot,'base'));
   store.add({serial:1,baseSerial:1,count:0,bytes:0,hash:digest,integrity:'chain-v1'},key(slot,'head'));
   store.add({value:commands,hash:commandHash},key(slot,'commands'));
  });
 }
 function activeTheme(){
  const theme=cache.get(manifest?.active)?.value.checkpoint?.engine?.snapshot?.domain?.core?.preferences?.theme;
  return theme==='dark'||theme==='light'?theme:null;
 }
 return {compactPaths:!!codec,recoveryAnchor,stageRecovery,needsExport:(slot,id)=>!!id&&missingExports.get(slot)===id,load,write,append,commit,commitCheckpoint:commit,readSave,rescueSave,rescueCheckpoint,mirrorCheckpoint,activeTheme,metrics,setFault:v=>{fault=v;},inspect:()=>Object.fromEntries([...cache].map(([k,v])=>[k,{...v.head}])),close:()=>{encoder.stop();db.close();}};
}
g.SessionStore={open};
}(typeof window==='object'?window:globalThis));

