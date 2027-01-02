(function defineUIApp(WIS) {
  "use strict";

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

  WIS.UI.readSaveFileText=readSaveFileText;

  function advancedRealmAbilityIndexesForLevel(level, realmCount) {
    const safeRealmCount = Math.max(0, Math.floor(Number(realmCount) || 0));
    const end = Math.min(safeRealmCount - 1, Math.max(2, Math.floor(Number(level) || 0)));
    return Array.from({ length: Math.max(0, end - 2) }, (_, offset) => offset + 2);
  }

  function globalRateText(value,status,format,relativeHint = "",breakdown="",unit="") {
    if(status?.phase === "paused")return "（结算暂停）";
    if(value==null && !status?.rateStopped){
      if(status?.awaitingStart)return "（等待开始恢复进度）";
      if(status?.newWorldOpening&&!status.historicalOnlinePending&&!status.awaySuspended)
        return "（正在统计产量）";
      if(status?.pendingGameSeconds>0){
        if(status.waitingForFrame)return "（等待下个结算节拍）";
        if(status.phase==="idle"){
          // Hosts without an origin signal retain the legacy initial hint.
          const initial=status.newWorldOpening===undefined&&status.locked===false&&!status.historicalOnlinePending&&!status.awaySuspended&&
            status.originalClockSeconds>=0&&status.originalClockSeconds<1;
          return initial?"（正在统计产量）":"（等待恢复进度）";
        }
        const source=status.currentSource?.source ?? status.sessionSource;
        if(source==="online")return "（正在恢复在线进度）";
        if(source==="offline")return "（离线结算中）";
        return "（正在恢复游戏进度）";
      }
    }
    if(status?.rateStopped)return "（自动结算暂停）";
    if(status?.clockSuspended && (value == null || !status.rateSource))return "（离线结算中）";
    if(value == null)return "更新中…";
    let label = status?.rateStale ? "上次 " : "";
    if (status?.rateSource === "offline") label = "上次离线 ";
    else if (status?.clockSuspended && status.rateSource === "online") label = "上次在线 ";
    return `（${label}${breakdown||`+${format(value)}${unit}/秒`}${relativeHint ? ` · ${relativeHint}` : ""}）`;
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
    // Updating the only text node keeps resource and counter refreshes out of
    // the child-list change path. Preserve normal replacement for mixed content.
    const first = element.firstChild;
    if (text && first?.nodeType === 3 && first === element.lastChild) {
      if (first.data !== text) first.data = text;
    } else if (element.textContent !== text) element.textContent = text;
  }
  function setBusyIfChanged(button,value) {
    const flag=value?"true":"false";
    if(button.getAttribute("aria-busy")!==flag)button.setAttribute("aria-busy",flag);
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
    // Buffer explicit purchase gestures only. The session still owns every
    // price, payment, clock boundary and acknowledgement.
    const purchaseButtons = new WeakMap();
    const purchaseQueue = [];
    const maxWaitingPurchases = 6;
    let submittingPurchase = null;
    let saveRescue;
    let trainingCombo = null;
    async function savePreferenceChange(apply, restore, onApplied) {
      try {
        if (!await apply()) return false;
        // Once the session owns the change, later commands need not wait for
        // the storage mirror. Local-only changes still serialize rollback.
        if(session)onApplied?.();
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
    function savePreference(key, value, onApplied) {
      const previous = state[key];
      return savePreferenceChange(async () => {
        if (session) {
          const accepted=session.preferenceReceipt
            ? (await session.preferenceReceipt(key,value)).status==='done'
            : (await session.preference(key,value),state[key]===value);
          if (!accepted) {
            showNotice("设置未生效，请等待当前操作结束后重试。", 4500);
            return false;
          }
        }
        else state[key] = value;
        return true;
      }, () => { state[key] = previous; }, onApplied);
    }
    const actionFacade=(group,value)=>session?session.facade(group,value):value;
    const {
      BN, ZERO, ONE, add: addBN, sub: subBN, mul: mulBN, div: divBN, pow: powBN,
      max: maxBN, abs: absBN, sum: sumBN, gt: gtBN, gte: gteBN, lt: ltBN, eq: eqBN,
      isFiniteBN, isNaNBN, toNumber: bnToNumber
    } = WIS.Core.BigNum;
    const balanceValue = key => {
      const row=session?.balanceView?.();
      return row?.display?.[key] ?? (row?.[key] ? WIS.Core.Amount.project(row[key]) : state[key]);
    };
    // Presentation only. The session always re-prices the actual transaction.
    const enoughByWindow = (key,cost) => {
      const amount=session?.balanceView?.()?.[key];
      return !!amount && WIS.Core.Amount.compare(amount,cost)>=0;
    };
    const canAffordPower = cost => WIS.Core.Resources.canAfford("power",cost)||enoughByWindow("power",cost);
    const balanceButtons = new Map();
    function updateBalanceButton(button,eligible,key,cost){
      if(!button||button===skippedRenderElement)return;
      const enough=eligible&&(key==="power"?canAffordPower(cost):
        WIS.Core.Resources.canAffordSystem("immortal",key,cost)||enoughByWindow(key,cost));
      if(eligible&&!enough)balanceButtons.set(button,{key,cost});else balanceButtons.delete(button);
      setDisabledIfChanged(button,!enough);
    }
    function updatePowerButton(button,eligible,cost){
      updateBalanceButton(button,eligible,"power",cost);
    }
    const manaQuote=cost=>({key:"mana",cost});
    const immortalPowerQuote=cost=>({key:"immortalPower",cost});

    const {
      saveState, cancelCatchUp, retryCatchUp, acknowledgeCatchUp, getCatchUpStatus, subscribeCatchUpStatus,
      notifyNewAchievements, freshDefaultState, format, formatCost, multiplyEffectGroups,
      calculateSourceGain, formatMultiplierGroups, formatElapsedTime, formatGameCalendar,
      resourceSoftcapExponent, planetSuppressionSoftcapExponent,
      formatSoftcapExponent: formatSoftcapExponentWith, activeSoftcapStages, removedSoftcapStages,
      achievementDefinitions, achievementsUnlocked, upgradesUnlocked, cultivationUnlocked,
      treasuresUnlocked, challengesUnlocked, statisticsUnlocked, hasAchievement, startChallenge,
      exitChallenge, setLastTickAt, beginImportTransaction, commitImportTransaction,
      rollbackImportTransaction, captureForegroundTime
    } = context;
  const CONFIG = WIS.Core.Config;
  const BUILD = WIS.Core.Build;
  let appDistribution = null;
  const formatSmallMultiplier = WIS.UI.Format.smallMultiplier;
  const formatFactor = WIS.UI.Reading.factor, formatStock = WIS.UI.Format.readout;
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
  const ADVANCED_REALMS = CONFIG.realms;
  const IMMORTAL_POWER_CONFIG = CONFIG.immortalPower;
  const ADVANCED_IMMORTAL_ABILITY_COSTS = IMMORTAL_POWER_CONFIG.abilityCosts;
  const EXPLORATION_BASE_MANA = CONFIG.exploration.baseMana, EXPLORATION_MINIMUM_POWER_COST = CONFIG.exploration.minimumPowerCost;
  const EXPLORATION_MANA_CURVE_CONFIG = CONFIG.exploration.manaCurve;
  const MAGIC_TREASURE_MANA_CURVE_CONFIG = CONFIG.magicTreasure.manaCurve;
  const FOCUS_SOURCE_CURVE_CONFIG = CONFIG.focus.sourceCurve;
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
    gymPotentialMultiplier, gymMultiplier, sonicMovementMultiplier, godspeedPotentialExponent,
    breathingMethodGymMultiplier, exercisePotentialMultiplier, exerciseMultiplier,
    transcendentPotentialMultiplier, transcendentMultiplier, extremeExerciseEffectMultiplier,
    naturalStrengthPotentialMultiplier, powerMultiplierGroups, powerMultiplier, challengeCompletionCount,
    challengeRewardExponent, longevityChallengeRewardMultiplier, activeChallengeLimitExponent,
    jGainExponent, powerGainExponent, superpowerExponent, applyGainExponent, additiveLevelMultiplier,
    jMultiplierGroups, preSoftcapJGainFromSources, resourceSoftcapIntegrationEvaluationAmount,
    getResourceSoftcapBreakdown, elementalizationJSource, longevityFitnessMultiplier,
    lifePowerFitnessMultiplier, myStylePotentialFitnessMultiplier, myStyleFitnessMultiplier,
    carbonLimitPotentialFitnessBonus, carbonLimitFitnessBonus, regenerationFitnessMultiplier,
    enduranceEnhancementFitnessMultiplier, fitnessMembershipCardCount, fitnessMembershipCardFitnessBonus,
    fitnessJBonus, effectiveFitnessLevel, waterPotentialJMultiplier, runningCost, fitnessLevelCap,
    rockLevelCap, trainingPowerDecayMultiplier, trainingPowerSource, ghostBrainPotentialPowerBonus,
    skySplitPotentialMultiplier, ghostBrainPowerSource, brainDomainDevelopmentExponent,
    joulesForNextBasePower, focusPowerPerSecond, focusSoftcapExponent, focusPowerGainStages,
    killingIntentJBonus, killingIntentExtractionRatio, killingIntentWaveExponent, focusPercent,
    intuitionPotentialFocusMultiplier, rockCost, rockPowerPerSecond, effectiveRockLevel,
    mountainCollapseExponent, flowUltimateIntentMultiplier, challengeAdjustedPowerSource,
    ultimateIntentPowerSource, preSoftcapPowerGainFromSources, mindDivisionCost, superLollipopCount,
    skyCrystalCount, skyCrystalRockMultiplier, cosmicFiberCount, cosmicWillCount, galaxyEffectiveExponent,
    scaleRequirementDetails, blackHoleGainLossDetails, supernaturalFirePowerMultiplier,
    resourceSoftcapBaseExponent, selfSuppressionJExponentFromBase, selfSuppressionJExponent,
    fiveSpiritStoneCount, manualScaleUpgradeHistory, achievementJBonus, train, buyRunning, buyGym,
    buyExercise, buyTranscendent, buyFocus, buyBreathingMethod, buyExtremeExercise, buyRock, buyWater,
    buyGhostBrain, buyNaturalStrength, buyMentalPower, buyLifePower, buyMyStyle, buyIntuition,
    buyGhostBack, buySonicMovement, buyCarbonLimit, buyKillingIntent, buyRockStrike,
    buyHighSpeedMetabolism, buyEnduranceEnhancement, buyBulletTime, buyDynamicFocus, buySuperPerception,
    buyInvulnerable, buyRegeneration, buySuperpower, buySuperSpeedThinking, buyMountainCollapse,
    buyMindDivision, toggleGhostBack, sonicMovementPotentialMultiplier,
    brainDomainDevelopmentPotentialExponent, killingIntentWavePotentialExponent,
    continentCollapsePotentialExponent
  } = Scale;
  const Immortal = actionFacade('immortal',WIS.Cultivation.ImmortalLogic);
  const {
    celestialDeclineExponent, immortalApertureCap, immortalPowerUnlocked, nextImmortalPowerRealmCost,
    immortalPowerProgressRatio, immortalPowerManaSuppressionExponent, immortalPowerBasePerSecond,
    immortalPowerMultiplierGroups, immortalPowerBeforeGoogolPenaltyPerSecond,
    immortalApertureLevelMultiplier, immortalApertureMilestoneMultiplier, immortalApertureMultiplier,
    lawImmortalPowerExponent, lawImmortalPowerActualExponent, lawImmortalPowerMultiplier,
    spiritCaptureReturnMultiplier, soulQualitativeChangeMultiplier, immortalPowerRegionExponent,
    selfCorpseImmortalPowerLimitExponent, daoAncestorActive, daoAncestorRequirement,
    daoImmortalPowerRatio, daoTimeLawExponent, applyDaoTimeLaw, daoAssimilationQ, daoDomainExponent,
    qiRefiningChallengeActive, circulationEffective, qiLayerRequirement, qiLayerManaSourceMultiplier,
    qiChallengeReward, trinityImmortalPowerMultiplier, unityWithDaoExponent, lawCrystalFilamentDetails,
    celestialFiveDeclineBaseExponent, celestialFiveDeclineExponent, fiveElementsTreasureCount,
    fiveElementsTreasureRawMultiplier, fiveElementsTreasureInternalExponent,
    fiveElementsTreasureMultiplierBeforeDecline, applyCelestialFiveDeclineToMultiplier,
    immortalCrystalCount, immortalCrystalMultiplier, automaticManaBeforeSuppressionPerSecond,
    automaticManaBeforeGoogolPenaltyPerSecond, advancedRealmResource, nextRealmResource,
    immortalCultivationActive, cultivationRealmLevel, cultivationRealmName, qiSpellPowerMultiplier,
    foundationSpellPowerMultiplier, greatCultivatorJMultiplier, immortalFitnessBaseMultiplier,
    baLingChiCount, manaLiquefactionManaJMultiplier, reincarnationManaJExponent, manaJRawBonus,
    magicTreasureManaExponent, magicTreasureManaCurve, trueSpiritTransformationMultiplier,
    minorTribulationPowerExponent, minorTribulationExplorationManaExponent, activeRootName,
    permanentRootDefinition, effectiveScatterRebuildLevel, nextRealmRequirementStackCount, foundationCost,
    goldenCoreCost, advancedRealmCost, breathingManaDecayMultiplier, baseBreathingManaGain,
    breathingJCurveExponent, auraControlPotentialMultiplier,
    immortalRealmDivineAbilityPotentialMultiplier, manaMultiplierGroups, bottleneckManaMultiplier,
    scatterRebuildManaMultiplier, naturalTreasureManaMultiplier, xuTianDingCount, wanYaoFanCount,
    wanYaoFanMultiplier, phantomHeavenMirrorCount, phantomHeavenMirrorLoadMultiplier,
    mysticHeavenSacredTreeCount, mysticHeavenSpiritSlayingSwordCount,
    mysticHeavenSpiritSlayingSwordExponent, tianNiPearlCount, tianNiPearlManaMultiplier,
    mysteriousGreenBottleCount, mysteriousGreenBottleMultiplier, fuBaoCount, fuBaoManaRatio,
    fuBaoExplorationManaBonus, joulesForNextBaseMana, circulationManaPerSecond, circulationPercent,
    silverTadpoleScriptExplorationExponent, minorTribulationTriggerLoad, explorationPowerCost,
    rawExplorationAmountForCost, explorationManaAmount, divineSenseMultiplier, longevityCost, qiSpellCost,
    foundationSpellCost, goldenCoreLongevityCost, longevity800Cost, heavenlyTreasureCost,
    trueSpiritTransformationCost, mysticHeavenlyTreasureCost, manualImmortalAbilityHistory,
    recordManualProgress, recordManualRealmBreakthrough, chooseCultivation, unlockQiRefining,
    minorTribulationPreviewForExploration, unlockFoundation, unlockGoldenCore, unlockAdvancedRealm,
    unlockImmortalLife, buyQiSpell, unlockCirculation, unlockManaLiquefaction, unlockTechnique,
    buyFoundationSpell, buyLongevity, buyGoldenCoreLongevity, unlockManaSolidification,
    unlockMagicTreasure, unlockMinorTechnique, unlockFlyingEscape, unlockMaterialControl,
    unlockDivineSense, unlockGreatCultivator, unlockSecondNascentSoul, buyLongevity800, unlockManaAbility,
    unlockVoidRefinementAbility, buyHeavenlyTreasure, buyTrueSpiritTransformation, scatterAndRebuild,
    reincarnate, lawImmortalPowerPotentialMultiplier, descendRealmPotentialTreasureMultiplier,
    naturalTreasureRawManaMultiplier, naturalTreasureManaDiminishingExponent,
    tianNiPearlRawManaMultiplier, tianNiPearlManaDiminishingExponent
  } = Immortal;

    const PAGE_NAMES = ["actions", "upgrades", "cultivation", "treasures", "challenges", "achievements", "statistics"];
    let activePage = "actions";
    const pageScroll = new Map();
    // Register before the resource bar observers. Their writes can dirty
    // layout again in the very same rendering step.
    let pendingPanelScroll = null, scienceReading = null;
    const panelLayout = window.ResizeObserver ? new ResizeObserver(restoreLaidOutPanel) : null;
    let settingsPosition = null;
    const compactResources=window.matchMedia?.("(max-width: 900px)");
    let phoneExpanded=false, desktopExpanded=true, focusedRows=[];
    let tokenRateHeight=0, tokenDetailUntil=0;
    let explorationHoldActive = false;
    let cancelExplorationHold = () => {};
    let activeCultivationPage = "realms";
    let viewedCultivation = null;
    let globalDirty = true;
    const dirtyPages = new Set(PAGE_NAMES);
    const structuralPages = new Set(PAGE_NAMES);
    let structureKey = "", structureRevision = 0, renderingStructure = false;
    let heavyPreviewCache = new WeakMap();
    const sourcePreviewWorks = new Map();
    let sourcePreviewAttempts = new WeakMap();
    const HEAVY_PREVIEW_REFRESH_MS = 1000;
    const dirtyCostGroupPages = new Set(["upgrades", "cultivation"]);
    let achievementsDirty = true;
    const achievementPresentation = WIS.Meta.Achievements.createPresentation(markAchievementsDirty);
    let achievementCardsCreated = false;
    let noticeTimer;
    const achievementNotices = createNoticeQueue("achievement-notice");
    const challengeNotices = createNoticeQueue("challenge-notice");
    let observedChallengeNotice = 0;
    let scaleNoticeTimer;
    let automationRenderSignature = "";
    const automationViews = new Map();
    const automationGroupViews = new Map();
    let offlineCatchUpStatus = Object.freeze({ phase: "idle", locked: false });
    let importTransaction = null, importSequence = 0;
    let importPickerReturnTimer = null;
    let importPickerAway = false;
    let offlineDialogDelayTimer = null;
    // Presentation survives the next online task; it never blocks simulation.
    let offlineAbandonPending = false;
    let attemptedConversion=null,changingRecovery=false;
    let offlineAcknowledgement = null;

    const AUTOMATION_GROUPS = Object.freeze([
      Object.freeze({ key: "general", label: "通用" }),
      Object.freeze({ key: "scale", label: "量级" }),
      Object.freeze({ key: "immortal", label: "仙道" }),
      Object.freeze({ key: "martial", label: "武道" }),
      Object.freeze({ key: "adventurer", label: "职业者" }),
      Object.freeze({ key: "mystic", label: "神秘学" }),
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
        setEnabled: (value, onApplied) => savePreference(stateKey, value, onApplied)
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
      Object.freeze({id:'high-multiverse',name:'自动升阶高阶多元',group:'general',
        description:'B7 在线按每阶费用消耗无限点数。科幻进入高阶后沿用停阶和预留设置，科幻自己的自动升阶开关独立生效。',
        isUnlocked:()=>WIS.Meta.Infinity.has(state,'B7'),isEnabled:()=>WIS.Meta.HighMultiverse.automaticEnabled(state),
        isDisabled:()=>Boolean(getCatchUpStatus().locked),setEnabled:(value,onApplied)=>savePreference('highMultiverseAutomationEnabled',value,onApplied)}),
      ...[
        ['numbers-fractal','自动升级分形','D7-1','fractalAutomationEnabled','在线时依次购买满足条件的分形。'],
        ['numbers-tree-upgrades','自动升级树构造','D7-2','treeUpgradeAutomationEnabled','在线时按节点、分枝、标签、已解锁的超构造增幅顺序持续升级；普通构造时标签需达到当前衰减阈值。拥有D9后，超构造期间可按构造点升级标签，无需推进坏序列。'],
        ['numbers-tree-super','自动进入超构造','D7-3','treeSuperAutomationEnabled','在线时满足超构造解锁条件，且进入倍率达到设定值时自动进入。判断时不计体系精通、轮回之终末和在线双倍的进度加成。拥有D8后超构造期间也产出树构造点。拥有D10时，此开关同时控制连续推进；关闭后完成当前TREE目标便停止，保留剩余进度。']
      ].map(([id,name,node,key,description])=>Object.freeze({id,name,group:'numbers',description,
        isUnlocked:()=>WIS.Meta.Infinity.has(state,node),isEnabled:()=>state[key]===true,
        isDisabled:()=>Boolean(getCatchUpStatus().locked),setEnabled: (value, onApplied) => savePreference(key, value, onApplied)
      })),
      createStoredAutomation({
        id: "martial-abilities",
        name: "武道能力自动升级",
        group: "martial",
        description: "控制武道能力，与自动兑换分开设置。穴窍自动批购至余额不足或其他能力更便宜。首次解锁由你选择。在线时只自动复购或升级已解锁过的武道能力，费用低的优先。解锁记录跨转生保留。复购长生诀也会清空已有内功和龙象修炼进度。",
        unlockAchievement: "martialHighEra",
        stateKey: "martialAbilityAutomationEnabled"
      }),
      ...[
        ["autoLearn","自动重修职业与技能","消耗成长值或神力，按当前价格优先购买便宜的已学项目。就职后会启用职业。"],
        ["autoSpecial","自动重修特殊能力","扣除等级、清空本级经验，只重新开启曾购买的专长、委托、果树、神话位阶和伊甸园。"]
      ].map(([key,name,description])=>Object.freeze({
        id:"adventurer-"+key,name,group:"adventurer",description,
        isUnlocked:()=>hasAchievement("adv24")&&WIS.Cultivation.Adventurer.active(state),
        isEnabled:()=>!!WIS.Cultivation.Adventurer.get(state)?.[key],
        isDisabled:()=>!!getCatchUpStatus().locked||!!WIS.Cultivation.Adventurer.get(state)?.heartRun,
        setEnabled:value=>advPage.setAutomation(key,value)
      })),
      ...[["enabled","神秘学自动化总开关","暂停时保留当前设置。"],...WIS.Cultivation.Mystic.taskDefinitions].map(([key,name,description])=>Object.freeze({
        id:"mystic-"+key,name,group:"mystic",description,
        isUnlocked:()=>{
          const M=WIS.Cultivation.Mystic;
          if(!M.enabled(state))return false;
          const o={x:M.get(state),s:state};
          return M.canTask(o,key)&&(key!=="enabled"||M.hasTasks(o));
        },
        isEnabled:()=>WIS.Cultivation.Mystic.taskOn(state.cultivation.systems.mystic,key),
        isDisabled:()=>!!getCatchUpStatus().locked||WIS.Cultivation.Mystic.frozen(state),
        setEnabled:value=>mysticPage.setAutomation(key,value)
      })),
      ...["qi", "body", "heart", "soul"].map((key, index) => Object.freeze({
        id: "martial-" + key,
        name: ["自动凝气", "自动锻体", "自动炼心", "自动神魂"][index],
        group: "martial",
        description: ["将可用J转为气。", "将可用战力转为体。", "将可用气、体转为心。", "将可用气、体、心转为神魂。"][index],
        isUnlocked: () => WIS.Core.Registries.isCultivationActive(state,"martial") && WIS.Cultivation.Martial.automaticUnlocked(state, key),
        isEnabled: () => Boolean(WIS.Cultivation.Martial.get(state).automation[key]),
        isDisabled: () => Boolean(getCatchUpStatus().locked),
        setEnabled: (enabled, onApplied) => {
          const martial = WIS.Cultivation.Martial;
          const previous = martial.get(state).automation[key];
          return savePreferenceChange(
            () => actionFacade('martial', martial).setAutomation(state, key, enabled),
            () => martial.setAutomation(state, key, previous), onApplied
          );
        }
      }))
    ]);
    const AUTOMATION_BY_ID = new Map(AUTOMATION_DEFINITIONS.map((definition) => [definition.id, definition]));

  function configureBuildControlledUI() {}

  // A preference can be on while the next purchase is waiting. Report only
  // provable blockers, never predict that an upcoming settlement will spend.
  const automationBrief={
    "scale-upgrades":"仅复购手动升过的强化",
    "scale-fitness":"同价时先买强化",
    "scale-rock":"同价时先买强化",
    "immortal-abilities":"仅复购手动升过的能力",
    "immortal-realms":"仅突破手动达成过的境界",
    "cultivation-selection":"无限转生后生效，已保留时跳过",
    "high-multiverse":"在线消耗无限点数，遵守科幻预留和停阶设置",
    "numbers-fractal":"在线购买已满足条件的分形",
    "numbers-tree-upgrades":"节点 → 分枝 → 标签 → 超构造增幅",
    "numbers-tree-super":"达到设定倍率时进入。D10 同时控制连续推进",
    "martial-abilities":"复购长生诀会清空内功和龙象修炼进度"
  };
  function automationWait(definition) {
    const {id,group}=definition;
    if(group==="scale"){
      if(state.powerSystem.active!=="scale")return "等待量级体系生效";
      if(id==="scale-upgrades")return Object.values(manualScaleUpgradeHistory()).some(Boolean)?"":"需先手动升级强化";
      const fitness=id==="scale-fitness";
      if(fitness&&!upgradesUnlocked())return "需先达到 1 战力";
      if(!fitness&&!state.wallUnlocked)return "需先达到爆墙";
      if(fitness?state.runningLevel>=fitnessLevelCap():state.rockLevel>=rockLevelCap())return "已达当前上限";
      const cost=fitness?runningCost():rockCost();
      return WIS.Core.Resources.canAfford("core.power",cost,state)?"":"等待 "+formatCost(cost)+" 战力";
    }
    if(group==="immortal"&&!immortalCultivationActive())return "需先启用仙道";
    if(group==="mystic"){
      const x=state.cultivation.systems.mystic,a=x?.auto;
      if(!a)return "需先启用神秘学";
      if(id!=="mystic-enabled"&&!a.enabled)return "自动化已暂停";
      if(id==="mystic-read"&&!a.studyAll&&a.read&&!x.queue.length&&!a.known&&!a.chapters&&!a.dependencies&&!a.collate)return "书单为空";
      if(id==="mystic-enter"&&x.r.every(Boolean))return "已掌握全部原理";
      if(id==="mystic-ritual"&&x.ritual===13)return "本轮主仪式已完成";
      if(id==="mystic-common"&&x.ritual<2)return "等待本轮结绳";
      if(id==="mystic-arts"&&!x.library)return "重修时生效";
      if(id==="mystic-repeat"&&x.world.stage>=x.h.world)return "已重建至最高记录";
      if(id==="mystic-world"&&!x.world.stage)return "等待本轮创世";
      if(id==="mystic-write"&&x.world.stage<4)return "等待本轮造盒";
      if(id==="mystic-inheritSubs")return "重修时生效";
    }
    if(group==="adventurer"){
      const x=WIS.Cultivation.Adventurer.get(state);
      if(id==="adventurer-autoSpecial"&&x?.god)return "登神后暂停";
      if(!x?.learned.some(i=>(i>=90)===(id==="adventurer-autoSpecial")))return "需先手动解锁";
    }
    if(id==="martial-abilities"){
      const M=WIS.Cultivation.Martial;
      if(!M.active(state))return "需先启用武道";
      if(!Object.values(M.get(state).history?.unlockedAbilities || {}).some(Boolean))return "需先手动解锁能力";
    }
    if(id==="high-multiverse"){
      if(!WIS.Meta.Infinity.has(state,"C6"))return "需先获得 C6";
      if(!WIS.Meta.HighMultiverse.eligible(state))return "等待升阶资格";
    }
    return "";
  }
  function automationReading(definition) {
    const on=definition.isEnabled(), wait=on&&automationWait(definition);
    const rows=[wait,definition.description];
    if(definition.id==="high-multiverse"&&on&&!wait){
      const v=WIS.Meta.HighMultiverse.preview(state);
      rows.push(["下一阶费用",formatCost(v.cost)+" 无限点数"]);
      if(!v.enoughCoefficient)rows.push("等待系数达标");
      if(!v.enoughPoints)rows.push("无限点数不足");
    }
    return {title:definition.name,lead:on?"已开启":"已关闭",rows,refresh:true};
  }
  function renderAutomationManager(force = false) {
    const groupsRoot = rawById("automation-groups");
    const emptyState = rawById("automation-empty");
    if (!groupsRoot || !emptyState) return;

    // This snapshot belongs to one render only. Event handlers recheck the live rules.
    const states = new Map();
    const signature = AUTOMATION_DEFINITIONS.map(definition => {
      const unlocked = definition.isUnlocked(), enabled = definition.isEnabled();
      const disabled = Boolean(definition.isDisabled?.());
      const wait=unlocked&&enabled?(disabled?"等待结算结束":automationWait(definition)):"";
      states.set(definition,{unlocked,enabled,disabled,wait});
      return [definition.id,+!!unlocked,+!!enabled,+disabled,wait].join(":");
    })
      .join("|") + "|" + String(state.treeSuperAutomationMultiplier) + "|" + state.cultivationAutomationTarget;
    if (!force && signature === automationRenderSignature) return;
    automationRenderSignature = signature;

    const unlockedDefinitions = AUTOMATION_DEFINITIONS.filter(definition => states.get(definition).unlocked);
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
          name.textContent = definition.name.replace(/^(?:武道|仙道)(能力|境界)自动/,"$1自动");
          const description = document.createElement("p");
          description.textContent = automationBrief[definition.id] || definition.description;
          const wait=document.createElement("p");
          wait.className="automation-wait";
          if(definition.id==="martial-abilities")description.className="automation-risk";
          if(definition.kind==="selection"||definition.id==="numbers-tree-super")row.classList.add("with-input");
          if(automationBrief[definition.id])WIS.UI.Reading.link(name,()=>automationReading(definition));
          copy.append(name, wait, description);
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
            for(const [value,label] of [['','关闭'],['immortal','仙道'],['martial','武道'],['science','科幻'],['adventurer','职业者'],['mystic','神秘学']]){const option=document.createElement('option');option.value=value;option.textContent=label;toggle.append(option);}
            toggle.addEventListener('change',async()=>{
              if(!definition.isUnlocked()||definition.isDisabled())return;
              const saved=await savePreference('cultivationAutomationTarget',toggle.value);
              renderAutomationManager(true);if(saved)showNotice('转生后自动选择体系已保存');
            });
          }else toggle.type = "button";
          toggle.dataset.automationId = definition.id;
          row.append(copy, toggle);
          view = { row, toggle, name, description, wait };
          automationViews.set(definition.id, view);
          const nextDefinition = definitions.slice(definitions.indexOf(definition) + 1)
            .map((next) => automationViews.get(next.id)?.row).find(Boolean);
          groupView.items.insertBefore(row, nextDefinition || null);
        }
        const {enabled,disabled,wait}=states.get(definition);
        setTextIfChanged(view.wait,wait);
        setHiddenIfChanged(view.wait,!wait);
        setHiddenIfChanged(view.description,!!wait&&definition.group==="scale");
        if(definition.id==='numbers-tree-super') {
          const input=rawById('tree-super-auto-multiplier'),apply=rawById('save-tree-super-auto-multiplier');
          if(document.activeElement!==input)input.value=String(state.treeSuperAutomationMultiplier);
          input.disabled=apply.disabled=disabled;
        }
        if(definition.kind==='selection'){
          view.toggle.value=state.cultivationAutomationTarget;view.toggle.disabled=disabled;return;
        }
        const toggle = view.toggle;
        toggle.disabled = disabled;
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
    if (diagnostic?.reason === "zero-progress") {
      return "当前状态无法继续推进。剩余时间已完整保留，可在状态恢复后重试结算。";
    }
    return `${activity}暂时无法继续。剩余时间已完整保留，可手动重试。`;
  }

  function openOfflineProgressDialog() {
    const dialog = rawById("offline-progress-dialog");
    if (dialog && !dialog.open) WIS.UI.Dialog.open(dialog);
  }

  function closeOfflineProgressDialog() {
    const dialog = rawById("offline-progress-dialog");
    if (dialog?.open) WIS.UI.Dialog.close(dialog);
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
    // single offline step first. This confirmation is for discarding online time only.
    if (offlineAbandonPending || typeof context.abandonCatchUp !== "function" ||
        (current?.awaitingStart !== true && !["running", "paused"].includes(current?.phase))) return;
    if(current.protectedBatchRetry){
      safeOperationNotice("付款未核实，放弃离线无法修复凭证。请先导出检查点并检查副本。");
      return;
    }
    const seconds = Math.max(0, Number(current.pendingClockSeconds) || 0);
    const remaining = seconds > 0 && seconds < 1 ? Number(seconds).toPrecision(3) + "秒" : formatElapsedTime(seconds);
    if (!window.confirm(`确定要放弃本次恢复尚待处理的 ${remaining} 现实时间吗？\n这段时间及其收益将永久舍弃。${current.onlinePendingGameSeconds>0?'其中包含在线积压，不会换取补偿。':''}已结算的资源、宝物和另行登记的在线时间均会保留。`)) return;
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
      void acknowledgeCompletedRecovery(latest);
      closeOfflineProgressDialog();
      showNotice("已放弃本次恢复的剩余时间。已结算收益和另行登记的在线时间均已保留。", 6000);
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
    const balance = WIS.Simulation.Compensation.usableSeconds(WIS.Simulation.Compensation.get(state).balance);
    if (credit) {
      setHiddenIfChanged(credit, !(balance > 0));
      setTextIfChanged(credit, `两倍在线收益 · 剩余 ${formatElapsedTime(balance)}`);
      const hint = "仅确认推进合格在线时间时扣额；离线及暂停等待保留额度。";
      if(credit.title!==hint)credit.title=hint;
    }
  }

  function foregroundClockDescription(status) {
    const paused = status?.foregroundClockPaused ?? (status?.pauseOrigin === 'player' || status?.awaitingStart === true);
    return paused ? '前台在线计时已暂停。' : '前台在线时间另行登记，随后按原倍率结算。';
  }

  function awaitingOfflineChoice(status) {
    return status?.awaitingStart === true && status.startReason === "reward-selection";
  }
  const setRecoveryText=(id,text)=>{const el=rawById(id);if(el)el.textContent=text;};
  const pendingRecoveryTime = seconds => seconds > 0 && seconds < 1
    ? `${Number(seconds).toPrecision(3)}秒` : formatElapsedTime(seconds);

  function renderRecoveryLabels(status, mode) {
    const {online, offline, mixed, activity, foreground} = mode;
    setRecoveryText('offline-progress-total-label',online?'本次追赶时间':offline?'本次离线时间':'本次恢复时间');
    setRecoveryText('offline-progress-pending-label',online?'待追赶':offline?'待结算':'待恢复');
    setRecoveryText('offline-pause-title',activity+'已暂停');
    const retryLabel=online?'重试追赶':'重试结算';
    setRecoveryText('retry-offline-progress',status?.retrySkip?retryLabel+'（仍失败则跳过 '+status.retrySkip.clock+' 秒）':retryLabel);
    const intro = online ? '正在处理此前积压的前台在线时间。'
      : offline ? '按离开时的速率结算离线资源与宝物进度。新增宝物效果在返回后生效。'
      : mixed ? '本次包含在线积压和实际离线时间，每段按各自的规则结算。'
      : '部分历史时间的来源无法完整确认，按存档中的任务恢复。';
    setRecoveryText('offline-progress-intro', intro + (status?.phase === 'completed' ? '' : foreground));
  }

  function renderConversionActions(status) {
    for (const id of ["convert-offline-progress", "convert-quiet-catch-up"]) {
      const button = rawById(id);
      if (button) {
        button.disabled = offlineAbandonPending || !(status?.convertibleClockSeconds > 0);
        button.hidden = !(status?.convertibleClockSeconds > 0);
        if(!button.hidden){
          const seconds=status.convertibleClockSeconds;
          const credit=seconds%60===0&&seconds>=60&&seconds<3600?seconds/60+" 分钟":pendingRecoveryTime(seconds);
          const lost=status.onlinePendingGameSeconds>0?"，同时放弃在线积压 "+pendingRecoveryTime(status.onlinePendingGameSeconds):"";
          button.textContent="放弃离线结算，换 "+credit+"在线双倍"+lost;
        }
      }
    }
    const conversionHelp=rawById('offline-conversion-help');
    if(conversionHelp)conversionHelp.hidden=!(status?.convertibleClockSeconds>0);
    return conversionHelp;
  }

  function renderRecoverySpeed(status, wallTime) {
    if (wallTime) {
      const throughput=Number(status?.actualThroughput), wait=status?.estimatedWaitSeconds;
      wallTime.textContent = "本次恢复耗时 " + Math.max(0, Number(status?.recoveryElapsedSeconds) || 0).toFixed(1) + " 秒" +
        (status?.phase==="running" ? (throughput>0 ? ` · 最近结算速度 ×${throughput.toFixed(1)}` : " · 正在测量速度") +
          (Number.isFinite(wait)&&wait>=0 ? ` · 预计等待 ${formatElapsedTime(wait)}` : " · 等待时间估算中") +
          (status?.recentFastForward?.noEffectiveMerge ? " · 近期无有效合并，正在按原帧结算" : "") : "");
    }
  }

  function renderRecoveryTimes(status, mode, elements) {
    const {activity, online, offline, mixed, source} = mode;
    const {progressBar, percent, remaining, originalTotal, originalProcessed, originalPending} = elements;
    const progress = Math.max(0, Math.min(1, Number(status?.progress) || 0));
    progressBar.setAttribute("aria-label",activity+"进度");
    progressBar.value = status?.phase === "completed" ? 1 : progress;
    percent.textContent = status?.phase === "completed" ? "100%" : `${Math.min(99.9,progress*100).toFixed(1)}%`;
    remaining.textContent = status?.phase === "completed"
      ? (online?"在线积压已追赶完成":offline?"全部离线时间已结算":"本次游戏进度已恢复")
      : (mixed ? `在线待追赶 ${pendingRecoveryTime(status?.onlinePendingGameSeconds||0)} · 离线待结算 ${pendingRecoveryTime(status?.offlinePendingGameSeconds||0)}` : source==='unknown' ? `待恢复时间 ${pendingRecoveryTime(status?.pendingGameSeconds||0)}（部分历史来源未知）`
        : `${online?'待追赶时间':'待结算游戏时间'} ${pendingRecoveryTime(Math.max(0, Number(status?.pendingGameSeconds) || 0))}`);
    originalTotal.textContent = formatElapsedTime(Math.max(0, Number(status?.originalClockSeconds) || 0));
    originalProcessed.textContent = formatElapsedTime(
      Math.max(0, Number(status?.originalProcessedClockSeconds) || 0)
    );
    originalPending.textContent = pendingRecoveryTime(
      Math.max(0, Number(status?.originalPendingClockSeconds) || 0)
    );
  }

  function renderRecoveryActions(status, awaitingStart, abandonActions, abandonButton) {
    const skip=rawById("skip-online-head");
    if(skip){
      skip.hidden=!status?.skipOnline;
      if(status?.skipOnline)skip.textContent="仅跳过 "+status.skipOnline.clock+" 秒异常在线积压";
    }
    if(status?.phase!=="paused")rawById("offline-pause-reason").textContent="";
    if (abandonActions) abandonActions.hidden = status?.protectedBatchRetry === true || (!awaitingStart && !["running", "paused"].includes(status?.phase));
    if (abandonButton) {
      abandonButton.disabled = status?.convertibleClockSeconds > 0 || status?.protectedBatchRetry === true || offlineAbandonPending || typeof context.abandonCatchUp !== "function";
      abandonButton.hidden = status?.convertibleClockSeconds > 0;
      abandonButton.textContent = "放弃剩余在线积压";
    }
  }

  function renderRecoveryPause(status, {activity, source}, title, detail) {
    title.textContent = activity+"已暂停";
    detail.textContent = (status.pauseOrigin==="player"||status.playerRetained
      ? "暂停进度保存成功后，重新打开游戏或导入该存档仍可继续结算。"
      : "待结算时间已暂停。可重试，或检查存档副本。关闭提示不会继续结算。")+(status?.convertibleClockSeconds>0?"仅尚未处理的实际离线时间可以转换为两倍在线收益。":"");
    if(status.skipOnline)detail.textContent='可以单独跳过本次异常在线片段。之后还有 '+Number((status.skipOnline.remaining-status.skipOnline.clock).toFixed(6))+' 秒，确认跳过后继续结算。';
    if(status.retrySkip)detail.textContent='重试成功会正常发放收益。同一片段再次出现相同错误时，自动跳过 '+status.retrySkip.clock+' 秒并继续结算。跳过的时间不发收益，也不增加双倍额度。';
    if(status.skipBlockedReason)detail.textContent+=' '+status.skipBlockedReason+'，暂不可跳过。';
    if(status.protectedBatchRetry)detail.textContent='宝物付款尚未核实，不能舍弃或转换。可先导出检查点，再检查副本或重试。';
    else if(status.pauseReason?.error?.code==='closed-form-batch')detail.textContent='宝物付款记录未通过校验。放弃剩余时间无法修复已有记录，请使用修复与导出。';
    rawById("offline-pause-reason").textContent = offlinePauseDescription(status.pauseReason,status.pauseOrigin,source);
  }

  function renderRecoveryPhase(status, choosing, mode, controls) {
    const {online, offline, activity, foreground} = mode;
    const {title, detail, percent, remaining, progressBar, conversionHelp, wallTime, pauseButton, abandonActions, abandonButton} = controls;
    if(choosing){
      title.textContent = "选择离线收益";
      percent.textContent = pendingRecoveryTime(status.convertibleClockSeconds);
      remaining.textContent = "可转换的离线时间";
      setRecoveryText("offline-progress-intro",foreground);
      detail.textContent = "双倍只加快自动产出和自然进度。计时与操作频率不变。";
      if(WIS.Cultivation.Science.get(state)?.remaining)
        detail.textContent += "终末契约按现实时间倒计时，转为双倍收益也会计时。若在离线期间到期，将强制清算，结算后的剩余离线时间自动转为双倍在线收益。";
      if(status.onlinePendingGameSeconds>0)
        detail.textContent += "放弃的在线积压不计入双倍时长。";
      if(conversionHelp)conversionHelp.hidden=true;
    } else if(status?.treasureRecovery?.active){
      const recovery=status.treasureRecovery;
      title.textContent='正在整理宝物进度';
      const compacting=recovery.phase==='compact';
      const done=compacting?recovery.processed:recovery.blocks-recovery.remainingBlocks;
      const total=compacting?recovery.total:recovery.blocks;
      progressBar.setAttribute('aria-label','宝物进度整理');progressBar.value=total?done/total:0;
      percent.textContent=`${compacting?'整理':'结算'} ${done} / ${total}`;
      setRecoveryText('offline-progress-intro','正在恢复历史宝物来源。游戏时间、补偿额度和原有收益均保留，整理完成后自动继续。');
      detail.textContent=compacting?'正在按原始获取和奖励倍率整理连续来源。':`剩余 ${recovery.remainingBlocks} 个结算段。`;
      if(wallTime)wallTime.textContent=foreground;
      if(abandonActions)abandonActions.hidden=false;
      if(abandonButton)abandonButton.hidden=true;
      if(pauseButton)pauseButton.hidden=false;
      for(const id of ['convert-offline-progress','offline-conversion-help']){const element=rawById(id);if(element)element.hidden=true;}
    } else if (status?.phase === "paused") {
      renderRecoveryPause(status, mode, title, detail);
    } else if (status?.phase === "completed") {
      title.textContent = activity+"完成";
      detail.textContent = "";
    } else {
      title.textContent = online?"正在追赶在线进度":offline?"正在结算离线收益":"正在恢复游戏进度";
      detail.textContent = online?"在线积压按当前可安全结算区间追赶；系统会在境界、自动化、宝物等状态变化点自动切段。在线时间不可转换为离线补偿。":
        "系统正在结算上方所列的恢复时间和收益。";
    }
    if(status.pendingDiscardClockSeconds>0)
      detail.textContent+=" 另有 "+Number(status.pendingDiscardClockSeconds.toFixed(3))+" 秒已标记舍弃，不计入可转换时间。";
  }

  function renderOfflineCatchUpStatus(status) {
    renderOnlineCompensation();
    const source=status?.sessionSource||'unknown';
    const online=source==='online',offline=source==='offline',mixed=source==='mixed';
    const activity=online?'在线进度追赶':offline?'离线收益结算':'游戏进度恢复';
    const foreground = foregroundClockDescription(status);
    const mode = {source, online, offline, mixed, activity, foreground};
    renderRecoveryLabels(status, mode);
    const conversionHelp = renderConversionActions(status);
    const wallTime = rawById("offline-progress-wall-time");
    renderRecoverySpeed(status, wallTime);
    const awaitingStart = status?.awaitingStart === true;
    const choosing = awaitingOfflineChoice(status);
    const settleButton = rawById("settle-offline-progress");
    if (settleButton) settleButton.hidden = !choosing;
    if (wallTime) wallTime.hidden = choosing;
    const pauseButton = rawById("pause-offline-progress");
    if (pauseButton) pauseButton.hidden = choosing || (status?.phase !== "running" && !awaitingStart);
    const title = rawById("offline-progress-title");
    const detail = rawById("offline-progress-detail");
    const pausePanel = rawById("offline-pause-panel");
    const abandonActions = rawById("offline-abandon-actions");
    const abandonButton = rawById("abandon-offline-progress");
    const progressBar = rawById("offline-progress-bar");
    const percent = rawById("offline-progress-percent");
    const remaining = rawById("offline-progress-remaining");
    const originalTotal = rawById("offline-progress-original-total");
    const originalProcessed = rawById("offline-progress-original-processed");
    const originalPending = rawById("offline-progress-original-pending");
    if (!title || !detail || !pausePanel || !progressBar || !percent ||
        !remaining || !originalTotal || !originalProcessed || !originalPending) return;
    renderRecoveryTimes(status, mode, {progressBar, percent, remaining, originalTotal, originalProcessed, originalPending});
    pausePanel.hidden = status?.phase !== "paused";
    renderRecoveryActions(status, awaitingStart, abandonActions, abandonButton);
    progressBar.hidden = choosing;
    const times = rawById("offline-progress-times");
    if (times) times.hidden = choosing;
    renderRecoveryPhase(status, choosing, mode, {
      title, detail, percent, remaining, progressBar, conversionHelp, wallTime, pauseButton, abandonActions, abandonButton
    });
  }

  function offlineDialogWaitMs(status) {
    // Presentation only: short foreground/back-tab debt still settles in full.
    // Keep a visible escape/retry path when even a short recovery is slow.
    return Number(status?.originalClockSeconds) >= CONFIG.offlineNoticeMinSeconds ? 0 : 2000;
  }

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
    if (status?.sessionSource === 'online' && !status.locked && !status.treasureRecovery?.active) return false;
    // The import handoff gate lasts until the running window has painted.
    if (status?.awaitingStart === true) return true;
    return status?.presentation === 'blocking' && status?.pendingGameSeconds > 0 &&
      offlineDialogWaitMs(status) <= 300;
  }
  function recoveryOwnerAvailable(status) {
    const view = session?.view?.();
    return !importTransaction && !importSave.pending && !document.hidden &&
      !session?.recoverySuspended?.() && status?.awaySuspended !== true && !view?.importHeld && !view?.frozen;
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

  function refreshRecoveryStatus() {
    handleOfflineCatchUpStatus(getCatchUpStatus());
  }

  let deferredRecoveryStart = null;
  function cancelDeferredRecoveryStart() {
    if (!deferredRecoveryStart) return;
    window.cancelAnimationFrame(deferredRecoveryStart.frame);
    window.clearTimeout(deferredRecoveryStart.timer);
    deferredRecoveryStart = null;
  }

  function scheduleAutomaticConversion(status){
    if(!status?.pendingClockSeconds){attemptedConversion=null;return;}
    if(offlineAbandonPending||!recoveryOwnerAvailable(status)||!WIS.Simulation.Offline.canAutoConvertFailure(status))return;
    const id=offlineSessionId(status)+'|'+status.phase+'|'+status.pendingClockSeconds;
    if(attemptedConversion===id)return;
    attemptedConversion=id;
    // A player retry already owns this failure and any retained suffix.
    if(changingRecovery)return;
    const owner=completionAcknowledgementOwner();
    window.setTimeout(async()=>{
      const latest=getCatchUpStatus();
      if(changingRecovery||attemptedConversion!==id||owner!==completionAcknowledgementOwner()||offlineAbandonPending||
         !recoveryOwnerAvailable(latest)||offlineSessionId(latest)!==offlineSessionId(status)||
         !WIS.Simulation.Offline.canAutoConvertFailure(latest))return;
      offlineAbandonPending=true;
      try{
        const result=await context.convertOfflineToCompensation(true);
        if(result?.converted){
          closeOfflineProgressDialog();
          showNotice('已转换为 '+formatElapsedTime(result.clockSeconds)+' 双倍在线收益额度。',5000);
        }else showNotice('未能自动转换，请手动选择。剩余时间已保留。',6000);
      }catch(e){showNotice('自动转换未确认，请检查待结算时间。',6000);}
      finally{offlineAbandonPending=false;handleOfflineCatchUpStatus(getCatchUpStatus());}
    },0);
  }
  async function startPresentedRecovery() {
    try {
      await context.startCatchUp();
    } catch (error) {
      WIS.Core.Save.diagnose("catch-up-start", error);
      safeOperationNotice(`离线结算启动失败，待结算时间已保留：${error?.message || error}`);
    }
  }
  function scheduleRecoveryAfterPaint(status) {
    if (awaitingOfflineChoice(status) || status?.awaitingStart !== true || status.phase === "paused" ||
        !recoveryOwnerAvailable(status) || deferredRecoveryStart) return;
    const pending = { state: runtime.getState(), session: offlineSessionId(status), frame: null, timer: null };
    deferredRecoveryStart = pending;
    const current = () => {
      const latest = getCatchUpStatus();
      return deferredRecoveryStart === pending && runtime.getState() === pending.state &&
        recoveryOwnerAvailable(latest) && latest.awaitingStart === true && !awaitingOfflineChoice(latest) &&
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
          void startPresentedRecovery();
        }, 0);
      });
    });
  }

  let offlineProgressRenderedAt=-Infinity, offlineProgressRenderKey=null;
  let queueSample=null;
  function foregroundMetrics() {
    const owner=completionAcknowledgementOwner(),ledger=state.core.runtime.timeLedger;
    const discarded=ledger.discardedClock||0;
    if(!queueSample||queueSample.owner!==owner||discarded<queueSample.baseline)
      queueSample={owner,baseline:discarded,peak:0};
    let clockSeconds=0,gameSeconds=0,queuedDiscardSeconds=0;
    for(const part of ledger.pendingContinuousTime||[]){
      if(part.source==='online'){clockSeconds+=part.clock;gameSeconds+=part.clock*part.speed;}
      if(part.source==='discard')queuedDiscardSeconds+=part.clock;
    }
    queueSample.peak=Math.max(clockSeconds,queueSample.peak);
    return {clockSeconds,gameSeconds,peakClockSeconds:queueSample.peak,queuedDiscardSeconds,
      discardedSinceFirstSample:discarded-queueSample.baseline,page:activePage};
  }
  function renderCatchUpNotice(offlineCatchUpStatus) {
    const notice = rawById("catch-up-notice");
    if (!notice) return;
    const paused=offlineCatchUpStatus.phase==='paused';
    const pending=offlineCatchUpStatus.pendingGameSeconds>0;
    // Preserve queue diagnostics for save rescue without notifying on pressure.
    if(!pending&&!paused&&!offlineCatchUpStatus.locked&&!offlineCatchUpStatus.treasureRecovery?.active)
      foregroundMetrics();
    const quiet=offlineCatchUpStatus.presentation!=='blocking'&&!offlineCatchUpStatus.awaitingStart;
    const showProgress=quiet&&pending&&offlineCatchUpStatus.sessionSource!=='online'&&
      !offlineCatchUpStatus.waitingForFrame&&Number(offlineCatchUpStatus.recoveryElapsedSeconds)>=1;
    setHiddenIfChanged(notice,!paused&&!showProgress);
    setHiddenIfChanged(rawById('show-paused-catch-up'),!paused);
    setHiddenIfChanged(rawById('convert-quiet-catch-up'),paused||!showProgress||!(offlineCatchUpStatus.convertibleClockSeconds>0));
    if(notice.hidden)return;
    const label=offlineCatchUpStatus.sessionSource==='offline'?'正在结算离线收益':'正在恢复游戏进度';
    const summary=paused?'恢复已暂停，剩余时间已保留。'
      :label+' · 待处理 '+formatElapsedTime(offlineCatchUpStatus.pendingGameSeconds)+'。';
    setTextIfChanged(rawById('catch-up-notice-text'),summary+foregroundClockDescription(offlineCatchUpStatus));
  }

  // Consent to free practice is local to the current owner. While the
  // recovery runner takes over, leave just its prompt reachable. Keep every
  // other branch inert and never release an inert attribute owned elsewhere.
  const practiceShields = [];
  function lockForSettlement(shell, locked) {
    for (const element of practiceShields) element.removeAttribute("inert");
    practiceShields.length = 0;
    const prompt = locked && offlineCatchUpStatus.recoveryHandoff && state.buttonConfirmationEnabled &&
      !trainingCombo?.isArmed() && rawById("training-combo-practice");
    if (!prompt || prompt.hidden || !shell.contains(prompt)) {
      shell.toggleAttribute("inert", locked);
      return;
    }
    for (let child = prompt; child !== shell; child = child.parentElement) {
      for (const other of child.parentElement.children) {
        if (other === child || other.hasAttribute("inert")) continue;
        other.setAttribute("inert", "");
        practiceShields.push(other);
      }
    }
    shell.removeAttribute("inert");
  }

  function handleOfflineCatchUpStatus(status, force=true) {
    const wasLocked = offlineCatchUpStatus.locked === true;
    offlineCatchUpStatus = status || Object.freeze({ phase: "idle", locked: false });
    if (offlineAcknowledgement && (status?.phase !== "completed" ||
        offlineAcknowledgement.owner !== completionAcknowledgementOwner() ||
        offlineAcknowledgement.id !== offlineSessionId(status))) offlineAcknowledgement = null;
    if (status?.awaitingStart !== true || status.phase === "paused" ||
        (deferredRecoveryStart && (runtime.getState() !== deferredRecoveryStart.state ||
          offlineSessionId(status) !== deferredRecoveryStart.session))) cancelDeferredRecoveryStart();
    // Only presentation is throttled. The latest status and player actions remain
    // immediate, and every phase/lock/recovery/session transition renders at once.
    const key=[status?.phase,status?.startReason,status?.locked,status?.foregroundClockPaused,status?.presentation,status?.sessionSource,status?.startedAt,status?.originalClockSeconds,status?.treasureRecovery?.active].join('|');
    const now=typeof performance!=="undefined"?performance.now():Date.now();
    if(!force&&status?.phase==='running'&&key===offlineProgressRenderKey&&now-offlineProgressRenderedAt<100)return;
    offlineProgressRenderedAt=now;offlineProgressRenderKey=key;
    window.clearTimeout(offlineDialogDelayTimer);
    offlineDialogDelayTimer = null;
    const settlementLocked = offlineCatchUpStatus.locked === true;
    document.documentElement.classList.toggle("offline-settlement-locked", settlementLocked);
    const appShell = document.querySelector(".app");
    if (appShell) {
      lockForSettlement(appShell, settlementLocked);
      if (settlementLocked) appShell.setAttribute("aria-busy", "true");
      else appShell.removeAttribute("aria-busy");
    }
    // A normal online confirmation has no dialog to update. Keep the visible
    // balance, input gate, notices and recovery transitions independent.
    const idle=!force&&status?.phase==="idle"&&!settlementLocked&&!status.awaitingStart&&
      !status.treasureRecovery?.active&&!(status.pendingGameSeconds>0)&&
      !(status.convertibleClockSeconds>0)&&!rawById("offline-progress-dialog")?.open;
    if(idle)renderOnlineCompensation();
    else renderOfflineCatchUpStatus(offlineCatchUpStatus);
    // Show newly spendable expansion credit and any contract settlement before the next tick.
    const unlockScienceActions=wasLocked&&!settlementLocked&&activePage==="actions"&&
      actionTab==="ordinary-actions"&&WIS.Cultivation.Science.active(state);
    if(unlockScienceActions||(offlineCatchUpStatus.phase==="completed"&&WIS.Cultivation.Science.get(state)?.offlineSettlement))
      runtime.call("renderAfterAction",activePage);
    scheduleAutomaticConversion(offlineCatchUpStatus);
    scheduleRecoveryAfterPaint(offlineCatchUpStatus);

    if(offlineCatchUpStatus.treasureRecovery?.active){openOfflineProgressDialog();return;}
    const quiet = offlineCatchUpStatus.phase !== "paused" && (
      (offlineCatchUpStatus.sessionSource === "online" && !settlementLocked) ||
      (offlineCatchUpStatus.presentation !== "blocking" && !offlineCatchUpStatus.awaitingStart));
    renderCatchUpNotice(offlineCatchUpStatus);
    if (quiet || offlineCatchUpStatus.phase === 'completed') {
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
      if (!(offlineCatchUpStatus.pendingGameSeconds > 0 && offlineCatchUpStatus.presentation === "blocking" &&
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
    setHiddenIfChanged(rawById("online-settlement-recovery"),!status?.stopped);
    setHiddenIfChanged(rawById("retry-online-settlement"),!status?.stopped);
    if (!status?.stopped) return;
    const reasonCode = status?.reason;
    const detail = status?.message || (reasonCode === 'online-candidate-timeout' ? '计算超时'
      : reasonCode === 'closed-form-batch' ? '宝物付款尚未核实，本步未提交。可检查或导出存档副本'
      : reasonCode === 'online-no-progress' ? '计算未能推进' : '');
    const reason = detail && reasonCode && detail !== reasonCode ? detail + '（' + reasonCode + '）' : detail || reasonCode;
    const retry=status.retryScheduled?'稍后自动重试。':'可手动重试或导出检查点。';
    const loss=status.overloadDuringFailure>0?'暂停期间另有 '+Number(status.overloadDuringFailure.toFixed(3))+' 秒按在线过载规则舍弃。':'';
    setTextIfChanged(node,'自动结算已停止，待结时间已保留。' + (reason ? '原因：' + reason + '。' : '')+retry+loss);
  }
  function performSavedAction(action, update, afterCommit) {
    if(session)return (async()=>{
      if(!beforePlayerAction()||!context.canPerformSavedAction())return false;
      try{const result=await action();if(result===false)return false;update();runtime.call("renderAfterAction",activePage);return true;}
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
      try {unchanged=before!==null && before===JSON.stringify(WIS.Core.State.toSerializable(state));} catch(snapshotError) {storage.diagnose("operation-snapshot-compare",snapshotError);}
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
    setHiddenIfChanged(byId("save-failure-panel"),!status.unsaved&&!releaseFailed);
    setTextIfChanged(byId("save-failure-message"),releaseFailed
      ? importTransaction.rollbackError?.message || "尚未解除导入冻结，请点击重试保存。"
      : status.unsaved&&WIS.Core.Save.diagnostics().slice(-4).some(d=>d.code==='closed-form-batch'||d.message?.includes('打岩等级超过'))
        ? '存档记录未通过校验。请勿刷新。打开应急导出，选择内存快照，再检查并修复副本。'
        : status.message);
    const rescue=rawById('offline-save-rescue');
    if(rescue){
      const stopped=session?.failed?.();
      const show=releaseFailed||stopped||status.unsaved;
      const reveal=rescue.hidden&&show;
      setHiddenIfChanged(rescue,!show);
      if(show){
        rawById('offline-save-message').textContent=stopped
          ? '结算线程已停止，请先恢复会话或导出进度。' : rawById('save-failure-message').textContent;
        const retry=rawById('offline-retry-save');
        retry.textContent=stopped?'恢复会话':'重试保存';
        if(reveal&&WIS.UI.Dialog.top()===rawById('offline-progress-dialog')){
          retry.focus();
          rescue.scrollIntoView({block:'nearest'});
        }
      }
    }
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
    return WIS.Core.Save.checkedText(payload);
  }

  let exportSnapshot = null,packingJob=null;
  let exportOperationBusy = false;
  function releaseExportSnapshot() {
    // A native picker can outlive the dialog. Reopening it must still
    // show the exact file submitted to the host.
    if(byId("save-export-dialog").open)return;
    if(packingJob){packingJob.cancel();packingJob=null;}
    if(exportOperationBusy)return;
    exportSnapshot=null;
    byId("save-export-text").value="";
  }
  function openSaveExport(text, filename, kind = "save", title = "导出存档") {
    if (exportOperationBusy) { WIS.UI.Dialog.open(byId("save-export-dialog")); return; }
    const progress=kind==="save"?WIS.Core.Save.progressText(text):null;
    exportSnapshot = {text, filename, kind, progress};
    byId("save-export-progress").hidden=!progress;
    byId("save-export-title").textContent = title;
    byId("save-export-text").value = text;
    byId("save-export-text-panel").hidden = true;
    // The generated envelope puts its schema before the potentially large game state.
    const fileVersion = kind === "save" && /"schemaVersion"\s*:\s*(\d+)\s*[,}]/.exec(text.slice(0, 200))?.[1];
    const packed=byId("save-export-packed"),plain=byId("save-export-file");
    const compact=kind==="save" && WIS.Core.Save.preferCompact(text);
    const formatName={
      79:"挑战前进度",80:"大数批购",81:"天材地宝账本",82:"挑战历史",
      83:"科幻进度或自动选择",84:"职业者进度或自动选择",85:"神秘学进度或自动选择",86:"含待入账余量"
    }[fileVersion];
    const hint=compact?"紧凑档需新版":"请用新版导入";
    byId("save-export-status").textContent=fileVersion==="78"
      ? hint+" · 格式 78。闪电五连鞭将在本次结算结束后入账，届时可重新导出。"
      : Number(fileVersion)>=77 ? [hint,formatName,"格式 "+fileVersion].filter(Boolean).join(" · ")
      : compact ? hint : "备份内容已固定，可保存、分享或查看完整文本。";
    packed.hidden=kind!=="save" || text.length>16*1024*1024;
    // Keep the confirmed text unchanged for copying and the plain JSON download.
    packed.textContent=compact?"保存紧凑档":"压缩备份（新版）";
    plain.textContent=compact?"普通 JSON":"保存到文件";
    packed.classList.toggle("secondary-button",!compact);
    plain.classList.toggle("secondary-button",compact);
    plain.parentNode.insertBefore(compact?packed:plain,compact?plain:packed);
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
      saveRescue.open(error);
    }
  }
  async function performSaveExport(kind) {
    if (!exportSnapshot || exportOperationBusy) return;
    let {text, filename, kind: exportKind, progress} = exportSnapshot;
    const currentOnly=kind==="progress";
    if(currentOnly){
      if(!progress||exportKind!=="save")return;
      text=progress;
      filename=filename.replace(/^WIS-/,"WIS-当前进度-");
    }
    const source=text;
    const status = byId("save-export-status");
    exportOperationBusy = true;
    try {
      const useCompact=exportKind==="save" && WIS.Core.Save.preferCompact(text);
      const pack=kind==="packed"||useCompact&&(currentOnly||kind==="share"||kind==="generic");
      if(pack){
        if(exportKind!=="save")return;
        status.textContent="正在压缩…";
        const job=packingJob=WIS.Core.Save.backupWork(useCompact?'store':'compact',text);
        let compact;
        try{
          compact=await job.result;
          if(packingJob!==job||!byId("save-export-dialog").open)return;
        }finally{if(packingJob===job)packingJob=null;}
        if(!compact){status.textContent="压缩后没有变小，请使用普通文件。";return;}
        if(compact!==text)filename=filename.replace(/^WIS-/,"WIS-压缩备份-");
        text=compact;
      }
      status.textContent = kind === "share" ? "正在打开分享…" : "请选择文件保存位置…";
      if (kind === "share") {
        await WIS.UI.NativePlatform.exportText(text, filename);
        status.textContent = "已打开分享，请自行确认接收结果；这不表示文件已保存。";
      } else if (WIS.UI.NativePlatform?.isNative()) {
        const result = await WIS.UI.NativePlatform.saveText(text, filename, kind === "generic", exportKind);
        status.textContent = result.status === "cancelled" ? "已取消保存，仍可重试或复制文本。" : "文件已保存并读回校验通过。";
      } else if (window.wisSaveHarmonyText && window.location.origin === "https://wis.invalid") {
        status.textContent = await window.wisSaveHarmonyText(text);
      } else {
        const url = URL.createObjectURL(new Blob([text], {type:"application/json"}));
        const anchor = document.createElement("a"); anchor.href = url; anchor.download = filename; anchor.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        status.textContent = "已请求浏览器下载，请确认下载结果。";
      }
      if(currentOnly)status.textContent+=" 仅含当前进度，不含旧版备份。";
      if(pack&&text!==source)status.textContent+=" 压缩备份需新版 WIS 导入。";
    } catch (error) {
      status.textContent = "导出未完成：" + error.message + "。可重试通用文件类型、分享，或复制下方完整文本。";
      byId("save-export-text-panel").hidden = false;
    } finally { exportOperationBusy = false; releaseExportSnapshot(); }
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
      cancelActiveHolds();cancelDeferredRecoveryStart();cancelExplorationPreviewWorks();
      const transaction={token:++importSequence,startedAt:Date.now(),phase,committed:false};
      importTransaction=transaction;
      // Bind both handlers before opening the native picker. It may stay
      // open for minutes, and a delayed change must never install a failed hold.
      transaction.ready=session.beginImport().then(previous=>{
        transaction.previous=previous;
        return {ok:true,previous};
      },error=>{
        if(transaction===importTransaction&&transaction.phase==='picking')
          rollbackUIImportTransaction(transaction,'import-hold-failed');
        return {ok:false,error};
      });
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

  function monitorImportRelease(transaction) {
    const dialog=rawById("import-release");
    if(!dialog||typeof dialog.showModal!=='function')return ()=>{};
    const message=rawById("import-release-message");
    let elapsed=0,previous=performance.now(),visible=!document.hidden;
    function update(){
      const now=performance.now();
      if(visible&&!document.hidden)elapsed+=now-previous;
      previous=now;visible=!document.hidden;
      if(!visible||transaction!==importTransaction||elapsed<250)return;
      if(!dialog.open)dialog.showModal();
      message.textContent='已请求取消，正在核实原存档并解除冻结。'+
       (elapsed>=30000?'仍未收到存储回执，结果未知。请保留页面并先导出副本。':
        elapsed>=8000?'仍在等待存储回执，可先检查或导出副本。':
        elapsed>=2000?'请勿重复导入或关闭页面。':'');
    }
    dialog.oncancel=e=>e.preventDefault();
    const timer=window.setInterval(update,250);
    return ()=>{window.clearInterval(timer);dialog.oncancel=null;if(dialog.open)dialog.close();};
  }

  function rollbackUIImportTransaction(transaction = importTransaction, reason = "import-cancel") {
    if(session){
      if(!transaction||transaction!==importTransaction||transaction.committed||transaction.phase==="releasing")return false;
      if(!transaction.ready){importTransaction=null;if(reason==='import-user-cancel')showNotice('已取消检查，当前进度未改变。',2200);return true;}
      session.noteImportCancellation?.(reason);
      transaction.phase="releasing";
      transaction.retirePicker?.();
      const endWait=monitorImportRelease(transaction);
      void transaction.ready.then(async result=>{
        const released=await session.rollbackImport(reason);
        return {result,released};
      }).finally(endWait).then(({result,released})=>{
        if(importTransaction!==transaction)return;
        importTransaction=null;
        handleOfflineCatchUpStatus(getCatchUpStatus());
        applyTheme();markGlobalDirty();markPagesDirty();render({forceGlobal:true,forcePage:true});
        renderSaveStatus();
        if (!result.ok&&!released) showNotice("未能开始导入，原存档未切换。"+(result.error?.message||""),6000);
        else if (transaction.rollbackError) showNotice("原进度已恢复，可以重新导入存档。", 3000);
        else if(reason==="import-user-cancel"||reason.startsWith("import-picker-"))showNotice("已取消导入，原进度已恢复。",1800);
      },error=>{
        if (transaction!==importTransaction) return;
        transaction.phase="release-failed";
        WIS.Core.Save.noteFailure(error,"尚未解除导入冻结，请点击重试保存。");
        showNotice("尚未解除导入冻结，请点击重试保存。",6000);
      }).catch(error=>WIS.Core.Save.diagnose("import-release-view",error));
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
    clearPageScroll();
    settingsPosition = null;
    actionTab = "ordinary-actions";
    if ((activePage === "upgrades" && !upgradesUnlocked()) ||
        (activePage === "achievements" && !achievementsUnlocked()) ||
        (activePage === "cultivation" && !cultivationUnlocked()) ||
        (activePage === "treasures" && !treasuresUnlocked()) ||
        (activePage === "challenges" && !challengesUnlocked()) ||
        (activePage === "statistics" && !statisticsUnlocked())) {
      switchPage("actions", { deferRender: true });
    }
  }

  function openImportProgress(transaction) {
    const dialog = rawById("import-progress-dialog");
    const cancel = rawById("cancel-import");
    const elapsed = rawById("import-elapsed");
    const wait=rawById("import-wait"),inspect=rawById("import-inspect");
    let phaseMs=0,previous=performance.now(),visible=!document.hidden;
    const steps = [...dialog.querySelectorAll("li")];
    const started = performance.now();
    let current = -1, cancelled = false, closed = false, interrupt;
    const stopped = new Promise(resolve => { interrupt = resolve; });
    const updateTime = () => {
      const now=performance.now();
      if(visible&&!document.hidden)phaseMs+=now-previous;
      previous=now;visible=!document.hidden;
      if(wait&&inspect){
        wait.hidden=current!==4||phaseMs<2000;
        inspect.hidden=wait.hidden||phaseMs<8000;
        if(!wait.hidden)wait.textContent=phaseMs>=30000?'存储回执尚未返回，切换结果未知。请保留页面，先导出副本。':
          phaseMs>=8000?'正在核实保存结果。可先检查或导出副本。':'正在核实保存结果，请勿重复操作。';
      }
      elapsed.textContent = "已耗时 " + ((performance.now() - started) / 1000).toFixed(1) + " 秒";
    };
    function advance(index) {
      if (index <= current) return;
      current = index;phaseMs=0;previous=performance.now();
      steps.forEach((step, i) => {
        step.dataset.status = i < index ? "done" : i === index ? "current" : "waiting";
        if (i === index) step.setAttribute("aria-current", "step");
        else step.removeAttribute("aria-current");
      });
      // The backup and owner switch are a single non-cancellable operation.
      cancel.disabled = index === 4;
      cancel.textContent = cancel.disabled ? "正在写入，请稍候" : "取消导入";
      updateTime();
    }
    function stop() {
      if (cancel.disabled || transaction !== importTransaction || transaction.committed) return;
      cancelled = true;
      cancel.disabled = true;
      interrupt();
    }
    advance(0);
    WIS.UI.Dialog.open(dialog);
    cancel.onclick = stop;
    dialog.oncancel = event => { event.preventDefault(); stop(); };
    const timer = window.setInterval?.(updateTime, 100);
    return {
      advance,
      wait: promise => Promise.race([promise, stopped]),
      get cancelled() { return cancelled; },
      close() {
        if (closed) return;
        closed = true;
        window.clearInterval?.(timer);
        cancel.onclick = dialog.oncancel = null;
        WIS.UI.Dialog.close(dialog);
      }
    };
  }

  function backupBeforeImport(previous, transaction, file) {
    // Back up the confirmed old state before replacing either progress or pending time.
    const backupOptions={offlineRecoveryOverride: previous.recovery, pendingTrainingCombo: previous.pendingTrainingCombo, trainingComboPrefix: previous.trainingComboPrefix,
      capturedAt: transaction.startedAt, preserveExisting: file?.preserveBackup === true};
    try{
      if(session)return WIS.Core.Save.prepareBackup(previous.state,backupOptions);
      WIS.Core.Save.backup(previous.state,{...backupOptions,storageTransaction:previous.storage});
    }
    catch(error){
      if(!session||!['Ambiguous legacy paid batches','打岩等级超过已购强化的历史上限'].includes(error.message))throw error;
      if(!file?.fromRecovery&&!window.confirm('当前进度不能正常保存。是否先保留一份未经校验的修复前备份，再导入所选存档？取消可保留当前进度。'))throw error;
      WIS.Core.Save.rescueBackup(previous.state,backupOptions);
    }
  }

  function presentImportedSession(imported, prepared, migrationNotice) {
    const {mirrorSaved} = imported;
    if (imported.presentationPending) {
      WIS.UI.Dialog.close(byId("settings-dialog"));
      showNotice("新存档已写入，界面尚未恢复。请重试保存以载入新进度。",6000);
      return;
    }
    markCostGroupsDirty();markGlobalDirty();markPagesDirty();applyTheme();
    ensureImportedPageUnlocked();
    WIS.UI.Dialog.close(byId("settings-dialog"));handleOfflineCatchUpStatus(getCatchUpStatus());render({forceGlobal:true,forcePage:true});
    const restoredStatus=getCatchUpStatus();
    const notice=restoredStatus.phase==="paused"?"存档已导入，剩余时间已保留，可手动重试。":
      restoredStatus.pendingGameSeconds>0&&prepared.offlineRecovery?.paused?"存档已导入，正在继续上次未完成的结算。":"存档已导入";
    showNotice((mirrorSaved?notice:"存档已导入，本地存档副本尚未确认。请重试保存")+migrationNotice,mirrorSaved&&!migrationNotice?1400:6000);
  }

  function installLocalImport(prepared, previous, timer) {
    // Retires any previous import/recovery session: generation bump, queue
    // clear, runner/promise release and the awaiting-start gate all reset, so
    // no old runner or wait state can be inherited by the new save.
    cancelCatchUp();
    runtime.setState(prepared.state);
    WIS.Meta.TreasureProgress.ensure(runtime.getState());
    resetAchievementPresentation();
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
    context.prepareImportRecovery(prepared.offlineRecovery, prepared.pendingTrainingCombo === true);
    timer.step("prepareRecovery");
    setLastTickAt(Date.now());
    context.completePlayerAction();
    saveState({ importCommit: true, storageTransaction: previous.storage });
    timer.step("save");
  }

  function presentLocalImport(timer, migrationNotice) {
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
    showNotice((!pending ? "存档已导入"
      : paused ? "存档已读取，离线结算保留为暂停状态，可在离线窗口重试"
      : "存档已读取，正在恢复离线进度")+migrationNotice, pending||migrationNotice ? 6000 : 1400);
    if (!paused) notifyNewAchievements();
    timer.step("present");
    timer.finish();
  }

  function reportImportFailure(error, transaction, stage, switched, inputText, installed, mirrorSaved) {
    const detail = error?.message || error;
    if (installed) {
      // Never roll back a committed state for a presentation failure.
      const copyStatus = mirrorSaved ? "" : "本地存档副本尚未确认，请重试保存。";
      showNotice(`存档已导入，但界面更新失败：${detail}。${copyStatus}`, 6000);
    } else if (error?.code === "import-restore-unconfirmed") {
      transaction.phase = "release-failed";
      transaction.rollbackError = error;
      WIS.Core.Save.noteFailure(error, error.message);
      showNotice(error.message, 6000);
    } else {
      rollbackUIImportTransaction(transaction, switched ? "import-install-failed" : `import-${stage}-failed`);
      if (!session) achievementPresentation.reset();
      if (transaction.rollbackError) showNotice("导入失败，原进度已恢复到内存，但存档恢复失败，存在未保存进度：" + (transaction.rollbackError.message || transaction.rollbackError), 6000);
      else if(stage==="prepare"&&inputText&&saveRescue?.offer&&
              (error?.code==='recovery-invalid'||['Ambiguous legacy paid batches','打岩等级超过已购强化的历史上限'].includes(error?.message))){
        saveRescue.offer(inputText,error);
      }
      else if(stage==="prepare"&&error?.code==="legacy-payment-deficit"){
        const name=WIS.Meta.Treasures.definitions[error.treasureKey]?.name||"宝物";
        showNotice(`${name}的历史付款与余额不一致，未替换当前进度。请保留原文件。`,8000);
      }
      else if (switched) showNotice(`导入失败，存档未完成安装，原进度和待结算时间已保留：${detail}`, 6000);
      else if (error?.code === "import-backup-pending") showNotice("导入失败，原进度已保留。旧备份已单独保护，请恢复存储写入后重新打开游戏。",8000);
      else if (error?.code === "import-backup") showNotice(`导入失败，导入前备份写入失败。原进度已保留。详情：${detail}`,6000);
      else if (stage === "install") showNotice(`导入失败，本地活动存档写入失败。原进度已保留，可以重试。详情：${detail}`, 6000);
      else if (stage === "backup") showNotice(`导入失败，原进度的本地备份写入失败。原进度已保留，可以重试。详情：${detail}`, 6000);
      else if (stage === "hold") showNotice(`暂时无法开始导入，请重试。详情：${detail}`, 6000);
      else if (stage === "read") showNotice(`导入失败，无法读取存档文件，原进度未改变：${detail}`, 6000);
      else showNotice(`导入失败，存档格式或内容无效，原进度未改变：${detail}`, 6000);
    }
  }

  async function importSave(file) {
    if (importSave.pending || ["releasing","release-failed"].includes(importTransaction?.phase)) { showNotice("正在导入，请等待当前操作完成。"); return; }
    // A preflight candidate has no authority over the live session. Only
    // freeze after its last validation, before capturing a fresh backup.
    const lateHold=session&&file?.preflight&&!importTransaction;
    const transaction = lateHold ? (importTransaction={token:++importSequence,phase:'reading',
      owner:session.displayOwner(),startedAt:Date.now(),committed:false}) : importTransaction || beginUIImportTransaction("reading");
    if (!transaction) { showNotice("无法开始导入：另一个导入事务尚未结束。", 4000); return; }
    transaction.phase = "reading";
    importSave.pending = true;
    let previous = transaction.previous;
    let switched = false, installed = false, mirrorSaved = true;
    let protectedOwner = null, progress, inputText;
    let stage = session ? "hold" : "read";
    const timer = createImportTimer();
    traceImportLifecycle("read-start", { token: transaction.token });
    try {
      progress = openImportProgress(transaction);
      const active = () => !progress.cancelled && transaction === importTransaction && !transaction.committed;
      if (session&&!lateHold) {
        const ready=await progress.wait(transaction.ready);
        if(progress.cancelled)return;
        if(!ready.ok)throw ready.error;
        if(transaction!==importTransaction||transaction.phase!=="reading")return;
        previous=ready.previous;
      }
      stage = "read";
      let text = await progress.wait(readSaveFileText(file));
      if (!active()) return;
      timer.step("read");
      stage = "parse";
      progress.advance(1);
      // Let the dialog paint and accept cancellation before synchronous JSON parsing.
      await new Promise(resolve => window.setTimeout(resolve, 0));
      if (!active()) return;
      let parsed;
      const decode=WIS.Core.Save.backupWork('expand',text);
      try{text=await progress.wait(decode.result);}finally{decode.cancel();}
      if (!active()) return;
      inputText=text;
      try { parsed = JSON.parse(text); } catch (error) {
        throw Error(`存档不是有效的JSON文本（${error?.message || error}）`);
      }
      timer.step("parse");
      stage = "prepare";
      progress.advance(2);
      const work=WIS.Core.Save.prepareWork(parsed,{isCurrent:active});
      let prepared;
      try{while(!work.advance({maximumOperations:512,deadline:performance.now()+3}).done){
        if(work.phase?.()==="organizing")progress.advance(3);
        await new Promise(resolve=>window.setTimeout(resolve,0));
        if (!active()) return;
      }prepared=work.result();}
      finally{work.cancel();}
      timer.step("prepare");
      const lost=prepared.legacyBacklogDiscarded;
      const migrationNotice=lost&&(lost.pendingGameSeconds||lost.unquantified)?
        "。旧版迁移已舍弃约 "+Number(lost.pendingGameSeconds.toFixed(3))+" 秒待结游戏时间"+(lost.unquantified?"，另有无法量化的部分":""):"";
      if(lateHold){
        if(session.displayOwner()!==transaction.owner)throw Error('检查期间进度已切换');
        cancelActiveHolds();cancelDeferredRecoveryStart();cancelExplorationPreviewWorks();
        stage="hold";transaction.startedAt=Date.now();
        transaction.ready=session.beginImport().then(previous=>({ok:true,previous}),error=>({ok:false,error}));
        const ready=await progress.wait(transaction.ready);
        if(progress.cancelled||importTransaction!==transaction)return;
        if(!ready.ok)throw ready.error;
        previous=transaction.previous=ready.previous;
      }
      progress.advance(4);
      if (!session && WIS.Core.Save.getLoadError()) {
        stage = "hold";
        protectedOwner = await context.acquireProtectedImportOwner();
      }
      stage = "backup";
      const backup=backupBeforeImport(previous, transaction, file);
      timer.step("backup");
      stage = "install";
      if (protectedOwner) {
        WIS.Core.Save.stageProtectedImport(text, previous.storage);
        // Keep the temporary UI frozen and the writer lock held until unload.
        // Only the next page, after starting the formal session, reports normal.
        transaction.phase = "reloading";
        window.location.reload();
        transaction.committed = true;
        installed = true;
        WIS.Core.Save.finishStorageTransaction(previous.storage);
        return;
      }
      if(session){
        const imported=await session.importPrepared(prepared,backup);
        mirrorSaved=imported.mirrorSaved;
        transaction.committed=true;importTransaction=null;installed=true;
        stage = "present";
        progress.close();
        presentImportedSession(imported, prepared, migrationNotice);
        return;
      }
      switched = true;
      installLocalImport(prepared, previous, timer);
      commitUIImportTransaction(transaction);
      installed = true;
      window.WIS_BOOT?.ready({mode:WIS.Core.Save.sessionPolicy().mode});
      stage = "present";
      progress.close();
      // --- import transaction ends here; settlement is its own lifecycle ---
      presentLocalImport(timer, migrationNotice);
    } catch (error) {
      // Notices are hosted by the active dialog. Close progress before reporting the outcome.
      progress?.close();
      if (!installed && (transaction !== importTransaction || transaction.committed)) return;
      timer.step(stage);
      timer.finish();
      WIS.Core.Save.diagnose(`import-${stage}`, error);
      reportImportFailure(error, transaction, stage, switched, inputText, installed, mirrorSaved);
    } finally {
      progress?.close();
      if (protectedOwner && !installed) protectedOwner.close();
      if (!importTransaction || importTransaction === transaction) importSave.pending = false;
      if (importTransaction === transaction && !transaction.committed && transaction.phase !== "release-failed") {
        const restored = rollbackUIImportTransaction(transaction, progress?.cancelled ? "import-user-cancel" : "import-finalize");
        if (restored && progress?.cancelled && !session) showNotice("已取消导入，原进度已恢复。", 1800);
      }
      handleOfflineCatchUpStatus(getCatchUpStatus());
    }
  }

  async function resetGame() {
    if (importTransaction || importSave.pending) { showNotice("正在导入，请等待当前操作完成后再重置。", 4000); return false; }
    if (context.canPerformSavedAction?.() === false) return false;
    if (!window.confirm("确定要清空全部游戏进度和个性化设置吗？")) return;
    if (!session && WIS.Core.Save.getLoadError()) {
      const fresh = WIS.Core.Save.envelope(freshDefaultState(), false, {offlineRecoveryOverride:null});
      return importSave({text: async () => JSON.stringify(fresh), preserveBackup:true});
    }
    if(session){
      try{await session.beginImport();await session.importPrepared({state:freshDefaultState(),offlineRecovery:null});WIS.Core.Save.clearVerifiedBackups();clearPageScroll();activePage="actions";activeCultivationPage="realms";markGlobalDirty();markPagesDirty();applyTheme();switchPage("actions");
        WIS.UI.Dialog.close(byId("settings-dialog"));
        showNotice(WIS.Core.Save.status().unsaved?"游戏已重置，存档副本尚未确认。":"游戏已重置");}
      catch(error){showNotice(error.message,6000);}return;
    }
    cancelCatchUp();
    runtime.setState(freshDefaultState());
    WIS.Meta.TreasureProgress.ensure(runtime.getState());
    context.completePlayerAction();
    resetAchievementPresentation();
    runtime.call("resetTransientAccumulators");
    markCostGroupsDirty();
    markAchievementsDirty();
    markGlobalDirty();
    markPagesDirty();
    setLastTickAt(Date.now());
    clearPageScroll();
    actionTab = "ordinary-actions";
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

  function createNoticeQueue(id) {
    const queue = [];
    let timer = null;
    function showNext() {
      if (timer !== null || !queue.length || document.hidden || document.querySelector("dialog[open]")) return;
      const notice = rawById(id);
      const names=queue.shift();
      rawById(id + "-name").textContent=names;
      if(id==="achievement-notice"){
        const effects={"战力 1":"已开放强化","闪电五连鞭":"可长按锻炼","体系大成":"已开放兼修",
          "爆城":"已开放强化自动升级","真爆国":"已开放健身和打岩自动升级","高武时代":"已开放武道能力自动升级",
          "真宇宙结构":"战力达到 1e100 可开启大数","树":"在行动页查看无限转生","兼修":"已开放大罗兼修挑战",
          "体系精通":"不同体系首次达到单体可叠加","练起来":"已开放统计","爆砖":"每项成就 +0.1 J/秒","真爆砖":"健身等级上限 +20"};
        const info=rawById("achievement-notice-effect");
        const rewards=names.split("、").map(name=>effects[name]).filter(Boolean);
        info.textContent=rewards.slice(0,2).join(" · ");
        info.hidden=!rewards.length;
      }
      notice.classList.add("show");
      timer = window.setTimeout(() => {
        notice.classList.remove("show");
        timer = window.setTimeout(() => { timer = null; showNext(); }, 120);
      }, 2800);
    }
    return {
      showNext,
      push(names) {
        const text = [...new Set(names.filter(Boolean))].join("、");
        if (text) { queue.push(text); showNext(); }
      },
      clear() {
        queue.length = 0;
        if (timer === null) return;
        window.clearTimeout(timer);
        timer = null;
        rawById(id).classList.remove("show");
      }
    };
  }

  function resumeNotices() {
    challengeNotices.showNext();
    achievementNotices.showNext();
  }

  function resetAchievementPresentation() {
    trainingCombo?.reset();
    achievementPresentation.reset();
    achievementNotices.clear();
    challengeNotices.clear();
    observedChallengeNotice = session?.view?.()?.challengeNotice?.serial || 0;
    if (!session) WIS.Meta.Challenges.takeWins(state);
  }

  function showAchievementNotice(names) {
    if (!runtime.isProjection()) achievementNotices.push(names);
  }

  function challengeNoticeName({key, repeat}) {
    if (key === "advNobleHeart") return "高贵的心灵";
    const challenge = CHALLENGE_DEFINITIONS[key];
    const name = challenge?.name || (/^reality\d+$/.test(key) &&
      WIS.Cultivation.RealityConfig.trials[Number(key.slice(7))]?.[0].split("\n")[0]);
    if (!name) return "";
    if (repeat) return name + "（重复通关）";
    if (key === "daluoCultivation") return `${name}（已通关 ${state.meta.infinity.daluoVictories.length} 个体系）`;
    if (key === "qiRefiningHundredThousandYears" && state.activeChallenge === key)
      return name + "（可继续修炼）";
    if (challenge?.maxCompletions > 1)
      return `${name}（${WIS.Meta.Challenges.completionCount(state, key)} / ${challenge.maxCompletions}）`;
    return name;
  }

  function syncChallengeNotices() {
    // Confirmed session frames may redraw many times for the same win.
    if (!runtime.canPresentState()) return;
    const notice = session?.view?.()?.challengeNotice;
    if (session && (!notice || notice.serial === observedChallengeNotice)) return;
    const wins = session ? notice.wins : WIS.Meta.Challenges.takeWins(state);
    if (!wins) return;
    observedChallengeNotice = notice?.serial || 0;
    challengeNotices.push(wins.map(challengeNoticeName));
    // A win can be confirmed before the next throttled resource paint.
    // Refresh just the existing hint so its text matches the live click target.
    if(wins.length&&rawById("next-scale-progress")?.hasAttribute("data-reading"))renderScaleGoal();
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
    const switching = pageName !== activeCultivationPage;
    if(switching){rememberScroll();cancelActiveHolds();runtime.call('cancelDeferredAction','route');cancelExplorationPreviewWorks();}
    activeCultivationPage = pageName;
    renderCultivationPage();
    structuralPages.add("cultivation");
    dirtyCostGroupPages.add("cultivation");
    runtime.call("renderImmediately", "cultivation");
    if (switching) restorePageScroll();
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

  function syncNavigationLayout() {
    const wide = !compactResources?.matches;
    const bar = document.querySelector(".game-bar");
    const sidebar = document.querySelector(".sidebar");
    const panel = document.querySelector(".resource-panel");
    const focused = panel.contains(document.activeElement) ? document.activeElement : null;
    // The shared bar's ResizeObserver measures the full desktop stack.
    if (wide) {
      sidebar.appendChild(panel);
      bar.appendChild(sidebar);
    } else {
      document.querySelector(".main-panel").before(sidebar);
      bar.appendChild(panel);
    }
    const info = rawById("portrait-settings-info");
    const links = document.querySelector(".version-actions");
    if (info && links && links.parentElement !== info) info.appendChild(links);
    syncResourceMode();
    // Moving the panel detaches its active control. A delayed width change
    // can also hide the row that just regained focus after a dialog closed.
    if (focused && !document.hidden && document.activeElement === document.body) {
      const target = focused.getClientRects().length ? focused : byId("toggle-resource-panel");
      target.focus({preventScroll:true});
    }
  }

  function scrollKey() {
    if (activePage === "actions") return "actions/" + actionTab;
    if (activePage === "cultivation") {
      const system = displayedCultivation();
      if (system === "science") return "cultivation/science";
      const tab = system === "martial" ? martialPage.family() : activeCultivationPage;
      return "cultivation/" + system + "/" + tab;
    }
    if (activePage === "statistics") return rawById("statistics-current-panel").hidden ? "stats/total" : "stats/current";
    if (activePage === "upgrades") return "upgrades/" + (infinityPage.isUpgrades() ? "infinite" : "ordinary");
    return activePage;
  }
  function clearPageScroll() {
    cancelPanelScroll();
    scienceReading = null;
    pageScroll.clear();
  }
  function cancelPanelScroll() {
    if (!pendingPanelScroll) return;
    pendingPanelScroll = null;
    panelLayout.disconnect();
  }
  function restoreLaidOutPanel(entries) {
    const pending = pendingPanelScroll;
    if (!pending || !entries.some(entry => entry.target === pending.panel)) return;
    cancelPanelScroll();
    if (pending.key !== scrollKey() || pending.panel.hidden || !pending.panel.isConnected) return;
    let y = pending.y;
    // Hide-completed and automation can add or remove a milestone above
    // the reader. Preserve its screen position while the same row exists.
    if (pending.key === "cultivation/science" && scienceReading) {
      const row = pending.panel.querySelector('.sci-milestone[data-level="' + scienceReading.level + '"]');
      const rect = row?.getBoundingClientRect();
      if (rect?.height) y = window.scrollY + rect.top - scienceReading.top;
    }
    window.scrollTo(0, y);
  }
  function restoreSystemScroll(selected) {
    // The panel has just become visible. ResizeObserver runs after its first
    // layout and before paint, without forcing layout in the click task.
    if (!panelLayout || !compactResources?.matches) return restorePageScroll();
    cancelPanelScroll();
    const key = scrollKey(), panel = rawById(selected + "-progress");
    pendingPanelScroll = { panel, key, y: pageScroll.get(key) || 0 };
    panelLayout.observe(panel);
  }
  function rememberScroll() {
    // An intermediate panel in a burst of switches hasn't been painted yet.
    // Its current scrollY still belongs to the page we just left.
    if (pendingPanelScroll) {
      cancelPanelScroll();
      return;
    }
    const key = scrollKey(), y = window.scrollY;
    pageScroll.set(key, y);
    if (key === "cultivation/science") {
      // Read the old, still laid-out view before touching the new panel.
      // Store only the level and offset, never a detached list or card.
      const row = y > 0 && panelLayout && compactResources?.matches &&
        document.elementFromPoint(window.innerWidth / 2, window.innerHeight * 0.6)?.closest(".sci-milestone");
      scienceReading = row ? { level:row.dataset.level, top:row.getBoundingClientRect().top } : null;
    }
  }
  function restorePageScroll() { window.scrollTo(0, pageScroll.get(scrollKey()) || 0); }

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

    const restoreScroll = pageName !== activePage && !deferRender;
    if (restoreScroll) rememberScroll();
    if (pageName !== activePage) {
      cancelPanelScroll();
      cancelActiveHolds();
      if (activePage === "actions" || pageName === "actions") martialPage.leaveActions();
    }
    if (activePage === "treasures" && pageName !== activePage) {
      if (treasureFrame !== null) window.cancelAnimationFrame(treasureFrame);
      treasureFrame = null;
      treasureRenderOwner = null;
      treasureMemoState = null;
      treasureMemo.clear();
      pendingTreasureRows.clear();
    }
    activePage = pageName;
    structuralPages.add(pageName);
    if (pageName === "achievements" && !achievementCardsCreated) markAchievementsDirty();
    navItems.forEach((button) => {
      const current = button.dataset.page === pageName;
      button.classList.toggle("active", current);
      if (current) button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    });
    document.querySelectorAll(".page").forEach((page) => {
      page.classList.toggle("active", page.id === `${pageName}-page`);
    });
    if (deferRender) {
      markGlobalDirty();
      markPagesDirty(pageName);
    } else runtime.call("renderImmediately", pageName);
    if (restoreScroll) restorePageScroll();
  }

  // These controls belong to the permanent shell, just like their listeners.
  // No lazy page or system view is retained here.
  const navItems = document.querySelectorAll(".nav-item");
  const systemPanelButtons = document.querySelectorAll("[data-system-panel]");
  const systemChoices = [
    ["仙道","immortal"],["武道","martial"],["科幻","science"],["职业者","adventurer"],["神秘学","mystic"]
  ].map(([name,id]) => {
    const card = document.querySelector(`[data-cultivation-card="${name}"]`);
    return {name,id,card,button:card.querySelector("button"),intro:card.querySelector("p").textContent};
  });

  function updateNavigation() {
    for (const button of navItems) {
      switch (button.dataset.page) {
        case "upgrades": setHiddenIfChanged(button,!upgradesUnlocked()); break;
        case "cultivation": setHiddenIfChanged(button,!cultivationUnlocked()); break;
        case "treasures": setHiddenIfChanged(button,!treasuresUnlocked()); break;
        case "challenges": setHiddenIfChanged(button,!challengesUnlocked()); break;
        case "achievements": setHiddenIfChanged(button,!achievementsUnlocked()); break;
        case "statistics": setHiddenIfChanged(button,!statisticsUnlocked()); break;
      }
    }
  }

  function upgradeReading(row, preview, note, price) {
    const reading=WIS.UI.Reading, amount=reading.amount, bought=row.classList.contains("purchased");
    const id=preview.id, effect=preview.textContent.replace(/^(?:当前|解锁后)：/,"");
    const title=row.querySelector("h2").textContent;
    const rows=[note?.textContent,!bought && price?.textContent], detail=[];
    if(preview.title&&!rows.includes(preview.title))rows.push(preview.title);
    const beforeCost=!bought&&id==="gym-preview";
    if(beforeCost)rows.push("按扣费前的战力试算。支付后，倍率随剩余战力变化。");
    if(id==="ghost-back-preview")rows.push(bought?state.ghostBackActive?"当前已激活":"当前未激活":"升级后可在行动页开关。");
    const resources=new Set();
    if(id==="gym-preview"||id==="exercise-preview"){
      const gym=id==="gym-preview", key=gym?"power":"joules", name=gym?"战力":"J";
      const E=WIS.Core.Effects;
      const magnitude=E.productionMagnitude(E.dynamicResourceQuantity(state,key),1);
      const factor=gym?breathingMethodGymMultiplier():extremeExerciseEffectMultiplier();
      const extra=gym?sonicMovementMultiplier():factor;
      const base=gym?gymPotentialMultiplier():exercisePotentialMultiplier();
      detail.push(["当前"+name,amount(balanceValue(key))],
        !eqBN(balanceValue(key),E.dynamicResourceValue(state,key)) && ["计算用"+name,amount(E.dynamicResourceValue(state,key))],
        ["log₁₀(1 + "+name+")",amount(magnitude)],
        ["基础倍率",(gym?"1.25 + 0.5":"1.1 + 0.1")+" × "+amount(magnitude)],
        gym && !WIS.Core.BigNum.eq(factor,1) && ["呼吸法","×"+reading.factor(factor)],
        !WIS.Core.BigNum.eq(extra,1) && [gym?"音速移动":"极限运动","×"+reading.factor(extra)],
        ["J 获取","×"+reading.factor(mulBN(base,extra))]);
      resources.add(key);
    }
    if(/健身|气的J|J |J获取|跑步|运动/.test(effect+note?.textContent))resources.add("joules");
    if(/战力|打岩|集中/.test(effect+note?.textContent))resources.add("power");
    if(!bought && price?.textContent.includes("战力")){
      resources.add("power");
      if(id!=="gym-preview")rows.push(["当前战力",amount(balanceValue("power"))]);
    }
    const prefix=beforeCost||id==="ghost-back-preview"?"":bought?"生效中 · ":"升级后 · ";
    return {title,lead:prefix+effect,rows,detail,resources:[...resources],refresh:true};
  }
  // Use only labels and prices already present in the catalogue. Browsing a
  // collapsed group must not trigger a quote or activate a purchase control.
  function linkCatalogGroups(root, ordinary = false) {
    for (const summary of root.querySelectorAll(".upgrade-group > summary:not(.has-group-rule)")) {
      const caption = summary.querySelector("span > b");
      const note = summary.querySelector("span > small");
      const list = summary.nextElementSibling;
      if (!caption || !note || !list?.classList.contains("item-list")) continue;
      const title = caption.textContent;
      const heading = WIS.UI.Reading.groupTitle(summary,title,()=>{
        const rows = [];
        for (const item of list.children) {
          if (item.hidden) continue;
          const name = item.querySelector("h2")?.textContent;
          if (!name) continue;
          const action = item.querySelector(".purchase-control .primary-button");
          const price = action?.dataset.price || item.querySelector(".purchase-control small")?.textContent;
          const done = item.classList.contains("purchased");
          if (ordinary) rows.push([name,done ? "已升级" : price || action?.textContent || "查看条件"]);
          else rows.push(name);
        }
        const description = note.textContent;
        return {title:caption.textContent,lead:!description.includes("、")||!rows.length?description:"",
          rows:ordinary?rows:[rows.join("、")]};
      });
      note.parentNode.hidden = true;
      heading.textContent = "";
      heading.append(caption);
    }
  }

  function linkImmortalCatalog(root) {
    linkCatalogGroups(root);
    for (const item of root.querySelectorAll("article.item-row")) {
      const title = item.querySelector("h2"), note = item.querySelector(".item-content > p");
      if (!title || !note || title.hasAttribute("data-reading")) continue;
      const control = item.querySelector(".purchase-control");
      const preview = control?.querySelector('span[id$="-preview"]');
      if (item.id === "natural-treasure-ability") {
        note.hidden = true;
        const progress = control.querySelector("#natural-treasure-chance"), rule = progress.nextElementSibling;
        progress.hidden = rule.hidden = true;
        WIS.UI.Reading.link(title,()=>({
          title:title.textContent,lead:note.textContent,refresh:true,resources:["mana"],
          rows:[control.querySelector("#natural-treasure-level").textContent,progress.textContent,rule.textContent]
        }),"查看有效探寻进度和倍率");
        continue;
      }
      // Retain costs, drawbacks, reset warnings and breakthrough conditions.
      if (preview && !/longevity|reincarnation|scatter-rebuild|tribulation|root-ability/.test(item.id)
        && !/重置|扣除|清空|失去|不再|寿命|永久消耗|封印|不可逆/.test(note.textContent)) note.hidden = true;
      // The first stage repeats its unlock in a separate status line.
      if (item.id === "qi-refining-stage") {
        const summary = document.createElement("p");
        summary.textContent = "开放法力、吐纳 · 健身 ×5 · 解除爆墙软上限";
        note.hidden = true;
        note.after(summary);
        control.querySelector("span").hidden = true;
      }
      WIS.UI.Reading.link(title,()=>{
        const rows = Array.from(control?.querySelectorAll(":scope > span,:scope > small")||[])
          .filter(el=>!el.hidden).map(el=>el.textContent.trim()).filter(Boolean);
        const resources = [];
        for (const [name,key] of [["法力","mana"],["仙灵力","immortal-power"],["战力","power"],["J","joules"]]) {
          if (rows.some(value=>value.includes(name))) resources.push(key);
        }
        return {title:title.textContent,lead:note.textContent,rows,resources,refresh:true};
      },"查看效果与条件");
    }
  }

  function initUpgradeReading(reading,list) {
    const sourceCards=new Set(["focus-preview","ghost-brain-preview","killing-intent-preview","elementalization-preview","ultimate-intent-preview"]);
    for(const row of list.querySelectorAll('article[id$="-upgrade"]')){
      const preview=row.querySelector('[id$="-preview"]');
      const price=row.querySelector(".purchase-control > small");
      if(!preview || row.id==="mind-division-upgrade" || !price)continue;
      price.classList.add("single-price");
      const button=row.querySelector(".purchase-control > button.primary-button");
      if(button && price.textContent.trim().startsWith("消耗 ")){
        button.dataset.price=price.textContent.trim().slice(3);
        price.hidden=true;
      }
      if(sourceCards.has(preview.id))continue;
      const note=row.querySelector(".item-content p");
      row.classList.add("single-upgrade");
      // A static unlock example is wrong for restored or previously bought upgrades.
      preview.textContent="…";
      row.querySelector(".item-content").append(preview);
      reading.link(preview,()=>upgradeReading(row,preview,note,price),"查看"+row.querySelector("h2").textContent+"效果");
    }
  }
  function initActionReading(reading) {
    for(const id of ["running","rock"]) {
      const running=id==="running";
      reading.link(rawById(id+"-level"),()=>{
        const bought=running?state.runningLevel:state.rockLevel;
        const cap=running?fitnessLevelCap():rockLevelCap(),level=running?effectiveFitnessLevel():effectiveRockLevel();
        const pendingRock=!running&&bought===0;
        return {title:running?"健身":"打岩",lead:pendingRock?"打岩尚未升级":"按 "+format(level)+" 级计算收益",
          rows:[["已升级",format(bought)+" 级"],["当前升级上限",format(cap)+" 级"],
            bought<cap?["下一级",formatCost(running?runningCost():rockCost())+" 战力"]:"达到升级上限，暂时不能再升。",
            !pendingRock && level!==bought && "生效等级已计入额外加成。"],
          sources:[running?"fitness":"rock"],resources:running?["joules","power"]:["power"],refresh:true};
      });
    }
  }

  function updateOneTimeUpgrade(rowId, buttonId, purchased, cost, prerequisiteMet = true) {
    const row = byId(rowId);
    const button = byId(buttonId);
    toggleClassIfChanged(row, "purchased", purchased);
    setTextIfChanged(button, purchased ? "已升级" : button.dataset.price ? "升级\n"+button.dataset.price : "升级");
    updatePowerButton(button, !purchased && prerequisiteMet, cost);
  }

  function updateOneTimeUnlock(rowId, buttonId, unlocked, affordable) {
    const row = byId(rowId);
    const button = byId(buttonId);
    toggleClassIfChanged(row, "purchased", unlocked);
    setTextIfChanged(button, unlocked ? "已解锁" : "解锁");
    if(affordable?.key)updateBalanceButton(button,!unlocked,affordable.key,affordable.cost);
    else {
      balanceButtons.delete(button);
      setDisabledIfChanged(button,unlocked||!affordable);
    }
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

  function ensureAchievementCards(definitions) {
    const container = rawById("achievement-list");
    if (achievementCardsCreated || container.children.length > 0) {
      achievementCardsCreated = true;
      return;
    }
    WIS.UI.Cards.renderAchievementCards(container,definitions||achievementDefinitions(),{
      hideCompleted:state.hideUnlockedAchievements,reward:achievementSummary,bind:attachAchievementReading
    });
    achievementCardsCreated = true;
    return true;
  }

  // Register actions once. The DOM belongs to the first view of each tab,
  // not to session startup or a background realm breakthrough.
  const realmBindings = [];
  function prepareImmortalPage(page) {
    if (xiuzhenPage.mountPage(page)) {
      linkImmortalCatalog(rawById(page === "realms" ? "qi-path-realms" : "qi-path-abilities"));
      if (page === "realms") {
        for (const {id, action} of realmBindings) bindRealmButton(id, action);
      } else {
        rawById("scatter-rebuild").addEventListener("click", scatterAndRebuild);
        rawById("reincarnate").addEventListener("click", reincarnate);
      }
      markCostGroupsDirty("cultivation");
    }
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
      bindPurchaseButton(id, () => session?session.withManual({kind:'immortal',key},action):recordManualProgress(manualImmortalAbilityHistory,key,action), key.endsWith('Level'));
    });
  }

  function ensureAdvancedRealmAbilityGroups() {
    if (activePage !== "cultivation" || activeCultivationPage !== "abilities" ||
        displayedCultivation() !== "immortal" || !rawById("qi-path-abilities")) return false;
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
            <article class="item-row" id="perfected-technique-ability" data-sort-cost="${IMMORTAL_COSTS.perfectedTechnique}"><div class="item-content"><h2>功法大成</h2><p>使周天最终比例 ×1.5。</p></div><div class="purchase-control"><span id="perfected-technique-preview">解锁后：周天比例 ×1.5</span><small>消耗 ${formatCost(IMMORTAL_COSTS.perfectedTechnique)} 法力</small><button id="unlock-perfected-technique" class="primary-button" type="button">解锁</button></div></article>
            <article class="item-row" id="heaven-earth-aura-ability" data-sort-cost="${IMMORTAL_COSTS.heavenEarthAura}"><div class="item-content"><h2>天地元气</h2><p>使吐纳 J 曲线指数 +0.25。</p></div><div class="purchase-control"><span id="heaven-earth-aura-preview">解锁后：吐纳 J 曲线指数 +0.25</span><small>消耗 ${formatCost(IMMORTAL_COSTS.heavenEarthAura)} 法力</small><button id="unlock-heaven-earth-aura" class="primary-button" type="button">解锁</button></div></article>
            <article class="item-row" id="divine-ability-mastery-ability" data-sort-cost="${IMMORTAL_COSTS.divineAbilityMastery}"><div class="item-content"><h2>神通通神</h2><p>使全部法力获取 ×2.5。</p></div><div class="purchase-control"><span id="divine-ability-mastery-preview">解锁后：全部法力 ×2.5</span><small>消耗 ${formatCost(IMMORTAL_COSTS.divineAbilityMastery)} 法力</small><button id="unlock-divine-ability-mastery" class="primary-button" type="button">解锁</button></div></article>
            <article class="item-row" id="dual-infant-unity-ability" data-sort-cost="${IMMORTAL_COSTS.dualInfantUnity}"><div class="item-content"><h2>双婴合一</h2><p>使周天法力来源 ^1.08。</p></div><div class="purchase-control"><span id="dual-infant-unity-preview">解锁后：周天法力来源 ^1.08</span><small>消耗 ${formatCost(IMMORTAL_COSTS.dualInfantUnity)} 法力</small><button id="unlock-dual-infant-unity" class="primary-button" type="button">解锁</button></div></article>
            <article class="item-row" id="aura-into-body-ability" data-sort-cost="${IMMORTAL_COSTS.auraIntoBody}"><div class="item-content"><h2>元气入体</h2><p>使健身 J 来源 ×20，并提高40级健身上限。</p></div><div class="purchase-control"><span id="aura-into-body-preview">解锁后：健身 J ×20；健身上限 +40</span><small>消耗 ${formatCost(IMMORTAL_COSTS.auraIntoBody)} 法力</small><button id="unlock-aura-into-body" class="primary-button" type="button">解锁</button></div></article>
            <article class="item-row" id="external-incarnation-ability" data-sort-cost="${IMMORTAL_COSTS.externalIncarnation}"><div class="item-content"><h2>身外化身</h2><p>使梵圣真魔功的独立战力来源 ×5。</p></div><div class="purchase-control"><span id="external-incarnation-preview">解锁后：梵圣真魔功 ×5</span><small>消耗 ${formatCost(IMMORTAL_COSTS.externalIncarnation)} 法力</small><button id="unlock-external-incarnation" class="primary-button" type="button">解锁</button></div></article>
            <article class="item-row" id="demon-realm-journey-ability" data-sort-cost="${IMMORTAL_COSTS.demonRealmJourney}"><div class="item-content"><h2>魔界之游</h2><p>使普通探寻法力来源 ×5，并使仙道宝物进度获取 ×3。</p></div><div class="purchase-control"><span id="demon-realm-journey-preview">解锁后：普通探寻 ×5；仙道宝物进度获取 ×3</span><small>消耗 ${formatCost(IMMORTAL_COSTS.demonRealmJourney)} 法力</small><button id="unlock-demon-realm-journey" class="primary-button" type="button">解锁</button></div></article>
            <article class="item-row" id="return-to-origin-ability" data-sort-cost="${IMMORTAL_COSTS.returnToOrigin}"><div class="item-content"><h2>返本归元</h2><p>使 J 区域结果 ^1.02。</p></div><div class="purchase-control"><span id="return-to-origin-preview">解锁后：J 区域 ^1.02</span><small>消耗 ${formatCost(IMMORTAL_COSTS.returnToOrigin)} 法力</small><button id="unlock-return-to-origin" class="primary-button" type="button">解锁</button></div></article>` : "";
      const mahayanaAbilities = realm.key === "mahayana" ? `
            <article class="item-row" id="natal-magic-treasure-ability" data-sort-cost="${IMMORTAL_COSTS.natalMagicTreasure}"><div class="item-content"><h2>本命法宝</h2><p>将法宝法力曲线的前期边际由0.65提高至0.80，并随法力提高平滑衰减至后期边际0.76。</p></div><div class="purchase-control"><span id="natal-magic-treasure-preview">解锁后：前期边际 ^0.80，平滑衰减至 ^0.76</span><small>消耗 ${formatCost(IMMORTAL_COSTS.natalMagicTreasure)} 法力</small><button id="unlock-natal-magic-treasure" class="primary-button" type="button">解锁</button></div></article>
            <article class="item-row" id="perfected-technique-completion-ability" data-sort-cost="${IMMORTAL_COSTS.perfectedTechniqueCompletion}"><div class="item-content"><h2>功法圆满</h2><p>使周天最终比例 ×1.5。</p></div><div class="purchase-control"><span id="perfected-technique-completion-preview">解锁后：周天比例 ×1.5</span><small>消耗 ${formatCost(IMMORTAL_COSTS.perfectedTechniqueCompletion)} 法力</small><button id="unlock-perfected-technique-completion" class="primary-button" type="button">解锁</button></div></article>
            <article class="item-row" id="roam-spirit-world-ability" data-sort-cost="${IMMORTAL_COSTS.roamSpiritWorld}"><div class="item-content"><h2>纵横灵界</h2><p>每秒获得当前一次完整探寻收益的0.02%，包括法力、有效探寻量与宝物判定，不消耗战力。</p></div><div class="purchase-control"><span id="roam-spirit-world-preview">解锁后：每5000秒等效完成1次当前探寻</span><small>消耗 ${formatCost(IMMORTAL_COSTS.roamSpiritWorld)} 法力</small><button id="unlock-roam-spirit-world" class="primary-button" type="button">解锁</button></div></article>
            <article class="item-row" id="descend-realm-ability" data-sort-cost="${IMMORTAL_COSTS.descendRealm}"><div class="item-content"><h2>降界</h2><p>根据当前战力提高仙道宝物进度获取，最高 ×10。</p></div><div class="purchase-control"><span id="descend-realm-preview">解锁后：仙道宝物进度获取随战力提高</span><small>消耗 ${formatCost(IMMORTAL_COSTS.descendRealm)} 法力</small><button id="unlock-descend-realm" class="primary-button" type="button">解锁</button></div></article>
            <article class="item-row" id="mystic-heavenly-treasure-ability" data-sort-cost="${IMMORTAL_COSTS.mysticHeavenlyTreasure[0]}"><div class="item-content"><h2>玄天灵宝</h2><p>可升3级，依次解锁永久烙印：仙道·幻天镜、仙道·玄天圣树、仙道·玄天斩灵剑。</p></div><div class="purchase-control"><span id="mystic-heavenly-treasure-level">当前：0/3级</span><small id="mystic-heavenly-treasure-cost">消耗 ${formatCost(IMMORTAL_COSTS.mysticHeavenlyTreasure[0])} 法力</small><button id="buy-mystic-heavenly-treasure" class="primary-button" type="button">升级</button></div></article>
            <article class="item-row" id="nascent-soul-completion-ability" data-sort-cost="${IMMORTAL_COSTS.nascentSoulCompletion}"><div class="item-content"><h2>元婴大成</h2><p>使周天法力来源额外 ^1.08。</p></div><div class="purchase-control"><span id="nascent-soul-completion-preview">解锁后：周天法力来源 ^1.08</span><small>消耗 ${formatCost(IMMORTAL_COSTS.nascentSoulCompletion)} 法力</small><button id="unlock-nascent-soul-completion" class="primary-button" type="button">解锁</button></div></article>
            <article class="item-row" id="spirit-travel-void-ability" data-sort-cost="${IMMORTAL_COSTS.spiritTravelVoid}"><div class="item-content"><h2>神游太虚</h2><p>将强化小天劫负荷门槛由1500提高至150000。</p></div><div class="purchase-control"><span id="spirit-travel-void-preview">解锁后：强化小天劫门槛 1500 → 150000</span><small>消耗 ${formatCost(IMMORTAL_COSTS.spiritTravelVoid)} 法力</small><button id="unlock-spirit-travel-void" class="primary-button" type="button">解锁</button></div></article>
            <article class="item-row" id="golden-seal-script-ability" data-sort-cost="${IMMORTAL_COSTS.goldenSealScript}"><div class="item-content"><h2>金篆文</h2><p>使法力区域获取 ×8。</p></div><div class="purchase-control"><span id="golden-seal-script-preview">解锁后：法力区域 ×8</span><small>消耗 ${formatCost(IMMORTAL_COSTS.goldenSealScript)} 法力</small><button id="unlock-golden-seal-script" class="primary-button" type="button">解锁</button></div></article>` : "";
      const trueImmortalAbilities = realm.key === "trueImmortal" ? `
            <article class="item-row purchased" id="ascend-immortal-world-ability" data-sort-cost="0"><div class="item-content"><h2>飞升仙界</h2><p>真仙自带。小天劫完全失效并清空负荷；仙道宝物进度获取 ×3。</p></div><div class="purchase-control"><span id="ascend-immortal-world-preview">等待真仙</span><button class="primary-button" type="button" disabled>真仙自带</button></div></article>
            <article class="item-row" id="immortal-spirit-power-ability" data-sort-cost="0"><div class="item-content"><h2>仙灵力</h2><p>根据当前法力自动获得仙灵力，不消耗法力。</p></div><div class="purchase-control"><span id="immortal-spirit-power-preview">等待真仙</span><small>费用：免费</small><button id="immortal-spirit-power-state" class="primary-button" type="button" disabled>等待真仙</button></div></article>
            <article class="item-row" id="undying-primordial-spirit-ability" data-sort-cost="${ADVANCED_IMMORTAL_ABILITY_COSTS.undyingPrimordialSpirit}"><div class="item-content"><h2>不灭元神</h2><p>使周天法力来源额外 ^1.03。</p></div><div class="purchase-control"><span id="undying-primordial-spirit-preview">解锁后：周天法力来源 ^1.03</span><small>消耗 ${formatCost(ADVANCED_IMMORTAL_ABILITY_COSTS.undyingPrimordialSpirit)} 仙灵力</small><button id="unlock-undying-primordial-spirit" class="primary-button" type="button">解锁</button></div></article>
            <article class="item-row" id="immortal-aperture-ability" data-sort-cost="${IMMORTAL_POWER_CONFIG.immortalAperture.baseCost}"><div class="item-content"><h2>仙窍</h2><p>可升36级；每级使仙灵力 ×1.10，每6级额外 ×1.25。</p></div><div class="purchase-control"><span id="immortal-aperture-level">当前：0/36级</span><small id="immortal-aperture-cost">消耗 ${formatCost(IMMORTAL_POWER_CONFIG.immortalAperture.baseCost)} 仙灵力</small><button id="buy-immortal-aperture" class="primary-button" type="button">升级</button></div></article>
            <article class="item-row" id="xuan-immortal-body-ability" data-sort-cost="${ADVANCED_IMMORTAL_ABILITY_COSTS.xuanImmortalBody}"><div class="item-content"><h2>玄仙之躯</h2><p>使梵圣真魔功最终独立来源 ^1.40。</p></div><div class="purchase-control"><span id="xuan-immortal-body-preview">解锁后：梵圣真魔功 ^1.40</span><small>消耗 ${formatCost(ADVANCED_IMMORTAL_ABILITY_COSTS.xuanImmortalBody)} 仙灵力</small><button id="unlock-xuan-immortal-body" class="primary-button" type="button">解锁</button></div></article>
            <article class="item-row" id="law-ability" data-sort-cost="${ADVANCED_IMMORTAL_ABILITY_COSTS.law}"><div class="item-content"><h2>法则</h2><p>当前法力越多，法则对仙灵力获取的加成越高。法力极高时，加成的增长指数逐渐接近 0.80。法则之丝与法则亲和可加强此效果。</p></div><div class="purchase-control"><span id="law-preview">解锁后：根据法力提高仙灵力</span><small>消耗 ${formatCost(ADVANCED_IMMORTAL_ABILITY_COSTS.law)} 仙灵力</small><button id="unlock-law" class="primary-button" type="button">解锁</button></div></article>` : "";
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
    linkImmortalCatalog(template.content);
    container.appendChild(template.content);
    const spiritTransformationGroup = rawById("spirit-transformation-abilities");
    if (spiritTransformationGroup?.nextElementSibling !== container) {
      container.parentElement.insertBefore(spiritTransformationGroup, container);
    }
    markCostGroupsDirty("cultivation");
    bindCreatedAdvancedAbilityButtons();
    return true;
  }

  function compactCalendar(seconds) {
    const {secondsPerDay}=CONFIG.calendar;
    const years=seconds/(secondsPerDay*360);
    return years>=10 ? "约 "+Math.floor(years).toLocaleString("zh-CN")+" 游戏年" : formatGameCalendar(seconds);
  }
  function durationReading(current) {
    const seconds=Math.max(0,current?state.reincarnationElapsedSeconds:state.totalElapsedSeconds);
    const whole=Math.floor(seconds), {secondsPerDay}=CONFIG.calendar;
    const year=secondsPerDay*360, years=Math.floor(whole/year);
    return {title:current?"本轮用时":"累计用时",lead:formatElapsedTime(seconds),
      rows:[["累计秒数",seconds.toLocaleString("zh-CN",{maximumFractionDigits:3})+" 秒"],
        ["游戏历", (years?years.toLocaleString("zh-CN")+"年":"")+formatGameCalendar(whole%year)],
        "每推进 1 秒，游戏历前进 1 分钟。每月 30 天，每年 12 个月。",
        current && "散功、仙道轮回、挑战重置和无限转生会重置本轮用时与通用资源记录。冒险者转生不重置本轮用时。",
        current && "修真资源和宇宙系数按本次无限转生统计，高阶多元只统计当前阶。"],refresh:true};
  }
  function achievementSummary(a) {
    const tip={
      systemMastery:"开放兼修，额外体系会降低收益指数。",
      systemProficiency:"分形×4、G×2、构造点×3、超构造进度 ×1.2。",
      lightningFiveWhip:"可长按锻炼",
      powerOne:"开放强化",
      trainingUp:"开放统计"
    }[a.key];
    if(a.key==="systemProficiency")return tip+(a.reward.match(/当前 .+$/)?.[0]||"");
    return tip||a.reward;
  }
  function achievementRewardDetails(entry) {
    const detail=[entry.reward];
    if(entry.key==="mahayana"){
      detail.push("补齐转世次数、转世效果、永久灵根和法力 J 奖励。不会额外获得散功的强化保留。");
      if(entry.completed)detail.push(["当前仙道",WIS.Core.Registries.isCultivationActive(state,"immortal")?"已生效":"未生效，启用时补齐"]);
    }else if(entry.key==="adv7"){
      detail.push("冒险者主动转生保留世界树。无限转生或挑战入场重置世界树后，需要重新种植。");
    }else if(entry.key==="adv9"){
      detail.push("冒险者主动转生保留回廊。重置职业者进度后，需要重新满足等级和战力条件。",
        "回廊与 5000 级的自我进化共用持续成长收入，不重复计算。");
    }else if(entry.key==="adv10"){
      detail.push("两种达成方式都要求★魔王在结算时生效。达成后，击败量加成不再要求启用该职业。");
    }else if(WIS.Cultivation.AdventurerConfig.inheritanceTiers.some(t=>entry.key==="adv"+t.id)){
      const A=WIS.Cultivation.Adventurer,C=WIS.Cultivation.AdventurerConfig;
      const tier=A.inheritance(state),x=A.get(state);
      detail.push(["当前传承",tier?C.achievements[tier.id][0]+" · "+tier.percent+"%":"尚未获得传承比例"]);
      if(tier&&x&&!x.heartRun){
        if(A.trial(state,4))detail.push(["本关传承","禁用，转生从 1 级开始"]);
        else{
          if(A.active(state)&&A.rebirthStatus(state,x).visible)
            detail.push(["主动转生起点",x.high+" 级 × "+tier.percent+"% → "+A.rebirthLevel(state,x)+" 级"]);
          detail.push(["普通挑战可继承",A.inheritedGrowth(state,x)+" 成长值"]);
        }
      }
      detail.push("传承只取已获得的最高档，不叠加。等级和成长值均向下取整。",
        "主动转生按本次冒险最高等级计算，最低 1 级。普通挑战从 1 级开始，累计成长值包含已花费的部分。",
        "无限挑战和「空白的履历」不继承成长值。「空白的履历」内主动转生也从 1 级开始。");
    }
    return detail;
  }
  function attachAchievementReading(achievement,card) {
    const body=card.querySelector(".achievement-reward strong");
    WIS.UI.Reading.link(body,()=>{
      const entry=achievementDefinitions().find(a=>a.key===achievement.key)||achievement;
      return {title:entry.name,lead:entry.completed?"已达成":"未达成",rows:[["条件",entry.description]],
        detailTitle:"奖励",detail:achievementRewardDetails(entry),resources:entry.key==="brick"?["joules"]:[],refresh:true};
    },"查看"+achievement.name+"的完整条件与奖励");
  }
  function renderAchievements() {
    if (!achievementsDirty) return;
    const achievements = achievementDefinitions();
    const unlockedCount = achievements.filter(a=>a.completed).length;
    if(!ensureAchievementCards(achievements)){
      for(const achievement of achievements){
        const card=byId("achievement-"+achievement.key);
        card.classList.toggle("completed",achievement.completed);
        setTextIfChanged(card.querySelector(".achievement-state"),achievement.completed?"已达成":"未达成");
        setTextIfChanged(card.querySelector(".achievement-reward strong"),achievementSummary(achievement));
        setHiddenIfChanged(card,state.hideUnlockedAchievements&&achievement.completed);
      }
      WIS.UI.Cards.updateCatalogGroupCounts(byId("achievement-list"),"成就");
    }
    byId("achievement-unlocked-count").textContent = String(unlockedCount);
    byId("achievement-total-count").textContent = String(achievements.length);
    const filterButton = byId("toggle-achievement-filter");
    filterButton.textContent = state.hideUnlockedAchievements ? "显示全部成就" : "隐藏已解锁成就";
    filterButton.setAttribute("aria-pressed", String(state.hideUnlockedAchievements));
    achievementsDirty = false;
  }

  const previewFailures=new Set();
  // Only isolate read-only cards. Session actions and settlement must still fail closed.
  function renderChallenge(challengeKey,idPrefix){
    isolateCard(challengeKey,byId(idPrefix+'-challenge'),()=>drawChallenge(challengeKey,idPrefix));
  }
  function isolateCard(challengeKey,card,draw){
    try{
      draw();
      previewFailures.delete(challengeKey);
    }catch(error){
      card.hidden=true;
      if(!previewFailures.has(challengeKey)){
        WIS.Core.Save.diagnose('challenge-preview',error);
        previewFailures.add(challengeKey);
      }
    }
  }
  function exitConsequence(key) {
    if (!key) return "";
    if (CHALLENGE_DEFINITIONS[key]?.ringReset) return state.meta.infinity.outerRecords?"退出时按条件恢复挑战记录":"没有封存的入场记录";
    if (CHALLENGE_DEFINITIONS[key]?.resetLevel === "infinity") return "退出不恢复";
    const label = WIS.Meta.Challenges.exitLabel(state,key);
    return label === "放弃并恢复" ? "放弃恢复入场时重置的进度" :
      label === "退出并结算" ? "退出时结算纪录" : "退出保留本轮进度";
  }
  function challengeRules() {
    return {title:"挑战与退出规则",lead:"普通挑战入场会重置行动、强化与体系进度。",
      rows:[["通关","保留挑战中取得的进度"],["放弃并恢复","只恢复入场时重置的项目"],
        "六项基础科幻挑战也适用。旧存档若没有恢复点，退出后保留本轮进度。",
        ["退出并结算","无龙心法、炼气十万年"],["现实挑战","退出回到主线"],
        ["文明重演","可手动结算，无限转生前自动结算"],["快速","退出不恢复"],["圆环之理、大罗兼修","仅按条件恢复挑战记录"]],
      detailTitle:"纪录保留",
      detail:["历史最高与有效纪录分开保存。奖励按有效纪录计算。",
        "普通无限转生、洗点和快速入场需要「一证永证」才保留体系挑战。圆环和大罗期间暂时清空旧记录，通关或退出时按当时的「一证永证」和无限强化恢复。新旧成绩取较高值。"]};
  }
  function challengeTarget(key,card) {
    // Read only the target line. Adjacent hidden unlock notes are not part of the goal.
    const line=card?.querySelector('[id$="-target"], .item-content > p');
    const text=line?.textContent.trim();
    if(text&&/^(?:本次|下次)?目标[： ·]/.test(text))
      return text.replace(/^(?:本次|下次)?目标[： ·]+/,"").replace(/。$/,"");
    return WIS.UI.ProgressGoal.challengeGoal(state,key);
  }
  function initChallengeReading(reading) {
    reading.link(rawById("challenge-rules"),challengeRules);
    for (const card of rawById("challenge-list").querySelectorAll("[data-challenge-key]")) {
      const key=card.dataset.challengeKey, def=CHALLENGE_DEFINITIONS[key];
      if(!def || !card.id.endsWith("-challenge"))continue;
      const heading=card.querySelector("h2"),note=card.querySelector(".item-content p");
      if(!heading||!note)continue;
      const original=note.textContent.replace(/；/g,"。");
      card.classList.add("challenge-brief");
      reading.link(heading,()=>({
        title:def.name+" · 挑战规则",lead:original,rows:[
          ["进度",card.querySelector('[id$="-progress"]')?.textContent?.replace(/^完成：/,"")],
          card.querySelector('[id$="-target"]')?.textContent || card.querySelector(".challenge-goal")?.textContent,
          card.querySelector('[id$="-limit"]')?.textContent,
          card.querySelector('[id$="-reward"]')?.textContent,
          key==="solarPower" && "阴阳相生从 ^1.04 起步，对方达到恒星时为 ^1.12，之后缓慢趋近 ^1.20。",
          state.activeChallenge===key?exitConsequence(key):"入场会重置行动、强化与体系进度。"],
        detailTitle:"各次目标",detail:def.requiredScaleIndices?.map((n,i)=>["第 "+(i+1)+" 次",SCALE_THRESHOLDS[n].name])
      }));
      const control=card.querySelector(".purchase-control");
      for(const field of ["target","limit","reward"]){
        const line=control.querySelector('[id$="-'+field+'"]');
        if(line)heading.parentElement.append(line);
      }
      const shortRule={solarPower:"J 与战力相互压制，叠加福、禄、寿初级限制",
        galaxy:"动态 J、战力强化无效，叠加福、禄、寿中级限制",
        blackHole:"自身收益衰减，吞噬会提高量级门槛"}[key];
      if(shortRule) {
        const brief=document.createElement("small");
        brief.className="challenge-rule";brief.textContent=shortRule;
        card.querySelector('[id$="-limit"]').after(brief);
      }
      if(key!=="qiRefiningHundredThousandYears"&&!key.startsWith("sever")) {
        note.hidden=true;
        if(!card.querySelector('[id$="-target"]')){
          const el=document.createElement("small");
          el.className="challenge-goal";
          heading.after(el);
        }
      }
    }
  }
  function drawChallenge(challengeKey, idPrefix) {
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
      setTextIfChanged(byId(`${idPrefix}-progress`), `历史最高：炼气${format(Math.max(recordedBest,state.meta.challenges.qiLayerHistory||0),0)}层 · 有效 ${format(recordedBest, 0)}层${finished ? "（目标已达成）" : ""}`);
      byId(`${idPrefix}-limit`).hidden = !active;
      setTextIfChanged(byId(`${idPrefix}-limit`), active
        ? `本轮炼气${format(currentLayer, 0)}层；下一层要求 ${format(qiLayerRequirement(currentLayer + 1))} 法力`
        : "");
      setTextIfChanged(byId(`${idPrefix}-reward`), active
        ? `若现在退出，有效吐纳法力倍率 ×${format(qiChallengeReward(projectedBest))}`
        : `退出按最高层结算，有效吐纳法力倍率 ×${format(qiChallengeReward(recordedBest))}`);
      setTextIfChanged(button, active ? WIS.Meta.Challenges.exitLabel(state, challengeKey) : finished ? "重复挑战\n刷新最高层" : "开启挑战");
      button.disabled = state.activeChallenge !== null && !active;
      return;
    }

    const completedDisplay = finished && !active;
    toggleClassIfChanged(card,"challenge-complete",completedDisplay);
    const brief=card.querySelector(".challenge-rule");
    if(brief) {
      setHiddenIfChanged(brief,active);
      setHiddenIfChanged(byId(`${idPrefix}-limit`),!active);
    }
    const extraGoal=card.querySelector(".challenge-goal");
    if(extraGoal)setTextIfChanged(extraGoal,completedDisplay?"已完成全部目标":"目标 · "+challengeTarget(challengeKey,card));

    setTextIfChanged(byId(`${idPrefix}-progress`), `完成：${completed}/${challenge.maxCompletions}次`);
    const target = byId(`${idPrefix}-target`);
    if (target) {
      const targetScale = challenge.targetAdvancedRealmLevel
        ? ADVANCED_REALMS[challenge.targetAdvancedRealmLevel - 1]?.name || "指定境界"
        : SCALE_THRESHOLDS[challengeRequiredScaleIndex(challengeKey)].name;
      setTextIfChanged(target, completedDisplay
        ? "已完成全部目标"
        : challenge.requiresJAndPower
          ? `目标 · J 和战力均达到${targetScale}`
          : `目标 · ${targetScale}`);
    }
    if (challengeKey === "fiveMisfortunes") {
      setTextIfChanged(byId(`${idPrefix}-limit`), "限制 · 无法选择体系");
    } else if (challengeKey === "severEvilCorpse") {
      const minimumExponent = challenge.minimumDynamicExponent;
      const resourceExponents = [
        ["J", "joules"],
        ["战力", "power"],
        ["法力", "mana"],
        ["仙灵力", "immortalPower"]
      ].map(([name, resourceKey]) => {
        const actualExponent = WIS.Meta.Challenges.evilCorpseAdjustedLimitExponent(state, resourceKey);
        return `${name} ^${formatFactor(actualExponent)}`;
      });
      setTextIfChanged(byId(`${idPrefix}-limit`), `${active ? "当前" : "按当前资源预览"}：${resourceExponents.join("；")}（下限 ^${minimumExponent.toFixed(2)}）`);
    } else if (challengeKey === "solarPower") {
      const jExponent = WIS.Meta.Challenges.solarPowerLimitExponent(state, "joules");
      const powerExponent = WIS.Meta.Challenges.solarPowerLimitExponent(state, "power");
      setTextIfChanged(byId(`${idPrefix}-limit`), active
        ? `当前：J获取 ^${formatFactor(jExponent)}；战力获取 ^${formatFactor(powerExponent)}；同时受到福、禄、寿初级挑战限制`
        : "限制：对方资源越高，自身最终获取指数越低；该限制全局生效，并在对方达到恒星时降至 ^0.72。同时受到福、禄、寿初级挑战限制。");
    } else if (challengeKey === "galaxy") {
      setTextIfChanged(byId(`${idPrefix}-limit`), completedDisplay
        ? "限制已克服；重复挑战时限制仍优先于完成奖励；同时受到福、禄、寿中级挑战限制"
        : "限制：根据当前J、当前战力获得收益的强化无效；固定效果不受影响；同时受到福、禄、寿中级挑战限制");
    } else if (challengeKey === "blackHole") {
      if (active) {
        const loss = blackHoleGainLossDetails();
        const jExponent = WIS.Meta.Challenges.blackHoleLimitExponent(state, "joules");
        const powerExponent = WIS.Meta.Challenges.blackHoleLimitExponent(state, "power");
        setTextIfChanged(byId(`${idPrefix}-limit`), `当前：J获取 ^${formatFactor(jExponent)}；战力获取 ^${formatFactor(powerExponent)}；黑洞吞噬：J损失 ${format(loss.joulesLossOrders, 3)} 数量级，战力损失 ${format(loss.powerLossOrders, 3)} 数量级，下一量级需求 ×${format(loss.requirementMultiplier, 3)}`);
      } else {
        setTextIfChanged(byId(`${idPrefix}-limit`), "限制：J与战力从挑战开始便随自身数值提高而降低获取效率；黑洞吞噬的收益会提高当前下一量级需求");
      }
    } else if (challenge.timeToLimitSeconds) {
      const currentExponent = activeChallengeLimitExponent(challengeKey);
      setTextIfChanged(byId(`${idPrefix}-limit`), completedDisplay
        ? "全部挑战已完成"
        : active
          ? `当前限制：${challenge.resourceName}获取 ^${formatFactor(currentExponent)}（${formatElapsedTime(Math.min(challenge.timeToLimitSeconds, state.activeChallengeElapsedSeconds + (state.meta.challenges.discardedElapsedSeconds || 0)))} / ${formatElapsedTime(challenge.timeToLimitSeconds)}）`
          : `下次限制：${challenge.resourceName}获取指数在${formatElapsedTime(challenge.timeToLimitSeconds)}内降至 ^${nextLimit.toFixed(2)}`);
    } else if (challenge.sourceExponents) {
      setTextIfChanged(byId(`${idPrefix}-limit`), completedDisplay
        ? "全部限制已克服"
        : `限制 · ${challenge.resourceName}指数 ${nextSourceExponent.toFixed(2)}`);
    } else if (challengeKey === "planetSuppression") {
      setTextIfChanged(byId(`${idPrefix}-limit`), completedDisplay
        ? "限制已克服"
        : "限制：正常软上限结算后，追加独立的星球压制软上限");
    } else if (challengeKey === "severSelfCorpse") {

      setTextIfChanged(byId(`${idPrefix}-limit`), completedDisplay
        ? "全部限制已克服"
        : `仙灵力获取额外 ^${formatSmallMultiplier(selfCorpseImmortalPowerLimitExponent(), 3)}`);
    } else {
      setTextIfChanged(byId(`${idPrefix}-limit`), completedDisplay
        ? "全部限制已克服"
        : `限制 · ${challenge.resourceName} 获取指数 ${nextLimit.toFixed(2)}`);
    }
    const reward = byId(`${idPrefix}-reward`);
    if (reward) {
      if(challenge.maxCompletions>1 && (challenge.rewardExponents || challenge.rewardMultipliers)){
        const multiplier=!!challenge.rewardMultipliers;
        const values=challenge.rewardMultipliers || challenge.rewardExponents;
        const source=multiplier?"J 和战力":challengeKey==="fiveMisfortunes"?"选择体系前的 J 和战力指数":challenge.rewardSourceName+"来源指数";
        const show=v=>(multiplier?"×":"")+formatFactor(v);
        const from=multiplier?longevityChallengeRewardMultiplier():rewardExponent;
        const change=finished?show(from):show(from)+" → "+show(values[completed]);
        setTextIfChanged(reward,(finished?"已生效":"通关后")+" · "+source+" "+change);
      } else setTextIfChanged(reward, challengeKey === "solarPower"
        ? completed > 0
          ? `当前奖励：J区域 ^${formatFactor(WIS.Core.Effects.value("solarPowerJReward", state))}；战力区域 ^${formatFactor(WIS.Core.Effects.value("solarPowerPowerReward", state))}`
          : "首通 · 阴阳相生，J 与战力指数 ^1.04 起"
        : challengeKey === "galaxy"
          ? "奖励：所有接入动态读取的当前J、战力分别视为 J^1.10、战力^1.10"
        : challengeKey === "blackHole"
          ? completed > 0
            ? "奖励已生效：爆砖至宇宙结构的基础量级需求 ^0.95"
            : "奖励：爆砖至宇宙结构的基础量级需求 ^0.95"
        : challengeKey === "severEvilCorpse"
        ? `当前奖励：仙灵力 ×${formatFactor(WIS.Core.Effects.value("severEvilReward", state))}`
        : challengeKey === "severGoodCorpse"
          ? `当前奖励：仙灵力区域 ^${formatFactor(completed > 0 ? challenge.rewardExponents[0] : 1)}`
          : challengeKey === "severSelfCorpse"
            ? "奖励：满足本轮突破道祖的挑战条件"
            : challengeKey === "planetSuppression"
              ? completed > 0
                ? `当前奖励：J区域 ^${formatFactor(WIS.Core.Effects.value("planetSuppressionJReward", state))}；战力区域 ^${formatFactor(WIS.Core.Effects.value("planetSuppressionPowerReward", state))}`
                : "奖励：受到软上限时，按损失的10%强化J与战力区域指数"
            : `当前奖励：${challenge.rewardSourceName}来源 ^${rewardExponent.toFixed(2)}`);
    }
    setTextIfChanged(button, active ? WIS.Meta.Challenges.exitLabel(state, challengeKey) : finished ? "重复挑战\n无奖励" : "开启挑战");
    button.disabled = !active && !WIS.Meta.Challenges.challengeStartable(challengeKey);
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

  let openedChallenge = null;
  function renderChallenges() {
    const filter = byId("toggle-challenge-filter");
    setTextIfChanged(filter, state.hideCompletedChallenges ? "显示全部挑战" : "隐藏已完成挑战");
    filter.setAttribute("aria-pressed", String(state.hideCompletedChallenges));
    infinityPage.renderChallenges(isolateCard);
    xiuzhenPage.renderChallenges(isolateCard);
    martialPage.renderChallenges(isolateCard);
    sciencePage.renderChallenges();advPage.renderChallenges();mysticPage.renderChallenges();
    const realityTrial=state.cultivation.systems.science?.trial;
    const challengeKey=state.activeChallenge;
    const currentCard=challengeKey&&rawById("challenge-list").querySelector('[data-challenge-key="'+challengeKey+'"]');
    const mx=state.cultivation.systems.mystic;
    const activeText=mx?.reading?"当前挑战 · 万象归一":mx?.trial>=0?"当前试验 · "+WIS.Cultivation.MysticConfig.trials[mx.trial][0]:state.cultivation.systems.adventurer?.heartRun?"当前挑战 · 高贵的心灵":state.cultivation.systems.science?.replay ? "当前挑战 · 文明重演" : realityTrial
      ? '当前挑战 · '+WIS.Cultivation.RealityConfig.trials[realityTrial.id][0].split('\n')[0]
      : state.activeChallenge
      ? CHALLENGE_DEFINITIONS[state.activeChallenge].name
      : "当前未进行挑战";
    setTextIfChanged(byId("exit-hidden-challenge"), WIS.Meta.Challenges.exitLabel(state, state.activeChallenge));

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
    const errorNotice=rawById('challenge-preview-error');
    if(errorNotice){
      errorNotice.hidden=!previewFailures.size;
      errorNotice.textContent=previewFailures.size?'暂时无法显示 '+[...previewFailures].map(k=>CHALLENGE_DEFINITIONS[k].name).join('、')+'，可切换页面重试。结算不受此显示错误影响。':'';
    }
    byId("exit-hidden-challenge").hidden = !state.activeChallenge || (!previewFailures.has(state.activeChallenge)&&WIS.Meta.Challenges.challengeVisible(state.activeChallenge));
    WIS.UI.Cards.updateCatalogGroupCounts(byId("challenge-list"), "挑战");
    byId("challenge-list").querySelectorAll(":scope > [data-catalog-system-group]").forEach(group => {
      const cards = [...group.querySelectorAll("[data-challenge-key]")];
      group.hidden = !cards.some(card => !card.hidden) || Boolean(state.cultivation.active) && cards.every(card => {
        const challenge = WIS.Meta.Challenges.get(card.dataset.challengeKey);
        return challenge?.system && !WIS.Core.Registries.isCultivationActive(state,challenge.system);
      });
    });
    const list=byId("challenge-list");
    const currentSpecial=mx?.reading?'mysticRead':mx?.trial>=0?'mysticTest'+mx.trial:null;
    const activeGroup=(currentSpecial?list.querySelector('[data-challenge-key="'+currentSpecial+'"]'):currentCard)?.closest?.("details");
    if((currentSpecial||challengeKey)!==openedChallenge){
      openedChallenge=currentSpecial||challengeKey;
      if(activeGroup&&!activeGroup.hidden)activeGroup.open=true;
    }
    const target=challengeKey?challengeTarget(challengeKey,currentCard):"";
    const status=byId("challenge-active-state");
    setTextIfChanged(status,challengeKey?[activeText,target,exitConsequence(challengeKey)].filter(Boolean).join(" · "):activeText);
    status.hidden=activeText==="当前未进行挑战";
    if(challengeKey&&activeGroup&&!activeGroup.open)byId("exit-hidden-challenge").hidden=false;
    const noResults=rawById("challenge-empty");
    if(noResults) noResults.hidden=!!list.querySelector(":scope > [data-catalog-system-group]:not([hidden])");
  }

  let debugPreviewWork=null;
  function renderResourceDebugPanel() { return false; }

  function renderAdditionalResources(published,rateStatus) {
    const M = WIS.Meta.BigNumbers, X = WIS.Cultivation.Xiuzhen;
    const bigVisible = M.isUnlocked(state);
    setHiddenIfChanged(byId("big-number-resource"), !bigVisible);
    if (bigVisible) {
      const v = M.headerSummary(state,false);
      const f = value => WIS.UI.Format.quantity(value, 2);
      const rankText = WIS.UI.Format.rank;
      setTextIfChanged(byId("big-number-dominant"), v.phase === 'tree' ? `TREE(${rankText(v.treeRank)})` : v.phase === 'g'
        ? `G${rankText(v.gIndex)}` : `${f(v.amount)} ${v.symbol}`);
      const key=v.phase==='tree'?'construction':v.phase==='g'?'graham':'fractal'+(v.dominantOrder+1);
      const unit=v.phase==='g'?WIS.UI.BigNumbers.progressUnit(WIS.Meta.Infinity.gRequirement(state,v.gIndex)):'';
      const prefix=v.phase==='tree'?'树构造点 ':v.phase==='g'?`超分形 ${f(v.progress)}${unit} `:'';
      const text=committedRateText('big-number',null,published?.rates?.[key+'PerSecond'],rateStatus,key,f,unit);
      const duplicate=v.phase==="tree"&&actionTab==="tree"&&activePage==="actions"&&!rawById("context-resource").hidden;
      setHiddenIfChanged(byId("big-number-rate"),duplicate);
      setTextIfChanged(byId("big-number-rate"),prefix+text);
    }
    const martial = WIS.Cultivation.Martial.active(state);
    if(martial&&(compactResources?.matches||desktopExpanded)){
      for(const k of WIS.Cultivation.Martial.resourceKeys){
        const id='martial-summary-'+k,key='martial'+k[0].toUpperCase()+k.slice(1);
        setTextIfChanged(rawById(id+'-rate'),committedRateText(id,null,published?.rates?.[key+'PerSecond'],rateStatus,key));
      }
    }
    if(actionTab==='tree'&&!rawById('context-resource').hidden)renderConstructionRate(rateStatus);
    const n = X.get(state), active = immortalCultivationActive() && X.available(state);
    const status=rateStatus;
    // Ordinary short online work is not a recovery session. Completed reports
    // may retain blocking presentation, so remaining debt is also required.
    const recovering=status.pendingGameSeconds>0 && (status.presentation==="blocking" || status.offlinePendingGameSeconds>0);
    const H=WIS.Meta.HighMultiverse;
    const universeKeys=["infiniteBoxCoefficient",H.key,"multiverseCoefficient","universeCoefficient"];
    const eligibleUniverse=WIS.Meta.UniverseCoefficients.infiniteBoxActive(state) ? "infiniteBoxCoefficient" : H.highestVisible(state);
    const highestUniverse=universeKeys.find(key => key===eligibleUniverse ||
      gtBN(key===H.key ? H.amount(state) : X.amount(state,key),ZERO));
    for (const key of [...X.resourceKeys,H.key]) {
      const visible = universeKeys.includes(key) ? highestUniverse===key : active &&
        (n.abilities[key] || n.realm >= ({xianForce:2,yuanForce:3,nieForce:7}[key]));
      setHiddenIfChanged(byId(key + "-resource"), !visible);
      if (visible) {
        const stock=universeKeys.includes(key)?WIS.Meta.UniverseCoefficients.amount(state,key):X.amount(state,key);
        if(key===H.key)setTextIfChanged(byId("highMultiverseCoefficient-label"),"高阶多元（"+H.symbol(H.get(state).order)+"）");
        setTextIfChanged(byId(key), formatStock(stock));
        const rate = published?.rates?.[key + "PerSecond"] ?? null;
        if (document.hidden) byId(key + "-rate").title = "";
        setTextIfChanged(byId(key + "-rate"), document.hidden ? "当前产出暂不展示"
          : committedRateText(key, stock, rate, recovering?{...status,clockSuspended:true}:status));
      }
    }
    const adventurer = advPage.renderSummary(state),mystic=mysticPage.renderSummary(state);
    setHiddenIfChanged(byId("special-resources"), !martial && !adventurer && !mystic && ["mana", "immortal-power", ...X.resourceKeys.filter(key => !universeKeys.includes(key))]
      .every(key => byId(key + "-resource").hidden));
  }

  const relativeGrowthHint = createRelativeGrowthHintCache(format);
  function publicationStatus(published){
    return {...getCatchUpStatus(),newWorldOpening:context.isNewWorldOpening?.(),published,
      rateSource:published?.source,rateStale:published?.stale,rateStopped:published?.stopped};
  }
  function renderConstructionRate(status){
    setTextIfChanged(rawById('context-rate'),committedRateText('context',null,status.published?.rates?.constructionPerSecond,status,'construction'));
  }
  function rateView(rate,status,{resource,show,unit}) {
    if(rate==null||status?.phase==='paused'||status?.rateStopped||(status?.clockSuspended&&!status.rateSource))
      return {text:globalRateText(rate,status,show)};
    const magnitude=value=>WIS.UI.Format.readout(value,show);
    const field=resource+'PerSecond',cost=status.published?.consumed?.[field],net=status.published?.net?.[field];
    const theoretical=status.published?.theoretical?.[field]??rate;
    const rateText=magnitude(rate),gross='+'+rateText+unit+'/秒';
    const compactNet=net==null?"":(ltBN(net,ZERO)?"净 −":gtBN(net,ZERO)?"净 +":"净 ")+magnitude(absBN(net))+unit+"/秒";
    const breakdown=cost!=null&&net!=null
      ?`产出 ${gross} · 自动消耗 ${magnitude(cost)}${unit}/秒 · 净增 ${ltBN(net,ZERO)?'-':'+'}${magnitude(absBN(net))}${unit}/秒`:'';
    const source=status?.rateSource==='offline'?'离线':'在线';
    return {text:globalRateText(rate,status,()=>rateText,"",compactNet,unit),rateText,gross,breakdown,
      receipt:{resource,gross:rate,theoretical,cost,net,unit,source,stale:status.rateStale}};
  }
  // A confirmed receipt may arrive before the next throttled header paint.
  // Opening and refreshing must sample one publication, without triggering a render.
  function readResourceRate(field) {
    const status=publicationStatus(context.getCommittedRates?.());
    const rate=status.published?.rates?.[field.resource+"PerSecond"];
    const view=rateView(rate,status,field);
    if(view.receipt&&view.receipt.source==='在线'){
      try{view.receipt.history=context.recentIncome?.(field.resource);}catch(_){/* display only */}
    }
    if(view.receipt && field.hint && field.rate===rate)view.receipt.hint=field.hint;
    return view;
  }
  function committedRateText(key,current,rate,status,resource=key==='immortal-power'?'immortalPower':key,show=format,unit='') {
    const element=rawById(key+'-rate'), field={resource,show,unit};
    const {receipt,text,rateText,gross,breakdown}=rateView(rate,status,field);
    WIS.UI.Reading.record(element,field);
    if(!receipt){
      toggleClassIfChanged(element,"net-loss",false);
      if(element.title)element.title='';
      return text;
    }
    const {source,net}=receipt;
    if(key==="token"&&compactResources?.matches&&!phoneExpanded){
      if(breakdown)tokenDetailUntil=performance.now()+10000;
      else if(tokenDetailUntil&&performance.now()>=tokenDetailUntil)clearTokenRateHeight();
    }
    const hint=breakdown||current==null||(compactResources?.matches&&!phoneExpanded)?'':
      relativeGrowthHint(key,current,rate,byId(key).textContent,rateText);
    const title=`最近一次已确认的${source}自动产出，按实际结算的游戏秒数折算，非过去一秒合计。\n`+
      (breakdown||`产出 ${gross} · 自动消耗 0${unit}/秒 · 净增 ${gross}`)+
      (gtBN(receipt.theoretical,rate)?'\n理论产出 +'+WIS.UI.Format.readout(receipt.theoretical,show)+unit+'/秒，受库存精度限制。':
        gtBN(rate,receipt.theoretical)?'\n理论产出 +'+WIS.UI.Format.readout(receipt.theoretical,show)+unit+'/秒，实际入账含此前累计的收益。':'')+
      (status?.rateStale?'\n当前尚无更新结果，显示上次速率。':'')+
      (hint?'\n相对速率＝该速率 / 当前库存，不代表1秒后的库存倍率。':'');
    if(element.title!==title)element.title=title;
    if(hint){field.hint=hint;field.rate=rate;}
    toggleClassIfChanged(element,"net-loss",net!=null && ltBN(net,ZERO));
    return text;
  }

  // Automatic purchases alternate between one line of production and a
  // multi-line receipt. Each height change moves the whole sticky bar and
  // invalidates every scroll target. Reserve only the lines actually seen
  // in this compact view. A longer receipt must always be free to grow.
  function clearTokenRateHeight(){
    tokenDetailUntil=0;
    if(!tokenRateHeight)return;
    tokenRateHeight=0;
    rawById("token-rate").style.removeProperty("min-height");
  }
  function observeTokenRateHeight(){
    const rate=rawById("token-rate");
    if(!rate||!window.ResizeObserver)return;
    const observer=new ResizeObserver(([entry])=>{
      if(width===undefined)width=window.innerWidth;
      if(!tokenDetailUntil||!compactResources?.matches||phoneExpanded||
          !focusedRows.includes(rawById("token-resource")))return;
      const height=Math.min(entry.contentRect.height,window.innerHeight/6);
      if(height<=tokenRateHeight)return;
      tokenRateHeight=height;
      rate.style.minHeight=height+"px";
    });
    observer.observe(rate);
    let width;
    window.addEventListener("resize",()=>{
      if(width===window.innerWidth)return;
      width=window.innerWidth;
      clearTokenRateHeight();
    });
  }

  function syncResourceMode() {
    clearTokenRateHeight();
    const button=byId("toggle-resource-panel"),panel=button.closest(".resource-panel");
    const phone=compactResources?.matches,expanded=phone?phoneExpanded:desktopExpanded;
    button.setAttribute("aria-expanded",String(expanded));
    panel.classList.toggle("resources-focused",!!phone&&!expanded);
    panel.classList.toggle("resources-collapsed",!phone&&!expanded);
    setTextIfChanged(byId("resource-panel-toggle-label"),phone?(expanded?"精简 ▴":"全部 ▾"):(expanded?"收起 ▴":"展开 ▾"));
    renderResourceSummary();
  }

  function renderResourceSummary() {
    const enabled = WIS.Cultivation.Martial.active(state);
    setHiddenIfChanged(rawById("martial-summary"), !enabled);
    renderFocusedResources();
    if (enabled && (compactResources?.matches || desktopExpanded))
      martialPage.renderSummary(compactResources?.matches && !phoneExpanded);
  }

  function renderFocusedResources(){
    if(!compactResources?.matches||phoneExpanded)return;
    let preferred=[];
    if(activePage==="cultivation"||activePage==="treasures"){
      const immortal=["mana","nieForce","yuanForce","xianForce","immortal-power"];
      const martial=["martial-summary-qi","martial-summary-body"];
      const martialFirst=(activePage==="cultivation"?displayedCultivation():state.cultivation.active)==="martial";
      preferred=martialFirst?martial:immortal;
      if(WIS.Cultivation.Martial.active(state)&&immortalCultivationActive()){
        const firstImmortal=immortal.find(id=>!rawById(id).closest("[hidden]"));
        if(firstImmortal)preferred=martialFirst?[martial[0],firstImmortal]:[firstImmortal,martial[0]];
      }
    }else if(activePage==="actions" && (actionTab==="tree" || actionTab==="big-number")){
      preferred=["big-number-dominant","context-amount","power"];
    }else if((activePage==="actions" && actionTab==="infinity") || (activePage==="upgrades" && infinityPage.isUpgrades())){
      preferred=["context-amount","power"];
    }else{
      preferred=["power","joules"];
    }
    const showToken=!rawById("token-resource").hidden &&
      (activePage==="actions"&&actionTab==="ordinary-actions" ||
       activePage==="cultivation"&&displayedCultivation()==="science" ||
       activePage==="treasures"&&state.cultivation.active==="science");
    const adv = WIS.Cultivation.Adventurer;
    const adventurer = adv.active(state) ? adv.get(state) : null;
    const showAdventurer = adventurer && (
      adventurer.heartRun ||
      activePage==="actions" && actionTab==="ordinary-actions" && (!showToken || state.cultivation.active==="adventurer") ||
      activePage==="cultivation" && displayedCultivation()==="adventurer" ||
      activePage==="treasures" && state.cultivation.active==="adventurer");
    const showMystic=!rawById("mystic-stock-resource").hidden&&
      (WIS.Cultivation.Mystic.frozen(state)||activePage==="cultivation"&&displayedCultivation()==="mystic"||
       activePage==="actions"&&state.cultivation.active==="mystic");
    if(showMystic)preferred=["mystic-stock","power","joules"];
    else if(showAdventurer)preferred=["adventurer-level","adventurer-growth","adventurer-fruit","adventurer-divinity","power"];
    else if(showToken)preferred=["joules","power","token"];
    const three = showMystic || (showAdventurer ? !adventurer.heartRun : showToken);
    const next=[];
    for(const id of [...preferred,"joules","power"]){
      const value=rawById(id);
      if(!value||value.closest("[hidden]"))continue;
      const row=value.closest(".resource-row");
      if(row&&!next.includes(row))next.push(row);
      if(next.length===(three?3:2))break;
    }
    rawById("token-resource").closest(".resource-panel").classList.toggle("focus-three",three);
    if(next.length===focusedRows.length&&next.every((row,i)=>row===focusedRows[i]))return;
    if(!next.includes(rawById("token-resource")))clearTokenRateHeight();
    for(const row of focusedRows)row.classList.remove("focus-resource");
    for(const row of next)row.classList.add("focus-resource");
    focusedRows=next;
  }

  function renderContractReport(receipt) {
    const report=byId("contract-report");
    setHiddenIfChanged(report,!receipt);
    if(!receipt||!report)return;
    const tier=WIS.Cultivation.ScienceConfig.contractTiers[receipt.tier];
    setTextIfChanged(byId("contract-report-title"),"轮回之终末 · 离线清算 · 现实 "+tier.hours+" 小时 ×"+tier.multiplier);
    setTextIfChanged(byId("contract-report-result"),receipt.counted
      ?"已无限转生，获得 "+format(BN(receipt.points))+" 无限点，转生次数 +1。"
      :"未达转生条件，已重置。未发无限点，未计次。");
    const seconds=receipt.clockSeconds;
    const time=seconds<1?"不足 1 秒":seconds%3600===0?seconds/3600+"小时":formatElapsedTime(seconds);
    setTextIfChanged(byId("contract-report-credit"),seconds
      ?"已转为 "+time+" 双倍在线收益。":"离线时间已用完，未新增双倍额度。");
  }

  function renderGlobalEffects() {
    // Read the signed main-run contract even when another system or a replay is visible.
    const science=WIS.Cultivation.Science, main=science.get(state);
    renderContractReport(main?.offlineSettlement);
    const effect=byId("contract-effect");
    if(!effect)return;
    setHiddenIfChanged(effect,!main?.remaining);
    if(!main?.remaining){
      if(effect.open)effect.open=false;
      return;
    }
    const tier=science.signedContract(main);
    toggleClassIfChanged(effect,"expiring",main.remaining<=3600);
    setTextIfChanged(byId("contract-name"),"轮回之终末 ×"+tier.multiplier);
    setTextIfChanged(byId("contract-time"),"距清算 "+WIS.UI.Format.contractRemaining(main.remaining));
    if(!effect.open)return;
    setTextIfChanged(byId("contract-terms"),"签约现实 "+tier.hours+" 小时 · 全局正常收益 ×"+tier.multiplier);
    let preview=main.replay?"到期先自动结算文明重演，再按主线进度清算。":"到期先退出临时挑战，再按主线进度清算。";
    if(!WIS.Cultivation.ScienceReplay.isolated(state)){
      const v=WIS.Meta.Infinity.previewRebirth(state);
      preview=v.allowed?"当前符合转生条件，预计获得 "+format(v.points)+" 无限点，转生次数 +1。"
        :"当前未达转生条件，到期仍会重置，不发无限点、不计次。";
    }
    setTextIfChanged(byId("contract-preview"),preview);
  }

  // Resolve again on activation. A settlement, challenge or slot switch can
  // change the available destination between paint and the player's click.
  const scaleNames={box:"无限盒子",C8:"高阶多元",C6:"多元宇宙",C5:"单体宇宙"};
  function scaleGate(){
    const U=WIS.Meta.UniverseCoefficients;
    return U.infiniteBoxActive(state)?"box":WIS.Meta.HighMultiverse.active(state)?"C8":
      U.multiverseActive(state)?"C6":U.singleUniverseActive(state)?"C5":
      SCALE_THRESHOLDS[state.highestScaleIndex+1]?null:"C1";
  }
  function nextGoal(gate=scaleGate()){
    return WIS.UI.ProgressGoal.resolve(state,gate,displayedCultivation(),format);
  }
  function revealSystem(id,tab){
    const previous=displayedCultivation();
    if(previous!==id)showSystemPanel(id,false);
    let undo;
    if(id==="science")undo=sciencePage.showGoal(tab);
    if(id==="adventurer")undo=advPage.showGoal(tab);
    if(id==="mystic")undo=mysticPage.showGoal(tab);
    if(id==="martial"){
      const before=martialPage.family();
      martialPage.switchFamily(tab);
      undo=()=>martialPage.switchFamily(before);
    }
    if(id==="immortal"&&activeCultivationPage!==tab){
      const before=activeCultivationPage;
      switchCultivationPage(tab);
      undo=()=>switchCultivationPage(before);
    }
    return ()=>{
      if(WIS.Core.Registries.isCultivationActive(state,id))undo?.();
      if(previous!==id&&WIS.Core.Registries.isCultivationActive(state,previous))showSystemPanel(previous,false);
    };
  }
  function goalRoute(goal){
    if(goal.node)return infinityPage.route(goal.node);
    const route={...goal,expand:true};
    if(goal.system)route.reveal=()=>revealSystem(goal.system,goal.tab);
    if(goal.challenge)route.fallback="#challenge-active-state:not([hidden])";
    return route;
  }
  function boxReading(){
    const paths=WIS.Meta.Achievements.proficiencyNames(state);
    const cfg=WIS.Meta.InfinityConfig,inf=WIS.Meta.Infinity.get(state);
    const remaining=cfg.daluoPaths.filter(id=>!inf.daluoVictories.includes(id)).map(resetSystemName);
    const links=[];
    if(hasAchievement("systemMastery")&&(paths.length<cfg.daluoPaths.length||!hasAchievement("dualCultivation")))
      links.push(["查看体系管理",goalRoute({page:"cultivation",selector:"#system-tools"})]);
    if(hasAchievement("dualCultivation")&&remaining.length)
      links.push(["查看大罗兼修",goalRoute({page:"challenges",selector:'[data-challenge-key="daluoCultivation"]'})]);
    if(WIS.Meta.BigNumbers.treeUnlocked(state))
      links.push(["查看当前 TREE 进度",goalRoute({page:"actions",tab:"tree",selector:"#tree-super:not([hidden]), #tree-explicit:not([hidden]) .tree-entry, #tree-complete:not([hidden])"})]);
    return {title:"无限盒子",lead:"已达当前版本量级上限",rows:[
      ["体系精通",paths.join("、")||"尚未获得"],
      paths.length<cfg.daluoPaths.length&&"其他体系首次抵达单体宇宙也会加快分形、G 和 TREE。",
      !hasAchievement("dualCultivation")?"同时修行两个体系可开启大罗兼修。兼修会降低收益指数。":
        remaining.length?"大罗兼修尚未通关 · "+remaining.join("、")+"。入场会重置进度。":"大罗兼修已全部通关。"
    ],links};
  }
  function challengeProgressLinks(id){
    if(!["daluoCultivation","infinityRing"].includes(id)||nextGoal()?.challenge!==id)return [];
    const gate=scaleGate();
    if(!gate)return [["查看下一量级",scaleReading]];
    if(gate==="box")return [];
    const step=WIS.UI.ProgressGoal.progression(state,gate,displayedCultivation(),format);
    if(!step)return [];
    return [[step.text,step.details?()=>scaleReading(step):goalRoute(step)]];
  }
  function scaleReading(goal=nextGoal()) {
    if(goal?.details==="box")return boxReading();
    if(goal?.details==="apple")return advPage.summaryReading("adventurer-fruit");
    if(goal?.details==="science"){
      const x=WIS.Cultivation.Science.get(state),tech=WIS.Cultivation.ScienceConfig.byId;
      const missing=tech.E3[2].filter(k=>!x.tech[k]).map(k=>k+" 需 "+tech[k][2].join("、"));
      const entry=WIS.UI.ProgressGoal.engineeringEntry(state);
      return {title:"单体宇宙 · 递归宇宙",rows:[missing.join("，")+"。",
        "研发 E3 后，使用 1e49 未预留的 Token 创建单体宇宙。"],
        links:[[entry.text,goalRoute(entry)],
          ["前往宇宙工程",goalRoute({page:"cultivation",system:"science",tab:"space",selector:"#science-universe"})]]};
    }
    const index = state.highestScaleIndex + 1, target = SCALE_THRESHOLDS[index];
    if (!target) return null;
    const {actualRequirement:need,baseRequirement,blackHoleMultiplier,rewardMultiplier} =
      scaleRequirementDetails(index,state);
    const current = balanceValue("power"), amount = WIS.UI.Reading.amount;
    const remaining = subBN(need,current);
    const ratio = bnToNumber(divBN(current,need),0);
    const percent = !gtBN(current,0) ? "0%" : ratio < .0001 ? "<0.01%"
      : ratio >= .9999 ? "接近 100%" : format(Math.floor(ratio*10000)/100,2)+"%";
    const rows = [["当前战力",amount(current)],["所需战力",amount(need)]];
    if(index===1)rows.push("爆砖看当前持有的战力，达到门槛不扣战力。购买会降低余额，已获成就仍保留。真爆砖看单次锻炼获得的战力。");
    if (gtBN(remaining,0)) {
      rows.push(["进度",percent]);
      rows.push(["还需战力",WIS.UI.Reading.formula([need," − ",current," = ",remaining])]);
    } else {
      rows.push("显示值已接近或达到门槛，量级以结算结果为准。");
    }
    const factors = [];
    if (!eqBN(rewardMultiplier,ONE)) factors.push(["黑洞奖励","×"+WIS.UI.Reading.factor(rewardMultiplier)]);
    if (!eqBN(blackHoleMultiplier,ONE)) factors.push(["黑洞挑战","×"+WIS.UI.Reading.factor(blackHoleMultiplier)]);
    const links=[],inf=WIS.Meta.Infinity.get(state);
    if(!goal&&inf.upgradesUnlocked&&!WIS.Meta.Infinity.has(state,"C1")){
      const price=WIS.Meta.InfinityConfig.nodes.C1.price,gap=WIS.UI.ProgressGoal.pointGap(state,price);
      if(gap)rows.push("体系无限 C1 · 已有 "+(price-gap)+"/"+price+" 点。下次无限转生可继续累积。");
      else links.push(["查看体系无限 C1",infinityPage.route("C1")]);
    }else if(!goal&&index>=5){
      const key="trueScale"+state.highestScaleIndex;
      const unlock=!hasAchievement(key)&&Object.values(CHALLENGE_DEFINITIONS).find(d=>d.unlockAchievementKey===key);
      if(index>=6&&!state.cultivation.active&&cultivationUnlocked()){
        links.push(["选择修行体系",goalRoute({page:"cultivation",selector:"#system-tools"})]);
      }else if(unlock&&hasAchievement("scale4")){
        const last=SCALE_THRESHOLDS[state.highestScaleIndex];
        rows.push("单次锻炼获得 "+format(last.power,3)+" 战力，达成「真"+last.name+"」并开启"+unlock.name+"挑战。");
        links.push(["前往锻炼",goalRoute({page:"actions",tab:"ordinary-actions",selector:".training-row"})]);
      }else if(index>=6&&!hasAchievement("scale6")){
        rows.push("抵达爆城后，可自动升级曾手动购买过的强化。");
      }else if(index>=6&&!hasAchievement("trueScale7")){
        rows.push("真爆国 · 单次锻炼获得 "+format(SCALE_THRESHOLDS[7].power,3)+" 战力，开启健身和打岩自动升级。");
        links.push(["前往锻炼",goalRoute({page:"actions",tab:"ordinary-actions",selector:".training-row"})]);
      }else if(index>=6&&state.highestScaleIndex<10){
        rows.push("强化只会自动复购手动升过的项目。可在设置中查看自动化管理。");
      }
    }
    return {
      title:"下一量级 · "+target.name, rows, links, refresh:true, resources:["power"],
      detailTitle:"门槛计算", detail:factors.length ?
        [["基础门槛",amount(baseRequirement)],...factors,["实际门槛",amount(need)]] : []
    };
  }

  function renderScaleGoal() {
    const gate=scaleGate(),goal=nextGoal(gate);
    const scale=byId("current-scale");
    setTextIfChanged(scale,scaleNames[gate]||SCALE_THRESHOLDS[state.highestScaleIndex].name);
    // While the challenge owns the hint, keep the original threshold and modifiers accessible.
    if(!gate&&goal){
      if(!scale.hasAttribute("data-reading"))WIS.UI.Reading.link(scale,scaleReading,"查看下一量级的战力门槛与差额");
    }else if(scale.hasAttribute("data-reading"))WIS.UI.Reading.unlink(scale);
    const node=rawById("next-scale-progress");
    let target=goal?.text;
    if(!target){
      const index=state.highestScaleIndex+1,next=SCALE_THRESHOLDS[index];
      target=next?"下一量级 · "+next.name+"　需 "+format(scaleRequirementDetails(index,state).actualRequirement,0)+" 战力":"已达当前版本量级上限";
    }
    setTextIfChanged(node,target);
    if(!node.hasAttribute("data-reading"))WIS.UI.Reading.link(node,scaleReading,"查看量级门槛与进度");
    const direct=!!goal&&!goal.details;
    if(direct===node.hasAttribute("aria-haspopup")){
      if(direct)node.removeAttribute("aria-haspopup");
      else node.setAttribute("aria-haspopup","dialog");
      node.setAttribute("aria-description",direct?"定位到目标，不执行操作":"查看进度与条件");
    }
  }

  function renderGlobal() {
    renderOnlineCompensation();
    renderGlobalEffects();
    const published=context.getCommittedRates?.();
    const rateStatus=publicationStatus(published);
    const gain = published?.rates?.joulesPerSecond ?? null;
    const passivePowerGain = published?.rates?.powerPerSecond ?? null;
    const passiveManaGain = published?.rates?.manaPerSecond ?? null;
    const passiveImmortalPowerGain = published?.rates?.immortalPowerPerSecond ?? null;
    setTextIfChanged(byId("joules"), formatStock(balanceValue("joules")));
    setTextIfChanged(byId("power"), formatStock(balanceValue("power")));
    renderScaleGoal();
    setTextIfChanged(byId("joules-rate"), committedRateText("joules",state.joules,gain,rateStatus));
    setTextIfChanged(byId("power-rate"), committedRateText("power",state.power,passivePowerGain,rateStatus));
    setHiddenIfChanged(byId("power-rate"), false);
    const science=WIS.Cultivation.Science;
    const sci=science.active(state)&&WIS.Cultivation.ScienceReplay.view(state);
    setHiddenIfChanged(byId("token-resource"),!sci);
    if(sci){
      const tokens=WIS.Cultivation.ScienceEconomy.projectBalance(sci.token);
      setTextIfChanged(byId("token"),formatStock(tokens));
      if(sci.trial){byId('token-rate').title='';WIS.UI.Reading.record(rawById("token-rate"),null);}
      setTextIfChanged(byId("token-rate"),sci.trial?"现实挑战中暂停":committedRateText("token",tokens,published?.rates?.tokenPerSecond??null,rateStatus));
    }
    const manaVisible = immortalCultivationActive() && state.qiRefiningUnlocked;
    const spiritVisible = immortalPowerUnlocked();
    setHiddenIfChanged(byId("mana-resource"), !manaVisible);
    setHiddenIfChanged(byId("immortal-power-resource"), !spiritVisible);
    if (manaVisible) {
      setTextIfChanged(byId("mana"), formatStock(balanceValue("mana")));
      setTextIfChanged(byId("mana-rate"), committedRateText("mana",state.mana,passiveManaGain,rateStatus));
      setHiddenIfChanged(byId("mana-rate"), false);
    }
    if (spiritVisible) {
      setTextIfChanged(byId("immortal-power"), formatStock(balanceValue("immortalPower")));
      setTextIfChanged(byId("immortal-power-rate"), committedRateText("immortal-power",state.immortalPower,passiveImmortalPowerGain,rateStatus));
      setHiddenIfChanged(byId("immortal-power-rate"), false);
    }
    renderAdditionalResources(published,rateStatus);
    updateNavigation();
  }

  // Local presentation snapshots only. Never used by explore()/settlement.
  // Only automatic presentation work backs off. First/explicit requests keep
  // their normal paint, retry and continuation contract; no ledger is written.
  const currentPreviewOwner = () => context.previewOwner?.() ?? runtime.getState();
  function previewBacklogActive() {
    if(context.foregroundBusy?.())return true;
    let pending = 0;
    for (const part of runtime.getState().core?.runtime?.timeLedger?.pendingContinuousTime || []) {
      if (part.source === "discard") continue;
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
    if(previewPublication&&previewPublication.owner===owner&&previewPublication.page===activePage){if (!previewPublication.urgent) previewPublication.urgent = urgent;return;}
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
    // While a card is visible, calculate only its result. The dialog owns
    // its own read-only snapshot and can be dismissed during calculation.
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
        previewWire:{snapshot,requestQuote:context.requestQuote,domain:context.confirmedDomain?.(original)},urgent,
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
          const value={...entry.previewWork.result(),sampledAt:entry.startedAt,calculatedAt:Date.now(),dirty:entry.refreshAfterCompletion===true};
          explorationPreviews.set(key,value);
          if(entry.retry)entry.retry.urgent=false;
          cancel();
          if(key==='breathing'){
            const prior=!entry.urgent&&!entry.explicit&&!value.dirty&&state.joules?.layer>=1&&
              [element.textContent,rawById("next-mana-j").textContent];
            renderBreathingPreviewResult(value,element);
            if(prior&&prior[0]===element.textContent&&prior[1]===rawById("next-mana-j").textContent)value.idleDelay=3000;
          }else publishPreview({urgent:entry.urgent});
          return;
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
    const snapshot = explorationPreviews.get(key);
    if(key==="breathing"&&snapshot&&Date.now()-snapshot.calculatedAt>=(snapshot.error?5000:Math.max(snapshot.idleDelay||0,previewRefreshDelay())))snapshot.dirty=true;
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
  function setSourcePreviewStatus(element, message, pending = false) {
    // Only these two links have fixed source identities. They request fresh
    // detail on activation. Retire the old value without losing focus while
    // the next quote is pending. Errors still release the old action link.
    if (pending && (element.id === "conversion-preview" || element.id === "breathing-preview") &&
        element.hasAttribute?.("data-reading")) {
      const value = element.querySelector(".source-value"), caption = element.querySelector(".source-caption");
      if (value && caption) {
        setTextIfChanged(caption, "");
        setTextIfChanged(value, message);
        setBusyIfChanged(element, true);
        return;
      }
    }
    if(element.hasAttribute?.("data-source-link"))WIS.UI.Reading?.unlink(element);
    setTextIfChanged(element,message);
  }
  function setActionFailure(card,reason) {
    let button=card.querySelector(".action-error");
    if(!reason){
      button?.remove();
      return;
    }
    if(!button){
      button=document.createElement("button");
      button.type="button";
      button.className="action-info action-error";
      button.textContent="查看原因";
      button.setAttribute("aria-haspopup","dialog");
      card.querySelector("h2").append(button);
    }
    button.dataset.reason=reason;
  }
  let rejectedTraining=null;
  function clearPreviewFailure(element) {
    const card=element.closest?.(".action-card");
    const rejected=element.id==="conversion-preview"&&rejectedTraining&&
      rejectedTraining.owner===currentPreviewOwner()?rejectedTraining.details:"";
    if(card)setActionFailure(card,rejected);
    else {
      const details=element.parentElement?.querySelector?.(".calculation-details");
      if(details)details.hidden=true;
    }
  }
  function showSourcePreviewFailure(element, error) {
    const failure = WIS.UI.ActionView?.previewFailure(error) || {
      code: error.code || "preview-unavailable", message: "暂时无法计算收益。", details: String(error.message || error)
    };
    setSourcePreviewStatus(element, failure.message);
    const card=element.closest?.(".action-card");
    if(card)setActionFailure(card,failure.details);
    else if (element.ownerDocument?.createElement) {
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
    const previous = heavyPreviewCache.get(element);
    return renderingStructure || !previous || previous.owner !== currentPreviewOwner() ||
      previous.revision !== structureRevision || Date.now() - previous.at >= HEAVY_PREVIEW_REFRESH_MS;
  }
  function rememberPreview(element, records) {
    heavyPreviewCache.set(element, { owner:currentPreviewOwner(), revision:structureRevision, at:Date.now(), records });
  }
  function setPreviewText(element, compute) {
    if (!previewVisible(element) || !heavyPreviewDue(element)) return;
    const value=compute();
    setTextIfChanged(element, element.hasAttribute("data-reading") && element.closest(".single-upgrade") ?
      value.replace(/^(?:当前|解锁后)：/,"") : value);
    rememberPreview(element);
  }
  function cancelSourcePreviewWorks(resetRetry = true) {
    if(resetRetry)sourcePreviewAttempts=new WeakMap();
    for(const entry of sourcePreviewWorks.values()){entry.unsubscribe?.();entry.work?.cancel();entry.effects?.cancel();}sourcePreviewWorks.clear();
  }
  let trainingBaseAffordable = null;
  // Each confirmed root is a new read-only session view. The base quote is
  // display-only. Balance-window quotes and actual payments remain live.
  const trainingEligibility = new WeakMap();
  function canTrainFromConfirmedBalance() {
    const current=runtime.getState(), fixed=current===context.confirmedState?.();
    if(fixed && trainingEligibility.has(current))return trainingEligibility.get(current);
    const enough=WIS.Core.Resources.canAfford("core.joules",10,current);
    if(fixed)trainingEligibility.set(current,enough);
    return enough;
  }
  function syncTrainingPreviewBoundary(element) {
    // Read the complete balance, never the rounded display. Crossing the fixed
    // base threshold is an action-availability event, not an automatic refresh.
    const affordable = canTrainFromConfirmedBalance();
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
  function sourcePreviewBoosted() {
    return WIS.Simulation.Compensation.eligibleAtEnqueue(runtime.getState());
  }
  function sameSourcePreviewRequest(a, b) {
    return !!a && a.boosted === b.boosted && a.ids.length === b.ids.length && a.ids.every((id, i) => id === b.ids[i]) &&
      a.options.assumeUnlocked === b.options.assumeUnlocked &&
      !!a.options.includeProcess === !!b.options.includeProcess && !!a.options.includeInputs === !!b.options.includeInputs &&
      Object.keys(a.options.actionFinals || {}).length === Object.keys(b.options.actionFinals || {}).length &&
      Object.entries(a.options.actionFinals || {}).every(([key, value]) => value === b.options.actionFinals?.[key]);
  }
  // Join only single, ordinary rows from the same render snapshot. Each
  // consumer keeps its own freshness checks and can detach independently.
  function joinSourcePreviews(entry) {
    const math=WIS.Simulation.MathWorker;
    const eligible=e=>!e.work&&!e.isolate&&e.original===entry.original&&e.owner===entry.owner&&
      e.revision===entry.revision&&e.request.boosted===entry.request.boosted&&
      e.request.ids.length===1&&['training','fitness','rock'].includes(e.request.ids[0])&&
      !e.request.options.assumeUnlocked&&!e.request.options.actionFinals&&
      !e.request.options.includeProcess&&!e.request.options.includeInputs&&e.current();
    if(!math||!eligible(entry))return;
    const members=Array.from(sourcePreviewWorks.values()).filter(eligible);
    if(members.length<2)return;
    const ids=members.map(e=>e.request.ids[0]);
    if(new Set(ids).size!==ids.length)return;
    const confirmedDomain=context.confirmedDomain?.(entry.original);
    const snapshot=confirmedDomain?entry.original:WIS.Core.State.cloneForSimulation(entry.original);
    const request={...entry.request,ids};
    const live=new Set(members),current=()=>members.some(e=>live.has(e)&&e.current());
    const local=()=>WIS.Simulation.PureMathWork.create('source-preview',confirmedDomain?WIS.Core.State.cloneForSimulation(snapshot):snapshot,request,{isCurrent:current});
    const work=math.createWork('source-preview',snapshot,request,{local,isCurrent:current,previewWire:{snapshot,requestQuote:context.requestQuote,domain:confirmedDomain},urgent:members.some(e=>e.urgent)});
    members.forEach((e,i)=>{
      e.joined=true;
      e.work={
        advance:opts=>work.advance(opts),
        waiting:()=>work.waiting?.(),
        result(){
          const result=work.result();
          return {records:[result.records[i]],nextPowerJ:ids[i]==='training'?result.nextPowerJ:undefined};
        },
        cancel(){if(live.delete(e)&&!live.size)work.cancel();}
      };
      e.unsubscribe=work.onReady?.(()=>window.setTimeout(e.resume,0));
    });
  }
  function scheduleSourcePreview(element, sourceIds, options = {}, publishRecords = WIS.UI.SourcePreview.writeRecords) {
    const request = { boosted:sourcePreviewBoosted(), ids: Array.isArray(sourceIds) ? [...sourceIds] : [sourceIds],
      options: { ...options, actionFinals: options.actionFinals ? { ...options.actionFinals } : null } };
    const existing = sourcePreviewWorks.get(element);
    if (existing) {
      if (existing.current() && sameSourcePreviewRequest(existing.request, request)) return;
      existing.cancel();
      // A layout revision can replace the first read before its first frame
      // (for example when a second system reveals more actions). An unstarted
      // read has no published value to keep during the normal refresh delay.
      if (existing.first && (!existing.work || existing.explicit) || !sameSourcePreviewRequest(existing.request, request))
        sourcePreviewAttempts.delete(element);
    }
    const first = !heavyPreviewCache.has(element), explicit = request.ids.some(id => explicitPreviewRequests.has(id));
    if (first) setSourcePreviewStatus(element, '正在计算收益…', true);
    if (document.hidden || importTransaction || !previewVisible(element) || explorationHoldActive || context.isDeferredActionPending?.()) return;
    const last = sourcePreviewAttempts.get(element), elapsed = performance.now() - last?.at;
    const prior=heavyPreviewCache.get(element);
    const detailed=!!(options.includeProcess||options.includeInputs);
    const rest=!first&&!explicit&&!detailed&&prior?.at!==-Infinity&&prior?.owner===currentPreviewOwner()&&
      prior?.revision===structureRevision&&prior?.generation===explorationPreviewGeneration ? last?.idleDelay||0 : 0;
    if (last !== undefined && sameSourcePreviewRequest(last.request, request) && elapsed >= 0 &&
        elapsed < Math.max(rest,previewRefreshDelay(last.urgent))) {
      // A cancelled worker no longer has a completion callback. An empty
      // preview needs its own wakeup even when the game clock has stopped.
      const needsDetails = detailed && (!sameSourcePreviewRequest(prior?.request, request) ||
        options.includeProcess && !prior?.records?.[0]?.process);
      if ((first || needsDetails) && !last.retryScheduled) {
        last.retryScheduled = true;
        window.setTimeout(() => {
          last.retryScheduled = false;
          if (sourcePreviewAttempts.get(element) === last && !sourcePreviewWorks.has(element) && previewVisible(element))
            publishPreview({urgent:true});
        }, Math.ceil(previewRefreshDelay(last.urgent) - elapsed));
      }
      return;
    }
    const urgent = first || explicit || detailed || last?.urgent === true ||
      prior.owner !== currentPreviewOwner() || prior.revision !== structureRevision ||
      prior.generation !== explorationPreviewGeneration || !sameSourcePreviewRequest(prior.request,request);
    for (const id of request.ids) explicitPreviewRequests.delete(id);
    const retry = { at: performance.now(), urgent, request }; sourcePreviewAttempts.set(element, retry);
    const original = runtime.getState(), revision = structureRevision, generation = explorationPreviewGeneration;
    const entry = { original, owner:currentPreviewOwner(), revision, urgent, first, explicit, request, work: null, effects: null };
    sourcePreviewWorks.set(element, entry);
    const current = () => sourcePreviewWorks.get(element) === entry && currentPreviewOwner() === entry.owner &&
      request.boosted === sourcePreviewBoosted() &&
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
        if (!entry.work) joinSourcePreviews(entry);
        if (!entry.work) {
          const confirmedDomain=context.confirmedDomain?.(original);
          const snapshot=confirmedDomain?original:WIS.Core.State.cloneForSimulation(original);
          const local=()=>WIS.Simulation.PureMathWork.create('source-preview',confirmedDomain?WIS.Core.State.cloneForSimulation(snapshot):snapshot,request,{isCurrent:current});
          // These action and martial previews are expensive on the render thread.
          entry.work=WIS.Simulation.MathWorker&&request.ids.some(id=>['training','fitness','rock','martialQiJ'].includes(id))?WIS.Simulation.MathWorker.createWork('source-preview',snapshot,request,{local,isCurrent:current,previewWire:{snapshot,requestQuote:context.requestQuote,domain:confirmedDomain},urgent}):local();
          entry.unsubscribe=entry.work.onReady?.(()=>window.setTimeout(run,0));
        }
        const next = entry.work.advance({ deadline: performance.now() + 3, maximumOperations: 256, minimumOperations: entry.urgent ? 128 : 32 });
        if (!next.done) { if(!entry.work.waiting?.())window.setTimeout(run, previewContinuationDelay(entry.urgent)); return; }
        const { records, nextPowerJ } = entry.work.result();
        if (!current()) { cancel(); return; }
        clearPreviewFailure(element);
        // Only the passive label may rest. New owners, thresholds, actions
        // and detail queries use their normal immediate paths. No timers
        // or snapshots are retained just to check the display again.
        const duration=performance.now()-retry.at;
        const high=state.joules?.layer>=1&&state.power?.layer>=1;
        const unchanged=!urgent&&!explicit&&!detailed&&(duration>=80||high)&&prior&&
          sameSourcePreviewRequest(prior.request,request)&&
          (nextPowerJ===prior.nextPowerJ||nextPowerJ!==undefined&&prior.nextPowerJ!==undefined&&
           format(nextPowerJ,0)===format(prior.nextPowerJ,0));
        const label=unchanged?element.textContent:null;
        publishRecords(element, records, format, request.options);
        if(unchanged&&label&&element.textContent===label)retry.idleDelay=high?3000:Math.min(3000,Math.ceil(duration*18));
        rememberPreview(element, records);
        Object.assign(heavyPreviewCache.get(element), { nextPowerJ, request, generation, ...(entry.refreshAfterCompletion ? { at: -Infinity } : {}) });
        retry.urgent = false; cancel(); if(request.ids.includes('training'))renderTrainingPreviewControls(syncTrainingPreviewBoundary(element));
      } catch (error) {
        if (current() && entry.joined) {
          // A single bad row must not suppress independent preview results.
          // Retry each consumer once through its own ordinary error path.
          entry.unsubscribe?.();
          entry.work.cancel();
          entry.work=null;
          entry.joined=false;
          entry.isolate=true;
          window.setTimeout(run,0);
          return;
        }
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
    entry.resume=run;
    // A first training row can join its sibling actions as soon as this
    // render has finished. The session worker reads an acknowledged snapshot.
    // Keep normal previews and isolated local work behind the paint boundary.
    if(first&&request.ids.includes('training')&&typeof window.queueMicrotask==='function'&&
       WIS.Simulation.MathWorker&&context.requestQuote&&context.confirmedDomain?.(original))
      window.queueMicrotask(run);
    else afterExplorationPreviewPaint(run);
  }
  function writeSourcePreview(elementId, sourceIds, assumeUnlocked = false, actionFinals = null, publishRecords) {
    const element = byId(elementId);
    if (!previewVisible(element)) return [];
    // Rendering only reads published presentation results. Formal actions still
    // compute their own synchronous Preview; this cache never feeds settlement.
    if (element.dataset && element.dataset.sourceLink === undefined) element.dataset.sourceLink = "";
    let cached = heavyPreviewCache.get(element);
    const boosted=sourcePreviewBoosted();
    if (cached && (cached.request?.boosted!==boosted ||
        (publishRecords && (cached.owner !== currentPreviewOwner() || cached.generation !== explorationPreviewGeneration)))) {
      heavyPreviewCache.delete(element);
      sourcePreviewAttempts.delete(element);
      cached = undefined;
    }
    const request = { boosted, ids: Array.isArray(sourceIds) ? sourceIds : [sourceIds], options: { assumeUnlocked, actionFinals } };
    if (heavyPreviewDue(element) || cached?.generation !== explorationPreviewGeneration || !sameSourcePreviewRequest(cached?.request, request)) {
      scheduleSourcePreview(element, sourceIds, request.options, publishRecords);
    }
    return heavyPreviewCache.get(element)?.records || [{ final: ZERO }];
  }

  // Completion changes only preview text and its dependent controls.
  function renderTrainingPreviewControls(trainingBaseReady) {
      trainingCombo?.render();
      const cachedTraining = heavyPreviewCache.get(byId("conversion-preview"));
      const nextPowerJ = WIS.Core.Amount?.enabled()?cachedTraining?.nextPowerJ:joulesForNextBasePower();
      setTextIfChanged(byId("next-power-j"), cachedTraining?.error ? "暂时无法计算下一档需求。" :
        nextPowerJ === undefined ? "正在计算下一档需求…" : `下一点基础战力所需：${format(nextPowerJ, 0)} J`);
      const busy = context.isDeferredActionPending?.() === true;
      const windowOnly=!trainingBaseReady&&enoughByWindow("joules",10);
      if(windowOnly)setSourcePreviewStatus(byId("conversion-preview"),"正在计算收益…",true);
      const previewGain = windowOnly?undefined:cachedTraining?.records?.[0]?.final;
      const view = WIS.UI.ActionView.training({
        enough: trainingBaseReady || windowOnly, busy,
        waitingForHistory: busy && offlineCatchUpStatus.historicalOnlinePending, previewGain,
        geneAvailable: WIS.Cultivation?.Science?.geneAvailable?.(state),
        guardedPower: previewGain != null && state.power?.layer > 0 && WIS.Power.ScaleLogic.trainingCanRetainJ(state) ? state.power : null
      });
      renderTrainingControl(view);
  }
  // The latest installed balance can change before the next page render.
  // Consume eligibility changes immediately; a full render will see the
  // same threshold and reuse the pending quote.
  // A balance window is only a visual hint between two real settlements.
  // Once six consecutive paints leave all four readouts unchanged, compare
  // each new confirmation to the last visible strings. A visible unmet
  // purchase or the first training meter always needs exact interim funds.
  const balanceFields=[["joules","joules"],["power","power"],["mana","mana"],["immortal-power","immortalPower"]];
  let steadyBalance=null;
  function idleReadouts(){
    if(activePage!=="actions"||actionTab!=="ordinary-actions"||
       !(state.joules?.layer>=1&&state.power?.layer>=1)||!canTrainFromConfirmedBalance()||
       !rawById("training-goal")?.hidden)return null;
    for(const [button] of balanceButtons)if(button.disabled&&button.isConnected&&previewVisible(button))return null;
    return balanceFields.map(([,key])=>formatStock(state[key])).join("|");
  }
  function wantsBalanceWindow(){
    if(!steadyBalance)return true;
    if(steadyBalance.owner!==currentPreviewOwner()||steadyBalance.revision!==structureRevision||
       steadyBalance.readouts!==idleReadouts()){
      steadyBalance=null;
      return true;
    }
    return steadyBalance.count<6||performance.now()-steadyBalance.at>=2500;
  }
  function noteBalancePaint(changed){
    const readouts=!changed&&idleReadouts();
    if(!readouts){steadyBalance=null;return;}
    const owner=currentPreviewOwner();
    const same=steadyBalance&&steadyBalance.owner===owner&&steadyBalance.revision===structureRevision&&
      steadyBalance.readouts===readouts;
    steadyBalance={owner,revision:structureRevision,readouts,at:performance.now(),count:same?steadyBalance.count+1:1};
  }
  function refreshBalanceWindow() {
    if(!session?.balanceView?.() || document.hidden || !runtime.canPresentState() ||
       offlineCatchUpStatus.locked || importTransaction || importSave.pending ||
       context.isDeferredActionPending?.() || session.recoverySuspended?.())return;
    let changed=false;
    for(const [id,key] of balanceFields){
      const node=rawById(id);
      if(node&&previewVisible(node)){
        const next=formatStock(balanceValue(key));
        if(node.textContent!==next)changed=true;
        setTextIfChanged(node,next);
      }
    }
    noteBalancePaint(changed);
    for(const [button,{key,cost}] of balanceButtons){
      if(!button.isConnected){balanceButtons.delete(button);continue;}
      if(button.disabled&&previewVisible(button)&&enoughByWindow(key,cost)){
        setDisabledIfChanged(button,false);
        if(activePage==="upgrades"){
          const group=button.closest("#ordinary-upgrades-panel .upgrade-group");
          if(group)WIS.UI.Cards.updateUpgradeGroup(group,state.hideUnlockedUpgrades);
        }
      }
    }
    refreshTrainingControl();
  }
  function refreshTrainingControl() {
    if (activePage !== "actions" || actionTab !== "ordinary-actions" || document.hidden ||
        importTransaction || importSave.pending || session?.recoverySuspended?.() || offlineCatchUpStatus.locked || !runtime.canPresentState() ||
        context.isDeferredActionPending?.()) return;
    martialPage.refreshConversion();
    const button = rawById("train-button");
    if (!button || trainingBaseAffordable === null) return;
    const prior=trainingBaseAffordable,preview=rawById("conversion-preview");
    const confirmed=syncTrainingPreviewBoundary(preview);
    const enough=confirmed||enoughByWindow("joules",10);
    if (prior!==confirmed) {
      clearPreviewFailure(preview);
      writeSourcePreview("conversion-preview","training");
    } else if (enough&&!confirmed) {
      // A balance-window hint may enable the control before the confirmed
      // root changes. Never publish the previous root's zero as its quote.
      setSourcePreviewStatus(preview,"正在计算收益…",true);
    }
    if (!rawById("training-goal").hidden) {
      // The first-use meter refreshes on each confirmation, even between full renders.
      setTextIfChanged(rawById("joules"),formatStock(balanceValue("joules")));
      renderFirstTrainingMeter(enough);
    }
    if (button.disabled === enough || button.getAttribute("aria-busy") === "true")
      renderTrainingControl(WIS.UI.ActionView.training({enough, busy:false}));
  }
  // Between ticks the resource bar can show a newer balance than state.joules.
  // Use its display value here too. Eligibility still comes from the exact quote.
  function renderTrainingGoal(trainingBaseReady) {
    const first = state.highestScaleIndex === 0 && !hasAchievement("powerOne");
    setHiddenIfChanged(byId("training-goal"), !first);
    if (first) renderFirstTrainingMeter((trainingBaseReady ?? canTrainFromConfirmedBalance()) || enoughByWindow("joules",10));
  }
  function renderFirstTrainingMeter(enough) {
    const balance=balanceValue("joules"), meter=byId("training-meter");
    const amount=enough?10:WIS.Core.BigNum.min(balance,10).toNumber();
    if(meter.value!==amount)meter.value=amount;
    const shown=enough?"10":format(balance);
    setTextIfChanged(byId("training-goal-value"),(!enough&&Number(shown)>=10?"<10":shown)+" / 10 J");
  }
  function renderTrainingControl(view) {
    const button = byId("train-button"), busy = String(view.reasonCode === "busy");
    setTextIfChanged(button, view.label);
    setDisabledIfChanged(button, !view.enabled);
    const reason = byId("training-availability");
    const needJ = view.reasonCode === "need-j", first = !byId("training-goal").hidden;
    const minimum = needJ && first;
    // A cost and its exceptional state share a fixed slot next to the name.
    // The first-use meter already states the minimum. Keep its accessible description.
    const low = view.enabled && !!view.reason;
    const status = view.reasonCode === "tiny-power" ? "增幅极小，可能保留 J" :
      low ? "上次预估不足 1 战力" : needJ && !first ? "消耗全部 J · 需 10 J" : view.reason;
    const hint = low ? view.reason : "";
    if (reason.title !== hint) reason.title = hint;
    setTextIfChanged(reason,status);
    const spend=byId("training-spend"), showReason=!!view.reason && !minimum;
    if(reason.hidden!==minimum)reason.hidden=minimum;
    if(spend.hidden!==showReason)spend.hidden=showReason;
    if (button.getAttribute("aria-busy") !== busy) button.setAttribute("aria-busy", busy);
  }
  function renderBreathingPreviewResult(snapshot,breathingElement) {
      toggleClassIfChanged(breathingElement,"source-gain-preview",true);
      if(snapshot?.records){WIS.UI.SourcePreview.writeRecords(breathingElement,snapshot.records,format);clearPreviewFailure(breathingElement);}
      else if (snapshot?.error) showSourcePreviewFailure(breathingElement, { message: snapshot.error });
      else setSourcePreviewStatus(breathingElement, "正在计算收益…", true);
      const nextManaJ = WIS.Core.Amount?.enabled()?snapshot?.value?.nextManaJ:joulesForNextBaseMana();
      setTextIfChanged(byId("next-mana-j"), snapshot?.error ? "暂时无法计算下一档需求。" : breathingNextBaseManaRequirementText(nextManaJ,state.joules));
      renderBreathingControls();
  }
  function renderBreathingControls() {
      // Read current isolation even when an earlier preview finishes late.
      const breathingBusy=context.isDeferredActionPending?.()===true;
      setTextIfChanged(byId("breathing-button"),breathingBusy?"计算中…":"吐纳");
      setBusyIfChanged(byId("breathing-button"),breathingBusy);
      setDisabledIfChanged(byId("breathing-button"),WIS.Cultivation.ScienceReplay.isolated(state)||ltBN(state.joules,3000));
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
      state.cultivation?.active, state.cultivation?.additional, state.activeChallenge, state.equalHeavenLongevityUnlocked,
      state.longevityLevel, state.goldenCoreLongevityLevel, state.longevity800Level, state.auraIntoBodyUnlocked,
      state.runningLevel, state.rockLevel, state.humanGhostTransformationPurchased,
      state.ghostManTransformationPurchased, state.continentSplitPurchased,
      state.enduranceEnhancementPurchased, state.hyperRegenerationPurchased,
      state.biologicalQuantificationPurchased, state.rockStrikePurchased,
      state.mountainCollapsePurchased, state.earthSplitPurchased, state.destroyCountryPurchased,
      a.trueBrick, a.trueScale2, a.scale7];
    const martial = WIS.Cultivation.Martial;
    if (martial.active(state)) {
      // Only these tiers can change a displayed cap or effective level. The
      // formal factor already includes learned forms, challenge rules, Qi and imprints.
      const factor = (tier, contributes) => contributes ? martial.huntianFactor(state, tier) : 1;
      key.push(factor(4, state.enduranceEnhancementPurchased || state.rockStrikePurchased),
        factor(5, state.mountainCollapsePurchased),
        factor(6, state.hyperRegenerationPurchased || state.earthSplitPurchased),
        factor(7, state.biologicalQuantificationPurchased || state.destroyCountryPurchased ||
          state.humanGhostTransformationPurchased || state.ghostManTransformationPurchased),
        factor(8, state.continentSplitPurchased));
    }
    const reusable = actionLevelProviders !== null && WIS.Core.Effects.providerIds?.().join('|') === actionLevelProviders;
    if (reusable && actionLevelPresentation?.key.length === key.length && actionLevelPresentation.key.every((value, i) => Object.is(value, key[i]))) return actionLevelPresentation;
    const fitnessCap = fitnessLevelCap(), rockCap = rockLevelCap();
    const fitnessLevel = effectiveFitnessLevel(), rockLevel = effectiveRockLevel();
    const nextRunningCost = runningCost(), nextRockCost = rockCost();
    const view = { key, fitnessCap, rockCap, nextRunningCost, nextRockCost,
      fitnessText: fitnessLevel!==state.runningLevel ? `生效 ${format(fitnessLevel)} 级` : `${state.runningLevel} / ${fitnessCap} 级`,
      rockText: state.rockLevel>0&&rockLevel!==state.rockLevel ? `生效 ${format(rockLevel)} 级` : `${state.rockLevel} / ${rockCap} 级`,
      runningCostText: `消耗 ${formatCost(nextRunningCost)} 战力`,
      rockCostText: `消耗 ${formatCost(nextRockCost)} 战力` };
    actionLevelPresentation = view; // Publish only after every calculation succeeds.
    return view;
  }
  function renderPageContent(pageName) {
    if(pageName==="actions")renderActionContent();
    else if(pageName==="upgrades")renderUpgradeContent();
    else if(pageName==="cultivation")renderCultivationContent();
    else if(pageName==="statistics")renderStatisticsContent();
    sortCostGroups();
  }

  function ghostBackEffect() {
    // The two effects depend on purchase as well as activation. Project
    // ownership for the preview without changing the player's actual switch.
    const s=state.ghostBackPurchased?state:Object.create(state,{ghostBackPurchased:{value:true}});
    const scale=WIS.Power.ScaleLogic;
    const power=WIS.Cultivation.Martial.huntianValue(s,3,scale.ghostBackPowerMultiplier(s,true));
    return "激活时 J ×"+format(scale.ghostBackJMultiplier(s,true),2)+" · 战力 ×"+format(power,2);
  }
  function renderActionContent() {
    let actionLevels;
    {
      // A missing presentation result must not lock out explicit training.
      // The action's cooperative work proves final gain before spending;
      // automatic first previews continue to yield to online debt.
      const trainingBaseReady = syncTrainingPreviewBoundary(byId("conversion-preview"));
      renderTrainingGoal(trainingBaseReady);
      writeSourcePreview("conversion-preview", "training", false);
      renderTrainingPreviewControls(trainingBaseReady);
    }
    {
      const levelView = actionLevels = actionLevelPresentationSnapshot();
      const { fitnessCap, nextRunningCost } = levelView;
      setHiddenIfChanged(byId("running-action"), ltBN(state.totalPower, 1));
      setHiddenIfChanged(byId("running-first-help"), state.runningLevel !== 0 || state.highestScaleIndex !== 0 ||
        !!state.activeChallenge || !!state.cultivation.active || !!state.meta?.infinity?.unlocked || !!state.unlockedAchievements?.brick);
      setTextIfChanged(byId("running-level"), levelView.fitnessText);
      writeSourcePreview("running-rate", "fitness", false);
      setTextIfChanged(byId("running-cost"), state.runningLevel >= fitnessCap ? "" : levelView.runningCostText);
      toggleClassIfChanged(byId("running-action"), "at-cap", state.runningLevel >= fitnessCap);
      setTextIfChanged(byId("running-label"), state.runningLevel >= fitnessCap ? "已达上限" : "升级");
      updatePowerButton(byId("buy-running"), state.runningLevel < fitnessCap, nextRunningCost);
    }
    {
      const levelView = actionLevels;
      const { rockCap, nextRockCost } = levelView;
    setHiddenIfChanged(byId("rock-action"), !state.wallUnlocked);
    setHiddenIfChanged(byId("ghost-back-action"), !state.ghostBackPurchased);
    toggleClassIfChanged(byId("ghost-back-action"), "purchased", state.ghostBackActive);
    setTextIfChanged(byId("ghost-back-description"), WIS.Cultivation.Martial.active(state) && WIS.Cultivation.Martial.get(state).abilities.shenQiao ? "激活时提升战力获取，J 获取不变。" : "激活时降低J获取，提升战力获取。");
    if(state.ghostBackPurchased)setTextIfChanged(byId("ghost-back-effect"), ghostBackEffect());
    setTextIfChanged(byId("ghost-back-state"), state.ghostBackActive ? "当前已激活" : "当前未激活");
    setTextIfChanged(byId("toggle-ghost-back"), state.ghostBackActive ? "关闭" : "激活");
    setDisabledIfChanged(byId("toggle-ghost-back"), !state.ghostBackPurchased);
    setTextIfChanged(byId("rock-level"), levelView.rockText);
    writeSourcePreview("rock-rate", "rock", false);
    setTextIfChanged(byId("rock-cost"), state.rockLevel >= rockCap ? "" : levelView.rockCostText);
    toggleClassIfChanged(byId("rock-action"), "at-cap", state.rockLevel >= rockCap);
    setTextIfChanged(byId("rock-label"), state.rockLevel >= rockCap ? "已达上限" : "升级");
    updatePowerButton(byId("buy-rock"), state.rockLevel < rockCap, nextRockCost);
    }
    {
    const immortalActionsActive=immortalCultivationActive();
    const breathingVisible=immortalActionsActive && state.qiRefiningUnlocked;
    const explorationVisible=immortalActionsActive && state.goldenCoreUnlocked;
    setHiddenIfChanged(byId("immortal-actions"), !breathingVisible && !explorationVisible);
    setHiddenIfChanged(byId("breathing-action"), !breathingVisible);
    setHiddenIfChanged(byId("exploration-action"), !explorationVisible);
    if (breathingVisible && previewVisible(byId("breathing-preview"))) {
      const breathingElement = byId("breathing-preview");
      renderBreathingPreviewResult(explorationPreviewSnapshot('breathing',breathingElement),breathingElement);
    } else if (breathingVisible) renderBreathingControls();
    if (explorationVisible) {
    const explorationBusy=context.isDeferredActionPending?.()===true;
    setTextIfChanged(byId("exploration-button"),explorationBusy?"计算中…":"探寻");
    setBusyIfChanged(byId("exploration-button"),explorationBusy);
    setTextIfChanged(byId("exploration-cost"), "消耗战力的 10%，至少 1M");
    // A stale low-yield preview must never prevent a newly valid live action.
    // The formal action is the authority for gain and payment eligibility.
    setDisabledIfChanged(byId("exploration-button"), WIS.Cultivation.ScienceReplay.isolated(state) || !Immortal.explorationEnabled() ||
      ltBN(explorationPowerCost(), EXPLORATION_MINIMUM_POWER_COST));
    }
    }
  }

  function renderUpgradeContent() {
    const huntian = (tier,value,base=1) => WIS.Cultivation.Martial.huntianValue(state,tier,value,base);
    if(upgradeGroup("normal")){
      setPreviewText(byId("gym-preview"), () => `${state.gymPurchased ? "当前：" : "试算 "}J 获取 ×${format(state.gymPurchased ? gymMultiplier() : mulBN(gymPotentialMultiplier(), sonicMovementMultiplier()), 2)}`);
      setPreviewText(byId("exercise-preview"), () => `${state.exercisePurchased ? "当前：" : "解锁后："}J 获取 ×${format(state.exercisePurchased ? exerciseMultiplier() : mulBN(exercisePotentialMultiplier(), extremeExerciseEffectMultiplier()), 2)}`);
      updateOneTimeUpgrade("exercise-upgrade", "buy-exercise", state.exercisePurchased, POWER_COSTS.exercise);
      updateOneTimeUpgrade("gym-upgrade", "buy-gym", state.gymPurchased, POWER_COSTS.gym);
    }
    if(upgradeGroup("brick",state.brickUnlocked || state.scatterRetentionLevel >= 2)){
      setPreviewText(byId("transcendent-preview"), () => `${state.transcendentPurchased ? "当前：" : "解锁后："}战力获取 ×${format(WIS.Cultivation.Martial.huntianValue(state,1,state.transcendentPurchased ? transcendentMultiplier() : transcendentPotentialMultiplier()), 2)}`);
      writeSourcePreview("focus-preview", "focus", true);
      renderBaseMultiplier("breathing-method", "跑步", state.breathingMethodPurchased, "kuHai");
      renderBaseMultiplier("extreme-exercise", "运动", state.extremeExercisePurchased, "mingQuan");
      updateOneTimeUpgrade("transcendent-upgrade", "buy-transcendent", state.transcendentPurchased, POWER_COSTS.transcendent, state.brickUnlocked);
      updateOneTimeUpgrade("focus-upgrade", "buy-focus", state.focusPurchased, POWER_COSTS.focus, state.brickUnlocked);
      updateOneTimeUpgrade("breathing-method-upgrade", "buy-breathing-method", state.breathingMethodPurchased, POWER_COSTS.breathingMethod, state.brickUnlocked);
      updateOneTimeUpgrade("extreme-exercise-upgrade", "buy-extreme-exercise", state.extremeExercisePurchased, POWER_COSTS.extremeExercise, state.brickUnlocked);
    }
    if(upgradeGroup("wall",state.wallUnlocked || state.scatterRetentionLevel >= 3)){
      setPreviewText(byId("water-preview"), () => `${state.waterPurchased ? "当前：" : "解锁后："}J 获取 ×${format(huntian(2,waterPotentialJMultiplier()), 2)}`);
      writeSourcePreview("ghost-brain-preview", "ghostBrain", true);
      setPreviewText(byId("natural-strength-preview"), () => `${state.naturalStrengthPurchased ? "当前：" : "解锁后："}战力获取 ×${format(huntian(2,naturalStrengthPotentialMultiplier()), 2)}`);
      setPreviewText(byId("mental-power-preview"), () => `${state.mentalPowerPurchased ? "当前：集中比例" : "解锁后：集中比例"} ${state.mentalPowerPurchased ? `${(focusPercent() * 100).toFixed(1)}%` : "+"+format(huntian(2,1,0),2)+"个百分点"}`);
      setPreviewText(byId("life-power-preview"), () => `${state.lifePowerPurchased ? "当前：" : "解锁后："}健身倍率 ×${format(huntian(2,1.50),3)}`);
      updateOneTimeUpgrade("water-upgrade", "buy-water", state.waterPurchased, POWER_COSTS.water, state.wallUnlocked);
      updateOneTimeUpgrade("ghost-brain-upgrade", "buy-ghost-brain", state.ghostBrainPurchased, POWER_COSTS.ghostBrain, state.wallUnlocked);
      updateOneTimeUpgrade("natural-strength-upgrade", "buy-natural-strength", state.naturalStrengthPurchased, POWER_COSTS.naturalStrength, state.wallUnlocked);
      updateOneTimeUpgrade("mental-power-upgrade", "buy-mental-power", state.mentalPowerPurchased, POWER_COSTS.mentalPower, state.wallUnlocked);
      updateOneTimeUpgrade("life-power-upgrade", "buy-life-power", state.lifePowerPurchased, POWER_COSTS.lifePower, state.wallUnlocked);
    }
    if(upgradeGroup("house",state.highestScaleIndex >= 3)){
      setPreviewText(byId("my-style-preview"), () => `${state.myStylePurchased ? "当前：" : "解锁后："}健身倍率 ×${format(huntian(3,myStylePotentialFitnessMultiplier()), 2)}`);
      setPreviewText(byId("intuition-preview"), () => `${state.intuitionPurchased ? "当前：" : "解锁后："}集中倍率 ×${format(huntian(3,intuitionPotentialFocusMultiplier()), 2)}`);
      setPreviewText(byId("ghost-back-preview"), ghostBackEffect);
      setPreviewText(byId("sonic-movement-preview"), () => `${state.sonicMovementPurchased ? "当前：" : "解锁后："}跑步倍率 ×${format(state.sonicMovementPurchased ? sonicMovementMultiplier() : sonicMovementPotentialMultiplier(), 2)}`);
      setPreviewText(byId("carbon-limit-preview"), () => `${state.carbonLimitPurchased ? "当前：" : "解锁后："}健身倍率 +${format(huntian(3,carbonLimitPotentialFitnessBonus(),0), 2)}`);
      writeSourcePreview("killing-intent-preview", "killingIntent", true);
      updateOneTimeUpgrade("my-style-upgrade", "buy-my-style", state.myStylePurchased, POWER_COSTS.myStyle);
      updateOneTimeUpgrade("intuition-upgrade", "buy-intuition", state.intuitionPurchased, POWER_COSTS.intuition);
      updateOneTimeUpgrade("ghost-back-upgrade", "buy-ghost-back", state.ghostBackPurchased, POWER_COSTS.ghostBack, state.highestScaleIndex >= 3);
      updateOneTimeUpgrade("sonic-movement-upgrade", "buy-sonic-movement", state.sonicMovementPurchased, POWER_COSTS.sonicMovement);
      updateOneTimeUpgrade("carbon-limit-upgrade", "buy-carbon-limit", state.carbonLimitPurchased, POWER_COSTS.carbonLimit, state.highestScaleIndex >= 3);
      updateOneTimeUpgrade("killing-intent-upgrade", "buy-killing-intent", state.killingIntentPurchased, POWER_COSTS.killingIntent, state.highestScaleIndex >= 3);
    }
    if(upgradeGroup("building",state.highestScaleIndex >= 4)){
      setPreviewText(byId("rock-strike-preview"), () => `${state.rockStrikePurchased ? "当前：" : "解锁后："}打岩来源 ×${format(huntian(4,2),3)}；等级上限 +${Math.floor(huntian(4,20,0))}`);
      setPreviewText(byId("high-speed-metabolism-preview"), () => `${state.highSpeedMetabolismPurchased ? "当前：" : "解锁后："}锻炼来源 ×${format(huntian(4,1.75),3)}`);
      setPreviewText(byId("endurance-enhancement-preview"), () => `${state.enduranceEnhancementPurchased ? "当前：" : "解锁后："}健身倍率 ×${format(huntian(4,2),3)}；等级上限 +${Math.floor(huntian(4,20,0))}`);
      setPreviewText(byId("bullet-time-preview"), () => `${state.bulletTimePurchased ? "当前：" : "解锁后："}战力获取 ×${format(huntian(4,1.5),3)}`);
      setPreviewText(byId("dynamic-focus-preview"), () => `${state.dynamicFocusPurchased ? "当前：" : "解锁后："}集中倍率 ×${format(huntian(4,1.5),3)}`);
      updateOneTimeUpgrade("rock-strike-upgrade", "buy-rock-strike", state.rockStrikePurchased, POWER_COSTS.rockStrike, state.highestScaleIndex >= 4);
      updateOneTimeUpgrade("high-speed-metabolism-upgrade", "buy-high-speed-metabolism", state.highSpeedMetabolismPurchased, POWER_COSTS.highSpeedMetabolism, state.highestScaleIndex >= 4);
      updateOneTimeUpgrade("endurance-enhancement-upgrade", "buy-endurance-enhancement", state.enduranceEnhancementPurchased, POWER_COSTS.enduranceEnhancement, state.highestScaleIndex >= 4);
      updateOneTimeUpgrade("bullet-time-upgrade", "buy-bullet-time", state.bulletTimePurchased, POWER_COSTS.bulletTime, state.highestScaleIndex >= 4);
      updateOneTimeUpgrade("dynamic-focus-upgrade", "buy-dynamic-focus", state.dynamicFocusPurchased, POWER_COSTS.dynamicFocus, state.highestScaleIndex >= 4);
    }
    if(upgradeGroup("street",state.highestScaleIndex >= 5)){
      setPreviewText(byId("super-perception-preview"), () => `${state.superPerceptionPurchased ? "当前：" : "解锁后："}直感倍率 ×${format(huntian(5,1.50),3)}`);
      setPreviewText(byId("invulnerable-preview"), () => `${state.invulnerablePurchased ? "当前：" : "解锁后："}健身来源 ^${format(huntian(5,1.15),3)}`);
      setPreviewText(byId("regeneration-preview"), () => `${state.regenerationPurchased ? "当前：" : "解锁后："}健身倍率 ×${regenerationFitnessMultiplier().toFixed(2)}`);
      setPreviewText(byId("superpower-preview"), () => `${state.superpowerPurchased ? "当前：" : "解锁后："}战力区域 ^${superpowerExponent().toFixed(2)}`);
      setPreviewText(byId("super-speed-thinking-preview"), () => `${state.superSpeedThinkingPurchased ? "当前：" : "解锁后："}杀气倍率 ×${format(huntian(5,5.00),3)}`);
      setPreviewText(byId("mountain-collapse-preview"), () => `${state.mountainCollapsePurchased ? "当前：" : "解锁后："}打岩来源 ^${formatFactor(mountainCollapseExponent())}；等级上限 +${Math.floor(huntian(5,20,0))}`);
      updateOneTimeUpgrade("super-perception-upgrade", "buy-super-perception", state.superPerceptionPurchased, POWER_COSTS.superPerception, state.highestScaleIndex >= 5);
      updateOneTimeUpgrade("invulnerable-upgrade", "buy-invulnerable", state.invulnerablePurchased, POWER_COSTS.invulnerable, state.highestScaleIndex >= 5);
      updateOneTimeUpgrade("regeneration-upgrade", "buy-regeneration", state.regenerationPurchased, POWER_COSTS.regeneration, state.highestScaleIndex >= 5);
      updateOneTimeUpgrade("superpower-upgrade", "buy-superpower", state.superpowerPurchased, POWER_COSTS.superpower, state.highestScaleIndex >= 5);
      updateOneTimeUpgrade("super-speed-thinking-upgrade", "buy-super-speed-thinking", state.superSpeedThinkingPurchased, POWER_COSTS.superSpeedThinking, state.highestScaleIndex >= 5);
      updateOneTimeUpgrade("mountain-collapse-upgrade", "buy-mountain-collapse", state.mountainCollapsePurchased, POWER_COSTS.mountainCollapse, state.highestScaleIndex >= 5);
    }
    if(upgradeGroup("city",state.highestScaleIndex >= 6)){
      const nextMindDivisionCost = mindDivisionCost();
      setPreviewText(byId("mind-division-preview"), () => `当前：${state.mindDivisionLevel}/3级；集中比例 ${(focusPercent() * 100).toFixed(1)}%`);
      setTextIfChanged(byId("mind-division-cost"), state.mindDivisionLevel >= 3 ? "已达到等级上限" : `消耗 ${formatCost(nextMindDivisionCost)} 战力`);
      setTextIfChanged(byId("buy-mind-division"), state.mindDivisionLevel >= 3 ? "已达上限" : "升级");
      setDisabledIfChanged(byId("buy-mind-division"), !state.focusPurchased || state.mindDivisionLevel >= 3 || !canAffordPower(nextMindDivisionCost));
      toggleClassIfChanged(byId("mind-division-upgrade"), "purchased", state.mindDivisionLevel >= 3);
      setPreviewText(byId("hyper-regeneration-preview"), () => `${state.hyperRegenerationPurchased ? "当前：" : "解锁后："}再生 ×${format(huntian(5,5)+huntian(6,10,0),3)}；健身上限 +${Math.floor(huntian(6,20,0))}`);
      setPreviewText(byId("superpower-evolution-preview"), () => `${state.superpowerEvolutionPurchased ? "当前：" : "解锁后："}异能指数 ${format(huntian(5,1.05)+huntian(6,.01,0),3)}`);
      setPreviewText(byId("earth-split-preview"), () => `${state.earthSplitPurchased ? "当前：" : "解锁后："}崩山指数 ${formatFactor(huntian(5,1.1) + huntian(6,0.02 * Math.log10(1 + (state.unlockedAchievements?.scale7 ? Math.floor(state.rockLevel*1.2) : state.rockLevel) / 10),0))}；打岩上限 +${Math.floor(huntian(6,20,0))}`);
      setPreviewText(byId("mental-domain-preview"), () => `${state.mentalDomainPurchased ? "当前：" : "解锁后："}鬼脑来源倍率 ×${format(huntian(6,5),3)}`);
      setPreviewText(byId("godspeed-preview"), () => `${state.godspeedPurchased ? "当前：" : "解锁后："}音速移动指数 ${format(huntian(6,godspeedPotentialExponent()), 3)}；音速移动倍率 ×${format(mulBN(WIS.Core.BigNum.pow(huntian(3,3.8),huntian(6,godspeedPotentialExponent())),WIS.Cultivation.Martial.abilityMultiplier(state,"otherShore")), 2)}`);
      setPreviewText(byId("subtle-preview"), () => `${state.subtlePurchased ? "当前：" : "解锁后："}集中来源 ^${format(huntian(6,1.05),3)}`);
      setPreviewText(byId("sky-split-preview"), () => `${state.skySplitPurchased ? "当前：" : "解锁后："}鬼脑来源倍率 ×${format(huntian(6,skySplitPotentialMultiplier()), 2)}`);
      updateOneTimeUpgrade("hyper-regeneration-upgrade", "buy-hyper-regeneration", state.hyperRegenerationPurchased, POWER_COSTS.hyperRegeneration, state.highestScaleIndex >= 6 && state.regenerationPurchased);
      updateOneTimeUpgrade("superpower-evolution-upgrade", "buy-superpower-evolution", state.superpowerEvolutionPurchased, POWER_COSTS.superpowerEvolution, state.highestScaleIndex >= 6 && state.superpowerPurchased);
      updateOneTimeUpgrade("earth-split-upgrade", "buy-earth-split", state.earthSplitPurchased, POWER_COSTS.earthSplit, state.highestScaleIndex >= 6 && state.mountainCollapsePurchased);
      updateOneTimeUpgrade("mental-domain-upgrade", "buy-mental-domain", state.mentalDomainPurchased, POWER_COSTS.mentalDomain, state.highestScaleIndex >= 6 && state.ghostBrainPurchased);
      updateOneTimeUpgrade("godspeed-upgrade", "buy-godspeed", state.godspeedPurchased, POWER_COSTS.godspeed, state.highestScaleIndex >= 6 && state.sonicMovementPurchased);
      updateOneTimeUpgrade("subtle-upgrade", "buy-subtle", state.subtlePurchased, POWER_COSTS.subtle, state.highestScaleIndex >= 6 && state.focusPurchased);
      updateOneTimeUpgrade("sky-split-upgrade", "buy-sky-split", state.skySplitPurchased, POWER_COSTS.skySplit, state.highestScaleIndex >= 6 && state.mentalDomainPurchased);
    }
    if(upgradeGroup("country",state.highestScaleIndex >= 7)){
      setPreviewText(byId("biological-quantification-preview"), () => `${state.biologicalQuantificationPurchased ? "当前：" : "解锁后："}健身 J ×${format(huntian(7,12),3)}；健身上限 +${Math.floor(huntian(7,30,0))}`);
      setPreviewText(byId("ghost-man-transformation-preview"), () => `${state.ghostManTransformationPurchased ? "当前：" : "解锁后："}打岩生效等级 ${state.ghostManTransformationPurchased ? effectiveRockLevel() : `${effectiveRockLevel()} + ${Math.floor(huntian(7,state.runningLevel,0))}`}`);
      setPreviewText(byId("destroy-country-preview"), () => `${state.destroyCountryPurchased ? "当前：" : "解锁后："}打岩 ×${format(huntian(7,1e4),3)}；打岩上限 +${Math.floor(huntian(7,50,0))}`);
      setPreviewText(byId("human-ghost-transformation-preview"), () => `${state.humanGhostTransformationPurchased ? "当前：" : "解锁后："}健身生效等级 ${state.humanGhostTransformationPurchased ? effectiveFitnessLevel() : `${state.runningLevel} + ${Math.floor(huntian(7,state.rockLevel,0))}`}`);
      setPreviewText(byId("killing-intent-substance-preview"), () => `${state.killingIntentSubstancePurchased ? "当前：" : "解锁后："}杀气提取比例 ×${format(mulBN(huntian(7,5),WIS.Cultivation.Martial.abilityMultiplier(state,"daoPalace")),3)}`);
      setPreviewText(byId("energy-cycle-preview"), () => `${state.energyCyclePurchased ? "当前：" : "解锁后："}鬼脑来源 ×${format(mulBN(huntian(7,12),WIS.Cultivation.Martial.abilityMultiplier(state,"daoPalace")),3)}`);
      setPreviewText(byId("mountain-shatter-preview"), () => `${state.mountainShatterPurchased ? "当前：" : "解锁后："}战力区域 ^${format(huntian(7,1.015),3)}`);
      setPreviewText(byId("bioenergy-preview"), () => `${state.bioenergyPurchased ? "当前：" : "解锁后："}J 区域 ×${format(huntian(7,3),3)}`);
      updateOneTimeUpgrade("biological-quantification-upgrade", "buy-biological-quantification", state.biologicalQuantificationPurchased, POWER_COSTS.biologicalQuantification, state.highestScaleIndex >= 7);
      updateOneTimeUpgrade("ghost-man-transformation-upgrade", "buy-ghost-man-transformation", state.ghostManTransformationPurchased, POWER_COSTS.ghostManTransformation, state.highestScaleIndex >= 7);
      updateOneTimeUpgrade("destroy-country-upgrade", "buy-destroy-country", state.destroyCountryPurchased, POWER_COSTS.destroyCountry, state.highestScaleIndex >= 7);
      updateOneTimeUpgrade("human-ghost-transformation-upgrade", "buy-human-ghost-transformation", state.humanGhostTransformationPurchased, POWER_COSTS.humanGhostTransformation, state.highestScaleIndex >= 7);
      updateOneTimeUpgrade("killing-intent-substance-upgrade", "buy-killing-intent-substance", state.killingIntentSubstancePurchased, POWER_COSTS.killingIntentSubstance, state.highestScaleIndex >= 7);
      updateOneTimeUpgrade("energy-cycle-upgrade", "buy-energy-cycle", state.energyCyclePurchased, POWER_COSTS.energyCycle, state.highestScaleIndex >= 7);
      updateOneTimeUpgrade("mountain-shatter-upgrade", "buy-mountain-shatter", state.mountainShatterPurchased, POWER_COSTS.mountainShatter, state.highestScaleIndex >= 7);
      updateOneTimeUpgrade("bioenergy-upgrade", "buy-bioenergy", state.bioenergyPurchased, POWER_COSTS.bioenergy, state.highestScaleIndex >= 7);
    }
    if(upgradeGroup("continent",state.highestScaleIndex >= 8)){
      writeSourcePreview("elementalization-preview", "elementalization", true);
      setPreviewText(byId("killing-intent-perception-preview"), () => `${state.killingIntentPerceptionPurchased ? "当前：" : "解锁后："}杀气提取比例 ${(state.killingIntentPerceptionPurchased ? killingIntentExtractionRatio() : huntian(8,5e-4,5e-7)) * 100}%`);
      setPreviewText(byId("killing-intent-wave-preview"), () => `${state.killingIntentWavePurchased ? "当前：" : "解锁后："}杀气来源 ^${format(huntian(8,killingIntentWavePotentialExponent()), 3)}`);
      writeSourcePreview("ultimate-intent-preview", "ultimateIntent", true);
      setPreviewText(byId("brain-domain-development-preview"), () => `${state.brainDomainDevelopmentPurchased ? "当前：" : "解锁后："}鬼脑来源 ^${format(huntian(8,brainDomainDevelopmentPotentialExponent()), 3)}`);
      setPreviewText(byId("continent-split-preview"), () => `${state.continentSplitPurchased ? "当前：" : "解锁后："}打岩生效等级 +${format(huntian(8,Math.pow(state.rockLevel, 1.8),0))}`);
      setPreviewText(byId("continent-collapse-preview"), () => `${state.continentCollapsePurchased ? "当前：" : "解锁后："}打岩来源 ^${format(huntian(8,continentCollapsePotentialExponent()), 3)}`);
      updateOneTimeUpgrade("elementalization-upgrade", "buy-elementalization", state.elementalizationPurchased, POWER_COSTS.elementalization, state.highestScaleIndex >= 8);
      updateOneTimeUpgrade("killing-intent-perception-upgrade", "buy-killing-intent-perception", state.killingIntentPerceptionPurchased, POWER_COSTS.killingIntentPerception, state.highestScaleIndex >= 8);
      updateOneTimeUpgrade("killing-intent-wave-upgrade", "buy-killing-intent-wave", state.killingIntentWavePurchased, POWER_COSTS.killingIntentWave, state.highestScaleIndex >= 8);
      updateOneTimeUpgrade("ultimate-intent-upgrade", "buy-ultimate-intent", state.ultimateIntentPurchased, POWER_COSTS.ultimateIntent, state.highestScaleIndex >= 8);
      updateOneTimeUpgrade("brain-domain-development-upgrade", "buy-brain-domain-development", state.brainDomainDevelopmentPurchased, POWER_COSTS.brainDomainDevelopment, state.highestScaleIndex >= 8);
      updateOneTimeUpgrade("continent-split-upgrade", "buy-continent-split", state.continentSplitPurchased, POWER_COSTS.continentSplit, state.highestScaleIndex >= 8);
      updateOneTimeUpgrade("continent-collapse-upgrade", "buy-continent-collapse", state.continentCollapsePurchased, POWER_COSTS.continentCollapse, state.highestScaleIndex >= 8);
    }
    if(upgradeGroup("surface",state.highestScaleIndex >= 9)){
      setPreviewText(byId("wave-eye-preview"), () => `${state.waveEyePurchased ? "当前：" : "解锁后："}杀气来源 ^${format(huntian(9,1.75),3)}`);
      setPreviewText(byId("elemental-awakening-preview"), () => `${state.elementalAwakeningPurchased ? "当前：" : "解锁后："}元素化来源 ^${format(huntian(9,1.52),3)}`);
      setPreviewText(byId("moonfall-preview"), () => `${state.moonfallPurchased ? "当前：" : "解锁后："}打岩来源 ×${format(huntian(9,50),3)}`);
      setPreviewText(byId("flow-state-preview"), () => `${state.flowStatePurchased ? "当前：" : "解锁后："}极意来源 ×${format(huntian(9,flowUltimateIntentMultiplier()), 3)}`);
      setPreviewText(byId("selfhood-preview"), () => `${state.selfhoodPurchased ? "当前：" : "解锁后："}极意来源 ^${format(huntian(9,1.04),3)}`);
      setPreviewText(byId("freedom-preview"), () => `${state.freedomPurchased ? "当前：" : "解锁后："}极意来源 ^${format(huntian(9,1.03),3)}`);
      setPreviewText(byId("chicxulub-meteorite-preview"), () => `${state.chicxulubMeteoritePurchased ? "当前：" : "解锁后："}战力区域 ×${format(huntian(9,10),3)}`);
      updateOneTimeUpgrade("wave-eye-upgrade", "buy-wave-eye", state.waveEyePurchased, POWER_COSTS.waveEye, state.highestScaleIndex >= 9);
      updateOneTimeUpgrade("elemental-awakening-upgrade", "buy-elemental-awakening", state.elementalAwakeningPurchased, POWER_COSTS.elementalAwakening, state.highestScaleIndex >= 9);
      updateOneTimeUpgrade("moonfall-upgrade", "buy-moonfall", state.moonfallPurchased, POWER_COSTS.moonfall, state.highestScaleIndex >= 9);
      updateOneTimeUpgrade("flow-state-upgrade", "buy-flow-state", state.flowStatePurchased, POWER_COSTS.flowState, state.highestScaleIndex >= 9);
      updateOneTimeUpgrade("selfhood-upgrade", "buy-selfhood", state.selfhoodPurchased, POWER_COSTS.selfhood, state.highestScaleIndex >= 9);
      updateOneTimeUpgrade("freedom-upgrade", "buy-freedom", state.freedomPurchased, POWER_COSTS.freedom, state.highestScaleIndex >= 9);
      updateOneTimeUpgrade("chicxulub-meteorite-upgrade", "buy-chicxulub-meteorite", state.chicxulubMeteoritePurchased, POWER_COSTS.chicxulubMeteorite, state.highestScaleIndex >= 9);
    }
    if(upgradeGroup("star",state.highestScaleIndex >= 10)){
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
      setPreviewText(byId("self-suppression-preview"), () => {
        const currentJBaseSoftcapExponent = resourceSoftcapBaseExponent(state.joules);
        const exponent = state.selfSuppressionPurchased ? selfSuppressionJExponent() : selfSuppressionJExponentFromBase(currentJBaseSoftcapExponent);
        return `${state.selfSuppressionPurchased ? "当前：" : "解锁后："}J区域 ^${formatFactor(huntian(10,exponent))}（空间震前基础软上限 ^${formatFactor(currentJBaseSoftcapExponent)}）`;
      });
      updateOneTimeUpgrade("planet-will-upgrade", "buy-planet-will", state.planetWillPurchased, POWER_COSTS.planetWill, state.highestScaleIndex >= 10);
      updateOneTimeUpgrade("star-spirit-upgrade", "buy-star-spirit", state.starSpiritPurchased, POWER_COSTS.starSpirit, state.highestScaleIndex >= 10);
      updateOneTimeUpgrade("star-shatter-upgrade", "buy-star-shatter", state.starShatterPurchased, POWER_COSTS.starShatter, state.highestScaleIndex >= 10);
      updateOneTimeUpgrade("space-quake-upgrade", "buy-space-quake", state.spaceQuakePurchased, POWER_COSTS.spaceQuake, state.highestScaleIndex >= 10);
      updateOneTimeUpgrade("selfless-upgrade", "buy-selfless", state.selflessPurchased, POWER_COSTS.selfless, state.highestScaleIndex >= 10);
      updateOneTimeUpgrade("supernatural-fire-upgrade", "buy-supernatural-fire", state.supernaturalFirePurchased, POWER_COSTS.supernaturalFire, state.highestScaleIndex >= 10);
      updateOneTimeUpgrade("five-spirit-stone-upgrade", "buy-five-spirit-stone", state.fiveSpiritStonePurchased, POWER_COSTS.fiveSpiritStone, state.highestScaleIndex >= 10);
      updateOneTimeUpgrade("self-suppression-upgrade", "buy-self-suppression", state.selfSuppressionPurchased, POWER_COSTS.selfSuppression, state.highestScaleIndex >= 10);
    }
    if(upgradeGroup("stellar",state.highestScaleIndex >= 11)){
      setPreviewText(byId("stellar-furnace-preview"), () => `${state.stellarFurnacePurchased ? "当前：" : "解锁后："}J 区域 ×${format(huntian(10,1e12),3)}`);
      setPreviewText(byId("stellar-treasure-seeking-preview"), () => scaleUpgradePreviewText("stellarTreasureSeeking", state, format));
      byId("stellar-treasure-seeking-preview").title = "按当前资源估算，未预扣购买费用。";
      setPreviewText(byId("gravitational-collapse-preview"), () => `${state.gravitationalCollapsePurchased ? "当前：" : "解锁后："}战力区域 ×${format(huntian(10,1e12),3)}`);
      updateOneTimeUpgrade("stellar-furnace-upgrade", "buy-stellar-furnace", state.stellarFurnacePurchased, POWER_COSTS.stellarFurnace, state.highestScaleIndex >= 11);
      updateOneTimeUpgrade("stellar-treasure-seeking-upgrade", "buy-stellar-treasure-seeking", state.stellarTreasureSeekingPurchased, POWER_COSTS.stellarTreasureSeeking, state.highestScaleIndex >= 11);
      updateOneTimeUpgrade("gravitational-collapse-upgrade", "buy-gravitational-collapse", state.gravitationalCollapsePurchased, POWER_COSTS.gravitationalCollapse, state.highestScaleIndex >= 11);
    }
    if(upgradeGroup("galaxy",state.highestScaleIndex >= 12)){
      setPreviewText(byId("galactic-return-preview"), () => `${state.galacticReturnPurchased ? "当前：" : "解锁后："}J 区域 ×${format(huntian(10,1e12),3)}`);
      setPreviewText(byId("stellar-sea-gift-preview"), () => `${state.stellarSeaGiftPurchased ? "当前：" : "解锁后："}可堆叠宝物获得数量 ×2${huntian(12,1,0)>1 ? "，常规宝物进度 ×"+format(huntian(12,1,0),3) : ""}`);
      setPreviewText(byId("stellar-resonance-preview"), () => `${state.stellarResonancePurchased ? "当前：" : "解锁后："}战力区域 ×${format(huntian(10,1e4),3)}`);
      updateOneTimeUpgrade("galactic-return-upgrade", "buy-galactic-return", state.galacticReturnPurchased, POWER_COSTS.galacticReturn, state.highestScaleIndex >= 12);
      updateOneTimeUpgrade("stellar-sea-gift-upgrade", "buy-stellar-sea-gift", state.stellarSeaGiftPurchased, POWER_COSTS.stellarSeaGift, state.highestScaleIndex >= 12);
      updateOneTimeUpgrade("stellar-resonance-upgrade", "buy-stellar-resonance", state.stellarResonancePurchased, POWER_COSTS.stellarResonance, state.highestScaleIndex >= 12);
    }
    if(upgradeGroup("supercluster",state.highestScaleIndex >= 13)){
      setPreviewText(byId("great-attractor-preview"), () => `${state.greatAttractorPurchased ? "当前：" : "解锁后："}J 区域 ^${format(huntian(10,1.02),3)}`);
      setPreviewText(byId("large-scale-adaptation-preview"), () => `${state.largeScaleAdaptationPurchased ? "当前：" : "解锁后："}古戈尔惩罚强度 ×${format(huntian(10,0.95),3)}`);
      setPreviewText(byId("supercluster-collapse-preview"), () => `${state.superclusterCollapsePurchased ? "当前：" : "解锁后："}战力区域 ^${format(huntian(10,1.02),3)}`);
      updateOneTimeUpgrade("great-attractor-upgrade", "buy-great-attractor", state.greatAttractorPurchased, POWER_COSTS.greatAttractor, state.highestScaleIndex >= 13);
      updateOneTimeUpgrade("large-scale-adaptation-upgrade", "buy-large-scale-adaptation", state.largeScaleAdaptationPurchased, POWER_COSTS.largeScaleAdaptation, state.highestScaleIndex >= 13);
      updateOneTimeUpgrade("supercluster-collapse-upgrade", "buy-supercluster-collapse", state.superclusterCollapsePurchased, POWER_COSTS.superclusterCollapse, state.highestScaleIndex >= 13);
    }
    if(upgradeGroup("cosmic",state.highestScaleIndex >= 14)){
      setPreviewText(byId("cosmic-web-preview"), () => `${state.cosmicWebPurchased ? "当前：" : "解锁后："}J 区域 ^${format(huntian(10,1.03),3)}`);
      setPreviewText(byId("scale-unification-preview"), () => `${state.scaleUnificationPurchased ? "当前：" : "解锁后："}古戈尔惩罚强度 ×${format(huntian(10,0.85),3)}`);
      setPreviewText(byId("spacetime-framework-preview"), () => `${state.spacetimeFrameworkPurchased ? "当前：" : "解锁后："}战力区域 ^${format(huntian(10,1.03),3)}`);
      updateOneTimeUpgrade("cosmic-web-upgrade", "buy-cosmic-web", state.cosmicWebPurchased, POWER_COSTS.cosmicWeb, state.highestScaleIndex >= 14);
      updateOneTimeUpgrade("scale-unification-upgrade", "buy-scale-unification", state.scaleUnificationPurchased, POWER_COSTS.scaleUnification, state.highestScaleIndex >= 14);
      updateOneTimeUpgrade("spacetime-framework-upgrade", "buy-spacetime-framework", state.spacetimeFrameworkPurchased, POWER_COSTS.spacetimeFramework, state.highestScaleIndex >= 14);
    }
  }

  let firstRealmOwner;
  // These six actions always present their own destructive-change prompt.
  const cultivationManagement=new Map([
    ['cultivation-reset',null],['cultivation-switch-immortal','immortal'],['cultivation-switch-martial','martial'],
    ['cultivation-switch-science','science'],['cultivation-switch-adventurer','adventurer'],['cultivation-switch-mystic','mystic']
  ]);
  function renderCultivationChoices(cultivationSelected) {
    for (const {name,id,card,button,intro} of systemChoices) {
      const status=WIS.Cultivation.ImmortalLogic.cultivationSelectionStatus(state,id);
      if(id==='mystic'){
        const proposal=cultivationSelected&&status==='ready'&&!state.cultivation.systems.mystic?.proof?WIS.Cultivation.Mystic.proofOffer(state):null;
        const target=proposal?.limit?WIS.Cultivation.MysticConfig.rituals[proposal.limit-1]:null;
        setTextIfChanged(card.querySelector("p"),target?
          "世界旁证 · 完成「"+target.name+"」前，升阶等消耗降至 1/"+((proposal.advanced?6:4)*(proposal.count>2?2:1)):
          intro);
      }
      const canStop=WIS.Cultivation.ImmortalLogic.canStopCultivation(state,id);
      toggleClassIfChanged(card,"selected",status==="selected" && !canStop);
      const label={selected:"已选择",challenge:"当前挑战中不可选择",locked:"未解锁"}[status];
      setTextIfChanged(button,canStop ? "停止兼修"+name : label || (cultivationSelected?"兼修":"选择")+name);
      setDisabledIfChanged(button,!canStop && status!=="ready");
      const mode=canStop ? "stop" : "choose";
      if(button.dataset.selectionMode!==mode)button.dataset.selectionMode=mode;
    }
    const I=WIS.Meta.Infinity,unlocked=I.has(state,'C7-1')||I.has(state,'C7-2'),locked=getCatchUpStatus().locked;
    setHiddenIfChanged(byId('cultivation-management'),!unlocked||!cultivationSelected);
    if(unlocked&&cultivationSelected)renderResetAuto(locked);
    renderCultivationResetLabel();
    for(const [id,target] of cultivationManagement){
      const upgrade=target===null?'C7-1':'C7-2';
      const resetSystem=target===null?cultivationResetTarget():null;
      setHiddenIfChanged(byId(id),!I.has(state,upgrade)||Boolean(target && state.cultivation.additional?.length));
      setDisabledIfChanged(byId(id),locked||savingResetAuto||I.cultivationActionStatus(state,target,resetSystem)!=='ready');
    }
  }

  function jointExponents(count) {
    const P=WIS.Core.Penalties, now=P.cultivationGainExponent(state);
    const base=P.cultivationGainBase+0.05*(state.meta.infinity.daluoVictories?.length||0);
    return {now,next:count<systemChoices.length?P.cultivationCountExponent(count+1,base):null};
  }
  function jointExample() {
    const {now,next}=jointExponents(WIS.Core.Registries.activeCultivationIds(state).length);
    const example=e=>format(WIS.Core.Penalties.applyCultivationGain(99,e),3);
    return "以修正前收益 99 为例，当前约为 "+example(now)+(next===null?"":"，再兼修一门约为 "+example(next))+"。此处只计算兼修影响，之后还会应用其他修正。";
  }
  function renderCultivationSelection() {
    const cultivationSelected = Boolean(state.cultivation.active);
    const cultivationBlocked = state.activeChallenge === "fiveMisfortunes";
    if (activePage === "cultivation") renderCultivationChoices(cultivationSelected);
    const selectedIds = WIS.Core.Registries.activeCultivationIds(state);
    const canAddSystem = hasAchievement("systemMastery") && selectedIds.length > 0;
    if (activePage === "cultivation") {
      const tools = rawById("system-tools");
      const mode = cultivationSelected ? "manage" : "choose";
      if (tools.dataset.mode !== mode) {
        tools.dataset.mode = mode;
        tools.open = !cultivationSelected;
      }
      setHiddenIfChanged(tools, cultivationSelected && !canAddSystem && rawById("cultivation-management").hidden);
      const effect=rawById("joint-effect");
      setHiddenIfChanged(effect,!canAddSystem);
      if(canAddSystem){
        const {now,next}=jointExponents(selectedIds.length),more=next!==null;
        setTextIfChanged(effect,(more?"再兼修一门，":"当前")+"收益指数 "+format(now,5)+
          (more?" → "+format(next,5):"")+" · 无限点数不受影响");
      }
      setTextIfChanged(tools.querySelector("summary"), !cultivationSelected ? "首次选择一门体系"
        : selectedIds.length > 1 ? "体系管理 · 兼修设置" : canAddSystem ? "开始兼修与体系管理" : "体系管理");
      setHiddenIfChanged(rawById("cultivation-page").querySelector(".page-header"), cultivationSelected);
      setHiddenIfChanged(rawById("cultivation-status"), selectedIds.length > 1 || selectedIds[0]==="science" ||
        (!cultivationSelected && !cultivationBlocked));
    }
    setHiddenIfChanged(byId("cultivation-choices"), cultivationSelected && !canAddSystem);
    setTextIfChanged(byId("cultivation-status"), cultivationSelected
      ? selectedIds.map(resetSystemName).join("、")
      : cultivationBlocked ? "五弊挑战中无法选择体系" : "首次选择一门体系");
  }

  function renderImmortalStages({nextFoundationCost, nextGoldenCoreCost}) {
    const hideRealms = state.hideUnlockedImmortalRealms === true;
    const qiChallengeActive = qiRefiningChallengeActive();
    setHiddenIfChanged(byId("qi-path-realms"), hideRealms && !qiChallengeActive && state.advancedRealmLevel >= ADVANCED_REALMS.length);
    setHiddenIfChanged(byId("qi-refining-stage"), hideRealms && state.qiRefiningUnlocked);
    const firstRealm=rawById("qi-refining-stage");
    const path=rawById("qi-path-realms").querySelector("details");
    const currentOwner=session?.displayOwner?.() ?? currentPreviewOwner();
    if(firstRealm&&(!state.qiRefiningUnlocked)&&firstRealmOwner!==currentOwner){
      path.open=true;
      firstRealmOwner=currentOwner;
    }
    if(state.qiRefiningUnlocked)firstRealmOwner=null;
    setHiddenIfChanged(rawById("toggle-immortal-realm-filter"),!state.qiRefiningUnlocked && !hideRealms && !state.advancedRealmLevel);
    if(firstRealm && !state.qiRefiningUnlocked){
      const gap=subBN(BN(IMMORTAL_COSTS.qiRefining),balanceValue("power"));
      setTextIfChanged(firstRealm.querySelector(".item-content p"),"解锁吐纳和法力，健身倍率 ×5，解除爆墙软上限。");
      setTextIfChanged(firstRealm.querySelector(".purchase-control span"),gtBN(gap,ZERO)?"还差 "+WIS.UI.Reading.amount(gap)+" 战力":"可解锁吐纳");
    }
    setHiddenIfChanged(byId("foundation-stage"), !state.qiRefiningUnlocked || (hideRealms && state.foundationUnlocked && !qiChallengeActive));
    setTextIfChanged(byId("foundation-cost"), qiChallengeActive
      ? `下一层要求 ${formatCost(nextFoundationCost)} 法力`
      : `消耗 ${formatCost(nextFoundationCost)} 法力`);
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
    setHiddenIfChanged(byId("golden-core-stage"), !state.foundationUnlocked || (hideRealms && state.goldenCoreUnlocked));
    setTextIfChanged(byId("golden-core-cost"), `消耗 ${formatCost(nextGoldenCoreCost)} 法力`);
    ADVANCED_REALMS.forEach((realm, index) => {
      const unlocked = state.advancedRealmLevel > index;
      const isNextRealm = state.goldenCoreUnlocked && state.advancedRealmLevel === index;
      const resourceKey = advancedRealmResource(index);
      const resourceName = resourceKey === "immortalPower" ? "仙灵力" : "法力";
      const resourceAmount = resourceKey === "immortalPower" ? state.immortalPower : state.mana;
      setHiddenIfChanged(byId(`${realm.slug}-stage`), !state.goldenCoreUnlocked || index > state.advancedRealmLevel || (hideRealms && unlocked));
      const cost = advancedRealmCost(index);
      setTextIfChanged(byId(`${realm.slug}-cost`), `消耗 ${formatCost(cost)} ${resourceName}`);
      updateOneTimeUnlock(`${realm.slug}-stage`, `unlock-${realm.slug}`, unlocked, isNextRealm && gteBN(resourceAmount, cost));
      if (index === 9 && !unlocked && challengeCompletionCount("severSelfCorpse") < 1) {
        setTextIfChanged(byId(`${realm.slug}-cost`), `消耗 ${formatCost(cost)} 仙灵力；需先完成斩自我尸`);
        setDisabledIfChanged(byId(`unlock-${realm.slug}`), true);
      }
    });
  }

  function renderImmortalStageActions(immortalSelected, {nextFoundationCost, nextGoldenCoreCost}) {
    updateOneTimeUnlock("qi-refining-stage", "unlock-qi-refining", state.qiRefiningUnlocked, immortalSelected && {key:"power",cost:IMMORTAL_COSTS.qiRefining});
    updateOneTimeUnlock("foundation-stage", "unlock-foundation", state.foundationUnlocked, state.qiRefiningUnlocked && manaQuote(nextFoundationCost));
    if (qiRefiningChallengeActive()) {
      setTextIfChanged(byId("unlock-foundation"), "提升炼气层数");
      updateBalanceButton(byId("unlock-foundation"),true,"mana",nextFoundationCost);
    }
    updateOneTimeUnlock("golden-core-stage", "unlock-golden-core", state.goldenCoreUnlocked, state.foundationUnlocked && manaQuote(nextGoldenCoreCost));
  }

  function renderImmortalRoots(immortalSelected) {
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
        : `下次突破累计 ×${formatFactor(nextRootRequirementMultiplier)}（最多叠加3层）`
      : `前三层境界要求每层 ×${rootDefinition.requirementMultiplier.toFixed(2)}，灵根永久保留`);
    setTextIfChanged(byId(`${activeRootId}-state`), state.qiRefiningUnlocked ? "已生效" : "等待炼气");
  }

  function renderEarlyImmortalAbilities(retainedAbilitiesVisible, costs) {
    const {nextFoundationCost, nextGoldenCoreCost, nextQiSpellCost, nextLongevityCost, nextFoundationSpellCost} = costs;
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
    setTextIfChanged(byId("immortal-life-cost"), `消耗 ${formatCost(IMMORTAL_COSTS.immortalLife)} 法力`);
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
    updateBalanceButton(byId("buy-qi-spell"), !(!state.qiRefiningUnlocked || state.qiSpellLevel >= 3), "mana", nextQiSpellCost);
    setPreviewText(byId("technique-preview"), () => `${state.techniqueUnlocked ? "当前：" : "解锁后："}法力 ×1.50；J ×1.50`);
    writeSourcePreview("circulation-preview", "circulation", true);
    setPreviewText(byId("mana-liquefaction-preview"), () => state.manaLiquefactionUnlocked
      ? "当前：法力 ×0.80；法力 J 来源 ×1.50；吐纳 J 曲线指数 +0.3"
      : "解锁后：法力 ×0.80；法力 J 来源 ×1.50；吐纳 J 曲线指数 +0.3");
    setTextIfChanged(byId("mana-liquefaction-cost"), `消耗 ${formatCost(IMMORTAL_COSTS.manaLiquefaction)} 法力`);
    setHiddenIfChanged(byId("longevity-ability"), !state.foundationUnlocked && !retainedAbilitiesVisible);
    toggleClassIfChanged(byId("longevity-ability"), "purchased", state.longevityLevel >= 2);
    setTextIfChanged(byId("longevity-level"), `当前：${state.longevityLevel}/2级；健身上限 +${state.longevityLevel * 10}；本能力健身倍率 ×${additiveLevelMultiplier(state.longevityLevel, 2).toFixed(2)}`);
    setTextIfChanged(byId("longevity-cost"), state.longevityLevel >= 2 ? "已达到等级上限" : `消耗 ${formatCost(nextLongevityCost)} 法力`);
    setTextIfChanged(byId("buy-longevity"), state.longevityLevel >= 2 ? "已达上限" : "升级");
    updateBalanceButton(byId("buy-longevity"), !(!state.foundationUnlocked || state.longevityLevel >= 2), "mana", nextLongevityCost);
    toggleClassIfChanged(byId("foundation-spell-ability"), "purchased", state.foundationSpellLevel >= 3);
    setTextIfChanged(byId("foundation-spell-level"), `当前：${state.foundationSpellLevel}/3级；本能力战力获取 ×${foundationSpellPowerMultiplier().toFixed(2)}`);
    setTextIfChanged(byId("foundation-spell-cost"), state.foundationSpellLevel >= 3 ? "已达到等级上限" : `消耗 ${formatCost(nextFoundationSpellCost)} 法力`);
    setTextIfChanged(byId("buy-foundation-spell"), state.foundationSpellLevel >= 3 ? "已达上限" : "升级");
    updateBalanceButton(byId("buy-foundation-spell"), !(!state.foundationUnlocked || state.foundationSpellLevel >= 3), "mana", nextFoundationSpellCost);
  }

  function renderAdvancedBottlenecks(retainedAbilitiesVisible) {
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
              ? `仙灵力进度 ${(immortalPowerProgressRatio() * 100).toFixed(2)}%；法力天人三衰 ^${formatFactor(immortalPowerManaSuppressionExponent())}；J/战力天人三衰 ^${formatFactor(Immortal.celestialDeclineExponent())}`
              : `仙灵力进度 ${(immortalPowerProgressRatio() * 100).toFixed(2)}%；天人五衰 ^${formatFactor(celestialFiveDeclineExponent())}（已取代天人三衰）`
            : `当前法力获取 ×${bottleneckManaMultiplier(requirement, true).toFixed(2)}`);
      setTextIfChanged(byId(`${realm.slug}-bottleneck-state`), !currentRealmUnlocked
        ? `等待${realm.name}`
        : nextRealmUnlocked ? realm.key === "daluo" ? "已取消" : "已失效" : "境界自带");
      setTextIfChanged(byId(`${nextRealm.slug}-bottleneck-point`), `需求：${format(requirement, 0)} ${usesImmortalPower ? "仙灵力" : "法力"}`);
    });
  }

  function renderExplorationAbilities({nextGoldenCoreLongevityCost, nextLongevity800Cost}) {
    setPreviewText(byId("flying-escape-preview"), () => state.flyingEscapeUnlocked
      ? "当前普通探寻来源 ×10"
      : "解锁后：普通探寻来源 ×10");
    toggleClassIfChanged(byId("longevity-800-ability"), "purchased", state.longevity800Level >= 4);
    setTextIfChanged(byId("longevity-800-level"), `当前：${state.longevity800Level}/4级；健身上限 +${state.longevity800Level * 10}；本能力健身倍率 ×${additiveLevelMultiplier(state.longevity800Level, 8).toFixed(2)}`);
    setTextIfChanged(byId("longevity-800-cost"), state.longevity800Level >= 4 ? "已达到等级上限" : `消耗 ${formatCost(nextLongevity800Cost)} 法力`);
    setTextIfChanged(byId("buy-longevity-800"), state.longevity800Level >= 4 ? "已达上限" : "升级");
    updateBalanceButton(byId("buy-longevity-800"), !(state.advancedRealmLevel < 1 || state.longevity800Level >= 4), "mana", nextLongevity800Cost);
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
      : naturalProgress.atCap ? "已达上限" : "探寻升级");
    toggleClassIfChanged(byId("golden-core-longevity-ability"), "purchased", state.goldenCoreLongevityLevel >= 2);
    setTextIfChanged(byId("golden-core-longevity-level"), `当前：${state.goldenCoreLongevityLevel}/2级；健身上限 +${state.goldenCoreLongevityLevel * 10}；本能力健身倍率 ×${additiveLevelMultiplier(state.goldenCoreLongevityLevel, 4).toFixed(2)}`);
    setTextIfChanged(byId("golden-core-longevity-cost"), state.goldenCoreLongevityLevel >= 2 ? "已达到等级上限" : `消耗 ${formatCost(nextGoldenCoreLongevityCost)} 法力`);
    setTextIfChanged(byId("buy-golden-core-longevity"), state.goldenCoreLongevityLevel >= 2 ? "已达上限" : "升级");
    updateBalanceButton(byId("buy-golden-core-longevity"), !(!state.goldenCoreUnlocked || state.goldenCoreLongevityLevel >= 2), "mana", nextGoldenCoreLongevityCost);
    setPreviewText(byId("mana-solidification-preview"), () => state.manaSolidificationUnlocked
      ? "当前：法力 ×0.90；战力 ×1.15；吐纳 J 曲线指数 +0.4"
      : "解锁后：法力 ×0.90；战力 ×1.15；吐纳 J 曲线指数 +0.4");
    setTextIfChanged(byId("mana-solidification-cost"), `消耗 ${formatCost(IMMORTAL_COSTS.manaSolidification)} 法力`);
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
      : `战力 ^${formatFactor(minorTribulationPowerExponent())}；下次探寻法力 ^${formatFactor(nextTribulationPreview.manaExponent)}（${nextTribulationPreview.triggered ? `本次触发，负荷强度 ${format(nextTribulationPreview.loadFactor)}` : `未触发，基础指数 ^${formatFactor(currentTribulationManaExponent)}`}）`);
    }
    setPreviewText(byId("enhanced-minor-tribulation-preview"), () => state.advancedRealmLevel >= 3
      ? `当前：战力区域 ^${formatFactor(minorTribulationPowerExponent())}；探寻基础指数 ${formatFactor(currentTribulationManaExponent)}，触发区间 0.800～0.920，仅作用于本次探寻`
      : "等待炼虚");
    writeSourcePreview("brahma-demon-art-preview", "brahmaDemonArt", true);
  }

  function renderSpiritAbilities() {
    const nextTrueSpiritTransformationCost = trueSpiritTransformationCost();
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
    setPreviewText(byId("nascent-soul-completion-preview"), () => `${state.nascentSoulCompletionUnlocked ? "当前：" : "解锁后："}周天法力来源 ^1.08${state.dualInfantUnityUnlocked || state.nascentSoulCompletionUnlocked ? `（${state.nascentSoulCompletionUnlocked ? "当前合计" : "解锁后合计"} ^${formatFactor(1.08 * (state.dualInfantUnityUnlocked ? 1.08 : 1))}）` : ""}`);
    setPreviewText(byId("spirit-travel-void-preview"), () => `${state.spiritTravelVoidUnlocked ? "当前：" : "解锁后："}强化小天劫门槛 ${format(state.spiritTravelVoidUnlocked ? minorTribulationTriggerLoad() : 150000)}`);
    setPreviewText(byId("golden-seal-script-preview"), () => `${state.goldenSealScriptUnlocked ? "当前：" : "解锁后："}法力区域 ×8`);
    return nextTrueSpiritTransformationCost;
  }

  function renderImmortalPowerAbilities(nextImmortalApertureCost) {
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
    setTextIfChanged(byId("immortal-aperture-level"), `当前：${state.immortalApertureLevel}/${currentImmortalApertureCap}级；仙灵力 ×${formatFactor(immortalApertureMultiplier())}`);
    setTextIfChanged(byId("immortal-aperture-cost"), state.immortalApertureLevel >= currentImmortalApertureCap ? "已达到当前等级上限" : `消耗 ${formatCost(nextImmortalApertureCost)} 仙灵力`);
    setTextIfChanged(byId("buy-immortal-aperture"), state.immortalApertureLevel >= currentImmortalApertureCap ? "已达当前上限" : "升级");
    updateBalanceButton(byId("buy-immortal-aperture"), !(state.advancedRealmLevel < 6 || state.immortalApertureLevel >= currentImmortalApertureCap), "immortalPower", nextImmortalApertureCost);
    setPreviewText(byId("xuan-immortal-body-preview"), () => `${state.xuanImmortalBodyUnlocked ? "当前：" : "解锁后："}梵圣真魔功 ^1.40`);
    const lawPreviewMultiplier = state.lawUnlocked
      ? lawImmortalPowerMultiplier()
      : lawImmortalPowerPotentialMultiplier();
    setPreviewText(byId("law-preview"), () => `${state.lawUnlocked ? "当前" : "解锁后"}：仙灵力获取 ×${format(lawPreviewMultiplier, 3)}`);
    writeSourcePreview("spirit-domain-preview", "spiritDomain", true);
    setPreviewText(byId("spirit-capture-return-preview"), () => `${state.spiritCaptureReturnUnlocked ? "当前" : "解锁后"}：仙灵力 ×${format(spiritCaptureReturnMultiplier(), 3)}`);
    setPreviewText(byId("flawless-jade-body-preview"), () => `五衰基础 ^${formatFactor(celestialFiveDeclineBaseExponent())} → 实际 ^${formatFactor(celestialFiveDeclineExponent())}`);
    setPreviewText(byId("soul-qualitative-change-preview"), () => `${state.soulQualitativeChangeUnlocked ? "当前" : "解锁后"}：吐纳来源 ×${format(soulQualitativeChangeMultiplier(), 3)}`);
    const advancedAbilityAvailability = (cost, requiredLevel, prerequisite = true) =>
      state.advancedRealmLevel >= requiredLevel && prerequisite && immortalPowerQuote(cost);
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
    setPreviewText(byId("unity-with-dao-preview"), () => `${state.unityWithDaoUnlocked ? "当前：" : "解锁后："}仙灵力区域 ^${formatFactor(unityWithDaoExponent())}`);
    setPreviewText(byId("law-origin-preview"), () => `${state.lawOriginUnlocked ? "当前：" : "解锁后："}最终法则倍率 ^1.20`);
    const lawCrystalDetails = lawCrystalFilamentDetails();
    setPreviewText(byId("law-crystal-filament-preview"), () => `当前法则倍率 ×${format(lawCrystalDetails.lawMultiplier)}；${state.lawCrystalFilamentUnlocked ? "当前" : "解锁后"}战力区域 ^${formatFactor(lawCrystalDetails.exponent)}；渐近上限 ^${format(lawCrystalDetails.maximumExponent, 2)}`);
    setHiddenIfChanged(byId("dao-ancestor-abilities"), !daoAncestorActive());
    if (daoAncestorActive()) {
      setPreviewText(byId("dao-time-law-preview"), () => state.daoTimeLawUnlocked
        ? `当前：四类资源获取 ^${formatFactor(daoTimeLawExponent())}（本轮 ${formatElapsedTime(state.reincarnationElapsedSeconds)}）`
        : "解锁后：按本轮用时提升四类资源");
      setPreviewText(byId("dao-law-unity-preview"), () => state.daoLawUnityUnlocked
        ? `当前：最终法则倍率 ^${CONFIG.immortalPower.daoAncestor.lawMultiplierExponent.toFixed(2)}；实际 ×${format(lawImmortalPowerMultiplier())}`
        : `解锁后：最终法则倍率 ^${CONFIG.immortalPower.daoAncestor.lawMultiplierExponent.toFixed(2)}`);
    writeSourcePreview("dao-power-preview", "daoPower", true);
      setPreviewText(byId("dao-assimilation-preview"), () => state.daoAssimilationUnlocked
        ? `当前：每层正常软上限损失保留 ×${formatFactor(daoAssimilationQ())}`
        : "解锁后：逐层弱化正常量级软上限");
      setPreviewText(byId("dao-domain-preview"), () => state.daoDomainUnlocked
        ? `当前：灵域来源 ^${formatFactor(daoDomainExponent())}`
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
  }

  function renderHeavenlyTreasures({nextHeavenlyTreasureCost, nextMysticHeavenlyTreasureCost}) {
    toggleClassIfChanged(byId("mystic-heavenly-treasure-ability"), "purchased", state.mysticHeavenlyTreasureLevel >= 3);
    setTextIfChanged(byId("mystic-heavenly-treasure-level"), `当前：${state.mysticHeavenlyTreasureLevel}/3级；已解锁：${["无", "仙道·幻天镜", "仙道·幻天镜、仙道·玄天圣树", "仙道·幻天镜、仙道·玄天圣树、仙道·玄天斩灵剑"][state.mysticHeavenlyTreasureLevel]}`);
    setTextIfChanged(byId("mystic-heavenly-treasure-cost"), state.mysticHeavenlyTreasureLevel >= 3 ? "已达到等级上限" : `消耗 ${formatCost(nextMysticHeavenlyTreasureCost)} 法力`);
    setTextIfChanged(byId("buy-mystic-heavenly-treasure"), state.mysticHeavenlyTreasureLevel >= 3 ? "已达上限" : "升级");
    updateBalanceButton(byId("buy-mystic-heavenly-treasure"), !(state.mysticHeavenlyTreasureLevel >= 3 || state.advancedRealmLevel < 5), "mana", nextMysticHeavenlyTreasureCost);
    toggleClassIfChanged(byId("heavenly-treasure-ability"), "purchased", state.heavenlyTreasureLevel >= 3);
    setTextIfChanged(byId("heavenly-treasure-level"), `当前：${state.heavenlyTreasureLevel}/3级；已解锁：${["无", "仙道·虚天鼎", "仙道·虚天鼎、仙道·八灵尺", "仙道·虚天鼎、仙道·八灵尺、仙道·万妖幡"][state.heavenlyTreasureLevel]}`);
    setTextIfChanged(byId("heavenly-treasure-cost"), state.heavenlyTreasureLevel >= 3 ? "已达到等级上限" : `消耗 ${formatCost(nextHeavenlyTreasureCost)} 法力`);
    setTextIfChanged(byId("buy-heavenly-treasure"), state.heavenlyTreasureLevel >= 3 ? "已达上限" : "升级");
    updateBalanceButton(byId("buy-heavenly-treasure"), !(state.heavenlyTreasureLevel >= 3), "mana", nextHeavenlyTreasureCost);
  }

  function renderCultivationRebirths() {
    const currentScatterEffectLevel = effectiveScatterRebuildLevel();
    const reachedMahayanaThisRun = Immortal.hasReachedMahayanaThisRun();
    const mahayanaActive = hasAchievement("mahayana") && WIS.Core.Registries.isCultivationActive(state,"immortal");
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
      : mahayanaActive
        ? "「大乘」已补齐 3 层转世重修效果。挑战入场或兼修转生后，仙道生效时自动恢复。"
        : state.reincarnationLevel >= 3
          ? "本轮三次转世均已完成。普通挑战重置本轮转世与散功次数，保留永久灵根。"
          : "提升永久灵根并重置本轮进度，保留挑战完成次数。普通挑战重置本轮转世与散功次数，保留永久灵根。");
    setTextIfChanged(byId("reincarnation-level"), `当前：永久灵根 ${state.permanentRootLevel}/3级（${activeRootName()}）；本轮转世 ${state.reincarnationLevel}/3次；法力 J 来源 ^${reincarnationManaJExponent().toFixed(2)}`);
    const nextPermanentRootLevel = Math.max(state.permanentRootLevel, nextReincarnationLevel);
    const nextPermanentRoot = REINCARNATION_ROOTS[nextPermanentRootLevel];
    setPreviewText(byId("reincarnation-preview"), () => nextReincarnationRoot
      ? `下一次：${nextPermanentRootLevel > state.permanentRootLevel ? `获得${nextPermanentRoot.name}` : `保持${nextPermanentRoot.name}`}；转世效果升至${nextReincarnationLevel}级，重返元婴后法力 J 来源 ^${[1, 1.05, 1.1, 1.15][nextReincarnationLevel].toFixed(2)}`
      : mahayanaActive
        ? "「大乘」生效，转世重修效果已达 3 层。无需再次转世。"
        : "本轮转世已达上限。普通挑战重置转世次数，永久灵根不会降低。");
    setTextIfChanged(byId("reincarnate"), reachedMahayanaThisRun
      ? "大乘后不可重修"
      : state.reincarnationLevel >= 3 ? "已达上限" : "转世重修");
    setDisabledIfChanged(byId("reincarnate"), !reincarnationAvailable);
  }

  function renderImmortalAbilityActions(nextTrueSpiritTransformationCost) {
    updateOneTimeUnlock("immortal-life-ability", "unlock-immortal-life", state.immortalLifeUnlocked, state.qiRefiningUnlocked && manaQuote(IMMORTAL_COSTS.immortalLife));
    updateOneTimeUnlock(
      "circulation-stage",
      "unlock-circulation",
      circulationEffective(),
      state.foundationUnlocked && !qiRefiningChallengeActive() && manaQuote(IMMORTAL_COSTS.circulation)
    );
    if (qiRefiningChallengeActive() && !state.circulationUnlocked) {
      setTextIfChanged(byId("unlock-circulation"), "炼气十万年：临时解锁");
    }
    updateOneTimeUnlock("mana-liquefaction-ability", "unlock-mana-liquefaction", state.manaLiquefactionUnlocked, state.foundationUnlocked && manaQuote(IMMORTAL_COSTS.manaLiquefaction));
    updateOneTimeUnlock("technique-ability", "unlock-technique", state.techniqueUnlocked, state.foundationUnlocked && manaQuote(IMMORTAL_COSTS.technique));
    updateOneTimeUnlock("mana-solidification-ability", "unlock-mana-solidification", state.manaSolidificationUnlocked, state.goldenCoreUnlocked && manaQuote(IMMORTAL_COSTS.manaSolidification));
    updateOneTimeUnlock("minor-technique-ability", "unlock-minor-technique", state.minorTechniqueUnlocked, state.goldenCoreUnlocked && manaQuote(IMMORTAL_COSTS.minorTechnique));
    updateOneTimeUnlock("magic-treasure-ability", "unlock-magic-treasure", state.magicTreasureUnlocked, state.goldenCoreUnlocked && manaQuote(IMMORTAL_COSTS.magicTreasure));
    updateOneTimeUnlock("material-control-ability", "unlock-material-control", state.materialControlUnlocked, state.advancedRealmLevel >= 1 && manaQuote(IMMORTAL_COSTS.materialControl));
    updateOneTimeUnlock("flying-escape-ability", "unlock-flying-escape", state.flyingEscapeUnlocked, state.advancedRealmLevel >= 1 && manaQuote(IMMORTAL_COSTS.flyingEscape));
    updateOneTimeUnlock("divine-sense-ability", "unlock-divine-sense", state.divineSenseUnlocked, state.advancedRealmLevel >= 1 && manaQuote(IMMORTAL_COSTS.divineSense));
    updateOneTimeUnlock("great-cultivator-ability", "unlock-great-cultivator", state.greatCultivatorUnlocked, state.advancedRealmLevel >= 1 && manaQuote(IMMORTAL_COSTS.greatCultivator));
    updateOneTimeUnlock("second-nascent-soul-ability", "unlock-second-nascent-soul", state.secondNascentSoulUnlocked, state.advancedRealmLevel >= 1 && manaQuote(IMMORTAL_COSTS.secondNascentSoul));
    updateOneTimeUnlock("undying-primordial-spirit-ability", "unlock-undying-primordial-spirit", state.undyingPrimordialSpiritUnlocked, state.advancedRealmLevel >= 6 && immortalPowerQuote(ADVANCED_IMMORTAL_ABILITY_COSTS.undyingPrimordialSpirit));
    updateOneTimeUnlock("xuan-immortal-body-ability", "unlock-xuan-immortal-body", state.xuanImmortalBodyUnlocked, state.advancedRealmLevel >= 6 && immortalPowerQuote(ADVANCED_IMMORTAL_ABILITY_COSTS.xuanImmortalBody));
    updateOneTimeUnlock("law-ability", "unlock-law", state.lawUnlocked, state.advancedRealmLevel >= 6 && immortalPowerQuote(ADVANCED_IMMORTAL_ABILITY_COSTS.law));
    updateOneTimeUnlock("spirit-world-ascension-ability", "unlock-spirit-world-ascension", state.spiritWorldAscensionUnlocked, state.advancedRealmLevel >= 2 && manaQuote(IMMORTAL_COSTS.spiritWorldAscension));
    updateOneTimeUnlock("aura-control-ability", "unlock-aura-control", state.auraControlUnlocked, state.advancedRealmLevel >= 2 && manaQuote(IMMORTAL_COSTS.auraControl));
    updateOneTimeUnlock("equal-heaven-longevity-ability", "unlock-equal-heaven-longevity", state.equalHeavenLongevityUnlocked, state.advancedRealmLevel >= 2 && manaQuote(IMMORTAL_COSTS.equalHeavenLongevity));
    updateOneTimeUnlock("five-elements-ability", "unlock-five-elements", state.fiveElementsUnlocked, state.advancedRealmLevel >= 2 && manaQuote(IMMORTAL_COSTS.fiveElements));
    updateOneTimeUnlock("abundant-aura-ability", "unlock-abundant-aura", state.abundantAuraUnlocked, state.advancedRealmLevel >= 2 && manaQuote(IMMORTAL_COSTS.abundantAura));
    updateOneTimeUnlock("brahma-demon-art-ability", "unlock-brahma-demon-art", state.brahmaDemonArtUnlocked, state.advancedRealmLevel >= 3 && manaQuote(IMMORTAL_COSTS.brahmaDemonArt));
    const trueSpiritTransformationMaxed = state.trueSpiritTransformationLevel >= 5;
    const trueSpiritTransformationRow = byId("true-spirit-transformation-ability");
    const trueSpiritTransformationButton = byId("unlock-true-spirit-transformation");
    toggleClassIfChanged(trueSpiritTransformationRow, "purchased", trueSpiritTransformationMaxed);
    trueSpiritTransformationRow.dataset.sortCost = String(trueSpiritTransformationMaxed
      ? Number.MAX_SAFE_INTEGER
      : nextTrueSpiritTransformationCost);
    setTextIfChanged(trueSpiritTransformationButton, trueSpiritTransformationMaxed ? "已达上限" : "升级");
    updateBalanceButton(trueSpiritTransformationButton, !(trueSpiritTransformationMaxed ||
      state.advancedRealmLevel < 3), "mana", nextTrueSpiritTransformationCost);
    updateOneTimeUnlock("silver-tadpole-script-ability", "unlock-silver-tadpole-script", state.silverTadpoleScriptUnlocked, state.advancedRealmLevel >= 3 && manaQuote(IMMORTAL_COSTS.silverTadpoleScript));
    updateOneTimeUnlock("void-refining-to-qi-ability", "unlock-void-refining-to-qi", state.voidRefiningToQiUnlocked, state.advancedRealmLevel >= 3 && manaQuote(IMMORTAL_COSTS.voidRefiningToQi));
    updateOneTimeUnlock("immortal-realm-divine-ability", "unlock-immortal-realm-divine", state.immortalRealmDivineAbilityUnlocked, state.advancedRealmLevel >= 3 && manaQuote(IMMORTAL_COSTS.immortalRealmDivineAbility));
    updateOneTimeUnlock("spirit-refining-art-ability", "unlock-spirit-refining-art", state.spiritRefiningArtUnlocked, state.advancedRealmLevel >= 3 && manaQuote(IMMORTAL_COSTS.spiritRefiningArt));
    updateOneTimeUnlock("perfected-technique-ability", "unlock-perfected-technique", state.perfectedTechniqueUnlocked, state.advancedRealmLevel >= 4 && manaQuote(IMMORTAL_COSTS.perfectedTechnique));
    updateOneTimeUnlock("heaven-earth-aura-ability", "unlock-heaven-earth-aura", state.heavenEarthAuraUnlocked, state.advancedRealmLevel >= 4 && manaQuote(IMMORTAL_COSTS.heavenEarthAura));
    updateOneTimeUnlock("divine-ability-mastery-ability", "unlock-divine-ability-mastery", state.divineAbilityMasteryUnlocked, state.advancedRealmLevel >= 4 && manaQuote(IMMORTAL_COSTS.divineAbilityMastery));
    updateOneTimeUnlock("dual-infant-unity-ability", "unlock-dual-infant-unity", state.dualInfantUnityUnlocked, state.advancedRealmLevel >= 4 && manaQuote(IMMORTAL_COSTS.dualInfantUnity));
    updateOneTimeUnlock("aura-into-body-ability", "unlock-aura-into-body", state.auraIntoBodyUnlocked, state.advancedRealmLevel >= 4 && manaQuote(IMMORTAL_COSTS.auraIntoBody));
    updateOneTimeUnlock("external-incarnation-ability", "unlock-external-incarnation", state.externalIncarnationUnlocked, state.advancedRealmLevel >= 4 && manaQuote(IMMORTAL_COSTS.externalIncarnation));
    updateOneTimeUnlock("demon-realm-journey-ability", "unlock-demon-realm-journey", state.demonRealmJourneyUnlocked, state.advancedRealmLevel >= 4 && manaQuote(IMMORTAL_COSTS.demonRealmJourney));
    updateOneTimeUnlock("return-to-origin-ability", "unlock-return-to-origin", state.returnToOriginUnlocked, state.advancedRealmLevel >= 4 && manaQuote(IMMORTAL_COSTS.returnToOrigin));
    updateOneTimeUnlock("natal-magic-treasure-ability", "unlock-natal-magic-treasure", state.natalMagicTreasureUnlocked, state.advancedRealmLevel >= 5 && manaQuote(IMMORTAL_COSTS.natalMagicTreasure));
    updateOneTimeUnlock("perfected-technique-completion-ability", "unlock-perfected-technique-completion", state.perfectedTechniqueCompletionUnlocked, state.advancedRealmLevel >= 5 && manaQuote(IMMORTAL_COSTS.perfectedTechniqueCompletion));
    updateOneTimeUnlock("roam-spirit-world-ability", "unlock-roam-spirit-world", state.roamSpiritWorldUnlocked, state.advancedRealmLevel >= 5 && manaQuote(IMMORTAL_COSTS.roamSpiritWorld));
    updateOneTimeUnlock("descend-realm-ability", "unlock-descend-realm", state.descendRealmUnlocked, state.advancedRealmLevel >= 5 && manaQuote(IMMORTAL_COSTS.descendRealm));
    updateOneTimeUnlock("nascent-soul-completion-ability", "unlock-nascent-soul-completion", state.nascentSoulCompletionUnlocked, state.advancedRealmLevel >= 5 && manaQuote(IMMORTAL_COSTS.nascentSoulCompletion));
    updateOneTimeUnlock("spirit-travel-void-ability", "unlock-spirit-travel-void", state.spiritTravelVoidUnlocked, state.advancedRealmLevel >= 5 && manaQuote(IMMORTAL_COSTS.spiritTravelVoid));
    updateOneTimeUnlock("golden-seal-script-ability", "unlock-golden-seal-script", state.goldenSealScriptUnlocked, state.advancedRealmLevel >= 5 && manaQuote(IMMORTAL_COSTS.goldenSealScript));
  }

  function renderImmortalAbilityContent(immortalSelected, realmCosts) {
    const nextQiSpellCost = qiSpellCost();
    const nextLongevityCost = longevityCost();
    const nextFoundationSpellCost = foundationSpellCost();
    const nextGoldenCoreLongevityCost = goldenCoreLongevityCost();
    const nextLongevity800Cost = longevity800Cost();
    const nextHeavenlyTreasureCost = heavenlyTreasureCost();
    const nextMysticHeavenlyTreasureCost = mysticHeavenlyTreasureCost();
    const nextImmortalApertureCost = Immortal.immortalApertureCost();
    updateSortCost("qi-spell-ability", nextQiSpellCost, state.qiSpellLevel >= 3);
    updateSortCost("longevity-ability", nextLongevityCost, state.longevityLevel >= 2);
    updateSortCost("foundation-spell-ability", nextFoundationSpellCost, state.foundationSpellLevel >= 3);
    updateSortCost("golden-core-longevity-ability", nextGoldenCoreLongevityCost, state.goldenCoreLongevityLevel >= 2);
    updateSortCost("longevity-800-ability", nextLongevity800Cost, state.longevity800Level >= 4);
    updateSortCost("heavenly-treasure-ability", nextHeavenlyTreasureCost, state.heavenlyTreasureLevel >= 3);
    updateSortCost("mystic-heavenly-treasure-ability", nextMysticHeavenlyTreasureCost, state.mysticHeavenlyTreasureLevel >= 3);
    const retainedAbilitiesVisible = state.scatterRetentionLevel > 0;
    const costs = {
      ...realmCosts, nextQiSpellCost, nextLongevityCost, nextFoundationSpellCost,
      nextGoldenCoreLongevityCost, nextLongevity800Cost, nextHeavenlyTreasureCost, nextMysticHeavenlyTreasureCost
    };
    renderImmortalRoots(immortalSelected);
    renderEarlyImmortalAbilities(retainedAbilitiesVisible, costs);
    renderAdvancedBottlenecks(retainedAbilitiesVisible);
    renderExplorationAbilities(costs);
    const spiritCost = renderSpiritAbilities();
    renderImmortalPowerAbilities(nextImmortalApertureCost);
    renderHeavenlyTreasures(costs);
    renderCultivationRebirths();
    return spiritCost;
  }

  function renderCultivationContent() {
    const showImmortal = displayedCultivation() === "immortal";
    const renderRealms = showImmortal && activeCultivationPage === "realms";
    const renderAbilities = showImmortal && activeCultivationPage === "abilities";
    if (renderRealms || renderAbilities) prepareImmortalPage(activeCultivationPage);
    if (renderAbilities && renderingStructure) ensureAdvancedRealmAbilityGroups();
    const immortalSelected = immortalCultivationActive();
    renderCultivationSelection();
    // Each tab needs its own current pair of thresholds. No price or
    // preview crosses a frame, tab change or session boundary.
    const costs = renderRealms || renderAbilities
      ? {nextFoundationCost:foundationCost(), nextGoldenCoreCost:goldenCoreCost()} : null;
    if (renderRealms) renderImmortalStages(costs);
    const spiritCost = renderAbilities ? renderImmortalAbilityContent(immortalSelected, costs) : null;
    if (renderingStructure) renderCultivationPage();
    if (renderRealms) renderImmortalStageActions(immortalSelected, costs);
    if (renderAbilities) renderImmortalAbilityActions(spiritCost);
  }

  function renderStatisticsContent() {
    const current = !byId("statistics-current-panel").hidden;
    const immortalActive = WIS.Core.Registries.isCultivationActive(state,"immortal");
    const hasPrivateResources = renderXiuzhenStatistics(current);
    advPage.renderStatistics(state,current);
    mysticPage.renderStatistics(state,current);
    const paths=WIS.UI.PathStatistics.render(state,current,format);
    const currentImmortal = paths.immortal || hasPrivateResources || immortalActive || state.currentRebirthHighestCultivationRealmLevel > 0 ||
      gtBN(state.currentRebirthTotalMana, ZERO) || gtBN(state.currentRebirthTotalImmortalPower, ZERO) ||
      !!WIS.Cultivation.Xiuzhen.statisticsRealmName(state);
    const historicImmortal = !current && (currentImmortal || state.immortalSelectionCount > 0 || state.lifetimeHighestCultivationRealmLevel > 0 ||
      gtBN(state.lifetimeTotalMana, ZERO) || gtBN(state.lifetimeTotalImmortalPower, ZERO) ||
      !!WIS.Cultivation.Xiuzhen.statisticsRealmName(state,true));
    if (current) setHiddenIfChanged(byId("statistics-current-immortal"), !currentImmortal);
    else setHiddenIfChanged(byId("statistics-total-immortal"), !historicImmortal);
    const martial = WIS.Cultivation.Martial, A = WIS.Core.Amount;
    const history = state.meta.statistics.martialHistory;
    let hasRun = martial.active(state) || Object.keys(martial.get(state).abilities).length > 0;
    const display = value => A?.enabled() ? A.project(value) : value;
    for (const key of martial.resourceKeys) {
      const run = martial.resourceRecord(state,key);
      if (!hasRun) hasRun = gtBN(display(run.total),ZERO);
      if (current) {
        setTextIfChanged(byId("statistics-current-highest-"+key),format(display(run.peak)));
        setTextIfChanged(byId("statistics-current-total-"+key),format(display(run.total)));
      } else {
        const lifetime = history?.[key] ? martial.resourceRecord(state,key,true) : run;
        setTextIfChanged(byId("statistics-highest-"+key),format(display(lifetime.peak)));
        setTextIfChanged(byId("statistics-total-"+key),format(display(lifetime.total)));
      }
    }
    if (!current) {
      const martialAchievements = Object.keys(state.unlockedAchievements).filter(key => key.startsWith("martial") && state.unlockedAchievements[key]).length;
      const hasHistoricRecord = hasRun || !!history;
      setHiddenIfChanged(byId("statistics-total-martial"), !paths.martial && !hasHistoricRecord && !martialAchievements);
      setHiddenIfChanged(byId("statistics-total-martial-table"), !hasHistoricRecord);
      setHiddenIfChanged(byId("statistics-martial-achievements"), !martialAchievements);
      setTextIfChanged(byId("statistics-martial-achievement-count"), martialAchievements);
      setTextIfChanged(byId("statistics-highest-j"), format(state.lifetimeHighestJ));
      setTextIfChanged(byId("statistics-highest-power"), format(state.lifetimeHighestPower));
      setTextIfChanged(byId("statistics-highest-scale"), WIS.Cultivation.Xiuzhen.statisticsScaleName(state) || SCALE_THRESHOLDS[state.lifetimeHighestScaleIndex].name);
      setTextIfChanged(byId("statistics-total-j"), format(state.lifetimeTotalJ));
      setTextIfChanged(byId("statistics-total-power"), format(state.lifetimeTotalPower));
      setTextIfChanged(byId("statistics-highest-mana"), format(state.lifetimeHighestMana));
      setTextIfChanged(byId("statistics-total-mana"), format(state.lifetimeTotalMana));
      setTextIfChanged(byId("statistics-highest-immortal-power"), format(state.lifetimeHighestImmortalPower));
      setTextIfChanged(byId("statistics-total-immortal-power"), format(state.lifetimeTotalImmortalPower));
      setTextIfChanged(byId("statistics-real-time"), formatElapsedTime(state.totalElapsedSeconds));
      setTextIfChanged(byId("statistics-game-time"), compactCalendar(state.totalElapsedSeconds));
    } else {
      setHiddenIfChanged(byId("statistics-current-martial"), !paths.martial && !hasRun);
      setTextIfChanged(byId("statistics-current-highest-j"), format(state.currentRebirthHighestJ));
      setTextIfChanged(byId("statistics-current-total-j"), format(state.currentRebirthTotalJ));
      setTextIfChanged(byId("statistics-current-highest-power"), format(state.currentRebirthHighestPower));
      setTextIfChanged(byId("statistics-current-total-power"), format(state.currentRebirthTotalPower));
      setTextIfChanged(byId("statistics-current-highest-scale"), WIS.Cultivation.Xiuzhen.statisticsScaleName(state, false) || SCALE_THRESHOLDS[state.currentRebirthHighestScaleIndex].name);
      setTextIfChanged(byId("statistics-current-highest-mana"), format(state.currentRebirthHighestMana));
      setTextIfChanged(byId("statistics-current-total-mana"), format(state.currentRebirthTotalMana));
      setTextIfChanged(byId("statistics-current-highest-immortal-power"), format(state.currentRebirthHighestImmortalPower));
      setTextIfChanged(byId("statistics-current-total-immortal-power"), format(state.currentRebirthTotalImmortalPower));
      setTextIfChanged(byId("statistics-current-elapsed-time"), formatElapsedTime(state.reincarnationElapsedSeconds));
    }
  }

  let actionTab = "ordinary-actions";
  const actionPanels = ["ordinary-actions", "big-number", "tree", "infinity"];
  function summary(label, amount, rate) {
    setTextIfChanged(rawById("context-label"), label);
    setTextIfChanged(rawById("context-amount"), amount);
    if(rate==null)renderConstructionRate(publicationStatus(context.getCommittedRates?.()));
    else{
      WIS.UI.Reading.record(rawById("context-rate"),null);
      rawById("context-rate").title="";
      setTextIfChanged(rawById("context-rate"), rate);
    }
    setHiddenIfChanged(rawById("context-resource"), false);
  }
  function openInfinity() {
    actionTab = "infinity";
    switchPage("actions");
  }
  const infinityPage = WIS.UI.Infinity.create({ ...context, challengeProgressLinks, savePreference, performSavedAction, summary, openInfinity, switchPage, rememberScroll, restorePageScroll });
  const bigNumberPage = WIS.UI.BigNumbers.create({ ...context, performSavedAction, bindHoldButton, bindPurchaseClick, isControlVisible: previewVisible, actionTab: () => actionTab, summary });
  const xiuzhenPage = WIS.UI.Xiuzhen.create({ ...context, setTextIfChanged, setHiddenIfChanged, savePreference, performSavedAction, bindPurchaseClick });
  const mysticPage=WIS.UI.Mystic.create({...context,performSavedAction,setTextIfChanged,setHiddenIfChanged,markPagesDirty,showNotice});
  const advPage=WIS.UI.Adventurer.create({...context,performSavedAction,setTextIfChanged,setHiddenIfChanged,markPagesDirty});
  const sciencePage=WIS.UI.Science.create({...context,performSavedAction,setTextIfChanged,infinityRoute:infinityPage.route});
  const initialOpenGroups=new WeakSet();
  const martialPage = WIS.UI.Martial.create({ ...context, initialOpen:group=>initialOpenGroups.add(group), showNotice, rememberScroll, restorePageScroll, savePreference, performSavedAction, bindPurchaseClick, cancelPurchaseQueue, setTextIfChanged, setActionFailure, bindHoldButton, isControlVisible: previewVisible, writeSourcePreview });
  function selectActionTab(next) {
    if (next === actionTab || rawById(next+"-tab").hidden) return;
    rememberScroll();
    cancelActiveHolds();
    cancelExplorationPreviewWorks();
    martialPage.leaveActions();
    actionTab = next;
    structuralPages.add("actions");
    runtime.call("renderImmediately", "actions");
    restorePageScroll();
  }
  function renderActionsPage() {
    const M = WIS.Meta.BigNumbers;
    const available = [true, M.isUnlocked(state), M.treeUnlocked(state), WIS.Meta.Infinity.get(state).unlocked];
    if (!available[actionPanels.indexOf(actionTab)]) actionTab = "ordinary-actions";
    if (actionTab !== "tree" && actionTab !== "infinity") setHiddenIfChanged(rawById("context-resource"),true);
    const alone = !available[1] && !available[2] && !available[3];
    setHiddenIfChanged(rawById("big-number-tabs"), alone);
    setHiddenIfChanged(document.querySelector(".action-banner"), !alone);
    actionPanels.forEach((key,i) => {
      const button = rawById(key+"-tab"), selected = actionTab === key;
      setHiddenIfChanged(button, !available[i]);
      setDisabledIfChanged(button, !available[i]);
      if (button.getAttribute("aria-selected") !== String(selected)) button.setAttribute("aria-selected", String(selected));
      setHiddenIfChanged(rawById(key+"-panel"), !selected);
    });
    if (actionTab === "infinity") infinityPage.renderActions();
    else if (actionTab === "ordinary-actions") {
      renderPageContent("actions");
      martialPage.renderActions();
      sciencePage.renderActions();advPage.renderActions();mysticPage.renderActions();
    } else bigNumberPage.render();
  }
  const mountedUpgradeGroups=new WeakSet();
  function upgradeGroup(key,visible=true){
    const list=rawById(key+"-upgrade-list");
    if(key!=="normal")setHiddenIfChanged(list.parentElement,!visible);
    if(!visible)return false;
    if(mountedUpgradeGroups.has(list))return true;
    WIS.UI.Cards.mountUpgradeGroup(key,list);
    if(key==="normal")linkCatalogGroups(rawById("upgrades-page"),true);
    initUpgradeReading(WIS.UI.Reading,list);
    bindUpgradePurchases(key);
    dirtyCostGroupPages.add("upgrades");
    mountedUpgradeGroups.add(list);
    return true;
  }
  function bindUpgradePurchases(key){
    switch(key){
      case "normal":
        bindManualScaleUpgrade("buy-exercise", "exercisePurchased", buyExercise);
        bindManualScaleUpgrade("buy-gym", "gymPurchased", buyGym);
        break;
      case "brick":
        bindManualScaleUpgrade("buy-transcendent", "transcendentPurchased", buyTranscendent);
        bindManualScaleUpgrade("buy-focus", "focusPurchased", buyFocus);
        bindManualScaleUpgrade("buy-breathing-method", "breathingMethodPurchased", buyBreathingMethod);
        bindManualScaleUpgrade("buy-extreme-exercise", "extremeExercisePurchased", buyExtremeExercise);
        break;
      case "wall":
        bindManualScaleUpgrade("buy-water", "waterPurchased", buyWater);
        bindManualScaleUpgrade("buy-ghost-brain", "ghostBrainPurchased", buyGhostBrain);
        bindManualScaleUpgrade("buy-natural-strength", "naturalStrengthPurchased", buyNaturalStrength);
        bindManualScaleUpgrade("buy-mental-power", "mentalPowerPurchased", buyMentalPower);
        bindManualScaleUpgrade("buy-life-power", "lifePowerPurchased", buyLifePower);
        break;
      case "house":
        bindManualScaleUpgrade("buy-my-style", "myStylePurchased", buyMyStyle);
        bindManualScaleUpgrade("buy-intuition", "intuitionPurchased", buyIntuition);
        bindManualScaleUpgrade("buy-ghost-back", "ghostBackPurchased", buyGhostBack);
        bindManualScaleUpgrade("buy-sonic-movement", "sonicMovementPurchased", buySonicMovement);
        bindManualScaleUpgrade("buy-carbon-limit", "carbonLimitPurchased", buyCarbonLimit);
        bindManualScaleUpgrade("buy-killing-intent", "killingIntentPurchased", buyKillingIntent);
        break;
      case "building":
        bindManualScaleUpgrade("buy-rock-strike", "rockStrikePurchased", buyRockStrike);
        bindManualScaleUpgrade("buy-high-speed-metabolism", "highSpeedMetabolismPurchased", buyHighSpeedMetabolism);
        bindManualScaleUpgrade("buy-endurance-enhancement", "enduranceEnhancementPurchased", buyEnduranceEnhancement);
        bindManualScaleUpgrade("buy-bullet-time", "bulletTimePurchased", buyBulletTime);
        bindManualScaleUpgrade("buy-dynamic-focus", "dynamicFocusPurchased", buyDynamicFocus);
        break;
      case "street":
        bindManualScaleUpgrade("buy-super-perception", "superPerceptionPurchased", buySuperPerception);
        bindManualScaleUpgrade("buy-invulnerable", "invulnerablePurchased", buyInvulnerable);
        bindManualScaleUpgrade("buy-regeneration", "regenerationPurchased", buyRegeneration);
        bindManualScaleUpgrade("buy-superpower", "superpowerPurchased", buySuperpower);
        bindManualScaleUpgrade("buy-super-speed-thinking", "superSpeedThinkingPurchased", buySuperSpeedThinking);
        bindManualScaleUpgrade("buy-mountain-collapse", "mountainCollapsePurchased", buyMountainCollapse);
        break;
      case "city":
        bindManualScaleUpgrade("buy-mind-division", "mindDivisionLevel", buyMindDivision);
        bindManualScaleUpgrade("buy-hyper-regeneration", "hyperRegenerationPurchased", () => Scale.buyUpgrade("hyperRegeneration"));
        bindManualScaleUpgrade("buy-superpower-evolution", "superpowerEvolutionPurchased", () => Scale.buyUpgrade("superpowerEvolution"));
        bindManualScaleUpgrade("buy-earth-split", "earthSplitPurchased", () => Scale.buyUpgrade("earthSplit"));
        bindManualScaleUpgrade("buy-mental-domain", "mentalDomainPurchased", () => Scale.buyUpgrade("mentalDomain"));
        bindManualScaleUpgrade("buy-godspeed", "godspeedPurchased", () => Scale.buyUpgrade("godspeed"));
        bindManualScaleUpgrade("buy-subtle", "subtlePurchased", () => Scale.buyUpgrade("subtle"));
        bindManualScaleUpgrade("buy-sky-split", "skySplitPurchased", () => Scale.buyUpgrade("skySplit"));
        break;
      case "country":
        bindManualScaleUpgrade("buy-biological-quantification", "biologicalQuantificationPurchased", () => Scale.buyUpgrade("biologicalQuantification"));
        bindManualScaleUpgrade("buy-ghost-man-transformation", "ghostManTransformationPurchased", () => Scale.buyUpgrade("ghostManTransformation"));
        bindManualScaleUpgrade("buy-destroy-country", "destroyCountryPurchased", () => Scale.buyUpgrade("destroyCountry"));
        bindManualScaleUpgrade("buy-human-ghost-transformation", "humanGhostTransformationPurchased", () => Scale.buyUpgrade("humanGhostTransformation"));
        bindManualScaleUpgrade("buy-killing-intent-substance", "killingIntentSubstancePurchased", () => Scale.buyUpgrade("killingIntentSubstance"));
        bindManualScaleUpgrade("buy-energy-cycle", "energyCyclePurchased", () => Scale.buyUpgrade("energyCycle"));
        bindManualScaleUpgrade("buy-mountain-shatter", "mountainShatterPurchased", () => Scale.buyUpgrade("mountainShatter"));
        bindManualScaleUpgrade("buy-bioenergy", "bioenergyPurchased", () => Scale.buyUpgrade("bioenergy"));
        break;
      case "continent":
        bindManualScaleUpgrade("buy-elementalization", "elementalizationPurchased", () => Scale.buyUpgrade("elementalization"));
        bindManualScaleUpgrade("buy-killing-intent-perception", "killingIntentPerceptionPurchased", () => Scale.buyUpgrade("killingIntentPerception"));
        bindManualScaleUpgrade("buy-killing-intent-wave", "killingIntentWavePurchased", () => Scale.buyUpgrade("killingIntentWave"));
        bindManualScaleUpgrade("buy-ultimate-intent", "ultimateIntentPurchased", () => Scale.buyUpgrade("ultimateIntent"));
        bindManualScaleUpgrade("buy-brain-domain-development", "brainDomainDevelopmentPurchased", () => Scale.buyUpgrade("brainDomainDevelopment"));
        bindManualScaleUpgrade("buy-continent-split", "continentSplitPurchased", () => Scale.buyUpgrade("continentSplit"));
        bindManualScaleUpgrade("buy-continent-collapse", "continentCollapsePurchased", () => Scale.buyUpgrade("continentCollapse"));
        break;
      case "surface":
        bindManualScaleUpgrade("buy-wave-eye", "waveEyePurchased", () => Scale.buyUpgrade("waveEye"));
        bindManualScaleUpgrade("buy-elemental-awakening", "elementalAwakeningPurchased", () => Scale.buyUpgrade("elementalAwakening"));
        bindManualScaleUpgrade("buy-moonfall", "moonfallPurchased", () => Scale.buyUpgrade("moonfall"));
        bindManualScaleUpgrade("buy-flow-state", "flowStatePurchased", () => Scale.buyUpgrade("flowState"));
        bindManualScaleUpgrade("buy-selfhood", "selfhoodPurchased", () => Scale.buyUpgrade("selfhood"));
        bindManualScaleUpgrade("buy-freedom", "freedomPurchased", () => Scale.buyUpgrade("freedom"));
        bindManualScaleUpgrade("buy-chicxulub-meteorite", "chicxulubMeteoritePurchased", () => Scale.buyUpgrade("chicxulubMeteorite"));
        break;
      case "star":
        bindManualScaleUpgrade("buy-planet-will", "planetWillPurchased", () => Scale.buyUpgrade("planetWill"));
        bindManualScaleUpgrade("buy-star-spirit", "starSpiritPurchased", () => Scale.buyUpgrade("starSpirit"));
        bindManualScaleUpgrade("buy-star-shatter", "starShatterPurchased", () => Scale.buyUpgrade("starShatter"));
        bindManualScaleUpgrade("buy-space-quake", "spaceQuakePurchased", () => Scale.buyUpgrade("spaceQuake"));
        bindManualScaleUpgrade("buy-selfless", "selflessPurchased", () => Scale.buyUpgrade("selfless"));
        bindManualScaleUpgrade("buy-supernatural-fire", "supernaturalFirePurchased", () => Scale.buyUpgrade("supernaturalFire"));
        bindManualScaleUpgrade("buy-five-spirit-stone", "fiveSpiritStonePurchased", () => Scale.buyUpgrade("fiveSpiritStone"));
        bindManualScaleUpgrade("buy-self-suppression", "selfSuppressionPurchased", () => Scale.buyUpgrade("selfSuppression"));
        break;
      case "stellar":
        bindManualScaleUpgrade("buy-stellar-furnace", "stellarFurnacePurchased", () => Scale.buyUpgrade("stellarFurnace"));
        bindManualScaleUpgrade("buy-stellar-treasure-seeking", "stellarTreasureSeekingPurchased", () => Scale.buyUpgrade("stellarTreasureSeeking"));
        bindManualScaleUpgrade("buy-gravitational-collapse", "gravitationalCollapsePurchased", () => Scale.buyUpgrade("gravitationalCollapse"));
        break;
      case "galaxy":
        bindManualScaleUpgrade("buy-galactic-return", "galacticReturnPurchased", () => Scale.buyUpgrade("galacticReturn"));
        bindManualScaleUpgrade("buy-stellar-sea-gift", "stellarSeaGiftPurchased", () => Scale.buyUpgrade("stellarSeaGift"));
        bindManualScaleUpgrade("buy-stellar-resonance", "stellarResonancePurchased", () => Scale.buyUpgrade("stellarResonance"));
        break;
      case "supercluster":
        bindManualScaleUpgrade("buy-great-attractor", "greatAttractorPurchased", () => Scale.buyUpgrade("greatAttractor"));
        bindManualScaleUpgrade("buy-large-scale-adaptation", "largeScaleAdaptationPurchased", () => Scale.buyUpgrade("largeScaleAdaptation"));
        bindManualScaleUpgrade("buy-supercluster-collapse", "superclusterCollapsePurchased", () => Scale.buyUpgrade("superclusterCollapse"));
        break;
      case "cosmic":
        bindManualScaleUpgrade("buy-cosmic-web", "cosmicWebPurchased", () => Scale.buyUpgrade("cosmicWeb"));
        bindManualScaleUpgrade("buy-scale-unification", "scaleUnificationPurchased", () => Scale.buyUpgrade("scaleUnification"));
        bindManualScaleUpgrade("buy-spacetime-framework", "spacetimeFrameworkPurchased", () => Scale.buyUpgrade("spacetimeFramework"));
        break;
    }
  }
  function renderUpgradesPage() {
    if (infinityPage.renderUpgrades()) return;
    renderPageContent("upgrades");
    let count = 0;
    const hiding = state.hideUnlockedUpgrades;
    for (const group of rawById("ordinary-upgrades-panel").querySelectorAll(".upgrade-group")) {
      if (WIS.UI.Cards.updateUpgradeGroup(group, hiding)) count++;
    }
    setHiddenIfChanged(rawById("ordinary-filter-empty"), count > 0);
  }
  function displayedCultivation() {
    return WIS.Core.Registries.isCultivationActive(state,viewedCultivation) ? viewedCultivation : state.cultivation.active;
  }

  function cultivationResetTarget() {
    return state.cultivation.additional?.length ? displayedCultivation() : null;
  }

  function resetSystemName(id) {
    return id === "immortal" ? "仙道" : id === "martial" ? "武道" : id==="science"?"科幻":id==="adventurer"?"职业者":id==="mystic"?"神秘学":"当前体系";
  }

  function renderCultivationResetLabel() {
    setTextIfChanged(byId('cultivation-reset'),"重置"+resetSystemName(cultivationResetTarget()));
  }

  function showSystemPanel(selected, restore = true) {
    if (selected !== (viewedCultivation || state.cultivation.active)) cancelExplorationPreviewWorks();
    if (selected === displayedCultivation()) return;
    rememberScroll();
    viewedCultivation = selected;
    // A system switch only changes the current view. Leave pending global
    // publication to the normal render pass and refresh the summary once.
    const previousOnly = renderCurrentPageOnly, previousStructure = renderingStructure;
    renderCurrentPageOnly = true;
    renderingStructure = selected === "immortal";
    try {
      renderCultivationContentPage();
    } finally {
      renderCurrentPageOnly = previousOnly;
      renderingStructure = previousStructure;
    }
    renderResourceSummary();
    if (restore) restoreSystemScroll(selected);
  }

  function renderCultivationContentPage() {
    if (!state.cultivation.additional?.length) viewedCultivation = null;
    const selected = displayedCultivation();
    renderPageContent("cultivation");
    setHiddenIfChanged(byId("cultivation-panel-switch"), !state.cultivation.additional?.length);
    for (const button of systemPanelButtons) {
      const shown = button.dataset.systemPanel === selected;
      const name=resetSystemName(button.dataset.systemPanel);
      setHiddenIfChanged(button,!WIS.Core.Registries.isCultivationActive(state,button.dataset.systemPanel));
      setTextIfChanged(button,name);
      if (button.getAttribute("aria-pressed") !== String(shown)) button.setAttribute("aria-pressed",String(shown));
      toggleClassIfChanged(button,"active",shown);
      setHiddenIfChanged(byId(button.dataset.systemPanel+"-progress"),!shown);
    }
    if (selected === "immortal") xiuzhenPage.render({page:activeCultivationPage, writePreview:writeSourcePreview});
    if (selected === "martial") martialPage.renderCultivation();
    if (selected === "science") sciencePage.render();
    if(selected==="adventurer")advPage.render();
    if(selected==="mystic")mysticPage.render();
  }
  // Keep the queue in DOM order of first request. Repeated confirmations refresh
  // its inputs in place, so a later visible card cannot starve behind the first.
  const treasureRows = new Map(), visibleTreasureRows = new Set(), pendingTreasureRows = new Set();
  let treasureFrame = null, treasureRenderOwner = null, treasureMemoState = null, treasureMemo = new Map();
  // A small token per card avoids retaining old confirmed domains as the player scrolls.
  let treasureRevision = 0;
  const treasureObserver = typeof window.IntersectionObserver === "function" ? new window.IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        visibleTreasureRows.add(entry.target);
        queueTreasureProgress(entry.target);
      } else {
        visibleTreasureRows.delete(entry.target);
      }
    }
  }) : null;

  function queueTreasureProgress(card) {
    if (activePage !== "treasures" || !treasureRows.has(card)) return;
    pendingTreasureRows.add(card);
    if (treasureFrame === null) treasureFrame = window.requestAnimationFrame(drawTreasureProgress);
  }

  function drawTreasureRow(row, current) {
    row.drawText();
    const info = WIS.Meta.TreasureProgress.view(current, row.key);
    WIS.UI.Treasures.renderProgress(row.element || rawById(row.progressId), row.key, info, format, current.cultivation.paused);
  }

  // A tap can precede the first toggle/observer frame. Resolve just this
  // card against the current state, including when refreshing its dialog.
  function prepareTreasureReading(card) {
    const row = treasureRows.get(card) || treasureCards.find(entry => entry.id === card?.id);
    if (!row) return; // Other systems render their own cards synchronously.
    if (activePage !== "treasures" || document.hidden || importTransaction || !runtime.canPresentState() ||
        treasureRenderOwner !== currentPreviewOwner()) return false;
    const current = runtime.getState();
    WIS.Core.CertifiedRankMath.withWork(() => WIS.Core.Effects.withFrozenState(current, () => {
      drawTreasureRow(row, current);
    }));
  }

  function drawTreasureProgress() {
    treasureFrame = null;
    if (activePage !== "treasures" || document.hidden || importTransaction || !runtime.canPresentState() ||
        treasureRenderOwner !== currentPreviewOwner()) { pendingTreasureRows.clear(); return; }
    const current = runtime.getState(), stop = performance.now() + 6;
    if (current !== treasureMemoState) {
      treasureMemoState = current;
      treasureMemo = new Map();
      treasureRevision++;
    }
    WIS.Core.CertifiedRankMath.withWork(() => WIS.Core.Effects.withFrozenState(current, () => {
      for (const card of pendingTreasureRows) {
        pendingTreasureRows.delete(card);
        if (card.hidden || !card.closest("details[data-catalog-system-group]")?.open ||
            !visibleTreasureRows.has(card) && !card.contains(document.activeElement)) continue;
        const row = treasureRows.get(card);
        if (row.revision === treasureRevision) continue;
        drawTreasureRow(row, current);
        row.revision = treasureRevision;
        if (performance.now() >= stop) break;
      }
    }, treasureMemo));
    if (pendingTreasureRows.size) treasureFrame = window.requestAnimationFrame(drawTreasureProgress);
  }

  function renderTreasureProgress(element,key,drawText) {
    if (!treasureObserver) {
      drawText();
      WIS.UI.Treasures.renderProgress(element, key, WIS.Meta.TreasureProgress.view(state, key), format, state.cultivation.paused);
      return;
    }
    const card = element.closest("article");
    let row = treasureRows.get(card);
    if (!row) {
      row = {element, key, drawText, owner:null};
      treasureRows.set(card,row);
      treasureObserver.observe(card);
    }
    if (row.owner !== treasureRenderOwner) {
      row.owner = treasureRenderOwner;
      row.revision = null;
      setTextIfChanged(element, "");
      if (element.previousElementSibling?.tagName === "SUMMARY") setTextIfChanged(element.previousElementSibling, "正在计算进度…");
    }
    if (visibleTreasureRows.has(card) || card.contains(document.activeElement)) queueTreasureProgress(card);
  }

  function treasureCard(key, id, hidden, drawText, progressId = id+"-chance") {
    return {key, id:id+"-treasure", hidden, drawText, progressId};
  }
  const treasureCards = [
    treasureCard("tianNiPearl", "tian-ni-pearl", () => !hasAchievement("daoFoundation"), () => {
      setTextIfChanged(rawById("tian-ni-pearl-count"), `×${format(tianNiPearlCount(), 0)}`);
      setTextIfChanged(rawById("tian-ni-pearl-effect"), `法力获取 ×${formatFactor(WIS.Core.Effects.value("tianNiPearlMana", state))}`);
    }),
    treasureCard("mysteriousGreenBottle", "mysterious-green-bottle", () => !hasAchievement("goldenCore"), () => {
      setTextIfChanged(rawById("mysterious-green-bottle-count"), `×${format(mysteriousGreenBottleCount(), 0)}`);
      setTextIfChanged(rawById("mysterious-green-bottle-effect"), `探寻法力获取 ×${formatFactor(mysteriousGreenBottleMultiplier())}`);
    }),
    treasureCard("fuBao", "fu-bao", () => !hasAchievement("trueScale3"), () => {
      setTextIfChanged(rawById("fu-bao-count"), `×${format(fuBaoCount(), 0)}`);
      setTextIfChanged(rawById("fu-bao-effect"), `额外法力为探寻基础法力的 ${format(mulBN(fuBaoManaRatio(), 100), 2)}%`);
    }),
    treasureCard("fitnessMembershipCard", "fitness-membership-card", () => !hasAchievement("scale5"), () => {
      setTextIfChanged(rawById("fitness-membership-card-count"), `×${format(fitnessMembershipCardCount(), 0)}`);
      setTextIfChanged(rawById("fitness-membership-card-effect"), `健身倍率 +${format(fitnessMembershipCardFitnessBonus(), 3)}`);
    }),
    treasureCard("superLollipop", "super-lollipop", () => !hasAchievement("scale8") && !gtBN(superLollipopCount(), ZERO), () => {
      setTextIfChanged(rawById("super-lollipop-count"), `×${format(superLollipopCount(), 0)}`);
      setTextIfChanged(rawById("super-lollipop-effect"), `锻炼来源倍率 ×${formatFactor(WIS.Core.Effects.value("superLollipop", state))}`);
    }),
    treasureCard("skyCrystal", "sky-crystal", () => !hasAchievement("scale9") && !gtBN(skyCrystalCount(), ZERO), () => {
      setTextIfChanged(rawById("sky-crystal-count"), `×${format(skyCrystalCount(), 0)}`);
      setTextIfChanged(rawById("sky-crystal-effect"), `打岩来源倍率 ×${formatFactor(skyCrystalRockMultiplier())}`);
    }),
    treasureCard("cosmicFiber", "cosmic-fiber", () => !hasAchievement("scale13") && !gtBN(cosmicFiberCount(), ZERO), () => {
      setTextIfChanged(rawById("cosmic-fiber-count"), `×${format(cosmicFiberCount(), 0)}`);
      setTextIfChanged(rawById("cosmic-fiber-base-chance"), "");
      setTextIfChanged(rawById("cosmic-fiber-decayed-chance"), "");
      setTextIfChanged(rawById("cosmic-fiber-effect"), `当前银河视为指数 ^${formatFactor(galaxyEffectiveExponent())}`);
    }, "cosmic-fiber-final-chance"),
    treasureCard("cosmicWill", "cosmic-will", () => !hasAchievement("scale14") && !gtBN(cosmicWillCount(), ZERO), () => {
      setTextIfChanged(rawById("cosmic-will-count"), `×${format(cosmicWillCount(), 0)}`);
      const {Achievements,Infinity:rebirth}=WIS.Meta;
      const ordinary=Achievements.has(state,"universe")
        ? "普通宝物进度需求 ÷"+formatFactor(Achievements.ordinaryTreasureRequirementDivisor(state))
        : "获得「宇宙」后降低普通宝物进度需求";
      const points=rebirth.rewardUnlocked(state,"infinityFast")
        ? "无限点数获取 ×"+formatFactor(rebirth.rapidPointMultiplier(state))
        : "通关「快速」后提高无限点数收益";
      setTextIfChanged(rawById("cosmic-will-rewards-effect"),ordinary+" · "+points);
      setTextIfChanged(rawById("cosmic-will-decayed-chance"), "");
    }, "cosmic-will-final-chance"),
    treasureCard("xuTianDing", "xu-tian-ding", () => state.heavenlyTreasureLevel < 1 && !gtBN(xuTianDingCount(), ZERO), () => {
      setTextIfChanged(rawById("xu-tian-ding-count"), `×${format(xuTianDingCount(), 0)}`);
      setTextIfChanged(rawById("xu-tian-ding-effect"), `天材地宝倍率 ×${formatFactor(WIS.Core.Effects.value("naturalTreasureMana", state))}`);
    }),
    treasureCard("baLingChi", "ba-ling-chi", () => state.heavenlyTreasureLevel < 2 && !gtBN(baLingChiCount(), ZERO), () => {
      setTextIfChanged(rawById("ba-ling-chi-count"), `×${format(baLingChiCount(), 0)}`);
      setTextIfChanged(rawById("ba-ling-chi-effect"), `健身倍率 ×${formatFactor(WIS.Core.Effects.value("baLingChiFitness", state))}`);
    }),
    treasureCard("wanYaoFan", "wan-yao-fan", () => state.heavenlyTreasureLevel < 3 && !gtBN(wanYaoFanCount(), ZERO), () => {
      setTextIfChanged(rawById("wan-yao-fan-count"), `×${format(wanYaoFanCount(), 0)}`);
      setTextIfChanged(rawById("wan-yao-fan-effect"), `法宝来源倍率 ×${formatFactor(wanYaoFanMultiplier())}`);
    }),
    treasureCard("phantomHeavenMirror", "phantom-heaven-mirror", () => state.mysticHeavenlyTreasureLevel < 1 && !gtBN(phantomHeavenMirrorCount(), ZERO), () => {
      setTextIfChanged(rawById("phantom-heaven-mirror-count"), `×${format(phantomHeavenMirrorCount(), 0)}`);
      setTextIfChanged(rawById("phantom-heaven-mirror-effect"), `天劫负荷门槛 ×${format(phantomHeavenMirrorLoadMultiplier(), 0)}`);
    }),
    treasureCard("mysticHeavenSacredTree", "mystic-heaven-sacred-tree", () => state.mysticHeavenlyTreasureLevel < 2 && !gtBN(mysticHeavenSacredTreeCount(), ZERO), () => {
      setTextIfChanged(rawById("mystic-heaven-sacred-tree-count"), `×${format(mysticHeavenSacredTreeCount(), 0)}`);
      setTextIfChanged(rawById("mystic-heaven-sacred-tree-effect"), `天材地宝上限 +${format(mulBN(mysticHeavenSacredTreeCount(), 2), 0)}`);
    }),
    treasureCard("mysticHeavenSpiritSlayingSword", "mystic-heaven-spirit-slaying-sword", () => state.mysticHeavenlyTreasureLevel < 3 && !gtBN(mysticHeavenSpiritSlayingSwordCount(), ZERO), () => {
      setTextIfChanged(rawById("mystic-heaven-spirit-slaying-sword-count"), `×${format(mysticHeavenSpiritSlayingSwordCount(), 0)}`);
      setTextIfChanged(rawById("mystic-heaven-spirit-slaying-sword-effect"), `法宝来源 ^${formatFactor(mysticHeavenSpiritSlayingSwordExponent())}`);
    }),
    treasureCard("fiveElementsTreasure", "five-elements", () => !state.fiveElementsTreasureUnlocked && !gtBN(fiveElementsTreasureCount(), ZERO), () => {
      setTextIfChanged(rawById("five-elements-treasure-count"), `×${format(fiveElementsTreasureCount(), 0)}`);
      setTextIfChanged(rawById("five-elements-treasure-effect"), `仙灵力获取 ×${formatFactor(applyCelestialFiveDeclineToMultiplier(fiveElementsTreasureMultiplierBeforeDecline()))}`);
    }, "five-elements-treasure-chance"),
    treasureCard("immortalCrystal", "immortal-crystal", () => !hasAchievement("ascendImmortal") && !gtBN(immortalCrystalCount(), ZERO), () => {
      setTextIfChanged(rawById("immortal-crystal-count"), `×${format(immortalCrystalCount(), 0)}`);
      setTextIfChanged(rawById("immortal-crystal-effect"), `仙灵力倍率 ×${formatFactor(immortalCrystalMultiplier())}`);
    }),
    treasureCard("yuanCrystal", "yuan-crystal", () => !hasAchievement("yuan") && !gtBN(WIS.Meta.Treasures.count(state,"yuanCrystal"),ZERO), () => {
      setTextIfChanged(rawById("yuan-crystal-count"),`×${format(WIS.Meta.Treasures.count(state,"yuanCrystal"),0)}`);
      setTextIfChanged(rawById("yuan-crystal-effect"),`元力倍率 ×${formatFactor(WIS.Cultivation.Xiuzhen.yuanCrystalMultiplier(state))}`);
    }),
    treasureCard("fiveSpiritStone", "five-spirit-stone", () => !state.fiveSpiritStonePurchased && !gtBN(fiveSpiritStoneCount(), ZERO), () => {
      setTextIfChanged(rawById("five-spirit-stone-count"), `×${format(fiveSpiritStoneCount(), 0)}`);
      writeSourcePreview("five-spirit-stone-effect", ["fiveSpiritStoneJ", "fiveSpiritStonePower"], false);
    }),
    treasureCard("willImprint", "will-imprint", () => !hasAchievement('martialSoul')&&!gtBN(WIS.Meta.Treasures.count(state,'willImprint'),ZERO), () => {
      setTextIfChanged(rawById('will-imprint-count'),'×'+format(WIS.Meta.Treasures.count(state,'willImprint'),0));
      setTextIfChanged(rawById('will-imprint-effect'),'炼心、神魂兑换效率 ×'+formatFactor(WIS.Cultivation.Martial.willMultiplier(state)));
    }),
    treasureCard("skyCrystalImprint", "sky-crystal-imprint", () => !hasAchievement('martialMiddleEra') && !gtBN(WIS.Meta.Treasures.count(state,'skyCrystalImprint'),ZERO), () => {
      setTextIfChanged(rawById('sky-crystal-imprint-count'),'×'+format(WIS.Meta.Treasures.count(state,'skyCrystalImprint'),0));
      setTextIfChanged(rawById('sky-crystal-imprint-effect'),'浑天宝鉴计算时，气的对数值 ×'+formatFactor(WIS.Cultivation.Martial.imprintMultiplier(state,'skyCrystalImprint',.25)));
    }),
    treasureCard("moheImprint", "mohe-imprint", () => !hasAchievement('martialWindCloud')&&!gtBN(WIS.Meta.Treasures.count(state,'moheImprint'),ZERO), () => {
      setTextIfChanged(rawById('mohe-imprint-count'),'×'+format(WIS.Meta.Treasures.count(state,'moheImprint'),0));
      setTextIfChanged(rawById('mohe-imprint-effect'),'风、云衰减前收益比例 '+format(WIS.Core.BigNum.mul(100,WIS.Cultivation.Martial.windCloudRatio(state)),3)+'%');
    }),
    treasureCard("lawImprint", "law-imprint", () => !hasAchievement('martialEnergyLaw')&&!gtBN(WIS.Meta.Treasures.count(state,'lawImprint'),ZERO), () => {
      setTextIfChanged(rawById('law-imprint-count'),'×'+format(WIS.Meta.Treasures.count(state,'lawImprint'),0));
      setTextIfChanged(rawById('law-imprint-effect'),'基因源能倍率额外 ×'+formatFactor(WIS.Cultivation.Martial.lawMultiplier(state)));
    }),
    ...[["emperorImprint","emperor-imprint","武道战力独立来源",0.4],
        ["sacredBodyImprint","sacred-body-imprint","体获取",0.25],
        ["godBodyImprint","god-body-imprint","气获取",0.25],
        ["sourceStoneImprint","source-stone-imprint","武道J独立来源",0.4]].map(([key,id,effect,p]) =>
      treasureCard(key,id,() => !hasAchievement("martialFourPoles") && !gtBN(WIS.Meta.Treasures.count(state,key),ZERO),() => {
        setTextIfChanged(rawById(id+"-count"),"×"+format(WIS.Meta.Treasures.count(state,key),0));
        setTextIfChanged(rawById(id+"-effect"),effect+" ×"+formatFactor(WIS.Cultivation.Martial.imprintMultiplier(state,key,p)));
      })),
    ...[["dragonEssence","dragon-essence","健身"],["phoenixEssence","phoenix-essence","锻炼、集中"]].map(([key,id,label]) =>
      treasureCard(key,id,() => !WIS.Cultivation.Martial.essenceUnlocked(state,key) && !gtBN(WIS.Meta.Treasures.count(state,key),ZERO),() => {
        setTextIfChanged(rawById(id+"-count"),"×"+format(WIS.Meta.Treasures.count(state,key),0));
        setTextIfChanged(rawById(id+"-effect"),label+"来源倍率 ×"+formatFactor(WIS.Cultivation.Martial.essenceMultiplier(state,key)));
      }))
  ];

  function renderTreasuresPage() {
    treasureRenderOwner = currentPreviewOwner();
    if (!session?.active()) treasureMemoState = null;
    for (const card of treasureCards) {
      if (WIS.UI.Treasures.showCard(rawById(card.id), card.hidden()))
        renderTreasureProgress(rawById(card.progressId), card.key, card.drawText);
    }
    xiuzhenPage.renderTreasures(renderTreasureProgress);
    sciencePage.renderTreasures();advPage.renderTreasures();mysticPage.renderTreasures();
    WIS.UI.Treasures.updateGroupCounts(byId("treasure-list"));
  }
  function renderAchievementsPage() { renderAchievements(); }
  function switchStatisticsView(view) {
    const showCurrent = view === "current";
    const switching = activePage === "statistics" && rawById("statistics-current-panel").hidden === showCurrent;
    if (switching) rememberScroll();
    byId("statistics-total-panel").hidden = showCurrent;
    byId("statistics-current-panel").hidden = !showCurrent;
    byId("statistics-total-tab").setAttribute("aria-selected", String(!showCurrent));
    byId("statistics-current-tab").setAttribute("aria-selected", String(showCurrent));
    if (activePage === "statistics") runtime.call("renderImmediately", activePage);
    if (switching) restorePageScroll();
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

  const xiuzhenTables=new Map();
  function createXiuzhenTable(current) {
    const X=WIS.Cultivation.Xiuzhen, scope=current?"current":"total";
    const section=rawById("statistics-"+scope+"-immortal");
    const table=section.querySelector("table");
    const shared=document.createElement("details");
    shared.className="statistics-section";
    shared.id="statistics-"+scope+"-universe";
    shared.innerHTML="<summary>宇宙资源</summary>";
    const universe=table.cloneNode(false);
    universe.removeAttribute("id");
    universe.append(table.tHead.cloneNode(true));
    universe.createTBody();
    shared.append(universe);
    section.after(shared);
    const rows=new Map();
    for(const key of [...X.resourceKeys,"highMultiverse"]) {
      const row=table.tBodies[0].rows[0].cloneNode(true);
      const [peak,total]=row.querySelectorAll("b"),label=row.querySelector("th");
      label.textContent=X.labels[key]||"高阶多元";
      const prefix=current?"statistics-current-":"statistics-";
      peak.id=prefix+"highest-"+key;total.id=prefix+"total-"+key;
      (WIS.Meta.UniverseCoefficients.shared(key)||key==="highMultiverse"?universe:table).tBodies[0].append(row);
      rows.set(key,{row,label,peak,total});
    }
    const view={rows,shared};
    if(current){
      const note=document.createElement("small");
      note.className="statistics-resource-note";
      note.textContent="修真资源按本次无限转生统计。";
      section.append(note);
      view.note=note;
      const sharedNote=note.cloneNode();
      sharedNote.textContent="宇宙系数按本次无限转生统计，高阶多元仅计当前阶。";
      shared.append(sharedNote);
    }
    xiuzhenTables.set(scope,view);
    return view;
  }
  function renderXiuzhenStatistics(current) {
    const X=WIS.Cultivation.Xiuzhen,H=WIS.Meta.HighMultiverse,A=WIS.Core.Amount;
    const view=xiuzhenTables.get(current?"current":"total")||createXiuzhenTable(current);
    const model=X.get(state),level=current?model.highestRealm:X.lifetimeRealmLevel(model);
    const partial=!current&&X.incompleteStatistics(state);
    const stages={xianForce:2,yuanForce:3,nieForce:7,universeCoefficient:7,multiverseCoefficient:11,infiniteBoxCoefficient:17};
    const display=v=>A?.enabled()?A.project(v):v;
    const number=v=>partial&&!gtBN(v,ZERO)?"未记录":format(v);
    let hasPrivate=false,hasShared=false;
    for(const key of X.resourceKeys) {
      const {row,peak,total}=view.rows.get(key),record=X.resourceRecord(state,key,!current);
      const high=display(record.peak),sum=display(record.total);
      const show=level>=stages[key]||gtBN(high,ZERO)||gtBN(sum,ZERO);
      setHiddenIfChanged(row,!show);
      if(!show)continue;
      if(WIS.Meta.UniverseCoefficients.shared(key))hasShared=true;
      else hasPrivate=true;
      setTextIfChanged(peak,number(high));setTextIfChanged(total,number(sum));
    }
    // Different orders use different units. Never sum N^k across promotions.
    const high=current?H.get(state):H.highest(state);
    const item=view.rows.get("highMultiverse");
    setHiddenIfChanged(item.row,high.order==="0");
    if(high.order!=="0"){
      hasShared=true;
      setTextIfChanged(item.label,"高阶多元 "+H.symbol(high.order));
      setTextIfChanged(item.peak,format(current?high.peak:high.coefficient));
      setTextIfChanged(item.total,current?format(high.total):"—");
    }
    setHiddenIfChanged(view.shared,!hasShared);
    if(current)setHiddenIfChanged(view.note,!hasPrivate);
    return hasPrivate;
  }
  const scienceTables=new Map();
  function renderScienceStatistics(){
    const x=WIS.Cultivation.Science.get(state);
    for(const scope of ['total','current']){
      let section=scienceTables.get(scope);
      if(!section){
        if(!x)continue;
        const original=rawById('statistics-'+scope+'-immortal'),table=original.querySelector('table');
        section=document.createElement('details');
        section.className='statistics-section';section.id='statistics-'+scope+'-science';
        section.innerHTML='<summary><h2>科幻</h2></summary>';
        const copy=table.cloneNode(false);copy.removeAttribute('id');copy.setAttribute('aria-label','科幻资源');
        copy.append(table.tHead.cloneNode(true));
        const body=copy.createTBody();
        for(const label of ['Token','现实度 Hm']){
          const row=table.tBodies[0].rows[0].cloneNode(true);row.removeAttribute('id');
          row.querySelector('th').textContent=label;
          row.querySelectorAll('[id]').forEach(el=>el.removeAttribute('id'));body.append(row);
        }
        section.append(copy,document.createElement('small'));original.after(section);
        scienceTables.set(scope,section);
      }
      section.hidden=!x;
      if(!x)continue;
      if(!section.parentNode.hidden)sciencePage.renderStatistics(state,scope==='current',section);
      const stats=x.stats?.[scope];
      const values=[stats?.peakToken,stats?.token,stats?.peakHm,stats?.hm];
      section.querySelectorAll('b').forEach((el,i)=>setTextIfChanged(el,format(WIS.Cultivation.ScienceEconomy.projectBalance(values[i]||0))));
      setTextIfChanged(section.lastChild,(scope==='total'?'历史累计':'本次无限转生')+' · 收入按消费前实收统计，挑战临时 Hm 单独结算。'+(x.stats?.partial?'旧档缺失的历史收入从更新后开始记录。':''));
    }
  }
  function renderStatisticsPage() {
    renderScienceStatistics();
    renderPageContent("statistics");
    for (const table of byId("statistics-page").querySelectorAll("[role=tabpanel]:not([hidden]) .statistics-table")) {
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

  function clearPresentationCaches() {
    cancelExplorationPreviewWorks();
    previewFailures.clear();
    debugPreviewWork?.cancel();
    explorationPreviews.clear();
    heavyPreviewCache=new WeakMap();
    treasureMemo.clear();
    treasureMemoState=null;
    martialPage.invalidateActionQuotes();
    automationRenderSignature=null;
    markGlobalDirty();
    markPagesDirty();
  }

  function render(options) {
    if(rawById("settings-dialog")?.open)renderSettlementStatus();
    const diag=WIS.Simulation?.FixedSegment?.diagnostics;
    const draw=()=>renderNow(options),run=()=>WIS.Core.Amount?.enabled()?WIS.Core.CertifiedRankMath.withWork(()=>WIS.Core.Effects.withFrozenState(runtime.getState(),draw)):draw();
    return diag ? diag.measure("render",run) : run();
  }
  function renderNow({ forceGlobal = false, forcePage = false, initialHeader = false } = {}) {
    if (!WIS.Core.Runtime.canPresentState()) return;
    if (initialHeader) {
      if (activePage !== 'actions' || !globalDirty || !dirtyPages.has(activePage)) return false;
      renderCurrentPageOnly=true;
      try {
        renderGlobal();
        renderResourceSummary();
        renderTrainingGoal();
        globalDirty=false;
      } finally {
        renderCurrentPageOnly=false;
      }
      return true;
    }
    WIS.UI.Reading?.sync();
    renderCatchUpNotice(getCatchUpStatus());
    syncPreviewBacklog();
    syncExplorationPreviewStructure();
    const nextStructureKey = [state.cultivation.active, state.cultivation.additional, state.powerSystem.active, state.advancedRealmLevel,
      state.highestScaleIndex, state.activeChallenge, state.permanentRootLevel, state.scatterRetentionLevel].join("|");
    if (nextStructureKey !== structureKey) {
      structureKey = nextStructureKey;
      // Keep visited tabs while switching views. A removed system will no
      // longer receive a render call, so retire its UI here, even off-page.
      if (!WIS.Core.Registries.isCultivationActive(state,"immortal")) xiuzhenPage.release();
      if (!WIS.Core.Registries.isCultivationActive(state,"martial")) martialPage.release();
      if (!WIS.Core.Registries.isCultivationActive(state,"science")) sciencePage.release();
      if (!WIS.Core.Registries.isCultivationActive(state,"adventurer")) advPage.release();
      if (!WIS.Core.Registries.isCultivationActive(state,"mystic")) mysticPage.release();
      for (const page of PAGE_NAMES) structuralPages.add(page);
    }
    const updateRewardsOnly = activePage === "achievements" && !achievementsDirty;
    if (forcePage || dirtyPages.has(activePage)) context.preparePageRender(activePage);
    renderingStructure = forcePage || structuralPages.has(activePage);
    if (renderingStructure) structureRevision++;
    if (!session) syncChallengeNotices();
    achievementPresentation.sync();
    renderCurrentPageOnly = true;
    try {
      if (forceGlobal || globalDirty) {
        renderGlobal();
        globalDirty = false;
      }
      if (forcePage || dirtyPages.has(activePage)) {
        if (activePage !== "actions" && activePage !== "upgrades")
          setHiddenIfChanged(rawById("context-resource"), true);
        renderPage(activePage);
        dirtyPages.delete(activePage);
        structuralPages.delete(activePage);
      }
    } finally {
      renderCurrentPageOnly = false;
      renderingStructure = false;
    }
    if (updateRewardsOnly) {
      for (const achievement of achievementDefinitions().filter(a=>["beyondFractal","greatHeavenlyVenerable","universe","infiniteMultiverse","thickEarth","infiniteBox","systemProficiency"].includes(a.key))) {
        const row=rawById(`achievement-${achievement.key}`)?.querySelector(".achievement-reward strong");
        if(row)setTextIfChanged(row,achievementSummary(achievement));
      }
    }
    renderResourceSummary();
    if (rawById("automation-dialog")?.open) renderAutomationManager();
  }

  function showPurchaseCount(button, delta) {
    const count = Number(button.dataset.purchasePending || 0) + delta;
    if (count > 0) {
      button.dataset.purchasePending = String(count);
      button.setAttribute("aria-busy", "true");
    } else {
      delete button.dataset.purchasePending;
      button.removeAttribute("aria-busy");
    }
  }
  function cancelPurchaseQueue() {
    if (submittingPurchase) submittingPurchase.cancelled = true;
    for (const pending of purchaseQueue.splice(0)) {
      showPurchaseCount(pending.button, -1);
      pending.resolve(false);
    }
  }
  function purchaseOwnerCurrent(item) {
    return !item.cancelled && item.owner === session.displayOwner() && item.page === activePage &&
      item.challenge === state.activeChallenge && item.rebirth === state.meta.infinity.rebirthCount &&
      item.cultivation === state.cultivation.active && !document.hidden && !session.isAway?.() &&
      !session.failed?.() && !session.recoverySuspended?.() && !importTransaction && !importSave.pending &&
      !offlineCatchUpStatus.locked && context.canPerformSavedAction?.() !== false;
  }
  function canBufferPurchase(button) {
    return submittingPurchase && purchaseButtons.has(button) && !state.buttonConfirmationEnabled &&
      purchaseOwnerCurrent(submittingPurchase);
  }
  async function runPurchases() {
    while (purchaseQueue.length) {
      const item = submittingPurchase = purchaseQueue.shift();
      try {
        if (!purchaseOwnerCurrent(item) || !beforePlayerAction()) {
          cancelPurchaseQueue();
          item.resolve(false);
        } else if (item.button.disabled || !item.button.isConnected || (item.waited && !previewVisible(item.button))) {
          item.resolve(false);
        } else {
          item.resolve(await item.execute());
        }
      } catch (error) {
        cancelPurchaseQueue();
        item.reject(error);
      } finally {
        showPurchaseCount(item.button, -1);
        submittingPurchase = null;
      }
    }
  }
  function submitPurchase(button, execute) {
    if (submittingPurchase) {
      if (!canBufferPurchase(button)) return false;
      if (!purchaseButtons.get(button).repeatable &&
          (submittingPurchase.button === button || purchaseQueue.some(p => p.button === button))) return false;
      if (purchaseQueue.length >= maxWaitingPurchases) {
        showNotice("购买队列已满，请稍候再试。", 1400);
        return false;
      }
    }
    return new Promise((resolve,reject) => {
      // Direct activation keeps its existing admission rules. A delayed gesture
      // must still belong to a visible control when its turn arrives.
      purchaseQueue.push({button,execute,resolve,reject,waited:!!submittingPurchase,owner:session.displayOwner(),page:activePage,
        challenge:state.activeChallenge,rebirth:state.meta.infinity.rebirthCount,cultivation:state.cultivation.active});
      showPurchaseCount(button, 1);
      if (!submittingPurchase) void runPurchases();
    });
  }
  function bindPurchaseClick(button, action, repeatable = false) {
    if (!session) {
      button.addEventListener("click", action);
      return;
    }
    purchaseButtons.set(button, {repeatable});
    button.addEventListener("click", () => {
      const result = submitPurchase(button, action);
      result?.catch?.(error => safeOperationNotice(error.message));
    });
  }

  function bindPurchaseButton(id, action, repeatable = false) {
    if (!session) return bindHoldButton(id, action);
    const button = byId(id);
    purchaseButtons.set(button, {repeatable});
    return bindHoldButton(button, action, {purchase:true,canRepeat:()=>repeatable});
  }

  const activeHolds = new Set();
  function cancelActiveHolds() {
    cancelPurchaseQueue();
    for (const stop of activeHolds) stop();
  }

  function bindHoldButton(id, action, { repeatAction = action, canRepeat = () => true, cooperative = false, managedCommit = false, purchase = false, waitForRepeat = null, onPending = null } = {}) {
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
        if (cooperative && onPending) {
          if (context.isDeferredActionPending?.()) onPending();
        } else if (cooperative) runtime.call('renderImmediately', activePage);
        return result.then(value=>completed(value,true));
      }
      return completed(result);
    };
    action = commit(action);
    repeatAction = commit(repeatAction);
    const button = typeof id === "string" ? byId(id) : id;
    if (purchase) {
      if (!purchaseButtons.has(button)) purchaseButtons.set(button, {repeatable:true});
      const execute = action;
      action = repeatAction = () => submitPurchase(button, execute);
    }
    let gesture = 0;
    let delayTimer = null;
    let repeatTimer = null;
    let repeatFrame = null;
    let handledPointer = null;
    let touchStart = null;
    let heldPage = null;
    const stillVisible = () => !document.hidden && button.isConnected !== false &&
      heldPage === activePage && (!button.getClientRects || button.getClientRects().length > 0);
    function moved(event) {
      if (!touchStart) return false;
      if (Math.hypot(event.clientX-touchStart.x,event.clientY-touchStart.y)>10) return true;
      const box = button.getBoundingClientRect?.();
      return box && (event.clientX<box.left || event.clientX>=box.right || event.clientY<box.top || event.clientY>=box.bottom);
    }
    let isHolding = false;
    let activePointerId = null;
    let cancelRepeatWait = null;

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
      const wasHolding = activeHolds.delete(stopRepeat);
      if (wasHolding) {
        window.removeEventListener("pointerup", finishPointer);
        window.removeEventListener("pointercancel", finishPointer);
        window.removeEventListener("blur", cancelRepeat);
        document.removeEventListener("visibilitychange", cancelRepeat);
      }
      touchStart = null;
      isHolding = false;
      if (activePointerId !== null && button.hasPointerCapture?.(activePointerId)) {
        try { button.releasePointerCapture(activePointerId); } catch { /* already revoked */ }
      }
      cancelRepeatWait?.();
      cancelRepeatWait = null;
      clearTimers();
      activePointerId = null;
      if (cooperative && wasHolding && explorationHoldActive) {
        explorationHoldActive = false;
        // The accepted operation publishes on completion. Releasing the
        // pointer while it runs must leave the busy control available to paint.
        if (onPending && context.isDeferredActionPending?.()) return;
        runtime.call(onPending && runtime.has?.("renderAfterAction") ? "renderAfterAction" : "renderImmediately", activePage);
      }
    };

    // Retain the pointer identity until click or a new press. A cancelled
    // gesture must never be resubmitted by a compatibility mouse event.
    const cancelRepeat = stopRepeat;

    const runRepeat = () => {
      if (offlineCatchUpStatus.locked === true) {
        cancelRepeat();
        return;
      }
      if (!isHolding || !stillVisible() || !canRepeat()) {
        stopRepeat();
        return;
      }
      if (button.disabled) {
        const started = gesture;
        cancelRepeatWait = waitForRepeat?.(() => {
          if (gesture !== started) return;
          cancelRepeatWait = null;
          runRepeat();
        });
        if (!cancelRepeatWait) stopRepeat();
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
      if (offlineCatchUpStatus.locked === true || !isHolding || (!waitForRepeat && button.disabled) || !canRepeat()) {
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
      if (event.isPrimary === false) return;
      heldPage = activePage;
      activeHolds.add(stopRepeat);
      window.addEventListener("pointerup", finishPointer);
      window.addEventListener("pointercancel", finishPointer);
      window.addEventListener("blur", cancelRepeat);
      document.addEventListener("visibilitychange", cancelRepeat);
      isHolding = true;
      activePointerId = event.pointerId;
      handledPointer = { id: event.pointerId, type: event.pointerType };

      try {
        button.setPointerCapture(event.pointerId);
      } catch {
        // 不支持 Pointer Capture 的环境继续依赖取消、失焦与页面隐藏兜底。
      }

      if (event.pointerType === "touch" || event.pointerType === "pen") {
        touchStart = {x:event.clientX,y:event.clientY};
        const started = gesture;
        delayTimer = window.setTimeout(() => {
          if (started !== gesture || !touchStart) return;
          delayTimer = null;
          touchStart.committed = true;
          if (!stillVisible() || button.disabled || offlineCatchUpStatus.locked) return stopRepeat();
          startHold(110);
        },420);
        return;
      }
      startHold(420);
    });

    function startHold(delay) {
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
      }, delay);
      };
      if(result&&typeof result.then==='function')result.then(afterCompletion,error=>{if(gesture===started)stopRepeat();runtime.call('showNotice',error.message);});
      else afterCompletion(result);
    }

    button.addEventListener("pointermove",event=>{
      if (activePointerId===event.pointerId && moved(event)) stopRepeat();
    });
    button.addEventListener("pointerup", event => {
      if (!isHolding || activePointerId!==event.pointerId) return;
      const tap = touchStart && !touchStart.committed && !moved(event) && stillVisible() && !button.disabled && !offlineCatchUpStatus.locked;
      stopRepeat();
      if (tap) {
        const result=action();
        if(result&&typeof result.then==='function')result.catch(error=>runtime.call('showNotice',error.message));
      }
    });

    button.addEventListener("pointercancel", cancelRepeat);
    button.addEventListener("lostpointercapture", () => {
      if (isHolding) cancelRepeat();
    });
    // A window listener retains its button even after its panel is removed.
    // Only the current gesture needs a fallback outside pointer capture.
    function finishPointer(event) {
      if (activePointerId === null || event.pointerId === activePointerId) stopRepeat();
    }

    button.addEventListener("contextmenu", (event) => event.preventDefault());
    button.addEventListener("click", (event) => {
      if (offlineCatchUpStatus.locked === true) {
        event.preventDefault();
        cancelRepeat();
        return;
      }
      // Keyboard and accessibility activation have no pointing device. They
      // can arrive before (or instead of) the compatibility click on release.
      const pointerClick = !!event.pointerType || event.detail > 0 || event.sourceCapabilities?.firesTouchEvents === true;
      if (cooperative && isHolding && pointerClick) { event.preventDefault(); return; }
      const samePointer = handledPointer && pointerClick && (event.pointerType
        ? event.pointerId === handledPointer.id && event.pointerType === handledPointer.type
        : !event.sourceCapabilities || event.sourceCapabilities.firesTouchEvents === (handledPointer.type === "touch"));
      if (samePointer) {
        event.preventDefault();
        handledPointer = null;
        return;
      }
      const result=action();
      if(result&&typeof result.then==='function')result.catch(error=>runtime.call('showNotice',error.message));
    });
    // Navigation may cancel a hold while its pointer remains down. Consume the release click.
    return stopRepeat;
  }

  function bindManualScaleUpgrade(id,key,action){
    const run=()=>session?session.withManual({kind:'scale',key},action):recordManualProgress(manualScaleUpgradeHistory,key,action);
    if(!session)return bindHoldButton(id,run);
    // Keep queue eligibility from first render. A folded (or already paid)
    // upgrade does not need the timers and listeners for a hold gesture.
    purchaseButtons.set(rawById(id),{repeatable:key==='mindDivisionLevel',first:run});
  }
  function prepareUpgradeGesture(event){
    const button=event.target?.closest?.("button"),binding=purchaseButtons.get(button);
    if(!binding?.first)return;
    // Ancestor capture runs before this same event reaches its target.
    bindHoldButton(button,binding.first,{purchase:true,canRepeat:()=>binding.repeatable});
    binding.first=null;
  }

  function bindManualImmortalAbility(id, key, action) {
    if (!rawById(id)) {
      registerAdvancedAbilityBinding(id, key, action);
      return;
    }
    bindPurchaseButton(id, () => session?session.withManual({kind:'immortal',key},action):recordManualProgress(manualImmortalAbilityHistory,key,action), key.endsWith('Level'));
  }

  function bindManualRealmBreakthrough(id, action) {
    realmBindings.push({id, action});
  }
  function bindRealmButton(id, action) {
    bindPurchaseButton(id, () => session?session.withManual({kind:'realm'},action):recordManualRealmBreakthrough(action));
  }

  // 高级境界能力首次达到对应境界时创建，事件绑定在节点创建后补齐。

    function showActionText(origin,title,message) {
      rawById("action-info-title").textContent=title;
      rawById("action-info-text").textContent=message;
      WIS.UI.Dialog.open(rawById("action-info-dialog"),origin);
    }
    function readActionText(event) {
      const target=event.target;
      const rules=target.closest("#martial-action-rules");
      if(rules){
        event.preventDefault(); // Leave the parent action group open or closed.
        showActionText(rules,"武道行动规则",[
          "凝气用 J ÷ 10k，锻体用战力 ÷ 1k，作为基础投入。",
          "炼心取可用气、体的调和平均值，再除以 5。",
          "神魂先取气 ÷ 10、体 ÷ 10 和心。三项的最小值与调和平均值各占一半。",
          "调和平均更看重较少的资源。任一必需资源为零时无法兑换。",
          "库存越高，继续提升所需的投入越多。达到衰减门槛或资源失衡时，获取会进一步放缓。",
          "免消耗时保留来源资源，仍按原成本和衰减计算可达上限。只补当前余额与上限的差额，花掉后可以再补。",
          "可在设置中开启自动兑换。每 0.1 游戏秒轮流尝试一次付费兑换，再按同一份余额计算已开启的免费修炼。挑战中所有兑换轮流进行，每次最多完成一项。",
          "入账后余额达到 100 万时向下取整。到账为零时不扣费。"
        ].join("\n\n"));
        return;
      }
      const card=target.closest(".action-card");
      if(!card)return;
      const issue=target.closest(".action-error");
      if(issue){
        showActionText(issue,"计算异常",issue.dataset.reason);
        return;
      }
      // Read layout only on demand, never on a quote refresh.
      if(target.closest("[data-source-link],[data-reading]"))return;
      const field=target.closest(".martial-action-preview b, .action-control > small, .purchase-control > small, .purchase-control > span");
      if(!field || (field.scrollWidth<=field.clientWidth && field.scrollHeight<=field.clientHeight))return;
      const title=card.querySelector("h2").firstChild.textContent.trim();
      showActionText(field,title,field.textContent.trim());
    }
    let savingResetAuto=false;
    function renderResetAuto(locked){
      const resetAutoToggle=rawById('cultivation-auto-toggle');
      const close=state.disableAutoOnCultivationReset!==false;
      if(resetAutoToggle.getAttribute('aria-checked')!==String(close))resetAutoToggle.setAttribute('aria-checked',String(close));
      setTextIfChanged(resetAutoToggle,close?'已开启':'已关闭');
      setDisabledIfChanged(resetAutoToggle,locked||savingResetAuto);
      setTextIfChanged(byId('cultivation-auto-help'),close
        ?'关闭被重置体系的自动升级、突破或兑换。其他自动化不变。'
        :'保留各项开关。条件满足后，自动化会继续消耗资源。');
    }
    // Touch browsers may set :active only after deciding the gesture is a tap.
    // Paint the primary contact immediately without taking over capture or clicks.
    function bindPressFeedback() {
      let press;
      const passive={capture:true,passive:true};
      const clear=()=>{
        if(press)press.node.removeAttribute("data-touch-pressed");
        press=null;
      };
      window.addEventListener("pointerdown",e=>{
        clear();
        if(!e.isPrimary||(e.pointerType!=="touch"&&e.pointerType!=="pen"))return;
        const node=e.target?.closest?.("button,summary,[data-reading],[data-ui-link],.app-download-link");
        if(!node||node.disabled||node.getAttribute("aria-disabled")==="true")return;
        press={node,id:e.pointerId,x:e.clientX,y:e.clientY};
        node.setAttribute("data-touch-pressed","");
      },passive);
      window.addEventListener("pointermove",e=>{
        if(press&&e.pointerId===press.id&&Math.hypot(e.clientX-press.x,e.clientY-press.y)>10)clear();
      },passive);
      const end=e=>{if(press?.id===e.pointerId)clear();};
      for(const type of ["pointerup","pointercancel","lostpointercapture"])window.addEventListener(type,end,passive);
      window.addEventListener("blur",clear);
      document.addEventListener("visibilitychange",clear);
      document.addEventListener("wis-dialog-opening",clear);
    }
    function bindEvents() {
      bindPressFeedback();
      const reading=WIS.UI.Reading;
      const goalLink=rawById("next-scale-progress");
      goalLink.addEventListener("click",event=>{
        if(event.defaultPrevented||!runtime.canPresentState())return;
        const goal=nextGoal();
        if(!goal||goal.details)return;
        event.preventDefault();
        reading.jump(goalRoute(goal),goalLink);
      });
      const credit=rawById("online-compensation-balance");
      reading.link(credit,()=>({title:"两倍在线收益",lead:credit.hidden?"额度已用完":credit.textContent,
        rows:["仅在在线进度确认后扣减额度，离线和暂停等待期间保留额度。"],refresh:true}));
      reading.link(rawById("statistics-real-time"),()=>durationReading(false));
      reading.link(rawById("statistics-game-time"),()=>durationReading(false));
      reading.link(rawById("statistics-current-elapsed-time"),()=>durationReading(true));
      initChallengeReading(reading);
      initActionReading(reading);
    if(session)for(const type of ['pointerdown','click','contextmenu'])
      rawById('upgrades-page').addEventListener(type,prepareUpgradeGesture,true);
      reading.link(rawById("cultivation-rules"),{
        title:"选择修行体系",lead:"首次选择一门，达成「体系大成」后可兼修。",
        rows:[...systemChoices.map(({name,intro})=>[name,intro]),
          "体系大成需要达到无限盒子。兼修会改变收益指数，加入前请查看影响。"]
      });
      reading.link(rawById("joint-effect"),()=>({
        title:"兼修对收益的影响",lead:rawById("joint-effect").textContent,
        rows:[jointExample(),"兼修的体系越多，指数越低。不同的大罗胜利可以减轻影响。",
          "停止兼修会保留该体系的进度。重置体系会清空对应的资源、境界、能力与自动化进度。"],
        detailTitle:"指数怎么算",detail:["每多一门，收益指数乘以 0.4 加每种大罗胜利提供的 0.05。","受影响的收益按 (1 + 原值) 的对应次方再减 1 计算，其他修正仍按各自顺序生效。"]
      }));
      reading.link(rawById("exploration-cost"),()=>({
        title:"探寻 · 法力和宝物",lead:rawById("exploration-cost").textContent,
        rows:["每次消耗战力积累探寻量。神识等效果提高有效探寻量，用来结算法力和宝物进度。","天材地宝，有德者居之。"],
        sources:["exploration"],resources:["mana","power"],refresh:true
      }));
      reading.link(rawById("ghost-back-effect"),()=>({title:"鬼背",lead:rawById("ghost-back-effect").textContent,
        rows:[rawById("ghost-back-description").textContent,rawById("ghost-back-state").textContent],resources:["joules","power"]}));
      WIS.UI.Reading.init({
        owner:()=>session?.displayOwner?.() ?? currentPreviewOwner(),
        notice:showNotice,
        adventurer:advPage.summaryReading,mystic:mysticPage.summaryReading,bigNumber:bigNumberPage.summaryReading,
        infinity:infinityPage.pointsReading,balance:balanceValue,readResourceRate,
        location:()=>({page:activePage,tab:actionTab,label:rawById(activePage+"-page")?.querySelector("h1")?.textContent||"原页"}),
        visit(route) {
          switchPage(route.page);
          if(route.page==="actions"&&route.tab)selectActionTab(route.tab);
        }
      });
      WIS.UI.RecoveryCenter?.bind({session,busy:()=>!!importTransaction||!!importSave.pending,
        exportRaw:(text,name,title)=>openSaveExport(text,name,"raw",title),
        rescue:error=>saveRescue.open(error),
        install(text){
          if(!canChangeRecovery())return;
          closeOfflineProgressDialog();
          void importSave({text:async()=>text,fromRecovery:true,preflight:true});
        }
      });
      saveRescue=WIS.UI.SaveRescue.bind({session,foregroundMetrics,getState:()=>runtime.getState(),getStatus:getCatchUpStatus,
        install:text=>{
          if(!canChangeRecovery())return;
          closeOfflineProgressDialog();
          void importSave({text:async()=>text,fromRecovery:true});
        }});
      document.addEventListener("wis-dialog-opening",cancelActiveHolds);
      window.addEventListener("blur",cancelPurchaseQueue);
      document.addEventListener("visibilitychange",()=>{if(document.hidden)cancelPurchaseQueue();});
      window.addEventListener("pointerdown",event=>{
        if (event.isPrimary===false || activeHolds.size) cancelActiveHolds();
      },true);
      rawById("ordinary-actions-panel").addEventListener("click",readActionText);
      rawById("action-info-close").addEventListener("click",()=>WIS.UI.Dialog.close(rawById("action-info-dialog")));
      WIS.UI.Treasures.bindReader(prepareTreasureReading);
      rawById("treasure-list").addEventListener("focusin", event => {
        const card = event.target.closest("article");
        if (card) queueTreasureProgress(card);
      });
      document.addEventListener("toggle", event => {
        const details = event.target;
        if (details.tagName !== "DETAILS") return;
        // The action rows were just laid out with this section already
        // open. The delayed initial toggle is not a second player action.
        // Consume the marker on a close too, so reopening always refreshes.
        if(initialOpenGroups.delete(details)&&details.open)return;
        if (!details.open || !details.closest(".page") || !previewVisible(details)) return;
        if (details.parentElement?.id === "martial-actions") martialPage.invalidateActionQuotes();
        structuralPages.add(activePage);
        dirtyPages.add(activePage);
        runtime.call("renderImmediately", activePage);
      }, true);
    configureBuildControlledUI();
    infinityPage.bind();
    const challengeEmpty = document.createElement("p");
    challengeEmpty.id = "challenge-empty";
    challengeEmpty.textContent = "当前筛选下暂无可见挑战。";
    challengeEmpty.hidden = true;
    rawById("challenge-list").append(challengeEmpty);
    for (const key of actionPanels) rawById(key+"-tab").addEventListener("click", () => selectActionTab(key));
    bigNumberPage.bind();
    xiuzhenPage.bind();
    const practiceOwnerAvailable = () => !document.hidden && !importTransaction && !importSave.pending &&
      context.canPerformSavedAction?.() !== false && (!session || session.active() && !session.isAway() && !session.view()?.importHeld && !session.view()?.frozen);
    const comboAvailable = () => practiceOwnerAvailable() && !offlineCatchUpStatus.locked;
    const localComboOwner = {};
    trainingCombo = WIS.UI.TrainingCombo.bind({
      train: byId("train-button"), practice: byId("training-combo-practice"),
      owner: () => session?.displayOwner() ?? localComboOwner, available: comboAvailable, practiceOwnerAvailable,
      earned: () => hasAchievement("lightningFiveWhip") || session?.view()?.pendingTrainingCombo === true,
      confirmationEnabled: () => state.buttonConfirmationEnabled === true,
      submit(times, owner) {
        if (session) return session.trainingCombo(times, owner);
        WIS.Meta.Achievements.record(runtime.getState(), "lightningFiveWhip");
        saveState(); runtime.call("renderImmediately", activePage); return true;
      },
      failure: error => showNotice(error.message, 6000)
    });
    const blockInteractionDuringCatchUp = (event, awaitingConfirmation = false) => {
      if (event.target?.closest?.("#import-progress-dialog, #recovery-center, [data-open-recovery]")) return;
      // Free practice never settles resources and remains available during a busy action.
      if (event.target?.closest?.("#training-combo-practice")) {
        if (comboAvailable()) return;
        // The dialog may only arm practice. Gesture counting still requires
        // comboAvailable() both on press and release, including on WebView 92.
        if (awaitingConfirmation && offlineCatchUpStatus.recoveryHandoff && practiceOwnerAvailable()) return;
      }
      // Recovery actions bypass ordinary gameplay admission, but must never
      // mutate the session captured by an active import transaction.
      const recoveryControl = event.target?.closest?.("#retry-render, #retry-online-settlement, #skip-online-head, #pause-offline-progress, #retry-offline-progress, #abandon-offline-progress, #convert-offline-progress, #convert-quiet-catch-up, #retry-failed-save, #offline-retry-save");
      if (recoveryControl) {
        if (recoveryControl.matches('#retry-failed-save, #offline-retry-save') && importTransaction?.phase==='release-failed') return;
        if (canChangeRecovery()) return;
        event.preventDefault(); event.stopImmediatePropagation(); return;
      }
      const readOnlyControl = event.target?.closest?.("[data-save-rescue], #rescue-dialog, #open-announcements, #announcements-dialog, .action-info, #action-info-dialog, #button-confirmation-dialog, #boot-status-panel, #save-export-dialog, #app-download-dialog, #dismiss-paused-catch-up, #show-paused-catch-up, #export-save, #export-unsaved-progress, #offline-export-confirmed, #app-download-export, #open-settings, #close-settings, #offline-open-settings");
      if (readOnlyControl) return;
      // Only these presentation settings may drift while settlement owns a
      // candidate. Import owns the entire session, including its preferences.
      if (event.target?.closest?.(".theme-options, #toggle-button-confirmation, #toggle-challenge-confirmation, #toggle-offline-reward-choice")) {
        if (canChangePreferences()) return;
        event.preventDefault(); event.stopImmediatePropagation(); applyTheme(); return;
      }
      const importing = importTransaction !== null;
      const sessionReplacementControl = event.target?.closest?.("#import-save, #import-file, #restore-save-backup, #reset-game");
      // Only another registered purchase can join this session’s purchase queue.
      if (!awaitingConfirmation && canBufferPurchase(event.target?.closest?.("button"))) return;
      // A rejected control must not settle pending time inside an import hold.
      if (!awaitingConfirmation && !importing && !sessionReplacementControl && !event.target?.closest?.("[data-page], [data-cultivation-page], summary") && ["pointerdown", "click", "keydown"].includes(event.type) && event.target?.closest?.("button, input, select, [role='button']") && !beforePlayerAction(!!event.target?.closest?.("#breathing-button, #exploration-button") || WIS.Core.Amount?.enabled()===true && !!event.target?.closest?.("#train-button"))) {
        event.preventDefault(); event.stopImmediatePropagation(); return;
      }
      if(context.canPerformSavedAction?.()===false){
        event.preventDefault();event.stopImmediatePropagation();return;
      }
      // Import/reset replace a session rather than settle its pending gameplay.
      // Their handlers retain the import-owner and confirmation checks.
      if (sessionReplacementControl) {
        if (awaitingConfirmation && importing) { event.preventDefault(); event.stopImmediatePropagation(); }
        return;
      }
      if (event.target?.closest?.("#save-export-dialog, #export-save, #export-unsaved-progress, #app-download-export, #open-settings, #close-settings")) return;
      const deferred=context.isDeferredActionPending?context.isDeferredActionPending():runtime.call('isDeferredActionPending')===true;
      if(deferred&&event.target?.closest?.('[data-page], [data-cultivation-page], #reset-game')){
        runtime.call('cancelDeferredAction','navigation');cancelExplorationPreviewWorks();return;
      }
      if(deferred&&event.target?.closest?.('#open-settings, #close-settings, #close-automation-manager, #export-save, #export-unsaved-progress, #retry-failed-save, #android-app-open, #app-download-close, #app-update-later, #app-download-export'))return;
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
    WIS.UI.Dialog.bindButtonConfirmation({
      enabled: () => state.buttonConfirmationEnabled === true,
      checkAdmission: event => blockInteractionDuringCatchUp(event, true),
      unavailable: () => showNotice("该操作已变化，请重新选择。"),
      captureApproval: (button, event) => trainingCombo.approval(button, event),
      needsConfirmation(button) {
        if(button.closest('[data-open-recovery], #recovery-center, #skip-online-head, [data-save-rescue], #rescue-dialog'))return false;
        if (button.id === "martial-buy-family") return false; // Own confirmation explains the route and exclusions.
        if (button.id === "training-combo-practice") return !trainingCombo.isArmed();
        // Page tabs, filters and detail selectors only change what is displayed.
        if (button.matches('[data-ui-link], [data-science-page], [data-adventurer-page], [data-mystic-page], [data-mystic-origin], [data-cultivation-page], [data-selection-mode=stop], .action-info, [role="tab"], [data-page], [data-system-panel], [data-node], [aria-expanded], [id$="-filter"], #ordinary-upgrades-tab, #infinity-upgrades-tab')) return false;
        const challenge = button.closest("[data-challenge-key]")?.dataset.challengeKey;
        if (challenge) return WIS.Meta.Infinity.isChallengeActive(state, challenge);
        // The offline offer itself is the player's choice, including mixed queues.
        if (button.matches("#convert-offline-progress, #convert-quiet-catch-up")) return false;
        // These operations already explain their consequences and ask for consent.
        if (cultivationManagement.has(button.id) || button.matches("#science-contract, #scatter-rebuild, #reincarnate, #infinity-rebirth, #infinity-respec, #infinity-respec-tempo, #reset-game, #abandon-offline-progress")) return false;
        if (button.closest(".page")) return true;
        if (button.closest("#settings-dialog, #automation-dialog"))
          return !button.matches("#toggle-button-confirmation, #toggle-challenge-confirmation, #toggle-offline-reward-choice, #close-settings, #open-automation-manager, #close-automation-manager");
        return button.matches("[data-confirm-action], #retry-failed-save, #offline-retry-save, #offline-export-confirmed, #export-unsaved-progress, #retry-offline-progress, #pause-offline-progress");
      }
    });
    ["pointerdown", "click", "keydown", "input", "change", "submit"].forEach((eventName) => {
      document.addEventListener(eventName, blockInteractionDuringCatchUp, true);
    });
    document.addEventListener('visibilitychange',()=>{
      if(!document.hidden)return;
      runtime.call('cancelDeferredAction','hidden');cancelExplorationPreviewWorks();
    });
    subscribeCatchUpStatus(status=>handleOfflineCatchUpStatus(status,false));
    navItems.forEach((button) => {
      button.addEventListener("click", () => {
        WIS.UI.Reading.clearReturn();
        if (button.dataset.page === activePage) window.scrollTo(0,0);
        else switchPage(button.dataset.page);
      });
    });
    const trainingAction=manual=>{
      const preview=rawById('conversion-preview');
      if(rejectedTraining){rejectedTraining=null;clearPreviewFailure(preview);}
      if(session)return Scale.train(manual).catch(error=>{
        const failure=error.commandRejected&&WIS.UI.ActionView.trainingFailure(error);
        if(!failure)throw error;
        rejectedTraining={owner:currentPreviewOwner(),details:failure.details};
        setActionFailure(preview.closest('.action-card'),failure.details);
        showNotice(failure.message,6000);
        return false;
      });
      if(!WIS.Core.Amount?.enabled())return train(manual);
      cancelExplorationPreviewWorks();
      const factory=snapshot=>WIS.Power.ScaleLogic.createTrainingActionWork(snapshot,manual,{worker:true});
      return context.requestDeferredAction?context.requestDeferredAction(factory):runtime.call('requestDeferredAction',factory);
    };
    bindHoldButton("train-button", () => trainingAction(true), {
      repeatAction: () => trainingAction(false),cooperative:WIS.Core.Amount?.enabled()===true,
      onPending: () => renderTrainingControl(WIS.UI.ActionView.training({ busy: true, waitingForHistory: offlineCatchUpStatus.historicalOnlinePending })),
      canRepeat: () => hasAchievement("lightningFiveWhip")
    });
    bindPurchaseButton("buy-running", buyRunning, true);
    bindPurchaseButton("buy-rock", buyRock, true);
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
    bindManualImmortalAbility("unlock-spirit-world-ascension", "spiritWorldAscensionUnlocked", () => unlockManaAbility("spiritWorldAscensionUnlocked", IMMORTAL_COSTS.spiritWorldAscension));
    bindManualImmortalAbility("unlock-aura-control", "auraControlUnlocked", () => unlockManaAbility("auraControlUnlocked", IMMORTAL_COSTS.auraControl));
    bindManualImmortalAbility("unlock-equal-heaven-longevity", "equalHeavenLongevityUnlocked", () => unlockManaAbility("equalHeavenLongevityUnlocked", IMMORTAL_COSTS.equalHeavenLongevity));
    bindManualImmortalAbility("unlock-five-elements", "fiveElementsUnlocked", () => unlockManaAbility("fiveElementsUnlocked", IMMORTAL_COSTS.fiveElements));
    bindManualImmortalAbility("unlock-abundant-aura", "abundantAuraUnlocked", () => unlockManaAbility("abundantAuraUnlocked", IMMORTAL_COSTS.abundantAura));
    bindManualImmortalAbility("buy-heavenly-treasure", "heavenlyTreasureLevel", buyHeavenlyTreasure);
    bindManualImmortalAbility("unlock-brahma-demon-art", "brahmaDemonArtUnlocked", () => unlockVoidRefinementAbility("brahmaDemonArtUnlocked", IMMORTAL_COSTS.brahmaDemonArt));
    bindManualImmortalAbility("unlock-true-spirit-transformation", "trueSpiritTransformationLevel", buyTrueSpiritTransformation);
    bindManualImmortalAbility("unlock-silver-tadpole-script", "silverTadpoleScriptUnlocked", () => unlockVoidRefinementAbility("silverTadpoleScriptUnlocked", IMMORTAL_COSTS.silverTadpoleScript));
    bindManualImmortalAbility("unlock-void-refining-to-qi", "voidRefiningToQiUnlocked", () => unlockVoidRefinementAbility("voidRefiningToQiUnlocked", IMMORTAL_COSTS.voidRefiningToQi));
    bindManualImmortalAbility("unlock-immortal-realm-divine", "immortalRealmDivineAbilityUnlocked", () => unlockVoidRefinementAbility("immortalRealmDivineAbilityUnlocked", IMMORTAL_COSTS.immortalRealmDivineAbility));
    bindManualImmortalAbility("unlock-spirit-refining-art", "spiritRefiningArtUnlocked", () => unlockVoidRefinementAbility("spiritRefiningArtUnlocked", IMMORTAL_COSTS.spiritRefiningArt));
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
    byId("toggle-innate-deficiency").addEventListener("click", () => {
      if (state.activeChallenge === "innateDeficiency") exitChallenge("innateDeficiency");
      else startChallenge("innateDeficiency");
    });
    byId("toggle-powerless").addEventListener("click", () => {
      if (state.activeChallenge === "powerless") exitChallenge("powerless");
      else startChallenge("powerless");
    });
    byId("toggle-longevity").addEventListener("click", () => {
      if (state.activeChallenge === "longevity") exitChallenge("longevity");
      else startChallenge("longevity");
    });
    byId("toggle-five-misfortunes").addEventListener("click", () => {
      if (state.activeChallenge === "fiveMisfortunes") exitChallenge("fiveMisfortunes");
      else startChallenge("fiveMisfortunes");
    });
    byId("toggle-complete-realm").addEventListener("click", () => {
      if (state.activeChallenge === "completeRealm") exitChallenge("completeRealm");
      else startChallenge("completeRealm");
    });
    byId("toggle-moonless").addEventListener("click", () => {
      if (state.activeChallenge === "moonless") exitChallenge("moonless");
      else startChallenge("moonless");
    });
    byId("toggle-planet-suppression").addEventListener("click", () => {
      if (state.activeChallenge === "planetSuppression") exitChallenge("planetSuppression");
      else startChallenge("planetSuppression");
    });
    ["severEvilCorpse", "severGoodCorpse", "severSelfCorpse"].forEach((challengeKey) => {
      const idPrefix = challengeKey === "severEvilCorpse" ? "sever-evil-corpse" : challengeKey === "severGoodCorpse" ? "sever-good-corpse" : "sever-self-corpse";
      byId(`toggle-${idPrefix}`).addEventListener("click", () => {
        if (state.activeChallenge === challengeKey) exitChallenge(challengeKey);
        else startChallenge(challengeKey);
      });
    });
    byId("toggle-qi-refining-hundred-thousand-years").addEventListener("click", () => {
      if (state.activeChallenge === "qiRefiningHundredThousandYears") exitChallenge("qiRefiningHundredThousandYears");
      else startChallenge("qiRefiningHundredThousandYears");
    });
    byId("toggle-solar-power").addEventListener("click", () => {
      if (state.activeChallenge === "solarPower") exitChallenge("solarPower");
      else startChallenge("solarPower");
    });
    byId("toggle-galaxy").addEventListener("click", () => {
      if (state.activeChallenge === "galaxy") exitChallenge("galaxy");
      else startChallenge("galaxy");
    });
    byId("toggle-black-hole").addEventListener("click", () => {
      if (state.activeChallenge === "blackHole") exitChallenge("blackHole");
      else startChallenge("blackHole");
    });
    const cultivationControls=document.createElement('section');cultivationControls.id='cultivation-management';cultivationControls.className='infinity-details';cultivationControls.hidden=true;
    cultivationControls.innerHTML='<h3>体系管理</h3><p>重置会清空本体系的资源、境界、能力和自动化进度。切换时两个体系都会重置。J、战力、大数、宝物、成就、挑战奖励、历史统计和永久奖励保留。</p><div class="reset-auto-row"><span id="cultivation-auto-label">重置或切换后关闭自动化</span><button id="cultivation-auto-toggle" type="button" class="secondary-button settings-toggle" role="switch" aria-labelledby="cultivation-auto-label" aria-describedby="cultivation-auto-help" aria-checked="true">已开启</button></div><p id="cultivation-auto-help"></p><button type="button" id="cultivation-reset">重置当前体系</button> <button type="button" id="cultivation-switch-immortal">切换到仙道</button> <button type="button" id="cultivation-switch-martial">切换到武道</button> <button type="button" id="cultivation-switch-science">切换到科幻</button> <button type="button" id="cultivation-switch-adventurer">切换到职业者</button> <button type="button" id="cultivation-switch-mystic">切换到神秘学</button>';
    rawById('cultivation-choices').after(cultivationControls);
    const resetAutoToggle=rawById('cultivation-auto-toggle');
    resetAutoToggle.addEventListener('click',async()=>{
      if(savingResetAuto||!canChangePreferences()||getCatchUpStatus().locked)return;
      savingResetAuto=true;
      renderResetAuto(false);
      try{await savePreference('disableAutoOnCultivationReset',state.disableAutoOnCultivationReset===false);}
      finally{
        savingResetAuto=false;
        renderResetAuto(getCatchUpStatus().locked);
        runtime.call("renderImmediately","cultivation");
      }
    });
    rawById("system-tools").addEventListener("toggle", () => {
      if (activePage === "cultivation" && rawById("system-tools").open) runtime.call("renderImmediately","cultivation");
    });
    for(const [id,target] of cultivationManagement)rawById(id).addEventListener('click',()=>{
      const resetSystem=target===null ? cultivationResetTarget() : null;
      const I=actionFacade('infinity',WIS.Meta.Infinity);if(savingResetAuto||getCatchUpStatus().locked||I.cultivationActionStatus(state,target,resetSystem)!=='ready')return;
      const name=resetSystemName(target),resetTarget=resetSystemName(resetSystem);
      const disableAuto=state.disableAutoOnCultivationReset!==false;
      const switches=disableAuto?'被重置体系的自动化开关将关闭。':'保留现有自动化开关，条件满足后将继续消耗资源。';
      const affectedSystem=target??resetSystem??state.cultivation.active;
      const bonus=affectedSystem==='immortal'?WIS.Core.Reset.mahayanaNotice(state,true):'';
      if(!window.confirm((target?'重置两个体系并切换到'+name:'重置'+resetTarget+'进度')+'？资源、境界、能力及自动化进度将清空。'+switches+'共享进度、历史、永久奖励及宝物资格保留。'+bonus))return;
      runtime.call('cancelDeferredAction','cultivation-reset');cancelExplorationHold();cancelExplorationPreviewWorks();
      performSavedAction(()=>I.changeCultivation(state,target,disableAuto,resetSystem),()=>{resetCultivationPage();structuralPages.add('cultivation');markCostGroupsDirty();showNotice(target?'已切换到'+name:resetTarget+'进度已重置');});
    });
    systemPanelButtons.forEach(button => button.addEventListener("click", () => showSystemPanel(button.dataset.systemPanel)));
    document.querySelectorAll("[data-cultivation]").forEach((button) => {
      button.addEventListener("click", () => {
        if (button.dataset.selectionMode === "stop" && !window.confirm("停止兼修"+button.dataset.cultivation+"？已获得的进度将保留。")) return;
        const choose = () => chooseCultivation(button.dataset.cultivation,button.dataset.selectionMode);
        if (session) return performSavedAction(choose,resetCultivationPage);
        choose();
        context.completePlayerAction();
      });
    });
    document.querySelectorAll("[data-cultivation-page]").forEach((button) => {
      button.addEventListener("click", () => switchCultivationPage(button.dataset.cultivationPage));
    });
    byId("exit-hidden-challenge").addEventListener("click", () => exitChallenge(state.activeChallenge));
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
      if (importTransaction?.phase === "reloading") return;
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
        capture: () => session ? session.exportSave({compact:true}) : WIS.Core.Save.storageText(captureExportText()),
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
      window.addEventListener('wis-memory-pressure',clearPresentationCaches);
      void WIS.UI.NativePlatform.install({
        notice: safeOperationNotice, onExitFailed:()=>session?.resumeAfterExitFailure(), saveBeforeLeaving: async()=>{
          if(!session)return saveBeforeLeaving();
          if(importTransaction)return false;
          try{const saved=await saveState({closing:true});return saved===true&&!WIS.Core.Save.status().unsaved;}
          catch(error){WIS.Core.Save.noteFailure(error);return false;}
        },
        onAppState: active => { if (!active) { cancelActiveHolds(); cancelExplorationPreviewWorks(); } context.onNativeAppState?.(active); nativeActive = active; if (active) void nativeBackup?.check(); },
        closeSurface: () => {
          const dialogs = Array.from(document.querySelectorAll("dialog[open]"));
          const dialog = WIS.UI.Dialog.top() || document.activeElement?.closest?.("dialog[open]") || dialogs[dialogs.length - 1];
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
    let importInput = byId("import-file");
    function bindSettingsSwitch(id, key) {
      const button = byId(id);
      const renderSwitch = () => {
        const enabled = state[key] === true;
        button.setAttribute("aria-checked", String(enabled));
        button.textContent = enabled ? "已开启" : "已关闭";
      };
      button.addEventListener("click", async () => {
        if (!canChangePreferences() || button.disabled) return;
        button.disabled = true;
        try {
          await savePreference(key, state[key] !== true);
        } finally {
          button.disabled = false;
          renderSwitch();
        }
      });
      return renderSwitch;
    }
    const renderButtonConfirmation = bindSettingsSwitch("toggle-button-confirmation", "buttonConfirmationEnabled");
    const renderChallengeConfirmation = bindSettingsSwitch("toggle-challenge-confirmation", "challengeConfirmationEnabled");
    const renderOfflineChoice = bindSettingsSwitch("toggle-offline-reward-choice", "askOfflineReward");
    settingsDialog.addEventListener("close", () => {
      const before = settingsPosition;
      settingsPosition = null;
      if (!before || before.key !== scrollKey()) return;
      requestAnimationFrame(() => {
        if (!settingsDialog.open && !document.querySelector("dialog[open]") && before.key === scrollKey())
          window.scrollTo(0, before.y);
      });
    });
    const openSettings = () => {
      settingsPosition = { key:scrollKey(), y:window.scrollY };
      renderButtonConfirmation();
      renderChallengeConfirmation();
      renderOfflineChoice();
      renderSettlementStatus();
      WIS.UI.Dialog.open(settingsDialog);
    };
    document.documentElement.classList.toggle("tap-overlay", /-tap(?:-|$)/i.test(window.WIS_BUILD?.id || ""));
    for(const id of ["game-version","mobile-game-version"]) setTextIfChanged(byId(id), `v${GAME_VERSION}`);
    syncNavigationLayout();
    const bar = document.querySelector(".game-bar");
    // The first observer notification arrives after layout and before paint.
    // Reading offsetHeight here would force the entire page to lay out twice.
    let measuredBar = null;
    const measureBar = entries => {
      const size=entries?.[0]?.borderBoxSize?.[0]?.blockSize;
      const height=Number.isFinite(size)?Math.round(size):bar.offsetHeight;
      if (measuredBar === height) return;
      const initial = measuredBar === null;
      measuredBar = height;
      const apply = () => {
        if (measuredBar === height) document.documentElement.style.setProperty("--bar-height",height+"px");
      };
      // The very first observation is inside layout of the startup shell.
      // Avoid a second style pass over the entire UI in that same frame.
      if (initial && entries?.length && !document.hidden && window.requestAnimationFrame) window.requestAnimationFrame(apply);
      else apply();
    };
    observeTokenRateHeight();
    if (window.ResizeObserver) new ResizeObserver(measureBar).observe(bar,{box:"border-box"});
    else {measureBar();window.addEventListener("resize",measureBar);}

    compactResources?.addEventListener("change", () => {
      syncNavigationLayout();
      markPagesDirty(activePage);
    });
    byId("dismiss-contract-report")?.addEventListener("click",()=>{
      const science=WIS.Cultivation.Science,receipt=science.get(state)?.offlineSettlement;
      if(!receipt)return;
      performSavedAction(()=>actionFacade("science",science).perform(state,"dismissSettlement",receipt.stamp),
        ()=>renderContractReport(science.get(state)?.offlineSettlement));
    });
    byId("contract-effect")?.addEventListener("toggle",event=>{
      if(event.currentTarget.open)runtime.call("renderImmediately",activePage);
    });
    byId("toggle-resource-panel").addEventListener("click", () => {
      if(compactResources?.matches)phoneExpanded=!phoneExpanded;
      else desktopExpanded=!desktopExpanded;
      syncResourceMode();
      runtime.call("renderImmediately",activePage);
    });
    const announcements=byId("announcements-dialog");
    const entries=announcements.querySelectorAll("details");
    for(const entry of entries)entry.addEventListener("toggle",()=>{
      if(entry.open)for(const other of entries)if(other!==entry)other.open=false;
    });
    byId("open-announcements").addEventListener("click",()=>{
      for(const entry of entries)entry.open=false;
      WIS.UI.Dialog.open(announcements);
      announcements.querySelector(".announcement-list").scrollTop=0;
    });
    byId("close-announcements").addEventListener("click",()=>WIS.UI.Dialog.close(announcements));
    byId("open-settings").addEventListener("click", openSettings);
    byId("offline-open-settings").addEventListener("click", openSettings);
    async function changeRecovery(button, action) {
      if (changingRecovery || offlineAbandonPending || !canChangeRecovery()) return;
      changingRecovery = true;
      button.disabled = true;
      try {
        await action();
      } catch (error) {
        // Session commands already report the error to Save and the notice area.
        if (!session) safeOperationNotice("结算操作失败：" + (error?.message || error));
      } finally {
        changingRecovery = false;
        button.disabled = false;
        handleOfflineCatchUpStatus(getCatchUpStatus(), true);
      }
    }
    rawById('skip-online-head')?.addEventListener('click',event=>changeRecovery(event.currentTarget,async()=>{
      const s=getCatchUpStatus(),preview=s.skipOnline;
      if(!preview||!window.confirm('仅放弃当前异常在线片段 '+preview.clock+' 秒（游戏时间 '+preview.game+' 秒）？这段收益无法恢复。其余 '+Number((preview.remaining-preview.clock).toFixed(6))+' 秒仍按原顺序结算，不增加双倍额度。'))return;
      const accepted=await context.skipOnlineHead(preview);
      if(!accepted)safeOperationNotice('当前进度已变化或暂不可跳过，请检查剩余时间。');
      else safeOperationNotice('已跳过异常在线片段，其他进度保留。');
    }));
    const settleButton = byId("settle-offline-progress");
    settleButton.addEventListener("click", async () => {
      const status=getCatchUpStatus();
      if (settleButton.disabled || offlineAbandonPending || !awaitingOfflineChoice(status) || !recoveryOwnerAvailable(status)) return;
      // Start can resolve only after the whole run. Keep pause available while it runs.
      settleButton.disabled = true;
      try { await startPresentedRecovery(); }
      finally { settleButton.disabled = false; }
    });
    byId("pause-offline-progress").addEventListener("click", event =>
      changeRecovery(event.currentTarget, () => context.pauseCatchUpByPlayer()));
    for (const id of ["convert-offline-progress", "convert-quiet-catch-up"]) byId(id).addEventListener("click", async () => {
      const status=getCatchUpStatus();
      if (!canChangeRecovery() || offlineAbandonPending ||
          (awaitingOfflineChoice(status) && (settleButton.disabled || !recoveryOwnerAvailable(status)))) return;
      if (!(status.convertibleClockSeconds>0) || status.protectedBatchRetry) return;
      offlineAbandonPending = true;
      try {
        const result = await context.convertOfflineToCompensation();
        if (result.converted) {
          closeOfflineProgressDialog();
          const loss=result.discardedClockSeconds>0?"已放弃本次在线积压。":"";
          showNotice(loss+"已保留已结算收益，新增 "+formatElapsedTime(result.clockSeconds)+" 双倍在线收益额度。",6000);
        } else if (!result?.error) showNotice('暂时无法转换，请检查恢复状态。剩余时间已保留。',6000);
        else if (result.error) showNotice(`转换失败，原时间与额度已保留：${result.error}`, 6000);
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
    document.addEventListener("close", resumeNotices, true);
    document.addEventListener("visibilitychange", resumeNotices);
    offlineProgressDialog.addEventListener("cancel", (event) => {
      if (getCatchUpStatus().phase === 'paused') return;
      event.preventDefault();
    });
    byId('dismiss-paused-catch-up').addEventListener('click', () => closeOfflineProgressDialog());
    byId('show-paused-catch-up').addEventListener('click', () => openOfflineProgressDialog());
    rawById("retry-online-settlement")?.addEventListener("click", async event => {
      const button = event.currentTarget;
      if (button.disabled || !canChangeRecovery()) return;
      button.disabled = true;
      try {
        const result = await WIS.Game.retryOnlineSettlement();
        if ((result === false || result?.value === false) && WIS.Game.getSettlementStatus()?.stopped)
          safeOperationNotice("当前无法重试，请等待其他操作完成。");
      } catch (error) {
        safeOperationNotice("在线结算重试失败：" + (error?.message || error));
      } finally {
        button.disabled = false;
        renderSettlementStatus();
      }
    });
    byId("retry-offline-progress").addEventListener("click", event =>
      changeRecovery(event.currentTarget, async()=>{
        const preview=offlineCatchUpStatus.retrySkip;
        const receipt=await (preview?retryCatchUp(preview):retryCatchUp());
        const report=receipt?.value??receipt;
        if(typeof report==='string'&&report.startsWith('已跳过'))safeOperationNotice(report);
      }));
    byId("abandon-offline-progress").addEventListener("click", () => {
      void abandonOfflineProgress();
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && getCatchUpStatus().phase === 'completed') refreshRecoveryStatus();
    });
    // Submit one toggle at a time. Re-read the last acknowledged value even
    // for two taps on the same button. Never replay clicks into an imported slot.
    let automationQueue=null,automationRequest=0;
    byId("automation-groups").addEventListener("click", (event) => {
      const button = event.target.closest("button[data-automation-id]");
      if (button) queueAutomationToggle(button.dataset.automationId);
    });
    byId("martial-progress").addEventListener("click", event => {
      if (event.target.closest("#martial-ability-automation")) queueAutomationToggle("martial-abilities");
    });
    function queueAutomationToggle(id) {
      const definition = AUTOMATION_BY_ID.get(id);
      if (!definition?.setEnabled || !definition.isUnlocked() || definition.isDisabled?.()) return;
      const owner=session?.displayOwner?.();
      const previous=automationQueue,request=++automationRequest;
      let release;
      const pending=automationQueue=new Promise(resolve=>{release=resolve;});
      const status=rawById("automation-pending");
      if(status)status.hidden=false;
      function acknowledged(){
        if(automationQueue===pending){
          automationQueue=null;
          if(status)status.hidden=true;
        }
        release();
      }
      async function toggle(){
        if(owner!==session?.displayOwner?.())return;
        if(!definition.isUnlocked()||definition.isDisabled?.()){
          showNotice("当前无法更改自动化，请等待结算完成后重试。",4500);
          return;
        }
        const enabled=!definition.isEnabled();
        const saved=await definition.setEnabled(enabled,acknowledged);
        if(owner!==session?.displayOwner?.())return;
        renderAutomationManager(true);
        if (id === "martial-abilities" && activePage === "cultivation") martialPage.renderCultivation();
        // Acknowledgement releases the queue before the mirror finishes.
        // An older save must not replace a newer rejection with a success.
        if(request===automationRequest&&saved&&definition.isEnabled()===enabled)
          showNotice(definition.name+"已"+(enabled?"开启":"关闭"));
      }
      (previous?previous.then(toggle):toggle())
        .catch(()=>showNotice("自动化设置未确认，请检查开关状态。",4500))
        .finally(acknowledged);
    }
    document.querySelectorAll('input[name="theme"]').forEach((input) => {
      input.addEventListener("change", async () => {
        if (!canChangePreferences()) { applyTheme(); return; }
        await savePreference('theme',input.value==='dark'?'dark':'light');
        applyTheme();
      });
    });
    byId("export-save").addEventListener("click", exportSave);
    byId("save-export-close").addEventListener("click", () => WIS.UI.Dialog.close(byId("save-export-dialog")));
    byId("save-export-dialog").addEventListener("close", releaseExportSnapshot);
    byId("save-export-file").addEventListener("click", () => void performSaveExport("file"));
    byId("save-export-packed").addEventListener("click", () => void performSaveExport("packed"));
    byId("save-export-progress").addEventListener("click", () => void performSaveExport("progress"));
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
    let retryingSave=false;
    const retrySave=async () => {
      if(retryingSave)return;
      if(importTransaction?.phase==="release-failed"){rollbackUIImportTransaction(importTransaction,"import-picker-retry");return;}
      if (!canChangeRecovery()) return;
      retryingSave=true;
      try {
        await saveState();
        handleOfflineCatchUpStatus(getCatchUpStatus(),true);
      } catch (error) { WIS.Core.Save.noteFailure(error); }
      finally { retryingSave=false;renderSaveStatus(); }
    };
    for (const id of ["retry-failed-save","offline-retry-save"])
      byId(id).addEventListener("click",retrySave);
    for (const id of ["export-unsaved-progress","offline-export-confirmed"])
      byId(id).addEventListener("click",()=>exportSave({confirmedOnly:true}));
    byId("restore-save-backup").addEventListener("click", () => {
      if (importTransaction || importSave.pending) { showNotice("正在导入，请等待当前操作完成。"); return; }
      let text;
      try { text=localStorage.getItem(WIS.Core.Save.backupKey()); }
      catch(error) { WIS.Core.Save.diagnose("restore",error);saveRescue.open(error);return; }
      if (!text) { showNotice("还没有导入前备份。"); return; }
      void importSave({ text: async () => text, preserveBackup: true });
    });
    const beginImportSelection = () => {
      cancelActiveHolds();
      if (importSave.pending || importTransaction) {
        showNotice("正在导入，请等待当前操作完成。");
        return;
      }
      const transaction = beginUIImportTransaction("picking");
      if (!transaction) {
        showNotice("无法开始导入：当前会话无法进入安全冻结状态。", 4000);
        return;
      }
      const picker=importInput;
      transaction.retirePicker=()=>{
        if (picker!==importInput) return;
        window.clearTimeout(importPickerReturnTimer);importPickerReturnTimer=null;
        importPickerAway=false;
        // Late events keep targeting the detached input. Never reinterpret
        // them as a selection made for a new transaction.
        importInput=picker.cloneNode(false);
        picker.replaceWith(importInput);
        bindPicker(importInput);
      };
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
    function bindPicker(input) {
      input.addEventListener("change", () => {
        if(input!==importInput||importTransaction&&importTransaction.phase!=="picking")return;
        const [file] = input.files;
        if (file) {
          window.clearTimeout(importPickerReturnTimer); importPickerReturnTimer = null;
          importPickerAway = false;
          if (importTransaction) {
            importTransaction.phase = "reading";
            importTransaction.retirePicker?.();
          }
          traceImportLifecycle("file-change", { token: importTransaction?.token || null, name: file.name || "" });
          void importSave(file);
        } else if (importTransaction?.phase === "picking") {
          if (rollbackUIImportTransaction(importTransaction, "import-picker-empty") && !session)
            showNotice("已取消导入，原进度已恢复。", 1800);
        }
        input.value = "";
      });
      input.addEventListener("cancel", () => {
        if(input!==importInput)return;
        if (importTransaction?.phase !== "picking") return;
        window.clearTimeout(importPickerReturnTimer); importPickerReturnTimer = null;
        importPickerAway = false;
        if (rollbackUIImportTransaction(importTransaction, "import-picker-cancel") && !session)
          showNotice("已取消导入，原进度已恢复。", 1800);
      });
    }
    bindPicker(importInput);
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



    }

    function resetCultivationPage() {
      cancelPanelScroll();
      clearTokenRateHeight();
      markExplorationPreviewDirty();
      activeCultivationPage = "realms";
      dirtyPages.add("cultivation");
    }
    function effectiveDevSpeed() { return 1; }

    return Object.freeze({
      requestExplorationPreviewRefresh,
      onFirstOnlineSettlement: () => appDistribution?.afterOnlineSettlement(),
      render, wantsBalanceWindow, refreshBalanceWindow, refreshTrainingControl, renderResourceDebugPanel, renderAchievements, renderChallenges, renderCultivationPage,
      ensureAchievementCards, applyTheme, switchPage, switchCultivationPage,
      showNotice, showAchievementNotice, syncChallengeNotices, cancelActiveHolds, resetAchievementPresentation, showScaleNotice, bindEvents,
      resetCultivationPage, refreshRecoveryStatus, effectiveDevSpeed, getDebugSpeedMultiplier: effectiveDevSpeed,
      ensureAdvancedRealmAbilityGroups,
      clearPresentationCaches, markGlobalDirty, markCurrentPageDirty, markPagesDirty,
      markCostGroupsDirty, markAchievementsDirty
    });
  }

  WIS.UI.App = Object.freeze({ scaleUpgradePreviewText, create, advancedRealmAbilityIndexesForLevel, globalRateText, createRelativeGrowthHintCache });
}(window.WIS));
