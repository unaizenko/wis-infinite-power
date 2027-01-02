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
  function needsPaidReader(domain,pages=needsNaturalPages(domain)) {
    if (pages) return true;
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
  function mysticFile(domain){
    return !!(domain?.cultivation?.systems?.mystic||domain?.core?.preferences?.cultivationAutomationTarget==='mystic'||
      domain?.meta?.highMultiverse?.owner==='mystic'||domain?.meta?.infinity?.daluoVictories?.includes?.('mystic'));
  }
  function adventurerFile(domain){
    return !!(domain?.cultivation?.systems?.adventurer||domain?.core?.preferences?.cultivationAutomationTarget==='adventurer');
  }
  function scienceFile(domain){
    return !!(domain?.cultivation?.systems?.science||domain?.core?.preferences?.cultivationAutomationTarget==='science');
  }
  // A reset can clear the current tier while keeping a compact record,
  // replay, lifetime statistic or a sealed challenge return point.
  function wideFile(domain){
    const x=domain?.cultivation?.systems?.science;
    const text=domain?.meta?.challenges?.returnPoint?.text;
    if(typeof text==='string'&&/"schemaVersion"\s*:\s*88\s*[,}]/.test(text.slice(0,200)))return true;
    const wide=WIS.Cultivation?.ScienceTier?.wide;
    if(!x||!wide)return false;
    for(const r of [x,x.archive,x.replay]){
      if(!r)continue;
      if(typeof r.tierGrowth?.ticks==='string')return true;
      for(const v of [r,r.old,r.stats?.total,r.stats?.current,r.rebuild,r.reality,r.trial,r.funds,r.accBatch,r.tierGrowth]){
        if(v&&Object.values(v).some(wide))return true;
      }
      for(const owner of [r,r.reality,r.trial]){
        if(owner?.incomePool&&Object.values(owner.incomePool).some(v=>wide(v)||typeof v==='string'&&v[0]==='!'))return true;
      }
      if(r.prefs?.stages?.some?.(p=>wide(p?.limit)))return true;
    }
    return false;
  }
  function scienceTierFile(domain){
    const x=domain?.cultivation?.systems?.science;
    const text=domain?.meta?.challenges?.returnPoint?.text;
    if(typeof text==='string'&&/"schemaVersion"\s*:\s*87\s*[,}]/.test(text.slice(0,200)))return true;
    if(!x)return false;
    const compact=WIS.Cultivation?.ScienceTier?.compact;
    for(const r of [x,x.archive,x.replay]){
      if(!r)continue;
      if(r.tier!==undefined||r.deviceReserve!==undefined)return true;
      if(!compact)continue;
      for(const v of [r,r.old,r.stats?.total,r.stats?.current,r.rebuild,r.reality,r.trial,r.funds,r.accBatch]){
        if(v&&Object.values(v).some(compact))return true;
      }
      if(r.prefs?.stages?.some?.(p=>compact(p?.limit)))return true;
    }
    return false;
  }
  // Build 0.6.1.0 rejects this combination even if both records are valid.
  const nestedHeart=domain=>domain?.meta?.infinity?.daluoPath==='adventurer'&&!!domain?.cultivation?.systems?.adventurer?.heartRun;
  // 0.6.1.1 rejects a nested attempt and suppresses an earned Unity bonus.
  function nestedMystic(domain){
    const x=domain?.cultivation?.systems?.mystic;
    return domain?.meta?.infinity?.daluoPath==='mystic'&&!!(x?.reading||x?.trial>=0||x?.unity);
  }
  function readerFormat(domain, recovery) {
    if(nestedMystic(domain))return 24;
    if(nestedHeart(domain))return 23;
    if(domain?.meta?.infinity?.outerRecords!==undefined)return 22;
    if(wideFile(domain))return 21;
    if(scienceTierFile(domain))return 20;
    if(WIS.Core.IncomePool?.has(domain))return 18;
    if(mysticFile(domain))return 17;
    if(adventurerFile(domain))return 14;
    if(scienceFile(domain))return 13;
    if (needsChallengeHistory(domain)) return 11;
    const pages=needsNaturalPages(domain);
    if (pages) return 9;
    if (needsPaidReader(domain,pages)) return 8;
    return basicReaderFormat(domain,recovery);
  }
  function basicReaderFormat(domain,recovery){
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
  // Compute the file features once. The original version fences still
  // protect nested challenge records, paid receipts and ordered time.
  function fileFeatures(domain,recovery){
    const mystic=mysticFile(domain),adv=adventurerFile(domain),sci=scienceFile(domain);
    const pooled=!!WIS.Core.IncomePool?.has(domain),historyFile=needsChallengeHistory(domain);
    const pages=needsNaturalPages(domain),paid=needsPaidReader(domain,pages);
    const needsNew=pooled||mystic||adv||sci||historyFile||paid||basicReaderFormat(domain,recovery)>2;
    return {mystic,adv,sci,pooled,historyFile,pages,paid,needsNew};
  }
  const sparseEncoding=value=>value==='sparse-v1'||value==='sparse-v2';
  WIS.Core.SaveCompatibility = Object.freeze({
    sparseEncoding,fileFeatures,
    readerFormat, nestedHeart, nestedMystic, wideFile, scienceTierFile, mysticFile, adventurerFile, scienceFile, needsPaidReader, needsNaturalPages, needsChallengeHistory,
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
    flushHistory();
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
  // A migrated rollback file may contain hundreds of thousands of digits but
  // only a handful of non-ASCII characters. Keep large periodic JSON narrow
  // across postMessage and Web Storage. Work on the serializer's output only.
  function periodicJson(text){
    if(text.length<200000||text.length>1048576||
       typeof TextEncoder!=='function'||typeof TextDecoder!=='function')return text;
    const wide=/[^\x00-\x7f]/g;
    let start=0,match;
    const chunks=[];
    // Bound both the number of edits and growth (5 extra bytes per escape).
    const limit=Math.min(1024,Math.floor(text.length/500));
    while((match=wide.exec(text))){
      if(chunks.length>=2*limit)return text;
      // Preserve UTF-16 code units, including each half of a surrogate pair.
      chunks.push(text.slice(start,match.index),'\\u'+match[0].charCodeAt(0).toString(16).padStart(4,'0'));
      start=wide.lastIndex;
    }
    if(!start)return text;
    chunks.push(text.slice(start));
    const escaped=chunks.join('');
    // A concatenation of slices can still have a wide backing string.
    // A codec failure must never prevent the ordinary save or change its value.
    try{
      const narrow=new TextDecoder().decode(new TextEncoder().encode(escaped));
      if(narrow===escaped)return narrow;
    }catch(_){}
    return text;
  }
  // Run on the writer (including the session/offline Worker), before an ACK.
  // Re-enter the real reader with detached JSON, without installing its state.
  function checkedText(file,indent,writer=null,options=null){
    const json=JSON.stringify(file,null,indent);
    // Escaping non-ASCII a second time would obscure the correspondence
    // between the outer archive and the sealed return point in the compressor.
    const nested=options?.storage&&file?.data?.meta?.challenges?.returnPoint&&file.data.core?.preferences?.rollbackSourceJson;
    const text=options?.periodic===true&&indent===undefined&&!nested?periodicJson(json):json;
    validateText(text,writer);
    return options?.storage?storageText(text):text;
  }
  function validateText(text,writer=null){
    const parsed=unpackSave(JSON.parse(text)),restored=prepareInput(parsed,null,writer).state,A=WIS.Core.Amount;
    if(!A?.enabled())return;
    const boxes=s=>[s.core?.resources,s.cultivation?.systems?.immortal?.resources];
    const after=boxes(restored);
    for(const [i,box] of boxes(parsed.data||{}).entries()){
      if(!box)continue;
      for(const key of Object.keys(after[i]||{})){
        if(key==='incomePool'||key.includes('GainResidual')||!Object.prototype.hasOwnProperty.call(box,key))continue;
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
  // Legacy plain and z2 files remain readable. New large files share one lossless container.
  // Unknown history tags are non-numeric so older readers skip them safely.
  const historyLimit=16*1024*1024;
  const compressionMin=16384;
  function backupCodec(historyLimit){
    // LZ over UTF-16 code units. The same lossless stream backs local history
    // and optional downloads, including WebViews without CompressionStream.
    // A token is ~~ or ~ followed by 3 distance digits and 2 length digits.
    const digits='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    function packText(text){
      // A fixed size, single-candidate dictionary bounds work for repeated input.
      const previous=new Uint32Array(65536),parts=[],chunks=[];
      let start=0,i=0;
      const end=text.length;
      while(i<end){
        if(parts.length>=8192){chunks.push(parts.join(''));parts.length=0;}
        if(i+8<=end){
          const key=Math.imul((text.charCodeAt(i)<<24)^(text.charCodeAt(i+1)<<16)^
            (text.charCodeAt(i+2)<<8)^text.charCodeAt(i+3),0x9e3779b1)>>>16;
          const pos=previous[key]-1,d=i-pos;
          previous[key]=i+1;
          if(pos>=0&&d<=262143){
            const max=Math.min(end-i,4103);
            let n=0;
            while(n<max&&text.charCodeAt(pos+n)===text.charCodeAt(i+n))n++;
            if(n>=8){
              if(start<i)parts.push(text.slice(start,i));
              parts.push('~'+digits[d>>>12]+digits[d>>>6&63]+digits[d&63]+digits[(n-8)>>>6]+digits[(n-8)&63]);
              i+=n;start=i;continue;
            }
          }
        }
        if(text.charCodeAt(i)===126){parts.push(text.slice(start,i+1));start=i;}
        i++;
      }
      if(start<end)parts.push(text.slice(start));
      if(!chunks.length)return parts.join('');
      chunks.push(parts.join(''));
      return chunks.join('');
    }
    function unpackText(packed,length){
      if(!Number.isSafeInteger(length)||length<1||length>historyLimit||typeof packed!=='string'||
        packed.length>=length||length>packed.length*684)return null;
      const out=new Uint16Array(length);
      let size=0;
      for(let i=0;i<packed.length;){
        if(size>=length)return null;
        const code=packed.charCodeAt(i++);
        if(code!==126){out[size++]=code;continue;}
        if(packed[i]==='~'){i++;out[size++]=code;continue;}
        if(i+5>packed.length)return null;
        const a=digits.indexOf(packed[i++]),b=digits.indexOf(packed[i++]),c=digits.indexOf(packed[i++]),
          e=digits.indexOf(packed[i++]),f=digits.indexOf(packed[i++]);
        if((a|b|c|e|f)<0)return null;
        const d=(a<<12)+(b<<6)+c,end=size+(e<<6)+f+8;
        if(!d||d>size||end>length)return null;
        while(size<end){out[size]=out[size-d];size++;}
      }
      if(size!==length)return null;
      return decodeUnits(out);
    }
    function decodeUnits(out){
      // A fatal decoder never replaces an unmatched surrogate silently.
      if(typeof TextDecoder==='function'&&new Uint8Array(Uint16Array.of(1).buffer)[0]===1){
        try{return new TextDecoder('utf-16le',{fatal:true,ignoreBOM:true}).decode(out);}catch(_){}
      }
      const chunks=[];
      for(let j=0;j<out.length;j+=8192)chunks.push(String.fromCharCode(...out.subarray(j,j+8192)));
      return chunks.join('');
    }
    // Detect damaged text before use. The ordinary reader still validates all
    // economic records, clocks, versions and bindings after decompression.
    function textCheck(text){
      let n=2166136261;
      for(let i=0;i<text.length;i++)n=Math.imul(n^text.charCodeAt(i),16777619);
      return n>>>0;
    }
    const backupTitle='WIS-压缩备份';
    // Measure the file without allocating a second encoded copy. Byte
    // counts can differ from string lengths near the break-even point.
    function utf8Size(text){
      let n=0;
      for(let i=0;i<text.length;i++){
        const code=text.charCodeAt(i);
        if(code<128)n++;
        else if(code<2048)n+=2;
        else if(code>=0xd800&&code<=0xdbff&&(text.charCodeAt(i+1)&0xfc00)===0xdc00){n+=4;i++;}
        else n+=3;
      }
      return n;
    }
    // Lossless ledger-v1. Code units, signs and order are data, not floating-point
    // values. Numeric literals use 7 digits per 24-bit word plus a short BCD remainder. Repeated columns, terms
    // and full pages use backward distances, including across different purses.
    const ledgerTitle='WIS-紧凑存档',ledgerTag='ledger-v1';
    const invalid=()=>{throw Error('紧凑存档损坏或格式不受支持');};
    // A return point is itself a serialized file. Its copy of the original
    // archive has one more JSON quoting level. Match the complete quoted value
    // including both delimiters. There are no references to other files or slots.
    const quotedTag='ledger-v2',pageTag='ledger-v3';
    // Some JSON tools escape the title. The ASCII codec is also a hint;
    // still verify the parsed game, envelope and complete stream below.
    // Checked writers put the game ID first. Skip scans of large ordinary
    // ledgers (including their embedded archives) in both JSON spellings.
    const ordinary='{"game":"WIS-无限战力系统","encoding":"sparse-';
    const narrow=ordinary.replace(/[^\x00-\x7f]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
    const mayBePacked=text=>!text.startsWith(ordinary)&&!text.startsWith(narrow)&&
      (text.includes(ledgerTitle)||text.includes(backupTitle)||text.includes(ledgerTag)||
       text.includes(quotedTag)||text.includes(pageTag)||text.includes('"z2"'));
    function archiveCopy(text){
      const point=text.indexOf('"returnPoint":');
      if(point<0)return null;
      const outer='"rollbackSourceJson":"',inner='\\"rollbackSourceJson\\":\\"';
      const first=text.indexOf(outer),second=text.indexOf(inner,point);
      if(first<0||first>=point||second<0)return null;
      const from=first+outer.length-1,at=second+inner.length-2;
      let end=from,target=at,escaped=false;
      while(end<point){
        const c=text.charCodeAt(end++);
        if((c===34||c===92)&&text.charCodeAt(target++)!==92)return null;
        if(text.charCodeAt(target++)!==c)return null;
        if(c===34&&!escaped&&end>from+1)return end-from>=64?{from,end,at,target}:null;
        escaped=c===92&&!escaped;
      }
      return null;
    }
    // v3 groups consecutive base-10^72 columns. Only exact canonical runs
    // qualify. Gaps, fractions, very wide indices and other text stay in LZ.
    function pageRuns(text){
      const row=/([,~"])(-?)([1-9]\d{0,71})@(0|[1-9]\d{0,6})(?!\d)/g;
      let pending=row.exec(text);
      return function nextRun(){
        while(pending){
          const from=pending.index+1,index=+pending[4],rows=[];
          let end;
          do{
            rows.push(pending);
            end=row.lastIndex;
            pending=row.exec(text);
          }while(pending&&rows.length<255&&pending.index===end&&pending[1]===','&&+pending[4]===index-rows.length);
          if(rows.length>=8)return {from,end,index,rows};
        }
        return null;
      };
    }
    // Tag 96 is unused by the v1 writer. In v3 it starts one run. A word
    // contains up to seven digits, right aligned. Literal high bytes are
    // 0..152. Codes 153..196 repeat 1..11 groups of zeros, nines, same
    // digits or nines' complements from the preceding column in this slot.
    // Each slot packs the position of '@' (at most 24 bits) and digit count.
    function writeRun(text,run,slots,bytes,at){
      let index=run.index;
      bytes[at++]=96;bytes[at++]=run.rows.length;
      bytes[at++]=index;bytes[at++]=index>>>8;bytes[at++]=index>>>16;
      for(const m of run.rows){
        const len=m[3].length,end=m.index+1+m[2].length+len;
        const slot=index--&65535,prev=slots[slot];
        bytes[at++]=len|(m[2]?128:0);
        let last=-1;
        for(let left=len;left>0;){
          const n=(left-1)%7+1,canCopy=(prev&127)>=left;
          let word=0,other=0,base=1;
          for(let k=0;k<n;k++){
            word=word*10+text.charCodeAt(end-left+k)-48;
            if(canCopy)other=other*10+text.charCodeAt((prev>>>7)-left+k)-48;
            base*=10;
          }
          const code=word===0?153:word===base-1?164:canCopy&&word===other?175:canCopy&&word+other===base-1?186:-1;
          if(code<0){bytes[at++]=word>>>16;bytes[at++]=word>>>8;bytes[at++]=word;}
          else if(code===last)bytes[at-1]++;
          else bytes[at++]=code;
          last=code;left-=n;
        }
        slots[slot]=(end<<7)|len;
      }
      return at;
    }
    function packLedger(text,binary=false,copy=null,pages=null){
      const size=text.length,bytes=new Uint8Array(size);
      const recent=new Uint32Array(binary&&size<65536?16384:65536);
      let cursor=binary?8:0,start=0,i=0,last=0,far=0;
      // Literal runs are either narrow bytes, individual UTF-16 units or
      // decimal pairs. The last nibble of an odd run is always zero.
      function literals(stop){
        let p=start;
        while(p<stop&&cursor<size){
          const c=text.charCodeAt(p);
          if(c>=48&&c<=57){
            let end=p+1;
            while(end<stop&&end-p<35&&text.charCodeAt(end)>=48&&text.charCodeAt(end)<=57)end++;
            if(end-p>=5){
              bytes[cursor++]=96+end-p-4;
              while(p+7<=end){
                let word=0;
                for(let k=0;k<7;k++)word=word*10+(text.charCodeAt(p++)-48);
                bytes[cursor++]=word;bytes[cursor++]=word>>>8;bytes[cursor++]=word>>>16;
              }
              while(p<end){
                const top=text.charCodeAt(p++)-48;
                bytes[cursor++]=(top<<4)|(p<end?text.charCodeAt(p++)-48:0);
              }
              continue;
            }
          }
          const wide=c>255,at=cursor++,from=p;
          do{
            const val=text.charCodeAt(p++);
            bytes[cursor++]=val;
            if(wide)bytes[cursor++]=val>>>8;
            if(p>=stop||p-from>=(wide?32:64))break;
            const next=text.charCodeAt(p);
            if(wide!==(next>255))break;
            if(next>=48&&next<=57&&p+4<stop&&text.charCodeAt(p+4)>=48&&text.charCodeAt(p+4)<=57)break;
          }while(true);
          bytes[at]=(wide?64:0)+p-from-1;
        }
      }
      // End the first LZ range before the quoted copy. The ordinary path
      // has a single range and needs no per-character archive branches.
      const nextRun=pages?pageRuns(text):null;
      let run=nextRun?.(),stop=run?run.from:copy?copy.at:size;
      const slots=run?new Uint32Array(65536):null;
      if(run)pages.used=true;
      for(;;){
        while(i+5<=stop){
          const key=Math.imul((text.charCodeAt(i)<<24)^(text.charCodeAt(i+1)<<16)^
            (text.charCodeAt(i+2)<<8)^text.charCodeAt(i+3),0x9e3779b1)>>>16;
          let index=key;
          if(i+10<size&&text.charCodeAt(i)>=48&&text.charCodeAt(i)<=57&&text.charCodeAt(i+9)>=48&&text.charCodeAt(i+9)<=57){
            index^=Math.imul((text.charCodeAt(i+4)<<24)^(text.charCodeAt(i+6)<<16)^(text.charCodeAt(i+7)<<8)^text.charCodeAt(i+9),0x85ebca6b)>>>16;
          }
          index&=recent.length-1;
          const pos=recent[index]-1;
          recent[index]=i+1;
          let n=0;
          if(pos>=0)while(i+n<stop&&text.charCodeAt(pos+n)===text.charCodeAt(i+n))n++;
          if(n<5){i++;continue;}
          if(n>=6&&i+n+6<stop&&text.charCodeAt(i+n)>=48&&text.charCodeAt(i+n)<=57&&
             text.charCodeAt(i+n+5)>=48&&text.charCodeAt(i+n+5)<=57){
            let cut=n;
            while(cut>5&&text.charCodeAt(i+cut-1)>=48&&text.charCodeAt(i+cut-1)<=57)cut--;
            if(cut>5)n=cut;
          }
          literals(i);
          if(cursor>=size)return null;
          const distance=i-pos,delta=distance-far;
          const width=distance===last?0:distance<=128||far&&delta>=-64&&delta<64?1:distance<=65536?2:3;
          // Consecutive purses often repeat exponent columns at slightly shifted offsets.
          if(distance>65536)far=distance;
          bytes[cursor++]=128+(width<<5)+Math.min(31,n-5);
          if(width===1&&distance>128)bytes[cursor++]=192+delta;
          else for(let k=0;k<width;k++)bytes[cursor++]=(distance-1)>>>(8*k);
          if(n>=36){
            let extra=n-36;
            while(extra>=128){bytes[cursor++]=128|(extra&127);extra>>>=7;}
            bytes[cursor++]=extra;
          }
          last=distance;
          i+=n;start=i;
        }
        literals(stop);
        if(cursor>=size)return null;
        if(stop===size)break;
        if(run){
          cursor=writeRun(text,run,slots,bytes,cursor);
          if(cursor>=size)return null;
          i=start=run.end;
          run=nextRun();stop=run?run.from:size;
          continue;
        }
        if(cursor+7>=size)return null;
        // Tag 96 is outside the writer's 5..35 digit codes. Only v2
        // admits this one operation. Offsets fit the 16 Mi-unit limit.
        bytes[cursor++]=96;
        for(const offset of [copy.from,copy.end]){
          bytes[cursor++]=offset;bytes[cursor++]=offset>>>8;bytes[cursor++]=offset>>>16;
        }
        i=start=copy.target;
        stop=size;
      }
      if(binary){
        const head=new DataView(bytes.buffer);
        // The high bit is outside the accepted legacy row length range.
        head.setUint32(0,copy?size+0x80000000:size,true);
        head.setUint32(4,textCheck(text),true);
        return bytes.slice(0,cursor);
      }
      // Use the native base64url encoder where present. The fallback writes
      // ASCII directly to avoid a chain of one-character strings per file.
      if(typeof bytes.toBase64==='function'){
        try{return bytes.subarray(0,cursor).toBase64({alphabet:'base64url',omitPadding:true});}catch(_){}
      }
      const out=new Uint8Array(Math.ceil(cursor*4/3));
      let j=0,k=0;
      for(;j+2<cursor;j+=3){
        const word=(bytes[j]<<16)|(bytes[j+1]<<8)|bytes[j+2];
        out[k++]=codes[word>>>18];out[k++]=codes[(word>>>12)&63];
        out[k++]=codes[(word>>>6)&63];out[k++]=codes[word&63];
      }
      if(j<cursor){
        const word=(bytes[j]<<8)|(j+1<cursor?bytes[j+1]:0);
        out[k++]=codes[word>>>10];out[k++]=codes[(word>>>4)&63];
        if(j+1<cursor)out[k++]=codes[(word&15)<<2];
      }
      if(typeof TextDecoder==='function'){
        try{return new TextDecoder().decode(out);}catch(_){}
      }
      const parts=[];
      for(let i=0;i<out.length;i+=8192)parts.push(String.fromCharCode(...out.subarray(i,i+8192)));
      return parts.join('');
    }
    const codes=Uint8Array.from(digits,c=>c.charCodeAt(0));
    const alphabet=new Int16Array(128).fill(-1);
    for(let k=0;k<digits.length;k++)alphabet[digits.charCodeAt(k)]=k;
    // Web Storage charges UTF-16 units. A five-symbol (30 bit) base64url
    // group fits two non-surrogate units. Exports retain the smaller UTF-8
    // spelling. Each local copy has its own padding and full payload.
    function narrowPage(payload,size){
      const pad=payload.charCodeAt(1)-48,n=(payload.length-2)/2*5-pad;
      if(payload.length<4||payload.length%2||pad<0||pad>4||n<1||n>size*2)invalid();
      const out=new Uint8Array(n);
      let at=0;
      for(let i=2;i<payload.length;i+=2){
        const a=payload.charCodeAt(i)-0x3800,b=payload.charCodeAt(i+1)-0x3800;
        if((a|b)>>>15)invalid();
        const w=(a<<15)|b;
        for(let shift=24;shift>=0;shift-=6){
          const v=(w>>>shift)&63;
          if(at<n)out[at++]=codes[v];else if(v)invalid();
        }
      }
      if(typeof TextDecoder==='function'){
        try{return new TextDecoder().decode(out);}catch(_){}
      }
      const chunks=[];
      for(let i=0;i<n;i+=8192)chunks.push(String.fromCharCode(...out.subarray(i,i+8192)));
      return chunks.join('');
    }
    function localPage(text){
      if(!text.startsWith('{"game":"'+ledgerTitle+'","codec":"'+pageTag+'",'))return text;
      const file=JSON.parse(text),p=file.payload;
      if(p[0]==='~')return text;
      const cells=new Uint16Array(Math.ceil(p.length/5)*2);
      let at=0;
      for(let i=0;i<p.length;i+=5){
        let w=0;
        for(let j=i;j<i+5;j++)w=(w<<6)|(j<p.length?alphabet[p.charCodeAt(j)]:0);
        cells[at++]=0x3800+(w>>>15);
        cells[at++]=0x3800+(w&32767);
      }
      file.payload='~'+((5-p.length%5)%5)+decodeUnits(cells);
      if(narrowPage(file.payload,file.length)!==p)invalid();
      return JSON.stringify(file);
    }
    function unpackLedger(file,binary=false){
      const {length:size,check}=file;
      let {payload}=file;
      const quoted=file.codec===quotedTag,paged=!binary&&file.codec===pageTag;
      let copied=false,slots=null;
      if(file.game!==ledgerTitle||(!quoted&&!paged&&file.codec!==ledgerTag)||Object.keys(file).length!==5||
         !Number.isSafeInteger(size)||size<1||size>historyLimit||
         !Number.isSafeInteger(check)||check<0||check>4294967295||
         (binary?payload.length>=size:typeof payload!=='string'||!payload.length||payload.length>size*2||payload.length%4===1&&(!paged||payload[0]!=='~')))invalid();
      if(paged&&payload[0]==='~'){
        payload=narrowPage(payload,size);
        if(payload.length%4===1)invalid();
      }
      const data=new Uint16Array(size);
      let offset=binary?8:0,bits=0,acc=0,cursor=0,last=0,far=0;
      function take(){
        if(binary){if(offset>=payload.length)invalid();return payload[offset++];}
        while(bits<8){
          if(offset>=payload.length)invalid();
          const c=payload.charCodeAt(offset++);
          if(c>127||alphabet[c]<0)invalid();
          acc=(acc<<6)|alphabet[c];bits+=6;
        }
        bits-=8;return (acc>>>bits)&255;
      }
      function readRun(){
        const count=take();
        let index=take()|(take()<<8)|(take()<<16);
        if(count<8||index<count-1||index>9999999)invalid();
        if(!slots)slots=new Uint32Array(65536);
        for(let i=0;i<count;i++,index--){
          const header=take(),len=header&127,label=String(index);
          const slot=index&65535,prev=slots[slot];
          if(!len||len>72||cursor+(i?1:0)+(header>>>7)+len+1+label.length>size)invalid();
          if(i)data[cursor++]=44;
          if(header&128)data[cursor++]=45;
          const start=cursor;
          for(let left=len;left>0;){
            const tag=take(),width=(left-1)%7+1;
            if(tag<153){
              let word=(tag<<16)|(take()<<8)|take();
              for(let k=width-1;k>=0;k--){data[cursor+k]=48+word%10;word=(word/10)|0;}
              if(word)invalid();
              cursor+=width;left-=width;
            }else{
              const n=width+7*((tag-153)%11);
              if(tag>=197||n>left||tag>=175&&(prev&127)<left)invalid();
              if(tag<175)data.fill(tag<164?48:57,cursor,cursor+n);
              else{
                const pos=(prev>>>7)-left;
                for(let k=0;k<n;k++)data[cursor+k]=tag<186?data[pos+k]:105-data[pos+k];
              }
              cursor+=n;left-=n;
            }
          }
          if(data[start]===48)invalid();
          slots[slot]=(cursor<<7)|len;
          data[cursor++]=64;
          for(let k=0;k<label.length;k++)data[cursor++]=label.charCodeAt(k);
        }
      }
      while(cursor<size){
        const tag=take();
        if(tag>=128){
          const width=(tag>>>5)&3;
          let d=width?1:last,n=(tag&31)+5;
          for(let k=0;k<width;k++)d+=take()<<(8*k);
          if(width===1&&d>128){if(!far)invalid();d=far+d-193;}
          if(d>65536)far=d;
          if(n===36){
            for(let shift=0;;shift+=7){
              if(shift>21)invalid();
              const b=take();n+=(b&127)<<shift;
              if(b<128){if(shift&&b===0)invalid();break;}
            }
          }
          if(d<1||d>cursor||n>size-cursor)invalid();
          last=d;
          const end=cursor+n;
          while(cursor<end){data[cursor]=data[cursor-d];cursor++;}
        }else if(tag===96&&paged){
          readRun();
        }else if(tag===96&&quoted){
          if(copied)invalid();
          const from=take()|(take()<<8)|(take()<<16),end=take()|(take()<<8)|(take()<<16);
          if(end>cursor||end-from<64||data[from]!==34||data[end-1]!==34||end-from>size-cursor)invalid();
          for(let j=from;j<end;j++){
            const c=data[j];
            if(c===34||c===92){
              if(cursor>=size)invalid();
              data[cursor++]=92;
            }
            if(cursor>=size)invalid();
            data[cursor++]=c;
          }
          copied=true;
        }else if(tag>=96){
          const end=cursor+tag-96+4;
          if(end>size)invalid();
          while(cursor+7<=end){
            let word=take()|(take()<<8)|(take()<<16);
            if(word>=10000000)invalid();
            for(let k=6;k>=0;k--){data[cursor+k]=48+word%10;word=(word/10)|0;}
            cursor+=7;
          }
          while(cursor<end){
            const b=take(),a=b>>>4,v=b&15;
            if(a>9||v>9)invalid();
            data[cursor++]=48+a;
            if(cursor<end)data[cursor++]=48+v;
            else if(v)invalid();
          }
        }else{
          const wide=tag>=64,end=cursor+(wide?tag-64:tag)+1;
          if(end>size)invalid();
          if(wide)while(cursor<end)data[cursor++]=take()|(take()<<8);
          else while(cursor<end)data[cursor++]=take();
        }
      }
      if(copied!==quoted||!!slots!==paged||offset!==payload.length||(acc&((1<<bits)-1)))invalid();
      const text=decodeUnits(data);
      if(textCheck(text)!==check||!/^\s*\{/.test(text))invalid();
      return text;
    }
    // Internal IndexedDB records use the same stream without base64. The
    // first eight bytes bind the decoded length and complete UTF-16 text.
    // This codec never parses a save or substitutes for the store's digest.
    function decodeRow(payload,maxLength=historyLimit){
      if(!(payload instanceof Uint8Array)||payload.length<9)invalid();
      const header=new DataView(payload.buffer,payload.byteOffset,8);
      const flags=header.getUint32(0,true),length=flags&0x7fffffff,check=header.getUint32(4,true);
      if(length>maxLength)invalid();
      return unpackLedger({game:ledgerTitle,codec:flags===length?ledgerTag:quotedTag,length,check,payload},true);
    }
    function encodeRow(text,redo=false){
      if(typeof text!=='string'||text.length<(redo?3584:4096)||text.length>historyLimit||text[0]!=='{')return null;
      const data=packLedger(text,true,archiveCopy(text));
      if(!data||data.byteLength+64>=text.length)return null;
      if(decodeRow(data,text.length)!==text)invalid();
      return data;
    }
    const preferCompact=text=>typeof text==='string'&&text.length>=16384&&text.length<=historyLimit;
    // The title is the only non-ASCII field in a newly packed file. The
    // original contains at least one UTF-8 byte per UTF-16 code unit.
    const extraTitleBytes=utf8Size(ledgerTitle)-ledgerTitle.length;
    function storageText(text){
      if(!preferCompact(text)&&!(typeof text==='string'&&text.length<16384&&text.startsWith('{"game":"'+ledgerTitle+'","codec":"'+pageTag+'",')))return text;
      // Rotation, native saves and manual exports may receive an already
      // checked packet. Never create a second layer around either format.
      if(mayBePacked(text)){
        const file=JSON.parse(text);
        if(file?.game===ledgerTitle&&file.codec===pageTag&&file.payload?.[0]==='~'){
          if(!Number.isSafeInteger(file.length)||file.length<1||file.length>historyLimit)invalid();
          file.payload=narrowPage(file.payload,file.length);
          return JSON.stringify(file);
        }
        if(file?.game===ledgerTitle||file?.game===backupTitle)return text;
      }
      const copy=archiveCopy(text);
      const pages=!copy&&text.length>=262144&&text.includes('"scienceLedgerVersion":1')&&text.includes('"pages":[')?{}:null;
      const payload=packLedger(text,false,copy,pages);
      if(!payload)return text;
      const file={game:ledgerTitle,codec:copy?quotedTag:pages?.used?pageTag:ledgerTag,length:text.length,check:textCheck(text),payload};
      const wire=JSON.stringify(file);
      const wireBytes=wire.length+extraTitleBytes;
      if(wire.length>=text.length||wireBytes>=text.length&&wireBytes>=utf8Size(text))return text;
      if(unpackLedger(file)!==text)throw Error('紧凑存档回读不一致');
      return wire;
    }
    function unpackSave(file){
      if(file?.game!==ledgerTitle)return file;
      const nested=JSON.parse(unpackLedger(file));
      if(nested?.game!=='WIS-无限战力系统'||(nested.encoding!=='sparse-v1'&&nested.encoding!=='sparse-v2')||!nested.data)invalid();
      return nested;
    }
    function compactBackup(text){
      if(typeof text!=='string'||!text.length||text.length>historyLimit)throw Error('请使用普通存档');
      const payload=packText(text);
      if(payload.length>=text.length)return null;
      const file=JSON.stringify({game:backupTitle,codec:'z2',length:text.length,check:textCheck(text),payload});
      if(file.length>=text.length||utf8Size(file)>=utf8Size(text))return null;
      if(expandBackup(file)!==text)throw Error('压缩备份回读不一致');
      return file;
    }
    function expandBackup(text){
      if(typeof text!=='string'||!mayBePacked(text))return text;
      const file=JSON.parse(text);
      if(file?.game===ledgerTitle)return unpackLedger(file);
      if(file?.game!==backupTitle)return text;
      const raw=file.codec==='z2'&&Object.keys(file).length===5&&
        unpackText(file.payload,file.length);
      if(!raw||textCheck(raw)!==file.check||!/^\s*\{/.test(raw))throw Error('压缩备份损坏或格式不受支持');
      return raw;
    }
    const rowCodec=Object.freeze({encode:encodeRow,decode:decodeRow,
      get program(){return '('+backupCodec.toString()+')('+historyLimit+').rowCodec';}});
    return {packText,unpackText,textCheck,compactBackup,expandBackup,mayBePacked,ledgerTag,quotedTag,pageTag,ledgerTitle,preferCompact,storageText,localPage,unpackSave,rowCodec};
  }
  const {packText,unpackText,textCheck,compactBackup,expandBackup,mayBePacked,ledgerTag,quotedTag,pageTag,ledgerTitle,preferCompact,storageText,localPage,unpackSave,rowCodec}=backupCodec(historyLimit);

  // An opt-in transfer of the current progress only. The input is the
  // ordinary, already checked manual export. Never edit the live domain,
  // recovery tasks, a challenge return point or any automatic backup.
  function progressText(text){
    if(typeof text!=='string'||!text.includes('"rollbackSourceJson":"'))return null;
    const save=JSON.parse(text),prefs=save?.data?.core?.preferences;
    if(save?.game!=='WIS-无限战力系统'||!WIS.Core.SaveCompatibility.sparseEncoding(save.encoding)||save.rescue||
       !Number.isSafeInteger(save.schemaVersion)||typeof prefs?.rollbackSourceJson!=='string')return null;
    let archive;
    try{archive=JSON.parse(prefs.rollbackSourceJson);}catch{return null;}
    if(archive?.game!==save.game||!WIS.Core.SaveCompatibility.sparseEncoding(archive.encoding)||!archive.data?.core||
       !Number.isSafeInteger(archive.version)||archive.version<1||
       archive.schemaVersion!==archive.version||archive.version>save.schemaVersion)return null;
    delete prefs.rollbackSourceJson;
    return JSON.stringify(save);
  }

  // Only the fixed codec is sent as code. Save text travels as data and
  // never enters a worker with access to the session or its storage keys.
  function backupWork(kind,text){
    const storage=kind==='store',packing=kind==='compact'||storage;
    if(!packing&&kind!=='expand')throw Error('无效备份操作');
    let cancel;
    const result=new Promise((resolve,reject)=>{
      const local=()=>storage?storageText(text):packing?compactBackup(text):expandBackup(text);
      const client=WIS.Simulation?.WorkerClient;
      const large=typeof text==='string'&&(packing?text.length>=131072:mayBePacked(text));
      if(!packing&&!large){resolve(text);return;}
      if(!large||!client?.spawnBlob){resolve(local());return;}
      let worker,timer,stopped=false;
      function finish(value,error){
        if(stopped)return;
        stopped=true;clearTimeout(timer);
        if(worker){
          worker.onmessage=worker.onmessageerror=worker.onerror=null;
          worker.terminate();worker=null;
        }
        cancel=null;
        if(error)reject(error);else resolve(value);
      }
      function fallback(){
        if(stopped)return;
        try{finish(local());}catch(error){finish(null,error);}
      }
      cancel=()=>finish(null);
      try{
        const source=new Blob(['"use strict";const codec=(',backupCodec.toString(),')(',String(historyLimit),');',
          'self.onmessage=({data})=>{try{self.postMessage({text:codec.',storage?'storageText':packing?'compactBackup':'expandBackup',
          '(data)})}catch(e){self.postMessage({error:e.message||"压缩备份处理失败"})}};'],{type:'text/javascript'});
        worker=client.spawnBlob(source,{name:'wis-backup-codec'});
        worker.onmessage=({data})=>{
          if(data?.error){finish(null,Error(data.error));return;}
          if(typeof data?.text==='string'||(packing&&data?.text===null))finish(data.text);
          else fallback();
        };
        worker.onerror=e=>{e.preventDefault?.();fallback();};
        worker.onmessageerror=fallback;
        timer=setTimeout(()=>finish(null,Error('备份处理超时，请重试')),30000);
        worker.postMessage(text);
      }catch{fallback();}
    });
    return {result,cancel:()=>cancel?.()};
  }
  // A migrated save can carry the same large rollback file for every
  // rotation. Cache one exact, quote-delimited fragment in both directions.
  // The marker is only a hint. Quotes cannot split a zero run or a ~ escape.
  const archiveMarker='"rollbackSourceJson":"';
  let historyFragment=null;
  function packRuns(text){
    return text.replace(/~|0{8,}/g,s=>s==='~'?'~~':'~'+s.length+':');
  }
  function splitHistory(text){
    const start=text.length>=65536&&text.length<=1048576?text.indexOf(archiveMarker):-1;
    const end=start<0?-1:text.indexOf('","',start+archiveMarker.length);
    if(end-start<65536){
      if(historyFragment){historyFragment=null;rotationRecords.clear();}
      return null;
    }
    const raw=text.slice(start,end+1);
    if(historyFragment?.raw!==raw){
      const runs=packRuns(raw);
      const lz=runs.length>raw.length/4?packText(raw):null;
      const useLz=lz!==null&&lz.length+32<Math.min(raw.length*.92,runs.length);
      const packed=useLz?lz:runs;
      rotationRecords.clear();
      // Keep only one encoding of a shared archive. A z1 reader may
      // substitute a fragment only if it was encoded as zero runs.
      historyFragment={raw,packed,useLz,runsSize:runs.length,first:useLz?-1:packed.indexOf('~')};
    }
    return {head:text.slice(0,start),part:historyFragment,tail:text.slice(end+1)};
  }
  const compactPrefix='{"game":"'+ledgerTitle+'","codec":"'+ledgerTag+'",';
  const quotedPrefix='{"game":"'+ledgerTitle+'","codec":"'+quotedTag+'",';
  const pagePrefix='{"game":"'+ledgerTitle+'","codec":"'+pageTag+'",';
  const isCompact=text=>text.startsWith(compactPrefix)||text.startsWith(quotedPrefix)||text.startsWith(pagePrefix);
  // Routing hints only. Validation always checks the actual stream and source.
  function sourceLength(text){
    if(!isCompact(text))return text.length;
    const match=/^"length":(\d+),/.exec(text.slice(compactPrefix.length,compactPrefix.length+32));
    return match&&Number(match[1])<=historyLimit?Number(match[1]):text.length;
  }
  function historyRecord(seq,text){
    if(isCompact(text))return seq+'L1/'+textCheck(text)+'\n'+text;
    const split=splitHistory(text);
    let runs=null,runsSize=Infinity;
    if(text.length>=65536&&text.length<=historyLimit&&text.includes('00000000')){
      if(split){
        const head=packRuns(split.head),tail=packRuns(split.tail);
        runsSize=head.length+split.part.runsSize+tail.length;
        if(!split.part.useLz)runs=head+split.part.packed+tail;
      }else{
        runs=packRuns(text);runsSize=runs.length;
      }
    }
    if(text.length>=compressionMin&&text.length<=1048576&&runsSize>text.length/4){
      // Each fragment uses backward distances relative to its own start.
      // Concatenation is a valid stream, with no cross-fragment references.
      const packed=split?.part.useLz
        ?packText(split.head)+split.part.packed+packText(split.tail):packText(text);
      if(packed.length+32<Math.min(text.length*.92,runsSize))
        return seq+'z2/'+text.length+'/'+textCheck(text)+'\n'+packed;
    }
    return runsSize<text.length*.92?seq+'z1/'+text.length+'\n'+(runs??packRuns(text)):seq+'\n'+text;
  }
  function expandHistory(packed,length){
    if(!Number.isSafeInteger(length)||length>historyLimit||length<65536||packed.length>=length)return null;
    const parts=[];let cursor=0,size=0;
    const fragment=historyFragment;
    const start=fragment?.first>=0?packed.indexOf(archiveMarker):-1;
    for(let i=packed.indexOf('~');i!==-1;i=packed.indexOf('~',cursor)){
      if(start>=cursor&&i===start+fragment.first&&packed.startsWith(fragment.packed,start)){
        size+=start-cursor+fragment.raw.length;
        if(size>length)return null;
        parts.push(packed.slice(cursor,start),fragment.raw);
        cursor=start+fragment.packed.length;
        continue;
      }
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
  // Never keep three more copies of the same packed rollback file. Own
  // only the changing edges. Compare every code unit before skipping decode.
  const rotationRecords=new Map();
  function rememberRotation(key,record){
    const part=historyFragment?.packed,start=part?record.indexOf(archiveMarker):-1;
    if(start<0||record.length-part.length>131072||!record.startsWith(part,start)||
       typeof structuredClone!=='function'){
      rotationRecords.delete(key);return;
    }
    // V8 substring views alone could pin the entire parent record.
    try{
      const [head,tail]=structuredClone([record.slice(0,start),record.slice(start+part.length)]);
      if(rotationRecords.size>=3&&!rotationRecords.has(key))rotationRecords.clear();
      rotationRecords.set(key,{head,tail});
    }catch{rotationRecords.delete(key);}
  }
  function sameRotation(key,value){
    const entry=rotationRecords.get(key),part=historyFragment?.packed;
    if(!entry||!part)return false;
    const {head,tail}=entry;
    return value.length===head.length+part.length+tail.length&&value.startsWith(head)&&
      value.endsWith(tail)&&value.startsWith(part,head.length);
  }
  // Only compare decoded content when a wrapper can explain the difference.
  // These hints live for one rotation. A checksum match never proves equality.
  function historyHint(row){
    if(row.hint)return row.hint;
    const text=row.text;
    if(isCompact(text)){
      const m=/^"length":(\d+),"check":(\d+),/.exec(text.slice(compactPrefix.length,compactPrefix.length+56));
      if(m)return row.hint={length:+m[1],check:+m[2],packed:true};
    }
    if(mayBePacked(text)){
      try{
        const file=JSON.parse(text);
        if(file?.game===ledgerTitle||file?.game==='WIS-压缩备份')
          return row.hint={length:file.length,check:file.check,packed:true};
      }catch(_){} // Keep unusual or damaged records distinct and exportable.
    }
    return row.hint={length:text.length,packed:false};
  }
  function sameHistory(a,b){
    if(a.text===null||b.text===null)return false;
    if(a.text===b.text)return true;
    const x=historyHint(a),y=historyHint(b);
    if(x.length!==y.length||!x.packed&&!y.packed)return false;
    if((x.check??textCheck(a.text))!==(y.check??textCheck(b.text)))return false;
    try{return expandBackup(a.text)===expandBackup(b.text);}
    catch(_){return false;}
  }
  function distinctHistory(rows){
    const unique=[];
    for(const row of rows)if(!unique.some(other=>sameHistory(row,other)))unique.push(row);
    return unique;
  }
  function historySlots(candidate){
    const slots=[],entries=slotKeys().map(key=>[key,localStorage.getItem(key)]);
    // Cached z1/z2 suffixes only prove inequality within an encoding.
    if(candidate&&rotationRecords.size&&(mayBePacked(candidate.text)||entries.some(([,v])=>/^\d+L1\//.test(v))))candidate=null;
    for(const [key,value] of entries){
      const end=value?.indexOf('\n');
      if(!(end>0))continue;
      const header=value.slice(0,end),tag=/^(\d+)z1\/(\d+)$/.exec(header);
      const lz=/^(\d+)z2\/(\d+)\/(\d+)$/.exec(header);
      const ledger=/^(\d+)L1\/(\d+)$/.exec(header);
      const seq=Number(ledger?ledger[1]:lz?lz[1]:tag?tag[1]:header);
      if(!Number.isSafeInteger(seq)||seq<=0)continue;
      if(ledger){
        const text=value.slice(end+1);
        if(isCompact(text)&&textCheck(text)===Number(ledger[2]))slots.push({key,seq,text,raw:value});
        continue;
      }
      if(lz){
        if(Number(lz[2])>1048576)continue;
        if(candidate&&value.slice(lz[1].length)===candidate.suffix){
          slots.push({key,seq,text:candidate.text,raw:value});
          continue;
        }
        if(candidate&&sameRotation(key,value)){
          slots.push({key,seq,text:null,raw:value});
          continue;
        }
        const text=unpackText(value.slice(end+1),Number(lz[2]));
        if(text!==null&&textCheck(text)===Number(lz[3]))slots.push({key,seq,text,raw:value});
        continue;
      }
      if(tag&&candidate&&sameRotation(key,value)){
        const same=value.slice(tag[1].length)===candidate.suffix;
        slots.push({key,seq,text:same?candidate.text:null,raw:value});
        continue;
      }
      const payload=value.slice(end+1),text=tag?expandHistory(payload,Number(tag[2])):payload;
      if(text!==null)slots.push({key,seq,text,raw:value});
    }
    return slots.sort((a,b)=>b.seq-a.seq);
  }
  function historyKeysForEviction(){
    const rows=historySlots(),unique=distinctHistory(rows);
    return [historyKey(),...rows.filter(row=>!unique.includes(row)).map(row=>row.key),...unique.reverse().map(row=>row.key)];
  }
  function legacyHistory(value){
    if(!value)return [];
    try{
      const list=JSON.parse(value);
      if(Array.isArray(list))return list.slice(0,3).filter(t=>typeof t==='string');
    }catch(error){diagnose('history-read',error);}
    return [];
  }
  // Only periodic compatibility mirrors may split the two storage writes.
  // A newer write or a backup reader drains the pending rotation first.
  // Never let an old timer repopulate cleared history or cross a page change.
  let pendingHistory=null;
  function flushHistory(){
    const job=pendingHistory;
    if(!job)return;
    pendingHistory=null;
    try{
      if(job.key===storageKey()&&job.text===acknowledgedText&&localStorage.getItem(job.key)===job.text)
        rememberVerified(job.text);
    }catch(error){
      historyStatus={...historyStatus,mode:'failed'};
      diagnose('history-write',error);
    }
  }
  function queueHistory(text){
    const job=pendingHistory={key:storageKey(),text};
    const run=()=>{if(pendingHistory===job)flushHistory();};
    try{
      if(typeof window.requestAnimationFrame==='function'&&window.document?.visibilityState==='visible'){
        // Leave a paint between the primary write and the backup. If the
        // page stops producing frames, the timer still drains the rotation.
        const fallback=setTimeout(run,180);
        window.requestAnimationFrame(()=>{
          if(pendingHistory!==job)return;
          setTimeout(run,0);clearTimeout(fallback);
        });
      }else setTimeout(run,0);
    }catch(_){run();}
  }
  function verifiedBackups(){
    flushHistory();
    try{
      const legacy=legacyHistory(localStorage.getItem(historyKey())).map(text=>({text}));
      return distinctHistory([...historySlots(),...legacy]).slice(0,3).map(row=>row.text);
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
    const candidate=!legacy&&text.length>=compressionMin&&text.length<=1024*1024
      ?{text,suffix:historyRecord(1,text).slice(1)}:null;
    const input={text},slots=distinctHistory(historySlots(candidate));
    if(legacy){
      // Write newest first. If quota interrupts the copy, the installed
      // prefix and the still-intact legacy array remain in recency order.
      const latest=distinctHistory([input,...slots,...legacyHistory(legacy).map(text=>({text}))]).slice(0,3);
      const next=latest.map(row=>row.text);
      const keys=slotKeys(),seq=(slots[0]?.seq||0)+next.length;
      const retained=new Map();
      for(const item of latest){
        const match=slots.find(row=>sameHistory(row,item));
        if(match)retained.set(item.text,match.key);
      }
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
    const same=slots.find(row=>sameHistory(row,input));
    if(same&&same===slots[0])return;
    const key=same?.key||slotKeys().find(k=>!slots.some(row=>row.key===k))||slots[slots.length-1].key;
    const seq=(slots[0]?.seq||0)+1;
    const record=candidate?seq+candidate.suffix:historyRecord(seq,text);
    localStorage.setItem(key,record);
    if(candidate&&historyFragment&&/^z[12]\//.test(candidate.suffix))rememberRotation(key,record);
    else rotationRecords.delete(key);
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
        (![1,3].includes(recovery.settlementRule)&&!WIS.Simulation.SettlementClock.supportedRule(recovery.settlementRule) || recovery.offlineSegmentSeconds !== rule.offlineSeconds))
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
          (task.logicalTickRemaining != null && (!Number.isFinite(task.logicalTickRemaining) || task.logicalTickRemaining < 0 || task.logicalTickRemaining > (recovery.settlementRule>=5?WIS.Simulation.SettlementClock.phasePeriod():0.1))))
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
    const blockRetry = validated.paused && WIS.Simulation.Offline.blockPlanRetry(validated);
    return { ...validated, settlementRule: rule.version, offlineSegmentSeconds: rule.offlineSeconds,
      ...(blockRetry ? {pauseReason:{...validated.pauseReason,legacyBatchRetryBlocked:true}} : {}),
      fastForwardUsed: false, fastForwardMetrics: null,
      tasks: validated.tasks.map(({ random, fastForward, ...task }) => ({ ...task,
        ...WIS.Simulation.SettlementClock.carryPricing(task,validated.settlementRule),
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
  function prepare(parsed) {return prepareInput(unpackSave(parsed),null);}
  function prepareInput(parsed,preparation,writer=null) {return WIS.Core.State.normalizationTask('save-input',[parsed,preparation,writer],()=>prepareInputSteps(parsed,preparation,writer));}
  function* prepareInputSteps(parsed,preparation,writer) {
    if (!isRecord(parsed) || (parsed.game !== undefined && parsed.game !== "WIS-无限战力系统"))
      throw Error("不是WIS存档");
    verifyBindings(parsed);
    const nestedMystic=WIS.Core.SaveCompatibility.nestedMystic(parsed.data??parsed);
    if(nestedMystic||parsed.schemaVersion===91||parsed.version===91||parsed.mysticTrialBaseVersion!==undefined){
      const base=parsed.mysticTrialBaseVersion;
      if(parsed.schemaVersion!==91||parsed.version!==91||!Number.isInteger(base)||base<85||base>89||
         !nestedMystic)throw Error('大罗兼修神秘学进度与存档版本不一致');
      parsed={...parsed,version:base,schemaVersion:base};
    }
    // Earlier development builds wrote this combination without a wrapper.
    // Keep reading those files through the full membership and archive checks.
    if(parsed.schemaVersion===90||parsed.version===90||parsed.heartBaseVersion!==undefined){
      const base=parsed.heartBaseVersion;
      if(parsed.schemaVersion!==90||parsed.version!==90||!Number.isInteger(base)||base<84||base>89||
         !WIS.Core.SaveCompatibility.nestedHeart(parsed.data??parsed))throw Error('大罗兼修心灵挑战与存档版本不一致');
      parsed={...parsed,version:base,schemaVersion:base};
    }
    if((parsed.data??parsed).meta?.infinity?.outerRecords!==undefined){
      const base=parsed.outerBaseVersion;
      if(parsed.schemaVersion!==89||parsed.version!==89||!Number.isInteger(base)||base<76||base>88)
        throw Error('外层挑战封存与存档版本不一致');
      parsed={...parsed,version:base,schemaVersion:base};
    }else if(parsed.schemaVersion===89||parsed.version===89||parsed.outerBaseVersion!==undefined)
      throw Error('缺少外层挑战封存记录');
    const wide=WIS.Core.SaveCompatibility.wideFile(parsed.data??parsed);
    if(wide){
      if(parsed.schemaVersion!==88||parsed.version!==88||parsed.scienceLedgerVersion!==1)
        throw Error('科幻宽指数账本版本与内容不匹配');
      parsed={...parsed,version:87,schemaVersion:87};
    }else if(parsed.version===88||parsed.schemaVersion===88||parsed.scienceLedgerVersion!==undefined)
      throw Error('科幻宽指数账本缺少对应记录');
    if(wide||WIS.Core.SaveCompatibility.scienceTierFile(parsed.data??parsed)){
      const base=parsed.scienceTierBaseVersion;
      if(parsed.schemaVersion!==87||parsed.version!==87||!Number.isInteger(base)||base<76||base>86)
        throw Error('科幻高段版本与内容不一致');
      parsed={...parsed,version:base,schemaVersion:base};
    }else if(parsed.schemaVersion===87||parsed.version===87||parsed.scienceTierBaseVersion!==undefined){
      throw Error('科幻高段存档缺少对应内容');
    }
    // Keep the existing independent content and receipt checks under the
    // optional wrapper. A reader unaware of reserves must reject the file.
    if(WIS.Core.IncomePool?.has(parsed.data??parsed)){
      const base=parsed.incomePoolBaseVersion;
      if(parsed.schemaVersion!==86||parsed.version!==86||!Number.isInteger(base)||base<76||base>85)
        throw Error('小额收益累计池与存档版本不匹配');
      parsed={...parsed,version:base,schemaVersion:base};
    }else if(parsed.schemaVersion===86||parsed.version===86||parsed.incomePoolBaseVersion!==undefined){
      throw Error('累计池存档缺少对应余额记录');
    }
    if(WIS.Core.SaveCompatibility.mysticFile(parsed.data??parsed)){
      if(parsed.schemaVersion!==85||parsed.version!==85||![76,77,78,79,80,81,82].includes(parsed.mysticBaseVersion))throw Error('神秘学存档版本不匹配');
      parsed={...parsed,version:parsed.mysticBaseVersion,schemaVersion:parsed.mysticBaseVersion};
    }else if(WIS.Core.SaveCompatibility.adventurerFile(parsed.data??parsed)){
      if(parsed.schemaVersion!==84||parsed.version!==84||![76,77,78,79,80,81,82].includes(parsed.adventurerBaseVersion))throw Error('职业者存档版本不匹配');
      parsed={...parsed,version:parsed.adventurerBaseVersion,schemaVersion:parsed.adventurerBaseVersion};
    }else if(WIS.Core.SaveCompatibility.scienceFile(parsed.data??parsed)){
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
    const paidData = WIS.Core.SaveCompatibility.needsPaidReader(parsed.data??parsed,pageFile);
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
    if(schemaVersion>=76&&!WIS.Simulation.SettlementClock.supportedRule(parsed.settlementRule))throw Error('当前存档结算规则不受支持，原存档保持不变');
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
      if(!WIS.Core.SaveCompatibility.sparseEncoding(parsed.encoding)||schemaVersion<61||!data?.core?.resources||!data.powerSystem||!data.cultivation||!data.meta)throw Error('稀疏存档格式无效');
      const fresh=()=>{const create=()=>WIS.Core.State.toSerializable(WIS.Core.State.fresh());return WIS.Core.Amount?.enabled()&&schemaVersion<75?WIS.Core.Amount.withLegacy(create):create();};
      const defaults=yield ()=>schemaVersion<74&&WIS.Meta.BigNumbers?.withLegacyRanks?WIS.Meta.BigNumbers.withLegacyRanks(fresh):fresh();
      // Schema 70 introduced martial automation. Earlier archives receive the same
      // new-system defaults as their equivalent complete-domain saves.
      if(parsed.encoding==='sparse-v2'){
        // v2 owns stable defaults even for files with an older inner schema.
        defaults.core.preferences.buttonConfirmationEnabled=false;
        defaults.core.preferences.martialAbilityAutomationEnabled=true;
        for(const key of martialAutoKeys)defaults.cultivation.systems.martial.automation[key]=true;
      }else if(WIS.Core.Config.saveVersion>=76 && fileVersion>=70)setHistoricalMartialDefaults(defaults,data,comboFile ? parsed.baseSchemaVersion : challengeFile ? 77 : fileVersion);
      // The source schema owns whether a precision context existed. Future
      // defaults must not fabricate metadata before legacy validation/migration.
      if(schemaVersion<74&&defaults.meta?.bigNumbers)delete defaults.meta.bigNumbers.rankBasis;
      if(WIS.Core.Config.saveVersion>=75&&parsed.numericModelVersion!==2){defaults.meta.closedBatchModel=1;delete defaults.meta.treasureBatch;}
      // Missing shared rows may still live under the old producer. Let state
      // normalization choose the owner per row before it supplies zero fields.
      delete defaults.meta.universeCoefficients;
      delete defaults.meta.ordinaryPrecisionVersion;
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
    WIS.Cultivation.Martial.restoreAutomation(candidate,parsed.settlementRule);
    const trainingComboPrefix=parsed.trainingComboPrefix;
    if(comboFile && (!Number.isSafeInteger(trainingComboPrefix) || trainingComboPrefix<0 || trainingComboPrefix>candidate.core.runtime.timeLedger.pendingContinuousTime.length))throw Error('无效的连击结算边界');
    return { schemaVersion: version, state: candidate, data, offlineRecovery, ...(comboFile?{pendingTrainingCombo:true,trainingComboPrefix}:{}), ...(legacyBacklogDiscarded?{legacyBacklogDiscarded}:{}) };
  }
  // Candidate migration may restart its pure outer preparation after an inner
  // proof suspends. Completed arithmetic tasks remain private to this work.
  function prepareWork(parsed,{isCurrent=()=>true}={}) {
    parsed=unpackSave(parsed);
    const text=JSON.stringify(parsed,(_key,value)=>{if(typeof value==='number'&&!Number.isFinite(value)||['function','symbol','bigint'].includes(typeof value))throw Error('存档必须为有效JSON数据');return value;});
    // One private immutable-input preparation per work. Mathematical retries
    // retain the expanded prefix; they never rebuild defaults or parse JSON.
    // Nothing is published before migration and all post-checks complete.
    const Exact=WIS.Core.RankExact,scope=Exact&&WIS.Core.Amount?.enabled()?WIS.Core.State.createLoadNormalizationScope():null,input=scope?scope.parse(text):JSON.parse(text),preparation={data:null,scope,phase:'validating',loadedAt:Date.now(),migrationContext:Exact?WIS.Core.State.createMigrationContext():null},evaluate=()=>scope?scope.run(()=>prepareInput(input,preparation)):prepareInput(input,preparation);
    if(Exact){const inner=Exact.createWork(evaluate,{isCurrent}),release=()=>{scope?.close();preparation.data=null;preparation.migrationContext?.close();preparation.migrationContext=null;};return Object.freeze({...inner,phase:()=>preparation.phase,
      advance(options){
        // Large challenge files validate two sets of exact ledgers. Re-entering
        // a suspended proof can consume a short slice before its next operation.
        // Amortize that prefix while respecting the caller's hard operation cap.
        if ((input.schemaVersion>=79&&input.schemaVersion<=91) && options?.deadline!==undefined && options.minimumOperations===undefined)
          options={...options,minimumOperations:Math.min(32,options.maximumOperations??256)};
        try{const next=inner.advance(options);if(next.done)release();return next;}catch(error){release();throw error;}
      },
      runSync(){try{return inner.runSync();}finally{release();}},cancel(){release();inner.cancel();}});}
    let value=null,done=false,cancelled=false,error=null;
    const check=()=>{if(cancelled)throw Object.assign(Error('load cancelled'),{code:'rank-work-cancelled'});if(error)throw error;if(!isCurrent()){error=Object.assign(Error('load owner changed'),{code:'rank-work-stale'});throw error;}};
    return {phase:()=>preparation.phase,advance({deadline=Infinity}={}){check();if(performance.now()>=deadline&&!done)return {done:false,operations:0};try{if(!done){value=evaluate();done=true;}return {done:true,operations:0};}catch(e){error=e;throw e;}},result(){check();return done?value:null;},cancel(){cancelled=true;preparation.data=null;preparation.migrationContext?.close();preparation.migrationContext=null;value=null;}};
  }
  // Only bootstrap uses this optimization, after confirming no active slot.
  // A file check has no storage or settlement authority. Failure to
  // start, an incompatible reply or an invalid file takes the normal reader.
  let mirrorSequence=0;
  function readWork() {
    const text=localStorage.getItem(storageKey());let work=null,value=null,done=false,cancelled=false,failure=null;
    // A malformed mirror still has an observed value for conflict checks.
    acknowledgedText=text;
    const current=()=>!cancelled&&localStorage.getItem(storageKey())===text;
    let prepared=null,stop=null;
    let idle=null,expiry=null;
    function releaseIdle(){
      const worker=idle;
      if(!worker)return;
      idle=null;clearTimeout(expiry);expiry=null;
      worker.onerror=worker.onmessageerror=null;
      return worker;
    }
    function discardIdle(){try{releaseIdle()?.terminate();}catch{}}
    function takeSessionWorker(){
      if(!done||!idle||cancelled||failure)return null;
      try{if(current())return releaseIdle();}catch{}
      discardIdle();return null;
    }
    function prepareStartup({reuseSession=false}={}){
      const {WorkerClient:client,OfflineWorkerBundle,SessionWorkerBundle,WorkerProtocol:protocol}=WIS.Simulation??{};
      const bundle=reuseSession?SessionWorkerBundle:OfflineWorkerBundle;
      const build=WIS.Core.Build?.buildId;
      if(!text||sourceLength(text)<(reuseSession?32768:262144)||cancelled||done||work||prepared||stop||failure||
         typeof Worker!=='function'||!client||!protocol||!build||bundle?.build!==build)return null;
      let worker;
      try{worker=client.spawnBlob(client.bundleBlob(bundle),{name:reuseSession?'wis-session':'WIS mirror validation'});}
      catch{return null;}
      const id=++mirrorSequence;
      return new Promise(resolve=>{
        let closed=false,timer;
        function finish(){
          if(closed)return;
          closed=true;stop=null;clearTimeout(timer);
          worker.onmessage=worker.onerror=worker.onmessageerror=null;
          if(reuseSession&&prepared&&!cancelled){
            // Hand off only the idle thread. The locked controller still
            // reads its initial state and journal from the durable slot.
            idle=worker;
            worker.onerror=event=>{event.preventDefault?.();discardIdle();};
            worker.onmessageerror=discardIdle;
            expiry=setTimeout(discardIdle,5000);
          }else try{worker.terminate();}catch{}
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
    return {prepareStartup,takeSessionWorker,phase:()=>prepared?"organizing":work?.phase?.()??"reading",advance(options){if(cancelled)throw Object.assign(Error('load cancelled'),{code:'rank-work-cancelled'});if(failure)throw failure;
      try {if(!current())throw Object.assign(Error('storage changed during load'),{code:'rank-work-stale'});
        if(done)return {done:true,operations:0};
        if(prepared){value=prepared;prepared=null;}
        else if(text){if(!work)work=prepareWork(JSON.parse(text),{isCurrent:current});const next=work.advance(options);if(!next.done)return next;value=work.result();}
        acknowledgedText=text;loadError=null;done=true;return {done:true,operations:0};
      }catch(error){discardIdle();if(!failure){failure=error;loadError=String(error.message||error);noteFailure(error,'原存档读取失败，已保留原文并停用自动保存。');}throw error;}
    },result(){if(failure)throw failure;return done?value:null;},cancel(){cancelled=true;stop?.();discardIdle();work?.cancel();value=prepared=null;}};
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
      if(receipt?.backup&&localStorage.getItem(backupKey())===receipt.backup.text)
        replaceBackup(receipt.backup.text,receipt.backup.previous);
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
  function prepareBackup(state, options = {}) {
    const current = assertStorageUnchanged();
    // A restore must not replace its own source before the new main save is
    // durable. Keeping the bytes also survives a second storage-write failure.
    // Protected sessions retain any earlier backup instead of copying bad data
    // over it. Ordinary imports still back up the current valid state.
    const previous=localStorage.getItem(backupKey());
    if ((options.preserveExisting === true || loadError) && previous !== null) return null;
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
    const next=loadError?text:localPage(storageText(text));
    return next===previous?null:Object.freeze({previous,text:next});
  }
  function replaceBackup(previous,text) {
    const key=backupKey();
    if(localStorage.getItem(key)!==previous)throw Error('导入前备份已变化，请重新检查');
    if(text===null)localStorage.removeItem(key);
    else localStorage.setItem(key,text);
    if(localStorage.getItem(key)!==text)throw Error('导入前备份写入失败');
  }
  function installBackup(change) {
    assertStorageUnchanged();
    replaceBackup(change.previous,change.text);
  }
  function backup(state,options={}) {
    const change=prepareBackup(state,options);
    if(change){
      const receipt=options.storageTransaction?.transaction;
      if(receipt?.active)receipt.backup=change;
      installBackup(change);
    }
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
    const text=localPage(storageText(checkedText(envelope(state,false,options))));
    persistText(text,options?.storageTransaction);
    if(!options?.storageTransaction?.transaction)rememberVerified(text);
  }

  // Only the version-checked offline Worker coordinator calls this boundary.
  // Serialization is performed in the Worker; storage success is its durable ACK.
  function writePrepared(text,fromCheckedWorker=false,options=null) {
    try {
      if(loadError)throw Error('原存档读取失败，自动保存已停用：'+loadError);
      if(typeof text!=='string'||!text.length)throw Error('离线检查点存档为空');
      if(fromCheckedWorker)verifyBindings(unpackSave(JSON.parse(text)),true);
      else validateText(text);
      text=localPage(text);
      persistText(text);
      if(options?.periodic&&fromCheckedWorker&&sourceLength(text)>=compressionMin)queueHistory(text);
      else rememberVerified(text);
      saveStatus={unsaved:false,message:'',revision:saveStatus.revision+1};publishStatus();
    }catch(error){noteFailure(error);throw error;}
  }

  function clearVerifiedBackups(){pendingHistory=null;historyFragment=null;rotationRecords.clear();historyStatus={mode:"idle",updatedAt:null};for(const key of [historyKey(),...slotKeys()])localStorage.removeItem(key);}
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
    function prune(value,defaults,key='') {
      // Required numerical context must not be reconstructed from fresh defaults.
      if(key==='mystic'&&value===data.cultivation.systems.mystic)return value;
      if(key==='adventurer'&&value===data.cultivation.systems.adventurer)return value;
      if(key==='science'&&value===data.cultivation.systems.science)return value;
      if(key==='returnPoint' && value===meta.challenges.returnPoint)return value;
      if(key==='martialConversionAchievementsVersion'||key==='ordinaryPrecisionVersion')return value;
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
    // The preferences container is also the attachment point for an
    // embedded original, even when every current setting has its default.
    if(!sparse.core.preferences)sparse.core.preferences={};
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
    const {mystic,adv,sci,pooled,historyFile,pages,paid,needsNew}=WIS.Core.SaveCompatibility.fileFeatures(state,offlineRecovery);
    const baseSchemaVersion = WIS.Core.Config.saveVersion===76&&needsNew?77:WIS.Core.Config.saveVersion;
    const pending = options.pendingTrainingCombo === true && (rescue||!WIS.Meta.Achievements.has(state,'lightningFiveWhip'));
    const point = state.meta.challenges.returnPoint;
    if (point !== undefined && (!point?.key || point.key !== state.activeChallenge || typeof point.text !== 'string'))
      throw Error('缺少当前挑战的恢复记录');
    const fileVersion = pages?81:paid?80:point?79:pending?78:baseSchemaVersion;
    const innerVersion=mystic?85:adv?84:sci?83:historyFile?82:fileVersion;
    const wide=WIS.Core.SaveCompatibility.wideFile(state);
    const tier=wide||WIS.Core.SaveCompatibility.scienceTierFile(state),contentVersion=pooled?86:innerVersion;
    const outerBaseVersion=wide?88:tier?87:contentVersion;
    const challengeVersion=state.meta.infinity.outerRecords!==undefined?89:outerBaseVersion;
    const version=WIS.Core.SaveCompatibility.nestedMystic(state)?91:
      WIS.Core.SaveCompatibility.nestedHeart(state)?90:challengeVersion;
    const trainingComboPrefix = options.trainingComboPrefix ?? state.core.runtime.timeLedger.pendingContinuousTime.length;
    if(pending && (!Number.isSafeInteger(trainingComboPrefix)||trainingComboPrefix<0||trainingComboPrefix>state.core.runtime.timeLedger.pendingContinuousTime.length))throw Error('无效的连击结算边界');
    return {
      game: "WIS-无限战力系统",
      encoding: WIS.Core.Config.saveVersion>=76?"sparse-v2":"sparse-v1",
      schemaVersion: version,version,
      ...(version===91?{mysticTrialBaseVersion:challengeVersion}:{}),
      ...(version===90?{heartBaseVersion:challengeVersion}:{}),
      ...(challengeVersion===89?{outerBaseVersion}:{}),
      ...(wide?{scienceLedgerVersion:1}:{}),
      ...(tier?{scienceTierBaseVersion:contentVersion}:{}),
      ...(pooled?{incomePoolBaseVersion:innerVersion}:{}),
      ...(mystic?{mysticBaseVersion:historyFile?82:fileVersion}:adv?{adventurerBaseVersion:historyFile?82:fileVersion}:sci?{scienceBaseVersion:historyFile?82:fileVersion}:{}),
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
    // The rescue panel may pass the raw local mirror. Validate its packet
    // first and edit only the detached ordinary document, never the mirror.
    const file=unpackSave(JSON.parse(text)),data=file.data,meta=data?.meta;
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
  WIS.Core.Save = Object.freeze({ rowCodec,preferCompact,storageText,progressText,sourceLength,unpackSave,backupWork,compactBackup,expandBackup,repairCopy,rescueBackup,memoryText,diagnosticCode,towerBindings,verifyBindings,checkedText, verifiedBackups, historyStatus:()=>({...historyStatus}), clearVerifiedBackups, status:()=>({...saveStatus}), subscribeStatus, markPending, confirmExternal, noteFailure, diagnose, diagnostics:()=>diagnostics.map(d=>({...d})), prepare, prepareWork, readWork, validateRecovery, migrateRecovery, backup, prepareBackup, installBackup, replaceBackup, backupKey, storageSnapshot, finishStorageTransaction, restoreStorage, persistLive, sessionPolicy, confirmSessionLoad, stageProtectedImport, getLoadError: () => loadError, acceptLoaded, read, readRaw, write, writePrepared, remove, envelope, unwrap, bindOfflineRecovery });
}(window.WIS));
