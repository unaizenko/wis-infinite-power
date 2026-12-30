(function(W){
 'use strict';
 const B=W.Core.BigNum, EPS2=Math.pow(2,-104),EPS=Number.EPSILON;
 const solveDiagnostics={calls:0,costCalls:0,maxCostCalls:0,newton:0,binary:0,correction:0,budgetExhausted:0};
 const creditDiagnostics={calls:0,discardedCount:0,discardedCoordinate:B.ZERO,unabsorbedSignificant:0};
 const error=(message,reason)=>{throw Object.assign(Error(message),{code:'closed-form-batch',...(reason?{reason}:{})});};
 // Closed funding is compared as stored binary64 values. The vendor's small
 // scientific JSON text can round those values, so preserve their native text
 // locally without changing the global Decimal serialization contract.
 function decimalJSON(){return this.layer===0?String(this.sign*this.mag):this.toString();}
 const decimalDescriptor=Object.freeze({value:decimalJSON});
 function decimal(value,label='value'){
  // A bounded integer is already a finite binary64 value on layer zero.
  // Keep the batch-local JSON descriptor on a fresh object in both paths.
  let result;
  if(typeof value==='number'&&Number.isSafeInteger(value)&&Math.abs(value)<9e15||
     typeof value==='string'&&/^-?\d{1,15}$/.test(value)){
   result=B.BN(Number(value));
  }else{
   let n=B.parseFinite(value);
   if(!n)error('Invalid '+label);
   const native=typeof value==='string'&&n.layer===0?Number(value):NaN;
   if(Number.isFinite(native))n=B.BN(native);
   result=B.Decimal.fromComponents(n.sign,n.layer,n.mag);
  }
  if(result.layer===0)Object.defineProperty(result,'toJSON',decimalDescriptor);
  return result;
 }
 const positive=(value,label)=>{const n=decimal(value,label);if(n.sign<0)error('Negative '+label);return n;};
 function copy(value){
  if(!value||typeof value!=='object')return value;
  if(B.isDecimal(value))return decimal(value);
  if(Array.isArray(value))return value.map(copy);
  // Snapshot own enumerable string fields before descending. A spread
  // creates data properties (including "__proto__"). Exclude symbols
  // before reading any getters, exactly as entries() did.
  const result=Object.getOwnPropertySymbols(value).length?Object.fromEntries(Object.entries(value)):{...value};
  for(const key in result){
   if(!Object.prototype.hasOwnProperty.call(result,key))continue;
   const item=result[key];
   if(item&&typeof item==='object')result[key]=copy(item);
  }
  return result;
 }
 // Store the exact Decimal coordinate used by the quote. Scientific display
 // strings and the rounded inventory are both lossy at large magnitudes.
 function encodePaid(m){return m.layer+'|'+m.mag;}
 // Only validated primitive coordinates are reusable. Each caller still
 // verifies the receipt against its own award, inventory and exact funds.
 // Do not retain a slice of the source JSON or lend a mutable Decimal.
 const paidCoordinates=new Map(),paidKeys=new Array(128);
 let nextPaid=0;
 function decodePaid(value,validateOnly=false){
  if(typeof value!=='string'||value.length>64)error('Invalid paid batch coordinate');
  const hit=paidCoordinates.get(value);
  if(hit)return validateOnly?undefined:B.Decimal.fromComponents_noNormalize(1,hit.layer,hit.mag);
  const separator=value.indexOf('|');
  if(separator<=0||separator!==value.lastIndexOf('|'))error('Invalid paid batch coordinate');
  const layer=Number(value.slice(0,separator)),mag=Number(value.slice(separator+1));
  if(!Number.isSafeInteger(layer)||layer<0||!Number.isFinite(mag)||mag<=0)error('Invalid paid batch coordinate');
  const m=B.Decimal.fromComponents(1,layer,mag);
  const canonical=encodePaid(m);
  if(!m.isFinite()||!m.floor().eq(m)||canonical!==value)error('Invalid paid batch coordinate');
  if(paidCoordinates.size===paidKeys.length)paidCoordinates.delete(paidKeys[nextPaid]);
  paidKeys[nextPaid]=canonical;
  nextPaid=(nextPaid+1)%paidKeys.length;
  paidCoordinates.set(canonical,Object.freeze({layer:m.layer,mag:m.mag}));
  return validateOnly?undefined:m;
 }
 function create({n0=0,context={},funding=0,acc=0,paidBatches}={}){
  const n=positive(n0,'anchor');if(!n.floor().eq(n))error('Noninteger anchor');
  const record={kind:'wis-closed-batch',version:1,n0:n,context:copy(context),funding:positive(funding,'funding'),acc:decimal(acc,'acc')};
  if(paidBatches!==undefined){decodePaid(paidBatches,true);record.version=2;record.paidBatches=paidBatches;}
  return record;
 }
 function read(record){
  if(record?.kind!=='wis-closed-batch'||![1,2].includes(record.version)||
     (record.version===2)!==(record.paidBatches!==undefined))error('Unknown closed batch record');
  return create(record);
 }
 function published(r,m){return r.n0.add(B.BN(r.context.award??1).mul(m)).floor();}
 function paidProjection(r){
  const batches=decodePaid(r.paidBatches);
  return {batches,count:published(r,batches)};
 }
 function paidCount(r,count){
  const n=B.BN(count),a=B.BN(r.context.award??1);
  if(!a.gt(0)||n.lt(r.n0))error('External count change requires reanchor');
  if(r.version===2){
   const projection=paidProjection(r);
   if(!n.gt(r.n0)||!projection.count.eq(n))error('Paid batch inventory mismatch');
   return projection.batches;
  }
  if(n.eq(r.n0))return B.ZERO;
  const raw=n.sub(r.n0).div(a),upper=raw.ceil();
  // Legacy files have no receipt. Accept a corrected inverse only when
  // exactly one adjacent integer reproduces the published inventory.
  if(n.layer>0&&!raw.eq(upper)){
   const lower=raw.floor(),lo=published(r,lower).eq(n),hi=published(r,upper).eq(n);
   if(lo===hi)error('Ambiguous legacy paid batches');
   return lo?lower:upper;
  }
  return upper;
 }
 // Old files lack a receipt. Search in representable batch coordinates
 // solely on import, then require both neighbours to exclude this stock.
 // A cap, stop or external grant makes "largest affordable" unsafe here.
 function restorePayment(r,count,compareProgress){
  const n=B.BN(count);
  if(r.version===2||n.layer===0||n.eq(r.n0))return r;
  const a=B.BN(r.context.award??1);
  if(!a.gt(0)||n.lt(r.n0))error('Invalid legacy batch inventory');
  function neighbour(m,up){
   if(m.layer===0)return m.add(up?1:-1).floor();
   const bits=new DataView(new ArrayBuffer(8));bits.setFloat64(0,m.mag);
   bits.setBigUint64(0,bits.getBigUint64(0)+(up?1n:-1n));
   return B.Decimal.fromComponents(1,m.layer,bits.getFloat64(0)).floor();
  }
  let m=n.sub(r.n0).div(a).floor();
  for(let j=0;j<64;j++){
   const order=published(r,m).cmp(n);
   if(!order){
    if(!m.gt(0))error('Invalid legacy payment');
    const lo=neighbour(m,false),hi=neighbour(m,true);
    const lowerTie=!published(r,lo).lt(n),upperTie=!published(r,hi).gt(n);
    // Multiple batches can project to one rank. Only the historical
    // remaining progress can disambiguate monotone neighbouring prices.
    if(lowerTie||upperTie){
     if(!compareProgress||compareProgress(m)!==0||
        (lowerTie&&!(compareProgress(lo)>0))||(upperTie&&!(compareProgress(hi)<0)))
      throw Object.assign(Error('Ambiguous legacy paid batches'),{code:'closed-form-batch',reason:'legacy-batch-tie'});
    }
    return recordPayment(r,{count:n,batches:m});
   }
   const next=neighbour(m,order<0);
   if(next.lt(0)||next.eq(m))break;
   m=next;
  }
  error('Cannot reconstruct legacy batch payment');
 }
 function recordPayment(r,result){
  if(result.exactRank!==undefined)return r; // TREE already opened a new anchor.
  const m=result.batches,n=result.count;
  if(!m.gt(0))return r;
  if(!m.floor().eq(m)||!published(r,m).eq(n)||!n.gt(r.n0))error('Inconsistent batch payment');
  // Elide only an exactly reversible small integer receipt. This retains
  // the historical wire format for ordinary inventory and legacy clients.
  const a=B.BN(r.context.award??1);
  if(r.version===1&&n.layer===0&&a.layer===0&&Number.isSafeInteger(a.mag)&&
     m.layer===0&&n.mag-r.n0.mag===a.mag*m.mag&&n.sub(r.n0).div(a).ceil().eq(m))return r;
  const paidBatches=encodePaid(m);
  return r.paidBatches===paidBatches?r:{...r,version:2,paidBatches};
 }
 // Exact floating expansion for comparison of finite layer-zero operands.
 // It compares the stored binary values, not their original decimal text.
 function twoSum(a,b){const s=a+b,v=s-a;return [s,(a-(s-v))+(b-v)];}
 function expansionSign(values){let expansion=[];for(const value of values){let carry=value,next=[];for(const term of expansion){const [s,e]=twoSum(carry,term);if(e!==0)next.push(e);carry=s;}if(carry!==0)next.push(carry);expansion=next;}return expansion.length?Math.sign(expansion[expansion.length-1]):0;}
 function compareFunds(record,cost){
  const c=positive(cost,'cost'),f=record.funding,acc=record.acc;
  if(f.layer===0&&acc.layer===0&&c.layer===0)return expansionSign([f.toNumber(),acc.toNumber(),-c.toNumber()]);
  const order=f.cmp(c);
  if(order===0)return acc.sign;
  if(acc.sign===0||acc.sign===order)return order;
  // Subtract the larger of the two like-signed terms first so that exact
  // cancellation exposes the smaller one, including for layered coordinates.
  const debit=acc.sign<0,total=debit?f:c,part=debit?c:f,other=acc.abs();
  const remaining=total.sub(B.max(part,other)),smaller=B.min(part,other);
  return debit?remaining.cmp(smaller):smaller.cmp(remaining);
 }
 // Historical mixed-layer settlements certified only the funding head. This
 // exception is for already published counts, including zero-cost anchors
 // carrying debt. New awards always compare both coordinates.
 function coversPublished(record,cost){
  return cost.eq(0)||compareFunds(record,cost)>=0||
   ((record.funding.layer!==0||record.acc.layer!==0||cost.layer!==0)&&record.funding.gte(cost));
 }
 // Significance is measured in the stored coordinate, before rounded F+i.
 function coordinateSignificance(income,funding){const i=positive(income,'income'),f=positive(funding,'funding');if(i.eq(0))return B.ZERO;if(f.eq(0))return B.ONE;
  if(f.layer===0)return i.div(f);
  let coordinate=f.log10(),delta=log1p(i.div(f)).div(Math.LN10);
  for(let layer=1;layer<f.layer;layer++){
   if(coordinate.eq(0)||coordinate.lt(0)&&delta.gte(coordinate.abs()))return B.ONE;
   delta=log1p(delta.div(coordinate)).div(Math.LN10);coordinate=coordinate.abs().log10();
  }
  return coordinate.eq(0)?B.ONE:delta.abs().div(coordinate.abs());
 }
 function belowThreshold(income,funding){return !positive(funding,'funding').eq(0)&&coordinateSignificance(income,funding).lt(B.BN(funding).layer>=2?EPS:EPS2);}
 function credit(record,income){const r=read(record),i=positive(income,'income');
  creditDiagnostics.calls++;
  const receipt=(merged=false,discardedCount=0,discardedCoordinate=B.ZERO,unabsorbedSignificant=0)=>{creditDiagnostics.discardedCount+=discardedCount;creditDiagnostics.discardedCoordinate=creditDiagnostics.discardedCoordinate.add(discardedCoordinate);creditDiagnostics.unabsorbedSignificant+=unabsorbedSignificant;return {record:r,merged,discardedCount,discardedCoordinate,unabsorbedSignificant};};
  if(i.eq(0))return receipt();
  const acc=r.acc.add(i);
  if(acc.eq(r.acc)){
   const delta=coordinateSignificance(i,r.funding),allowed=delta.lt(r.funding.layer>=2?EPS:EPS2);
   // A representational plateau is diagnostic, never a settlement exception.
   // Keep the existing anchor and funding; diagnostics never credit money.
   return receipt(false,allowed?1:0,allowed?delta:B.ZERO,allowed?0:1);
  }
  const next=r.funding.add(acc);if(!next.isFinite())error('Funding overflow');
  if(next.lt(0)){r.acc=decimal(acc);return receipt();}
  if(!next.eq(r.funding)){
   let remaining=r.funding.sub(next).add(acc);
   // If the new income absorbed the old compensation, it still belongs in
   // the residual when the income is transferred to the funding coordinate.
   if(!r.acc.eq(0)&&acc.eq(i))remaining=remaining.add(r.acc);
   r.acc=decimal(remaining);r.funding=decimal(next);return receipt(true);
  }
  r.acc=decimal(acc);return receipt();
 }
 function log1p(x){
  x=decimal(x);
  if(x.lte(-1))error('log1p domain');
  if(x.layer>=1&&x.mag<=-18)return x;
  if(x.abs().lt('1e-5'))return smallCorrection(x,true);
  return x.add(1).ln();
 }
 function expm1(x){
  x=decimal(x);
  if(x.layer>=1&&x.mag<=-18)return x;
  if(x.abs().lt('1e-5'))return smallCorrection(x,false);
  return x.exp().sub(1);
 }
 // Keep the order of the original Decimal polynomials. All partial
 // factors lie in (0.99999,1.00001). For |x|<=1e-9 the quadratic
 // correction is <=3.34e-19. For |x|<=1e-6 the cubic is <=2.5e-19,
 // and below 1e-5 the fourth is <=2e-21. The vendor's layer gap
 // exceeds 17 orders for every omitted add/sub. For |x|<=1e-18
 // even x/2 vanishes, so the caller can return the detached x.
 function smallCorrection(x,log){
  let factor=log?B.ONE.sub(x.div(2)):B.ONE.add(x.div(2));
  if(x.layer===0&&x.mag>1e-9){
   factor=factor.add(x.pow(2).div(log?3:6));
   if(x.mag>1e-6)factor=log?factor.sub(x.pow(3).div(4)):factor.add(x.pow(3).div(24));
  }
  return x.mul(factor);
 }
 // Addition in the bundled Decimal for two positive layer-one values
 // (or a layer-one value and a positive scalar given by its log). Retain
 // its operation order and its 17-decade cutoff, including equality.
 function sumMagnitude(x,y){
  const high=Math.max(x,y),low=Math.min(x,y),gap=high-low;
  return gap>17?high:low+Math.log10(1+Math.pow(10,gap));
 }
 function geometric(first,logStep){
  first=positive(first,'first cost');logStep=positive(logStep,'log ratio');
  const ratio=logStep.exp(),den=logStep.lt('1e-5')?expm1(logStep):ratio.sub(1);
  return {key:JSON.stringify(['geometric',String(first),String(logStep)]),scale:first,logStep,
   cost(m){m=positive(m,'batches');
    if(m.eq(0))return B.ZERO;
    if(m.eq(1))return first;
    if(logStep.eq(0))return first.mul(m);
    // Same ordered Decimal operations as ratio.pow(m) for these layers:
    // absLog10(ratio) is a normal scalar; multiplying m adds its log to
    // the coordinate. pow10 then raises the layer. Subtracting one from
    // a positive layer-two value and dividing a layer-two product by a
    // normal scalar both preserve that coordinate in the bundled Decimal.
    if(m.layer===1&&m.mag>=16&&m.mag<1e6&&logStep.sign===1&&logStep.layer===0&&logStep.mag>=1e-5&&
       ratio.layer===0&&ratio.mag>1.000001&&ratio.mag<1e10&&
       den.layer===0&&den.mag>1e-6&&den.mag<1e10&&first.sign>0&&first.mag>0){
     const exponent=m.mag+Math.log10(Math.log10(ratio.mag));
     // Both the exponent and the price must remain on the indicated
     // layers. The scalar divisor then cannot change a layer-two price.
     if(exponent>=16){
      if(first.layer===0)return B.Decimal.fromComponents(1,2,exponent);
      if(first.layer===1||first.layer===2&&first.mag>=16){
       const offset=first.layer===1?Math.log10(first.mag):first.mag;
       return B.Decimal.fromComponents(1,2,sumMagnitude(exponent,offset));
      }
      const value=first.mul(B.Decimal.fromComponents(1,2,exponent));
      if(value.layer===2&&value.mag>=16&&Number.isFinite(value.mag))return value;
     }
    }
    const nativePower=ratio.layer===0&&m.layer===0&&m.lte(32)?Math.pow(ratio.toNumber(),m.toNumber()):NaN;
    const power=Number.isFinite(nativePower)?B.BN(nativePower):ratio.pow(m);
    return first.mul(logStep.lt('1e-5')?expm1(logStep.mul(m)):power.sub(1)).div(den);
   },
   seed(f){
    if(first.eq(0)||f.lt(first))return B.ZERO;
    if(logStep.eq(0))return f.div(first).floor();
    const x=f.ln().sub(first.ln()).add(den.ln());
    // At x >= 1e20 on layer one exp(-x) has reciprocal layer two.
    // Every correction in log1p remains reciprocal and Decimal.add
    // returns x. The scalar seed never authorizes a payment.
    const l=x.sign>0&&x.layer===1&&x.mag>=20&&x.mag<1e6?x:x.gt(40)?x.add(log1p(x.neg().exp())):log1p(x.exp());
    return l.div(logStep).floor();
   },
   fee(m){return first.mul(logStep.mul(m).exp());}};
 }
 // The projected solve is a search hint. Its cache is deliberately blind to
 // tail identity. Recheck the actual purse outside that cache on every use.
 // A decimal block encloses a positive value by [lo,hi]*10^e.
 // Concatenating geometric runs uses S(a+b)=S(a)+R^a*S(b).
 // Keep a relative exponent: neither the power nor its zero padding is expanded.
 function geometricBounds(base,ratio,origin,award,m,places){
  return prepareGeometricBounds(base,ratio,origin,award)(m,places);
 }
 // Private to one anchored curve. A quotation depends on its precision
 // and exact integer coordinate, never on the balance of the purchaser.
 function prepareGeometricBounds(base,ratio,origin,award){
  let quote,precision;
  const prices=new Map(),valid=x=>x.layer===0&&Number.isSafeInteger(x.mag)&&x.sign>=0;
  return (m,places)=>{
   if(!valid(m)||!m.sign||!valid(origin)||!valid(award))return null;
   const key=m.mag+'|'+places;
   const hit=prices.get(key);
   if(hit)return hit;
   if(!quote||places!==precision){
    quote=geometricLadder(base,ratio,origin,award,places);
    precision=places;
   }
   const result=quote?.(m.mag)??null;
   if(result){
    Object.freeze(result.lo);Object.freeze(result.hi);Object.freeze(result);
    if(prices.size>=32)prices.delete(prices.keys().next().value);
    prices.set(key,result);
   }
   return result;
  };
 }
 // Most 64-place products have 127 or 128 digits. Exact powers of ten
 // give the same shift as the general digit count without conversion.
 const unit64=10n**64n,unit63=unit64/10n;
 const min127=unit63*unit63,min128=min127*10n,min129=min128*10n;
 function geometricLadder(base,ratio,origin,award,places){
  function atom(v){
   const parts=/^(\d+)(?:\.(\d+))?(?:e\+?(-?\d+))?$/i.exec(String(v));
   if(!parts)return null;
   const f=parts[2]||'',n=BigInt(parts[1]+f);
   return {lo:n,hi:n,e:BigInt(parts[3]||0)-BigInt(f.length)};
  }
  const b=atom(base),q=atom(ratio);
  if(!b||!q)return null;
  const one={lo:1n,hi:1n,e:0n};
  function bound(lo,hi,e){
   if(places===64&&hi>=min127&&hi<min129){
    const wide=hi>=min128,k=wide?unit64:unit63;
    return {lo:lo/k,hi:(hi+k-1n)/k,e:e+(wide?64n:63n)};
   }
   const shift=String(hi).length-places;
   if(shift<=0)return {lo,hi,e};
   const k=10n**BigInt(shift);
   return {lo:lo/k,hi:(hi+k-1n)/k,e:e+BigInt(shift)};
  }
  const mul=(x,y)=>bound(x.lo*y.lo,x.hi*y.hi,x.e+y.e);
  function add(x,y){
   if(!x)return y;
   if(x.e<y.e)return add(y,x);
   const gap=x.e-y.e;
   if(!gap)return bound(x.lo+y.lo,x.hi+y.hi,y.e);
   if(gap>BigInt(places+1))return bound(x.lo,x.hi+1n,x.e);
   const k=10n**gap;
   return bound(x.lo*k+y.lo,x.hi*k+y.hi,y.e);
  }
  function pow(x,n){
   let p=one;
   for(;n;n=Math.floor(n/2)){if(n%2)p=mul(p,x);if(n>1)x=mul(x,x);}
   return p;
  }
  const steps=[pow(q,award.mag)],blocks=[one],first=mul(b,pow(q,origin.mag));
  return count=>{
   let total=null,weight=first;
   for(let n=count,i=0;n;n=Math.floor(n/2),i++){
    const step=steps[i],block=blocks[i];
    if(n%2){total=add(total,mul(weight,block));if(n>1)weight=mul(weight,step);}
    if(n>1&&steps.length===i+1){
     blocks.push(add(block,mul(step,block)));
     steps.push(mul(step,step));
    }
   }
   const word=n=>String(n)+'e'+String(total.e);
   return {lo:[word(total.lo)],hi:[word(total.hi)],exact:total.lo===total.hi};
  };
 }
 function quoteWords(model,m,cost){
  return model.quoteWords?.(m,cost)??[String(cost)];
 }
 function coversLedger(words,model,m,cost){
  return cost.eq(0)||ledgerOrder(words,model,m,cost)>=0;
 }
 // One solve, one immutable, fully decoded purse. Only disjoint directed
 // logarithm intervals prove an order. Equal projections and overlapping
 // intervals always go back to Amount.compare, including signed tails.
 function priceOrder(words){
  const A=W.Core.Amount,P=W.Core.AmountProducts;
  if(!A?.enabled())return null;
  if(words.length<64){
   // A short, immutable purse still has only one exact value per solve.
   // Decode lazily inside ledgerOrder's debt handling. No result crosses
   // into another solve, even if the projected balances are identical.
   if(words.length<2||!Object.isFrozen(words)||!words.every(x=>typeof x==='string'))return null;
   let purse;
   const compare=quote=>A.compare(purse,quote);
   return ()=>{
    if(!purse)purse=A.fromParts(0,words);
    return compare;
   };
  }
  if(!P.extended(words))return null;
  words=P.preparedView(words);
  let amount,range;
  P.prepareFundingView(words);
  const bounds=value=>P.logarithm(A.wordView(value),W.Core.CertifiedRankMath.context(32));
  function compare(quote){
   const order=P.fundingOrder(words,A.wordView(quote));
   if(order!==null)return order;
   if(!amount){
    // Historical signed funding can represent debt. Match ledgerOrder's
    // unprepared path, without catching errors from the quotation itself.
    try{amount=A.fromParts(0,words);}
    catch(error){if(error.code==='amount-negative')return -1;throw error;}
   }
   if(range!==null&&A.wordView(quote).length===1){
    try{
     if(!range)range=bounds(amount);
     const other=bounds(quote);
     if(range.lo>other.hi)return 1;
     if(range.hi<other.lo)return -1;
    }catch(error){
     if(!error.capacity&&error.code!=='rank-cost-unresolved'&&error.code!=='amount-unresolved')throw error;
     range=null;
    }
   }
   return A.compare(amount,quote);
  }
  return ()=>compare;
 }
 function ledgerOrder(words,model,m,cost,prepared=null,towerPrice=null){
  if(cost.eq(0))return W.Core.AmountLedger.sign(words);
  if(model.naturalFunding&&!model.quoteBounds&&!model.quoteWords&&cost.sign===1){
   const order=W.Core.SignedLedger.fundingOrder(words,String(cost));
   if(order!==null)return order;
  }
  const A=W.Core.Amount;
  let compare,firstBounds;
  if(towerPrice&&cost.layer===2&&(!model.quoteWords||
     m.layer>0&&model.quoteWords===model.layeredScalarQuote)){
   const order=towerPrice(cost);
   if(order!==null){
    firstBounds=model.quoteBounds?.(m,64);
    if(!firstBounds)return order;
   }
  }
  if(model.sparsePricing&&cost.layer<=1&&m.layer===0&&words.length<16&&
     !W.Core.State?.loadNormalizationId?.()){
   firstBounds=model.quoteBounds(m,64);
   if(firstBounds){
    const order=A.sparsePriceOrder(words,firstBounds);
    if(order!==null)return order;
   }
  }
  try{
   if(prepared)compare=prepared();
   else {const amount=A.fromParts(0,words);compare=quote=>A.compare(amount,quote);}
  }catch(e){
   if(e.code==='amount-negative')return -1;
   throw e;
  }
  for(const precision of [64,192,640,2048]){
   const bounds=precision===64&&firstBounds?firstBounds:model.quoteBounds?.(m,precision);
   if(!bounds)return compare(A.fromParts(0,quoteWords(model,m,cost)));
   const lower=compare(A.fromParts(0,bounds.lo));
   if(bounds.exact||lower<0)return lower;
   if(compare(A.fromParts(0,bounds.hi))>0)return 1;
  }
  throw Object.assign(Error('Geometric purchase proof unresolved'),{code:'amount-unresolved',capacityReason:'geometric-proof'});
 }
 // Both bounds must be checked against the same post-credit signed purse.
 // Reuse only its decoder and directed bounds, never the pre-credit order.
 const probeKey=(m,c)=>m.sign+'|'+m.layer+'|'+m.mag+'|'+c.sign+'|'+c.layer+'|'+c.mag;
 function samePriceInterval(words,model,batches,spent,nextCost){
  return proveInterval(words,model,batches,spent,nextCost,null);
 }
 // m+1 can be indistinguishable from m. Accept only immediate
 // successors on BOTH grids, with the same forward and inverse maps as
 // solveImpl. Reprice both endpoints and compare the signed purse below.
 // No continuation, mutable balance or coordinate survives the posting.
 const successorBits=new DataView(new ArrayBuffer(8));
 function nextCoordinate(x){
  successorBits.setFloat64(0,x.mag);
  successorBits.setBigUint64(0,successorBits.getBigUint64(0)+1n);
  return B.Decimal.fromComponents(1,1,successorBits.getFloat64(0));
 }
 function priceSuccessor(record,options,model,m,spent,nextCost){
  const count=options?.previous;
  if(!options?.allowNearSeed||options.limit!=null||model.withFunding||model.quoteWords||
     record.context.type!=='exponential'||record.version!==2||record.paidBatches!==encodePaid(m)||
     m.sign!==1||m.layer!==1||m.mag<24||m.mag>=1024||count?.layer!==1||count.sign!==1||
     !(model.logStep?.gt(0)&&nextCost.gt(spent))||record.funding.gt(nextCost))return null;
  const award=B.BN(record.context.award);
  if(!(award.eq(1)||award.eq(2))||!published(record,m).eq(count))return null;
  const next=nextCoordinate(m),stock=nextCoordinate(count);
  if(!next.gt(m)||!stock.gt(count)||!published(record,next).eq(stock)||
     !stock.sub(record.n0).div(award).ceil().eq(next))return null;
  return model.cost(m).eq(spent)&&model.cost(next).eq(nextCost)?next:null;
 }
 function proveInterval(words,model,batches,spent,nextCost,probes,record,options){
  let next=batches.add(1);
  if(!next.gt(batches)){
   if(!record||words.length>=32)return false;
   next=priceSuccessor(record,options,model,batches,spent,nextCost);
   if(!next)return false;
  }
  const prepared=priceOrder(words);
  const tower=spent.layer===2||nextCost.layer===2?W.Core.AmountProducts?.prepareTowerPrice(words):null;
  function covers(m,c){
   if(c.eq(0))return true;
   const key=probes&&probeKey(m,c);
   if(probes?.has(key))return probes.get(key);
   const result=ledgerOrder(words,model,m,c,prepared,tower)>=0;
   if(probes&&probes.size<1024)probes.set(key,result);
   return result;
  }
  return covers(batches,spent)&&!covers(next,nextCost);
 }
 function solve(record,model,options={}){
  return solveImpl(record,model,options,null);
 }
 // Only the private posting cursor owns this function. A continuation
 // always re-enters the same suspended solve with the same captured inputs.
 function prepareSolve(record,model,options){
  const probes=new Map();
  const solveCurrent=()=>{
   try{
    const result=solveImpl(record,model,options,probes);
    probes.clear();
    return result;
   }catch(error){
    if(!W.Core.CertifiedRankMath.isSuspension(error))probes.clear();
    throw error;
   }
  };
  // One private credit owns this curve and purse. A failed interval test
  // has already proved one or both prices needed by the ensuing search.
  const purse=options.fullFunds;
  solveCurrent.samePriceInterval=(m,c,next)=>proveInterval(purse,model,m,c,next,probes,record,options);
  return solveCurrent;
 }
 function solveImpl(record,model,options,probes){
  const words=options.fullFunds;
  if(!words)return estimate(record,model,options);
  record=read(record);
  const prev=positive(options.previous??record.n0,'previous count'),a=positive(record.context.award??1,'award');
  if(!a.gt(0))error('Zero award');
  const origin=record.n0,old=paidCount(record,prev);
  const cap=options.limit==null?null:old.add(positive(options.limit,'limit').floor());
  // Reuse only prices of this invocation's curve. The exact funding
  // comparisons below stay independent of the scalar estimate. A resumed
  // or memoized estimate may leave this local map empty, which is safe.
  const prices=new Map();
  function price(m){
   const key=m.sign+'|'+m.layer+'|'+m.mag;
   if(prices.has(key))return prices.get(key);
   const value=positive(model.cost(m),'cost');
   prices.set(key,value);
   return value;
  }
  // This is the very first scalar exit of solveSteps, using this
  // invocation's validated paid coordinate and price table. It supplies
  // only a seed. Both ledger comparisons below are still mandatory,
  // even when adding one batch does not change the projected inventory.
  let guess;
  const integerSeed=options.allowNearSeed&&model.sparsePricing&&record.funding.layer===1&&words.length<16;
  if((options.checkOpeningPrice||integerSeed)&&!cap&&record.context.type==='exponential'&&
     !W.Core.State?.loadNormalizationId?.()&&model.logStep?.gt(0)){
   const paid=price(old),successor=old.add(1),first=price(successor);
   if(first.gt(0)&&(model.compareFunds??compareFunds)(record,first)<0){
    guess=estimateResult(record,prev,old,prev,paid,{
     costCalls:successor.eq(old)?1:2,newton:0,binary:0,correction:0,fallback:false});
    guess.nextCost=first;
   }else if(integerSeed&&
            !model.compareFunds&&!model.withFunding&&!model.quoteWords&&(a.eq(1)||a.eq(2))&&
            origin.layer===0&&prev.layer===0&&old.layer===0&&Number.isSafeInteger(origin.mag)&&Number.isSafeInteger(prev.mag)){
    // A bracketed integer inverse needs no Newton correction. This only
    // replaces the scalar estimate. The paid price, candidate and successor
    // must still pass the signed-ledger checks below on this invocation.
    const m=positive(model.seed(record.funding),'estimate').floor();
    if(m.gt(old)&&m.layer===0&&Number.isSafeInteger(m.mag+1)&&
       Number.isSafeInteger(origin.mag+a.mag*(m.mag+1))){
     const count=published(record,m),next=m.add(1);
     if(count.layer===0&&count.gt(prev)&&published(record,next).eq(count.add(a))){
      const spent=price(m),upper=price(next);
      if(upper.gt(spent)&&compareFunds(record,spent)>=0&&compareFunds(record,upper)<0)
       guess=estimateResult(record,prev,m,count,spent,{
        costCalls:prices.size,newton:0,binary:0,correction:0,fallback:false});
     }
    }
   }
  }
  if(!guess)guess=estimate(record,model,{...options,checkLedger:true},price);
  // A resumed archive search replays earlier probes. Bind each completed
  // comparison to its immutable purse, price curve and exact Decimal inputs.
  const replay=W.Core.State?.loadNormalizationId?.()&&Object.isFrozen(words)&&Object.isFrozen(model);
  const prepared=replay?null:priceOrder(words);
  const P=W.Core.AmountProducts;
  const towerPrice=!replay&&P&&record.funding.layer>=2?P.prepareTowerPrice(words):null;
  const verify=(m,c)=>replay
   ?W.Core.State.normalizationTask('load-price-proof',[words,model,m.sign,m.layer,m.mag,c.sign,c.layer,c.mag],
     function*(){return yield ()=>coversLedger(words,model,m,c);})
   :c.eq(0)||ledgerOrder(words,model,m,c,prepared,towerPrice)>=0;
  const affordable=probes?(m,c)=>{
   const key=probeKey(m,c);
   if(probes.has(key))return probes.get(key);
   const covered=verify(m,c);
   if(probes.size<1024)probes.set(key,covered);
   return covered;
  }:verify;
  const paid=old.eq(guess.batches)?guess.spent:price(old);
  const inherited=options.retainedDebt&&record.acc.sign<0&&(paid.layer>0||record.acc.layer>0)&&record.funding.eq(paid);
  if(!inherited&&!affordable(old,paid))error('Published count exceeds funding','payment-proof');
  // Search only representable, whole awarded batches. No price equality
  // shortcut: adjacent batches may have the same projected price.
  // Preserve the stock grid, including repeated coordinates. On this
  // range multiplication by a scalar adds its log, and floor is identity.
  // Never take the inverse of a rounded stock to authorize payment.
  const layered=model.sparsePricing&&!replay&&a.layer===0&&a.mag>=1&&a.mag<=1024&&
   (origin.layer===0||origin.layer===1&&origin.mag>=16)&&!B.coordinateArithmetic.active();
  const stride=layered?Math.log10(a.mag):0,anchor=layered&&origin.sign?
   (origin.layer===0?Math.log10(origin.mag):origin.mag):null;
  function stockAt(m){
   if(layered&&m.sign===1&&m.layer===1&&m.mag>=16&&m.mag<1e6){
    const mag=m.mag+stride;
    return B.Decimal.fromComponents(1,1,anchor===null?mag:sumMagnitude(mag,anchor));
   }
   return origin.add(a.mul(m)).floor();
  }
  const represent=m=>{
   if(m.lte(old))return old;
   const n=stockAt(m);
   return n.lte(prev)?old:m;
  };
  const at=m=>m.eq(guess.batches)?guess.spent:m.eq(old)?paid:
   guess.nextCost&&m.eq(old.add(1))?guess.nextCost:price(m);
  const fits=m=>m.eq(old)||((!cap||m.lte(cap))&&affordable(m,at(m)));
  const result=(m,nextCost,upper)=>{
   const spent=at(m),count=m.eq(old)?prev:stockAt(m);
   const result={...guess,batches:m,count,gained:count.sub(prev),spent,
    balance:B.max(0,record.funding.sub(spent)),nextCost:m.eq(old)?nextCost:undefined};
   // Keep a post-purchase upper endpoint only when this solve actually
   // priced the immediate successor on both the batch and stock grids.
   // It is private to a single-row live posting, never a save field.
   if(options.keepOpening&&upper&&nextCost&&!cap&&m.gt(old)&&nextCost.gt(spent)&&!model.withFunding&&!model.quoteWords){
    if(m.layer===0&&count.layer===0&&a.layer===0&&Number.isSafeInteger(m.mag+1)&&
       Number.isSafeInteger(count.mag+a.mag)&&upper.eq(m.add(1))&&published(record,upper).eq(count.add(a)))
     result.openingCost=nextCost;
    else if(m.layer===1&&count.layer===1&&m.mag>=24&&m.mag<1024&&
       record.context.type==='exponential'&&(a.eq(1)||a.eq(2))&&upper.eq(nextCoordinate(m))){
     const stock=nextCoordinate(count);
     if(stock.gt(count)&&published(record,upper).eq(stock)&&stock.sub(origin).div(a).ceil().eq(upper))
      result.openingCost=nextCost;
    }
   }
   return result;
  };
  // The purse may have set a high bound already, or the inverse may
  // have been recomputed from the full signed words. Only probe inside
  // this solve. A failed local proof must leave the old bracket intact.
  function tryNearSeed(seed,knownUpper){
   if(cap||inherited||replay||record.context.type!=='exponential'||!model.logStep?.gt(0)||
      !(a.eq(1)||a.eq(2))||seed.sign!==1||seed.layer!==1||!(seed.mag>0&&seed.mag<1024)||
      !seed.gt(lo)||!seed.floor().eq(seed))return null;
   const bits=new DataView(new ArrayBuffer(8));
   function neighbour(x,up){
    bits.setFloat64(0,x.mag);
    bits.setBigUint64(0,bits.getBigUint64(0)+(up?1n:-1n));
    const mag=bits.getFloat64(0),m=B.Decimal.fromComponents(1,1,mag);
    return m.layer===1&&m.mag===mag&&m.floor().eq(m)&&(up?m.gt(x):m.lt(x))?m:null;
   }
   try{
    const up=!knownUpper&&fits(seed);
    let last=seed;
    for(let i=0;i<4;i++){
     const probe=neighbour(last,up);
     if(!probe||probe.lt(lo)||probe.lte(old)||probe.mag>=1024)return null;
     if(fits(probe)===up){last=probe;continue;}
     const lower=up?last:probe,upper=up?probe:last;
     const stock=m=>origin.add(a.mul(m)).floor();
     const left=stock(lower),right=stock(upper);
     if(left.layer!==1||right.layer!==1||!left.gt(prev)||!neighbour(left,true)?.eq(right)||
        !left.sub(origin).div(a).ceil().eq(lower)||!right.sub(origin).div(a).ceil().eq(upper))return null;
     // Both sides must be unambiguous. In particular a different paid
     // coordinate can publish the same inventory and even the same price.
     const before=neighbour(lower,false),after=neighbour(upper,true);
     if(!before||!after||!stock(before).lt(left)||!stock(after).gt(right))return null;
     return {lower,upper};
    }
   }catch(error){
    // An optional extra quote may straddle a geometric price bound.
    // Suspension, invalid payments and other failures must propagate.
    if(error.code!=='amount-unresolved'||error.capacityReason!=='geometric-proof')throw error;
   }
   return null;
  }
  let lo=guess.batches,hi=null;
  if(!fits(lo)){
   hi=lo;lo=old;
   const prior=represent(hi.sub(1));
   if(prior.gt(lo)&&prior.lt(hi)&&fits(prior))return result(prior,at(hi),hi);
   if(options.allowNearSeed&&hi.layer===1){
    const nearby=tryNearSeed(hi,true);
    if(nearby)return result(nearby.lower,at(nearby.upper),nearby.upper);
   }
  }
  // Keep the established search unchanged whenever it certifies a result.
  // With a poor seed, repeated doubling can spend all 128 probes merely
  // reaching layer two. Rescue that case in layer/magnitude coordinates.
  // The bounds are hints only: every payment and successor still uses fits.
  // A failed upper probe leaves the lower endpoint unchanged. Its
  // successor is determined only by the two grids, never by the purse.
  let previousLower,previousNext;
  const normalProbes=128,coordinateProbes=192;
  for(let i=0;i<normalProbes+coordinateProbes;i++){
   if(cap&&lo.gte(cap))return result(lo);
   let next=lo===previousLower?previousNext:
    layered&&lo.layer===1&&lo.mag>17?lo:represent(lo.add(1));
   if(next.lte(lo)){
    // Advance the public count by one coordinate, not a rounded-away batch.
    const count=lo.eq(old)?prev:stockAt(lo);
    const view=new DataView(new ArrayBuffer(8));view.setFloat64(0,count.mag);
    // Subtraction of a nonzero anchor can round several successive
    // inventory coordinates onto the same whole batch. Probe in order,
    // without charging or skipping an intervening distinct purchase.
    for(let j=0;j<64&&next.lte(lo);j++){
     view.setBigUint64(0,view.getBigUint64(0)+1n);
     const quantity=B.Decimal.fromComponents(1,count.layer,view.getFloat64(0));
     next=represent(quantity.sub(origin).div(a).ceil());
    }
    if(next.lte(lo))throw Object.assign(Error('Unrepresentable batch successor'),{
     code:'amount-unresolved',capacityReason:'batch-successor'
    });
   }
   previousLower=lo;previousNext=next;
   if(cap&&next.gt(cap))return result(lo);
   if(hi&&next.gte(hi))return result(lo,cap&&hi.gt(cap)?undefined:at(hi),hi);
   if(!hi){
    if(!fits(next))return result(lo,at(next),next);
    lo=next;
    if(cap&&lo.gte(cap))return result(lo);
    // A head and signed carry can cancel even when the full ledger pays
    // many batches. Once the next purchase is proved, reseed from the
    // complete purse. This is only a hint: fits still prices every probe.
    // Exact integer inverses sometimes miss the final affordable batch by
    // one. Check its successor before doubling into a very distant bracket.
    if(i===0&&lo.layer===0&&lo.mag>1e8&&lo.mag<9e15-1&&Number.isSafeInteger(lo.mag+1)&&model.quoteBounds){
     const adjacent=represent(lo.add(1));
     if(adjacent.gt(lo)&&(!cap||adjacent.lte(cap))&&!fits(adjacent))return result(lo,at(adjacent),adjacent);
    }
    let target=B.max(lo.add(1),lo.mul(2));
    if(i===0 && model.seed){
     const funds=W.Core.AmountLedger.value(words);
     if(funds.gt(0)){
      const seed=positive(model.seed(funds),'estimate').floor();
      // A cancelled funding head can leave the scalar estimate at the old
      // count. Search around the complete purse's inverse first. Only two
      // consecutive, independently priced whole batches can end the search.
      if(record.context.type==='exponential'&&model.quoteBounds&&seed.layer===0&&seed.mag>1e8&&
         seed.mag<9e15-128&&seed.gt(lo)&&(!cap||seed.lte(cap))){
       let good=lo,bad=null;
       const seedFits=fits(seed);
       if(seedFits)good=seed;else bad=seed;
       for(const distance of [1,4,16,64]){
        const probe=B.BN(seed.mag+(seedFits?distance:-distance));
        if(probe.lte(lo)||cap&&probe.gt(cap))break;
        if(fits(probe))good=probe;else bad=probe;
        if(bad&&bad.mag-good.mag<=64)break;
       }
       if(bad&&bad.mag-good.mag<=64){
        while(bad.mag-good.mag>1){
         const mid=B.BN(good.mag+Math.floor((bad.mag-good.mag)/2));
         if(fits(mid))good=mid;else bad=mid;
        }
        return result(good,at(bad),bad);
       }
      }
      // For high exponential imprints the scalar inverse of the complete
      // purse often misses by a few binary64 coordinates. Verify consecutive
      // batches AND consecutive published counts. Reject any anchor/award
      // rounding, limit or plateau which breaks this one-to-one mapping.
      if(record.context.type==='exponential'&&model.logStep?.gt(0)&&
         seed.layer===1&&seed.mag>36&&seed.mag<1024&&seed.gt(lo)&&
         (a.eq(1)||a.eq(2))&&(!cap||seed.lt(cap))){
       const bits=new DataView(new ArrayBuffer(8));
       const adjacent=(value,offset)=>{
        bits.setFloat64(0,value.mag);
        bits.setBigUint64(0,bits.getBigUint64(0)+offset);
        return B.Decimal.fromComponents(1,1,bits.getFloat64(0));
       };
       const covered=fits(seed),direction=covered?1n:-1n;
       let prior=seed;
       for(let step=0;step<4;step++){
        const probe=adjacent(prior,direction);
        if(probe.lt(lo)||cap&&probe.gt(cap))break;
        if(fits(probe)!==covered){
         const lower=covered?prior:probe,upper=covered?probe:prior;
         const left=origin.add(a.mul(lower)).floor(),right=origin.add(a.mul(upper)).floor();
         if(left.gt(prev)&&left.layer===1&&right.layer===1&&adjacent(left,1n).eq(right)&&
            left.sub(origin).div(a).ceil().eq(lower)&&right.sub(origin).div(a).ceil().eq(upper))
          return result(lower,at(upper),upper);
         break;
        }
        prior=probe;
       }
      }
      if(options.allowNearSeed&&seed.layer===1&&seed.mag<=36){
       const nearby=tryNearSeed(seed,false);
       if(nearby)return result(nearby.lower,at(nearby.upper),nearby.upper);
      }
      // In region two, the ten-level anchor can be smaller than one ULP.
      // Trust neither the inverse nor its rounded cost. Only return after
      // proving consecutive published counts on opposite sides of the price.
      if(record.context.region===1&&a.eq(1)&&seed.layer===1&&seed.mag>20&&
         seed.gt(lo)&&(!cap||seed.lte(cap))&&origin.add(seed).eq(seed)){
       const view=new DataView(new ArrayBuffer(8));view.setFloat64(0,seed.mag);
       const bits=view.getBigUint64(0);
       const offset=d=>{view.setBigUint64(0,bits+d);return B.Decimal.fromComponents(1,1,view.getFloat64(0));};
       const covered=fits(seed),lower=covered?seed:offset(-1n),upper=covered?offset(1n):seed;
       if(lower.gte(lo)&&(!cap||upper.lte(cap))&&origin.add(lower).eq(lower)&&origin.add(upper).eq(upper)&&
          upper.sub(origin).ceil().eq(upper)&&(covered?!fits(upper):fits(lower)))return result(lower,at(upper),upper);
      }
      target=B.max(target,seed);
     }
    }
    // Repeated doubling can exhaust the proof budget or stall entirely
    // at higher layers. Grow in the stored coordinate for a distant bound.
    if(i>=4 && lo.layer>0)target=B.max(target,B.Decimal.fromComponents(1,lo.layer,lo.mag*2));
    if(i>=normalProbes&&lo.layer>0){
     const jump=2**Math.min(52,i-normalProbes);
     const layer=lo.layer+jump;
     if(Number.isSafeInteger(layer))target=B.Decimal.fromComponents(1,layer,lo.mag);
    }
    const upper=represent(cap?B.min(cap,target):target);
    if(upper.lte(lo))continue;
    if(fits(upper)){lo=upper;continue;}
    hi=upper;
   }
   // A rounded inverse often overshoots by one representable count.
   // A predecessor is only a hint. Verify it with the complete ledger,
   // then let the normal successor proof accept or refine the bracket.
   // Only the identity map can use a coordinate predecessor. An anchor
   // or award may map adjacent batch coordinates to one published count.
   if(i===0&&origin.eq(0)&&a.eq(1)&&prev.eq(0)&&hi.layer===1&&hi.mag>0&&hi.sub(1).eq(hi)){
    const bits=new DataView(new ArrayBuffer(8));bits.setFloat64(0,hi.mag);
    bits.setBigUint64(0,bits.getBigUint64(0)-1n);
    const prior=represent(B.Decimal.fromComponents(1,1,bits.getFloat64(0)).floor());
    if(prior.gt(lo)&&prior.lt(hi)&&fits(prior)){lo=prior;continue;}
   }
   // Bisection in value space can round to hi for every high-layer
   // midpoint. Halve large gaps in magnitude, then verify as usual.
   let middle=layered&&lo.layer===1&&hi.layer===1&&lo.mag>=16&&hi.mag<1e6?
    B.Decimal.fromComponents(1,1,sumMagnitude(lo.mag,hi.mag)+Math.log10(0.5)):
    lo.add(hi).div(2).floor();
   if(hi.layer>0 && (hi.layer>1 || hi.layer!==lo.layer || hi.mag-lo.mag>1 || middle.gte(hi))){
    const lower=lo.layer===hi.layer?lo.mag:
     lo.layer+1===hi.layer?Math.log10(Math.max(1,lo.mag)):0;
    const probe=B.Decimal.fromComponents(1,hi.layer,lower+(hi.mag-lower)/2).floor();
    if(probe.gt(lo)&&probe.lt(hi))middle=probe;
   }
   if(i>=normalProbes&&hi.layer>lo.layer+1){
    // Halve the remaining layer interval before refining a mantissa.
    const layer=lo.layer+Math.floor((hi.layer-lo.layer)/2);
    middle=B.Decimal.fromComponents(1,layer,hi.mag).floor();
   }
   const mid=represent(middle);
   if(mid.lte(lo)||mid.gte(hi)){
    if(!fits(next))return result(lo,at(next),next);
    lo=next;
   }else if(fits(mid))lo=mid;else hi=mid;
  }
  throw Object.assign(Error('Batch purchase proof budget exhausted'),{
   code:'amount-unresolved',capacityReason:'batch-proof-budget',
   search:{lower:String(lo),upper:hi&&String(hi),previous:String(prev),probes:normalProbes+coordinateProbes}
  });
 }
 // Scalar estimates can also establish a paid/unpaid pair before
 // returning. Do not extend public estimate receipts or durable records.
 const scalarOpenings=new WeakMap();
 function openingCost(result){return result?.nextCost||result?.openingCost||scalarOpenings.get(result);}
 function estimateResult(record,prev,batches,count,spent,diagnostics){
  const {costCalls,newton,binary,correction,fallback}=diagnostics;
  solveDiagnostics.calls++;
  solveDiagnostics.costCalls+=costCalls;
  solveDiagnostics.maxCostCalls=Math.max(solveDiagnostics.maxCostCalls,costCalls);
  solveDiagnostics.newton+=newton;solveDiagnostics.binary+=binary;solveDiagnostics.correction+=correction;
  if(fallback)solveDiagnostics.fallbacks=(solveDiagnostics.fallbacks||0)+1;
  return {record,batches,count,gained:count.sub(prev),spent,
   balance:B.max(0,record.funding.sub(spent)),acc:record.acc,diagnostics};
 }
 function estimate(record,model,options={},price=null){
  const r=price?record:read(record),previous=options.previous??r.n0,limit=options.limit??null;
  const key=JSON.stringify([r,String(previous),limit==null?null:String(limit),model.key??null,!!options.checkLedger]);
  // Only private arithmetic is suspended. Domain adapters publish after this
  // task returns; candidate cancellation owns the task and all memo entries.
  const start=()=>solveSteps(r,model,{previous,limit,price,checkLedger:options.checkLedger});
  if(model.key)return W.Core.CertifiedRankMath.task('closed-solve|'+key,start);
  const it=start();let n=it.next();while(!n.done)n=it.next(typeof n.value==='function'?n.value():undefined);return n.value;
 }
 // Each successful quote adds exactly one key. Keep the generator
 // shared but its map, callback and suspended work private to the solve.
 function* estimateCost(m,memo,price,model){
  const key=String(m);
  if(memo.has(key))return memo.get(key);
  const value=yield ()=>price?price(m):positive(model.cost(m),'cost');
  memo.set(key,value);
  return value;
 }
 function* solveSteps(r,model,{previous,limit,checkLedger,price}){
  const comparePrice=model.compareFunds??compareFunds;
  const a=positive(r.context.award??1,'award'),prev=positive(previous,'previous count');if(!a.gt(0))error('Zero award');
  const origin=r.n0,old=paidCount(r,prev);if(prev.lt(origin))error('External count change requires reanchor');
  const cap=limit==null?null:old.add(positive(limit,'limit').floor()),funds=r.funding,memo=new Map();let newton=0,binary=0,correction=0,fallback=false;
  const cost=m=>estimateCost(m,memo,price,model);
  const paid=yield* cost(old);
  if(!checkLedger&&!coversPublished(r,paid))error('Published count exceeds funding','payment-proof');
  const adjacent=(v,up)=>{if(v.layer===0&&v.lt(1e12))return v.add(up?1:-1).floor();const bits=new DataView(new ArrayBuffer(8));bits.setFloat64(0,v.mag);bits.setBigUint64(0,bits.getBigUint64(0)+((v.mag>=0)===up?1n:-1n));return B.Decimal.fromComponents(v.sign,v.layer,bits.getFloat64(0)).floor();};
  const representation=m=>{
   const count=m.lte(old)?prev:B.max(prev,origin.add(a.mul(m))).floor();
   if(count.eq(prev))return {count:prev,m:old};
   // Legacy scalar callers can replay only the visible level. At layered
   // unit prices retain their conservative upper quote when it reproduces
   // this very same level. Never reduce the debit to a rounded inverse.
   if(!checkLedger&&a.eq(1)&&m.layer>0){
    const upper=count.sub(origin).ceil();
    if(upper.gt(m)&&published(r,upper).eq(count))m=upper;
   }
   return {count,m};
  };
  function output(candidate,spent){
   return estimateResult(r,prev,candidate.m,candidate.count,spent,{costCalls:memo.size,newton,binary,correction,fallback});
  }
  const original={count:prev,m:old};if(cap!==null&&cap.lte(old))return output(original,paid);
  const first=yield* cost(old.add(1));
  if(first.eq(0))return output(original,paid);
  if(comparePrice(r,first)<0){
   // These are the two prices just verified for this published count. A
   // caller retaining the same curve may check new funds against them.
   const result=output(original,paid);result.nextCost=first;return result;
  }
  const scale=positive(model.scale??first,'scale');let m=B.max(old,positive(model.seed(funds),'estimate').floor());if(cap!==null)m=B.min(m,cap);
  let lo=old,hi=null,converged=false;
  // The Newton evaluations and the final payment check call the SAME Decimal
  // function, bound to the SAME scale and origin. No second fee convention.
  for(let j=0;j<(model.maximumNewtonIterations??16);j++){
   newton++;const c=yield* cost(m),cmp=comparePrice(r,c);if(cmp>=0)lo=B.max(lo,m);else hi=hi===null?m:B.min(hi,m);
   if(cmp===0){converged=true;break;}
   const slope=model.fee?yield ()=>positive(model.fee(m),'slope'):null;if(!slope?.gt(0))break;
   let step;const cn=c.div(scale).toNumber(),fn=funds.div(scale).toNumber(),sn=slope.div(scale).toNumber();
   if(Number.isFinite(cn)&&Number.isFinite(fn)&&Number.isFinite(sn)&&sn>0)step=B.BN((cn-fn)/sn);
   else if(model.logStep?.gt(0))step=c.ln().sub(funds.ln()).div(model.logStep);
   else step=c.ln().sub(funds.ln()).mul(c.div(slope));
   if(!step.isFinite())break;let next=B.max(old,m.sub(step).floor());if(cap!==null)next=B.min(next,cap);
   // A high-layer relative tolerance can round back to m itself. Such a
   // threshold cannot certify that a full-size Newton correction is small.
   const tolerance=B.max(1,m.abs().mul(1e-15));
   if(next.eq(m)||step.abs().lte(tolerance)&&(m.layer<2||tolerance.lt(m.abs()))){m=next;converged=true;break;}
   m=next;
  }
  // Correct representable published counts, not unobservable batch ULPs at a
  // huge anchor. Two steps in either direction; no bisection after convergence.
  fallback=!converged;
  const remaining=()=>fallback||memo.size<(model.maximumNormalCosts??Infinity);
  let candidate=representation(m),spent=yield* cost(candidate.m);
  for(let j=0;j<2&&remaining()&&(comparePrice(r,spent)<0||cap!==null&&candidate.m.gt(cap));j++){
   correction++;candidate=representation(B.max(old,adjacent(candidate.count,false).sub(origin).div(a).floor()));spent=yield* cost(candidate.m);
  }
  if(comparePrice(r,spent)>=0&&(cap===null||candidate.m.lte(cap))){
   let unpaid;
   for(let j=0;j<2&&remaining();j++){
    const next=candidate.m.add(1);if(next.eq(candidate.m)||cap!==null&&next.gt(cap))break;
    const proposed=representation(next);if(proposed.count.eq(candidate.count)||cap!==null&&proposed.m.gt(cap))break;
    const nc=yield* cost(proposed.m);
    if(nc.eq(spent))break;
    if(comparePrice(r,nc)<0){
     if(!checkLedger&&converged&&!cap&&r.context.type==='power'&&candidate.m.layer===0&&
        candidate.count.layer===0&&proposed.m.eq(next)&&nc.gt(spent))unpaid=nc;
     break;
    }
    correction++;candidate=proposed;spent=nc;
   }
   if(converged){
    const value=output(candidate,spent);
    if(unpaid)scalarOpenings.set(value,unpaid);
    return value;
   }
   lo=B.max(lo,candidate.m);
  }else if(converged)return output(original,paid);
  fallback=true;
  // Newton nonconvergence only. Never expand an upper bound; use its observed
  // bracket or an explicit cap. A fallback is always counted and reported.
  if(hi===null&&model.upperBound){const upper=B.max(lo,positive(model.upperBound(funds),'upper bound'));if(upper.gt(lo)){const c=yield* cost(upper);if(comparePrice(r,c)<0)hi=upper;}}
  if(hi===null&&cap!==null&&cap.gt(lo)){const c=yield* cost(cap);if(comparePrice(r,c)>=0){candidate=representation(cap);spent=yield* cost(candidate.m);if(comparePrice(r,spent)>=0&&candidate.m.lte(cap))return output(candidate,spent);}hi=cap;}
  if(hi!==null)for(let j=0;j<64;j++){
   let mid=lo.add(hi).div(2).floor();
   // At high layers, dividing by two can leave the upper bound unchanged.
   // Bisect its represented coordinate only when the ordinary midpoint stalls.
   if(mid.eq(lo)||mid.eq(hi)){
    const lower=lo.layer===hi.layer?lo.mag:0;
    mid=B.Decimal.fromComponents(1,hi.layer,lower+(hi.mag-lower)/2).floor();
    if(mid.lte(lo)||mid.gte(hi))mid=adjacent(hi,false);
   }
   if(mid.lte(lo)||mid.gte(hi))break;
   binary++;if(comparePrice(r,yield* cost(mid))>=0)lo=mid;else hi=mid;
  }
  candidate=representation(lo);spent=yield* cost(candidate.m);
  for(let j=0;j<2&&(comparePrice(r,spent)<0||cap!==null&&candidate.m.gt(cap));j++){candidate=representation(B.max(old,adjacent(candidate.count,false).sub(origin).div(a).floor()));spent=yield* cost(candidate.m);}
  return comparePrice(r,spent)>=0&&(cap===null||candidate.m.lte(cap))?output(candidate,spent):output(original,paid);
 }
 function readFunding(raw){
  const L=W.Core.AmountLedger;
  const r=read(raw),tail=raw.fundingTail;
  if(tail===undefined)return r;
  // Only internally certified immutable pages bypass wire normalization.
  if(W.Core.Amount?.enabled()&&W.Core.AmountProducts.isIndexedTail(tail))return withTail(r,tail);
  if(!Array.isArray(tail)||tail.some(word=>typeof word!=='string'))throw Error('Invalid batch funding residual');
  const normalized=L.safeNormalize(tail);
  W.Core.AmountProducts.prepareFundingView(normalized);
  return withTail(r,normalized);
 }
 function withTail(r,tail){if(tail?.length)r.fundingTail=tail;return r;}
 function fundingWords(r){return W.Core.AmountLedger.add([String(r.funding),String(r.acc)],r.fundingTail||[]);}
 function packFunding(r,words){
  const L=W.Core.AmountLedger;
  const correction=L.subtractView(words,[String(r.funding)]);
  let acc;
  try{acc=L.value(correction);}catch(error){
   if(error.capacity!==true)throw error;
   // The scalar error term is optional. Keep the complete signed correction
   // when its scalar projection needs an unavailable tower logarithm.
   return withTail(create({...r,acc:0}),W.Core.AmountProducts.copyPrepared(correction));
  }
  return withTail(create({...r,acc}),L.subtract(correction,[String(acc)]));
 }
 function creditFunding(r,input,exactCredit=false){
  const {Amount:A,AmountLedger:L}=W.Core;
  const projected=A?.isAmount(input)?A.project(input):B.BN(input);
  const next=credit(r,projected).record;
  if(!exactCredit&&!r.fundingTail?.length&&(!A?.isAmount(input)||!input.tail.length))return next;
  const balance=L.addView([String(r.funding),String(r.acc)],r.fundingTail||[]);
  return packFunding(next,L.addView(balance,A.wordView(input)));
 }
 // Run only on a committed funding candidate, after the full purse has
 // paid its cumulative quote. Keep both coordinates and the price anchor.
 // The archive proof rounds down, so it cannot unlock the next batch.
 function archiveFunding(r,result){
  if(result.batches!==undefined)r=recordPayment(r,result);
  const tail=r.fundingTail;
  if(!tail?.length||!W.Core.Amount?.enabled()||result.exactRank!==undefined)return r;
  const L=W.Core.AmountLedger;
  if(tail.length<96&&!tail.some(w=>w.startsWith('@sum:')||w.startsWith('-@sum:')))return r;
  try{
   const packed=W.Core.AmountProducts.boundFundingArchive(tail);
   if(!packed)return r;
   const debit=result.debit??[String(result.spent)];
   const candidate=withTail(read(r),packed.words);
   const after=L.subtract(fundingWords(candidate),debit);
   // Prove the absolute error <= 1e-24 of the remaining balance, even
   // when nearly all funds have already been spent. No float projection
   // authorizes a debit. Unsupported non-decimal proofs keep the full tail.
   const bound=L.scale(packed.errorWords,'1e24');
   const proof=L.exactSign([...after,...L.negate(bound)]);
   if(proof===null||proof<0)return r;
   const before=result.change??L.subtract(fundingWords(r),debit);
   if(!L.value(after).eq(L.value(before)))return r;
   return candidate;
  }catch(e){
   if(e.code==='amount-unresolved'||e.code==='ledger-capacity')return r;
   throw e;
  }
 }
 // The same signed purse authorizes the purchase and supplies the
 // change for repricing, manual targets and crossings between regions.
 function settleLedger(r,curve,options){
  const L=W.Core.AmountLedger,fullFunds=fundingWords(r);
  // Reuse only inside this immutable quote, never across funding changes.
  const quotes=new Map();
  const priced=curve.quoteWords?{...curve,quoteWords:(m,cost)=>{
   const id=m.layer+'|'+m.mag;
   if(!quotes.has(id)){
    if(quotes.size>=8)quotes.clear();
    quotes.set(id,quoteWords(curve,m,cost));
   }
   return quotes.get(id);
  }}:curve;
  const P=W.Core.AmountProducts;
  const purse=P.isIndexedTail(r.fundingTail)?P.preparedView(fullFunds):null;
  const result=solve(r,priced,{...options,fullFunds:purse||fullFunds});
  const debit=quoteWords(priced,result.batches,result.spent);
  const change=result.batches.gt(0)?L.subtract(fullFunds,debit):fullFunds;
  return {...result,debit,change,balance:B.max(0,L.value(change))};
 }
 function rebase(result,context){
  return packFunding(create({n0:result.count,context,funding:result.balance}),result.change);
 }
 function reanchor(record,result,context=record.context){const r=read(record);if(result.batches.eq(0))return r;if(!result.gained.gte(0)||(result.gained.eq(0)?!coversPublished(r,result.spent):compareFunds(r,result.spent)<0))error('Invalid reanchor');return create({n0:result.count,context,funding:B.max(0,r.funding.sub(result.spent)),acc:r.acc});}
 W.Core.ClosedFormBatch=Object.freeze({openingCost,diagnostics:()=>({...creditDiagnostics,discardedCoordinate:String(creditDiagnostics.discardedCoordinate),solve:{...solveDiagnostics}}),create,read,paidCount,paidProjection,restorePayment,recordPayment,credit,solve,prepareSolve,reanchor,readFunding,withTail,fundingWords,packFunding,creditFunding,archiveFunding,settleLedger,rebase,geometricBounds,prepareGeometricBounds,quoteWords,coversLedger,ledgerOrder,samePriceInterval,coversPublished,compareFunds,belowThreshold,coordinateSignificance,twoSum,log1p,expm1,geometric});
}(window.WIS));
