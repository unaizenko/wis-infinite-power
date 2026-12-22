(function defineSaveCompatibility(WIS) {
  "use strict";

  // Formats 2 and 3 are the original and ordered-time IndexedDB readers.
  // Format 4 also understands exact treasure balances and the newer gameplay state.
  // Check containers only. Funding and inventory words can number in the thousands.
  const newerChallenges = ["martialHeartless", "martialSoulWound", "daluoCultivation"];
  // Pages can remain in the sealed return point even when a challenge
  // resets the active ledger. Older readers must reject both envelopes.
  function needsChallengeHistory(domain){
    const c=domain?.meta?.challenges;
    return c?.dragonlessHistory!==undefined||c?.qiLayerHistory!==undefined||
      (typeof c?.returnPoint?.text==='string'&&c.returnPoint.text.slice(0,200).includes('"schemaVersion":82,'));
  }
  function needsNaturalPages(domain) {
    const batch=domain?.cultivation?.systems?.immortal?.progress?.explorationRewards?.naturalBatch;
    if (batch?.context?.naturalPages===1) return true;
    const text=domain?.meta?.challenges?.returnPoint?.text;
    return typeof text==='string' && text.slice(0,200).includes('"schemaVersion":81,');
  }
  function needsPaidReader(domain) {
    if (needsNaturalPages(domain)) return true;
    const meta=domain?.meta, ranks=meta?.bigNumbers;
    // WorkerProtocol writes the envelope header first. The active run may
    // already have spent the last item while the sealed pre-run still owns it.
    const text=meta?.challenges?.returnPoint?.text;
    if(typeof text==='string'&&text.slice(0,200).includes('"schemaVersion":80,'))return true;
    if (ranks?.gBatch?.version===2 || ranks?.tree?.batch?.version===2 ||
        domain?.cultivation?.systems?.immortal?.progress?.explorationRewards?.naturalBatch?.version===2) return true;
    const batches=meta?.treasureBatch;
    if (batches) for (const key of Object.keys(batches)) {
      const r=batches[key];
      if (r?.version===2 || r?.sourcePrefix?.record?.version===2) return true;
    }
    return false;
  }
  function scienceFile(domain){
    return !!(domain?.cultivation?.systems?.science||domain?.core?.preferences?.cultivationAutomationTarget==='science');
  }
  function readerFormat(domain, recovery) {
    if(scienceFile(domain))return 13;
    if (needsChallengeHistory(domain)) return 11;
    if (needsNaturalPages(domain)) return 9;
    if (needsPaidReader(domain)) return 8;
    const meta = domain?.meta;
    const infinity = meta?.infinity;
    const challenges = meta?.challenges;
    if (challenges?.returnPoint) return 7;
    if (infinity?.daluoPath || infinity?.daluoVictories?.length ||
        newerChallenges.some(key => challenges?.activeChallenge === key || challenges?.challengeCompletions?.[key] > 0)) return 4;
    const batches = meta?.treasureBatch;
    if (batches) for (const key of Object.keys(batches)) {
      const batch = batches[key];
      if (batch && (batch.fundingTail?.length || batch.sourcePrefix || meta.treasureStockResidual?.[key]?.length ||
          meta.treasureProgressResidualTail?.[key]?.length || meta.treasureProgressPending?.[key]?.length)) return 4;
    }

    // The published engine retains only 0.1 wall seconds of waiting online income.
    // Offline recovery can span days and does not consume this waiting allowance.
    const ledger = domain?.core?.runtime?.timeLedger;
    let onlineClock = 0;
    let ordered = ledger?.version === 2;
    for (const part of ledger?.pendingContinuousTime || []) {
      if (part.source === "discard") ordered = true;
      if (!part.source || part.source === "online") onlineClock += part.clock;
    }
    for (const task of recovery?.tasks || []) {
      if (task.source === "discard") ordered = true;
      // The released recovery worker may discard even a sub-tick online task
      // on its CPU deadline, or immediately when a trailing discard is present.
      if (task.source === "online" && task.gameSeconds > 0) return 4;
    }
    if (onlineClock > 0.1 + 1e-12 || (onlineClock > 0 && ledger?.pendingDiscard)) return 4;
    return ordered ? 3 : 2;
  }
  WIS.Core.SaveCompatibility = Object.freeze({
    readerFormat, scienceFile, needsPaidReader, needsNaturalPages, needsChallengeHistory,
    requiresNewReader: (domain, recovery) => readerFormat(domain, recovery) > 2
  });
}(window.WIS));

