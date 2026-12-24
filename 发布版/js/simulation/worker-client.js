(function defineWorkerClient(WIS) {
  'use strict';
  let nextJob=0;
  const scripts=new WeakMap();
  function bundleBlob(bundle) {
    let blob=scripts.get(bundle);
    if(!blob){
      const parts=bundle.blobParts?bundle.blobParts(bundleBlob):[bundle.source];
      blob=new Blob(parts,{type:'text/javascript'});
      scripts.set(bundle,blob);
    }
    return blob;
  }
  function spawnBlob(script,options) {
    let url=URL.createObjectURL(script);
    // Older file:// renderers fetch the Blob after new Worker() returns.
    function release() {
      if(url===null)return;
      URL.revokeObjectURL(url);
      url=null;
    }
    try {
      const worker=new Worker(url,options);
      worker.addEventListener('message',release,{once:true});
      worker.addEventListener('error',release,{once:true});
      const terminate=worker.terminate.bind(worker);
      worker.terminate=()=>{try{return terminate();}finally{release();}};
      return worker;
    } catch(error) {release();throw error;}
  }
  function create(options) {
    const clock=options.clock||(()=>performance.now()),hidden=options.hidden||(()=>document.hidden);
    const timeout=options.heartbeatTimeoutMs||5000,progressTimeout=options.progressTimeoutMs||30000,maxRetries=options.maxRetries??2;
    let worker=null,timer=null,request=null,jobId=null,generation=0,sequence=0,version=0,retries=0;
    let candidateElapsed=0,lastCalculation=0,calculation=null;
    let lastBeat=0,lastProgress=0,lastCheck=0,wasHidden=false,running=false;
    const stop=()=>{worker?.terminate();worker=null;if(timer!==null)clearInterval(timer);timer=null;running=false;};
    function fail(error) {stop();options.onFailure?.(error);}
    function launch() {
      generation++;candidateElapsed=0;calculation=null;lastCalculation=lastBeat=lastProgress=lastCheck=clock();wasHidden=hidden();running=true;
      try {
        worker=options.factory();const owner=worker,active=generation;
        worker.onmessage=event=>{
          const m=event.data;
          if(!running||worker!==owner||active!==generation||!m||m.jobId!==jobId||m.generation!==generation)return;
          lastBeat=clock();
          if(m.type==='heartbeat'){
            const p=m.calculation;
            if(p&&typeof p.taskId==='string'&&p.taskId.length<=120&&typeof p.phase==='string'&&p.phase.length<=80&&Number.isSafeInteger(p.revision)&&p.revision>=0&&
              (!calculation||p.taskId===calculation.taskId&&p.revision>calculation.revision)){
              calculation={taskId:p.taskId,phase:p.phase,revision:p.revision};lastCalculation=clock();
            }
            options.onHeartbeat?.(m);return;
          }
          if(m.type==='error'){fail(Object.assign(Error(m.message||'离线线程出错'),{code:m.code}));return;}
          if(m.type==='checkpoint') {
            checkHealth();
            if(!running||worker!==owner||active!==generation)return;
            // A duplicate can be ACKed again after a lost ACK, but never installed.
            if(m.sequence===sequence){owner.postMessage({type:'ack',jobId,generation,sequence,baseStateVersion:version});return;}
            if(m.sequence!==sequence+1||m.baseStateVersion!==version){fail(Error('离线检查点顺序无效'));return;}
            try {
              const next=options.commit(m.payload,{jobId,generation,sequence:m.sequence,baseStateVersion:version+1});
              if(next&&typeof next.then==='function')throw Error('持久检查点必须同步确认');
              if(next)request={...request,...next};
              sequence=m.sequence;version++;
              // Re-emitting the starting checkpoint is not mathematical progress.
              // Otherwise a crash immediately after startup could retry forever.
              if(next?.progressed===true){retries=0;lastCalculation=lastProgress=clock();calculation=null;candidateElapsed=0;}
              owner.postMessage({type:'ack',jobId,generation,sequence,baseStateVersion:version});
              options.onCommit?.();
            }catch(error){fail(error);}
          } else if(m.type==='done') {
            if(m.sequence!==sequence||m.baseStateVersion!==version){fail(Error('离线完成检查点尚未确认'));return;}
            stop();options.onDone?.(m);
          }
        };
        worker.onerror=event=>{event.preventDefault?.();if(worker===owner)recover(Error(event.message||'离线线程异常'));};
        worker.onmessageerror=()=>{if(worker===owner)recover(Error('离线线程消息无法读取'));};
        worker.postMessage({...request,type:'start',protocol:1,jobId,generation,sequence,baseStateVersion:version,retries});
        if(options.schedule!==false)timer=setInterval(checkHealth,250);
      }catch(error){fail(error);}
    }
    function recover(error) {
      stop();
      if(retries>=maxRetries){fail(error);return;}
      retries++;
      try{options.onRetry?.({retries,sequence});launch();}catch(error){fail(error);}
    }
    function checkHealth() {
      if(!running)return;
      const now=clock(),isHidden=hidden(),gap=now-lastCheck;lastCheck=now;
      // Suspended tabs/system sleep are not evidence of a wedged calculation.
      if(isHidden||wasHidden||gap>timeout*2){lastCalculation=lastBeat=lastProgress=now;wasHidden=isHidden;return;}
      wasHidden=false;
      candidateElapsed+=Math.max(0,gap);
      if(candidateElapsed>=(options.candidateTimeoutMs??Infinity)){fail(Object.assign(Error('离线候选超过前台计算期限'),{code:'candidate-timeout'}));return;}
      if(now-lastBeat>timeout)recover(Error('离线计算线程响应超时；未确认进度已丢弃，剩余时间保留'));
      else if(now-lastCalculation>(options.calculationTimeoutMs??Infinity))fail(Object.assign(Error('离线计算长时间没有推进；已暂停，剩余时间保留'),{code:'offline-stalled',calculation}));
      else if(now-lastProgress>progressTimeout)recover(Error('离线计算长时间未提交进度；未确认候选已丢弃，剩余时间保留'));
    }
    return Object.freeze({start(value){stop();request=value;jobId=Date.now().toString(36)+'-'+(++nextJob);sequence=0;version=0;retries=value.retries||0;launch();},
      cancel(){generation++;stop();},checkHealth,status:()=>({running,jobId,generation,sequence,baseStateVersion:version,retries,calculation:calculation?{...calculation}:null})});
  }
  // Single-use, short-lived WebView startup optimization. No storage,
  // engine input, lock or clock is issued while waiting for a controller.
  function preloadSession(bundle){
    if(!bundle||bundle.build!==WIS.Core.Build.buildId)return null;
    let idle=spawnBlob(bundleBlob(bundle),{name:'wis-session'}),expiry;
    function release(){
      const worker=idle;
      if(!worker)return null;
      idle=null;clearTimeout(expiry);
      window.removeEventListener?.('pagehide',close);
      worker.onmessage=worker.onerror=worker.onmessageerror=null;
      return worker;
    }
    function close(){try{release()?.terminate();}catch{}}
    function take(actual){
      if(actual===bundle)return release();
      close();return null;
    }
    idle.onerror=e=>{e.preventDefault?.();close();};
    idle.onmessage=idle.onmessageerror=close;
    expiry=setTimeout(close,5000);
    window.addEventListener?.('pagehide',close,{once:true});
    return {take,close};
  }
  WIS.Simulation.WorkerClient=Object.freeze({create,spawnBlob,bundleBlob,preloadSession});
}(window.WIS));
