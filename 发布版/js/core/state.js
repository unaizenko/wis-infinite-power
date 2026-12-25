(function defineStateFactory(WIS) {
  "use strict";

  // Only a private load owns these continuations. JSON cannot carry a scope.
  // The synchronous APIs drain the same stages without retaining a candidate.
  let loadNormalizationScope=null,loadNormalizationSequence=0;
  function createLoadNormalizationScope(){
    const policy=()=>WIS.Core.Runtime?.getMathPolicy?.()??null;
    const scope={id:++loadNormalizationSequence,ids:new WeakMap(),sealed:new WeakSet(),next:0,closed:false,
      model:WIS.Core.Amount?.enabled()===true,schema:WIS.Core.Config.saveVersion,policy:policy()};
    const stale=()=>{throw Object.assign(Error('load input or mathematical owner changed'),{code:'rank-work-stale'});};
    function seal(value,copies=new WeakMap()){
      if(scope.closed)stale();if(!value||typeof value!=='object'||scope.sealed.has(value))return value;
      if(copies.has(value))return copies.get(value);
      // Defaults may contain shared Decimal constants. Copy their exact
      // components before freezing, never freeze the process-wide constants.
      const B=WIS.Core.BigNum,decimal=B.isDecimal(value),copy=decimal?B.Decimal.fromComponents_noNormalize(value.sign,value.layer,value.mag):Array.isArray(value)?[]:{};
      copies.set(value,copy);
      // Decimal components alone omit the closed-batch native JSON boundary.
      // Preserve its own descriptor on the private copy before freezing it.
      if(decimal&&Object.prototype.hasOwnProperty.call(value,'toJSON'))Object.defineProperty(copy,'toJSON',Object.getOwnPropertyDescriptor(value,'toJSON'));
      if(!decimal)for(const [key,child]of Object.entries(value))Object.defineProperty(copy,key,{value:seal(child,copies),enumerable:true,writable:true,configurable:true});
      Object.freeze(copy);scope.sealed.add(copy);return copy;
    }
    // The private JSON parser creates a detached, acyclic tree. Seal its
    // own nodes in place. Expanded defaults and shared Decimal objects
    // still go through seal(), including their exact JSON descriptors.
    function parse(text){
      if(scope.closed||typeof text!=='string')stale();
      const root=JSON.parse(text);
      function freeze(value){
        if(!value||typeof value!=='object')return;
        if(Array.isArray(value)){
          for(let i=0;i<value.length;i++)freeze(value[i]);
        }else for(const key of Object.keys(value))freeze(value[key]);
        Object.freeze(value);
        scope.sealed.add(value);
      }
      freeze(root);
      return root;
    }
    return Object.freeze({seal,parse,run(fn){
      if(scope.closed||scope.model!==(WIS.Core.Amount?.enabled()===true)||scope.schema!==WIS.Core.Config.saveVersion||scope.policy!==policy())stale();
      const previous=loadNormalizationScope;loadNormalizationScope=scope;try{return fn();}finally{loadNormalizationScope=previous;}
    },close(){scope.closed=true;scope.ids=null;scope.sealed=null;}});
  }
  const isSealedLoadInput=value=>loadNormalizationScope?.sealed?.has(value)===true;
  function drainNormalizationSteps(steps){const iterator=steps();let next=iterator.next();while(!next.done)next=iterator.next(typeof next.value==='function'?next.value():undefined);return next.value;}
  function normalizationTask(name,args,steps){
    const C=WIS.Core.CertifiedRankMath,scope=loadNormalizationScope;
    if(scope&&C?.isWorkActive()){
      const key=args.map(value=>{if(value&&typeof value==='object'){if(!scope.ids.has(value))scope.ids.set(value,++scope.next);return '@'+scope.ids.get(value);}return typeof value+':'+String(value);}).join('|');
      return C.task('load-normalize|'+scope.id+'|'+(WIS.Core.Amount?.enabled()?75:74)+'|'+name+'|'+key,steps);
    }
    return drainNormalizationSteps(steps);
  }


  const { BN, ZERO, add, mul, isDecimal, max: maxBN, gt, gte, toNumber } = WIS.Core.BigNum;
  const greatest = (...values) => values.reduce((result, value) => maxBN(result, value), ZERO);
  const MAX_SAFE_INTEGER_BN = BN(Number.MAX_SAFE_INTEGER);

  function normalizeTreasureCount(value) {
    return maxBN(ZERO, WIS.Meta.TreasureLedger?.project(value ?? ZERO) ?? BN(value)).floor();
  }

  function cultivationAutomationTarget(value) {
    const target=value??"";
    if(!["","immortal","martial","science","adventurer"].includes(target))throw Error("自动选择体系设置无效");
    return target;
  }

  function treeSuperAutomationMultiplier(value) {
    const n=WIS.Core.BigNum.parseFinite(value ?? 2);
    if(!n || n.lt(1))throw Error('自动超构造进入倍率必须是大于或等于1的有限数值');
    return n;
  }

  function compatibleTreasureCount(value) {
    const count = normalizeTreasureCount(value);
    return gte(MAX_SAFE_INTEGER_BN, count) ? toNumber(count, 0) : count;
  }

  function savedTreasureProgress(source, keys) {
    const progress = {}, residual = {}, tails = clone(source.treasureProgressResidualTail || {});
    const ledger = WIS.Meta.TreasureLedger;
    const word = (value, nonnegative) => {
      if (value == null) value = ZERO;
      if (!(typeof value === "string" || typeof value === "number" || isDecimal(value)) ||
          (typeof value === "string" && !value.trim()) || !WIS.Core.BigNum.isFiniteBN(value) ||
          (nonnegative && BN(value).lt(ZERO))) throw Error("宝物进度账本含非法数值");
      // Preserve original ledger words before a Decimal parser can move the
      // final digit of a saved scientific string. This is not a display value.
      return clone(value);
    };
    for (const key of keys) {
      progress[key] = word(source.treasureProgress?.[key], true);
      residual[key] = word(source.treasureProgressResidual?.[key], false);
      const tail = tails[key] ?? [];
      if (!Array.isArray(tail)) throw Error("宝物进度残差格式无效");
      if (ledger && ledger.sign(ledger.normalize([progress[key], residual[key], ...tail])) < 0)
        throw Error("宝物进度完整余额为负");
    }
    return { treasureProgress: progress, treasureProgressResidual: residual, treasureProgressResidualTail: tails };
  }

  // A pre-fix rebirth could copy a sealed foreground suffix into a fresh v1
  // ledger. Only repair the overload markers produced by that writer. The v2
  // reader still validates amounts, speed, eligibility and all allowed keys.
  function recoverResetLedger(raw) {
    if (raw?.version !== 1 || raw.nextId !== 1 || raw.pendingDiscard != null ||
        !Array.isArray(raw.pendingContinuousTime)) return raw;
    const markers = raw.pendingContinuousTime.filter(part => part?.source === "discard");
    if (!markers.length || !markers.every(part => part.reason === "online-overload" &&
        part.speed !== undefined && part.compensationEligible !== true)) return raw;
    return normalizeTimeLedger({...raw, version: 2});
  }

  function normalizeTimeLedger(raw) {
    if(raw==null)return {version:1,nextId:1,boundaryAt:0,awaySince:null,registeredUntil:0,pendingContinuousTime:[],discardedClock:0,discardedGame:0,lastDiscard:null,pendingDiscard:null};
    if(!isRecord(raw)||![1,2].includes(raw.version))throw Error("时间账本版本无效");
    const stamp=(value,nullable=false)=>{if(nullable&&value==null)return null;
      if(!Number.isFinite(value)||value<0)throw Error("时间账本水位无效");return value;};
    if(!Number.isSafeInteger(raw.nextId)||raw.nextId<1)throw Error("时间片段序号无效");
    if(raw.pendingContinuousTime!=null&&!Array.isArray(raw.pendingContinuousTime))throw Error("未结算连续时间格式无效");
    function discardMetadata(p){
      if(p.speed!==undefined&&(!Number.isFinite(p.speed)||p.speed<=0||Math.abs(p.game-p.clock*p.speed)>1e-9*Math.max(1,p.game))||
         p.compensationEligible!==undefined&&typeof p.compensationEligible!=='boolean')throw Error("有序舍弃倍率或补偿资格无效");
      return {...(p.speed!==undefined?{speed:p.speed}:{}),...(p.compensationEligible===true?{compensationEligible:true}:{})};
    }
    const pendingContinuousTime=(raw.pendingContinuousTime||[]).map(part=>{
      if(raw.version===2&&part?.source==='discard'){
        if(Object.keys(part).some(k=>!['source','clock','game','reason','speed','compensationEligible'].includes(k))||!(stamp(part.clock)>0)||!(stamp(part.game)>0)||!Number.isFinite(part.game/part.clock)||typeof part.reason!=='string'||!part.reason.length||part.reason.length>120)throw Error("有序舍弃片段无效");
        return {source:'discard',clock:part.clock,game:part.game,reason:part.reason,...discardMetadata(part)};
      }
      if(!part || !['online','offline'].includes(part.source||'online') || !Number.isFinite(part.clock)||part.clock<0 || !Number.isFinite(part.speed)||part.speed<=0)throw Error("未结算连续时间无效");
      if(part.legacyPricing!=null&&(part.legacyPricing!==true||part.source!=='online'))throw Error('旧计价片段无效');
      return {source:part.source||'online',clock:part.clock,speed:part.speed,...(part.legacyPricing?{legacyPricing:true}:{}),compensationEligible:part.source!=='offline'&&part.compensationEligible===true};
    });
    const discard=(value,pending=false)=>{
      if(value==null)return null;
      const allowed=pending&&raw.version===2?['clock','game','reason','speed','compensationEligible']:['clock','game','reason'];
      if(!isRecord(value)||Object.keys(value).some(k=>!allowed.includes(k))||typeof value.reason!=='string'||!value.reason.length||value.reason.length>120)
        throw Error('舍弃记录无效');
      return {clock:stamp(value.clock),game:stamp(value.game),reason:value.reason,...(pending?discardMetadata(value):{})};
    };
    return {discardedClock:stamp(raw.discardedClock??0),discardedGame:stamp(raw.discardedGame??0),lastDiscard:discard(raw.lastDiscard),pendingDiscard:discard(raw.pendingDiscard,true),version:raw.version,nextId:raw.nextId,boundaryAt:stamp(raw.boundaryAt),awaySince:stamp(raw.awaySince,true),registeredUntil:stamp(raw.registeredUntil),pendingContinuousTime};
  }
  // Keep the legacy save fields so existing files and worker checkpoints remain readable.
  const fixedOfflinePreferences = Object.freeze({
    autoCloseOfflineDialogEnabled: true,
    ...(WIS.Core.Config.saveVersion >= 75 ? {offlineRewardMode: "settle", convertFailedOffline: true} : {})
  });
  const defaults = Object.freeze({
    compensation: WIS.Simulation.Compensation.fresh(),
    timeLedger: {version:1,nextId:1,boundaryAt:0,awaySince:null,registeredUntil:0,pendingContinuousTime:[],discardedClock:0,discardedGame:0,lastDiscard:null,pendingDiscard:null},
    joules: ZERO, joulesGainResidual: ZERO, joulesGainResidualTail: [], power: ZERO, powerGainResidual: ZERO, powerGainResidualTail: [],
    highestPower: ZERO, lifetimeHighestJ: ZERO, lifetimeHighestPower: ZERO,
    lifetimeHighestScaleIndex: 0, lifetimeTotalJ: ZERO, lifetimeTotalPower: ZERO,
    lifetimeHighestMana: ZERO, lifetimeTotalMana: ZERO, lifetimeHighestImmortalPower: ZERO,
    lifetimeTotalImmortalPower: ZERO, lifetimeHighestCultivationRealmLevel: 0,
    explorationTotal: ZERO, explorationTotalResidual: [], explorationTotalIncomplete: false, explorationTotalApproximate: false,
    currentRebirthHighestJ: ZERO, currentRebirthTotalJ: ZERO,
    currentRebirthHighestPower: ZERO, currentRebirthTotalPower: ZERO,
    currentRebirthHighestScaleIndex: 0, currentRebirthHighestMana: ZERO, currentRebirthTotalMana: ZERO,
    currentRebirthHighestImmortalPower: ZERO, currentRebirthTotalImmortalPower: ZERO,
    currentRebirthHighestCultivationRealmLevel: 0,
    immortalSelectionCount: 0, totalElapsedSeconds: 0, reincarnationElapsedSeconds: 0,
    currentScaleElapsedSeconds: 0, totalPower: ZERO, maxSinglePowerGain: ZERO,
    brickUnlocked: false, wallUnlocked: false, highestScaleIndex: 0, runningLevel: 0,
    gymPurchased: false, exercisePurchased: false, transcendentPurchased: false,
    focusPurchased: false, breathingMethodPurchased: false, extremeExercisePurchased: false,
    rockLevel: 0, rockLevelAtReset: 0, waterPurchased: false, ghostBrainPurchased: false, naturalStrengthPurchased: false,
    mentalPowerPurchased: false, lifePowerPurchased: false, myStylePurchased: false,
    intuitionPurchased: false, sonicMovementPurchased: false, carbonLimitPurchased: false,
    killingIntentPurchased: false, rockStrikePurchased: false, highSpeedMetabolismPurchased: false,
    enduranceEnhancementPurchased: false, bulletTimePurchased: false, dynamicFocusPurchased: false,
    superPerceptionPurchased: false, invulnerablePurchased: false, regenerationPurchased: false,
    superpowerPurchased: false, superSpeedThinkingPurchased: false, mountainCollapsePurchased: false,
    mindDivisionLevel: 0, hyperRegenerationPurchased: false, superpowerEvolutionPurchased: false,
    earthSplitPurchased: false, godspeedPurchased: false, subtlePurchased: false,
    mentalDomainPurchased: false, skySplitPurchased: false, ghostBackPurchased: false, ghostBackActive: false,
    biologicalQuantificationPurchased: false, ghostManTransformationPurchased: false,
    destroyCountryPurchased: false, humanGhostTransformationPurchased: false,
    killingIntentSubstancePurchased: false, energyCyclePurchased: false,
    mountainShatterPurchased: false, bioenergyPurchased: false,
    elementalizationPurchased: false, killingIntentPerceptionPurchased: false,
    killingIntentWavePurchased: false, ultimateIntentPurchased: false,
    brainDomainDevelopmentPurchased: false, continentSplitPurchased: false,
    continentCollapsePurchased: false, waveEyePurchased: false,
    elementalAwakeningPurchased: false, moonfallPurchased: false,
    flowStatePurchased: false, selfhoodPurchased: false, freedomPurchased: false,
    chicxulubMeteoritePurchased: false, planetWillPurchased: false, starSpiritPurchased: false,
    starShatterPurchased: false, spaceQuakePurchased: false, selflessPurchased: false,
    supernaturalFirePurchased: false, fiveSpiritStonePurchased: false, selfSuppressionPurchased: false,
    stellarFurnacePurchased: false, stellarTreasureSeekingPurchased: false,
    gravitationalCollapsePurchased: false, galacticReturnPurchased: false,
    stellarSeaGiftPurchased: false, stellarResonancePurchased: false,
    greatAttractorPurchased: false, largeScaleAdaptationPurchased: false,
    superclusterCollapsePurchased: false, cosmicWebPurchased: false,
    scaleUnificationPurchased: false, spacetimeFrameworkPurchased: false,
    superLollipopRollProgress: 0, fiveSpiritStoneRollProgress: 0,
    cultivationSystem: null, mana: ZERO, manaGainResidual: ZERO, manaGainResidualTail: [],
    immortalPower: ZERO, immortalPowerGainResidual: ZERO, immortalPowerGainResidualTail: [],
    qiRefiningUnlocked: false, immortalLifeUnlocked: false,
    qiSpellLevel: 0, foundationUnlocked: false, goldenCoreUnlocked: false, advancedRealmLevel: 0,
    circulationUnlocked: false, minorTechniqueUnlocked: false, flyingEscapeUnlocked: false,
    longevity800Level: 0, explorationProgress: ZERO, explorationProgressResidual: [], explorationAttemptResidual: [], explorationRewards: {version:1,natural:[],seize:[],levelResidual:[]}, manaLiquefactionUnlocked: false,
    longevityLevel: 0, goldenCoreLongevityLevel: 0, manaSolidificationUnlocked: false,
    techniqueUnlocked: false, foundationSpellLevel: 0, magicTreasureUnlocked: false,
    scatterRebuildLevel: 0, scatterRetentionLevel: 0, reincarnationLevel: 0,
    permanentRootLevel: 0, reincarnationEffectLevel: 0, reincarnationManaJRewardLevel: 0,
    materialControlUnlocked: false, divineSenseUnlocked: false, greatCultivatorUnlocked: false,
    secondNascentSoulUnlocked: false, naturalTreasureLevel: ZERO, spiritWorldAscensionUnlocked: false,
    auraControlUnlocked: false, equalHeavenLongevityUnlocked: false, fiveElementsUnlocked: false,
    heavenlyTreasureLevel: 0, abundantAuraUnlocked: false, brahmaDemonArtUnlocked: false,
    trueSpiritTransformationLevel: 0, silverTadpoleScriptUnlocked: false,
    voidRefiningToQiUnlocked: false, immortalRealmDivineAbilityUnlocked: false,
    spiritRefiningArtUnlocked: false, perfectedTechniqueUnlocked: false,
    heavenEarthAuraUnlocked: false, divineAbilityMasteryUnlocked: false, dualInfantUnityUnlocked: false,
    auraIntoBodyUnlocked: false, externalIncarnationUnlocked: false,
    demonRealmJourneyUnlocked: false, returnToOriginUnlocked: false,
    natalMagicTreasureUnlocked: false, perfectedTechniqueCompletionUnlocked: false,
    roamSpiritWorldUnlocked: false, descendRealmUnlocked: false,
    mysticHeavenlyTreasureLevel: 0, nascentSoulCompletionUnlocked: false,
    spiritTravelVoidUnlocked: false, goldenSealScriptUnlocked: false,
    immortalSpiritPowerUnlocked: false, undyingPrimordialSpiritUnlocked: false,
    immortalApertureLevel: 0, xuanImmortalBodyUnlocked: false, lawUnlocked: false,
    immortalApertureIIUnlocked: false, spiritDomainUnlocked: false, threadsOfLawUnlocked: false,
    immortalApertureIIIUnlocked: false, spiritCaptureReturnUnlocked: false,
    indestructibleDharmaBodyUnlocked: false, immortalApertureIVUnlocked: false,
    fiveElementsTreasureUnlocked: false, lawAffinityUnlocked: false,
    flawlessJadeBodyUnlocked: false, spiritDomainWorldTransformationUnlocked: false,
    immortalApertureVUnlocked: false, immortalApertureVIUnlocked: false,
    immortalApertureVIIUnlocked: false, soulQualitativeChangeUnlocked: false,
    trinityUnlocked: false, unityWithDaoUnlocked: false, lawOriginUnlocked: false,
    lawCrystalFilamentUnlocked: false, severThreeCorpsesUnlocked: false,
    ultimateImmortalApertureUnlocked: false,
    daoLawUnityUnlocked: false, daoDomainUnlocked: false, daoPowerUnlocked: false,
    daoTimeLawUnlocked: false, daoAssimilationUnlocked: false,
    fiveElementsTreasureRollProgress: 0, immortalCrystalRollProgress: 0, minorTribulationExplorationLoad: ZERO,
    activeChallenge: null, activeChallengeElapsedSeconds: 0, discardedElapsedSeconds: 0, threeCorpseChallengesUnlocked: false,
    currentQiLayer: 1, bestQiLayer: 0,
    hideUnlockedAchievements: false, hideCompletedChallenges: false, hideUnlockedUpgrades: false, hideUnlockedInfinityUpgrades: false, hideUnlockedImmortalAbilities: false, hideUnlockedImmortalRealms: false, hideMaxedMartialAbilities: false, offlineFastForwardEnabled: true, ...fixedOfflinePreferences, askOfflineReward: false, buttonConfirmationEnabled: false, challengeConfirmationEnabled: true, disableAutoOnCultivationReset: true,
    martialAbilityAutomationEnabled: true,
    immortalAbilityAutomationEnabled: true, immortalRealmAutomationEnabled: true,
    scaleUpgradeAutomationEnabled: true, scaleActionAutomationEnabled: true,
    scaleFitnessAutomationEnabled: true, scaleRockAutomationEnabled: true,
    highMultiverseAutomationEnabled: true, fractalAutomationEnabled: true, treeUpgradeAutomationEnabled: true,
    treeSuperAutomationEnabled: false, treeSuperAutomationMultiplier: BN(2), cultivationAutomationTarget: "",
    theme: "light"
  });

  function freshFlat() {
    return {
      ...defaults,
      symbolicPowerMilestones: { graham64: false, tree3: false, infiniteBox: false },
      challengeCompletions: Object.fromEntries(Object.entries(WIS.Core.Config.challenges).filter(([,challenge])=>!challenge.sparseCompletion).map(([key]) => [key, 0])),
      unlockedAchievements: {},
      ...(WIS.Core.Config.saveVersion>=75?{closedBatchModel:1,treasureBatch:{},closedBatchMigration:null}:{}),
      treasureProgress: {}, treasureProgressResidual: {}, treasureQualifications: {}, treasureProgressVersion: 1,
      treasureProgressFinite: {}, treasureCredits: {}, treasureStockResidual: {}, treasureProgressResidualTail: {}, treasureProgressPending: {}, treasureProgressStatus: {},
      treasureDiagnostics: { version: 1, sequence: 0, counts: {}, recent: [] },
      treasureImprints: {
        tianNiPearl: ZERO, mysteriousGreenBottle: ZERO, fuBao: ZERO, fitnessMembershipCard: ZERO,
        superLollipop: ZERO, skyCrystal: ZERO, xuTianDing: ZERO, baLingChi: ZERO, wanYaoFan: ZERO,
        phantomHeavenMirror: ZERO, mysticHeavenSacredTree: ZERO, mysticHeavenSpiritSlayingSword: ZERO,
        fiveElementsTreasure: ZERO, immortalCrystal: ZERO, yuanCrystal: ZERO, fiveSpiritStone: ZERO,
        cosmicFiber: ZERO, cosmicWill: ZERO, originImprint: ZERO, willImprint: ZERO, dragonEssence: ZERO, phoenixEssence: ZERO, skyCrystalImprint: ZERO, moheImprint: ZERO, lawImprint: ZERO, emperorImprint: ZERO, sacredBodyImprint: ZERO, godBodyImprint: ZERO, sourceStoneImprint: ZERO
      },
      randomState: (Math.floor(Math.random() * 0x100000000) >>> 0) || 0x6d2b79f5,
      lastUpdateAt: Date.now()
    };
  }

  const config = WIS.Core.Config;

  function scaleIndexForPower(power) {
    let index = 0;
    const A = WIS.Core.Amount;
    for (const scale of config.scales.slice(1)) {
      if (A?.enabled() ? A.compare(power,scale.powerLiteral) < 0 : !gte(power,scale.power)) break;
      index++;
    }
    return index;
  }

  function normalizeTreasureDiagnostics(input) {
    // Diagnostic subversion 1 is optional for older saves. It never reconstructs
    // rewards from historical stock and cannot change a resource balance.
    const value=input&&input.version===1?input:{};
    const integer=n=>Number.isSafeInteger(n)&&n>=0?n:0;
    const counts=Object.fromEntries(Object.entries(value.counts||{}).slice(0,32)
      .filter(([key])=>/^[a-zA-Z]{1,64}$/.test(key)).map(([key,n])=>[key,integer(n)]));
    const recent=(Array.isArray(value.recent)?value.recent:[]).slice(-32).map(row=>{
      const out={};
      for(const key of ['key','input','gain','before','demand','after','awarded','batches','reason'])
        out[key]=row?.[key]===null?null:String(row?.[key]??'').slice(0,512);
      for(const key of ['sequence','pendingBefore','pendingAfter'])out[key]=integer(row?.[key]);
      out.logicalTime=Number.isFinite(row?.logicalTime)?row.logicalTime:0;
      for(const key of ['progressBefore','progressAfter']){
        const detail=row?.[key];
        out[key]=Array.isArray(detail)?WIS.Meta.TreasureProgress.ledgerSummary(detail):{
          termCount:integer(detail?.termCount),characters:integer(detail?.characters),hash:String(detail?.hash||'').slice(0,16)};
      }
      return out;
    });
    return {version:1,sequence:integer(value.sequence),counts,recent};
  }
  function restoredScaleIndex(source,powerBalance) {
    const saved=Number.isFinite(Number(source.highestScaleIndex))
      ? Math.floor(Number(source.highestScaleIndex))
      : source.wallUnlocked ? 2 : source.brickUnlocked ? 1 : 0;
    const index=source.activeChallenge==="blackHole"?saved:Math.max(saved,scaleIndexForPower(powerBalance));
    return Math.max(0,Math.min(config.scales.length-1,index));
  }

  function normalizeFlat(input) {
    const source = input && typeof input === "object" ? input : {};
    const migratedRunningLevel = Number.isFinite(Number(source.runningLevel))
      ? Number(source.runningLevel)
      : source.runningPurchased ? 1 : 0;
    const power = maxBN(ZERO, BN(source.power));
    const A = WIS.Core.Amount;
    const full = A?.enabled();
    const powerBalance = full ? A.fromParts(source.power ?? 0,
      [source.powerGainResidual ?? 0, ...(source.powerGainResidualTail ?? [])]) : power;
    const statistic = (key, legacy) => full
      ? A.fromParts(source[key] ?? 0,source.statisticAmountTails?.[key] ?? []) : legacy;
    const reached = (value, threshold) => full ? A.compare(value,threshold) >= 0 : gte(value,threshold);
    const highestScaleIndex = restoredScaleIndex(source,powerBalance);
    const cultivationSystem = ["仙道", "immortal"].includes(source.cultivationSystem) ? "仙道" : ["武道", "martial"].includes(source.cultivationSystem) ? "武道" : ["科幻","science"].includes(source.cultivationSystem) ? "科幻" : ["职业者","adventurer"].includes(source.cultivationSystem)?"职业者":null;
    const qiRefiningUnlocked = cultivationSystem === "仙道" && source.qiRefiningUnlocked === true;
    const foundationUnlocked = qiRefiningUnlocked && source.foundationUnlocked === true;
    const goldenCoreUnlocked = foundationUnlocked && source.goldenCoreUnlocked === true;
    const advancedRealmLevel = goldenCoreUnlocked
      ? Math.max(0, Math.min(config.realms.length, Math.floor(Number(source.advancedRealmLevel) || 0)))
      : 0;
    const savedMinorTribulationExplorationLoad = maxBN(ZERO, BN(
      source.minorTribulationExplorationLoad ?? source.minorTribulationExplorationAmountSum
    ));
    const mana = qiRefiningUnlocked ? maxBN(ZERO, BN(source.mana)) : ZERO;
    const immortalPower =
      advancedRealmLevel >= config.immortalPower.unlockAdvancedRealmLevel
        ? maxBN(ZERO, BN(source.immortalPower))
        : ZERO;
    const currentCultivationRealmLevel = goldenCoreUnlocked
      ? 3 + advancedRealmLevel
      : foundationUnlocked ? 2 : qiRefiningUnlocked ? 1 : 0;
    const maxSinglePowerGain = maxBN(ZERO, BN(source.maxSinglePowerGain)).floor();
    const totalPower = maxBN(power, BN(source.totalPower));
    const totalElapsedSeconds = Math.max(0, Number(source.totalElapsedSeconds) || 0);
    const unlockedAchievements = {};
    if (source.unlockedAchievements && typeof source.unlockedAchievements === "object") {
      Object.entries(source.unlockedAchievements).forEach(([key, unlocked]) => {
        if (unlocked === true && !["martialFlow", "martialFlowCity"].includes(key)) unlockedAchievements[key] = true;
      });
    }
    // Retired speed challenge wins retain their reward as a permanent achievement.
    if((Number(source.challengeCompletions?.infinityFast)||0)>0)unlockedAchievements.rapidUniverseStructure=true;
    // Schema 64 compatibility: historical challenge wins become permanent achievements once.
    for (const [key, challenge] of Object.entries(WIS.Meta.InfinityConfig.challenges)) {
      if (challenge.achievementKey && (Number(source.challengeCompletions?.[key]) || 0) > 0) {
        unlockedAchievements[challenge.achievementKey] = true;
      }
    }
    const totalBalance = statistic("totalPower", totalPower);
    const singleGain = statistic("maxSinglePowerGain", maxSinglePowerGain);
    if (reached(totalBalance, 1) || reached(powerBalance, 1)) unlockedAchievements.powerOne = true;
    if (reached(totalBalance, 5) || reached(powerBalance, 5)) unlockedAchievements.five = true;
    if (highestScaleIndex >= 1) unlockedAchievements.brick = true;
    if (reached(singleGain, 200)) unlockedAchievements.trueBrick = true;
    if (qiRefiningUnlocked) unlockedAchievements.aspireImmortality = true;
    if (foundationUnlocked) unlockedAchievements.daoFoundation = true;
    if (goldenCoreUnlocked) unlockedAchievements.goldenCore = true;
    if (advancedRealmLevel >= 2 || Number(source.lifetimeHighestCultivationRealmLevel) >= 5) unlockedAchievements.humanRealmDominance = true;
    if (advancedRealmLevel >= 3 || Number(source.lifetimeHighestCultivationRealmLevel) >= 6) unlockedAchievements.refineTheVoid = true;
    if (advancedRealmLevel >= 6 || Number(source.lifetimeHighestCultivationRealmLevel) >= 9) unlockedAchievements.ascendImmortal = true;
    if (advancedRealmLevel >= 7 || Number(source.lifetimeHighestCultivationRealmLevel) >= 10) unlockedAchievements.goldenNature = true;
    if (advancedRealmLevel >= 8 || Number(source.lifetimeHighestCultivationRealmLevel) >= 11) unlockedAchievements.utmostPurity = true;
    if (advancedRealmLevel >= 9 || Number(source.lifetimeHighestCultivationRealmLevel) >= 12) unlockedAchievements.greatLuo = true;
    if (advancedRealmLevel >= 10 || Number(source.lifetimeHighestCultivationRealmLevel) >= 13) unlockedAchievements.selfSeveringSlash = true;
    if (advancedRealmLevel >= 10 || Number(source.lifetimeHighestCultivationRealmLevel) >= 13 || unlockedAchievements.selfSeveringSlash) unlockedAchievements.qiPathComplete = true;
    if (totalElapsedSeconds >= 600) unlockedAchievements.trainingUp = true;
    if ([powerBalance, statistic("highestPower", source.highestPower ?? 0),
        statistic("lifetimeHighestPower", source.lifetimeHighestPower ?? 0)].some(value=>reached(value, "1e100"))) unlockedAchievements.googol = true;
    config.scales.slice(2).forEach((scale, offset) => {
      const scaleIndex = offset + 2;
      if (highestScaleIndex >= scaleIndex) unlockedAchievements[`scale${scaleIndex}`] = true;
      if (reached(singleGain, full ? scale.powerLiteral : scale.power)) unlockedAchievements[`trueScale${scaleIndex}`] = true;
    });
    const achievementScaleIndex = config.scales.reduce((maximum, _scale, index) => (
      index >= 2 && unlockedAchievements[`scale${index}`] ? index : maximum
    ), unlockedAchievements.brick ? 1 : 0);
    // Do not clamp a purchase to today's cap. Qi and even the active system
    // can change after buying it. Validate the historical ceiling in the domain.
    const rockLevel = full ? (source.rockLevel === undefined ? 0 : Number(source.rockLevel))
      : Math.max(0, Math.floor(Number(source.rockLevel) || 0));
    if (!Number.isSafeInteger(rockLevel) || rockLevel < 0 ||
        rockLevel > config.rockBaseLevelCap + 20 + (20 * 3 + 50) * 1.5)
      throw Error("打岩等级无效");
    const activeChallenge = Object.prototype.hasOwnProperty.call(config.challenges, source.activeChallenge)
      ? source.activeChallenge
      : null;
    const migratedPermanentRootLevel = Math.max(0, Math.min(3, Math.floor(Number(
      source.permanentRootLevel ?? source.reincarnationLevel
    ) || 0)));
    const legacyChallengeClearedReincarnation = source.permanentRootLevel == null &&
      source.reincarnationEffectLevel === 0 &&
      (Number(source.reincarnationLevel) || 0) > 0;
    const migratedReincarnationLevel = legacyChallengeClearedReincarnation
      ? 0
      : Math.max(0, Math.min(3, Math.floor(Number(source.reincarnationLevel) || 0)));
    const joules = maxBN(ZERO, BN(source.joules));
    const treasureImprints = {
      tianNiPearl: normalizeTreasureCount(source.treasureImprints?.tianNiPearl),
      mysteriousGreenBottle: normalizeTreasureCount(source.treasureImprints?.mysteriousGreenBottle),
      fuBao: normalizeTreasureCount(source.treasureImprints?.fuBao),
      fitnessMembershipCard: normalizeTreasureCount(source.treasureImprints?.fitnessMembershipCard),
      xuTianDing: normalizeTreasureCount(source.treasureImprints?.xuTianDing),
      baLingChi: normalizeTreasureCount(source.treasureImprints?.baLingChi),
      wanYaoFan: normalizeTreasureCount(source.treasureImprints?.wanYaoFan),
      phantomHeavenMirror: normalizeTreasureCount(source.treasureImprints?.phantomHeavenMirror),
      mysticHeavenSacredTree: normalizeTreasureCount(source.treasureImprints?.mysticHeavenSacredTree),
      mysticHeavenSpiritSlayingSword: normalizeTreasureCount(source.treasureImprints?.mysticHeavenSpiritSlayingSword),
      fiveElementsTreasure: normalizeTreasureCount(source.treasureImprints?.fiveElementsTreasure),
      immortalCrystal: normalizeTreasureCount(source.treasureImprints?.immortalCrystal),
      yuanCrystal: normalizeTreasureCount(source.treasureImprints?.yuanCrystal),
      superLollipop: normalizeTreasureCount(source.treasureImprints?.superLollipop),
      skyCrystal: normalizeTreasureCount(source.treasureImprints?.skyCrystal),
      fiveSpiritStone: normalizeTreasureCount(source.treasureImprints?.fiveSpiritStone),
      cosmicFiber: normalizeTreasureCount(source.treasureImprints?.cosmicFiber),
      cosmicWill: normalizeTreasureCount(source.treasureImprints?.cosmicWill),
      ...Object.fromEntries(['emperorImprint','sacredBodyImprint','godBodyImprint','sourceStoneImprint'].map(k=>[k,normalizeTreasureCount(source.treasureImprints?.[k])])),
      willImprint: normalizeTreasureCount(source.treasureImprints?.willImprint),
      dragonEssence: normalizeTreasureCount(source.treasureImprints?.dragonEssence),
      phoenixEssence: normalizeTreasureCount(source.treasureImprints?.phoenixEssence),
      skyCrystalImprint: normalizeTreasureCount(source.treasureImprints?.skyCrystalImprint),
      moheImprint: normalizeTreasureCount(source.treasureImprints?.moheImprint),
      lawImprint: normalizeTreasureCount(source.treasureImprints?.lawImprint),
      originImprint: normalizeTreasureCount(source.treasureImprints?.originImprint)
    };
    // Keep serialized principals separate from tails, but use complete balances
    // for qualification and natural-treasure limits (including v49 bad principals).
    const inventoryForRules=WIS.Meta.TreasureLedger ? Object.fromEntries(Object.keys(treasureImprints).map(key=>[
      key,WIS.Meta.TreasureLedger.value(WIS.Meta.TreasureLedger.stock({meta:{treasures:treasureImprints,
        treasureStockResidual:source.treasureStockResidual}},key))])) : treasureImprints;
    const imprintedHeavenlyTreasureLevel = gt(inventoryForRules.wanYaoFan, ZERO)
      ? 3
      : gt(inventoryForRules.baLingChi, ZERO) ? 2 : gt(inventoryForRules.xuTianDing, ZERO) ? 1 : 0;
    const imprintedMysticHeavenlyTreasureLevel = gt(inventoryForRules.mysticHeavenSpiritSlayingSword, ZERO)
      ? 3
      : gt(inventoryForRules.mysticHeavenSacredTree, ZERO) ? 2 : gt(inventoryForRules.phantomHeavenMirror, ZERO) ? 1 : 0;
    const lifetimeHighestScaleIndex = Math.max(
      highestScaleIndex,
      Math.min(config.scales.length - 1, Math.floor(Number(source.lifetimeHighestScaleIndex) || 0))
    );
    const lifetimeHighestPower = greatest(
      power, source.highestPower, source.lifetimeHighestPower,
      config.scales[achievementScaleIndex].power
    );
    const ghostBackPurchased = source.ghostBackPurchased === true;
    return {
      joules,
      joulesGainResidual: BN(source.joulesGainResidual),
      joulesGainResidualTail: clone(source.joulesGainResidualTail || []),
      power,
      powerGainResidual: BN(source.powerGainResidual),
      powerGainResidualTail: clone(source.powerGainResidualTail || []),
      manaGainResidualTail: clone(source.manaGainResidualTail || []),
      manaGainResidual: qiRefiningUnlocked
        ? BN(source.manaGainResidual)
        : ZERO,
      immortalPowerGainResidualTail: clone(source.immortalPowerGainResidualTail || []),
      immortalPowerGainResidual: advancedRealmLevel >= config.immortalPower.unlockAdvancedRealmLevel
        ? BN(source.immortalPowerGainResidual)
        : ZERO,
      highestPower: maxBN(power, BN(source.highestPower)),
      lifetimeHighestJ: maxBN(joules, BN(source.lifetimeHighestJ)),
      lifetimeHighestPower,
      lifetimeHighestScaleIndex: Math.max(lifetimeHighestScaleIndex, achievementScaleIndex),
      lifetimeTotalJ: greatest(joules, source.lifetimeHighestJ, source.lifetimeTotalJ),
      lifetimeTotalPower: greatest(totalPower, lifetimeHighestPower, source.lifetimeTotalPower),
      lifetimeHighestMana: maxBN(mana, BN(source.lifetimeHighestMana)),
      lifetimeTotalMana: greatest(mana, source.lifetimeHighestMana, source.lifetimeTotalMana),
      lifetimeHighestImmortalPower: maxBN(immortalPower, BN(source.lifetimeHighestImmortalPower)),
      lifetimeTotalImmortalPower: greatest(
        immortalPower,
        source.lifetimeHighestImmortalPower,
        source.lifetimeTotalImmortalPower
      ),
      lifetimeHighestCultivationRealmLevel: Math.min(
        3 + config.realms.length,
        Math.max(currentCultivationRealmLevel, Math.floor(Number(source.lifetimeHighestCultivationRealmLevel) || 0))
      ),
      currentRebirthHighestJ: maxBN(joules, BN(source.currentRebirthHighestJ)),
      currentRebirthTotalJ: greatest(joules, source.currentRebirthHighestJ, source.currentRebirthTotalJ),
      currentRebirthHighestPower: greatest(power, source.highestPower, source.currentRebirthHighestPower),
      currentRebirthTotalPower: greatest(
        totalPower,
        source.currentRebirthHighestPower,
        source.currentRebirthTotalPower
      ),
      currentRebirthHighestScaleIndex: Math.max(
        highestScaleIndex,
        Math.min(config.scales.length - 1, Math.floor(Number(source.currentRebirthHighestScaleIndex) || 0))
      ),
      currentRebirthHighestMana: maxBN(mana, BN(source.currentRebirthHighestMana)),
      currentRebirthTotalMana: greatest(mana, source.currentRebirthHighestMana, source.currentRebirthTotalMana),
      currentRebirthHighestImmortalPower: maxBN(
        immortalPower,
        BN(source.currentRebirthHighestImmortalPower)
      ),
      currentRebirthTotalImmortalPower: greatest(
        immortalPower,
        source.currentRebirthHighestImmortalPower,
        source.currentRebirthTotalImmortalPower
      ),
      currentRebirthHighestCultivationRealmLevel: Math.min(
        3 + config.realms.length,
        Math.max(
          currentCultivationRealmLevel,
          Math.floor(Number(source.currentRebirthHighestCultivationRealmLevel) || 0)
        )
      ),
      immortalSelectionCount: Math.max(cultivationSystem === "仙道" ? 1 : 0, Math.floor(Number(source.immortalSelectionCount) || 0)),
      totalElapsedSeconds,
      reincarnationElapsedSeconds: Math.max(0, Number(source.reincarnationElapsedSeconds) || 0),
      currentScaleElapsedSeconds: Math.max(0, Number(source.currentScaleElapsedSeconds) || 0),
      totalPower,
      maxSinglePowerGain,
      brickUnlocked: highestScaleIndex >= 1,
      wallUnlocked: highestScaleIndex >= 2,
      highestScaleIndex,
      runningLevel: Math.max(0, Math.floor(migratedRunningLevel)),
      gymPurchased: source.gymPurchased === true,
      exercisePurchased: source.exercisePurchased === true,
      transcendentPurchased: source.transcendentPurchased === true,
      focusPurchased: source.focusPurchased === true,
      breathingMethodPurchased: source.breathingMethodPurchased === true,
      extremeExercisePurchased: source.extremeExercisePurchased === true,
      rockLevel, rockLevelAtReset: source.rockLevelAtReset === undefined ? 0 : source.rockLevelAtReset,
      waterPurchased: source.waterPurchased === true,
      ghostBrainPurchased: source.ghostBrainPurchased === true,
      naturalStrengthPurchased: source.naturalStrengthPurchased === true,
      mentalPowerPurchased: source.mentalPowerPurchased === true,
      lifePowerPurchased: source.lifePowerPurchased === true,
      myStylePurchased: source.myStylePurchased === true,
      intuitionPurchased: source.intuitionPurchased === true,
      sonicMovementPurchased: source.sonicMovementPurchased === true,
      carbonLimitPurchased: source.carbonLimitPurchased === true,
      killingIntentPurchased: source.killingIntentPurchased === true,
      rockStrikePurchased: source.rockStrikePurchased === true,
      highSpeedMetabolismPurchased: source.highSpeedMetabolismPurchased === true,
      enduranceEnhancementPurchased: source.enduranceEnhancementPurchased === true,
      bulletTimePurchased: source.bulletTimePurchased === true,
      dynamicFocusPurchased: source.dynamicFocusPurchased === true,
      superPerceptionPurchased: source.superPerceptionPurchased === true,
      invulnerablePurchased: source.invulnerablePurchased === true,
      regenerationPurchased: source.regenerationPurchased === true,
      superpowerPurchased: source.superpowerPurchased === true,
      superSpeedThinkingPurchased: source.superSpeedThinkingPurchased === true,
      mountainCollapsePurchased: source.mountainCollapsePurchased === true,
      mindDivisionLevel: Math.max(0, Math.min(3, Math.floor(Number(source.mindDivisionLevel) || 0))),
      hyperRegenerationPurchased: source.hyperRegenerationPurchased === true,
      superpowerEvolutionPurchased: source.superpowerEvolutionPurchased === true,
      earthSplitPurchased: source.earthSplitPurchased === true,
      godspeedPurchased: source.godspeedPurchased === true,
      subtlePurchased: source.subtlePurchased === true,
      mentalDomainPurchased: source.mentalDomainPurchased === true,
      skySplitPurchased: source.skySplitPurchased === true,
      biologicalQuantificationPurchased: source.biologicalQuantificationPurchased === true,
      ghostManTransformationPurchased: source.ghostManTransformationPurchased === true,
      destroyCountryPurchased: source.destroyCountryPurchased === true,
      humanGhostTransformationPurchased: source.humanGhostTransformationPurchased === true,
      killingIntentSubstancePurchased: source.killingIntentSubstancePurchased === true,
      energyCyclePurchased: source.energyCyclePurchased === true,
      mountainShatterPurchased: source.mountainShatterPurchased === true,
      bioenergyPurchased: source.bioenergyPurchased === true,
      elementalizationPurchased: source.elementalizationPurchased === true,
      killingIntentPerceptionPurchased: source.killingIntentPerceptionPurchased === true,
      killingIntentWavePurchased: source.killingIntentWavePurchased === true,
      ultimateIntentPurchased: source.ultimateIntentPurchased === true,
      brainDomainDevelopmentPurchased: source.brainDomainDevelopmentPurchased === true,
      continentSplitPurchased: source.continentSplitPurchased === true,
      continentCollapsePurchased: source.continentCollapsePurchased === true,
      waveEyePurchased: source.waveEyePurchased === true,
      elementalAwakeningPurchased: source.elementalAwakeningPurchased === true,
      moonfallPurchased: source.moonfallPurchased === true,
      flowStatePurchased: source.flowStatePurchased === true,
      selfhoodPurchased: source.selfhoodPurchased === true,
      freedomPurchased: source.freedomPurchased === true,
      chicxulubMeteoritePurchased: source.chicxulubMeteoritePurchased === true,
      planetWillPurchased: source.planetWillPurchased === true,
      starSpiritPurchased: source.starSpiritPurchased === true,
      starShatterPurchased: source.starShatterPurchased === true,
      spaceQuakePurchased: source.spaceQuakePurchased === true,
      selflessPurchased: source.selflessPurchased === true,
      supernaturalFirePurchased: source.supernaturalFirePurchased === true,
      fiveSpiritStonePurchased: source.fiveSpiritStonePurchased === true || source.treasureQualifications?.fiveSpiritStone === true || gt(inventoryForRules.fiveSpiritStone, ZERO),
      selfSuppressionPurchased: source.selfSuppressionPurchased === true,
      stellarFurnacePurchased: source.stellarFurnacePurchased === true,
      stellarTreasureSeekingPurchased: source.stellarTreasureSeekingPurchased === true,
      gravitationalCollapsePurchased: source.gravitationalCollapsePurchased === true,
      galacticReturnPurchased: source.galacticReturnPurchased === true,
      stellarSeaGiftPurchased: source.stellarSeaGiftPurchased === true,
      stellarResonancePurchased: source.stellarResonancePurchased === true,
      greatAttractorPurchased: source.greatAttractorPurchased === true,
      largeScaleAdaptationPurchased: source.largeScaleAdaptationPurchased === true,
      superclusterCollapsePurchased: source.superclusterCollapsePurchased === true,
      cosmicWebPurchased: source.cosmicWebPurchased === true,
      scaleUnificationPurchased: source.scaleUnificationPurchased === true,
      spacetimeFrameworkPurchased: source.spacetimeFrameworkPurchased === true,
      ghostBackPurchased,
      superLollipopRollProgress: Number.isFinite(Number(source.superLollipopRollProgress))
        ? Math.max(0, Number(source.superLollipopRollProgress)) % 1
        : 0,
      fiveSpiritStoneRollProgress: Number.isFinite(Number(source.fiveSpiritStoneRollProgress))
        ? Math.max(0, Number(source.fiveSpiritStoneRollProgress)) % 1
        : 0,
      ghostBackActive: ghostBackPurchased && source.ghostBackActive === true,
      cultivationSystem,
      mana,
      immortalPower,
      qiRefiningUnlocked,
      immortalLifeUnlocked: source.immortalLifeUnlocked === true,
      qiSpellLevel: Math.max(0, Math.min(3, Math.floor(Number(source.qiSpellLevel) || 0))),
      foundationUnlocked,
      goldenCoreUnlocked,
      advancedRealmLevel,
      currentQiLayer: Math.max(1, Math.floor(Number(source.currentQiLayer) || 1)),
      circulationUnlocked: source.circulationUnlocked === true,
      minorTechniqueUnlocked: source.minorTechniqueUnlocked === true,
      flyingEscapeUnlocked: source.flyingEscapeUnlocked === true,
      longevity800Level: Math.max(0, Math.min(4, Math.floor(Number(source.longevity800Level) || 0))),
      explorationProgress: maxBN(ZERO, BN(source.explorationProgress)),
      explorationProgressResidual: clone(source.explorationProgressResidual || []),
      explorationAttemptResidual: clone(source.explorationAttemptResidual || []),
      explorationRewards: normalizeExplorationRewards(source),
      explorationTotal: maxBN(ZERO, BN(source.explorationTotal ?? ZERO)),
      explorationTotalResidual: clone(source.explorationTotalResidual || []),
      explorationTotalIncomplete: source.explorationTotalIncomplete === true || source.explorationTotal === undefined,
      explorationTotalApproximate: source.explorationTotalApproximate === true,
      manaLiquefactionUnlocked: source.manaLiquefactionUnlocked === true,
      longevityLevel: Math.max(0, Math.min(2, Math.floor(Number(source.longevityLevel) || 0))),
      goldenCoreLongevityLevel: Math.max(0, Math.min(2, Math.floor(Number(source.goldenCoreLongevityLevel) || 0))),
      manaSolidificationUnlocked: source.manaSolidificationUnlocked === true,
      techniqueUnlocked: source.techniqueUnlocked === true,
      foundationSpellLevel: Math.max(0, Math.min(3, Math.floor(Number(source.foundationSpellLevel) || 0))),
      magicTreasureUnlocked: source.magicTreasureUnlocked === true,
      scatterRebuildLevel: Math.max(0, Math.min(3, Math.floor(Number(source.scatterRebuildLevel) || 0))),
      scatterRetentionLevel: Math.max(0, Math.min(3, Math.floor(Number(
        source.scatterRetentionLevel ?? source.scatterRebuildLevel
      ) || 0))),
      reincarnationLevel: migratedReincarnationLevel,
      permanentRootLevel: migratedPermanentRootLevel,
      reincarnationEffectLevel: Math.max(0, Math.min(3, Math.floor(Number(
        source.reincarnationEffectLevel ?? migratedReincarnationLevel
      ) || 0))),
      reincarnationManaJRewardLevel: Math.max(0, Math.min(3, Math.floor(Number(
        source.reincarnationManaJRewardLevel
        ?? ((Number(source.advancedRealmLevel) || 0) >= 1 ? migratedReincarnationLevel : 0)
      ) || 0))),
      materialControlUnlocked: source.materialControlUnlocked === true,
      divineSenseUnlocked: source.divineSenseUnlocked === true,
      greatCultivatorUnlocked: source.greatCultivatorUnlocked === true,
      secondNascentSoulUnlocked: source.secondNascentSoulUnlocked === true,
      naturalTreasureLevel: maxBN(ZERO, BN(source.naturalTreasureLevel ?? ZERO)).floor(),
      spiritWorldAscensionUnlocked: source.spiritWorldAscensionUnlocked === true,
      auraControlUnlocked: source.auraControlUnlocked === true,
      equalHeavenLongevityUnlocked: source.equalHeavenLongevityUnlocked === true,
      fiveElementsUnlocked: source.fiveElementsUnlocked === true,
      heavenlyTreasureLevel: Math.max(
        Math.max(0, Math.min(3, Number(source.treasureQualifications?.heavenlyTreasureLevel) || 0)),
        imprintedHeavenlyTreasureLevel,
        Math.max(0, Math.min(3, Math.floor(Number(source.heavenlyTreasureLevel) || 0)))
      ),
      abundantAuraUnlocked: source.abundantAuraUnlocked === true,
      brahmaDemonArtUnlocked: source.brahmaDemonArtUnlocked === true,
      trueSpiritTransformationLevel: Math.max(0, Math.min(5, Math.floor(
        Number(source.trueSpiritTransformationLevel) || (source.trueSpiritTransformationUnlocked === true ? 1 : 0)
      ))),
      silverTadpoleScriptUnlocked: source.silverTadpoleScriptUnlocked === true,
      voidRefiningToQiUnlocked: source.voidRefiningToQiUnlocked === true,
      immortalRealmDivineAbilityUnlocked: source.immortalRealmDivineAbilityUnlocked === true,
      spiritRefiningArtUnlocked: source.spiritRefiningArtUnlocked === true,
      perfectedTechniqueUnlocked: source.perfectedTechniqueUnlocked === true,
      heavenEarthAuraUnlocked: source.heavenEarthAuraUnlocked === true,
      divineAbilityMasteryUnlocked: source.divineAbilityMasteryUnlocked === true,
      dualInfantUnityUnlocked: source.dualInfantUnityUnlocked === true,
      auraIntoBodyUnlocked: source.auraIntoBodyUnlocked === true,
      externalIncarnationUnlocked: source.externalIncarnationUnlocked === true,
      demonRealmJourneyUnlocked: source.demonRealmJourneyUnlocked === true,
      returnToOriginUnlocked: source.returnToOriginUnlocked === true,
      natalMagicTreasureUnlocked: source.natalMagicTreasureUnlocked === true,
      perfectedTechniqueCompletionUnlocked: source.perfectedTechniqueCompletionUnlocked === true,
      roamSpiritWorldUnlocked: source.roamSpiritWorldUnlocked === true,
      descendRealmUnlocked: source.descendRealmUnlocked === true,
      mysticHeavenlyTreasureLevel: Math.max(
        Math.max(0, Math.min(3, Number(source.treasureQualifications?.mysticHeavenlyTreasureLevel) || 0)),
        imprintedMysticHeavenlyTreasureLevel,
        Math.max(0, Math.min(3, Math.floor(Number(source.mysticHeavenlyTreasureLevel) || 0)))
      ),
      nascentSoulCompletionUnlocked: source.nascentSoulCompletionUnlocked === true,
      spiritTravelVoidUnlocked: source.spiritTravelVoidUnlocked === true,
      goldenSealScriptUnlocked: source.goldenSealScriptUnlocked === true,
      immortalSpiritPowerUnlocked: advancedRealmLevel >= config.immortalPower.unlockAdvancedRealmLevel,
      undyingPrimordialSpiritUnlocked: source.undyingPrimordialSpiritUnlocked === true,
      immortalApertureLevel: Math.max(0, Math.min(
        source.ultimateImmortalApertureUnlocked === true
          ? config.immortalPower.immortalAperture.cap
          : config.immortalPower.immortalAperture.ultimateRuleStartLevel,
        Math.floor(Number(source.immortalApertureLevel) || 0)
      )),
      xuanImmortalBodyUnlocked: source.xuanImmortalBodyUnlocked === true,
      lawUnlocked: source.lawUnlocked === true,
      immortalApertureIIUnlocked: source.immortalApertureIIUnlocked === true,
      spiritDomainUnlocked: source.spiritDomainUnlocked === true,
      threadsOfLawUnlocked: source.threadsOfLawUnlocked === true,
      immortalApertureIIIUnlocked: source.immortalApertureIIIUnlocked === true,
      spiritCaptureReturnUnlocked: source.spiritCaptureReturnUnlocked === true,
      indestructibleDharmaBodyUnlocked: source.indestructibleDharmaBodyUnlocked === true,
      immortalApertureIVUnlocked: source.immortalApertureIVUnlocked === true,
      fiveElementsTreasureUnlocked: source.fiveElementsTreasureUnlocked === true || source.treasureQualifications?.fiveElementsTreasure === true || gt(inventoryForRules.fiveElementsTreasure, ZERO),
      lawAffinityUnlocked: source.lawAffinityUnlocked === true,
      flawlessJadeBodyUnlocked: source.flawlessJadeBodyUnlocked === true,
      spiritDomainWorldTransformationUnlocked: source.spiritDomainWorldTransformationUnlocked === true,
      immortalApertureVUnlocked: source.immortalApertureVUnlocked === true,
      immortalApertureVIUnlocked: source.immortalApertureVIUnlocked === true,
      immortalApertureVIIUnlocked: source.immortalApertureVIIUnlocked === true,
      soulQualitativeChangeUnlocked: source.soulQualitativeChangeUnlocked === true,
      trinityUnlocked: source.trinityUnlocked === true,
      unityWithDaoUnlocked: source.unityWithDaoUnlocked === true,
      lawOriginUnlocked: source.lawOriginUnlocked === true,
      lawCrystalFilamentUnlocked: source.lawCrystalFilamentUnlocked === true,
      severThreeCorpsesUnlocked: source.severThreeCorpsesUnlocked === true,
      ultimateImmortalApertureUnlocked: source.ultimateImmortalApertureUnlocked === true,
      daoLawUnityUnlocked: source.daoLawUnityUnlocked === true,
      daoDomainUnlocked: source.daoDomainUnlocked === true,
      daoPowerUnlocked: source.daoPowerUnlocked === true,
      daoTimeLawUnlocked: source.daoTimeLawUnlocked === true,
      daoAssimilationUnlocked: source.daoAssimilationUnlocked === true,
      fiveElementsTreasureRollProgress: Number.isFinite(Number(source.fiveElementsTreasureRollProgress))
        ? Math.max(0, Number(source.fiveElementsTreasureRollProgress)) % 1
        : 0,
      immortalCrystalRollProgress: Number.isFinite(Number(source.immortalCrystalRollProgress))
        ? Math.max(0, Number(source.immortalCrystalRollProgress)) % 1
        : 0,
      minorTribulationExplorationLoad: advancedRealmLevel >= 6
        ? ZERO
        : savedMinorTribulationExplorationLoad,
      symbolicPowerMilestones: {
        graham64: source.symbolicPowerMilestones?.graham64 === true,
        tree3: source.symbolicPowerMilestones?.tree3 === true,
        infiniteBox: source.symbolicPowerMilestones?.infiniteBox === true
      },
      activeChallenge,
      discardedElapsedSeconds: (()=>{const n=source.discardedElapsedSeconds??0;if(!Number.isFinite(n)||n<0)throw Error("挑战舍弃时间无效");return activeChallenge?n:0;})(),
      activeChallengeElapsedSeconds: activeChallenge
        ? Math.max(0, activeChallenge === "longevity"
          ? Math.min(config.challenges.longevity.timeToLimitSeconds, Number(source.activeChallengeElapsedSeconds) || 0)
          : Number(source.activeChallengeElapsedSeconds) || 0)
        : 0,
      challengeCompletions: Object.fromEntries(Object.entries(config.challenges).filter(([key,challenge]) => !challenge.sparseCompletion || Number(source.challengeCompletions?.[key])>0).map(([key, challenge]) => [
        key,
        Math.max(0, Math.min(challenge.maxCompletions, Math.floor(Number(source.challengeCompletions?.[key]) || 0)))
      ])),
      bestQiLayer: Math.max(0, Math.floor(Number(source.bestQiLayer) || 0)),
      threeCorpseChallengesUnlocked: source.threeCorpseChallengesUnlocked === true ||
        ["severEvilCorpse", "severGoodCorpse", "severSelfCorpse"].some((key) =>
          (Number(source.challengeCompletions?.[key]) || 0) > 0
        ),
      unlockedAchievements,
      treasureImprints,
      ...savedTreasureProgress(source, Object.keys(treasureImprints)),
      ...(WIS.Core.Config.saveVersion>=75?{closedBatchModel:source.closedBatchModel===2?2:1,treasureBatch:clone(source.treasureBatch||{}),closedBatchMigration:clone(source.closedBatchMigration||null)}:{}),
      treasureStockResidual: clone(source.treasureStockResidual || {}),
      treasureProgressFinite: clone(source.treasureProgressFinite || {}),
      treasureCredits: clone(source.treasureCredits || {}),
      treasureProgressPending: clone(source.treasureProgressPending || {}),
      treasureProgressStatus: clone(source.treasureProgressStatus || {}),
      treasureDiagnostics: normalizeTreasureDiagnostics(source.treasureDiagnostics),
      treasureQualifications: source.treasureQualifications && typeof source.treasureQualifications === "object" ? clone(source.treasureQualifications) : {},
      treasureProgressVersion: source.treasureProgressVersion === 1 ? 1 : 0,
      hideUnlockedAchievements: source.hideUnlockedAchievements === true,
      hideCompletedChallenges: source.hideCompletedChallenges === true,
      hideUnlockedUpgrades: source.hideUnlockedUpgrades === true,
      hideUnlockedInfinityUpgrades: source.hideUnlockedInfinityUpgrades === true,
      hideUnlockedImmortalAbilities: source.hideUnlockedImmortalAbilities === true,
      hideUnlockedImmortalRealms: source.hideUnlockedImmortalRealms === true,
      hideMaxedMartialAbilities: source.hideMaxedMartialAbilities === true,
      // The retired player toggle no longer disables the standard settlement path.
      offlineFastForwardEnabled: true,
      ...fixedOfflinePreferences,
      askOfflineReward: source.askOfflineReward === true,
      buttonConfirmationEnabled: source.buttonConfirmationEnabled === true,
      challengeConfirmationEnabled: source.challengeConfirmationEnabled !== false,
      disableAutoOnCultivationReset: source.disableAutoOnCultivationReset !== false,
      martialAbilityAutomationEnabled: source.martialAbilityAutomationEnabled !== false,
      immortalAbilityAutomationEnabled: source.immortalAbilityAutomationEnabled !== false,
      immortalRealmAutomationEnabled: source.immortalRealmAutomationEnabled !== false,
      scaleUpgradeAutomationEnabled: source.scaleUpgradeAutomationEnabled !== false,
      scaleActionAutomationEnabled: source.scaleActionAutomationEnabled !== false,
      scaleFitnessAutomationEnabled: (source.scaleFitnessAutomationEnabled ?? source.scaleActionAutomationEnabled) !== false,
      scaleRockAutomationEnabled: (source.scaleRockAutomationEnabled ?? source.scaleActionAutomationEnabled) !== false,
      highMultiverseAutomationEnabled: source.highMultiverseAutomationEnabled !== false,
      fractalAutomationEnabled: source.fractalAutomationEnabled !== false,
      treeUpgradeAutomationEnabled: source.treeUpgradeAutomationEnabled !== false,
      treeSuperAutomationEnabled: source.treeSuperAutomationEnabled === true,
      treeSuperAutomationMultiplier: treeSuperAutomationMultiplier(source.treeSuperAutomationMultiplier),
      cultivationAutomationTarget: cultivationAutomationTarget(source.cultivationAutomationTarget),
      theme: source.theme === "dark" ? "dark" : "light",
      timeLedger: normalizeTimeLedger(source.timeLedger),
      compensation: WIS.Simulation.Compensation.normalize(source.compensation),
      randomState: (Number(source.randomState ?? source.lastUpdateAt) >>> 0) || 0x6d2b79f5,
      lastUpdateAt: Number.isFinite(Number(source.lastUpdateAt)) && Number(source.lastUpdateAt) > 0
        ? Number(source.lastUpdateAt)
        : Date.now()
    };
  }

  const fieldGroups = Object.freeze({
    "core.resources": ["joules", "joulesGainResidual", "joulesGainResidualTail", "power", "powerGainResidual", "powerGainResidualTail"],
    "core.runtime": ["totalElapsedSeconds", "reincarnationElapsedSeconds", "currentScaleElapsedSeconds", "lastUpdateAt", "randomState", "timeLedger", "compensation"],
    "core.preferences": [
      "hideUnlockedAchievements", "hideCompletedChallenges", "hideUnlockedUpgrades", "hideUnlockedInfinityUpgrades", "hideUnlockedImmortalAbilities", "hideUnlockedImmortalRealms", "hideMaxedMartialAbilities", "martialAbilityAutomationEnabled", "immortalAbilityAutomationEnabled", "immortalRealmAutomationEnabled",
      "scaleUpgradeAutomationEnabled", "scaleActionAutomationEnabled", "scaleFitnessAutomationEnabled", "scaleRockAutomationEnabled", "highMultiverseAutomationEnabled", "fractalAutomationEnabled", "treeUpgradeAutomationEnabled", "treeSuperAutomationEnabled", "treeSuperAutomationMultiplier", "cultivationAutomationTarget", "theme", "offlineFastForwardEnabled", "autoCloseOfflineDialogEnabled", ...(config.saveVersion>=75?["offlineRewardMode","convertFailedOffline"]:[]), "buttonConfirmationEnabled", "challengeConfirmationEnabled", "disableAutoOnCultivationReset", "askOfflineReward"
    ],
    "powerSystem.systems.scale.progress": ["highestPower", "totalPower", "maxSinglePowerGain", "brickUnlocked", "wallUnlocked", "highestScaleIndex", "superLollipopRollProgress", "fiveSpiritStoneRollProgress"],
    "powerSystem.systems.scale.actions": ["runningLevel", "rockLevel", "rockLevelAtReset", "ghostBackActive"],
    "powerSystem.systems.scale.upgrades": [
      "gymPurchased", "exercisePurchased", "transcendentPurchased", "focusPurchased", "breathingMethodPurchased",
      "extremeExercisePurchased", "waterPurchased", "ghostBrainPurchased", "naturalStrengthPurchased",
      "mentalPowerPurchased", "lifePowerPurchased", "myStylePurchased", "intuitionPurchased",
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
      "ghostBackPurchased"
    ],
    "cultivation.systems.immortal.resources": [
      "mana", "manaGainResidual", "manaGainResidualTail", "immortalPower", "immortalPowerGainResidual", "immortalPowerGainResidualTail"
    ],
    "cultivation.systems.immortal.progress": [
      "qiRefiningUnlocked", "foundationUnlocked", "goldenCoreUnlocked", "advancedRealmLevel", "currentQiLayer", "explorationProgress",
      "explorationProgressResidual", "explorationAttemptResidual", "explorationRewards",
      "minorTribulationExplorationLoad", "fiveElementsTreasureRollProgress", "immortalCrystalRollProgress"
    ],
    "cultivation.systems.immortal.abilities": [
      "immortalLifeUnlocked", "qiSpellLevel", "circulationUnlocked", "minorTechniqueUnlocked", "flyingEscapeUnlocked",
      "longevity800Level", "manaLiquefactionUnlocked", "longevityLevel", "goldenCoreLongevityLevel",
      "manaSolidificationUnlocked", "techniqueUnlocked", "foundationSpellLevel", "magicTreasureUnlocked",
      "materialControlUnlocked", "divineSenseUnlocked", "greatCultivatorUnlocked", "secondNascentSoulUnlocked",
      "naturalTreasureLevel", "spiritWorldAscensionUnlocked", "auraControlUnlocked", "equalHeavenLongevityUnlocked",
      "fiveElementsUnlocked", "heavenlyTreasureLevel", "abundantAuraUnlocked", "brahmaDemonArtUnlocked",
      "trueSpiritTransformationLevel", "silverTadpoleScriptUnlocked", "voidRefiningToQiUnlocked",
      "immortalRealmDivineAbilityUnlocked", "spiritRefiningArtUnlocked", "perfectedTechniqueUnlocked",
      "heavenEarthAuraUnlocked", "divineAbilityMasteryUnlocked", "dualInfantUnityUnlocked", "auraIntoBodyUnlocked",
      "externalIncarnationUnlocked", "demonRealmJourneyUnlocked", "returnToOriginUnlocked",
      "natalMagicTreasureUnlocked", "perfectedTechniqueCompletionUnlocked", "roamSpiritWorldUnlocked",
      "descendRealmUnlocked", "mysticHeavenlyTreasureLevel", "nascentSoulCompletionUnlocked",
      "spiritTravelVoidUnlocked", "goldenSealScriptUnlocked", "immortalSpiritPowerUnlocked",
      "undyingPrimordialSpiritUnlocked", "immortalApertureLevel", "xuanImmortalBodyUnlocked", "lawUnlocked",
      "immortalApertureIIUnlocked", "spiritDomainUnlocked", "threadsOfLawUnlocked",
      "immortalApertureIIIUnlocked", "spiritCaptureReturnUnlocked", "indestructibleDharmaBodyUnlocked",
      "immortalApertureIVUnlocked", "fiveElementsTreasureUnlocked", "lawAffinityUnlocked",
      "flawlessJadeBodyUnlocked", "spiritDomainWorldTransformationUnlocked", "immortalApertureVUnlocked",
      "immortalApertureVIUnlocked", "immortalApertureVIIUnlocked", "soulQualitativeChangeUnlocked",
      "trinityUnlocked", "unityWithDaoUnlocked", "lawOriginUnlocked", "lawCrystalFilamentUnlocked",
      "severThreeCorpsesUnlocked", "ultimateImmortalApertureUnlocked",
      "daoLawUnityUnlocked", "daoDomainUnlocked", "daoPowerUnlocked",
      "daoTimeLawUnlocked", "daoAssimilationUnlocked"
    ],
    "cultivation.systems.immortal.persistent": [
      "scatterRebuildLevel", "scatterRetentionLevel", "reincarnationLevel", "permanentRootLevel",
      "reincarnationEffectLevel", "reincarnationManaJRewardLevel"
    ],
    "meta.statistics": [
      "explorationTotal", "explorationTotalResidual", "explorationTotalIncomplete", "explorationTotalApproximate",
      "lifetimeHighestJ", "lifetimeHighestPower", "lifetimeHighestScaleIndex", "lifetimeTotalJ",
      "lifetimeTotalPower", "lifetimeHighestMana", "lifetimeTotalMana", "lifetimeHighestImmortalPower",
      "lifetimeTotalImmortalPower", "lifetimeHighestCultivationRealmLevel", "immortalSelectionCount",
      "currentRebirthHighestJ", "currentRebirthTotalJ", "currentRebirthHighestPower",
      "currentRebirthTotalPower", "currentRebirthHighestScaleIndex", "currentRebirthHighestMana",
      "currentRebirthTotalMana", "currentRebirthHighestImmortalPower",
      "currentRebirthTotalImmortalPower", "currentRebirthHighestCultivationRealmLevel"
    ],
    "meta.challenges": ["activeChallenge", "activeChallengeElapsedSeconds", "discardedElapsedSeconds", "challengeCompletions", "threeCorpseChallengesUnlocked", "bestQiLayer"],
    "meta": ["closedBatchModel", "treasureBatch", "closedBatchMigration", "unlockedAchievements", "treasureImprints", "symbolicPowerMilestones", "treasureProgress", "treasureProgressResidual", "treasureStockResidual", "treasureProgressResidualTail", "treasureCredits", "treasureProgressFinite", "treasureProgressPending", "treasureProgressStatus", "treasureDiagnostics", "treasureQualifications", "treasureProgressVersion"]
  });

  const fieldPaths = new Map();
  Object.entries(fieldGroups).forEach(([path, keys]) => keys.forEach((key) => fieldPaths.set(key, `${path}.${key}`)));
  fieldPaths.set("unlockedAchievements", "meta.achievements");
  fieldPaths.set("treasureImprints", "meta.treasures");
  fieldPaths.set("symbolicPowerMilestones", "meta.milestones");

  const statisticKeys=Object.freeze(['highestPower','totalPower','maxSinglePowerGain',
    ...fieldGroups['meta.statistics'].filter(k=>/^(?:lifetime|currentRebirth)(?:Highest|Total)(?:J|Power|Mana|ImmortalPower)$/.test(k))]);
  const statisticKeySet=new Set(statisticKeys);
  function normalizeStatisticAmounts(state,raw,tails=raw?.statisticAmountTails){return normalizationTask('statistics',[state,raw,tails],()=>normalizeStatisticAmountsSteps(state,raw,tails));}
  function* normalizeStatisticAmountsSteps(state,raw,tails){
    const A=WIS.Core.Amount;if(!A?.enabled())return;
    if(raw?.core)tails=raw.meta?.statistics?.amountTails;
    if(tails!=null&&(!isRecord(tails)||Object.keys(tails).some(k=>!statisticKeySet.has(k))))throw Error('Statistic amount tails invalid');
    const entries=new Map(),source=k=>raw?.core?fieldPaths.get(k).split('.').reduce((v,k)=>v?.[k],raw):raw?.[k];
    for(const key of statisticKeys){const head=source(key),tail=tails?.[key]??[];const value=yield ()=>A.fromParts(head??0,tail);
      entries.set(key,value);
    }
    const greater=(key,value)=>{if(A.compare(value,entries.get(key))>0)entries.set(key,value);};
    const stock=(key)=>{const c=['joules','power'].includes(key)?state.core.resources:state.cultivation.systems.immortal.resources;return A.fromParts(c[key],[c[key+'GainResidual']??0,...(c[key+'GainResidualTail']??[])]);};
    // Rebuild historical lower bounds from the complete source amounts.
    // A rounded stock or statistic must never promote a negative tail to zero.
    const achievedScale = config.scales.reduce((highest,_scale,index)=>
      (index === 1 ? state.unlockedAchievements.brick : index >= 2 && state.unlockedAchievements['scale'+index])
        ? index : highest,0);
    if (achievedScale) {
      const threshold = config.scales[achievedScale];
      const lowerBound = state.challengeCompletions?.blackHole
        ? WIS.Meta.Challenges.blackHoleRewardRequirement(state,achievedScale,threshold.power)
        : threshold.powerLiteral;
      yield ()=>greater('lifetimeHighestPower',lowerBound);
    }
    yield ()=>greater('highestPower',stock('power'));yield ()=>greater('totalPower',stock('power'));
    for(const [suffix,key]of [['J','joules'],['Power','power'],['Mana','mana'],['ImmortalPower','immortalPower']]){
      for(const prefix of ['lifetime','currentRebirth']){
        const highest=prefix+'Highest'+suffix,total=prefix+'Total'+suffix;yield ()=>greater(highest,stock(key));
        if(suffix==='Power'){yield ()=>greater(highest,entries.get('highestPower'));yield ()=>greater(total,entries.get('totalPower'));}
        yield ()=>greater(total,entries.get(highest));
      }
    }
    // Online statistics retain compacted peaks. A total can lose more
    // low digits than its peak when packed separately, so reconcile the
    // actual retained values before exporting either one.
    let changed=false;
    for(const [key,value]of entries){
      // A peak is already a historical lower bound. Repacking it again on
      // load can lose the stock floor or change a receipt after spending.
      if(key==='highestPower'||key.includes('Highest'))continue;
      const packed=yield ()=>A.compact(value);
      if(packed.compacted){entries.set(key,packed.value);changed=true;}
    }
    if(changed){
      yield ()=>greater('totalPower',stock('power'));
      for(const prefix of ['lifetime','currentRebirth']){
        yield ()=>greater(prefix+'HighestPower',entries.get('highestPower'));
        yield ()=>greater(prefix+'TotalPower',entries.get('totalPower'));
        for(const suffix of ['J','Power','Mana','ImmortalPower'])
          yield ()=>greater(prefix+'Total'+suffix,entries.get(prefix+'Highest'+suffix));
      }
    }
    const normalized={};
    for(const [key,value]of entries){
      const serialized=yield ()=>A.serialize(value);
      if(serialized.main.startsWith('ee')||serialized.main.startsWith('(e^')){
        const parts=A.fieldParts(value,key);
        state[key]=parts[key];
        if(parts[key+'Residual'].length)normalized[key]=parts[key+'Residual'];
      }else{
        state[key]=BN(serialized.main);
        if(serialized.tail.length)normalized[key]=serialized.tail.slice();
      }
    }
    state.meta.statistics.amountTails=normalized;
    const originalStats=raw?.core?raw.meta?.statistics:raw,sourceStats=originalStats&&(originalStats.explorationTotal!=null||originalStats.explorationTotalResidual!=null)?originalStats:state.meta.statistics;
    const exploration=yield ()=>A.compact(A.field(sourceStats,'explorationTotal')); Object.assign(state.meta.statistics,A.fieldParts(exploration.value,'explorationTotal'));
    if(exploration.compacted)state.explorationTotalApproximate=true;
  }

  const trackedScaleUpgradeKeys = Object.freeze([
    "gymPurchased", "exercisePurchased", "focusPurchased", "transcendentPurchased", "breathingMethodPurchased",
    "extremeExercisePurchased", "naturalStrengthPurchased", "waterPurchased", "ghostBrainPurchased",
    "mentalPowerPurchased", "lifePowerPurchased", "myStylePurchased", "intuitionPurchased",
    "sonicMovementPurchased", "carbonLimitPurchased", "killingIntentPurchased", "rockStrikePurchased",
    "highSpeedMetabolismPurchased", "enduranceEnhancementPurchased", "bulletTimePurchased",
    "dynamicFocusPurchased", "superPerceptionPurchased", "invulnerablePurchased", "regenerationPurchased",
    "superpowerPurchased", "superSpeedThinkingPurchased", "mountainCollapsePurchased", "mindDivisionLevel",
    "hyperRegenerationPurchased", "mentalDomainPurchased", "earthSplitPurchased", "godspeedPurchased",
    "superpowerEvolutionPurchased", "subtlePurchased", "skySplitPurchased", "biologicalQuantificationPurchased",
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
    "ghostBackPurchased"
  ]);
  const trackedImmortalAbilityKeys = Object.freeze([
    "qiSpellLevel", "immortalLifeUnlocked", "longevityLevel", "foundationSpellLevel", "circulationUnlocked",
    "manaLiquefactionUnlocked", "techniqueUnlocked", "goldenCoreLongevityLevel", "manaSolidificationUnlocked",
    "minorTechniqueUnlocked", "magicTreasureUnlocked", "materialControlUnlocked", "flyingEscapeUnlocked",
    "longevity800Level", "divineSenseUnlocked", "greatCultivatorUnlocked", "secondNascentSoulUnlocked",
    "spiritWorldAscensionUnlocked", "auraControlUnlocked", "equalHeavenLongevityUnlocked", "fiveElementsUnlocked",
    "abundantAuraUnlocked", "heavenlyTreasureLevel", "brahmaDemonArtUnlocked",
    "trueSpiritTransformationLevel", "silverTadpoleScriptUnlocked", "voidRefiningToQiUnlocked",
    "immortalRealmDivineAbilityUnlocked", "spiritRefiningArtUnlocked", "perfectedTechniqueUnlocked",
    "heavenEarthAuraUnlocked", "divineAbilityMasteryUnlocked", "dualInfantUnityUnlocked", "auraIntoBodyUnlocked",
    "externalIncarnationUnlocked", "demonRealmJourneyUnlocked", "returnToOriginUnlocked",
    "natalMagicTreasureUnlocked", "perfectedTechniqueCompletionUnlocked", "roamSpiritWorldUnlocked",
    "descendRealmUnlocked", "mysticHeavenlyTreasureLevel", "nascentSoulCompletionUnlocked",
    "spiritTravelVoidUnlocked", "goldenSealScriptUnlocked", "immortalSpiritPowerUnlocked",
    "undyingPrimordialSpiritUnlocked", "immortalApertureLevel", "xuanImmortalBodyUnlocked", "lawUnlocked",
    "immortalApertureIIUnlocked", "spiritDomainUnlocked", "threadsOfLawUnlocked",
    "immortalApertureIIIUnlocked", "spiritCaptureReturnUnlocked", "indestructibleDharmaBodyUnlocked",
    "immortalApertureIVUnlocked", "fiveElementsTreasureUnlocked", "lawAffinityUnlocked",
    "flawlessJadeBodyUnlocked", "spiritDomainWorldTransformationUnlocked", "immortalApertureVUnlocked",
    "immortalApertureVIUnlocked", "immortalApertureVIIUnlocked", "soulQualitativeChangeUnlocked",
    "trinityUnlocked", "unityWithDaoUnlocked", "lawOriginUnlocked", "lawCrystalFilamentUnlocked",
    "severThreeCorpsesUnlocked", "ultimateImmortalApertureUnlocked"
  ]);

  function clone(value,shareNumeric=false) {
    if (value === null || typeof value !== "object") return value;
    if (isDecimal(value)) return BN(value);
    if(shareNumeric&&(WIS.Core.FiniteProgress?.isCanonical(value)||WIS.Core.Amount?.isCanonicalTail?.(value)))return value;
    if (Array.isArray(value)) return value.map(item=>clone(item,shareNumeric));
    const result = {};
    for (const key of Object.keys(value)) {
      const entry = clone(value[key],shareNumeric);
      // Preserve Object.fromEntries' own-data-property behavior for this name.
      if (key === "__proto__") Object.defineProperty(result,key,{value:entry,writable:true,enumerable:true,configurable:true});
      else result[key] = entry;
    }
    return result;
  }

  function isRecord(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value) && !isDecimal(value);
  }

  // Compile only the known container shape of a fresh domain. This calls the
  // flat constructor, not normalizeDomain, and never reads or installs a live
  // candidate. Unknown extension fields are deliberately outside this schema.
  function validateMainResourceWords(input) {
    const B=WIS.Core.BigNum,domain=input?.core?.resources;
    const contexts=domain?[[domain,"core.resources",["joules","power"]],
      [input.cultivation?.systems?.immortal?.resources,"cultivation.systems.immortal.resources",["mana","immortalPower"]]]:
      [[input,"",["joules","power","mana","immortalPower"]]];
    for(const [container,path,keys] of contexts)if(container)for(const key of keys)for(const suffix of ["","GainResidual"]) {
      const field=key+suffix,value=container[field];if(value==null)continue;
      const parsed=B.parseFinite(value);
      if(!parsed || suffix===""&&parsed.lt(0))throw Object.assign(Error("存档资源含非法数值："+field),{code:"SAVE_RESOURCE",path:(path?path+".":"")+field});
    }
  }
  const nullableContainers=new Set(["core.runtime.timeLedger","core.runtime.timeLedger.pendingContinuousTime","core.runtime.compensation",
    "cultivation.systems.immortal.progress.explorationRewards","cultivation.systems.immortal.xiuzhen.shengProgress",
    "meta.infinity.silverSeaProgress","meta.highMultiverse.highest","meta.bigNumbers.tree"]);
  let containerShapes = null;
  function knownContainerShapes() {
    if(containerShapes)return containerShapes;
    return normalizationTask('container-shape',[],knownContainerShapeSteps);
  }
  function* knownContainerShapeSteps(){
    const rows=[];
    function visit(value,parts) {
      if(Array.isArray(value)) {
        rows.push({parts,kind:"array"});
        value.forEach((child,index)=>{if(isRecord(child)||Array.isArray(child))visit(child,[...parts,String(index)]);});
      } else if(isRecord(value)) {
        rows.push({parts,kind:"record"});
        for(const [key,child] of Object.entries(value))visit(child,[...parts,key]);
      }
    }
    const flat=yield ()=>freshFlat(),domain=yield ()=>fromFlat(flat);
    visit(toSerializable(domain),[]);
    containerShapes=rows;return rows;
  }
  function validateContainerShapes(input) {const steps=()=>validateContainerShapeSteps(input);return isSealedLoadInput(input)?normalizationTask('validate-container',[input],steps):drainNormalizationSteps(steps);}
  function* validateContainerShapeSteps(input) {
    if (!isRecord(input)) throw Object.assign(Error("存档根容器无效"), {code:"SAVE_SHAPE",path:""});
    const shapes=yield ()=>knownContainerShapes();
    for(const {parts,kind} of shapes) {
      let value=input;
      for(const key of parts){value=value?.[key];if(value===undefined)break;}
      const path=parts.join("."),progress=input.cultivation?.systems?.immortal?.progress?.explorationRewards;
      // The legacy v0/v1 ledger uses arrays; v2 stores a finite natural point
      // and a represented scalar seize remainder. Both are valid save formats.
      let valid=kind==="array"?Array.isArray(value):isRecord(value);
      if(progress?.version===2 && path==="cultivation.systems.immortal.progress.explorationRewards.natural")valid=isRecord(value);
      if(progress?.version===2 && path==="cultivation.systems.immortal.progress.explorationRewards.seize") {
        const parsed=WIS.Core.BigNum.parseFinite(value);valid=!!parsed&&parsed.gte(0);
      }
      if(value===null && nullableContainers.has(path))continue;
      if(value!==undefined && !valid)throw Object.assign(Error("存档容器无效："+path),{code:"SAVE_SHAPE",path});
    }
    yield ()=>validateMainResourceWords(input);
    const points=input.meta?.treasureProgressFinite;
    for(const key of WIS.Meta.Treasures?.keys || [])if(points?.[key]!=null)yield ()=>WIS.Core.FiniteProgress.validate(points[key]);
    return input;
  }

  function mergeKnown(target, source) {
    if (!isRecord(source)) return clone(source);
    const result = isRecord(target) ? clone(target) : {};
    Object.entries(source).forEach(([key, value]) => {
      result[key] = isRecord(value) ? mergeKnown(result[key], value) : clone(value);
    });
    return result;
  }

  // Compile the immutable compatibility paths once. Read the current domain
  // branches on every access: resets may replace any of these objects.
  const legacyPaths = new Map([...fieldPaths].map(([key, path]) => {
    const keys = path.split(".");
    const [a, b, c, d, e, f] = keys;
    const readers = {
      2: (root) => root?.[a]?.[b],
      3: (root) => root?.[a]?.[b]?.[c],
      4: (root) => root?.[a]?.[b]?.[c]?.[d],
      5: (root) => root?.[a]?.[b]?.[c]?.[d]?.[e],
      6: (root) => root?.[a]?.[b]?.[c]?.[d]?.[e]?.[f]
    };
    const read = readers[keys.length] || ((root) => {
      for (const part of keys) root = root?.[part];
      return root;
    });
    const write = (root, value) => {
      for (let index = 0; index < keys.length - 1; index += 1) root = (root[keys[index]] || (root[keys[index]] = {}));
      root[keys[keys.length - 1]] = value;
    };
    return [key, { read, write }];
  }));

  function emptyDomain() {
    return {
      core: { resources: {}, runtime: {}, preferences: {} },
      powerSystem: { active: "scale", systems: { scale: { progress: {}, actions: {}, upgrades: {}, history: { manualUpgrades: {} } } } },
      cultivation: { active: null, systems: { immortal: { resources: {}, progress: {}, abilities: {}, persistent: {}, history: { manualAbilities: {}, manualRealmLevel: 0 } } } },
      meta: { achievements: {}, treasures: {}, milestones: {}, statistics: {}, challenges: {}, infinity: WIS.Meta.Infinity.fresh(), highMultiverse: WIS.Meta.HighMultiverse.fresh() }
    };
  }

  // Shared descriptors have no captured state. Each receiver resolves its
  // current branches, so restored/reset domains cannot alias another world.
  const legacyDescriptors = Object.fromEntries([...legacyPaths].filter(([key]) => key !== "treasureImprints")
    .map(([key,{read,write}]) => [key,{configurable:true,enumerable:false,
      get(){return read(this);},set(value){write(this,value);}}]));
  for (const key of ["xianForce", "yuanForce", "nieForce", "universeCoefficient"]) legacyDescriptors[key] = {
    configurable:true,enumerable:false,get(){return WIS.Cultivation.Xiuzhen?.amount(this,key) ?? ZERO;}
  };

  // Alias accessors belong to the shared shape, never a specific save.
  // Only an actual treasure read allocates a view for this receiver.
  const treasureViews = new WeakMap();
  legacyDescriptors.treasureImprints = {
    configurable: true, enumerable: false,
    get() {
      const domain=this, target=domain.meta.treasures, cached=treasureViews.get(domain);
      if(cached && cached.target===target)return cached.view;
      const view = new Proxy(target, {
        get: (treasures, key, receiver) => typeof key === "string" &&
          Object.prototype.hasOwnProperty.call(treasures, key)
          ? WIS.Meta.Treasures?.count?.(domain,key) ?? compatibleTreasureCount(Reflect.get(treasures, key, receiver))
          : Reflect.get(treasures, key, receiver),
        set: (treasures, key, value, receiver) => {
          if(domain.meta.treasureStockResidual) delete domain.meta.treasureStockResidual[key];
          return Reflect.set(treasures,key,normalizeTreasureCount(value),receiver);
        }
      });
      treasureViews.set(domain,{target,view});
      return view;
    },
    set(value) {
      const source = value && typeof value === "object" ? value : {};
      this.meta.treasures = Object.fromEntries(
        Object.entries(source).map(([key, count]) => [key, normalizeTreasureCount(count)])
      );
      this.meta.treasureStockResidual = {};
      treasureViews.delete(this);
    }
  };
  legacyDescriptors.cultivationSystem = {
    configurable: true, enumerable: false,
    get() {
      const system=this.cultivation.active;
      return system==="immortal"?"仙道":system==="martial"?"武道":system==="science"?"科幻":system==="adventurer"?"职业者":null;
    },
    set(value) {
      this.cultivation.active = ["仙道", "immortal"].includes(value) ? "immortal" : ["武道", "martial"].includes(value) ? "martial" : ["科幻","science"].includes(value)?"science":["职业者","adventurer"].includes(value)?"adventurer":null;
    }
  };

  function attachLegacyAliases(domain) {
    treasureViews.delete(domain);
    return Object.defineProperties(domain, legacyDescriptors);
  }

  function fromFlat(flatInput) {return normalizationTask('fromFlat',[flatInput],()=>fromFlatSteps(flatInput));}
  function* fromFlatSteps(flatInput) {
    const domain = yield ()=>buildFlatDomain(flatInput);
    yield* reconcileLoadedDomain(domain,flatInput);
    return domain;
  }

  function buildFlatDomain(flatInput) {
    return normalizationTask('buildFlatDomain',[flatInput],()=>buildFlatDomainSteps(flatInput));
  }
  function* buildFlatDomainSteps(flatInput) {
    const flat = { ...freshFlat(), ...flatInput };
    const domain = emptyDomain();
    domain.cultivation.systems.martial = WIS.Cultivation.Martial.fresh();
    domain.meta.statistics.martialConversionAchievementsVersion = 1;
    domain.meta.martialQualifications = {};
    domain.meta.bigNumbers = (yield ()=>(WIS.Meta.BigNumbers?.normalize(flatInput?.bigNumbers) ?? {}));
    domain.cultivation.systems.immortal.xiuzhen = (yield ()=>(WIS.Cultivation.Xiuzhen?.normalize(flatInput?.xiuzhen) ?? {}));
    legacyPaths.forEach(({ write }, key) => write(domain, clone(flat[key])));
    domain.cultivation.active = ["仙道", "immortal"].includes(flat.cultivationSystem) ? "immortal" : ["武道", "martial"].includes(flat.cultivationSystem) ? "martial" : flat.cultivationSystem==="科幻"?"science":flat.cultivationSystem==="职业者"?"adventurer":null;
    if(domain.cultivation.active==="adventurer")domain.cultivation.systems.adventurer=WIS.Cultivation.Adventurer.fresh();
    if(domain.cultivation.active==="science")domain.cultivation.systems.science=WIS.Cultivation.Science.fresh();
    domain.meta.achievements = clone(flat.unlockedAchievements || {});
    domain.meta.highMultiverse = (yield ()=>(WIS.Meta.HighMultiverse.normalize(flatInput?.highMultiverse)));
    domain.meta.infinity = (yield ()=>(WIS.Meta.Infinity.normalize(flatInput?.infinity,domain.meta.achievements.tree3 === true,domain.meta.achievements.rapidUniverseStructure===true)));
    delete domain.meta.achievements.rapidUniverseStructure;
    delete domain.meta.achievements.martialFlow;
    delete domain.meta.achievements.martialFlowCity;
    domain.meta.treasures = clone(flat.treasureImprints || {});
    domain.meta.milestones = clone(flat.symbolicPowerMilestones || {});
    domain.meta.challenges.activeChallenge = flat.activeChallenge ?? null;
    domain.meta.challenges.activeChallengeElapsedSeconds = flat.activeChallengeElapsedSeconds || 0;
    domain.meta.challenges.challengeCompletions = clone(flat.challengeCompletions || {});
    domain.meta.challenges.bestQiLayer = Math.max(0, Math.floor(Number(flat.bestQiLayer) || 0));
    domain.powerSystem.systems.scale.history.manualUpgrades = Object.fromEntries(
      trackedScaleUpgradeKeys.filter((key) => Number(flat[key]) > 0 || flat[key] === true).map((key) => [key, true])
    );
    domain.cultivation.systems.immortal.history.manualAbilities = Object.fromEntries(
      trackedImmortalAbilityKeys.filter((key) => Number(flat[key]) > 0 || flat[key] === true).map((key) => [key, true])
    );
    const currentRealmLevel = flat.goldenCoreUnlocked
      ? 3 + flat.advancedRealmLevel
      : flat.foundationUnlocked ? 2 : flat.qiRefiningUnlocked ? 1 : 0;
    domain.cultivation.systems.immortal.history.manualRealmLevel = Math.max(
      currentRealmLevel,
      Math.floor(Number(flat.lifetimeHighestCultivationRealmLevel) || 0)
    );
    WIS.Meta.UniverseCoefficients.install(domain,domain.cultivation.systems.immortal.xiuzhen);
    return WIS.Meta.UniverseCoefficients.bindLegacyView(attachLegacyAliases(domain));
  }

  function restoreSystemMastery(domain) {
    if (domain.meta.achievements.infiniteBox || WIS.Cultivation.Xiuzhen.reachedInfiniteBox(domain))
      domain.meta.achievements.systemMastery = true;
  }

  function* reconcileHistoricalAchievements(domain,conversionVersion) {
    const martial = WIS.Cultivation.Martial;
    if (!conversionVersion) {
      for (const [resource,flag] of [['heart','martialHeart'],['soul','martialSoul']]) {
        const {total} = yield () => martial.resourceRecord(domain,resource,true);
        const earned = yield () => WIS.Core.Amount?.enabled() ? WIS.Core.Amount.compare(total,0)>0 : gt(total,ZERO);
        if (earned)
          domain.meta.achievements[flag] = true;
      }
    }
    domain.meta.statistics.martialConversionAchievementsVersion = 1;
    if (domain.cultivation.additional?.length || domain.cultivation.paused?.length)
      domain.meta.achievements.dualCultivation = true;
    yield () => martial.recordInnerMastery(domain);
    yield () => martial.recordEraAchievements(domain);
    domain.meta = yield () => martial.grandHarmonyMeta(domain,martial.get(domain),domain.meta);
  }

  function restoreCheckpointAchievements(domain,savedMeta) {
    const stats = domain.meta.statistics;
    let version = stats.martialConversionAchievementsVersion;
    if (version == null) {
      const martial = domain.cultivation.systems.martial;
      const A = WIS.Core.Amount;
      const positive = (record,field) => record && (A?.enabled()
        ? A.compare(A.field(record,field),0) > 0 : gt(record[field] ?? ZERO,ZERO));
      // An intermediate client can add shared coefficients to a pre-event slot.
      // The two paid inputs still prove their respective conversions independently.
      if (positive(martial,"heartInvestment")) domain.meta.achievements.martialHeart = true;
      if (positive(martial?.resources?.heart,"spent")) domain.meta.achievements.martialSoul = true;
      const flags = savedMeta.achievements;
      const eventRules = savedMeta.universeCoefficients !== undefined ||
        flags?.martialHeart || flags?.martialSoul || flags?.martialGrandHarmony;
      // Pre-event archived totals are the only remaining evidence after rebirth.
      // Read writer features from the original slot before any defaults were supplied.
      const history = stats.martialHistory;
      version = !eventRules && (history?.heart || history?.soul) ? 0 : 1;
    }
    restoreSystemMastery(domain);
    drainNormalizationSteps(() => reconcileHistoricalAchievements(domain,version));
  }

  // C7 clears the forms but retains paid scale actions. A receipt only
  // covers the purchased level in this run. It never raises the live cap.
  function validateLoadedRockLevel(domain, beforeReset=false) {
    const retained=domain.rockLevelAtReset ?? 0;
    if (!Number.isSafeInteger(retained) || retained<0 || retained>domain.rockLevel ||
        retained>0 && !['C7-1','C7-2'].some(id=>domain.meta.infinity?.upgrades?.[id]===true))
      throw Error("打岩历史购买记录无效");
    const base = config.rockBaseLevelCap + (domain.unlockedAchievements.trueScale2 ? 20 : 0);
    const upgrades = [domain.rockStrikePurchased,domain.mountainCollapsePurchased,
      domain.earthSplitPurchased,domain.destroyCountryPurchased];
    const bonus = upgrades.reduce((sum,paid,i)=>sum+(paid ? (i===3 ? 50 : 20) : 0),0);
    if(retained>base+bonus*1.5)throw Error("打岩历史购买记录超过已购强化上限");
    if (domain.rockLevel <= base + bonus) return 0;
    if (domain.rockLevel === retained) return retained;
    // The live purchase limit includes Huntian tiers 4–6 and tier 7 via
    // destroyCountryCap. A past purchase can outlive the Qi used to unlock it.
    const scale = WIS.Power?.ScaleLogic;
    if (scale?.rockLevelCap && WIS.Core.Runtime.withEvaluationState(domain,()=>scale.rockLevelCap()) >= domain.rockLevel) return domain.rockLevel;
    const forms = WIS.Cultivation.MartialConfig?.huntianForms;
    const learned = domain.cultivation.systems.martial?.abilities;
    const ceiling = upgrades.reduce((sum,paid,i)=>{
      const form = forms?.[i+3]?.[0];
      // Rebirth clears these upgrades with the forms. Lifetime resource
      // statistics do not prove that a form was acquired in this run.
      const factor = form && learned?.[form] ? 1.5 : 1;
      return sum + (paid ? Math.floor((i===3 ? 50 : 20)*factor) : 0);
    },base);
    if (domain.rockLevel <= ceiling) return domain.rockLevel;
    // Model 1 and earlier could omit achievement history. Only after checking
    // the full candidate, retain their original fallback for pre-boost levels.
    if (!beforeReset && domain.meta.closedBatchModel !== 2 && domain.rockLevel <= config.rockBaseLevelCap + 20 + 3*20 + 50) {
      domain.rockLevel = base + bonus;
      return;
    }
    throw Error("打岩等级超过已购强化的历史上限");
  }

  function* reconcileLoadedDomain(domain,source,conversionVersion=1) {
    // Legacy field normalization computes projected defaults. Only the original
    // saved statistics and the restored resource words can establish a peak.
    yield ()=>normalizeStatisticAmounts(domain,source);
    restoreSystemMastery(domain);
    const challenge = domain.activeChallenge;
    // Promote legacy evidence before a rebirth can clear the run or challenge record.
    if (domain.cultivation.systems.martial.history?.unlockedAbilities?.shatterVoid===true)
      domain.meta.martialQualifications.shatterVoid=true;
    if (WIS.Cultivation.Martial.emperorPurchased(domain))
      domain.meta.martialQualifications.emperorTribulation = true;
    if (Array.isArray(source?.cultivation?.additional) && domain.meta.achievements.systemMastery &&
        challenge !== "fiveMisfortunes" &&
        WIS.Core.Registries.cultivationSystems.get(domain.cultivation.active)) {
      const additional = [...new Set(source.cultivation.additional)].filter(id =>
        id !== domain.cultivation.active && WIS.Core.Registries.cultivationSystems.get(id));
      const required = config.challenges[challenge]?.system;
      if (additional.length && (!required || required === domain.cultivation.active || additional.includes(required)))
        domain.cultivation.additional = additional;
    }
    if (Array.isArray(source?.cultivation?.paused) && domain.meta.achievements.systemMastery && domain.cultivation.active) {
      const paused = [...new Set(source.cultivation.paused)].filter(id =>
        WIS.Core.Registries.cultivationSystems.get(id) && !WIS.Core.Registries.isCultivationActive(domain,id));
      if (paused.length) domain.cultivation.paused = paused;
    }
    const lock=domain.meta.infinity.daluoPath;
    if(lock && domain.cultivation.active){
      if(domain.cultivation.additional?.length || (lock!=="pending" && lock!==domain.cultivation.active))throw Error("大罗兼修体系不一致");
      domain.meta.infinity.daluoPath=domain.cultivation.active;
    }
    yield ()=>validateLoadedRockLevel(domain);
    yield* reconcileHistoricalAchievements(domain,conversionVersion);
    yield ()=>WIS.Meta.BigNumbers?.reconcileGCapacity(domain);
    yield ()=>WIS.Meta.BigNumbers?.continueUnlockedTree(domain);
  }

  function toFlat(state) {
    const flat = {};
    Object.keys(freshFlat()).forEach((key) => { flat[key] = clone(key === "treasureImprints" ? state.meta.treasures : state[key]); });
    if(WIS.Core.Amount?.enabled())flat.statisticAmountTails=clone(state.meta.statistics.amountTails||{});
    return flat;
  }

  function toSerializable(state){return cloneDomain(state,false);}
  function cloneDomain(state,shareNumeric){
    const result=clone({ core: state.core, powerSystem: state.powerSystem, cultivation: state.cultivation, meta: state.meta },shareNumeric);
    const credits=state.meta?.treasureCredits, inherit=WIS.Meta?.TreasureLedger?.Credit.inherit;
    if(credits&&inherit)for(const key of Object.keys(credits))inherit(credits[key],result.meta.treasureCredits[key]);
    return result;
  }

  function cloneForSimulation(state) {
    // This is a domain clone, not an import: do not normalize fields, rebuild
    // manual histories, or construct defaults that would immediately be replaced.
    return WIS.Meta.UniverseCoefficients.bindLegacyView(attachLegacyAliases(cloneDomain(state,WIS.Core.Amount?.enabled()===true)));
  }

  function flatFromDomain(domain) {
    return toFlat(attachLegacyAliases(clone(domain)));
  }

  // Bootstrap may need a full fresh world (or a temporary presentation for
  // an existing slot). Use the same default generator and normalization task
  // as fresh(), keeping its private owner off the stack between turns.
  function freshWork(){
    const scope=createLoadNormalizationScope();
    const work=WIS.Core.RankExact.createWork(()=>scope.run(fresh));
    return Object.freeze({
      advance(options){
        try{
          const progress=work.advance(options);
          if(progress.done)scope.close();
          return progress;
        }catch(error){scope.close();throw error;}
      },
      result:()=>work.result(),
      cancel(){scope.close();work.cancel();}
    });
  }

  function fresh() {return normalizationTask('fresh',[],function*(){const flat=yield ()=>freshFlat();let result=yield ()=>fromFlat(flat);if(WIS.Core.Config.saveVersion>=75&&WIS.Core.Config.closedBatchVersion===2){result.meta.closedBatchModel=2;if(WIS.Core.Amount?.enabled()){
      // New worlds must already have the same representation as a loaded world.
      // Legacy readers keep their source-schema defaults during migration.
      result=yield ()=>normalizeDomain(result);
      yield ()=>WIS.Core.Runtime.withState(result,()=>WIS.Core.Effects.withIsolatedState(result,()=>{WIS.Meta.TreasureProgress.ensure(result);WIS.Cultivation.ExplorationProgress.validate(result);}));
    }}return result;});}

  function preserveResourceWords(raw,container,keys){return normalizationTask('resource-words:'+keys.join(','),[raw,container],()=>preserveResourceWordsSteps(raw,container,keys));}
  function* preserveResourceWordsSteps(raw, container, keys) {
    if (!isRecord(raw)) return;
    for (const key of keys) {
      const principal=raw[key]??ZERO, compensation=raw[`${key}GainResidual`]??ZERO;
      // Preserve lexical ledger words BEFORE a Decimal string parser can move
      // their last bit. Legacy readers retain their ownership clamps; the
      // admitted full-value model keeps every validated registered stock.
      if (!WIS.Core.Amount?.enabled()&&(!BN(principal).eq(container[key]) || !BN(compensation).eq(container[`${key}GainResidual`]))) continue;
      const tail=raw[`${key}GainResidualTail`]??[];
      if(!Array.isArray(tail))throw Error("资源残差账本格式无效");
      const A=WIS.Core.Resources;
      const parts=yield ()=>{
        try{return A.prepareTerms({},key,[principal,compensation,...tail],{exactBalance:true});}
        catch(error){
          if(error.code!=='amount-negative')throw error;
          // A negative term is legal. Only the verified sign of the complete
          // balance can fail here, and neither half identifies which was lost.
          const name={joules:'J',power:'战力',mana:'法力',immortalPower:'仙灵力'}[key];
          throw Object.assign(Error(name+' 的主值与尾账合计为负，请改用校验备份。'),
            {code:error.code,resourceKey:key,cause:error});
        }
      };
      Object.assign(container,parts);
    }
  }
  function normalizeExplorationRewards(source) {
    const raw=source.explorationRewards;
    if(raw!=null&&(!isRecord(raw)||![0,1,2].includes(raw.version)))throw Error("探寻进度版本无效");
    if(raw?.version===2)return clone(raw);
    const value=source.naturalTreasureLevel??ZERO, main=maxBN(ZERO,BN(value)).floor();
    if(!WIS.Core.BigNum.isFiniteBN(value)||WIS.Core.BigNum.lt(value,0)||!BN(value).floor().eq(BN(value)))throw Error("天材地宝等级无效");
    const L=WIS.Meta.TreasureLedger;
    // Preserve the lexical integer BEFORE Decimal rounds it, including one
    // level above its current resolution. Existing signed tails remain exact.
    const residual=L?L.subtract([String(value),...(raw?.levelResidual||[])],[main]):clone(raw?.levelResidual||[]);
    return {version:raw?.version??0,natural:clone(raw?.natural||[]),seize:clone(raw?.seize||[]),levelResidual:residual,
      ...(raw?.approximation ? {approximation:clone(raw.approximation)} : {})};
  }
  function normalizeLegacy(input) {return normalizationTask('legacy',[input],()=>normalizeLegacySteps(input));}
  function* normalizeLegacySteps(input) {
    validateMainResourceWords(input);
    const flat=yield ()=>normalizeFlat(input),domain=yield ()=>buildFlatDomain(flat);
    yield ()=>preserveResourceWords(input,domain.core.resources,["joules","power"]);
    yield ()=>preserveResourceWords(input,domain.cultivation.systems.immortal.resources,["mana","immortalPower"]);
    yield* reconcileLoadedDomain(domain,input);
    return domain;
  }

  function normalizeDomain(input) {return normalizationTask('normalizeDomain',[input],()=>normalizeDomainSteps(input));}
  function* normalizeDomainSteps(input) {
    yield ()=>validateContainerShapes(input);
    // Load already owns this immutable tree. Keep its validated input identity;
    // output construction below still clones and never aliases mutable owners.
    const source = isRecord(input) ? (isSealedLoadInput(input)?input:clone(input)) : {};
    const knownFlat = flatFromDomain(source);
    if (source.meta?.statistics?.explorationTotal === undefined) knownFlat.explorationTotalIncomplete = true;
    const immortalAbilities = source.cultivation?.systems?.immortal?.abilities;
    if (isRecord(immortalAbilities)) {
      knownFlat.trueSpiritTransformationLevel = immortalAbilities.trueSpiritTransformationLevel
        ?? (immortalAbilities.trueSpiritTransformationUnlocked === true ? 1 : 0);
    }
    // 仙道子树可能在武道等其他体系激活时仍保留；归一化子树不能依赖当前 active。
    if (isRecord(source.cultivation?.systems?.immortal)) knownFlat.cultivationSystem = "仙道";
    const normalizedFlat=yield ()=>normalizeFlat(knownFlat);
    const flatDomain=yield ()=>buildFlatDomain(normalizedFlat);
    const normalizedKnown=yield ()=>toSerializable(flatDomain);
    normalizedKnown.meta.statistics.immortalSelectionCount = Math.max(
      source.cultivation?.active === "immortal" ? 1 : 0,
      Math.floor(Number(knownFlat.immortalSelectionCount) || 0)
    );
    const domain = mergeKnown(source, normalizedKnown);
    delete domain.core.preferences.onlineOverloadDiscardEnabled;
    yield ()=>preserveResourceWords(source.core?.resources,domain.core.resources,["joules","power"]);
    yield ()=>preserveResourceWords(source.cultivation?.systems?.immortal?.resources,domain.cultivation.systems.immortal.resources,["mana","immortalPower"]);
    for (const [container, keys] of [[domain.core.resources, ["joules", "power"]],
      [domain.cultivation.systems.immortal.resources, ["mana", "immortalPower"]]]) {
      for (const key of keys) {
        const tail = container[`${key}GainResidualTail`];
        if (!Array.isArray(tail)) throw Error("资源残差账本格式无效");
      }
    }
    delete domain.cultivation.systems.immortal.abilities.trueSpiritTransformationUnlocked;

    if (isRecord(source.powerSystem?.systems?.scale?.history)) {
      domain.powerSystem.systems.scale.history = clone(source.powerSystem.systems.scale.history);
    }
    if (isRecord(source.cultivation?.systems?.immortal?.history)) {
      domain.cultivation.systems.immortal.history = clone(source.cultivation.systems.immortal.history);
    }
    domain.powerSystem.systems.scale.history.manualUpgrades = isRecord(domain.powerSystem.systems.scale.history.manualUpgrades)
      ? domain.powerSystem.systems.scale.history.manualUpgrades : {};
    domain.cultivation.systems.immortal.history.manualAbilities = isRecord(domain.cultivation.systems.immortal.history.manualAbilities)
      ? domain.cultivation.systems.immortal.history.manualAbilities : {};
    if (domain.cultivation.systems.immortal.history.manualAbilities.trueSpiritTransformationUnlocked === true) {
      domain.cultivation.systems.immortal.history.manualAbilities.trueSpiritTransformationLevel = true;
      delete domain.cultivation.systems.immortal.history.manualAbilities.trueSpiritTransformationUnlocked;
    }
    domain.cultivation.systems.immortal.history.manualRealmLevel = Math.max(
      0,
      Math.min(3 + config.realms.length, Math.floor(Number(domain.cultivation.systems.immortal.history.manualRealmLevel) || 0))
    );

    domain.powerSystem.active = typeof source.powerSystem?.active === "string" && source.powerSystem.active
      ? source.powerSystem.active
      : "scale";
    domain.cultivation.active = source.cultivation?.active === null
      ? null
      : typeof source.cultivation?.active === "string" && source.cultivation.active
        ? source.cultivation.active
        : normalizedKnown.cultivation.active;
    if (domain.cultivation.active === "武道") domain.cultivation.active = "martial";
    if (domain.cultivation.active === "仙道") domain.cultivation.active = "immortal";

    domain.meta.highMultiverse = (yield ()=>(WIS.Meta.HighMultiverse.normalize(source.meta?.highMultiverse)));
    domain.meta.infinity = yield ()=>WIS.Meta.Infinity.normalize(source.meta?.infinity,source.meta?.achievements?.tree3 === true,
      source.meta?.achievements?.rapidUniverseStructure===true||(Number(source.meta?.challenges?.challengeCompletions?.infinityFast)||0)>0);
    delete domain.meta.achievements.rapidUniverseStructure;
    delete domain.meta.achievements.martialFlow;
    delete domain.meta.achievements.martialFlowCity;
    domain.meta.bigNumbers = (yield ()=>(WIS.Meta.BigNumbers?.normalize(source.meta?.bigNumbers) ?? source.meta?.bigNumbers ?? {}));
    const oldXiuzhen=source.cultivation?.systems?.immortal?.xiuzhen || {};
    const normalizedXiuzhen=yield ()=>WIS.Cultivation.Xiuzhen.normalize({...oldXiuzhen,
      resources:{...oldXiuzhen.resources,...source.meta?.universeCoefficients}});
    WIS.Meta.UniverseCoefficients.install(domain,normalizedXiuzhen);
    WIS.Meta.UniverseCoefficients.bindLegacyView(domain);
    domain.cultivation.systems.martial = (yield ()=>(WIS.Cultivation.Martial.normalize(source.cultivation?.systems?.martial)));
    const adventurer=source.cultivation?.systems?.adventurer;
    if(adventurer!==undefined){
      domain.cultivation.systems.adventurer=WIS.Cultivation.Adventurer.validate(clone(adventurer),domain);
      WIS.Cultivation.Adventurer.restoreMilestones(domain);
    }
    else if(domain.cultivation.active==='adventurer'||source.cultivation?.additional?.includes('adventurer')||source.cultivation?.paused?.includes('adventurer'))throw Error('缺少职业者体系数据');
    const science=source.cultivation?.systems?.science;
    if(science!==undefined){
      const current=domain.cultivation.systems.science=WIS.Cultivation.Science.validate(clone(science),domain);
      WIS.Cultivation.Science.restoreMilestones(domain,current);
      if(current.universe||domain.meta.achievements.sci14)domain.meta.achievements.universe=true;
      if(current.universe){
        domain.meta.achievements.sci14=true;
        const r=current.reality;
        current.psionic=r.owned.includes('P22')?1+.03*WIS.Cultivation.RealityModel.view(domain,current).Uc:1;
        if(current.universe>=2)domain.meta.achievements.sci18=true;
        if(r.high)domain.meta.achievements.sci19=true;
        if(current.universe===3)for(const id of ['infiniteBox','systemMastery','sci26'])domain.meta.achievements[id]=true;
      }
    }
    else if(domain.cultivation.active==='science'||source.cultivation?.additional?.includes('science'))throw Error('缺少科幻体系数据');
    // Backfill the ordinary achievement before the first settlement of a legacy save.
    WIS.Meta.Achievements.restoreSystemProficiency(domain);
    const records=source.meta?.challenges;
    if(records?.dragonlessHistory!==undefined){
      const A=WIS.Core.Amount, historical=yield ()=>A.field(records.dragonlessHistory);
      if(A.compare(historical,0)<=0)throw Error('无龙历史最高心无效');
      domain.meta.challenges.dragonlessHistory=yield ()=>A.fieldParts(historical);
    }
    if(records?.qiLayerHistory!==undefined){
      if(!Number.isSafeInteger(records.qiLayerHistory)||records.qiLayerHistory<=0)throw Error('历史炼气层数无效');
      domain.meta.challenges.qiLayerHistory=records.qiLayerHistory;
    }
    if (source.meta?.challenges?.dragonlessBestHeart !== undefined) {
      const A=WIS.Core.Amount, best=yield ()=>A.field(source.meta.challenges.dragonlessBestHeart);
      if (A.compare(best,0)>0) domain.meta.challenges.dragonlessBestHeart=yield ()=>A.fieldParts(best);
    }
    if (source.meta?.statistics?.xiuzhenHistory !== undefined)
      domain.meta.statistics.xiuzhenHistory = yield () => WIS.Cultivation.Xiuzhen.normalizeStatistics(source.meta.statistics.xiuzhenHistory);
    if (source.meta?.statistics?.martialHistory !== undefined)
      domain.meta.statistics.martialHistory = yield () => WIS.Cultivation.Martial.normalizeHistory(source.meta.statistics.martialHistory);
    domain.meta.martialQualifications = Object.fromEntries(["stealHeaven", "innerHarmony", "innate", "shenJin", "dragonTransform", "immortalPlatform", "emperorTribulation", "shatterVoid", ...WIS.Cultivation.Martial.essenceKeys].filter(key => source.meta?.martialQualifications?.[key] === true).map(key => [key, true]));
    attachLegacyAliases(domain);
    // Membership is sparse so existing single-system saves keep their original shape.
    delete domain.cultivation.additional;
    delete domain.cultivation.paused;
    yield* reconcileLoadedDomain(domain,source,source.meta?.statistics?.martialConversionAchievementsVersion || 0);
    if(science)WIS.Cultivation.ScienceReplay.validateMembership(domain);
    if(adventurer?.heartRun&&(!WIS.Core.Registries.isCultivationActive(domain,'adventurer')||domain.activeChallenge||WIS.Cultivation.ScienceReplay.isolated(domain)))throw Error('高贵的心灵挑战状态无效');
    return domain;
  }

  function normalize(input) {
    return input?.core && input?.powerSystem && input?.cultivation && input?.meta
      ? normalizeDomain(input)
      : normalizeLegacy(input);
  }

  const migrations = Object.freeze({
    36: (data) => normalizeLegacy(data),
    37: (data) => normalizeLegacy(data),
    38: (data) => data?.core && data?.powerSystem && data?.cultivation && data?.meta
      ? normalizeDomain(data)
      : normalizeLegacy(data),
    39: (data) => data?.core && data?.powerSystem && data?.cultivation && data?.meta
      ? normalizeDomain(data)
      : normalizeLegacy(data),
    40: (data) => data?.core && data?.powerSystem && data?.cultivation && data?.meta
      ? normalizeDomain(data)
      : normalizeLegacy(data),
    41: (data) => data?.core && data?.powerSystem && data?.cultivation && data?.meta
      ? normalizeDomain(data)
      : normalizeLegacy(data),
    42: (data) => data?.core && data?.powerSystem && data?.cultivation && data?.meta
      ? normalizeDomain(data)
      : normalizeLegacy(data),
    43: (data) => data?.core && data?.powerSystem && data?.cultivation && data?.meta
      ? normalizeDomain(data)
      : normalizeLegacy(data),
    44: (data) => data?.core && data?.powerSystem && data?.cultivation && data?.meta
      ? normalizeDomain(data)
      : normalizeLegacy(data),
    45: (data) => data?.core && data?.powerSystem && data?.cultivation && data?.meta
      ? normalizeDomain(data)
      : normalizeLegacy(data),
    46: (data) => data?.core && data?.powerSystem && data?.cultivation && data?.meta
      ? normalizeDomain(data)
      : normalizeLegacy(data),
    47: (data) => data?.core && data?.powerSystem && data?.cultivation && data?.meta
      ? normalizeDomain(data)
      : normalizeLegacy(data),
    48: (data) => data?.core && data?.powerSystem && data?.cultivation && data?.meta
      ? normalizeDomain(data)
      : normalizeLegacy(data),
    49: (data) => data?.core && data?.powerSystem && data?.cultivation && data?.meta
      ? normalizeDomain(data)
      : normalizeLegacy(data),
    50: (data) => data?.core && data?.powerSystem && data?.cultivation && data?.meta
      ? normalizeDomain(data)
      : normalizeLegacy(data),
    51: (data) => data?.core && data?.powerSystem && data?.cultivation && data?.meta
      ? normalizeDomain(data)
      : normalizeLegacy(data),
    52: (data) => data?.core && data?.powerSystem && data?.cultivation && data?.meta
      ? normalizeDomain(data)
      : normalizeLegacy(data),
    54: (data) => data?.core && data?.powerSystem && data?.cultivation && data?.meta
      ? normalizeDomain(data)
      : normalizeLegacy(data),
    53: (data) => data?.core && data?.powerSystem && data?.cultivation && data?.meta
      ? normalizeDomain(data)
      : normalizeLegacy(data)
  });

  function validateRankSchema(data, version, expanded = false) {
    const n=data?.meta?.bigNumbers??data?.bigNumbers;
    if(version<74){
      if(n&&(Object.prototype.hasOwnProperty.call(n,'rankBasis')||n.gIndex?.kind==='wis-rank'||n.tree?.rank?.kind==='wis-rank'||Object.prototype.hasOwnProperty.call(n,'gBudget')||Object.prototype.hasOwnProperty.call(n.tree||{},'rankBudget')||Object.prototype.hasOwnProperty.call(n.tree||{},'elapsedBudget')))
        throw Object.assign(Error("旧版本存档不能携带新阶位上下文"),{code:'rank-basis-invalid'});
      return;
    }
    if(version>config.saveVersion)throw Error("不支持的存档版本");
    if(!WIS.Core.RankBasis)throw Object.assign(Error("精确阶位迁移尚未装配"),{code:'rank-schema-unavailable'});
    WIS.Core.RankBasis.assertSerialized(data,version,expanded);
  }

  // A load owns this handle. Nothing from JSON can inject an interpreted
  // state. A cooperative task retains its private candidate across proof slices.
  const migrationContexts=new WeakMap();let migrationContextSequence=0;
  function createMigrationContext(){let handle;handle=Object.freeze({close(){migrationContexts.delete(handle);}});migrationContexts.set(handle,{id:++migrationContextSequence,data:null,text:null,version:null,model:null,policy:null,base:null});return handle;}
  function migrationContext(handle,version,data){if(handle==null)return null;const context=migrationContexts.get(handle),model=WIS.Core.Amount?.enabled()===true,policy=WIS.Core.Runtime?.getMathPolicy?.()??null;
    const stale=()=>{throw Object.assign(Error('Load preparation owner or input changed'),{code:'rank-work-stale'});};if(!context)stale();const text=JSON.stringify(data);
    if(context.data===null){context.data=data;context.text=text;context.version=version;context.model=model;context.policy=policy;}
    else if(context.data!==data||context.text!==text||context.version!==version||context.model!==model||context.policy!==policy)stale();return context;
  }
  function freezeMigrationBase(value){if(!value||typeof value!=='object'||WIS.Core.BigNum.isDecimal(value)||Object.isFrozen(value))return value;for(const child of Object.values(value))freezeMigrationBase(child);return Object.freeze(value);}

  function migrate(schemaVersion, data, preparation = null, writer = null) {return normalizationTask('migrate',[schemaVersion,data,preparation,writer],()=>migrateSteps(schemaVersion,data,preparation,writer));}
  function* migrateSteps(schemaVersion, data, preparation, writer) {
    const version = Number(schemaVersion ?? 36);
    if (!Number.isInteger(version) || version < 36 || version > config.saveVersion)
      throw Error("不支持的存档版本");
    if (!data || typeof data !== "object" || Array.isArray(data) ||
        !(data.core?.resources && Object.prototype.hasOwnProperty.call(data.core.resources, "joules") && Object.prototype.hasOwnProperty.call(data.core.resources, "power") && data.powerSystem && data.cultivation && data.meta) &&
        !(Object.prototype.hasOwnProperty.call(data, "joules") && Object.prototype.hasOwnProperty.call(data, "power") &&
          ["lastUpdateAt", "highestPower", "cultivationSystem"].some(key => Object.prototype.hasOwnProperty.call(data, key))))
      throw Error("不是有效的WIS存档");
    if(WIS.Core.Amount?.enabled()&&version<75){
      const interpreted=yield ()=>WIS.Core.Amount.withLegacy(()=>migrate(version,data,preparation));
      const upgraded=yield ()=>WIS.Core.AmountMigration.upgradeLegacy(interpreted);return yield ()=>finishMigration(upgraded,75);
    }
    yield ()=>validateRankSchema(data,version,true);
    const legacyRanks=config.saveVersion>=74&&version<74;
    const migration = migrations[version] || migrations[Math.min(version, 54)] || migrations[36];
    // v65: additive third-step resources, abilities and origin treasure normalize from zero.
    // No historical Y/P balance is converted into new P, N or origin progress.
    // v62 initializes TREE independently; historical G64 progress is never exchanged.
    // Legacy TREE3 flags are normalized to completed TREE state at load.
    // v53 separates lifetime exploration input from fractional/integer carry;
    // unknown historical totals are flagged, never inferred from loot or replayed.
    // v52 adds the independent Xiuzhen subdomain; existing resource meanings stay intact.
    // v51 adds a separate symbolic coefficient/Graham domain; no old field is repurposed.
    // v50 preserves precision-blocked source inputs and their status. v49 signed
    // words are kept intact; missing historical information is not reconstructed.
    // v49 adds signed stock residuals and extra progress words. Old v48 ledgers
    // default to empty tails; never replay the v48 source-remainder migration.
    // v48 adds independent progress ledgers. Normalization preserves them;
    // source-remainder conversion is lazy, after runtime/effects are bound.
    const context=migrationContext(preparation,version,data),stamp=data.core?.runtime?.lastUpdateAt??data.lastUpdateAt;
    const retainLegacy=legacyRanks&&context&&Number.isFinite(Number(stamp))&&Number(stamp)>0;
    const C=WIS.Core.CertifiedRankMath;
    if(retainLegacy&&C?.isWorkActive())return yield ()=>C.task('load-migration|'+context.id,function*(){
      const result=yield ()=>WIS.Meta.BigNumbers.withLegacyRanks(()=>migration(data));
      yield ()=>WIS.Core.RankBasis.upgradeLegacy(result,data);
      return yield ()=>finishMigration(result,version);
    });
    const result=yield ()=>retainLegacy&&context.base?cloneForSimulation(context.base):legacyRanks?WIS.Meta.BigNumbers.withLegacyRanks(()=>migration(data)):migration(data);
    if(retainLegacy&&!context.base)context.base=freezeMigrationBase(toSerializable(result));
    if(legacyRanks)yield ()=>WIS.Core.RankBasis.upgradeLegacy(result,data);
    return yield ()=>finishMigration(result,version,writer);
  }

  function finishMigration(result,version,writer=null){return normalizationTask('finish',[result,version,writer],()=>finishMigrationSteps(result,version,writer));}
  function* finishMigrationSteps(result,version,writer) {
    if (version < 64) {
      // Sparse expansion already filled new defaults: migrate by schema, not presence.
      result.scaleFitnessAutomationEnabled = result.scaleActionAutomationEnabled !== false;
      result.scaleRockAutomationEnabled = result.scaleActionAutomationEnabled !== false;
    }
    yield ()=>WIS.Core.Resources.validateState(result);
    // This field is a display-only lifetime statistic. Merge legacy words once;
    // fractional attempts and all treasure ledgers are deliberately untouched.
    const statistics = result.meta.statistics, L = WIS.Core.SignedLedger;
    if (!WIS.Core.Amount?.enabled()&&statistics.explorationTotalResidual?.length) {
      const words = L.normalize([statistics.explorationTotal, ...statistics.explorationTotalResidual]);
      statistics.explorationTotal = L.value(words);
      if (!statistics.explorationTotalApproximate) statistics.explorationTotalApproximate = L.subtract(words, [statistics.explorationTotal]).length > 0;
    }
    if(!WIS.Core.Amount?.enabled())statistics.explorationTotalResidual = [];
    yield ()=>WIS.Cultivation.Xiuzhen?.validate?.(result);
    yield ()=>WIS.Cultivation.ExplorationProgress?.validate?.(result);
    yield ()=>WIS.Meta.BigNumbers?.syncMilestones?.(result);
    if(!writer&&version===76)yield ()=>WIS.Meta.ClosedTreasures?.reconcilePaidStock(result);
    if(WIS.Core.Amount?.enabled())yield ()=>WIS.Core.AmountMigration.validate(result,writer);
    return result;
  }

  function domainView(state) {
    const view = toSerializable(state);
    const progress = view.cultivation.systems.immortal.progress;
    progress.realmLevel = state.goldenCoreUnlocked
      ? 3 + state.advancedRealmLevel
      : state.foundationUnlocked ? 2 : state.qiRefiningUnlocked ? 1 : 0;
    const freezeTree = (value) => {
      if (!value || typeof value !== "object" || Object.isFrozen(value)) return value;
      Object.values(value).forEach(freezeTree);
      return Object.freeze(value);
    };
    return freezeTree(view);
  }

  // The caller must copy each writable domain before mutation. This preserves
  // receiver-bound aliases without serializing untouched domains.
  // A branch copies containers only when written. Decimal leaves are immutable.
  // finish() removes every proxy; committed domains and save formats stay plain.
  // Ownership spans nested drafts. A finished inner draft must not return an
  // outer draft proxy as an unchanged base/sibling. This registry is private,
  // weak, and used only to materialize state, never as a numerical result cache.
  const draftOwners = new WeakMap(), replayableDrafts = new WeakSet();
  // The node itself is the proxy handler. All siblings share the traps,
  // and a leaf that only exposes scalars never needs a table of children.
  class Branch {
    constructor(owner,base,parent){
      this.owner=owner;
      this.base=base;this.parent=parent;this.copy=null;this.children=null;
      this.proxy=new Proxy(Array.isArray(base)?[]:{},this);
      draftOwners.set(this.proxy,this);owner.nodes.add(this.proxy);
    }
    changed(){
      if(this.copy)return;
      this.copy=Array.isArray(this.base)?this.base.slice():{...this.base};
      this.owner.changedNodes?.add(this);this.parent?.changed();
    }
    reset(){this.copy=null;this.children=null;}
    get(_,key){
      const value=(this.copy||this.base)[key];
      if(!this.owner.mutable(value)||this.owner.nodes.has(value))return value;
      const cached=this.children?.get(key);
      if(cached?.base===value)return cached.proxy;
      const child=new Branch(this.owner,value,this);
      if(!this.children)this.children=new Map();
      this.children.set(key,child);return child.proxy;
    }
    set(_,key,value){
      if((this.copy||this.base)[key]!==value){
        this.changed();this.copy[key]=value;this.children?.delete(key);
      }
      return true;
    }
    deleteProperty(_,key){
      if(key in (this.copy||this.base)){
        this.changed();delete this.copy[key];this.children?.delete(key);
      }
      return true;
    }
    has(_,key){return key in (this.copy||this.base);}
    ownKeys(){return Reflect.ownKeys(this.copy||this.base);}
    getOwnPropertyDescriptor(_,key){
      const d=Object.getOwnPropertyDescriptor(this.copy||this.base,key);
      if(!d)return d;
      if(key==='length'&&Array.isArray(this.base)){d.writable=true;d.configurable=false;}
      else d.configurable=true;
      return d;
    }
    finish(seen=new WeakMap()){
      if(!this.copy)return this.owner.finishAssigned(this.base,seen);
      for(const k of Object.keys(this.copy)){
        const child=this.children?.get(k);
        this.copy[k]=child&&this.copy[k]===child.base?child.finish(seen):this.owner.finishAssigned(this.copy[k],seen);
      }
      return this.copy;
    }
  }
  function createDraft(source, { replayable = false } = {}) {
    const nodes=new WeakSet(),changedNodes=replayable?new Set():null;
    const mutable=v=>v && typeof v==='object' && !WIS.Core.BigNum.isDecimal(v)&&!WIS.Core.FiniteProgress?.isCanonical(v)&&!WIS.Core.Amount?.isCanonicalTail?.(v);
    // Spread-built replacement objects can contain proxies several levels
    // below the assigned value. Resolve those on commit; otherwise each tick
    // retains another old draft and resource reads grow progressively slower.
    function finishAssigned(value, seen = new WeakMap()) {
      if (!mutable(value)) return value;
      if (draftOwners.has(value)) return draftOwners.get(value).finish(seen);
      if (seen.has(value)) return seen.get(value);
      let result = value;
      seen.set(value, value);
      for (const key of Object.keys(value)) {
        const next = finishAssigned(value[key], seen);
        if (next !== value[key]) {
          if (result === value) result = Array.isArray(value) ? value.slice() : { ...value };
          result[key] = next;
        }
      }
      seen.set(value, result);
      return result;
    }
    const owner={nodes,mutable,changedNodes,finishAssigned};
    const roots=Object.fromEntries(['core','powerSystem','cultivation','meta'].map(k=>[k,new Branch(owner,source[k])]));
    const state=attachLegacyAliases(Object.fromEntries(Object.entries(roots).map(([k,n])=>[k,n.proxy])));
    // Nested commits install plain roots. Keep subsequent writes inside this
    // draft: a materialized unchanged root may still share the live source.
    for(const key of Object.keys(roots)){
      let value=roots[key].proxy;
      Object.defineProperty(state,key,{enumerable:true,configurable:true,
        get:()=>value,set:next=>{value=mutable(next)&&!nodes.has(next)?new Branch(owner,next).proxy:next;}});
    }
    // Replayed attempts discard every private write, including root replacements.
    // Source containers and already materialized results are never modified.
    if(replayable)replayableDrafts.add(state);
    const reset=replayable?()=>{for(const node of changedNodes)node.reset();changedNodes.clear();for(const [key,node]of Object.entries(roots))state[key]=node.proxy;}:undefined;
    return {state,...(reset?{reset}:{}),finishValue:finishAssigned,finish:()=>{const seen=new WeakMap();return attachLegacyAliases(Object.fromEntries(Object.keys(roots).map(k=>[k,finishAssigned(state[k],seen)])));}};
  }

  // A statistic's existing head and this owned tail are one quantity. Neither
  // imports nor evaluation scopes may mutate the map through these helpers.
  function readStatistic(state,key){const A=WIS.Core.Amount;if(!A)throw Error('Exact statistic module unavailable');if(!statisticKeySet.has(key)||!WIS.Core.BigNum.parseFinite(state[key]))throw Error('Unknown numeric statistic: '+key);const tail=state.meta.statistics.amountTails?.[key]||[];
    if(A.enabled())A.checkBinding(state[key],tail,key);
    return A.enabled()?A.fromParts(state[key],tail):A.from(state[key]);}
  function installStatisticParts(state,key,parts){
    WIS.Core.Runtime.assertMutable();
    state[key]=parts[key];
    const statistics=state.meta.statistics,tail=parts[key+'Residual'];
    if(!statistics.amountTails)statistics.amountTails={};
    if(tail.length)statistics.amountTails[key]=tail;
    else delete statistics.amountTails[key];
    return state[key];
  }
  function setStatistic(state,key,value){
    WIS.Core.Runtime.assertMutable();
    const A=WIS.Core.Amount;
    if(!A?.enabled()){state[key]=BN(value);return state[key];}
    readStatistic(state,key);
    return installStatisticParts(state,key,A.boundedFieldParts(value,key));
  }
  function addStatistic(state,key,value){if(!WIS.Core.Amount?.enabled()){state[key]=add(state[key],value);return state[key];}const A=WIS.Core.Amount;return installStatisticParts(state,key,A.boundedFieldParts(A.add(readStatistic(state,key),value),key));}
  function addStatisticOperation(state,key,value){
    const A=WIS.Core.Amount,perform=()=>addStatistic(state,key,value);if(!A?.enabled())return perform;
    const Q=WIS.Core.Resources,statistics=state.meta.statistics,current=Q.numericInputCurrent(state,[key]),tailOwner=statistics.amountTails,tailCurrent=tailOwner?Q.numericInputCurrent(tailOwner,[key]):()=>!statistics.amountTails,valueCurrent=Q.quantityInputCurrent(value);
    return Q.privateOperation(state,perform,()=>A.boundedFieldParts(A.add(readStatistic(state,key),value),key),parts=>installStatisticParts(state,key,parts),()=>state.meta.statistics===statistics&&statistics.amountTails===tailOwner&&current()&&tailCurrent()&&valueCurrent());
  }
  function raiseStatistic(state,key,current,value){
    const A=WIS.Core.Amount,candidate=A.from(value);
    if(A.compare(candidate,current)<=0)return current;
    // Total floors arrive from an already stored peak or totalPower.
    // Repacking that floor can leave the total below the peak on every tick.
    // Peaks already come from a stored balance. Downward compression a
    // second time would undercut that balance until the next save reload.
    const stored=key==='maxSinglePowerGain'?A.compact(candidate).value:candidate;
    installStatisticParts(state,key,A.fieldParts(stored,key));
    return stored;
  }
  function statisticMaximum(state,key,first,second){
    if(!WIS.Core.Amount?.enabled()){
      state[key]=maxBN(state[key],first);
      if(second!==undefined)state[key]=maxBN(state[key],second);
      return state[key];
    }
    const current=raiseStatistic(state,key,readStatistic(state,key),first);
    return second===undefined?current:raiseStatistic(state,key,current,second);
  }
  function maxStatistic(state,key,value){statisticMaximum(state,key,value);return state[key];}
  function statisticResource(state,key){if(!WIS.Core.Amount?.enabled())return state[key];return WIS.Core.Resources.readExact((['joules','power'].includes(key)?'core.':'cultivation.immortal.')+key,state);}

  // Explicit state keeps end-segment candidate statistics private until commit.
  function updateLifetimeStatistics(state,realmLevel){return WIS.Core.Amount?.enabled()?WIS.Core.CertifiedRankMath.withWork(()=>updateLifetimeStatisticsInWork(state,realmLevel)):updateLifetimeStatisticsInWork(state,realmLevel);}
  function updateLifetimeStatisticsInWork(state, realmLevel) {
    const joules=statisticResource(state,'joules');
    const peaks={lifetime:{},currentRebirth:{}};
    peaks.lifetime.J=statisticMaximum(state,'lifetimeHighestJ',joules);
    const powerBalance = statisticResource(state,'power');
    const scalePeak = WIS.Core.Amount?.enabled() ? readStatistic(state,'highestPower') : state.highestPower;
    peaks.lifetime.Power=statisticMaximum(state,'lifetimeHighestPower',powerBalance,scalePeak);
    state.lifetimeHighestScaleIndex = Math.max(state.lifetimeHighestScaleIndex, state.highestScaleIndex);
    const mana=statisticResource(state,'mana'),immortalPower=statisticResource(state,'immortalPower');
    peaks.lifetime.Mana=statisticMaximum(state,'lifetimeHighestMana',mana);
    peaks.lifetime.ImmortalPower=statisticMaximum(state,'lifetimeHighestImmortalPower',immortalPower);
    state.lifetimeHighestCultivationRealmLevel = Math.max(state.lifetimeHighestCultivationRealmLevel, realmLevel);
    peaks.currentRebirth.J=statisticMaximum(state,'currentRebirthHighestJ',joules);
    // Automatic purchases can spend power between reaching the scale peak and this update.
    peaks.currentRebirth.Power=statisticMaximum(state,'currentRebirthHighestPower',powerBalance,scalePeak);
    state.currentRebirthHighestScaleIndex = Math.max(state.currentRebirthHighestScaleIndex, state.highestScaleIndex);
    peaks.currentRebirth.Mana=statisticMaximum(state,'currentRebirthHighestMana',mana);
    peaks.currentRebirth.ImmortalPower=statisticMaximum(state,'currentRebirthHighestImmortalPower',immortalPower);
    // Loading enforces total >= peak. Directed tail compaction can otherwise
    // leave the independently accumulated total just below the stock peak.
    // Reconcile at the authoritative update boundary, not during rendering.
    if (WIS.Core.Amount?.enabled()) {
      // Mirror the stock floor enforced by load normalization. A separately
      // compacted total may have dropped a small positive piece of the stock.
      const totalPower=statisticMaximum(state,'totalPower',powerBalance);
      for (const prefix of ['lifetime','currentRebirth']) for (const suffix of ['J','Power','Mana','ImmortalPower']) {
        statisticMaximum(state,prefix+'Total'+suffix,peaks[prefix][suffix],suffix==='Power'?totalPower:undefined);
      }
    }
    state.currentRebirthHighestCultivationRealmLevel = Math.max(
      state.currentRebirthHighestCultivationRealmLevel,
      realmLevel
    );
  }

  const shallowBranch = state => attachLegacyAliases({...state});
  const presentationPreferenceKeys = Object.freeze(['theme', 'buttonConfirmationEnabled','challengeConfirmationEnabled','disableAutoOnCultivationReset','askOfflineReward']);
  WIS.Core.State = Object.freeze({ rockLevelForReset:domain=>validateLoadedRockLevel(domain,true),fixedOfflinePreferences,presentationPreferenceKeys,restoreCheckpointAchievements,recoverResetLedger,normalizeTimeLedger,createLoadNormalizationScope,loadNormalizationId:()=>loadNormalizationScope?.id,isSealedLoadInput,normalizationTask,statisticKeys,createMigrationContext,readStatistic,setStatistic,addStatistic,addStatisticOperation,maxStatistic,validateRankSchema, validateContainerShapes, updateLifetimeStatistics, createDraft, isDraftContainer:value=>draftOwners.has(value), isReplayableDraft:state=>replayableDrafts.has(state), shallowBranch, defaults, fieldGroups, fresh, freshWork, normalize, normalizeDomain, migrate, fromFlat, toFlat, toSerializable, cloneForSimulation, domainView });
}(window.WIS));
