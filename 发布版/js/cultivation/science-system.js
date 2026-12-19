(function registerScience(W){
  'use strict';
  const S=W.Cultivation.Science,D=W.Cultivation.ScienceEconomy,B=W.Core.BigNum;
  const stage=s=>S.active(s)?S.get(s)?.universe||0:0;
  function breakthrough(s,x){
    const U=W.Meta.UniverseCoefficients,H=W.Meta.HighMultiverse,A=W.Core.Amount,n=x.universe;
    if(n>=3||!x.tech.E3||!W.Meta.Infinity.has(s,['C1','C5','C8'][n]))return false;
    if(n===1&&A.compare(U.quantity(s,'universeCoefficient'),1000)<0)return false;
    if(n===2&&(BigInt(H.get(s).order)<99n||A.compare(A.field(H.get(s)),10)<0))return false;
    const fee=['1e49','1e51','1e58'][n];
    if(D.cmp(D.sub(x.token,x.reserved),fee)<0)return false;
    x.token=D.sub(x.token,fee);x.universe++;return true;
  }
  function base(s,i){
    const x=S.get(s),t=x.tech;
    const [j,p]=S.generators(s,x),r=B.div(B.log10(B.add(1,B.min(B.div(j,10),p))),50);
    const n=B.div(W.Meta.UniverseCoefficients.amount(s,'universeCoefficient'),1000);
    const raw=i===1?B.sqrt(n):i===3?B.mul(r,B.log10(B.add(1,n))):r;
    const sync=x.acc===x.joules&&x.acc===x.power,id='U'+i;
    return B.mul(raw,1+(t[id+0]?.03*x.locks:0)+(t[id+1]&&sync?.12:0)+(t[id+2]?.01*D.kinds(x):0));
  }
  function contribute(s,result){
    const n=stage(s);
    if(!n)return;
    const X=W.Cultivation.Xiuzhen,A=W.Meta.Achievements;
    for(const [i,key] of W.Meta.UniverseCoefficients.keys.entries()){
      if(n<=i)continue;
      let rate=base(s,i===2?3:i);
      if(i<2){
        rate=B.mul(rate,X.universeStockMultiplier(s,key));
        rate=A.applyInfiniteBoxReward(rate,A.infiniteBoxExponent(s));
      }
      result[key]=B.add(result[key],W.Core.Penalties.cultivationGain(s,rate));
    }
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
  W.Core.Sources.register('science',sources,{highestPowerIndependent:true,descriptorContextIndependent:true});
  W.Cultivation.ScienceUniverse=Object.freeze({stage,breakthrough,contribute,liquidate,base});
  W.Cultivation.ScienceSystem=W.Core.Registries.cultivationSystems.register({
    id:'science',name:'科幻',resource:'token',realms:[],realmLevel:()=>0,realmName:()=>'科幻',
    getState:S.get,getResources:s=>({token:B.BN(S.get(s)?.token||0)}),getActions:()=>S.devices,
    getAbilities:()=>W.Cultivation.ScienceConfig.research.map(a=>a[0]),getEffects:()=>[],
    highMultiverseEligible:s=>stage(s)>=2,highMultiverseVisible:s=>stage(s)>=2,
    highMultiverseInitialQuantity:s=>W.Meta.UniverseCoefficients.quantity(s,'multiverseCoefficient'),
    highMultiverseInitialCoefficient:s=>W.Meta.UniverseCoefficients.amount(s,'multiverseCoefficient'),
    highMultiverseRate:s=>base(s,2),planAutomaticGain:()=>({}),
    commitAutomaticGain:W.Meta.UniverseCoefficients.commitAutomaticGain,
    getManaPerSecond:()=>B.ZERO,performAction:(...args)=>S.perform(W.Core.Runtime.getState(),...args),
    autoUpgrade:()=>0,autoBreakthrough:()=>0,update:()=>false,reset:id=>W.Core.Reset.describe(id),
    resetTransient:()=>{},snapshotTreasureTransient:()=>({}),restoreTreasureTransient:()=>{}
  });
}(window.WIS));
