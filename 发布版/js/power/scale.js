(function defineScaleSystem(WIS) {
  "use strict";

  const thresholds = WIS.Core.Config.scales;
  const { ZERO, ONE, add, mul, div, gte, gt, toNumber } = WIS.Core.BigNum;
  const { applyResourceSoftcapDynamicRateOverTime } = WIS.Power.ScaleLogic;

  function tierIndexForPower(power) {
    const state = WIS.Core.Runtime.getState();
    let index = Math.max(0, Math.min(thresholds.length - 1, Number(state.highestScaleIndex) || 0));
    const A = WIS.Core.Amount;
    while (index + 1 < thresholds.length) {
      const details = WIS.Power.ScaleLogic.scaleRequirementDetails(index + 1, state);
      // A base threshold has an exact decimal spelling. Challenge modifiers
      // retain the requirement calculated by the existing gameplay formula.
      const threshold = details.exactRequirement;
      if (A?.enabled() ? A.compare(power, threshold) < 0 : !gte(power, details.actualRequirement)) break;
      index += 1;
    }
    return index;
  }

  function currentTier(state) {
    return thresholds[Math.max(0, Math.min(thresholds.length - 1, state.highestScaleIndex))];
  }

  function nextTier(state) {
    return thresholds[state.highestScaleIndex + 1] || null;
  }

  function progress(state) {
    const next = nextTier(state);
    const requirement = next
      ? WIS.Power.ScaleLogic.scaleRequirement(state.highestScaleIndex + 1, state)
      : ONE;
    return next ? Math.max(0, Math.min(1, toNumber(div(state.power, requirement), 1))) : 1;
  }

  // Effects with contributions from more than one tier are calculated separately below.
  const enhancementTiers = Object.freeze({
    transcendent:1, naturalStrength:2, water:2, ghostBackPower:3, intuition:3,
    rockStrike:4, highSpeedMetabolism:4, bulletTime:4, dynamicFocus:4,
    invulnerable:5, superSpeedThinking:5, mentalDomain:6, subtle:6, skySplit:6,
    biologicalQuantification:7, biologicalQuantificationCap:7, destroyCountry:7, destroyCountryCap:7,
    killingIntentSubstance:7, energyCycle:7, mountainShatter:7, bioenergy:7, continentCollapse:8,
    waveEye:9, elementalAwakening:9, moonfall:9, flowState:9, selfhood:9, freedom:9, chicxulubMeteorite:9,
    planetWill:10, starShatter:10, selfless:10, supernaturalFire:10, selfSuppression:10,
    stellarFurnace:11, gravitationalCollapse:11, galacticReturn:12, stellarResonance:12,
    greatAttractor:13, largeScaleAdaptation:13, superclusterCollapse:13,
    cosmicWeb:14, scaleUnification:14, spacetimeFramework:14
  });
  const fitnessCapEffect = state => ({ id: "biologicalQuantificationCap", name: "生体量化", group: "量级论", target: "fitnessLevelCap", layer: "sourceAdditive", value: state.biologicalQuantificationPurchased ? 30 : 0 });
  const rockCapEffect = state => ({ id: "destroyCountryCap", name: "灭国", group: "量级论", target: "rockLevelCap", layer: "sourceAdditive", value: state.destroyCountryPurchased ? 50 : 0 });
  const capQuery = descriptor => state => state.powerSystem?.active === "scale" ? applyEnhancementTiers(state, [descriptor(state)]) : [];
  const largeScaleAdaptationEffect = state => ({ id: "largeScaleAdaptation", name: "大尺度适应", group: "超星系团", target: "googolPenalty", layer: "strengthMultiplier", value: state.largeScaleAdaptationPurchased ? 0.95 : 1 });
  const scaleUnificationEffect = state => ({ id: "scaleUnification", name: "尺度统一", group: "宇宙结构", target: "googolPenalty", layer: "strengthMultiplier", value: state.scaleUnificationPurchased ? 0.85 : 1 });
  function googolPenaltyEffects(state) {
    if (state.powerSystem?.active !== "scale") return [];
    return applyEnhancementTiers(state, [largeScaleAdaptationEffect(state), scaleUnificationEffect(state)]);
  }
  function effects(state) {
    if (state.powerSystem?.active !== "scale") return [];
    const M = WIS.Cultivation.Martial;
    const boost = (current,tier,value,base=1) => M?.huntianValue?.(current,tier,value,base) ?? value;
    const descriptors = [
      { id: "gym", name: "跑步", group: "强化", target: "joules", layer: "regionMultiplier", dynamic: true, dynamicResources: ["power","martialQi","martialBody"], value: (current) => WIS.Power.ScaleLogic.gymMultiplier(current) },
      { id: "exercise", name: "运动", group: "强化", target: "joules", layer: "regionMultiplier", dynamic: true, dynamicResources: ["joules","martialBody"], value: (current) => WIS.Power.ScaleLogic.exerciseMultiplier(current) },
      { id: "water", name: "击水", group: "强化", target: "joules", layer: "regionMultiplier", dynamic: true, value: (current) => current.waterPurchased ? WIS.Power.ScaleLogic.waterPotentialJMultiplier(current) : 1 },
      { id: "ghostBackJ", name: "鬼背", group: "行动", target: "joules", layer: "regionMultiplier", value: WIS.Power.ScaleLogic.ghostBackJMultiplier(state) },
      { id: "five", name: "战五渣", group: "量级论", target: "power", layer: "regionMultiplier", value: state.unlockedAchievements?.five ? 1.05 : 1 },
      { id: "transcendent", name: "超凡之力", group: "量级论", target: "power", layer: "regionMultiplier", dynamic: true, dynamicResources: ["power"], value: (current) => WIS.Power.ScaleLogic.transcendentMultiplier(current) },
      { id: "naturalStrength", name: "天生神力", group: "量级论", target: "power", layer: "regionMultiplier", dynamic: true, dynamicResources: ["joules"], value: (current) => current.naturalStrengthPurchased ? WIS.Power.ScaleLogic.naturalStrengthPotentialMultiplier(current) : 1 },
      { id: "ghostBackPower", name: "鬼背", group: "量级论", target: "power", layer: "regionMultiplier", dynamic: true, dynamicResources: ["martialHeart"], value: current => WIS.Power.ScaleLogic.ghostBackPowerMultiplier(current) },
      { id: "bulletTime", name: "子弹时间", group: "量级论", target: "power", layer: "regionMultiplier", value: state.bulletTimePurchased ? 1.5 : 1 },
      { id: "superpower", name: "异能", group: "量级论", target: "power", layer: "regionExponent", value: current => WIS.Power.ScaleLogic.superpowerExponent(current) },
      { id: "invulnerable", name: "金刚不坏", group: "量级论", target: "fitness", layer: "sourceExponent", value: state.invulnerablePurchased ? 1.15 : 1 },
      { id: "highSpeedMetabolism", name: "高速代谢", group: "量级论", target: "training", layer: "sourceMultiplier", value: state.highSpeedMetabolismPurchased ? 1.75 : 1 },
      { id: "superLollipop", name: "超级棒棒糖", group: "宝物", target: "training", layer: "sourceMultiplier", celestialFiveDecline: true, value: WIS.Power.ScaleLogic.superLollipopTrainingMultiplier() },
      { id: "focusRatio", name: "集中比例", group: "量级论", target: "focus", layer: "sourceMultiplier", value: current => boost(current,1,0.02,0) + (current.mentalPowerPurchased ? boost(current,2,0.01,0) : 0) + boost(current,6,current.mindDivisionLevel * 0.005,0) },
      { id: "intuition", name: "直感", group: "量级论", target: "focus", layer: "sourceMultiplier", dynamic: true, dynamicResources: ["power"], value: (current) => current.intuitionPurchased ? WIS.Power.ScaleLogic.intuitionPotentialFocusMultiplier(current) : 1 },
      { id: "dynamicFocus", name: "动态专注", group: "量级论", target: "focus", layer: "sourceMultiplier", value: state.dynamicFocusPurchased ? 1.5 : 1 },
      { id: "subtle", name: "入微", group: "量级论", target: "focus", layer: "sourceExponent", value: state.subtlePurchased ? 1.05 : 1 },
      { id: "rockStrike", name: "岩击", group: "量级论", target: "rock", layer: "sourceMultiplier", value: state.rockStrikePurchased ? 2 : 1 },
      { id: "mountainCollapse", name: "崩山/裂地", group: "量级论", target: "rock", layer: "sourceExponent", value: current => current.mountainCollapsePurchased ? (boost(current,5,1.1) + (current.earthSplitPurchased ? boost(current,6,0.02 * Math.log10(1 + (current.unlockedAchievements?.scale7 ? Math.floor(current.rockLevel * 1.2) : current.rockLevel) / 10),0) : 0)) : 1 },
      { id: "trueCity", name: "真爆城", group: "成就", target: "rock", layer: "sourceExponent", value: state.unlockedAchievements?.trueScale6 ? 1.06 : 1 },
      { id: "mentalDomain", name: "精神领域", group: "量级论", target: "ghostBrain", layer: "sourceMultiplier", value: state.mentalDomainPurchased ? 5 : 1 },
      { id: "skySplit", name: "裂天", group: "量级论", target: "ghostBrain", layer: "sourceMultiplier", dynamic: true, dynamicResources: ["power"], value: (current) => current.skySplitPurchased ? WIS.Power.ScaleLogic.skySplitPotentialMultiplier(current) : 1 },
      { id: "superSpeedThinking", name: "超速思维", group: "量级论", target: "killingIntent", layer: "sourceMultiplier", value: state.superSpeedThinkingPurchased ? 5 : 1 },
      { id: "biologicalQuantification", name: "生体量化", group: "量级论", target: "fitness", layer: "sourceMultiplier", value: state.biologicalQuantificationPurchased ? 12 : 1 },
      fitnessCapEffect(state),
      { id: "destroyCountry", name: "灭国", group: "量级论", target: "rock", layer: "sourceMultiplier", value: state.destroyCountryPurchased ? 1e4 : 1 },
      rockCapEffect(state),
      { id: "killingIntentSubstance", name: "杀意实质", group: "量级论", target: "killingIntent", layer: "sourceMultiplier", value: state.killingIntentSubstancePurchased ? 5 : 1 },
      { id: "energyCycle", name: "能量循环", group: "量级论", target: "ghostBrain", layer: "sourceMultiplier", value: state.energyCyclePurchased ? 12 : 1 },
      { id: "mountainShatter", name: "崩岳", group: "量级论", target: "power", layer: "regionExponent", value: state.mountainShatterPurchased ? 1.015 : 1 },
      { id: "bioenergy", name: "生物能源", group: "量级论", target: "joules", layer: "regionMultiplier", value: state.bioenergyPurchased ? 3 : 1 },
      { id: "continentCollapse", name: "大陆崩溃", group: "量级论", target: "rock", layer: "sourceExponent", dynamic: true, dynamicResources: ["power"], value: (current) => current.continentCollapsePurchased ? WIS.Power.ScaleLogic.continentCollapsePotentialExponent(current) : 1 },
      { id: "skyCrystal", name: "天晶", group: "宝物", target: "rock", layer: "sourceMultiplier", celestialFiveDecline: true, value:WIS.Core.Amount?.enabled()?WIS.Meta.Treasures.affineValue(state,'skyCrystal',.05,1):add(ONE,mul(state.treasureImprints.skyCrystal,.05)) },
      { id: "waveEye", name: "波动眼", group: "量级论", target: "killingIntent", layer: "sourceExponent", value: state.waveEyePurchased ? 1.75 : 1 },
      { id: "elementalAwakening", name: "元素觉醒", group: "量级论", target: "elementalization", layer: "sourceExponent", value: state.elementalAwakeningPurchased ? 1.52 : 1 },
      { id: "moonfall", name: "月落", group: "量级论", target: "rock", layer: "sourceMultiplier", value: state.moonfallPurchased ? 50 : 1 },
      { id: "flowState", dynamicResources:["joules","power","immortalPower"], name: "心流", group: "量级论", target: "ultimateIntent", layer: "sourceMultiplier", dynamic: true, value: (current) => current.flowStatePurchased ? WIS.Power.ScaleLogic.flowUltimateIntentMultiplier() : 1 },
      { id: "selfhood", name: "自我", group: "量级论", target: "ultimateIntent", layer: "sourceExponent", value: state.selfhoodPurchased ? 1.04 : 1 },
      { id: "freedom", name: "自在", group: "量级论", target: "ultimateIntent", layer: "sourceExponent", value: state.freedomPurchased ? 1.03 : 1 },
      { id: "chicxulubMeteorite", name: "希克苏鲁伯陨石", group: "量级论", target: "power", layer: "regionMultiplier", value: state.chicxulubMeteoritePurchased ? 10 : 1 }
      ,{ id: "planetWill", name: "星球意志", group: "爆星", target: "elementalization", layer: "sourceMultiplier", dynamic: true, dynamicResources: ["joules"], value: (current) => WIS.Power.ScaleLogic.planetWillElementalizationMultiplier(current.joules) }
      ,{ id: "starShatter", name: "碎星", group: "爆星", target: "rock", layer: "sourceMultiplier", value: WIS.Power.ScaleLogic.starShatterRockMultiplier() }
      ,{ id: "selfless", name: "无我", group: "爆星", target: "ultimateIntent", layer: "sourceMultiplier", value: state.selflessPurchased ? WIS.Core.Config.starEnhancements.selfless.ultimateIntentMultiplier : 1 }
      ,{ id: "supernaturalFire", dynamicResources:["joules","power","mana","immortalPower","yuanForce"], name: "超自然发火", group: "爆星", target: "power", layer: "regionMultiplier", dynamic: true, value: (current) => current.supernaturalFirePurchased ? WIS.Power.ScaleLogic.supernaturalFirePowerMultiplier() : 1 }
      ,{ id: "selfSuppression", name: "自我抑制", group: "爆星", target: "joules", layer: "regionExponent", dynamic: true, dynamicResources: ["joules"], value: (current) => WIS.Power.ScaleLogic.selfSuppressionJExponent(current.joules) }
      ,{ id: "stellarFurnace", name: "恒星熔炉", group: "恒星", target: "joules", layer: "regionMultiplier", value: state.stellarFurnacePurchased ? 1e12 : 1 }
      ,{ id: "gravitationalCollapse", name: "引力坍缩", group: "恒星", target: "power", layer: "regionMultiplier", value: state.gravitationalCollapsePurchased ? 1e12 : 1 }
      ,{ id: "galacticReturn", name: "银河回流", group: "星系", target: "joules", layer: "regionMultiplier", value: state.galacticReturnPurchased ? 1e12 : 1 }
      ,{ id: "stellarResonance", name: "群星共振", group: "星系", target: "power", layer: "regionMultiplier", value: state.stellarResonancePurchased ? 1e4 : 1 }
      ,{ id: "greatAttractor", name: "巨引源", group: "超星系团", target: "joules", layer: "regionExponent", value: state.greatAttractorPurchased ? 1.02 : 1 }
      ,largeScaleAdaptationEffect(state)
      ,{ id: "superclusterCollapse", name: "超团坍缩", group: "超星系团", target: "power", layer: "regionExponent", value: state.superclusterCollapsePurchased ? 1.02 : 1 }
      ,{ id: "cosmicWeb", name: "宇宙网", group: "宇宙结构", target: "joules", layer: "regionExponent", value: state.cosmicWebPurchased ? 1.03 : 1 }
      ,scaleUnificationEffect(state)
      ,{ id: "spacetimeFramework", name: "时空骨架", group: "宇宙结构", target: "power", layer: "regionExponent", value: state.spacetimeFrameworkPurchased ? 1.03 : 1 }
    ];
    return applyEnhancementTiers(state, descriptors);
  }
  function applyEnhancementTiers(state, descriptors) {
    const M = WIS.Cultivation.Martial;
    if (!M?.huntianFactor || !state.cultivation?.systems?.martial || !M.active(state)) return descriptors;
    const forms = WIS.Cultivation.MartialConfig.huntianForms;
    if (!forms.some(([id]) => M.level(state,id))) return descriptors;
    for (const effect of descriptors) {
      const tier = enhancementTiers[effect.id];
      if (tier && M.level(state,forms[Math.min(tier,10)-1][0])) {
        const original = effect.value;
        const additive = effect.layer === "sourceAdditive";
        effect.value = current => {
          const value = typeof original === "function" ? original(current) : original;
          const result = M.huntianValue(current,tier,value,additive ? 0 : 1);
          return additive ? Math.floor(result) : result;
        };
        effect.dynamicResources = [...new Set([...(effect.dynamicResources || []),"martialQi"])];
      } else if (["gym","exercise","focusRatio","superpower","mountainCollapse"].includes(effect.id)) {
        effect.dynamicResources = [...new Set([...(effect.dynamicResources || []),"martialQi"])];
      }
    }
    return descriptors;
  }

  WIS.Core.Effects.register("scale", effects, { highestPowerEffects: ["water"],
    targetQueries: { googolPenalty: googolPenaltyEffects, fitnessLevelCap: capQuery(fitnessCapEffect), rockLevelCap: capQuery(rockCapEffect) } });

  let fitnessCardRollAccumulator = 0;
  let skyCrystalRollAccumulator = 0;
  let cosmicFiberRollAccumulator = 0;
  let cosmicWillRollAccumulator = 0;

  function calculateAutomaticGains(state, elapsedSeconds, integrationOptions = {}) {
    const safeElapsed = Math.max(0, Number(elapsedSeconds) || 0);
    const incomeFactor = WIS.Simulation.Compensation.incomeFactor(state);
    const jRateProfile = WIS.Power.ScaleLogic.createAutomaticJRateProfile();
    const passiveJ = applyResourceSoftcapDynamicRateOverTime(
      (evaluationJoules) =>
        WIS.Power.ScaleLogic.automaticJSettledPerSecondAt(evaluationJoules, jRateProfile),
      state.joules,
      safeElapsed,
      (settledRate) => mul(settledRate, incomeFactor), {...integrationOptions,googolResource:"joules"}
    );
    const powerRateProfile = WIS.Power.ScaleLogic.createAutomaticPowerRateProfile();
    const passivePower = applyResourceSoftcapDynamicRateOverTime(
      (evaluationPower) =>
        WIS.Power.ScaleLogic.automaticPowerSettledPerSecondAt(evaluationPower, powerRateProfile),
      state.power,
      safeElapsed,
      (settledRate) => mul(settledRate, incomeFactor), {...integrationOptions,googolResource:"power"}
    );
    const rates = {
      joulesPerSecond: safeElapsed > 0 ? div(passiveJ, safeElapsed) : ZERO,
      powerPerSecond: safeElapsed > 0 ? div(passivePower, safeElapsed) : ZERO
    };
    return { joules: passiveJ, power: passivePower, rates };
  }

  function commitAutomaticGains(state,result,options={}){const steps=commitAutomaticGainsParts(state,result,options);let next=steps.next();while(!next.done)next=steps.next(next.value());return next.value;}
  function* commitAutomaticGainsParts(state, result, { writeRates = true, powerPeak, onCoreImprint } = {}) {
    const plan = result || { joules: ZERO, power: ZERO, rates: {} };
    if (writeRates) Object.assign(WIS.tmp.rates, plan.rates);
    const pool=WIS.Core.Amount?.enabled()?WIS.Core.IncomePool:null;
    const oldJ=pool?.opening(state.core.resources,'joules'),oldPower=pool?.opening(state.core.resources,'power');
    if(WIS.Core.Amount?.enabled()&&plan.quantities)yield WIS.Core.Resources.creditExactOperation("core.joules",plan.quantities.joules||0,state,onCoreImprint);
    else yield ()=>{if (plan.repeatJoules) {
      const { term, count } = plan.repeatJoules;
      if (!Number.isSafeInteger(count) || count < 1 || !WIS.Core.BigNum.isFiniteBN(term) ||
          !WIS.Core.BigNum.gte(term,0) || !WIS.Core.BigNum.eq(mul(term,count),plan.joules))
        throw Error("J重复收益计划无效，未提交");
      const parts=WIS.Core.Resources.prepareTerms(state.core.resources,"joules",[`${term}*${count}`]);
      if(pool)pool.install(state.core.resources,parts);else Object.assign(state.core.resources,parts);
    } else WIS.Core.Resources.add("joules", plan.joules);};
    if(WIS.Core.Amount?.enabled()&&plan.quantities)yield WIS.Core.Resources.creditExactOperation("core.power",plan.quantities.power||0,state,onCoreImprint);else yield ()=>WIS.Core.Resources.add("power", plan.power);
    yield ()=>{if (powerPeak) {
      // Unit-local observation of credited stock, never a published statistic.
      const owner = state.powerSystem.systems.scale.progress;
      powerPeak.value = powerPeak.owner === owner
        ? WIS.Core.BigNum.max(powerPeak.value, state.power) : state.power;
      if(WIS.Core.Amount?.enabled()){
        const A=WIS.Core.Amount,value=WIS.Core.Resources.readExact('core.power',state);
        powerPeak.exactValue=powerPeak.owner===owner&&powerPeak.exactValue&&A.compare(powerPeak.exactValue,value)>0?powerPeak.exactValue:value;
      }
      powerPeak.owner = owner;
    }};
    const j=pool?pool.settled(state.core.resources,'joules',oldJ,plan.quantities?.joules??plan.joules):plan.joules;
    const p=pool?pool.settled(state.core.resources,'power',oldPower,plan.quantities?.power??plan.power):plan.power;
    yield WIS.Core.State.addStatisticOperation(state,"lifetimeTotalJ",j);
    yield WIS.Core.State.addStatisticOperation(state,"currentRebirthTotalJ",j);
    yield WIS.Core.State.addStatisticOperation(state,"totalPower",p);
    yield WIS.Core.State.addStatisticOperation(state,"lifetimeTotalPower",p);
    yield WIS.Core.State.addStatisticOperation(state,"currentRebirthTotalPower",p);
    return plan;
  }

  function update(state, elapsedSeconds) {
    return commitAutomaticGains(state, calculateAutomaticGains(state, elapsedSeconds));
  }

  function rollPassiveTreasure(state, elapsedSeconds, silentTreasureRolls = false) {
    WIS.Meta.TreasureProgress.ensure(state);
    let gained = ZERO;
    const S = WIS.Power.ScaleLogic;
    const fitnessJAvailable = gt(WIS.Power.ScaleLogic.fitnessJBonus(), ZERO);
    if (fitnessJAvailable) {
      gained = add(gained, S.rollFitnessMembershipCardAttempts(elapsedSeconds, silentTreasureRolls, { availabilityConfirmed: true }));
      gained = add(gained, S.rollSuperLollipopAttempts(elapsedSeconds, silentTreasureRolls, { availabilityConfirmed: true }));
    }
    if (gt(S.rockPowerPerSecond(), ZERO)) gained = add(gained, S.rollSkyCrystalAttempts(elapsedSeconds, silentTreasureRolls, { availabilityConfirmed: true }));
    if (state.fiveSpiritStonePurchased && gt(S.ultimateIntentPowerSource(), ZERO))
      gained = add(gained, S.rollFiveSpiritStoneAttempts(elapsedSeconds, silentTreasureRolls, { availabilityConfirmed: true }));
    gained = add(gained, S.rollCosmicFiberAttempts(elapsedSeconds, silentTreasureRolls));
    gained = add(gained, S.rollCosmicWillAttempts(elapsedSeconds, silentTreasureRolls));
    return gained;
  }

  function resetTransient() {
    fitnessCardRollAccumulator = 0;
    skyCrystalRollAccumulator = 0;
    cosmicFiberRollAccumulator = 0;
    cosmicWillRollAccumulator = 0;
  }

  function snapshotTreasureTransient() {
    return { fitnessCardRollAccumulator, skyCrystalRollAccumulator, cosmicFiberRollAccumulator, cosmicWillRollAccumulator };
  }

  function restoreTreasureTransient(snapshot = {}) {
    fitnessCardRollAccumulator = Math.max(0, Number(snapshot.fitnessCardRollAccumulator) || 0);
    skyCrystalRollAccumulator = Math.max(0, Number(snapshot.skyCrystalRollAccumulator) || 0);
    cosmicFiberRollAccumulator = Math.max(0, Number(snapshot.cosmicFiberRollAccumulator) || 0);
    cosmicWillRollAccumulator = Math.max(0, Number(snapshot.cosmicWillRollAccumulator) || 0);
  }

  function afterStep(_state, _seconds, powerPeak) {
    WIS.Power.ScaleLogic.updateProgress(false, powerPeak);
  }

  const system = WIS.Core.Registries.powerSystems.register({
    id: "scale", name: "量级论", thresholds, tierIndexForPower, currentTier, nextTier, progress,
    getAvailableActions: WIS.Power.ScaleLogic.getActionIds,
    getAvailableUpgrades: WIS.Power.ScaleLogic.getUpgradeIds,
    getEffects: effects, calculateAutomaticGains, commitAutomaticGains, commitAutomaticGainsParts, update, afterStep,
    rollPassiveTreasure, snapshotTreasureTransient, restoreTreasureTransient, resetTransient,
    getJPerSecond: WIS.Power.ScaleLogic.getJPerSecond,
    getPowerPerSecond: WIS.Power.ScaleLogic.getPowerPerSecond,
    updateProgress: WIS.Power.ScaleLogic.updateProgress,
    performAction: WIS.Power.ScaleLogic.performAction,
    buyUpgrade: WIS.Power.ScaleLogic.buyUpgrade,
    autoUpgrade: WIS.Power.ScaleLogic.autoUpgrade
  });
  WIS.Power.Scale = system;
  WIS.Core.Sources.register("scaleTreasures", () => [
    { id: "fiveSpiritStoneJ", name: "五灵石", group: "宝物", target: "joules", value: WIS.Power.ScaleLogic.fiveSpiritStoneJSource() },
    { id: "fiveSpiritStonePower", name: "五灵石", group: "宝物", target: "power", value: WIS.Power.ScaleLogic.fiveSpiritStonePowerSource() }
  ], { highestPowerIndependent: true, descriptorContextIndependent: true, stableTargets: true });
}(window.WIS));
