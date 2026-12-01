(function defineMartialAmounts(W){
 'use strict';
 const A=W.Core.Amount,B=W.Core.BigNum,F=W.Core.AmountFormulas,C=W.Core.CertifiedRankMath,config=W.Cultivation.MartialConfig;
 if(!A||!F)throw Object.assign(Error('MartialAmount requires full quantities and formula proofs'),{code:'amount-dependency'});
 const M=()=>W.Cultivation.Martial,q=A.from,zero=()=>q(0),min=(a,b)=>A.compare(a,b)<=0?q(a):q(b),max=(a,b)=>A.compare(a,b)>=0?q(a):q(b),positive=v=>A.compare(v,0)>0;
 const product=(n,d=[])=>q(F.productQuotient(n,d)),power=(v,p)=>B.eq(p,1)?q(v):q(F.power(v,p));
 const stock=(s,key)=>A.field(M().get(s).resources[key]),core=(s,key)=>W.Core.Resources.readExact('core.'+key,s);
 const potential=value=>A.add(A.scale(power(value,2),.25),A.scale(value,.75));
 const increment=(s,d,p)=>B.eq(p,1)?q(d):q(F.powerIncrement(s,d,p));
 function segment(start,exponent,attenuation,coefficient,natural=false){
  // Preserve the pre-existing operation order for every original ability.
  if(natural||B.lte(exponent,1.15)){const e=B.BN(exponent).toNumber(),p=natural?attenuation+1:2/e+attenuation,r=natural?p:1/e+attenuation;
   const a=A.scale(coefficient,natural?1/(2*p):.5/e/p),b=A.scale(coefficient,natural?1/(2*p):.75/e/r);
   return {start:q(start),p,r,a,b,cost:d=>A.add(product([a,increment(start,d,p)]),product([b,increment(start,d,r)])),slope:v=>A.add(p>=1?product([A.scale(a,p),power(v,p-1)]):product([A.scale(a,p)],[power(v,1-p)]),r>=1?product([A.scale(b,r),power(v,r-1)]):product([A.scale(b,r)],[power(v,1-r)]))};
  }
  const p=natural?B.BN(attenuation+1):B.add(B.div(2,exponent),attenuation), r=natural?p:B.add(B.div(1,exponent),attenuation);
  const a=A.scale(coefficient,natural?B.div(.5,p):B.div(.5,B.add(2,B.mul(exponent,attenuation)))),b=A.scale(coefficient,natural?B.div(.5,p):B.div(.75,B.add(1,B.mul(exponent,attenuation))));
  const derivative=(v,c,e)=>B.gte(e,1)?product([A.scale(c,e),power(v,B.sub(e,1))]):product([A.scale(c,e)],[power(v,B.sub(1,e))]);
  return {start:q(start),p,r,a,b,cost:d=>A.add(product([a,increment(start,d,p)]),product([b,increment(start,d,r)])),
   slope:v=>A.add(derivative(v,a,p),derivative(v,b,r))};
 }
 function previous(value){const v=A.project(value),buffer=new DataView(new ArrayBuffer(8));buffer.setFloat64(0,v.mag);buffer.setBigUint64(0,buffer.getBigUint64(0)+(v.mag>0?-1n:1n));return q(B.Decimal.fromComponents(v.sign,v.layer,buffer.getFloat64(0)));}
 function publish(value){let out=q(A.project(value));if(A.compare(out,value)>0)out=previous(value);if(!positive(out)&&positive(value))throw Object.assign(Error('Positive martial gain has no confirmed representation'),{code:'amount-formula-unresolved'});return out;}
 function* findAffordableGain(s,budget,high){
  const cap=yield ()=>A.project(high);
  if(cap.mag===0)return zero();
  const bits=new DataView(new ArrayBuffer(8));
  const signBit=1n<<63n;
  // Represent signed binary64 magnitudes by a single ordered integer index.
  bits.setFloat64(0,Number.MAX_VALUE);
  const zeroIndex=bits.getBigUint64(0);
  bits.setFloat64(0,Math.abs(cap.mag));
  const magnitude=bits.getBigUint64(0);
  let upper=zeroIndex+(cap.mag<0?-magnitude:magnitude);
  let stride=1n,lower,gain;
  const at=index=>{
   const signed=index-zeroIndex;
   bits.setBigUint64(0,signed<0?signBit-signed:signed);
   return q(B.Decimal.fromComponents(1,cap.layer,bits.getFloat64(0)));
  };
  const affordable=probe=>A.compare(probe,high)<=0&&A.compare(s.cost(probe),budget)<=0;
  // Large magnitudes can have a grid too coarse for quantity-space halving.
  // Bracket using representable magnitudes, then check the original cost at
  // each probe before accepting any gain.
  const floor=cap.layer===0?zeroIndex:0n;
  for(;;stride*=2n){
   const index=upper-floor>stride?upper-stride:floor;
   const probe=yield ()=>at(index);
   if(yield ()=>affordable(probe)){lower=index;gain=probe;break;}
   if(index===floor)return zero();
   upper=index;
  }
  while(upper-lower>1n){
   const index=(lower+upper)/2n,probe=yield ()=>at(index);
   if(yield ()=>affordable(probe)){lower=index;gain=probe;}
   else upper=index;
  }
  return gain;
 }
 function solve(s,budget,limit=null){return C.task('martial-root|'+JSON.stringify([s.start,s.p,s.r,s.a,s.b,budget,limit]),function*(){
  // Inverse each positive monomial separately. Concave powers need the shifted
  // inverse; the old unshifted bound/tangent is valid only for convex powers.
  const upper=(c,p)=>B.gte(p,1)||!positive(s.start)?power(product([budget],[c]),typeof p==='number'?1/p:B.div(1,p)):product([s.start,q(F.powerOnePlusMinusOne(product([budget],[c,power(s.start,p)]),B.div(1,p)))]);
  let high=yield ()=>min(upper(s.a,s.p),upper(s.b,s.r));
  if(B.gte(s.p,1)&&B.gte(s.r,1)){const tangent=yield ()=>s.slope(s.start);if(yield ()=>positive(tangent))high=yield ()=>min(high,product([budget],[tangent]));}if(limit)high=yield ()=>min(high,limit);
  let low=zero();for(let i=0;i<80;i++){
   const cost=yield ()=>s.cost(high);if(yield ()=>A.compare(cost,budget)<=0)return yield ()=>publish(high);
   // A small gain can be representable even when adding it leaves the
   // stock's Decimal coordinate unchanged. For a convex segment the
   // tangent already bounds the root. Test adjacent gain coordinates
   // against the full cost without forming a derivative at stock + gain.
   if(i===0 && B.gte(s.p,1) && B.gte(s.r,1)){
    const start=A.project(s.start),cap=A.project(high);
    if(start.layer===1 && start.mag>0 && B.eq(B.add(start,cap),start)){
     const gain=yield* findAffordableGain(s,budget,high);
     if(positive(gain))return gain;
    }
   }
   const slope=yield ()=>s.slope(A.add(s.start,high)),step=yield ()=>product([A.subtract(cost,budget)],[slope]);
   let next=yield ()=>A.compare(high,step)>=0?A.subtract(high,step):zero();
   // The root is published at Decimal precision. An exact Newton correction
   // below that coordinate must step to its predecessor instead of repeating
   // the same represented high point with increasingly long invisible tails.
   next=yield ()=>{let value=positive(next)?publish(next):next;return B.eq(A.project(value),A.project(high))?previous(high):value;};
   if(yield ()=>A.compare(next,low)<=0||A.compare(next,high)>=0)next=yield ()=>publish(A.scale(A.add(low,high),.5));
   if(yield ()=>A.compare(next,low)<=0||A.compare(next,high)>=0){const below=yield ()=>previous(high);if(yield ()=>A.compare(below,low)<=0)return yield ()=>publish(low);const price=yield ()=>s.cost(below);if(yield ()=>A.compare(price,budget)<=0)return yield ()=>publish(below);high=below;continue;}
   const price=yield ()=>s.cost(next);if(yield ()=>A.compare(price,budget)<=0)low=next;else high=next;
   if(yield ()=>B.eq(A.project(low),A.project(high))){const out=yield ()=>publish(low);if(yield ()=>positive(out))return out;}
  }
  if(yield ()=>!positive(low)&&positive(budget)){
   low=yield* findAffordableGain(s,budget,high);
   if(yield ()=>!positive(low))throw Object.assign(Error('Martial root did not certify a positive increment'),{code:'amount-formula-unresolved'});
  }
  return yield ()=>publish(low);
 });}
 function absoluteInvestment(key,value){const c=config.balance.absolute[key],threshold=q(c.threshold);if(A.compare(value,threshold)<=0)return potential(value);
  return A.add(potential(threshold),segment(threshold,1,c.power,q(B.pow(c.threshold,-c.power))).cost(A.subtract(value,threshold)));
 }
 function thresholds(s,key){const absolute=config.balance.absolute[key],relative=config.balance.relative[key],rows=[{value:q(absolute.threshold),power:absolute.power*M().attenuationFactor(s)}];
  if(relative)rows.push({value:A.add(relative.floor,A.scale(absoluteInvestment(relative.support,supportStock(s,relative.support)),relative.factor)),power:relative.power*M().attenuationFactor(s)});return rows.sort((a,b)=>A.compare(a.value,b.value));
 }
 function inverseStock(current,exponent){
  const inverse=B.div(1,exponent);
  return inverse.layer>0?q(F.powerWithExponent(current,inverse)):power(current,inverse);
 }
 function unattenuated(current,investment,exponent){
  if(!positive(investment))return zero();const unpowered=inverseStock(current,exponent),anchor=A.add(unpowered,1.5),scaled=A.scale(investment,4),root=power(A.add(power(anchor,2),scaled),.5);
  // At tower precision the radical and numerator can occupy the same
  // coordinate. Use the equivalent difference only when its operands are
  // well separated; otherwise keep the stock-dominated rationalized form.
  const delta=B.eq(A.project(root),A.project(scaled))&&B.gt(A.project(root),B.mul(A.project(anchor),2))
   ? A.subtract(root,anchor) : product([scaled],[A.add(root,anchor)]);
  if(B.eq(exponent,1))return delta;
  return increment(unpowered,delta,exponent);
 }
 function balanced(s,key,current,investment,exponent,preparedRows=null){const rows=preparedRows||thresholds(s,key);
  return C.task('martial-balanced|'+JSON.stringify([rows,current,investment,exponent]),function*(){
   let legacy;
   if(yield ()=>A.compare(current,rows[0].value)<0){legacy=yield ()=>unattenuated(current,investment,exponent);if(yield ()=>A.compare(A.add(current,legacy),rows[0].value)<=0)return legacy;}
   let value=q(current),remaining=q(investment),gained=zero(),attenuation=0,coefficient=q(1);const e=B.BN(exponent);
   for(const t of rows){if(yield ()=>A.compare(value,t.value)<0){const delta=yield ()=>A.subtract(t.value,value),part=yield ()=>segment(value,e,attenuation,coefficient),cost=yield ()=>part.cost(delta);
     if(yield ()=>A.compare(remaining,cost)<0){if(!attenuation)return legacy;const gain=yield ()=>solve(part,remaining,delta);return yield ()=>A.add(gained,gain);}
     const next=yield ()=>({remaining:A.subtract(remaining,cost),gained:A.add(gained,delta)});remaining=next.remaining;gained=next.gained;value=t.value;
    }attenuation+=t.power;coefficient=yield ()=>product([coefficient],[power(t.value,t.power)]);
   }
   if(yield ()=>!positive(remaining))return gained;const gain=yield ()=>solve(segment(value,e,attenuation,coefficient),remaining);return yield ()=>A.add(gained,gain);
  });
 }
 const stateIds=new WeakMap();let nextStateId=0;
 const supportStock = (s,key) => key === "heart" && M().heartDisabled(s) ? zero() : stock(s,key);
 function emptyPreview(key,reason='当前未选择武道'){const result={key,gain:B.ZERO,gainQuantity:zero(),costs:{},costQuantities:{},allowed:false,reason,efficiency:B.ONE,heartExponent:B.ONE};result.consumed=result.costs;return result;}
 function preview(s,key){if(!M().active(s)||!M().resourceKeys.includes(key))return emptyPreview(key);return C.withWork(()=>{if(!stateIds.has(s))stateIds.set(s,++nextStateId);const signature=stateIds.get(s)+'|'+JSON.stringify(W.Core.State.toSerializable(s));
  return C.task('martial-preview|'+key+'|'+signature,()=>previewSteps(s,key));
 });}
 function* previewSteps(s,key){
  const m=M(),initial=()=>{const result=emptyPreview(key);
   if(!m.active(s)||!m.resourceKeys.includes(key))return {result};
   const free=m.freeConversion(s,key), inputs=free ? {} : result.costQuantities;
   let input=zero();
   if(['qi','body'].includes(key)){const k=key==='qi'?'joules':'power';inputs[k]=core(s,k);input=A.divide(inputs[k],key==='qi'?10000:1000);}
   else if(key==='heart'){for(const k of ['qi','body']){const value=stock(s,k);inputs[k]= !free && m.harmony(s)?A.subtract(value,min(value,supportStock(s,'heart'))):value;}input=A.divide(min(inputs.qi,inputs.body),5);}
   else {for(const k of ['qi','body','heart'])inputs[k]=stock(s,k);input=min(A.divide(inputs.qi,10),min(A.divide(inputs.body,10),inputs.heart));}
   const exponent=['qi','body'].includes(key)?m.conversionExponent(s):key==='soul'?m.soulExponent(s):B.ONE,efficiency=m.efficiency(s,key),investment=A.multiply(input,efficiency),current=stock(s,key);
   return {result,input,exponent,efficiency,investment,current};
  };
  const prepared=yield initial,{result,input,exponent,efficiency,investment,current}=prepared;if(input===undefined)return result;
  result.efficiency=efficiency;result.heartExponent=exponent;result.investmentQuantity=investment;result.investment=yield ()=>A.project(investment);result.potentialQuantity=yield ()=>A.add(potential(inverseStock(current,exponent)),investment);result.potential=yield ()=>A.project(result.potentialQuantity);
  result.gainQuantity=(yield ()=>positive(input))?yield ()=>{
   const proof=key==='soul'&&A.project(current).layer>=3?integralInputs(s,key,investment,1,1):null;
   return coarseGainCell(current,exponent,proof,1)??balanced(s,key,current,investment,exponent);
  }:zero();return yield ()=>{result.gainQuantity=m.powerGain(result.gainQuantity,m.gainExponent(s,key));result.gainQuantity=W.Core.Penalties.cultivationGain(s,result.gainQuantity);result.gainQuantity=W.Core.Penalties.settleGoogolGain(key,current,result.gainQuantity,s);result.gain=A.project(result.gainQuantity);result.costs=Object.fromEntries(Object.entries(result.costQuantities).map(([k,v])=>[k,A.project(v)]));result.consumed=result.costs;
  result.allowed=positive(input)&&positive(result.gainQuantity);result.reason=result.allowed?'':'投入不足或没有可表示的收益';result.heartRewards={qi:B.ZERO,body:B.ZERO};return result;};
 }
 function naturalGain(profile,seconds,{frozen=false}={}){
  if(!profile||!profile.kinds||!positive(seconds))return zero();const full=profile.quantities||profile;
  if(frozen)return A.multiply(full.rate??A.divide(full.base,naturalAttenuation(full.current,full.thresholds)),seconds);
  let budget=A.multiply(full.base,seconds),value=q(full.current),gained=zero(),attenuation=0,coefficient=q(1);
  for(const t of full.thresholds){if(A.compare(value,t.value)<0){const delta=A.subtract(t.value,value),part=segment(value,1,attenuation,coefficient,true),cost=part.cost(delta);
    if(A.compare(budget,cost)<0)return A.add(gained,attenuation?solve(part,budget,delta):min(delta,budget));budget=A.subtract(budget,cost);gained=A.add(gained,delta);value=q(t.value);
   }attenuation+=t.power;coefficient=product([coefficient],[power(t.value,t.power)]);
  }
  return positive(budget)?A.add(gained,solve(segment(value,1,attenuation,coefficient,true),budget)):gained;
 }
 function naturalAttenuation(current,rows){
  let attenuation=q(1);
  for(const t of rows)if(A.compare(current,t.value)>0)attenuation=product([attenuation,power(product([current],[t.value]),t.power)]);
  return attenuation;
 }
 function capture(s){const m=M(),kinds=m.level(s,'changSheng')?m.innerCount(s):0;if(!kinds)return {kinds:0,base:B.ZERO,rate:B.ZERO,current:B.ZERO,thresholds:[]};
  const base=W.Core.Penalties.cultivationGain(s,A.scale(m.acquisitionMultiplier(s,'qi'),kinds*kinds)),current=stock(s,'qi'),rows=thresholds(s,'qi');
  const rate=product([base],[naturalAttenuation(current,rows)]);return {emperor:m.emperorActive(s),kinds,base:A.project(base),rate:A.project(rate),current:A.project(current),thresholds:rows.map(t=>({...t,value:A.project(t.value)})),quantities:{base,rate,current,thresholds:rows}};
 }
 function heartRewards(s,n,spent){const rewards={qi:zero(),body:zero()},m=M();if(!m.active(s)||!positive(spent??0))return rewards;const candidate={...s,cultivation:{...s.cultivation,systems:{...s.cultivation.systems,martial:n}}};
  for(const [key,ability]of [['qi','tianMo'],['body','ciHang']])if(m.level(candidate,ability)){const base=W.Core.Penalties.cultivationGain(s,A.multiply(A.scale(spent,10),m.acquisitionMultiplier(candidate,key)));rewards[key]=m.changShengGain({emperor:m.emperorActive(s),kinds:1,base,current:stock(candidate,key),thresholds:thresholds(candidate,key)},1,{resource:key,state:candidate});}return rewards;
 }

 // At a coarse tower coordinate several distinct powers of the same stock can
 // round to one Decimal. Compare the integrated cost before projecting those
 // powers. All exponents below are logarithms in units of log10(anchor).
 function integralInputs(s,key,source,power,multiplier){
  const absolute=config.balance.absolute[key],relative=config.balance.relative[key],supportKey=relative?.support;
  return {source,power,multiplier,absolute,relative,support:supportKey?supportStock(s,supportKey):null,
   supportPower:supportKey?config.balance.absolute[supportKey].power:0,attenuation:M().attenuationFactor(s)};
 }
 function coarseGainCell(current,exponent,inputs,seconds,instantaneous=false,natural=false){
  if(!inputs||!positive(seconds))return null;
  const anchor=A.project(current);
  if(anchor.layer<3||anchor.mag<=0)return null;
  const unit=anchor.log10(),guard=.0001,span=64;
  function logStock(value){
   // Resource, source, and support stocks enter as complete amounts. Only use
   // the scalar logarithm after enclosing the entire quantity around its atom.
   if(A.compare(value,1)<0)return null;
   if(A.compare(value,'1e1000')<=0)return 0;
   const atom=A.project(value);
   if(A.compare(value,A.scale(atom,'1e-1000'))<0||A.compare(value,A.scale(atom,'1e1000'))>0)return null;
   const log=atom.log10();
   if(A.compare(log,A.scale(unit,guard))<0)return 0;
   const estimate=A.project(A.divide(log,unit)).toNumber();
   if(!(estimate>=guard&&estimate<=span))return null;
   if(A.compare(log,A.scale(unit,estimate-guard))<0||A.compare(log,A.scale(unit,estimate+guard))>0)return null;
   return estimate;
  }
  const {source,power:sourcePower,multiplier,absolute,relative,support,supportPower,attenuation}=inputs;
  const scale=A.multiply(multiplier,seconds);
  if(A.compare(scale,'1e-100')<0||A.compare(scale,'1e100')>0)return null;
  let sourceLog;
  if(natural && positive(source) && A.compare(source,1)<0){
   // Bound a small credit around its own atom before taking the reciprocal.
   // An exact reciprocal product can have a different ledger basis than that atom.
   const atom=A.project(source);
   if(A.compare(source,A.scale(atom,'1e-1000'))<0||A.compare(source,A.scale(atom,'1e1000'))>0)return null;
   const magnitude=logStock(q(atom.recip()));
   sourceLog=magnitude===null?null:-magnitude;
  }else sourceLog=logStock(source);
  const stockLog=logStock(current),exponentLog=logStock(exponent);
  if(stockLog===null||sourceLog===null||exponentLog===null||exponentLog>guard)return null;
  const budget=sourcePower*sourceLog, k=natural?1:B.div(2,exponent).toNumber();
  // For the configured support potential, the funded threshold is within a
  // constant factor (less than 10^20) of max(1,support)^(2+supportPower).
  let thresholdLog=0;
  if(relative){
   const supportLog=logStock(max(1,support));if(supportLog===null)return null;
   thresholdLog=(2+supportPower)*supportLog;
  }
  // Logarithm of the stock derivative, excluding constants and 1/exponent.
  // At stock >= 1 the second power contributes at most 1.5 times the first.
  function logSlope(v){
   return (k-1)*v+absolute.power*attenuation*v+
    (relative?relative.power*attenuation*Math.max(0,v-thresholdLog):0);
  }
  const tolerance=.01;
  if(instantaneous){
   // Frozen income uses the derivative at the starting stock. For layer >=3
   // and m>=16, either midpoint in m lies at least 2^-50 away. The derivative
   // of log10(log10(X)) with respect to m is >= ln(10)*10^15 throughout
   // that neighborhood. Thus either midpoint changes log10(log10(X)) by
   // more than log10(64). All X^u with 1/64 < |u| < 64 round to X or 1/X.
   if(anchor.mag<16)return null;
   const rateLog=budget-logSlope(stockLog);
   if(rateLog>1/span+tolerance&&rateLog<span-tolerance)return q(anchor);
   if(rateLog< -1/span-tolerance&&rateLog> -span+tolerance)return q(anchor.recip());
   return null;
  }
  function costOrder(u){
   const v=Math.max(stockLog,u);
   // Integrate over d=X^u, with V=max(start,d). On the last half of
   // the interval the stock lies in [V/2,2V]. Its first derivative
   // term gives a lower bound proportional to d*V^(2/e-1)/e. For
   // the upper bound integrate t^(2/e-1) over the whole interval:
   // its integral is <= max(4,e)*d*V^(2/e-1), and t>=1 bounds
   // the second derivative term by 1.5 times the first. Each active
   // threshold adds max(0,log_X(V/T))*power to either bound.
   const price=u+logSlope(v);
   // 0.01 encloses the 0.0001 log probes, the log_X(e) factor, the
   // configured constants, and binary64 arithmetic for |u|,v <=64.
   return price<budget-tolerance?-1:price>budget+tolerance?1:0;
  }
  const predecessor=previous(current);
  // Use the actual successor even when the binary64 spacing changes at
  // an exact power of two. Both gap proofs use complete scaled logs.
  const bits=new DataView(new ArrayBuffer(8));bits.setFloat64(0,anchor.mag);
  bits.setBigUint64(0,bits.getBigUint64(0)+1n);
  const successor=B.Decimal.fromComponents(1,anchor.layer,bits.getFloat64(0));
  if(A.compare(A.scale(A.project(predecessor).log10(),span),unit)>=0||
     A.compare(successor.log10(),A.scale(unit,span))<=0)return null;
  const reciprocal=q(anchor.recip());
  for(const [lo,hi,value] of [[-span,-1,previous(reciprocal)],[-1,-1/span,reciprocal],
                               [1/span,1,predecessor],[1,span,q(anchor)]]){
   if(costOrder(lo)<0&&costOrder(hi)>0)return value;
  }
  return null;
 }
 // Natural awards have unit marginal cost before the same stock penalties.
 // At tower coordinates certify the funded cell before projecting any stock powers.
 function naturalAward(s,key,base,frozen){
  const current=stock(s,key);
  if(A.project(current).layer>=3){
   const inputs=integralInputs(s,key,base,1,q(1));
   const cell=coarseGainCell(current,B.ONE,inputs,1,frozen,true);
   if(cell!==null)return cell;
  }
  return naturalGain({kinds:1,base,current,thresholds:thresholds(s,key)},1,{frozen});
 }
 function capturePassive(s){
  const m=M(),owned={mindPlanet:m.level(s,'mindPlanet'),innerWorld:m.level(s,'innerWorld')};if(!m.active(s)||(!owned.mindPlanet&&!owned.innerWorld))return {};
  const inputs={};if(owned.mindPlanet){const base=A.scale(power(A.add(1,supportStock(s,'heart')),.5),2*owned.mindPlanet);inputs.qi=base;inputs.body=base;}
  if(owned.innerWorld){const least=min(stock(s,'qi'),stock(s,'body'));inputs.heart=A.scale(least,.5);inputs.soul=A.scale(least,.05);}
  const result={};for(const [key,input]of Object.entries(inputs)){
   const acquisition=m.acquisitionMultiplier(s,key),base=W.Core.Penalties.cultivationGain(s,A.multiply(input,acquisition)),current=stock(s,key),exponent=['qi','body'].includes(key)?m.conversionExponent(s):key==='soul'?m.soulExponent(s):B.ONE,rows=thresholds(s,key);
   let integralInput;
   if(A.project(current).layer>=3 && W.Core.Penalties.cultivationGainExponent(s)===1){
    const mind=key==='qi'||key==='body';
    const source=mind?A.add(1,supportStock(s,'heart')):min(stock(s,'qi'),stock(s,'body'));
    const factor=mind?2*owned.mindPlanet:key==='heart'?.5:.05;
    integralInput=integralInputs(s,key,source,mind?.5:1,A.scale(acquisition,factor));
   }
   let rate=coarseGainCell(current,exponent,integralInput,1,true);
   if(rate===null){
    let attenuation=0,coefficient=q(1);
    for(const t of rows)if(A.compare(current,t.value)>0){attenuation+=t.power;coefficient=product([coefficient],[power(t.value,t.power)]);}
    rate=!positive(current)&&B.gt(exponent,1)?zero():product([base],[segment(current,exponent,attenuation,coefficient).slope(current)]);
   }
   const gainExponent=m.gainExponent(s,key);
   rate=m.powerGain(rate,gainExponent);
   rate=W.Core.Penalties.settleGoogolGain(key,current,rate,s,{frozen:true});
   result[key]={gainExponent,base,current,exponent,thresholds:rows,rate,integralInput};
  }return result;
 }
 function passiveGains(profile,seconds,{frozen=false,state=W.Core.Runtime.getState()}={}){
  const result={};for(const key of M().resourceKeys){const p=profile?.[key];result[key]=!p?zero():frozen?A.multiply(p.rate,seconds):(coarseGainCell(p.current,p.exponent,p.integralInput,seconds)??balanced(null,key,p.current,A.multiply(p.base,seconds),p.exponent,p.thresholds));
   if(!frozen&&p&&B.gt(seconds,0)){
    if(p.gainExponent && p.gainExponent!==1)result[key]=A.multiply(M().powerGain(A.divide(result[key],seconds),p.gainExponent),seconds);
    result[key]=W.Core.Penalties.settleGoogolGain(key,p.current,result[key],state);
   }
  }return result;
 }
 W.Cultivation.MartialAmount=Object.freeze({capturePassive,passiveGains,stock,core,potential,thresholds,emptyPreview,preview,naturalAward,naturalGain,capture,heartRewards});
}(window.WIS));
