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
  function contribute(s,result,parts){
    if(!stage(s))return;
    let income=R.rates(s);
    if(s.cultivation.systems.mystic?.unity>=540000)
      income=income.map((v,j)=>j<2?W.Cultivation.Mystic.rebuild(s,'science',j+1,v):v);
    if(parts)parts.science=income[parts.index];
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
    function decimal(terms,initial='0',length=initial.length){
      if(D.ledger(initial)){
        const L=W.Cultivation.ScienceLedger;
        return L.fromWords([...L.words(initial),...terms]);
      }
      let up=initial,down='0';
      for(const term of terms){
        const v=String(term);
        if(v.startsWith('@'))throw Error('科幻资源仅支持有限十进制数');
        if(v.startsWith('-'))down=D.addWord(down,v.slice(1),length);
        else up=D.addWord(up,v,length);
      }
      const result=D.sub(up,down);
      if(hm&&!D.ledger(result)&&result.length>=8200)throw Error('科幻资源余额超出存档范围');
      return result;
    }
    function replace(x,v,credit=false){
      if(!credit)W.Core.IncomePool?.clear(hm?x.reality:x,key);
      if(hm){
        const r=x.reality;
        r.hm=v;
        if(D.cmp(v,r.peak)>0)r.peak=v;
        if(D.cmp(v,r.reserve)<0)r.reserve=v;
      }else{
        x.token=v;
        if(D.cmp(v,x.reserved)<0){x.reserved=v;x.funds={};}
      }
      return D.projectBalance(v);
    }
    function spend(s,fee){
      const x=writable(s);
      if(D.cmp(balance(x),fee)<0)return false;
      if(!hm)return S.pay(x,fee);
      W.Cultivation.Reality.debit(s,x,fee);
      if(!D.ledger(x.reality.spent)&&x.reality.spent.length>=8200)throw Error('Hm 累计消耗超出存档范围');
      return true;
    }
    const exact=(s,a)=>{
      const v=balance(S.get(s));
      const terms=W.Core.Amount.words(a);
      if(D.ledger(v)&&terms.every(w=>/^-?\d+(?:\.\d+)?(?:e[+-]?\d{1,4096})?$/.test(w)))
        return W.Cultivation.ScienceLedger.fromWords(terms);
      return decimal(terms,'0',v.length);
    };
    const available=s=>!!S.get(s)&&(!hm||!!S.get(s).reality)&&!W.Cultivation.ScienceReplay.isolated(s);
    W.Core.Registries.resources.register({
      id:'cultivation.science.'+key,kind:'cultivation',owner:'science',shortName:key,snapshot:false,exactFees:true,storage:'finite-decimal',
      parseExact(value){
        if(typeof value==='string')return D.exact(value);
        const amount=W.Core.Amount.from(value),words=W.Core.Amount.words(amount);
        // A valid 8191-digit input may already be an Amount with an appended e0.
        return words.some(v=>v.length>8192)?D.exact(decimal(words)):amount;
      },
      splitDecimalTerms:terms=>Array.from(terms).flatMap(term=>{
        if(typeof term!=='string'||term.length<=8184)return [term];
        const negative=term.startsWith('-'),value=negative?term.slice(1):term;
        if(!D.money(value))return [term];
        const words=W.Core.Amount.words(D.exact(value));
        return negative?words.map(v=>'-'+v):words;
      }),
      get:s=>D.projectBalance(balance(S.get(s))),getExact:s=>D.exact(balance(S.get(s))),
      set:(s,v)=>replace(writable(s),D.ordinary(D.decimal(v))),
      setExact:(s,a,preserve=false)=>{const value=exact(s,a);return replace(writable(s),preserve?value:D.ordinary(value));},
      add(s,value,terms){
        const x=writable(s),old=balance(x),v=decimal(terms||[value],old);
        if(D.cmp(v,old)<0)spend(s,D.sub(old,v));
        else {
          const payment=W.Core.IncomePool.decimalPayment(hm?x.reality:x,key,old,D.sub(v,old));
          replace(x,payment.balance,true);S.earned(x,key,payment.received,payment.balance);
          if(hm&&(x.stats.total[key].length>=8200||x.stats.current[key].length>=8200))
            throw Error('科幻资源累计收入超出存档范围');
        }
        return D.projectBalance(balance(x));
      },
      specialCanAfford:(s,v)=>available(s)&&D.cmp(balance(S.get(s)),v)>=0,
      specialSpend:(s,v)=>spend(s,D.decimal(v)),
      specialCanAffordExact:(s,a)=>available(s)&&D.cmp(balance(S.get(s)),exact(s,a))>=0,
      specialSpendExact:(s,a)=>spend(s,exact(s,a))
    });
  }
  resource('token');resource('hm');
  W.Core.Effects.register('science',R.effects,{highestPowerEffects:[],excludedTargets:['googolPenalty','fitnessLevelCap','rockLevelCap']});
  W.Core.Sources.register('science',sources,{highestPowerIndependent:true,descriptorContextIndependent:true,stableTargets:true});
  W.Cultivation.ScienceUniverse=Object.freeze({stage,breakthrough,contribute,liquidate,base,high});
  W.Cultivation.ScienceSystem=W.Core.Registries.cultivationSystems.register({
    id:'science',name:'科幻',resource:'token',realms:[],realmLevel:()=>0,realmName:()=>'科幻',
    getState:S.get,getResources:s=>({token:D.projectBalance(S.get(s)?.token||0),hm:D.projectBalance(S.get(s)?.reality?.hm||0)}),getActions:()=>S.devices,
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
