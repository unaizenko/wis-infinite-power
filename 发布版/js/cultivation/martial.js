(function defineMartial(WIS) {
  "use strict";
  const B = WIS.Core.BigNum, C = WIS.Cultivation.MartialConfig;
  const resourceKeys = Object.freeze(["qi","body","heart","soul"]);
  const economicPeriod=n=>n?.halfSecondAutomation
    ?WIS.Simulation.SettlementClock.phasePeriod():WIS.Core.Config.fixedSettlement.discreteCadenceSeconds;
  // A partially accrued old opportunity is neither an instant purchase
  // nor several retroactive turns. Finish it once, then clear the marker.
  function restoreAutomation(state,rule){
    const n=state.cultivation?.systems?.martial,A=WIS.Core.Amount;
    if(!n||WIS.Core.Config.fixedSettlement.version<7)return;
    const over=x=>A?.enabled()?A.compare(A.field(n,'automationTime'),x)>0:B.gt(n.automationTime,x);
    if(n.halfSecondAutomation!==undefined&&(rule!==7||n.halfSecondAutomation!==true||!over(0)))
      throw Error('旧武道自动化标记无效');
    if((rule===5||rule===6)&&over(0))n.halfSecondAutomation=true;
    if(over(economicPeriod(n)))throw Error('武道自动化时间越界');
  }
  const middleHumanArts = Object.freeze(['acupoints','fistIntent','fleshRebirth','myriadForms','shatterVoid']);
  const byKey = new Map(C.abilities.map(a => [a.key,a]));
  const entry = () => ({amount:B.ZERO,total:B.ZERO,spent:B.ZERO,peak:B.ZERO});
  const fresh = () => ({version:1,resources:Object.fromEntries(resourceKeys.map(k => [k,entry()])),abilities:{},automation:Object.fromEntries(resourceKeys.map(k => [k,true])),longxiangProgress:B.ZERO,automationTime:B.ZERO,automationCursor:0,heartPotential:B.ZERO,heartInvestment:B.ZERO,heartLedgerExponent:B.ONE});
  const record = x => x && typeof x === "object" && !Array.isArray(x);
  function nonnegative(value, fallback=0) {
    const n = B.parseFinite(value === undefined ? fallback : value);
    if (!n || B.lt(n,0)) throw Error("武道数值非法");
    return n;
  }
  function resourceParts(entry,key,value=WIS.Core.Amount.field(entry,key)) {
    const A=WIS.Core.Amount;
    if(key==='spent'||key==='amount')return A.fieldParts(value,key);
    const policy=WIS.Core.AmountProducts.tailPolicy,tailKey=key+'Residual',tail=entry[tailKey];
    // normalize() also clones settled records for quotes. A.field has
    // already checked the input. Only migrate old records and bound new
    // deposits, without repeating the precision work for each quote.
    const settled=WIS.Core.ResourcePrecision?.active()&&(!tail||tail.length<=policy.capacity);
    // Two short signed corrections may merge into a long coefficient on
    // cold decode. Preserve their compact wire representation when exact.
    const split=tail?.length>=2&&tail.length<=policy.capacity&&
       value.tail.some(w=>w.length>policy.coefficientDigits)&&
       tail.every(w=>typeof w==='string'&&/^-?[1-9]\d*e-?\d+$/.test(w)&&
         w.indexOf('e')-(w[0]==='-'?1:0)<=policy.coefficientDigits)&&
       String(entry[key])===value.main;
    if(settled&&!split)return A.fieldParts(value,key);
    const bounded=A.boundedFieldParts(value,key);
    if(split&&A.compare(value,A.field(bounded,key))!==0){
      const exact={[key]:A.project(value),[tailKey]:Array.from(tail)};
      if(A.compare(value,A.field(exact,key))===0)return exact;
    }
    return settled?A.fieldParts(value,key):bounded;
  }
  function normalize(raw) {
    if (raw == null) return fresh();
    if (!record(raw) || raw.version !== undefined && raw.version !== 1) throw Error("武道存档版本或格式非法");
    const n = fresh();
    for (const box of ["resources","abilities","automation"]) if (raw[box] !== undefined && !record(raw[box])) throw Error("武道存档分支格式非法");
    for (const key of resourceKeys) {
      const e = raw.resources?.[key]; if (e !== undefined && !record(e)) throw Error("武道资源格式非法");
      for (const f of ["amount","total","spent","peak"]) {
        if(WIS.Core.Amount?.enabled())Object.assign(n.resources[key],resourceParts(e||{},f));
        else n.resources[key][f] = nonnegative(e?.[f]);
      }
      WIS.Core.IncomePool?.transfer(e,n.resources[key]);
      const toggle = raw.automation?.[key]; if (toggle !== undefined && typeof toggle !== "boolean") throw Error("武道自动化格式非法");
      n.automation[key] = toggle ?? n.automation[key];
    }
    for (const [key,value] of Object.entries(raw.abilities || {})) {
      const a = byKey.get(key);
      if (!a || !Number.isInteger(value) || value < 0 || value > a.maxLevel) throw Error("武道能力等级非法");
      if (value) n.abilities[key] = value;
    }
    // Before ability history existed, only levels still present prove a purchase.
    const history={};
    if(raw.history===undefined){
      for(const key of Object.keys(n.abilities))history[key]=true;
    }else{
      if(!record(raw.history)||!record(raw.history.unlockedAbilities))throw Error("武道能力历史格式非法");
      for(const [key,unlocked] of Object.entries(raw.history.unlockedAbilities)){
        if(!byKey.has(key)||unlocked!==true)throw Error("武道能力历史记录非法");
        history[key]=true;
      }
    }
    if(Object.keys(history).length)n.history={unlockedAbilities:history};
    for (const f of ["longxiangProgress","automationTime","heartPotential","heartInvestment"]) {
      const A=WIS.Core.Amount;
      if(!A?.enabled())n[f]=nonnegative(raw[f]);
      else if(f==="heartInvestment")Object.assign(n,A.archivedFieldParts(raw,f));
      else Object.assign(n,A.fieldParts(A.field(raw,f),f));
    }
    n.heartLedgerExponent = nonnegative(raw.heartLedgerExponent,1);
    if(raw.halfSecondAutomation!==undefined){
      if(raw.halfSecondAutomation!==true)throw Error('旧武道自动化标记无效');
      n.halfSecondAutomation=true;
    }
    const maxTime=WIS.Simulation.SettlementClock.phasePeriod();
    if(WIS.Core.Amount?.enabled()&&WIS.Core.Amount.compare(WIS.Core.Amount.field(n,'automationTime'),maxTime)>0)throw Error('武道自动化时间越界');
    if (B.lt(n.heartLedgerExponent,1) || B.gt(n.heartLedgerExponent,1.15) || B.gt(n.automationTime,maxTime)) throw Error("武道累积状态非法");
    if (raw.automationCursor !== undefined && (!Number.isInteger(raw.automationCursor) || raw.automationCursor < 0 || raw.automationCursor > 3)) throw Error("武道自动化游标非法");
    n.automationCursor = raw.automationCursor || 0;
    return n;
  }
  const get = s => s?.cultivation?.systems?.martial || fresh();
  // Run ledgers survive a system switch. Only a rebirth closes the run.
  function resourceRecord(state, key, lifetime = false) {
    const run = get(state).resources[key], past = lifetime && state.meta.statistics.martialHistory?.[key];
    const A = WIS.Core.Amount;
    if (A?.enabled()) {
      const max = (a, b) => A.compare(a, b) >= 0 ? a : b;
      const peak = max(A.field(run, "peak"), A.field(run));
      const total = max(A.field(run, "total"), peak);
      return past ? {peak:max(A.field(past,"peak"),peak), total:A.add(A.field(past,"total"),total)} : {peak,total};
    }
    const peak = B.max(run.peak, run.amount), total = B.max(run.total, peak);
    return {peak:B.max(past?.peak || 0,peak), total:B.add(past?.total || 0,total)};
  }

  function normalizeHistory(raw) {
    if (!record(raw)) throw Error("武道统计格式无效");
    const history = {}, A = WIS.Core.Amount;
    for (const key of resourceKeys) {
      if (raw[key] === undefined) continue;
      if (!record(raw[key])) throw Error("武道资源统计格式无效");
      const row = {};
      for (const field of ["peak","total"]) {
        if (A?.enabled()) {
          const value = A.field(raw[key],field);
          if (A.compare(value,0) < 0) throw Error("武道资源统计不能为负");
          Object.assign(row,resourceParts(raw[key],field,value));
        } else row[field] = nonnegative(raw[key][field]);
      }
      history[key] = row;
    }
    return history;
  }

  function archiveStatistics(state) {
    const A = WIS.Core.Amount, history = {};
    for (const key of resourceKeys) {
      const {peak,total} = resourceRecord(state,key,true);
      if (A?.enabled() ? A.compare(total,0) > 0 : B.gt(total,0))
        history[key] = A?.enabled() ? {...A.boundedFieldParts(peak,"peak"), ...A.boundedFieldParts(total,"total")} : {peak,total};
    }
    return active(state) || state.meta.statistics.martialHistory || Object.keys(history).length ? history : null;
  }

  const amount = (s,key) => resourceKeys.includes(key) ? B.BN(get(s).resources[key].amount) : B.ZERO;
  const active = s => WIS.Core.Registries.isCultivationActive(s,"martial");
  const challenge = s => s?.meta?.challenges?.activeChallenge ?? s?.activeChallenge;
  const completed = (s,key) => B.gt(s?.meta?.challenges?.challengeCompletions?.[key] ?? s?.challengeCompletions?.[key] ?? 0,0);
  const achievement = (s,key) => s?.meta?.achievements?.[key] === true || s?.unlockedAchievements?.[key] === true;
  const abilityEnabled=(s,key)=>active(s)&&(challenge(s)!=='martialDragon'||byKey.get(key)?.branch==='shroud');
  // The qualification is permanent. Older saves may only have the local
  // purchase, the ongoing challenge, or its completion as evidence.
  const emperorPurchased = s => s.meta?.martialQualifications?.emperorTribulation === true ||
    get(s).abilities.emperorTribulation === 1 || challenge(s) === 'martialEmperor' || completed(s,'martialEmperor');
  const ownedLevel = (s,key) => key === 'emperorTribulation' ? Number(emperorPurchased(s)) : get(s).abilities[key] || 0;
  const lv = (s,key) => abilityEnabled(s,key) ? ownedLevel(s,key) : 0;
  const coreAmount = (s,key) => nonnegative(s?.core?.resources?.[key] ?? s?.[key]);
  const quantity=(s,key)=>WIS.Core.Effects.productionStock(s,get(s).resources[key]);
  const complete=(s,key)=>WIS.Core.Amount?.enabled()?quantity(s,key):amount(s,key);
  const completeCore=(s,key)=>WIS.Core.Amount?.enabled()?WIS.Core.Resources.readExact('core.'+key,s):coreAmount(s,key);
  const logOnePlus=value=>WIS.Core.Amount?.isAmount(value)?WIS.Core.Effects.productionMagnitude(value):B.log10(B.add(value,1));
  const soulBlocked = s => challenge(s) === 'martialDragonless';
  const dragonlessBestHeart = s => WIS.Core.Amount.field(s.meta.challenges.dragonlessBestHeart || {});
  function dragonlessHistory(s){
    const A=WIS.Core.Amount,current=dragonlessBestHeart(s),saved=s.meta.challenges.dragonlessHistory;
    if(!saved)return current;
    const old=A.field(saved);
    return A.compare(current,old)>0?current:old;
  }
  const dragonlessMultiplier = s => B.add(1, logOnePlus(dragonlessBestHeart(s)));
  function applyDragonlessReward(s,key,value) {
    if (!s.meta.challenges.dragonlessBestHeart || !resourceKeys.includes(key)) return value;
    const factor = dragonlessMultiplier(s);
    return WIS.Core.Amount.isAmount(value) ? WIS.Core.Amount.scale(value,factor) : B.mul(value,factor);
  }
  const F = n => B.add(B.mul(B.pow(nonnegative(n),2),.25),B.mul(n,.75));
  function inverseF(p) {
    const scaled = B.mul(p,4), root = B.sqrt(B.add(scaled,2.25));
    // At extreme layers sqrt(4p) and 4p share one representable value;
    // rationalizing then divides that value by itself and incorrectly yields 1.
    // The equivalent quadratic root has no small-number cancellation here.
    if (B.gt(p,1) && B.eq(root,scaled)) return B.sub(root,1.5);
    return B.div(scaled,B.add(root,1.5));
  }
  function incrementalGain(current,unpowered,investment,exponent) {
    // F(x+d)-F(x)=d*(2x+3+d)/4. Solve for d directly, so a rounded
    // inverseF(F(x)) can never be mistaken for newly invested potential.
    const anchor = B.add(unpowered,1.5), scaled = B.mul(investment,4);
    const delta = B.div(scaled,B.add(B.sqrt(B.add(B.pow(anchor,2),scaled)),anchor));
    if (B.eq(exponent,1)) return delta;
    const ratio = B.div(delta,unpowered);
    // Rounded F(x) and x can disagree near a layer boundary: investment <=
    // F(x) alone does not prove the COMPUTED ratio is <= 1. Return null for
    // the historical formula unless both actual Number inputs are bounded.
    if (!B.gte(ratio,0) || !B.lte(ratio,1) || !B.gte(exponent,1) || !B.lte(exponent,1.15)) return null;
    // A bounded nonzero-layer ratio is necessarily infinitesimal. Even the
    // reward exponent cannot make it move this logarithmic current balance.
    if (ratio.layer !== 0) return B.ZERO;
    return B.mul(current,Math.expm1(exponent.toNumber()*Math.log1p(ratio.toNumber())));
  }

  // Integrate the marginal price over the incoming increment. Keeping delta
  // separate prevents cancellation of two enormous cumulative potentials.
  function powerIncrement(start,delta,power) {
    if (B.eq(start,0)) return B.pow(delta,power);
    const ratio = B.div(delta,start);
    if (B.lte(ratio,1)) {
      // A positive nonzero-layer ratio <= 1 is below the Number envelope;
      // all higher terms are below Decimal representation at this stock.
      if (ratio.layer !== 0) return B.mul(B.mul(delta,power),B.pow(start,power-1));
      return B.mul(B.pow(start,power),Math.expm1(power*Math.log1p(ratio.toNumber())));
    }
    return B.sub(B.pow(B.add(start,delta),power),B.pow(start,power));
  }
  function priceSegment(start,exponent,power,coefficient) {
    const p = 2/exponent+power, q = 1/exponent+power;
    const a = B.mul(coefficient,.5/exponent/p), b = B.mul(coefficient,.75/exponent/q);
    const cost = delta => B.add(B.mul(a,powerIncrement(start,delta,p)),B.mul(b,powerIncrement(start,delta,q)));
    const slope = value => B.add(B.mul(B.mul(a,p),B.pow(value,p-1)),B.mul(B.mul(b,q),B.pow(value,q-1)));
    return {cost,slope,p,q,a,b};
  }
  function absoluteInvestment(key,value) {
    const config = C.balance.absolute[key], threshold = B.BN(config.threshold);
    if (B.lte(value,threshold)) return F(value);
    const segment = priceSegment(threshold,1,config.power,B.pow(threshold,-config.power));
    return B.add(F(threshold),segment.cost(B.sub(value,threshold)));
  }
  function conversionThresholds(s,key) {
    const absolute = C.balance.absolute[key], relative = C.balance.relative[key];
    const thresholds = [{value:B.BN(absolute.threshold),power:absolute.power*attenuationFactor(s)}];
    if (relative) thresholds.push({value:B.add(relative.floor,B.mul(relative.factor,absoluteInvestment(relative.support,relative.support === "heart" && heartDisabled(s) ? B.ZERO : amount(s,relative.support)))),power:relative.power*attenuationFactor(s)});
    return thresholds.sort((a,b) => a.value.cmp(b.value));
  }
  function previousPositive(value) {
    // Used only when an arithmetic midpoint collapses onto a large endpoint.
    // Step exactly one binary coordinate ULP; never invent an invisible grant.
    const data = new DataView(new ArrayBuffer(8)); data.setFloat64(0,value.mag);
    data.setBigUint64(0,data.getBigUint64(0)+(value.mag>0?-1n:1n));
    return B.Decimal.fromComponents(value.sign,value.layer,data.getFloat64(0));
  }
  function solveSegment(segment,start,investment,limit) {
    // Active segments have p,q > 1. Each monomial and the starting tangent
    // gives an upper bound, so this bracket does not span the input magnitude.
    let high = B.min(B.pow(B.div(investment,segment.a),1/segment.p),B.pow(B.div(investment,segment.b),1/segment.q));
    high = B.min(high,B.div(investment,segment.slope(start)));
    if (limit) high = B.min(high,limit);
    let low = B.ZERO;
    for (let i=0;i<80;i++) {
      const cost = segment.cost(high);
      if (B.lte(cost,investment)) return high;
      // Convexity keeps the Newton candidate above the actual root.
      let next = B.sub(high,B.div(B.sub(cost,investment),segment.slope(B.add(start,high))));
      if (!B.gt(next,low) || !B.lt(next,high)) next = B.add(low,B.div(B.sub(high,low),2));
      if (!B.gt(next,low) || !B.lt(next,high)) {
        const below = previousPositive(high);
        if (!B.gt(below,low) || !B.lt(below,high)) return low;
        if (B.lte(segment.cost(below),investment)) return below;
        high = below; continue;
      }
      if (B.lte(segment.cost(next),investment)) low = next; else high = next;
      if (B.eq(B.add(low,B.div(B.sub(high,low),2)),low)) return low;
    }
    return low;
  }
  function balancedGain(s,key,current,investment,exponent,legacyGain) {
    if (!B.gt(investment,0)) return B.ZERO;
    const thresholds = conversionThresholds(s,key);
    if (B.lte(B.add(current,legacyGain),thresholds[0].value)) return legacyGain;
    // conversionExponent is bounded to [1,1.15]; no resource is cast to Number.
    const e = exponent.toNumber();
    let stock = current, remaining = investment, gained = B.ZERO, power = 0, coefficient = B.ONE;
    for (const threshold of thresholds) {
      if (B.lt(stock,threshold.value)) {
        const delta = B.sub(threshold.value,stock), segment = priceSegment(stock,e,power,coefficient), cost = segment.cost(delta);
        if (B.lt(remaining,cost)) {
          if (!power) return legacyGain;
          return B.add(gained,solveSegment(segment,stock,remaining,delta));
        }
        remaining = B.max(0,B.sub(remaining,cost)); gained = B.add(gained,delta); stock = threshold.value;
      }
      power += threshold.power; coefficient = B.mul(coefficient,B.pow(threshold.value,-threshold.power));
    }
    return B.add(gained,solveSegment(priceSegment(stock,e,power,coefficient),stock,remaining));
  }
  const innerArts = C.abilities.filter(a => a.branch === "inner");
  const innerCount = s => innerArts.filter(a => lv(s,a.key) > 0).length;
  function recordEraAchievements(s) {
    if(lv(s,'daoAncestor')&&!achievement(s,'martialOtherShore'))WIS.Meta.Achievements.record(s,'martialOtherShore');
    if(lv(s,'beyondDao')){
      for(const id of ['infiniteBox','systemMastery'])if(!achievement(s,id))WIS.Meta.Achievements.record(s,id);
    }
    if (WIS.Meta.UniverseCoefficients.martialSingleUniverse(s) && !achievement(s,'martialSingleUniverse'))
      WIS.Meta.Achievements.record(s,'martialSingleUniverse');
    if (active(s) && s.highestScaleIndex >= 6 && !achievement(s,'martialMiddleEra'))
      WIS.Meta.Achievements.record(s,'martialMiddleEra');
    if (get(s).abilities.wind && get(s).abilities.cloud && !achievement(s,'martialWindCloud'))
      WIS.Meta.Achievements.record(s,'martialWindCloud');
    if (active(s) && s.highestScaleIndex >= 10 && !achievement(s,"martialHighEra")) {
      s.meta = {...s.meta, achievements:{...s.meta.achievements, martialHighEra:true}};
    }
  }
  function recordInnerMastery(s) {
    if (achievement(s,"martialInnerMastery")) return;
    const owned = get(s).abilities;
    if (innerArts.filter(a => owned[a.key] > 0).length >= 5) {
      s.meta = {...s.meta, achievements:{...s.meta.achievements, martialInnerMastery:true}};
    }
  }
  const incomeOwners=new WeakMap();
  function rememberIncome(profile,s){incomeOwners.set(profile,s);return profile;}
  function frozenChangShengRate(profile,s) {
    const full=profile.quantities;
    const rate=full
      ? full.rate??WIS.Cultivation.MartialAmount.naturalRate(full)
      : profile.rate??naturalRate(profile.base,profile.current,profile.thresholds);
    return WIS.Core.Penalties.settleGoogolGain('qi',full?.current??profile.current,applyDragonlessReward(s,'qi',humanGain(profile.emperor?emperorGain(rate):rate,humanGainRule(s,'qi'))),s,{frozen:true});
  }
  function captureChangSheng(s,{includeFrozenRates=true}={}) {
    const profile=ordinaryChangShengProfile(s,includeFrozenRates);
    if(profile.kinds)profile.frozenRate=includeFrozenRates?frozenChangShengRate(profile,s):null;
    return rememberIncome(profile,s);
  }
  function ordinaryChangShengProfile(s,includeFrozenRates) {
    if(WIS.Core.Amount?.enabled())return WIS.Cultivation.MartialAmount.capture(s,includeFrozenRates);
    const kinds = lv(s,"changSheng") ? innerCount(s) : 0;
    if (!kinds) return {kinds:0,base:B.ZERO,rate:B.ZERO,current:B.ZERO,thresholds:[]};
    const base = WIS.Core.Penalties.cultivationGain(s,B.mul(kinds*kinds,acquisitionMultiplier(s,"qi"))), current = amount(s,"qi"), thresholds = conversionThresholds(s,"qi");
    const profile={emperor:emperorActive(s),kinds,base,current,thresholds};
    if(includeFrozenRates)profile.rate=naturalRate(base,current,thresholds);
    return profile;
  }
  function naturalRate(base,current,thresholds) {
    let attenuation = B.ONE;
    for (const t of thresholds) attenuation = B.mul(attenuation,B.pow(B.max(1,B.div(current,t.value)),t.power));
    return B.div(base,attenuation);
  }
  function naturalSegment(start,power,coefficient) {
    const p = power+1, a = B.div(coefficient,2*p);
    return {p,q:p,a,b:a,cost:delta => B.mul(B.mul(a,2),powerIncrement(start,delta,p)),
      slope:value => B.mul(coefficient,B.pow(value,power))};
  }
  function changShengGain(profile,seconds,options={}) {
    const A=WIS.Core.Amount;
    if(options.frozen && profile?.frozenRate!==undefined && B.gt(seconds,0)){
      const rate=profile.frozenRate??frozenChangShengRate(profile,options.state??incomeOwners.get(profile)??WIS.Core.Runtime.getState());
      return A?.isAmount(rate)?A.multiply(rate,seconds):B.mul(rate,seconds);
    }
    const progress=options.changShengProgress;
    if(progress?.price)return progress.price();
    let gain=progress?.ordinaryGain??ordinaryChangShengGain(profile,seconds,options);
    if(gain==null||!profile?.kinds||!B.gt(seconds,0))return gain;
    if(progress)progress.ordinaryGain=gain;
    if(profile.emperor)gain=A?.isAmount(gain)?A.multiply(emperorGain(A.divide(gain,seconds)),seconds):B.mul(emperorGain(B.div(gain,seconds)),seconds);
    const owner=options.state??incomeOwners.get(profile)??WIS.Core.Runtime.getState();
    const resource=options.resource??'qi',current=profile.quantities?.current??profile.current;
    gain=applyDragonlessReward(owner,resource,humanGain(gain,humanGainRule(owner,resource),seconds));
    if(progress){
      progress.price=WIS.Core.Penalties.prepareGoogolGain(resource,current,gain,owner,options.penaltyStrengthGroup);
      return progress.price();
    }
    return WIS.Core.Penalties.settleGoogolGain(resource,current,gain,owner,options);
  }
  function ordinaryChangShengGain(profile,seconds,options={}) {
    if(WIS.Core.Amount?.enabled())return WIS.Cultivation.MartialAmount.naturalGain(profile,seconds,options);
    const {frozen=false}=options;
    const dt = nonnegative(seconds);
    if (!profile || !profile.kinds || !B.gt(dt,0)) return B.ZERO;
    if (frozen) return B.mul(profile.rate??naturalRate(profile.base,profile.current,profile.thresholds),dt);
    let budget = B.mul(profile.base,dt), stock = profile.current, gained = B.ZERO, power = 0, coefficient = B.ONE;
    // The passive budget buys only attenuation, never the quadratic conversion
    // potential. Integrate each threshold-crossing increment without subtracting
    // large cumulative values or rounding the existing balance down.
    for (const t of profile.thresholds) {
      if (B.lt(stock,t.value)) {
        const delta = B.sub(t.value,stock), segment = naturalSegment(stock,power,coefficient);
        const cost = segment.cost(delta);
        if (B.lt(budget,cost)) return B.add(gained,power ? solveSegment(segment,stock,budget,delta) : B.min(delta,budget));
        budget = B.max(0,B.sub(budget,cost)); gained = B.add(gained,delta); stock = t.value;
      }
      power += t.power; coefficient = B.mul(coefficient,B.pow(t.value,-t.power));
    }
    return B.add(gained,solveSegment(naturalSegment(stock,power,coefficient),stock,budget));
  }
  function awardChangSheng(s,gain,frozenStart=null,income=null,onCredit=null,flow=null) {
    WIS.Core.Runtime?.assertMutable?.();
    if(WIS.Core.Amount?.enabled()){gain=WIS.Core.Amount.from(gain);if(WIS.Core.Amount.compare(gain,0)<=0)return false;}
    else {gain = nonnegative(gain);if (!B.gt(gain,0)) return false;}
    const n=normalize(get(s)),before=onCredit&&WIS.Core.ResourcePrecision?.active()?WIS.Core.Amount.field(n.resources.qi):null;
    const credited=grant(n,"qi",gain);
    if(WIS.Core.Amount?.enabled()?WIS.Core.Amount.compare(credited,0)===0:B.eq(credited,0))return false;
    const net=before?received(flow,'qi',credited,before,n):credited;
    const report=onCredit&&(!before||WIS.Core.Amount.compare(net,0)>0);
    commit(s,n,null,null,frozenStart,WIS.Core.Amount?.enabled(),income,flow);
    if(report)onCredit('qi',net,'changSheng');
    return true;
  }
  function attenuationFactor(s) { return lv(s,'warGod') ? .5 : 1; }
  // Receipts belong to a private action candidate, never to historical totals.
  // Bounded total may compact downward and cannot reconstruct a fresh credit.
  const gainReceipts=new WeakMap();
  // A conversion can spend, grant and trigger two links in one action.
  // Remember the stock immediately after its debit and before its first grant.
  const grantOpening=new WeakMap();
  const clearGainReceipts=n=>{grantOpening.delete(n);gainReceipts.delete(n);};
  function rememberGain(n,key,gain){
    if(!['qi','body','heart','heartSpent'].includes(key))return;const A=WIS.Core.Amount;
    if(A?.enabled()?A.compare(gain,0)<=0:!B.gt(gain,0))return;
    const rows=gainReceipts.get(n)||{};rows[key]=A?.enabled()?A.add(rows[key]||0,gain):B.add(rows[key]||0,gain);gainReceipts.set(n,rows);
  }
  // Synchronous actions and private candidates follow one sequence. Only
  // private work may suspend. Never replay a debit or grant inside a proof.
  function immediate(parts) {
    const result=parts.next();
    if(!result.done)throw Error('Unexpected suspended martial action');
    return result.value;
  }
  function* prove(work,options) {
    try {
      while(!work.advance({deadline:options.rewardDeadline(),maximumOperations:4096}).done)yield;
      return work.result();
    } finally {work.cancel();}
  }
  function prepareTreasureCredits(s,credits,privatePosting=false) {
    return immediate(treasureParts(s,credits,privatePosting,null));
  }
  function* treasureParts(s,credits,privatePosting,options,ownedCore=false) {
    const P=WIS.Meta.TreasureProgress,A=WIS.Core.Amount;if(!active(s)||!P)return null;
    let candidate=null,common=null;
    for(const [key,gain] of Object.entries(credits)){
      if(P.qualification(s,key)!==null||(A?.enabled()?A.compare(gain,0)<=0:!B.gt(gain,0)))continue;
      // Stackable imprints share one price per posting, except for an active law bonus.
      const separate=key==='lawImprint'&&lv(s,'lawFusion');
      let input=separate?null:common;
      if(!input){
        input={eligible:true,gain:P.unitGain(s,key),award:WIS.Meta.Treasures.getTreasureAwardMultiplier(s,key)};
        if(!separate)common=input;
      }
      // Only single-resource core credits can request this private cursor.
      if(privatePosting)return WIS.Meta.ClosedTreasures.createPosting(s,key,gain,input);
      // A single synchronous posting in an isolated resource draft has its
      // own rollback barrier. Multi-reward actions still stage all the maps.
      const closed=WIS.Meta.ClosedTreasures;
      if(!candidate){
        const linked=options&&!s.activeChallenge||
          s.activeChallenge==='heavenlyFiveDeclines'&&WIS.Core.Runtime.isProjection();
        candidate=ownedCore?s:linked&&closed?.enabled(s)?
          closed.createImprintCandidate(s):{...s,meta:{...s.meta}};
      }
      if(options&&closed?.longPosting(candidate,key)){
        const posting=closed.createPosting(candidate,key,gain,input);
        let part;
        while(!(part=posting.advance(options.rewardDeadline())).done)yield;
        candidate.meta=part.meta;
      }else P.advanceFixed(candidate,key,gain,input);
      if(options){options.onCommitProgress?.('martial:imprint:'+key);yield;}
    }
    return candidate?.meta||null;
  }
  function huntianFactor(s, tier, preview = false) {
    const form = C.huntianForms[Math.min(tier, 10) - 1];
    if (!form || (!preview && (!s.cultivation?.systems?.martial?.abilities?.[form[0]] || !abilityEnabled(s,form[0])))) return 1;
    return WIS.Core.Effects.memoFrozen('huntianStrength', () => {
      const strength = B.mul(logOnePlus(complete(s,'qi')), imprintMultiplier(s,'skyCrystalImprint',.25));
      return 1 + .5 * B.toNumber(B.div(strength,B.add(10,strength)),1);
    },s);
  }
  function huntianValue(s,tier,value,base=1) {
    const factor = huntianFactor(s,tier);
    if (factor === 1) return value;
    return typeof value === 'number' ? base + (value - base) * factor : B.add(base,B.mul(B.sub(value,base),factor));
  }
  const windCloudRatio = s => B.mul(.1,imprintMultiplier(s,'moheImprint',.5));
  function prepareGainRewards(s,n,credit=null,frozenStart=null,income=null) {
    return immediate(gainParts(s,n,credit,frozenStart,income,null));
  }
  const flowKey=key=>resourceKeys.includes(key)?'martial'+key[0].toUpperCase()+key.slice(1):key;
  function received(flow,key,planned,before,n){
    return WIS.Simulation.RateReceipts.postedAmount(flow,flowKey(key),planned,before,WIS.Core.Amount.field(n.resources[key]));
  }
  function recordAutomatic(flow,side,key,value){
    if(flow)WIS.Simulation.RateReceipts.record(flow,side,flowKey(key),value);
  }
  function* gainParts(s,n,credit,frozenStart,income,options,linkedFlow=null) {
    const A=WIS.Core.Amount,plus=(a,b)=>A?.enabled()?A.add(a,b):B.add(a,b),rows={...gainReceipts.get(n)};
    if(credit&&['qi','body','heart','heartSpent'].includes(credit.key))rows[credit.key]=plus(rows[credit.key]||0,credit.value);
    // Quote both directions from the original credits before granting either bonus.
    const basis = frozenStart ?? s;
    const rewards = {};
    if ((rows.body && lv(basis,'wind')) || (rows.qi && lv(basis,'cloud'))) {
      const ratio = windCloudRatio(basis);
      const stocks = frozenStart ?? {...s,cultivation:{...s.cultivation,systems:{...s.cultivation.systems,martial:n}}};
      function* extraStages(target,source,conservative=false){
        const base=yield ()=>A?.enabled()?A.multiply(source,ratio):B.mul(source,ratio);
        const current=yield ()=>complete(stocks,target);
        const flags={frozen:!!frozenStart};
        const gain=A?.enabled()
          ? yield* WIS.Cultivation.MartialAmount.naturalAwardStages(stocks,target,base,flags.frozen,conservative,current,options?.incomeScope)
          : yield ()=>ordinaryChangShengGain({kinds:1,base,current,thresholds:conversionThresholds(stocks,target)},1,flags);
        if(gain==null)return null;
        const adjusted=yield ()=>humanGain(gain,humanGainRule(stocks,target));
        // The link owns one immutable pre-credit endpoint until its proof
        // completes. Frozen rewards keep their distinct start-stock rule.
        if(options&&!flags.frozen&&A?.enabled())
          return yield WIS.Core.Penalties.prepareGoogolGain(target,current,adjusted,basis);
        return yield ()=>WIS.Core.Penalties.settleGoogolGain(target,current,adjusted,basis,flags);
      }
      function* linked(key,source){
        if(!options){
          const extra=conservative=>{
            const stages=extraStages(key,source,conservative);
            let step=stages.next();
            while(!step.done)step=stages.next(step.value());
            return step.value;
          };
          return income?income('link'+key,()=>extra(false),undefined,undefined,()=>extra(true)):extra(false);
        }
        // One private owner per link. Neither grant is posted until both
        // iterators have finished, even if the second proof is cancelled.
        const C=WIS.Core.CertifiedRankMath;
        const compute=()=>C.task('martial-link|'+key,()=>extraStages(key,source));
        const value=yield* prove(C.createWork(compute,{numericScope:options.numericScope}),options);
        options.onCommitProgress?.('martial:link:'+key);yield;
        return value;
      }
      let qi = rows.body && lv(basis,'wind') ? yield* linked('qi',rows.body) : null;
      let body = rows.qi && lv(basis,'cloud') ? yield* linked('body',rows.qi) : null;
      function link(key,value){
        if(!value)return value;
        const prior=linkedFlow&&WIS.Core.ResourcePrecision?.active()?A.field(n.resources[key]):null;
        const gain=grant(n,key,value);
        rows[key]=plus(rows[key]||0,gain);
        recordAutomatic(linkedFlow,'added',key,prior?received(linkedFlow,key,gain,prior,n):gain);
        return gain;
      }
      qi=link('qi',qi);body=link('body',body);
      rewards.moheImprint=plus(qi||0,body||0);
    }
    // Omit absent receipts altogether. A present signed quantity still
    // goes through the original qualification and exact positivity checks.
    if(rows.heart)rewards.skyCrystalImprint=rows.heart;
    if(rows.heart||rows.heartSpent)rewards.willImprint=plus(rows.heart||0,rows.heartSpent||0);
    if(rows.qi||rows.body)rewards.lawImprint=plus(rows.qi||0,rows.body||0);
    if(rows.body){rewards.sacredBodyImprint=rows.body;rewards.godBodyImprint=rows.body;}
    return yield* treasureParts(s,rewards,false,options);
  }
  function prepareHeartLoss(s) {
    if (!active(s) || !achievement(s,'martialSoul')) return null;
    const lost = WIS.Core.Amount?.enabled() ? quantity(s,'heart') : amount(s,'heart');
    return prepareTreasureCredits(s,{willImprint:lost});
  }
  const willMultiplier = s => imprintMultiplier(s,'willImprint',.25);
  function hasCoreGainRewards(s){return active(s)&&achievement(s,'martialFourPoles');}
  function prepareCoreGainRewards(s,key,gain,privatePosting=false,ownedCore=false){
    if(!hasCoreGainRewards(s))return null;
    const credits={[key==='power'?'emperorImprint':'sourceStoneImprint']:gain};
    return immediate(treasureParts(s,credits,privatePosting,null,ownedCore));
  }
  function imprintMultiplier(s,key,power){
    const {Amount:A,Runtime:R,AmountFormulas:F}=WIS.Core,T=WIS.Meta.Treasures;
    if(!A?.enabled())return B.pow(B.add(1,T?.count(s,key)??s.meta?.treasures?.[key]??s.treasureImprints?.[key]??0),power);
    // Paid and free attempts can see different inventories. Re-read the
    // complete quantity each time, including after an imprint was posted.
    if(R.isProjection()&&R.getMathPolicy()===R.MathPolicy.ONLINE_EXACT&&
       !B.coordinateArithmetic.active()&&WIS.Core.RankBudget?.Budget.activeSession()){
      const stock=T.quantity(s,key),memo=WIS.Core.RankExact.memo('martial-imprint-powers');
      const hit=memo.get(key);
      if(hit?.stock===stock&&hit.power===power)return B.Decimal.fromComponents_noNormalize(hit.sign,hit.layer,hit.mag);
      const value=F.power(A.add(1,A.scale(stock,1)),power);
      if(B.isFiniteBN(value))memo.set(key,{stock,power,sign:value.sign,layer:value.layer,mag:value.mag});
      return value;
    }
    return F.power(T.affineQuantity(s,key,1,1),power);
  }
  const emperorActive = s => active(s) && challenge(s)==='martialEmperor';
  function emperorGain(value) {
    const A=WIS.Core.Amount;
    return A?.isAmount(value) ? A.from(WIS.Core.AmountFormulas.power(value,.75)) : B.pow(value,.75);
  }
  function fiveRealmsBaseRate(s,production) {
    if (!lv(s,'fiveRealms')) return B.ZERO;
    // Only the four effective stocks drive this base. Bonuses, penalties,
    // ownership and current challenge gates are still read at each event.
    const stocks=resourceKeys.map(key=>effectiveStock(s,key)),batch=WIS.Core.Effects.rateBatch(s);
    const calculate=()=>{
      const product=stocks.reduce((value,stock,i)=>{
        const cache=batch||production;
        const term=cache?cache.derive('stock:'+resourceKeys[i],[stock],()=>logOnePlus(stock)):logOnePlus(stock);
        return B.mul(value,term);
      },B.ONE);
      const mean=B.pow(product,.25);
      return B.div(WIS.Core.Formulas.smoothPowerSoftcap(mean,47.082616,4,.944422218,8),10000);
    };
    const cache=batch||production;
    return cache?cache.derive('fiveRealms',stocks,calculate):calculate();
  }
  // Only the N stream uses this cap. Dao Ancestor and Road End take the shared F.
  function singleUniverseBaseRate(s,production) {
    const base=fiveRealmsBaseRate(s,production);
    return B.lte(base,1000) ? base : B.mul(1000,B.add(1,B.div(base,1000).ln()));
  }
  function universeLog(s,key) {
    return logOnePlus(completeUniverse(s,key));
  }
  function coefficientBoost(s,key) {
    const common=abilityMultiplier(s,'selfTransformation');
    if(key==='universeCoefficient')return B.mul(common,abilityMultiplier(s,'thoughtUniverse'));
    if(key==='highMultiverseCoefficient')return B.mul(common,abilityMultiplier(s,'sacrificeDao'));
    return common;
  }
  // Geometric mean in log space. Empty or disabled stocks cannot produce a coefficient.
  function infiniteBoxStockFactor(s) {
    const A=WIS.Core.Amount,F=WIS.Core.AmountFormulas;
    let sum=B.ZERO;
    for(const key of resourceKeys){
      const value=effectiveStock(s,key);
      if(A?.isAmount(value)){
        if(A.compare(value,0)<=0)return B.ZERO;
        sum=B.add(sum,F.log10(value));
      }else{
        if(!B.gt(value,0))return B.ZERO;
        sum=B.add(sum,B.log10(value));
      }
    }
    // log10 of the old fourth-root factor. Stay in log space above 1e270.
    const logFactor=B.mul(.25,B.sub(B.mul(sum,.25),270));
    if(B.lte(logFactor,0))return B.pow10(logFactor);
    const z=B.mul(logFactor,Math.LN10);
    return B.sqrt(B.add(1,B.mul(2,B.add(1,z).ln())));
  }
  function multiverseBaseRate(s,production) {
    if(!lv(s,'daoAncestor'))return B.ZERO;
    return B.mul(.75,B.sqrt(B.div(fiveRealmsBaseRate(s,production),1000)));
  }
  function multiverseRate(s,production,mergeUniverse=false) {
    if(!lv(s,'daoAncestor'))return B.ZERO;
    const X=WIS.Cultivation.Xiuzhen,ach=WIS.Meta.Achievements,key='multiverseCoefficient';
    const rate=X.stockAdjustedRate(X.compressUniverseRate(multiverseBaseRate(s,production)),completeUniverse(s,key),coefficientBoost(s,key));
    return mergeUniverse?rate:WIS.Core.Penalties.cultivationGain(s,ach.applyInfiniteBoxReward(rate,ach.infiniteBoxExponent(s)));
  }
  function completeUniverse(s,key) {
    const U=WIS.Meta.UniverseCoefficients;
    return WIS.Core.Amount?.enabled()?U.quantity(s,key):U.amount(s,key);
  }
  function highMultiverseRawRate(s) {
    if(!lv(s,'roadEnd'))return B.ZERO;
    // Use the unboosted four-stock rate so N bonuses cannot feed back into N^k.
    const base=B.mul(.6,B.pow(B.div(fiveRealmsBaseRate(s),1000),.25));
    return WIS.Cultivation.Xiuzhen.compressUniverseRate(base);
  }
  function infiniteBoxRate(s,production,mergeUniverse=false) {
    if(!lv(s,'beyondDao'))return B.ZERO;
    const value=B.mul(.8,infiniteBoxStockFactor(s));
    return mergeUniverse?value:WIS.Core.Penalties.cultivationGain(s,value);
  }
  function fiveRealmsRate(s,production,mergeUniverse=false) {
    const base = B.mul(singleUniverseBaseRate(s,production),coefficientBoost(s,'universeCoefficient'));
    if (B.eq(base,0)) return B.ZERO;
    const achievements = WIS.Meta.Achievements;
    return mergeUniverse?base:WIS.Core.Penalties.cultivationGain(s, achievements.applyInfiniteBoxReward(base, achievements.infiniteBoxExponent(s)));
  }
  function soulExponent(s,level=lv(s,'immortalPlatform')){return level?B.add(1,B.mul(completed(s,'martialSeverDao')?.04:.025,logOnePlus(effectiveStock(s,'heart')))):B.ONE;}
  function limitPositiveRate(s,value){if(!active(s)||challenge(s)!=='martialSeverDao')return value;const A=WIS.Core.Amount;if(A?.isAmount(value))return A.from(WIS.Core.AmountFormulas.powerOnePlusMinusOne(value,.5));const v=B.BN(value),root=B.sqrt(B.add(1,v));return B.gt(v,1)&&B.eq(root,v)?B.sub(root,1):B.div(v,B.add(1,root));}
  const capturePassive=(s,options)=>rememberIncome(WIS.Cultivation.MartialAmount.capturePassive(s,options),s);
  const passiveGains=(profile,seconds,options)=>WIS.Cultivation.MartialAmount.passiveGains(profile,seconds,{state:incomeOwners.get(profile)??WIS.Core.Runtime.getState(),...options});
  function awardPassive(s,gains,frozenStart=null,income=null,onCredit=null,flow=null) {
    WIS.Core.Runtime.assertMutable();
    if(!gains)return false;
    const n=normalize(get(s)),A=WIS.Core.Amount;
    const positive=value=>A?.enabled()?A.compare(value,0)>0:B.gt(value,0);
    const receipts=[];
    let produced=false;
    for(const key of resourceKeys){
      if(key==='soul'&&soulBlocked(s))continue;
      const value=gains[key];
      if(value==null||!positive(value))continue;
      const before=onCredit&&WIS.Core.ResourcePrecision?.active()?A.field(n.resources[key]):null;
      const credited=grant(n,key,A?.enabled()?A.sampledCredit(value):value);
      if(!positive(credited))continue;
      // Imprint progress and linked rewards see their own production inputs.
      // A tiny deposit may be below the wallet unit but large for an imprint.
      produced=true;
      if(onCredit){
        const net=before?received(flow,key,credited,before,n):credited;
        if(positive(net))receipts.push([key,net]);
      }
    }
    if(!produced)return false;
    commit(s,n,null,null,frozenStart,A?.enabled(),income,flow);
    if(onCredit)for(const [key,amount] of receipts)onCredit(key,amount,'passive');
    return true;
  }
  function commit(s,n,core=null,conversionKey=null,frozenStart=null,validatedIncome=false,income=null,flow=null) {
    return immediate(commitStages(s,n,core,conversionKey,frozenStart,validatedIncome,income,null,flow));
  }
  function* commitStages(s,n,core,conversionKey,frozenStart,validatedIncome,income,options,flow=null) {
    const milestone = conversionKey === 'heart' ? 'martialHeart' : conversionKey === 'soul' ? 'martialSoul' : null;
    let rewardState = s;
    if (milestone && !achievement(s,milestone)) {
      rewardState = Object.assign(Object.create(s),s);
      rewardState.meta = {...s.meta,achievements:{...s.meta.achievements,[milestone]:true}};
    }
    const meta = (yield* gainParts(rewardState,n,null,frozenStart,income,options,conversionKey?null:flow)) || rewardState.meta;
    // An income candidate starts normalized. Each grant, including wind and
    // cloud, writes canonical bounded fields before this private branch installs.
    const validated = validatedIncome ? n : normalize(n);
    let rewardMeta = grandHarmonyMeta(s,validated,meta);
    const paths=WIS.Cultivation.PathStatistics;
    if(conversionKey==='heart'&&s.meta?.statistics&&paths){
      const pathProgress=paths.increment(s.meta.statistics.pathProgress||paths.initial(s),'heart');
      const base=rewardMeta||s.meta;
      rewardMeta={...base,statistics:{...base.statistics,pathProgress}};
    }
    s.cultivation = {...s.cultivation,systems:{...s.cultivation?.systems,martial:validated}};
    if(rewardMeta)s.meta=rewardMeta;
    if (core) {
      if (s.core?.resources) s.core = {...s.core,resources:{...s.core.resources,...core}};
      else for (const [key,value] of Object.entries(core)) s[key] = value;
    }
    if(flow&&conversionKey){
      // The candidate's existing receipts include wind/cloud and heart bonuses.
      // Natural grants have their own callbacks and report only links above.
      const rows=gainReceipts.get(n),opening=grantOpening.get(n);
      if(rows)for(const key of resourceKeys)if(rows[key]){
        const paid=opening?.[key]?received(flow,key,rows[key],opening[key],validated):rows[key];
        recordAutomatic(flow,'added',key,paid);
      }
    }
    clearGainReceipts(n);
    WIS.Core.Effects?.invalidate?.();
  }
  const wholeDecimalWords = value => WIS.Core.Amount.wordView(value).every(word => /^-?\d+e\d+$/.test(word));
  const truncatesSubunit = (current,whole=wholeDecimalWords(current)) => whole && WIS.Core.Amount.compare(current,1e6)>=0;
  function knownFraction(value) {
    const A=WIS.Core.Amount;
    try {return A.splitInteger(value).fraction;}
    catch(error){if(error.code!=='amount-integer-unresolved')throw error;return null;}
  }
  // Return the credited increment so the balance, totals and rewards use the same amount.
  function creditableGain(current,gain) {
    const A=WIS.Core.Amount;
    if (!A?.enabled() && !A?.isAmount(gain)) {
      const next=B.add(current,gain);
      return B.lt(next,1e6)?gain:B.max(0,B.sub(next.floor(),current));
    }
    const wholeStock=wholeDecimalWords(current);
    if (wholeStock && wholeDecimalWords(gain)) return gain;
    if (!truncatesSubunit(current,wholeStock)) {
      const next=A.add(current,gain);
      if (A.compare(next,1e6)<0) return gain;
      const fraction=knownFraction(next);
      if (fraction!==null) return A.compare(gain,fraction)<=0?A.from(0):A.subtract(gain,fraction);
    }
    // An integer stock needs only the income remainder. When the stock has an
    // unresolved symbolic remainder, this also avoids projecting away valid words.
    if (A.compare(gain,1)<0) return A.from(0);
    if (wholeDecimalWords(gain)) return gain;
    const fraction=knownFraction(gain);
    return fraction===null?gain:A.subtract(gain,fraction);
  }
  function updateHeartPotential(n,entry) {
    const A=WIS.Core.Amount;
    if(!A?.enabled()){
      n.heartPotential=F(B.pow(entry.amount,B.div(1,n.heartLedgerExponent)));
      return;
    }
    const stock=A.field(entry);
    const value=B.eq(n.heartLedgerExponent,1)?stock:
      A.from(WIS.Core.AmountFormulas.power(stock,B.div(1,n.heartLedgerExponent)));
    Object.assign(n,A.fieldParts(WIS.Cultivation.MartialAmount.potential(value),'heartPotential'));
  }
  function grant(n,key,gain,deposit=null,offer=null) {
    const e = n.resources[key]; gain = WIS.Core.Amount?.enabled()?WIS.Core.Amount.from(gain):nonnegative(gain);
    const prior=WIS.Core.Amount?.enabled()?WIS.Core.Amount.field(e):e.amount;
    // A conversion quote already applied the million-stock rule. Its
    // displayed gain drives linked rewards and its deposit funds the wallet.
    if(deposit===null)gain=creditableGain(prior,gain);
    if(WIS.Core.Amount?.enabled()?WIS.Core.Amount.compare(gain,0)===0:B.eq(gain,0))return gain;
    if(WIS.Core.ResourcePrecision?.active()){
      let opening=grantOpening.get(n);
      if(!opening){opening={};grantOpening.set(n,opening);}
      if(opening[key]==null)opening[key]=prior;
    }
    if(WIS.Core.Amount?.enabled())WIS.Core.Amount.recordCredit(e,deposit??gain,offer?{offer}:undefined);
    else {e.amount = B.add(e.amount,gain); e.total = B.add(e.total,gain); e.peak = B.max(e.peak,e.amount);}
    if(key==='soul'){
      // Soul has no outgoing link and a conversion grants it at most once.
      const rows=gainReceipts.get(n)||{};rows.soul=gain;gainReceipts.set(n,rows);
    }else rememberGain(n,key,gain);
    if (key === "heart") {
      updateHeartPotential(n,e);
    }
    return gain;
  }
  function debit(n,key,cost) {
    const e = n.resources[key]; cost = WIS.Core.Amount?.enabled()?WIS.Core.Amount.from(cost):nonnegative(cost);
    if(WIS.Core.Amount?.enabled()){const A=WIS.Core.Amount;if(A.compare(A.field(e),cost)<0)throw Error('武道候选余额不足');const before=A.field(e,'spent');
      A.recordCredit(e,cost,{statistic:'spent',updatePeak:false});
      const value=A.field(e,'spent'),reported=A.sampledCredit(value);
      if(reported!==value&&A.compare(reported,before)>=0)Object.assign(e,A.fieldParts(reported,'spent'));}
    else {if (B.lt(e.amount,cost)) throw Error("武道候选余额不足");e.amount = B.sub(e.amount,cost); e.spent = B.add(e.spent,cost);}
    if (key === "heart") {
      rememberGain(n,'heartSpent',cost);
      updateHeartPotential(n,e);
    }
  }
  const grandHarmony = s => achievement(s,'martialGrandHarmony');
  const freeConversion = (s,key) => key === 'heart' ? completed(s,'martialHeartless') : key === 'soul' ? completed(s,'martialSoulWound') : grandHarmony(s);
  const heartDisabled = s => challenge(s) === 'martialHeartless';
  const effectiveStock = (s,key) => key === 'heart' && heartDisabled(s) ? B.ZERO : complete(s,key);
  const gainExponent = (s,key) => emperorActive(s) ? .75 : key === 'soul' && challenge(s) === 'martialSoulWound' ? .5 : 1;
  function humanGainRule(s,key) {
    const boostedBody=key==='body' && lv(s,'myriadForms');
    const rewarded=completed(s,'martialSunMoon'), restricted=challenge(s)==='martialSunMoon';
    if (!boostedBody && !rewarded && !restricted) return null;
    return {exponent:(boostedBody?1.10:1)*(rewarded?1.15:1),
      divisor:restricted ? B.add(1,B.div(logOnePlus(complete(s,key)),4)) : B.ONE};
  }
  function humanGain(value,rule,seconds=1) {
    if (!rule) return value;
    const A=WIS.Core.Amount, exact=A?.isAmount(value);
    if (rule.exponent>1 && (exact ? A.compare(value,seconds)>0 : B.gt(value,seconds))) {
      const rate=exact?A.divide(value,seconds):B.div(value,seconds);
      const boosted=powerGain(rate,rule.exponent);
      value=exact?A.multiply(boosted,seconds):B.mul(boosted,seconds);
    }
    return B.eq(rule.divisor,1)?value:exact?A.divide(value,rule.divisor):B.div(value,rule.divisor);
  }
  function powerGain(value,exponent) {
    if (exponent === 1) return value;
    return WIS.Core.Amount?.isAmount(value) ? WIS.Core.Amount.from(WIS.Core.AmountFormulas.power(value,exponent)) : B.pow(value,exponent);
  }
  const grandHarmonyRequirements = Object.freeze({qi:10000,body:10000,heart:1000,soul:100});
  function grandHarmonyMeta(s,martial,meta) {
    if (!active(s) || meta.achievements.martialGrandHarmony) return meta;
    const A=WIS.Core.Amount;
    for (const key of resourceKeys) {
      const entry=martial.resources[key], needed=grandHarmonyRequirements[key];
      if (A?.enabled() ? A.compare(A.field(entry),needed)<0 : B.lt(entry.amount,needed)) return meta;
    }
    return {...meta,achievements:{...meta.achievements,martialGrandHarmony:true}};
  }
  const harmony = s => ["martialIntentQi","martialHeartIntent","martialQiPower"].every(k => completed(s,k)) || achievement(s,"martialHarmony");
  function conversionExponent(s) {
    if (!completed(s,"martialStealHeaven")) return B.ONE;
    const h = logOnePlus(effectiveStock(s,'heart'));
    return B.add(1,B.mul(.15,B.div(h,B.add(h,10))));
  }
  // Shared by production formulas and read-only ability cards.
  function abilityMultiplier(s,key,level=lv(s,key)) {
    if(!level)return B.ONE;
    switch(key){
      case 'divineBody': return B.add(1,B.mul(.3,universeLog(s,'universeCoefficient')));
      case 'lawFusion': return B.add(1,B.mul(.2,universeLog(s,'universeCoefficient')));
      case 'trueGodHeart': return B.add(1,B.mul(.5,universeLog(s,'universeCoefficient')));
      case 'thoughtUniverse': return B.add(1,B.mul(.2,logOnePlus(WIS.Core.Amount?.enabled()?WIS.Meta.Treasures.quantity(s,'lawImprint'):WIS.Meta.Treasures.count(s,'lawImprint'))));
      case 'redDustImmortal': return B.BN(.9);
      case 'undying': return B.BN(2);
      case 'leafHeaven': return B.add(1,B.mul(.5,universeLog(s,'multiverseCoefficient')));
      case 'selfTransformation': {
        const H=WIS.Meta.HighMultiverse;
        return B.add(1,B.mul(.15,H.orderValue(H.get(s).order)));
      }
      case 'sacrificeDao': return B.add(1,B.mul(.1,B.sqrt(B.mul(universeLog(s,'universeCoefficient'),universeLog(s,'multiverseCoefficient')))));
      case 'acupoints': return B.add(1,B.div(level,12));
      case 'fistIntent': {const h=logOnePlus(complete(s,'soul'));return B.add(1,B.mul(.1,B.div(h,B.add(10,h))));}
      case 'fleshRebirth': return B.add(1,logOnePlus(complete(s,'body')));
      case 'myriadForms': return B.BN(1.10);
      case 'dragonTransform': return B.pow(B.BN(5**level),completed(s,'martialDragon')?B.add(1,B.mul(.03,logOnePlus(complete(s,'body')))):1);
      case 'immortalPlatform': return soulExponent(s,level);
      case 'lifeCore': case 'otherShore': return B.pow(B.add(1,logOnePlus(complete(s,'body'))),2);
      case 'daoPalace': return B.add(1,B.mul(.5,B.pow(logOnePlus(complete(s,'qi')),2)));
      case 'fourPoles': {const h=logOnePlus(complete(s,'body'));return B.add(1,B.mul(.08,B.div(h,B.add(10,h))));}
      case 'divineKingdom': {const sum=resourceKeys.reduce((v,k)=>B.add(v,logOnePlus(effectiveStock(s,k))),B.ZERO);return B.add(1,B.mul(.01,logOnePlus(sum)));}
      case "mingJin": return B.add(1,B.mul(.02,logOnePlus(completeCore(s,"joules"))));
      case "yiJin": return B.BN(1.2);
      case "anJin": case "taiJi": return B.BN(1.3);
      case "yiGu": return B.add(1,B.mul(.04,logOnePlus(completeCore(s,"power"))));
      case "huaJin": return B.add(1,B.mul(.05,logOnePlus(complete(s,"qi"))));
      case "geneEnergy": return B.mul(B.BN(2 ** level),lawMultiplier(s)); // Bounded integer level 0–9, exact powers of two.
      case "crystalMeditation": return B.BN(5);
      case "tianMo": case "ciHang": return B.BN(10);
      case "kuHai": case "mingQuan": case "shenQiao": return B.add(1,B.pow(logOnePlus(effectiveStock(s,{kuHai:"qi",mingQuan:"body",shenQiao:"heart"}[key])),2));
      case "gangJin": return B.BN(10);
      case "danJin": return B.add(1,B.sqrt(s.runningLevel || 0));
      case "yiSui": return B.add(1,B.mul(.1,logOnePlus(complete(s,"body"))));
      case "ganDong": return B.BN(1.1);
      case "sanTi": return B.BN(1.2);
      case "baGua": case "taiXuan": case "duGu": case "yueNv": return B.BN(1.5);
      case "xingYi": return B.pow(1.1,level);
      case "duoMing": return B.pow(1.5,level);
      case "jiuYang": return B.pow(2,level);
      case "jiuYin": case "liuMai": return B.add(1,B.mul(logOnePlus(complete(s,"qi")),level*.1));
      case "beiMing": return B.add(1,B.div(logOnePlus(completeCore(s,"joules")),10));
      case "longXiang": return B.pow(1.2,level);
      case "jiaYi": return B.BN(4);
      case "xiangLong": return B.mul(B.pow(1.3,level),abilityMultiplier(s,"liuMai"));
      case "xiaoLi": return B.add(1,B.mul(.1,logOnePlus(effectiveStock(s,"heart"))));
      case "lingXi": return s.intuitionPurchased?B.add(1,B.mul(.1,logOnePlus(effectiveStock(s,"heart")))):B.ONE;
      case "shenDao": return B.BN(2);
      default: return B.ONE;
    }
  }
  function lawMultiplier(s) { return WIS.Core.Amount?.enabled()?WIS.Core.AmountFormulas.power(WIS.Meta.Treasures.affineQuantity(s,'lawImprint',1,1),.5):B.sqrt(B.add(1,WIS.Meta.Treasures.count(s,'lawImprint'))); }
  function acquisitionMultiplier(s,key) {
    if(key!=='qi'&&key!=='body')return B.mul(abilityMultiplier(s,"crystalMeditation"),key==='heart'&&completed(s,'martialAutumn')?50:1);
    let gain=B.mul(B.mul(abilityMultiplier(s,"danJin"),abilityMultiplier(s,"geneEnergy")),imprintMultiplier(s,key==="body"?"sacredBodyImprint":"godBodyImprint",.25));
    if(lv(s,'divineBody'))gain=B.mul(gain,abilityMultiplier(s,'divineBody'));
    if(lv(s,'undying'))gain=B.mul(gain,abilityMultiplier(s,'undying'));
    return gain;
  }
  // Only mutate the caller's private candidate, after all payment terms.
  // The same incoming-stock integral used by Changsheng handles a zero heart.
  function applyHeartSpendRewards(s,n,spent) {
    if (heartDisabled(s)) return {qi:B.ZERO,body:B.ZERO};
    if(WIS.Core.Amount?.enabled()){const A=WIS.Core.Amount,rewards=WIS.Cultivation.MartialAmount.heartRewards(s,n,spent);for(const key of ['qi','body'])if(A.compare(rewards[key],0)>0)rewards[key]=grant(n,key,rewards[key]);return Object.fromEntries(Object.entries(rewards).map(([k,v])=>[k,A.project(v)]));}
    const rewards={qi:B.ZERO,body:B.ZERO};
    if (!active(s) || !B.gt(spent || 0,0)) return rewards;
    const candidate={...s,cultivation:{...s.cultivation,systems:{...s.cultivation.systems,martial:n}}};
    for (const [key,ability] of [["qi","tianMo"],["body","ciHang"]]) if (lv(candidate,ability)) {
      const base=WIS.Core.Penalties.cultivationGain(s,B.mul(B.mul(spent,10),acquisitionMultiplier(candidate,key)));
      const gain=changShengGain({emperor:emperorActive(s),kinds:1,base,current:amount(candidate,key),thresholds:conversionThresholds(candidate,key)},1,{resource:key,state:candidate});
      rewards[key]=grant(n,key,WIS.Cultivation.Science.contractGain(s,gain));
    }
    return rewards;
  }
  function qiPowerLead(s,key) {
    const A = WIS.Core.Amount;
    if (!A?.enabled()) {
      const d = B.sub(B.log10(B.add(B.div(coreAmount(s,"joules"),10),1)),logOnePlus(coreAmount(s,"power")));
      return key === "qi" ? d : B.mul(d,-1);
    }
    const j = A.add(completeCore(s,"joules"),10), p = A.scale(A.add(completeCore(s,"power"),1),10);
    let [ahead,behind] = key === "qi" ? [j,p] : [p,j];
    // The penalty starts at sqrt(10) and reaches its floor before 10^10.
    if (A.compare(ahead,A.scale(behind,3)) <= 0) return B.ZERO;
    if (A.compare(ahead,A.scale(behind,"1e10")) >= 0) return B.BN(10);
    // Scale both complete stocks by one common monomial. Even above the
    // logarithm coordinate capacity, the remaining ratio is of ordinary size.
    const anchor = A.project(behind);
    if (anchor.layer >= 2) {
      ahead = A.divide(ahead,anchor);
      behind = A.divide(behind,anchor);
    }
    return WIS.Core.AmountFormulas.logRatio(ahead,behind);
  }
  function efficiency(s,key) {
    let e = acquisitionMultiplier(s,key);
    if ((key === 'qi' || key === 'body') && achievement(s,'martialHeart')) e = B.mul(e,1.25);
    if ((key === 'heart' || key === 'soul') && achievement(s,'martialSoul')) e = B.mul(e,willMultiplier(s));
    if (lv(s,"jiaYi") && ["qi","body"].includes(key)) e = B.mul(e,abilityMultiplier(s,"jiaYi"));
    if (key === "qi" && lv(s,"taiXuan")) e = B.mul(e,abilityMultiplier(s,"taiXuan"));
    if (key === "qi" && achievement(s,"martialInnate")) e = B.mul(e,2);
    if (key === "body") {
      if (lv(s,"yiJin")) e = B.mul(e,abilityMultiplier(s,"yiJin"));
      if (lv(s,"yiGu")) e = B.mul(e,abilityMultiplier(s,"yiGu"));
      if (lv(s,"yiSui")) e = B.mul(e,abilityMultiplier(s,"yiSui"));
    }
    if (key === "qi" && lv(s,"beiMing")) e = B.mul(e,abilityMultiplier(s,"beiMing"));
    if (key === "heart") {
      for (const id of ["ganDong","duGu"]) if (lv(s,id)) e = B.mul(e,abilityMultiplier(s,id));
    }
    if (key === "soul" && lv(s,"yueNv")) e = B.mul(e,abilityMultiplier(s,"yueNv"));
    if (key === "heart") {
      if (challenge(s) === "martialHeartIntent") e = B.mul(e,.5);
      else if (completed(s,"martialHeartIntent")) e = B.mul(e,2);
    }
    if (challenge(s) === "martialQiPower" && ["qi","body"].includes(key)) {
      const lead = qiPowerLead(s,key);
      if (B.gt(lead,.5)) e = B.mul(e,B.max(.1,B.div(1,B.add(1,B.sub(lead,.5)))));
    }
    return e;
  }
  function preview(s,key) { return conversionQuote(s,key,'preview'); }
  function harmonicInput(values,halfPremium=false) {
    const m=values.reduce((a,b)=>B.min(a,b));
    if (!B.gt(m,0)) return B.ZERO;
    const sum=values.reduce((s,x)=>B.add(s,B.div(m,x)),B.ZERO);
    const mean=B.mul(m,B.div(values.length,sum));
    return halfPremium ? B.div(B.add(m,mean),2) : mean;
  }
  function* quoteParts(s,key,purpose,options) {
    options?.onCostStage?.('quoteMs');
    const amounts=WIS.Cultivation.MartialAmount,A=WIS.Core.Amount;
    if(options&&key==='soul'&&soulBlocked(s))return amounts.emptyPreview(key,'挑战中无法获得神魂');
    try {
      // The offer identity stays local to this conversion. No private
      // posting data is added to a quote, receipt, or saved record.
      const p={};
      const quote=options?yield* prove(amounts.createAutomaticQuoteWork(s,key,options.numericScope,options.priceGroup,options.incomeScope,options.freeBalance,p),options):amounts.preview(s,key,purpose);
      Object.assign(p,quote);
      if(p.allowed&&A.compare(p.costQuantities.heart??0,0)>0&&(lv(s,'tianMo')||lv(s,'ciHang'))){
        const n=normalize(get(s));
        for(const [k,cost] of Object.entries(p.costQuantities))if(resourceKeys.includes(k))debit(n,k,cost);
        grant(n,key,p.gainQuantity,p.depositQuantity,p);
        p.heartRewards=applyHeartSpendRewards(s,n,p.costQuantities.heart);
        // Soul spends only martial resources. Retain the receipts with the debit.
        if(purpose!=='preview' && key==='soul' && A.enabled())p.rewardedSoul=n;
      }
      return p;
    } catch(error) {
      if(error.code!=='amount-unresolved'&&error.code!=='amount-formula-unresolved')throw error;
      return {...amounts.emptyPreview(key,'当前数值精度不足，无法确认本次收益'),precisionLimited:true};
    }
  }
  function conversionQuote(s,key,purpose) {
    if(key==='soul' && soulBlocked(s))return WIS.Cultivation.MartialAmount.emptyPreview(key,'挑战中无法获得神魂');
    if(WIS.Core.Amount?.enabled()||key==='soul'&&lv(s,'immortalPlatform')){
      return immediate(quoteParts(s,key,purpose,null));
    }
    const result = {key,gain:B.ZERO,costs:{},allowed:false,reason:"当前未选择武道",efficiency:B.ONE,heartExponent:B.ONE};
    result.consumed = result.costs;
    if (!active(s) || !resourceKeys.includes(key)) return result;
    const n = get(s), free = freeConversion(s,key), inputs = free ? {} : result.costs;
    const costs = result.costs;
    let input = B.ZERO;
    if (key === "qi" || key === "body") {
      const coreKey = key === "qi" ? "joules" : "power";
      inputs[coreKey] = coreAmount(s,coreKey); input = B.div(inputs[coreKey],key === "qi" ? 10000 : 1000);
    } else if (key === "heart") {
      for (const k of ["qi","body"]) inputs[k] = !free && harmony(s) ? B.sub(amount(s,k),B.min(amount(s,k),effectiveStock(s,"heart"))) : amount(s,k);
      input = B.div(harmonicInput([inputs.qi,inputs.body]),5);
    } else {
      for (const k of ["qi","body","heart"]) inputs[k] = amount(s,k);
      input = harmonicInput([B.div(inputs.qi,10),B.div(inputs.body,10),inputs.heart],true);
    }
    result.efficiency = efficiency(s,key);
    const exponent = ["qi","body"].includes(key) ? conversionExponent(s) : key==='soul'?soulExponent(s):B.ONE;
    result.heartExponent = exponent;
    const current = n.resources[key].amount;
    result.investment = B.mul(input,result.efficiency);
    const start=free?B.ZERO:current;
    const unpowered=B.pow(start,B.div(1,exponent)),base=F(unpowered);
    const potential=B.add(base,result.investment);
    if(!free)result.potential=potential;
    // Use the increment form when subtracting two large roots would erase the gain.
    result.gain=B.eq(input,0)?B.ZERO:start.layer>0 && B.gt(start,1) && B.lte(result.investment,base)
      ? incrementalGain(start,unpowered,result.investment,exponent)
      : B.max(0,B.sub(B.pow(inverseF(potential),exponent),start));
    result.gain=balancedGain(s,key,start,result.investment,exponent,result.gain);
    result.gain=applyDragonlessReward(s,key,humanGain(powerGain(result.gain,gainExponent(s,key)),humanGainRule(s,key)));
    result.gain=WIS.Core.Penalties.cultivationGain(s,result.gain);
    result.gain=WIS.Core.Penalties.settleGoogolGain(key,start,result.gain,s);
    result.gain=WIS.Cultivation.Science.contractGain(s,result.gain);
    const reached=free && B.lte(result.gain,current);
    if(free)result.gain=reached?B.ZERO:B.sub(result.gain,current);
    result.gain=creditableGain(current,result.gain);
    if (!B.gt(B.add(current,result.gain),current)) result.gain = B.ZERO;
    result.allowed = B.gt(input,0) && B.gt(result.gain,0);
    result.reason = result.allowed ? "" : reached && B.gt(input,0) ? "已达到当前兑换上限" : "投入不足或没有可表示的收益";
    result.heartRewards={qi:B.ZERO,body:B.ZERO};
    if (result.allowed && B.gt(costs.heart || 0,0) && (lv(s,"tianMo") || lv(s,"ciHang"))) {
      const candidate=normalize(n);
      for (const [k,cost] of Object.entries(costs)) if (resourceKeys.includes(k)) debit(candidate,k,cost);
      grant(candidate,key,result.gain);
      result.heartRewards=applyHeartSpendRewards(s,candidate,costs.heart);
    }
    return result;
  }
  // Only the historical counter may round down. The actual conversion,
  // stock, potential and cost keep the full quote. A single fractional
  // tail can exhaust the denominator budget before add() returns.
  function boundInvestmentOperand(value, increment) {
    const A=WIS.Core.Amount,P=WIS.Core.AmountProducts;
    const tail=value.tail;
    if(!tail.length||!tail.some(word=>word.length>P.tailPolicy.coefficientDigits))return value;
    try {
      if(!P.wordKinds(tail))return value;
      const proof=A.compact(value);
      if(!proof.compacted||A.compare(proof.lossUpper,A.scale(proof.value,'1e-24'))>0)return value;
      // Do not lower an already published cumulative investment. The
      // incoming lower bound must pay for the entire prior shortfall.
      if(increment&&A.compare(proof.lossUpper,increment)>=0)return value;
      return proof.value;
    }catch(error){
      if(error.code==='rank-cost-unresolved'||/^amount-.*unresolved$/.test(error.code))return value;
      throw error;
    }
  }
  function addHeartInvestment(previous,incoming) {
    const A=WIS.Core.Amount;
    const increment=boundInvestmentOperand(incoming);
    const history=boundInvestmentOperand(previous,increment);
    return archiveHeartInvestment(A.add(history,increment));
  }
  function archiveHeartInvestment(value) {
    const A = WIS.Core.Amount, P = WIS.Core.AmountProducts;
    const tail = value.tail;
    if (tail.length <= P.tailPolicy.capacity && !tail.some(word => /^-?@sum:/.test(word))) return value;
    try {
      // Both production compactors return a lower bound and an upper bound on its shortfall.
      const packed = P.boundFundingArchive(tail);
      const proof = packed ? {value: A.fromParts(value.main, packed.words), lossUpper: A.fromParts(0, packed.errorWords)} : A.compact(value);
      const lower = proof.value;
      if (lower === value || lower.main !== value.main) return value;
      // Comparing against the lower value is conservative even with mixed signs.
      return A.compare(proof.lossUpper, A.scale(lower, '1e-24')) <= 0 ? lower : value;
    } catch (error) {
      if (error.code === 'amount-negative' || error.code === 'rank-cost-unresolved' || /^amount-.*unresolved$/.test(error.code)) return value;
      throw error;
    }
  }
  function applyConversion(s,n,key,p){
    const A=WIS.Core.Amount,core={};
    for(const [k,cost]of Object.entries(p.costQuantities)){if(resourceKeys.includes(k))debit(n,k,cost);else Object.assign(core,WIS.Core.Resources.prepareTerms({},k,A.words(A.subtract(WIS.Core.Resources.readExact('core.'+k,s),cost)),{exactBalance:true}));}
    if(key==='heart')n.heartLedgerExponent=p.heartExponent;
    grant(n,key,p.gainQuantity,p.depositQuantity,p);applyHeartSpendRewards(s,n,p.costQuantities.heart);
    if(key==='heart'){
      // grant already rebased the potential on the credited balance for a free conversion.
      if(p.potentialQuantity!==undefined)Object.assign(n,A.fieldParts(p.potentialQuantity,'heartPotential'));
      Object.assign(n,A.fieldParts(addHeartInvestment(A.field(n,'heartInvestment'),p.investmentQuantity),'heartInvestment'));
    }
    return Object.keys(core).length?core:null;
  }
  function consumeCadence(n,cursor) {
    n.automationTime=B.ZERO;
    delete n.halfSecondAutomation;
    if(WIS.Core.Amount?.enabled())n.automationTimeResidual=[];
    n.automationCursor=cursor;
  }
  function settleExactConversion(s,key,p,nextCursor=null) {
    return immediate(conversionParts(s,key,p,nextCursor,null));
  }
  function* conversionParts(s,key,p,nextCursor,options,flow=null) {
    options?.onCostStage?.('creditMs');
    const n=p.rewardedSoul || normalize(get(s));
    if(nextCursor!==null)consumeCadence(n,nextCursor);
    const core=p.rewardedSoul ? null : applyConversion(s,n,key,p);
    if(options){options.onCommitProgress?.('martial:conversion');yield;}
    // A free automatic fill starts with a normalized candidate. The only
    // writes here are bounded wallet grants, including the later wind/cloud
    // links. A payment, cadence write or heart ledger needs revalidation.
    const fill=options&&nextCursor===null&&!s.activeChallenge&&key!=='heart'&&
      !p.rewardedSoul&&!core&&!Object.keys(p.costQuantities).length&&
      WIS.Core.ResourcePrecision?.active()&&freeConversion(s,key);
    yield* commitStages(s,n,core,key,null,fill,null,options,flow);
    if(flow)for(const [resource,cost] of Object.entries(p.costQuantities))recordAutomatic(flow,'spent',resource,cost);
    return true;
  }
  function convert(s,key) {
    WIS.Core.Runtime?.assertMutable?.();
    const p = conversionQuote(s,key,'manual'); if (!p.allowed) return false;
    if(WIS.Core.Amount?.enabled())return settleExactConversion(s,key,p);
    const n = normalize(get(s)), core = {};
    for (const [k,cost] of Object.entries(p.costs)) {
      if (resourceKeys.includes(k)) debit(n,k,cost);
      else { core[k] = B.sub(coreAmount(s,k),cost); core[k+"GainResidual"] = B.ZERO; core[k+"GainResidualTail"] = []; }
    }
    if(key==='heart')n.heartLedgerExponent=p.heartExponent;
    grant(n,key,p.gain);
    applyHeartSpendRewards(s,n,p.costs.heart);
    if (key === "heart") { if(p.potential!==undefined)n.heartPotential = p.potential; n.heartInvestment = B.add(n.heartInvestment,p.investment); }
    commit(s,n,Object.keys(core).length ? core : null,key); return true;
  }
  function slots(s) {
    if (challenge(s) === "martialMeridians") return 1;
    return 1 + (lv(s,"reverseArt") ? 1 : 0) + (completed(s,"martialMeridians") ? 2 : 0)
      + (achievement(s,"martialInnerMastery") ? 1 : 0);
  }
  const slotUsed = s => C.abilities.filter(a => a.slot && lv(s,a.key)).length;
  const essenceKeys = Object.freeze(['dragonEssence','phoenixEssence']);
  const essenceUnlocked = (s,key) => s.meta.martialQualifications?.[key] === true;
  const essenceMultiplier = (s,key) => WIS.Core.Amount?.enabled()
    ? WIS.Meta.Treasures.affineValue(s,key,.1,1) : B.add(1,B.mul(.1,WIS.Meta.Treasures.count(s,key)));
  // Ownership survives seals. Dragon and phoenix essences also survive resets.
  const abilityLevel = (s,key) => essenceKeys.includes(key) && essenceUnlocked(s,key) ? 1 : ownedLevel(s,key);
  const acupointPrice = level => 100+20*level;
  const lateUpgrades=Object.freeze({daoAncestor:'C5',roadEnd:'C6',beyondDao:'C8'});
  const firstUnlockGates = Object.freeze({
    daoAncestor: { stock: 'universeCoefficient', symbol: 'N', minimum: 1000 },
    roadEnd: { stock: 'multiverseCoefficient', symbol: 'N²', minimum: 10 },
    selfTransformation: { order: 3 },
    sacrificeDao: { order: 10 },
    beyondDao: { order: 99 }
  });
  // UI and purchase hints share the original first-purchase exemption.
  function firstOrderMinimum(s,key) {
    return get(s).history?.unlockedAbilities[key] ? 0 : firstUnlockGates[key]?.order || 0;
  }
  function firstUnlockGate(s,key) {
    const gate = firstUnlockGates[key];
    if (!gate) return null;
    if (get(s).history?.unlockedAbilities[key]) return { met:true, note:'已解锁过，重修免量级要求' };
    const { stock, symbol, minimum, order } = gate;
    if (stock) {
      const U = WIS.Meta.UniverseCoefficients, A = WIS.Core.Amount;
      const met = A?.enabled() ? A.compare(U.quantity(s,stock),minimum) >= 0 : B.gte(U.amount(s,stock),minimum);
      return { met, note:'首次需当前 ' + symbol + ' ≥ ' + minimum + '（不消耗）' };
    }
    const met = BigInt(WIS.Meta.HighMultiverse.get(s).order) >= BigInt(order);
    const power = String(order).replace(/[0-9]/g, digit => '⁰¹²³⁴⁵⁶⁷⁸⁹'[digit]);
    return { met, note:'首次需高阶多元达到 N' + power + (met ? '（已满足）' : '（行动·无限升阶）') };
  }
  // Finite decimals for the bounded training and unlock curves. Keep the
  // full requirement (not a fee) until it is compared to the signed wallet.
  const xingYiHearts = Array.from({length:byKey.get("xingYi").maxLevel+1},
    (_,level) => String(15n * 125n ** BigInt(level)) + "e-" + 2*level);
  const longXiangNeeds = Array.from({length:byKey.get("longXiang").maxLevel},
    (_,i) => String(60n * 14n ** BigInt(i)) + "e-" + i);
  function abilityView(s,key) {
    const a = byKey.get(key), level = a ? abilityLevel(s,key) : 0;
    if (!a) return {key,level:0,maxLevel:0,cost:B.ZERO,requirements:{qi:B.ZERO,body:B.ZERO,heart:B.ZERO},allowed:false,reason:"未知能力",effectText:""};
    const next = level+1, requirements = {qi:B.ZERO,body:B.ZERO,heart:B.ZERO};
    if (key !== "geneEnergy" || level === 0) for (const [k,v] of Object.entries(a.requirements)) requirements[k] = B.BN(v);
    if (key === 'mindPlanet') requirements.heart=B.BN([500,1000,2500][Math.min(level,2)]);
    if(key==='dragonTransform')requirements.body=B.BN(2e6*2**level);
    if (key === "xingYi") requirements.heart = xingYiHearts[level];
    if (["qianKun","liuMai"].includes(key)) requirements.qi = B.BN(20 * 2 ** level);
    let cost = Array.isArray(a.price) ? B.BN(a.price[Math.min(level,a.price.length-1)]) : B.BN(a.price);
    if(key==='acupoints')cost=B.BN(acupointPrice(level));
    if(key==='dragonTransform')cost=B.BN(2e5*2**level);
    if (key === "xingYi") cost = B.BN(2+Math.floor(level/2));
    if (key === "xiangLong") cost = B.BN(1+Math.floor(level/3));
    if (key === "liuMai") cost = B.BN(next);
    if (key === "duoMing") cost = B.BN(2+Math.floor(level/2));
    if (a.group && !level) {
      const count = C.abilities.filter(x => x.group === a.group && (get(s).abilities[x.key] || 0)>0).length;
      const factor = (a.group === "guoshu" ? 1.5 : 2) ** count;
      requirements.heart = B.mul(requirements.heart,factor);
      if (a.group === "jueji") cost = B.mul(cost,factor);
    }
    if (a.branch === "inner" && lv(s,"changSheng")) cost = B.mul(cost,10*(innerCount(s)+1));
    let reason = !active(s) ? "当前未选择武道" : level >= a.maxLevel ? "已达上限" : key === "longXiang" && level ? "龙象通过修炼进度升级" : "";
    if(!reason&&!abilityEnabled(s,key))reason='化龙挑战仅允许秘境流能力';
    if (!reason && (key === 'wind' || key === 'cloud' || a.branch === 'huntian' || essenceKeys.includes(key) || middleHumanArts.includes(key)) && !achievement(s,'martialMiddleEra')) reason='需获得中武时代成就';
    if (!reason && key === 'emperorTribulation') {
      const upgrade = WIS.Core.Config.challenges.martialEmperor.purchaseInfinityUpgrade;
      if (!WIS.Meta.Infinity.has(s, upgrade)) reason = '需无限强化·' + WIS.Meta.InfinityConfig.nodes[upgrade].name;
    }
    const requiredUpgrade=lateUpgrades[key];
    if(!reason&&requiredUpgrade&&!WIS.Meta.Infinity.has(s,requiredUpgrade))reason='需无限强化·'+WIS.Meta.InfinityConfig.nodes[requiredUpgrade].name;
    if(!reason&&key==='fiveRealms'&&!completed(s,'martialEmperor'))reason='需完成大帝劫';
    if(!reason&&key==='immortalPlatform'&&lv(s,'dragonTransform')<9)reason='需化龙九变9级';
    if(!reason&&key==='shenJin'&&!harmony(s))reason='需内三合成就';
    if(!reason&&key==='lifeCore'&&lv(s,'geneEnergy')<3)reason='需基因源能3级';
    if(!reason&&key==='innerWorld'&&lv(s,'mindPlanet')<3)reason='需识海星球3级';
    if (!reason && a.prerequisites.some(k => !lv(s,k))) reason = "前置能力未解锁";
    const gate = level ? null : firstUnlockGate(s,key);
    if (!reason && gate && !gate.met) reason = gate.note;
    if (!reason && a.slot && !level && slotUsed(s) >= slots(s)) reason = "内功槽位已满";
    if (!reason && Object.entries(requirements).some(([k,v]) => WIS.Core.Amount?.enabled()?WIS.Core.Amount.compare(quantity(s,k),v)<0:B.lt(amount(s,k),v))) reason = "当前资源未达到要求";
    const costResource = level > 0 ? a.upgradeResource : "soul";
    if (!reason && (WIS.Core.Amount?.enabled()?WIS.Core.Amount.compare(quantity(s,costResource),cost)<0:B.lt(amount(s,costResource),cost))) reason = ({soul:"神魂",body:"体",qi:"气"}[costResource]) + "不足";
    return {...a,level,maxLevel:a.maxLevel,cost,costResource,requirements,allowed:!reason,reason,unlockNote:gate?.note,effectText:a.description};
  }
  const canBuy = (s,key) => abilityView(s,key).allowed;
  function canPurchaseAt(s,method,[key,count]=[]) {
    return WIS.Core.Runtime.withEvaluationState(s,()=>{
      if(method==='setAutomation')return canSetAutomation(s,key,count);
      if(method==='convert')return conversionQuote(s,key,'manual').allowed;
      if(method==='buyFamily')return active(s)&&C.abilities.some(a=>a.family===key&&a.key!=="changSheng"&&
        (!a.slot||abilityLevel(s,a.key)>0)&&canBuy(s,a.key));
      if(method==='buyBatch'&&(!active(s)||![1,5,10,"max"].includes(count)))return false;
      return byKey.has(key)&&canBuy(s,key);
    });
  }
  function buy(s,key,flow=null) {
    WIS.Core.Runtime?.assertMutable?.(); const view = abilityView(s,key); if (!view.allowed) return false;
    const n = normalize(get(s)); debit(n,view.costResource,view.cost); n.abilities[key] = view.level+1;
    if(!n.history)n.history={unlockedAbilities:{}};
    n.history.unlockedAbilities[key]=true;
    const archived=key==='changSheng'&&s.meta?.statistics&&WIS.Cultivation.PathStatistics?.archive(s);
    if (key === "changSheng") {
      for (const a of C.abilities) if (a.branch === "inner") delete n.abilities[a.key];
      n.longxiangProgress = B.ZERO;if(WIS.Core.Amount?.enabled())n.longxiangProgressResidual=[];
    }
    commit(s,n);
    if(archived)s.meta.statistics.pathProgress=archived;
    recordAutomatic(flow,'spent',view.costResource,view.cost);
    if (key === 'wind' || key === 'cloud' || key === 'fiveRealms' || key==='daoAncestor' || key==='beyondDao') recordEraAchievements(s);
    if (view.branch === "inner" && view.level === 0) recordInnerMastery(s);
    if (["stealHeaven","innerHarmony","innate","emperorTribulation","shatterVoid",...essenceKeys].includes(key)) s.meta = {...s.meta,martialQualifications:{...s.meta?.martialQualifications,[key]:true}};
    return true;
  }
  // A manual bulk action publishes one candidate. Each ordinary level uses
  // the same price, prerequisite, debit and unlock effects as a single click.
  function purchaseDraft(s,run) {
    WIS.Core.Runtime?.assertMutable?.();
    if (!active(s)) return false;
    const draft = WIS.Core.State.createDraft(s);
    if (!run(draft.state)) return false;
    const result = draft.finish();
    s.cultivation = result.cultivation;
    s.meta = result.meta;
    return true;
  }
  function purchaseLevels(s,key,limit,flow=null) {
    const ability = byKey.get(key);
    if (!ability || !buy(s,key,flow)) return false;
    const remaining = Math.min(limit-1,ability.maxLevel-abilityLevel(s,key));
    if (remaining <= 0) return true;
    // The first level above also checks achievement thresholds before funds
    // decrease further. Subsequent acupoints have no new gates or effects.
    if (key === "acupoints") {
      const level = abilityLevel(s,key), A = WIS.Core.Amount;
      const available = A?.enabled() ? quantity(s,"soul") : amount(s,"soul");
      const price = count => count * (acupointPrice(level) + acupointPrice(level+count-1)) / 2;
      let low=0, high=remaining;
      while (low < high) {
        const mid = Math.ceil((low+high)/2), cost = price(mid);
        if (A?.enabled() ? A.compare(available,cost)>=0 : B.gte(available,cost)) low=mid;
        else high=mid-1;
      }
      if (low) {
        const n = normalize(get(s));
        debit(n,"soul",price(low));
        n.abilities.acupoints=level+low;
        commit(s,n);
        recordAutomatic(flow,'spent','soul',price(low));
      }
    } else {
      for (let i=0; i<remaining; i++) if (!buy(s,key,flow)) break;
    }
    return true;
  }
  function buyBatch(s,key,count) {
    if (!byKey.has(key) || ![1,5,10,"max"].includes(count)) return false;
    return purchaseDraft(s,trial=>purchaseLevels(trial,key,count==="max"?byKey.get(key).maxLevel:count));
  }
  function buyFamily(s,family) {
    const list = C.abilities.filter(a=>a.family===family && a.key!=="changSheng");
    if (!list.length) return false;
    return purchaseDraft(s,trial=>{
      let changed=false, progress;
      // Give first unlocks priority. Revisit prerequisites unlocked by an
      // upgrade in this pass. Every success increases a bounded level.
      do {
        progress=false;
        for (const a of list) {
          if (!a.slot && !abilityLevel(trial,a.key) && buy(trial,a.key)) progress=true;
        }
        for (const a of list) {
          const level=abilityLevel(trial,a.key);
          if (level && level<a.maxLevel && purchaseLevels(trial,a.key,a.maxLevel)) progress=true;
        }
        if (progress) changed=true;
      } while (progress);
      return changed;
    });
  }
  const curve = (value,coefficient,exponent=1.25) => WIS.Core.Amount?.isAmount(value)?B.mul(coefficient,B.div(WIS.Core.AmountFormulas.powerOnePlusMinusOne(value,exponent),B.sub(B.pow(2,exponent),1))):B.mul(coefficient,B.div(B.sub(B.pow(B.add(value,1),exponent),1),B.sub(B.pow(2,exponent),1)));
  function qiPowerSource(s,level=lv(s,"qianKun")) {
    return level ? B.mul(B.mul(curve(complete(s,"qi"),2),level),abilityMultiplier(s,"liuMai")) : B.ZERO;
  }
  function sources(s) {
    if (!active(s)) return {joules:B.ZERO,power:B.ZERO,qiPower:B.ZERO};
    let q = curve(complete(s,"qi"),20), body = curve(complete(s,"body"),2,lv(s,"shenJin")?1.5:1.25);
    if (lv(s,"mingJin")) body = B.mul(body,abilityMultiplier(s,"mingJin"));
    if (lv(s,"anJin")) body = B.mul(body,abilityMultiplier(s,"anJin"));
    if (lv(s,"huaJin")) body = B.mul(body,abilityMultiplier(s,"huaJin"));
    if(lv(s,'acupoints'))body=B.mul(body,abilityMultiplier(s,'acupoints'));
    if(lv(s,'fleshRebirth'))q=B.mul(q,abilityMultiplier(s,'fleshRebirth'));
    body=B.mul(body,abilityMultiplier(s,'lifeCore'));
    q = B.mul(q,abilityMultiplier(s,"jiuYang"));
    q = B.mul(q,abilityMultiplier(s,"longXiang"));
    if(lv(s,'undying')){
      const factor=abilityMultiplier(s,'undying');
      q=B.mul(q,factor);body=B.mul(body,factor);
    }
    const qiPower = qiPowerSource(s);
    if (lv(s,"jiaYi")) {q = B.mul(q,.5); body = B.mul(body,.5);}
    if (challenge(s) === "martialIntentQi") q = B.ZERO;
    else if (completed(s,"martialIntentQi")) q = B.mul(q,3);
    return {joules:B.mul(q,imprintMultiplier(s,'sourceStoneImprint',.4)),power:B.mul(body,imprintMultiplier(s,'emperorImprint',.4)),qiPower:B.mul(qiPower,imprintMultiplier(s,'emperorImprint',.4))};
  }
  function googolEffects(s) {
    return lv(s,'redDustImmortal')?[{id:'martial-redDustImmortal-googolPenalty',name:'红尘中仙',group:'武道',target:'googolPenalty',layer:'strengthMultiplier',value:abilityMultiplier(s,'redDustImmortal')}]:[];
  }
  function effects(s) {
    if (!active(s)) return [];
    const result = [], effect = (id,target,value,layer="regionMultiplier",dependencies=[]) => ({id:"martial-"+id+"-"+target,name:byKey.get(id)?.name || "武道",group:"武道",target,layer,value:typeof value === "function" ? value(s) : value,valueAt:typeof value === "function" ? value : null,dynamicResources:dependencies});
    for (const [id,target] of [['dragonEssence','fitness'],['phoenixEssence','training'],['phoenixEssence','focus']])
      if (essenceUnlocked(s,id)) result.push(effect(id,target,current=>essenceMultiplier(current,id),'sourceMultiplier'));
    if(lv(s,'dragonTransform'))result.push(effect('dragonTransform','rock',current=>abilityMultiplier(current,'dragonTransform'),'sourceMultiplier',['martialBody']));
    if(lv(s,'fistIntent'))result.push(effect('fistIntent','power',current=>abilityMultiplier(current,'fistIntent'),'regionExponent',['martialSoul']));
    result.push(...googolEffects(s));
    for(const [id,stock] of [['trueGodHeart','universeCoefficient'],['leafHeaven','multiverseCoefficient']])
      if(lv(s,id))for(const target of ['joules','power'])result.push(effect(id,target,current=>abilityMultiplier(current,id),'regionMultiplier',[stock]));
    if(lv(s,'divineKingdom'))for(const target of ['joules','power'])result.push(effect('divineKingdom',target,current=>abilityMultiplier(current,'divineKingdom'),'regionExponent',['martialQi','martialBody','martialHeart','martialSoul']));
    if(lv(s,'daoPalace'))for(const [owned,target]of [['killingIntentSubstancePurchased','killingIntent'],['energyCyclePurchased','ghostBrain']])if(s[owned])result.push(effect('daoPalace',target,current=>abilityMultiplier(current,'daoPalace'),'sourceMultiplier',['martialQi']));
    if(lv(s,'fourPoles'))for(const [owned,target]of [['elementalizationPurchased','elementalization'],['ultimateIntentPurchased','ultimateIntent']])if(s[owned])result.push(effect('fourPoles',target,current=>abilityMultiplier(current,'fourPoles'),'sourceExponent',['martialBody']));
    if (lv(s,"gangJin")) result.push(effect("gangJin","power",abilityMultiplier(s,"gangJin")));
    if (lv(s,"sanTi")) result.push(effect("sanTi","joules",abilityMultiplier(s,"sanTi")));
    for (const id of ["taiJi","baGua"]) if (lv(s,id)) for (const target of ["joules","power"]) result.push(effect(id,target,abilityMultiplier(s,id)));
    if (lv(s,"xingYi")) for (const target of ["joules","power"]) result.push(effect("xingYi",target,abilityMultiplier(s,"xingYi")));
    if (lv(s,"jiuYin")) result.push(effect("jiuYin","power",current=>abilityMultiplier(current,"jiuYin"),"regionMultiplier",["martialQi"]));
    if (lv(s,"xiangLong")) result.push(effect("xiangLong","rock",current=>abilityMultiplier(current,"xiangLong"),"sourceMultiplier",["martialQi"]));
    if (lv(s,"xiaoLi")) result.push(effect("xiaoLi","focus",current=>abilityMultiplier(current,"xiaoLi"),"sourceMultiplier",["martialHeart"]));
    if (lv(s,"lingXi")) result.push(effect("lingXi","focus",current=>abilityMultiplier(current,"lingXi"),"sourceMultiplier",["martialHeart"]));
    if (lv(s,"duoMing")) result.push(effect("duoMing","killingIntent",abilityMultiplier(s,"duoMing"),"sourceMultiplier"));
    if (lv(s,"shenDao")) result.push(effect("shenDao","ghostBrain",abilityMultiplier(s,"shenDao"),"sourceMultiplier"));
    return result;
  }
  function heartReliefEnabled(s) {
    return active(s) && !["martialStealHeaven","martialAutumn","martialHeartless"].includes(challenge(s));
  }
  function enoughHeart(heart, need) {
    return WIS.Core.Amount?.isAmount(heart) ? WIS.Core.Amount.compare(heart,need) >= 0 : B.gte(heart,need);
  }
  function heartRemovesStage(s,stage) {
    return heartReliefEnabled(s) && enoughHeart(complete(s,"heart"),heartRequirementValue(stage));
  }
  const lateHeartStages = WIS.Core.Config.softcaps.filter(stage => Object.prototype.hasOwnProperty.call(C.lateHeartThresholds,stage.name));
  function computeHeartRequirement(stage) {
    const name = typeof stage === "string" ? stage : stage?.name || "";
    if (Object.prototype.hasOwnProperty.call(C.lateHeartThresholds,name)) return C.lateHeartThresholds[name];
    for (const [label,value] of Object.entries(C.heartThresholds)) if (name.includes(label)) return B.BN(value);
    let threshold = typeof stage === "number" || B.isDecimal(stage) ? stage : stage?.power ?? stage?.threshold ?? stage?.requirement ?? stage?.start ?? stage?.startPower;
    if (threshold == null && WIS.Core.Config?.softcaps) threshold = WIS.Core.Config.softcaps.find(x => x.name === name)?.threshold;
    if (threshold != null) {
      const match = lateHeartStages.find(stage => B.eq(threshold,stage.threshold));
      if (match) return C.lateHeartThresholds[match.name];
    }
    return threshold == null ? B.BN(1000) : B.mul(1000,B.pow(B.div(nonnegative(threshold),"3.033e15"),.25));
  }
  // Only immutable configuration inputs are shared across states. Custom
  // stages and the coordinate arithmetic backend retain their original path.
  const configuredHeartRequirements = new Map((WIS.Core.Config?.softcaps || []).map(stage =>
    [stage,Object.freeze(computeHeartRequirement(stage))]));
  function heartRequirementValue(stage) {
    const constant = !B.coordinateArithmetic.active() && configuredHeartRequirements.get(stage);
    return constant || computeHeartRequirement(stage);
  }
  function heartRequirement(stage) {return new B.Decimal(heartRequirementValue(stage));}
  function heartWeight(s,stage) {
    const calculate = () => { const req = heartRequirementValue(stage);
      const heart = complete(s,"heart");
      if (B.eq(req,0) || enoughHeart(heart,req)) return B.ONE;
      const ratio = WIS.Core.Amount?.isAmount(heart) ? WIS.Core.AmountFormulas.powerRatio(heart,B.BN(req),C.balance.heartReliefPower)
        : B.pow(B.div(heart,req),C.balance.heartReliefPower);
      return B.mul(C.balance.heartReliefCap,ratio); };
    const memo = configuredHeartRequirements.has(stage) && WIS.Core.Effects?.scopeMemo(s);
    if (!memo) return calculate();
    // Weight depends on this frozen candidate's heart amount, not on the
    // resource being softened or its base exponent. Never retain it past scope.
    const key = B.coordinateArithmetic.active() ? "martial.heartWeights.coordinate" : "martial.heartWeights";
    if (!memo.has(key)) memo.set(key,new Map());
    const weights = memo.get(key);
    if (!weights.has(stage)) weights.set(stage,calculate());
    return weights.get(stage);
  }
  function heartExponent(s,stage,exponent) {
    const e = nonnegative(exponent,1);
    if (!heartReliefEnabled(s)) return e;
    const w = heartWeight(s,stage);
    return B.add(e,B.mul(B.sub(1,e),w));
  }
  function automaticUnlocked(s,key) {
    if (!resourceKeys.includes(key) || !active(s)) return false;
    if (["qi","body"].includes(key)) return Math.max(s?.lifetimeHighestScaleIndex || 0,s?.highestScaleIndex || 0,s?.powerSystem?.systems?.scale?.progress?.highestScaleIndex || 0) >= 3;
    return key === "heart" ? completed(s,"martialStealHeaven") : harmony(s);
  }
  function canSetAutomation(s,key,enabled) {
    return resourceKeys.includes(key)&&typeof enabled==="boolean"&&active(s)&&
      (!enabled||automaticUnlocked(s,key))&&get(s).automation[key]!==enabled;
  }
  function setAutomation(s,key,enabled) {
    WIS.Core.Runtime?.assertMutable?.();
    if(!canSetAutomation(s,key,enabled))return false;
    const n = normalize(get(s)); n.automation[key] = enabled; commit(s,n); return true;
  }
  // A timing update changes no resource ledger and has no acquisition receipts.
  // Runtime/imported states have already validated those ledgers. Normalize the
  // old sparse form once before copying just the branches this update writes.
  function timingCandidate(current) {
    if (!current.abilities || !current.automation || current.automationCursor === undefined ||
        resourceKeys.some(key=>current.automation[key] === undefined || !current.resources?.[key])) return normalize(current);
    return {...current};
  }
  function commitTiming(s,n,previousLevel) {
    const meta=grandHarmonyMeta(s,n,s.meta), effectsChanged=meta!==s.meta || n.abilities.longXiang!==previousLevel;
    s.cultivation={...s.cultivation,systems:{...s.cultivation.systems,martial:n}};
    if(meta!==s.meta)s.meta=meta;
    if(effectsChanged)WIS.Core.Effects?.invalidate?.();
  }
  function advance(s,seconds,period) {
    WIS.Core.Runtime?.assertMutable?.(); const dt = nonnegative(seconds); if (!active(s) || B.eq(dt,0)) return false;
    const n=timingCandidate(get(s)), A=WIS.Core.Amount, previousLevel=n.abilities.longXiang;
    const level=lv(s,'longXiang');
    if(level && level<13)n.abilities={...n.abilities};
    if(period>WIS.Core.Config.fixedSettlement.discreteCadenceSeconds)n.halfSecondAutomation=true;
    const interval=economicPeriod(n);
    if(A?.enabled()){let clock=A.add(A.field(n,'automationTime'),dt);if(A.compare(clock,interval)>0)clock=A.from(interval);Object.assign(n,A.fieldParts(clock,'automationTime'));
      let trained=level;
      if(trained&&trained<13){const factor=B.add(1,WIS.Core.AmountFormulas.logOnePlusRatio(A.field(n.resources.body))),gain=A.multiply(dt,factor);let progress=A.add(A.field(n,'longxiangProgress'),gain);
        while(trained<13){const need=longXiangNeeds[trained-1];if(A.compare(progress,need)<0)break;progress=A.subtract(progress,need);n.abilities.longXiang=++trained;}Object.assign(n,A.fieldParts(progress,'longxiangProgress'));}
      commitTiming(s,n,previousLevel);return true;
    }
    n.automationTime = B.min(interval,B.add(n.automationTime,dt));
    let l = level;
    if (l && l < 13) {
      n.longxiangProgress = B.add(n.longxiangProgress,B.mul(dt,B.add(1,B.log10(B.add(n.resources.body.amount,1)))));
      while (l < 13) { const need = B.BN(longXiangNeeds[l-1]); if (B.lt(n.longxiangProgress,need)) break; n.longxiangProgress = B.sub(n.longxiangProgress,need); n.abilities.longXiang = ++l; }
    }
    commitTiming(s,n,previousLevel); return true;
  }
  function buyCheapestAbility(s,flow) {
    let cheapest,other;
    const {abilities:owned,history}=get(s);
    if(!history)return false;
    for (const ability of C.abilities) {
      if (!history.unlockedAbilities[ability.key] || owned[ability.key] >= ability.maxLevel) continue;
      const view = abilityView(s,ability.key);
      if(!view.allowed)continue;
      if(ability.key!=='acupoints'&&(!other||B.lt(view.cost,other.cost)))other=view;
      if(!cheapest||B.lt(view.cost,cheapest.cost))cheapest=view;
    }
    if(cheapest?.key==='acupoints'){
      // Buy only the consecutive levels that still win the price comparison.
      let count=1;
      while(count<cheapest.maxLevel-cheapest.level&&(!other||B.lt(acupointPrice(cheapest.level+count),other.cost)))count++;
      return purchaseDraft(s,trial=>purchaseLevels(trial,'acupoints',count,flow));
    }
    return cheapest ? buy(s,cheapest.key,flow) : false;
  }
  function automate(s,flow=null) {return immediate(automationStages(s,null,flow));}
  function* automateParts(s,options) {
    const R=WIS.Core.Runtime,policy=R.getMathPolicy(),schema=WIS.Core.Config.saveVersion;
    // Commits replace these three branches. Keep the private results
    // between yields so cancellation cannot install half of a free group.
    const branches=()=>({core:s.core,cultivation:s.cultivation,meta:s.meta});
    const original=branches(),stages=automationStages(s,options);
    let pending=null;
    try {
      for(;;){
        if(!options?.numericScope||!R.isProjection()||R.getState()!==s||
           R.getMathPolicy()!==policy||WIS.Core.Config.saveVersion!==schema)
          throw Object.assign(Error('Invalid private martial candidate'),{code:'rank-work-stale'});
        if(pending)Object.assign(s,pending);
        let next;
        try {
          next=stages.next();
          if(next.done)return next.value;
        } finally {
          if(!next?.done&&(s.cultivation!==original.cultivation||s.core!==original.core||s.meta!==original.meta)){
            pending=branches();
            Object.assign(s,original);
          }
        }
        yield;
      }
    } finally {stages.return();}
  }
  function automationReady(s) {
    const A=WIS.Core.Amount;
    return active(s)&&(A?.enabled()?A.compare(A.field(get(s),'automationTime'),economicPeriod(get(s)))>=0:B.gte(get(s).automationTime,economicPeriod(get(s))));
  }
  function* automationStages(s,options,flow=options?.flow) {
    WIS.Core.Runtime?.assertMutable?.(); if (!automationReady(s)) return false;

    let trained=false;
    // Paid conversions have one turn. Free offers share the post-payment
    // snapshot, including in the synchronous path. Challenges keep rotation.
    const independent=WIS.Core.Amount?.enabled()&&!s.activeChallenge;
    const converted = yield* automateConversion(s,options,independent,flow);
    if(independent){
      const offers=[];
      // Only the quote pass shares a strength. Each price keeps its own
      // boundary probes. Payment and the following tick own new scopes.
      let quoteOptions=options;
      if(options&&s.cultivation.additional?.length){
       // Bind only the post-payment read pass. All offers are quoted before
       // the first grant. A cancelled pass drops these Amounts with its iterator.
       const balances=Object.create(null);
       quoteOptions={...options,priceGroup:{},freeBalance:key=>
        balances[key]??(balances[key]=key==='power'||key==='joules'?completeCore(s,key):complete(s,key))};
      }
      for(const key of resourceKeys){
       if(!freeConversion(s,key)||get(s).automation?.[key]===false||!automaticUnlocked(s,key)||!automaticInputAvailable(s,key,quoteOptions?.freeBalance))continue;
       const p=options?yield* quoteParts(s,key,'automatic',quoteOptions):conversionQuote(s,key,'automatic');
       if(options){options.onCommitProgress?.('martial:quote:'+key);yield;}
       if(!p.allowed)continue;
       if(Object.keys(p.costQuantities).length||p.rewardedSoul)throw Error('免费修炼含有扣款');
       offers.push([key,p]);
      }
      for(const [key,p] of offers){
       yield* conversionParts(s,key,p,null,options,flow);trained=true;

      }
    }

    const purchased = s.core.preferences.martialAbilityAutomationEnabled === true &&
      achievement(s,"martialHighEra") && buyCheapestAbility(s,flow);
    return trained || converted || Boolean(purchased);
  }
  function automaticInputAvailable(s,key,freeBalance=null) {
    const A=WIS.Core.Amount, greater=A?.enabled()?(a,b)=>A.compare(a,b)>0:B.gt;
    try {
      if(freeBalance){
        if(key==='qi'||key==='body')return greater(freeBalance(key==='qi'?'joules':'power'),0);
        return greater(freeBalance('qi'),0)&&greater(freeBalance('body'),0)&&
          (key!=='soul'||greater(freeBalance('heart'),0));
      }
      if(key==='qi' || key==='body') return greater(completeCore(s,key==='qi'?'joules':'power'),0);
      // Paid harmony heart conversion reserves the effective heart in both
      // inputs. Compare complete balances, including their residual words.
      const floor=key==='heart' && !freeConversion(s,key) && harmony(s) ? effectiveStock(s,'heart') : 0;
      return greater(complete(s,'qi'),floor) && greater(complete(s,'body'),floor) &&
        (key!=='soul' || greater(complete(s,'heart'),0));
    } catch(error) {
      // Only a certified empty input can skip the official price.
      if(error.code==='amount-unresolved' || error.code==='amount-formula-unresolved')return true;
      throw error;
    }
  }
  function* automateConversion(s,options,paidOnly=false,flow=null) {
    const current = get(s), start = current.automationCursor;
    for (let i=0;i<4;i++) {
      const key = resourceKeys[(start+i)%4];
      if ((paidOnly&&freeConversion(s,key))||current.automation?.[key] === false || !automaticUnlocked(s,key) || !automaticInputAvailable(s,key)) continue;
      const p = options?yield* quoteParts(s,key,'automatic',options):conversionQuote(s,key,'automatic');
      if(options){options.onCommitProgress?.('martial:quote:'+key);yield;}
      if (!p.allowed) continue;
      const nextCursor=(start+i+1)%4;
      if(WIS.Core.Amount?.enabled())return yield* conversionParts(s,key,p,nextCursor,options,flow);
      const n=normalize(current),core={};
      consumeCadence(n,nextCursor);
      for (const [k,cost] of Object.entries(p.costs)) if (resourceKeys.includes(k)) debit(n,k,cost); else {core[k] = B.sub(coreAmount(s,k),cost); core[k+"GainResidual"] = B.ZERO; core[k+"GainResidualTail"] = [];}
      if(key==='heart')n.heartLedgerExponent=p.heartExponent;
      grant(n,key,p.gain); applyHeartSpendRewards(s,n,p.costs.heart);
      if(key==='heart'){
        if(p.potential!==undefined)n.heartPotential=p.potential;
        n.heartInvestment=B.add(n.heartInvestment,p.investment);
      }
      commit(s,n,Object.keys(core).length?core:null,key); return true;
    }
    // Consume one real cadence opportunity, even when no conversion is ready.
    const n=timingCandidate(current);
    consumeCadence(n,(start+1)%4);
    commitTiming(s,n,n.abilities.longXiang); return false;
  }
  WIS.Cultivation.Martial = Object.freeze({middleHumanArts,humanGainRule,humanGain,soulBlocked,dragonlessHistory,dragonlessBestHeart,dragonlessMultiplier,applyDragonlessReward,creditableGain,truncatesSubunit,freeConversion,heartDisabled,gainExponent,powerGain,huntianFactor,huntianValue,essenceKeys,essenceUnlocked,essenceMultiplier,emperorPurchased,emperorActive,emperorGain,fiveRealmsBaseRate,singleUniverseBaseRate,fiveRealmsRate,coefficientBoost,multiverseBaseRate,multiverseRate,highMultiverseRawRate,infiniteBoxRate,resourceRecord,normalizeHistory,archiveStatistics,abilityEnabled,level:lv,soulExponent,limitPositiveRate,imprintMultiplier,willMultiplier,prepareHeartLoss,hasCoreGainRewards,prepareCoreGainRewards,clearGainReceipts,attenuationFactor,prepareGainRewards,capturePassive,passiveGains,awardPassive,lawMultiplier,quantity,harmony,grandHarmony,grandHarmonyMeta,recordInnerMastery,recordEraAchievements,recordHighEra:recordEraAchievements,windCloudRatio,acquisitionMultiplier,applyHeartSpendRewards,innerCount,captureChangSheng,changShengGain,awardChangSheng,resourceKeys,fresh,normalize,get,amount,active,F,abilityMultiplier,qiPowerSource,preview,convert,abilityLevel,abilityView,firstOrderMinimum,canBuy,canPurchaseAt,buy,buyBatch,buyFamily,slots,slotUsed,sources,effects,googolEffects,heartRequirement,heartReliefEnabled,heartRemovesStage,heartExponent,advance,restoreAutomation,automationReady,automate,automateParts,automaticUnlocked,setAutomation,conversionExponent,efficiency});
}(window.WIS));
