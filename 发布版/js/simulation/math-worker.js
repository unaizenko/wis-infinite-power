(function defineMathWorker(WIS) {
  'use strict';
  const P=WIS.Simulation.WorkerProtocol;
  let serial=0;
  function spawn(){
    if(typeof Worker!=='function'||!WIS.Simulation.MathWorkerBundle)throw Error('Worker unavailable');
    const bundle=WIS.Simulation.MathWorkerBundle;
    const script=WIS.Simulation.WorkerClient.bundleBlob(bundle);
    return WIS.Simulation.WorkerClient.spawnBlob(script,{name:'wis-pure-math'});
  }
  // Only a completed preview may lend its idle thread to another request.
  // Inputs, request IDs and callbacks always belong to a single job.
  const idle=[],waitingPreviews=new Set();
  let activePreviews=0;
const hidden=()=>typeof document!=='undefined'&&document.hidden;
function clearIdle(){
while(idle.length){
const slot=idle.pop();
clearTimeout(slot.timer);
slot.worker.terminate();
}
}
if(typeof document!=='undefined')document.addEventListener?.('visibilitychange',()=>{if(hidden())clearIdle();});
window.addEventListener?.('pagehide',clearIdle);
  // Ordinary rows arrive in bursts. Let a completed thread take the next
  // fresh request without copying its listeners, packet or candidate.
  function drainPreviews(){
    while(waitingPreviews.size&&activePreviews<2&&(idle.length||!activePreviews)){
      waitingPreviews.values().next().value();
    }
  }
  function acquire(){
    const slot=idle.pop();
    if(!slot)return spawn();
    clearTimeout(slot.timer);
    if(slot.bundle===WIS.Simulation.MathWorkerBundle)return slot.worker;
    slot.worker.terminate();
    return spawn();
  }
  function release(worker,bundle){
    worker.onmessage=worker.onerror=worker.onmessageerror=null;
    if(hidden()||bundle!==WIS.Simulation.MathWorkerBundle||idle.length>=1){worker.terminate();return;}
    const slot={worker,bundle};
    idle.push(slot);
    slot.timer=setTimeout(()=>{
      const i=idle.indexOf(slot);
      if(i>=0){idle.splice(i,1);worker.terminate();}
    },15000);
  }
  // A confirmation can supersede a display window while the worker is still
  // computing. Detach the old owner immediately. Keep just the thread until
  // its terminal message, never its snapshot, result decoder or callbacks.
  let retiring=null;
  function retire(worker,bundle,id,build){
    const slot=retiring={resume:null};
    const timeout=setTimeout(()=>finish(false),1000);
    function finish(ok){
      if(retiring!==slot)return;
      retiring=null;clearTimeout(timeout);
      if(ok)release(worker,bundle);
      else worker.terminate();
      slot.resume?.();
    }
    worker.onerror=e=>{e.preventDefault?.();finish(false);};
    worker.onmessageerror=()=>finish(false);
    worker.onmessage=({data:m})=>{
      if(m?.requestId!==id)return;
      if(m.protocol!==1||m.build!==build)return finish(false);
      if(m.type!=='progress')finish(m.type==='result'&&typeof m.payload==='string');
    };
  }
  // The getter can be retained by a visible row or the engine's object
  // shape cache. Its lexical parent must not own a snapshot or a worker.
  function balanceRow({display,exact}){
    // Only affordability hints need the exact tail. Never compare a projected
    // Decimal with a price or retain decoded amounts beyond this row.
    const row={display};
    for(const key of ['joules','power','mana','immortalPower']){
      let amount;
      Object.defineProperty(row,key,{enumerable:true,get(){
        if(amount===undefined){
          try{amount=WIS.Core.Amount.read(JSON.parse(exact[key]));}
          catch(_){amount=null;} // Malformed optional hint: use confirmed funds.
        }
        return amount;
      }});
    }
    return row;
  }
  function createWork(kind,snapshot,request={}, {local,isCurrent=()=>true,factory=spawn,confirmedDomain,previewWire,balanceRequest,urgent=true}={}){
    const id=++serial,build=WIS.Core.Build.buildId,listeners=new Set();
    let phase='new',worker=null,timer=null,packet=null,value,localWork=null,progress=0,error=null;
    const valid=()=>phase!=='cancelled'&&isCurrent();
    const check=()=>{if(!valid())throw Object.assign(Error('计算输入已失效'),{code:'rank-work-stale'});};
    const preview=(kind==='balance-window'||kind==='source-preview'||kind==='breathing-preview'||kind==='martial-preview');
    const reusable=factory===spawn&&preview;
    const windowJob=reusable&&kind==='balance-window'&&request.displayWindow===true;
    const shared=reusable&&kind!=='balance-window';
    let bundle=null,cancelRead=null,leased=false,sessionTried=false;
    function startQueued(){
      if(!waitingPreviews.delete(startQueued))return;
      clearTimeout(timer);timer=null;
      if(!valid()){phase='cancelled';listeners.clear();return;}
      start(true);
    }
    // Old Tap migrations kept a full rollback file in preferences. Only
    // previews can omit it. Never edit the session or a save checkpoint.
    function previewDomain(domain){
      const prefs=domain?.core?.preferences;
      if(!preview||typeof prefs?.rollbackSourceJson!=='string')return domain;
      const {rollbackSourceJson,...preferences}=prefs;
      return {...domain,core:{...domain.core,preferences}};
    }
    const stop=()=>{
      waitingPreviews.delete(startQueued);
      if(cancelRead){cancelRead();cancelRead=null;}
      if(timer!==null)clearTimeout(timer);
      timer=null;
      if(worker&&reusable&&phase==='received')release(worker,bundle);
      else worker?.terminate();
      worker=null;
      if(leased){leased=false;activePreviews--;drainPreviews();}
    };
    const wake=()=>{if(valid())for(const listener of [...listeners])listener();};
    function waitingForReply(){
      if(phase!=='waiting')return false;
      if(valid())return true;
      phase='cancelled';listeners.clear();stop();return false;
    }
    const fallback=()=>{stop();phase='local';packet=null;wake();};
    const arm=()=>{if(timer!==null)clearTimeout(timer);const token=setTimeout(()=>{if(timer!==token||phase!=='waiting')return;stop();phase='error';error=Object.assign(Error('计算暂时无进展，请重试'),{code:'math-worker-timeout'});wake();},30000);timer=token;};
    function validResult(result){
      if(!result||typeof result!=='object')return false;
      const A=WIS.Core.Amount,B=WIS.Core.BigNum,numeric=value=>A.isAmount(value)||B.isDecimal(value);
      const records=(rows,ids)=>Array.isArray(rows)&&rows.length===ids.length&&rows.every((row,i)=>row&&row.id===ids[i]&&
        typeof row.name==='string'&&typeof row.resource==='string'&&typeof row.unit==='string'&&B.isDecimal(row.raw)&&B.isDecimal(row.final)&&Array.isArray(row.extra));
      if(kind==='balance-window'){
        const keys=['joules','power','mana','immortalPower'];
        if(!Array.isArray(result.rows)||result.rows.length!==request.times.length)return false;
        if(!request.displayWindow)return result.rows.every(row=>row&&keys.every(k=>A.isAmount(row[k])));
        return result.rows.every(row=>row&&keys.every(k=>B.isDecimal(row.display?.[k])&&
          !B.lt(row.display[k],0)&&typeof row.exact?.[k]==='string'));
      }
      if(kind==='martial-preview'){
        const values=o=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.values(o).every(numeric);
        return Array.isArray(result.rows)&&result.rows.length===request.keys.length&&result.rows.every((row,i)=>{
          const p=row?.quote;
          return row?.key===request.keys[i]&&numeric(p?.gain)&&typeof p.allowed==='boolean'&&
            typeof p.reason==='string'&&typeof p.precisionLimited==='boolean'&&values(p.costs)&&values(p.heartRewards);
        });
      }
      if(kind==='training-gain')return A.isAmount(result.gain);
      if(kind==='source-preview')return records(result.records,request.ids)&&(!request.ids.includes('training')||numeric(result.nextPowerJ));
      if(kind==='breathing-preview')return numeric(result.value?.mana)&&numeric(result.value?.nextManaJ)&&records(result.records,['breathing']);
      return false;
    }
    // Re-enter the client's poll before encoding. It checks the confirmed
    // revision and the remaining paint window again after the wait.
    const resume=()=>{if(phase==='queued'){phase='new';wake();}};
    function start(waited=false){
      if(shared&&!sessionTried&&previewWire?.snapshot===snapshot&&previewWire.domain&&
         typeof previewWire.requestQuote==='function'){
        sessionTried=true;
        phase='waiting';
        try{
          cancelRead=previewWire.requestQuote(kind,P.encode(request),payload=>{
            if(!waitingForReply())return;
            stop();
            if(typeof payload==='string'){packet=payload;phase='received';wake();}
            else {phase='new';start();if(phase!=='waiting'&&phase!=='queued')wake();}
          },previewWire.domain);
        }catch{cancelRead=null;}
        if(cancelRead){
          // A long recovery or action can occupy the session. Fall back to
          // the independent pure worker for the same exact snapshot.
          if(phase==='waiting')timer=setTimeout(()=>{
            if(!waitingForReply())return;
            stop();phase='new';start();if(phase!=='waiting'&&phase!=='queued')wake();
          },urgent?2500:5000);
          else stop();
          return;
        }
        phase='new';
      }
      if(shared&&!waited&&(activePreviews>=2||activePreviews&&!idle.length)){
        phase='queued';waitingPreviews.add(startQueued);
        // A passive row can wait for a long training quote to release its
        // engine. First results and player requests keep their short wait.
        timer=setTimeout(()=>{if(activePreviews<2)startQueued();},urgent?140:2400);
        return;
      }
      if(windowJob&&balanceRequest){
        phase='waiting';
        try{
          cancelRead=balanceRequest({times:request.times,boosted:request.boosted},payload=>{
            if(!waitingForReply())return;
            if(typeof payload==='string'){packet=payload;phase='received';}
            else {phase='error';error=Error('余额预览已取消');}
            stop();wake();
          },confirmedDomain);
          if(cancelRead){if(phase==='waiting')arm();else stop();return;}
          phase='new';
        }catch(e){phase='error';error=e;stop();return;}
      }
      if(windowJob&&retiring&&!retiring.resume){
        phase='queued';retiring.resume=resume;return;
      }
      try{
        bundle=WIS.Simulation.MathWorkerBundle;
        if(shared){leased=true;activePreviews++;}
        worker=reusable?acquire():factory();phase='waiting';arm();
        worker.onerror=e=>{e.preventDefault?.();if(waitingForReply())fallback();};
        worker.onmessageerror=()=>{if(waitingForReply())fallback();};
        worker.onmessage=({data:m})=>{
          if(m?.requestId!==id||!waitingForReply())return;
          if(m.protocol!==1||m.build!==build){fallback();return;}
          if(m.type==='progress'){if(Number.isSafeInteger(m.progress)&&m.progress>progress){progress=m.progress;arm();}return;}
          if(m.type==='result'){packet=m.payload;phase='received';stop();wake();}
          else if(m.type==='error'){error=Object.assign(Error(m.message||'计算失败'),{code:m.code||'math-worker-failed'});phase='error';stop();wake();}
        };
        // Only a display request tied to its frozen checkpoint can borrow this
        // encoding. The worker always decodes a private domain. Never use for pay.
        // confirmedDomain is exclusively the balance-window input. Other
        // callers must pair their shadow snapshot with its own source.
        const wire=kind==='balance-window'?(request.displayWindow===true?confirmedDomain:null)
          :preview&&previewWire?.snapshot===snapshot?previewWire?.domain:null;
        const payload=wire?.core&&Object.isFrozen(wire)
          ? JSON.stringify({kind,snapshot:{domain:previewDomain(wire)},request:JSON.parse(P.encode(request))})
          : P.encode({kind,snapshot:{domain:previewDomain(snapshot)},request});
        worker.postMessage({type:'compute',protocol:1,build,requestId:id,payload});
      }catch(_){fallback();}
    }
    return Object.freeze({
      advance(options={}){
        check();if(phase==='new')start();
        if(phase==='received'){
          try{
            value=P.decode(packet);
            if(!validResult(value))throw Error('Invalid math result');
            if(kind==='balance-window'&&request.displayWindow)value.rows=value.rows.map(balanceRow);
            phase='done';packet=null;
          }
          catch(e){if(windowJob&&balanceRequest)throw e;fallback();}
        }
        if(phase==='error')throw error;
        if(phase==='local'){if (!localWork) localWork = local();const next=localWork.advance(options);if(next.done){value=localWork.result();phase='done';}return next;}
        return {done:phase==='done'};
      },
      result(){check();if(phase!=='done')throw Error('计算尚未完成');return value;},
      waiting:()=>phase==='waiting'||phase==='queued',
      onReady(fn){listeners.add(fn);if(['received','error','local'].includes(phase)&&valid())fn();return ()=>listeners.delete(fn);},
      cancel(){
        if(retiring?.resume===resume)retiring.resume=null;
        if(windowJob&&phase==='waiting'&&worker&&!retiring){
          retire(worker,bundle,id,build);worker=null;
        }
        phase='cancelled';stop();localWork?.cancel();value=packet=null;listeners.clear();
      },valid
    });
  }
  WIS.Simulation.MathWorker=Object.freeze({createWork});
}(window.WIS));
