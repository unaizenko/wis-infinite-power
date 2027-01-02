(() => {
  "use strict";

  const BOOT = window.WIS_BOOT || {enter(){},fail(stage,error){console.error(stage,error);},ready(){},diagnostics(){return {failed:false};}};
  let abortStartup = () => {};
  function paintOpportunity(waitForPaint=true) {
    return new Promise(resolve => {
      let done=false, fallback;
      const finish=()=>{if(done)return;done=true;window.clearTimeout(fallback);resolve();};
      const frames=!document.hidden&&typeof window.requestAnimationFrame==="function";
      fallback=window.setTimeout(finish,frames?250:0);
      if(frames){
        const after=()=>{if(!done)window.setTimeout(finish,0);};
        window.requestAnimationFrame(()=>waitForPaint?window.requestAnimationFrame(after):after());
      }
    });
  }
  function assertBootHealthy(){if(BOOT.diagnostics().failed)throw new Error("启动已中止；请先导出原始存档并重新加载");}
  async function bootstrap() {
  if(BOOT.diagnostics().failed)return;
  BOOT.enter("read-save");
  await paintOpportunity(false);
  assertBootHealthy();
  for(const [name,value] of [["Core.Save",window.WIS?.Core?.Save?.read],["Core.Save.readWork",window.WIS?.Core?.Save?.readWork],["Core.Save.prepareWork",window.WIS?.Core?.Save?.prepareWork],["UI.App",window.WIS?.UI?.App?.create],["Simulation.Loop",window.WIS?.Simulation?.Loop?.create]])
    if(typeof value!=="function")throw new Error("关键游戏接口缺失："+name);
  if(typeof window.BigInt!=="function")throw new Error("浏览器缺少精确大整数 BigInt 支持");
  const CONFIG = WIS.Core.Config;
  const GAME_VERSION = CONFIG.gameVersion;
  const LOGIC_INTERVAL_MS = Math.round(1000 * CONFIG.fixedSettlement.discreteCadenceSeconds);
  const RENDER_INTERVAL_MS = 250;
  const SIMULATION_STEP_SECONDS = WIS.Simulation.SettlementClock.phasePeriod(); // legacy local-rule adapters
  const MAX_ONLINE_STEPS_PER_FRAME = 8;
  const ONLINE_SLICE_BUDGET_MS = 12;
  const MAX_DISCRETE_EVENTS_PER_STEP = 128;
  const SIMULATION_EPSILON = 1e-10;
  const OFFLINE_BOUNDARY_BISECTIONS = 16;
  const CHALLENGE_DEFINITIONS = CONFIG.challenges;
  const { compact: formatCompact, number: format, cost: formatCost } = WIS.UI.Format;
  const Scale = WIS.Power.ScaleLogic;
  const Immortal = WIS.Cultivation.ImmortalLogic;
  const {
    autoUpgradeEnhancements, fitnessMembershipCardCount, superLollipopCount, skyCrystalCount,
    cosmicFiberCount, cosmicWillCount, fiveSpiritStoneCount, train,
    applyResourceSoftcap, applyResourceSoftcapRate, applyResourceSoftcapEffectiveRate,
    applyResourceSoftcapOverTime, applyResourceSoftcapDynamicRateOverTime,
    applyResourceSoftcapProgressive, resourceSoftcapExponent,
    planetSuppressionSoftcapExponent, formatSoftcapExponent,
    activeSoftcapStages, removedSoftcapStages
  } = Scale;
  const {
    autoBreakthroughImmortalRealms, autoUpgradeImmortalAbilities, breathe, chooseCultivation,
    baLingChiCount, cultivationRealmLevel, explore, grantThreeDeficienciesResetReward,
    reconcileMahayanaReincarnationEffects,
    minorTribulationPowerExponent, celestialDeclineExponent, tianNiPearlCount, phantomHeavenMirrorCount,
    mysticHeavenSacredTreeCount, mysticHeavenSpiritSlayingSwordCount
  } = Immortal;

  let savedOfflineRecovery = null, savedTrainingCombo = false, savedTrainingPrefix, saveReadError = null;
  let session=null, hasActiveSlot=false, confirmedPreview=null, firstReader=null;
  // A fresh world can accumulate a short blocking interval during first paint.
  // Its origin, not the input lock or the size of that interval, owns the label.
  let newWorldOpening=false;
  session=WIS.Simulation.SessionClient.create({
    onPresentationError:reportRenderFailure,
    // Leave the journal and diagnostics stable while a player inspects a
    // recovery copy. The callback rechecks the session owner after close.
    deferReconnect(resume){
      const box=document.querySelector('#rescue-dialog[open], #recovery-center[open]');
      if(!box)return false;
      box.addEventListener('close',()=>setTimeout(resume,0),{once:true});
      return true;
    },
    onBalance(){if(initialLoadComplete&&!scrolling())UI.refreshBalanceWindow();},
    allowBalance(){return !initialLoadComplete||(!scrolling()&&UI.wantsBalanceWindow());},
    onDisplayOwnerChange:()=>{
      WIS.Cultivation.ScienceEconomy?.clearDeviceAreas();
      UI.cancelActiveHolds();UI.resetAchievementPresentation();
    },
    onFirstOnlineSettlement:()=>UI.onFirstOnlineSettlement(),
    install(snapshot,tick,rates,owner,wire){
      const next=session.readonly(WIS.Core.State.cloneForSimulation(snapshot.domain));
      confirmedPreview=wire&&Object.isFrozen(wire)?{root:next,wire}:null;
      previewOwners.set(next,owner);setStateDirect(next);WIS.Power.Scale.restoreTreasureTransient(snapshot.powerTransient);WIS.Cultivation.Immortal.restoreTreasureTransient(snapshot.cultivationTransient);WIS.tmp.tick=tick;WIS.tmp.rates=rates;},
    render(){
      UI.syncChallengeNotices();
      requestRender();
      // A restored snapshot is about to receive the new-page return. Wait
      // for its confirmed owner before requesting action quotes.
      if(!hasActiveSlot||initialLoadComplete)scheduleRender(Date.now());
      if(initialLoadComplete && !trainingRefreshPending){
        trainingRefreshPending=true;
        queueMicrotask(()=>{
          trainingRefreshPending=false;
          try{UI.refreshTrainingControl();}catch(error){reportRenderFailure(error);}
        });
      }
    },notice:message=>showNotice(message,6000)
  });
  abortStartup = () => {firstReader?.cancel();session?.close();};
  let loadedState = await loadState();
  BOOT.enter("initialize");
  await paintOpportunity(false);
  assertBootHealthy();
  let state = WIS.Core.State.cloneForSimulation(loadedState);
  const previewOwners = new WeakMap();
  let localRateOwner = {};
  function previewOwner(value = state) { if (!previewOwners.has(value)) previewOwners.set(value, {}); return previewOwners.get(value); }
  let initialLoadComplete = false;
  const canPerformSavedAction = () => initialLoadComplete && (!session || session?.active());
  const canPersistConfirmedState = () => initialLoadComplete && WIS.Core.Save.sessionPolicy().persistenceAllowed;
  let automationSimulation;
  let stepSimulation;
  let offlineSimulation;
  let simulationLoop;
  abortStartup = () => {
    const hadConfirmedStartup=initialLoadComplete;
    initialLoadComplete=false;
    session?.close();
    simulationLoop?.invalidateOnlineScheduler();
    offlineSimulation?.suspendForAway();
    if(!hadConfirmedStartup)setStateDirect(loadedState);
  };
  let renderPending = false;
  let queuedRender = null;
  let queuedRenderForce = false, trainingRefreshPending = false;
  let lastRenderAt = 0, scrollUntil = 0;
  const scrolling=()=>scrollUntil>performance.now();
  let lastUpgradeCostSortSignature = "";
  let lastCultivationCostSortSignature = "";
  let lastUpgradeUnlockSignature = "";
  let lastCultivationUnlockSignature = "";
  let lastTreasureSignature = "";
  let lastChallengeSignature = "";

  let render = () => {};
  let renderResourceDebugPanel = () => {};
  let ensureAdvancedRealmAbilityGroups = () => {};
  let applyTheme = () => {};
  let switchPage = () => {};
  let showNotice = () => {};
  let showAchievementNotice = () => {};
  let showScaleNotice = () => {};
  let markGlobalDirty = () => {};
  let markCurrentPageDirty = () => {};
  let markPagesDirty = () => {};
  let markCostGroupsDirty = () => {};
  let markAchievementsDirty = () => {};

  WIS.Core.Runtime.bind({
    state: () => state,
    setState: next=>{if(session?.active())throw Error("正式状态只能由会话命令提交");setStateDirect(next);}
  });
  WIS.Core.Resources.bind(() => state);
  reconcileMahayanaReincarnationEffects();
  WIS.Meta.TreasureProgress.ensure(state);

  const flatStateKeys = Object.keys(WIS.Core.State.toFlat(state));
  const upgradeFlagKeys = flatStateKeys.filter((key) => key.endsWith("Purchased")).sort();
  const cultivationFlagKeys = flatStateKeys
    .filter((key) => key.endsWith("Unlocked") || key.endsWith("Level"))
    .sort();
  const challengeKeys = Object.keys(CHALLENGE_DEFINITIONS);
  const {
    definitions: achievementDefinitions, states: achievementStates, recordCurrent: recordCurrentAchievements,
    notifyNew: notifyNewAchievements, achievementsUnlocked, upgradesUnlocked, cultivationUnlocked,
    treasuresUnlocked, challengesUnlocked, statisticsUnlocked, hasCurrent: hasAchievement
  } = WIS.Meta.Achievements;
  const { startChallenge, exitChallenge, checkActiveChallengeCompletion } = WIS.Meta.Challenges;

  function freshDefaultState() {
    return WIS.Core.State.fresh();
  }

  async function loadState() {
    // Observe the mirror before any asynchronous lookup. Future writes must
    // still detect if another page replaced it while this page was starting.
    const staged=window.WIS_BOOT?.takeStagedRead?.();
    let work;
    try { work=staged?.work??WIS.Core.Save.readWork(); }
    catch {
      // A transient storage error may clear on the next task. Until a read
      // succeeds, neither a fresh session nor a mirror write is safe.
      await new Promise(resolve=>window.setTimeout(resolve,0));
      assertBootHealthy();
      work=WIS.Core.Save.readWork();
    }
    window.WIS_BOOT?.trace?.("checkpoint-lookup");
    hasActiveSlot=await session.hasCheckpoint();
    window.WIS_BOOT?.trace?.(hasActiveSlot?"checkpoint-found":"mirror-read");
    let channel = null, useChannel = typeof window.MessageChannel === "function";
    function closeChannel() {
      if (!channel) return;
      for (const end of ["port1","port2"]) {
        try { channel[end].close(); } catch {} // Cleanup must not displace a validated result.
      }
      channel=null;
    }
    function nextReadTask() {
      return new Promise(resolve => {
        if (!useChannel) { window.setTimeout(resolve,0); return; }
        let fallback;
        try {
          if (!channel) channel=new window.MessageChannel();
          // A suspended or broken port can accept a post without dispatching.
          // Healthy channels resume immediately and cancel this timer.
          fallback=window.setTimeout(()=>{useChannel=false;closeChannel();resolve();},100);
          channel.port1.onmessage=()=>{window.clearTimeout(fallback);resolve();};
          channel.port2.postMessage(0);
        } catch {
          window.clearTimeout(fallback);
          useChannel=false;closeChannel();window.setTimeout(resolve,0);
        }
      });
    }
    async function newWorld(){
      if(!WIS.Core.RankExact?.createWork||!WIS.Core.Amount?.enabled())return freshDefaultState();
      const creation=WIS.Core.State.freshWork();
      try{
        while(!creation.advance({maximumOperations:512,deadline:performance.now()+3}).done){
          await nextReadTask();
          assertBootHealthy();
        }
        return creation.result();
      }finally{creation.cancel();}
    }
    try {
      if(hasActiveSlot){
        work.cancel();
        const placeholder=await newWorld(),theme=session.checkpointTheme();
        if(theme){
          placeholder.theme=theme;
          document.documentElement.dataset.theme=theme;
        }
        return placeholder;
      }
      const preparing=staged?.preparing??work.prepareStartup?.();
      if(preparing){
        window.WIS_BOOT?.trace?.("validating");
        await preparing;
        assertBootHealthy();
      }
      let previousPhase;
      for (;;) {
        const phase=work.phase?.();
        if(phase!==previousPhase){window.WIS_BOOT?.trace?.(phase);previousPhase=phase;}
        let result;
        try { result=work.advance({maximumOperations:512,deadline:performance.now()+3}); }
        catch (error) {
          // Save marks a rejected mirror read-only. Scheduler/host exceptions
          // must abort startup before an empty authoritative slot can be created.
          if (!WIS.Core.Save.getLoadError()) throw error;
          saveReadError=error;
          return await newWorld();
        }
        if (result.done) break;
        await nextReadTask();
        assertBootHealthy();
      }
      const saved=work.result();
      newWorldOpening=!saved;
      if(staged&&saved)firstReader=work;
      savedOfflineRecovery=saved?.offlineRecovery ?? null;
      savedTrainingCombo=saved?.pendingTrainingCombo === true;
      savedTrainingPrefix=saved?.trainingComboPrefix;
      return saved ? saved.state : await newWorld();
    } catch (error) {
      work.cancel();
      throw error;
    } finally {
      closeChannel();
    }
  }

  function setStateDirect(nextState, { presentationContinuation = false } = {}) {
    if (presentationContinuation) previewOwners.set(nextState, previewOwner());
    else if (state !== nextState) localRateOwner = {};
    state = nextState;
    WIS.Core.Effects.invalidate();
  }

  function upgradeCostSortSignature() {
    return String(state.mindDivisionLevel);
  }

  function cultivationCostSortSignature() {
    return [
      state.qiSpellLevel, state.longevityLevel, state.foundationSpellLevel,
      state.goldenCoreLongevityLevel, state.longevity800Level,
      state.heavenlyTreasureLevel, state.trueSpiritTransformationLevel,
      state.mysticHeavenlyTreasureLevel, state.immortalApertureLevel,
      state.advancedRealmLevel
    ].join("|");
  }

  function stateFlagSignature(keys, source = state) {
    let signature = "";
    for (const key of keys) signature += `|${source[key]}`;
    return signature;
  }

  function recordSignature(record, keys) {
    let signature = "";
    for (const key of keys) {
      const value = record?.[key];
      signature += `|${value === null || value === undefined ? 0 : value}`;
    }
    return signature;
  }

  function preparePageRender(pageName) {
    if (pageName === "treasures") {
      const nextTreasureSignature = [
        state.heavenlyTreasureLevel, state.mysticHeavenlyTreasureLevel,
        state.fiveElementsTreasureUnlocked, state.fiveSpiritStonePurchased,
        recordSignature(state.treasureImprints, WIS.Meta.Treasures.keys)
      ].join("|");
      if (nextTreasureSignature !== lastTreasureSignature) {
        lastTreasureSignature = nextTreasureSignature;
        markPagesDirty("treasures");
      }
    } else if (pageName === "upgrades") {
      const nextUpgradeCostSortSignature = upgradeCostSortSignature();
      if (nextUpgradeCostSortSignature !== lastUpgradeCostSortSignature) {
        lastUpgradeCostSortSignature = nextUpgradeCostSortSignature;
        markCostGroupsDirty("upgrades");
      }
    } else if (pageName === "cultivation") {
      const nextCultivationCostSortSignature = cultivationCostSortSignature();
      if (nextCultivationCostSortSignature !== lastCultivationCostSortSignature) {
        lastCultivationCostSortSignature = nextCultivationCostSortSignature;
        markCostGroupsDirty("cultivation");
      }
    }
  }

  const renderPanel=document.getElementById('render-failure-panel');
  // A transient view fault can outlive two paint frames. Keep manual
  // recovery visible while allowing two slower foreground-only repairs.
  function cancelViewRetry(){
    if(retryTimer!==null)window.clearTimeout(retryTimer);
    retryTimer=null;
  }
  function deferViewRetry(){
    if(document.hidden||retryTimer!==null||renderFailures<3||renderFailures>4)return;
    retryTimer=window.setTimeout(()=>{
      retryTimer=null;
      if(!document.hidden&&renderFailures>=3&&renderFailures<=4)retryDisplay();
    },renderFailures===3?1000:4000);
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden)cancelViewRetry();else deferViewRetry();});
  function retryDisplay(){
    cancelViewRetry();
    if(retryFrame!==null)window.cancelAnimationFrame(retryFrame);
    retryFrame=null;
    try{
      if(session?.retryPresentation?.()===false)throw Error('无法读取已确认的显示状态');
      if(renderFailures>=2){UI.clearPresentationCaches();markCostGroupsDirty();requestRender("all");}
      else requestRender();
      flushRender(Date.now(),{force:true});
    }catch(error){reportRenderFailure(error);}
  }
  function reportRenderFailure(error){
    WIS.Core.Save.diagnose('render',error);
    renderFailures++;
    if(renderFailures>=3){
      if(renderPanel)renderPanel.hidden=false;
      deferViewRetry();
      return;
    }
    if(retryFrame===null)retryFrame=window.requestAnimationFrame(retryDisplay);
  }
  document.getElementById('retry-render')?.addEventListener('click',retryDisplay);

  function requestRender(pageName) {
    if (WIS.Core.Runtime.isProjection()) return;
    markGlobalDirty();
    if (pageName === "all") markPagesDirty();
    else if (typeof pageName === "string") markPagesDirty(pageName);
    else markCurrentPageDirty();

    const nextUpgradeUnlockSignature = [state.highestScaleIndex, state.brickUnlocked, state.wallUnlocked,
      stateFlagSignature(upgradeFlagKeys)].join("|");
    if (nextUpgradeUnlockSignature !== lastUpgradeUnlockSignature) {
      lastUpgradeUnlockSignature = nextUpgradeUnlockSignature;
      markPagesDirty("upgrades");
    }
    const nextCultivationUnlockSignature = [state.cultivation?.active,state.cultivation?.additional?.join(","), state.advancedRealmLevel,
      stateFlagSignature(cultivationFlagKeys)].join("|");
    if (nextCultivationUnlockSignature !== lastCultivationUnlockSignature) {
      const previousRealmLevel = Number(lastCultivationUnlockSignature.split("|")[1]) || 0;
      lastCultivationUnlockSignature = nextCultivationUnlockSignature;
      markPagesDirty("cultivation");
      if (state.advancedRealmLevel !== previousRealmLevel) ensureAdvancedRealmAbilityGroups();
    }
    const nextChallengeSignature = `${state.activeChallenge}|${state.threeCorpseChallengesUnlocked}|${recordSignature(state.challengeCompletions, challengeKeys)}`;
    if (nextChallengeSignature !== lastChallengeSignature) {
      lastChallengeSignature = nextChallengeSignature;
      markPagesDirty("challenges");
    }
    renderPending = true;
  }

  // Publish from the latest committed state in a separate host task. The loop
  // and an asynchronous action completion can request the same publication.
  function scheduleRender(now = Date.now(), { force = false, opening = false } = {}) {
    if (!renderPending && !force) return false;
    // A throttled update owns a trailing render, even if the next heartbeat
    // is far away. A confirmed manual action can bring that render forward.
    if (queuedRender !== null) {
      if (!force || queuedRenderForce) return true;
      window.clearTimeout(queuedRender);
    }
    queuedRenderForce = force;
    const delay = force || now < lastRenderAt ? 0 : Math.max(0, renderInterval(now) - (now-lastRenderAt));
    const handle = window.setTimeout(() => {
      if (queuedRender !== handle) return;
      queuedRender = null;
      const urgent = queuedRenderForce;
      queuedRenderForce = false;
      // A hidden page keeps its dirty state for the foreground. Neither
      // background throttling nor a paused display can own recovery.
      if (document.hidden || renderFailures >= 3) { publishOpening(); return; }
      try {
        // Only the first scheduled presentation may yield between the
        // resource bar and the action page. A manual paint can go first.
        if (opening && render({initialHeader:true})) {
          publishOpening(true);
          paintOpportunity(false).then(() => {
            if (initialLoadComplete && renderPending) scheduleRender(Date.now(),{force:true});
            else publishOpening();
          });
          return;
        }
        if (!flushRender(Date.now(), {force:urgent}) && renderPending) scheduleRender();
      } catch(error) {
        publishOpening();
        if(!initialLoadComplete)throw error; // Boot must reject an incompatible checkpoint.
        reportRenderFailure(error);
      }
    }, delay > 0 ? Math.ceil(delay) + 1 : 0);
    queuedRender = handle;
    return true;
  }

  // The header is interactive on its first frame. Give a fresh session's
  // action view the first read of its acknowledged snapshot before recovery
  // can supersede it. Do not await a quote, a heartbeat or a display retry.
  let openingView = null;
  function presentOpening(ready) {
    return new Promise(done => {
      openingView = {ready, done};
      scheduleRender(Date.now(), {force:true, opening:true});
    });
  }
  function publishOpening(headerOnly = false) {
    if (!openingView) return;
    const {ready, done} = openingView;
    if (headerOnly) openingView.ready = null;
    else openingView = null;
    ready?.();
    if (!headerOnly) done();
  }

  function renderInterval(now){
    const base=RENDER_INTERVAL_MS*(1+(session?.foregroundLoad?.()??(session?.foregroundBusy?.()?1:0)));
    // Yield a periodic refresh to the end of a swipe. Keep a trailing paint
    // during continuous motion and never delay an explicit action or tab.
    const wait=scrollUntil-performance.now();
    return wait>0?Math.max(base,Math.min(750,now-lastRenderAt+wait)):base;
  }
  let renderFailures=0, retryFrame=null, retryTimer=null;
  function flushRender(now = Date.now(), { force = false } = {}) {
    if (!renderPending && !force) return false;
    if (!force && now >= lastRenderAt && now - lastRenderAt < renderInterval(now)) return false;
    if (queuedRender !== null) window.clearTimeout(queuedRender);
    queuedRender = null;
    queuedRenderForce = false;
    try {
      render();
    } finally {
      if (openingView) publishOpening();
    }
    if(renderFailures){
      renderFailures=0;
      cancelViewRetry();
      if(renderPanel)renderPanel.hidden=true;
      if(retryFrame!==null)window.cancelAnimationFrame(retryFrame);
      retryFrame=null;
    }
    renderPending = false;
    lastRenderAt = now;
    return true;
  }

  function persistStateNow(options = {}) {
    if(session?.active()){const pending=session.save(options);pending.catch(error=>WIS.Core.Save.noteFailure(error));return pending;}
    if(!canPersistConfirmedState())return false;
    return WIS.Core.Save.persistLive(state,simulationLoop,offlineSimulation,options);
  }

  function saveState(options = {}) {
    if(session?.active())return session.save(options);
    if (WIS.Core.Runtime.isProjection() || !canPerformSavedAction()) return false;
    // Import commit must be synchronous: the transaction cannot release the old
    // session until the newly installed state and its recovery debt are in storage.
    if (options.closing === true || options.importCommit === true) return persistStateNow(options);
    if (stepSimulation) stepSimulation.requestSave();
    else return persistStateNow(options);
  }

  function multiplyEffects(effects) {
    return WIS.Core.Formulas.multiply(effects);
  }

  function multiplierEffectValue(effect) {
    return typeof effect === "object" && effect !== null ? effect.value : effect;
  }

  function multiplyEffectGroups(groups) {
    return multiplyEffects(Object.values(groups).flat());
  }

  function calculateSourceGain({ base = 0, additive = 0, multipliers = [], exponents = [], softcaps = [] } = {}) {
    return WIS.Core.Formulas.source({ base, additive, multipliers, exponents, softcaps });
  }

  function calculateRegionGain(sourceGains, { multipliers = [], exponents = [], softcaps = [] } = {}) {
    return WIS.Core.Formulas.region(sourceGains, { multipliers, exponents, softcaps });
  }

  const formatMultiplierGroups = groups => WIS.UI.Format.multiplierGroups(groups, multiplierEffectValue);

  // Explicit load/player-action boundary. Simulation retains its existing
  // event checks; rendering must never be required to activate rewards.
  function playerAction(work) {
    return (...args) => { if(!canPerformSavedAction()||simulationLoop?.isDeferredActionPending?.()||offlineSimulation?.getCatchUpStatus().locked)return false;
      if(simulationLoop?.beforePlayerAction?.()===false)return false;
      const result = work(...args); completePlayerAction(); return result; };
  }

  function requestLocalAction(factory) {
    return simulationLoop.requestDeferredAction(original => {
      const work = factory(original), owner = localRateOwner;
      if (!work) return work;
      return {...work, commit(...args) {
        const result = work.commit(...args);
        // These three manual actions install a private candidate in the same run.
        localRateOwner = owner;
        return result;
      }};
    });
  }

  function completePlayerAction() {
    if(session?.active())return;
    previewOwners.set(state, {});
    simulationLoop?.markActionRatesHistorical();
    recordCurrentAchievements();
    updateLifetimeStatistics();
    WIS.Meta.BigNumbers.syncUnlock(state);
  }

  function updateLifetimeStatistics() {
    WIS.Core.State.updateLifetimeStatistics(WIS.Core.Runtime.getState(), cultivationRealmLevel());
  }

  const formatElapsedTime = WIS.UI.Format.elapsedTime;

  const formatGameCalendar = WIS.UI.Format.gameCalendar;

  const invalidateOnlineScheduler = () => simulationLoop?.invalidateOnlineScheduler?.();
  const simulateOfflineProgress = (...args) => { invalidateOnlineScheduler(); return session?.active()?session.recovery('simulateOfflineProgress',args).then(receipt=>typeof receipt.value==='string'?receipt.value:''):offlineSimulation.simulateOfflineProgress(...args); };
  const cancelCatchUp = (...args) => { invalidateOnlineScheduler(); return session?.active()?session.recovery('pauseCatchUpByPlayer',args):offlineSimulation.cancelCatchUp(...args); };
  const skipOnlineHead = preview => session?.active()
    ? session.recovery('skipOnlineHead',[preview]).then(r=>r.status==='done'&&r.value===true)
    : !session&&offlineSimulation.skipOnlineHead(preview);
  const abandonCatchUp = (...args) => { invalidateOnlineScheduler(); return session?.active()?session.recovery('abandonCatchUp',args).then(r=>r.value):offlineSimulation.abandonCatchUp(...args); };
  function convertOfflineToCompensation(automatic=false) {
    if(session?.active())return session.recovery('convertOfflineToCompensation',[automatic]).then(receipt=>receipt.value);
    invalidateOnlineScheduler();
    return offlineSimulation.convertOfflineToCompensation(automatic);
  }
  const retryCatchUp = (...args) => { invalidateOnlineScheduler(); return session?.active()?session.recovery('retryCatchUp',args):offlineSimulation.retryCatchUp(...args); };
  const startCatchUp = (...args) => { invalidateOnlineScheduler(); return session?.active()?session.recovery('startCatchUp',args):offlineSimulation.startCatchUp(...args); };
  const pauseCatchUpByPlayer = () => { invalidateOnlineScheduler(); return session?.active()?session.recovery('pauseCatchUpByPlayer'):offlineSimulation.pauseCatchUpByPlayer(); };
  const acknowledgeCatchUp = (...args) => session?.active()?session.recovery('acknowledgeCatchUp',args):offlineSimulation.acknowledgeCatchUp(...args);
  const getCatchUpStatus = (...args) => session?.active()?session.status():offlineSimulation.getCatchUpStatus(...args);
  const subscribeCatchUpStatus = (...args) => session?session.subscribe(...args):offlineSimulation.subscribeCatchUpStatus(...args);
  const claimPauseNotice = (...args) => offlineSimulation.claimPauseNotice(...args);
  const queueCatchUpNotice = (...args) => offlineSimulation.queueCatchUpNotice(...args);
  const setLastTickAt = (value) => simulationLoop?.setLastTickAt(value);
  function restoreOfflineRecovery(snapshot, historicalOnline = false) {
    invalidateOnlineScheduler();
    const restored = offlineSimulation.restorePersistenceSnapshot(snapshot, 0, { checkpoint: false, fromStorage: true, historicalOnline, discardPausedOnLoad: historicalOnline, allowBatchRetry: historicalOnline });
    const newlyAway = simulationLoop.restoreClosedTime(snapshot,{historicalOnline});
    if(historicalOnline)offlineSimulation.markLoadedRecovery();
    return restored || newlyAway > 0;
  }
  // Import registers the freshly installed save's unsettled time and takes the
  // foreground gate, but does NOT run the settlement worker. Same enqueue call
  // and default task options as bootstrap, so the debt, execution mode and clock
  // ratio are identical. The worker starts only after commit and handoff,
  // when the running UI has had its first paint.
  function prepareImportRecovery(snapshot, pendingTrainingCombo = false) {
    const restored = restoreOfflineRecovery(snapshot, !pendingTrainingCombo);
    // A successful save slice does not imply that all parked blocking time
    // has been handed off. Capture without settlement, then transfer metadata
    // under the recovery gate. A failed handoff rolls back the import transaction.
    offlineSimulation.holdCatchUpUntilUserStart("import");
    const prepared = simulationLoop.prepareSave({ importCommit: true, captureOnly: true });
    const handoff = prepared && simulationLoop.handoffImportRecovery();
    if (!handoff?.complete) throw new Error("导入恢复时间尚未完成交接");
    const paused = offlineSimulation.isCatchUpPaused();
    const pending = offlineSimulation.getPendingCatchUpSeconds() > SIMULATION_EPSILON;
    // Only a blocking recovery waits for committed UI paint. A restored pause
    // owns its own wait, and a quiet online backlog settles inline as before.
    const blocking = pending && offlineSimulation.getCatchUpStatus().presentation === "blocking";
    if (handoff.complete && (paused || !blocking)) offlineSimulation.releaseCatchUpUserStart();
    return {
      restored,
      paused,
      pending,
      awaitingStart: offlineSimulation.isCatchUpAwaitingStart()
    };
  }

  function captureImportStateSnapshot() {
    return { state: WIS.Core.State.cloneForSimulation(state),
      recovery: offlineSimulation.getPersistenceSnapshot(), online: simulationLoop.snapshot(),
      power: WIS.Power.Scale.snapshotTreasureTransient(), cultivation: WIS.Cultivation.Immortal.snapshotTreasureTransient(),
      rates: { ...WIS.tmp.rates }, storage: WIS.Core.Save.storageSnapshot({ transaction: true }) };
  }

  function restoreImportStateSnapshot(snapshot) {
    cancelCatchUp(); setStateDirect(snapshot.state);
    offlineSimulation.restorePersistenceSnapshot(snapshot.recovery, 0, { checkpoint: false });
    simulationLoop.restore(snapshot.online);
    WIS.Power.Scale.restoreTreasureTransient(snapshot.power);
    WIS.Cultivation.Immortal.restoreTreasureTransient(snapshot.cultivation);
    for (const key of Object.keys(WIS.tmp.rates)) delete WIS.tmp.rates[key];
    Object.assign(WIS.tmp.rates, snapshot.rates);
    WIS.Core.Save.restoreStorage(snapshot.storage);
  }

  function infinityRebirth(options) {
    if(session?.active())return session.rebirth(options);
    if(options?.challengeKey&&(simulationLoop.isDeferredActionPending()||offlineSimulation.getCatchUpStatus().locked))throw Error('当前结算尚未完成');
    let previous;
    const next=WIS.Meta.Infinity.commitRebirth(options,{
      getState:()=>state,capture:()=>previous=captureImportStateSnapshot(),
      cancel:()=>{cancelCatchUp();simulationLoop.invalidateOnlineScheduler();},
      install:next=>{setStateDirect(next);simulationLoop.restoreAfterActionReset(previous.online,previous.state.core.runtime.timeLedger);WIS.Power.Scale.resetTransient?.();WIS.Cultivation.Immortal.resetTransient?.();},
      save:()=>saveState({importCommit:true,storageTransaction:previous.storage}),restore:restoreImportStateSnapshot
    });
    WIS.Core.Save.finishStorageTransaction(previous.storage);
    UI.refreshRecoveryStatus();UI.resetCultivationPage();requestRender();return next;
  }

  function beginImportTransaction() {
    if (simulationLoop.isImportHoldActive?.()) return null;
    const now = Date.now();
    // Register the unsampled prefix before capturing rollback/backup. No settlement.
    simulationLoop.captureForegroundTime(now);
    const previous = captureImportStateSnapshot();
    const hold = simulationLoop.beginImportHold(now);
    if (!hold) return null;
    return Object.freeze({ token: hold.token, startedAt: hold.startedAt, previous });
  }

  function commitImportTransaction(transaction) {
    if (!transaction?.token) return { released: false, elapsedSeconds: 0 };
    const result = simulationLoop.finishImportHold(transaction.token, { accountElapsed: false });
    if (result.released) {
      WIS.Cultivation.ScienceEconomy?.clearDeviceAreas();
      WIS.Core.Save.finishStorageTransaction(transaction.previous.storage);
    }
    return result;
  }

  function rollbackImportTransaction(transaction, reason = "import-cancel") {
    if (!transaction?.previous || !transaction?.token || !transaction.previous.storage.transaction?.active)
      return { released: false, elapsedSeconds: 0 };
    let result;
    try {
      restoreImportStateSnapshot(transaction.previous);
    } finally {
      // Disk conflicts/quota failures cannot strand the old session in hold.
      WIS.Core.Save.finishStorageTransaction(transaction.previous.storage);
      result = simulationLoop.finishImportHold(transaction.token, { accountElapsed: true, reason });
    }
    return result;
  }

  async function acquireProtectedImportOwner() {
    if (!window.indexedDB || !window.crypto?.subtle || !navigator.locks)
      throw Error("当前浏览器不支持可靠会话存储，请使用受支持的浏览器");
    const owner = WIS.Simulation.SessionClient.create({});
    try {
      // hasCheckpoint acquires the same exclusive lock used by normal startup.
      // A newer tab may have created a slot even if its mirror write failed.
      if (await owner.hasCheckpoint())
        throw Error("另一页面已建立正式存档，请重新打开游戏后再导入。");
      return owner;
    } catch (error) {
      owner.close();
      throw error;
    }
  }

  const protectedMirror=!WIS.Core.Save.sessionPolicy().persistenceAllowed;
  if(protectedMirror&&!hasActiveSlot){
    session.close();
    session=null;
    console.error("WIS save load failed; original storage is protected. Running a temporary in-memory fallback with autosave disabled.",saveReadError);
  }
  assertBootHealthy();
  const UI = WIS.UI.App.create({session,
    isNewWorldOpening:()=>newWorldOpening,
    canPerformSavedAction, canPersistConfirmedState, acquireProtectedImportOwner,
    saveState, simulateOfflineProgress, cancelCatchUp, skipOnlineHead, abandonCatchUp, convertOfflineToCompensation, retryCatchUp, startCatchUp, pauseCatchUpByPlayer, acknowledgeCatchUp,
    captureImportState: captureImportStateSnapshot,
    restoreImportState: restoreImportStateSnapshot,
    beginImportTransaction, commitImportTransaction, rollbackImportTransaction,
    getCatchUpStatus, subscribeCatchUpStatus, claimPauseNotice, restoreOfflineRecovery, prepareImportRecovery,
    queueCatchUpNotice, achievementStates, recordCurrentAchievements,
    completePlayerAction, notifyNewAchievements, freshDefaultState, formatCompact, format, formatCost,
    multiplyEffects, multiplierEffectValue, multiplyEffectGroups, calculateSourceGain, calculateRegionGain,
    formatMultiplierGroups, formatElapsedTime, formatGameCalendar, resourceSoftcapExponent,
    planetSuppressionSoftcapExponent, formatSoftcapExponent, activeSoftcapStages, removedSoftcapStages,
    achievementDefinitions, achievementsUnlocked, upgradesUnlocked, cultivationUnlocked, treasuresUnlocked,
    challengesUnlocked, statisticsUnlocked, hasAchievement, startChallenge: (...args)=>session?session.dispatch({type:'action',group:'challenges',method:'startChallenge',args}):playerAction(startChallenge)(...args), exitChallenge: (...args)=>session?session.dispatch({type:'action',group:'challenges',method:'exitChallenge',args}):playerAction(exitChallenge)(...args), setLastTickAt,
    previewOwner, preparePageRender, foregroundBusy:()=>session?.foregroundBusy?.(),
    confirmedState:()=>confirmedPreview?.root,
    requestQuote:(...args)=>session?.requestQuote?.(...args),
    confirmedDomain:root=>confirmedPreview&&confirmedPreview.root===root?confirmedPreview.wire:null,
    getCommittedRates:()=>session?.active()?session.view().publishedRates:simulationLoop?.getCommittedRates(),
    recentIncome:resource=>session?.active()?session.recentIncome?.(resource):null,
    onNativeAppState: active => session?session.nativeActive(active):simulationLoop?.setNativeAppActive(active),
    canChangeForegroundSpeed:()=>simulationLoop?.canChangeForegroundSpeed?.()!==false,
    captureForegroundTime: (now = Date.now()) => simulationLoop?.captureForegroundTime?.(now) ?? 0,
    requestDeferredAction:requestLocalAction,
    isDeferredActionPending:()=>session?.active()?session.busy():simulationLoop?.isDeferredActionPending?.()===true,
    cancelDeferredAction:()=>session?.active()?session.cancel('ui-cancel'):simulationLoop?.cancelDeferredAction?.()
  });
  ({
    render, renderResourceDebugPanel, ensureAdvancedRealmAbilityGroups, applyTheme, switchPage, showNotice,
    showAchievementNotice, showScaleNotice, markGlobalDirty, markCurrentPageDirty,
    markPagesDirty, markCostGroupsDirty, markAchievementsDirty
  } = UI);

  automationSimulation = WIS.Simulation.Automation.create({
    autoBreakthroughImmortalRealms,
    autoUpgradeImmortalAbilities,
    autoUpgradeEnhancements
  });
  stepSimulation = WIS.Simulation.Step.create({
    getState: () => state,
    persistStateNow,
    updateLifetimeStatistics,
    recordCurrentAchievements,
    markAchievementsDirty,
    markCostGroupsDirty,
    checkActiveChallengeCompletion,
    runAchievementAutomations: () => automationSimulation.runAchievementAutomations(),
    showScaleNotice,
    scaleRequirement: Scale.scaleRequirement,
    simulationStepSeconds: SIMULATION_STEP_SECONDS,
    epsilon: SIMULATION_EPSILON,
    boundaryBisections: OFFLINE_BOUNDARY_BISECTIONS
  });
  offlineSimulation = WIS.Simulation.Offline.create({
    useWorker: true,
    prepareFixedWork: stepSimulation.prepareFixedWork,
    prepareOnlineWork: stepSimulation.prepareOnlineWork,
    onlineMetrics: stepSimulation.onlineMetrics,
    restoreOnlineMetrics: stepSimulation.restoreOnlineMetrics,
    getState: () => state,
    advanceGameStep:(...args)=>{if(session)throw Error('正式会话禁止旁路推进');return stepSimulation.advanceGameStep(...args);},
    beginTransaction: stepSimulation.beginTransaction,
    endTransaction: stepSimulation.endTransaction,
    recordCurrentAchievements,
    notifyNewAchievements,
    markAchievementsDirty,
    requestRender,
    formatElapsedTime,
    format,
    setLastTickAt,
    checkpoint: persistStateNow,
    snapshotOnlineBoundary:()=>simulationLoop?.snapshot(),
    restoreOnlineBoundary:snapshot=>{if(snapshot)simulationLoop?.restore(snapshot);},
    snapshotTransient: () => ({
      power: WIS.Core.Registries.getActivePower(state)?.snapshotTreasureTransient?.(),
      cultivation: WIS.Core.Registries.getSettlementCultivation(state)?.snapshotTreasureTransient?.()
    }),
    restoreTransient: (snapshot) => {
      WIS.Core.Registries.getActivePower(state)?.restoreTreasureTransient?.(snapshot.power);
      WIS.Core.Registries.getSettlementCultivation(state)?.restoreTreasureTransient?.(snapshot.cultivation);
    },
    resetOnlineAccumulators: () => simulationLoop?.resetAccumulators(),
    snapshotState: ({ borrow = false } = {}) => {
      const powerSystem = WIS.Core.Registries.getActivePower(state);
      const cultivationSystem = WIS.Core.Registries.getSettlementCultivation(state);
      return {
        domain: borrow ? { core: state.core, powerSystem: state.powerSystem, cultivation: state.cultivation, meta: state.meta } : WIS.Core.State.toSerializable(state),
        powerTransient: powerSystem?.snapshotTreasureTransient?.(),
        cultivationTransient: cultivationSystem?.snapshotTreasureTransient?.()
      };
    },
    restoreState: (snapshot) => {
      setStateDirect(WIS.Core.State.cloneForSimulation(snapshot.domain));
      WIS.Core.Registries.getActivePower(state)?.restoreTreasureTransient?.(snapshot.powerTransient);
      WIS.Core.Registries.getSettlementCultivation(state)?.restoreTreasureTransient?.(snapshot.cultivationTransient);
    },
    installWorkerSnapshot: (snapshot) => {
      setStateDirect(snapshot.domain);
      WIS.Core.Registries.getActivePower(state)?.restoreTreasureTransient?.(snapshot.powerTransient);
      WIS.Core.Registries.getSettlementCultivation(state)?.restoreTreasureTransient?.(snapshot.cultivationTransient);
    },
    tianNiPearlCount,
    fitnessMembershipCardCount,
    superLollipopCount,
    skyCrystalCount,
    fiveSpiritStoneCount,
    cosmicFiberCount,
    cosmicWillCount,
    baLingChiCount,
    phantomHeavenMirrorCount,
    mysticHeavenSacredTreeCount,
    mysticHeavenSpiritSlayingSwordCount,
    epsilon: SIMULATION_EPSILON,
    simulationStepSeconds: SIMULATION_STEP_SECONDS
  });
  const onlineCandidateExecutor=WIS.Simulation.OnlineCandidateWorker?.create({step:stepSimulation});
  simulationLoop = WIS.Simulation.Loop.create({
    getState: () => state,
    rateIdentity:()=>WIS.Simulation.Loop.committedRateIdentity(state,localRateOwner),
    advanceGameStep: stepSimulation.advanceGameStep,
    prepareOnlineWork: onlineCandidateExecutor?.prepareOnlineWork || stepSimulation.prepareOnlineWork,
    onlineStateKey: stepSimulation.onlineStateKey,
    onlineFailureKey: WIS.Simulation.Loop.onlineFailureKey,
    commitDiscard: (parts,reason) => {
      const candidate=WIS.Core.State.cloneForSimulation(state);
      const result=WIS.Simulation.DiscardEffects.apply(candidate,parts,reason);
      setStateDirect(candidate, { presentationContinuation: result.events.length === 0 });
      if(result.events.length)try{showNotice('挑战期限已到，本次挑战结束。');}catch(_){}
      return true;
    },
    onFirstOnlineSettlement: () => UI.onFirstOnlineSettlement?.(),
    onOnlineSettlementError: (error,source,retryDelay) => retryDelay>0?WIS.Core.Runtime.call('showNotice','在线计算暂时无进展，待结时间已保留，稍后自动重试。'):WIS.Core.Runtime.call('showNotice','自动结算已停止：'+(error?.code==='online-candidate-timeout'?'重试后仍超时':error?.message||'计算未能完成')+'。待结时间已保留，可在设置中重试或导出存档。'),
    invalidateDeferredQi: stepSimulation.invalidateDeferredQi,
    hasDeferredQi: stepSimulation.hasDeferredQi,
    beginTransaction: stepSimulation.beginTransaction,
    endTransaction: stepSimulation.endTransaction,
    offline: offlineSimulation,
    notifyNewAchievements,
    requestRender,
    requestGlobalRender() { markGlobalDirty(); renderPending = true; },
    flushRender,
    scheduleRender,
    saveState,
    effectiveDevSpeed: () => UI.effectiveDevSpeed(),
    isInitialLoadComplete: () => initialLoadComplete,
    isStateReady: () => initialLoadComplete,
    epsilon: SIMULATION_EPSILON,
    simulationStepSeconds: SIMULATION_STEP_SECONDS,
    maxOnlineStepsPerFrame: MAX_ONLINE_STEPS_PER_FRAME,
    onlineSliceBudgetMs: ONLINE_SLICE_BUDGET_MS,
    maxDiscreteEventsPerStep: MAX_DISCRETE_EVENTS_PER_STEP,
    logicIntervalMs: LOGIC_INTERVAL_MS
  });
  WIS.Core.Save.bindOfflineRecovery((options) => session?.active()?session.view().recovery:offlineSimulation.getPersistenceSnapshot(options));

  WIS.Core.Runtime.bind({
    state: () => state,
    setState: next=>{if(session?.active())throw Error("正式状态只能由会话命令提交");setStateDirect(next);},
    save: saveState,
    infinityRebirth,
    requestQiBatch:shouldRender=>simulationLoop.requestQiBatch(shouldRender),
    requestDeferredAction:requestLocalAction,
    isDeferredActionPending:()=>session?.active()?session.busy():simulationLoop.isDeferredActionPending(),
    cancelDeferredAction:()=>session?.active()?session.cancel('ui-cancel'):simulationLoop.cancelDeferredAction(),
    beforePlayerAction:options=>session?.active()?!session.busy():simulationLoop.beforePlayerAction(options),
    render: requestRender,
    renderAfterAction: (pageName) => {
      requestRender(pageName);
      scheduleRender(Date.now(), { force: true });
    },
    renderImmediately: (pageName) => {
      try {
        requestRender(pageName);
        flushRender(Date.now(), { force: true });
      } catch (error) {
        if (!initialLoadComplete) throw error;
        reportRenderFailure(error);
      }
    },
    showNotice,
    switchPage,
    showAchievementNotice,
    achievementStates,
    notifyNewAchievements,
    cultivationUnlocked,
    treasuresUnlocked,
    applyResourceSoftcap,
    applyResourceSoftcapRate,
    applyResourceSoftcapEffectiveRate,
    applyResourceSoftcapOverTime,
    applyResourceSoftcapDynamicRateOverTime,
    applyResourceSoftcapProgressive,
    resourceSoftcapExponent,
    updateLifetimeStatistics,
    showScaleNotice,
    checkActiveChallengeCompletion,
    cultivationRealmLevel,
    minorTribulationPowerExponent,
    celestialDeclineExponent,
    format,
    freshState: freshDefaultState,
    resetTransientAccumulators: () => {
      simulationLoop?.invalidateOnlineScheduler();
      WIS.Power.Scale.resetTransient?.();
      WIS.Cultivation.Immortal.resetTransient?.();
    },
    resetCultivationPage: UI.resetCultivationPage,
    grantThreeDeficienciesResetReward
  });

  // An active slot restores from its checkpoint. The temporary world supplies
  // a theme and placeholders only, and cannot earn achievements or statistics.
  if(!hasActiveSlot)completePlayerAction();
  await new Promise(resolve=>window.setTimeout(resolve,0));
  assertBootHealthy();
  UI.bindEvents();
  WIS.Game = Object.freeze({
    version: GAME_VERSION,
    beforePlayerAction:options=>session?.active()?!session.busy():simulationLoop.beforePlayerAction(options),
    getSettlementStatus:()=>session?.active()?session.view().settlement:simulationLoop.settlementStatus(),
    retryOnlineSettlement:()=>session?.active()?session.recovery('retryOnlineSettlement'):simulationLoop.retryOnlineSettlement(),
    canPerformSavedAction, canPersistConfirmedState,
    getState: () => state,
    getDomainState: () => WIS.Core.State.domainView(state),
    getPowerSystem: () => WIS.Core.Registries.getActivePower(state),
    getCultivationSystem: () => WIS.Core.Registries.getActiveCultivation(state),
    actions: Object.freeze({
      train: (...args)=>session?session.dispatch({type:'action',group:'scale',method:'train',args}):playerAction(train)(...args),
      breathe: (...args)=>session?session.dispatch({type:'action',group:'immortal',method:'breathe',args}):playerAction(breathe)(...args),
      explore: (...args)=>session?session.dispatch({type:'action',group:'immortal',method:'explore',args}):playerAction(explore)(...args),
      chooseCultivation: (...args)=>session?session.dispatch({type:'action',group:'immortal',method:'chooseCultivation',args}):playerAction(chooseCultivation)(...args),
      startChallenge: (...args)=>session?session.dispatch({type:'action',group:'challenges',method:'startChallenge',args}):playerAction(startChallenge)(...args),
      exitChallenge: (...args)=>session?session.dispatch({type:'action',group:'challenges',method:'exitChallenge',args}):playerAction(exitChallenge)(...args),
      save: saveState
    }),
    simulation: Object.freeze({
      advanceGameStep: stepSimulation.advanceGameStep,
      advanceGame:(...args)=>{if(session)throw Error('正式会话禁止旁路推进');return stepSimulation.advanceGame(...args);},
      simulateOfflineProgress,
      cancelCatchUp,
      abandonCatchUp,
      convertOfflineToCompensation,
      retryCatchUp,
      startCatchUp,
      acknowledgeCatchUp,
      getCatchUpStatus
    })
  });

  applyTheme();
  BOOT.enter("first-view");
  // Stock-only view avoids source/preview evaluation before a paint opportunity.
  document.getElementById("joules").textContent=hasActiveSlot?"读取中":format(state.joules);
  document.getElementById("power").textContent=hasActiveSlot?"读取中":format(state.power);
  document.getElementById("joules-rate").textContent=newWorldOpening?"正在统计产量":"等待恢复";
  await paintOpportunity(); // first-view
  assertBootHealthy();
  BOOT.enter("register-recovery");
  // No save or action may advance the saved watermark before this succeeds.
  if(session){
    try{await session.start(state,savedOfflineRecovery,savedTrainingCombo,savedTrainingPrefix,firstReader);}
    finally{firstReader?.cancel();firstReader=null;}
    if(protectedMirror)WIS.Core.Save.confirmSessionLoad();
    applyTheme();
  }else simulationLoop.restoreClosedTime(null);
  initialLoadComplete=true;
  // Past this point abortStartup closes the confirmed owner. Its private
  // pre-start rollback and recovery inputs would otherwise stay captured
  // by the long-lived UI callbacks for the entire life of the page.
  loadedState=savedOfflineRecovery=savedTrainingPrefix=null;
  const startedAway = session ? session.isAway() : document.hidden;
  if(startedAway){if(session)await session.save({closing:true});else simulationLoop.prepareSave({closing:true});}
  ensureAdvancedRealmAbilityGroups();
  switchPage("actions", { deferRender: true });
  markCostGroupsDirty();
  requestRender();
  const ready = () => BOOT.ready({mode:WIS.Core.Save.sessionPolicy().mode});
  // A returning slot has already admitted its foreground clock. Enqueue
  // recovery in this same task, before its first pulse can enter between
  // the header and the remaining view and strand an admitted interval.
  if (hasActiveSlot || startedAway || !session || session.status().locked) {
    scheduleRender(Date.now(),{force:true,opening:true});
    ready();
  } else {
    await presentOpening(ready);
    assertBootHealthy();
  }
  if(!session)simulationLoop.start(); // Protected temporary sessions retain the existing in-memory owner.

  // Historical recovery owns its own gate. Base UI readiness never waits for
  // its potentially long promise, and Worker writes retain their durable ACK.
  try {
    if(WIS.Core.Save.sessionPolicy().durableRecoveryAllowed && !(session && (startedAway || session.isAway())))
      await simulateOfflineProgress(0);
  } catch(error) {
    WIS.Core.Save.noteFailure(error);
    showNotice("离线恢复已暂停，剩余时间仍保留："+(error.message||error),6000);
  } finally {
    newWorldOpening=false;
  }
  if(!initialLoadComplete)return;
  markCostGroupsDirty();
  requestRender();
  scheduleRender(Date.now());
  try {if (!(session && (startedAway || session.isAway()))) await saveState();} catch(error) {WIS.Core.Save.noteFailure(error);}
  if(!offlineSimulation.isCatchUpPaused()&&!WIS.Core.Save.getLoadError())notifyNewAchievements();
  // Periodic saves must not accumulate while an earlier save awaits durable
  // confirmation. Manual, closing and import saves retain independent receipts.
  let periodicSavePending=false,interactionUntil=0;
  // Avoid starting a periodic mirror during a tap or a kinetic scroll.
  // A continuous gesture can postpone one request by at most 600 ms.
  const noteInteraction=event=>{
    interactionUntil=performance.now()+150;
    scrollUntil=event.type==="pointerdown"?0:interactionUntil;
  };
  for(const event of ["pointerdown","scroll","touchmove"])
    window.addEventListener(event,noteInteraction,{capture:true,passive:true});
  window.setInterval(async()=>{
    if(document.hidden||session?.isAway()||periodicSavePending)return;
    periodicSavePending=true;
    try {
      const owner=session?.displayOwner?.();
      // A second gesture can start while the worker prepares the file.
      // Share one wait budget between submission and the actual write.
      let remaining=600;
      function yieldToGesture(){
        const now=performance.now(),wait=Math.min(remaining,Math.ceil(interactionUntil-now));
        if(wait<=0||document.hidden||session?.isAway()||session?.displayOwner?.()!==owner)return;
        remaining-=wait;
        return new Promise(resolve=>window.setTimeout(resolve,wait)).then(yieldToGesture);
      }
      const pause=yieldToGesture();
      if(pause){
        await pause;
        if(document.hidden||session?.isAway()||session?.displayOwner?.()!==owner)return;
      }
      await persistStateNow({preserveSourceModels:true,captureOnly:true,periodic:true,yieldToGesture});
    }
    catch {} // persistStateNow reports the storage failure through Save.
    finally {periodicSavePending=false;}
  },5000);
  }
  window.setTimeout(()=>{
    bootstrap().catch(error=>{
      try{abortStartup();}catch(cleanupError){console.error("WIS startup cleanup",cleanupError);}
      BOOT.fail(BOOT.diagnostics().stage||"initialize",error,{canRetry:false});
    });
  },0);
})();
