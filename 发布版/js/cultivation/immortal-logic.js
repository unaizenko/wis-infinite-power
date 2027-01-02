(function defineImmortalLogic(WIS) {
  "use strict";

  const runtime = WIS.Core.Runtime;
  let state = runtime.state;
  function withImmortalState(current,work){const previous=state;state=current;try{return work();}finally{state=previous;}}
  const CONFIG = WIS.Core.Config;
  const TREASURE_RULES = WIS.Meta.TreasureRules;
  const {
    BN, ZERO, ONE, add, sub, mul, div, pow, pow10, sqrt, log10, abs,
    max: maxBN, min: minBN, gt, gte, lt, lte, eq,
    isFiniteBN, isNaNBN, product: productBN, toNumber
  } = WIS.Core.BigNum;
  const {
    decayingChance, multipliedChance, formatPercent,
    rollRewardAttempts
  } = WIS.Core.Probability;
  const legacyApplyGoogolPenalty=WIS.Core.Penalties.applyGoogolPenalty;
  function applyGoogolPenalty(resource,currentAmount,rate,currentState){const A=WIS.Core.Amount;if(!A?.enabled())return legacyApplyGoogolPenalty(resource,currentAmount,rate,currentState);
    const owner=currentState||state,stock=A.isAmount(currentAmount)?currentAmount:currentAmount===owner[resource]?WIS.Core.Resources.readExact(WIS.Simulation.ResourceGroups.resourceIdFor(resource),owner):A.from(currentAmount),quantity=WIS.Core.Penalties.applyGoogolPenalty(resource,stock,A.from(rate),owner);return A.isAmount(rate)?quantity:A.project(quantity);
  }
  const GOOGOL_PENALTY_THRESHOLD = CONFIG.googolPenalty.threshold;
  const IMMORTAL_COSTS = CONFIG.costs.immortal;
  const QI_REFINING_COST = IMMORTAL_COSTS.qiRefining;
  const FOUNDATION_BASE_COST = IMMORTAL_COSTS.foundation;
  const GOLDEN_CORE_BASE_COST = IMMORTAL_COSTS.goldenCore;
  const ADVANCED_REALMS = CONFIG.realms;
  const MAHAYANA_REALM_INDEX = ADVANCED_REALMS.findIndex((realm) => realm.key === "mahayana");
  const MAHAYANA_ADVANCED_REALM_LEVEL = MAHAYANA_REALM_INDEX >= 0
    ? MAHAYANA_REALM_INDEX + 1
    : 5;
  const IMMORTAL_LIFE_COST = IMMORTAL_COSTS.immortalLife;
  const CIRCULATION_COST = IMMORTAL_COSTS.circulation;
  const MINOR_TECHNIQUE_COST = IMMORTAL_COSTS.minorTechnique;
  const FLYING_ESCAPE_COST = IMMORTAL_COSTS.flyingEscape;
  const MATERIAL_CONTROL_COST = IMMORTAL_COSTS.materialControl;
  const DIVINE_SENSE_COST = IMMORTAL_COSTS.divineSense;
  const GREAT_CULTIVATOR_COST = IMMORTAL_COSTS.greatCultivator;
  const SPIRIT_WORLD_ASCENSION_COST = IMMORTAL_COSTS.spiritWorldAscension;
  const AURA_CONTROL_COST = IMMORTAL_COSTS.auraControl;
  const EQUAL_HEAVEN_LONGEVITY_COST = IMMORTAL_COSTS.equalHeavenLongevity;
  const FIVE_ELEMENTS_COST = IMMORTAL_COSTS.fiveElements;
  const HEAVENLY_TREASURE_COSTS = IMMORTAL_COSTS.heavenlyTreasure;
  const BRAHMA_DEMON_ART_COST = IMMORTAL_COSTS.brahmaDemonArt;
  const TRUE_SPIRIT_TRANSFORMATION_COSTS = IMMORTAL_COSTS.trueSpiritTransformation;
  const VOID_REFINING_TO_QI_COST = IMMORTAL_COSTS.voidRefiningToQi;
  const SPIRIT_REFINING_ART_COST = IMMORTAL_COSTS.spiritRefiningArt;
  const SECOND_NASCENT_SOUL_COST = IMMORTAL_COSTS.secondNascentSoul;
  const ABUNDANT_AURA_COST = IMMORTAL_COSTS.abundantAura;
  const SILVER_TADPOLE_SCRIPT_COST = IMMORTAL_COSTS.silverTadpoleScript;
  const IMMORTAL_REALM_DIVINE_ABILITY_COST = IMMORTAL_COSTS.immortalRealmDivineAbility;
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
  const IMMORTAL_POWER_ABILITY_COSTS = IMMORTAL_POWER_CONFIG.abilityCosts;
  const IMMORTAL_APERTURE_CONFIG = IMMORTAL_POWER_CONFIG.immortalAperture;
  const UNDYING_PRIMORDIAL_SPIRIT_COST = IMMORTAL_POWER_ABILITY_COSTS.undyingPrimordialSpirit;
  const IMMORTAL_APERTURE_BASE_COST = IMMORTAL_APERTURE_CONFIG.baseCost;
  const IMMORTAL_APERTURE_GROWTH = IMMORTAL_APERTURE_CONFIG.growth;
  const IMMORTAL_APERTURE_CAP = IMMORTAL_APERTURE_CONFIG.cap;
  const CELESTIAL_FIVE_DECLINES_CONFIG = IMMORTAL_POWER_CONFIG.celestialFiveDeclines;
  const FIVE_ELEMENTS_TREASURE_CONFIG = IMMORTAL_POWER_CONFIG.fiveElementsTreasure;
  const ACHIEVEMENT_EFFECT_CONFIG = CONFIG.achievementEffects;
  const IMMORTAL_CRYSTAL_CONFIG = ACHIEVEMENT_EFFECT_CONFIG.immortalCrystal;
  const XUAN_IMMORTAL_BODY_COST = IMMORTAL_POWER_ABILITY_COSTS.xuanImmortalBody;
  const LAW_COST = IMMORTAL_POWER_ABILITY_COSTS.law;
  const MINOR_TRIBULATION_BASE_TRIGGER_LOAD = CONFIG.minorTribulationBaseTriggerLoad;
  const LONGEVITY_800_COSTS = IMMORTAL_COSTS.longevity800;
  const MANA_LIQUEFACTION_COST = IMMORTAL_COSTS.manaLiquefaction;
  const QI_SPELL_COSTS = IMMORTAL_COSTS.qiSpell;
  const FOUNDATION_SPELL_COSTS = IMMORTAL_COSTS.foundationSpell;
  const LONGEVITY_COSTS = IMMORTAL_COSTS.longevity;
  const GOLDEN_CORE_LONGEVITY_COSTS = IMMORTAL_COSTS.goldenCoreLongevity;
  const MANA_SOLIDIFICATION_COST = IMMORTAL_COSTS.manaSolidification;
  const TECHNIQUE_COST = IMMORTAL_COSTS.technique;
  const MAGIC_TREASURE_COST = IMMORTAL_COSTS.magicTreasure;
  const EXPLORATION_BASE_MANA = CONFIG.exploration.baseMana;
  const EXPLORATION_MANA_CURVE_CONFIG = CONFIG.exploration.manaCurve;
  const EXPLORATION_MINIMUM_POWER_COST = CONFIG.exploration.minimumPowerCost;
  const EXPLORATION_STANDARD_POWER_COST = CONFIG.exploration.standardPowerCost;
  const EXPLORATION_COST_EXPONENT_SCALE = CONFIG.exploration.costExponentScale;
  const AUTOMATIC_EXPLORATION_EFFICIENCY = CONFIG.exploration.automaticEfficiency;
  const MAGIC_TREASURE_MANA_CURVE_CONFIG = CONFIG.magicTreasure.manaCurve;
  const TREASURE_MANA_DIMINISHING_CONFIG = CONFIG.treasureManaDiminishing;
  const MANA_REALM_PROGRESS_STEP = 0.01;
  const IMMORTAL_POWER_REALM_PROGRESS_STEP = IMMORTAL_POWER_CONFIG.realmProgressStep;
  const MANA_PROGRESSIVE_MAX_SEGMENTS = 16;
  const EVENT_TIME_EPSILON = 1e-12;
  const REINCARNATION_ROOTS = CONFIG.reincarnationRoots;
  const BREATHING_REALM_CONFIGS = CONFIG.breathingRealms;
  const SCATTER_RETAINED_UPGRADE_TIERS = CONFIG.scatterRetainedUpgradeTiers;
  const DAO_ANCESTOR_CONFIG = IMMORTAL_POWER_CONFIG.daoAncestor;
  const QI_CHALLENGE_CONFIG = CONFIG.qiRefiningChallenge;

  const calculateSourceGain = (options) => WIS.Core.Formulas.source(options);
  const calculateRegionGain = (sources, options) => WIS.Core.Formulas.region(sources, options);
  const multiplyEffectGroups = (groups) => WIS.Core.Formulas.multiply(Object.values(groups).flat());
  const smoothPowerSoftcap = (...args) => WIS.Core.Formulas.smoothPowerSoftcap(...args);
  const diminishingMultiplierExponent = (...args) => WIS.Core.Formulas.diminishingMultiplierExponent(...args);
  const applyDiminishingMultiplier = (...args) => WIS.Core.Formulas.applyDiminishingMultiplier(...args);
  const saveState = (...args) => runtime.call("save", ...args);
  const render = (...args) => runtime.call("render", ...args);
  const showNotice = (...args) => runtime.call("showNotice", ...args);
  const achievementStates = (...args) => runtime.call("achievementStates", ...args);
  const notifyNewAchievements = (...args) => runtime.call("notifyNewAchievements", ...args);
  const treasuresUnlocked = (...args) => runtime.call("treasuresUnlocked", ...args);
  const format = (...args) => runtime.call("format", ...args);
  const freshDefaultState = () => runtime.call("freshState");
  const updateLifetimeStatistics = (...args) => runtime.call("updateLifetimeStatistics", ...args);
  const checkActiveChallengeCompletion = (...args) => runtime.call("checkActiveChallengeCompletion", ...args);
  const applyResourceSoftcapProgressive = (...args) => runtime.call("applyResourceSoftcapProgressive", ...args);
  const hasAchievement = (key) => WIS.Meta.Achievements.has(state, key);
  const canAffordMana = (cost) => WIS.Core.Resources.canAffordSystem("immortal", "mana", cost);
  const canAffordImmortalPower = (cost) => WIS.Core.Resources.canAffordSystem("immortal", "immortalPower", cost);

  function currentImprintCount(key) {
    return maxBN(ZERO, BN(state.treasureImprints?.[key] ?? ZERO)).floor();
  }

  const cultivationGain=value=>WIS.Core.Penalties.cultivationGain(state,value);
  function manualFraction(gain,fraction){
    const adjusted=cultivationGain(gain);
    return WIS.Core.Amount?.enabled()?WIS.Core.Amount.multiply(adjusted,fraction):mul(adjusted,fraction);
  }
  const quantityValue=value=>WIS.Core.Amount?.enabled()&&WIS.Core.Amount.isAmount(value);
  const stockValue=key=>WIS.Core.Amount?.enabled()?WIS.Core.Resources.readExact(['joules','power'].includes(key)?'core.'+key:'cultivation.immortal.'+key,state):state[key];
  const dynamicStockValue=key=>WIS.Core.Amount?.enabled()?WIS.Core.Effects.dynamicResourceQuantity(state,key):WIS.Core.Effects.dynamicResourceValue(state,key);
  const ratioPower=(value,scale,exponent)=>quantityValue(value)?WIS.Core.AmountFormulas.powerRatio(value,scale,exponent):pow(div(maxBN(ZERO,value),scale),exponent);
  function onePlusRatioPower(value,scale,exponent){if(!quantityValue(value))return pow(add(ONE,div(maxBN(ZERO,value),scale)),exponent);const A=WIS.Core.Amount,F=WIS.Core.AmountFormulas,total=A.add(value,scale);return exponent>=0?F.powerRatio(total,scale,exponent):F.powerRatio(scale,total,-exponent);}
  const quantityExponent=(value,exponent)=>{const A=WIS.Core.Amount;return eq(exponent,1)?A.from(value):A.from(WIS.Core.AmountFormulas.power(value,exponent));};
  function resourceMagnitude(value, scale = ONE) {
    return quantityValue(value)?WIS.Core.Effects.productionMagnitude(value,scale):log10(add(ONE,div(maxBN(ZERO,value),scale)));
  }

  function applyGainExponent(value, exponent) {
    return gt(value, ZERO) ? pow(value, exponent) : ZERO;
  }

  function additiveLevelMultiplier(level, perLevelMultiplier) {
    return level > 0 ? level * perLevelMultiplier : 1;
  }

  function immortalCultivationActive() {
    return WIS.Core.Registries.isCultivationActive(state,"immortal");
  }

  function daoAncestorActive() {
    return immortalCultivationActive() && state.advancedRealmLevel >= 10;
  }

  function qiRefiningChallengeActive() {
    return immortalCultivationActive() && state.activeChallenge === "qiRefiningHundredThousandYears";
  }

  function circulationEffective() {
    return state.circulationUnlocked || qiRefiningChallengeActive();
  }

  function daoAncestorRequirement() {
    return IMMORTAL_POWER_CONFIG.realmCosts.daoAncestor;
  }

  function daoTimeLawExponent(elapsedSeconds = state.reincarnationElapsedSeconds) {
    return WIS.Core.Effects.memoFrozen('daoTimeLaw:'+elapsedSeconds,()=>WIS.Simulation?.Profiler
      ? WIS.Simulation.Profiler.measure('timeLaw',()=>uncachedDaoTimeLawExponent(elapsedSeconds))
      : uncachedDaoTimeLawExponent(elapsedSeconds),state);
  }
  function uncachedDaoTimeLawExponent(elapsedSeconds) {
    if (!daoAncestorActive() || !state.daoTimeLawUnlocked) return 1;
    const hours = Math.max(0, Number(elapsedSeconds) || 0) / 3600;
    return 1 + DAO_ANCESTOR_CONFIG.timeLawCoefficient * Math.log2(1 + hours);
  }

  function applyDaoTimeLaw(gain, elapsedSeconds = state.reincarnationElapsedSeconds) {
    const value = maxBN(ZERO, gain);
    return gt(value, ZERO) ? pow(value, daoTimeLawExponent(elapsedSeconds)) : ZERO;
  }

  function daoImmortalPowerRatio(currentImmortalPower = stockValue('immortalPower')){const run=()=>daoImmortalPowerRatioUncached(currentImmortalPower);return currentImmortalPower===state.immortalPower?WIS.Core.Effects.memoFrozen("immortal.daoImmortalPowerRatio",run,state):run();}
  function daoImmortalPowerRatioUncached(currentImmortalPower) {
    return quantityValue(currentImmortalPower)?WIS.Core.AmountFormulas.productQuotient([currentImmortalPower],[daoAncestorRequirement()]):div(maxBN(ZERO,currentImmortalPower),daoAncestorRequirement());
  }

  function daoPowerSource(currentImmortalPower = stockValue('immortalPower')) {
    if (!daoAncestorActive() || !state.daoPowerUnlocked) return ZERO;
    return mul(DAO_ANCESTOR_CONFIG.powerBase, onePlusRatioPower(currentImmortalPower,daoAncestorRequirement(),DAO_ANCESTOR_CONFIG.powerExponent));
  }

  function daoAssimilationQ(currentImmortalPower = stockValue('immortalPower')) {
    if (!daoAncestorActive() || !state.daoAssimilationUnlocked) return ONE;
    const magnitude = resourceMagnitude(currentImmortalPower,daoAncestorRequirement());
    const compressedMagnitude = log10(add(ONE, magnitude));
    return div(ONE, add(
      ONE,
      mul(DAO_ANCESTOR_CONFIG.assimilationCoefficient, compressedMagnitude)
    ));
  }

  function daoAdjustedSoftcapExponent(exponent, currentImmortalPower = stockValue('immortalPower')) {
    const original = minBN(ONE, maxBN(ZERO, exponent));
    return daoAncestorActive() && state.daoAssimilationUnlocked
      ? sub(ONE, mul(sub(ONE, original), daoAssimilationQ(currentImmortalPower)))
      : original;
  }

  function daoDomainExponent(currentImmortalPower = stockValue('immortalPower')) {
    if (!daoAncestorActive() || !state.daoDomainUnlocked) return ONE;
    const magnitude = resourceMagnitude(currentImmortalPower,daoAncestorRequirement());
    return add(
      DAO_ANCESTOR_CONFIG.domainBaseExponent,
      mul(DAO_ANCESTOR_CONFIG.domainGrowthCoefficient, log10(add(ONE, magnitude)))
    );
  }

  function qiLayerRequirement(layer) {
    const targetLayer = Math.floor(Number(layer) || 0);
    if (targetLayer < 1) return ZERO;
    const baseLog = toNumber(log10(FOUNDATION_BASE_COST), 0);
    const x = Math.max(0, (targetLayer - 1) / (QI_CHALLENGE_CONFIG.targetLayer - 1));
    const logRequirement = baseLog + (QI_CHALLENGE_CONFIG.targetLogRequirement - baseLog) *
      Math.pow(x, QI_CHALLENGE_CONFIG.requirementCurveExponent);
    return pow10(logRequirement);
  }

  function qiBatchStateKey(source) {
    // Capturing new wall time is independent of the gameplay input. Every
    // gameplay field remains in this key, including in-place UI flag edits.
    return JSON.stringify(WIS.Core.State.toSerializable(source),
      (key, value) => key === "lastUpdateAt" || key === "timeLedger" ? undefined : value);
  }

  // This cursor owns mathematics only. No State/Runtime/Evaluation scope or
  // partially purchased layer survives a host yield. Prefix, block and tail
  // additions have exactly the order used by qiLayerCumulativeCost.
  function createQiBatchWork(){return WIS.Simulation.LegacySettlementCheckpoints.retired();}

  

  // Layer progression is exact integer work, even when its resource cost is a BigNum.
  function nextQiLayer(current, increment = 1) {
    const next = current + increment;
    return Number.isSafeInteger(current) && Number.isSafeInteger(increment) && increment > 0 &&
      Number.isSafeInteger(next) && next > current ? next : null;
  }

  function qiLayerRepresentationError(layer) {
    const error = new Error(`representation-limit: 炼气层号 ${layer} 无法安全推进；本次购买未提交`);
    error.code = "representation-limit";
    return error;
  }

  

  function qiLayerRepresentationLimit(layer, shouldRender) {
    // Recovery must retain this unit's debt, rather than silently skip mandatory automation.
    if (runtime.isOfflineExecution()) throw qiLayerRepresentationError(layer);
    if (shouldRender) showNotice(qiLayerRepresentationError(layer).message);
    return { status: "representation-limit", code: "representation-limit", purchased: 0, layer };
  }

  

  function qiLayerCumulativeCost(){return WIS.Simulation.LegacySettlementCheckpoints.retired();}

  function maxAffordableQiLayer(){return WIS.Simulation.LegacySettlementCheckpoints.retired();}

  

  function qiLayerProgress() {
    return Math.max(0, (Math.max(1, Number(state.currentQiLayer) || 1) - 1) /
      (QI_CHALLENGE_CONFIG.targetLayer - 1));
  }

  function qiLayerManaMultiplier(layer = state.currentQiLayer) {
    return pow10(QI_CHALLENGE_CONFIG.manaLayerCoefficient *
      Math.max(0, (Number(layer) || 1) - 1));
  }

  function qiLayerManaSourceMultiplier(layer = state.currentQiLayer) {
    return pow10(QI_CHALLENGE_CONFIG.manaSourceCoefficient *
      Math.max(0, (Number(layer) || 1) - 1));
  }

  function qiGlobalSoftcapQ(layer = state.currentQiLayer) {
    const x = Math.max(0, ((Number(layer) || 1) - 1) /
      (QI_CHALLENGE_CONFIG.targetLayer - 1));
    return 1 / (1 + QI_CHALLENGE_CONFIG.globalSoftcapResistanceCoefficient *
      Math.pow(x, QI_CHALLENGE_CONFIG.globalSoftcapCurveExponent));
  }

  function qiManaSoftcapQ(layer = state.currentQiLayer) {
    const x = Math.max(0, ((Number(layer) || 1) - 1) /
      (QI_CHALLENGE_CONFIG.targetLayer - 1));
    return 1 / (1 + QI_CHALLENGE_CONFIG.manaSoftcapResistanceCoefficient *
      Math.pow(x, QI_CHALLENGE_CONFIG.globalSoftcapCurveExponent));
  }

  function qiAdjustedSoftcapExponent(exponent, manaSource = false, layer = state.currentQiLayer) {
    const original = minBN(ONE, maxBN(ZERO, exponent));
    let adjusted = original;
    if (qiRefiningChallengeActive()) {
      adjusted = sub(ONE, mul(sub(ONE, original), qiGlobalSoftcapQ(layer)));
      if (manaSource) {
        adjusted = sub(ONE, mul(sub(ONE, adjusted), qiManaSoftcapQ(layer)));
      }
    }
    const numeric = adjusted.toNumber();
    return Number.isFinite(numeric) && (numeric > 0 || !gt(adjusted, ZERO))
      ? numeric
      : adjusted;
  }

  function qiChallengeReward(layer = state.bestQiLayer) {
    const ratio = Math.max(0, Number(layer) || 0) / QI_CHALLENGE_CONFIG.targetLayer;
    return pow10(QI_CHALLENGE_CONFIG.rewardLog10Maximum *
      Math.pow(ratio, QI_CHALLENGE_CONFIG.rewardCurveExponent));
  }

  function cultivationRealmLevel() {
    if (!immortalCultivationActive()) return 0;
    return WIS.Core.Registries.cultivationSystems.get("immortal").realmLevel(state);
  }

  function cultivationRealmName(level) {
    return WIS.Core.Registries.cultivationSystems.get("immortal").realmName(level);
  }

  function qiSpellPowerMultiplier() {
    return additiveLevelMultiplier(state.qiSpellLevel, 1.08);
  }

  function foundationSpellPowerMultiplier() {
    return additiveLevelMultiplier(state.foundationSpellLevel, 1.5);
  }

  function greatCultivatorJMultiplier() {
    return state.greatCultivatorUnlocked
      ? additiveLevelMultiplier(cultivationRealmLevel(), 1.5)
      : 1;
  }

  function qiRefiningFitnessMultiplier() {
    return immortalCultivationActive() && state.qiRefiningUnlocked ? 5 : 1;
  }

  function immortalFitnessBaseMultiplier() {
    if (!immortalCultivationActive()) return 1;
    return qiRefiningFitnessMultiplier() *
      additiveLevelMultiplier(state.longevityLevel, 2) *
      additiveLevelMultiplier(state.goldenCoreLongevityLevel, 4) *
      additiveLevelMultiplier(state.longevity800Level, 8);
  }

  function equalHeavenLongevityFitnessMultiplier() {
    return immortalCultivationActive() && state.equalHeavenLongevityUnlocked ? 8 : 1;
  }

  function baLingChiCount() {
    return currentImprintCount("baLingChi");
  }

  function baLingChiFitnessMultiplier() {
    if(WIS.Core.Amount?.enabled())return immortalCultivationActive()?WIS.Meta.Treasures.affineValue(state,'baLingChi',.005,1):ONE;
    return immortalCultivationActive() ? add(ONE, mul(baLingChiCount(), 0.005)) : ONE;
  }

  function immortalFitnessLevelCapBonus() {
    if (!immortalCultivationActive()) return 0;
    return (state.equalHeavenLongevityUnlocked ? 10 : 0) +
      state.longevityLevel * 10 +
      state.goldenCoreLongevityLevel * 10 +
      state.longevity800Level * 10;
  }

  function manaLiquefactionManaJMultiplier() {
    return state.manaLiquefactionUnlocked ? 1.5 : 1;
  }

  function spiritRefiningArtExponent() {
    return WIS.Core.Effects.value("spiritRefiningArt", state);
  }

  function reincarnationManaJExponent() {
    return [1, 1.05, 1.1, 1.15][state.reincarnationManaJRewardLevel] ?? 1;
  }

  function manaJRawBonus() {
    if(!state.qiRefiningUnlocked)return ZERO;
    const mana=stockValue('mana'),batch=WIS.Core.Effects.rateBatch(state);
    const calculate=()=>mul(10,ratioPower(mana,1,0.85));
    return batch?batch.derive('manaJ',[mana],calculate):calculate();
  }

  function manaJBonus() {
    if (!immortalCultivationActive() || !state.qiRefiningUnlocked) return ZERO;
    const source = calculateSourceGain({
      base: manaJRawBonus(),
      multipliers: [manaLiquefactionManaJMultiplier()],
      exponents: [reincarnationManaJExponent(), ...WIS.Core.Effects.values("manaJ", "sourceExponent", state)]
    });
    return qiRefiningChallengeActive() ? mul(source, qiLayerManaSourceMultiplier()) : source;
  }

  function magicTreasurePotentialPowerBonus() {
    return mul(mul(10, magicTreasureManaCurve()),
      WIS.Core.Effects.product("magicTreasure", "sourceMultiplier", state));
  }

  function magicTreasureManaExponent() {
    return state.natalMagicTreasureUnlocked
      ? MAGIC_TREASURE_MANA_CURVE_CONFIG.earlyExponent
      : MAGIC_TREASURE_MANA_CURVE_CONFIG.baseEarlyExponent;
  }

  function magicTreasureManaCurve(mana = stockValue('mana')) {
    const currentMana = quantityValue(mana)?mana:maxBN(ZERO,mana);
    const earlyExponent = magicTreasureManaExponent();
    const batch=WIS.Core.Effects.rateBatch(state);
    const curve=()=>smoothPowerSoftcap(
      currentMana,
      MAGIC_TREASURE_MANA_CURVE_CONFIG.scale,
      earlyExponent,
      Math.min(earlyExponent, MAGIC_TREASURE_MANA_CURVE_CONFIG.lateExponent),
      MAGIC_TREASURE_MANA_CURVE_CONFIG.sharpness
    );
    return batch?batch.derive('magicTreasure',[currentMana,earlyExponent],curve):curve();
  }

  function materialControlMultiplier() {
    return WIS.Core.Effects.value("materialControl", state);
  }

  function magicTreasurePowerBonus() {
    return immortalCultivationActive() && state.magicTreasureUnlocked ? magicTreasurePotentialPowerBonus() : ZERO;
  }

  function magicTreasurePowerSource() {
    return calculateSourceGain({
      base: magicTreasurePowerBonus(),
      exponents: WIS.Core.Effects.values("magicTreasure", "sourceExponent", state)
    });
  }

  function brahmaDemonArtPowerSource(fitnessSource = ZERO) {
    return immortalCultivationActive() && state.brahmaDemonArtUnlocked
      ? calculateSourceGain({
        base: mul(maxBN(ZERO, fitnessSource), 3),
        multipliers: WIS.Core.Effects.values("brahmaDemonArt", "sourceMultiplier", state),
        exponents: WIS.Core.Effects.values("brahmaDemonArt", "sourceExponent", state)
      })
      : ZERO;
  }

  function trueSpiritTransformationPotentialMultiplier(level = state.trueSpiritTransformationLevel) {
    return 1 + 0.6 * Math.max(0, Math.min(5, Math.floor(Number(level) || 0)));
  }

  function trueSpiritTransformationMultiplier() {
    return WIS.Core.Effects.value("trueSpiritTransformation", state);
  }

  function qiManaPowerSource(){if(!qiRefiningChallengeActive())return ZERO;if(WIS.Core.Amount?.enabled())return WIS.Core.Amount.multiply(WIS.Core.Amount.add(stockValue('mana'),1),qiLayerManaSourceMultiplier());return mul(add(ONE,maxBN(ZERO,state.mana)),qiLayerManaSourceMultiplier());}
  function externalSources(_state, context = {}) {
    if (!immortalCultivationActive()) return [];
    return [
      { id: "manaJ", name: "法力", group: "仙道", target: "joules", dynamicResources: ['mana', 'immortalPower'], valueAt:()=>manaJBonus() },
      { id: "spiritDomain", name: "灵域", group: "金仙", target: "joules", dynamicResources: ['immortalPower'], valueAt:()=>spiritDomainJSource() },
      { id: "magicTreasure", name: "法宝", group: "仙道", target: "power", dynamicResources: ['mana', 'immortalPower'], valueAt:()=>magicTreasurePowerSource() },
      { id: "brahmaDemonArt", name: "梵圣真魔功", group: "仙道", target: "power", dynamicResources: ['joules','power','immortalPower'], valueAt: (_current,ctx)=>brahmaDemonArtPowerSource(ctx.fitnessJBonus) },
      { id: "daoPower", name: "道祖威能", group: "道祖", target: "power", dynamicResources: ['immortalPower'], valueAt:()=>daoPowerSource() },
      { id: "qiManaPower", name: "炼气十万年·法力战力", group: "仙道挑战", target: "power", dynamicResources: ['mana'], valueAt:qiManaPowerSource }
    ];
  }

  function rollTianNiPearlAttempts(attempts, silent = false) {
    const gained = rollDynamicAttempts(
      attempts,
      () => treasuresUnlocked() && hasAchievement("daoFoundation"),
      tianNiPearlChance,
      () => { WIS.Meta.Treasures.add(state, "tianNiPearl"); },
      {
        baseChance: TREASURE_RULES.tianNiPearl.baseChance,
        currentCount: tianNiPearlCount,
        decayRatio: TREASURE_RULES.tianNiPearl.q,
        probabilityAtOffset: (offset) => tianNiPearlChance(add(tianNiPearlCount(), offset)),
        treasureKey: "tianNiPearl",
        awardMany: (count) => WIS.Meta.Treasures.add(state, "tianNiPearl", count)
      }
    );

    if (!silent && gt(gained, ZERO)) {
      saveState();
      showNotice(`获得宝物烙印：仙道·天逆珠 +${gained}`);
    }
    return gained;
  }

  function rollFiveElementsTreasureAttempts(attempts, silent = false) {
    const gained = rollDynamicAttempts(
      attempts,
      () => state.fiveElementsTreasureUnlocked,
      fiveElementsTreasureChance,
      () => { WIS.Meta.Treasures.add(state, "fiveElementsTreasure"); },
      {
        baseChance: FIVE_ELEMENTS_TREASURE_CONFIG.baseChance,
        currentCount: fiveElementsTreasureCount,
        decayRatio: FIVE_ELEMENTS_TREASURE_CONFIG.chanceDecay,
        probabilityAtOffset: (offset) => fiveElementsTreasureChance(add(fiveElementsTreasureCount(), offset)),
        treasureKey: "fiveElementsTreasure",
        awardMany: (count) => WIS.Meta.Treasures.add(state, "fiveElementsTreasure", count)
      }
    );
    if (!silent && gt(gained, ZERO)) {
      saveState();
      showNotice(`获得宝物烙印：仙道·五行至宝 +${gained}`);
    }
    return gained;
  }

  function rollImmortalCrystalAttempts(attempts, silent = false) {
    const gained = rollDynamicAttempts(
      attempts,
      () => hasAchievement("ascendImmortal"),
      immortalCrystalChance,
      () => { WIS.Meta.Treasures.add(state, "immortalCrystal"); },
      {
        probabilityAtOffset: (offset) => immortalCrystalChance(add(immortalCrystalCount(), offset)),
        treasureKey: "immortalCrystal",
        awardMany: (count) => WIS.Meta.Treasures.add(state, "immortalCrystal", count)
      }
    );
    if (!silent && gt(gained, ZERO)) {
      saveState();
      showNotice(`获得宝物烙印：仙晶 +${gained}`);
    }
    return gained;
  }

  function minorTribulationPowerExponent() {
    if (!immortalCultivationActive()) return 1;
    if (state.advancedRealmLevel >= 6) return 1;
    if (state.advancedRealmLevel < 2) return 1;
    return state.advancedRealmLevel >= 3 ? 0.99 : 0.995;
  }

  function minorTribulationExplorationBaseExponent(advancedRealmLevel = state.advancedRealmLevel) {
    if (advancedRealmLevel >= 6) return 1;
    return advancedRealmLevel >= 3 ? 0.92 : advancedRealmLevel >= 2 ? 0.95 : 1;
  }

  function minorTribulationExplorationMinimumExponent(advancedRealmLevel = state.advancedRealmLevel) {
    if (advancedRealmLevel >= 6) return 1;
    return advancedRealmLevel >= 3 ? 0.8 : 0.85;
  }

  function minorTribulationExplorationDecayCoefficient(advancedRealmLevel = state.advancedRealmLevel) {
    if (advancedRealmLevel >= 6) return 0;
    return advancedRealmLevel >= 3 ? 0.022 : 0.02;
  }

  function minorTribulationExplorationManaExponent(
    triggered = false,
    triggerExponent = minorTribulationExplorationBaseExponent(),
    advancedRealmLevel = state.advancedRealmLevel
  ) {
    if (advancedRealmLevel < 2 || advancedRealmLevel >= 6) return 1;
    const baseExponent = minorTribulationExplorationBaseExponent(advancedRealmLevel);
    if (!triggered) return baseExponent;
    return Math.min(baseExponent, Math.max(
      minorTribulationExplorationMinimumExponent(advancedRealmLevel),
      Number(triggerExponent) || baseExponent
    ));
  }

  function baLingChiChance(count = baLingChiCount()) {
    return decayingChance(TREASURE_RULES.baLingChi.baseChance, TREASURE_RULES.baLingChi.q, count, immortalTreasureChanceMultiplierBN());
  }

  function immortalTreasureChanceMultiplier() {
    return immortalTreasureChanceMultiplierBN();
  }

  function immortalTreasureChanceMultiplierBN() {
    return WIS.Core.Effects.memoFrozen('immortal.treasureChanceMultiplier',()=>productBN([
      hasAchievement("humanRealmDominance") ? 2 : 1,
      WIS.Cultivation.Xiuzhen?.has(state, "kongNieZhang") ? 10 : 1,
      WIS.Core.Effects.product("immortalTreasureChance", "sourceMultiplier", state),
      WIS.Meta.Treasures?.getTreasureChanceMultiplier?.(state) ?? WIS.Power.ScaleLogic.treasureChanceMultiplier()
    ]),state);
  }

  function activeRootRequirementMultiplier() {
    if (!state.qiRefiningUnlocked) return 1;
    return permanentRootDefinition().requirementMultiplier;
  }

  function realmRequirementMultiplier(stackCount) {
    return Math.pow(activeRootRequirementMultiplier(), Math.min(3, Math.max(0, stackCount)));
  }

  function activeRootName() {
    return permanentRootDefinition().name;
  }

  function permanentRootDefinition() {
    return REINCARNATION_ROOTS[state.permanentRootLevel]
      ?? (hasAchievement("seizeFoundation")
        ? { name: "中品灵根", manaMultiplier: 1.15, requirementMultiplier: 1.05 }
        : { name: "下品灵根", manaMultiplier: 1.1, requirementMultiplier: 1.1 });
  }

  function effectiveScatterRebuildLevel() {
    return Math.max(state.scatterRebuildLevel, state.reincarnationEffectLevel);
  }

  function hasReachedMahayanaThisRun() {
    return immortalCultivationActive() && state.advancedRealmLevel >= MAHAYANA_ADVANCED_REALM_LEVEL;
  }

  function canScatterAndRebuild() {
    return immortalCultivationActive() && state.goldenCoreUnlocked &&
      !hasReachedMahayanaThisRun() && effectiveScatterRebuildLevel() < 3;
  }

  function canReincarnate() {
    return immortalCultivationActive() && state.advancedRealmLevel >= 1 &&
      !hasReachedMahayanaThisRun() && state.reincarnationLevel < 3;
  }

  function nextRealmRequirementStackCount() {
    if (!state.qiRefiningUnlocked) return 0;
    if (!state.foundationUnlocked) return 1;
    if (!state.goldenCoreUnlocked) return 2;
    return ADVANCED_REALMS[state.advancedRealmLevel] &&
      advancedRealmResource(state.advancedRealmLevel) === "mana"
      ? state.advancedRealmLevel + 3
      : 0;
  }

  function foundationCost() {
    if (qiRefiningChallengeActive()) return qiLayerRequirement(state.currentQiLayer + 1);
    return mul(FOUNDATION_BASE_COST, realmRequirementMultiplier(1)).round();
  }

  function goldenCoreCost() {
    return mul(goldenCoreBaseCost(), realmRequirementMultiplier(2)).round();
  }

  function goldenCoreBaseCost() {
    return mul(GOLDEN_CORE_BASE_COST, additiveLevelMultiplier(effectiveScatterRebuildLevel(), 2));
  }

  function advancedRealmResource(index) {
    return index >= IMMORTAL_POWER_CONFIG.unlockAdvancedRealmLevel ? "immortalPower" : "mana";
  }

  function immortalPowerRealmCost(index) {
    const key = ADVANCED_REALMS[index]?.key;
    return IMMORTAL_POWER_CONFIG.realmCosts[key] ?? ZERO;
  }

  function advancedRealmManaCost(index) {
    return mul(advancedRealmBaseCost(index), realmRequirementMultiplier(index + 3)).round();
  }

  function advancedRealmCost(index) {
    return advancedRealmResource(index) === "immortalPower"
      ? immortalPowerRealmCost(index)
      : advancedRealmManaCost(index);
  }

  function advancedRealmBaseCost(index) {
    const scatterDiscount = index === 0 ? Math.max(0.1, 1 - 0.2 * effectiveScatterRebuildLevel()) : 1;
    return mul(ADVANCED_REALMS[index].baseCost, scatterDiscount);
  }

  function nextRealmCost() {
    if (!state.qiRefiningUnlocked) return ZERO;
    if (!state.foundationUnlocked) return foundationCost();
    if (!state.goldenCoreUnlocked) return goldenCoreCost();
    return ADVANCED_REALMS[state.advancedRealmLevel]
      ? advancedRealmCost(state.advancedRealmLevel)
      : ZERO;
  }

  function nextRealmResource() {
    if (!state.qiRefiningUnlocked) return "power";
    if (!state.foundationUnlocked || !state.goldenCoreUnlocked) return "mana";
    return ADVANCED_REALMS[state.advancedRealmLevel]
      ? advancedRealmResource(state.advancedRealmLevel)
      : null;
  }

  function manaProgressReferenceCost() {
    if (!state.qiRefiningUnlocked) return ZERO;
    if (!state.foundationUnlocked) return foundationCost();
    if (!state.goldenCoreUnlocked) return goldenCoreCost();
    if (!ADVANCED_REALMS[state.advancedRealmLevel]) return ZERO;
    return advancedRealmManaCost(state.advancedRealmLevel);
  }

  function breathingRealmConfig() {
    return BREATHING_REALM_CONFIGS[cultivationRealmLevel()] ?? BREATHING_REALM_CONFIGS[1];
  }

  function breathingManaDecayMultiplier(currentMana = stockValue('mana')) {
    if (!manaRealmBottleneckActive()) return ONE;
    const { manaScale } = breathingRealmConfig();
    return onePlusRatioPower(currentMana,manaScale,-.25);
  }

  function rawBaseBreathingManaGain(currentMana = stockValue('mana'), currentJoules = stockValue('joules')) {
    if(quantityValue(currentJoules)?WIS.Core.Amount.compare(currentJoules,3000)<0:lt(currentJoules,3000))return ZERO;
    const { base } = breathingRealmConfig();
    const jMagnitude = quantityValue(currentJoules)?WIS.Core.AmountFormulas.logRatio(currentJoules,3000):log10(div(currentJoules,3000));
    const jCurve = pow(add(ONE, jMagnitude), breathingJCurveExponent());
    return mul(mul(base, jCurve), breathingManaDecayMultiplier(currentMana));
  }

  function baseBreathingManaGain(currentMana = stockValue('mana')) {
    return rawBaseBreathingManaGain(currentMana).floor();
  }

  function effectiveBaseBreathingManaGain(currentMana = stockValue('mana')) {
    const rawBase = rawBaseBreathingManaGain(currentMana);
    const flooredBase = rawBase.floor();
    return gt(flooredBase, ZERO) ? flooredBase : rawBase;
  }

  function breathingJCurveExponent() {
    let exponent = 3;
    if (state.manaLiquefactionUnlocked) exponent += 0.3;
    if (state.manaSolidificationUnlocked) exponent += 0.4;
    if (state.abundantAuraUnlocked) {
      exponent += 0.8;
      if (state.manaLiquefactionUnlocked) exponent += 0.4;
      if (state.manaSolidificationUnlocked) exponent += 0.6;
    }
    return exponent + WIS.Core.Effects.values("breathingJCurve", "sourceAdditive", state)
      .reduce((total, value) => total + value, 0);
  }

  function breathingManaGain(currentMana = stockValue('mana')) {
    if (!immortalCultivationActive() || !state.qiRefiningUnlocked) return ZERO;
    const breathingSource = breathingManaSource(currentMana);
    return gt(breathingSource, ZERO)
      ? finalManaGainFromSources([breathingSource], currentMana, [scatterRebuildManaMultiplier()])
      : ZERO;
  }

  function breathingManaSource(currentMana = stockValue('mana')) {
    if (!immortalCultivationActive() || !state.qiRefiningUnlocked) return ZERO;
    return calculateSourceGain({
      base: effectiveBaseBreathingManaGain(currentMana),
      multipliers: WIS.Core.Effects.values("breathing", "sourceMultiplier", state),
      exponents: WIS.Core.Effects.values("breathing", "sourceExponent", state)
    });
  }

  function voidRefiningToQiExponent() {
    return WIS.Core.Effects.value("voidRefiningToQi", state);
  }

  function auraControlPotentialMultiplier(
    currentPower = dynamicStockValue('power')
  ) {
    return add(ONE, mul("1.5", resourceMagnitude(currentPower, "3.033e15")));
  }

  function auraControlMultiplier() {
    return WIS.Core.Effects.value("auraControl", state);
  }

  function immortalRealmDivineAbilityPotentialMultiplier(
    currentJoules = dynamicStockValue('joules')
  ) {
    return add(ONE, mul("0.75", resourceMagnitude(currentJoules, "2.092e20")));
  }

  function immortalRealmDivineAbilityMultiplier() {
    return WIS.Core.Effects.value("immortalRealmDivine", state);
  }

  function descendRealmPotentialTreasureMultiplier(
    currentPower = dynamicStockValue('power')
  ) {
    return minBN(10, add(ONE, mul("0.75", resourceMagnitude(currentPower, "8.368e22"))));
  }

  function manaMultiplierGroups(currentMana = stockValue('mana'),boundedBottleneck=false) {
    const groups = WIS.Core.Effects.groups("mana", "regionMultiplier", state);
    (groups["境界"] || (groups["境界"] = [])).push({ name: "当前境界瓶颈", value: cultivationBottleneckManaMultiplier(currentMana,boundedBottleneck) });
    return groups;
  }

  function manaGainMultiplier(currentMana = stockValue('mana'),boundedBottleneck=false) {
    const groups=manaMultiplierGroups(currentMana,boundedBottleneck);
    const batch=WIS.Core.Effects.rateBatch(state);
    if(!batch)return multiplyEffectGroups(groups);
    // Passive and exploration sources share the product only if every
    // resolved factor (including the current bottleneck) matches in order.
    const rows=Object.values(groups).flat();
    return batch.derive('immortal:mana:multiplier',rows.map(row=>row.value),
      ()=>WIS.Core.Formulas.multiply(rows));
  }

  function bottleneckManaMultiplier(requirement, active, currentMana = stockValue('mana'),bounded=false) {
    if (!active || !gt(requirement, ZERO)) return 1;
    const power=bounded?WIS.Core.AmountFormulas.boundedPowerRatio(currentMana,requirement,4):ratioPower(currentMana,requirement,4);
    return div(ONE,add(ONE,mul(1.5,power)));
  }

  function immortalPowerUnlocked() {
    return immortalCultivationActive() &&
      state.advancedRealmLevel >= IMMORTAL_POWER_CONFIG.unlockAdvancedRealmLevel &&
      state.immortalSpiritPowerUnlocked === true;
  }

  function nextImmortalPowerRealmCost() {
    return immortalPowerUnlocked() ? immortalPowerRealmCost(state.advancedRealmLevel) : ZERO;
  }

  function immortalPowerProgressRatio(currentImmortalPower = stockValue('immortalPower')) {
    const requirement = nextImmortalPowerRealmCost();
    if (!gt(requirement, ZERO)) return 0;
    return Math.min(1, Math.max(0, toNumber(quantityValue(currentImmortalPower)?WIS.Core.AmountFormulas.productQuotient([currentImmortalPower],[requirement]):div(maxBN(ZERO,currentImmortalPower),requirement),1)));
  }

  function immortalPowerManaSuppressionExponent(currentImmortalPower) {
    if (WIS.Cultivation.Xiuzhen?.yinYang(state)) return 1;
    if (!immortalPowerUnlocked()) return 1;
    if (state.advancedRealmLevel >= 7) {
      return celestialFiveDeclineExponent(currentImmortalPower);
    }
    return Math.max(
      0,
      1 - IMMORTAL_POWER_CONFIG.manaSuppressionStrength *
        Math.sqrt(immortalPowerProgressRatio(currentImmortalPower))
    );
  }

  function applyImmortalPowerManaSuppression(gain, currentImmortalPower) {
    return applyGainExponent(gain, immortalPowerManaSuppressionExponent(currentImmortalPower));
  }

  function immortalPowerBasePerSecond(currentMana = stockValue('mana')) {
    if (!immortalPowerUnlocked()) return ZERO;
    const { baseMultiplier, manaScale, manaExponent } = IMMORTAL_POWER_CONFIG;
    return mul(baseMultiplier, ratioPower(currentMana, manaScale, manaExponent));
  }

  function immortalPowerMultiplierGroups() {
    return WIS.Core.Effects.groups("immortalPower", "regionMultiplier", state);
  }

  function immortalPowerMultiplier() {
    return multiplyEffectGroups(immortalPowerMultiplierGroups());
  }

  function logarithmicTimeBonus(elapsedSeconds, coefficient, timeScaleSeconds) {
    const elapsed = Math.max(0, Number(elapsedSeconds) || 0);
    const timeScale = Math.max(1, Number(timeScaleSeconds) || ACHIEVEMENT_EFFECT_CONFIG.timeScaleSeconds);
    return coefficient * Math.log2(1 + elapsed / timeScale);
  }

  function goldenNatureImmortalPowerExponentBonus(elapsedSeconds = state.reincarnationElapsedSeconds) {
    return hasAchievement("goldenNature")
      ? logarithmicTimeBonus(
        elapsedSeconds,
        ACHIEVEMENT_EFFECT_CONFIG.goldenNatureExponentPerDoubling,
        ACHIEVEMENT_EFFECT_CONFIG.goldenNatureTimeScaleSeconds
      )
      : 0;
  }

  function greatLuoManaExponentBonus(elapsedSeconds = state.activeChallengeElapsedSeconds) {
    const inThreeCorpseChallenge = ["severEvilCorpse", "severGoodCorpse", "severSelfCorpse"]
      .includes(state.activeChallenge);
    if (!inThreeCorpseChallenge || !hasAchievement("greatLuo")) return 0;
    const config = ACHIEVEMENT_EFFECT_CONFIG;
    const transition = config.greatLuoSlowdownSeconds;
    const early = logarithmicTimeBonus(Math.min(elapsedSeconds, transition),
      config.greatLuoManaExponentPerDoubling, config.greatLuoTimeScaleSeconds);
    return early + logarithmicTimeBonus(elapsedSeconds - transition,
      config.greatLuoLateExponentPerDoubling, transition);
  }

  function selfCorpseImmortalPowerLimitExponent(currentImmortalPower = stockValue('immortalPower')) {
    const config = IMMORTAL_POWER_CONFIG.daluo;
    const progress = resourceMagnitude(currentImmortalPower, config.selfCorpseScale);
    return div(ONE, add(ONE, mul(config.selfCorpseCoefficient, progress)));
  }

  function immortalPowerRegionExponent() {
    const registeredExponent = WIS.Core.Effects.product("immortalPower", "regionExponent", state);
    let challengeAdjustedExponent = registeredExponent;
    if (state.activeChallenge === "severSelfCorpse") {
      challengeAdjustedExponent = mul(challengeAdjustedExponent, selfCorpseImmortalPowerLimitExponent());
    }
    return add(
      add(challengeAdjustedExponent, goldenNatureImmortalPowerExponentBonus()),
      greatLuoManaExponentBonus()
    );
  }

  function immortalPowerBeforeGoogolPenaltyPerSecond(currentMana = stockValue('mana')) {
    const gain = calculateRegionGain([immortalPowerBasePerSecond(currentMana)], {
      multipliers: [immortalPowerMultiplier()],
      exponents: [immortalPowerRegionExponent()]
    });
    return cultivationGain(WIS.Cultivation.Xiuzhen.applyDaoWuYa(state,applyDaoTimeLaw(gain)));
  }

  function immortalPowerPerSecond(currentMana = stockValue('mana')) {
    return applyGoogolPenalty(
      "immortalPower", state.immortalPower,
      immortalPowerBeforeGoogolPenaltyPerSecond(currentMana), state
    );
  }

  function immortalApertureCap() {
    if (state.ultimateImmortalApertureUnlocked) return IMMORTAL_APERTURE_CAP;
    if (state.immortalApertureVIIUnlocked) return 360;
    if (state.immortalApertureVIUnlocked) return 276;
    if (state.immortalApertureVUnlocked) return 192;
    if (state.immortalApertureIVUnlocked) return 108;
    if (state.immortalApertureIIIUnlocked) return 84;
    if (state.immortalApertureIIUnlocked) return 60;
    return IMMORTAL_APERTURE_CONFIG.baseCap;
  }

  function immortalApertureLevelMultiplier(level = state.immortalApertureLevel) {
    const safeLevel = Math.max(0, Math.min(IMMORTAL_APERTURE_CAP, Math.floor(Number(level) || 0)));
    const earlyLevels = Math.min(safeLevel, IMMORTAL_APERTURE_CONFIG.lateRuleStartLevel);
    const lateLevels = Math.max(0, Math.min(
      safeLevel,
      IMMORTAL_APERTURE_CONFIG.ultimateRuleStartLevel
    ) - IMMORTAL_APERTURE_CONFIG.lateRuleStartLevel);
    const ultimateLevels = Math.max(0, safeLevel - IMMORTAL_APERTURE_CONFIG.ultimateRuleStartLevel);
    return Math.pow(IMMORTAL_APERTURE_CONFIG.perLevelMultiplier, earlyLevels) *
      Math.pow(IMMORTAL_APERTURE_CONFIG.latePerLevelMultiplier, lateLevels) *
      Math.pow(IMMORTAL_APERTURE_CONFIG.ultimatePerLevelMultiplier, ultimateLevels);
  }

  function immortalApertureMilestoneMultiplier(level = state.immortalApertureLevel) {
    const safeLevel = Math.max(0, Math.min(IMMORTAL_APERTURE_CAP, Math.floor(Number(level) || 0)));
    const earlyLevels = Math.min(safeLevel, IMMORTAL_APERTURE_CONFIG.lateRuleStartLevel);
    const lateLevels = Math.max(0, Math.min(
      safeLevel,
      IMMORTAL_APERTURE_CONFIG.ultimateRuleStartLevel
    ) - IMMORTAL_APERTURE_CONFIG.lateRuleStartLevel);
    const ultimateLevels = Math.max(0, safeLevel - IMMORTAL_APERTURE_CONFIG.ultimateRuleStartLevel);
    return Math.pow(
      IMMORTAL_APERTURE_CONFIG.milestoneMultiplier,
      Math.floor(earlyLevels / IMMORTAL_APERTURE_CONFIG.milestoneInterval)
    ) * Math.pow(
      IMMORTAL_APERTURE_CONFIG.lateMilestoneMultiplier,
      Math.floor(lateLevels / IMMORTAL_APERTURE_CONFIG.lateMilestoneInterval)
    ) * Math.pow(
      IMMORTAL_APERTURE_CONFIG.ultimateMilestoneMultiplier,
      Math.floor(ultimateLevels / IMMORTAL_APERTURE_CONFIG.ultimateMilestoneInterval)
    );
  }

  function immortalApertureMultiplier(level = state.immortalApertureLevel) {
    return immortalApertureLevelMultiplier(level) * immortalApertureMilestoneMultiplier(level);
  }

  function lawImmortalPowerExponent() {
    let exponent = IMMORTAL_POWER_CONFIG.law.logExponent;
    if (state.threadsOfLawUnlocked) exponent *= IMMORTAL_POWER_CONFIG.law.upgradeExponentMultiplier;
    if (state.lawAffinityUnlocked) exponent *= IMMORTAL_POWER_CONFIG.law.upgradeExponentMultiplier;
    return exponent;
  }

  function lawImmortalPowerActualExponent(currentMana = stockValue('mana')) {
    const config = IMMORTAL_POWER_CONFIG.law;
    const progress = resourceMagnitude(currentMana, config.manaScale);
    const decay = pow(div(progress, config.decayScale), config.decayExponent);
    return add(
      config.limitingExponent,
      div(
        sub(lawImmortalPowerExponent(), config.limitingExponent),
        add(ONE, decay)
      )
    );
  }

  function lawImmortalPowerPotentialMultiplier(currentMana = stockValue('mana')) {
    const progress = resourceMagnitude(currentMana, IMMORTAL_POWER_CONFIG.law.manaScale);
    const multiplier = add(ONE, pow(progress, lawImmortalPowerActualExponent(currentMana)));
    const finalMultiplier = state.lawOriginUnlocked
      ? pow(multiplier, IMMORTAL_POWER_CONFIG.daluo.lawOriginExponent)
      : multiplier;
    return daoAncestorActive() && state.daoLawUnityUnlocked
      ? pow(finalMultiplier, DAO_ANCESTOR_CONFIG.lawMultiplierExponent)
      : finalMultiplier;
  }

  function lawImmortalPowerMultiplier(currentMana = stockValue('mana')) {
    if (!state.lawUnlocked || state.activeChallenge === "severSelfCorpse") return ONE;
    return lawImmortalPowerPotentialMultiplier(currentMana);
  }

  function trinityImmortalPowerMultiplier(
    currentJoules = dynamicStockValue('joules')
  ) {
    if (!state.trinityUnlocked) return ONE;
    const config = IMMORTAL_POWER_CONFIG.daluo;
    const magnitude = resourceMagnitude(currentJoules, config.trinityJoulesScale);
    return add(ONE, pow(magnitude, config.trinityExponent));
  }

  function unityWithDaoExponent(currentImmortalPower = stockValue('immortalPower')) {
    if (!state.unityWithDaoUnlocked) return ONE;
    const config = IMMORTAL_POWER_CONFIG.daluo;
    const magnitude = resourceMagnitude(currentImmortalPower, IMMORTAL_POWER_CONFIG.realmCosts.daluo);
    return add(ONE, div(
      mul(config.unityWithDaoMaximumBonus, magnitude),
      add(magnitude, config.unityWithDaoSaturation)
    ));
  }

  function lawCrystalFilamentExponentFromMultiplier(lawMultiplier) {
    const config = IMMORTAL_POWER_CONFIG.daluo;
    const magnitude = log10(maxBN(ONE, lawMultiplier));
    return add(ONE, div(
      mul(config.lawCrystalMaximumBonus, magnitude),
      add(magnitude, config.lawCrystalSaturation)
    ));
  }

  function lawCrystalFilamentDetails(currentMana = stockValue('mana')) {
    const lawMultiplier = lawImmortalPowerMultiplier(currentMana);
    const magnitude = log10(maxBN(ONE, lawMultiplier));
    return Object.freeze({
      lawMultiplier,
      magnitude,
      exponent: lawCrystalFilamentExponentFromMultiplier(lawMultiplier),
      maximumExponent: add(ONE, IMMORTAL_POWER_CONFIG.daluo.lawCrystalMaximumBonus)
    });
  }

  function lawCrystalFilamentPowerExponent(currentMana = stockValue('mana')) {
    return state.lawCrystalFilamentUnlocked ? lawCrystalFilamentDetails(currentMana).exponent : ONE;
  }

  function spiritCaptureReturnMultiplier(currentImmortalPower = stockValue('immortalPower')) {
    if (!state.spiritCaptureReturnUnlocked) return ONE;
    const config = IMMORTAL_POWER_CONFIG.spiritCaptureReturn;
    const numerator = resourceMagnitude(currentImmortalPower, config.immortalPowerScale);
    const denominator = resourceMagnitude(config.targetImmortalPower, config.immortalPowerScale);
    const progress = gt(denominator, ZERO)
      ? minBN(ONE, maxBN(ZERO, div(numerator, denominator)))
      : ZERO;
    return minBN(
      config.maximumMultiplier,
      maxBN(ONE, add(ONE, mul(2, pow(progress, config.exponent))))
    );
  }

  function spiritDomainJSource(currentImmortalPower = stockValue('immortalPower')) {
    if (!immortalCultivationActive() || !state.spiritDomainUnlocked) return ZERO;
    const config = IMMORTAL_POWER_CONFIG.spiritDomain;
    const source = calculateSourceGain({
      base: mul(config.baseJoules, onePlusRatioPower(currentImmortalPower,config.immortalPowerScale,config.exponent)),
      multipliers: WIS.Core.Effects.values("spiritDomain", "sourceMultiplier", state)
    });
    return daoAncestorActive() && state.daoDomainUnlocked
      ? pow(source, daoDomainExponent(currentImmortalPower))
      : source;
  }

  function soulQualitativeChangeMultiplier(currentImmortalPower = stockValue('immortalPower')) {
    return state.soulQualitativeChangeUnlocked
      ? add(ONE, ratioPower(currentImmortalPower,IMMORTAL_POWER_CONFIG.soulQualitativeChange.immortalPowerScale,IMMORTAL_POWER_CONFIG.soulQualitativeChange.exponent))
      : 1;
  }

  function fiveElementsTreasureCount() {
    return currentImprintCount("fiveElementsTreasure");
  }

  function fiveElementsTreasureRawMultiplier() {
    if(WIS.Core.Amount?.enabled())return WIS.Meta.Treasures.affineQuantity(state,'fiveElementsTreasure',FIVE_ELEMENTS_TREASURE_CONFIG.perItemAdditive,1);
    return add(
      ONE,
      mul(FIVE_ELEMENTS_TREASURE_CONFIG.perItemAdditive, fiveElementsTreasureCount())
    );
  }

  function fiveElementsTreasureInternalExponent() {
    const count=WIS.Core.Amount?.enabled()?WIS.Meta.Treasures.quantity(state,'fiveElementsTreasure'):fiveElementsTreasureCount();
    if(quantityValue(count)){const A=WIS.Core.Amount,F=WIS.Core.AmountFormulas;return add(FIVE_ELEMENTS_TREASURE_CONFIG.minimumInternalExponent,F.productQuotient([FIVE_ELEMENTS_TREASURE_CONFIG.internalExponentRange,FIVE_ELEMENTS_TREASURE_CONFIG.internalExponentScale],[A.add(count,FIVE_ELEMENTS_TREASURE_CONFIG.internalExponentScale)]));}
    return add(
      FIVE_ELEMENTS_TREASURE_CONFIG.minimumInternalExponent,
      div(
        FIVE_ELEMENTS_TREASURE_CONFIG.internalExponentRange,
        add(ONE, div(count, FIVE_ELEMENTS_TREASURE_CONFIG.internalExponentScale))
      )
    );
  }

  function fiveElementsTreasureMultiplierBeforeDecline() {
    if (!state.fiveElementsTreasureUnlocked) return ONE;
    const raw=fiveElementsTreasureRawMultiplier(),exponent=fiveElementsTreasureInternalExponent();return quantityValue(raw)?WIS.Core.AmountFormulas.power(raw,exponent):pow(raw,exponent);
  }

  function fiveElementsTreasureChance(count = fiveElementsTreasureCount()) {
    return decayingChance(
      FIVE_ELEMENTS_TREASURE_CONFIG.baseChance,
      FIVE_ELEMENTS_TREASURE_CONFIG.chanceDecay,
      count,
      immortalTreasureChanceMultiplierBN()
    );
  }

  function immortalCrystalCount() {
    return currentImprintCount("immortalCrystal");
  }

  function immortalCrystalChance(count = immortalCrystalCount()) {
    const currentCount = maxBN(ZERO, BN(count)).floor();
    return multipliedChance([
      IMMORTAL_CRYSTAL_CONFIG.baseChance,
      pow(add(ONE, div(currentCount, IMMORTAL_CRYSTAL_CONFIG.decayScale)), IMMORTAL_CRYSTAL_CONFIG.decayExponent),
      immortalTreasureChanceMultiplierBN()
    ]);
  }

  function immortalCrystalIncrement(count = immortalCrystalCount()) {
    const currentCount = maxBN(ZERO, BN(count)).floor();
    return mul(
      IMMORTAL_CRYSTAL_CONFIG.perItemAdditive,
      pow(
        add(ONE, div(currentCount, IMMORTAL_CRYSTAL_CONFIG.decayScale)),
        IMMORTAL_CRYSTAL_CONFIG.decayExponent
      )
    );
  }

  // Extend the prefix in the original addition order. Small counts do not
  // need all 2048 powers on first activation. Larger counts still use the same tail.
  const IMMORTAL_CRYSTAL_EXACT_SUM_LIMIT = 2048;
  const immortalCrystalExactPrefix = [0];
  let cachedImmortalCrystalMultiplierCount = null;
  let cachedImmortalCrystalMultiplierValue = ONE;
  function immortalCrystalExactIncrementPrefix(count) {
    for (let index = immortalCrystalExactPrefix.length - 1; index < count; index += 1) {
      immortalCrystalExactPrefix.push(
        immortalCrystalExactPrefix[index] +
        toNumber(div(
          immortalCrystalIncrement(index),
          IMMORTAL_CRYSTAL_CONFIG.perItemAdditive
        ), 0)
      );
    }
    return immortalCrystalExactPrefix;
  }

  function immortalCrystalIncrementSum(start, end) {
    if(quantityValue(start)||quantityValue(end)){
      const A=WIS.Core.Amount,F=WIS.Core.AmountFormulas,lower=A.from(start),upper=A.compare(end,lower)>0?A.from(end):lower;
      if(A.compare(upper,lower)<=0)return ZERO;
      const scale=BN(IMMORTAL_CRYSTAL_CONFIG.decayScale),exponent=IMMORTAL_CRYSTAL_CONFIG.decayExponent,normalized=(value,offset=0)=>onePlusRatioPower(value,scale,exponent-offset);
      const integral=exponent===-1?mul(scale,mul(F.logRatio(A.add(scale,upper),A.add(scale,lower)),Math.LN10)):mul(div(pow(scale,-exponent),exponent+1),F.powerIncrement(A.add(scale,lower),A.subtract(upper,lower),exponent+1));
      const endpoint=mul(sub(normalized(lower),normalized(upper)),.5),first=value=>mul(div(exponent,scale),normalized(value,1)),third=value=>mul(div(exponent*(exponent-1)*(exponent-2),pow(scale,3)),normalized(value,3));
      return maxBN(0,add(add(integral,endpoint),sub(div(sub(first(upper),first(lower)),12),div(sub(third(upper),third(lower)),720))));
    }
    const lower = maxBN(ZERO, BN(start));
    const upper = maxBN(lower, BN(end));
    if (!gt(upper, lower)) return ZERO;
    const scale = BN(IMMORTAL_CRYSTAL_CONFIG.decayScale);
    const exponent = IMMORTAL_CRYSTAL_CONFIG.decayExponent;
    const normalized = (value, powerOffset = 0) =>
      pow(add(ONE, div(value, scale)), exponent - powerOffset);
    const integral = exponent === -1
      ? mul(scale, mul(log10(div(add(scale, upper), add(scale, lower))), Math.LN10))
      : mul(
        div(scale, exponent + 1),
        sub(normalized(upper, -1), normalized(lower, -1))
      );
    const endpointCorrection = mul(sub(normalized(lower), normalized(upper)), 0.5);
    const firstDerivative = (value) => mul(div(exponent, scale), normalized(value, 1));
    const thirdDerivative = (value) =>
      mul(
        div(exponent * (exponent - 1) * (exponent - 2), pow(scale, 3)),
        normalized(value, 3)
      );
    return maxBN(ZERO, add(
      add(integral, endpointCorrection),
      sub(
        div(sub(firstDerivative(upper), firstDerivative(lower)), 12),
        div(sub(thirdDerivative(upper), thirdDerivative(lower)), 720)
      )
    ));
  }

  let cachedImmortalCrystalQuantityKey=null,cachedImmortalCrystalQuantityValue=ONE;
  function immortalCrystalMultiplier(count = WIS.Core.Amount?.enabled()?WIS.Meta.Treasures.quantity(state,'immortalCrystal'):immortalCrystalCount()) {
    if(quantityValue(count)){
      const A=WIS.Core.Amount,target=A.integerPart(count);
      if(!target.tail.length)return immortalCrystalMultiplier(A.project(target));
      const key=JSON.stringify([A.serialize(target),WIS.Core.BigNum.coordinateArithmetic.active(),runtime.getMathPolicy()]);
      if(key===cachedImmortalCrystalQuantityKey)return cachedImmortalCrystalQuantityValue;
      const exact=A.compare(target,IMMORTAL_CRYSTAL_EXACT_SUM_LIMIT)>=0?IMMORTAL_CRYSTAL_EXACT_SUM_LIMIT:Math.max(0,Math.floor(A.project(target).toNumber()));
      let sum=BN(immortalCrystalExactIncrementPrefix(exact)[exact]);if(A.compare(target,exact)>0)sum=add(sum,immortalCrystalIncrementSum(A.from(exact),target));
      const value=add(1,mul(IMMORTAL_CRYSTAL_CONFIG.perItemAdditive,sum));cachedImmortalCrystalQuantityKey=key;cachedImmortalCrystalQuantityValue=value;return value;
    }
    const targetCount = maxBN(ZERO, BN(count)).floor();
    if (cachedImmortalCrystalMultiplierCount !== null &&
        eq(targetCount, cachedImmortalCrystalMultiplierCount)) return cachedImmortalCrystalMultiplierValue;
    const exactCount = gte(targetCount, IMMORTAL_CRYSTAL_EXACT_SUM_LIMIT)
      ? IMMORTAL_CRYSTAL_EXACT_SUM_LIMIT
      : Math.max(0, Math.floor(toNumber(targetCount, 0)));
    let incrementSum = BN(immortalCrystalExactIncrementPrefix(exactCount)[exactCount]);
    if (gt(targetCount, exactCount)) {
      incrementSum = add(incrementSum, immortalCrystalIncrementSum(exactCount, targetCount));
    }
    cachedImmortalCrystalMultiplierCount = targetCount;
    cachedImmortalCrystalMultiplierValue = add(
      ONE,
      mul(IMMORTAL_CRYSTAL_CONFIG.perItemAdditive, incrementSum)
    );
    return cachedImmortalCrystalMultiplierValue;
  }

  function logarithmicRealmProgress(currentValue, startRequirement, endRequirement) {
    const start = BN(startRequirement);
    const end = BN(endRequirement);
    if (!gt(start, ZERO) || !gt(end, start)) return 0;
    if(quantityValue(currentValue)){const A=WIS.Core.Amount,F=WIS.Core.AmountFormulas;if(A.compare(currentValue,end)>=0)return 1;if(A.compare(currentValue,start)<=0)return 0;return Math.min(1,Math.max(0,toNumber(div(F.logRatio(currentValue,start),log10(div(end,start))),0)));}
    const current = maxBN(start, currentValue);
    return Math.min(1, Math.max(0,
      toNumber(div(sub(log10(current), log10(start)), sub(log10(end), log10(start))), 0)
    ));
  }

  function currentDeclineValue(key,compute) {
    if(!WIS.Core.Amount?.enabled() || runtime.getMathPolicy()!==runtime.MathPolicy.ONLINE_EXACT ||
       WIS.Core.BigNum.coordinateArithmetic.active())return compute();
    return WIS.Core.Effects.memoFrozen(key,compute,state);
  }
  function celestialFiveDeclineBaseExponent(currentImmortalPower) {
    const E=WIS.Core.Effects;
    if(currentImmortalPower===undefined)
      return currentDeclineValue("immortal.celestialFiveDeclineBaseExponent.stock",()=>celestialFiveDeclineBaseExponentUncached(stockValue('immortalPower')));
    const run=()=>celestialFiveDeclineBaseExponentUncached(currentImmortalPower);
    return currentImmortalPower===state.immortalPower?E.memoFrozen("immortal.celestialFiveDeclineBaseExponent",run,state):run();
  }
  function celestialFiveDeclineBaseExponentUncached(currentImmortalPower) {
    if (WIS.Cultivation.Xiuzhen?.yinYang(state)) return 1;
    const level = Math.max(0, Math.floor(Number(state.advancedRealmLevel) || 0));
    const immortalPower = quantityValue(currentImmortalPower)?currentImmortalPower:maxBN(ZERO,currentImmortalPower);
    const realmCosts = IMMORTAL_POWER_CONFIG.realmCosts;
    const goldenImmortalEndExponent = 1 - CELESTIAL_FIVE_DECLINES_CONFIG.goldenImmortalLoss;
    if (level === 7) {
      const progress = logarithmicRealmProgress(
        immortalPower,
        realmCosts.goldenImmortal,
        realmCosts.taiyi
      );
      return 1 - CELESTIAL_FIVE_DECLINES_CONFIG.goldenImmortalLoss * Math.sqrt(progress);
    }
    if (level === 8) {
      const progress = logarithmicRealmProgress(
        immortalPower,
        realmCosts.taiyi,
        realmCosts.daluo
      );
      return goldenImmortalEndExponent -
        CELESTIAL_FIVE_DECLINES_CONFIG.taiyiLoss * Math.sqrt(progress);
    }
    if (level === 9) {
      const progress = logarithmicRealmProgress(
        immortalPower,
        realmCosts.daluo,
        realmCosts.daoAncestor
      );
      return goldenImmortalEndExponent - CELESTIAL_FIVE_DECLINES_CONFIG.taiyiLoss -
        CELESTIAL_FIVE_DECLINES_CONFIG.daluoLoss * Math.sqrt(progress);
    }
    return 1;
  }

  function celestialFiveDeclineExponent(currentImmortalPower) {
    const E=WIS.Core.Effects;
    if(currentImmortalPower===undefined)
      return currentDeclineValue("immortal.celestialFiveDeclineExponent.stock",()=>celestialFiveDeclineExponentUncached());
    const run=()=>celestialFiveDeclineExponentUncached(currentImmortalPower);
    return currentImmortalPower===state.immortalPower?E.memoFrozen("immortal.celestialFiveDeclineExponent",run,state):run();
  }
  function celestialFiveDeclineExponentUncached(currentImmortalPower) {
    const base = celestialFiveDeclineBaseExponent(currentImmortalPower);
    return state.flawlessJadeBodyUnlocked
      ? 1 - (1 - base) * CELESTIAL_FIVE_DECLINES_CONFIG.flawlessJadeBodyReduction
      : base;
  }

  function applyCelestialFiveDeclineToMultiplier(multiplier, currentImmortalPower) {
    if (!isFiniteBN(multiplier) || isNaNBN(multiplier)) return ONE;
    const value = BN(multiplier);
    if (lt(value, ZERO)) return ONE;
    if (eq(value, ZERO)) return ZERO;
    return pow(value, celestialFiveDeclineExponent(currentImmortalPower));
  }

  function nextImmortalPowerProgressBoundary(currentImmortalPower = state.immortalPower) {
    const requirement = nextImmortalPowerRealmCost();
    const current = maxBN(ZERO, currentImmortalPower);
    if (!isFiniteBN(requirement) || !gt(requirement, ZERO) || gte(current, requirement)) return null;
    const step = mul(requirement, IMMORTAL_POWER_REALM_PROGRESS_STEP);
    if (!isFiniteBN(step) || !gt(step, ZERO)) return null;
    const completedSteps = div(current, step).floor();
    let boundary = minBN(requirement, mul(add(completedSteps, ONE), step));
    if (!gt(boundary, current)) boundary = minBN(requirement, add(boundary, step));
    return isFiniteBN(boundary) && gt(boundary, current) ? boundary : null;
  }

  function celestialDeclineActive() {
    return !WIS.Cultivation.Xiuzhen?.yinYang(state) && immortalPowerUnlocked() && gt(nextImmortalPowerRealmCost(), ZERO);
  }

  function celestialDeclineExponent(currentImmortalPower) {
    if (WIS.Cultivation.Xiuzhen?.yinYang(state)) return 1;
    // 道祖彻底超脱天人五衰；不是缓解，也不再让任何五衰标记效果参与四类资源结算。
    if (daoAncestorActive()) return 1;
    if (!celestialDeclineActive()) return 1;
    if (state.advancedRealmLevel >= 7) {
      return celestialFiveDeclineExponent(currentImmortalPower);
    }
    return 1 - 0.16 * Math.sqrt(immortalPowerProgressRatio(currentImmortalPower));
  }

  function applyCelestialDecline(gain, currentMana = stockValue('mana'), pressureGain = 0) {
    return applyImmortalPowerManaSuppression(gain);
  }

  function manaRealmBottleneckActive() {
    return immortalCultivationActive() && state.qiRefiningUnlocked &&
      state.advancedRealmLevel < IMMORTAL_POWER_CONFIG.unlockAdvancedRealmLevel && gt(manaProgressReferenceCost(), ZERO);
  }

  function cultivationBottleneckManaMultiplier(currentMana = stockValue('mana'),bounded=false) {
    if (!manaRealmBottleneckActive()) return 1;
    const requirement = manaProgressReferenceCost();
    return gt(requirement, ZERO) ? bottleneckManaMultiplier(requirement, true, currentMana,bounded) : 1;
  }

  function scatterRebuildManaMultiplier() {
    return additiveLevelMultiplier(effectiveScatterRebuildLevel(), 1.5);
  }

  function naturalTreasureRawManaMultiplier() {
    const level=WIS.Cultivation.ExplorationProgress.levelWords(state);
    const perLevel=TREASURE_MANA_DIMINISHING_CONFIG.naturalTreasurePerLevel;
    const A=WIS.Core.Amount;
    if(A?.enabled())return A.multiply(A.add(1,A.scale(A.fromParts(0,level),perLevel)),
      WIS.Meta.Treasures.affineQuantity(state,'xuTianDing',.02,1));
    return mul(add(ONE,mul(WIS.Meta.TreasureLedger.value(level),perLevel)),xuTianDingMultiplier());
  }

  function naturalTreasureManaDiminishingExponent() {
    return diminishingMultiplierExponent(
      naturalTreasureRawManaMultiplier(),
      TREASURE_MANA_DIMINISHING_CONFIG.naturalTreasureCoefficient
    );
  }

  function naturalTreasureManaMultiplier() {
    return applyDiminishingMultiplier(
      naturalTreasureRawManaMultiplier(),
      TREASURE_MANA_DIMINISHING_CONFIG.naturalTreasureCoefficient
    );
  }

  function naturalTreasureUpgradeChance(level = state.naturalTreasureLevel) {
    // Legacy diagnostic accessor: production consumes independent progress.
    // Read the committed finite-progress requirement; diagnostics must not
    // rebuild the high-precision cumulative boundary.
    if (!WIS.Cultivation.ExplorationProgress.belowCap(state)) return ZERO;
    const progress=WIS.Cultivation.ExplorationProgress.ensure(state);
    const demand=BN(progress.natural?.requirement);
    return demand.isFinite() && gt(demand,ZERO) ? div(ONE,demand) : ZERO;
  }

  function naturalTreasureLevelCap() {
    return WIS.Meta.TreasureLedger.value(WIS.Cultivation.ExplorationProgress.capWords(state));
  }

  function xuTianDingCount() {
    return currentImprintCount("xuTianDing");
  }

  function xuTianDingMultiplier() {
    if(WIS.Core.Amount?.enabled())return WIS.Meta.Treasures.affineValue(state,'xuTianDing',.02,1);
    return add(ONE, mul(xuTianDingCount(), 0.02));
  }

  function xuTianDingChance(count = xuTianDingCount()) {
    return decayingChance(TREASURE_RULES.xuTianDing.baseChance, TREASURE_RULES.xuTianDing.q, count, immortalTreasureChanceMultiplierBN());
  }

  function wanYaoFanCount() {
    return currentImprintCount("wanYaoFan");
  }

  function wanYaoFanMultiplier() {
    return WIS.Core.Effects.value("wanYaoFan", state);
  }

  function wanYaoFanChance(count = wanYaoFanCount()) {
    return decayingChance(TREASURE_RULES.wanYaoFan.baseChance, TREASURE_RULES.wanYaoFan.q, count, immortalTreasureChanceMultiplierBN());
  }

  function phantomHeavenMirrorCount() {
    return currentImprintCount("phantomHeavenMirror");
  }

  function phantomHeavenMirrorChance(count = phantomHeavenMirrorCount()) {
    return decayingChance(TREASURE_RULES.phantomHeavenMirror.baseChance, TREASURE_RULES.phantomHeavenMirror.q, count, immortalTreasureChanceMultiplierBN());
  }

  function phantomHeavenMirrorLoadMultiplier(count = WIS.Core.Amount?.enabled()?WIS.Meta.Treasures.quantity(state,'phantomHeavenMirror'):phantomHeavenMirrorCount()) {
    if(quantityValue(count))return WIS.Core.AmountFormulas.powerWithExponent(WIS.Core.Amount.from(2),count);
    return pow(2, maxBN(ZERO, BN(count)));
  }

  function mysticHeavenSacredTreeCount() {
    return currentImprintCount("mysticHeavenSacredTree");
  }

  function mysticHeavenSacredTreeChance(count = mysticHeavenSacredTreeCount()) {
    return decayingChance(TREASURE_RULES.mysticHeavenSacredTree.baseChance, TREASURE_RULES.mysticHeavenSacredTree.q, count, immortalTreasureChanceMultiplierBN());
  }

  function mysticHeavenSpiritSlayingSwordCount() {
    return currentImprintCount("mysticHeavenSpiritSlayingSword");
  }

  function mysticHeavenSpiritSlayingSwordChance(count = mysticHeavenSpiritSlayingSwordCount()) {
    return decayingChance(TREASURE_RULES.mysticHeavenSpiritSlayingSword.baseChance, TREASURE_RULES.mysticHeavenSpiritSlayingSword.q, count, immortalTreasureChanceMultiplierBN());
  }

  function mysticHeavenSpiritSlayingSwordExponent() {
    return add(
      ONE,
      mul(0.23, smoothPowerSoftcap(
        WIS.Core.Amount?.enabled()?WIS.Core.Effects.productionMagnitude(WIS.Meta.Treasures.quantity(state,'mysticHeavenSpiritSlayingSword'),20):log10(add(ONE,div(mysticHeavenSpiritSlayingSwordCount(),20))),300, 1, 0.70, 6
      ))
    );
  }

  function tianNiPearlCount() {
    return currentImprintCount("tianNiPearl");
  }

  function tianNiPearlRawManaMultiplier() {
    if(WIS.Core.Amount?.enabled())return WIS.Meta.Treasures.affineQuantity(state,'tianNiPearl',.05,1);
    return add(ONE, mul(tianNiPearlCount(), 0.05));
  }

  function tianNiPearlManaDiminishingExponent() {
    return diminishingMultiplierExponent(
      tianNiPearlRawManaMultiplier(),
      TREASURE_MANA_DIMINISHING_CONFIG.tianNiPearlCoefficient
    );
  }

  function tianNiPearlManaMultiplier() {
    return applyDiminishingMultiplier(
      tianNiPearlRawManaMultiplier(),
      TREASURE_MANA_DIMINISHING_CONFIG.tianNiPearlCoefficient
    );
  }

  function tianNiPearlChance(count = tianNiPearlCount()) {
    return decayingChance(TREASURE_RULES.tianNiPearl.baseChance, TREASURE_RULES.tianNiPearl.q, count, immortalTreasureChanceMultiplierBN());
  }

  function mysteriousGreenBottleCount() {
    return currentImprintCount("mysteriousGreenBottle");
  }

  function mysteriousGreenBottleMultiplier() {
    return WIS.Core.Effects.value("mysteriousGreenBottle", state);
  }

  function mysteriousGreenBottleChance(count = mysteriousGreenBottleCount()) {
    return decayingChance(TREASURE_RULES.mysteriousGreenBottle.baseChance, TREASURE_RULES.mysteriousGreenBottle.q, count, immortalTreasureChanceMultiplierBN());
  }

  function fuBaoCount() {
    return currentImprintCount("fuBao");
  }

  function fuBaoChance(count = fuBaoCount()) {
    return decayingChance(TREASURE_RULES.fuBao.baseChance, TREASURE_RULES.fuBao.q, count, immortalTreasureChanceMultiplierBN());
  }

  function fuBaoManaRatio() {
    if(WIS.Core.Amount?.enabled())return WIS.Meta.Treasures.affineValue(state,'fuBao',.002);
    return mul(fuBaoCount(), 0.002);
  }

  function fuBaoExplorationManaBonus(powerCost, explorationAmount = explorationAmountForCost(powerCost)) {
    return mul(mul(EXPLORATION_BASE_MANA, explorationManaAmount(explorationAmount)), fuBaoManaRatio());
  }

  function formatProbability(probability) {
    return formatPercent(probability);
  }

  // A rounded inverse is not necessarily a future event. Keep the failure
  // classification separate from the numeric display helper below.
  function nextBaseManaBoundary() {
    const current = baseBreathingManaGain(), next = add(current, ONE);
    if (!gt(next, current)) return { status: "precision-limited", reason: "indistinguishable-unit" };
    const cost = joulesForNextBaseMana();
    if (!cost.isFinite()) return { status: "precision-limited", reason: "nonfinite-inverse" };
    if (!gt(cost, state.joules)) {
      return { status: "precision-limited", reason: "inverse-not-future" };
    }
    if (lt(rawBaseBreathingManaGain(state.mana, cost).floor(), next))
      return { status: "precision-limited", reason: "forward-check-failed" };
    return { status: "future", cost, current, next };
  }

  // Offline classification only. Production sources still use floor(raw).
  // For fixed other inputs, positive multipliers and the optional +1 source
  // cannot increase log sensitivity beyond the product of these exponents.
  // This bounds ONE quantization unit, not model error or later feedback.
  function offlineManaRounding(raw = rawBaseBreathingManaGain()) {
    const floor = raw.floor();
    if (!gt(floor, ZERO)) return { mode: eq(raw, ZERO) ? "zero" : "fractional", floor };
    const exponents = [
      WIS.Core.Formulas.multiply(WIS.Core.Effects.values("breathing", "sourceExponent", state)),
      circulationSourceExponent(),
      add(WIS.Core.Effects.product("mana", "regionExponent", state), greatLuoManaExponentBonus()),
      daoTimeLawExponent(), immortalPowerManaSuppressionExponent()
    ].map(v => toNumber(v, NaN));
    const elasticity = exponents.reduce((a, b) => a * b, 1);
    const reciprocal = toNumber(div(ONE, floor), NaN);
    const relativeUnit = Math.expm1(Math.log1p(reciprocal) * elasticity);
    const safe = exponents.every(v => Number.isFinite(v) && v >= 0) &&
      Number.isFinite(relativeUnit) && relativeUnit >= 0 && relativeUnit <= 1e-8;
    return { mode: safe ? "bounded-rounding" : "integer", floor, elasticity, relativeUnit };
  }

  function joulesForNextBaseMana() {
    const nextBaseMana = add(baseBreathingManaGain(), ONE);
    const { base } = breathingRealmConfig();
    const curveTarget = pow(div(nextBaseMana, mul(base, breathingManaDecayMultiplier())), 1 / breathingJCurveExponent());
    return maxBN(3000, mul(3000, pow10(sub(curveTarget, ONE)))).ceil();
  }

  function automaticBaseManaSources(currentMana) {
    if (!immortalCultivationActive() || !state.qiRefiningUnlocked) return [];
    const sourceGains = [];
    const circulationSource = currentMana===undefined ? currentCirculationManaSource() : circulationManaSource(currentMana);
    if (gt(circulationSource, ZERO)) sourceGains.push(circulationSource);
    if (hasAchievement("refineTheVoid")) sourceGains.push(1);
    return sourceGains;
  }

  function automaticBaseManaBeforeSuppressionPerSecond(currentMana = stockValue('mana')) {
    const sourceGains = automaticBaseManaSources(currentMana);
    return sourceGains.length > 0
      ? finalManaGainFromSources(sourceGains, currentMana, [], false)
      : ZERO;
  }

  function automaticBaseManaPerSecond(currentMana = stockValue('mana')) {
    return cultivationGain(applyImmortalPowerManaSuppression(
      automaticBaseManaBeforeSuppressionPerSecond(currentMana)
    ));
  }

  function explorationEnabled() {
    return immortalCultivationActive() && state.goldenCoreUnlocked && state.activeChallenge !== "mortalTransformation";
  }

  function automaticExplorationEfficiency() {
    return AUTOMATIC_EXPLORATION_EFFICIENCY * (WIS.Cultivation.Xiuzhen?.has(state, "kongLingYuan") ? 100 : 1);
  }

  function automaticExplorationContext({ cache = true } = {}) {
    if (!explorationEnabled()) return null;
    const powerCost = explorationPowerCostValue();
    if (!state.roamSpiritWorldUnlocked || !state.goldenCoreUnlocked || (quantityValue(powerCost)?WIS.Core.Amount.compare(powerCost,EXPLORATION_MINIMUM_POWER_COST)<0:lt(powerCost,EXPLORATION_MINIMUM_POWER_COST))) return null;
    const fullExplorationAmount = explorationAmountForCost(powerCost, { cache });
    const automaticEfficiency = automaticExplorationEfficiency();
    const explorationAmountPerSecond = mul(fullExplorationAmount, automaticEfficiency);
    return gt(explorationAmountPerSecond, ZERO)
      ? { powerCost, fullExplorationAmount, explorationAmountPerSecond, automaticEfficiency }
      : null;
  }

  function automaticExplorationAmountPerSecond() {
    return automaticExplorationContext()?.explorationAmountPerSecond || ZERO;
  }

  function nextManaProgressBoundary(currentMana = state.mana) {
    if(quantityValue(currentMana)){
      const A=WIS.Core.Amount,current=A.from(currentMana),max=(a,b)=>A.compare(a,b)>=0?A.from(a):A.from(b);
      if(state.advancedRealmLevel>=IMMORTAL_POWER_CONFIG.unlockAdvancedRealmLevel)return A.add(current,A.scale(max(current,IMMORTAL_POWER_CONFIG.manaScale),MANA_REALM_PROGRESS_STEP));
      const requirement=manaProgressReferenceCost();if(!isFiniteBN(requirement)||!gt(requirement,0))return null;
      const step=mul(requirement,MANA_REALM_PROGRESS_STEP);if(!isFiniteBN(step)||!gt(step,0))return null;
      const count=A.integerPart(A.add(A.divide(current,step),'1e-10'));
      let boundary=A.multiply(A.add(count,1),step);
      const tolerance=max(A.scale(max(1,current),Number.EPSILON*8),A.scale(A.from(step),'1e-12'));
      if(A.compare(boundary,A.add(current,tolerance))<=0)boundary=A.add(boundary,step);
      return A.compare(boundary,current)>0?boundary:null;
    }
    const current = maxBN(ZERO, currentMana);
    if (state.advancedRealmLevel >= IMMORTAL_POWER_CONFIG.unlockAdvancedRealmLevel) {
      const reference = maxBN(current, IMMORTAL_POWER_CONFIG.manaScale);
      const boundary = add(current, mul(reference, MANA_REALM_PROGRESS_STEP));
      return isFiniteBN(boundary) && gt(boundary, current) ? boundary : null;
    }
    const requirement = manaProgressReferenceCost();
    if (!isFiniteBN(requirement) || !gt(requirement, ZERO)) return null;
    const step = mul(requirement, MANA_REALM_PROGRESS_STEP);
    if (!isFiniteBN(step) || !gt(step, ZERO)) return null;
    const completedSteps = Math.floor(toNumber(div(current, step), 0) + 1e-10);
    let boundary = mul(completedSteps + 1, step);
    const tolerance = maxBN(mul(maxBN(ONE, current), Number.EPSILON * 8), mul(step, 1e-12));
    if (!gt(boundary, add(current, tolerance))) boundary = add(boundary, step);
    return isFiniteBN(boundary) && gt(boundary, current) ? boundary : null;
  }

  function normalizeManaEvaluation(value) {
    const detail = value && typeof value === "object" && !WIS.Core.BigNum.isDecimal(value) ? value : { mana: value };
    const gain = maxBN(ZERO, detail.mana);
    return {
      detail,
      mana: isNaNBN(gain) || !isFiniteBN(gain) ? ZERO : gain
    };
  }

  function averageLinearManaEvaluations(startEvaluation, endEvaluation) {
    const mana = mul(add(startEvaluation.mana, endEvaluation.mana), 0.5);
    const startDetail = startEvaluation.detail;
    const endDetail = endEvaluation.detail;
    if (!startDetail || !endDetail || WIS.Core.BigNum.isDecimal(startDetail) || WIS.Core.BigNum.isDecimal(endDetail)) {
      return { detail: mana, mana };
    }
    return {
      detail: {
        ...startDetail,
        mana,
        passiveMana: mul(add(
          maxBN(ZERO, startDetail.passiveMana),
          maxBN(ZERO, endDetail.passiveMana)
        ), 0.5),
        explorationMana: mul(add(
          maxBN(ZERO, startDetail.explorationMana),
          maxBN(ZERO, endDetail.explorationMana)
        ), 0.5)
      },
      mana
    };
  }

  // Model75 retains the existing low-realm averaging/segment law. Only its
  // balances, linear fractions and unspent action quota change representation.
  let manualQuantityPreparation=null,manualQuantitySequence=0n;
  function withManualQuantityPreparation(preparation,callback){
    const previous=manualQuantityPreparation;
    manualQuantityPreparation=preparation;
    try{return callback();}finally{manualQuantityPreparation=previous;}
  }
  // One readonly sampled action retains the same segment checkpoints as its
  // formal counterpart. The owner never escapes an evaluation callback.
  function createManaPreviewScope(snapshot) {
    const preparation={id:String(++manualQuantitySequence),checkpoint:null,dirty:false,effects:null};
    let closed=false;
    return Object.freeze({run(callback){
      if(closed)throw Error('Mana preview scope cancelled');
      if(runtime.getState()!==snapshot||!runtime.isEvaluating())throw Error('Mana preview requires its readonly snapshot');
      return withManualQuantityPreparation(preparation,callback);
    },cancel(){closed=true;preparation.checkpoint=null;preparation.effects?.cancel();preparation.effects=null;}});
  }
  function manualPreparationTask(key,factory){
    if(manualQuantityPreparation){const owner=manualQuantityPreparation;return WIS.Core.CertifiedRankMath.task(owner.id+'|'+key,function*(){
      const iterator=factory();let next=iterator.next();while(!next.done){const callback=next.value;const value=yield ()=>{if (owner.effects == null) owner.effects = WIS.Core.Effects.createFrozenScope(runtime.getState());return owner.effects.run(callback);};next=iterator.next(value);}return next.value;
    });}
    const iterator=factory();let next=iterator.next();while(!next.done)next=iterator.next(next.value());return next.value;
  }
  function manaBudgetProofUnavailable(error){
    return ['economic-policy-unresolved','amount-compaction-unresolved','amount-unresolved','rank-cost-unresolved','ledger-capacity'].includes(error.code);
  }

  function projectedManaBudget(fraction,needed,gain){
    const A=WIS.Core.Amount;
    const P=WIS.Core.AmountProducts;
    // Large rational tails can move the stored display head by more than 1e-13.
    // Project the complete operands to short decimals before estimating their ratio.
    const project=(value,up)=>A.project(A.fromParts(0,P.finiteEconomic(A.wordView(value),17,up).words));
    let target,estimate;
    try{
      target=A.multiply(fraction,needed);
      estimate=div(project(target,true),project(gain,false));
    }catch(error){if(manaBudgetProofUnavailable(error))return null;throw error;}
    const mantissa=estimate.mantissa,exponent=estimate.exponent;
    if(!Number.isFinite(mantissa)||mantissa<=0||!Number.isSafeInteger(exponent))return null;
    // Projection only seeds the search. Certify the same decimal that will be spent.
    for(let retry=0;retry<=8;retry++){
      const coefficient=mantissa*(1+4*Number.EPSILON*2**retry);
      const u=coefficient.toPrecision(17)+'e'+exponent;
      try{
        if(A.compare(A.scale(gain,u),target)>=0)return A.from(u);
      }catch(error){if(!manaBudgetProofUnavailable(error))throw error;}
    }
    return null;
  }

  function linearManaBoundaryBudget(fraction,needed,gain){
    const A=WIS.Core.Amount,P=WIS.Core.AmountProducts;
    let ratio;
    try{ratio=A.divide(needed,gain);}
    catch(error){
      if(error.code!=='amount-unresolved'||error.message!=='Quantity quotient requires a single confirmed monomial')throw error;
      const budget=projectedManaBudget(fraction,needed,gain);
      if(budget!==null)return budget;
      // A positive lower bound on the gain gives an upper bound on the budget.
      // Keep the stock and the segment reward exact; only the divisor changes.
      let lower;
      try{
        const {words}=P.finiteEconomic(A.wordView(gain),32,false);
        if(P.termCount(words)!==1)throw error;
        // A decimal power of ten adds no coefficient factors to the segment's
        // existing budget denominator. Symbolic monomials keep their proved bound.
        const decimal=/^([1-9]\d*)e([+-]?\d+)$/.exec(words[0]);
        lower=decimal?A.from('1e'+(BigInt(decimal[2])+BigInt(decimal[1].length-1))):A.fromParts(0,words);
        if(A.compare(lower,0)<=0||A.compare(lower,gain)>0)throw error;
      }catch(proofError){
        if(manaBudgetProofUnavailable(proofError))throw error;
        throw proofError;
      }
      ratio=A.divide(needed,lower);
    }
    return A.multiply(fraction,ratio);
  }

  function settleManaQuantityProgressive(totalBudget,calculateGain,commitBudget,applyToState,linearBudget,maximumBudgetForSegment,googolPenalty,prepareRate){
    const A=WIS.Core.Amount,F=WIS.Core.AmountFormulas,budget=Number(totalBudget);
    if(!Number.isFinite(budget)||budget<0||typeof calculateGain!=='function')throw Object.assign(Error('Manual quantity budget invalid'),{code:'amount-invalid'});
    let remaining=A.from(budget),total=A.from(0),current=stockValue('mana'),segments=0;
    const normalize=value=>{
      const detail=A.isAmount(value)||WIS.Core.BigNum.isDecimal(value)||typeof value!=='object'?{mana:value}:value;
      if(!detail||!('mana' in detail))throw Object.assign(Error('Manual quantity rate missing'),{code:'formula-representation'});
      return {detail,mana:A.from(detail.mana)};
    };
    const evaluate=(fraction,amount)=>manualPreparationTask(
      'manual-mana-sample|'+segments+'|'+JSON.stringify([A.serialize(A.from(fraction)),A.serialize(A.from(amount))]),
      function*(){return normalize(yield ()=>calculateGain(fraction,amount));});
    const average=(a,b)=>({detail:{...a.detail,mana:A.scale(A.add(a.mana,b.mana),.5)},mana:A.scale(A.add(a.mana,b.mana),.5)});
    const result=capped=>({mana:A.project(total),quantities:{mana:total},budgetUsed:A.project(A.subtract(A.from(budget),remaining)),budgetUsedQuantity:A.serialize(A.subtract(A.from(budget),remaining)),segments,capped});
    if(budget===0)return result(false);
    const checkpoint=manualQuantityPreparation?.checkpoint;
    if(checkpoint)({remaining,total,current,segments}=checkpoint);
    if(!checkpoint&&googolPenalty&&linearBudget){
      const initial=evaluate(A.from(budget),current).mana;
      if(A.compare(current,GOOGOL_PENALTY_THRESHOLD)>=0||A.compare(A.add(current,initial),GOOGOL_PENALTY_THRESHOLD)>0){
        total=manualPreparationTask('manual-mana-integral',function*(){
          // Keep the paid-state evaluation snapshot and the completed rate for
          // this one integration. Resuming its proof must not rebuild sources.
          const snapshot=prepareRate?WIS.Core.State.cloneForSimulation(runtime.getState()):null;
          const rate=prepareRate?(yield ()=>runtime.withEvaluationState(snapshot,prepareRate)):calculateGain;
          const integrate=()=>WIS.Power.ScaleLogic.applyResourceSoftcapDynamicRateOverTime(amount=>normalize(rate(1,amount)).mana,current,budget,
            (gain,amount)=>WIS.Core.Penalties.applyGoogolPenalty('mana',amount,gain,state,rate.steppedRate===true),
            {memoizeSamples:!!prepareRate,googolResource:'mana',constantGoogolRawRate:rate.constantRawRate??null,steppedRate:rate.steppedRate===true,
              diminishingGoogolRawRate:rate.diminishingRawRate && (A.project(initial).layer>=2 ||
                (WIS.Meta.Infinity.has(state,'B6') && A.project(initial).gte('1e1000000000'))) ? normalize(rate(1,current)).mana : null});
          const gain=yield ()=>snapshot?runtime.withEvaluationState(snapshot,integrate):integrate();
          return yield ()=>WIS.Simulation.ProductionWindow.precision.continuous(gain).value;
        });
        if(manualQuantityPreparation)manualQuantityPreparation.dirty=true;
        if(applyToState&&A.compare(total,0)>0)WIS.Core.Resources.creditExact('cultivation.immortal.mana',total,state);
        commitBudget(A.from(budget),total,{mana:total},current);remaining=A.from(0);segments=1;return result(false);
      }
    }
    const tolerance=Math.max(Number.EPSILON*budget*16,1e-12);
    const commit=(fraction,gain,evaluation,stock)=>{
      if(A.compare(fraction,0)<=0||A.compare(fraction,remaining)>0)throw Object.assign(Error('Manual action budget overrun'),{code:'amount-budget-unresolved'});
      if(A.compare(fraction,remaining)===0){
        const bounded=WIS.Simulation.ProductionWindow.precision.continuous(A.add(total,gain));
        // Earlier segments and their sampled feedback remain unchanged. Only
        // the last credit can absorb the complete-action directed rounding.
        if(bounded.compacted&&A.compare(bounded.value,total)>=0){gain=A.subtract(bounded.value,total);evaluation={...evaluation,detail:{...evaluation.detail,mana:gain},mana:gain};}
      }
      if(manualQuantityPreparation)manualQuantityPreparation.dirty=true;
      if(applyToState&&A.compare(gain,0)>0)WIS.Core.Resources.creditExact('cultivation.immortal.mana',gain,state);
      commitBudget(fraction,gain,evaluation.detail,stock);total=A.add(total,gain);current=A.add(current,gain);remaining=A.subtract(remaining,fraction);segments++;
      if(manualQuantityPreparation){manualQuantityPreparation.checkpoint={remaining,total,current,segments,state:WIS.Core.State.cloneForSimulation(runtime.getState())};manualQuantityPreparation.dirty=false;manualQuantityPreparation.effects?.cancel();manualQuantityPreparation.effects=null;}
    };
    while(A.compare(remaining,0)>0&&segments<MANA_PROGRESSIVE_MAX_SEGMENTS){
      const segment=manualPreparationTask('manual-mana-segment|'+segments,function*(){
      // Cache only completed pure values in this segment's private iterator.
      // Retain the original yield boundary so reuse adds no scheduling steps.
      let fraction,full,evaluation,initialBoundary;
      let fractionReady=false,fullReady=false,evaluationReady=false,boundaryReady=false;
      const slots=Math.max(1,MANA_PROGRESSIVE_MAX_SEGMENTS-segments);
      return yield ()=>{
      if(!fractionReady){
        const requested=maximumBudgetForSegment(current,remaining,slots);fraction=A.from(requested);
        if(A.compare(fraction,0)<=0)fraction=remaining;
        else {if(A.compare(fraction,tolerance)<0)fraction=A.from(tolerance);if(A.compare(fraction,remaining)>0)fraction=remaining;}
        fractionReady=true;
      }
      if(!fullReady){full=evaluate(fraction,current);fullReady=true;}
      if(!evaluationReady){evaluation=linearBudget&&A.compare(full.mana,0)>0?average(full,evaluate(fraction,A.add(current,full.mana))):full;evaluationReady=true;}
      if(!boundaryReady){initialBoundary=nextManaProgressBoundary(current);boundaryReady=true;}
      let boundary=initialBoundary,needed=boundary?A.subtract(boundary,current):A.from(0);
      let gainTolerance=boundary?A.scale(A.compare(boundary,1)>0?boundary:A.from(1),Number.EPSILON*16):A.from(0);
      if(boundary&&A.compare(gainTolerance,'1e-12')<0)gainTolerance=A.from('1e-12');
      if(linearBudget&&boundary&&A.compare(evaluation.mana,A.add(needed,gainTolerance))>0){
        const reference=A.compare(current,1)>0?current:A.from(1),projected=A.add(current,evaluation.mana),startLog=F.log10(reference),endLog=F.log10(A.compare(projected,reference)>0?projected:reference),span=maxBN(0,sub(endLog,startLog)),estimate=toNumber(div(span,Math.log10(1+MANA_REALM_PROGRESS_STEP)),Infinity);
        if(!Number.isFinite(estimate)||estimate>slots){
          const adaptive=A.from(pow10(add(startLog,div(span,slots)))),delta=A.subtract(adaptive,current);
          if(A.compare(delta,needed)>0){needed=delta;boundary=adaptive;gainTolerance=A.scale(A.compare(boundary,1)>0?boundary:A.from(1),Number.EPSILON*16);if(A.compare(gainTolerance,'1e-12')<0)gainTolerance=A.from('1e-12');}
        }
      }
      if(A.compare(evaluation.mana,0)<=0||!boundary||A.compare(evaluation.mana,A.add(needed,gainTolerance))<=0){return {fraction,gain:evaluation.mana,evaluation};}
      let upper=fraction,upperEvaluation=evaluation;
      if(linearBudget)upper=linearManaBoundaryBudget(fraction,needed,evaluation.mana);
      else {let lower=A.from(0);for(let i=0;i<48;i++){const middle=A.scale(A.add(lower,upper),.5),sample=evaluate(middle,current);if(A.compare(sample.mana,needed)>=0){upper=middle;upperEvaluation=sample;}else lower=middle;}}
      if(A.compare(upper,0)<=0||A.compare(upper,fraction)>=0)return {fraction,gain:evaluation.mana,evaluation};
      return {fraction:upper,gain:needed,evaluation:upperEvaluation};
      };});
      commit(segment.fraction,segment.gain,segment.evaluation,current);
    }
    const capped=A.compare(remaining,0)>0;if(capped){const evaluation=evaluate(remaining,current);commit(remaining,evaluation.mana,evaluation,current);}return result(capped);
  }

  function settleManaGainProgressive(
    totalBudget,
    calculateGain,
    commitBudget = () => {},
    applyToState = true,
    linearBudget = false,
    maximumBudgetForSegment = (_currentMana, remainingBudget) => remainingBudget,
    googolPenalty = false,
    prepareRate = null
  ) {
    if(WIS.Core.Amount?.enabled())return settleManaQuantityProgressive(totalBudget,calculateGain,commitBudget,applyToState,linearBudget,maximumBudgetForSegment,googolPenalty,prepareRate);
    const budget = Math.max(0, Number(totalBudget) || 0);
    if (!(budget > 0) || typeof calculateGain !== "function") {
      return { mana: ZERO, budgetUsed: 0, segments: 0, capped: false };
    }

    let remainingBudget = budget;
    let totalMana = ZERO;
    let segments = 0;
    let currentMana = maxBN(ZERO, state.mana);
    const budgetTolerance = Math.max(Number.EPSILON * budget * 16, 1e-12);

    // Only manual scalar action budgets opt in. Their source callback already
    // contains the mana softcap/suppression law; do not apply that law twice.
    // Reuse the existing inventory integrator, which explicitly splits at e100
    // and resamples the source and penalty at the evolving mana inventory.
    if (googolPenalty && linearBudget) {
      const initialGain = normalizeManaEvaluation(calculateGain(budget, currentMana)).mana;
      if (gte(currentMana, WIS.Core.Config.googolPenalty.threshold) ||
          gt(add(currentMana, initialGain), WIS.Core.Config.googolPenalty.threshold)) {
        // Only audited manual exploration supplies a factory. Its formal state
        // and clock stay fixed during this synchronous scalar work; sampled Mana
        // remains an explicit argument. Other callbacks keep their original path.
        const integrate = () => {
          const rate = prepareRate ? prepareRate() : calculateGain;
          return WIS.Power.ScaleLogic.applyResourceSoftcapDynamicRateOverTime(
            amount => normalizeManaEvaluation(rate(1, amount)).mana,
            currentMana, budget,
            (gain, amount) => WIS.Core.Penalties.applyGoogolPenalty("mana", amount, gain, state),
            { memoizeSamples: !!prepareRate, googolResource: "mana",
              constantGoogolRawRate: rate.constantRawRate ?? null }
          );
        };
        const mana = prepareRate
          ? runtime.withEvaluationState(WIS.Core.State.cloneForSimulation(runtime.getState()), integrate)
          : integrate();
        if (applyToState && gt(mana, ZERO)) WIS.Core.Resources.addSystem("immortal", "mana", mana);
        commitBudget(budget, mana, { mana }, currentMana);
        return { mana, budgetUsed: budget, segments: 1, capped: false };
      }
    }

    const evaluate = (segmentBudget, currentMana) => normalizeManaEvaluation(
      calculateGain(segmentBudget, currentMana)
    );
    const commit = (segmentBudget, appliedMana, evaluation, segmentCurrentMana) => {
      if (applyToState && gt(appliedMana, ZERO)) {
        WIS.Core.Resources.addSystem("immortal", "mana", appliedMana);
      }
      commitBudget(segmentBudget, appliedMana, evaluation.detail, segmentCurrentMana);
      totalMana = add(totalMana, appliedMana);
      currentMana = add(currentMana, appliedMana);
      remainingBudget = Math.max(0, remainingBudget - segmentBudget);
      segments += 1;
    };

    while (remainingBudget > budgetTolerance && segments < MANA_PROGRESSIVE_MAX_SEGMENTS) {
      const segmentCurrentMana = currentMana;
      const remainingSegmentSlots = Math.max(1, MANA_PROGRESSIVE_MAX_SEGMENTS - segments);
      const requestedMaximum = Number(maximumBudgetForSegment(
        segmentCurrentMana,
        remainingBudget,
        remainingSegmentSlots
      ));
      const segmentBudget = requestedMaximum > 0 && Number.isFinite(requestedMaximum)
        ? Math.min(remainingBudget, Math.max(budgetTolerance, requestedMaximum))
        : remainingBudget;
      const fullEvaluation = evaluate(segmentBudget, segmentCurrentMana);
      const segmentEvaluation = linearBudget && gt(fullEvaluation.mana, ZERO)
        ? averageLinearManaEvaluations(
          fullEvaluation,
          evaluate(segmentBudget, add(segmentCurrentMana, fullEvaluation.mana))
        )
        : fullEvaluation;
      let boundary = nextManaProgressBoundary(segmentCurrentMana);
      let neededMana = boundary ? sub(boundary, segmentCurrentMana) : ZERO;
      let gainTolerance = boundary
        ? maxBN(mul(maxBN(ONE, boundary), Number.EPSILON * 16), "1e-12")
        : ZERO;

      if (linearBudget && boundary && gt(segmentEvaluation.mana, add(neededMana, gainTolerance))) {
        const startReference = maxBN(ONE, segmentCurrentMana);
        const projectedMana = add(segmentCurrentMana, segmentEvaluation.mana);
        const startMagnitude = log10(startReference);
        const projectedMagnitude = log10(maxBN(startReference, projectedMana));
        const magnitudeSpan = maxBN(ZERO, sub(projectedMagnitude, startMagnitude));
        const estimatedSegments = toNumber(div(magnitudeSpan, Math.log10(1 + MANA_REALM_PROGRESS_STEP)), Infinity);
        if (!Number.isFinite(estimatedSegments) || estimatedSegments > remainingSegmentSlots) {
          const adaptiveBoundary = pow10(add(
            startMagnitude,
            div(magnitudeSpan, remainingSegmentSlots)
          ));
          const adaptiveNeededMana = sub(adaptiveBoundary, segmentCurrentMana);
          if (gt(adaptiveNeededMana, neededMana)) {
            neededMana = adaptiveNeededMana;
            boundary = add(segmentCurrentMana, neededMana);
            gainTolerance = maxBN(mul(maxBN(ONE, boundary), Number.EPSILON * 16), "1e-12");
          }
        }
      }

      if (!gt(segmentEvaluation.mana, ZERO) || !boundary ||
          lte(segmentEvaluation.mana, add(neededMana, gainTolerance))) {
        commit(segmentBudget, segmentEvaluation.mana, segmentEvaluation, segmentCurrentMana);
        continue;
      }

      let lowerBudget = 0;
      let upperBudget = segmentBudget;
      let upperEvaluation = segmentEvaluation;
      if (linearBudget) {
        upperBudget = segmentBudget * toNumber(div(neededMana, segmentEvaluation.mana), 1);
      } else {
        for (let iteration = 0; iteration < 48; iteration += 1) {
          const middleBudget = (lowerBudget + upperBudget) / 2;
          const middleEvaluation = evaluate(middleBudget, segmentCurrentMana);
          if (gte(middleEvaluation.mana, neededMana)) {
            upperBudget = middleBudget;
            upperEvaluation = middleEvaluation;
          } else {
            lowerBudget = middleBudget;
          }
        }
      }

      if (!(upperBudget > 0) || upperBudget >= segmentBudget) {
        commit(segmentBudget, segmentEvaluation.mana, segmentEvaluation, segmentCurrentMana);
        continue;
      }
      commit(upperBudget, neededMana, upperEvaluation, segmentCurrentMana);
    }

    const capped = remainingBudget > budgetTolerance;
    if (capped) {
      const fallbackEvaluation = evaluate(remainingBudget, currentMana);
      commit(remainingBudget, fallbackEvaluation.mana, fallbackEvaluation, currentMana);
    }
    return { mana: totalMana, budgetUsed: budget - remainingBudget, segments, capped };
  }

  function applyManaGainProgressive(
    totalBudget,
    calculateGain,
    commitBudget = () => {},
    { linearBudget = false, maximumBudgetForSegment, googolPenalty = false, prepareRate = null } = {}
  ) {
    return settleManaGainProgressive(
      totalBudget,
      calculateGain,
      commitBudget,
      true,
      linearBudget,
      maximumBudgetForSegment,
      googolPenalty,
      prepareRate
    );
  }

  function previewManaGainProgressive(totalBudget, calculateGain, { linearBudget = false, googolPenalty = false, prepareRate = null } = {}) {
    return settleManaGainProgressive(totalBudget, calculateGain, () => {}, false, linearBudget, undefined, googolPenalty, prepareRate);
  }

  // Fixed candidate, explicit sampled Mana, and no RNG/clock writes. Only this
  // work may memoize identical scalar samples and use exact cycle compression.
  function prepareBreathingManaRate() {
    const rate = (fraction, currentMana) => manualFraction(breathingManaGain(currentMana), fraction);
    // With no realm bottleneck, neither the breathing decay nor the regional
    // multiplier depends on sampled Mana. Effects and clocks belong to this work.
    Object.defineProperty(rate, "constantRawRate", {
      value: !manaRealmBottleneckActive() ? rate(1, stockValue('mana')) : null
    });
    return rate;
  }

  // Manual actions bypass ResourceGroups. With an active contract, integrate
  // the ordinary action with its own inventory feedback, then credit once.
  // The preview and the transaction use the same complete post-penalty amount.
  function manualManaAction(calculateGain, prepareRate, commit) {
    const science = WIS.Cultivation.Science;
    const factor = science.contractMultiplier(state.cultivation.systems.science);
    const options = { linearBudget: true, googolPenalty: true, prepareRate };
    const result = commit && factor === 1
      ? applyManaGainProgressive(1, calculateGain, undefined, options)
      : previewManaGainProgressive(1, calculateGain, options);
    const gain = science.scaleGain(result.quantities?.mana ?? result.mana, factor);
    if (commit && factor !== 1) {
      if (manualQuantityPreparation) manualQuantityPreparation.dirty = true;
      if (quantityValue(gain)) {
        if (WIS.Core.Amount.compare(gain, 0) > 0) WIS.Core.Resources.creditExact('cultivation.immortal.mana', gain, state);
      } else if (gt(gain, ZERO)) WIS.Core.Resources.addSystem('immortal', 'mana', gain);
    }
    return !commit && quantityValue(gain) ? WIS.Core.Amount.project(gain) : gain;
  }

  function breathingManaAction(commit) {
    return manualManaAction(
      (fraction, currentMana) => manualFraction(breathingManaGain(currentMana), fraction),
      prepareBreathingManaRate, commit
    );
  }

  function breathingManaGainProgressive() {
    return breathingManaAction(false);
  }

  function explorationManaAction(powerCost, amount, exponent, commit, sources = null) {
    return manualManaAction(
      (fraction, currentMana) => manualFraction(sources
        ? explorationManaGainFromSources(sources, currentMana, exponent, true)
        : explorationPotentialManaGain(powerCost, currentMana, exponent, amount, true), fraction),
      () => prepareExplorationManaRate(amount, exponent, sources), commit
    );
  }

  function explorationManaGainProgressive(
    powerCost = explorationPowerCostValue(),
    explorationAmount = explorationAmountForCost(powerCost),
    tribulationExponent = minorTribulationPreviewForExploration(explorationAmount).manaExponent,
    sources = null
  ) {
    if (!explorationEnabled() ||
        (quantityValue(powerCost)?WIS.Core.Amount.compare(powerCost,EXPLORATION_MINIMUM_POWER_COST)<0:lt(powerCost,EXPLORATION_MINIMUM_POWER_COST))) return ZERO;
    return explorationManaAction(powerCost, explorationAmount, tribulationExponent, false, sources);
  }

  function integratePowerCurve(start, end, exponent, exactWidth = null) {
    const curveStart = maxBN(ZERO, BN(start));
    const curveEnd = maxBN(ZERO, BN(end));
    const observedWidth = maxBN(ZERO, sub(curveEnd, curveStart));
    const width = exactWidth === null
      ? observedWidth
      : maxBN(ZERO, BN(exactWidth));
    if (!gt(width, ZERO) || !gt(curveStart, ZERO)) return ZERO;

    const curveExponent = BN(exponent);
    const midpoint = gt(curveEnd, curveStart)
      ? mul(add(curveStart, curveEnd), 0.5)
      : curveStart;
    const midpointEstimate = mul(width, pow(midpoint, mul(curveExponent, -1)));

    // Adding a very small normalized interval to a value near one can round
    // both endpoints to the same Decimal.  The caller still supplies the exact
    // interval width, so retain it with a local midpoint integral instead of
    // returning zero.
    if (!gt(observedWidth, ZERO) || lte(div(observedWidth, curveStart), "1e-8")) {
      return midpointEstimate;
    }

    const oneMinusExponent = sub(ONE, curveExponent);
    let integrated;
    if (lte(abs(oneMinusExponent), "1e-10")) {
      integrated = mul(log10(div(curveEnd, curveStart)), Math.LN10);
    } else {
      integrated = div(sub(
        pow(curveEnd, oneMinusExponent),
        pow(curveStart, oneMinusExponent)
      ), oneMinusExponent);
    }
    if (!isFiniteBN(integrated) || !gt(integrated, ZERO)) return midpointEstimate;
    return mul(integrated, div(width, observedWidth));
  }

  function integrateAutomaticExplorationManaByLoad(
    preTribulationMana,
    fullExplorationAmount,
    startLoad,
    endLoad,
    exactLoadWidth = null
  ) {
    if (!gt(preTribulationMana, ZERO)) return ZERO;
    const triggerLoad = minorTribulationTriggerLoad();
    if (!gt(triggerLoad, ZERO)) return ZERO;
    const baseExponent = minorTribulationExplorationBaseExponent();
    const minimumExponent = minorTribulationExplorationMinimumExponent();
    const decayCoefficient = minorTribulationExplorationDecayCoefficient();
    const boundedStartLoad = maxBN(ZERO, minBN(triggerLoad, BN(startLoad)));
    const boundedEndLoad = maxBN(ZERO, minBN(triggerLoad, BN(endLoad)));
    const availableCycleWidth = maxBN(ZERO, sub(triggerLoad, boundedStartLoad));
    const requestedLoadWidth = minBN(availableCycleWidth, exactLoadWidth === null
      ? maxBN(ZERO, sub(boundedEndLoad, boundedStartLoad))
      : maxBN(ZERO, BN(exactLoadWidth)));
    if (!gt(requestedLoadWidth, ZERO)) return ZERO;
    const clampLoad = (value) => maxBN(ZERO, minBN(triggerLoad, value));
    const triggerBoundary = clampLoad(sub(triggerLoad, fullExplorationAmount));
    const minimumCurveRatio = gt(decayCoefficient, ZERO)
      ? pow10(div(sub(baseExponent, minimumExponent), decayCoefficient))
      : ONE;
    const minimumBoundary = maxBN(triggerBoundary, clampLoad(sub(
      mul(triggerLoad, sub(minimumCurveRatio, ONE)),
      fullExplorationAmount
    )));
    let integratedMana = ZERO;
    const baseMana = pow(preTribulationMana, baseExponent);
    const minimumMana = pow(preTribulationMana, minimumExponent);
    let currentLoad = boundedStartLoad;
    let remainingWidth = requestedLoadWidth;

    if (gt(triggerBoundary, currentLoad)) {
      const availableUntriggeredWidth = sub(triggerBoundary, currentLoad);
      const untriggeredWidth = minBN(remainingWidth, availableUntriggeredWidth);
      // This range has not reached the next minor tribulation.  Integrate in
      // actual load units so a huge mirror threshold cannot underflow a
      // normalized load ratio and erase otherwise valid exploration mana.
      integratedMana = add(integratedMana, mul(
        baseMana,
        untriggeredWidth
      ));
      remainingWidth = maxBN(ZERO, sub(remainingWidth, untriggeredWidth));
      if (!gt(remainingWidth, ZERO)) return integratedMana;
      currentLoad = triggerBoundary;
    }

    currentLoad = maxBN(currentLoad, triggerBoundary);
    if (gt(minimumBoundary, currentLoad) && gt(remainingWidth, ZERO)) {
      const availableDynamicWidth = sub(minimumBoundary, currentLoad);
      const dynamicWidth = minBN(remainingWidth, availableDynamicWidth);
      const curveExponent = mul(decayCoefficient, log10(preTribulationMana));
      const dynamicEndLoad = gte(dynamicWidth, availableDynamicWidth)
        ? minimumBoundary
        : add(currentLoad, dynamicWidth);
      const curveStart = div(add(add(triggerLoad, currentLoad), fullExplorationAmount), triggerLoad);
      const curveEnd = div(add(add(triggerLoad, dynamicEndLoad), fullExplorationAmount), triggerLoad);
      const normalizedWidth = div(dynamicWidth, triggerLoad);
      const integratedCurve = integratePowerCurve(
        curveStart,
        curveEnd,
        curveExponent,
        normalizedWidth
      );
      const dynamicMana = mul(mul(baseMana, triggerLoad), integratedCurve);
      integratedMana = add(integratedMana,
        isFiniteBN(dynamicMana) && gte(dynamicMana, ZERO)
          ? dynamicMana
          : mul(minimumMana, dynamicWidth));
      remainingWidth = maxBN(ZERO, sub(remainingWidth, dynamicWidth));
      if (!gt(remainingWidth, ZERO)) return integratedMana;
      currentLoad = minimumBoundary;
    }

    if (gt(remainingWidth, ZERO)) {
      integratedMana = add(integratedMana, mul(
        minimumMana,
        remainingWidth
      ));
    }
    return integratedMana;
  }

  function integratedAutomaticExplorationMana(
    preTribulationMana,
    fullExplorationAmount,
    elapsedSeconds,
    currentMana = state.mana,
    powerCost = explorationPowerCostValue(),
    currentExplorationLoad = state.minorTribulationExplorationLoad,
    automaticEfficiency = automaticExplorationEfficiency()
  ) {
    const elapsed = Math.max(0, Number(elapsedSeconds) || 0);
    if (!(elapsed > 0) || !gt(fullExplorationAmount, ZERO) || !gt(preTribulationMana, ZERO)) return ZERO;
    if (state.advancedRealmLevel < 2 || state.advancedRealmLevel >= 6) {
      return mul(preTribulationMana, automaticEfficiency * elapsed);
    }

    const triggerLoad = minorTribulationTriggerLoad();
    const explorationLoad = mul(fullExplorationAmount, automaticEfficiency * elapsed);
    if (!gt(triggerLoad, ZERO) || !isFiniteBN(triggerLoad) || !isFiniteBN(explorationLoad) ||
        !isFiniteBN(preTribulationMana)) return ZERO;

    const startLoad = maxBN(ZERO, BN(currentExplorationLoad)).mod(triggerLoad);
    let remainingLoad = explorationLoad;
    let integratedByLoad = ZERO;
    const firstCycleLoad = minBN(remainingLoad, sub(triggerLoad, startLoad));
    integratedByLoad = add(integratedByLoad, integrateAutomaticExplorationManaByLoad(
      preTribulationMana,
      fullExplorationAmount,
      startLoad,
      add(startLoad, firstCycleLoad),
      firstCycleLoad
    ));
    remainingLoad = maxBN(ZERO, sub(remainingLoad, firstCycleLoad));

    if (gt(remainingLoad, ZERO)) {
      const fullCycles = div(remainingLoad, triggerLoad).floor();
      if (gt(fullCycles, ZERO)) {
        integratedByLoad = add(integratedByLoad, mul(fullCycles, integrateAutomaticExplorationManaByLoad(
          preTribulationMana,
          fullExplorationAmount,
          ZERO,
          triggerLoad,
          triggerLoad
        )));
        remainingLoad = maxBN(ZERO, remainingLoad.mod(triggerLoad));
      }
      if (gt(remainingLoad, ZERO)) {
        integratedByLoad = add(integratedByLoad, integrateAutomaticExplorationManaByLoad(
          preTribulationMana,
          fullExplorationAmount,
          ZERO,
          remainingLoad,
          remainingLoad
        ));
      }
    }
    return div(integratedByLoad, fullExplorationAmount);
  }

  function automaticManaComponentsBeforeGoogol(
    elapsedSeconds,
    currentMana = state.mana,
    context = automaticExplorationContext(),
    currentExplorationLoad = state.minorTribulationExplorationLoad
  ) {
    const elapsed = Math.max(0, Number(elapsedSeconds) || 0);
    const passiveMana = mul(automaticBaseManaPerSecond(currentMana), elapsed);
    if (!(elapsed > 0) || !context || !explorationEnabled()) {
      return { mana: passiveMana, passiveMana, explorationMana: ZERO };
    }
    const { powerCost, fullExplorationAmount } = context;
    const preTribulationMana = explorationPotentialManaGain(
      powerCost,
      currentMana,
      1,
      fullExplorationAmount
    );
    const explorationMana = integratedAutomaticExplorationMana(
      preTribulationMana,
      fullExplorationAmount,
      elapsed,
      currentMana,
      powerCost,
      currentExplorationLoad,
      context.automaticEfficiency ?? automaticExplorationEfficiency()
    );
    const exponent = WIS.Core.Penalties.cultivationGainExponent(state);
    const adjustedExploration = exponent===1 ? explorationMana : mul(WIS.Core.Penalties.applyCultivationGain(div(explorationMana, elapsed),exponent), elapsed);
    return { mana: add(passiveMana, adjustedExploration), passiveMana, explorationMana:adjustedExploration };
  }

  function automaticManaComponents(
    elapsedSeconds,
    currentMana = state.mana,
    context = automaticExplorationContext(),
    currentExplorationLoad = state.minorTribulationExplorationLoad
  ) {
    const elapsed = Math.max(0, Number(elapsedSeconds) || 0);
    const raw = automaticManaComponentsBeforeGoogol(
      elapsed, currentMana, context, currentExplorationLoad
    );
    if (!(elapsed > 0) || !gt(raw.mana, ZERO)) return raw;
    const integrated = WIS.Core.Integration.integrateGoogolPenalizedRate(
      "mana", currentMana, div(raw.mana, elapsed), elapsed, state
    );
    const scale = div(integrated.gain, raw.mana);
    return {
      mana: integrated.gain,
      passiveMana: mul(raw.passiveMana, scale),
      explorationMana: mul(raw.explorationMana, scale)
    };
  }

  function emptyExplorationRewards() {
    return {
      attempts: ZERO, tianNiPearl: ZERO, greenBottle: ZERO, fuBao: ZERO, naturalTreasure: ZERO,
      xuTianDing: ZERO, wanYaoFan: ZERO, phantomHeavenMirror: ZERO,
      mysticHeavenSacredTree: ZERO, mysticHeavenSpiritSlayingSword: ZERO,
      seizeFoundation: false
    };
  }

  function withCoupledResourceState(currentMana, currentImmortalPower, callback) {
    if(WIS.Core.Amount?.enabled()){
      const A=WIS.Core.Amount,mana=A.from(currentMana),ip=A.from(currentImmortalPower);
      if(A.compare(stockValue('mana'),mana)===0&&A.compare(stockValue('immortalPower'),ip)===0)return WIS.Core.Effects.withState(state,callback);
      const candidate=WIS.Core.State.createDraft(runtime.getState()).state;
      for(const [key,value]of [['mana',mana],['immortalPower',ip]]){const parts=A.serialize(value);candidate[key]=BN(parts.main);candidate[key+'GainResidual']=ZERO;candidate[key+'GainResidualTail']=parts.tail.slice();}
      return runtime.withEvaluationState(candidate,()=>WIS.Core.Effects.withState(candidate,callback));
    }
    if (eq(state.mana, maxBN(ZERO, currentMana)) && eq(state.immortalPower, maxBN(ZERO, currentImmortalPower)))
      return WIS.Core.Effects.withState(state, callback);
    if (runtime.isEvaluating()) {
      const candidate = WIS.Core.State.createDraft(runtime.getState()).state;
      candidate.mana = maxBN(ZERO, currentMana);
      candidate.immortalPower = maxBN(ZERO, currentImmortalPower);
      return runtime.withEvaluationState(candidate, () => WIS.Core.Effects.withState(state, callback));
    }
    const previousMana = state.mana;
    const previousImmortalPower = state.immortalPower;
    state.mana = maxBN(ZERO, currentMana);
    state.immortalPower = maxBN(ZERO, currentImmortalPower);
    try {
      return WIS.Core.Effects.withState(state, callback);
    } finally {
      state.mana = previousMana;
      state.immortalPower = previousImmortalPower;
    }
  }

  function nextAutomaticGainEvent(current, remainingSeconds, rate) {
    if (!(remainingSeconds > 0)) return null;
    let selected = null;
    const considerBoundary = (type, resource, boundary, boundarySeconds) => {
      if (!(boundarySeconds >= 0) || !Number.isFinite(boundarySeconds)) return;
      if (boundarySeconds > remainingSeconds) return;
      const tolerance = Math.max(Number.EPSILON * Math.max(1, remainingSeconds), 1e-15);
      if (selected && boundarySeconds > selected.seconds + tolerance) return;
      selected = {
        type,
        resource,
        boundary,
        seconds: Math.max(0, boundarySeconds),
        instantaneous: boundarySeconds < EVENT_TIME_EPSILON,
        requiresGlobalReplan: true
      };
    };
    const immortalRequirement = nextImmortalPowerRealmCost();
    const declineActive = celestialDeclineActive();
    const immortalBoundary = declineActive
      ? nextImmortalPowerProgressBoundary(current.immortalPower)
      : immortalRequirement;
    if (immortalBoundary && gt(immortalBoundary, current.immortalPower) && gt(rate.immortalPower, ZERO)) {
      const boundarySeconds = toNumber(
        div(sub(immortalBoundary, current.immortalPower), rate.immortalPower),
        Infinity
      );
      const reachesRealm = !declineActive ||
        (gt(immortalRequirement, ZERO) && gte(immortalBoundary, immortalRequirement));
      considerBoundary(
        reachesRealm ? "immortalRealmRequirement" : "celestialDeclineProgress",
        "immortalPower",
        immortalBoundary,
        boundarySeconds
      );
    }
    if (!qiRefiningChallengeActive() &&
        state.advancedRealmLevel < IMMORTAL_POWER_CONFIG.unlockAdvancedRealmLevel) {
      const manaBoundary = manaProgressReferenceCost();
      if (gt(manaBoundary, current.mana) && gt(rate.mana, ZERO)) {
        const boundarySeconds = toNumber(div(sub(manaBoundary, current.mana), rate.mana), Infinity);
        considerBoundary("manaRealmRequirement", "mana", manaBoundary, boundarySeconds);
      }
    }
    if (gt(GOOGOL_PENALTY_THRESHOLD, current.mana) && gt(rate.mana, ZERO)) {
      considerBoundary("googolPenaltyThreshold", "mana", GOOGOL_PENALTY_THRESHOLD,
        toNumber(div(sub(GOOGOL_PENALTY_THRESHOLD, current.mana), rate.mana), Infinity));
    }
    if (gt(GOOGOL_PENALTY_THRESHOLD, current.immortalPower) && gt(rate.immortalPower, ZERO)) {
      considerBoundary("googolPenaltyThreshold", "immortalPower", GOOGOL_PENALTY_THRESHOLD,
        toNumber(div(sub(GOOGOL_PENALTY_THRESHOLD, current.immortalPower), rate.immortalPower), Infinity));
    }
    return selected;
  }

  function planAutomaticManaGain(elapsedSeconds = 1, projectedContext = {}) {
    const elapsed = Math.max(0, Number(elapsedSeconds) || 0);
    const context = explorationEnabled()
      ? projectedContext.explorationContext ?? automaticExplorationContext({ cache: false }) : null;
    let passiveMana = ZERO;
    let explorationMana = ZERO;
    let explorationAmount = ZERO;
    let immortalPower = ZERO;
    let immortalPowerActiveSeconds = 0;
    let currentExplorationLoad = state.minorTribulationExplorationLoad;

    const incomeFactor = WIS.Simulation.Compensation.incomeFactor(state);
    let rateEvaluations = 0;
    const evaluate = (currentMana, currentImmortalPower, explorationLoad) => {
      rateEvaluations += 1;
      return withCoupledResourceState(currentMana, currentImmortalPower, () => {
        const baseDetail = automaticManaComponentsBeforeGoogol(1, currentMana, context, explorationLoad);
        const manaDetail = incomeFactor === 1 ? baseDetail : Object.fromEntries(
          Object.entries(baseDetail).map(([key,value]) => [key,mul(value,incomeFactor)]));
        const normalImmortalPower = maxBN(ZERO, immortalPowerBeforeGoogolPenaltyPerSecond(currentMana));
        const immortalPowerBase = incomeFactor === 1 ? normalImmortalPower : mul(normalImmortalPower, incomeFactor);
        return {
          manaBase: maxBN(ZERO, manaDetail.mana),
          passiveManaBase: maxBN(ZERO, manaDetail.passiveMana),
          explorationManaBase: maxBN(ZERO, manaDetail.explorationMana),
          immortalPowerBase,
          mana: applyGoogolPenalty("mana", currentMana, manaDetail.mana, state),
          immortalPower: applyGoogolPenalty(
            "immortalPower", currentImmortalPower, immortalPowerBase, state
          )
        };
      });
    };
    let current = {
      mana: maxBN(ZERO, state.mana),
      immortalPower: maxBN(ZERO, state.immortalPower),
      explorationLoad: currentExplorationLoad
    };
    const rate = evaluate(current.mana, current.immortalPower, current.explorationLoad);
    const event = nextAutomaticGainEvent(current, elapsed, rate);
    if (event?.instantaneous) {
      return {
        completed: false,
        elapsedSeconds: elapsed,
        processedSeconds: 0,
        remainingSeconds: elapsed,
        finalMana: current.mana,
        finalImmortalPower: current.immortalPower,
        finalExplorationLoad: currentExplorationLoad,
        passiveManaGain: ZERO,
        explorationManaGain: ZERO,
        immortalPowerGain: ZERO,
        explorationAmount: ZERO,
        immortalPowerActiveSeconds: 0,
        rateEvaluations,
        segments: 0,
        event,
        instantEvent: event,
        mana: ZERO,
        passiveMana: ZERO,
        explorationMana: ZERO,
        immortalPower: ZERO
      };
    }

    const step = event ? event.seconds : elapsed;
    if (!(step > 0) || !Number.isFinite(step)) {
      return {
        completed: false,
        elapsedSeconds: elapsed,
        processedSeconds: 0,
        remainingSeconds: elapsed,
        finalMana: current.mana,
        finalImmortalPower: current.immortalPower,
        finalExplorationLoad: currentExplorationLoad,
        passiveManaGain: ZERO,
        explorationManaGain: ZERO,
        immortalPowerGain: ZERO,
        explorationAmount: ZERO,
        immortalPowerActiveSeconds: 0,
        rateEvaluations,
        segments: 0,
        event: null,
        mana: ZERO,
        passiveMana: ZERO,
        explorationMana: ZERO,
        immortalPower: ZERO
      };
    }

    const manaIntegration = WIS.Core.Integration.integrateGoogolPenalizedRate(
      "mana", current.mana, rate.manaBase, step, state
    );
    const immortalPowerIntegration = WIS.Core.Integration.integrateGoogolPenalizedRate(
      "immortalPower", current.immortalPower, rate.immortalPowerBase, step, state
    );
    let finalMana = add(current.mana, manaIntegration.gain);
    let finalImmortalPower = add(current.immortalPower, immortalPowerIntegration.gain);
    if (event?.resource === "mana") finalMana = event.boundary;
    if (event?.resource === "immortalPower") finalImmortalPower = event.boundary;
    if (!isFiniteBN(finalMana) || !isFiniteBN(finalImmortalPower) ||
        isNaNBN(finalMana) || isNaNBN(finalImmortalPower)) {
      return {
        completed: false,
        elapsedSeconds: elapsed,
        processedSeconds: 0,
        remainingSeconds: elapsed,
        finalMana: current.mana,
        finalImmortalPower: current.immortalPower,
        finalExplorationLoad: currentExplorationLoad,
        passiveManaGain: ZERO,
        explorationManaGain: ZERO,
        immortalPowerGain: ZERO,
        explorationAmount: ZERO,
        immortalPowerActiveSeconds: 0,
        rateEvaluations,
        segments: 0,
        event: null,
        mana: ZERO,
        passiveMana: ZERO,
        explorationMana: ZERO,
        immortalPower: ZERO
      };
    }
    const stepExplorationAmount = context ? mul(context.explorationAmountPerSecond, step) : ZERO;
    const finalLoad = context
      ? minorTribulationPreviewForExploration(stepExplorationAmount, current.explorationLoad).remainingLoad
      : current.explorationLoad;
    const manaGain = maxBN(ZERO, manaIntegration.gain);
    const immortalPowerGain = maxBN(ZERO, immortalPowerIntegration.gain);
    const unpenalizedManaGain = mul(rate.manaBase, step);
    const manaPenaltyScale = gt(unpenalizedManaGain, ZERO)
      ? div(manaGain, unpenalizedManaGain)
      : ZERO;
    passiveMana = mul(mul(rate.passiveManaBase, step), manaPenaltyScale);
    explorationMana = mul(mul(rate.explorationManaBase, step), manaPenaltyScale);
    immortalPower = immortalPowerGain;
    immortalPowerActiveSeconds = gt(immortalPowerGain, ZERO) ? step : 0;
    explorationAmount = context ? stepExplorationAmount : ZERO;
    currentExplorationLoad = finalLoad;
    current = { mana: finalMana, immortalPower: finalImmortalPower, explorationLoad: finalLoad };
    const remaining = Math.max(0, elapsed - step);

    const completed = remaining === 0;
    const processedSeconds = Math.max(0, elapsed - remaining);
    return {
      completed,
      elapsedSeconds: elapsed,
      processedSeconds,
      remainingSeconds: remaining,
      finalMana: current.mana,
      finalImmortalPower: current.immortalPower,
      finalExplorationLoad: currentExplorationLoad,
      passiveManaGain: passiveMana,
      explorationManaGain: explorationMana,
      immortalPowerGain: immortalPower,
      explorationAmount,
      immortalPowerActiveSeconds,
      rateEvaluations,
      segments: 1,
      event,
      mana: manaGain,
      passiveMana,
      explorationMana,
      immortalPower
    };
  }

  function commitAutomaticManaGain(plan,options={}){const parts=commitAutomaticManaGainParts(plan,options);let next=parts.next();while(!next.done)next=parts.next(next.value());return next.value;}
  function* commitAutomaticManaGainParts(plan, { skipTreasureRolls = false } = {}) {
    if (state.activeChallenge === "mortalTransformation" &&
        (gt(plan?.explorationAmount || ZERO, ZERO) || gt(plan?.explorationMana || ZERO, ZERO))) {
      throw new Error("化凡挑战期间不能提交探寻收益，请重新计算");
    }
    const rewards = emptyExplorationRewards();
    if (plan?.instantEvent) {
      const { resource, boundary } = plan.instantEvent;
      const current = state[resource];
      const eventCommitted = resource && boundary && !eq(current, boundary);
      if (eventCommitted) {
        WIS.Core.Resources.rebaseSystem("immortal", resource, boundary);
        WIS.Core.Effects.invalidate();
      }
      return { ...plan, rewards, tribulationTriggered: false, eventCommitted };
    }
    if (!plan?.completed) return { ...plan, rewards, tribulationTriggered: false };
    let explorationAccounting=null;
    if(gt(plan.explorationAmount,ZERO)){
      if(WIS.Core.Amount?.enabled()){
        // Initialization is a single candidate write; only the detached numeric
        // accounting below may be retried after a proof suspension.
        WIS.Meta.TreasureProgress.ensure(state);WIS.Cultivation.ExplorationProgress.ensure(state);
        const owner=runtime.getState(),Q=WIS.Core.Resources,statistics=owner.meta.statistics,gain=plan.explorationAmount,current=Q.numericInputCurrent(owner,['explorationProgress','explorationProgressResidual','explorationAttemptResidual','explorationTotalApproximate']),statCurrent=Q.numericInputCurrent(statistics,['explorationTotal','explorationTotalResidual']),inputCurrent=Q.quantityInputCurrent(gain),prepare=()=>prepareExplorationQuantityProgress(gain);
        explorationAccounting=yield Q.privateOperation(owner,prepare,prepare,result=>result,()=>owner.meta.statistics===statistics&&plan.explorationAmount===gain&&current()&&statCurrent()&&inputCurrent());
      }else explorationAccounting=prepareExplorationProgress(plan.explorationAmount);
    }
    if(WIS.Core.Amount?.enabled()&&plan.quantities){for(const key of ['mana','immortalPower'])yield WIS.Core.Resources.creditExactOperation('cultivation.immortal.'+key,plan.quantities[key]||0,runtime.getState());}
    else {WIS.Core.Resources.accumulateSystemResourceGain("immortal", "mana", plan.mana);WIS.Core.Resources.accumulateSystemResourceGain("immortal", "immortalPower", plan.immortalPower);}
    if (plan.event?.resource && plan.event?.boundary) {
      WIS.Core.Resources.rebaseSystem("immortal", plan.event.resource, plan.event.boundary);
    }

    let tribulationTriggered = false;
    if (gt(plan.explorationAmount, ZERO)) {
      // Deterministic resource trials still advance all exploration/load
      // accounting, but must not sample loot (including natural treasure and
      // the seize-foundation achievement) through this embedded commit path.
      const attempts = commitExplorationProgress(explorationAccounting);
      const aggregatedRewards = skipTreasureRolls
        ? { ...emptyExplorationRewards(), attempts }
        : processExplorationJudgements(attempts, plan.explorationAmount);
      rewards.attempts = aggregatedRewards.attempts;
      Object.keys(rewards).filter((key) => key !== "attempts")
        .forEach((key) => { rewards[key] = aggregatedRewards[key]; });
      tribulationTriggered = registerSuccessfulExploration(plan.explorationAmount);
      state.minorTribulationExplorationLoad = plan.finalExplorationLoad;
    }
    return {
      ...plan,
      rewards,
      tribulationTriggered,
      eventCommitted: Boolean(plan.event?.requiresGlobalReplan)
    };
  }

  function automaticManaGainProgressive(elapsedSeconds = 1, options = {}) {
    const elapsed = Math.max(0, Number(elapsedSeconds) || 0);
    const projection = WIS.Core.State.fromFlat(WIS.Core.State.toFlat(runtime.getState()));
    const plan = runtime.withState(projection, () => WIS.Core.Effects.withIsolatedState(
      projection,
      () => ({ ...planAutomaticManaGain(elapsed, options), elapsedSeconds: elapsed })
    ));
    if (plan.instantEvent) return commitAutomaticManaGain(plan, options);
    if (!(plan.processedSeconds > 0)) {
      return {
        ...plan,
        rewards: emptyExplorationRewards(),
        tribulationTriggered: false
      };
    }
    return commitAutomaticManaGain(plan, options);
  }

  // 兼容旧调用名；自动收益现按固定快照步结算。
  function automaticExplorationManaGain(elapsedSeconds = 1) {
    return automaticManaGainProgressive(elapsedSeconds);
  }

  function automaticExplorationManaPerSecond() {
    const context = automaticExplorationContext();
    if (!context) return ZERO;
    const { powerCost, fullExplorationAmount } = context;
    const fullExplorationPreview = minorTribulationPreviewForExploration(fullExplorationAmount);
    return mul(explorationPotentialManaGain(
      powerCost,
      state.mana,
      fullExplorationPreview.manaExponent,
      fullExplorationAmount
    ), context.automaticEfficiency);
  }

  function automaticExplorationManaBeforeSuppressionPerSecond() {
    const context = automaticExplorationContext();
    if (!context) return ZERO;
    const { powerCost, fullExplorationAmount } = context;
    const fullExplorationPreview = minorTribulationPreviewForExploration(fullExplorationAmount);
    return mul(explorationPotentialManaGain(
      powerCost,
      state.mana,
      fullExplorationPreview.manaExponent,
      fullExplorationAmount,
      false,
      false
    ), context.automaticEfficiency);
  }

  function automaticManaBeforeSuppressionPerSecond() {
    return add(automaticBaseManaBeforeSuppressionPerSecond(),
      automaticExplorationManaBeforeSuppressionPerSecond());
  }

  function automaticManaBeforeGoogolPenaltyPerSecond() {
    return add(automaticBaseManaPerSecond(), automaticExplorationManaPerSecond());
  }

  // The fixed segment and current-effect preview share this exact source law.
  function fixedAutomaticExplorationManaRate(context, factor) {
    if (!context) return ZERO;
    const gain = explorationPotentialManaGain(context.powerCost, stockValue('mana'),
      minorTribulationExplorationManaExponent(), context.fullExplorationAmount);
    const efficiency = context.automaticEfficiency ?? automaticExplorationEfficiency();
    const exponent = WIS.Core.Penalties.cultivationGainExponent(state);
    const rate = exponent === 1 ? mul(gain, efficiency * factor)
      : mul(WIS.Core.Penalties.applyCultivationGain(mul(gain, efficiency), exponent), factor);
    return applyGoogolPenalty("mana", state.mana, rate, state);
  }

  // Current theoretical income per game second, independent of committed rates.
  // Compensation belongs to the executing segment; previews default to factor 1.
  function getAutomaticManaRates(
    currentState = runtime.getState(),
    { assumeUnlocked = false, incomeFactor = 1 } = {}
  ) {
    if (currentState === runtime.state) currentState = runtime.getState();
    const projected = assumeUnlocked && !currentState.roamSpiritWorldUnlocked
      ? WIS.Core.State.cloneForSimulation(currentState) : currentState;
    if (projected !== currentState) projected.roamSpiritWorldUnlocked = true;
    return runtime.withProjection(() => runtime.withState(projected,
      () => WIS.Core.Effects.withIsolatedState(projected, () => {
        const rates = fixedAutomaticSources(incomeFactor);
        // ResourceGroups applies the contract to production. This standalone
        // preview also needs it, without changing exploration opportunities.
        const science = WIS.Cultivation.Science;
        const factor = science.contractMultiplier(projected.cultivation.systems.science);
        if (factor === 1) return rates;
        for (const key of ['passiveMana', 'explorationMana', 'mana', 'immortalPower']) {
          const gain = science.scaleGain(rates.quantities?.[key] ?? rates[key], factor);
          if (rates.quantities) rates.quantities[key] = gain;
          rates[key] = quantityValue(gain) ? WIS.Core.Amount.project(gain) : gain;
        }
        return rates;
      })
    ));
  }

  function getAutomaticExplorationManaRate(currentState, options) {
    return getAutomaticManaRates(currentState, options).explorationMana;
  }

  function finalManaQuantityFromSources(sources,currentMana=stockValue('mana'),additional=[]){const A=WIS.Core.Amount;
    let value=WIS.Core.Formulas.regionQuantity(sources,{multipliers:[manaGainMultiplier(currentMana),...additional],exponents:[add(WIS.Core.Effects.product('mana','regionExponent',state),greatLuoManaExponentBonus())]});
    value=quantityExponent(value,daoTimeLawExponent());if(A.compare(value,1)>0)value=quantityExponent(value,WIS.Cultivation.Xiuzhen.daoWuYaExponent(state));return cultivationGain(quantityExponent(value,immortalPowerManaSuppressionExponent()));
  }
  function immortalPowerQuantityPerSecond(){const A=WIS.Core.Amount;if(!immortalPowerUnlocked())return A.from(0);let value=WIS.Core.Formulas.regionQuantity([immortalPowerBasePerSecond()],{multipliers:[immortalPowerMultiplier()],exponents:[immortalPowerRegionExponent()]});
    value=quantityExponent(value,daoTimeLawExponent());if(A.compare(value,1)>0)value=quantityExponent(value,WIS.Cultivation.Xiuzhen.daoWuYaExponent(state));return applyGoogolPenalty('immortalPower',stockValue('immortalPower'),cultivationGain(value),state);
  }
  function fixedAutomaticSources(factor = WIS.Simulation.Compensation.incomeFactor(state),income=null) {
    if(WIS.Core.Amount?.enabled()){
      const A=WIS.Core.Amount,scope=WIS.Core.Effects.continuationMemo?.(state),once=(key,compute)=>{if(!scope)return compute();key='immortal-fixed-quantity|'+factor+'|'+key;if(scope.has(key))return scope.get(key);const value=compute();scope.set(key,value);return value;},quote=(key,fn)=>once(key,()=>income?income(key,fn):fn()),context=once('context',()=>automaticExplorationContext({cache:false})),passiveMana=quote('passiveMana',()=>WIS.Simulation.Compensation.scale('passiveMana',applyGoogolPenalty('mana',stockValue('mana'),A.scale(finalManaQuantityFromSources(automaticBaseManaSources()),1),state),factor)),explorationMana=quote('explorationMana',()=>A.scale(fixedAutomaticExplorationManaRate(context,1),factor)),immortalPower=quote('immortalPower',()=>A.scale(immortalPowerQuantityPerSecond(),factor)),mana=A.add(passiveMana,explorationMana),quantities={mana,passiveMana,explorationMana,immortalPower};
      return {mana:A.project(mana),passiveMana:A.project(passiveMana),explorationMana:A.project(explorationMana),
        immortalPower:A.project(immortalPower),quantities,explorationAmount:context?.explorationAmountPerSecond||ZERO,
        circulation:gt(circulationManaPerSecond(),ZERO)};
    }
    const context = automaticExplorationContext({ cache: false });
    const passiveMana = WIS.Simulation.Compensation.scale('passiveMana',
      applyGoogolPenalty("mana", state.mana, mul(automaticBaseManaPerSecond(), 1), state),factor);
    const explorationMana = fixedAutomaticExplorationManaRate(context, factor);
    return { passiveMana, explorationMana, mana: add(passiveMana, explorationMana),
      immortalPower: mul(immortalPowerPerSecond(), factor),
      explorationAmount: context?.explorationAmountPerSecond || ZERO,
      circulation: gt(circulationManaPerSecond(), ZERO) };
  }

  // Continuous stock feedback only. Exploration/loot opportunity counts and
  // qualifications still belong to the one start-of-tick FixedSources query.
  function foregroundAutomaticGains(seconds) {
    if(WIS.Core.Amount?.enabled()){
      const A=WIS.Core.Amount,context=automaticExplorationContext({cache:false}),factor=WIS.Simulation.Compensation.incomeFactor(state),mana=stockValue('mana'),ip=stockValue('immortalPower'),integrate=WIS.Power.ScaleLogic.applyResourceSoftcapDynamicRateOverTime;
      const quantities={
        mana:integrate(amount=>withCoupledResourceState(amount,ip,()=>A.add(WIS.Simulation.Compensation.scale('passiveMana',applyGoogolPenalty('mana',amount,A.scale(finalManaQuantityFromSources(automaticBaseManaSources(amount),amount),1),state),factor),A.scale(fixedAutomaticExplorationManaRate(context,1),factor))),mana,seconds,x=>x,{foreground:true,googolResource:'mana'}),
        immortalPower:integrate(amount=>withCoupledResourceState(mana,amount,()=>A.scale(immortalPowerQuantityPerSecond(),factor)),ip,seconds,x=>x,{foreground:true,googolResource:'immortalPower'})};
      return {...Object.fromEntries(Object.entries(quantities).map(([k,v])=>[k,A.project(v)])),quantities};
    }
    const context = automaticExplorationContext({ cache: false });
    const factor = WIS.Simulation.Compensation.incomeFactor(state);
    const mana = state.mana, immortalPower = state.immortalPower;
    const integrate = WIS.Power.ScaleLogic.applyResourceSoftcapDynamicRateOverTime;
    return {
      mana: integrate(amount => withCoupledResourceState(amount, immortalPower, () =>
        add(WIS.Simulation.Compensation.scale('passiveMana',applyGoogolPenalty("mana", amount, mul(automaticBaseManaPerSecond(amount), 1), state),factor),
          fixedAutomaticExplorationManaRate(context, factor))), mana, seconds, rate => rate, { foreground: true, googolResource: "mana" }),
      immortalPower: integrate(amount => withCoupledResourceState(mana, amount, () =>
        mul(immortalPowerPerSecond(), factor)), immortalPower, seconds, rate => rate, { foreground: true, googolResource: "immortalPower" })
    };
  }

  function automaticManaPerSecond() {
    return applyGoogolPenalty(
      "mana", state.mana, automaticManaBeforeGoogolPenaltyPerSecond(), state
    );
  }

  function circulationManaSource(currentMana = stockValue('mana')) {
    if (!circulationEffective()) return ZERO;
    const source = mul(breathingManaSource(currentMana), circulationPercent());
    return applyGainExponent(source, circulationSourceExponent());
  }

  function circulationSourceExponent() {
    return WIS.Core.Effects.product("circulation", "sourceExponent", state);
  }

  function currentCirculationManaSource() {
    return WIS.Core.Effects.memoFrozen('immortal.currentCirculationManaSource',()=>circulationManaSource(),state);
  }

  function circulationManaPerSecond() {
    const source = currentCirculationManaSource();
    return gt(source, ZERO) ? finalManaGainFromSources([source]) : ZERO;
  }

  function circulationPercent() {
    const basePercent = 0.06 + (state.minorTechniqueUnlocked ? 0.02 : 0) + (state.fiveElementsUnlocked ? 0.05 : 0);
    return mul(basePercent, WIS.Core.Effects.product("circulation", "sourceMultiplier", state));
  }

  function explorationManaGain() {
    const powerCost=explorationPowerCostValue();
    if(!explorationEnabled()||(quantityValue(powerCost)?WIS.Core.Amount.compare(powerCost,EXPLORATION_MINIMUM_POWER_COST)<0:lt(powerCost,EXPLORATION_MINIMUM_POWER_COST)))return ZERO;
    const explorationAmount = explorationAmountForCost(powerCost);
    const tribulationPreview = minorTribulationPreviewForExploration(explorationAmount);
    return explorationManaGainProgressive(powerCost, explorationAmount, tribulationPreview.manaExponent);
  }

  function explorationPotentialManaGain(
    powerCost = explorationPowerCostValue(),
    currentMana = state.mana,
    tribulationExponent = minorTribulationExplorationManaExponent(),
    explorationAmount = explorationAmountForCost(powerCost),
    activeExploration = false,
    applyImmortalSuppression = true
  ) {
    if (!explorationEnabled()) return ZERO;
    return explorationManaGainFromSources(explorationManaSources(explorationAmount),
      currentMana, tribulationExponent, activeExploration, applyImmortalSuppression);
  }

  // Called inside a fresh readonly Evaluation for exactly one manual work.
  // Reward, spending, clocks and event commits occur outside this scope.
  function prepareExplorationManaRate(explorationAmount, tribulationExponent, sourceGains = null) {
    const sources = sourceGains ? sourceGains.slice() : explorationManaSources(explorationAmount);
    const rate = (fraction, currentMana) => manualFraction(explorationManaGainFromSources(
      sources, currentMana, tribulationExponent, true
    ), fraction);
    // The shared source breakdown has only the explicit realm bottleneck as a
    // sampled-Mana dependency. Arbitrary external exponents receive no certificate.
    const bottleneck = manaRealmBottleneckActive();
    const positiveExponent = isFiniteBN(tribulationExponent) && gt(tribulationExponent, ZERO);
    // The only varying raw multiplier is 1/(1+1.5*(mana/requirement)^4).
    // All later powers of the gain are positive and monotone in this snapshot.
    Object.defineProperties(rate, {
      constantRawRate: {value: !bottleneck && positiveExponent ? rate(1, stockValue('mana')) : null},
      steppedRate: {value:bottleneck && positiveExponent && boundedExplorationBottleneck(sources)},
      diminishingRawRate: {value: bottleneck && positiveExponent}
    });
    return rate;
  }

  // Shared source breakdown: previews must preserve the settlement order below.
  function explorationManaSources(explorationAmount) {
    if (!explorationEnabled()) return [ZERO, ZERO];
    const manaExplorationAmount = explorationManaAmount(explorationAmount);
    const baseExplorationMana = mul(EXPLORATION_BASE_MANA, manaExplorationAmount);
    const explorationSource = calculateSourceGain({
      base: baseExplorationMana,
      multipliers: WIS.Core.Effects.values("exploration", "sourceMultiplier", state)
    });
    const fuBaoSource = calculateSourceGain({ base: mul(baseExplorationMana, fuBaoManaRatio()) });
    return [explorationSource, fuBaoSource];
  }

  function boundedExplorationBottleneck(sources){
    // This mesh represents decimal exponents as integers. Beyond a native
    // finite bracket the independent tower endpoint certificate still applies.
    if(!WIS.Core.Amount?.enabled() || !WIS.Meta.Infinity.has(state,'B6') ||
       !sources.some(source=>gte(source,'1e1000000')))return false;
    const finiteLog=value=>Number.isFinite(toNumber(log10(maxBN(1,value)),Infinity));
    return sources.every(finiteLog) && finiteLog(WIS.Core.Amount.project(stockValue('mana')));
  }

  function explorationManaGainFromSources(
    sources, currentMana = state.mana,
    tribulationExponent = minorTribulationExplorationManaExponent(),
    activeExploration = false, applyImmortalSuppression = true
  ) {
    if (!explorationEnabled()) return ZERO;
    const finalGain = mul(
      finalManaGainFromSources(sources, currentMana, [], false, false, activeExploration&&boundedExplorationBottleneck(sources)),
      WIS.Core.Effects.product("exploration", "regionMultiplier", state)
    );
    const silverTadpoleScriptGain = applyGainExponent(
      finalGain,
      WIS.Core.Effects.product("exploration", "sourceExponent", state)
    );
    const tribulationGain = WIS.Cultivation.Xiuzhen.applyDaoWuYa(state,applyGainExponent(silverTadpoleScriptGain, tribulationExponent));
    return applyImmortalSuppression ? applyCelestialDecline(
      tribulationGain,
      currentMana,
      activeExploration ? tribulationGain : 0
    ) : tribulationGain;
  }

  function silverTadpoleScriptExplorationExponent() {
    return WIS.Core.Effects.value("silverTadpole", state);
  }

  function minorTribulationTriggerLoad() {
    const baseLoad = state.spiritTravelVoidUnlocked
      ? 150000
      : MINOR_TRIBULATION_BASE_TRIGGER_LOAD * (state.silverTadpoleScriptUnlocked ? 10 : 1);
    return mul(baseLoad, phantomHeavenMirrorLoadMultiplier());
  }

  function spiritWorldAscensionExplorationMultiplier() {
    return WIS.Core.Effects.value("spiritWorldAscension", state);
  }

  function finalManaGainFromSources(sourceGains, currentMana = stockValue('mana'), additionalMultipliers = [], applyDecline = true, applyFourthStep = true,boundedBottleneck=false) {
    const gain = calculateRegionGain(sourceGains, {
      multipliers: [manaGainMultiplier(currentMana,boundedBottleneck), ...additionalMultipliers],
      exponents: [add(
        WIS.Core.Effects.product("mana", "regionExponent", state),
        greatLuoManaExponentBonus()
      )]
    });
    const timeAdjustedGain = applyFourthStep ? WIS.Cultivation.Xiuzhen.applyDaoWuYa(state,applyDaoTimeLaw(gain)) : applyDaoTimeLaw(gain);
    return applyDecline ? applyCelestialDecline(timeAdjustedGain, currentMana) : timeAdjustedGain;
  }

  function flyingEscapeMultiplier() {
    return WIS.Core.Effects.value("flyingEscape", state);
  }

  function explorationPowerCostValue(){return WIS.Core.Amount?.enabled()?WIS.Core.Amount.scale(stockValue('power'),.1):mul(maxBN(ZERO,state.power),.1);}
  function explorationPowerCost(){const cost=explorationPowerCostValue();return quantityValue(cost)?WIS.Core.Amount.project(cost):cost;}

  // Two fixed arithmetic contexts, not a cache of historical states or roots.
  // Build with the active backend to retain its exact finite-precision rounding.
  const explorationInverseConstants = [null, null];
  function explorationInverseParameters() {
    const backend = WIS.Core.BigNum.coordinateArithmetic.active() ? 1 : 0;
    if (!explorationInverseConstants[backend]) {
      const standardLogCost = log10(EXPLORATION_STANDARD_POWER_COST);
      const scale = BN(EXPLORATION_COST_EXPONENT_SCALE);
      explorationInverseConstants[backend] = {
        standardLogCost, scale,
        standardLogNumber: toNumber(standardLogCost, 0),
        derivativeScale: mul(scale, 1.5),
        decimalInversionThreshold: add(standardLogCost, mul(16, add(ONE, mul(scale, 4))))
      };
    }
    return explorationInverseConstants[backend];
  }

  let cachedExplorationPowerCost = null;
  let cachedRawExplorationAmount = ZERO;

  function rawExplorationAmountForCost(powerCost, { cache = true } = {}) {
    const A=WIS.Core.Amount,whole=quantityValue(powerCost),quantity=whole?A.from(powerCost):null,cost=whole?null:maxBN(ZERO,powerCost);
    if(whole?A.compare(quantity,0)===0:!gt(cost,ZERO)||!isFiniteBN(cost))return ZERO;
    const costKey=cache?whole?JSON.stringify([A.serialize(quantity),WIS.Core.BigNum.coordinateArithmetic.active()]):cost:null;
    if(cache&&cachedExplorationPowerCost&&(whole?costKey===cachedExplorationPowerCost:typeof cachedExplorationPowerCost!=='string'&&eq(cost,cachedExplorationPowerCost)))return cachedRawExplorationAmount;
    const decimalTargetLogCost=whole?WIS.Core.AmountFormulas.log10(quantity):log10(cost);
    const numericTargetLogCost = toNumber(decimalTargetLogCost, Infinity);
    const { standardLogCost, standardLogNumber, scale, derivativeScale,
      decimalInversionThreshold } = explorationInverseParameters();
    // Above log10(amount)=16, the existing curve itself uses
    // log10(1 + amount)=log10(amount). Switch at that exact curve boundary;
    // merely fitting log10(cost) in Number is insufficient because a 64-step
    // linear bisection cannot span values such as 1e308.

    let result;
    if (Number.isFinite(numericTargetLogCost) && lte(decimalTargetLogCost, decimalInversionThreshold)) {
      // Preserve the established curve and bit-for-bit normal-range behaviour.
      let lowerLogAmount = -323;
      let upperLogAmount = Math.max(308, numericTargetLogCost);
      for (let iteration = 0; iteration < 64; iteration += 1) {
        const middleLogAmount = (lowerLogAmount + upperLogAmount) / 2;
        const logOnePlusAmount = middleLogAmount > 16
          ? middleLogAmount
          : toNumber(log10(add(ONE, pow10(middleLogAmount))), 0);
        const exponent = 1 + EXPLORATION_COST_EXPONENT_SCALE * Math.sqrt(logOnePlusAmount);
        const middleLogCost = standardLogNumber + middleLogAmount * exponent;
        if (middleLogCost < numericTargetLogCost) lowerLogAmount = middleLogAmount;
        else upperLogAmount = middleLogAmount;
      }
      result = pow10((lowerLogAmount + upperLogAmount) / 2);
    } else {
      // For these costs the solution is vastly above 10^16, where
      // log10(1 + amount) == log10(amount) at Decimal precision. Solve
      // x * (1 + scale * sqrt(x)) = log10(cost / standardCost) directly
      // in Decimal space instead of converting log10(cost) to Infinity.
      const targetVariableLogCost = maxBN(
        ZERO,
        sub(decimalTargetLogCost, standardLogCost)
      );
      let logAmount = gt(scale, ZERO)
        ? pow(div(targetVariableLogCost, scale), 2 / 3)
        : targetVariableLogCost;
      for (let iteration = 0; iteration < 32; iteration += 1) {
        const root = sqrt(maxBN(ZERO, logAmount));
        const calculated = mul(logAmount, add(ONE, mul(scale, root)));
        const derivative = add(ONE, mul(derivativeScale, root));
        const next = maxBN(ZERO, sub(
          logAmount,
          div(sub(calculated, targetVariableLogCost), derivative)
        ));
        if (eq(next, logAmount)) break;
        logAmount = next;
      }
      result = pow10(logAmount);
    }
    if (cache) {
      cachedExplorationPowerCost = costKey;
      cachedRawExplorationAmount = result;
    }
    return result;
  }

  function explorationAmountForCost(powerCost, options) {
    return mul(rawExplorationAmountForCost(powerCost, options), WIS.Core.Effects.product("explorationAmount", "sourceMultiplier", state));
  }

  function explorationManaAmount(explorationAmount) {
    const amount = maxBN(ZERO, explorationAmount);
    return smoothPowerSoftcap(
      amount,
      EXPLORATION_MANA_CURVE_CONFIG.scale,
      EXPLORATION_MANA_CURVE_CONFIG.earlyExponent,
      EXPLORATION_MANA_CURVE_CONFIG.lateExponent,
      EXPLORATION_MANA_CURVE_CONFIG.sharpness
    );
  }

  function divineSenseMultiplier() {
    return WIS.Core.Effects.value("divineSense", state);
  }

  function explorationBaseMana(powerCost = explorationPowerCostValue()) {
    return mul(EXPLORATION_BASE_MANA, explorationManaAmount(explorationAmountForCost(powerCost)));
  }

  function rollMysteriousGreenBottleAttempts(attempts) {
    return rollDynamicAttempts(
      attempts,
      () => treasuresUnlocked() && hasAchievement("goldenCore"),
      mysteriousGreenBottleChance,
      () => { WIS.Meta.Treasures.add(state, "mysteriousGreenBottle"); },
      { decayRatio: TREASURE_RULES.mysteriousGreenBottle.q, treasureKey: "mysteriousGreenBottle", probabilityAtOffset: (offset) => mysteriousGreenBottleChance(add(mysteriousGreenBottleCount(), offset)), awardMany: (count) => WIS.Meta.Treasures.add(state, "mysteriousGreenBottle", count) }
    );
  }

  function rollFuBaoAttempts(attempts) {
    return rollDynamicAttempts(
      attempts,
      () => hasAchievement("trueScale3"),
      fuBaoChance,
      () => { WIS.Meta.Treasures.add(state, "fuBao"); },
      { decayRatio: TREASURE_RULES.fuBao.q, treasureKey: "fuBao", probabilityAtOffset: (offset) => fuBaoChance(add(fuBaoCount(), offset)), awardMany: (count) => WIS.Meta.Treasures.add(state, "fuBao", count) }
    );
  }

  function rollNaturalTreasureAttempts(attempts) {
    return WIS.Cultivation.ExplorationProgress.natural(state, attempts);
  }

  function rollXuTianDingAttempts(attempts) {
    return rollDynamicAttempts(
      attempts,
      () => state.heavenlyTreasureLevel >= 1,
      xuTianDingChance,
      () => { WIS.Meta.Treasures.add(state, "xuTianDing"); },
      { decayRatio: TREASURE_RULES.xuTianDing.q, treasureKey: "xuTianDing", probabilityAtOffset: (offset) => xuTianDingChance(add(xuTianDingCount(), offset)), awardMany: (count) => WIS.Meta.Treasures.add(state, "xuTianDing", count) }
    );
  }

  function rollWanYaoFanAttempts(attempts) {
    return rollDynamicAttempts(
      attempts,
      () => state.heavenlyTreasureLevel >= 3,
      wanYaoFanChance,
      () => { WIS.Meta.Treasures.add(state, "wanYaoFan"); },
      { decayRatio: TREASURE_RULES.wanYaoFan.q, treasureKey: "wanYaoFan", probabilityAtOffset: (offset) => wanYaoFanChance(add(wanYaoFanCount(), offset)), awardMany: (count) => WIS.Meta.Treasures.add(state, "wanYaoFan", count) }
    );
  }

  function rollPhantomHeavenMirrorAttempts(attempts) {
    return rollDynamicAttempts(
      attempts,
      () => state.mysticHeavenlyTreasureLevel >= 1,
      phantomHeavenMirrorChance,
      () => { WIS.Meta.Treasures.add(state, "phantomHeavenMirror"); },
      { decayRatio: TREASURE_RULES.phantomHeavenMirror.q, treasureKey: "phantomHeavenMirror", probabilityAtOffset: (offset) => phantomHeavenMirrorChance(add(phantomHeavenMirrorCount(), offset)), awardMany: (count) => WIS.Meta.Treasures.add(state, "phantomHeavenMirror", count) }
    );
  }

  function rollMysticHeavenSacredTreeAttempts(attempts) {
    return rollDynamicAttempts(
      attempts,
      () => state.mysticHeavenlyTreasureLevel >= 2,
      mysticHeavenSacredTreeChance,
      () => { WIS.Meta.Treasures.add(state, "mysticHeavenSacredTree"); },
      { decayRatio: TREASURE_RULES.mysticHeavenSacredTree.q, treasureKey: "mysticHeavenSacredTree", probabilityAtOffset: (offset) => mysticHeavenSacredTreeChance(add(mysticHeavenSacredTreeCount(), offset)), awardMany: (count) => WIS.Meta.Treasures.add(state, "mysticHeavenSacredTree", count) }
    );
  }

  function rollMysticHeavenSpiritSlayingSwordAttempts(attempts) {
    return rollDynamicAttempts(
      attempts,
      () => state.mysticHeavenlyTreasureLevel >= 3,
      mysticHeavenSpiritSlayingSwordChance,
      () => { WIS.Meta.Treasures.add(state, "mysticHeavenSpiritSlayingSword"); },
      { decayRatio: TREASURE_RULES.mysticHeavenSpiritSlayingSword.q, treasureKey: "mysticHeavenSpiritSlayingSword", probabilityAtOffset: (offset) => mysticHeavenSpiritSlayingSwordChance(add(mysticHeavenSpiritSlayingSwordCount(), offset)), awardMany: (count) => WIS.Meta.Treasures.add(state, "mysticHeavenSpiritSlayingSword", count) }
    );
  }

  function rollBaLingChiAttempts(attempts, silent = false) {
    const gained = rollDynamicAttempts(
      attempts,
      () => state.heavenlyTreasureLevel >= 2,
      baLingChiChance,
      () => { WIS.Meta.Treasures.add(state, "baLingChi"); },
      { decayRatio: TREASURE_RULES.baLingChi.q, treasureKey: "baLingChi", probabilityAtOffset: (offset) => baLingChiChance(add(baLingChiCount(), offset)), awardMany: (count) => WIS.Meta.Treasures.add(state, "baLingChi", count) }
    );
    if (!silent && gt(gained, ZERO)) showNotice(`获得宝物烙印：仙道·八灵尺 +${gained}`);
    return gained;
  }

  function rollSeizeFoundationAttempts(attempts) {
    return WIS.Cultivation.ExplorationProgress.seize(state, attempts);
  }

  function* explorationJudgementSteps(attempts,effectiveAmount) {
    WIS.Simulation?.FastForward?.exploration(attempts,effectiveAmount);
    const count=yield ()=>maxBN(ZERO,BN(attempts)).floor();
    const progressUnits=yield ()=>maxBN(ZERO,effectiveAmount);
    if(!(yield ()=>gt(count,ZERO)||gt(progressUnits,ZERO)))return emptyExplorationRewards();
    if(runtime.isProjection()&&!runtime.isTreasurePrediction())return {...emptyExplorationRewards(),attempts:count};
    const rewards={attempts:count};
    rewards.tianNiPearl=yield ()=>rollTianNiPearlAttempts(progressUnits, true);
    rewards.greenBottle=yield ()=>rollMysteriousGreenBottleAttempts(progressUnits);
    rewards.fuBao=yield ()=>rollFuBaoAttempts(progressUnits);
    rewards.naturalTreasure=yield ()=>rollNaturalTreasureAttempts(progressUnits);
    rewards.xuTianDing=yield ()=>rollXuTianDingAttempts(progressUnits);
    rewards.wanYaoFan=yield ()=>rollWanYaoFanAttempts(progressUnits);
    rewards.phantomHeavenMirror=yield ()=>rollPhantomHeavenMirrorAttempts(progressUnits);
    rewards.mysticHeavenSacredTree=yield ()=>rollMysticHeavenSacredTreeAttempts(progressUnits);
    rewards.mysticHeavenSpiritSlayingSword=yield ()=>rollMysticHeavenSpiritSlayingSwordAttempts(progressUnits);
    rewards.seizeFoundation=yield ()=>rollSeizeFoundationAttempts(progressUnits);
    return rewards;
  }
  function processExplorationJudgements(attempts,effectiveAmount=attempts) {
    const iterator=explorationJudgementSteps(attempts,effectiveAmount);let next=iterator.next();
    while(!next.done)next=iterator.next(next.value());return next.value;
  }

  function prepareExplorationQuantityProgress(explorationAmount){
      const A=WIS.Core.Amount,L=WIS.Core.AmountLedger,gain=A.from(explorationAmount);
      const combined=A.add(A.fromParts(state.explorationProgress,state.explorationProgressResidual||[]),gain),split=A.splitInteger(combined),whole=split.whole,fractionParts=A.serialize(split.fraction);
      const attemptWords=L.add(A.words(whole),state.explorationAttemptResidual||[]),attempts=L.sign(attemptWords)>0?A.project(A.integerPart(A.fromParts(0,attemptWords))):ZERO;
      const compaction=A.compact(A.add(A.field(state.meta.statistics,'explorationTotal'),gain)),total=compaction.value,parts=A.serialize(total);
      return {attempts,fields:{explorationProgress:BN(fractionParts.main),explorationProgressResidual:fractionParts.tail.slice(),explorationAttemptResidual:L.subtract(attemptWords,[String(attempts)]),explorationTotal:BN(parts.main),explorationTotalResidual:parts.tail.slice(),explorationTotalApproximate:state.explorationTotalApproximate===true||compaction.compacted}};
  }
  function prepareExplorationProgress(explorationAmount) {
    if(WIS.Core.Amount?.enabled()){WIS.Meta.TreasureProgress.ensure(state);WIS.Cultivation.ExplorationProgress.ensure(state);return prepareExplorationQuantityProgress(explorationAmount);}
    if (!isFiniteBN(explorationAmount) || lt(explorationAmount, ZERO)) throw Error("探寻输入必须为有限非负数");
    WIS.Meta.TreasureProgress?.ensure(state);
    WIS.Cultivation.ExplorationProgress.ensure(state);
    const L = WIS.Meta.TreasureLedger;
    const integerWords = [], fractionalWords = [];
    // Split exact decimal words before projection: never add a tiny fraction
    // to a huge integer and then floor the rounded total. No huge powers of 10.
    const inputs = L.normalize([state.explorationProgress, ...(state.explorationProgressResidual || []), explorationAmount]);
    for (const word of inputs) {
      const m = /^(-?)(\d+)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(word);
      if (m) {
        const digits = m[2] + (m[3] || ""), exponent = BigInt(m[4] || 0) - BigInt((m[3] || "").length);
        if (exponent >= 0n) integerWords.push(word);
        else if (-exponent >= BigInt(digits.length)) fractionalWords.push(word);
        else {
          const cut = digits.length + Number(exponent);
          integerWords.push(m[1] + digits.slice(0, cut));
          fractionalWords.push(`${m[1]}${digits.slice(cut)}e${exponent}`);
        }
      } else {
        // Higher-layer represented values have no representable fractional
        // part above 1; tiny reciprocal-layer words remain intact below 1.
        (L.project(word).abs().lt(ONE) ? fractionalWords : integerWords).push(word);
      }
    }
    const fraction = L.normalize(fractionalWords);
    let carry = toNumber(L.value(fraction).floor(), NaN);
    if (!Number.isSafeInteger(carry) || Math.abs(carry) > L.MAX_TERMS) throw Error("探寻余数无法确认，未提交");
    // Exact comparisons resolve e.g. 1 - 1e-500, which projects to 1.
    while (L.compare(fraction, [carry]) < 0) carry--;
    while (L.compare(fraction, [carry + 1]) >= 0) carry++;
    const remainder = L.subtract(fraction, [carry]);
    const whole = L.normalize([...integerWords, carry, ...(state.explorationAttemptResidual || [])]);
    const attempts = L.sign(whole) > 0 ? L.value(whole).floor() : ZERO;
    const attemptResidual = L.subtract(whole, [attempts]);
    // Lifetime exploration is display-only; attempt/reward carries above stay exact.
    const previousTotal = state.explorationTotal || ZERO;
    const totalMain = add(previousTotal, explorationAmount), remainderMain = L.value(remainder);
    const approximate = state.explorationTotalApproximate === true ||
      !eq(sub(totalMain, previousTotal), explorationAmount) ||
      !eq(sub(totalMain, explorationAmount), previousTotal);
    const remainderResidual = L.subtract(remainder, [remainderMain]);
    // All validations finish before installing any counter. Signed integer
    // projection differences are carried, not reissued or silently discarded.
    return { attempts, fields: {
      explorationProgress: remainderMain, explorationProgressResidual: remainderResidual,
      explorationAttemptResidual: attemptResidual,
      explorationTotal: totalMain, explorationTotalResidual: [],
      explorationTotalApproximate: approximate
    } };
  }

  function commitExplorationProgress(accounting) {
    Object.assign(state, accounting.fields);
    return accounting.attempts;
  }

  function addExplorationProgress(explorationAmount) {
    return commitExplorationProgress(prepareExplorationProgress(explorationAmount));
  }

  function tryTianNiPearl() {
    if (!treasuresUnlocked() || !hasAchievement("daoFoundation")) return false;
    const gained = rollTianNiPearlAttempts(1, true);
    if (!gt(gained, ZERO)) return false;
    saveState();
    showNotice(`获得宝物烙印：仙道·天逆珠 ×${tianNiPearlCount()}`);
    return true;
  }

  function longevityCost() {
    return LONGEVITY_COSTS[state.longevityLevel] ?? ZERO;
  }

  function qiSpellCost() {
    return QI_SPELL_COSTS[state.qiSpellLevel] ?? ZERO;
  }

  function foundationSpellCost() {
    return FOUNDATION_SPELL_COSTS[state.foundationSpellLevel] ?? ZERO;
  }

  function goldenCoreLongevityCost() {
    return GOLDEN_CORE_LONGEVITY_COSTS[state.goldenCoreLongevityLevel] ?? ZERO;
  }

  function longevity800Cost() {
    return LONGEVITY_800_COSTS[state.longevity800Level] ?? ZERO;
  }

  function heavenlyTreasureCost() {
    return HEAVENLY_TREASURE_COSTS[state.heavenlyTreasureLevel] ?? ZERO;
  }

  function trueSpiritTransformationCost() {
    return TRUE_SPIRIT_TRANSFORMATION_COSTS[state.trueSpiritTransformationLevel] ?? ZERO;
  }

  function mysticHeavenlyTreasureCost() {
    return MYSTIC_HEAVENLY_TREASURE_COSTS[state.mysticHeavenlyTreasureLevel] ?? ZERO;
  }

  // Each quote starts from the unrounded curve. Only the final per-level
  // fee is rounded, so crossing a segment never compounds a previous ceiling.
  const apertureFees = [];
  const apertureGrowth = [
    IMMORTAL_APERTURE_GROWTH, IMMORTAL_APERTURE_CONFIG.lateGrowth, IMMORTAL_APERTURE_CONFIG.ultimateGrowth
  ].map(value => {
    const [whole, fraction = ""] = String(value).split(".");
    return { coefficient: BigInt(whole + fraction), places: fraction.length };
  });
  function immortalApertureCost(level = state.immortalApertureLevel) {
    const n = Math.max(0, Math.min(IMMORTAL_APERTURE_CAP, Math.floor(Number(level) || 0)));
    if (n >= IMMORTAL_APERTURE_CAP) return ZERO;
    if (apertureFees[n] !== undefined) return apertureFees[n];
    const late = Math.min(n, IMMORTAL_APERTURE_CONFIG.lateRuleStartLevel);
    const ultimate = Math.min(n, IMMORTAL_APERTURE_CONFIG.ultimateRuleStartLevel);
    let coefficient = BigInt(String(IMMORTAL_APERTURE_BASE_COST)), exponent = 0;
    [late, ultimate - late, n - ultimate].forEach((count, i) => {
      const factor = apertureGrowth[i];
      coefficient *= factor.coefficient ** BigInt(count);
      exponent -= factor.places * count;
    });
    const digits = WIS.Core.AmountProducts.economyPolicy.priceDigits;
    const text = String(coefficient);
    if (text.length > digits) {
      coefficient = BigInt(text.slice(0, digits)) + (/[1-9]/.test(text.slice(digits)) ? 1n : 0n);
      exponent += text.length - digits;
    }
    // Keep the decimal word through quoteExact, including the last two digits
    // that a projection to the display number could discard.
    return apertureFees[n] = String(coefficient) + "e" + exponent;
  }

  function buyMaxImmortalAperture(unitCostCeiling = null) {
    const resources = WIS.Core.Resources, amount = WIS.Core.Amount;
    const exact = amount?.enabled(), id = "cultivation.immortal.immortalPower";
    const balance = exact ? resources.readExact(id) : resources.getSystem("immortal", "immortalPower");
    const start = state.immortalApertureLevel, cap = immortalApertureCap();
    let target = start, total = exact ? amount.from(0) : ZERO;
    while (target < cap) {
      const unit = immortalApertureCost(target);
      if (unitCostCeiling && (exact
        ? amount.compare(unit, resources.quoteExact(id, unitCostCeiling)) > 0
        : gt(unit, unitCostCeiling))) break;
      const next = exact ? amount.add(total, resources.quoteExact(id, unit)) : add(total, unit);
      if (exact ? amount.compare(next, balance) > 0 : gt(next, balance)) break;
      total = next;
      target++;
    }
    if (target === start) return 0;
    // Each unit already carries the manual fee. Debit their sum without repricing it.
    const paid = exact ? resources.debitExact(id, total) : resources.spendSystem("immortal", "immortalPower", total);
    if (!paid) return 0;
    state.immortalApertureLevel = target;
    WIS.Core.Effects.invalidate();
    return target - start;
  }

  function manualImmortalAbilityHistory() {
    return state.cultivation.systems.immortal.history.manualAbilities;
  }

  function hasManuallyUpgradedImmortalAbility(key) {
    return manualImmortalAbilityHistory()[key] === true;
  }

  function recordManualProgress(history, key, action) {
    const before = Number(state[key]) || 0;
    action();
    if ((Number(state[key]) || 0) <= before) return;
    history()[key] = true;
    saveState();
  }

  function recordManualRealmBreakthrough(action) {
    const before = cultivationRealmLevel();
    action();
    const after = cultivationRealmLevel();
    if (after <= before) return;
    state.cultivation.systems.immortal.history.manualRealmLevel = Math.max(
      state.cultivation.systems.immortal.history.manualRealmLevel,
      after
    );
    saveState();
  }

  function autoUpgradeImmortalAbilities() {
    if (WIS.Cultivation.Xiuzhen?.qiPathSealed(state)) return 0;
    if (!state.immortalAbilityAutomationEnabled || !hasAchievement("infantSpirit") || !WIS.Core.Registries.isCultivationActive(state,"immortal")) return 0;
    const candidates = [
      { historyKey: "qiSpellLevel", cost: qiSpellCost, available: () => state.qiRefiningUnlocked && state.qiSpellLevel < 3, apply: () => { state.qiSpellLevel += 1; } },
      { historyKey: "immortalLifeUnlocked", cost: () => IMMORTAL_LIFE_COST, available: () => state.qiRefiningUnlocked && !state.immortalLifeUnlocked, apply: () => { state.immortalLifeUnlocked = true; } },
      { historyKey: "longevityLevel", cost: longevityCost, available: () => state.foundationUnlocked && state.longevityLevel < 2, apply: () => { state.longevityLevel += 1; } },
      { historyKey: "foundationSpellLevel", cost: foundationSpellCost, available: () => state.foundationUnlocked && state.foundationSpellLevel < 3, apply: () => { state.foundationSpellLevel += 1; } },
      { historyKey: "circulationUnlocked", cost: () => CIRCULATION_COST, available: () => state.foundationUnlocked && !state.circulationUnlocked, apply: () => { state.circulationUnlocked = true; } },
      { historyKey: "manaLiquefactionUnlocked", cost: () => MANA_LIQUEFACTION_COST, available: () => state.foundationUnlocked && !state.manaLiquefactionUnlocked, apply: () => { state.manaLiquefactionUnlocked = true; } },
      { historyKey: "techniqueUnlocked", cost: () => TECHNIQUE_COST, available: () => state.foundationUnlocked && !state.techniqueUnlocked, apply: () => { state.techniqueUnlocked = true; } },
      { historyKey: "goldenCoreLongevityLevel", cost: goldenCoreLongevityCost, available: () => state.goldenCoreUnlocked && state.goldenCoreLongevityLevel < 2, apply: () => { state.goldenCoreLongevityLevel += 1; } },
      { historyKey: "manaSolidificationUnlocked", cost: () => MANA_SOLIDIFICATION_COST, available: () => state.goldenCoreUnlocked && !state.manaSolidificationUnlocked, apply: () => { state.manaSolidificationUnlocked = true; } },
      { historyKey: "minorTechniqueUnlocked", cost: () => MINOR_TECHNIQUE_COST, available: () => state.goldenCoreUnlocked && !state.minorTechniqueUnlocked, apply: () => { state.minorTechniqueUnlocked = true; } },
      { historyKey: "magicTreasureUnlocked", cost: () => MAGIC_TREASURE_COST, available: () => state.goldenCoreUnlocked && !state.magicTreasureUnlocked, apply: () => { state.magicTreasureUnlocked = true; } },
      { historyKey: "materialControlUnlocked", cost: () => MATERIAL_CONTROL_COST, available: () => state.advancedRealmLevel >= 1 && !state.materialControlUnlocked, apply: () => { state.materialControlUnlocked = true; } },
      { historyKey: "flyingEscapeUnlocked", cost: () => FLYING_ESCAPE_COST, available: () => state.advancedRealmLevel >= 1 && !state.flyingEscapeUnlocked, apply: () => { state.flyingEscapeUnlocked = true; } },
      { historyKey: "longevity800Level", cost: longevity800Cost, available: () => state.advancedRealmLevel >= 1 && state.longevity800Level < 4, apply: () => { state.longevity800Level += 1; } },
      { historyKey: "divineSenseUnlocked", cost: () => DIVINE_SENSE_COST, available: () => state.advancedRealmLevel >= 1 && !state.divineSenseUnlocked, apply: () => { state.divineSenseUnlocked = true; } },
      { historyKey: "greatCultivatorUnlocked", cost: () => GREAT_CULTIVATOR_COST, available: () => state.advancedRealmLevel >= 1 && !state.greatCultivatorUnlocked, apply: () => { state.greatCultivatorUnlocked = true; } },
      { historyKey: "secondNascentSoulUnlocked", cost: () => SECOND_NASCENT_SOUL_COST, available: () => state.advancedRealmLevel >= 1 && !state.secondNascentSoulUnlocked, apply: () => { state.secondNascentSoulUnlocked = true; } },
      { historyKey: "spiritWorldAscensionUnlocked", cost: () => SPIRIT_WORLD_ASCENSION_COST, available: () => state.advancedRealmLevel >= 2 && !state.spiritWorldAscensionUnlocked, apply: () => { state.spiritWorldAscensionUnlocked = true; } },
      { historyKey: "auraControlUnlocked", cost: () => AURA_CONTROL_COST, available: () => state.advancedRealmLevel >= 2 && !state.auraControlUnlocked, apply: () => { state.auraControlUnlocked = true; } },
      { historyKey: "equalHeavenLongevityUnlocked", cost: () => EQUAL_HEAVEN_LONGEVITY_COST, available: () => state.advancedRealmLevel >= 2 && !state.equalHeavenLongevityUnlocked, apply: () => { state.equalHeavenLongevityUnlocked = true; } },
      { historyKey: "fiveElementsUnlocked", cost: () => FIVE_ELEMENTS_COST, available: () => state.advancedRealmLevel >= 2 && !state.fiveElementsUnlocked, apply: () => { state.fiveElementsUnlocked = true; } },
      { historyKey: "abundantAuraUnlocked", cost: () => ABUNDANT_AURA_COST, available: () => state.advancedRealmLevel >= 2 && !state.abundantAuraUnlocked, apply: () => { state.abundantAuraUnlocked = true; } },
      { historyKey: "heavenlyTreasureLevel", cost: heavenlyTreasureCost, available: () => state.advancedRealmLevel >= 2 && state.heavenlyTreasureLevel < 3, apply: () => { state.heavenlyTreasureLevel += 1; } },
      { historyKey: "brahmaDemonArtUnlocked", cost: () => BRAHMA_DEMON_ART_COST, available: () => state.advancedRealmLevel >= 3 && !state.brahmaDemonArtUnlocked, apply: () => { state.brahmaDemonArtUnlocked = true; } },
      { historyKey: "trueSpiritTransformationLevel", cost: trueSpiritTransformationCost, available: () => state.advancedRealmLevel >= 3 && state.trueSpiritTransformationLevel < 5, apply: () => { state.trueSpiritTransformationLevel += 1; } },
      { historyKey: "silverTadpoleScriptUnlocked", cost: () => SILVER_TADPOLE_SCRIPT_COST, available: () => state.advancedRealmLevel >= 3 && !state.silverTadpoleScriptUnlocked, apply: () => { state.silverTadpoleScriptUnlocked = true; } },
      { historyKey: "voidRefiningToQiUnlocked", cost: () => VOID_REFINING_TO_QI_COST, available: () => state.advancedRealmLevel >= 3 && !state.voidRefiningToQiUnlocked, apply: () => { state.voidRefiningToQiUnlocked = true; } },
      { historyKey: "immortalRealmDivineAbilityUnlocked", cost: () => IMMORTAL_REALM_DIVINE_ABILITY_COST, available: () => state.advancedRealmLevel >= 3 && !state.immortalRealmDivineAbilityUnlocked, apply: () => { state.immortalRealmDivineAbilityUnlocked = true; } },
      { historyKey: "spiritRefiningArtUnlocked", cost: () => SPIRIT_REFINING_ART_COST, available: () => state.advancedRealmLevel >= 3 && !state.spiritRefiningArtUnlocked, apply: () => { state.spiritRefiningArtUnlocked = true; } },
      { historyKey: "perfectedTechniqueUnlocked", cost: () => PERFECTED_TECHNIQUE_COST, available: () => state.advancedRealmLevel >= 4 && !state.perfectedTechniqueUnlocked, apply: () => { state.perfectedTechniqueUnlocked = true; } },
      { historyKey: "heavenEarthAuraUnlocked", cost: () => HEAVEN_EARTH_AURA_COST, available: () => state.advancedRealmLevel >= 4 && !state.heavenEarthAuraUnlocked, apply: () => { state.heavenEarthAuraUnlocked = true; } },
      { historyKey: "divineAbilityMasteryUnlocked", cost: () => DIVINE_ABILITY_MASTERY_COST, available: () => state.advancedRealmLevel >= 4 && !state.divineAbilityMasteryUnlocked, apply: () => { state.divineAbilityMasteryUnlocked = true; } },
      { historyKey: "dualInfantUnityUnlocked", cost: () => DUAL_INFANT_UNITY_COST, available: () => state.advancedRealmLevel >= 4 && !state.dualInfantUnityUnlocked, apply: () => { state.dualInfantUnityUnlocked = true; } },
      { historyKey: "auraIntoBodyUnlocked", cost: () => AURA_INTO_BODY_COST, available: () => state.advancedRealmLevel >= 4 && !state.auraIntoBodyUnlocked, apply: () => { state.auraIntoBodyUnlocked = true; } },
      { historyKey: "externalIncarnationUnlocked", cost: () => EXTERNAL_INCARNATION_COST, available: () => state.advancedRealmLevel >= 4 && !state.externalIncarnationUnlocked, apply: () => { state.externalIncarnationUnlocked = true; } },
      { historyKey: "demonRealmJourneyUnlocked", cost: () => DEMON_REALM_JOURNEY_COST, available: () => state.advancedRealmLevel >= 4 && !state.demonRealmJourneyUnlocked, apply: () => { state.demonRealmJourneyUnlocked = true; } },
      { historyKey: "returnToOriginUnlocked", cost: () => RETURN_TO_ORIGIN_COST, available: () => state.advancedRealmLevel >= 4 && !state.returnToOriginUnlocked, apply: () => { state.returnToOriginUnlocked = true; } },
      { historyKey: "natalMagicTreasureUnlocked", cost: () => NATAL_MAGIC_TREASURE_COST, available: () => state.advancedRealmLevel >= 5 && !state.natalMagicTreasureUnlocked, apply: () => { state.natalMagicTreasureUnlocked = true; } },
      { historyKey: "perfectedTechniqueCompletionUnlocked", cost: () => PERFECTED_TECHNIQUE_COMPLETION_COST, available: () => state.advancedRealmLevel >= 5 && !state.perfectedTechniqueCompletionUnlocked, apply: () => { state.perfectedTechniqueCompletionUnlocked = true; } },
      { historyKey: "roamSpiritWorldUnlocked", cost: () => ROAM_SPIRIT_WORLD_COST, available: () => state.advancedRealmLevel >= 5 && !state.roamSpiritWorldUnlocked, apply: () => { state.roamSpiritWorldUnlocked = true; } },
      { historyKey: "descendRealmUnlocked", cost: () => DESCEND_REALM_COST, available: () => state.advancedRealmLevel >= 5 && !state.descendRealmUnlocked, apply: () => { state.descendRealmUnlocked = true; } },
      { historyKey: "mysticHeavenlyTreasureLevel", cost: mysticHeavenlyTreasureCost, available: () => state.advancedRealmLevel >= 5 && state.mysticHeavenlyTreasureLevel < 3, apply: () => { state.mysticHeavenlyTreasureLevel += 1; } },
      { historyKey: "nascentSoulCompletionUnlocked", cost: () => NASCENT_SOUL_COMPLETION_COST, available: () => state.advancedRealmLevel >= 5 && !state.nascentSoulCompletionUnlocked, apply: () => { state.nascentSoulCompletionUnlocked = true; } },
      { historyKey: "spiritTravelVoidUnlocked", cost: () => SPIRIT_TRAVEL_VOID_COST, available: () => state.advancedRealmLevel >= 5 && !state.spiritTravelVoidUnlocked, apply: () => { state.spiritTravelVoidUnlocked = true; } },
      { historyKey: "goldenSealScriptUnlocked", cost: () => GOLDEN_SEAL_SCRIPT_COST, available: () => state.advancedRealmLevel >= 5 && !state.goldenSealScriptUnlocked, apply: () => { state.goldenSealScriptUnlocked = true; } },
      { resourceKey: "immortalPower", historyKey: "undyingPrimordialSpiritUnlocked", cost: () => UNDYING_PRIMORDIAL_SPIRIT_COST, available: () => state.advancedRealmLevel >= 6 && !state.undyingPrimordialSpiritUnlocked, apply: () => { state.undyingPrimordialSpiritUnlocked = true; } },
      { resourceKey: "immortalPower", historyKey: "immortalApertureLevel", cost: immortalApertureCost, available: () => state.advancedRealmLevel >= 6 && state.immortalApertureLevel < immortalApertureCap(), apply: () => { state.immortalApertureLevel += 1; }, buyMax: buyMaxImmortalAperture },
      { resourceKey: "immortalPower", historyKey: "xuanImmortalBodyUnlocked", cost: () => XUAN_IMMORTAL_BODY_COST, available: () => state.advancedRealmLevel >= 6 && !state.xuanImmortalBodyUnlocked, apply: () => { state.xuanImmortalBodyUnlocked = true; } },
      { resourceKey: "immortalPower", historyKey: "lawUnlocked", cost: () => LAW_COST, available: () => state.advancedRealmLevel >= 6 && !state.lawUnlocked, apply: () => { state.lawUnlocked = true; } },
      { resourceKey: "immortalPower", historyKey: "immortalApertureIIUnlocked", cost: () => IMMORTAL_POWER_ABILITY_COSTS.immortalApertureII, available: () => state.advancedRealmLevel >= 7 && !state.immortalApertureIIUnlocked, apply: () => { state.immortalApertureIIUnlocked = true; } },
      { resourceKey: "immortalPower", historyKey: "spiritDomainUnlocked", cost: () => IMMORTAL_POWER_ABILITY_COSTS.spiritDomain, available: () => state.advancedRealmLevel >= 7 && !state.spiritDomainUnlocked, apply: () => { state.spiritDomainUnlocked = true; } },
      { resourceKey: "immortalPower", historyKey: "threadsOfLawUnlocked", cost: () => IMMORTAL_POWER_ABILITY_COSTS.threadsOfLaw, available: () => state.advancedRealmLevel >= 7 && !state.threadsOfLawUnlocked, apply: () => { state.threadsOfLawUnlocked = true; } },
      { resourceKey: "immortalPower", historyKey: "immortalApertureIIIUnlocked", cost: () => IMMORTAL_POWER_ABILITY_COSTS.immortalApertureIII, available: () => state.advancedRealmLevel >= 7 && state.immortalApertureIIUnlocked && !state.immortalApertureIIIUnlocked, apply: () => { state.immortalApertureIIIUnlocked = true; } },
      { resourceKey: "immortalPower", historyKey: "spiritCaptureReturnUnlocked", cost: () => IMMORTAL_POWER_ABILITY_COSTS.spiritCaptureReturn, available: () => state.advancedRealmLevel >= 7 && !state.spiritCaptureReturnUnlocked, apply: () => { state.spiritCaptureReturnUnlocked = true; } },
      { resourceKey: "immortalPower", historyKey: "indestructibleDharmaBodyUnlocked", cost: () => IMMORTAL_POWER_ABILITY_COSTS.indestructibleDharmaBody, available: () => state.advancedRealmLevel >= 7 && !state.indestructibleDharmaBodyUnlocked, apply: () => { state.indestructibleDharmaBodyUnlocked = true; } },
      { resourceKey: "immortalPower", historyKey: "fiveElementsTreasureUnlocked", cost: () => IMMORTAL_POWER_ABILITY_COSTS.fiveElementsTreasure, available: () => state.advancedRealmLevel >= 7 && !state.fiveElementsTreasureUnlocked, apply: () => { state.fiveElementsTreasureUnlocked = true; } },
      { resourceKey: "immortalPower", historyKey: "immortalApertureIVUnlocked", cost: () => IMMORTAL_POWER_ABILITY_COSTS.immortalApertureIV, available: () => state.advancedRealmLevel >= 7 && state.immortalApertureIIIUnlocked && !state.immortalApertureIVUnlocked, apply: () => { state.immortalApertureIVUnlocked = true; } },
      { resourceKey: "immortalPower", historyKey: "immortalApertureVUnlocked", cost: () => IMMORTAL_POWER_ABILITY_COSTS.immortalApertureV, available: () => state.advancedRealmLevel >= 8 && state.immortalApertureIVUnlocked && !state.immortalApertureVUnlocked, apply: () => { state.immortalApertureVUnlocked = true; } },
      { resourceKey: "immortalPower", historyKey: "lawAffinityUnlocked", cost: () => IMMORTAL_POWER_ABILITY_COSTS.lawAffinity, available: () => state.advancedRealmLevel >= 8 && state.threadsOfLawUnlocked && !state.lawAffinityUnlocked, apply: () => { state.lawAffinityUnlocked = true; } },
      { resourceKey: "immortalPower", historyKey: "flawlessJadeBodyUnlocked", cost: () => IMMORTAL_POWER_ABILITY_COSTS.flawlessJadeBody, available: () => state.advancedRealmLevel >= 8 && !state.flawlessJadeBodyUnlocked, apply: () => { state.flawlessJadeBodyUnlocked = true; } },
      { resourceKey: "immortalPower", historyKey: "spiritDomainWorldTransformationUnlocked", cost: () => IMMORTAL_POWER_ABILITY_COSTS.spiritDomainWorldTransformation, available: () => state.advancedRealmLevel >= 8 && state.spiritDomainUnlocked && !state.spiritDomainWorldTransformationUnlocked, apply: () => { state.spiritDomainWorldTransformationUnlocked = true; } },
      { resourceKey: "immortalPower", historyKey: "immortalApertureVIUnlocked", cost: () => IMMORTAL_POWER_ABILITY_COSTS.immortalApertureVI, available: () => state.advancedRealmLevel >= 8 && state.immortalApertureVUnlocked && !state.immortalApertureVIUnlocked, apply: () => { state.immortalApertureVIUnlocked = true; } },
      { resourceKey: "immortalPower", historyKey: "soulQualitativeChangeUnlocked", cost: () => IMMORTAL_POWER_ABILITY_COSTS.soulQualitativeChange, available: () => state.advancedRealmLevel >= 8 && !state.soulQualitativeChangeUnlocked, apply: () => { state.soulQualitativeChangeUnlocked = true; } },
      { resourceKey: "immortalPower", historyKey: "immortalApertureVIIUnlocked", cost: () => IMMORTAL_POWER_ABILITY_COSTS.immortalApertureVII, available: () => state.advancedRealmLevel >= 8 && state.immortalApertureVIUnlocked && !state.immortalApertureVIIUnlocked, apply: () => { state.immortalApertureVIIUnlocked = true; } },
      { resourceKey: "immortalPower", historyKey: "trinityUnlocked", cost: () => IMMORTAL_POWER_ABILITY_COSTS.trinity, available: () => state.advancedRealmLevel >= 9 && !state.trinityUnlocked, apply: () => { state.trinityUnlocked = true; } },
      { resourceKey: "immortalPower", historyKey: "unityWithDaoUnlocked", cost: () => IMMORTAL_POWER_ABILITY_COSTS.unityWithDao, available: () => state.advancedRealmLevel >= 9 && !state.unityWithDaoUnlocked, apply: () => { state.unityWithDaoUnlocked = true; } },
      { resourceKey: "immortalPower", historyKey: "lawOriginUnlocked", cost: () => IMMORTAL_POWER_ABILITY_COSTS.lawOrigin, available: () => state.advancedRealmLevel >= 9 && !state.lawOriginUnlocked, apply: () => { state.lawOriginUnlocked = true; } },
      { resourceKey: "immortalPower", historyKey: "lawCrystalFilamentUnlocked", cost: () => IMMORTAL_POWER_ABILITY_COSTS.lawCrystalFilament, available: () => state.advancedRealmLevel >= 9 && !state.lawCrystalFilamentUnlocked, apply: () => { state.lawCrystalFilamentUnlocked = true; } },
      { resourceKey: "immortalPower", historyKey: "severThreeCorpsesUnlocked", cost: () => IMMORTAL_POWER_ABILITY_COSTS.severThreeCorpses, available: () => state.advancedRealmLevel >= 9 && !state.threeCorpseChallengesUnlocked, apply: () => { state.severThreeCorpsesUnlocked = true; state.threeCorpseChallengesUnlocked = true; } },
      { resourceKey: "immortalPower", historyKey: "ultimateImmortalApertureUnlocked", cost: () => IMMORTAL_POWER_ABILITY_COSTS.ultimateImmortalAperture, available: () => state.advancedRealmLevel >= 9 && ultimateImmortalAperturePrerequisiteMet() && !state.ultimateImmortalApertureUnlocked, apply: () => { state.ultimateImmortalApertureUnlocked = true; } },
      { resourceKey: "immortalPower", historyKey: "daoLawUnityUnlocked", cost: () => IMMORTAL_POWER_ABILITY_COSTS.daoLawUnity, available: () => state.advancedRealmLevel >= 10 && !state.daoLawUnityUnlocked, apply: () => { state.daoLawUnityUnlocked = true; } },
      { resourceKey: "immortalPower", historyKey: "daoDomainUnlocked", cost: () => IMMORTAL_POWER_ABILITY_COSTS.daoDomain, available: () => state.advancedRealmLevel >= 10 && !state.daoDomainUnlocked, apply: () => { state.daoDomainUnlocked = true; } },
      { resourceKey: "immortalPower", historyKey: "daoPowerUnlocked", cost: () => IMMORTAL_POWER_ABILITY_COSTS.daoPower, available: () => state.advancedRealmLevel >= 10 && !state.daoPowerUnlocked, apply: () => { state.daoPowerUnlocked = true; } },
      { resourceKey: "immortalPower", historyKey: "daoTimeLawUnlocked", cost: () => IMMORTAL_POWER_ABILITY_COSTS.daoTimeLaw, available: () => state.advancedRealmLevel >= 10 && !state.daoTimeLawUnlocked, apply: () => { state.daoTimeLawUnlocked = true; } },
      { resourceKey: "immortalPower", historyKey: "daoAssimilationUnlocked", cost: () => IMMORTAL_POWER_ABILITY_COSTS.daoAssimilation, available: () => state.advancedRealmLevel >= 10 && !state.daoAssimilationUnlocked, apply: () => { state.daoAssimilationUnlocked = true; } }
    ];
    candidates.forEach((candidate) => {
      const available = candidate.available;
      candidate.available = () => hasManuallyUpgradedImmortalAbility(candidate.historyKey) && available();
    });
    // 散功重修与转世重修会重置进度并要求确认，永远不进入自动升级候选。
    if (WIS.Simulation.FixedSegment?.collectCandidates?.("ability", candidates, "mana", 32)) return 0;
    const audit = WIS.Simulation?.FastForward?.auditCandidates;
    if (audit) { audit.push(...candidates.map(c => {
      const available = c.available();
      return {kind: 'ability', id: c.historyKey, available, resourceKey: c.resourceKey || 'mana',
        cost: available ? c.cost() : null};
    })); return 0; }
    let purchases = 0;
    let purchaseOperations = 0;
    const maximumPurchaseOperations = 32;
    const manaCandidates = candidates.filter((candidate) => candidate.resourceKey !== "immortalPower");
    const immortalPowerCandidates = candidates.filter((candidate) => candidate.resourceKey === "immortalPower");
    while (purchaseOperations < maximumPurchaseOperations) {
      const purchased = purchaseCheapestAvailable(manaCandidates, "mana") ||
        purchaseCheapestAvailable(immortalPowerCandidates, "immortalPower");
      if (!purchased) break;
      purchases += purchased;
      purchaseOperations += 1;
    }
    return purchases;
  }

  function autoBreakthroughImmortalRealms() {
    if (!state.immortalRealmAutomationEnabled || !hasAchievement("bodyIntegration") || !WIS.Core.Registries.isCultivationActive(state,"immortal")) return 0;
    if (qiRefiningChallengeActive()) {
      if (nextQiLayer(state.currentQiLayer) === null) {
        if (runtime.isOfflineExecution() && state.currentQiLayer !== Number.MAX_SAFE_INTEGER)
          throw qiLayerRepresentationError(state.currentQiLayer);
        return 0;
      }
      const run = () => {
        const result = advanceQiLayersBatch(false);
        return typeof result === "number" ? result : 0;
      };
      if (WIS.Simulation.FixedSegment?.collectCandidates?.("realm", [{
        available: () => true, run
      }], "mana", 1)) return 0;
      return run();
    }
    const candidates = [
      { resourceKey: "power", cost: () => QI_REFINING_COST, available: () => !state.qiRefiningUnlocked, apply: () => { state.qiRefiningUnlocked = true; } },
      { resourceKey: "mana", cost: foundationCost, available: () => state.qiRefiningUnlocked && !state.foundationUnlocked, apply: () => { state.foundationUnlocked = true; } },
      { resourceKey: "mana", cost: goldenCoreCost, available: () => state.foundationUnlocked && !state.goldenCoreUnlocked, apply: () => { state.goldenCoreUnlocked = true; } },
      ...ADVANCED_REALMS.map((_realm, index) => ({
        resourceKey: advancedRealmResource(index),
        cost: () => advancedRealmCost(index),
        available: () => state.goldenCoreUnlocked && state.advancedRealmLevel === index &&
          (index !== 9 || (
            WIS.Meta.Challenges.completionCount(state, "severSelfCorpse") >= 1 &&
            state.activeChallenge !== "severEvilCorpse"
          )),
        apply: () => {
          applyAdvancedRealmBreakthrough(index);
        }
      }))
    ];
    const manualRealmLevel = state.cultivation.systems.immortal.history.manualRealmLevel;
    candidates.forEach((candidate, index) => {
      const available = candidate.available;
      candidate.available = () => manualRealmLevel >= index + 1 && available();
    });
    if (WIS.Simulation.FixedSegment?.collectCandidates?.("realm", candidates, "mana", 3 + ADVANCED_REALMS.length)) return 0;
    const audit = WIS.Simulation?.FastForward?.auditCandidates;
    if (audit) { audit.push(...candidates.map((c, index) => {
      const available = c.available();
      return {kind: 'realm', id: index, available, resourceKey: c.resourceKey,
        cost: available ? c.cost() : null};
    })); return 0; }
    let breakthroughs = 0;
    const maximumBreakthroughs = 3 + ADVANCED_REALMS.length;
    while (breakthroughs < maximumBreakthroughs) {
      const next = candidates.find((candidate) => candidate.available());
      if (!next) break;
      const cost = next.cost();
      if (!gt(cost, ZERO)) break;
      const affordable = next.resourceKey === "power"
        ? WIS.Core.Resources.canAfford("power", cost)
        : WIS.Core.Resources.canAffordSystem("immortal", next.resourceKey, cost);
      if (!affordable) break;
      if (!(next.resourceKey === "power" ? WIS.Core.Resources.spend("power", cost) : WIS.Core.Resources.spendSystem("immortal", next.resourceKey, cost))) break;
      next.apply();
      breakthroughs += 1;
    }
    return breakthroughs;
  }

  function cultivationSelectionStatus(current,id) {
    if(WIS.Cultivation.Mystic?.frozen(current))return "challenge";
    if (!WIS.Meta.Achievements.has(current,"scale2")) return "locked";
    if (WIS.Core.Registries.isCultivationActive(current,id)) return "selected";
    const path=current.meta.infinity?.daluoPath;
    if(path && path!=="pending" && path!==id)return "challenge";
    const challenge = current.activeChallenge;
    const required = WIS.Core.Config.challenges[challenge]?.system;
    // In a system challenge only a previously paused partner may rejoin.
    if (challenge === "fiveMisfortunes" || (required && required !== id &&
        !(current.cultivation.paused?.includes(id) && WIS.Core.Registries.isCultivationActive(current,required)))) return "challenge";
    if (!current.cultivation.active) return "ready";
    if (!WIS.Meta.Achievements.has(current,"systemMastery")) return "locked";
    return "ready";
  }

  function applyCultivationSelection(current,systemName) {
    if(WIS.Cultivation.ScienceReplay?.isolated(current))return null;
    const id = systemName === "仙道" ? "immortal" : systemName === "武道" ? "martial" : systemName==="科幻"?"science":systemName==="职业者"?"adventurer":systemName==="神秘学"?"mystic":null;
    if (!id || cultivationSelectionStatus(current,id) !== "ready") return null;
    runtime.assertMutable();
    const cultivation = {...current.cultivation};
    const resuming = cultivation.paused?.includes(id);
    const proof=id==='mystic'&&!resuming&&cultivation.active?WIS.Cultivation.Mystic.proofOffer(current):null;
    if (cultivation.active) cultivation.additional = [...(cultivation.additional || []), id];
    else cultivation.active = id;
    if (resuming) {
      cultivation.paused = cultivation.paused.filter(other => other !== id);
      if (!cultivation.paused.length) delete cultivation.paused;
    }
    if(!resuming&&(id==='immortal'||id==='martial'))
      WIS.Cultivation.PathStatistics.count(current,id+'Choices');
    current.cultivation = cultivation;
    if(id==='science')WIS.Cultivation.Science.select(current);
    if(id==='adventurer')WIS.Cultivation.Adventurer.select(current);
    if(id==='mystic'){
      WIS.Cultivation.Mystic.select(current,proof);
      if(resuming)WIS.Cultivation.Mystic.promoted(current);
    }
    if(current.meta.infinity?.daluoPath==="pending")current.meta.infinity.daluoPath=id;
    if(cultivation.additional?.length)WIS.Meta.Achievements.record(current,"dualCultivation");
    let granted=false;
    if(id==="immortal"){
      if(!resuming)current.immortalSelectionCount+=1;
      granted=resuming?reconcileMahayanaReincarnationEffects(current):grantMahayanaReincarnationEffects(current);
    }
    WIS.Core.Effects.invalidate();
    return {grantedMahayana:granted};
  }

  function canStopCultivation(current,id) {
    if(WIS.Cultivation.ScienceReplay?.isolated(current))return false;
    if(WIS.Cultivation.Mystic?.frozen(current))return false;
    if(id==='adventurer'&&WIS.Cultivation.Adventurer?.inHeart(current))return false;
    return Boolean(current.cultivation.additional?.length &&
      WIS.Core.Registries.isCultivationActive(current,id) && !current.meta.infinity?.daluoPath &&
      WIS.Core.Config.challenges[current.activeChallenge]?.system !== id);
  }

  function stopAdditionalCultivation(current,id) {
    if (!canStopCultivation(current,id)) return false;
    runtime.assertMutable();
    if(current.cultivation.systems.mystic)WIS.Cultivation.Mystic.recordOther(current);
    const [active,...additional] = WIS.Core.Registries.activeCultivationIds(current).filter(other => other !== id);
    const cultivation = {...current.cultivation,active,additional,
      paused:[...(current.cultivation.paused || []),id]};
    if (!cultivation.additional.length) delete cultivation.additional;
    current.cultivation = cultivation;
    if(cultivation.systems.mystic?.proof){
      if(id==='mystic'||!WIS.Cultivation.Mystic.proofActive(current))cultivation.systems.mystic.proof.expired=true;
    }
    WIS.Core.Effects.invalidate();
    return true;
  }

  function chooseCultivation(systemName,mode="choose") {
    if (mode==="stop") {
      const id = systemName==="仙道" ? "immortal" : systemName==="武道" ? "martial" : systemName==="科幻"?"science":systemName==="职业者"?"adventurer":systemName==="神秘学"?"mystic":null;
      if (!stopAdditionalCultivation(state,id)) return;
      runtime.call("resetCultivationPage");saveState();render();
      showNotice(`已停止兼修${systemName}，进度已保留`);
      return;
    }
    const selected=applyCultivationSelection(state,systemName);
    if(!selected)return;
    runtime.call("resetCultivationPage");saveState();render();
    showNotice(selected.grantedMahayana ? "仙道已生效，「大乘」已补齐 3 层转世重修效果" : `已选择${systemName}体系`);
  }

  // Selection, breakthroughs and restore all use the same four fields.
  // Private reset/load candidates do not invalidate the live lookup cache.
  function applyMahayanaLevels(current) {
    if (!WIS.Core.Registries.isCultivationActive(current,"immortal")) return false;
    if (!WIS.Meta.Achievements.has(current,"mahayana") &&
        !(current.advancedRealmLevel >= MAHAYANA_ADVANCED_REALM_LEVEL)) return false;
    if (current.reincarnationLevel >= 3 && current.permanentRootLevel >= 3 &&
        current.reincarnationEffectLevel >= 3 && current.reincarnationManaJRewardLevel >= 3) return false;
    current.reincarnationLevel = current.permanentRootLevel = 3;
    current.reincarnationEffectLevel = current.reincarnationManaJRewardLevel = 3;
    return true;
  }

  function grantMahayanaReincarnationEffects(current = state) {
    const changed = applyMahayanaLevels(current);
    if (changed) WIS.Core.Effects.invalidate();
    return changed;
  }

  function reconcileMahayanaReincarnationEffects(current = state) {
    if (WIS.Core.Reset.legacyMahayanaReplay()) return false;
    return current===state ? grantMahayanaReincarnationEffects() : applyMahayanaLevels(current);
  }

  function applyAdvancedRealmBreakthrough(index) {
    state.advancedRealmLevel = index + 1;
    if (index === 5) state.minorTribulationExplorationLoad = ZERO;
    if (index === 5) state.immortalSpiritPowerUnlocked = true;
    if (index === 0) {
      state.reincarnationManaJRewardLevel = Math.max(
        state.reincarnationManaJRewardLevel,
        state.reincarnationEffectLevel
      );
    }
    if (hasReachedMahayanaThisRun()) grantMahayanaReincarnationEffects();
  }

  // Use the same gates as the actual command. The read-only evaluation
  // stops before the first debit, history update or presentation callback.
  let inspectingPurchase=false;
  function canPurchaseAt(snapshot,method,args=[]) {
    const byId=method==='buyAbility';
    const fn=byId ? abilities[args[0]] : api[method];
    if(typeof fn!=='function'||!(/^(buy|unlock)/.test(method)))return null;
    return runtime.withEvaluationState(snapshot,()=>{
      if(method==='unlockFoundation'&&qiRefiningChallengeActive())return null;
      const previous=inspectingPurchase;
      inspectingPurchase=true;
      try{return fn(...(byId?args.slice(1):args))===true;}
      finally{inspectingPurchase=previous;}
    });
  }
  function unlockQiRefining() {
    if (!WIS.Core.Registries.isCultivationActive(state,"immortal") || state.qiRefiningUnlocked || !WIS.Core.Resources.canAfford("power", QI_REFINING_COST)) return;
    const previousAchievements = achievementStates();
    if (inspectingPurchase) return true;
    if (!WIS.Core.Resources.spend("power", QI_REFINING_COST)) return false;
    state.qiRefiningUnlocked = true;
    WIS.Meta.Achievements.recordCurrent();
    saveState();
    render();
    notifyNewAchievements(previousAchievements);
  }

  function breathe() { return performBreathing(); }
  function performBreathing(prepareOnly = false) {
    if(WIS.Cultivation.ScienceReplay?.isolated(state))return false;
    if (!state.qiRefiningUnlocked) return;
    if (WIS.Core.Amount?.enabled()?WIS.Core.Amount.compare(stockValue('joules'),3000)<0:lt(state.joules,3000)) return;
    if (!gt(manualPreparationTask('breathing-eligibility',function*(){return yield ()=>breathingManaGain();}), ZERO)) return;
    // A sliced action may resume from an already credited segment. Compare
    // against the original stock, not the start of the final slice.
    let before=null,opening;
    if(WIS.Core.ResourcePrecision?.active()){
      const work=manualQuantityPreparation;
      before=work?.initialMana;
      if(before==null){
        before=stockValue('mana');
        const pool=state.cultivation.systems.immortal.resources.incomePool;
        if(pool)opening=Object.fromEntries(Object.entries(pool).map(([k,v])=>[k,Array.from(v)]));
        if(work){work.initialMana=before;work.initialPool=opening;}
      }else opening=work.initialPool;
    }
    const gained = breathingManaAction(true);
    if(before&&WIS.Core.Amount.compare(stockValue('mana'),before)<=0&&
       state.heavenlyTreasureLevel<2&&!(hasAchievement('daoFoundation')&&treasuresUnlocked())){
      // A rejected exchange pays no J, so it must not fund a future credit.
      const resources=state.cultivation.systems.immortal.resources;
      if(opening)resources.incomePool=opening;
      else delete resources.incomePool;
      return false;
    }
    const posted=before?WIS.Core.Amount.postedDelta(stockValue('mana'),before):gained;
    const complete = () => {
    if (quantityValue(gained)?WIS.Core.Amount.compare(gained,0)<=0:!gt(gained,ZERO)) return false;
    WIS.Core.Resources.consumeJoules(state);
    WIS.Core.State.addStatistic(state,'lifetimeTotalMana',posted);
    WIS.Core.State.addStatistic(state,'currentRebirthTotalMana',posted);
    tryTianNiPearl();
    rollBaLingChiAttempts(1);
    updateLifetimeStatistics();
    saveState();
    render();
    return true;
    };
    return prepareOnly ? complete : complete();
  }

  function minorTribulationPreviewForExploration(
    explorationAmount,
    currentExplorationLoad = state.minorTribulationExplorationLoad
  ) {
    const currentManaExponent = minorTribulationExplorationManaExponent();
    if (state.advancedRealmLevel < 2 || state.advancedRealmLevel >= 6) {
      return { triggered: false, nextLoad: ZERO, remainingLoad: ZERO, loadFactor: ZERO, manaExponent: currentManaExponent };
    }
    const nextLoad = add(maxBN(ZERO, currentExplorationLoad), maxBN(ZERO, explorationAmount));
    const triggerLoad = minorTribulationTriggerLoad();
    if (lt(nextLoad, triggerLoad)) {
      return { triggered: false, nextLoad, remainingLoad: nextLoad, loadFactor: ZERO, manaExponent: currentManaExponent };
    }
    const loadFactor = div(nextLoad, triggerLoad);
    const loadMagnitude = toNumber(log10(add(ONE, loadFactor)), Infinity);
    const calculatedInitialExponent = Math.max(
      minorTribulationExplorationMinimumExponent(),
      minorTribulationExplorationBaseExponent()
        - minorTribulationExplorationDecayCoefficient() * loadMagnitude
    );
    const rawRemainingLoad = maxBN(ZERO, nextLoad.mod(triggerLoad));
    const remainingLoad = eq(rawRemainingLoad, triggerLoad) ? ZERO : rawRemainingLoad;
    return {
      triggered: true,
      nextLoad,
      remainingLoad,
      loadFactor,
      manaExponent: minorTribulationExplorationManaExponent(true, calculatedInitialExponent)
    };
  }

  function registerSuccessfulExploration(explorationAmount, preview = null) {
    if (state.advancedRealmLevel < 2 || state.advancedRealmLevel >= 6) {
      state.minorTribulationExplorationLoad = ZERO;
      return false;
    }
    const triggerPreview = preview || minorTribulationPreviewForExploration(explorationAmount);
    state.minorTribulationExplorationLoad = triggerPreview.remainingLoad;
    return triggerPreview.triggered;
  }

  function unlockFoundation() {
    if (qiRefiningChallengeActive()) {
      return advanceQiLayersBatch(true);
    }
    const cost = foundationCost();
    if (!state.qiRefiningUnlocked || state.foundationUnlocked || !canAffordMana(cost)) return;
    const previousAchievements = achievementStates();
    if (inspectingPurchase) return true;
    if (!WIS.Core.Resources.spendSystem("immortal", "mana", cost)) return false;
    state.foundationUnlocked = true;
    WIS.Meta.Achievements.recordCurrent();
    saveState();
    render();
    notifyNewAchievements(previousAchievements);
  }

  function unlockGoldenCore() {
    if (qiRefiningChallengeActive()) return;
    const cost = goldenCoreCost();
    if (!state.foundationUnlocked || state.goldenCoreUnlocked || !canAffordMana(cost)) return;
    const previousAchievements = achievementStates();
    if (inspectingPurchase) return true;
    if (!WIS.Core.Resources.spendSystem("immortal", "mana", cost)) return false;
    state.goldenCoreUnlocked = true;
    WIS.Meta.Achievements.recordCurrent();
    saveState();
    render();
    notifyNewAchievements(previousAchievements);
  }

  function unlockAdvancedRealm(index) {
    if (qiRefiningChallengeActive()) return;
    const cost = advancedRealmCost(index);
    const resourceKey = advancedRealmResource(index);
    if (!state.goldenCoreUnlocked || state.advancedRealmLevel !== index ||
        (index === 9 && (
          WIS.Meta.Challenges.completionCount(state, "severSelfCorpse") < 1 ||
          state.activeChallenge === "severEvilCorpse"
        )) ||
        !WIS.Core.Resources.canAffordSystem("immortal", resourceKey, cost)) return;
    const previousAchievements = achievementStates();
    if (inspectingPurchase) return true;
    if (!WIS.Core.Resources.spendSystem("immortal", resourceKey, cost)) return false;
    applyAdvancedRealmBreakthrough(index);
    checkActiveChallengeCompletion();
    WIS.Meta.Achievements.recordCurrent();
    saveState();
    render();
    notifyNewAchievements(previousAchievements);
  }

  function highestQualifiedQiLayer(currentLayer, mana) {
    const nextLayer = nextQiLayer(currentLayer);
    if (nextLayer === null) return { layer: currentLayer, status: "representation-limit" };
    const qualifies=layer=>WIS.Core.Amount?.enabled()?WIS.Core.Amount.compare(mana,qiLayerRequirement(layer))>=0:gte(mana,qiLayerRequirement(layer));
    if ((!WIS.Core.Amount?.enabled()&&!isFiniteBN(mana)) || !qualifies(nextLayer))
      return { layer: currentLayer, status: "ok" };
    let lower = nextLayer;
    let upper = Math.min(Number.MAX_SAFE_INTEGER, currentLayer + 2);
    while (qualifies(upper)) {
      lower = upper;
      if (upper === Number.MAX_SAFE_INTEGER)
        return { layer: upper, status: "ok" };
      upper = Math.min(Number.MAX_SAFE_INTEGER, currentLayer + 2 * (upper - currentLayer));
    }
    while (upper - lower > 1) {
      const middle = lower + Math.floor((upper - lower) / 2);
      if (qualifies(middle)) lower = middle;
      else upper = middle;
    }
    return { layer: lower, status: "ok" };
  }

  function commitQiLayerAdvance(targetLayer, shouldRender) {
    const currentLayer = Math.max(1, Math.floor(Number(state.currentQiLayer) || 1));
    const safeTargetLayer = Math.max(currentLayer, Math.floor(Number(targetLayer) || currentLayer));
    if (!Number.isSafeInteger(currentLayer) || !Number.isSafeInteger(safeTargetLayer)) {
      throw qiLayerRepresentationError(currentLayer);
    }
    if (safeTargetLayer <= currentLayer || !canAffordMana(qiLayerRequirement(safeTargetLayer))) return 0;
    state.currentQiLayer = safeTargetLayer;
    if (safeTargetLayer >= QI_CHALLENGE_CONFIG.targetLayer) {
      const key = "qiRefiningHundredThousandYears";
      const repeat = WIS.Meta.Challenges.completionCount(state, key) >= 1;
      if (!repeat) state.challengeCompletions[key] = 1;
      if (!repeat || currentLayer < QI_CHALLENGE_CONFIG.targetLayer)
        WIS.Meta.Challenges.noteWin(state.meta.challenges, key, repeat);
    }
    if (shouldRender) {
      saveState();
      render();
    }
    return safeTargetLayer - currentLayer;
  }

  function advanceQiLayer(shouldRender = true) {
    if (!qiRefiningChallengeActive()) return false;
    return advanceQiLayersBatch(shouldRender) > 0;
  }

  function advanceQiLayersBatch(shouldRender = true) {
    if (!qiRefiningChallengeActive()) return 0;
    const currentLayer = Math.max(1, Math.floor(Number(state.currentQiLayer) || 1));
    const result = highestQualifiedQiLayer(currentLayer, stockValue("mana"));
    if (result.status === "representation-limit") return qiLayerRepresentationLimit(currentLayer, shouldRender);
    const targetLayer = result.layer;
    if (targetLayer <= currentLayer) return 0;
    return commitQiLayerAdvance(targetLayer, shouldRender);
  }

  function unlockImmortalLife() {
    if (!state.qiRefiningUnlocked || state.immortalLifeUnlocked || !canAffordMana(IMMORTAL_LIFE_COST)) return;
    if (inspectingPurchase) return true;
    if (!WIS.Core.Resources.spendSystem("immortal", "mana", IMMORTAL_LIFE_COST)) return false;
    state.immortalLifeUnlocked = true;
    saveState();
    render();
  }

  function buyQiSpell() {
    const cost = qiSpellCost();
    if (!state.qiRefiningUnlocked || state.qiSpellLevel >= 3 || !canAffordMana(cost)) return;
    if (inspectingPurchase) return true;
    if (!WIS.Core.Resources.spendSystem("immortal", "mana", cost)) return false;
    state.qiSpellLevel += 1;
    saveState();
    render();
  }

  function unlockCirculation() {
    if (!state.foundationUnlocked || state.circulationUnlocked || !canAffordMana(CIRCULATION_COST)) return;
    if (inspectingPurchase) return true;
    if (!WIS.Core.Resources.spendSystem("immortal", "mana", CIRCULATION_COST)) return false;
    state.circulationUnlocked = true;
    saveState();
    render();
  }

  function unlockManaLiquefaction() {
    if (!state.foundationUnlocked || state.manaLiquefactionUnlocked || !canAffordMana(MANA_LIQUEFACTION_COST)) return;
    if (inspectingPurchase) return true;
    if (!WIS.Core.Resources.spendSystem("immortal", "mana", MANA_LIQUEFACTION_COST)) return false;
    state.manaLiquefactionUnlocked = true;
    saveState();
    render();
  }

  function unlockTechnique() {
    if (!state.foundationUnlocked || state.techniqueUnlocked || !canAffordMana(TECHNIQUE_COST)) return;
    if (inspectingPurchase) return true;
    if (!WIS.Core.Resources.spendSystem("immortal", "mana", TECHNIQUE_COST)) return false;
    state.techniqueUnlocked = true;
    saveState();
    render();
  }

  function buyFoundationSpell() {
    const cost = foundationSpellCost();
    if (!state.foundationUnlocked || state.foundationSpellLevel >= 3 || !canAffordMana(cost)) return;
    if (inspectingPurchase) return true;
    if (!WIS.Core.Resources.spendSystem("immortal", "mana", cost)) return false;
    state.foundationSpellLevel += 1;
    saveState();
    render();
  }

  function buyLongevity() {
    const cost = longevityCost();
    if (!state.foundationUnlocked || state.longevityLevel >= 2 || !canAffordMana(cost)) return;
    if (inspectingPurchase) return true;
    if (!WIS.Core.Resources.spendSystem("immortal", "mana", cost)) return false;
    state.longevityLevel += 1;
    saveState();
    render();
  }

  function buyGoldenCoreLongevity() {
    const cost = goldenCoreLongevityCost();
    if (!state.goldenCoreUnlocked || state.goldenCoreLongevityLevel >= 2 || !canAffordMana(cost)) return;
    if (inspectingPurchase) return true;
    if (!WIS.Core.Resources.spendSystem("immortal", "mana", cost)) return false;
    state.goldenCoreLongevityLevel += 1;
    saveState();
    render();
  }

  function unlockManaSolidification() {
    if (!state.goldenCoreUnlocked || state.manaSolidificationUnlocked || !canAffordMana(MANA_SOLIDIFICATION_COST)) return;
    if (inspectingPurchase) return true;
    if (!WIS.Core.Resources.spendSystem("immortal", "mana", MANA_SOLIDIFICATION_COST)) return false;
    state.manaSolidificationUnlocked = true;
    saveState();
    render();
  }

  function unlockMagicTreasure() {
    if (!state.goldenCoreUnlocked || state.magicTreasureUnlocked || !canAffordMana(MAGIC_TREASURE_COST)) return;
    if (inspectingPurchase) return true;
    if (!WIS.Core.Resources.spendSystem("immortal", "mana", MAGIC_TREASURE_COST)) return false;
    state.magicTreasureUnlocked = true;
    saveState();
    render();
  }

  function unlockMinorTechnique() {
    if (!state.goldenCoreUnlocked || state.minorTechniqueUnlocked || !canAffordMana(MINOR_TECHNIQUE_COST)) return;
    if (inspectingPurchase) return true;
    if (!WIS.Core.Resources.spendSystem("immortal", "mana", MINOR_TECHNIQUE_COST)) return false;
    state.minorTechniqueUnlocked = true;
    saveState();
    render();
  }

  function unlockFlyingEscape() {
    if (state.advancedRealmLevel < 1 || state.flyingEscapeUnlocked || !canAffordMana(FLYING_ESCAPE_COST)) return;
    if (inspectingPurchase) return true;
    if (!WIS.Core.Resources.spendSystem("immortal", "mana", FLYING_ESCAPE_COST)) return false;
    state.flyingEscapeUnlocked = true;
    saveState();
    render();
  }

  function unlockMaterialControl() {
    if (state.advancedRealmLevel < 1 || state.materialControlUnlocked || !canAffordMana(MATERIAL_CONTROL_COST)) return;
    if (inspectingPurchase) return true;
    if (!WIS.Core.Resources.spendSystem("immortal", "mana", MATERIAL_CONTROL_COST)) return false;
    state.materialControlUnlocked = true;
    saveState();
    render();
  }

  function unlockDivineSense() {
    if (state.advancedRealmLevel < 1 || state.divineSenseUnlocked || !canAffordMana(DIVINE_SENSE_COST)) return;
    if (inspectingPurchase) return true;
    if (!WIS.Core.Resources.spendSystem("immortal", "mana", DIVINE_SENSE_COST)) return false;
    state.divineSenseUnlocked = true;
    saveState();
    render();
  }

  function unlockGreatCultivator() {
    if (state.advancedRealmLevel < 1 || state.greatCultivatorUnlocked || !canAffordMana(GREAT_CULTIVATOR_COST)) return;
    if (inspectingPurchase) return true;
    if (!WIS.Core.Resources.spendSystem("immortal", "mana", GREAT_CULTIVATOR_COST)) return false;
    state.greatCultivatorUnlocked = true;
    saveState();
    render();
  }

  function unlockSecondNascentSoul() {
    if (state.advancedRealmLevel < 1 || state.secondNascentSoulUnlocked || !canAffordMana(SECOND_NASCENT_SOUL_COST)) return;
    if (inspectingPurchase) return true;
    if (!WIS.Core.Resources.spendSystem("immortal", "mana", SECOND_NASCENT_SOUL_COST)) return false;
    state.secondNascentSoulUnlocked = true;
    saveState();
    render();
  }

  function buyLongevity800() {
    const cost = longevity800Cost();
    if (state.advancedRealmLevel < 1 || state.longevity800Level >= 4 || !canAffordMana(cost)) return;
    if (inspectingPurchase) return true;
    if (!WIS.Core.Resources.spendSystem("immortal", "mana", cost)) return false;
    state.longevity800Level += 1;
    saveState();
    render();
  }

  function unlockManaAbility(stateKey, cost) {
    if (state.advancedRealmLevel < 2 || state[stateKey] || !canAffordMana(cost)) return;
    if (inspectingPurchase) return true;
    if (!WIS.Core.Resources.spendSystem("immortal", "mana", cost)) return false;
    state[stateKey] = true;
    saveState();
    render();
  }

  function unlockVoidRefinementAbility(stateKey, cost) {
    if (state.advancedRealmLevel < 3 || state[stateKey] || !canAffordMana(cost)) return;
    if (inspectingPurchase) return true;
    if (!WIS.Core.Resources.spendSystem("immortal", "mana", cost)) return false;
    state[stateKey] = true;
    saveState();
    render();
  }

  function unlockBodyIntegrationAbility(stateKey, cost) {
    if (state.advancedRealmLevel < 4 || state[stateKey] || !canAffordMana(cost)) return;
    if (inspectingPurchase) return true;
    if (!WIS.Core.Resources.spendSystem("immortal", "mana", cost)) return false;
    state[stateKey] = true;
    saveState();
    render();
  }

  function unlockMahayanaAbility(stateKey, cost) {
    if (state.advancedRealmLevel < 5 || state[stateKey] || !canAffordMana(cost)) return;
    if (inspectingPurchase) return true;
    if (!WIS.Core.Resources.spendSystem("immortal", "mana", cost)) return false;
    state[stateKey] = true;
    saveState();
    render();
  }

  function unlockTrueImmortalAbility(stateKey, cost) {
    if (state.advancedRealmLevel < 6 || state[stateKey] || !canAffordImmortalPower(cost)) return;
    if (inspectingPurchase) return true;
    if (!WIS.Core.Resources.spendSystem("immortal", "immortalPower", cost)) return false;
    state[stateKey] = true;
    saveState();
    render();
  }

  function unlockAdvancedImmortalAbility(stateKey, cost, requiredAdvancedRealmLevel, prerequisite = () => true) {
    if (state.advancedRealmLevel < requiredAdvancedRealmLevel || state[stateKey] ||
        !prerequisite() || !canAffordImmortalPower(cost)) return;
    if (inspectingPurchase) return true;
    if (!WIS.Core.Resources.spendSystem("immortal", "immortalPower", cost)) return false;
    state[stateKey] = true;
    saveState();
    render();
  }

  function ultimateImmortalAperturePrerequisiteMet() {
    return state.immortalApertureVIIUnlocked === true;
  }

  function unlockSeverThreeCorpses() {
    const cost = IMMORTAL_POWER_ABILITY_COSTS.severThreeCorpses;
    if (state.advancedRealmLevel < 9 || state.threeCorpseChallengesUnlocked || !canAffordImmortalPower(cost)) return;
    if (inspectingPurchase) return true;
    if (!WIS.Core.Resources.spendSystem("immortal", "immortalPower", cost)) return false;
    state.severThreeCorpsesUnlocked = true;
    state.threeCorpseChallengesUnlocked = true;
    saveState();
    render();
  }

  function buyImmortalAperture() {
    const cost = immortalApertureCost();
    if (state.advancedRealmLevel < 6 || state.immortalApertureLevel >= immortalApertureCap() || !canAffordImmortalPower(cost)) return;
    if (inspectingPurchase) return true;
    if (!WIS.Core.Resources.spendSystem("immortal", "immortalPower", cost)) return false;
    state.immortalApertureLevel += 1;
    saveState();
    render();
  }

  function buyHeavenlyTreasure() {
    const cost = heavenlyTreasureCost();
    if (state.advancedRealmLevel < 2 || state.heavenlyTreasureLevel >= 3 || !canAffordMana(cost)) return;
    if (inspectingPurchase) return true;
    if (!WIS.Core.Resources.spendSystem("immortal", "mana", cost)) return false;
    state.heavenlyTreasureLevel += 1;
    saveState();
    render();
  }

  function buyTrueSpiritTransformation() {
    const cost = trueSpiritTransformationCost();
    if (state.advancedRealmLevel < 3 || state.trueSpiritTransformationLevel >= 5 || !canAffordMana(cost)) return;
    if (inspectingPurchase) return true;
    if (!WIS.Core.Resources.spendSystem("immortal", "mana", cost)) return false;
    state.trueSpiritTransformationLevel += 1;
    saveState();
    render();
  }

  function buyMysticHeavenlyTreasure() {
    const cost = mysticHeavenlyTreasureCost();
    if (state.advancedRealmLevel < 5 || state.mysticHeavenlyTreasureLevel >= 3 || !canAffordMana(cost)) return;
    if (inspectingPurchase) return true;
    if (!WIS.Core.Resources.spendSystem("immortal", "mana", cost)) return false;
    state.mysticHeavenlyTreasureLevel += 1;
    saveState();
    render();
  }

  function finishImmortalRebirth() {
    if (WIS.Core.Reset.legacyRewardReplay()) return grantThreeDeficienciesResetReward();
    const initial = WIS.Core.Reset.threeDeficienciesPower(state);
    if (initial) runtime.call("updateScaleProgress", false);
    return initial;
  }

  function grantThreeDeficienciesResetReward() {
    const gained = WIS.Core.Reset.grantThreeDeficienciesPower(state, {
      settle: base => applyResourceSoftcapProgressive(base, stockValue("power"))
    });
    if (gained === 0) return 0;
    runtime.call("updateScaleProgress", false);
    return WIS.Core.Amount?.isAmount(gained)?WIS.Core.Amount.project(gained):gained;
  }

  function explore() {
    const R=WIS.Core.Runtime, before=WIS.Core.State.cloneForSimulation(R.getState());
    const power=WIS.Power.Scale.snapshotTreasureTransient(),cultivation=WIS.Cultivation.Immortal.snapshotTreasureTransient();
    try{return R.atomic(performExploration);}
    catch(error){R.setState(before);WIS.Power.Scale.restoreTreasureTransient(power);
      WIS.Cultivation.Immortal.restoreTreasureTransient(cultivation);WIS.Core.Effects.invalidate();throw error;}
  }

  function createBreathingActionWork(original = runtime.getState()) {
    return createManualManaActionWork(original, performBreathing, "吐纳");
  }
  function createExplorationActionWork(original = runtime.getState()) {
    return createManualManaActionWork(original, performExploration, "探寻");
  }
  // A prepared candidate owns both the exact settlement and its one-shot
  // post-settlement action. Only the permitted ledger/preferences may drift.
  // Same complete stored-data comparison as online work, with only the two
  // existing manual-action exclusions. Unknown shapes retain serialization.
  function manualInputCheck(original,serialize){
    const B=WIS.Core.BigNum,rows=[],seen=new WeakSet(),active=new WeakSet(),unsupported={};
    const skipped=(path,key)=>path==='core'&&key==='preferences'||path==='core.runtime'&&key==='timeLedger';
    function capture(owner,key,path){
      const value=owner[key];if(value===null||typeof value==='string'||typeof value==='boolean'||typeof value==='number'&&Number.isFinite(value))return;
      if(!value||typeof value!=='object')throw unsupported;
      const prototype=Object.getPrototypeOf(value);
      if(B.isDecimal(value)){rows.push({owner,key,value,prototype,decimal:true,sign:value.sign,layer:value.layer,mag:value.mag});return;}
      if(WIS.Core.Amount?.isCanonicalTail?.(value)||WIS.Core.FiniteProgress?.isCanonical(value)){rows.push({owner,key,value,prototype,immutable:true});return;}
      if(active.has(value))throw unsupported;if(seen.has(value))return;seen.add(value);active.add(value);
      const array=Array.isArray(value);if(!array&&prototype!==Object.prototype&&prototype!==null||typeof value.toJSON==='function')throw unsupported;
      const keys=Object.keys(value).filter(child=>!skipped(path,child)),values=[];
      for(const child of keys){const descriptor=Object.getOwnPropertyDescriptor(value,child);if(!descriptor||!('value' in descriptor))throw unsupported;values.push(descriptor.value);}
      rows.push({owner,key,value,prototype,array,length:array?value.length:null,keys,values,path});
      for(const child of keys)capture(value,child,path+'.'+child);active.delete(value);
    }
    try{for(const key of ['core','powerSystem','cultivation','meta'])capture(original,key,key);}catch(error){if(error!==unsupported)throw error;const key=serialize(original);return ()=>serialize(original)===key;}
    return ()=>{for(const row of rows){const value=row.owner[row.key];if(value!==row.value||Object.getPrototypeOf(value)!==row.prototype)return false;
      if(row.immutable)continue;if(row.decimal){if(!Object.is(value.sign,row.sign)||!Object.is(value.layer,row.layer)||!Object.is(value.mag,row.mag))return false;continue;}
      if(row.array&&value.length!==row.length||typeof value.toJSON==='function')return false;
      const keys=Object.keys(value),ignored=row.path==='core'?'preferences':row.path==='core.runtime'?'timeLedger':null;let index=0;for(let i=0;i<keys.length;i++){const key=keys[i];if(key===ignored)continue;if(key!==row.keys[index]||!Object.is(value[key],row.values[index]))return false;index++;}if(index!==row.keys.length)return false;
    }return true;};
  }

  // Each completion stage owns a fresh draft of the last accepted private
  // checkpoint. A suspended mutation is discarded, while its pure math work
  // resumes. No presentation hooks run until the final installation.
  // A small minimum keeps validation/draft setup from consuming every soft
  // slice. Explicit smaller operation budgets still win (including one-op tests).
  let manualRewardGainPreparation=null;
  function createManualCompletionWork(prepared,isCurrent) {
    const R=runtime,S=WIS.Core.State,C=WIS.Core.CertifiedRankMath;
    const iterator=prepared.complete.prepareSteps();let next=iterator.next(),candidate=prepared.candidate,work=null,finished=null,cancelled=false;
    const gainScopes=new Map();
    const releaseGains=()=>{for(const entry of gainScopes.values())entry.scope.cancel();gainScopes.clear();};
    const prepareGain=(calculate,start,key)=>{
      let entry=gainScopes.get(key);
      if(!entry){const snapshot=S.cloneForSimulation(start);entry={snapshot,scope:WIS.Core.Effects.createFrozenScope(snapshot)};gainScopes.set(key,entry);}
      return C.task("manual-reward-gain|"+key,function*(){
        return yield ()=>R.withEvaluationState(entry.snapshot,()=>entry.scope.run(()=>calculate(entry.snapshot)));
      });
    };
    return {advance(deadline,options={}) {
      if(cancelled||!isCurrent())throw Error('动作完成候选失效');
      if(finished)return {done:true};
      if(!work)work=C.createWork(()=>{
        const draft=S.createDraft(candidate),restore=R.captureManualTreasures();
        try{return R.withState(draft.state,()=>{
          // Only the pre-award read uses an immutable scope. Reward writes and
          // later rewards retain their original order and fresh stage inputs.
          const previous=manualRewardGainPreparation;manualRewardGainPreparation=prepareGain;
          try{const value=next.value();return {candidate:draft.finish(),value};}
          finally{manualRewardGainPreparation=previous;}
        });}
        finally{restore();}
      },{isCurrent});
      const result=work.advance({deadline,maximumOperations:256,minimumOperations:Math.min(16,options.maximumOperations??256),...options});if(!result.done)return result;
      const accepted=work.result();candidate=accepted.candidate;work.cancel();work=null;releaseGains();next=iterator.next(accepted.value);
      if(next.done)finished={candidate,complete:next.value};return {done:!!finished};
    },result(){return finished;},cancel(){cancelled=true;work?.cancel();work=null;releaseGains();candidate=null;finished=null;iterator.return();}};
  }

  function createManualManaActionWork(original,perform,label) {
    const exact=WIS.Core.Amount?.enabled();
    const R=exact?runtime:WIS.Core.Runtime,S=WIS.Core.State;
    const scope=WIS.Power.ScaleLogic.createDeferredDynamicRateScope();
    let prepared=null,completion=null;
    const action=R.createManualAction(original,label,{inputCheck:manualInputCheck,prepare,install,release});
    const valid=action.valid;

    // Old Decimal actions prepare one clone. Exact amounts can resume at
    // a private paid prefix, then finish reward stages in separate slices.
    const preparation=exact?{id:String(++manualQuantitySequence),checkpoint:null,dirty:false,prefixPaid:false,effects:null}:null;
    let draft=exact?S.createDraft(original):null;
    function prepareExact(){
      if(preparation.dirty){
        preparation.effects?.cancel();
        preparation.effects=null;
        draft=S.createDraft(preparation.checkpoint?.state||original);
        preparation.dirty=false;
        preparation.prefixPaid=!!preparation.checkpoint;
      }
      const restore=R.captureManualTreasures();
      try{
        const attempt=withManualQuantityPreparation(preparation,()=>
          scope.attempt(()=>R.withState(draft.state,()=>perform(true))));
        if(!attempt.done)throw Error(label+'数学候选未完成');
        return {candidate:draft.finish(),complete:attempt.value};
      }finally{restore();}
    }
    const math=exact?WIS.Core.CertifiedRankMath.createWork(prepareExact,{isCurrent:valid}):null;
    function advanceExact(deadline,options,check){
      if(!prepared){
        const next=math.advance({deadline,maximumOperations:256,
          minimumOperations:Math.min(16,options.maximumOperations??256),...options});
        if(!next.done)return next;
        check();
        prepared=math.result();
        if(typeof prepared.complete?.prepareSteps==='function'){
          completion=createManualCompletionWork(prepared,valid);
          return {done:false};
        }
      }
      if(completion){
        const next=completion.advance(deadline,options);
        if(!next.done)return next;
        prepared=completion.result();
      }
      return {done:true};
    }
    function advanceLegacy(deadline,options,check){
      if(!scope.advance(deadline,options).done)return {done:false};
      check();
      const candidate=S.cloneForSimulation(original),restore=R.captureManualTreasures();
      try{
        const attempt=scope.attempt(()=>R.withState(candidate,()=>perform(true)));
        if(attempt.done)prepared={candidate,complete:attempt.value};
        return {done:attempt.done};
      }finally{restore();}
    }
    function release(){
      completion?.cancel();
      completion=prepared=draft=null;
      if(preparation){
        preparation.checkpoint=null;
        preparation.effects?.cancel();
        preparation.effects=null;
      }
      math?.cancel();
      scope.cancel();
    }
    function prepare(deadline,options,check){
      check();
      return exact?advanceExact(deadline,options,check):advanceLegacy(deadline,options,check);
    }
    function install(){
      const commitDraft=S.createDraft(prepared.candidate),candidate=commitDraft.state;
      const latest=S.cloneForSimulation(original);
      candidate.core.runtime.timeLedger=latest.core.runtime.timeLedger;
      candidate.core.preferences=latest.core.preferences;
      const result=R.withState(candidate,()=>typeof prepared.complete==='function'?prepared.complete():prepared.complete);
      R.setState(commitDraft.finish());
      return result;
    }
    return action;
  }

  function performExploration(prepareOnly = false) {
    if(WIS.Cultivation.ScienceReplay?.isolated(state))return false;
    const prefix=manualPreparationTask('exploration-prefix',function*(){
      if (!(yield ()=>explorationEnabled())) return;
      const powerCost = yield ()=>explorationPowerCostValue();
      if (!state.goldenCoreUnlocked || (yield ()=>quantityValue(powerCost)?WIS.Core.Amount.compare(powerCost,EXPLORATION_MINIMUM_POWER_COST)<0:lt(powerCost,EXPLORATION_MINIMUM_POWER_COST))) return;
      const explorationAmount = yield ()=>explorationAmountForCost(powerCost);
      const tribulationPreview = yield ()=>minorTribulationPreviewForExploration(explorationAmount);
      const previewGain = yield ()=>explorationPotentialManaGain(powerCost, state.mana, tribulationPreview.manaExponent, explorationAmount, true);
      if (lt(previewGain, ONE)) return;
      const explorationAccounting = yield ()=>prepareExplorationProgress(explorationAmount);
      const previousAchievements = yield ()=>achievementStates();
      // Keep the opening wallet across suspended, already credited segments.
      const beforeMana=WIS.Core.ResourcePrecision?.active()?yield ()=>stockValue('mana'):null;
      return {powerCost,explorationAmount,tribulationPreview,explorationAccounting,previousAchievements,beforeMana};
    });
    if(!prefix)return;
    const {powerCost,explorationAmount,tribulationPreview,explorationAccounting,previousAchievements}=prefix;
    if(!manualQuantityPreparation?.prefixPaid){
    if(manualQuantityPreparation)manualQuantityPreparation.dirty=true;
    if(quantityValue(powerCost)?!WIS.Core.Resources.debitExact('core.power',powerCost,state):!WIS.Core.Resources.spend('power',powerCost))return false;
    if(manualQuantityPreparation){manualQuantityPreparation.prefixPaid=true;manualQuantityPreparation.dirty=false;manualQuantityPreparation.effects?.cancel();manualQuantityPreparation.effects=null;}
    }
    const gained = explorationManaAction(powerCost, explorationAmount, tribulationPreview.manaExponent, true);
    const posted=prefix.beforeMana?WIS.Core.Amount.postedDelta(stockValue('mana'),prefix.beforeMana):gained;
    const prepareSteps=function*(){
      yield ()=>WIS.Core.State.addStatistic(state,'lifetimeTotalMana',posted);
      yield ()=>WIS.Core.State.addStatistic(state,'currentRebirthTotalMana',posted);
      const attempts=yield ()=>commitExplorationProgress(explorationAccounting);
      const rewards=yield* explorationJudgementSteps(attempts,explorationAmount);
      const tribulationTriggered=yield ()=>registerSuccessfulExploration(explorationAmount,tribulationPreview);
      yield ()=>WIS.Meta.Achievements.recordCurrent();
      yield ()=>updateLifetimeStatistics();
      return ()=>{
    saveState();
    render();
    notifyNewAchievements(previousAchievements);
    const rewardParts = [];
    if (gt(rewards.tianNiPearl, ZERO)) rewardParts.push(`仙道·天逆珠 +${rewards.tianNiPearl}`);
    if (gt(rewards.greenBottle, ZERO)) rewardParts.push(`仙道·神秘绿瓶 +${rewards.greenBottle}`);
    if (gt(rewards.fuBao, ZERO)) rewardParts.push(`仙道·符宝 +${rewards.fuBao}`);
    if (gt(rewards.naturalTreasure, ZERO)) rewardParts.push(`天材地宝 +${rewards.naturalTreasure}级`);
    if (gt(rewards.xuTianDing, ZERO)) rewardParts.push(`仙道·虚天鼎 +${rewards.xuTianDing}`);
    if (gt(rewards.wanYaoFan, ZERO)) rewardParts.push(`仙道·万妖幡 +${rewards.wanYaoFan}`);
    if (gt(rewards.phantomHeavenMirror, ZERO)) rewardParts.push(`仙道·幻天镜 +${rewards.phantomHeavenMirror}`);
    if (gt(rewards.mysticHeavenSacredTree, ZERO)) rewardParts.push(`仙道·玄天圣树 +${rewards.mysticHeavenSacredTree}`);
    if (gt(rewards.mysticHeavenSpiritSlayingSword, ZERO)) rewardParts.push(`仙道·玄天斩灵剑 +${rewards.mysticHeavenSpiritSlayingSword}`);
    if (tribulationTriggered) rewardParts.push("触发小天劫");
    if (rewardParts.length > 0) showNotice(`探寻判定：${rewardParts.join("、")}`, 2800);

      };
    };
    const complete=()=>{const iterator=prepareSteps();let next=iterator.next();while(!next.done)next=iterator.next(next.value());return next.value();};
    complete.prepareSteps=prepareSteps;
    return prepareOnly ? complete : complete();
  }

  function rollDynamicAttempts(attempts, available, probability, award, options = {}) {
    return rollRewardAttempts(state, attempts, available, probability, award, options, () => manualRewardGainPreparation);
  }

  function purchaseCheapestAvailable(candidates, resourceKey) {
    const owner = resourceKey === "mana" || resourceKey === "immortalPower" ? "immortal" : null;
    return WIS.Core.Resources.purchaseCheapestAvailable(candidates, resourceKey, owner);
  }


  function scatterAndRebuild() {
    if (!canScatterAndRebuild()) return false;
    const currentEffectLevel = effectiveScatterRebuildLevel();
    const nextScatterLevel = currentEffectLevel + 1;
    const retainedTier = SCATTER_RETAINED_UPGRADE_TIERS[nextScatterLevel];
    if (!window.confirm(WIS.Core.Reset.preservesContent("scatter",state) ? `一证永证已生效：第${nextScatterLevel}次散功重修保留全部内容，并获得本次重修效果。确定继续吗？` : `第${nextScatterLevel}次散功重修将保留${retainedTier}强化；更高量级强化、J、战力、法力、仙灵力、量级和境界会重置，仙道能力、成就与宝物烙印继续保留。确定继续吗？`)) return false;
    updateLifetimeStatistics();
    runtime.setState(WIS.Core.Reset.apply("scatter", state, freshDefaultState, {
      context: { nextScatterLevel },
      overrides: {
        scatterRebuildLevel: nextScatterLevel,
        scatterRetentionLevel: nextScatterLevel
      }
    }));
    runtime.call("resetTransientAccumulators");
    runtime.call("resetCultivationPage");
    const resetReward = finishImmortalRebirth();
    saveState();
    render();
    showNotice(`散功重修完成：${state.scatterRebuildLevel} / 3${gt(resetReward, ZERO) ? `；三缺奖励 +${format(resetReward, 0)} 战力` : ""}`);
    return true;
  }

  function reincarnate() {
    if (!canReincarnate()) return false;
    const nextLevel = state.reincarnationLevel + 1;
    const nextPermanentRootLevel = Math.max(state.permanentRootLevel, nextLevel);
    const nextRoot = REINCARNATION_ROOTS[nextPermanentRootLevel];
    const rootChangeText = nextPermanentRootLevel > state.permanentRootLevel
      ? `获得${nextRoot.name}`
      : `灵根保持${nextRoot.name}`;
    if (!window.confirm(WIS.Core.Reset.preservesContent("reincarnation",state) ? `一证永证已生效：本轮第${nextLevel}次转世重修将${rootChangeText}，保留全部内容。确定继续吗？` : `本轮第${nextLevel}次转世重修将${rootChangeText}，并重置强化、资源、量级、境界与仙道能力。挑战完成次数、永久成就、宝物烙印、灵根和统计记录保留。确定继续吗？`)) return false;

    updateLifetimeStatistics();
    runtime.setState(WIS.Core.Reset.apply("reincarnation", state, freshDefaultState, { overrides: {
      "cultivation.active": state.cultivation.active,
      ...(state.cultivation.additional?.length ? { "cultivation.additional":state.cultivation.additional } : {}),
      ...(state.cultivation.paused?.length ? { "cultivation.paused":state.cultivation.paused } : {}),
      reincarnationLevel: nextLevel,
      permanentRootLevel: nextPermanentRootLevel,
      reincarnationEffectLevel: nextLevel,
      ...(WIS.Core.Reset.preservesContent("reincarnation",state) ? {} : { scatterRebuildLevel:0,scatterRetentionLevel:0 }),
      lastUpdateAt: Date.now()
    } }));
    runtime.call("resetTransientAccumulators");
    runtime.call("resetCultivationPage");
    const resetReward = finishImmortalRebirth();
    saveState();
    render();
    showNotice(`转世重修完成：${rootChangeText}，自带${nextLevel}级散功重修效果${resetReward > 0 ? `；三缺奖励 +${format(resetReward, 0)} 战力` : ""}`, 3200);
    return true;
  }
  const actions = Object.freeze({"choose":"chooseCultivation","breathe":"breathe","explore":"explore","scatter":"scatterAndRebuild","reincarnate":"reincarnate"});
  const abilities = Object.freeze({
    immortalLife: unlockImmortalLife,
    qiSpell: buyQiSpell,
    circulation: unlockCirculation,
    manaLiquefaction: unlockManaLiquefaction,
    technique: unlockTechnique,
    foundationSpell: buyFoundationSpell,
    longevity: buyLongevity,
    goldenCoreLongevity: buyGoldenCoreLongevity,
    manaSolidification: unlockManaSolidification,
    magicTreasure: unlockMagicTreasure,
    minorTechnique: unlockMinorTechnique,
    flyingEscape: unlockFlyingEscape,
    materialControl: unlockMaterialControl,
    divineSense: unlockDivineSense,
    greatCultivator: unlockGreatCultivator,
    secondNascentSoul: unlockSecondNascentSoul,
    longevity800: buyLongevity800,
    spiritWorldAscension: () => unlockManaAbility("spiritWorldAscensionUnlocked", SPIRIT_WORLD_ASCENSION_COST),
    auraControl: () => unlockManaAbility("auraControlUnlocked", AURA_CONTROL_COST),
    equalHeavenLongevity: () => unlockManaAbility("equalHeavenLongevityUnlocked", EQUAL_HEAVEN_LONGEVITY_COST),
    fiveElements: () => unlockManaAbility("fiveElementsUnlocked", FIVE_ELEMENTS_COST),
    heavenlyTreasure: buyHeavenlyTreasure,
    abundantAura: () => unlockManaAbility("abundantAuraUnlocked", ABUNDANT_AURA_COST),
    brahmaDemonArt: () => unlockVoidRefinementAbility("brahmaDemonArtUnlocked", BRAHMA_DEMON_ART_COST),
    trueSpiritTransformation: buyTrueSpiritTransformation,
    silverTadpoleScript: () => unlockVoidRefinementAbility("silverTadpoleScriptUnlocked", SILVER_TADPOLE_SCRIPT_COST),
    voidRefiningToQi: () => unlockVoidRefinementAbility("voidRefiningToQiUnlocked", VOID_REFINING_TO_QI_COST),
    immortalRealmDivineAbility: () => unlockVoidRefinementAbility("immortalRealmDivineAbilityUnlocked", IMMORTAL_REALM_DIVINE_ABILITY_COST),
    spiritRefiningArt: () => unlockVoidRefinementAbility("spiritRefiningArtUnlocked", SPIRIT_REFINING_ART_COST),
    perfectedTechnique: () => unlockBodyIntegrationAbility("perfectedTechniqueUnlocked", PERFECTED_TECHNIQUE_COST),
    heavenEarthAura: () => unlockBodyIntegrationAbility("heavenEarthAuraUnlocked", HEAVEN_EARTH_AURA_COST),
    divineAbilityMastery: () => unlockBodyIntegrationAbility("divineAbilityMasteryUnlocked", DIVINE_ABILITY_MASTERY_COST),
    dualInfantUnity: () => unlockBodyIntegrationAbility("dualInfantUnityUnlocked", DUAL_INFANT_UNITY_COST),
    auraIntoBody: () => unlockBodyIntegrationAbility("auraIntoBodyUnlocked", AURA_INTO_BODY_COST),
    externalIncarnation: () => unlockBodyIntegrationAbility("externalIncarnationUnlocked", EXTERNAL_INCARNATION_COST),
    demonRealmJourney: () => unlockBodyIntegrationAbility("demonRealmJourneyUnlocked", DEMON_REALM_JOURNEY_COST),
    returnToOrigin: () => unlockBodyIntegrationAbility("returnToOriginUnlocked", RETURN_TO_ORIGIN_COST),
    natalMagicTreasure: () => unlockMahayanaAbility("natalMagicTreasureUnlocked", NATAL_MAGIC_TREASURE_COST),
    perfectedTechniqueCompletion: () => unlockMahayanaAbility("perfectedTechniqueCompletionUnlocked", PERFECTED_TECHNIQUE_COMPLETION_COST),
    roamSpiritWorld: () => unlockMahayanaAbility("roamSpiritWorldUnlocked", ROAM_SPIRIT_WORLD_COST),
    descendRealm: () => unlockMahayanaAbility("descendRealmUnlocked", DESCEND_REALM_COST),
    mysticHeavenlyTreasure: buyMysticHeavenlyTreasure,
    nascentSoulCompletion: () => unlockMahayanaAbility("nascentSoulCompletionUnlocked", NASCENT_SOUL_COMPLETION_COST),
    spiritTravelVoid: () => unlockMahayanaAbility("spiritTravelVoidUnlocked", SPIRIT_TRAVEL_VOID_COST),
    goldenSealScript: () => unlockMahayanaAbility("goldenSealScriptUnlocked", GOLDEN_SEAL_SCRIPT_COST),
    undyingPrimordialSpirit: () => unlockTrueImmortalAbility("undyingPrimordialSpiritUnlocked", UNDYING_PRIMORDIAL_SPIRIT_COST),
    immortalAperture: buyImmortalAperture,
    xuanImmortalBody: () => unlockTrueImmortalAbility("xuanImmortalBodyUnlocked", XUAN_IMMORTAL_BODY_COST),
    law: () => unlockTrueImmortalAbility("lawUnlocked", LAW_COST),
    immortalApertureII: () => unlockAdvancedImmortalAbility("immortalApertureIIUnlocked", IMMORTAL_POWER_ABILITY_COSTS.immortalApertureII, 7),
    spiritDomain: () => unlockAdvancedImmortalAbility("spiritDomainUnlocked", IMMORTAL_POWER_ABILITY_COSTS.spiritDomain, 7),
    threadsOfLaw: () => unlockAdvancedImmortalAbility("threadsOfLawUnlocked", IMMORTAL_POWER_ABILITY_COSTS.threadsOfLaw, 7),
    immortalApertureIII: () => unlockAdvancedImmortalAbility("immortalApertureIIIUnlocked", IMMORTAL_POWER_ABILITY_COSTS.immortalApertureIII, 7, () => state.immortalApertureIIUnlocked),
    spiritCaptureReturn: () => unlockAdvancedImmortalAbility("spiritCaptureReturnUnlocked", IMMORTAL_POWER_ABILITY_COSTS.spiritCaptureReturn, 7),
    indestructibleDharmaBody: () => unlockAdvancedImmortalAbility("indestructibleDharmaBodyUnlocked", IMMORTAL_POWER_ABILITY_COSTS.indestructibleDharmaBody, 7),
    immortalApertureIV: () => unlockAdvancedImmortalAbility("immortalApertureIVUnlocked", IMMORTAL_POWER_ABILITY_COSTS.immortalApertureIV, 7, () => state.immortalApertureIIIUnlocked),
    fiveElementsTreasure: () => unlockAdvancedImmortalAbility("fiveElementsTreasureUnlocked", IMMORTAL_POWER_ABILITY_COSTS.fiveElementsTreasure, 7),
    lawAffinity: () => unlockAdvancedImmortalAbility("lawAffinityUnlocked", IMMORTAL_POWER_ABILITY_COSTS.lawAffinity, 8, () => state.threadsOfLawUnlocked),
    flawlessJadeBody: () => unlockAdvancedImmortalAbility("flawlessJadeBodyUnlocked", IMMORTAL_POWER_ABILITY_COSTS.flawlessJadeBody, 8),
    spiritDomainWorldTransformation: () => unlockAdvancedImmortalAbility("spiritDomainWorldTransformationUnlocked", IMMORTAL_POWER_ABILITY_COSTS.spiritDomainWorldTransformation, 8, () => state.spiritDomainUnlocked),
    immortalApertureV: () => unlockAdvancedImmortalAbility("immortalApertureVUnlocked", IMMORTAL_POWER_ABILITY_COSTS.immortalApertureV, 8, () => state.immortalApertureIVUnlocked),
    immortalApertureVI: () => unlockAdvancedImmortalAbility("immortalApertureVIUnlocked", IMMORTAL_POWER_ABILITY_COSTS.immortalApertureVI, 8, () => state.immortalApertureVUnlocked),
    immortalApertureVII: () => unlockAdvancedImmortalAbility("immortalApertureVIIUnlocked", IMMORTAL_POWER_ABILITY_COSTS.immortalApertureVII, 8, () => state.immortalApertureVIUnlocked),
    soulQualitativeChange: () => unlockAdvancedImmortalAbility("soulQualitativeChangeUnlocked", IMMORTAL_POWER_ABILITY_COSTS.soulQualitativeChange, 8),
    trinity: () => unlockAdvancedImmortalAbility("trinityUnlocked", IMMORTAL_POWER_ABILITY_COSTS.trinity, 9),
    unityWithDao: () => unlockAdvancedImmortalAbility("unityWithDaoUnlocked", IMMORTAL_POWER_ABILITY_COSTS.unityWithDao, 9),
    lawOrigin: () => unlockAdvancedImmortalAbility("lawOriginUnlocked", IMMORTAL_POWER_ABILITY_COSTS.lawOrigin, 9),
    lawCrystalFilament: () => unlockAdvancedImmortalAbility("lawCrystalFilamentUnlocked", IMMORTAL_POWER_ABILITY_COSTS.lawCrystalFilament, 9),
    severThreeCorpses: unlockSeverThreeCorpses,
    ultimateImmortalAperture: () => unlockAdvancedImmortalAbility("ultimateImmortalApertureUnlocked", IMMORTAL_POWER_ABILITY_COSTS.ultimateImmortalAperture, 9, ultimateImmortalAperturePrerequisiteMet),
    daoLawUnity: () => unlockAdvancedImmortalAbility("daoLawUnityUnlocked", IMMORTAL_POWER_ABILITY_COSTS.daoLawUnity, 10),
    daoDomain: () => unlockAdvancedImmortalAbility("daoDomainUnlocked", IMMORTAL_POWER_ABILITY_COSTS.daoDomain, 10),
    daoPower: () => unlockAdvancedImmortalAbility("daoPowerUnlocked", IMMORTAL_POWER_ABILITY_COSTS.daoPower, 10),
    daoTimeLaw: () => unlockAdvancedImmortalAbility("daoTimeLawUnlocked", IMMORTAL_POWER_ABILITY_COSTS.daoTimeLaw, 10),
    daoAssimilation: () => unlockAdvancedImmortalAbility("daoAssimilationUnlocked", IMMORTAL_POWER_ABILITY_COSTS.daoAssimilation, 10)
  });
  function performAction(id, ...args) { runtime.assertMutable(); const name = actions[id]; return name ? api[name](...args) : false; }
  function buyAbility(id, ...args) { runtime.assertMutable(); const ability = abilities[id]; return ability ? ability(...args) : false; }
  function getActionIds() { return Object.keys(actions).filter((id) => id !== "choose"); }
  function getAbilityIds() { return Object.keys(abilities); }
  const api = Object.freeze({
    hasReachedMahayanaThisRun, canScatterAndRebuild, canReincarnate,
    reconcileMahayanaReincarnationEffects,
    explorationManaSources, explorationManaGainFromSources, prepareExplorationManaRate,
    nextManaProgressBoundary, applyManaGainProgressive, previewManaGainProgressive,
    breathingManaGainProgressive, explorationManaGainProgressive, createManaPreviewScope,
    automaticManaComponents, planAutomaticManaGain, commitAutomaticManaGain, commitAutomaticManaGainParts, automaticManaGainProgressive,
    automaticBaseManaBeforeSuppressionPerSecond, automaticExplorationManaBeforeSuppressionPerSecond,
    automaticManaBeforeSuppressionPerSecond, automaticManaBeforeGoogolPenaltyPerSecond,
    celestialDeclineActive, celestialDeclineExponent, applyCelestialDecline,
    immortalPowerUnlocked, immortalPowerRealmCost, nextImmortalPowerRealmCost,
    daoAncestorActive, daoAncestorRequirement, daoTimeLawExponent, applyDaoTimeLaw,
    daoImmortalPowerRatio, daoPowerSource, daoAssimilationQ, daoAdjustedSoftcapExponent,
    daoDomainExponent,
    qiRefiningChallengeActive, qiLayerRequirement, qiLayerCumulativeCost, maxAffordableQiLayer,
    createQiBatchWork, qiBatchStateKey,
    qiLayerProgress,
    qiLayerManaMultiplier, qiLayerManaSourceMultiplier, qiGlobalSoftcapQ,
    qiManaSoftcapQ, qiAdjustedSoftcapExponent, qiChallengeReward, advanceQiLayer, advanceQiLayersBatch,
    immortalPowerProgressRatio, immortalPowerManaSuppressionExponent, applyImmortalPowerManaSuppression,
    immortalPowerBasePerSecond, immortalPowerMultiplierGroups, immortalPowerMultiplier,
    immortalPowerBeforeGoogolPenaltyPerSecond, immortalPowerPerSecond,
    immortalApertureCap, immortalApertureLevelMultiplier, immortalApertureMilestoneMultiplier,
    immortalApertureMultiplier, lawImmortalPowerExponent, lawImmortalPowerActualExponent,
    lawImmortalPowerPotentialMultiplier, lawImmortalPowerMultiplier,
    spiritCaptureReturnMultiplier, spiritDomainJSource, soulQualitativeChangeMultiplier,
    immortalPowerRegionExponent, goldenNatureImmortalPowerExponentBonus, greatLuoManaExponentBonus,
    selfCorpseImmortalPowerLimitExponent,
    trinityImmortalPowerMultiplier, unityWithDaoExponent,
    lawCrystalFilamentExponentFromMultiplier, lawCrystalFilamentDetails, lawCrystalFilamentPowerExponent,
    fiveElementsTreasureCount, fiveElementsTreasureRawMultiplier,
    fiveElementsTreasureInternalExponent, fiveElementsTreasureMultiplierBeforeDecline,
    fiveElementsTreasureChance, rollFiveElementsTreasureAttempts,
    immortalCrystalCount, immortalCrystalChance, immortalCrystalIncrement,
    immortalCrystalMultiplier, rollImmortalCrystalAttempts,
    celestialFiveDeclineBaseExponent, celestialFiveDeclineExponent,
    applyCelestialFiveDeclineToMultiplier, nextImmortalPowerProgressBoundary,
    advancedRealmResource, advancedRealmManaCost, nextRealmResource,
    immortalApertureCost, unlockTrueImmortalAbility, unlockAdvancedImmortalAbility,
    ultimateImmortalAperturePrerequisiteMet,
    unlockSeverThreeCorpses, buyImmortalAperture,
    cultivationSelectionStatus, canStopCultivation, stopAdditionalCultivation, applyCultivationSelection, withImmortalState, isImmortalState: current => state === current, immortalCultivationActive, cultivationRealmLevel, cultivationRealmName, qiSpellPowerMultiplier, foundationSpellPowerMultiplier, greatCultivatorJMultiplier, qiRefiningFitnessMultiplier, immortalFitnessBaseMultiplier, equalHeavenLongevityFitnessMultiplier, baLingChiCount, baLingChiFitnessMultiplier, immortalFitnessLevelCapBonus, manaLiquefactionManaJMultiplier, spiritRefiningArtExponent, reincarnationManaJExponent, manaJRawBonus, manaJBonus, magicTreasurePotentialPowerBonus, magicTreasureManaExponent, magicTreasureManaCurve, materialControlMultiplier, magicTreasurePowerBonus, magicTreasurePowerSource, brahmaDemonArtPowerSource, trueSpiritTransformationPotentialMultiplier, trueSpiritTransformationMultiplier, externalSources, rollTianNiPearlAttempts, minorTribulationPowerExponent, minorTribulationExplorationBaseExponent, minorTribulationExplorationMinimumExponent, minorTribulationExplorationDecayCoefficient, minorTribulationExplorationManaExponent, baLingChiChance, immortalTreasureChanceMultiplier, activeRootRequirementMultiplier, realmRequirementMultiplier, activeRootName, permanentRootDefinition, effectiveScatterRebuildLevel, nextRealmRequirementStackCount, foundationCost, goldenCoreCost, goldenCoreBaseCost, advancedRealmCost, advancedRealmBaseCost, nextRealmCost, breathingRealmConfig, breathingManaDecayMultiplier, rawBaseBreathingManaGain, baseBreathingManaGain, effectiveBaseBreathingManaGain, breathingJCurveExponent, breathingManaGain, breathingManaSource, voidRefiningToQiExponent, auraControlPotentialMultiplier, auraControlMultiplier, immortalRealmDivineAbilityPotentialMultiplier, immortalRealmDivineAbilityMultiplier, descendRealmPotentialTreasureMultiplier, manaMultiplierGroups, manaGainMultiplier, bottleneckManaMultiplier, cultivationBottleneckManaMultiplier, scatterRebuildManaMultiplier, naturalTreasureRawManaMultiplier, naturalTreasureManaDiminishingExponent, naturalTreasureManaMultiplier, naturalTreasureUpgradeChance, naturalTreasureLevelCap, xuTianDingCount, xuTianDingMultiplier, xuTianDingChance, wanYaoFanCount, wanYaoFanMultiplier, wanYaoFanChance, phantomHeavenMirrorCount, phantomHeavenMirrorChance, phantomHeavenMirrorLoadMultiplier, mysticHeavenSacredTreeCount, mysticHeavenSacredTreeChance, mysticHeavenSpiritSlayingSwordCount, mysticHeavenSpiritSlayingSwordChance, mysticHeavenSpiritSlayingSwordExponent, tianNiPearlCount, tianNiPearlRawManaMultiplier, tianNiPearlManaDiminishingExponent, tianNiPearlManaMultiplier, tianNiPearlChance, mysteriousGreenBottleCount, mysteriousGreenBottleMultiplier, mysteriousGreenBottleChance, fuBaoCount, fuBaoChance, fuBaoManaRatio, fuBaoExplorationManaBonus, formatProbability, nextBaseManaBoundary, offlineManaRounding, joulesForNextBaseMana, getAutomaticManaRates, getAutomaticExplorationManaRate, continuousSourceDescriptors:()=>[
      ['passiveMana','mana',['joules','power','mana','immortalPower','multiverseCoefficient']],
      ['explorationMana','mana',['joules','power','mana','immortalPower','multiverseCoefficient']],
      ['immortalPower','immortalPower',['joules','mana','immortalPower','yuanForce','multiverseCoefficient']]
    ].map(([id,target,dynamicResources])=>({id,target,dynamicResources,operationType:'additive',valueAt:(_s,c={})=>fixedAutomaticSources(c.factor??1)[id]})),
    finalManaQuantityFromSources,immortalPowerQuantityPerSecond, fixedAutomaticSources, foregroundAutomaticGains, automaticBaseManaPerSecond, automaticExplorationAmountPerSecond, automaticExplorationManaGain, automaticExplorationManaPerSecond, automaticManaPerSecond, circulationEffective, circulationManaSource, circulationManaPerSecond, circulationPercent, circulationSourceExponent, explorationManaGain, explorationPotentialManaGain, silverTadpoleScriptExplorationExponent, minorTribulationTriggerLoad, spiritWorldAscensionExplorationMultiplier, finalManaGainFromSources, flyingEscapeMultiplier, explorationPowerCost, rawExplorationAmountForCost, explorationAmountForCost, explorationManaAmount, divineSenseMultiplier, explorationBaseMana, rollMysteriousGreenBottleAttempts, rollFuBaoAttempts, rollNaturalTreasureAttempts, rollXuTianDingAttempts, rollWanYaoFanAttempts, rollPhantomHeavenMirrorAttempts, rollMysticHeavenSacredTreeAttempts, rollMysticHeavenSpiritSlayingSwordAttempts, rollBaLingChiAttempts, rollSeizeFoundationAttempts, processExplorationJudgements, addExplorationProgress, tryTianNiPearl, longevityCost, qiSpellCost, foundationSpellCost, goldenCoreLongevityCost, longevity800Cost, heavenlyTreasureCost, trueSpiritTransformationCost, mysticHeavenlyTreasureCost, manualImmortalAbilityHistory, hasManuallyUpgradedImmortalAbility, recordManualProgress, recordManualRealmBreakthrough, autoUpgradeImmortalAbilities, autoBreakthroughImmortalRealms, chooseCultivation, grantMahayanaReincarnationEffects, unlockQiRefining, breathe, minorTribulationPreviewForExploration, registerSuccessfulExploration, unlockFoundation, unlockGoldenCore, unlockAdvancedRealm, unlockImmortalLife, buyQiSpell, unlockCirculation, unlockManaLiquefaction, unlockTechnique, buyFoundationSpell, buyLongevity, buyGoldenCoreLongevity, unlockManaSolidification, unlockMagicTreasure, unlockMinorTechnique, unlockFlyingEscape, unlockMaterialControl, unlockDivineSense, unlockGreatCultivator, unlockSecondNascentSoul, buyLongevity800, unlockManaAbility, unlockVoidRefinementAbility, buyHeavenlyTreasure, buyTrueSpiritTransformation, buyMysticHeavenlyTreasure, grantThreeDeficienciesResetReward, explore,
    unlockBodyIntegrationAbility, unlockMahayanaAbility, scatterAndRebuild, reincarnate,
    explorationEnabled, createExplorationActionWork, createBreathingActionWork,
    getManaPerSecond: automaticManaPerSecond,
    autoUpgrade: autoUpgradeImmortalAbilities,
    autoBreakthrough: autoBreakthroughImmortalRealms,
    performAction, buyAbility, canPurchaseAt, getActionIds, getAbilityIds
  });
  WIS.Cultivation.ImmortalLogic = api;
  // The provider constructs descriptors without reading collection context;
  // every descriptor's valueAt still receives its original dynamic context.
  WIS.Core.Sources.register("immortal", externalSources, { highestPowerIndependent: true, descriptorContextIndependent: true, stableTargets: true });
}(window.WIS));
