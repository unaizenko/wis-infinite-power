(function defineChallengeMeta(WIS) {
  "use strict";

  const definitions = WIS.Core.Config.challenges;
  const immortalPowerRealmCosts = WIS.Core.Config.immortalPower.realmCosts;
  const scaleThresholds = WIS.Core.Config.scales;
  const {
    BN, ZERO, ONE, add, sub, mul, div, pow, sqrt, log10,
    max: maxBN, clamp, gt, gte, sum: sumBN
  } = WIS.Core.BigNum;
  const stellarThreshold = scaleThresholds[11].power;
  const solarPowerProgressLogSpan = log10(add(ONE, stellarThreshold));

  const cosmicStructureThreshold = scaleThresholds[14].power;
  const blackHoleProgressLogSpan = log10(add(ONE, cosmicStructureThreshold));
  const resourceMagnitude = (value, scale = ONE) =>
    log10(add(ONE, div(maxBN(ZERO, value), scale)));
  // A win can leave the saved count unchanged. Keep presentation events on
  // the winning branch only. Abandonment, timeout and discarded candidates
  // must not publish anything, and saved games never contain this queue.
  const completionNotices = new WeakMap();
  function noteWin(owner, key, repeat = false) {
    const events = completionNotices.get(owner) || [];
    events.push({ key, repeat });
    completionNotices.set(owner, events);
  }
  function takeWins(current) {
    const owner = current.meta.challenges;
    const events = completionNotices.get(owner);
    if (events) completionNotices.delete(owner);
    return events;
  }

  function completionCount(state, key) { if(key==="daluoCultivation")return state.meta.infinity.daluoVictories.length; return Math.max(0, Number(state.meta.challenges.challengeCompletions?.[key]) || 0); }
  function totalCompletionCount(state) {
    return Object.keys(definitions).reduce((total, key) => total + completionCount(state, key), 0);
  }
  function systemRequirementSatisfied(state, challenge) {
    const requiredSystem = challenge?.system;
    return !requiredSystem || WIS.Core.Registries.isCultivationActive(state,requiredSystem);
  }
  function systemActive(state, key) {
    return systemRequirementSatisfied(state, definitions[key]);
  }
  function reward(state, key, property) {
    if (!systemActive(state, key)) return 1;
    const values = definitions[key]?.[property];
    const count = completionCount(state, key);
    return count > 0 && values ? values[count - 1] : 1;
  }
  const inheritedLimitDifficultyByHost = Object.freeze({ solarPower: 0, galaxy: 1, yinVoidYangReal: 2 });
  const inheritedLimitChallengeKeys = Object.freeze(["innateDeficiency", "powerless", "longevity"]);
  function inheritedLimitDifficulty(state, key) {
    if (!inheritedLimitChallengeKeys.includes(key)) return null;
    const difficulty = inheritedLimitDifficultyByHost[state.meta.challenges.activeChallenge];
    return Number.isInteger(difficulty) ? difficulty : null;
  }
  function activeLimit(state, key, { preview = false } = {}) {
    const inheritedDifficulty = preview ? null : inheritedLimitDifficulty(state, key);
    if (!preview && state.meta.challenges.activeChallenge !== key && inheritedDifficulty === null) return 1;
    const challenge = definitions[key];
    const difficultyIndex = Math.min(inheritedDifficulty ?? completionCount(state, key),
      Math.max(0, (challenge.limitExponents?.length ?? 1) - 1));
    const limit = challenge.limitExponents?.[difficultyIndex] ?? 1;
    if (preview || inheritedDifficulty !== null) return limit;
    if (!challenge.timeToLimitSeconds) return limit;
    const progress = Math.max(0, Math.min(1, (state.meta.challenges.activeChallengeElapsedSeconds+(state.meta.challenges.discardedElapsedSeconds||0)) / challenge.timeToLimitSeconds));
    return 1 - (1 - limit) * progress;
  }
  const evilCorpseResourceScales = Object.freeze({
    joules: 1e29,
    power: 2.24e31,
    mana: 1e29,
    immortalPower: immortalPowerRealmCosts.daluo
  });
  function evilCorpseRawLimitExponent(state, resourceKey) {
    const scale = evilCorpseResourceScales[resourceKey];
    if (!gt(scale, ZERO)) return ONE;
    const stock = maxBN(ZERO, state[resourceKey]);
    const loss = sub(ONE, definitions.severEvilCorpse.minimumDynamicExponent);
    return sub(ONE, mul(loss, sqrt(div(stock, add(stock, scale)))));
  }
  function evilCorpseAdjustedLimitExponent(state, resourceKey) {
    return maxBN(
      definitions.severEvilCorpse.minimumDynamicExponent,
      evilCorpseRawLimitExponent(state, resourceKey)
    );
  }
  function evilCorpseLimitExponent(state, resourceKey) {
    return state.activeChallenge === "severEvilCorpse"
      ? evilCorpseAdjustedLimitExponent(state, resourceKey)
      : 1;
  }
  function evilCorpseRewardMultiplier(state) {
    if (!systemActive(state, "severEvilCorpse") || completionCount(state, "severEvilCorpse") < 1) return ONE;
    const terms = [
      [state.joules, 1e29],
      [state.power, 2.24e31],
      [state.mana, 1e29],
      [state.immortalPower, immortalPowerRealmCosts.daluo]
    ];
    return add(ONE, mul("0.25", sumBN(
      terms.map(([value, scale]) => sqrt(resourceMagnitude(value, scale)))
    )));
  }
  function planetSuppressionRewardExponent(state, resource) {
    if (completionCount(state, "planetSuppression") < 1) return 1;
    const amount = resource === "joules" ? state.joules : state.power;
    return WIS.Power.ScaleLogic.planetSuppressionRewardExponent(amount,resource);
  }
  // Global logarithmic resource ratio; keep even layered resources in Decimal.
  function solarPowerLogRatio(amount) {
    return div(log10(add(ONE, maxBN(ZERO, amount))), solarPowerProgressLogSpan);
  }
  function solarPowerLogProgress(amount) {
    return clamp(solarPowerLogRatio(amount), ZERO, ONE);
  }
  function solarPowerLimitExponent(state, resource) {
    if (state.activeChallenge !== "solarPower") return ONE;
    const opposingAmount = resource === "joules" ? state.power : state.joules;
    return sub(ONE, mul("0.28", pow(solarPowerLogProgress(opposingAmount), 2)));
  }
  function solarPowerRewardExponent(state, resource) {
    if (completionCount(state, "solarPower") < 1) return ONE;
    const opposingAmount = resource === "joules" ? state.power : state.joules;
    if (!gt(opposingAmount, stellarThreshold)) {
      return add("1.04", mul("0.08", sqrt(solarPowerLogProgress(opposingAmount))));
    }
    // q=log10(1+X)/log10(1+H). At q=1, both branches give 1.12
    // with slope 0.04 in q; afterwards growth slows towards 1.20.
    // Reciprocal form avoids dividing two huge, nearly equal values.
    return sub("1.20", div("0.16", add(ONE, solarPowerLogRatio(opposingAmount))));
  }
  function blackHoleLogProgress(amount) {
    const safeAmount = maxBN(ZERO, amount);
    if (!gt(safeAmount, ZERO)) return ZERO;
    if (gte(safeAmount, cosmicStructureThreshold)) return ONE;
    return div(log10(add(ONE, safeAmount)), blackHoleProgressLogSpan);
  }
  function blackHoleLimitExponent(state, resource) {
    if (state.activeChallenge !== "blackHole") return ONE;
    return sub(ONE, mul("0.28", pow(blackHoleLogProgress(state[resource]), "1.25")));
  }
  function blackHoleLossOrders(beforeGain, afterGain) {
    if (!gt(beforeGain, ZERO) || !gt(afterGain, ZERO)) return ZERO;
    return maxBN(ZERO, sub(log10(maxBN(ONE, beforeGain)), log10(maxBN(ONE, afterGain))));
  }
  function blackHoleRequirementMultiplierFromLoss(lossOrders) {
    return pow(10, mul("0.08", maxBN(ZERO, lossOrders)));
  }
  function blackHoleRewardRequirement(state, scaleIndex, baseRequirement) {
    if (completionCount(state, "blackHole") < 1 || scaleIndex < 1 || scaleIndex > 14) return BN(baseRequirement);
    return pow(baseRequirement, "0.95");
  }
  function effects(state) {
    const inChallenge = state.activeChallenge || WIS.Meta.Infinity.isChallengeActive(state, "infinityRing") ||
      WIS.Meta.Infinity.isChallengeActive(state, "daluoCultivation");
    const longevityReward = reward(state, "longevity", "rewardMultipliers");
    const fiveReward = state.cultivation.active ? 1 : reward(state, "fiveMisfortunes", "rewardExponents");
    return [
      { id: "stellarChallengePower", name: "恒星成就", group: "成就", target: "power", layer: "regionMultiplier", value: inChallenge && WIS.Meta.Achievements.has(state, "scale11") ? WIS.Core.Config.achievementEffects.stellarChallengePowerMultiplier : 1 },
      { id: "galaxyChallengeJ", name: "星系成就", group: "成就", target: "joules", layer: "regionMultiplier", value: inChallenge && WIS.Meta.Achievements.has(state, "scale12") ? WIS.Core.Config.achievementEffects.galaxyChallengeJMultiplier : 1 },
      { id: "longevityJReward", name: "寿奖励", group: "挑战", target: "joules", layer: "regionMultiplier", celestialFiveDecline: true, value: longevityReward },
      { id: "longevityPowerReward", name: "寿奖励", group: "量级论", target: "power", layer: "regionMultiplier", celestialFiveDecline: true, value: longevityReward },
      { id: "fortuneJLimit", name: "福", group: "挑战", target: "joules", layer: "regionExponent", value: activeLimit(state, "innateDeficiency") },
      { id: "longevityJLimit", name: "寿", group: "挑战", target: "joules", layer: "regionExponent", value: activeLimit(state, "longevity") },
      { id: "fiveJReward", name: "五弊奖励", group: "挑战", target: "joules", layer: "regionExponent", celestialFiveDecline: true, value: fiveReward },
      { id: "powerlessLimit", name: "禄", group: "挑战", target: "power", layer: "regionExponent", value: activeLimit(state, "powerless") },
      { id: "longevityPowerLimit", name: "寿", group: "挑战", target: "power", layer: "regionExponent", value: activeLimit(state, "longevity") },
      { id: "fivePowerReward", name: "五弊奖励", group: "挑战", target: "power", layer: "regionExponent", celestialFiveDecline: true, value: fiveReward },
      { id: "severEvilJLimit", name: "斩恶尸", group: "斩三尸", target: "joules", layer: "regionExponent", dynamic: true, value: (current) => evilCorpseLimitExponent(current, "joules") },
      { id: "severEvilPowerLimit", name: "斩恶尸", group: "斩三尸", target: "power", layer: "regionExponent", dynamic: true, value: (current) => evilCorpseLimitExponent(current, "power") },
      { id: "severEvilManaLimit", name: "斩恶尸", group: "斩三尸", target: "mana", layer: "regionExponent", dynamic: true, value: (current) => evilCorpseLimitExponent(current, "mana") },
      { id: "severEvilImmortalPowerLimit", name: "斩恶尸", group: "斩三尸", target: "immortalPower", layer: "regionExponent", dynamic: true, value: (current) => evilCorpseLimitExponent(current, "immortalPower") },
      { id: "severGoodJLimit", name: "斩善尸", group: "斩三尸", target: "joules", layer: "regionExponent", value: activeLimit(state, "severGoodCorpse") },
      { id: "severGoodPowerLimit", name: "斩善尸", group: "斩三尸", target: "power", layer: "regionExponent", value: activeLimit(state, "severGoodCorpse") },
      { id: "severGoodManaLimit", name: "斩善尸", group: "斩三尸", target: "mana", layer: "regionExponent", value: activeLimit(state, "severGoodCorpse") },
      { id: "severGoodImmortalPowerLimit", name: "斩善尸", group: "斩三尸", target: "immortalPower", layer: "regionExponent", value: activeLimit(state, "severGoodCorpse") },
      { id: "severEvilReward", name: "斩恶尸奖励", group: "斩三尸", target: "immortalPower", layer: "regionMultiplier", celestialFiveDecline: true, dynamic: true, dynamicResources: ["joules", "power"], value: (current) => evilCorpseRewardMultiplier(current) },
      { id: "severGoodReward", name: "斩善尸奖励", group: "斩三尸", target: "immortalPower", layer: "regionExponent", celestialFiveDecline: true, value: reward(state, "severGoodCorpse", "rewardExponents") },
      { id: "fortuneFitnessReward", name: "福奖励", group: "挑战", target: "fitness", layer: "sourceExponent", celestialFiveDecline: true, value: reward(state, "innateDeficiency", "rewardExponents") },
      { id: "powerlessTrainingReward", name: "禄奖励", group: "挑战", target: "training", layer: "sourceExponent", celestialFiveDecline: true, value: reward(state, "powerless", "rewardExponents") },
      { id: "completeRealmUltimateReward", name: "完全境界奖励", group: "挑战", target: "ultimateIntent", layer: "sourceExponent", celestialFiveDecline: true, value: reward(state, "completeRealm", "rewardExponents") },
      { id: "moonlessRockReward", name: "无月奖励", group: "挑战", target: "rock", layer: "sourceExponent", celestialFiveDecline: true, value: reward(state, "moonless", "rewardExponents") }
      ,{ id: "planetSuppressionJReward", name: "星球压制奖励", group: "挑战", target: "joules", layer: "regionExponent", celestialFiveDecline: true, dynamic: true, dynamicResources: ["joules"], value: (current) => planetSuppressionRewardExponent(current, "joules") }
      ,{ id: "planetSuppressionPowerReward", name: "星球压制奖励", group: "挑战", target: "power", layer: "regionExponent", celestialFiveDecline: true, dynamic: true, dynamicResources: ["power"], value: (current) => planetSuppressionRewardExponent(current, "power") }
      ,{ id: "solarPowerJLimit", name: "太阳之力", group: "挑战", target: "joules", layer: "regionExponent", dynamic: true, value: (current) => solarPowerLimitExponent(current, "joules") }
      ,{ id: "solarPowerPowerLimit", name: "太阳之力", group: "挑战", target: "power", layer: "regionExponent", dynamic: true, value: (current) => solarPowerLimitExponent(current, "power") }
      ,{ id: "solarPowerJReward", name: "太阳之力·阴阳相生", group: "挑战", target: "joules", layer: "regionExponent", dynamic: true, dynamicResources: ["power"], disableWhenDynamicResourcesSuppressed: true, value: (current) => solarPowerRewardExponent(current, "joules") }
      ,{ id: "solarPowerPowerReward", name: "太阳之力·阴阳相生", group: "挑战", target: "power", layer: "regionExponent", dynamic: true, dynamicResources: ["joules"], disableWhenDynamicResourcesSuppressed: true, value: (current) => solarPowerRewardExponent(current, "power") }
      ,{ id: "blackHoleJLimit", name: "黑洞", group: "挑战", target: "joules", layer: "regionExponent", dynamic: true, value: (current) => blackHoleLimitExponent(current, "joules") }
      ,{ id: "blackHolePowerLimit", name: "黑洞", group: "挑战", target: "power", layer: "regionExponent", dynamic: true, value: (current) => blackHoleLimitExponent(current, "power") }
    ];
  }
  WIS.Core.Effects.register("challenges", effects, { highestPowerEffects: [], excludedTargets: ["googolPenalty", "fitnessLevelCap", "rockLevelCap"] });

  const runtime = WIS.Core.Runtime;
  const state = runtime.state;
  const CHALLENGE_DEFINITIONS = definitions;
  const freshDefaultState = () => runtime.call("freshState");
  const updateLifetimeStatistics = (...args) => runtime.call("updateLifetimeStatistics", ...args);
  const saveState = (...args) => runtime.call("save", ...args);
  const render = (...args) => runtime.call("render", ...args);
  const showNotice = (...args) => runtime.call("showNotice", ...args);
  const switchPage = (...args) => runtime.call("switchPage", ...args);
  const challengeCompletionCount = (key) => completionCount(state, key);
  function threeCorpsePrerequisiteSatisfied(challengeKey) {
    const order = definitions[challengeKey]?.threeCorpseOrder;
    if (!order) return true;
    if (!state.threeCorpseChallengesUnlocked) return false;
    if (order >= 2 && challengeCompletionCount("severEvilCorpse") < 1) return false;
    if (order >= 3 && challengeCompletionCount("severGoodCorpse") < 1) return false;
    return true;
  }
  function challengeUnlocked(challengeKey) {
    const challenge = definitions[challengeKey];
    if(!challenge)return false;
    const forcedSystem = challenge.system || (challengeKey==="qiRefiningHundredThousandYears" ? "immortal" : null);
    const path=state.meta.infinity.daluoPath;
    if(path && path!=="pending" && forcedSystem && forcedSystem!==path)return false;
    if (state.cultivation.active && !systemRequirementSatisfied(state, challenge)) return false;
    if(challenge.system==='mystic')return state.activeChallenge===challengeKey||WIS.Cultivation.Mystic.challengeAllowed(state,challengeKey);
    if(challenge.system==='adventurer')return state.activeChallenge===challengeKey||!!WIS.Cultivation.Adventurer.get(state)?.gates.includes(challengeKey);
    if(challenge.system==='science')return state.activeChallenge===challengeKey||WIS.Meta.Achievements.has(state,challenge.unlockAchievementKey);
    if (challenge.system === "martial") {
      // Entry upgrades are distinct from one-time purchase requirements.
      if (state.activeChallenge !== challengeKey && challenge.infinityUpgrade &&
          !WIS.Meta.Infinity.has(state, challenge.infinityUpgrade)) return false;
      const prerequisite = challenge.martialPrerequisite;
      return WIS.Core.Registries.isCultivationActive(state,"martial") && (state.activeChallenge === challengeKey || completionCount(state, challengeKey) > 0 ||
        state.meta.martialQualifications?.[prerequisite] === true || (challenge.unlockAchievementKey ? WIS.Meta.Achievements.has(state,challenge.unlockAchievementKey) : (WIS.Cultivation.Martial.get(state).abilities[prerequisite] || 0) > 0));
    }
    if(challengeKey==='daluoCultivation')return WIS.Meta.Achievements.has(state,challenge.unlockAchievementKey);
    if(challenge.resetLevel==='infinity')return WIS.Meta.Infinity.isChallengeActive(state,challengeKey)||(WIS.Meta.Infinity.get(state).unlocked&&WIS.Meta.Infinity.has(state,challenge.infinityUpgrade));
    // Entry upgrades must not strand an already active challenge from an older save.
    if (state.activeChallenge !== challengeKey && challenge.infinityUpgrade &&
        !WIS.Meta.Infinity.has(state, challenge.infinityUpgrade)) return false;
    if (challengeKey === "mortalTransformation" && (state.activeChallenge === challengeKey || completionCount(state, challengeKey) > 0)) return true;
    if (challengeKey === "yinVoidYangReal") return WIS.Meta.Achievements.has(state, "infantTransformationImmortal");
    if (challengeKey === "heavenlyFiveDeclines") return state.activeChallenge === challengeKey || WIS.Cultivation.Xiuzhen.get(state).realm >= 6;
    const challengesAvailable = WIS.Meta.Achievements.has(state, "scale4");
    return Boolean(challenge && challengesAvailable && (
      !challenge.unlockAchievementKey || WIS.Meta.Achievements.has(state, challenge.unlockAchievementKey)
    ) && threeCorpsePrerequisiteSatisfied(challengeKey));
  }
  function isCompletionLimitReached(challenge, completed) {
    return Boolean(challenge && challenge.unlimited !== true && challenge.repeatable !== true &&
      Number.isFinite(challenge.maxCompletions) && challenge.maxCompletions > 0 && completed >= challenge.maxCompletions);
  }
  function challengeVisible(challengeKey) {
    const challenge = definitions[challengeKey];
    if(!challenge)return false;
    // A restored run may predate its current entry requirements. Visibility
    // must keep its exit reachable without granting a new entry or reward.
    if(WIS.Meta.Infinity.isChallengeActive(state,challengeKey)){
      return systemRequirementSatisfied(state,challenge)||challengeUnlocked(challengeKey);
    }
    const conquered = challenge?.rewardKey ? WIS.Meta.Infinity.rewardUnlocked(state,challengeKey) : challenge?.achievementKey
      ? WIS.Meta.Achievements.has(state, challenge.achievementKey)
      : isCompletionLimitReached(challenge, completionCount(state, challengeKey));
    return challengeUnlocked(challengeKey) && (!state.hideCompletedChallenges || !conquered ||
      challenge.system==='adventurer'&&WIS.Cultivation.Adventurer.readerRepeat(state)===challengeKey);
  }
  function challengeStartable(challengeKey) {
    return !WIS.Cultivation.Mystic?.frozen(state) && !WIS.Cultivation.Adventurer?.get(state)?.heartRun && !WIS.Cultivation.ScienceReplay?.isolated(state) && challengeUnlocked(challengeKey) && !state.activeChallenge &&
      (definitions[challengeKey]?.resetLevel!=='infinity'||WIS.Meta.Infinity.challengeEntryAllowed(state,challengeKey));
  }
  function challengeRequiredScaleIndex(challengeKey) {
    const challenge = definitions[challengeKey];
    if (!challenge) return Infinity;
    if (challenge.requiredScaleIndices) {
      return challenge.requiredScaleIndices[Math.min(
        challengeCompletionCount(challengeKey),
        challenge.requiredScaleIndices.length - 1
      )];
    }
    return challenge.requiredScaleIndex ?? Infinity;
  }

  function canRestoreChallenge(key) {
    const def = definitions[key];
    // Historical rulesets cannot write the protected recovery envelope.
    return WIS.Core.Config.saveVersion >= 76 && !!def && def.resetLevel !== "infinity" && !def.manualCompletion && def.system!=='mystic';
  }

  function exitLabel(current, key) {
    if (definitions[key]?.manualCompletion) return "退出并结算";
    return key && current.activeChallenge === key && current.meta.challenges.returnPoint?.key === key
      ? "放弃并恢复" : "退出挑战";
  }

  // Accidental corruption / wrong-attempt check. IndexedDB also authenticates
  // each committed checkpoint through its ordinary SHA-256 chain.
  function returnId(key, text) {
    let hash = 2166136261;
    for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
    return key + ":" + text.length + ":" + (hash >>> 0).toString(16);
  }

  function creditsEntryHeart(current) {
    const M=WIS.Cultivation.Martial;
    return M.active(current)&&WIS.Meta.Achievements.has(current,"martialSoul")&&
      WIS.Core.Amount.compare(M.quantity(current,"heart"),0)>0;
  }
  function captureReturnPoint(current, key) {
    if (current.activeChallenge || current.meta.challenges.returnPoint) throw Error("已有挑战恢复记录");
    // Sparse save rules, with lossless Decimal components. Never copy the
    // current offline work queue into the frozen progress.
    const base = WIS.Core.Save.envelope(current, false, {offlineRecoveryOverride:null});
    const text = WIS.Simulation.WorkerProtocol.encode(base);
    const point={key, id:returnId(key, text), text};
    return creditsEntryHeart(current) ? withWill(point,WIS.Meta.ClosedTreasures.willRecord(current.meta)) : point;
  }

  function withWill(point,record) {
    const text=WIS.Simulation.WorkerProtocol.encode(record);
    return {...point,will:{text,id:returnId(point.id,text),
      pending:!!record.treasureProgressPending?.length,award:String(record.treasureBatch?.context?.award)}};
  }
  function readWill(point) {
    const {will}=point;
    if(typeof will?.text!=="string"||will.id!==returnId(point.id,will.text))throw Error("意志烙印恢复记录与挑战不符");
    return WIS.Simulation.WorkerProtocol.decode(will.text);
  }

  function readReturnPoint(current) {
    return WIS.Core.State.normalizationTask("challenge-return", [current], function* () {
      // A suspended import must resume with the same decoded input.
      const base = yield () => decodeReturnPoint(current);
      const next = yield () => WIS.Core.Save.prepare(base).state;
      const old = next.meta.infinity, live = current.meta.infinity;
      if (next.activeChallenge || old.rebirthCount !== live.rebirthCount ||
          old.ringChallengeActive !== live.ringChallengeActive || old.outerRecords !== live.outerRecords ||
          (old.daluoPath === "pending" ? !live.daluoPath : old.daluoPath !== live.daluoPath))
        throw Error("无限周目或外层挑战已变化，无法恢复");
      return next;
    });
  }

  // Only called on private load/session candidates. A plain read stays pure.
  function prepareReturnPoint(current) {
    return WIS.Core.State.normalizationTask("challenge-prepare-return",[current],function*(){
      const point=current.meta.challenges.returnPoint;
      const before=yield ()=>readReturnPoint(current);
      if(point.will===undefined&&(yield ()=>creditsEntryHeart(before))){
        const record=yield ()=>WIS.Meta.ClosedTreasures.recoverWill(before,current);
        current.meta.challenges.returnPoint=withWill(point,record);
      }
    });
  }

  function decodeReturnPoint(current) {
    const point = current.meta.challenges.returnPoint;
    const key = current.activeChallenge;
    if (!canRestoreChallenge(key) || point?.key !== key || typeof point.text !== "string" ||
        point.id !== returnId(key, point.text)) throw Error("挑战恢复记录与当前挑战不符");
    const base = WIS.Simulation.WorkerProtocol.decode(point.text);
    if (![76,77,80,81,82,83,84,85,86,87,88,89].includes(base?.schemaVersion) || base.version !== base.schemaVersion ||
        !WIS.Core.SaveCompatibility.sparseEncoding(base.encoding) || base.offlineRecovery !== undefined ||
        base.data?.meta?.challenges?.returnPoint !== undefined || base.data?.meta?.challenges?.activeChallenge)
      throw Error("挑战恢复记录格式无效");
    // Old snapshots without a separate will account keep their original
    // will record if heart was refunded. Validate newer accounts through
    // the ordinary save reader, including the paid inventory proof.
    if(point.will!==undefined){
      const {needsPaidReader}=WIS.Core.SaveCompatibility;
      const before=needsPaidReader(base.data);
      WIS.Meta.ClosedTreasures.installWill(base.data.meta,readWill(point));
      const paid=needsPaidReader(base.data);
      // Only the receipt layer changes. Keep the sealed input and any
      // history, science or adventurer wrappers intact for the normal reader.
      if(before!==paid){
        const file=base.schemaVersion===89?'outerBaseVersion':'schemaVersion';
        const outer=base[file]>=87?'scienceTierBaseVersion':file;
        const layer=base[outer]===86?'incomePoolBaseVersion':outer;
        const wrapper=base[layer]===85?'mysticBaseVersion':base[layer]===84?'adventurerBaseVersion':
          base[layer]===83?'scienceBaseVersion':layer;
        const field=base[wrapper]===82?'challengeBaseVersion':wrapper;
        const version=base[field];
        if((paid&&(version===76||version===77))||(!paid&&version===80)){
          base[field]=paid?80:77;
          if(field==='schemaVersion')base.version=base.schemaVersion;
        }
      }
    }
    return base;
  }

  function abandonChallenge(key) {
    if (!window.confirm(`放弃「${definitions[key].name}」？仅恢复入场时重置的内容，其他进度保留。消耗的时间不返还。`)) return false;
    const current = runtime.getState(), next = readReturnPoint(current);
    WIS.Core.Reset.restoreChallenge(next, current, definitions[key]);
    const power = WIS.Power.Scale.snapshotTreasureTransient();
    const cultivation = WIS.Cultivation.Immortal.snapshotTreasureTransient();
    try {
      runtime.setState(next);
      runtime.call("resetTransientAccumulators");
      WIS.Core.Effects.invalidate();
      WIS.Meta.Achievements.recordCurrent();
      if (saveState() === false) throw Error("挑战恢复未能保存");
    } catch (error) {
      runtime.setState(current);
      WIS.Power.Scale.restoreTreasureTransient(power);
      WIS.Cultivation.Immortal.restoreTreasureTransient(cultivation);
      WIS.Core.Effects.invalidate();
      throw error;
    }
    runtime.call("resetCultivationPage");
    render();
    showNotice(`已放弃「${definitions[key].name}」，已恢复入场时重置的内容`);
    return true;
  }

  function resetForChallenge(challengeKey, returnPoint) {
    updateLifetimeStatistics();
    const requiredCultivationSystem = definitions[challengeKey]?.system;
    if (requiredCultivationSystem === "martial") {
      const prerequisite = definitions[challengeKey].martialPrerequisite;
      if (prerequisite) state.meta.martialQualifications = {...state.meta.martialQualifications, [prerequisite]:true};
    }
    const nextState = WIS.Core.Reset.apply("challenge", state, freshDefaultState, { overrides: {
      activeChallenge: challengeKey,
      activeChallengeElapsedSeconds: 0,
      discardedElapsedSeconds: 0,
      reincarnationElapsedSeconds: 0,
      currentScaleElapsedSeconds: 0,
      lastUpdateAt: Date.now()
    } });
    if (definitions[challengeKey]?.resetBigNumbers) nextState.meta.bigNumbers = WIS.Meta.BigNumbers.fresh();
    if (requiredCultivationSystem && !systemRequirementSatisfied(nextState, definitions[challengeKey]))
      nextState.cultivation.active = requiredCultivationSystem;
    if(requiredCultivationSystem==='mystic'){
      nextState.cultivation.active='mystic';
      delete nextState.cultivation.additional;delete nextState.cultivation.paused;
      WIS.Cultivation.Mystic.select(nextState);
    }
    if(requiredCultivationSystem==='adventurer'){
      nextState.cultivation.active='adventurer';
      delete nextState.cultivation.additional;delete nextState.cultivation.paused;
      WIS.Cultivation.Adventurer.select(nextState);
    }
    if(requiredCultivationSystem==='science'){
      nextState.cultivation.active='science';
      delete nextState.cultivation.additional;delete nextState.cultivation.paused;
      WIS.Cultivation.Science.select(nextState);
    }
    if (challengeKey === "qiRefiningHundredThousandYears") {
      nextState.qiRefiningUnlocked = true;
      nextState.currentQiLayer = 1;
    }
    if(nextState.meta.infinity.daluoPath==="pending" && nextState.cultivation.active)nextState.meta.infinity.daluoPath=nextState.cultivation.active;
    // Apply only to the final membership. Some entries force or remove partners.
    WIS.Cultivation.ImmortalLogic.reconcileMahayanaReincarnationEffects(nextState);
    if (returnPoint) nextState.meta.challenges.returnPoint = returnPoint;
    runtime.setState(nextState);
    runtime.call("resetTransientAccumulators");
    runtime.call("resetCultivationPage");
  }

  // Only explicit opt-out skips entry prompts. Abandonment and recovery
  // retain their own confirmation and return-point checks.
  function entryRewards(key) {
    const challenge=definitions[key],reset=WIS.Core.Reset;
    const keepsImmortal=reset.keepsChallengeTeam(state,key) &&
      challenge.system!=="adventurer" && challenge.system!=="science" &&
      WIS.Core.Registries.isCultivationActive(state,"immortal");
    const infinite=challenge.resetLevel==='infinity';
    const active=infinite
      ? !challenge.ringReset && WIS.Meta.Infinity.has(state,'C2') && state.cultivationAutomationTarget==="immortal"
      : challenge.system==="immortal" || keepsImmortal;
    const adv=WIS.Cultivation.Adventurer,tier=adv.get(state)&&adv.inheritance(state);
    let growth="";
    if(tier){
      // Session confirmation matches the full prompt. Growth can accrue while
      // it is open, so describe the rule and let reset price it at entry.
      growth=infinite||key==='advQuest4'?"本次不继承职业者成长值。":
        "按入场时职业者累计成长值的 "+tier.percent+"% 继承，向下取整，最多 "+tier.cap+" 点。";
    }
    const mahayana=reset.mahayanaNotice(state,active);
    const counts=infinite?"":active&&mahayana?"本轮散功次数归零。":"本轮散功、转世次数归零。";
    return counts+mahayana+reset.initialPowerNotice(state)+growth;
  }
  const confirmEntry = (key,message) => state.challengeConfirmationEnabled === false ||
    window.confirm(message + entryRewards(key) + "确定开启吗？");
  function startChallenge(challengeKey, legacyList = false) {
    const challenge = CHALLENGE_DEFINITIONS[challengeKey];
    if (!challenge || !challengeStartable(challengeKey)) return;
    if(challenge.resetLevel==='infinity') {
      const I=WIS.Meta.Infinity,v=I.previewRebirth(state,{challengeKey});if(!v.allowed)return false;
      const retainedClock='入场时如有剩余双倍时间，将予以保留。';
      // TREE and point multipliers can advance during confirmation. Quote the
      // rule here and pay the current amount in the rebirth transaction.
      if(challenge.ringReset?!confirmEntry(challengeKey,`开启无限挑战「${challenge.name}」将保留累计游玩时间、成就、无限点数、无限强化、自动化开关和手动升级记录，清空其他游戏进度（包括宝物和挑战记录）；不获得本次转生点数。${WIS.Core.Reset.challengeSummary(state,"outer",legacyList)}可在挑战期间进行其他挑战及转生。${retainedClock}`):!confirmEntry(challengeKey,`开启无限挑战「${challenge.name}」将进行一次无限转生。入场时达到 TREE(${WIS.Meta.InfinityConfig.minimumTree}) 即按当时进度结算无限点数，未达到则为 0 点。重置行动、强化与体系进度，并按无限转生规则保留宝物和强化。${WIS.Core.Reset.challengeSummary(state,"infinity")}挑战计时从0开始。退出不恢复原进度。${retainedClock}`))return false;
      try {runtime.call('infinityRebirth',{challengeKey,expectedRebirthCount:v.rebirthCount});switchPage('challenges');render();showNotice(`已开启无限挑战：${challenge.name}`);return true;}
      catch(error){console.error(`WIS infinite challenge start failed: ${challengeKey}`,error);showNotice('无限挑战启动失败，进度已保留');return false;}
    }
    const completed = challengeCompletionCount(challengeKey);
    const rewardlessRepeat = challenge.achievementKey
      ? WIS.Meta.Achievements.has(state, challenge.achievementKey)
      : completed >= challenge.maxCompletions;
    const runLabel = challengeKey === 'martialDragonless' ? '（退出时结算心的最高纪录）' : rewardlessRepeat ? "重复挑战（不再获得完成奖励）" : `第${completed + 1}次挑战`;
    const recoverable = canRestoreChallenge(challengeKey);
    const rule = recoverable
      ? (challenge.resetBigNumbers?"大数进度也将重置。":"")+"放弃时仅恢复入场重置的内容，完成后保留当前进度。"
      : challenge.system==='mystic'?"手动退出保留本轮建设，不发通关奖励。":"退出时直接结算纪录，不恢复原进度。";
    const outerRule = recoverable && (state.meta.infinity.ringChallengeActive || state.meta.infinity.daluoPath)
      ? "外层无限挑战结束后将无法恢复本次内层挑战的入场进度。" : "";
    if (!confirmEntry(challengeKey,`开启「${challenge.name}」${runLabel}将重置行动、强化与体系进度。${rule}${outerRule}`)) return false;
    const snapshot = {
      state: WIS.Core.State.cloneForSimulation(state),
      powerTransient: WIS.Power.Scale?.snapshotTreasureTransient?.(),
      cultivationTransient: WIS.Cultivation.Immortal?.snapshotTreasureTransient?.()
    };
    try {
      const returnPoint = recoverable ? captureReturnPoint(runtime.getState(), challengeKey) : null;
      resetForChallenge(challengeKey, returnPoint);
      WIS.Core.Effects.invalidate();
      switchPage("challenges");
      if (saveState() === false) throw Error("挑战启动未能保存");
      render();
      showNotice(`已开启挑战：${challenge.name}`);
      return true;
    } catch (error) {
      console.error(`WIS challenge start failed: ${challengeKey}`, error);
      try {
        runtime.setState(snapshot.state);
        WIS.Power.Scale?.restoreTreasureTransient?.(snapshot.powerTransient);
        WIS.Cultivation.Immortal?.restoreTreasureTransient?.(snapshot.cultivationTransient);
        WIS.Core.Effects.invalidate();
        saveState();
        render();
      } catch (restoreError) {
        console.error(`WIS challenge start rollback failed: ${challengeKey}`, restoreError);
      }
      try {
        showNotice("挑战启动失败");
      } catch (noticeError) {
        console.error("WIS challenge failure notice failed.", noticeError);
      }
      return false;
    }
  }

  function exitChallenge(challengeKey = state.activeChallenge) {
    if (!challengeKey || !WIS.Meta.Infinity.isChallengeActive(state,challengeKey)) return false;
    if (definitions[challengeKey].ringReset) {
      const block=WIS.Cultivation.Adventurer?.heartResetBlock(state)||WIS.Cultivation.Mystic?.resetBlock(state);
      if(block){showNotice(block);return false;}
      const ring=challengeKey==='infinityRing',field=ring?'ringChallengeActive':'daluoPath';
      const name=definitions[challengeKey].name;
      const point = state.meta.challenges.returnPoint;
      if (point && !window.confirm(`退出「${name}」会同时失去当前内层挑战的恢复资格。确定退出吗？`)) return false;
      try {
        commitTransition(begin=>{
          begin();
          delete state.meta.challenges.returnPoint;
          state.meta.infinity[field]=ring?false:null;
          endContract();
          return true;
        });
      }catch(error){
        showNotice(`退出未完成：保存失败，${name}仍在进行中`);return false;
      }
      render();showNotice(`已退出挑战：${name}`);return true;
    }
    if (state.meta.challenges.returnPoint) return abandonChallenge(challengeKey);
    const name=definitions[challengeKey].name;
    commitTransition((begin,win)=>{
      begin();
      if (challengeKey === 'martialDragonless') {
        const martial=WIS.Cultivation.Martial, A=WIS.Core.Amount, heart=martial.quantity(state,'heart');
        const improved=A.compare(heart,martial.dragonlessBestHeart(state))>0;
        if (improved) {
          state.meta.challenges.dragonlessBestHeart=A.fieldParts(heart);
        }
        // A legacy save may have a record but no current win. Require a real
        // positive exit instead of manufacturing a star-spirit layer on import.
        if(improved||(!WIS.Core.Reset.legacyRewardReplay()&&A.compare(heart,0)>0)){
          win(challengeKey,!!state.challengeCompletions[challengeKey]);
          state.challengeCompletions[challengeKey]=1;
        }
      }
      if (challengeKey === "qiRefiningHundredThousandYears") {
        state.bestQiLayer = Math.max(state.bestQiLayer, state.currentQiLayer);
        if (state.currentQiLayer >= CHALLENGE_DEFINITIONS[challengeKey].targetQiLayer) {
          if (!state.challengeCompletions[challengeKey]) win(challengeKey);
          state.challengeCompletions[challengeKey] = 1;
        }
      }
      if(definitions[challengeKey].resetLevel==='infinity')endContract();
      delete state.meta.challenges.returnPoint;
      state.activeChallenge = null;
      state.activeChallengeElapsedSeconds = 0;state.meta.challenges.discardedElapsedSeconds=0;
      WIS.Core.Effects.invalidate();
      return true;
    });
    render();
    showNotice(`已退出挑战：${name}`);
    return true;
  }

  function endContract(){
    WIS.Cultivation.Science.copyContract(state.cultivation.systems.science);
  }
  // Capture only on a winning/expiry edge. A nested win has ONE checkpoint.
  // These hooks are synchronous. The session worker separately owns durable ACKs.
  function commitTransition(run) {
    let before,priorCultivation,candidate;
    const wins=[];
    let failure;
    function begin(){
      if(before)return;
      const owner=runtime.getState(),meta=owner.meta;
      // Ordinary victories can write system history as well as the public
      // completion count. Stage all cultivation writes (including a contract
      // expiry or outer restore) lazily on the actual transition, never per tick.
      candidate=WIS.Core.State.createDraft(owner);
      priorCultivation=owner.cultivation;
      before={challenges:{...meta.challenges,challengeCompletions:{...meta.challenges.challengeCompletions}},
        infinity:{...meta.infinity,daluoVictories:[...(meta.infinity.daluoVictories||[])]},
        achievements:{...meta.achievements},martialQualifications:{...meta.martialQualifications}};
      owner.cultivation=candidate.state.cultivation;
    }
    let changed;
    try {
      changed=run(begin,(key,repeat=false)=>wins.push({key,repeat}),text=>{failure=text;});
      if(before){
        // Resolve simultaneous inner wins first. The old count must not
        // increase the reward of an attempt played under the empty record.
        if(before.infinity.outerRecords!==undefined&&!state.meta.infinity.daluoPath&&!state.meta.infinity.ringChallengeActive)
          WIS.Core.Reset.restoreOuterRecords(runtime.getState(),before.infinity.daluoPath?'daluoCultivation':'infinityRing');
        const owner=runtime.getState();
        owner.cultivation=candidate.finishValue(owner.cultivation);
        WIS.Core.Effects.invalidate();
        if(saveState()===false)throw Error("挑战结算保存失败");
      }
    }catch(error){
      if(before){
        Object.assign(runtime.getState().meta,before);
        runtime.getState().cultivation=priorCultivation;
        WIS.Core.Effects.invalidate();
      }
      throw error;
    }
    for(const {key,repeat} of wins)noteWin(state.meta.challenges,key,repeat);
    if(failure)showNotice(failure);
    return changed;
  }

  function resourceReached(current,id,target) {
    const {Amount,Resources}=WIS.Core;
    return Amount?.enabled() ? Amount.compare(Resources.readExact(id,current),target)>=0 : gte(Resources.get(id,current),target);
  }

  function checkActiveChallengeCompletion(options) {
    if(!state.activeChallenge&&!state.meta.infinity.ringChallengeActive&&!state.meta.infinity.daluoPath)return false;
    return commitTransition((begin,win,fail)=>resolveCompletions(options,begin,win,fail));
  }
  function resolveCompletions({ offlineIncome } = {},begin,win,fail) {
    let ringCompleted=false;
    const infinity=state.meta.infinity, path=infinity.daluoPath;
    if(path && path===state.cultivation.active && !WIS.Cultivation.Adventurer?.inHeart(state) && !WIS.Cultivation.Mystic?.frozen(state) && WIS.Meta.UniverseCoefficients.infiniteBoxActive(state)){
      begin();
      const first=!infinity.daluoVictories.includes(path);
      if(first)infinity.daluoVictories.push(path);
      infinity.daluoPath=null;endContract();
      delete state.meta.challenges.returnPoint;
      WIS.Core.Effects.invalidate();
      win('daluoCultivation',!first);
      ringCompleted=true;
    }
    if (WIS.Meta.Infinity.isChallengeActive(state,'infinityRing') && (WIS.Cultivation.Xiuzhen.get(state).realm >= 7 || WIS.Meta.UniverseCoefficients.martialSingleUniverse(state) || WIS.Cultivation.ScienceUniverse?.stage(state)>=1||WIS.Cultivation.Adventurer?.stage(state)>=1||WIS.Cultivation.Mystic?.stage(state)>=1)) {
      begin();
      state.meta.infinity.ringChallengeActive=false;endContract();
      delete state.meta.challenges.returnPoint;
      win('infinityRing',!!state.challengeCompletions.infinityRing);
      state.challengeCompletions.infinityRing=1;
      WIS.Meta.Achievements.record(state,'eternalWitness');
      WIS.Core.Effects.invalidate();
      ringCompleted=true;
    }
    if (!state.activeChallenge) return ringCompleted;
    const challengeKey = state.activeChallenge;
    const challenge = CHALLENGE_DEFINITIONS[challengeKey];
    if (!challenge || !systemActive(state, challengeKey) || challenge.manualCompletion) return ringCompleted;
    let targetReached = challenge.system==='mystic'?WIS.Cultivation.Mystic.goal(state,challengeKey)
      : challenge.system==='adventurer'?WIS.Cultivation.Adventurer.goal(state,challengeKey)
      : challenge.system==='science'?WIS.Cultivation.Science.goal(state,challengeKey)
      : challenge.system === "martial" ? martialGoalReached(state, challenge)
      : challenge.targetYuanForce ?
      resourceReached(state,"cultivation.immortal.yuanForce",challenge.targetYuanForce) && resourceReached(state,"core.joules",challenge.targetJAndPower) && resourceReached(state,"core.power",challenge.targetJAndPower)
      : challenge.targetG ? WIS.Meta.BigNumbers.rankCompare(WIS.Meta.BigNumbers.get(state).gIndex,challenge.targetG)>=0
      : challenge.targetTree ? WIS.Meta.BigNumbers.rankCompare(WIS.Meta.BigNumbers.get(state).tree.rank,challenge.targetTree)>=0
      : challenge.targetXiuzhenRealm
      ? WIS.Cultivation.Xiuzhen.get(state).realm >= challenge.targetXiuzhenRealm
      : challenge.requiresJAndPower
      ? resourceReached(state,"core.joules", scaleThresholds[challengeRequiredScaleIndex(challengeKey)].powerLiteral) &&
        resourceReached(state,"core.power", scaleThresholds[challengeRequiredScaleIndex(challengeKey)].powerLiteral)
      : Number.isFinite(challenge.targetAdvancedRealmLevel)
        ? state.advancedRealmLevel >= challenge.targetAdvancedRealmLevel
        : challenge.resetLevel==='infinity'
        ? resourceReached(state,"core.power",scaleThresholds[challengeRequiredScaleIndex(challengeKey)].powerLiteral)
        : state.highestScaleIndex >= challengeRequiredScaleIndex(challengeKey);
    let observedElapsed=state.activeChallengeElapsedSeconds+(state.meta.challenges.discardedElapsedSeconds||0);
    if(offlineIncome && challenge.deadlineSeconds) {
      // Frozen income continues for the whole absence, but a deadline only
      // observes resources earned before its cutoff. Never reprice income
      // using the challenge reward or post-deadline treasure effects.
      const start=offlineIncome.frozenStart;
      if(start.activeChallenge!==challengeKey || challengeKey!=="infinityFast")
        throw Error("离线限时挑战尚未定义固定收益判定；进度保留");
      const clock=WIS.Simulation.SettlementClock;
      const used=clock.add(start.activeChallengeElapsedSeconds,start.discardedElapsedSeconds||0);
      const remaining=Math.max(0,clock.subtract(challenge.deadlineSeconds,used));
      const elapsed=Math.min(offlineIncome.seconds,remaining);
      observedElapsed=clock.add(used,elapsed);
      const A=WIS.Core.Amount, target=scaleThresholds[challengeRequiredScaleIndex(challengeKey)].powerLiteral;
      if(A?.enabled()){
        // Reprice just the available time against the opening wallet. The
        // full frozen award may include income produced after the deadline.
        const rate=offlineIncome.sources.quantities.power;
        const part=elapsed===offlineIncome.seconds?offlineIncome.plan?.quantities?.power:null;
        const gain=part??A.sampledCredit(A.scale(rate,elapsed));
        const wallet=A.fieldParts(start.power,'power','powerGainResidualTail');
        if(start.powerReserve)wallet.incomePool={power:start.powerReserve};
        const parts=WIS.Core.Resources.prepareTerms(wallet,'power',A.wordView(gain));
        targetReached=A.compare(A.field(parts,'power','powerGainResidualTail'),target)>=0;
      }else targetReached=gte(add(start.power,mul(offlineIncome.sources.rates.power,elapsed)),target);
    }
    if (challenge.deadlineSeconds && (observedElapsed > challenge.deadlineSeconds + 1e-9 ||
        (!targetReached && observedElapsed >= challenge.deadlineSeconds - 1e-9))) {
      begin();
      if(challenge.resetLevel==='infinity')endContract();
      state.activeChallenge=null;state.activeChallengeElapsedSeconds=0;state.meta.challenges.discardedElapsedSeconds=0;WIS.Core.Effects.invalidate();fail(`挑战失败：${challenge.name}（超时）`);return true;
    }
    if (!targetReached) return ringCompleted;
    begin();
    const previousCompletions = challengeCompletionCount(challengeKey);
    const achievementAlreadyEarned = challenge.rewardKey?WIS.Meta.Infinity.rewardUnlocked(state,challengeKey):challenge.achievementKey && WIS.Meta.Achievements.has(state, challenge.achievementKey);
    state.challengeCompletions[challengeKey] = Math.min(challenge.maxCompletions, previousCompletions + 1);
    if(challenge.system==='mystic')WIS.Cultivation.Mystic.complete(state,challengeKey);
    if(challenge.system==='adventurer')WIS.Cultivation.Adventurer.complete(state,challengeKey);
    if(challenge.system==='science')WIS.Cultivation.Science.record(state,WIS.Cultivation.Science.get(state));
    if (challenge.achievementKey) WIS.Meta.Achievements.record(state, challenge.achievementKey);
    if(challenge.resetLevel==='infinity')endContract();
    if (challenge.rewardKey) WIS.Meta.Infinity.recordChallengeReward(state,challengeKey);
    delete state.meta.challenges.returnPoint;
    state.activeChallenge = null;
    state.activeChallengeElapsedSeconds = 0;state.meta.challenges.discardedElapsedSeconds=0;
    WIS.Core.Effects.invalidate();
    win(challengeKey,previousCompletions >= challenge.maxCompletions || !!achievementAlreadyEarned);
    return true;
  }

  function martialGoalReached(current, definition) {
    const M=WIS.Cultivation.Martial, B=WIS.Core.BigNum;
    if (definition.targetMartialScale !== undefined && current.highestScaleIndex < definition.targetMartialScale) return false;
    if(definition.targetMartialAbility && (M.get(current).abilities[definition.targetMartialAbility]||0)<definition.targetMartialAbilityLevel)return false;
    for (const [field,key] of [["targetMartialQi","qi"],["targetMartialBody","body"],["targetMartialHeart","heart"]])
      if (definition[field] !== undefined && !resourceReached(current,"cultivation.martial."+key,definition[field])) return false;
    if (definition.targetMartialJ !== undefined && !resourceReached(current,"core.joules",definition.targetMartialJ)) return false;
    if (definition.targetMartialPower !== undefined && !resourceReached(current,"core.power",definition.targetMartialPower)) return false;
    if (definition.martialRatioTolerance !== undefined) {
      const d=B.sub(B.log10(B.add(1,B.div(current.joules,10))),B.log10(B.add(1,current.power)));
      if (B.gt(B.BN(d).abs(),definition.martialRatioTolerance)) return false;
    }
    return true;
  }

  WIS.Meta.Challenges = Object.freeze({
    definitions,
    get(key) { return definitions[key] || null; },
    completionCount, totalCompletionCount, systemRequirementSatisfied, systemActive, noteWin, takeWins,
    isActive(state, key) { return state.meta.challenges.activeChallenge === key; },
    getEffects: effects, activeLimit,
    evilCorpseRawLimitExponent, evilCorpseAdjustedLimitExponent,
    evilCorpseLimitExponent, evilCorpseRewardMultiplier, planetSuppressionRewardExponent,
    solarPowerLogProgress, solarPowerLimitExponent, solarPowerRewardExponent,
    blackHoleLogProgress, blackHoleLimitExponent, blackHoleLossOrders,
    blackHoleRequirementMultiplierFromLoss, blackHoleRewardRequirement,
    challengeUnlocked, challengeStartable, challengeRequiredScaleIndex, challengeVisible, isCompletionLimitReached,
    canRestoreChallenge, exitLabel, readReturnPoint, prepareReturnPoint, creditsEntryHeart, withWill, readWill,
    resetForChallenge, startChallenge, exitChallenge, checkActiveChallengeCompletion
  });
}(window.WIS));

