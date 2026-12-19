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
  const idle=[];
  function acquire(){
    const slot=idle.pop();
    if(!slot)return spawn();
    clearTimeout(slot.timer);
    if(slot.bundle===WIS.Simulation.MathWorkerBundle)return slot.worker;
    slot.worker.terminate();
    return spawn();
  }
  function release(worker){
    worker.onmessage=worker.onerror=worker.onmessageerror=null;
    if(idle.length>=2){worker.terminate();return;}
    const slot={worker,bundle:WIS.Simulation.MathWorkerBundle};
    idle.push(slot);
    slot.timer=setTimeout(()=>{
      const i=idle.indexOf(slot);
      if(i>=0){idle.splice(i,1);worker.terminate();}
    },15000);
  }
  function createWork(kind,snapshot,request={}, {local,isCurrent=()=>true,factory=spawn}={}){
    const id=++serial,build=WIS.Core.Build.buildId,listeners=new Set();
    let phase='new',worker=null,timer=null,packet=null,value,localWork=null,progress=0,error=null;
    const valid=()=>phase!=='cancelled'&&isCurrent();
    const check=()=>{if(!valid())throw Object.assign(Error('计算输入已失效'),{code:'rank-work-stale'});};
    const reusable=factory===spawn&&(kind==='balance-window'||kind==='source-preview'||kind==='breathing-preview'||kind==='martial-preview');
    const stop=()=>{
      if(timer!==null)clearTimeout(timer);
      timer=null;
      if(worker&&reusable&&phase==='received')release(worker);
      else worker?.terminate();
      worker=null;
    };
    const wake=()=>{if(valid())for(const listener of [...listeners])listener();};
    const fallback=()=>{stop();phase='local';packet=null;wake();};
    const arm=()=>{if(timer!==null)clearTimeout(timer);const token=setTimeout(()=>{if(timer!==token||phase!=='waiting')return;stop();phase='error';error=Object.assign(Error('计算暂时无进展，请重试'),{code:'math-worker-timeout'});wake();},30000);timer=token;};
    function validResult(result){
      if(!result||typeof result!=='object')return false;
      const A=WIS.Core.Amount,B=WIS.Core.BigNum,numeric=value=>A.isAmount(value)||B.isDecimal(value);
      const records=(rows,ids)=>Array.isArray(rows)&&rows.length===ids.length&&rows.every((row,i)=>row&&row.id===ids[i]&&
        typeof row.name==='string'&&typeof row.resource==='string'&&typeof row.unit==='string'&&B.isDecimal(row.raw)&&B.isDecimal(row.final)&&Array.isArray(row.extra));
      if(kind==='balance-window')return Array.isArray(result.rows)&&result.rows.length===request.times.length&&
        result.rows.every(row=>row&&['joules','power','mana','immortalPower'].every(k=>A.isAmount(row[k])));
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
    function start(){
      try{
        worker=reusable?acquire():factory();phase='waiting';arm();
        worker.onerror=e=>{e.preventDefault?.();if(phase==='waiting'&&valid())fallback();};
        worker.onmessageerror=()=>{if(phase==='waiting'&&valid())fallback();};
        worker.onmessage=({data:m})=>{
          if(phase!=='waiting'||!valid()||m?.requestId!==id)return;
          if(m.protocol!==1||m.build!==build){fallback();return;}
          if(m.type==='progress'){if(Number.isSafeInteger(m.progress)&&m.progress>progress){progress=m.progress;arm();}return;}
          if(m.type==='result'){packet=m.payload;phase='received';stop();wake();}
          else if(m.type==='error'){error=Object.assign(Error(m.message||'计算失败'),{code:m.code||'math-worker-failed'});phase='error';stop();wake();}
        };
        worker.postMessage({type:'compute',protocol:1,build,requestId:id,payload:P.encode({kind,snapshot:{domain:snapshot},request})});
      }catch(_){fallback();}
    }
    return Object.freeze({
      advance(options={}){
        check();if(phase==='new')start();
        if(phase==='received'){
          try{value=P.decode(packet);if(!validResult(value))throw Error('Invalid math result');phase='done';packet=null;}
          catch(_){fallback();}
        }
        if(phase==='error')throw error;
        if(phase==='local'){if (!localWork) localWork = local();const next=localWork.advance(options);if(next.done){value=localWork.result();phase='done';}return next;}
        return {done:phase==='done'};
      },
      result(){check();if(phase!=='done')throw Error('计算尚未完成');return value;},
      waiting:()=>phase==='waiting',
      onReady(fn){listeners.add(fn);if(['received','error','local'].includes(phase)&&valid())fn();return ()=>listeners.delete(fn);},
      cancel(){phase='cancelled';stop();localWork?.cancel();value=packet=null;listeners.clear();},valid
    });
  }
  WIS.Simulation.MathWorker=Object.freeze({createWork});
}(window.WIS));
