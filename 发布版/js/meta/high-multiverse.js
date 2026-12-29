(function defineHighMultiverse(WIS) {
  'use strict';
  const B=WIS.Core.BigNum, key='highMultiverseCoefficient';
  const fresh=()=>({version:1,order:'0',owner:null,amount:B.ZERO,total:B.ZERO,peak:B.ZERO,highest:{order:'0',coefficient:B.ZERO}});
  function integerOrder(value){
    if(typeof value==='number'&&!Number.isSafeInteger(value))throw Error('高阶多元阶数须以精确整数字符串保存');
    const text=String(value??'0');
    if(!/^(0|[1-9][0-9]*)$/.test(text)||(text!=='0'&&BigInt(text)<3n))throw Error('高阶多元阶数无效');
    return text;
  }
  const orderValue=order=>WIS.Core.SignedLedger.project(order);
  function nonnegative(value){const n=B.parseFinite(value??0);if(!n||B.lt(n,0))throw Error('高阶多元数值无效');return n;}
  function bestRecord(a,b){
    if(!a)return b;
    const ak=BigInt(a.order),bk=BigInt(b.order);
    return bk>ak || bk===ak&&(WIS.Core.Amount?.enabled()?WIS.Core.Amount.compare(WIS.Core.Amount.field(b,"coefficient"),WIS.Core.Amount.field(a,"coefficient"))>0:B.gt(b.coefficient,a.coefficient)) ? b : a;
  }
  function record(n){if(WIS.Core.Amount?.enabled()){const A=WIS.Core.Amount,a=A.field(n),p=A.field(n,'peak'),value=A.compare(a,p)>0?a:p;return bestRecord(n.highest,{order:n.order,...A.boundedFieldParts(value,'coefficient')});}return bestRecord(n.highest,{order:n.order,coefficient:B.max(n.amount,n.peak)});}
  const highest=s=>record(get(s));
  function normalize(raw){
    if(raw==null)return fresh();
    if(typeof raw!=='object'||Array.isArray(raw)||raw.version!==1)throw Error('高阶多元存档无效');
    const n={version:1,order:integerOrder(raw.order),owner:raw.owner??null,
      amount:nonnegative(raw.amount),total:nonnegative(raw.total),peak:nonnegative(raw.peak)};
    if(WIS.Core.Amount?.enabled())for(const field of ['amount','total','peak','spent'])Object.assign(n,WIS.Core.Amount[field==='spent'||field==='amount'?'fieldParts':'boundedFieldParts'](WIS.Core.Amount.field(raw,field),field));
    WIS.Core.IncomePool?.transfer(raw,n);
    if(n.order==='0'?(n.owner!==null||B.gt(n.amount,0)||B.gt(n.total,0)||B.gt(n.peak,0)):
      (typeof n.owner!=='string'||!WIS.Core.Registries.cultivationSystems.get(n.owner)))throw Error('高阶多元所属体系无效');
    if(raw.highest!=null){
      if(typeof raw.highest!=='object'||Array.isArray(raw.highest))throw Error('高阶多元最高记录无效');
      n.highest={order:integerOrder(raw.highest.order),coefficient:nonnegative(raw.highest.coefficient)};
      if(WIS.Core.Amount?.enabled())Object.assign(n.highest,WIS.Core.Amount.boundedFieldParts(WIS.Core.Amount.field(raw.highest,'coefficient'),'coefficient'));
      if(n.highest.order==='0'&&B.gt(n.highest.coefficient,0))throw Error('未解锁的高阶多元最高记录无效');
    }
    n.highest=record(n);
    return n;
  }
  const get=s=>s.meta.highMultiverse||fresh(), amount=s=>get(s).amount;
  // Purchased orders and the ranked lifetime maximum are permanent. A new
  // run starts with no stock, income total or current-order peak.
  function rebirthState(s){
    const n=normalize(get(s));
    return normalize({...fresh(),order:n.order,owner:n.owner,highest:n.highest});
  }
  const unlocked=s=>get(s).order!=='0';
  const symbol=order=>order==='1'?'N':order==='2'?'N²':order==='3'?'N³':'N^'+order;
  function producer(s){
    const primary=WIS.Core.Registries.getSettlementCultivation(s);
    if(primary?.highMultiverseEligible?.(s))return primary;
    const martial=WIS.Cultivation.MartialSystem;
    return martial?.highMultiverseEligible(s)?martial:
      WIS.Cultivation.ScienceSystem?.highMultiverseEligible(s)?WIS.Cultivation.ScienceSystem:WIS.Cultivation.AdventurerSystem?.highMultiverseEligible(s)?WIS.Cultivation.AdventurerSystem:
      WIS.Cultivation.MysticSystem?.highMultiverseEligible(s)?WIS.Cultivation.MysticSystem:primary;
  }
  const eligible=s=>producer(s)?.highMultiverseEligible?.(s)===true;
  function visible(s){
    if(!unlocked(s))return false;
    return producer(s)?.highMultiverseVisible?.(s)===true;
  }
  function active(s){return visible(s)&&eligible(s);}
  function highestVisible(s){
    if(visible(s))return key;
    if(WIS.Cultivation.ScienceUniverse?.stage(s)>=2||WIS.Cultivation.Adventurer?.stage(s)>=2||WIS.Cultivation.Mystic?.stage(s)>=2||WIS.Meta.UniverseCoefficients.martialMultiverse(s))return 'multiverseCoefficient';
    const X=WIS.Cultivation.Xiuzhen;
    if(WIS.Core.Registries.isCultivationActive(s,"immortal") && X.available(s)){
      const realm=X.get(s).realm;
      if(realm>=11)return 'multiverseCoefficient';
      if(realm>=7)return 'universeCoefficient';
    }
    return WIS.Cultivation.ScienceUniverse?.stage(s)>=1||WIS.Cultivation.Adventurer?.stage(s)>=1||WIS.Cultivation.Mystic?.stage(s)>=1||WIS.Meta.UniverseCoefficients.martialSingleUniverse(s) ? 'universeCoefficient' : null;
  }
  function currentOrder(s){
    const resource=highestVisible(s);
    return resource===key?get(s).order:resource==='multiverseCoefficient'?'2':resource==='universeCoefficient'?'1':'0';
  }
  // One immutable literal from the configured price schedule. A large exact
  // quotient need only be calculated once while a player stays at that order.
  let lastPriceLiteral=null;
  function priceLiteral(order){
    const config=WIS.Meta.InfinityConfig.highMultiverse;
    if(lastPriceLiteral?.order===order&&lastPriceLiteral.config===config)return lastPriceLiteral.value;
    const exponent=order==='0'?0n:BigInt(order)-2n;
    let value;
    // Up to this exponent the configured ceiling fits 8188 digits, leaving
    // space in an 8192-character Amount atom for a sign and the e0 suffix.
    if(exponent<=197747n){
      const d=BigInt(config.costDenominator)**exponent;
      const n=BigInt(config.firstCost)*BigInt(config.costNumerator)**exponent;
      value=((n+d-1n)/d).toString();
    }else{
      value=String(nonnegative(B.mul(config.firstCost,B.pow(B.div(config.costNumerator,config.costDenominator),orderValue(exponent.toString())))).ceil());
    }
    lastPriceLiteral={order,config,value};
    return value;
  }
  const price=order=>WIS.Core.SignedLedger.project(priceLiteral(order));
  // Keep the cached list price independent of save and active systems.
  function discountFor(s,order){
    const C=WIS.Cultivation;
    if(order==='0'||!C.ScienceUniverse?.high(s))return 0;
    const x=C.Science.get(s);
    return x.trial||x.replay?0:C.RealityModel.promotionDiscount(x.reality);
  }
  function payableLiteral(order,discount){
    const base=priceLiteral(order);
    if(!discount)return base;
    const percent=100-discount;
    if(/^\d+$/.test(base))return ((BigInt(base)*BigInt(percent)+99n)/100n).toString();
    // Beyond the exact price schedule, preserve its layered representation.
    return String(nonnegative(B.div(B.mul(WIS.Core.SignedLedger.project(base),percent),100)).ceil());
  }
  // When 10^order exceeds a ledger atom, use the representable tower as
  // an anchor. Its exponent minus the exact order is still recoverable.
  function towerOrderOffset(anchor,order){
    const top=Math.floor(anchor.mag),unit=10n**BigInt(top),target=BigInt(order);
    if(Number.isInteger(anchor.mag))return orderValue(String(unit-target));
    const fraction=String(anchor.mag).split('.')[1];
    const C=WIS.Core.CertifiedRankMath;
    for(const places of [48,96,192,384,512]){
      const c=C.context(places);
      const mantissa=c.pow10(c.fraction(BigInt(fraction),10n**BigInt(fraction.length)));
      const diff=c.sub(mantissa,c.fraction(target,unit));
      const lower=orderValue(diff.lo+'e'+(top-places)),upper=orderValue(diff.hi+'e'+(top-places));
      if(B.eq(lower,upper))return lower;
    }
    throw Object.assign(Error('高阶多元开根差额超出可确认精度'),{code:'amount-formula-unresolved'});
  }
  function promotionRoot(full,coefficient,nextOrder){
    const A=WIS.Core.Amount,F=WIS.Core.AmountFormulas,k=orderValue(nextOrder);
    if(B.eq(coefficient,0))return full?A.from(0):B.ZERO;
    const log=full?.tail.length?F.log10(full):B.log10(coefficient),coordinate=B.div(log,k);
    const threshold=WIS.Meta.InfinityConfig.highMultiverse.minimumCoefficient;
    // At the next eligibility boundary a rounded root loses both the sign and
    // the purchasing power of the remainder. Evaluate root(x) - 10 around
    // the exact input 10^k. log1p and expm1 retain even sub-ULP differences.
    if(full&&threshold===10&&B.lt(B.abs(B.sub(coordinate,1)),'1e-12')){
      const anchor=nextOrder.length>8190?B.pow10(k):null;
      const boundary=anchor?A.from(anchor):A.from('1e'+nextOrder);
      const side=A.compare(full,boundary);
      let logRatio=anchor?towerOrderOffset(anchor,nextOrder):B.ZERO;
      if(side){
        const lower=side>0?boundary:full,higher=side>0?full:boundary;
        const delta=A.subtract(higher,lower);
        logRatio=B.add(logRatio,B.mul(side,F.logOnePlusRatio(delta,lower)));
      }
      if(B.eq(logRatio,0))return A.from(threshold);
      const exponent=B.mul(B.div(logRatio,k),Math.LN10);
      const difference=B.mul(threshold,WIS.Core.ClosedFormBatch.expm1(exponent));
      return A.fromParts(threshold,[difference]);
    }
    const projected=full?.tail.length&&nextOrder.length<=2048
      ?F.power(full,B.div(1,k)):nonnegative(B.pow10(coordinate));
    return full?A.from(projected):projected;
  }
  function preview(s){
    const n=get(s),first=n.order==='0',nextOrder=first?'3':(BigInt(n.order)+1n).toString();
    const provider=producer(s);
    const qualified=first?eligible(s):active(s);
    const coefficient=first?nonnegative(provider?.highMultiverseInitialCoefficient?.(s)??0):amount(s);
    const threshold=WIS.Meta.InfinityConfig.highMultiverse.minimumCoefficient,A=WIS.Core.Amount;
    const discount=discountFor(s,n.order);
    const literal=payableLiteral(n.order,discount),cost=WIS.Core.SignedLedger.project(literal),costQuantity=A?.enabled()?A.from(literal):null;
    const full=A?.enabled()?(first?A.from(provider?.highMultiverseInitialQuantity?.(s)??coefficient):A.field(n)):null;
    const enoughCoefficient=full?A.compare(full,threshold)>=0:B.gte(coefficient,threshold),enoughPoints=A?.enabled()?A.compare(WIS.Meta.Infinity.quantity(s),costQuantity)>=0:B.gte(WIS.Meta.Infinity.get(s).points,cost);
    const prerequisite=WIS.Meta.Infinity.has(s,'C6');
    const root=promotionRoot(full,coefficient,nextOrder),nextAmount=full?A.project(root):root;
    return {first,nextOrder,fromSymbol:first?'N²':symbol(n.order),toSymbol:symbol(nextOrder),coefficient,cost,costQuantity,discount,threshold,
      nextAmount,...(full?{quantity:full,nextQuantity:root}:{}),prerequisite,eligible:qualified,enoughCoefficient,enoughPoints,
      allowed:prerequisite&&qualified&&enoughCoefficient&&enoughPoints};
  }
  const automaticEnabled=s=>WIS.Meta.Infinity.has(s,'B7')&&s.highMultiverseAutomationEnabled!==false;
  function automate(s){
    // Science runs the shared promotion inside its own reserve and stop checks.
    if(WIS.Cultivation.Mystic?.autoStop(s)||!automaticEnabled(s)||!WIS.Meta.Infinity.has(s,'C6')||WIS.Cultivation.ScienceUniverse?.high(s))return false;
    if(!eligible(s))return false;
    return promote(s);
  }
  function promote(s){
    WIS.Core.Runtime.assertMutable();if(WIS.Cultivation.Mystic?.frozen(s)||WIS.Cultivation.ScienceReplay?.isolated(s))return false;const v=preview(s);if(!v.allowed)return false;
    const n={version:1,order:v.nextOrder,owner:v.first?producer(s).id:get(s).owner,
      amount:v.nextAmount,total:v.nextAmount,peak:v.nextAmount,
      highest:highest(s)};
    const A=WIS.Core.Amount;
    if(v.nextQuantity)for(const field of ['amount','total','peak'])Object.assign(n,A.boundedFieldParts(v.nextQuantity,field));
    n.highest=record(n);
    const infinity={...WIS.Meta.Infinity.get(s),...(A?.enabled()?A.fieldParts(A.subtract(WIS.Meta.Infinity.quantity(s),v.costQuantity),'points'):{points:nonnegative(B.sub(WIS.Meta.Infinity.get(s).points,v.cost))})};
    // One publication: do not debit N/N2 or put consumable promotion costs in the upgrade refund ledger.
    s.meta={...s.meta,infinity,highMultiverse:n};
    if(s.cultivation.systems.mystic)WIS.Cultivation.Mystic.promoted(s,true);
    if(WIS.Cultivation.ScienceUniverse?.high(s))WIS.Cultivation.Reality.promoted(s,s.cultivation.systems.science);
    WIS.Core.Effects.invalidate();return true;
  }
  function weaken(raw,order){
    const digits=integerOrder(order);if(digits==='0')return B.ZERO;

    if(WIS.Core.Amount?.enabled()){
      const A=WIS.Core.Amount,F=WIS.Core.AmountFormulas;
      if(digits.length<=15)return F.powerOnePlusMinusOne(A.from(raw),B.div(2,orderValue(digits)));
      return F.powerOnePlusMinusOneFraction(raw,2,digits);
    }
    const g=nonnegative(raw);if(B.eq(g,0))return B.ZERO;
    // log1p/expm1 series protect tiny rates and huge orders from cancellation.
    const log=B.lt(g,'1e-5')?B.mul(g,B.add(B.sub(1,B.div(g,2)),B.div(B.mul(g,g),3))):B.BN(B.add(1,g)).ln();
    const x=B.mul(B.div(2,orderValue(digits)),log);
    const result=B.lt(x,'1e-5')?B.mul(x,B.add(B.add(1,B.div(x,2)),B.div(B.mul(x,x),6))):B.sub(B.BN(x).exp(),1);
    return nonnegative(result);
  }
  function rate(s,beforeFeedback=false,sciencePreview=null,parts){
    if(!active(s))return B.ZERO;
    // Owner base is weakened exactly once. Its optional final multiplier is
    // applied afterwards so higher orders do not erase the ability's benefit.
    const system=producer(s),M=WIS.Cultivation.Martial;
    const mystic=WIS.Cultivation.Mystic,history=s.cultivation?.systems?.mystic?.unity>=540000;
    const boost=(id,v)=>history?mystic.rebuild(s,id,get(s).order,v):v;
    if(WIS.Cultivation.ScienceUniverse?.high(s)||WIS.Cultivation.Adventurer?.stage(s)>=3||mystic?.stage(s)>=3){
      const X=WIS.Cultivation.Xiuzhen,divisor=B.pow(B.add(1,B.div(amount(s),10)),.5);
      const science=boost('science',WIS.Cultivation.ScienceUniverse.base(s,2,sciencePreview));
      const adventurer=boost('adventurer',WIS.Cultivation.AdventurerSystem?.highMultiverseRate(s)??B.ZERO);
      let raw=B.add(science,adventurer);
      if(X.fifthStepActive(s)){
        const immortal=boost('immortal',B.div(B.mul(weaken(X.highMultiverseRawRate(s),get(s).order),X.abilityMultiplier(s,'originMultiverse')),divisor));
        raw=B.add(raw,immortal);
        if(parts)parts.immortal=immortal;
      }
      if(M.level(s,'roadEnd')){
        const martial=boost('martial',B.div(B.mul(weaken(M.highMultiverseRawRate(s),get(s).order),M.coefficientBoost(s,key)),divisor));
        raw=B.add(raw,martial);
        if(parts)parts.martial=martial;
      }
      if(mystic?.stage(s)>=3){
        const rate=mystic.worldRates(s)[2];raw=B.add(raw,rate);
        if(parts)parts.mystic=rate;
      }
      if(parts)Object.assign(parts,{science,adventurer,raw});
      if(beforeFeedback===true)return raw;
      const A=WIS.Meta.Achievements;
      return WIS.Core.Penalties.cultivationGain(s,A.applyInfiniteBoxReward(raw,A.infiniteBoxExponent(s)));
    }
    let gain=boost(system.id,weaken(system?.highMultiverseRate?.(s)??B.ZERO,get(s).order));
    if(parts)parts[system.id]=gain;
    let multiplier=nonnegative(system?.highMultiverseMultiplier?.(s)??B.ONE);
    if(M.level(s,'roadEnd')){
      if(system.id!=='martial'){
        // Each cultivation has its own base, but they share one order and stock decay.
        const primary=B.mul(gain,multiplier),martial=boost('martial',weaken(M.highMultiverseRawRate(s),get(s).order));
        gain=B.add(primary,martial);
        if(parts)Object.assign(parts,{[system.id]:primary,martial});
      }
      multiplier=M.coefficientBoost(s,key);
    }
    const decay=WIS.Core.Amount?.enabled()?WIS.Core.AmountFormulas.powerRatio(WIS.Core.Amount.add(WIS.Core.Amount.field(get(s)),10),10,.5):B.pow(B.add(1,B.div(amount(s),10)),.5);
    const rate=WIS.Core.StableProductQuotient.evaluate([gain,multiplier],[decay]);
    if(parts)Object.assign(parts,{raw:gain,multiplier,decay});
    const achievements=WIS.Meta.Achievements;
    return WIS.Core.Penalties.cultivationGain(s,achievements.applyInfiniteBoxReward(rate,achievements.infiniteBoxExponent(s)));
  }
  // A long frozen interval owns one source quote. Only its portion up to
  // h=10 receives recovery. Preserve the initial decay and other sources.
  function limitRecovery(s,plan){
    const x=s.cultivation?.systems?.science,r=x?.reality;
    if(!r?.sim[0]||!r.high||x.trial||x.replay||!r.owned.includes('M36')||
       !WIS.Cultivation.ScienceUniverse.high(s)||!B.lt(amount(s),10)||!B.gt(plan.gains[key],0))return;
    const A=WIS.Core.Amount,whole=plan.quantities?.[key];
    const gap=whole?A.subtract(A.from(10),A.field(get(s))):B.sub(10,amount(s));
    if(whole?A.compare(whole,gap)<=0:!B.gt(plan.gains[key],gap))return;
    const boosted=rate(s),normal=rate(s,false,{withoutRecovery:true});
    if(!B.gt(boosted,normal))return;
    const share=B.div(normal,boosted);
    if(whole){
      const gain=A.add(gap,A.scale(A.subtract(whole,gap),share));
      plan.quantities[key]=gain;plan.gains[key]=A.project(gain);
    }else plan.gains[key]=B.add(gap,B.mul(B.sub(plan.gains[key],gap),share));
  }
  function adjust(s,delta,terms){
    WIS.Core.Runtime.assertMutable();
    if(WIS.Core.Amount?.enabled()){
      const A=WIS.Core.Amount,L=WIS.Core.AmountLedger,income=L.safeNormalize(terms||[delta]),sign=L.strict.sign(income);if(!sign)return amount(s);if(!unlocked(s))throw Error('未解锁高阶多元库存');
      const n=normalize(get(s)),change=A.fromParts(0,sign>0?income:L.negate(income));
      A.recordCredit(n,change,{terms:income,statistic:sign>0?'total':'spent'});
      n.highest=record(n);s.meta={...s.meta,highMultiverse:n};return n.amount;
    }
    const d=terms?WIS.Meta.TreasureLedger.value(WIS.Meta.TreasureLedger.normalize(terms)):B.parseFinite(delta);
    if(!d||!B.isFiniteBN(d))throw Error('高阶多元库存变化无效');
    if(B.eq(d,0))return amount(s);
    if(!unlocked(s))throw Error('未解锁高阶多元库存');
    const n=get(s),next=WIS.Core.Resources.prepareTerms({amount:n.amount},'amount',terms||[d]).amount;
    s.meta={...s.meta,highMultiverse:{...n,amount:next,total:nonnegative(B.add(n.total,B.max(0,d))),peak:B.max(n.peak,next),highest:bestRecord(highest(s),{order:n.order,coefficient:next})}};
    return next;
  }
  function credit(s,gain){return adjust(s,nonnegative(gain));}
  function registerResource(){
    WIS.Core.Registries.resources.register({id:'meta.multiverse.'+key,kind:'meta',owner:'multiverse',shortName:key,snapshot:false,
      get:amount,getExact:s=>WIS.Core.Amount.field(get(s)),
      setExact(s,value,exact=false){const A=WIS.Core.Amount,v=A.from(value);if(!unlocked(s)&&A.compare(v,0)>0)throw Error('未解锁高阶多元库存');const n=normalize(get(s));Object.assign(n,exact?A.fieldParts(v):A.boundedFieldParts(v));WIS.Core.IncomePool?.clear(n,"amount");if(A.compare(v,A.field(n,'peak'))>0)Object.assign(n,A.boundedFieldParts(v,'peak'));n.highest=record(n);s.meta={...s.meta,highMultiverse:n};return v;},
      set(s,value){const next=nonnegative(value);if(!unlocked(s)&&B.gt(next,0))throw Error('未解锁高阶多元库存');s.meta={...s.meta,highMultiverse:{...get(s),amount:next,highest:bestRecord(highest(s),{order:get(s).order,coefficient:next})}};return next;},
      add:adjust});
  }
  WIS.Meta.HighMultiverse=Object.freeze({key,fresh,rebirthState,normalize,get,highest,amount,unlocked,symbol,visible,eligible,active,highestVisible,currentOrder,orderValue,price,preview,promote,automaticEnabled,automate,weaken,rate,limitRecovery,credit,registerResource});
}(window.WIS));

