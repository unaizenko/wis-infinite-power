(function definePenalties(WIS) {
  "use strict";

  const CONFIG = WIS.Core.Config.googolPenalty;
  const { BN, ZERO, ONE, add, sub, mul, div, pow, pow10, log10, max, gt } = WIS.Core.BigNum;
  const RESOURCE_ALIASES = Object.freeze({ j: "joules", joules: "joules" });
  const thresholdLog10 = log10(CONFIG.threshold);

  function resourceKey(resource) {
    const key = String(resource || "");
    return RESOURCE_ALIASES[key] || key;
  }

  let preparedStrength=null;
  function prepareImmutableScope(currentState){
    const R=WIS.Core.Runtime;if(currentState===R.state)currentState=R.getState();if(!WIS.Core.Amount?.enabled()||!R.isEvaluating()||R.getState()!==currentState)throw Object.assign(Error('Penalty preparation needs its immutable evaluation owner'),{code:'amount-work-stale'});
    const policy=R.getMathPolicy(),strength=Object.freeze(BN(String(getGoogolPenaltyStrength(currentState))));
    return Object.freeze({run(callback){
      if(!R.isEvaluating()||R.getState()!==currentState||R.getMathPolicy()!==policy)throw Object.assign(Error('Prepared penalty owner changed'),{code:'amount-work-stale'});
      const previous=preparedStrength;preparedStrength={state:currentState,policy,strength};try{return callback();}finally{preparedStrength=previous;}
    }});
  }
  function getGoogolPenaltyStrength(currentState = WIS.Core.Runtime?.getState?.()) {
    if(currentState===WIS.Core.Runtime?.state)currentState=WIS.Core.Runtime.getState();
    if(preparedStrength?.state===currentState&&preparedStrength.policy===WIS.Core.Runtime.getMathPolicy())return preparedStrength.strength;
    const registeredMultiplier = typeof WIS.Core.Effects?.product === "function"
      ? WIS.Core.Effects.product("googolPenalty", "strengthMultiplier", currentState)
      : ONE;
    return max(ZERO, mul(CONFIG.defaultStrength, registeredMultiplier));
  }

  let leftBoundary=null;
  function withGoogolPenaltyLeftLimit(resource,amount,callback){
    const previous=leftBoundary;leftBoundary={resource:resourceKey(resource),amount:WIS.Core.Amount?.isAmount(amount)?WIS.Core.Amount.from(amount):BN(amount)};
    try{return callback();}finally{leftBoundary=previous;}
  }

  const fractionalPower=(unit,decimals)=>WIS.Core.CertifiedRankMath.fractionalPower(unit,decimals);

  // A layer-two production rate is defined by its canonical decimal
  // coordinate m. Bound 10^m, then 10^fraction, without materializing
  // the actual wallet. Both sides must select the same 72-digit word.
  function scienceRateWord(m){
    const inverse=m<0;m=Math.abs(m);
    const [order,dec='']=String(m).split('.');
    if(!(m>=15&&m<4096))throw Error('科幻生产指数超出当前保存协议');
    if(!dec)return (inverse?'1e-':'1e')+10n**BigInt(order);
    function run(g){let p;do{p=g.next();}while(!p.done);return p.value;}
    for(const places of [88,128,192]){
      const unit=10n**BigInt(places),z=run(fractionalPower(unit*10n**BigInt(order),dec));
      const e=z.lo/unit;if(z.hi/unit!==e)continue;
      const sig=(v,side)=>run(fractionalPower(10n**80n,(v%unit).toString().padStart(places,'0')))[side]/1000000000n;
      if(inverse&&(z.lo%unit===0n||z.hi%unit===0n))continue;
      const a=sig(inverse?unit-z.hi%unit:z.lo,'lo'),b=sig(inverse?unit-z.lo%unit:z.hi,'hi');
      if(a===b)return a+'e'+(inverse?-e-72n:e-71n);
    }
    throw Error('科幻生产倍率未能确定舍入边界');
  }
  // Only project the already certified integer, never the wallet or the
  // comparison itself. Plain integers beyond Number.MAX_VALUE parse as zero
  // in the compatibility adapter. Round the full significand exactly once.
  function stepValue(count){
    const text=String(count);
    if(text.length<309||text.length===309&&Number.isFinite(Number(text)))return BN(text);
    if(!/^[1-9]\d+$/.test(text))throw Error('Invalid B6 decade count');
    return BN(Number(text[0]+'.'+text.slice(1))+'e'+(text.length-1));
  }
  // For a layer-two anchor 10^(10^m), the count is
  // floor((10^m + log10(relative) - origin)/10). At m >= 480 a
  // relative correction bounded by 1000, including a one-step left limit,
  // changes the normalized significand by less than 10^-40. Certify the
  // projected step count at both endpoints. Never derive a payment
  // boundary or an exact integer count from this projection.
  function* projectedSteps(stock,amount){
    const A=WIS.Core.Amount;
    const relative=yield ()=>A.divide(stock,A.from(amount));
    if((yield ()=>A.compare(relative,'1e-1000'))<0||
       (yield ()=>A.compare(relative,'1e1000'))>0)return null;
    if(amount.layer>2)return div(log10(amount),10);
    const [order,digits='']=String(amount.mag).split('.');
    const scale=10n**40n;
    const {lo,hi}=yield* fractionalPower(scale,digits);
    const a=Number((lo-1n)+'e-40'),b=Number((hi+1n)+'e-40');
    if(a!==b)return null;
    return BN(a+'e'+(Number(order)-1));
  }
  function projectedDecade(stock,amount,origin){
    if(amount.layer<2||amount.mag<0||amount.layer===2&&amount.mag<480||origin!==100||
       !WIS.Core.Amount.wordView(stock).some(w=>!/^[-+]?\d/.test(w)))return null;
    const C=WIS.Core.CertifiedRankMath;
    return C.withWork(()=>C.task('googol-projected-steps|'+JSON.stringify(WIS.Core.Amount.wordView(stock)),
      ()=>projectedSteps(stock,amount)));
  }

  const towerCoordinates = new Map();
  function* towerDecade(magnitude, places) {
    const key = magnitude + '|' + places;
    if (towerCoordinates.has(key)) return towerCoordinates.get(key);
    const [orderText, decimals = ''] = String(magnitude).split('.');
    const order = BigInt(orderText), guard = 10n**BigInt(places);
    const {lo,hi}=yield* fractionalPower(guard*10n**order,decimals);
    const base = lo / (10n * guard) * 10n;
    const result = {base, lo:lo-base*guard, hi:hi-base*guard};
    if (towerCoordinates.size >= 8) towerCoordinates.delete(towerCoordinates.keys().next().value);
    towerCoordinates.set(key,result);
    return result;
  }

  function* largeDecade(stock, projected, origin, through=null) {
    const A = WIS.Core.Amount, C = WIS.Core.CertifiedRankMath;
    const anchor = A.from(projected), relative = yield ()=>A.divide(stock,anchor);
    // An integral tower is an exact power of 10^10, even when its exponent
    // cannot be expanded into an Amount literal. Compare the whole remainder
    // against decimal factors of that anchor to retain both sides of a boundary.
    const symbolic = !through && (projected.layer > 2 || projected.mag >= 8192-32-8 ||
      projected.mag>=4096&&Number.isInteger(projected.mag));
    if (symbolic && !Number.isInteger(projected.mag)) return null;
    const endpoint=through ? yield ()=>A.divide(through,anchor) : null;
    const relativeLog = yield ()=>log10(A.project(relative)).toNumber();
    if (!Number.isSafeInteger(Math.floor(relativeLog))) return null;
    for (const places of [32,80,160,320,512]) {
      const c = C.context(places);
      const coordinate = symbolic ? {base:0n,lo:0n,hi:0n} : yield* towerDecade(projected.mag,places);
      const factor = coordinate.lo===0n && coordinate.hi===0n ? c.fraction(1n) : yield ()=>c.pow10({lo:coordinate.lo,hi:coordinate.hi});
      const lower = yield ()=>A.multiply(relative,factor.lo+'e-'+places);
      const upper = yield ()=>A.multiply(relative,factor.hi+'e-'+places);
      let offset = BigInt(Math.floor(relativeLog / 10))*10n;
      // The estimate omits the anchor's last decade. Certify both endpoints
      // against the full stock before accepting the bucket or its left limit.
      for (let attempt=0;attempt<4;attempt++) {
        const threshold='1e'+offset, next='1e'+(offset+10n);
        const lowSide=yield ()=>A.compare(lower,threshold);
        if(lowSide<0 && (yield ()=>A.compare(upper,threshold))<0){offset-=10n;continue;}
        if((yield ()=>A.compare(lower,next))>=0){offset+=10n;continue;}
        if(lowSide<0 || (yield ()=>A.compare(upper,next))>=0)break;
        if(endpoint){
          // Both values use exactly the same anchor. The stock is proven in
          // [threshold,next). A complete upper endpoint no higher than next
          // cannot cross it, so this segment can use its usual refinement.
          const highEnd=yield ()=>A.multiply(endpoint,factor.hi+'e-'+places);
          if((yield ()=>A.compare(highEnd,next))<=0)return true;
          const lowEnd=yield ()=>A.multiply(endpoint,factor.lo+'e-'+places);
          if((yield ()=>A.compare(lowEnd,next))>0)return false;
          break;
        }
        const lowerExact=lowSide===0 && (yield ()=>A.compare(upper,threshold))===0;
        const exponent=coordinate.base+offset;
        if(symbolic)return {steps:div(log10(projected),10),atBoundary:lowerExact,
          next:yield ()=>A.multiply(anchor,next)};
        const count=(exponent-BigInt(origin))/10n;
        return {count:String(count),steps:stepValue(count),atBoundary:lowerExact,
          nextExponent:exponent+10n};
      }
    }
    return null;
  }

  function googolDecade(stock,projected,origin) {
    const A=WIS.Core.Amount,C=WIS.Core.CertifiedRankMath;
    // Reserve one normal proof interval (32 decimal places) beyond the
    // integer log coordinate before comparing adjacent decade boundaries.
    // A previously computed boundary can carry an exact +1 or -1 tail.
    // Use the split term only as an anchor until both sides are certified.
    const split=projected.layer===2&&projected.mag>=4096&&WIS.Core.AmountProducts.widePowerAnchor(A.wordView(stock));
    if(split){
      const base=BigInt(origin);
      let count=(split.exponent-base)/10n,exponent=base+10n*count;
      if(split.exact)return {count:String(count),steps:stepValue(count),atBoundary:exponent===split.exponent,nextExponent:exponent+10n};
      const compare=e=>A.compare(stock,WIS.Core.AmountProducts.widePowerOfTen(e));
      let side=compare(exponent);
      if(side<0){exponent-=10n;count--;side=compare(exponent);}
      if(side>=0&&compare(exponent+10n)<0)return {count:String(count),steps:stepValue(count),atBoundary:side===0,nextExponent:exponent+10n};
    }
    const wide = projected.layer>2 && projected.mag>0 ||
      projected.layer===2 && Math.ceil(projected.mag)+32>=512;
    // Literal decimal exponents already encode their full integer part. Keep
    // using that exact coordinate, in particular for a computed boundary ±1.
    const canAnchor=projected.layer>=2&&projected.mag>0&&
      A.wordView(stock).some(word=>!/^[-+]?\d/.test(word));
    const anchored=()=>C.withWork(()=>C.task('googol-tower-decade|'+JSON.stringify(A.wordView(stock)),
      ()=>largeDecade(stock,projected,origin)));
    if(wide&&canAnchor){
      const result=anchored();
      if(result)return result;
    }
    let count;
    try{count=WIS.Core.AmountFormulas.logarithmBucket(stock,origin,10);}
    catch(error){
      // A near-boundary comparison can run out of precision even earlier.
      // Retry only this unproved comparison, never cancellation or stale work.
      if(!canAnchor||wide||error.code!=='amount-unresolved'||error.message!=='Product comparison unresolved')throw error;
      const result=anchored();
      if(!result)throw error;
      return result;
    }
    const exponent=BigInt(origin)+10n*BigInt(count);
    return {count,steps:stepValue(count),atBoundary:leftBoundary!==null && A.compare(stock,'1e'+exponent)===0,
      nextExponent:exponent+10n};
  }

  function evaluateGoogolPenalty(resource, currentAmount, currentState = WIS.Core.Runtime?.getState?.(), includeDetails) {
    const key = resourceKey(resource);
    const baseQ = CONFIG.resources[key];
    const strength = getGoogolPenaltyStrength(currentState);
    if (!baseQ) {
      if (!includeDetails) return ONE;
      return Object.freeze({ resource: key, baseQ: ONE, excess: ZERO, strength, highScaleStrength: ONE, multiplier: ONE, active: false });
    }
    const A=WIS.Core.Amount,whole=A?.isAmount(currentAmount)?A.from(currentAmount):null;
    const amount = whole?A.project(whole):max(ZERO, BN(currentAmount));
    const aboveThreshold = whole?A.compare(whole,CONFIG.threshold)>0:gt(amount, CONFIG.threshold);
    const delayed=WIS.Meta.Infinity?.has(currentState,'B6')===true;
    // A full B6 stock takes its multiplier entirely from the certified decade.
    // Its continuous logarithms are only needed when displaying the excess.
    let amountLog10=thresholdLog10,excess=ZERO;
    if(aboveThreshold && (includeDetails || !delayed || !whole)){
      amountLog10=whole?WIS.Core.AmountFormulas.log10(whole):log10(amount);
      excess=whole?WIS.Core.AmountFormulas.logRatio(whole,CONFIG.threshold):max(ZERO,sub(amountLog10,thresholdLog10));
    }
    let penaltySteps;
    let penaltyCount=null;
    if(delayed&&whole){
      const origin=thresholdLog10.toNumber();
      // A multiplier needs no materialized count. Details keep exact
      // counts whenever the boundary can be represented in this format.
      const projected=(!includeDetails||(amount.layer>2||amount.mag>=4096)&&!Number.isInteger(amount.mag))&&
        projectedDecade(whole,amount,origin);
      const decade=projected?{steps:projected}:googolDecade(whole,amount,origin);
      penaltyCount=decade.count;
      penaltySteps=decade.steps;
      if(leftBoundary?.resource===key && decade.atBoundary && A.compare(whole,leftBoundary.amount)===0 && gt(penaltySteps,0))
        penaltySteps=decade.count===undefined ? sub(penaltySteps,1) : stepValue(BigInt(decade.count)-1n);
    }else{
      penaltySteps=delayed?div(excess,10).floor():excess;
      if(delayed && leftBoundary?.resource===key && (A?.isAmount(leftBoundary.amount)?A.compare(amount,leftBoundary.amount)===0:amount.eq(leftBoundary.amount)) &&
         div(excess,10).eq(penaltySteps))penaltySteps=max(ZERO,sub(penaltySteps,1));
    }
    const evaluatedLog=delayed?add(thresholdLog10,mul(penaltySteps,10)):amountLog10;
    return evaluateMultiplier(baseQ,penaltySteps,strength,evaluatedLog,aboveThreshold,includeDetails,key,excess,penaltyCount);
  }
  function evaluateMultiplier(baseQ,penaltySteps,strength,evaluatedLog,aboveThreshold,includeDetails,key,excess,penaltyCount){
    // B6 holds both the penalty count and high-scale strength until the next
    // full ten-order boundary. Other players retain the continuous formula.
    const highScaleStrength = aboveThreshold
      ? pow(CONFIG.highScaleBase, log10(div(evaluatedLog, thresholdLog10))) : ONE;
    const active = gt(penaltySteps, ZERO) && gt(strength, ZERO);
    const multiplier = active ? pow(baseQ, mul(mul(penaltySteps, strength), highScaleStrength)) : ONE;
    if (!includeDetails) return multiplier;
    return Object.freeze({ resource: key, baseQ, excess, penaltySteps, ...(penaltyCount===null?{}:{penaltyCount}), strength, highScaleStrength, multiplier, active });
  }

  function nextGoogolPenaltyBoundary(resource,currentAmount,currentState,through=null) {
    if(!CONFIG.resources[resourceKey(resource)] || !WIS.Meta.Infinity?.has(currentState,'B6'))return null;
    const A=WIS.Core.Amount;
    if(A?.isAmount(currentAmount)){
      const amount=A.from(currentAmount);
      const projected=A.project(amount);
      // The next exponent can exceed the 4096-digit wallet format while
      // a bounded interval proof still fits the 8192-digit numeric kernel.
      // Never infer an interval from the two display values alone.
      if(through&&projected.layer===2&&projected.mag>=4096&&!Number.isInteger(projected.mag)&&
         projected.mag<8192&&!WIS.Core.AmountProducts.widePowerAnchor(A.wordView(amount))&&
         A.compare(through,amount)>=0){
        const C=WIS.Core.CertifiedRankMath;
        const contained=C.withWork(()=>C.task('googol-contained|'+JSON.stringify([A.wordView(amount),A.wordView(through)]),
          ()=>largeDecade(amount,projected,thresholdLog10.toNumber(),through)));
        if(contained===true)return null;
      }
      const decade=googolDecade(amount,projected,thresholdLog10.toNumber());
      return decade.next || A.from(WIS.Core.AmountProducts.widePowerOfTen(decade.nextExponent));
    }
    const exponent=log10(max(CONFIG.threshold,currentAmount));
    const steps=div(max(ZERO,sub(exponent,thresholdLog10)),10).floor();
    const boundary=pow10(add(thresholdLog10,mul(add(steps,1),10)));
    return gt(boundary,currentAmount)?boundary:null;
  }

  function googolPenaltyDetails(resource, currentAmount, currentState) {
    return evaluateGoogolPenalty(resource, currentAmount, currentState, true);
  }

  function multiplierForTowerInterval(resource,bounds,scale,currentState){
    if(leftBoundary!==null||!WIS.Meta.Infinity.has(currentState,'B6'))return null;
    const key=resourceKey(resource),baseQ=CONFIG.resources[key],origin=thresholdLog10.toNumber();
    if(!baseQ||!Number.isSafeInteger(origin)||bounds.lo<=BigInt(origin)*scale)return null;
    const bucket=x=>(x-BigInt(origin)*scale)/(10n*scale);
    const count=bucket(bounds.lo);
    if(count!==bucket(bounds.hi))return null;
    const strength=getGoogolPenaltyStrength(currentState),penaltySteps=stepValue(count);
    return evaluateMultiplier(baseQ,penaltySteps,strength,add(thresholdLog10,mul(penaltySteps,10)),true);
  }
  function googolPenaltyMultiplier(resource, currentAmount, currentState) {
    return evaluateGoogolPenalty(resource, currentAmount, currentState, false);
  }

  // A canonical decimal wallet under B6 needs only the exact decade for
  // its multiplier. Left limits, full details and continuous rates still
  // take the complete amount through the normal proof.
  function applyDecimalGoogolPenalty(resource,text,rate,state){
    const D=WIS.Cultivation.ScienceEconomy,key=resourceKey(resource);
    const origin=thresholdLog10.toNumber(),baseQ=CONFIG.resources[key];
    if(baseQ&&leftBoundary===null&&Number.isSafeInteger(origin)&&
       WIS.Meta.Infinity.has(state,'B6')&&D.money(text)&&!WIS.Core.Amount.isAmount(rate)){
      const dot=text.indexOf('.'),tier=WIS.Cultivation.ScienceTier;
      const order=tier?.compact(text)||WIS.Cultivation.ScienceLedger?.sparse(text)?
        tier.digits(text)-1n:BigInt((dot<0?text.length:dot)-1);
      if(order>origin){
        const steps=stepValue((order-BigInt(origin))/10n);
        const factor=evaluateMultiplier(baseQ,steps,getGoogolPenaltyStrength(state),
          add(thresholdLog10,mul(steps,10)),true,false,key);
        return mul(max(ZERO,BN(rate)),factor);
      }
    }
    return applyGoogolPenalty(resource,D.exact(text),rate,state);
  }

  function applyQuantityGoogolMultiplier(rate,factor,bounded=false){
    if(bounded)return WIS.Core.Amount.from(WIS.Core.AmountFormulas.boundedProductQuotient([rate,factor]));
    return factor.eq(1)?rate:WIS.Core.Amount.from(WIS.Core.AmountFormulas.productQuotient([rate,factor],[]));
  }

  function applyGoogolPenalty(resource, currentAmount, automaticRate, currentState,bounded=false) {
    const A=WIS.Core.Amount;if(A?.isAmount(automaticRate)){
      const key=resourceKey(resource),rate=A.from(automaticRate),same=!A.isAmount(currentAmount)&&currentState&&WIS.Core.BigNum.eq(currentAmount,currentState[key]),stock=A.isAmount(currentAmount)?A.from(currentAmount):same?WIS.Simulation.ResourceGroups.readExact(currentState,key):A.from(currentAmount),factor=googolPenaltyMultiplier(resource,stock,currentState);
      return applyQuantityGoogolMultiplier(rate,factor,bounded);
    }
    return mul(max(ZERO, BN(automaticRate)), googolPenaltyMultiplier(resource, currentAmount, currentState));
  }

  // A martial award has one price. Preserve the free allowance, then charge
  // the multiplier of the resulting resource inventory.
  // Using the affordable END size prevents a single large conversion from
  // skipping the penalty, without an unbounded integration inside a UI quote.
  function settleGoogolGain(resource, current, gain, owner, {frozen=false}={}) {
    return settleGoogol(resource,current,gain,owner,frozen,null);
  }

  // A yielded passive-income proof retries its thunk with the same frozen
  // owner and complete Amounts. Only this thunk owns its completed prices.
  function prepareGoogolGain(resource,current,gain,owner,strengthGroup=null,stockHint=null) {
    const completed={probes:[],strengthGroup,stockHint};
    return ()=>settleGoogol(resource,current,gain,owner,false,completed);
  }

  // The smooth projected cost at tower magnitudes is suitable for a secant
  // estimate. This returns a hint only; it cannot certify an affordable gain.
  function projectedGainMagnitude(layer,highMag,budgetMag,price,stock=null){
    const B=WIS.Core.BigNum;
    const needed=mag=>{
      const amount=B.Decimal.fromComponents(1,layer,mag);
      const cost=B.div(amount,price(amount));
      return cost.sign>0 && cost.layer===layer?cost.mag:NaN;
    };
    // Adding a smaller layer-two amount to this stock keeps the
    // projected price flat. Start the secant at the last such point
    // when it is inside the original interval. Only the hint changes.
    const edge=layer===2&&stock?.sign===1&&stock.layer===2&&stock.mag>=30&&
      stock.mag<highMag&&stock.mag>highMag-.01;
    let previous=layer===1?highMag*.99:edge?stock.mag:highMag-.01, guess=highMag;
    let previousCost=needed(previous),cost=needed(guess);
    for(let i=0;i<4 && cost!==previousCost;i++){
      const next=guess+(budgetMag-cost)*(guess-previous)/(cost-previousCost);
      if(!(next>0 && next<=highMag) || next===guess)break;
      previous=guess;
      previousCost=cost;
      guess=next;
      cost=needed(next);
    }
    return guess;
  }

  // The charged balance never receives more than the first, unrefined
  // price. Only accept a certified reciprocal tower, with no free prefix.
  function tinyGoogolBound(resource,current,upper,owner,strengthGroup){
    const proof={firstOnly:true,strengthGroup};
    settleGoogol(resource,current,upper,owner,false,null,proof);
    return proof.tiny===true;
  }

  // An automatic free target starts at zero. If even a lower endpoint
  // cannot be bought with the upper budget, every higher price fails too.
  // The projected cell only chooses a probe. Both inequalities below use
  // complete Amounts, including B6's usual left-side price.
  function freeTargetCovered(resource,budget,stock,owner,factor,strengthGroup=null){
    const A=WIS.Core.Amount,B=WIS.Core.BigNum,v=A.project(stock);
    if(v.sign!==1||v.layer!==2||v.mag<20||!(factor>=1&&Number.isFinite(factor)))return false;
    const probe=A.from(B.Decimal.fromComponents(1,2,v.mag-.01));
    if(A.compare(A.scale(probe,factor),stock)>=0)return false;
    const proof={probe,strengthGroup};
    settleGoogol(resource,A.from(0),budget,owner,false,null,proof);
    return proof.covered===true;
  }

  function settleGoogol(resource,current,gain,owner,frozen,completed,proof=null) {
    const A=WIS.Core.Amount, B=WIS.Core.BigNum, exact=!!A?.isAmount(gain);
    const plus=exact?A.add:B.add, minus=exact?A.subtract:B.sub;
    const compare=exact?A.compare:(a,b)=>B.BN(a).cmp(b);
    if(compare(gain,0)<=0 || compare(frozen?current:plus(current,gain),CONFIG.threshold)<=0)return gain;
    let free, start=current, budget=gain, delayed;
    return WIS.Core.Runtime.withEvaluationState(owner,()=>{
      delayed=WIS.Meta.Infinity?.has(owner,'B6')===true;
      if(!frozen){
        const threshold=exact?A.from(CONFIG.threshold):CONFIG.threshold;
        const anchor=nextGoogolPenaltyBoundary(resource,threshold,owner)??threshold;
        free=exact?A.from(0):B.ZERO;
        if(compare(current,anchor)<0){
          free=minus(anchor,current);
          if(compare(gain,free)<=0)return gain;
          budget=minus(gain,free);
          start=anchor;
        }
      }
      const group=completed?.strengthGroup??proof?.strengthGroup;
      if(!group)return priceGain();
      // All members use one immutable step-start owner. Each price still owns
      // its resource, endpoint, boundary side and resumption history.
      if (group.scope == null) group.scope = prepareImmutableScope(owner);
      return group.scope.run(priceGain);
    });
    function priceGain(){
      function scale(value,factor){
        if(B.eq(factor,1))return value;
        if(!exact)return B.mul(value,factor);
        // Equal opposite tower coordinates cancel before composing the tails.
        if(factor.layer===2 && factor.mag<0){
          const divisor=B.div(1,factor);
          if(B.eq(A.project(value),divisor))return A.divide(value,divisor);
        }
        return A.from(WIS.Core.AmountFormulas.productQuotient([value,factor],[]));
      }
      function multiplier(stock){
        if(exact && delayed && A.project(stock).layer>=2){
          // B6's effective stock (including its left limit) lies between
          // stock/10 and stock. Bound its step count using complete input
          // logarithms. If both ends round identically the multiplier is
          // determined even when the exact bucket has trillions of digits.
          const F=WIS.Core.AmountFormulas;
          const steps=div(F.logRatio(stock,CONFIG.threshold),10);
          const lower=div(F.logRatio(stock,mul(CONFIG.threshold,'1e10')),10);
          if(gt(lower,0) && B.eq(lower,steps)){
            const strength=getGoogolPenaltyStrength(owner);
            const high=pow(CONFIG.highScaleBase,log10(div(add(thresholdLog10,mul(steps,10)),thresholdLog10)));
            return pow(CONFIG.resources[resourceKey(resource)],mul(mul(steps,strength),high));
          }
        }
        return googolPenaltyMultiplier(resource,stock,owner);
      }
      if(frozen)return scale(gain,multiplier(current));

      const factor=completed?.factor ?? multiplier(start);
      if(completed)completed.factor=factor;
      const first=completed?.first ?? scale(budget,factor);
      if(completed)completed.first=first;
      if(proof?.firstOnly){
        proof.tiny=compare(free,0)===0&&A.remoteTower(first)<=-30;
        return;
      }
      const testPrice=value=>{
        const end=plus(start,value);
        // Amount addition retains every signed term, including gains
        // smaller than the projected head. The scalar path can round away.
        if(exact?compare(value,0)<=0:compare(end,start)<=0)return true;
        const price=delayed?withGoogolPenaltyLeftLimit(resource,end,()=>multiplier(end)):multiplier(end);
        return B.gte(price,factor) || compare(value,scale(budget,price))<=0;
      };
      if(proof){
        const value=minus(proof.probe,free);
        proof.covered=compare(value,0)>0 && (compare(first,value)<0 || !testPrice(value));
        return;
      }
      // Same exact inputs and earlier results imply the same next probe.
      // A suspended test never appends an entry. On retry only that probe
      // (and subsequent new probes) has to evaluate its price again.
      let probeIndex=0;
      const affordable=completed ? value=>{
        if(probeIndex===completed.probes.length)completed.probes.push(testPrice(value));
        return completed.probes[probeIndex++];
      } : testPrice;
      if(affordable(first))return plus(free,first);

      // Search the finite binary64 component grid of the published Decimal.
      // Each step halves the remaining indices, including at tower magnitudes.
      const cap=exact?A.project(first):first, bits=new DataView(new ArrayBuffer(8));
      let layer=cap.layer, highMag=cap.mag;
      const at=mag=>{
        const value=B.Decimal.fromComponents(1,layer,mag);
        return exact?A.from(value):value;
      };
      while(highMag>=0 && layer>0 && !affordable(at(0))){layer--;highMag=1;}
      // Negative tower components represent positive fractions in reverse
      // magnitude order. Map both signs to monotonically ordered indices.
      const signBit=1n<<63n;
      bits.setFloat64(0,Math.abs(highMag));
      let high=signBit+(highMag<0?-bits.getBigUint64(0):bits.getBigUint64(0));
      bits.setFloat64(0,Number.MAX_VALUE);
      let low=highMag<0?signBit-bits.getBigUint64(0):signBit;
      const coordinate=index=>{
        const signed=index-signBit;
        bits.setBigUint64(0,signed<0n?-signed:signed);
        const magnitude=bits.getFloat64(0);
        return signed<0n?-magnitude:magnitude;
      };
      // A projection only picks a starting index. Verify it and its adjacent
      // cell against the complete inputs, then refine the bracket if needed.
      const projectedStart=exact?A.project(start):start, projectedBudget=exact?A.project(budget):budget;
      let left=low,right=high;
      if(completed?.projectedIndex!==undefined)right=completed.projectedIndex;
      else {
        const projectedPrice=v=>googolPenaltyMultiplier(resource,B.add(projectedStart,v),owner);
        const probe=index=>{
          const v=B.Decimal.fromComponents(1,layer,coordinate(index));
          const fits=B.lte(v,B.mul(projectedBudget,projectedPrice(v)));
          if(fits)left=index+1n;
          else right=index-1n;
          return fits;
        };
        // A free conversion can repeatedly land on the same tower cell.
        // Use stock only to locate a projected bracket. No price or payment
        // survives the offer. The full tests below still check both neighbours.
        if(layer===2&&highMag>20&&highMag<1e6&&completed?.stockHint&&exact){
          const words=A.wordView(completed.stockHint);
          const mag=words.length===1&&words[0].startsWith('ee')?Number(words[0].slice(2)):NaN;
          if(mag>=20&&mag<highMag){
            bits.setFloat64(0,mag);
            const middle=signBit+bits.getBigUint64(0);
            const direction=probe(middle)?1n:-1n;
            // B6's projected bracket can be one cell above the exact answer.
            for(let step=1n;step<=2n&&left<=right;step++){
              const index=middle+direction*step;
              if(index<left||index>right)break;
              probe(index);
            }
            if(left<=right){left=low;right=high;}
          }
        }
        // A continuous price is smooth above the threshold even in the
        // first few hundred decades. The estimate only seeds the projected
        // search. Every published neighbour still needs a full ledger check.
        const continuous=completed&&exact&&!delayed&&highMag>thresholdLog10.toNumber();
        if(left<=right && projectedBudget.layer===layer && ((layer===2 && highMag>15 && highMag<1e6) ||
           (layer===1 && (highMag>1e5||continuous) && highMag<9e15))){
          // The secant only shortens the projected search. Even a discontinuous
          // B6 price or a failed hint leaves the original exact checks below.
          // Use the exponent for layer one and the log-log coordinate for layer two.
          // Actual affordability and full-quantity neighbours remain authoritative.
          const martial=completed&&exact&&(resource==='qi'||resource==='body');
          const upper=projectedGainMagnitude(layer,highMag,projectedBudget.mag,projectedPrice,
            martial?projectedStart:null);
          bits.setFloat64(0,upper);
          const seed=signBit+bits.getBigUint64(0);
          if(seed>=left && seed<=right){
            const fits=probe(seed);
            for(let offset=1n;offset<=16n && left<=right;offset*=2n){
              const index=fits?seed+offset:seed-offset;
              if(index<left || index>right || probe(index)!==fits)break;
            }
          }
        }
        while(left<=right)probe((left+right)/2n);
        if(completed)completed.projectedIndex=right;
      }
      let best=exact?A.from(0):B.ZERO;
      const check=index=>{
        const value=at(coordinate(index));
        if(compare(value,first)<=0 && affordable(value)){best=value;low=index+1n;}
        else high=index-1n;
      };
      if(right>=low){
        check(right);
        // A rounded hint can be one or two cells inside either side.
        // Bracket locally using the same full price check as the binary
        // search. Only a checked point moves a bound or publishes a gain.
        const direction=low===right+1n?1n:-1n;
        for(let distance=1n;distance<=8n&&low<=high;distance*=2n){
          const index=right+direction*distance;
          if(index<low||index>high)break;
          check(index);
          if(direction>0n?high<index:low>index)break;
        }
      }
      while(low<=high)check((low+high)/2n);
      return plus(free,best);
    }
  }
  const cultivationGainBase = 0.4;

  function cultivationCountExponent(count, base) {
    if (!Number.isSafeInteger(count) || count < 0) throw Error("兼修体系数量无效");
    if (count <= 1) return 1;
    if (!(base > 0 && base <= 1)) throw Error("兼修收益指数尚未设定");
    return base ** (count - 1);
  }

  function cultivationGainExponent(state) {
    // Single-system saves are the common path and can be evaluated during startup.
    const cultivation = state?.cultivation;
    if (!cultivation?.active || !cultivation.additional?.length) return 1;
    return cultivationCountExponent(1 + cultivation.additional.length, cultivationGainBase + 0.05 * (state.meta?.infinity?.daluoVictories?.length || 0));
  }

  function applyCultivationGain(value, exponent) {
    if (exponent === 1) return value;
    const A = WIS.Core.Amount;
    if (WIS.Core.AmountFormulas) {
      const result = WIS.Core.AmountFormulas.powerOnePlusMinusOne(value, exponent);
      return A.isAmount(value) ? A.from(result) : result;
    }
    const x = BN(value), small = x.toNumber();
    if (small === 0) return mul(x, exponent);
    if (Number.isFinite(small)) return BN(Math.expm1(exponent * Math.log1p(small)));
    return sub(pow(add(x, 1), exponent), 1);
  }

  function cultivationGain(state, value) {
    return applyCultivationGain(value, cultivationGainExponent(state));
  }

  WIS.Core.Penalties = Object.freeze({
    cultivationGainBase, cultivationCountExponent, cultivationGainExponent, applyCultivationGain, cultivationGain,
    GOOGOL_PENALTY: "googolPenalty",
    withGoogolPenaltyLeftLimit,prepareImmutableScope,
    getGoogolPenaltyStrength,scienceRateWord,
    googolPenaltyDetails,multiplierForTowerInterval,applyDecimalGoogolPenalty,
    nextGoogolPenaltyBoundary,
    googolPenaltyMultiplier,
    applyQuantityGoogolMultiplier,applyGoogolPenalty, settleGoogolGain, prepareGoogolGain, tinyGoogolBound, freeTargetCovered
  });
}(window.WIS));
