(function defineUIApp(WIS) {
  "use strict";

  function advancedRealmAbilityIndexesForLevel(level, realmCount) {
    const safeRealmCount = Math.max(0, Math.floor(Number(realmCount) || 0));
    const end = Math.min(safeRealmCount - 1, Math.max(2, Math.floor(Number(level) || 0)));
    return Array.from({ length: Math.max(0, end - 2) }, (_, offset) => offset + 2);
  }

  function globalRateText(value,status,format,relativeHint = "") {
    if(status?.phase === "paused")return "（结算暂停）";
    if(status?.clockSuspended)return "（离线结算中）";
    if(status?.rateStopped)return "（自动结算暂停）";
    if(value == null)return "（收益更新中…）";
    return `（${status?.rateStale ? "上次 " : ""}+${format(value)}/秒${relativeHint ? ` · ${relativeHint}` : ""}）`;
  }

  // Presentation-only, bounded to the six displayed resources by the caller.
  // Coordinate keys also detect in-place value changes and state replacement.
  function createRelativeGrowthHintCache(format) {
    const memo = new Map();
    return (key, current, rate, currentText, rateText) => {
      // Ordinary/e displays do no ratio arithmetic or memo construction.
      if (!/^(?:ee|\(e\^)/.test(currentText) || currentText !== rateText) return "";
      if (current?.sign !== 1 || rate?.sign !== 1 || current.layer !== rate.layer
          || !Number.isFinite(current.mag) || !Number.isFinite(rate.mag)
          || !Number.isSafeInteger(current.layer) || current.layer < 1) return "";
      const old = memo.get(key);
      if (old && old.layer === current.layer && old.current === current.mag && old.rate === rate.mag) return old.text;
      // Display-ee values can still be internal layer 1. Higher-layer unequal
      // coordinates cannot safely give a finite ratio by this subtraction.
      const ratio = current.layer === 1 ? 10 ** (rate.mag - current.mag)
        : current.mag === rate.mag ? 1 : NaN;
      let text = "";
      if (Number.isFinite(ratio) && ratio > 0) {
        if (ratio >= 1) text = `×${format(ratio)}/秒`;
        else {
          const percent = format(ratio * 100);
          if (percent !== "0") text = `当前量的${percent}%/秒`;
        }
      }
      memo.set(key, { layer: current.layer, current: current.mag, rate: rate.mag, text });
      return text;
    };
  }

  function setTextIfChanged(element, value) {
    if (!element) return;
    const text = value == null ? "" : String(value);
    if (element.textContent !== text) element.textContent = text;
  }
  function setHiddenIfChanged(element, value) {
    if (element && element.hidden !== Boolean(value)) element.hidden = Boolean(value);
  }
  function setDisabledIfChanged(element, value) {
    if (element && element.disabled !== Boolean(value)) element.disabled = Boolean(value);
  }
  function toggleClassIfChanged(element, name, value) {
    if (element && element.classList.contains(name) !== Boolean(value)) element.classList.toggle(name, Boolean(value));
  }

  function scaleUpgradePreviewText(id, state, format) {
    const preview = WIS.Power.ScaleLogic.upgradePreview(id, state);
    const prefix = preview.purchased ? "当前：" : "解锁后：";
    const details = {
      planetWill: () => `元素化来源 ×${WIS.UI.Format.scientificMultiplier(preview.value)}`,
      starShatter: () => `打岩来源 ×${format(preview.value, 3)}`,
      stellarTreasureSeeking: () => `宝物进度获取 ×${format(preview.value, 3)}`,
      starSpirit: () => `宝物进度获取 ×${format(preview.value, 3)}（共 ${preview.layers} 层，每层 ×${WIS.Core.Config.starEnhancements.starSpirit.perChallengeMultiplier}）`,
      supernaturalFire: () => `战力区域 ×${format(preview.value, 3)}（按排除自身后的集中最终实际收益）`
    };
    return prefix + details[id]();
  }

  function create(context) {
    const runtime = WIS.Core.Runtime;
    const state = runtime.state;
    const session=context.session;
    async function savePreferenceChange(apply, restore) {
      try {
        if (!await apply()) return false;
      } catch (error) {
        showNotice(error.message, 6000);
        return false;
      }
      try {
        if (await saveState() === false) throw Error("保存尚未确认");
        return true;
      } catch (error) {
        if (!session) restore();
        const message = session ? "设置已生效，但存档副本尚未确认：" : "设置保存失败：";
        showNotice(message + (error?.message || error), 6000);
        return false;
      }
    }
    function savePreference(key, value) {
      const previous = state[key];
      return savePreferenceChange(async () => {
        if (session) await session.preference(key, value);
        else state[key] = value;
        return true;
      }, () => { state[key] = previous; });
    }
    const actionFacade=(group,value)=>session?session.facade(group,value):value;
    const {
      BN, ZERO, ONE, add: addBN, sub: subBN, mul: mulBN, div: divBN, pow: powBN, log10: log10BN,
      max: maxBN, abs: absBN, sum: sumBN, gt: gtBN, gte: gteBN, lt: ltBN, eq: eqBN,
      isFiniteBN, isNaNBN, toNumber: bnToNumber
    } = WIS.Core.BigNum;
    const canAffordPower = (cost) => WIS.Core.Resources.canAfford("power", cost);
    const canAffordMana = (cost) => WIS.Core.Resources.canAffordSystem("immortal", "mana", cost);
    const canAffordImmortalPower = (cost) => WIS.Core.Resources.canAffordSystem("immortal", "immortalPower", cost);
    
    const { saveState, simulateOfflineProgress, cancelCatchUp, retryCatchUp, acknowledgeCatchUp, getCatchUpStatus, subscribeCatchUpStatus, notifyNewAchievements, freshDefaultState, formatCompact, format, formatCost, multiplyEffects, multiplierEffectValue, multiplyEffectGroups, calculateSourceGain, calculateRegionGain, formatMultiplierGroups, formatElapsedTime, formatGameCalendar, resourceSoftcapExponent, planetSuppressionSoftcapExponent, formatSoftcapExponent: formatSoftcapExponentWith, activeSoftcapStages, removedSoftcapStages, achievementDefinitions, achievementsUnlocked, upgradesUnlocked, cultivationUnlocked, treasuresUnlocked, challengesUnlocked, statisticsUnlocked, hasAchievement, startChallenge, exitChallenge, setLastTickAt, beginImportTransaction, commitImportTransaction, rollbackImportTransaction, captureForegroundTime } = context;
  const CONFIG = WIS.Core.Config;
  const BUILD = WIS.Core.Build;
  let appDistribution = null;
  const formatSmallMultiplier = WIS.UI.Format.smallMultiplier;
  const formatSoftcapExponent = value => formatSoftcapExponentWith(value, formatSmallMultiplier);
  const googolPenaltySuffix = (resource, amount) => {
    const details = WIS.Core.Penalties.googolPenaltyDetails(resource, amount, state);
    if (!details.active) return "";
    const highScaleText = `；高阶强度 ×${format(details.highScaleStrength, 5)}`;
    if (eqBN(details.strength, CONFIG.googolPenalty.defaultStrength)) {
      return `；古戈尔惩罚 ×${formatSmallMultiplier(details.multiplier)}${highScaleText}`;
    }
    const strengthSources = [
      state.largeScaleAdaptationPurchased ? "大尺度适应 ×0.95" : "",
      state.scaleUnificationPurchased ? "尺度统一 ×0.85" : ""
    ].filter(Boolean);
    return `；古戈尔惩罚：基础强度100%，修正后强度${(bnToNumber(details.strength, 0) * 100).toFixed(2)}%${strengthSources.length ? `（${strengthSources.join("；")}）` : ""}${highScaleText}，最终 ×${formatSmallMultiplier(details.multiplier)}`;
  };
  const POWER_COSTS = CONFIG.costs.power;
  const IMMORTAL_COSTS = CONFIG.costs.immortal;
  const GAME_VERSION = CONFIG.gameVersion;
  const GYM_COST = POWER_COSTS.gym, EXERCISE_COST = POWER_COSTS.exercise, TRANSCENDENT_COST = POWER_COSTS.transcendent;
  const FOCUS_COST = POWER_COSTS.focus, BREATHING_METHOD_COST = POWER_COSTS.breathingMethod, EXTREME_EXERCISE_COST = POWER_COSTS.extremeExercise;
  const WATER_COST = POWER_COSTS.water, GHOST_BRAIN_COST = POWER_COSTS.ghostBrain, NATURAL_STRENGTH_COST = POWER_COSTS.naturalStrength;
  const MENTAL_POWER_COST = POWER_COSTS.mentalPower, LIFE_POWER_COST = POWER_COSTS.lifePower, MY_STYLE_COST = POWER_COSTS.myStyle;
  const INTUITION_COST = POWER_COSTS.intuition, GHOST_BACK_COST = POWER_COSTS.ghostBack;
  const SONIC_MOVEMENT_COST = POWER_COSTS.sonicMovement, CARBON_LIMIT_COST = POWER_COSTS.carbonLimit;
  const KILLING_INTENT_COST = POWER_COSTS.killingIntent, ROCK_STRIKE_COST = POWER_COSTS.rockStrike, HIGH_SPEED_METABOLISM_COST = POWER_COSTS.highSpeedMetabolism;
  const ENDURANCE_ENHANCEMENT_COST = POWER_COSTS.enduranceEnhancement, BULLET_TIME_COST = POWER_COSTS.bulletTime, DYNAMIC_FOCUS_COST = POWER_COSTS.dynamicFocus;
  const SUPER_PERCEPTION_COST = POWER_COSTS.superPerception, INVULNERABLE_COST = POWER_COSTS.invulnerable, REGENERATION_COST = POWER_COSTS.regeneration;
  const SUPERPOWER_COST = POWER_COSTS.superpower, SUPER_SPEED_THINKING_COST = POWER_COSTS.superSpeedThinking, MOUNTAIN_COLLAPSE_COST = POWER_COSTS.mountainCollapse;
  const MIND_DIVISION_COSTS = POWER_COSTS.mindDivision, HYPER_REGENERATION_COST = POWER_COSTS.hyperRegeneration, MENTAL_DOMAIN_COST = POWER_COSTS.mentalDomain;
  const EARTH_SPLIT_COST = POWER_COSTS.earthSplit, GODSPEED_COST = POWER_COSTS.godspeed, SUPERPOWER_EVOLUTION_COST = POWER_COSTS.superpowerEvolution;
  const SUBTLE_COST = POWER_COSTS.subtle, SKY_SPLIT_COST = POWER_COSTS.skySplit, ROCK_BASE_COST = POWER_COSTS.rockBase;
  const BIOLOGICAL_QUANTIFICATION_COST = POWER_COSTS.biologicalQuantification, GHOST_MAN_TRANSFORMATION_COST = POWER_COSTS.ghostManTransformation;
  const DESTROY_COUNTRY_COST = POWER_COSTS.destroyCountry, HUMAN_GHOST_TRANSFORMATION_COST = POWER_COSTS.humanGhostTransformation;
  const KILLING_INTENT_SUBSTANCE_COST = POWER_COSTS.killingIntentSubstance, ENERGY_CYCLE_COST = POWER_COSTS.energyCycle;
  const MOUNTAIN_SHATTER_COST = POWER_COSTS.mountainShatter, BIOENERGY_COST = POWER_COSTS.bioenergy;
  const ELEMENTALIZATION_COST = POWER_COSTS.elementalization, KILLING_INTENT_PERCEPTION_COST = POWER_COSTS.killingIntentPerception;
  const KILLING_INTENT_WAVE_COST = POWER_COSTS.killingIntentWave, ULTIMATE_INTENT_COST = POWER_COSTS.ultimateIntent;
  const BRAIN_DOMAIN_DEVELOPMENT_COST = POWER_COSTS.brainDomainDevelopment, CONTINENT_SPLIT_COST = POWER_COSTS.continentSplit;
  const CONTINENT_COLLAPSE_COST = POWER_COSTS.continentCollapse;
  const WAVE_EYE_COST = POWER_COSTS.waveEye, ELEMENTAL_AWAKENING_COST = POWER_COSTS.elementalAwakening;
  const MOONFALL_COST = POWER_COSTS.moonfall, FLOW_STATE_COST = POWER_COSTS.flowState;
  const SELFHOOD_COST = POWER_COSTS.selfhood, FREEDOM_COST = POWER_COSTS.freedom;
  const CHICXULUB_METEORITE_COST = POWER_COSTS.chicxulubMeteorite;
  const PLANET_WILL_COST = POWER_COSTS.planetWill, STAR_SPIRIT_COST = POWER_COSTS.starSpirit;
  const STAR_SHATTER_COST = POWER_COSTS.starShatter, SPACE_QUAKE_COST = POWER_COSTS.spaceQuake;
  const SELFLESS_COST = POWER_COSTS.selfless, SUPERNATURAL_FIRE_COST = POWER_COSTS.supernaturalFire;
  const FIVE_SPIRIT_STONE_COST = POWER_COSTS.fiveSpiritStone, SELF_SUPPRESSION_COST = POWER_COSTS.selfSuppression;
  const STELLAR_FURNACE_COST = POWER_COSTS.stellarFurnace, STELLAR_TREASURE_SEEKING_COST = POWER_COSTS.stellarTreasureSeeking;
  const GRAVITATIONAL_COLLAPSE_COST = POWER_COSTS.gravitationalCollapse, GALACTIC_RETURN_COST = POWER_COSTS.galacticReturn;
  const STELLAR_SEA_GIFT_COST = POWER_COSTS.stellarSeaGift, STELLAR_RESONANCE_COST = POWER_COSTS.stellarResonance;
  const GREAT_ATTRACTOR_COST = POWER_COSTS.greatAttractor, LARGE_SCALE_ADAPTATION_COST = POWER_COSTS.largeScaleAdaptation;
  const SUPERCLUSTER_COLLAPSE_COST = POWER_COSTS.superclusterCollapse, COSMIC_WEB_COST = POWER_COSTS.cosmicWeb;
  const SCALE_UNIFICATION_COST = POWER_COSTS.scaleUnification, SPACETIME_FRAMEWORK_COST = POWER_COSTS.spacetimeFramework;
  const ROCK_BASE_LEVEL_CAP = CONFIG.rockBaseLevelCap;
  const QI_REFINING_COST = IMMORTAL_COSTS.qiRefining, FOUNDATION_BASE_COST = IMMORTAL_COSTS.foundation, GOLDEN_CORE_BASE_COST = IMMORTAL_COSTS.goldenCore;
  const ADVANCED_REALMS = CONFIG.realms;
  const IMMORTAL_LIFE_COST = IMMORTAL_COSTS.immortalLife, CIRCULATION_COST = IMMORTAL_COSTS.circulation, MINOR_TECHNIQUE_COST = IMMORTAL_COSTS.minorTechnique;
  const FLYING_ESCAPE_COST = IMMORTAL_COSTS.flyingEscape, MATERIAL_CONTROL_COST = IMMORTAL_COSTS.materialControl, DIVINE_SENSE_COST = IMMORTAL_COSTS.divineSense;
  const GREAT_CULTIVATOR_COST = IMMORTAL_COSTS.greatCultivator, SPIRIT_WORLD_ASCENSION_COST = IMMORTAL_COSTS.spiritWorldAscension, AURA_CONTROL_COST = IMMORTAL_COSTS.auraControl;
  const EQUAL_HEAVEN_LONGEVITY_COST = IMMORTAL_COSTS.equalHeavenLongevity, FIVE_ELEMENTS_COST = IMMORTAL_COSTS.fiveElements, HEAVENLY_TREASURE_COSTS = IMMORTAL_COSTS.heavenlyTreasure;
  const BRAHMA_DEMON_ART_COST = IMMORTAL_COSTS.brahmaDemonArt;
  const VOID_REFINING_TO_QI_COST = IMMORTAL_COSTS.voidRefiningToQi, SPIRIT_REFINING_ART_COST = IMMORTAL_COSTS.spiritRefiningArt;
  const SECOND_NASCENT_SOUL_COST = IMMORTAL_COSTS.secondNascentSoul, ABUNDANT_AURA_COST = IMMORTAL_COSTS.abundantAura;
  const SILVER_TADPOLE_SCRIPT_COST = IMMORTAL_COSTS.silverTadpoleScript, IMMORTAL_REALM_DIVINE_ABILITY_COST = IMMORTAL_COSTS.immortalRealmDivineAbility;
  const PERFECTED_TECHNIQUE_COST = IMMORTAL_COSTS.perfectedTechnique, HEAVEN_EARTH_AURA_COST = IMMORTAL_COSTS.heavenEarthAura;
  const DIVINE_ABILITY_MASTERY_COST = IMMORTAL_COSTS.divineAbilityMastery, DUAL_INFANT_UNITY_COST = IMMORTAL_COSTS.dualInfantUnity;
  const AURA_INTO_BODY_COST = IMMORTAL_COSTS.auraIntoBody;
  const EXTERNAL_INCARNATION_COST = IMMORTAL_COSTS.externalIncarnation, DEMON_REALM_JOURNEY_COST = IMMORTAL_COSTS.demonRealmJourney;
  const RETURN_TO_ORIGIN_COST = IMMORTAL_COSTS.returnToOrigin;
  const NATAL_MAGIC_TREASURE_COST = IMMORTAL_COSTS.natalMagicTreasure;
  const PERFECTED_TECHNIQUE_COMPLETION_COST = IMMORTAL_COSTS.perfectedTechniqueCompletion;
  const ROAM_SPIRIT_WORLD_COST = IMMORTAL_COSTS.roamSpiritWorld, DESCEND_REALM_COST = IMMORTAL_COSTS.descendRealm;
  const MYSTIC_HEAVENLY_TREASURE_COSTS = IMMORTAL_COSTS.mysticHeavenlyTreasure;
  const NASCENT_SOUL_COMPLETION_COST = IMMORTAL_COSTS.nascentSoulCompletion;
  const SPIRIT_TRAVEL_VOID_COST = IMMORTAL_COSTS.spiritTravelVoid, GOLDEN_SEAL_SCRIPT_COST = IMMORTAL_COSTS.goldenSealScript;
  const IMMORTAL_POWER_CONFIG = CONFIG.immortalPower;
  const ADVANCED_IMMORTAL_ABILITY_COSTS = IMMORTAL_POWER_CONFIG.abilityCosts;
  const UNDYING_PRIMORDIAL_SPIRIT_COST = IMMORTAL_POWER_CONFIG.abilityCosts.undyingPrimordialSpirit;
  const XUAN_IMMORTAL_BODY_COST = IMMORTAL_POWER_CONFIG.abilityCosts.xuanImmortalBody;
  const LAW_COST = IMMORTAL_POWER_CONFIG.abilityCosts.law;
  const MINOR_TRIBULATION_BASE_TRIGGER_LOAD = CONFIG.minorTribulationBaseTriggerLoad;
  const LONGEVITY_800_COSTS = IMMORTAL_COSTS.longevity800, MANA_LIQUEFACTION_COST = IMMORTAL_COSTS.manaLiquefaction;
  const QI_SPELL_COSTS = IMMORTAL_COSTS.qiSpell, FOUNDATION_SPELL_COSTS = IMMORTAL_COSTS.foundationSpell, LONGEVITY_COSTS = IMMORTAL_COSTS.longevity;
  const GOLDEN_CORE_LONGEVITY_COSTS = IMMORTAL_COSTS.goldenCoreLongevity, MANA_SOLIDIFICATION_COST = IMMORTAL_COSTS.manaSolidification;
  const TECHNIQUE_COST = IMMORTAL_COSTS.technique, MAGIC_TREASURE_COST = IMMORTAL_COSTS.magicTreasure;
  const EXPLORATION_BASE_MANA = CONFIG.exploration.baseMana, EXPLORATION_MINIMUM_POWER_COST = CONFIG.exploration.minimumPowerCost;
  const EXPLORATION_STANDARD_POWER_COST = CONFIG.exploration.standardPowerCost, EXPLORATION_COST_EXPONENT_SCALE = CONFIG.exploration.costExponentScale;
  const AUTOMATIC_EXPLORATION_EFFICIENCY = CONFIG.exploration.automaticEfficiency;
  const EXPLORATION_MANA_CURVE_CONFIG = CONFIG.exploration.manaCurve;
  const MAGIC_TREASURE_MANA_CURVE_CONFIG = CONFIG.magicTreasure.manaCurve;
  const FOCUS_SOURCE_CURVE_CONFIG = CONFIG.focus.sourceCurve;
  const TRAINING_J_DECAY_SCALE = CONFIG.training.decayScale, TRAINING_J_DECAY_LOG_DIVISOR = CONFIG.training.decayLogDivisor, TRAINING_J_DECAY_POWER = CONFIG.training.decayPower;
  const SCATTER_RETAINED_UPGRADE_TIERS = CONFIG.scatterRetainedUpgradeTiers;
  const REINCARNATION_ROOTS = CONFIG.reincarnationRoots;
  const CHALLENGE_DEFINITIONS = CONFIG.challenges;
  const SCALE_THRESHOLDS = CONFIG.scales;
  const rawById = WIS.UI.byId;
  const skippedRenderElement = {
    classList: Object.freeze({ add() {}, remove() {}, contains() { return false; }, toggle() { return false; } }),
    dataset: {}, style: {},
    addEventListener() {}, setAttribute() {}, removeAttribute() {},
    querySelector() { return skippedRenderElement; },
    querySelectorAll() { return []; }
  };
  let renderCurrentPageOnly = false;
  const byId = (id) => {
    const element = rawById(id);
    if (!element) return renderCurrentPageOnly ? skippedRenderElement : null;
    if (!renderCurrentPageOnly) return element;
    const ownerPage = element.closest?.(".page");
    return ownerPage && ownerPage.id !== `${activePage}-page`
      ? skippedRenderElement
      : element;
  };
  const Scale = actionFacade('scale',WIS.Power.ScaleLogic);
  const {
    gymPotentialMultiplier, gymMultiplier, sonicMovementMultiplier, godspeedExponent,
    godspeedPotentialExponent, breathingMethodGymMultiplier, scaleIndexForPower, updateScaleProgress,
    rollFitnessMembershipCardAttempts, exercisePotentialMultiplier, exerciseMultiplier,
    transcendentPotentialMultiplier, transcendentMultiplier, extremeExerciseEffectMultiplier,
    naturalStrengthPotentialMultiplier, powerMultiplierGroups, powerMultiplier, challengeCompletionCount,
    challengeRewardExponent, challengeRewardMultiplier, longevityChallengeRewardMultiplier,
    fiveMisfortunesRewardExponent, activeChallengeLimitExponent, jGainExponent, powerGainExponent,
    currentPowerMilestone, reachedPowerMilestone, superpowerExponent, fitnessSourceExponent,
    trainingSourceExponent, applyGainExponent, additiveLevelMultiplier, jMultiplierGroups, jMultiplier,
    automaticJPerSecond, jSourceGains, finalJPerSecondFromSources, preSoftcapJGainFromSources,
    resourceSoftcapIntegrationEvaluationAmount, getResourceSoftcapBreakdown,
    continentPowerMagnitude, elementalizationJSource, longevityFitnessMultiplier,
    lifePowerFitnessMultiplier, myStylePotentialFitnessMultiplier,
    myStyleFitnessMultiplier, carbonLimitPotentialFitnessBonus, carbonLimitFitnessBonus,
    regenerationFitnessMultiplier, enduranceEnhancementFitnessMultiplier, fitnessMembershipCardCount,
    fitnessMembershipCardFitnessBonus, fitnessMembershipCardChance, fitnessJBonus, effectiveFitnessLevel,
    waterPotentialJMultiplier, runningCost, fitnessLevelCap, rockLevelCap,
    baseConversionGain, trainingPowerDecayMultiplier, trainingPowerSource, highSpeedMetabolismMultiplier,
    conversionGain, ghostBrainPotentialPowerBonus, ghostBrainPowerBonus, mentalDomainMultiplier,
    skySplitPotentialMultiplier, skySplitMultiplier, ghostBrainPowerSource, brainDomainDevelopmentExponent,
    ghostBrainActualPowerPerSecond, joulesForNextBasePower,
    focusPowerPerSecond, subtleFocusExponent, rawFocusPowerPerSecond, dynamicFocusMultiplier,
    focusSoftcapExponent, actualFocusPowerPerSecond, focusPowerGainStages, killingIntentJBonus,
    rawKillingIntentPotentialJBonus, killingIntentExtractionRatio, killingIntentWaveExponent, superSpeedThinkingMultiplier, killingIntentPotentialJBonus,
    focusPercent, intuitionPotentialFocusMultiplier, intuitionFocusMultiplier, rockCost,
    rockPowerPerSecond, effectiveRockLevel, rockStrikeMultiplier, mountainCollapseExponent,
    automaticPowerPerSecond, flowUltimateIntentMultiplier, challengeAdjustedPowerSource, ultimateIntentPowerSource,
    finalPowerGainFromSources, preSoftcapPowerGainFromSources, mindDivisionCost,
    superLollipopCount, superLollipopChance, superLollipopTrainingMultiplier,
    skyCrystalCount, skyCrystalChance, skyCrystalRockMultiplier,
    cosmicFiberCount, cosmicFiberDecayedChance, cosmicFiberChance,
    cosmicWillCount, cosmicWillDecayedChance, cosmicWillChance, galaxyEffectiveExponent,
    scaleRequirementDetails, blackHoleGainLossDetails,
    completedChallengeLayers, treasureChanceMultiplier,
    planetWillElementalizationMultiplier, starShatterRockMultiplier,
    supernaturalFirePowerMultiplier, resourceSoftcapBaseExponent,
    selfSuppressionJExponentFromBase, selfSuppressionJExponent,
    fiveSpiritStoneCount, fiveSpiritStoneChance, fiveSpiritStoneJSource, fiveSpiritStonePowerSource,
    manualScaleUpgradeHistory, hasManuallyUpgradedScale, autoUpgradeEnhancements, achievementJBonus,
    train, buyRunning, buyGym, buyExercise, buyTranscendent, buyFocus, buyBreathingMethod,
    buyExtremeExercise, buyRock, buyWater, buyGhostBrain, buyNaturalStrength, buyMentalPower,
    buyLifePower, buyMyStyle, buyIntuition, buyGhostBack, buySonicMovement, buyCarbonLimit, buyKillingIntent,
    buyRockStrike, buyHighSpeedMetabolism, buyEnduranceEnhancement, buyBulletTime, buyDynamicFocus,
    buySuperPerception, buyInvulnerable, buyRegeneration, buySuperpower, buySuperSpeedThinking,
    buyMountainCollapse, buyMindDivision, toggleGhostBack
  } = Scale;
  const {
    sonicMovementMultiplierForExponent, sonicMovementPotentialMultiplier,
    brainDomainDevelopmentPotentialExponent, killingIntentWavePotentialExponent,
    continentCollapsePotentialExponent
  } = Scale;
  const Immortal = actionFacade('immortal',WIS.Cultivation.ImmortalLogic);
  const {
    celestialDeclineActive, celestialDeclineExponent, immortalApertureCost, immortalApertureCap,
    immortalPowerUnlocked, nextImmortalPowerRealmCost, immortalPowerProgressRatio, immortalPowerManaSuppressionExponent,
    immortalPowerBasePerSecond, immortalPowerMultiplierGroups, immortalPowerMultiplier,
    immortalPowerBeforeGoogolPenaltyPerSecond, immortalPowerPerSecond,
    immortalApertureLevelMultiplier, immortalApertureMilestoneMultiplier,
    immortalApertureMultiplier, lawImmortalPowerExponent, lawImmortalPowerActualExponent, lawImmortalPowerMultiplier,
    spiritCaptureReturnMultiplier, spiritDomainJSource, soulQualitativeChangeMultiplier,
    immortalPowerRegionExponent, selfCorpseImmortalPowerLimitExponent,
    daoAncestorActive, daoAncestorRequirement, daoImmortalPowerRatio, daoTimeLawExponent, applyDaoTimeLaw,
    daoPowerSource, daoAssimilationQ, daoDomainExponent,
    qiRefiningChallengeActive, circulationEffective, qiLayerRequirement, qiLayerManaMultiplier,
    qiLayerManaSourceMultiplier, qiGlobalSoftcapQ, qiManaSoftcapQ, qiChallengeReward,
    trinityImmortalPowerMultiplier, unityWithDaoExponent, lawCrystalFilamentDetails,
    celestialFiveDeclineBaseExponent, celestialFiveDeclineExponent,
    fiveElementsTreasureCount, fiveElementsTreasureRawMultiplier,
    fiveElementsTreasureInternalExponent, fiveElementsTreasureMultiplierBeforeDecline,
    fiveElementsTreasureChance, applyCelestialFiveDeclineToMultiplier,
    immortalCrystalCount, immortalCrystalChance, immortalCrystalIncrement, immortalCrystalMultiplier,
    automaticManaBeforeSuppressionPerSecond, automaticManaBeforeGoogolPenaltyPerSecond,
    advancedRealmResource, nextRealmResource,
    immortalCultivationActive, cultivationRealmLevel, cultivationRealmName, qiSpellPowerMultiplier, foundationSpellPowerMultiplier, greatCultivatorJMultiplier, immortalFitnessBaseMultiplier, equalHeavenLongevityFitnessMultiplier, baLingChiCount, baLingChiFitnessMultiplier, manaLiquefactionManaJMultiplier, manaJBonus, spiritRefiningArtExponent, reincarnationManaJExponent, manaJRawBonus, magicTreasurePotentialPowerBonus, magicTreasureManaExponent, magicTreasureManaCurve, materialControlMultiplier, magicTreasurePowerBonus, magicTreasurePowerSource, brahmaDemonArtPowerSource, trueSpiritTransformationMultiplier, rollTianNiPearlAttempts, minorTribulationPowerExponent, minorTribulationExplorationBaseExponent, minorTribulationExplorationMinimumExponent, minorTribulationExplorationDecayCoefficient, minorTribulationExplorationManaExponent, baLingChiChance, immortalTreasureChanceMultiplier, activeRootRequirementMultiplier, realmRequirementMultiplier, activeRootName, permanentRootDefinition, effectiveScatterRebuildLevel, nextRealmRequirementStackCount, foundationCost, goldenCoreCost, goldenCoreBaseCost, advancedRealmCost, advancedRealmBaseCost, nextRealmCost, breathingRealmConfig, breathingManaDecayMultiplier, baseBreathingManaGain, breathingJCurveExponent, breathingManaGain, breathingManaSource, voidRefiningToQiExponent, auraControlPotentialMultiplier, auraControlMultiplier, immortalRealmDivineAbilityPotentialMultiplier, immortalRealmDivineAbilityMultiplier, manaMultiplierGroups, manaGainMultiplier, bottleneckManaMultiplier, cultivationBottleneckManaMultiplier, scatterRebuildManaMultiplier, naturalTreasureManaMultiplier, naturalTreasureUpgradeChance, naturalTreasureLevelCap, xuTianDingCount, xuTianDingMultiplier, xuTianDingChance, wanYaoFanCount, wanYaoFanMultiplier, wanYaoFanChance, phantomHeavenMirrorCount, phantomHeavenMirrorChance, phantomHeavenMirrorLoadMultiplier, mysticHeavenSacredTreeCount, mysticHeavenSacredTreeChance, mysticHeavenSpiritSlayingSwordCount, mysticHeavenSpiritSlayingSwordChance, mysticHeavenSpiritSlayingSwordExponent, tianNiPearlCount, tianNiPearlManaMultiplier, tianNiPearlChance, mysteriousGreenBottleCount, mysteriousGreenBottleMultiplier, mysteriousGreenBottleChance, fuBaoCount, fuBaoChance, fuBaoManaRatio, fuBaoExplorationManaBonus, formatProbability, joulesForNextBaseMana, automaticManaPerSecond, automaticExplorationAmountPerSecond, automaticExplorationManaPerSecond, circulationManaSource, circulationManaPerSecond, circulationPercent, explorationManaGain, explorationPotentialManaGain, silverTadpoleScriptExplorationExponent, minorTribulationTriggerLoad, spiritWorldAscensionExplorationMultiplier, finalManaGainFromSources, flyingEscapeMultiplier, explorationPowerCost, rawExplorationAmountForCost, explorationAmountForCost, explorationManaAmount, divineSenseMultiplier, explorationBaseMana, rollMysteriousGreenBottleAttempts, rollFuBaoAttempts, rollNaturalTreasureAttempts, rollXuTianDingAttempts, rollWanYaoFanAttempts, rollBaLingChiAttempts, rollSeizeFoundationAttempts, processExplorationJudgements, addExplorationProgress, tryTianNiPearl, longevityCost, qiSpellCost, foundationSpellCost, goldenCoreLongevityCost, longevity800Cost, heavenlyTreasureCost, trueSpiritTransformationCost, mysticHeavenlyTreasureCost, manualImmortalAbilityHistory, hasManuallyUpgradedImmortalAbility, recordManualProgress, recordManualRealmBreakthrough, autoUpgradeImmortalAbilities, autoBreakthroughImmortalRealms, chooseCultivation, grantMahayanaReincarnationEffects, unlockQiRefining, breathe, minorTribulationPreviewForExploration, registerSuccessfulExploration, unlockFoundation, unlockGoldenCore, unlockAdvancedRealm, unlockImmortalLife, buyQiSpell, unlockCirculation, unlockManaLiquefaction, unlockTechnique, buyFoundationSpell, buyLongevity, buyGoldenCoreLongevity, unlockManaSolidification, unlockMagicTreasure, unlockMinorTechnique, unlockFlyingEscape, unlockMaterialControl, unlockDivineSense, unlockGreatCultivator, unlockSecondNascentSoul, buyLongevity800, unlockManaAbility, unlockVoidRefinementAbility, buyHeavenlyTreasure, buyTrueSpiritTransformation, buyMysticHeavenlyTreasure, unlockMahayanaAbility, grantThreeDeficienciesResetReward, explore, scatterAndRebuild, reincarnate
  } = Immortal;
  const {
    lawImmortalPowerPotentialMultiplier,
    descendRealmPotentialTreasureMultiplier
  } = Immortal;
  const {
    naturalTreasureRawManaMultiplier, naturalTreasureManaDiminishingExponent,
    tianNiPearlRawManaMultiplier, tianNiPearlManaDiminishingExponent
  } = Immortal;

    const PAGE_NAMES = ["actions", "upgrades", "cultivation", "treasures", "challenges", "achievements", "statistics"];
    let activePage = "actions";
    const portraitResources=window.matchMedia?.("(max-width: 600px) and (orientation: portrait)");
    let phoneExpanded=false, desktopExpanded=true, focusedRows=[];
    let explorationHoldActive = false;
    let cancelExplorationHold = () => {};
    let activeCultivationPage = "realms";
    let viewedCultivation = null;
    let globalDirty = true;
    const dirtyPages = new Set(PAGE_NAMES);
    const structuralPages = new Set(PAGE_NAMES);
    let structureKey = "", structureRevision = 0, renderingStructure = false;
    const heavyPreviewCache = new WeakMap();
    const sourcePreviewWorks = new Map();
    let sourcePreviewAttempts = new WeakMap();
    const HEAVY_PREVIEW_REFRESH_MS = 1000;
    const dirtyCostGroupPages = new Set(["upgrades", "cultivation"]);
    let achievementsDirty = true;
    const achievementPresentation = WIS.Meta.Achievements.createPresentation(markAchievementsDirty);
    let achievementCardsCreated = false;
    let noticeTimer;
    const achievementNoticeQueue = [];
    let achievementNoticeActive = false;
    let scaleNoticeTimer;
    const debugSpeedOptions = Object.freeze([1, 5, 20, 100]);
    let formulaDetailsExpanded = false;
    let automationRenderSignature = "";
    const automationViews = new Map();
    const automationGroupViews = new Map();
    let offlineCatchUpStatus = Object.freeze({ phase: "idle", locked: false });
    let importTransaction = null;
    let importPickerReturnTimer = null;
    let importPickerAway = false;
    let offlineDialogDelayTimer = null;
    // Presentation survives the next online task; it never blocks simulation.
    let offlineCompletedSummary = null;
    let offlineAbandonPending = false;
    let offlineAcknowledgement = null;

    const AUTOMATION_GROUPS = Object.freeze([
      Object.freeze({ key: "general", label: "通用" }),
      Object.freeze({ key: "scale", label: "量级" }),
      Object.freeze({ key: "immortal", label: "仙道" }),
      Object.freeze({ key: "martial", label: "武道" }),
      Object.freeze({ key: "numbers", label: "大数" }),
      Object.freeze({ key: "challenge", label: "挑战" }),
      Object.freeze({ key: "other", label: "其他" })
    ]);

    const createStoredAutomation = ({ id, name, group, description, unlockAchievement, stateKey }) =>
      Object.freeze({
        id,
        name,
        group: AUTOMATION_GROUPS.some((knownGroup) => knownGroup.key === group) ? group : "other",
        description,
        isUnlocked: () => hasAchievement(unlockAchievement),
        isEnabled: () => state[stateKey] !== false,
        setEnabled: value => savePreference(stateKey, value)
      });

    const AUTOMATION_DEFINITIONS = Object.freeze([
      createStoredAutomation({
        id: "scale-upgrades",
        name: "强化自动升级",
        group: "scale",
        description: "自动升级曾手动升级过的强化。",
        unlockAchievement: "scale6",
        stateKey: "scaleUpgradeAutomationEnabled"
      }),
      createStoredAutomation({
        id: "scale-fitness",
        name: "健身自动升级",
        group: "scale",
        description: "自动升级健身；同消耗时强化优先。",
        unlockAchievement: "trueScale7",
        stateKey: "scaleFitnessAutomationEnabled"
      }),
      createStoredAutomation({
        id: "scale-rock",
        name: "打岩自动升级",
        group: "scale",
        description: "自动升级打岩；同消耗时强化优先。",
        unlockAchievement: "trueScale7",
        stateKey: "scaleRockAutomationEnabled"
      }),
      createStoredAutomation({
        id: "immortal-abilities",
        name: "仙道能力自动升级",
        group: "immortal",
        description: "自动升级曾手动升级过的炼气道、修真道能力。",
        unlockAchievement: "infantSpirit",
        stateKey: "immortalAbilityAutomationEnabled"
      }),
      createStoredAutomation({
        id: "immortal-realms",
        name: "仙道境界自动突破",
        group: "immortal",
        description: "自动突破曾手动突破过的炼气道、修真道境界，包含已手动完成的修真道入门。",
        unlockAchievement: "bodyIntegration",
        stateKey: "immortalRealmAutomationEnabled"
      }),
      Object.freeze({id:'cultivation-selection',name:'转生后自动选择体系',group:'general',kind:'selection',
        description:'无限转生后自动选择设定的体系，保留原选择奖励；已保留当前体系时不重复选择。重置无限强化失去C2后暂停生效。',
        isUnlocked:()=>WIS.Meta.Infinity.has(state,'C2'),isEnabled:()=>Boolean(state.cultivationAutomationTarget),
        isDisabled:()=>Boolean(getCatchUpStatus().locked)}),
      ...[
        ['numbers-fractal','自动升级分形','D7-1','fractalAutomationEnabled','在线时依次购买满足条件的分形。'],
        ['numbers-tree-upgrades','自动升级树构造','D7-2','treeUpgradeAutomationEnabled','在线时按节点、分枝、标签、已解锁的超构造增幅顺序持续升级；拥有D9后超构造中也生效，标签仍需满足衰减阈值。'],
        ['numbers-tree-super','自动进入超构造','D7-3','treeSuperAutomationEnabled','在线时满足超构造解锁条件，且当前进入倍率达到设定值时自动进入。拥有D8后超构造期间也产出树构造点。拥有D10时，此开关同时控制连续推进；关闭后完成当前TREE目标便停止，保留剩余进度。']
      ].map(([id,name,node,key,description])=>Object.freeze({id,name,group:'numbers',description,
        isUnlocked:()=>WIS.Meta.Infinity.has(state,node),isEnabled:()=>state[key]===true,
        isDisabled:()=>Boolean(getCatchUpStatus().locked),setEnabled: value => savePreference(key, value)
      })),
      createStoredAutomation({
        id: "martial-abilities",
        name: "武道能力自动升级",
        group: "martial",
        description: "在线时自动解锁或升级买得起的武道能力，费用低的优先。自动解锁长生诀也会清空已有内功和龙象修炼进度。",
        unlockAchievement: "martialHighEra",
        stateKey: "martialAbilityAutomationEnabled"
      }),
      ...["qi", "body", "heart", "soul"].map((key, index) => Object.freeze({
        id: "martial-" + key,
        name: ["自动凝气", "自动锻体", "自动炼心", "自动神魂"][index],
        group: "martial",
        description: ["将可用J转为气。", "将可用战力转为体。", "将可用气、体转为心。", "将可用气、体、心转为神魂。"][index],
        isUnlocked: () => WIS.Core.Registries.isCultivationActive(state,"martial") && WIS.Cultivation.Martial.automaticUnlocked(state, key),
        isEnabled: () => Boolean(WIS.Cultivation.Martial.get(state).automation[key]),
        isDisabled: () => Boolean(getCatchUpStatus().locked),
        setEnabled: enabled => {
          const martial = WIS.Cultivation.Martial;
          const previous = martial.get(state).automation[key];
          return savePreferenceChange(
            () => actionFacade('martial', martial).setAutomation(state, key, enabled),
            () => martial.setAutomation(state, key, previous)
          );
        }
      }))
    ]);
    const AUTOMATION_BY_ID = new Map(AUTOMATION_DEFINITIONS.map((definition) => [definition.id, definition]));

  function configureBuildControlledUI() {
    const debugSpeedButton = rawById("debug-speed-button");
    if (debugSpeedButton) {
      debugSpeedButton.hidden = !BUILD.enableSpeedControls;
      if (!BUILD.enableSpeedControls) {
        debugSpeedButton.dataset.multiplier = "1";
        debugSpeedButton.textContent = "速度 ×1";
      }
    }
    const formulaToggle = rawById("formula-details-toggle");
    const formulaRefresh = rawById("formula-details-refresh");
    const formulaTools = document.querySelector(".resource-debug-tools");
    const formulaPanel = document.querySelector(".resource-debug-breakdown");
    if (!BUILD.enableFormulaDetails) formulaDetailsExpanded = false;
    if (formulaTools) formulaTools.hidden = !BUILD.enableFormulaDetails;
    if (formulaToggle) {
      formulaToggle.hidden = !BUILD.enableFormulaDetails;
      formulaToggle.setAttribute("aria-expanded", String(
        BUILD.enableFormulaDetails && formulaDetailsExpanded
      ));
    }
    if (formulaPanel) {
      formulaPanel.hidden = !BUILD.enableFormulaDetails || !formulaDetailsExpanded;
    }
    if (formulaRefresh) formulaRefresh.hidden = !BUILD.enableFormulaDetails || !formulaDetailsExpanded;
  }

  function renderAutomationManager(force = false) {
    const groupsRoot = rawById("automation-groups");
    const emptyState = rawById("automation-empty");
    if (!groupsRoot || !emptyState) return;

    const signature = AUTOMATION_DEFINITIONS
      .map((definition) => `${definition.id}:${definition.isUnlocked() ? 1 : 0}:${definition.isEnabled() ? 1 : 0}:${definition.isDisabled?.() ? 1 : 0}`)
      .join("|") + "|" + String(state.treeSuperAutomationMultiplier) + "|" + state.cultivationAutomationTarget;
    if (!force && signature === automationRenderSignature) return;
    automationRenderSignature = signature;

    const unlockedDefinitions = AUTOMATION_DEFINITIONS.filter((definition) => definition.isUnlocked());
    const unlockedIds = new Set(unlockedDefinitions.map((definition) => definition.id));
    for (const [id, view] of automationViews) {
      if (unlockedIds.has(id)) continue;
      view.row.remove();
      automationViews.delete(id);
    }
    AUTOMATION_GROUPS.forEach((group) => {
      const definitions = unlockedDefinitions.filter((definition) => definition.group === group.key);
      let groupView = automationGroupViews.get(group.key);
      if (definitions.length === 0) {
        groupView?.section.remove();
        automationGroupViews.delete(group.key);
        return;
      }
      if (!groupView) {
        const section = document.createElement("section");
        section.className = "automation-group";
        section.dataset.automationGroup = group.key;
        const header = document.createElement("div");
        header.className = "automation-group-header";
        const heading = document.createElement("h3");
        heading.textContent = group.label;
        const count = document.createElement("small");
        header.append(heading, count);
        const items = document.createElement("div");
        items.className = "automation-items";
        section.append(header, items);
        groupView = { section, count, items };
        automationGroupViews.set(group.key, groupView);
        const nextGroup = AUTOMATION_GROUPS.slice(AUTOMATION_GROUPS.indexOf(group) + 1)
          .map((next) => automationGroupViews.get(next.key)?.section).find(Boolean);
        groupsRoot.insertBefore(section, nextGroup || null);
      }
      const countText = `${definitions.length}项`;
      if (groupView.count.textContent !== countText) groupView.count.textContent = countText;
      definitions.forEach((definition) => {
        let view = automationViews.get(definition.id);
        if (!view) {
          const row = document.createElement("article");
          row.className = "automation-row";
          const copy = document.createElement("div");
          const name = document.createElement("h4");
          name.textContent = definition.name;
          const description = document.createElement("p");
          description.textContent = definition.description;
          copy.append(name, description);
          if(definition.id==='numbers-tree-super') {
            const field=document.createElement('div');field.className='automation-threshold';
            const label=document.createElement('label');label.htmlFor='tree-super-auto-multiplier';label.textContent='进入倍率 ≥';
            const input=document.createElement('input');input.id=label.htmlFor;input.type='text';input.inputMode='decimal';input.autocomplete='off';input.spellcheck=false;input.placeholder='例如 2 或 1e3';input.setAttribute('aria-describedby','tree-super-auto-error');
            const apply=document.createElement('button');apply.id='save-tree-super-auto-multiplier';apply.type='button';apply.className='secondary-button';apply.textContent='保存倍率';
            const error=document.createElement('p');error.id='tree-super-auto-error';error.setAttribute('role','status');error.hidden=true;
            apply.addEventListener('click',async()=>{
              if(!definition.isUnlocked() || definition.isDisabled())return;
              const value=input.value.trim(),n=value?WIS.Core.BigNum.parseFinite(value):null;
              if(!n || n.lt(1)){error.textContent='请输入大于或等于 1 的有效倍率。';error.hidden=false;input.setAttribute('aria-invalid','true');return;}
              if(!await savePreference('treeSuperAutomationMultiplier',String(n)))return;
              error.hidden=true;input.removeAttribute('aria-invalid');renderAutomationManager(true);showNotice('超构造进入倍率已保存');
            });
            field.append(label,input,apply);copy.append(field,error);
          }
          const toggle = document.createElement(definition.kind==='selection'?"select":"button");
          toggle.className = "automation-toggle";
          if(definition.kind==='selection') {
            toggle.id='cultivation-automation-target';toggle.setAttribute('aria-label','转生后自动选择体系');
            for(const [value,label] of [['','关闭'],['immortal','仙道'],['martial','武道']]){const option=document.createElement('option');option.value=value;option.textContent=label;toggle.append(option);}
            toggle.addEventListener('change',async()=>{
              if(!definition.isUnlocked()||definition.isDisabled())return;
              const saved=await savePreference('cultivationAutomationTarget',toggle.value);
              renderAutomationManager(true);if(saved)showNotice('转生后自动选择体系已保存');
            });
          }else toggle.type = "button";
          toggle.dataset.automationId = definition.id;
          row.append(copy, toggle);
          view = { row, toggle, name, description };
          automationViews.set(definition.id, view);
          const nextDefinition = definitions.slice(definitions.indexOf(definition) + 1)
            .map((next) => automationViews.get(next.id)?.row).find(Boolean);
          groupView.items.insertBefore(row, nextDefinition || null);
        }
        if(definition.id==='numbers-tree-super') {
          const input=rawById('tree-super-auto-multiplier'),apply=rawById('save-tree-super-auto-multiplier');
          if(document.activeElement!==input)input.value=String(state.treeSuperAutomationMultiplier);
          input.disabled=apply.disabled=Boolean(definition.isDisabled());
        }
        if(definition.kind==='selection'){
          view.toggle.value=state.cultivationAutomationTarget;view.toggle.disabled=Boolean(definition.isDisabled());return;
        }
        const enabled = definition.isEnabled();
        const toggle = view.toggle;
        toggle.disabled = Boolean(definition.isDisabled?.());
        toggle.setAttribute("aria-pressed", String(enabled));
        toggle.setAttribute("aria-label", `${definition.name}：${enabled ? "已开启" : "已关闭"}`);
        const statusText = enabled ? "已开启" : "已关闭";
        if (toggle.textContent !== statusText) toggle.textContent = statusText;
      });
    });
    emptyState.hidden = unlockedDefinitions.length > 0;
  }

  function offlinePauseDescription(diagnostic, origin, source) {
    const activity=source==='online'?"在线追赶":source==='offline'?"离线结算":"进度恢复";
    if(diagnostic?.reason==="player-paused")return "你已手动暂停结算，剩余时间已保留，点击重试结算可继续。";
    if(origin==="history")return `存档保留了上次结算失败记录，可点击重试。尚未使用当前版本重新结算。发生构建：${diagnostic?.occurredBuild??"未知"}；规则版本：${diagnostic?.occurredRule??"未知"}。${diagnostic?.error?.message?"历史错误："+diagnostic.error.message:""}`;
    const errorMessage = diagnostic?.error?.message;
    if (diagnostic?.reason === "fast-forward-unavailable") return "剩余时间已保留。点击重试，由当前版本继续处理。";
    if (errorMessage) return `${activity}中发生异常：${errorMessage}。剩余时间已保留，可手动重试。`;
    if (diagnostic?.reason === "player-paused") return "已暂停并保留剩余时间，点击重试结算可继续。";
    if (diagnostic?.reason === "zero-progress") {
      return "当前状态无法继续推进。剩余时间已完整保留，可在状态恢复后重试结算。";
    }
    return `${activity}暂时无法继续。剩余时间已完整保留，可手动重试。`;
  }

  function openOfflineProgressDialog() {
    const dialog = rawById("offline-progress-dialog");
    if (dialog?.classList.contains("offline-completed-presentation")) {
      if (dialog.open) WIS.UI.Dialog.close(dialog);
      dialog.classList.remove("offline-completed-presentation");
    }
    if (dialog && !dialog.open) WIS.UI.Dialog.open(dialog);
  }

  function closeOfflineProgressDialog() {
    const dialog = rawById("offline-progress-dialog");
    if (dialog?.open) WIS.UI.Dialog.close(dialog);
    dialog?.classList.remove("offline-completed-presentation");
  }

  function canChangeRecovery() {
    if (!importTransaction && !importSave.pending) return true;
    showNotice("正在导入，请等待当前操作完成后再修改结算或存档。", 4000);
    return false;
  }

  async function abandonOfflineProgress() {
    if (!canChangeRecovery()) return;
    const current = getCatchUpStatus();
    // awaitingStart must be abandonable too, and abandoning it may not run a
    // single offline step first: abandonCatchUp only discards debt.
    if (offlineAbandonPending || typeof context.abandonCatchUp !== "function" ||
        (current?.awaitingStart !== true && !["running", "paused"].includes(current?.phase))) return;
    const remaining = formatElapsedTime(Math.max(0, Number(current.pendingClockSeconds) || 0));
    if (!window.confirm(`确定要放弃剩余 ${remaining} 的离线结算吗？\n已结算的资源与宝物会保留，剩余时间及其收益将永久舍弃，无法恢复。`)) return;
    offlineAbandonPending = true;
    renderOfflineCatchUpStatus(getCatchUpStatus());
    try {
      const result = await context.abandonCatchUp();
      const latest = getCatchUpStatus();
      handleOfflineCatchUpStatus(latest);
      if (result?.abandoned === false || latest.locked === true) {
        showNotice("未能放弃剩余结算，原有待结算时间已保留。请检查存档状态后重试。", 6000);
        return;
      }
      offlineCompletedSummary = null;
      void acknowledgeCompletedRecovery(latest);
      closeOfflineProgressDialog();
      showNotice("已保留已结算收益并放弃剩余离线时间，可在设置中导出存档。", 6000);
    } catch (error) {
      handleOfflineCatchUpStatus(getCatchUpStatus());
      showNotice(`放弃结算失败，待结算时间仍保留：${error?.message || error}`, 6000);
    } finally {
      offlineAbandonPending = false;
      renderOfflineCatchUpStatus(getCatchUpStatus());
    }
  }

  function renderOnlineCompensation() {
    const credit = rawById("online-compensation-balance");
    const balance = Number(WIS.Simulation.Compensation.get(state).balance) || 0;
    if (credit) {
      credit.hidden = !(balance > 0);
      credit.textContent = `两倍在线收益 · 剩余 ${formatElapsedTime(balance)}`;
      credit.title = "仅确认推进合格在线时间时扣额；离线及暂停等待保留额度。";
    }
  }

  function renderOfflineCatchUpStatus(status) {
    renderOnlineCompensation();
    const source=status?.sessionSource||'unknown';
    const online=source==='online',offline=source==='offline',mixed=source==='mixed';
    const activity=online?'在线进度追赶':offline?'离线收益结算':'游戏进度恢复';
    const setText=(id,text)=>{const el=rawById(id);if(el)el.textContent=text;};
    setText('offline-progress-total-label',online?'本次追赶时间':offline?'本次离线时间':'本次恢复时间');
    setText('offline-progress-pending-label',online?'待追赶':offline?'待结算':'待恢复');
    setText('offline-pause-title',activity+'已暂停');
    setText('offline-complete-title',mixed?'混合恢复结果':offline?'离线收益汇总':'游戏进度恢复结果');
    setText('retry-offline-progress',online?'重试追赶':'重试结算');
    setText('offline-progress-intro',online?'这是前台在线计算积压，不是离开游戏产生的离线时间。阻塞追赶期间暂不产生新增在线收益。':
      offline?'按离开时的速率结算资源与宝物进度，新增宝物效果在返回后生效，离线不执行自动操作。结算期间暂不产生新增在线收益。':
      mixed?'本次包含在线积压和实际离线时间，各自按原规则处理。阻塞恢复期间暂不产生新增在线收益。':
      '部分历史时间来源无法完整确认，按存档原任务恢复。阻塞恢复期间暂不产生新增在线收益。');
    const pendingTime = seconds => seconds > 0 && seconds < 1
      ? `${Number(seconds).toPrecision(3)}秒` : formatElapsedTime(seconds);
    for (const id of ["convert-offline-progress", "convert-quiet-catch-up"]) {
      const button = rawById(id);
      if (button) {
        button.disabled = offlineAbandonPending || !(status?.convertibleClockSeconds > 0);
        button.hidden = !(status?.convertibleClockSeconds > 0);
      }
    }
    const conversionHelp=rawById('offline-conversion-help');
    if(conversionHelp)conversionHelp.hidden=!(status?.convertibleClockSeconds>0);
    const progress = Math.max(0, Math.min(1, Number(status?.progress) || 0));
    const wallTime = rawById("offline-progress-wall-time");
    if (wallTime) {
      const throughput=Number(status?.actualThroughput), wait=status?.estimatedWaitSeconds;
      wallTime.textContent = "本次恢复耗时 " + Math.max(0, Number(status?.recoveryElapsedSeconds) || 0).toFixed(1) + " 秒" +
        (status?.phase==="running" ? (throughput>0 ? ` · 最近结算速度 ×${throughput.toFixed(1)}` : " · 正在测量速度") +
          (Number.isFinite(wait)&&wait>=0 ? ` · 预计等待 ${formatElapsedTime(wait)}` : " · 等待时间估算中") +
          (status?.recentFastForward?.noEffectiveMerge ? " · 近期无有效合并，正在按原帧结算" : "") : "");
    }
    const awaitingStart = status?.awaitingStart === true;
    const pauseButton = rawById("pause-offline-progress");
    if (pauseButton) pauseButton.hidden = status?.phase !== "running" && !awaitingStart;
    const startButton = rawById("start-offline-progress");
    if (startButton) {
      startButton.hidden = true;
      startButton.disabled = true;
    }
    const remainingSeconds = Math.max(0, Number(status?.pendingClockSeconds) || 0);
    const title = rawById("offline-progress-title");
    const detail = rawById("offline-progress-detail");
    const pausePanel = rawById("offline-pause-panel");
    const completePanel = rawById("offline-complete-panel");
    const abandonActions = rawById("offline-abandon-actions");
    const abandonButton = rawById("abandon-offline-progress");
    const progressBar = rawById("offline-progress-bar");
    const percent = rawById("offline-progress-percent");
    const remaining = rawById("offline-progress-remaining");
    const originalTotal = rawById("offline-progress-original-total");
    const originalProcessed = rawById("offline-progress-original-processed");
    const originalPending = rawById("offline-progress-original-pending");
    if (!title || !detail || !pausePanel || !completePanel || !progressBar || !percent ||
        !remaining || !originalTotal || !originalProcessed || !originalPending) return;

    progressBar.setAttribute("aria-label",activity+"进度");
    progressBar.value = status?.phase === "completed" ? 1 : progress;
    percent.textContent = status?.phase === "completed" ? "100%" : `${Math.min(99.9,progress*100).toFixed(1)}%`;
    remaining.textContent = status?.phase === "completed"
      ? (online?"在线积压已追赶完成":offline?"全部离线时间已结算":"本次游戏进度已恢复")
      : (mixed ? `在线待追赶 ${pendingTime(status?.onlinePendingGameSeconds||0)} · 离线待结算 ${pendingTime(status?.offlinePendingGameSeconds||0)}` : source==='unknown' ? `待恢复时间 ${pendingTime(status?.pendingGameSeconds||0)}（部分历史来源未知）`
        : `${online?'待追赶时间':'待结算游戏时间'} ${pendingTime(Math.max(0, Number(status?.pendingGameSeconds) || 0))}`);
    originalTotal.textContent = formatElapsedTime(Math.max(0, Number(status?.originalClockSeconds) || 0));
    originalProcessed.textContent = formatElapsedTime(
      Math.max(0, Number(status?.originalProcessedClockSeconds) || 0)
    );
    originalPending.textContent = pendingTime(
      Math.max(0, Number(status?.originalPendingClockSeconds) || 0)
    );
    pausePanel.hidden = status?.phase !== "paused";
    if(status?.phase!=="paused")rawById("offline-pause-reason").textContent="";
    completePanel.hidden = status?.phase !== "completed";
    if (abandonActions) abandonActions.hidden = !awaitingStart && !["running", "paused"].includes(status?.phase);
    if (abandonButton) {
      abandonButton.disabled = offlineAbandonPending || typeof context.abandonCatchUp !== "function";
      abandonButton.textContent = "无补偿直接放弃剩余时间";
    }

    if(status?.treasureRecovery?.active){
      const recovery=status.treasureRecovery;
      title.textContent='正在整理宝物进度';
      const compacting=recovery.phase==='compact';
      const done=compacting?recovery.processed:recovery.blocks-recovery.remainingBlocks;
      const total=compacting?recovery.total:recovery.blocks;
      progressBar.setAttribute('aria-label','宝物进度整理');progressBar.value=total?done/total:0;
      percent.textContent=`${compacting?'整理':'结算'} ${done} / ${total}`;
      setText('offline-progress-intro','正在恢复历史宝物来源。游戏时间、补偿额度和原有收益均保留，整理完成后自动继续。');
      detail.textContent=compacting?'正在按原始获取和奖励倍率整理连续来源。':`剩余 ${recovery.remainingBlocks} 个结算段。`;
      if(wallTime)wallTime.textContent='整理期间暂不产生新增在线收益。';
      if(abandonActions)abandonActions.hidden=true;
      if(pauseButton)pauseButton.hidden=true;
      for(const id of ['convert-offline-progress','offline-conversion-help']){const element=rawById(id);if(element)element.hidden=true;}
    } else if (status?.phase === "paused") {
      title.textContent = activity+"已暂停";
      detail.textContent = "剩余时间已保留，可手动继续。"+(status?.convertibleClockSeconds>0?"仅尚未处理的实际离线时间可以转换为两倍在线收益。":"")+"暂停等待不产生新收益。";
      rawById("offline-pause-reason").textContent = offlinePauseDescription(status.pauseReason,status.pauseOrigin,source);
    } else if (status?.phase === "completed") {
      title.textContent = activity+"完成";
      detail.textContent = "游戏已恢复正常在线推进，可阅读本次"+(mixed?"在线和离线混合恢复结果":offline?"离线收益报告":"进度恢复结果")+"，点击继续游戏关闭。";
      rawById("offline-progress-summary").textContent = status.report || "本次进度恢复完成，当前没有可自动获取的资源。";
    } else {
      title.textContent = online?"正在追赶在线进度":offline?"正在结算离线收益":"正在恢复游戏进度";
      detail.textContent = online?"在线积压按当前可安全结算区间追赶；系统会在境界、自动化、宝物等状态变化点自动切段。在线时间不可转换为离线补偿。":
        "离线按当前可安全结算区间推进；武道稳定阶段会加速结算，遇到能力、软上限、宝物或挑战变化时重新分段。此阻塞窗口期间暂不产生新增在线收益。";
    }
  }

  function offlineDialogWaitMs(status) {
    // Presentation only: short foreground/back-tab debt still settles in full.
    // Keep a visible escape/retry path when even a short recovery is slow.
    return Number(status?.originalClockSeconds) >= CONFIG.offlineNoticeMinSeconds ? 0 : 2000;
  }

  const offlineSummarySeen = new Set();
  let offlineSummaryFrame = null;
  const offlineSessionId = status => `${status?.sessionSource}|${status?.startedAt}|${status?.originalClockSeconds}`;
  function shouldShowOfflineProgress(status) {
    return status?.phase === 'running' && status.presentation === 'blocking' &&
      Date.now() - (Number(status.startedAt) || Date.now()) >= offlineDialogWaitMs(status);
  }
  // Import installs its debt and gate before the worker starts, so the usual
  // "running" transition cannot open the window yet. Use the same duration
  // threshold the normal presentation uses, so a trivial import stays silent.
  function shouldPresentRecoveryBeforeStart(status) {
    if (status?.phase === 'paused') return true;
    // The import handoff gate lasts until the running window has painted.
    if (status?.awaitingStart === true) return true;
    return status?.presentation === 'blocking' && status?.pendingGameSeconds > 0 &&
      offlineDialogWaitMs(status) <= 300;
  }
  function clearOfflineSummaryPresentation() {
    window.cancelAnimationFrame(offlineSummaryFrame); offlineSummaryFrame = null;
  }
  function recoveryOwnerAvailable(status) {
    const view = session?.view?.();
    return !importTransaction && !importSave.pending && !document.hidden &&
      status?.awaySuspended !== true && !view?.importHeld && !view?.frozen;
  }

  function completionAcknowledgementOwner() {
    return session?.displayOwner?.() ?? runtime.getState();
  }

  async function acknowledgeCompletedRecovery(status) {
    if (status?.phase !== "completed" || !recoveryOwnerAvailable(status)) return;
    const owner = completionAcknowledgementOwner(), id = offlineSessionId(status);
    if (offlineAcknowledgement?.owner === owner && offlineAcknowledgement.id === id) return;
    const acknowledgement = offlineAcknowledgement = { owner, id };
    try {
      await acknowledgeCatchUp();
    } catch (error) {
      if (offlineAcknowledgement === acknowledgement && owner === completionAcknowledgementOwner())
        WIS.Core.Save.diagnose("catch-up-acknowledgement", error);
    }
  }

  function dismissOfflineSummary() {
    clearOfflineSummaryPresentation();
    const summary = offlineCompletedSummary;
    if (summary) offlineSummarySeen.add(offlineSessionId(summary));
    offlineCompletedSummary = null;
    const latest = getCatchUpStatus();
    if (latest.phase === 'completed' && (!summary || offlineSessionId(latest) === offlineSessionId(summary) || latest.sessionSource === 'online'))
      void acknowledgeCompletedRecovery(latest);
    handleOfflineCatchUpStatus(getCatchUpStatus());
  }
  function presentOfflineSummary() {
    const dialog = rawById('offline-progress-dialog');
    if (!dialog) return;
    // Settlement is complete: keep the summary visible without a modal top
    // layer intercepting clicks on the now-unlocked game underneath it.
    if (!dialog.classList.contains('offline-completed-presentation')) {
      if (dialog.open) WIS.UI.Dialog.close(dialog);
      dialog.classList.add('offline-completed-presentation');
    }
    if (!dialog.open) dialog.show();
    if (offlineSummaryFrame !== null) return;
    const summary = offlineCompletedSummary, id = offlineSessionId(summary);
    // Mark the manual report as seen after paint; game simulation keeps running.
    offlineSummaryFrame = window.requestAnimationFrame(() => {
      offlineSummaryFrame = window.requestAnimationFrame(() => {
        offlineSummaryFrame = null;
        if (offlineCompletedSummary !== summary || getCatchUpStatus().locked || document.hidden ||
            !rawById('offline-progress-dialog')?.open || rawById('offline-complete-panel')?.hidden) return;
        offlineSummarySeen.add(id);
        if (offlineSummarySeen.size > 32) offlineSummarySeen.delete(offlineSummarySeen.values().next().value);
      });
    });
  }

  let deferredRecoveryStart = null;
  function cancelDeferredRecoveryStart() {
    if (!deferredRecoveryStart) return;
    window.cancelAnimationFrame(deferredRecoveryStart.frame);
    window.clearTimeout(deferredRecoveryStart.timer);
    deferredRecoveryStart = null;
  }

  function scheduleRecoveryAfterPaint(status) {
    if (status?.awaitingStart !== true || status.phase === "paused" ||
        !recoveryOwnerAvailable(status) || deferredRecoveryStart) return;
    const pending = { state: runtime.getState(), session: offlineSessionId(status), frame: null, timer: null };
    deferredRecoveryStart = pending;
    const current = () => {
      const latest = getCatchUpStatus();
      return deferredRecoveryStart === pending && runtime.getState() === pending.state &&
        recoveryOwnerAvailable(latest) && latest.awaitingStart === true &&
        latest.phase !== "paused" && offlineSessionId(latest) === pending.session;
    };
    // The first callback precedes paint. A second frame and a later host task
    // give the committed running window a real paint before entering Offline.
    pending.frame = window.requestAnimationFrame(() => {
      if (!current()) return;
      pending.frame = window.requestAnimationFrame(() => {
        if (!current()) return;
        pending.timer = window.setTimeout(() => {
          if (!current()) return;
          deferredRecoveryStart = null;
          try {
            Promise.resolve(context.startCatchUp()).catch(error => {
              WIS.Core.Save.diagnose("catch-up-start", error);
              safeOperationNotice(`离线结算启动失败，待结算时间已保留：${error?.message || error}`);
            });
          } catch (error) {
            WIS.Core.Save.diagnose("catch-up-start", error);
            safeOperationNotice(`离线结算启动失败，待结算时间已保留：${error?.message || error}`);
          }
        }, 0);
      });
    });
  }

  let offlineProgressRenderedAt=-Infinity, offlineProgressRenderKey=null;
  function renderCatchUpNotice(offlineCatchUpStatus) {
    const notice = rawById("catch-up-notice");
    if (!notice) return;
    // Foreground debt is owned by Loop, not the recovery runner. Display its
    // ledger read-only; do not transfer time or change settlement precision.
    if (!(offlineCatchUpStatus.pendingGameSeconds > 0) && !offlineCatchUpStatus.locked &&
        offlineCatchUpStatus.phase !== 'paused' && !offlineCatchUpStatus.treasureRecovery?.active) {
      let clock = 0, game = 0;
      for (const part of state.core.runtime.timeLedger.pendingContinuousTime || []) {
        if (part.source !== 'online') continue;
        clock += part.clock; game += part.clock * part.speed;
      }
      if (clock >= 1) {
        notice.hidden = false;
        rawById('show-paused-catch-up').hidden = true;
        rawById('convert-quiet-catch-up').hidden = true;
        rawById('catch-up-notice-text').textContent = '正在追赶在线进度 · 待处理 ' + formatElapsedTime(game);
        return;
      }
    }
    const quiet = offlineCatchUpStatus.presentation !== 'blocking' && offlineCatchUpStatus.phase !== 'paused' &&
      offlineCatchUpStatus.awaitingStart !== true;
    const catchUpNotice = rawById("catch-up-notice");
    if (catchUpNotice) {
      const delayed = Number(offlineCatchUpStatus.recoveryElapsedSeconds) >= 1;
      const paused = offlineCatchUpStatus.phase === 'paused';
      const smallOnline=offlineCatchUpStatus.sessionSource==='online'&&!offlineCatchUpStatus.clockSuspended&&offlineCatchUpStatus.pendingClockSeconds<1;
      catchUpNotice.hidden = !paused && (!quiet || !delayed || smallOnline || !(offlineCatchUpStatus.pendingGameSeconds > 0) || offlineCatchUpStatus.waitingForFrame);
      rawById('show-paused-catch-up').hidden = !paused;
      rawById('convert-quiet-catch-up').hidden = paused || !(offlineCatchUpStatus.convertibleClockSeconds > 0);
      const text = rawById("catch-up-notice-text");
      if (text) text.textContent = `${offlineCatchUpStatus.sessionSource==='online'?'正在追赶在线进度':offlineCatchUpStatus.sessionSource==='offline'?'正在结算离线收益':'正在恢复游戏进度'} · 待处理 ${formatElapsedTime(offlineCatchUpStatus.pendingGameSeconds || 0)}`;
      if (text && !paused && offlineCatchUpStatus.sessionSource==='online' && offlineCatchUpStatus.clockSuspended) text.textContent += ' · 处理期间暂不新增在线时间';
      if (text && paused) text.textContent = '追赶已暂停，剩余时间已保留。';
    }
  }

  function handleOfflineCatchUpStatus(status, force=true) {
    offlineCatchUpStatus = status || Object.freeze({ phase: "idle", locked: false });
    if (offlineAcknowledgement && (status?.phase !== "completed" ||
        offlineAcknowledgement.owner !== completionAcknowledgementOwner() ||
        offlineAcknowledgement.id !== offlineSessionId(status))) offlineAcknowledgement = null;
    if (status?.awaitingStart !== true || status.phase === "paused" ||
        (deferredRecoveryStart && (runtime.getState() !== deferredRecoveryStart.state ||
          offlineSessionId(status) !== deferredRecoveryStart.session))) cancelDeferredRecoveryStart();
    // Only presentation is throttled. The latest status and player actions remain
    // immediate, and every phase/lock/recovery/session transition renders at once.
    const key=[status?.phase,status?.locked,status?.presentation,status?.sessionSource,status?.startedAt,status?.originalClockSeconds,status?.treasureRecovery?.active].join('|');
    const now=typeof performance!=="undefined"?performance.now():Date.now();
    if(!force&&status?.phase==='running'&&key===offlineProgressRenderKey&&now-offlineProgressRenderedAt<100)return;
    offlineProgressRenderedAt=now;offlineProgressRenderKey=key;
    window.clearTimeout(offlineDialogDelayTimer);
    offlineDialogDelayTimer = null;
    const settlementLocked = offlineCatchUpStatus.locked === true;
    document.documentElement.classList.toggle("offline-settlement-locked", settlementLocked);
    const appShell = document.querySelector(".app");
    if (appShell) {
      appShell.toggleAttribute("inert", settlementLocked);
      if (settlementLocked) appShell.setAttribute("aria-busy", "true");
      else appShell.removeAttribute("aria-busy");
    }
    const completedOnline=offlineCatchUpStatus.phase==='completed'&&offlineCatchUpStatus.sessionSource==='online';
    const autoCloseCompleted=state.autoCloseOfflineDialogEnabled!==false;
    if (autoCloseCompleted && offlineCompletedSummary) {
      clearOfflineSummaryPresentation();
      offlineCompletedSummary = null;
    }
    // Source is session provenance, never inferred from duration or presentation.
    // A newer non-online report replaces the previous report. Online-only work
    // may temporarily cover it but cannot replace it, even when blocking.
    if(offlineCatchUpStatus.phase==='completed'&&!completedOnline&&
        !autoCloseCompleted&&
        !offlineSummarySeen.has(offlineSessionId(offlineCatchUpStatus))&&
        offlineSessionId(offlineCompletedSummary)!==offlineSessionId(offlineCatchUpStatus)) {
      clearOfflineSummaryPresentation();
      offlineCompletedSummary=Object.freeze({...offlineCatchUpStatus});
    }
    renderOfflineCatchUpStatus(offlineCompletedSummary && !settlementLocked
      ? offlineCompletedSummary : offlineCatchUpStatus);
    scheduleRecoveryAfterPaint(offlineCatchUpStatus);

    if(offlineCatchUpStatus.treasureRecovery?.active){openOfflineProgressDialog();return;}
    const quiet = offlineCatchUpStatus.presentation !== "blocking" && offlineCatchUpStatus.phase !== "paused" &&
      offlineCatchUpStatus.awaitingStart !== true;
    renderCatchUpNotice(offlineCatchUpStatus);
    if (offlineCompletedSummary && !settlementLocked) {
      presentOfflineSummary();
      // Small online steps still finish/acknowledge normally beneath the report.
      if (completedOnline) void acknowledgeCompletedRecovery(offlineCatchUpStatus);
      return;
    }
    if (quiet || completedOnline || (autoCloseCompleted && offlineCatchUpStatus.phase==='completed')) {
      closeOfflineProgressDialog();
      void acknowledgeCompletedRecovery(offlineCatchUpStatus);
      return;
    }

    if (offlineCatchUpStatus.phase === "paused") {
      if (context.claimPauseNotice(offlineCatchUpStatus)) openOfflineProgressDialog();
      return;
    }
    if (offlineCatchUpStatus.phase !== "running") {
      // Present the running window while the handoff/paint gate is still held,
      // including after a refresh that restored this brief intermediate state.
      if (offlineCatchUpStatus.awaitingStart === true) { openOfflineProgressDialog(); return; }
      // Registered blocking debt whose worker has not started yet. An already
      // visible recovery window must survive that gap instead of flickering closed.
      if (!(shouldPresentRecoveryBeforeStart(offlineCatchUpStatus) &&
          rawById("offline-progress-dialog")?.open)) closeOfflineProgressDialog();
      return;
    }

    const elapsedMs = Math.max(0, Date.now() - (Number(offlineCatchUpStatus.startedAt) || Date.now()));
    const delayMs = Math.max(0, offlineDialogWaitMs(offlineCatchUpStatus) - elapsedMs);
    if (shouldShowOfflineProgress(offlineCatchUpStatus)) {
      openOfflineProgressDialog();
      return;
    }
    offlineDialogDelayTimer = window.setTimeout(() => {
      offlineDialogDelayTimer = null;
      const latest = getCatchUpStatus();
      // Re-evaluate the current session: an old timer must not open a new task early.
      if (latest.phase === "running" || latest.phase === "paused") handleOfflineCatchUpStatus(latest);
    }, delayMs);
  }

  function applyTheme() {
    document.documentElement.dataset.theme = state.theme;
    document.querySelectorAll('input[name="theme"]').forEach((input) => {
      input.checked = input.value === state.theme;
    });
  }

  function safeOperationNotice(message) {
    try { showNotice(message,6000); } catch(error) { WIS.Core.Save.diagnose("notice",error); }
  }

  function canChangePreferences() {
    return !importTransaction && context.canPerformSavedAction?.() !== false;
  }

  function beforePlayerAction(deferOnline=false) {
    return (WIS.Game?.beforePlayerAction ? WIS.Game.beforePlayerAction({deferOnline}) : runtime.call("beforePlayerAction",{deferOnline})) !== false;
  }
  function renderSettlementStatus() {
    const node = rawById("settlement-limit-status");
    if (!node) return;
    const status = WIS.Game?.getSettlementStatus?.();
    const ledger = state.core?.runtime?.timeLedger || {};
    const seconds = value => Number.isFinite(value) ? Math.max(0, value).toFixed(2) : "0.00";
    node.textContent = (status?.stopped ? "自动结算已停止，可调整玩法后重试；可导出存档。 " : "") +
      (status?.pendingDiscard || ledger.pendingDiscard ? "正在保存本次在线舍弃记录。 " : "") +
      `在线累计已舍弃：现实时间 ${seconds(ledger.discardedClock)} 秒；游戏时间 ${seconds(ledger.discardedGame)} 秒。` +
      (ledger.lastDiscard ? ` 最近一次舍弃现实时间 ${seconds(ledger.lastDiscard.clock)} 秒、游戏时间 ${seconds(ledger.lastDiscard.game)} 秒。` : "");
  }
  function performSavedAction(action, update, afterCommit) {
    if(session)return (async()=>{
      if(!beforePlayerAction()||!context.canPerformSavedAction())return false;
      try{const result=await action();if(result===false)return false;update();render({forceGlobal:true,forcePage:true});return true;}
      catch(error){WIS.Core.Save.diagnose('operation',error);safeOperationNotice(error.message);return false;}
    })();
    if (!beforePlayerAction()) return false;
    if(context.canPerformSavedAction?.()===false)return false;
    const storage=WIS.Core.Save;
    let before=null;
    try {before=JSON.stringify(WIS.Core.State.toSerializable(state));} catch(error) {storage.diagnose("operation-snapshot",error);}
    let committed;
    try {committed=action();} catch(error) {
      storage.diagnose("operation",error);
      let unchanged=false;
      try {unchanged=before!==null && before===JSON.stringify(WIS.Core.State.toSerializable(state));} catch(_) {}
      if (!unchanged) storage.noteFailure(error,"操作异常，无法确认是否完整提交；请勿重复购买或刷新，请先导出当前进度。");
      safeOperationNotice(unchanged ? "购买失败，资源未扣除。" : "操作异常，状态可能已变化，不能确认购买未生效。请勿重复操作。");
      return false;
    }
    if (!committed) return false;
    storage.markPending();
    let updateError=null;
    try {afterCommit?.();context.completePlayerAction();} catch(error) {updateError=error;storage.diagnose("post-commit",error);}
    const revision=storage.status().revision;
    try {saveState();} catch(error) {
      storage.noteFailure(error,"购买已生效，但保存失败。请勿刷新或关闭页面。");
    }
    const saved=storage.status().revision>revision;
    try {update();render({forceGlobal:true,forcePage:true});} catch(error) {updateError=error;storage.diagnose("operation-ui",error);}
    if (updateError) safeOperationNotice(saved ? "进度已保存，界面更新失败。" : "购买已生效，界面更新失败；保存尚未确认，请勿刷新或关闭页面。");
    return true;
  }

  function renderSaveStatus(status=WIS.Core.Save.status()) {
    const releaseFailed=importTransaction?.phase==="release-failed";
    byId("save-failure-panel").hidden=!status.unsaved&&!releaseFailed;
    byId("save-failure-message").textContent=releaseFailed?"尚未解除导入冻结，请点击重试保存。":status.message;
  }

  function captureExportText() {
    if(session)return session.exportSave();
    // Export captures the current foreground watermark but never forces online
    // settlement; the pending ordered time ledger travels with the snapshot.
    const capturedAt = Date.now();
    captureForegroundTime?.(capturedAt);
    const snapshot = WIS.Core.State.cloneForSimulation(state);
    snapshot.lastUpdateAt = capturedAt;
    const payload = WIS.Core.Save.envelope(snapshot);
    return JSON.stringify(payload, null, 2);
  }

  let exportSnapshot = null;
  let exportOperationBusy = false;
  function openSaveExport(text, filename, kind = "save", title = "导出存档") {
    if (exportOperationBusy) { WIS.UI.Dialog.open(byId("save-export-dialog")); return; }
    exportSnapshot = {text, filename, kind};
    byId("save-export-title").textContent = title;
    byId("save-export-text").value = text;
    byId("save-export-text-panel").hidden = true;
    byId("save-export-status").textContent = "已固定当前备份内容。请选择保存、分享或查看完整文本。";
    byId("save-export-share").hidden = !WIS.UI.NativePlatform?.isNative();
    byId("save-export-generic").hidden = !WIS.UI.NativePlatform?.isNative();
    WIS.UI.Dialog.open(byId("save-export-dialog"));
  }
  async function exportSave({confirmedOnly=false} = {}) {
    if (exportOperationBusy) { WIS.UI.Dialog.open(byId("save-export-dialog")); return; }
    try {
      const confirmed=confirmedOnly && session;
      const text=confirmed ? session.exportConfirmedSave() : await captureExportText();
      const label=confirmed ? "最近已确认进度" : "存档";
      openSaveExport(text, `WIS-${label}-${new Date().toISOString().replace(/[:.]/g, "-")}.json`, "save", "导出"+label);
    } catch (error) {
      WIS.Core.Save.diagnose("export", error);
      safeOperationNotice("存档导出失败，请保留页面并重试。");
    }
  }
  async function performSaveExport(kind) {
    if (!exportSnapshot || exportOperationBusy) return;
    const {text, filename, kind: exportKind} = exportSnapshot;
    const status = byId("save-export-status");
    exportOperationBusy = true;
    try {
      status.textContent = kind === "share" ? "正在打开分享…" : "请选择文件保存位置…";
      if (kind === "share") {
        await WIS.UI.NativePlatform.exportText(text, filename);
        status.textContent = "已打开分享，请自行确认接收结果；这不表示文件已保存。";
      } else if (WIS.UI.NativePlatform?.isNative()) {
        const result = await WIS.UI.NativePlatform.saveText(text, filename, kind === "generic", exportKind);
        status.textContent = result.status === "cancelled" ? "已取消保存，仍可重试或复制文本。" : "文件已保存并读回校验通过。";
      } else {
        const url = URL.createObjectURL(new Blob([text], {type:"application/json"}));
        const anchor = document.createElement("a"); anchor.href = url; anchor.download = filename; anchor.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        status.textContent = "已请求浏览器下载，请确认下载结果。";
      }
    } catch (error) {
      status.textContent = "导出未完成：" + error.message + "。可重试通用文件类型、分享，或复制下方完整文本。";
      byId("save-export-text-panel").hidden = false;
    } finally { exportOperationBusy = false; }
  }

  // Mobile engines are inconsistent here: some lack Blob.prototype.text, some
  // expose it but reject for file-backed blobs. FileReader is the compatible
  // fallback. Text stays UTF-8; numbers stay strings for Save.prepare/BigNum.
  async function readSaveFileText(source) {
    if (!source) throw Error("没有选择存档文件");
    if (typeof source.text === "function") {
      try { return String(await source.text()); } catch (error) {
        const blobBacked = typeof window.Blob === "function" && source instanceof window.Blob;
        if (!blobBacked || typeof window.FileReader !== "function") throw error;
        WIS.Core.Save.diagnose("import-blob-text", error);
      }
    }
    if (typeof window.FileReader !== "function") throw Error("当前浏览器不支持读取本地存档文件");
    return await new Promise((resolve, reject) => {
      const reader = new window.FileReader();
      reader.onload = () => resolve(String(reader.result ?? ""));
      reader.onerror = () => reject(reader.error || Error("文件读取失败"));
      reader.onabort = () => reject(Error("文件读取被中断"));
      try { reader.readAsText(source, "UTF-8"); } catch (error) { reject(error); }
    });
  }

  // Development diagnostics only, never surfaced to players: attribute a real
  // browser stall to one import phase instead of guessing between prepare,
  // backup, install, save, render and recovery registration.
  const IMPORT_SLOW_PHASE_MS = 500;
  let lastImportPhases = null;
  function createImportTimer() {
    const now = () => (typeof performance !== "undefined" && typeof performance.now === "function"
      ? performance.now() : Date.now());
    const phases = [];
    const startedAt = now();
    let mark = startedAt;
    const record = (name, ms) => {
      phases.push({ phase: name, ms: Math.round(ms * 10) / 10 });
      if (ms >= IMPORT_SLOW_PHASE_MS) {
        WIS.Core.Save.diagnose(`import-slow-${name}`, Error(`${name} 阶段耗时 ${ms.toFixed(1)}ms`));
        if (BUILD.mode === "development") console.warn(`WIS 存档导入阶段耗时过长：${name} ${ms.toFixed(1)}ms`);
      }
    };
    return {
      phases,
      step(name) { const at = now(); record(name, at - mark); mark = at; },
      finish() {
        record("total", now() - startedAt);
        lastImportPhases = Object.freeze(phases.map(p => Object.freeze({ ...p })));
        if (BUILD.mode === "development")
          console.info("WIS 存档导入阶段耗时", phases.map(p => `${p.phase}=${p.ms}ms`).join(" "));
        return phases;
      }
    };
  }

  function traceImportLifecycle(stage, details = null) {
    if (BUILD.mode !== "development") return;
    const prefix = `[WIS ${BUILD.buildId || "unknown"} import] ${stage}`;
    if (details == null) console.info(prefix); else console.info(prefix, details);
  }

  function beginUIImportTransaction(phase = "reading") {
    if(session){
      if(importTransaction)return importTransaction;
      cancelDeferredRecoveryStart();cancelExplorationPreviewWorks();
      const transaction={token:Date.now(),startedAt:Date.now(),phase,committed:false};
      importTransaction=transaction;
      transaction.ready=session.beginImport().then(previous=>{transaction.previous=previous;return previous;});
      return transaction;
    }
    if (importTransaction) return importTransaction;
    const transaction = beginImportTransaction?.();
    if (!transaction) return null;
    cancelDeferredRecoveryStart();
    cancelExplorationPreviewWorks();
    importTransaction = { ...transaction, phase, committed: false };
    traceImportLifecycle("hold-begin", { token: importTransaction.token, phase });
    return importTransaction;
  }

  function commitUIImportTransaction(transaction = importTransaction) {
    if (!transaction || transaction !== importTransaction) return false;
    const result = commitImportTransaction?.(transaction);
    if (!result?.released) throw Error("导入事务提交失败：旧会话冻结未解除");
    transaction.committed = true;
    traceImportLifecycle("hold-commit", { token: transaction.token, elapsedSeconds: result.elapsedSeconds });
    importTransaction = null;
    return true;
  }

  function rollbackUIImportTransaction(transaction = importTransaction, reason = "import-cancel") {
    if(session){
      if(!transaction||transaction!==importTransaction||transaction.committed||transaction.phase==="releasing")return false;
      transaction.phase="releasing";
      void transaction.ready.then(()=>session.rollbackImport(reason),()=>{}).then(()=>{
        if(importTransaction!==transaction)return;
        importTransaction=null;
        handleOfflineCatchUpStatus(getCatchUpStatus());
        applyTheme();markGlobalDirty();markPagesDirty();render({forceGlobal:true,forcePage:true});
        if(reason.startsWith("import-picker-"))showNotice("已取消导入，原进度已恢复。",1800);
      },error=>{
        transaction.phase="release-failed";
        WIS.Core.Save.noteFailure(error,"尚未解除导入冻结，请点击重试保存。");
        showNotice("尚未解除导入冻结，请点击重试保存。",6000);
      });
      return true;
    }
    if (!transaction || transaction !== importTransaction || transaction.committed) return false;
    let result;
    try {
      result = rollbackImportTransaction?.(transaction, reason);
    } catch (error) {
      transaction.rollbackError = error;
      WIS.Core.Save.noteFailure(error, "原进度已恢复到内存，但本地存档恢复失败，存在未保存进度。请勿刷新或关闭页面。");
    } finally {
      importTransaction = null;
    }
    traceImportLifecycle("hold-rollback", { token: transaction.token, reason, elapsedSeconds: result?.elapsedSeconds || 0 });
    applyTheme();
    markGlobalDirty();
    markPagesDirty();
    try { if (!transaction.rollbackError) saveState(); } catch (error) {
      transaction.rollbackError = error;
      WIS.Core.Save.noteFailure(error, "原进度已恢复，但取消导入期间的时间暂未保存，请勿立即刷新页面。");
    }
    const status = getCatchUpStatus();
    handleOfflineCatchUpStatus(status);
    if (shouldPresentRecoveryBeforeStart(status)) openOfflineProgressDialog();
    if (!(status.awaitingStart === true || status.phase === "paused")) render({ forceGlobal: true, forcePage: true });
    if (transaction.rollbackError) {
      showNotice("导入未完成，原进度已恢复到内存，但存档恢复失败，存在未保存进度：" + (transaction.rollbackError.message || transaction.rollbackError), 6000);
      return false;
    }
    return true;
  }

  function schedulePickerReturnCheck(importInput) {
    if (!importTransaction || importTransaction.phase !== "picking") return;
    window.clearTimeout(importPickerReturnTimer);
    const token = importTransaction.token;
    importPickerReturnTimer = window.setTimeout(() => {
      importPickerReturnTimer = null;
      if (!importTransaction || importTransaction.token !== token || importTransaction.phase !== "picking") return;
      if (importInput.files?.length) return;
      if (rollbackUIImportTransaction(importTransaction, "import-picker-cancel") && !session)
        showNotice("已取消导入，原进度已恢复。", 1800);
    }, 1200);
  }

  function ensureImportedPageUnlocked() {
    if ((activePage === "upgrades" && !upgradesUnlocked()) ||
        (activePage === "achievements" && !achievementsUnlocked()) ||
        (activePage === "cultivation" && !cultivationUnlocked()) ||
        (activePage === "treasures" && !treasuresUnlocked()) ||
        (activePage === "challenges" && !challengesUnlocked()) ||
        (activePage === "statistics" && !statisticsUnlocked())) {
      switchPage("actions", { deferRender: true });
    }
  }

  async function importSave(file) {
    if (importSave.pending) { showNotice("正在导入，请等待当前操作完成。"); return; }
    const transaction = importTransaction || beginUIImportTransaction("reading");
    if (!transaction) { showNotice("无法开始导入：另一个导入事务尚未结束。", 4000); return; }
    transaction.phase = "reading";
    importSave.pending = true;
    let previous = transaction.previous;
    let switched = false, installed = false, stage = "read";
    const previousSummary = offlineCompletedSummary;
    const timer = createImportTimer();
    traceImportLifecycle("read-start", { token: transaction.token });
    try {
      if(session)previous=await transaction.ready;
      const text = await readSaveFileText(file);
      if (transaction !== importTransaction || transaction.committed) return;
      timer.step("read");
      stage = "parse";
      let parsed;
      try { parsed = JSON.parse(text); } catch (error) {
        throw Error(`存档不是有效的JSON文本（${error?.message || error}）`);
      }
      timer.step("parse");
      stage = "prepare";
      const work=WIS.Core.Save.prepareWork(parsed,{isCurrent:()=>importTransaction===transaction&&!transaction.committed});
      let prepared;
      try{while(!work.advance({maximumOperations:512,deadline:performance.now()+3}).done){
        await new Promise(resolve=>window.setTimeout(resolve,0));
        if(transaction!==importTransaction||transaction.committed)return;
      }prepared=work.result();}
      finally{work.cancel();}
      timer.step("prepare");
      stage = "install";
      if(session){
        WIS.Core.Save.backup(previous.state,{offlineRecoveryOverride:previous.recovery,capturedAt:transaction.startedAt,preserveExisting:file?.preserveBackup===true});
        const {mirrorSaved}=await session.importPrepared(prepared);
        transaction.committed=true;importTransaction=null;installed=true;
        clearOfflineSummaryPresentation();
        offlineCompletedSummary=null;
        offlineSummarySeen.clear();
        achievementPresentation.reset();markCostGroupsDirty();markAchievementsDirty();markGlobalDirty();markPagesDirty();applyTheme();
        ensureImportedPageUnlocked();
        WIS.UI.Dialog.close(byId("settings-dialog"));handleOfflineCatchUpStatus(getCatchUpStatus());render({forceGlobal:true,forcePage:true});
        showNotice(mirrorSaved?"存档已导入":"存档已导入，兼容副本尚未确认。请重试保存。",mirrorSaved?1400:6000);return;
      }
      // Validation and migration have no access to the current task queue.
      // Backup must succeed before switching either progress or offline debt.
      WIS.Core.Save.backup(previous.state, { offlineRecoveryOverride: previous.recovery, capturedAt: transaction.startedAt, preserveExisting: file?.preserveBackup === true });
      switched = true;
      timer.step("backup");
      offlineCompletedSummary = null;
      // Retires any previous import/recovery session: generation bump, queue
      // clear, runner/promise release and the awaiting-start gate all reset, so
      // no old runner or wait state can be inherited by the new save.
      cancelCatchUp();
      runtime.setState(prepared.state);
      WIS.Meta.TreasureProgress.ensure(runtime.getState());
      achievementPresentation.reset();
      WIS.Core.Save.acceptLoaded(previous.storage);
      configureBuildControlledUI();
      runtime.call("resetTransientAccumulators");
      markCostGroupsDirty();
      markAchievementsDirty();
      markGlobalDirty();
      markPagesDirty();
      timer.step("install");
      // The installed state now owns its unsettled time. Registering the
      // recovery task and the foreground gate has to happen in this same
      // synchronous step: as soon as control returns to the host, the live loop
      // would otherwise credit that same time again as new online income.
      // This registers debt ONLY. Settlement waits for transaction commit and
      // a real paint of the recovery window in a later host task.
      context.prepareImportRecovery(prepared.offlineRecovery);
      timer.step("prepareRecovery");
      setLastTickAt(Date.now());
      context.completePlayerAction();
      saveState({ importCommit: true, storageTransaction: previous.storage });
      timer.step("save");
      commitUIImportTransaction(transaction);
      installed = true;
      window.WIS_BOOT?.ready({mode:WIS.Core.Save.sessionPolicy().mode});
      stage = "present";
      // --- import transaction ends here; settlement is its own lifecycle ---
      applyTheme();
      ensureImportedPageUnlocked();
      // Settings must not stay stacked over the recovery window. Present the
      // lightweight recovery modal before any potentially expensive full page render.
      WIS.UI.Dialog.close(byId("settings-dialog"));
      const status = getCatchUpStatus();
      const pending = status.pendingGameSeconds > 0;
      const paused = status.phase === "paused";
      handleOfflineCatchUpStatus(status);
      if (shouldPresentRecoveryBeforeStart(status)) openOfflineProgressDialog();
      const awaitingPaintOrPaused = status.awaitingStart === true || status.phase === "paused";
      if (awaitingPaintOrPaused) {
        markGlobalDirty();
        markPagesDirty();
      } else {
        render({ forceGlobal: true, forcePage: true });
      }
      timer.step("render");
      showNotice(!pending ? "存档已导入"
        : paused ? "存档已读取，离线结算保留为暂停状态，可在离线窗口重试"
        : "存档已读取，正在恢复离线进度", pending ? 6000 : 1400);
      if (!paused) notifyNewAchievements();
      timer.step("present");
      timer.finish();
    } catch (error) {
      if (!installed && (transaction !== importTransaction || transaction.committed)) return;
      const detail = error?.message || error;
      timer.step(stage);
      timer.finish();
      WIS.Core.Save.diagnose(`import-${stage}`, error);
      if (installed) {
        // Never roll back a committed state for a presentation failure.
        showNotice(`存档已导入，但界面更新失败：${detail}`, 6000);
      } else {
        offlineCompletedSummary = previousSummary;
        rollbackUIImportTransaction(transaction, switched ? "import-install-failed" : `import-${stage}-failed`);
        achievementPresentation.reset();
        if (transaction.rollbackError) showNotice("导入失败，原进度已恢复到内存，但存档恢复失败，存在未保存进度：" + (transaction.rollbackError.message || transaction.rollbackError), 6000);
        else if (switched) showNotice(`导入失败，存档未完成安装，原进度和待结算时间已保留：${detail}`, 6000);
        else if (stage === "read") showNotice(`导入失败，无法读取存档文件，原进度未改变：${detail}`, 6000);
        else showNotice(`导入失败，存档格式或内容无效，原进度未改变：${detail}`, 6000);
      }
    } finally {
      if (!importTransaction || importTransaction === transaction) importSave.pending = false;
      if (importTransaction === transaction && !transaction.committed)
        rollbackUIImportTransaction(transaction, "import-finalize");
      handleOfflineCatchUpStatus(getCatchUpStatus());
    }
  }

  async function resetGame() {
    if (importTransaction || importSave.pending) { showNotice("正在导入，请等待当前操作完成后再重置。", 4000); return false; }
    if (context.canPerformSavedAction?.() === false) return false;
    if (!window.confirm("确定要清空全部游戏进度和个性化设置吗？")) return;
    offlineCompletedSummary = null;
    if(session){
      try{await session.beginImport();await session.importPrepared({state:freshDefaultState(),offlineRecovery:null});achievementPresentation.reset();activePage="actions";activeCultivationPage="realms";markGlobalDirty();markPagesDirty();applyTheme();switchPage("actions");
        WIS.UI.Dialog.close(byId("settings-dialog"));
        showNotice(WIS.Core.Save.status().unsaved?"游戏已重置，存档副本尚未确认。":"游戏已重置");}
      catch(error){showNotice(error.message,6000);}return;
    }
    cancelCatchUp();
    runtime.setState(freshDefaultState());
    WIS.Meta.TreasureProgress.ensure(runtime.getState());
    context.completePlayerAction();
    achievementPresentation.reset();
    runtime.call("resetTransientAccumulators");
    markCostGroupsDirty();
    markAchievementsDirty();
    markGlobalDirty();
    markPagesDirty();
    setLastTickAt(Date.now());
    activePage = "actions";
    activeCultivationPage = "realms";
    WIS.Core.Save.remove();
    window.WIS_BOOT?.ready({mode:WIS.Core.Save.sessionPolicy().mode});
    applyTheme();
    switchPage("actions");
    render({ forceGlobal: true, forcePage: true });
    saveState();
    WIS.UI.Dialog.close(byId("settings-dialog"));
    showNotice("游戏已重置");
  }

  function showNotice(message, duration = 1400) {
    if (WIS.Core.Runtime.isProjection()) return;
    const notice = byId("notice");
    // A modal's top layer outranks document z-index. Keep the live region in
    // the active modal (outside inert content), then promote the manual popover.
    // Older engines without Popover still render it above that modal's contents.
    if (notice.showPopover && notice.matches(":popover-open")) notice.hidePopover();
    const modal = document.activeElement?.closest?.("dialog[open]") ||
      Array.from(document.querySelectorAll("dialog[open]")).slice(-1)[0];
    const host = modal || document.body;
    if (host && notice.parentElement !== host) host.appendChild(notice);
    notice.textContent = message;
    notice.showPopover?.();
    notice.classList.add("show");
    window.clearTimeout(noticeTimer);
    noticeTimer = window.setTimeout(() => {
      notice.classList.remove("show");
      if (notice.showPopover && notice.matches(":popover-open")) notice.hidePopover();
    }, duration);
  }

  function showAchievementNotice(names) {
    if (WIS.Core.Runtime.isProjection()) return;
    const batch = [...new Set(names.filter(Boolean))];
    if (batch.length === 0) return;
    achievementNoticeQueue.push(batch);
    if (achievementNoticeActive) return;

    const showNextAchievementNotice = () => {
      const nextBatch = achievementNoticeQueue.shift();
      if (!nextBatch) {
        achievementNoticeActive = false;
        return;
      }
      achievementNoticeActive = true;
      const notice = rawById("achievement-notice");
      rawById("achievement-notice-name").textContent = nextBatch.join("、");
      notice.classList.add("show");
      window.setTimeout(() => {
        notice.classList.remove("show");
        window.setTimeout(showNextAchievementNotice, 120);
      }, 2800);
    };
    showNextAchievementNotice();
  }

  function showScaleNotice(names) {
    if (WIS.Core.Runtime.isProjection()) return;
    const notice = byId("scale-notice");
    byId("scale-notice-name").textContent = names.join(" → ");
    notice.classList.add("show");
    window.clearTimeout(scaleNoticeTimer);
    scaleNoticeTimer = window.setTimeout(() => notice.classList.remove("show"), 2800);
  }

  function switchCultivationPage(pageName) {
    if (!WIS.Core.Registries.isCultivationActive(state,"immortal") || !["realms", "abilities"].includes(pageName)) return;
    if(pageName!==activeCultivationPage){runtime.call('cancelDeferredAction','route');cancelExplorationPreviewWorks();}
    activeCultivationPage = pageName;
    renderCultivationPage();
    structuralPages.add("cultivation");
    dirtyCostGroupPages.add("cultivation");
    runtime.call("renderImmediately", "cultivation");
  }

  function renderCultivationPage() {
    document.querySelectorAll("[data-cultivation-page]").forEach((button) => {
      const active = button.dataset.cultivationPage === activeCultivationPage;
      toggleClassIfChanged(button, "active", active);
      button.setAttribute("aria-selected", String(active));
    });
    toggleClassIfChanged(byId("immortal-realms-panel"), "active", activeCultivationPage === "realms");
    toggleClassIfChanged(byId("immortal-abilities-panel"), "active", activeCultivationPage === "abilities");
  }

  function switchPage(pageName, { deferRender = false } = {}) {
    if(pageName!==activePage){runtime.call('cancelDeferredAction','route');cancelExplorationPreviewWorks();}
    if (pageName === "upgrades" && !upgradesUnlocked()) {
      showNotice("达成「战力 1」后解锁强化");
      return;
    }
    if (pageName === "achievements" && !achievementsUnlocked()) {
      showNotice("获得战力后解锁成就");
      return;
    }
    if (pageName === "cultivation" && !cultivationUnlocked()) {
      showNotice("达成「爆墙」后解锁体系");
      return;
    }
    if (pageName === "treasures" && !treasuresUnlocked()) {
      showNotice("达成「爆屋」后解锁宝物");
      return;
    }
    if (pageName === "challenges" && !challengesUnlocked()) {
      showNotice("达成「爆楼」后解锁挑战");
      return;
    }
    if (pageName === "statistics" && !statisticsUnlocked()) {
      showNotice("游戏时间达到10 分钟后解锁统计");
      return;
    }

    if (pageName !== activePage) cancelExplorationHold();
    activePage = pageName;
    structuralPages.add(pageName);
    if (pageName === "achievements") ensureAchievementCards();
    if (pageName === "cultivation") ensureAdvancedRealmAbilityGroups();
    document.querySelectorAll(".nav-item").forEach((button) => {
      button.classList.toggle("active", button.dataset.page === pageName);
    });
    document.querySelectorAll(".page").forEach((page) => {
      page.classList.toggle("active", page.id === `${pageName}-page`);
    });
    if (deferRender) {
      markGlobalDirty();
      markPagesDirty(pageName);
    } else runtime.call("renderImmediately", pageName);
  }

  function updateNavigation() {
    const entries = [
      [document.querySelector('[data-page="upgrades"]'), upgradesUnlocked()],
      [document.querySelector('[data-page="cultivation"]'), cultivationUnlocked()],
      [document.querySelector('[data-page="treasures"]'), treasuresUnlocked()],
      [document.querySelector('[data-page="challenges"]'), challengesUnlocked()],
      [document.querySelector('[data-page="achievements"]'), achievementsUnlocked()],
      [document.querySelector('[data-page="statistics"]'), statisticsUnlocked()]
    ];

    entries.forEach(([button, unlocked]) => {
      setHiddenIfChanged(button, !unlocked);
    });
  }

  function updateOneTimeUpgrade(rowId, buttonId, purchased, affordable) {
    const row = byId(rowId);
    const button = byId(buttonId);
    toggleClassIfChanged(row, "purchased", purchased);
    setTextIfChanged(button, purchased ? "已升级" : "升级");
    setDisabledIfChanged(button, purchased || !affordable);
  }

  function updateOneTimeUnlock(rowId, buttonId, unlocked, affordable) {
    const row = byId(rowId);
    const button = byId(buttonId);
    toggleClassIfChanged(row, "purchased", unlocked);
    setTextIfChanged(button, unlocked ? "已解锁" : "解锁");
    setDisabledIfChanged(button, unlocked || !affordable);
  }

  function updateSortCost(rowId, cost, completed = false) {
    const row = byId(rowId);
    if (!row) return;
    row.dataset.sortCost = String(completed ? Number.MAX_SAFE_INTEGER : cost);
  }

  function markPagesDirty(pageNames = PAGE_NAMES) {
    if (WIS.Core.Runtime.isProjection()) return;
    const names = Array.isArray(pageNames) ? pageNames : [pageNames];
    names.forEach((pageName) => { dirtyPages.add(pageName); structuralPages.add(pageName); });
  }

  function markGlobalDirty() {
    if (WIS.Core.Runtime.isProjection()) return;
    globalDirty = true;
  }

  function markCurrentPageDirty() {
    if (WIS.Core.Runtime.isProjection()) return;
    dirtyPages.add(activePage);
  }

  function markCostGroupsDirty(pageNames = ["upgrades", "cultivation"]) {
    if (WIS.Core.Runtime.isProjection()) return;
    const names = Array.isArray(pageNames) ? pageNames : [pageNames];
    names.forEach((pageName) => {
      dirtyCostGroupPages.add(pageName);
      structuralPages.add(pageName);
      dirtyPages.add(pageName);
    });
  }

  function sortCostGroups() {
    if (!dirtyCostGroupPages.has(activePage)) return;
    WIS.UI.Cards.sortByCost(rawById(`${activePage}-page`));
    dirtyCostGroupPages.delete(activePage);
  }

  function markAchievementsDirty() {
    if (WIS.Core.Runtime.isProjection()) return;
    achievementsDirty = true;
    dirtyPages.add("achievements");
  }

  function ensureAchievementCards() {
    const container = rawById("achievement-list");
    if (achievementCardsCreated || container.children.length > 0) {
      achievementCardsCreated = true;
      return;
    }
    WIS.UI.Cards.renderAchievementCards(container, achievementDefinitions());
    achievementCardsCreated = true;
  }

  const advancedAbilityBindings = [];

  function registerAdvancedAbilityBinding(id, key, action) {
    advancedAbilityBindings.push({ id, key, action });
  }

  function bindCreatedAdvancedAbilityButtons() {
    advancedAbilityBindings.forEach(({ id, key, action }) => {
      const button = rawById(id);
      if (!button || button.dataset.lazyBound === "true") return;
      button.dataset.lazyBound = "true";
      bindHoldButton(id, () => session?session.withManual({kind:'immortal',key},action):recordManualProgress(manualImmortalAbilityHistory,key,action));
    });
  }

  function ensureAdvancedRealmAbilityGroups() {
    const container = rawById("advanced-realm-ability-groups");
    if (!container) return false;
    const requiredRealms = advancedRealmAbilityIndexesForLevel(state.advancedRealmLevel, ADVANCED_REALMS.length)
      .map((index) => ADVANCED_REALMS[index])
      .filter((realm) => !rawById(`${realm.slug}-abilities`));
    if (requiredRealms.length === 0) {
      bindCreatedAdvancedAbilityButtons();
      return false;
    }
    const markup = requiredRealms.map((realm) => {
      const index = ADVANCED_REALMS.indexOf(realm);
      const nextRealm = ADVANCED_REALMS[index + 1];
      const voidRefinementAbilities = realm.key === "voidRefinement" ? `
            <article class="item-row purchased" id="enhanced-minor-tribulation-ability" data-sort-cost="0">
              <div class="item-content"><h2>强化小天劫</h2><p>炼虚自带。沿用当前小天劫负荷门槛；探寻法力基础指数降至0.92，战力区域常驻指数降至0.99。触发时仅削弱本次探寻，最低指数为0.80。</p></div>
              <div class="purchase-control"><span id="enhanced-minor-tribulation-preview">等待炼虚</span><button class="primary-button" type="button" disabled>炼虚自带</button></div>
            </article>
            <article class="item-row" id="brahma-demon-art-ability" data-sort-cost="100000000000000">
              <div class="item-content"><h2>梵圣真魔功</h2><p>每秒获得健身最终来源300%的独立战力来源。</p></div>
              <div class="purchase-control"><span id="brahma-demon-art-preview">解锁后：基础来源 +0 战力/秒；当前实际：+0 战力/秒</span><small>消耗 1e14 法力</small><button id="unlock-brahma-demon-art" class="primary-button" type="button">解锁</button></div>
            </article>
            <article class="item-row" id="true-spirit-transformation-ability" data-sort-cost="50000000000000">
              <div class="item-content"><h2>真灵变</h2><p>可升5级，每级使全部法力获取增加0.6，本能力内部加算。</p></div>
              <div class="purchase-control"><span id="true-spirit-transformation-preview">当前：0/5级；法力获取 ×1.00</span><small id="true-spirit-transformation-cost">消耗 5e13 法力</small><button id="unlock-true-spirit-transformation" class="primary-button" type="button">升级</button></div>
            </article>
            <article class="item-row" id="silver-tadpole-script-ability" data-sort-cost="500000000000000">
              <div class="item-content"><h2>银蝌文</h2><p>使小天劫负荷门槛由150提高至1500，并使探寻法力在小天劫结算前 ^1.06。</p></div>
              <div class="purchase-control"><span id="silver-tadpole-script-preview">解锁后：小天劫门槛 150 → 1500；探寻法力 ^1.06</span><small>消耗 5e14 法力</small><button id="unlock-silver-tadpole-script" class="primary-button" type="button">解锁</button></div>
            </article>
            <article class="item-row" id="void-refining-to-qi-ability" data-sort-cost="800000000000000">
              <div class="item-content"><h2>炼虚为气</h2><p>使完整吐纳来源^1.06。</p></div>
              <div class="purchase-control"><span id="void-refining-to-qi-preview">解锁后：吐纳来源 ^1.06</span><small>消耗 8e14 法力</small><button id="unlock-void-refining-to-qi" class="primary-button" type="button">解锁</button></div>
            </article>
            <article class="item-row" id="immortal-realm-divine-ability" data-sort-cost="1200000000000000">
              <div class="item-content"><h2>仙界神通</h2><p>根据当前 J提供独立吐纳来源倍率。</p></div>
              <div class="purchase-control"><span id="immortal-realm-divine-preview">解锁后：吐纳法力获取 ×1</span><small>消耗 1.2e15 法力</small><button id="unlock-immortal-realm-divine" class="primary-button" type="button">解锁</button></div>
            </article>
            <article class="item-row" id="spirit-refining-art-ability" data-sort-cost="2000000000000000">
              <div class="item-content"><h2>炼神术</h2><p>使当前法力提供的 J 来源额外 ^1.06。</p></div>
              <div class="purchase-control"><span id="spirit-refining-art-preview">解锁后：法力 J 来源 ^1.06</span><small>消耗 2e15 法力</small><button id="unlock-spirit-refining-art" class="primary-button" type="button">解锁</button></div>
            </article>` : "";
      const bodyIntegrationAbilities = realm.key === "bodyIntegration" ? `
            <article class="item-row" id="perfected-technique-ability" data-sort-cost="${PERFECTED_TECHNIQUE_COST}"><div class="item-content"><h2>功法大成</h2><p>使周天最终比例 ×1.5。</p></div><div class="purchase-control"><span id="perfected-technique-preview">解锁后：周天比例 ×1.5</span><small>消耗 ${formatCost(PERFECTED_TECHNIQUE_COST)} 法力</small><button id="unlock-perfected-technique" class="primary-button" type="button">解锁</button></div></article>
            <article class="item-row" id="heaven-earth-aura-ability" data-sort-cost="${HEAVEN_EARTH_AURA_COST}"><div class="item-content"><h2>天地元气</h2><p>使吐纳 J 曲线指数 +0.25。</p></div><div class="purchase-control"><span id="heaven-earth-aura-preview">解锁后：吐纳 J 曲线指数 +0.25</span><small>消耗 ${formatCost(HEAVEN_EARTH_AURA_COST)} 法力</small><button id="unlock-heaven-earth-aura" class="primary-button" type="button">解锁</button></div></article>
            <article class="item-row" id="divine-ability-mastery-ability" data-sort-cost="${DIVINE_ABILITY_MASTERY_COST}"><div class="item-content"><h2>神通通神</h2><p>使全部法力获取 ×2.5。</p></div><div class="purchase-control"><span id="divine-ability-mastery-preview">解锁后：全部法力 ×2.5</span><small>消耗 ${formatCost(DIVINE_ABILITY_MASTERY_COST)} 法力</small><button id="unlock-divine-ability-mastery" class="primary-button" type="button">解锁</button></div></article>
            <article class="item-row" id="dual-infant-unity-ability" data-sort-cost="${DUAL_INFANT_UNITY_COST}"><div class="item-content"><h2>双婴合一</h2><p>使周天法力来源 ^1.08。</p></div><div class="purchase-control"><span id="dual-infant-unity-preview">解锁后：周天法力来源 ^1.08</span><small>消耗 ${formatCost(DUAL_INFANT_UNITY_COST)} 法力</small><button id="unlock-dual-infant-unity" class="primary-button" type="button">解锁</button></div></article>
            <article class="item-row" id="aura-into-body-ability" data-sort-cost="${AURA_INTO_BODY_COST}"><div class="item-content"><h2>元气入体</h2><p>使健身 J 来源 ×20，并提高40级健身上限。</p></div><div class="purchase-control"><span id="aura-into-body-preview">解锁后：健身 J ×20；健身上限 +40</span><small>消耗 ${formatCost(AURA_INTO_BODY_COST)} 法力</small><button id="unlock-aura-into-body" class="primary-button" type="button">解锁</button></div></article>
            <article class="item-row" id="external-incarnation-ability" data-sort-cost="${EXTERNAL_INCARNATION_COST}"><div class="item-content"><h2>身外化身</h2><p>使梵圣真魔功的独立战力来源 ×5。</p></div><div class="purchase-control"><span id="external-incarnation-preview">解锁后：梵圣真魔功 ×5</span><small>消耗 ${formatCost(EXTERNAL_INCARNATION_COST)} 法力</small><button id="unlock-external-incarnation" class="primary-button" type="button">解锁</button></div></article>
            <article class="item-row" id="demon-realm-journey-ability" data-sort-cost="${DEMON_REALM_JOURNEY_COST}"><div class="item-content"><h2>魔界之游</h2><p>使普通探寻法力来源 ×5，并使仙道宝物进度获取 ×3。</p></div><div class="purchase-control"><span id="demon-realm-journey-preview">解锁后：普通探寻 ×5；仙道宝物进度获取 ×3</span><small>消耗 ${formatCost(DEMON_REALM_JOURNEY_COST)} 法力</small><button id="unlock-demon-realm-journey" class="primary-button" type="button">解锁</button></div></article>
            <article class="item-row" id="return-to-origin-ability" data-sort-cost="${RETURN_TO_ORIGIN_COST}"><div class="item-content"><h2>返本归元</h2><p>使 J 区域结果 ^1.02。</p></div><div class="purchase-control"><span id="return-to-origin-preview">解锁后：J 区域 ^1.02</span><small>消耗 ${formatCost(RETURN_TO_ORIGIN_COST)} 法力</small><button id="unlock-return-to-origin" class="primary-button" type="button">解锁</button></div></article>` : "";
      const mahayanaAbilities = realm.key === "mahayana" ? `
            <article class="item-row" id="natal-magic-treasure-ability" data-sort-cost="${NATAL_MAGIC_TREASURE_COST}"><div class="item-content"><h2>本命法宝</h2><p>将法宝法力曲线的前期边际由0.65提高至0.80，并随法力提高平滑衰减至后期边际0.76。</p></div><div class="purchase-control"><span id="natal-magic-treasure-preview">解锁后：前期边际 ^0.80，平滑衰减至 ^0.76</span><small>消耗 ${formatCost(NATAL_MAGIC_TREASURE_COST)} 法力</small><button id="unlock-natal-magic-treasure" class="primary-button" type="button">解锁</button></div></article>
            <article class="item-row" id="perfected-technique-completion-ability" data-sort-cost="${PERFECTED_TECHNIQUE_COMPLETION_COST}"><div class="item-content"><h2>功法圆满</h2><p>使周天最终比例 ×1.5。</p></div><div class="purchase-control"><span id="perfected-technique-completion-preview">解锁后：周天比例 ×1.5</span><small>消耗 ${formatCost(PERFECTED_TECHNIQUE_COMPLETION_COST)} 法力</small><button id="unlock-perfected-technique-completion" class="primary-button" type="button">解锁</button></div></article>
            <article class="item-row" id="roam-spirit-world-ability" data-sort-cost="${ROAM_SPIRIT_WORLD_COST}"><div class="item-content"><h2>纵横灵界</h2><p>每秒获得当前一次完整探寻收益的0.02%，包括法力、有效探寻量与宝物判定，不消耗战力。</p></div><div class="purchase-control"><span id="roam-spirit-world-preview">解锁后：每5000秒等效完成1次当前探寻</span><small>消耗 ${formatCost(ROAM_SPIRIT_WORLD_COST)} 法力</small><button id="unlock-roam-spirit-world" class="primary-button" type="button">解锁</button></div></article>
            <article class="item-row" id="descend-realm-ability" data-sort-cost="${DESCEND_REALM_COST}"><div class="item-content"><h2>降界</h2><p>根据当前战力提高仙道宝物进度获取，最高 ×10。</p></div><div class="purchase-control"><span id="descend-realm-preview">解锁后：仙道宝物进度获取随战力提高</span><small>消耗 ${formatCost(DESCEND_REALM_COST)} 法力</small><button id="unlock-descend-realm" class="primary-button" type="button">解锁</button></div></article>
            <article class="item-row" id="mystic-heavenly-treasure-ability" data-sort-cost="${MYSTIC_HEAVENLY_TREASURE_COSTS[0]}"><div class="item-content"><h2>玄天灵宝</h2><p>可升3级，依次解锁永久烙印：仙道·幻天镜、仙道·玄天圣树、仙道·玄天斩灵剑。</p></div><div class="purchase-control"><span id="mystic-heavenly-treasure-level">当前：0/3级</span><small id="mystic-heavenly-treasure-cost">消耗 ${formatCost(MYSTIC_HEAVENLY_TREASURE_COSTS[0])} 法力</small><button id="buy-mystic-heavenly-treasure" class="primary-button" type="button">升级</button></div></article>
            <article class="item-row" id="nascent-soul-completion-ability" data-sort-cost="${NASCENT_SOUL_COMPLETION_COST}"><div class="item-content"><h2>元婴大成</h2><p>使周天法力来源额外 ^1.08。</p></div><div class="purchase-control"><span id="nascent-soul-completion-preview">解锁后：周天法力来源 ^1.08</span><small>消耗 ${formatCost(NASCENT_SOUL_COMPLETION_COST)} 法力</small><button id="unlock-nascent-soul-completion" class="primary-button" type="button">解锁</button></div></article>
            <article class="item-row" id="spirit-travel-void-ability" data-sort-cost="${SPIRIT_TRAVEL_VOID_COST}"><div class="item-content"><h2>神游太虚</h2><p>将强化小天劫负荷门槛由1500提高至150000。</p></div><div class="purchase-control"><span id="spirit-travel-void-preview">解锁后：强化小天劫门槛 1500 → 150000</span><small>消耗 ${formatCost(SPIRIT_TRAVEL_VOID_COST)} 法力</small><button id="unlock-spirit-travel-void" class="primary-button" type="button">解锁</button></div></article>
            <article class="item-row" id="golden-seal-script-ability" data-sort-cost="${GOLDEN_SEAL_SCRIPT_COST}"><div class="item-content"><h2>金篆文</h2><p>使法力区域获取 ×8。</p></div><div class="purchase-control"><span id="golden-seal-script-preview">解锁后：法力区域 ×8</span><small>消耗 ${formatCost(GOLDEN_SEAL_SCRIPT_COST)} 法力</small><button id="unlock-golden-seal-script" class="primary-button" type="button">解锁</button></div></article>` : "";
      const trueImmortalAbilities = realm.key === "trueImmortal" ? `
            <article class="item-row purchased" id="ascend-immortal-world-ability" data-sort-cost="0"><div class="item-content"><h2>飞升仙界</h2><p>真仙自带。小天劫完全失效并清空负荷；仙道宝物进度获取 ×3。</p></div><div class="purchase-control"><span id="ascend-immortal-world-preview">等待真仙</span><button class="primary-button" type="button" disabled>真仙自带</button></div></article>
            <article class="item-row" id="immortal-spirit-power-ability" data-sort-cost="0"><div class="item-content"><h2>仙灵力</h2><p>根据当前法力自动获得仙灵力，不消耗法力。</p></div><div class="purchase-control"><span id="immortal-spirit-power-preview">等待真仙</span><small>费用：免费</small><button id="immortal-spirit-power-state" class="primary-button" type="button" disabled>等待真仙</button></div></article>
            <article class="item-row" id="undying-primordial-spirit-ability" data-sort-cost="${UNDYING_PRIMORDIAL_SPIRIT_COST}"><div class="item-content"><h2>不灭元神</h2><p>使周天法力来源额外 ^1.03。</p></div><div class="purchase-control"><span id="undying-primordial-spirit-preview">解锁后：周天法力来源 ^1.03</span><small>消耗 ${formatCost(UNDYING_PRIMORDIAL_SPIRIT_COST)} 仙灵力</small><button id="unlock-undying-primordial-spirit" class="primary-button" type="button">解锁</button></div></article>
            <article class="item-row" id="immortal-aperture-ability" data-sort-cost="${IMMORTAL_POWER_CONFIG.immortalAperture.baseCost}"><div class="item-content"><h2>仙窍</h2><p>可升36级；每级使仙灵力 ×1.10，每6级额外 ×1.25。</p></div><div class="purchase-control"><span id="immortal-aperture-level">当前：0/36级</span><small id="immortal-aperture-cost">消耗 ${formatCost(IMMORTAL_POWER_CONFIG.immortalAperture.baseCost)} 仙灵力</small><button id="buy-immortal-aperture" class="primary-button" type="button">升级</button></div></article>
            <article class="item-row" id="xuan-immortal-body-ability" data-sort-cost="${XUAN_IMMORTAL_BODY_COST}"><div class="item-content"><h2>玄仙之躯</h2><p>使梵圣真魔功最终独立来源 ^1.40。</p></div><div class="purchase-control"><span id="xuan-immortal-body-preview">解锁后：梵圣真魔功 ^1.40</span><small>消耗 ${formatCost(XUAN_IMMORTAL_BODY_COST)} 仙灵力</small><button id="unlock-xuan-immortal-body" class="primary-button" type="button">解锁</button></div></article>
            <article class="item-row" id="law-ability" data-sort-cost="${LAW_COST}"><div class="item-content"><h2>法则</h2><p>当前法力越多，法则对仙灵力获取的加成越高。法力极高时，加成的增长指数逐渐接近 0.80。法则之丝与法则亲和可加强此效果。</p></div><div class="purchase-control"><span id="law-preview">解锁后：根据法力提高仙灵力</span><small>消耗 ${formatCost(LAW_COST)} 仙灵力</small><button id="unlock-law" class="primary-button" type="button">解锁</button></div></article>` : "";
      const goldenImmortalAbilities = realm.key === "goldenImmortal" ? `
            <article class="item-row" id="immortal-aperture-ii-ability" data-sort-cost="${ADVANCED_IMMORTAL_ABILITY_COSTS.immortalApertureII}"><div class="item-content"><h2>仙窍Ⅱ</h2><p>将仙窍等级上限由36提高至60。</p></div><div class="purchase-control"><span>仙窍上限 36 → 60</span><small>消耗 ${formatCost(ADVANCED_IMMORTAL_ABILITY_COSTS.immortalApertureII)} 仙灵力</small><button id="unlock-immortal-aperture-ii" class="primary-button" type="button">解锁</button></div></article>
            <article class="item-row" id="spirit-domain-ability" data-sort-cost="${ADVANCED_IMMORTAL_ABILITY_COSTS.spiritDomain}"><div class="item-content"><h2>灵域</h2><p>根据当前仙灵力形成独立J来源，正常经过J区域结算。</p></div><div class="purchase-control"><span id="spirit-domain-preview">解锁后：独立来源 +0 J/秒</span><small>消耗 ${formatCost(ADVANCED_IMMORTAL_ABILITY_COSTS.spiritDomain)} 仙灵力</small><button id="unlock-spirit-domain" class="primary-button" type="button">解锁</button></div></article>
            <article class="item-row" id="threads-of-law-ability" data-sort-cost="${ADVANCED_IMMORTAL_ABILITY_COSTS.threadsOfLaw}"><div class="item-content"><h2>法则之丝</h2><p>使法则原始指数 ×1.10（2.00 → 2.20），实际指数仍按法力动态衰减。</p></div><div class="purchase-control"><span>法则原始指数 ×1.10</span><small>消耗 ${formatCost(ADVANCED_IMMORTAL_ABILITY_COSTS.threadsOfLaw)} 仙灵力</small><button id="unlock-threads-of-law" class="primary-button" type="button">解锁</button></div></article>
            <article class="item-row" id="immortal-aperture-iii-ability" data-sort-cost="${ADVANCED_IMMORTAL_ABILITY_COSTS.immortalApertureIII}"><div class="item-content"><h2>仙窍Ⅲ</h2><p>拥有仙窍Ⅱ后，将仙窍等级上限由60提高至84。</p></div><div class="purchase-control"><span>仙窍上限 60 → 84</span><small>消耗 ${formatCost(ADVANCED_IMMORTAL_ABILITY_COSTS.immortalApertureIII)} 仙灵力</small><button id="unlock-immortal-aperture-iii" class="primary-button" type="button">解锁</button></div></article>
            <article class="item-row" id="spirit-capture-return-ability" data-sort-cost="${ADVANCED_IMMORTAL_ABILITY_COSTS.spiritCaptureReturn}"><div class="item-content"><h2>摄灵返源</h2><p>根据当前仙灵力提供×1～×3仙灵力倍率。</p></div><div class="purchase-control"><span id="spirit-capture-return-preview">解锁后：仙灵力 ×1.000</span><small>消耗 ${formatCost(ADVANCED_IMMORTAL_ABILITY_COSTS.spiritCaptureReturn)} 仙灵力</small><button id="unlock-spirit-capture-return" class="primary-button" type="button">解锁</button></div></article>
            <article class="item-row" id="indestructible-dharma-body-ability" data-sort-cost="${ADVANCED_IMMORTAL_ABILITY_COSTS.indestructibleDharmaBody}"><div class="item-content"><h2>法体不灭</h2><p>仅使梵圣真魔功独立来源 ^1.55。</p></div><div class="purchase-control"><span>梵圣真魔功来源 ^1.55</span><small>消耗 ${formatCost(ADVANCED_IMMORTAL_ABILITY_COSTS.indestructibleDharmaBody)} 仙灵力</small><button id="unlock-indestructible-dharma-body" class="primary-button" type="button">解锁</button></div></article>
            <article class="item-row" id="five-elements-treasure-ability" data-sort-cost="${ADVANCED_IMMORTAL_ABILITY_COSTS.fiveElementsTreasure}"><div class="item-content"><h2>五行至宝</h2><p>解锁对应能力后，实际获取仙灵力期间积累进度，达到需求获得宝物。</p></div><div class="purchase-control"><span>基础进度 1/有效秒；初始需求 50</span><small>消耗 ${formatCost(ADVANCED_IMMORTAL_ABILITY_COSTS.fiveElementsTreasure)} 仙灵力</small><button id="unlock-five-elements-treasure" class="primary-button" type="button">解锁</button></div></article>
            <article class="item-row" id="immortal-aperture-iv-ability" data-sort-cost="${ADVANCED_IMMORTAL_ABILITY_COSTS.immortalApertureIV}"><div class="item-content"><h2>仙窍Ⅳ</h2><p>拥有仙窍Ⅲ后，将仙窍等级上限由84提高至108。</p></div><div class="purchase-control"><span>仙窍上限 84 → 108</span><small>消耗 ${formatCost(ADVANCED_IMMORTAL_ABILITY_COSTS.immortalApertureIV)} 仙灵力</small><button id="unlock-immortal-aperture-iv" class="primary-button" type="button">解锁</button></div></article>` : "";
      const taiyiAbilities = realm.key === "taiyi" ? `
            <article class="item-row" id="immortal-aperture-v-ability" data-sort-cost="${ADVANCED_IMMORTAL_ABILITY_COSTS.immortalApertureV}"><div class="item-content"><h2>仙窍Ⅴ</h2><p>拥有仙窍Ⅳ后，将仙窍等级上限由108提高至192，并启用109级后的新收益与费用曲线。</p></div><div class="purchase-control"><span>仙窍上限 108 → 192</span><small>消耗 ${formatCost(ADVANCED_IMMORTAL_ABILITY_COSTS.immortalApertureV)} 仙灵力</small><button id="unlock-immortal-aperture-v" class="primary-button" type="button">解锁</button></div></article>
            <article class="item-row" id="law-affinity-ability" data-sort-cost="${ADVANCED_IMMORTAL_ABILITY_COSTS.lawAffinity}"><div class="item-content"><h2>法则亲和</h2><p>拥有法则之丝后，再使法则原始指数 ×1.10；合计为2.42，实际指数仍动态衰减。</p></div><div class="purchase-control"><span>法则原始指数再次 ×1.10</span><small>消耗 ${formatCost(ADVANCED_IMMORTAL_ABILITY_COSTS.lawAffinity)} 仙灵力</small><button id="unlock-law-affinity" class="primary-button" type="button">解锁</button></div></article>
            <article class="item-row" id="flawless-jade-body-ability" data-sort-cost="${ADVANCED_IMMORTAL_ABILITY_COSTS.flawlessJadeBody}"><div class="item-content"><h2>无瑕玉体</h2><p>削弱天人五衰50%。</p></div><div class="purchase-control"><span id="flawless-jade-body-preview">五衰损失减半</span><small>消耗 ${formatCost(ADVANCED_IMMORTAL_ABILITY_COSTS.flawlessJadeBody)} 仙灵力</small><button id="unlock-flawless-jade-body" class="primary-button" type="button">解锁</button></div></article>
            <article class="item-row" id="spirit-domain-world-transformation-ability" data-sort-cost="${ADVANCED_IMMORTAL_ABILITY_COSTS.spiritDomainWorldTransformation}"><div class="item-content"><h2>灵域化界</h2><p>拥有灵域后，使灵域独立J来源 ×100。</p></div><div class="purchase-control"><span>灵域来源 ×100</span><small>消耗 ${formatCost(ADVANCED_IMMORTAL_ABILITY_COSTS.spiritDomainWorldTransformation)} 仙灵力</small><button id="unlock-spirit-domain-world-transformation" class="primary-button" type="button">解锁</button></div></article>
            <article class="item-row" id="immortal-aperture-vi-ability" data-sort-cost="${ADVANCED_IMMORTAL_ABILITY_COSTS.immortalApertureVI}"><div class="item-content"><h2>仙窍Ⅵ</h2><p>拥有仙窍Ⅴ后，将仙窍等级上限由192提高至276。</p></div><div class="purchase-control"><span>仙窍上限 192 → 276</span><small>消耗 ${formatCost(ADVANCED_IMMORTAL_ABILITY_COSTS.immortalApertureVI)} 仙灵力</small><button id="unlock-immortal-aperture-vi" class="primary-button" type="button">解锁</button></div></article>
            <article class="item-row" id="soul-qualitative-change-ability" data-sort-cost="${ADVANCED_IMMORTAL_ABILITY_COSTS.soulQualitativeChange}"><div class="item-content"><h2>神魂质变</h2><p>当前仙灵力越多，吐纳收益越高。持有 1e16 仙灵力时，吐纳收益翻倍。周天也会继承这次提升。</p></div><div class="purchase-control"><span id="soul-qualitative-change-preview">吐纳来源 ×1.000</span><small>消耗 ${formatCost(ADVANCED_IMMORTAL_ABILITY_COSTS.soulQualitativeChange)} 仙灵力</small><button id="unlock-soul-qualitative-change" class="primary-button" type="button">解锁</button></div></article>
            <article class="item-row" id="immortal-aperture-vii-ability" data-sort-cost="${ADVANCED_IMMORTAL_ABILITY_COSTS.immortalApertureVII}"><div class="item-content"><h2>仙窍Ⅶ</h2><p>拥有仙窍Ⅵ后，将仙窍等级上限由276提高至360。</p></div><div class="purchase-control"><span>仙窍上限 276 → 360</span><small>消耗 ${formatCost(ADVANCED_IMMORTAL_ABILITY_COSTS.immortalApertureVII)} 仙灵力</small><button id="unlock-immortal-aperture-vii" class="primary-button" type="button">解锁</button></div></article>` : "";
      const daluoAbilities = realm.key === "daluo" ? `
            <article class="item-row" id="trinity-ability" data-sort-cost="${ADVANCED_IMMORTAL_ABILITY_COSTS.trinity}"><div class="item-content"><h2>三位一体</h2><p>根据当前 J 提高仙灵力获取。</p></div><div class="purchase-control"><span id="trinity-preview">解锁后：仙灵力 ×1.000</span><small>消耗 ${formatCost(ADVANCED_IMMORTAL_ABILITY_COSTS.trinity)} 仙灵力</small><button id="unlock-trinity" class="primary-button" type="button">解锁</button></div></article>
            <article class="item-row" id="unity-with-dao-ability" data-sort-cost="${ADVANCED_IMMORTAL_ABILITY_COSTS.unityWithDao}"><div class="item-content"><h2>与道合真</h2><p>根据当前仙灵力提供渐近 ^1.025 的仙灵力区域指数。</p></div><div class="purchase-control"><span id="unity-with-dao-preview">解锁后：仙灵力区域 ^1.000</span><small>消耗 ${formatCost(ADVANCED_IMMORTAL_ABILITY_COSTS.unityWithDao)} 仙灵力</small><button id="unlock-unity-with-dao" class="primary-button" type="button">解锁</button></div></article>
            <article class="item-row" id="law-origin-ability" data-sort-cost="${ADVANCED_IMMORTAL_ABILITY_COSTS.lawOrigin}"><div class="item-content"><h2>法则本源</h2><p>不改变法则动态指数；使最终法则倍率 ^1.20。</p></div><div class="purchase-control"><span id="law-origin-preview">解锁后：最终法则倍率 ^1.20</span><small>消耗 ${formatCost(ADVANCED_IMMORTAL_ABILITY_COSTS.lawOrigin)} 仙灵力</small><button id="unlock-law-origin" class="primary-button" type="button">解锁</button></div></article>
            <article class="item-row" id="law-crystal-filament-ability" data-sort-cost="${ADVANCED_IMMORTAL_ABILITY_COSTS.lawCrystalFilament}"><div class="item-content"><h2>法则晶丝</h2><p>法则倍率越高，对战力获取的提升越强，战力区域指数逐渐接近 1.20。</p></div><div class="purchase-control"><span id="law-crystal-filament-preview">当前法则倍率 ×1；解锁后战力区域 ^1.00000；渐近上限 ^1.20</span><small>消耗 ${formatCost(ADVANCED_IMMORTAL_ABILITY_COSTS.lawCrystalFilament)} 仙灵力</small><button id="unlock-law-crystal-filament" class="primary-button" type="button">解锁</button></div></article>
            <article class="item-row" id="sever-three-corpses-ability" data-sort-cost="${ADVANCED_IMMORTAL_ABILITY_COSTS.severThreeCorpses}"><div class="item-content"><h2>斩三尸</h2><p>首次购买永久解锁斩恶尸、斩善尸、斩自我尸挑战。</p></div><div class="purchase-control"><span>永久开放斩三尸挑战链</span><small>消耗 ${formatCost(ADVANCED_IMMORTAL_ABILITY_COSTS.severThreeCorpses)} 仙灵力</small><button id="unlock-sever-three-corpses" class="primary-button" type="button">解锁</button></div></article>
            <article class="item-row" id="ultimate-immortal-aperture-ability" data-sort-cost="${ADVANCED_IMMORTAL_ABILITY_COSTS.ultimateImmortalAperture}"><div class="item-content"><h2>终极仙窍</h2><p>拥有仙窍Ⅶ后，将仙窍上限由360提高至1800。</p></div><div class="purchase-control"><span>仙窍上限 360 → 1800</span><small>消耗 ${formatCost(ADVANCED_IMMORTAL_ABILITY_COSTS.ultimateImmortalAperture)} 仙灵力</small><button id="unlock-ultimate-immortal-aperture" class="primary-button" type="button">解锁</button></div></article>` : "";
      return `
        <details class="upgrade-group" id="${realm.slug}-abilities" hidden>
          <summary>
            <span><b>${realm.name}</b><small>${realm.key === "voidRefinement" ? `${nextRealm.name}瓶颈、强化小天劫、梵圣真魔功、真灵变、银蝌文、炼虚为气、仙界神通、炼神术` : realm.key === "bodyIntegration" ? `${nextRealm.name}瓶颈、功法大成、天地元气、神通通神、双婴合一、元气入体、身外化身、魔界之游、返本归元` : realm.key === "mahayana" ? `${nextRealm.name}瓶颈、本命法宝、功法圆满、纵横灵界、降界、玄天灵宝、元婴大成、神游太虚、金篆文` : realm.key === "trueImmortal" ? `天人三衰、飞升仙界、仙灵力、不灭元神、仙窍、玄仙之躯、法则` : realm.key === "goldenImmortal" ? `天人五衰、仙窍Ⅱ～Ⅳ、灵域、法则之丝、摄灵返源、法体不灭、五行至宝` : realm.key === "taiyi" ? `天人五衰、仙窍Ⅴ～Ⅶ、法则亲和、无瑕玉体、灵域化界、神魂质变` : realm.key === "daluo" ? `天人五衰、三位一体、与道合真、法则本源、法则晶丝、斩三尸、终极仙窍` : `${nextRealm.name}瓶颈`}</small></span>
          </summary>
          <div class="item-list" data-sort-by-cost>
            <article class="item-row purchased" id="${realm.slug}-bottleneck-ability" data-sort-cost="0">
              <div class="item-content">
                <h2>${realm.key === "trueImmortal" ? "天人三衰" : ["goldenImmortal", "taiyi", "daluo"].includes(realm.key) ? "天人五衰" : `${nextRealm.name}瓶颈`}</h2>
                <p>${realm.key === "trueImmortal" ? `根据当前仙灵力与${nextRealm.name}需求的进度，以不同动态指数压制法力、J与战力。突破金仙后由天人五衰接管。` : ["goldenImmortal", "taiyi"].includes(realm.key) ? `境界自动生效、无价格；已取代天人三衰，以统一指数压制法力、J、战力、宝物收益倍率与挑战奖励倍率。` : realm.key === "daluo" ? `境界自动生效、无价格；延续太乙终点指数 ^0.65，统一压制相关资源与倍率，突破道祖后完全取消。` : `法力越接近当前${nextRealm.name}实际需求，法力获取下降越快；突破${nextRealm.name}后解除。`}</p>
              </div>
              <div class="purchase-control">
                <span id="${realm.slug}-bottleneck-preview">当前法力获取 ×1.00</span>
                <small id="${nextRealm.slug}-bottleneck-point">拐点：当前${nextRealm.name}实际需求</small>
                <button id="${realm.slug}-bottleneck-state" class="primary-button" type="button" disabled>已生效</button>
              </div>
            </article>
            ${voidRefinementAbilities}
            ${bodyIntegrationAbilities}
            ${mahayanaAbilities}
            ${trueImmortalAbilities}
            ${goldenImmortalAbilities}
            ${taiyiAbilities}
            ${daluoAbilities}
          </div>
        </details>
      `;
    }).join("");
    const template = document.createElement("template");
    template.innerHTML = markup;
    container.appendChild(template.content);
    const spiritTransformationGroup = rawById("spirit-transformation-abilities");
    if (spiritTransformationGroup?.nextElementSibling !== container) {
      container.parentElement.insertBefore(spiritTransformationGroup, container);
    }
    markCostGroupsDirty("cultivation");
    bindCreatedAdvancedAbilityButtons();
    return true;
  }

  function renderAchievements() {
    if (!achievementsDirty) return;
    ensureAchievementCards();
    const achievements = achievementDefinitions();
    const unlockedCount = achievements.filter((achievement) => achievement.completed).length;
    achievements.forEach((achievement) => {
      const card = byId(`achievement-${achievement.key}`);
      card.classList.toggle("completed", achievement.completed);
      card.querySelector(".achievement-state").textContent = achievement.completed ? "已达成" : "未达成";
      setTextIfChanged(card.querySelector(".achievement-reward strong"),achievement.reward);
      card.hidden = state.hideUnlockedAchievements && achievement.completed;
    });
    WIS.UI.Cards.updateCatalogGroupCounts(byId("achievement-list"),"成就");
    byId("achievement-unlocked-count").textContent = String(unlockedCount);
    byId("achievement-total-count").textContent = String(achievements.length);
    const filterButton = byId("toggle-achievement-filter");
    filterButton.textContent = state.hideUnlockedAchievements ? "显示全部成就" : "隐藏已解锁成就";
    filterButton.setAttribute("aria-pressed", String(state.hideUnlockedAchievements));
    achievementsDirty = false;
  }

  function renderChallenge(challengeKey, idPrefix) {
    const challenge = CHALLENGE_DEFINITIONS[challengeKey];
    const completed = challengeCompletionCount(challengeKey);
    const finished = completed >= challenge.maxCompletions;
    const active = state.activeChallenge === challengeKey;
    const nextLimit = WIS.Meta.Challenges.activeLimit(state, challengeKey, { preview: true });
    const nextSourceExponent = challenge.sourceExponents?.[Math.min(completed, (challenge.sourceExponents?.length ?? 1) - 1)];
    const rewardExponent = challengeRewardExponent(challengeKey);
    const button = byId(`toggle-${idPrefix}`);
    const card = byId(`${idPrefix}-challenge`);

    card.hidden = !WIS.Meta.Challenges.challengeVisible(challengeKey);
    if (card.hidden) return;

    if (challengeKey === "qiRefiningHundredThousandYears") {
      const currentLayer = Math.max(1, state.currentQiLayer);
      const recordedBest = Math.max(0, state.bestQiLayer);
      const projectedBest = active ? Math.max(recordedBest, currentLayer) : recordedBest;
      byId(`${idPrefix}-progress`).textContent = `历史最高：炼气${format(recordedBest, 0)}层${finished ? "（目标已达成）" : ""}`;
      byId(`${idPrefix}-limit`).hidden = !active;
      byId(`${idPrefix}-limit`).textContent = active
        ? `本轮炼气${format(currentLayer, 0)}层；下一层要求 ${format(qiLayerRequirement(currentLayer + 1))} 法力`
        : "";
      byId(`${idPrefix}-reward`).textContent = active
        ? `若现在退出，永久吐纳法力倍率 ×${format(qiChallengeReward(projectedBest))}`
        : `退出按最高层结算，永久吐纳法力倍率 ×${format(qiChallengeReward(recordedBest))}`;
      button.textContent = active ? "退出挑战" : finished ? "重复挑战（可刷新最高层）" : "开启挑战";
      button.disabled = state.activeChallenge !== null && !active;
      return;
    }

    const completedDisplay = finished && !active;

    byId(`${idPrefix}-progress`).textContent = `完成：${completed}/${challenge.maxCompletions}次`;
    const target = byId(`${idPrefix}-target`);
    if (target) {
      const targetScale = challenge.targetAdvancedRealmLevel
        ? ADVANCED_REALMS[challenge.targetAdvancedRealmLevel - 1]?.name || "指定境界"
        : SCALE_THRESHOLDS[challengeRequiredScaleIndex(challengeKey)].name;
      target.textContent = completedDisplay
        ? "全部目标已完成，可重复挑战"
        : challenge.requiresJAndPower
          ? `${active ? "本次" : "下次"}目标：J与战力均达到${targetScale}`
          : `${active ? "本次" : "下次"}目标：达到${targetScale}`;
    }
    if (challengeKey === "fiveMisfortunes") {
      const targetScale = SCALE_THRESHOLDS[challengeRequiredScaleIndex(challengeKey)].name;
      byId(`${idPrefix}-limit`).textContent = completedDisplay
        ? "全部挑战已完成"
        : `本次无法选择体系；要求达到${targetScale}`;
    } else if (challengeKey === "severEvilCorpse") {
      const minimumExponent = challenge.minimumDynamicExponent;
      const resourceExponents = [
        ["J", "joules"],
        ["战力", "power"],
        ["法力", "mana"],
        ["仙灵力", "immortalPower"]
      ].map(([name, resourceKey]) => {
        const rawExponent = WIS.Meta.Challenges.evilCorpseRawLimitExponent(state, resourceKey);
        const actualExponent = WIS.Meta.Challenges.evilCorpseAdjustedLimitExponent(state, resourceKey);
        return `${name}：原始 ^${rawExponent.toFixed(5)} → 后期下限 ^${minimumExponent.toFixed(5)} → 实际 ^${actualExponent.toFixed(5)}`;
      });
      byId(`${idPrefix}-limit`).textContent = `${active ? "当前" : "按当前资源预览"}：${resourceExponents.join("；")}`;
    } else if (challengeKey === "solarPower") {
      const jExponent = WIS.Meta.Challenges.solarPowerLimitExponent(state, "joules");
      const powerExponent = WIS.Meta.Challenges.solarPowerLimitExponent(state, "power");
      byId(`${idPrefix}-limit`).textContent = active
        ? `当前：J获取 ^${jExponent.toFixed(5)}；战力获取 ^${powerExponent.toFixed(5)}；同时受到福、禄、寿初级挑战限制`
        : "限制：对方资源越高，自身最终获取指数越低；该限制全局生效，并在对方达到恒星时降至 ^0.72。同时受到福、禄、寿初级挑战限制。";
    } else if (challengeKey === "galaxy") {
      byId(`${idPrefix}-limit`).textContent = completedDisplay
        ? "限制已克服；重复挑战时限制仍优先于完成奖励；同时受到福、禄、寿中级挑战限制"
        : "限制：根据当前J、当前战力获得收益的强化无效；固定效果不受影响；同时受到福、禄、寿中级挑战限制";
    } else if (challengeKey === "blackHole") {
      if (active) {
        const loss = blackHoleGainLossDetails();
        const jExponent = WIS.Meta.Challenges.blackHoleLimitExponent(state, "joules");
        const powerExponent = WIS.Meta.Challenges.blackHoleLimitExponent(state, "power");
        byId(`${idPrefix}-limit`).textContent = `当前：J获取 ^${jExponent.toFixed(5)}；战力获取 ^${powerExponent.toFixed(5)}；黑洞吞噬：J损失 ${format(loss.joulesLossOrders, 3)} 数量级，战力损失 ${format(loss.powerLossOrders, 3)} 数量级，下一量级需求 ×${format(loss.requirementMultiplier, 3)}`;
      } else {
        byId(`${idPrefix}-limit`).textContent = "限制：J与战力从挑战开始便随自身数值提高而降低获取效率；黑洞吞噬的收益会提高当前下一量级需求";
      }
    } else if (challenge.timeToLimitSeconds) {
      const currentExponent = activeChallengeLimitExponent(challengeKey);
      byId(`${idPrefix}-limit`).textContent = completedDisplay
        ? "全部挑战已完成"
        : active
          ? `当前限制：${challenge.resourceName}获取 ^${currentExponent.toFixed(3)}（${formatElapsedTime(Math.min(challenge.timeToLimitSeconds, state.activeChallengeElapsedSeconds + (state.meta.challenges.discardedElapsedSeconds || 0)))} / ${formatElapsedTime(challenge.timeToLimitSeconds)}）`
          : `下次限制：${challenge.resourceName}获取指数在${formatElapsedTime(challenge.timeToLimitSeconds)}内降至 ^${nextLimit.toFixed(2)}`;
    } else if (challenge.sourceExponents) {
      byId(`${idPrefix}-limit`).textContent = completedDisplay
        ? "全部限制已克服"
        : `${active ? "当前" : "下次"}限制：${challenge.resourceName} ^${nextSourceExponent.toFixed(2)}`;
    } else if (challengeKey === "planetSuppression") {
      byId(`${idPrefix}-limit`).textContent = completedDisplay
        ? "限制已克服"
        : "限制：正常软上限结算后，追加独立的星球压制软上限";
    } else if (challengeKey === "severSelfCorpse") {

      byId(`${idPrefix}-limit`).textContent = completedDisplay
        ? "全部限制已克服"
        : `仙灵力获取额外 ^${formatSmallMultiplier(selfCorpseImmortalPowerLimitExponent(), 3)}`;
    } else {
      byId(`${idPrefix}-limit`).textContent = completedDisplay
        ? "全部限制已克服"
        : `${active ? "当前" : "下次"}限制：${challenge.resourceName}获取 ^${nextLimit.toFixed(2)}`;
    }
    const reward = byId(`${idPrefix}-reward`);
    if (reward) {
      reward.textContent = challengeKey === "solarPower"
        ? completed > 0
          ? `当前奖励：J区域 ^${WIS.Core.Effects.value("solarPowerJReward", state).toFixed(5)}；战力区域 ^${WIS.Core.Effects.value("solarPowerPowerReward", state).toFixed(5)}（对方达到恒星时 ^1.12，之后缓慢趋近 ^1.20）`
          : "奖励·阴阳相生：根据对方当前资源永久提高获取指数，从 ^1.04 起步，对方达到恒星时为 ^1.12，之后缓慢趋近 ^1.20"
        : challengeKey === "galaxy"
          ? "奖励：所有接入动态读取的当前J、战力分别视为 J^1.10、战力^1.10"
        : challengeKey === "blackHole"
          ? completed > 0
            ? "奖励已生效：爆砖至宇宙结构的基础量级需求 ^0.95"
            : "奖励：爆砖至宇宙结构的基础量级需求 ^0.95"
        : challengeKey === "severEvilCorpse"
        ? `当前奖励：仙灵力 ×${WIS.Core.Effects.value("severEvilReward", state).toFixed(3)}`
        : challengeKey === "severGoodCorpse"
          ? `当前奖励：仙灵力区域 ^${completed > 0 ? Number(challenge.rewardExponents[0]).toFixed(3) : "1.000"}`
          : challengeKey === "severSelfCorpse"
            ? "奖励：永久取得突破道祖资格"
            : challengeKey === "planetSuppression"
              ? completed > 0
                ? `当前奖励：J区域 ^${WIS.Core.Effects.value("planetSuppressionJReward", state).toFixed(5)}；战力区域 ^${WIS.Core.Effects.value("planetSuppressionPowerReward", state).toFixed(5)}`
                : "奖励：受到软上限时，按损失的10%强化J与战力区域指数"
            : challengeKey === "longevity"
        ? `当前奖励：J与战力获取 ×${format(longevityChallengeRewardMultiplier(), 0)}`
        : challengeKey === "fiveMisfortunes"
          ? `当前奖励：选择体系前J与战力获取 ^${rewardExponent.toFixed(2)}`
          : `当前奖励：${challenge.rewardSourceName}来源 ^${rewardExponent.toFixed(2)}`;
    }
    button.textContent = active ? "退出挑战" : finished ? "重复挑战（无奖励）" : "开启挑战";
    button.disabled = !active && !WIS.Meta.Challenges.challengeStartable(challengeKey);
  }

  function challengeUnlocked(challengeKey) {
    return WIS.Meta.Challenges.challengeUnlocked(challengeKey);
  }

  

  function challengeRequiredScaleIndex(challengeKey) {
    return WIS.Meta.Challenges.challengeRequiredScaleIndex(challengeKey);
  }

  function advancedRealmAbilityGroupVisible(index) {
    const currentlyReached = state.goldenCoreUnlocked && state.advancedRealmLevel > index;
    const retainedAfterScatter = state.scatterRetentionLevel > 0 &&
      state.lifetimeHighestCultivationRealmLevel >= index + 4;
    return currentlyReached || retainedAfterScatter;
  }

  function renderChallenges() {
    const filter = byId("toggle-challenge-filter");
    filter.textContent = state.hideCompletedChallenges ? "显示全部挑战" : "隐藏已完成挑战";
    filter.setAttribute("aria-pressed", String(state.hideCompletedChallenges));
    infinityPage.renderChallenges();
    xiuzhenPage.renderChallenges();
    martialPage.renderChallenges();
    byId("challenge-active-state").textContent = state.activeChallenge
      ? `当前挑战：${CHALLENGE_DEFINITIONS[state.activeChallenge].name}`
      : "当前未进行挑战";
    byId("exit-hidden-challenge").hidden = !state.activeChallenge || WIS.Meta.Challenges.challengeVisible(state.activeChallenge);
    renderChallenge("innateDeficiency", "innate-deficiency");
    renderChallenge("powerless", "powerless");
    renderChallenge("longevity", "longevity");
    renderChallenge("fiveMisfortunes", "five-misfortunes");
    renderChallenge("completeRealm", "complete-realm");
    renderChallenge("moonless", "moonless");
    renderChallenge("planetSuppression", "planet-suppression");
    renderChallenge("severEvilCorpse", "sever-evil-corpse");
    renderChallenge("severGoodCorpse", "sever-good-corpse");
    renderChallenge("severSelfCorpse", "sever-self-corpse");
    renderChallenge("solarPower", "solar-power");
    renderChallenge("galaxy", "galaxy");
    renderChallenge("blackHole", "black-hole");
    renderChallenge("qiRefiningHundredThousandYears", "qi-refining-hundred-thousand-years");
    WIS.UI.Cards.updateCatalogGroupCounts(byId("challenge-list"), "挑战");
    byId("challenge-list").querySelectorAll(":scope > [data-catalog-system-group]").forEach(group => {
      const cards = [...group.querySelectorAll("[data-challenge-key]")];
      group.hidden = Boolean(state.cultivation.active) && cards.length > 0 && cards.every(card => {
        const challenge = WIS.Meta.Challenges.get(card.dataset.challengeKey);
        return challenge?.system && !WIS.Core.Registries.isCultivationActive(state,challenge.system);
      });
    });
  }

  function formatDebugEffectValue(value) {
    const decimalValue = BN(value);
    if (!isFiniteBN(decimalValue) || isNaNBN(decimalValue)) return "1";
    if (gteBN(absBN(decimalValue), 1e4)) return format(decimalValue);
    if (gtBN(absBN(decimalValue), ZERO) && !gteBN(absBN(decimalValue), "0.001")) return formatSmallMultiplier(decimalValue);
    const numericValue = bnToNumber(decimalValue, 1);
    return String(Number(numericValue.toPrecision(5)));
  }

  function formatDebugEffectGroups(target, layer) {
    const neutralValue = layer.endsWith("Additive") ? 0 : 1;
    const operator = layer.endsWith("Exponent") ? "^" : layer.endsWith("Additive") ? "+" : "×";
    const activeGroups = Object.entries(WIS.Core.Effects.groups(target, layer, state))
      .map(([group, effects]) => [
        group,
        effects.filter((effect) => {
          const value = BN(effect.value);
          return isFiniteBN(value) && !isNaNBN(value) &&
            gtBN(absBN(subBN(value, neutralValue)), "1e-12");
        })
      ])
      .filter(([, effects]) => effects.length > 0);
    if (activeGroups.length === 0) return "无";
    return activeGroups.map(([group, effects]) =>
      `${group}：${effects.map((effect) => {
        const rawValue = BN(effect.rawValue);
        const value = BN(effect.value);
        return isFiniteBN(rawValue) && !isNaNBN(rawValue) &&
          gtBN(absBN(subBN(rawValue, value)), "1e-12")
          ? `${effect.name} 原始${operator}${formatDebugEffectValue(rawValue)} → 五衰 ^${celestialFiveDeclineExponent().toFixed(3)} → ${operator}${formatDebugEffectValue(value)}`
          : `${effect.name} ${operator}${formatDebugEffectValue(value)}`;
      }).join("、")}`
    ).join("；");
  }

  function formatExplorationAccounting() {
    const B = WIS.Core.BigNum, L = WIS.Meta.TreasureLedger;
    const words = L.normalize([state.explorationProgress, ...(state.explorationProgressResidual || [])]);
    const remainder = L.value(words);
    const compact = format(remainder);
    const remainderText = L.compare(words, [1]) < 0 && (B.gte(remainder, 1) || Number(compact) >= 1)
      ? "小于1（含尾账）"
      : B.gt(remainder, 0) && Number(compact) === 0 ? formatSmallMultiplier(remainder) : compact;
    return `累计有效探寻量${state.explorationTotalIncomplete ? "（本次升级起记录）" : ""} ${format(state.explorationTotal || 0)}${state.explorationTotalApproximate ? "（高层统计近似）" : ""}；本轮判定余数 ${remainderText} / 1${state.explorationAttemptResidual?.length ? "；整数判定尾账已保留" : ""}`;
  }

  function formatBreathingDecay() {
    const value = WIS.Core.BigNum.BN(breathingManaDecayMultiplier());
    return WIS.Core.BigNum.eq(value, 1) ? "1（当前无境界瓶颈衰减）" : formatSmallMultiplier(value);
  }

  function formatFitnessBaseBreakdown() {
    const regenerationName = state.hyperRegenerationPurchased ? "超速再生" : "再生";
    const baseTotal = addBN(
      mulBN(longevityFitnessMultiplier(), immortalFitnessBaseMultiplier()),
      addBN(carbonLimitFitnessBonus(), fitnessMembershipCardFitnessBonus())
    );
    return `合计 ×${format(baseTotal, 2)}（旧乘区：生命力量 ×${format(lifePowerFitnessMultiplier(), 2)}、我流 ×${format(myStyleFitnessMultiplier(), 2)}、耐力强化 ×${format(enduranceEnhancementFitnessMultiplier(), 2)}、${regenerationName} ×${format(regenerationFitnessMultiplier(), 2)}；注册基础倍率〔${formatDebugEffectGroups("fitness", "baseMultiplier")}〕；加法：碳基界限 +${format(carbonLimitFitnessBonus(), 3)}、健身房会员卡 +${format(fitnessMembershipCardFitnessBonus(), 3)}）`;
  }

  function collectRegisteredDebugSources(target, sourceContext = {}) {
    return WIS.Core.Sources.collect(target, state, sourceContext).map((source) => {
      const candidate = BN(source.value);
      const rawValue = isFiniteBN(candidate) && !isNaNBN(candidate) ? maxBN(ZERO, candidate) : ZERO;
      const actualValue = target === "power"
        ? challengeAdjustedPowerSource(rawValue, source.id)
        : rawValue;
      return { ...source, rawValue, actualValue };
    });
  }

  function formatRegisteredSourceValue(source) {
    return source.target === "power" && !eqBN(source.rawValue, source.actualValue)
      ? `原始 ${format(source.rawValue)} → 挑战限制后 ${format(source.actualValue)}`
      : format(source.actualValue);
  }

  function formatRegisteredSourceDebug(source) {
    const valueText = formatRegisteredSourceValue(source);
    switch (source.id) {
      case "manaJ":
        return `法力 ${valueText}/秒（原始法力J基础 ${format(manaJRawBonus())}；法力液化 ×${format(manaLiquefactionManaJMultiplier(), 3)}；转世指数 ^${reincarnationManaJExponent().toFixed(3)}；注册来源指数〔${formatDebugEffectGroups("manaJ", "sourceExponent")}〕${qiRefiningChallengeActive() ? `；炼气层数倍率 ×${format(qiLayerManaSourceMultiplier())}` : ""}）`;
      case "spiritDomain":
        return `灵域 ${valueText}/秒（当前最终独立J来源 ${format(source.actualValue)}；来源倍率〔${formatDebugEffectGroups("spiritDomain", "sourceMultiplier")}〕${daoAncestorActive() && state.daoDomainUnlocked ? `；界域指数 ^${daoDomainExponent().toFixed(5)}` : ""}）`;
      case "magicTreasure":
        return `法宝独立来源 ${valueText}/秒（来源倍率〔${formatDebugEffectGroups("magicTreasure", "sourceMultiplier")}〕；来源指数〔${formatDebugEffectGroups("magicTreasure", "sourceExponent")}〕；法力曲线：前期边际趋近 ^${magicTreasureManaExponent().toFixed(2)}，后期边际趋近 ^${Math.min(magicTreasureManaExponent(), MAGIC_TREASURE_MANA_CURVE_CONFIG.lateExponent).toFixed(2)}，衰减尺度 ${format(MAGIC_TREASURE_MANA_CURVE_CONFIG.scale)}，当前曲线量 ${format(magicTreasureManaCurve())}）`;
      case "brahmaDemonArt":
        return `梵圣真魔功 ${valueText}/秒（健身最终来源300%；来源倍率〔${formatDebugEffectGroups("brahmaDemonArt", "sourceMultiplier")}〕；来源指数〔${formatDebugEffectGroups("brahmaDemonArt", "sourceExponent")}〕）`;
      case "daoPower": {
        const config = IMMORTAL_POWER_CONFIG.daoAncestor;
        return `道祖威能 ${valueText}/秒（${format(config.powerBase)} × (1 + 当前仙灵力 ${format(state.immortalPower)} / 道祖需求 ${format(daoAncestorRequirement())}) ^${config.powerExponent.toFixed(2)}；当前仙灵力/需求 ${format(daoImmortalPowerRatio())}；当前最终独立战力来源 ${format(source.rawValue)}）`;
      }
      case "qiManaPower":
        return `炼气十万年·法力战力 ${valueText}/秒（(1 + 当前法力 ${format(state.mana)}) × 炼气层数倍率 ${format(qiLayerManaSourceMultiplier())}；挑战限制后的实际来源 ${format(source.actualValue)}）`;
      case "fiveSpiritStoneJ":
      case "fiveSpiritStonePower":
        return `五灵石独立来源 ${valueText}/秒`;
      default:
        return `${source.name || source.id} ${valueText}/秒（注册来源：${source.provider}/${source.id}）`;
    }
  }

  function formatQiSoftcapBreakdown(breakdown, normalLabel, manaLabel) {
    if (!breakdown) return "";
    return `；炼气十万年软上限分流：${normalLabel}：软上限前 ${format(breakdown.normalPreSoftcap)} → 普通来源指数 ^${formatSoftcapExponent(breakdown.normalExponent)} → ${format(breakdown.normalPostSoftcap)}；${manaLabel}：软上限前 ${format(breakdown.manaPreSoftcap)} → 法力专属指数 ^${formatSoftcapExponent(breakdown.manaExponent)} → ${format(breakdown.manaPostSoftcap)}；软上限后合计：${format(breakdown.normalPostSoftcap)} + ${format(breakdown.manaPostSoftcap)} = ${format(breakdown.finalTotal)}`;
  }

  // DEBUG RESOURCE BREAKDOWN: START（删除本区块即可移除资源来源计算）
  const renderResourceDebugNow = (renderValues = {}) => {
    if (!BUILD.enableFormulaDetails || !formulaDetailsExpanded) return false;
    const jBase = 1;
    const jFitness = fitnessJBonus();
    const jAchievement = achievementJBonus();
    const jKillingIntent = killingIntentJBonus();
    const currentFocusGainStages = focusPowerGainStages();
    const jElementalization = elementalizationJSource();
    const registeredJSources = collectRegisteredDebugSources("joules");
    const registeredJDebug = registeredJSources.map(formatRegisteredSourceDebug).join("；");
    const normalJSourceValues = [
      jBase, jFitness, jAchievement, jKillingIntent, jElementalization,
      ...registeredJSources
        .filter((source) => source.id !== "manaJ")
        .map((source) => source.actualValue)
    ];
    const manaJSourceValues = registeredJSources
      .filter((source) => source.id === "manaJ")
      .map((source) => source.actualValue);
    const currentJGroups = jMultiplierGroups();
    const jSourceSum = sumBN([...normalJSourceValues, ...manaJSourceValues]);
    const jRaw = mulBN(jSourceSum, multiplyEffectGroups(currentJGroups));
    const jRegionExponent = jGainExponent();
    const jAfterRegion = applyGainExponent(jRaw, jRegionExponent);
    const currentCelestialDeclineExponent = celestialDeclineExponent();
    const declineRealmLevel = Math.max(0, Math.floor(Number(state.advancedRealmLevel) || 0));
    const resourceDeclineText = declineRealmLevel >= 10
      ? "道祖：天人三衰与天人五衰均已取消"
      : declineRealmLevel >= 7
        ? `天人五衰 ^${currentCelestialDeclineExponent.toFixed(3)}（已取代天人三衰）`
        : declineRealmLevel >= 6
          ? `天人三衰 ^${currentCelestialDeclineExponent.toFixed(3)}`
          : "天人三衰尚未生效";
    const manaDeclineText = declineRealmLevel >= 10
      ? "道祖：天人三衰与天人五衰均已取消"
      : declineRealmLevel >= 7
        ? `天人五衰 ^${immortalPowerManaSuppressionExponent().toFixed(3)}（已取代天人三衰）`
        : declineRealmLevel >= 6
          ? `天人三衰 ^${immortalPowerManaSuppressionExponent().toFixed(3)}`
          : "天人三衰尚未生效";
    const jAfterExponent = applyGainExponent(jAfterRegion, currentCelestialDeclineExponent);
    const jAfterTimeLaw = applyDaoTimeLaw(jAfterExponent);
    const jBaseSoftcapExponent = resourceSoftcapBaseExponent(state.joules);
    const jSoftcapExponent = resourceSoftcapExponent(state.joules);
    const currentSelfSuppressionExponent = selfSuppressionJExponent(state.joules);
    const jPlanetSuppressionExponent = planetSuppressionSoftcapExponent(state.joules);
    const jSoftcapBreakdown = qiRefiningChallengeActive()
      ? (() => {
          const totalPreSoftcap = preSoftcapJGainFromSources([
            ...normalJSourceValues,
            ...manaJSourceValues
          ]);
          const normalPreSoftcap = preSoftcapJGainFromSources(normalJSourceValues);
          return getResourceSoftcapBreakdown(
            normalPreSoftcap,
            maxBN(ZERO, subBN(totalPreSoftcap, normalPreSoftcap)),
            resourceSoftcapIntegrationEvaluationAmount(state.joules)
          );
        })()
      : null;
    const jActual = jSoftcapBreakdown?.finalTotal ?? WIS.tmp.rates.joulesPerSecond;
    const jSoftcapSplitText = formatQiSoftcapBreakdown(
      jSoftcapBreakdown,
      "普通J来源",
      "法力J来源"
    );

    const jDebug = byId("debug-j-sources");
    if (jDebug) {
      jDebug.textContent = `来源层：基础 ${format(jBase)}；健身 ${format(jFitness)}（基础 ${format(effectiveFitnessLevel() * 2)}，基础乘区与加法 ${formatFitnessBaseBreakdown()}，来源倍率〔${formatDebugEffectGroups("fitness", "sourceMultiplier")}〕，来源指数〔${formatDebugEffectGroups("fitness", "sourceExponent")}〕）；成就 ${format(jAchievement)}；杀气 ${format(jKillingIntent)}（集中古戈尔惩罚后的最终实际收益 ${format(currentFocusGainStages.afterGoogolPenalty)}战力/秒的${(killingIntentExtractionRatio() * 100).toFixed(5)}%，来源倍率〔${formatDebugEffectGroups("killingIntent", "sourceMultiplier")}〕，杀意波动 ^${killingIntentWaveExponent().toFixed(3)}；形成J来源后仍进入J区域与J惩罚）；元素化独立来源 ${format(jElementalization)}（来源倍率〔${formatDebugEffectGroups("elementalization", "sourceMultiplier")}〕，来源指数〔${formatDebugEffectGroups("elementalization", "sourceExponent")}〕）${registeredJDebug ? `；${registeredJDebug}` : ""}。来源汇总 ${format(jSourceSum)}/秒；J区域乘区：${formatMultiplierGroups(currentJGroups)}；区域指数效果〔${formatDebugEffectGroups("joules", "regionExponent")}〕，合计 ^${formatSmallMultiplier(jRegionExponent, 3)}：${format(jRaw)}/秒 → ${format(jAfterRegion)}/秒；自我抑制：空间震前基础软上限 ^${formatSoftcapExponent(jBaseSoftcapExponent)}，最终J指数 ^${currentSelfSuppressionExponent.toFixed(5)}；${resourceDeclineText} → ${format(jAfterExponent)}/秒；时间法则处理后 ^${daoTimeLawExponent().toFixed(4)} → ${format(jAfterTimeLaw)}/秒；正常量级软上限 ^${formatSoftcapExponent(jSoftcapExponent)}（自动收益按步首／段首库存计算固定来源；触发：${activeSoftcapStages(state.joules)}；境界解除：${removedSoftcapStages()}）${state.activeChallenge === "planetSuppression" ? `；星球压制额外软上限 ^${formatSoftcapExponent(jPlanetSuppressionExponent)}` : ""}${jSoftcapSplitText}${googolPenaltySuffix("joules", state.joules)}：最终 ${format(jActual)}/秒`;
    }

    const focusSource = challengeAdjustedPowerSource(focusPowerPerSecond(), "focus");
    const rockSource = challengeAdjustedPowerSource(rockPowerPerSecond(), "rock");
    const ghostBrainSource = challengeAdjustedPowerSource(ghostBrainPowerSource(), "ghostBrain");
    const ultimateIntentSource = challengeAdjustedPowerSource(ultimateIntentPowerSource(), "ultimateIntent");
    const registeredPowerSources = collectRegisteredDebugSources("power", { fitnessJBonus: jFitness });
    const registeredPowerDebug = registeredPowerSources.map(formatRegisteredSourceDebug).join("；");
    const normalPowerSourceValues = [
      focusSource, rockSource, ghostBrainSource, ultimateIntentSource,
      ...registeredPowerSources
        .filter((source) => source.id !== "qiManaPower")
        .map((source) => source.actualValue)
    ];
    const manaPowerSourceValues = registeredPowerSources
      .filter((source) => source.id === "qiManaPower")
      .map((source) => source.actualValue);
    const powerRaw = sumBN([...normalPowerSourceValues, ...manaPowerSourceValues]);
    const powerExponent = powerGainExponent();
    const powerRegionMultiplied = mulBN(powerRaw, powerMultiplier());
    const powerAfterRegion = applyGainExponent(powerRegionMultiplied, powerExponent);
    const powerAfterExponent = applyGainExponent(powerAfterRegion, currentCelestialDeclineExponent);
    const powerAfterTimeLaw = applyDaoTimeLaw(powerAfterExponent);
    const powerSoftcapExponent = resourceSoftcapExponent(state.power);
    const powerPlanetSuppressionExponent = planetSuppressionSoftcapExponent(state.power);
    const powerSoftcapBreakdown = qiRefiningChallengeActive()
      ? (() => {
          const totalPreSoftcap = preSoftcapPowerGainFromSources([
            ...normalPowerSourceValues,
            ...manaPowerSourceValues
          ]);
          const normalPreSoftcap = preSoftcapPowerGainFromSources(normalPowerSourceValues);
          return getResourceSoftcapBreakdown(
            normalPreSoftcap,
            maxBN(ZERO, subBN(totalPreSoftcap, normalPreSoftcap)),
            resourceSoftcapIntegrationEvaluationAmount(state.power)
          );
        })()
      : null;
    const powerActual = powerSoftcapBreakdown?.finalTotal ?? WIS.tmp.rates.powerPerSecond;
    const powerSoftcapSplitText = formatQiSoftcapBreakdown(
      powerSoftcapBreakdown,
      "普通战力来源",
      "炼气十万年·法力战力"
    );
    const currentPowerGroups = powerMultiplierGroups();
    const ghostBrainAttenuation = powBN(
      addBN(ONE, divBN(maxBN(ZERO, state.highestPower), CONFIG.ghostBrain.attenuationScale)),
      CONFIG.ghostBrain.attenuationExponent
    );
    const powerDebug = byId("debug-power-sources");
    if (powerDebug) {
      powerDebug.textContent = `手动来源（不计入自动汇总）：锻炼 ${format(challengeAdjustedPowerSource(trainingPowerSource(), "training"))}/次（J衰减 ×${trainingPowerDecayMultiplier().toFixed(2)}，来源倍率〔${formatDebugEffectGroups("training", "sourceMultiplier")}〕，来源指数〔${formatDebugEffectGroups("training", "sourceExponent")}〕）；自动来源层：集中 ${format(focusSource)}/秒（锻炼基础、J衰减 ×${trainingPowerDecayMultiplier().toFixed(2)}，来源倍率〔${formatDebugEffectGroups("focus", "sourceMultiplier")}〕，来源指数〔${formatDebugEffectGroups("focus", "sourceExponent")}〕；集中来源平滑衰减：前期边际趋近 ^${FOCUS_SOURCE_CURVE_CONFIG.earlyExponent.toFixed(2)}，后期边际趋近 ^${FOCUS_SOURCE_CURVE_CONFIG.lateExponent.toFixed(2)}，衰减尺度 ${format(FOCUS_SOURCE_CURVE_CONFIG.scale)}；来源动态幂软上限 ^${formatSoftcapExponent(focusSoftcapExponent())}；单独结算：区域后 ${format(currentFocusGainStages.afterRegion)} → 常规软上限后 ${format(currentFocusGainStages.afterNormalSoftcap)} → 古戈尔惩罚后最终实际 ${format(currentFocusGainStages.afterGoogolPenalty)}）；打岩 ${format(rockSource)}/秒（生效等级 ${format(effectiveRockLevel())}，来源倍率〔${formatDebugEffectGroups("rock", "sourceMultiplier")}〕，来源指数〔${formatDebugEffectGroups("rock", "sourceExponent")}〕）；鬼脑独立来源 ${format(ghostBrainSource)}/秒（连续衰减后基础 ${format(ghostBrainPotentialPowerBonus())}，衰减除数 ×${format(ghostBrainAttenuation)}，来源倍率〔${formatDebugEffectGroups("ghostBrain", "sourceMultiplier")}〕，脑域开发 ^${brainDomainDevelopmentExponent().toFixed(3)}）；极意独立来源 ${format(ultimateIntentSource)}/秒（来源倍率〔${formatDebugEffectGroups("ultimateIntent", "sourceMultiplier")}〕，来源指数〔${formatDebugEffectGroups("ultimateIntent", "sourceExponent")}〕）${registeredPowerDebug ? `；${registeredPowerDebug}` : ""}。自动来源汇总 ${format(powerRaw)}/秒（以上自动来源明细之和，已计当前来源挑战限制）；战力区域乘区：${formatMultiplierGroups(currentPowerGroups)}；区域指数效果〔${formatDebugEffectGroups("power", "regionExponent")}〕，合计 ^${formatSmallMultiplier(powerExponent, 3)}：${format(powerRegionMultiplied)}/秒 → ${format(powerAfterRegion)}/秒；${resourceDeclineText} → ${format(powerAfterExponent)}/秒；时间法则处理后 ^${daoTimeLawExponent().toFixed(4)} → ${format(powerAfterTimeLaw)}/秒；正常量级软上限 ^${formatSoftcapExponent(powerSoftcapExponent)}（自动收益按步首／段首库存计算固定来源；集中在此承受第二次；触发：${activeSoftcapStages(state.power)}；境界解除：${removedSoftcapStages()}）${state.activeChallenge === "planetSuppression" ? `；星球压制额外软上限 ^${formatSoftcapExponent(powerPlanetSuppressionExponent)}` : ""}${powerSoftcapSplitText}${googolPenaltySuffix("power", state.power)}：最终 ${format(powerActual)}/秒；超自然发火当前倍率 ×${format(supernaturalFirePowerMultiplier(), 5)}（基准排除自身）`;
    }

    const debugExplorationPowerCost = renderValues.currentExplorationPowerCost ?? explorationPowerCost();
    const debugRawExplorationAmount = renderValues.currentRawExplorationAmount ??
      rawExplorationAmountForCost(debugExplorationPowerCost);
    const debugExplorationAmount = renderValues.currentExplorationAmount ??
      mulBN(debugRawExplorationAmount, divineSenseMultiplier());
    const debugTribulationPreview = renderValues.currentExplorationTribulationPreview ??
      minorTribulationPreviewForExploration(debugExplorationAmount);
    const explorationTribulationExponent = debugTribulationPreview.manaExponent;
    const explorationActual = renderValues.currentExplorationMana ??
      Immortal.explorationManaGainProgressive(
        debugExplorationPowerCost,
        debugExplorationAmount,
        explorationTribulationExponent
      );
    const currentAutomaticManaRates = Immortal.getAutomaticManaRates();
    const automaticExplorationManaRate = currentAutomaticManaRates.explorationMana;
    const automaticExplorationAmountRate = currentAutomaticManaRates.explorationAmount;
    const passiveManaGain = currentAutomaticManaRates.mana;
    const manaMultiplier = manaGainMultiplier();
    const breathingBase = baseBreathingManaGain();
    const breathingActual = Immortal.breathingManaGainProgressive();
    const debugManaExplorationAmount = explorationManaAmount(debugExplorationAmount);
    const explorationNormalSource = state.goldenCoreUnlocked
      ? calculateSourceGain({
        base: mulBN(EXPLORATION_BASE_MANA, debugManaExplorationAmount),
        multipliers: WIS.Core.Effects.values("exploration", "sourceMultiplier", state)
      })
      : ZERO;
    const explorationFuBao = state.goldenCoreUnlocked
      ? fuBaoExplorationManaBonus(debugExplorationPowerCost, debugExplorationAmount)
      : ZERO;
    const explorationSourceSum = addBN(explorationNormalSource, explorationFuBao);
    const manaDebug = byId("debug-mana-sources");
    const manaDebugRow = byId("debug-mana-source-row");
    if (manaDebugRow) manaDebugRow.hidden = !immortalCultivationActive() || !state.qiRefiningUnlocked;
    if (manaDebug) {
      const manaBeforeImmortalSuppression = automaticManaBeforeSuppressionPerSecond();
      const nextImmortalPowerRequirement = nextImmortalPowerRealmCost();
      const tribulationText = state.advancedRealmLevel >= 6
        ? "飞升仙界已使小天劫完全失效，负荷固定为0"
        : `小天劫 ^${explorationTribulationExponent.toFixed(3)}${debugTribulationPreview.triggered ? `（本次触发，负荷强度 ${format(debugTribulationPreview.loadFactor)}）` : ""}；负荷 ${format(state.minorTribulationExplorationLoad)} / ${format(minorTribulationTriggerLoad())}`;
      manaDebug.textContent = `来源层：吐纳基础 ${format(breathingBase)}（J曲线 ^${breathingJCurveExponent().toFixed(2)}、自身法力衰减 ×${formatBreathingDecay()}，来源倍率〔${formatDebugEffectGroups("breathing", "sourceMultiplier")}〕，来源指数〔${formatDebugEffectGroups("breathing", "sourceExponent")}〕），主动吐纳专属重修 ×${scatterRebuildManaMultiplier().toFixed(2)}，区域计算后 ${format(breathingActual)}/次；周天来源按不含重修倍率的吐纳来源的 ${format(mulBN(circulationPercent(), 100), 1)}%（比例效果〔${formatDebugEffectGroups("circulation", "sourceMultiplier")}〕，来源指数〔${formatDebugEffectGroups("circulation", "sourceExponent")}〕），区域计算后 ${format(renderValues.circulationPotential ?? circulationManaPerSecond())}/秒；基础自动法力（周天${hasAchievement("refineTheVoid") ? "+炼化虚空" : ""}）${format(currentAutomaticManaRates.passiveMana)}/秒，纵横灵界自动探寻 ${format(automaticExplorationManaRate)}法力/秒、${format(automaticExplorationAmountRate)}有效探寻量/秒，自动法力合计 ${format(passiveManaGain)}/秒；原始探寻量 ${format(debugRawExplorationAmount)} → 有效探寻量 ${format(debugExplorationAmount)}（来源倍率〔${formatDebugEffectGroups("explorationAmount", "sourceMultiplier")}〕）→ 法力折算量 ${format(debugManaExplorationAmount)}（平滑衰减：前期近似线性，后期边际趋近 ^${EXPLORATION_MANA_CURVE_CONFIG.lateExponent.toFixed(2)}，衰减尺度 ${format(EXPLORATION_MANA_CURVE_CONFIG.scale)}；不影响真实探寻量、判定与负荷），普通探寻来源 ${format(explorationNormalSource)}（来源倍率〔${formatDebugEffectGroups("exploration", "sourceMultiplier")}〕）、仙道·符宝来源 ${format(explorationFuBao)}，汇总 ${format(explorationSourceSum)}，区域倍率〔${formatDebugEffectGroups("exploration", "regionMultiplier")}〕、来源指数〔${formatDebugEffectGroups("exploration", "sourceExponent")}〕、${tribulationText}：${format(explorationActual)}/次；${formatExplorationAccounting()}；法力区域乘区：${formatMultiplierGroups(manaMultiplierGroups())}；${manaDeclineText}（自动收益在下一逻辑步／离线段重新计算）`;
      manaDebug.textContent += `；天逆珠：原始倍率 ×${format(tianNiPearlRawManaMultiplier(), 2)}，动态衰减指数 ^${format(tianNiPearlManaDiminishingExponent(), 3)}，实际倍率 ×${format(tianNiPearlManaMultiplier(), 2)}；天材地宝：原始倍率 ×${format(naturalTreasureRawManaMultiplier(), 2)}，动态衰减指数 ^${format(naturalTreasureManaDiminishingExponent(), 3)}，实际倍率 ×${format(naturalTreasureManaMultiplier(), 2)}`;
      manaDebug.textContent += declineRealmLevel >= 10
        ? `；道祖衰劫详情：天人三衰与天人五衰均已取消，自动法力 ${format(passiveManaGain)}/秒`
        : `；${declineRealmLevel >= 7 ? "天人五衰详情（已取代天人三衰）" : "天人三衰详情"}：X=${format(state.immortalPower)}，R=${format(nextImmortalPowerRequirement)}，X/R=${(immortalPowerProgressRatio() * 100).toFixed(2)}%，自动法力压制前 ${format(manaBeforeImmortalSuppression)}/秒 → 压制后 ${format(passiveManaGain)}/秒`;
      manaDebug.textContent += `；时间法则处理后 ^${daoTimeLawExponent().toFixed(4)}：${format(automaticManaBeforeGoogolPenaltyPerSecond())}/秒（在正常量级软上限前结算）${googolPenaltySuffix("mana", state.mana)}；最终 ${format(passiveManaGain)}/秒`;
    }
    const immortalPowerDebug = byId("debug-immortal-power-sources");
    const immortalPowerDebugRow = byId("debug-immortal-power-source-row");
    if (immortalPowerDebugRow) immortalPowerDebugRow.hidden = !immortalPowerUnlocked();
    if (immortalPowerDebug) {
      const immortalPowerDeclineSummary = declineRealmLevel >= 10
        ? "道祖：天人三衰与天人五衰均已取消"
        : declineRealmLevel >= 7
          ? `天人五衰基础 ^${celestialFiveDeclineBaseExponent().toFixed(3)}，${state.flawlessJadeBodyUnlocked ? "无瑕玉体修正后" : "当前"} ^${celestialFiveDeclineExponent().toFixed(3)}；已取代天人三衰并统一作用于法力、J、战力、宝物与挑战奖励倍率`
          : `法力/J/战力天人三衰分别 ^${immortalPowerManaSuppressionExponent().toFixed(3)}/^${celestialDeclineExponent().toFixed(3)}`;
      const apertureRule = state.immortalApertureLevel <= 108
        ? "每级×1.10、每6级×1.25"
        : state.immortalApertureLevel <= 360
          ? "108级后每级×1.03、每12级×1.10"
          : "360级后每级×1.0045、每60级×1.12";
      immortalPowerDebug.textContent = `基础：(${format(state.mana)} 法力 / ${format(IMMORTAL_POWER_CONFIG.manaScale)}) ^${IMMORTAL_POWER_CONFIG.manaExponent.toFixed(2)} = ${format(immortalPowerBasePerSecond())}/秒；仙窍 ${state.immortalApertureLevel}/${immortalApertureCap()}级（${apertureRule}；等级倍率 ×${format(immortalApertureLevelMultiplier())}；里程碑 ×${format(immortalApertureMilestoneMultiplier())}）；法则原始指数 ^${lawImmortalPowerExponent().toFixed(2)}、动态衰减后指数 ^${lawImmortalPowerActualExponent().toFixed(3)}、实际倍率 ×${format(lawImmortalPowerMultiplier())}；摄灵返源 ×${format(spiritCaptureReturnMultiplier())}；五行至宝 ×${format(fiveElementsTreasureCount(), 0)}（原始 ×${format(fiveElementsTreasureRawMultiplier(), 3)}，内部衰减 ^${format(fiveElementsTreasureInternalExponent(), 3)}，五衰前 ×${format(fiveElementsTreasureMultiplierBeforeDecline(), 3)}，五衰后 ×${format(applyCelestialFiveDeclineToMultiplier(fiveElementsTreasureMultiplierBeforeDecline()), 3)}）；区域倍率〔${formatMultiplierGroups(immortalPowerMultiplierGroups())}〕；区域指数〔${formatDebugEffectGroups("immortalPower", "regionExponent")}〕，当前合计 ^${immortalPowerRegionExponent().toFixed(4)}；时间法则处理后 ^${daoTimeLawExponent().toFixed(4)}：${format(immortalPowerBeforeGoogolPenaltyPerSecond())}/秒${googolPenaltySuffix("immortalPower", state.immortalPower)}；最终 ${format(WIS.tmp.rates.immortalPowerPerSecond)}/秒；下一境界进度 ${(immortalPowerProgressRatio() * 100).toFixed(2)}%；${immortalPowerDeclineSummary}`;
    }
    const independentSources = WIS.UI.SourcePreview.query(undefined, WIS.Core.Runtime.getState(), { includeProcess: true });
    for (const [resource, elementId] of [["joules", "debug-j-sources"], ["power", "debug-power-sources"],
      ["mana", "debug-mana-sources"], ["immortalPower", "debug-immortal-power-sources"]]) {
      const element = byId(elementId);
      if (!element) continue;
      const formulas = element.textContent;
      const values = independentSources.filter(r => r.resource === resource && (gtBN(r.raw, ZERO) || gtBN(r.final, ZERO)));
      element.replaceChildren(...values.map(record => {
        const line = document.createElement("span"); line.className = "source-gain-preview debug-source-preview";
        line.dataset.sourceId = record.id;
        line.textContent = record.name + "\n" + WIS.UI.SourcePreview.text(record, format, { includeProcess: true }); return line;
      }));
      // Group derivations complement the per-source calculation chain above.
      const detail = document.createElement("details"), summary = document.createElement("summary"), text = document.createElement("span");
      summary.textContent = "计算过程"; text.textContent = formulas;
      detail.append(summary, text); element.append(detail);
    }
  };
  let debugPreviewWork=null;
  window.renderResourceDebug = (renderValues={}) => {
    debugPreviewWork?.cancel();
    const original=runtime.getState(),snapshot=WIS.Core.State.cloneForSimulation(original);
    const scope=WIS.Power.ScaleLogic.createDeferredDynamicRateScope();
    const owner={cancel(){scope.cancel();if(debugPreviewWork===owner)debugPreviewWork=null;}};
    debugPreviewWork=owner;
    const panel=rawById("debug-mana-sources");
    const run=()=>{
      if(debugPreviewWork!==owner)return;
      if(runtime.getState()!==original||document.hidden||!formulaDetailsExpanded){owner.cancel();return;}
      try{
        const progress=scope.advance(performance.now()+3);
        if(!progress.done){window.setTimeout(run,0);return;}
        const attempt=scope.attempt(()=>runtime.withState(snapshot,()=>renderResourceDebugNow(renderValues)));
        if(!attempt.done){window.setTimeout(run,0);return;}
        owner.cancel();
      }catch(error){owner.cancel();if(panel)panel.textContent="公式预览暂无法完成："+error.message;}
    };
    window.setTimeout(run,0);
    return true;
  };
  // DEBUG RESOURCE BREAKDOWN: END

  function renderResourceDebugPanel() {
    if (!BUILD.enableFormulaDetails || !formulaDetailsExpanded) return false;
    const panel = document.querySelector(".resource-debug-breakdown");
    if (!panel || panel.hidden || document.hidden || panel.getClientRects().length === 0) return false;
    window.renderResourceDebug?.();
    return true;
  }

  function renderAdditionalResources(published=context.getCommittedRates?.()) {
    const M = WIS.Meta.BigNumbers, X = WIS.Cultivation.Xiuzhen;
    const bigVisible = M.isUnlocked(state);
    setHiddenIfChanged(byId("big-number-resource"), !bigVisible);
    if (bigVisible) {
      const v = M.headerSummary(state);
      const f = value => WIS.UI.Format.quantity(value, 2);
      const rankText = WIS.UI.Format.rank;
      setTextIfChanged(byId("big-number-dominant"), v.phase === 'tree' ? `TREE(${rankText(v.treeRank)})` : v.phase === 'g'
        ? `G${rankText(v.gIndex)}` : `${f(v.amount)} ${v.symbol}`);
      setTextIfChanged(byId("big-number-rate"), v.phase === 'tree' ? "当前 TREE 层级已完成" : v.phase === 'g'
        ? `超分形 ${f(v.progress)}% · +${f(v.speed)}%/秒`
        : `（+${f(v.rate)}/秒）`);
    }
    const n = X.get(state), active = immortalCultivationActive() && X.available(state);
    const status=getCatchUpStatus();
    // Ordinary short online work is not a recovery session. Completed reports
    // may retain blocking presentation, so remaining debt is also required.
    const recovering=status.pendingGameSeconds>0 && (status.presentation==="blocking" || status.offlinePendingGameSeconds>0);
    const paused = status.phase === "paused";
    const H=WIS.Meta.HighMultiverse;
    const highestUniverse=X.tenthStepActive(state) ? "infiniteBoxCoefficient" : H.highestVisible(state);
    const universeKeys=["universeCoefficient","multiverseCoefficient","infiniteBoxCoefficient",H.key];
    for (const key of [...X.resourceKeys,H.key]) {
      const visible = universeKeys.includes(key) ? highestUniverse===key || (key===H.key ? gtBN(H.amount(state),ZERO) : gtBN(X.amount(state,key),ZERO)) : active &&
        (n.abilities[key] || n.realm >= ({xianForce:2,yuanForce:3,nieForce:7}[key]));
      setHiddenIfChanged(byId(key + "-resource"), !visible);
      if (visible) {
        const stock=universeKeys.includes(key)?WIS.Meta.UniverseCoefficients.amount(state,key):X.amount(state,key);
        if(key===H.key)setTextIfChanged(byId("highMultiverseCoefficient-label"),"高阶多元（"+H.symbol(H.get(state).order)+"）");
        setTextIfChanged(byId(key), format(stock));
        const rate = published?.rates?.[key + "PerSecond"] ?? null;
        if (document.hidden) byId(key + "-rate").title = "";
        setTextIfChanged(byId(key + "-rate"), document.hidden ? "当前产出暂不展示"
          : committedRateText(key, stock, rate, {...status,clockSuspended:status.clockSuspended||recovering,
            rateStale:published?.stale,rateStopped:published?.stopped}));
      }
    }
    setHiddenIfChanged(byId("special-resources"), ["mana", "immortal-power", ...X.resourceKeys.filter(key => !universeKeys.includes(key))]
      .every(key => byId(key + "-resource").hidden));
  }

  const relativeGrowthHint = createRelativeGrowthHintCache(format);
  function committedRateText(key, current, rate, status) {
    const element = byId(key + "-rate");
    const unavailable=status?.clockSuspended||status?.phase==="paused"||status?.rateStopped||rate==null;
    let rateText = unavailable ? "" : format(rate);
    if(!unavailable&&gtBN(rate,ZERO)&&rateText==="0")rateText=WIS.UI.Format.scientificMultiplier(rate);
    const hint = unavailable ? "" : relativeGrowthHint(key, current, rate, byId(key).textContent, rateText);
    const title = unavailable ? "" : "最近一次已完成在线结算的自动产出，按游戏秒计算；不含手动操作，计算慢或舍弃在线时间时，现实每秒实际获得可能更少。"
      + (status?.rateStale ? "当前尚无更新结果，显示上次速率。" : "")
      + (hint ? "相对速率＝该速率 / 当前库存，不代表1秒后的库存倍率。" : "");
    if (element.title !== title) element.title = title;
    return globalRateText(rate, status, () => rateText, hint);
  }

  function syncResourceMode() {
    const button=byId("toggle-resource-panel"),panel=button.closest(".resource-panel");
    const phone=portraitResources?.matches,expanded=phone?phoneExpanded:desktopExpanded;
    button.setAttribute("aria-expanded",String(expanded));
    panel.classList.toggle("resources-focused",!!phone&&!expanded);
    panel.classList.toggle("resources-collapsed",!phone&&!expanded);
    setTextIfChanged(byId("resource-panel-toggle-label"),phone?(expanded?"精简 ▴":"全部 ▾"):(expanded?"收起 ▴":"展开 ▾"));
    renderFocusedResources();
  }

  function renderFocusedResources(){
    if(!portraitResources?.matches||phoneExpanded)return;
    let preferred=[];
    if(activePage==="cultivation"||activePage==="treasures"){
      preferred=((activePage==="cultivation" && viewedCultivation) || state.cultivation.active)==="martial"?["martial-summary-qi","martial-summary-body"]:
        ["mana","nieForce","yuanForce","xianForce","immortal-power"];
    }else if(activePage==="actions"&&["tree-tab","big-number-tab"].some(id=>rawById(id)?.getAttribute("aria-selected")==="true")){
      preferred=["big-number-dominant","power"];
    }
    const next=[];
    for(const id of [...preferred,"joules","power"]){
      const value=rawById(id);
      if(!value||value.closest("[hidden]"))continue;
      const row=value.closest(".resource-row");
      if(row&&!next.includes(row))next.push(row);
      if(next.length===2)break;
    }
    if(next.length===focusedRows.length&&next.every((row,i)=>row===focusedRows[i]))return;
    for(const row of focusedRows)row.classList.remove("focus-resource");
    for(const row of next)row.classList.add("focus-resource");
    focusedRows=next;
  }

  function renderGlobal() {
    renderOnlineCompensation();
    const published=context.getCommittedRates?.();
    const rateStatus={...getCatchUpStatus(),rateStale:published?.stale,rateStopped:published?.stopped};
    const gain = published?.rates?.joulesPerSecond ?? null;
    const passivePowerGain = published?.rates?.powerPerSecond ?? null;
    const passiveManaGain = published?.rates?.manaPerSecond ?? null;
    const passiveImmortalPowerGain = published?.rates?.immortalPowerPerSecond ?? null;
    setTextIfChanged(byId("game-version"), `v${GAME_VERSION}`);
    setTextIfChanged(byId("joules"), format(state.joules));
    setTextIfChanged(byId("power"), format(state.power));
    const singleUniverseScale = WIS.Meta.UniverseCoefficients.singleUniverseActive(state);
    const fourthStepScale = WIS.Cultivation.Xiuzhen.fourthStepActive(state);
    const highMultiverseScale = WIS.Meta.HighMultiverse.active(state);
    const infiniteBoxScale = WIS.Cultivation.Xiuzhen.tenthStepActive(state);
    setTextIfChanged(byId("current-scale"), infiniteBoxScale ? "无限盒子" : highMultiverseScale ? "高阶多元" : fourthStepScale ? "多元宇宙" : singleUniverseScale ? "单体宇宙" : SCALE_THRESHOLDS[state.highestScaleIndex].name);
    setHiddenIfChanged(byId("next-scale-progress"), singleUniverseScale || highMultiverseScale);
    const nextScale = SCALE_THRESHOLDS[state.highestScaleIndex + 1];
    const nextScaleDetails = nextScale ? scaleRequirementDetails(state.highestScaleIndex + 1, state) : null;
    setTextIfChanged(byId("next-scale-progress"), singleUniverseScale || highMultiverseScale ? "" : nextScaleDetails
      ? `下一量级：${nextScale.name}（基础 ${format(nextScaleDetails.baseRequirement, 0)}${!eqBN(nextScaleDetails.rewardMultiplier, ONE) ? `；黑洞挑战奖励 ×${format(nextScaleDetails.rewardMultiplier, 5)}` : ""}${!eqBN(nextScaleDetails.blackHoleMultiplier, ONE) ? `；黑洞倍率 ×${format(nextScaleDetails.blackHoleMultiplier, 3)}` : ""}；实际需求 ${format(nextScaleDetails.actualRequirement, 0)} 战力）`
      : "已达到当前量级系统上限");
    setTextIfChanged(byId("joules-rate"), committedRateText("joules",state.joules,gain,rateStatus));
    setTextIfChanged(byId("power-rate"), committedRateText("power",state.power,passivePowerGain,rateStatus));
    setHiddenIfChanged(byId("power-rate"), false);
    setHiddenIfChanged(byId("mana-resource"), !immortalCultivationActive() || !state.qiRefiningUnlocked);
    setTextIfChanged(byId("mana"), format(state.mana));
    setTextIfChanged(byId("mana-rate"), committedRateText("mana",state.mana,passiveManaGain,rateStatus));
    setHiddenIfChanged(byId("mana-rate"), false);
    setHiddenIfChanged(byId("immortal-power-resource"), !immortalPowerUnlocked());
    setTextIfChanged(byId("immortal-power"), format(state.immortalPower));
    setTextIfChanged(byId("immortal-power-rate"), committedRateText("immortal-power",state.immortalPower,passiveImmortalPowerGain,rateStatus));
    setHiddenIfChanged(byId("immortal-power-rate"), false);
    renderAdditionalResources(published);
    updateNavigation();
  }

  // Local presentation snapshots only. Never used by explore()/settlement.
  // Only automatic presentation work backs off. First/explicit requests keep
  // their normal paint, retry and continuation contract; no ledger is written.
  const currentPreviewOwner = () => context.previewOwner?.() ?? runtime.getState();
  function previewBacklogActive() {
    let pending = 0;
    for (const part of runtime.getState().core?.runtime?.timeLedger?.pendingContinuousTime || []) {
      pending += Math.max(0, Number(part.clock) || 0);
      if (pending >= 0.15) return true;
    }
    return false;
  }
  function previewRefreshDelay(urgent = false) {
    return !urgent && previewBacklogActive() ? 5000 : 1000;
  }
  function previewContinuationDelay(urgent = false) {
    // First/explicit results already yield through setTimeout after each bounded
    // slice. Do not add a full frame of idle time to every arithmetic checkpoint.
    return urgent ? 0 : previewBacklogActive() ? 100 : 16;
  }
  let previewBacklogSeen = false;
  function syncPreviewBacklog() {
    const active = previewBacklogActive();
    if (previewBacklogSeen && !active) {
      // Retain displayed values, but request one final fresh snapshot as soon
      // as online debt leaves the throttled range (also covers an empty queue).
      // Clearing ordinary debt must not discard an unfinished snapshot.
      for (const snapshot of explorationPreviews.values()) snapshot.dirty = true;
      explorationPreviewAttempts.clear();
      sourcePreviewAttempts = new WeakMap();
      const training = heavyPreviewCache.get(rawById('conversion-preview'));
      if (training) training.at = -Infinity;
      dirtyPages.add(activePage);
    }
    previewBacklogSeen = active;
  }
  const explicitPreviewRequests = new Set();
  const explorationPreviews = new Map();
  const explorationPreviewWorks = new Map();
  const explorationPreviewAttempts = new Map();
  let explorationPreviewGeneration = 0;
  let previewPublication = null;
  let explorationPreviewRefreshPending = false;
  const firstExplorationPreviewPending = new Set();
  let firstExplorationPreviewReady = null;
  // rAF itself precedes paint. Run the exact query in the following task,
  // after the current high-value page has had its rendering opportunity.
  const afterExplorationPreviewPaint = callback =>
    window.requestAnimationFrame(() => window.setTimeout(callback, 0));
  function requestFirstExplorationPreview(key, element) {
    if (firstExplorationPreviewPending.has(key)) return;
    firstExplorationPreviewPending.add(key);
    afterExplorationPreviewPaint(() => {
      firstExplorationPreviewPending.delete(key);
      if (document.hidden || !previewVisible(element)) return;
      // Read the current state only now. No captured values/Evaluation survive
      // this scheduling boundary, so load replacement cannot publish old data.
      firstExplorationPreviewReady = key;
      try { renderPreview({urgent:true}); }
      finally { firstExplorationPreviewReady = null; }
    });
  }
  const explorationStructureFields = [
    "qiRefiningUnlocked", "foundationUnlocked", "goldenCoreUnlocked", "advancedRealmLevel",
    "activeChallenge", "permanentRootLevel", "scatterRetentionLevel", "reincarnationCount",
    "scatterRebuildLevel", "reincarnationEffectLevel",
    "largeScaleAdaptationPurchased", "scaleUnificationPurchased",
    "trueSpiritTransformationLevel", "immortalLifeUnlocked", "manaLiquefactionUnlocked",
    "manaSolidificationUnlocked", "techniqueUnlocked", "divineAbilityMasteryUnlocked",
    "goldenSealScriptUnlocked", "silverTadpoleScriptUnlocked", "spiritWorldAscensionUnlocked",
    "flyingEscapeUnlocked", "divineSenseUnlocked", "demonRealmJourneyUnlocked",
    "spiritTravelVoidUnlocked", "daoTimeLawUnlocked", "daoLawUnityUnlocked",
    "daoAssimilationUnlocked", "daoDomainUnlocked", "immortalApertureLevel", "lawUnlocked"
  ];
  let explorationStructureState = null, explorationStructureKey = null, explorationProgressLayer = null;
  function markExplorationPreviewDirty(resetRetry = true, explicit = resetRetry) {
    cancelExplorationPreviewWorks(resetRetry);
    if(explicit)for(const key of ['breathing','tribulation','action','training'])explicitPreviewRequests.add(key);
    for (const snapshot of explorationPreviews.values()) snapshot.dirty = true;
  }
  function cancelExplorationPreviewWorks(resetRetry = true) {
    previewPublication = null;
    cancelSourcePreviewWorks(resetRetry);
    if(resetRetry)explorationPreviewAttempts.clear();
    explorationPreviewGeneration++;
    for(const entry of explorationPreviewWorks.values()){entry.unsubscribe?.();entry.scope.cancel();entry.detailWork?.cancel();entry.detailEffects?.cancel();entry.previewWork?.cancel();entry.previewEffects?.cancel();entry.manaScope?.cancel();}
    explorationPreviewWorks.clear();
  }
  function publishPreview({urgent = false} = {}) {
    // Completion must release the host task before refreshing the page. Keep a
    // single request, fenced by the same lifecycle as the immutable preview.
    const owner=currentPreviewOwner();
    if(previewPublication&&previewPublication.owner===owner&&previewPublication.page===activePage){previewPublication.urgent ||= urgent;return;}
    const request={owner,page:activePage,generation:explorationPreviewGeneration,urgent};
    previewPublication=request;
    window.setTimeout(()=>{
      if(previewPublication!==request)return;
      previewPublication=null;
      if(request.owner!==currentPreviewOwner()||request.generation!==explorationPreviewGeneration||request.page!==activePage||document.hidden||importTransaction||explorationHoldActive||context.isDeferredActionPending?.())return;
      renderPreview(request);
    },0);
  }
  function renderPreview({urgent = false} = {}) {
    // A new preview changes text, not page structure. A structural request
    // would invalidate the cache revision it has just published.
    runtime.call(!urgent && previewBacklogActive() ? 'render' : 'renderImmediately',WIS.Core.Amount?.enabled()?undefined:activePage);
  }
  function startExplorationPreviewWork(key,element) {
    const first=!explorationPreviews.has(key),explicit=explicitPreviewRequests.has(key);
    explicitPreviewRequests.delete(key);
    const last=explorationPreviewAttempts.get(key);
    const urgent=!explorationPreviews.has(key)||!last||last.urgent===true;
    if(WIS.Core.Amount?.enabled())explorationPreviewAttempts.set(key,{at:performance.now(),urgent});
    const original=runtime.getState(),snapshot=WIS.Core.State.cloneForSimulation(original);
    const entry={original,snapshot,owner:currentPreviewOwner(),urgent,first,explicit,retry:explorationPreviewAttempts.get(key),generation:explorationPreviewGeneration,scope:WIS.Power.ScaleLogic.createDeferredDynamicRateScope(),startedAt:Date.now()};
    explorationPreviewWorks.set(key,entry);
    if(key==='breathing'&&WIS.Core.Amount?.enabled()&&!WIS.Simulation.MathWorker){entry.detailEffects=WIS.Core.Effects.createFrozenScope(snapshot);entry.detailWork=WIS.Core.CertifiedRankMath.createWork(()=>runtime.withState(snapshot,()=>entry.detailEffects.run(()=>joulesForNextBaseMana())));}
    const cancel=()=>{entry.unsubscribe?.();entry.scope.cancel();entry.detailWork?.cancel();entry.detailEffects?.cancel();entry.previewWork?.cancel();entry.previewEffects?.cancel();entry.manaScope?.cancel();if(explorationPreviewWorks.get(key)===entry)explorationPreviewWorks.delete(key);};
    const current=()=>explorationPreviewWorks.get(key)===entry&&entry.generation===explorationPreviewGeneration&&currentPreviewOwner()===entry.owner&&!importTransaction&&!document.hidden&&previewVisible(element)&&!explorationHoldActive&&!context.isDeferredActionPending?.();
    const calculate=()=>{
      const valueQuery=()=>key==='breathing'?{mana:Immortal.breathingManaGainProgressive(),...(entry.detailWork?{nextManaJ:entry.detailWork.result()}: {})}:explorationPreviewValues({includeFinal:key==='action'});
      const C=WIS.Core.CertifiedRankMath,whole=WIS.Core.Amount?.enabled();
      const value=whole?C.task('action-preview-value',function*(){return yield ()=>entry.manaScope?entry.manaScope.run(valueQuery):valueQuery();}):valueQuery();
      const recordsQuery=()=>key==='breathing'?WIS.UI.SourcePreview.query(['breathing'],snapshot,{actionFinals:{breathing:value.mana}}):key==='action'?WIS.UI.SourcePreview.query(['exploration'],snapshot,{actionFinals:{exploration:value.mana}}):null;
      const records=whole?C.task('action-preview-records',function*(){return yield recordsQuery;}):recordsQuery();
      return {value,records,calculatedAt:entry.startedAt,dirty:entry.refreshAfterCompletion===true};
    };
    if(key==='breathing'&&WIS.Core.Amount?.enabled()&&WIS.Simulation.MathWorker){
      entry.previewWork=WIS.Simulation.MathWorker.createWork('breathing-preview',snapshot,{}, {
        isCurrent:current,local:()=>WIS.Simulation.PureMathWork.create('breathing-preview',snapshot,{}, {isCurrent:current})
      });
    } else if(WIS.Core.Amount?.enabled()){
      entry.manaScope=Immortal.createManaPreviewScope?.(snapshot);
      entry.previewEffects=WIS.Core.Effects.createFrozenScope(snapshot);
      entry.previewWork=WIS.Core.CertifiedRankMath.createWork(()=>entry.previewEffects.run(()=>runtime.withEvaluationState(snapshot,()=>{
        const attempt=entry.scope.attempt(calculate);if(!attempt.done)throw Error('协作预览缺少已完成的积分子任务');return attempt.value;
      })),{isCurrent:current});
    }
    const run=()=>{
      if(!current()){cancel();if(WIS.Core.Amount?.enabled())window.setTimeout(()=>{if(explorationPreviewAttempts.get(key)===entry.retry&&!document.hidden&&previewVisible(element))publishPreview({urgent:entry.urgent});},previewRefreshDelay(entry.urgent));return;}
      // Backlog can start after the first-paint callback was queued.
      try {
        // The 3ms deadline is soft: on slow hosts, admit a bounded minimum
        // so entering the evaluation scope cannot consume every slice.
        if(entry.detailWork){const detail=entry.detailWork.advance({deadline:performance.now()+3,maximumOperations:256,minimumOperations:32});if(!detail.done){window.setTimeout(run,previewContinuationDelay(entry.urgent));return;}}
        if(entry.previewWork){
          const next=entry.previewWork.advance({deadline:performance.now()+3,maximumOperations:256,minimumOperations:32});
          if(!next.done){if(!entry.previewWork.waiting?.())window.setTimeout(run,previewContinuationDelay(entry.urgent));return;}
          const value={...entry.previewWork.result(),sampledAt:entry.startedAt,calculatedAt:Date.now(),dirty:entry.refreshAfterCompletion===true};explorationPreviews.set(key,value);if(entry.retry)entry.retry.urgent=false;cancel();if(key==='breathing')renderBreathingPreviewResult(value,element);else publishPreview({urgent:entry.urgent});return;
        }
        const progress=entry.scope.advance(performance.now()+3);
        if(!progress.done){window.setTimeout(run,0);return;}
        const attempt=entry.scope.attempt(()=>runtime.withState(snapshot,calculate));
        if(!attempt.done){window.setTimeout(run,0);return;}
        explorationPreviews.set(key,attempt.value);cancel();publishPreview({urgent:entry.urgent});
      }catch(error){cancel();explorationPreviews.set(key,{error:error.message,records:null,calculatedAt:WIS.Core.Amount?.enabled()?Date.now():entry.startedAt,dirty:false});if(entry.retry)entry.retry.urgent=false;if(key==='breathing')renderBreathingPreviewResult(explorationPreviews.get(key),element);else publishPreview({urgent:entry.urgent});}
    };
    entry.unsubscribe=entry.previewWork?.onReady?.(()=>window.setTimeout(run,0));
    // Even cheap previews start in another host task. Long integrations yield
    // inside their work and never retain an Evaluation across callbacks.
    window.setTimeout(run,0);
  }
  function syncExplorationPreviewStructure() {
    const current = runtime.getState(), owner = currentPreviewOwner();
    // Discrete UI event detection also covers automation and load replacement.
    // No resource balances, elapsed time, treasure amounts or Effect revision.
    const key = [current.cultivation.active, current.cultivation.additional, current.powerSystem.active,
      current.cultivation.systems.immortal?.xiuzhen?.realm,
      ...explorationStructureFields.map(field => current[field]),
      current.unlockedAchievements.seizeFoundation, current.unlockedAchievements.greatLuo,
      ...Object.values(current.challengeCompletions || {})].join("|");
    if (owner !== explorationStructureState || key !== explorationStructureKey) {
      const resetRetry=!WIS.Core.Amount?.enabled()||key!==explorationStructureKey;
      explorationStructureState = owner; explorationStructureKey = key; explorationProgressLayer = current.currentQiLayer;
      // New sessions/discrete structure retire work. Continuous online commits
      // keep the immutable sample alive until it publishes.
      markExplorationPreviewDirty(resetRetry,false);
    } else if (explorationProgressLayer !== current.currentQiLayer) {
      explorationProgressLayer = current.currentQiLayer;
      // Automatic layer growth can be faster than a complete preview proof.
      // Finish this same-session immutable sample, then request a fresh one;
      // actions never use these presentation results as settlement inputs.
      for (const snapshot of explorationPreviews.values()) snapshot.dirty = true;
      for (const entry of explorationPreviewWorks.values()) entry.refreshAfterCompletion = true;
      for (const entry of sourcePreviewWorks.values()) entry.refreshAfterCompletion = true;
      const training = heavyPreviewCache.get(rawById('conversion-preview'));
      if (training) training.at = -Infinity;
    }
  }
  function explorationPreviewSnapshot(key, element) {
    if (document.hidden || !previewVisible(element)) return null;
    syncExplorationPreviewStructure();
    // The formal action still settles exactly; only its presentation is merged.
    if (explorationHoldActive || context.isDeferredActionPending?.()) return null;
    let snapshot = explorationPreviews.get(key);
    if(key==="breathing"&&snapshot&&Date.now()-snapshot.calculatedAt>=(snapshot.error?5000:previewRefreshDelay()))snapshot.dirty=true;
    if(explorationPreviewWorks.has(key))return snapshot||null;
    if (explorationPreviewRefreshPending) return snapshot || null;
    if (!snapshot && firstExplorationPreviewReady !== key) {
      requestFirstExplorationPreview(key, element);
      return null;
    }
    if (!snapshot || snapshot.dirty) {
      const last=explorationPreviewAttempts.get(key),elapsed=performance.now()-last?.at;
      if(WIS.Core.Amount?.enabled()&&last!==undefined&&elapsed>=0&&elapsed<previewRefreshDelay(last.urgent))return snapshot||null;
      startExplorationPreviewWork(key,element);
    }
    return snapshot;
  }
  // Programmatic refresh remains available; there is no manual UI button.
  function requestExplorationPreviewRefresh(element = rawById("exploration-preview")) {
    markExplorationPreviewDirty();
    if (document.hidden || !previewVisible(element) || explorationPreviewRefreshPending) return;
    explorationPreviewRefreshPending = true;
    afterExplorationPreviewPaint(() => {
      explorationPreviewRefreshPending = false;
      if (!document.hidden && previewVisible(element)) publishPreview({urgent:true});
    });
  }

  function explorationPreviewValues({ includeFinal = true } = {}) {
    const powerCost = explorationPowerCost();
    const available = Immortal.explorationEnabled() && gteBN(powerCost, EXPLORATION_MINIMUM_POWER_COST);
    const rawAmount = available ? rawExplorationAmountForCost(powerCost) : ZERO;
    const amount = mulBN(rawAmount, divineSenseMultiplier());
    const tribulationPreview = minorTribulationPreviewForExploration(amount);
    const mana = includeFinal && available
      ? Immortal.explorationManaGainProgressive(powerCost, amount, tribulationPreview.manaExponent)
      : ZERO;
    return { powerCost, available, rawAmount, amount, tribulationPreview, mana, canExplore: available && gteBN(mana, ONE) };
  }

  function breathingNextBaseManaRequirementText(nextJ, currentJ) {
    const value = WIS.UI.ActionView.nextManaRequirement(nextJ, currentJ);
    if (value.status === "pending") return "正在计算下一档需求…";
    if (value.status === "unavailable") return "暂时无法计算下一档需求。";
    return `下一档基础法力所需：${format(value.amount, 0)} J`;
  }
  function showSourcePreviewFailure(element, error) {
    const failure = WIS.UI.ActionView?.previewFailure(error) || {
      code: error.code || "preview-unavailable", message: "暂时无法计算收益。", details: String(error.message || error)
    };
    setTextIfChanged(element, failure.message);
    if (element.ownerDocument?.createElement) {
      let details = element.parentElement?.querySelector(".calculation-details");
      if (!details) {
        details = element.ownerDocument.createElement("details"); details.className = "calculation-details";
        const summary = element.ownerDocument.createElement("summary"); summary.textContent = "查看计算详情";
        details.append(summary, element.ownerDocument.createElement("pre")); element.after(details);
      }
      details.hidden = false; details.querySelector("pre").textContent = failure.details;
    }
    return failure;
  }

  function previewVisible(element) {
    if (!element || element === skippedRenderElement) return false;
    for (let node = element; node; node = node.parentElement) {
      if (node.hidden || node.tagName === "DETAILS" && !node.open) return false;
      if ((node.classList?.contains("page") || node.classList?.contains("cultivation-subpage")) && !node.classList.contains("active")) return false;
    }
    return true;
  }
  function heavyPreviewDue(element) {
    const previous = heavyPreviewCache.get(element), current = runtime.getState();
    return renderingStructure || !previous || previous.owner !== currentPreviewOwner() ||
      previous.revision !== structureRevision || Date.now() - previous.at >= HEAVY_PREVIEW_REFRESH_MS;
  }
  function rememberPreview(element, records) {
    heavyPreviewCache.set(element, { state:runtime.getState(), owner:currentPreviewOwner(), revision:structureRevision, at:Date.now(), records });
  }
  function setPreviewText(element, compute) {
    if (!previewVisible(element) || !heavyPreviewDue(element)) return;
    setTextIfChanged(element, compute());
    rememberPreview(element);
  }
  function cancelSourcePreviewWorks(resetRetry = true) {
    if(resetRetry)sourcePreviewAttempts=new WeakMap();
    for(const entry of sourcePreviewWorks.values()){entry.unsubscribe?.();entry.work?.cancel();entry.effects?.cancel();}sourcePreviewWorks.clear();
  }
  let trainingBaseAffordable = null;
  function syncTrainingPreviewBoundary(element) {
    // Read the complete balance, never the rounded display. Crossing the fixed
    // base threshold is an action-availability event, not an automatic refresh.
    const affordable = WIS.Core.Resources.canAfford('core.joules', 10, runtime.getState());
    if (trainingBaseAffordable !== null && affordable !== trainingBaseAffordable) {
      const entry = sourcePreviewWorks.get(element);
      entry?.unsubscribe?.(); entry?.work?.cancel(); entry?.effects?.cancel();
      sourcePreviewWorks.delete(element);
      sourcePreviewAttempts.delete(element);
      // A completed preview crossing the action threshold is not a first automatic preview.
      if (heavyPreviewCache.has(element)) explicitPreviewRequests.add('training');
      heavyPreviewCache.delete(element);
    }
    trainingBaseAffordable = affordable;
    return affordable;
  }
  function sameSourcePreviewRequest(a, b) {
    return !!a && a.ids.length === b.ids.length && a.ids.every((id, i) => id === b.ids[i]) &&
      a.options.assumeUnlocked === b.options.assumeUnlocked &&
      Object.keys(a.options.actionFinals || {}).length === Object.keys(b.options.actionFinals || {}).length &&
      Object.entries(a.options.actionFinals || {}).every(([key, value]) => value === b.options.actionFinals?.[key]);
  }
  function scheduleSourcePreview(element, sourceIds, options = {}) {
    const request = { ids: Array.isArray(sourceIds) ? [...sourceIds] : [sourceIds],
      options: { ...options, actionFinals: options.actionFinals ? { ...options.actionFinals } : null } };
    const existing = sourcePreviewWorks.get(element);
    if (existing) {
      if (existing.current() && sameSourcePreviewRequest(existing.request, request)) return;
      existing.cancel();
      if (!sameSourcePreviewRequest(existing.request, request)) sourcePreviewAttempts.delete(element);
    }
    const first = !heavyPreviewCache.has(element), explicit = request.ids.some(id => explicitPreviewRequests.has(id));
    if (first) setTextIfChanged(element, '正在计算收益…');
    if (document.hidden || importTransaction || !previewVisible(element) || explorationHoldActive || context.isDeferredActionPending?.()) return;
    const last = sourcePreviewAttempts.get(element), elapsed = performance.now() - last?.at;
    if (last !== undefined && sameSourcePreviewRequest(last.request, request) && elapsed >= 0 && elapsed < previewRefreshDelay(last.urgent)) return;
    const urgent = first || !last || last.urgent === true;
    for (const id of request.ids) explicitPreviewRequests.delete(id);
    const retry = { at: performance.now(), urgent, request }; sourcePreviewAttempts.set(element, retry);
    const original = runtime.getState(), revision = structureRevision, generation = explorationPreviewGeneration;
    const entry = { original, owner:currentPreviewOwner(), revision, urgent, first, explicit, request, work: null, effects: null };
    sourcePreviewWorks.set(element, entry);
    const current = () => sourcePreviewWorks.get(element) === entry && currentPreviewOwner() === entry.owner &&
      structureRevision === revision && !document.hidden && !importTransaction && previewVisible(element) &&
      !explorationHoldActive && !context.isDeferredActionPending?.();
    const cancel = () => { entry.unsubscribe?.(); entry.work?.cancel(); entry.effects?.cancel(); if (sourcePreviewWorks.get(element) === entry) sourcePreviewWorks.delete(element); };
    entry.current = current; entry.cancel = cancel;
    const run = () => {
      if (!current()) {
        cancel();
        window.setTimeout(() => {
          if (sourcePreviewAttempts.get(element) === retry && !document.hidden && !importTransaction && previewVisible(element) && !explorationHoldActive && !context.isDeferredActionPending?.()) publishPreview({ urgent: entry.urgent });
        }, previewRefreshDelay(entry.urgent));
        return;
      }
      try {
        if (!entry.work) {
          const snapshot = WIS.Core.State.cloneForSimulation(original);
          const local=()=>WIS.Simulation.PureMathWork.create('source-preview',snapshot,request,{isCurrent:current});
          // Keep unmeasured card previews local; these three action sources are heavy.
          entry.work=WIS.Simulation.MathWorker&&request.ids.some(id=>['training','fitness','rock'].includes(id))?WIS.Simulation.MathWorker.createWork('source-preview',snapshot,request,{local,isCurrent:current}):local();
          entry.unsubscribe=entry.work.onReady?.(()=>window.setTimeout(run,0));
        }
        const next = entry.work.advance({ deadline: performance.now() + 3, maximumOperations: 256, minimumOperations: entry.urgent ? 128 : 32 });
        if (!next.done) { if(!entry.work.waiting?.())window.setTimeout(run, previewContinuationDelay(entry.urgent)); return; }
        const { records, nextPowerJ } = entry.work.result();
        if (!current()) { cancel(); return; }
        const details = element.parentElement?.querySelector?.(".calculation-details");
        if (details) details.hidden = true;
        WIS.UI.SourcePreview.writeRecords(element, records, format, request.options);
        rememberPreview(element, records);
        Object.assign(heavyPreviewCache.get(element), { nextPowerJ, request, generation, ...(entry.refreshAfterCompletion ? { at: -Infinity } : {}) });
        retry.urgent = false; cancel(); if(request.ids.includes('training'))renderTrainingPreviewControls(syncTrainingPreviewBoundary(element));
      } catch (error) {
        if (current()) {
          const failure = showSourcePreviewFailure(element, error);
          rememberPreview(element, undefined);
          Object.assign(heavyPreviewCache.get(element), { request, generation, error: failure });
          retry.urgent = false;
          cancel(); if(request.ids.includes('training'))renderTrainingPreviewControls(syncTrainingPreviewBoundary(element));
          return;
        }
        cancel();
      }
    };
    afterExplorationPreviewPaint(run);
  }
  function writeSourcePreview(elementId, sourceIds, assumeUnlocked = false, actionFinals = null) {
    const element = byId(elementId);
    if (!previewVisible(element)) return [];
    // Rendering only reads published presentation results. Formal actions still
    // compute their own synchronous Preview; this cache never feeds settlement.
    const cached = heavyPreviewCache.get(element);
    const request = { ids: Array.isArray(sourceIds) ? sourceIds : [sourceIds], options: { assumeUnlocked, actionFinals } };
    if (heavyPreviewDue(element) || cached?.generation !== explorationPreviewGeneration || !sameSourcePreviewRequest(cached?.request, request)) {
      scheduleSourcePreview(element, sourceIds, request.options);
    }
    return heavyPreviewCache.get(element)?.records || [{ final: ZERO }];
  }

  // Completion changes only preview text and its dependent controls.
  function renderTrainingPreviewControls(trainingBaseReady) {
      const cachedTraining = heavyPreviewCache.get(byId("conversion-preview"));
      const nextPowerJ = WIS.Core.Amount?.enabled()?cachedTraining?.nextPowerJ:joulesForNextBasePower();
      setTextIfChanged(byId("next-power-j"), cachedTraining?.error ? "暂时无法计算下一档需求。" :
        nextPowerJ === undefined ? "正在计算下一档需求…" : `下一点基础战力所需：${format(nextPowerJ, 0)} J`);
      const view = WIS.UI.ActionView.training({ enough: trainingBaseReady, busy: context.isDeferredActionPending?.() === true, previewGain: cachedTraining?.records?.[0]?.final });
      setTextIfChanged(byId("train-button"), view.label);
      setDisabledIfChanged(byId("train-button"), !view.enabled);
      setTextIfChanged(byId("training-availability"), view.reason);
      byId("train-button").setAttribute("aria-busy", view.reasonCode === "busy" ? "true" : "false");
  }
  function renderBreathingPreviewResult(snapshot,breathingElement) {
      breathingElement.classList.add("source-gain-preview");
      if(snapshot?.records){setTextIfChanged(breathingElement,WIS.UI.SourcePreview.text(snapshot.records,format));const details=breathingElement.parentElement?.querySelector(".calculation-details");if(details)details.hidden=true;}
      else if (snapshot?.error) showSourcePreviewFailure(breathingElement, { message: snapshot.error });
      else setTextIfChanged(breathingElement, "正在计算收益…");
      const nextManaJ = WIS.Core.Amount?.enabled()?snapshot?.value?.nextManaJ:joulesForNextBaseMana();
      setTextIfChanged(byId("next-mana-j"), snapshot?.error ? "暂时无法计算下一档需求。" : breathingNextBaseManaRequirementText(nextManaJ,state.joules));
      // Only the completed formal action decides gain eligibility.
      const breathingBusy=context.isDeferredActionPending?.()===true;
      setTextIfChanged(byId("breathing-button"),breathingBusy?"计算中…":"吐纳");
      byId("breathing-button").setAttribute("aria-busy",breathingBusy?"true":"false");
      setDisabledIfChanged(byId("breathing-button"),ltBN(state.joules,3000));
  }
  // Presentation only: these level controls depend on upgrades/achievements,
  // not online balances. Never feed this retained view into a formal purchase.
  // Cap effects: scale biologicalQuantification/destroyCountry and immortal longevity/auraIntoBody.
  // A newly registered provider takes the conservative uncached path.
  const actionLevelProviders = WIS.Core.Effects.providerIds?.().join('|') ?? null;
  let actionLevelPresentation = null;
  function actionLevelPresentationSnapshot() {
    const a = state.unlockedAchievements || {};
    const key = [session?.displayOwner?.() ?? currentPreviewOwner(), structureRevision, state.powerSystem?.active,
      WIS.Core.Amount?.enabled(), WIS.Core.Runtime?.getMathPolicy?.(),
      state.cultivation?.active, state.activeChallenge, state.equalHeavenLongevityUnlocked,
      state.longevityLevel, state.goldenCoreLongevityLevel, state.longevity800Level, state.auraIntoBodyUnlocked,
      state.runningLevel, state.rockLevel, state.humanGhostTransformationPurchased,
      state.ghostManTransformationPurchased, state.continentSplitPurchased,
      state.enduranceEnhancementPurchased, state.hyperRegenerationPurchased,
      state.biologicalQuantificationPurchased, state.rockStrikePurchased,
      state.mountainCollapsePurchased, state.earthSplitPurchased, state.destroyCountryPurchased,
      a.trueBrick, a.trueScale2, a.scale7];
    const reusable = actionLevelProviders !== null && WIS.Core.Effects.providerIds?.().join('|') === actionLevelProviders;
    if (reusable && actionLevelPresentation?.key.every((value, i) => Object.is(value, key[i]))) return actionLevelPresentation;
    const fitnessCap = fitnessLevelCap(), rockCap = rockLevelCap();
    const fitnessLevel = effectiveFitnessLevel(), rockLevel = effectiveRockLevel();
    const nextRunningCost = runningCost(), nextRockCost = rockCost();
    const view = { key, fitnessCap, rockCap, nextRunningCost, nextRockCost,
      fitnessText: fitnessLevel !== state.runningLevel
        ? `升级等级：${state.runningLevel}/${fitnessCap}；加成后按 ${fitnessLevel} 级计算`
        : `当前：${state.runningLevel}/${fitnessCap}级`,
      rockText: rockLevel !== state.rockLevel
        ? `升级等级：${state.rockLevel}/${rockCap}；加成后按 ${rockLevel} 级计算`
        : `当前：${state.rockLevel}/${rockCap}级`,
      runningCostText: `消耗 ${formatCost(nextRunningCost)} 战力`,
      rockCostText: `消耗 ${formatCost(nextRockCost)} 战力` };
    actionLevelPresentation = view; // Publish only after every calculation succeeds.
    return view;
  }
  function renderPageContent(pageName) {
    const renderActions = pageName === "actions";
    const renderUpgrades = pageName === "upgrades";
    const renderCultivation = pageName === "cultivation";
    const renderRealms = renderCultivation && activeCultivationPage === "realms";
    const renderAbilities = renderCultivation && activeCultivationPage === "abilities";
    const renderTreasures = pageName === "treasures";
    const renderStatistics = pageName === "statistics";
    let nextFoundationCost;
    let nextGoldenCoreCost;
    let nextQiSpellCost;
    let nextLongevityCost;
    let nextFoundationSpellCost;
    let nextGoldenCoreLongevityCost;
    let nextLongevity800Cost;
    let nextHeavenlyTreasureCost;
    let nextMysticHeavenlyTreasureCost;
    let nextImmortalApertureCost;
    let nextTrueSpiritTransformationCost;
    let immortalSelected;
    let actionLevels;

    if (renderActions) {
      // A missing presentation result must not lock out explicit training.
      // The action's cooperative work proves final gain before spending;
      // automatic first previews continue to yield to online debt.
      const trainingBaseReady = syncTrainingPreviewBoundary(byId("conversion-preview"));
      const first=state.highestScaleIndex===0&&!hasAchievement("powerOne");
      setHiddenIfChanged(byId("training-goal"),!first);
      if(first){
        const amount=WIS.Core.BigNum.min(state.joules,10).toNumber();
        const meter=byId("training-meter");
        if(meter.value!==amount)meter.value=amount;
        const shown=format(state.joules,1);
        setTextIfChanged(byId("training-goal-value"),(trainingBaseReady?"10":Number(shown)>=10?"<10":shown)+" / 10 J");
      }
      writeSourcePreview("conversion-preview", "training", false);
      renderTrainingPreviewControls(trainingBaseReady);
    }
    if (renderUpgrades) {
      const gym = gymMultiplier();
      const exercise = exerciseMultiplier();
      const transcendent = transcendentMultiplier();
      const gymPotential = mulBN(gymPotentialMultiplier(), sonicMovementMultiplier());
      const exercisePotential = mulBN(exercisePotentialMultiplier(), extremeExerciseEffectMultiplier());
      const transcendentPotential = transcendentPotentialMultiplier();
    setPreviewText(byId("gym-preview"), () => `${state.gymPurchased ? "当前：" : "解锁后："}J 获取 ×${format(state.gymPurchased ? gym : gymPotential, 2)}`);
    setPreviewText(byId("exercise-preview"), () => `${state.exercisePurchased ? "当前：" : "解锁后："}J 获取 ×${format(state.exercisePurchased ? exercise : exercisePotential, 2)}`);
    setPreviewText(byId("transcendent-preview"), () => `${state.transcendentPurchased ? "当前：" : "解锁后："}战力获取 ×${format(WIS.Cultivation.Martial.huntianValue(state,1,state.transcendentPurchased ? transcendent : transcendentPotential), 2)}`);
    writeSourcePreview("focus-preview", "focus", true);
    renderBaseMultiplier("breathing-method", "跑步", state.breathingMethodPurchased, "kuHai");
    renderBaseMultiplier("extreme-exercise", "运动", state.extremeExercisePurchased, "mingQuan");
    }
    if (renderActions) {
      const levelView = actionLevels = actionLevelPresentationSnapshot();
      const { fitnessCap, nextRunningCost } = levelView;
    setTextIfChanged(byId("running-level"), levelView.fitnessText);
    writeSourcePreview("running-rate", "fitness", false);
    setTextIfChanged(byId("running-cost"), levelView.runningCostText);
    setTextIfChanged(byId("buy-running"), state.runningLevel >= fitnessCap ? "已达上限" : "升级");
    setDisabledIfChanged(byId("buy-running"), state.runningLevel >= fitnessCap || !canAffordPower(nextRunningCost));
    setHiddenIfChanged(byId("running-action"), ltBN(state.totalPower, 1));
    }
    if (renderUpgrades) {
    setHiddenIfChanged(byId("brick-upgrades"), !state.brickUnlocked && state.scatterRetentionLevel < 2);
    setHiddenIfChanged(byId("wall-upgrades"), !state.wallUnlocked && state.scatterRetentionLevel < 3);
    setHiddenIfChanged(byId("house-upgrades"), state.highestScaleIndex < 3);
    setHiddenIfChanged(byId("building-upgrades"), state.highestScaleIndex < 4);
    setHiddenIfChanged(byId("street-upgrades"), state.highestScaleIndex < 5);
    setHiddenIfChanged(byId("city-upgrades"), state.highestScaleIndex < 6);
    setHiddenIfChanged(byId("country-upgrades"), state.highestScaleIndex < 7);
    setHiddenIfChanged(byId("continent-upgrades"), state.highestScaleIndex < 8);
    setHiddenIfChanged(byId("surface-upgrades"), state.highestScaleIndex < 9);
    setHiddenIfChanged(byId("star-upgrades"), state.highestScaleIndex < 10);
    setHiddenIfChanged(byId("stellar-upgrades"), state.highestScaleIndex < 11);
    setHiddenIfChanged(byId("galaxy-upgrades"), state.highestScaleIndex < 12);
    setHiddenIfChanged(byId("supercluster-upgrades"), state.highestScaleIndex < 13);
    setHiddenIfChanged(byId("cosmic-upgrades"), state.highestScaleIndex < 14);
    }
    if (renderActions) {
      const levelView = actionLevels;
      const { rockCap, nextRockCost } = levelView;
    setHiddenIfChanged(byId("rock-action"), !state.wallUnlocked);
    setHiddenIfChanged(byId("ghost-back-action"), !state.ghostBackPurchased);
    toggleClassIfChanged(byId("ghost-back-action"), "purchased", state.ghostBackActive);
    setTextIfChanged(byId("ghost-back-description"), WIS.Cultivation.Martial.active(state) && WIS.Cultivation.Martial.get(state).abilities.shenQiao ? "激活时提升战力获取，J 获取不变。" : "激活时降低J获取，提升战力获取。");
    setTextIfChanged(byId("ghost-back-effect"), `激活时：J ×${format(WIS.Power.ScaleLogic.ghostBackJMultiplier(state,true),2)}；战力 ×${format(WIS.Cultivation.Martial.huntianValue(state,3,WIS.Power.ScaleLogic.ghostBackPowerMultiplier(state,true)),2)}`);
    setTextIfChanged(byId("ghost-back-state"), state.ghostBackActive ? "当前已激活" : "当前未激活");
    setTextIfChanged(byId("toggle-ghost-back"), state.ghostBackActive ? "关闭" : "激活");
    setDisabledIfChanged(byId("toggle-ghost-back"), !state.ghostBackPurchased);
    setTextIfChanged(byId("rock-level"), levelView.rockText);
    writeSourcePreview("rock-rate", "rock", false);
    setTextIfChanged(byId("rock-cost"), levelView.rockCostText);
    setTextIfChanged(byId("buy-rock"), state.rockLevel >= rockCap ? "已达上限" : "升级");
    setDisabledIfChanged(byId("buy-rock"), state.rockLevel >= rockCap || !canAffordPower(nextRockCost));
    }
    if (renderUpgrades) {
      const huntian = (tier,value,base=1) => WIS.Cultivation.Martial.huntianValue(state,tier,value,base);
      const waterPotential = huntian(2,waterPotentialJMultiplier());
      const naturalStrengthPotential = huntian(2,naturalStrengthPotentialMultiplier());
      const myStylePotential = huntian(3,myStylePotentialFitnessMultiplier());
      const intuitionPotential = huntian(3,intuitionPotentialFocusMultiplier());
      const carbonLimitPotential = huntian(3,carbonLimitPotentialFitnessBonus(),0);
      const nextMindDivisionCost = mindDivisionCost();
    setPreviewText(byId("water-preview"), () => `${state.waterPurchased ? "当前：" : "解锁后："}J 获取 ×${format(waterPotential, 2)}`);
    writeSourcePreview("ghost-brain-preview", "ghostBrain", true);
    setPreviewText(byId("natural-strength-preview"), () => `${state.naturalStrengthPurchased ? "当前：" : "解锁后："}战力获取 ×${format(naturalStrengthPotential, 2)}`);
    setPreviewText(byId("mental-power-preview"), () => `${state.mentalPowerPurchased ? "当前：集中比例" : "解锁后：集中比例"} ${state.mentalPowerPurchased ? `${(focusPercent() * 100).toFixed(1)}%` : "+"+format(huntian(2,1,0),2)+"个百分点"}`);
    setPreviewText(byId("life-power-preview"), () => `${state.lifePowerPurchased ? "当前：" : "解锁后："}健身倍率 ×${format(huntian(2,1.50),3)}`);
    setPreviewText(byId("my-style-preview"), () => `${state.myStylePurchased ? "当前：" : "解锁后："}健身倍率 ×${format(myStylePotential, 2)}`);
    setPreviewText(byId("intuition-preview"), () => `${state.intuitionPurchased ? "当前：" : "解锁后："}集中倍率 ×${format(intuitionPotential, 2)}`);
    setPreviewText(byId("sonic-movement-preview"), () => `${state.sonicMovementPurchased ? "当前：" : "解锁后："}跑步倍率 ×${format(state.sonicMovementPurchased ? sonicMovementMultiplier() : sonicMovementPotentialMultiplier(), 2)}`);
    setPreviewText(byId("carbon-limit-preview"), () => `${state.carbonLimitPurchased ? "当前：" : "解锁后："}健身倍率加法 +${format(carbonLimitPotential, 2)}`);
    writeSourcePreview("killing-intent-preview", "killingIntent", true);
    setPreviewText(byId("biological-quantification-preview"), () => `${state.biologicalQuantificationPurchased ? "当前：" : "解锁后："}健身 J ×${format(huntian(7,12),3)}；健身上限 +${Math.floor(huntian(7,30,0))}`);
    setPreviewText(byId("ghost-man-transformation-preview"), () => `${state.ghostManTransformationPurchased ? "当前：" : "解锁后："}打岩生效等级 ${state.ghostManTransformationPurchased ? effectiveRockLevel() : `${effectiveRockLevel()} + ${Math.floor(huntian(7,state.runningLevel,0))}`}`);
    setPreviewText(byId("destroy-country-preview"), () => `${state.destroyCountryPurchased ? "当前：" : "解锁后："}打岩 ×${format(huntian(7,1e4),3)}；打岩上限 +${Math.floor(huntian(7,50,0))}`);
    setPreviewText(byId("human-ghost-transformation-preview"), () => `${state.humanGhostTransformationPurchased ? "当前：" : "解锁后："}健身生效等级 ${state.humanGhostTransformationPurchased ? effectiveFitnessLevel() : `${state.runningLevel} + ${Math.floor(huntian(7,state.rockLevel,0))}`}`);
    setPreviewText(byId("killing-intent-substance-preview"), () => `${state.killingIntentSubstancePurchased ? "当前：" : "解锁后："}杀气提取比例 ×${format(mulBN(huntian(7,5),WIS.Cultivation.Martial.abilityMultiplier(state,"daoPalace")),3)}`);
    setPreviewText(byId("energy-cycle-preview"), () => `${state.energyCyclePurchased ? "当前：" : "解锁后："}鬼脑来源 ×${format(mulBN(huntian(7,12),WIS.Cultivation.Martial.abilityMultiplier(state,"daoPalace")),3)}`);
    setPreviewText(byId("mountain-shatter-preview"), () => `${state.mountainShatterPurchased ? "当前：" : "解锁后："}战力区域 ^${format(huntian(7,1.015),3)}`);
    setPreviewText(byId("bioenergy-preview"), () => `${state.bioenergyPurchased ? "当前：" : "解锁后："}J 区域 ×${format(huntian(7,3),3)}`);
    writeSourcePreview("elementalization-preview", "elementalization", true);
    setPreviewText(byId("killing-intent-perception-preview"), () => `${state.killingIntentPerceptionPurchased ? "当前：" : "解锁后："}杀气提取比例 ${(state.killingIntentPerceptionPurchased ? killingIntentExtractionRatio() : huntian(8,5e-4,5e-7)) * 100}%`);
    setPreviewText(byId("killing-intent-wave-preview"), () => `${state.killingIntentWavePurchased ? "当前：" : "解锁后："}杀气来源 ^${format(huntian(8,killingIntentWavePotentialExponent()), 3)}`);
    writeSourcePreview("ultimate-intent-preview", "ultimateIntent", true);
    setPreviewText(byId("brain-domain-development-preview"), () => `${state.brainDomainDevelopmentPurchased ? "当前：" : "解锁后："}鬼脑来源 ^${format(huntian(8,brainDomainDevelopmentPotentialExponent()), 3)}`);
    setPreviewText(byId("continent-split-preview"), () => `${state.continentSplitPurchased ? "当前：" : "解锁后："}打岩生效等级 +${format(huntian(8,Math.pow(state.rockLevel, 1.8),0))}`);
    setPreviewText(byId("continent-collapse-preview"), () => `${state.continentCollapsePurchased ? "当前：" : "解锁后："}打岩来源 ^${format(huntian(8,continentCollapsePotentialExponent()), 3)}`);
    setPreviewText(byId("wave-eye-preview"), () => `${state.waveEyePurchased ? "当前：" : "解锁后："}杀气来源 ^${format(huntian(9,1.75),3)}`);
    setPreviewText(byId("elemental-awakening-preview"), () => `${state.elementalAwakeningPurchased ? "当前：" : "解锁后："}元素化来源 ^${format(huntian(9,1.52),3)}`);
    setPreviewText(byId("moonfall-preview"), () => `${state.moonfallPurchased ? "当前：" : "解锁后："}打岩来源 ×${format(huntian(9,50),3)}`);
    setPreviewText(byId("flow-state-preview"), () => `${state.flowStatePurchased ? "当前：" : "解锁后："}极意来源 ×${format(huntian(9,flowUltimateIntentMultiplier()), 3)}`);
    setPreviewText(byId("selfhood-preview"), () => `${state.selfhoodPurchased ? "当前：" : "解锁后："}极意来源 ^${format(huntian(9,1.04),3)}`);
    setPreviewText(byId("freedom-preview"), () => `${state.freedomPurchased ? "当前：" : "解锁后："}极意来源 ^${format(huntian(9,1.03),3)}`);
    setPreviewText(byId("chicxulub-meteorite-preview"), () => `${state.chicxulubMeteoritePurchased ? "当前：" : "解锁后："}战力区域 ×${format(huntian(9,10),3)}`);
    setPreviewText(byId("planet-will-preview"), () => scaleUpgradePreviewText("planetWill", state, format));
    byId("planet-will-preview").title = "按当前资源估算，未预扣购买费用。";
    setPreviewText(byId("star-spirit-preview"), () => scaleUpgradePreviewText("starSpirit", state, format));
    byId("star-spirit-preview").title = "按当前资源估算，未预扣购买费用。";
    setPreviewText(byId("star-shatter-preview"), () => scaleUpgradePreviewText("starShatter", state, format));
    byId("star-shatter-preview").title = "按当前资源估算，未预扣购买费用。";
    setPreviewText(byId("space-quake-preview"), () => `${state.spaceQuakePurchased ? "当前：" : "解锁后："}爆星软上限损失 ×${format(huntian(10,0.97),3)}`);
    setPreviewText(byId("selfless-preview"), () => `${state.selflessPurchased ? "当前：" : "解锁后："}极意来源 ×${format(huntian(10,CONFIG.starEnhancements.selfless.ultimateIntentMultiplier))}`);
    setPreviewText(byId("supernatural-fire-preview"), () => scaleUpgradePreviewText("supernaturalFire", state, format));
    byId("supernatural-fire-preview").title = "按当前资源估算，未预扣购买费用。";
    setPreviewText(byId("five-spirit-stone-preview"), () => (state.fiveSpiritStonePurchased ? "当前：已解锁五灵石获取资格" : "解锁后：极意有效时每秒积累五灵石进度") + (huntian(10,1,0)>1 ? "，进度 ×"+format(huntian(10,1,0),3) : ""));
    const currentJBaseSoftcapExponent = resourceSoftcapBaseExponent(state.joules);
    const potentialSelfSuppressionExponent = selfSuppressionJExponentFromBase(currentJBaseSoftcapExponent);
    setPreviewText(byId("self-suppression-preview"), () => `${state.selfSuppressionPurchased ? "当前：" : "解锁后："}J区域 ^${huntian(10,state.selfSuppressionPurchased ? selfSuppressionJExponent() : potentialSelfSuppressionExponent).toFixed(5)}（空间震前基础软上限 ^${formatSoftcapExponent(currentJBaseSoftcapExponent)}）`);
    setPreviewText(byId("stellar-furnace-preview"), () => `${state.stellarFurnacePurchased ? "当前：" : "解锁后："}J 区域 ×${format(huntian(10,1e12),3)}`);
    setPreviewText(byId("stellar-treasure-seeking-preview"), () => scaleUpgradePreviewText("stellarTreasureSeeking", state, format));
    byId("stellar-treasure-seeking-preview").title = "按当前资源估算，未预扣购买费用。";
    setPreviewText(byId("gravitational-collapse-preview"), () => `${state.gravitationalCollapsePurchased ? "当前：" : "解锁后："}战力区域 ×${format(huntian(10,1e12),3)}`);
    setPreviewText(byId("galactic-return-preview"), () => `${state.galacticReturnPurchased ? "当前：" : "解锁后："}J 区域 ×${format(huntian(10,1e12),3)}`);
    setPreviewText(byId("stellar-sea-gift-preview"), () => `${state.stellarSeaGiftPurchased ? "当前：" : "解锁后："}可堆叠宝物获得数量 ×2${huntian(12,1,0)>1 ? "，常规宝物进度 ×"+format(huntian(12,1,0),3) : ""}`);
    setPreviewText(byId("stellar-resonance-preview"), () => `${state.stellarResonancePurchased ? "当前：" : "解锁后："}战力区域 ×${format(huntian(10,1e4),3)}`);
    setPreviewText(byId("great-attractor-preview"), () => `${state.greatAttractorPurchased ? "当前：" : "解锁后："}J 区域 ^${format(huntian(10,1.02),3)}`);
    setPreviewText(byId("large-scale-adaptation-preview"), () => `${state.largeScaleAdaptationPurchased ? "当前：" : "解锁后："}古戈尔惩罚强度 ×${format(huntian(10,0.95),3)}`);
    setPreviewText(byId("supercluster-collapse-preview"), () => `${state.superclusterCollapsePurchased ? "当前：" : "解锁后："}战力区域 ^${format(huntian(10,1.02),3)}`);
    setPreviewText(byId("cosmic-web-preview"), () => `${state.cosmicWebPurchased ? "当前：" : "解锁后："}J 区域 ^${format(huntian(10,1.03),3)}`);
    setPreviewText(byId("scale-unification-preview"), () => `${state.scaleUnificationPurchased ? "当前：" : "解锁后："}古戈尔惩罚强度 ×${format(huntian(10,0.85),3)}`);
    setPreviewText(byId("spacetime-framework-preview"), () => `${state.spacetimeFrameworkPurchased ? "当前：" : "解锁后："}战力区域 ^${format(huntian(10,1.03),3)}`);
    setPreviewText(byId("rock-strike-preview"), () => `${state.rockStrikePurchased ? "当前：" : "解锁后："}打岩来源 ×${format(huntian(4,2),3)}；等级上限 +${Math.floor(huntian(4,20,0))}`);
    setPreviewText(byId("high-speed-metabolism-preview"), () => `${state.highSpeedMetabolismPurchased ? "当前：" : "解锁后："}锻炼来源 ×${format(huntian(4,1.75),3)}`);
    setPreviewText(byId("endurance-enhancement-preview"), () => `${state.enduranceEnhancementPurchased ? "当前：" : "解锁后："}健身倍率 ×${format(huntian(4,2),3)}；等级上限 +${Math.floor(huntian(4,20,0))}`);
    setPreviewText(byId("bullet-time-preview"), () => `${state.bulletTimePurchased ? "当前：" : "解锁后："}战力获取 ×${format(huntian(4,1.5),3)}`);
    setPreviewText(byId("dynamic-focus-preview"), () => `${state.dynamicFocusPurchased ? "当前：" : "解锁后："}集中倍率 ×${format(huntian(4,1.5),3)}`);
    setPreviewText(byId("super-perception-preview"), () => `${state.superPerceptionPurchased ? "当前：" : "解锁后："}直感倍率 ×${format(huntian(5,1.50),3)}`);
    setPreviewText(byId("invulnerable-preview"), () => `${state.invulnerablePurchased ? "当前：" : "解锁后："}健身来源 ^${format(huntian(5,1.15),3)}`);
    setPreviewText(byId("regeneration-preview"), () => `${state.regenerationPurchased ? "当前：" : "解锁后："}健身倍率 ×${regenerationFitnessMultiplier().toFixed(2)}`);
    setPreviewText(byId("superpower-preview"), () => `${state.superpowerPurchased ? "当前：" : "解锁后："}战力区域 ^${superpowerExponent().toFixed(2)}`);
    setPreviewText(byId("super-speed-thinking-preview"), () => `${state.superSpeedThinkingPurchased ? "当前：" : "解锁后："}杀气倍率 ×${format(huntian(5,5.00),3)}`);
    setPreviewText(byId("mountain-collapse-preview"), () => `${state.mountainCollapsePurchased ? "当前：" : "解锁后："}打岩来源 ^${mountainCollapseExponent().toFixed(3)}；等级上限 +${Math.floor(huntian(5,20,0))}`);
    setPreviewText(byId("mind-division-preview"), () => `当前：${state.mindDivisionLevel}/3级；集中比例 ${(focusPercent() * 100).toFixed(1)}%`);
    setTextIfChanged(byId("mind-division-cost"), state.mindDivisionLevel >= 3 ? "已达到等级上限" : `消耗 ${formatCost(nextMindDivisionCost)} 战力`);
    setTextIfChanged(byId("buy-mind-division"), state.mindDivisionLevel >= 3 ? "已达上限" : "升级");
    setDisabledIfChanged(byId("buy-mind-division"), !state.focusPurchased || state.mindDivisionLevel >= 3 || !canAffordPower(nextMindDivisionCost));
    toggleClassIfChanged(byId("mind-division-upgrade"), "purchased", state.mindDivisionLevel >= 3);
    setPreviewText(byId("hyper-regeneration-preview"), () => `${state.hyperRegenerationPurchased ? "当前：" : "解锁后："}再生 ×${format(huntian(5,5)+huntian(6,10,0),3)}；健身上限 +${Math.floor(huntian(6,20,0))}`);
    setPreviewText(byId("superpower-evolution-preview"), () => `${state.superpowerEvolutionPurchased ? "当前：" : "解锁后："}异能指数 ${format(huntian(5,1.05)+huntian(6,.01,0),3)}`);
    setPreviewText(byId("earth-split-preview"), () => `${state.earthSplitPurchased ? "当前：" : "解锁后："}崩山指数 ${(huntian(5,1.1) + huntian(6,0.02 * Math.log10(1 + (state.unlockedAchievements?.scale7 ? Math.floor(state.rockLevel*1.2) : state.rockLevel) / 10),0)).toFixed(3)}；打岩上限 +${Math.floor(huntian(6,20,0))}`);
    setPreviewText(byId("mental-domain-preview"), () => `${state.mentalDomainPurchased ? "当前：" : "解锁后："}鬼脑来源倍率 ×${format(huntian(6,5),3)}`);
    setPreviewText(byId("godspeed-preview"), () => `${state.godspeedPurchased ? "当前：" : "解锁后："}音速移动指数 ${format(huntian(6,godspeedPotentialExponent()), 3)}；音速移动倍率 ×${format(mulBN(WIS.Core.BigNum.pow(huntian(3,3.8),huntian(6,godspeedPotentialExponent())),WIS.Cultivation.Martial.abilityMultiplier(state,"otherShore")), 2)}`);
    setPreviewText(byId("subtle-preview"), () => `${state.subtlePurchased ? "当前：" : "解锁后："}集中来源 ^${format(huntian(6,1.05),3)}`);
    setPreviewText(byId("sky-split-preview"), () => `${state.skySplitPurchased ? "当前：" : "解锁后："}鬼脑来源倍率 ×${format(huntian(6,skySplitPotentialMultiplier()), 2)}`);
    }
    if (renderActions) {
    setHiddenIfChanged(byId("breathing-action"), !immortalCultivationActive() || !state.qiRefiningUnlocked);
    setHiddenIfChanged(byId("exploration-action"), !immortalCultivationActive() || !state.goldenCoreUnlocked);
    if (immortalCultivationActive() && state.qiRefiningUnlocked && previewVisible(byId("breathing-preview"))) {
      const breathingElement = byId("breathing-preview");
      renderBreathingPreviewResult(explorationPreviewSnapshot('breathing',breathingElement),breathingElement);
    }
    if (immortalCultivationActive() && state.goldenCoreUnlocked) {
    const explorationBusy=context.isDeferredActionPending?.()===true;
    setTextIfChanged(byId("exploration-button"),explorationBusy?"计算中…":"探寻");
    byId("exploration-button").setAttribute("aria-busy",explorationBusy?"true":"false");
    setTextIfChanged(byId("exploration-cost"), "消耗当前 10% 战力，至少消耗 1M");
    // A stale low-yield preview must never prevent a newly valid live action.
    // The formal action is the authority for gain and payment eligibility.
    setDisabledIfChanged(byId("exploration-button"), !Immortal.explorationEnabled() ||
      ltBN(explorationPowerCost(), EXPLORATION_MINIMUM_POWER_COST));
    }
    }

    if (renderCultivation) {
    if (renderingStructure) ensureAdvancedRealmAbilityGroups();
    nextFoundationCost = foundationCost();
    nextGoldenCoreCost = goldenCoreCost();
    const cultivationSelected = Boolean(state.cultivation.active);
    immortalSelected = immortalCultivationActive();
    const cultivationBlocked = state.activeChallenge === "fiveMisfortunes";
    if (activePage === "cultivation") {
      for (const [name,id] of [["仙道","immortal"],["武道","martial"]]) {
        const card=document.querySelector(`[data-cultivation-card="${name}"]`), button=card.querySelector("button");
        const status=WIS.Cultivation.ImmortalLogic.cultivationSelectionStatus(state,id);
        toggleClassIfChanged(card,"selected",status==="selected");
        const label={selected:"已选择",challenge:"当前挑战中不可选择",locked:"未解锁"}[status];
        const secondary=state.cultivation.additional?.includes(id);
        setTextIfChanged(button,secondary ? "停止兼修"+name : label || (cultivationSelected?"兼修":"选择")+name);
        setDisabledIfChanged(button,!secondary && status!=="ready");
        button.dataset.selectionMode=secondary ? "stop" : "choose";
      }
    }
    if(activePage==='cultivation'){
      const I=WIS.Meta.Infinity,unlocked=I.has(state,'C7-1')||I.has(state,'C7-2'),locked=getCatchUpStatus().locked;
      setHiddenIfChanged(byId('cultivation-management'),!unlocked||!cultivationSelected);
      const primaryName = state.cultivation.active === "immortal" ? "仙道" : "武道";
      setTextIfChanged(byId('cultivation-reset'),state.cultivation.additional?.length ? "重置主修"+primaryName : "重置当前体系");
      for(const [id,target,upgrade] of [['cultivation-reset',null,'C7-1'],['cultivation-switch-immortal','immortal','C7-2'],['cultivation-switch-martial','martial','C7-2']]){
        setHiddenIfChanged(byId(id),!I.has(state,upgrade));setDisabledIfChanged(byId(id),locked||I.cultivationActionStatus(state,target)!=='ready');
      }
    }
    const selectedIds = WIS.Core.Registries.activeCultivationIds(state);
    const canAddSystem = hasAchievement("systemMastery") && selectedIds.length > 0;
    setHiddenIfChanged(byId("cultivation-choices"), cultivationSelected && !canAddSystem);
    setTextIfChanged(byId("cultivation-status"), cultivationSelected
      ? "已选择：" + selectedIds.map(id => ({immortal:"仙道",martial:"武道"}[id] || id)).join("、")
      : cultivationBlocked ? "五弊挑战中无法选择体系" : "尚未选择体系");
    setHiddenIfChanged(byId("immortal-progress"), !immortalSelected);
    if (renderRealms) {
    setHiddenIfChanged(byId("foundation-stage"), !state.qiRefiningUnlocked);
    setTextIfChanged(byId("foundation-cost"), qiRefiningChallengeActive()
      ? `下一层要求 ${formatCost(nextFoundationCost)} 法力`
      : `消耗 ${formatCost(nextFoundationCost)} 法力`);
    const qiChallengeActive = qiRefiningChallengeActive();
    const foundationStage = byId("foundation-stage");
    setTextIfChanged(foundationStage.querySelector("h2"), qiChallengeActive
      ? `炼气${format(state.currentQiLayer + 1, 0)}层`
      : "筑基");
    setTextIfChanged(foundationStage.querySelector(".item-content p"), qiChallengeActive
      ? "法力达到下一层要求后，可直接提升至当前可达的最高炼气层，不消耗法力。"
      : "百日筑基，吐纳更难获得法力，解除爆屋软上限。");
    setTextIfChanged(foundationStage.querySelector(".purchase-control span"), qiChallengeActive
      ? `当前炼气${format(state.currentQiLayer, 0)}层`
      : "进入筑基境界");
    setHiddenIfChanged(byId("golden-core-stage"), !state.foundationUnlocked);
    setTextIfChanged(byId("golden-core-cost"), `消耗 ${formatCost(nextGoldenCoreCost)} 法力`);
    ADVANCED_REALMS.forEach((realm, index) => {
      const unlocked = state.advancedRealmLevel > index;
      const isNextRealm = state.goldenCoreUnlocked && state.advancedRealmLevel === index;
      const resourceKey = advancedRealmResource(index);
      const resourceName = resourceKey === "immortalPower" ? "仙灵力" : "法力";
      const resourceAmount = resourceKey === "immortalPower" ? state.immortalPower : state.mana;
      setHiddenIfChanged(byId(`${realm.slug}-stage`), !state.goldenCoreUnlocked || index > state.advancedRealmLevel);
      setTextIfChanged(byId(`${realm.slug}-cost`), `消耗 ${formatCost(advancedRealmCost(index))} ${resourceName}`);
      updateOneTimeUnlock(`${realm.slug}-stage`, `unlock-${realm.slug}`, unlocked, isNextRealm && gteBN(resourceAmount, advancedRealmCost(index)));
      if (index === 9 && !unlocked && challengeCompletionCount("severSelfCorpse") < 1) {
        setTextIfChanged(byId(`${realm.slug}-cost`), `消耗 ${formatCost(advancedRealmCost(index))} 仙灵力；需先完成斩自我尸`);
        setDisabledIfChanged(byId(`unlock-${realm.slug}`), true);
      }
    });
    }
    if (renderAbilities) {
    nextQiSpellCost = qiSpellCost();
    nextLongevityCost = longevityCost();
    nextFoundationSpellCost = foundationSpellCost();
    nextGoldenCoreLongevityCost = goldenCoreLongevityCost();
    nextLongevity800Cost = longevity800Cost();
    nextHeavenlyTreasureCost = heavenlyTreasureCost();
    nextMysticHeavenlyTreasureCost = mysticHeavenlyTreasureCost();
    nextImmortalApertureCost = Immortal.immortalApertureCost();
    updateSortCost("qi-spell-ability", nextQiSpellCost, state.qiSpellLevel >= 3);
    updateSortCost("longevity-ability", nextLongevityCost, state.longevityLevel >= 2);
    updateSortCost("foundation-spell-ability", nextFoundationSpellCost, state.foundationSpellLevel >= 3);
    updateSortCost("golden-core-longevity-ability", nextGoldenCoreLongevityCost, state.goldenCoreLongevityLevel >= 2);
    updateSortCost("longevity-800-ability", nextLongevity800Cost, state.longevity800Level >= 4);
    updateSortCost("heavenly-treasure-ability", nextHeavenlyTreasureCost, state.heavenlyTreasureLevel >= 3);
    updateSortCost("mystic-heavenly-treasure-ability", nextMysticHeavenlyTreasureCost, state.mysticHeavenlyTreasureLevel >= 3);
    const retainedAbilitiesVisible = state.scatterRetentionLevel > 0;
    const rootDefinition = permanentRootDefinition();
    const rootIds = {
      "下品灵根": "low-grade-root",
      "中品灵根": "medium-grade-root",
      "上品灵根": "high-grade-root",
      "地灵根": "earth-root",
      "天灵根": "heaven-root"
    };
    const activeRootId = rootIds[rootDefinition.name];
    const nextRootStackCount = nextRealmRequirementStackCount();
    const rootStackCount = Math.min(3, Math.max(0, nextRootStackCount));
    const nextRootRequirementMultiplier = Math.pow(rootDefinition.requirementMultiplier, rootStackCount);
    setHiddenIfChanged(byId("root-abilities"), !immortalSelected);
    Object.values(rootIds).forEach((rootId) => {
      setHiddenIfChanged(byId(`${rootId}-ability`), rootId !== activeRootId);
    });
    setTextIfChanged(byId(`${activeRootId}-preview`), state.qiRefiningUnlocked
      ? `法力获取 ×${rootDefinition.manaMultiplier.toFixed(2)}`
      : `法力获取 ×${rootDefinition.manaMultiplier.toFixed(2)}（重新炼气后生效）`);
    setTextIfChanged(byId(`${activeRootId}-requirement`), state.qiRefiningUnlocked
      ? nextRealmResource() === "immortalPower"
        ? "后续仙灵力境界需求固定，不受灵根倍率影响"
        : `下次突破累计 ×${nextRootRequirementMultiplier.toFixed(3)}（最多叠加3层）`
      : `前三层境界要求每层 ×${rootDefinition.requirementMultiplier.toFixed(2)}，灵根永久保留`);
    setTextIfChanged(byId(`${activeRootId}-state`), state.qiRefiningUnlocked ? "已生效" : "等待炼气");
    setHiddenIfChanged(byId("qi-abilities"), !state.qiRefiningUnlocked && !retainedAbilitiesVisible);
    setPreviewText(byId("qi-bottleneck-preview"), () => !state.qiRefiningUnlocked
      ? "等待重新炼气，当前不生效"
      : state.foundationUnlocked
        ? "已失效，法力获取 ×1.00"
        : `当前法力获取 ×${bottleneckManaMultiplier(nextFoundationCost, true).toFixed(2)}`);
    setTextIfChanged(byId("qi-bottleneck-state"), !state.qiRefiningUnlocked ? "等待炼气" : state.foundationUnlocked ? "已失效" : "已生效");
    setTextIfChanged(byId("foundation-bottleneck-point"), `拐点：${format(nextFoundationCost, 0)} 法力`);
    setPreviewText(byId("immortal-life-preview"), () => state.immortalLifeUnlocked
      ? "当前：战力 ×0.95；法力 ×1.10"
      : "解锁后：战力 ×0.95；法力 ×1.10");
    setTextIfChanged(byId("immortal-life-cost"), `消耗 ${formatCost(IMMORTAL_LIFE_COST)} 法力`);
    setHiddenIfChanged(byId("foundation-abilities"), !state.foundationUnlocked && !retainedAbilitiesVisible && !circulationEffective());
    setPreviewText(byId("foundation-bottleneck-preview"), () => !state.foundationUnlocked
      ? "等待重新筑基，当前不生效"
      : state.goldenCoreUnlocked
        ? "已失效，法力获取 ×1.00"
        : `当前法力获取 ×${bottleneckManaMultiplier(nextGoldenCoreCost, true).toFixed(2)}`);
    setTextIfChanged(byId("foundation-bottleneck-state"), !state.foundationUnlocked ? "等待筑基" : state.goldenCoreUnlocked ? "已失效" : "已生效");
    setTextIfChanged(byId("golden-core-bottleneck-point"), `拐点：${format(nextGoldenCoreCost, 0)} 法力`);
    toggleClassIfChanged(byId("qi-spell-ability"), "purchased", state.qiSpellLevel >= 3);
    setTextIfChanged(byId("qi-spell-level"), `当前：${state.qiSpellLevel}/3级；本能力战力获取 ×${qiSpellPowerMultiplier().toFixed(2)}`);
    setTextIfChanged(byId("qi-spell-cost"), state.qiSpellLevel >= 3 ? "已达到等级上限" : `消耗 ${formatCost(nextQiSpellCost)} 法力`);
    setTextIfChanged(byId("buy-qi-spell"), state.qiSpellLevel >= 3 ? "已达上限" : "升级");
    setDisabledIfChanged(byId("buy-qi-spell"), !state.qiRefiningUnlocked || state.qiSpellLevel >= 3 || !canAffordMana(nextQiSpellCost));
    setPreviewText(byId("technique-preview"), () => `${state.techniqueUnlocked ? "当前：" : "解锁后："}法力 ×1.50；J ×1.50`);
    writeSourcePreview("circulation-preview", "circulation", true);
    setPreviewText(byId("mana-liquefaction-preview"), () => state.manaLiquefactionUnlocked
      ? "当前：法力 ×0.80；法力 J 来源 ×1.50；吐纳 J 曲线指数 +0.3"
      : "解锁后：法力 ×0.80；法力 J 来源 ×1.50；吐纳 J 曲线指数 +0.3");
    setTextIfChanged(byId("mana-liquefaction-cost"), `消耗 ${formatCost(MANA_LIQUEFACTION_COST)} 法力`);
    setHiddenIfChanged(byId("longevity-ability"), !state.foundationUnlocked && !retainedAbilitiesVisible);
    toggleClassIfChanged(byId("longevity-ability"), "purchased", state.longevityLevel >= 2);
    setTextIfChanged(byId("longevity-level"), `当前：${state.longevityLevel}/2级；健身上限 +${state.longevityLevel * 10}；本能力健身倍率 ×${additiveLevelMultiplier(state.longevityLevel, 2).toFixed(2)}`);
    setTextIfChanged(byId("longevity-cost"), state.longevityLevel >= 2 ? "已达到等级上限" : `消耗 ${formatCost(nextLongevityCost)} 法力`);
    setTextIfChanged(byId("buy-longevity"), state.longevityLevel >= 2 ? "已达上限" : "升级");
    setDisabledIfChanged(byId("buy-longevity"), !state.foundationUnlocked || state.longevityLevel >= 2 || !canAffordMana(nextLongevityCost));
    toggleClassIfChanged(byId("foundation-spell-ability"), "purchased", state.foundationSpellLevel >= 3);
    setTextIfChanged(byId("foundation-spell-level"), `当前：${state.foundationSpellLevel}/3级；本能力战力获取 ×${foundationSpellPowerMultiplier().toFixed(2)}`);
    setTextIfChanged(byId("foundation-spell-cost"), state.foundationSpellLevel >= 3 ? "已达到等级上限" : `消耗 ${formatCost(nextFoundationSpellCost)} 法力`);
    setTextIfChanged(byId("buy-foundation-spell"), state.foundationSpellLevel >= 3 ? "已达上限" : "升级");
    setDisabledIfChanged(byId("buy-foundation-spell"), !state.foundationUnlocked || state.foundationSpellLevel >= 3 || !canAffordMana(nextFoundationSpellCost));
    setHiddenIfChanged(byId("golden-core-abilities"), !state.goldenCoreUnlocked && !retainedAbilitiesVisible);
    const nascentSoulRequirement = advancedRealmCost(0);
    const nascentSoulUnlocked = state.advancedRealmLevel >= 1;
    setPreviewText(byId("golden-core-bottleneck-preview"), () => !state.goldenCoreUnlocked
      ? "等待重新结丹，当前不生效"
      : nascentSoulUnlocked
        ? "已失效，法力获取 ×1.00"
        : `当前法力获取 ×${bottleneckManaMultiplier(nascentSoulRequirement, true).toFixed(2)}`);
    setTextIfChanged(byId("golden-core-bottleneck-state"), !state.goldenCoreUnlocked ? "等待结丹" : nascentSoulUnlocked ? "已失效" : "已生效");
    setTextIfChanged(byId("nascent-soul-bottleneck-point"), `拐点：${format(nascentSoulRequirement, 0)} 法力`);
    ADVANCED_REALMS.slice(0, -1).forEach((realm, index) => {
      const nextRealm = ADVANCED_REALMS[index + 1];
      const currentRealmUnlocked = state.goldenCoreUnlocked && state.advancedRealmLevel > index;
      const nextRealmUnlocked = state.advancedRealmLevel > index + 1;
      const requirement = advancedRealmCost(index + 1);
      const usesImmortalPower = advancedRealmResource(index + 1) === "immortalPower";
      setHiddenIfChanged(byId(`${realm.slug}-abilities`), !advancedRealmAbilityGroupVisible(index));
      setTextIfChanged(byId(`${realm.slug}-bottleneck-preview`), !currentRealmUnlocked
        ? `等待重新${realm.name}，当前不生效`
        : nextRealmUnlocked
          ? usesImmortalPower
            ? realm.key === "daluo" ? "突破道祖，天人五衰已取消" : "本境界进度已完成"
            : "已失效，法力获取 ×1.00"
          : usesImmortalPower
            ? realm.key === "trueImmortal"
              ? `仙灵力进度 ${(immortalPowerProgressRatio() * 100).toFixed(2)}%；法力天人三衰 ^${immortalPowerManaSuppressionExponent().toFixed(3)}；J/战力天人三衰 ^${Immortal.celestialDeclineExponent().toFixed(3)}`
              : `仙灵力进度 ${(immortalPowerProgressRatio() * 100).toFixed(2)}%；天人五衰 ^${celestialFiveDeclineExponent().toFixed(3)}（已取代天人三衰）`
            : `当前法力获取 ×${bottleneckManaMultiplier(requirement, true).toFixed(2)}`);
      setTextIfChanged(byId(`${realm.slug}-bottleneck-state`), !currentRealmUnlocked
        ? `等待${realm.name}`
        : nextRealmUnlocked ? realm.key === "daluo" ? "已取消" : "已失效" : "境界自带");
      setTextIfChanged(byId(`${nextRealm.slug}-bottleneck-point`), `需求：${format(requirement, 0)} ${usesImmortalPower ? "仙灵力" : "法力"}`);
    });
    setPreviewText(byId("flying-escape-preview"), () => state.flyingEscapeUnlocked
      ? "当前普通探寻来源 ×10"
      : "解锁后：普通探寻来源 ×10");
    toggleClassIfChanged(byId("longevity-800-ability"), "purchased", state.longevity800Level >= 4);
    setTextIfChanged(byId("longevity-800-level"), `当前：${state.longevity800Level}/4级；健身上限 +${state.longevity800Level * 10}；本能力健身倍率 ×${additiveLevelMultiplier(state.longevity800Level, 8).toFixed(2)}`);
    setTextIfChanged(byId("longevity-800-cost"), state.longevity800Level >= 4 ? "已达到等级上限" : `消耗 ${formatCost(nextLongevity800Cost)} 法力`);
    setTextIfChanged(byId("buy-longevity-800"), state.longevity800Level >= 4 ? "已达上限" : "升级");
    setDisabledIfChanged(byId("buy-longevity-800"), state.advancedRealmLevel < 1 || state.longevity800Level >= 4 || !canAffordMana(nextLongevity800Cost));
    const naturalProgress = WIS.Cultivation.ExplorationProgress.view(state);
    const naturalTreasureCap = naturalProgress.cap;
    toggleClassIfChanged(byId("natural-treasure-ability"), "purchased", naturalProgress.atCap);
    setTextIfChanged(byId("natural-treasure-level"), `当前：${format(state.naturalTreasureLevel, 0)}/${format(naturalTreasureCap, 0)}级；法力获取 ×${format(naturalTreasureManaMultiplier(), 3)}`);
    if(naturalProgress.levelResidual.length)byId("natural-treasure-level").textContent+=`；另记等级余量 ${naturalProgress.levelResidual.map(w=>format(WIS.Meta.TreasureLedger.project(w),6)).join(" + ")}`;
    setTextIfChanged(byId("natural-treasure-chance"), naturalProgress.atCap
      ? "已达到等级上限"
      : `独立进度 ${format(naturalProgress.progress,6)} / ${naturalProgress.demand?format(naturalProgress.demand,6):"暂无法表示"} 有效探寻量；保留小数${naturalProgress.reason?"；"+naturalProgress.reason:""}`);
    setTextIfChanged(byId("natural-treasure-state"), !state.goldenCoreUnlocked
      ? "等待重新结丹"
      : naturalProgress.atCap ? "已达上限" : "仅可通过探寻升级");
    toggleClassIfChanged(byId("golden-core-longevity-ability"), "purchased", state.goldenCoreLongevityLevel >= 2);
    setTextIfChanged(byId("golden-core-longevity-level"), `当前：${state.goldenCoreLongevityLevel}/2级；健身上限 +${state.goldenCoreLongevityLevel * 10}；本能力健身倍率 ×${additiveLevelMultiplier(state.goldenCoreLongevityLevel, 4).toFixed(2)}`);
    setTextIfChanged(byId("golden-core-longevity-cost"), state.goldenCoreLongevityLevel >= 2 ? "已达到等级上限" : `消耗 ${formatCost(nextGoldenCoreLongevityCost)} 法力`);
    setTextIfChanged(byId("buy-golden-core-longevity"), state.goldenCoreLongevityLevel >= 2 ? "已达上限" : "升级");
    setDisabledIfChanged(byId("buy-golden-core-longevity"), !state.goldenCoreUnlocked || state.goldenCoreLongevityLevel >= 2 || !canAffordMana(nextGoldenCoreLongevityCost));
    setPreviewText(byId("mana-solidification-preview"), () => state.manaSolidificationUnlocked
      ? "当前：法力 ×0.90；战力 ×1.15；吐纳 J 曲线指数 +0.4"
      : "解锁后：法力 ×0.90；战力 ×1.15；吐纳 J 曲线指数 +0.4");
    setTextIfChanged(byId("mana-solidification-cost"), `消耗 ${formatCost(MANA_SOLIDIFICATION_COST)} 法力`);
    setPreviewText(byId("minor-technique-preview"), () => state.minorTechniqueUnlocked
      ? `已提供 +2个百分点；当前周天比例 ${format(mulBN(circulationPercent(), 100), 1)}%`
      : "解锁后：周天比例 6% → 8%");
    writeSourcePreview("magic-treasure-preview", "magicTreasure", true);
    setPreviewText(byId("material-control-preview"), () => `${state.materialControlUnlocked ? "当前：" : "解锁后："}法宝来源倍率 ×5.00`);
    setPreviewText(byId("divine-sense-preview"), () => `${state.divineSenseUnlocked ? "当前：" : "解锁后："}有效探寻量 ×1.25`);
    const greatCultivatorPreviewMultiplier = state.greatCultivatorUnlocked
      ? greatCultivatorJMultiplier()
      : additiveLevelMultiplier(cultivationRealmLevel(), 1.5);
    setPreviewText(byId("great-cultivator-preview"), () => `${state.greatCultivatorUnlocked ? "当前：" : "解锁后："}J 获取 ×${greatCultivatorPreviewMultiplier.toFixed(2)}（${cultivationRealmLevel()}个境界，内部加算）`);
    setPreviewText(byId("second-nascent-soul-preview"), () => state.secondNascentSoulUnlocked
      ? `当前周天最终比例 ${format(mulBN(circulationPercent(), 100), 1)}%（基础合计 ×1.8）`
      : "解锁后：周天最终比例 ×1.8");
    setHiddenIfChanged(byId("spirit-transformation-abilities"), !advancedRealmAbilityGroupVisible(1));
    const spiritWorldAscensionTreasureCap = addBN(naturalTreasureCap, state.spiritWorldAscensionUnlocked ? 0 : 10);
    setPreviewText(byId("spirit-world-ascension-preview"), () => `${state.spiritWorldAscensionUnlocked ? "当前：" : "解锁后："}探寻法力 ×${CONFIG.exploration.spiritWorldAscensionMultiplier}；天材地宝上限 ${spiritWorldAscensionTreasureCap}`);
    setPreviewText(byId("aura-control-preview"), () => `${state.auraControlUnlocked ? "当前：" : "解锁后："}吐纳法力获取 ×${format(auraControlPotentialMultiplier(), 2)}`);
    setPreviewText(byId("equal-heaven-longevity-preview"), () => `${state.equalHeavenLongevityUnlocked ? "当前：" : "解锁后："}健身 ×8；等级上限 +10`);
    setPreviewText(byId("five-elements-preview"), () => state.fiveElementsUnlocked
      ? `当前周天比例 ${format(mulBN(circulationPercent(), 100), 1)}%`
      : "解锁后：周天比例 +5个百分点");
    const abundantAuraPotentialExponent = breathingJCurveExponent() + (state.abundantAuraUnlocked
      ? 0
      : 0.8 + (state.manaLiquefactionUnlocked ? 0.4 : 0) + (state.manaSolidificationUnlocked ? 0.6 : 0));
    setPreviewText(byId("abundant-aura-preview"), () => `${state.abundantAuraUnlocked ? "当前：" : "解锁后："}吐纳 J 曲线指数 ${abundantAuraPotentialExponent.toFixed(1)}`);
    const currentTribulationManaExponent = minorTribulationExplorationManaExponent();
    const tribulationElement = byId("minor-tribulation-preview");
    const explorationSnapshot = explorationPreviewSnapshot("tribulation", tribulationElement);
    if (explorationSnapshot?.value) {
    const currentExplorationAmount = explorationSnapshot.value.amount;
    const nextTribulationPreview = explorationSnapshot.value.tribulationPreview;
    setPreviewText(byId("minor-tribulation-preview"), () => state.advancedRealmLevel >= 6
      ? "飞升仙界已使小天劫完全失效；负荷固定为0"
      : `小天劫负荷 ${format(state.minorTribulationExplorationLoad)}/${format(minorTribulationTriggerLoad())}；下次探寻约 +${format(currentExplorationAmount)}`);
    setTextIfChanged(byId("minor-tribulation-recovery"), state.advancedRealmLevel >= 6
      ? "战力与探寻均不再受小天劫影响"
      : `战力 ^${minorTribulationPowerExponent().toFixed(3)}；下次探寻法力 ^${nextTribulationPreview.manaExponent.toFixed(3)}（${nextTribulationPreview.triggered ? `本次触发，负荷强度 ${format(nextTribulationPreview.loadFactor)}` : `未触发，基础指数 ^${currentTribulationManaExponent.toFixed(3)}`}）`);
    }
    setPreviewText(byId("enhanced-minor-tribulation-preview"), () => state.advancedRealmLevel >= 3
      ? `当前：战力区域 ^${minorTribulationPowerExponent().toFixed(3)}；探寻基础指数 ${currentTribulationManaExponent.toFixed(3)}，触发区间 0.800～0.920，仅作用于本次探寻`
      : "等待炼虚");
    writeSourcePreview("brahma-demon-art-preview", "brahmaDemonArt", true);
    nextTrueSpiritTransformationCost = trueSpiritTransformationCost();
    setPreviewText(byId("true-spirit-transformation-preview"), () => `当前：${state.trueSpiritTransformationLevel}/5级；法力获取 ×${trueSpiritTransformationMultiplier().toFixed(2)}`);
    setTextIfChanged(byId("true-spirit-transformation-cost"), state.trueSpiritTransformationLevel >= 5
      ? "已达到等级上限"
      : `消耗 ${formatCost(nextTrueSpiritTransformationCost)} 法力`);
    setPreviewText(byId("silver-tadpole-script-preview"), () => state.silverTadpoleScriptUnlocked
      ? `当前小天劫门槛 ${format(minorTribulationTriggerLoad())}；探寻法力 ^${silverTadpoleScriptExplorationExponent().toFixed(2)}`
      : "解锁后：小天劫门槛 150 → 1500；探寻法力 ^1.06");
    setPreviewText(byId("void-refining-to-qi-preview"), () => `${state.voidRefiningToQiUnlocked ? "当前：" : "解锁后："}吐纳来源 ^1.06`);
    setPreviewText(byId("immortal-realm-divine-preview"), () => `${state.immortalRealmDivineAbilityUnlocked ? "当前：" : "解锁后："}吐纳法力获取 ×${format(immortalRealmDivineAbilityPotentialMultiplier(), 2)}`);
    setPreviewText(byId("spirit-refining-art-preview"), () => `${state.spiritRefiningArtUnlocked ? "当前：" : "解锁后："}法力 J 来源 ^1.06`);
    setPreviewText(byId("perfected-technique-preview"), () => `${state.perfectedTechniqueUnlocked ? "当前：" : "解锁后："}周天比例 ×1.5`);
    const heavenEarthAuraPreviewExponent = breathingJCurveExponent() + (state.heavenEarthAuraUnlocked ? 0 : 0.25);
    setPreviewText(byId("heaven-earth-aura-preview"), () => `${state.heavenEarthAuraUnlocked ? "当前：" : "解锁后："}吐纳 J 曲线指数 ${heavenEarthAuraPreviewExponent.toFixed(2)}`);
    setPreviewText(byId("divine-ability-mastery-preview"), () => `${state.divineAbilityMasteryUnlocked ? "当前：" : "解锁后："}全部法力 ×2.5`);
    setPreviewText(byId("dual-infant-unity-preview"), () => `${state.dualInfantUnityUnlocked ? "当前：" : "解锁后："}周天法力来源 ^1.08`);
    setPreviewText(byId("aura-into-body-preview"), () => `${state.auraIntoBodyUnlocked ? "当前：" : "解锁后："}健身 J ×20；健身上限 +40`);
    setPreviewText(byId("external-incarnation-preview"), () => `${state.externalIncarnationUnlocked ? "当前：" : "解锁后："}梵圣真魔功 ×5`);
    setPreviewText(byId("demon-realm-journey-preview"), () => `${state.demonRealmJourneyUnlocked ? "当前：" : "解锁后："}普通探寻 ×5；仙道宝物进度获取 ×3`);
    setPreviewText(byId("return-to-origin-preview"), () => `${state.returnToOriginUnlocked ? "当前：" : "解锁后："}J 区域 ^1.02`);
    setPreviewText(byId("natal-magic-treasure-preview"), () => `${state.natalMagicTreasureUnlocked ? "当前：" : "解锁后："}前期边际 ^${(state.natalMagicTreasureUnlocked ? magicTreasureManaExponent() : MAGIC_TREASURE_MANA_CURVE_CONFIG.earlyExponent).toFixed(2)}，平滑衰减至后期边际 ^${MAGIC_TREASURE_MANA_CURVE_CONFIG.lateExponent.toFixed(2)}`);
    setPreviewText(byId("perfected-technique-completion-preview"), () => `${state.perfectedTechniqueCompletionUnlocked ? "当前：" : "解锁后："}周天比例 ×1.5`);
    writeSourcePreview("roam-spirit-world-preview", "automaticExploration", true);
    setPreviewText(byId("descend-realm-preview"), () => `${state.descendRealmUnlocked ? "当前：" : "解锁后："}仙道宝物进度获取 ×${format(descendRealmPotentialTreasureMultiplier(), 3)}`);
    setPreviewText(byId("nascent-soul-completion-preview"), () => `${state.nascentSoulCompletionUnlocked ? "当前：" : "解锁后："}周天法力来源 ^1.08${state.dualInfantUnityUnlocked || state.nascentSoulCompletionUnlocked ? `（${state.nascentSoulCompletionUnlocked ? "当前合计" : "解锁后合计"} ^${(1.08 * (state.dualInfantUnityUnlocked ? 1.08 : 1)).toFixed(4)}）` : ""}`);
    setPreviewText(byId("spirit-travel-void-preview"), () => `${state.spiritTravelVoidUnlocked ? "当前：" : "解锁后："}强化小天劫门槛 ${format(state.spiritTravelVoidUnlocked ? minorTribulationTriggerLoad() : 150000)}`);
    setPreviewText(byId("golden-seal-script-preview"), () => `${state.goldenSealScriptUnlocked ? "当前：" : "解锁后："}法力区域 ×8`);
    setPreviewText(byId("ascend-immortal-world-preview"), () => state.advancedRealmLevel >= 6
      ? "已生效：小天劫失效；仙道宝物进度获取 ×3"
      : "等待真仙");
    toggleClassIfChanged(byId("immortal-spirit-power-ability"), "purchased", state.immortalSpiritPowerUnlocked);
    writeSourcePreview("immortal-spirit-power-preview", "immortalPower");
    setTextIfChanged(byId("immortal-spirit-power-state"), state.immortalSpiritPowerUnlocked ? "已自动解锁" : "等待真仙");
    setPreviewText(byId("undying-primordial-spirit-preview"), () => `${state.undyingPrimordialSpiritUnlocked ? "当前：" : "解锁后："}周天法力来源 ^1.03`);
    const currentImmortalApertureCap = immortalApertureCap();
    toggleClassIfChanged(byId("immortal-aperture-ability"), "purchased", state.immortalApertureLevel >= currentImmortalApertureCap);
    byId("immortal-aperture-ability").dataset.sortCost = String(state.immortalApertureLevel >= currentImmortalApertureCap ? Number.MAX_SAFE_INTEGER : nextImmortalApertureCost);
    setTextIfChanged(byId("immortal-aperture-level"), `当前：${state.immortalApertureLevel}/${currentImmortalApertureCap}级；仙灵力 ×${immortalApertureMultiplier().toFixed(3)}`);
    setTextIfChanged(byId("immortal-aperture-cost"), state.immortalApertureLevel >= currentImmortalApertureCap ? "已达到当前等级上限" : `消耗 ${formatCost(nextImmortalApertureCost)} 仙灵力`);
    setTextIfChanged(byId("buy-immortal-aperture"), state.immortalApertureLevel >= currentImmortalApertureCap ? "已达当前上限" : "升级");
    setDisabledIfChanged(byId("buy-immortal-aperture"), state.advancedRealmLevel < 6 || state.immortalApertureLevel >= currentImmortalApertureCap || !canAffordImmortalPower(nextImmortalApertureCost));
    setPreviewText(byId("xuan-immortal-body-preview"), () => `${state.xuanImmortalBodyUnlocked ? "当前：" : "解锁后："}梵圣真魔功 ^1.40`);
    const lawPreviewMultiplier = state.lawUnlocked
      ? lawImmortalPowerMultiplier()
      : lawImmortalPowerPotentialMultiplier();
    setPreviewText(byId("law-preview"), () => `${state.lawUnlocked ? "当前" : "解锁后"}：仙灵力获取 ×${format(lawPreviewMultiplier, 3)}`);
    writeSourcePreview("spirit-domain-preview", "spiritDomain", true);
    setPreviewText(byId("spirit-capture-return-preview"), () => `${state.spiritCaptureReturnUnlocked ? "当前" : "解锁后"}：仙灵力 ×${format(spiritCaptureReturnMultiplier(), 3)}`);
    setPreviewText(byId("flawless-jade-body-preview"), () => `五衰基础 ^${celestialFiveDeclineBaseExponent().toFixed(3)} → 实际 ^${celestialFiveDeclineExponent().toFixed(3)}`);
    setPreviewText(byId("soul-qualitative-change-preview"), () => `${state.soulQualitativeChangeUnlocked ? "当前" : "解锁后"}：吐纳来源 ×${format(soulQualitativeChangeMultiplier(), 3)}`);
    const advancedAbilityAvailability = (cost, requiredLevel, prerequisite = true) =>
      state.advancedRealmLevel >= requiredLevel && prerequisite && canAffordImmortalPower(cost);
    updateOneTimeUnlock("immortal-aperture-ii-ability", "unlock-immortal-aperture-ii", state.immortalApertureIIUnlocked, advancedAbilityAvailability(ADVANCED_IMMORTAL_ABILITY_COSTS.immortalApertureII, 7));
    updateOneTimeUnlock("spirit-domain-ability", "unlock-spirit-domain", state.spiritDomainUnlocked, advancedAbilityAvailability(ADVANCED_IMMORTAL_ABILITY_COSTS.spiritDomain, 7));
    updateOneTimeUnlock("threads-of-law-ability", "unlock-threads-of-law", state.threadsOfLawUnlocked, advancedAbilityAvailability(ADVANCED_IMMORTAL_ABILITY_COSTS.threadsOfLaw, 7));
    updateOneTimeUnlock("immortal-aperture-iii-ability", "unlock-immortal-aperture-iii", state.immortalApertureIIIUnlocked, advancedAbilityAvailability(ADVANCED_IMMORTAL_ABILITY_COSTS.immortalApertureIII, 7, state.immortalApertureIIUnlocked));
    updateOneTimeUnlock("spirit-capture-return-ability", "unlock-spirit-capture-return", state.spiritCaptureReturnUnlocked, advancedAbilityAvailability(ADVANCED_IMMORTAL_ABILITY_COSTS.spiritCaptureReturn, 7));
    updateOneTimeUnlock("indestructible-dharma-body-ability", "unlock-indestructible-dharma-body", state.indestructibleDharmaBodyUnlocked, advancedAbilityAvailability(ADVANCED_IMMORTAL_ABILITY_COSTS.indestructibleDharmaBody, 7));
    updateOneTimeUnlock("five-elements-treasure-ability", "unlock-five-elements-treasure", state.fiveElementsTreasureUnlocked, advancedAbilityAvailability(ADVANCED_IMMORTAL_ABILITY_COSTS.fiveElementsTreasure, 7));
    updateOneTimeUnlock("immortal-aperture-iv-ability", "unlock-immortal-aperture-iv", state.immortalApertureIVUnlocked, advancedAbilityAvailability(ADVANCED_IMMORTAL_ABILITY_COSTS.immortalApertureIV, 7, state.immortalApertureIIIUnlocked));
    updateOneTimeUnlock("immortal-aperture-v-ability", "unlock-immortal-aperture-v", state.immortalApertureVUnlocked, advancedAbilityAvailability(ADVANCED_IMMORTAL_ABILITY_COSTS.immortalApertureV, 8, state.immortalApertureIVUnlocked));
    updateOneTimeUnlock("law-affinity-ability", "unlock-law-affinity", state.lawAffinityUnlocked, advancedAbilityAvailability(ADVANCED_IMMORTAL_ABILITY_COSTS.lawAffinity, 8, state.threadsOfLawUnlocked));
    updateOneTimeUnlock("flawless-jade-body-ability", "unlock-flawless-jade-body", state.flawlessJadeBodyUnlocked, advancedAbilityAvailability(ADVANCED_IMMORTAL_ABILITY_COSTS.flawlessJadeBody, 8));
    updateOneTimeUnlock("spirit-domain-world-transformation-ability", "unlock-spirit-domain-world-transformation", state.spiritDomainWorldTransformationUnlocked, advancedAbilityAvailability(ADVANCED_IMMORTAL_ABILITY_COSTS.spiritDomainWorldTransformation, 8, state.spiritDomainUnlocked));
    updateOneTimeUnlock("immortal-aperture-vi-ability", "unlock-immortal-aperture-vi", state.immortalApertureVIUnlocked, advancedAbilityAvailability(ADVANCED_IMMORTAL_ABILITY_COSTS.immortalApertureVI, 8, state.immortalApertureVUnlocked));
    updateOneTimeUnlock("soul-qualitative-change-ability", "unlock-soul-qualitative-change", state.soulQualitativeChangeUnlocked, advancedAbilityAvailability(ADVANCED_IMMORTAL_ABILITY_COSTS.soulQualitativeChange, 8));
    updateOneTimeUnlock("immortal-aperture-vii-ability", "unlock-immortal-aperture-vii", state.immortalApertureVIIUnlocked, advancedAbilityAvailability(ADVANCED_IMMORTAL_ABILITY_COSTS.immortalApertureVII, 8, state.immortalApertureVIUnlocked));
    setPreviewText(byId("trinity-preview"), () => `${state.trinityUnlocked ? "当前：" : "解锁后："}仙灵力 ×${format(trinityImmortalPowerMultiplier(), 3)}`);
    setPreviewText(byId("unity-with-dao-preview"), () => `${state.unityWithDaoUnlocked ? "当前：" : "解锁后："}仙灵力区域 ^${format(unityWithDaoExponent(), 4)}`);
    setPreviewText(byId("law-origin-preview"), () => `${state.lawOriginUnlocked ? "当前：" : "解锁后："}最终法则倍率 ^1.20`);
    const lawCrystalDetails = lawCrystalFilamentDetails();
    setPreviewText(byId("law-crystal-filament-preview"), () => `当前法则倍率 ×${format(lawCrystalDetails.lawMultiplier)}；${state.lawCrystalFilamentUnlocked ? "当前" : "解锁后"}战力区域 ^${format(lawCrystalDetails.exponent, 5)}；渐近上限 ^${format(lawCrystalDetails.maximumExponent, 2)}`);
    setHiddenIfChanged(byId("dao-ancestor-abilities"), !daoAncestorActive());
    if (daoAncestorActive()) {
      setPreviewText(byId("dao-time-law-preview"), () => state.daoTimeLawUnlocked
        ? `当前：四类资源获取 ^${daoTimeLawExponent().toFixed(4)}（本次转生 ${formatElapsedTime(state.reincarnationElapsedSeconds)}）`
        : "解锁后：按本次转生时间提升四类资源");
      setPreviewText(byId("dao-law-unity-preview"), () => state.daoLawUnityUnlocked
        ? `当前：最终法则倍率 ^${CONFIG.immortalPower.daoAncestor.lawMultiplierExponent.toFixed(2)}；实际 ×${format(lawImmortalPowerMultiplier())}`
        : `解锁后：最终法则倍率 ^${CONFIG.immortalPower.daoAncestor.lawMultiplierExponent.toFixed(2)}`);
    writeSourcePreview("dao-power-preview", "daoPower", true);
      setPreviewText(byId("dao-assimilation-preview"), () => state.daoAssimilationUnlocked
        ? `当前：每层正常软上限损失保留 ×${daoAssimilationQ().toFixed(4)}`
        : "解锁后：逐层弱化正常量级软上限");
      setPreviewText(byId("dao-domain-preview"), () => state.daoDomainUnlocked
        ? `当前：灵域来源 ^${daoDomainExponent().toFixed(4)}`
        : "解锁后：灵域来源获得无上限指数");
    }
    updateOneTimeUnlock("dao-law-unity-ability", "unlock-dao-law-unity", state.daoLawUnityUnlocked, advancedAbilityAvailability(ADVANCED_IMMORTAL_ABILITY_COSTS.daoLawUnity, 10));
    updateOneTimeUnlock("dao-domain-ability", "unlock-dao-domain", state.daoDomainUnlocked, advancedAbilityAvailability(ADVANCED_IMMORTAL_ABILITY_COSTS.daoDomain, 10));
    updateOneTimeUnlock("dao-power-ability", "unlock-dao-power", state.daoPowerUnlocked, advancedAbilityAvailability(ADVANCED_IMMORTAL_ABILITY_COSTS.daoPower, 10));
    updateOneTimeUnlock("dao-time-law-ability", "unlock-dao-time-law", state.daoTimeLawUnlocked, advancedAbilityAvailability(ADVANCED_IMMORTAL_ABILITY_COSTS.daoTimeLaw, 10));
    updateOneTimeUnlock("dao-assimilation-ability", "unlock-dao-assimilation", state.daoAssimilationUnlocked, advancedAbilityAvailability(ADVANCED_IMMORTAL_ABILITY_COSTS.daoAssimilation, 10));
    updateOneTimeUnlock("trinity-ability", "unlock-trinity", state.trinityUnlocked, advancedAbilityAvailability(ADVANCED_IMMORTAL_ABILITY_COSTS.trinity, 9));
    updateOneTimeUnlock("unity-with-dao-ability", "unlock-unity-with-dao", state.unityWithDaoUnlocked, advancedAbilityAvailability(ADVANCED_IMMORTAL_ABILITY_COSTS.unityWithDao, 9));
    updateOneTimeUnlock("law-origin-ability", "unlock-law-origin", state.lawOriginUnlocked, advancedAbilityAvailability(ADVANCED_IMMORTAL_ABILITY_COSTS.lawOrigin, 9));
    updateOneTimeUnlock("law-crystal-filament-ability", "unlock-law-crystal-filament", state.lawCrystalFilamentUnlocked, advancedAbilityAvailability(ADVANCED_IMMORTAL_ABILITY_COSTS.lawCrystalFilament, 9));
    updateOneTimeUnlock("sever-three-corpses-ability", "unlock-sever-three-corpses", state.threeCorpseChallengesUnlocked, advancedAbilityAvailability(ADVANCED_IMMORTAL_ABILITY_COSTS.severThreeCorpses, 9));
    updateOneTimeUnlock("ultimate-immortal-aperture-ability", "unlock-ultimate-immortal-aperture", state.ultimateImmortalApertureUnlocked, advancedAbilityAvailability(ADVANCED_IMMORTAL_ABILITY_COSTS.ultimateImmortalAperture, 9, Immortal.ultimateImmortalAperturePrerequisiteMet()));
    toggleClassIfChanged(byId("mystic-heavenly-treasure-ability"), "purchased", state.mysticHeavenlyTreasureLevel >= 3);
    setTextIfChanged(byId("mystic-heavenly-treasure-level"), `当前：${state.mysticHeavenlyTreasureLevel}/3级；已解锁：${["无", "仙道·幻天镜", "仙道·幻天镜、仙道·玄天圣树", "仙道·幻天镜、仙道·玄天圣树、仙道·玄天斩灵剑"][state.mysticHeavenlyTreasureLevel]}`);
    setTextIfChanged(byId("mystic-heavenly-treasure-cost"), state.mysticHeavenlyTreasureLevel >= 3 ? "已达到等级上限" : `消耗 ${formatCost(nextMysticHeavenlyTreasureCost)} 法力`);
    setTextIfChanged(byId("buy-mystic-heavenly-treasure"), state.mysticHeavenlyTreasureLevel >= 3 ? "已达上限" : "升级");
    setDisabledIfChanged(byId("buy-mystic-heavenly-treasure"), state.mysticHeavenlyTreasureLevel >= 3 || state.advancedRealmLevel < 5 || !canAffordMana(nextMysticHeavenlyTreasureCost));
    toggleClassIfChanged(byId("heavenly-treasure-ability"), "purchased", state.heavenlyTreasureLevel >= 3);
    setTextIfChanged(byId("heavenly-treasure-level"), `当前：${state.heavenlyTreasureLevel}/3级；已解锁：${["无", "仙道·虚天鼎", "仙道·虚天鼎、仙道·八灵尺", "仙道·虚天鼎、仙道·八灵尺、仙道·万妖幡"][state.heavenlyTreasureLevel]}`);
    setTextIfChanged(byId("heavenly-treasure-cost"), state.heavenlyTreasureLevel >= 3 ? "已达到等级上限" : `消耗 ${formatCost(nextHeavenlyTreasureCost)} 法力`);
    setTextIfChanged(byId("buy-heavenly-treasure"), state.heavenlyTreasureLevel >= 3 ? "已达上限" : "升级");
    setDisabledIfChanged(byId("buy-heavenly-treasure"), state.heavenlyTreasureLevel >= 3 || !canAffordMana(nextHeavenlyTreasureCost));
    const currentScatterEffectLevel = effectiveScatterRebuildLevel();
    const reachedMahayanaThisRun = Immortal.hasReachedMahayanaThisRun();
    const scatterRebuildAvailable = Immortal.canScatterAndRebuild();
    toggleClassIfChanged(byId("scatter-rebuild-ability"), "purchased", currentScatterEffectLevel >= 3);
    setTextIfChanged(byId("scatter-rebuild-level"), `当前：散功效果 ${currentScatterEffectLevel}/3级；强化保留 ${state.scatterRetentionLevel}/3级`);
    const nextScatterLevel = currentScatterEffectLevel + 1;
    setTextIfChanged(byId("scatter-rebuild-description"), reachedMahayanaThisRun
      ? "本轮已达大乘，不可再散功重修；大乘奖励已补齐三次转世重修效果。"
      : currentScatterEffectLevel >= 3
        ? `散功效果已达上限；当前强化保留至${SCATTER_RETAINED_UPGRADE_TIERS[state.scatterRetentionLevel] ?? "无"}。转世自带的散功效果不会提供强化保留。`
        : `第${nextScatterLevel}次将保留${SCATTER_RETAINED_UPGRADE_TIERS[nextScatterLevel]}强化；更高量级强化、资源、量级与境界重置，仙道能力继续保留。`);
    setPreviewText(byId("scatter-rebuild-preview"), () => `结丹需求 ×${format(additiveLevelMultiplier(currentScatterEffectLevel, 2), 0)}；元婴需求 ×${Math.max(0.1, 1 - 0.2 * currentScatterEffectLevel).toFixed(2)}；吐纳法力 ×${scatterRebuildManaMultiplier().toFixed(2)}`);
    setTextIfChanged(byId("scatter-rebuild"), reachedMahayanaThisRun
      ? "大乘后不可重修"
      : currentScatterEffectLevel >= 3 ? "已达上限" : "散功重修");
    setDisabledIfChanged(byId("scatter-rebuild"), !scatterRebuildAvailable);
    const nextReincarnationLevel = state.reincarnationLevel + 1;
    const nextReincarnationRoot = REINCARNATION_ROOTS[nextReincarnationLevel];
    toggleClassIfChanged(byId("reincarnation-ability"), "purchased", state.reincarnationLevel >= 3);
    const reincarnationAvailable = Immortal.canReincarnate();
    setTextIfChanged(byId("reincarnation-description"), reachedMahayanaThisRun
      ? "本轮已达大乘，不可再转世重修；大乘奖励已补齐三次转世重修效果。"
      : state.reincarnationLevel >= 3
        ? "本轮三次转世均已完成；挑战会把本轮转世与散功次数重置为0，但不会降低永久灵根。"
        : "提升永久灵根并重置本轮进度；挑战完成次数保留。挑战会重置本轮转世与散功次数，但不会降低灵根。");
    setTextIfChanged(byId("reincarnation-level"), `当前：永久灵根 ${state.permanentRootLevel}/3级（${activeRootName()}）；本轮转世 ${state.reincarnationLevel}/3次；法力 J 来源 ^${reincarnationManaJExponent().toFixed(2)}`);
    const nextPermanentRootLevel = Math.max(state.permanentRootLevel, nextReincarnationLevel);
    const nextPermanentRoot = REINCARNATION_ROOTS[nextPermanentRootLevel];
    setPreviewText(byId("reincarnation-preview"), () => nextReincarnationRoot
      ? `下一次：${nextPermanentRootLevel > state.permanentRootLevel ? `获得${nextPermanentRoot.name}` : `保持${nextPermanentRoot.name}`}；转世效果升至${nextReincarnationLevel}级，重返元婴后法力 J 来源 ^${[1, 1.05, 1.1, 1.15][nextReincarnationLevel].toFixed(2)}`
      : "本轮转世已达上限；开启挑战后可重新进行转世，永久灵根不会降低");
    setTextIfChanged(byId("reincarnate"), reachedMahayanaThisRun
      ? "大乘后不可重修"
      : state.reincarnationLevel >= 3 ? "已达上限" : "转世重修");
    setDisabledIfChanged(byId("reincarnate"), !reincarnationAvailable);
    }
    }
    if (renderTreasures) {
    const pearlCount = tianNiPearlCount();
    const greenBottleCount = mysteriousGreenBottleCount();
    const currentFuBaoCount = fuBaoCount();
    const membershipCardCount = fitnessMembershipCardCount();
    const currentSuperLollipopCount = superLollipopCount();
    const currentSkyCrystalCount = skyCrystalCount();
    const currentCosmicFiberCount = cosmicFiberCount();
    const currentCosmicWillCount = cosmicWillCount();
    const currentXuTianDingCount = xuTianDingCount();
    const currentBaLingChiCount = baLingChiCount();
    const currentWanYaoFanCount = wanYaoFanCount();
    const currentPhantomHeavenMirrorCount = phantomHeavenMirrorCount();
    const currentMysticHeavenSacredTreeCount = mysticHeavenSacredTreeCount();
    const currentMysticHeavenSpiritSlayingSwordCount = mysticHeavenSpiritSlayingSwordCount();
    const currentFiveElementsTreasureCount = fiveElementsTreasureCount();
    const currentImmortalCrystalCount = immortalCrystalCount();
    const currentFiveSpiritStoneCount = fiveSpiritStoneCount();
    setHiddenIfChanged(byId("tian-ni-pearl-treasure"), !hasAchievement("daoFoundation"));
    setTextIfChanged(byId("tian-ni-pearl-count"), `×${format(pearlCount, 0)}`);
    renderTreasureProgress(byId("tian-ni-pearl-chance"),"tianNiPearl");
    setTextIfChanged(byId("tian-ni-pearl-effect"), `法力获取 ×${format(WIS.Core.Effects.value("tianNiPearlMana", state), 2)}`);
    setHiddenIfChanged(byId("mysterious-green-bottle-treasure"), !hasAchievement("goldenCore"));
    setTextIfChanged(byId("mysterious-green-bottle-count"), `×${format(greenBottleCount, 0)}`);
    renderTreasureProgress(byId("mysterious-green-bottle-chance"),"mysteriousGreenBottle");
    setTextIfChanged(byId("mysterious-green-bottle-effect"), `探寻法力获取 ×${format(mysteriousGreenBottleMultiplier(), 2)}`);
    setHiddenIfChanged(byId("fu-bao-treasure"), !hasAchievement("trueScale3"));
    setTextIfChanged(byId("fu-bao-count"), `×${format(currentFuBaoCount, 0)}`);
    renderTreasureProgress(byId("fu-bao-chance"),"fuBao");
    setTextIfChanged(byId("fu-bao-effect"), `额外法力为探寻基础法力的 ${format(mulBN(fuBaoManaRatio(), 100), 2)}%`);
    setHiddenIfChanged(byId("fitness-membership-card-treasure"), !hasAchievement("scale5"));
    setTextIfChanged(byId("fitness-membership-card-count"), `×${format(membershipCardCount, 0)}`);
    renderTreasureProgress(byId("fitness-membership-card-chance"),"fitnessMembershipCard");
    setTextIfChanged(byId("fitness-membership-card-effect"), `健身倍率加法 +${format(fitnessMembershipCardFitnessBonus(), 3)}`);
    setHiddenIfChanged(byId("super-lollipop-treasure"), !hasAchievement("scale8") && !gtBN(currentSuperLollipopCount, ZERO));
    setTextIfChanged(byId("super-lollipop-count"), `×${format(currentSuperLollipopCount, 0)}`);
    renderTreasureProgress(byId("super-lollipop-chance"),"superLollipop");
    setTextIfChanged(byId("super-lollipop-effect"), `锻炼来源倍率 ×${format(WIS.Core.Effects.value("superLollipop", state), 2)}`);
    setHiddenIfChanged(byId("sky-crystal-treasure"), !hasAchievement("scale9") && !gtBN(currentSkyCrystalCount, ZERO));
    setTextIfChanged(byId("sky-crystal-count"), `×${format(currentSkyCrystalCount, 0)}`);
    renderTreasureProgress(byId("sky-crystal-chance"),"skyCrystal");
    setTextIfChanged(byId("sky-crystal-effect"), `打岩来源倍率 ×${format(skyCrystalRockMultiplier(), 2)}`);
    setHiddenIfChanged(byId("cosmic-fiber-treasure"), !hasAchievement("scale13") && !gtBN(currentCosmicFiberCount, ZERO));
    setTextIfChanged(byId("cosmic-fiber-count"), `×${format(currentCosmicFiberCount, 0)}`);
    setTextIfChanged(byId("cosmic-fiber-base-chance"), "");
    setTextIfChanged(byId("cosmic-fiber-decayed-chance"), "");
    renderTreasureProgress(byId("cosmic-fiber-final-chance"),"cosmicFiber");
    setTextIfChanged(byId("cosmic-fiber-effect"), `当前银河视为指数 ^${format(galaxyEffectiveExponent(), 6)}`);
    setHiddenIfChanged(byId("cosmic-will-treasure"), !hasAchievement("scale14") && !gtBN(currentCosmicWillCount, ZERO));
    setTextIfChanged(byId("cosmic-will-count"), `×${format(currentCosmicWillCount, 0)}`);
    setTextIfChanged(byId("cosmic-will-decayed-chance"), "");
    renderTreasureProgress(byId("cosmic-will-final-chance"),"cosmicWill");
    setHiddenIfChanged(byId("xu-tian-ding-treasure"), state.heavenlyTreasureLevel < 1 && !gtBN(currentXuTianDingCount, ZERO));
    setTextIfChanged(byId("xu-tian-ding-count"), `×${format(currentXuTianDingCount, 0)}`);
    renderTreasureProgress(byId("xu-tian-ding-chance"),"xuTianDing");
    setTextIfChanged(byId("xu-tian-ding-effect"), `天材地宝倍率 ×${format(WIS.Core.Effects.value("naturalTreasureMana", state), 3)}`);
    setHiddenIfChanged(byId("ba-ling-chi-treasure"), state.heavenlyTreasureLevel < 2 && !gtBN(currentBaLingChiCount, ZERO));
    setTextIfChanged(byId("ba-ling-chi-count"), `×${format(currentBaLingChiCount, 0)}`);
    renderTreasureProgress(byId("ba-ling-chi-chance"),"baLingChi");
    setTextIfChanged(byId("ba-ling-chi-effect"), `健身倍率 ×${format(WIS.Core.Effects.value("baLingChiFitness", state), 3)}`);
    setHiddenIfChanged(byId("wan-yao-fan-treasure"), state.heavenlyTreasureLevel < 3 && !gtBN(currentWanYaoFanCount, ZERO));
    setTextIfChanged(byId("wan-yao-fan-count"), `×${format(currentWanYaoFanCount, 0)}`);
    renderTreasureProgress(byId("wan-yao-fan-chance"),"wanYaoFan");
    setTextIfChanged(byId("wan-yao-fan-effect"), `法宝来源倍率 ×${format(wanYaoFanMultiplier(), 3)}`);
    setHiddenIfChanged(byId("phantom-heaven-mirror-treasure"), state.mysticHeavenlyTreasureLevel < 1 && !gtBN(currentPhantomHeavenMirrorCount, ZERO));
    setTextIfChanged(byId("phantom-heaven-mirror-count"), `×${format(currentPhantomHeavenMirrorCount, 0)}`);
    renderTreasureProgress(byId("phantom-heaven-mirror-chance"),"phantomHeavenMirror");
    setTextIfChanged(byId("phantom-heaven-mirror-effect"), `天劫负荷门槛 ×${format(phantomHeavenMirrorLoadMultiplier(), 0)}`);
    setHiddenIfChanged(byId("mystic-heaven-sacred-tree-treasure"), state.mysticHeavenlyTreasureLevel < 2 && !gtBN(currentMysticHeavenSacredTreeCount, ZERO));
    setTextIfChanged(byId("mystic-heaven-sacred-tree-count"), `×${format(currentMysticHeavenSacredTreeCount, 0)}`);
    renderTreasureProgress(byId("mystic-heaven-sacred-tree-chance"),"mysticHeavenSacredTree");
    setTextIfChanged(byId("mystic-heaven-sacred-tree-effect"), `天材地宝上限 +${format(mulBN(currentMysticHeavenSacredTreeCount, 2), 0)}`);
    setHiddenIfChanged(byId("mystic-heaven-spirit-slaying-sword-treasure"), state.mysticHeavenlyTreasureLevel < 3 && !gtBN(currentMysticHeavenSpiritSlayingSwordCount, ZERO));
    setTextIfChanged(byId("mystic-heaven-spirit-slaying-sword-count"), `×${format(currentMysticHeavenSpiritSlayingSwordCount, 0)}`);
    renderTreasureProgress(byId("mystic-heaven-spirit-slaying-sword-chance"),"mysticHeavenSpiritSlayingSword");
    setTextIfChanged(byId("mystic-heaven-spirit-slaying-sword-effect"), `法宝来源 ^${format(mysticHeavenSpiritSlayingSwordExponent(), 3)}`);
    setHiddenIfChanged(byId("five-elements-treasure"), !state.fiveElementsTreasureUnlocked && !gtBN(currentFiveElementsTreasureCount, ZERO));
    setTextIfChanged(byId("five-elements-treasure-count"), `×${format(currentFiveElementsTreasureCount, 0)}`);
    renderTreasureProgress(byId("five-elements-treasure-chance"),"fiveElementsTreasure");
    setTextIfChanged(byId("five-elements-treasure-effect"), `仙灵力获取 ×${format(applyCelestialFiveDeclineToMultiplier(fiveElementsTreasureMultiplierBeforeDecline()), 3)}`);
    setHiddenIfChanged(byId("immortal-crystal-treasure"), !hasAchievement("ascendImmortal") && !gtBN(currentImmortalCrystalCount, ZERO));
    setTextIfChanged(byId("immortal-crystal-count"), `×${format(currentImmortalCrystalCount, 0)}`);
    renderTreasureProgress(byId("immortal-crystal-chance"),"immortalCrystal");
    setTextIfChanged(byId("immortal-crystal-effect"), `仙灵力倍率 ×${format(immortalCrystalMultiplier(), 6)}`);
    const yuanCrystalCount=WIS.Meta.Treasures.count(state,"yuanCrystal");
    setHiddenIfChanged(byId("yuan-crystal-treasure"),!hasAchievement("yuan") && !gtBN(yuanCrystalCount,ZERO));
    setTextIfChanged(byId("yuan-crystal-count"),`×${format(yuanCrystalCount,0)}`);
    renderTreasureProgress(byId("yuan-crystal-chance"),"yuanCrystal");
    setTextIfChanged(byId("yuan-crystal-effect"),`元力倍率 ×${format(WIS.Cultivation.Xiuzhen.yuanCrystalMultiplier(state),6)}`);
    setHiddenIfChanged(byId("five-spirit-stone-treasure"), !state.fiveSpiritStonePurchased && !gtBN(currentFiveSpiritStoneCount, ZERO));
    setTextIfChanged(byId("five-spirit-stone-count"), `×${format(currentFiveSpiritStoneCount, 0)}`);
    renderTreasureProgress(byId("five-spirit-stone-chance"),"fiveSpiritStone");
    writeSourcePreview("five-spirit-stone-effect", ["fiveSpiritStoneJ", "fiveSpiritStonePower"], false);
    for(const [key,id,name,source,base,ratio,effect,p] of [["emperorImprint","emperor-imprint","帝经","战力","1e18","1000","武道战力独立来源",0.4],["sacredBodyImprint","sacred-body-imprint","圣体","体","1e6","10","体获取",0.25],["godBodyImprint","god-body-imprint","神王体","体","1e6","10","气获取",0.25],["sourceStoneImprint","source-stone-imprint","源石","J","1e19","1000","武道J独立来源",0.4]]){
      const count=WIS.Meta.Treasures.count(state,key);setHiddenIfChanged(byId(id+"-treasure"),!hasAchievement("martialFourPoles")&&!gtBN(count,ZERO));
      setTextIfChanged(byId(id+"-count"),"×"+format(count,0));renderTreasureProgress(byId(id+"-chance"),key);setTextIfChanged(byId(id+"-effect"),effect+" ×"+format(WIS.Cultivation.Martial.imprintMultiplier(state,key,p),4));
    }
    const willCount=WIS.Meta.Treasures.count(state,'willImprint');
    setHiddenIfChanged(byId('will-imprint-treasure'),!hasAchievement('martialSoul')&&!gtBN(willCount,ZERO));
    setTextIfChanged(byId('will-imprint-count'),'×'+format(willCount,0));
    setTextIfChanged(byId('will-imprint-effect'),'炼心、神魂兑换效率 ×'+format(WIS.Cultivation.Martial.willMultiplier(state),4));
    renderTreasureProgress(byId('will-imprint-chance'),'willImprint');
    for(const [key,id,label] of [['dragonEssence','dragon-essence','健身'],['phoenixEssence','phoenix-essence','锻炼、集中']]){
      const count=WIS.Meta.Treasures.count(state,key);
      setHiddenIfChanged(byId(id+'-treasure'),!WIS.Cultivation.Martial.essenceUnlocked(state,key)&&!gtBN(count,ZERO));
      setTextIfChanged(byId(id+'-count'),'×'+format(count,0));
      setTextIfChanged(byId(id+'-effect'),label+'来源倍率 ×'+format(WIS.Cultivation.Martial.essenceMultiplier(state,key),3));
      renderTreasureProgress(byId(id+'-chance'),key);
    }
    const crystalCount = WIS.Meta.Treasures.count(state,'skyCrystalImprint');
    setHiddenIfChanged(byId('sky-crystal-imprint-treasure'),!hasAchievement('martialMiddleEra') && !gtBN(crystalCount,ZERO));
    setTextIfChanged(byId('sky-crystal-imprint-count'),'×'+format(crystalCount,0));
    setTextIfChanged(byId('sky-crystal-imprint-effect'),'浑天宝鉴计算时，气的对数值 ×'+format(WIS.Cultivation.Martial.imprintMultiplier(state,'skyCrystalImprint',.25),3));
    renderTreasureProgress(byId('sky-crystal-imprint-chance'),'skyCrystalImprint');
    const moheCount=WIS.Meta.Treasures.count(state,'moheImprint');
    setHiddenIfChanged(byId('mohe-imprint-treasure'),!hasAchievement('martialWindCloud')&&!gtBN(moheCount,ZERO));
    setTextIfChanged(byId('mohe-imprint-count'),'×'+format(moheCount,0));
    setTextIfChanged(byId('mohe-imprint-effect'),'风、云衰减前收益比例 '+format(WIS.Core.BigNum.mul(100,WIS.Cultivation.Martial.windCloudRatio(state)),3)+'%');
    renderTreasureProgress(byId('mohe-imprint-chance'),'moheImprint');
    const lawCount=WIS.Meta.Treasures.count(state,'lawImprint');
    setHiddenIfChanged(byId('law-imprint-treasure'),!hasAchievement('martialEnergyLaw')&&!gtBN(lawCount,ZERO));
    setTextIfChanged(byId('law-imprint-count'),'×'+format(lawCount,0));
    setTextIfChanged(byId('law-imprint-effect'),'基因源能倍率额外 ×'+format(WIS.Cultivation.Martial.lawMultiplier(state),4));
    renderTreasureProgress(byId('law-imprint-chance'),'lawImprint');
    WIS.UI.Cards.updateCatalogGroupCounts(byId("treasure-list"), "宝物");
    }
    if (renderStatistics) {
    const immortalActive = WIS.Core.Registries.isCultivationActive(state,"immortal");
    const currentImmortal = immortalActive || state.currentRebirthHighestCultivationRealmLevel > 0 ||
      gtBN(state.currentRebirthTotalMana, ZERO) || gtBN(state.currentRebirthTotalImmortalPower, ZERO) ||
      !!WIS.Cultivation.Xiuzhen.statisticsRealmName(state);
    const historicImmortal = currentImmortal || state.immortalSelectionCount > 0 || state.lifetimeHighestCultivationRealmLevel > 0 ||
      gtBN(state.lifetimeTotalMana, ZERO) || gtBN(state.lifetimeTotalImmortalPower, ZERO) ||
      !!WIS.Cultivation.Xiuzhen.statisticsRealmName(state,true);
    setHiddenIfChanged(byId("statistics-current-immortal"), !currentImmortal);
    setHiddenIfChanged(byId("statistics-total-immortal"), !historicImmortal);
    const martial = WIS.Cultivation.Martial, A = WIS.Core.Amount;
    const history = state.meta.statistics.martialHistory;
    let hasRun = martial.active(state) || Object.keys(martial.get(state).abilities).length > 0;
    const display = value => A?.enabled() ? A.project(value) : value;
    for (const key of martial.resourceKeys) {
      const run = martial.resourceRecord(state,key);
      const lifetime = history?.[key] ? martial.resourceRecord(state,key,true) : run;
      hasRun ||= gtBN(display(run.total),ZERO);
      setTextIfChanged(byId("statistics-current-highest-"+key),format(display(run.peak)));
      setTextIfChanged(byId("statistics-current-total-"+key),format(display(run.total)));
      setTextIfChanged(byId("statistics-highest-"+key),format(display(lifetime.peak)));
      setTextIfChanged(byId("statistics-total-"+key),format(display(lifetime.total)));
    }
    setHiddenIfChanged(byId("statistics-current-martial"), !hasRun);
    const martialAchievements = Object.keys(state.unlockedAchievements).filter(key => key.startsWith("martial") && state.unlockedAchievements[key]).length;
    const hasHistoricRecord = hasRun || !!history;
    setHiddenIfChanged(byId("statistics-total-martial"), !hasHistoricRecord && !martialAchievements);
    setHiddenIfChanged(byId("statistics-total-martial-table"), !hasHistoricRecord);
    setHiddenIfChanged(byId("statistics-martial-achievements"), !martialAchievements);
    setTextIfChanged(byId("statistics-martial-achievement-count"), martialAchievements);
    setTextIfChanged(byId("statistics-highest-j"), format(state.lifetimeHighestJ));
    setTextIfChanged(byId("statistics-highest-power"), format(state.lifetimeHighestPower));
    setTextIfChanged(byId("statistics-highest-scale"), WIS.Cultivation.Xiuzhen.statisticsScaleName(state) || SCALE_THRESHOLDS[state.lifetimeHighestScaleIndex].name);
    setTextIfChanged(byId("statistics-total-j"), format(state.lifetimeTotalJ));
    setTextIfChanged(byId("statistics-total-power"), format(state.lifetimeTotalPower));
    setTextIfChanged(byId("statistics-highest-realm"), WIS.Cultivation.Xiuzhen.statisticsRealmName(state, true) || cultivationRealmName(state.lifetimeHighestCultivationRealmLevel));
    setTextIfChanged(byId("statistics-highest-mana"), format(state.lifetimeHighestMana));
    setTextIfChanged(byId("statistics-total-mana"), format(state.lifetimeTotalMana));
    setTextIfChanged(byId("statistics-highest-immortal-power"), format(state.lifetimeHighestImmortalPower));
    setTextIfChanged(byId("statistics-total-immortal-power"), format(state.lifetimeTotalImmortalPower));
    setTextIfChanged(byId("statistics-immortal-selections"), format(state.immortalSelectionCount, 0));
    setTextIfChanged(byId("statistics-real-time"), formatElapsedTime(state.totalElapsedSeconds));
    setTextIfChanged(byId("statistics-game-time"), formatGameCalendar(state.totalElapsedSeconds));
    setTextIfChanged(byId("statistics-current-highest-j"), format(state.currentRebirthHighestJ));
    setTextIfChanged(byId("statistics-current-total-j"), format(state.currentRebirthTotalJ));
    setTextIfChanged(byId("statistics-current-highest-power"), format(state.currentRebirthHighestPower));
    setTextIfChanged(byId("statistics-current-total-power"), format(state.currentRebirthTotalPower));
    setTextIfChanged(byId("statistics-current-highest-scale"), WIS.Cultivation.Xiuzhen.statisticsScaleName(state, false) || SCALE_THRESHOLDS[state.currentRebirthHighestScaleIndex].name);
    setTextIfChanged(byId("statistics-current-highest-realm"), WIS.Cultivation.Xiuzhen.statisticsRealmName(state) || cultivationRealmName(state.currentRebirthHighestCultivationRealmLevel));
    setTextIfChanged(byId("statistics-current-highest-mana"), format(state.currentRebirthHighestMana));
    setTextIfChanged(byId("statistics-current-total-mana"), format(state.currentRebirthTotalMana));
    setTextIfChanged(byId("statistics-current-highest-immortal-power"), format(state.currentRebirthHighestImmortalPower));
    setTextIfChanged(byId("statistics-current-total-immortal-power"), format(state.currentRebirthTotalImmortalPower));
    setTextIfChanged(byId("statistics-current-elapsed-time"), formatElapsedTime(state.reincarnationElapsedSeconds));
    }
    if (renderCultivation && renderingStructure) renderCultivationPage();
    if (renderUpgrades) {
    updateOneTimeUpgrade("exercise-upgrade", "buy-exercise", state.exercisePurchased, canAffordPower(EXERCISE_COST));
    updateOneTimeUpgrade("gym-upgrade", "buy-gym", state.gymPurchased, canAffordPower(GYM_COST));
    updateOneTimeUpgrade("transcendent-upgrade", "buy-transcendent", state.transcendentPurchased, state.brickUnlocked && canAffordPower(TRANSCENDENT_COST));
    updateOneTimeUpgrade("focus-upgrade", "buy-focus", state.focusPurchased, state.brickUnlocked && canAffordPower(FOCUS_COST));
    updateOneTimeUpgrade("breathing-method-upgrade", "buy-breathing-method", state.breathingMethodPurchased, state.brickUnlocked && canAffordPower(BREATHING_METHOD_COST));
    updateOneTimeUpgrade("extreme-exercise-upgrade", "buy-extreme-exercise", state.extremeExercisePurchased, state.brickUnlocked && canAffordPower(EXTREME_EXERCISE_COST));
    updateOneTimeUpgrade("water-upgrade", "buy-water", state.waterPurchased, state.wallUnlocked && canAffordPower(WATER_COST));
    updateOneTimeUpgrade("ghost-brain-upgrade", "buy-ghost-brain", state.ghostBrainPurchased, state.wallUnlocked && canAffordPower(GHOST_BRAIN_COST));
    updateOneTimeUpgrade("natural-strength-upgrade", "buy-natural-strength", state.naturalStrengthPurchased, state.wallUnlocked && canAffordPower(NATURAL_STRENGTH_COST));
    updateOneTimeUpgrade("mental-power-upgrade", "buy-mental-power", state.mentalPowerPurchased, state.wallUnlocked && canAffordPower(MENTAL_POWER_COST));
    updateOneTimeUpgrade("life-power-upgrade", "buy-life-power", state.lifePowerPurchased, state.wallUnlocked && canAffordPower(LIFE_POWER_COST));
    updateOneTimeUpgrade("my-style-upgrade", "buy-my-style", state.myStylePurchased, canAffordPower(MY_STYLE_COST));
    updateOneTimeUpgrade("intuition-upgrade", "buy-intuition", state.intuitionPurchased, canAffordPower(INTUITION_COST));
    updateOneTimeUpgrade("ghost-back-upgrade", "buy-ghost-back", state.ghostBackPurchased, state.highestScaleIndex >= 3 && canAffordPower(GHOST_BACK_COST));
    updateOneTimeUpgrade("sonic-movement-upgrade", "buy-sonic-movement", state.sonicMovementPurchased, canAffordPower(SONIC_MOVEMENT_COST));
    updateOneTimeUpgrade("carbon-limit-upgrade", "buy-carbon-limit", state.carbonLimitPurchased, state.highestScaleIndex >= 3 && canAffordPower(CARBON_LIMIT_COST));
    updateOneTimeUpgrade("killing-intent-upgrade", "buy-killing-intent", state.killingIntentPurchased, state.highestScaleIndex >= 3 && canAffordPower(KILLING_INTENT_COST));
    updateOneTimeUpgrade("rock-strike-upgrade", "buy-rock-strike", state.rockStrikePurchased, state.highestScaleIndex >= 4 && canAffordPower(ROCK_STRIKE_COST));
    updateOneTimeUpgrade("high-speed-metabolism-upgrade", "buy-high-speed-metabolism", state.highSpeedMetabolismPurchased, state.highestScaleIndex >= 4 && canAffordPower(HIGH_SPEED_METABOLISM_COST));
    updateOneTimeUpgrade("endurance-enhancement-upgrade", "buy-endurance-enhancement", state.enduranceEnhancementPurchased, state.highestScaleIndex >= 4 && canAffordPower(ENDURANCE_ENHANCEMENT_COST));
    updateOneTimeUpgrade("bullet-time-upgrade", "buy-bullet-time", state.bulletTimePurchased, state.highestScaleIndex >= 4 && canAffordPower(BULLET_TIME_COST));
    updateOneTimeUpgrade("dynamic-focus-upgrade", "buy-dynamic-focus", state.dynamicFocusPurchased, state.highestScaleIndex >= 4 && canAffordPower(DYNAMIC_FOCUS_COST));
    updateOneTimeUpgrade("super-perception-upgrade", "buy-super-perception", state.superPerceptionPurchased, state.highestScaleIndex >= 5 && canAffordPower(SUPER_PERCEPTION_COST));
    updateOneTimeUpgrade("invulnerable-upgrade", "buy-invulnerable", state.invulnerablePurchased, state.highestScaleIndex >= 5 && canAffordPower(INVULNERABLE_COST));
    updateOneTimeUpgrade("regeneration-upgrade", "buy-regeneration", state.regenerationPurchased, state.highestScaleIndex >= 5 && canAffordPower(REGENERATION_COST));
    updateOneTimeUpgrade("superpower-upgrade", "buy-superpower", state.superpowerPurchased, state.highestScaleIndex >= 5 && canAffordPower(SUPERPOWER_COST));
    updateOneTimeUpgrade("super-speed-thinking-upgrade", "buy-super-speed-thinking", state.superSpeedThinkingPurchased, state.highestScaleIndex >= 5 && canAffordPower(SUPER_SPEED_THINKING_COST));
    updateOneTimeUpgrade("mountain-collapse-upgrade", "buy-mountain-collapse", state.mountainCollapsePurchased, state.highestScaleIndex >= 5 && canAffordPower(MOUNTAIN_COLLAPSE_COST));
    updateOneTimeUpgrade("hyper-regeneration-upgrade", "buy-hyper-regeneration", state.hyperRegenerationPurchased, state.highestScaleIndex >= 6 && state.regenerationPurchased && canAffordPower(HYPER_REGENERATION_COST));
    updateOneTimeUpgrade("superpower-evolution-upgrade", "buy-superpower-evolution", state.superpowerEvolutionPurchased, state.highestScaleIndex >= 6 && state.superpowerPurchased && canAffordPower(SUPERPOWER_EVOLUTION_COST));
    updateOneTimeUpgrade("earth-split-upgrade", "buy-earth-split", state.earthSplitPurchased, state.highestScaleIndex >= 6 && state.mountainCollapsePurchased && canAffordPower(EARTH_SPLIT_COST));
    updateOneTimeUpgrade("mental-domain-upgrade", "buy-mental-domain", state.mentalDomainPurchased, state.highestScaleIndex >= 6 && state.ghostBrainPurchased && canAffordPower(MENTAL_DOMAIN_COST));
    updateOneTimeUpgrade("godspeed-upgrade", "buy-godspeed", state.godspeedPurchased, state.highestScaleIndex >= 6 && state.sonicMovementPurchased && canAffordPower(GODSPEED_COST));
    updateOneTimeUpgrade("subtle-upgrade", "buy-subtle", state.subtlePurchased, state.highestScaleIndex >= 6 && state.focusPurchased && canAffordPower(SUBTLE_COST));
    updateOneTimeUpgrade("sky-split-upgrade", "buy-sky-split", state.skySplitPurchased, state.highestScaleIndex >= 6 && state.mentalDomainPurchased && canAffordPower(SKY_SPLIT_COST));
    updateOneTimeUpgrade("biological-quantification-upgrade", "buy-biological-quantification", state.biologicalQuantificationPurchased, state.highestScaleIndex >= 7 && canAffordPower(BIOLOGICAL_QUANTIFICATION_COST));
    updateOneTimeUpgrade("ghost-man-transformation-upgrade", "buy-ghost-man-transformation", state.ghostManTransformationPurchased, state.highestScaleIndex >= 7 && canAffordPower(GHOST_MAN_TRANSFORMATION_COST));
    updateOneTimeUpgrade("destroy-country-upgrade", "buy-destroy-country", state.destroyCountryPurchased, state.highestScaleIndex >= 7 && canAffordPower(DESTROY_COUNTRY_COST));
    updateOneTimeUpgrade("human-ghost-transformation-upgrade", "buy-human-ghost-transformation", state.humanGhostTransformationPurchased, state.highestScaleIndex >= 7 && canAffordPower(HUMAN_GHOST_TRANSFORMATION_COST));
    updateOneTimeUpgrade("killing-intent-substance-upgrade", "buy-killing-intent-substance", state.killingIntentSubstancePurchased, state.highestScaleIndex >= 7 && canAffordPower(KILLING_INTENT_SUBSTANCE_COST));
    updateOneTimeUpgrade("energy-cycle-upgrade", "buy-energy-cycle", state.energyCyclePurchased, state.highestScaleIndex >= 7 && canAffordPower(ENERGY_CYCLE_COST));
    updateOneTimeUpgrade("mountain-shatter-upgrade", "buy-mountain-shatter", state.mountainShatterPurchased, state.highestScaleIndex >= 7 && canAffordPower(MOUNTAIN_SHATTER_COST));
    updateOneTimeUpgrade("bioenergy-upgrade", "buy-bioenergy", state.bioenergyPurchased, state.highestScaleIndex >= 7 && canAffordPower(BIOENERGY_COST));
    updateOneTimeUpgrade("elementalization-upgrade", "buy-elementalization", state.elementalizationPurchased, state.highestScaleIndex >= 8 && canAffordPower(ELEMENTALIZATION_COST));
    updateOneTimeUpgrade("killing-intent-perception-upgrade", "buy-killing-intent-perception", state.killingIntentPerceptionPurchased, state.highestScaleIndex >= 8 && canAffordPower(KILLING_INTENT_PERCEPTION_COST));
    updateOneTimeUpgrade("killing-intent-wave-upgrade", "buy-killing-intent-wave", state.killingIntentWavePurchased, state.highestScaleIndex >= 8 && canAffordPower(KILLING_INTENT_WAVE_COST));
    updateOneTimeUpgrade("ultimate-intent-upgrade", "buy-ultimate-intent", state.ultimateIntentPurchased, state.highestScaleIndex >= 8 && canAffordPower(ULTIMATE_INTENT_COST));
    updateOneTimeUpgrade("brain-domain-development-upgrade", "buy-brain-domain-development", state.brainDomainDevelopmentPurchased, state.highestScaleIndex >= 8 && canAffordPower(BRAIN_DOMAIN_DEVELOPMENT_COST));
    updateOneTimeUpgrade("continent-split-upgrade", "buy-continent-split", state.continentSplitPurchased, state.highestScaleIndex >= 8 && canAffordPower(CONTINENT_SPLIT_COST));
    updateOneTimeUpgrade("continent-collapse-upgrade", "buy-continent-collapse", state.continentCollapsePurchased, state.highestScaleIndex >= 8 && canAffordPower(CONTINENT_COLLAPSE_COST));
    updateOneTimeUpgrade("wave-eye-upgrade", "buy-wave-eye", state.waveEyePurchased, state.highestScaleIndex >= 9 && canAffordPower(WAVE_EYE_COST));
    updateOneTimeUpgrade("elemental-awakening-upgrade", "buy-elemental-awakening", state.elementalAwakeningPurchased, state.highestScaleIndex >= 9 && canAffordPower(ELEMENTAL_AWAKENING_COST));
    updateOneTimeUpgrade("moonfall-upgrade", "buy-moonfall", state.moonfallPurchased, state.highestScaleIndex >= 9 && canAffordPower(MOONFALL_COST));
    updateOneTimeUpgrade("flow-state-upgrade", "buy-flow-state", state.flowStatePurchased, state.highestScaleIndex >= 9 && canAffordPower(FLOW_STATE_COST));
    updateOneTimeUpgrade("selfhood-upgrade", "buy-selfhood", state.selfhoodPurchased, state.highestScaleIndex >= 9 && canAffordPower(SELFHOOD_COST));
    updateOneTimeUpgrade("freedom-upgrade", "buy-freedom", state.freedomPurchased, state.highestScaleIndex >= 9 && canAffordPower(FREEDOM_COST));
    updateOneTimeUpgrade("chicxulub-meteorite-upgrade", "buy-chicxulub-meteorite", state.chicxulubMeteoritePurchased, state.highestScaleIndex >= 9 && canAffordPower(CHICXULUB_METEORITE_COST));
    updateOneTimeUpgrade("planet-will-upgrade", "buy-planet-will", state.planetWillPurchased, state.highestScaleIndex >= 10 && canAffordPower(PLANET_WILL_COST));
    updateOneTimeUpgrade("star-spirit-upgrade", "buy-star-spirit", state.starSpiritPurchased, state.highestScaleIndex >= 10 && canAffordPower(STAR_SPIRIT_COST));
    updateOneTimeUpgrade("star-shatter-upgrade", "buy-star-shatter", state.starShatterPurchased, state.highestScaleIndex >= 10 && canAffordPower(STAR_SHATTER_COST));
    updateOneTimeUpgrade("space-quake-upgrade", "buy-space-quake", state.spaceQuakePurchased, state.highestScaleIndex >= 10 && canAffordPower(SPACE_QUAKE_COST));
    updateOneTimeUpgrade("selfless-upgrade", "buy-selfless", state.selflessPurchased, state.highestScaleIndex >= 10 && canAffordPower(SELFLESS_COST));
    updateOneTimeUpgrade("supernatural-fire-upgrade", "buy-supernatural-fire", state.supernaturalFirePurchased, state.highestScaleIndex >= 10 && canAffordPower(SUPERNATURAL_FIRE_COST));
    updateOneTimeUpgrade("five-spirit-stone-upgrade", "buy-five-spirit-stone", state.fiveSpiritStonePurchased, state.highestScaleIndex >= 10 && canAffordPower(FIVE_SPIRIT_STONE_COST));
    updateOneTimeUpgrade("self-suppression-upgrade", "buy-self-suppression", state.selfSuppressionPurchased, state.highestScaleIndex >= 10 && canAffordPower(SELF_SUPPRESSION_COST));
    updateOneTimeUpgrade("stellar-furnace-upgrade", "buy-stellar-furnace", state.stellarFurnacePurchased, state.highestScaleIndex >= 11 && canAffordPower(STELLAR_FURNACE_COST));
    updateOneTimeUpgrade("stellar-treasure-seeking-upgrade", "buy-stellar-treasure-seeking", state.stellarTreasureSeekingPurchased, state.highestScaleIndex >= 11 && canAffordPower(STELLAR_TREASURE_SEEKING_COST));
    updateOneTimeUpgrade("gravitational-collapse-upgrade", "buy-gravitational-collapse", state.gravitationalCollapsePurchased, state.highestScaleIndex >= 11 && canAffordPower(GRAVITATIONAL_COLLAPSE_COST));
    updateOneTimeUpgrade("galactic-return-upgrade", "buy-galactic-return", state.galacticReturnPurchased, state.highestScaleIndex >= 12 && canAffordPower(GALACTIC_RETURN_COST));
    updateOneTimeUpgrade("stellar-sea-gift-upgrade", "buy-stellar-sea-gift", state.stellarSeaGiftPurchased, state.highestScaleIndex >= 12 && canAffordPower(STELLAR_SEA_GIFT_COST));
    updateOneTimeUpgrade("stellar-resonance-upgrade", "buy-stellar-resonance", state.stellarResonancePurchased, state.highestScaleIndex >= 12 && canAffordPower(STELLAR_RESONANCE_COST));
    updateOneTimeUpgrade("great-attractor-upgrade", "buy-great-attractor", state.greatAttractorPurchased, state.highestScaleIndex >= 13 && canAffordPower(GREAT_ATTRACTOR_COST));
    updateOneTimeUpgrade("large-scale-adaptation-upgrade", "buy-large-scale-adaptation", state.largeScaleAdaptationPurchased, state.highestScaleIndex >= 13 && canAffordPower(LARGE_SCALE_ADAPTATION_COST));
    updateOneTimeUpgrade("supercluster-collapse-upgrade", "buy-supercluster-collapse", state.superclusterCollapsePurchased, state.highestScaleIndex >= 13 && canAffordPower(SUPERCLUSTER_COLLAPSE_COST));
    updateOneTimeUpgrade("cosmic-web-upgrade", "buy-cosmic-web", state.cosmicWebPurchased, state.highestScaleIndex >= 14 && canAffordPower(COSMIC_WEB_COST));
    updateOneTimeUpgrade("scale-unification-upgrade", "buy-scale-unification", state.scaleUnificationPurchased, state.highestScaleIndex >= 14 && canAffordPower(SCALE_UNIFICATION_COST));
    updateOneTimeUpgrade("spacetime-framework-upgrade", "buy-spacetime-framework", state.spacetimeFrameworkPurchased, state.highestScaleIndex >= 14 && canAffordPower(SPACETIME_FRAMEWORK_COST));
    }
    if (renderRealms) {
    updateOneTimeUnlock("qi-refining-stage", "unlock-qi-refining", state.qiRefiningUnlocked, immortalSelected && canAffordPower(QI_REFINING_COST));
    updateOneTimeUnlock("foundation-stage", "unlock-foundation", state.foundationUnlocked, state.qiRefiningUnlocked && canAffordMana(nextFoundationCost));
    if (qiRefiningChallengeActive()) {
      setTextIfChanged(byId("unlock-foundation"), "提升炼气层数");
      setDisabledIfChanged(byId("unlock-foundation"), !canAffordMana(nextFoundationCost));
    }
    updateOneTimeUnlock("golden-core-stage", "unlock-golden-core", state.goldenCoreUnlocked, state.foundationUnlocked && canAffordMana(nextGoldenCoreCost));
    }
    if (renderAbilities) {
    updateOneTimeUnlock("immortal-life-ability", "unlock-immortal-life", state.immortalLifeUnlocked, state.qiRefiningUnlocked && canAffordMana(IMMORTAL_LIFE_COST));
    updateOneTimeUnlock(
      "circulation-stage",
      "unlock-circulation",
      circulationEffective(),
      state.foundationUnlocked && !qiRefiningChallengeActive() && canAffordMana(CIRCULATION_COST)
    );
    if (qiRefiningChallengeActive() && !state.circulationUnlocked) {
      setTextIfChanged(byId("unlock-circulation"), "炼气十万年：临时解锁");
    }
    updateOneTimeUnlock("mana-liquefaction-ability", "unlock-mana-liquefaction", state.manaLiquefactionUnlocked, state.foundationUnlocked && canAffordMana(MANA_LIQUEFACTION_COST));
    updateOneTimeUnlock("technique-ability", "unlock-technique", state.techniqueUnlocked, state.foundationUnlocked && canAffordMana(TECHNIQUE_COST));
    updateOneTimeUnlock("mana-solidification-ability", "unlock-mana-solidification", state.manaSolidificationUnlocked, state.goldenCoreUnlocked && canAffordMana(MANA_SOLIDIFICATION_COST));
    updateOneTimeUnlock("minor-technique-ability", "unlock-minor-technique", state.minorTechniqueUnlocked, state.goldenCoreUnlocked && canAffordMana(MINOR_TECHNIQUE_COST));
    updateOneTimeUnlock("magic-treasure-ability", "unlock-magic-treasure", state.magicTreasureUnlocked, state.goldenCoreUnlocked && canAffordMana(MAGIC_TREASURE_COST));
    updateOneTimeUnlock("material-control-ability", "unlock-material-control", state.materialControlUnlocked, state.advancedRealmLevel >= 1 && canAffordMana(MATERIAL_CONTROL_COST));
    updateOneTimeUnlock("flying-escape-ability", "unlock-flying-escape", state.flyingEscapeUnlocked, state.advancedRealmLevel >= 1 && canAffordMana(FLYING_ESCAPE_COST));
    updateOneTimeUnlock("divine-sense-ability", "unlock-divine-sense", state.divineSenseUnlocked, state.advancedRealmLevel >= 1 && canAffordMana(DIVINE_SENSE_COST));
    updateOneTimeUnlock("great-cultivator-ability", "unlock-great-cultivator", state.greatCultivatorUnlocked, state.advancedRealmLevel >= 1 && canAffordMana(GREAT_CULTIVATOR_COST));
    updateOneTimeUnlock("second-nascent-soul-ability", "unlock-second-nascent-soul", state.secondNascentSoulUnlocked, state.advancedRealmLevel >= 1 && canAffordMana(SECOND_NASCENT_SOUL_COST));
    updateOneTimeUnlock("undying-primordial-spirit-ability", "unlock-undying-primordial-spirit", state.undyingPrimordialSpiritUnlocked, state.advancedRealmLevel >= 6 && canAffordImmortalPower(UNDYING_PRIMORDIAL_SPIRIT_COST));
    updateOneTimeUnlock("xuan-immortal-body-ability", "unlock-xuan-immortal-body", state.xuanImmortalBodyUnlocked, state.advancedRealmLevel >= 6 && canAffordImmortalPower(XUAN_IMMORTAL_BODY_COST));
    updateOneTimeUnlock("law-ability", "unlock-law", state.lawUnlocked, state.advancedRealmLevel >= 6 && canAffordImmortalPower(LAW_COST));
    updateOneTimeUnlock("spirit-world-ascension-ability", "unlock-spirit-world-ascension", state.spiritWorldAscensionUnlocked, state.advancedRealmLevel >= 2 && canAffordMana(SPIRIT_WORLD_ASCENSION_COST));
    updateOneTimeUnlock("aura-control-ability", "unlock-aura-control", state.auraControlUnlocked, state.advancedRealmLevel >= 2 && canAffordMana(AURA_CONTROL_COST));
    updateOneTimeUnlock("equal-heaven-longevity-ability", "unlock-equal-heaven-longevity", state.equalHeavenLongevityUnlocked, state.advancedRealmLevel >= 2 && canAffordMana(EQUAL_HEAVEN_LONGEVITY_COST));
    updateOneTimeUnlock("five-elements-ability", "unlock-five-elements", state.fiveElementsUnlocked, state.advancedRealmLevel >= 2 && canAffordMana(FIVE_ELEMENTS_COST));
    updateOneTimeUnlock("abundant-aura-ability", "unlock-abundant-aura", state.abundantAuraUnlocked, state.advancedRealmLevel >= 2 && canAffordMana(ABUNDANT_AURA_COST));
    updateOneTimeUnlock("brahma-demon-art-ability", "unlock-brahma-demon-art", state.brahmaDemonArtUnlocked, state.advancedRealmLevel >= 3 && canAffordMana(BRAHMA_DEMON_ART_COST));
    const trueSpiritTransformationMaxed = state.trueSpiritTransformationLevel >= 5;
    const trueSpiritTransformationRow = byId("true-spirit-transformation-ability");
    const trueSpiritTransformationButton = byId("unlock-true-spirit-transformation");
    toggleClassIfChanged(trueSpiritTransformationRow, "purchased", trueSpiritTransformationMaxed);
    trueSpiritTransformationRow.dataset.sortCost = String(trueSpiritTransformationMaxed
      ? Number.MAX_SAFE_INTEGER
      : nextTrueSpiritTransformationCost);
    setTextIfChanged(trueSpiritTransformationButton, trueSpiritTransformationMaxed ? "已达上限" : "升级");
    setDisabledIfChanged(trueSpiritTransformationButton, trueSpiritTransformationMaxed ||
      state.advancedRealmLevel < 3 || !canAffordMana(nextTrueSpiritTransformationCost));
    updateOneTimeUnlock("silver-tadpole-script-ability", "unlock-silver-tadpole-script", state.silverTadpoleScriptUnlocked, state.advancedRealmLevel >= 3 && canAffordMana(SILVER_TADPOLE_SCRIPT_COST));
    updateOneTimeUnlock("void-refining-to-qi-ability", "unlock-void-refining-to-qi", state.voidRefiningToQiUnlocked, state.advancedRealmLevel >= 3 && canAffordMana(VOID_REFINING_TO_QI_COST));
    updateOneTimeUnlock("immortal-realm-divine-ability", "unlock-immortal-realm-divine", state.immortalRealmDivineAbilityUnlocked, state.advancedRealmLevel >= 3 && canAffordMana(IMMORTAL_REALM_DIVINE_ABILITY_COST));
    updateOneTimeUnlock("spirit-refining-art-ability", "unlock-spirit-refining-art", state.spiritRefiningArtUnlocked, state.advancedRealmLevel >= 3 && canAffordMana(SPIRIT_REFINING_ART_COST));
    updateOneTimeUnlock("perfected-technique-ability", "unlock-perfected-technique", state.perfectedTechniqueUnlocked, state.advancedRealmLevel >= 4 && canAffordMana(PERFECTED_TECHNIQUE_COST));
    updateOneTimeUnlock("heaven-earth-aura-ability", "unlock-heaven-earth-aura", state.heavenEarthAuraUnlocked, state.advancedRealmLevel >= 4 && canAffordMana(HEAVEN_EARTH_AURA_COST));
    updateOneTimeUnlock("divine-ability-mastery-ability", "unlock-divine-ability-mastery", state.divineAbilityMasteryUnlocked, state.advancedRealmLevel >= 4 && canAffordMana(DIVINE_ABILITY_MASTERY_COST));
    updateOneTimeUnlock("dual-infant-unity-ability", "unlock-dual-infant-unity", state.dualInfantUnityUnlocked, state.advancedRealmLevel >= 4 && canAffordMana(DUAL_INFANT_UNITY_COST));
    updateOneTimeUnlock("aura-into-body-ability", "unlock-aura-into-body", state.auraIntoBodyUnlocked, state.advancedRealmLevel >= 4 && canAffordMana(AURA_INTO_BODY_COST));
    updateOneTimeUnlock("external-incarnation-ability", "unlock-external-incarnation", state.externalIncarnationUnlocked, state.advancedRealmLevel >= 4 && canAffordMana(EXTERNAL_INCARNATION_COST));
    updateOneTimeUnlock("demon-realm-journey-ability", "unlock-demon-realm-journey", state.demonRealmJourneyUnlocked, state.advancedRealmLevel >= 4 && canAffordMana(DEMON_REALM_JOURNEY_COST));
    updateOneTimeUnlock("return-to-origin-ability", "unlock-return-to-origin", state.returnToOriginUnlocked, state.advancedRealmLevel >= 4 && canAffordMana(RETURN_TO_ORIGIN_COST));
    updateOneTimeUnlock("natal-magic-treasure-ability", "unlock-natal-magic-treasure", state.natalMagicTreasureUnlocked, state.advancedRealmLevel >= 5 && canAffordMana(NATAL_MAGIC_TREASURE_COST));
    updateOneTimeUnlock("perfected-technique-completion-ability", "unlock-perfected-technique-completion", state.perfectedTechniqueCompletionUnlocked, state.advancedRealmLevel >= 5 && canAffordMana(PERFECTED_TECHNIQUE_COMPLETION_COST));
    updateOneTimeUnlock("roam-spirit-world-ability", "unlock-roam-spirit-world", state.roamSpiritWorldUnlocked, state.advancedRealmLevel >= 5 && canAffordMana(ROAM_SPIRIT_WORLD_COST));
    updateOneTimeUnlock("descend-realm-ability", "unlock-descend-realm", state.descendRealmUnlocked, state.advancedRealmLevel >= 5 && canAffordMana(DESCEND_REALM_COST));
    updateOneTimeUnlock("nascent-soul-completion-ability", "unlock-nascent-soul-completion", state.nascentSoulCompletionUnlocked, state.advancedRealmLevel >= 5 && canAffordMana(NASCENT_SOUL_COMPLETION_COST));
    updateOneTimeUnlock("spirit-travel-void-ability", "unlock-spirit-travel-void", state.spiritTravelVoidUnlocked, state.advancedRealmLevel >= 5 && canAffordMana(SPIRIT_TRAVEL_VOID_COST));
    updateOneTimeUnlock("golden-seal-script-ability", "unlock-golden-seal-script", state.goldenSealScriptUnlocked, state.advancedRealmLevel >= 5 && canAffordMana(GOLDEN_SEAL_SCRIPT_COST));
    }
    sortCostGroups();
  }

  const infinityPage = WIS.UI.Infinity.create({ ...context, performSavedAction });
  const bigNumberPage = WIS.UI.BigNumbers.create({ ...context, performSavedAction, bindHoldButton, isControlVisible: previewVisible });
  const xiuzhenPage = WIS.UI.Xiuzhen.create({ ...context, performSavedAction });
  const martialPage = WIS.UI.Martial.create({ ...context, performSavedAction, bindHoldButton, isControlVisible: previewVisible });
  function renderActionsPage() {
    bigNumberPage.render();
    if (!infinityPage.renderActions() && !bigNumberPage.isSelected()) renderPageContent("actions");
    martialPage.renderActions();
  }
  function renderUpgradesPage() { if (!infinityPage.renderUpgrades()) renderPageContent("upgrades"); }
  function renderCultivationContentPage() {
    renderPageContent("cultivation");
    xiuzhenPage.render({ page: activeCultivationPage, writePreview: writeSourcePreview });
    martialPage.renderCultivation();
    const multiple = Boolean(state.cultivation.additional?.length);
    setHiddenIfChanged(byId("cultivation-panel-switch"), !multiple);
    if (!multiple) viewedCultivation = null;
    if (multiple) {
      const selected = viewedCultivation || state.cultivation.active;
      for (const button of document.querySelectorAll("[data-system-panel]")) {
        const shown = button.dataset.systemPanel === selected;
        button.setAttribute("aria-pressed", String(shown));
        toggleClassIfChanged(button,"active",shown);
        setHiddenIfChanged(byId(button.dataset.systemPanel+"-progress"),!shown);
      }
    }
  }
  function renderTreasureProgress(element,key) {
    WIS.UI.Treasures.renderProgress(element,key, WIS.Meta.TreasureProgress.view(state, key), format);
  }

  function renderTreasuresPage() { renderPageContent("treasures"); xiuzhenPage.renderTreasures(); }
  function renderAchievementsPage() { renderAchievements(); }
  function switchStatisticsView(view) {
    const showCurrent = view === "current";
    byId("statistics-total-panel").hidden = showCurrent;
    byId("statistics-current-panel").hidden = !showCurrent;
    byId("statistics-total-tab").setAttribute("aria-selected", String(!showCurrent));
    byId("statistics-current-tab").setAttribute("aria-selected", String(showCurrent));
  }

  function renderBaseMultiplier(id, activity, purchased, ability) {
    const preview = byId(id+"-preview");
    setPreviewText(preview, () => {
      const multiplier = mulBN(WIS.Cultivation.Martial.huntianValue(state,1,1.5),WIS.Cultivation.Martial.abilityMultiplier(state,ability));
      const base = byId(id+"-upgrade").querySelector(".item-content p");
      setHiddenIfChanged(base,WIS.Core.BigNum.eq(multiplier,1.5));
      return (purchased ? "当前：" : "解锁后：") + activity + "倍率 ×" + format(multiplier,2);
    });
  }

  function renderStatisticsPage() {
    renderPageContent("statistics");
    for (const table of byId("statistics-page").querySelectorAll(".statistics-table")) {
      const hasLongValue = Array.from(table.querySelectorAll("td b")).some(value => value.textContent.length > 13);
      toggleClassIfChanged(table,"statistics-long-values",hasLongValue);
    }
  }

  const pageRenderers = Object.freeze({
    actions: renderActionsPage,
    upgrades: renderUpgradesPage,
    cultivation: renderCultivationContentPage,
    treasures: renderTreasuresPage,
    challenges: renderChallenges,
    achievements: renderAchievementsPage,
    statistics: renderStatisticsPage
  });

  function renderPage(pageName) {
    pageRenderers[pageName]?.();
  }

  function render(options) {
    renderSettlementStatus();
    const diag=WIS.Simulation?.FixedSegment?.diagnostics;
    const draw=()=>renderNow(options),run=()=>WIS.Core.Amount?.enabled()?WIS.Core.CertifiedRankMath.withWork(()=>WIS.Core.Effects.withFrozenState(runtime.getState(),draw)):draw();
    return diag ? diag.measure("render",run) : run();
  }
  function renderNow({ forceGlobal = false, forcePage = false } = {}) {
    if (!WIS.Core.Runtime.canPresentState()) return;
    renderCatchUpNotice(getCatchUpStatus());
    syncPreviewBacklog();
    syncExplorationPreviewStructure();
    const nextStructureKey = [state.cultivation.active, state.cultivation.additional, state.powerSystem.active, state.advancedRealmLevel,
      state.highestScaleIndex, state.activeChallenge, state.permanentRootLevel, state.scatterRetentionLevel].join("|");
    if (nextStructureKey !== structureKey) {
      structureKey = nextStructureKey;
      for (const page of PAGE_NAMES) structuralPages.add(page);
    }
    renderingStructure = forcePage || structuralPages.has(activePage);
    if (renderingStructure) structureRevision++;
    achievementPresentation.sync();
    renderCurrentPageOnly = true;
    try {
      if (forceGlobal || globalDirty) {
        renderGlobal();
        globalDirty = false;
      }
      if (forcePage || dirtyPages.has(activePage)) {
        renderPage(activePage);
        dirtyPages.delete(activePage);
        structuralPages.delete(activePage);
      }
    } finally {
      renderCurrentPageOnly = false;
      renderingStructure = false;
    }
    if (activePage === "achievements") {
      const reward = rawById("achievement-beyondFractal")?.querySelector(".achievement-reward strong");
      const current = WIS.Meta.Achievements.beyondFractalReward();
      if (reward && reward.textContent !== current) reward.textContent = current;
      for (const achievement of achievementDefinitions().filter(a=>["greatHeavenlyVenerable","universe","infiniteMultiverse","thickEarth","infiniteBox"].includes(a.key))) {
        const row=rawById(`achievement-${achievement.key}`)?.querySelector(".achievement-reward strong");
        if(row)setTextIfChanged(row,achievement.reward);
      }
    }
    martialPage.renderSummary();
    renderFocusedResources();
    if (rawById("automation-dialog")?.open) renderAutomationManager();
  }

  function bindHoldButton(id, action, { repeatAction = action, canRepeat = () => true, cooperative = false, managedCommit = false } = {}) {
    const commit = work => () => {
      if (managedCommit) return work();
      if (!beforePlayerAction(cooperative)) return false;
      const result = work();
      const completed=(value, deferred=false)=>{
        if(value!==false)context.completePlayerAction();
        const publication = deferred && runtime.has?.("renderAfterAction") ? "renderAfterAction" : "renderImmediately";
        runtime.call(cooperative && isHolding ? "render" : publication, activePage);
        return value;
      };
      if (result && typeof result.then === 'function') {
        if (cooperative) runtime.call('renderImmediately', activePage);
        return result.then(value=>completed(value,true));
      }
      return completed(result);
    };
    action = commit(action);
    repeatAction = commit(repeatAction);
    const button = typeof id === "string" ? byId(id) : id;
    let gesture = 0;
    let delayTimer = null;
    let repeatTimer = null;
    let repeatFrame = null;
    let suppressNextClick = false;
    let isHolding = false;
    let activePointerId = null;

    const clearTimers = () => {
      window.clearTimeout(delayTimer);
      window.clearTimeout(repeatTimer);
      if (repeatFrame !== null) window.cancelAnimationFrame(repeatFrame);
      repeatFrame = null;
      delayTimer = null;
      repeatTimer = null;
    };

    const stopRepeat = () => {
      gesture++;
      isHolding = false;
      clearTimers();
      activePointerId = null;
      if (cooperative && explorationHoldActive) {
        explorationHoldActive = false;
        // Clear scheduling before the final query, including if rendering throws.
        runtime.call("renderImmediately", activePage);
      }
    };

    const cancelRepeat = () => {
      stopRepeat();
      suppressNextClick = false;
    };

    const runRepeat = () => {
      if (offlineCatchUpStatus.locked === true) {
        cancelRepeat();
        return;
      }
      if (!isHolding || button.disabled || !canRepeat()) {
        stopRepeat();
        return;
      }
      let result;
      const started = gesture;
      try { result = repeatAction(); }
      catch (error) {
        try { stopRepeat(); } catch { /* Preserve the action failure and suppress the gesture click. */ }
        throw error;
      }
      const afterCompletion=result=>{
      if (gesture !== started) return;
      if ((cooperative || managedCommit) && result === false) { stopRepeat(); return; }
      if (offlineCatchUpStatus.locked === true || !isHolding || button.disabled || !canRepeat()) {
        if (offlineCatchUpStatus.locked === true) suppressNextClick = false;
        stopRepeat();
        return;
      }
      // One completion-owned continuation. Retain the existing rest interval,
      // then cross a rendering opportunity and a host task before acting again.
      repeatTimer = window.setTimeout(() => {
        repeatTimer = null;
        if (!cooperative) { runRepeat(); return; }
        repeatFrame = window.requestAnimationFrame(() => {
          repeatFrame = null;
          if (isHolding) repeatTimer = window.setTimeout(() => {
            repeatTimer = null;
            runRepeat();
          }, 0);
        });
      }, 110);
      };
      if(result&&typeof result.then==='function')result.then(afterCompletion,error=>{if(gesture===started)stopRepeat();runtime.call('showNotice',error.message);});
      else afterCompletion(result);
    };

    button.addEventListener("pointerdown", (event) => {
      if (offlineCatchUpStatus.locked === true) {
        event.preventDefault();
        cancelRepeat();
        return;
      }
      if (button.disabled || isHolding || (event.pointerType === "mouse" && event.button !== 0)) return;
      isHolding = true;
      activePointerId = event.pointerId;
      suppressNextClick = true;

      try {
        button.setPointerCapture(event.pointerId);
      } catch {
        // 不支持 Pointer Capture 的环境继续依赖取消、失焦与页面隐藏兜底。
      }

      if (cooperative) explorationHoldActive = true;
      let result;
      const started = gesture;
      try { result = action(); }
      catch (error) {
        try { stopRepeat(); } catch { /* Preserve the action failure and suppress the gesture click. */ }
        throw error;
      }
      const afterCompletion=result=>{
      if (gesture !== started) return;
      if (!isHolding || (cooperative || managedCommit) && result === false) { stopRepeat(); return; }
      delayTimer = window.setTimeout(() => {
        delayTimer = null;
        runRepeat();
      }, 420);
      };
      if(result&&typeof result.then==='function')result.then(afterCompletion,error=>{if(gesture===started)stopRepeat();runtime.call('showNotice',error.message);});
      else afterCompletion(result);
    });

    button.addEventListener("pointerup", (event) => {
      if (activePointerId !== null && event.pointerId !== activePointerId) return;
      stopRepeat();

      try {
        if (button.hasPointerCapture(event.pointerId)) {
          button.releasePointerCapture(event.pointerId);
        }
      } catch {
        // 指针可能已由浏览器释放。
      }
    });

    button.addEventListener("pointercancel", cancelRepeat);
    button.addEventListener("lostpointercapture", () => {
      if (isHolding) cancelRepeat();
    });
    window.addEventListener("pointerup", (event) => {
      if (!isHolding || (activePointerId !== null && event.pointerId !== activePointerId)) return;
      stopRepeat();
    });
    window.addEventListener("pointercancel", (event) => {
      if (!isHolding || (activePointerId !== null && event.pointerId !== activePointerId)) return;
      cancelRepeat();
    });
    window.addEventListener("blur", cancelRepeat);
    document.addEventListener("visibilitychange", cancelRepeat);

    button.addEventListener("contextmenu", (event) => event.preventDefault());
    button.addEventListener("click", (event) => {
      if (offlineCatchUpStatus.locked === true) {
        event.preventDefault();
        cancelRepeat();
        return;
      }
      if (cooperative && isHolding) { event.preventDefault(); return; }
      if (suppressNextClick) {
        event.preventDefault();
        suppressNextClick = false;
        return;
      }
      const result=action();
      if(result&&typeof result.then==='function')result.catch(error=>runtime.call('showNotice',error.message));
    });
    return cancelRepeat;
  }

  function bindManualScaleUpgrade(id, key, action) {
    bindHoldButton(id, () => session?session.withManual({kind:'scale',key},action):recordManualProgress(manualScaleUpgradeHistory,key,action));
  }

  function bindManualImmortalAbility(id, key, action) {
    if (!rawById(id)) {
      registerAdvancedAbilityBinding(id, key, action);
      return;
    }
    bindHoldButton(id, () => session?session.withManual({kind:'immortal',key},action):recordManualProgress(manualImmortalAbilityHistory,key,action));
  }

  function bindManualRealmBreakthrough(id, action) {
    bindHoldButton(id, () => session?session.withManual({kind:'realm'},action):recordManualRealmBreakthrough(action));
  }

  // 高级境界能力首次达到对应境界时创建，事件绑定在节点创建后补齐。

    function bindEvents() {
      document.addEventListener("toggle", event => {
        const details = event.target;
        if (details.tagName !== "DETAILS" || !details.open || !details.closest(".page") || !previewVisible(details)) return;
        structuralPages.add(activePage);
        dirtyPages.add(activePage);
        runtime.call("renderImmediately", activePage);
      }, true);
    configureBuildControlledUI();
    infinityPage.bind();
    bigNumberPage.bind();
    xiuzhenPage.bind();
    const blockInteractionDuringCatchUp = (event) => {
      // Recovery actions bypass ordinary gameplay admission, but must never
      // mutate the session captured by an active import transaction.
      const recoveryControl = event.target?.closest?.("#pause-offline-progress, #retry-offline-progress, #abandon-offline-progress, #convert-offline-progress, #convert-quiet-catch-up, #continue-after-offline, #retry-failed-save");
      if (recoveryControl) {
        if (recoveryControl.id==='retry-failed-save' && importTransaction?.phase==='release-failed') return;
        if (canChangeRecovery()) return;
        event.preventDefault(); event.stopImmediatePropagation(); return;
      }
      const readOnlyControl = event.target?.closest?.("#boot-status-panel, #save-export-dialog, #app-download-dialog, #dismiss-paused-catch-up, #show-paused-catch-up, #export-save, #export-unsaved-progress, #export-protected-save, #app-download-export, #open-settings, #close-settings, #offline-open-settings");
      if (readOnlyControl) return;
      // Only these presentation settings may drift while settlement owns a
      // candidate. Import owns the entire session, including its preferences.
      if (event.target?.closest?.(".theme-options, #auto-close-offline-toggle")) {
        if (canChangePreferences()) return;
        event.preventDefault(); event.stopImmediatePropagation(); applyTheme(); return;
      }
      const importing = importTransaction !== null;
      const sessionReplacementControl = event.target?.closest?.("#import-save, #import-file, #restore-save-backup, #reset-game");
      // A rejected control must not settle pending time inside an import hold.
      if (!importing && !sessionReplacementControl && !event.target?.closest?.("[data-page], [data-cultivation-page], summary") && ["pointerdown", "click", "keydown"].includes(event.type) && event.target?.closest?.("button, input, select, [role='button']") && !beforePlayerAction(!!event.target?.closest?.("#breathing-button, #exploration-button") || WIS.Core.Amount?.enabled()===true && !!event.target?.closest?.("#train-button"))) {
        event.preventDefault(); event.stopImmediatePropagation(); return;
      }
      if(context.canPerformSavedAction?.()===false){
        event.preventDefault();event.stopImmediatePropagation();return;
      }
      // Import/reset replace a session rather than settle its pending gameplay.
      // Their handlers retain the import-owner and confirmation checks.
      if (sessionReplacementControl) return;
      if (event.target?.closest?.("#save-export-dialog, #export-save, #export-unsaved-progress, #export-protected-save, #app-download-export, #open-settings, #close-settings")) return;
      const deferred=context.isDeferredActionPending?context.isDeferredActionPending():runtime.call('isDeferredActionPending')===true;
      if(deferred&&event.target?.closest?.('[data-page], [data-cultivation-page], #reset-game')){
        runtime.call('cancelDeferredAction','navigation');cancelExplorationPreviewWorks();return;
      }
      if(deferred&&event.target?.closest?.('#open-settings, #close-settings, #close-automation-manager, #export-save, #export-unsaved-progress, #export-protected-save, #retry-failed-save, #android-app-open, #app-download-close, #app-update-later, #app-download-export'))return;
      if (!importing && offlineCatchUpStatus.locked !== true && !deferred) return;
      if (!importing && event.target?.closest?.("#offline-progress-dialog")) return;
      if (!importing && offlineCatchUpStatus.phase === "paused" &&
          event.target?.closest?.("#settings-dialog, #automation-dialog, #catch-up-notice, #app-download-dialog")) return;
      if (event.type === "keydown" || event.type === "submit") {
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      const control = event.target?.closest?.("button, input, select, textarea, [role='button']");
      if (!control) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    ["pointerdown", "click", "keydown", "input", "change", "submit"].forEach((eventName) => {
      document.addEventListener(eventName, blockInteractionDuringCatchUp, true);
    });
    document.addEventListener('visibilitychange',()=>{
      if(!document.hidden)return;
      runtime.call('cancelDeferredAction','hidden');cancelExplorationPreviewWorks();
    });
    subscribeCatchUpStatus(status=>handleOfflineCatchUpStatus(status,false));
    document.querySelectorAll(".nav-item").forEach((button) => {
      button.addEventListener("click", () => switchPage(button.dataset.page));
    });
    const trainingAction=manual=>{if(session)return Scale.train(manual);if(!WIS.Core.Amount?.enabled())return train(manual);cancelExplorationPreviewWorks();const factory=snapshot=>WIS.Power.ScaleLogic.createTrainingActionWork(snapshot,manual,{worker:true});return context.requestDeferredAction?context.requestDeferredAction(factory):runtime.call('requestDeferredAction',factory);};
    bindHoldButton("train-button", () => trainingAction(true), {
      repeatAction: () => trainingAction(false),cooperative:WIS.Core.Amount?.enabled()===true,
      canRepeat: () => hasAchievement("lightningFiveWhip")
    });
    bindHoldButton("buy-running", buyRunning);
    bindManualScaleUpgrade("buy-exercise", "exercisePurchased", buyExercise);
    bindManualScaleUpgrade("buy-gym", "gymPurchased", buyGym);
    bindManualScaleUpgrade("buy-transcendent", "transcendentPurchased", buyTranscendent);
    bindManualScaleUpgrade("buy-focus", "focusPurchased", buyFocus);
    bindManualScaleUpgrade("buy-breathing-method", "breathingMethodPurchased", buyBreathingMethod);
    bindManualScaleUpgrade("buy-extreme-exercise", "extremeExercisePurchased", buyExtremeExercise);
    bindHoldButton("buy-rock", buyRock);
    bindManualScaleUpgrade("buy-water", "waterPurchased", buyWater);
    bindManualScaleUpgrade("buy-ghost-brain", "ghostBrainPurchased", buyGhostBrain);
    bindManualScaleUpgrade("buy-natural-strength", "naturalStrengthPurchased", buyNaturalStrength);
    bindManualScaleUpgrade("buy-mental-power", "mentalPowerPurchased", buyMentalPower);
    bindManualScaleUpgrade("buy-life-power", "lifePowerPurchased", buyLifePower);
    bindManualScaleUpgrade("buy-my-style", "myStylePurchased", buyMyStyle);
    bindManualScaleUpgrade("buy-intuition", "intuitionPurchased", buyIntuition);
    bindManualScaleUpgrade("buy-ghost-back", "ghostBackPurchased", buyGhostBack);
    bindManualScaleUpgrade("buy-sonic-movement", "sonicMovementPurchased", buySonicMovement);
    bindManualScaleUpgrade("buy-carbon-limit", "carbonLimitPurchased", buyCarbonLimit);
    bindManualScaleUpgrade("buy-killing-intent", "killingIntentPurchased", buyKillingIntent);
    bindManualScaleUpgrade("buy-rock-strike", "rockStrikePurchased", buyRockStrike);
    bindManualScaleUpgrade("buy-high-speed-metabolism", "highSpeedMetabolismPurchased", buyHighSpeedMetabolism);
    bindManualScaleUpgrade("buy-endurance-enhancement", "enduranceEnhancementPurchased", buyEnduranceEnhancement);
    bindManualScaleUpgrade("buy-bullet-time", "bulletTimePurchased", buyBulletTime);
    bindManualScaleUpgrade("buy-dynamic-focus", "dynamicFocusPurchased", buyDynamicFocus);
    bindManualScaleUpgrade("buy-super-perception", "superPerceptionPurchased", buySuperPerception);
    bindManualScaleUpgrade("buy-invulnerable", "invulnerablePurchased", buyInvulnerable);
    bindManualScaleUpgrade("buy-regeneration", "regenerationPurchased", buyRegeneration);
    bindManualScaleUpgrade("buy-superpower", "superpowerPurchased", buySuperpower);
    bindManualScaleUpgrade("buy-super-speed-thinking", "superSpeedThinkingPurchased", buySuperSpeedThinking);
    bindManualScaleUpgrade("buy-mountain-collapse", "mountainCollapsePurchased", buyMountainCollapse);
    bindManualScaleUpgrade("buy-mind-division", "mindDivisionLevel", buyMindDivision);
    bindManualScaleUpgrade("buy-hyper-regeneration", "hyperRegenerationPurchased", () => Scale.buyUpgrade("hyperRegeneration"));
    bindManualScaleUpgrade("buy-superpower-evolution", "superpowerEvolutionPurchased", () => Scale.buyUpgrade("superpowerEvolution"));
    bindManualScaleUpgrade("buy-earth-split", "earthSplitPurchased", () => Scale.buyUpgrade("earthSplit"));
    bindManualScaleUpgrade("buy-mental-domain", "mentalDomainPurchased", () => Scale.buyUpgrade("mentalDomain"));
    bindManualScaleUpgrade("buy-godspeed", "godspeedPurchased", () => Scale.buyUpgrade("godspeed"));
    bindManualScaleUpgrade("buy-subtle", "subtlePurchased", () => Scale.buyUpgrade("subtle"));
    bindManualScaleUpgrade("buy-sky-split", "skySplitPurchased", () => Scale.buyUpgrade("skySplit"));
    bindManualScaleUpgrade("buy-biological-quantification", "biologicalQuantificationPurchased", () => Scale.buyUpgrade("biologicalQuantification"));
    bindManualScaleUpgrade("buy-ghost-man-transformation", "ghostManTransformationPurchased", () => Scale.buyUpgrade("ghostManTransformation"));
    bindManualScaleUpgrade("buy-destroy-country", "destroyCountryPurchased", () => Scale.buyUpgrade("destroyCountry"));
    bindManualScaleUpgrade("buy-human-ghost-transformation", "humanGhostTransformationPurchased", () => Scale.buyUpgrade("humanGhostTransformation"));
    bindManualScaleUpgrade("buy-killing-intent-substance", "killingIntentSubstancePurchased", () => Scale.buyUpgrade("killingIntentSubstance"));
    bindManualScaleUpgrade("buy-energy-cycle", "energyCyclePurchased", () => Scale.buyUpgrade("energyCycle"));
    bindManualScaleUpgrade("buy-mountain-shatter", "mountainShatterPurchased", () => Scale.buyUpgrade("mountainShatter"));
    bindManualScaleUpgrade("buy-bioenergy", "bioenergyPurchased", () => Scale.buyUpgrade("bioenergy"));
    bindManualScaleUpgrade("buy-elementalization", "elementalizationPurchased", () => Scale.buyUpgrade("elementalization"));
    bindManualScaleUpgrade("buy-killing-intent-perception", "killingIntentPerceptionPurchased", () => Scale.buyUpgrade("killingIntentPerception"));
    bindManualScaleUpgrade("buy-killing-intent-wave", "killingIntentWavePurchased", () => Scale.buyUpgrade("killingIntentWave"));
    bindManualScaleUpgrade("buy-ultimate-intent", "ultimateIntentPurchased", () => Scale.buyUpgrade("ultimateIntent"));
    bindManualScaleUpgrade("buy-brain-domain-development", "brainDomainDevelopmentPurchased", () => Scale.buyUpgrade("brainDomainDevelopment"));
    bindManualScaleUpgrade("buy-continent-split", "continentSplitPurchased", () => Scale.buyUpgrade("continentSplit"));
    bindManualScaleUpgrade("buy-continent-collapse", "continentCollapsePurchased", () => Scale.buyUpgrade("continentCollapse"));
    bindManualScaleUpgrade("buy-wave-eye", "waveEyePurchased", () => Scale.buyUpgrade("waveEye"));
    bindManualScaleUpgrade("buy-elemental-awakening", "elementalAwakeningPurchased", () => Scale.buyUpgrade("elementalAwakening"));
    bindManualScaleUpgrade("buy-moonfall", "moonfallPurchased", () => Scale.buyUpgrade("moonfall"));
    bindManualScaleUpgrade("buy-flow-state", "flowStatePurchased", () => Scale.buyUpgrade("flowState"));
    bindManualScaleUpgrade("buy-selfhood", "selfhoodPurchased", () => Scale.buyUpgrade("selfhood"));
    bindManualScaleUpgrade("buy-freedom", "freedomPurchased", () => Scale.buyUpgrade("freedom"));
    bindManualScaleUpgrade("buy-chicxulub-meteorite", "chicxulubMeteoritePurchased", () => Scale.buyUpgrade("chicxulubMeteorite"));
    bindManualScaleUpgrade("buy-planet-will", "planetWillPurchased", () => Scale.buyUpgrade("planetWill"));
    bindManualScaleUpgrade("buy-star-spirit", "starSpiritPurchased", () => Scale.buyUpgrade("starSpirit"));
    bindManualScaleUpgrade("buy-star-shatter", "starShatterPurchased", () => Scale.buyUpgrade("starShatter"));
    bindManualScaleUpgrade("buy-space-quake", "spaceQuakePurchased", () => Scale.buyUpgrade("spaceQuake"));
    bindManualScaleUpgrade("buy-selfless", "selflessPurchased", () => Scale.buyUpgrade("selfless"));
    bindManualScaleUpgrade("buy-supernatural-fire", "supernaturalFirePurchased", () => Scale.buyUpgrade("supernaturalFire"));
    bindManualScaleUpgrade("buy-five-spirit-stone", "fiveSpiritStonePurchased", () => Scale.buyUpgrade("fiveSpiritStone"));
    bindManualScaleUpgrade("buy-self-suppression", "selfSuppressionPurchased", () => Scale.buyUpgrade("selfSuppression"));
    bindManualScaleUpgrade("buy-stellar-furnace", "stellarFurnacePurchased", () => Scale.buyUpgrade("stellarFurnace"));
    bindManualScaleUpgrade("buy-stellar-treasure-seeking", "stellarTreasureSeekingPurchased", () => Scale.buyUpgrade("stellarTreasureSeeking"));
    bindManualScaleUpgrade("buy-gravitational-collapse", "gravitationalCollapsePurchased", () => Scale.buyUpgrade("gravitationalCollapse"));
    bindManualScaleUpgrade("buy-galactic-return", "galacticReturnPurchased", () => Scale.buyUpgrade("galacticReturn"));
    bindManualScaleUpgrade("buy-stellar-sea-gift", "stellarSeaGiftPurchased", () => Scale.buyUpgrade("stellarSeaGift"));
    bindManualScaleUpgrade("buy-stellar-resonance", "stellarResonancePurchased", () => Scale.buyUpgrade("stellarResonance"));
    bindManualScaleUpgrade("buy-great-attractor", "greatAttractorPurchased", () => Scale.buyUpgrade("greatAttractor"));
    bindManualScaleUpgrade("buy-large-scale-adaptation", "largeScaleAdaptationPurchased", () => Scale.buyUpgrade("largeScaleAdaptation"));
    bindManualScaleUpgrade("buy-supercluster-collapse", "superclusterCollapsePurchased", () => Scale.buyUpgrade("superclusterCollapse"));
    bindManualScaleUpgrade("buy-cosmic-web", "cosmicWebPurchased", () => Scale.buyUpgrade("cosmicWeb"));
    bindManualScaleUpgrade("buy-scale-unification", "scaleUnificationPurchased", () => Scale.buyUpgrade("scaleUnification"));
    bindManualScaleUpgrade("buy-spacetime-framework", "spacetimeFrameworkPurchased", () => Scale.buyUpgrade("spacetimeFramework"));
    byId("toggle-ghost-back").addEventListener("click", toggleGhostBack);
    bindManualRealmBreakthrough("unlock-qi-refining", unlockQiRefining);
    bindHoldButton("breathing-button", () => {
      if(session)return Immortal.breathe().then(value=>{markExplorationPreviewDirty();return value;});
      cancelExplorationPreviewWorks();
      const result=context.requestDeferredAction
        ?context.requestDeferredAction(snapshot=>Immortal.createBreathingActionWork(snapshot))
        :runtime.call('requestDeferredAction',snapshot=>Immortal.createBreathingActionWork(snapshot));
      const finish=value=>{if(value!==false)markExplorationPreviewDirty();return value;};
      return result&&typeof result.then==='function'?result.then(finish):finish(result);
    }, {cooperative:true,canRepeat:()=>gteBN(state.joules,3000)});
    cancelExplorationHold = bindHoldButton("exploration-button", () => {
      if(session)return Immortal.explore().then(value=>{markExplorationPreviewDirty();return value;});
      const powerBefore = state.power;
      const finish=result=>{if(state.power!==powerBefore)markExplorationPreviewDirty();return state.power!==powerBefore?result:false;};
      // The browser always uses the cooperative owner. The synchronous domain
      // API remains available to compatibility callers and reference tests.
      const result=context.requestDeferredAction
        ?context.requestDeferredAction(snapshot=>Immortal.createExplorationActionWork(snapshot))
        :runtime.call('requestDeferredAction',snapshot=>Immortal.createExplorationActionWork(snapshot));
      return result&&typeof result.then==='function'?result.then(finish):finish(result);
    }, { cooperative: true, canRepeat: () => Immortal.explorationEnabled() &&
      gteBN(explorationPowerCost(), EXPLORATION_MINIMUM_POWER_COST) });
    bindManualImmortalAbility("unlock-immortal-life", "immortalLifeUnlocked", unlockImmortalLife);
    bindManualImmortalAbility("buy-qi-spell", "qiSpellLevel", buyQiSpell);
    bindManualRealmBreakthrough("unlock-foundation", unlockFoundation);
    bindManualRealmBreakthrough("unlock-golden-core", unlockGoldenCore);
    ADVANCED_REALMS.forEach((realm, index) => {
      bindManualRealmBreakthrough(`unlock-${realm.slug}`, () => unlockAdvancedRealm(index));
    });
    bindManualImmortalAbility("unlock-circulation", "circulationUnlocked", unlockCirculation);
    bindManualImmortalAbility("unlock-mana-liquefaction", "manaLiquefactionUnlocked", unlockManaLiquefaction);
    bindManualImmortalAbility("unlock-technique", "techniqueUnlocked", unlockTechnique);
    bindManualImmortalAbility("buy-foundation-spell", "foundationSpellLevel", buyFoundationSpell);
    bindManualImmortalAbility("buy-longevity", "longevityLevel", buyLongevity);
    bindManualImmortalAbility("buy-golden-core-longevity", "goldenCoreLongevityLevel", buyGoldenCoreLongevity);
    bindManualImmortalAbility("unlock-mana-solidification", "manaSolidificationUnlocked", unlockManaSolidification);
    bindManualImmortalAbility("unlock-minor-technique", "minorTechniqueUnlocked", unlockMinorTechnique);
    bindManualImmortalAbility("unlock-magic-treasure", "magicTreasureUnlocked", unlockMagicTreasure);
    bindManualImmortalAbility("unlock-material-control", "materialControlUnlocked", unlockMaterialControl);
    bindManualImmortalAbility("unlock-flying-escape", "flyingEscapeUnlocked", unlockFlyingEscape);
    bindManualImmortalAbility("buy-longevity-800", "longevity800Level", buyLongevity800);
    bindManualImmortalAbility("unlock-divine-sense", "divineSenseUnlocked", unlockDivineSense);
    bindManualImmortalAbility("unlock-great-cultivator", "greatCultivatorUnlocked", unlockGreatCultivator);
    bindManualImmortalAbility("unlock-second-nascent-soul", "secondNascentSoulUnlocked", unlockSecondNascentSoul);
    bindManualImmortalAbility("unlock-spirit-world-ascension", "spiritWorldAscensionUnlocked", () => unlockManaAbility("spiritWorldAscensionUnlocked", SPIRIT_WORLD_ASCENSION_COST));
    bindManualImmortalAbility("unlock-aura-control", "auraControlUnlocked", () => unlockManaAbility("auraControlUnlocked", AURA_CONTROL_COST));
    bindManualImmortalAbility("unlock-equal-heaven-longevity", "equalHeavenLongevityUnlocked", () => unlockManaAbility("equalHeavenLongevityUnlocked", EQUAL_HEAVEN_LONGEVITY_COST));
    bindManualImmortalAbility("unlock-five-elements", "fiveElementsUnlocked", () => unlockManaAbility("fiveElementsUnlocked", FIVE_ELEMENTS_COST));
    bindManualImmortalAbility("unlock-abundant-aura", "abundantAuraUnlocked", () => unlockManaAbility("abundantAuraUnlocked", ABUNDANT_AURA_COST));
    bindManualImmortalAbility("buy-heavenly-treasure", "heavenlyTreasureLevel", buyHeavenlyTreasure);
    bindManualImmortalAbility("unlock-brahma-demon-art", "brahmaDemonArtUnlocked", () => unlockVoidRefinementAbility("brahmaDemonArtUnlocked", BRAHMA_DEMON_ART_COST));
    bindManualImmortalAbility("unlock-true-spirit-transformation", "trueSpiritTransformationLevel", buyTrueSpiritTransformation);
    bindManualImmortalAbility("unlock-silver-tadpole-script", "silverTadpoleScriptUnlocked", () => unlockVoidRefinementAbility("silverTadpoleScriptUnlocked", SILVER_TADPOLE_SCRIPT_COST));
    bindManualImmortalAbility("unlock-void-refining-to-qi", "voidRefiningToQiUnlocked", () => unlockVoidRefinementAbility("voidRefiningToQiUnlocked", VOID_REFINING_TO_QI_COST));
    bindManualImmortalAbility("unlock-immortal-realm-divine", "immortalRealmDivineAbilityUnlocked", () => unlockVoidRefinementAbility("immortalRealmDivineAbilityUnlocked", IMMORTAL_REALM_DIVINE_ABILITY_COST));
    bindManualImmortalAbility("unlock-spirit-refining-art", "spiritRefiningArtUnlocked", () => unlockVoidRefinementAbility("spiritRefiningArtUnlocked", SPIRIT_REFINING_ART_COST));
    bindManualImmortalAbility("unlock-perfected-technique", "perfectedTechniqueUnlocked", () => Immortal.buyAbility("perfectedTechnique"));
    bindManualImmortalAbility("unlock-heaven-earth-aura", "heavenEarthAuraUnlocked", () => Immortal.buyAbility("heavenEarthAura"));
    bindManualImmortalAbility("unlock-divine-ability-mastery", "divineAbilityMasteryUnlocked", () => Immortal.buyAbility("divineAbilityMastery"));
    bindManualImmortalAbility("unlock-dual-infant-unity", "dualInfantUnityUnlocked", () => Immortal.buyAbility("dualInfantUnity"));
    bindManualImmortalAbility("unlock-aura-into-body", "auraIntoBodyUnlocked", () => Immortal.buyAbility("auraIntoBody"));
    bindManualImmortalAbility("unlock-external-incarnation", "externalIncarnationUnlocked", () => Immortal.buyAbility("externalIncarnation"));
    bindManualImmortalAbility("unlock-demon-realm-journey", "demonRealmJourneyUnlocked", () => Immortal.buyAbility("demonRealmJourney"));
    bindManualImmortalAbility("unlock-return-to-origin", "returnToOriginUnlocked", () => Immortal.buyAbility("returnToOrigin"));
    bindManualImmortalAbility("unlock-natal-magic-treasure", "natalMagicTreasureUnlocked", () => Immortal.buyAbility("natalMagicTreasure"));
    bindManualImmortalAbility("unlock-perfected-technique-completion", "perfectedTechniqueCompletionUnlocked", () => Immortal.buyAbility("perfectedTechniqueCompletion"));
    bindManualImmortalAbility("unlock-roam-spirit-world", "roamSpiritWorldUnlocked", () => Immortal.buyAbility("roamSpiritWorld"));
    bindManualImmortalAbility("unlock-descend-realm", "descendRealmUnlocked", () => Immortal.buyAbility("descendRealm"));
    bindManualImmortalAbility("buy-mystic-heavenly-treasure", "mysticHeavenlyTreasureLevel", () => Immortal.buyAbility("mysticHeavenlyTreasure"));
    bindManualImmortalAbility("unlock-nascent-soul-completion", "nascentSoulCompletionUnlocked", () => Immortal.buyAbility("nascentSoulCompletion"));
    bindManualImmortalAbility("unlock-spirit-travel-void", "spiritTravelVoidUnlocked", () => Immortal.buyAbility("spiritTravelVoid"));
    bindManualImmortalAbility("unlock-golden-seal-script", "goldenSealScriptUnlocked", () => Immortal.buyAbility("goldenSealScript"));
    bindManualImmortalAbility("unlock-undying-primordial-spirit", "undyingPrimordialSpiritUnlocked", () => Immortal.buyAbility("undyingPrimordialSpirit"));
    bindManualImmortalAbility("buy-immortal-aperture", "immortalApertureLevel", () => Immortal.buyAbility("immortalAperture"));
    bindManualImmortalAbility("unlock-xuan-immortal-body", "xuanImmortalBodyUnlocked", () => Immortal.buyAbility("xuanImmortalBody"));
    bindManualImmortalAbility("unlock-law", "lawUnlocked", () => Immortal.buyAbility("law"));
    bindManualImmortalAbility("unlock-immortal-aperture-ii", "immortalApertureIIUnlocked", () => Immortal.buyAbility("immortalApertureII"));
    bindManualImmortalAbility("unlock-spirit-domain", "spiritDomainUnlocked", () => Immortal.buyAbility("spiritDomain"));
    bindManualImmortalAbility("unlock-threads-of-law", "threadsOfLawUnlocked", () => Immortal.buyAbility("threadsOfLaw"));
    bindManualImmortalAbility("unlock-immortal-aperture-iii", "immortalApertureIIIUnlocked", () => Immortal.buyAbility("immortalApertureIII"));
    bindManualImmortalAbility("unlock-spirit-capture-return", "spiritCaptureReturnUnlocked", () => Immortal.buyAbility("spiritCaptureReturn"));
    bindManualImmortalAbility("unlock-indestructible-dharma-body", "indestructibleDharmaBodyUnlocked", () => Immortal.buyAbility("indestructibleDharmaBody"));
    bindManualImmortalAbility("unlock-five-elements-treasure", "fiveElementsTreasureUnlocked", () => Immortal.buyAbility("fiveElementsTreasure"));
    bindManualImmortalAbility("unlock-immortal-aperture-iv", "immortalApertureIVUnlocked", () => Immortal.buyAbility("immortalApertureIV"));
    bindManualImmortalAbility("unlock-immortal-aperture-v", "immortalApertureVUnlocked", () => Immortal.buyAbility("immortalApertureV"));
    bindManualImmortalAbility("unlock-law-affinity", "lawAffinityUnlocked", () => Immortal.buyAbility("lawAffinity"));
    bindManualImmortalAbility("unlock-flawless-jade-body", "flawlessJadeBodyUnlocked", () => Immortal.buyAbility("flawlessJadeBody"));
    bindManualImmortalAbility("unlock-spirit-domain-world-transformation", "spiritDomainWorldTransformationUnlocked", () => Immortal.buyAbility("spiritDomainWorldTransformation"));
    bindManualImmortalAbility("unlock-immortal-aperture-vi", "immortalApertureVIUnlocked", () => Immortal.buyAbility("immortalApertureVI"));
    bindManualImmortalAbility("unlock-soul-qualitative-change", "soulQualitativeChangeUnlocked", () => Immortal.buyAbility("soulQualitativeChange"));
    bindManualImmortalAbility("unlock-immortal-aperture-vii", "immortalApertureVIIUnlocked", () => Immortal.buyAbility("immortalApertureVII"));
    bindManualImmortalAbility("unlock-trinity", "trinityUnlocked", () => Immortal.buyAbility("trinity"));
    bindManualImmortalAbility("unlock-unity-with-dao", "unityWithDaoUnlocked", () => Immortal.buyAbility("unityWithDao"));
    bindManualImmortalAbility("unlock-law-origin", "lawOriginUnlocked", () => Immortal.buyAbility("lawOrigin"));
    bindManualImmortalAbility("unlock-law-crystal-filament", "lawCrystalFilamentUnlocked", () => Immortal.buyAbility("lawCrystalFilament"));
    bindManualImmortalAbility("unlock-sever-three-corpses", "severThreeCorpsesUnlocked", () => Immortal.buyAbility("severThreeCorpses"));
    bindManualImmortalAbility("unlock-ultimate-immortal-aperture", "ultimateImmortalApertureUnlocked", () => Immortal.buyAbility("ultimateImmortalAperture"));
    bindManualImmortalAbility("unlock-dao-law-unity", "daoLawUnityUnlocked", () => Immortal.buyAbility("daoLawUnity"));
    bindManualImmortalAbility("unlock-dao-domain", "daoDomainUnlocked", () => Immortal.buyAbility("daoDomain"));
    bindManualImmortalAbility("unlock-dao-power", "daoPowerUnlocked", () => Immortal.buyAbility("daoPower"));
    bindManualImmortalAbility("unlock-dao-time-law", "daoTimeLawUnlocked", () => Immortal.buyAbility("daoTimeLaw"));
    bindManualImmortalAbility("unlock-dao-assimilation", "daoAssimilationUnlocked", () => Immortal.buyAbility("daoAssimilation"));
    byId("statistics-total-tab").addEventListener("click", () => switchStatisticsView("total"));
    byId("statistics-current-tab").addEventListener("click", () => switchStatisticsView("current"));
    byId("scatter-rebuild").addEventListener("click", scatterAndRebuild);
    byId("reincarnate").addEventListener("click", reincarnate);
    byId("toggle-innate-deficiency").addEventListener("click", () => {
      if (state.activeChallenge === "innateDeficiency") exitChallenge();
      else startChallenge("innateDeficiency");
    });
    byId("toggle-powerless").addEventListener("click", () => {
      if (state.activeChallenge === "powerless") exitChallenge();
      else startChallenge("powerless");
    });
    byId("toggle-longevity").addEventListener("click", () => {
      if (state.activeChallenge === "longevity") exitChallenge();
      else startChallenge("longevity");
    });
    byId("toggle-five-misfortunes").addEventListener("click", () => {
      if (state.activeChallenge === "fiveMisfortunes") exitChallenge();
      else startChallenge("fiveMisfortunes");
    });
    byId("toggle-complete-realm").addEventListener("click", () => {
      if (state.activeChallenge === "completeRealm") exitChallenge();
      else startChallenge("completeRealm");
    });
    byId("toggle-moonless").addEventListener("click", () => {
      if (state.activeChallenge === "moonless") exitChallenge();
      else startChallenge("moonless");
    });
    byId("toggle-planet-suppression").addEventListener("click", () => {
      if (state.activeChallenge === "planetSuppression") exitChallenge();
      else startChallenge("planetSuppression");
    });
    ["severEvilCorpse", "severGoodCorpse", "severSelfCorpse"].forEach((challengeKey) => {
      const idPrefix = challengeKey === "severEvilCorpse" ? "sever-evil-corpse" : challengeKey === "severGoodCorpse" ? "sever-good-corpse" : "sever-self-corpse";
      byId(`toggle-${idPrefix}`).addEventListener("click", () => {
        if (state.activeChallenge === challengeKey) exitChallenge();
        else startChallenge(challengeKey);
      });
    });
    byId("toggle-qi-refining-hundred-thousand-years").addEventListener("click", () => {
      if (state.activeChallenge === "qiRefiningHundredThousandYears") exitChallenge();
      else startChallenge("qiRefiningHundredThousandYears");
    });
    byId("toggle-solar-power").addEventListener("click", () => {
      if (state.activeChallenge === "solarPower") exitChallenge();
      else startChallenge("solarPower");
    });
    byId("toggle-galaxy").addEventListener("click", () => {
      if (state.activeChallenge === "galaxy") exitChallenge();
      else startChallenge("galaxy");
    });
    byId("toggle-black-hole").addEventListener("click", () => {
      if (state.activeChallenge === "blackHole") exitChallenge();
      else startChallenge("blackHole");
    });
    const cultivationControls=document.createElement('section');cultivationControls.id='cultivation-management';cultivationControls.className='infinity-details';cultivationControls.hidden=true;
    cultivationControls.innerHTML='<h3>体系管理</h3><p>清空体系当前资源、境界、能力及自动化进度；保留J、战力、大数、宝物、成就、挑战奖励、历史统计与永久重修奖励、宝物资格。挑战或离线结算进行中不可操作。</p><button type="button" id="cultivation-reset">重置当前体系</button> <button type="button" id="cultivation-switch-immortal">切换到仙道</button> <button type="button" id="cultivation-switch-martial">切换到武道</button>';
    rawById('cultivation-choices').after(cultivationControls);
    for(const [id,target] of [['cultivation-reset',null],['cultivation-switch-immortal','immortal'],['cultivation-switch-martial','martial']])rawById(id).addEventListener('click',()=>{
      const I=actionFacade('infinity',WIS.Meta.Infinity);if(getCatchUpStatus().locked||I.cultivationActionStatus(state,target)!=='ready')return;
      const name=target==='immortal'?'仙道':target==='martial'?'武道':'当前体系';
      const resetTarget = state.cultivation.additional?.length ? "主修"+(state.cultivation.active==="immortal"?"仙道":"武道") : "当前体系";
      if(!window.confirm((target?'重置体系进度并切换到'+name:'重置'+resetTarget+'进度')+'？资源、境界、能力及自动化进度将清空；共享进度、历史、永久奖励及宝物资格保留。'))return;
      runtime.call('cancelDeferredAction','cultivation-reset');cancelExplorationHold();cancelExplorationPreviewWorks();
      performSavedAction(()=>I.changeCultivation(state,target),()=>{resetCultivationPage();structuralPages.add('cultivation');markCostGroupsDirty();showNotice(target?'已切换到'+name:'当前体系进度已重置');});
    });
    document.querySelectorAll("[data-system-panel]").forEach(button => button.addEventListener("click", () => {
      viewedCultivation = button.dataset.systemPanel;
      renderCultivationContentPage();
      renderFocusedResources();
    }));
    document.querySelectorAll("[data-cultivation]").forEach((button) => {
      button.addEventListener("click", () => {
        const choose = () => chooseCultivation(button.dataset.cultivation,button.dataset.selectionMode);
        if (session) return performSavedAction(choose,resetCultivationPage);
        choose();
        context.completePlayerAction();
      });
    });
    document.querySelectorAll("[data-cultivation-page]").forEach((button) => {
      button.addEventListener("click", () => switchCultivationPage(button.dataset.cultivationPage));
    });
    byId("exit-hidden-challenge").addEventListener("click", () => exitChallenge());
    byId("toggle-challenge-filter").addEventListener("click", async () => {
      await savePreference('hideCompletedChallenges', !state.hideCompletedChallenges);
      renderChallenges();
    });
    byId("toggle-achievement-filter").addEventListener("click", async () => {
      await savePreference('hideUnlockedAchievements', !state.hideUnlockedAchievements);
      markAchievementsDirty();
      renderAchievements();
    });
    const saveBeforeLeaving = () => {
      if(session)return !WIS.Core.Save.status().unsaved&&!importTransaction;
      try { saveState({ closing: true }); }
      catch(error) { WIS.Core.Save.noteFailure(error); }
      return !WIS.Core.Save.status().unsaved && context.canPersistConfirmedState?.() !== false && WIS.Core.Save.sessionPolicy().persistenceAllowed !== false && !importTransaction;
    };
    window.addEventListener("beforeunload", event => {
      saveBeforeLeaving();
      if (WIS.Core.Save.status().unsaved) {
        // Hosts that support beforeunload require both forms; do not interrupt
        // ordinary refresh when the final save has actually succeeded.
        event.preventDefault();
        event.returnValue = "";
      }
    });
    window.addEventListener("pagehide", () => {if(session)void Promise.resolve(saveState({closing:true})).catch(error=>WIS.Core.Save.noteFailure(error));else saveBeforeLeaving();});
    let nativeBackup = null, nativeActive = true;
    const backupSection = byId("native-backup-settings");
    if (WIS.UI.NativePlatform?.isNative() && window.Capacitor.Plugins?.WisBackup) {
      backupSection.hidden = false;
      const paintBackup = status => {
        byId("backup-directory-label").textContent = status.directoryName || "尚未选择目录";
        byId("backup-toggle").textContent = status.enabled ? "已开启" : "已关闭";
        byId("backup-toggle").setAttribute("aria-checked", String(status.enabled));
        byId("backup-interval").value = String(status.hours);
        byId("backup-last").textContent = status.lastSuccess ? "上次成功：" + new Date(status.lastSuccess).toLocaleString() : "尚无成功备份";
        byId("backup-status").textContent = status.error || status.lastError || status.message || "";
        for (const id of ["backup-directory","backup-toggle","backup-interval","backup-now"]) byId(id).disabled = status.busy;
        byId("backup-toggle").disabled = status.busy || !status.directory;
        byId("backup-now").disabled = status.busy || !status.directory;
      };
      nativeBackup = WIS.UI.NativePlatform.createBackupController({
        bridge: window.Capacitor.Plugins.WisBackup,
        capture: captureExportText,
        ready: () => context.canPersistConfirmedState?.() === true &&
          WIS.Core.Save.sessionPolicy().persistenceAllowed === true &&
          !importTransaction && !importSave.pending && !getCatchUpStatus().locked,
        active: () => nativeActive && !document.hidden,
        onChange: paintBackup
      });
      const backupAction = work => { void work().catch(error => {
        byId("backup-status").textContent = "本地备份设置失败：" + error.message;
        safeOperationNotice("本地备份设置失败：" + error.message);
      }); };
      byId("backup-directory").addEventListener("click", () => backupAction(async () => {
        await nativeBackup.choose(); await nativeBackup.check();
      }));
      byId("backup-toggle").addEventListener("click", () => backupAction(async () => {
        await nativeBackup.configure({enabled: !nativeBackup.status().enabled}); await nativeBackup.check();
      }));
      byId("backup-interval").addEventListener("change", event => backupAction(async () => {
        await nativeBackup.configure({hours: Number(event.target.value)}); await nativeBackup.check();
      }));
      byId("backup-now").addEventListener("click", () => { void nativeBackup.check(true); });
      window.setInterval(() => { if (nativeActive && !document.hidden) void nativeBackup.check(); }, 30000);
      document.addEventListener("visibilitychange", () => { if (!document.hidden) void nativeBackup.check(); });
      void nativeBackup.check();
    }

    if (WIS.UI.NativePlatform?.isNative()) {
      void WIS.UI.NativePlatform.install({
        notice: safeOperationNotice, onExitFailed:()=>session?.resumeAfterExitFailure(), saveBeforeLeaving: async()=>{
          if(!session)return saveBeforeLeaving();
          if(importTransaction)return false;
          try{const saved=await saveState({closing:true});return saved===true&&!WIS.Core.Save.status().unsaved;}
          catch(error){WIS.Core.Save.noteFailure(error);return false;}
        },
        onAppState: active => { if (!active) { cancelExplorationHold(); cancelExplorationPreviewWorks(); } context.onNativeAppState?.(active); nativeActive = active; if (active) void nativeBackup?.check(); },
        closeSurface: () => {
          const dialogs = Array.from(document.querySelectorAll("dialog[open]"));
          const dialog = document.activeElement?.closest?.("dialog[open]") || dialogs[dialogs.length - 1];
          if (dialog) { if (dialog.dispatchEvent(new Event("cancel", {cancelable:true}))) WIS.UI.Dialog.close(dialog); return true; }
          // Status toasts (including the exit hint) are not dismissible panels.
          return false;
        }
      }).catch(error => safeOperationNotice("App 初始化失败：" + error.message));
    }

    appDistribution = WIS.UI.AppDistribution?.mount({exportSave});
    const settingsDialog = byId("settings-dialog");
    const automationDialog = byId("automation-dialog");
    const offlineProgressDialog = byId("offline-progress-dialog");
    const importInput = byId("import-file");
    const renderAutoCloseSetting = () => {
      const enabled=state.autoCloseOfflineDialogEnabled!==false;
      const button=byId("auto-close-offline-toggle");
      button.setAttribute("aria-checked",String(enabled));
      button.textContent=enabled?"已开启":"已关闭";
    };
    const openSettings = () => {
      renderSettlementStatus();
      renderAutoCloseSetting();
      WIS.UI.Dialog.open(settingsDialog);
    };
    syncResourceMode();
    portraitResources?.addEventListener("change",syncResourceMode);
    byId("toggle-resource-panel").addEventListener("click", () => {
      if(portraitResources?.matches)phoneExpanded=!phoneExpanded;
      else desktopExpanded=!desktopExpanded;
      syncResourceMode();
    });
    byId("open-settings").addEventListener("click", openSettings);
    byId("offline-open-settings").addEventListener("click", openSettings);
    byId("auto-close-offline-toggle").addEventListener("click", async () => {
      if (!canChangePreferences()) { renderAutoCloseSetting(); return; }
      await savePreference('autoCloseOfflineDialogEnabled',state.autoCloseOfflineDialogEnabled===false);
      renderAutoCloseSetting();
      handleOfflineCatchUpStatus(getCatchUpStatus());
    });
    byId("pause-offline-progress").addEventListener("click", () => {
      if (canChangeRecovery()) context.pauseCatchUpByPlayer();
    });
    for (const id of ["convert-offline-progress", "convert-quiet-catch-up"]) byId(id).addEventListener("click", async () => {
      if (!canChangeRecovery() || offlineAbandonPending) return;
      offlineAbandonPending = true;
      try {
        const result = await context.convertOfflineToCompensation();
        if (result.converted) {
          offlineCompletedSummary = null;
          closeOfflineProgressDialog();
          showNotice(`已保留已结算收益，新增 ${formatElapsedTime(result.clockSeconds)} 两倍在线收益额度。`, 6000);
        } else if (result.error) showNotice(`转换失败，原时间与额度已保留：${result.error}`, 6000);
      } catch (error) {
        showNotice(`转换失败：${error?.message || error}`, 6000);
      } finally {
        offlineAbandonPending = false;
        handleOfflineCatchUpStatus(getCatchUpStatus());
      }
    });
    byId("close-settings").addEventListener("click", () => WIS.UI.Dialog.close(settingsDialog));
    settingsDialog.addEventListener("click", (event) => {
      if (event.target === settingsDialog) WIS.UI.Dialog.close(settingsDialog);
    });
    byId("open-automation-manager").addEventListener("click", () => {
      WIS.UI.Dialog.close(settingsDialog);
      renderAutomationManager(true);
      WIS.UI.Dialog.open(automationDialog);
    });
    byId("close-automation-manager").addEventListener("click", () => WIS.UI.Dialog.close(automationDialog));
    automationDialog.addEventListener("click", (event) => {
      if (event.target === automationDialog) WIS.UI.Dialog.close(automationDialog);
    });
    offlineProgressDialog.addEventListener("cancel", (event) => {
      if (getCatchUpStatus().phase !== 'paused') event.preventDefault();
    });
    byId('dismiss-paused-catch-up').addEventListener('click', () => closeOfflineProgressDialog());
    byId('show-paused-catch-up').addEventListener('click', () => openOfflineProgressDialog());
    byId("retry-offline-progress").addEventListener("click", () => {
      if (!canChangeRecovery()) return;
      void retryCatchUp();
    });
    byId("abandon-offline-progress").addEventListener("click", () => {
      void abandonOfflineProgress();
    });
    byId("continue-after-offline").addEventListener("click", () => {
      if (!canChangeRecovery()) return;
      dismissOfflineSummary();
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && offlineCompletedSummary) handleOfflineCatchUpStatus(getCatchUpStatus());
    });
    byId("automation-groups").addEventListener("click", async (event) => {
      const button = event.target.closest("button[data-automation-id]");
      const definition = button ? AUTOMATION_BY_ID.get(button.dataset.automationId) : null;
      if (!definition || !definition.isUnlocked() || definition.isDisabled?.()) return;
      const enabled = !definition.isEnabled();
      const saved = await definition.setEnabled(enabled);
      renderAutomationManager(true);
      if (saved) showNotice(`${definition.name}已${enabled ? "开启" : "关闭"}`);
    });
    document.querySelectorAll('input[name="theme"]').forEach((input) => {
      input.addEventListener("change", async () => {
        if (!canChangePreferences()) { applyTheme(); return; }
        await savePreference('theme',input.value==='dark'?'dark':'light');
        applyTheme();
      });
    });
    byId("export-save").addEventListener("click", exportSave);
    byId("save-export-close").addEventListener("click", () => WIS.UI.Dialog.close(byId("save-export-dialog")));
    byId("save-export-file").addEventListener("click", () => void performSaveExport("file"));
    byId("save-export-generic").addEventListener("click", () => void performSaveExport("generic"));
    byId("save-export-share").addEventListener("click", () => void performSaveExport("share"));
    byId("save-export-view").addEventListener("click", () => { byId("save-export-text-panel").hidden = false; });
    byId("save-export-copy").addEventListener("click", async () => {
      const area = byId("save-export-text"); area.focus(); area.select();
      try {
        if (!navigator.clipboard?.writeText) throw Error("clipboard unavailable");
        await navigator.clipboard.writeText(exportSnapshot.text);
        byId("save-export-status").textContent = "完整存档文本已复制。请粘贴并保存为 JSON 文件。";
      } catch (_) { byId("save-export-status").textContent = "自动复制不可用，已选中完整文本，请使用系统复制菜单。"; }
    });
    WIS.Core.Save.subscribeStatus(renderSaveStatus);
    renderSaveStatus();
    byId("retry-failed-save").addEventListener("click", async () => {
      if(importTransaction?.phase==="release-failed"){rollbackUIImportTransaction(importTransaction,"import-picker-retry");return;}
      if (!canChangeRecovery()) return;
      try { await saveState(); } catch (error) { WIS.Core.Save.noteFailure(error); }
    });
    byId("export-unsaved-progress").addEventListener("click", () => exportSave({confirmedOnly:true}));
    byId("restore-save-backup").addEventListener("click", () => {
      const text=localStorage.getItem(WIS.Core.Save.backupKey());
      if (!text) { showNotice("还没有导入前备份。"); return; }
      void importSave({ text: async () => text, preserveBackup: true });
    });
    byId("export-protected-save").addEventListener("click", () => {
      const text=WIS.Core.Save.storageSnapshot().text;
      if (!text) { showNotice("没有本地存档文件。"); return; }
      openSaveExport(text, "WIS-本地原始存档.json", "raw");
    });
    const beginImportSelection = () => {
      if (importSave.pending || importTransaction) {
        showNotice("正在导入，请等待当前操作完成。");
        return;
      }
      const transaction = beginUIImportTransaction("picking");
      if (!transaction) {
        showNotice("无法开始导入：当前会话无法进入安全冻结状态。", 4000);
        return;
      }
      importInput.value = "";
      importPickerAway = false;
      // Do not leave the old recovery modal stacked behind the file picker.
      // Its state is preserved and will be re-presented on rollback if needed.
      closeOfflineProgressDialog();
      traceImportLifecycle("picker-open", { token: transaction.token });
      try { importInput.click(); } catch (error) {
        if (rollbackUIImportTransaction(transaction, "import-picker-open-failed"))
          showNotice(`无法打开文件选择器：${error?.message || error}`, 6000);
      }
    };
    byId("import-save").addEventListener("click", beginImportSelection);
    importInput.addEventListener("change", () => {
      const [file] = importInput.files;
      if (file) {
        window.clearTimeout(importPickerReturnTimer); importPickerReturnTimer = null;
        importPickerAway = false;
        if (importTransaction) importTransaction.phase = "reading";
        traceImportLifecycle("file-change", { token: importTransaction?.token || null, name: file.name || "" });
        void importSave(file);
      } else if (importTransaction?.phase === "picking") {
        if (rollbackUIImportTransaction(importTransaction, "import-picker-empty") && !session)
          showNotice("已取消导入，原进度已恢复。", 1800);
      }
      importInput.value = "";
    });
    importInput.addEventListener("cancel", () => {
      if (importTransaction?.phase !== "picking") return;
      window.clearTimeout(importPickerReturnTimer); importPickerReturnTimer = null;
      importPickerAway = false;
      if (rollbackUIImportTransaction(importTransaction, "import-picker-cancel") && !session)
        showNotice("已取消导入，原进度已恢复。", 1800);
    });
    const notePickerReturn = () => {
      if (!importPickerAway) return;
      importPickerAway = false;
      schedulePickerReturnCheck(importInput);
    };
    window.addEventListener("blur", () => {
      if (importTransaction?.phase === "picking") importPickerAway = true;
    });
    window.addEventListener("focus", notePickerReturn);
    document.addEventListener("visibilitychange", () => {
      if (importTransaction?.phase !== "picking") return;
      if (document.hidden) importPickerAway = true;
      else notePickerReturn();
    });
    byId("reset-game").addEventListener("click", resetGame);

    // DEBUG SPEED CONTROL: START（HTML按钮缺失时本区块不会影响游戏）
    const debugSpeedButton = rawById("debug-speed-button");
    const cycleDebugSpeed = async () => {
      if (!BUILD.enableSpeedControls || !debugSpeedButton || debugSpeedButton.disabled) return;
      const currentSpeed = Number(debugSpeedButton.dataset.multiplier) || 1;
      const currentIndex = debugSpeedOptions.indexOf(currentSpeed);
      const nextSpeed = debugSpeedOptions[(currentIndex + 1) % debugSpeedOptions.length];
      if(session){
        debugSpeedButton.disabled=true;
        try{await session.setDevSpeed(nextSpeed);}
        catch(error){safeOperationNotice(error.message);return;}
        finally{debugSpeedButton.disabled=false;}
      }
      debugSpeedButton.dataset.multiplier = String(nextSpeed);
      debugSpeedButton.textContent = `速度 ×${nextSpeed}`;
    };
    if (BUILD.enableSpeedControls) {
      debugSpeedButton?.addEventListener("click", cycleDebugSpeed);
      document.addEventListener("keydown", (event) => {
        if (!event.altKey || event.ctrlKey || event.metaKey || event.key.toLowerCase() !== "s") return;
        event.preventDefault();
        cycleDebugSpeed();
      });
    }
    const formulaToggle = rawById("formula-details-toggle");
    if (BUILD.enableFormulaDetails) formulaToggle?.addEventListener("click", () => {
      formulaDetailsExpanded = !formulaDetailsExpanded;
      configureBuildControlledUI();
      if (formulaDetailsExpanded) renderResourceDebugPanel();
    });
    if (BUILD.enableFormulaDetails) rawById("formula-details-refresh")?.addEventListener("click", renderResourceDebugPanel);
    // DEBUG SPEED CONTROL: END

    }

    function resetCultivationPage() {
      markExplorationPreviewDirty();
      activeCultivationPage = "realms";
      dirtyPages.add("cultivation");
    }
    function effectiveDevSpeed() {
      if (!BUILD.enableSpeedControls) return 1;
      const savedSpeed = Number(rawById("debug-speed-button")?.dataset.multiplier) || 1;
      return debugSpeedOptions.includes(savedSpeed) ? savedSpeed : 1;
    }

    return Object.freeze({
      requestExplorationPreviewRefresh,
      onFirstOnlineSettlement: () => appDistribution?.afterOnlineSettlement(),
      __test: Object.freeze({markExplorationPreviewDirty, explorationPreviewPending:()=>[...explorationPreviewWorks.keys()],explorationPreviewState: () => [...explorationPreviews].map(([key, s]) => ({ key, calculatedAt:s.calculatedAt, dirty:s.dirty })), renderOnlineCompensation,handleOfflineCatchUpStatus,dismissOfflineSummary,
        closeOfflineProgressDialog,status:()=>offlineCatchUpStatus,importSave,readSaveFileText,
        importPhases:()=>lastImportPhases}),
      render, renderResourceDebugPanel, renderAchievements, renderChallenges, renderCultivationPage,
      ensureAchievementCards, applyTheme, switchPage, switchCultivationPage,
      showNotice, showAchievementNotice, showScaleNotice, bindEvents,
      resetCultivationPage, dismissOfflineSummary, effectiveDevSpeed, getDebugSpeedMultiplier: effectiveDevSpeed,
      ensureAdvancedRealmAbilityGroups,
      markGlobalDirty, markCurrentPageDirty, markPagesDirty,
      markCostGroupsDirty, markAchievementsDirty
    });
  }

  WIS.UI.App = Object.freeze({ scaleUpgradePreviewText, create, advancedRealmAbilityIndexesForLevel, globalRateText, createRelativeGrowthHintCache });
}(window.WIS));
