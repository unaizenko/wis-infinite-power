(function defineOfflineHeadless(WIS) {
  'use strict';
  // Host adapter only: all math, events and queue accounting stay in the same
  // production Step/Offline modules used by game.js and deterministic references.
  // A session checkpoint stores a full domain and bypasses the file loader's defaults.
  function restoreCheckpointDomain(domain) {
    const restored = WIS.Core.State.cloneForSimulation(domain);
    const infinity = restored.meta.infinity;
    if (infinity.daluoPath === undefined) infinity.daluoPath = null;
    if (infinity.daluoVictories === undefined) infinity.daluoVictories = [];
    restored.askOfflineReward = restored.askOfflineReward === true;
    restored.buttonConfirmationEnabled = restored.buttonConfirmationEnabled === true;
    restored.challengeConfirmationEnabled = restored.challengeConfirmationEnabled !== false;
    restored.disableAutoOnCultivationReset = restored.disableAutoOnCultivationReset !== false;
    // Older IndexedDB checkpoints predate these filters. The session
    // accepts only existing boolean preferences, unlike JSON migration.
    restored.hideUnlockedImmortalRealms = restored.hideUnlockedImmortalRealms === true;
    restored.hideMaxedMartialAbilities = restored.hideMaxedMartialAbilities === true;
    if(restored.meta.achievements.rapidUniverseStructure===true||restored.meta.challenges.challengeCompletions.infinityFast>0){
      infinity.challengeRewards={...infinity.challengeRewards,infinityFast:true};
      delete restored.meta.achievements.rapidUniverseStructure;
    }
    if(restored.cultivation.systems.martial.history?.unlockedAbilities?.shatterVoid===true)
      restored.meta.martialQualifications.shatterVoid=true;
    const prefs=restored.core.preferences;
    Object.assign(prefs,WIS.Core.State.fixedOfflinePreferences);
    delete prefs.onlineOverloadDiscardEnabled;
    WIS.Cultivation.Xiuzhen.restoreCheckpointResources(restored);
    // Older active slots bypass JSON imports. Upgrade only this private copy.
    const systems=restored.cultivation.systems;
    if(systems.mystic!==undefined)systems.mystic=WIS.Cultivation.Mystic.validate(systems.mystic);
    else if(WIS.Core.Registries.isCultivationActive(restored,'mystic')||restored.cultivation.paused?.includes('mystic'))throw Error('缺少神秘学体系数据');
    if(systems.adventurer!==undefined){
      systems.adventurer=WIS.Cultivation.Adventurer.validate(systems.adventurer,restored);
      WIS.Cultivation.Adventurer.restoreMilestones(restored);
    }
    const science=systems.science;
    // A current checkpoint already uses wall seconds. Its clock is not
    // evidence that its currencies, milestones or nested runs were checked.
    if(science){
      WIS.Cultivation.Science.validate(science,restored);
      WIS.Cultivation.Science.restoreMilestones(restored,science);
      if(science.universe)restored.meta.achievements.universe=restored.meta.achievements.sci14=true;
      WIS.Cultivation.ScienceReplay.validateMembership(restored);
    }
    if(systems.mystic)WIS.Cultivation.Mystic.validateMembership(restored);
    if(systems.adventurer?.heartRun)WIS.Cultivation.Adventurer.restoreHeartMembership(restored);
    if(WIS.Meta.ClosedTreasures?.reconcilePaidStock(restored))
      WIS.Meta.ClosedTreasures.validate(restored);
    WIS.Meta.Achievements.restoreSystemProficiency(restored);
    WIS.Core.IncomePool?.validate(restored);
    const precision=WIS.Core.ResourcePrecision;
    if(precision?.active()&&restored.meta.ordinaryPrecisionVersion!==precision.version){
      precision.migrate(restored);
      const S=WIS.Core.State;
      for(const key of S.statisticKeys)S.setStatistic(restored,key,S.readStatistic(restored,key));
    }
    return restored;
  }
  function create(initial,host={}) {
    const S=WIS.Core.State,R=WIS.Core.Runtime,I=WIS.Cultivation.ImmortalLogic,A=WIS.Meta.Achievements,Scale=WIS.Power.ScaleLogic;
    // restore(initial) installs the first private copy before any simulation runs.
    let state,offline;
    const noop=()=>{},setState=next=>{state=next;WIS.Core.Effects.invalidate();};
    const statistics=()=>S.updateLifetimeStatistics(R.getState(),I.cultivationRealmLevel());
    const resetTransient=()=>{WIS.Power.Scale.resetTransient();WIS.Cultivation.Immortal.resetTransient();};
    R.bind({state:()=>state,setState,save:()=>host.checkpoint(),render:noop,renderImmediately:noop,switchPage:noop,showNotice:noop,
      showScaleNotice:noop,showAchievementNotice:noop,notifyNewAchievements:noop,resetCultivationPage:noop,
      achievementStates:A.states,cultivationUnlocked:A.cultivationUnlocked,treasuresUnlocked:A.treasuresUnlocked,
      updateScaleProgress:Scale.updateScaleProgress,upgradesUnlocked:A.upgradesUnlocked,format:WIS.UI.Format.number,freshState:S.fresh,updateLifetimeStatistics:statistics,
      checkActiveChallengeCompletion:WIS.Meta.Challenges.checkActiveChallengeCompletion,resetTransientAccumulators:resetTransient,
      cultivationRealmLevel:I.cultivationRealmLevel,minorTribulationPowerExponent:I.minorTribulationPowerExponent,
      celestialDeclineExponent:I.celestialDeclineExponent,grantThreeDeficienciesResetReward:I.grantThreeDeficienciesResetReward,
      ...Object.fromEntries(['applyResourceSoftcap','applyResourceSoftcapRate','applyResourceSoftcapEffectiveRate','applyResourceSoftcapOverTime',
        'applyResourceSoftcapDynamicRateOverTime','applyResourceSoftcapProgressive','resourceSoftcapExponent'].map(k=>[k,Scale[k]]))});
    WIS.Core.Resources.bind(()=>state);resetTransient();
    function restore(snapshot) {
      setState(restoreCheckpointDomain(snapshot.domain));
      WIS.Core.Registries.getActivePower(state)?.restoreTreasureTransient?.(snapshot.powerTransient);
      WIS.Core.Registries.getSettlementCultivation(state)?.restoreTreasureTransient?.(snapshot.cultivationTransient);
    }
    function snapshot({borrow=false}={}) {
      return {domain:borrow?{core:state.core,powerSystem:state.powerSystem,cultivation:state.cultivation,meta:state.meta}:S.toSerializable(state),
        powerTransient:WIS.Core.Registries.getActivePower(state)?.snapshotTreasureTransient?.(),
        cultivationTransient:WIS.Core.Registries.getSettlementCultivation(state)?.snapshotTreasureTransient?.()};
    }
    restore(initial);
    const automation=WIS.Simulation.Automation.create({autoBreakthroughImmortalRealms:I.autoBreakthroughImmortalRealms,
      autoUpgradeImmortalAbilities:I.autoUpgradeImmortalAbilities,autoUpgradeEnhancements:Scale.autoUpgradeEnhancements});
    const common={getState:()=>state,epsilon:1e-10,simulationStepSeconds:WIS.Simulation.SettlementClock.phasePeriod(),boundaryBisections:16};
    const step=WIS.Simulation.Step.create({...common,onlineProofOwner:host.onlineProofOwner,persistStateNow:()=>host.checkpoint(),updateLifetimeStatistics:statistics,
      recordCurrentAchievements:A.recordCurrent,markAchievementsDirty:noop,markCostGroupsDirty:noop,
      checkActiveChallengeCompletion:WIS.Meta.Challenges.checkActiveChallengeCompletion,
      runAchievementAutomations:automation.runAchievementAutomations,showScaleNotice:noop,scaleRequirement:Scale.scaleRequirement});
    offline=WIS.Simulation.Offline.create({...common,...step,useWorker:false,
      getRateIdentity:host.getRateIdentity,onCommittedRecovery:host.onCommittedRecovery,
      recoveryBudgetMs:host.recoveryBudgetMs,candidateTimeoutMs:host.candidateTimeoutMs,
      onlineWatchdogNow:host.onlineWatchdogNow,
      recordCurrentAchievements:A.recordCurrent,
      notifyNewAchievements:noop,markAchievementsDirty:noop,showNotice:noop,requestRender:noop,
      formatElapsedTime:WIS.UI.Format.elapsedTime,format:WIS.UI.Format.number,resetOnlineAccumulators:noop,
      checkpoint:()=>host.checkpoint(),checkpointIntervalMs:100,yieldToHost:(privateCandidate,offlineTail)=>host.yield(privateCandidate,offlineTail),snapshotState:snapshot,restoreState:restore,
      snapshotTransient:()=>({power:WIS.Power.Scale.snapshotTreasureTransient(),cultivation:WIS.Cultivation.Immortal.snapshotTreasureTransient()}),
      restoreTransient:p=>{WIS.Power.Scale.restoreTreasureTransient(p.power);WIS.Cultivation.Immortal.restoreTreasureTransient(p.cultivation);},
      setLastTickAt(now){const ledger=state.core.runtime.timeLedger;if(ledger.awaySince===null)state.core.runtime.timeLedger={...ledger,boundaryAt:Math.max(ledger.boundaryAt,now)};},
      ...Object.fromEntries(['fitnessMembershipCardCount','superLollipopCount','skyCrystalCount','fiveSpiritStoneCount','cosmicFiberCount','cosmicWillCount'].map(k=>[k,Scale[k]])),
      ...Object.fromEntries(['tianNiPearlCount','baLingChiCount','phantomHeavenMirrorCount','mysticHeavenSacredTreeCount','mysticHeavenSpiritSlayingSwordCount'].map(k=>[k,I[k]]))});
    return Object.freeze({getState:()=>state,installState:setState,snapshot,offline,step});
  }
  WIS.Simulation.OfflineHeadless=Object.freeze({create,restoreCheckpointDomain});
}(window.WIS));
