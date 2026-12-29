(function defineEffectCollector(WIS) {
  "use strict";

  const { BN, ZERO, ONE, isDecimal, isFiniteBN, isNaNBN, add, mul, div, pow, eq, lt, max: maxBN } = WIS.Core.BigNum;

  const providers = new Map();
  const excludedProvidersByTarget = new Map();
  const queriesByTarget = new Map();
  const highestPowerDependencies = new Map();
  function supportsHighestPowerEvaluation() {
    return providers.size > 0 && highestPowerDependencies.size === providers.size;
  }
  const invalidEffects = new Map();
  const MAX_INVALID_EFFECT_RECORDS = 100;
  let tickSnapshot = null;
  let frozenState = null, frozenMemo = null;
  function memoFrozen(key,compute,state=WIS.Core.Runtime.getState()){
    if(!frozenMemo||canonical(state)!==frozenState)return compute();
    if(!frozenMemo.has(key)){WIS.Simulation?.Profiler?.record("effectsMemoMiss");frozenMemo.set(key,WIS.Simulation?.Profiler?WIS.Simulation.Profiler.expression(key,"shared",compute):compute());}
    else WIS.Simulation?.Profiler?.record("effectsMemoHit");
    return frozenMemo.get(key);
  }
  // Resume only unfinished pure stages owned by the existing frozen candidate.
  // A suspended thunk is retried outside its generator; completed prefixes stay put.
  const frozenStepsKey=Symbol('frozen preparation steps');
  function runFrozenSteps(state,key,factory){
    const scope=tickSnapshot?.quantityContinuation&&canonical(state)===frozenState?frozenMemo:null;
    let tasks=scope?.get(frozenStepsKey);if(scope&&!tasks){tasks=new Map();scope.set(frozenStepsKey,tasks);}
    let job=tasks?.get(key);if(!job){job={iterator:factory(),next:null};tasks?.set(key,job);}
    // Only a yielded function can be retried in place. An exception from
    // iterator.next() closes the generator, even for a cooperative suspension.
    let reading=false;
    try{
      if(!job.next)job.next=job.iterator.next();
      while(!job.next.done){
        reading=true;
        const value=job.next.value();
        reading=false;
        job.next=job.iterator.next(value);
      }
      const result=job.next.value;tasks?.delete(key);return result;
    }catch(error){
      if(!reading||!WIS.Core.CertifiedRankMath?.isSuspension(error))tasks?.delete(key);
      throw error;
    }
  }
  const canonical = s => s === WIS.Core.Runtime?.state ? WIS.Core.Runtime.getState() : s;
  let evaluationState = null;
  let evaluationValues = null;
  const statistics = { providerCalls: 0, dynamicEvaluations: 0, effectScopeEntries: 0, effectScopeReuses: 0 };
  // Captured only on a real evaluation entry; same-frame checks allocate nothing.
  // Yield points need independent effect owners. Most posting and payment
  // steps perform no effect lookup. Materialize before the first query or
  // context export so an observer always receives a full, stable snapshot.
  const pendingSnapshot=Symbol('private settlement effects');
  function currentSnapshot(){
    if(tickSnapshot?.[pendingSnapshot])tickSnapshot=createSnapshot(tickSnapshot.state);
    return tickSnapshot;
  }
  function captureEvaluationContext() {
    return { snapshot: currentSnapshot(), state: frozenState, memo: frozenMemo, evaluationState, evaluationValues, revision: invalidationRevision };
  }
  function matchesEvaluationContext(context) {
    return context && context.snapshot === tickSnapshot && context.state === frozenState && context.memo === frozenMemo &&
      context.evaluationState === evaluationState && context.evaluationValues === evaluationValues && context.revision === invalidationRevision;
  }
  const dynamicResourceKeys = new Set(["joules", "power"]);
  const dynamicReadStates = new WeakMap(),dynamicReadOrigins=new WeakMap();

  function printableEffectValue(value) {
    try {
      if (value instanceof Error) return `${value.name}: ${value.message}`;
      if (isDecimal(value)) return value.toString();
      if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return String(value);
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }

  function reportInvalidEffect(effect, rawValue, error = null, phase = "value") {
    // A cooperative proof yield is control flow, not an invalid multiplier.
    // Preserve it before diagnostics/cache/quarantine can observe a fake value.
    if(WIS.Core.CertifiedRankMath?.isSuspension(error))throw error;
    tickSnapshot?.rateBatch?.discard();
    const provider = effect?.provider || currentSnapshot()?.byId.get(effect?.id)?.provider || "unknown-provider";
    const id = effect?.id || "unknown-effect";
    const key = `${provider}\u0000${id}\u0000${phase}`;
    const previous = invalidEffects.get(key);
    const record = {
      provider,
      id,
      name: effect?.name || id,
      target: effect?.target || "unknown",
      layer: effect?.layer || "unknown",
      phase,
      value: printableEffectValue(rawValue),
      error: error ? printableEffectValue(error) : "",
      count: (previous?.count || 0) + 1
    };
    if (!previous && invalidEffects.size >= MAX_INVALID_EFFECT_RECORDS) {
      const oldestKey = invalidEffects.keys().next().value;
      invalidEffects.delete(oldestKey);
    }
    invalidEffects.set(key, record);
    // A missing proof is a failed settlement input, never the neutral value
    // of a successfully evaluated multiplier. Legacy quarantine stays intact.
    if(WIS.Core.Amount?.enabled()&&error&&(/^(amount-|rank-cost-|rank-budget-)/.test(error.code||'')||error.code==='formula-representation'||error instanceof WIS.Core.SignedLedger.LedgerError))throw error;
    if (!previous && typeof console !== "undefined" && typeof console.error === "function") {
      console.error("[WIS] 已隔离非法效果值", record);
    }
    return record;
  }

  function activeChallenge(state) {
    return state?.meta?.challenges?.activeChallenge ?? state?.activeChallenge ?? null;
  }

  function galaxyCompletionCount(state) {
    const completions = state?.meta?.challenges?.challengeCompletions ?? state?.challengeCompletions;
    return Math.max(0, Number(completions?.galaxy) || 0);
  }

  function effectTreasureBalanceCount(source, key) {
    if (source?.meta?.treasures && WIS.Meta.Treasures?.balance)
      return BN(WIS.Meta.Treasures.count(source,key));
    return maxBN(
      ZERO,
      BN(source?.meta?.treasures?.[key] ?? source?.treasureImprints?.[key] ?? ZERO)
    ).floor();
  }

  function galaxyDynamicResourceExponent(source = WIS.Core.Runtime?.getState?.()) {
    return memoFrozen('galaxyDynamicExponent',()=>{
    const treasureConfig = WIS.Core.Config.scaleTreasures?.cosmicFiber;
    const fallback = Number(WIS.Core.Config.challenges?.galaxy?.dynamicResourceExponent);
    if (!treasureConfig) return Number.isFinite(fallback) && fallback > 0 ? BN(fallback) : ONE;
    if(WIS.Core.Amount?.enabled()){
      const A=WIS.Core.Amount,F=WIS.Core.AmountFormulas,count=WIS.Meta.Treasures.quantity(source,'cosmicFiber');
      const calculate=()=>{
        const diminishing=F.powerRatio(A.add(count,treasureConfig.galaxyDecayScale),treasureConfig.galaxyDecayScale,treasureConfig.galaxyDecayExponent);
        return add(treasureConfig.galaxyBaseExponent,mul(treasureConfig.galaxyPerItemExponent,F.productQuotient([count],[diminishing])));
      };
      const batch=rateBatch(source);
      return batch?batch.derive('galaxyExponent',[count],calculate):calculate();
    }
    const count = effectTreasureBalanceCount(source, "cosmicFiber");
    const diminishing = pow(add(ONE, div(count, treasureConfig.galaxyDecayScale)), treasureConfig.galaxyDecayExponent);
    return add(
      treasureConfig.galaxyBaseExponent,
      div(mul(treasureConfig.galaxyPerItemExponent, count), diminishing)
    );
    },source);
  }

  function dynamicResourceValue(state, resourceKey) {
    const alreadyResolved = state && typeof state === "object"
      ? dynamicReadStates.get(state)
      : null;
    if (alreadyResolved?.has(resourceKey)) return state?.[resourceKey] ?? ZERO;
    const rawValue = state?.[resourceKey] ?? ZERO;
    if (!dynamicResourceKeys.has(resourceKey)) return rawValue;
    if (activeChallenge(state) === "galaxy") return ZERO;
    if (galaxyCompletionCount(state) < 1) return rawValue;
    return memoFrozen("dynamicResource:"+resourceKey+":"+String(rawValue),()=>pow(maxBN(ZERO, rawValue), galaxyDynamicResourceExponent(state)),state);
  }

  // Only the source query on a private segment start can reuse numeric nodes.
  // Probes, balance previews, costs and even later phases of the same segment
  // must not inherit the current rate evaluator.
  function withProductionRates(state,batch,read) {
    const snapshot=tickSnapshot,R=WIS.Core.Runtime;
    if(!snapshot?.quantityContinuation||snapshot.state!==canonical(state)||evaluationState||
       !R.isProjection()||R.getMathPolicy()!==batch.policy||!WIS.Core.Amount.enabled()||
       WIS.Core.BigNum.coordinateArithmetic.active()||R.hasResourceEvaluationOverride('highestPower',state))
      return read();
    const previous=snapshot.rateBatch,version=WIS.Core.AmountFormulas.capacityVersion();
    snapshot.rateBatch=batch;
    try{return read();}
    finally{
      snapshot.rateBatch=previous;
      if(WIS.Core.AmountFormulas.capacityVersion()!==version)batch.discard();
    }
  }
  function rateBatch(state) {
    return tickSnapshot?.rateBatch&&!evaluationState&&canonical(state)===frozenState
      ? tickSnapshot.rateBatch : null;
  }

  // Stock cells are read only while producing rates for this private
  // snapshot. A realized debit, a trial, or another snapshot cannot inherit
  // the table. Keep the whole Amount, including its signed residual.
  const openingKey=Symbol('production balances');
  function productionStock(state,entry){
    const A=WIS.Core.Amount;
    if(!rateBatch(state))return A.field(entry);
    let table=frozenMemo.get(openingKey);
    if(!table){table=new Map();frozenMemo.set(openingKey,table);}
    let value=table.get(entry);
    if(value===undefined){
      value=A.field(entry);
      table.set(entry,value);
    }
    return value;
  }

  function fixedOnlineQuantityMemo(source) {
    const R = WIS.Core.Runtime;
    if (!tickSnapshot?.quantityContinuation || canonical(source) !== frozenState ||
        R.getMathPolicy() !== R.MathPolicy.ONLINE_EXACT || WIS.Core.BigNum.coordinateArithmetic.active()) return null;
    return frozenMemo;
  }

  const magnitudeKey=Symbol('production magnitudes');
  // Scale, immortal and martial consumers share the adjusted quantity, never
  // a resource name. Mutable divisors are recaptured before every lookup.
  function productionMagnitude(value,scale=1){
    const {Runtime:R,Amount:A,AmountFormulas:F,BigNum:B}=WIS.Core;
    // The preparation snapshot and the later private quotes can share a
    // completed logarithm. Re-read the inputs, not the frozen game state.
    // The rank session drops its WeakMap on commit or cancellation.
    const candidate=R.isProjection()&&R.getMathPolicy()===R.MathPolicy.ONLINE_EXACT&&
      !B.coordinateArithmetic.active()&&WIS.Core.RankBudget?.Budget.activeSession();
    const memo=candidate?WIS.Core.RankExact.memo('production-magnitudes'):fixedOnlineQuantityMemo(R.getState());
    if(!memo||!A.enabled())return F.logOnePlusRatio(value,scale);
    const quantity=A.from(value),divisor=typeof scale==='number'?scale:A.from(scale);
    let rows=memo.get(magnitudeKey);
    if(!rows){rows=new WeakMap();memo.set(magnitudeKey,rows);}
    let row=rows.get(quantity);
    if(!row){row=new Map();rows.set(quantity,row);}
    const key=divisor===A.from(1)?1:divisor;
    let saved=row.get(key);
    if(!saved){
      const result=F.logOnePlusRatio(quantity,divisor);
      if(!isFiniteBN(result))return result;
      saved={sign:result.sign,layer:result.layer,mag:result.mag};
      row.set(key,saved);
    }
    return B.Decimal.fromComponents_noNormalize(saved.sign,saved.layer,saved.mag);
  }

  function dynamicResourceQuantity(source,resourceKey){
    const A=WIS.Core.Amount,R=WIS.Core.Runtime;source=canonical(source);while(dynamicReadOrigins.has(source))source=dynamicReadOrigins.get(source);
    if(!A)throw Error('Exact quantity module unavailable');
    if(!A.enabled())return A.from(dynamicResourceValue(source,resourceKey));
    if(R.hasResourceEvaluationOverride(resourceKey,source))return R.evaluationQuantity(resourceKey,source);
    // The private memo shares the current stock within one start snapshot.
    // Across starts, compare both the complete stock and the fiber exponent.
    // The override above belongs to a probe and must bypass both caches.
    const batch=rateBatch(source);
    const memo=batch?frozenMemo:fixedOnlineQuantityMemo(source);
    const key = 'fixed.dynamicQuantity.' + resourceKey;
    if (memo?.has(key)) return memo.get(key);
    const value = resourceKey === 'highestPower' ? WIS.Core.State.readStatistic(source, resourceKey)
      : WIS.Simulation.ResourceGroups.readExact(source, resourceKey);
    if (value === null) throw Object.assign(Error('Unknown dynamic quantity: '+resourceKey),{code:'amount-adapter-required'});
    let result = value;
    if (dynamicResourceKeys.has(resourceKey)) {
      if (activeChallenge(source) === 'galaxy') result = A.from(0);
      else if (galaxyCompletionCount(source) >= 1) {
        const exponent=galaxyDynamicResourceExponent(source);
        const calculate=()=>A.from(WIS.Core.AmountFormulas.power(value,exponent));
        result=batch?batch.derive('galaxy:'+resourceKey,[value,exponent],calculate):calculate();
      }
    }
    memo?.set(key, result);
    return result;
  }

  function effectDynamicResources(effect) {
    if (!Array.isArray(effect?.dynamicResources)) return [];
    return [...new Set(effect.dynamicResources.filter((key) => dynamicResourceKeys.has(key)))];
  }

  function dynamicReadState(resources, state) {
    if (resources.length === 0 || !state || typeof state !== "object") return state;
    const resourceSet = new Set(resources);
    const view = new Proxy(state, {
      get(target, property, receiver) {
        return resourceSet.has(property)
          ? dynamicResourceValue(target, property)
          : Reflect.get(target, property, receiver);
      }
    });
    dynamicReadStates.set(view, resourceSet);dynamicReadOrigins.set(view,state);
    return view;
  }

  function neutralEffectValue(effect) {
    if (effect?.dynamicNeutralValue !== undefined) return effect.dynamicNeutralValue;
    return effect?.layer?.endsWith("Additive") ? 0 : ONE;
  }

  function validEffectValue(effect, value, phase = "value") {
    if(typeof value==='number'&&value>=0&&Number.isFinite(value))return value;
    const supportedType = isDecimal(value) || typeof value === "number" ||
      (typeof value === "string" && value.trim() !== "");
    const decimal = supportedType ? BN(value) : ZERO;
    const multiplicativeLayer = !effect?.layer?.endsWith("Additive");
    if (!supportedType || !isFiniteBN(value) || isNaNBN(value) ||
      (multiplicativeLayer && lt(decimal, ZERO))) {
      reportInvalidEffect(effect, value, null, phase);
      return neutralEffectValue(effect);
    }
    return isDecimal(value) || typeof value === "string" ? decimal : value;
  }

  function evaluateEffectValue(effect, state, provider = effect?.value) {
    if (typeof provider !== "function") return provider;
    const resources = effectDynamicResources(effect);
    if (resources.length > 0 && activeChallenge(state) === "galaxy" &&
      effect.disableWhenDynamicResourcesSuppressed === true) {
      return neutralEffectValue(effect);
    }
    return provider(dynamicReadState(resources, state));
  }

  function register(id, provider, { highestPowerEffects = null, excludedTargets = [], targetQueries = {} } = {}) {
    if (!id || typeof provider !== "function" || providers.has(id)) throw new Error(`效果提供器无效或重复：${id}`);
    providers.set(id, provider);
    for (const [target, query] of Object.entries(targetQueries)) {
      const queries = queriesByTarget.get(target) || new Map();
      queries.set(id, query);
      queriesByTarget.set(target, queries);
    }
    for (const target of excludedTargets) {
      const excluded = excludedProvidersByTarget.get(target) || new Set();
      excluded.add(id);
      excludedProvidersByTarget.set(target, excluded);
    }
    if (Array.isArray(highestPowerEffects)) highestPowerDependencies.set(id, new Set(highestPowerEffects));
  }

  function resolvedEffect(effect, state, provider=effect.value, output=null) {
    let rawValue;
    try {
      rawValue = WIS.Simulation?.Profiler?.enabled()?WIS.Simulation.Profiler.expression("effect."+effect.id,effect.operationType||"multiplicative",()=>evaluateEffectValue(effect, state, provider)):evaluateEffectValue(effect, state, provider);
      const safeRawValue = validEffectValue(effect, rawValue, "raw");
      const adjust = WIS.Cultivation?.ImmortalLogic?.applyCelestialFiveDeclineToMultiplier;
      const adjustedValue = effect.celestialFiveDecline === true && typeof adjust === "function"
        ? adjust(safeRawValue, state?.immortalPower)
        : safeRawValue;
      return Object.assign(output||{...effect},{rawValue, value: validEffectValue(effect, adjustedValue)});
    } catch (error) {
      reportInvalidEffect(effect, rawValue, error, "evaluation");
      return Object.assign(output||{...effect},{rawValue, value: neutralEffectValue(effect)});
    }
  }

  function sameLiveResources(previous, state) {
    return previous
      && previous.joules === state?.joules
      && previous.power === state?.power
      && previous.highestPower === state?.highestPower
      && previous.mana === state?.mana
      && previous.immortalPower === state?.immortalPower
      && (frozenState===canonical(state) || (previous.activeChallenge === activeChallenge(state)
      && previous.galaxyCompletions === galaxyCompletionCount(state)
      && eq(previous.cosmicFiberCount, effectTreasureBalanceCount(state, "cosmicFiber"))));
  }

  function liveResources(state) {
    return {
      joules: state?.joules,
      power: state?.power,
      highestPower: state?.highestPower,
      mana: state?.mana,
      immortalPower: state?.immortalPower,
      ...memoFrozen("dynamicMetadata",()=>({activeChallenge:activeChallenge(state),galaxyCompletions:galaxyCompletionCount(state),cosmicFiberCount:effectTreasureBalanceCount(state,"cosmicFiber")}),state)
    };
  }

  function createSnapshot(state) {
    return {
      state,
      ready: false,
      all: [],
      byId: new Map(),
      byTargetLayer: new Map(),
      values: new Map(),
      groups: new Map(),
      products: new Map(),
      providerCalls: 0, providerEntries:null, completedProviders:new Set()
    };
  }

  function beginTick(state) {
    const canonicalState = state === WIS.Core.Runtime?.state
      ? WIS.Core.Runtime.getState()
      : state;
    const snapshot = createSnapshot(canonicalState);
    tickSnapshot = snapshot;
    WIS.tmp.tick += 1;
    Object.keys(WIS.tmp.rates).forEach((key) => { WIS.tmp.rates[key] = 0; });
    return snapshot;
  }

  let invalidationRevision = 0;
  function invalidate() {
    invalidationRevision += 1;
    frozenMemo?.clear();
    tickSnapshot = null;
    evaluationState = null;
    evaluationValues = null;
    Object.keys(WIS.tmp.rates).forEach((key) => { WIS.tmp.rates[key] = 0; });
  }

  function getRevision() {
    return invalidationRevision;
  }

  function snapshotFor(state) {
    // A snapshot created solely to accelerate offline lookups must not change
    // the online no-snapshot fallback after the execution scope has ended.
    if (tickSnapshot?.offlineOnly && !WIS.Core.Runtime?.isOfflineExecution?.()) tickSnapshot = null;
    const canonicalState = state === WIS.Core.Runtime?.state
      ? WIS.Core.Runtime.getState()
      : state;
    return tickSnapshot?.state === canonicalState ? currentSnapshot() : null;
  }

  const sourceRow=Symbol('private production effect');
  function providerDescriptors(state, snapshot, providerId, provider) {
    statistics.providerCalls++;
    snapshot.providerCalls++;
    let effects;
    try {
      effects = provider(state) || [];
      if (!Array.isArray(effects)) throw new TypeError("效果提供器必须返回数组");
    } catch (error) {
      reportInvalidEffect({ provider: providerId, id: "provider", name: providerId }, undefined, error, "provider");
      return [];
    }
    // The scale and challenge providers return fresh rows. For an immutable
    // rate query we only need their current value, without a refresh callback,
    // an interval descriptor or any of the mutable live-resource cache slots.
    if(snapshot.rateBatch&&(providerId==='scale'||providerId==='challenges')){
      return effects.map(row=>({
        id:row.id,target:row.target,layer:row.layer,provider:providerId,group:row.group,
        name:row.name,[sourceRow]:row,sourceProvider:provider,descriptor:null,quoted:false
      }));
    }
    return effects.map(effect=>makeDescriptor(providerId,provider,effect));
  }
  function makeDescriptor(providerId,provider,effect) {
    const resolved=WIS.Core.Formulas.descriptor(effect,{provider:providerId,refresh:current=>provider(current)?.find(v=>v.id===effect.id)?.value});
    resolved.declaredDynamicResources=resolved.dynamicResources;
    // Most providers are static. Do not build a Set and filtered copies
    // merely to discover that the dependency list is empty.
    const declared=resolved.declaredDynamicResources;
    if(!declared.length)resolved.dynamicResources=effect.celestialFiveDecline?["immortalPower"]:[];
    else {
      const resources=new Set(declared);
      if(effect.celestialFiveDecline)resources.add("immortalPower");
      resolved.dynamicResources=[...resources];
    }
    resolved._valueProvider = typeof effect.value === "function" ? effect.value : null;
    resolved._dynamic = effect.dynamic === true || effect.celestialFiveDecline === true ||
      (Array.isArray(effect.dynamicResources)&&declared.some(key=>dynamicResourceKeys.has(key)));
    resolved._dynamicState = null;
    resolved._dynamicResolved = null;
    resolved._resolved = false;
    return resolved;
  }
  function fullDescriptor(row) {
    if(!row[sourceRow])return row;
    if(!row.descriptor)row.descriptor=makeDescriptor(row.provider,row.sourceProvider,row[sourceRow]);
    return row.descriptor;
  }

  function ensureSnapshot(state, target, layer) {
    let snapshot = snapshotFor(state);
    if (!snapshot && !tickSnapshot && WIS.Core.Runtime?.isOfflineExecution?.()) {
      const canonicalState = state === WIS.Core.Runtime.state
        ? WIS.Core.Runtime.getState() : state;
      // A loot award invalidates all prior values. Offline lookups can lazily
      // rebuild a fresh list once for this same state; never retain old values
      // across invalidation or attach a foreign preview state. Unlike beginTick
      // this query does not clear published rates or advance the logical tick.
      if (canonicalState === WIS.Core.Runtime.getState()) {
        snapshot = tickSnapshot = createSnapshot(canonicalState);
        snapshot.offlineOnly = true;
      }
    }
    if (!snapshot || snapshot.ready) return snapshot;
    const profileStart = performance.now();
    const entries = snapshot.providerEntries || (snapshot.providerEntries = [...providers.entries()]);
    // A live tick captures numeric descriptors together. Only an immutable
    // candidate may defer unrelated providers until their first lookup.
    const canRoute = frozenState === canonical(state) && !snapshot.completedProviders.size;
    const excluded = canRoute ? excludedProvidersByTarget.get(target) : null;
    const queries = canRoute ? queriesByTarget.get(target) : null;
    const routed = excluded || queries;
    const key = target + "\u0000" + layer;
    if (routed && snapshot.byTargetLayer.has(key)) return snapshot;
    if (!routed && snapshot.byTargetLayer.size && !snapshot.completedProviders.size) snapshot.byTargetLayer.clear();
    const selected = [];
    for (const [providerId, provider] of entries) {
      if (excluded?.has(providerId) || snapshot.completedProviders.has(providerId)) continue;
      const query = queries?.get(providerId);
      const rows = snapshot.routedProviders?.get(providerId) || providerDescriptors(state, snapshot, providerId, query || provider);
      if (routed) {
        // A target query returns only its own rows. A later full lookup must
        // still request the complete provider in original registration order.
        if (!query) (snapshot.routedProviders || (snapshot.routedProviders = new Map())).set(providerId, rows);
        for (const effect of rows) if (effect.target === target && effect.layer === layer) selected.push(effect);
        continue;
      }
      for (const effect of rows) {
        snapshot.all.push(effect);
        snapshot.byId.set(effect.id, effect);
        const bucketKey = effect.target + "\u0000" + effect.layer;
        const bucket = snapshot.byTargetLayer.get(bucketKey) || [];
        bucket.push(effect);
        snapshot.byTargetLayer.set(bucketKey, bucket);
      }
      snapshot.completedProviders.add(providerId);
    }
    if (routed) snapshot.byTargetLayer.set(key, selected);
    else {
      snapshot.routedProviders = null;
      snapshot.ready = true;
    }
    WIS.Simulation?.Profiler?.record("effectsBuild",performance.now()-profileStart);
    return snapshot;
  }

  function resolveBase(effect, state) {
    if (effect._resolved) return effect;
    resolvedEffect(effect, state, effect.value, effect);
    effect._resolved = true;
    return effect;
  }

  const immutableResourceStamp=Symbol('frozen resource inputs');
  function resolveDynamic(effect, state, cache = true) {
    // Unaffected effects keep their formal-resource cache key. Affected effects
    // have private, cleared slots and read the field through evaluationResource.
    if (tickSnapshot?.highestPowerEvaluation && !highestPowerDependencies.get(effect.provider)?.has(effect.id)) state = canonical(state);
    if(tickSnapshot?.intervalEpoch && canonical(state)===tickSnapshot.state){
      if(effect._intervalEpoch!==tickSnapshot.intervalEpoch){
        resolvedEffect(effect,state,effect._intervalSource,effect);
        effect._intervalEpoch=tickSnapshot.intervalEpoch;statistics.dynamicEvaluations++;
      }
      return effect;
    }
    // This descriptor belongs to one immutable snapshot. A highest-power probe
    // already clears the slots for affected descriptors when cloning its overlay.
    const frozen=cache && frozenState && tickSnapshot?.state===frozenState && canonical(state)===frozenState;
    if (cache && (frozen ? effect._dynamicState===immutableResourceStamp
                         : effect._dynamicState!==immutableResourceStamp && sameLiveResources(effect._dynamicState,state)))
      return effect._dynamicResolved;
    statistics.dynamicEvaluations += 1;
    const valueProvider = typeof effect._valueProvider === "function" ? effect._valueProvider : effect.value;
    const result = resolvedEffect(effect, state, valueProvider);
    if (cache) {
      effect._dynamicState = frozen ? immutableResourceStamp : liveResources(state);
      effect._dynamicResolved = result;
    }
    return result;
  }

  function resolveForEvaluation(effect) {
    if (!evaluationState || !effect._dynamic) {
      return resolveBase(effect, tickSnapshot.state);
    }
    if (evaluationValues.has(effect.id)) return evaluationValues.get(effect.id);
    const result = resolveDynamic(effect, evaluationState, false);
    evaluationValues.set(effect.id, result);
    return result;
  }

  function withState(state, callback) {
    if(frozenState && canonical(state)===frozenState) return callback();
    if (typeof callback !== "function") return undefined;
    const previousState = evaluationState;
    const previousValues = evaluationValues;
    evaluationState = state;
    evaluationValues = new Map();
    try {
      return callback();
    } finally {
      evaluationState = previousState;
      evaluationValues = previousValues;
    }
  }

  function withIsolatedState(state, callback, deferIndices=false) {
    state = canonical(state);
    if(frozenState && canonical(state)===frozenState) return callback();
    if (!state || typeof callback !== "function") return undefined;
    const previousSnapshot = tickSnapshot;
    const previousState = evaluationState;
    const previousValues = evaluationValues;
    const previousFrozenState = frozenState, previousFrozenMemo = frozenMemo;
    frozenState = null; frozenMemo = null;
    tickSnapshot = deferIndices?{state,[pendingSnapshot]:true,providerCalls:0}:createSnapshot(state);
    evaluationState = null;
    evaluationValues = null;
    try {
      return callback();
    } finally {
      tickSnapshot = previousSnapshot;
      frozenState = previousFrozenState; frozenMemo = previousFrozenMemo;
      evaluationState = previousState;
      evaluationValues = previousValues;
    }
  }

  // The caller promises an immutable start domain. Cache dynamic products too,
  // but only within this lexical profile; previews and action states stay isolated.
  function withFrozenState(state, callback, sharedMemo=null) {
    state=canonical(state);
    if(frozenState===state){statistics.effectScopeReuses++;return callback();}
    statistics.effectScopeEntries++;
    return withIsolatedState(state,()=>{
      const previous=frozenState,previousMemo=frozenMemo;frozenState=state;frozenMemo=sharedMemo||new Map();
      try{return callback();}finally{frozenState=previous;frozenMemo=previousMemo;}
    });
  }

  // Private continuation over one immutable start domain. Only the caller's
  // work retains this handle; all active globals are restored on every return.
  function createFrozenScope(state,{isCurrent=()=>true}={}) {
    state=canonical(state);const policy=WIS.Core.Runtime.getMathPolicy(),model=WIS.Core.Amount?.enabled(),providerCount=providers.size;
    let snapshot=createSnapshot(state),memo=new Map(),closed=false;snapshot.quantityContinuation=true;
    const stale=()=>{throw Object.assign(Error('frozen effect scope changed'),{code:'effect-scope-stale'});};
    return Object.freeze({run(callback){
      if(closed||providers.size!==providerCount||WIS.Core.Runtime.getMathPolicy()!==policy||WIS.Core.Amount?.enabled()!==model||!isCurrent())stale();
      if(typeof callback!=='function'||callback.constructor?.name==='AsyncFunction')throw TypeError('frozen effect callback must be synchronous');
      const previous=captureEvaluationContext();tickSnapshot=snapshot;frozenState=state;frozenMemo=memo;evaluationState=null;evaluationValues=null;
      try{const value=callback();if(value&&typeof value.then==='function')throw TypeError('frozen effect scope cannot return Promise');return value;}
      finally{tickSnapshot=previous.snapshot;frozenState=previous.state;frozenMemo=previous.memo;evaluationState=previous.evaluationState;evaluationValues=previous.evaluationValues;}
    },cancel(){closed=true;memo.clear();snapshot=null;}});
  }

  function withHighestPowerEvaluation(state, callback) {
    state = canonical(state);
    if (!supportsHighestPowerEvaluation() || frozenState !== state) throw Error("未声明最高战力求值依赖");
    statistics.effectScopeEntries++;
    const base = ensureSnapshot(state), next = createSnapshot(state);
    // Never attach a foreign candidate to this snapshot. Copy mutable cache
    // slots; reuse only descriptor/value results proven independent of the field.
    next.ready = true; next.highestPowerEvaluation = true;
    next.values = new Map(base.values); next.products = new Map(base.products); next.groups = new Map(base.groups);
    for (const original of base.all) {
      const effect = { ...fullDescriptor(original) };
      const key = `${effect.target}\u0000${effect.layer}`;
      if (highestPowerDependencies.get(effect.provider).has(effect.id)) {
        effect._resolved = false; effect._dynamicState = null; effect._dynamicResolved = null;
        next.values.delete(key); next.products.delete(key); next.groups.delete(key);
      }
      next.all.push(effect); next.byId.set(effect.id, effect);
      const bucket = next.byTargetLayer.get(key) || []; bucket.push(effect); next.byTargetLayer.set(key, bucket);
    }
    const previous = [tickSnapshot, evaluationState, evaluationValues, frozenMemo];
    tickSnapshot = next; evaluationState = null; evaluationValues = null;
    // Source and transitive formula memo entries may depend on ghostBrain/water.
    // Keep them private instead of guessing dependencies of arbitrary memo keys.
    frozenMemo = new Map();
    try { return callback(); }
    finally { [tickSnapshot, evaluationState, evaluationValues, frozenMemo] = previous; }
  }

  // Private interval state: providers/constant descriptors are compiled once.
  // Each resource step invalidates all stock-dependent buckets, preserving
  // descriptor order and the normal value/product/group arithmetic.
  function compileInterval(state, {dynamicResources=["joules","power"],fast=false,refreshProviders=false}={}) {
    let compiled;
    withFrozenState(state,()=>{compiled=ensureSnapshot(state);});
    if(!refreshProviders&&compiled.all.some(effect=>effect.requiresProviderRefresh||(effect.dynamicResources||[]).some(k=>dynamicResources.includes(k)&&!(k==='immortalPower'&&effect.celestialFiveDecline))&&typeof(effect.valueAt||effect._valueProvider)!=='function')){
      // Metadata without a reusable dynamic function is still correct: rebuild
      // the real provider each micro-step instead of freezing its numeric value.
      return Object.freeze({compiled:false,run:(callback,memo)=>withFrozenState(state,callback,memo)});
    }
    for(const effect of compiled.all){
      effect._intervalSource=effect.valueAt||effect._valueProvider||effect.value;
      // Decline is fixed for Scale-only, dynamic when IP joins the kernel.
      const fixedDecline=fast&&(WIS.Cultivation.Xiuzhen?.yinYang(state)||![7,8,9].includes(Number(state.advancedRealmLevel)));
      const inputs=fixedDecline?effect.declaredDynamicResources:effect.dynamicResources;
      effect._dynamic=effect.dynamic===true||(inputs||[]).some(k=>dynamicResources.includes(k));
    }
    compiled.intervalEpoch=1;
    const dynamicKeys=[...compiled.byTargetLayer].filter(([,effects])=>effects.some(e=>e._dynamic)).map(([key])=>key);
    const fixedMemo=new Map(),fixedKeys=new Set(['dynamicMetadata','galaxyDynamicExponent']);
    return Object.freeze({descriptors:compiled.all.map(e=>({id:e.id,target:e.target,operationType:e.operationType,dynamicResources:e.dynamicResources,classification:e._dynamic?"dynamic-required":"fixed"})),run(callback,sharedMemo=null){
      const old=[tickSnapshot,evaluationState,evaluationValues,frozenState,frozenMemo];
      tickSnapshot=compiled;evaluationState=null;evaluationValues=null;frozenState=state;frozenMemo=sharedMemo||new Map();
      for(const [key,value] of fixedMemo)frozenMemo.set(key,value);
      for(const key of dynamicKeys){compiled.values.delete(key);compiled.products.delete(key);compiled.groups.delete(key);}
      compiled.intervalEpoch++;
      try{return callback();}finally{
        for(const key of fixedKeys)if(frozenMemo.has(key))fixedMemo.set(key,frozenMemo.get(key));
        [tickSnapshot,evaluationState,evaluationValues,frozenState,frozenMemo]=old;
      }
    }});
  }
  function collect(target, layer, state, { excludeIds = [] } = {}) {
    const excluded = excludeIds.length > 0 ? new Set(excludeIds) : null;
    const snapshot = ensureSnapshot(state, target, layer);
    if (snapshot) {
      const effects = (snapshot.byTargetLayer.get(`${target}\u0000${layer}`) || [])
        .filter((effect) => !excluded?.has(effect.id));
      return effects.map(row=>{
        const effect=fullDescriptor(row);
        return evaluationState?resolveForEvaluation(effect):
          effect._dynamic?resolveDynamic(effect,state):resolveBase(effect,state);
      });
    }
    const skipped = excludedProvidersByTarget.get(target);
    return [...providers.entries()].flatMap(([providerId, provider]) => {
      if (skipped?.has(providerId)) return [];
      statistics.providerCalls += 1;
      let effects;
      try {
        effects = provider(state) || [];
        if (!Array.isArray(effects)) throw new TypeError("效果提供器必须返回数组");
      } catch (error) {
        reportInvalidEffect({ provider: providerId, id: "provider", name: providerId }, undefined, error, "provider");
        return [];
      }
      return effects
        .filter((effect) => effect.target === target && effect.layer === layer && !excluded?.has(effect.id))
        .map((effect) => resolvedEffect({ provider: providerId, ...effect }, state));
    });
  }

  // Only numeric consumers use this view. Keep collect()/value() and
  // highest-power evaluation on the complete public descriptor contract.
  function numericRows(target,layer,state,exclude=null) {
    if(!rateBatch(state))return collect(target,layer,state,exclude?{excludeIds:[exclude]}:undefined);
    const snapshot=ensureSnapshot(state,target,layer);
    const rows=[];
    for(const row of snapshot.byTargetLayer.get(target+'\u0000'+layer)||[]){
      if(row.id===exclude)continue;
      if(!row[sourceRow]){
        rows.push(row._dynamic?resolveDynamic(row,state):resolveBase(row,state));
        continue;
      }
      if(!row.quoted){
        const effect=row[sourceRow];
        if(effect.dynamic||effect.celestialFiveDecline)statistics.dynamicEvaluations++;
        const value=effect.value;
        if(!effect.celestialFiveDecline&&typeof value==='number'&&value>=0&&Number.isFinite(value))
          row.value=row.rawValue=value;
        else resolvedEffect(effect,state,value,row);
        row.quoted=true;
      }
      rows.push(row);
    }
    return rows;
  }

  function regionMultiplier(target,state,exclude=null) {
    // Fire's own input is in provider order. Ordinary region multipliers
    // are in first-group order. Never divide an old product by a factor.
    const rows=numericRows(target,'regionMultiplier',state,exclude);
    const batch=rateBatch(state);
    // All resolved non-additive values have already passed validEffectValue.
    // Use the same Decimal conversion and left fold as Formulas.multiply.
    const product=ordered=>batch?.usable()
      ? WIS.Core.BigNum.product(ordered.map(row=>BN(row.value)),ONE)
      : WIS.Core.Formulas.multiply(ordered);
    if(exclude)return product(rows);
    const grouped={};
    for(const row of rows){
      const name=row.group||row.provider;
      (grouped[name]||(grouped[name]=[])).push(row);
    }
    return product(Object.values(grouped).flat());
  }

  function values(target, layer, state) {
    const snapshot = snapshotFor(state);
    const key = `${target}\u0000${layer}`;
    const dynamic = snapshot?.byTargetLayer.get(key)?.some((effect) => effect._dynamic) === true;
    if (snapshot && !evaluationState && (!dynamic || frozenState===snapshot.state) && snapshot.values.has(key)) return snapshot.values.get(key);
    const result = numericRows(target, layer, state).map((effect) => validEffectValue(effect, effect.value));
    if (snapshot && !evaluationState && (!dynamic || frozenState===snapshot.state)) snapshot.values.set(key, result);
    return result;
  }

  function groups(target, layer, state) {
    const snapshot = snapshotFor(state);
    const key = `${target}\u0000${layer}`;
    const dynamic = snapshot?.byTargetLayer.get(key)?.some((effect) => effect._dynamic) === true;
    if (snapshot && !evaluationState && (!dynamic || frozenState===snapshot.state) && snapshot.groups.has(key)) return Object.fromEntries(Object.entries(snapshot.groups.get(key)).map(([k,v])=>[k,v.slice()]));
    const result = collect(target, layer, state).reduce((result, effect) => {
      const group = effect.group || effect.provider;
      (result[group] || (result[group] = [])).push({
        provider: effect.provider,
        id: effect.id,
        name: effect.name || effect.id,
        target: effect.target,
        layer: effect.layer,
        value: effect.value,
        rawValue: effect.rawValue
      });
      return result;
    }, {});
    if (snapshot && !evaluationState && (!dynamic || frozenState===snapshot.state)) snapshot.groups.set(key, result);
    return Object.fromEntries(Object.entries(result).map(([k,v])=>[k,v.slice()]));
  }

  function product(target, layer, state) {
    const snapshot = snapshotFor(state);
    const key = `${target}\u0000${layer}`;
    const dynamic = snapshot?.byTargetLayer.get(key)?.some((effect) => effect._dynamic) === true;
    if (snapshot && !evaluationState && (!dynamic || frozenState===snapshot.state) && snapshot.products.has(key)) return snapshot.products.get(key);
    const factors=values(target,layer,state);
    const multiply=()=>factors.reduce((total,value)=>mul(total,value),ONE);
    const batch=factors.length>1&&rateBatch(state);
    const result=batch?batch.derive('product:'+key,factors,multiply):multiply();
    if (snapshot && !evaluationState && (!dynamic || frozenState===snapshot.state)) snapshot.products.set(key, result);
    return result;
  }

  function value(id, state, neutral = 1) {
    const snapshot = ensureSnapshot(state);
    if (snapshot) {
      const row = snapshot.byId.get(id);
      if (!row) return neutral;
      const effect=fullDescriptor(row);
      const result = (evaluationState
        ? resolveForEvaluation(effect)
        : effect._dynamic ? resolveDynamic(effect, state) : resolveBase(effect, state)).value;
      return validEffectValue(effect, result);
    }
    for (const [providerId, provider] of providers.entries()) {
      statistics.providerCalls += 1;
      let effects;
      try {
        effects = provider(state) || [];
        if (!Array.isArray(effects)) throw new TypeError("效果提供器必须返回数组");
      } catch (error) {
        reportInvalidEffect({ provider: providerId, id: "provider", name: providerId }, undefined, error, "provider");
        continue;
      }
      const effect = effects.find((candidate) => candidate.id === id);
      if (!effect) continue;
      const resolved = resolvedEffect({ provider: providerId, ...effect }, state);
      return validEffectValue(resolved, resolved.value);
    }
    return neutral;
  }

  function getStatistics() {
    return {
      effectScopeEntries: statistics.effectScopeEntries,
      effectScopeReuses: statistics.effectScopeReuses,
      providerCalls: statistics.providerCalls,
      dynamicEvaluations: statistics.dynamicEvaluations,
      tickProviderCalls: tickSnapshot?.providerCalls || 0
    };
  }

  function resetStatistics() {
    statistics.effectScopeEntries = 0;
    statistics.effectScopeReuses = 0;
    statistics.providerCalls = 0;
    statistics.dynamicEvaluations = 0;
    if (tickSnapshot) tickSnapshot.providerCalls = 0;
  }

  function getInvalidEffects() {
    return [...invalidEffects.values()].map((record) => ({ ...record }));
  }

  function resetInvalidEffects() {
    invalidEffects.clear();
  }

  WIS.Core.Effects = Object.freeze({
    captureEvaluationContext, matchesEvaluationContext, supportsHighestPowerEvaluation, withHighestPowerEvaluation,
    runFrozenSteps, withProductionRates, rateBatch, register, providerIds:()=>[...providers.keys()], describe:state=>[...providers.entries()].flatMap(([provider,fn])=>(fn(state)||[]).map(e=>({provider,id:e.id,target:e.target,layer:e.layer,operationType:WIS.Core.Formulas.descriptor(e).operationType,valueAt:WIS.Core.Formulas.descriptor(e).valueAt,dynamicResources:[...new Set([...(e.dynamicResources||[]),...(e.celestialFiveDecline?["immortalPower"]:[])])]}))), beginTick, invalidate, getRevision, withState, withIsolatedState, withFrozenState, createFrozenScope, continuationMemo:state=>tickSnapshot?.quantityContinuation&&canonical(state)===frozenState?frozenMemo:null, compileInterval,
    dynamicResourceValue, dynamicResourceQuantity, fixedOnlineQuantityMemo, productionStock, productionMagnitude, galaxyDynamicResourceExponent, memoFrozen, scopeMemo:state=>frozenState===canonical(state)?frozenMemo:null,
    collect, values, groups, regionMultiplier, product, value,
    getStatistics, resetStatistics, getInvalidEffects, resetInvalidEffects
  });
  WIS.Core.Effects.register("infinity", WIS.Meta.Infinity.effects, {highestPowerEffects: [], excludedTargets: ["fitnessLevelCap", "rockLevelCap"]});
}(window.WIS));

