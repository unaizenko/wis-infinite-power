(function defineXiuzhen(WIS) {
  "use strict";
  const B = WIS.Core.BigNum, L = () => WIS.Core.Amount?.enabled()?WIS.Core.AmountLedger:WIS.Meta.TreasureLedger;
  const tenthRealm = 17;
  const realms = Object.freeze([
    ["第一步·化神", "mana", "1e50"], ["第一步·婴变", "mana", "1e60"],
    ["第一步·问鼎", "xianForce", "1e8"], ["第二步·窥涅", "yuanForce", "1e5"],
    ["第二步·净涅", "yuanForce", "1e8"], ["第二步·碎涅", "yuanForce", "1e12"],
    ["第三步·空涅", "yuanForce", "1e24", "C1"], ["第三步·空灵", "nieForce", "1e6"],
    ["第三步·空玄", "nieForce", "1e7"], ["第三步·空劫", "nieForce", "1e11"],
    ["第四步·踏天", "nieForce", "1e12", "C5"],
    ["第五步", "nieForce", "1e14", "C6"], ["第六步", "nieForce", "1e16", null, 3],
    ["第七步", "nieForce", "1e18", null, 4], ["第八步", "nieForce", "1e21", null, 6], ["第九步", "nieForce", "1e24", null, 10],
    ["第十步", "nieForce", "1e270", "C8", 99]
  ].map(([name, resource, cost, upgrade, firstOrder = 0], i) => Object.freeze({ name, resource, cost, level: i + 1, upgrade, firstOrder })));
  const abilities = Object.freeze([...[
    ["intent", "意境", 1, "mana", "2e50", "战力获取 ^1.05"],
    ["spirit", "元神", 1, "mana", "5e50", "法力获取 ^1.05"],
    ["xianForce", "仙力", 2, "mana", "2e60", "依据当前仙灵力获得仙力"],
    ["body", "仙体", 2, "xianForce", "1e5", "根据当前仙力提升J获取。"],
    ["materialSpirit", "元神实质", 2, "xianForce", "1e6", "仙力获取 ×(1 + 2 × 仙力)^0.1。"],
    ["yuanForce", "元力", 3, "xianForce", "2e8", "每秒基础元力为 1000 + (1 + 仙力 / 1e8)^0.75。"],
    ["crystal", "问鼎之晶", 3, "yuanForce", "1e4", "元力获取 ×(1 + 2.5 × 元力)^0.2。"],
    ["worldAura", "天地元气", 4, "yuanForce", "3e5", "根据当前元力提升元力获取。"],
    ["rules", "规则掌控", 5, "yuanForce", "3e8", "仙灵力与仙力获取 ×(1 + 3 × 元力)^0.2。"],
    ["divineArt", "自创神通", 6, "yuanForce", "3e12", "根据当前元力提升战力获取。"],
    ["emptyGate", "空门之力", 7, "nieForce", "1e4", "依据当前涅力增长单体宇宙系数N；N仅通过能力产生效果。"],
    ["kongNieZhang", "空涅·掌", 7, "nieForce", "1e5", "仙道宝物自然获取进度×10，包含烙印·本源。"],
    ["innerWorld", "内天地", 8, "nieForce", "2e5", "根据当前涅力提升 N 获取，双重对数后的指数为 0.5。"],
    ["spiritualGod", "灵神", 8, "nieForce", "3e5", "涅力获取×5。"],
    ["kongLingYuan", "空灵·缘", 8, "nieForce", "1e6", "纵横灵界的自动探寻量与对应自动探寻法力×100。"],
    ["virtualOrigin", "虚本源", 9, "nieForce", "1e8", "解锁烙印·本源。N 获取倍率为 1 + 0.3 × ln(1 + log₁₀(1 + 本源数量))。"],
    ["spokenLaw", "言出法随", 9, "nieForce", "3e8", "根据当前涅力提升J与战力获取倍率。"],
    ["kongXuanSheng", "空玄·生", 9, "nieForce", "1e9", "本源以外的每种已解锁仙道宝物，按当前本源数量和兼修收益修正每秒直接入账。"],
    ["mergeHeaven", "神融天地", 10, "nieForce", "1e12", "根据当前N提升涅力获取。"],
    ["followLaw", "法随身动", 10, "nieForce", "2e12", "根据当前N提升J与战力获取指数。"],
    ["zunYang", "尊阳", 10, "nieForce", "2e12", "根据当前N提升N获取。"],
    ["originBody", "本源真身", 10, "nieForce", "3e12", "烙印·本源进度获取×3。"],
    ["kongJieMie", "空劫·灭", 10, "nieForce", "1e13", "仙道宝物最终进度需求开平方。"],
    ["daoWuYa", "道无涯", 11, "multiverseCoefficient", "300", "按当前多元宇宙系数N²提升法力、仙灵力、仙力、元力、涅力的最终获取指数。"],
    ["daoYuan", "道源", 11, "multiverseCoefficient", "3000", "烙印·本源每次自然奖励数量×2。"],
    ["originMultiverse", "六", 13, "nieForce", "5e16", "根据本源数量，提升高阶多元获取。"],
    ["eternalMultiverse", "七", 14, "nieForce", "5e18", "根据最高高阶多元数量，提升涅力获取。"],
    ["tierNie", "八", 15, "nieForce", "5e21", "根据高阶多元阶位，提升涅力获取。"],
    ["tierTranscendence", "九", 16, "nieForce", "5e24", "根据高阶多元阶数，提升J、战力获取。"],
  ].map(([key, name, realm, resource, cost, description]) => Object.freeze({ key, name, realm, resource, cost, description })),
    // Keep the payment exact when the displayed Decimal rounds above 5e270.
    Object.freeze({ key: "huangTian", name: "煌天", realm: tenthRealm, resource: "nieForce", cost: "5e270",
      description: "根据当前 N^N 库存，将大于 1 的涅力每秒产出提升至更高次幂。" })
  ]);
  const resourceKeys = Object.freeze(["xianForce", "yuanForce", "nieForce", "universeCoefficient", "multiverseCoefficient", "infiniteBoxCoefficient"]);
  const labels = Object.freeze({ mana: "法力", xianForce: "仙力", yuanForce: "元力", nieForce: "涅力", universeCoefficient: "单体宇宙系数N", multiverseCoefficient: "多元宇宙系数N²", infiniteBoxCoefficient: "无限盒子系数 N^N" });
  const entry = () => ({ amount: B.ZERO, residual: [], total: B.ZERO, totalResidual: [],
    spent: B.ZERO, spentResidual: [], peak: B.ZERO });
  const fresh = () => ({ version: 1, entered: false, realm: 0, highestRealm: 0, lifetimeHighestRealm: 0,
    abilities: {}, history: { entry: false, realm: 0, abilities: {} },
    resources: Object.fromEntries(resourceKeys.map(k => [k, entry()])), manaDebitResidual: [],
    manaSpent: B.ZERO, manaSpentResidual: [], shengProgress: {} });
  const nonnegative = value => {
    const parsed=B.parseFinite(value ?? 0);
    if (!parsed || parsed.lt(0)) throw Error("修真道存档含非法余额");
    return parsed;
  };
  const tails = values => {
    if (values == null) return [];
    if (!Array.isArray(values)) throw Error("修真道残差账本格式无效");
    return values.map(String);
  };
  const rank = value => Math.min(realms.length, Math.max(0, Math.floor(Number(value) || 0)));
  // Statistics are independent of current-run unlock/achievement qualification.
  const lifetimeRealmLevel = n => Math.max(rank(n.lifetimeHighestRealm), rank(n.highestRealm), rank(n.realm), rank(n.history?.realm));
  const reachedInfiniteBox = state => WIS.Cultivation.ScienceUniverse?.stage(state)===3 || WIS.Cultivation.Adventurer?.stage(state)===4 || WIS.Cultivation.Mystic?.stage(state)===4 || lifetimeRealmLevel(get(state)) >= tenthRealm || !!WIS.Cultivation.Martial?.level(state,'beyondDao');
  // Lifetime scale is a display classification, independent of current-run activity.
  function statisticsScaleName(state, lifetime = true) {
    const n = get(state), level = lifetime ? lifetimeRealmLevel(n) : rank(n.realm);
    const mystic = WIS.Cultivation.Mystic?.get(state);
    const adv = WIS.Cultivation.Adventurer?.get(state);
    const science = state.cultivation?.systems?.science, scope = lifetime ? 'total' : 'current';
    const progress = state.meta.statistics?.pathProgress?.[scope];
    const stage = Math.max(progress?.immortalStage || 0,progress?.martialStage || 0,
      (lifetime ? mystic?.h.world : mystic?.world.stage) || 0,
      adv?.god || 0, adv?.stats?.[scope]?.god || 0,
      science ? WIS.Cultivation.Science.scienceStage(science) : 0, science?.stats?.[scope]?.stage || 0);
    if (stage >= 4 || level >= tenthRealm || WIS.Meta.UniverseCoefficients.infiniteBoxActive(state) || lifetime && state.meta.achievements?.infiniteBox) return "无限盒子";
    const martialMulti=WIS.Meta.UniverseCoefficients.martialMultiverse(state) || lifetime && state.meta.achievements?.martialOtherShore;
    const high = lifetime && WIS.Meta.HighMultiverse.get(state);
    if (stage >= 3 || (lifetime ? high.order !== '0' || (high.highest?.order ?? '0') !== '0' : WIS.Meta.HighMultiverse.active(state))) return '高阶多元';
    if (stage >= 2 || level >= 11 || martialMulti) return '多元宇宙';
    return stage >= 1 || level >= 7 || lifetime && state.meta.achievements?.universe || WIS.Meta.UniverseCoefficients.martialSingleUniverse(state) ? '单体宇宙' : null;
  }
  function statisticsRealmName(state, lifetime = false) {
    const n = get(state), level = lifetime ? lifetimeRealmLevel(n) : rank(n.realm);
    // Current Xiuzhen realm only rises within a run; resets clear it (scatter retains it).
    return level > 0 ? "修真道·" + realms[level - 1].name : null;
  }
  const shengKeys = Object.freeze(Object.keys(WIS.Meta.TreasureRules).filter(key => key !== "originImprint" && WIS.Meta.TreasureRules[key].immortal));
  function normalizeSheng(raw) {
    if (raw == null) return {};
    if (typeof raw !== "object" || Array.isArray(raw)) throw Error("空玄·生余量格式无效");
    const result = {};
    for (const [key, point] of Object.entries(raw)) {
      WIS.Core.FiniteProgress.validate(point);
      if (!shengKeys.includes(key) || !point || point.version !== 1 || !B.eq(point.requirement,1) ||
          !B.isFiniteBN(point.remaining) || B.lt(point.remaining,0) || B.gt(point.remaining,1) || !B.isFiniteBN(point.carry))
        throw Error("空玄·生余量无效");
      const residual=WIS.Core.Amount?.enabled()?(point.residual||[]).map(String):[];
      const words = L().normalize([1,B.BN(point.remaining).neg(),point.carry,...residual]);
      if (L().sign(words) < 0 || L().compare(words,[1]) >= 0) throw Error("空玄·生余量越界");
      result[key] = WIS.Core.Amount?.enabled()?(WIS.Core.FiniteProgress.isCanonical(point)&&point.requirement==="1"?point:WIS.Core.FiniteProgress.record(1,point.remaining,point.carry,residual)):{version:1,requirement:"1",remaining:String(point.remaining),carry:String(point.carry)};
    }
    return result;
  }
  function normalize(raw) {
    const n = fresh();
    if (raw === undefined || raw === null) return n;
    const records=[['',raw],...['resources','abilities','history','history.abilities','shengProgress',...resourceKeys.map(k=>'resources.'+k)].map(path=>[path,path.split('.').reduce((v,k)=>v?.[k],raw)])];
    for(const [path,value] of records)if(value!==undefined && !(path==="shengProgress"&&value===null) && (!value || typeof value!=="object" || Array.isArray(value) || B.isDecimal(value)))
      throw Object.assign(Error("修真道存档容器无效："+path),{code:'SAVE_SHAPE',path:'cultivation.systems.immortal.xiuzhen'+(path?'.'+path:'')});
    n.entered = raw.entered === true; n.realm = n.entered ? rank(raw.realm) : 0;
    n.highestRealm = Math.max(n.realm, rank(raw.highestRealm));
    n.history = { entry: raw.history?.entry === true, realm: rank(raw.history?.realm),
      abilities: Object.fromEntries(abilities.filter(a => raw.history?.abilities?.[a.key] === true).map(a => [a.key, true])) };
    n.lifetimeHighestRealm = lifetimeRealmLevel({ ...n, lifetimeHighestRealm: raw.lifetimeHighestRealm });
    n.abilities = Object.fromEntries(abilities.filter(a => raw.abilities?.[a.key] === true).map(a => [a.key, true]));
    for (const key of resourceKeys) {
      const from = raw.resources?.[key] || {}, to = n.resources[key];
      WIS.Core.IncomePool?.transfer(from,to);
      if(WIS.Core.Amount?.enabled()){for(const field of ["amount","total","spent","peak"])Object.assign(to,WIS.Core.Amount[field==='amount'||field==='spent'?'fieldParts':'boundedFieldParts'](WIS.Core.Amount.field(from,field),field));continue;}
      for (const k of ["amount", "total", "spent", "peak"]) to[k] = nonnegative(from[k]);
      for (const k of ["residual", "totalResidual", "spentResidual"]) to[k] = tails(from[k]);
      for (const field of ["amount","total","spent"]) if(typeof from[field]==="string") {
        const tail=field==="amount"?"residual":field+"Residual";
        to[tail]=L().subtract([from[field],...to[tail]],[to[field]]);
      }
      // All economic quantities use finite Decimal precision after legacy merging.
      for (const field of ["amount", "total", "spent"]) {
        const tail = field === "amount" ? "residual" : field + "Residual";
        to[field] = L().value(L().normalize([to[field], ...to[tail]]));
        to[tail] = [];
      }
    }
    n.manaDebitResidual = tails(raw.manaDebitResidual);
    n.manaSpent = nonnegative(raw.manaSpent); n.manaSpentResidual = tails(raw.manaSpentResidual);
    if(typeof raw.manaSpent==="string")n.manaSpentResidual=L().subtract([raw.manaSpent,...n.manaSpentResidual],[n.manaSpent]);
    n.manaSpent = L().value(L().normalize([n.manaSpent,...n.manaSpentResidual]));
    n.manaSpentResidual = [];
    if(WIS.Core.Amount?.enabled())Object.assign(n,WIS.Core.Amount.fieldParts(WIS.Core.Amount.field(raw,"manaSpent"),"manaSpent"));
    n.shengProgress = normalizeSheng(raw.shengProgress);
    return n;
  }
  // Older durable session checkpoints bypass import normalization.
  function restoreCheckpointResources(state) {
    if(state.meta.universeCoefficients)return;
    const resources = state.cultivation.systems.immortal.xiuzhen?.resources;
    if(!resources)return;
    // The event version and shared ledger shipped together. Only an
    // unmarked checkpoint with no coefficient rows can use all defaults.
    // A legacy producer's existing N and N² must migrate exactly as saved.
    const keys=WIS.Meta.UniverseCoefficients.keys;
    const absent=keys.every(key=>!Object.prototype.hasOwnProperty.call(resources,key));
    if(state.meta.universeCoefficients!==undefined||
       absent&&state.meta.statistics?.martialConversionAchievementsVersion!==undefined)
      throw Error('活动存档缺少资源记录 · 宇宙系数');
    for(const key of absent?keys:['infiniteBoxCoefficient']){
      if(resources[key]!==undefined)continue;
      const empty=entry();
      if(WIS.Core.Amount?.enabled())empty.peakResidual=[];
      resources[key]=empty;
    }
    installPrepared(state,get(state));
  }
  // A missing legacy branch is a detached default view, never a query write.
  const get = state => state.cultivation.systems.immortal.xiuzhen || fresh();
  const unlocked = state => (state.challengeCompletions?.mortalTransformation || 0) > 0;
  // Existing Xiuzhen progress remains accessible when loading a pre-achievement save.
  const available = state => state.unlockedAchievements?.qiPathComplete === true || unlocked(state) || get(state).highestRealm > 0;
  const active = state => WIS.Core.Registries.isCultivationActive(state,"immortal");
  const qiPathSealed = state => state.activeChallenge === "mortalTransformation";
  const sealed = state => ["mortalTransformation", "qiRefiningHundredThousandYears"].includes(state.activeChallenge);
  const yinYang = state => state.activeChallenge === "yinVoidYangReal";
  const has = (state, key) => active(state) && !sealed(state) && get(state).abilities[key] === true;
  const tailKey = field => field === "amount" ? "residual" : field + "Residual";
  const words = (e, field = "amount") => WIS.Core.Amount?.enabled()?WIS.Core.Amount.words(WIS.Core.Amount.field(e,field)):[String(B.BN(e[field]))];
  function write(e, terms, field = "amount", accounting = L(), exact = false) {
    if(WIS.Core.Amount?.enabled()){Object.assign(e,WIS.Core.Amount.creditFieldParts(WIS.Core.Amount.fromParts(0,terms),field,exact));return;}
    const normalized = accounting.normalize(terms);
    if (accounting.sign(normalized) < 0) throw Error("修真道账本余额不足，未提交");
    const value = accounting.value(normalized);
    if (!B.isFiniteBN(value)) throw Error("修真道账本无法投影，未提交");
    const rest = [];
    e[field] = value; e[tailKey(field)] = rest;
  }
  function validate(state) {
    const n = state.cultivation.systems.immortal.xiuzhen || (state.cultivation.systems.immortal.xiuzhen = fresh());
    for (const key of resourceKeys) for (const field of ["amount", "total", "spent"])
      write(resourceEntry(state,key), L().normalize([resourceEntry(state,key)[field],...(resourceEntry(state,key)[tailKey(field)]||[])]), field, L(), field==="amount");
    const mana = WIS.Core.Resources.prepareTerms(state.cultivation.systems.immortal.resources, "mana", [B.ZERO], {exactBalance:true});
    const resources = state.cultivation.systems.immortal.resources;
    const combined = WIS.Core.Resources.ledger().normalize([...WIS.Core.Resources.balance(mana, "mana"), ...n.manaDebitResidual]);
    if (WIS.Core.Resources.ledger().sign(combined) < 0) throw Error("法力借记余额无效");
    const e = { amount: B.ZERO }; write(e, combined, "amount", WIS.Core.Resources.ledger(),true);
    Object.assign(resources, WIS.Core.Resources.prepareTerms({}, "mana", [e.amount, ...e.residual],{exactBalance:true}));
    n.manaDebitResidual = [];
    return state;
  }
  const U=()=>WIS.Meta.UniverseCoefficients;
  const resourceEntry=(s,k)=>U().shared(k)&&s.meta.universeCoefficients ? U().entry(s,k) : get(s).resources[k];
  function installPrepared(s,n) {U().install(s,n);U().bindLegacyView(s);}
  function amount(state, key) { return B.BN(resourceEntry(state,key).amount); }
  const quantity=(state,key)=>WIS.Core.Effects.productionStock(state,resourceEntry(state,key));
  const fullAmount=(state,key)=>WIS.Core.Amount?.enabled()?quantity(state,key):amount(state,key);
  const isQuantity=value=>WIS.Core.Amount?.enabled()&&WIS.Core.Amount.isAmount(value);
  const divided=(value,divisor)=>isQuantity(value)?WIS.Core.Amount.divide(value,divisor):B.div(value,divisor);
  const powerRatio=(value,divisor,exponent)=>isQuantity(value)?WIS.Core.AmountFormulas.powerRatio(value,divisor,exponent):B.pow(B.div(value,divisor),exponent);
  const powerOnePlusRatio=(value,divisor,exponent)=>isQuantity(value)?WIS.Core.AmountFormulas.powerOnePlusRatio(value,divisor,exponent):B.pow(B.add(1,B.div(value,divisor)),exponent);
  const logOnePlusRatio=(value,divisor)=>isQuantity(value)?WIS.Core.AmountFormulas.logOnePlusRatio(value,divisor):B.log10(B.add(1,B.div(value,divisor)));

  function availableWords(state, key) {
    return key === "mana" ? WIS.Core.Resources.balance(state.cultivation.systems.immortal.resources, "mana")
      : words(resourceEntry(state,key));
  }
  function canSpend(state, key, cost) {
    if(WIS.Core.Amount?.enabled()){const A=WIS.Core.Amount,price=A.from(cost);return !!labels[key]&&A.compare(price,0)>0&&A.compare(A.fromParts(0,availableWords(state,key)),price)>=0;}
    try {
      return !!labels[key] && B.isFiniteBN(cost) && B.gt(cost, 0) && (key === "mana" ? WIS.Core.Resources.ledger() : L()).compare(availableWords(state, key), [cost]) >= 0;
    } catch (error) {
      // Eligibility queries also run during initial rendering. A debit that
      // cannot be represented is unavailable; it must not prevent recovery UI.
      if (error instanceof L().LedgerError) return false;
      throw error;
    }
  }
  function debit(state, key, cost) {
    if (!canSpend(state, key, cost)) return false;
    const n = get(state), remaining = (key === "mana" ? WIS.Core.Resources.ledger() : L()).subtract(availableWords(state, key), WIS.Core.Amount?.enabled()?WIS.Core.Amount.words(cost):[cost]);
    if (key === "mana") {
      const e = { amount: state.mana }, spent = { amount: n.manaSpent, residual: n.manaSpentResidual };
      write(e, remaining, "amount", WIS.Core.Resources.ledger(),true); write(spent, L().add(words(spent), WIS.Core.Amount?.enabled()?WIS.Core.Amount.words(cost):[cost]),"amount",L(),true);
      Object.assign(state.cultivation.systems.immortal.resources,
        WIS.Core.Resources.prepareTerms({}, "mana", [e.amount, ...e.residual],{exactBalance:true}));
      n.manaDebitResidual = [];
      n.manaSpent = spent.amount; n.manaSpentResidual = spent.residual;
    } else {
      const e = resourceEntry(state,key); write(e, remaining,"amount",L(),true); write(e, L().add(words(e, "spent"), WIS.Core.Amount?.enabled()?WIS.Core.Amount.words(cost):[cost]), "spent");
    }
    WIS.Simulation?.RateReceipts?.payment("cultivation.immortal."+key,cost);
    return true;
  }
  function transaction(state, work) {
    WIS.Core.Runtime.assertMutable();
    const old = get(state), mana = state.mana, residual = state.manaGainResidual,
      tail = state.cultivation.systems.immortal.resources.manaGainResidualTail;
    const draft=WIS.Core.Amount?.enabled()?WIS.Core.State.createDraft(state):null;
    const oldLedger=state.meta.universeCoefficients;
    state.meta.universeCoefficients=Object.fromEntries(U().keys.map(k=>[k,{...resourceEntry(state,k)}]));
    state.cultivation.systems.immortal.xiuzhen = draft?get(draft.state):normalize(old);
    try { const result = work(get(state));const next=draft?draft.finishValue(get(state)):get(state);
      const local={...next.resources};for(const k of U().keys)delete local[k];
      state.cultivation.systems.immortal.xiuzhen={...next,resources:local};
      U().bindLegacyView(state);WIS.Core.Effects?.invalidate(); return result; }
    catch (error) { state.meta.universeCoefficients=oldLedger;state.cultivation.systems.immortal.xiuzhen = old; state.mana = mana; state.manaGainResidual = residual; state.cultivation.systems.immortal.resources.manaGainResidualTail = tail; throw error; }
  }
  // A previous fifth step survives resets. N² is a prerequisite, never a debit.
  function fifthStepMinimum(state) {
    return lifetimeRealmLevel(get(state)) >= 12 ? 0 : WIS.Meta.InfinityConfig.highMultiverse.minimumCoefficient;
  }
  function meetsFifthStepMinimum(state) {
    const minimum = fifthStepMinimum(state);
    return minimum === 0 || canSpend(state, "multiverseCoefficient", minimum);
  }
  // Paid orders are shared and survive resets. Current coefficient stock is irrelevant.
  function firstOrderGate(state, realm) {
    if (!realm.firstOrder || lifetimeRealmLevel(get(state)) >= realm.level) return null;
    const order = WIS.Meta.HighMultiverse.get(state).order;
    return { minimum: realm.firstOrder, met: BigInt(order) >= BigInt(realm.firstOrder) };
  }
  function breakthroughPrerequisites(state, realm) {
    return (realm.level < 4 || (state.challengeCompletions?.yinVoidYangReal || 0) > 0) &&
      (realm.level < 7 || (state.challengeCompletions?.heavenlyFiveDeclines || 0) > 0) &&
      (!realm.upgrade || WIS.Meta.Infinity.has(state, realm.upgrade)) &&
      (realm.level !== 12 || meetsFifthStepMinimum(state)) &&
      firstOrderGate(state, realm)?.met !== false;
  }
  function canBreakthrough(state) {
    const next = realms[get(state).realm];
    return active(state) && unlocked(state) && !sealed(state) && !!next &&
      breakthroughPrerequisites(state, next) && canSpend(state, next.resource, next.cost);
  }
  function breakthrough(state, manual = true) {
    if (!canBreakthrough(state)) return false;
    return transaction(state, n => { const next = realms[n.realm]; if (!debit(state, next.resource, next.cost)) return false;
      // Retain the legacy flag for existing saves/fast-forward eligibility, not as a paid gate.
      n.entered = true; n.realm++; n.highestRealm = Math.max(n.highestRealm, n.realm); n.lifetimeHighestRealm = lifetimeRealmLevel(n);
      if (manual) n.history.realm = Math.max(n.history.realm, n.realm); return true; });
  }
  function canBuy(state, key) {
    const a = abilities.find(a => a.key === key), n = get(state);
    return active(state) && !sealed(state) && !!a && n.entered && n.realm >= a.realm && !n.abilities[key] && canSpend(state, a.resource, a.cost);
  }
  function buy(state, key, manual = true) {
    if (!canBuy(state, key)) return false;
    const purchase = () => transaction(state, n => {
      const a = abilities.find(a => a.key === key); if (!debit(state, a.resource, a.cost)) return false;
      n.abilities[key] = true; if (manual) n.history.abilities[key] = true;
      if (key === "kongJieMie") {
        WIS.Core.Effects?.invalidate();
        WIS.Meta.TreasureProgress.reconcileRequirements(state);
      }
      return true;
    });
    // Mie can award retained progress. Its payment, ownership and every treasure
    // ledger must roll back together if even one recalculation fails.
    return key === "kongJieMie" ? WIS.Meta.TreasureLedger.transaction(state,purchase) : purchase();
  }
  // Shared by production sources/effects and the current-effect UI preview.
  const abilityMultiplierRules = Object.freeze({
    body: ["xianForce", .25], materialSpirit: ["xianForce", .1, 2],
    crystal: ["yuanForce", .2, 2.5], worldAura: ["yuanForce", .25],
    rules: ["yuanForce", .2, 3], divineArt: ["yuanForce", .25]
  });
  // Keep the old slope through the former cap, then continue logarithmically.
  // Value and first derivative match at the knee; Decimal math has no hard cap.
  function uncappedExponent(strength, knee) {
    return B.add(1, B.lte(strength,knee) ? strength
      : B.mul(knee,B.add(1,B.BN(B.div(strength,knee)).ln())));
  }
  // Same ln(1+x) function at every magnitude. The small-x series prevents
  // Decimal's represented 1+x from rounding to 1 and erasing positive income.
  function ln1p(value) {
    if(isQuantity(value))return B.mul(WIS.Core.AmountFormulas.logOnePlusRatio(value),Math.LN10);
    const x=B.BN(value);
    return B.lt(x,"1e-5")
      ? B.mul(x,B.add(B.sub(1,B.div(x,2)),B.sub(B.div(B.mul(x,x),3),B.div(B.pow(x,3),4))))
      : B.BN(B.add(1,x)).ln();
  }
  const log1p10 = value => isQuantity(value)?WIS.Core.Effects.productionMagnitude(value):B.div(ln1p(value),Math.LN10);
  function abilityMultiplier(state, key) {
    if (!has(state, key)) return 1;
    const pLog = () => B.add(1,logOnePlusRatio(fullAmount(state,"nieForce"),"1e4"));
    const nLog = () => log1p10(fullAmount(state,"universeCoefficient"));
    const oLog=()=>log1p10(WIS.Core.Amount?.enabled()?WIS.Meta.Treasures.quantity(state,'originImprint'):WIS.Meta.Treasures.count(state,'originImprint'));
    if (key === "innerWorld") {const stock=fullAmount(state,"nieForce"),inner=isQuantity(stock)&&WIS.Core.Amount.wordView(stock).length>1?logOnePlusRatio(stock,"1e4"):log1p10(divided(stock,"1e4"));return B.sqrt(B.add(1,log1p10(inner)));}
    if (key === "spiritualGod") return 5;
    if (key === "spokenLaw") return B.pow(pLog(),1.5);
    if (key === "mergeHeaven") return B.pow(B.add(1,B.mul(10,nLog())),.5);
    if (key === "followLaw") return B.add(1,B.mul(.2,ln1p(B.div(nLog(),2))));
    if (key === "zunYang") return B.add(1,B.mul(.35,ln1p(nLog())));
    if (key === "virtualOrigin") return B.add(1,B.mul(.3,ln1p(oLog())));
    if (key === "daoWuYa") return daoWuYaExponent(state);
    if (key === "daoYuan") return 2;
    if (key === "originMultiverse") return B.add(1,B.mul(.5,ln1p(oLog())));
    if (key === "huangTian") {
      if (!tenthStepActive(state)) return B.ONE;
      const logStock = log1p10(fullAmount(state, "infiniteBoxCoefficient"));
      return B.add(1, B.mul(2, B.div(logStock, B.add(2, logStock))));
    }
    if (["eternalMultiverse","tierNie","tierTranscendence"].includes(key)) {
      const H=WIS.Meta.HighMultiverse;
      if (!H.active(state)) return B.ONE;
      if (key === "eternalMultiverse") {
        const best=H.highest(state), l=WIS.Core.Amount?.enabled()?log1p10(WIS.Core.Amount.field(best,'coefficient')):B.log10(B.add(1,best.coefficient));
        // Bounded coefficient term makes every higher tier at least as strong,
        // even when promotion roots an enormous coefficient down near one.
        return B.pow10(B.add(B.sub(H.orderValue(best.order),3),B.div(l,B.add(1,l))));
      }
      const k=H.orderValue(H.get(state).order);
      return key === "tierNie" ? B.pow(B.sub(k,1),2) : uncappedExponent(B.mul(.025,B.sub(k,2)),.5);
    }
    if (key === "originBody") return 3;
    if (key === "kongNieZhang") return 10;
    if (key === "kongLingYuan") return 100;
    const rule = abilityMultiplierRules[key];
    if (!rule || !has(state, key)) return 1;
    const [resource,exponent,weight=1]=rule;
    const stock=fullAmount(state,resource);
    const weighted=weight===1 ? stock : isQuantity(stock) ? WIS.Core.Amount.scale(stock,weight) : B.mul(stock,weight);
    return powerOnePlusRatio(weighted,1,exponent);
  }
  const yuanCrystalMultiplier = state => WIS.Meta.Treasures.affineValue(state,"yuanCrystal",.01,1);
  const immortalAchievementMultiplier = state => WIS.Meta.Achievements?.greatHeavenlyVenerableMultiplier(state) ?? B.ONE;
  const yuanFromXian = x => B.add(1000,powerOnePlusRatio(x,"1e8",.75));
  const thirdStepActive = state => active(state) && !sealed(state) && get(state).realm >= 7;
  const fourthStepActive = state => active(state) && !sealed(state) && get(state).realm >= 11;
  const fifthStepActive = state => active(state) && !sealed(state) && get(state).realm >= 12;
  const tenthStepActive = state => active(state) && !sealed(state) && get(state).realm >= tenthRealm;
  // Globally smooth production and stock decay; no gameplay threshold/cap.
  const compressUniverseRate = rate => B.mul(10,ln1p(ln1p(B.div(rate,10))));
  const universeStockDecay = stock => powerOnePlusRatio(stock,1000,.5);
  const universeGainMultiplier = state => B.mul(B.mul(abilityMultiplier(state,"innerWorld"),abilityMultiplier(state,"zunYang")),abilityMultiplier(state,"virtualOrigin"));
  const stockAdjustedRate = (base,stock,multiplier=B.ONE) => WIS.Core.StableProductQuotient.evaluate([base,multiplier],[universeStockDecay(stock)]);
  const highMultiverseRawRate = state => fifthStepActive(state)
    ? compressUniverseRate(powerRatio(fullAmount(state,"nieForce"),"1e12",.25)) : B.ZERO;
  const daoWuYaExponent = state => fourthStepActive(state) && has(state,"daoWuYa")
    ? B.add(1,B.mul(.5,ln1p(B.div(log1p10(fullAmount(state,"multiverseCoefficient")),2)))) : B.ONE;
  const applyDaoWuYa = (state,gain) => B.gt(gain,1) ? B.pow(gain,daoWuYaExponent(state)) : gain;
  const multiverseRate = state => fourthStepActive(state) ? powerRatio(fullAmount(state,"universeCoefficient"),1000,.5) : B.ZERO;
  const infiniteBoxRate = state => tenthStepActive(state)
    ? B.mul(powerRatio(fullAmount(state, "nieForce"), "1e270", .25), logOnePlusRatio(fullAmount(state, "universeCoefficient"), 1000))
    : B.ZERO;
  // Only applied to active third-step income, before 道无涯 and the global gain exponent.
  function nieTrainingMultiplier(state) {
    const n = get(state);
    if (n.realm >= 12) return 1;
    return lifetimeRealmLevel(n) >= 12 ? 1000 : 10;
  }
  function thirdStepRates(state,quote=(_key,fn)=>fn()) {
    let nieForce = B.ZERO, universeCoefficient = B.ZERO;
    const multi=()=>quote('multiverseCoefficientBase',()=>multiverseRate(state));
    if (!thirdStepActive(state)) return { nieForce, universeCoefficient, multiverseCoefficient:multi() };
    nieForce = quote('nieForceBase',()=>{
      const rate=B.add(10000,powerRatio(fullAmount(state,"yuanForce"),"1e16",.25));
      const adjusted=B.mul(rate,B.mul(abilityMultiplier(state,"spiritualGod"),abilityMultiplier(state,"mergeHeaven")));
      return B.mul(adjusted,B.mul(abilityMultiplier(state,"eternalMultiverse"),abilityMultiplier(state,"tierNie")));
    });
    if (has(state,"emptyGate")) universeCoefficient = quote('universeCoefficientBase',()=>{
      // Fitted before the existing ability multipliers and stock decay. Targets use N=1e6.
      const stock=fullAmount(state,"nieForce"),batch=WIS.Core.Effects.rateBatch(state);
      const curve=()=>B.mul(.001922018,WIS.Core.Formulas.smoothPowerSoftcap(log1p10(stock),47.061424,3.926173,.932658619,8));
      return batch?batch.derive('emptyGate',[stock],curve):curve();
    });
    nieForce = quote('nieForce',()=>{
      const multiplier = B.mul(immortalAchievementMultiplier(state), nieTrainingMultiplier(state));
      const rate=applyDaoWuYa(state, B.mul(nieForce, multiplier));
      return has(state,"huangTian") && B.gt(rate,1)?B.pow(rate,abilityMultiplier(state,"huangTian")):rate;
    });
    return { nieForce, universeCoefficient, multiverseCoefficient:multi() };
  }
  function originProgressGain(state) { return WIS.Core.Penalties.cultivationGain(state,B.mul(B.mul("1e-5",abilityMultiplier(state,"originBody")),abilityMultiplier(state,"kongNieZhang"))); }
  function awardOrigin(state, gains) {
    if (!has(state,"virtualOrigin") || !B.gt(gains?.nieForce ?? 0,0)) return;
    WIS.Meta.TreasureProgress.advanceFixed(state,"originImprint",gains.nieForce,
      { eligible:true, gain:WIS.Meta.TreasureProgress.unitGain(state,'originImprint'), award:WIS.Meta.Treasures.getTreasureAwardMultiplier(state,"originImprint") });
  }
  function shengIncome(state) {
    if (!has(state,"kongXuanSheng")) return {rate:B.ZERO};
    const A=WIS.Core.Amount;
    if (A?.enabled()) {
      const quantityRate=WIS.Core.Penalties.cultivationGain(state,WIS.Meta.Treasures.quantity(state,'originImprint'));
      return {rate:A.project(quantityRate),quantityRate};
    }
    return {rate:WIS.Core.Penalties.cultivationGain(state,B.BN(WIS.Meta.Treasures.count(state,'originImprint')))};
  }
  function captureSheng(state) {
    const income=shengIncome(state);
    return {...income,keys:B.gt(income.rate,0) ? WIS.Core.Runtime.withState(state,()=>shengKeys.filter(key => WIS.Meta.TreasureProgress.qualification(state,key) === null)) : []};
  }
  function awardSheng(state, seconds, frozen = captureSheng(state)) {
    WIS.Core.Runtime.assertMutable();
    if (!Number.isFinite(seconds) || seconds < 0 || !B.isFiniteBN(frozen.rate) || B.lt(frozen.rate,0)) throw Error("空玄·生结算无效");
    if (!(seconds > 0) || !B.gt(frozen.rate,0) || !frozen.keys.length) return;
    if(WIS.Core.Amount?.enabled()){
      const A=WIS.Core.Amount,F=WIS.Core.FiniteProgress,rate=A.from(frozen.quantityRate??frozen.rate),gain=A.scale(rate,seconds);
      if(!B.eq(A.project(rate),frozen.rate))throw Error('Sheng frozen rate projection mismatch');
      const closed=WIS.Meta.ClosedTreasures;
      const apply=award=>transaction(state,n=>{
        // The gain is fixed for this invocation. Canonical Amount identity
        // includes every prior low word; only equal full inputs share work.
        const completed=new Map();let emptyPoint=null;
        for(const key of frozen.keys){if(!shengKeys.includes(key))throw Error('Unknown Sheng reward');
          const point=n.shengProgress[key]||(emptyPoint || (emptyPoint = F.create(1))),prior=F.quantity(point);
          let result=completed.get(prior);
          if(!result){const total=A.add(prior,gain),whole=A.integerPart(total);result={whole,fraction:A.subtract(total,whole),point:null};}
          if(A.compare(result.whole,0)>0)award(key,result.whole);
          const next=result.point||F.create(1,result.fraction);n.shengProgress[key]=next;
          // Only internally confirmed immutable points can be shared. Other
          // representations keep the original per-field construction path.
          if(F.isCanonical?.(next))result.point=next;
          if(completed.size<shengKeys.length)completed.set(prior,result);
        }
      });
      if(closed?.enabled(state))return closed.shengTransaction(state,apply);
      return WIS.Meta.TreasureLedger.transaction(state,()=>apply((key,amount)=>
        WIS.Meta.Treasures.add(state,key,amount,{applyAwardMultiplier:false})));
    }
    const gain = B.mul(frozen.rate,seconds), F = WIS.Core.FiniteProgress, ledger = L();
    if (!B.isFiniteBN(gain)) throw Error("空玄·生收益无法表示");
    // Frozen source eligibility is deliberately not read again after natural
    // loot. Each treasure owns its fractional remainder, including across saves.
    return WIS.Meta.TreasureLedger.transaction(state,()=>transaction(state,n=>{
      for (const key of frozen.keys) {
        if (!shengKeys.includes(key)) throw Error("空玄·生宝物来源无效");
        const point = n.shengProgress[key] || F.create(1);
        const total = ledger.add([1,B.BN(point.remaining).neg(),point.carry],[gain]);
        let amount = ledger.value(total).floor();
        // Projected flooring may land on an adjacent integer. Compare the
        // bounded exact words before paying; never forgive a per-frame epsilon.
        if (ledger.compare(total,[amount]) < 0) amount = B.sub(amount,1);
        const adjacent = B.add(amount,1);
        if (B.gt(adjacent,amount) && ledger.compare(total,[adjacent]) >= 0) amount = adjacent;
        const fraction = ledger.subtract(total,[amount]);
        if (ledger.sign(fraction) < 0 || ledger.compare(fraction,[1]) >= 0) throw Error("空玄·生整数边界无法表示");
        const remaining = ledger.value(ledger.subtract([1],fraction));
        const carry = ledger.value(ledger.subtract(fraction,ledger.subtract([1],[remaining])));
        if (B.gt(amount,0)) WIS.Meta.Treasures.add(state,key,amount,{applyAwardMultiplier:false});
        n.shengProgress[key] = F.record(1,remaining,carry);
      }
    }));
  }
  function rawRates(state,quote=(_key,fn)=>fn()) {
    let xianForce = B.ZERO, yuanForce = B.ZERO;
    const infiniteBoxCoefficient = quote('infiniteBoxCoefficient',()=>infiniteBoxRate(state));
    if (!has(state, "xianForce") && !has(state, "yuanForce")) return { xianForce, yuanForce, infiniteBoxCoefficient, ...thirdStepRates(state,quote) };
    if (has(state, "xianForce")) xianForce=quote('xianForceBase',()=>{
      let value = B.mul("2e4", B.add(1, logOnePlusRatio(WIS.Core.Amount?.enabled()?WIS.Core.Resources.readExact('cultivation.immortal.immortalPower',state):state.immortalPower,"1e40")));
      if (has(state, "materialSpirit")) value = B.mul(value, abilityMultiplier(state, "materialSpirit"));
      if (has(state, "rules")) value = B.mul(value, abilityMultiplier(state, "rules"));
      return value;
    });
    if (has(state, "yuanForce")) yuanForce=quote('yuanForceBase',()=>{
      let value = yuanFromXian(fullAmount(state, "xianForce"));
      if (has(state, "crystal")) value = B.mul(value, abilityMultiplier(state, "crystal"));
      if (has(state, "worldAura")) value = B.mul(value, abilityMultiplier(state, "worldAura"));
      return value;
    });
    const achievement=immortalAchievementMultiplier(state);
    return { xianForce:quote('xianForceDao',()=>applyDaoWuYa(state,B.mul(xianForce,achievement))),
      yuanForce:quote('yuanForceDao',()=>applyDaoWuYa(state,B.mul(B.mul(yuanForce,achievement),yuanCrystalMultiplier(state)))),
      infiniteBoxCoefficient, ...thirdStepRates(state,quote) };
  }
  function rates(state,income=null,mergeUniverse=false) {
    const quote=(key,fn)=>income?income(key,fn,()=>B.ZERO):fn();
    const raw = rawRates(state,quote),A=WIS.Core.Amount,penalized=key=>A?.enabled()?A.project(WIS.Core.Penalties.applyGoogolPenalty(key,fullAmount(state,key),A.from(raw[key]),state)):WIS.Core.Penalties.applyGoogolPenalty(key,amount(state,key),raw[key],state);
    const achievements = WIS.Meta.Achievements, boxExponent = achievements.infiniteBoxExponent(state);
    const boost=key=>WIS.Cultivation.Martial.coefficientBoost(state,key);
    const universe = quote('universeCoefficient',()=>stockAdjustedRate(raw.universeCoefficient,fullAmount(state,"universeCoefficient"),B.mul(universeGainMultiplier(state),boost('universeCoefficient'))));
    const multiverse = quote('multiverseCoefficient',()=>stockAdjustedRate(compressUniverseRate(raw.multiverseCoefficient),fullAmount(state,"multiverseCoefficient"),boost('multiverseCoefficient')));
    const result = {
      xianForce:quote('xianForce',()=>penalized('xianForce')),yuanForce:quote('yuanForce',()=>penalized('yuanForce')),
      nieForce:raw.nieForce,
      universeCoefficient:mergeUniverse?universe:achievements.applyInfiniteBoxReward(universe, boxExponent),
      multiverseCoefficient:mergeUniverse?multiverse:achievements.applyInfiniteBoxReward(multiverse, boxExponent),
      infiniteBoxCoefficient:raw.infiniteBoxCoefficient
    };
    const exponent = WIS.Core.Penalties.cultivationGainExponent(state);
    if (exponent === 1) return result;
    for (const key of resourceKeys) {
      if(mergeUniverse&&WIS.Meta.UniverseCoefficients.keys.includes(key))continue;
      result[key] = quote(key+'Exponent',()=>WIS.Core.Penalties.applyCultivationGain(result[key], exponent));
    }
    return result;
  }
  function intervalSupport(){return WIS.Simulation.LegacySettlementCheckpoints.retired();}
  function discreteYuanModel(){return WIS.Simulation.LegacySettlementCheckpoints.retired();}
  function plan(state, seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) throw Error("修真道结算时长无效");
    const r = WIS.Meta.UniverseCoefficients.rates(state),factor=WIS.Simulation.Compensation.incomeFactor(state);
    if(WIS.Core.Amount?.enabled()){
      const A=WIS.Core.Amount,duration=A.scale(seconds,factor),quantities=Object.fromEntries(resourceKeys.map(k=>[k,A.multiply(r[k],duration)]));
      return {...Object.fromEntries(resourceKeys.map(k=>[k,A.project(quantities[k])])),quantities};
    }
    return Object.fromEntries(resourceKeys.map(k => [k, B.mul(r[k], seconds * factor)]));
  }
  function prepareResource(e,k,gains){
        const gain = gains[k] ?? B.ZERO;
        if (!B.isFiniteBN(gain) || B.lt(gain, 0)) throw Error("修真道新增收益无效，未提交");
        let income = WIS.Core.Amount?.enabled()&&gains.quantities?.[k]?WIS.Core.Amount.wordView(gains.quantities[k]):[gain];
        const repeat = gains.repeat?.[k];
        if (repeat) {
          if (!Number.isSafeInteger(repeat.count) || repeat.count < 1 || !B.isFiniteBN(repeat.term) || B.lt(repeat.term,0) ||
              !B.eq(B.mul(repeat.term,repeat.count),gain)) throw Error("修真道重复收益计划无效，未提交");
          income = [`${repeat.term}*${repeat.count}`];
        }
        if(WIS.Core.Amount?.enabled())WIS.Core.Amount.recordCredit(e,null,{ledgerIncome:income});
        else {
          write(e, L().add(words(e), income));
          write(e, L().add(words(e, "total"), income), "total");
          e.peak = B.max(e.peak, e.amount);
        }
    return e;
  }
  function prepare(state, gains) {
    if (gains && resourceKeys.some(k => !B.isFiniteBN(gains[k] ?? 0) || B.lt(gains[k] ?? 0, 0)))
      throw Error("修真道新增收益无效，未提交");
    if (!gains || resourceKeys.every(k => B.eq(gains[k] ?? 0, 0))) return get(state);
    const original=get(state),resources={...original.resources};
    for(const k of resourceKeys)resources[k]=prepareResource({...resourceEntry(state,k)},k,gains);
    return {...original,resources};
  }
  function prepareOperation(state,gains){
    const perform=()=>prepare(state,gains);if(!WIS.Core.Amount?.enabled()||!gains)return perform;
    const Q=WIS.Core.Resources,C=WIS.Core.CertifiedRankMath,original=get(state),owner=state.cultivation.systems.immortal,source=owner.xiuzhen,resourceOwner=original.resources,quantityOwner=gains.quantities,repeatOwner=gains.repeat;
    const gainCurrent=Q.numericInputCurrent(gains,resourceKeys),quantities=resourceKeys.map(k=>quantityOwner?.[k]),quantityChecks=quantities.map(value=>Q.quantityInputCurrent(value)),entries=resourceKeys.map(k=>resourceEntry(state,k)),entryChecks=entries.map(e=>Q.numericInputCurrent(e,['amount','residual','total','totalResidual','peak','peakResidual','incomePool'])),repeats=resourceKeys.map(k=>repeatOwner?.[k]),repeatChecks=repeats.map(row=>row?Q.numericInputCurrent(row,['term','count']):()=>true);
    const current=()=>state.cultivation.systems.immortal===owner&&owner.xiuzhen===source&&original.resources===resourceOwner&&gains.quantities===quantityOwner&&gains.repeat===repeatOwner&&gainCurrent()&&resourceKeys.every((k,i)=>resourceEntry(state,k)===entries[i]&&entryChecks[i]()&&quantityOwner?.[k]===quantities[i]&&quantityChecks[i]()&&repeatOwner?.[k]===repeats[i]&&repeatChecks[i]());
    return Q.privateOperation(state,perform,()=>C.task('xiuzhen-resource-preparation',function*(){
      if(resourceKeys.some(k=>!B.isFiniteBN(gains[k]??0)||B.lt(gains[k]??0,0)))throw Error('修真道新增收益无效，未提交');
      if(resourceKeys.every(k=>B.eq(gains[k]??0,0)))return original;
      const resources={...original.resources};
      for(const k of resourceKeys)resources[k]=yield ()=>prepareResource({...resourceEntry(state,k)},k,gains);
      return {...original,resources};
    }),result=>result,current);
  }
  function commit(state, gains) {
    const n = prepare(state, gains);
    awardOrigin(state,gains);
    if (n !== get(state)) { installPrepared(state,n); WIS.Core.Effects?.invalidate(); }
  }
  // The registry requests deferred values; direct callers retain numeric descriptors.
  function effects(state, { deferValues = false } = {}) {
    if (!active(state) || sealed(state) || (!get(state).entered && !yinYang(state))) return [];
    const effect = (id, target, layer, value) => ({ id: "xiuzhen-" + id, name: abilities.find(a => a.key === id)?.name || "阴虚阳实",
      group: "修真道", target, layer, value:deferValues?value:(typeof value==="function"?value(state):value), valueAt:typeof value==="function"?value:null, dynamicResources:({body:["xianForce"],rules:["yuanForce"],divineArt:["yuanForce"],spokenLaw:["nieForce"],followLaw:["universeCoefficient"],tierTranscendence:["highMultiverseCoefficient"]})[id]||[] });
    const result = [effect("intent", "power", "regionExponent", has(state, "intent") ? 1.05 : 1),
      effect("spirit", "mana", "regionExponent", has(state, "spirit") ? 1.05 : 1),
      effect("body", "joules", "regionMultiplier", current=>abilityMultiplier(current, "body")),
      effect("rules", "immortalPower", "regionMultiplier", current=>abilityMultiplier(current, "rules")),
      effect("divineArt", "power", "regionMultiplier", current=>abilityMultiplier(current, "divineArt"))];
    for (const target of ["joules","power"]) {
      result.push(effect("spokenLaw",target,"regionMultiplier",current=>abilityMultiplier(current,"spokenLaw")));
      result.push(effect("followLaw",target,"regionExponent",current=>abilityMultiplier(current,"followLaw")));
      result.push(effect("tierTranscendence",target,"regionExponent",current=>abilityMultiplier(current,"tierTranscendence")));
    }
    if (yinYang(state)) for (const key of ["joules", "power"])
      result.push(effect("yinYang-" + key, key, "regionExponent", .85));
    return result;
  }
  const views = new WeakMap();
  function abilityView(state) {
    // Read-only evaluation view: stored ownership and save serialization never change.
    if (views.has(state)) return views.get(state);
    const view = new Proxy(state, { get(target, key) {
      const value = Reflect.get(target, key);
      // Only 化凡 seals lower-path abilities; infinite Qi keeps its own progression.
      if (qiPathSealed(target) && key !== "naturalTreasureLevel" &&
          Object.prototype.hasOwnProperty.call(target.cultivation?.systems?.immortal?.abilities || {}, key))
        return typeof value === "boolean" ? false : 0;
      return value;
    } });
    views.set(state, view); return view;
  }
  function softcapRemoved(state, stage) {
    if (sealed(state)) return false;
    const level = { "星系": 4, "超星系团": 5, "宇宙结构": 6 }[stage.name];
    if (WIS.Core.Config.challenges[state.activeChallenge]?.reapplySoftcaps?.includes(stage.name)) return false;
    return !!level && get(state).highestRealm >= level;
  }
  // The private and shared ledgers retain their totals through system resets.
  // Only infinity clears them. Keep closed runs out of the spendable ledger.
  function normalizeStatistics(raw) {
    const A=WIS.Core.Amount, result={};
    const valid=row=>row && typeof row==="object" && !Array.isArray(row);
    if(!valid(raw))throw Error("修真统计格式无效");
    if(raw.partial===true)result.partial=true;
    for(const key of resourceKeys) {
      if(raw[key]===undefined)continue;
      if(!valid(raw[key]))throw Error("修真资源统计格式无效");
      const row=result[key]={};
      for(const field of ["peak","total"]) {
        if(!A?.enabled()){row[field]=nonnegative(raw[key][field]);continue;}
        const value=A.field(raw[key],field);
        if(A.compare(value,0)<0)throw Error("修真统计不能为负");
        Object.assign(row,A.boundedFieldParts(value,field));
      }
    }
    return result;
  }
  function incompleteStatistics(s) {
    const past=s.meta.statistics.xiuzhenHistory;
    return past ? past.partial===true : WIS.Meta.Infinity.get(s).rebirthCount>0;
  }
  function resourceRecord(s,key,lifetime=false) {
    const row=resourceEntry(s,key), past=lifetime && s.meta.statistics.xiuzhenHistory?.[key];
    const A=WIS.Core.Amount;
    if(!A?.enabled())return {peak:B.max(past?.peak||0,B.max(row.peak,row.amount)),total:B.add(past?.total||0,row.total)};
    const max=(a,b)=>A.compare(a,b)>0?a:b;
    const peak=max(A.field(row,"peak"),A.field(row)),total=A.field(row,"total");
    return past ? {peak:max(peak,A.field(past,"peak")),total:A.add(total,A.field(past,"total"))} : {peak,total};
  }
  function archiveStatistics(s) {
    const A=WIS.Core.Amount, result=incompleteStatistics(s)?{partial:true}:{};
    for(const key of resourceKeys) {
      const {peak,total}=resourceRecord(s,key,true);
      if(A?.enabled()){
        if(A.compare(peak,0)>0||A.compare(total,0)>0)
          result[key]={...A.boundedFieldParts(peak,"peak"),...A.boundedFieldParts(total,"total")};
      }else if(B.gt(peak,0)||B.gt(total,0))result[key]={peak,total};
    }
    return result;
  }
  function retainRecords(n,previous) {
    const old=get(previous);
    n.history = normalize(old).history; n.highestRealm = old.highestRealm; n.lifetimeHighestRealm = lifetimeRealmLevel(old);
    for (const key of resourceKeys) for (const field of ["total", "totalResidual", "spent", "spentResidual", "peak",...(WIS.Core.Amount?.enabled()?["peakResidual"]:[])])
      n.resources[key][field] = Array.isArray(resourceEntry(previous,key)[field]) ? resourceEntry(previous,key)[field].slice() : resourceEntry(previous,key)[field]??(field==='peakResidual'?[]:B.ZERO);
    n.manaSpent = old.manaSpent; n.manaSpentResidual = old.manaSpentResidual.slice();
  }
  function reset(state, previous, profile, challengeKey) {
    if (profile === "infinity") {
      state.meta.statistics.xiuzhenHistory=archiveStatistics(previous);
      const n = fresh();
      const old = normalize(get(previous));
      n.history = old.history; n.lifetimeHighestRealm = old.lifetimeHighestRealm;
      installPrepared(state,n);
      return;
    }
    if (profile === "scatter") return; // same lower-tier retention as other retained abilities
    const old = get(previous), n = fresh();
    retainRecords(n,previous);
    if (challengeKey === "yinVoidYangReal" && old.abilities.yuanForce) n.abilities.yuanForce = true;
    installPrepared(state,n);
  }
  function automation(state, kind) {
    const n = get(state), isRealm = kind === "realm";
    if (!active(state) || sealed(state) || !(isRealm ? state.immortalRealmAutomationEnabled && state.unlockedAchievements?.bodyIntegration
      : state.immortalAbilityAutomationEnabled && state.unlockedAchievements?.infantSpirit)) return 0;
    const candidates = isRealm ? realms.map(r => ({ id: "realm-" + r.level, resourceKey: r.resource, cost: r.cost,
        available: unlocked(state) && n.realm === r.level - 1 && n.history.realm >= r.level &&
          breakthroughPrerequisites(state, r), run: () => breakthrough(state, false) }))
    : abilities.map(a => ({ id: a.key, resourceKey: a.resource, cost: a.cost,
      available: n.entered && n.realm >= a.realm && !n.abilities[a.key] && !!n.history.abilities[a.key], run: () => buy(state, a.key, false) }));
    if (WIS.Simulation.FixedSegment?.collectCandidates?.("xiuzhen-" + kind,
      candidates.map(c => ({ available: () => c.available, currentTreasureProgress:c.id === "kongJieMie",
        runOn: current => isRealm ? breakthrough(current, false) : buy(current, c.id, false)
      })), "mana", candidates.length)) return 0;
    const audit = WIS.Simulation?.FastForward?.auditCandidates;
    if (audit) { audit.push(...candidates.map(c => ({ ...c, id: "xiuzhen-" + c.id, kind, run: undefined }))); return 0; }
    let changes = 0;
    // Re-enter after a purchase to recompute live qualification and balances.
    const next = candidates.filter(c => c.available && canSpend(state, c.resourceKey, c.cost))
      .sort((a, b) => a.resourceKey.localeCompare(b.resourceKey) || B.BN(a.cost).cmp(b.cost))[0];
    if (next?.run()) changes = 1 + automation(state, kind);
    return changes;
  }
  WIS.Cultivation.Xiuzhen = Object.freeze({ retainRecords, resourceRecord, normalizeStatistics, incompleteStatistics, lifetimeRealmLevel, resourceEntry,installPrepared,validate, realms, abilities, resourceKeys, labels, fresh, normalize, restoreCheckpointResources, get, statisticsRealmName, statisticsScaleName, reachedInfiniteBox, unlocked, available, active,
    sealed, qiPathSealed, yinYang, has, amount, quantity,words, availableWords, canSpend, fifthStepMinimum, meetsFifthStepMinimum, firstOrderGate, canBreakthrough, breakthrough,
    canBuy, buy, tenthStepActive, fifthStepActive, highMultiverseRawRate, fourthStepActive, daoWuYaExponent, applyDaoWuYa, multiverseRate, abilityMultiplier, yuanCrystalMultiplier, thirdStepActive, thirdStepRates, nieTrainingMultiplier, originProgressGain, awardOrigin, shengIncome, captureSheng, awardSheng, rawRates, rates, intervalSupport, discreteYuanModel, plan, prepare, prepareOperation, commit, effects, abilityView, softcapRemoved, reset, automation,
    universeGainMultiplier,stockAdjustedRate,compressUniverseRate,
    universeStockMultiplier(state,key) { return B.div(1,universeStockDecay(fullAmount(state,key))); },
    spendMana(state, cost) { return transaction(state, () => debit(state, "mana", cost)); },
    spendResource(state, key, cost) { return transaction(state, () => debit(state, key, cost)); } });
}(window.WIS));
