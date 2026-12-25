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
    if(systems.adventurer!==undefined){
      systems.adventurer=WIS.Cultivation.Adventurer.validate(systems.adventurer,restored);
      WIS.Cultivation.Adventurer.restoreMilestones(restored);
    }
    const science=systems.science;
    if(science&&(science.contractClock!==2||science.milestoneLevel===undefined||science.version===1||!science.rebuild||!science.stats||!science.learned||
        science.replay||science.trial||science.archive?.ceiling!==undefined||(science.archive&&science.archive.contractClock!==2))){
      WIS.Cultivation.Science.validate(science,restored);
      WIS.Cultivation.Science.restoreMilestones(restored,science);
      if(science.universe)restored.meta.achievements.universe=restored.meta.achievements.sci14=true;
    }
    if(science)WIS.Cultivation.ScienceReplay.validateMembership(restored);
    if(WIS.Meta.ClosedTreasures?.reconcilePaidStock(restored))
      WIS.Meta.ClosedTreasures.validate(restored);
    WIS.Meta.Achievements.restoreSystemProficiency(restored);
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
    const common={getState:()=>state,epsilon:1e-10,simulationStepSeconds:WIS.Core.Config.fixedSettlement.discreteCadenceSeconds,boundaryBisections:16};
    const step=WIS.Simulation.Step.create({...common,onlineProofOwner:host.onlineProofOwner,persistStateNow:()=>host.checkpoint(),updateLifetimeStatistics:statistics,
      recordCurrentAchievements:A.recordCurrent,markAchievementsDirty:noop,markCostGroupsDirty:noop,
      checkActiveChallengeCompletion:WIS.Meta.Challenges.checkActiveChallengeCompletion,autoBreakthroughImmortalRealms:I.autoBreakthroughImmortalRealms,
      runAchievementAutomations:automation.runAchievementAutomations,showScaleNotice:noop,scaleRequirement:Scale.scaleRequirement});
    offline=WIS.Simulation.Offline.create({...common,...step,useWorker:false,
      getRateIdentity:host.getRateIdentity,onCommittedRecovery:host.onCommittedRecovery,
      recoveryBudgetMs:host.recoveryBudgetMs,candidateTimeoutMs:host.candidateTimeoutMs,
      onlineWatchdogNow:host.onlineWatchdogNow,
      achievementStates:A.states,recordCurrentAchievements:A.recordCurrent,
      notifyNewAchievements:noop,markAchievementsDirty:noop,showNotice:noop,requestRender:noop,
      formatElapsedTime:WIS.UI.Format.elapsedTime,format:WIS.UI.Format.number,resetOnlineAccumulators:noop,
      checkpoint:()=>host.checkpoint(),checkpointIntervalMs:100,yieldToHost:privateCandidate=>host.yield(privateCandidate),snapshotState:snapshot,restoreState:restore,
      snapshotTransient:()=>({power:WIS.Power.Scale.snapshotTreasureTransient(),cultivation:WIS.Cultivation.Immortal.snapshotTreasureTransient()}),
      restoreTransient:p=>{WIS.Power.Scale.restoreTreasureTransient(p.power);WIS.Cultivation.Immortal.restoreTreasureTransient(p.cultivation);},
      setLastTickAt(now){const ledger=state.core.runtime.timeLedger;if(ledger.awaySince===null)state.core.runtime.timeLedger={...ledger,boundaryAt:Math.max(ledger.boundaryAt,now)};},
      ...Object.fromEntries(['fitnessMembershipCardCount','superLollipopCount','skyCrystalCount','fiveSpiritStoneCount','cosmicFiberCount','cosmicWillCount'].map(k=>[k,Scale[k]])),
      ...Object.fromEntries(['tianNiPearlCount','baLingChiCount','phantomHeavenMirrorCount','mysticHeavenSacredTreeCount','mysticHeavenSpiritSlayingSwordCount'].map(k=>[k,I[k]]))});
    return Object.freeze({getState:()=>state,installState:setState,snapshot,offline,step});
  }
  WIS.Simulation.OfflineHeadless=Object.freeze({create,restoreCheckpointDomain});
}(window.WIS));
