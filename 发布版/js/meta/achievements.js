(function defineAchievementMeta(WIS) {
  "use strict";


  const runtime = WIS.Core.Runtime;
  const state = runtime.state;
  const SCALE_THRESHOLDS = WIS.Core.Config.scales;
  const { gte } = WIS.Core.BigNum;
  const { challengeCompletionCount, reachedPowerMilestone } = WIS.Power.ScaleLogic;
  const format = (...args) => runtime.call("format", ...args);
  const showAchievementNotice = (...args) => runtime.call("showAchievementNotice", ...args);
  const RAPID_TRAINING_CLICK_TARGET = 5;
  const RAPID_TRAINING_CLICK_WINDOW_MS = 2000;
  function isTrainingCombo(times) {
    return Array.isArray(times) && times.length === RAPID_TRAINING_CLICK_TARGET &&
      times.every((t, i) => Number.isFinite(t) && t >= 0 && (i === 0 || t >= times[i - 1])) &&
      times[times.length - 1] - times[0] <= RAPID_TRAINING_CLICK_WINDOW_MS;
  }

  // The shared N balance and the general Universe achievement do not say
  // which path reached this stage. Keep counting after resets and pauses.
  function adventurerUniverse(s) {
    const a=s.meta.achievements||{};
    return a.adv19===true || a.adv20===true || a.adv21===true || s.cultivation?.systems?.adventurer?.god>0;
  }
  function mysticUniverse(s) {
    return s.meta.achievements?.mys7===true||s.cultivation?.systems?.mystic?.h?.world>0;
  }
  function proficiencyMask(s) {
    const a=s.meta.achievements||{}, systems=s.cultivation?.systems;
    const realm=systems?.immortal?.xiuzhen;
    return (realm && WIS.Cultivation.Xiuzhen.lifetimeRealmLevel(realm)>=7 ? 1 : 0)
      | (a.martialSingleUniverse===true || systems?.martial?.abilities?.fiveRealms>0 ||
          systems?.martial?.history?.unlockedAbilities?.fiveRealms===true ? 2 : 0)
      | (a.sci14===true || systems?.science?.universe>0 ? 4 : 0)
      | (adventurerUniverse(s) ? 8 : 0) | (mysticUniverse(s) ? 16 : 0);
  }
  function singleUniverseCount(s) {
    const mask=proficiencyMask(s);
    return (mask&1)+((mask>>1)&1)+((mask>>2)&1)+((mask>>3)&1)+(mask>>4);
  }
  function proficiencyNames(s) {
    const mask=proficiencyMask(s);
    return ['仙道','武道','科幻','职业者','神秘学'].filter((name,i)=>mask&(1<<i));
  }

  function treeProficiencyMultiplier(s) {
    const paths = singleUniverseCount(s);
    // 1.2 per path. Divide once so three paths also display as 1.728.
    return 6**paths / 5**paths;
  }

  function restoreSystemProficiency(s) {
    const flags=s.meta.achievements;
    const missingUniverse=!flags.universe && (adventurerUniverse(s)||mysticUniverse(s));
    if(!missingUniverse && (flags.systemProficiency||!singleUniverseCount(s)))return;
    if(missingUniverse)flags.universe=true;
    // Match the sparse save codec's canonical order on the very first load.
    flags.systemProficiency=true;
    s.meta.achievements=Object.fromEntries(Object.keys(flags).sort().map(key=>[key,flags[key]]));
  }

  function beyondFractalReward() {
    return `当前超分形速度倍率：×${format(WIS.Meta.BigNumbers.fractalMultiplier(WIS.Meta.BigNumbers.amount(state, 4), state.meta.bigNumbers?.beyondFractal === true), 4)}`;
  }

  function threeDeficienciesCompleted() {
    return ["innateDeficiency", "powerless", "longevity"].every((key) => challengeCompletionCount(key) >= 1);
  }

  function allFortuneChallengesCompleted() {
    return ["innateDeficiency", "powerless", "longevity", "fiveMisfortunes"].every((key) => challengeCompletionCount(key) >= 3);
  }

  function achievementsUnlocked() {
    return Object.keys(state.unlockedAchievements).length > 0;
  }

  function upgradesUnlocked() {
    return hasAchievement("powerOne") || state.meta.infinity.upgradesUnlocked;
  }

  function cultivationUnlocked() {
    return hasAchievement("scale2");
  }

  function treasuresUnlocked() {
    return hasAchievement("scale3");
  }

  function challengesUnlocked() {
    if (hasAchievement('martialSingleUniverse') && WIS.Core.Registries.isCultivationActive(state,'martial')) return true;
    return hasAchievement("scale4") || hasAchievement("dualCultivation") || WIS.Core.Registries.isCultivationActive(state,"martial") &&
      ["stealHeaven", "innerHarmony", "innate", "shenJin", "dragonTransform", "immortalPlatform", "emperorTribulation", "shatterVoid"].some(key=>state.meta.martialQualifications?.[key] === true ||
        (WIS.Cultivation.Martial.get(state).abilities[key] || 0)>0);
  }

  function statisticsUnlocked() {
    return hasAchievement("trainingUp");
  }

  function hasAchievement(key) {
    return WIS.Meta.Achievements.has(state, key);
  }

  function recorded(earned, key) {
    return earned?.[key] === true;
  }

  function greatHeavenlyVenerableMultiplier(current) {
    if(WIS.Core.Amount?.enabled())return WIS.Meta.Achievements.has(current,'greatHeavenlyVenerable')?WIS.Core.AmountFormulas.power(WIS.Core.Amount.add(1,WIS.Meta.Treasures.quantity(current,'originImprint')),.5):WIS.Core.BigNum.ONE;
    return WIS.Meta.Achievements.has(current, "greatHeavenlyVenerable")
      ? WIS.Core.BigNum.pow(WIS.Core.BigNum.add(1, WIS.Meta.Treasures.count(current,"originImprint")), .5)
      : WIS.Core.BigNum.ONE;
  }
  function ordinaryTreasureRequirementDivisor(current) {
    return WIS.Core.Effects.memoFrozen('ordinaryTreasureRequirementDivisor',()=>{
      const B=WIS.Core.BigNum;
      if(!WIS.Meta.Achievements.has(current,'universe'))return B.ONE;
      const log=WIS.Core.Amount?.enabled()
        ? WIS.Core.AmountFormulas.logOnePlusRatio(WIS.Meta.Treasures.quantity(current,'cosmicWill'))
        : B.log10(B.add(1,WIS.Meta.Treasures.count(current,'cosmicWill')));
      return B.pow(B.add(1,log),.5);
    },current);
  }
  function multiverseAchievementMultiplier(current,key) {
    return WIS.Meta.Achievements.has(current,key)
      ? WIS.Core.BigNum.max(1,WIS.Meta.HighMultiverse.orderValue(WIS.Meta.HighMultiverse.currentOrder(current))) : WIS.Core.BigNum.ONE;
  }
  function otherShoreMultiplier(current) {
    const B=WIS.Core.BigNum;
    if(!WIS.Meta.Achievements.has(current,'martialOtherShore'))return B.ONE;
    const U=WIS.Meta.UniverseCoefficients,key='multiverseCoefficient';
    const h=WIS.Core.Amount?.enabled()?WIS.Core.AmountFormulas.logOnePlusRatio(U.quantity(current,key)):B.log10(B.add(1,U.amount(current,key)));
    return B.add(1,B.mul(.2,h));
  }
  function infiniteBoxExponent(current) {
    const B = WIS.Core.BigNum, X = WIS.Cultivation.Xiuzhen;
    // An existing tenth-step save qualifies before its first achievement commit.
    if (!WIS.Meta.Achievements.has(current, "infiniteBox") && !X.reachedInfiniteBox(current)) return B.ONE;
    const key = "infiniteBoxCoefficient";
    const logStock = WIS.Core.Amount?.enabled()
      ? WIS.Core.AmountFormulas.logOnePlusRatio(X.quantity(current, key))
      : B.log10(B.add(1, X.amount(current, key)));
    return B.add(1, B.div(logStock, B.add(2, logStock)));
  }

  function applyInfiniteBoxReward(rate, exponent) {
    const B = WIS.Core.BigNum;
    return B.eq(exponent, 1) || B.eq(rate, 0)
      ? rate : WIS.Core.AmountFormulas.powerOnePlusMinusOne(rate, exponent);
  }

  // Cache only definitions and their order. All callbacks read the current
  // runtime owner, including when a quote temporarily selects another state.
  function buildAchievementCatalog() {
    const definitions = [
      { key:"systemProficiency", name:"体系精通", description:"任一体系首次抵达单体宇宙量级。",
        reward:() => { const paths = singleUniverseCount(state); return `每个体系首次抵达单体后，分形 1～5 产量 ×4、超分形 G 进度 ×2、树构造点获取 ×3、TREE 超构造进度 ×1.2。当前 ${paths} 个体系，合计 ×${4**paths}、×${2**paths}、×${3**paths}、×${treeProficiencyMultiplier(state)}。`; },
        check: () => singleUniverseCount(state)>0 },
      { key:"infiniteMultiverse", name:"无限多元", description:"抵达N³。", reward:() => '无限点数获取×当前N的阶位；当前 ×'+format(multiverseAchievementMultiplier(state,"infiniteMultiverse"),2), check: () => BigInt(WIS.Meta.HighMultiverse.highest(state).order)>=3n },
      { key:"silverSea", name:"银海", description:"抵达N^99。", reward:"当前达到单体宇宙且TREE≥3时，每秒自动获得当前无限转生收益的1%。", check: () => BigInt(WIS.Meta.HighMultiverse.highest(state).order)>=99n },
      { key:"dualCultivation", name:"兼修", description:"同时修行两个体系。", reward:"解锁无限挑战·大罗兼修。", check: () => !!state.cultivation.additional?.length },
      { key:"systemMastery", name:"体系大成", description:"抵达无限盒子量级。", reward:"可同时修行多个体系。每多修一个体系，资源收益的指数乘以基础值 0.4，可通过大罗兼修提升。无限点数豁免。", check: () => hasAchievement("infiniteBox") || WIS.Cultivation.Xiuzhen.reachedInfiniteBox(state) },
      { key:"infiniteBox", name:"无限盒子", description:"抵达无限盒子量级。",
        reward:() => `根据当前 N^N 库存提升 N、N²、N^k 获取指数。当前 ^${format(infiniteBoxExponent(state),4)}`,
        check: () => WIS.Cultivation.Xiuzhen.reachedInfiniteBox(state) },
      { key:"thickEarth", system:"仙道", name:"厚土", description:"抵达仙道·修真道·第九步。", reward:() => '本源自然奖励数量×当前N的阶位，与道源叠加；当前 ×'+format(multiverseAchievementMultiplier(state,"thickEarth"),2), check: () => (WIS.Cultivation.Xiuzhen.get(state).highestRealm||0)>=16 },
      {key:'martialMiddleEra',system:'武道',name:'中武时代',description:'选择武道时，本轮量级达到爆城。',reward:'解锁金古黄梁强化·风、云、龙元、凤元、浑天宝鉴十式、国术—人仙的穴窍至粉碎真空五项能力及武道宝物烙印·天晶'},
      {key:'martialWindCloud',system:'武道',name:'风云',description:'同时学会风和云。',reward:'解锁武道宝物烙印·摩珂无量'},
      {key:'martialHighEra',system:'武道',name:'高武时代',description:'选择武道时，本轮量级达到爆星。',reward:'解锁武道能力自动升级，仅复购或升级曾解锁的能力，费用低的优先'},
      {key:'martialInnerMastery',system:'武道',name:'内功娴熟',description:'同时拥有 5 门不同的内功。',reward:'永久增加 1 个内功名额'},
      {key:'martialGrandHarmony',system:'武道',name:'大三合',description:'同时持有至少 10k 气、10k 体、1k 心和 100 神魂。',reward:'凝气、锻体免消耗，解锁武道挑战·无心、神伤'},
      {key:'martialHeart',system:'武道',name:'心',description:'首次成功炼心。',reward:'凝气、锻体兑换效率 ×1.25'},
      {key:'martialSoul',system:'武道',name:'魂',description:'首次成功凝练神魂。',reward:'解锁武道烙印·意志'},
      {key:'martialGodBody',system:'武道',name:'打破虚空，见神不坏',description:'解锁神劲。',reward:'解锁武道挑战·秋风未动蝉先觉',check: () => (WIS.Cultivation.Martial.get(state).abilities.shenJin||0)>0},
      {key:'martialOtherShore',system:'武道',name:'彼岸',description:'以武道抵达多元宇宙量级。',reward:() => '根据当前 N² 库存提升宝物获取进度，当前 ×'+format(otherShoreMultiplier(state),4),check: () => WIS.Meta.UniverseCoefficients.martialMultiverse(state)},
      {key:'martialSingleUniverse',system:'武道',name:'单体',description:'以武道抵达单体宇宙量级。',reward:'解锁武道挑战·无龙心法',check: () => WIS.Meta.UniverseCoefficients.martialSingleUniverse(state)},
      {key:'martialFourPoles',system:'武道',name:'四极',description:'解锁四极。',reward:'解锁烙印·帝经、圣体、神王体、源石',check: () => (WIS.Cultivation.Martial.get(state).abilities.fourPoles||0)>0},
      {key:'martialDragon',system:'武道',name:'化龙',description:'解锁化龙九变。',reward:'解锁挑战·化龙',check: () => (WIS.Cultivation.Martial.get(state).abilities.dragonTransform||0)>0},
      {key:'martialImmortalPlatform',system:'武道',name:'仙台',description:'解锁登仙台。',reward:'解锁挑战·仙三斩道',check: () => (WIS.Cultivation.Martial.get(state).abilities.immortalPlatform||0)>0},
      {key:'martialEnergyLaw',system:'武道',name:'源能法则',description:'解锁体内世界。',reward:'解锁武道宝物·烙印·法则',check: () => (WIS.Cultivation.Martial.get(state).abilities.innerWorld||0)>0},
      { key:"martialHarmony", system:"武道", name:"内三合", description:"完成意与气合、心与意合、气与力合三项武道挑战。", reward:"炼心保留相当于炼心前当前心的气、体，不足时按现有数量保留；解锁自动神魂", check: () => ["martialIntentQi","martialHeartIntent","martialQiPower"].every(key=>challengeCompletionCount(key)>0) },
      { key:"martialInnate", system:"武道", name:"先天", description:"完成任督二脉挑战。", reward:"凝气兑换效率×2", check: () => challengeCompletionCount("martialMeridians")>0 },
      { key:"yuan", system:"仙道", name:"元", description:"突破仙道境界·第二步·碎涅。", reward:"解锁仙道宝物烙印·元晶", check: () => (WIS.Cultivation.Xiuzhen.get(state).highestRealm || 0)>=6 },
      { key:"greatHeavenlyVenerable", system:"仙道", name:"大天尊", description:"突破第三步·空劫。", reward:() => `根据本源数量提升法力、仙灵力、仙力、元力、涅力获取；当前 ×${format(greatHeavenlyVenerableMultiplier(state),4)}`, check: () => (WIS.Cultivation.Xiuzhen.get(state).highestRealm || 0)>=10 },
      { key:"universe", name:"宇宙", description:"抵达单体宇宙量级。", reward:() => `根据宇宙意志数量降低普通宝物进度需求；当前 ÷${format(ordinaryTreasureRequirementDivisor(state),4)}`, check: () => mysticUniverse(state)||adventurerUniverse(state)||!!state.cultivation.systems.science?.universe||hasAchievement("sci14")||(WIS.Cultivation.Xiuzhen.get(state).highestRealm || 0)>=7 || WIS.Meta.UniverseCoefficients.martialSingleUniverse(state) },
      { key:"infinityPower", name:"无限之力", description:"拥有至少1000单体宇宙系数N。", reward:"无限点数获取基础值+3（参与获取倍率计算）", check: inputs => inputs.coefficient(1000) },
      { key:"eternalWitness", name:"一证永证", description:"完成无限挑战·圆环之理。", reward:"普通无限转生（含终末清算）、重置无限强化及快速入场保留体系挑战（含现实挑战）、已购三尸入口、有效纪录和文明重演快照。圆环之理、大罗兼修期间暂时清空，通关或退出时恢复，首次通关圆环也生效。", check: () => challengeCompletionCount("infinityRing")>0 },
      { key: "infantTransformationImmortal", system: "仙道", name: "婴变为仙", description: "解锁仙道·修真道·婴变。", reward: "解锁仙道挑战·阴虚阳实", check: () => (WIS.Cultivation.Xiuzhen?.get(state).highestRealm || 0) >= 2 },
      { key: "powerOne", name: "战力 1", description: "获得至少 1 战力。", reward: "解锁强化界面", check: inputs => inputs.total(1) },
      { key: "five", name: "战五渣", description: "累计获得 5 战力。", reward: "战力获取 ×1.05", check: inputs => inputs.total(5) },
      { key: "brick", name: "爆砖", description: "拥有 200 战力。", reward: "每个已达成成就提供 +0.1 J/秒", check: () => state.brickUnlocked },
      { key: "trueBrick", name: "真爆砖", description: "一次锻炼获得 200 战力。", reward: "健身等级上限 +20", singleTraining: true, check: inputs => inputs.single(200) },
      { key: "lightningFiveWhip", name: "闪电五连鞭", description: "2 秒内手动点击 5 次锻炼，可在锻炼区免费练习。", reward: "可以通过长按代替点击" },
      { key: "trainingUp", name: "练起来", description: "游戏时间达到10 分钟。", reward: "解锁统计界面", check: () => state.totalElapsedSeconds >= 600 },
      { key: "aspireImmortality", system: "仙道", name: "我欲成仙", description: "解锁炼气。", reward: "每个已解锁仙道境界使法力获取 ×1.2", check: () => state.qiRefiningUnlocked },
      { key: "daoFoundation", system: "仙道", name: "道基", description: "解锁筑基。", reward: "解锁宝物烙印·仙道·天逆珠", check: () => state.foundationUnlocked },
      { key: "goldenCore", system: "仙道", name: "一颗金丹吞入腹", description: "解锁结丹。", reward: "解锁宝物烙印·仙道·神秘绿瓶", check: () => state.goldenCoreUnlocked },
      { key: "infantSpirit", system: "仙道", name: "婴灵", description: "突破元婴。", reward: "自动升级曾手动升级过的仙道能力（默认开启，可关闭）", check: () => state.advancedRealmLevel >= 1 },
      { key: "humanRealmDominance", system: "仙道", name: "人界纵横", description: "达到仙道·化神。", reward: "仙道宝物进度获取 ×2", check: () => state.advancedRealmLevel >= 2 },
      { key: "refineTheVoid", system: "仙道", name: "炼化虚空", description: "达到仙道·炼虚。", reward: "选择仙道并解锁法力后，获得 +1 法力/秒的独立基础来源", check: () => state.advancedRealmLevel >= 3 },
      { key: "bodyIntegration", system: "仙道", name: "合体", description: "达到仙道·合体。", reward: "自动突破曾手动突破过的仙道境界（默认开启，可关闭）", check: () => state.advancedRealmLevel >= 4 || state.lifetimeHighestCultivationRealmLevel >= 7 },
      { key: "mahayana", system: "仙道", name: "大乘", description: "达到仙道·大乘。", reward: "仙道生效时，自动补齐 3 次转世重修效果。挑战强制入场、兼修转生和恢复仙道时同样生效。", check: () => state.advancedRealmLevel >= 5 || state.lifetimeHighestCultivationRealmLevel >= 8 },
      { key: "ascendImmortal", system: "仙道", name: "登仙", description: "抵达仙道·真仙。", reward: "解锁永久宝物烙印·仙晶", check: () => state.advancedRealmLevel >= 6 || state.lifetimeHighestCultivationRealmLevel >= 9 },
      { key: "goldenNature", system: "仙道", name: "金性", description: "抵达仙道·金仙。", reward: "本次转生中，随时间提升仙灵力指数", check: () => state.advancedRealmLevel >= 7 || state.lifetimeHighestCultivationRealmLevel >= 10 },
      { key: "utmostPurity", system: "仙道", name: "至净", description: "抵达仙道·太乙。", reward: "未选体系或仙道生效时，随当前量级停留时间逐渐弱化下一量级的 J、战力软上限。跨量级后重新计时。", check: () => state.advancedRealmLevel >= 8 || state.lifetimeHighestCultivationRealmLevel >= 11 },
      { key: "greatLuo", system: "仙道", name: "大罗", description: "抵达仙道·大罗。", reward: "斩三尸挑战中，法力和仙灵力获取指数随挑战时间提升，30 分钟时各增加 0.25，之后增速放缓", check: () => state.advancedRealmLevel >= 9 || state.lifetimeHighestCultivationRealmLevel >= 12 },
      { key: "selfSeveringSlash", system: "仙道", name: "自斩一刀", description: "首次抵达仙道·道祖。", reward: "解锁仙道挑战·炼气十万年", check: () => state.advancedRealmLevel >= 10 || state.lifetimeHighestCultivationRealmLevel >= 13 },
      { key: "qiPathComplete", system: "仙道", name: "炼气已全", description: "解锁炼气道所有境界。", reward: "开启修真道，解锁仙道挑战·化凡", check: () => state.advancedRealmLevel >= 10 || state.lifetimeHighestCultivationRealmLevel >= 13 || hasAchievement("selfSeveringSlash") },
      { key: "threeDeficiencies", name: "三缺", description: "福、禄、寿三种挑战各完成1次。", reward: "任意转生后获得 1000 初始战力，包括散功重修、转世重修、冒险者转生、挑战入场重置、无限转生和终末清算。", check: () => threeDeficienciesCompleted() },
      { key: "fiveMisfortunesThreeDeficiencies", name: "五弊三缺", description: "福、禄、寿、五弊挑战全部完成3次。", reward: "纪念性成就", check: () => allFortuneChallengesCompleted() },
      { key: "seizeFoundation", system: "仙道", name: "夺基", description: () => `累计 100 有效探寻量触发一次，保留小数；当前 ${format(WIS.Cultivation.ExplorationProgress.math.project(state.explorationRewards?.seize || []), 4)}/100。`, reward: "下品灵根失效，获得中品灵根" }
    ];

    SCALE_THRESHOLDS.slice(2).forEach((scale, offset) => {
      const scaleIndex = offset + 2;
      definitions.push(
        {
          key: `scale${scaleIndex}`,
          name: scale.name,
          description: () => `拥有 ${format(scale.power, 0)} 战力。`,
          reward: scaleIndex === 2
            ? "解锁体系界面"
            : scaleIndex === 3
              ? "解锁宝物界面"
            : scaleIndex === 4
              ? "解锁挑战界面"
              : scaleIndex === 5
                ? "解锁宝物烙印·健身房会员卡"
            : scaleIndex === 6
              ? "自动升级曾手动升级过的强化（默认开启，可关闭）"
            : scaleIndex === 7
              ? "打岩生效等级变为实际等级 ×1.2（向下取整）"
            : scaleIndex === 8
              ? "解锁永久宝物·超级棒棒糖"
            : scaleIndex === 9
              ? "解锁永久宝物·天晶"
            : scaleIndex === 10
              ? "J、战力量级软上限损失 ×0.95"
            : scaleIndex === 11
              ? "挑战中战力获取 ×15"
            : scaleIndex === 12
              ? "任意挑战中J获取 ×75"
            : scaleIndex === 13
              ? "永久解锁宇宙纤维的获取资格。每轮达到超星系团后开始积累进度。"
            : scaleIndex === 14
              ? "永久解锁宇宙意志的获取资格。每轮达到宇宙结构后开始积累进度。"
              : "奖励：后续加入",
          check: () => state.highestScaleIndex >= scaleIndex
        },
        {
          key: `trueScale${scaleIndex}`,
          name: `真${scale.name}`,
          description: () => `一次锻炼获得 ${format(scale.power, 0)} 战力。`,
          reward: scaleIndex === 2
            ? "打岩等级上限 +20"
            : scaleIndex === 3
              ? "解锁宝物烙印·仙道·符宝"
            : scaleIndex === 4
              ? "解锁挑战·寿"
            : scaleIndex === 5
              ? "解锁挑战·五弊"
            : scaleIndex === 6
              ? "打岩来源 ^1.06"
            : scaleIndex === 7
              ? "自动升级行动（默认开启，可关闭；同消耗强化优先）"
            : scaleIndex === 8
              ? "解锁挑战·完全境界"
            : scaleIndex === 9
              ? "解锁挑战·无月"
            : scaleIndex === 10
              ? "永久解锁挑战·星球压制"
            : scaleIndex === 11
              ? "永久解锁挑战·太阳之力"
            : scaleIndex === 12
              ? "永久解锁挑战·银河"
              : scaleIndex === 13
                ? "永久解锁挑战·黑洞"
                : scaleIndex === 14
                  ? "获得本成就且当前战力达到 1e100 时，解锁「行动·大数」。"
                  : "奖励：后续加入",
          singleTraining: true,
          check: inputs => inputs.scale(scale)
        }
      );
    });

    definitions.push(
      { key: "beyondFractal", name: "超越分形", description: "完成分形-5，进入 G1。", reward: () => beyondFractalReward(), check: () => state.meta.bigNumbers?.fractalLevel === 5 },
      { key: "googol", name: "古戈尔", description: "战力达到 1e100。", reward: "纪念性成就", check: () => reachedPowerMilestone("googol") },
      { key: "graham64", name: "葛立恒", description: "战力达到 G64。", reward: "纪念性成就", check: () => reachedPowerMilestone("graham64") },
      { key: "tree3", name: "树", description: "完成 TREE(3) 超构造。", reward: "解锁 行动 → 无限", check: () => WIS.Meta.BigNumbers.rankCompare(state.meta.bigNumbers?.tree?.rank??0,3)>=0 },
      { key: "seventhTree", name: "第七颗树？", description: "抵达 TREE(10)。", reward: "无限点数基础获取增速改为等差数列", check: () => WIS.Meta.BigNumbers.rankCompare(state.meta.bigNumbers?.tree?.rank??0,10)>=0 },
      { key: "trueG1", name: "真G1", description: "首次完成大数挑战·真G1。", reward: "所有分形获取 ×10" },
      { key: "trueGraham", name: "真葛立恒", description: "首次完成大数挑战·真葛立恒。", reward: "降低 G 升阶所需进度。需求超过 1 时降为原需求的 0.95 次方" },
      { key: "trueTree3", name: "真TREE3", description: "首次完成大数挑战·真TREE3。", reward: "树构造点获取 ×3" }
    );

    // Keep catalog presentation in progression order, independent of declaration placement.
    const order=[
      "powerOne","five","brick","trueBrick","lightningFiveWhip","trainingUp",
      ...SCALE_THRESHOLDS.slice(2).flatMap((_scale,i)=>[`scale${i+2}`,`trueScale${i+2}`]),
      "threeDeficiencies","fiveMisfortunesThreeDeficiencies","beyondFractal","googol","trueG1","graham64","trueGraham","tree3","trueTree3","seventhTree",
      "universe","systemProficiency","infinityPower","infiniteMultiverse","silverSea","infiniteBox","systemMastery","dualCultivation","eternalWitness",
      "aspireImmortality","daoFoundation","seizeFoundation","goldenCore","infantSpirit","humanRealmDominance","refineTheVoid","bodyIntegration","mahayana",
      "ascendImmortal","goldenNature","utmostPurity","greatLuo","selfSeveringSlash","qiPathComplete","infantTransformationImmortal","yuan","greatHeavenlyVenerable","thickEarth"
    ];
    const positions=new Map(order.map((key,i)=>[key,i]));
    WIS.Cultivation.MysticConfig?.achievements.forEach(([name,description,reward],i)=>{
      const key='mys'+i;
      definitions.push({key,name,description,reward,system:'神秘学'});
    });
    WIS.Cultivation.AdventurerConfig?.achievements.forEach(([name,description,reward],i)=>{
      const key='adv'+i;
      definitions.push({key,name,description,reward,system:'职业者'});
    });
    if(WIS.Cultivation.ScienceConfig)WIS.Cultivation.ScienceConfig.achievements.forEach(([name,description,reward],i)=>{
      const key='sci'+i;
      definitions.push({key,name,description,reward:completed=>completed
        ? WIS.Cultivation.ScienceConfig.rewardText(i,state.cultivation.systems.science?.milestoneLevel) : reward,system:'科幻'});
    });
    return definitions.sort((a,b)=>(positions.get(a.key)??order.length)-(positions.get(b.key)??order.length));
  }

  let catalog;
  function orderedAchievements() {
    if (!catalog) catalog = buildAchievementCatalog();
    return catalog;
  }

  // Eligibility is sampled anew for every quote or commit. Read each complete
  // balance at most once and never evaluate the condition of an earned reward.
  function achievementInputs(single) {
    const A = WIS.Core.Amount, full = A?.enabled();
    const reached = (amount, threshold) => full ? A.compare(amount, threshold) >= 0 : gte(amount, threshold);
    let power, coefficient;
    return {
      earned: state.meta.achievements,
      total(threshold) {
        if (power === undefined) power = full ? WIS.Core.State.readStatistic(state, "totalPower") : state.totalPower;
        return reached(power, threshold);
      },
      single(threshold) {
        if (single === undefined) single = full ? WIS.Core.State.readStatistic(state, "maxSinglePowerGain") : state.maxSinglePowerGain;
        return reached(single, threshold);
      },
      scale(scale) { return this.single(full ? scale.powerLiteral : scale.power); },
      coefficient(threshold) {
        if (coefficient === undefined) coefficient = full ? WIS.Meta.UniverseCoefficients.quantity(state, "universeCoefficient")
          : WIS.Meta.UniverseCoefficients.amount(state, "universeCoefficient");
        return reached(coefficient, threshold);
      }
    };
  }

  function isCompleted(rule, inputs) {
    return recorded(inputs.earned, rule.key) || (rule.check ? rule.check(inputs) : false);
  }

  function achievementDefinitions() {
    const inputs = achievementInputs();
    return orderedAchievements().map(rule => {
      const { check, singleTraining, ...row } = rule;
      row.completed = isCompleted(rule, inputs);
      if (typeof row.description === "function") row.description = row.description();
      if (typeof row.reward === "function") row.reward = row.reward(row.completed);
      return row;
    });
  }

  function achievementStates() {
    const inputs = achievementInputs(), result = {};
    for (const rule of orderedAchievements()) result[rule.key] = isCompleted(rule, inputs);
    return result;
  }

  function completedCountForJ() {
    const inputs = achievementInputs();
    let count = 0, brick = false;
    for (const rule of orderedAchievements()) {
      if (!isCompleted(rule, inputs)) continue;
      count++;
      if (rule.key === "brick") brick = true;
    }
    return brick ? count : 0;
  }

  function recordCurrentAchievements() {
    return recordEligible(orderedAchievements());
  }

  // A confirmed training result may be too small to change stored power.
  // Test only single-training rules against this attempt, never its preview
  // or an accumulated balance. Keep a rejected repeat a complete no-op.
  function recordProtectedTraining(gain) {
    return recordEligible(orderedAchievements().filter(rule => rule.singleTraining), gain);
  }

  function recordEligible(rules, trainingGain) {
    const inputs = achievementInputs(trainingGain), pending = [];
    // A grant can change other qualifications. Finish every check against
    // the same pre-grant state, then record in the original catalog order.
    for (const rule of rules) {
      if (rule.check && !recorded(inputs.earned, rule.key) && rule.check(inputs)) pending.push(rule.key);
    }
    if (trainingGain !== undefined && pending.length) {
      WIS.Core.State.maxStatistic(state, "maxSinglePowerGain", trainingGain);
    }
    for (const key of pending) WIS.Meta.Achievements.record(state, key);
    return pending.length > 0;
  }

  function notifyNewAchievements() {
    // Compatibility for action/startup/offline callers. Acquisition is explicit;
    // the next actual UI render publishes the final committed set, in one batch.
    // Never capture a candidate's names in a deferred notification closure.
    if (runtime.canPresentState() && runtime.has("render")) runtime.call("render");
    return [];
  }

  function notifyConfirmedAchievements(keys) {
    if (!runtime.canPresentState()) return [];
    const selected = new Set(keys);
    const names = achievementDefinitions()
      .filter(a => selected.has(a.key) && hasAchievement(a.key)).map(a => a.name);
    if (names.length) showAchievementNotice(names);
    return names;
  }

  function createPresentation(invalidate) {
    const keys = () => WIS.Meta.Achievements.unlockedKeys(state).sort();
    // Presentation-only snapshot, never saved and never used for rewards.
    // Loaded flags are history, not newly acquired notifications.
    let observed = keys();
    return Object.freeze({
      reset() { observed = keys(); invalidate(); },
      sync({ notify = true } = {}) {
        if (!runtime.canPresentState()) return false;
        const next = keys();
        if (next.length === observed.length && next.every((key, i) => key === observed[i])) return false;
        const previous = new Set(observed), added = next.filter(key => !previous.has(key));
        observed = next;
        // Invalidation is independent of notifications, including silent batches.
        invalidate();
        if (notify) notifyConfirmedAchievements(added);
        return true;
      }
    });
  }

  WIS.Meta.Achievements = Object.freeze({
    singleUniverseCount, proficiencyNames, treeProficiencyMultiplier, restoreSystemProficiency, greatHeavenlyVenerableMultiplier, ordinaryTreasureRequirementDivisor, multiverseAchievementMultiplier, otherShoreMultiplier, infiniteBoxExponent, applyInfiniteBoxReward,
    has(state, key) {
      return recorded(state.meta.achievements, key);
    },
    record(state, key) {
      if(key==='martialDragon')state.meta.martialQualifications={...state.meta.martialQualifications,dragonTransform:true};
      if(key==='martialImmortalPlatform')state.meta.martialQualifications={...state.meta.martialQualifications,immortalPlatform:true};
      if(key==='martialGodBody')state.meta.martialQualifications={...state.meta.martialQualifications,shenJin:true};
      if (key === "tree3") state.meta.infinity = {...state.meta.infinity, unlocked:true};
      if (state.meta.achievements[key] === true) return false;
      state.meta.achievements[key] = true;
      WIS.Core.Effects?.invalidate?.();
      return true;
    },
    unlockedKeys(state) {
      return Object.keys(state.meta.achievements || {}).filter((key) => state.meta.achievements[key]);
    },
    pathCatalog:()=>orderedAchievements().filter(a=>a.system==='仙道'||a.system==='武道').map(({key,name,system})=>({key,name,system})),
    hasCurrent: hasAchievement, definitions: achievementDefinitions, states: achievementStates, completedCountForJ,
    recordCurrent: recordCurrentAchievements, recordProtectedTraining, notifyNew: notifyNewAchievements,
    createPresentation, beyondFractalReward,
    isTrainingCombo, trainingClickTarget: RAPID_TRAINING_CLICK_TARGET, trainingWindowMs: RAPID_TRAINING_CLICK_WINDOW_MS,
    achievementsUnlocked, upgradesUnlocked, cultivationUnlocked, treasuresUnlocked,
    challengesUnlocked, statisticsUnlocked
  });
}(window.WIS));

