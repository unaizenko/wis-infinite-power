(function defineSaveRescue(WIS){
  'use strict';
  // This surface never requests a tick, a save, a controller command or a retry.
  function bind({session,getState,getStatus,install,foregroundMetrics}){
    // Aggregate durations only. Never copy URLs or task attribution into reports.
    let longTasks;
    if(typeof PerformanceObserver==='function'&&PerformanceObserver.supportedEntryTypes?.includes('longtask')){
      try{
        const observer=new PerformanceObserver(list=>{
          for(const entry of list.getEntries()){
            longTasks.count++;longTasks.maxMs=Math.max(longTasks.maxMs,Math.round(entry.duration));
          }
        });
        longTasks={count:0,maxMs:0};observer.observe({type:'longtask',buffered:true});
      }catch(_){longTasks=undefined;}
    }
    const node=id=>document.getElementById('rescue-'+id);
    const dialog=node('dialog'),area=node('text'),status=node('status'),S=()=>WIS.Core.Save;
    const descriptions={
      stored:['最近落盘文件','写出时已校验，本次核对文件完整性。可能早于当前进度。'],
      checkpoint:['持久检查点','从最近提交的检查点提取，未重新校验，不含未提交操作。'],
      before:['修复前备份','无法正常保存时保留的原始快照，未校验。'],
      raw:['本地原始存档','原样读取本地存档，不做校验，可能早于当前进度。'],
      memory:['内存快照','仅包含页面可见的状态，未校验，不含后台未提交操作。'],
      history:['校验备份','保存时已校验，本次原样读取所选备份。']
    };
    const hints={
      'storage-quota':'存储空间不足','storage-denied':'存储访问受限','storage-abort':'写入中止',
      'snapshot-unavailable':'没有可用快照','snapshot-changed':'存档已切换，请重新读取',
      'snapshot-integrity':'文件完整性检查失败','session-stopped':'会话已停止',
      'amount-negative':'合计余额为负','ledger-capacity':'账本容量超限','amount-invalid':'数值格式无效',
      'economic-policy-unresolved':'经济规则校验未完成','amount-unresolved':'高精度金额计算未完成','rank-cost-unresolved':'价格计算未完成',
      'amount-compaction-unresolved':'余额归档未完成','amount-binding':'高阶余额校验失败',
      'numeric-capacity':'数值容量超限','closed-form-batch':'批量付款校验失败',
      'serialization-size':'数据过大','SAVE_CONFLICT':'存档写入冲突','rescue-download':'文件下载失败',
      'recovery-invalid':'恢复记录异常，请检查副本或选择校验备份',
      'export-unavailable':'缺少文件保存组件，请更新应用或使用分享',
      'export-unimplemented':'当前版本不支持文件保存，请升级应用或使用分享',
      'export-busy':'请先完成或取消上一次保存',
      'export-picker':'无法打开文件选择器，请换一种保存方式',
      'export-write':'文件写入未确认，请更换目录或使用分享',
      'export-readback':'文件读回校验未确认，请保留原文并重新保存',
      'share-unavailable':'分享组件不可用，请保存到文件或复制文本',
      'rescue-share':'分享失败，请保存到文件或复制文本',
      'online-candidate-timeout':'结算超时','save-validation':'存档校验失败','save-unknown':'未能完成操作'
    };
    const label=code=>(Object.prototype.hasOwnProperty.call(hints,code)?hints[code]:'操作失败')+'（'+code+'）';
    const fail=code=>Object.assign(Error(code),{code});
    const platform=WIS.UI.NativePlatform;
    let request=0,current=null,part=0,copyRevision=0;
    function clear(){
      ++request;++copyRevision;current=null;part=0;
      area.value='';node('result').hidden=true;node('pages').hidden=true;
      node('description').textContent='';status.textContent='';
    }
    // Estimate origin-wide storage asynchronously. This is not a localStorage limit.
    let storage,scan=0;
    function sampleStorage(){
      const id=++scan;
      storage=undefined;
      try{
        const estimate=navigator.storage?.estimate?.();
        if(estimate)Promise.resolve(estimate).then(v=>{
          if(id===scan&&Number.isSafeInteger(v?.usage)&&Number.isSafeInteger(v?.quota))
            storage={usageBytes:v.usage,quotaBytes:v.quota};
        }).catch(()=>{});
      }catch(_){}
    }
    function open(error){
      sampleStorage();
      try{node('before').hidden=!localStorage.getItem(S().backupKey()+'-recovery');}catch(_){node('before').hidden=true;}
      clear();
      const history=S().diagnostics();
      const last=error?S().diagnosticCode(error):history[history.length-1]?.code;
      node('reason').textContent=error?.message==='打岩等级超过已购强化的历史上限'?'打岩等级缺少历史购买记录。':last?'最近记录 · '+label(last):'可分别保留多份文件。';
      WIS.UI.Dialog.open(dialog);
    }
    function showError(stage,error){
      S().diagnose(stage,error);
      status.textContent=label(S().diagnosticCode(error))+'。请尝试其他来源或复制诊断。';
    }
    // Only controlled codes and counts cross the clipboard. No save words,
    // error messages, exception stacks, slot names, paths or player identifiers.
    // Count representable inventory matches for diagnostics only. Prices
    // and affordability are verified independently by the recovery reader.
    function describeTie(key,raw,stock){
      const B=WIS.Core.BigNum,r=WIS.Core.ClosedFormBatch.read(raw);
      const n=B.BN(stock),a=B.BN(r.context.award),center=n.sub(r.n0).div(a).floor();
      const bits=new DataView(new ArrayBuffer(8));
      bits.setFloat64(0,center.mag);
      const origin=bits.getBigUint64(0),matches=new Set();
      let bounded=false;
      for(let step=-16;step<=16;step++){
        let x;
        if(center.layer===0)x=center.add(step);
        else {
          bits.setBigUint64(0,origin+BigInt(step));
          x=B.Decimal.fromComponents(1,center.layer,bits.getFloat64(0)).floor();
        }
        if(x.gt(0)&&r.n0.add(a.mul(x)).floor().eq(n)){
          matches.add(x.layer+'|'+x.mag);
          if(Math.abs(step)===16)bounded=true;
        }
      }
      return {name:WIS.Meta.Treasures.definitions[key].name,stock:String(n),anchor:String(r.n0),
        award:String(a),inventoryMatches:matches.size,morePossible:bounded};
    }
    function report(){
      const known=['joules','power','qi','body','heart','soul','lawImprint','moheImprint','sacredBodyImprint','godBodyImprint','willImprint','skyCrystalImprint'];
      const history=S().diagnostics().slice(-8).map(d=>({
        at:d.at,stage:['export','save','history-read','history-write','rescue-memory','rescue-read','rescue-file','rescue-copy','rescue-scan','snapshot-worker','mirror','admission','checkpoint','history-restore','import-switch'].includes(d.stage)?d.stage:'other',
        code:Object.prototype.hasOwnProperty.call(hints,d.code)?d.code:'other',
        phase:['envelope','readback','decode','mirror','admission','checkpoint'].includes(d.phase)?d.phase:undefined,
        resource:known.find(k=>new RegExp('\\b'+k+'\\b').test(d.message)),
        capacity:/capacity|digit limit|容量超限/.test(d.message)
      }));
      const data={build:window.WIS_BUILD?.id,at:Date.now(),native:!!platform?.isNative(),
        unsaved:S().status().unsaved,workerStopped:!!session?.failed?.(),history};
      try{
        const ua=navigator.userAgent||'';
        data.host=/MicroMessenger/i.test(ua)?'wechat':/QQ\//i.test(ua)?'qq':/; wv\)/i.test(ua)?'webview':'browser';
        data.originStorage=storage;
        data.persistence=session?.saveMetrics?.();
        const view=session?.view?.(),precision=view?.precision||WIS.Meta.ClosedTreasures?.precisionDiagnostics?.();
        if(precision)data.precision={attempts:precision.attempts,completed:precision.completed,maxTail:precision.maxTail,
          lastKey:known.includes(precision.lastKey)?precision.lastKey:undefined};
        const failure=view?.loop?.lastOnlineFailure;
        if(failure)data.settlementFailure={stage:failure.stage,code:String(failure.code||'').slice(0,64),
          stopped:!!view?.settlement?.stopped,retryScheduled:!!view?.settlement?.retryScheduled,
          noProgressMs:Number(failure.noProgressMs)||0,maxSliceMs:Number(failure.maxSliceMs)||0,
          progress:Number(failure.progress)||0,overloadDuringFailure:Number(failure.overloadDuringFailure)||0};
        if(failure?.phase==='payment-proof')data.payment={phase:failure.phase,at:failure.at,committed:false,automaticRetry:false};
        data.verifiedHistory=S().historyStatus?.();
        const state=getState(),batch=state?.meta?.treasureBatch||{};
        const st=getStatus?.()||{},ledger=state?.core?.runtime?.timeLedger;
        data.pendingTreasureRows=Object.values(state?.meta?.treasureProgressPending||{}).reduce((n,q)=>n+(Array.isArray(q)?q.length:0),0);
        data.foreground=foregroundMetrics?.();
        data.online=session?.onlineMetrics?.();
        data.preview=WIS.UI.Martial?.previewMetrics?.();
        data.longTasks=longTasks;
        data.recovery={phase:st.phase,awaitingStart:!!st.awaitingStart,locked:!!st.locked,
          offlineGameSeconds:st.offlinePendingGameSeconds,source:st.sessionSource,pending:st.pendingClockSeconds,convertible:st.convertibleClockSeconds,
          online:st.onlinePendingGameSeconds,blocked:st.protectedBatchRetry?'protected':st.treasureRecovery?.active?'treasure':undefined,
          pauseOrigin:st.pauseOrigin,pendingDiscardClock:st.pendingDiscardClockSeconds,
          autoConversionSourcesSafe:st.autoConversionSourcesSafe,
          lastDiscardClock:ledger?.lastDiscard?.clock,
          lastDiscard:['online-overload','player-abandoned','load-paused'].find(reason=>reason===ledger?.lastDiscard?.reason)};
        data.rock={level:state.rockLevel,retained:state.rockLevelAtReset??0};
        try{data.rock.currentCap=WIS.Power.ScaleLogic.rockLevelCap();}catch(_){}
        data.batchIssues=[];
        const C=WIS.Core.ClosedFormBatch;
        for(const k of WIS.Meta.Treasures.keys){
          if(!batch[k])continue;
          try{C.restorePayment(C.read(batch[k]),state.meta.treasures[k]);}
          catch(e){
            const tie=e.reason==='legacy-batch-tie';
            data.batchIssues.push({key:k,version:batch[k].version,reason:tie?'ambiguous':'invalid',
              ...(tie?describeTie(k,batch[k],state.meta.treasures[k]):{})});
          }
        }
        data.sunMoon=state?.activeChallenge==='martialSunMoon';
        data.discardedSeconds=Math.floor(state?.core?.runtime?.timeLedger?.discardedClock||0);
        const imprints={};
        let count=0,terms=0,chars=0,maxDenominator=0;
        for(const [key,b] of Object.entries(batch)){
          const tail=b?.fundingTail;
          if(!Array.isArray(tail))continue;
          let digits=0,length=0;
          count=Math.max(count,tail.length);terms+=tail.length;
          for(const word of tail)if(typeof word==='string'){
            chars+=word.length;length+=word.length;
            if(/^-?@(?:ratio|product):/.test(word))digits=Math.max(digits,/"(?:denominator|d)":"(\d+)"/.exec(word)?.[1].length||0);
          }
          maxDenominator=Math.max(maxDenominator,digits);
          if(known.includes(key))imprints[key]={terms:tail.length,chars:length,digits};
        }
        data.treasure={terms,maxTerms:count,chars,maxDenominator,imprints};
      }catch(_){data.scan='unavailable';}
      return JSON.stringify(data,null,2);
    }
    // Keep the raw text immutable. Limit the textarea on mobile, including
    // when opening a multi-megabyte file in a browser without downloads.
    function renderPart(){
      const {text,cuts}=current;
      area.value=text.slice(cuts[part],cuts[part+1]);
      node('page').textContent=(part+1)+' / '+(cuts.length-1);
      if(cuts.length>2){
        // Segment checks stay outside the text copied back into the reader.
        const data=text.slice(cuts[part],cuts[part+1]);
        let check=2166136261;
        for(let i=0;i<data.length;i++)check=Math.imul(check^data.charCodeAt(i),16777619)>>>0;
        node('description').textContent=current.caption+' 本段 '+data.length+' 字符 · 校验 '+check.toString(16).padStart(8,'0');
      }
      node('prev').disabled=part===0;node('next').disabled=part===cuts.length-2;
      node('pages').hidden=cuts.length===2;
      node('copy').textContent=cuts.length===2?'复制完整文本':'复制本段';
      node('all').hidden=cuts.length===2;
    }
    function present(text,name,description,diagnostic=false,ready=false){
      const cuts=[0],size=node('short').checked?5000:60000;
      ++copyRevision;part=0;
      node('repair').hidden=diagnostic||ready;
      node('install').hidden=diagnostic||!ready||!install;
      for(let end=size;end<text.length;end+=size){
        if(/[\uD800-\uDBFF]/.test(text[end-1]))--end;
        cuts.push(end);
      }
      cuts.push(text.length);
      current={text,cuts,name,description,diagnostic,ready,filename:'WIS-'+name+'-'+Date.now()+'.json'};
      node('description').textContent=name+' · '+text.length+' 字符。'+description+
        (cuts.length>2?' 分段复制时请按顺序直接拼接，不加空格或换行。':'');
      current.caption=node('description').textContent;
      node('file').hidden=diagnostic;
      if(node('generic'))node('generic').hidden=diagnostic||!platform?.isNative();
      node('share').hidden=diagnostic||!platform?.isNative();
      node('result').hidden=false;
      renderPart();
    }
    async function select(source){
      clear();const id=request;
      let [name,description]=descriptions[source],text;
      status.textContent='正在读取…';
      try{
        if(source==='stored')text=await session?.rescueSave?.();
        else if(source==='before')text=localStorage.getItem(S().backupKey()+'-recovery');
        else if(source==='raw')text=S().storageSnapshot().text;
        else if(source==='history'){
          const index=Number(node('index').value);
          text=S().verifiedBackups()[index];name+='-'+(index+1);
        }else{
          const result=session?.rescueMemory?session.rescueMemory(source):
            source==='memory'?{text:S().memoryText(getState())}:null;
          text=result?.text;
          if(result?.dump){name+='-仅排查';description='未能封装存档。仅供排查，不能导入。';}
        }
        if(id!==request||!dialog.open)return;
        if(typeof text!=='string'||!text.length)throw fail('snapshot-unavailable');
        status.textContent='';present(text,name,description+(source==='memory'?' 内存快照可能含未落盘进度。':'')+' 读取于 '+new Date().toLocaleTimeString()+'。');
      }catch(e){if(id===request)showError('rescue-read',e);}
    }
    async function copy(all=false){
      const item=current,rev=++copyRevision;
      if(!item)return;
      try{
        await navigator.clipboard.writeText(all?item.text:area.value);
        if(rev===copyRevision)status.textContent=all||item.cuts.length===2?'已复制完整文本。':'已复制第 '+(part+1)+' 段。';
      }catch(_){
        if(rev!==copyRevision)return;
        area.focus();area.select();area.setSelectionRange(0,area.value.length);
        status.textContent='自动复制不可用。已选中'+(item.cuts.length===2?'完整文本':'当前段')+'，请长按复制。';
      }
    }
    async function download(share,generic=false){
      const item=current;if(!item)return;
      const {text,filename}=item;status.textContent='正在请求保存…';
      try{
        let notice;
        if(share){await platform.exportText(text,filename);notice='请确认分享结果。';}
        else if(platform?.isNative()){
          const result=await platform.saveText(text,filename,generic,'raw');
          notice=result.status==='cancelled'?'已取消，仍可复制。':'文件已保存并读回。';
        }else{
          const url=URL.createObjectURL(new Blob([text],{type:'application/json'}));
          try{const a=document.createElement('a');a.href=url;a.download=filename;a.click();}
          finally{setTimeout(()=>URL.revokeObjectURL(url),30000);}
          notice='已请求下载。若未出现文件，请复制文本。';
        }
        if(current===item)status.textContent=notice;
      }catch(e){
        const code=S().diagnosticCode(e);
        const known=code!=='save-unknown'&&Object.prototype.hasOwnProperty.call(hints,code);
        if(current===item)showError('rescue-file',fail(known?code:share?'rescue-share':'rescue-download'));
      }
    }
    for(const b of document.querySelectorAll('[data-save-rescue]'))b.addEventListener('click',()=>open());
    for(const source of Object.keys(descriptions))node(source).onclick=()=>select(source);
    node('short').onchange=()=>{
      if(!current)return;
      const {text,name,description,diagnostic,ready}=current;
      present(text,name,description,diagnostic,ready);
      status.textContent='分段已切换，请从第一段重新复制。';
    };
    node('repair').onclick=()=>{
      if(!current||current.diagnostic)return;
      try{
        const result=S().repairCopy(current.text);
        const names=result.keys.map(k=>WIS.Meta.Treasures.definitions[k].name);
        const notes=[result.note,result.rock?'补记打岩历史等级 '+result.rock:'',names.length?'按库存和资金推算付款批次（历史余款可能有差异） · '+names.join('、'):''].filter(Boolean);
        present(result.text,notes.length?'修复副本':'已检查副本',notes.join('。')||'通过读档校验，无需修复。',false,true);
        status.textContent='副本检查完成，尚未替换游戏进度。';
      }catch(e){
        status.textContent='无法安全修复，请保留原件并尝试其他检查点或校验备份。'+label(S().diagnosticCode(e));
      }
    };
    node('install').onclick=()=>{
      if(!current?.ready||!window.confirm(current.description+'\n导入将替换当前进度，可能回退至副本时间。确定继续？'))return;
      const text=current.text;
      clear();WIS.UI.Dialog.close(dialog);install(text);
    };
    node('diagnose').onclick=()=>{
      clear();
      const text=report();
      present(text,'诊断信息','含错误码、环境、异常宝物数量和时间统计，不含存档正文。',true);
      void copy(true);
    };
    node('prev').onclick=()=>{if(current&&part>0){--part;++copyRevision;renderPart();status.textContent='';}};
    node('next').onclick=()=>{if(current&&part<current.cuts.length-2){++part;++copyRevision;renderPart();status.textContent='';}};
    node('copy').onclick=()=>copy();node('all').onclick=()=>copy(true);
    if(node('generic'))node('generic').onclick=()=>download(false,true);
    node('file').onclick=()=>download(false);node('share').onclick=()=>download(true);
    node('close').onclick=()=>{clear();WIS.UI.Dialog.close(dialog);};
    dialog.addEventListener('close',()=>{if(!dialog.open)clear();});
    function offer(text,error){
      open(error);present(text,'待检查存档','尚未替换当前进度。请先保留原件，再检查并修复副本。');
    }
    return {open,offer};
  }
  WIS.UI.SaveRescue=Object.freeze({bind});
}(window.WIS));
