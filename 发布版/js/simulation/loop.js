(function defineSimulationLoop(WIS) {
  'use strict';
  const clockAndDisplayKeys=new Set(['timeLedger','lastUpdateAt','discardedElapsedSeconds','discardedRunElapsed','theme','hideUnlockedAchievements','hideCompletedChallenges','hideUnlockedUpgrades','hideUnlockedInfinityUpgrades','hideUnlockedImmortalAbilities','hideUnlockedImmortalRealms','hideMaxedMartialAbilities','autoCloseOfflineDialogEnabled','offlineRewardMode','convertFailedOffline','buttonConfirmationEnabled','challengeConfirmationEnabled','disableAutoOnCultivationReset','askOfflineReward']);
  function onlineFailureKey(state){
    const {core,powerSystem,cultivation,meta}=state;
    return JSON.stringify({core,powerSystem,cultivation,meta},(key,value)=>clockAndDisplayKeys.has(key)?undefined:value);
  }
  function committedRateIdentity(state,owner){
    // Ring and Daluo can run alongside a normal challenge. Daluo also locks a specific cultivation path.
    const systems=state.cultivation?.systems,science=systems?.science;
    return [owner,!!science?.replay,!!science?.trial,!!systems?.adventurer?.heartRun,!!systems?.mystic?.reading,systems?.mystic?.trial,state.powerSystem.active,...WIS.Core.Registries.activeCultivationIds(state),state.activeChallenge,
      WIS.Meta.Infinity.isChallengeActive(state,'infinityRing'),WIS.Meta.Infinity.get(state).daluoPath];
  }
  // Old worker payloads had no reason tag. Only use the legacy label for those.
  function paymentFailure(error){
    return error?.code==='closed-form-batch'&&(error.reason==='payment-proof'||
      (error.reason==null&&/^Published count exceeds funding\b/.test(error.message)));
  }
  WIS.Simulation.Loop=Object.freeze({paymentFailure,onlineFailureKey,committedRateIdentity,create(context){
    const {getState,offline,requestRender,flushRender,saveState,effectiveDevSpeed,isInitialLoadComplete}=context;
    // Capture once at registration. Queued rows retain their original game/clock ratio.
    const gameSpeed=()=>effectiveDevSpeed()*(WIS.Cultivation?.RealityModel?.speed(getState())??1);
    const epsilon=context.epsilon;
    let nativeHidden=false;
    const isHidden=()=>document.hidden||nativeHidden;
    function setNativeAppActive(active){nativeHidden=!active;handleVisibilityChange();}
    let lastTickAt=Date.now(),started=false,preparingSave=false;
    let onlineAccumulator=0,stepping=false,firstOnlineSettlementNotified=false;
    let importHold=null,importHoldSequence=0;
    let continuationHandle=null,schedulerGeneration=0;
    let manualQi=null;
    let deferredAction=null,queuedAction=null;
    // Number of FIFO rows registered before the earned gesture. New time may
    // merge with its own suffix but cannot merge into the sealed prefix.
    let trainingPrefix=null;
    function takeHead(){
      if(trainingPrefix>0)trainingPrefix--;
      return onlineIntervals.shift();
    }
    function setTrainingPrefix(count){
      if(count===undefined)parkTrailingDiscard();
      const length=count===undefined?onlineIntervals.length:count;
      if(length!==null&&(!Number.isSafeInteger(length)||length<0||length>onlineIntervals.length))throw Error('无效的连击结算边界');
      trainingPrefix=length;
      if(length>0)scheduleOnlineContinuation();
    }
    let insideActionBoundary=false;
    let onlineWork=null,onlineFailure=null,publishedSinceRender=false;
    // Session-only allowance for real foreground pulses while a restored
    // imprint posting owns the first candidate. Never synthesize time or
    // reclassify a discard. The regular FIFO owns every admitted second.
    let imprintWait=null,imprintWaitIssued=false;
    // Session-only counters. Registration counts new arrivals, never replayed
    // rows. A parked discard is already counted and must not be counted twice.
    const timing={registeredClock:0,committedClock:0,discardedClock:0,lateStarts:0,
      commits:0,firstDispatchMs:0,workMs:0,maxWorkMs:0,dispatchMs:0,commitMs:0,preparationMs:0,quoteMs:0,creditMs:0};
    // Diagnostics are deliberately outside the ledger and the replay snapshot.
    // Keep the first 30 seconds after the first foreground arrival, even when
    // emergency export happens after the rolling minute has moved on.
    Object.assign(timing,{lossBusy:0,lossRecovery:0,lossBarrier:0,lossIdle:0,
      maxSliceMs:0,maxArrivalMs:0});
    const recentWork=[];
    let startupAt=null,startup=null,workIndex=0,distribution=null;
    function sampleStartup(){
      if(startupAt===null)return;
      const elapsedMs=monotonicNow()-startupAt;
      if(elapsedMs<=30000)startup={elapsedMs,...timing};
    }
    function recordWork(cost){
      recentWork[workIndex]=cost;
      workIndex=(workIndex+1)%120;
      distribution=null;
    }
    function onlineTiming(){
      if(!distribution){
        const sorted=recentWork.slice().sort((a,b)=>a-b);
        const percentile=p=>sorted[Math.ceil(sorted.length*p)-1]??0;
        distribution={workSampleCount:sorted.length,workP50Ms:percentile(.5),workP95Ms:percentile(.95)};
      }
      return {...timing,...distribution,receiptSeconds:committedRates?.seconds??0,startup:startup&&{...startup}};
    }
    let discardFailure=null,timeoutFailures=0,lastOnlineFailure=null;
    // Only a same-build checkpoint may re-arm a stopped reservation. Exported diagnostics never pause imports.
    function rememberFailure(stage,error,retryDelayMs=0,noProgressMs=null,detail=null){
      lastOnlineFailure={stage,at:lastTickAt,code:String(error?.code||'online-settlement-failed').slice(0,80),
        message:String(error?.message||'').slice(0,240),retryDelayMs,
        ...detail,
        ...(error?.capacityReason?{capacityReason:String(error.capacityReason).slice(0,80)}:{}),
        ...(Number.isFinite(noProgressMs)?{noProgressMs:Math.floor(noProgressMs)}:{})};
    }
    const limit=WIS.Simulation.SettlementLimit,clockMath=WIS.Simulation.SettlementClock;
    const bounded=!!limit&&WIS.Core.Config?.saveVersion>=76&&typeof context.commitDiscard==='function';
    const copyInterval=p=>({...p,source:p.source||'online'});
    let onlineIntervals=(getState().core.runtime.timeLedger.pendingContinuousTime||[]).map(copyInterval);
    onlineAccumulator=onlineIntervals.reduce((n,p)=>clockMath.add(n,p.source==='online'?p.clock:0),0);
    const phaseSeconds=context.simulationStepSeconds||WIS.Core.Config.fixedSettlement.discreteCadenceSeconds;
    const maxSteps=context.maxOnlineStepsPerFrame||8;
    const requestedBudget=Number(context.onlineSliceBudgetMs);
    const onlineSliceBudgetMs=Number.isFinite(requestedBudget)&&requestedBudget>0?requestedBudget:12;
    let tickRemaining=0;
    const ledger=()=>getState().core.runtime.timeLedger;
    const monotonicNow=()=>window.performance?.now?window.performance.now():Date.now();
    const onlineWatchdogNow=context.onlineWatchdogNow||monotonicNow;
    // Rates describe an installed settlement. Effect scratch rates may be cleared by save or action work.
    let committedRates=null,lastRatePresentation=null;
    // A checkpoint can commit several ticks. Only send the earlier net
    // samples as volatile telemetry; the last is in the published view.
    const batchReadings=[];
    function takeReadings(){
      const tail=batchReadings.pop();
      if(!tail||!batchReadings.length)return;
      const list=batchReadings.splice(0);
      if(tail.receipt!==committedRates||tail.receipt.at===-Infinity)return;
      const end=monotonicNow();
      return list.map(({receipt:r,paid,lost})=>({
        age:Math.max(0,end-r.at),seconds:r.seconds,partial:!!r.partial,paid,lost,
        rates:r.rates,net:r.net
      }));
    }
    const rateIdentity=()=>context.rateIdentity?.()||[getState()];
    const sameRateIdentity=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);
    const highOrder=()=>String(getState().meta?.highMultiverse?.order??3);
    const grahamOrder=()=>String(getState().meta?.bigNumbers?.gIndex??0);
    const extraRateKeys=['token','fractal1','fractal2','fractal3','fractal4','fractal5','graham','construction',
      'hm','trialN','trialB','trialH','growth','divinity','silverSea','infinityPoints',
      ...Array.from({length:8},(_,i)=>['mystic'+i,'mysticPrivate'+i]).flat()];
    // The persisted phase can cover five payments. Only merge fragments of
    // a single payment, including a cut restored from a session checkpoint.
    function partialIncome(remaining){
      if(!(remaining>epsilon))return false;
      const rt=getState().core.runtime;
      return !clockMath.liveIncome(rt)||
        clockMath.incomeRemaining(remaining,rt)+epsilon<WIS.Core.Config.fixedSettlement.discreteCadenceSeconds;
    }
    function sealedChanges(row){
      if(!row)return undefined;
      const copy={};
      for(const [key,words] of Object.entries(row))copy[key]=Object.freeze(words.slice());
      return Object.freeze(copy);
    }
    function publishCommittedRates(result,identity,source) {
      if(!sameRateIdentity(identity,rateIdentity())){committedRates=null;return;}
      if(!(result?.processedSeconds>0)||!result.resourceGains)return;
      const B=WIS.Core.BigNum,rates={},order=highOrder(),graham=grahamOrder();
      // Compensation and other boundaries can commit multiple pieces of the
      // same beat. Sum amounts and time, never average the displayed rates.
      const previous=committedRates;
      // An automatic rank change affects its own unit only. The other
      // resources and fees still belong to the entire split payment.
      const partial=previous?.partial&&previous.source===source&&sameRateIdentity(previous.identity,identity)
        ?previous.partial:null;
      let seconds=result.processedSeconds,gains=result.resourceGains,spent=result.flow?.spent;
      let withCarry=result.flow?.withCarry,beforeCarry=result.flow?.beforeCarry;
      let uncredited=result.flow?.uncredited,changes=result.flow?.changes,changeTerms=result.flow?.changeTerms;
      function combined(a,b){
        if(!a)return b;
        if(!b)return a;
        const row={...a};
        for(const k of Object.keys(b))row[k]=row[k]==null?b[k]:B.add(row[k],b[k]);
        return row;
      }
      // Do not let a presentation failure roll back installed game time.
      try{
        gains=combined(gains,result.flow?.added);
        if(partial){
          seconds=clockMath.add(partial.seconds,seconds);
          if(partial.changes||changes){
            const delta=(net,income,fees,key)=>net?.[key]??B.sub(income[key]??0,fees?.[key]??0);
            const merged={};
            for(const key of Object.keys({...partial.changes,...changes}))
              merged[key]=B.add(delta(partial.changes,partial.gains,partial.spent,key),delta(changes,gains,spent,key));
            changes=merged;
          }
          if(partial.changeTerms||changeTerms){
            if(!changes)changes={};
            changeTerms=WIS.Simulation.RateReceipts.joinChanges(partial,{gains,spent,changeTerms},changes);
          }
          gains=combined(partial.gains,gains);
          spent=combined(partial.spent,spent);
          uncredited=combined(partial.uncredited,uncredited);
          withCarry=combined(partial.withCarry,withCarry);
          beforeCarry=combined(partial.beforeCarry,beforeCarry);
        }
        const changed=result.changedRateUnits||(partial&&previous.order!==order?['highMultiverseCoefficient']:null);
        if(changed){
          const keepCurrent=row=>{
            if(!row)return row;
            const next={...row};
            for(const key of changed)delete next[key];
            return next;
          };
          gains=keepCurrent(gains);spent=keepCurrent(spent);
          withCarry=keepCurrent(withCarry);beforeCarry=keepCurrent(beforeCarry);
          uncredited=keepCurrent(uncredited);changes=keepCurrent(changes);changeTerms=keepCurrent(changeTerms);
        }
      }catch(_){committedRates=null;return;}
      for(const [key,gain] of Object.entries(gains))try{
        const value=B.div(gain,seconds);
        if(B.isFiniteBN(value)&&B.gte(value,0))rates[key+'PerSecond']=value;
      }catch(_){}
      let theoretical;
      if(uncredited||withCarry){
        theoretical={};
        for(const key of Object.keys({...uncredited,...withCarry})){
          const field=key+'PerSecond';
          let total=gains[key]??B.ZERO;
          if(withCarry?.[key]!=null){
            const other=B.max(B.ZERO,B.sub(total,withCarry[key]));
            total=B.add(other,beforeCarry?.[key]??B.ZERO);
          }
          if(uncredited?.[key]!=null)total=B.add(total,uncredited[key]);
          const rate=B.div(total,seconds);
          if(B.isFiniteBN(rate)&&B.gte(rate,0)&&!B.eq(rate,rates[field]??B.ZERO))theoretical[field]=rate;
        }
        Object.freeze(theoretical);
      }
      let consumed,net;
      if(spent){
        consumed={};net={};
        for(const key of Object.keys(spent))try{
          const field=key+'PerSecond',cost=B.div(spent[key],seconds);
          if(!B.isFiniteBN(cost)||!B.gt(cost,0))continue;
          const delta=B.div(changes?.[key]??B.sub(gains[key]??B.ZERO,spent[key]),seconds);
          if(!B.isFiniteBN(delta))continue;
          if(rates[field]==null)rates[field]=B.ZERO;
          consumed[field]=cost;net[field]=delta;
        }catch(_){}
        Object.freeze(consumed);Object.freeze(net);
      }
      committedRates={identity,source,seconds,rates:Object.freeze(rates),consumed,net,theoretical,order,graham,at:monotonicNow(),
        partial:source==='online'&&partialIncome(result.logicalTickRemaining)?{gains,spent,uncredited,withCarry,beforeCarry,changes,changeTerms:sealedChanges(changeTerms),seconds}:null};
    }
    function markActionRatesHistorical() {
      batchReadings.length=0;
      if(!committedRates)return;
      if(!sameRateIdentity(committedRates.identity,rateIdentity())){committedRates=null;return;}
      committedRates.at=-Infinity;
      committedRates.partial=null;
      // Promotion changes a unit, not the owner of the other balances.
      function invalidate(field){
        for(const key of ['rates','consumed','net','theoretical'])if(committedRates[key]?.[field]!=null){
          const copy={...committedRates[key]};delete copy[field];committedRates[key]=Object.freeze(copy);
        }
      }
      if(committedRates.order!==highOrder())invalidate('highMultiverseCoefficientPerSecond');
      if(committedRates.graham!==grahamOrder())invalidate('grahamPerSecond');
    }
    function getCommittedRates() {
      const current=committedRates&&sameRateIdentity(committedRates.identity,rateIdentity());
      return {rates:current?committedRates.rates:null,
        ...(current&&committedRates.partial?{partialSeconds:committedRates.partial.seconds}:{}),
        ...(current&&committedRates.partial?.changeTerms?{partialChangeTerms:committedRates.partial.changeTerms}:{}),
        ...(current&&committedRates.theoretical?{theoretical:committedRates.theoretical}:{}),
        ...(current&&committedRates.consumed?{consumed:committedRates.consumed,net:committedRates.net}:{}),source:current?committedRates.source:null,
        stale:!!current&&monotonicNow()-committedRates.at>2000,
        stopped:!!onlineFailure||!!discardFailure};
    }
    let continuationChannel=null,channelTask=null,channelSequence=0n,channelDisabled=false,lastTimerTaskAt=monotonicNow();
    function closeContinuationChannel(){const channel=continuationChannel;continuationChannel=null;channelTask=null;channel?.port1.close?.();channel?.port2.close?.();}
    function queueOnlineTask(callback){
      if(!WIS.Core.Amount?.enabled()||(!context.postOnlineTask&&typeof window.MessageChannel!=='function')||channelDisabled)return window.setTimeout(callback,0);
      const now=monotonicNow();
      // Give the first queued input slice the worker's FIFO task source.
      // Subsequent slices still yield to timers, including save and lifecycle work.
      const input=queuedAction || deferredAction;
      const firstInputSlice=input && context.postOnlineTask && !input.posted;
      if(firstInputSlice)input.posted=true;
      if(!firstInputSlice && now-lastTimerTaskAt>=100){
        lastTimerTaskAt=now;
        if(context.postOnlineTask&&queuedAction)
          return context.postOnlineTask(callback,true);
        return window.setTimeout(callback,0);
      }
      try{
        if(context.postOnlineTask)return context.postOnlineTask(callback);
        if(!continuationChannel){const channel=new window.MessageChannel();continuationChannel=channel;channel.port1.onmessage=({data})=>{
          if(continuationChannel!==channel||channelTask?.id!==data)return;
          const run=channelTask.callback;channelTask=null;channel.port1.unref?.();channel.port2.unref?.();run();
        };channel.port1.unref?.();channel.port2.unref?.();}
        const id=String(++channelSequence);channelTask={id,callback};continuationChannel.port1.ref?.();continuationChannel.port2.ref?.();continuationChannel.port2.postMessage(id);return {kind:'quantity-message-task',id};
      }catch(error){closeContinuationChannel();channelDisabled=true;lastTimerTaskAt=now;return window.setTimeout(callback,0);}
    }

    function writeLedger(fields){getState().core.runtime.timeLedger={...ledger(),...fields};}
    function syncPendingLedger(){writeLedger({pendingContinuousTime:onlineIntervals.map(p=>({...p}))});}
    const backgroundAllowed=()=>WIS.Core.Save.sessionPolicy?.().backgroundAccrualAllowed !== false;
    const ready=()=>context.isStateReady?context.isStateReady():isInitialLoadComplete();
    function cancelOnlineContinuation(){
      if(continuationHandle!==null){if(continuationHandle?.kind!=='quantity-message-task')window.clearTimeout(continuationHandle);continuationHandle=null;}closeContinuationChannel();
    }
    function cancelQiWork(){manualQi=null;context.invalidateDeferredQi?.();}
    function cancelDeferredAction(reason='cancelled'){
      if(queuedAction){
        const pending=queuedAction;queuedAction=null;pending.unsubscribe?.();
        // No action committed. The input no longer owns a cut in the FIFO.
        if(trainingPrefix===null&&joinOnline(onlineIntervals.indexOf(pending.barrier)))syncPendingLedger();
        pending.cancelled?.(reason);return true;
      }
      const owner=deferredAction;if(!owner)return false;
      deferredAction=null;detachOnlineReady(owner);
      try{owner.job.cancel?.(reason);}finally{owner.resolve(false);}
      return true;
    }
    function detachOnlineReady(owner){
      const unsubscribe=owner?.unsubscribe;if(owner)owner.unsubscribe=null;
      // Listener cleanup must not turn an already installed settlement into an
      // apparent failure before its confirmed time is debited below.
      try{unsubscribe?.();}catch(_){}
    }
    function cancelOnlineWork(abort=false){imprintWait=null;const owner=onlineWork;onlineWork=null;detachOnlineReady(owner);if(abort&&owner?.job.abort)owner.job.abort();else owner?.job.close?.();}
    function watchOnlineReady(owner){
      if(typeof owner.job.onReady!=='function')return;
      const unsubscribe=owner.job.onReady(()=>{
        if(onlineWork!==owner||owner.generation!==schedulerGeneration||owner.job.waiting?.()===true)return;
        // Remote messages only wake the ordinary host scheduler. Installation
        // still belongs to a later drain, with all existing guards and debit rules.
        scheduleOnlineContinuation();
      });
      if(typeof unsubscribe==='function')owner.unsubscribe=unsubscribe;
    }
    function onlineInputKey(){return (context.onlineFailureKey||context.onlineStateKey)?.(getState());}
    function failureStillCurrent(){if(!onlineFailure)return false;if(onlineFailure.key!==onlineInputKey()){onlineFailure=null;timeoutFailures=0;lastOnlineFailure=null;return false;}if(onlineFailure.retryAt!==undefined&&monotonicNow()>=onlineFailure.retryAt){onlineFailure=null;return false;}return true;}
    const partCount=()=>onlineIntervals.length+Number(!!ledger().pendingDiscard);
    // Leave space for a change of compensation eligibility and a lifecycle boundary.
    // Every accepted rate change keeps its original clock; new rates can wait.
    const canChangeForegroundSpeed=()=>!bounded||partCount()<limit.maxForegroundParts-6;
    const discardSpeed=part=>part.speed??part.game/part.clock;
    const hasDiscardBarrier=()=>!!ledger().pendingDiscard||onlineIntervals.some(p=>p.source==='discard');
    function parkTrailingDiscard(){
      const pending=ledger().pendingDiscard;
      // A restored legacy loss belongs before the first frozen offline payout.
      // Recovery owns that boundary while new foreground time joins its own FIFO.
      if(!pending||offline.getPendingCatchUpSeconds?.()>epsilon||offline.isCatchUpInProgress?.())return;
      onlineIntervals.push({source:'discard',...pending});
      writeLedger({version:2,pendingDiscard:null,pendingContinuousTime:onlineIntervals.map(copyInterval)});
    }
    function flushDiscardEffects(){
      // A manual candidate owns gameplay inputs; keep only ledger metadata pending.
      if(!bounded||deferredAction||onlineWork||discardFailure)return !discardFailure;
      // Recovery commits this metadata at its FIFO barrier, after the online prefix.
      if(offline.getPendingCatchUpSeconds?.()>epsilon||offline.isCatchUpInProgress?.())return true;
      try{
        while(trainingPrefix!==0&&(!queuedAction||onlineIntervals.includes(queuedAction.barrier))&&
              (onlineIntervals[0]?.source==='discard'||(!onlineIntervals.length&&ledger().pendingDiscard))){
          const marker=onlineIntervals[0],tail=ledger().pendingDiscard,pending=marker||tail;
          if(context.commitDiscard([{source:'online',clock:pending.clock,speed:pending.game/pending.clock,compensationEligible:pending.compensationEligible===true}],pending.reason)===false)throw Error('舍弃时间未提交');
          if(marker){takeHead();writeLedger({pendingDiscard:tail,pendingContinuousTime:onlineIntervals.map(p=>({...p}))});}
          else writeLedger({pendingDiscard:null});
          if(lastOnlineFailure?.stage==='discard')lastOnlineFailure=null;
          publishedSinceRender=true;
        }
        return true;
      }catch(error){discardFailure=error;rememberFailure('discard',error);if(queuedAction)cancelDeferredAction('discard-checkpoint-failed');context.onOnlineSettlementError?.(error);return false;}
    }
    function stopFailedWork(error,noProgressMs=null,abort=true){
      const detail=limit?.describe?.(onlineWork?.job);
      cancelOnlineWork(abort);
      if(queuedAction)cancelDeferredAction('online-settlement-failed');
      syncPendingLedger();
      onlineFailure={key:onlineInputKey(),code:error?.code||'online-settlement-failed'};
      const retryDelayMs=error?.code==='online-candidate-timeout'&&timeoutFailures<3?1000*2**timeoutFailures++:0;
      if(retryDelayMs)onlineFailure.retryAt=monotonicNow()+retryDelayMs;
      const payment=paymentFailure(error);
      rememberFailure('candidate',error,retryDelayMs,noProgressMs,payment?
        {...detail,phase:'payment-proof',eventCommitted:false,build:WIS.Core.Build.buildId,automaticRetry:false}:{...detail,build:WIS.Core.Build?.buildId,automaticRetry:retryDelayMs>0});
      context.onOnlineSettlementError?.(error,'candidate',retryDelayMs);
    }
    function retryOnlineSettlement(){
      if(!(onlineFailure||discardFailure)||deferredActionBlocked()||deferredAction||queuedAction||manualQi)return false;
      onlineFailure=null;discardFailure=null;timeoutFailures=0;
      if(!flushDiscardEffects())return false;
      scheduleOnlineContinuation();return true;
    }
    function inspectOnlineTimeout(){
      if(!bounded||!onlineWork)return;
      // A completed remote result may have waited behind a busy main thread.
      // Its input is still validated at installation; it is not a stalled job.
      if(typeof onlineWork.job.isReady!=='function'&&onlineWork.job.waiting?.()===false)return;
      // Only persisted arithmetic cursors/phases count. A queued timer or empty
      // poll cannot extend this deadline. Remote workers own their silence watchdog.
      // A local Step can only progress inside advance(). Host turns between
      // slices (paint, scheduling or journal waits) are not stalled arithmetic.
      const owner=onlineWork,elapsed=owner.job.elapsedWorkMs?.();
      const now=onlineWatchdogNow(),progress=owner.job.progress?.();
      if(limit.advanced(progress,owner.progress)){
        owner.progress=progress;owner.lastProgressAt=now;owner.workAtProgress=elapsed;
      }
      if(owner.job.isReady?.()||owner.job.ownsTimeout?.())return;
      const work=elapsed-(owner.workAtProgress??0);
      // Sampling work never resets the arithmetic budget. If the local
      // clock itself stops, also enforce the original silence deadline.
      const sinceProgress=owner.lastProgressAt??owner.startedAt;
      let stalledMs=now-sinceProgress;
      if(Number.isFinite(work)&&work>0){
        if(elapsed>(owner.lastSample??0)){owner.lastSample=elapsed;owner.lastSampleAt=now;}
        stalledMs=Math.max(work,now-Math.max(sinceProgress,owner.lastSampleAt??sinceProgress));
      }
      // A local iterator cannot advance until it gets a host turn. Reclaim
      // its undelivered wake once, retaining the same FIFO owner. An empty
      // advance or a second missed turn still hits the normal watchdog.
      if(stalledMs>=limit.candidateTimeoutMs&&owner.job.localSlices===true&&
         !owner.dispatched&&!owner.reawakened&&elapsed===0){
        owner.reawakened=true;owner.lastProgressAt=now;timing.lateStarts++;
        cancelOnlineContinuation();return;
      }
      if(stalledMs>=limit.candidateTimeoutMs)
        stopFailedWork(Object.assign(Error('在线计算暂时无进展，将自动重试'),{code:'online-candidate-timeout'}),stalledMs);
    }
    function beforePlayerAction({deferOnline=false}={}){
      if(deferredAction||queuedAction||discardFailure)return false;
      if(deferOnline||insideActionBoundary||!bounded)return true;
      return !onlineWork&&onlineAccumulator<=epsilon&&flushDiscardEffects()&&!hasDiscardBarrier();
    }
    function invalidateOnlineScheduler(){cancelOnlineWork();if(!bounded)onlineFailure=null;schedulerGeneration++;cancelOnlineContinuation();cancelQiWork();cancelDeferredAction('scheduler-invalidated');}
    function deferredActionBlocked(status=offline.getCatchUpStatus(),waitForHistory=false){
      if(stepping||importHold||isHidden()||!ready()||ledger().awaySince!==null||
         status.awaitingStart===true&&status.presentation==='blocking')return true;
      // Only the historical recovery owner's clock can be waited on. The
      // ordinary lifecycle, transaction and player-control gates apply first.
      if(waitForHistory)return status.historicalOnlinePending!==true||status.locked===true;
      return onlineBlocked(status);
    }
    // Seal the exact input prefix. Later equal-speed ticks start a successor
    // row, so the operation cannot move behind a clock which arrived after it.
    function requestActionBoundary(callback,cancelled,{afterPrefixCommit=false,waitForHistory=false,cadencePreference=false,order=null}={}){
      if(typeof callback!=='function'||deferredAction||queuedAction||manualQi||context.hasDeferredQi?.()||
         deferredActionBlocked(offline.getCatchUpStatus(),waitForHistory)||discardFailure||failureStillCurrent())return false;
      if(insideActionBoundary){callback();return true;}
      if(onlineIntervals.some(part=>part.source==='offline'))return false;
      if(bounded&&ledger().pendingDiscard)parkTrailingDiscard();
      dropEmptyOnlineHeads();
      if(!onlineIntervals.length&&!waitForHistory){callback();return true;}
      const pending=queuedAction={barrier:onlineIntervals[onlineIntervals.length-1],callback,cancelled,afterPrefixCommit,waitForHistory,cadencePreference,order};
      if(waitForHistory){
        // Recovery keeps its current owner. Bind the click to the last foreground
        // row already earned, even when no such row exists yet.
        pending.unsubscribe=offline.subscribeCatchUpStatus(status=>{
          if(queuedAction!==pending || status.historicalOnlinePending)return;
          if(status.phase==='running' && status.pendingGameSeconds<=epsilon)return;
          if(status.phase!=='completed'||status.pendingGameSeconds>epsilon){cancelDeferredAction('recovery-interrupted');return;}
          pending.unsubscribe?.();
          pending.waitForHistory=false;
          scheduleOnlineContinuation();
        });
      }
      scheduleOnlineContinuation();return true;
    }
    function requestDeferredAction(factory,{waitForHistory=false,order=null}={}){
      if(!bounded){
        if(deferredAction||queuedAction||manualQi||context.hasDeferredQi?.()||deferredActionBlocked()||discardFailure||failureStillCurrent())return Promise.resolve(false);
        cancelOnlineWork();cancelOnlineContinuation();return beginDeferredAction(factory);
      }
      // A prebuilt job already captured its input; it cannot cross older clock.
      if(typeof factory!=='function'&&!insideActionBoundary&&(onlineWork||onlineAccumulator>epsilon||hasDiscardBarrier()))return Promise.resolve(false);
      return new Promise((resolve,reject)=>{
        const accepted=requestActionBoundary(()=>{
          beginDeferredAction(factory).then(resolve,reject);
        },()=>resolve(false),{waitForHistory,order});
        if(!accepted)resolve(false);
      });
    }
    function beginDeferredAction(factory){
      const original=getState(),generation=schedulerGeneration;
      let job;
      try{job=typeof factory==='function'?factory(original):factory;
        if(job===false)return Promise.resolve(false);
        if(!job||typeof job.advance!=='function'||typeof job.commit!=='function')throw Error('动作工作接口无效');
      }catch(error){return Promise.reject(error);}
      return new Promise((resolve,reject)=>{
        const owner=deferredAction={job,original,generation,resolve,reject};
        owner.unsubscribe=job.onReady?.(()=>{if(deferredAction===owner&&owner.generation===schedulerGeneration)scheduleOnlineContinuation();});
        // The first slice also belongs to a later host task. The requesting UI
        // can show its pending state before any expensive candidate work starts.
        scheduleOnlineContinuation();
      });
    }
    function extendOnline(head,next){
      if(head?.source!=='online'||next?.source!=='online'||head.speed!==next.speed||head.legacyPricing!==next.legacyPricing||head.halfSecondPricing!==next.halfSecondPricing||
          head.compensationEligible!==next.compensationEligible)return false;
      head.clock=clockMath.add(head.clock,next.clock);
      return true;
    }
    function joinOnline(index){
      if(!extendOnline(onlineIntervals[index],onlineIntervals[index+1]))return false;
      onlineIntervals.splice(index+1,1);
      return true;
    }
    // Check only the time sealed by this input. A later heartbeat can append
    // overload behind the cut, but cannot change the action's earned time.
    function hasActionPrefix(){
      if(!queuedAction||queuedAction.waitForHistory||deferredAction||manualQi||
         trainingPrefix!==null||ledger().pendingDiscard||discardFailure||
         onlineFailure||onlineBlocked())return false;
      for(const part of onlineIntervals){
        if(part.source!=='online')return false;
        if(part===queuedAction.barrier)break;
      }
      return true;
    }
    function admitQueuedAction(){
      const pending=queuedAction;if(!pending)return;
      if(deferredActionBlocked()||discardFailure||failureStillCurrent()){cancelDeferredAction('admission-invalidated');return;}
      if(onlineIntervals.includes(pending.barrier)){
        // A cadence preference must follow every already-earned full beat,
        // but a tap inside the next beat must not price a new income sample.
        const head=onlineIntervals[0];
        if(!pending.cadencePreference||onlineWork||trainingPrefix!==null||
            head!==pending.barrier||head.source!=='online'||
            clockMath.multiply(head.clock,head.speed)+epsilon>=currentIncome())return;
        // An intervening heartbeat may have appended an identical successor
        // while this command held its barrier. Remove only that artificial cut.
        if(joinOnline(0))syncPendingLedger();
      }
      queuedAction=null;insideActionBoundary=true;
      try{pending.callback();}finally{insideActionBoundary=false;}
    }
    function advanceDeferredAction(){
      const owner=deferredAction;
      if(!owner)return false;
      try{
        if(owner.original!==getState()||owner.generation!==schedulerGeneration||owner.job.valid?.()===false){cancelDeferredAction('stale-action');return false;}
        if(!owner.job.advance(monotonicNow()+3).done)return false;
        if(owner.original!==getState()||owner.job.valid?.()===false){cancelDeferredAction('stale-action');return false;}
        // Resolve only after an atomic candidate commit. No registered clock is
        // consumed by the action owner; the ordinary ledger drain follows later.
        const value=owner.job.commit();deferredAction=null;detachOnlineReady(owner);owner.resolve(value);
        return true;
      }catch(error){
        deferredAction=null;detachOnlineReady(owner);
        try{owner.job.cancel?.('action-failed');}finally{owner.reject(error);}
        return false;
      }
    }

    function advanceManualQi(){const job=manualQi,I=WIS.Cultivation.ImmortalLogic;if(job.original!==getState()||job.generation!==schedulerGeneration||job.key!==I.qiBatchStateKey(getState())){manualQi=null;return false;}try{job.value=I.advanceQiLayersBatch(job.shouldRender);manualQi=null;return true;}catch(error){manualQi=null;throw error;}}
    function requestQiBatch(shouldRender=true){
      // Manual and automatic work share the same owner; repeated clicks do not
      // queue purchases or steal another slice from a pending automatic step.
      if(deferredAction||queuedAction||manualQi||context.hasDeferredQi?.()||importHold||isHidden()||!isInitialLoadComplete()||onlineBlocked())return 0;
      const job={original:getState(),generation:schedulerGeneration,
        key:WIS.Cultivation.ImmortalLogic.qiBatchStateKey(getState()),shouldRender,value:0};
      cancelOnlineWork();manualQi=job;processOnline();return job.value;
    }
    function setLastTickAt(value){
      lastTickAt=Number.isFinite(Number(value))?Math.max(0,Number(value)):Date.now();
      // Explicitly ending a frozen interval must persist the same new online
      // origin. Otherwise a completed recovery checkpoint replays that wait.
      // A hidden interval still belongs to registerReturn and stays untouched.
      if(ledger().awaySince===null)writeLedger({boundaryAt:Math.max(ledger().boundaryAt||0,lastTickAt)});
    }
    function rebaseClock(now){
      const p=ledger();
      lastTickAt=now;
      if(importHold)importHold.startedAt=now;
      // Only timestamps move. Registered intervals and discard debt still
      // belong to the same simulation and must be settled in their old order.
      writeLedger({awaySince:p.awaySince===null?null:now,registeredUntil:now,boundaryAt:now});
    }
    function resetAccumulators({preservePending=false}={}){
      committedRates=null;
      invalidateOnlineScheduler();discardFailure=null;
      const pending=preservePending ? (ledger().pendingContinuousTime||[]).map(copyInterval) : [];
      lastTickAt=Date.now();onlineIntervals=pending;
      if(trainingPrefix!==null)trainingPrefix=Math.min(trainingPrefix,pending.length);
      onlineAccumulator=onlineIntervals.reduce((n,p)=>clockMath.add(n,p.source==='online'?p.clock:0),0);tickRemaining=0;
      writeLedger({pendingContinuousTime:pending});
    }
    function checkpointRates(view,remaining) {
      if (!view?.rates) return null;
      // Checkpoints written before recovery published samples contained only online rates.
      const source = view.source === undefined ? 'online' : view.source;
      if (source !== 'online' && source !== 'offline') return null;
      const rates = {}, B = WIS.Core.BigNum;
      let consumed,net,theoretical;
      // Preserve the published field order for the checkpoint codec. Only
      // known currencies may enter a resumed display sample.
      const allowed=new Set([...WIS.Simulation.ResourceGroups.keys,...extraRateKeys].map(key=>key+'PerSecond'));
      const seconds=view.partialSeconds;
      const partial=source==='online'&&Number.isFinite(seconds)&&seconds>0&&partialIncome(remaining)&&
        seconds+remaining<=phaseSeconds+epsilon?{seconds,gains:{},spent:null}:null;
      for(const field of Object.keys(view.rates)){
        if(!allowed.has(field))continue;
        const key=field.slice(0,-'PerSecond'.length);
        const value = B.parseFinite(view.rates[field]);
        if (value==null || !B.gte(value,0))continue;
        rates[field]=value;
        if(partial)partial.gains[key]=B.mul(value,seconds);
        const words=view.partialChangeTerms?.[key];
        if(partial&&words&&WIS.Simulation.RateReceipts?.validChange(words)){
          if(!partial.changeTerms)partial.changeTerms={};
          partial.changeTerms[key]=words.slice();
        }
        if(view.theoretical?.[field]!=null){
          const quote=B.parseFinite(view.theoretical[field]);
          if(quote&&B.gte(quote,0)&&!B.eq(quote,value)){
            if(theoretical==null)theoretical={};
            theoretical[field]=quote;
            if(partial&&B.gt(quote,value)){
              if(partial.uncredited==null)partial.uncredited={};
              partial.uncredited[key]=B.mul(B.sub(quote,value),seconds);
            }else if(partial){
              if(!partial.withCarry){partial.withCarry={};partial.beforeCarry={};}
              partial.withCarry[key]=partial.gains[key];
              partial.beforeCarry[key]=B.mul(quote,seconds);
            }
          }
        }
        if(view.consumed?.[field]!=null){
          const cost=B.parseFinite(view.consumed[field]);
          if(cost&&B.gt(cost,0)){
            if(!consumed){consumed={};net={};}
            consumed[field]=cost;
            const published=view.net?.[field]==null?null:B.parseFinite(view.net[field]);
            const within=published!=null&&B.gte(value,published)&&B.gte(published,B.sub(0,cost));
            net[field]=within?published:B.sub(value,cost);
            if(partial){
              if(!partial.spent)partial.spent={};
              partial.spent[key]=B.mul(cost,seconds);
              if(within){
                if(partial.changes==null)partial.changes={};
                partial.changes[key]=B.mul(published,seconds);
              }
            }
          }
        }
      }
      if (!Object.keys(rates).length) return null;
      // A restarted Worker has a new monotonic clock. The saved sample is historical.
      if(partial?.changeTerms)partial.changeTerms=sealedChanges(partial.changeTerms);
      return {identity:rateIdentity(),source,partial,rates:Object.freeze(rates),order:highOrder(),graham:grahamOrder(),
        consumed:consumed&&Object.freeze(consumed),net:net&&Object.freeze(net),
        theoretical:theoretical&&Object.freeze(theoretical),at:-Infinity};
    }
    function restore(snapshot,actionLedger=null,publishedRates=null){
      batchReadings.length=0;
      committedRates=checkpointRates(publishedRates,snapshot.tickRemaining);
      invalidateOnlineScheduler();
      lastOnlineFailure=snapshot.lastOnlineFailure?{...snapshot.lastOnlineFailure}:null;
      timeoutFailures=Math.min(3,Math.max(0,snapshot.timeoutFailures||0));
      onlineFailure=null;
      if(snapshot.candidatePaused&&lastOnlineFailure?.stage==='candidate'&&lastOnlineFailure.build===WIS.Core.Build?.buildId){
        onlineFailure={key:onlineInputKey(),code:lastOnlineFailure.code};
        if(lastOnlineFailure.retryDelayMs>0)onlineFailure.retryAt=monotonicNow()+lastOnlineFailure.retryDelayMs;
      }
      lastTickAt=snapshot.lastTickAt;onlineAccumulator=snapshot.onlineAccumulator||0;
      tickRemaining=snapshot.tickRemaining||0;onlineIntervals=(snapshot.onlineIntervals||[]).map(copyInterval);
      if(snapshot.trainingComboPrefix!==undefined)setTrainingPrefix(snapshot.trainingComboPrefix);
      inheritedLargeQueue=bounded&&partCount()>limit.maxForegroundParts-3;
      // A reset builds a fresh ledger. The suffix registered after the action
      // belongs to its new run, at the original watermark, speed and eligibility.
      // A post-click suffix can contain an ordered discard. Keep its format even
      // when the rebirth has just initialized the new run with a v1 ledger.
      const clock=actionLedger?{version:actionLedger.version,boundaryAt:actionLedger.boundaryAt,registeredUntil:actionLedger.registeredUntil,
        awaySince:actionLedger.awaySince,pendingDiscard:actionLedger.pendingDiscard}:{};
      writeLedger({...clock,pendingContinuousTime:onlineIntervals.map(copyInterval)});
    }
    function restoreAfterActionReset(timing,previousLedger){restore({...timing,tickRemaining:0},previousLedger);}
    function eligible(){return WIS.Simulation.Compensation?.eligibleAtEnqueue?.(getState())===true;}
    // Older formats allowed arbitrary numbers of intervals. Transfer that registered
    // FIFO through the existing exact recovery path before admitting another clock.
    let inheritedLargeQueue=bounded&&partCount()>limit.maxForegroundParts-3;
    function migrateLargeQueue(){
      if(!inheritedLargeQueue&&(!bounded||partCount()<=limit.maxForegroundParts-3))return;
      if(stepping||preparingSave||queuedAction||deferredAction)return;
      if(!onlineIntervals.some(part=>part.source==='offline'))parkTrailingDiscard();
      handoffPendingRecovery();
      inheritedLargeQueue=false;
    }
    // Queue limits are wall time. The saved phase aligns old pricing and
    // partial transactions; it must not shorten the idle allowance after
    // a full rule-7 income tick. Queued fractions still consume that limit.
    function liveUnitQueue(){
      return clockMath.liveIncome(getState().core.runtime)&&onlineIntervals.every(
        p=>p.source==='online'&&p.speed===1&&!p.legacyPricing&&!p.halfSecondPricing);
    }
    function busyAllowance(seconds,ordinaryPulse){
      const reserved=clockMath.divide(onlineWork.seconds,onlineWork.part.speed);
      if(!ordinaryPulse||onlineWork.part!==onlineIntervals[0])return reserved;
      if(!ledger().pendingDiscard&&liveUnitQueue())return Math.max(reserved,phaseSeconds);

      // An overload marker can split a phase. Preserve its position and
      // admit through the next boundary only if this arrival funds it.
      if(onlineIntervals[1]?.source!=='discard'||!onlineIntervals.every(p=>p.speed===1&&!p.legacyPricing&&
          (p.source==='online'||p.source==='discard'&&p.reason==='online-overload')))return reserved;
      const phase=currentCadence();
      return reserved+epsilon<phase&&phase<=phaseSeconds&&
        clockMath.add(onlineAccumulator,seconds)>=clockMath.add(phase,limit.waitingClock)?phase:reserved;
    }
    function allowanceBeforeDiscard(){
      const [head,marker]=onlineIntervals;
      return onlineIntervals.length===2&&!ledger().pendingDiscard&&currentCadence()===phaseSeconds&&
        head.source==='online'&&head.clock===phaseSeconds&&
        marker.source==='discard'&&marker.reason==='online-overload'&&
        onlineIntervals.every(p=>p.speed===1&&!p.legacyPricing) ? phaseSeconds : 0;
    }
    function idleAllowance(seconds,speed,heartbeat,ordinaryPulse){
      if(hasDiscardBarrier())return ordinaryPulse?allowanceBeforeDiscard():0;
      const tick=WIS.Core.Config.fixedSettlement?.discreteCadenceSeconds??phaseSeconds;
      if(ordinaryPulse&&onlineAccumulator<tick&&liveUnitQueue()&&currentIncome()===tick)
        return clockMath.add(phaseSeconds,phaseSeconds);

      // Keep the original allowance for mixed rates, legacy pricing,
      // a transaction cut, catch-up already due or non-heartbeat input.
      let remainingGame=currentCadence(),reserved=0;
      for(const part of onlineIntervals){
        const game=Math.min(remainingGame,clockMath.multiply(part.clock,part.speed));
        reserved=clockMath.add(reserved,clockMath.divide(game,part.speed));
        remainingGame=clockMath.subtract(remainingGame,game);
        if(remainingGame===0)break;
      }
      reserved=clockMath.add(reserved,Math.min(seconds,clockMath.divide(remainingGame,speed)));
      if(heartbeat&&(ordinaryPulse||seconds*speed<=phaseSeconds*1.5+epsilon)&&
         onlineIntervals.every(p=>p.source==='online'&&p.speed===speed&&(!ordinaryPulse||!p.legacyPricing)))
        reserved=clockMath.add(reserved,clockMath.divide(phaseSeconds,speed));
      return reserved;
    }
    // Only newly captured time is subject to the admission limit. Existing
    // FIFO entries, including a protected action prefix, keep their claim.
    function admittedForegroundClock(seconds,speed,reserveFirst,heartbeat){
      const ordinaryPulse=heartbeat&&reserveFirst&&speed===1&&limit.waitingClock===phaseSeconds;
      let reservedClock=0;
      if(onlineWork)reservedClock=busyAllowance(seconds,ordinaryPulse);
      else if(reserveFirst&&typeof context.prepareOnlineWork==='function')
        reservedClock=idleAllowance(seconds,speed,heartbeat,ordinaryPulse);
      const capacity=clockMath.add(reservedClock,limit.waitingClock);
      const free=Math.max(0,clockMath.subtract(capacity,onlineAccumulator));
      const regular=seconds-free<=epsilon?seconds:free<=epsilon?0:free;
      // With ten ticks per second an entire burst can drain before the
      // next heartbeat is delivered. Only a fresh arrival proves that the
      // queue and that not-yet-registered time both fit the normal cap.
      if(imprintWait&&imprintWait.drain!==null&&heartbeat&&
         clockMath.add(onlineAccumulator,seconds)<=limit.waitingClock+epsilon)imprintWait=null;
      if(regular===seconds||!ordinaryPulse||
         ledger().pendingDiscard||!onlineIntervals.every(p=>p.source==='online'&&p.speed===1&&!p.legacyPricing))return regular;
      if(!imprintWait){
        if(imprintWaitIssued||firstOnlineSettlementNotified||!onlineWork||onlineWork.part!==onlineIntervals[0]||
           !onlineWork.job.replayingImprints?.())return regular;
        // Cancellation retires this opportunity. A restored reservation
        // may already include earlier arrivals above the usual limit.
        imprintWaitIssued=true;
        const prior=Math.max(0,clockMath.subtract(onlineAccumulator,capacity));
        imprintWait={remaining:Math.max(0,clockMath.subtract(30,prior)),drain:null};
      }
      // The same finite allowance covers arrivals while the first queue
      // drains. No pulse or replacement job can replenish it.
      const required=clockMath.subtract(seconds,regular);
      const extra=Math.min(imprintWait.remaining,required);
      imprintWait.remaining=clockMath.subtract(imprintWait.remaining,extra);
      return extra===required?seconds:clockMath.add(regular,extra);
    }
    function enqueueForegroundAt(now,{leaving=false,heartbeat=false}={}){
      migrateLargeQueue();
      const previous=lastTickAt;lastTickAt=now;
      if(!isInitialLoadComplete()||ledger().awaySince!==null||(!leaving&&isHidden()))return 0;
      const status=offline.getCatchUpStatus();
      if(status.foregroundClockPaused??(status.pauseOrigin==='player'||status.awaitingStart===true)){
        writeLedger({boundaryAt:now});return 0;
      }
      const seconds=Math.max(0,now-previous)/1000;
      if(!(seconds>0))return 0;
      const speed=gameSpeed();
      // Preserve a historical discard between its original prefix and new time.
      const recovering=status.phase==='running'||status.pendingGameSeconds>epsilon||status.worker?.running;
      if(bounded&&ledger().pendingDiscard)parkTrailingDiscard();
      // Runtime intervals retain speed and original compensation qualification.
      // They are never recovery tasks or prepared work, and do not lock the UI.
      const reserved=onlineIntervals.reduce((sum,part)=>clockMath.add(sum,part.source==='online'&&part.compensationEligible?part.clock:0),0);
      const available=eligible()?Math.min(seconds,WIS.Simulation.Compensation.usableSeconds(Math.max(0,clockMath.subtract(offline.availableCompensationClockSeconds(),reserved)))):0;
      const covered=available>epsilon?available:0;
      const unblocked=!status.treasureRecovery?.active&&!onlineFailure&&!discardFailure&&
        !queuedAction&&!deferredAction&&!manualQi&&trainingPrefix===null&&!onlineIntervals.some(part=>part.source==='offline');
      const reserveFirst=!recovering&&unblocked;
      // During the final two half-steps, recovery still owns the engine.
      // Hold a single additional pulse behind it without starting a job.
      const handoff=bounded&&heartbeat&&recovering&&unblocked&&!onlineWork&&speed===1&&
        limit.waitingClock===phaseSeconds&&status.phase==='running'&&
        status.pendingGameSeconds>0&&status.pendingGameSeconds<=2*phaseSeconds&&
        !hasDiscardBarrier()&&onlineIntervals.every(p=>p.speed===1&&!p.legacyPricing);
      // Explicit captures seal ordinary input at its boundary. Their compensated
      // prefix retains the strict limit. Record loss before any ordinary suffix.
      const limited=heartbeat?seconds:covered;
      const admitted=handoff?Math.min(limited,Math.max(0,clockMath.subtract(2*phaseSeconds,onlineAccumulator))):
        bounded&&limited>0?admittedForegroundClock(limited,speed,reserveFirst,heartbeat):limited;
      const paid=Math.min(covered,admitted),lost=clockMath.subtract(limited,admitted);
      if(startupAt===null)startupAt=monotonicNow();
      timing.maxArrivalMs=Math.max(timing.maxArrivalMs,Math.round(seconds*1000));
      timing.registeredClock+=seconds;timing.discardedClock+=Math.max(0,lost);
      if(lost>0){
        const kind=recovering?'lossRecovery':onlineWork?'lossBusy':
          !heartbeat||!reserveFirst||hasDiscardBarrier()?'lossBarrier':'lossIdle';
        timing[kind]+=lost;
      }
      sampleStartup();
      function appendOnline(clock,compensationEligible){
        if(!(clock>0))return;
        const tail=onlineIntervals[onlineIntervals.length-1];
        if(tail&&onlineIntervals.length!==trainingPrefix&&tail!==queuedAction?.barrier&&!tail.legacyPricing&&!tail.halfSecondPricing&&tail.source==='online'&&tail.speed===speed&&tail.compensationEligible===compensationEligible)tail.clock=clockMath.add(tail.clock,clock);
        else onlineIntervals.push({source:'online',clock,speed,compensationEligible});
        onlineAccumulator=clockMath.add(onlineAccumulator,clock);
      }
      appendOnline(paid,true);
      if(heartbeat)appendOnline(clockMath.subtract(admitted,paid),false);
      if(lost>0){
        // A subset of ordinary overload, never a second ledger debit.
        if(onlineFailure&&lastOnlineFailure)lastOnlineFailure.overloadDuringFailure=clockMath.add(lastOnlineFailure.overloadDuringFailure||0,lost);
        const tail=onlineIntervals[onlineIntervals.length-1];
        if(onlineIntervals.length!==trainingPrefix && tail!==queuedAction?.barrier &&
           tail?.source==='discard' && tail.reason==='online-overload' && tail.speed===speed && !tail.compensationEligible){
          tail.clock=clockMath.add(tail.clock,lost);tail.game=tail.clock*speed;
        }else onlineIntervals.push({source:'discard',clock:lost,game:lost*speed,speed,reason:'online-overload'});
      }
      if(!heartbeat)appendOnline(clockMath.subtract(seconds,covered),false);
      writeLedger({...(lost>0?{version:2}:{}),boundaryAt:now,pendingContinuousTime:onlineIntervals.map(copyInterval)});
      return seconds;
    }
    function captureForegroundTime(now=Date.now(),options={}){
      if(importHold)return 0;
      return enqueueForegroundAt(now,options);
    }
    function onlineBlocked(status=offline.getCatchUpStatus()){
      return stepping||status.clockSuspended||status.phase==='running'||status.phase==='paused'||
        status.pendingGameSeconds>epsilon||status.treasureRecovery?.active;
    }
    function dropEmptyOnlineHeads(){
      while(onlineIntervals.length&&onlineIntervals[0].source==='online'&&!(onlineIntervals[0].clock>epsilon)){
        onlineAccumulator=Math.max(0,onlineAccumulator-Math.max(0,Number(onlineIntervals[0].clock)||0));
        takeHead();
      }
    }
    function currentCadence(){
      return tickRemaining>epsilon?tickRemaining:
        (getState().core.runtime.onlineCadenceRemaining>epsilon?getState().core.runtime.onlineCadenceRemaining:phaseSeconds);
    }
    // The stored phase anchors income and automation. Waiting limits remain
    // in wall seconds, independent of how many live ticks fit in a phase.
    function currentIncome(){
      return clockMath.incomeRemaining(currentCadence(),getState().core.runtime,onlineIntervals[0]);
    }
    function hasRunnableOnlineWork(flush=false){
      if(queuedAction?.waitForHistory||importHold||isHidden()||!isInitialLoadComplete())return false;
      if(onlineBlocked())return false;
      if(deferredAction)return deferredAction.job.waiting?.()!==true;
      if(queuedAction&&!onlineIntervals.includes(queuedAction.barrier))return true;
      if(manualQi)return true;
      if(discardFailure||failureStillCurrent())return false;
      if(onlineWork)return onlineWork.job.waiting?.()!==true;
      dropEmptyOnlineHeads();
      if(!onlineIntervals.length)return false;
      if(onlineIntervals[0].source!=='online')return true;
      const offlineIndex=onlineIntervals.findIndex(p=>p.source!=='online');
      const prefix=offlineIndex<0?onlineIntervals:onlineIntervals.slice(0,offlineIndex);
      const availableGame=prefix.reduce((sum,part)=>clockMath.add(sum,clockMath.multiply(part.clock,part.speed)),0);
      if(availableGame+epsilon>=currentIncome())return true;
      if(offlineIndex>=0&&availableGame>epsilon)return true;
      return (flush||queuedAction||trainingPrefix>0||(bounded&&ledger().pendingDiscard))&&availableGame>epsilon;
    }
    function drainOnlineSlice(flush=false,finishReadyOnly=false,clockAt=null){
      if(clockAt!==null)enqueueForegroundAt(clockAt,{heartbeat:true});
      inspectOnlineTimeout();flushDiscardEffects();
      const status=offline.getCatchUpStatus();
      if(queuedAction?.waitForHistory)return {progressed:false,blocked:true,needsContinuation:false,hitOfflineBarrier:false,steps:0};
      if((deferredAction||queuedAction)&&deferredActionBlocked(status))cancelDeferredAction('action-blocked');
      if(onlineBlocked(status)){cancelOnlineWork();cancelDeferredAction('online-blocked');return {progressed:false,blocked:true,needsContinuation:false,hitOfflineBarrier:false,steps:0};}
      if(trainingPrefix===0)context.flushTrainingCombo?.();
      admitQueuedAction();
      if(deferredAction){
        let progressed=false;
        stepping=true;context.beginTransaction?.();
        try{progressed=advanceDeferredAction();}
        finally{try{context.endTransaction?.();}finally{stepping=false;}}
        // Keep action resolution/render and the next formal online step in
        // separate host tasks, even when this candidate finished very quickly.
        return {progressed,blocked:false,needsContinuation:hasRunnableOnlineWork(flush),hitOfflineBarrier:false,steps:0};
      }
      if((discardFailure||failureStillCurrent())&&!manualQi)return {progressed:false,blocked:true,needsContinuation:false,steps:0};
      const sliceStartedAt=monotonicNow();
      let progressed=false,hitOfflineBarrier=false,blocked=false,treasureRecoveryRequired=false,steps=0;
      stepping=true;context.beginTransaction?.();
      try {
        if(manualQi)progressed=advanceManualQi();
        while(!manualQi&&!failureStillCurrent()&&steps<maxSteps&&onlineIntervals.length){
          if(finishReadyOnly&&(!onlineWork||steps>0))break;
          dropEmptyOnlineHeads();
          if(!onlineIntervals.length||trainingPrefix===0||queuedAction&&!onlineIntervals.includes(queuedAction.barrier))break;
          // Budget is checked only between complete atomic settlements. The first
          // settlement is always allowed to finish even if it exceeds the soft budget.
          if((steps>0||progressed)&&monotonicNow()-sliceStartedAt>=onlineSliceBudgetMs)break;
          const head=onlineIntervals[0];
          if(head.source==='discard'){
            if(!flushDiscardEffects()||onlineIntervals[0]===head){blocked=true;break;}
            progressed=true;continue;
          }
          if(head.source==='offline'){
            offline.appendCatchUpTask(head.clock*head.speed,head.clock,{source:'offline',compensationEligible:false,
              randomMode:'state',speed:head.speed,sealed:true,presentation:'blocking',external:true});
            takeHead();syncPendingLedger();
            // The offline worker now owns the foreground. Any queued online callback
            // belongs to the old scheduling generation and must not survive it.
            invalidateOnlineScheduler();
            offline.returnFromAway(true);hitOfflineBarrier=true;break;
          }
          // A historical purse must finish on the recovery owner before a
          // foreground candidate can consume its first positive source.
          if(WIS.Meta?.TreasureProgress?.Recovery?.needed(getState())){
            cancelOnlineWork();treasureRecoveryRequired=true;break;
          }
          const offlineIndex=onlineIntervals.findIndex(p=>p.source!=='online');
          const prefix=offlineIndex<0?onlineIntervals:onlineIntervals.slice(0,offlineIndex);
          const availableGame=prefix.reduce((sum,part)=>clockMath.add(sum,clockMath.multiply(part.clock,part.speed)),0);
          const phase=currentCadence(),cadence=currentIncome();
          if(availableGame+epsilon<cadence&&!flush&&!queuedAction&&!(trainingPrefix>0)&&offlineIndex<0&&!(bounded&&ledger().pendingDiscard))break;
          const part=onlineIntervals[0],available=clockMath.multiply(part.clock,part.speed);
          // Include only whole logical steps from this same source/ratio. Keep
          // the same reserved duration while more clock arrives during a job.
          const batchLimit=clockMath.liveIncome(getState().core.runtime,part)&&phaseSeconds>cadence+epsilon?0:Number(context.onlineBatchSeconds)||0;
          const wholeSpan=clockMath.add(cadence,clockMath.multiply(phaseSeconds,Math.floor((Math.min(available,batchLimit)-cadence+epsilon)/phaseSeconds)));
          const batch=typeof context.prepareOnlineWork==='function'&&wholeSpan>=cadence+phaseSeconds-epsilon;

          const boundary=flush||!!queuedAction||trainingPrefix>0||offlineIndex>=0||!!(bounded&&ledger().pendingDiscard)||prefix.length>1;
          const seconds=onlineWork?.seconds??clockMath.nextWindow(available,batch?wholeSpan:cadence,boundary);
          if(!seconds)break;
          const committedIdentity=rateIdentity();
          let result;
          if(typeof context.prepareOnlineWork==='function'){
            if(onlineWork&&(onlineWork.part!==part||onlineWork.generation!==schedulerGeneration)){cancelOnlineWork();break;}
            // A remote owner is dormant until notified. Main ticks continue to
            // capture time and flush presentation, without validating its heavy
            // snapshot, advancing it, or acquiring another candidate.
            if(onlineWork?.job.waiting?.()===true)break;
            if(onlineWork&&!onlineWork.job.checksInputOnAdvance&&onlineWork.job.valid?.()===false){cancelOnlineWork();break;}
            try {
              if(!onlineWork){onlineWork={part,generation:schedulerGeneration,seconds,startedAt:onlineWatchdogNow(),job:context.prepareOnlineWork(seconds,{source:'online',...(part.legacyPricing?{legacyPricing:true}:{}),...(part.halfSecondPricing?{halfSecondPricing:true}:{}),compensationEligible:part.compensationEligible,clockRatio:1/part.speed,logicalTickRemaining:phase,atomicCadence:!batch,...(batch?{sampleScaleRates:true}:{})})};watchOnlineReady(onlineWork);break;}
              // One resume per candidate and host task; give the browser a turn before retrying.
              const owner=onlineWork;
              if(!owner.dispatched){
                owner.dispatched=true;
                timing.firstDispatchMs=Math.max(0,onlineWatchdogNow()-owner.startedAt);
                timing.dispatchMs+=timing.firstDispatchMs;
              }
              const next=owner.job.advance(sliceStartedAt+onlineSliceBudgetMs);
              if(!next.done)break;
              // Discard only a speculative input cut. A real cadence, discard,
              // training barrier or recovery must retain normal commit order.
              if(queuedAction?.order && queuedAction.barrier===part && owner.seconds===available &&
                 available+epsilon<cadence && !flush && trainingPrefix===null && !ledger().pendingDiscard &&
                 context.rejectUnpayablePrefix?.(next.token,queuedAction.order)){
                cancelOnlineWork();cancelDeferredAction("unpayable");break;
              }
              const stages=owner.job.stageCosts?.(),cost=owner.job.elapsedWorkMs?.()||0,installAt=monotonicNow();
              result=context.advanceGameStep(owner.seconds,true,{foreground:true,preparedOnlineSegment:next.token});onlineWork=null;detachOnlineReady(owner);
              timing.commitMs+=Math.max(0,monotonicNow()-installAt);
              if(stages)for(const k of ['preparationMs','quoteMs','creditMs'])timing[k]+=stages[k];
              timing.workMs+=cost;timing.maxWorkMs=Math.max(cost,timing.maxWorkMs);
              if(owner.job.elapsedWorkMs){
                recordWork(cost);
                timing.maxSliceMs=Math.max(timing.maxSliceMs,limit?.describe?.(owner.job)?.maxSliceMs||0);
              }
            } catch(error){
              if(error?.code==='rank-work-stale'){cancelOnlineWork();break;}
              stopFailedWork(error,null,false);blocked=true;break;
            }
          }else {
          result=context.advanceGameStep(seconds,true,{
            foreground:true,
            timeSegment:{source:'online',compensationEligible:part.compensationEligible,clockRatio:1/part.speed},
            deferAutomation:seconds+epsilon<cadence
          });
          }
          const processed=Math.max(0,Math.min(seconds,Number(result?.processedSeconds)||0));
          if(!(processed>0)){
            treasureRecoveryRequired=result?.treasureRecoveryRequired===true;
            if(bounded&&!treasureRecoveryRequired)stopFailedWork(Object.assign(Error('结算未产生完整进展'),{code:'online-no-progress'}));
            blocked=true;break;
          }
          publishCommittedRates(result,committedIdentity,'online');
          progressed=true;steps++;publishedSinceRender=true;timeoutFailures=0;lastOnlineFailure=null;
          const clock=clockMath.divide(processed,part.speed);
          timing.commits++;timing.committedClock+=clock;
          if(context.rateIdentity){
            const prior=batchReadings[batchReadings.length-1]?.receipt;
            if(!committedRates||prior&&(!sameRateIdentity(prior.identity,committedIdentity)||
                prior.order!==committedRates.order||prior.graham!==committedRates.graham))batchReadings.length=0;
            if(committedRates){
              if(batchReadings.length>=12)batchReadings.shift();
              batchReadings.push({receipt:committedRates,paid:timing.committedClock,lost:timing.discardedClock});
            }
          }
          sampleStartup();
          part.clock=Math.max(0,clockMath.subtract(part.clock,clock));
          onlineAccumulator=Math.max(0,clockMath.subtract(onlineAccumulator,clock));
          if(imprintWait){
            imprintWait.drain=imprintWait.drain===null?onlineAccumulator:clockMath.subtract(imprintWait.drain,clock);
            if(!clockMath.liveIncome(getState().core.runtime,part)&&
               (onlineAccumulator<=limit.waitingClock+epsilon||imprintWait.drain<=epsilon))imprintWait=null;
          }
          if(part.clock<=epsilon)takeHead();
          tickRemaining=result?.clockCommitted===true?Math.max(0,Number(result.logicalTickRemaining)||0):Math.max(0,clockMath.subtract(phase,processed));
          getState().core.runtime.onlineCadenceRemaining=tickRemaining||phaseSeconds;
          if(result?.clockCommitted!==true)clockMath.addElapsed(getState(),clock);
          syncPendingLedger();
          if(!onlineIntervals.length||onlineIntervals[0].source==='discard')flushDiscardEffects();
          // Match the old end-unit play-time achievement check.
          const rates={...WIS.tmp.rates};
          if(!getState().unlockedAchievements?.trainingUp&&getState().totalElapsedSeconds>=600)
            WIS.Meta.Achievements.recordCurrent();
          Object.assign(WIS.tmp.rates,rates);
          if(queuedAction)break;
          if(monotonicNow()-sliceStartedAt>=onlineSliceBudgetMs)break;
        }
        // Only confirmed work can change the presented achievement set.
        // A pending proof must not dirty the page through the legacy notifier.
        if(progressed)context.notifyNewAchievements?.();
      } finally {
        // A deferred save must see time already debited from the accumulator.
        // prepareSave may record elapsed time, but cannot reenter this step loop.
        const rates={...WIS.tmp.rates};
        try{context.endTransaction?.();}finally{Object.assign(WIS.tmp.rates,rates);stepping=false;}
      }
      if(steps>0&&!firstOnlineSettlementNotified){
        firstOnlineSettlementNotified=true;
        // Presentation callback only, outside the committed transaction.
        try{context.onFirstOnlineSettlement?.();}catch(_){}
      }
      // Recovery needs an actual FIFO task. A zero-time notice alone cannot
      // own the pending online clock. Hand off only after the atomic step and
      // deferred-save transaction have returned; preserve source and precision.
      if(treasureRecoveryRequired){
        handoffPendingRecovery();
        offline.queueCatchUpNotice(0,0);
      }
      flushDiscardEffects();
      // The purchase and its sealed prefix can share one durable checkpoint.
      // Keep training rewards and recovery handoffs on their own ordered path.
      if(queuedAction?.afterPrefixCommit && steps>0 && !finishReadyOnly && !blocked &&
         !hitOfflineBarrier && !treasureRecoveryRequired && trainingPrefix===null){
        const previousGeneration=schedulerGeneration;
        admitQueuedAction();
        // A synchronous purchase invalidates its predecessor's scheduler.
        if(previousGeneration!==schedulerGeneration)scheduleOnlineContinuation();
      }
      const needsContinuation=!hitOfflineBarrier&&!blocked&&hasRunnableOnlineWork(flush);
      return {progressed,blocked,needsContinuation,hitOfflineBarrier,steps};
    }
    function flushOnlineRender(now){
      // A private proof changes no confirmed display values. Still flush any
      // presentation requested independently by input/status handlers.
      const view=getCommittedRates();
      const presentation=view.stopped?'stopped':!view.rates?'pending':view.stale?'stale':'ready';
      // One refresh at a status transition, even if the next candidate is still
      // pending. Repeated stale polls must not dirty costly page previews.
      if((!onlineWork&&!deferredAction&&!queuedAction)||publishedSinceRender){requestRender();publishedSinceRender=false;}
      else if(presentation!==lastRatePresentation)(context.requestGlobalRender||requestRender)();
      lastRatePresentation=presentation;
      (context.scheduleRender || flushRender)(now);
    }
    function scheduleOnlineContinuation(){
      if(continuationHandle!==null)return false;if(!hasRunnableOnlineWork(false)){closeContinuationChannel();return false;}
      const generation=schedulerGeneration;
      const handle=continuationHandle=queueOnlineTask(()=>{
        // A cancelled callback may already be queued. It must not clear the
        // current generation's handle or cancel a newly acquired action owner.
        if(generation!==schedulerGeneration||continuationHandle!==handle)return;
        continuationHandle=null;
        if(importHold||isHidden()){cancelOnlineWork();cancelDeferredAction('inactive-host');closeContinuationChannel();return;}
        const result=drainOnlineSlice(false);
        flushOnlineRender(Date.now());
        if(result.needsContinuation&&generation===schedulerGeneration)scheduleOnlineContinuation();
        // Admission can already have queued the next task inside this drain.
        // An older callback must not close that newer MessageChannel owner.
        else if(continuationHandle===null)closeContinuationChannel();
      });
      return true;
    }
    // Recovery may release an already full foreground queue with a discard
    // behind it. Waiting for the next clock would drop that new pulse before
    // working the old prefix. Wake the normal scheduler without adding time.
    if(bounded&&typeof offline?.subscribeCatchUpStatus==='function'){
      let phase;
      offline.subscribeCatchUpStatus(status=>{
        const finished=phase==='running'&&status.phase==='completed';
        const acknowledged=phase==='completed'&&status.phase==='idle';
        phase=status.phase;
        if(!(finished||acknowledged)||onlineAccumulator<=limit.waitingClock||
           onlineWork||queuedAction||deferredAction||manualQi||context.hasDeferredQi?.()||trainingPrefix!==null||
           onlineFailure||discardFailure||status.awaySuspended||ledger().awaySince!==null||
           !hasDiscardBarrier()||onlineIntervals.some(p=>p.source==='offline'))return;
        scheduleOnlineContinuation();
      });
    }
    function processOnline(flush=false,clockAt=null){
      const result=drainOnlineSlice(flush,false,clockAt);
      if(result.needsContinuation)scheduleOnlineContinuation();
      return result;
    }
    function markAway(now){
      if(!ready()||ledger().awaySince!==null)return false;
      invalidateOnlineScheduler();
      // Leaving records the final foreground interval but never forces a heavy
      // settlement. The committed state and its ordered time debt are persisted.
      enqueueForegroundAt(now,{leaving:true});syncPendingLedger();
      writeLedger({awaySince:now,registeredUntil:now,boundaryAt:now});
      offline.suspendForAway();return true;
    }
    function registerReturn(now,{start=true,presentation='quiet',fallbackClosedAt=null}={}){
      const p=ledger(),left=p.awaySince??fallbackClosedAt;
      if(!backgroundAllowed()) {
        // Only temporary watermarks move. Foreground intervals remain queued.
        writeLedger({awaySince:isHidden()?now:null,registeredUntil:now,boundaryAt:now});
        lastTickAt=now;offline.returnFromAway(false);return 0;
      }
      if(left==null){
        if(onlineIntervals.some(part=>part.source==='offline'))handoffPendingRecovery();
        writeLedger({registeredUntil:now,boundaryAt:now});
        lastTickAt=now;offline.returnFromAway(false);return 0;
      }
      const from=Math.max(left,p.registeredUntil||0),seconds=Math.max(0,now-from)/1000;
      offline.invalidateSourceModels();
      if(seconds>0){const speed=gameSpeed();
        if(onlineIntervals.length||trainingPrefix!==null){if(ledger().version===2)parkTrailingDiscard();onlineIntervals.push({source:'offline',clock:seconds,speed,compensationEligible:false});syncPendingLedger();}
        else offline.appendCatchUpTask(seconds*speed,seconds,{source:'offline',compensationEligible:false,
          randomMode:'state',speed,sealed:true,presentation,external:true});}
      // A saved online prefix must not hide the offline barrier behind it.
      // Recovery owns the entire FIFO; online entries retain ONLINE_EXACT.
      if(onlineIntervals.some(part=>part.source==='offline'))handoffPendingRecovery();
      writeLedger({awaySince:null,registeredUntil:now,boundaryAt:now});lastTickAt=now;
      // Only newly registered wall time can prompt. Never re-prompt for a
      // resumed checkpoint, a short switch of apps or an online-only prefix.
      if(getState().askOfflineReward===true && seconds>=WIS.Core.Config.offlineNoticeMinSeconds &&
         offline.getCatchUpStatus().convertibleClockSeconds>0)
        offline.holdCatchUpUntilUserStart('reward-selection');
      if(isHidden()){writeLedger({awaySince:now});offline.suspendForAway();}
      else offline.returnFromAway(start);
      return seconds;
    }
    function beginImportHold(now=Date.now()) {
      if(importHold)return null;
      captureForegroundTime(now);
      invalidateOnlineScheduler();
      importHold={token:`import-${++importHoldSequence}`,startedAt:now,speed:gameSpeed()};
      // Retire any already scheduled recovery slice without discarding debt.
      // The picker/read/install transaction owns the foreground until commit or rollback.
      offline.suspendForAway();
      lastTickAt=now;
      return {...importHold};
    }
    function finishImportHold(token,{accountElapsed=false,reason='import-cancel'}={}) {
      if(!importHold||token!==importHold.token)return {released:false,elapsedSeconds:0};
      const hold=importHold,now=Date.now();
      const elapsed=Math.max(0,now-hold.startedAt)/1000;
      lastTickAt=now;
      if(accountElapsed&&elapsed>epsilon&&backgroundAllowed()){
        // Failed/cancelled imports return the picker/read time to the old save.
        // It is registered as blocking debt so a high-value old save cannot
        // immediately saturate the host as soon as the transaction is released.
        offline.holdCatchUpUntilUserStart?.(reason);
        // Keep the original order: recovery, parked online prefix, picker time.
        // Transfer metadata only; online portions still use ONLINE_EXACT.
        if(ledger().version===2)parkTrailingDiscard();
        onlineIntervals.push({source:'offline',clock:elapsed,speed:hold.speed,compensationEligible:false});
        syncPendingLedger();
        handoffImportRecovery();
        writeLedger({awaySince:null,registeredUntil:Math.max(Number(ledger().registeredUntil)||0,now),boundaryAt:now});
      }
      importHold=null;
      if(isHidden()){
        // Visibility changes during file IO are deferred. Open a new away
        // interval at release if there is no existing watermark.
        const p=ledger();
        if(p.awaySince===null)
          writeLedger({awaySince:now,registeredUntil:Math.max(p.registeredUntil||0,now),boundaryAt:now});
        offline.suspendForAway();
      }else if(ledger().awaySince===null){
        // The old save can settle again. The recovery paint/start gate remains
        // the only entry point for the newly registered blocking debt.
        offline.returnFromAway(false);
      }
      return {released:true,elapsedSeconds:elapsed};
    }
    function runMainTick(){
      let now=Date.now();
      if(!isInitialLoadComplete()){lastTickAt=now;return;}
      if(importHold){lastTickAt=now;return;}
      if(isHidden())return;
      inspectOnlineTimeout();
      if(!queuedAction?.waitForHistory&&(deferredAction||queuedAction)&&deferredActionBlocked())cancelDeferredAction('action-blocked');
      if(onlineBlocked()&&(manualQi||context.hasDeferredQi?.()))invalidateOnlineScheduler();
      // Recovery publishes its own small progress view. Re-rendering every
      // ability/ledger here repeatedly traverses the still-uncommitted backlog.
      const ownedStatus=offline.getCatchUpStatus();
      if(ledger().awaySince===null&&(ownedStatus.treasureRecovery?.active||ownedStatus.worker?.running)){captureForegroundTime(now,{heartbeat:true});return;}
      // The visibility event normally handles this. Recover a missed event
      // through the SAME watermark, without inferring offline from duration.
      if(bounded&&ledger().awaySince===null&&!deferredAction&&!manualQi&&!onlineBlocked()&&
         !onlineIntervals.some(part=>part.source==='offline')&&onlineWork?.job.waiting?.()===false){
        // Admit the next elapsed interval only after a ready older owner and
        // its discard boundary have been committed. Do not start another job.
        drainOnlineSlice(false,true);
        // A deferred save may itself capture time during transaction close.
        now=Date.now();
      }
      if(ledger().awaySince!==null)registerReturn(now);
      else if(continuationHandle===null&&offline.getPendingCatchUpSeconds()<=epsilon)processOnline(false,now);
      else {
        enqueueForegroundAt(now,{heartbeat:true});flushDiscardEffects();
        if(offline.getPendingCatchUpSeconds()>epsilon){
          // A freshly imported blocking debt waits for the player. The live
          // loop must not be the entry point that starts it instead.
          if(!offline.isCatchUpPaused()&&!offline.isCatchUpAwaitingStart?.())offline.queueCatchUpNotice(0,0);
        }
      }
      const finalStatus=offline.getCatchUpStatus();
      if(finalStatus.worker?.running){lastTickAt=now;return;}
      // A blocking wait owns a modal status view and the game state is frozen.
      // Do not repeatedly rebuild the full high-number page while nothing changes.
      if((finalStatus.awaitingStart===true||finalStatus.phase==='paused')&&finalStatus.presentation==='blocking'){
        lastTickAt=now;return;
      }
      flushOnlineRender(now);
    }
    function handleVisibilityChange(){
      if(!ready()||importHold)return;
      const now=Date.now();
      if(isHidden()){if(markAway(now))saveState();}
      else if(ledger().awaySince!==null){registerReturn(now);saveState();}
      requestRender();flushRender(now,{force:true});
    }
    function prepareSave(options={}){
      if(importHold&&options.importCommit!==true)return false;
      if(preparingSave||offline.isInternalWork?.()||!ready())return false;
      migrateLargeQueue();
      preparingSave=true;
      try{
        if(options.closing===true||isHidden())markAway(Date.now());
        else if(!importHold) {
          enqueueForegroundAt(Date.now(),{heartbeat:options.periodic===true});
          if(options.captureOnly!==true&&!deferredAction&&!queuedAction&&!onlineWork&&!onlineFailure)processOnline();
        }
      }finally{syncPendingLedger();preparingSave=false;}
      return true;
    }
    function restoreClosedTime(snapshot,{historicalOnline=false}={}){
      invalidateOnlineScheduler();
      const pending=ledger().pendingContinuousTime||[];
      onlineIntervals=pending.map(copyInterval);
      onlineAccumulator=onlineIntervals.reduce((n,p)=>clockMath.add(n,p.source==='online'?p.clock:0),0);
      tickRemaining=0;
      // One authority for committed state + registered pending. Only a legacy
      // save without a ledger watermark uses lastUpdateAt. Zero new time is final.
      // A modern running recovery can be interrupted between heartbeats. Its
      // durable watermark already includes all registered foreground time.
      // Old recovery formats and explicit player holds retain their paused clock.
      const p=ledger(),watermark=Math.max(p.boundaryAt||0,p.registeredUntil||0);
      const openRecovery=snapshot?.version===2&&Array.isArray(snapshot.tasks)&&watermark>0&&
        !snapshot.awaitingStart&&!(snapshot.paused&&(!snapshot.pauseReason||snapshot.pauseReason.reason==='player-paused'));
      const fallback=snapshot?.closedAt>0?Math.max(snapshot.closedAt,watermark):
        snapshot?(openRecovery?watermark:null):watermark>0?watermark:getState().lastUpdateAt;
      inheritedLargeQueue=bounded&&partCount()>limit.maxForegroundParts-3;
      if(historicalOnline)handoffHistoricalOnline();
      migrateLargeQueue();
      return registerReturn(Date.now(),{start:false,presentation:'blocking',fallbackClosedAt:fallback});
    }
    function handoffImportRecovery(){
      // Installation owns the hold and the caller has established the recovery
      // gate. Transfer ordered metadata only; a save slice is not a drain proof.
      if(!importHold)return {complete:false};
      return handoffPendingRecovery();
    }
    function handoffHistoricalOnline(reservedGame=0){
      if(trainingPrefix!==null||onlineWork||queuedAction||deferredAction||manualQi)return;
      // Old checkpoints may contain minutes of protected compensation. Retain
      // the active reservation, and record the rest at its original FIFO position.
      if(bounded&&onlineIntervals.some(p=>p.source==='online'&&p.compensationEligible)){
        const parts=[];
        for(const [index,part] of onlineIntervals.entries()){
          if(part.source!=='online'||!part.compensationEligible){parts.push(part);continue;}
          const keep=index===0?Math.min(part.clock,clockMath.divide(reservedGame,part.speed)):0;
          const lost=clockMath.subtract(part.clock,keep);
          if(lost<=epsilon){parts.push(part);continue;}
          if(keep>0)parts.push({...part,clock:keep});
          parts.push({source:'discard',clock:lost,game:lost*part.speed,speed:part.speed,
            compensationEligible:true,reason:'online-overload'});
        }
        onlineIntervals=parts;
        onlineAccumulator=parts.reduce((n,p)=>clockMath.add(n,p.source==='online'?p.clock:0),0);
        writeLedger({version:2,pendingContinuousTime:parts.map(copyInterval)});
      }
      if(reservedGame>0)return;
      // At cold entry no input owns these cuts. Normalize equivalent spans
      // before choosing the historical path, even for sub-threshold tails.
      const state=getState(),infinity=state.meta?.infinity;
      const combineHistory=!state.activeChallenge&&!infinity?.ringChallengeActive&&!infinity?.daluoPath&&
        (WIS.Core.Config.fixedSettlement.version>=6&&!onlineIntervals.some(p=>p.legacyPricing)||WIS.Core.Registries?.isCultivationActive?.(state,'immortal'));
      if(combineHistory){
        let count=0;
        for(const part of onlineIntervals){
          if(!part.compensationEligible&&extendOnline(onlineIntervals[count-1],part))continue;
          onlineIntervals[count++]=part;
        }
        if(count!==onlineIntervals.length){onlineIntervals.length=count;syncPendingLedger();}
      }
      const minimum=WIS.Core.Config.fixedSettlement.historicalOnlineMinSeconds;
      const first=onlineIntervals[0];
      const continues=combineHistory&&first?.source==='online'&&!first.compensationEligible&&
        offline.canExtendExactHistory?.(first.speed);
      if(!continues&&!onlineIntervals.some(p=>p.source==='online'&&clockMath.multiply(p.clock,p.speed)>=minimum))return;
      // A trailing loss seals the prefix. It does not change its pricing.
      if(ledger().pendingDiscard){
        if(!combineHistory)return;
        parkTrailingDiscard();
      }
      handoffPendingRecovery(true);
    }
    function handoffPendingRecovery(historicalOnline=false){
      if(stepping||preparingSave)return {complete:false};
      invalidateOnlineScheduler();
      // Recovery owns the complete FIFO, including every negative clock boundary.
      if(onlineIntervals.some(p=>p.source==='discard'))parkTrailingDiscard();
      // A restored/offline runner also uses a frozen start. Keep post-gesture
      // time in the ordinary FIFO until the old recovery has finished.
      const transferable=trainingPrefix===null?onlineIntervals.length:trainingPrefix;
      let transferred=0;
      try{
        for(const part of onlineIntervals){
          if(transferred>=transferable)break;
          if(part.source==='discard'){
            offline.appendCatchUpTask(part.game,part.clock,{source:'discard',reason:part.reason,speed:discardSpeed(part),
              compensationEligible:false,originalCompensationEligible:part.compensationEligible===true,randomMode:'state',sealed:true,presentation:'quiet',external:true});
          }else if(part.clock>epsilon){
            const source=part.source==='offline'?'offline':'online';
            offline.appendCatchUpTask(clockMath.multiply(part.clock,part.speed),part.clock,{source,
              compensationEligible:source==='online'&&part.compensationEligible===true,
              randomMode:'state',speed:part.speed,sealed:true,
              ...(part.legacyPricing?{legacyPricing:true}:{}),...(part.halfSecondPricing?{halfSecondPricing:true}:{}),
              ...(historicalOnline&&source==='online'?{historicalOnline:true}:{}),
              presentation:source==='offline'?'blocking':'quiet',external:true});
          }
          transferred++;
        }
      }finally{
        // Checkpoint the untransferred suffix if a recovery insertion fails.
        onlineIntervals.splice(0,transferred);
        if(trainingPrefix!==null)trainingPrefix-=transferred;
        onlineAccumulator=onlineIntervals.reduce((sum,p)=>clockMath.add(sum,p.source==='online'?p.clock:0),0);
        syncPendingLedger();
      }
      return {complete:true};
    }
    function start(){if(started)return;started=true;
      document.addEventListener('visibilitychange',handleVisibilityChange);
      // A timer can fire just before a complete cadence. Register only real
      // elapsed time at that boundary so a short prefix need not wait another tick.
      let alignmentTimer=null;
      const scheduledTick=()=>{if(alignmentTimer!==null){clearTimeout(alignmentTimer);alignmentTimer=null;}runMainTick();
        if(!bounded||importHold||isHidden()||!ready()||onlineBlocked()||onlineWork||deferredAction||queuedAction||manualQi||hasDiscardBarrier()||onlineIntervals.some(p=>p.source==='offline'))return;
        const available=onlineIntervals.reduce((n,p)=>n+p.clock*p.speed,0),missing=currentIncome()-available;
        if(!(available>epsilon&&missing>epsilon))return;
        const speed=gameSpeed();if(!(speed>0))return;const generation=schedulerGeneration;
        alignmentTimer=setTimeout(()=>{alignmentTimer=null;if(generation===schedulerGeneration&&!isHidden()&&!importHold)scheduledTick();},Math.max(1,Math.ceil((missing-epsilon)/speed*1000)));
      };window.setInterval(scheduledTick,context.logicIntervalMs);
    }
    return Object.freeze({setTrainingPrefix,trainingPrefix:()=>trainingPrefix,restoreSessionReservation(data){
 if(onlineWork||deferredAction||queuedAction||!data||data.index!==0||!Number.isFinite(data.seconds)||data.seconds<=0||onlineIntervals[0]?.source!=='online'||data.seconds>onlineIntervals[0].clock*onlineIntervals[0].speed+epsilon)throw Error('invalid saved reservation');
 const part=onlineIntervals[0];onlineWork={part,generation:schedulerGeneration,seconds:data.seconds,startedAt:onlineWatchdogNow(),job:context.prepareOnlineWork(data.seconds,data.segment)};watchOnlineReady(onlineWork);scheduleOnlineContinuation();
 },start,runMainTick,setLastTickAt,rebaseClock,resetAccumulators,getCommittedRates,markActionRatesHistorical,rateIdentity,publishCommittedRates,handleVisibilityChange,setNativeAppActive,
      canChangeForegroundSpeed,prepareSave,restoreClosedTime,handoffHistoricalOnline,handoffImportRecovery,enqueueForegroundAt,captureForegroundTime,beginImportHold,finishImportHold,
      invalidateOnlineScheduler,requestQiBatch,requestDeferredAction,requestActionBoundary,cancelDeferredAction,retryOnlineSettlement,beforePlayerAction,flushDiscardEffects,
      settlementStatus:()=>({bounded,stopped:!!onlineFailure||!!discardFailure,reason:discardFailure?.message||onlineFailure?.code||null,
        ...(onlineFailure?{retryScheduled:onlineFailure.retryAt!==undefined,overloadDuringFailure:lastOnlineFailure?.overloadDuringFailure||0}:{}),pendingDiscard:ledger().pendingDiscard||onlineIntervals.find(p=>p.source==='discard')||null}),
      isDeferredActionPending:()=>!!deferredAction||!!queuedAction,
      hasActionPrefix,
      isImportHoldActive:()=>!!importHold,
      onlineTiming,takeReadings,lastOnlineFailure:()=>lastOnlineFailure&&{...lastOnlineFailure},
      snapshot:()=>({lastTickAt,onlineAccumulator,tickRemaining,...(onlineFailure?{candidatePaused:true,timeoutFailures}:{}),...(lastOnlineFailure?{lastOnlineFailure:{...lastOnlineFailure}}:{}),...(trainingPrefix!==null?{trainingComboPrefix:trainingPrefix}:{}),onlineIntervals:onlineIntervals.map(part=>({...part}))}),
      restore,restoreAfterActionReset,
      getUnprocessedOnlineClockSeconds:()=>onlineAccumulator,
      getSimulationClockAccumulator:()=>onlineAccumulator});
  }});
}(window.WIS));

