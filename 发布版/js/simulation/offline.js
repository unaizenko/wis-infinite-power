(function defineSimulationOffline(WIS) {
  "use strict";

  WIS.Simulation = WIS.Simulation || {};
  const clockMath=WIS.Simulation.SettlementClock;
  function validateConfirmedSources(value) {
    if(value==null)return null;
    if(typeof value!=="object"||Array.isArray(value)||value.version!==1||
        ["online","offline","unknown"].some(key=>typeof value[key]!=="boolean"))
      throw Error("结算来源展示元数据无效");
    return {version:1,online:value.online,offline:value.offline,unknown:value.unknown};
  }
  const buildsWithMissingDaluoVictories = new Set([
    "release-0.3.2.0-20261206", "release-0.3.2.0-apk-20261206",
    "release-0.3.2.0-tap-20261206", "dev-0.3.2.0-20261206-release"
  ]);
  // A failed batch payment remains payable at the same FIFO cursor, even
  // when this session itself was restored. Other load-loss rules are unchanged.
  function batchPaymentPause(diagnostic) {
    const error=diagnostic?.error;
    return diagnostic?.legacyBatchRetryFailed===true || error?.code==='closed-form-batch' || error?.code==='legacy-payment-deficit' || error?.message==='Closed treasure unpaid inventory' ||
      (error?.code==='amount-unresolved' && ['Batch purchase proof budget exhausted',
        'Unrepresentable batch successor','Geometric purchase proof unresolved'].includes(error.message));
  }
  // This is a restore decision, never a second runner. The existing owner
  // persists the unpaused queue before dispatching its first recovery tick.
  const batchRetryBuild=id=>/^release-0\.3\.3\.10(?:-tap|-apk)?-20261213$/.test(id);
  const groupsBuild='release-0.3.3.5-tap-20261211',scienceBuild='release-0.4.1.0-tap-20261220';
  const treeBuild='release-0.3.2.3-20261207',productBuild='release-0.3.3.8-tap-20261212';
  // Evaluate evidence before migration clears a predictor or changes a
  // cadence. A second migration may reject a retry, never enable it again.
  function blockPlanRetry(snapshot){
    const build=snapshot.pauseReason?.occurredBuild,rule=snapshot.settlementRule;
    const specific=build===groupsBuild||build===treeBuild||build===productBuild||build===scienceBuild;
    if(!specific&&!batchRetryBuild(build))return false;
    if(snapshot.fastForwardUsed||snapshot.fastForwardMetrics!=null||snapshot.tasks[0].fastForward!=null)return true;
    if(!specific)return ![4,5,6,7].includes(rule);
    const head=snapshot.tasks[0];
    if((rule!==6&&rule!==7&&(build===scienceBuild||rule!==4))||head.playerRetained||head.legacyPricing)return true;
    // These releases recorded the untouched queue's complete clock total.
    // Preserve the refusal marker when re-saving would recompute that field.
    return snapshot.totalClockSeconds!==snapshot.tasks.reduce((sum,t)=>sum+t.clockSeconds,0);
  }
  function untouchedPlan(snapshot){
    const p=snapshot.pauseReason,h=snapshot.tasks[0];
    return snapshot.version===2&&snapshot.numericModelVersion===2&&[4,5,6,7].includes(snapshot.settlementRule)&&
      snapshot.paused===true&&snapshot.awaitingStart===false&&snapshot.awaySuspended===false&&
      !snapshot.workerRecovery&&snapshot.processedGameSeconds===0&&snapshot.processedClockSeconds===0&&
      p?.type==='offline-catch-up-paused'&&p.reason==='online-plan-failed'&&p.eventCommitted===false&&
      p.reportedProcessedSeconds===0&&!p.legacyBatchRetryFailed&&!p.legacyBatchRetryBlocked&&!h.legacyBatchRetry&&
      h.source==='online'&&h.randomMode==='state'&&h.sealed===true&&!h.fastForward&&
      (h.compensationEligible===false||h.compensationEligible===true&&p.task?.legacyRetryUsed===false)&&h.logicalTickRemaining===0&&h.speed===1&&h.clockSeconds===h.gameSeconds&&
      h.unverifiableBatchPrecision===false&&h.clockCursor===0&&typeof h.id==='string'&&h.id.length>0&&
      p.task?.id===h.id&&p.task.clockCursor===h.clockCursor&&
      p.requestedStepSeconds===h.gameSeconds&&p.task.remainingGameSeconds===h.gameSeconds&&
      p.task.remainingClockSeconds===h.clockSeconds&&h.clockSeconds>0;
  }
  function canRetryLegacyBatchPause(snapshot) {
    const p=snapshot.pauseReason,h=snapshot.tasks[0],e=p?.error;
    const proofBudget=batchRetryBuild(p?.occurredBuild)&&e?.name==='Error'&&
      e.code==='amount-unresolved'&&e.message==='Batch purchase proof budget exhausted';
    // The 0.3.3.5 Tap planner failed before producing a candidate. Only this
    // specific stack and unconsumed online unit may use the protected retry.
    const missingGroups=p?.occurredBuild===groupsBuild&&
      p.planningBudgetExhaustions===0&&p.task?.legacyRetryUsed===false&&h?.compensationEligible===false&&
      e?.name==='TypeError'&&e.code===null&&e.message==="Cannot read properties of undefined (reading 'groups')"&&
      typeof e.stack==='string'&&/\bat run \(/.test(e.stack)&&/\bwithWork\b/.test(e.stack)&&
      /\bwithBudget\b/.test(e.stack)&&/\brunSlice\b/.test(e.stack);
    return (proofBudget||missingGroups)&&p.occurredRule===4&&h.gameSeconds===0.1&&untouchedPlan(snapshot);
  }
  // These old planners failed before assigning a payment or advancing a
  // cursor. Keep the ordinary recovery runner, cadence and eligibility.
  // Nothing here may convert, skip or confirm a failed step on its own.
  function canResumeFixedPlan(snapshot){
    const p=snapshot.pauseReason,h=snapshot.tasks[0],e=p.error;
    if(e?.name!=='Error'||typeof e.stack!=='string'||p.planningBudgetExhaustions!==0||
       p.task?.legacyRetryUsed!==false||h.compensationEligible!==false||h.playerRetained||
       h.gameSeconds>WIS.Core.Config.fixedSettlement.onlineBacklogSeconds||!untouchedPlan(snapshot))return false;
    const has=(...names)=>names.every(name=>e.stack.includes(name+' ('));
    if(p.occurredBuild===scienceBuild)
      return p.occurredRule===6&&(snapshot.settlementRule===6||snapshot.settlementRule===7&&h.halfSecondPricing)&&h.gameSeconds===0.5&&
        e.code===null&&e.message==='科幻宝物结算超过单段容量'&&has('at drop','Object.settle','at postNaturalIncome');
    if(p.occurredRule!==4||snapshot.settlementRule===5||h.legacyPricing)return false;
    if(p.occurredBuild===treeBuild)
      return e.code===null&&e.message==='Closed treasure migration cannot round down'&&
        has('Object.down','at fundingFloor','at settleFunding','at solveTreeBatch');
    if(p.occurredBuild===productBuild)
      return e.code==='amount-unresolved'&&e.message==='Quantity product digit capacity'&&
        has('at digits','at appendArithmeticRow','at collectAdditionSteps');
    return false;
  }
  function isFixedSettlementPause(snapshot,allowBatchRetry) {
    const pause = snapshot.pauseReason, head = snapshot.tasks[0];
    // Only restart the failed unit at its confirmed cursor. A fresh failure on this build remains paused.
    if (!pause || pause.occurredBuild === WIS.Core.Build.buildId ||
        pause.eventCommitted !== false || pause.reportedProcessedSeconds !== 0 ||
        typeof head.id !== "string" || pause.task?.id !== head.id || !Number.isFinite(head.clockCursor) ||
        pause.task.clockCursor !== head.clockCursor) return false;
    if (allowBatchRetry && (canRetryLegacyBatchPause(snapshot) || canResumeFixedPlan(snapshot))) return true;
    if (pause.occurredRule !== 4) return false;
    const error = pause.error;
    if (typeof error?.stack !== "string") return false;
    const offlinePlan = head.source === "offline" && pause.reason === "fixed-income-failed";
    if (pause.occurredBuild === "release-0.2.1.1-20261109")
      return offlinePlan && error.name === "Error" && error.code === "amount-formula-unresolved" &&
        error.message === "complete-input formula could not be certified" &&
        /\bevaluateInWork\b/.test(error.stack) && /\bpowerOnePlusMinusOne\b/.test(error.stack);

    if (!buildsWithMissingDaluoVictories.has(pause.occurredBuild)) return false;
    const onlinePlan = head.source === "online" && (head.randomMode === "state" && pause.reason === "online-plan-failed" ||
      head.randomMode === "legacy" && pause.reason === "exception");
    return (offlinePlan || onlinePlan) && error.name === "TypeError" && typeof error.message === "string" &&
      error.message.includes("undefined") && error.message.includes("length") &&
      /\bcompletionCount\b/.test(error.stack) && /\btotalCompletionCount\b/.test(error.stack);
  }
  // A controller-owned identity survives repeated status publications and UI
  // teardown. Retrying the same queue cursor/error does not create a new alert.
  function createPauseNotices() {
    let shown = null;
    const identity = status => JSON.stringify([status.pauseReason?.reason,
      status.pauseReason?.error?.name, status.pauseReason?.error?.message,
      status.pauseReason?.task?.clockCursor ?? null]);
    return Object.freeze({claim(status) {
      if (status?.phase !== 'paused') return false;
      const id = identity(status); if (shown === id) return false;
      shown = id; return true;
    }, reset() { shown = null; }});
  }
  // UI scheduling and the simulation owner must agree, including after a queued command.
  function canAutoConvertFailure(status) {
    return status?.phase === 'paused' && status.pauseOrigin === 'current' &&
      status.sessionSource === 'offline' && status.autoConversionSourcesSafe === true &&
      status.convertibleClockSeconds > 0 && !status.protectedBatchRetry && !status.treasureRecovery?.active &&
      status.pauseReason?.eventCommitted === false && status.pauseReason.reportedProcessedSeconds === 0;
  }
  WIS.Simulation.Offline = Object.freeze({
    canAutoConvertFailure,
    validateConfirmedSources, blockPlanRetry, createPauseNotices,
    create(context) {
      if(context.useWorker===true)return WIS.Simulation.OfflineWorker.create(context);
      const {
        getState, advanceGameStep,
        beginTransaction, endTransaction, recordCurrentAchievements,
        notifyNewAchievements, markAchievementsDirty, showNotice, requestRender,
        formatElapsedTime, format, resetOnlineAccumulators,
        snapshotState, restoreState,
        tianNiPearlCount, fitnessMembershipCardCount, superLollipopCount, skyCrystalCount,
        fiveSpiritStoneCount, cosmicFiberCount, cosmicWillCount, baLingChiCount, phantomHeavenMirrorCount,
        mysticHeavenSacredTreeCount, mysticHeavenSpiritSlayingSwordCount
      } = context;
      const CONFIG = WIS.Core.Config;
      const { BN, ZERO, add, sub, mul, max: maxBN, gt } = WIS.Core.BigNum;
      const resourceKeys = ["joules", "power", "mana", "immortalPower"];
      const epsilon = context.epsilon;
      const phasePeriodSeconds = context.simulationStepSeconds;
      const logicalStepSeconds = CONFIG.fixedSettlement.discreteCadenceSeconds ?? phasePeriodSeconds;
      const usesExactTicks = typeof snapshotState === "function" && typeof restoreState === "function";
      const offlineMaxSteps = CONFIG.offlineMaxSteps;
      const frameBudgetMs = CONFIG.fixedSettlement.workBudgetMs;
      const ORIGINAL_TASK = "original";
      const catchUpTasks = [];
      const restoredSegmentIds=new Set();
      let pendingCatchUpSeconds = 0;
      let pendingCatchUpClockSeconds = 0;
      let catchUpInProgress = false;
      let presentation = null, awaySuspended = false, internalWork = false;
      let catchUpGeneration = 0;
      let catchUpPromise = null;
      let catchUpResolver = null;
      let catchUpNoticePromise = null;
      let catchUpPaused = false;
      let catchUpPauseReason = null;
      // Independent of `paused`: this is the temporary handoff/paint gate.
      // Blocking debt is registered without starting settlement; the UI releases
      // it after import commit and paint. Player/error pauses require retry.
      let catchUpAwaitingStart = false;
      let catchUpStartReason = null;
      const pauseNotices = createPauseNotices();
      const loadedRecoveryTasks = new WeakSet(), retriedBatchHeads = new WeakSet();
      function paymentLocked(){
        return protectedBatchHead()||catchUpPaused&&batchPaymentPause(catchUpPauseReason);
      }
      function protectedBatchHead() { return retriedBatchHeads.has(catchUpTasks[0]); }
      function markLoadedRecovery() {
        for (const task of catchUpTasks) if(!task.playerRetained)loadedRecoveryTasks.add(task);
      }
      function retainPlayerTask(task){
        if(task.source!=='online')return;
        task.playerRetained=true;
        loadedRecoveryTasks.delete(task);
      }
      let pauseRestored = false;
      let catchUpSessionBefore = null;
      let catchUpSessionStartedAt = 0;
      let catchUpSessionProcessedClockSeconds = 0;
      let catchUpOriginalClockSeconds = 0;
      let catchUpOriginalProcessedClockSeconds = 0;
      let catchUpPlanningBudgetExhaustions = 0;
      let catchUpCompletedReport = "";
      let catchUpCompleted = false;
      const freshConfirmedSources=()=>({version:1,online:false,offline:false,unknown:false});
      let confirmedSources=freshConfirmedSources();
      // Provenance only. Amounts/cursors stay in the existing time/resource ledger.
      function sessionSourceView() {
        let online=confirmedSources.online,offline=confirmedSources.offline;
        let onlineSeconds=0,offlineSeconds=0,discardClock=0;
        let safeMarkers=true;
        for(const task of catchUpTasks)if(task.remainingGameSeconds>epsilon){
          if(task.source==='online'){online=true;onlineSeconds+=task.remainingGameSeconds;}
          else if(task.source==='offline'){offline=true;offlineSeconds+=task.remainingGameSeconds;}
          else {
            discardClock=clockMath.add(discardClock,task.remainingClockSeconds);
            if(task.reason!=='online-overload')safeMarkers=false;
          }
        }
        return {sessionSource:confirmedSources.unknown?'unknown':online&&offline?'mixed':online?'online':offline?'offline':'unknown',
          onlinePendingGameSeconds:onlineSeconds,offlinePendingGameSeconds:offlineSeconds,
          pendingDiscardClockSeconds:discardClock,
          autoConversionSourcesSafe:offline&&!online&&!confirmedSources.unknown&&safeMarkers&&
            !getState().core.runtime.timeLedger.pendingDiscard};
      }
      let lastCheckpointAt = 0;
      let sessionGains = resourceKeys.map(() => ZERO);
      let sessionErrorEstimates = resourceKeys.map(() => ZERO);
      let sessionErrorTerms = resourceKeys.map(() => []);
      // Older recovery snapshots call the number of completed units
      // "logicalTicks". The public status reports actual exact substeps,
      // completed units and frozen batches separately. Keep the file shape.
      function freshDiscreteMetrics(){
        return {logicalTicks:0,exactTicks:0,batches:0,largestBatch:0,
          probes:0,rejectedBatches:0,verification:"not-evaluated"};
      }
      function statusMetrics(){
        return Object.freeze({...discreteMetrics,commits:discreteMetrics.logicalTicks,
          logicalTicks:discreteMetrics.exactTicks});
      }
      let discreteMetrics=freshDiscreteMetrics();
      let sessionProcessedGameSeconds = 0;
      let offlineSegmentBudget = null;
      let workerRecovery = null;
      let fastForwardUsed = false;
      let fastForwardMetrics = null;
      let throughputSample = null, recentThroughput = null, estimateStable = false;
      let recentCounterPoint=null,recentFastForward=null;
      const settlementCosts={checkpointMs:0,checkpointCount:0,maxSyncWorkMs:0,slices:0};
      function sampleRecoveryWindow(now,processed){
        const old=recentCounterPoint;
        if(old&&now-old.now<2000)return;
        const {exactTicks,batches,logicalTicks:commits}=discreteMetrics;
        recentCounterPoint={now,processed,exactTicks,batches,commits};
        if(!old||processed<old.processed){recentFastForward=null;return;}
        // Do not manufacture ticks by dividing a frozen duration by the
        // live cadence. These counts belong to this recovery session only.
        recentFastForward={
          windowSeconds:(now-old.now)/1000,processedGameSeconds:processed-old.processed,
          commits:commits-old.commits,exactTicks:exactTicks-old.exactTicks,batches:batches-old.batches,
          originalFrames:exactTicks-old.exactTicks,mergedFrames:batches-old.batches,
          trialFrames:0,predictionCalls:0,modelBuildCalls:0,spanHistogram:{},reasonCounts:{},
          noEffectiveMerge:false,executionReference:discreteMetrics.verification
        };
      }
      function sampleThroughput() {
        const now=catchUpClockNow(),processed=sessionProcessedGameSeconds;
        if(catchUpPhase()!=="running"){
          throughputSample=null;recentThroughput=null;estimateStable=false;recentCounterPoint=null;return;
        }
        sampleRecoveryWindow(now,processed);
        if(!throughputSample){throughputSample={now,processed};return;}
        const elapsed=(now-throughputSample.now)/1000;
        if(elapsed<.1)return;
        const speed=(processed-throughputSample.processed)/elapsed;
        estimateStable=recentThroughput>0&&speed>0&&speed/recentThroughput>.4&&speed/recentThroughput<2.5;
        recentThroughput=speed>0&&Number.isFinite(speed)?speed:null;
        throughputSample={now,processed};
      }
      const catchUpStatusListeners = new Set();
      let yieldChannel = null;
      let treasureRecoveryJob=null,treasureRecoveryResult=null;
      const hostYieldQueue = [];

      function offlineProgressSnapshot() {
        const state = getState();
        return {
          joules: state.joules,
          power: state.power,
          mana: state.mana,
          immortalPower: state.immortalPower,
          pearls: tianNiPearlCount(),
          fitnessCards: fitnessMembershipCardCount(),
          superLollipops: superLollipopCount(),
          skyCrystals: skyCrystalCount(),
          fiveSpiritStones: fiveSpiritStoneCount(),
          cosmicFibers: cosmicFiberCount(),
          cosmicWills: cosmicWillCount(),
          baLingChi: baLingChiCount(),
          phantomHeavenMirror: phantomHeavenMirrorCount(),
          mysticHeavenSacredTree: mysticHeavenSacredTreeCount(),
          mysticHeavenSpiritSlayingSword: mysticHeavenSpiritSlayingSwordCount()
        };
      }

      function formatOfflineProgressReport(safeElapsed, before, { force = false } = {}) {
        const source=sessionSourceView().sessionSource;
        if(source==='online')return force ? "在线进度追赶完成" : "";
        const label=source==='offline'?"离线":source==='mixed'?"混合恢复（含在线追赶与离线结算）":"游戏进度恢复（部分历史来源未知）";
        if (!force && safeElapsed < CONFIG.offlineNoticeMinSeconds) return "";
        const gains = [
          [sessionGains[0], "J"],
          [sessionGains[1], "战力"],
          [sessionGains[2], "法力"],
          [sessionGains[3], "仙灵力"]
        ].filter(([gain]) => gt(gain, ZERO)).map(([gain, name]) => `${format(gain)} ${name}`);
        const treasureGains = [
          [sub(tianNiPearlCount(), before.pearls), "枚仙道·天逆珠"],
          [sub(fitnessMembershipCardCount(), before.fitnessCards), "张健身房会员卡"],
          [sub(superLollipopCount(), before.superLollipops), "个超级棒棒糖"],
          [sub(skyCrystalCount(), before.skyCrystals), "枚天晶"],
          [sub(fiveSpiritStoneCount(), before.fiveSpiritStones), "枚五灵石"],
          [sub(cosmicFiberCount(), before.cosmicFibers), "缕宇宙纤维"],
          [sub(cosmicWillCount(), before.cosmicWills), "份宇宙意志"],
          [sub(baLingChiCount(), before.baLingChi), "柄仙道·八灵尺"],
          [sub(phantomHeavenMirrorCount(), before.phantomHeavenMirror), "面仙道·幻天镜"],
          [sub(mysticHeavenSacredTreeCount(), before.mysticHeavenSacredTree), "株仙道·玄天圣树"],
          [sub(mysticHeavenSpiritSlayingSwordCount(), before.mysticHeavenSpiritSlayingSword), "柄仙道·玄天斩灵剑"]
        ];
        treasureGains.forEach(([gain, name]) => {
          if (gt(gain, ZERO)) gains.push(`${format(gain, 0)}${name}`);
        });
        return gains.length > 0
          ? `${label} ${formatElapsedTime(safeElapsed)}，获得 ${gains.join("、")}`
          : `${label} ${formatElapsedTime(safeElapsed)}，当前没有可自动获取的资源`;
      }

      let lastInputYieldAt=-Infinity;
      function yieldForFirstPaint(requirePaint = false, privateCandidate = false, offlineTail = false) {
        if (typeof context.yieldToHost === "function") return context.yieldToHost(privateCandidate,offlineTail);
        // rAF callbacks run before paint. A second frame lets the running panel
        // render between callbacks before the async worker resumes. Ordinary
        // continuation slices retain their existing host-task yield cadence.
        if (requirePaint && typeof window.requestAnimationFrame === "function" && !document.hidden) {
          return new Promise(resolve => window.requestAnimationFrame(() => window.requestAnimationFrame(resolve)));
        }
        // Periodically use the timer task source as well as MessageChannel.
        // Reposting one task source continuously can crowd out input/rendering.
        const now=performance.now();
        if(now-lastInputYieldAt>=100){lastInputYieldAt=now;return new Promise(resolve=>window.setTimeout(resolve,0));}
        // A real host task, not a Promise/microtask loop. Repeated zero-delay
        // timers are clamped (and can cost ~16ms on desktop), dominating short
        // 3ms planning slices. MessageChannel still lets input/painting run
        // between slices without adding an artificial timer delay to each one.
        if (typeof window.MessageChannel !== "function") {
          return new Promise((resolve) => window.setTimeout(resolve, 0));
        }
        if (!yieldChannel) {
          yieldChannel = new window.MessageChannel();
          yieldChannel.port1.onmessage = () => {
            const resolve = hostYieldQueue.shift();
            if (hostYieldQueue.length === 0) {
              // Optional Node methods keep command-line validation alive only
              // while a recovery actually has a scheduled continuation.
              yieldChannel.port1.unref?.();
              yieldChannel.port2.unref?.();
            }
            resolve?.();
          };
          yieldChannel.port1.unref?.();
          yieldChannel.port2.unref?.();
        }
        return new Promise((resolve) => {
          hostYieldQueue.push(resolve);
          yieldChannel.port1.ref?.();
          yieldChannel.port2.ref?.();
          yieldChannel.port2.postMessage(null);
        });
      }

      function catchUpClockNow() {
        if (typeof context.clockNow === "function") return context.clockNow();
        return typeof performance !== "undefined" && typeof performance.now === "function"
          ? performance.now()
          : Date.now();
      }

      function catchUpTreasureKey() {
        const state = getState();
        return JSON.stringify([state.meta?.treasures ?? state.treasureImprints ?? {},
          state.meta?.treasureStockResidual ?? {},
          [state.naturalTreasureLevel,state.explorationRewards?.levelResidual], state.unlockedAchievements?.seizeFoundation]);
      }

      function catchUpPhase() {
        if (catchUpPaused) return "paused";
        if (catchUpInProgress) return "running";
        if (catchUpCompleted) return "completed";
        return "idle";
      }

      // Diagnostic only; candidates and their partial gains never cross this boundary.
      function getCalculationProgress(){
        const task=catchUpTasks[0],progress=task?.fixedWork?.progress?.();
        return progress?{taskId:task.id,...progress}:null;
      }
      function getCatchUpStatus() {
        const phase = catchUpPhase();
        const sourceView=sessionSourceView();
        // Automatic online work is a background task, even if clock pressure
        // temporarily stops new foreground input. Presentation must not turn
        // that ordinary pressure-control cycle into a recurring modal.
        const inlineOnline=sourceView.sessionSource==='online'&&phase!=='paused'&&!treasureRecoveryJob;
        const processedClockSeconds = Math.max(0, catchUpSessionProcessedClockSeconds);
        const remainingClockSeconds = Math.max(0, pendingCatchUpClockSeconds);
        const totalClockSeconds = Math.max(0, catchUpOriginalClockSeconds);
        const originalClockSeconds = totalClockSeconds;
        const originalProcessedClockSeconds = Math.min(
          originalClockSeconds,
          Math.max(0, catchUpOriginalProcessedClockSeconds)
        );
        return Object.freeze({
          phase,
          historicalOnlinePending: !catchUpPaused && !awaySuspended && !treasureRecoveryJob &&
            pendingCatchUpSeconds > epsilon && catchUpTasks.every(task => task.sealed &&
              (task.source === 'discard' || task.source === 'online' && task.historicalOnline !== undefined)),
          calculation:getCalculationProgress(),
          treasureRecovery:treasureRecoveryJob?.status()||treasureRecoveryResult,
          locked: !!treasureRecoveryJob || (catchUpAwaitingStart && catchUpStartReason === "reward-selection" &&
            pendingCatchUpSeconds > epsilon) || phase === "paused" || (phase === "running"&&presentation==='blocking'&&!inlineOnline),
          // The runner remains idle during handoff/paint even though the UI
          // already presents recovery. Game time and income stay suspended.
          awaitingStart: catchUpAwaitingStart && pendingCatchUpSeconds > epsilon,
          startReason: catchUpAwaitingStart && pendingCatchUpSeconds > epsilon ? catchUpStartReason : null,
          foregroundClockPaused:catchUpPaused&&catchUpPauseReason?.reason==='player-paused'||
            catchUpAwaitingStart&&pendingCatchUpSeconds>epsilon,
          clockSuspended:!!treasureRecoveryJob||phase==='paused'||(catchUpAwaitingStart&&pendingCatchUpSeconds>epsilon)||
            ((phase==='running'||pendingCatchUpSeconds>epsilon)&&presentation==='blocking'),
          presentation: treasureRecoveryJob?'blocking':inlineOnline?'notice':presentation||'blocking',
          awaySuspended,
          waitingForFrame: catchUpTasks[0]?.source==='online'&&!catchUpTasks[0]?.sealed&&catchUpTasks[0]?.remainingGameSeconds<phasePeriodSeconds-epsilon,
          // Display metadata from the actual queue head; never infer old eligibility from current credit.
          currentSource: catchUpTasks[0] ? Object.freeze({
            source:catchUpTasks[0].source,
            compensationEligible:catchUpTasks[0].compensationEligible === true,
            clockRatio:catchUpTasks[0].remainingGameSeconds>epsilon
              ? catchUpTasks[0].remainingClockSeconds/catchUpTasks[0].remainingGameSeconds : 0
          }) : null,
          pendingGameSeconds: Math.max(0, pendingCatchUpSeconds),
          pendingClockSeconds: remainingClockSeconds,
          ...sourceView,
          ...(paymentLocked()?{protectedBatchRetry:true,autoConversionSourcesSafe:false}:{}),
          ...(catchUpPaused?{skipOnline:skipPreview(),retrySkip:skipPreview(true)}:{}),
          convertibleClockSeconds: paymentLocked()?0:offlineCreditSeconds(),
          compensation: {...getState().core.runtime.compensation},
          processedClockSeconds,
          totalClockSeconds,
          originalClockSeconds,
          originalProcessedClockSeconds,
          originalPendingClockSeconds: Math.max(0, originalClockSeconds - originalProcessedClockSeconds),
          progress: originalClockSeconds > epsilon
            ? Math.max(0, Math.min(1, originalProcessedClockSeconds / originalClockSeconds))
            : phase === "completed" ? 1 : 0,
          overallProgress: totalClockSeconds > epsilon
            ? Math.max(0, Math.min(1, processedClockSeconds / totalClockSeconds))
            : phase === "completed" ? 1 : 0,
          startedAt: catchUpSessionStartedAt,
          pauseReason: catchUpPauseReason,
          ...(catchUpPaused&&catchUpTasks[0]?.playerRetained?{playerRetained:true}:{}),
          pauseOrigin: catchUpPauseReason?.reason==="player-paused" ? "player" : catchUpPauseReason ? (pauseRestored?"history":"current") : null,
          report: catchUpCompletedReport,
          showAfterMs: originalClockSeconds >= CONFIG.offlineNoticeMinSeconds ? 0 : 2000,
          queuedTaskCount: catchUpTasks.length,
          planningBudgetExhaustions: catchUpPlanningBudgetExhaustions,
          cumulativeResourceGains: Object.freeze([...sessionGains]),
          estimatedResourceErrors: usesExactTicks ? null : Object.freeze([...sessionErrorEstimates]),
          estimatedResourceErrorTerms: Object.freeze(sessionErrorTerms.map(terms =>
            Object.freeze(terms.map(term => Object.freeze({ ...term }))))),
          // Bounded snapshots do not promise a raw-relative error tolerance.
          resourceErrorTarget: null,
          resourceErrorMetric: 'layer-aware-coordinate',
          executionReference: "frozen-offline-v2",
          fixedSettlementMetrics: WIS.Simulation.FixedSegment.metrics(),
          fastForwardEnabled: true,
          fastForwardMetrics,
          fastForwardApplicable: true,
          sourceSupport: { supported: true, kind: "frozen-offline-v2" },
          segmentBudget: WIS.Simulation.CheckpointStrategy.snapshot(offlineSegmentBudget),
          actualThroughput: recentThroughput,
          recentFastForward: recentFastForward ? {...recentFastForward,spanHistogram:{...recentFastForward.spanHistogram},reasonCounts:{...recentFastForward.reasonCounts}} : null,
          estimatedWaitSeconds: estimateStable&&recentThroughput>0 ? pendingCatchUpSeconds/recentThroughput : null,
          estimateStatus: phase!=="running" ? "inactive" : estimateStable ? "available" : "sampling",
          settlementCosts: {...settlementCosts},
          onlineSegments: context.onlineMetrics?.()||null,
          recoveryElapsedSeconds: catchUpSessionStartedAt ? (Date.now() - catchUpSessionStartedAt) / 1000 : 0,
          logicalStepSeconds, phasePeriodSeconds,
          discreteMetrics: statusMetrics(),
          planningYieldReason: catchUpTasks[0]?.planningYieldReason || null
        });
      }

      function publishCatchUpStatus() {
        const diag=WIS.Simulation.FixedSegment.diagnostics;
        if(diag.enabled())diag.debt(catchUpTasks.filter(t=>t.source==='online').reduce((sum,t)=>sum+t.remainingGameSeconds,0));
        sampleThroughput();
        const status = getCatchUpStatus();
        catchUpStatusListeners.forEach((listener) => {
          try { listener(status); } catch (error) { console.error("WIS catch-up status listener failed.", error); }
        });
      }

      function subscribeCatchUpStatus(listener) {
        if (typeof listener !== "function") return () => {};
        catchUpStatusListeners.add(listener);
        listener(getCatchUpStatus());
        return () => catchUpStatusListeners.delete(listener);
      }

      function resetCatchUpSession() {
        restoredSegmentIds.clear();
        pauseNotices.reset();
        // The clearing point for the handoff/paint gate: session reset
        // covers cancel (new save / new recovery session), abandon, completion
        // acknowledgement and full conversion.
        catchUpAwaitingStart = false;
        catchUpStartReason = null;
        confirmedSources=freshConfirmedSources();
        presentation=null;
        fastForwardUsed = false; fastForwardMetrics = null;
        sessionGains = resourceKeys.map(() => ZERO);
        sessionErrorEstimates = resourceKeys.map(() => ZERO);
        sessionProcessedGameSeconds = 0;
        offlineSegmentBudget = null;
        workerRecovery = null;
        sessionErrorTerms = resourceKeys.map(() => []);
        discreteMetrics = freshDiscreteMetrics();
        recentCounterPoint = recentFastForward = null;
        catchUpSessionBefore = null;
        catchUpSessionStartedAt = 0;
        catchUpSessionProcessedClockSeconds = 0;
        catchUpOriginalClockSeconds = 0;
        catchUpOriginalProcessedClockSeconds = 0;
        catchUpPlanningBudgetExhaustions = 0;
        catchUpCompletedReport = "";
        catchUpCompleted = false;
      }

      function ensureCatchUpSession() {
        if (catchUpSessionBefore) return;
        sessionGains = resourceKeys.map(() => ZERO);
        sessionErrorEstimates = resourceKeys.map(() => ZERO);
        sessionProcessedGameSeconds = 0;
        offlineSegmentBudget = null;
        catchUpSessionBefore = offlineProgressSnapshot();
        catchUpSessionStartedAt = Date.now();
        catchUpSessionProcessedClockSeconds = 0;
        catchUpOriginalClockSeconds = 0;
        catchUpOriginalProcessedClockSeconds = 0;
        catchUpPlanningBudgetExhaustions = 0;
        catchUpCompletedReport = "";
      }

      function cancelCatchUp() {
        catchUpGeneration += 1;
        awaySuspended=false;
        pendingCatchUpSeconds = 0;
        pendingCatchUpClockSeconds = 0;
        catchUpTasks.length = 0;
        catchUpInProgress = false;
        catchUpPaused = false;
        catchUpPauseReason = null;
        resetCatchUpSession();
        resetOnlineAccumulators();
        const resolver = catchUpResolver;
        catchUpResolver = null;
        catchUpPromise = null;
        catchUpNoticePromise = null;
        if (resolver) resolver("");
        publishCatchUpStatus();
      }

      // Only the contiguous remainder of this absence converts. Never consume an
      // online/discard barrier or use accelerated game seconds as compensation.
      function convertTerminalRemainder(task,snapshot) {
        let count=1,clock=task.remainingClockSeconds,game=task.remainingGameSeconds;
        while(catchUpTasks[count]?.source==='offline'){
          const next=catchUpTasks[count++];
          clock=clockMath.add(clock,next.remainingClockSeconds);
          game=clockMath.add(game,next.remainingGameSeconds);
        }
        const state=getState(),receipt=state.cultivation.systems.science.offlineSettlement;
        if(!receipt)throw Error('缺少离线契约清算记录');
        const credit=WIS.Simulation.Compensation.usableSeconds(clock);
        if(credit){
          WIS.Simulation.Compensation.grant(state,credit);
          receipt.clockSeconds=credit;
        }
        // The head remains in place until transaction finalization. Its snapshot
        // already contains both cursors. The suffix has not started any work.
        snapshot.terminalTail=catchUpTasks.splice(1,count-1);
        task.remainingGameSeconds=task.remainingClockSeconds=0;
        pendingCatchUpSeconds=subtractFixedTime(pendingCatchUpSeconds,game);
        pendingCatchUpClockSeconds=subtractFixedTime(pendingCatchUpClockSeconds,clock);
        catchUpOriginalClockSeconds=clockMath.add(catchUpSessionProcessedClockSeconds,pendingCatchUpClockSeconds);
      }

      function offlineCreditSeconds() {
        return catchUpTasks.reduce((sum,task)=>task.source==='offline'
          ? clockMath.add(sum,task.remainingClockSeconds) : sum,0);
      }

      function applyRecoveryLoss(state,tasks,reason,{creditOffline=false}={}) {
        const ledger=state.core.runtime.timeLedger;
        const segments=tasks.map(task=>({source:task.source,clock:task.remainingClockSeconds,speed:task.speed,compensationEligible:task.compensationEligible,reason:task.reason}));
        // Foreground intervals outside this recovery FIFO keep their ownership.
        const pending=ledger.pendingDiscard;
        if(pending?.clock>0){
          const firstOffline=segments.findIndex(part=>part.source==='offline');
          segments.splice(firstOffline<0?segments.length:firstOffline,0,{source:'discard',...pending});
        }
        // Keep each confirmed negative clock boundary between the newly abandoned portions.
        let batch=[];
        for(const part of segments){
          // Only player conversions grant credit. An imported stale pause is a loss.
          if(creditOffline && part.source==='offline'){
            // Conversion skips production, but the absence still elapsed.
            if(state.cultivation.systems.science?.remaining){
              if(batch.length){WIS.Simulation.DiscardEffects.apply(state,batch,reason);batch=[];}
              const left=state.cultivation.systems.science?.remaining;
              if(left)WIS.Cultivation.Science.advanceContract(state,Math.min(part.clock,left),true);
            }
            continue;
          }
          if(part.source!=='discard'){batch.push(part);continue;}
          if(batch.length){WIS.Simulation.DiscardEffects.apply(state,batch,reason);batch=[];}
          WIS.Simulation.DiscardEffects.apply(state,[{source:'online',clock:part.clock,speed:part.speed??part.game/part.clock,compensationEligible:false}],part.reason);
        }
        if(batch.length)WIS.Simulation.DiscardEffects.apply(state,batch,reason);
        ledger.pendingDiscard=null;state.core.runtime.onlineCadenceRemaining=0;
        delete state.core.runtime.incomeWindow;delete state.core.runtime.legacyPricing;delete state.core.runtime.halfSecondPricing;
      }

      function abandonCatchUp() { return discardCatchUp('player-abandoned'); }

      // Ignore stale conversion clicks once the last offline segment has settled.
      function convertOfflineToCompensation(automatic=false) {
        // Recheck in the simulation owner. A queued command must not discard
        // new online debt or a player pause on an automatic request.
        if(automatic===true && !canAutoConvertFailure(getCatchUpStatus()))
          return {converted:false,clockSeconds:0};
        if(!(offlineCreditSeconds()>0))return {converted:false,clockSeconds:0};
        return abandonCatchUp();
      }

      function discardCatchUp(reason) {
        const refused={abandoned:false,converted:false,clockSeconds:0};
        if(paymentLocked() || treasureRecoveryJob || internalWork)return refused;
        if(reason!=='player-abandoned'){
          if(pendingCatchUpSeconds>epsilon)pauseCatchUp(catchUpDiagnostic('recovery-time-retained',catchUpTasks[0],0,null));
          return refused;
        }
        const pendingGame=pendingCatchUpSeconds,pendingClock=pendingCatchUpClockSeconds;
        if(!(pendingGame>epsilon))return refused;
        const clockSeconds=offlineCreditSeconds();
        const world=snapshotState(), tasks=[...catchUpTasks], onlineBoundary=context.snapshotOnlineBoundary?.();
        const online=tasks.filter(t=>t.source==='online');
        const discardedClockSeconds=online.reduce((sum,t)=>clockMath.add(sum,t.remainingClockSeconds),0);
        const discardedGameSeconds=online.reduce((sum,t)=>clockMath.add(sum,t.remainingGameSeconds),0);
        ++catchUpGeneration;invalidateSourceModels();
        const resolver=catchUpResolver;
        catchUpResolver=null;catchUpPromise=null;catchUpNoticePromise=null;catchUpInProgress=false;
        internalWork=true;
        let credit;
        try {
          const draft={...world,domain:WIS.Core.State.cloneForSimulation(world.domain)};
          // Keep loss barriers in FIFO order. A pure conversion leaves the online cadence alone.
          if(online.length || tasks.some(t=>t.source==='discard') || draft.domain.core.runtime.timeLedger.pendingDiscard)
            applyRecoveryLoss(draft.domain,tasks,reason,{creditOffline:true});
          else if(draft.domain.cultivation.systems.science?.remaining){
            const left=draft.domain.cultivation.systems.science.remaining;
            WIS.Cultivation.Science.advanceContract(draft.domain,Math.min(clockSeconds,left),true);
          }
          if(clockSeconds>0){
            credit=WIS.Simulation.Compensation.grant(draft.domain,clockSeconds);
            const receipt=draft.domain.cultivation.systems.science?.offlineSettlement;
            if(receipt&&world.domain.cultivation.systems.science?.remaining)receipt.clockSeconds=clockSeconds;
          }
          restoreState(draft);
          pendingCatchUpSeconds=0;pendingCatchUpClockSeconds=0;catchUpTasks.length=0;
          const now=Date.now();getState().lastUpdateAt=now;
          context.setLastTickAt?.(now);
          if(typeof context.checkpoint!=='function')throw Error('缺少持久保存接口，剩余时间保留');
          if(context.checkpoint()===false)throw Error('保存未被接受，剩余时间保留');
        } catch(error) {
          restoreState(world);if(onlineBoundary)context.restoreOnlineBoundary?.(onlineBoundary);
          catchUpTasks.splice(0,catchUpTasks.length,...tasks);
          pendingCatchUpSeconds=pendingGame;pendingCatchUpClockSeconds=pendingClock;
          pauseCatchUp(catchUpDiagnostic(clockSeconds>0?'conversion-checkpoint-failed':'discard-checkpoint-failed',tasks[0],0,null,error));
          resolver?.('');return {...refused,error:String(error?.message||error)};
        } finally {internalWork=false;}
        catchUpPaused=false;catchUpPauseReason=null;catchUpAwaitingStart=false;awaySuspended=false;
        if(credit)resetCatchUpSession();
        else {
          catchUpCompleted=true;catchUpCompletedReport='恢复已结束，已放弃未结算的在线积压';
          presentation='notice';
        }
        resolver?.('');publishCatchUpStatus();requestRender();
        return {abandoned:true,discardedGameSeconds,discardedClockSeconds,converted:!!credit,clockSeconds,
          ...(credit?{balance:credit.balance,conversionId:credit.lastConversion}:{})};
      }

      function newTimeSegmentId() {
        const old=getState().core.runtime.timeLedger;
        if(!old||![1,2].includes(old.version)||!Number.isSafeInteger(old.nextId+1))throw Error("时间片段序号不可用");
        // A restored queue can predate the saved counter. Preserve existing
        // IDs (including pause evidence), and only advance on allocation.
        let id=old.nextId;
        while(id<Number.MAX_SAFE_INTEGER&&restoredSegmentIds.has('segment-'+id))id++;
        if(!Number.isSafeInteger(id+1))throw Error("时间片段序号不可用");
        getState().core.runtime.timeLedger={...old,nextId:id+1};
        return 'segment-'+id;
      }

      function makeCatchUpTask(safeElapsed,safeClock,options={}) {
        const task = {
          category: ORIGINAL_TASK,
          ...(options.source==='online'&&options.legacyPricing===true?{legacyPricing:true}:{}),
          ...(options.source==='online'&&options.halfSecondPricing===true?{halfSecondPricing:true}:{}),
          id: options.id??newTimeSegmentId(),
          source: options.source==='discard'?'discard':options.source==='online'?'online':'offline',
          ...(options.source==='discard'?{reason:options.reason,...(options.originalCompensationEligible?{originalCompensationEligible:true}:{})}:{}),
          ...(options.source==='online'&&options.sealed!==false&&options.randomMode==='state'&&typeof options.historicalOnline==='boolean'?{historicalOnline:options.historicalOnline}:{}),
          compensationEligible: options.source==='online'&&options.compensationEligible===true,
          randomMode: options.randomMode==='state'?'state':'legacy',
          speed: options.speed??(safeClock>0?safeElapsed/safeClock:1),
          sealed: options.sealed!==false,
          clockCursor: Math.max(0,Number(options.clockCursor)||0),
          started: false,
          gameSeconds: safeElapsed,
          clockSeconds: safeClock,
          remainingGameSeconds: safeElapsed,
          remainingClockSeconds: safeClock,
          remainingSteps: offlineMaxSteps,
          treasureFallbackMode: false,
          treasureBatchMode: false,
          optimizationDisabled: false,
          legacyRetryUsed: false,
          pendingTreasureEvent: null,
          planningYieldReason: null,
          currentStepUsesBudgetFallback: false,
          treasurePlanningContinuation: null,
          adaptivePlanningContinuation: null,
          planningWork: null,
          cooperativePlanning: false,
          consecutivePlanningYields: 0,
          currentStepRemaining: 0,
          currentClockRemaining: 0,
          currentOuterStepGameSeconds: 0,
          currentOuterStepClockSeconds: 0,
          currentStepDiscreteEvents: 0,
          currentPartRemaining: 0,
          remainingParts: [],
          currentErrorEstimate: resourceKeys.map(() => ZERO),
          preparedStepPlan: null
        };
        return task;
      }

      function invalidateOnlineRecoveryWork() {
        const task=catchUpTasks[0];
        if(!task?.onlineWork)return;
        // Exact online work checks the entire input domain, including preferences.
        // Only the uncommitted candidate goes away; the FIFO cursor remains live.
        task.onlineWork.close();
        task.onlineWork=null;
      }

      function invalidateSourceModels() {
        for(const task of catchUpTasks){task.onlineWork?.close?.();task.onlineWork=null;task.onlineToken=null;task.fixedWork?.close?.();task.fixedWork=null;task.fixedToken=null;task.macroPlan=null;
          clearAssignedCatchUpStep(task);}
      }

      function appendCatchUpTask(elapsedSeconds,clockSeconds=elapsedSeconds,options={}) {
        const task=enqueueTask(elapsedSeconds,clockSeconds,options);
        if(task)publishCatchUpStatus();
        return task;
      }

      // Snapshot restoration publishes only after all FIFO metadata has been installed.
      function enqueueTask(elapsedSeconds,clockSeconds,options={}) {
        const safeElapsed=Number(elapsedSeconds),safeClock=Number(clockSeconds);
        if(!(safeElapsed>0))return null;
        if(!Number.isFinite(safeElapsed)||!Number.isFinite(safeClock)||safeClock<0)throw Error("入队时间无效");
        if(!catchUpInProgress&&!catchUpPaused&&!catchUpTasks.length&&catchUpCompleted)resetCatchUpSession();
        ensureCatchUpSession();
        const tail=options.mergeWithTail?catchUpTasks[catchUpTasks.length-1]:null;
        const source=options.source==='discard'?'discard':options.source==='online'?'online':'offline';
        const eligible=source==='online'&&options.compensationEligible===true;
        const speed=options.speed??(safeClock>0?safeElapsed/safeClock:1);
        const canMerge=tail&&!tail.started&&source!=='discard'&&
          tail.source===source&&tail.legacyPricing===options.legacyPricing&&tail.halfSecondPricing===options.halfSecondPricing&&tail.historicalOnline===options.historicalOnline&&tail.compensationEligible===eligible&&tail.speed===speed&&
          tail.randomMode===(options.randomMode==='state'?'state':'legacy')&&tail.sealed===(options.sealed!==false);
        const previousTail=catchUpTasks[catchUpTasks.length-1];
        if(previousTail&&!canMerge&&previousTail.source==='online')previousTail.sealed=true;
        let task;
        if(canMerge){task=tail;task.gameSeconds+=safeElapsed;task.clockSeconds+=safeClock;
          task.remainingGameSeconds+=safeElapsed;task.remainingClockSeconds+=safeClock;}
        else {task=makeCatchUpTask(safeElapsed,safeClock,options);catchUpTasks.push(task);}
        if(!options.alreadyPending){pendingCatchUpSeconds+=safeElapsed;pendingCatchUpClockSeconds+=safeClock;catchUpOriginalClockSeconds+=safeClock;}
        if(options.presentation==='quiet'&&presentation===null)presentation='quiet';
        else if(presentation===null||options.presentation==='blocking')presentation='blocking';
        if(source==='offline'||pendingCatchUpClockSeconds>5+epsilon)presentation='blocking';
        return task;
      }

      function retryHistoricalAsExact(task,error) {
        // Some numeric error codes also represent invalid input. Only recognized
        // range/proof limits may retire this segment's optional frozen calculation.
        const message=error?.capacityReason??(typeof error?.message==='string'?error.message.split(' [WIS capacity] ',1)[0]:error?.message), code=error?.code;
        const capacity=code==='amount-unresolved'&&(
          /^Quantity (?:product (?:digit|factor|input|term|expansion|repetition)|decimal product) capacity$/.test(message)||
          /^quantity (?:repetition exceeds|leaves exceed|page exceeds) capacity$/.test(message)||
          message==='quantity scale exceeds exact factor capacity'||message==='quantity projection unresolved');
        const precision=code==='precision-stalled'||
          code==='amount-formula-unresolved'&&['complete-input formula could not be certified','discrete exponent capacity'].includes(message)||
          code==='rank-cost-unresolved'&&['exact rational digit capacity','rational expansion capacity','power proof exceeds exact local capacity','adjacent cost cannot be certified within capacity'].includes(message);
        if(!capacity&&!precision)return false;
        task.historicalOnline=false;
        try {checkpointCatchUp(true);}
        catch(writeError){pauseCatchUp(catchUpDiagnostic('checkpoint-failed',task,0,null,writeError));}
        return true;
      }

      // Only sealed, equivalent historical online tasks may share this pricing
      // window. clockCursor is the persisted wall-clock prefix, including on retry.
      function exactHistory(task) {
        const state=getState();
        return task.source==='online'&&task.historicalOnline===true&&task.sealed&&
          !state.activeChallenge&&!state.meta.infinity.ringChallengeActive&&!state.meta.infinity.daluoPath&&
          task.remainingClockSeconds>0&&
          task.randomMode==='state'&&!task.compensationEligible&&!task.optimizationDisabled&&
          !task.unverifiableBatchPrecision&&!retriedBatchHeads.has(task)&&
          (CONFIG.fixedSettlement.version>=6&&!task.legacyPricing||WIS.Core.Registries.isCultivationActive(getState(),'immortal'));
      }
      function exactHistoryLeft(task){
        return Math.max(0,clockMath.subtract(CONFIG.fixedSettlement.historicalOnlineMinSeconds,
          clockMath.multiply(task.clockCursor,task.speed)));
      }
      function historicalOnlineDuration(task) {
        if(task.historicalOnline!==true||task.source!=='online'||!task.sealed||task.randomMode!=='state'||
            task.optimizationDisabled||task.unverifiableBatchPrecision||!context.prepareFixedWork||
            (exactHistory(task)?exactHistoryLeft(task)>epsilon:
              task.remainingGameSeconds<CONFIG.fixedSettlement.historicalOnlineMinSeconds))return 0;
        const state=getState(),infinity=state.meta.infinity;
        if(state.cultivation?.systems?.mystic&&WIS.Cultivation.Mystic.enabled(state))return 0;
        if(state.activeChallenge||infinity.ringChallengeActive||infinity.daluoPath||
            task.compensationEligible&&WIS.Simulation.Compensation.eligibleAtEnqueue(state))return 0;
        const cadence=task.logicalTickRemaining||state.core.runtime.onlineCadenceRemaining;
        // Finish a partially earned ordinary beat with its original action/roll rules.
        if(!exactHistory(task)&&cadence>epsilon&&cadence<phasePeriodSeconds-epsilon)return 0;
        return task.remainingGameSeconds;
      }

      function onlineBridgeSeconds(task) {
        const limit=pendingCatchUpSeconds>2?CONFIG.fixedSettlement.onlineBacklogSeconds:CONFIG.fixedSettlement.onlineSeconds;
        if(exactHistory(task)&&exactHistoryLeft(task)>epsilon)
          return Math.min(task.remainingGameSeconds,exactHistoryLeft(task));
        // A task end is a real source/speed/compensation boundary. Only the
        // scheduler's internal bridge ends move to an existing cadence edge.
        const cadence=task.logicalTickRemaining>epsilon?task.logicalTickRemaining:
          getState().core.runtime.onlineCadenceRemaining>epsilon?getState().core.runtime.onlineCadenceRemaining:phasePeriodSeconds;
        if(task.historicalOnline&&cadence<phasePeriodSeconds-epsilon)return Math.min(task.remainingGameSeconds,cadence);
        if(task.remainingGameSeconds<=limit)return task.remainingGameSeconds;
        return cadence+Math.max(0,Math.floor((limit-cadence+epsilon)/phasePeriodSeconds))*phasePeriodSeconds;
      }

      function prepareQueueHead() {
        const task=catchUpTasks[0];if(!task)return false;
        // Offline queue records are debt, not event opportunities. Adjacent
        // records at the same clock ratio can share a resource segment. No RNG
        // is drawn by fixed progress settlement; persisted live RNG is untouched.
        if(task.source==='offline'&&!task.fixedWork&&!task.fixedToken&&!task.macroPlan) {
          let next;
          while((next=catchUpTasks[1])&&next.source==='offline'&&next.speed===task.speed&&next.randomMode===task.randomMode) {
            task.gameSeconds+=next.remainingGameSeconds;task.clockSeconds+=next.remainingClockSeconds;
            task.remainingGameSeconds+=next.remainingGameSeconds;task.remainingClockSeconds+=next.remainingClockSeconds;
            catchUpTasks.splice(1,1);
          }
        }
        if(!task.started&&exactHistory(task)){
          let next;
          while((next=catchUpTasks[1])&&exactHistory(next)&&!next.started&&
                next.legacyPricing===task.legacyPricing&&next.halfSecondPricing===task.halfSecondPricing&&next.speed===task.speed&&!next.clockCursor&&!next.logicalTickRemaining){
            if(next.playerRetained)retainPlayerTask(task);
            task.remainingGameSeconds=clockMath.add(task.remainingGameSeconds,next.remainingGameSeconds);
            task.remainingClockSeconds=clockMath.add(task.remainingClockSeconds,next.remainingClockSeconds);
            task.gameSeconds=clockMath.add(task.gameSeconds,next.remainingGameSeconds);
            task.clockSeconds=clockMath.add(task.clockSeconds,next.remainingClockSeconds);
            catchUpTasks.splice(1,1);
          }
        }
        if(task.source==='online'&&!task.sealed&&!task.started){
          const minimum=CONFIG.fixedSettlement.onlineCollectionSeconds;
          if(task.remainingGameSeconds+epsilon<minimum)return false;
          const first=task.logicalTickRemaining>epsilon?task.logicalTickRemaining:
            getState().core.runtime.onlineCadenceRemaining||phasePeriodSeconds;
          const frames=1+Math.floor((task.remainingGameSeconds-first+epsilon)/phasePeriodSeconds);
          if(frames===0)return false;
          const whole=Math.min(task.remainingGameSeconds,clockMath.add(first,clockMath.multiply(phasePeriodSeconds,frames-1))),ratio=task.remainingClockSeconds/task.remainingGameSeconds;
          const rest=clockMath.subtract(task.remainingGameSeconds,whole);
          if(rest>epsilon){
            const tail=makeCatchUpTask(rest,clockMath.multiply(rest,ratio),{...task,id:undefined,clockCursor:task.clockCursor+whole*ratio});
            catchUpTasks.splice(1,0,tail);
            task.gameSeconds=task.remainingGameSeconds=whole;
            task.clockSeconds=task.remainingClockSeconds=clockMath.multiply(whole,ratio);
          }
          task.sealed=true;
        }
        task.started=true;return true;
      }

      function sealOnlineTail() {
        invalidateSourceModels();
        for(const task of catchUpTasks)if(task.source==='online')task.sealed=true;
      }

      function suspendForAway() {
        awaySuspended=true;
        catchUpGeneration++;
        catchUpInProgress=false;
        const resolve=catchUpResolver;
        catchUpPromise=null;catchUpResolver=null;catchUpNoticePromise=null;
        resolve?.("");publishCatchUpStatus();
      }

      function returnFromAway(start=true) {
        awaySuspended=false;
        publishCatchUpStatus();
        if(start&&!catchUpPaused&&!catchUpAwaitingStart&&pendingCatchUpSeconds>epsilon)return simulateOfflineProgress(0,0);
        return Promise.resolve("");
      }

      function clearAssignedCatchUpStep(task) {
        task.currentPartRemaining = 0;
        task.remainingParts = [];
        task.preparedStepPlan = null;
        task.currentErrorEstimate = resourceKeys.map(() => ZERO);
        task.currentStepRemaining = 0;
        task.currentClockRemaining = 0;
        task.currentOuterStepGameSeconds = 0;
        task.currentOuterStepClockSeconds = 0;
        task.currentStepDiscreteEvents = 0;
        task.pendingTreasureEvent = null;
        task.planningYieldReason = null;
        task.currentStepUsesBudgetFallback = false;
        task.treasurePlanningContinuation = null;
        task.adaptivePlanningContinuation = null;
        task.planningWork = null;
        task.cooperativePlanning = false;
        task.consecutivePlanningYields = 0;
      }

      function catchUpStateSummary() {
        const state = getState();
        const printable = (value) => {
          try { return String(value ?? 0); } catch (_error) { return "<unprintable>"; }
        };
        return {
          cultivation: state.cultivation?.active ?? null,
          activeChallenge: state.activeChallenge ?? null,
          highestScaleIndex: Number(state.highestScaleIndex) || 0,
          advancedRealmLevel: Number(state.advancedRealmLevel) || 0,
          currentQiLayer: Number(state.currentQiLayer) || 0,
          joules: printable(state.joules),
          power: printable(state.power),
          mana: printable(state.mana),
          immortalPower: printable(state.immortalPower)
        };
      }

      function catchUpDiagnostic(reason, task, requestedSeconds, result = null, error = null) {
        return {
          type: "offline-catch-up-paused",
          occurredBuild: window.WIS_BUILD?.id ?? null,
          occurredRule: CONFIG.fixedSettlement.version,
          occurredAt: Date.now(),
          reason,
          requestedStepSeconds: Math.max(0, Number(requestedSeconds) || 0),
          reportedProcessedSeconds: Math.max(0, Number(result?.processedSeconds) || 0),
          eventCommitted: result?.eventCommitted === true,
          pendingGameSeconds: pendingCatchUpSeconds,
          pendingClockSeconds: pendingCatchUpClockSeconds,
          planningBudgetExhaustions: catchUpPlanningBudgetExhaustions,
          task: task ? {
            id: task.id,
            clockCursor: task.clockCursor,
            remainingGameSeconds: task.remainingGameSeconds,
            remainingClockSeconds: task.remainingClockSeconds,
            optimizationDisabled: task.optimizationDisabled,
            treasureFallbackMode: task.treasureFallbackMode,
            treasureBatchMode: task.treasureBatchMode,
            planningYieldReason: task.planningYieldReason,
            legacyRetryUsed: task.legacyRetryUsed
          } : null,
          state: catchUpStateSummary(),
          error: error ? {
            name: String(error.name || "Error"),
            code: error.code ?? null,
            message: String(error.message || error),
            stack: typeof error.stack === 'string' ? error.stack.slice(0, 4000) : null,
            ...(error.treasureContext ? { treasureContext: error.treasureContext } : {})
          } : null
        };
      }

      

      function pauseFailedTask(task,diagnostic) {
        // Restoration does not authorize writing off a failed task or its suffix.
        pauseCatchUp(loadedRecoveryTasks.has(task)?{...diagnostic,loadedTask:true}:diagnostic);
      }

      function skipPreview(retry=false){
        const t=catchUpTasks[0],d=catchUpPauseReason,state=getState();
        const rolledBack=retry&&d?.reason==='exception'&&d.stepRolledBack===true;
        const noProgress=retry&&d?.reason==='zero-progress'&&d.error===null;
        const offline=retry&&t?.source==='offline'&&(d?.reason==='fixed-income-failed'||rolledBack||noProgress);
        if(!catchUpPaused||!t||(!offline&&t.source!=='online')||!t.sealed||t.compensationEligible||
           !t.id||!(t.remainingClockSeconds>epsilon)||t.unverifiableBatchPrecision||
           protectedBatchHead()||treasureRecoveryJob||awaySuspended||state.activeChallenge||
           state.meta?.infinity?.ringChallengeActive||state.meta?.infinity?.daluoPath||
           state.core.runtime.timeLedger.pendingDiscard||!d||batchPaymentPause(d)||
           d.eventCommitted!==false||d.reportedProcessedSeconds!==0||
           d.task?.id!==t.id||d.task.clockCursor!==t.clockCursor||
           (!rolledBack&&!['online-frame-exception','online-plan-failed','fixed-income-failed','zero-progress','online-step-failed'].includes(d.reason))||
           (!noProgress&&!['online-candidate-timeout','online-no-progress','amount-formula-unresolved','incomplete-settlement'].includes(d.error?.code)))return null;
        const preview={id:t.id,cursor:t.clockCursor,clock:t.remainingClockSeconds,game:t.remainingGameSeconds,
          speed:t.speed,remaining:pendingCatchUpClockSeconds,reason:d.reason,code:d.error?.code??null};
        if(!retry)return preview;
        // A single task can represent hours. Limit consent to the attempted
        // step, bounded by one fixed interval in both clocks.
        const requested=d.requestedStepSeconds??(preview.game<=CONFIG.fixedSettlement.onlineBatchSeconds?preview.game:0);
        if(!Number.isFinite(requested)||requested<=epsilon||!(preview.speed>0))return null;
        const limit=CONFIG.fixedSettlement.offlineSeconds;
        const game=Math.min(requested,preview.game,limit,limit*preview.speed);
        const clock=game===preview.game?preview.clock:clockMath.multiply(game,preview.clock/preview.game);
        if(!(clock>epsilon)||game<preview.game&&(preview.game-game<=epsilon||preview.clock-clock<=epsilon))return null;
        return {...preview,source:t.source,headGame:preview.game,headClock:preview.clock,game,clock};
      }
      function matchesPreview(actual,expected){
        return !!actual&&!!expected&&Object.keys(actual).every(key=>actual[key]===expected[key]);
      }
      function skipOnlineHead(expected){return skipFailedHead(expected,false);}
      function skipFailedHead(expected,retry){
        const actual=skipPreview(retry);
        if(!matchesPreview(actual,expected)||internalWork||catchUpInProgress)return false;
        const task=catchUpTasks[0],oldPause=catchUpPauseReason,restored=pauseRestored;
        const oldBudget=offlineSegmentBudget;
        let tail=null;
        if(actual.game<task.remainingGameSeconds){
          tail=makeCatchUpTask(clockMath.subtract(task.remainingGameSeconds,actual.game),
            clockMath.subtract(task.remainingClockSeconds,actual.clock),
            {...task,clockCursor:clockMath.add(task.clockCursor,actual.clock)});
          retainPlayerTask(tail);
        }
        if(task.source==='offline')offlineSegmentBudget=null;
        catchUpPaused=false;catchUpPauseReason=null;pauseRestored=false;
        catchUpAwaitingStart=!!tail||catchUpTasks.length>1;
        catchUpStartReason=catchUpAwaitingStart?'skip-online':null;
        // The consent covers just this head. Persist the suffix in that
        // same checkpoint, before cold-start overload rules can see it.
        const retained=[];
        for(const next of catchUpTasks.slice(1)){
          if(next.source!=='online'||next.playerRetained)continue;
          retained.push([next,loadedRecoveryTasks.has(next)]);
          retainPlayerTask(next);
        }
        try{confirmQueuedDiscard(task,'player-abandoned',tail,actual);}
        catch(error){
          offlineSegmentBudget=oldBudget;
          for(const [next,loaded] of retained){
            delete next.playerRetained;
            if(loaded)loadedRecoveryTasks.add(next);
          }
          catchUpPaused=true;catchUpPauseReason=oldPause;pauseRestored=restored;
          catchUpAwaitingStart=false;catchUpStartReason=null;throw error;
        }
        task.onlineWork?.close?.();task.fixedWork?.close?.();
        if(!catchUpTasks.length){
          catchUpCompleted=true;catchUpCompletedReport=task.source==='offline'?'已跳过未完成的离线片段':'已跳过未完成的在线片段';
        }
        publishCatchUpStatus();requestRender();return true;
      }

      function pauseCatchUp(diagnostic) {
        if (catchUpPaused) return;
        catchUpPaused = true;
        catchUpPauseReason = protectedBatchHead()?{...diagnostic,legacyBatchRetryFailed:true}:diagnostic;
        pauseRestored = false;
        if (diagnostic?.reason !== "player-paused") console.error("WIS offline catch-up paused; pending time was retained.", diagnostic);
        publishCatchUpStatus();
      }

      function assignCatchUpStep(task, stepGameSeconds, metadata = {}) {
        const clockPerGameSecond = task.remainingGameSeconds > 0
          ? task.remainingClockSeconds / task.remainingGameSeconds
          : 0;
        task.currentStepRemaining = stepGameSeconds;
        task.currentClockRemaining = stepGameSeconds * clockPerGameSecond;
        task.currentOuterStepGameSeconds = stepGameSeconds;
        task.currentOuterStepClockSeconds = task.currentClockRemaining;
        task.currentStepDiscreteEvents = 0;
        task.currentStepUsesBudgetFallback = false;
        const parts = Array.isArray(metadata.stepParts) && metadata.stepParts.length > 0
          ? metadata.stepParts.filter((part) => Number.isFinite(part) && part > epsilon)
          : [stepGameSeconds];
        task.currentPartRemaining = parts[0] || stepGameSeconds;
        task.remainingParts = parts.slice(1);
        task.currentErrorEstimate = resourceKeys.map((_, i) => maxBN(ZERO, metadata.errorEstimate?.[i] ?? ZERO));
        task.preparedStepPlan = metadata.firstPreparedStepPlan || null;
        return stepGameSeconds > 0;
      }

      

      

      

      

      

      

      

      function completeCatchUpStep(task, countSegment = false) {
        if (countSegment && !task.currentStepUsesBudgetFallback) task.remainingSteps -= 1;
        if (task.remainingGameSeconds <= epsilon) {
          catchUpTasks.shift();
          if (catchUpTasks.length === 0) {
            pendingCatchUpSeconds = 0;
            pendingCatchUpClockSeconds = 0;
          }
          return;
        }
        if (task.remainingSteps <= 0) task.remainingSteps = 1;
        task.currentStepRemaining = 0;
        task.currentClockRemaining = 0;
        task.currentOuterStepGameSeconds = 0;
        task.currentOuterStepClockSeconds = 0;
        task.currentStepDiscreteEvents = 0;
        task.currentPartRemaining = 0;
        task.remainingParts = [];
        task.preparedStepPlan = null;
        task.pendingTreasureEvent = null;
        task.planningYieldReason = null;
        task.currentStepUsesBudgetFallback = false;
        task.treasurePlanningContinuation = null;
        task.adaptivePlanningContinuation = null;
        task.planningWork = null;
        task.consecutivePlanningYields = 0;
      }

      function subtractFixedTime(remaining, processed) {
        // Whole .1s frame debt is integer arithmetic. Repeated Number
        // subtraction otherwise turns the last frame into a shorter frame.
        const a=Math.round(remaining*10), b=Math.round(processed*10);
        if (Number.isSafeInteger(a)&&Number.isSafeInteger(b)&&
            Math.abs(remaining-a/10)<1e-9&&Math.abs(processed-b/10)<1e-9)
          return Math.max(0,a-b)/10;
        return Math.max(0,clockMath.subtract(remaining,processed));
      }

      

      function pauseAfterOnlineError(error) {
        pauseCatchUp(catchUpDiagnostic("online-frame-exception", catchUpTasks[0], 0, null, error));
        checkpointCatchUp();
      }

      function pauseCatchUpByPlayer() {
        if ((!catchUpInProgress && !catchUpAwaitingStart) || catchUpPaused || !(pendingCatchUpSeconds > epsilon)) return false;
        catchUpAwaitingStart = false;
        catchUpStartReason = null;
        catchUpTasks.forEach(retainPlayerTask);
        pauseCatchUp({ reason: "player-paused", pendingGameSeconds: pendingCatchUpSeconds });
        checkpointCatchUp();
        return true;
      }

      function captureCatchUpStep(task, borrow = false, confirmedState = null) {
        return {
          confirmedSources:{...confirmedSources},
          fixedConfirmed: WIS.Simulation.FixedSegment.confirmed(),
          onlineConfirmed:context.onlineMetrics?.(),
          state: confirmedState ?? (typeof snapshotState === "function" ? snapshotState({ borrow }) : null),
          task: task ? {
            clockCursor: task.clockCursor,
            remainingGameSeconds: task.remainingGameSeconds,
            remainingClockSeconds: task.remainingClockSeconds,
            remainingSteps: task.remainingSteps,
            currentPartRemaining: task.currentPartRemaining,
            remainingParts: [...task.remainingParts],
            currentErrorEstimate: [...task.currentErrorEstimate],
            preparedStepPlan: task.preparedStepPlan,
            currentStepRemaining: task.currentStepRemaining,
            currentClockRemaining: task.currentClockRemaining,
            currentOuterStepGameSeconds: task.currentOuterStepGameSeconds,
            currentOuterStepClockSeconds: task.currentOuterStepClockSeconds,
            currentStepDiscreteEvents: task.currentStepDiscreteEvents,
            pendingTreasureEvent: task.pendingTreasureEvent,
            treasureBatchMode: task.treasureBatchMode,
            treasureFallbackMode: task.treasureFallbackMode,
            optimizationDisabled: task.optimizationDisabled,
            planningYieldReason: task.planningYieldReason,
            currentStepUsesBudgetFallback: task.currentStepUsesBudgetFallback,
            treasurePlanningContinuation: task.treasurePlanningContinuation,
            adaptivePlanningContinuation: task.adaptivePlanningContinuation,
            consecutivePlanningYields: task.consecutivePlanningYields,
            logicalTickRemaining: task.logicalTickRemaining || 0
          } : null,
          originalClockSeconds:catchUpOriginalClockSeconds,
          pendingGameSeconds: pendingCatchUpSeconds,
          pendingClockSeconds: pendingCatchUpClockSeconds,
          processedClockSeconds: catchUpSessionProcessedClockSeconds,
          originalProcessedClockSeconds: catchUpOriginalProcessedClockSeconds,
          planningBudgetExhaustions: catchUpPlanningBudgetExhaustions,
          sessionGains: [...sessionGains],
          sessionErrorEstimates: [...sessionErrorEstimates],
          sessionErrorTerms: sessionErrorTerms.map(terms => terms.map(term => ({ ...term }))),
          discreteMetrics: { ...discreteMetrics },
          fastForwardUsed, fastForwardMetrics:fastForwardMetrics&&{...fastForwardMetrics,spanHistogram:{...fastForwardMetrics.spanHistogram}},
          segmentBudget:WIS.Simulation.CheckpointStrategy.snapshot(offlineSegmentBudget,{runtime:true}),
          sessionProcessedGameSeconds
        };
      }

      function restoreCatchUpStep(task, snapshot) {
        confirmedSources={...snapshot.confirmedSources};
        WIS.Simulation.FixedSegment.restoreConfirmed(snapshot.fixedConfirmed);
        context.restoreOnlineMetrics?.(snapshot.onlineConfirmed);
        let restoreError = null;
        if (snapshot?.state !== null && typeof restoreState === "function") {
          try { restoreState(snapshot.state); } catch (error) { restoreError = error; }
        }
        if(snapshot.terminalTail){
          catchUpTasks.splice(1,0,...snapshot.terminalTail);
          delete snapshot.terminalTail;
        }
        catchUpOriginalClockSeconds=snapshot.originalClockSeconds;
        if (task && snapshot?.task) Object.assign(task, snapshot.task);
        sessionGains = snapshot.sessionGains;
        sessionErrorEstimates = snapshot.sessionErrorEstimates;
        sessionErrorTerms = snapshot.sessionErrorTerms || resourceKeys.map(() => []);
        discreteMetrics = snapshot.discreteMetrics || discreteMetrics;
        fastForwardUsed = snapshot.fastForwardUsed ?? fastForwardUsed;
        if(Object.prototype.hasOwnProperty.call(snapshot,"fastForwardMetrics"))fastForwardMetrics = snapshot.fastForwardMetrics;
        sessionProcessedGameSeconds = snapshot.sessionProcessedGameSeconds;
        offlineSegmentBudget = snapshot.segmentBudget;
        pendingCatchUpSeconds = snapshot?.pendingGameSeconds ?? pendingCatchUpSeconds;
        pendingCatchUpClockSeconds = snapshot?.pendingClockSeconds ?? pendingCatchUpClockSeconds;
        catchUpSessionProcessedClockSeconds = snapshot?.processedClockSeconds ?? catchUpSessionProcessedClockSeconds;
        catchUpOriginalProcessedClockSeconds = snapshot?.originalProcessedClockSeconds
          ?? catchUpOriginalProcessedClockSeconds;
        catchUpPlanningBudgetExhaustions = snapshot?.planningBudgetExhaustions
          ?? catchUpPlanningBudgetExhaustions;
        if (restoreError) throw restoreError;
      }

      function acknowledgeCatchUp() {
        if (catchUpInProgress || catchUpPaused) return false;
        if (!catchUpCompleted) return true;
        resetCatchUpSession();
        publishCatchUpStatus();
        return true;
      }

      // Resource state and this debt are serialized in ONE localStorage write. Only
      // committed time is removed; discarded projections are never persisted.
      function getPersistenceSnapshot({ closing = false } = {}) {
        if (!(pendingCatchUpSeconds > epsilon)) return null;
        return {
          version: 2,
          ...(WIS.Core.Amount?.enabled()?{numericModelVersion:getState().meta.closedBatchModel===2?2:1}:{}),
          settlementRule: CONFIG.fixedSettlement.version,
          offlineSegmentSeconds: CONFIG.fixedSettlement.offlineSeconds,
          confirmedSources:{...confirmedSources},
          presentation: presentation||'blocking',
          awaySuspended,
          closedAt: closing ? Date.now() : null,
          totalClockSeconds: catchUpOriginalClockSeconds,
          processedClockSeconds: catchUpSessionProcessedClockSeconds,
          before: catchUpSessionBefore,
          gains: sessionGains,
          errors: sessionErrorEstimates,
          errorTerms: sessionErrorTerms,
          executionReference: "frozen-offline-v2",
          discreteMetrics,
          processedGameSeconds: sessionProcessedGameSeconds,
          segmentBudget:WIS.Simulation.CheckpointStrategy.snapshot(offlineSegmentBudget),
          ...(workerRecovery ? {workerRecovery:{...workerRecovery}} : {}),
          transient: context.snapshotTransient?.() ?? null,
          treasureProgressVersion: 1,
          fastForwardUsed, fastForwardMetrics,
          paused: catchUpPaused,
          pauseReason: catchUpPauseReason,
          // A refresh during handoff/paint restores the gate so the running
          // window paints before the UI resumes the existing recovery runner.
          awaitingStart: catchUpAwaitingStart,
          startReason: catchUpAwaitingStart ? catchUpStartReason : null,
          tasks: catchUpTasks.filter((task) => task.remainingGameSeconds > epsilon).map((task) => ({
            id: task.id, source: task.source, compensationEligible: task.compensationEligible,
            ...(task.playerRetained?{playerRetained:true}:{}),
            ...(retriedBatchHeads.has(task)?{legacyBatchRetry:true}:{}),
            ...(task.legacyPricing?{legacyPricing:true}:{}),...(task.halfSecondPricing?{halfSecondPricing:true}:{}),
            ...(task.historicalOnline!==undefined?{historicalOnline:task.historicalOnline}:{}),
            ...(task.source==='discard'?{reason:task.reason,...(task.originalCompensationEligible?{originalCompensationEligible:true}:{})}:{}),
            randomMode: task.randomMode, speed: task.speed, sealed: task.sealed,
            clockCursor: task.clockCursor,
            gameSeconds: task.remainingGameSeconds,
            clockSeconds: task.remainingClockSeconds,
            logicalTickRemaining: task.logicalTickRemaining || 0,
            unverifiableBatchPrecision: task.unverifiableBatchPrecision === true
          }))
        };
      }

      function restorePersistenceSnapshot(snapshot, newlyOfflineSeconds = 0, { checkpoint = true, fromStorage = false, historicalOnline = false, discardPausedOnLoad = false, allowBatchRetry = true } = {}) {
        snapshot=WIS.Core.Save.migrateRecovery(snapshot);
        if (![1,2].includes(snapshot?.version) || !Array.isArray(snapshot.tasks) ||
            !snapshot.tasks.length || catchUpTasks.length || catchUpInProgress) return false;
        if (snapshot.tasks.some((task) => !Number.isFinite(task?.gameSeconds) ||
            task.gameSeconds <= 0 || !Number.isFinite(task.clockSeconds) || task.clockSeconds < 0)) return false;
        const savedSources=validateConfirmedSources(snapshot.confirmedSources);
        resetCatchUpSession();
        for(const task of snapshot.tasks)if(task.id)restoredSegmentIds.add(task.id);
        confirmedSources=savedSources||freshConfirmedSources();
        const remainingClock=snapshot.tasks.reduce((sum,task)=>sum+task.clockSeconds,0);
        const processedEvidence=Number(snapshot.processedClockSeconds)>epsilon||Number(snapshot.processedGameSeconds)>epsilon||
          Number(snapshot.totalClockSeconds)>remainingClock+epsilon||snapshot.tasks.some(task=>Number(task.clockCursor)>epsilon);
        if((processedEvidence&&!savedSources)||snapshot.tasks.some(task=>!['online','offline','discard'].includes(task.source)))confirmedSources.unknown=true;
        if(processedEvidence&&!confirmedSources.online&&!confirmedSources.offline)confirmedSources.unknown=true;
        // An uncommitted retry must retain its original eligibility even
        // when a normal historical foreground segment would be discarded.
        const playerPaused=snapshot.paused===true&&snapshot.pauseReason?.reason==='player-paused';
        const head=snapshot.tasks[0];
        const retryHead=fromStorage&&allowBatchRetry&&!processedEvidence&&canRetryLegacyBatchPause(snapshot);
        const protectedHead=head.legacyBatchRetry===true&&head.source==='online'&&head.sealed&&
          head.randomMode==='state'&&head.speed===1&&head.gameSeconds===0.1&&head.clockSeconds===head.gameSeconds&&
          !processedEvidence&&head.clockCursor===0&&!head.fastForward&&!head.unverifiableBatchPrecision;
        for (const savedTask of snapshot.tasks) {
          // Historical random snapshots have no gameplay consumer. Preserve the
          // saved state and time metadata; never seed or overwrite state RNG here.
          if(!snapshot.paused&&!savedTask.playerRetained&&!(savedTask===head&&(retryHead||protectedHead))&&historicalOnline&&savedTask.source==='online'&&savedTask.compensationEligible===true&&savedTask.clockSeconds>0){
            enqueueTask(savedTask.gameSeconds,savedTask.clockSeconds,{id:savedTask.id,source:'discard',
              speed:savedTask.gameSeconds/savedTask.clockSeconds,clockCursor:savedTask.clockCursor,
              reason:'online-overload',originalCompensationEligible:true,sealed:true,randomMode:'state'});
            continue;
          }
          // Legacy random snapshots no longer supply draws. A clean sealed
          // historical row can use the same state-owned exact bridge.
          const normalizeLegacy=historicalOnline&&savedTask.source==='online'&&savedTask.sealed===true&&
            savedTask.randomMode==='legacy'&&!savedTask.compensationEligible&&(!snapshot.paused||playerPaused)&&
            !savedTask.unverifiableBatchPrecision&&((CONFIG.fixedSettlement.version>=6&&snapshot.settlementRule!==5&&!savedTask.legacyPricing)||WIS.Core.Registries.isCultivationActive(getState(),'immortal'));
          const task = enqueueTask(savedTask.gameSeconds, savedTask.clockSeconds,
            { ...savedTask,...(savedTask.source==='online'&&snapshot.settlementRule===5&&CONFIG.fixedSettlement.version>=6?{legacyPricing:true}:{}),...(normalizeLegacy?{randomMode:'state'}:{}), ...(!['online','offline','discard'].includes(savedTask.source)?{source:'online',compensationEligible:false}:{}),
              historicalOnline:savedTask.historicalOnline??(historicalOnline&&savedTask.source==='online'&&savedTask.sealed===true&&(normalizeLegacy||savedTask.randomMode==='state')?true:undefined),sealed:true });
          if(playerPaused||savedTask.playerRetained===true)retainPlayerTask(task);
          task.logicalTickRemaining = Math.max(0, Math.min(phasePeriodSeconds,
            clockMath.restorePhase(savedTask.logicalTickRemaining,snapshot.settlementRule??4) || 0));
          task.unverifiableBatchPrecision = savedTask.unverifiableBatchPrecision === true;
          task.fastForward = null; // obsolete prediction cursor; confirmed assets/debt already restored
        }
        offlineSegmentBudget = WIS.Simulation.FixedSegment.validateBudget(snapshot.segmentBudget);
        workerRecovery = snapshot.workerRecovery ? {...snapshot.workerRecovery} : null;
        fastForwardUsed = false;
        fastForwardMetrics = null;
        const processed = Math.max(0, Number(snapshot.processedClockSeconds) || 0);
        catchUpSessionProcessedClockSeconds = processed;
        catchUpOriginalProcessedClockSeconds = processed;
        catchUpOriginalClockSeconds = processed + pendingCatchUpClockSeconds;
        if (snapshot.before && typeof snapshot.before === "object") catchUpSessionBefore = snapshot.before;
        sessionGains = resourceKeys.map((key, i) => maxBN(ZERO,
          snapshot.gains?.[i] ?? sub(getState()[key], catchUpSessionBefore?.[key] ?? ZERO)));
        sessionErrorEstimates = resourceKeys.map((_, i) => maxBN(ZERO, snapshot.errors?.[i] ?? ZERO));
        sessionErrorTerms = resourceKeys.map((_, i) => Array.isArray(snapshot.errorTerms?.[i])
          ? snapshot.errorTerms[i].filter(term => term && Number.isFinite(Number(term.weight)) && term.weight >= 0)
            .map(term => ({ scale: BN(term.scale), weight: Number(term.weight) }))
          : [{ scale: sessionErrorEstimates[i], weight: 1 }]);
        if (snapshot.discreteMetrics) discreteMetrics = { ...discreteMetrics, ...snapshot.discreteMetrics };
        sessionProcessedGameSeconds = Math.max(0, Number(snapshot.processedGameSeconds) || 0);
        if (snapshot.transient) {
          if (snapshot.treasureProgressVersion !== 1)
            WIS.Meta.TreasureProgress?.importLegacyTransient(getState(), snapshot.transient);
          else context.restoreTransient?.(snapshot.transient);
        }
        // A worker handoff or refresh must keep the very same uncommitted head protected.
        // The marker only restricts loss/conversion. It never authorizes a retry.
        if(protectedHead&&head.id===catchUpTasks[0].id) retriedBatchHeads.add(catchUpTasks[0]);
        const capabilityRecovery=!protectedBatchHead()&&!playerPaused&&!batchPaymentPause(snapshot.pauseReason)&&
          !processedEvidence&&snapshot.paused===true&&snapshot.pauseReason?.occurredBuild!==WIS.Core.Build.buildId&&
          snapshot.pauseReason?.eventCommitted!==true&&!(Number(snapshot.pauseReason?.reportedProcessedSeconds)>0)&&
          WIS.Simulation.LegacySettlementCheckpoints.isCapabilityError(snapshot.pauseReason?.error);
        if(capabilityRecovery){
          if(snapshot.pauseReason.error.code!=='scale-external-feedback-unvalidated')
            for(const task of catchUpTasks)task.optimizationDisabled=true;
          WIS.Simulation.LegacySettlementCheckpoints.recordFallback(snapshot.pauseReason.error.code);
        }
        catchUpPaused = snapshot.paused === true && !capabilityRecovery &&
          !(fromStorage && isFixedSettlementPause(snapshot,allowBatchRetry&&!processedEvidence));
        if (!catchUpPaused && fromStorage && !capabilityRecovery && snapshot.paused===true &&
            retryHead)
          retriedBatchHeads.add(catchUpTasks[0]);
        // Time AFTER a normal close is genuine new offline time. A crash checkpoint
        // has no close timestamp, so interrupted recovery waiting cannot be awarded.
        enqueueTask(newlyOfflineSeconds, newlyOfflineSeconds);
        presentation=snapshot.presentation==='quiet'?'quiet':snapshot.presentation==='notice'?'notice':'blocking';
        if(catchUpTasks.some(task=>task.source==='offline')||pendingCatchUpClockSeconds>5+epsilon)presentation='blocking';
        awaySuspended=snapshot.awaySuspended===true;
        if (discardPausedOnLoad&&!playerPaused) markLoadedRecovery();
        catchUpPauseReason = catchUpPaused ? snapshot.pauseReason : null;
        pauseRestored = catchUpPaused && catchUpPauseReason?.reason!=="player-paused";
        // Older snapshots have no such field, so they restore as "not waiting"
        // and keep their previous behaviour. A restored pause owns the wait.
        catchUpAwaitingStart = snapshot.awaitingStart === true && snapshot.startReason !== "offline-choice" && !catchUpPaused &&
          (snapshot.startReason !== "reward-selection" || (getState().askOfflineReward===true && !paymentLocked() && offlineCreditSeconds()>0)) &&
          pendingCatchUpSeconds > epsilon;
        catchUpStartReason = catchUpAwaitingStart
          ? (typeof snapshot.startReason === "string" && snapshot.startReason ? snapshot.startReason : "import")
          : null;
        publishCatchUpStatus();
        if (checkpoint) checkpointCatchUp();
        return true;
      }

      function checkpointCatchUp(force = true) {
        if (!force && Date.now() - lastCheckpointAt < (context.checkpointIntervalMs||1000)) return;
        const started=catchUpClockNow();
        const previousInternalWork=internalWork;internalWork=true;
        try {
          if(context.checkpoint?.()===false)throw Error('恢复检查点未提交');
        } catch (error) {
          if (pendingCatchUpSeconds > epsilon) {
            pauseCatchUp(catchUpDiagnostic("checkpoint-failed", catchUpTasks[0], 0, null, error));
          } else {
            console.error("WIS completed recovery checkpoint could not be saved.", error);
          }
        }
        finally {internalWork=previousInternalWork;}
        settlementCosts.checkpointMs+=catchUpClockNow()-started;
        settlementCosts.checkpointCount++;
        lastCheckpointAt = Date.now();
      }

      function finishCatchUpClock() {
        // The foreground loop keeps registering time while recovery works.
        checkpointCatchUp(presentation === 'blocking');
        // Prepared recovery installation does not carry tmp caches. Query once
        // at completion, from the installed state, without advancing production.
        const state = getState(), C = WIS.Simulation.Compensation;
        const rates = C.withFactor(C.eligibleAtEnqueue(state) ? 2 : 1,
          () => WIS.Simulation.FixedSources.query(state,{resourcesOnly:true}).rates);
        for (const [key, value] of Object.entries(rates)) WIS.tmp.rates[key + "PerSecond"] = value;
      }

      // Registered debt keeps its income gate through transaction handoff and
      // the first paint. Installing a save never enters the settlement runner.
      // The legacy API name remains compatible with existing integrations.
      // Callable BEFORE the debt is enqueued: an installed save's unsettled
      // interval can still be parked in the live loop's interval list, and the
      // gate has to be in place before anything promotes it into this queue.
      // It only becomes an observable state once there is debt to wait for.
      function holdCatchUpUntilUserStart(reason = "import") {
        // A paused queue already waits for the player through retry/abandon.
        // Do not stack a second wait state on top of that.
        if (catchUpPaused) return false;
        // A confirmed partial skip promises settlement of the suffix even
        // if the process closes between the checkpoint and the first paint.
        if (catchUpAwaitingStart && (catchUpStartReason === "skip-online" || catchUpStartReason === "reward-selection")) return true;
        if (reason === "offline-choice") return false;
        catchUpAwaitingStart = true;
        catchUpStartReason = String(reason || "import");
        publishCatchUpStatus();
        return true;
      }

      // Nothing is owed (or a pause owns the wait), so stop gating.
      function releaseCatchUpUserStart() {
        if (!catchUpAwaitingStart) return false;
        catchUpAwaitingStart = false;
        catchUpStartReason = null;
        publishCatchUpStatus();
        return true;
      }

      // The only way out of awaitingStart into settlement. It reuses the same
      // notice/runner entry point the live loop uses; there is no second runner.
      function startCatchUp() {
        if (!catchUpAwaitingStart) return catchUpPromise || Promise.resolve("");
        catchUpAwaitingStart = false;
        catchUpStartReason = null;
        publishCatchUpStatus();
        if (catchUpPaused || awaySuspended || !(pendingCatchUpSeconds > epsilon))
          return catchUpPromise || Promise.resolve("");
        queueCatchUpNotice(0, 0);
        return catchUpPromise || Promise.resolve("");
      }

      function retryCatchUp(expected,canSkip=()=>true) {
        if (!catchUpPaused || !(pendingCatchUpSeconds > 0)) return catchUpPromise || Promise.resolve("");
        // An explicit retry is also an explicit player start.
        catchUpAwaitingStart = false;
        catchUpStartReason = null;
        if (catchUpInProgress) {
          const activePromise = catchUpPromise || Promise.resolve("");
          return activePromise.then(() => retryCatchUp(expected,canSkip));
        }
        const preview=expected&&skipPreview(true);
        const allowSkip=matchesPreview(preview,expected)&&canSkip();
        if(catchUpPauseReason?.error?.code==='signed-interval')WIS.Core.SignedLedger?.retryPrecision?.();
        catchUpPaused = false;
        catchUpPauseReason = null;
        pauseRestored = false;
        // Explicit retry accepts the complete preserved queue, including its
        // sub-frame tail. Normal foreground accumulation still waits for 0.1s.
        sealOnlineTail();
        const task = catchUpTasks[0];
        if (task) {
          task.legacyRetryUsed = false;
          clearAssignedCatchUpStep(task);
        }
        const run=simulateOfflineProgress(0, 0);
        if(!allowSkip)return run;
        return run.then(async report=>{
          // An intervening success, a new failure or a changed owner cancels
          // the skip. The suffix gets a normal run, never a recursive retry.
          if(task!==catchUpTasks[0]||!canSkip()||!skipFailedHead(preview,true))return report;
          if(catchUpAwaitingStart)await startCatchUp();
          return '已跳过 '+preview.clock+' 秒异常片段，这段时间不计收益或双倍额度。';
        });
      }

      function confirmQueuedDiscard(task,reason=task.reason,tail=null,part=null) {
        const world=snapshotState();
        const oldGame=pendingCatchUpSeconds,oldClock=pendingCatchUpClockSeconds,oldTotal=catchUpOriginalClockSeconds;
        try {
          const draft={...world,domain:WIS.Core.State.cloneForSimulation(world.domain)};
          const clock=part?.clock??task.remainingClockSeconds,game=part?.game??task.remainingGameSeconds;
          WIS.Simulation.DiscardEffects.apply(draft.domain,[{source:task.source==='offline'?'offline':'online',clock,speed:task.speed,compensationEligible:false}],reason);
          restoreState(draft);
          if(tail)catchUpTasks[0]=tail;
          else catchUpTasks.shift();
          pendingCatchUpSeconds=catchUpTasks.length?Math.max(0,clockMath.subtract(oldGame,game)):0;
          pendingCatchUpClockSeconds=catchUpTasks.length?Math.max(0,clockMath.subtract(oldClock,clock)):0;
          catchUpOriginalClockSeconds=Math.max(0,clockMath.subtract(oldTotal,clock));
          if(typeof context.checkpoint!=='function'||context.checkpoint()===false)throw Error('舍弃片段保存失败；剩余时间保留');
        }catch(error){
          restoreState(world);
          if(tail&&catchUpTasks[0]===tail)catchUpTasks[0]=task;
          else if(catchUpTasks[0]!==task)catchUpTasks.unshift(task);
          pendingCatchUpSeconds=oldGame;pendingCatchUpClockSeconds=oldClock;catchUpOriginalClockSeconds=oldTotal;
          throw error;
        }
      }

      function confirmPendingOnlineDiscard() {
        const pending=getState().core.runtime.timeLedger.pendingDiscard;
        if(!pending)return;
        const world=snapshotState();
        try {
          const draft={...world,domain:WIS.Core.State.cloneForSimulation(world.domain)};
          WIS.Simulation.DiscardEffects.apply(draft.domain,[{source:'online',clock:pending.clock,
            speed:pending.game/pending.clock,compensationEligible:false}],pending.reason);
          draft.domain.core.runtime.timeLedger.pendingDiscard=null;
          restoreState(draft);
          if(typeof context.checkpoint!=='function'||context.checkpoint()===false)throw Error('在线舍弃记录保存失败；离线时间保留');
        }catch(error){restoreState(world);throw error;}
      }

      // A sealed historical suffix may freeze its starting rates. Live online
      // debt keeps its own clock and pricing until the source really changes.
      function recoverySpan(task,historicalDuration) {
        const ratio=task.remainingClockSeconds/task.remainingGameSeconds;
        const contractEnd=WIS.Cultivation.Science.contractBoundary(getState().cultivation.systems.science,ratio);
        let span=historicalDuration;
        if(!span){
          if(task.source==='offline'){
            if(!task.macroPlan)task.macroPlan={kind:'checkpoint',frozenOffline:true,seconds:task.remainingGameSeconds,
              frames:[],depth:0,strength:0,hardBoundary:false};
            span=task.macroPlan.seconds;
          }else if(context.prepareOnlineWork&&task.randomMode==='state')span=onlineBridgeSeconds(task);
          else span=task.logicalTickRemaining>epsilon?task.logicalTickRemaining:phasePeriodSeconds;
        }
        // The two source exponents use this system's own receipts. Never
        // freeze them across an entire absence or award offline purchases.
        const active=getState();
        if(task.source==='offline'&&active.cultivation?.systems?.mystic&&WIS.Cultivation.Mystic.enabled(active)){
          span=Math.min(span,WIS.Cultivation.Mystic.offlineSpan(active,CONFIG.fixedSettlement.offlineSeconds));
        }
        return Math.min(contractEnd,task.remainingGameSeconds,span);
      }

      function prepareFrozenRecovery(task,bridgeSeconds,frozenHistorical,deadline) {
        if(task.source==='offline'){
          if(typeof context.prepareFixedWork!=='function'){
            pauseCatchUp(catchUpDiagnostic('fixed-income-unavailable',task,bridgeSeconds,null,
              Error('固定离线结算适配器不可用，进度保留')));
            return false;
          }
          // Confirm an online discard before taking the next offline snapshot.
          confirmPendingOnlineDiscard();
        }
        try {
          if(!frozenHistorical&&!offlineSegmentBudget)
            offlineSegmentBudget=WIS.Simulation.CheckpointStrategy.createBudget(task.remainingGameSeconds);
          if(!task.fixedWork)task.fixedWork=context.prepareFixedWork(bridgeSeconds,{
            frozenOffline:true,...(frozenHistorical?{historicalOnline:true}:{}),
            clockRatio:task.remainingClockSeconds/task.remainingGameSeconds
          });
          const profiler=WIS.Simulation.Profiler;
          const work=profiler.withScope('offline',()=>profiler.measure('checkpointWork',()=>task.fixedWork.advance(deadline)));
          if(!work.done)return false;
          task.fixedToken=work.token;
          task.fixedWork=null;
          return true;
        }catch(error){
          task.fixedWork?.close?.();
          task.fixedWork=null;
          task.fixedToken=null;
          task.macroPlan=null;
          if(frozenHistorical&&retryHistoricalAsExact(task,error))return false;
          pauseFailedTask(task,catchUpDiagnostic("fixed-income-failed",task,bridgeSeconds,null,error));
          return false;
        }
      }

      // When a short segment is split by an event, finish only the
      // unconsumed part. Counters are rolled back with the rest of the unit.
      function recordRecoveryUnit(task,result,acceptedSeconds,frozenHistorical) {
        const exact=task.source==="online"&&!frozenHistorical;
        const phase=task.logicalTickRemaining>epsilon?task.logicalTickRemaining:phasePeriodSeconds;
        task.logicalTickRemaining=result.clockCommitted||!exact ? 0 :
          Math.max(0,clockMath.subtract(phase,acceptedSeconds));
        if(task.logicalTickRemaining>epsilon)return;
        discreteMetrics.logicalTicks++;
        if(exact){
          discreteMetrics.exactTicks+=result.compatibilitySubsteps||1;
          discreteMetrics.verification="fixed-start-sources-v1";
        }else{
          discreteMetrics.batches++;
          discreteMetrics.largestBatch=Math.max(discreteMetrics.largestBatch,acceptedSeconds);
          discreteMetrics.verification=frozenHistorical?'frozen-historical-online-v1':'frozen-offline-v2';
        }
      }

      function recordOfflineBatch(task,result,acceptedSeconds) {
        const plan=task.macroPlan;
        fastForwardUsed=true;
        if(!fastForwardMetrics)fastForwardMetrics={algorithm:'frozen-offline-v2',macros:0,
          spanHistogram:{},maximumFeedbackStrength:0,hardTimeBoundaries:0};
        const span=String(acceptedSeconds),m=fastForwardMetrics;
        m.macros++;
        m.spanHistogram[span]=(m.spanHistogram[span]||0)+1;
        m.maximumFeedbackStrength=Math.max(m.maximumFeedbackStrength,plan.strength);
        if(plan.hardBoundary)m.hardTimeBoundaries++;
        offlineSegmentBudget=WIS.Simulation.CheckpointStrategy.accept(offlineSegmentBudget,plan,acceptedSeconds,getState(),result);
        task.macroPlan=null;
      }

      function settleRecoveryTime(task,result,acceptedSeconds,frozenHistorical,deadline,stepSnapshot) {
        recordRecoveryUnit(task,result,acceptedSeconds,frozenHistorical);
        if(task.source==='offline')recordOfflineBatch(task,result,acceptedSeconds);
        sessionProcessedGameSeconds += acceptedSeconds;
        const errorFraction = acceptedSeconds / task.currentOuterStepGameSeconds;
        sessionErrorEstimates = sessionErrorEstimates.map((error, i) =>
          add(error, mul(task.currentErrorEstimate[i], errorFraction)));
        task.currentPartRemaining = Math.max(0, task.currentPartRemaining - acceptedSeconds);
        const clockRatio = task.currentOuterStepGameSeconds > 0
          ? task.currentOuterStepClockSeconds / task.currentOuterStepGameSeconds
          : 0;
        const queuedClock=result.queueRemainingClockSeconds;
        const acceptedClockSeconds = queuedClock!==undefined?clockMath.subtract(task.remainingClockSeconds,queuedClock):
          Math.min(task.currentClockRemaining, acceptedSeconds * clockRatio);
        if(!result.clockCommitted)clockMath.addElapsed(getState(),acceptedClockSeconds);
        if (!getState().unlockedAchievements?.trainingUp &&
            getState().totalElapsedSeconds >= 600 && recordCurrentAchievements()) {
          markAchievementsDirty();
          result = { ...result, formulaChanged: true };
        }
        task.currentStepRemaining = Math.max(0, task.currentStepRemaining - acceptedSeconds);
        task.currentClockRemaining = Math.max(0, task.currentClockRemaining - acceptedClockSeconds);
        task.remainingGameSeconds = queuedClock!==undefined?clockMath.multiply(queuedClock,task.speed):subtractFixedTime(task.remainingGameSeconds, acceptedSeconds);
        task.remainingClockSeconds = queuedClock!==undefined?queuedClock:subtractFixedTime(task.remainingClockSeconds, acceptedClockSeconds);
        pendingCatchUpSeconds = subtractFixedTime(pendingCatchUpSeconds, acceptedSeconds);
        pendingCatchUpClockSeconds = subtractFixedTime(pendingCatchUpClockSeconds, acceptedClockSeconds);
        task.clockCursor=clockMath.add(task.clockCursor,acceptedClockSeconds);
        catchUpSessionProcessedClockSeconds += acceptedClockSeconds;
        confirmedSources[task.source]=true;
        catchUpOriginalProcessedClockSeconds += acceptedClockSeconds;
        const terminal=deadline&&Math.abs(deadline-acceptedClockSeconds)<=1e-8&&
          getState().cultivation.systems.science?.remaining===0;
        if(terminal)convertTerminalRemainder(task,stepSnapshot);
        // Persist assets, source cursor, remaining debt and bonus debit
        // at this same unit boundary. A failed write is handled by the
        // surrounding unit rollback, before the task can be removed.
        if (typeof context.checkpoint === "function" &&
            (terminal || pendingCatchUpSeconds <= epsilon || Date.now()-lastCheckpointAt >= (context.checkpointIntervalMs||1000))) {
          const saveStarted=catchUpClockNow();
          if(context.checkpoint()===false)throw Error('恢复检查点未提交');
          settlementCosts.checkpointMs+=catchUpClockNow()-saveStarted;
          settlementCosts.checkpointCount++;
          lastCheckpointAt=Date.now();
        }
        return result;
      }

      // One synchronous transaction owns the candidate, receipts, time ledger
      // and checkpoint. Never publish a rate from a failed or cancelled unit.
      function commitRecoveryUnit(task,bridgeSeconds,frozenHistorical) {
        clearAssignedCatchUpStep(task);
        assignCatchUpStep(task, bridgeSeconds);
        const requestedSeconds = Math.min(task.currentStepRemaining,
          task.currentPartRemaining || task.currentStepRemaining);
        const resourcesBefore = resourceKeys.map((key) => getState()[key] ?? ZERO);
        const treasuresBefore = catchUpTreasureKey();
        const rateIdentity = context.getRateIdentity?.();
        let result;
        let acceptedSeconds = 0;
        let stepError = null;
        let transactionStarted = false;
        let transactionEndFailed = false;
        let stepSnapshot = null;
        let stepRolledBack = false;
        try {
          const deadline=task.source==='offline'&&getState().cultivation.systems.science?.remaining;
          stepSnapshot = captureCatchUpStep(task, true);
          beginTransaction();
          transactionStarted = true;
          const preparedFixedSegment=task.fixedToken;task.fixedToken=null;
          const preparedOnlineSegment=task.onlineToken;task.onlineToken=null;
          result = WIS.Core.Runtime.withOfflineExecution(() =>
              advanceGameStep(requestedSeconds, true, {
                offline: false,
                foreground: false,
                macroSeconds: requestedSeconds,
                preparedFixedSegment, preparedOnlineSegment,
                timeSegment: {source:task.source, ...(frozenHistorical?{historicalOnline:true}:{}), compensationEligible:task.compensationEligible,
                  clockRatio:task.remainingGameSeconds>0?task.remainingClockSeconds/task.remainingGameSeconds:0},
                integrationMethod: "end", preparedStepPlan: task.preparedStepPlan
              }));
          acceptedSeconds = Math.max(0, Math.min(
            requestedSeconds,
            Number(result?.processedSeconds) || 0
          ));
          if (acceptedSeconds > 0 || result?.eventCommitted) {
            sessionGains = resourceKeys.map((key, i) => add(sessionGains[i],
              maxBN(ZERO, result.resourceGains?.[key] ?? sub(getState()[key] ?? ZERO, resourcesBefore[i]))));
          }
          if (acceptedSeconds > 0) {
            result=settleRecoveryTime(task,result,acceptedSeconds,frozenHistorical,deadline,stepSnapshot);
          }
          if (!(acceptedSeconds > 0) && !result?.eventCommitted) {
            restoreCatchUpStep(task, stepSnapshot);
            stepRolledBack = true;
          }
        } catch (error) {
          stepError = error;
          if (stepSnapshot) {
            try {
              restoreCatchUpStep(task, stepSnapshot);
              stepRolledBack = true;
            } catch (restoreError) {
              stepError = new AggregateError(
                [error, restoreError],
                `Offline step failed and rollback also failed: ${restoreError.message || restoreError}`
              );
            }
          }
        } finally {
          if (transactionStarted) {
            try {
              endTransaction();
            } catch (error) {
              transactionEndFailed = true;
              stepError = stepError
                ? new AggregateError([stepError, error], `Offline step and transaction finalization failed: ${error.message || error}`)
                : error;
            }
          }
        }
        if (stepError && stepSnapshot && (!stepRolledBack || transactionEndFailed)) {
          try {
            restoreCatchUpStep(task, stepSnapshot);
            stepRolledBack = true;
          } catch (restoreError) {
            stepError = new AggregateError(
              [stepError, restoreError],
              `Offline transaction failed and rollback also failed: ${restoreError.message || restoreError}`
            );
          }
        }
        if (stepError) {
          if(frozenHistorical&&stepRolledBack&&!transactionEndFailed&&acceptedSeconds===0&&retryHistoricalAsExact(task,stepError)){
            return "retry";
          }
          const diagnostic=catchUpDiagnostic("exception",task,requestedSeconds,result,stepError);
          if(stepRolledBack&&!transactionEndFailed)pauseFailedTask(task,{...diagnostic,stepRolledBack:true});
          else pauseCatchUp(diagnostic);
          return "paused";
        }
        if (acceptedSeconds > 0) {
          pauseNotices.reset();
          // A proposed unit can still roll back during transaction finalization.
          // Only publish the gains that accompanied this accepted source and cursor.
          context.onCommittedRecovery?.(result, rateIdentity, task.source);
        }
        if (result?.eventCommitted) {
          task.currentStepDiscreteEvents += 1;
        }
        if (!(acceptedSeconds > 0) && !result?.eventCommitted) {
          const diagnostic = catchUpDiagnostic("zero-progress", task, requestedSeconds, result);
          // Fixed rules never retry with the obsolete frame/integration engine.
          pauseFailedTask(task,diagnostic);
          return "paused";
        }
        task.preparedStepPlan = null;
        const inventoryChanged = treasuresBefore !== catchUpTreasureKey();
        if (task.currentStepRemaining <= epsilon || result?.requiresReplan ||
            result?.formulaChanged || inventoryChanged) {
          completeCatchUpStep(task, true);
        } else if (task.currentPartRemaining <= epsilon) {
          task.currentPartRemaining = task.remainingParts.shift() || task.currentStepRemaining;
        }
        return "committed";
      }

      function simulateOfflineProgress(elapsedSeconds, clockSeconds = elapsedSeconds) {
        appendCatchUpTask(elapsedSeconds, clockSeconds);
        if (!(pendingCatchUpSeconds > 0)) return Promise.resolve("");
        // Hard gate, not a UI convention. Even a mistaken queueCatchUpNotice /
        // simulateOfflineProgress from the main loop or any other entry point
        // must not reach planning, compiled-micro, FixedSegment or kernel work
        // before startCatchUp explicitly releases the handoff/paint gate.
        if (catchUpAwaitingStart) { publishCatchUpStatus(); return catchUpPromise || Promise.resolve(""); }
        if (catchUpPaused||awaySuspended) return Promise.resolve("");
        if (catchUpPromise) return catchUpPromise;
        // A legacy trailing loss belongs after the online prefix. Making it an
        // ordinary FIFO barrier seals a fractional prefix and keeps both pieces
        // separately recoverable if confirmation fails.
        const ledger=getState().core.runtime.timeLedger, pending=ledger.pendingDiscard;
        if(pending&&!catchUpTasks.some(task=>task.source==='offline')){
          ledger.pendingDiscard=null;
          try{
            appendCatchUpTask(pending.game,pending.clock,{source:'discard',reason:pending.reason,speed:pending.speed??pending.game/pending.clock,
              originalCompensationEligible:pending.compensationEligible===true,randomMode:'state',sealed:true,presentation:'quiet'});
          }catch(error){ledger.pendingDiscard=pending;throw error;}
        }
        // Ordinary sub-frame time is real debt, but has no runnable frame yet.
        // Do not create a worker, save or notification for every 16ms tail.
        if (!prepareQueueHead()) return Promise.resolve("");
        const limit=WIS.Simulation.SettlementLimit;
        const candidateMs=context.candidateTimeoutMs??limit?.candidateTimeoutMs??2000;
        // Only the no-progress timer excludes waits for a durable checkpoint ACK.
        const onlineWatchdogNow=context.onlineWatchdogNow||catchUpClockNow;
        let watchedJob=null,progressAt=0,lastProgress;
        function prepareRecoveryUnit(task,bridgeSeconds,frozenHistorical,deadline) {
          if(task.source==='offline'||frozenHistorical)
            return prepareFrozenRecovery(task,bridgeSeconds,frozenHistorical,deadline);
          if(!context.prepareOnlineWork||task.randomMode!=='state')return true;
          try{
            if (!task.onlineWork) task.onlineWork = context.prepareOnlineWork(bridgeSeconds,{
              source:'online',compensationEligible:task.compensationEligible,
              ...(task.legacyPricing?{legacyPricing:true}:{}),
              ...(task.halfSecondPricing?{halfSecondPricing:true}:{}),
              clockRatio:task.remainingClockSeconds>0?1/task.speed:0,
              logicalTickRemaining:task.logicalTickRemaining,
              queueClockSeconds:task.remainingClockSeconds,queueSpeed:task.speed,
              strictQueueEnd:exactHistory(task),cadenceEnd:bridgeSeconds<task.remainingGameSeconds
            });
            const job=task.onlineWork;
            if(watchedJob!==job){
              watchedJob=job;
              lastProgress=job.progress?.();
              progressAt=onlineWatchdogNow();
            }
            const work=job.advance(deadline);
            if(!work.done){
              const progress=job.progress?.(),now=onlineWatchdogNow();
              if(limit?limit.advanced(progress,lastProgress):Number.isSafeInteger(progress)&&progress>(lastProgress||0)){
                lastProgress=progress;
                progressAt=now;
              }else if(now-progressAt>=candidateMs){
                throw Object.assign(Error('在线恢复计算无进展，待结时间已保留'),{code:'online-candidate-timeout'});
              }
              return false;
            }
            watchedJob=null;
            task.onlineToken=work.token;
            task.onlineWork=null;
            return true;
          }catch(error){
            const detail=limit?.describe?.(task.onlineWork);
            task.onlineWork?.close?.();
            task.onlineWork=null;
            task.onlineToken=null;
            const diagnostic=catchUpDiagnostic('online-plan-failed',task,bridgeSeconds,null,error);
            if(detail&&diagnostic.error)diagnostic.error.candidate=detail;
            pauseFailedTask(task,diagnostic);
            return false;
          }
        }
        const generation = ++catchUpGeneration;
        ensureCatchUpSession();
        catchUpInProgress = true;
        catchUpCompleted = false;
        catchUpPromise = new Promise((resolve) => { catchUpResolver = resolve; });
        const activePromise = catchUpPromise;
        function finishRun(report, checkpointOnPause = false) {
          const resolver = catchUpResolver;
          catchUpInProgress = false;
          try {
            if (catchUpCompleted) finishCatchUpClock();
            else if (checkpointOnPause) checkpointCatchUp();
          } catch (error) {
            console.error("WIS catch-up finalization failed.", error);
          }
          catchUpPromise = null;
          catchUpResolver = null;
          try {
            publishCatchUpStatus();
          } catch (error) {
            console.error("WIS catch-up status publication failed.", error);
          } finally {
            resolver?.(report);
          }
        }
        checkpointCatchUp(presentation==='blocking');
        publishCatchUpStatus();
        void (async () => {
          const firstStatus = getCatchUpStatus();
          if (firstStatus.presentation === 'blocking' && firstStatus.sessionSource !== 'online' &&
              firstStatus.originalClockSeconds >= CONFIG.offlineNoticeMinSeconds) await yieldForFirstPaint(true);
          while (generation === catchUpGeneration && !catchUpPaused && !awaySuspended) {
            if (catchUpTasks.length === 0||!prepareQueueHead()) break;
            // Historical treasure work never runs inside the simulation's
            // 0.1-second domain transaction. No clock or RNG advances here.
            const recovery=WIS.Meta.TreasureProgress.Recovery;
            if(recovery.needed(getState())){
              treasureRecoveryJob=recovery.create(getState());publishCatchUpStatus();
              const paint=()=>typeof context.yieldToHost==='function'?context.yieldToHost():
                typeof window.requestAnimationFrame==='function'&&!document.hidden
                  ?new Promise(resolve=>window.requestAnimationFrame(()=>window.setTimeout(resolve,0)))
                  :yieldForFirstPaint();
              try{
                await paint();
                while(generation===catchUpGeneration&&!catchUpPaused&&!awaySuspended){
                  const result=treasureRecoveryJob.advance(performance.now()+6);
                  publishCatchUpStatus();
                  if(result.done){treasureRecoveryResult={...result.stats,stocks:undefined};break;}
                  await paint();
                }
              }finally{
                treasureRecoveryJob?.cancel();treasureRecoveryJob=null;
                publishCatchUpStatus();
              }
              if(generation!==catchUpGeneration||catchUpPaused||awaySuspended)break;
              checkpointCatchUp(true);
              await yieldForFirstPaint();
              if(generation!==catchUpGeneration||catchUpPaused||awaySuspended)break;
            }
            const frameStartedAt = catchUpClockNow();
            let madeProgress = false;
            let planningYieldRequested = false;
            internalWork=true;
            try {do {
              const task = catchUpTasks[0];
              if (!task||!prepareQueueHead()) break;
              if(task.source==='discard'){
                try{confirmQueuedDiscard(task);madeProgress=true;}
                catch(error){pauseCatchUp(catchUpDiagnostic('checkpoint-failed',task,0,null,error));}
                continue;
              }
              const historicalDuration=historicalOnlineDuration(task);
              const frozenHistorical=historicalDuration>0;
              const bridgeSeconds=recoverySpan(task,historicalDuration);
              if(!(bridgeSeconds>epsilon)){catchUpTasks.shift();continue;}
              const deadline=frameStartedAt+frameBudgetMs;
              if(!prepareRecoveryUnit(task,bridgeSeconds,frozenHistorical,deadline)){
                planningYieldRequested=!catchUpPaused;
                break;
              }
              const outcome=commitRecoveryUnit(task,bridgeSeconds,frozenHistorical);
              if(outcome!=='committed'){
                planningYieldRequested=outcome==='retry';
                break;
              }
              madeProgress=true;
            } while (!planningYieldRequested && !catchUpPaused && catchUpTasks.length > 0 &&
              catchUpClockNow() - frameStartedAt < frameBudgetMs);
            } finally {
              internalWork=false;
              settlementCosts.maxSyncWorkMs=Math.max(settlementCosts.maxSyncWorkMs,catchUpClockNow()-frameStartedAt);
              settlementCosts.slices++;
            }
            publishCatchUpStatus();
            const privateCandidate = planningYieldRequested && !madeProgress && !catchUpPaused;
            // Until a candidate commits, the preceding checkpoint still owns all its time.
            if (!privateCandidate) checkpointCatchUp(catchUpPaused);
            if(catchUpPaused)break;
            if (planningYieldRequested || catchUpTasks.length > 0 || !madeProgress)
              await yieldForFirstPaint(false,privateCandidate,catchUpTasks.length===1&&catchUpTasks[0].source==='offline');
          }
          if (generation !== catchUpGeneration) return;
          if (!catchUpPaused && catchUpTasks.length===1 && catchUpTasks[0]?.source==='online' &&
              !catchUpTasks[0].sealed && catchUpTasks[0].remainingGameSeconds<phasePeriodSeconds-epsilon) {
            // Caught up to the normal fractional online tail. A later actual
            // backlog starts a new delay measurement, without erasing debt.
            // Blocking must release this tail too; otherwise no new online
            // time could arrive to complete its next original frame.
            presentation='quiet';
            catchUpSessionStartedAt=Date.now();
          }
          if (!catchUpPaused && recordCurrentAchievements()) markAchievementsDirty();
          if (!catchUpPaused) notifyNewAchievements();
          const completed = !catchUpPaused && catchUpTasks.length === 0 && !(pendingCatchUpSeconds > epsilon);
          const report = completed
            ? formatOfflineProgressReport(catchUpOriginalClockSeconds, catchUpSessionBefore)
            : "";
          if (completed) {
            catchUpOriginalProcessedClockSeconds = catchUpOriginalClockSeconds;
            catchUpSessionProcessedClockSeconds = catchUpOriginalClockSeconds;
            catchUpCompleted = true;
            catchUpCompletedReport = formatOfflineProgressReport(
              catchUpSessionProcessedClockSeconds,
              catchUpSessionBefore,
              { force: true }
            );
          }
          finishRun(report);
        })().catch((error) => {
          if (generation !== catchUpGeneration) return;
          if (catchUpTasks.length > 0 || pendingCatchUpSeconds > epsilon) {
            pauseCatchUp(catchUpDiagnostic(
              "worker-exception",
              catchUpTasks[0] || null,
              catchUpTasks[0]?.currentStepRemaining || 0,
              null,
              error
            ));
          } else {
            catchUpPaused = false;
            catchUpPauseReason = null;
            catchUpOriginalProcessedClockSeconds = catchUpOriginalClockSeconds;
            catchUpSessionProcessedClockSeconds = catchUpOriginalClockSeconds;
            catchUpCompleted = true;
            try {
              catchUpCompletedReport = formatOfflineProgressReport(
                catchUpSessionProcessedClockSeconds,
                catchUpSessionBefore,
                { force: true }
              );
            } catch (_reportError) {
              catchUpCompletedReport = "游戏进度已恢复";
            }
            console.error("WIS offline catch-up post-processing failed after settlement completed.", error);
          }
          finishRun("", true);
        });
        return activePromise;
      }

      function queueCatchUpNotice(elapsedSeconds, clockSeconds = elapsedSeconds) {
        const promise = simulateOfflineProgress(elapsedSeconds, clockSeconds);
        if (promise === catchUpNoticePromise) return;
        catchUpNoticePromise = promise;
        void promise.then((report) => {
          if (catchUpNoticePromise === promise) catchUpNoticePromise = null;
          if (report) showNotice?.(report, 6000);
          requestRender();
        });
      }

      return Object.freeze({
        simulateOfflineProgress,
        queueCatchUpNotice,
        cancelCatchUp,
        abandonCatchUp, discardCatchUp,
        convertOfflineToCompensation,
        getCalculationProgress, retryCatchUp,
        holdCatchUpUntilUserStart, releaseCatchUpUserStart, startCatchUp,
        pauseCatchUpByPlayer, pauseAfterOnlineError, skipOnlineHead,
        acknowledgeCatchUp,
        appendCatchUpTask,
        sealOnlineTail, suspendForAway, returnFromAway,
        invalidateSourceModels, invalidateOnlineRecoveryWork,
        availableCompensationClockSeconds:()=>WIS.Simulation.Compensation.usableSeconds(Math.max(0,getState().core.runtime.compensation.balance-
          catchUpTasks.filter(t=>t.source==='online'&&t.compensationEligible).reduce((sum,t)=>sum+t.remainingClockSeconds,0))),
        isInternalWork:()=>internalWork,
        getPersistenceSnapshot,
        claimPauseNotice: status => pauseNotices.claim(status),
        restorePersistenceSnapshot, markLoadedRecovery,
        canExtendExactHistory(speed){
          const tail=catchUpTasks[catchUpTasks.length-1];
          return !!tail&&!tail.started&&tail.speed===speed&&exactHistory(tail);
        },
        getCatchUpStatus,
        subscribeCatchUpStatus,
        isCatchUpInProgress: () => catchUpInProgress,
        getPendingCatchUpSeconds: () => pendingCatchUpSeconds,
        getPendingCatchUpClockSeconds: () => pendingCatchUpClockSeconds,
        isCatchUpPaused: () => catchUpPaused,
        isCatchUpAwaitingStart: () => catchUpAwaitingStart && pendingCatchUpSeconds > epsilon,
        getCatchUpStartReason: () => (catchUpAwaitingStart ? catchUpStartReason : null),
        getCatchUpPauseReason: () => catchUpPauseReason
      });
    }
  });
}(window.WIS));
