(function defineMartialAmounts(W){
 'use strict';
 const A=W.Core.Amount,B=W.Core.BigNum,F=W.Core.AmountFormulas,C=W.Core.CertifiedRankMath,config=W.Cultivation.MartialConfig;
 if(!A||!F)throw Object.assign(Error('MartialAmount requires full quantities and formula proofs'),{code:'amount-dependency'});
 const M=()=>W.Cultivation.Martial,q=A.from,zero=()=>q(0),min=(a,b)=>A.compare(a,b)<=0?q(a):q(b),max=(a,b)=>A.compare(a,b)>=0?q(a):q(b),positive=v=>A.compare(v,0)>0;
 const product=(n,d=[])=>q(F.productQuotient(n,d)),power=(v,p)=>B.eq(p,1)?q(v):q(F.power(v,p));
 const stock=(s,key)=>A.field(M().get(s).resources[key]),core=(s,key)=>W.Core.Resources.readExact('core.'+key,s);
 const potential=value=>A.add(A.scale(power(value,2),.25),A.scale(value,.75));
 const increment=(s,d,p)=>B.eq(p,1)?q(d):q(F.powerIncrement(s,d,p));
 // A suspended proof re-enters the current price thunk with the very same
 // trial quantity. Retain only the completed arithmetic of that price; each
 // segment belongs to one calculation and releases it when the trial finishes.
 function segmentCost(start,p,r,a,b,natural=false){
  let pending;
  const calculate=d=>{
   if(!C.isWorkActive()){
    const first=product([a,increment(start,d,p)]);
    const second=natural?first:product([b,increment(start,d,r)]);
    return A.add(first,second);
   }
   if(!pending || pending.delta!==d)pending={delta:d};
   if (pending.firstIncrement == null) pending.firstIncrement = increment(start,d,p);
   if (pending.firstTerm == null) pending.firstTerm = product([a,pending.firstIncrement]);
   if(!natural){
    if (pending.secondIncrement == null) pending.secondIncrement = increment(start,d,r);
    if (pending.secondTerm == null) pending.secondTerm = product([b,pending.secondIncrement]);
   }
   const result=A.add(pending.firstTerm,natural?pending.firstTerm:pending.secondTerm);
   pending=undefined;
   return result;
  };
  // The price depends only on this segment and the trial increment. A failed
  // outer inverse can still have completed several independently usable prices.
  const runtime=W.Core.Runtime,Budget=W.Core.RankBudget?.Budget,session=Budget?.activeSession();
  const exact=()=>runtime.isProjection()&&runtime.getMathPolicy()===runtime.MathPolicy.ONLINE_EXACT&&A.enabled()&&!B.coordinateArithmetic.active();
  if(!session||!exact()||typeof p!=='number'||typeof r!=='number')return calculate;
  const P=W.Core.AmountProducts,parameters=[start,a,b];
  const smallWords=value=>{
   if(!A.isCanonicalAmount(value))return null;
   const words=A.wordView(value);
   if(words.length>32||words.some(word=>word.length>1024))return null;
   const key=P.inputKey(words);
   return key!==null&&key.length<=2048?{words,key}:null;
  };
  const fixed=parameters.map(smallWords);
  if(fixed.some(v=>v===null))return calculate;
  const prefix=JSON.stringify([natural,p,r,...fixed.map(v=>v.key)])+'|';
  const memo=W.Core.RankExact.memo('martial-interval-prices');
  // Prepared signed products can share printed words with ordinary ledgers.
  const same=(words,prior)=>words===prior||!P.isPrepared(words)&&!P.isPrepared(prior)||P.samePreparedSum(words,prior);
  return delta=>{
   if(Budget.activeSession()!==session||!exact())return calculate(delta);
   const trial=smallWords(delta);if(!trial)return calculate(delta);
   const id=prefix+trial.key,entry=memo.get(id);
   if(entry?.session===session&&same(trial.words,entry.trial)&&fixed.every((v,i)=>same(v.words,entry.fixed[i].words)))return entry.price;
   const price=calculate(delta);
   if(memo.size>=64&&!memo.has(id))memo.delete(memo.keys().next().value);
   memo.set(id,{session,fixed,trial:trial.words,price});
   return price;
  };
 }
 function segment(start,exponent,attenuation,coefficient,natural=false){
  // Preserve the pre-existing operation order for every original ability.
  if(natural||B.lte(exponent,1.15)){const e=B.BN(exponent).toNumber(),p=natural?attenuation+1:2/e+attenuation,r=natural?p:1/e+attenuation;
   const a=A.scale(coefficient,natural?1/(2*p):.5/e/p),b=natural?a:A.scale(coefficient,.75/e/r);
   // The endpoints move, but each derivative coefficient is immutable
   // for the lifetime of this segment. Cache only completed products.
   let pa,rb;
   const slopeA=()=>pa||(pa=A.scale(a,p)),slopeB=()=>rb||(rb=A.scale(b,r));
   // Natural income has two identical terms. Keep the exact addition and its
   // residual handling, but evaluate their shared power and quotient only once.
   if(natural){
    return {natural:true,start:q(start),p,r,a,b,cost:segmentCost(start,p,r,a,b,true),slope:v=>{
     const term=product([slopeA(),power(v,p-1)]);
     return A.add(term,term);
    }};
   }
   return {start:q(start),p,r,a,b,cost:segmentCost(start,p,r,a,b),slope:v=>A.add(p>=1?product([slopeA(),power(v,p-1)]):product([slopeA()],[power(v,1-p)]),r>=1?product([slopeB(),power(v,r-1)]):product([slopeB()],[power(v,1-r)]))};
  }
  const p=natural?B.BN(attenuation+1):B.add(B.div(2,exponent),attenuation), r=natural?p:B.add(B.div(1,exponent),attenuation);
  const a=A.multiply(coefficient,natural?B.div(.5,p):B.div(.5,B.add(2,B.mul(exponent,attenuation)))),b=A.multiply(coefficient,natural?B.div(.5,p):B.div(.75,B.add(1,B.mul(exponent,attenuation))));
  const derivative=(v,c,e)=>B.gte(e,1)?product([A.multiply(c,e),power(v,B.sub(e,1))]):product([A.multiply(c,e)],[power(v,B.sub(1,e))]);
  return {start:q(start),p,r,a,b,cost:segmentCost(start,p,r,a,b),
   slope:v=>A.add(derivative(v,a,p),derivative(v,b,r))};
 }
 function previous(value){const v=A.project(value),buffer=new DataView(new ArrayBuffer(8));buffer.setFloat64(0,v.mag);buffer.setBigUint64(0,buffer.getBigUint64(0)+(v.mag>0?-1n:1n));return q(B.Decimal.fromComponents(v.sign,v.layer,buffer.getFloat64(0)));}
 function publish(value){let out=q(A.project(value));if(A.compare(out,value)>0)out=previous(value);if(!positive(out)&&positive(value))throw Object.assign(Error('Positive martial gain has no confirmed representation'),{code:'amount-formula-unresolved'});return out;}
 const optionalPrecisionCodes=new Set(['amount-unresolved','amount-formula-unresolved','amount-boundary-unresolved',
  'amount-budget-unresolved','amount-integer-unresolved','amount-compaction-unresolved','rank-cost-unresolved',
  'rank-unresolved','signed-interval','ledger-capacity']);
 function* findAffordableGain(s,budget,high,tinyOnly=false){
  const cap=yield ()=>A.project(high);
  if(cap.mag===0)return zero();
  const bits=new DataView(new ArrayBuffer(8));
  const signBit=1n<<63n;
  // Represent signed binary64 magnitudes by a single ordered integer index.
  bits.setFloat64(0,Number.MAX_VALUE);
  const zeroIndex=bits.getBigUint64(0);
  const indexOf=mag=>{
   bits.setFloat64(0,Math.abs(mag));
   const magnitude=bits.getBigUint64(0);
   return zeroIndex+(mag<0?-magnitude:magnitude);
  };
  let upper=indexOf(cap.mag),stride=1n,lower,gain;
  const at=(index,layer=cap.layer)=>{
   const signed=index-zeroIndex;
   bits.setBigUint64(0,signed<0?signBit-signed:signed);
   return q(B.Decimal.fromComponents(1,layer,bits.getFloat64(0)));
  };
  const affordable=probe=>A.compare(probe,high)<=0&&A.compare(s.cost(probe),budget)<=0;
  // Large magnitudes can have a grid too coarse for quantity-space halving.
  // Bracket using representable magnitudes, then check the original cost at
  // each probe before accepting any gain.
  const floor=cap.layer===0?zeroIndex:0n;
  function* bisect(lower,upper,gain,layer=cap.layer){
   while(upper-lower>1n){
    const index=(lower+upper)/2n,probe=yield ()=>at(index,layer);
    if(yield ()=>affordable(probe)){lower=index;gain=probe;}
    else upper=index;
   }
   return gain;
  }
  // The tangent only chooses a trial coordinate. A funded price and an
  // unfunded price must bracket the root on the same canonical grid.
  function* nearTangent(crossLayer){
   try{
    const tangent=yield ()=>positive(s.start)?s.slope(s.start):zero();
    if(yield ()=>!positive(tangent))return null;
    const seed=yield ()=>A.project(product([budget],[tangent]));
    if(seed.sign<=0)return null;
    if(tinyOnly&&(seed.layer!==1||seed.mag>=-325))return null;
    // A normal upper bound can be many layers above a tiny positive root.
    // Only enter the negative-magnitude grid once the normal search found zero.
    // Layer 1 also represents positive roots below Number.MIN_VALUE.
    if(crossLayer ? (seed.layer!==1&&seed.layer!==2)||seed.mag>=0 : seed.layer!==cap.layer)return null;
    const center=indexOf(seed.mag),minimum=crossLayer?0n:floor,maximum=crossLayer?zeroIndex:upper;
    if(center<=minimum||center>=maximum)return null;
    const first=yield ()=>at(center,seed.layer);
    if(crossLayer&&(yield ()=>A.compare(first,high)>=0))return null;
    const funded=yield ()=>affordable(first);
    let last=center,lastGain=first;
    const direction=funded?1n:-1n,span=crossLayer?256n:16n;
    for(let distance=1n;distance<=span;distance*=2n){
     const index=center+direction*distance;
     if(index<=minimum||index>=maximum)break;
     const probe=yield ()=>at(index,seed.layer);
     if(yield ()=>A.project(probe).layer!==seed.layer)break;
     if(crossLayer&&(yield ()=>A.compare(probe,high)>=0))break;
     const fits=yield ()=>affordable(probe);
     if(funded!==fits)return funded?yield* bisect(last,index,lastGain,seed.layer):yield* bisect(index,last,probe,seed.layer);
     last=index;lastGain=probe;
    }
   }catch(error){if(!optionalPrecisionCodes.has(error?.code))throw error;}
   return null;
  }
  // Mixed convex/concave prices have no global tangent bound. Accept
  // only a bracket with both adjacent prices checked on the tiny grid.
  if(tinyOnly)return yield* nearTangent(true);
  if(cap.layer>=2){
   const near=yield* nearTangent(false);
   if(near)return near;
  }
  for(;;stride*=2n){
   const index=upper-floor>stride?upper-stride:floor;
   const probe=yield ()=>at(index);
   if(yield ()=>affordable(probe)){lower=index;gain=probe;break;}
   if(index===floor)return zero();
   upper=index;
  }
  const result=yield* bisect(lower,upper,gain);
  if(cap.layer===0 && (yield ()=>!positive(result))){
   const tiny=yield* nearTangent(true);
   if(tiny)return tiny;
  }
  return result;
 }
 // A scalar Newton correction cannot sit between adjacent canonical Decimal
 // coordinates. If H > 2*previous(H), both H minus any smaller correction
 // and H/2 lie above previous(H). With low=0, publish/halfway fallback can
 // therefore only try previous(H). Prove this for the remaining steps, on
 // the original regular positive layer, before replacing their price checks.
 function* coarseNewtonEnd(high,count){
  const start=yield ()=>A.project(high);
  if(start.layer!==2 || start.mag<=0 || (yield ()=>high.tail.length!==0))return null;
  const view=new DataView(new ArrayBuffer(8));
  view.setFloat64(0,start.mag);
  const endIndex=view.getBigUint64(0)-BigInt(count);
  if(endIndex<=0n)return null;
  function at(index){
   view.setBigUint64(0,index);
   const mag=view.getFloat64(0),value=B.Decimal.fromComponents(1,2,mag);
   return value.layer===2 && value.mag===mag?q(value):null;
  }
  const end=yield ()=>at(endIndex),next=yield ()=>at(endIndex+1n);
  if(!end || !next)return null;
  // The ledger reads String(mag). These shortest round-trip decimals can
  // have uneven gaps across adjacent binary64 values. Normal positive layer
  // two has mag > 15, so at most 17 significant digits put all coordinates
  // on a 1e-15 grid. Each positive gap d therefore has log10(value ratio)
  // = 10^mag * (10^d - 1) > 1e15 * ln(10) * 1e-15 > log10(2).
  // Check the actual endpoint pair with the same complete-quantity arithmetic.
  return (yield ()=>A.compare(next,A.scale(end,2))>0)?end:null;
 }
 // A natural segment has one monomial written as two identical half terms.
 // Its original first bound is (budget / a)^(1/p), where a is the HALF
 // coefficient. Keep that bound: even an affordable analytic root need not
 // be the coordinate published by the bounded Newton procedure.
 function naturalUpperBound(s,budget){
  const atom=value=>value.tail.length===0 && A.wordView(value).length===1;
  if(!atom(budget)||!atom(s.a)||!Number.isFinite(s.p)||s.p<1)return null;
  // For complete positive atoms these are precisely the unbounded scalar
  // operations of AmountFormulas.productQuotient and .power. Round-trip the
  // quotient through Amount just as the original product wrapper does.
  const divisor=A.project(s.a);
  if(divisor.sign<=0)return null;
  const ratio=q(B.div(B.mul(B.ONE,A.project(budget)),divisor)),exponent=1/s.p;
  if(exponent===1)return ratio;
  if(!atom(ratio))return power(ratio,exponent);
  return q(B.pow(B.div(A.project(ratio),B.ONE),exponent));
 }
 function solve(s,budget,limit=null){return C.task('martial-root|'+JSON.stringify([s.start,s.p,s.r,s.a,s.b,budget,limit]),function*(){
  // Inverse each positive monomial separately. Concave powers need the shifted
  // inverse; the old unshifted bound/tangent is valid only for convex powers.
  const upper=(c,p)=>B.gte(p,1)||!positive(s.start)?power(product([budget],[c]),typeof p==='number'?1/p:B.div(1,p)):product([s.start,q(F.powerOnePlusMinusOne(product([budget],[c,power(s.start,p)]),B.div(1,p)))]);
  const upperA=yield ()=>s.natural?(naturalUpperBound(s,budget)??upper(s.a,s.p)):upper(s.a,s.p);
  let high=upperA;
  if(!s.natural){const upperB=yield ()=>upper(s.b,s.r);high=yield ()=>min(upperA,upperB);}
  if(B.gte(s.p,1)&&B.gte(s.r,1)){const tangent=yield ()=>s.slope(s.start);if(yield ()=>positive(tangent))high=yield ()=>min(high,product([budget],[tangent]));}if(limit)high=yield ()=>min(high,limit);
  let low=zero(),cost=yield ()=>s.cost(high);
  if(yield ()=>A.compare(cost,budget)<=0)return yield ()=>publish(high);
  if(B.gte(s.p,1)&&B.lt(s.r,1)){
   try{
    const start=yield ()=>A.project(s.start),cap=yield ()=>A.project(high);
    if(start.layer===1&&start.mag>0&&cap.layer===1&&cap.mag>0&&B.eq(B.add(start,cap),start)){
     const tiny=yield* findAffordableGain(s,budget,high,true);
     if(tiny)return tiny;
    }
   }catch(error){if(!optionalPrecisionCodes.has(error?.code))throw error;}
  }
  // The upper endpoint stays over budget. Carry its verified price until it changes.
  let newtonCandidate;
  for(let i=0;i<80;i++){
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
   // The first attempt has established a canonical upper endpoint. Positive
   // low values have their own legacy publication rule and must stay on it.
   if(i===1 && newtonCandidate===undefined && (yield ()=>!positive(low))){
    try{
     const end=yield* coarseNewtonEnd(high,80-i);
     if(end){
      const endCost=yield ()=>s.cost(end);
      // Integrated segment costs increase. This one exact price proves every
      // skipped predecessor would still have left low at zero.
      if(yield ()=>A.compare(endCost,budget)>0){high=end;break;}
     }
    }catch(error){if(!optionalPrecisionCodes.has(error?.code))throw error;}
   }
   if(newtonCandidate===undefined){
    const slope=yield ()=>s.slope(A.add(s.start,high)),step=yield ()=>product([A.subtract(cost,budget)],[slope]);
    const next=yield ()=>A.compare(high,step)>=0?A.subtract(high,step):zero();
    // Corrections too small for the Decimal coordinate step to its predecessor.
    newtonCandidate=yield ()=>{const value=positive(next)?publish(next):next;return B.eq(A.project(value),A.project(high))?previous(high):value;};
   }
   let next=newtonCandidate;
   if(yield ()=>A.compare(next,low)<=0||A.compare(next,high)>=0)next=yield ()=>publish(A.scale(A.add(low,high),.5));
   if(yield ()=>A.compare(next,low)<=0||A.compare(next,high)>=0){const below=yield ()=>previous(high);if(yield ()=>A.compare(below,low)<=0)return yield ()=>publish(low);const price=yield ()=>s.cost(below);if(yield ()=>A.compare(price,budget)<=0)return yield ()=>publish(below);high=below;cost=price;newtonCandidate=undefined;continue;}
   const price=yield ()=>s.cost(next);if(yield ()=>A.compare(price,budget)<=0)low=next;else {high=next;cost=price;newtonCandidate=undefined;}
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
 // Match complete rules so a balance change that separates qi and body automatically
 // separates their preparation. The support stock and challenge belong to the frozen start.
 const incomeThresholdKeys = Object.fromEntries(Object.entries(config.balance.absolute).map(([key, absolute]) =>
   [key, 'martial.incomeThresholds|' + JSON.stringify([absolute, config.balance.relative[key]])]
 ));
 function incomeThresholds(s,key){
   const memo = W.Core.Effects.scopeMemo(s);
   if(!memo)return thresholds(s,key);
   const cacheKey = incomeThresholdKeys[key];
   if(!memo.has(cacheKey))memo.set(cacheKey,thresholds(s,key));
   // Each returned profile owns its rows, while Amount values are immutable.
   return memo.get(cacheKey).map(row=>({...row}));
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
 // The passive heart segment after its first attenuation has p=17/8 and
 // r=9/8. Keep the proof within small, directly readable input ledgers.
 function shortHeartLedger(value){
  const words=A.wordView(value);
  if(words.length>64)return false;
  return words.every(word=>{
   if(word.length>256)return false;
   // A scalar ratio may contain one tower monomial (ordinary dual-save tails).
   // Products, archives, general rational sums and larger coordinates keep the full quote.
   const atom=word.startsWith('@')||word.startsWith('-@')
    ? /^-?@ratio:1:\{"terms":\["([^"]+)"\],"denominator":"[1-9]\d{0,15}"\}$/.exec(word)?.[1] : word;
   if(!atom)return false;
   const tower=/^-?ee(-?\d+(?:\.\d+)?)(?:\*[1-9]\d{0,15})?$/.exec(atom);
   if(tower)return Math.abs(Number(tower[1]))<=200;
   const decimal=/^-?\d{1,240}(?:e(-?\d{1,11}))?(?:\*[1-9]\d{0,15})?$/.exec(atom);
   return !!decimal&&Math.abs(Number(decimal[1]||0))<=1e10;
  });
 }
 function heartThresholdUnreachable(part,delta,budget){
  if(part.p!==2.125||part.r!==1.125||B.coordinateArithmetic.active()||
      W.Core.Runtime.getMathPolicy()!==W.Core.Runtime.MathPolicy.ONLINE_EXACT)return false;
  const head=A.project(budget);
  if(head.sign!==1||!(head.layer===1&&head.mag>=100&&head.mag<=1e10 ||
                      head.layer===2&&head.mag>=20&&head.mag<=200))return false;
  if(![delta,part.start,budget,part.a,part.b].every(shortHeartLedger))return false;
  // For start>=0 and d>=X, the first increment is >=d^p>=X^2.
  // Both X and X^(3/2) lie below that lower bound, even after rounding:
  // on layer 1 the log gap to X^(3/2) is >=50, on layer 2 the
  // coordinate gap is log10(2/1.5)>0.12. Multiplication by >=1/16
  // costs at most log10(16) decades; the second term is nonnegative.
  const witness=q(B.Decimal.fromComponents(1,head.layer,Math.ceil(head.mag)));
  try{
   return A.compare(part.start,0)>=0&&A.compare(part.a,.0625)>=0&&A.compare(part.b,0)>=0&&
     A.compare(budget,witness)<0&&A.compare(delta,witness)>=0;
  }catch(error){
   if(optionalPrecisionCodes.has(error?.code))return false;
   throw error;
  }
 }
 // A sub-unit rate is unaffected by the human power bonus. Qi and body
 // receive no Dragonless multiplier. The remaining modifiers only reduce it.
 function canDeferPassive(key,p,seconds){
  if((key!=='qi'&&key!=='body')||seconds!==.1||(p.gainExponent!=null&&p.gainExponent!==1))return false;
  let stock;
  try{stock=A.project(p.current);}
  catch(error){if(optionalPrecisionCodes.has(error?.code))return false;throw error;}
  if(stock.layer!==1||stock.mag<100||stock.sign<=0)return false;
  const base=W.Core.Config.googolPenalty.resources[key];
  return B.gt(base,0)&&B.lte(base,1)&&(!p.humanGainRule||B.gte(p.humanGainRule.divisor,1));
 }
 function* belowOnePerSecond(part,remaining,gained,room){
  // Price 0.1 units with the original two terms, in a single band. A
  // strictly higher cost proves that a 0.1 s award is below 0.1 units.
  try{
   if(yield ()=>positive(gained)||(room&&A.compare(room,.1)<=0))return false;
   const price=yield ()=>part.cost(q(.1));
   return yield ()=>A.compare(price,remaining)>0;
  }catch(error){if(!optionalPrecisionCodes.has(error?.code))throw error;return false;}
 }
 function balanced(s,key,current,investment,exponent,preparedRows=null,defer=false){const rows=preparedRows||thresholds(s,key);
  return C.task((defer?'martial-bounded|':'martial-balanced|')+JSON.stringify([rows,current,investment,exponent]),function*(){
   let legacy;
   if(yield ()=>A.compare(current,rows[0].value)<0){legacy=yield ()=>unattenuated(current,investment,exponent);if(yield ()=>A.compare(A.add(current,legacy),rows[0].value)<=0)return legacy;}
   let value=q(current),remaining=q(investment),gained=zero(),attenuation=0,coefficient=q(1);const e=B.BN(exponent);
   for(const t of rows){if(yield ()=>A.compare(value,t.value)<0){const delta=yield ()=>A.subtract(t.value,value),part=yield ()=>segment(value,e,attenuation,coefficient);
     if(defer&&attenuation&&(yield* belowOnePerSecond(part,remaining,gained,delta)))return null;
     const cost=yield ()=>s===null&&key==='heart'&&heartThresholdUnreachable(part,delta,remaining)?null:part.cost(delta);
     if(yield ()=>cost===null||A.compare(remaining,cost)<0){if(!attenuation)return legacy;const gain=yield ()=>solve(part,remaining,delta);return yield ()=>A.add(gained,gain);}
     const next=yield ()=>({remaining:A.subtract(remaining,cost),gained:A.add(gained,delta)});remaining=next.remaining;gained=next.gained;value=t.value;
    }attenuation+=t.power;coefficient=yield ()=>product([coefficient],[power(t.value,t.power)]);
   }
   if(yield ()=>!positive(remaining))return gained;
   const finalPart=yield ()=>segment(value,e,attenuation,coefficient);
   if(defer&&attenuation&&(yield* belowOnePerSecond(finalPart,remaining,gained,null)))return null;
   const gain=yield ()=>solve(finalPart,remaining);
   return yield ()=>A.add(gained,gain);
  });
 }
 const stateIds=new WeakMap();let nextStateId=0;
 const supportStock = (s,key) => key === "heart" && M().heartDisabled(s) ? zero() : stock(s,key);
 function emptyPreview(key,reason='当前未选择武道'){const result={key,gain:B.ZERO,gainQuantity:zero(),costs:{},costQuantities:{},allowed:false,reason,efficiency:B.ONE,heartExponent:B.ONE};result.consumed=result.costs;return result;}
 // Each operand is a short exact decimal. Its square, quarter-products and
 // their positive sum stay well inside the ordinary decimal ledger limits.
 // Mixed tails and layered values still validate the original projection.
 function smallQuoteDecimal(value){
  const words=A.wordView(value);
  return !words.length||words.length===1&&/^[1-9]\d{0,15}e-?\d{1,2}$/.test(words[0])&&!value.tail.length;
 }
 function preview(s,key,purpose='preview'){
  if(!M().active(s)||!M().resourceKeys.includes(key))return emptyPreview(key);
  if(key==='soul' && M().soulBlocked(s))return emptyPreview(key,'挑战中无法获得神魂');
  const automatic=purpose==='automatic'&&A.enabled();
  return C.withWork(()=>{
   // A synchronous automatic attempt consumes this quote immediately. Only a
   // resumable or shared quote needs a key identifying the complete start.
   if(automatic&&!C.isWorkActive())return finishStages(previewSteps(s,key,true));
   if(!stateIds.has(s))stateIds.set(s,++nextStateId);
   const snapshot=W.Core.Effects.memoFrozen('martial.previewSnapshot',()=>JSON.stringify(W.Core.State.toSerializable(s)),s);
   const signature=stateIds.get(s)+'|'+snapshot;
   return C.task((automatic?'martial-auto-quote|':'martial-preview|')+key+'|'+signature,()=>previewSteps(s,key,automatic));
 });}
 // H = m + m*S/(n-S), S = sum((x-m)/x). Keep the premium separate
 // so even a small difference in signed tails can raise the threshold.
 function harmonicInput(values,halfPremium=false){
  const m=values.reduce(min);
  if(!positive(m))return zero();
  // Only compact, single-word divisors can safely stay rational through
  // the sum. Two long exact denominators can exceed the ledger digit limit.
  const ratio=(a,b)=>!b.tail.length&&W.Core.AmountProducts.termCount(A.wordView(b))===1?A.divide(a,b):product([a],[b]);
  let sum=zero();
  for(const x of values){
   if(A.compare(x,m)>0)sum=A.add(sum,ratio(A.subtract(x,m),x));
  }
  if(!positive(sum))return m;
  const premium=A.multiply(m,ratio(sum,A.subtract(values.length,sum)));
  return A.add(m,halfPremium?A.divide(premium,2):premium);
 }
 function* previewSteps(s,key,automatic){
  const m=M(),initial=()=>{const result=emptyPreview(key);
   if(!m.active(s)||!m.resourceKeys.includes(key))return {result};
   const free=m.freeConversion(s,key), inputs=free ? {} : result.costQuantities;
   let input=zero();
   if(['qi','body'].includes(key)){const k=key==='qi'?'joules':'power';inputs[k]=core(s,k);input=A.divide(inputs[k],key==='qi'?10000:1000);}
   else if(key==='heart'){for(const k of ['qi','body']){const value=stock(s,k);inputs[k]= !free && m.harmony(s)?A.subtract(value,min(value,supportStock(s,'heart'))):value;}input=A.divide(harmonicInput([inputs.qi,inputs.body]),5);}
   else {for(const k of ['qi','body','heart'])inputs[k]=stock(s,k);input=harmonicInput([A.divide(inputs.qi,10),A.divide(inputs.body,10),inputs.heart],true);}
   const exponent=['qi','body'].includes(key)?m.conversionExponent(s):key==='soul'?m.soulExponent(s):B.ONE,efficiency=m.efficiency(s,key),investment=A.multiply(input,efficiency),current=stock(s,key);
   return {result,input,exponent,efficiency,investment,current,free};
  };
  const prepared=yield initial,{result,input,exponent,efficiency,investment,current,free}=prepared;if(input===undefined)return result;
  result.efficiency=efficiency;result.heartExponent=exponent;result.investmentQuantity=investment;
  const skipPotential=automatic&&key!=='heart'&&!B.coordinateArithmetic.active()&&B.eq(exponent,1)&&
   (yield ()=>smallQuoteDecimal(current)&&smallQuoteDecimal(investment));
  if(!skipPotential && !free){
   result.investment=yield ()=>A.project(investment);
   result.potentialQuantity=yield ()=>A.add(potential(inverseStock(current,exponent)),investment);
   result.potential=yield ()=>A.project(result.potentialQuantity);
  }
  // Paid inputs buy an increment from current stock. A free input prices a
  // target from zero, with the same live support, effects and cost segments.
  const start=free?zero():current;
  const base=(yield ()=>positive(input))?yield ()=>{
   const reference=B.gte(A.project(start),A.project(investment))?start:investment;
   const proof=A.project(reference).layer>=3?integralInputs(s,key,investment,1,1):null;
   return coarseGainCell(start,exponent,proof,1,false,false,reference)??balanced(s,key,start,investment,exponent);
  }:zero();
  return yield ()=>{
   const boosted=m.applyDragonlessReward(s,key,m.humanGain(m.powerGain(base,m.gainExponent(s,key)),m.humanGainRule(s,key)));
   const adjusted=W.Core.Penalties.cultivationGain(s,boosted);
   const priced=W.Core.Penalties.settleGoogolGain(key,start,adjusted,s);
   // Subtract only after all modifiers. Boosting a gap can overshoot the
   // target or leave another payable gap after every click.
   const reached=free && A.compare(priced,current)<=0;
   const rawGain=free?(reached?zero():A.subtract(priced,current)):priced;
   result.gainQuantity=m.creditableGain(current,rawGain);
   result.gain=A.project(result.gainQuantity);
   result.costs=Object.fromEntries(Object.entries(result.costQuantities).map(([k,v])=>[k,A.project(v)]));
   result.consumed=result.costs;
   result.allowed=positive(input)&&positive(result.gainQuantity);
   result.reason=result.allowed?'':reached&&positive(input)?'已达到当前兑换上限':
    positive(rawGain)?'百万库存取整后，本次到账为零':'投入不足或没有可表示的收益';
   result.heartRewards={qi:B.ZERO,body:B.ZERO};
   return result;
  };
 }
 // Emergency quote for a failed inverse only. A starting slope is a hint.
 // Never cross a breakpoint or pay out a hint without the full segment price.
 function conservativeGain(profile,seconds,natural=false){
  const p=profile.quantities||profile,current=p.current,budget=A.multiply(p.base,seconds);
  let attenuation=0,coefficient=q(1),room=null;
  for(const t of p.thresholds){
   if(A.compare(current,t.value)<0){room=A.subtract(t.value,current);break;}
   attenuation+=t.power;
   coefficient=product([coefficient],[power(t.value,t.power)]);
  }
  // The legacy unattenuated conversion has a different inverse.
  if(!natural&&!attenuation)return null;
  if(!positive(current)||!positive(budget))return null;
  const part=segment(current,natural?1:p.exponent,attenuation,coefficient,natural);
  const slope=part.slope(current);
  if(!positive(slope))return null;
  let candidate=product([budget],[slope]);
  if(room)candidate=min(candidate,room);
  for(let i=0;i<5&&positive(candidate);i++){
   const trial=publish(candidate);
   if((!room||A.compare(trial,room)<=0)&&A.compare(part.cost(trial),budget)<=0)return trial;
   candidate=A.scale(trial,.5);
  }
  return null;
 }
 function naturalGain(profile,seconds,{frozen=false,conservative=false}={}){
  if(!profile||!profile.kinds||!positive(seconds))return zero();const full=profile.quantities||profile;
  if(conservative)return conservativeGain(profile,seconds,true);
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
 function naturalRate({base,current,thresholds}) {
  return product([base],[naturalAttenuation(current,thresholds)]);
 }
 function capture(s,includeFrozenRates=true){const m=M(),kinds=m.level(s,'changSheng')?m.innerCount(s):0;if(!kinds)return {kinds:0,base:B.ZERO,rate:B.ZERO,current:B.ZERO,thresholds:[]};
  const base=W.Core.Penalties.cultivationGain(s,A.scale(m.acquisitionMultiplier(s,'qi'),kinds*kinds)),current=stock(s,'qi'),rows=incomeThresholds(s,'qi');
  const quantities={base,current,thresholds:rows};
  const profile={emperor:m.emperorActive(s),kinds,base:A.project(base),current:A.project(current),thresholds:rows.map(t=>({...t,value:A.project(t.value)})),quantities};
  if(includeFrozenRates){
   quantities.rate=naturalRate(quantities);
   profile.rate=A.project(quantities.rate);
  }
  return profile;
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
 function coarseGainCell(current,exponent,inputs,seconds,instantaneous=false,natural=false,conversionAnchor=null){
  if(!inputs||!positive(seconds))return null;
  // A conversion can start from zero with tower-sized funding. Express the
  // stock, budget and both attenuation thresholds in the same log units.
  const reference=conversionAnchor??current,anchor=A.project(reference);
  if(anchor.layer<3||anchor.mag<=0)return null;
  const unit=anchor.log10(),guard=.0001,span=64;
  function compareScaledLogs(left,right,factor){
   if(factor>0&&Math.max(left.layer,right.layer)>=3){
    const order=left.cmp(right);
    if(!order)return factor===1?0:factor<1?1:-1;
    const larger=order>0?left:right,smaller=order>0?right:left;
    // These operands are positive Decimal atoms. log10 removes a layer
    // exactly; 309 also bounds log10 of every finite binary64 atom.
    // A gap above 400 decades beats every positive finite binary64 scale.
    const smallerLogUpper=smaller.layer===0?309:smaller.log10();
    if(A.compare(larger.log10(),A.add(smallerLogUpper,400))>0)return order;
   }
   return A.compare(left,A.scale(right,factor));
  }
  function logStock(value){
   // Resource, source, and support stocks enter as complete amounts. Only use
   // the scalar logarithm after enclosing the entire quantity around its atom.
   if(A.compare(value,1)<0)return null;
   if(A.compare(value,'1e1000')<=0)return 0;
   const atom=A.project(value);
   if(A.compare(value,A.scale(atom,'1e-1000'))<0||A.compare(value,A.scale(atom,'1e1000'))>0)return null;
   const log=atom.log10();
   if(compareScaledLogs(log,unit,guard)<0)return 0;
   const estimate=A.project(A.divide(log,unit)).toNumber();
   if(!(estimate>=guard&&estimate<=span))return null;
   if(compareScaledLogs(log,unit,estimate-guard)<0||compareScaledLogs(log,unit,estimate+guard)>0)return null;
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
  const negligibleStock=conversionAnchor!==null&&A.compare(current,1)<=0;
  const stockLog=negligibleStock?0:logStock(current),exponentLog=logStock(exponent);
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
  const predecessor=previous(reference);
  // Use the actual successor even when the binary64 spacing changes at
  // an exact power of two. Both gap proofs use complete scaled logs.
  const bits=new DataView(new ArrayBuffer(8));bits.setFloat64(0,anchor.mag);
  bits.setBigUint64(0,bits.getBigUint64(0)+1n);
  const successor=B.Decimal.fromComponents(1,anchor.layer,bits.getFloat64(0));
  const adjacentGap=factor=>A.compare(A.scale(A.project(predecessor).log10(),factor),unit)<0&&
   A.compare(successor.log10(),A.scale(unit,factor))>0;
  // With the heart exponent at 1.15 the funded gain can be near X^0.011.
  // Only narrow the inner probe when both adjacent coordinates prove room.
  const gap=conversionAnchor!==null&&adjacentGap(2048)?2048:span;
  if(gap===span&&!adjacentGap(span))return null;
  const reciprocal=q(anchor.recip());
  for(const [lo,hi,value] of [[-span,-1,previous(reciprocal)],[-1,-1/gap,reciprocal],
                               [1/gap,1,predecessor],[1,span,q(anchor)]]){
   if(negligibleStock&&lo<0)continue; // The small-stock bound applies at a positive power of X.
   if(costOrder(lo)<0&&costOrder(hi)>0)return value;
  }
  return null;
 }
 // Natural awards have unit marginal cost before the same stock penalties.
 // At tower coordinates certify the funded cell before projecting any stock powers.
 function naturalAward(s,key,base,frozen,conservative=false){
  const current=stock(s,key);
  if(conservative)return conservativeGain({base,current,thresholds:thresholds(s,key)},1,true);
  if(A.project(current).layer>=3){
   const inputs=integralInputs(s,key,base,1,q(1));
   const cell=coarseGainCell(current,B.ONE,inputs,1,frozen,true);
   if(cell!==null)return cell;
  }
  return naturalGain({kinds:1,base,current,thresholds:thresholds(s,key)},1,{frozen});
 }
 function frozenPassiveRate(s,key,p){
  const {current,exponent,integralInput,base,thresholds}=p;
  let rate=coarseGainCell(current,exponent,integralInput,1,true);
  if(rate===null){
   let attenuation=0,coefficient=q(1);
   for(const t of thresholds)if(A.compare(current,t.value)>0){attenuation+=t.power;coefficient=product([coefficient],[power(t.value,t.power)]);}
   rate=!positive(current)&&B.gt(exponent,1)?zero():product([base],[segment(current,exponent,attenuation,coefficient).slope(current)]);
  }
  return W.Core.Penalties.settleGoogolGain(key,current,M().applyDragonlessReward(s,key,M().humanGain(M().powerGain(rate,p.gainExponent),p.humanGainRule)),s,{frozen:true});
 }
 function capturePassive(s,{includeFrozenRates=true,income=null}={}){
  const m=M(),owned={mindPlanet:m.level(s,'mindPlanet'),innerWorld:m.level(s,'innerWorld')};if(!m.active(s)||(!owned.mindPlanet&&!owned.innerWorld))return {};
  const keys=[];
  if(owned.mindPlanet)keys.push('qi','body');
  if(owned.innerWorld){keys.push('heart');if(!m.soulBlocked(s))keys.push('soul');}
  let mindInput,innerInput;
  const result={};for(const key of keys){
   const prepare=()=>{
   let input;
   if(key==='qi'||key==='body'){
    if(mindInput==null)mindInput=A.scale(power(A.add(1,supportStock(s,'heart')),.5),2*owned.mindPlanet);
    input=mindInput;
   }else{
    if(innerInput==null)innerInput=min(stock(s,'qi'),stock(s,'body'));
    input=A.scale(innerInput,key==='heart'?.5:.05);
   }
   const acquisition=m.acquisitionMultiplier(s,key),rawBase=A.multiply(input,acquisition),base=W.Core.Penalties.cultivationGain(s,rawBase),current=stock(s,key),exponent=['qi','body'].includes(key)?m.conversionExponent(s):key==='soul'?m.soulExponent(s):B.ONE,rows=incomeThresholds(s,key);
   let integralInput;
   // For x >= 1e1000 and e >= .01, (1+x)^e-1 lies between x^e/2 and
   // 2*x^e. The log-cell bounds already cover this constant factor.
   const membership=W.Core.Penalties.cultivationGainExponent(s);
   if(A.project(current).layer>=3 && (membership===1 || membership>=.01 && A.compare(rawBase,'1e1000')>=0)){
    const mind=key==='qi'||key==='body';
    const source=mind?A.add(1,supportStock(s,'heart')):min(stock(s,'qi'),stock(s,'body'));
    const factor=mind?2*owned.mindPlanet:key==='heart'?.5:.05;
    integralInput=integralInputs(s,key,source,(mind?.5:1)*membership,membership===1?A.scale(acquisition,factor):power(A.scale(acquisition,factor),membership));
   }
   const item={gainExponent:m.gainExponent(s,key),base,current,exponent,thresholds:rows,integralInput};
   const rule=m.humanGainRule(s,key);if(rule)item.humanGainRule=rule;
   if(includeFrozenRates)item.rate=frozenPassiveRate(s,key,item);
   return item;
   };
   const prepared=income?income(key+'Source',prepare,()=>({skipped:true})):prepare();
   if(!prepared.skipped)result[key]=prepared;
  }return result;
 }
 function* passiveGainStages(profile,seconds,{frozen=false,state=W.Core.Runtime.getState(),penaltyStrengthGroup,income=null,deferred=null}={}){
  const result={};
  for(const key of M().resourceKeys){
   if(key==='soul' && M().soulBlocked(state)){result[key]=zero();continue;}
   const p=profile?.[key];
   if(!p){result[key]=zero();continue;}
   if(frozen){
    const rate=p.rate??(yield ()=>frozenPassiveRate(state,key,p));
    result[key]=yield ()=>A.multiply(rate,seconds);
    continue;
   }
   let gain,pricing=false;
   try{
   gain=yield ()=>coarseGainCell(p.current,p.exponent,p.integralInput,seconds);
   if(gain==null){
    const investment=yield ()=>A.multiply(p.base,seconds);
    pricing=true;
    const defer=deferred&&(yield ()=>canDeferPassive(key,p,seconds));
    gain=yield ()=>balanced(null,key,p.current,investment,p.exponent,p.thresholds,defer);
    pricing=false;
    if(defer&&gain===null){
     deferred.push(key);
     result[key]=zero();
     continue;
    }
   }
   if(B.gt(seconds,0)){
    if(p.gainExponent && p.gainExponent!==1){
     const rate=yield ()=>A.divide(gain,seconds);
     const powered=yield ()=>M().powerGain(rate,p.gainExponent);
     gain=yield ()=>A.multiply(powered,seconds);
    }
    // The reward exponent can suspend. Run it outside the parent generator
    // so a slice boundary cannot close the whole segment's finish iterator.
    gain=yield ()=>M().applyDragonlessReward(state,key,M().humanGain(gain,p.humanGainRule,seconds));
    gain=yield W.Core.Penalties.prepareGoogolGain(key,p.current,gain,state,penaltyStrengthGroup);
   }
   }catch(error){
    if(!income)throw error;
    // Re-price only this resource with fresh solver state. No grant happens here.
    gain=yield ()=>income.recover(key,error,
      ()=>C.task('passive-replay|'+key,()=>passiveGainStages({[key]:p},seconds,{state}))[key],zero,
      pricing?()=>{
       let raw=conservativeGain(p,seconds);
       if(raw==null)return null;
       if(p.gainExponent&&p.gainExponent!==1)raw=A.multiply(M().powerGain(A.divide(raw,seconds),p.gainExponent),seconds);
       raw=M().applyDragonlessReward(state,key,M().humanGain(raw,p.humanGainRule,seconds));
       return W.Core.Penalties.prepareGoogolGain(key,p.current,raw,state)();
      }:null);
   }
   result[key]=gain;
  }
  return result;
 }
 // Recheck after all conversions, purchases and Chang Sheng. A fractional
 // or depleted balance requires the original quote from the step-start owner.
 function resolvePassive(gains,deferred,profile,seconds,state,live,income=null){
  let resolved=gains;
  for(const key of deferred){
   try{if(M().truncatesSubunit(stock(live,key)))continue;}
   catch(error){if(!optionalPrecisionCodes.has(error?.code))throw error;}
   if(resolved===gains)resolved={...gains};
   const replay={[key]:profile[key]};
   const stages=()=>passiveGainStages(replay,seconds,{state,income});
   // Each asynchronous replay owns a private work object. Never reuse its
   // state-dependent penalty or its result across separate sync quotes.
   resolved[key]=(C.isWorkActive()?C.task('passive-full|'+key,stages):finishStages(stages()))[key];
  }
  return resolved;
 }
 function passiveGains(profile,seconds,options){
  return finishStages(passiveGainStages(profile,seconds,options));
 }
 function finishStages(stages){
  let step=stages.next();
  while(!step.done)step=stages.next(step.value());
  return step.value;
 }
 W.Cultivation.MartialAmount=Object.freeze({capturePassive,passiveGains,passiveGainStages,resolvePassive,stock,core,potential,thresholds,emptyPreview,preview,naturalAward,naturalGain,naturalRate,capture,heartRewards});
}(window.WIS));