(function defineUniverseCoefficients(WIS) {
  const keys=Object.freeze(['universeCoefficient','multiverseCoefficient','infiniteBoxCoefficient']);
  const shared=key=>keys.includes(key);
  const entry=(s,key)=>s.meta.universeCoefficients[key];
  // Install a prepared economy as one transaction. Legacy saves carry
  // these three rows alongside the producer's private cultivation resources.
  function install(s,model) {
    const resources={...model.resources}, ledger={};
    for(const key of keys) {
      ledger[key]=model.resources[key] ?? s.meta.universeCoefficients?.[key];
      delete resources[key];
    }
    s.meta.universeCoefficients=ledger;
    s.cultivation.systems.immortal.xiuzhen={...model,resources};
  }
  function bindLegacyView(s) {
    const rows=s.cultivation?.systems?.immortal?.xiuzhen?.resources;
    if(!rows || !s.meta.universeCoefficients)return s;
    for(const key of keys)Object.defineProperty(rows,key,{configurable:true,enumerable:false,
      get:()=>entry(s,key),set:value=>{s.meta.universeCoefficients[key]=value;}});
    return s;
  }
  const quantity=(s,key)=>WIS.Core.Effects.productionStock(s,key===WIS.Meta.HighMultiverse.key?WIS.Meta.HighMultiverse.get(s):entry(s,key));
  const amount=(s,key)=>key===WIS.Meta.HighMultiverse.key?WIS.Meta.HighMultiverse.amount(s):WIS.Core.BigNum.BN(entry(s,key).amount);
  const martialSingleUniverse = s => (WIS.Cultivation.Martial?.level(s,'fiveRealms') ?? 0) > 0;
  const martialMultiverse=s=>!!WIS.Cultivation.Martial?.level(s,'daoAncestor');
  const multiverseActive=s=>WIS.Cultivation.ScienceUniverse?.stage(s)>=2||WIS.Cultivation.Adventurer?.stage(s)>=2||WIS.Cultivation.Mystic?.stage(s)>=2||martialMultiverse(s)||WIS.Cultivation.Xiuzhen.fourthStepActive(s);
  const infiniteBoxActive=s=>WIS.Cultivation.ScienceUniverse?.stage(s)===3||WIS.Cultivation.Adventurer?.stage(s)===4||WIS.Cultivation.Mystic?.stage(s)===4||!!WIS.Cultivation.Martial?.level(s,'beyondDao')||WIS.Cultivation.Xiuzhen.tenthStepActive(s);
  const singleUniverseActive = s => WIS.Cultivation.ScienceUniverse?.stage(s)>=1||WIS.Cultivation.Adventurer?.stage(s)>=1||WIS.Cultivation.Mystic?.stage(s)>=1||WIS.Cultivation.Xiuzhen.thirdStepActive(s) || martialSingleUniverse(s);
  // A detail query may collect one coefficient's inputs without subtracting
  // rounded running totals. Normal settlement never constructs these rows.
  function rates(s,income=null,production=null,beforeFeedback=false,parts=null) {
    const mystic=WIS.Cultivation.Mystic,legacy=s.cultivation?.systems?.mystic?.unity>=540000;
    const merge=!!(WIS.Cultivation.ScienceUniverse?.stage(s)||WIS.Cultivation.Adventurer?.stage(s)||mystic?.stage(s)||
      legacy&&['immortal','martial'].some(id=>mystic.legacy(s,id,1)>1));
    const X=WIS.Cultivation.Xiuzhen;
    const immortal=WIS.Core.Registries.isCultivationActive(s,"immortal");
    const result=immortal?X.rates(s,income,merge):Object.fromEntries(X.resourceKeys.map(k=>[k,WIS.Core.BigNum.ZERO]));
    if(legacy&&immortal)for(let j=0;j<2;j++)result[keys[j]]=mystic.rebuild(s,'immortal',j+1,result[keys[j]]);
    if(parts)Object.assign(parts,{merge,immortal:result[parts.key]});
    const M=WIS.Cultivation.Martial,B=WIS.Core.BigNum;
    if(M.active(s)){
      const add=(key,ability,rate)=>{
        if(!M.level(s,ability))return;
        let gain=income?income(ability,()=>rate(s,production,merge),()=>B.ZERO):rate(s,production,merge);
        if(legacy&&key!==keys[2])gain=mystic.rebuild(s,'martial',key===keys[0]?1:2,gain);
        if(parts&&key===parts.key)parts.martial=gain;
        result[key]=B.add(result[key],gain);
      };
      add('universeCoefficient','fiveRealms',M.fiveRealmsRate);
      add('multiverseCoefficient','daoAncestor',M.multiverseRate);
      add('infiniteBoxCoefficient','beyondDao',M.infiniteBoxRate);
    }
    if(merge){
      const A=WIS.Meta.Achievements,exp=A.infiniteBoxExponent(s);
      WIS.Cultivation.ScienceUniverse.contribute(s,result,parts);
      WIS.Cultivation.AdventurerSystem?.contribute(s,result,parts);
      if(s.cultivation.systems.mystic)mystic.contribute(s,result,parts);
      if(parts)parts.raw=result[parts.key];
      // Per-source decay precedes the common box feedback and cultivation penalty.
      if(!beforeFeedback)for(const key of keys){
        const sum=result[key];
        result[key]=WIS.Core.Penalties.cultivationGain(s,key===keys[2]?sum:A.applyInfiniteBoxReward(sum,exp));
      }
    }
    return result;
  }
  function commitAutomaticGain(state,plan){
    const n=plan?.xiuzhen, B=WIS.Core.BigNum,Q=WIS.Core.Resources,A=WIS.Core.Amount;
    if(n)for(const key of keys){
      const gain=n.quantities?.[key]??n[key]??0;
      if(A?.enabled()){
        if(A.compare(gain,0)>0)Q.creditExact('meta.universe.'+key,gain,state);
      }else if(B.gt(gain,0))Q.add('meta.universe.'+key,gain,state);
    }
    return {mana:B.ZERO,immortalPower:B.ZERO};
  }
  WIS.Meta.UniverseCoefficients=Object.freeze({keys,shared,entry,quantity,amount,install,bindLegacyView,rates,commitAutomaticGain,martialSingleUniverse,singleUniverseActive,martialMultiverse,multiverseActive,infiniteBoxActive});
}(window.WIS));
