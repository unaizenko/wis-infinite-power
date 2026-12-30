(function defineBigNumberAdapter(WIS, Decimal) {
  "use strict";

  if (typeof Decimal !== "function") throw new Error("break_eternity.js 未加载");

  const ZERO = Object.freeze(new Decimal(0));
  const ONE = Object.freeze(new Decimal(1));
  const TEN = Object.freeze(new Decimal(10));
  // Whole-expression hashing was slower than Decimal arithmetic in the high
  // layer benchmark. Keep primitive caching opt-in for diagnostics; production
  // shares the higher-level per-step Effects/Group memo instead.
  let microMemo=null,memoEnabled=false,memoMode='identity';
  const memoStatistics={steps:0,powCalls:0,powComputed:0,logCalls:0,logComputed:0,hits:0};
  const coordinateKey=n=>`${n.sign},${n.layer},${n.mag}`;
  function withMicroStepMemo(work){
    if(microMemo||!memoEnabled)return work();
    const memo={pow:new Map(),log:new Map(),powCalls:0,powComputed:0,logCalls:0,logComputed:0,hits:0};microMemo=memo;
    try{return work();}finally{microMemo=null;memoStatistics.steps++;for(const k of ['powCalls','powComputed','logCalls','logComputed','hits'])memoStatistics[k]+=memo[k];}
  }
  const microStepMemo=Object.freeze({create:()=>new Map(),run:withMicroStepMemo,enable(value=true){memoEnabled=value===true;},mode(value){if(!['identity','coordinate'].includes(value))throw Error('未知 memo 模式');memoMode=value;},reset(){for(const key of Object.keys(memoStatistics))memoStatistics[key]=0;},statistics:()=>({...memoStatistics})});

  const unprojected=value=>value&&typeof value==='object'&&['wis-amount','wis-rank','wis-rank-exact-value'].includes(value.kind);
  function requireProjection(value){if(!unprojected(value))return;throw Object.assign(new Error(value.kind==='wis-amount'?'精确余额必须显式投影或使用Amount运算':'精确阶位必须显式投影或使用Rank运算'),{code:value.kind==='wis-amount'?'amount-projection-required':'rank-projection-required'});}
  // Layer >= 2 coordinates are already in Decimal's native representation.
  // Decode canonical towers directly. A mutable vendor cache entry must not
  // silently move the head while its exact correction retains the wire text.
  // Mirror the bundled Decimal's finite fromNumber normalization. Always
  // return a fresh object, including for zero and arguments from cached text.
  function finiteNumber(value) {
    if (value === 0) return Decimal.fromComponents_noNormalize(0,0,0);
    const m = Math.abs(value);
    return m >= 1/9e15 && m < 9e15
      ? Decimal.fromComponents_noNormalize(Math.sign(value),0,m)
      : Decimal.fromComponents_noNormalize(Math.sign(value),1,Math.log10(m));
  }
  function decodeDecimal(value) {
    if (typeof value === 'number' && Number.isFinite(value)) return finiteNumber(value);
    if(typeof value==='string'){
      if(value.length===1){
        const digit=value.charCodeAt(0)-48;
        if(digit>=0&&digit<=9)return finiteNumber(digit);
      }
      // Canonical non-integral layer-two coordinates are already in the
      // vendor's normalized envelope. Keep a fresh Decimal per read.
      if(value.length<=23&&value[0]==='e'&&value[1]==='e'){
        const magnitude=Number(value.slice(2)),a=Math.abs(magnitude);
        if(a>=20&&a<100&&!Number.isInteger(a)&&'ee'+magnitude===value)
          return Decimal.fromComponents_noNormalize(1,2,magnitude);
      }
    }
    // Restrict the shortcut to complete decimal literals. The library uses
    // parseFloat before splitting the exponent, except at <=1e-307.
    if (typeof value === 'string' && value.length <= 96 &&
        /^-?\d+(?:\.\d+)?(?:e[+-]?\d{1,15})?$/.test(value)) {
      const n = parseFloat(value);
      if (Number.isFinite(n) && (Math.abs(n)>1e-307 || !value.includes('e'))) return finiteNumber(n);
      const pos=value.indexOf('e'),coefficient=parseFloat(value.slice(0,pos));
      if (!coefficient) return finiteNumber(0);
      return Decimal.fromComponents(Math.sign(coefficient),1,
        Number(value.slice(pos+1))+Math.log10(Math.abs(coefficient)));
    }
    if(typeof value==='string' && (value.startsWith('ee') || value.startsWith('-ee') ||
        value.startsWith('(e^') || value.startsWith('-(e^'))){
      const match=/^(-?)(?:(e{2,5})|\(e\^(\d+)\))(-?\d+(?:\.\d+)?)$/.exec(value);
      if(match){
        const layer=match[2]?.length??Number(match[3]),mag=Number(match[4]);
        if(Number.isSafeInteger(layer)&&layer>=2&&Number.isFinite(mag)){
          const result=Decimal.fromComponents(match[1]?-1:1,layer,mag);
          if(String(result)===value)return result;
        }
      }
    }
    return new Decimal(value);
  }
  function BN(value = 0) {
    requireProjection(value);
    if (value instanceof Decimal) return value;
    if (value === null || value === undefined || value === "") return new Decimal(0);
    try {
      const result = decodeDecimal(value);
      return result.isFinite() && !result.isNan() ? result : new Decimal(0);
    } catch {
      return new Decimal(0);
    }
  }

  // Strict opt-in boundary. Keep BN's legacy compatibility behavior unchanged.
  const numericAtom = String.raw`(?:\d+(?:\.\d*)?|\.\d+)`;
  const numericText = new RegExp(`^[+-]?(?:${numericAtom}(?:e[+-]?${numericAtom})*|e+[+-]?${numericAtom}(?:e[+-]?${numericAtom})*|\\(e\\^[1-9]\\d*\\)[+-]?${numericAtom})$`, 'i');
  function isNumericText(value) {
    return typeof value === "string" && numericText.test(value.trim());
  }
  function parseFinite(value) {
    if (!(value instanceof Decimal) && typeof value !== "number" && !isNumericText(value)) return null;
    try {
      const result = value instanceof Decimal ? value : decodeDecimal(typeof value === "string" ? value.trim() : value);
      return result.isFinite() && !result.isNan() ? result : null;
    } catch { return null; }
  }

  // Scoped arithmetic backend for the offline coordinate kernel. Game formulas
  // still call this adapter. No cache, extrapolation or growth formula lives here.
  // Decimal boundaries/cancellation retain the vendor implementation.
  let coordinateDepth=0;
  const coordinateCounts={steps:0,conversions:0,pow:0,log:0,add:0,mul:0,div:0,nativeFallback:0};
  // Normalized component envelope of the bundled Decimal implementation.
  const componentLimit=9e15,componentLogLimit=Math.log10(componentLimit);
  const component=(sign,layer,mag)=>(sign===1||sign===-1)&&(
    layer===0?mag>=1/componentLimit&&mag<componentLimit:
    Number.isFinite(layer)&&Math.abs(mag)>=componentLogLimit&&Math.abs(mag)<componentLimit
  )?Decimal.fromComponents_noNormalize(sign,layer,mag):Decimal.fromComponents(sign,layer,mag);
  const finite=n=>Number.isFinite(n.layer)&&Number.isFinite(n.mag);
  function cLog(a){
    if(countOperations)coordinateCounts.log++;
    if(a.sign<=0||!finite(a))return a.log10();
    return a.layer>0?component(Math.sign(a.mag),a.layer-1,Math.abs(a.mag)):component(1,0,Math.log10(a.mag));
  }
  function cAdd(a,b){
    if(countOperations)coordinateCounts.add++;
    if(!finite(a)||!finite(b))return a.add(b);
    if(!a.sign)return b;if(!b.sign)return a;
    if(a.sign===-b.sign&&a.layer===b.layer&&a.mag===b.mag)return ZERO;
    if(a.layer>=2||b.layer>=2)return a.cmpabs(b)>=0?a:b;
    if(a.layer===0&&b.layer===0)return new Decimal(a.sign*a.mag+b.sign*b.mag);
    return a.add(b);
  }
  function cMul(a,b){
    if(countOperations)coordinateCounts.mul++;
    if(!finite(a)||!finite(b))return a.mul(b);
    if(!a.sign||!b.sign)return ZERO;
    const sign=a.sign*b.sign;
    if(a.layer===b.layer&&a.mag===-b.mag)return sign>0?ONE:component(-1,0,1);
    if(a.layer<b.layer||a.layer===b.layer&&Math.abs(a.mag)<Math.abs(b.mag)){const t=a;a=b;b=t;}
    if(a.layer===0)return new Decimal(sign*a.mag*b.mag);
    if(a.layer>=3||a.layer-b.layer>=2)return component(sign,a.layer,a.mag);
    if(a.layer===1)return component(sign,1,a.mag+(b.layer===0?Math.log10(b.mag):b.mag));
    const log=cAdd(component(Math.sign(a.mag),a.layer-1,Math.abs(a.mag)),component(Math.sign(b.mag),b.layer-1,Math.abs(b.mag)));
    return component(sign,log.layer+1,log.sign*log.mag);
  }
  function cExp(a){
    if(!finite(a))return a.pow10();
    if(a.layer===0){
      const v=Math.pow(10,a.sign*a.mag);
      if(Number.isFinite(v)&&Math.abs(v)>=.1)return component(1,0,v);
      if(!a.sign)return ONE;
      a=Decimal.fromComponents_noNormalize(a.sign,1,Math.log10(a.mag));
    }
    if(a.mag<0)return ONE;
    return component(1,a.layer+1,a.sign*a.mag);
  }
  function cPow(a,b){
    if(countOperations)coordinateCounts.pow++;
    if(a.sign<=0||!finite(a)||!finite(b)){if(countOperations)coordinateCounts.nativeFallback++;return a.pow(b);}
    if(a.layer===0&&a.mag===1)return ONE;
    if(!b.sign)return ONE;
    if(b.sign===1&&b.layer===0&&b.mag===1)return a;
    // log10(a) * b followed by 10^x, in component coordinates. These
    // branches elide intermediate Decimals, not an exponent or transform.
    if(a.layer>=2&&a.mag>0&&b.layer===0){
      const mag=a.layer===2?a.mag+Math.log10(b.mag):a.mag;
      if(mag>=componentLogLimit)return component(1,a.layer,b.sign*mag);
    }
    if(a.layer===0&&b.layer>=1&&b.mag>0){
      const logarithm=Math.log10(a.mag),mag=b.layer===1?b.mag+Math.log10(Math.abs(logarithm)):b.mag;
      if(mag>=componentLogLimit)return component(1,b.layer+1,Math.sign(logarithm)*b.sign*mag);
    }
    return cExp(cMul(cLog(a),b));
  }
  function cDiv(a,b){
    if(countOperations)coordinateCounts.div++;
    if(!b.sign||!finite(a)||!finite(b))return a.div(b);
    return cMul(a,b.layer===0?component(b.sign,0,1/b.mag):Decimal.fromComponents_noNormalize(b.sign,b.layer,-b.mag));
  }
  const coordinateArithmetic=Object.freeze({
    run(work){coordinateDepth++;if(countOperations)coordinateCounts.steps++;try{return work();}finally{coordinateDepth--; }},
    active:()=>coordinateDepth>0,
    capture(value){if(countOperations)coordinateCounts.conversions++;const n=BN(value);return {sign:n.sign,layer:n.layer,coordinate:n.mag};},
    reset(){for(const k of Object.keys(coordinateCounts))coordinateCounts[k]=0;},statistics:()=>({...coordinateCounts})
  });

  function isDecimal(value) { return value instanceof Decimal; }
  let settlementDepth=0;
  function withSettlement(fn){
    settlementDepth++;
    try{return fn();}finally{settlementDepth--;}
  }
  const ordinaryAdd=Decimal.prototype.add;
  function add(a,b){
    requireProjection(b);
    if(coordinateDepth)return cAdd(BN(a),BN(b));
    // Inside a posting these are already vendor coordinates. Only
    // trivial dominance, exact cancellation or the ordinary native sum
    // can avoid the two working Decimal copies. Return a fresh leaf.
    if(settlementDepth&&b instanceof Decimal&&finite(b)&&Decimal.prototype.add===ordinaryAdd){
      const native=typeof a==='number'&&(a===0||Math.abs(a)>=1/componentLimit&&Math.abs(a)<componentLimit);
      if(native||a instanceof Decimal&&a.add===ordinaryAdd&&finite(a)){
        if(!native)requireProjection(a);
        const s=native?Math.sign(a):a.sign,l=native?0:a.layer,x=native?Math.abs(a):a.mag;
        const t=b.sign,k=b.layer,y=b.mag;
        if(!s)return Decimal.fromComponents_noNormalize(t,k,y);
        if(!t)return Decimal.fromComponents_noNormalize(s,l,x);
        if(s===-t&&l===k&&x===y)return finiteNumber(0);
        if(l===0&&k===0&&x>=1/componentLimit&&x<componentLimit&&y>=1/componentLimit&&y<componentLimit)
          return finiteNumber(s*x+t*y);
        const left=x>0?l:-l,right=y>0?k:-k;
        if(l>=2||k>=2||Math.abs(left-right)>=2||
           l===1&&k===1&&Math.abs(x-y)>17||
           l===0&&k===1&&x>0&&Math.abs(Math.log10(x)-y)>17||
           l===1&&k===0&&y>0&&Math.abs(x-Math.log10(y))>17){
          return left>right||left===right&&x>=y?
            Decimal.fromComponents_noNormalize(s,l,x):Decimal.fromComponents_noNormalize(t,k,y);
        }
      }
    }
    return BN(a).add(b);
  }
  function sub(a, b) { requireProjection(b); return coordinateDepth?cAdd(BN(a),BN(b).neg()):BN(a).sub(b); }
  // A normal scalar times a normal scalar or a layer-one component.
  // Keep Decimal's reciprocal-first division and original normalization.
  // Higher layers, cancellation, zero and non-native factors go to Decimal.
  function withScalar(x,b,inverse) {
    const y=typeof b==='number'?b:b instanceof Decimal&&b.layer===0&&b.mag>0&&Math.abs(b.sign)===1?b.sign*b.mag:NaN;
    const m=Math.abs(y);
    if(m>=1/componentLimit&&m<componentLimit&&Math.abs(x.sign)===1){
      const factor=inverse?1/m:m;
      if(factor>=1/componentLimit&&factor<componentLimit){
        const sign=x.sign*Math.sign(y);
        if(x.layer===0&&x.mag>=1/componentLimit&&x.mag<componentLimit)
          return finiteNumber(sign*x.mag*factor);
        if(x.layer===1&&Math.abs(x.mag)>=componentLogLimit&&Math.abs(x.mag)<componentLimit)
          return component(sign,1,x.mag+Math.log10(factor));
        // A two-layer separation preserves the higher coordinate.
        if(x.layer===2&&Math.abs(x.mag)>=componentLogLimit&&Math.abs(x.mag)<componentLimit)
          return Decimal.fromComponents_noNormalize(sign,2,x.mag);
      }
    }
    // Mirror the ordered Decimal operations. For a reciprocal on a
    // normalized upper layer only the magnitude changes sign.
    if(b instanceof Decimal&&Math.abs(b.sign)===1&&Math.abs(x.sign)===1&&
       Math.abs(b.mag)>=componentLogLimit&&Math.abs(b.mag)<componentLimit){
      const sign=x.sign*b.sign,mag=inverse?-b.mag:b.mag;
      if(x.layer===0&&x.mag>=1/componentLimit&&x.mag<componentLimit){
        if(b.layer===1)return component(sign,1,mag+Math.log10(x.mag));
        if(b.layer===2)return Decimal.fromComponents_noNormalize(sign,2,mag);
      }
      if(x.layer===1&&b.layer===1&&Math.abs(x.mag)>=componentLogLimit&&Math.abs(x.mag)<componentLimit)
        return component(sign,1,x.mag+mag);
    }
    return inverse?x.div(b):x.mul(b);
  }
  function mul(a, b) { requireProjection(b); return coordinateDepth?cMul(BN(a),BN(b)):withScalar(BN(a),b,false); }
  function div(a, b) { requireProjection(b); return coordinateDepth?cDiv(BN(a),BN(b)):withScalar(BN(a),b,true); }
  let countOperations=false;const operationCounts={pow:0,log:0};
  const operationMetrics=Object.freeze({enable(v=true){countOperations=v;},reset(){operationCounts.pow=operationCounts.log=0;},snapshot:()=>({...operationCounts})});
  function pow(a, b) {
    requireProjection(a);requireProjection(b);
    if(countOperations)operationCounts.pow++;
    if(coordinateDepth)return cPow(BN(a),BN(b));
    if(!microMemo){
      const base=BN(a);
      // Decimal.pow computes absLog10().mul(exponent).pow10().
      // Keep that order, including normalization of the intermediate.
      // A power of one returns the original coordinates, not a log trip.
      if(base.sign===1){
        const d=b instanceof Decimal&&b.sign===1?b:null;
        const y=typeof b==='number'?b:d?.layer===0?d.mag:NaN;
        if(y>=1/componentLimit&&y<componentLimit){
          if(y===1)return Decimal.fromComponents_noNormalize(base.sign,base.layer,base.mag);
          if(base.layer===0&&base.mag>=1/componentLimit&&base.mag<componentLimit){
            if(base.mag===1)return finiteNumber(1);
            const log=Math.log10(base.mag);
            if(Math.abs(log)>=1/componentLimit){
              const p=log*y;
              if(p>=1/componentLimit&&p<=308)return finiteNumber(Math.pow(10,p));
              return finiteNumber(p).pow10();
            }
          }else if(Math.abs(base.mag)>=componentLogLimit&&Math.abs(base.mag)<componentLimit){
            if(base.layer===1)return finiteNumber(base.mag*y).pow10();
            if(base.layer===2){
              const mag=Math.abs(base.mag)+Math.log10(y);
              if(mag>=componentLogLimit&&mag<componentLimit)
                return Decimal.fromComponents_noNormalize(1,2,Math.sign(base.mag)*mag);
            }
          }
        }else if(d?.layer===1&&Math.abs(d.mag)>=componentLogLimit&&Math.abs(d.mag)<componentLimit&&
                 ((base.layer===0&&base.mag>=1/componentLimit&&base.mag<componentLimit)||
                  (base.layer===1&&Math.abs(base.mag)>=componentLogLimit&&Math.abs(base.mag)<componentLimit))){
          const log=base.layer===1?base.mag:Math.log10(base.mag);
          if(Math.abs(log)>=1/componentLimit)
            return component(Math.sign(log),1,d.mag+Math.log10(Math.abs(log))).pow10();
        }
      }
      return base.pow(b);
    }
    if(memoMode==='identity'){
      microMemo.powCalls++;let bucket=microMemo.pow.get(a);
      if(bucket?.has(b)){microMemo.hits++;return bucket.get(b);}
      if(!bucket){bucket=new Map();microMemo.pow.set(a,bucket);}
      const result=BN(a).pow(b);microMemo.powComputed++;bucket.set(b,result);return result;
    }
    const base=BN(a),exponent=BN(b),key=coordinateKey(base)+'^'+coordinateKey(exponent);microMemo.powCalls++;
    if(microMemo.pow.has(key)){microMemo.hits++;return microMemo.pow.get(key);}
    const value=base.pow(exponent);microMemo.powComputed++;microMemo.pow.set(key,value);return value;
  }
  function pow10(exponent) {
    requireProjection(exponent);
    if(countOperations)operationCounts.pow++;
    if(coordinateDepth)return cPow(TEN,BN(exponent));
    // A whole layer-zero exponent outside the scalar pow10 range
    // still takes the log10/normalize round trip of Decimal.pow10.
    if(Number.isSafeInteger(exponent)&&Math.abs(exponent)>=309&&Math.abs(exponent)<componentLimit)
      return Decimal.fromComponents(1,2,Math.sign(exponent)*Math.log10(Math.abs(exponent)));
    return TEN.pow(exponent);
  }
  function sqrt(value) {
    const decimal = BN(value);
    if (lt(decimal, ZERO)) return new Decimal(Number.NaN);
    if (eq(decimal, ZERO)) return new Decimal(0);

    // break_eternity's native sqrt() returns NaN for sufficiently small,
    // positive layer-1 values (for example 1e-100).  Computing the square
    // root in logarithmic space keeps the full Decimal range intact.
    return pow10(div(log10(decimal), 2));
  }
  function log10(value) {
    if(countOperations)operationCounts.log++;
    if(coordinateDepth)return cLog(BN(value));
    if(!microMemo)return BN(value).log10();
    const n=BN(value),key=memoMode==='identity'?value:coordinateKey(n);microMemo.logCalls++;
    if(microMemo.log.has(key)){microMemo.hits++;return microMemo.log.get(key);}
    const result=n.log10();microMemo.logComputed++;microMemo.log.set(key,result);return result;
  }
  function max(a, b) { requireProjection(b); return BN(a).max(b); }
  function min(a, b) { requireProjection(b); return BN(a).min(b); }
  function abs(value) { return BN(value).abs(); }
  function gt(a, b) { requireProjection(b); return BN(a).gt(b); }
  function gte(a, b) { requireProjection(b); return BN(a).gte(b); }
  function lt(a, b) { requireProjection(b); return BN(a).lt(b); }
  function lte(a, b) { requireProjection(b); return BN(a).lte(b); }
  function eq(a, b) { requireProjection(b); return BN(a).eq(b); }
  function isFiniteBN(value) {
    if(unprojected(value))return false;
    try {
      const result = value instanceof Decimal ? value : new Decimal(value);
      return result.isFinite() && !result.isNan();
    } catch {
      return false;
    }
  }
  function isNaNBN(value) {
    if(unprojected(value))return true;
    if (value instanceof Decimal) return value.isNan();
    try { return new Decimal(value).isNan(); } catch { return true; }
  }
  function clamp(value, lower = ZERO, upper = null) {
    const bounded = max(value, lower);
    return upper === null || upper === undefined ? bounded : min(bounded, upper);
  }
  function clampMin(value, lower = ZERO) { return max(value, lower); }
  function clampMax(value, upper = ONE) { return min(value, upper); }
  function sum(values, initial = ZERO) { return values.reduce(add, BN(initial)); }
  function product(values, initial = ONE) { return values.reduce(mul, BN(initial)); }
  function toNumber(value, fallback = 0) {
    const result = BN(value).toNumber();
    return Number.isFinite(result) ? result : fallback;
  }
  function toString(value) { return BN(value).toString(); }
  function serialize(value) { return BN(value).toString(); }

  WIS.Core.BigNum = Object.freeze({
    Decimal, ZERO, ONE, TEN, microStepMemo, operationMetrics, coordinateArithmetic, withSettlement,
    BN, decodeDecimal, isDecimal, add, sub, mul, div, pow, pow10, sqrt, log10,
    max, min, abs, gt, gte, lt, lte, eq,
    isFiniteBN, isNaNBN, parseFinite, isNumericText, clamp, clampMin, clampMax, sum, product,
    toNumber, toString, serialize
  });
}(window.WIS, window.Decimal));
