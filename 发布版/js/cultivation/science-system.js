(function registerScience(W){
  'use strict';
  const S=W.Cultivation.Science,D=W.Cultivation.ScienceEconomy,B=W.Core.BigNum;
  const R=W.Cultivation.RealityModel;
  const stage=s=>S.active(s)&&!S.get(s)?.trial?S.get(s)?.universe||0:0;
  const high=s=>stage(s)>=2&&!!S.get(s).reality?.high;
  function breakthrough(s,x){
    if(x.universe||!x.tech.E3||!W.Meta.Infinity.has(s,'C1')||D.cmp(D.sub(x.token,x.reserved),'1e49')<0)return false;
    x.token=D.sub(x.token,'1e49');x.universe=1;
    W.Cultivation.Reality.init(x);return true;
  }
  function base(s,i){return stage(s)?R.rates(s)[i]:B.ZERO;}
  function contribute(s,result){
    if(!stage(s))return;
    const income=R.rates(s);
    W.Meta.UniverseCoefficients.keys.forEach((key,i)=>{result[key]=B.add(result[key],income[i===2?3:i]);});
  }
  function liquidate(s,seconds){
    // Preserve the live clock ledger. The remainder of an offline task belongs
    // to the new run and must never be imported again or cleared as old debt.
    const next=W.Meta.Infinity.prepareTerminal(s,seconds);
    const x=S.get(next);x.remaining=0;
    W.Meta.Achievements.record(next,'sci12');
    if(S.active(next)&&!S.has(s,12)){x.claimed=false;S.select(next);}
    for(const key of ['powerSystem','meta','cultivation'])s[key]=next[key];
    s.core={...next.core,runtime:s.core.runtime};
    W.Meta.UniverseCoefficients.bindLegacyView(s);
  }
  const sources=s=>{
    if(!S.active(s)||!S.get(s))return [];
    const values=S.generators(s);
    return ['joules','power'].map((target,i)=>({
      id:i?'sciencePower':'scienceJ',name:i?'战力生成器':'J 生成器',target,group:'科幻',
      sourceKind:'normal',value:values[i],dynamicResources:[],dynamic:false
    }));
  };
  W.Core.Effects.register('science',R.effects,{highestPowerEffects:[],excludedTargets:['googolPenalty','fitnessLevelCap','rockLevelCap']});
  W.Core.Sources.register('science',sources,{highestPowerIndependent:true,descriptorContextIndependent:true});
  W.Cultivation.ScienceUniverse=Object.freeze({stage,breakthrough,contribute,liquidate,base,high});
  W.Cultivation.ScienceSystem=W.Core.Registries.cultivationSystems.register({
    id:'science',name:'科幻',resource:'token',realms:[],realmLevel:()=>0,realmName:()=>'科幻',
    getState:S.get,getResources:s=>({token:B.BN(S.get(s)?.token||0)}),getActions:()=>S.devices,
    getAbilities:()=>W.Cultivation.ScienceConfig.research.map(a=>a[0]),getEffects:()=>[],
    highMultiverseEligible:high,highMultiverseVisible:high,
    highMultiverseInitialQuantity:s=>W.Meta.UniverseCoefficients.quantity(s,'multiverseCoefficient'),
    highMultiverseInitialCoefficient:s=>W.Meta.UniverseCoefficients.amount(s,'multiverseCoefficient'),
    highMultiverseRate:s=>base(s,2),planAutomaticGain:()=>({}),
    commitAutomaticGain:W.Meta.UniverseCoefficients.commitAutomaticGain,
    getManaPerSecond:()=>B.ZERO,performAction:(...args)=>S.perform(W.Core.Runtime.getState(),...args),
    autoUpgrade:()=>0,autoBreakthrough:()=>0,update:()=>false,reset:id=>W.Core.Reset.describe(id),
    resetTransient:()=>{},snapshotTreasureTransient:()=>({}),restoreTreasureTransient:()=>{}
  });
}(window.WIS));
