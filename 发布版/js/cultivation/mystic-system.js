(function registerMystic(W){
  'use strict';
  const M=W.Cultivation.Mystic,C=W.Cultivation.MysticConfig,D=W.Cultivation.ScienceEconomy;
  const {Amount:A,BigNum:B,Registries:G}=W.Core,U=W.Meta.UniverseCoefficients;
  const names=['forge','lamp','cup','grave','mirror','wheel','gate','crown'];
  function currency(shortName,id){
    const read=s=>M.get(s)?.stock[id]??'0';
    const writable=s=>M.enabled(s)&&M.get(s).r[id]>0;
    const balance=s=>M.exact(read(s));
    function replace(s,value,preserve=false,operation='set'){
      if(!writable(s))throw Error('该原理尚未入秘或正在试验');
      let raw;
      try{raw=M.decimal(A.scale(value,3));}
      catch(error){throw new RangeError('原理余额只能以三分之一为单位记录有限十进制数',{cause:error});}
      const x=M.get(s),key='stock'+id,before=read(s);
      x.stock[id]=operation==='add'&&D.cmp(raw,before)>0
        ?W.Core.IncomePool.decimal(x,key,before,D.sub(raw,before),M.creditStock)
        :preserve?raw:M.limitStock(before,raw);
      if(operation==='set')W.Core.IncomePool?.clear(x,key);
      if(D.cmp(x.stock[id],before)>0)
        M.recordIncome(x,id,x.stock[id],operation==='add'?D.sub(x.stock[id],before):'0');
      return M.project(read(s));
    }
    function add(s,value,words){
      const signed=words||[String(value)],L=W.Core.AmountLedger,terms=L.safeNormalize(signed);
      const reverse=L.strict.sign(terms)<0,delta=A.fromParts(0,reverse?L.negate(terms):terms);
      return replace(s,reverse?A.subtract(balance(s),delta):A.add(balance(s),delta),false,'add');
    }
    const afford=(s,v)=>writable(s)&&A.compare(balance(s),v)>=0;
    function pay(s,v){
      if(!afford(s,v))return false;
      replace(s,A.subtract(balance(s),v),true,'pay');return true;
    }
    G.resources.register({id:'cultivation.mystic.'+shortName,owner:'mystic',kind:'cultivation',shortName,
      snapshot:false,storage:'mystic-thirds',exactFees:true,get:s=>M.project(read(s)),getExact:balance,
      set:replace,setExact:replace,add,specialCanAfford:afford,specialSpend:pay,specialCanAffordExact:afford,specialSpendExact:pay});
  }
  names.forEach(currency);
  function sources(s){
    if(!M.enabled(s))return [];
    const result=M.sources(s);
    return ['joules','power'].map(target=>({id:'mystic'+target,name:'原理与仪式',group:'神秘学',target,
      sourceKind:'normal',value:result[target],dynamic:false,dynamicResources:[]}));
  }
  const high=s=>M.stage(s)>=3;
  W.Core.Sources.register('mystic',sources,{highestPowerIndependent:true,descriptorContextIndependent:true,stableTargets:true});
  W.Cultivation.MysticSystem=G.cultivationSystems.register({
    id:'mystic',name:'神秘学',resource:'forge',realms:[],
    realmLevel:s=>M.get(s)?M.top(M.get(s)):0,realmName:s=>C.signs[M.get(s)?.birth]||'神秘学',
    getState:M.get,getResources:s=>Object.fromEntries(names.map((key,i)=>[key,M.project(M.get(s)?.stock[i]||'0')])),
    getActions:()=>C.recipes,getAbilities:()=>C.verbs,getEffects:()=>[],
    highMultiverseEligible:high,highMultiverseVisible:high,highMultiverseInitialQuantity:s=>U.quantity(s,'multiverseCoefficient'),
    highMultiverseInitialCoefficient:s=>U.amount(s,'multiverseCoefficient'),
    highMultiverseRate:s=>high(s)?M.worldRates(s)[2]:B.ZERO,
    rates:M.worldRates,contribute:M.contribute,planAutomaticGain:()=>({}),commitAutomaticGain:U.commitAutomaticGain,
    getManaPerSecond:()=>B.ZERO,performAction:(...args)=>M.perform(W.Core.Runtime.getState(),...args),
    autoUpgrade:()=>0,autoBreakthrough:()=>0,update:()=>false,
    reset:id=>W.Core.Reset.describe(id),resetTransient:()=>{},snapshotTreasureTransient:()=>({}),restoreTreasureTransient:()=>{}
  });
}(window.WIS));