(function defineSaveStorage(WIS) {
  "use strict";

  let offlineRecoveryProvider = null;

  function bindOfflineRecovery(provider) {
    offlineRecoveryProvider = typeof provider === "function" ? provider : null;
  }

  let loadError = null;
  // Last storage value acknowledged by this page, independent of game progress.
  // A stale/background page must not replace a save written by another page.
  let acknowledgedText;
  function assertStorageUnchanged(expected = acknowledgedText) {
    const current = localStorage.getItem(storageKey());
    if (expected !== undefined && current !== expected) {
      const error = Error("另一游戏页面已更新或移除了本地存档，本页面已停止覆盖保存。请先导出需要保留的进度，再重新打开游戏。");
      error.code = "SAVE_CONFLICT";
      throw error;
    }
    return current;
  }
  function persistText(text, snapshot) {
    const receipt = snapshot?.transaction;
    if (receipt && !receipt.active) throw Error("存储事务已结束");
    const beforeText = assertStorageUnchanged();
    try{localStorage.setItem(storageKey(),text);}
    catch(error){
      if(error.name!=='QuotaExceededError'||!verifiedBackups().length)throw error;
      // Never delete the live slot to free space. Only evict optional history.
      const removed=[];
      try{
        let saved=false;
        for(const key of historyKeysForEviction()){
          const value=localStorage.getItem(key);
          if(value===null)continue;
          assertStorageUnchanged(beforeText);
          localStorage.removeItem(key);removed.push([key,value]);
          try{localStorage.setItem(storageKey(),text);saved=true;break;}
          catch(retry){if(retry.name!=='QuotaExceededError')throw retry;}
        }
        if(!saved)throw error;
      }catch(retry){
        for(const [key,value] of removed.reverse()){
          try{
            if(localStorage.getItem(key)===null&&localStorage.getItem(storageKey())===beforeText)
              localStorage.setItem(key,value);
          }catch(restoreError){diagnose('history-restore',restoreError);}
        }
        throw retry;
      }
    }
    // A failed setItem owns no disk write. Explicit receipts are scoped to the
    // import/rebirth save and never follow subsequent ordinary saves.
    if (receipt) {
      if (!receipt.written) receipt.beforeText = beforeText;
      receipt.written = true;
      receipt.text = text;
    }
    acknowledgedText = text;
  }
  // Runtime-only persistence status. Only a successful storage write clears it.
  let saveStatus = { unsaved:false, message:"", revision:0 };
  const statusListeners = new Set(), diagnostics = [];
  function diagnosticCode(error) {
    const message=String(error?.message||'');
    if(error?.name==='QuotaExceededError'||/quota exceeded/i.test(message))return 'storage-quota';
    if(error?.name==='SecurityError')return 'storage-denied';
    if(error?.name==='AbortError')return 'storage-abort';
    if(typeof error?.code==='string'&&/^[a-z0-9_-]{1,64}$/i.test(error.code))return error.code;
    if(/saved export missing or corrupt/.test(message))return 'snapshot-integrity';
    if(/尚无已确认进度/.test(message))return 'snapshot-unavailable';
    if(/capacity|digit limit|超出容量/.test(message))return 'numeric-capacity';
    if(/invalid string length|out of memory/i.test(message))return 'serialization-size';
    return 'save-unknown';
  }
  function diagnose(stage, error) {
    diagnostics.push({stage, build:WIS.Core.Build?.buildId??window.WIS_BUILD?.id, code:diagnosticCode(error), phase:error?.savePhase||error?.sessionPhase, message:String(error?.message || error).slice(0,500),at:Date.now()});
    if (diagnostics.length > 12) diagnostics.shift();
  }
  function publishStatus() {
    for (const listener of statusListeners) try {listener({...saveStatus});} catch(error) {diagnose("save-status-ui",error);}
  }
  function resetStatus() { saveStatus={unsaved:false,message:"",revision:saveStatus.revision};publishStatus(); }
  function confirmExternal() {saveStatus={unsaved:false,message:'',revision:saveStatus.revision+1};publishStatus();}
  function markPending() {saveStatus={...saveStatus,unsaved:true,message:"进度已生效，等待保存确认。"};publishStatus();}
  function noteFailure(error, message="存在未保存进度。请勿刷新或关闭页面。") {
    diagnose("save",error);saveStatus={...saveStatus,unsaved:true,message:error?.code === "SAVE_CONFLICT" || error?.code === "amount-binding" ? error.message : message};publishStatus();
  }
  function subscribeStatus(listener) {statusListeners.add(listener);return ()=>statusListeners.delete(listener);}
  const storageKey = () => WIS.Core.Config.saveKey;
  const backupKey = () => storageKey() + "-before-import";
  const isRecord = value => value && typeof value === "object" && !Array.isArray(value);
  // Extra evidence for newly written tower balances. Older saves have no
  // witness. A smaller negative term can also be a legitimate purchase.
  // This checksum detects accidental wire changes, not malicious edits.
  const tailChecksums=new WeakMap();
  function tailChecksum(tail){
    const cached=tailChecksums.get(tail);
    if(cached!==undefined)return cached;
    let hash=2166136261;
    for(const word of tail){
      hash=Math.imul(hash^word.length,16777619);
      for(let i=0;i<word.length;i++)hash=Math.imul(hash^word.charCodeAt(i),16777619);
    }
    if(Object.isFrozen(tail)&&WIS.Core.Amount.isCanonicalTail(tail))tailChecksums.set(tail,hash>>>0);
    return hash>>>0;
  }
  function towerBindings(domain,validate=false) {return collectBindings(domain,validate,WIS.Core.Amount?.checkDomain);}
  function collectBindings(domain,validate,visit) {
    const A=WIS.Core.Amount,bindings=Object.create(null);
    visit?.(domain,(key,head,tail,scalar)=>{
      const text=String(head);
      if(!/^(?:ee|\(e\^)/.test(text))return;
      if(validate){
        try{A.fromParts(text,String(scalar)==='0'?tail:[String(scalar),...tail]);}
        catch(error){throw bindingError(key,text,error.message);}
      }
      bindings[key]=[text,String(scalar),tail.length,tailChecksum(tail)];
    });
    return bindings;
  }
  function bindingError(key,expected,actual){
    return Object.assign(Error('存档数值校验失败 '+key+' '+expected+' / '+actual),{code:'amount-binding'});
  }
  function verifyBindings(parsed,required=false){
    if(!required&&parsed.towerBindings===undefined)return;
    const expected=parsed.towerBindings===undefined?{}:parsed.towerBindings;
    if(!isRecord(expected)||!isRecord(parsed.data))throw Error('无效的高阶数值记录');
    const actual=towerBindings(parsed.data);
    for(const key of new Set([...Object.keys(actual),...Object.keys(expected)])){
      const a=JSON.stringify(actual[key]),b=JSON.stringify(expected[key]);
      if(a!==b)throw bindingError(key,b,a);
    }
  }
  // Run on the writer (including the session/offline Worker), before an ACK.
  // Re-enter the real reader with detached JSON, without installing its state.
  function checkedText(file,indent,writer=null){
    const text=JSON.stringify(file,null,indent);
    validateText(text,writer);
    return text;
  }
  function validateText(text,writer=null){
    const parsed=JSON.parse(text),restored=prepareInput(parsed,null,writer).state,A=WIS.Core.Amount;
    if(!A?.enabled())return;
    const boxes=s=>[s.core?.resources,s.cultivation?.systems?.immortal?.resources];
    const after=boxes(restored);
    for(const [i,box] of boxes(parsed.data||{}).entries()){
      if(!box)continue;
      for(const key of Object.keys(after[i]||{})){
        if(key.includes('GainResidual')||!Object.prototype.hasOwnProperty.call(box,key))continue;
        const read=owner=>A.field(owner,key,key+'GainResidualTail',key+'GainResidual');
        if(A.compare(read(box),read(after[i]))!==0)throw bindingError(key,box[key],after[i][key]);
      }
    }
    const martial=parsed.data?.cultivation?.systems?.martial?.resources;
    for(const id of Object.keys(martial||{})){
      const entry=martial[id],next=restored.cultivation.systems.martial.resources[id];
      if(!next)continue;
      for(const key of ['amount','total','spent','peak']){
        if(entry[key]===undefined&&!entry[key==='amount'?'residual':key+'Residual'])continue;
        if(A.compare(A.field(entry,key),A.field(next,key))!==0)throw bindingError(id+'.'+key,entry[key],next[key]);
      }
    }
  }

  const historyKey=()=>storageKey()+'-verified';
  // One atomic value per slot. No separate index can get ahead of the data.
  const slotKeys=()=>[0,1,2].map(i=>historyKey()+'-'+i);
  // Keep the primary, exports and the previous plain history reader intact.
  // Only history records use this lossless codec. The tagged sequence is
  // deliberately non-numeric to readers that cannot decode the record.
  const historyLimit=16*1024*1024;
  function historyRecord(seq,text){
    if(text.length>=65536&&text.length<=historyLimit&&text.includes('00000000')){
      const packed=text.replace(/~|0{8,}/g,s=>s==='~'?'~~':'~'+s.length+':');
      if(packed.length<text.length*.92)return seq+'z1/'+text.length+'\n'+packed;
    }
    return seq+'\n'+text;
  }
  function expandHistory(packed,length){
    if(!Number.isSafeInteger(length)||length>historyLimit||length<65536||packed.length>=length)return null;
    const parts=[];let cursor=0,size=0;
    for(let i=packed.indexOf('~');i!==-1;i=packed.indexOf('~',cursor)){
      size+=i-cursor;
      if(size>=length)return null;
      parts.push(packed.slice(cursor,i));
      if(packed[i+1]==='~'){parts.push('~');size++;cursor=i+2;continue;}
      const run=/^([1-9]\d{0,7}):/.exec(packed.slice(i+1,i+10));
      if(!run||+run[1]<8||(size+=+run[1])>length)return null;
      parts.push('0'.repeat(+run[1]));cursor=i+run[0].length+1;
    }
    if(size+packed.length-cursor!==length)return null;
    parts.push(packed.slice(cursor));return parts.join('');
  }
  function historySlots(){
    const slots=[];
    for(const key of slotKeys()){
      const value=localStorage.getItem(key),end=value?.indexOf('\n');
      if(!(end>0))continue;
      const header=value.slice(0,end),tag=/^(\d+)z1\/(\d+)$/.exec(header);
      const seq=Number(tag?tag[1]:header);
      if(!Number.isSafeInteger(seq)||seq<=0)continue;
      const payload=value.slice(end+1),text=tag?expandHistory(payload,Number(tag[2])):payload;
      if(text!==null)slots.push({key,seq,text,raw:value});
    }
    return slots.sort((a,b)=>b.seq-a.seq);
  }
  function historyKeysForEviction(){return [historyKey(),...historySlots().reverse().map(row=>row.key)];}
  function legacyHistory(value){
    if(!value)return [];
    try{
      const list=JSON.parse(value);
      if(Array.isArray(list))return list.slice(0,3).filter(t=>typeof t==='string');
    }catch(error){diagnose('history-read',error);}
    return [];
  }
  function verifiedBackups(){
    try{
      return [...new Set([...historySlots().map(row=>row.text),...legacyHistory(localStorage.getItem(historyKey()))])].slice(0,3);
    }catch(error){diagnose('history-read',error);return [];}
  }
  let historyStatus={mode:'idle',updatedAt:null};
  function rememberVerified(text){
    try{
      const mode=rotateVerified(text);
      historyStatus={mode:mode||'slots',updatedAt:Date.now()};
    }catch(error){
      historyStatus={...historyStatus,mode:'failed'};
      diagnose('history-write',error);
    }
  }
  function rotateVerified(text){
    const legacy=localStorage.getItem(historyKey());
    if(legacy===text)return; // Single-value adapter.
    const slots=historySlots();
    if(legacy){
      // Write newest first. If quota interrupts the copy, the installed
      // prefix and the still-intact legacy array remain in recency order.
      const next=[...new Set([text,...slots.map(row=>row.text),...legacyHistory(legacy)])].slice(0,3);
      const keys=slotKeys(),seq=(slots[0]?.seq||0)+next.length;
      const retained=new Map(slots.filter(row=>next.includes(row.text)).map(row=>[row.text,row.key]));
      const free=keys.filter(key=>![...retained.values()].includes(key));
      try{
        for(const [i,value] of next.entries()){
          const key=retained.get(value)||free.shift();
          localStorage.setItem(key,historyRecord(seq-i,value));
        }
      }catch(error){
        if(error?.name!=='QuotaExceededError'||localStorage.getItem(historyKey())!==legacy)throw error;
        // Keep the previous array intact until its replacement succeeds.
        // Never reclaim the only copy of a checkpoint to make room.
        const prefix=historySlots();
        if(prefix.some(row=>!next.includes(row.text)&&!slots.some(s=>s.text===row.text)))throw error;
        const replacement=JSON.stringify(next);
        try{localStorage.setItem(historyKey(),replacement);}
        catch(fallback){
          if(fallback?.name!=='QuotaExceededError')throw fallback;
          const covered=new Set([text,...legacyHistory(legacy)]);
          const unchanged=()=>localStorage.getItem(storageKey())===text&&localStorage.getItem(historyKey())===legacy;
          for(const row of prefix){
            if(!unchanged())throw fallback;
            if(covered.has(row.text)&&localStorage.getItem(row.key)===row.raw)localStorage.removeItem(row.key);
          }
          if(!unchanged()||historySlots().some(row=>!prefix.some(p=>p.key===row.key&&p.seq===row.seq&&p.text===row.text)))throw fallback;
          localStorage.setItem(historyKey(),replacement);
        }
        for(const row of prefix){
          if(localStorage.getItem(row.key)===row.raw)localStorage.removeItem(row.key);
        }
        return 'legacy';
      }
      if(localStorage.getItem(historyKey())===legacy)localStorage.removeItem(historyKey());
      return;
    }
    const same=slots.find(row=>row.text===text);
    if(same&&same===slots[0])return;
    const key=same?.key||slotKeys().find(k=>!slots.some(row=>row.key===k))||slots[slots.length-1].key;
    localStorage.setItem(key,historyRecord((slots[0]?.seq||0)+1,text));
  }
  function validateRecovery(recovery) {
    try{return validateRecoveryFields(recovery);}
    catch(error){
      if(error&&!error.code)error.code='recovery-invalid';
      throw error;
    }
  }
  function validateRecoveryClock(recovery) {
    for(const flag of ['paused','awaitingStart','awaySuspended']){
      if(recovery[flag]!==undefined&&typeof recovery[flag]!=='boolean')throw Error("恢复暂停或等待标记无效");
    }
    for(const name of ['totalClockSeconds','processedGameSeconds','processedClockSeconds']){
      if(recovery[name]!==undefined&&(!Number.isFinite(recovery[name])||recovery[name]<0))throw Error("恢复时间合计无效");
    }
    let game=recovery.processedGameSeconds??0,clock=recovery.processedClockSeconds??0;
    for(const task of recovery.tasks){
      if(!isRecord(task)||!(task.clockSeconds>0)||!(task.gameSeconds>0)||
         !Number.isFinite(task.clockCursor+task.clockSeconds))throw Error("离线剩余时间无效");
      game+=task.gameSeconds;
      clock+=task.clockSeconds;
      if(!Number.isFinite(game)||!Number.isFinite(clock))throw Error("恢复时间合计无效");
      const ratio=task.gameSeconds/task.clockSeconds;
      if(!Number.isFinite(ratio)||!(ratio>0)||Math.abs(ratio-task.speed)>1e-9*Math.max(ratio,task.speed))
        throw Error("时间片段倍率不一致");
    }
  }
  function validateRecoveryFields(recovery) {
    if (recovery == null) return null;
    if (!isRecord(recovery) || ![1,2].includes(recovery.version) || !Array.isArray(recovery.tasks) || !recovery.tasks.length)
      throw Error("离线任务格式无效");
    if(WIS.Core.Amount?.enabled())WIS.Core.AmountMigration.assertEnvelope(recovery,75);
    const rule = WIS.Core.Config.fixedSettlement;
    if (recovery.settlementRule != null &&
        (![1, 3, 4, 5, rule.version].includes(recovery.settlementRule) || recovery.offlineSegmentSeconds !== rule.offlineSeconds))
      throw Error("不支持的固定分段规则");
    WIS.Simulation.Offline.validateConfirmedSources(recovery.confirmedSources);
    WIS.Simulation.FixedSegment.validateBudget(recovery.segmentBudget);
    if(recovery.workerRecovery!=null){const w=recovery.workerRecovery;
      if(!isRecord(w)||w.version!==1||!Number.isSafeInteger(w.retries)||w.retries<0||w.retries>2||!Number.isSafeInteger(w.sequence)||w.sequence<0)
        throw Error('离线线程恢复记录无效');
    }
    if(recovery.version===2)validateRecoveryClock(recovery);
    const ids = new Set();
    for (const task of recovery.tasks) {
      if (recovery.version === 2) {
        if (typeof task.id !== 'string' || !/^segment-[1-9][0-9]*$/.test(task.id) || ids.has(task.id))
          throw Error("时间片段标识无效或重复");
        ids.add(task.id);
        if (task.source === 'offline' && task.compensationEligible) throw Error("离线片段不能消耗在线补偿");
      }
      if(task.playerRetained!==undefined&&(typeof task.playerRetained!=='boolean'||task.source!=='online'))
        throw Error("主动暂停时间标记无效");
      if(task.historicalOnline!==undefined&&(typeof task.historicalOnline!=='boolean'||
          task.historicalOnline&&(recovery.version!==2||task.source!=='online'||task.sealed!==true||task.randomMode!=='state')))
        throw Error("历史在线快速结算标记无效");
      if(task.originalCompensationEligible!==undefined&&(task.source!=='discard'||typeof task.originalCompensationEligible!=='boolean'))
        throw Error("恢复舍弃片段的原补偿资格无效");
      if(task.source==='discard'&&(recovery.version!==2||task.compensationEligible!==false||task.sealed!==true||task.randomMode!=='state'||!Number.isFinite(task.clockSeconds)||task.clockSeconds<=0||typeof task.reason!=='string'||!task.reason.length||task.reason.length>120))
        throw Error("恢复舍弃时间片段无效");
      if(recovery.version===2&&(!['online','offline','discard'].includes(task.source)||
          !['state','legacy'].includes(task.randomMode)||typeof task.sealed!=='boolean'||
          typeof task.compensationEligible!=='boolean'||!Number.isFinite(task.speed)||task.speed<=0||
          !Number.isFinite(task.clockCursor)||task.clockCursor<0))throw Error("时间片段来源或游标无效");
      if (!Number.isFinite(task?.gameSeconds) || task.gameSeconds <= 0 ||
          !Number.isFinite(task.clockSeconds) || task.clockSeconds <= 0 ||
          (task.logicalTickRemaining != null && (!Number.isFinite(task.logicalTickRemaining) || task.logicalTickRemaining < 0 || task.logicalTickRemaining > (recovery.settlementRule>=5?rule.discreteCadenceSeconds:0.1))))
        throw Error("离线剩余时间无效");
      // Obsolete task.random is ignored: production rewards use deterministic progress.
      // v59 discards obsolete numerical model caches. They are not the
      // confirmed asset/debt record and must not block recovery of that record.
    }
    return recovery;
  }
  // Rule 2 settles only the remaining true-offline debt from its confirmed
  // start state. Old solver cursors are disposable; assets, RNG, clock cursors,
  // online cadence and cumulative work accounting are never replayed or reset.
  function migrateRecovery(recovery, schemaVersion = WIS.Core.Config.saveVersion) {
    if (recovery == null) return null;
    if(WIS.Core.Config.saveVersion>=75)WIS.Core.ClosedBatchMigration?.recovery(recovery);
    const rule = WIS.Core.Config.fixedSettlement;
    const oldRule = recovery.settlementRule === 1 || recovery.settlementRule == null && schemaVersion < 72;
    const segmentBudget = oldRule && recovery.segmentBudget
      ? { ...recovery.segmentBudget, predictor: null, strongFeedback: null, localDiscrete: null, martialInterval: null }
      // Schema 71 also invalidated older black-hole coordinate predictors,
      // independently of the recovery rule recorded by the source envelope.
      : schemaVersion < 71 && recovery.segmentBudget?.predictor
        ? { ...recovery.segmentBudget, predictor: null } : recovery.segmentBudget;
    if(WIS.Core.Amount?.enabled())WIS.Core.AmountMigration.assertEnvelope(recovery,schemaVersion);
    const validated = validateRecovery({ ...recovery, segmentBudget,...(WIS.Core.Amount?.enabled()?{numericModelVersion:recovery.numericModelVersion||1}:{}) });
    // Do not turn an ineligible historic pause into a retryable one by normalizing its rule or cursor.
    const blockRetry = validated.paused && /^release-0\.3\.3\.10(?:-tap|-apk)?-20261213$/.test(validated.pauseReason?.occurredBuild) &&
      (![4,5,6].includes(validated.settlementRule) || validated.fastForwardUsed || validated.fastForwardMetrics != null ||
        validated.tasks[0].fastForward != null);
    return { ...validated, settlementRule: rule.version, offlineSegmentSeconds: rule.offlineSeconds,
      ...(blockRetry ? {pauseReason:{...validated.pauseReason,legacyBatchRetryBlocked:true}} : {}),
      fastForwardUsed: false, fastForwardMetrics: null,
      tasks: validated.tasks.map(({ random, ...task }) => ({ ...task, fastForward: null,
        ...(task.source==="online"&&validated.settlementRule===5&&rule.version>=6?{legacyPricing:true}:{}),
        ...(task.logicalTickRemaining>0?{logicalTickRemaining:WIS.Simulation.SettlementClock.restorePhase(task.logicalTickRemaining,validated.settlementRule??3)}:{}) })) };
  }
  // This is a readout of the unprocessed queues, never an input to settlement.
  // Clock cursors and discard records represent work already accounted for.
  function summarizeLegacyBacklog(ledger, recovery) {
    let pendingGameSeconds = 0;
    let unquantified = false;
    function include(seconds) {
      if (Number.isFinite(seconds) && seconds >= 0 && Number.isFinite(pendingGameSeconds + seconds)) {
        pendingGameSeconds += seconds;
      } else {
        unquantified = true;
      }
    }
    for (const part of ledger.pendingContinuousTime) {
      if (part.source !== 'discard') include(part.clock * part.speed);
    }
    if (recovery != null) {
      if (Array.isArray(recovery.tasks)) {
        for (const task of recovery.tasks) {
          if (task?.source !== 'discard') include(task?.gameSeconds);
        }
      } else {
        unquantified = true;
      }
    }
    return {pendingGameSeconds, unquantified};
  }
  const martialAutoKeys = ['qi','body','heart','soul'];
  function setHistoricalMartialDefaults(defaults, data, schemaVersion) {
    const automation = data.cultivation.systems?.martial?.automation;
    const flags = [data.core.preferences?.martialAbilityAutomationEnabled, ...martialAutoKeys.map(key => automation?.[key])];
    if (flags.every(value => typeof value === 'boolean')) return;
    // Published writers omitted false, older development writers omitted true.
    // Published readers can re-export an untouched funding tail but reject a
    // closed batch with an inventory tail. Unmarked files also occur in production.
    const infinity = data.meta.infinity;
    const challenges = data.meta.challenges;
    const development = schemaVersion === 77 || (schemaVersion === 76 && !flags.includes(true) && (
      flags.includes(false) || data.core.runtime?.timeLedger?.version === 2 || Boolean(infinity?.daluoPath) ||
      Boolean(infinity?.daluoVictories?.length) || challenges?.activeChallenge === 'daluoCultivation' ||
      challenges?.challengeCompletions?.daluoCultivation > 0 ||
      Object.keys(data.meta.treasureBatch || {}).some(key => data.meta.treasureStockResidual?.[key]?.length)
    ));
    defaults.core.preferences.martialAbilityAutomationEnabled = development;
    for (const key of martialAutoKeys) defaults.cultivation.systems.martial.automation[key] = development;
  }
  function prepare(parsed) {return prepareInput(parsed,null);}
  function prepareInput(parsed,preparation,writer=null) {return WIS.Core.State.normalizationTask('save-input',[parsed,preparation,writer],()=>prepareInputSteps(parsed,preparation,writer));}
  function* prepareInputSteps(parsed,preparation,writer) {
    if (!isRecord(parsed) || (parsed.game !== undefined && parsed.game !== "WIS-无限战力系统"))
      throw Error("不是WIS存档");
    verifyBindings(parsed);
    if(WIS.Core.SaveCompatibility.scienceFile(parsed.data??parsed)){
      if(parsed.schemaVersion!==83||parsed.version!==83||![76,77,78,79,80,81,82].includes(parsed.scienceBaseVersion))throw Error('科幻存档版本不匹配');
      parsed={...parsed,version:parsed.scienceBaseVersion,schemaVersion:parsed.scienceBaseVersion};
    }
    const version=Number(parsed.schemaVersion??parsed.version??36);
    const historyFile=version===82;
    if(historyFile!==WIS.Core.SaveCompatibility.needsChallengeHistory(parsed.data??parsed)||
       (historyFile?(parsed.schemaVersion!==82||parsed.version!==82||![76,77,78,79,80,81].includes(parsed.challengeBaseVersion)):
         parsed.challengeBaseVersion!==undefined))throw Error('挑战历史与存档版本不一致');
    const fileVersion=historyFile?parsed.challengeBaseVersion:version;
    // Apply the existing nested combo, return point and paid-page checks unchanged.
    if(historyFile)parsed={...parsed,version:fileVersion,schemaVersion:fileVersion};
    // Protected envelopes still pass the full schema-76 domain validation.
    // A pending input must survive import without changing already-funded gains.
    if(parsed.imprintPriceVersion!==undefined&&parsed.imprintPriceVersion!==1)throw Error('Unsupported imprint price version');
    if((parsed.pricingRuleVersion!==undefined||parsed.paymentReceiptVersion!==undefined)&&
       (parsed.pricingRuleVersion!==2||parsed.paymentReceiptVersion!==2||parsed.imprintPriceVersion!==1))throw Error('不支持的历史计价或付款凭证版本');
    const pageFile = fileVersion === 81;
    if (pageFile !== WIS.Core.SaveCompatibility.needsNaturalPages(parsed.data??parsed))
      throw Error('天材地宝分页账本与存档版本不一致');
    const paidFile = fileVersion === 80 || pageFile;
    const paidData = WIS.Core.SaveCompatibility.needsPaidReader(parsed.data??parsed);
    if(paidData!==paidFile)throw Error('批量付款记录与存档版本不一致');
    const challengeFile = fileVersion === 79 || (paidFile && parsed.data?.meta?.challenges?.returnPoint !== undefined);
    const comboFile = fileVersion === 78 || ((challengeFile || paidFile) && parsed.pendingTrainingCombo === true);
    const protectedFile = WIS.Core.Config.saveVersion === 76 && (fileVersion === 77 || comboFile || challengeFile || paidFile);
    if (challengeFile !== (parsed.data?.meta?.challenges?.returnPoint !== undefined) ||
        (!parsed.data && parsed.meta?.challenges?.returnPoint !== undefined))
      throw Error("挑战恢复记录与存档版本不一致");
    if (protectedFile && (parsed.schemaVersion !== fileVersion || parsed.version !== fileVersion)) throw Error('受保护存档的版本标识不一致');
    if (comboFile ? parsed.pendingTrainingCombo !== true || ![76,77].includes(parsed.baseSchemaVersion) : parsed.pendingTrainingCombo !== undefined)
      throw Error('未结连击存档标识无效');
    const schemaVersion = protectedFile ? 76 : fileVersion;
    // User-authorized legacy load policy: abandon old unprocessed time only
    // at a complete, private load boundary; native model2/rule3 debt is retained.
    if (!Number.isInteger(schemaVersion) || schemaVersion < 36 || schemaVersion > WIS.Core.Config.saveVersion)throw Error('不支持的存档版本');
    if(schemaVersion>=76&&parsed.numericModelVersion!==2)throw Object.assign(Error('不支持的数值模型版本；原存档保持不变'),{code:'amount-model-version'});
    if(schemaVersion>=76&&![4,5,WIS.Core.Config.fixedSettlement.version].includes(parsed.settlementRule))throw Error('当前存档结算规则不受支持，原存档保持不变');
    const discardLegacyBacklog=WIS.Core.Config.saveVersion>=75&&(schemaVersion<75||schemaVersion===75&&parsed.numericModelVersion===1);
    const loadedAt=preparation?.loadedAt??Date.now();
    if(!discardLegacyBacklog&&WIS.Core.Config.saveVersion>=75&&WIS.Core.ClosedBatchMigration)WIS.Core.ClosedBatchMigration.recovery(parsed.offlineRecovery);
    if(parsed.numericModelVersion===2&&schemaVersion<76&&parsed.settlementRule!==3)throw Error('数值模型2结算规则与存档版本不匹配');
    if(WIS.Core.Amount?.enabled())WIS.Core.AmountMigration.assertEnvelope(parsed,schemaVersion);
    // Explicit imports from the known martial lab are compatible. Never read
    // its localStorage key or accept unknown test formats as official saves.
    if (parsed.testVariant != null && (parsed.testVariant !== "martial-test-20261002" || schemaVersion !== 70))
      throw Error("不支持的测试版存档");
    let data=preparation?.data;
    if(!data){
    data = unwrap(parsed);
    // Versions 36 and 37 read flat resources. A nested snapshot would silently load as a fresh game.
    if (schemaVersion < 38 && data?.core && data.powerSystem && data.cultivation && data.meta)
      throw Error("存档版本与分区进度格式不符，请使用游戏导出的完整存档");
    yield ()=>WIS.Core.State.validateContainerShapes(data);
    yield ()=>WIS.Core.State.validateRankSchema(data,schemaVersion);
    if(parsed.encoding!=null) {
      if(parsed.encoding!=='sparse-v1'||schemaVersion<61||!data?.core?.resources||!data.powerSystem||!data.cultivation||!data.meta)throw Error('稀疏存档格式无效');
      const fresh=()=>{const create=()=>WIS.Core.State.toSerializable(WIS.Core.State.fresh());return WIS.Core.Amount?.enabled()&&schemaVersion<75?WIS.Core.Amount.withLegacy(create):create();};
      const defaults=yield ()=>schemaVersion<74&&WIS.Meta.BigNumbers?.withLegacyRanks?WIS.Meta.BigNumbers.withLegacyRanks(fresh):fresh();
      // Schema 70 introduced martial automation. Earlier archives receive the same
      // new-system defaults as their equivalent complete-domain saves.
      if(WIS.Core.Config.saveVersion>=76 && fileVersion>=70)setHistoricalMartialDefaults(defaults,data,comboFile ? parsed.baseSchemaVersion : challengeFile ? 77 : fileVersion);
      // The source schema owns whether a precision context existed. Future
      // defaults must not fabricate metadata before legacy validation/migration.
      if(schemaVersion<74&&defaults.meta?.bigNumbers)delete defaults.meta.bigNumbers.rankBasis;
      if(WIS.Core.Config.saveVersion>=75&&parsed.numericModelVersion!==2){defaults.meta.closedBatchModel=1;delete defaults.meta.treasureBatch;}
      // Missing shared rows may still live under the old producer. Let state
      // normalization choose the owner per row before it supplies zero fields.
      delete defaults.meta.universeCoefficients;
      // r17–r19 omitted the conversion marker when it equalled the default.
      // Either conversion flag or a shared ledger proves this save already
      // used event-based achievements. Older exports only have resource history.
      const flags = data.meta.achievements;
      const hasConversionRules = flags?.martialHeart || flags?.martialSoul ||
        flags?.martialGrandHarmony || data.meta.universeCoefficients !== undefined;
      const martial = data.cultivation.systems?.martial;
      const history = data.meta.statistics?.martialHistory;
      // Shared schema 76 also contains passive-only saves. Sparse exports
      // omit zero fields. A paid conversion leaves investment or heart spent;
      // rebirth retains only the archived resource history.
      const hasConversionHistory = martial?.heartInvestment || martial?.resources?.heart?.spent ||
        history?.heart || history?.soul;
      if (!hasConversionRules && (schemaVersion < 76 || hasConversionHistory)) {
        defaults.meta.statistics.martialConversionAchievementsVersion = 0;
      }
      const expand=(value,base)=>{
        if(value===undefined)return base;
        if(!isRecord(value)||WIS.Core.BigNum.isDecimal(value))return value;
        const out={};for(const key of new Set([...Object.keys(base||{}),...Object.keys(value)]))out[key]=expand(value[key],base?.[key]);return out;
      };
      data=expand(data,defaults);
    }
    // Sparse exports omit the default v1 tag, so inspect only after expansion.
    if (schemaVersion === 76 && data?.core?.runtime?.timeLedger) {
      const runtime=data.core.runtime, timeLedger=WIS.Core.State.recoverResetLedger(runtime.timeLedger);
      if (timeLedger!==runtime.timeLedger) data={...data,core:{...data.core,runtime:{...runtime,timeLedger}}};
    }
    if(preparation){data=preparation.scope?.seal(data)??data;preparation.data=data;}
    }
    // Economic validation also runs inside normalizeDomain. Complete the
    // private payment migration first so that no old order is priced twice.
    if(WIS.Core.Amount?.enabled()&&WIS.Core.ClosedBatchMigration?.historical){
      const updated=yield ()=>WIS.Core.ClosedBatchMigration.historical(data,parsed);
      if(updated!==data)data=preparation?.scope?.seal(updated)??updated;
    }
    const candidate = yield ()=>WIS.Core.State.migrate(schemaVersion, data,preparation?.migrationContext,writer);
    const offlineRecovery = yield ()=>migrateRecovery(discardLegacyBacklog?null:parsed.offlineRecovery, schemaVersion);
    if(WIS.Core.Config.saveVersion>=75&&WIS.Core.ClosedBatchMigration){
      if(parsed.numericModelVersion===2&&candidate.meta.closedBatchModel!==2)throw Error('数值模型2状态标识不匹配');
      if(parsed.numericModelVersion!==2)candidate.meta.closedBatchModel=1;
      const legacyPricing=parsed.numericModelVersion===2&&parsed.imprintPriceVersion===undefined;
      // Use the original protected envelope, before 77 is mapped to domain 76.
      const legacyReceipt=parsed.paymentReceiptVersion===undefined&&fileVersion===77&&parsed.version===77&&parsed.schemaVersion===77&&
        parsed.imprintPriceVersion===1&&parsed.numericModelVersion===2&&parsed.settlementRule===4&&
        parsed.numericTailPolicyVersion===3&&parsed.numericEconomyPolicyVersion===1;
      yield ()=>WIS.Core.ClosedBatchMigration.upgrade(candidate,legacyPricing,legacyReceipt,writer);
    }
    yield ()=>WIS.Core.Runtime.withState(candidate, () => WIS.Core.Effects.withIsolatedState(candidate, () => {
      WIS.Meta.TreasureProgress.ensure(candidate);
      WIS.Cultivation.ExplorationProgress?.validate?.(candidate);
      for (const key of WIS.Meta.Treasures.keys) {
        if(writer)WIS.Meta.ClosedTreasures.validateProgress(candidate,key,writer);
        else WIS.Meta.TreasureLedger.progress(candidate,key,true);
        if (WIS.Meta.TreasureLedger.sign(WIS.Meta.TreasureLedger.stock(candidate, key)) < 0)
          throw Error("宝物库存账本无效");
      }
    }));
    if(preparation)preparation.phase='organizing';
    // A session self-check discards this detached domain. Optional compaction
    // changes only that copy. Imports, recovery and sealed challenge returns
    // still organize after all validation, exactly as on a cold read.
    if((!writer||challengeFile)&&WIS.Meta.ClosedTreasures?.organizeArchives)
      yield* WIS.Meta.ClosedTreasures.organizeArchives(candidate);
    let legacyBacklogDiscarded=null;
    if(discardLegacyBacklog){
      const rt=candidate.core.runtime,ledger=rt.timeLedger;
      legacyBacklogDiscarded={schemaVersion,numericModelVersion:parsed.numericModelVersion??null,rule:parsed.offlineRecovery?.settlementRule??null,policy:'discard-on-legacy-load',loadedAt,...summarizeLegacyBacklog(ledger,parsed.offlineRecovery)};
      rt.timeLedger={...ledger,pendingContinuousTime:[],awaySince:null,boundaryAt:loadedAt,registeredUntil:loadedAt};
      rt.lastUpdateAt=loadedAt;
      delete rt.onlineCadenceRemaining;
    }
    if (challengeFile) yield ()=>WIS.Meta.Challenges.prepareReturnPoint(candidate);
    const runtime=candidate.core.runtime;
    if(runtime.onlineCadenceRemaining!=null)
      runtime.onlineCadenceRemaining=WIS.Simulation.SettlementClock.restorePhase(runtime.onlineCadenceRemaining,parsed.settlementRule??3);
    WIS.Simulation.SettlementClock.inheritPricing(runtime,parsed.settlementRule);
    const trainingComboPrefix=parsed.trainingComboPrefix;
    if(comboFile && (!Number.isSafeInteger(trainingComboPrefix) || trainingComboPrefix<0 || trainingComboPrefix>candidate.core.runtime.timeLedger.pendingContinuousTime.length))throw Error('无效的连击结算边界');
    return { schemaVersion: version, state: candidate, data, offlineRecovery, ...(comboFile?{pendingTrainingCombo:true,trainingComboPrefix}:{}), ...(legacyBacklogDiscarded?{legacyBacklogDiscarded}:{}) };
  }
  // Candidate migration may restart its pure outer preparation after an inner
  // proof suspends. Completed arithmetic tasks remain private to this work.
  function prepareWork(parsed,{isCurrent=()=>true}={}) {
    const text=JSON.stringify(parsed,(_key,value)=>{if(typeof value==='number'&&!Number.isFinite(value)||['function','symbol','bigint'].includes(typeof value))throw Error('存档必须为有效JSON数据');return value;});
    // One private immutable-input preparation per work. Mathematical retries
    // retain the expanded prefix; they never rebuild defaults or parse JSON.
    // Nothing is published before migration and all post-checks complete.
    const Exact=WIS.Core.RankExact,scope=Exact&&WIS.Core.Amount?.enabled()?WIS.Core.State.createLoadNormalizationScope():null,input=scope?scope.seal(JSON.parse(text)):JSON.parse(text),preparation={data:null,scope,phase:'validating',loadedAt:Date.now(),migrationContext:Exact?WIS.Core.State.createMigrationContext():null},evaluate=()=>scope?scope.run(()=>prepareInput(input,preparation)):prepareInput(input,preparation);
    if(Exact){const inner=Exact.createWork(evaluate,{isCurrent}),release=()=>{scope?.close();preparation.data=null;preparation.migrationContext?.close();preparation.migrationContext=null;};return Object.freeze({...inner,phase:()=>preparation.phase,
      advance(options){
        // Large challenge files validate two sets of exact ledgers. Re-entering
        // a suspended proof can consume a short slice before its next operation.
        // Amortize that prefix while respecting the caller's hard operation cap.
        if ((input.schemaVersion===79||input.schemaVersion===80||input.schemaVersion===81||input.schemaVersion===82) && options?.deadline!==undefined && options.minimumOperations===undefined)
          options={...options,minimumOperations:Math.min(32,options.maximumOperations??256)};
        try{const next=inner.advance(options);if(next.done)release();return next;}catch(error){release();throw error;}
      },
      runSync(){try{return inner.runSync();}finally{release();}},cancel(){release();inner.cancel();}});}
    let value=null,done=false,cancelled=false,error=null;
    const check=()=>{if(cancelled)throw Object.assign(Error('load cancelled'),{code:'rank-work-cancelled'});if(error)throw error;if(!isCurrent()){error=Object.assign(Error('load owner changed'),{code:'rank-work-stale'});throw error;}};
    return {phase:()=>preparation.phase,advance({deadline=Infinity}={}){check();if(performance.now()>=deadline&&!done)return {done:false,operations:0};try{if(!done){value=evaluate();done=true;}return {done:true,operations:0};}catch(e){error=e;throw e;}},result(){check();return done?value:null;},cancel(){cancelled=true;preparation.data=null;preparation.migrationContext?.close();preparation.migrationContext=null;value=null;}};
  }
  // Only bootstrap uses this optimization, after confirming no active slot.
  // A dedicated worker has no storage or settlement authority. Failure to
  // start, an incompatible reply or an invalid file takes the normal reader.
  let mirrorSequence=0;
  function readWork() {
    const text=localStorage.getItem(storageKey());let work=null,value=null,done=false,cancelled=false,failure=null;
    // A malformed mirror still has an observed value for conflict checks.
    acknowledgedText=text;
    const current=()=>!cancelled&&localStorage.getItem(storageKey())===text;
    let prepared=null,stop=null;
    function prepareStartup(){
      const {WorkerClient:client,OfflineWorkerBundle:bundle,WorkerProtocol:protocol}=WIS.Simulation??{};
      const build=WIS.Core.Build?.buildId;
      if(!text||text.length<262144||cancelled||done||work||prepared||stop||failure||
         typeof Worker!=='function'||!client||!protocol||!build||bundle?.build!==build)return null;
      let worker;
      try{worker=client.spawnBlob(client.bundleBlob(bundle),{name:'WIS mirror validation'});}
      catch{return null;}
      const id=++mirrorSequence;
      return new Promise(resolve=>{
        let closed=false,timer;
        function finish(){
          if(closed)return;
          closed=true;stop=null;clearTimeout(timer);
          worker.onmessage=worker.onerror=worker.onmessageerror=null;
          try{worker.terminate();}catch{}
          resolve();
        }
        stop=finish;
        timer=setTimeout(finish,30000);
        worker.onerror=event=>{event.preventDefault?.();finish();};
        worker.onmessageerror=finish;
        worker.onmessage=({data:r})=>{
          if(closed)return;
          try{
            if(!cancelled&&!work&&!done&&!failure&&r?.id===id&&r.build===build&&
               r.type==='mirror-ready'&&r.protocol===protocol.version&&typeof r.domain==='string'&&current()){
              const domain=protocol.decodeMirror(r.domain);
              if(!domain?.core||!domain.powerSystem||!domain.cultivation||!domain.meta)return;
              prepared={...r.flags,state:WIS.Core.State.cloneForSimulation(domain)};
            }
          }catch{prepared=null;}
          finally{finish();}
        };
        try{worker.postMessage({type:'prepare-mirror',protocol:protocol.version,id,build,text});}
        catch{finish();}
      });
    }
    return {prepareStartup,phase:()=>prepared?"organizing":work?.phase?.()??"reading",advance(options){if(cancelled)throw Object.assign(Error('load cancelled'),{code:'rank-work-cancelled'});if(failure)throw failure;
      try {if(!current())throw Object.assign(Error('storage changed during load'),{code:'rank-work-stale'});
        if(done)return {done:true,operations:0};
        if(prepared){value=prepared;prepared=null;}
        else if(text){if(!work)work=prepareWork(JSON.parse(text),{isCurrent:current});const next=work.advance(options);if(!next.done)return next;value=work.result();}
        acknowledgedText=text;loadError=null;done=true;return {done:true,operations:0};
      }catch(error){if(!failure){failure=error;loadError=String(error.message||error);noteFailure(error,'原存档读取失败，已保留原文并停用自动保存。');}throw error;}
    },result(){if(failure)throw failure;return done?value:null;},cancel(){cancelled=true;stop?.();work?.cancel();value=prepared=null;}};
  }
  function read() {
    try {
      const value = localStorage.getItem(storageKey());
      if (!value) { acknowledgedText = value; return null; }
      const saved = prepare(JSON.parse(value));
      loadError = null;
      acknowledgedText = value;
      return saved;
    } catch (error) {
      loadError = String(error.message || error);
      noteFailure(error, "原存档读取失败；当前使用临时未保存会话，原存档仍保留且自动保存已停用。请导入有效存档、恢复备份，或确认不需要旧存档后重置游戏。");
      throw error;
    }
  }
  function confirmSessionLoad() {
    loadError = null;
    confirmExternal();
  }
  function storageSnapshot({ transaction = false } = {}) {
    return { text: localStorage.getItem(storageKey()), acknowledgedText, loadError, saveStatus:{...saveStatus},
      ...(transaction ? { transaction: { active: true, written: false } } : {}) };
  }
  function finishStorageTransaction(snapshot) {
    const receipt=snapshot?.transaction;
    if(receipt?.active&&receipt.written&&receipt.text===acknowledgedText)rememberVerified(receipt.text);
    if(receipt)receipt.active=false;
  }
  function restoreStorage(snapshot) {
    const receipt = snapshot.transaction;
    if (receipt && !receipt.active) return false;
    loadError = snapshot.loadError;
    saveStatus = snapshot.saveStatus ? {...snapshot.saveStatus} : {unsaved:false,message:"",revision:saveStatus.revision};
    try {
      if (receipt && !receipt.written) {
        // No successful transaction write: restore page authority only, never
        // write the earlier disk snapshot over another page's newer save.
        acknowledgedText = snapshot.acknowledgedText;
        assertStorageUnchanged();
        assertStorageUnchanged(snapshot.text);
      } else {
        assertStorageUnchanged(receipt ? receipt.text : acknowledgedText);
        const text = receipt ? receipt.beforeText : snapshot.text;
        if (text === null) localStorage.removeItem(storageKey());
        else localStorage.setItem(storageKey(), text);
        acknowledgedText = text;
      }
      publishStatus();
      return true;
    } catch (error) {
      noteFailure(error, "原进度已恢复到内存，但本地存档恢复失败，存在未保存进度。请勿刷新或关闭页面。");
      throw error;
    } finally {
      if(receipt)receipt.active=false;
    }
  }
  function acceptLoaded(snapshot) {
    if (snapshot?.transaction) {
      assertStorageUnchanged();
      assertStorageUnchanged(snapshot.text);
    }
    acknowledgedText = localStorage.getItem(storageKey());
    loadError = null;
    resetStatus();
  }
  function rescueBackup(state,options){
    const current=assertStorageUnchanged();
    const text=memoryText(state,options.capturedAt,{...options,rescueSource:'memory'});
    const key=backupKey()+'-recovery';
    assertStorageUnchanged(current);
    const previous=localStorage.getItem(key);
    if(previous!==null&&previous!==text)throw Error('已有修复前备份，请先导出并保管');
    localStorage.setItem(key,text);
    if(localStorage.getItem(key)!==text)throw Error('修复前备份写入失败');
  }
  function backup(state, options = {}) {
    const current = assertStorageUnchanged();
    // A restore must not replace its own source before the new main save is
    // durable. Keeping the bytes also survives a second storage-write failure.
    // Protected sessions retain any earlier backup instead of copying bad data
    // over it. Ordinary imports still back up the current valid state.
    if ((options.preserveExisting === true || loadError) && localStorage.getItem(backupKey()) !== null) return backupKey();
    const saved = WIS.Core.State.cloneForSimulation(state);
    const ledger = saved.core.runtime.timeLedger;
    // The caller captured this state and pending together before entering hold.
    // A standalone backup uses the state's existing authority, never wall now.
    const capturedAt = options.capturedAt ?? Math.max(saved.lastUpdateAt, ledger.boundaryAt, ledger.registeredUntil);
    saved.lastUpdateAt = capturedAt;
    const recovery = Object.prototype.hasOwnProperty.call(options, 'offlineRecoveryOverride')
      ? options.offlineRecoveryOverride : offlineRecoveryProvider?.(options);
    const text = loadError ? localStorage.getItem(storageKey()) : checkedText(envelope(saved, false,
      { ...options, offlineRecoveryOverride: recovery ? { ...recovery, closedAt: capturedAt } : null }));
    assertStorageUnchanged(current);
    localStorage.setItem(backupKey(), text);
    return backupKey();
  }

  function stageProtectedImport(text, snapshot) {
    if (!loadError || !snapshot?.transaction?.active) throw Error("缺少受保护的存档导入事务");
    assertStorageUnchanged(snapshot.text);
    // The temporary loop must remain unable to save through pagehide.
    // Normal startup will validate the complete envelope and own the new slot.
    persistText(text, snapshot);
  }

  function readRaw() {
    return read()?.data ?? null;
  }

  function write(state, options) {
    try {
      const diag=WIS.Simulation?.FixedSegment?.diagnostics;
      const result=diag ? diag.measure("save",()=>writeSnapshot(state,options)) : writeSnapshot(state,options);
      saveStatus={unsaved:false,message:"",revision:saveStatus.revision+1};publishStatus();
      return result;
    } catch(error) {noteFailure(error);throw error;}
  }
  function writeSnapshot(state, options) {
    if (loadError) throw Error("原存档读取失败，自动保存已停用：" + loadError);
    const text=checkedText(envelope(state,false,options));
    persistText(text,options?.storageTransaction);
    if(!options?.storageTransaction?.transaction)rememberVerified(text);
  }

  // Only the version-checked offline Worker coordinator calls this boundary.
  // Serialization is performed in the Worker; storage success is its durable ACK.
  function writePrepared(text,fromCheckedWorker=false) {
    try {
      if(loadError)throw Error('原存档读取失败，自动保存已停用：'+loadError);
      if(typeof text!=='string'||!text.length)throw Error('离线检查点存档为空');
      if(fromCheckedWorker)verifyBindings(JSON.parse(text),true);
      else validateText(text);
      persistText(text);
      rememberVerified(text);
      saveStatus={unsaved:false,message:'',revision:saveStatus.revision+1};publishStatus();
    }catch(error){noteFailure(error);throw error;}
  }

  function clearVerifiedBackups(){historyStatus={mode:"idle",updatedAt:null};for(const key of [historyKey(),...slotKeys()])localStorage.removeItem(key);}
  function remove() {
    localStorage.removeItem(WIS.Core.Config.saveKey);
    clearVerifiedBackups();
    localStorage.removeItem(backupKey()+'-recovery');
    acknowledgedText = null;
    loadError = null;
    resetStatus();
  }

  function sessionPolicy() {
    const temporary=loadError !== null;
    return {mode:temporary?"temporary":"normal",persistenceAllowed:!temporary,durableRecoveryAllowed:!temporary,backgroundAccrualAllowed:!temporary};
  }

  let persistenceDefaults;
  function persistLive(state,simulationLoop,offlineSimulation,options = {}) {
    if (WIS.Core.Save.getLoadError()) return;
    try {
    const prepared = simulationLoop?.prepareSave(options);
    // While a file-picker/import transaction owns the foreground, ordinary
    // saves are intentionally skipped. Only the import commit path may persist
    // the newly installed state; otherwise a hidden/closing event could serialize
    // a half-frozen old session.
    if (prepared === false && simulationLoop?.isImportHoldActive?.() && options.importCommit !== true) return false;
    // Manual actions save outside the simulation transaction. Their confirmed
    // state must replace any model checkpoint made before the action.
    if (!options.preserveSourceModels && !offlineSimulation?.isInternalWork()) offlineSimulation?.invalidateSourceModels();
    const saved = WIS.Core.State.cloneForSimulation(state);
    // Uncommitted intervals are saved explicitly by prepareSave. Rewinding
    // this watermark as well would settle the same foreground time twice.
    saved.lastUpdateAt = Date.now();
    WIS.Core.Save.write(saved, options);
    } catch(error) { WIS.Core.Save.noteFailure(error); throw error; }
  }

  function sparseData(state,rescue=false) {
    const S=WIS.Core.State;
    if (!rescue && !persistenceDefaults) persistenceDefaults = S.fresh();
    // envelope owns this validated private snapshot; never passed a live domain.
    const data={core:state.core,powerSystem:state.powerSystem,cultivation:state.cultivation,meta:state.meta};
    const meta=data.meta;
    for(const key of ['treasureProgress','treasureProgressResidual','treasureProgressResidualTail','treasureStockResidual','treasureCredits']) {
      if(key==='treasureProgress') {for(const k of Object.keys(meta.treasureProgressFinite||{}))delete meta[key][k];}
      else if(meta[key])for(const [k,v] of Object.entries(meta[key]))if(v==null||Array.isArray(v)&&!v.length||WIS.Core.BigNum.isDecimal(v)&&v.eq(0)||v===0||v==='0')delete meta[key][k];
    }
    if(meta.treasureDiagnostics)meta.treasureDiagnostics={...meta.treasureDiagnostics,recent:[]};
    const strip=value=>{
      if(!value||typeof value!=='object'||WIS.Core.BigNum.isDecimal(value))return value;
      if(Array.isArray(value))return value.map(strip);
      return Object.fromEntries(Object.entries(value).filter(([key])=>!['closedLedger','closedProgress','stockRoundingSensitivity','batchesSensitivity','sensitivity','boundScope','policy','progressBefore','progressAfter','tailBoundary'].includes(key)).map(([k,v])=>[k,strip(v)]));
    };
    meta.treasureProgressStatus=strip(meta.treasureProgressStatus);
    const martialAutomation = data.cultivation.systems?.martial?.automation;
    function prune(value,defaults,key='') {
      // Older channels used opposite defaults for these five switches.
      if(WIS.Core.Config.saveVersion>=76 && (key==='martialAbilityAutomationEnabled' ||
          key==='automation' && value===martialAutomation)) return value;
      // Required numerical context must not be reconstructed from fresh defaults.
      if(key==='science'&&value===data.cultivation.systems.science)return value;
      if(key==='returnPoint' && value===meta.challenges.returnPoint)return value;
      if(key==='martialConversionAchievementsVersion')return value;
      if(key==='rankBasis'&&WIS.Core.Config.saveVersion>=74)return value;
      // This version discriminates legacy ledger arrays from finite records.
      // Keep the union intact: shape validation runs before sparse expansion.
      if(value?.kind==='wis-closed-batch'&&value.version===2)return value;
      if(key==='explorationRewards')return value;
      if(['lastUpdateAt','randomState','joules','power'].includes(key))return value;
      if(value&&typeof value==='object'&&!Array.isArray(value)&&!WIS.Core.BigNum.isDecimal(value)) {
        const out={};for(const k of Object.keys(value).sort()){const v=value[k],next=prune(v,defaults?.[k],k);if(next!==undefined)out[k]=next;}
        return Object.keys(out).length?out:undefined;
      }
      // A missing default or arrays of different lengths cannot encode alike.
      // Avoid building a second multi-megabyte string just to discard it.
      if(defaults===undefined||Array.isArray(value)&&Array.isArray(defaults)&&value.length!==defaults.length)return value;
      if(JSON.stringify(value)===JSON.stringify(defaults))return undefined;
      return value;
    }
    // Empty root domains are still explicit WIS save identity markers.
    const sparse = Object.fromEntries(['core','powerSystem','cultivation','meta'].map(k=>[k,prune(data[k],rescue?undefined:persistenceDefaults[k])||{}]));
    // Released readers default this switch to on when a sparse file omits it.
    sparse.core.preferences = {...sparse.core.preferences, buttonConfirmationEnabled: state.buttonConfirmationEnabled === true};
    delete sparse.core.preferences.onlineOverloadDiscardEnabled;
    return sparse;
  }

  function envelope(state, includeExportMetadata = true, options = {}, writer=null) {
    const bindings=towerBindings(state,true);
    state = WIS.Core.State.cloneForSimulation(state);
    WIS.Core.State.validateRankSchema(state,WIS.Core.Config.saveVersion,true);
    WIS.Meta.TreasureProgress?.ensure(state);
    WIS.Core.ClosedBatchMigration?.validate(state,false,false,writer);
    WIS.Cultivation.ExplorationProgress?.ensure?.(state);
    const offlineRecovery = Object.prototype.hasOwnProperty.call(options, 'offlineRecoveryOverride')
      ? options.offlineRecoveryOverride
      : (offlineRecoveryProvider?.(options) ?? null);
    return composeFile(state,includeExportMetadata,options,bindings,offlineRecovery,false);
  }

  // Do not call the writer, settle time, synthesize defaults or validate
  // balances here. A subsequent import must still pass the ordinary reader.
  function memoryText(domain,now,options={}) {
    const state=WIS.Core.State.cloneForSimulation(domain);
    if(Number.isSafeInteger(now))state.lastUpdateAt=now;
    const bindings=collectBindings(state,false,WIS.Core.Amount?.visitTails);
    const file=composeFile(state,false,options,bindings,options.offlineRecoveryOverride,true);
    file.rescue={source:options.rescueSource==='checkpoint'?'checkpoint':'memory',validated:false};
    return JSON.stringify(file);
  }
  function composeFile(state,includeExportMetadata,options,bindings,offlineRecovery,rescue) {
    const baseSchemaVersion = WIS.Core.Config.saveVersion === 76 && WIS.Core.SaveCompatibility.requiresNewReader(state, offlineRecovery)
      ? 77 : WIS.Core.Config.saveVersion;
    const pending = options.pendingTrainingCombo === true && (rescue||!WIS.Meta.Achievements.has(state,'lightningFiveWhip'));
    const point = state.meta.challenges.returnPoint;
    if (point !== undefined && (!point?.key || point.key !== state.activeChallenge || typeof point.text !== 'string'))
      throw Error('缺少当前挑战的恢复记录');
    const sci=WIS.Core.SaveCompatibility.scienceFile(state);
    const historyFile=WIS.Core.SaveCompatibility.needsChallengeHistory(state);
    const fileVersion = WIS.Core.SaveCompatibility.needsNaturalPages(state) ? 81 :
      WIS.Core.SaveCompatibility.needsPaidReader(state) ? 80 : point ? 79 : pending ? 78 : baseSchemaVersion;
    const trainingComboPrefix = options.trainingComboPrefix ?? state.core.runtime.timeLedger.pendingContinuousTime.length;
    if(pending && (!Number.isSafeInteger(trainingComboPrefix)||trainingComboPrefix<0||trainingComboPrefix>state.core.runtime.timeLedger.pendingContinuousTime.length))throw Error('无效的连击结算边界');
    return {
      game: "WIS-无限战力系统",
      encoding: "sparse-v1",
      schemaVersion: sci?83:historyFile?82:fileVersion,
      version: sci?83:historyFile?82:fileVersion,
      ...(sci?{scienceBaseVersion:historyFile?82:fileVersion}:{}),
      ...(historyFile?{challengeBaseVersion:fileVersion}:{}),
      ...(pending ? {pendingTrainingCombo:true,trainingComboPrefix,baseSchemaVersion} : {}),
      ...(WIS.Core.Amount?.enabled()?{numericModelVersion:state.meta.closedBatchModel===2?2:1,numericTailPolicyVersion:WIS.Core.AmountProducts.tailPolicy.version,numericEconomyPolicyVersion:WIS.Core.AmountProducts.economyPolicy.version,...(state.meta.closedBatchModel===2?{settlementRule:WIS.Core.Config.fixedSettlement.version,imprintPriceVersion:1,pricingRuleVersion:2,paymentReceiptVersion:2}:{})}:{}),
      ...(includeExportMetadata ? { exportedAt: new Date().toISOString() } : {}),
      ...(offlineRecovery ? { offlineRecovery } : {}),
      ...(Object.keys(bindings).length?{towerBindings:bindings}:{}),
      data: sparseData(state,rescue)
    };
  }

  function unwrap(parsed) {
    return parsed?.data ?? parsed;
  }

  // Operate on detached bytes. Neither a marker nor UI consent waives
  // validation of bindings, policies, inventory, obligations or funding.
  function repairCopy(text) {
    const file=JSON.parse(text),data=file.data,meta=data?.meta;
    let error;
    try { prepare(file);return {text,keys:[],rock:0}; } catch(e){error=e;}
    if(error.code==='recovery-invalid'){
      // Only expendable scheduler metadata may be repaired. Never infer time,
      // speed, source, authorization or a payment from inconsistent fields.
      const r=file.offlineRecovery,w=r?.workerRecovery;
      if(r?.version!==2||!Array.isArray(r.tasks)||file.pendingTrainingCombo||r.paused||meta?.challenges?.activeChallenge)throw error;
      let note;
      if(error.message==='离线线程恢复记录无效'&&w?.version===1&&Number.isSafeInteger(w.sequence)&&w.sequence>=0&&Number.isSafeInteger(w.retries)&&w.retries>2){
        w.retries=2;note='恢复重试计数已限制到上限';
      }else if(error.message==='时间片段标识无效或重复'&&!r.pauseReason&&!w&&r.tasks.every(t=>t?.source==='offline'&&!t.clockCursor&&!t.logicalTickRemaining)){
        r.tasks.forEach((t,i)=>{t.id='segment-'+(i+1);});note='重新编号未启动的离线任务';
      }else throw error;
      const output=JSON.stringify(file),loaded=prepare(JSON.parse(output));
      checkedText(envelope(loaded.state,false,{offlineRecoveryOverride:loaded.offlineRecovery}));
      return {text:output,keys:[],rock:0,note};
    }
    if(error.code==='closed-form-batch'&&error.imprintRollback){
      const {key,before,after,count}=error.imprintRollback;
      if(file.game!=='WIS-无限战力系统'||file.version!==file.schemaVersion||![76,77].includes(file.version)||
         file.numericModelVersion!==2||file.numericTailPolicyVersion!==3||file.numericEconomyPolicyVersion!==1||
         file.settlementRule!==4||file.imprintPriceVersion!==undefined||file.pricingRuleVersion!==undefined||
         file.paymentReceiptVersion!==undefined||file.pendingTrainingCombo||meta?.challenges?.activeChallenge||
         meta?.challenges?.returnPoint||meta?.infinity?.ringChallengeActive||meta?.infinity?.daluoPath||
         meta?.treasures?.[key]!==before)throw error;
      // One decrement only. Revalidate the full copy and its current-format
      // export; a second invalid batch or unrelated failure blocks repair.
      meta.treasures[key]=after;
      const output=JSON.stringify(file),loaded=prepare(JSON.parse(output));
      if(String(loaded.state.meta.treasures[key])!==after)throw error;
      checkedText(envelope(loaded.state,false,{offlineRecoveryOverride:loaded.offlineRecovery}));
      const name=WIS.Meta.Treasures.definitions[key].name;
      return {text:output,keys:[],rock:0,
        note:name+'旧版相邻批次同价，最后一批付款无法核实。仅回退 1 批共 '+count+' 枚，库存从 '+before+' 调整为 '+after+'。'};
    }
    const rockFailure=error.message==='打岩等级超过已购强化的历史上限';
    if(!rockFailure&&error.message!=='Ambiguous legacy paid batches')throw error;
    if(file.game!=='WIS-无限战力系统'||file.version!==file.schemaVersion||
       ![76,77,80,81,82].includes(file.version)||file.numericModelVersion!==2||
       meta?.closedBatchModel!==2||meta.challenges?.activeChallenge||meta.challenges?.returnPoint||
       file.pendingTrainingCombo)throw error;
    const rescue=file.rescue?.validated===false&&['memory','checkpoint'].includes(file.rescue.source);
    const legacy=file.settlementRule===4&&file.paymentReceiptVersion===undefined&&file.pricingRuleVersion===undefined;
    if(!rescue&&!legacy)throw error;
    const scale=data.powerSystem?.systems?.scale,actions=scale?.actions;
    let rock=0;
    if(rockFailure){
      const level=actions?.rockLevel;
      if(actions?.rockLevelAtReset!=null&&actions.rockLevelAtReset!==0||
         !Number.isSafeInteger(level)||!['C7-1','C7-2'].some(k=>meta.infinity?.upgrades?.[k]===true)||
         meta.achievements?.martialHighEra!==true||meta.achievements?.trueScale2!==true||
         !['rockStrike','mountainCollapse','earthSplit','destroyCountry'].every(k=>scale.upgrades?.[k+'Purchased']===true)||
         level<=WIS.Core.Config.rockBaseLevelCap+130||level>WIS.Core.Config.rockBaseLevelCap+185)throw error;
      actions.rockLevelAtReset=rock=level;
    }
    const keys=[];
    for(const key of WIS.Meta.Treasures.keys){
      const receipt=WIS.Core.ClosedBatchMigration.rescueReceipt(meta,key,meta.treasureBatch?.[key]);
      if(receipt){keys.push(key);meta.treasureBatch[key]=receipt;}
    }
    if(!keys.length&&!rock)throw error;
    if(keys.length&&file.version<80)file.version=file.schemaVersion=80;
    delete file.rescue;
    const output=JSON.stringify(file),loaded=prepare(JSON.parse(output));
    checkedText(envelope(loaded.state,false,{offlineRecoveryOverride:loaded.offlineRecovery,
      pendingTrainingCombo:loaded.pendingTrainingCombo,trainingComboPrefix:loaded.trainingComboPrefix}));
    return {text:output,keys,rock};
  }
  WIS.Core.Save = Object.freeze({ repairCopy,rescueBackup,memoryText,diagnosticCode,towerBindings,verifyBindings,checkedText, verifiedBackups, historyStatus:()=>({...historyStatus}), clearVerifiedBackups, status:()=>({...saveStatus}), subscribeStatus, markPending, confirmExternal, noteFailure, diagnose, diagnostics:()=>diagnostics.map(d=>({...d})), prepare, prepareWork, readWork, validateRecovery, migrateRecovery, backup, backupKey, storageSnapshot, finishStorageTransaction, restoreStorage, persistLive, sessionPolicy, confirmSessionLoad, stageProtectedImport, getLoadError: () => loadError, acceptLoaded, read, readRaw, write, writePrepared, remove, envelope, unwrap, bindOfflineRecovery });
}(window.WIS));
