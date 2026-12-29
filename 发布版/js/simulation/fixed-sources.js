(function defineFixedSources(WIS) {
  "use strict";
  // ACTIVE: query/calculate serve fixed execution. continuousWork is a DIAGNOSTIC reference
  // used by regression tests, not the production fixed executor.
  const B = WIS.Core.BigNum, R = WIS.Core.Runtime, E = WIS.Core.Effects;
  const keys = () => WIS.Simulation.ResourceGroups.keys;
  let evaluations = 0;
  // Progress uses cultivation source descriptors, never the final scale rate.
  const progressDependencies=Object.freeze(["immortal"]);
  // Static driver order, evaluated lazily for eligible rows. All gates
  // (including focus) and the compensation policy still belong to this sample.
  const unitDriver=Object.freeze({
    tianNiPearl:'circulation',baLingChi:'circulation',fitnessMembershipCard:'fitness',
    superLollipop:'fitness',dragonEssence:'fitness',skyCrystal:'rock',fiveSpiritStone:'intent',
    immortalCrystal:'immortalPower',fiveElementsTreasure:'immortalPower',yuanCrystal:'xianForce',
    cosmicFiber:'always',cosmicWill:'always',phoenixEssence:'focus'
  });
  function finite(value, label) {
    const n = B.parseFinite(value);
    if (!n || n.lt(0)) { const error=Error(`固定来源 ${label} 不是有限非负数；本段未提交`); error.code="formula-representation"; throw error; }
    return n;
  }
  function finiteOrZero(value, key) {
    return value === undefined ? B.ZERO : finite(value, key);
  }
  // Shared final X/Y source query: no treasure enumeration, income or clocks.
  function xiuzhenRates(snapshot, factor = WIS.Simulation.Compensation.factor()) {
    if (snapshot === R.state) snapshot = R.getState();
    if (!["martial","immortal","science","adventurer","mystic"].includes(snapshot.cultivation.active) || !snapshot.cultivation.systems.immortal.xiuzhen)
      return Object.fromEntries(WIS.Cultivation.Xiuzhen.resourceKeys.map(k=>[k,B.ZERO]));
    return R.withState(snapshot, () => E.withFrozenState(snapshot, () => {
      const raw = WIS.Meta.UniverseCoefficients.rates(snapshot);
      factor=WIS.Simulation.Compensation.incomeFactor(snapshot,factor)*WIS.Cultivation.Science.contractMultiplier(snapshot.cultivation.systems.science);
      return Object.fromEntries(WIS.Cultivation.Xiuzhen.resourceKeys.map(key => [key,finite(B.mul(raw[key],factor),key)]));
    }));
  }
  function previewXiuzhen(snapshot, execution) {
    if (execution.paused) return { label:"结算暂停", rates:null };
    // During catch-up, show an estimate from current confirmed assets, not a cached segment rate.
    if (!["online","offline"].includes(execution.source)) return { label:"当前产出暂不展示", rates:null };
    const compensated = execution.source === "online" && execution.compensationEligible === true &&
      execution.clockRatio > 0 && WIS.Simulation.Compensation.eligibleAtEnqueue(snapshot);
    return { compensated, rates:xiuzhenRates(snapshot,compensated?2:1),
      label:execution.recovering ? "当前状态预计产出／秒" : execution.source === "offline" ? "本段产出／秒" : "最终有效产出／秒" };
  }
  // The supplied domain is a single start snapshot. This entry never advances
  // clocks, buys anything, reads tmp.rates, or integrates through new balances.
  let quantityProfileTaskId=0n;
  function query(snapshot, {resourcesOnly=false,resourceProfile=null,includeFrozenMartialRates=true,income=null,production=null}={}) {
    evaluations++;
    return R.withState(snapshot, () => E.withFrozenState(snapshot, () => {
      const S = WIS.Power.ScaleLogic;
      const X = WIS.Cultivation.Xiuzhen, T = WIS.Meta.Treasures, P = WIS.Meta.TreasureProgress;
      const C=WIS.Simulation.Compensation,online=C.factor(),factor=C.incomeFactor(snapshot,online);
      const continuation=WIS.Core.Amount?.enabled()?E.continuationMemo?.(snapshot):null,cacheKey='fixed-source-query|'+factor+'|'+resourcesOnly+'|'+includeFrozenMartialRates;
      let entry=continuation?.get(cacheKey);if(continuation&&(!entry||entry.resourceProfile!==resourceProfile)){entry={resourceProfile,values:new Map(),taskKey:"quantity-source-profile|"+(++quantityProfileTaskId)};continuation.set(cacheKey,entry);}
      const once=(key,compute)=>{if(!entry)return compute();if(entry.values.has(key))return entry.values.get(key);const value=compute();entry.values.set(key,value);return value;};
      const steps=function*(){
      const scale = snapshot.powerSystem.active === "scale", immortal = WIS.Core.Registries.isCultivationActive(snapshot,"immortal");
      if (snapshot.powerSystem.active && !scale || snapshot.cultivation.active && !immortal && !["martial","science","adventurer","mystic"].includes(snapshot.cultivation.active))
        throw Error("当前体系尚无固定来源适配；资产和剩余时间保留");
      // Resource-only offline evolution already validated these rates at this
      // exact snapshot. Reuse that profile while sampling progress sources.
      const evaluated=yield ()=>once('resources',()=>resourceProfile||WIS.Simulation.ResourceGroups.evaluate(snapshot,{factor:online,income,production}));
      const {rates,cultivation}=evaluated;
      const profile={kind:"ContinuousRateProfile",...(WIS.Core.Amount?.enabled()?{numericModelVersion:1}:{}),rates,...(evaluated.quantities?{quantities:evaluated.quantities}:{}),cultivation,groups:evaluated.groups.map(g=>g.keys)};
      if(resourcesOnly)return profile;
      const drivers = yield ()=>once('drivers',()=>({
        always:true, fitness: scale && B.gt(S.fitnessJBonus(), 0), rock: scale && B.gt(S.rockPowerPerSecond(), 0),
        intent: scale && B.gt(S.ultimateIntentPowerSource(), 0), circulation: cultivation.circulation,
        xianForce:B.gt(rates.xianForce,0), immortalPower: B.gt(cultivation.immortalPower, 0)
      }));
      const A=WIS.Core.Amount,whole=A?.enabled(),addUnit=(units,value)=>whole?A.add(units,value):B.add(units,value);
      // Three exact inputs (zero, exploration and Nie), with or without
      // a unit and compensation. Only completed immutable amounts survive
      // a suspension. Every key keeps its own cap, award and Decimal copy.
      const unitsAt=whole&&entry?new Array(12):null;
      const rewards=[];for(const key of T.keys)rewards.push(yield ()=>once('reward|'+key,()=>{
        const eligible = P.qualification(snapshot, key) === null;
        if (!eligible) return {key, eligible:false};
        const driver=unitDriver[key];
        const bonus=driver==='focus'?scale&&B.gt(S.focusPowerPerSecond(),0):!!drivers[driver];
        const exploration=P.explorationKeys.includes(key),exact=whole&&cultivation.quantities?.explorationAmount;
        const input=key==='originImprint'?2:exploration||whole&&exact!=null?1:0;
        const policy=C.policy[key],index=input*4+Number(bonus)*2+Number(policy==='progress');
        const shared=unitsAt&&(policy==='progress'||policy==='inherited');
        let units=shared&&unitsAt[index];
        if(!units){
          units=exploration?cultivation.explorationAmount:B.ZERO;
          if(whole)units=A.from(exact??units);
          if(bonus)units=addUnit(units,1);
          if(input===2)units=whole?evaluated.quantities.nieForce:rates.nieForce;
          if(factor!==1)units=C.scale(key,units,factor);
          if(shared&&A.isCanonicalAmount(units))unitsAt[index]=units;
        }
        return { key, eligible, units: finite(whole?A.project(units):units,key),...(whole?{quantityUnits:units}:{}),
          // A capped source is fixed at the START demand; later stock still
          // pays its escalating cumulative demand through TreasureProgress.
          gain: finite(P.cappedUnitGain(snapshot,key),key),
          award: finite(T.getTreasureAwardMultiplier(snapshot,key),key) };
      }));
      const XP=WIS.Cultivation.ExplorationProgress, cap=yield ()=>once('natural-cap',()=>XP.capWords(snapshot));
      const contract=WIS.Cultivation.Science.contractMultiplier(snapshot.cultivation.systems.science);
      const produced=(k,v)=>{
        const amount=WIS.Simulation.Compensation.scale(k,v,factor);
        return contract!==1?WIS.Cultivation.Science.scaleGain(amount,contract):amount;
      };
      const silverSeaQuantityRate=whole?yield ()=>once('silver-sea-quantity',()=>{
        const quote=()=>produced('silverSea',WIS.Meta.Infinity.silverSeaQuantityRate(snapshot));
        return income?income('silverSea',quote):quote();
      }):null;
      const silverSeaRate=yield ()=>once('silver-sea-rate',()=>whole?A.project(silverSeaQuantityRate):produced('silverSea',WIS.Meta.Infinity.silverSeaRate(snapshot)));
      const sheng=yield ()=>once('sheng',()=>{
        const source=X.captureSheng(snapshot);
        if(contract===1&&factor===1||!source.keys.length)return source;
        const value=produced('sheng',source.quantityRate??source.rate);
        return source.quantityRate?{...source,quantityRate:value,rate:A.project(value)}:{...source,rate:value};
      }),changSheng=yield ()=>once('chang-sheng',()=>income?income('changShengSource',()=>WIS.Cultivation.Martial.captureChangSheng(snapshot,{includeFrozenRates:false}),()=>({kinds:0})):WIS.Cultivation.Martial.captureChangSheng(snapshot,{includeFrozenRates:includeFrozenMartialRates}));
      const martialPassive=yield ()=>once('martial-passive',()=>WIS.Cultivation.Martial.capturePassive(snapshot,{includeFrozenRates:includeFrozenMartialRates,income}));
      return { ...profile, martialPassive, rewards, silverSeaRate,...(whole?{silverSeaQuantityRate}:{}), sheng,changSheng,
        natural: { eligible: immortal && snapshot.goldenCoreUnlocked, cap },
        seizeEligible: immortal && !snapshot.unlockedAchievements?.seizeFoundation,
        // Current automatic sources have no continuous asset debit.
        // Breathing, training and manual exploration are actions/conversions,
        // deliberately excluded from time sources and compensation.
        processes: [], caps: {} };
      };
      // Only the retained immutable source scope owns a resumable profile.
      // Every completed phase and reward row stays in this private iterator.
      if(entry)return WIS.Core.CertifiedRankMath.task(entry.taskKey,steps);
      const iterator=steps();let next=iterator.next();while(!next.done){const value=typeof next.value==='function'?next.value():undefined;next=iterator.next(value);}return next.value;
    }));
  }
  // Only four resources are shown between formal cadences. Query the same
  // start-of-segment groups, including the science contract, under a private
  // frozen scope. The full profile remains the exact non-display reference.
  function createBalanceWork(snapshot,request,options={}){
    const C=WIS.Core.CertifiedRankMath,effects=E.createFrozenScope(snapshot);
    function evaluate(){
      const A=WIS.Core.Amount,F=WIS.Simulation.FixedSources,G=WIS.Simulation.ResourceGroups;
      const times=request.times,rule=WIS.Core.Config.fixedSettlement;
      if(![6,7].includes(rule.version)||!Array.isArray(times)||!times.length||times.length>4||
         times.some((t,i)=>!Number.isFinite(t)||t<=(times[i-1]||0)||t>=WIS.Simulation.SettlementClock.phasePeriod()))throw Error('余额时间范围无效');
      return WIS.Simulation.Compensation.withFactor(request.boosted?2:1,()=>C.task('balance-window',function*(){
        const profile=yield ()=>request.displayWindow
          ? G.evaluate(snapshot,{factor:request.boosted?2:1,groupIds:['scale','immortal']})
          : F.query(snapshot,{resourcesOnly:true});
        const rows=[],openings=Object.create(null);
        for(const dt of times){
          const row={};
          for(const key of ['joules','power','mana','immortalPower']){
            row[key]=yield ()=>{
              // Every hint starts from this snapshot, never the previous hint.
              let input=openings[key];
              if(!input){
                const rate=profile.quantities?.[key]??profile.rates[key];
                input=openings[key]={rate,row:F.matchingRow(snapshot,key,rate,request.boosted?2:1),
                  balance:G.readExact(snapshot,key)};
              }
              return A.add(input.balance,F.cumulativeCredit(input.rate,dt,input.row));
            };
          }
          if(request.displayWindow){
            // The four 100 ms hints are often superseded before they can paint.
            // Send their Decimal components and keep each exact balance separate.
            const display={},exact={};
            for(const key of Object.keys(row)){
              display[key]=A.project(row[key]);
              exact[key]=JSON.stringify(A.serialize(row[key]));
            }
            rows.push({display,exact});
          }else rows.push(row);
        }
        return {rows};
      }));
    }
    const work=C.createWork(()=>R.withState(snapshot,()=>effects.run(evaluate)),options);
    return Object.freeze({advance:o=>work.advance(o),result:()=>work.result(),cancel(){work.cancel();effects.cancel();}});
  }
  // General fixed-process contract: a resource-limited process cannot run on
  // missing input, even if its nominal output is positive. Duration remains a
  // Decimal until consumption is computed; no positive-underflow -> full-span.
  // For each linear resource retain the original rate and its value just
  // before an input. A subsequent command that leaves this output unchanged
  // cannot turn the intervening passive gain into a new price.
  function validateWindow(rt) {
    const w=rt?.incomeWindow;
    if(w===undefined)return;
    const A=WIS.Core.Amount,period=WIS.Simulation.SettlementClock.phasePeriod();
    if(!w||w.left!==rt.onlineCadenceRemaining||!(w.left>0&&w.left<period)||
        ![1,2].includes(w.factor)||!w.rows||Array.isArray(w.rows)||typeof w.rows!=="object")
      throw Error("未结束的计价周期无效");
    const C=WIS.Simulation.SettlementClock;
    const elapsed=C.liveIncome(rt)?C.subtract(WIS.Core.Config.fixedSettlement.discreteCadenceSeconds,C.incomeRemaining(w.left,rt)):C.subtract(period,w.left);
    if(!(elapsed>0))throw Error("未结束的计价周期无效");
    for(const [key,r] of Object.entries(w.rows)){
      if(!keys().includes(key)||!Number.isFinite(r.seconds)||!(r.seconds>0&&r.seconds<=elapsed+1e-12))
        throw Error("持续来源的计价时间无效");
      A.from(r.rate);A.from(r.observed);
    }
  }
  function matchingRow(snapshot,key,current,factor){
    const rt=snapshot.core.runtime,w=rt.incomeWindow;
    if(!w||w.left!==rt.onlineCadenceRemaining||w.factor!==factor)return null;
    const row=w.rows[key];
    return row&&WIS.Core.Amount.compare(current,row.observed)===0?row:null;
  }
  function cumulativeCredit(rate,dt,row){
    const A=WIS.Core.Amount,C=WIS.Simulation.SettlementClock;
    const credit=t=>A.sampledCredit(A.multiply(rate,A.from(t)));
    if(!row)return credit(dt);
    rate=A.from(row.rate);
    return A.subtract(credit(C.add(row.seconds,dt)),credit(row.seconds));
  }
  function resumeRates(snapshot,source,factor){
    if(!snapshot.core.runtime.incomeWindow)return source;
    const A=WIS.Core.Amount;
    const rates={...source.rates},quantities={...source.quantities},continued={};
    for(const key of keys()){
      const row=matchingRow(snapshot,key,quantities[key],factor);
      if(!row)continue;
      continued[key]=row;
      quantities[key]=A.from(row.rate);rates[key]=A.project(quantities[key]);
    }
    return {...source,rates,quantities,continued};
  }
  function rememberRates(snapshot,source,factor,left,seconds){
    const A=WIS.Core.Amount,C=WIS.Simulation.SettlementClock;
    const observed=query(snapshot,{resourcesOnly:true}).quantities;
    const rows={};
    for(const key of keys()){
      const rate=source.quantities[key],current=observed[key];
      if(A.compare(rate,current)===0&&A.compare(rate,0)===0)continue;
      rows[key]={rate:A.serialize(rate),observed:A.serialize(current),
        seconds:C.add(source.continued?.[key]?.seconds||0,seconds)};
    }
    return Object.keys(rows).length?{left,factor,rows}:null;
  }
  function calculateExact(balances,rates,seconds,processes,caps,rateQuantities,income,production){
    const A=WIS.Core.Amount;finite(seconds,'seconds');const duration=A.from(seconds),quantities={},debitQuantities={},activeQuantities=[];
    const read=k=>balances.core&&balances.cultivation?WIS.Simulation.ResourceGroups.readExact(balances,k):A.from(balances[k] === undefined ? 0 : balances[k]);
    const minimum=(a,b)=>A.compare(a,b)<=0?a:b,available=(a,b)=>A.compare(a,b)<=0?A.from(0):A.subtract(a,b);
    // Scope is exactly one sample and duration. Store only a successful
    // product, never the recovery result chosen for an individual resource.
    const products=new Map(),zero=A.from(0);
    function gain(rate,key){
      const known=products.get(rate);
      if(known)return known;
      const value=production ? production.integrate(key,rate,seconds) : A.multiply(rate,duration);
      products.set(rate,value);
      return value;
    }
    for(const key of keys()){
      const projectedRate = finiteOrZero(rates[key], key), fullRate = rateQuantities?.[key];
      const rate = WIS.Simulation.ProductionWindow.precision.transaction(fullRate === undefined ? projectedRate : fullRate);
      if(fullRate!==undefined&&!A.matchesProjection(rate,projectedRate))throw Object.assign(Error('Full and projected source rate disagree: '+key),{code:'formula-representation'});
      quantities[key]=income&&!processes.length&&key!=="mana"?income(key+"Duration",()=>gain(rate,key)):gain(rate,key);debitQuantities[key]=zero;
    }
    for(const process of processes){let active=duration;
      for(const [key,rate] of Object.entries(process.consume||{})){finite(rate,key);if(B.gt(rate,0))active=minimum(active,A.divide(available(read(key),debitQuantities[key]||0),rate));}
      activeQuantities.push(active);
      for(const [key,rate] of Object.entries(process.consume||{}))debitQuantities[key]=A.add(debitQuantities[key]||0,A.multiply(active,finite(rate,key)));
      for(const [key,rate] of Object.entries(process.produce||{}))quantities[key]=A.add(quantities[key]||0,A.multiply(active,finite(rate,key)));
    }
    for(const [key,cap] of Object.entries(caps))quantities[key]=minimum(quantities[key]||A.from(0),available(A.from(finite(cap,key)),available(read(key),debitQuantities[key]||0)));
    function projected(map){
      const values={},display=WIS.Simulation.ProductionWindow.precision.display;
      for(const key of Object.keys(map))values[key]=display(map[key]);
      return values;
    }
    return {gains:projected(quantities),debits:projected(debitQuantities),active:activeQuantities.map(A.project),quantities,debitQuantities,activeQuantities};
  }
  function calculate(balances, rates, seconds, processes = [], caps = {}, rateQuantities=null,income=null,production=null) {
    if(WIS.Core.Amount?.enabled())return calculateExact(balances,rates,seconds,processes,caps,rateQuantities,income,production);
    finite(seconds,"seconds");
    const gains = Object.fromEntries(keys().map(k => [k, finite(B.mul(finiteOrZero(rates[k],k),seconds),k)]));
    const debits = Object.fromEntries(keys().map(k => [k,B.ZERO]));
    const active = [];
    for (const process of processes) {
      let duration = B.BN(seconds);
      for (const [key, rate] of Object.entries(process.consume || {})) {
        finite(rate,key);
        if (B.gt(rate,0)) duration = B.min(duration,B.div(B.max(0,B.sub(finiteOrZero(balances[key],key),debits[key])),rate));
      }
      active.push(duration);
      for (const [key,rate] of Object.entries(process.consume || {})) debits[key]=B.add(debits[key],B.mul(rate,duration));
      for (const [key,rate] of Object.entries(process.produce || {})) gains[key]=finite(B.add(gains[key],B.mul(finite(rate,key),duration)),key);
    }
    for (const [key,cap] of Object.entries(caps)) gains[key]=B.min(gains[key],B.max(0,B.sub(finite(cap,key),B.sub(finiteOrZero(balances[key],key),debits[key]))));
    return {gains,debits,active};
  }
  function continuousWork(state, seconds, options={}) {
    // Dormant martial stocks have no continuous derivative. Keep the original
    // integration dimensions; active martial conversions require its own path.
    const integrationKeys = ["joules","power","mana","immortalPower",...WIS.Cultivation.Xiuzhen.resourceKeys];
    const dormantMartial = ["martialQi","martialBody","martialHeart","martialSoul"];
    if(WIS.Core.Registries.isCultivationActive(state,"martial") || keys().some(k=>!integrationKeys.includes(k)&&!dormantMartial.includes(k)))throw Error("ODE 诊断不支持外部 ResourceGroup");
    const base=options.foregroundSource?options.foregroundSource():state;
    const evaluation=WIS.Core.State.shallowBranch(base);
    evaluation.core={...base.core,resources:{...base.core.resources}};
    evaluation.powerSystem={...base.powerSystem,systems:{...base.powerSystem.systems,
      scale:{...base.powerSystem.systems.scale,progress:{...base.powerSystem.systems.scale.progress}}}};
    evaluation.meta={...base.meta,statistics:{...base.meta.statistics},universeCoefficients:Object.fromEntries(Object.entries(base.meta.universeCoefficients).map(([k,v])=>[k,{...v}]))};
    const immortal=base.cultivation.systems.immortal;
    evaluation.cultivation={...base.cultivation,systems:{...base.cultivation.systems,
      immortal:{...immortal,resources:{...immortal.resources},xiuzhen:{...immortal.xiuzhen,
        resources:Object.fromEntries(Object.entries(immortal.xiuzhen.resources).map(([k,v])=>[k,{...v}]))}}}};
    const initial=Object.fromEntries(integrationKeys.map(k=>[k,WIS.Cultivation.Xiuzhen.resourceKeys.includes(k)?WIS.Cultivation.Xiuzhen.amount(state,k):state[k]]));
    const factor=WIS.Simulation.Compensation.incomeFactor(state);
    const rateAt=values=>{
      for(const k of ['joules','power','mana','immortalPower'])evaluation[k]=values[k];
      for(const k of WIS.Cultivation.Xiuzhen.resourceKeys)WIS.Cultivation.Xiuzhen.resourceEntry(evaluation,k).amount=values[k];
      evaluation.highestPower=B.max(base.highestPower,values.power);
      return R.withState(evaluation,()=>E.withIsolatedState(evaluation,()=>{
        const P=WIS.Power.ScaleLogic,I=WIS.Cultivation.ImmortalLogic,X=WIS.Cultivation.Xiuzhen;
        const scale=evaluation.powerSystem.active==='scale',imm=WIS.Core.Registries.isCultivationActive(evaluation,"immortal");
        const cultivation=imm?I.fixedAutomaticSources(factor):{},xiuzhen=WIS.Meta.UniverseCoefficients.rates(evaluation);
        return {
          joules:scale?B.mul(P.automaticJSettledPerSecondAt(values.joules),factor):B.ZERO,
          power:scale?B.mul(P.automaticPowerSettledPerSecondAt(values.power),factor):B.ZERO,
          mana:cultivation.mana||B.ZERO,immortalPower:cultivation.immortalPower||B.ZERO,
          ...Object.fromEntries(X.resourceKeys.map(k=>[k,B.mul(xiuzhen[k]||0,factor)]))
        };
      }));
    };
    // Y samples power once per game second. Locate only those sample times;
    // numerical subdivisions never create new samples or discrete opportunities.
    const boundaries=[];
    const numbers=base.meta.bigNumbers;
    if(WIS.Meta.BigNumbers.isUnlocked(base)){
      let boundary=numbers.ySample?.remaining;
      if(!(boundary>1e-10)){
        const fraction=numbers.ySample?0:numbers.elapsedSeconds-Math.floor(numbers.elapsedSeconds);
        boundary=fraction>1e-10?1-fraction:1;
      }
      for(;boundary<seconds-1e-10;boundary+=1)boundaries.push(boundary);
    }
    boundaries.push(seconds);
    const samples=[{time:0,power:initial.power}];
    const gains=Object.fromEntries(keys().map(k=>[k,B.ZERO]));
    let index=0,elapsed=0,values=initial,work=null,result=null,evaluations=0;
    function powerAt(offset){
      const point=samples.find(p=>Math.abs(p.time-offset)<1e-8);
      if(!point)throw Error('Y 秒采样时间缺少连续积分检查点');
      return point.power;
    }
    function snapshot(){
      return result&&{...result,done:index===boundaries.length,
        status:index===boundaries.length?'completed':result.done?'pending':result.status,
        remainingSeconds:String(result.done?seconds-elapsed:B.add(result.remainingSeconds,seconds-boundaries[index])),
        gains:{...gains},
        diagnostics:{...result.diagnostics,evaluations},powerAt};
    }
    return {advance({maximumEvaluations=48,deadline=Infinity}={}){
      const begin=evaluations;
      while(index<boundaries.length&&evaluations-begin<maximumEvaluations&&performance.now()<deadline){
        if (!work) work = WIS.Core.Integration.createAdaptiveWork(values,boundaries[index]-elapsed,rateAt,options);
        const previous=work.snapshot().diagnostics.evaluations;
        result=work.advance({maximumEvaluations:maximumEvaluations-(evaluations-begin),deadline});
        evaluations+=result.diagnostics.evaluations-previous;
        if(!result.done)break;
        for(const k of integrationKeys)gains[k]=B.add(gains[k],result.gains[k]);
        values=result.final;elapsed=boundaries[index++];samples.push({time:elapsed,power:values.power});work=null;
      }
      return snapshot()||{done:false,diagnostics:{evaluations:0}};
    },snapshot,sampleRates:current=>({...Object.fromEntries(dormantMartial.map(k=>[k,B.ZERO])),...rateAt({...initial,...current})})};
  }
  WIS.Simulation.FixedSources = Object.freeze({createBalanceWork,progressDependencies, get keys(){return keys();}, query, validateWindow, matchingRow, cumulativeCredit, resumeRates, rememberRates, calculate, continuousWork, xiuzhenRates, previewXiuzhen,
    evaluations: () => evaluations, resetMetrics: () => {evaluations=0;} });
}(window.WIS));
