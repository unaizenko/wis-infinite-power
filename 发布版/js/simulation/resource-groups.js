(function defineResourceGroups(WIS) {
  "use strict";
  const B=WIS.Core.BigNum, R=WIS.Core.Runtime, E=WIS.Core.Effects;
  const groups=[],owners=new Map();let resourceKeys=Object.freeze([]);
  function register(group) {
    group={...group,keys:group.outputs||group.keys};
    if(!group?.id||groups.some(g=>g.id===group.id)||!Array.isArray(group.keys)||!group.keys.length||typeof group.rate!=='function')throw Error('ResourceGroup 定义无效');
    if(group.keys.some(k=>typeof k!=='string'||owners.has(k))||new Set(group.keys).size!==group.keys.length)throw Error('ResourceGroup 输出资源重复');
    const outputs=Object.freeze([...group.keys]);
    if(group.dependencies&&!Array.isArray(group.dependencies)||group.mapDependencies&&!Array.isArray(group.mapDependencies)||group.mapSignature&&typeof group.mapSignature!=='function')throw Error('ResourceGroup 依赖/签名无效');
    const dependencies=Object.freeze([...(group.dependencies||['core','powerSystem','cultivation','meta'])]);
    const declaredMapDependencies=group.mapDependencies?Object.freeze([...group.mapDependencies]):null;
    for(const key of ['dynamicResources','fastForwardDependencies'])if(group[key]!=null&&!Array.isArray(group[key]))throw Error('连续依赖必须为数组');
    const dynamicResources=Object.freeze([...(group.dynamicResources||group.mapDependencies||[])]),fastForwardDependencies=Object.freeze([...(group.fastForwardDependencies||dynamicResources)]);
    if(dynamicResources.some(k=>typeof k!=='string')||fastForwardDependencies.some(k=>typeof k!=='string'))throw Error('连续依赖无效');
    const entry=Object.freeze({...group,outputs,keys:outputs,dependencies,dynamicResources,fastForwardDependencies,get mapDependencies(){return declaredMapDependencies||resourceKeys;},mapSignature:group.mapSignature||group.branchKey||(()=>null)});
    groups.push(entry);for(const key of entry.keys)owners.set(key,entry);
    resourceKeys=Object.freeze(groups.flatMap(g=>g.keys));return entry;
  }
  // Simulation keys are explicit owner bindings, never inferred short names.
  const quantityIds=Object.freeze({joules:'core.joules',power:'core.power',mana:'cultivation.immortal.mana',immortalPower:'cultivation.immortal.immortalPower',xianForce:'cultivation.immortal.xianForce',yuanForce:'cultivation.immortal.yuanForce',nieForce:'cultivation.immortal.nieForce',universeCoefficient:'meta.universe.universeCoefficient',multiverseCoefficient:'meta.universe.multiverseCoefficient',infiniteBoxCoefficient:'meta.universe.infiniteBoxCoefficient',martialQi:'cultivation.martial.qi',martialBody:'cultivation.martial.body',martialHeart:'cultivation.martial.heart',martialSoul:'cultivation.martial.soul',highMultiverseCoefficient:'meta.multiverse.highMultiverseCoefficient',construction:'meta.bigNumbers.construction'});
  function resourceIdFor(key){const id=quantityIds[key]||owners.get(key)?.resourceIds?.[key];if(!id)throw Object.assign(Error('Simulation currency has no resource ID: '+key),{code:'amount-adapter-required'});return id;}
  function readExact(state,key){const A=WIS.Core.Amount,id=quantityIds[key]||owners.get(key)?.resourceIds?.[key];if(id)return WIS.Core.Resources.readExact(id,state);const group=owners.get(key);if(typeof group?.readExact==='function')return A.from(group.readExact(state,key));throw Object.assign(Error('Simulation quantity has no owner: '+key),{code:'amount-adapter-required'});}
  function read(state,key) {const group=owners.get(key);if(!group)throw Error('未注册资源 '+key);return B.BN(group.read?group.read(state,key):state[key]??state.core.resources[key]??0);}
  function write(state,key,value) {const group=owners.get(key);if(!group)throw Error('未注册资源 '+key);if(group.write)group.write(state,key,value);else if(group.legacyCommit)state[key]=value;else state.core.resources[key]=value;}
  function evaluate(snapshot,{factor=WIS.Simulation.Compensation.factor(),groupIds=null,fastProfile=null,income=null,production=null}={},compiledGroups=groups) {
    factor=WIS.Simulation.Compensation.incomeFactor(snapshot,factor);
    const cache=E.scopeMemo(snapshot)||B.microStepMemo.create(),memoKey=key=>'group:'+factor+':'+key,context=Object.freeze({factor,fastProfile,income,production,memo(key,fn){key=memoKey(key);if(!cache.has(key))cache.set(key,WIS.Simulation.Profiler.measure('commonMemo',fn));else WIS.Simulation.Profiler.record('commonMemoHit');return cache.get(key);}});
    const rates={},quantities=WIS.Core.Amount?.enabled()?{}:null;
    const evaluateRates=()=>{
      const continuation=quantities&&!fastProfile?E.continuationMemo?.(snapshot):null,outputKey='quantity-group-outputs|'+factor;
      let completed=continuation?.get(outputKey);if(continuation&&!completed){completed=new Map();continuation.set(outputKey,completed);}
      for(const group of compiledGroups){if(groupIds&&!groupIds.includes(group.id))continue;
        let prepared=completed?.get(group);
        if(!prepared){
          // Retain completed pure fields only inside the frozen source scope.
          const pendingKey=outputKey+'|pending';let pending=continuation?.get(pendingKey);
          if(continuation&&!pending){pending=new Map();continuation.set(pendingKey,pending);}
          let stage=pending?.get(group);
          if(!stage){const output=WIS.Simulation.Profiler.measure('group.'+group.id,()=>group.rate(snapshot,context));
            if(Object.keys(output).some(key=>!group.keys.includes(key)))throw Error('ResourceGroup 越权输出 '+group.id);
            stage={output,entries:[],quantity:null};pending?.set(group,stage);
          }
          while(stage.entries.length<group.keys.length){const key=group.keys[stage.entries.length],raw=snapshot.cultivation.systems.science?.remaining&&group.id!=='scale'
              ?WIS.Cultivation.Science.scaleGain(stage.output[key],WIS.Cultivation.Science.contractMultiplier(snapshot.cultivation.systems.science)):stage.output[key];
            if(quantities&&raw==null)throw Object.assign(Error('ResourceGroup 缺失产出 '+key),{code:'formula-representation'});
            const quantity=quantities?(stage.quantity || (stage.quantity = WIS.Core.Amount.from(raw))):null,value=quantity?WIS.Core.Amount.project(quantity):raw;
            if(value==null||!B.isFiniteBN(value)||B.lt(value,0))throw Object.assign(Error('ResourceGroup 非有限产出 '+key),{code:'formula-representation'});
            const n=B.BN(value);stage.entries.push(Object.freeze({key,quantity,sign:n.sign,layer:n.layer,mag:n.mag}));stage.quantity=null;
          }
          prepared=Object.freeze(stage.entries);completed?.set(group,prepared);pending?.delete(group);
        }
        for(const entry of prepared){rates[entry.key]=B.Decimal.fromComponents_noNormalize(entry.sign,entry.layer,entry.mag);if(quantities)quantities[entry.key]=entry.quantity;}
      }
    };
    B.microStepMemo.run(()=>R.withEvaluationState(snapshot,evaluateRates,{memo:cache,effects:fastProfile?run=>fastProfile.effects.run(run,cache):null}));
    return {rates,...(quantities?{quantities}:{}),cultivation:cache.get(memoKey('immortal-sources')),groups:groups.map(g=>({id:g.id,keys:g.keys}))};
  }
  // Bind group membership once, but never cache state-dependent numeric values.
  function compile() {
    const bound=Object.freeze([...groups]),keys=resourceKeys;
    return Object.freeze({groups:bound,keys,valid:()=>keys===resourceKeys,
      evaluate:(state,options)=>evaluate(state,options,bound)});
  }
  function commitAdditional(state,gains,quantities=null) {
    for(const group of groups)if(!group.legacyCommit){if(group.commit)group.commit(state,gains,quantities);else for(const key of group.keys)write(state,key,B.add(read(state,key),gains[key]));}
  }
  const softcapSignature=(s,keys)=>R.withState(s,()=>keys.map(k=>WIS.Power.ScaleLogic.activeSoftcapStages(s[k])));
  function compileScaleProfile(snapshot,options={}){
    const sources=['joules','power'].flatMap(k=>WIS.Core.Sources.collect(k,snapshot));
    if(sources.some(s=>s.requiresProviderRefresh||s.dynamicResources?.length&&typeof s.valueAt!=='function'))return null;
    return {joules:WIS.Power.ScaleLogic.createAutomaticJRateProfile({interval:true}),power:WIS.Power.ScaleLogic.createAutomaticPowerRateProfile({interval:true,...options})};
  }
  register({id:'scale',outputs:['joules','power'],compileFastProfile:compileScaleProfile,dynamicResources:['joules','power','mana','immortalPower','xianForce','yuanForce','nieForce','universeCoefficient','multiverseCoefficient','highMultiverseCoefficient','martialQi','martialBody','martialHeart','martialSoul'],outputDependencies:{joules:['joules','power','mana','immortalPower','xianForce','nieForce','universeCoefficient','multiverseCoefficient','highMultiverseCoefficient','martialQi','martialBody','martialHeart','martialSoul'],power:['joules','power','mana','immortalPower','yuanForce','nieForce','universeCoefficient','multiverseCoefficient','highMultiverseCoefficient','martialQi','martialBody','martialHeart','martialSoul']},mapSignature:s=>[softcapSignature(s,['joules','power']),WIS.Meta.HighMultiverse.get(s).order],legacyCommit:true,rate(s,c){
    if(s.powerSystem.active&&s.powerSystem.active!=='scale')throw Error('未支持的战力 ResourceGroup');
    const S=WIS.Power.ScaleLogic,active=s.powerSystem.active==='scale';
    if(!active)return {joules:B.ZERO,power:B.ZERO};
    return S.evaluateScaleRates(c.factor,c.fastProfile?.groups.scale,c.income);
  }});
  register({id:'immortal',outputs:['mana','immortalPower'],dynamicResources:['joules','power','mana','immortalPower','yuanForce','multiverseCoefficient'],outputDependencies:{mana:['joules','power','mana','immortalPower','multiverseCoefficient'],immortalPower:['joules','mana','immortalPower','yuanForce','multiverseCoefficient']},mapSignature:s=>softcapSignature(s,['mana','immortalPower']),legacyCommit:true,rate(s,c){
    if(s.cultivation.active&&!['immortal','martial','science','adventurer','mystic'].includes(s.cultivation.active))throw Error('未支持的修行 ResourceGroup');
    const values=c.memo('immortal-sources',()=>WIS.Core.Registries.isCultivationActive(s,"immortal")?WIS.Cultivation.ImmortalLogic.fixedAutomaticSources(c.factor,c.income):{mana:B.ZERO,passiveMana:B.ZERO,explorationMana:B.ZERO,immortalPower:B.ZERO,explorationAmount:B.ZERO,circulation:false});
    return WIS.Core.Amount?.enabled()?{mana:values.quantities?.mana??WIS.Core.Amount.from(values.mana),immortalPower:values.quantities?.immortalPower??WIS.Core.Amount.from(values.immortalPower)}:{mana:values.mana,immortalPower:values.immortalPower};
  }});
  register({id:'xiuzhen',kernelWritePaths:WIS.Cultivation.Xiuzhen.resourceKeys.map(k=>WIS.Meta.UniverseCoefficients.shared(k)?'meta.universeCoefficients.'+k:'cultivation.systems.immortal.xiuzhen.resources.'+k),outputs:WIS.Cultivation.Xiuzhen.resourceKeys,mapSignature:s=>[WIS.Meta.HighMultiverse.get(s).order,WIS.Meta.HighMultiverse.highest(s)],dynamicResources:['immortalPower','xianForce','yuanForce','nieForce','universeCoefficient','multiverseCoefficient','highMultiverseCoefficient','infiniteBoxCoefficient','martialQi','martialBody','martialHeart','martialSoul'],outputDependencies:{xianForce:['immortalPower','xianForce','yuanForce','multiverseCoefficient'],yuanForce:['xianForce','yuanForce','multiverseCoefficient'],nieForce:['yuanForce','universeCoefficient','multiverseCoefficient','highMultiverseCoefficient','infiniteBoxCoefficient'],universeCoefficient:['nieForce','universeCoefficient','highMultiverseCoefficient','infiniteBoxCoefficient','martialQi','martialBody','martialHeart','martialSoul'],multiverseCoefficient:['universeCoefficient','multiverseCoefficient','infiniteBoxCoefficient','highMultiverseCoefficient','martialQi','martialBody','martialHeart','martialSoul'],infiniteBoxCoefficient:['nieForce','universeCoefficient','martialQi','martialBody','martialHeart','martialSoul']},legacyCommit:true,
    read:(s,k)=>WIS.Cultivation.Xiuzhen.amount(s,k),write:(s,k,v)=>{WIS.Cultivation.Xiuzhen.resourceEntry(s,k).amount=v;},
    rate(s,c){const v=WIS.Meta.UniverseCoefficients.rates(s,c.income,c.production);return Object.fromEntries(WIS.Cultivation.Xiuzhen.resourceKeys.map(k=>[k,WIS.Core.Amount?.enabled()?WIS.Core.Amount.scale(v[k],c.factor):B.mul(v[k],c.factor)]));}
  });
  // Stocks participate in dependency analysis; their gains and conversions
  // are committed exactly once by the discrete martial end-unit event.
  const martialNames={martialQi:'qi',martialBody:'body',martialHeart:'heart',martialSoul:'soul'};
  register({id:'martial',outputs:Object.keys(martialNames),dynamicResources:[],mapDependencies:[],legacyCommit:true,
    kernelWritePaths:Object.values(martialNames).map(k=>'cultivation.systems.martial.resources.'+k),
    read:(s,k)=>WIS.Cultivation.Martial.amount(s,martialNames[k]),
    write(s,k,v){const m=WIS.Cultivation.Martial.normalize(WIS.Cultivation.Martial.get(s));m.resources[martialNames[k]].amount=B.BN(v);s.cultivation={...s.cultivation,systems:{...s.cultivation.systems,martial:m}};},
    rate:()=>Object.fromEntries(Object.keys(martialNames).map(k=>[k,B.ZERO]))
  });
  const H=WIS.Meta.HighMultiverse;
  register({id:'highMultiverse',outputs:[H.key],dynamicResources:[...resourceKeys,H.key],
    kernelWritePaths:['meta.highMultiverse'],mapSignature:s=>[s.cultivation.active,H.get(s).order,H.active(s)],
    read:H.amount,write:(s,_key,value)=>{s.meta={...s.meta,highMultiverse:{...H.get(s),amount:B.BN(value)}};},
    rate(s,c){
      const calculate=()=>WIS.Core.Amount?.enabled()?WIS.Core.Amount.scale(H.rate(s),c.factor):B.mul(H.rate(s),c.factor);
      return {[H.key]:c.income?c.income(H.key,calculate):calculate()};
    },commit:(s,gains,quantities)=>WIS.Core.Amount?.enabled()&&quantities?WIS.Core.Resources.creditExact(quantityIds[H.key],quantities[H.key]||0,s):H.credit(s,gains[H.key]??B.ZERO)});
  // Presentation receipts live only on a private settlement result. Never add
  // them to plan.gains (inputs to linked rewards) or the player save.
  const paymentKeys=new Map(Object.entries(quantityIds).map(([k,id])=>[id,k]));
  // Within one private multi-tick result keep original Amounts for the
  // receipt. Re-adding projected values can lose the last digit of a credit.
  // A row is discarded with its candidate and never crosses the wire.
  const exactRows=new WeakMap();
  function accumulate(row,key,value,quantity){
    const A=WIS.Core.Amount;
    if(A?.isAmount(quantity)){
      let exact=exactRows.get(row);
      if(!exact){exact=new Map();exactRows.set(row,exact);}
      if(row[key]==null||exact.has(key)){
        const total=row[key]==null?quantity:A.add(exact.get(key),quantity);
        exact.set(key,total);row[key]=A.project(total);return;
      }
    }
    exactRows.get(row)?.delete(key);
    row[key]=row[key]==null?value:B.add(row[key],value);
  }
  function record(flow,side,key,quantity) {
    if(!flow||quantity==null)return;
    const A=WIS.Core.Amount;
    const value=A?.isAmount(quantity)?A.project(quantity):B.BN(quantity);
    if(!B.gt(value,0))return;
    const row=flow[side]||(flow[side]={});
    accumulate(row,key,value,quantity);
  }
  // These are presentation receipts. Retain economic inputs for imprints,
  // achievements and pricing. Compare the installed wallet BEFORE any debits.
  function report(flow,key,planned,posted){
    if(!flow)return posted;
    if(B.gt(planned,posted))record(flow,'uncredited',key,B.sub(planned,posted));
    else if(B.gt(posted,planned)){
      // Store both sides of a release. Subtracting the difference from
      // a very large receipt could erase a small current production rate.
      record(flow,'withCarry',key,posted);
      record(flow,'beforeCarry',key,planned);
    }
    return posted;
  }
  function postedAmount(flow,key,planned,before,after){
    const A=WIS.Core.Amount;
    const delta=A.postedDelta(after,before);
    report(flow,key,A.isAmount(planned)?A.project(planned):planned,A.project(delta));
    return delta;
  }
  function beforeCredits(state,plan){
    if(!WIS.Core.ResourcePrecision?.active()||!plan.quantities)return null;
    const before={};
    for(const key of Object.keys(plan.gains)){
      // Only the registered automatic wallets are credited in this stage.
      // Martial income posts later, after conversions and auto-purchases.
      if(quantityIds[key]&&owners.get(key)?.id!=='martial'&&B.gt(plan.gains[key],0))
        before[key]=readExact(state,key);
    }
    return before;
  }
  function confirmedGains(state,unit,before){
    const result={...unit.plan.gains};
    if(before)for(const key of Object.keys(before)){
      const A=WIS.Core.Amount,delta=A.postedDelta(readExact(state,key),before[key]);
      const posted=A.project(delta),planned=result[key];
      report(unit.flow,key,A.isAmount(planned)?A.project(planned):planned,posted);
      if(unit.mystic){
        if(unit.confirmedQuantities==null)unit.confirmedQuantities={};
        unit.confirmedQuantities[key]=delta;
      }
      // The rate and the carry receipt previously received separate
      // mutable Decimal projections. Keep that separation on a release.
      result[key]=unit.flow?.withCarry?.[key]===posted?
        B.Decimal.fromComponents_noNormalize(posted.sign,posted.layer,posted.mag):posted;
    }
    return result;
  }
  // Finite-decimal wallets retain canonical strings. Subtract those
  // strings before projecting, even when the UI renders identical heads.
  function decimalCredit(flow,key,planned,before,after,received){
    const D=WIS.Cultivation.ScienceEconomy;
    // decimalPayment already subtracted the same two confirmed balances.
    const delta=received??D.sub(after,before);
    if(flow){
      const value=D.projectBalance(delta);
      report(flow,key,D.projectBalance(planned),value);
      if(key!=='token')income(flow,key,value);
    }
    return delta;
  }
  function decimalChange(flow,key,before,after){
    if(!flow||before===after)return;
    const D=WIS.Cultivation.ScienceEconomy,paid=D.cmp(before,after)>0;
    record(flow,paid?'spent':'added',key,D.projectBalance(paid?D.sub(before,after):D.sub(after,before)));
  }
  function income(flow,key,value){
    if(!flow)return;
    const row=flow.added||(flow.added={});
    record(flow,'added',key,value);
    if(row[key]==null)row[key]=B.ZERO;
  }
  function merge(target,flow) {
    if(!flow||(!flow.added&&!flow.spent&&!flow.uncredited&&!flow.withCarry))return target;
    if(!target)return flow;
    if(flow.constructionReset)target.constructionReset=true;
    for(const side of ['added','spent','uncredited','withCarry','beforeCarry'])if(flow[side]){
      const row=target[side]||(target[side]={});
      const exact=exactRows.get(flow[side]);
      for(const [key,value] of Object.entries(flow[side]))accumulate(row,key,value,exact?.get(key));
    }
    return target;
  }
  const otherIds={growth:'cultivation.adventurer.growth',divinity:'cultivation.adventurer.divinity'};
  function pendingBalance(s,key){
    const C=WIS.Cultivation,A=WIS.Core.Amount,P=WIS.Core.IncomePool;
    const systems=s.cultivation.systems,meta=s.meta;
    let owner,field='amount';
    if(key==='joules'||key==='power'){owner=s.core.resources;field=key;}
    else if(key==='mana'||key==='immortalPower'){owner=systems.immortal.resources;field=key;}
    else if(key==='construction'){owner=meta.bigNumbers.tree;field=key;}
    else if(/^fractal[1-5]$/.test(key))owner=meta.bigNumbers.resources[key.slice(-1)-1];
    else if(key==='highMultiverseCoefficient')owner=meta.highMultiverse;
    else if(key.startsWith('martial'))owner=systems.martial.resources[key[7].toLowerCase()+key.slice(8)];
    else if(otherIds[key]){owner=systems.adventurer;field=key==='growth'?'balance':'mana';}
    else if(key==='token'||key==='hm'||/^trial[NBH]$/.test(key)){
      const x=C.ScienceReplay.view(s);
      owner=key==='token'?x:x?.trial||x?.reality;
      field=key.startsWith('trial')?key.slice(-1).toLowerCase():key;
    }else if(/^mystic(?:Private)?[0-7]$/.test(key)){
      owner=key.startsWith('mysticPrivate')?systems.mystic?.world:systems.mystic;
      field='stock'+key.slice(-1);
    }else owner=meta.universeCoefficients?.[key]||systems.immortal.xiuzhen.resources[key];
    const value=owner?.incomePool?.[field];
    if(!value)return null;
    if(Array.isArray(value))return A.fromParts(0,value);
    const raw=P.decimalReserve(owner,field);
    if(C.ScienceLedger?.paged(raw))return A.from(C.ScienceEconomy.projectBalance(raw));
    return field.startsWith('stock')?C.Mystic.exact(raw):C.ScienceEconomy.exact(raw);
  }
  function settlementBalance(s,key){
    const A=WIS.Core.Amount;
    if(quantityIds[key])return readExact(s,key);
    if(key==='infinityPoints')return A.field(s.meta.infinity,'points');
    if(key==='token'||key==='hm'||/^trial[NBH]$/.test(key)){
      const C=WIS.Cultivation,x=C.ScienceReplay.view(s),r=x?.trial||x?.reality;
      const v=key==='token'?x?.token:key==='hm'?r?.hm:x?.trial?.[key.slice(-1).toLowerCase()];
      return v==null?null:C.ScienceEconomy.exact(v);
    }
    if(otherIds[key])return WIS.Core.Resources.readExact(otherIds[key],s);
    if(/^fractal[1-5]$/.test(key))return A.field(WIS.Meta.BigNumbers.get(s).resources[Number(key.slice(-1))-1]);
    if(/^mystic(?:Private)?[0-7]$/.test(key)){
      const M=WIS.Cultivation.Mystic,x=M.get(s);
      return x?M.exact((key.startsWith('mysticPrivate')?x.world.private:x.stock)[Number(key.slice(-1))]):null;
    }
    return null;
  }
  // Integer Token wallets may have hundreds of thousands of digits.
  // Resolve the sign and all carries in the decimal domain first. Retain
  // the original word decomposition on split receipts and reset paths.
  function netChange(opening,closing,key,flow,split){
    const A=WIS.Core.Amount;
    if(!split&&(key==='token'||key==='hm')){
      const {ScienceEconomy:D,ScienceReplay:R}=WIS.Cultivation;
      const balance=x=>key==='token'?x?.token:(x?.trial||x?.reality)?.hm;
      const a=balance(R.view(opening)),b=balance(R.view(closing));
      if(a!=null&&b!=null&&(D.ledger(a)||D.ledger(b))){
        const sign=D.cmp(b,a),v=!sign?'0':sign>0?D.sub(b,a):D.sub(a,b);
        return {order:sign,delta:A.from(D.projectBalance(v))};
      }
      if((a?.length>=8192||b?.length>=8192)&&D.grade(a)&&D.grade(b)&&!WIS.Cultivation.ScienceTier.compact(a)&&!WIS.Cultivation.ScienceTier.compact(b)){
        const sign=Math.sign(D.comparePrice(b,a));
        return {order:sign,delta:!sign?A.from(0):D.exact(sign>0?D.sub(b,a):D.sub(a,b))};
      }
    }
    const start=key==='construction'&&flow.constructionReset?A.from(0):settlementBalance(opening,key);
    const end=settlementBalance(closing,key);
    if(start==null||end==null)return null;
    const order=A.compare(end,start);
    return {order,delta:order===0?A.from(0):order>0?A.subtract(end,start):A.subtract(start,end)};
  }
  // Resolve cancellation before sending a candidate across the Worker boundary.
  // Only the signed difference is transmitted. Full balances stay in the ledger.
  function reconcileNet(result,opening,closing,split=false){
    const A=WIS.Core.Amount;
    if(!A?.enabled()||result.challengeWins?.length||!split&&!result.flow?.spent)return;
    const flow=result.flow||(result.flow={}),{resourceGains}=result;
    const keys=split?{...resourceGains,...flow.added,...flow.spent}:flow.spent;
    for(const key of Object.keys(keys)){
      const fee=flow.spent?.[key]??B.ZERO;
      const gain=B.add(resourceGains[key]??B.ZERO,flow.added?.[key]??B.ZERO);
      if(split?!(B.gt(gain,0)||B.gt(fee,0)):!B.gt(gain,0))continue;
      try{
        // Keep the same opening as the gross receipt, even if automation has
        // spent the new points or re-entered super construction since then.
        const change=netChange(opening,closing,key,flow,split);
        if(!change)continue;
        const {order,delta}=change;
        const value=order<0?B.sub(0,A.project(delta)):A.project(delta);
        // A normal signed change is bounded by withdrawals and deposits.
        // A wallet replaced by a reset must not manufacture income or fees.
        if(!B.isFiniteBN(value)||B.lt(value,B.sub(0,fee))||B.gt(value,gain))continue;
        if(B.gt(fee,0)){
          if(flow.changes==null)flow.changes={};
          flow.changes[key]=value;
        }
        if(split){
          const words=A.wordView(delta);
          if(!validChange(words))continue;
          if(flow.changeTerms==null)flow.changeTerms={};
          flow.changeTerms[key]=order<0?WIS.Core.AmountLedger.negate(words):words.slice();
        }
      }catch(_){/* An unavailable presentation comparison never rejects accepted game time. */}
    }
  }
  // Only small finite decimal differences can enter a partial display sample.
  // Never deserialize arbitrary ledger objects from a presentation checkpoint.
  function validChange(words){
    return Array.isArray(words)&&words.length<=24&&words.every(word=>
      typeof word==='string'&&word.length<=1024&&/^-?[1-9]\d*e-?\d{1,14}$/.test(word));
  }
  function joinChanges(first,second,changes){
    const L=WIS.Core.AmountLedger,terms={};
    function piece(part,key){
      return part.changeTerms?.[key]??(B.gt(part.gains[key]??0,0)||B.gt(part.spent?.[key]??0,0)?null:[]);
    }
    for(const key of Object.keys({...first.changeTerms,...second.changeTerms})){
      const a=piece(first,key),b=piece(second,key);
      if(!a||!b)continue;
      try{
        const sum=L.add(a,b);
        changes[key]=L.value(sum);
        if(validChange(sum))terms[key]=sum;
      }catch(_){/* Keep the independently projected changes as a fallback. */}
    }
    return terms;
  }
  // Hooks are scoped to synchronous, mutating automation only. Quotes, user
  // actions and other candidates running between slices have no observer.
  let automatic=null;
  function observe(flow,work){
    const previous=automatic;
    automatic=flow;
    try{return work();}finally{automatic=previous;}
  }
  function payment(id,value){
    if(!automatic)return;
    const key=paymentKeys.get(id);
    if(key)record(automatic,'spent',key,value);
  }
  WIS.Simulation.RateReceipts=Object.freeze({record,merge,observe,payment,report,postedAmount,beforeCredits,confirmedGains,decimalCredit,decimalChange,income,reconcileNet,settlementBalance,pendingBalance,validChange,joinChanges});
  WIS.Simulation.ResourceGroups=Object.freeze({register,compile,evaluate,read,readExact,resourceIdFor,write,commitAdditional,get groups(){return Object.freeze([...groups]);},get keys(){return resourceKeys;}});
}(window.WIS));
