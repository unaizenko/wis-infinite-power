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
  // These exponents are private to the segment. Only identical inputs
  // may share a completed increment. Keep both coefficient products and
  // their ordered sum, including all signed ledger terms.
  const samePower=p===r||B.isDecimal(p)&&B.isDecimal(r)&&
    Object.is(p.sign,r.sign)&&Object.is(p.layer,r.layer)&&Object.is(p.mag,r.mag);
  // Adjacent trials can produce the very same immutable increment.
  // Keep only the last completed pair inside this segment. A resumed
  // trial still owns its separate partial products and payment test.
  let pending,last;
  const calculate=(d,local=false)=>{
   if(!C.isWorkActive()){
    const change=increment(start,d,p),first=product([a,change]);
    const second=natural?first:product([b,samePower?change:increment(start,d,r)]);
    return A.add(first,second);
   }
   if(!pending || pending.delta!==d)pending={delta:d,version:F.capacityVersion()};
   const prior=local&&last&&last.version===F.capacityVersion()?last:null;
   if (pending.firstIncrement == null) pending.firstIncrement = increment(start,d,p);
   if (pending.firstTerm == null) pending.firstTerm =
    prior&&prior.firstIncrement===pending.firstIncrement?prior.firstTerm:product([a,pending.firstIncrement]);
   if(!natural){
    if (pending.secondIncrement == null) pending.secondIncrement = samePower?pending.firstIncrement:increment(start,d,r);
    if (pending.secondTerm == null) pending.secondTerm =
     prior&&prior.secondIncrement===pending.secondIncrement?prior.secondTerm:product([b,pending.secondIncrement]);
   }
   const result=A.add(pending.firstTerm,natural?pending.firstTerm:pending.secondTerm);
   last=local&&pending.version===F.capacityVersion()?pending:null;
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
  // A stock bound or an already priced band may close this interval
  // without asking for a single price. Materialize its immutable operands
  // only on the first actual probe in the original session.
  const memo=W.Core.RankExact.memo('martial-interval-prices');
  let fixed,prefix;
  // Prepared signed products can share printed words with ordinary ledgers.
  const same=(words,prior)=>words===prior||!P.isPrepared(words)&&!P.isPrepared(prior)||P.samePreparedSum(words,prior);
  return delta=>{
   if(Budget.activeSession()!==session||!exact())return calculate(delta);
   if(!fixed){
    fixed=parameters.map(smallWords);
    if(!fixed.includes(null))prefix=JSON.stringify([natural,p,r,...fixed.map(v=>v.key)])+'|';
   }
   if(prefix===undefined)return calculate(delta);
   const trial=smallWords(delta);if(!trial)return calculate(delta);
   const id=prefix+trial.key,entry=memo.get(id);
   if(entry?.session===session&&same(trial.words,entry.trial)&&fixed.every((v,i)=>same(v.words,entry.fixed[i].words)))return entry.price;
   const price=calculate(delta,true);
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
 // If a short ordinary balance has a leading decade k, enclose its
 // entire ledger in [10^(k-1),10^(k+2)]. Reject cancellation, prepared
 // products and wider exponents rather than using their projected heads.
 function rootDecade(value){
  const words=A.wordView(value);
  if(!words.length||words.length>64||W.Core.AmountProducts.isPrepared(words))return null;
  let head;
  for(let i=0;i<words.length;i++){
   const word=words[i];
   if(word.length>4096)return null;
   const m=/^(-?)([1-9]\d*)e(-?\d{1,16})$/.exec(word);
   if(!m)return null;
   const k=Number(m[3])+m[2].length-1;
   if(Math.abs(k)>1e15)return null;
   if(!i){if(m[1])return null;head=k;}
   else if(k>head-4)return null;
  }
  return head;
 }
 function redundantBounds(s,budget,upperA){
  if(!A.enabled()||B.coordinateArithmetic.active())return null;
  const h=rootDecade(upperA);
  if(h===null||h<100)return null;
  const p=B.BN(s.p).toNumber(),r=B.BN(s.r).toNumber();
  if(!(p>=1/16&&p<=4&&r>=1/16&&r<=4))return null;
  const f=rootDecade(budget),b=rootDecade(s.b),x=rootDecade(s.start);
  if(f===null||b===null||x===null||x<0)return null;
  // For r<1 the shifted inverse is >= (funds/b)^(1/r). Also
  // dominate the stock term so the shifted ratio is well above one.
  // Keep the inverse on layer one. Below 8e15 decades a binary64
  // ulp is <=1 decade. Compare in *budget* decades, so the inverse
  // exponent cancels. Reserve 256 decades for rounding along the
  // shifted chain (under 16 coordinates, each weighted by <=4).
  const wide=Math.max(h,Math.abs(f),Math.abs(b),x)>1e9;
  const floor=f-1-(wide?256:8);
  const second=!s.natural&&(f+2-(b-1))/r<8e15&&b+2+r*((r<1?Math.max(h,x):h)+2)<floor;
  let tangent=false;
  if(p>=1&&r>=1){
   const a=rootDecade(s.a);
   // Each derivative coefficient is multiplied by at most four.
   // The two positive terms together therefore cost <10 times the larger.
   if(a!==null){
    const slope=Math.max(a+2+(p-1)*(x+2),b+2+(r-1)*(x+2));
    tangent=h+2+1+slope<(Math.abs(a)>1e9?f-257:floor);
   }
  }
  return {second,tangent};
 }
 // The first funded Newton point can be the final gain even with a
 // distant upper bound. Only stop if no higher publishable point fits.
 // Never replace the bounded Newton trajectory with an analytic root.
 function* verifiedFloor(s,budget,low,high){
  try{
   const v=yield ()=>A.project(low);
   // A published layer-one point above 10^16 stays on the same grid
   // on both sides. Both segment monomials have positive exponents and
   // coefficients, so their summed price increases even for r < 1.
   if(v.layer!==1||v.mag<(s.natural?100:16)||v.mag>1e15||(yield ()=>low.tail.length))return false;
   const bits=new DataView(new ArrayBuffer(8));
   bits.setFloat64(0,v.mag);
   bits.setBigUint64(0,bits.getBigUint64(0)+1n);
   const successor=yield ()=>q(B.Decimal.fromComponents(1,1,bits.getFloat64(0)));
   if(yield ()=>A.compare(successor,low)<=0||A.compare(previous(successor),low)!==0)return false;
   // high already failed its complete price check.
   if(yield ()=>A.compare(successor,high)>=0)return true;
   const price=yield ()=>s.cost(successor);
   return yield ()=>A.compare(price,budget)>0;
  }catch(error){
   if(optionalPrecisionCodes.has(error?.code))return false;
   throw error;
  }
 }
 // Both terms have the same strictly positive power. A failed high
 // and a paid immediate predecessor enclose the entire publishable
 // interval: no other positive binary64 coordinate lies between them.
 // Refuse integer tower spellings, prepared aliases and mixed tails.
 function remotePoint(value){
  const words=A.wordView(value);
  if(words.length!==1||W.Core.AmountProducts.isPrepared(words)||!words[0].startsWith('ee'))return null;
  const v=A.project(value);
  return v.sign===1&&v.layer===2&&v.mag>=30&&v.mag<100&&
    !Number.isInteger(v.mag)&&String(v)===words[0]?v:null;
 }
 function* adjacentConcave(s,budget,high){
  try{
   const below=yield ()=>{
    const top=remotePoint(high);
    if(!top)return null;
    const trial=previous(high),v=remotePoint(trial);
    if(!v||!(v.mag<top.mag)||A.compare(trial,high)>=0)return null;
    const bits=new DataView(new ArrayBuffer(8));
    bits.setFloat64(0,v.mag);bits.setBigUint64(0,bits.getBigUint64(0)+1n);
    return bits.getFloat64(0)===top.mag?trial:null;
   };
   if(!below)return null;
   const price=yield ()=>s.cost(below);
   if(yield ()=>A.compare(price,budget)<=0)return yield ()=>publish(below);
  }catch(error){if(!optionalPrecisionCodes.has(error?.code))throw error;}
  return null;
 }

 // A private automatic quote reaches at most one partial band. Its task
 // belongs only to that work, never to the shared numeric scope.

 function directEstimate(x,a,p,b,r,w){
  if(!(x>=0&&a>0&&p>=1&&b>=0&&r>0&&w>0)||![x,a,p,b,r,w].every(Number.isFinite))return null;
  // Invert the dominant cumulative monomial. The second term only needs
  // two inexpensive scalar corrections in the well-separated regime.
  const u=a*Math.pow(x,p),v=b*Math.pow(x,r);
  if(!Number.isFinite(u+v)||u+v>w*1e10)return null;
  const total=w+u+v;
  let z=Math.pow(total/a,1/p);
  if(b>0){
   const relative=b*Math.pow(z,r)/total;
   if(!(relative<.001))return null;
   for(let j=0;j<2;j++){
    const left=a*Math.pow(z,p),right=b*Math.pow(z,r);
    z*=1-(left+right-total)/(p*left+r*right);
   }
  }
  const d=z-x;
  return Number.isFinite(d)&&d>0&&d<1e300?d:null;
 }
 function* directVerified(s,budget,limit){
  if(typeof s.p!=='number'||typeof s.r!=='number')return null;
  try{
   const logGuess=yield ()=>{
    const log=v=>B.log10(A.project(v)).toNumber();
    const w=log(budget);
    if(!(w>300))return null;
    const x=positive(s.start)?log(s.start):-Infinity,a=log(s.a)+(s.natural?Math.LOG10E*Math.LN2:0),b=s.natural?-Infinity:log(s.b);
    const peak=(w-a)/s.p;
    let result;
    if(peak>x+20&&s.r*peak+b<w-20)result=peak;
    else if(x>peak+20&&s.p>=1&&s.r>=1){
     const m=a+Math.log10(s.p)+(s.p-1)*x,n=b+Math.log10(s.r)+(s.r-1)*x;
     if(Math.abs(m-n)>20)result=w-Math.max(m,n);
    }
    return result>300&&Number.isFinite(result)?result:null;
   };
   const d=logGuess??(yield ()=>directEstimate(A.project(s.start).toNumber(),A.project(s.a).toNumber()*(s.natural?2:1),s.p,s.natural?0:A.project(s.b).toNumber(),s.r,A.project(budget).toNumber()));
   if(!d)return null;
   const buf=new DataView(new ArrayBuffer(8));buf.setFloat64(0,d);
   const id=buf.getBigUint64(0);
   const grid=i=>{buf.setBigUint64(0,id+BigInt(i));return q(logGuess?B.Decimal.fromComponents(1,1,buf.getFloat64(0)):buf.getFloat64(0));};
   if(id<5n||limit&&(yield ()=>A.compare(grid(4),limit)>=0))return null;
   let trial=grid(0);
   const accepts=function*(value){const price=yield ()=>s.cost(value);return yield ()=>A.compare(price,budget)<=0;};
   const direction=(yield* accepts(trial))?1:-1;
   for(let step=1;step<=3;step++){
    const next=grid(direction*step);
    // Adjacent raw log doubles may normalize to the very same tower.
    // This point was priced in this search. A distinct grid point
    // still needs its own complete price, even at the same display.
    if(logGuess&&next===trial)continue;
    if((yield* accepts(next))!==(direction>0)){
     const lo=direction>0?trial:next,hi=direction>0?next:trial;
     return (yield ()=>positive(lo)&&A.compare(hi,lo)>0)?lo:null;
    }
    trial=next;
   }
  }catch(e){if(!optionalPrecisionCodes.has(e.code))throw e;}
  return null;
 }
 // A single plain tower is integral under splitInteger. A prepared
 // shifted tower has denominator at most 10^48. Its gap to the next unit
 // is at least 1e-48, or its integer remainder is unresolved and grant
 // drops subunit income. Reject mixed tails, including a near-unit carry.
 function truncatesTinyTowerGain(value){
  const words=A.wordView(value),P=W.Core.AmountProducts;
  if(words.length!==1)return false;
  return P.isPrepared(words)?P.hasTowerRemainder(words):A.remoteTower(value)>=30;
 }
 function passiveBound(state,key,profile,group,proof){
  if(!C.isWorkActive()||!A.enabled()||B.coordinateArithmetic.active()||
     !W.Core.Runtime.isProjection()||W.Core.Runtime.getMathPolicy()!==W.Core.Runtime.MathPolicy.ONLINE_EXACT||
     state.activeChallenge||key==='soul'||!truncatesTinyTowerGain(profile.current))return null;
  const natural=key==='changSheng',resource=natural?'qi':key;
  if(!natural&&(profile.gainExponent!==1||profile.integralInput))return null;
  const rule=natural?M().humanGainRule(state,resource):profile.humanGainRule;
  if(rule&&(!(rule.exponent>=1&&rule.exponent<=1.30)||!B.eq(rule.divisor,1)))return null;
  return {key,resource,current:profile.current,rule,group,state,proof};
 }
 const deferredRoot=Symbol('bounded passive income');
 function tinyDeposit(bound,upper){
  // Either bound is only used for the zero-deposit proof.
  // The human and dragonless boosts are monotone on this branch. Apply
  // them in their original order, with the original rate duration.
  try{
   if(!(A.remoteTower(upper)>=30))return false;
   const {resource,current,state,rule,group}=bound,m=M();
   const gross=m.applyDragonlessReward(state,resource,m.humanGain(upper,rule,.1));
   // remoteTower <= -30 is below 10^(-10^30+11000). Neither the allowed
   // doubling nor downward 24-digit credit rounding can close a 1e-48 gap.
   return W.Core.Penalties.tinyGoogolBound(resource,current,gross,state,group);
  }catch(error){if(optionalPrecisionCodes.has(error?.code))return false;throw error;}
 }
 // On the first convex band the inverse cannot exceed
 // (budget / a)^(1/p). directVerified either tries an ordinary double
 // (< 1e300), or probes within three log-grid neighbours of a point
 // <= log10(budget) - log10(a): start >= 1, p >= 1, and the natural
 // coefficient doubles. A limit only tightens the bound.
 //
 // remoteTower certifies the complete monomial, including prepared rows.
 // With m >= 30, each log contributes at most 10^m + 11000 decades.
 // 10^(3/8) > 2, so even the sum of two such terms, rounding of the
 // quotient, and the grid neighbours are strictly inside the outer cell.
 // With only one tower the other term is <= 11000; 10^(1/16) > 1.15.
 // Round m upward on a binary grid and add 1/64 to stay off integer
 // coordinates. This is an upper bound only, never an award or a price.
 function outerIncomeBound(s,budget){
  if(!Number.isFinite(s.p)||s.p<1||s.p>4||!Number.isFinite(s.r)||s.r<=0||
     A.wordView(budget).length!==1||A.wordView(s.a).length!==1)return null;
  const w=A.remoteTower(budget),a=A.remoteTower(s.a);
  if(w==null||w<0||a==null||a>0||!(A.remoteTower(s.start)>=30))return null;
  const m=Math.max(30,w,-a);
  if(m>=90)return null;
  const cap=(Math.ceil(m*32)+(w&&a?12:2))/32+1/64;
  return q(B.Decimal.fromComponents(1,2,cap));
 }
 function solve(s,budget,limit=null,attempt=null,bound=null){
  // Only one terminal solve per resource per finish work. A deferred
  // result must never be reused as a standalone integral or paid quote.
  return C.task(bound?'martial-income-root|'+bound.key:attempt?'martial-private-root':'martial-root|'+JSON.stringify([s.start,s.p,s.r,s.a,s.b,budget,limit]),function*(){

  if(bound&&s.start===bound.current){
   const outer=yield ()=>{
    try{return outerIncomeBound(s,budget);}
    catch(error){if(!optionalPrecisionCodes.has(error?.code))throw error;return null;}
   };
   if(outer&&(yield ()=>tinyDeposit(bound,outer))){
    bound.proof?.save?.(outer,true);
    return deferredRoot;
   }
  }

  // Never pay from a floating-point estimate. Both neighbours must pass
  // the original price comparison or the general solver takes over.
  const direct=yield* directVerified(s,budget,limit);
  if(direct){return direct;}

  // Inverse each positive monomial separately. Concave powers need the shifted
  // inverse; the old unshifted bound/tangent is valid only for convex powers.
  const upper=(c,p)=>B.gte(p,1)||!positive(s.start)?power(product([budget],[c]),typeof p==='number'?1/p:B.div(1,p)):product([s.start,q(F.powerOnePlusMinusOne(product([budget],[c,power(s.start,p)]),B.div(1,p)))]);
  const upperA=yield ()=>s.natural?(naturalUpperBound(s,budget)??upper(s.a,s.p)):upper(s.a,s.p);
  // Every subsequent upper endpoint is a minimum or a downward step.
  // Publication rounds down and the grid search accepts only probes <= high.
  // A proof here discards no payable increment, even for concave powers.
  if(bound&&s.start===bound.current&&(yield ()=>tinyDeposit(bound,upperA))){
   // The numeric envelope depends only on the integral inputs. Never
   // cache the decision, which also depends on this particular award.
   bound.proof?.save?.(upperA,true);
   return deferredRoot;
  }
  if(attempt?.ceiling && (yield ()=>coveredByStock(attempt.prefix,upperA,attempt.ceiling,attempt.contractFactor)))return covered;
  if(attempt?.dualProof && (yield ()=>attempt.dualProof(attempt.prefix,upperA)))return covered;
  const redundant=yield ()=>redundantBounds(s,budget,upperA);
  let high=upperA;
  if(!s.natural&&!redundant?.second){const upperB=yield ()=>upper(s.b,s.r);high=yield ()=>min(upperA,upperB);}
  if(!redundant?.tangent&&B.gte(s.p,1)&&B.gte(s.r,1)){
   const tangent=yield ()=>s.slope(s.start);
   if(yield ()=>positive(tangent))high=yield ()=>min(high,product([budget],[tangent]));
  }
  if(limit)high=yield ()=>min(high,limit);
  let low=zero(),cost=yield ()=>s.cost(high);
  if(yield ()=>A.compare(cost,budget)<=0)return yield ()=>publish(high);
  if(!attempt&&!limit&&!bound&&!s.natural&&B.isDecimal(s.p)&&B.isDecimal(s.r)&&
     s.p.layer===0&&s.p.sign===1&&s.p.mag<1&&B.eq(s.p,s.r)&&C.isWorkActive()&&
     A.enabled()&&!B.coordinateArithmetic.active()&&W.Core.Runtime.isProjection()&&
     W.Core.Runtime.getMathPolicy()===W.Core.Runtime.MathPolicy.ONLINE_EXACT){
   const adjacent=yield* adjacentConcave(s,budget,high);
   if(adjacent)return adjacent;
  }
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
  let newtonCandidate,checkedFloor=false;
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
     // On layer one above 2^52 each predecessor is an entire
     // decade lower. Throughout the remaining 79 coordinates H/2
     // and H minus any smaller scalar step both publish previous(H).
     // As long as low is zero this is a linear scan of the exact grid.
     // Bracket its first funded point using the same complete prices.
     const cap=yield ()=>A.project(high);
     if(cap.layer===1&&cap.mag>=2**52+80&&(yield ()=>!high.tail.length)){
      const gain=yield* findAffordableGain(s,budget,high);
      if(yield ()=>positive(gain))return gain;
     }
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
    const slope=yield ()=>s.slope(F.incrementEndpoint(s.start,high)),step=yield ()=>product([A.subtract(cost,budget)],[slope]);
    const next=yield ()=>A.compare(high,step)>=0?A.subtract(high,step):zero();
    // Corrections too small for the Decimal coordinate step to its predecessor.
    newtonCandidate=yield ()=>{const value=positive(next)?publish(next):next;return B.eq(A.project(value),A.project(high))?previous(high):value;};
   }
   if(!checkedFloor&&newtonCandidate===low&&i>=(s.natural?3:1)){
    checkedFloor=true;
    if(yield* verifiedFloor(s,budget,low,high))return yield ()=>publish(low);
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
 // Only the investment of the immutable support stock is common to
 // candidate preparation and the subsequent automatic conversion attempts.
 // Always apply live attenuation, sort fresh rows and price the gain anew.
 function relativeThreshold(s,key,rule,freeBalance){
  const support=supportStock(s,rule.support,freeBalance);
  const evaluate=()=>A.add(rule.floor,A.scale(absoluteInvestment(rule.support,support),rule.factor));
  const session=W.Core.RankBudget?.Budget.activeSession();
  if(!session||!A.enabled()||!A.isCanonicalAmount(support)||B.coordinateArithmetic.active())return evaluate();
  const memo=W.Core.RankExact.memo('martial-support-thresholds');
  const cacheKey=incomeThresholdKeys[key],policy=W.Core.Runtime.getMathPolicy();
  const entry=memo.get(cacheKey);
  if(entry?.session===session&&entry.support===support&&entry.policy===policy)return entry.value;
  const value=evaluate();
  memo.set(cacheKey,{session,support,policy,value});
  return value;
 }
 function thresholds(s,key,freeBalance){
  const absolute=config.balance.absolute[key],relative=config.balance.relative[key],factor=M().attenuationFactor(s);
  const rows=[{value:q(absolute.threshold),power:absolute.power*factor}];
  if(relative)rows.push({value:relativeThreshold(s,key,relative,freeBalance),power:relative.power*factor});
  return rows.sort((a,b)=>A.compare(a.value,b.value));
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
  const projectedRoot=A.project(root);
  const delta=B.eq(projectedRoot,A.project(scaled))&&B.gt(projectedRoot,B.mul(A.project(anchor),2))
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
 // Dragonless can raise a sub-unit rate above the credit threshold.
 function canDeferPassive(key,p,seconds,state){
  if(state?.meta?.challenges?.dragonlessBestHeart)return false;
  if((key!=='qi'&&key!=='body')||!(seconds>0&&seconds<=.1)||(p.gainExponent!=null&&p.gainExponent!==1))return false;
  let stock;
  try{stock=A.project(p.current);}
  catch(error){if(optionalPrecisionCodes.has(error?.code))return false;throw error;}
  if(stock.layer!==1||stock.mag<100||stock.sign<=0)return false;
  const base=W.Core.Config.googolPenalty.resources[key];
  return B.gt(base,0)&&B.lte(base,1)&&(!p.humanGainRule||B.gte(p.humanGainRule.divisor,1));
 }
 function* belowOnePerSecond(part,remaining,gained,room,seconds){
  // Price dt units in the current band. If that exceeds the budget,
  // the raw rate is below one and the per-second human boost cannot fire.
  try{
   if(yield ()=>positive(gained)||(room&&A.compare(room,seconds)<=0))return false;
   const price=yield ()=>part.cost(q(seconds));
   return yield ()=>A.compare(price,remaining)>0;
  }catch(error){if(!optionalPrecisionCodes.has(error?.code))throw error;return false;}
 }
 function balanced(s,key,current,investment,exponent,preparedRows=null,defer=false){const rows=preparedRows||thresholds(s,key);
  return C.task((defer?'martial-bounded|':'martial-balanced|')+JSON.stringify([rows,current,investment,exponent,defer]),
   ()=>balancedStages(s,key,current,investment,exponent,rows,defer));
 }
 // An eligible free offer starts at zero. Its first inverse is
 // (sqrt(2.25+4*investment)-1.5)^exponent. A certified positive tower
 // with magnitude in [30,100) is over 10^(10^30-11000). Even the square
 // root is far above 1000 and exponent >=1 cannot bring it back below.
 // Only defer the discarded estimate. Still price every crossed segment.
 function beyondOpening(attempt,current,investment,exponent,first){
  if(!attempt?.dualProof||A.wordView(current).length||!B.gte(exponent,1)||!B.lte(exponent,1.15))return false;
  const words=A.wordView(investment);
  if(words.length!==1||words[0].length>256)return false;
  const magnitude=A.remoteTower(investment);
  return magnitude>=30&&magnitude<100&&A.compare(first,1000)<=0;
 }
 // Passive settlement already has an owner for the complete iterator.
 // Only standalone quotes need the keyed task above.
 function* balancedStages(s,key,current,investment,exponent,rows,defer,incomeScope,attempt=null,bound=null){
   let legacy;
   if(yield ()=>A.compare(current,rows[0].value)<0&&!beyondOpening(attempt,current,investment,exponent,rows[0].value)){
    legacy=yield ()=>unattenuated(current,investment,exponent);
    if(yield ()=>A.compare(A.add(current,legacy),rows[0].value)<=0)return legacy;
   }
   let value=q(current),remaining=q(investment),gained=zero(),attenuation=0,coefficient=q(1);const e=B.BN(exponent);
   for(const t of rows){if(yield ()=>A.compare(value,t.value)<0){const delta=yield ()=>A.subtract(t.value,value),part=yield ()=>segment(value,e,attenuation,coefficient);
     if(defer&&attenuation&&(yield* belowOnePerSecond(part,remaining,gained,delta,defer)))return null;
     // Capture the proof version once, across all slices of this price.
     // A fallback on an earlier slice must also prevent publication.
     const proof=attempt&&Number.isFinite(part.p)&&Number.isFinite(part.r)?
      incomeScopes.get(incomeScope)?.acquire('thresholdCost',[part.p,part.r],[part.start,part.a,part.b,delta]):null;
     const cost=proof?.value??(yield ()=>s===null&&key==='heart'&&heartThresholdUnreachable(part,delta,remaining)?null:part.cost(delta));
     if(cost&&!proof?.value)proof?.save(cost);
     if(yield ()=>cost===null||A.compare(remaining,cost)<0){
      if(!attenuation)return legacy??(yield ()=>unattenuated(current,investment,exponent));
      if(attempt)attempt.prefix=gained;
      const gain=yield ()=>solve(part,remaining,delta,attempt,value===current?bound:null);
      if(gain===covered||gain===deferredRoot)return gain;
      return yield ()=>A.add(gained,gain);
     }
     const next=yield ()=>({remaining:A.subtract(remaining,cost),gained:A.add(gained,delta)});remaining=next.remaining;gained=next.gained;value=t.value;
    }
    attenuation+=t.power;
    coefficient=yield* advanceCoefficient(coefficient,t,incomeScope);
   }
   if(yield ()=>!positive(remaining))return gained;
   const finalPart=yield ()=>segment(value,e,attenuation,coefficient);
   if(defer&&attenuation&&(yield* belowOnePerSecond(finalPart,remaining,gained,null,defer)))return null;
   if(attempt)attempt.prefix=gained;
   const gain=yield ()=>solve(finalPart,remaining,null,attempt,value===current?bound:null);
   if(gain===covered||gain===deferredRoot)return gain;
   return yield ()=>A.add(gained,gain);
 }
 const stateIds=new WeakMap();let nextStateId=0;
 const supportStock = (s,key,read) => key === "heart" && M().heartDisabled(s) ? zero() : read?read(key):stock(s,key);
 function emptyPreview(key,reason='当前未选择武道'){const result={key,gain:B.ZERO,gainQuantity:zero(),costs:{},costQuantities:{},allowed:false,reason,efficiency:B.ONE,heartExponent:B.ONE};result.consumed=result.costs;return result;}
 // Each operand is a short exact decimal. Its square, quarter-products and
 // their positive sum stay well inside the ordinary decimal ledger limits.
 // Mixed tails and layered values still validate the original projection.
 function smallQuoteDecimal(value){
  const words=A.wordView(value);
  return !words.length||words.length===1&&/^[1-9]\d{0,15}e-?\d{1,2}$/.test(words[0])&&!value.tail.length;
 }
 // The private owner contains exactly one quote and dies with the attempt.
 // No state serialization or snapshot key is needed on each resumed slice.
 function createAutomaticQuoteWork(s,key,numericScope,priceGroup=null,incomeScope=null,freeBalance=null,consumer=null){
  return C.createWork(()=>C.task('martial-auto-quote|'+key,()=>previewSteps(s,key,true,true,priceGroup,incomeScope,freeBalance,consumer)),
   {numericScope,isCurrent:()=>W.Core.Runtime.isProjection()&&W.Core.Runtime.getState()===s});
 }
 function preview(s,key,purpose='preview'){
  if(!M().active(s)||!M().resourceKeys.includes(key))return emptyPreview(key);
  if(key==='soul' && M().soulBlocked(s))return emptyPreview(key,'挑战中无法获得神魂');
  const automatic=purpose==='automatic'&&A.enabled();
  return C.withWork(()=>{
   // A synchronous conversion consumes its own offer immediately. Keep the
   // full snapshot key for resumable work and shared display previews.
   if((automatic||purpose==='manual')&&!C.isWorkActive())return finishStages(previewSteps(s,key,automatic));
   if(!stateIds.has(s))stateIds.set(s,++nextStateId);
   const snapshot=W.Core.Effects.memoFrozen('martial.previewSnapshot',()=>JSON.stringify(W.Core.State.toSerializable(s)),s);
   const signature=stateIds.get(s)+'|'+snapshot;
   return C.task((automatic?'martial-auto-quote|':'martial-preview|')+key+'|'+signature,()=>previewSteps(s,key,automatic));
 });}
 // H = m + m*S/(n-S), S = sum((x-m)/x). Keep the premium separate
 // so even a small difference in signed tails can raise the threshold.
 function harmonicInput(values,halfPremium=false,live=false){
  const m=values.reduce(min);
  if(!positive(m))return zero();
  // Only compact, single-word divisors can safely stay rational through
  // the sum. Two long exact denominators can exceed the ledger digit limit.
  const ratio=(a,b)=>!b.tail.length&&W.Core.AmountProducts.termCount(A.wordView(b))===1?A.divide(a,b):product([a],[b]);
  let sum=zero();
  for(const x of values){
   if(x!==m&&A.compare(x,m)>0){
    const difference=A.subtract(x,m);
    // A whole divisor uses the exact ratio above, never the rounded cell.
    const unit=live&&x.tail.length&&W.Core.AmountProducts.roundsComplementToOne(A.wordView(x),A.wordView(difference));
    sum=A.add(sum,unit?q(1):ratio(difference,x));
   }
  }
  if(!positive(sum))return m;
  const premium=A.multiply(m,ratio(sum,A.subtract(values.length,sum)));
  return A.add(m,halfPremium?A.divide(premium,2):premium);
 }
 // Only a live, private, free conversion may use a stock ceiling. With
 // identity gain modifiers the remaining googol pricing can only reduce
 // the target (free prefix + at most the remaining budget). The complete
 // signed quantities, including all already crossed bands, decide the test.
 const covered=Symbol('free conversion already covered');
 function stockCeiling(s,key,free,current){
  const m=M(),R=W.Core.Runtime;
  // Body follows the same price law only without Myriad Forms or
  // any other amplification. Heart still has separate spending rewards.
  if(!free || !['qi','body','soul'].includes(key) || !A.enabled() || B.coordinateArithmetic.active() ||
     !R.isProjection() || R.getMathPolicy()!==R.MathPolicy.ONLINE_EXACT ||
     s.activeChallenge || m.gainExponent(s,key)!==1 || m.humanGainRule(s,key) ||
     s.meta.challenges.dragonlessBestHeart ||
     W.Core.Penalties.cultivationGainExponent(s)!==1)return null;
  return current;
 }
 function coveredByStock(prefix,upper,current,factor=1){
  // This bound is on the unboosted target. A contract can make it payable.
  try{return A.compare(W.Cultivation.Science.scaleGain(A.add(prefix,upper),factor),current)<=0;}
  catch(error){if(optionalPrecisionCodes.has(error?.code))return false;throw error;}
 }
 function adjustedGain(s,key,base){
  const m=M();
  const boosted=m.applyDragonlessReward(s,key,m.humanGain(m.powerGain(base,m.gainExponent(s,key)),m.humanGainRule(s,key)));
  return W.Core.Penalties.cultivationGain(s,boosted);
 }
 // For an unpaid automatic target the solver's prefix + first upper
 // endpoint bounds the base. Apply all monotone modifiers in game order.
 // The end-stock price can only reduce the award. Require a factor of
 // two of spare inventory, so a close boundary always gets a full quote.
 function dualStockProof(s,key,free,current,priceGroup){
  const R=W.Core.Runtime;
  if(!free||!s.cultivation.additional?.length||s.activeChallenge||!A.enabled()||
     B.coordinateArithmetic.active()||!R.isProjection()||
     R.getMathPolicy()!==R.MathPolicy.ONLINE_EXACT)return null;
  return (prefix,upper)=>{
   try{
    const gain=adjustedGain(s,key,A.add(prefix,upper));
    const target=W.Cultivation.Science.contractGain(s,gain);
    if(A.compare(target,0)<=0)return false;
    if(A.compare(A.scale(target,2),current)<=0)return true;
    return W.Core.Penalties.freeTargetCovered(key,gain,current,s,
      W.Cultivation.Science.contractMultiplier(s.cultivation.systems.science),priceGroup);
   }catch(error){if(optionalPrecisionCodes.has(error?.code))return false;throw error;}
  };
 }
 // Only the support-dependent input can be reused. The existing bounded
 // numerical scope compares complete words and prepared rational rows, and
 // rejects partial work. Pricing, current stock and grants stay per offer.
 function harmonicInvestment(key,inputs,scope){
  const heart=key==='heart';
  const proof=incomeScopes.get(scope)?.acquire(heart?'heartInput':'soulInput',[],
   heart?[inputs.qi,inputs.body]:[inputs.qi,inputs.body,inputs.heart]);
  if(proof?.value)return proof.value;
  const value=heart?A.divide(harmonicInput([inputs.qi,inputs.body]),5):
   harmonicInput([A.divide(inputs.qi,10),A.divide(inputs.body,10),inputs.heart],true,
    !!scope&&W.Core.Runtime.getMathPolicy()===W.Core.Runtime.MathPolicy.ONLINE_EXACT);
  proof?.save(value);
  return value;
 }
 function* previewSteps(s,key,automatic,privateAttempt=false,priceGroup=null,incomeScope=null,freeBalance=null,consumer=null){
  const m=M(),initial=()=>{const result=emptyPreview(key);
   if(!m.active(s)||!m.resourceKeys.includes(key))return {result};
   const free=m.freeConversion(s,key), inputs=free ? {} : result.costQuantities;
   const read=free&&freeBalance;
   let input;
   if(key==='qi'||key==='body'){
    const k=key==='qi'?'joules':'power';
    inputs[k]=read?read(k):core(s,k);
    input=A.divide(inputs[k],key==='qi'?10000:1000);
   }else{
    for(const k of key==='heart'?['qi','body']:['qi','body','heart']){
     const value=read?read(k):stock(s,k);
     inputs[k]=key==='heart'&&!free&&m.harmony(s)?A.subtract(value,min(value,supportStock(s,'heart'))):value;
    }
    input=harmonicInvestment(key,inputs,free&&privateAttempt&&!s.activeChallenge?incomeScope:null);
   }
   const exponent=key==='qi'||key==='body'?m.conversionExponent(s):key==='soul'?m.soulExponent(s):B.ONE;
   const efficiency=m.efficiency(s,key),investment=A.multiply(input,efficiency),current=read?read(key):stock(s,key);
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
  let base=zero();
  const hasInput=yield ()=>positive(input);
  if(hasInput){
   base=yield ()=>{
    const startHead=A.project(start),investmentHead=A.project(investment);
    const useStart=B.gte(startHead,investmentHead),reference=useStart?start:investment;
    const proof=(useStart?startHead:investmentHead).layer>=3?integralInputs(s,key,investment,1,1):null;
    return coarseGainCell(start,exponent,proof,1,false,false,reference);
   };
   if(base==null){
    if(privateAttempt){
     // Keep the original rows and remaining investment on the quote's
     // iterator. A resumed slice need not rebuild or serialize them.
     const rows=yield ()=>thresholds(s,key,free?freeBalance:null);
     const ceiling=yield ()=>stockCeiling(s,key,free,current);
     const contractFactor=ceiling?W.Cultivation.Science.contractMultiplier(s.cultivation.systems.science):1;
     const dualProof=ceiling?null:dualStockProof(s,key,free,current,priceGroup);
     // Only the numerical coefficients and fixed tier costs are reusable.
     // Start, thresholds, remaining budget and stock checks belong to this offer.
     base=yield* balancedStages(s,key,start,investment,exponent,rows,false,free?incomeScope:null,{ceiling,contractFactor,dualProof});
     if(base===covered){
      result.consumed=result.costs;
      result.heartRewards={qi:B.ZERO,body:B.ZERO};
      result.reason='已达到当前兑换上限';
      return result;
     }
    }else base=yield ()=>balanced(s,key,start,investment,exponent);
   }
  }
  const adjusted=yield ()=>adjustedGain(s,key,base);
  // The private quote owns an unchanged pre-conversion state across slices.
  // Keep its completed price probes until this quote is closed or committed.
  const priced=yield (privateAttempt?W.Core.Penalties.prepareGoogolGain(key,start,adjusted,s,free?priceGroup:null,free&&priceGroup?current:null):
   ()=>W.Core.Penalties.settleGoogolGain(key,start,adjusted,s));
  return yield ()=>{
   // Subtract only after all modifiers. Boosting a gap can overshoot the
   // target or leave another payable gap after every click.
   const target=W.Cultivation.Science.contractGain(s,priced);
   const reached=free && A.compare(target,current)<=0;
   const rawGain=free?(reached?zero():A.subtract(target,current)):target;
   const credit=m.creditableGain(current,rawGain);
   // Only a payable quote may spend its input. Keep the pre-precision
   // deposit for paid trades. A free quote merely fills a fixed target,
   // so revisiting the same target must never earn another remainder.
   const pool=privateAttempt&&!s.activeChallenge&&W.Core.ResourcePrecision?.active()&&
    W.Core.Runtime.getMathPolicy()===W.Core.Runtime.MathPolicy.ONLINE_EXACT&&!B.coordinateArithmetic.active()?
    W.Core.IncomePool:null;
   if(pool){
    const offer=pool.quoteIncrease(m.get(s).resources[key],current,credit,free,consumer);
    result.gainQuantity=offer.gain;
    result.allowed=hasInput&&positive(offer.gain);
    if(result.allowed)result.depositQuantity=offer.deposit;
   }else{
    result.gainQuantity=W.Core.ResourcePrecision?.increase(current,credit)??credit;
    result.allowed=hasInput&&positive(result.gainQuantity);
    if(result.allowed&&W.Core.ResourcePrecision?.active()){
     const entry=m.get(s).resources[key];
     result.depositQuantity=free?result.gainQuantity:credit;
     if(entry.incomePool?.amount){
      const deposit=result.depositQuantity;
      const parts=W.Core.IncomePool.amount(entry,'amount',current,A.add(current,deposit),deposit);
      result.gainQuantity=A.subtract(A.field(parts),current);
     }
    }
   }
   result.gain=A.project(result.gainQuantity);
   result.costs=Object.fromEntries(Object.entries(result.costQuantities).map(([k,v])=>[k,A.project(v)]));
   result.consumed=result.costs;
   result.reason=result.allowed?'':reached&&hasInput?'已达到当前兑换上限':
    positive(credit)?'本次兑换不足以增加库存，已保留投入':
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
 const incomeScopes=new WeakMap();
 // A Step owner may reuse raw integrals, upper endpoints and coefficients. Live modifiers, payments,
 // rounding and posting are outside this scope. No draft or iterator is kept.
 function createIncomeScope(){
  const P=W.Core.AmountProducts,entries=new Map(),gates=new Map();
  let coefficientHits=0,thresholdHits=0,hits=0,misses=0,paused=0,characters=0;
  function lookup(kind,p,seconds,bounded=false){
   if(!Number.isFinite(seconds)||seconds<=0||seconds>.1||p.integralInput||!Array.isArray(p.thresholds)||p.thresholds.length>2)return;
   const e=p.exponent;
   if(e!=null&&!Number.isFinite(e)&&!(B.isDecimal(e)&&e.isFinite()))return;
   const exponent=B.isDecimal(e)?[e.sign,e.layer,e.mag]:e;
   const powers=p.thresholds.map(t=>t.power);
   if(!powers.every(Number.isFinite))return;
   return acquire(kind,[seconds,bounded,exponent,powers],[p.current,p.base,...p.thresholds.map(t=>t.value)]);
  }
  function acquire(kind,parameters,inputs){
   const R=W.Core.Runtime;
   if(!C.isWorkActive()||!R.isProjection()||R.getMathPolicy()!==R.MathPolicy.ONLINE_EXACT||
      !W.Core.RankBudget.Budget.activeSession()||!A.enabled()||B.coordinateArithmetic.active())return;
   let gate=gates.get(kind);
   if(!gate){gate={attempts:0,hits:0,skip:0};gates.set(kind,gate);}
   if(gate.attempts===32){
    if(gate.hits<4)gate.skip=128;
    gate.attempts=gate.hits=0;
   }
   if(gate.skip){gate.skip--;paused++;return;}
   const words=[];
   let id=JSON.stringify([W.Core.Config.saveVersion,kind,parameters]);
   for(const input of inputs){
    if(!A.isCanonicalAmount(input))return;
    const text=A.wordView(input);
    if(text.length>32||text.some(v=>v.length>1024))return;
    const key=P.inputKey(text);
    if(key===null||key.length>2048)return;
    id+='|'+P.extended(text)+key;
    words.push(text);
   }
   const prior=entries.get(id);
   gate.attempts++;
   // Prepared rational rows may have the same printed words as a plain sum.
   if(prior&&words.every((v,i)=>v===prior.words[i]||
      !P.isPrepared(v)&&!P.isPrepared(prior.words[i])||P.samePreparedSum(v,prior.words[i]))){
    gate.hits++;
    if(kind==='coefficient')coefficientHits++;
    else if(kind==='thresholdCost')thresholdHits++;
    else hits++;
    entries.delete(id);entries.set(id,prior);
    return prior.upper?{upper:prior.value}:{value:prior.value};
   }
   misses++;
   const version=F.capacityVersion();
   return {save(value,upper=false){
    if(!A.isCanonicalAmount(value)||version!==F.capacityVersion()||entries.has(id))return;
    const result=A.wordView(value);
    if(result.length>32||result.some(v=>v.length>1024))return;
    const size=id.length+result.reduce((n,v)=>n+v.length,0);
    while(entries.size>=64||characters+size>131072){
     const first=entries.keys().next().value;
     characters-=entries.get(first).size;entries.delete(first);
    }
    entries.set(id,{value,upper,words,size});characters+=size;
   }};
  }
  const scope=Object.freeze({stats:()=>({entries:entries.size,characters,hits,coefficientHits,thresholdHits,misses,paused})});
  incomeScopes.set(scope,{lookup,acquire});
  return scope;
 }
 // Adjacent durations and even different resources can have the same
 // attenuation prefix. Do not retain a segment's mutable slope or price task.

 // A cell stores only the numerical result of coefficient / threshold^power.
 // Never cache stock, affordability or a mutable work object.
 const coefficientCells=new Map();
 function coefficientKey(x){
   const words=A.wordView(x);
   if(words.length!==1||words[0].length>70||!/^[-]?[1-9][0-9]*e-?[0-9]+$/.test(words[0]))return null;
   return words[0];
 }
 function* advanceCoefficient(coefficient,t,incomeScope){
  const a=coefficientKey(coefficient),b=coefficientKey(t.value);
  const id=a&&b&&Number.isFinite(t.power)?a+'|'+b+'|'+t.power:null;
  const proof=Number.isFinite(t.power)?incomeScopes.get(incomeScope)?.acquire(
   'coefficient',[t.power],[coefficient,t.value]):null;
  if(proof?.value)return proof.value;
  if(id&&coefficientCells.has(id)){
   const value=A.fromParts(0,[coefficientCells.get(id)]);proof?.save(value);return value;
  }

  const divisor=yield ()=>power(t.value,t.power);
  const next=yield ()=>product([coefficient],[divisor]);
  proof?.save(next);
  if(id){
    const cell=coefficientKey(next);
    if(cell){
     if(coefficientCells.size>=96)coefficientCells.delete(coefficientCells.keys().next().value);
     coefficientCells.set(id,cell);
    }
  }
  return next;
 }
 function naturalGain(profile,seconds,{frozen=false,conservative=false,incomeScope,changShengProgress,state,penaltyStrengthGroup,liveMartialBounds}={}){
  if(!profile||!profile.kinds||!positive(seconds))return zero();const full=profile.quantities||profile;
  if(conservative)return conservativeGain(profile,seconds,true);
  if(frozen)return A.multiply(full.rate??A.divide(full.base,naturalAttenuation(full.current,full.thresholds)),seconds);
  if(incomeScope&&changShengProgress&&C.isWorkActive()){
   // Exactly one ordinary Chang Sheng price per fixed-segment finish work.
   // A suspension resumes the generator instead of rebuilding its bands.
   return C.task('online-chang-sheng-integral',function*(){
    const proof=incomeScopes.get(incomeScope)?.lookup('changSheng',full,seconds);
    if(proof?.value)return proof.value;
    const bound=liveMartialBounds&&!profile.emperor ?
      (yield ()=>passiveBound(state,'changSheng',full,penaltyStrengthGroup,proof)):null;
    const reused=bound&&proof?.upper&&(yield ()=>tinyDeposit(bound,proof.upper));
    const gain=reused?deferredRoot:yield* naturalGainStages(full,seconds,incomeScope,proof?.upper?null:bound);
    if(gain===deferredRoot){
     changShengProgress.deferred=true;
     return zero();
    }
    proof?.save?.(gain);
    return gain;
   });
  }
  return finishStages(naturalGainStages(full,seconds));
 }
 function* naturalGainStages(full,seconds,incomeScope,bound=null){
   let budget=yield ()=>A.multiply(full.base,seconds),value=q(full.current),gained=zero(),attenuation=0,coefficient=q(1);
   for(const t of full.thresholds){
    if(yield ()=>A.compare(value,t.value)<0){
     const delta=yield ()=>A.subtract(t.value,value);
     const part=yield ()=>segment(value,1,attenuation,coefficient,true);
     const cost=yield ()=>part.cost(delta);
     if(yield ()=>A.compare(budget,cost)<0){
      const grant=yield ()=>attenuation?solve(part,budget,delta):min(delta,budget);
      return yield ()=>A.add(gained,grant);
     }
     budget=yield ()=>A.subtract(budget,cost);gained=yield ()=>A.add(gained,delta);value=q(t.value);
    }
    attenuation+=t.power;
    coefficient=yield* advanceCoefficient(coefficient,t,incomeScope);
   }
   if(!(yield ()=>positive(budget)))return gained;
   const last=yield ()=>segment(value,1,attenuation,coefficient,true);
   const award=yield ()=>solve(last,budget,null,null,value===full.current?bound:null);
   if(award===deferredRoot)return award;
   return yield ()=>A.add(gained,award);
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
 function heartRewards(s,n,spent){
  const rewards={qi:zero(),body:zero()},m=M();
  if(!m.active(s)||!positive(spent??0))return rewards;
  const candidate={...s,cultivation:{...s.cultivation,systems:{...s.cultivation.systems,martial:n}}};
  // The debit, unlike a wind/cloud receipt, contains no production bonus.
  for(const [key,ability] of [['qi','tianMo'],['body','ciHang']])if(m.level(candidate,ability)){
   const base=W.Core.Penalties.cultivationGain(s,A.multiply(A.scale(spent,10),m.acquisitionMultiplier(candidate,key)));
   const gain=m.changShengGain({emperor:m.emperorActive(s),kinds:1,base,current:stock(candidate,key),thresholds:thresholds(candidate,key)},1,{resource:key,state:candidate});
   rewards[key]=W.Cultivation.Science.contractGain(s,gain);
  }
  return rewards;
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
  return finishStages(naturalAwardStages(s,key,base,frozen,conservative));
 }
 function* naturalAwardStages(s,key,base,frozen,conservative=false,quotedStock,incomeScope=null){
  const current=quotedStock??(yield ()=>stock(s,key));
  if(conservative)return yield ()=>conservativeGain({base,current,thresholds:thresholds(s,key)},1,true);
  if((yield ()=>A.project(current).layer)>=3){
   const inputs=yield ()=>integralInputs(s,key,base,1,q(1));
   const cell=yield ()=>coarseGainCell(current,B.ONE,inputs,1,frozen,true);
   if(cell!==null)return cell;
  }
  const rows=yield ()=>thresholds(s,key);
  const profile={kinds:1,base,current,thresholds:rows};
  if(frozen||!C.isWorkActive())return yield ()=>naturalGain(profile,1,{frozen});
  // A private wind/cloud link can reuse a completed threshold coefficient.
  // Never reuse the start stock, crossing decision, budget or awarded gain.
  return yield* naturalGainStages(profile,1,incomeScope);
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
 function* passiveGainStages(profile,seconds,{frozen=false,state=W.Core.Runtime.getState(),penaltyStrengthGroup,income=null,deferred=null,incomeScope,liveMartialBounds}={}){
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
   const proof=incomeScopes.get(incomeScope)?.lookup(key,p,seconds,!!deferred);
   if(proof?.value)gain=proof.value;
   else gain=yield ()=>coarseGainCell(p.current,p.exponent,p.integralInput,seconds);
   if(gain==null){
    const bound=liveMartialBounds&&deferred?(yield ()=>passiveBound(state,key,p,penaltyStrengthGroup,proof)):null;
    if(bound&&proof?.upper&&(yield ()=>tinyDeposit(bound,proof.upper))){
     deferred.push(key);
     result[key]=zero();
     continue;
    }
    const investment=yield ()=>A.multiply(p.base,seconds);
    pricing=true;
    const defer=deferred&&(yield ()=>canDeferPassive(key,p,seconds,state))?seconds:0;
    if(C.isWorkActive()&&p.thresholds){
     gain=yield* balancedStages(null,key,p.current,investment,p.exponent,p.thresholds,defer,incomeScope,null,proof?.upper?null:bound);
    }else gain=yield ()=>balanced(null,key,p.current,investment,p.exponent,p.thresholds,defer);
    pricing=false;
    if(gain!=null&&gain!==deferredRoot)proof?.save?.(gain);
    if(gain===deferredRoot||defer&&gain===null){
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
 function resolvePassive(gains,deferred,profile,seconds,state,live,income=null,factor=1){
  let resolved=gains;
  for(const key of deferred){
    try{
     const current=stock(live,key);
     if(M().truncatesSubunit(current)||
        (truncatesTinyTowerGain(profile[key].current)&&truncatesTinyTowerGain(current)))continue;
    }
   catch(error){if(!optionalPrecisionCodes.has(error?.code))throw error;}
   if(resolved===gains)resolved={...gains};
   const replay={[key]:profile[key]};
   const stages=()=>passiveGainStages(replay,seconds,{state,income});
   // Each asynchronous replay owns a private work object. Never reuse its
   // state-dependent penalty or its result across separate sync quotes.
   const raw=(C.isWorkActive()?C.task('passive-full|'+key,stages):finishStages(stages()))[key];
   resolved[key]=factor===1?raw:W.Simulation.Compensation.scale(key,raw,factor);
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
 W.Cultivation.MartialAmount=Object.freeze({createIncomeScope,truncatesTinyTowerGain,capturePassive,passiveGains,passiveGainStages,resolvePassive,stock,core,potential,thresholds,emptyPreview,preview,createAutomaticQuoteWork,naturalAward,naturalAwardStages,naturalGain,naturalRate,capture,heartRewards});
}(window.WIS));
