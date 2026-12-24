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
  function base(s,i,preview=null){return stage(s)?R.rates(s,S.get(s),preview)[i]:B.ZERO;}
  function contribute(s,result){
    if(!stage(s))return;
    const income=R.rates(s);
    W.Meta.UniverseCoefficients.keys.forEach((key,i)=>{result[key]=B.add(result[key],income[i===2?3:i]);});
  }
  function liquidate(s,seconds,offline){
    // The queue owns the remaining clock and grants credit only after this segment commits.
    const next=W.Meta.Infinity.prepareTerminal(s,seconds,offline);
    const x=S.get(next); // The infinity reset has already ended the contract.
    W.Meta.Achievements.record(next,'sci12');
    if(S.active(next)&&!S.has(s,12)){x.claimed=false;S.select(next);}
    for(const key of ['powerSystem','meta','cultivation'])s[key]=next[key];
    // Keep the live queue and wall clock, but use the reset's new run clocks.
    const {reincarnationElapsedSeconds,currentScaleElapsedSeconds}=next.core.runtime;
    s.core={...next.core,runtime:{...s.core.runtime,reincarnationElapsedSeconds,currentScaleElapsedSeconds}};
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
  // Registry reads refer to the main ledger. Temporary balances belong to isolated runs.
  function resource(key){
    const hm=key==='hm';
    const balance=x=>hm?x?.reality?.hm??'0':x?.token??'0';
    function writable(s){
      const x=S.get(s);
      if(!x||hm&&!x.reality||x.trial||x.replay)throw Error('当前不能修改科幻主线资源');
      return x;
    }
    // Never round an Amount through its projected BigNum. Include signed residual terms.
    function decimal(terms,initial='0'){
      let up=initial,down='0';
      for(const term of terms){
        const v=String(term);
        if(v.startsWith('@'))throw Error('科幻资源仅支持有限十进制数');
        if(v.startsWith('-'))down=D.add(down,v.slice(1));
        else up=D.add(up,v);
      }
      const result=D.sub(up,down);
      if(hm&&result.length>=8200)throw Error('科幻资源余额超出存档范围');
      return result;
    }
    function replace(x,v){
      if(hm){
        const r=x.reality;
        r.hm=v;
        if(D.cmp(v,r.peak)>0)r.peak=v;
        if(D.cmp(v,r.reserve)<0)r.reserve=v;
      }else{
        x.token=v;
        if(D.cmp(v,x.reserved)<0){x.reserved=v;x.funds={};}
      }
      return B.BN(D.project(v));
    }
    function spend(s,fee){
      const x=writable(s);
      if(D.cmp(balance(x),fee)<0)return false;
      if(!hm)return S.pay(x,fee);
      W.Cultivation.Reality.debit(s,x,fee);
      if(x.reality.spent.length>=8200)throw Error('Hm 累计消耗超出存档范围');
      return true;
    }
    const exact=a=>decimal(W.Core.Amount.words(a));
    const available=s=>!!S.get(s)&&(!hm||!!S.get(s).reality)&&!W.Cultivation.ScienceReplay.isolated(s);
    W.Core.Registries.resources.register({
      id:'cultivation.science.'+key,kind:'cultivation',owner:'science',shortName:key,snapshot:false,exactFees:true,storage:'finite-decimal',
      get:s=>B.BN(D.project(balance(S.get(s)))),getExact:s=>D.exact(balance(S.get(s))),
      set:(s,v)=>replace(writable(s),D.decimal(v)),setExact:(s,a)=>replace(writable(s),exact(a)),
      add(s,value,terms){
        const x=writable(s),old=balance(x),v=decimal(terms||[value],old);
        if(D.cmp(v,old)<0)spend(s,D.sub(old,v));
        else {
          replace(x,v);S.earned(x,key,D.sub(v,old),v);
          if(hm&&(x.stats.total[key].length>=8200||x.stats.current[key].length>=8200))
            throw Error('科幻资源累计收入超出存档范围');
        }
        return B.BN(D.project(v));
      },
      specialCanAfford:(s,v)=>available(s)&&D.cmp(balance(S.get(s)),v)>=0,
      specialSpend:(s,v)=>spend(s,D.decimal(v)),
      specialCanAffordExact:(s,a)=>available(s)&&D.cmp(balance(S.get(s)),exact(a))>=0,
      specialSpendExact:(s,a)=>spend(s,exact(a))
    });
  }
  resource('token');resource('hm');
  W.Core.Effects.register('science',R.effects,{highestPowerEffects:[],excludedTargets:['googolPenalty','fitnessLevelCap','rockLevelCap']});
  W.Core.Sources.register('science',sources,{highestPowerIndependent:true,descriptorContextIndependent:true});
  W.Cultivation.ScienceUniverse=Object.freeze({stage,breakthrough,contribute,liquidate,base,high});
  W.Cultivation.ScienceSystem=W.Core.Registries.cultivationSystems.register({
    id:'science',name:'科幻',resource:'token',realms:[],realmLevel:()=>0,realmName:()=>'科幻',
    getState:S.get,getResources:s=>({token:B.BN(D.project(S.get(s)?.token||0)),hm:B.BN(D.project(S.get(s)?.reality?.hm||0))}),getActions:()=>S.devices,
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
