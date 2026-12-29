(function(W){
 'use strict';
 // Boot failures can happen before App.create or SessionClient.start.
 // The shared Android program can fail before the namespace exists.
 // Only file staging and the independent boot export are safe in this mode.
 if(!W?.Core||!W.UI)W={Core:{},UI:{}};
 const box=document.getElementById('recovery-center');
 if(!box)return;
 const node=id=>document.getElementById('rc-'+id),save=()=>W.Core.Save;
 const pendingImport='wis-recovery-import-v1';
 const scriptsFailed=()=>window.WIS_BOOT.diagnostics().firstError?.stage==='scripts';
 const status=message=>{node('status').textContent=message;};
 const storage=()=>window.SessionStore.open({name:W.Core.Config.saveKey+'-session-v2',existingOnly:true,recoverExport:true,compact:true});
 let trialTimer=null,accessTimer=null,original='',exportText='';
 let generation=0,worker=null,decoding=null,waiting=null,choice=null,owner=null,installing=false,live=null;
 function cancel(){
  decoding?.cancel();decoding=null;
  clearInterval(accessTimer);accessTimer=null;
  clearTimeout(trialTimer);original=exportText='';
  local=null;sourceNote='';node('backup-panel').hidden=exportBackup.hidden=exportMirror.hidden=true;
  node('editor').hidden=true;node('input').value='';
  node('probe').hidden=node('recheck').hidden=node('original').hidden=true;
  node('access').textContent='';
  generation++;worker?.terminate();worker=null;clearInterval(waiting);waiting=null;
  choice=null;node('install').hidden=node('copy').hidden=node('text').hidden=true;
  node('text').value='';node('summary').textContent='';node('stop').hidden=true;
 }
 function begin(){
  cancel();const job=generation;
  const started=performance.now();node('stop').hidden=false;
  status('正在检查副本，尚未切换进度。');
  waiting=setInterval(()=>{
   const seconds=Math.floor((performance.now()-started)/1000);
   status('正在检查副本，已用 '+seconds+' 秒。'+(seconds>=8?'可取消检查，原进度不变。':''));
  },1000);
  return job;
 }
 function finish(){
  clearInterval(waiting);waiting=null;worker?.terminate();worker=null;node('stop').hidden=true;
 }
 // Self-contained for the isolated worker. No session, writes or dispatches.
 function inspect(W,text){
  const S=W.Core.Save;
  let input;
  try{input=JSON.parse(text);}catch{return {problem:'文件不是完整的 JSON，请重新选择或检查分段拼接。'};}
  const originalAt=input?.data?.core?.runtime?.lastUpdateAt??input?.data?.lastUpdateAt??input?.lastUpdateAt;
  function overview(result){
   const s=result.state,r=result.offlineRecovery,lost=result.legacyBacklogDiscarded;
   const systems=['martial','immortal','xiuzhen','science','adventurer','mystic'].filter(k=>W.Core.Registries.isCultivationActive(s,k))
    .map(k=>({martial:'武道',immortal:'仙道',xiuzhen:'修真',science:'科幻',adventurer:'职业者',mystic:'神秘学'})[k]);
   const warning=lost?'旧版迁移将舍弃待结游戏时间约 '+Number(lost.pendingGameSeconds.toFixed(3))+' 秒'+
    (lost.unquantified?'，另有无法量化的部分':'')+'。':'';
   const date=Number.isFinite(originalAt)&&originalAt>0?new Date(originalAt).toLocaleString():'未知';
   const c=s.meta.challenges,M=W.Cultivation.Martial;
   const record=c.dragonlessHistory||c.dragonlessBestHeart?
    '\n无龙 · 历史最高心 '+String(W.Core.Amount.project(M.dragonlessHistory(s)))+
    ' · 当前 ×'+String(M.dragonlessMultiplier(s))+' · 本轮完成 '+(c.challengeCompletions.martialDragonless||0):'';
   const qi=c.qiLayerHistory||c.bestQiLayer?'\n炼气 · 历史最高 '+Math.max(c.qiLayerHistory||0,c.bestQiLayer||0)+' · 当前有效 '+c.bestQiLayer:'';
   const sci=s.cultivation?.systems?.science;
   const boxTech=sci?.universe===3&&sci.reality?.owned?.filter(id=>['G35','M35','P35','G36'].includes(id));
   const boxNote=boxTech?.length?'\n无限盒子 · 已购 '+boxTech.join('、')+'。新版按递减公式计算，保留已购科技和库存。可先试算再导入。':'';
   const summary='战力 '+String(s.power)+'　J '+String(s.joules)+'\n'+
    '累计游戏时间 '+Math.floor(s.totalElapsedSeconds)+' 秒　'+(systems.join('、')||'未选择体系')+'\n'+
    '原存档时间 '+date+(lost?'\n迁移检查时间 '+new Date(lost.loadedAt).toLocaleString():'')+
    (r?'\n恢复任务 '+r.tasks.length+' 段，剩余 '+Number(r.tasks.reduce((n,t)=>n+t.clockSeconds,0).toFixed(3))+' 秒'+(r.paused?'（已暂停）':''):'')+
    record+qi+boxNote+(warning?'\n'+warning:'');
   return {summary,warning,recentFailure:input.lastOnlineFailure?.code==='closed-form-batch'};
  }
  try{return overview(S.prepare(input));}
  catch(error){
   if(error.imprintRollback||error.code==='recovery-invalid'||['Ambiguous legacy paid batches','打岩等级超过已购强化的历史上限'].includes(error.message)){
    try{
     const copy=S.repairCopy(text);
     return {...overview(S.prepare(JSON.parse(copy.text))),repaired:copy.text,
      note:[copy.note,copy.rock?'补记打岩历史等级 '+copy.rock+'。':'',
       copy.keys.length?'按库存和资金推算了 '+copy.keys.length+' 项付款批次，历史余款可能存在差异。':''].filter(Boolean).join('')};
    }catch{}
   }
   const problem=error.code==='amount-negative'?
    (error.resourceKey?error.message:'存档中的一项余额合计为负，请改用校验备份。'):
    error.code==='recovery-invalid'?'待结算记录无法核实，不能删除时间记录后直接覆盖。':
    error.reason==='payment-proof'||error.code==='legacy-payment-deficit'||/paid batches|付款|Published count exceeds funding|unpaid inventory/.test(error.message)?'历史付款记录无法核实，请改用校验备份。':
    '文件未通过完整校验，请检查游戏版本或尝试其他备份。';
   if(error.code==='recovery-invalid'){
    try{
     const preview=JSON.parse(text);delete preview.offlineRecovery;
     return {problem,summary:'主体只读预览，未计入异常的待结时间\n'+overview(S.prepare(preview)).summary};
    }catch{}
   }
   return {problem};
  }
 }
 function display(job,text,result){
  if(job!==generation)return;
  finish();
  node('summary').textContent=result.summary||'';
  original=text;exportText=result.repaired||original;
  node('original').hidden=!!local||!result.repaired;
  node('text').value=exportText;node('copy').hidden=!!local&&!result.repaired;
  node('copy').textContent=result.repaired?'导出修复副本':'导出原文';
  if(result.problem){status(result.problem);return;}
  choice={text:exportText,job,note:[sourceNote,result.note,result.warning].filter(Boolean).join('\n')};
  accessTimer=setInterval(refreshAccess,500);
  node('probe').hidden=false;
  refreshAccess();
  node('install').textContent=result.repaired?'导入修复副本':'确认导入';
  status(result.note?sourceNote+'修复副本 · '+result.note:sourceNote||'请核对进度，导入后可能回退。');
  if(result.recentFailure&&!result.repaired)startTrial();
 }
 function refreshAccess(){
  if(!choice||installing||choice.probing)return;
  const boot=window.WIS_BOOT.diagnostics();
  const ready=boot.failed?['read-save','register-recovery'].includes(boot.firstError?.stage):boot.ready&&live;
  const stale=owner!==live?.session?.displayOwner?.();
  const busy=live?.busy?.();
  node('install').hidden=!!(!ready||busy||stale||choice.failed);
  node('recheck').hidden=!(ready&&stale&&!busy);
  const message=busy?'存档操作待确认，目前仅可检查和导出。':
   !ready?'启动尚未完成或存储不可用，仅可查看和导出。':
   stale?'当前进度已切换，请重新检查。':choice.failed?'上次试算出现异常，请重新检查或选择其他备份。':'';
  if(node('access').textContent!==message)node('access').textContent=message;
 }
 async function listArchives(){
  if(installing)return;
  const job=begin(),list=node('archives');
  list.textContent='';
  let store;
  try{
   store=await storage();
   const slots=await store.load({inspectOnly:true,archives:true});
   if(job!==generation)return;
   for(const item of Array.isArray(slots)?slots:[]){
    const button=document.createElement('button');button.type='button';
    const name='存档 '+(list.childElementCount+1);
    button.textContent=name+(item.checkpoint?(item.pending?'（不含未确认操作）':''):'（暂不可用）');
    button.disabled=!item.checkpoint;
    button.onclick=()=>select(()=>checkpointText(item.checkpoint),{note:'正在预览其他'+name+'。'+(item.pending?'不含未确认的操作。':'')});
    list.append(button);
   }
   status(list.children.length?'选择一份存档查看进度。':'没有其他存档。');
  }catch{if(job===generation)status('无法读取其他存档，请选择文件或本机备份。');}
  finally{store?.close();if(job===generation)finish();}
 }
 // Executed only in an isolated Worker. The session transport, persistent
 // store and real wall clock are deliberately absent from this runtime.
 async function trial(W,text,mode){
  const input=W.Core.Save.prepare(JSON.parse(text)),s=input.state;
  const start=s.totalElapsedSeconds,send=msg=>self.postMessage(msg);
  let now=s.lastUpdateAt;
  Date.now=()=>now;
  const jobs=new Map();
  let serial=0;
  self.MessageChannel=undefined;
  self.setTimeout=fn=>{jobs.set(++serial,fn);return serial;};
  self.clearTimeout=id=>jobs.delete(id);
  const report=(seconds,steps)=>send({seconds,steps});
  const stop=reason=>send({incomplete:reason});
  if(input.pendingTrainingCombo)return stop('含待确认的训练连击');
  if(input.offlineRecovery?.paused)return stop('队列处于暂停状态，需先核实暂停原因');
  let state;
  if(mode==='online'){
   if(input.offlineRecovery||s.core.runtime.timeLedger.pendingDiscard)
    return stop('有待处理的恢复队列，不能越过队首单独试算');
   const h=W.Simulation.OfflineHeadless.create({domain:s},{checkpoint:()=>true,yield:()=>Promise.resolve()});
   for(let i=0;i<20;i++){
    const dt=h.getState().core.runtime.onlineCadenceRemaining||.5;
    const job=h.step.prepareOnlineWork(dt,{source:'online',clockRatio:1,logicalTickRemaining:dt,atomicCadence:true});
    let part;
    do{part=job.advance(Infinity);}while(!part.done);
    const receipt=h.step.advanceGameStep(dt,true,{foreground:true,preparedOnlineSegment:part.token});
    if(receipt.processedSeconds!==dt||receipt.incomeIssues)throw Error('本步未完整入账');
    report(h.getState().totalElapsedSeconds-start,i+1);
   }
   state=h.getState();
  }else{
   // Keep the saved queue and cadence. Do not generate wall-clock absence
   // between the file timestamp and the time of the inspection.
   const engine=W.Simulation.SessionEngine.create({snapshot:{domain:s},recovery:input.offlineRecovery,
    now,fromSave:true,imported:true,tick:0,rates:{},settlementRule:W.Core.Config.fixedSettlement.version},
    {now:()=>now,setNow:n=>{now=n;},changed(){},completed(){},
     yield:()=>Promise.resolve()});
   const drain=async()=>{
    for(let i=0;i<20000;i++){
     while(jobs.size){
      const [id,fn]=jobs.entries().next().value;jobs.delete(id);fn();
     }
     const c=engine.checkpoint();
     if(c.settlement.stopped||c.incomeAlert||c.status.phase==='paused')throw Error(c.settlement.reason||c.status.pauseReason?.error?.code||'队列暂停');
     if(!c.status.pendingGameSeconds)return true;
     if(i%64===0)report(engine.getState().totalElapsedSeconds-start,0);
     await Promise.resolve();
    }
    return false;
   };
   const before=engine.checkpoint();
   if(before.status.phase==='paused')return stop('队列处于暂停状态');
   if(before.status.pendingGameSeconds){
    engine.command({type:'recovery',method:'startCatchUp',args:[],at:now},1);
    if(!await drain())return stop('原队列尚未结算完');
   }
   for(let i=1;i<=20;i++){
    now+=500;
    engine.command({type:'clock',at:now},i+1);
    if(!await drain())return stop('仍有待结时间');
    report(engine.getState().totalElapsedSeconds-start,i);
   }
   state=engine.getState();
   if(state.totalElapsedSeconds-start<9.499999)return stop('在线时间尚未完成结算');
  }
  send({done:true,seconds:state.totalElapsedSeconds-start,precision:W.Meta.ClosedTreasures.precisionDiagnostics()});
 }
 function startTrial(){
  if(!choice||worker||installing)return;
  const selected=choice,job=++generation,results=[];
  let passed=0;
  selected.job=job;
  node('probe').hidden=node('install').hidden=true;node('stop').hidden=false;
  const current=()=>generation===job&&choice===selected;
  function run(mode){
   const label=mode==='fifo'?'原队列及在线':'连续在线';
   let progress='0 秒',timer;
   function end(message,problem=false){
    if(!current())return;
    clearTimeout(timer);worker?.terminate();worker=null;
    results.push(label+' '+progress+'，'+message);
    if(problem)selected.failed=true;
    if(mode==='online')return run('fifo');
    // An earlier failure is cleared only by a complete pair on this same choice.
    if(passed===2)selected.failed=false;
    finish();selected.probing=false;node('probe').hidden=false;
    status('文件可读。'+results.join('。')+'。试算未写入存档。');
    refreshAccess();
   }
   selected.probing=true;
   status('正在试算'+label+'，不计新增离线时间。');
   try{
    const sim=W.Simulation,bundle=sim.SessionWorkerBundle,client=sim.WorkerClient;
    if(!bundle?.engineBytes)throw Error('runtime');
    const src=new Blob([client.bundleBlob(bundle).slice(0,bundle.engineBytes),
     '\nself.onmessage=e=>('+trial.toString()+')(self.WIS,e.data.text,e.data.mode).catch(error=>self.postMessage({problem:String(error.code||error.message).slice(0,120)}));'],
     {type:'text/javascript'});
    const active=worker=client.spawnBlob(src);
    timer=setTimeout(()=>{if(active===worker)end('试算未完成，达到 15 秒限时');},15000);
    trialTimer=timer;
    active.onmessage=({data})=>{
     if(!current()||worker!==active)return;
     if(Number.isFinite(data.seconds))progress=Number(data.seconds.toFixed(3))+' 秒';
     if(data.problem)return end('结算异常，'+data.problem,true);
     if(data.incomplete)return end('试算未完成，'+data.incomplete);
     if(data.done){passed++;return end(data.precision.completed?'通过，已使用精确入账':'通过');}
     status(label+'已推进 '+progress+'，在线 '+data.steps+'/20 步。不计新增离线时间。');
    };
    active.onerror=e=>{e.preventDefault();if(active===worker)end('试算未完成，线程不可用');};
    active.postMessage({text:selected.text,mode});
   }catch{end('试算未完成，当前环境不支持独立线程');}
  }
  run('online');
 }
 function check(job,text){
  if(job!==generation)return;
  if(!text)throw Error('存档内容为空。');
  function fallback(){
   if(job!==generation)return;
   worker?.terminate();worker=null;
   if(text.length>262144){
    display(job,text,{problem:'独立检查线程不可用，大文件仅可导出。也可在设置中选择直接导入进行分步校验。'});
    return;
   }
   setTimeout(()=>{
    if(job!==generation)return;
    try{display(job,text,inspect(W,text));}
    catch{display(job,text,{problem:'当前组件不可用，请先导出原文。'});}
   },0);
  }
  try{
   const client=W.Simulation.WorkerClient;
   const source=new Blob([client.bundleBlob(W.Simulation.OfflineWorkerBundle),
    '\nself.onmessage=function(e){self.postMessage({checked:('+inspect.toString()+')(self.WIS,e.data)});};'],{type:'text/javascript'});
   worker=client.spawnBlob(source);
   worker.onmessage=e=>{if(e.data?.checked)display(job,text,e.data.checked);};
   worker.onerror=e=>{e.preventDefault();if(job===generation)fallback();};
   worker.postMessage(text);
  }catch{fallback();}
 }
 async function select(read,{external=false,source=null,note=""}={}){
  if(installing)return;
  const moveFocus=node('more').contains(document.activeElement)||node('editor').contains(document.activeElement);
  const job=begin();node('more').open=false;sourceNote=note;
  if(moveFocus)node('status').focus();
  owner=live?.session?.displayOwner?.();
  try{
   const text=await read();
   if(job!==generation)return;
   if(external&&scriptsFailed()){
    finish();
    if(!text?.trim()){status('请选择非空存档。');return;}
    if(!confirm('游戏脚本加载异常。是否在本标签页临时保留所选存档并重新加载？加载成功后将检查存档，确认导入前不会替换进度。')){
     status('已取消导入，原进度不变。');return;
    }
    try{
     sessionStorage.setItem(pendingImport,JSON.stringify({at:Date.now(),text}));
     location.reload();
    }catch{status('无法临时保存文件。请保留副本，重新加载游戏后再次导入。');}
    return;
   }
   if(!text){finish();status('没有找到这份存档，请选择其他来源。');return;}
   if(source){
    local={...source,text};
    node('backup-panel').hidden=!!source.mirror;
    exportBackup.hidden=!!source.mirror;
    exportMirror.hidden=!source.mirror;
   }
   let raw;
   try{
    decoding=save().backupWork('expand',text);
    raw=await decoding.result;
   }catch(error){
    if(job===generation)display(job,text,{problem:error.message||'压缩备份无法读取。'});
    return;
   }finally{if(job===generation)decoding=null;}
   if(job===generation)check(job,raw);
  }
  catch(error){if(job===generation){finish();status('读取失败。'+String(error.message||error).slice(0,100));}}
 }
 async function checkpoint(){
  const store=await storage();
  try{
   await store.load({inspectOnly:true,activeOnly:true});
   return checkpointText(store.rescueCheckpoint());
  }finally{store.close();}
 }
 function checkpointText(raw){
   const c=W.Simulation.WorkerProtocol.decodeFileCheckpoint(raw);
   return save().memoryText(c.snapshot.domain,c.now,{rescueSource:'checkpoint',offlineRecoveryOverride:c.recovery,
    pendingTrainingCombo:c.pendingTrainingCombo,trainingComboPrefix:c.trainingComboPrefix});
 }
 // Keep the menu and its raw files together until the dialog closes. A
 // later automatic save can rotate the live history while a player reads.
 const picker=document.getElementById('verified-save-index');
 const stamp=document.getElementById('verified-save-status');
 const exportBackup=document.getElementById('export-verified-save');
 const exportMirror=document.getElementById('export-protected-save');
 let backups=[],historyInfo=null,local=null,sourceNote='';
 function clearBackups(){
  backups=[];historyInfo=null;
  node('history').textContent='';stamp.textContent='';picker.disabled=true;
 }
 function loadBackups(){
  // Importing from a file should not expand three unrelated local saves.
  if(backups.length)return;
  const list=node('history');
  try{
   backups=save()?.verifiedBackups?.()||[];
   historyInfo=save()?.historyStatus?.();
  }catch(error){save()?.diagnose?.('history-read',error);}
  const names=['最新备份','前一份备份','更早的备份'];
  for(let i=0;i<backups.length;i++){
   const option=document.createElement('option');option.value=String(i);
   option.textContent=names[i];list.append(option);
  }
  picker.disabled=!backups.length;
 }
 function showBackups(){
  if(installing||scriptsFailed())return;
  loadBackups();
  const info=historyInfo,index=picker.selectedIndex;
  const warning=info?.mode==='legacy'?'存储空间不足，已使用旧版备份方式。':
   info?.mode==='failed'?'最近一次备份未成功，请另行导出当前进度。':'';
  stamp.textContent=warning+(index===0&&info?.updatedAt?'最近备份时间 '+new Date(info.updatedAt).toLocaleTimeString():'');
  stamp.hidden=!stamp.textContent;
  if(!backups[index]){
   cancel();status(warning||'还没有本机备份。可以导入文件，或在下方查看最近保存的进度。');return;
  }
  select(()=>backups[index],{source:{index}});
 }
 function readMirror(){return save().storageSnapshot().text;}
 function exportLocal(backup){
  if(installing)return;
  try{
   const index=local?.index;
   const text=backup?backups[index]:local?.mirror?local.text:readMirror();
   if(!text){status('这份存档暂时不可用。');return;}
   const name=backup?'校验备份-'+(index+1):'本地原始存档';
   if(live?.exportRaw)live.exportRaw(text,'WIS-'+name+'.json',backup?'导出备份':'导出原件');
   else void download(text);
  }catch(error){
   save()?.diagnose?.('export',error);
   status('无法读取本机存档，请尝试其他备份或应急导出。');
   live?.rescue?.(error);
  }
 }
 function open(){
  if(installing)return;
  cancel();owner=live?.session?.displayOwner?.();
  node('archives').textContent='';node('more').open=false;
  const failed=scriptsFailed();
  node('checkpoint').disabled=!window.SessionStore||!W.Simulation?.WorkerProtocol||failed;
  node('mirror').disabled=node('slots').disabled=node('backups').disabled=failed;
  clearBackups();
  status(failed?'游戏脚本加载异常。选择存档后可重新加载并继续导入，原进度会保留。':
   '选择存档查看进度，确认导入前不会切换。');
  if(!box.open){
   if(W.UI?.Dialog?.open)W.UI.Dialog.open(box);
   else if(typeof box.showModal==='function')box.showModal();
   else box.setAttribute('open','');
  }
 }
 async function emergency({text,job,note}){
  const input=save().prepare(JSON.parse(text));
  const payload=W.Simulation.WorkerProtocol.encode({settlementRule:W.Core.Config.fixedSettlement.version,
   snapshot:{domain:W.Core.State.toSerializable(input.state)},recovery:input.offlineRecovery,now:Date.now(),fromSave:true,imported:true,
   ...(input.pendingTrainingCombo?{pendingTrainingCombo:true,trainingComboPrefix:input.trainingComboPrefix}:{}),tick:0,rates:{},devSpeed:1});
  // Bound only the read-only part. A pending commit must be reconciled
  // on reload, never treated as a failed write by a timer.
  let timedOut=false,timer,store;
  const reading=storage().then(db=>{
   if(timedOut){db.close();return;}
   store=db;return store.recoveryAnchor();
  });
  try{
   const root=await Promise.race([reading,new Promise((_,reject)=>{
    timer=setTimeout(()=>{timedOut=true;reject(Error('读取存储超时，尚未写入。'));},15000);
   })]);
   clearTimeout(timer);
   if(job!==generation)return;
   if(!confirm((note?note+'\n':'')+'将单独保存这份存档并切换进度。原存档会保留，未确认的操作不会合并。继续吗？'))return;
   if(live?.session?.failed())live.session.close();
   await navigator.locks.request(W.Core.Config.saveKey+'-session-owner',{ifAvailable:true},async lock=>{
    if(!lock)throw Error('另一个页面仍在运行，请关闭后重试。');
    if(job!==generation)throw Error('选择已失效。');
    await store.stageRecovery(root,payload);
   });
   status('已切换存档，正在重新加载。');location.reload();
  }finally{clearTimeout(timer);store?.close();}
 }
 node('install').onclick=async()=>{
  refreshAccess();
  const selected=choice;if(!selected||installing||selected.probing||node('install').hidden)return;
  const boot=window.WIS_BOOT.diagnostics();
  if(owner!==live?.session?.displayOwner?.()){cancel();status('当前进度已切换，请重新检查。');return;}
  if(!boot.ready&&!boot.failed)return;
  installing=true;node('close').disabled=node('controls').disabled=true;
  try{
   if((boot.failed&&['read-save','register-recovery'].includes(boot.firstError?.stage))||live?.session?.failed()){
    await emergency(selected);
   }else if(boot.ready&&live){
    if(!confirm((selected.note||'文件已通过检查。')+'\n将备份当前进度并切换到所选副本，可能回退。确认导入？'))return;
    closeBox();live.install(selected.text);
   }else status('游戏组件尚未就绪，请导出原文并重新加载。');
  }catch(error){status('未确认切换，重新加载可核实当前进度。'+String(error.message||error).slice(0,100));}
  finally{installing=false;node('close').disabled=node('controls').disabled=false;}
 };
 node('file').onchange=e=>{
  const file=e.target.files[0];e.target.value='';
  if(file)select(()=>W.UI.readSaveFileText?W.UI.readSaveFileText(file):file.text(),{external:true});
 };
 node('paste').onclick=()=>{
  if(installing)return;
  cancel();node('more').open=false;node('editor').hidden=false;node('input').focus();
  status('粘贴完整存档后先检查，确认导入前不会替换进度。');
 };
 node('read').onclick=()=>{
  const text=node('input').value.trim();
  if(!text){status('请先粘贴存档。');return;}
  select(()=>text,{external:true});
 };
 node('choose').onclick=()=>node('file').click();
 node('backups').onclick=picker.onchange=showBackups;
 node('mirror').onclick=()=>select(readMirror,{source:{mirror:true},note:'本机原件可能早于当前进度。'});
 exportBackup.onclick=()=>exportLocal(true);
 exportMirror.onclick=()=>exportLocal(false);
 node('checkpoint').onclick=()=>select(checkpoint,{note:'最近保存的进度不含未确认的操作。'});
 node('probe').onclick=startTrial;
 node('slots').onclick=listArchives;
 node('recheck').onclick=()=>{const text=local?.text||original;select(()=>text,{source:local,note:sourceNote});};
 node('stop').onclick=()=>{
  if(choice?.probing){
   clearTimeout(trialTimer);choice.job=++generation;finish();
   choice.probing=false;node('probe').hidden=false;refreshAccess();
   status('已取消试算，原进度未改变。');return;
  }
  cancel();status('已取消，原进度未改变。');
 };
 node('copy').onclick=()=>download(exportText);
 node('original').onclick=()=>download(original);
 async function download(text){
  const job=generation;
  try{
   if(W.UI.NativePlatform?.isNative()){
    const result=await W.UI.NativePlatform.saveText(text,'WIS-recovery-'+Date.now()+'.json',false,'raw');
    if(job===generation)status(result.status==='cancelled'?'已取消保存。':'已保存并读回校验。');
   }else{
    const link=document.createElement('a'),url=URL.createObjectURL(new Blob([text],{type:'application/json'}));
    link.download='WIS-recovery-'+Date.now()+'.json';link.href=url;link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
    status('已请求下载。请检查保存结果。');
   }
  }catch{if(job===generation)status('文件保存未确认，可复制下方原文。');}
  if(job===generation){node('text').value=text;node('text').hidden=false;}
 }
 function releaseClosedView(){
  if(box.hasAttribute('open'))return;
  cancel();owner=null;
  node('archives').textContent='';clearBackups();
 }
 function closeBox(){
  if(W.UI?.Dialog?.close)W.UI.Dialog.close(box);
  else if(typeof box.close==='function')box.close();
  else{box.removeAttribute('open');releaseClosedView();}
 }
 node('close').onclick=()=>{if(!installing)closeBox();};
 box.addEventListener('cancel',e=>{if(installing)e.preventDefault();});
 box.addEventListener('close',releaseClosedView);
 for(const button of document.querySelectorAll('[data-open-recovery]')){button.hidden=false;button.onclick=open;}
 // Resume only the inspection, never the write. Consume before checking
 // the new boot so a second failure cannot cause a reload loop.
 document.addEventListener('DOMContentLoaded',()=>{
  let pending;
  try{
   const raw=sessionStorage.getItem(pendingImport);
   if(!raw)return;
   sessionStorage.removeItem(pendingImport);
   pending=JSON.parse(raw);
  }catch{return;}
  const age=Date.now()-pending?.at,job=generation;
  if(!(age>=0&&age<600000)||typeof pending?.text!=='string')return;
  const deadline=performance.now()+30000;
  function resume(){
   if(job!==generation)return;
   const boot=window.WIS_BOOT.diagnostics();
   if(!boot.ready&&!boot.failed&&performance.now()<deadline){setTimeout(resume,200);return;}
   open();
   if(scriptsFailed()){status('脚本仍未正常加载，未导入。请更新完整游戏或刷新页面后重新选择存档。');return;}
   select(()=>pending.text);
  }
  resume();
 },{once:true});
 W.UI.RecoveryCenter=Object.freeze({open,bind:opts=>{live=opts;}});
})(window.WIS);
