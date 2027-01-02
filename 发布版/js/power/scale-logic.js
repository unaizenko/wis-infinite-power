(function defineScaleLogic(WIS) {
  "use strict";

  const runtime = WIS.Core.Runtime;
  let state = runtime.state;
  function withScaleState(current,work){const previous=state;state=current;try{return work();}finally{state=previous;}}
  const measure=(name,fn)=>WIS.Simulation?.Profiler?WIS.Simulation.Profiler.measure('scale.'+name,fn):fn();
  const snapshotMemo=(name,fn)=>WIS.Core.Effects.memoFrozen('scale.'+name,()=>measure(name,fn),state);

  const huntian = (tier,value,base=1,source=state) => WIS.Cultivation.Martial?.huntianValue?.(source,tier,value,base) ?? value;
  const CONFIG = WIS.Core.Config;
  const TREASURE_RULES = WIS.Meta.TreasureRules;
  const {
    BN, ZERO, ONE, add, sub, mul, div, pow: rawPow, pow10, sqrt, log10: rawLog10,
    max: maxBN, min: minBN, gt, gte, lt, lte, eq,
    isFiniteBN, sum: sumBN, product: productBN, toNumber
  } = WIS.Core.BigNum;
  const pow=(a,b)=>WIS.Simulation?.Profiler?.enabled()?measure('BigNum.pow',()=>rawPow(a,b)):rawPow(a,b);
  const log10=a=>WIS.Simulation?.Profiler?.enabled()?measure('BigNum.log10',()=>rawLog10(a)):rawLog10(a);
  const {
    decayingChance, multipliedChance,
    rollRewardAttempts
  } = WIS.Core.Probability;
  const POWER_COSTS = CONFIG.costs.power;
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
  const TRAINING_J_DECAY_SCALE = CONFIG.training.decayScale, TRAINING_J_DECAY_LOG_DIVISOR = CONFIG.training.decayLogDivisor, TRAINING_J_DECAY_POWER = CONFIG.training.decayPower;
  const SCALE_THRESHOLDS = CONFIG.scales;
  const RESOURCE_SOFTCAP_STAGES = CONFIG.softcaps;
  const RESOURCE_SOFTCAP_INTEGRATION_LOG_STEP = 0.01;
  // Progressive settlement gets a fixed continuous-integration budget. Stage crossings
  // may use one additional segment per configured stage, so cost never follows magnitude.
  const RESOURCE_SOFTCAP_PROGRESSIVE_MAX_SEGMENTS = 60;
  
  
  
  
  const CHALLENGE_DEFINITIONS = CONFIG.challenges;
  const GHOST_BRAIN_CONFIG = CONFIG.ghostBrain;
  const FOCUS_SOURCE_CURVE_CONFIG = CONFIG.focus.sourceCurve;
  const STAR_ENHANCEMENT_CONFIG = CONFIG.starEnhancements;
  const STAR_SOFTCAP_ACHIEVEMENT_CONFIG = CONFIG.starSoftcapAchievement;
  const SCALE_TREASURE_CONFIG = CONFIG.scaleTreasures;
  const CONTINENT_REFERENCE_POWER = 8.368e22;

  const calculateSourceGain = (options) => WIS.Core.Formulas.source(options);
  // These nodes have no implicit player inputs. Read the active providers
  // first, then compare the actual ordered operands of the source formula.
  // A change in a provider that yields the same number stops here.
  function rateValue(id,inputs,compute) {
    const batch=WIS.Core.Effects.rateBatch(state);
    return batch?batch.derive(id,inputs,compute):compute();
  }
  function rateSource(id,base,multipliers=[],exponents=[]) {
    return rateValue(id,[base,multipliers.length,...multipliers,...exponents],
      ()=>calculateSourceGain({base,multipliers,exponents}));
  }
  const calculateRegionGain = (sources, options) => WIS.Core.Formulas.region(sources, options);
  const multiplyEffectGroups = (groups) => WIS.Core.Formulas.multiply(Object.values(groups).flat());
  const updateLifetimeStatistics = (...args) => runtime.call("updateLifetimeStatistics", ...args);
  const showScaleNotice = (...args) => runtime.call("showScaleNotice", ...args);
  const checkActiveChallengeCompletion = (...args) => runtime.call("checkActiveChallengeCompletion", ...args);
  const showNotice = (...args) => runtime.call("showNotice", ...args);
  const saveState = (...args) => runtime.call("save", ...args);
  const render = (...args) => runtime.call("render", ...args);
  const achievementStates = (...args) => runtime.call("achievementStates", ...args);
  const notifyNewAchievements = (...args) => runtime.call("notifyNewAchievements", ...args);
  
  const celestialDeclineExponent = (...args) => runtime.call("celestialDeclineExponent", ...args);
  const hasAchievement = (key) => WIS.Meta.Achievements.has(state, key);
  const upgradesUnlocked = () => hasAchievement("powerOne");

  function resourceMagnitude(value, scale = ONE) {
    return log10(add(ONE, div(maxBN(ZERO, value), scale)));
  }

  function resourceMagnitudeAt(source, key, scale=ONE) {
    if (!WIS.Core.Amount?.enabled()) return resourceMagnitude(dynamicResource(source,key),scale);
    const E=WIS.Core.Effects;
    return E.productionMagnitude(E.dynamicResourceQuantity(source,key),scale);
  }
  function dynamicResource(source, resourceKey) {
    return WIS.Core.Effects.dynamicResourceValue(source, resourceKey);
  }

  function sourceImprintCount(key, source = state) {
    return maxBN(ZERO, BN(source?.treasureImprints?.[key] ?? ZERO)).floor();
  }

  function resourceSoftcapRealmLevel() {
    const getRealmLevel = WIS.Cultivation?.ImmortalLogic?.cultivationRealmLevel;
    return typeof getRealmLevel === "function"
      ? Math.max(0, Number(getRealmLevel()) || 0)
      : 0;
  }

  function compatibleSoftcapExponent(value) {
    const decimal = minBN(ONE, maxBN(ZERO, value));
    const numeric = decimal.toNumber();
    // Keep the public API numeric throughout its historical range, but never
    // collapse a valid positive Decimal exponent to native zero on conversion.
    return Number.isFinite(numeric) && (numeric > 0 || !gt(decimal, ZERO))
      ? numeric
      : decimal;
  }

  // Immutable configuration only; dynamic pressure is still recomputed per snapshot.
  const softcapStageConstants = new Map(RESOURCE_SOFTCAP_STAGES.map(stage =>
    [stage, { strength: BN(stage.strength), growth: BN(stage.growth) }]));

  const isQuantity=value=>WIS.Core.Amount?.isAmount(value)===true;
  const stockAmount=value=>isQuantity(value)?WIS.Core.Amount.from(value):maxBN(ZERO,value);
  const stockAbove=(value,threshold)=>isQuantity(value)?WIS.Core.Amount.compare(value,threshold)>0:gt(value,threshold);
  function baseSoftcapStageExponent(amount, stage) {
    if(isQuantity(amount))return computeBaseSoftcapStageExponent(amount,stage);
    const decimalAmount = maxBN(ZERO, amount);
    const memo = WIS.Core.Effects.scopeMemo(state);
    if (!memo) return computeBaseSoftcapStageExponent(decimalAmount, stage);
    const key = `scale.softcapBase:${stage.name}:${decimalAmount.sign}:${decimalAmount.layer}:${decimalAmount.mag}`;
    if (!memo.has(key)) memo.set(key, computeBaseSoftcapStageExponent(decimalAmount, stage));
    return memo.get(key);
  }

  function computeBaseSoftcapStageExponent(decimalAmount, stage) {
    if(isQuantity(decimalAmount)){
      if(!stockAbove(decimalAmount,stage.threshold))return 1;
      const orders=WIS.Core.AmountFormulas.logRatio(decimalAmount,stage.threshold),constants=softcapStageConstants.get(stage)||stage;
      return compatibleSoftcapExponent(div(ONE,add(ONE,add(mul(constants.strength,orders),mul(constants.growth,pow(orders,1.5))))));
    }
    if (lte(decimalAmount, stage.threshold)) return 1;
    const overflowOrders = log10(div(decimalAmount, stage.threshold));
    const constants = softcapStageConstants.get(stage) || stage;
    const pressure = add(
      mul(constants.strength, overflowOrders),
      mul(constants.growth, pow(overflowOrders, 1.5))
    );
    return compatibleSoftcapExponent(div(ONE, add(ONE, pressure)));
  }

  function softcapStageExponent(amount, stage, retainedPressure = 1) {
    const base = baseSoftcapStageExponent(amount, stage);
    const exponent = retainedPressure === 1 ? base
      : compatibleSoftcapExponent(sub(ONE, mul(retainedPressure, sub(ONE, base))));
    if (stage.name !== "爆星" || !state.spaceQuakePurchased) return exponent;
    return compatibleSoftcapExponent(sub(
      ONE,
      mul(
        sub(ONE, exponent),
        huntian(10,STAR_ENHANCEMENT_CONFIG.spaceQuake.remainingPressureMultiplier)
      )
    ));
  }

  function resourceSoftcapStageActive(stage, realmLevel = resourceSoftcapRealmLevel(), normalLayer = true, sourceKind = "normal") {
    const martial = WIS.Cultivation.Martial;
    if(normalLayer&&(WIS.Cultivation.Mystic?.removes(state,stage)||WIS.Cultivation.Adventurer?.removes(state,stage)||WIS.Cultivation.Science?.removes(state,stage)))return false;
    if (normalLayer && sourceKind === "normal" && martial?.heartRemovesStage(state,stage)) return false;
    if (normalLayer && WIS.Cultivation.Xiuzhen?.softcapRemoved(state, stage)) return false;
    return stage.removedAtRealm === null || realmLevel < stage.removedAtRealm;
  }

  // Removal depends on the cultivation snapshot, not the stock being quoted.
  // Keep the ordered stages only inside this immutable source calculation.
  // A restored challenge still needs the removed list for its pressure.
  function frozenSoftcapStages(realm, sourceKind = "normal") {
    const E=WIS.Core.Effects;
    const memo=E.rateBatch(state)?E.scopeMemo(state):E.fixedOnlineQuantityMemo?.(state);
    if (!memo) return null;
    const key = 'scale.activeStages|' + realm + '|' + sourceKind;
    if (!memo.has(key)) {
      const stages = RESOURCE_SOFTCAP_STAGES.filter(stage => resourceSoftcapStageActive(stage, realm, true, sourceKind));
      memo.set(key, stages);
    }
    return memo.get(key);
  }

  function adjustedNormalStageExponent(currentAmount, stage, applySpaceQuake, sourceKind = "normal", retainedPressure = 1) {
    const base = applySpaceQuake
      ? softcapStageExponent(currentAmount, stage, retainedPressure)
      : retainedPressure === 1 ? baseSoftcapStageExponent(currentAmount, stage)
      : sub(ONE, mul(retainedPressure, sub(ONE, baseSoftcapStageExponent(currentAmount, stage))));
    const martial = WIS.Cultivation.Martial;
    const heartAdjusted = sourceKind === "normal" && martial?.active(state)
      ? martial.heartExponent(state, stage, base) : base;
    if (sourceKind === "normal" && martial?.active(state) && !WIS.Core.Registries.isCultivationActive(state,"immortal")) return heartAdjusted;
    const immortal = WIS.Cultivation?.ImmortalLogic;
    const daoAdjusted = typeof immortal?.daoAdjustedSoftcapExponent === "function"
      ? immortal.daoAdjustedSoftcapExponent(heartAdjusted)
      : heartAdjusted;
    return typeof immortal?.qiAdjustedSoftcapExponent === "function"
      ? immortal.qiAdjustedSoftcapExponent(daoAdjusted, sourceKind === "mana")
      : daoAdjusted;
  }

  function resourceSoftcapStageExponents(currentAmount, sourceKind = "normal", applySpaceQuake = true, applyRealmAdjustments = true) {
    const amount = stockAmount(currentAmount);
    const realmLevel = resourceSoftcapRealmLevel();
    const restoreRemoved = applyRealmAdjustments && state.activeChallenge === "heavenlyFiveDeclines";
    const active = applyRealmAdjustments && frozenSoftcapStages(realmLevel, sourceKind);
    const stages = active && !restoreRemoved ? active : RESOURCE_SOFTCAP_STAGES;
    return stages
      .filter((stage) => stockAbove(amount, stage.threshold) && (restoreRemoved || active || resourceSoftcapStageActive(stage, realmLevel, applyRealmAdjustments, sourceKind)))
      .map((stage) => ({
        name: stage.name,
        exponent: applyRealmAdjustments
          ? adjustedNormalStageExponent(amount, stage, applySpaceQuake, sourceKind,
            restoreRemoved && !(active ? active.includes(stage) : resourceSoftcapStageActive(stage, realmLevel, true, sourceKind))
              ? CONFIG.challenges.heavenlyFiveDeclines.softcapPressure : 1)
          : applySpaceQuake ? softcapStageExponent(amount, stage) : baseSoftcapStageExponent(amount, stage)
      }));
  }

  // Capture the stages that actually apply, not the identity of a system.
  // A realm, technology, heart threshold or a second cultivation path can
  // change the list. Restoration also needs the original removal mask.
  function pressureInputs(kind,realmAdjustments,quake) {
    const E=WIS.Core.Effects;
    return E.memoFrozen('pressureInputs|'+kind+'|'+realmAdjustments+'|'+quake,()=>{
      const M=WIS.Cultivation.Martial,I=WIS.Cultivation.ImmortalLogic;
      const realm=resourceSoftcapRealmLevel();
      const active=realmAdjustments&&frozenSoftcapStages(realm,kind);
      const stages=active?RESOURCE_SOFTCAP_STAGES.map(stage=>active.includes(stage)):null;
      const restored=realmAdjustments&&state.activeChallenge==='heavenlyFiveDeclines';
      const martial=realmAdjustments&&kind==='normal'&&M.active(state);
      const heart=martial&&M.heartReliefEnabled(state);
      const immortal=realmAdjustments&&WIS.Core.Registries.isCultivationActive(state,'immortal');
      const assimilation=immortal&&I.daoAncestorActive()&&state.daoAssimilationUnlocked;
      const qi=immortal&&I.qiRefiningChallengeActive();
      const space=quake&&state.spaceQuakePurchased;
      return [realm,restored,martial,immortal,qi,heart?M.quantity(state,'heart'):null,
        assimilation?WIS.Core.Resources.readExact('cultivation.immortal.immortalPower',state):null,
        qi?state.currentQiLayer:null,space?M.huntianFactor(state,10):null,...(stages||[])];
    },state);
  }

  function originalNormalResourceSoftcapExponent(currentAmount, applySpaceQuake, sourceKind = "normal", applyRealmAdjustments = true, omit = null, channel = '') {
    const amount = stockAmount(currentAmount);
    // Focus with and without supernatural fire uses the same scalar stock.
    // Exact quantities (including signed remainders) never key by projection.
    const memo = !omit && !isQuantity(amount) && WIS.Core.Effects.fixedOnlineQuantityMemo?.(state);
    const key = memo && ['scale.pressure', sourceKind, applySpaceQuake, applyRealmAdjustments,
      amount.sign, amount.layer, amount.mag].join('|');
    if (memo && memo.has(key)) return memo.get(key);
    const calculate=()=>resourceSoftcapStageExponents(amount,sourceKind,applySpaceQuake,applyRealmAdjustments)
      .filter(stage=>!omit||!omit(stage.name))
      .reduce((exponent,stage)=>mul(exponent,stage.exponent),ONE);
    const batch=WIS.Core.Effects.rateBatch(state);
    let baseExponent;
    if(batch){
      const id=['pressure',channel,sourceKind,applySpaceQuake,applyRealmAdjustments,!!omit].join('|');
      const inputs=pressureInputs(sourceKind,applyRealmAdjustments,applySpaceQuake);
      // Infinity can omit the early or late stages with the same balance.
      const excluded=omit?RESOURCE_SOFTCAP_STAGES.map(stage=>omit(stage.name)):[];
      baseExponent=batch.derive(id,[amount,...inputs,...excluded],calculate);
    }else baseExponent=calculate();
    // Achievement and time-dependent recovery always use this segment's clock.
    const achievementAdjustedExponent = hasAchievement("scale10")
      ? sub(
        ONE,
        mul(
          sub(ONE, baseExponent),
          STAR_SOFTCAP_ACHIEVEMENT_CONFIG.remainingPressureMultiplier
        )
      )
      : baseExponent;
    const result = utmostPuritySoftcapExponent(achievementAdjustedExponent);
    if (memo && typeof result === "number") memo.set(key, result);
    return result;
  }

  function resourceSoftcapExponent(currentAmount, sourceKind = "normal") {
    return normalResourceSoftcapExponent(currentAmount, true, sourceKind);
  }

  function resourceSoftcapBaseExponent(currentAmount) {
    return normalResourceSoftcapExponent(currentAmount, false);
  }

  function specialResourceSoftcapExponent(currentAmount) {
    return normalResourceSoftcapExponent(currentAmount, true, "normal", false);
  }

  function utmostPuritySoftcapExponent(exponent, elapsedSeconds = state.currentScaleElapsedSeconds) {
    const originalExponent = minBN(ONE, maxBN(ZERO, exponent));
    const selectedCultivation = state.cultivation?.active ?? state.cultivationSystem;
    const immortalCultivationSelected = WIS.Core.Registries.isCultivationActive(state,"immortal") || selectedCultivation === "仙道";
    if (!hasAchievement("utmostPurity") || (selectedCultivation && !immortalCultivationSelected)) {
      return compatibleSoftcapExponent(originalExponent);
    }
    const config = CONFIG.achievementEffects;
    const elapsed = Math.max(0, Number(elapsedSeconds) || 0);
    const weakening = 1 + config.utmostPuritySoftcapLossCoefficient *
      Math.log2(1 + elapsed / config.timeScaleSeconds);
    if (weakening === 1) return compatibleSoftcapExponent(originalExponent);
    return compatibleSoftcapExponent(sub(
      ONE,
      div(sub(ONE, originalExponent), weakening)
    ));
  }

  function planetSuppressionRewardExponent(currentAmount,resource='') {
    if (challengeCompletionCount("planetSuppression") < 1) return 1;
    const pressure=originalNormalResourceSoftcapExponent(currentAmount,true,"normal",true,null,'planet:'+resource);
    const softcapExponent = Math.max(0, Math.min(1, pressure));
    return 1 + STAR_SOFTCAP_ACHIEVEMENT_CONFIG.challengeRewardLossConversion
      * (1 - softcapExponent);
  }

  function planetSuppressionSoftcapExponent(currentAmount) {
    if (state.activeChallenge !== "planetSuppression") return 1;
    const challenge = CHALLENGE_DEFINITIONS.planetSuppression;
    const threshold = SCALE_THRESHOLDS[challenge.requiredScaleIndex]?.power;
    const starStage = RESOURCE_SOFTCAP_STAGES.find((stage) => stage.name === "爆星");
    if (!gt(threshold, ZERO) || !starStage) return 1;
    const amount = stockAmount(currentAmount);
    const saturated = isQuantity(amount) ? WIS.Core.Amount.compare(amount, threshold) >= 0 : gte(amount, threshold);
    const progress = saturated ? 1 : Math.max(0, Math.min(1,
      toNumber(div((isQuantity(amount)?WIS.Core.AmountFormulas.logOnePlusRatio(amount,1):log10(add(ONE, amount))), log10(add(ONE, threshold))), 0)
    ));
    const virtualAmount = mul(threshold, pow10(1 + 4 * progress));
    const baseExponent = baseSoftcapStageExponent(virtualAmount, starStage);
    let remainingPressure = 1 - baseExponent;
    if (state.spaceQuakePurchased) {
      remainingPressure *= huntian(10,STAR_ENHANCEMENT_CONFIG.spaceQuake.remainingPressureMultiplier);
    }
    if (hasAchievement("scale10")) {
      remainingPressure *= STAR_SOFTCAP_ACHIEVEMENT_CONFIG.remainingPressureMultiplier;
    }
    return 1 - remainingPressure;
  }

  function resourceSoftcapSettlementExponent(currentAmount) {
    return compatibleSoftcapExponent(mul(
      resourceSoftcapExponent(currentAmount),
      planetSuppressionSoftcapExponent(currentAmount)
    ));
  }

  function applySoftcapExponent(rawGain, exponent) {
    if(isQuantity(rawGain))return quantitySoftcapExponent(rawGain,exponent);
    const gain = maxBN(ZERO, rawGain);
    if (!gt(gain, ZERO)) return ZERO;
    const decimalExponent = minBN(ONE, maxBN(ZERO, exponent));
    if (gte(decimalExponent, ONE)) return gain;
    if (!gt(decimalExponent, ZERO)) return ZERO;
    const poweredLog = mul(log10(add(ONE, gain)), decimalExponent);
    if (!gt(poweredLog, ZERO)) return ZERO;
    // Decimal can represent the tiny result even when subtracting 1 from 10^x
    // cannot. Use the expm1 limit for that precision-only edge case.
    return lt(poweredLog, "1e-8")
      ? mul(poweredLog, Math.LN10)
      : sub(pow10(poweredLog), ONE);
  }

  function applyResourceSoftcap(rawGain, currentAmount) {
    if(isQuantity(rawGain))return infinitySoftcapGain(rawGain,currentAmount);
    const gain = maxBN(ZERO, rawGain);
    if (!gt(gain, ZERO)) return ZERO;
    return infinitySoftcapGain(gain, currentAmount);
  }

  function originalInfinitySoftcapGain(gain, amount, kind="normal", special=false) {
    const I=WIS.Meta.Infinity,C=WIS.Meta.InfinityConfig;
    const early=I.softcapWeakening(state,C.earlyLastStage),late=I.softcapWeakening(state,"宇宙结构");
    const base=applySoftcapExponent(gain,originalNormalResourceSoftcapExponent(amount,true,kind,!special));
    if((!early&&!late)||!gt(gain,ZERO))return base;
    const cutoff=CONFIG.scales.findIndex(x=>x.name===C.earlyLastStage);
    const isEarly=name=>CONFIG.scales.findIndex(x=>x.name===name)<=cutoff;
    const without=(a,b)=>applySoftcapExponent(gain,originalNormalResourceSoftcapExponent(amount,true,kind,!special,name=>isEarly(name)?a:b));
      // Shared weakening interpolates the whole scale result. Only the excess
      // weakening belongs to one group; tensor interpolation would cross-mix it.
      const shared=Math.min(early,late),strongest=Math.max(early,late);
      const scoped=strongest>shared?without(early>late,late>early):base;
      const partial=I.interpolate(base,scoped,shared<1?(strongest-shared)/(1-shared):0);
      return I.interpolate(partial,gain,shared);
  }
  // Restored challenge stages enter the ordinary weakening pipeline before
  // achievement adjustments and Infinity interpolation; there is no hard floor.
  function normalResourceSoftcapExponent(amount,spaceQuake,kind="normal",realm=true,omit=null) {
    return originalNormalResourceSoftcapExponent(amount,spaceQuake,kind,realm,omit);
  }
  function infinitySoftcapGain(gain,amount,kind="normal",special=false,prepared=null) {
    if(isQuantity(gain))return quantityInfinitySoftcapGain(gain,amount,kind,special,prepared);
    return originalInfinitySoftcapGain(gain,amount,kind,special);
  }
  function infinitySoftcapInverse(actual, amount) {
    if(isQuantity(actual)){
      const A=WIS.Core.Amount,F=WIS.Core.AmountFormulas,I=WIS.Meta.Infinity,C=WIS.Core.CertifiedRankMath;
      actual=A.from(actual);amount=A.from(amount);
      return C.withWork(()=>{
        // Results depend on the complete stocks AND the candidate's effects.
        // Scope identities are private to this arithmetic work, never global.
        const domain=runtime.getState(),scope=WIS.Core.Effects.continuationMemo?.(domain)||deferredDynamicRateScope;
        let stateKey;
        if(scope){
          const owners=C.memo('quantity-inverse-domains');let roots=owners.get(scope);
          if(!roots){roots=new Map();owners.set(scope,roots);}
          if(!roots.has(domain))roots.set(domain,roots.size+1);
          stateKey=['immutable-scope', [...owners.keys()].indexOf(scope),roots.get(domain)];
        }else stateKey=WIS.Core.State.toSerializable(domain);
        const key='quantity-inverse|'+JSON.stringify([A.words(actual),A.words(amount),runtime.getMathPolicy(),stateKey]);
        return C.task(key,function*(){
          const exponent=yield ()=>resourceSoftcapExponent(amount);
          const upper=yield ()=>rawGainForSoftcappedActualGain(actual,exponent);
          if(!I.softcapWeakening(state,'恒星')&&!I.softcapWeakening(state,'宇宙结构'))return upper;
          if(yield ()=>A.compare(actual,0)===0)return A.from(0);
          // One inverse owns a fixed stock and immutable effect context.
          const prepared=new Map();
          const compare=yield ()=>createQuantityInverseComparator(amount,prepared);
          let lo=yield ()=>F.log10(actual),hi=yield ()=>F.log10(upper);
          const below=coordinate=>{const gain=A.from(pow10(coordinate));const quick=compare(gain,actual);return quick===null?A.compare(infinitySoftcapGain(gain,amount,'normal',false,prepared),actual)<0:quick;};
          const narrowed=yield* narrowQuantityInverseBounds(lo,hi,amount,prepared,below);
          if(narrowed){lo=narrowed.lo;hi=narrowed.hi;}
          // Keep bounds and the pending midpoint across suspension. Every new
          // bound is checked against the original rounded forward pipeline.
          for(let i=0;i<80;i++){
            const mid=div(add(lo,hi),2);if(eq(mid,lo)||eq(mid,hi))break;
            if(yield ()=>below(mid))lo=mid;else hi=mid;
          }
          return A.from(pow10(hi));
        });
      });
    }
    const I=WIS.Meta.Infinity;
    if(!I.softcapWeakening(state,"恒星")&&!I.softcapWeakening(state,"宇宙结构"))return rawGainForSoftcappedActualGain(actual,resourceSoftcapExponent(amount));
    if(!gt(actual,ZERO))return ZERO;
    let lo=log10(actual),hi=log10(rawGainForSoftcappedActualGain(actual,resourceSoftcapExponent(amount)));
    // The weakened result is bounded by the old result and the unsoftcapped input.
    for(let i=0;i<80;i++){const mid=div(add(lo,hi),2);if(eq(mid,lo)||eq(mid,hi))break;
      if(lt(infinitySoftcapGain(pow10(mid),amount),actual))lo=mid;else hi=mid;}
    return pow10(hi);
  }

  // For large inputs the softened curve is close to a power. Use that only
  // to propose a bracket, never as an income or affordability result. Validate
  // both ends with the exact existing comparator; unsupported inputs retain
  // the full search. All scratch state belongs to this suspended inverse.
  function* narrowQuantityInverseBounds(lo,hi,amount,prepared,below){
    if(lo.layer!==0||hi.layer!==0||!gte(lo,1)||!lte(hi,'1e12'))return null;
    const I=WIS.Meta.Infinity,C=WIS.Meta.InfinityConfig;
    const early=I.softcapWeakening(state,C.earlyLastStage),late=I.softcapWeakening(state,'宇宙结构');
    const shared=Math.min(early,late),strongest=Math.max(early,late),w=shared<1?(strongest-shared)/(1-shared):0;
    const base=toNumber(prepared.get('baseExponent')),scoped=strongest>shared?toNumber(prepared.get('scopedExponent')):base;
    if(!(base>=1e-7&&base<=1&&scoped>=1e-7&&scoped<=1))return null;
    const effective=(base*(1-w)+scoped*w)*(1-shared)+shared;
    let estimate=toNumber(lo)/effective;
    // Near the early caps the -1 in (1+gain)^exponent - 1 still matters.
    // Estimate a bracket only. Neither these logs nor their interpolation
    // can decide a debit. Every accepted endpoint is verified by below().
    const localCurve=estimate*Math.min(base,scoped)<40&&estimate<=2048;
    if(localCurve){
      const target=toNumber(lo);
      const local=(x,e)=>{
        const a=e*(x+Math.log1p(10**(-x))/Math.LN10);
        return a+Math.log(-Math.expm1(-a*Math.LN10))/Math.LN10;
      };
      let left=target,right=toNumber(hi);
      for(let i=0;i<72;i++){
        const x=(left+right)/2;
        if(x===left||x===right)break;
        const partial=local(x,base)*(1-w)+local(x,scoped)*w;
        if(!Number.isFinite(partial))return null;
        if(partial*(1-shared)+x*shared<target)left=x;else right=x;
      }
      estimate=right;
    }
    // These radii only propose search bounds. Both ends must pass the unchanged
    // rounded forward comparator; failed tight bounds retain the wider fallback.
    const unit=Math.abs(estimate)*Number.EPSILON;
    const radii=[Math.max(1e-12,unit*8),Math.max(1e-10,Math.abs(estimate)*1e-12)];
    if(localCurve)radii.unshift(unit*1.5);
    for(const radius of radii){
      const lower=maxBN(lo,BN(estimate-radius)),upper=minBN(hi,BN(estimate+radius));
      if(!lt(lower,upper)||eq(lower,lo)&&eq(upper,hi))continue;
      if(!(yield ()=>below(lower))||(yield ()=>below(upper)))continue;
      return {lo:lower,hi:upper};
    }
    return null;
  }

  function resourceSoftcapEquivalentRawForComponents(normalRawGain, manaRawGain, currentAmount) {
    const normalRaw = maxBN(ZERO, normalRawGain);
    const manaRaw = maxBN(ZERO, manaRawGain);
    if (!WIS.Cultivation?.ImmortalLogic?.qiRefiningChallengeActive?.()) {
      return add(normalRaw, manaRaw);
    }
    if (!gt(manaRaw, ZERO)) return normalRaw;
    const settled = add(
      infinitySoftcapGain(normalRaw, currentAmount),
      infinitySoftcapGain(manaRaw, currentAmount, "mana")
    );
    return infinitySoftcapInverse(settled, currentAmount);
  }

  function getResourceSoftcapBreakdown(normalRawGain, manaRawGain, currentAmount) {
    const normalRaw = maxBN(ZERO, normalRawGain);
    const manaRaw = maxBN(ZERO, manaRawGain);
    if (!WIS.Cultivation?.ImmortalLogic?.qiRefiningChallengeActive?.()) {
      const combinedRaw = add(normalRaw, manaRaw);
      const normalExponent = resourceSoftcapExponent(currentAmount, "normal");
      const normalPostSoftcap = infinitySoftcapGain(combinedRaw, currentAmount);
      return {
        normalPreSoftcap: combinedRaw,
        manaPreSoftcap: ZERO,
        normalExponent,
        manaExponent: normalExponent,
        normalPostSoftcap,
        manaPostSoftcap: ZERO,
        finalTotal: applySoftcapExponent(
          normalPostSoftcap,
          planetSuppressionSoftcapExponent(currentAmount)
        )
      };
    }
    const normalExponent = resourceSoftcapExponent(currentAmount, "normal");
    const manaExponent = resourceSoftcapExponent(currentAmount, "mana");
    const normalPostSoftcap = infinitySoftcapGain(normalRaw, currentAmount);
    const manaPostSoftcap = infinitySoftcapGain(manaRaw, currentAmount, "mana");
    return {
      normalPreSoftcap: normalRaw,
      manaPreSoftcap: manaRaw,
      normalExponent,
      manaExponent,
      normalPostSoftcap,
      manaPostSoftcap,
      finalTotal: applySoftcapExponent(
        add(normalPostSoftcap, manaPostSoftcap),
        planetSuppressionSoftcapExponent(currentAmount)
      )
    };
  }

  function resourceSoftcapSettlementForComponents(normalRawGain,manaRawGain,currentAmount){
    return measure('softcap',()=>uncachedResourceSoftcapSettlementForComponents(normalRawGain,manaRawGain,currentAmount));
  }
  function uncachedResourceSoftcapSettlementForComponents(normalRawGain, manaRawGain, currentAmount) {
    if(isQuantity(normalRawGain)||isQuantity(manaRawGain))return quantitySoftcapComponents(normalRawGain,manaRawGain,currentAmount);
    return getResourceSoftcapBreakdown(normalRawGain, manaRawGain, currentAmount).finalTotal;
  }

  function applyResourceSoftcapSettlement(rawGain, currentAmount) {
    const normalSettledGain = applyResourceSoftcap(rawGain, currentAmount);
    return applySoftcapExponent(
      normalSettledGain,
      planetSuppressionSoftcapExponent(currentAmount)
    );
  }

  function applyResourceSoftcapRate(rawRate, currentAmount) {
    return applyResourceSoftcap(rawRate, currentAmount);
  }

  function applySpecialResourceSoftcapRate(rawRate, currentAmount) {
    return infinitySoftcapGain(rawRate, currentAmount, "normal", true);
  }

  function effectiveResourceSoftcapStageActive(stage, realmLevel) {
    if (state.activeChallenge === "heavenlyFiveDeclines") return true;
    const active = frozenSoftcapStages(realmLevel);
    return active ? active.includes(stage) : resourceSoftcapStageActive(stage,realmLevel);
  }
  function nextResourceSoftcapThreshold(currentAmount) {
    const amount = stockAmount(currentAmount);
    const realmLevel = resourceSoftcapRealmLevel();
    const nextStage = RESOURCE_SOFTCAP_STAGES.find((stage) =>
      (isQuantity(amount)?WIS.Core.Amount.compare(stage.threshold,amount)>0:gt(stage.threshold,amount))
      && effectiveResourceSoftcapStageActive(stage, realmLevel)
    );
    return nextStage?.threshold ?? null;
  }

  function hasStartedUnremovedResourceSoftcap(currentAmount) {
    if (state.activeChallenge === "planetSuppression") return true;
    const amount = stockAmount(currentAmount);
    const realmLevel = resourceSoftcapRealmLevel();
    return RESOURCE_SOFTCAP_STAGES.some((stage) =>
      (isQuantity(amount)?WIS.Core.Amount.compare(stage.threshold,amount)<=0:lte(stage.threshold,amount))
      && effectiveResourceSoftcapStageActive(stage, realmLevel)
    );
  }

  function resourceSoftcapIntegrationLogIndex(currentAmount) {
    const amount = stockAmount(currentAmount);
    if(isQuantity(amount)){if(WIS.Core.Amount.compare(amount,0)===0)return 0;}else if (!gt(amount, ZERO) || !isFiniteBN(amount)) return 0;
    const logarithm = toNumber(isQuantity(amount)?WIS.Core.AmountFormulas.log10(amount):log10(amount),NaN);
    if (!Number.isFinite(logarithm)) return null;
    const scaledLog = logarithm / RESOURCE_SOFTCAP_INTEGRATION_LOG_STEP;
    // Adjacent grid indexes must stay distinct. Stage thresholds still apply beyond this grid.
    if (Math.abs(scaledLog) >= Number.MAX_SAFE_INTEGER) return null;
    const nearestInteger = Math.round(scaledLog);
    const tolerance = Math.max(1, Math.abs(scaledLog)) * Number.EPSILON * 32;
    return Math.abs(scaledLog - nearestInteger) <= tolerance
      ? nearestInteger
      : Math.floor(scaledLog);
  }

  function resourceSoftcapLogBoundary(index) {
    return pow10(index * RESOURCE_SOFTCAP_INTEGRATION_LOG_STEP);
  }

  function latestStartedResourceSoftcapThreshold(currentAmount) {
    const amount = maxBN(ZERO, currentAmount);
    const realmLevel = resourceSoftcapRealmLevel();
    return RESOURCE_SOFTCAP_STAGES.reduce((latestThreshold, stage) => {
      if (gt(stage.threshold, amount)) return latestThreshold;
      if (!effectiveResourceSoftcapStageActive(stage, realmLevel)) return latestThreshold;
      return maxBN(latestThreshold, stage.threshold);
    }, ZERO);
  }

  function resourceSoftcapIntegrationEvaluationAmount(currentAmount) {
    const amount = maxBN(ZERO, currentAmount);
    if (!gt(amount, ZERO) || !hasStartedUnremovedResourceSoftcap(amount)) return amount;
    const logIndex = resourceSoftcapIntegrationLogIndex(amount);
    if (logIndex === null) return amount;
    const cellStart = resourceSoftcapLogBoundary(logIndex);
    return maxBN(
      minBN(amount, cellStart),
      latestStartedResourceSoftcapThreshold(amount)
    );
  }

  function applyResourceSoftcapEffectiveRate(rawRate, currentAmount) {
    return applyResourceSoftcapSettlement(
      rawRate,
      resourceSoftcapIntegrationEvaluationAmount(currentAmount)
    );
  }

  function nextResourceSoftcapIntegrationBoundary(currentAmount) {
    const A=WIS.Core.Amount,whole=isQuantity(currentAmount),amount=stockAmount(currentAmount);
    const positive=value=>whole?A.compare(value,0)>0:gt(value,0),minimum=(a,b)=>whole?(A.compare(a,b)<=0?a:b):minBN(a,b);
    const nextThreshold = nextResourceSoftcapThreshold(amount);
    if (state.activeChallenge === "planetSuppression" && !positive(amount)) {
      return nextThreshold ? minimum(nextThreshold,ONE) : ONE;
    }
    if (!positive(amount) || !hasStartedUnremovedResourceSoftcap(amount)) return nextThreshold;
    const currentLogIndex = resourceSoftcapIntegrationLogIndex(amount);
    if (currentLogIndex === null) return nextThreshold;
    let nextLogIndex = currentLogIndex + 1;
    let nextLogBoundary = resourceSoftcapLogBoundary(nextLogIndex);
    while (!(whole?A.compare(nextLogBoundary,amount)>0:gt(nextLogBoundary,amount)) && nextLogIndex < Number.MAX_SAFE_INTEGER) {
      nextLogIndex += 1;
      nextLogBoundary = resourceSoftcapLogBoundary(nextLogIndex);
    }
    if (whole ? A.compare(nextLogBoundary, amount) <= 0 : !gt(nextLogBoundary, amount)) return nextThreshold;
    return nextThreshold ? minimum(nextThreshold,nextLogBoundary) : nextLogBoundary;
  }

  function rawGainForSoftcappedActualGain(actualGain, exponent) {
    if(isQuantity(actualGain)){
      const A=WIS.Core.Amount,gain=A.from(actualGain),e=minBN(1,maxBN(0,exponent));
      if(A.compare(gain,0)===0)return A.from(0);if(!gt(e,0))return null;if(gte(e,1))return gain;
      return A.from(WIS.Core.AmountFormulas.powerOnePlusMinusOne(gain,div(1,e)));
    }
    const gain = maxBN(ZERO, actualGain);
    if (!gt(gain, ZERO)) return ZERO;
    const decimalExponent = minBN(ONE, maxBN(ZERO, exponent));
    if (!gt(decimalExponent, ZERO)) return null;
    if (gte(decimalExponent, ONE)) return gain;
    return sub(pow(add(ONE, gain), div(ONE, decimalExponent)), ONE);
  }

  function logarithmicAmountSpan(startAmount, endAmount) {
    if(isQuantity(startAmount)||isQuantity(endAmount)){
      const A=WIS.Core.Amount,F=WIS.Core.AmountFormulas,start=A.compare(startAmount,1)>0?A.from(startAmount):A.from(1),end=A.compare(endAmount,start)>0?A.from(endAmount):start;
      return Math.max(0,toNumber(sub(F.log10(end),F.log10(start)),0));
    }
    const start = maxBN(ONE, startAmount);
    const end = maxBN(start, endAmount);
    return Math.max(0, toNumber(sub(log10(end), log10(start)), 0));
  }

  function logarithmicAmountInterpolation(startAmount, endAmount, position = 0.5) {
    if(isQuantity(startAmount)||isQuantity(endAmount)){
      const A=WIS.Core.Amount,F=WIS.Core.AmountFormulas,start=A.from(startAmount),end=A.compare(endAmount,start)>0?A.from(endAmount):start,p=Math.max(0,Math.min(1,position));
      if(A.compare(end,start)===0||p===0)return start;if(p===1)return end;if(A.compare(start,0)===0)return A.scale(end,p);
      return A.from(F.productQuotient([start,F.powerRatio(end,start,p)],[]));
    }
    const start = maxBN(ZERO, startAmount);
    const end = maxBN(start, endAmount);
    if (!gt(end, start)) return start;
    if (!gt(start, ZERO)) return mul(end, Math.max(0, Math.min(1, position)));
    return mul(start, pow(div(end, start), Math.max(0, Math.min(1, position))));
  }

  function refinedProgressiveSettlement(rawGain, currentAmount, settle = applyResourceSoftcapSettlement) {
    if(isQuantity(rawGain)){
      const A=WIS.Core.Amount;let estimate=A.from(settle(rawGain,currentAmount));
      for(let i=0;i<2;i++)estimate=A.from(settle(rawGain,logarithmicAmountInterpolation(currentAmount,A.add(currentAmount,estimate),.5)));
      return estimate;
    }
    let estimate = settle(rawGain, currentAmount);
    for (let iteration = 0; iteration < 2; iteration += 1) {
      const projectedEnd = add(currentAmount, maxBN(ZERO, estimate));
      const evaluationAmount = logarithmicAmountInterpolation(currentAmount, projectedEnd, 0.5);
      estimate = settle(rawGain, evaluationAmount);
    }
    return maxBN(ZERO, estimate);
  }

  // The scalar and exact integrators cross the same boundaries. Keep
  // all comparisons in the caller's number system, including equality.
  function progressiveBoundaries(googolResource, {lt, gte, gt, minBN}) {
    const googol = WIS.Core.Config.googolPenalty.threshold;
    const nextStage = amount => {
      const normal = nextResourceSoftcapThreshold(amount);
      return googolResource && lt(amount, googol) ? (normal ? minBN(normal, googol) : googol) : normal;
    };
    const varying = amount => hasStartedUnremovedResourceSoftcap(amount) || (googolResource && gte(amount, googol));
    const integrationBoundary = (amount,through=null) => {
      const normal = nextResourceSoftcapIntegrationBoundary(amount), stage = nextStage(amount);
      let boundary = normal && stage ? minBN(normal, stage) : normal || stage;
      const penaltyBoundary=googolResource ? WIS.Core.Penalties.nextGoogolPenaltyBoundary(googolResource,amount,state,through) : null;
      if(penaltyBoundary)boundary=boundary?minBN(boundary,penaltyBoundary):penaltyBoundary;
      // Keep sampling the penalty even when all resource softcaps were removed.
      if (googolResource && gte(amount, googol)) {
        const index = resourceSoftcapIntegrationLogIndex(amount);
        if (index !== null) {
          const logarithmic = resourceSoftcapLogBoundary(index + 1);
          if (gt(logarithmic, amount)) boundary = boundary ? minBN(boundary, logarithmic) : logarithmic;
        }
      }
      return boundary;
    };
    const stageCount = RESOURCE_SOFTCAP_STAGES.length + (googolResource ? 1 : 0);
    const maximumSegments = RESOURCE_SOFTCAP_PROGRESSIVE_MAX_SEGMENTS + stageCount;
    return {nextStage, varying, integrationBoundary, stageCount, maximumSegments};
  }

  function applyResourceSoftcapProgressive(rawGain, currentAmount, { googolResource = null } = {}) {
    if(WIS.Core.Amount?.enabled())return applyQuantitySoftcapProgressive(rawGain,currentAmount,{googolResource});
    // Manual training opts in. Other progressive callers keep their original law.
    const penaltyAt = amount => googolResource
      ? WIS.Core.Penalties.googolPenaltyMultiplier(googolResource, amount, state) : ONE;
    const settle = (gain, amount) => mul(applyResourceSoftcapSettlement(gain, amount), penaltyAt(amount));
    const {nextStage, varying, integrationBoundary, stageCount, maximumSegments} =
      progressiveBoundaries(googolResource, {lt, gte, gt, minBN});
    let remainingRawGain = maxBN(ZERO, rawGain);
    const initialAmount = maxBN(ZERO, currentAmount);
    if (!gt(remainingRawGain, ZERO) || !isFiniteBN(initialAmount) || !isFiniteBN(remainingRawGain)) return ZERO;

    let settledAmount = initialAmount;
    let settledGain = ZERO;
    let continuousSegments = 0;
    let exactStageSegments = 0;
    for (let segment = 0; segment < maximumSegments && gt(remainingRawGain, ZERO); segment += 1) {
      const projectedGain = settle(remainingRawGain, settledAmount);
      const projectedEnd = add(settledAmount, maxBN(ZERO, projectedGain));
      const nextStageBoundary = nextStage(settledAmount);
      const canCrossStage = nextStageBoundary && gt(projectedEnd, nextStageBoundary);
      if (continuousSegments >= RESOURCE_SOFTCAP_PROGRESSIVE_MAX_SEGMENTS &&
          !(canCrossStage && exactStageSegments < stageCount)) {
        // The fixed-point logarithmic midpoint settles every last unit of raw gain.
        // It is deliberately not a final left-end exponent extrapolation.
        settledGain = add(settledGain, refinedProgressiveSettlement(remainingRawGain, settledAmount, settle));
        remainingRawGain = ZERO;
        break;
      }

      const remainingBudget = Math.max(1,
        RESOURCE_SOFTCAP_PROGRESSIVE_MAX_SEGMENTS - continuousSegments);
      const projectedLogSpan = logarithmicAmountSpan(settledAmount, projectedEnd);
      const highPrecision = projectedLogSpan <= remainingBudget * RESOURCE_SOFTCAP_INTEGRATION_LOG_STEP;
      let nextBoundary;
      let evaluationAmount = settledAmount;
      if (canCrossStage && (!highPrecision || remainingBudget <= 1)) {
        nextBoundary = nextStageBoundary;
        evaluationAmount = logarithmicAmountInterpolation(settledAmount, nextBoundary, 0.5);
      } else if (highPrecision || !gt(settledAmount, ZERO) || !varying(settledAmount)) {
        nextBoundary = integrationBoundary(settledAmount);
      } else {
        // Large spans divide their remaining logarithmic distance over the remaining
        // fixed budget. There is intentionally no maximum log-step clamp.
        const adaptiveLogStep = Math.max(
          RESOURCE_SOFTCAP_INTEGRATION_LOG_STEP,
          projectedLogSpan / remainingBudget
        );
        const adaptiveBoundary = mul(settledAmount, pow10(adaptiveLogStep));
        nextBoundary = nextStageBoundary ? minBN(nextStageBoundary, adaptiveBoundary) : adaptiveBoundary;
        evaluationAmount = logarithmicAmountInterpolation(settledAmount, nextBoundary, 0.5);
      }
      if (!nextBoundary || !gt(nextBoundary, settledAmount) || !gt(projectedEnd, nextBoundary)) {
        settledGain = add(settledGain, refinedProgressiveSettlement(remainingRawGain, settledAmount, settle));
        remainingRawGain = ZERO;
        break;
      }

      const exponent = resourceSoftcapSettlementExponent(evaluationAmount);
      if (!gt(exponent, ZERO)) {
        remainingRawGain = ZERO;
        break;
      }
      const neededActualGain = maxBN(ZERO, sub(nextBoundary, settledAmount));
      if (!gt(neededActualGain, ZERO)) {
        settledGain = add(settledGain, refinedProgressiveSettlement(remainingRawGain, settledAmount, settle));
        remainingRawGain = ZERO;
        break;
      }
      const neededRawGain = WIS.Meta.Infinity.softcapWeakening(state,"恒星") || WIS.Meta.Infinity.softcapWeakening(state,"宇宙结构")
        ? infinitySoftcapInverse(rawGainForSoftcappedActualGain(div(neededActualGain,penaltyAt(evaluationAmount)),planetSuppressionSoftcapExponent(evaluationAmount)),evaluationAmount)
        : rawGainForSoftcappedActualGain(div(neededActualGain, penaltyAt(evaluationAmount)), exponent);
      const tolerance = neededRawGain ? mul(maxBN(ONE, neededRawGain), Number.EPSILON * 16) : ZERO;
      if (!neededRawGain || !isFiniteBN(neededRawGain) || lt(add(remainingRawGain, tolerance), neededRawGain)) {
        settledGain = add(settledGain, refinedProgressiveSettlement(remainingRawGain, settledAmount, settle));
        remainingRawGain = ZERO;
        break;
      }

      settledAmount = nextBoundary;
      settledGain = add(settledGain, neededActualGain);
      remainingRawGain = maxBN(ZERO, sub(remainingRawGain, neededRawGain));
      if (lte(remainingRawGain, tolerance)) remainingRawGain = ZERO;
      continuousSegments += 1;
      if (nextStageBoundary && eq(nextBoundary, nextStageBoundary)) exactStageSegments += 1;
    }
    if (gt(remainingRawGain, ZERO)) {
      settledGain = add(settledGain, refinedProgressiveSettlement(remainingRawGain, settledAmount, settle));
    }
    return maxBN(ZERO, settledGain);
  }

  // When every ordinary softcap is gone, an adaptive step multiplies every
  // stock row by the same tower. Keep that product factored until a boundary
  // needs full rows. Only advance a prefix whose every rounding is certified.
  function commonTrainingWeakening(resource){
    const I=WIS.Meta.Infinity;
    if(resource!=='power'||!WIS.Core.Amount.enabled()||WIS.Core.BigNum.coordinateArithmetic.active()||
       state.activeChallenge||!I.has(state,'B6'))return null;
    const w=I.softcapWeakening(state,WIS.Meta.InfinityConfig.earlyLastStage);
    if(!(w>0&&w<1)||w!==I.softcapWeakening(state,'宇宙结构'))return null;
    const realm=resourceSoftcapRealmLevel();
    const active=frozenSoftcapStages(realm);
    return (active?active.length:RESOURCE_SOFTCAP_STAGES.some(s=>resourceSoftcapStageActive(s,realm)))?null:w;
  }
  function* towerTrainingPrefix(initial,raw,resource){
    const {Amount:A,AmountFormulas:F,BigNum:B,CertifiedRankMath:C,Penalties:P}=WIS.Core;
    const w=commonTrainingWeakening(resource);
    if(!w||initial===raw)return null;
    const base=A.wordView(initial),source=A.wordView(raw);
    if(base.length<2||base.length>64||source.length!==1)return null;
    const tower=/^ee\d{2}\.\d+$/.test(source[0]);
    if(!tower&&(!/^[1-9]\d{0,23}e\d{1,7}$/.test(source[0])||!base.some(x=>x.length>2048)))return null;
    if(!tower)return yield* decimalTrainingPrefix(initial,raw,resource,w);
    // At least two distinct positive high factors keep all stock expressions
    // on the full logarithm path. Small signed decimal tails remain included.
    const factors=new Set();
    let least=100;
    for(const term of base){
      if(/^-?\d{1,64}e-?\d{1,3}$/.test(term))continue;
      const m=/^(?:@ratio:1:\{"terms":\["(ee\d{2}\.\d{1,16})(?:\*\d{1,64})?"\],"denominator":"\d{1,64}"\}|(ee\d{2}\.\d{1,16})(?:\*\d{1,64})?)$/.exec(term);
      if(!m)return null;
      const factor=m[1]||m[2],mag=Number(factor.slice(2));
      if(mag<36||mag>62||String(BN(factor))!==factor||factors.has(factor))return null;
      factors.add(factor);least=Math.min(least,mag);
    }
    if(factors.size<2||Number(source[0].slice(2))>64||Number(source[0].slice(2))<36)return null;
    const c=C.context(80),quick=C.context(32),q=10n**48n;
    const roundLog=x=>x.lo<10n**17n*c.scale?null:
      quick.shortLog10Round({lo:x.lo/q,hi:(x.hi+q-1n)/q});
    // The same Decimal interpolation still runs when the ordinary exponent
    // is one. Both inputs see the same certified remaining logarithm.
    let stock=yield ()=>F.stockLogBounds(initial);
    const original=F.curveTowerLog(BN(source[0]));
    if(!original)return null;
    const opening=yield ()=>roundLog({lo:original.lo-c.scale,hi:original.hi});
    if(opening===null||opening!==Number(source[0].slice(2)))return null;
    const r=B.Decimal.fromComponents(1,1,opening),g=pow10(add(mul(r,1-w),mul(r,w)));
    if(g.layer!==2||g.mag<35||g.mag>65||!g.isFinite()||Number.isInteger(g.mag))return null;
    const logs=F.curveTowerLog,normalized=logs(g);
    const charges=[],coefficients=[];
    let finish=false;
    const limit=RESOURCE_SOFTCAP_PROGRESSIVE_MAX_SEGMENTS;
    for(let i=0;i<limit;i++){
      const head=yield ()=>roundLog(stock);
      if(head===null)break;
      const penalty=yield ()=>P.multiplierForTowerInterval(resource,stock,c.scale,state);
      if(!penalty||penalty.layer!==2||penalty.mag>=-16||penalty.mag< -70||Number.isInteger(penalty.mag))break;
      const gain=c.add(normalized,logs(penalty));
      // log(S+G) in [log G, log G + 1] for G>S. Use the old adaptive
      // branch only when the entire interval yields one binary64 coordinate.
      if(gain.lo<=stock.hi){
        // An increment smaller than 1e-20 of stock may still be payable.
        // With identical rounded endpoint logs, no ordinary cap or grid
        // and the whole step strictly below the next B6 price, the normal
        // loop goes directly to its last two interpolation passes.
        if(charges.length&&gain.hi+20n*c.scale<stock.lo){
          const upper={lo:stock.lo,hi:stock.hi+c.scale};
          finish=(yield ()=>roundLog(upper))===head&&
            !!(yield ()=>P.multiplierForTowerInterval(resource,upper,c.scale,state));
        }
        break;
      }
      const end=yield ()=>roundLog({lo:gain.lo,hi:gain.hi+c.scale});
      if(end===null||end>=80||end<=16)break;
      const span=toNumber(sub(B.Decimal.fromComponents(1,1,end),B.Decimal.fromComponents(1,1,head)),0);
      const step=span/(limit-i);
      if(!(step>1e18&&Number.isFinite(step)))break;
      const multiplier=pow10(step);
      if(!multiplier.isFinite()||multiplier.layer!==2||multiplier.mag>=least||multiplier.mag<=17||Number.isInteger(multiplier.mag))break;
      const factor=logs(multiplier);
      // Interpolation uses round(sqrt(F)) then round(S * round(sqrt(F))).
      const sqrt=yield ()=>roundLog(c.times(factor,1n,2n));
      if(sqrt===null||sqrt<=16||sqrt>=80||Number.isInteger(sqrt))break;
      const midway=c.add(stock,logs(B.Decimal.fromComponents(1,2,sqrt)));
      const mid=yield ()=>roundLog(midway);
      if(mid===null||mid>=80||mid<=16||Number.isInteger(mid))break;
      const price=yield ()=>P.multiplierForTowerInterval(resource,logs(B.Decimal.fromComponents(1,2,mid)),c.scale,state);
      if(!price||price.layer!==2||price.mag>=-16||price.mag< -70||Number.isInteger(price.mag))break;
      // S*(F-1) is in (S*F/10,S*F). With unit ordinary exponent
      // both endpoints of the weakening inverse are the very same log.
      const next=c.add(stock,factor),debit=c.sub(next,logs(price));
      if(next.hi>=gain.lo)break;
      const cost=yield ()=>roundLog({lo:debit.lo-c.scale,hi:debit.hi});
      if(cost===null)break;
      const hi=B.Decimal.fromComponents(1,1,cost);
      if(!eq(div(add(hi,hi),2),hi))break;
      const paid=pow10(hi);
      if(paid.layer!==2||paid.mag<17||paid.mag>65||Number.isInteger(paid.mag))break;
      const posted=logs(paid);
      // At most 60 costs below 1/1000 of the raw gain. Even the log of
      // their cumulative remainder stays inside the proved opening interval.
      if(posted.hi+3n*c.scale>=original.lo){
        finish=posted.lo>original.hi||charges.length>0&&String(paid)===source[0];
        break;
      }
      charges.push(String(paid));coefficients.push(multiplier);stock=next;
    }
    if(!charges.length)return null;
    const words=WIS.Core.AmountProducts.towerProduct(coefficients);
    if(!words)return null;
    const product=yield ()=>A.fromParts(0,words);
    const amount=yield ()=>A.multiply(initial,product);
    const gain=yield ()=>A.subtract(amount,initial);
    const remaining=yield ()=>A.subtract(raw,A.fromParts(0,charges));
    const batch={amount,gain,remaining,count:charges.length,finish};
    if(!finish)return batch;
    // Reproduce both final midpoint prices using the certified stock, still
    // unrounded. Interpolation rounds sqrt((S + G)/S) before multiplying by
    // S. When G/S < 1e-20 the first result rounds to exactly one. When G>S,
    // log10(1+G/S) is bracketed by log10(G/S) and that value plus one.
    let at=stock;
    for(let i=0;i<2;i++){
      const penalty=yield ()=>P.multiplierForTowerInterval(resource,at,c.scale,state);
      if(!penalty||penalty.layer!==2||penalty.mag>=-16||penalty.mag< -70||Number.isInteger(penalty.mag))return batch;
      const diff=c.sub(c.add(normalized,logs(penalty)),stock);
      let midpoint=stock;
      if(diff.lo>0n){
        const root=yield ()=>roundLog(c.times({lo:diff.lo,hi:diff.hi+c.scale},1n,2n));
        if(root===null||root<=16||root>=80||Number.isInteger(root))return batch;
        midpoint=c.add(stock,logs(B.Decimal.fromComponents(1,2,root)));
      }else if(diff.hi>=-20n*c.scale)return batch;
      const m=yield ()=>roundLog(midpoint);
      if(m===null||m<=16||m>=80||Number.isInteger(m))return batch;
      at=logs(B.Decimal.fromComponents(1,2,m));
    }
    // Keep the last gain as an exact product, including its tail.
    const final=yield ()=>P.multiplierForTowerInterval(resource,at,c.scale,state);
    if(final&&final.layer===2&&final.mag< -16&&final.mag>=-70&&!Number.isInteger(final.mag))
      batch.rest=yield ()=>A.multiply(g,final);
    return batch;
  }
  // Both modes use the same directed bounds for the adaptive grid, midpoint
  // and inverse. Exact callers keep a factored ledger. Training starts the next
  // step from its newly bounded stock. An uncertain step resumes the general loop.
  function* decimalTrainingPrefix(initial,raw,resource,w,bound=null){
    const {Amount:A,AmountProducts:P,BigNum:B,CertifiedRankMath:C,Penalties:penalties}=WIS.Core;
    const base=A.wordView(initial);
    if(P.isPrepared(base)||(bound?base.length!==1:base.length<2||base.length>24))return null;
    const c=C.context(32),scalar=/^([1-9]\d{0,23})e(-?\d{1,7})$/;
    const first=scalar.exec(base[0]);
    if(!first)return null;
    const order=Number(first[2])+first[1].length;
    if(order<10000)return null;
    for(let i=1;i<base.length;i++){
      const m=/^([1-9]\d*)e(-?\d{1,7})$/.exec(base[i]);
      if(!m||m[1].length>4096||Number(m[2])+m[1].length>order-8192)return null;
    }
    const ln10=c.logFraction(10n,1n);
    const termLog=m=>{
      const n=BigInt(m[1]);
      return c.add(c.fraction(BigInt(m[2])),c.div((bound?c.coefficientLog(n):null)??c.logFraction(n,1n),ln10));
    };
    const log=value=>{
      const a=A.wordView(value);
      const m=a.length===1&&!P.isPrepared(a)&&scalar.exec(a[0]);
      return m?termLog(m):null;
    };
    // The other 23 positive words together change log10(stock) by
    // less than one 32-place unit. All factors multiply the entire stock.
    const top=yield ()=>termLog(first);
    let stock=bound?top:{lo:top.lo,hi:top.hi+1n};
    const limit=RESOURCE_SOFTCAP_PROGRESSIVE_MAX_SEGMENTS;
    const ledger=bound?null:WIS.Core.SignedLedger.decimalStepLedger(base);
    let count=0,remaining=raw,balance=initial,credited=A.from(0);
    for(;count<limit-1;count++){
      // B6 must put both endpoints in the same ten-decade bucket.
      const multiplier=yield ()=>penalties.multiplierForTowerInterval(resource,stock,c.scale,state);
      if(!multiplier)break;
      // With no ordinary stages both weakening endpoints are the exact
      // raw remainder. Retain the existing intermediate Decimal rounding.
      // Identical endpoints still need the original weighted Decimal
      // rounding. Prove a tailed single decimal's logarithm once for both.
      const enclosed=bound&&remaining.tail.length?yield ()=>log(remaining):null;
      const coordinate=enclosed&&c.roundScalarComponent(enclosed);
      const softened=Number.isFinite(coordinate)&&coordinate>=10000
        ?pow10(add(mul(BN(coordinate),1-w),mul(BN(coordinate),w)))
        :yield ()=>quantityInterpolate(remaining,remaining,w);
      const rate=yield ()=>log(softened),decay=yield ()=>log(multiplier);
      if(!rate||!decay)break;
      const end=c.add(rate,decay);
      if(end.lo<=stock.hi+100n*c.scale||end.hi>10000000n*c.scale)break;
      // The projected end exceeds the gain by < 1e-100 in relative
      // terms. The sum needs the certified multiword path. A single
      // untailed opening amount keeps the original Decimal logarithm.
      const endLog=c.roundScalarComponent({lo:end.lo,hi:end.hi+1n});
      const scalarStock=bound&&!balance.tail.length;
      const startLog=scalarStock?toNumber(log10(A.project(balance))):c.roundScalarComponent(stock);
      if(!Number.isFinite(endLog)||!Number.isFinite(startLog))break;
      const span=toNumber(sub(BN(endLog),BN(startLog)),0);
      const step=span/(limit-count);
      if(!(step>2300&&step>RESOURCE_SOFTCAP_INTEGRATION_LOG_STEP))break;
      const factor=pow10(step),delta=yield ()=>log(factor);
      if(!delta||delta.lo<=2200n*c.scale)break;
      const next=c.add(stock,delta);
      if(next.hi>=end.lo)break;
      // The midpoint rounds sqrt(factor) first and the stock product
      // second. A factor is the exact decimal spelling used by Amount.
      const boundary=bound?yield ()=>A.multiply(balance,factor):null;
      let midpoint;
      if(scalarStock){
        // Untailed inputs can use the engine's atom arithmetic in either
        // intermediate rounding. Retain that exact evaluation order.
        midpoint=yield ()=>logarithmicAmountInterpolation(balance,boundary,.5);
      }else{
        const root=c.roundLayerOneExponent(c.times(delta,1n,2n));
        if(!Number.isFinite(root))break;
        const rounded=yield ()=>log(B.Decimal.fromComponents(1,1,root));
        if(!rounded)break;
        const mid=c.roundLayerOneExponent(c.add(stock,rounded));
        if(!Number.isFinite(mid))break;
        midpoint=A.from(B.Decimal.fromComponents(1,1,mid));
      }
      const price=yield ()=>log(penalties.googolPenaltyMultiplier(resource,midpoint,state));
      if(!price)break;
      // The normal exponent is one. Both inverse endpoints equal
      // log10(stock * (factor - 1) / price). Subtracting one changes
      // log10(factor) by less than one unit here. The 2200-decade
      // difference divided by a <=24 digit price cannot reduce to a
      // single 2048-digit decimal row, even after removing trailing zeros.
      const cost=c.sub(next,price);
      const roundedCost=c.roundScalarComponent({lo:cost.lo-1n,hi:cost.hi});
      if(!Number.isFinite(roundedCost))break;
      const hi=BN(roundedCost);
      if(hi.layer!==0||!eq(div(add(hi,hi),2),hi))break;
      const debit=yield ()=>A.from(pow10(hi));
      if(yield ()=>A.compare(remaining,debit)<=0)break;
      if(bound){
        const nextBalance=yield ()=>bound(boundary,balance);
        const start=yield ()=>log(nextBalance);
        if(!start)break;
        const increment=yield ()=>A.subtract(boundary,balance);
        credited=yield ()=>bound(A.add(credited,increment),credited);
        remaining=yield ()=>bound(A.subtract(remaining,debit));
        balance=nextBalance;
        stock=start;
      }else{
        if(!(yield ()=>ledger.step(A.wordView(factor)[0])))break;
        remaining=yield ()=>A.subtract(remaining,debit);
        stock=next;
      }
    }
    if(!count)return null;
    if(bound)return {count,amount:balance,gain:credited,remaining};
    const [a,b]=yield ()=>ledger.finish();
    // Continuing the normal loop requires exactly the same grouping, not
    // just an equal total. Decline the prefix if decoding regrouped a word.
    const amount=yield ()=>A.fromParts(0,a),gain=yield ()=>A.fromParts(0,b);
    if(JSON.stringify(A.words(amount))!==JSON.stringify(a)||JSON.stringify(A.words(gain))!==JSON.stringify(b))return null;
    return {count,amount,gain,remaining};
  }
  // A training boundary is payable only if its bounded virtual stock
  // advances (the same test as nextStock below). Beyond the literal B6
  // exponent format the virtual balance stays on its tower coefficient
  // grid. Test the complete upper endpoint, including signed remainders.
  // Never use display equality or an unproved bound to admit a payment.
  function subunitTowerTraining(stock,end,gain,maximumSegments){
    const {Amount:A,ResourcePrecision:precision}=WIS.Core;
    const projected=A.project(stock);
    if(projected.layer!==2||projected.mag<4096||Number.isInteger(projected.mag)||
       !WIS.Meta.Infinity.has(state,'B6')||A.compare(gain,1)>=0)return false;
    const next=precision.limit(end,stock);
    if(!next||A.compare(next,stock)!==0)return false;
    // Beyond the last stage, raw remainder only decreases and the B6
    // multiplier cannot increase. Even charging the entire opening gain
    // once per possible segment must leave the final award below one.
    const bound=A.scale(gain,maximumSegments+1);
    return A.compare(martialFinalRate(bound,true),1)<0;
  }
  let quantityCurveSequence=0n;
  function applyQuantitySoftcapProgressive(rawGain,currentAmount,{googolResource=null,training=false}={}) {
    // Only a training curve owns these virtual balances. Keep the initial J
    // eligibility, actual stock, prices and other progressive callers exact.
    const bounded=training&&WIS.Core.ResourcePrecision?.active();
    const limit=bounded?WIS.Core.ResourcePrecision.quantity:null;
    const A=WIS.Core.Amount,C=WIS.Core.CertifiedRankMath;
    rawGain=A.from(rawGain);currentAmount=A.from(currentAmount);
    return C.withWork(()=>{
      const domain=runtime.getState(),scope=WIS.Core.Effects.continuationMemo?.(domain)||deferredDynamicRateScope;
      let stateKey;
      if(scope){
        // These two scopes explicitly own an immutable start domain. Name its
        // identity only inside the current arithmetic work, never across works.
        const memo=C.memo('quantity-progressive-domains');let owner=memo.get(scope);
        if(!owner){owner={id:memo.size+1,roots:new WeakMap(),next:0};memo.set(scope,owner);}
        if(!owner.roots.has(domain))owner.roots.set(domain,++owner.next);
        stateKey=['immutable-scope',owner.id,owner.roots.get(domain)];
      }else stateKey=WIS.Core.State.toSerializable(domain);
      const identity=value=>WIS.Core.AmountProducts.numericIdentity('quantity-progressive-inputs',value,()=>WIS.Core.AmountProducts.inputKey(A.wordView(value))??JSON.stringify(A.wordView(value)));
      const key='quantity-progressive|'+JSON.stringify([identity(rawGain),identity(currentAmount),googolResource,!!bounded,runtime.getMathPolicy(),stateKey]);
      return C.task(key,function*(){
      const prefix='quantity-curve|'+String(++quantityCurveSequence)+'|',ZERO=A.from(0),ONE=A.from(1);
      const add=A.add,sub=A.subtract,mul=A.multiply,div=A.divide;
      const gt=(a,b)=>A.compare(a,b)>0,gte=(a,b)=>A.compare(a,b)>=0,lt=(a,b)=>A.compare(a,b)<0,lte=(a,b)=>A.compare(a,b)<=0,eq=(a,b)=>A.compare(a,b)===0;
      const maxBN=(a,b)=>A.from(gte(a,b)?a:b),minBN=(a,b)=>A.from(lte(a,b)?a:b);
      const value=(name,args,compute)=>C.task(prefix+name+'|'+JSON.stringify(args.map(A.words)),function*(){return yield compute;});
      const penaltyAt=amount=>googolResource?WIS.Core.Penalties.googolPenaltyMultiplier(googolResource,amount,state):ONE;
      const settle=(gain,amount)=>value('settle',[gain,amount],()=>mul(applyResourceSoftcapSettlement(gain,amount),penaltyAt(amount)));
      const refine=(gain,amount)=>C.task(prefix+'refine|'+JSON.stringify([A.words(gain),A.words(amount)]),function*(){
        let estimate=yield ()=>A.from(settle(gain,amount));
        for(let i=0;i<2;i++){
          const evaluationAmount=yield ()=>logarithmicAmountInterpolation(amount,A.add(amount,estimate),.5);
          estimate=yield ()=>A.from(settle(gain,evaluationAmount));
        }
        return estimate;
      });
      const {nextStage, varying, integrationBoundary, stageCount, maximumSegments} =
        progressiveBoundaries(googolResource, {lt, gte, gt, minBN});
      let remainingRawGain=yield ()=>maxBN(ZERO,rawGain);const initialAmount=yield ()=>maxBN(ZERO,currentAmount);
      if(yield ()=>!gt(remainingRawGain,ZERO))return ZERO;
      let settledAmount=initialAmount,settledGain=ZERO,continuousSegments=0,exactStageSegments=0;
      let batch;
      try{
        if(bounded){
          const w=commonTrainingWeakening(googolResource);
          if(w&&initialAmount!==remainingRawGain)
            batch=yield* decimalTrainingPrefix(initialAmount,remainingRawGain,googolResource,w,limit);
        }else batch=yield* towerTrainingPrefix(initialAmount,remainingRawGain,googolResource);
      }
      catch(error){
        if(!['amount-unresolved','amount-formula-unresolved','rank-cost-unresolved','ledger-capacity'].includes(error?.code))throw error;
      }
      if(batch){
        settledAmount=batch.amount;settledGain=batch.gain;remainingRawGain=batch.remaining;continuousSegments=batch.count;
        if(batch.finish){const rest=batch.rest??(yield ()=>refine(remainingRawGain,settledAmount));return yield ()=>add(settledGain,rest);}
      }
      for(let segment=continuousSegments;segment<maximumSegments;segment++){
        if(yield ()=>!gt(remainingRawGain,ZERO))break;
        const projectedGain=yield ()=>settle(remainingRawGain,settledAmount),projectedEnd=yield ()=>add(settledAmount,maxBN(ZERO,projectedGain)),nextStageBoundary=yield ()=>nextStage(settledAmount);
        const canCrossStage=nextStageBoundary&&(yield ()=>gt(projectedEnd,nextStageBoundary));
        if(bounded&&segment===0&&!nextStageBoundary&&
           (yield ()=>subunitTowerTraining(settledAmount,projectedEnd,projectedGain,maximumSegments))){
          // Keep the real twice-refined positive quote, never a synthetic zero.
          const rest=yield ()=>refine(remainingRawGain,settledAmount);
          if(yield ()=>lte(rest,projectedGain)&&lt(martialFinalRate(rest,true),ONE))return rest;
        }
        if(continuousSegments>=RESOURCE_SOFTCAP_PROGRESSIVE_MAX_SEGMENTS&&!(canCrossStage&&exactStageSegments<stageCount)){
          const rest=yield ()=>refine(remainingRawGain,settledAmount);settledGain=yield ()=>add(settledGain,rest);remainingRawGain=ZERO;break;
        }
        const remainingBudget=Math.max(1,RESOURCE_SOFTCAP_PROGRESSIVE_MAX_SEGMENTS-continuousSegments),projectedLogSpan=yield ()=>logarithmicAmountSpan(settledAmount,projectedEnd),highPrecision=projectedLogSpan<=remainingBudget*RESOURCE_SOFTCAP_INTEGRATION_LOG_STEP;
        let nextBoundary,evaluationAmount=settledAmount;
        if(canCrossStage&&(!highPrecision||remainingBudget<=1)){nextBoundary=nextStageBoundary;evaluationAmount=yield ()=>logarithmicAmountInterpolation(settledAmount,nextBoundary,.5);}
        else if(highPrecision||(yield ()=>!gt(settledAmount,ZERO)||!varying(settledAmount)))nextBoundary=yield ()=>integrationBoundary(settledAmount,bounded?projectedEnd:null);
        else{
          const adaptiveLogStep=Math.max(RESOURCE_SOFTCAP_INTEGRATION_LOG_STEP,projectedLogSpan/remainingBudget),adaptiveBoundary=yield ()=>mul(settledAmount,pow10(adaptiveLogStep));
          nextBoundary=yield ()=>nextStageBoundary?minBN(nextStageBoundary,adaptiveBoundary):adaptiveBoundary;evaluationAmount=yield ()=>logarithmicAmountInterpolation(settledAmount,nextBoundary,.5);
        }
        if(!nextBoundary||(yield ()=>!gt(nextBoundary,settledAmount)||!gt(projectedEnd,nextBoundary))){const rest=yield ()=>refine(remainingRawGain,settledAmount);settledGain=yield ()=>add(settledGain,rest);remainingRawGain=ZERO;break;}
        const exponent=yield ()=>resourceSoftcapSettlementExponent(evaluationAmount);
        if(yield ()=>!gt(exponent,ZERO)){remainingRawGain=ZERO;break;}
        const neededActualGain=yield ()=>maxBN(ZERO,sub(nextBoundary,settledAmount));
        if(yield ()=>!gt(neededActualGain,ZERO)){const rest=yield ()=>refine(remainingRawGain,settledAmount);settledGain=yield ()=>add(settledGain,rest);remainingRawGain=ZERO;break;}
        // Keep completed preparation in this curve's iterator. The inverse may
        // suspend many times; retrying it must not redo division/encoding.
        const weakened=WIS.Meta.Infinity.softcapWeakening(state,'恒星')||WIS.Meta.Infinity.softcapWeakening(state,'宇宙结构');
        const requiredBeforePenalty=yield ()=>div(neededActualGain,penaltyAt(evaluationAmount));
        const requiredBeforeNormal=yield ()=>rawGainForSoftcappedActualGain(requiredBeforePenalty,weakened?planetSuppressionSoftcapExponent(evaluationAmount):exponent);
        const neededRawGain=weakened?(yield ()=>infinitySoftcapInverse(requiredBeforeNormal,evaluationAmount)):requiredBeforeNormal;
        if(!neededRawGain||(yield ()=>lt(remainingRawGain,neededRawGain))){const rest=yield ()=>refine(remainingRawGain,settledAmount);settledGain=yield ()=>add(settledGain,rest);remainingRawGain=ZERO;break;}
        if(bounded){
          // Preserve exact affordability through the inverse. Round the three
          // running quantities once per paid step, independently of host yields.
          const nextStock=yield ()=>limit(nextBoundary,settledAmount);
          if(yield ()=>!gt(nextStock,settledAmount)){
            const rest=yield ()=>refine(remainingRawGain,settledAmount);
            settledGain=yield ()=>add(settledGain,rest);remainingRawGain=ZERO;break;
          }
          settledAmount=nextStock;
          settledGain=yield ()=>limit(add(settledGain,neededActualGain),settledGain);
          remainingRawGain=yield ()=>limit(maxBN(ZERO,sub(remainingRawGain,neededRawGain)));
          continuousSegments++;
        }else{
          settledAmount=nextBoundary;settledGain=yield ()=>add(settledGain,neededActualGain);remainingRawGain=yield ()=>maxBN(ZERO,sub(remainingRawGain,neededRawGain));continuousSegments++;
        }
        if(nextStageBoundary&&(yield ()=>eq(nextBoundary,nextStageBoundary)))exactStageSegments++;
      }
      if(yield ()=>gt(remainingRawGain,ZERO)){const rest=yield ()=>refine(remainingRawGain,settledAmount);settledGain=yield ()=>add(settledGain,rest);}
      // The last partial step is consumed immediately by martialFinalRate.
      // Round that combined result once, so a multiplier can still carry
      // into the 24th digit. Only balances carried to another step use limit.
      return yield ()=>maxBN(ZERO,settledGain);
    });});
  }

  // Integrate a raw rate with an explicit settlement callback. Callers whose
  // provider already applies penalties must pass the identity callback. Every
  // sample, including after normal caps are removed, uses this same contract.
  // A scope belongs to one immutable action/preview. Its replay only replaces
  // an already completed integration, never a provider, event or RNG call.
  let deferredDynamicRateScope = null,deferredDynamicRateSequence=0n;
  function createDeferredDynamicRateScope() {
    const scopeId=String(++deferredDynamicRateSequence),C=WIS.Core.CertifiedRankMath;
    function advanceRecord(record,deadline,options={}){
      const result=runtime.withMathPolicy(record.policy,()=>runtime.withEvaluationState(record.evaluationState,()=>record.work.advance({maximumEvaluations:48,maximumOperations:4096,...options,deadline})));
      if(result.status==='finite-time-singularity'||result.status==='precision-stalled'){const error=Error(result.status==='precision-stalled'?"当前数值精度下无法完成本次计算，资源未扣除":"动态积分具有有限时间发散证明；结算未提交");error.code=result.status;error.diagnostics=result.diagnostics;throw error;}return result;
    }
    const records=[];let cursor=0,pending=null,cancelled=false;
    const scope={
      attempt(callback){
        if(cancelled)throw Error("积分候选已取消");
        const previous=deferredDynamicRateScope;cursor=0;deferredDynamicRateScope=scope;
        try{return {done:true,value:callback()};}
        catch(error){if(error!==pending)throw error;return {done:false};}
        finally{deferredDynamicRateScope=previous;}
      },
      acquire(args){
        const A=WIS.Core.Amount,whole=A?.enabled(),initial=whole?A.from(args[1]):BN(args[1]),raw=args[4]?.constantGoogolRawRate??args[4]?.diminishingGoogolRawRate;
        const constantKey=raw==null?'':whole?JSON.stringify(A.serialize(A.from(raw))):(()=>{const n=BN(raw);return [n.sign,n.layer,n.mag].join(':');})();
        const inputKey=whole?JSON.stringify(A.serialize(initial)):[initial.sign,initial.layer,initial.mag].join(':');
        const signature=[inputKey,Number(args[2]),args[4]?.foreground===true,args[4]?.googolResource??'',args[4]?.diminishingGoogolRawRate!=null,args[4]?.steppedRate===true,constantKey].join(':');
        let record=records[cursor++];
        if(record&&record.signature!==signature)throw Error("积分候选输入改变，旧候选失效");
        if(!record){
          const evaluationState=runtime.getState();
          if(!runtime.isEvaluating())throw Error("可续算积分需要只读候选作用域");
          record={signature,evaluationState,policy:runtime.getMathPolicy(),work:createResourceSoftcapDynamicRateWork(...args)};
          records.push(record);
        }
        const result=record.work.snapshot();
        if(whole&&C.isWorkActive())return C.task('deferred-scalar|'+scopeId+'|'+(cursor-1)+'|'+signature,function*(){
          if(result.done)return result.quantities?.gains.amount??result.gains.amount;
          for(;;){const next=yield ()=>advanceRecord(record,performance.now()+1,{maximumOperations:32,maximumEvaluations:8});if(next.done)return next.quantities?.gains.amount??next.gains.amount;yield;}
        });
        if(result.done)return result.quantities?.gains.amount??result.gains.amount;
        pending=record;throw record;
      },
      advance(deadline=Infinity,options={}){
        if(cancelled)throw Error("积分候选已取消");
        if(!pending)return {done:true};
        const record=pending;
        const result=advanceRecord(record,deadline,options);
        if(result.done)pending=null;
        return result;
      },
      cancel(){cancelled=true;for(const record of records)record.work.cancel();records.length=0;pending=null;}
    };
    return Object.freeze(scope);
  }

  function createResourceSoftcapDynamicRateWork(
    rawRateAtAmount, currentAmount, elapsedSeconds,
    settleRateAtAmount = applyResourceSoftcapSettlement,
    { foreground = false, memoizeSamples = false, googolResource = null, constantGoogolRawRate = null, diminishingGoogolRawRate = null, steppedRate=false } = {}
  ) {
    const A=WIS.Core.Amount,whole=A?.enabled(),initialQuantity=whole?A.from(currentAmount):null;
    const seconds=Number(elapsedSeconds), initial=whole?A.project(initialQuantity):maxBN(ZERO,currentAmount);
    if(typeof rawRateAtAmount!=="function" || !Number.isFinite(seconds) || seconds<0 || !isFiniteBN(initial))
      throw Error("动态积分输入无效，结算未提交");
    // Opt-in only for an audited autonomous callback in an immutable work scope.
    // Number.toString round-trips each Decimal component exactly; no rounding.
    // The callback has no local-time input. The formal clock is fixed by caller.
    const samples = memoizeSamples ? new Map() : null;
    const evaluationState=memoizeSamples && runtime.isEvaluating()?runtime.getState():null;
    const delayed=googolResource && WIS.Meta.Infinity.has(state,'B6');
    const penaltyScope=whole&&evaluationState&&googolResource&&constantGoogolRawRate!==null?WIS.Core.Penalties.prepareImmutableScope(evaluationState):null;
    const create=whole?WIS.Core.Integration.createAmountWork:WIS.Core.Integration.createAdaptiveWork;
    let work=create({amount:whole?initialQuantity:initial},seconds,(values,{leftLimit=false}={})=>{
      const amount = values.amount;
      const key = samples ? whole?JSON.stringify([A.serialize(amount),leftLimit]):[amount.sign, amount.layer, amount.mag,leftLimit].join(":") : null;
      if (samples?.has(key)) return {amount:samples.get(key)};
      const calculate=()=>{const raw=whole&&constantGoogolRawRate!==null?constantQuantity:rawRateAtAmount(values.amount);return {raw,rate:settleRateAtAmount(raw,values.amount)};};
      const {raw,rate}=leftLimit && delayed?WIS.Core.Penalties.withGoogolPenaltyLeftLimit(googolResource,amount,calculate):calculate();
      if(whole){A.from(raw);A.from(rate);}else if(!isFiniteBN(raw)||!isFiniteBN(rate)||lt(rate,0))throw Error("动态积分速率无效");
      if (samples) {
        if (samples.size >= 256) samples.delete(samples.keys().next().value);
        samples.set(key, rate);
      }
      return {amount:rate};
    },{logTolerance:foreground?1e-4:1e-6,
      nextBoundary:delayed?values=>WIS.Core.Penalties.nextGoogolPenaltyBoundary(googolResource,values.amount,state):null,
      autonomous:!!evaluationState, detectPrecisionStall:!!evaluationState,
      cycleContextCurrent:()=>runtime.isEvaluating() && runtime.getState()===evaluationState});
    let cancelled=false, fallbackAttempted=false, priorDiagnostics=null, primaryWork=null, primaryFailure=null;
    let additionalOperations=0,additionalSlices=0,additionalBudget=0,inverseRefusal=null;
    const budgetCount=d=>d.budgetOperations??d.workOperations??0;
    const constantQuantity=whole&&constantGoogolRawRate!==null?A.from(constantGoogolRawRate):null;
    const diminishingQuantity=whole&&diminishingGoogolRawRate!==null?A.from(diminishingGoogolRawRate):null;
    const inverseQuantity=constantQuantity??diminishingQuantity;
    const certificateRaw=inverseQuantity?A.project(inverseQuantity):constantGoogolRawRate;
    const mayInvert=!!evaluationState&&!!googolResource&&certificateRaw!==null;
    // An operation checkpoint is deterministic across sync/async slice sizes.
    // It selects another certified solver; it never grants a result or changes
    // the action budget. Ordinary formal solves which finish before it are kept.
    const inverseCheckpoint=diminishingQuantity?1:1024;
    const snapshot=()=>{
      if(!mayInvert)return work.snapshot();
      const rawValue=work.snapshot(),value=whole&&rawValue.done&&!rawValue.quantities?{...rawValue,quantities:{gains:{amount:A.from(rawValue.gains.amount)},final:{amount:A.add(initialQuantity,rawValue.gains.amount)}}}:rawValue,d=value.diagnostics;
      if(!priorDiagnostics)return {...value,diagnostics:{...d,
        budgetOperations:budgetCount(d)+additionalBudget,workOperations:d.workOperations+additionalOperations,slices:d.slices+additionalSlices,
        ...(inverseRefusal?{inverseRefusal}:{} )}};
      return {...value,diagnostics:{...d,
        evaluations:priorDiagnostics.evaluations+(d.evaluations||0),
        actualEvaluations:priorDiagnostics.actualEvaluations+(d.actualEvaluations||0),
        logicalEvaluations:priorDiagnostics.logicalEvaluations+(d.logicalEvaluations||0),
        slices:priorDiagnostics.slices+(d.slices||0)+additionalSlices,
        budgetOperations:budgetCount(priorDiagnostics)+budgetCount(d)+additionalBudget,workOperations:priorDiagnostics.workOperations+(d.workOperations||0)+additionalOperations,
        fallbackFrom:priorDiagnostics.diagnosis?.code||'bounded-formal-work',primary:priorDiagnostics}};
    };
    function advanceSlice(options={}){
        if(cancelled)throw Error("积分候选已取消");
        const operationLimit=options.maximumOperations??256;
        if(whole&&operationLimit!==Infinity&&(!Number.isSafeInteger(operationLimit)||operationLimit<1))throw Object.assign(Error('proof slice budget'),{code:'rank-cost-unresolved'});
        if(!mayInvert){const result=work.advance(options);if(result.done)samples?.clear();return result;}
        const before=budgetCount(snapshot().diagnostics);
        
        const cap=mayInvert&&!fallbackAttempted&&!primaryWork
          ?Math.min(operationLimit,Math.max(1,inverseCheckpoint-work.snapshot().diagnostics.workOperations)):operationLimit;
        let result,boundaryFailure=null;
        try{result=work.advance({...options,maximumOperations:cap});}catch(error){
          if(fallbackAttempted||primaryWork||error.code!=='amount-boundary-unresolved'||error.reason!=='coordinate-origin')throw error;
          boundaryFailure=error;
          result={done:false,status:error.code,diagnostics:{...work.diagnostics(),diagnosis:{code:error.code,reason:error.reason,message:error.message}}};
        }
        // The domain supplies either a constant rate or an audited nonincreasing
        // rate. The latter must prove its entire reachable interval is constant.
        if(!fallbackAttempted&&mayInvert&&!result.done&&
           (boundaryFailure||result.status==='precision-stalled'||result.diagnostics.workOperations>=inverseCheckpoint)){
          fallbackAttempted=true;
          const details=WIS.Core.Penalties.googolPenaltyDetails(googolResource,initial,evaluationState);
          const stepFactors=new Map();
          const rateAtDecimal=steppedRate&&delayed&&diminishingQuantity?(stock,order)=>{
            // A gain-coordinate sample may straddle a B6 boundary by one
            // signed tail. Price the complete stock with the normal rule.
            if(order===null)return settleRateAtAmount(rawRateAtAmount(stock),stock);
            // Decimal grid stock is an exact coefficient times ten to an
            // integer power. B6's multiplier changes only between these bins.
            const threshold=Math.floor(log10(WIS.Core.Config.googolPenalty.threshold).toNumber());
            const steps=order<=BigInt(threshold)?0n:(order-BigInt(threshold))/10n;
            let factor=stepFactors.get(steps);
            if(!factor){factor=WIS.Core.Penalties.googolPenaltyMultiplier(googolResource,stock,evaluationState);stepFactors.set(steps,factor);}
            return WIS.Core.Penalties.applyQuantityGoogolMultiplier(A.from(rawRateAtAmount(stock)),factor,true);
          }:null;
          const fallback=WIS.Core.Integration.createGoogolScalarEndpointWork(whole?initialQuantity:initial,seconds,whole?inverseQuantity:certificateRaw,{
            rateAtUpperBound:diminishingQuantity?rawRateAtAmount:null,rateAtDecimal,
            q:details.baseQ,strength:details.strength,highScaleBase:WIS.Core.Config.googolPenalty.highScaleBase,
            threshold:WIS.Core.Config.googolPenalty.threshold,delayed,
            contextCurrent:()=>runtime.isEvaluating()&&runtime.getState()===evaluationState});
          if(fallback){
            priorDiagnostics=result.diagnostics;primaryWork=work;primaryFailure=boundaryFailure;if(primaryFailure)primaryWork.cancel?.();work=fallback;
            const remaining=operationLimit-(budgetCount(snapshot().diagnostics)-before);
            if(remaining>0)work.advance({...options,maximumOperations:remaining});
          }else if(boundaryFailure)throw boundaryFailure;
        }
        // An inconclusive certificate does not turn a still-progressing formal
        // solver into a failure. Resume it; retain its explicit precision error
        // only if it had already proved a repeating represented state.
        if(primaryWork&&work.snapshot().status==='precision-stalled'){
          const refused=work.snapshot().diagnostics;
          additionalOperations+=refused.workOperations;additionalSlices+=refused.slices;additionalBudget+=budgetCount(refused);inverseRefusal=refused.diagnosis;
          if(primaryFailure)throw primaryFailure;
          work=primaryWork;primaryWork=null;priorDiagnostics=null;
        }
        result=snapshot();if(result.done)samples?.clear();return result;
    }
    return Object.freeze({advance(options={}){return penaltyScope?penaltyScope.run(()=>advanceSlice(options)):advanceSlice(options);},
      snapshot,clearMemo(){samples?.clear();},cancel(){cancelled=true;work.cancel?.();primaryWork?.cancel?.();samples?.clear();}
    });
  }

  function applyResourceSoftcapDynamicRateOverTime(...args) {
    if(deferredDynamicRateScope)return deferredDynamicRateScope.acquire(args);
    const work=createResourceSoftcapDynamicRateWork(...args);
    try {for(;;){
      const result=work.advance({maximumEvaluations:256});
      if(result.done)return result.quantities?.gains.amount??result.gains.amount;
      if(result.status==='finite-time-singularity'||result.status==='precision-stalled'){
        const error=Error(result.status==='precision-stalled'?"当前数值精度下无法完成本次计算，资源未扣除":"动态积分具有有限时间发散证明；未处理时间和数值检查点保留");
        error.code=result.status;error.continuation=work;error.diagnostics=result.diagnostics;throw error;
      }
    }}finally{work.clearMemo();}
  }

  function applyResourceSoftcapOverTime(rawRate, currentAmount, elapsedSeconds) {
    const rate = maxBN(ZERO, rawRate);
    if (!gt(rate, ZERO) || !isFiniteBN(rate)) return ZERO;
    return applyResourceSoftcapDynamicRateOverTime(
      () => rate,
      currentAmount,
      elapsedSeconds
    );
  }

  function formatSoftcapExponent(exponent, formatValue = value => value.toString()) {
    const value = BN(exponent);
    if (eq(value, ONE)) return "1.000";
    if (eq(value, ZERO)) return "0.000";
    if (lt(value, "0.001")) return formatValue(value);
    const numeric = toNumber(value, NaN);
    for (const digits of [3, 6, 9, 12, 15]) {
      const text = numeric.toFixed(digits);
      if (Number(text) !== 1) return text;
    }
    return `1 − ${formatValue(sub(ONE, value))}`;
  }

  function activeSoftcapStages(currentAmount) {
    const amount = stockAmount(currentAmount);
    const realmLevel = resourceSoftcapRealmLevel();
    const names = RESOURCE_SOFTCAP_STAGES
      .filter((stage) => stockAbove(amount, stage.threshold)
        && effectiveResourceSoftcapStageActive(stage, realmLevel))
      .map((stage) => stage.name);
    return names.length > 0 ? names.join("、") : "未触发";
  }

  function removedSoftcapStages() {
    const realmLevel = resourceSoftcapRealmLevel();
    const names = RESOURCE_SOFTCAP_STAGES
      .filter((stage) => !effectiveResourceSoftcapStageActive(stage, realmLevel))
      .map((stage) => stage.name);
    return names.length > 0 ? names.join("、") : "无";
  }

  function gymPotentialMultiplier(source = state) {
    return mul(
      add("1.25", mul("0.5", resourceMagnitudeAt(source,"power"))),
      breathingMethodGymMultiplier(source)
    );
  }

  function gymMultiplier(source = state) {
    if(!source.gymPurchased)return ONE;
    const calculate=()=>mul(gymPotentialMultiplier(source),sonicMovementMultiplier(source));
    const E=WIS.Core.Effects,batch=E.rateBatch(state);
    // Martial abilities read body and qi in addition to the power stock.
    if(!batch||WIS.Cultivation.Martial.active(source))return calculate();
    return batch.derive('gym',[E.dynamicResourceQuantity(source,'power'),source.breathingMethodPurchased,
      source.sonicMovementPurchased,source.godspeedPurchased],calculate);
  }

  function sonicMovementMultiplierForExponent(exponent) {
    return pow("3.8", exponent);
  }

  function sonicMovementPotentialMultiplier(source = state) {
    return mul(pow(huntian(3,3.8,1,source),godspeedExponent(source)),source.godspeedPurchased ? WIS.Cultivation.Martial.abilityMultiplier(source,'otherShore') : ONE);
  }

  function sonicMovementMultiplier(source = state) {
    return source.sonicMovementPurchased ? sonicMovementPotentialMultiplier(source) : ONE;
  }

  function godspeedExponent(source = state) {
    return source.godspeedPurchased ? huntian(6,godspeedPotentialExponent(source),1,source) : ONE;
  }

  function godspeedPotentialExponent(source = state) {
    const d = resourceMagnitudeAt(source,"power","3.033e15");
    const dEff = WIS.Core.Formulas.smoothPowerSoftcap(d, 300, 1, 0.35, 6);
    return add(ONE, mul("0.05", dEff));
  }

  function breathingMethodGymMultiplier(source = state) {
    return source.breathingMethodPurchased ? mul(huntian(1,1.5,1,source), WIS.Cultivation.Martial?.abilityMultiplier(source,"kuHai") ?? ONE) : ONE;
  }

  function scaleIndexForPower(power) {
    return WIS.Core.Registries.powerSystems.get("scale").tierIndexForPower(power);
  }

  function scaleRequirementDetails(scaleIndex, source = state) {
    const scale = SCALE_THRESHOLDS[scaleIndex];
    if (!scale) return null;
    const baseRequirement = BN(scale.power);
    const Challenges = WIS.Meta.Challenges;
    const rewardRequirement = Challenges?.blackHoleRewardRequirement
      ? Challenges.blackHoleRewardRequirement(source, scaleIndex, baseRequirement)
      : baseRequirement;
    const lossDetails = source.activeChallenge === "blackHole"
      ? runtime.withEvaluationState(source, blackHoleGainLossDetails)
      : {
          joulesBefore: ZERO, joulesAfter: ZERO, powerBefore: ZERO, powerAfter: ZERO,
          joulesLossOrders: ZERO, powerLossOrders: ZERO, lossOrders: ZERO,
          requirementMultiplier: ONE
        };
    const blackHoleMultiplier = source.activeChallenge === "blackHole"
      ? lossDetails.requirementMultiplier
      : ONE;
    const actualRequirement = mul(rewardRequirement, blackHoleMultiplier);
    return {
      scaleIndex,
      baseRequirement,
      rewardRequirement,
      rewardMultiplier: div(rewardRequirement, baseRequirement),
      blackHoleMultiplier,
      actualRequirement,
      exactRequirement: eq(rewardRequirement, baseRequirement) && eq(blackHoleMultiplier, ONE)
        ? scale.powerLiteral : actualRequirement,
      lossDetails
    };
  }

  function scaleRequirement(scaleIndex, source = state) {
    return scaleRequirementDetails(scaleIndex, source)?.actualRequirement ?? ZERO;
  }

  function updateScaleProgress(notify = true, powerPeak) {
    const previousScaleIndex = state.highestScaleIndex;
    // Reset profiles replace this progress domain. An old unit's observation
    // must not revive the previous lifecycle's peak after that replacement.
    const peak = powerPeak?.owner === state.powerSystem.systems.scale.progress
      ? maxBN(state.power, powerPeak.value) : state.power;
    const currentPower = WIS.Core.Amount?.enabled() ? WIS.Core.Resources.readExact("core.power",state) : state.power;
    WIS.Core.State.maxStatistic(state,"highestPower",WIS.Core.Amount?.enabled() ? currentPower : peak);
    if(WIS.Core.Amount?.enabled()&&powerPeak?.owner===state.powerSystem.systems.scale.progress)WIS.Core.State.maxStatistic(state,"highestPower",powerPeak.exactValue||powerPeak.value);
    state.highestScaleIndex = Math.max(state.highestScaleIndex, scaleIndexForPower(currentPower));
    WIS.Cultivation.Martial?.recordEraAchievements(state);
    if (state.highestScaleIndex > previousScaleIndex) state.currentScaleElapsedSeconds = 0;
    state.brickUnlocked = state.highestScaleIndex >= 1;
    state.wallUnlocked = state.highestScaleIndex >= 2;
    updateLifetimeStatistics();
    if (notify && state.highestScaleIndex > previousScaleIndex) {
      const enteredScales = SCALE_THRESHOLDS
        .slice(previousScaleIndex + 1, state.highestScaleIndex + 1)
        .map((scale) => scale.name);
      showScaleNotice(enteredScales);
    }
    checkActiveChallengeCompletion();
  }

  function rollFitnessMembershipCardAttempts(attempts, silent = false, { availabilityConfirmed = false } = {}) {
    const gained = rollDynamicAttempts(
      attempts,
      () => availabilityConfirmed || (hasAchievement("scale5") && gt(fitnessJBonus(), ZERO)),
      fitnessMembershipCardChance,
      () => { WIS.Meta.Treasures.add(state, "fitnessMembershipCard"); },
      {
        probabilityAtOffset: (offset) => fitnessMembershipCardChance(add(fitnessMembershipCardCount(), offset)),
        decayRatio: TREASURE_RULES.fitnessMembershipCard.q,
        treasureKey: "fitnessMembershipCard",
        awardMany: (count) => WIS.Meta.Treasures.add(state, "fitnessMembershipCard", count)
      }
    );

    if (!silent && gt(gained, ZERO)) {
      saveState();
      showNotice(`获得宝物烙印：健身房会员卡 +${gained}`);
    }
    return gained;
  }

  function superLollipopCount() {
    return sourceImprintCount("superLollipop");
  }

  function superLollipopChance(count = superLollipopCount()) {
    const config = SCALE_TREASURE_CONFIG.superLollipop;
    return decayingChance(config.baseChance, config.chanceDecay, count, treasureChanceMultiplier());
  }

  function superLollipopTrainingMultiplier() {
    if(WIS.Core.Amount?.enabled())return WIS.Meta.Treasures.affineValue(state,'superLollipop',SCALE_TREASURE_CONFIG.superLollipop.perItemMultiplier,1);
    return add(ONE, mul(
      superLollipopCount(),
      SCALE_TREASURE_CONFIG.superLollipop.perItemMultiplier
    ));
  }

  function rollSuperLollipopAttempts(attempts, silent = false, { availabilityConfirmed = false } = {}) {
    const gained = rollDynamicAttempts(
      attempts,
      () => hasAchievement("scale8") && (availabilityConfirmed || gt(fitnessJBonus(), ZERO)),
      superLollipopChance,
      () => { WIS.Meta.Treasures.add(state, "superLollipop"); },
      {
        probabilityAtOffset: (offset) => superLollipopChance(add(superLollipopCount(), offset)),
        decayRatio: SCALE_TREASURE_CONFIG.superLollipop.chanceDecay,
        treasureKey: "superLollipop",
        awardMany: (count) => WIS.Meta.Treasures.add(state, "superLollipop", count)
      }
    );
    if (!silent && gt(gained, ZERO)) showNotice(`获得永久宝物：超级棒棒糖 +${gained}`);
    return gained;
  }

  function skyCrystalCount() {
    return sourceImprintCount("skyCrystal");
  }

  function treasureQuantityDecay(count, scale, exponent) {
    return pow(add(ONE, div(maxBN(ZERO, count), scale)), -exponent);
  }

  function skyCrystalChance(count = skyCrystalCount()) {
    const rockFactor = add(ONE, log10(add(ONE, div(Math.max(0, effectiveRockLevel()), 1000))));
    const inventoryPenalty = sqrt(add(ONE, div(maxBN(ZERO, count), TREASURE_RULES.skyCrystal.scale)));
    return multipliedChance([TREASURE_RULES.skyCrystal.baseChance, rockFactor, div(ONE, inventoryPenalty), treasureChanceMultiplier()]);
  }

  function skyCrystalRockMultiplier() {
    if(WIS.Core.Amount?.enabled())return WIS.Meta.Treasures.affineValue(state,'skyCrystal',.05,1);
    return add(ONE, mul(skyCrystalCount(), 0.05));
  }

  function rollSkyCrystalAttempts(attempts, silent = false, { availabilityConfirmed = false } = {}) {
    const gained = rollDynamicAttempts(
      attempts,
      () => availabilityConfirmed || (hasAchievement("scale9") && gt(rockPowerPerSecond(), ZERO)),
      skyCrystalChance,
      () => { WIS.Meta.Treasures.add(state, "skyCrystal"); },
      {
        probabilityAtOffset: (offset) => skyCrystalChance(add(skyCrystalCount(), offset)),
        treasureKey: "skyCrystal",
        awardMany: (count) => WIS.Meta.Treasures.add(state, "skyCrystal", count)
      }
    );
    if (!silent && gt(gained, ZERO)) {
      saveState();
      showNotice(`获得永久宝物：天晶 +${gained}`);
    }
    return gained;
  }

  function cosmicFiberCount() {
    return sourceImprintCount("cosmicFiber");
  }

  function cosmicFiberAvailable(source = state) {
    return source.highestScaleIndex >= 13 && source.unlockedAchievements?.scale13 === true;
  }

  function cosmicFiberDecayedChance(count = cosmicFiberCount()) {
    const config = SCALE_TREASURE_CONFIG.cosmicFiber;
    return mul(config.baseChance, treasureQuantityDecay(count, config.chanceDecayScale, config.chanceDecayExponent));
  }

  function cosmicFiberChance(count = cosmicFiberCount()) {
    return multipliedChance([cosmicFiberDecayedChance(count), treasureChanceMultiplier()]);
  }

  function rollCosmicFiberAttempts(attempts, silent = false) {
    const gained = rollDynamicAttempts(
      attempts,
      () => cosmicFiberAvailable(),
      cosmicFiberChance,
      () => { WIS.Meta.Treasures.add(state, "cosmicFiber"); },
      {
        probabilityAtOffset: (offset) => cosmicFiberChance(add(cosmicFiberCount(), offset)),
        treasureKey: "cosmicFiber",
        awardMany: (count) => WIS.Meta.Treasures.add(state, "cosmicFiber", count)
      }
    );
    if (!silent && gt(gained, ZERO)) {
      saveState();
      showNotice(`获得永久宝物：宇宙纤维 +${gained}`);
    }
    return gained;
  }

  function cosmicWillCount() {
    return sourceImprintCount("cosmicWill");
  }

  function cosmicWillAvailable(source = state) {
    return source.highestScaleIndex >= 14 && source.unlockedAchievements?.scale14 === true;
  }

  function cosmicWillDecayedChance(count = cosmicWillCount()) {
    const config = SCALE_TREASURE_CONFIG.cosmicWill;
    return mul(config.baseChance, treasureQuantityDecay(count, config.chanceDecayScale, config.chanceDecayExponent));
  }

  function cosmicWillChance(count = cosmicWillCount()) {
    return multipliedChance([cosmicWillDecayedChance(count), treasureChanceMultiplier()]);
  }

  function rollCosmicWillAttempts(attempts, silent = false) {
    const gained = rollDynamicAttempts(
      attempts,
      () => cosmicWillAvailable(),
      cosmicWillChance,
      () => { WIS.Meta.Treasures.add(state, "cosmicWill"); },
      {
        probabilityAtOffset: (offset) => cosmicWillChance(add(cosmicWillCount(), offset)),
        treasureKey: "cosmicWill",
        awardMany: (count) => WIS.Meta.Treasures.add(state, "cosmicWill", count)
      }
    );
    if (!silent && gt(gained, ZERO)) {
      saveState();
      showNotice(`获得永久宝物：宇宙意志 +${gained}`);
    }
    return gained;
  }

  function galaxyEffectiveExponent(source = state) {
    return WIS.Core.Effects.galaxyDynamicResourceExponent(source);
  }

  function exercisePotentialMultiplier(source = state) {
    return add("1.1", mul("0.1", resourceMagnitudeAt(source,"joules")));
  }

  function exerciseMultiplier(source = state) {
    if(!source.exercisePurchased)return ONE;
    const calculate=()=>mul(exercisePotentialMultiplier(source),extremeExerciseEffectMultiplier(source));
    const E=WIS.Core.Effects,batch=E.rateBatch(state);
    if(!batch||WIS.Cultivation.Martial.active(source))return calculate();
    return batch.derive('exercise',[E.dynamicResourceQuantity(source,'joules'),source.extremeExercisePurchased],calculate);
  }

  function transcendentPotentialMultiplier(source = state) {
    return add(ONE, mul("0.15", resourceMagnitudeAt(source,"power")));
  }

  function transcendentMultiplier(source = state) {
    return source.transcendentPurchased ? transcendentPotentialMultiplier(source) : ONE;
  }

  function extremeExerciseEffectMultiplier(source = state) {
    return source.extremeExercisePurchased ? mul(huntian(1,1.5,1,source), WIS.Cultivation.Martial?.abilityMultiplier(source,"mingQuan") ?? ONE) : ONE;
  }

  function ghostBackJMultiplier(source = state, activated = source.ghostBackActive) {
    const martial = WIS.Cultivation.Martial;
    return source.ghostBackPurchased && activated && !(martial?.active(source) && martial.get(source).abilities.shenQiao) ? BN("0.75") : ONE;
  }

  function ghostBackPowerMultiplier(source = state, activated = source.ghostBackActive) {
    return source.ghostBackPurchased && activated ? mul("1.75", WIS.Cultivation.Martial?.abilityMultiplier(source,"shenQiao") ?? ONE) : ONE;
  }

  function naturalStrengthPotentialMultiplier(source = state) {
    return add(ONE, mul("0.15", resourceMagnitudeAt(source,"joules")));
  }

  function powerMultiplierGroups() {
    return WIS.Core.Effects.groups("power", "regionMultiplier", state);
  }

  function powerMultiplier(){return snapshotMemo("powerMultiplier",powerMultiplierUncached);}
  function powerMultiplierUncached() {
    const E=WIS.Core.Effects;
    return E.rateBatch(state)?E.regionMultiplier('power',state):multiplyEffectGroups(powerMultiplierGroups());
  }

  function challengeCompletionCount(key) {
    return WIS.Meta.Challenges.completionCount(state, key);
  }

  function declineChallengeReward(multiplier) {
    const adjust = WIS.Cultivation?.ImmortalLogic?.applyCelestialFiveDeclineToMultiplier;
    return typeof adjust === "function" ? adjust(multiplier) : multiplier;
  }

  function challengeRewardExponent(key) {
    const challenge = CHALLENGE_DEFINITIONS[key];
    const completions = challengeCompletionCount(key);
    const reward = completions > 0 && challenge.rewardExponents ? challenge.rewardExponents[completions - 1] : 1;
    return declineChallengeReward(reward);
  }

  function challengeRewardMultiplier(key) {
    const challenge = CHALLENGE_DEFINITIONS[key];
    const completions = challengeCompletionCount(key);
    const reward = completions > 0 && challenge.rewardMultipliers ? challenge.rewardMultipliers[completions - 1] : 1;
    return declineChallengeReward(reward);
  }

  function longevityChallengeRewardMultiplier() {
    return challengeRewardMultiplier("longevity");
  }

  function fiveMisfortunesRewardExponent() {
    return state.cultivation.active ? 1 : challengeRewardExponent("fiveMisfortunes");
  }

  function activeChallengeLimitExponent(key) {
    return WIS.Meta.Challenges.activeLimit(state, key);
  }

  function jGainExponent(){return snapshotMemo("jGainExponent",jGainExponentUncached);}
  function jGainExponentUncached() {
    return WIS.Core.Effects.product("joules", "regionExponent", state);
  }

  function selfSuppressionJExponentFromBase(baseSoftcapExponent) {
    const softcapExponent = Math.max(0, Math.min(1, Number(baseSoftcapExponent) || 0));
    if (softcapExponent >= 1) return 1;
    return 1 + STAR_ENHANCEMENT_CONFIG.selfSuppression.softcapLossConversion
      * (1 - softcapExponent);
  }

  function selfSuppressionJExponent(
    currentJoules = WIS.Core.Effects.dynamicResourceValue(state, "joules")
  ) {
    if (!state.selfSuppressionPurchased) return 1;
    return selfSuppressionJExponentFromBase(resourceSoftcapBaseExponent(currentJoules));
  }

  function powerGainExponent(){return snapshotMemo("powerGainExponent",powerGainExponentUncached);}
  function powerGainExponentUncached() {
    return WIS.Core.Effects.product("power", "regionExponent", state);
  }

  function currentPowerMilestone() {
    if (WIS.Meta.BigNumbers.rankCompare(state.meta.bigNumbers?.tree?.rank ?? 0, 3) >= 0) return "tree3";
    if (state.symbolicPowerMilestones?.graham64) return "graham64";
    if (snapshotMemo("reachedGoogol",()=>WIS.Core.Amount?.enabled()
      ? WIS.Core.Amount.compare(WIS.Core.State.readStatistic(state,"lifetimeHighestPower"),"1e100") >= 0
      : gte(state.lifetimeHighestPower, "1e100"))) return "googol";
    return "number";
  }

  function reachedPowerMilestone(target) {
    const order = { number: 0, googol: 1, graham64: 2, tree3: 3 };
    return order[currentPowerMilestone()] >= order[target];
  }

  function superpowerExponent(source = state) {
    if (!source.superpowerPurchased) return 1;
    return huntian(5,1.05,1,source) + (source.superpowerEvolutionPurchased ? huntian(6,.01,0,source) : 0);
  }

  function fitnessSourceExponent() {
    return WIS.Core.Effects.product("fitness", "sourceExponent", state);
  }

  function trainingSourceExponent() {
    return WIS.Core.Effects.product("training", "sourceExponent", state);
  }

  function applyGainExponent(value, exponent) {
    return gt(value, ZERO) ? pow(value, exponent) : ZERO;
  }

  function additiveLevelMultiplier(level, perLevelMultiplier) {
    return level > 0 ? level * perLevelMultiplier : 1;
  }

  function jMultiplierGroups() {
    return WIS.Core.Effects.groups("joules", "regionMultiplier", state);
  }

  function jMultiplier(){return snapshotMemo("jMultiplier",jMultiplierUncached);}
  function jMultiplierUncached() {
    const E=WIS.Core.Effects;
    return E.rateBatch(state)?E.regionMultiplier('joules',state):multiplyEffectGroups(jMultiplierGroups());
  }

  function automaticJPerSecond() {
    const evaluationAmount = resourceSoftcapIntegrationEvaluationAmount(state.joules);
    return automaticJSettledPerSecondAt(evaluationAmount);
  }

  function automaticJRawPerSecond() {
    return createAutomaticJRateProfile().rawRate();
  }

  function quantitySoftcapExponent(value,exponent){
    const A=WIS.Core.Amount,F=WIS.Core.AmountFormulas,gain=A.from(value),e=minBN(ONE,maxBN(ZERO,exponent));
    if(A.compare(gain,0)===0||!gt(e,0))return A.from(0);if(gte(e,1))return gain;
    // gain >= 1 implies log10(1+gain) >= log10(2) > 0.3. With
    // e >= 1e-7 the existing tiny-log branch (<1e-8) cannot apply.
    // Use the SAME certified regular formula without proving that branch twice.
    if(gte(e,'1e-7')&&A.compare(gain,1)>=0)return A.from(F.powerOnePlusMinusOne(gain,e));
    const log=mul(F.logOnePlusRatio(gain,1),e);
    if(!gt(log,0))throw Object.assign(Error('Positive quantity softcap has no certified positive rate'),{code:'amount-formula-unresolved'});
    // Preserve the existing tiny-log linear branch; the regular branch uses
    // a certified expm1 evaluation of the complete gain.
    return A.from(lt(log,'1e-8')?mul(log,Math.LN10):F.powerOnePlusMinusOne(gain,e));
  }
  function quantityInterpolate(softened,raw,w){const A=WIS.Core.Amount,F=WIS.Core.AmountFormulas;if(w<=0)return A.from(softened);if(w>=1)return A.from(raw);if(A.compare(raw,0)<=0||A.compare(softened,0)<=0)return A.from(0);return A.from(pow10(add(mul(F.log10(softened),1-w),mul(F.log10(raw),w))));}
  function quantityInfinitySoftcapGain(gain,amount,kind='normal',special=false,prepared=null,channel=''){
    const once=(key,compute)=>{if(!prepared)return compute();if(!prepared.has(key))prepared.set(key,compute());return prepared.get(key);};
    const A=WIS.Core.Amount,I=WIS.Meta.Infinity,C=WIS.Meta.InfinityConfig,early=I.softcapWeakening(state,C.earlyLastStage),late=I.softcapWeakening(state,'宇宙结构');
    const base=quantitySoftcapExponent(gain,once('baseExponent',()=>originalNormalResourceSoftcapExponent(amount,true,kind,!special,null,channel)));
    if((!early&&!late)||A.compare(gain,0)<=0)return base;
    const cutoff=CONFIG.scales.findIndex(x=>x.name===C.earlyLastStage),isEarly=name=>CONFIG.scales.findIndex(x=>x.name===name)<=cutoff;
    const shared=Math.min(early,late),strongest=Math.max(early,late),scoped=strongest>shared?quantitySoftcapExponent(gain,once('scopedExponent',()=>originalNormalResourceSoftcapExponent(amount,true,kind,!special,name=>isEarly(name)?early>late:late>early,channel))):base;
    const partial=quantityInterpolate(base,scoped,shared<1?(strongest-shared)/(1-shared):0);return quantityInterpolate(partial,gain,shared);
  }
  function createQuantityInverseComparator(amount,prepared){
    const A=WIS.Core.Amount,F=WIS.Core.AmountFormulas,I=WIS.Meta.Infinity,C=WIS.Meta.InfinityConfig;
    const early=I.softcapWeakening(state,C.earlyLastStage),late=I.softcapWeakening(state,'宇宙结构'),shared=Math.min(early,late),strongest=Math.max(early,late);
    const once=(key,compute)=>{if(!prepared.has(key))prepared.set(key,compute());return prepared.get(key);};
    const candidates=exponent=>{
      const e=minBN(ONE,maxBN(ZERO,exponent)),low=F.createPowerOnePlusMinusOneCandidates(e),high=F.createPowerOnePlusMinusOneLogCandidates(e);
      return gain=>high(gain)||low(gain);
    };
    const base=candidates(once('baseExponent',()=>originalNormalResourceSoftcapExponent(amount,true,'normal',true)));
    const cutoff=CONFIG.scales.findIndex(x=>x.name===C.earlyLastStage),isEarly=name=>CONFIG.scales.findIndex(x=>x.name===name)<=cutoff;
    const scoped=strongest>shared?candidates(once('scopedExponent',()=>originalNormalResourceSoftcapExponent(amount,true,'normal',true,name=>isEarly(name)?early>late:late>early))):null;
    const prefix='quantity-inverse-compare|'+String(++quantityCurveSequence)+'|';
    return (gain,target)=>WIS.Core.CertifiedRankMath.task(prefix+JSON.stringify([A.words(gain),A.words(target)]),function*(){
      const bases=yield ()=>base(gain);if(!bases)return null;
      const others=scoped?(yield ()=>scoped(gain)):null;if(scoped&&!others)return null;
      let direction=null;
      // Enumerate rounded inputs through the ORIGINAL interpolation. Do not
      // assume host Math.log10/pow are monotone or replace intermediate rounding.
      for(const b of bases)for(const s of others||[b]){
        const partial=yield ()=>quantityInterpolate(A.from(b),A.from(s),shared<1?(strongest-shared)/(1-shared):0);
        const result=yield ()=>quantityInterpolate(partial,gain,shared);
        const below=yield ()=>A.compare(result,target)<0;
        if(direction!==null&&direction!==below)return null;direction=below;
      }
      return direction;
    });
  }
  function quantitySoftcapComponents(normal,mana,amount,channel=''){
    const A=WIS.Core.Amount;normal=A.from(normal);mana=A.from(mana);
    const split=WIS.Cultivation.ImmortalLogic.qiRefiningChallengeActive?.()===true;
    const apply=(value,kind)=>quantityInfinitySoftcapGain(value,amount,kind,false,null,channel);
    const settled=split?A.add(apply(normal,'normal'),apply(mana,'mana')):apply(A.add(normal,mana),'normal');
    return quantitySoftcapExponent(settled,planetSuppressionSoftcapExponent(amount));
  }
  function quantityPreSoftcap(values,kind){
    return WIS.Core.Effects.runFrozenSteps(null,null,()=>quantityPreSoftcapSteps(values,kind));
  }
  function* quantityRegionSteps(values,kind,part='total'){
    const F=WIS.Core.Formulas;
    const stages=yield ()=>({multipliers:[kind==='joules'?jMultiplier():powerMultiplier()],exponents:[kind==='joules'?jGainExponent():powerGainExponent()]});
    const rates=WIS.Core.Effects.rateBatch(state);
    if(rates?.region)return yield* rates.region(kind+'|'+part,values,stages);
    return yield* F.regionQuantitySteps(values,stages);
  }
  function* quantityAfterRegionSteps(value){
    const F=WIS.Core.Formulas;
    const decline=yield ()=>celestialDeclineExponent();
    // The region already produced a validated nonnegative Amount with its full tail.
    value=yield* F.quantityStageSteps(value,{exponents:[decline]});
    const dao=yield ()=>WIS.Cultivation.ImmortalLogic.daoTimeLawExponent();
    return yield* F.quantityStageSteps(value,{exponents:[dao]});
  }
  function* quantityPreSoftcapSteps(values,kind,part){
    const region=yield* quantityRegionSteps(values,kind,part);
    return yield* quantityAfterRegionSteps(region);
  }
  function quantityPowerSource(value,id){const A=WIS.Core.Amount,gain=A.from(value),exponent=activePowerSourceChallengeExponent(id);return exponent>=1?gain:A.from(WIS.Core.AmountFormulas.powerOnePlusMinusOne(gain,exponent));}

  // The detail view invokes the same complete-input stages as settlement.
  function previewSourceQuantity(resource,value,id){
    const A=WIS.Core.Amount;if(!A?.enabled()||!['joules','power'].includes(resource))throw Object.assign(Error('完整来源预览资源无效'),{code:'amount-preview-resource'});
    const adjusted=resource==='power'?quantityPowerSource(value,id):A.from(value),region=quantityPreSoftcap([adjusted],resource),manaSource=id==='manaJ'||id==='qiManaPower',stock=WIS.Core.Resources.readExact('core.'+resource,state);
    return martialFinalRate(WIS.Core.Penalties.applyGoogolPenalty(resource,stock,quantitySoftcapComponents(manaSource?0:region,manaSource?region:0,stock),state));
  }
  function quantityStageMemo(interval){
    const scopes=new WeakMap(),stepKeys=new Map();
    const once=(key,compute)=>{const scope=!interval?WIS.Core.Effects.continuationMemo?.(state):null;if(!scope)return compute();let values=scopes.get(scope);if(!values){values=new Map();scopes.set(scope,values);}if(values.has(key))return values.get(key);const value=compute();values.set(key,value);return value;};
    // Each profile owns its stage identity; no value-derived key or cross-state reuse.
    once.steps=(key,factory)=>once(key,()=>{if(!stepKeys.has(key))stepKeys.set(key,Symbol(key));return WIS.Core.Effects.runFrozenSteps(interval?null:state,stepKeys.get(key),factory);});
    return once;
  }
  // Each source profile keeps its own input snapshot and memo. The wrapper
  // only selects the balance and settles its normal and mana components.
  function automaticRateProfile(key, quantityOnce, componentQuantities, componentRates) {
    const resource='core.'+key;
    const rawQuantity=()=>quantityOnce('raw',()=>{
      const q=componentQuantities();
      return WIS.Core.Amount.add(q.normal,q.mana);
    });
    const settledQuantity=()=>quantityOnce('settled',()=>{
      const split=WIS.Cultivation.ImmortalLogic.qiRefiningChallengeActive?.()===true;
      const q=componentQuantities(split);
      return quantitySoftcapComponents(q.normal,q.mana,WIS.Core.Resources.readExact(resource,state),key);
    });
    return {
      rawQuantity,settledQuantity,
      rawRate(){
        if(WIS.Core.Amount?.enabled())return WIS.Core.Amount.project(rawQuantity());
        const {normalRaw,manaRaw}=componentRates();
        return add(normalRaw,manaRaw);
      },
      settledRate(){
        if(WIS.Core.Amount?.enabled())return WIS.Core.Amount.project(settledQuantity());
        const {normalRaw,manaRaw}=componentRates();
        return resourceSoftcapSettlementForComponents(normalRaw,manaRaw,state[key]);
      }
    };
  }

  function createAutomaticJRateProfile({interval=false}={}) {
    const quantityOnce=quantityStageMemo(interval);
    const fixed=WIS.Core.Amount?.enabled()&&!interval;
    const achievement=achievementJBonus(),sources=WIS.Core.Sources;
    const registered=fixed?sources.fixedQuantities("joules",state):sources.collect("joules",state);
    const normalDescriptors=[],manaDescriptors=[];
    for(const source of registered)(source.id==='manaJ'?manaDescriptors:normalDescriptors).push(source);
    const sourceValue=source=>interval&&source.dynamicResources.length?source.valueAt(state):source.value;
    const componentRates = () => {
        const normalRegistered=normalDescriptors.map(sourceValue);
        const manaSources=manaDescriptors.map(sourceValue);
        const normalSources = [
          1,
          fitnessJBonus(),
          achievement,
          killingIntentJBonus(),
          elementalizationJSource(),
          ...normalRegistered
        ];
        const totalRaw = preSoftcapJGainFromSources([...normalSources, ...manaSources]);
        const normalRaw = manaSources.some(value=>!eq(value,ZERO)) ? preSoftcapJGainFromSources(normalSources) : totalRaw;
        return { normalRaw, manaRaw: maxBN(ZERO, sub(totalRaw, normalRaw)) };
    };
    const componentQuantities=(splitMana=true)=>quantityOnce(splitMana?'components':'combined',()=>{
      const A=WIS.Core.Amount;
      const value=source=>interval&&source.dynamicResources.length?source.quantityAt(state):source.quantity;
      const normalSources=quantityOnce('normalSources',()=>{
        const terms=[1,fitnessJQuantityBonus(),achievement,killingIntentJBonus(),elementalizationJSource()];
        for(const source of normalDescriptors)terms.push(value(source));
        return Object.freeze(terms);
      });
      const mana=quantityOnce('manaSources',()=>manaDescriptors.map(value));
      const total=quantityOnce.steps('total',function*(){
        const region=yield* quantityRegionSteps([...normalSources,...mana],'joules');
        return {region,amount:yield* quantityAfterRegionSteps(region)};
      });
      // The ordinary softcap takes the combined region result including its full tail.
      // Only the qi-refining challenge applies a separate cap to mana sources.
      if(!splitMana&&!WIS.Core.AmountProducts.preparedView(A.wordView(total.amount)))return {normal:total.amount,mana:A.from(0)};
      const normal=quantityOnce.steps('normal',function*(){
        const hasMana=yield ()=>mana.some(v=>A.compare(v,0)>0);
        if(!hasMana)return total.amount;
        const region=yield* quantityRegionSteps(normalSources,'joules','normal');
        if(!WIS.Cultivation.ImmortalLogic.qiRefiningChallengeActive?.()){
          // The first exponent can round both complete sums into the same cell.
          // Identical canonical words then feed every remaining stage, including
          // its rounding. A shared displayed main alone does not prove equality.
          const combined=A.wordView(total.region),ordinary=A.wordView(region);
          if(combined===ordinary)return total.amount;
          // A prepared product can print as an ordinary decimal while retaining
          // a different factorization. Distinct prepared inputs must be evaluated.
          const products=WIS.Core.AmountProducts;
          if(combined.length===ordinary.length&&!products.preparedView(combined)&&!products.preparedView(ordinary)&&
              combined.every((word,i)=>word===ordinary[i]))return total.amount;
        }
        return yield* quantityAfterRegionSteps(region);
      });
      return Object.freeze({normal,mana:A.subtract(total.amount,normal)});
    });
    return automaticRateProfile('joules',quantityOnce,componentQuantities,componentRates);
  }

  function martialFinalRate(value,training=false) {
    const owner = runtime.getState();
    const rate=WIS.Core.Penalties.cultivationGain(owner, WIS.Cultivation.Martial.limitPositiveRate(owner, value));
    const sci=WIS.Cultivation.Science;
    if(!sci||!sci.get(owner))return rate;
    return sci.scaleGain(sci.finalGain(owner,rate,training),sci.contractMultiplier(sci.get(owner)));
  }
  function quantityRateAt(key,value,profile,settled,stockOwner=null){
    const A=WIS.Core.Amount,S=WIS.Core.State,Q=WIS.Core.Resources,base=runtime.getState(),q=A.from(value),id='core.'+key;
    // Only evaluateScaleRates passes a just-read stock and its exact owner.
    // Hypothetical balances and other evaluation owners still reread the base.
    const current=stockOwner===base?q:Q.readExact(id,base),highest=key==='power'?S.readStatistic(base,'highestPower'):null;
    const continuation=WIS.Core.Effects.continuationMemo?.(base),profileKey='quantity-scale-profile|'+key;
    let rateProfile=profile||continuation?.get(profileKey);
    if(!rateProfile){rateProfile=key==='joules'?createAutomaticJRateProfile():createAutomaticPowerRateProfile();continuation?.set(profileKey,rateProfile);}
    const evaluate=()=>WIS.Core.Effects.withState(runtime.getState(),()=>{
      const method=settled?'settledQuantity':'rawQuantity',rate=A.from(typeof rateProfile[method]==='function'?rateProfile[method]():rateProfile[settled?'settledRate':'rawRate']());
      return settled?martialFinalRate(WIS.Core.Penalties.applyGoogolPenalty(key,q,rate,runtime.getState())):rate;
    });
    if(A.compare(q,current)===0&&(!highest||A.compare(highest,q)>=0))return evaluate();
    const candidate=S.createDraft(base).state;
    Object.assign(candidate.core.resources,Q.prepareTerms({},key,A.words(q)));
    if(key==='power'){
      const historical=A.compare(highest,current)>0?highest:A.from(0),peak=A.compare(historical,q)>0?historical:q,v=A.serialize(peak);
      candidate.highestPower=BN(v.main);candidate.meta.statistics.amountTails={...candidate.meta.statistics.amountTails,highestPower:v.tail.slice()};
    }
    return runtime.withEvaluationState(candidate,evaluate);
  }
  const automaticJRawQuantityAt=(v,p=null)=>quantityRateAt('joules',v,p,false);
  const automaticJSettledQuantityAt=(v,p=null)=>quantityRateAt('joules',v,p,true);
  const automaticPowerRawQuantityAt=(v,p=null)=>quantityRateAt('power',v,p,false);
  const automaticPowerSettledQuantityAt=(v,p=null)=>quantityRateAt('power',v,p,true);

  function automaticJRawPerSecondAt(joulesAmount, profile = null) {
    if(WIS.Core.Amount?.enabled())return WIS.Core.Amount.project(automaticJRawQuantityAt(joulesAmount,profile));
    const evaluationJoules = maxBN(ZERO, joulesAmount);
    if (!isFiniteBN(evaluationJoules)) return automaticJRawPerSecond();
    const rateProfile = profile || createAutomaticJRateProfile();
    // Same-coordinate read: preserve the read-only evaluation contract.
    if (eq(evaluationJoules, state.joules)) return WIS.Core.Effects.withState(state, () => rateProfile.rawRate());
    if (runtime.isEvaluating()) {
      const candidate = WIS.Core.State.createDraft(runtime.getState()).state;
      candidate.joules = evaluationJoules;
      return runtime.withEvaluationState(candidate, () => automaticJRawPerSecondAt(evaluationJoules, rateProfile));
    }
    const previousJoules = state.joules;
    state.joules = evaluationJoules;
    try {
      return WIS.Core.Effects.withState(state, () => rateProfile.rawRate());
    } finally {
      state.joules = previousJoules;
    }
  }

  function automaticJSettledPerSecondAt(joulesAmount, profile = null) {
    if(WIS.Core.Amount?.enabled())return WIS.Core.Amount.project(automaticJSettledQuantityAt(joulesAmount,profile));
    const evaluationJoules = maxBN(ZERO, joulesAmount);
    if (!isFiniteBN(evaluationJoules)) return automaticJPerSecond();
    const rateProfile = profile || createAutomaticJRateProfile();
    // Same-coordinate read: preserve the read-only evaluation contract.
    if (eq(evaluationJoules, state.joules)) return WIS.Core.Effects.withState(state, () => {
      const settled=measure("sourceAndSoftcap.joules",()=>rateProfile.settledRate());
      return measure("googol.joules",()=>martialFinalRate(WIS.Core.Penalties.applyGoogolPenalty("joules",evaluationJoules,settled,state)));
    });
    if (runtime.isEvaluating()) {
      const candidate = WIS.Core.State.createDraft(runtime.getState()).state;
      candidate.joules = evaluationJoules;
      return runtime.withEvaluationState(candidate, () => automaticJSettledPerSecondAt(evaluationJoules, rateProfile));
    }
    const previousJoules = state.joules;
    state.joules = evaluationJoules;
    try {
      return WIS.Core.Effects.withState(state, () => {
        const settled=measure("sourceAndSoftcap.joules",()=>rateProfile.settledRate());
        return measure("googol.joules",()=>martialFinalRate(WIS.Core.Penalties.applyGoogolPenalty("joules",evaluationJoules,settled,state)));
      });
    } finally {
      state.joules = previousJoules;
    }
  }

  function jSourceGains({ includeFitness = true } = {}) {
    return [
      1,
      includeFitness ? fitnessJBonus() : 0,
      achievementJBonus(),
      killingIntentJBonus(),
      elementalizationJSource(),
      ...WIS.Core.Sources.values("joules", state)
    ];
  }

  function continentPowerMagnitude(source = state) {
    return resourceMagnitudeAt(source,"power",CONTINENT_REFERENCE_POWER);
  }

  function elementalizationJSource(){return snapshotMemo("elementalizationJSource",elementalizationJSourceUncached);}
  function elementalizationJSourceUncached() {
    if (!state.elementalizationPurchased) return ZERO;
    const fitness=fitnessJBonus();
    const raw=rateValue('elementalBase',[fitness],()=>mul("1e12",pow(div(maxBN(ZERO,fitness),"1e12"),1.4)));
    return rateSource('elementalization',huntian(8,raw,0),
      WIS.Core.Effects.values("elementalization", "sourceMultiplier", state),
      WIS.Core.Effects.values("elementalization", "sourceExponent", state));
  }

  function planetWillElementalizationMultiplier(
    currentJoules = WIS.Core.Effects.dynamicResourceValue(state, "joules")
  ) {
    if (!state.planetWillPurchased) return 1;
    const config = STAR_ENHANCEMENT_CONFIG.planetWill;
    return minBN(
      config.maximumMultiplier,
      pow(add(ONE, div(maxBN(ZERO, currentJoules), config.joulesScale)), config.exponent)
    );
  }

  function preSoftcapJGainFromSources(sourceGains) {
    const regionGain = calculateRegionGain(sourceGains, {
      multipliers: [jMultiplier()],
      exponents: [jGainExponent()]
    });
    const declined = applyGainExponent(regionGain, celestialDeclineExponent());
    const applyTimeLaw = WIS.Cultivation?.ImmortalLogic?.applyDaoTimeLaw;
    return typeof applyTimeLaw === "function" ? applyTimeLaw(declined) : declined;
  }

  function finalJPerSecondFromSources(sourceGains) {
    return applyResourceSoftcapEffectiveRate(
      preSoftcapJGainFromSources(sourceGains),
      state.joules
    );
  }

  function longevityFitnessMultiplier() {
    return productBN([
      lifePowerFitnessMultiplier(),
      myStyleFitnessMultiplier(),
      enduranceEnhancementFitnessMultiplier(),
      regenerationFitnessMultiplier()
    ]);
  }

  function lifePowerFitnessMultiplier() {
    return state.lifePowerPurchased ? huntian(2,1.5) : 1;
  }

  function myStylePotentialFitnessMultiplier(source = state) {
    const jMagnitude = resourceMagnitudeAt(source,"joules");
    return add(ONE, mul("0.18", pow(jMagnitude, "0.85")));
  }

  function myStyleFitnessMultiplier(source = state) {
    return source.myStylePurchased ? huntian(3,myStylePotentialFitnessMultiplier(source),1,source) : ONE;
  }

  function carbonLimitPotentialFitnessBonus(source = state) {
    const jMagnitude = resourceMagnitudeAt(source,"joules");
    return mul("0.8", pow(jMagnitude, "1.2"));
  }

  function carbonLimitFitnessBonus(source = state) {
    return source.carbonLimitPurchased ? huntian(3,carbonLimitPotentialFitnessBonus(source),0,source) : ZERO;
  }

  function regenerationFitnessMultiplier() {
    if (!state.regenerationPurchased) return 1;
    return huntian(5,5) + (state.hyperRegenerationPurchased ? huntian(6,10,0) : 0);
  }

  function enduranceEnhancementFitnessMultiplier() {
    return state.enduranceEnhancementPurchased ? huntian(4,2) : 1;
  }

  function fitnessMembershipCardCount() {
    return sourceImprintCount("fitnessMembershipCard");
  }

  function fitnessMembershipCardFitnessBonus() {
    if(WIS.Core.Amount?.enabled())return WIS.Meta.Treasures.affineValue(state,'fitnessMembershipCard',.002);
    return mul(fitnessMembershipCardCount(), 0.002);
  }

  function fitnessMembershipCardChance(count = fitnessMembershipCardCount()) {
    return decayingChance(TREASURE_RULES.fitnessMembershipCard.baseChance, TREASURE_RULES.fitnessMembershipCard.q, count, treasureChanceMultiplier());
  }

  function fitnessJBonus(){return snapshotMemo("fitnessJBonus",fitnessJBonusUncached);}
  function fitnessJQuantityBonus(){
    const {Amount:A,Effects:E,Formulas:F}=WIS.Core;
    return snapshotMemo('fitnessJQuantityBonus',()=>{
      const calculate=()=>E.runFrozenSteps(state,'fitness-j',function*(){
        // Seventh-form martial strength can suspend while reading exact qi.
        const base=yield ()=>effectiveFitnessLevel()*2;
        const multiplier=yield ()=>mul(longevityFitnessMultiplier(),E.product('fitness','baseMultiplier',state));
        const cards=yield ()=>WIS.Meta.Treasures.affineQuantity(state,'fitnessMembershipCard',.002);
        const combined=yield ()=>A.add(multiplier,A.add(carbonLimitFitnessBonus(),cards));
        const bonus=yield ()=>E.product('fitness','sourceMultiplier',state);
        const exponent=yield ()=>fitnessSourceExponent();
        return yield* F.sourceQuantitySteps({base,multipliers:[combined,bonus],exponents:[exponent]});
      });
      const batch=E.rateBatch(state);
      if(!batch)return calculate();
      // Test the inputs BEFORE combining the membership card and the J
      // bonuses. All external effects use their evaluated value this tick.
      const M=WIS.Cultivation.Martial;
      const inputs=[effectiveFitnessLevel(),state.lifePowerPurchased,state.myStylePurchased,
        state.carbonLimitPurchased,state.enduranceEnhancementPurchased,state.regenerationPurchased,
        state.hyperRegenerationPurchased,WIS.Meta.Treasures.quantity(state,'fitnessMembershipCard'),
        state.myStylePurchased||state.carbonLimitPurchased?E.dynamicResourceQuantity(state,'joules'):null,
        E.product('fitness','baseMultiplier',state),E.product('fitness','sourceMultiplier',state),
        fitnessSourceExponent()];
      if(M.active(state)){
        if(state.lifePowerPurchased)inputs.push(M.huntianFactor(state,2));
        if(state.myStylePurchased||state.carbonLimitPurchased)inputs.push(M.huntianFactor(state,3));
        if(state.enduranceEnhancementPurchased)inputs.push(M.huntianFactor(state,4));
        if(state.regenerationPurchased){
          inputs.push(M.huntianFactor(state,5));
          if(state.hyperRegenerationPurchased)inputs.push(M.huntianFactor(state,6));
        }
      }
      return batch.derive('fitness',inputs,calculate);
    });
  }
  function fitnessJBonusUncached() {
    if(WIS.Core.Amount?.enabled()){
      const fitness=fitnessJQuantityBonus();
      return rateValue('fitnessBonus',[fitness],()=>WIS.Core.AmountFormulas.power(fitness,1));
    }
    return calculateSourceGain({
      base: effectiveFitnessLevel() * 2,
      multipliers: [
        add(
          mul(longevityFitnessMultiplier(), WIS.Core.Effects.product("fitness", "baseMultiplier", state)),
          add(carbonLimitFitnessBonus(), fitnessMembershipCardFitnessBonus())
        ),
        WIS.Core.Effects.product("fitness", "sourceMultiplier", state)
      ],
      exponents: [fitnessSourceExponent()]
    });
  }

  function effectiveFitnessLevel() {
    return state.runningLevel + (state.humanGhostTransformationPurchased ? Math.floor(huntian(7,state.rockLevel,0)) : 0);
  }

  function waterPotentialJMultiplier(source = state) {
    return add(ONE, mul("0.14", resourceMagnitudeAt(source,"highestPower")));
  }

  function runningCost(level = state.runningLevel) {
    const nextLevel = Math.max(0, Math.floor(Number(level) || 0)) + 1;
    if (nextLevel <= 10) {
      return Math.ceil(4 + (nextLevel - 1) * (12 / 9));
    }
    return Math.ceil(16 * Math.pow(1.25, nextLevel - 10));
  }

  function fitnessLevelCap() {
    const trueBrickBonus = hasAchievement("trueBrick") ? 20 : 0;
    return 10 + trueBrickBonus +
      (state.enduranceEnhancementPurchased ? Math.floor(huntian(4,20,0)) : 0) +
      (state.hyperRegenerationPurchased ? Math.floor(huntian(6,20,0)) : 0) +
      WIS.Core.Effects.values("fitnessLevelCap", "sourceAdditive", state)
        .reduce((total, value) => total + value, 0);
  }

  function rockLevelCap() {
    return ROCK_BASE_LEVEL_CAP +
      (hasAchievement("trueScale2") ? 20 : 0) +
      (state.rockStrikePurchased ? Math.floor(huntian(4,20,0)) : 0) +
      (state.mountainCollapsePurchased ? Math.floor(huntian(5,20,0)) : 0) +
      (state.earthSplitPurchased ? Math.floor(huntian(6,20,0)) : 0) +
      WIS.Core.Effects.values("rockLevelCap", "sourceAdditive", state)
        .reduce((total, value) => total + value, 0);
  }

  function baseConversionGain(){return snapshotMemo("baseConversionGain",baseConversionGainUncached);}
  function baseConversionGainUncached() {
    if(WIS.Core.Amount?.enabled()){
      const value=WIS.Core.Resources.readExact('core.joules',state);
      return rateValue('baseConversion',[value],()=>WIS.Core.Amount.compare(value,10)<0
        ? ZERO : WIS.Core.AmountFormulas.floorPowerRatio(value,10,.75));
    }
    if (lt(state.joules, 10)) return ZERO;
    return pow(div(state.joules, 10), 0.75).floor();
  }

  function trainingPowerDecayMultiplier() {
    if (lte(baseConversionGain(), ONE)) return ONE;
    const jDecades = resourceMagnitudeAt(state,"joules",TRAINING_J_DECAY_SCALE);
    return rateValue('trainingDecay',[jDecades],()=>pow(
      add(ONE, div(jDecades, TRAINING_J_DECAY_LOG_DIVISOR)),
      -TRAINING_J_DECAY_POWER
    ));
  }

  function trainingPowerSource() { return snapshotMemo("trainingPowerSource", trainingPowerSourceUncached); }
  function trainingPowerSourceUncached() {
    const baseGain = baseConversionGain();
    if (lt(baseGain, ONE)) return ZERO;
    return calculateSourceGain({
      base: baseGain,
      multipliers: [trainingPowerDecayMultiplier(), ...WIS.Core.Effects.values("training", "sourceMultiplier", state)],
      exponents: [trainingSourceExponent()]
    });
  }

  function highSpeedMetabolismMultiplier() {
    return WIS.Core.Effects.value("highSpeedMetabolism", state);
  }

  function conversionGain() {
    // Preview and train share the formula, never a mutable cross-candidate cache.
    // Reuse only an existing immutable evaluation. Outside it, recompute using
    // the ordinary live Effects lifecycle rather than retaining an action cache.
    return snapshotMemo("conversionGain", conversionGainUncached);
  }

  function conversionGainQuantity(){return snapshotMemo('conversionGainQuantity',()=>WIS.Core.Effects.runFrozenSteps(state,'training-conversion',function*(){
    const source=yield ()=>quantityPowerSource(trainingPowerSource(),'training');
    const raw=yield ()=>quantityPreSoftcap([source],'power');
    const stock=yield ()=>WIS.Core.Resources.readExact('core.power',state);
    const gain=yield ()=>applyQuantitySoftcapProgressive(raw,stock,{googolResource:'power',training:true});
    const result=yield ()=>martialFinalRate(gain,true);
    return WIS.Core.ResourcePrecision?.active()?yield ()=>WIS.Core.ResourcePrecision.quantity(result):result;
  }));}
  function conversionGainUncached() {
    if(WIS.Core.Amount?.enabled())return WIS.Core.Amount.project(conversionGainQuantity());
    return martialFinalRate(applyResourceSoftcapProgressive(
      preSoftcapPowerGainFromSources([
        challengeAdjustedPowerSource(trainingPowerSource(), "training")
      ]),
      state.power,
      { googolResource: "power" }
    ),true);
  }

  function ghostBrainPotentialPowerBonus() {
    if(WIS.Core.Amount?.enabled()){
      const A=WIS.Core.Amount,F=WIS.Core.AmountFormulas,highest=WIS.Core.Effects.dynamicResourceQuantity(state,'highestPower');if(A.compare(highest,0)===0)return ZERO;
      return rateValue('ghostPotential',[highest],()=>{
        const attenuation=F.powerRatio(A.add(highest,GHOST_BRAIN_CONFIG.attenuationScale),GHOST_BRAIN_CONFIG.attenuationScale,GHOST_BRAIN_CONFIG.attenuationExponent);
        return F.productQuotient([F.power(highest,GHOST_BRAIN_CONFIG.highestPowerExponent)],[GHOST_BRAIN_CONFIG.divisor,attenuation]);
      });
    }
    const highestPower = maxBN(ZERO, state.highestPower);
    const attenuation = pow(
      add(ONE, div(highestPower, GHOST_BRAIN_CONFIG.attenuationScale)),
      GHOST_BRAIN_CONFIG.attenuationExponent
    );
    return div(
      pow(highestPower, GHOST_BRAIN_CONFIG.highestPowerExponent),
      mul(GHOST_BRAIN_CONFIG.divisor, attenuation)
    );
  }

  function ghostBrainPowerBonus() {
    return state.ghostBrainPurchased
      ? mul(huntian(2,ghostBrainPotentialPowerBonus(),0), WIS.Core.Effects.product("ghostBrain", "sourceMultiplier", state))
      : ZERO;
  }

  function mentalDomainMultiplier() {
    return WIS.Core.Effects.value("mentalDomain", state);
  }

  function skySplitPotentialMultiplier(source = state) {
    return add(ONE, mul("0.5", resourceMagnitude(
      dynamicResource(source, "power"),
      "3.033e15"
    )));
  }

  function skySplitMultiplier() {
    return WIS.Core.Effects.value("skySplit", state);
  }

  function ghostBrainPowerSource(){return snapshotMemo("ghostBrainPowerSource",ghostBrainPowerSourceUncached);}
  function ghostBrainPowerSourceUncached() {
    return rateSource('ghostBrain',ghostBrainPowerBonus(),[],[brainDomainDevelopmentExponent()]);
  }

  function brainDomainDevelopmentPotentialExponent(source = state) {
    return minBN("1.2", add(ONE, mul("0.1", continentPowerMagnitude(source))));
  }

  function brainDomainDevelopmentExponent(){return snapshotMemo("brainDomainDevelopmentExponent",brainDomainDevelopmentExponentUncached);}
  function brainDomainDevelopmentExponentUncached() {
    return state.brainDomainDevelopmentPurchased
      ? huntian(8,brainDomainDevelopmentPotentialExponent())
      : ONE;
  }

  function continentCollapsePotentialExponent(source = state) {
    return minBN("1.5", add(ONE, mul("0.18", continentPowerMagnitude(source))));
  }

  function ghostBrainActualPowerPerSecond() {
    return finalPowerGainFromSources([ghostBrainPowerSource()]);
  }

  function joulesForNextBasePower() {
    const nextBasePower = add(baseConversionGain(), ONE);
    return mul(10, pow(nextBasePower, 1 / 0.75)).ceil();
  }

  function focusPowerPerSecond(){return snapshotMemo("focusPowerPerSecond",focusPowerPerSecondUncached);}
  function focusPowerPerSecondUncached() {
    return calculateSourceGain({
      base: rawFocusPowerPerSecond(),
      exponents: WIS.Core.Effects.values("focus", "sourceExponent", state),
      softcaps: [applyFocusSmoothSoftcap, (gain) => applySpecialResourceSoftcapRate(gain, state.power)]
    });
  }

  function subtleFocusExponent() {
    return WIS.Core.Effects.value("subtle", state);
  }

  function rawFocusPowerPerSecond() {
    if (!state.focusPurchased || lt(baseConversionGain(), ONE)) return ZERO;
    return rateSource('rawFocus',baseConversionGain(),
      [trainingPowerDecayMultiplier(),...WIS.Core.Effects.values("focus","sourceMultiplier",state)]);
  }

  function applyFocusSmoothSoftcap(gain) {
    return WIS.Core.Formulas.smoothPowerSoftcap(
      gain,
      FOCUS_SOURCE_CURVE_CONFIG.scale,
      FOCUS_SOURCE_CURVE_CONFIG.earlyExponent,
      FOCUS_SOURCE_CURVE_CONFIG.lateExponent,
      FOCUS_SOURCE_CURVE_CONFIG.sharpness
    );
  }

  function dynamicFocusMultiplier() {
    return WIS.Core.Effects.value("dynamicFocus", state);
  }

  function focusSoftcapExponent() {
    return specialResourceSoftcapExponent(state.power);
  }

  function actualFocusPowerPerSecond() {
    return focusPowerGainStages().afterGoogolPenalty;
  }

  function killingIntentJBonus(){return snapshotMemo("killingIntentJBonus",killingIntentJBonusUncached);}
  function killingIntentJBonusUncached() {
    return state.killingIntentPurchased ? huntian(3,killingIntentPotentialJBonus(),0) : 0;
  }

  function rawKillingIntentPotentialJBonus() {
    return state.focusPurchased
      ? mul(mul(actualFocusPowerPerSecond(), killingIntentExtractionRatio()), WIS.Core.Effects.product("killingIntent", "sourceMultiplier", state))
      : ZERO;
  }

  function killingIntentExtractionRatio() {
    return state.killingIntentPerceptionPurchased ? huntian(8,5e-4,5e-7) : 5e-7;
  }

  function killingIntentWavePotentialExponent(source = state) {
    return minBN("1.1", add(ONE, mul("0.01", continentPowerMagnitude(source))));
  }

  function killingIntentWaveExponent() {
    return state.killingIntentWavePurchased ? huntian(8,killingIntentWavePotentialExponent()) : ONE;
  }

  function superSpeedThinkingMultiplier() {
    return WIS.Core.Effects.value("superSpeedThinking", state);
  }

  function killingIntentPotentialJBonus() {
    return calculateSourceGain({
      base: rawKillingIntentPotentialJBonus(),
      exponents: [killingIntentWaveExponent(), ...WIS.Core.Effects.values("killingIntent", "sourceExponent", state)]
    });
  }

  function focusPercent() {
    return WIS.Core.Effects.value("focusRatio", state);
  }

  function intuitionPotentialFocusMultiplier(source = state) {
    const dynamicBonus = mul("0.1", resourceMagnitudeAt(source,"power"));
    return add(ONE, mul(dynamicBonus, source.superPerceptionPurchased ? huntian(5,1.5,1,source) : ONE));
  }

  function intuitionFocusMultiplier() {
    return WIS.Core.Effects.value("intuition", state);
  }

  function rockCost(level = state.rockLevel) {
    return add(ROCK_BASE_COST,
      1500 * level + 500 * Math.pow(level, 2)
    ).ceil();
  }

  const repeatedCostWords = new Map();
  function repeatedLevelIntervalCost(startLevel, targetLevel, costAtLevel) {
    // Reuse each actual rounded unit price. Prefix words retain all small
    // costs and avoid re-enumerating the range at every binary-search probe.
    let prefix = repeatedCostWords.get(costAtLevel);
    if (!prefix) { prefix = [[]]; repeatedCostWords.set(costAtLevel, prefix); }
    const L = WIS.Core.Resources.ledger();
    while (prefix.length <= targetLevel) {
      const cost = BN(costAtLevel(prefix.length - 1));
      if (!cost.isFinite() || !cost.gt(0)) throw Error("批量强化成本无效，未提交");
      prefix.push(L.add(prefix[prefix.length-1], [cost]));
    }
    return L.subtract(prefix[targetLevel], prefix[startLevel]);
  }

  function buyMaxPowerLevels(stateKey, levelCap, costAtLevel, unitCostCeiling = null) {
    const startLevel = Math.max(0, Math.floor(Number(state[stateKey]) || 0));
    const maximumLevel = Math.max(startLevel, Math.floor(Number(levelCap) || 0));
    const availablePower = WIS.Core.Resources.get("power");
    let lower = startLevel;
    let upper = maximumLevel + 1;
    while (upper - lower > 1) {
      const target = Math.floor((lower + upper) * 0.5);
      const lastUnitCost = BN(costAtLevel(target - 1));
      const respectsPriority = !unitCostCeiling || lte(lastUnitCost, unitCostCeiling);
      const totalCost = respectsPriority
        ? repeatedLevelIntervalCost(startLevel, target, costAtLevel)
        : add(availablePower, ONE);
      if (respectsPriority && WIS.Core.Resources.canAffordTerms("power", totalCost)) lower = target;
      else upper = target;
    }
    if (lower <= startLevel) return 0;
    const totalCost = repeatedLevelIntervalCost(startLevel, lower, costAtLevel);
    if (!WIS.Core.Resources.spendTerms("power", totalCost)) return 0;
    state[stateKey] = lower;
    WIS.Core.Effects.invalidate();
    return lower - startLevel;
  }

  function rockPowerPerSecond(){return snapshotMemo("rockPowerPerSecond",rockPowerPerSecondUncached);}
  function rockPowerPerSecondUncached() {
    if (state.rockLevel <= 0) return ZERO;
    const level=effectiveRockLevel();
    const base=rateValue('rockBase',[level],()=>mul(16,pow(level,1.2)));
    return rateSource('rock',base,WIS.Core.Effects.values("rock","sourceMultiplier",state),
      WIS.Core.Effects.values("rock","sourceExponent",state));
  }

  function rockLevelDetails() {
    const originalEffectiveLevel = hasAchievement("scale7") ? Math.floor(state.rockLevel * 1.2) : state.rockLevel;
    const continentSplitBonus = state.continentSplitPurchased ? huntian(8,Math.pow(state.rockLevel, 1.8),0) : 0;
    const ghost=state.ghostManTransformationPurchased ? huntian(7,state.runningLevel,0) : 0;
    return {original:originalEffectiveLevel,ghost,split:continentSplitBonus,level:Math.floor(originalEffectiveLevel + ghost + continentSplitBonus)};
  }
  function effectiveRockLevel() {
    return rockLevelDetails().level;
  }

  function starShatterRockMultiplier() {
    if (!state.starShatterPurchased) return 1;
    const level = Math.max(0, Number(effectiveRockLevel()) || 0);
    const config = STAR_ENHANCEMENT_CONFIG.starShatter;
    return Math.pow(10, config.maximumOrders * level / (level + config.levelScale));
  }

  function rockStrikeMultiplier() {
    return WIS.Core.Effects.value("rockStrike", state);
  }

  function mountainCollapseExponent() {
    return WIS.Core.Effects.value("mountainCollapse", state);
  }

  function automaticPowerPerSecond() {
    const evaluationAmount = resourceSoftcapIntegrationEvaluationAmount(state.power);
    return automaticPowerSettledPerSecondAt(evaluationAmount);
  }

  function automaticPowerRawPerSecond() {
    return createAutomaticPowerRateProfile().rawRate();
  }

  // Science uses the same registered source values as the power quote.
  // Retain the rows only in this immutable evaluation. The challenge layer
  // and the generator's share are priced independently, in the original order.
  function registeredPowerSources(fitnessSource) {
    const collect=()=>WIS.Core.Sources.collect("power",state,{fitnessJBonus:fitnessSource});
    return WIS.Core.Effects.rateBatch(state)?snapshotMemo('registeredPowerSources',collect):collect();
  }

  function currentAutomaticPowerSourceGains() {
    const fitnessSource = fitnessJBonus();
    const dynamicSources = [
      [focusPowerPerSecond(), "focus"],
      [rockPowerPerSecond(), "rock"],
      [ghostBrainPowerSource(), "ghostBrain"],
      [ultimateIntentPowerSource(), "ultimateIntent"]
    ].map(([value, id]) => challengeAdjustedPowerSource(value, id));
    const registeredSources = registeredPowerSources(fitnessSource)
      .map((source) => challengeAdjustedPowerSource(source.value, source.id));
    return [...dynamicSources, ...registeredSources];
  }

  function createAutomaticPowerRateProfile({interval=false,fast=false,policy="STRICT",prunedSources=[]}={}) {
    const quantityOnce=quantityStageMemo(interval);
    const fitnessSource = fitnessJBonus();
    // Science and power retain one shared descriptor set in a rate batch.
    const fixed=WIS.Core.Amount?.enabled()&&!interval&&!WIS.Core.Effects.rateBatch(state);
    let registeredSources=fixed?WIS.Core.Sources.fixedQuantities('power',state,{fitnessJBonus:fitnessSource}):registeredPowerSources(fitnessSource);
    if(fast&&!WIS.Core.Amount?.enabled()&&!state.activeChallenge&&WIS.Core.Config.coupledFastProfile.policies[policy].additive){
      // daoPower is monotone in IP. A resource-only interval has no spending;
      // fixed addends invisible at this lower bound stay invisible as IP grows.
      const anchor=registeredSources.find(s=>s.id==='daoPower');
      const candidates=registeredSources.filter(s=>s.operationType==='additive'&&!s.dynamicResources.length&&!s.requiresProviderRefresh&&gte(s.value,ZERO));
      const tiny=sumBN(candidates.map(s=>s.value),ZERO);
      if(anchor&&gt(anchor.value,ZERO)&&eq(add(anchor.value,tiny),anchor.value)){
        const removed=new Set(candidates.map(s=>s.id));
        for(const source of candidates)prunedSources.push({id:source.id,target:'power',operationType:'additive',value:String(source.value),reason:'fixed sum invisible beside monotone daoPower lower bound',bound:String(anchor.value)});
        registeredSources=registeredSources.filter(s=>!removed.has(s.id));
      }
    }
    if(!WIS.Core.Amount?.enabled()||interval)registeredSources=registeredSources.map(source=>({...source,valueAt:interval&&source.dynamicResources.length?source.valueAt:null}));
    const normalDescriptors=[],manaDescriptors=[];
    for(const source of registeredSources)(source.id==='qiManaPower'?manaDescriptors:normalDescriptors).push(source);
    const componentRates = () => {
        const dynamicSources = [
          [focusPowerPerSecond(), "focus"],
          [rockPowerPerSecond(), "rock"],
          [ghostBrainPowerSource(), "ghostBrain"],
          [ultimateIntentPowerSource(), "ultimateIntent"]
        ].map(([value, id]) => challengeAdjustedPowerSource(value, id));
        const sourceContext=interval?{fitnessJBonus:fitnessJBonus()}:null;
        const sourceValue=source=>challengeAdjustedPowerSource(source.valueAt?source.valueAt(state,sourceContext):source.value,source.id);
        const normalRegistered=normalDescriptors.map(sourceValue);
        const manaSources=manaDescriptors.map(sourceValue);
        const normalSources = [...dynamicSources, ...normalRegistered];
        const totalRaw = preSoftcapPowerGainFromSources([...normalSources, ...manaSources]);
        const normalRaw = manaSources.some(value=>!eq(value,ZERO)) ? preSoftcapPowerGainFromSources(normalSources) : totalRaw;
        return { normalRaw, manaRaw: maxBN(ZERO, sub(totalRaw, normalRaw)) };
    };
    const componentQuantities=(splitMana=true)=>quantityOnce(splitMana?'components':'combined',()=>{
      const A=WIS.Core.Amount,context=interval?{fitnessJBonus:fitnessJBonus()}:null;
      const value=source=>quantityPowerSource(interval&&source.dynamicResources.length?source.quantityAt(state,context):source.quantity,source.id);
      const normalSources=quantityOnce('normalSources',()=>{
        const focus=focusPowerPerSecond(),rock=rockPowerPerSecond(),brain=ghostBrainPowerSource(),intent=ultimateIntentPowerSource();
        const terms=[quantityPowerSource(focus,'focus'),quantityPowerSource(rock,'rock'),
          quantityPowerSource(brain,'ghostBrain'),quantityPowerSource(intent,'ultimateIntent')];
        for(const source of normalDescriptors)terms.push(value(source));
        return Object.freeze(terms);
      });
      const mana=quantityOnce('manaSources',()=>manaDescriptors.map(value));
      const total=quantityOnce.steps('total',()=>quantityPreSoftcapSteps([...normalSources,...mana],'power'));
      if(!splitMana&&!WIS.Core.AmountProducts.preparedView(A.wordView(total)))return {normal:total,mana:A.from(0)};
      const normal=quantityOnce.steps('normal',function*(){const hasMana=yield ()=>mana.some(v=>A.compare(v,0)>0);return hasMana?yield* quantityPreSoftcapSteps(normalSources,'power','normal'):total;});return Object.freeze({normal,mana:A.subtract(total,normal)});});
    return automaticRateProfile('power',quantityOnce,componentQuantities,componentRates);
  }

  function automaticPowerRawPerSecondAt(powerAmount, profile = null) {
    if(WIS.Core.Amount?.enabled())return WIS.Core.Amount.project(automaticPowerRawQuantityAt(powerAmount,profile));
    const evaluationPower = maxBN(ZERO, powerAmount);
    if (!isFiniteBN(evaluationPower)) return automaticPowerRawPerSecond();
    const rateProfile = profile || createAutomaticPowerRateProfile();
    // Same-coordinate read: preserve the read-only evaluation contract.
    if (eq(evaluationPower, state.power) && gte(state.highestPower, evaluationPower)) return WIS.Core.Effects.withState(state, () => rateProfile.rawRate());
    if (runtime.isEvaluating() && eq(evaluationPower, state.power) &&
        WIS.Core.Effects.supportsHighestPowerEvaluation() && WIS.Core.Sources.supportsHighestPowerEvaluation()) {
      return runtime.withHighestPowerEvaluation(evaluationPower, () => rateProfile.rawRate());
    }
    if (runtime.isEvaluating()) {
      const candidate = WIS.Core.State.createDraft(runtime.getState()).state;
      candidate.power = evaluationPower;
      candidate.highestPower = maxBN(gt(state.highestPower, state.power) ? maxBN(ZERO, state.highestPower) : ZERO, evaluationPower);
      return runtime.withEvaluationState(candidate, () => automaticPowerRawPerSecondAt(evaluationPower, rateProfile));
    }
    const previousPower = state.power;
    const previousHighestPower = state.highestPower;
    const historicalHighestPower = gt(previousHighestPower, previousPower)
      ? maxBN(ZERO, previousHighestPower)
      : ZERO;
    state.power = evaluationPower;
    state.highestPower = maxBN(historicalHighestPower, evaluationPower);
    try {
      return WIS.Core.Effects.withState(state, () => rateProfile.rawRate());
    } finally {
      state.power = previousPower;
      state.highestPower = previousHighestPower;
    }
  }

  function automaticPowerSettledPerSecondAt(powerAmount, profile = null) {
    if(WIS.Core.Amount?.enabled())return WIS.Core.Amount.project(automaticPowerSettledQuantityAt(powerAmount,profile));
    const evaluationPower = maxBN(ZERO, powerAmount);
    if (!isFiniteBN(evaluationPower)) return automaticPowerPerSecond();
    const rateProfile = profile || createAutomaticPowerRateProfile();
    // Same-coordinate read: preserve the read-only evaluation contract.
    if (eq(evaluationPower, state.power) && gte(state.highestPower, evaluationPower)) return WIS.Core.Effects.withState(state, () => {
      const settled=measure("sourceAndSoftcap.power",()=>rateProfile.settledRate());
      return measure("googol.power",()=>martialFinalRate(WIS.Core.Penalties.applyGoogolPenalty("power",evaluationPower,settled,state)));
    });
    if (runtime.isEvaluating() && eq(evaluationPower, state.power) &&
        WIS.Core.Effects.supportsHighestPowerEvaluation() && WIS.Core.Sources.supportsHighestPowerEvaluation()) {
      return runtime.withHighestPowerEvaluation(evaluationPower, () => {
        const settled=measure("sourceAndSoftcap.power",()=>rateProfile.settledRate());
        return measure("googol.power",()=>martialFinalRate(WIS.Core.Penalties.applyGoogolPenalty("power",evaluationPower,settled,state)));
      });
    }
    if (runtime.isEvaluating()) {
      const candidate = WIS.Core.State.createDraft(runtime.getState()).state;
      candidate.power = evaluationPower;
      candidate.highestPower = maxBN(gt(state.highestPower, state.power) ? maxBN(ZERO, state.highestPower) : ZERO, evaluationPower);
      return runtime.withEvaluationState(candidate, () => automaticPowerSettledPerSecondAt(evaluationPower, rateProfile));
    }
    const previousPower = state.power;
    const previousHighestPower = state.highestPower;
    const historicalHighestPower = gt(previousHighestPower, previousPower)
      ? maxBN(ZERO, previousHighestPower)
      : ZERO;
    state.power = evaluationPower;
    state.highestPower = maxBN(historicalHighestPower, evaluationPower);
    try {
      return WIS.Core.Effects.withState(state, () => {
        const settled=measure("sourceAndSoftcap.power",()=>rateProfile.settledRate());
        return measure("googol.power",()=>martialFinalRate(WIS.Core.Penalties.applyGoogolPenalty("power",evaluationPower,settled,state)));
      });
    } finally {
      state.power = previousPower;
      state.highestPower = previousHighestPower;
    }
  }

  

  function flowUltimateIntentMultiplierFromFocusSource(focusSource) {
    const magnitude = resourceMagnitude(focusSource, "1e12");
    return minBN("1e7", pow(add(ONE, magnitude), 14));
  }

  function flowUltimateIntentMultiplier() {
    return flowUltimateIntentMultiplierFromFocusSource(focusPowerPerSecond());
  }

  function supernaturalFireMultiplierFromFocusSource(focusSource) {
    const actualSource = maxBN(ZERO, focusSource);
    return pow(add(ONE, actualSource), STAR_ENHANCEMENT_CONFIG.supernaturalFire.exponent);
  }

  function powerMultiplierWithoutSupernaturalFire(){return snapshotMemo("powerMultiplierWithoutSupernaturalFire",powerMultiplierWithoutSupernaturalFireUncached);}
  function powerMultiplierWithoutSupernaturalFireUncached() {
    return WIS.Core.Effects.regionMultiplier('power',state,'supernaturalFire');
  }

  function focusPowerGainStages(regionMultiplier = powerMultiplier()) {
    const sourceLayer = challengeAdjustedPowerSource(focusPowerPerSecond(), "focus");
    const afterRegion = preSoftcapPowerGainFromSources([sourceLayer], regionMultiplier);
    const evaluationPower = snapshotMemo('focusEvaluationPower',()=>resourceSoftcapIntegrationEvaluationAmount(state.power));
    const afterNormalSoftcap = applyResourceSoftcapSettlement(afterRegion, evaluationPower);
    const afterGoogolPenalty = WIS.Core.Penalties.applyGoogolPenalty(
      "power",
      evaluationPower,
      afterNormalSoftcap,
      state
    );
    return Object.freeze({
      sourceLayer,
      afterRegion,
      afterNormalSoftcap,
      afterGoogolPenalty,
      evaluationPower
    });
  }

  function focusPowerGainStagesWithoutSupernaturalFire() {
    return focusPowerGainStages(powerMultiplierWithoutSupernaturalFire());
  }

  function supernaturalFirePowerMultiplier() {
    if (!state.supernaturalFirePurchased) return 1;
    const focusBaseGain = focusPowerGainStagesWithoutSupernaturalFire().afterGoogolPenalty;
    return supernaturalFireMultiplierFromFocusSource(focusBaseGain);
  }

  function completedChallengeLayers() {
    return WIS.Meta.Challenges?.totalCompletionCount?.(state) || 0;
  }

  function upgradePreview(id, current = runtime.getState()) {
    if (current === runtime.state) current = runtime.getState();
    const flags = { planetWill: "planetWillPurchased", starShatter: "starShatterPurchased",
      starSpirit: "starSpiritPurchased", stellarTreasureSeeking: "stellarTreasureSeekingPurchased",
      supernaturalFire: "supernaturalFirePurchased" };
    const flag = flags[id];
    if (!flag) throw Error(`未知强化预览：${id}`);
    const purchased = current[flag] === true;
    let candidate = current;
    if (!purchased) {
      candidate = WIS.Core.State.shallowBranch(current);
      const system = current.powerSystem;
      candidate.powerSystem = { ...system, systems: { ...system.systems, scale: {
        ...system.systems.scale, upgrades: { ...system.systems.scale.upgrades, [flag]: true }
      } } };
    }
    return runtime.withEvaluationState(candidate, () => {
      const layers = completedChallengeLayers();
      const values = {
        planetWill: planetWillElementalizationMultiplier,
        starShatter: starShatterRockMultiplier,
        starSpirit: () => pow(STAR_ENHANCEMENT_CONFIG.starSpirit.perChallengeMultiplier, layers),
        stellarTreasureSeeking: () => BN(STAR_ENHANCEMENT_CONFIG.stellarTreasureSeeking.progressMultiplier),
        supernaturalFire: supernaturalFirePowerMultiplier
      };
      return { purchased, layers, value: candidate.powerSystem.active === "scale" ? BN(huntian(10,values[id](),1,candidate)) : ONE };
    });
  }

  function treasureChanceMultiplier(source = state) {
    const starSpiritMultiplier = source.starSpiritPurchased
      ? pow(STAR_ENHANCEMENT_CONFIG.starSpirit.perChallengeMultiplier, completedChallengeLayers())
      : ONE;
    const seeking = source.stellarTreasureSeekingPurchased ? huntian(11,STAR_ENHANCEMENT_CONFIG.stellarTreasureSeeking.progressMultiplier,1,source) : 1;
    const base=mul(huntian(10,starSpiritMultiplier,1,source),seeking);
    return source.cultivation?.systems?.science?.reality?mul(base,WIS.Cultivation.RealityModel.globalProgress(source)):base;
  }

  function treasureAwardMultiplier(source = state) {
    return source.stellarSeaGiftPurchased ? 2 : 1;
  }

  function fiveSpiritStoneCount() {
    return sourceImprintCount("fiveSpiritStone");
  }

  function fiveSpiritStoneChance(count = fiveSpiritStoneCount()) {
    const config = SCALE_TREASURE_CONFIG.fiveSpiritStone;
    return decayingChance(config.baseChance, config.chanceDecay, count, treasureChanceMultiplier());
  }

  function stoneSource(target,exponent,base){
    const count=WIS.Meta.Treasures.quantity(runtime.getState(),'fiveSpiritStone');
    return rateValue('fiveSpiritStone:'+target,[count,exponent,base],()=>
      WIS.Core.Amount.scale(WIS.Core.AmountFormulas.powerOnePlusMinusOne(count,exponent),base));
  }
  function fiveSpiritStoneJSource() {
    const config = SCALE_TREASURE_CONFIG.fiveSpiritStone;
    if(WIS.Core.Amount?.enabled())return stoneSource('joules',config.joulesExponent,config.joulesBase);
    return mul(config.joulesBase, sub(pow(add(fiveSpiritStoneCount(), ONE), config.joulesExponent), ONE));
  }

  function fiveSpiritStonePowerSource() {
    const config = SCALE_TREASURE_CONFIG.fiveSpiritStone;
    if(WIS.Core.Amount?.enabled())return stoneSource('power',config.powerExponent,config.powerBase);
    return mul(config.powerBase, sub(pow(add(fiveSpiritStoneCount(), ONE), config.powerExponent), ONE));
  }

  function rollFiveSpiritStoneAttempts(attempts, silent = false, { availabilityConfirmed = false } = {}) {
    const gained = rollDynamicAttempts(
      attempts,
      () => availabilityConfirmed || (state.fiveSpiritStonePurchased && gt(ultimateIntentPowerSource(), ZERO)),
      fiveSpiritStoneChance,
      () => { WIS.Meta.Treasures.add(state, "fiveSpiritStone"); },
      {
        probabilityAtOffset: (offset) => fiveSpiritStoneChance(add(fiveSpiritStoneCount(), offset)),
        decayRatio: SCALE_TREASURE_CONFIG.fiveSpiritStone.chanceDecay,
        treasureKey: "fiveSpiritStone",
        awardMany: (count) => WIS.Meta.Treasures.add(state, "fiveSpiritStone", count)
      }
    );
    if (!silent && gt(gained, ZERO)) showNotice(`获得永久宝物：五灵石 +${gained}`);
    return gained;
  }

  function ultimateIntentPowerSource(){return snapshotMemo("ultimateIntentPowerSource",ultimateIntentPowerSourceUncached);}
  function ultimateIntentPowerSourceUncached() {
    if (!state.ultimateIntentPurchased) return ZERO;
    const base = huntian(8,mul("1e12", pow(div(maxBN(ZERO, focusPowerPerSecond()), "1e12"), 1.4)),0);
    return calculateSourceGain({
      base,
      multipliers: WIS.Core.Effects.values("ultimateIntent", "sourceMultiplier", state),
      exponents: WIS.Core.Effects.values("ultimateIntent", "sourceExponent", state)
    });
  }

  function activePowerSourceChallengeExponent(sourceId) {
    const challengeKey = state.activeChallenge;
    if (challengeKey !== "completeRealm" && challengeKey !== "moonless") return 1;
    if (challengeKey === "completeRealm" && sourceId === "ultimateIntent") return 1;
    if (challengeKey === "moonless" && sourceId === "rock") return 1;
    const challenge = CHALLENGE_DEFINITIONS[challengeKey];
    return challenge.sourceExponents?.[
      Math.min(challengeCompletionCount(challengeKey), challenge.sourceExponents.length - 1)
    ] ?? 1;
  }

  function challengeAdjustedPowerSource(source, sourceId) {
    const safeSource = maxBN(ZERO, source);
    const exponent = activePowerSourceChallengeExponent(sourceId);
    return exponent >= 1
      ? safeSource
      : sub(pow(add(ONE, safeSource), exponent), ONE);
  }

  function preSoftcapPowerGainFromSources(sourceGains, regionMultiplier = powerMultiplier()) {
    const regionGain = calculateRegionGain(sourceGains, {
      multipliers: [regionMultiplier],
      exponents: [powerGainExponent()]
    });
    const declined = applyGainExponent(regionGain, celestialDeclineExponent());
    const applyTimeLaw = WIS.Cultivation?.ImmortalLogic?.applyDaoTimeLaw;
    return typeof applyTimeLaw === "function" ? applyTimeLaw(declined) : declined;
  }

  function finalPowerGainFromSources(sourceGains, regionMultiplier = powerMultiplier()) {
    return applyResourceSoftcapEffectiveRate(
      preSoftcapPowerGainFromSources(sourceGains, regionMultiplier),
      state.power
    );
  }

  function blackHoleGainLossDetails() {
    const Challenges = WIS.Meta.Challenges;
    if (state.activeChallenge !== "blackHole" || !Challenges?.blackHoleLimitExponent) {
      return {
        joulesBefore: ZERO, joulesAfter: ZERO, powerBefore: ZERO, powerAfter: ZERO,
        joulesLossOrders: ZERO, powerLossOrders: ZERO, lossOrders: ZERO,
        requirementMultiplier: ONE
      };
    }
    const jLimit = Challenges.blackHoleLimitExponent(state, "joules");
    const powerLimit = Challenges.blackHoleLimitExponent(state, "power");
    const jExponent = WIS.Core.Effects.product("joules", "regionExponent", state);
    const powerExponent = WIS.Core.Effects.product("power", "regionExponent", state);
    const jExponentBefore = gt(jLimit, ZERO) ? div(jExponent, jLimit) : jExponent;
    const powerExponentBefore = gt(powerLimit, ZERO) ? div(powerExponent, powerLimit) : powerExponent;
    const jSources = jSourceGains();
    const powerSources = currentAutomaticPowerSourceGains();
    const joulesBefore = calculateRegionGain(jSources, {
      multipliers: [jMultiplier()], exponents: [jExponentBefore]
    });
    const joulesAfter = calculateRegionGain(jSources, {
      multipliers: [jMultiplier()], exponents: [jExponent]
    });
    const currentPowerMultiplier = powerMultiplier();
    const powerBefore = calculateRegionGain(powerSources, {
      multipliers: [currentPowerMultiplier], exponents: [powerExponentBefore]
    });
    const powerAfter = calculateRegionGain(powerSources, {
      multipliers: [currentPowerMultiplier], exponents: [powerExponent]
    });
    const joulesLossOrders = Challenges.blackHoleLossOrders(joulesBefore, joulesAfter);
    const powerLossOrders = Challenges.blackHoleLossOrders(powerBefore, powerAfter);
    const lossOrders = maxBN(joulesLossOrders, powerLossOrders);
    return {
      joulesBefore, joulesAfter, powerBefore, powerAfter,
      joulesLossOrders, powerLossOrders, lossOrders,
      requirementMultiplier: Challenges.blackHoleRequirementMultiplierFromLoss(lossOrders)
    };
  }

  function mindDivisionCost() {
    return MIND_DIVISION_COSTS[state.mindDivisionLevel] ?? 0;
  }

  function manualScaleUpgradeHistory() {
    return state.powerSystem.systems.scale.history.manualUpgrades;
  }

  function hasManuallyUpgradedScale(key) {
    return manualScaleUpgradeHistory()[key] === true;
  }

  function autoUpgradeEnhancements() {
    if (state.powerSystem.active !== "scale") return 0;
    const upgradeAutomationActive = state.scaleUpgradeAutomationEnabled && hasAchievement("scale6");
    const fitnessAutomationActive = state.scaleFitnessAutomationEnabled && hasAchievement("trueScale7");
    const rockAutomationActive = state.scaleRockAutomationEnabled && hasAchievement("trueScale7");
    if (!upgradeAutomationActive && !fitnessAutomationActive && !rockAutomationActive) return 0;
    const candidates = [
      { historyKey: "gymPurchased", cost: () => GYM_COST, available: () => upgradesUnlocked() && !state.gymPurchased, apply: () => { state.gymPurchased = true; } },
      { historyKey: "exercisePurchased", cost: () => EXERCISE_COST, available: () => upgradesUnlocked() && !state.exercisePurchased, apply: () => { state.exercisePurchased = true; } },
      { historyKey: "focusPurchased", cost: () => FOCUS_COST, available: () => state.brickUnlocked && !state.focusPurchased, apply: () => { state.focusPurchased = true; } },
      { historyKey: "transcendentPurchased", cost: () => TRANSCENDENT_COST, available: () => state.brickUnlocked && !state.transcendentPurchased, apply: () => { state.transcendentPurchased = true; } },
      { historyKey: "breathingMethodPurchased", cost: () => BREATHING_METHOD_COST, available: () => state.brickUnlocked && !state.breathingMethodPurchased, apply: () => { state.breathingMethodPurchased = true; } },
      { historyKey: "extremeExercisePurchased", cost: () => EXTREME_EXERCISE_COST, available: () => state.brickUnlocked && !state.extremeExercisePurchased, apply: () => { state.extremeExercisePurchased = true; } },
      { historyKey: "naturalStrengthPurchased", cost: () => NATURAL_STRENGTH_COST, available: () => state.wallUnlocked && !state.naturalStrengthPurchased, apply: () => { state.naturalStrengthPurchased = true; } },
      { historyKey: "waterPurchased", cost: () => WATER_COST, available: () => state.wallUnlocked && !state.waterPurchased, apply: () => { state.waterPurchased = true; } },
      { historyKey: "ghostBrainPurchased", cost: () => GHOST_BRAIN_COST, available: () => state.wallUnlocked && !state.ghostBrainPurchased, apply: () => { state.ghostBrainPurchased = true; } },
      { historyKey: "mentalPowerPurchased", cost: () => MENTAL_POWER_COST, available: () => state.wallUnlocked && !state.mentalPowerPurchased, apply: () => { state.mentalPowerPurchased = true; } },
      { historyKey: "lifePowerPurchased", cost: () => LIFE_POWER_COST, available: () => state.wallUnlocked && !state.lifePowerPurchased, apply: () => { state.lifePowerPurchased = true; } },
      { historyKey: "myStylePurchased", cost: () => MY_STYLE_COST, available: () => state.highestScaleIndex >= 3 && !state.myStylePurchased, apply: () => { state.myStylePurchased = true; } },
      { historyKey: "intuitionPurchased", cost: () => INTUITION_COST, available: () => state.highestScaleIndex >= 3 && !state.intuitionPurchased, apply: () => { state.intuitionPurchased = true; } },
      { historyKey: "ghostBackPurchased", cost: () => GHOST_BACK_COST, available: () => state.highestScaleIndex >= 3 && !state.ghostBackPurchased, apply: () => { state.ghostBackPurchased = true; } },
      { historyKey: "sonicMovementPurchased", cost: () => SONIC_MOVEMENT_COST, available: () => state.highestScaleIndex >= 3 && !state.sonicMovementPurchased, apply: () => { state.sonicMovementPurchased = true; } },
      { historyKey: "carbonLimitPurchased", cost: () => CARBON_LIMIT_COST, available: () => state.highestScaleIndex >= 3 && !state.carbonLimitPurchased, apply: () => { state.carbonLimitPurchased = true; } },
      { historyKey: "killingIntentPurchased", cost: () => KILLING_INTENT_COST, available: () => state.highestScaleIndex >= 3 && !state.killingIntentPurchased, apply: () => { state.killingIntentPurchased = true; } },
      { historyKey: "rockStrikePurchased", cost: () => ROCK_STRIKE_COST, available: () => state.highestScaleIndex >= 4 && !state.rockStrikePurchased, apply: () => { state.rockStrikePurchased = true; } },
      { historyKey: "highSpeedMetabolismPurchased", cost: () => HIGH_SPEED_METABOLISM_COST, available: () => state.highestScaleIndex >= 4 && !state.highSpeedMetabolismPurchased, apply: () => { state.highSpeedMetabolismPurchased = true; } },
      { historyKey: "enduranceEnhancementPurchased", cost: () => ENDURANCE_ENHANCEMENT_COST, available: () => state.highestScaleIndex >= 4 && !state.enduranceEnhancementPurchased, apply: () => { state.enduranceEnhancementPurchased = true; } },
      { historyKey: "bulletTimePurchased", cost: () => BULLET_TIME_COST, available: () => state.highestScaleIndex >= 4 && !state.bulletTimePurchased, apply: () => { state.bulletTimePurchased = true; } },
      { historyKey: "dynamicFocusPurchased", cost: () => DYNAMIC_FOCUS_COST, available: () => state.highestScaleIndex >= 4 && !state.dynamicFocusPurchased, apply: () => { state.dynamicFocusPurchased = true; } },
      { historyKey: "superPerceptionPurchased", cost: () => SUPER_PERCEPTION_COST, available: () => state.highestScaleIndex >= 5 && !state.superPerceptionPurchased, apply: () => { state.superPerceptionPurchased = true; } },
      { historyKey: "invulnerablePurchased", cost: () => INVULNERABLE_COST, available: () => state.highestScaleIndex >= 5 && !state.invulnerablePurchased, apply: () => { state.invulnerablePurchased = true; } },
      { historyKey: "regenerationPurchased", cost: () => REGENERATION_COST, available: () => state.highestScaleIndex >= 5 && !state.regenerationPurchased, apply: () => { state.regenerationPurchased = true; } },
      { historyKey: "superpowerPurchased", cost: () => SUPERPOWER_COST, available: () => state.highestScaleIndex >= 5 && !state.superpowerPurchased, apply: () => { state.superpowerPurchased = true; } },
      { historyKey: "superSpeedThinkingPurchased", cost: () => SUPER_SPEED_THINKING_COST, available: () => state.highestScaleIndex >= 5 && !state.superSpeedThinkingPurchased, apply: () => { state.superSpeedThinkingPurchased = true; } },
      { historyKey: "mountainCollapsePurchased", cost: () => MOUNTAIN_COLLAPSE_COST, available: () => state.highestScaleIndex >= 5 && !state.mountainCollapsePurchased, apply: () => { state.mountainCollapsePurchased = true; } },
      { historyKey: "mindDivisionLevel", cost: mindDivisionCost, available: () => state.highestScaleIndex >= 6 && state.focusPurchased && state.mindDivisionLevel < 3, apply: () => { state.mindDivisionLevel += 1; } },
      { historyKey: "hyperRegenerationPurchased", cost: () => HYPER_REGENERATION_COST, available: () => state.highestScaleIndex >= 6 && state.regenerationPurchased && !state.hyperRegenerationPurchased, apply: () => { state.hyperRegenerationPurchased = true; } },
      { historyKey: "mentalDomainPurchased", cost: () => MENTAL_DOMAIN_COST, available: () => state.highestScaleIndex >= 6 && state.ghostBrainPurchased && !state.mentalDomainPurchased, apply: () => { state.mentalDomainPurchased = true; } },
      { historyKey: "earthSplitPurchased", cost: () => EARTH_SPLIT_COST, available: () => state.highestScaleIndex >= 6 && state.mountainCollapsePurchased && !state.earthSplitPurchased, apply: () => { state.earthSplitPurchased = true; } },
      { historyKey: "godspeedPurchased", cost: () => GODSPEED_COST, available: () => state.highestScaleIndex >= 6 && state.sonicMovementPurchased && !state.godspeedPurchased, apply: () => { state.godspeedPurchased = true; } },
      { historyKey: "superpowerEvolutionPurchased", cost: () => SUPERPOWER_EVOLUTION_COST, available: () => state.highestScaleIndex >= 6 && state.superpowerPurchased && !state.superpowerEvolutionPurchased, apply: () => { state.superpowerEvolutionPurchased = true; } },
      { historyKey: "subtlePurchased", cost: () => SUBTLE_COST, available: () => state.highestScaleIndex >= 6 && state.focusPurchased && !state.subtlePurchased, apply: () => { state.subtlePurchased = true; } },
      { historyKey: "skySplitPurchased", cost: () => SKY_SPLIT_COST, available: () => state.highestScaleIndex >= 6 && state.mentalDomainPurchased && !state.skySplitPurchased, apply: () => { state.skySplitPurchased = true; } },
      { historyKey: "biologicalQuantificationPurchased", cost: () => BIOLOGICAL_QUANTIFICATION_COST, available: () => state.highestScaleIndex >= 7 && !state.biologicalQuantificationPurchased, apply: () => { state.biologicalQuantificationPurchased = true; } },
      { historyKey: "ghostManTransformationPurchased", cost: () => GHOST_MAN_TRANSFORMATION_COST, available: () => state.highestScaleIndex >= 7 && !state.ghostManTransformationPurchased, apply: () => { state.ghostManTransformationPurchased = true; } },
      { historyKey: "destroyCountryPurchased", cost: () => DESTROY_COUNTRY_COST, available: () => state.highestScaleIndex >= 7 && !state.destroyCountryPurchased, apply: () => { state.destroyCountryPurchased = true; } },
      { historyKey: "humanGhostTransformationPurchased", cost: () => HUMAN_GHOST_TRANSFORMATION_COST, available: () => state.highestScaleIndex >= 7 && !state.humanGhostTransformationPurchased, apply: () => { state.humanGhostTransformationPurchased = true; } },
      { historyKey: "killingIntentSubstancePurchased", cost: () => KILLING_INTENT_SUBSTANCE_COST, available: () => state.highestScaleIndex >= 7 && !state.killingIntentSubstancePurchased, apply: () => { state.killingIntentSubstancePurchased = true; } },
      { historyKey: "energyCyclePurchased", cost: () => ENERGY_CYCLE_COST, available: () => state.highestScaleIndex >= 7 && !state.energyCyclePurchased, apply: () => { state.energyCyclePurchased = true; } },
      { historyKey: "mountainShatterPurchased", cost: () => MOUNTAIN_SHATTER_COST, available: () => state.highestScaleIndex >= 7 && !state.mountainShatterPurchased, apply: () => { state.mountainShatterPurchased = true; } },
      { historyKey: "bioenergyPurchased", cost: () => BIOENERGY_COST, available: () => state.highestScaleIndex >= 7 && !state.bioenergyPurchased, apply: () => { state.bioenergyPurchased = true; } },
      { historyKey: "elementalizationPurchased", cost: () => ELEMENTALIZATION_COST, available: () => state.highestScaleIndex >= 8 && !state.elementalizationPurchased, apply: () => { state.elementalizationPurchased = true; } },
      { historyKey: "killingIntentPerceptionPurchased", cost: () => KILLING_INTENT_PERCEPTION_COST, available: () => state.highestScaleIndex >= 8 && !state.killingIntentPerceptionPurchased, apply: () => { state.killingIntentPerceptionPurchased = true; } },
      { historyKey: "killingIntentWavePurchased", cost: () => KILLING_INTENT_WAVE_COST, available: () => state.highestScaleIndex >= 8 && !state.killingIntentWavePurchased, apply: () => { state.killingIntentWavePurchased = true; } },
      { historyKey: "ultimateIntentPurchased", cost: () => ULTIMATE_INTENT_COST, available: () => state.highestScaleIndex >= 8 && !state.ultimateIntentPurchased, apply: () => { state.ultimateIntentPurchased = true; } },
      { historyKey: "brainDomainDevelopmentPurchased", cost: () => BRAIN_DOMAIN_DEVELOPMENT_COST, available: () => state.highestScaleIndex >= 8 && !state.brainDomainDevelopmentPurchased, apply: () => { state.brainDomainDevelopmentPurchased = true; } },
      { historyKey: "continentSplitPurchased", cost: () => CONTINENT_SPLIT_COST, available: () => state.highestScaleIndex >= 8 && !state.continentSplitPurchased, apply: () => { state.continentSplitPurchased = true; } },
      { historyKey: "continentCollapsePurchased", cost: () => CONTINENT_COLLAPSE_COST, available: () => state.highestScaleIndex >= 8 && !state.continentCollapsePurchased, apply: () => { state.continentCollapsePurchased = true; } },
      { historyKey: "waveEyePurchased", cost: () => WAVE_EYE_COST, available: () => state.highestScaleIndex >= 9 && !state.waveEyePurchased, apply: () => { state.waveEyePurchased = true; } },
      { historyKey: "elementalAwakeningPurchased", cost: () => ELEMENTAL_AWAKENING_COST, available: () => state.highestScaleIndex >= 9 && !state.elementalAwakeningPurchased, apply: () => { state.elementalAwakeningPurchased = true; } },
      { historyKey: "moonfallPurchased", cost: () => MOONFALL_COST, available: () => state.highestScaleIndex >= 9 && !state.moonfallPurchased, apply: () => { state.moonfallPurchased = true; } },
      { historyKey: "flowStatePurchased", cost: () => FLOW_STATE_COST, available: () => state.highestScaleIndex >= 9 && !state.flowStatePurchased, apply: () => { state.flowStatePurchased = true; } },
      { historyKey: "selfhoodPurchased", cost: () => SELFHOOD_COST, available: () => state.highestScaleIndex >= 9 && !state.selfhoodPurchased, apply: () => { state.selfhoodPurchased = true; } },
      { historyKey: "freedomPurchased", cost: () => FREEDOM_COST, available: () => state.highestScaleIndex >= 9 && !state.freedomPurchased, apply: () => { state.freedomPurchased = true; } },
      { historyKey: "chicxulubMeteoritePurchased", cost: () => CHICXULUB_METEORITE_COST, available: () => state.highestScaleIndex >= 9 && !state.chicxulubMeteoritePurchased, apply: () => { state.chicxulubMeteoritePurchased = true; } },
      // 行动候选放在强化候选之后；稳定排序保证相同消耗时强化优先。
      { cost: runningCost, available: () => fitnessAutomationActive && upgradesUnlocked() && state.runningLevel < fitnessLevelCap(), apply: () => { state.runningLevel += 1; }, buyMax: (ceiling) => buyMaxPowerLevels("runningLevel", fitnessLevelCap(), runningCost, ceiling) },
      { cost: rockCost, available: () => rockAutomationActive && state.wallUnlocked && state.rockLevel < rockLevelCap(), apply: () => { state.rockLevel += 1; }, buyMax: (ceiling) => buyMaxPowerLevels("rockLevel", rockLevelCap(), rockCost, ceiling) }
    ];
    const starEnhancementCandidates = [
      { historyKey: "planetWillPurchased", cost: () => PLANET_WILL_COST, available: () => state.highestScaleIndex >= 10 && !state.planetWillPurchased, apply: () => { state.planetWillPurchased = true; } },
      { historyKey: "starSpiritPurchased", cost: () => STAR_SPIRIT_COST, available: () => state.highestScaleIndex >= 10 && !state.starSpiritPurchased, apply: () => { state.starSpiritPurchased = true; } },
      { historyKey: "starShatterPurchased", cost: () => STAR_SHATTER_COST, available: () => state.highestScaleIndex >= 10 && !state.starShatterPurchased, apply: () => { state.starShatterPurchased = true; } },
      { historyKey: "spaceQuakePurchased", cost: () => SPACE_QUAKE_COST, available: () => state.highestScaleIndex >= 10 && !state.spaceQuakePurchased, apply: () => { state.spaceQuakePurchased = true; } },
      { historyKey: "selflessPurchased", cost: () => SELFLESS_COST, available: () => state.highestScaleIndex >= 10 && !state.selflessPurchased, apply: () => { state.selflessPurchased = true; } },
      { historyKey: "supernaturalFirePurchased", cost: () => SUPERNATURAL_FIRE_COST, available: () => state.highestScaleIndex >= 10 && !state.supernaturalFirePurchased, apply: () => { state.supernaturalFirePurchased = true; } },
      { historyKey: "fiveSpiritStonePurchased", cost: () => FIVE_SPIRIT_STONE_COST, available: () => state.highestScaleIndex >= 10 && !state.fiveSpiritStonePurchased, apply: () => { state.fiveSpiritStonePurchased = true; } }
      ,{ historyKey: "selfSuppressionPurchased", cost: () => SELF_SUPPRESSION_COST, available: () => state.highestScaleIndex >= 10 && !state.selfSuppressionPurchased, apply: () => { state.selfSuppressionPurchased = true; } }
      ,{ historyKey: "stellarFurnacePurchased", cost: () => STELLAR_FURNACE_COST, available: () => state.highestScaleIndex >= 11 && !state.stellarFurnacePurchased, apply: () => { state.stellarFurnacePurchased = true; } }
      ,{ historyKey: "stellarTreasureSeekingPurchased", cost: () => STELLAR_TREASURE_SEEKING_COST, available: () => state.highestScaleIndex >= 11 && !state.stellarTreasureSeekingPurchased, apply: () => { state.stellarTreasureSeekingPurchased = true; } }
      ,{ historyKey: "gravitationalCollapsePurchased", cost: () => GRAVITATIONAL_COLLAPSE_COST, available: () => state.highestScaleIndex >= 11 && !state.gravitationalCollapsePurchased, apply: () => { state.gravitationalCollapsePurchased = true; } }
      ,{ historyKey: "galacticReturnPurchased", cost: () => GALACTIC_RETURN_COST, available: () => state.highestScaleIndex >= 12 && !state.galacticReturnPurchased, apply: () => { state.galacticReturnPurchased = true; } }
      ,{ historyKey: "stellarSeaGiftPurchased", cost: () => STELLAR_SEA_GIFT_COST, available: () => state.highestScaleIndex >= 12 && !state.stellarSeaGiftPurchased, apply: () => { state.stellarSeaGiftPurchased = true; } }
      ,{ historyKey: "stellarResonancePurchased", cost: () => STELLAR_RESONANCE_COST, available: () => state.highestScaleIndex >= 12 && !state.stellarResonancePurchased, apply: () => { state.stellarResonancePurchased = true; } }
      ,{ historyKey: "greatAttractorPurchased", cost: () => GREAT_ATTRACTOR_COST, available: () => state.highestScaleIndex >= 13 && !state.greatAttractorPurchased, apply: () => { state.greatAttractorPurchased = true; } }
      ,{ historyKey: "largeScaleAdaptationPurchased", cost: () => LARGE_SCALE_ADAPTATION_COST, available: () => state.highestScaleIndex >= 13 && !state.largeScaleAdaptationPurchased, apply: () => { state.largeScaleAdaptationPurchased = true; } }
      ,{ historyKey: "superclusterCollapsePurchased", cost: () => SUPERCLUSTER_COLLAPSE_COST, available: () => state.highestScaleIndex >= 13 && !state.superclusterCollapsePurchased, apply: () => { state.superclusterCollapsePurchased = true; } }
      ,{ historyKey: "cosmicWebPurchased", cost: () => COSMIC_WEB_COST, available: () => state.highestScaleIndex >= 14 && !state.cosmicWebPurchased, apply: () => { state.cosmicWebPurchased = true; } }
      ,{ historyKey: "scaleUnificationPurchased", cost: () => SCALE_UNIFICATION_COST, available: () => state.highestScaleIndex >= 14 && !state.scaleUnificationPurchased, apply: () => { state.scaleUnificationPurchased = true; } }
      ,{ historyKey: "spacetimeFrameworkPurchased", cost: () => SPACETIME_FRAMEWORK_COST, available: () => state.highestScaleIndex >= 14 && !state.spacetimeFrameworkPurchased, apply: () => { state.spacetimeFrameworkPurchased = true; } }
    ];
    [...candidates, ...starEnhancementCandidates].forEach((candidate) => {
      if (!candidate.historyKey) return;
      const available = candidate.available;
      candidate.available = () => upgradeAutomationActive && hasManuallyUpgradedScale(candidate.historyKey) && available();
    });
    if (WIS.Simulation.FixedSegment?.collectCandidates?.("scale",
      [...candidates, ...starEnhancementCandidates], "power", 32)) return 0;
    const audit = WIS.Simulation?.FastForward?.auditCandidates;
    if (audit) { audit.push(...[...candidates,...starEnhancementCandidates].map((c, index) => {
      const available = c.available();
      return {kind: 'scale', id: c.historyKey || `action-${index}`, available,
        resourceKey: 'power', cost: available ? c.cost() : null};
    })); return 0; }
    let purchases = 0;
    let purchaseOperations = 0;
    const maximumPurchaseOperations = 32;
    while (purchaseOperations < maximumPurchaseOperations) {
      const purchased = purchaseCheapestAvailable(candidates) || purchaseCheapestAvailable(starEnhancementCandidates, "power");
      if (!purchased) break;
      purchases += purchased;
      purchaseOperations += 1;
    }
    return purchases;
  }

  function achievementJBonus() {
    const count = WIS.Meta.Achievements?.completedCountForJ;
    if (count) return count() * 0.1;
    const achievements = achievementStates();
    if (!achievements.brick) return 0;
    return Object.values(achievements).filter(Boolean).length * 0.1;
  }

  function train(manualClick = false) {
    if(!WIS.Core.Amount?.enabled())return performTrain(manualClick);
    runtime.assertMutable();const original=runtime.getState(),draft=WIS.Core.State.createDraft(original);
    return runtime.atomic(()=>{
      const result=runtime.withState(draft.state,()=>withScaleState(runtime.state,()=>performTrain(manualClick)));
      const next=draft.finish();for(const key of ['core','powerSystem','cultivation','meta'])original[key]=next[key];
      WIS.Core.Effects.invalidate();return result;
    });
  }
  function createTrainingActionWork(original=runtime.getState(),manualClick=false,{worker=false}={}) {
    const S=WIS.Core.State,R=runtime,C=WIS.Core.CertifiedRankMath;
    if(!WIS.Core.Amount?.enabled())throw Object.assign(Error('完整锻炼模型未启用'),{code:'amount-model-disabled'});
    const snapshot=S.cloneForSimulation(original);
    let gain=null,effects=WIS.Core.Effects.createFrozenScope(snapshot);
    const action=R.createManualAction(original,'锻炼',{prepare,install,release,staleCode:'rank-work-stale'});
    const isCurrent=action.valid;
    const local=()=>C.createWork(()=>R.withState(snapshot,()=>effects.run(()=>({gain:conversionGainQuantity()}))),{isCurrent});
    const math=worker&&WIS.Simulation.MathWorker
      ?WIS.Simulation.MathWorker.createWork('training-gain',snapshot,{}, {local,isCurrent}):local();

    function prepare(deadline,options) {
      const next=math.advance({deadline,maximumOperations:256,...options});
      if(next.done){
        gain=math.result().gain;
        if(!WIS.Core.Amount.isAmount(gain))throw Error('锻炼计算结果无效');
        effects.cancel();
        effects=null;
      }
      return next;
    }
    function install() {
      const candidate=S.cloneForSimulation(original);
      const result=R.withState(candidate,()=>performTrain(manualClick,gain));
      R.setState(candidate);
      return result;
    }
    function release() {
      gain=null;
      math.cancel();
      effects?.cancel();
    }
    return Object.freeze({...action,waiting:()=>math.waiting?.()===true,onReady:fn=>math.onReady?.(fn)});
  }
  function trainingCanRetainJ(s){
    return WIS.Core.ResourcePrecision?.active()&&!WIS.Cultivation.Science?.active(s)&&
      !WIS.Cultivation.Martial.hasCoreGainRewards(s)&&
      !WIS.Cultivation.Martial.essenceUnlocked(s,'phoenixEssence');
  }
  function performTrain(manualClick = false,preparedGain=null) {
    if(WIS.Cultivation.ScienceReplay?.isolated(state))return;
    const whole=WIS.Core.Amount?.enabled(),gained=preparedGain??(whole?conversionGainQuantity():conversionGain());
    if(whole?WIS.Core.Amount.compare(gained,1)<0:lt(gained,ONE)){
      if(!manualClick)return;
      showNotice('本次锻炼不足 1 战力，已保留 J');
      // Headless sessions do not publish UI effects. Only return the reason
      // from cooperative work after the formal comparison, never from a quote.
      return preparedGain?'training-below-minimum':undefined;
    }
    const precision=WIS.Core.ResourcePrecision;
    // Science training and imprints have independent rewards. A pure
    // conversion, however, must increase stored power before consuming J.
    if(trainingCanRetainJ(state)){
      const current=WIS.Core.Resources.readExact('core.power',state);
      if(WIS.Core.Amount.compare(precision.increase(current,gained),0)===0){
        // A single-training milestone does not post income or spend J.
        if(WIS.Meta.Achievements.recordProtectedTraining(gained)){
          saveState();
          render();
        }
        if(manualClick)showNotice('本次锻炼不足以增加战力，已保留 J');
        return manualClick&&preparedGain?'training-no-increase':undefined;
      }
    }

    const previousAchievements = achievementStates();
    WIS.Cultivation.Science?.train(state,gained);
    WIS.Core.Resources.consumeJoules(state);
    const pool=whole&&WIS.Core.IncomePool;
    const opening=pool&&pool.opening(state.core.resources,'power');
    if(whole)WIS.Core.Resources.creditExact('core.power',gained,state);else WIS.Core.Resources.add('power',gained);
    const posted=pool?pool.settled(state.core.resources,'power',opening,gained):gained;
    WIS.Core.State.addStatistic(state,"totalPower",posted);
    WIS.Core.State.addStatistic(state,"lifetimeTotalPower",posted);
    WIS.Core.State.addStatistic(state,"currentRebirthTotalPower",posted);
    // Unpaid production from an earlier action is not part of this attempt.
    WIS.Core.State.maxStatistic(state,"maxSinglePowerGain",gained);
    if(WIS.Cultivation.Martial.essenceUnlocked(state,'phoenixEssence'))
      WIS.Meta.TreasureProgress.advance(state,'phoenixEssence',1);
    updateScaleProgress();
    WIS.Meta.Achievements.recordCurrent();
    saveState();
    render();

    notifyNewAchievements(previousAchievements);
  }

  // A pending click can own a partial time window. Quote through the same
  // predicates as the purchase, without installing a rejected window.
  let inspectingPurchase = false;
  function canPurchaseAt(snapshot, method, args) {
    const name = method === "buyUpgrade" ? upgrades[args?.[0]] : method;
    if (!Object.values(upgrades).includes(name)) return null;
    return runtime.withEvaluationState(snapshot, () => {
      const previous = inspectingPurchase;
      inspectingPurchase = true;
      try { return api[name]() === true; }
      finally { inspectingPurchase = previous; }
    });
  }

  function buyRunning() {
    const cost = runningCost();
    if (!upgradesUnlocked() || state.runningLevel >= fitnessLevelCap() || !WIS.Core.Resources.canAfford("power", cost)) return false;
    if (inspectingPurchase) return true;
    if (!WIS.Core.Resources.spend("power", cost)) return false;
    state.runningLevel += 1;
    saveState();
    render();
  }

  function buyGym() {
    return purchasePowerUpgrade("gymPurchased", GYM_COST, upgradesUnlocked());
  }

  function buyExercise() {
    return purchasePowerUpgrade("exercisePurchased", EXERCISE_COST, upgradesUnlocked());
  }

  function buyTranscendent() {
    return purchasePowerUpgrade("transcendentPurchased", TRANSCENDENT_COST, state.brickUnlocked);
  }

  function buyFocus() {
    return purchasePowerUpgrade("focusPurchased", FOCUS_COST, state.brickUnlocked);
  }

  function buyBreathingMethod() {
    return purchasePowerUpgrade("breathingMethodPurchased", BREATHING_METHOD_COST, state.brickUnlocked);
  }

  function buyExtremeExercise() {
    return purchasePowerUpgrade("extremeExercisePurchased", EXTREME_EXERCISE_COST, state.brickUnlocked);
  }

  function buyRock() {
    const cost = rockCost();
    if (!state.wallUnlocked || state.rockLevel >= rockLevelCap() || !WIS.Core.Resources.canAfford("power", cost)) return false;
    if (inspectingPurchase) return true;
    if (!WIS.Core.Resources.spend("power", cost)) return false;
    state.rockLevel += 1;
    saveState();
    render();
  }

  function buyWater() {
    return purchasePowerUpgrade("waterPurchased", WATER_COST, state.wallUnlocked);
  }

  function buyGhostBrain() {
    return purchasePowerUpgrade("ghostBrainPurchased", GHOST_BRAIN_COST, state.wallUnlocked);
  }

  function buyNaturalStrength() {
    return purchasePowerUpgrade("naturalStrengthPurchased", NATURAL_STRENGTH_COST, state.wallUnlocked);
  }

  function buyMentalPower() {
    return purchasePowerUpgrade("mentalPowerPurchased", MENTAL_POWER_COST, state.wallUnlocked);
  }

  function buyLifePower() {
    return purchasePowerUpgrade("lifePowerPurchased", LIFE_POWER_COST, state.wallUnlocked);
  }

  function buyMyStyle() {
    return purchasePowerUpgrade("myStylePurchased", MY_STYLE_COST, state.highestScaleIndex >= 3);
  }

  function buyIntuition() {
    return purchasePowerUpgrade("intuitionPurchased", INTUITION_COST, state.highestScaleIndex >= 3);
  }

  function buySonicMovement() {
    return purchasePowerUpgrade("sonicMovementPurchased", SONIC_MOVEMENT_COST, state.highestScaleIndex >= 3);
  }

  function buyCarbonLimit() {
    return purchasePowerUpgrade("carbonLimitPurchased", CARBON_LIMIT_COST, state.highestScaleIndex >= 3);
  }

  function buyKillingIntent() {
    return purchasePowerUpgrade("killingIntentPurchased", KILLING_INTENT_COST, state.highestScaleIndex >= 3);
  }

  function buyRockStrike() {
    return purchasePowerUpgrade("rockStrikePurchased", ROCK_STRIKE_COST, state.highestScaleIndex >= 4);
  }

  function buyHighSpeedMetabolism() {
    return purchasePowerUpgrade("highSpeedMetabolismPurchased", HIGH_SPEED_METABOLISM_COST, state.highestScaleIndex >= 4);
  }

  function buyEnduranceEnhancement() {
    return purchasePowerUpgrade("enduranceEnhancementPurchased", ENDURANCE_ENHANCEMENT_COST, state.highestScaleIndex >= 4);
  }

  function buyBulletTime() {
    return purchasePowerUpgrade("bulletTimePurchased", BULLET_TIME_COST, state.highestScaleIndex >= 4);
  }

  function buyDynamicFocus() {
    return purchasePowerUpgrade("dynamicFocusPurchased", DYNAMIC_FOCUS_COST, state.highestScaleIndex >= 4);
  }

  function buySuperPerception() {
    return purchasePowerUpgrade("superPerceptionPurchased", SUPER_PERCEPTION_COST, state.highestScaleIndex >= 5);
  }

  function buyInvulnerable() {
    return purchasePowerUpgrade("invulnerablePurchased", INVULNERABLE_COST, state.highestScaleIndex >= 5);
  }

  function buyRegeneration() {
    return purchasePowerUpgrade("regenerationPurchased", REGENERATION_COST, state.highestScaleIndex >= 5);
  }

  function buySuperpower() {
    return purchasePowerUpgrade("superpowerPurchased", SUPERPOWER_COST, state.highestScaleIndex >= 5);
  }

  function buySuperSpeedThinking() {
    return purchasePowerUpgrade("superSpeedThinkingPurchased", SUPER_SPEED_THINKING_COST, state.highestScaleIndex >= 5);
  }

  function buyMountainCollapse() {
    return purchasePowerUpgrade("mountainCollapsePurchased", MOUNTAIN_COLLAPSE_COST, state.highestScaleIndex >= 5);
  }

  function buyMindDivision() {
    const cost = mindDivisionCost();
    if (state.highestScaleIndex < 6 || !state.focusPurchased || state.mindDivisionLevel >= 3 || !WIS.Core.Resources.canAfford("power", cost)) return;
    if (inspectingPurchase) return true;
    if (!WIS.Core.Resources.spend("power", cost)) return false;
    state.mindDivisionLevel += 1;
    saveState();
    render();
  }

  function purchasePowerUpgrade(stateKey, cost, unlocked) {
    if (!unlocked || state[stateKey]) return;
    if (inspectingPurchase) return WIS.Core.Resources.canAfford("power", cost);
    const paid = WIS.Core.Resources.spendIfAffordable("power", cost);
    if (paid !== true) return paid;
    state[stateKey] = true;
    saveState();
    render();
  }

  function buyPowerOneTime(stateKey, cost, prerequisiteMet = true, requiredScaleIndex = 6) {
    return purchasePowerUpgrade(stateKey, cost, state.highestScaleIndex >= requiredScaleIndex && prerequisiteMet);
  }

  function buyStarPowerOneTime(stateKey, cost, requiredScaleIndex = 10) {
    return buyPowerOneTime(stateKey, cost, true, requiredScaleIndex);
  }

  function buyHyperRegeneration() {
    return buyPowerOneTime("hyperRegenerationPurchased", HYPER_REGENERATION_COST, state.regenerationPurchased);
  }

  function buyMentalDomain() {
    return buyPowerOneTime("mentalDomainPurchased", MENTAL_DOMAIN_COST, state.ghostBrainPurchased);
  }

  function buyEarthSplit() {
    return buyPowerOneTime("earthSplitPurchased", EARTH_SPLIT_COST, state.mountainCollapsePurchased);
  }

  function buyGodspeed() {
    return buyPowerOneTime("godspeedPurchased", GODSPEED_COST, state.sonicMovementPurchased);
  }

  function buySuperpowerEvolution() {
    return buyPowerOneTime("superpowerEvolutionPurchased", SUPERPOWER_EVOLUTION_COST, state.superpowerPurchased);
  }

  function buySubtle() {
    return buyPowerOneTime("subtlePurchased", SUBTLE_COST, state.focusPurchased);
  }

  function buySkySplit() {
    return buyPowerOneTime("skySplitPurchased", SKY_SPLIT_COST, state.mentalDomainPurchased);
  }

  function buyBiologicalQuantification() { return buyPowerOneTime("biologicalQuantificationPurchased", BIOLOGICAL_QUANTIFICATION_COST, true, 7); }
  function buyGhostManTransformation() { return buyPowerOneTime("ghostManTransformationPurchased", GHOST_MAN_TRANSFORMATION_COST, true, 7); }
  function buyDestroyCountry() { return buyPowerOneTime("destroyCountryPurchased", DESTROY_COUNTRY_COST, true, 7); }
  function buyHumanGhostTransformation() { return buyPowerOneTime("humanGhostTransformationPurchased", HUMAN_GHOST_TRANSFORMATION_COST, true, 7); }
  function buyKillingIntentSubstance() { return buyPowerOneTime("killingIntentSubstancePurchased", KILLING_INTENT_SUBSTANCE_COST, true, 7); }
  function buyEnergyCycle() { return buyPowerOneTime("energyCyclePurchased", ENERGY_CYCLE_COST, true, 7); }
  function buyMountainShatter() { return buyPowerOneTime("mountainShatterPurchased", MOUNTAIN_SHATTER_COST, true, 7); }
  function buyBioenergy() { return buyPowerOneTime("bioenergyPurchased", BIOENERGY_COST, true, 7); }
  function buyElementalization() { return buyPowerOneTime("elementalizationPurchased", ELEMENTALIZATION_COST, true, 8); }
  function buyKillingIntentPerception() { return buyPowerOneTime("killingIntentPerceptionPurchased", KILLING_INTENT_PERCEPTION_COST, true, 8); }
  function buyKillingIntentWave() { return buyPowerOneTime("killingIntentWavePurchased", KILLING_INTENT_WAVE_COST, true, 8); }
  function buyUltimateIntent() { return buyPowerOneTime("ultimateIntentPurchased", ULTIMATE_INTENT_COST, true, 8); }
  function buyBrainDomainDevelopment() { return buyPowerOneTime("brainDomainDevelopmentPurchased", BRAIN_DOMAIN_DEVELOPMENT_COST, true, 8); }
  function buyContinentSplit() { return buyPowerOneTime("continentSplitPurchased", CONTINENT_SPLIT_COST, true, 8); }
  function buyContinentCollapse() { return buyPowerOneTime("continentCollapsePurchased", CONTINENT_COLLAPSE_COST, true, 8); }
  function buyWaveEye() { return buyPowerOneTime("waveEyePurchased", WAVE_EYE_COST, true, 9); }
  function buyElementalAwakening() { return buyPowerOneTime("elementalAwakeningPurchased", ELEMENTAL_AWAKENING_COST, true, 9); }
  function buyMoonfall() { return buyPowerOneTime("moonfallPurchased", MOONFALL_COST, true, 9); }
  function buyFlowState() { return buyPowerOneTime("flowStatePurchased", FLOW_STATE_COST, true, 9); }
  function buySelfhood() { return buyPowerOneTime("selfhoodPurchased", SELFHOOD_COST, true, 9); }
  function buyFreedom() { return buyPowerOneTime("freedomPurchased", FREEDOM_COST, true, 9); }
  function buyChicxulubMeteorite() { return buyPowerOneTime("chicxulubMeteoritePurchased", CHICXULUB_METEORITE_COST, true, 9); }
  function buyPlanetWill() { return buyStarPowerOneTime("planetWillPurchased", PLANET_WILL_COST); }
  function buyStarSpirit() { return buyStarPowerOneTime("starSpiritPurchased", STAR_SPIRIT_COST); }
  function buyStarShatter() { return buyStarPowerOneTime("starShatterPurchased", STAR_SHATTER_COST); }
  function buySpaceQuake() { return buyStarPowerOneTime("spaceQuakePurchased", SPACE_QUAKE_COST); }
  function buySelfless() { return buyStarPowerOneTime("selflessPurchased", SELFLESS_COST); }
  function buySupernaturalFire() { return buyStarPowerOneTime("supernaturalFirePurchased", SUPERNATURAL_FIRE_COST); }
  function buyFiveSpiritStone() { return buyStarPowerOneTime("fiveSpiritStonePurchased", FIVE_SPIRIT_STONE_COST); }
  function buySelfSuppression() { return buyStarPowerOneTime("selfSuppressionPurchased", SELF_SUPPRESSION_COST); }
  function buyStellarFurnace() { return buyStarPowerOneTime("stellarFurnacePurchased", STELLAR_FURNACE_COST, 11); }
  function buyStellarTreasureSeeking() { return buyStarPowerOneTime("stellarTreasureSeekingPurchased", STELLAR_TREASURE_SEEKING_COST, 11); }
  function buyGravitationalCollapse() { return buyStarPowerOneTime("gravitationalCollapsePurchased", GRAVITATIONAL_COLLAPSE_COST, 11); }
  function buyGalacticReturn() { return buyStarPowerOneTime("galacticReturnPurchased", GALACTIC_RETURN_COST, 12); }
  function buyStellarSeaGift() { return buyStarPowerOneTime("stellarSeaGiftPurchased", STELLAR_SEA_GIFT_COST, 12); }
  function buyStellarResonance() { return buyStarPowerOneTime("stellarResonancePurchased", STELLAR_RESONANCE_COST, 12); }
  function buyGreatAttractor() { return buyStarPowerOneTime("greatAttractorPurchased", GREAT_ATTRACTOR_COST, 13); }
  function buyLargeScaleAdaptation() { return buyStarPowerOneTime("largeScaleAdaptationPurchased", LARGE_SCALE_ADAPTATION_COST, 13); }
  function buySuperclusterCollapse() { return buyStarPowerOneTime("superclusterCollapsePurchased", SUPERCLUSTER_COLLAPSE_COST, 13); }
  function buyCosmicWeb() { return buyStarPowerOneTime("cosmicWebPurchased", COSMIC_WEB_COST, 14); }
  function buyScaleUnification() { return buyStarPowerOneTime("scaleUnificationPurchased", SCALE_UNIFICATION_COST, 14); }
  function buySpacetimeFramework() { return buyStarPowerOneTime("spacetimeFrameworkPurchased", SPACETIME_FRAMEWORK_COST, 14); }

  function buyGhostBack() {
    return buyPowerOneTime("ghostBackPurchased", GHOST_BACK_COST, true, 3);
  }

  function toggleGhostBack() {
    if (!state.ghostBackPurchased) return;
    state.ghostBackActive = !state.ghostBackActive;
    WIS.Core.Effects.invalidate();
    saveState();
    render();
  }

  function rollDynamicAttempts(attempts, available, probability, award, options = {}) {
    return rollRewardAttempts(state, attempts, available, probability, award, options);
  }

  function purchaseCheapestAvailable(candidates, resourceKey = "power") {
    return WIS.Core.Resources.purchaseCheapestAvailable(candidates, resourceKey);
  }

  const actions = Object.freeze({
    train: "train", running: "buyRunning", focus: "buyFocus", rock: "buyRock", ghostBack: "toggleGhostBack"
  });
  const upgrades = Object.freeze({
    running: "buyRunning", gym: "buyGym", exercise: "buyExercise", transcendent: "buyTranscendent",
    focus: "buyFocus", breathingMethod: "buyBreathingMethod", extremeExercise: "buyExtremeExercise",
    rock: "buyRock", water: "buyWater", ghostBrain: "buyGhostBrain", naturalStrength: "buyNaturalStrength",
    mentalPower: "buyMentalPower", lifePower: "buyLifePower", myStyle: "buyMyStyle", intuition: "buyIntuition",
    ghostBack: "buyGhostBack",
    sonicMovement: "buySonicMovement", carbonLimit: "buyCarbonLimit", killingIntent: "buyKillingIntent",
    rockStrike: "buyRockStrike", highSpeedMetabolism: "buyHighSpeedMetabolism",
    enduranceEnhancement: "buyEnduranceEnhancement", bulletTime: "buyBulletTime", dynamicFocus: "buyDynamicFocus",
    superPerception: "buySuperPerception", invulnerable: "buyInvulnerable", regeneration: "buyRegeneration",
    superpower: "buySuperpower", superSpeedThinking: "buySuperSpeedThinking", mountainCollapse: "buyMountainCollapse",
    mindDivision: "buyMindDivision", hyperRegeneration: "buyHyperRegeneration", mentalDomain: "buyMentalDomain",
    earthSplit: "buyEarthSplit", godspeed: "buyGodspeed", superpowerEvolution: "buySuperpowerEvolution",
    subtle: "buySubtle", skySplit: "buySkySplit", biologicalQuantification: "buyBiologicalQuantification",
    ghostManTransformation: "buyGhostManTransformation", destroyCountry: "buyDestroyCountry",
    humanGhostTransformation: "buyHumanGhostTransformation", killingIntentSubstance: "buyKillingIntentSubstance",
    energyCycle: "buyEnergyCycle", mountainShatter: "buyMountainShatter", bioenergy: "buyBioenergy",
    elementalization: "buyElementalization", killingIntentPerception: "buyKillingIntentPerception",
    killingIntentWave: "buyKillingIntentWave", ultimateIntent: "buyUltimateIntent",
    brainDomainDevelopment: "buyBrainDomainDevelopment", continentSplit: "buyContinentSplit",
    continentCollapse: "buyContinentCollapse", waveEye: "buyWaveEye", elementalAwakening: "buyElementalAwakening",
    moonfall: "buyMoonfall", flowState: "buyFlowState", selfhood: "buySelfhood", freedom: "buyFreedom",
    chicxulubMeteorite: "buyChicxulubMeteorite", planetWill: "buyPlanetWill",
    starSpirit: "buyStarSpirit", starShatter: "buyStarShatter", spaceQuake: "buySpaceQuake",
    selfless: "buySelfless", supernaturalFire: "buySupernaturalFire", fiveSpiritStone: "buyFiveSpiritStone",
    selfSuppression: "buySelfSuppression", stellarFurnace: "buyStellarFurnace",
    stellarTreasureSeeking: "buyStellarTreasureSeeking", gravitationalCollapse: "buyGravitationalCollapse",
    galacticReturn: "buyGalacticReturn", stellarSeaGift: "buyStellarSeaGift", stellarResonance: "buyStellarResonance",
    greatAttractor: "buyGreatAttractor", largeScaleAdaptation: "buyLargeScaleAdaptation",
    superclusterCollapse: "buySuperclusterCollapse", cosmicWeb: "buyCosmicWeb",
    scaleUnification: "buyScaleUnification", spacetimeFramework: "buySpacetimeFramework"
  });
  function performAction(id, ...args) { runtime.assertMutable(); const name = actions[id]; return name ? api[name](...args) : false; }
  function buyUpgrade(id, ...args) { runtime.assertMutable(); const name = upgrades[id]; return name ? api[name](...args) : false; }
  function getActionIds() { return Object.keys(actions); }
  function getUpgradeIds() { return Object.keys(upgrades); }
  function evaluateScaleRates(factor=ONE,profiles=null,income=null){
    if(WIS.Core.Amount?.enabled()){
      const A=WIS.Core.Amount,Q=WIS.Core.Resources,continuation=!profiles?WIS.Core.Effects.continuationMemo?.(state):null;
      const rate=key=>{
        const cacheKey='quantity-scale-rate|'+String(factor)+'|'+key;
        if(continuation?.has(cacheKey))return continuation.get(cacheKey);
        const owner=state,amount=Q.readExact('core.'+key,owner);
        const value=A.scale(quantityRateAt(key,amount,profiles?.[key],true,owner),factor);
        continuation?.set(cacheKey,value);
        return value;
      };
      const quote=key=>income?income(key,()=>rate(key)):rate(key);
      return {joules:quote('joules'),power:state.activeChallenge==='sciForest'?A.from(0):quote('power')};
    }
    return {joules:mul(automaticJSettledPerSecondAt(state.joules,profiles?.joules),factor),
      power:state.activeChallenge==='sciForest'?ZERO:mul(automaticPowerSettledPerSecondAt(state.power,profiles?.power),factor)};
  }
  const api = Object.freeze({ trainingCanRetainJ,createTrainingActionWork,previewSourceQuantity,fitnessJQuantityBonus,
    upgradePreview, withScaleState, automaticJRawQuantityAt,automaticJSettledQuantityAt,automaticPowerRawQuantityAt,automaticPowerSettledQuantityAt,isScaleState: current => state === current, evaluateScaleRates,
    brainDomainDevelopmentPotentialExponent, killingIntentWavePotentialExponent,
    resourceSoftcapExponent, resourceSoftcapBaseExponent, specialResourceSoftcapExponent,
    resourceSoftcapStageExponents,
    adjustedNormalStageExponent, resourceSoftcapEquivalentRawForComponents,
    resourceSoftcapSettlementForComponents, getResourceSoftcapBreakdown,
    planetSuppressionSoftcapExponent,
    resourceSoftcapSettlementExponent,
    applyResourceSoftcap, applyResourceSoftcapSettlement, applyResourceSoftcapRate,
    applySpecialResourceSoftcapRate,
    applyResourceSoftcapEffectiveRate,
    applyResourceSoftcapOverTime, applyResourceSoftcapDynamicRateOverTime,
    createResourceSoftcapDynamicRateWork, createDeferredDynamicRateScope,
    applyResourceSoftcapProgressive,
    nextResourceSoftcapIntegrationBoundary, resourceSoftcapIntegrationEvaluationAmount,
    formatSoftcapExponent,
    activeSoftcapStages, removedSoftcapStages,
    scaleRequirement, scaleRequirementDetails, blackHoleGainLossDetails,
    superLollipopCount, superLollipopChance, superLollipopTrainingMultiplier, rollSuperLollipopAttempts,
    skyCrystalCount, skyCrystalChance, skyCrystalRockMultiplier, rollSkyCrystalAttempts,
    cosmicFiberCount, cosmicFiberAvailable, cosmicFiberDecayedChance, cosmicFiberChance, rollCosmicFiberAttempts,
    cosmicWillCount, cosmicWillAvailable, cosmicWillDecayedChance, cosmicWillChance, rollCosmicWillAttempts,
    galaxyEffectiveExponent,
    completedChallengeLayers, treasureChanceMultiplier, treasureAwardMultiplier,
    fiveSpiritStoneCount, fiveSpiritStoneChance, fiveSpiritStoneJSource, fiveSpiritStonePowerSource,
    rollFiveSpiritStoneAttempts,
    currentAutomaticPowerSourceGains, automaticJRawPerSecond, automaticJRawPerSecondAt, automaticJSettledPerSecondAt,
    createAutomaticJRateProfile, preSoftcapJGainFromSources,
    automaticPowerRawPerSecond, automaticPowerRawPerSecondAt, automaticPowerSettledPerSecondAt,
    continuousSourceDescriptors:()=>[
      ['baseJ','joules',[],()=>ONE],['achievementJ','joules',[],achievementJBonus],
      ['fitness','joules',['joules','power','immortalPower'],fitnessJBonus],
      ['killingIntent','joules',['joules','power','mana','immortalPower'],killingIntentJBonus],
      ['elementalization','joules',['joules','power','immortalPower'],elementalizationJSource],
      ['focus','power',['joules','power','mana','immortalPower'],focusPowerPerSecond],
      ['rock','power',['joules','power','immortalPower'],rockPowerPerSecond],
      ['ghostBrain','power',['joules','power','immortalPower'],ghostBrainPowerSource],
      ['ultimateIntent','power',['joules','power','mana','immortalPower'],ultimateIntentPowerSource]
    ].map(([id,target,dynamicResources,valueAt])=>({id,target,dynamicResources,operationType:'additive',valueAt})),
    createAutomaticPowerRateProfile,
    preSoftcapPowerGainFromSources,
    flowUltimateIntentMultiplierFromFocusSource, flowUltimateIntentMultiplier,
    focusPowerGainStages, focusPowerGainStagesWithoutSupernaturalFire,
    supernaturalFireMultiplierFromFocusSource, supernaturalFirePowerMultiplier,
    activePowerSourceChallengeExponent, challengeAdjustedPowerSource,
    buyWaveEye, buyElementalAwakening, buyMoonfall, buyFlowState, buySelfhood, buyFreedom, buyChicxulubMeteorite,
    buyPlanetWill, buyStarSpirit, buyStarShatter, buySpaceQuake, buySelfless, buySupernaturalFire, buyFiveSpiritStone, buySelfSuppression,
    buyStellarFurnace, buyStellarTreasureSeeking, buyGravitationalCollapse,
    buyGalacticReturn, buyStellarSeaGift, buyStellarResonance,
    buyGreatAttractor, buyLargeScaleAdaptation, buySuperclusterCollapse,
    buyCosmicWeb, buyScaleUnification, buySpacetimeFramework,
    planetWillElementalizationMultiplier, starShatterRockMultiplier,
    selfSuppressionJExponentFromBase, selfSuppressionJExponent,
    planetSuppressionRewardExponent, utmostPuritySoftcapExponent,
    ghostBackJMultiplier, ghostBackPowerMultiplier, gymPotentialMultiplier, gymMultiplier, sonicMovementMultiplierForExponent,
    sonicMovementPotentialMultiplier, sonicMovementMultiplier, godspeedExponent,
    godspeedPotentialExponent, breathingMethodGymMultiplier, scaleIndexForPower, updateScaleProgress, rollFitnessMembershipCardAttempts, exercisePotentialMultiplier, exerciseMultiplier, transcendentPotentialMultiplier, transcendentMultiplier, extremeExerciseEffectMultiplier, naturalStrengthPotentialMultiplier, powerMultiplierGroups, powerMultiplier, challengeCompletionCount, challengeRewardExponent, challengeRewardMultiplier, longevityChallengeRewardMultiplier, fiveMisfortunesRewardExponent, activeChallengeLimitExponent, jGainExponent, powerGainExponent, currentPowerMilestone, reachedPowerMilestone, superpowerExponent, fitnessSourceExponent, trainingSourceExponent, applyGainExponent, additiveLevelMultiplier, jMultiplierGroups, jMultiplier, automaticJPerSecond, jSourceGains, finalJPerSecondFromSources, continentPowerMagnitude, elementalizationJSource, longevityFitnessMultiplier, lifePowerFitnessMultiplier, myStylePotentialFitnessMultiplier, myStyleFitnessMultiplier, carbonLimitPotentialFitnessBonus, carbonLimitFitnessBonus, regenerationFitnessMultiplier, enduranceEnhancementFitnessMultiplier, fitnessMembershipCardCount, fitnessMembershipCardFitnessBonus, fitnessMembershipCardChance, fitnessJBonus, effectiveFitnessLevel, waterPotentialJMultiplier, runningCost, fitnessLevelCap, rockLevelCap, conversionGainQuantity, baseConversionGain, trainingPowerDecayMultiplier, trainingPowerSource, highSpeedMetabolismMultiplier, conversionGain, ghostBrainPotentialPowerBonus, ghostBrainPowerBonus, mentalDomainMultiplier, skySplitPotentialMultiplier, skySplitMultiplier, ghostBrainPowerSource, brainDomainDevelopmentExponent, continentCollapsePotentialExponent, ghostBrainActualPowerPerSecond, joulesForNextBasePower, focusPowerPerSecond, subtleFocusExponent, rawFocusPowerPerSecond, applyFocusSmoothSoftcap, dynamicFocusMultiplier, focusSoftcapExponent, actualFocusPowerPerSecond, killingIntentJBonus, rawKillingIntentPotentialJBonus, killingIntentExtractionRatio, killingIntentWaveExponent, superSpeedThinkingMultiplier, killingIntentPotentialJBonus, focusPercent, intuitionPotentialFocusMultiplier, intuitionFocusMultiplier, rockCost, rockPowerPerSecond, effectiveRockLevel, rockLevelDetails, rockStrikeMultiplier, mountainCollapseExponent, automaticPowerPerSecond, ultimateIntentPowerSource, finalPowerGainFromSources, mindDivisionCost, manualScaleUpgradeHistory, hasManuallyUpgradedScale, autoUpgradeEnhancements, achievementJBonus, train, buyRunning, buyGym, buyExercise, buyTranscendent, buyFocus, buyBreathingMethod, buyExtremeExercise, buyRock, buyWater, buyGhostBrain, buyNaturalStrength, buyMentalPower, buyLifePower, buyMyStyle, buyIntuition, buyGhostBack, buySonicMovement, buyCarbonLimit, buyKillingIntent, buyRockStrike, buyHighSpeedMetabolism, buyEnduranceEnhancement, buyBulletTime, buyDynamicFocus, buySuperPerception, buyInvulnerable, buyRegeneration, buySuperpower, buySuperSpeedThinking, buyMountainCollapse, buyMindDivision, buyPowerOneTime, buyHyperRegeneration, buyMentalDomain, buyEarthSplit, buyGodspeed, buySuperpowerEvolution, buySubtle, buySkySplit, buyBiologicalQuantification, buyGhostManTransformation, buyDestroyCountry, buyHumanGhostTransformation, buyKillingIntentSubstance, buyEnergyCycle, buyMountainShatter, buyBioenergy, buyElementalization, buyKillingIntentPerception, buyKillingIntentWave, buyUltimateIntent, buyBrainDomainDevelopment, buyContinentSplit, buyContinentCollapse, toggleGhostBack,
    getJPerSecond: automaticJPerSecond,
    getPowerPerSecond: automaticPowerPerSecond,
    updateProgress: updateScaleProgress,
    autoUpgrade: autoUpgradeEnhancements,
    performAction, buyUpgrade, canPurchaseAt, getActionIds, getUpgradeIds
  });
  WIS.Power.ScaleLogic = api;
}(window.WIS));


