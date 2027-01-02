(function registerAdventurer(W){
  'use strict';
  const A=W.Cultivation.Adventurer,B=W.Core.BigNum,U=W.Meta.UniverseCoefficients,H=W.Meta.HighMultiverse;
  const C=W.Cultivation.AdventurerConfig;
  const high=s=>A.stage(s)>=3;
  // Selection inspects every monster. Only the read-only providers below
  // share it, and only while evaluating the same frozen balances.
  const productionView=s=>W.Core.Effects.memoFrozen('adventurer.productionView',()=>A.view(s),s);
  function sources(s){
    if(!A.active(s))return [];
    const o=productionView(s);
    return ['joules','power'].map(target=>({id:'adventurer'+target,name:'职业者等级',group:'职业者',target,
      sourceKind:'normal',value:B.BN(o[target]),dynamicResources:[],dynamic:false}));
  }
  function lawPoints(s){
    if(!high(s)||!H.unlocked(s))return 0;
    const order=BigInt(H.get(s).order);
    return order>=100n?100:Number(order);
  }
  const worldLawExponent=s=>(100+lawPoints(s))/100;
  function gainExponents(s){
    const rank=A.stage(s);
    if(!rank)return {joules:1,power:1};
    const base=100+lawPoints(s),roles=A.godRoles(A.get(s)),b=C.godScale(rank);
    return {joules:(base+(roles.includes(1)?b.joulePoints:0))/100,
      power:(base+(roles.includes(0)?b.powerPoints:0))/100};
  }
  function effects(s){
    const x=A.get(s),result=[],rank=A.stage(s);
    if(!rank)return result;
    const exponents=gainExponents(s),law=lawPoints(s)>0;
    for(const target of ['joules','power']){
      if(rank>=2)result.push({id:'adventurerMagic'+target,name:'神圣魔法',group:'职业者',target,layer:'regionMultiplier',value:1+Math.log10(1+Number(x.total))**2});
      const name=(law?'世界法则与':'')+(target==='joules'?'魔神':'战神');
      if(exponents[target]>1)result.push({id:'adventurerLaw'+target,name,group:'职业者',target,layer:'regionExponent',value:exponents[target]});
    }
    return result;
  }
  function rates(s){
    if(!A.stage(s))return [B.ZERO,B.ZERO,B.ZERO,B.ZERO];
    const x=A.get(s),o=productionView(s),{d,stock,relic:t}=o,base=1+.2*Math.log10(1+x.total/1000);
    // The public purchase of N³ opens supply. Becoming a greater god alone does not.
    const top=x.god===4?3:o.high?2:Math.min(1,x.god-1);
    const last=o.rows[o.rows.length-1]?.i,storm=d(6)&&o.selected.some(y=>y.i===last)?.6:.4;
    const stormBoost=o.up(1,storm),war=o.war?o.bless.rate:1;
    function highRate(value){
      const order=H.get(s).order,highest=top===2;
      const baseStorm=highest?o.up(1,.4):1,raw=value*baseStorm;
      let rate=H.weaken(raw,order);
      if(highest)rate=B.mul(rate,war);
      // The top-tier job multiplier is applied once, after the shared weakening.
      if(highest&&stormBoost!==baseStorm)rate=B.mul(rate,stormBoost/baseStorm);
      return B.mul(rate,t(21));
    }
    const extra=x.items.slice(17);
    const raw=[2.1*base,base*Math.sqrt(stock.U/1000)*t(19),
      2.1*base*(1+.05*extra.filter(Boolean).length)*(d(7)?1+.015*extra.reduce((a,b)=>a+b,0):1)*
        (d(8)?1+.1*Math.log10(1+x.after/1000):1),
      2.1*base*Math.log10(1+stock.U/1000)*t(24)*(1+.15*x.world)];
    return raw.map((value,i)=>{
      if(i>top)return B.ZERO;
      const source=i===2?highRate(value):i===top?value*(stormBoost*war):value;
      const amount=i===2?H.amount(s):U.amount(s,U.keys[i===3?2:i]);
      const factor=o.mw*(d(11)&&i===top?1.25:1),batch=W.Core.Effects.rateBatch(s);
      const calculate=()=>{
        const decay=B.pow(B.add(1,B.div(amount,i===2?10:1000)),.5);
        return B.div(B.mul(source,factor),decay);
      };
      return batch?batch.derive('adventurer:'+i,[source,factor,amount],calculate):calculate();
    });
  }
  function contribute(s,result,parts){
    if(!A.stage(s))return;
    const v=rates(s);
    if(s.cultivation.systems.mystic?.unity>=540000)
      for(let j=0;j<2;j++)v[j]=W.Cultivation.Mystic.rebuild(s,'adventurer',j+1,v[j]);
    if(parts)parts.adventurer=v[parts.index];
    U.keys.forEach((key,i)=>{result[key]=B.add(result[key],v[i===2?3:i]);});
  }
  // Same registered resource boundary as other cultivations. Signed Amount tails
  // are folded only after separating credits and debits, never via display values.
  const D=W.Cultivation.ScienceEconomy,N=W.Cultivation.AdventurerLevels;
  function currency(shortName,field){
    const integer=field==='balance',read=s=>A.get(s)?.[field]??'0';
    function combine(words,start='0'){
      let credit=String(start),debit='0';
      for(const word of words){
        const v=String(word);
        if(/^[-+]?@/.test(v))throw Error('职业者资源仅支持有限十进制数');
        if(v.startsWith('-'))debit=D.add(debit,v.slice(1));else credit=D.add(credit,v);
      }
      return D.sub(credit,debit);
    }
    function replace(s,value,preserve=false,operation='set'){
      const x=A.get(s),before=read(s);
      if(!x||x.heartRun||!integer&&!x.god)throw Error('当前无法操作职业者资源');
      const raw=D.decimal(value);
      if(integer&&!D.grade(raw))throw Error('成长值必须为整数');
      const next=operation==='add'&&D.cmp(raw,before)>0
        ?W.Core.IncomePool.decimal(x,field,String(before),D.sub(raw,before))
        :preserve?raw:D.credited(String(before),raw);
      if(integer){
        const n=BigInt(next),delta=n-BigInt(x.balance),earned=BigInt(x.growth)+(delta>0n?delta:0n);
        if(x.god!==4&&earned>BigInt(Number.MAX_SAFE_INTEGER))throw Error('成长值超出可结算范围');
        x.growth=N.pack(earned);x.balance=N.pack(n);
        if(delta>0n)A.recordGrowth(x,operation==='add'?N.pack(delta):0);
      }else{
        const delta=D.cmp(next,before)>0?D.sub(next,before):'0';
        const total=delta!=='0'?D.add(x.total,delta):x.total;
        if(!Number.isFinite(Number(total)))throw Error('神力超出可结算范围');
        x.total=preserve?total:D.credited(x.total,total);x.mana=next;
        if(delta!=='0')A.recordMana(x,operation==='add'?delta:'0');
      }
      if(operation==='set')W.Core.IncomePool?.clear(x,field);
      return D.projectBalance(next);
    }
    const writable=s=>A.active(s)&&!A.get(s).heartRun&&(integer||!!A.stage(s));
    const quote=(s,price)=>writable(s)&&(!integer||D.grade(D.decimal(price)))&&D.cmp(read(s),price)>=0;
    const spend=(s,price)=>{if(!quote(s,price))return false;replace(s,D.sub(read(s),price),true,'pay');return true;};
    const exact=price=>combine(W.Core.Amount.words(price));
    W.Core.Registries.resources.register({
      id:'cultivation.adventurer.'+shortName,owner:'adventurer',kind:'cultivation',shortName,
      snapshot:false,exactFees:true,storage:'finite-decimal',
      get:s=>D.projectBalance(read(s)),getExact:s=>D.exact(String(read(s))),
      set:replace,setExact:(s,v,preserve)=>replace(s,exact(v),preserve),add:(s,v,terms)=>replace(s,combine(terms||[v],read(s)),false,'add'),
      specialCanAfford:quote,specialSpend:spend,
      specialCanAffordExact:(s,v)=>quote(s,exact(v)),specialSpendExact:(s,v)=>spend(s,exact(v))
    });
  }
  currency('growth','balance');currency('divinity','mana');
  W.Core.Effects.register('adventurer',effects,{highestPowerEffects:[],excludedTargets:['googolPenalty','fitnessLevelCap','rockLevelCap']});
  W.Core.Sources.register('adventurer',sources,{highestPowerIndependent:true,descriptorContextIndependent:true,stableTargets:true});
  W.Cultivation.AdventurerSystem=W.Core.Registries.cultivationSystems.register({
    id:'adventurer',name:'职业者',resource:'growth',realms:[],realmLevel:s=>A.currentLevel(A.get(s)),realmName:()=>'职业者',
    getState:A.get,getResources:s=>({growth:N.project(A.get(s)?.balance||0),divinity:D.projectBalance(A.get(s)?.mana||0)}),
    getActions:()=>C.monsters,getAbilities:()=>[...C.skills.map(a=>a[0]),C.selfEvolution.name],getEffects:effects,
    highMultiverseEligible:high,highMultiverseVisible:high,highMultiverseInitialQuantity:s=>U.quantity(s,'multiverseCoefficient'),
    highMultiverseInitialCoefficient:s=>U.amount(s,'multiverseCoefficient'),highMultiverseRate:s=>high(s)?rates(s)[2]:B.ZERO,
    rates,contribute,worldLawExponent,gainExponents,planAutomaticGain:()=>({}),commitAutomaticGain:U.commitAutomaticGain,getManaPerSecond:()=>B.ZERO,
    performAction:(...args)=>A.perform(W.Core.Runtime.getState(),...args),autoUpgrade:()=>0,autoBreakthrough:()=>0,update:()=>false,
    reset:id=>W.Core.Reset.describe(id),resetTransient:()=>{},snapshotTreasureTransient:()=>({}),restoreTreasureTransient:()=>{}
  });
}(window.WIS));
