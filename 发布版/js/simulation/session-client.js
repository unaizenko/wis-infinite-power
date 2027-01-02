(function(W){
 'use strict';
 const P=()=>W.Simulation.WorkerProtocol;
 const monotonic=()=>window.performance?.now?.()??Date.now();
 function create({install,render,onBalance,allowBalance,notice,onPresentationError,onFirstOnlineSettlement,onDisplayOwnerChange,deferReconnect}){
  let controller=null,store=null,view=null,active=false,starting=true,busy=0,held=false,timer=null,clockBusy=false,closed=false,mirrorError=null;
  let manual=null,releaseLock=null,watchdog=null,inflight=0,resumeAfterFailedClose=false;
  let importRestoreSlot=null,importOwnerSlot=null,releasingImport=null,releaseEdge=null;
  const failures=new Set(),subscribers=new Set(),slotPrefix='main-';
  let firstOnlineNotified=false,pulseMs=0,lastAlert=-1,noticeAt=-Infinity;
  const incomeLabels=()=>({highMultiverseCoefficient:'高阶多元',construction:'树构造点',silverSea:'银海',joules:'J',power:'战力',passiveMana:'被动法力',explorationMana:'探寻法力',immortalPower:W.Simulation.Compensation.incomeNames.immortalPower,
   qi:'气',body:'体',heart:'心',soul:'魂',linkqi:'风联动',linkbody:'云联动',changSheng:'长生诀',daoAncestor:'一道之祖',beyondDao:'祭道之上',fiveRealms:W.Cultivation.MartialConfig.abilities.find(a=>a.key==='fiveRealms').name,
   xianForce:W.Cultivation.Xiuzhen.labels.xianForce,yuanForce:W.Cultivation.Xiuzhen.labels.yuanForce,nieForce:W.Cultivation.Xiuzhen.labels.nieForce,universeCoefficient:'单体宇宙',multiverseCoefficient:'多元宇宙',infiniteBoxCoefficient:'无限盒子'});
  function showIncomeAlert(alert){
   if(!alert||alert.at===lastAlert)return;
   lastAlert=alert.at;
   const now=performance.now();if(now-noticeAt<30000)return;
   const labels=incomeLabels();
   const names=Object.keys(alert.issues).map(key=>key.startsWith('fractal')?'分形'+key[7]:labels[key.replace(/(Source|Exponent|Duration|Base|Dao)$/,'')]||'自动收益');
   noticeAt=now;
   const keys=Object.keys(alert.issues);
   const list=mode=>[...new Set(names.filter((_,i)=>!!alert.issues[keys[i]].conservative===mode))].join('、');
   const reduced=list(true),skipped=list(false);
   notice?.([reduced&&('本次按保守值结算'+reduced),skipped&&('本次跳过'+skipped+'收益'),'其他收益正常结算'].filter(Boolean).join('，')+'。');
  }
  let previewKey=null,previewOwner=null;
  let displayKey=null,displayOwner=null,decodeConfirmed=null;
  let boundaryTimer=null,boundaryDue=0,boundaryGeneration=0,wakePaused=false,nativeInactive=false,lifecycleGeneration=0;
  const pendingLifecycle=[];
  let returnAdmission=null;
  const isAway=()=>nativeInactive||document.hidden;
  // The FIFO is the sole owner of uncommitted time. Between commits we can
  // expose exact cumulative continuous credits, never an extra mutable purse.
  // Only the session engine may settle the click and authorize its payment.
  // Only a new loss, an unfinished reservation or a late, confirmed clock
  // can start the cooldown. Imported loss totals are historical.
  let pressureUntil=0,pressureCount=0;
  const foregroundLoad=()=>monotonic()>=pressureUntil?0:pressureCount>=6?3:pressureCount>=3?2:1;
  const foregroundBusy=()=>foregroundLoad()>0;
  let lossUntil=0,lastTiming=null;
  const recentOnlineLoss=()=>monotonic()<lossUntil;
  // Ring of confirmed samples, never a source of authoritative time.
  const samples=new Array(256);
  let head=0,count=0;
  function recordTiming(timing,reset){
   if(reset){head=count=0;lastTiming=null;lossUntil=0;}
   if(!timing?.online)return;
   const now=monotonic();
   lastTiming={...timing,at:now};
   if(count&&now-samples[(head+255)%256].at<250)return;
   samples[head]=lastTiming;head=(head+1)%256;count=Math.min(count+1,256);
  }
  function onlineMetrics(){
   const result={load:foregroundLoad(),recentLoss:recentOnlineLoss()};
   if(!lastTiming)return result;
   const {online,at,lastAckMs,lastBuildMs,confirmationMs}=lastTiming;
   let first=lastTiming;
   for(let i=1;i<=count;i++){
    const sample=samples[(head+256-i)%256];
    if(at-sample.at>60000||sample.online.commits>online.commits)break;
    first=sample;
   }
   result.windowMs=at-first.at;
   for(const k of ['commits','registeredClock','committedClock','discardedClock','dispatchMs','workMs','commitMs','lateStarts','preparationMs','quoteMs','creditMs'])
    result[k]=online[k]-first.online[k];
   for(const key of ['lossBusy','lossRecovery','lossBarrier','lossIdle']){
    if(Number.isFinite(online[key]))result[key]=online[key]-(first.online[key]||0);
   }
   const {workSampleCount,workP50Ms,workP95Ms,maxArrivalMs,maxSliceMs,startup}=online;
   return {...result,workSampleCount,workP50Ms,workP95Ms,maxArrivalMs,maxSliceMs,startup:startup&&{...startup},
    lastAckMs,lastBuildMs,confirmationMs,firstDispatchMs:online.firstDispatchMs,
    sessionMaxWorkMs:online.maxWorkMs,ackBlockedMs:lastTiming.ackBlockedMs-first.ackBlockedMs,
    buildMs:lastTiming.buildMs-first.buildMs};
  }
  // Presentation only. Keep the two small rate maps, never a domain or
  // checkpoint. Unobserved payments must not inherit the last visible rate.
  const incomeSamples=[];
  let incomeBoundary=null,lastIncome=null;
  function observeIncome(engine,key,online,earlier){
   const reading=engine.publishedRates,s=engine.snapshot.domain,rt=s.core?.runtime;
   const owner=key&&key+'|'+s.meta?.bigNumbers?.gIndex+'|'+s.meta?.highMultiverse?.order;
   if(!owner||!Number.isFinite(online?.commits)||reading?.source!=='online'||!reading.rates||reading.stopped||
      engine.status?.clockSuspended||rt?.timeLedger?.awaySince!=null){
    incomeBoundary=lastIncome=null;incomeSamples.length=0;return;
   }
   const now=monotonic(),n=online.commits;
   if(!incomeBoundary||incomeBoundary.owner!==owner||n<incomeBoundary.n||n>incomeBoundary.n+1+(earlier?.length||0)||
      online.registeredClock<incomeBoundary.registered||now<incomeBoundary.at){
    incomeSamples.length=0;lastIncome=null;
    incomeBoundary={owner,n:incomeBoundary&&owner===incomeBoundary.owner&&n>incomeBoundary.n+1?n-1:n,at:now,registered:online.registeredClock};
   }
   if(n===incomeBoundary.n)return;
   incomeBoundary.at=now;incomeBoundary.registered=online.registeredClock;
   if(earlier?.length&&n-incomeBoundary.n===earlier.length+1){
    for(const x of earlier)if(!x.partial)incomeSamples.push({...x,at:now-x.age});
   }
   incomeBoundary.n=n;
   const seconds=online.receiptSeconds;
   if(!(seconds>0)||!Number.isFinite(seconds)){incomeSamples.length=0;lastIncome=null;return;}
   const pending=engine.loop?.onlineIntervals?.reduce((sum,p)=>sum+(p.source==='online'?p.clock:0),0)??0;
   lastIncome={at:now,seconds,net:reading.net,rates:reading.rates,pending,
    paid:online.committedClock,lost:online.discardedClock,partial:!!reading.partialSeconds};
   if(lastIncome.partial)return; // the closing receipt includes the whole split
   incomeSamples.push(lastIncome);
   while(incomeSamples.length>160||incomeSamples.length>1&&incomeSamples[1].at<=now-10000)incomeSamples.shift();
  }
  function recentIncome(resource){
   const B=W.Core.BigNum,field=resource+'PerSecond';
   if(!lastIncome)return null;
   const amount=x=>{
    const v=x.net?.[field]??x.rates[field];
    // Extra batched samples came through structured clone.
    const rate=B.isDecimal(v)||typeof v==='number'?v:B.Decimal.fromComponents_noNormalize(v.sign,v.layer,v.mag);
    return B.mul(rate,x.seconds);
   };
   if(lastIncome.rates[field]==null)return null;
   const out={seconds:lastIncome.seconds,delta:amount(lastIncome),partial:lastIncome.partial};
   if(lastIncome.partial)return out;
   const now=monotonic();let complete=false,game=0,total=B.ZERO,real=B.ZERO,first=lastIncome;
   for(let i=incomeSamples.length-1;i>=0;i--){
    const x=incomeSamples[i];if(x.rates[field]==null)break;
    const within=now-x.at<10000;
    const value=amount(x);
    if(!complete&&game+x.seconds<=1+1e-9){game+=x.seconds;total=B.add(total,value);}else complete=true;
    if(within&&i>0&&now-incomeSamples[i-1].at<=10000&&incomeSamples[i-1].rates[field]!=null){
     first=incomeSamples[i-1];real=B.add(real,value);
    }
    if(!within&&game>=1-1e-9)break;
   }
   if(game>0)Object.assign(out,{game,total});

   const elapsed=(now-first.at)/1000;
   if(elapsed>=1&&elapsed<=10&&first!==lastIncome)Object.assign(out,{elapsed,average:B.div(real,elapsed),
    paid:lastIncome.paid-first.paid,lost:lastIncome.lost-first.lost,pending:lastIncome.pending});
   return out;
  }
  function samplePressure(engine,changedOwner,online){
   const ledger=engine.snapshot.domain.core?.runtime?.timeLedger,t=engine.loop;
   if(changedOwner||!foregroundBusy()){pressureCount=0;pressureUntil=0;}
   if(!ledger||!t||engine.frozen||engine.importHeld||isAway())return;
   const totalLoss=e=>(e.snapshot.domain.core?.runtime?.timeLedger?.discardedClock||0)+
    (e.snapshot.domain.core?.runtime?.timeLedger?.pendingDiscard?.clock||0)+
    (e.loop?.onlineIntervals||[]).reduce((sum,p)=>sum+(p.source==='discard'?p.clock:0),0);
   // Recovery can retire historical rows while bringing a new slot up.
   // Only the worker's new admissions count once its telemetry is available.
   const lost=!changedOwner&&view&&(online
    ? online.discardedClock>(lastTiming?.online.discardedClock??online.discardedClock)+1e-9
    : totalLoss(engine)>totalLoss(view)+1e-9);
   if(lost)lossUntil=monotonic()+5000;
   const period=W.Core.Config.fixedSettlement?.discreteCadenceSeconds??.1;
   const age=Number.isFinite(t.lastTickAt)?Math.max(0,Date.now()-t.lastTickAt)*(engine.devSpeed||1)/1000:0;
   const pending=(t.onlineIntervals||[]).reduce((n,p)=>n+(p.source==='online'?p.clock*p.speed:0),0);
   if(lost||ledger.pendingDiscard||engine.reservation||age>=period*.75||age+pending>=period){
    pressureCount=Math.min(6,pressureCount+(lost?3:1));
    pressureUntil=monotonic()+2000;
   }
  }
  let windowOwner=null;
  function cancelWindow(o){
   if(!o)return;
   window.clearTimeout(o.timer);o.unsubscribe?.();o.work?.cancel();
  }
  function stopBalanceWindow(){
   const o=windowOwner;windowOwner=null;cancelWindow(o);
  }
  function balanceView(){
   const o=windowOwner;
   if(!o||o.view!==view||!o.row||closed||held||isAway()||controller?.error()||
      o.owner!==displayOwner||Date.now()<o.rowAt||o.elapsed()>=o.until)return null;
   return o.row;
  }
  // Confirmed deltas share frozen branches. Only the admission clock may
  // differ. Never compare decoded balances, prices or full JSON on the UI.
  function sameExcept(a,b,skip){
   if(!a||!b||!Object.isFrozen(a)||!Object.isFrozen(b))return false;
   if(a===b)return true;
   const keys=Object.keys(a);
   if(keys.length!==Object.keys(b).length)return false;
   for(const k of keys)if(!Object.prototype.hasOwnProperty.call(b,k)||k!==skip&&!Object.is(a[k],b[k]))return false;
   return true;
  }
  function sameBalanceInputs(a,b){
   return sameExcept(a,b,'core')&&sameExcept(a.core,b.core,'runtime')&&
     sameExcept(a.core.runtime,b.core.runtime,'timeLedger');
  }
  function scheduleBalanceWindow(confirmedDomain){
   const previous=windowOwner;windowOwner=null;
   try{windowOwner=nextBalanceWindow(confirmedDomain,previous)||null;}
   finally{if(previous!==windowOwner)cancelWindow(previous);}
  }
  function nextBalanceWindow(confirmedDomain,previous){
   if(!onBalance||!W.Simulation.MathWorker||foregroundBusy())return;
   const v=view,t=v?.loop,s=v?.snapshot?.domain,rt=s?.core?.runtime,rule=W.Core.Config.fixedSettlement;
   if(rule.version!==6||!rt||!t||!Number.isFinite(t.lastTickAt)||
      !active||closed||held||isAway()||v.frozen||v.importHeld||v.pendingAction||v.reservation||
      rt.legacyPricing||rt.timeLedger?.pendingDiscard||t.candidatePaused||v.settlement?.stopped||
      v.status?.locked||v.status?.pendingGameSeconds>0||v.status?.clockSuspended||v.status?.treasureRecovery?.active||
      t.trainingComboPrefix!=null||s.activeChallenge||s.meta.challenges?.activeChallenge||s.meta.infinity.ringChallengeActive||s.meta.infinity.daluoPath)return;
   const C=W.Simulation.SettlementClock,period=rule.discreteCadenceSeconds,interval=rule.balanceIntervalSeconds;
   const left=t.tickRemaining||rt.onlineCadenceRemaining||period,speed=v.devSpeed||1;
   // Don't restart optional work between overload spikes. The rolling
   // sample belongs to the current owner and never gates clock admission.
   const online=lastTiming?.online;
   if(online?.workSampleCount>=8&&online.workP50Ms>=period*500/speed)return;
   const parts=t.onlineIntervals,credit=rt.compensation?.balance||0;
   if(!Array.isArray(parts)||parts.length>1||parts.some(p=>p.source!=='online'||p.legacyPricing||p.speed!==speed||!!p.compensationEligible!==(credit>0)))return;
   const pending=C.multiply(parts[0]?.clock||0,speed);
   const until=Math.min(left,credit>0?C.multiply(credit,speed):left);
   if(!(pending<until&&left>0&&left<=period))return;
   if(previous&&(!previous.work||!controller?.requestBalance)&&previous.owner===displayOwner&&previous.preview===previewOwner&&previewKey!==null&&
      Number.isFinite(v.tick)&&previous.view.tick===v.tick&&previous.speed===speed&&
      previous.period===period&&previous.interval===interval&&previous.left===left&&
      previous.until===until&&previous.boosted===(credit>0)&&t.lastTickAt>=previous.view.loop.lastTickAt&&
      C.subtract(pending,previous.pending)===C.multiply((t.lastTickAt-previous.view.loop.lastTickAt)/1000,speed)&&
      sameBalanceInputs(previous.wire,confirmedDomain)){
    previous.view=v;previous.wire=confirmedDomain;previous.pending=pending;
    if(previous.rows){
     window.clearTimeout(previous.timer);previous.row=null;
     previous.timer=window.setTimeout(previous.paint,0);
    }
    return previous;
   }
   return startBalanceWindow({view:v,owner:displayOwner,preview:previewOwner,wire:confirmedDomain,
    period,interval,speed,left,pending,until,boosted:credit>0});
  }
  // Keep callbacks bound to just one owner, never a chain of prior ACKs.
  function startBalanceWindow(o){
   const C=W.Simulation.SettlementClock,{period,interval,speed,left,until,boosted}=o;
   const start=C.subtract(period,left);
   const times=[];
   for(let i=1;i*interval<period;i++){
    const dt=C.subtract(C.multiply(interval,i),start);
    if(dt>0&&dt<until)times.push(dt);
   }
   if(!times.length)return;
   const current=()=>windowOwner===o&&view===o.view&&o.owner===displayOwner&&!closed&&!held&&!isAway();
   const elapsed=o.elapsed=()=>C.add(o.pending,C.multiply((Date.now()-o.view.loop.lastTickAt)/1000,speed));
   function paint(){
    if(!current())return;
    const age=elapsed(),due=C.balanceWindow(age,left);
    let i=times.findIndex(dt=>dt>due);
    if(i<0)i=times.length;
    if(i>0&&!busy&&age<until&&o.row!==o.rows[i-1]){
     o.row=o.rows[i-1];o.rowAt=o.view.loop.lastTickAt+Math.ceil(1000*C.divide(C.subtract(times[i-1],o.pending),speed)-1e-7);
     onBalance();
    }
    if(i<times.length&&age>=0)o.timer=window.setTimeout(paint,Math.max(1,Math.ceil(1000*C.divide(C.subtract(times[i],age),speed)-1e-7)));
   }
   function poll(){
    if(!current())return;
    try{
     // A delayed callback may already have missed the final paint.
     if(elapsed()>=until)return stopBalanceWindow();
     // Eligibility may read visible controls. A presentation failure can
     // cancel this optional hint only, never interrupt a confirmation.
     if(!o.work&&allowBalance&&allowBalance()===false)return stopBalanceWindow();
     if(!o.work)o.work=W.Simulation.MathWorker.createWork('balance-window',o.view.snapshot.domain,{times,boosted,displayWindow:true},{isCurrent:current,confirmedDomain:o.wire,balanceRequest:controller?.requestBalance});
     const next=o.work.advance();
     if(next.done){
      o.rows=o.work.result().rows;
      o.unsubscribe?.();o.unsubscribe=null;o.work.cancel();o.work=null;
      paint();
     }else if(o.work.waiting())o.unsubscribe=o.work.onReady(poll);
     else stopBalanceWindow();
    }catch(_){if(current())stopBalanceWindow();}
   }
   // Never put packet encoding or optional math on the input/ACK call stack.
   o.paint=paint;o.timer=window.setTimeout(poll,0);return o;
  }
  function schedulePulse(reset=false){
   const cadence=W.Core.Config.fixedSettlement?.discreteCadenceSeconds??0.1;
   const speed=Math.max(1,view?.devSpeed||1);
   // A pulse funds one cadence. The boundary timer completes early partial pulses.
   const delay=Math.max(1,Math.round(1000*cadence/speed));
   if(timer!==null&&delay===pulseMs&&!reset)return;
   if(timer!==null)window.clearInterval(timer);
   pulseMs=delay;timer=window.setInterval(tick,delay);
  }
  function cancelBoundary(){boundaryGeneration++;if(boundaryTimer!==null)window.clearTimeout(boundaryTimer);boundaryTimer=null;}
  function scheduleBoundary(){
   cancelBoundary();
   if(!controller||!active||starting||closed||held||busy||inflight||clockBusy||controller.heartbeatPending()||wakePaused||nativeInactive||document.hidden||controller.error()||displayKey===null)return;
   const v=view,t=v?.loop,status=v?.status,settlement=v?.settlement,ledger=v?.snapshot.domain.core.runtime.timeLedger;
   if(!t||!status||!settlement||v.reservation||v.pendingAction||v.frozen||v.importHeld||settlement.stopped||settlement.pendingDiscard||ledger?.pendingDiscard)return;
   if(status.clockSuspended||status.treasureRecovery?.active||status.worker?.running||status.phase==='running'||status.phase==='paused'||status.pendingGameSeconds>1e-10)return;
   const parts=t.onlineIntervals;if(!Array.isArray(parts)||!parts.length||parts.some(p=>p.source!=='online'||!Number.isFinite(p.clock)||p.clock<0||!Number.isFinite(p.speed)||p.speed<=0))return;
   const available=parts.reduce((n,p)=>n+p.clock*p.speed,0),rt=v.snapshot.domain.core.runtime;
   const phase=t.tickRemaining||rt.onlineCadenceRemaining||W.Simulation.SettlementClock?.phasePeriod?.()||W.Core.Config.fixedSettlement.discreteCadenceSeconds;
   const missing=(W.Core.Config.fixedSettlement.version>=7?W.Simulation.SettlementClock.incomeRemaining(phase,rt,parts[0]):phase)-available;
   if(!Number.isFinite(t.lastTickAt)||!Number.isFinite(missing)||!(available>1e-10&&missing>1e-10))return;
   // Schedule the missing game time using the confirmed foreground multiplier.
   const due=t.lastTickAt+Math.ceil((missing-1e-10)*1000/(v.devSpeed||1)),generation=boundaryGeneration,owner=displayOwner;
   boundaryDue=due;
   boundaryTimer=window.setTimeout(()=>{if(generation!==boundaryGeneration||owner!==displayOwner||v!==view)return;boundaryTimer=null;void tick(true);},Math.max(1,due-Date.now()));
  }
  // The controller alone tags a lost transport. A fatal proposal, failed
  // receipt, validation error or picker transaction cannot opt into replay.
  let restartTimer=null;
  const restartTimes=[];
  function cancelAutomaticRestart(){
   if(restartTimer!==null)window.clearTimeout(restartTimer);
   restartTimer=null;
  }
  function canRestart(returning=false){
   const now=monotonic();
   while(restartTimes.length&&now-restartTimes[0]>=60000)restartTimes.shift();
   return restartTimes.length<2&&active&&!starting&&!closed&&!held&&!releasingImport&&
    !isAway()&&!view?.importHeld&&controller?.failed()&&controller.transportLost?.()&&
    controller.activeSlot()===controller.view()?.slot&&
    (returning?pendingLifecycle[pendingLifecycle.length-1]?.type==='return':
      !pendingLifecycle.length&&!wakePaused&&!view?.frozen);
  }
  function recoverTransport(e){
   if(!e?.lostTransport||!canRestart())return false;
   if(restartTimer!==null)return true;
   const owner=displayOwner,generation=lifecycleGeneration;
   const resume=async()=>{
    if(owner!==displayOwner||generation!==lifecycleGeneration||!canRestart()||restarting)return;
    if(deferReconnect?.(resume))return;
    restartTimes.push(monotonic());
    try{
     await restart(true);
     if(!closed&&!held&&!controller.error()&&!mirrorError&&!isAway()){
      notice?.('已从确认进度恢复，请核对刚才的操作。');
     }
    }catch(failure){
     if(!closed&&!controller.failed())error(failure);
    }
   };
   restartTimer=window.setTimeout(()=>{restartTimer=null;void resume();},restartTimes.length?1200:300);
   return true;
  }
  function error(e){
   finishReturnAdmission(false);cancelBoundary();
   for(const fail of failures)fail(e);
   // A later clock ACK is not proof that a rejected file was written.
   // Keep this warning until a fresh validated file reaches the mirror.
   if(e?.savePhase)mirrorError=e;
   const recovering=recoverTransport(e);
   const message='结算连接中断，正在恢复。请勿重复操作。';
   W.Core.Save.noteFailure(e,recovering?message:e?.savePhase?
    '存档'+(e.savePhase==='readback'?'回读':'构造')+'失败（'+e.code+'）。请保留页面，使用应急导出。':
    '进度尚未确认保存，请保留页面并重试。');
   notice?.(recovering?message:e.message||String(e));
  }
  // An idle return checkpoint may already own blocking offline time.
  // The Worker locks it as soon as the recovery command runs, before its
  // next acknowledgement reaches the page. Close that input window on
  // the confirmed view only. Leave the saved runner state untouched.
  function blockingHandoff(engine){
   const s=engine?.status;
   return s?.phase==='idle'&&s.clockSuspended===true&&s.presentation==='blocking'&&
    s.pendingGameSeconds>1e-10&&(s.sessionSource==='offline'||s.sessionSource==='mixed')&&
    !s.awaitingStart&&!s.awaySuspended&&!engine.frozen&&!engine.importHeld;
  }
  function changed(frame,packed){
   // Synchronous level-control presentation has explicit value dependencies.
   // Its lifecycle is the durable slot/epoch, not every rate/preview revision.
   const nextDisplayKey=typeof frame.slot==='string'&&Number.isSafeInteger(frame.epoch)?JSON.stringify([frame.slot,frame.epoch]):null;
   const changedOwner=nextDisplayKey===null||nextDisplayKey!==displayKey;
   const decoder=packed&&nextDisplayKey!==null&&((!changedOwner&&decodeConfirmed)||P().createConfirmedDecoder?.());
   const engine=(packed?(decoder||P().decodeValue)(packed):P().decode(frame.payload)).engine;
   // Restore the view on the decoded copy, not on the signed redo base.
   const prefs=engine.snapshot.domain.core?.preferences;
   if(prefs)Object.assign(prefs,W.Core.State.fixedOfflinePreferences);
   lastAck=monotonic();
   if(changedOwner){lastNudge=null;stopMirror();metrics={};fullAt=null;displayKey=nextDisplayKey;displayOwner={};}
   samplePressure(engine,changedOwner,frame.timing?.online);
   recordTiming(frame.timing,changedOwner);
   const status=blockingHandoff(engine)&&!engine.status.locked
    ? Object.freeze({...engine.status,locked:true,recoveryHandoff:true}) : engine.status;
   decodeConfirmed=decoder;view=status===engine.status?engine:{...engine,status};
   // Snapshot allocation is not a new preview lifecycle. Owner epochs and discrete
   // commits are; old checkpoints without a version conservatively retire work.
   const s=engine.snapshot.domain,key=typeof engine.presentationVersion==='string'?JSON.stringify([frame.slot,frame.epoch,engine.presentationVersion,s.powerSystem.active,s.cultivation.active,s.cultivation.additional,s.activeChallenge]):null;
   try{observeIncome(engine,key,frame.timing?.online,frame.incomeReadings);}
   catch(_){incomeBoundary=lastIncome=null;incomeSamples.length=0;}
   if(key===null||key!==previewKey){previewKey=key;previewOwner={};}
   install(engine.snapshot,engine.tick,engine.rates,previewOwner,packed?.engine?.snapshot?.domain);
   // Seed loaded history before rendering or replaying this owner’s pending commands.
   if(changedOwner)onDisplayOwnerChange?.();
   if(!mirrorError&&!restarting&&!controller?.error?.())W.Core.Save.confirmExternal();
   for(const listener of subscribers)try{listener(status);}catch(e){W.Core.Save.diagnose('session-status',e);}
   render();active=true;if(!starting&&!closed)schedulePulse();scheduleBoundary();scheduleBalanceWindow(packed?.engine?.snapshot?.domain);
   if(changedOwner){lastAlert=-1;noticeAt=-Infinity;}
   showIncomeAlert(engine.incomeAlert);
   if(engine.onlineSettled&&!firstOnlineNotified){firstOnlineNotified=true;onFirstOnlineSettlement?.();}
  }
  async function command(body){
   if(!controller||closed)throw Error('会话尚未就绪');
   cancelBoundary();inflight++;try{return await controller.command(body);}catch(e){error(e);throw e;}finally{inflight--;scheduleBoundary();}
  }
  // Keep observed lifecycle boundaries until the journal and checkpoint confirm
  // them. Several notifications or saves can await the same command receipt.
  function observeLifecycle(type){
   if(pendingLifecycle[pendingLifecycle.length-1]?.type!==type)pendingLifecycle.push({type,at:Date.now(),receipt:null});
  }
  async function flushLifecycle(){
   while(pendingLifecycle.length){
    const edge=pendingLifecycle[0],joined=edge.receipt;
    if(!joined){
     const owner=displayOwner;
     edge.receipt=command({type:edge.type,at:edge.at}).then(()=>{
      pendingLifecycle.shift();
      if(edge.type==='return'&&!pendingLifecycle.length&&owner===displayOwner&&!closed&&!held&&!isAway()){
       wakePaused=false;resumeAfterFailedClose=false;
       const recovery=recoveryCommand('simulateOfflineProgress',[0]);
       const status=view?.status;
       // The return checkpoint already describes the queue the recovery command
       // will start. A blocking offline queue retains its normal input gate.
       finishReturnAdmission(!status?.locked&&!(status?.presentation==='blocking'&&status.pendingGameSeconds>1e-10));
       return recovery;
      }
     },e=>{edge.receipt=null;throw e;});
    }
    try{await edge.receipt;}
    catch(e){
     // A newer event joined a write that was already in flight. Its own
     // attempt may proceed once that earlier admission has definitively failed.
     if(!joined||e.sessionPhase!=='admission'||closed)throw e;
    }
   }
  }
  function finishReturnAdmission(allowed){
   if(!returnAdmission)return;
   returnAdmission.resolve(allowed);
   returnAdmission=null;
  }
  // Only the currently visible owner may admit a click from the return window.
  // An ordinary foreground input still enters the journal synchronously here.
  function foregroundInputGate(){
   if(closed||held||isAway())return Promise.resolve(false);
   if(returnAdmission){
    const owner=displayOwner,generation=lifecycleGeneration;
    return returnAdmission.promise.then(allowed=>allowed&&owner===displayOwner&&generation===lifecycleGeneration&&!closed&&!held&&!isAway());
   }
   return wakePaused||view?.frozen?Promise.resolve(false):null;
  }
  function foregroundCommand(body){
   const send=()=>command({...body,at:Date.now()}),gate=foregroundInputGate();
   return gate?gate.then(allowed=>allowed?send():{status:'cancelled'}):send();
  }
  async function resumeForeground(){
   if(closed||held||!active||nativeInactive||document.hidden)return;
   if(!wakePaused&&!view?.frozen&&!pendingLifecycle.length)return;
   if(returnAdmission)return restarting?returnAdmission.promise:flushLifecycle();
   lifecycleGeneration++;wakePaused=true;cancelBoundary();
   observeLifecycle('return');
   let resolve;
   const promise=new Promise(done=>{resolve=done;});
   const admission=returnAdmission={promise,resolve};
   try{
    // A suspended WebView may discard a frozen worker. Reserve the real
    // return edge first. The restored owner drains it once after replay.
    if(canRestart(true)&&!restarting){
     restartTimes.push(monotonic());
     await restart(true);
    }else await flushLifecycle();
   }finally{if(returnAdmission===admission)finishReturnAdmission(false);}
  }
  function cancel(reason){
   // Freeze already invalidates the deferred action. Repeated UI cancellation
   // while away must not submit an illegal command to that frozen owner.
   if(closed||held||wakePaused||view?.frozen)return Promise.resolve(false);
   const result=command({type:'cancel',reason});result.catch(()=>{});return result;
  }
  async function perform(body){
   if(!active||held||restarting||controller.error())throw Error('当前会话暂不能执行操作，请先重试保存');
   if(busy||closed||isAway()||blockingHandoff(view))return false;
   cancelBoundary();busy++;const metadata=manual;
   const expectedChallenge=body.group==='challenges'&&body.method==='exitChallenge'?view?.snapshot.domain.meta.challenges.activeChallenge:undefined;
   const returnId=body.group==='challenges'&&body.method==='exitChallenge'
    ? view?.snapshot.domain.meta.challenges.returnPoint?.id : undefined;
   try{
    const gate=foregroundInputGate();
    if(gate&&!await gate)return false;
    const request={...body,...(expectedChallenge!==undefined?{expectedChallenge}:{}),...(metadata?{manual:metadata}:{}),...(returnId?{returnId}:{})};
    for(let tries=0;tries<3;tries++){
     try{
      const receipt=await controller.command({...request,at:Date.now()});
      if(receipt.status==='done'&&body.group==='scale'&&body.method==='train'&&
         (receipt.value==='training-below-minimum'||receipt.value==='training-no-increase')){
       const reason=receipt.value==='training-below-minimum'?'不足 1 战力':'不足以增加战力';
       try{notice?.('本次锻炼'+reason+'，已保留 J');}catch(e){onPresentationError?.(e);}
       // The controller hands out a private copy. Keep the public boolean
       // command result without mutating the stored receipt.
       receipt.value=true;
      }
      return receipt.status==='done'?receipt.value===undefined?true:receipt.value:false;
     }
     catch(e){
      if(e.code==='confirmation-expired'){notice?.(e.message);return false;}
      if(!e.message.startsWith('SESSION_CONFIRM:')||!Number.isSafeInteger(e.confirmationId))throw e;
      if(!window.confirm(e.message.slice(16)))return false;
      // Only the durable request number goes back into the bounded journal.
      request.confirmationId=e.confirmationId;
     }
    }
    throw Error('操作条件已变化，请重新操作');
   }catch(e){
    // A persisted rejection is distinct from a failed save or lost worker.
    if(e.commandRejected&&body.group==='scale'&&body.method==='train'&&!e.savePhase)throw e;
    error(e);throw e;
   }finally{busy--;render();scheduleBoundary();}
  }
  function dispatch(body){const result=perform(body);result.catch(()=>{});return result;}
  function readonly(state){
   const cache=new WeakMap();
   const wrap=value=>{
    if(!value||typeof value!=='object'||value instanceof Decimal)return value;
    if(cache.has(value))return cache.get(value);
    const proxy=new Proxy(value,{get:(o,k)=>wrap(Reflect.get(o,k,o)),set(){throw Error('正式状态只能由会话命令提交');},deleteProperty(){throw Error('正式状态只能由会话命令提交');},defineProperty(){throw Error('正式状态只能由会话命令提交');}});
    cache.set(value,proxy);return proxy;
   };return wrap(state);
  }
  function initial(state,recovery,imported=false,pendingTrainingCombo=false,trainingComboPrefix){
   return P().encode({settlementRule:W.Core.Config.fixedSettlement.version,snapshot:{domain:W.Core.State.toSerializable(state)},now:Date.now(),recovery,fromSave:true,imported,...(pendingTrainingCombo?{pendingTrainingCombo:true,trainingComboPrefix}:{}),devSpeed:imported?(view?.devSpeed||1):1,tick:0,rates:{}});
  }
  const supportsStorage=()=>!!(window.indexedDB&&window.crypto?.subtle&&navigator.locks);
  let firstReader=null;
  async function connect(){
   if(controller)return;
   if(!supportsStorage())throw Error('当前浏览器不支持可靠会话存储，请使用受支持的浏览器');
   window.WIS_BOOT?.trace?.("session-lock");
   await new Promise((resolve,reject)=>{
    navigator.locks.request(W.Core.Config.saveKey+'-session-owner',{ifAvailable:true},async lock=>{
     if(!lock){reject(Error('另一页面正在运行此存档，请先关闭另一页面'));return;}
     if(closed){reject(Error('会话已关闭'));return;}
     await new Promise(release=>{releaseLock=release;resolve();});
    }).catch(reject);
   });
   window.WIS_BOOT?.trace?.("session-storage");
   store=await window.SessionStore.open({name:W.Core.Config.saveKey+'-session-v2',recoverExport:true,protectBackups:true,compact:true});
   if(closed){store.close();throw Error('会话已关闭');}
   controller=window.AsyncSessionController.create({
    store,build:W.Core.Build.buildId,onClockWake,stopOnCommitError:()=>held,onView:changed,onError:error,onPresentationError,
    onSlow:()=>notice?.('会话响应较慢，正在等待确认，请勿重复操作。'),
    factory(){
     const bundle=W.Simulation.SessionWorkerBundle;
     if(!bundle||bundle.build!==W.Core.Build.buildId)throw Error('会话线程版本不一致');
     return firstReader?.takeSessionWorker?.()??window.WIS_BOOT?.takeSessionWorker?.(bundle)??
      W.Simulation.WorkerClient.spawnBlob(W.Simulation.WorkerClient.bundleBlob(bundle),{name:'wis-session'});
    }
   });
   window.WIS_BOOT?.trace?.("session-controller");
   await controller.ready();
   // Start before the first load reply. A throttled callback never counts a long sleep.

   let lastCheck=monotonic();
   watchdog=window.setInterval(()=>{
    const now=monotonic(),elapsed=now-lastCheck;lastCheck=now;
    if(!closed)controller.checkHealth?.(isAway()||elapsed>3000?0:elapsed,!!(inflight||busy));
   },1000);
  }
  async function hasCheckpoint(){
   if(!supportsStorage())return false;
   await connect();
   return !!controller.activeSlot();
  }
  async function start(state,recovery,pendingTrainingCombo=false,trainingComboPrefix,reader=null){
   await connect();
   const activeSlot=controller.activeSlot(),slot=activeSlot||slotPrefix+'0';
   window.WIS_BOOT?.trace?.(activeSlot?"worker-restore":"worker-create");
   try{
    if(!activeSlot)firstReader=reader;
    await controller.start(slot,activeSlot?undefined:initial(state,recovery,false,pendingTrainingCombo,trainingComboPrefix),{coldStart:true});
   }catch(e){
    // Loading already wrote the starting slot. Reuse that same durable input,
    // and only before an initial checkpoint has been published to the page.
    if(!e?.lostTransport||closed||controller.view())throw e;
    window.WIS_BOOT?.trace?.("worker-retry");
    await controller.start(slot,undefined,{coldStart:true});
   }finally{firstReader=null;}
   if(activeSlot){
    window.WIS_BOOT?.trace?.("checkpoint-return");
    if(view.importHeld)await command({type:'importRelease',at:Date.now(),reason:'reload'});
    await command({type:'return',at:Date.now(),newPage:true});
   }
   window.WIS_BOOT?.trace?.("session-ready");
   starting=false;schedulePulse();scheduleBoundary();
   document.addEventListener('visibilitychange',()=>{
    if(closed||!active)return;
    if(held){observeAfterCancellation();return;}
    if(document.hidden)void save({closing:true}).catch(()=>{});
    else void resumeForeground().catch(()=>{});
   });
   return view;
  }
  let lastNudge=null;
  function onClockWake(){
   if(starting||busy||inflight||clockBusy||closed||!active||held||restarting||wakePaused||
      nativeInactive||document.hidden||view?.frozen||view?.importHeld||controller.error()||controller.heartbeatPending())return;
   const now=Date.now();
   if(!(pulseMs>0&&now-view?.loop?.lastTickAt>=pulseMs))return;
   lastNudge=now;
   void tick(true);
  }
  async function tick(fromBoundary=false){
   if(!fromBoundary&&lastNudge!==null){
    const elapsed=Date.now()-lastNudge;
    lastNudge=null;
    if(elapsed>=0&&elapsed<pulseMs/2)return;
   }
   // A confirmed partial pulse already owns a wake at the exact remaining
   // duration. Let that wake sample the real clock if a regular pulse races
   // it by a few milliseconds. Commands and lifecycle events cancel the wake.
   if(!fromBoundary&&boundaryTimer!==null){
    const now=Date.now(),remaining=boundaryDue-now;
    if(now-view.loop.lastTickAt>=pulseMs*.75&&remaining>0&&remaining<=Math.min(foregroundBusy()?pulseMs*.15:8,pulseMs/4))return;
   }
   cancelBoundary();
   if(!active||held||closed||restarting||wakePaused||nativeInactive||view?.frozen||document.hidden||clockBusy||controller.error())return;
   if(fromBoundary)schedulePulse(true);
   // Admission is durable before dispatch. Coalescing an unsent watermark is
   // still possible while a previous clock is waiting for its actual ACK.
   clockBusy=true;
   try{await controller.heartbeat(Date.now(),0);}catch(e){error(e);}finally{clockBusy=false;scheduleBoundary();}
  }
  async function watchSave(operation){
   if(!controller||closed)throw Error('会话尚未就绪');
   if(controller.failed())throw Error(controller.error()||'会话已停止');
   let rejectFailure;
   const failure=new Promise((_,reject)=>{rejectFailure=reject;failures.add(reject);});
   try{await Promise.race([operation(),failure]);}
   finally{failures.delete(rejectFailure);}
  }
  function captureSave(type,periodic=false){return watchSave(()=>command({type,at:Date.now(),...(periodic?{periodic:true}:{})}));}
  // Durable checkpoints stay on the session protocol. For a large file,
  // validate intervening compatibility mirrors on a separate Worker.
  let fullAt=null,mirrorJob=null,validator=null,saveSerial=0,lastAck=null,workerDisabled=false;
  let metrics={};
  function stopMirror(){
   validator?.terminate();validator=null;
   mirrorJob?.finish(null);
  }
  function backgroundFile(id){
   const bundle=W.Simulation.OfflineWorkerBundle,client=W.Simulation.WorkerClient;
   if(!bundle||bundle.build!==W.Core.Build.buildId)return null;
   // postMessage clones the confirmed JSON record. Leave its potentially
   // large stringification to the read-only mirror worker.
   const wire=store.mirrorCheckpoint?store.mirrorCheckpoint():store.rescueCheckpoint();
   return new Promise((resolve,reject)=>{
    const finish=(result,error)=>{
     if(mirrorJob?.id!==id)return;
     clearTimeout(mirrorJob.timer);mirrorJob=null;
     if(error)reject(error);else resolve(result);
    };
    function unavailable(){
     if(mirrorJob?.id!==id)return;
     workerDisabled=true;
     W.Core.Save.diagnose('snapshot-worker',{code:'session-stopped'});
     stopMirror();
    }
    mirrorJob={id,finish,timer:setTimeout(unavailable,15000)};
    try{
     if(!validator)validator=client.spawnBlob(client.bundleBlob(bundle),{name:'wis-mirror-check'});
     validator.onerror=validator.onmessageerror=unavailable;
     validator.onmessage=({data})=>{
      if(data?.id!==id||mirrorJob?.id!==id)return;
      if(data.phase)return finish(null,Object.assign(Error(data.message),{savePhase:data.phase,code:data.code}));
      if(typeof data.text!=='string'||!data.text)return unavailable();
      finish(data.text);
     };
     validator.postMessage({type:'confirmed-mirror',build:bundle.build,id,wire});
    }catch(_){unavailable();}
   });
  }
  async function save(options={}){
   if(!active)return false;
   // Only the picker transaction may recover a held owner.
   if(held && !options.allowHeld)return false;
   if(options.periodic&&mirrorJob)return false;
   if(!options.periodic)stopMirror();
   const serial=++saveSerial;
   if(options.closing){finishReturnAdmission(false);lifecycleGeneration++;wakePaused=true;cancelBoundary();}
   const generation=lifecycleGeneration;
   const departure=options.closing&&isAway()&&!held;
   if(departure)observeLifecycle('freeze');
   if(controller.error()){
    if(options.periodic&&controller.failed())return false;
    const wasStopped=controller.failed();
    await retry();
    if(!wasStopped||controller.error()||options.closing)return false;
   }
   if(resumeAfterFailedClose&&!options.closing&&!isAway())await resumeForeground();
   if(held&&!options.allowHeld)return false;
   const owner=displayOwner,slot=controller.activeSlot(),start=monotonic();
   // A second complete evaluator stays resident after the first large save.
   // In WebView the session worker already provides checked readback and a
   // durable checkpoint. Keep that path for periodic files of every size.
   const detached=!W.Core.smallNumericCaches&&options.periodic===true&&!options.closing&&!held&&!isAway()&&!wakePaused&&
    !workerDisabled&&!pendingLifecycle.length&&!mirrorError&&!W.Core.Save.status?.()?.unsaved&&
    metrics.chars>=200000&&fullAt!==null&&start-fullAt<25000&&!!view?.saveRef;
   const stale=()=>closed||serial!==saveSerial||owner!==displayOwner||generation!==lifecycleGeneration||
    held||isAway()||controller.error()||mirrorError||W.Core.Save.status?.()?.unsaved;
   let text,viaWorker=false;
   try{
    if(detached){
     await watchSave(()=>command({type:'save',periodic:true,checkpointOnly:true,at:Date.now()}));
     if(stale())return false;
     text=await backgroundFile(serial);viaWorker=!!text;
     if(stale())return false;
    }
    if(!text){
     if(pendingLifecycle.length)await watchSave(flushLifecycle);
     if(!departure)await captureSave(options.closing?'freeze':'save',options.periodic===true&&!options.closing);
     text=await controller.exportSave();
     if(closed||slot!==controller.activeSlot()||options.periodic&&(owner!==displayOwner||serial!==saveSerial))return false;
    }
   }
   catch(e){
    if(detached&&serial!==saveSerial)return false;
    if(e.savePhase)mirrorError=e;
    if(options.closing&&!departure&&generation===lifecycleGeneration&&e.sessionPhase!=='admission')resumeAfterFailedClose=true;
    throw e;
   }
   // Keep the confirmed storage packet intact through the main write. The session
   // checkpoint is authoritative; failure here is surfaced, never called success.
   if(options.periodic&&!options.closing&&options.yieldToGesture){
    const pause=options.yieldToGesture();
    if(pause){
     await pause;
     // Manual saves, imports and departure must win over an old mirror.
     if(closed||serial!==saveSerial||owner!==displayOwner||slot!==controller.activeSlot()||
        generation!==lifecycleGeneration||held||isAway()||document.hidden||controller.error()||
        (detached&&stale()))return false;
    }
   }
   try{
    const before=monotonic();
    W.Core.Save.writePrepared(text,true,{periodic:options.periodic===true&&!options.closing});mirrorError=null;
    const background=viaWorker;
    if(!background)fullAt=start;
    metrics={chars:W.Core.Save.sourceLength(text),storedChars:text.length,savedAt:Date.now(),background,waitMs:Math.round(before-start),writeMs:Math.round(monotonic()-before)};
   }catch(e){mirrorError=e;W.Core.Save.diagnose?.('mirror',e);if(options.closing&&!departure&&generation===lifecycleGeneration)resumeAfterFailedClose=true;throw e;}
   // An admission failure never froze the owner. A successful explicit retry
   // may release its local pause, unless a newer departure now owns the gate.
   if(!options.closing&&generation===lifecycleGeneration&&!closed&&!held&&!nativeInactive&&!document.hidden&&!view?.frozen){wakePaused=false;scheduleBoundary();}
   return true;
  }
  async function exportSave({compact=false}={}){
   if(pendingLifecycle.length)await watchSave(flushLifecycle);
   await captureSave('save');
   const packet=await controller.exportSave();
   return compact?packet:W.Core.Save.expandBackup(packet);
  }
  function confirmedBackup(checkpoint){
   return {state:W.Core.State.cloneForSimulation(checkpoint.snapshot.domain),recovery:checkpoint.recovery,
    ...(checkpoint.pendingTrainingCombo?{pendingTrainingCombo:true,trainingComboPrefix:checkpoint.trainingComboPrefix}:{})};
  }
  function rescueMemory(source){
   let checkpoint;
   if(source==='checkpoint'){
    const wire=store.rescueCheckpoint();
    try{checkpoint=P().decodeFileCheckpoint(wire);}
    catch(error){
     W.Core.Save.diagnose('rescue-memory',error);
     return {dump:true,text:'{"game":"WIS-rescue-only","checkpoint":'+wire+'}'};
    }
   }else{
    const frame=controller?.view();
    if(!view||!frame||controller.activeSlot()!==frame.slot||
       displayKey!==JSON.stringify([frame.slot,frame.epoch]))throw Error('尚无已确认进度');
    checkpoint=view;
   }
   const domain=checkpoint.snapshot.domain;
   try{
    return {text:W.Core.Save.memoryText(domain,checkpoint.now,{
     rescueSource:source,offlineRecoveryOverride:checkpoint.recovery,pendingTrainingCombo:checkpoint.pendingTrainingCombo,
     trainingComboPrefix:checkpoint.trainingComboPrefix})};
   }catch(error){
    W.Core.Save.diagnose('rescue-memory',error);
    // Different game marker: a forensic dump cannot be imported as a save.
    return {dump:true,text:JSON.stringify({game:'WIS-rescue-only',source,now:checkpoint.now,
     recovery:checkpoint.recovery,pendingTrainingCombo:checkpoint.pendingTrainingCombo,
     trainingComboPrefix:checkpoint.trainingComboPrefix,domain})};
   }
  }
  function exportConfirmedSave(){
   const checkpoint=view;
   const frame=controller.view();
   if(!active||!checkpoint||!frame||controller.activeSlot()!==frame.slot||
      displayKey!==JSON.stringify([frame.slot,frame.epoch]))throw Error('尚无已确认进度');
   const backup=confirmedBackup(checkpoint);
   backup.state.lastUpdateAt=checkpoint.now;
   return W.Core.Save.checkedText(W.Core.Save.envelope(backup.state,false,{offlineRecoveryOverride:backup.recovery,pendingTrainingCombo:backup.pendingTrainingCombo,trainingComboPrefix:backup.trainingComboPrefix}));
  }
  async function beginImport(){
   if(held||releasingImport)throw Error('导入事务尚未结束');
   if(controller.error())throw Error('请先恢复当前会话再导入');
   stopMirror();held=true;finishReturnAdmission(false);lifecycleGeneration++;cancelBoundary();
   importOwnerSlot=controller.activeSlot();
   releaseEdge=null;
   try{
    if(pendingLifecycle.length)await watchSave(flushLifecycle);
    await command({type:'importHold',at:Date.now()});
    return confirmedBackup(view);
   }catch(e){
    // A stopped worker may have admitted the hold before losing its reply.
    if(!controller.failed()&&!view?.importHeld){
     held=false;importOwnerSlot=null;scheduleBoundary();
    }
    throw e;
   }
  }
  function noteImportCancellation(reason){
   if(held&&!releaseEdge)releaseEdge={type:'importRelease',at:Date.now(),reason,away:isAway()};
  }
  function observeAfterCancellation(){
   if(!releaseEdge)return;
   const type=isAway()?'freeze':'return';
   if(!pendingLifecycle.length&&releaseEdge.away===isAway())return;
   observeLifecycle(type);
  }
  function rollbackImport(reason){
   if(releasingImport)return releasingImport;
   if(!held)return Promise.resolve(false);
   noteImportCancellation(reason);
   releasingImport=releaseOriginal().finally(()=>{releasingImport=null;});
   return releasingImport;
  }
  async function releaseOriginal(){
   const slot=importRestoreSlot||importOwnerSlot;
   // The transaction may finish while the worker error is being delivered.
   await controller.idle();
   if(!slot||controller.activeSlot()!==slot)throw Error('无法确认导入前的活动存档，请保留页面');
   if(importRestoreSlot!==null||controller.failed()){
    // No coldStart: replay all previously admitted inputs, including a
    // possibly durable release, before deciding whether another is needed.
    await controller.start(slot);
    importRestoreSlot=null;
   }
   if(controller.view()?.slot!==slot||!controller.retryPresentation())throw Error('原存档尚未确认恢复');
   if(view.importHeld)await command(releaseEdge);
   if(controller.failed()||!controller.retryPresentation()||view.importHeld)throw Error('原存档仍处于导入冻结状态');
   held=false;importOwnerSlot=null;releaseEdge=null;
   if(pendingLifecycle.length){wakePaused=true;await watchSave(flushLifecycle);}
   if(isAway()&&!view.frozen)await save({closing:true});
   else if(!isAway()&&view.frozen)await resumeForeground();
   scheduleBoundary();return true;
  }
  async function finishImportedSlot(){
   held=false;importOwnerSlot=null;wakePaused=isAway();resumeAfterFailedClose=false;
   try{return {mirrorSaved:await save({closing:isAway()})};}
   catch(e){error(e);return {mirrorSaved:false};}
  }
  async function importPrepared(prepared,backup){
   if(!held)throw Error('缺少导入冻结');
   const old=controller.view().slot;
   const next=old===slotPrefix+'0'||old.startsWith(slotPrefix+'0-')?slotPrefix+'1':slotPrefix+'0';
   try{
    await controller.start(next,initial(prepared.state,prepared.offlineRecovery,true,prepared.pendingTrainingCombo,prepared.trainingComboPrefix),{replace:true,backup});
    return finishImportedSlot();
   }catch(e){
    await controller.idle();
    // A durable switch wins even if its first view/receipt was interrupted.
    const installed=controller.activeSlot();
    if(installed&&installed!==old){
     try{
      await controller.start(installed);
      if(controller.view()?.slot!==installed||!controller.retryPresentation())throw Error('新存档界面尚未恢复');
     }catch(failure){
      held=false;importOwnerSlot=null;wakePaused=isAway();
      W.Core.Save.diagnose('import-switch',e);error(failure);return {mirrorSaved:false,presentationPending:true};
     }
     return finishImportedSlot();
    }
    importRestoreSlot=old;
    try{await rollbackImport('import-failed');}
    catch(restoreError){
     const failure=Object.assign(Error('导入失败，原进度尚未确认恢复。请保留页面并重试保存。详情：'+restoreError.message),{code:'import-restore-unconfirmed'});
     W.Core.Save.diagnose('import-install',e);
     error(failure);throw failure;
    }
    throw e;
   }
  }
  let restarting=null;
  function retry(){return restart(false);}
  function restart(automatic){
   cancelAutomaticRestart();
   if(!restarting)restarting=retryOnce(automatic).finally(()=>{restarting=null;});
   return restarting;
  }
  async function retryOnce(automatic){
   if(controller?.failed()){
    await controller.restart();
    if(!controller.retryPresentation())throw Error('确认进度暂时无法显示');
    if(view.importHeld)await command({type:'importRelease',at:Date.now(),reason:'restore-failed-import',away:isAway()});
    if(pendingLifecycle.length)await flushLifecycle();
    // A live crash is not a background interval. Preserve the restored
    // tick, reserved work and speed. The next heartbeat owns elapsed time.
    else if(!automatic||isAway()||wakePaused||view.frozen){
     await command({type:isAway()?'freeze':'return',at:Date.now()});wakePaused=isAway();
    }
    if(!mirrorError&&!closed&&!controller.error())W.Core.Save.confirmExternal();
    resumeAfterFailedClose=false;return;
   }
   controller?.query();
   if(pendingLifecycle.length){await flushLifecycle();return;}
   if(resumeAfterFailedClose&&!isAway()){await resumeForeground();resumeAfterFailedClose=false;}
  }
  function recoveryCommand(method,args=[]){
   if(['pauseCatchUpByPlayer','abandonCatchUp','convertOfflineToCompensation','skipOnlineHead'].includes(method))finishReturnAdmission(false);
   return command({type:'recovery',method,args,at:Date.now()});
  }
  return Object.freeze({
   failed:()=>controller?.failed()===true,
   saveMetrics:()=>({...metrics,ackAgeMs:lastAck===null?null:Math.round(monotonic()-lastAck),
    pending:!!mirrorJob,workerDisabled,clockBusy,inflight,held}),
   retryPresentation:()=>controller?.retryPresentation(),
   balanceView,foregroundBusy,foregroundLoad,recentOnlineLoss,onlineMetrics,displayOwner:()=>displayOwner,
   recoverySuspended:()=>held||pendingLifecycle.length>0||isAway(),
   hasCheckpoint,checkpointTheme:()=>store?.activeTheme(),isAway,
   start,active:()=>active,readonly,dispatch,
   trainingCombo(times,owner){
    if(owner!==displayOwner||!active||closed||held||controller.error())return Promise.resolve(false);
    // A paused queue can carry a durable proof behind its time prefix. The
    // UI keeps ignoring locked gestures. Do not reject that saved path.
    if(blockingHandoff(view)||(view?.status?.phase==='running'&&view.status.locked))return Promise.resolve(false);
    // command() captures the controller's slot now, before the first await.
    return foregroundCommand({type:'trainingCombo',times}).then(receipt=>receipt.status==='done');
   },
   nativeActive(value){nativeInactive=!value;if(starting||!active||closed)return;if(held){observeAfterCancellation();return;}void (value?resumeForeground():save({closing:true})).catch(error);},facade:(group,original)=>W.Simulation.SessionActions.facade(group,original,dispatch),
   withManual(meta,fn){const old=manual;manual=meta;try{return fn();}finally{manual=old;}},
   requestQuote:(...args)=>active&&!held&&!busy&&!closed&&!view?.status?.locked&&controller?.requestQuote?.(...args)||null,
   busy:()=>busy>0||held,view:()=>view,recentIncome,save,exportSave,exportConfirmedSave,rescueMemory,rescueSave:()=>store.rescueSave(),beginImport,noteImportCancellation,rollbackImport,importPrepared,
   setDevSpeed:value=>foregroundCommand({type:'devSpeed',value}),
   resumeAfterExitFailure:()=>view?.frozen&&wakePaused?resumeForeground():Promise.resolve(),
   preferenceReceipt:(key,value)=>foregroundCommand({type:'preference',key,value}),
   preference:(key,value)=>foregroundCommand({type:'preference',key,value}).then(receipt=>receipt.status==='done'?value:false),
   rebirth:options=>dispatch({type:'rebirth',options}),cancel,
   recovery:recoveryCommand,status:()=>view?.status||{phase:'idle',locked:false},
   subscribe(fn){subscribers.add(fn);return ()=>subscribers.delete(fn);},
   retry,
   close(){closed=true;cancelAutomaticRestart();stopBalanceWindow();stopMirror();finishReturnAdmission(false);decodeConfirmed=null;lifecycleGeneration++;cancelBoundary();window.clearInterval(timer);window.clearInterval(watchdog);controller?.close();store?.close();releaseLock?.();}
  });
 }
 W.Simulation.SessionClient=Object.freeze({create});
}(window.WIS));
