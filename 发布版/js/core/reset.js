(function defineResetProfiles(WIS) {
  "use strict";

  const { BN, isDecimal } = WIS.Core.BigNum;
  const profiles = new Map();
  const REBIRTH_LEVEL = Object.freeze({ SYSTEM: 1, CHALLENGE: 2, INFINITE: 3 });
  const currentRebirthStatistics = Object.freeze([
    "currentRebirthHighestJ", "currentRebirthTotalJ", "currentRebirthHighestPower",
    "currentRebirthTotalPower", "currentRebirthHighestScaleIndex", "currentRebirthHighestMana",
    "currentRebirthTotalMana", "currentRebirthHighestImmortalPower",
    "currentRebirthTotalImmortalPower", "currentRebirthHighestCultivationRealmLevel"
  ]);
  const clone = (value) => {
    if (isDecimal(value)) return BN(value);
    if (Array.isArray(value)) return value.map(clone);
    if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, clone(entry)]));
    return value;
  };
  const getPath = (root, path) => path.split(".").reduce((value, key) => value?.[key], root);
  const setPath = (root, path, value) => {
    const keys = path.split(".");
    const finalKey = keys.pop();
    const parent = keys.reduce((target, key) => (target[key] || (target[key] = {})), root);
    parent[finalKey] = clone(value);
  };

  function register(id, profile) {
    if (!id || profiles.has(id)) throw new Error(`重置配置重复或无效：${id}`);
    profiles.set(id, Object.freeze({
      id,
      base: "fresh",
      rebirthLevel: null,
      rebirthType: null,
      preserve: [],
      clear: [],
      preservePaths: [],
      clearPaths: [],
      ...profile
    }));
  }

  function describe(id) {
    return profiles.get(id) || null;
  }

  function preservesContent(id,state) {
    return false; // Compatibility query: no achievement preserves all gameplay content.
  }
  // These are player choices and records of manual actions, not owned levels.
  // Use the incoming state: scatter rebuilds martial in its current-domain copy.
  function preservePlayerRecords(next, previous) {
    next.core.preferences = clone(previous.core.preferences);
    const before = previous.cultivation.systems, after = next.cultivation.systems;
    next.powerSystem.systems.scale.history = clone(previous.powerSystem.systems.scale.history);
    after.immortal.history = clone(before.immortal.history);
    if (before.immortal.xiuzhen?.history)
      after.immortal.xiuzhen.history = clone(before.immortal.xiuzhen.history);
    Object.assign(after.martial.automation, before.martial?.automation);
  }
  function preserveChallengeRecords(next, current) {
    const {reincarnationElapsedSeconds, currentScaleElapsedSeconds} = next.core.runtime;
    next.core.runtime = {...clone(current.core.runtime), reincarnationElapsedSeconds, currentScaleElapsedSeconds};
    const {runElapsed, discardedRunElapsed, daluoPath} = current.meta.infinity;
    Object.assign(next.meta.infinity, {runElapsed, discardedRunElapsed, daluoPath});
    preservePlayerRecords(next, current);
  }

  function apply(id, currentState, createFreshState, { context = {}, overrides = {} } = {}) {
    const profile = profiles.get(id);
    if (!profile) throw new Error(`未注册重置配置：${id}`);
    const currentDomain = WIS.Core.State.normalizeDomain(WIS.Core.State.toSerializable(currentState));
    if(profile.rebirthLevel && !context.heartLossSettled) {
      const settled=WIS.Cultivation.Martial.prepareHeartLoss(currentDomain);
      if(settled)currentDomain.meta=settled;
    }
    const freshDomain = WIS.Core.State.normalizeDomain(WIS.Core.State.toSerializable(createFreshState()));
    const current = WIS.Core.State.toFlat(currentDomain);
    const fresh = WIS.Core.State.toFlat(freshDomain);
    const currentTails=clone(currentDomain.meta.statistics.amountTails||{}),freshTails=clone(freshDomain.meta.statistics.amountTails||{});
    const result = profile.base === "current" ? currentDomain : freshDomain;
    const preserve = typeof profile.preserve === "function" ? profile.preserve(current, context) : profile.preserve;
    preserve.forEach((key) => {
      if (Object.prototype.hasOwnProperty.call(current, key)) result[key] = clone(current[key]);
    });
    const clear = typeof profile.clear === "function" ? profile.clear(current, context) : profile.clear;
    clear.forEach((key) => { result[key] = clone(fresh[key]); });
    const preservePaths = typeof profile.preservePaths === "function" ? profile.preservePaths(currentDomain, context) : profile.preservePaths;
    preservePaths.forEach((path) => setPath(result, path, getPath(currentDomain, path)));
    const clearPaths = typeof profile.clearPaths === "function" ? profile.clearPaths(currentDomain, context) : profile.clearPaths;
    clearPaths.forEach((path) => setPath(result, path, getPath(freshDomain, path)));
    const A=WIS.Core.Amount,S=WIS.Core.State;
    if(A?.enabled()){
      const map={};for(const key of S.statisticKeys){
        const path=Object.entries(S.fieldGroups).find(([,keys])=>keys.includes(key))[0]+'.'+key;
        let owner=profile.base==='current'?currentDomain:freshDomain;
        if(preserve.includes(key))owner=currentDomain;if(clear.includes(key))owner=freshDomain;
        if(preservePaths.some(p=>path===p||path.startsWith(p+'.')))owner=currentDomain;
        if(clearPaths.some(p=>path===p||path.startsWith(p+'.')))owner=freshDomain;
        const tail=(owner===currentDomain?currentTails:freshTails)[key];if(tail?.length)map[key]=clone(tail);
      }
      result.meta.statistics.amountTails=map;
    }
    const progressKeys = ["treasureBatch", "treasureProgressFinite", "treasureCredits", "treasureProgress", "treasureProgressResidual", "treasureStockResidual", "treasureProgressResidualTail", "treasureProgressPending", "treasureProgressStatus", "treasureQualifications", "treasureProgressVersion"];
    if (preserve.includes("treasureImprints")) progressKeys.forEach(key => { result.meta[key] = clone(currentDomain.meta[key]); });
    if (clear.includes("treasureImprints") || clearPaths.includes("meta.treasures"))
      progressKeys.forEach(key => { result.meta[key] = clone(freshDomain.meta[key]); });
    if (currentDomain.meta.challenges.dragonlessBestHeart)
      result.meta.challenges.dragonlessBestHeart=clone(currentDomain.meta.challenges.dragonlessBestHeart);
    if (profile.rebirthLevel && profile.rebirthLevel <= REBIRTH_LEVEL.INFINITE &&
        WIS.Meta.Achievements.has(currentDomain,"eternalWitness")) {
      for (const [key,challenge] of Object.entries(WIS.Core.Config.challenges)) {
        if (challenge.system) result.challengeCompletions[key] = current.challengeCompletions[key] || 0;
      }
      result.bestQiLayer = current.bestQiLayer;
    }
    if (profile.rebirthLevel) {
      currentRebirthStatistics.forEach((key) => { result[key] = clone(fresh[key]);if(A?.enabled())delete result.meta.statistics.amountTails[key]; });
      result.reincarnationElapsedSeconds = clone(fresh.reincarnationElapsedSeconds);
    }
    if(clear.includes("explorationProgress")) {
      const p=result.explorationRewards;
      result.explorationRewards={version:1,natural:[],seize:[],levelResidual:clone(p?.levelResidual||[])};
    }
    result.core.runtime.randomState = currentDomain.core.runtime.randomState;
    result.core.runtime.timeLedger = clone(currentDomain.core.runtime.timeLedger);
    result.core.runtime.compensation = clone(currentDomain.core.runtime.compensation);
    for (const key of ["joules", "power", "mana", "immortalPower"]) {
      if (clear.includes(key)) {
        const container = ["joules", "power"].includes(key) ? result.core.resources : result.cultivation.systems.immortal.resources;
        container[`${key}GainResidualTail`] = [];
      }
    }
    Object.entries(overrides).forEach(([key, value]) => {
      if (key.includes(".")) setPath(result, key, value);
      else {result[key] = clone(value);if(A?.enabled()&&S.statisticKeys.includes(key))delete result.meta.statistics.amountTails[key];}
    });
    WIS.Cultivation.Xiuzhen?.reset(result, currentDomain, id, overrides.activeChallenge);
    if(id!=="scatter")result.meta.highMultiverse=WIS.Meta.HighMultiverse.rebirthState(currentDomain);
    // Every rebirth rebuilds the four temporary balances and purchased martial
    // abilities; permanent qualifications remain in the preserved meta branch.
    if (profile.rebirthLevel) {
      const martial = WIS.Cultivation.Martial;
      const history = martial.archiveStatistics(currentDomain);
      if (history) result.meta.statistics.martialHistory = history;
      result.cultivation.systems.martial = martial.fresh();
    }
    preservePlayerRecords(result, currentState);
    const normalized = WIS.Core.State.normalizeDomain(WIS.Core.State.toSerializable(result));
    // Match Save.finishMigration at this committed reset boundary.
    WIS.Cultivation.ExplorationProgress?.validate(normalized);
    return normalized;
  }

  const metaAndStatistics = Object.freeze([
    "lifetimeHighestJ", "lifetimeHighestPower", "lifetimeHighestScaleIndex", "lifetimeTotalJ",
    "lifetimeTotalPower", "lifetimeHighestMana", "lifetimeTotalMana", "lifetimeHighestImmortalPower",
    "lifetimeTotalImmortalPower", "lifetimeHighestCultivationRealmLevel",
    "immortalSelectionCount", "totalElapsedSeconds", "unlockedAchievements", "symbolicPowerMilestones",
    "treasureImprints", "challengeCompletions", "bestQiLayer", "hideUnlockedAchievements",
    "martialAbilityAutomationEnabled", "immortalAbilityAutomationEnabled", "immortalRealmAutomationEnabled",
    "scaleUpgradeAutomationEnabled", "scaleActionAutomationEnabled", "theme"
  ]);

  register("scatter", {
    base: "current",
    rebirthLevel: REBIRTH_LEVEL.SYSTEM,
    rebirthType: "scatter",
    clear: (_state, { nextScatterLevel = 1 }) => [
      "joules", "joulesGainResidual", "power", "powerGainResidual",
      "highestPower", "totalPower", "maxSinglePowerGain", "brickUnlocked", "wallUnlocked",
      "highestScaleIndex", "runningLevel", "rockLevel", "myStylePurchased", "intuitionPurchased",
      "sonicMovementPurchased", "carbonLimitPurchased", "killingIntentPurchased", "rockStrikePurchased",
      "highSpeedMetabolismPurchased", "enduranceEnhancementPurchased", "bulletTimePurchased",
      "dynamicFocusPurchased", "superPerceptionPurchased", "invulnerablePurchased", "regenerationPurchased",
      "superpowerPurchased", "superSpeedThinkingPurchased", "mountainCollapsePurchased", "mindDivisionLevel",
      "hyperRegenerationPurchased", "superpowerEvolutionPurchased", "earthSplitPurchased", "godspeedPurchased",
      "subtlePurchased", "mentalDomainPurchased", "skySplitPurchased", "biologicalQuantificationPurchased",
      "ghostManTransformationPurchased", "destroyCountryPurchased", "humanGhostTransformationPurchased",
      "killingIntentSubstancePurchased", "energyCyclePurchased",
      "mountainShatterPurchased", "bioenergyPurchased", "elementalizationPurchased",
      "killingIntentPerceptionPurchased", "killingIntentWavePurchased", "ultimateIntentPurchased",
      "brainDomainDevelopmentPurchased", "continentSplitPurchased", "continentCollapsePurchased",
      "waveEyePurchased", "elementalAwakeningPurchased", "moonfallPurchased", "flowStatePurchased",
      "selfhoodPurchased", "freedomPurchased", "chicxulubMeteoritePurchased",
      "planetWillPurchased", "starSpiritPurchased", "starShatterPurchased", "spaceQuakePurchased",
      "selflessPurchased", "supernaturalFirePurchased", "fiveSpiritStonePurchased", "selfSuppressionPurchased",
      "stellarFurnacePurchased", "stellarTreasureSeekingPurchased", "gravitationalCollapsePurchased",
      "galacticReturnPurchased", "stellarSeaGiftPurchased", "stellarResonancePurchased",
      "greatAttractorPurchased", "largeScaleAdaptationPurchased", "superclusterCollapsePurchased",
      "cosmicWebPurchased", "scaleUnificationPurchased", "spacetimeFrameworkPurchased",
      "ghostBackPurchased",
      "superLollipopRollProgress", "fiveSpiritStoneRollProgress", "currentScaleElapsedSeconds",
      "ghostBackActive", "immortalSpiritPowerUnlocked",
      "mana", "manaGainResidual", "immortalPower", "immortalPowerGainResidual",
      "explorationProgress", "explorationProgressResidual", "explorationAttemptResidual", "qiRefiningUnlocked", "foundationUnlocked", "goldenCoreUnlocked", "advancedRealmLevel",
      "minorTribulationExplorationLoad",
      ...(nextScatterLevel < 2 ? ["transcendentPurchased", "focusPurchased", "breathingMethodPurchased", "extremeExercisePurchased"] : []),
      ...(nextScatterLevel < 3 ? ["waterPurchased", "ghostBrainPurchased", "naturalStrengthPurchased", "mentalPowerPurchased", "lifePowerPurchased"] : [])
    ]
  });
  register("reincarnation", {
    rebirthLevel: REBIRTH_LEVEL.SYSTEM,
    rebirthType: "reincarnation",
    preserve: [...metaAndStatistics, "activeChallenge", "activeChallengeElapsedSeconds", "discardedElapsedSeconds", "reincarnationManaJRewardLevel"],
    preservePaths: ["meta"]
  });
  register("challenge", {
    rebirthLevel: REBIRTH_LEVEL.CHALLENGE,
    rebirthType: "challenge",
    preserve: [...metaAndStatistics, "permanentRootLevel"],
    preservePaths: ["meta"]
  });
  register("infinity", {
    rebirthLevel: REBIRTH_LEVEL.INFINITE,
    rebirthType: "infinite",
    preserve: metaAndStatistics.filter(key => !["treasureImprints", "challengeCompletions", "bestQiLayer"].includes(key)),
    preservePaths: ["meta.infinity", "meta.martialQualifications"]
  });

  WIS.Core.Reset = Object.freeze({ REBIRTH_LEVEL, register, describe, apply, preservePlayerRecords, preserveChallengeRecords, preservesContent });
}(window.WIS));
