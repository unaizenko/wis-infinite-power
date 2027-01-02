(function defineAmountFormulas(W){
 'use strict';
 // A shorter directed enclosure may certify the same scalar/sign result.
 // Ambiguous bounds refine through the unchanged80..512 ladder; stored
 // tail coefficients keep their separate80-place minimum and policy.
 // Nonlinear results are confirmed at the existing Decimal precision. Complete
 // balances enter the proof; projection is never an implicit input conversion.
 const A=W.Core.Amount,B=W.Core.BigNum,L=W.Core.AmountLedger,C=W.Core.CertifiedRankMath;
 if(!A||!L||!C)throw Object.assign(Error('AmountFormulas requires Amount, AmountLedger and CertifiedRankMath'),{code:'amount-dependency'});
 const fail=(message,code='amount-formula-unresolved')=>{throw Object.assign(Error(message),{code});};
 const abs=n=>n<0n?-n:n,neg=a=>({lo:-a.hi,hi:-a.lo,openLo:!!a.openHi,openHi:!!a.openLo});
 const addLog=(a,b,c)=>({...c.add(a,b),openLo:!!(a.openLo||b.openLo),openHi:!!(a.openHi||b.openHi)});
 const subtractLog=(a,b,c)=>({...c.sub(a,b),openLo:!!(a.openLo||b.openHi),openHi:!!(a.openHi||b.openLo)});
 const scaleLog=(a,n,d,c)=>({...c.times(a,n,d),openLo:!!(n>0n&&a.openLo||n<0n&&a.openHi),openHi:!!(n>0n&&a.openHi||n<0n&&a.openLo)});
 function decimal(text){const m=/^(-?)(\d+)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(text);if(!m)return null;return {n:BigInt(m[1]+m[2]+(m[3]||'')),e:BigInt(m[4]||0)-BigInt((m[3]||'').length)};}
 function rational(text,a=decimal(String(text))){if(!a||abs(a.e)>2048n)fail('formula coordinate capacity');return a.e<0n?{n:a.n,d:10n**(-a.e)}:{n:a.n*10n**a.e,d:1n};}
 function wordLog(raw,c){return W.Core.AmountProducts.numericLog(c,'word|'+raw,()=>wordLogSteps(raw,c),raw);}
 function* wordLogSteps(raw,c){const m=/^(.*?)(?:\*([1-9]\d*))?$/.exec(raw),d=decimal(m[1]),count=BigInt(m[2]||1);let log,negative;
  if(d){if(!d.n)return null;negative=d.n<0n;const coefficient=String(abs(d.n)*count);if(/^10*$/.test(coefficient))return {log:c.fraction(d.e+BigInt(coefficient.length-1)),negative};const n=abs(d.n)*count,ln=yield ()=>c.coefficientLog(n)??c.logFraction(n,1n),ln10=yield ()=>c.logFraction(10n,1n);log=c.add(c.fraction(d.e),c.div(ln,ln10));}
  else {const value=B.BN(m[1]);if(value.layer!==2||Math.abs(value.mag)>2048)throw Object.assign(Error('tower logarithm outside certified coordinate capacity'),{code:'amount-formula-unresolved',capacity:true});const coordinate=rational(Math.abs(value.mag));log=yield ()=>W.Core.AmountProducts.coordinatePower10(c,c.fraction(coordinate.n,coordinate.d));if(value.mag<0)log=neg(log);negative=value.sign<0;
   if(count!==1n){const ln=yield ()=>c.logFraction(count,1n),ln10=yield ()=>c.logFraction(10n,1n);log=c.add(log,c.div(ln,ln10));}}
  return {log,negative};
 }
 // Integer enclosures are sufficient to dismiss a remote term from a
 // fixed-precision nonlinear proof. The stored quantity itself is untouched.
 function roughWordLog(raw){
  const simple=/^(-?)([1-9]\d*)e(-?\d+)$/.exec(raw);
  if(simple){
   const hi=BigInt(simple[3])+BigInt(simple[2].length);
   return {lo:hi-1n,hi,negative:!!simple[1]};
  }
  const m=/^(.*?)(?:\*([1-9]\d*))?$/.exec(raw),d=decimal(m[1]),count=BigInt(m[2]||1);
  if(d){if(!d.n)return null;const digits=String(abs(d.n)*count).length;return {lo:d.e+BigInt(digits-1),hi:d.e+BigInt(digits),negative:d.n<0n};}
  const value=B.BN(m[1]);if(value.layer!==2||Math.abs(value.mag)>2048)return null;
  const k=Math.floor(Math.abs(value.mag)),low=10n**BigInt(k),high=10n**BigInt(k+1),digits=String(count).length;
  return {lo:(value.mag<0?-high:low)+BigInt(digits-1),hi:(value.mag<0?-low:high)+BigInt(digits),negative:value.sign<0};
 }
 // Canonical Amount objects own immutable, complete signed words and
 // prepared rows. A different owner, representation or precision can miss,
 // but can never inherit an interval through a matching projected head.
 function candidateProof(kind,a,b,compute){
  const session=W.Core.RankBudget?.Budget.activeSession(),runtime=W.Core.Runtime;
  if(!session||!runtime.isProjection()||runtime.getMathPolicy()!==runtime.MathPolicy.ONLINE_EXACT||
     !A.enabled()||B.coordinateArithmetic.active())return compute();
  const memo=W.Core.RankExact.memo('amount-candidate-proofs'),schema=W.Core.Config.saveVersion;
  let owner=memo.get(kind);
  if(owner?.session!==session||owner.schema!==schema){
   owner={session,schema,values:new WeakMap()};memo.set(kind,owner);
  }
  let table=owner.values;
  if(b){
   let pairs=table.get(a);
   if(!pairs){pairs=new WeakMap();table.set(a,pairs);}
   table=pairs;
  }
  const key=b||a,prior=table.get(key);
  if(prior!==undefined)return prior;
  const value=compute();
  table.set(key,value===null?null:Object.freeze(value));
  return value;
 }
 function incrementEndpoint(start,delta){
  const a=A.from(start),b=A.from(delta);
  return candidateProof('endpoint',a,b,()=>A.add(a,b));
 }
 function logarithm(value,c){
  return candidateProof('log'+c.places,value,null,()=>{
   // A single positive decimal has a relative mass of exactly one.
   // Its resumable numeric-log job already certifies both endpoints.
   // Leave signed sums, prepared aliases and all refinements in logSteps.
   if(c.places===32&&A.enabled()&&W.Core.Runtime.isProjection()&&!B.coordinateArithmetic.active()){
    const words=A.wordView(value);
    if(words.length===1&&words[0].length<=64&&/^[1-9]\d*e-?\d+$/.test(words[0])&&
       !W.Core.AmountProducts.isPrepared(words))return wordLog(words[0],c).log;
   }
   return C.task('amount-log|'+c.places+'|'+formulaIdentity(value),()=>logSteps(value,c));
  });
 }
 function* logSteps(value,c,words=A.wordView(value)){
  if(L.hasProduct?.(words)||L.hasRatio?.(words))return yield ()=>L.productLogarithm(words,c);
  // One positive decimal has relative mass exactly one. The remaining
  // log(1)/log(10) and the signed remainder are both exactly zero.
  if(A.enabled()&&words.length===1&&/^[1-9]\d*e-?\d+$/.test(words[0])){
   const term=yield ()=>wordLog(words[0],c);
   return {lo:term.log.lo,hi:term.log.hi};
  }

  const rawWords=[...L.expand(words)];
  const memo=W.Core.AmountProducts.workMemo('rough-word-log');
  const bounds=rawWords.map(raw=>{
    const cached=memo.get(raw);
    if(cached!==undefined)return cached;
    const bound=roughWordLog(raw);
    memo.set(raw,bound);
    return bound;
  });
  let anchor=0;
  for(let i=1;i<bounds.length;i++)if(bounds[i]&&(!bounds[anchor]||bounds[i].lo>bounds[anchor].lo))anchor=i;
  const anchorRow=rawWords.length?yield ()=>wordLog(rawWords[anchor],c):null,rows=[];
  for(let i=0;i<rawWords.length;i++){
   const rough=bounds[i];let row;
   if(rough&&anchorRow&&(rough.hi+BigInt(c.places+4))*c.scale<anchorRow.log.lo)row={negative:rough.negative,skipped:true};
   else row=i===anchor?anchorRow:yield ()=>wordLog(rawWords[i],c);
   if(row)rows.push({...row,raw:rawWords[i]});yield;
  }if(!rows.length)fail('logarithm of zero','amount-formula-domain');
  // Normalize against an actual term, whose relative contribution is exactly
  // one. No integer rounding of a gigantic absolute logarithm is required.
  const anchorValue=rows.filter(row=>!row.skipped).reduce((best,row)=>!best||row.log.lo>best.log.lo?row:best,null),origin=anchorValue.log,cutoff=c.fraction(-BigInt(c.places+2));
  let sum=c.fraction(0n);
  for(const row of rows){const delta=row.skipped?null:c.sub(row.log,origin),part=row===anchorValue?c.fraction(1n):row.skipped||delta.hi<cutoff.lo?{lo:0n,hi:1n}:yield ()=>c.pow10(delta);sum=row.negative?c.sub(sum,part):c.add(sum,part);yield;}
  if(sum.lo<=0n)fail('formula sum needs further refinement');const ln=yield ()=>c.ln(sum),ln10=yield ()=>c.logFraction(10n,1n),out=c.add(origin,c.div(ln,ln10));
  if(!anchorValue.negative&&(out.lo===origin.lo||out.hi===origin.hi)){const rest=rows.filter(row=>row!==anchorValue).map(row=>row.raw);const direction=yield ()=>L.sign(rest);if(direction>0&&out.lo===origin.lo)out.openLo=true;if(direction<0&&out.hi===origin.hi)out.openHi=true;}return out;
 }
 // A small tail can put a stock strictly above or below 10^k while
 // its logarithm still encloses k at every available precision.
 function* powerBaseLog(value,c,knownLog){
  const log=knownLog||(yield ()=>logarithm(value,c));
  if(log.lo===log.hi||log.hi-log.lo>=c.scale)return log;
  const decade=log.lo/c.scale+(log.lo%c.scale>0n?1n:0n),edge=decade*c.scale;
  if(edge>log.hi||abs(decade)>=9000000000000000n)return log;
  const side=yield ()=>A.compare(value,A.from('1e'+decade));
  if(side===0)return c.fraction(decade);
  return side>0?{...log,lo:edge,openLo:true}:{...log,hi:edge,openHi:true};
 }
 function* relativePowerLog(words,c){
  if(L.hasProduct(words)||L.hasRatio(words))
   return yield ()=>W.Core.AmountProducts.relativeLogarithm(words,c);
  const value=yield ()=>A.fromParts(0,words);
  return yield* powerBaseLog(value,c);
 }
 function* fromLog(log,c,sign=1){
  if(log.lo>=-17n*c.scale&&log.hi<=17n*c.scale){const v=yield ()=>c.pow10(log),number=c.roundScalarComponent(v);if(number>0&&number>=1/9e15&&number<9e15)return B.Decimal.fromComponents_noNormalize(sign,0,number);}
  const magnitude=c.roundLayerOneExponent(log);if(Number.isFinite(magnitude)&&Math.abs(magnitude)<9e15)return B.Decimal.fromComponents(sign,1,magnitude);
  if(log.lo<=0n&&log.hi>=0n)fail('formula exponent sign unresolved');const negative=log.hi<0n,positive=negative?neg(log):log;
  const upper=yield ()=>c.shortLog10Round(positive)??c.round(c.log10(positive));
  return B.Decimal.fromComponents(sign,2,negative?-upper:upper);
 }
 function* fromInterval(value,c){if(value.lo===0n&&value.hi===0n)return B.ZERO;if(value.lo<=0n&&value.hi>=0n)fail('formula result sign unresolved');const negative=value.hi<0n,positive=negative?neg(value):value;
  const number=c.roundScalarComponent(value);if(Number.isFinite(number)&&number!==0&&Math.abs(number)>=1/9e15&&Math.abs(number)<9e15)return B.BN(number);
  const ln=yield ()=>c.ln(positive),ln10=yield ()=>c.logFraction(10n,1n);return yield* fromLog(c.div(ln,ln10),c,negative?-1:1);
 }
 // Canonical words collect equal monomials and exact finite carries. A
 // Decimal atom normalizes to at most one word; a reduced multiword value
 // cannot have an empty compensating tail. Do not project it to ask that.
 function hasTail(value){
  const words=A.wordView(value);
  if(words.length>1)return true;
  if(activeProofs&&words.length&&words[0][0]==='@'&&A.enabled()&&!B.coordinateArithmetic.active()&&
     W.Core.AmountProducts.hasTowerRemainder(words))return true;
  return value.tail.length>0;
 }
 function capturedExponent(value){if(typeof value==='number'||typeof value==='string')return value;if(B.isDecimal(value))return Object.freeze(B.Decimal.fromComponents_noNormalize(value.sign,value.layer,value.mag));fail('formula exponent must be numeric','amount-formula-domain');}
 function scaledExponent(input){return input.exactFraction||input.q.n*10n**16n<input.q.d;}
 // Native exponents are shared by all production systems. Reduce their exact
 // binary fraction once, without rounding decimal strings or layered inputs.
 const nativeFractions=new Map();
 // Preserve both original binary components for increment proofs.
 const increments=new Map();
 function incrementFraction(p){
  let q=increments.get(p);
  if(!q){
   q=Object.freeze(C.binaryFraction(p));
   if(increments.size>=128)increments.delete(increments.keys().next().value);
   increments.set(p,q);
  }
  return q;
 }
 function productionFraction(exponent,literal){
  const native=typeof exponent==='number',known=native&&nativeFractions.get(exponent);
  if(known)return known;
  const q=native?C.binaryFraction(exponent):rational(exponent,literal);
  let a=abs(q.n),b=q.d;while(b){const t=a%b;a=b;b=t;}
  const reduced=Object.freeze({n:q.n/(a||1n),d:q.d/(a||1n)});
  if(native&&Number.isFinite(exponent)&&reduced.n>=0n&&nativeFractions.size<128)nativeFractions.set(exponent,reduced);
  return reduced;
 }
 function capture(operation,args){
  if(operation==='powerOnePlusMinusOneFraction'){
   const n=BigInt(args[1]),d=BigInt(args[2]);
   if(n<0n||d<=0n)fail('invalid power fraction','amount-formula-domain');
   return {operation:'powerOnePlusMinusOne',value:A.from(args[0]),divisor:A.from(1),q:{n,d},exactFraction:true};
  }
  if(operation==='productPower'){const exponent=capturedExponent(args[1]),q=typeof exponent==='number'?C.binaryFraction(exponent):rational(String(exponent));if(q.n<0n)fail('negative power unsupported','amount-formula-domain');return {operation,numerators:args[0].map(A.from),denominators:[],exponent,q};}
  if(operation==='power'||operation==='powerRatio'||operation==='powerOnePlusRatio'||operation==='powerOnePlusMinusOne'){
   const exponent=capturedExponent(args[1]),native=typeof exponent==='number',literal=native?null:decimal(String(exponent));
   // A finite layered exponent can exceed the dense rational limit before
   // formula evaluation starts. Use the existing high-coordinate policy.
   if(!native&&(!literal||abs(literal.e)>2048n)&&(operation==='power'||operation==='powerOnePlusMinusOne')){
    const p=B.parseFinite(exponent);
    if(!p||p.sign<0)fail('invalid power exponent','amount-formula-domain');
    if(operation==='power')return {operation:'powerWithExponent',value:A.from(args[0]),exponentValue:A.from(exponent)};
    return {operation,value:A.from(args[0]),exponent,capacityExponent:true};
   }
   const q=productionFraction(exponent,literal);
   if(q.n<0n)fail('negative power unsupported','amount-formula-domain');
   return {operation,value:A.from(args[0]),exponent,q,divisor:operation==='powerRatio'||operation==='powerOnePlusRatio'?A.from(args[2]):A.from(1)};
  }
  if(operation==='powerIncrement'){const exponent=capturedExponent(args[2]),q=typeof exponent==='number'?incrementFraction(exponent):rational(String(exponent));return {operation,value:A.from(args[0]),delta:A.from(args[1]),exponent,q};}
  if(operation==='powerWithExponent')return {operation,value:A.from(args[0]),exponentValue:A.from(args[1])};
  if(operation==='log10')return {operation,value:A.from(args[0])};
  if(operation==='logOnePlusRatio'||operation==='logRatio')return {operation,value:A.from(args[0]),divisor:A.from(args[1])};
  if(operation==='productQuotient')return {operation,numerators:args[0].map(A.from),denominators:(args[1]||[]).map(A.from)};
  fail('unknown formula operation','amount-formula-domain');
 }
 // A Step owns one scope for the current live domain. Only completed finite
 // Decimal components can outlive a candidate. Iterators, failures, callbacks,
 // rates, stock objects and authority to post a reward stay with their owner.
 let activeProofs=null,nextScope=0n;
 const projectedFallbacks=new WeakSet();
 function createOnlineProofScope(){return createProofScope(false);}
 function createOfflineProofScope(){return createProofScope(true);}
 function createProofScope(offline){
  const identities=new Map(),gates=new Map();
  const prefix=(offline?'offline|':'online|')+(++nextScope)+'|';
  let hits=0,misses=0,evicted=0,paused=0;
  const results=W.Core.AmountProducts.createLiteralCache(512,()=>{evicted++;},1048576,4096);
  function select(operation){
   let gate=gates.get(operation);
   if(!gate){gate={lookups:0,hits:0,skip:0};gates.set(operation,gate);}
   // A cold operation must not suppress reuse by other formulas. Sample
   // another window after 512 calls, even if the domain hasn't changed.
   // Martial ratios first see a burst of distinct factors, then reuse
   // them on the next cadence. Observe a full warm-up before pausing.
   const ratios=operation==='logRatio'||operation==='productQuotient';
   if(gate.lookups>=(ratios?512:128)){
    if(gate.hits*8<gate.lookups)gate.skip=ratios?128:512;
    gate.lookups=gate.hits=0;
   }
   if(gate.skip){gate.skip--;paused++;return null;}
   return gate;
  }
  function lookup(gate,key){
   gate.lookups++;
   const result=results.get(key);
   if(!result){misses++;return null;}
   hits++;gate.hits++;
   return result;
  }
  function store(key,value){
   results.set(key,value,key.length);
  }
  const scope={offline,prefix,identities,select,lookup,store};
  return Object.freeze({
   run(fn){
    const previous=activeProofs;
    activeProofs=scope;
    try{return fn();}finally{activeProofs=previous;}
   },
   stats(){
    const ids=identities.get('ids');
    return {entries:results.size,characters:results.characters,hits,misses,evicted,paused,
     identities:ids?.keys.size||0,identityCharacters:ids?.characters||0};
   }
  });
 }
 function formulaIdentity(value,ownerMemo){
  const P=W.Core.AmountProducts;
  return P.numericIdentity('amount-inputs',value,()=>{
   const shared=activeProofs&&ownerMemo===activeProofs.identities,key=A.wordKey(value);
   // The private proof owner needs just the exact key. Only the shared
   // result table distinguishes prepared/plain status with an extra prefix.
   if(!shared&&key!=null)return key;
   const words=A.wordView(value),text=key??JSON.stringify(words);
   return shared?String(P.extended(words))+'|'+text:text;
  },ownerMemo);
 }
 // The ordinary product branch uses Decimal in the supplied order. Small
 // positive atoms need no proof identity or resumable task to run that branch.
 function multiplyAtoms(numerators,denominators){
  let out=B.ONE;
  for(const v of numerators)out=B.mul(out,A.project(v));
  for(const v of denominators)out=B.div(out,A.project(v));
  return out;
 }
 function singlePositiveWord(value){
  const words=A.wordView(value);
  return words.length===1 && /^[1-9e]/.test(words[0]);
 }
 // Only after the native (no residual) branch. Multiply the two
 // positive decimal coefficients exactly. If the existing 32-place
 // log enclosure identifies one layer-one coordinate, no expanded
 // product task is needed. A cold anchor or a midpoint falls through.
 function decimalProductCell(word){
  const c=C.context(32),point=c.directWordLog(word);
  if(!point||point.negative)return null;
  const {lo,hi}=point.log;
  if(lo<=18n*c.scale&&hi>=-18n*c.scale)return null;
  const mag=C.roundFraction(lo,c.scale);
  return Math.abs(mag)<9e15&&mag===C.roundFraction(hi,c.scale)?
   B.Decimal.fromComponents(1,1,mag):null;
 }
 function decimalProductPrice(a,b){
  const x=A.wordView(a),y=A.wordView(b),P=W.Core.AmountProducts;
  if(x.length!==1||y.length!==1||x[0].length+y[0].length>146||
     P.isPrepared(x)||P.isPrepared(y))return null;
  const term=/^([1-9]\d{0,127})e(-?\d{1,6})$/;
  const l=term.exec(x[0]),r=l&&term.exec(y[0]);
  if(!r||l[1].length+r[1].length>128)return null;
  const e=Number(l[2])+Number(r[2]),order=l[1].length+r[1].length+e;
  if(order<20&&order> -18)return null;
  const word=String(BigInt(l[1])*BigInt(r[1]))+'e'+e;
  return C.tryDirect('decimal-product|'+word,decimalProductCell,word,true);
 }
 function productQuotient(numerators,denominators=[]){
  const input=capture('productQuotient',[numerators,denominators]);
  const n=input.numerators,d=input.denominators;
  // Check all words before asking for a projection. Zero and extended
  // balances keep the existing domain checks and precision error order.
  if(n.length+d.length<=4 && d.every(singlePositiveWord) && n.every(singlePositiveWord) &&
     d.every(v=>!v.tail.length) && n.every(v=>!v.tail.length))
   return Object.freeze(multiplyAtoms(n,d));
  // Keep the same two cases as steps(): a product with a tail or an
  // ordered multiword numerator divided by a single monomial. Both
  // use the directed log enclosure, never a displayed approximation.
  if(activeProofs&&n.length+d.length===2&&n.length&&A.enabled()&&!B.coordinateArithmetic.active()&&
     W.Core.Runtime.isProjection()&&W.Core.Runtime.getMathPolicy()===W.Core.Runtime.MathPolicy.ONLINE_EXACT){
   const quotient=d.length===1;
   if(!quotient){
    const decimal=decimalProductPrice(n[0],n[1]);
    if(decimal)return Object.freeze(decimal);
   }
   if(!quotient||A.wordView(d[0]).length===1&&A.orderedTowerAnchor(A.wordView(n[0]))!==null){
    const x=A.remoteTower(quotient?n[0]:n[1]),other=x===null?null:A.remoteTower(quotient?d[0]:n[0]);
    if(other!==null&&(x||other)&&(quotient||hasTail(n[0])||hasTail(n[1]))){
     const y=quotient?-other:other;
     const result=terminalCell('pair|'+x+'|'+y,()=>terminalProduct(x,y,false));
     if(result)return result;
    }
   }
  }
  return evaluate(input);
 }
 // A separated product normally goes through the full multiword log
 // proof. For positive decimal factors, bound the discarded mass inside
 // that same 32-place proof. Never replace a mixed or prepared ledger by
 // its headline, or change the native multiplication branch.
 function separatedDecimalPower(input){
  const P=W.Core.AmountProducts,R=W.Core.Runtime;
  if(input.boundedRounding||!A.enabled()||B.coordinateArithmetic.active()||
     !R.isProjection()||R.getMathPolicy()!==R.MathPolicy.ONLINE_EXACT||
     input.numerators.length!==2||input.q.n<=0n)return null;
  const groups=input.numerators.map(A.wordView);
  if(groups.some(words=>!words.length||words.length>10||P.isPrepared(words))||
     !P.separatedPositiveProduct(groups))return null;

  const c=C.context(32),ln10=c.logFraction(10n,1n);
  const term=/^([1-9]\d{0,399})e(-?\d{1,7})$/;
  let log=c.fraction(0n);
  for(const words of groups){
   const first=term.exec(words[0]);
   if(!first||first[1].length>35)return null;
   const order=first[1].length+Number(first[2]);
   for(let i=1;i<words.length;i++){
    const other=term.exec(words[i]);
    if(!other||other[1].length+Number(other[2])>order-100)return null;
   }
   const ln=c.coefficientLog(BigInt(first[1]));
   if(!ln)return null;
   const leading=c.add(c.fraction(BigInt(first[2])),c.div(ln,ln10));
   // At most nine positive terms, each < 10^-99 of the first. Their
   // combined log10 correction is strictly below one unit of 10^-32.
   log=c.add(log,words.length===1?leading:{lo:leading.lo,hi:leading.hi+1n});
  }
  const powered=c.times(log,input.q.n,input.q.d);
  if(powered.lo<100n*c.scale||powered.hi>10000000n*c.scale)return null;
  const magnitude=c.roundLayerOneExponent(powered);
  return Number.isFinite(magnitude)?Object.freeze(B.Decimal.fromComponents(1,1,magnitude)):null;
 }
 // Only the terminal rounding proof consumes these certified log
 // anchors. The immutable inputs retain their full signed ledgers.
 // For an already certified isolated tower, raising to n/d adds
 // log10(n/d) to its absolute layer-two coordinate. The exact log is
 // at least 10^30 and the exponent at least .01. The existing 230000
 // decade allowance therefore contributes less than 10^-22 to this
 // coordinate. Require BOTH endpoints with a wider 10^-20 guard to
 // round identically. Keep the signed ledger for every other decision.
 const exponentOffsets=W.Core.AmountProducts.createLiteralCache(128,null,32768,512);
 function shiftedCoordinate(spec){
  const {mag,q,ratio}=spec;
  const a=Math.abs(mag);
  if(!(a>=20&&a<100)||Number.isInteger(a))return null;
  const c=C.context(32),text=String(a),point=text.indexOf('.');
  if(point!==2)return null;
  let offset=exponentOffsets.get(ratio);
  if(!offset){
   const bound=c.div(c.logFraction(q.n,q.d),c.logFraction(10n,1n));
   offset=Object.freeze({lo:bound.lo,hi:bound.hi});
   exponentOffsets.set(ratio,offset,ratio.length+72);
  }
  const center=BigInt(text.slice(0,point)+text.slice(point+1).padEnd(32,'0'));
  // In [20,30) accept only (1+x)^p - 1 on an unscaled x=10^(10^a).
  // Each unit shift changes its respective log by <1. With p>=.01
  // the relative error in p*10^a is then <101/10^20. A guard of
  // 10^-17 in the final coordinate covers both shifts, including a
  // possible rounding midpoint. Ambiguity retains the full proof.
  const guard=a<30?1000000000000000n:1000000000000n;
  let rounded;
  try{rounded=c.roundScalarComponent({lo:center+offset.lo-guard,hi:center+offset.hi+guard});}
  catch(e){if(e.code==='rank-cost-unresolved')return null;throw e;}
  return Number.isFinite(rounded)?B.Decimal.fromComponents(1,2,mag<0?-rounded:rounded):null;
 }
 function terminalCell(key,calculate,mag=0,q=null,ratio=null){
  const prior=terminalLogs.get(key);
  if(prior!==undefined)return Object.freeze(B.Decimal.fromComponents_noNormalize(1,2,prior));
  const id='amount-cell|'+key;
  const result=C.withWork(()=>(mag?C.tryDirect(id,shiftedCoordinate,{mag,q,ratio},true):null)??C.task(id,calculate));
  if(!result)return null;
  if(result.layer===2&&result.sign===1)terminalLogs.set(key,result.mag,key.length+16);
  return Object.freeze(result);
 }
 function earlyTowerCell(input){
  const op=input.operation,increment=op==='powerIncrement',shifted=op==='powerOnePlusMinusOne';
  const log=op==='logRatio'||op==='logOnePlusRatio'||op==='log10';
  if(!increment&&!shifted&&!log&&op!=='power'&&op!=='powerRatio')return null;
  if(input.boundedRounding||input.capacityExponent||!A.enabled()||B.coordinateArithmetic.active()||
     !W.Core.Runtime.isProjection()||W.Core.Runtime.getMathPolicy()!==W.Core.Runtime.MathPolicy.ONLINE_EXACT)return null;
  // Ordinary powers and logs have a native branch for inputs without
  // tails. Only skip their preparation if the full operand has a tail.
  const words=A.wordView(input.value);
  if(!increment&&!shifted&&words.length<2&&!W.Core.AmountProducts.hasTowerRemainder(words)){
   if(!words[0]?.startsWith('ee')||!words[0].includes('*')||!input.value.tail.length)return null;
  }
  if(log){
   // Keep the independent signed gap proof of shortTowerResult. A zero
   // anchor for the divisor certifies a bounded, strictly positive scalar.
   const x=W.Core.AmountProducts.remoteTower(words,false);
   if(!(x>0)||input.divisor&&A.remoteTower(input.divisor)!==0)return null;
   const result=terminalMagnitude(x,true);
   return result&&Object.freeze(result);
  }
  const {n,d}=input.q;
  if(n===d||n*100n<d||n>10n*d||d>10n**64n)return null;
  let x=A.remoteTower(input.value);
  const y=increment?A.remoteTower(input.delta):0;
  if(x===null&&shifted&&words.length===1&&/^ee2\d\.\d{1,17}$/.test(words[0])&&
     !W.Core.AmountProducts.isPrepared(words)){
   const mag=Number(words[0].slice(2));
   if('ee'+mag===words[0])x=mag;
  }
  if(x===null||y===null||!x&&!y||shifted&&x<=0||op==='powerRatio'&&A.remoteTower(input.divisor)!==0)return null;
  // For an increment, right + (p-1)*max(left,right) has this form
  // only if the delta supplies the maximum. Close or reversed cases
  // keep the two independently directed operands.
  const mag=increment?(y&&y>=x?y:0):x,ratio=n+'/'+d;
  return terminalCell(op+'|'+x+'|'+y+'|'+ratio,()=>shortTowerResult(input),mag,input.q,ratio);
 }
 function evaluate(input){
  if(activeProofs){
   // This is exactly prepareSteps' unit power, including the original
   // projection of signed corrections. Ratios keep their divisor check.
   if(input.operation==='power'&&input.exponent===1&&!input.boundedRounding&&
      input.divisor===A.from(1)&&A.enabled()&&!B.coordinateArithmetic.active()&&
      W.Core.Runtime.isProjection()&&W.Core.Runtime.getMathPolicy()===W.Core.Runtime.MathPolicy.ONLINE_EXACT)
    return Object.freeze(A.project(input.value));
   const cell=earlyTowerCell(input);
   if(cell)return cell;
  }
  if(input.operation==='productPower'){
   const bounded=separatedDecimalPower(input);
   if(bounded)return bounded;
  }
  // Large, positive single words already use the Decimal ratio in
  // prepareSteps. Keep near-cancellation and signed tails on the proof path.
  if((input.operation==='logRatio'||input.operation==='logOnePlusRatio')&&
     A.enabled()&&!input.boundedRounding&&!B.coordinateArithmetic.active()&&
     singlePositiveWord(input.value)&&singlePositiveWord(input.divisor)&&
     !input.value.tail.length&&!input.divisor.tail.length){
   const value=A.project(input.value),divisor=A.project(input.divisor);
   if(value.layer>0||divisor.layer>0){
    const ratio=B.div(value,divisor);
    const argument=input.operation==='logRatio'?ratio:B.add(1,ratio);
    if(!argument.eq(1)&&argument.gt(0)&&B.isFiniteBN(argument))
     return Object.freeze(B.log10(argument));
   }
  }
  // The ordinary power branch already prices a single positive atom by
  // ordered Decimal division and power. No logarithm or resumable proof
  // is needed for large native atoms. Retain the proof owner's cache for
  // small scalars and coordinate arithmetic and all bounded rounding.
  if(input.operation==='power' && !input.boundedRounding && A.enabled() &&
     input.q.n!==0n && input.q.n!==input.q.d && !B.coordinateArithmetic.active() &&
     singlePositiveWord(input.value) && input.divisor===A.from(1) &&
     !input.value.tail.length && A.project(input.value).layer>0){
   return Object.freeze(B.pow(B.div(A.project(input.value),A.project(input.divisor)),input.exponent));
  }
  return C.withWork(()=>evaluateInWork(input));
 }
 // First precision pass for the common positive decimal softcaps. Read
 // only ordinary canonical words. Aliases, signed sums and other powers
 // keep the independent ledger proof. All child log and exp work remains
 // resumable, with the same keys and precision as the generator path.
 function shortDecimalWord(value){
  const words=A.wordView(value);
  return words.length===1&&words[0].length<=64&&/^[1-9]\d*e-?\d{1,5}$/.test(words[0])&&
   !W.Core.AmountProducts.isPrepared(words)?words[0]:null;
 }
 function decimalSoftcap(input){
  const word=shortDecimalWord(input.value);
  if(!word)return null;
  const at=word.indexOf('e'),order=Number(word.slice(at+1))+at-1;
  if(order<1||order>2048)return null;
  const c=C.context(32),unit=c.scale,shift=input.operation==='powerOnePlusMinusOne';
  try{
   if(!shift){
    if(input.divisor!==A.from(1)||!hasTail(input.value))return null;
    // largeOnePlusLog encloses log10(1+x) by the raw log plus
    // one fixed-point unit above the working precision.
    let log;
    if(order>34){
     const point=wordLog(word,c).log;
     log={lo:point.lo,hi:point.hi+1n,openLo:true,openHi:true};
    }else if(order<17){
     const sum=shortDecimalWord(A.add(input.value,1));
     if(!sum)return null;
     log=wordLog(sum,c).log;
    }else return null;
    const number=c.roundScalarComponent(log);
    return Number.isFinite(number)&&number>=1/9e15&&number<9e15?B.BN(number):null;
   }
   const {n,d}=input.q;
   if(n===d||n*100n<d||n>10n*d||d>10n**64n)return null;
   let log;
   if(order>=40){
    const base=wordLog(word,c).log;
    const power=c.times({lo:base.lo,hi:base.hi+1n},n,d);
    if(power.lo<=34n*unit)return null;
    log=n>d?{...power,openLo:true,openHi:true}:{lo:power.lo-2n,hi:power.hi};
   }else{
    const sum=shortDecimalWord(A.add(input.value,1));
    if(!sum)return null;
    const power=c.times(wordLog(sum,c).log,n,d);
    if(power.hi<=17n*unit){
     const value=c.sub(c.pow10(power),c.fraction(1n));
     if(value.lo<=0n)return null;
     const number=c.roundScalarComponent(value);
     return Number.isFinite(number)&&number>=1/9e15&&number<9e15?B.BN(number):null;
    }
    if(power.lo<=34n*unit)return null;
    log={lo:power.lo-2n,hi:power.hi};
   }
   const exponent=c.roundLayerOneExponent(log);
   if(Number.isFinite(exponent)&&Math.abs(exponent)<9e15)return B.Decimal.fromComponents(1,1,exponent);
  }catch(e){
   if(e.code!=='rank-cost-unresolved'&&e.code!=='amount-formula-unresolved')throw e;
  }
  return null;
 }
 // Keep the encoder stable across evaluations. The result cache and
 // the suspended task still supply distinct owners of the exact inputs.
 function encodeFactors(values,owner){
  let text='';
  for(let i=0;i<values.length;i++)text+=(i?',':'')+formulaIdentity(values[i],owner);
  return text;
 }
 function encodeFormula(input,owner){
  const policy=W.Core.Runtime?.getMathPolicy?.(),coordinate=B.coordinateArithmetic.active(),enabled=A.enabled();
  // Fixed arity production queries use the same complete owner-local IDs
  // as the general encoder. No traversal of Amount or Decimal objects.
  if(input.operation==='powerIncrement'&&typeof input.exponent==='number'&&Number.isFinite(input.exponent)){
   return 'increment|'+policy+'|'+coordinate+'|'+enabled+'|'+formulaIdentity(input.value,owner)+'/'+formulaIdentity(input.delta,owner)+'^'+input.exponent;
  }
  if(input.operation==='logOnePlusRatio'||input.operation==='logRatio'){
   return input.operation+'|'+policy+'|'+coordinate+'|'+enabled+'|'+formulaIdentity(input.value,owner)+'/'+formulaIdentity(input.divisor,owner);
  }
  if((input.operation==='power'||input.operation==='powerRatio'||input.operation==='powerOnePlusRatio'||input.operation==='powerOnePlusMinusOne')&&
     typeof input.exponent==='number'&&Number.isFinite(input.exponent)&&!input.boundedRounding&&!input.capacityExponent){
   return input.operation+'|'+policy+'|'+coordinate+'|'+enabled+'|'+formulaIdentity(input.value,owner)+'/'+formulaIdentity(input.divisor,owner)+'^'+input.exponent;
  }
  if(input.operation==='powerOnePlusMinusOne'&&input.exactFraction&&!input.boundedRounding)
   return 'shifted-fraction|'+policy+'|'+coordinate+'|'+enabled+'|'+formulaIdentity(input.value,owner)+'^'+input.q.n+'/'+input.q.d;
  if(input.operation==='powerWithExponent'&&!input.boundedRounding)
   return 'powerWithExponent|'+policy+'|'+coordinate+'|'+enabled+'|'+formulaIdentity(input.value,owner)+'/'+formulaIdentity(input.exponentValue,owner);
  // Captured Decimal powers have both an exact rational and a native
  // coordinate. Keep BOTH: a printed Decimal is not an identity. These
  // are the complete fields of the fixed-arity capture above.
  if(input.q&&B.isDecimal(input.exponent)&&input.exponent.layer===0&&
     !input.boundedRounding&&!input.capacityExponent&&!input.exactFraction&&
     (input.operation==='powerIncrement'||input.operation==='power'||input.operation==='powerRatio'||
      input.operation==='powerOnePlusRatio'||input.operation==='powerOnePlusMinusOne')){
   const other=input.operation==='powerIncrement'?input.delta:input.divisor;
   return 'decimal|'+input.operation+'|'+policy+'|'+coordinate+'|'+enabled+'|'+
     formulaIdentity(input.value,owner)+'/'+formulaIdentity(other,owner)+'^'+
     input.exponent.sign+','+input.exponent.mag+'|'+input.q.n+'/'+input.q.d;
  }
  if(input.operation==='log10'&&!input.boundedRounding)
   return 'log10|'+policy+'|'+coordinate+'|'+enabled+'|'+formulaIdentity(input.value,owner);
  if(input.operation==='productQuotient'){
   // The ordered factor lists, rounding branch and owner are all significant.
   // Encode just their complete quantity identities, without serializing
   // the public amount object or traversing its projection.
   return 'product|'+policy+'|'+coordinate+'|'+enabled+'|'+!!input.boundedRounding+'|'+encodeFactors(input.numerators,owner)+'/'+encodeFactors(input.denominators,owner);
  }
  return JSON.stringify([policy,coordinate,enabled,input],(_,v)=>typeof v==='bigint'?String(v):A.isAmount(v)?{quantityIdentity:formulaIdentity(v,owner)}:v);
 }
 function evaluateInWork(input){
  // Formula results are pure immutable components. A rank owner spans the
  // candidate's source and later proof works; every full input has a strict
  // owner-local identity. Task keys keep their separate proof-owner identity,
  // so independent nested rank owners cannot alias inside one suspended work.
  const runtime=W.Core.Runtime;
  const gate=activeProofs&&!input.boundedRounding&&!input.capacityExponent&&
   A.enabled()&&!B.coordinateArithmetic.active()&&runtime.isProjection()&&
   (activeProofs.offline?runtime.getMathPolicy()===runtime.MathPolicy.OFFLINE_APPROX:
    runtime.getMathPolicy()===runtime.MathPolicy.ONLINE_EXACT&&W.Core.RankBudget?.Budget.activeSession())
    ?activeProofs.select(input.operation):null;
  const shared=gate?activeProofs:null;
  const identities=shared?shared.identities:W.Core.RankExact.memo('amount-formula-input-identities');
  const encoded=encodeFormula(input,identities),resultKey=shared?shared.prefix+encoded:encoded;
  const memo=W.Core.AmountProducts.workMemo('amount-formula-results');
  if(memo?.has(resultKey)){const v=memo.get(resultKey);return Object.freeze(B.Decimal.fromComponents_noNormalize(v.sign,v.layer,v.mag));}
  if(shared){
   const prior=shared.lookup(gate,encoded);
   if(prior){
    if(memo)memo.set(resultKey,prior);
    return Object.freeze(B.Decimal.fromComponents_noNormalize(prior.sign,prior.layer,prior.mag));
   }
  }
  // Always use the private proof identity on a miss. Admission changes and
  // LRU eviction cannot invalidate a suspended task's key.
  const key='amount-formula|'+encodeFormula(input);
  const short=activeProofs&&!input.boundedRounding&&!input.capacityExponent&&!input.exactFraction&&
   (input.operation==='powerOnePlusMinusOne'||input.operation==='logOnePlusRatio')&&
   A.enabled()&&!B.coordinateArithmetic.active()&&runtime.isProjection()&&runtime.getMathPolicy()===runtime.MathPolicy.ONLINE_EXACT;
  const direct=short?C.tryDirect(key,decimalSoftcap,input):null;
  const value=direct??C.task(key,()=>steps(input));
  if(memo||shared){
   const result=Object.freeze({sign:value.sign,layer:value.layer,mag:value.mag});
   if(memo)memo.set(resultKey,result);
   if(shared&&!projectedFallbacks.has(value)&&B.isFiniteBN(value))shared.store(encoded,result);
  }
  return value;
 }
 function prepareSteps(input){
  let numerators,denominators;
  if(input.operation==='powerOnePlusRatio'){if(A.compare(input.divisor,0)===0)fail('division by zero','amount-formula-domain');if(input.q.n===0n||A.compare(input.value,0)===0)return {done:true,value:B.ONE};if(!hasTail(input.value)&&!hasTail(input.divisor)){
    const base=B.add(1,B.div(A.project(input.value),A.project(input.divisor)));
    if(!base.eq(1))return {done:true,value:B.pow(base,input.exponent)};
    return {done:false};
   }const sum=A.add(input.value,input.divisor);if(!hasTail(sum)&&!hasTail(input.divisor)){
    const base=B.div(A.project(sum),A.project(input.divisor));
    if(!base.eq(1))return {done:true,value:B.pow(base,input.exponent)};
   }return {done:false,sum};}
  if(input.operation==='productPower'){if(!W.Core.AmountProducts.separatedPositiveProduct(input.numerators.map(A.wordView))){let value=A.from(1);for(const factor of input.numerators)value=A.multiply(value,factor);return {done:true,value:evaluate(capture('power',[value,input.exponent]))};}if(!input.q.n)return {done:true,value:B.ONE};return {done:false,numerators:input.numerators,denominators:[]};}
  if(input.operation==='powerIncrement'){
    if(input.q.n===0n||A.compare(input.delta,0)===0)return {done:true,value:B.ZERO};
    if(input.q.n===input.q.d)return {done:true,value:A.project(input.delta)};
    if(A.compare(input.value,0)===0){if(input.q.n<0n)fail('negative power at zero','amount-formula-domain');return {done:true,value:evaluate(capture('power',[input.delta,input.exponent]))};}
  }
  else if(input.operation==='powerWithExponent'){if(A.compare(input.exponentValue,0)===0||A.compare(input.value,1)===0)return {done:true,value:B.ONE};if(A.compare(input.value,0)===0)return {done:true,value:B.ZERO};if(!hasTail(input.value)&&!hasTail(input.exponentValue))return {done:true,value:B.pow(A.project(input.value),A.project(input.exponentValue))};}
  else if(input.operation==='powerOnePlusMinusOne'){
    const sign=A.compare(input.value,0);
    if(input.q.n===0n||sign===0)return {done:true,value:B.ZERO};
    if(input.q.n===input.q.d)return {done:true,value:A.project(input.value)};
    // Below the precision of 1, certify the increment from base 1 directly.
    // Retain the complete delta and exponent even when p*x is appreciable.
    if(sign>0&&!scaledExponent(input)&&A.compare(input.value,'1e-16')<0)
      return {done:true,value:evaluate(capture('powerIncrement',[1,input.value,input.exponent]))};
  }
  else if(input.operation==='power'||input.operation==='powerRatio'){if(A.compare(input.divisor,0)===0)fail('division by zero','amount-formula-domain');if(input.q.n===input.q.d&&A.compare(input.divisor,1)===0)return {done:true,value:A.project(input.value)};if(input.q.n===0n)return {done:true,value:B.ONE};if(A.compare(input.value,0)===0)return {done:true,value:B.ZERO};if(!input.boundedRounding&&!hasTail(input.value)&&!hasTail(input.divisor))return {done:true,value:B.pow(B.div(A.project(input.value),A.project(input.divisor)),input.exponent)};}
  else if(input.operation==='logRatio'){if(A.compare(input.value,0)===0||A.compare(input.divisor,0)===0)fail('log ratio requires positive operands','amount-formula-domain');if(A.compare(input.value,input.divisor)===0)return {done:true,value:B.ZERO};if(!hasTail(input.value)&&!hasTail(input.divisor)){
    const ratio=B.div(A.project(input.value),A.project(input.divisor));
    if(!ratio.eq(1))return {done:true,value:B.log10(ratio)};
   }}
  else if(input.operation==='logOnePlusRatio'){if(A.compare(input.divisor,0)===0)fail('division by zero','amount-formula-domain');if(A.compare(input.value,0)===0)return {done:true,value:B.ZERO};if(!hasTail(input.value)&&!hasTail(input.divisor)&&!B.add(1,B.div(A.project(input.value),A.project(input.divisor))).eq(1))return {done:true,value:B.log10(B.add(1,B.div(A.project(input.value),A.project(input.divisor))))};}
  else if(input.operation==='log10'){if(A.compare(input.value,0)===0)fail('logarithm of zero','amount-formula-domain');if(!hasTail(input.value))return {done:true,value:B.log10(A.project(input.value))};}
  else {numerators=input.numerators.slice();denominators=input.denominators.slice();if(denominators.some(v=>A.compare(v,0)===0))fail('division by zero','amount-formula-domain');if(numerators.some(v=>A.compare(v,0)===0))return {done:true,value:B.ZERO};
   if(!input.boundedRounding&&[...numerators,...denominators].every(v=>!hasTail(v)))return {done:true,value:multiplyAtoms(numerators,denominators)};
   for(let i=numerators.length-1;i>=0;i--){const j=denominators.findIndex(v=>A.compare(v,numerators[i])===0);if(j>=0){numerators.splice(i,1);denominators.splice(j,1);}}
   // Exact monomial cancellation does not need a tower coordinate expansion.
   if(numerators.length===1&&denominators.length===1&&W.Core.AmountProducts.termCount(A.wordView(denominators[0]))===1){
    if(input.operation==='productQuotient'&&!input.boundedRounding&&A.enabled()&&!B.coordinateArithmetic.active()&&
       W.Core.Runtime.isProjection()&&W.Core.Runtime.getMathPolicy()===W.Core.Runtime.MathPolicy.ONLINE_EXACT){
     try{
      const direct=W.Core.AmountProducts.prepareFormulaQuotient(A.wordView(numerators[0]),A.wordView(denominators[0]));
      if(direct)return {direct};
     }catch(error){if(!['amount-unresolved','amount-formula-unresolved','rank-cost-unresolved'].includes(error.code))throw error;}
    }
    try{const quotient=candidateProof('quotient',numerators[0],denominators[0],()=>A.divide(numerators[0],denominators[0]));if(!hasTail(quotient))return {done:true,value:A.project(quotient)};return {done:false,numerators:[quotient],denominators:[]};}catch(error){if(!['amount-unresolved','amount-formula-unresolved','rank-cost-unresolved'].includes(error.code))throw error;}
   }
   if(!denominators.length&&numerators.length===1&&!hasTail(numerators[0]))return {done:true,value:A.project(numerators[0])};if(!denominators.length&&!numerators.length)return {done:true,value:B.ONE};
  }
  return {done:false,numerators,denominators};
 }
 // For L=log10(x/d)>17, 0<log10(1+10^-L)<10^-L.
 // Enclose that correction at the existing precision, without expanding x/d
 // or x+d. If a boundary remains unresolved, the caller uses the exact sum.
 function* ratioLog(input,c){
  const base=yield ()=>logarithm(input.value,c);
  const divisor=yield ()=>A.compare(input.divisor,1)===0?c.fraction(0n):logarithm(input.divisor,c);
  return subtractLog(base,divisor,c);
 }
 function* tinyLogCoordinate(ratio,c){
  // For r>0, 1/(1+r) <= ln(1+r)/r <= 1. In base-ten log
  // coordinates the correction is between -r and 0, even if r underflows.
  const limit=ratio.hi < -BigInt(c.places+2)*c.scale ? 1n : (yield ()=>c.pow10(ratio)).hi;
  const ln10=yield ()=>c.logFraction(10n,1n),factor=yield ()=>c.log10(ln10);
  return c.add(c.sub(ratio,factor),{lo:-limit,hi:0n});
 }
 function* tinyOnePlus(input,ratio,c){
  let coordinate=yield* tinyLogCoordinate(ratio,c);
  if(input.operation==='logOnePlusRatio')return yield* fromLog(coordinate,c);
  const ln10=yield ()=>c.logFraction(10n,1n),logP=yield ()=>c.div(c.logFraction(input.q.n,input.q.d),ln10);
  coordinate=c.add(coordinate,logP);
  if(coordinate.hi < -20n*c.scale)return B.ONE;
  if(coordinate.lo > 17n*c.scale)return B.Decimal.fromComponents(1,2,c.round(coordinate));
  const poweredLog=yield ()=>c.pow10(coordinate);
  return yield* fromLog(poweredLog,c);
 }
 function remoteTinyLog(input,c){
  const words=A.wordView(input.value);
  if(words.length!==1||!/^ee+[-]/.test(words[0]))return null;
  const atom=B.BN(words[0]);
  if(!(atom.layer>=3||atom.layer===2&&atom.mag < -2048))return null;
  if(A.compare(input.divisor,'1e-100')<0||A.compare(input.divisor,'1e100')>0)return null;
  // x/1e101 < log10(1+x/d) < x*1e100 here. The first log
  // changes by at most 101, the second by <101/(|log10(x)|-101).
  // For these atoms |log10(x)| exceeds 10^2048. Every remaining
  // log contracts this bound, so one fixed-point unit encloses the change.
  const q=rational(String(atom.mag)),m=c.fraction(q.n,q.d);
  return B.Decimal.fromComponents(1,atom.layer,c.round({lo:m.lo-1n,hi:m.hi+1n}));
 }
 function closeRatio(input){
  // Use the smaller stock as the denominator for both directions. Recover
  // the exact positive delta before projecting any logarithm or scalar.
  const sign=A.compare(input.value,input.divisor);
  const [larger,smaller]=sign>0?[input.value,input.divisor]:[input.divisor,input.value];
  const magnitude=evaluate(capture('logOnePlusRatio',[A.subtract(larger,smaller),smaller]));
  return sign>0?magnitude:magnitude.neg();
 }
 function* largeOnePlusLog(input,c,knownRatio){const ratio=knownRatio||(yield* ratioLog(input,c));if(ratio.lo<=17n*c.scale)return null;const upper=ratio.lo>BigInt(c.places+2)*c.scale?1n:(yield ()=>c.pow10(neg(ratio))).hi;return {lo:ratio.lo,hi:ratio.hi+upper,openLo:true,openHi:true};}
 function* smallExponentPower(input,c){
  const words=A.wordView(input.value);
  const tower=words.length===1&&/^ee[0-9]/.test(words[0])?B.BN(words[0]):null;
  const cutoff=-BigInt(Math.floor(c.places/2))*c.scale;
  let coordinate;
  if(tower?.layer===2&&tower.mag>2048){
   // x=10^(10^m). Adding one changes log10(log10(x)) by less
   // than 1/x, far below one fixed-point unit for these towers.
   const m=rational(String(tower.mag)),top=c.fraction(m.n,m.d);
   coordinate={lo:top.lo,hi:top.hi+1n};
  }else{
   const raw=yield ()=>logarithm(input.value,c);
   if(raw.hi<cutoff)coordinate=yield* tinyLogCoordinate(raw,c);
   else{
    const base=(yield* largeOnePlusLog(input,c,raw))||(yield ()=>logarithm(A.add(input.value,1),c));
    // Scale the integer endpoints directly. Rounding 2/k into a fixed-point
    // interval first can erase the exponent even when the product is ordinary.
    const {n,d}=input.q;
    const log={lo:base.lo*n/d,hi:(base.hi*n+d-1n)/d};
    if(log.lo>0n&&log.hi*10n**BigInt(Math.floor(c.places/2))>=c.scale)return {log};
    coordinate=yield ()=>c.log10(base);
   }
  }
  const ln10=yield ()=>c.logFraction(10n,1n),logP=yield ()=>c.logFraction(input.q.n,input.q.d);
  // t=p*ln(1+x). For t>0, t < expm1(t) < t*exp(t). Bound its
  // base-ten log correction by t, keeping all subprecision factors in log space.
  const scaled=c.add(coordinate,c.div(logP,ln10));
  if(scaled.lo>17n*c.scale){
   // log10(log10(10^y-1)) is within one fixed-point unit below log10(y)
   // for y >= 1e17 and every precision used here.
   return {value:B.Decimal.fromComponents(1,2,c.round({lo:scaled.lo-1n,hi:scaled.hi}))};
  }
  if(scaled.hi>=cutoff)return {log:yield ()=>c.pow10(scaled)};
  const logLn10=yield ()=>c.log10(ln10),logT=c.add(scaled,logLn10);
  const t=logT.hi < -BigInt(c.places+2)*c.scale?{lo:0n,hi:1n}:yield ()=>c.pow10(logT);
  return {value:yield* fromLog(c.add(logT,{lo:0n,hi:t.hi}),c)};
 }
 // The derivative bound and scaled fallback consume the same exponent.
 // Share only completed enclosures for the exact directed input, within
 // the current proof owner. A failed or suspended logarithm is never cached.
 function incrementExponentLog(c,positive){
  const memo=C.memo('increment-exponent-logs');
  const key=c.places+'|'+positive.lo+'|'+positive.hi;
  const prior=memo.get(key);
  if(prior)return prior;
  const log=c.log10(positive);
  if(memo.size<64&&key.length<=2048)memo.set(key,Object.freeze({...log}));
  return log;
 }
 // For p>1 and s,d>0 the increment lies strictly between d^p and
 // (s+d)^p. Compare the full ledgers with the decade when a remote
 // signed tail leaves an interval straddling a rounding midpoint.
 function* refineIncrement(bound,start,delta,q,c,deltaLog,endLog){
  const lower=yield* powerBaseLog(delta,c,deltaLog);
  const endpoint=yield ()=>incrementEndpoint(start,delta);
  const upper=yield* powerBaseLog(endpoint,c,endLog);
  const lo=c.times(lower,q.n,q.d).lo,hi=c.times(upper,q.n,q.d).hi;
  return yield* fromLog({lo:lo>bound.lo?lo:bound.lo,hi:hi<bound.hi?hi:bound.hi,openLo:true,openHi:true},c);
 }
 // Evaluate huge (1+x)^p-1 in log coordinates BEFORE adding 1 to x.
 // Otherwise the exact ledger may carry that 1 into a thousands-digit
 // coefficient on every inverse probe. These are directed enclosures of the
 // same formula, not projection of x or a change of precision.
 function* sparseOnePlusPower(input,c){
  if(!W.Core.Amount?.enabled()||(yield ()=>A.compare(input.value,'1e40')<0))return null;
  const base=yield* largeOnePlusLog({value:input.value,divisor:A.from(1)},c);
  if(!base)return null;
  const powered=c.times(base,input.q.n,input.q.d);
  if(powered.lo<=BigInt(c.places+2)*c.scale)return null;
  // For x>0 and p>1, x^p < (1+x)^p-1 < (1+x)^p.
  // The lower endpoint of base already bounds log10(x). Preserve the
  // strict upper-side rounding when p*log10(x) is an exact midpoint.
  if(input.q.n>input.q.d){
   try{return yield* fromLog({...powered,openLo:true,openHi:true},c);}
   catch(error){
    if(error.code!=='rank-cost-unresolved'||!error.rounded)throw error;
    return yield* refineIncrement(powered,A.from(1),input.value,input.q,c);
   }
  }
  // Here 0 < 10^-powered < 10^-(places+2), and
  // -2*10^-powered < log10(1-10^-powered) < 0.
  // Keep the enclosing two fixed-point units until final Decimal rounding.
  return yield* fromLog({lo:powered.lo-2n,hi:powered.hi},c);
 }
 // Explicit high-coordinate precision policy (2026-11-07). Only a tagged
 // capacity refusal reaches here; ordinary uncertified boundaries still fail.
 const capacityCounts={calls:0,operations:{}};
 function capacityFormula(input){
  const read=v=>{const n=A.isAmount(v)?A.project(v):B.parseFinite(v);if(!n||!n.isFinite())fail('nonfinite capacity input','amount-formula-domain');return n;};
  const nonnegative=v=>{const n=read(v);if(n.lt(0))fail('negative capacity input','amount-formula-domain');return n;};
  const divide=(v,d)=>{v=nonnegative(v);d=nonnegative(d);if(d.eq(0))fail('division by zero','amount-formula-domain');return v.div(d);};
  const log1p=x=>{if(x.lte(-1))fail('log1p domain','amount-formula-domain');if(x.abs().lt('1e-20'))return x;if(x.abs().gte('1e-5'))return x.add(1).ln();let term=x,sum=x;for(let k=2;k<=12;k++){term=term.mul(x);sum=k%2?sum.add(term.div(k)):sum.sub(term.div(k));}return sum;};
  const expm1=x=>{if(x.abs().lt('1e-20'))return x;if(x.abs().gte('1e-5'))return x.exp().sub(1);let term=x,sum=x;for(let k=2;k<=12;k++){term=term.mul(x).div(k);sum=sum.add(term);}return sum;};
  const product=xs=>xs.reduce((v,x)=>v.mul(nonnegative(x)),B.ONE);
  const v=input.value==null?null:nonnegative(input.value),p=input.exactFraction?
    B.div(W.Core.SignedLedger.project(String(input.q.n)),W.Core.SignedLedger.project(String(input.q.d))):
    input.exponent==null?null:read(input.exponent);let result;
  switch(input.operation){
   case 'power':case 'powerRatio':result=divide(v,input.divisor).pow(p);break;
   case 'powerOnePlusRatio':result=log1p(divide(v,input.divisor)).mul(p).exp();break;
   case 'powerOnePlusMinusOne':result=expm1(log1p(v).mul(p));break;
   case 'powerIncrement':{const d=nonnegative(input.delta);
    if(p.eq(0)||d.eq(0))result=B.ZERO;else if(v.eq(0))result=d.pow(p);else{
     const ratio=d.div(v);
     // Combine the first-order increment in log space: enormous x^p and
     // tiny d/x can otherwise cancel to zero in layered Decimal arithmetic.
     if(ratio.mul(p.abs().add(1)).lt('1e-20'))result=B.pow10(v.log10().mul(p.sub(1)).add(d.log10()).add(p.abs().log10())).mul(p.sign);
     else result=v.pow(p).mul(expm1(log1p(ratio).mul(p)));
    }break;}
   case 'powerWithExponent':result=v.pow(nonnegative(input.exponentValue));break;
   case 'log10':if(v.eq(0))fail('logarithm of zero','amount-formula-domain');result=v.log10();break;
   case 'logRatio':{const x=divide(v,input.divisor);if(x.eq(0))fail('logarithm of zero','amount-formula-domain');result=x.eq(1)?closeRatio(input):x.log10();break;}
   case 'logOnePlusRatio':result=log1p(divide(v,input.divisor)).div(Math.LN10);break;
   case 'productPower':result=product(input.numerators).pow(p);break;
   case 'productQuotient':result=divide(product(input.numerators),product(input.denominators));break;
   default:fail('unsupported capacity formula','amount-formula-domain');
  }
  if(!result.isFinite()||result.isNan())fail('nonfinite capacity result','amount-formula-domain');
  capacityCounts.calls++;capacityCounts.operations[input.operation]=(capacityCounts.operations[input.operation]||0)+1;
  const fallback=B.Decimal.fromComponents_noNormalize(result.sign,result.layer,result.mag);
  projectedFallbacks.add(fallback);
  return fallback;
 }
 // The same grid and rounding as fromLog, without evaluating logarithms.
 // Only a single, unambiguous layer-zero result can leave this proof.
 function scalarResult(c,x){
  if(x.lo<=1n||x.hi>=9000000000000000n*c.scale)return null;
  const lo=C.roundFraction(x.lo-1n,c.scale),hi=C.roundFraction(x.hi+1n,c.scale);
  return lo===hi&&lo>=1/9e15&&lo<9e15?B.Decimal.fromComponents_noNormalize(1,0,lo):null;
 }
 function* quarterPower(c,x,k){
  let result=c.fraction(1n);
  for(let i=0;i<Math.floor(k/4);i++)result=c.mul(result,x);
  if(k%4){
   const half=yield ()=>c.sqrt(x);
   if(k&2)result=c.mul(result,half);
   if(k&1)result=c.mul(result,yield ()=>c.sqrt(half));
  }
  return result;
 }
 function* scalarProof(input,prepared){
  const bounds=x=>candidateProof('scalar64',x,null,()=>W.Core.AmountProducts.scalarBounds(A.wordView(x)));
  if(input.operation==='powerIncrement'||input.operation==='power'){
   // Martial segments frequently have a quarter-integer exponent. Prove
   // both endpoints before subtracting, even for a tiny positive delta.
   const {n,d}=input.q,quarters=4n*n;
   if(n<=0n||n>4n*d||quarters%d!==0n)return null;
   const start=yield ()=>bounds(input.value);
   if(!start)return null;
   const c=C.context(64),k=Number(quarters/d);
   const left=yield* quarterPower(c,start,k);
   if(input.operation==='power')return scalarResult(c,left);
   const delta=yield ()=>bounds(input.delta);
   if(!delta)return null;
   const right=yield* quarterPower(c,c.add(start,delta),k);
   return scalarResult(c,c.sub(right,left));
  }
  if(input.operation==='productQuotient'){
   const {numerators,denominators}=prepared;
   if(numerators.length+denominators.length>4)return null;
   const c=C.context(64);
   let value=c.fraction(1n);
   for(const group of [numerators,denominators])for(const factor of group){
    const part=yield ()=>bounds(factor);
    if(!part)return null;
    value=group===numerators?c.mul(value,part):c.div(value,part);
   }
   return scalarResult(c,value);
  }
  return null;
 }
 // Only return a final rounded coordinate. Never drop a term from the
 // ledger or use a projected quantity to authorize a payment.
 // Only for terminal rounding. Each decimal digit contributes a factor
 // 10^(d/10^i). Build its lower integer bound on a 40-place grid once.
 // Taking a tenth root on [1,10] contracts the previous error by <=1/10.
 // The floor therefore leaves <2 units of slack, even recursively.
 const digitScale=10n**40n,towerDigit=createTowerDigits(digitScale);
 function createTowerDigits(digitScale){
  const digitScale9=digitScale**9n,digitPowers=[];
  return function towerDigit(index,digit){
  while(digitPowers.length<=index){
   const previous=digitPowers.length?digitPowers[digitPowers.length-1][1].lo:10n*digitScale;
   const target=previous*digitScale9;
   let x=2n*digitScale;
   for(;;){
    const next=(9n*x+target/(x**9n))/10n;
    if(next>=x)break;
    x=next;
   }
   const powers=[null,{lo:x,hi:x+2n}];
   for(let j=2;j<=9;j++){
    const p=powers[j-1];
    powers.push({lo:p.lo*x/digitScale,hi:(p.hi*(x+2n)+digitScale-1n)/digitScale});
   }
   digitPowers.push(powers);
  }
  return digitPowers[index][digit];
  };
 }
 // A much narrower enclosure is needed to select an exact B6 decade.
 // Keep directed integer bounds for literal 2-layer factors. No rounding
 // to a Decimal takes place until a caller has proved both endpoints.
 const curveDigits=createTowerDigits(10n**80n);
 function curveTowerLog(v){
  if(v.sign!==1||v.layer!==2||!(Math.abs(v.mag)>=16&&Math.abs(v.mag)<80))return null;
  const text=String(Math.abs(v.mag)),unit=10n**80n;
  let lo=unit,hi=unit;
  for(let i=3;i<text.length;i++){
   const d=text.charCodeAt(i)-48;if(!d)continue;
   const factor=curveDigits(i-3,d);
   lo=lo*factor.lo/unit;hi=(hi*factor.hi+unit-1n)/unit;
  }
  const scale=10n**BigInt(Math.trunc(Math.abs(v.mag)));
  return v.mag<0?{lo:-hi*scale,hi:-lo*scale}:{lo:lo*scale,hi:hi*scale};
 }
 function stockLogBounds(value){
  const {lo,hi}=logarithm(A.from(value),C.context(80));
  return {lo,hi};
 }

 // remoteTower supplies canonical decimal magnitudes in [30,100).
 // The original logarithm proof uses String(mag) as an exact rational.
 // Return an enclosure in c's 32-place units, never a ledger coefficient.
 const terminalLogs=W.Core.AmountProducts.createLiteralCache(512);
 // All callers supply two integer digits. The first six fractional
 // digits have identical directed products, independent of sign and
 // integer exponent. Resume at the next digit without regrouping.
 const digitPrefixes=W.Core.AmountProducts.createLiteralCache(256,null,32768,128);
 function terminalTowerLog(mag){
  const hit=terminalLogs.get(mag);if(hit)return hit;
  const text=String(Math.abs(mag));
  const key=text.length>=9?text.slice(3,9):null;
  const prefix=key&&digitPrefixes.get(key);
  let lo=prefix?prefix.lo:digitScale,hi=prefix?prefix.hi:digitScale;
  for(let i=prefix?9:3;i<text.length;i++){
   const d=text.charCodeAt(i)-48;
   if(d){
    const factor=towerDigit(i-3,d);
    lo=lo*factor.lo/digitScale;hi=(hi*factor.hi+digitScale-1n)/digitScale;
   }
   if(i===8)digitPrefixes.set(key,Object.freeze({lo,hi}),128);
  }
  const scale=10n**BigInt(Math.trunc(Math.abs(mag))-8);
  const result=Object.freeze(mag<0?{lo:-hi*scale,hi:-lo*scale}:{lo:lo*scale,hi:hi*scale});
  terminalLogs.set(mag,result,256);return result;
 }
 function* shortTowerResult(input){
  const shifted=input.operation==='powerOnePlusMinusOne';
  const divided=input.operation==='powerRatio'||input.operation==='powerOnePlusRatio';
  if(input.operation==='powerIncrement'||input.operation==='power'||shifted||divided){
   const increment=input.operation==='powerIncrement',{n,d}=input.q;
   if(n*100n<d||n>10n*d||d>10n**64n)return null;
   const remote=A.remoteTower;
   const x=remote(input.value);
   if(x===null||!increment&&!x||(shifted||input.operation==='powerOnePlusRatio')&&x<=0)return null;
   if(divided&&remote(input.divisor)!==0)return null;
   const y=increment?remote(input.delta):0;
   if(y===null||!x&&!y)return null;
   const c=C.context(32),zero={lo:0n,hi:0n};
   const left=x?terminalTowerLog(x):zero;
   const right=y?terminalTowerLog(y):zero;
   let log;
   if(increment){
    // With u = start/(start+delta), the exact increment is
    // delta*(start+delta)^(p-1)*(1-u^p)/(1-u). The last factor
    // lies between 1 and p. log10(start+delta) differs from
    // max(log10(start),log10(delta)) by at most log10(2).
    const peak={lo:left.lo>right.lo?left.lo:right.lo,hi:left.hi>right.hi?left.hi:right.hi};
    log=c.add(right,c.times(peak,n-d,d));
   }else log=c.times(left,n,d);
   // For the shifted power of a positive tower both adding 1 and
   // subtracting 1 change the respective log by less than one decade.
   // For 0.01 <= p <= 10, both input log errors (<11000 each),
   // the factor above and the sum correction fit inside this bound.
   // A scalar divisor contributes at most 11000 more decades before
   // multiplication by p. For (1+x/d)^p require a positive high tower,
   // so adding 1 contributes less than one more decade before scaling.
   const margin=(divided?230000n:120000n)*c.scale;
   log={lo:log.lo-margin,hi:log.hi+margin};
   const mag=yield ()=>c.shortLog10Round(log.hi<0n?neg(log):log);
   return mag===null?null:B.Decimal.fromComponents(1,2,log.hi<0n?-mag:mag);
  }
  const ratio=input.operation==='logRatio'||input.operation==='logOnePlusRatio'||input.operation==='log10';
  const quotient=!ratio&&input.operation==='productQuotient'&&input.numerators.length===1&&input.denominators.length===1;
  if(!ratio&&!quotient&&(input.operation!=='productQuotient'||input.numerators.length!==2||input.denominators.length))return null;
  const remote=A.remoteTower;
  // Logarithms keep the signed gap test even for an already sorted
  // ledger. Use the grouped anchor for the product rounding proof only.
  const x=ratio?W.Core.AmountProducts.remoteTower(A.wordView(input.value),false):remote(input.numerators[quotient?0:1]);
  if(x===null||ratio&&x<=0)return null;
  // Only terminal rounding can use this bound. For a positive remote
  // ratio log10(1+x) differs from log10(x) by less than one decade.
  // Logarithms of divisors enter the sum with their original sign reversed.
  let y=ratio?(input.divisor?remote(input.divisor):0)
   :remote(quotient?input.denominators[0]:input.numerators[0]);
  if(y===null||ratio&&y!==0||!x&&!y)return null;
  if(quotient)y=-y;
  return yield* terminalProduct(x,y,ratio);
 }
 function* terminalProduct(x,y,ratio){
  if(x&&y){
   // Each signed logarithm differs from its anchor by <11000. A close
   // cancellation, ambiguous sign or midpoint uses the general proof.
   const c=C.context(32);
   const first=terminalTowerLog(x),second=terminalTowerLog(y);
   const sum=c.add(first,second),margin=22000n*c.scale;
   const log={lo:sum.lo-margin,hi:sum.hi+margin};
   const mag=yield ()=>c.shortLog10Round(log.hi<0n?neg(log):log);
   return mag===null?null:B.Decimal.fromComponents(1,2,log.hi<0n?-mag:mag);
  }
  return terminalMagnitude(x||y,ratio);
 }
 function terminalMagnitude(m,ratio){
  // |delta log10| < 22000 at |log10| >= 1e30 implies a change in
  // log10(abs(log10)) below 1e-25. Check both binary64 endpoints.
  // Only the magnitude affects the two endpoint checks. The ordered
  // log intervals use numeric keys, so their entries remain distinct.
  const a=Math.abs(m),key='round|'+a;
  if(!terminalLogs.get(key)){
   const parts=String(a).split('.');
   const scale=10n**25n,coord=BigInt(parts[0]+parts[1].padEnd(25,'0'));
   const mag=C.roundFraction(coord-1n,scale);
   if(mag!==C.roundFraction(coord+1n,scale)||mag!==a)return null;
   terminalLogs.set(key,true,key.length);
  }
  return B.Decimal.fromComponents(1,ratio?1:2,m);
 }
 function* steps(input){
  // Projection and comparison can themselves suspend. Keep them in an ordinary
  // thunk so a child proof never throws through (and closes) this iterator.
  if(input.capacityExponent)return yield ()=>capacityFormula(input);
  // A nonzero monomial divides each distinct factor by the same
  // monomial. It cannot turn two different grouped factors into one.
  // Hence this numerator retains a tail after division, and the result
  // requires the log proof. A successful enclosure also proves a positive
  // divisor and excludes equality. All other cases still check the full
  // domain, cancellations and the exact quotient in prepareSteps.
  if(input.operation==='productQuotient'&&!input.boundedRounding&&
     input.numerators.length===1&&input.denominators.length===1&&
     A.enabled()&&!B.coordinateArithmetic.active()&&
     A.wordView(input.denominators[0]).length===1&&
     A.orderedTowerAnchor(A.wordView(input.numerators[0]))!==null){
   const quotient=yield* shortTowerResult(input);
   if(quotient)return quotient;
  }
  const prepared=yield ()=>prepareSteps(input);if(prepared.done)return prepared.value;
  if(!input.boundedRounding&&A.enabled()&&!B.coordinateArithmetic.active()){
   const short=yield* shortTowerResult(input);
   if(short)return short;
  }
  if(A.enabled()&&!B.coordinateArithmetic.active()&&
     (input.operation==='powerIncrement'||input.operation==='power'||input.operation==='productQuotient')){
   const result=prepared.direct?null:yield* scalarProof(input,prepared);
   if(result)return result;
  }
  // Cancel the same positive factor before subtracting two large
  // logarithms. A capacity refusal leaves the original proof in charge.
  let reduced=null;
  if(input.operation==='powerRatio'&&A.enabled()&&!B.coordinateArithmetic.active()){
   try{
    reduced=yield ()=>W.Core.AmountProducts.prepareTowerRatio(A.wordView(input.value),A.wordView(input.divisor));
   }catch(error){
    if(!['amount-unresolved','amount-formula-unresolved','rank-cost-unresolved','ledger-capacity'].includes(error?.code))throw error;
   }
  }
  const {numerators,denominators,sum}=prepared;let lastFailure=null;
  for(const places of (W.Core.Amount?.enabled()?[32,80,160,320,512]:[80,160,320,512])){const c=C.context(places);try{let log;
    if(prepared.direct){
     const interval=yield* logSteps(null,c,prepared.direct);
     return yield* fromLog(c.add(c.fraction(0n),interval),c);
    }
    if(input.operation==='powerWithExponent'){
      const sign=yield ()=>A.compare(input.value,1)>0?1:-1;const baseLog=yield ()=>logarithm(input.value,c),positive=sign>0?baseLog:neg(baseLog);
      if(positive.lo<=0n)fail('variable base requires further refinement');
      const logExponent=yield ()=>logarithm(input.exponentValue,c),logBaseMagnitude=yield ()=>c.log10(positive),coordinate=c.add(logExponent,logBaseMagnitude);
      // |log10(result)|<1e-20 lies strictly within the same Decimal cell at1.
      if(coordinate.hi< -20n*c.scale)return B.ONE;
      if(coordinate.hi<=17n*c.scale){const logValue=yield ()=>c.pow10(coordinate);return yield* fromLog(sign>0?logValue:neg(logValue),c);}
      const logValue=yield* fromLog(coordinate,c);return B.pow10(sign>0?logValue:logValue.neg());
    }
    if(input.operation==='powerIncrement'){
      const sign=input.q.n<0n?-1:1;
      const startLog=yield ()=>logarithm(input.value,c),deltaLog=yield ()=>logarithm(input.delta,c),ratioLog=c.sub(deltaLog,startLog),p=c.fraction(input.q.n,input.q.d),pm=c.fraction(input.q.n-input.q.d,input.q.d);
      if(ratioLog.hi< -BigInt(Math.floor(places/2))*c.scale){
        // Integral mean: Delta/(p*d*s^(p-1)) lies between 1 and
        // (1+d/s)^(p-1). Its log correction is bounded by |p-1|*d/s.
        const ratio=ratioLog.hi< -BigInt(places+2)*c.scale?{lo:0n,hi:1n}:yield ()=>c.pow10(ratioLog),bound=c.mul(pm,{lo:0n,hi:ratio.hi});
        // A small delta/start alone does not make the linear correction tight:
        // a large exponent can amplify it. If this enclosure cannot round,
        // continue with the full difference below in the same precision context.
        try {
          const logP=yield ()=>incrementExponentLog(c,sign>0?p:neg(p));
          return yield* fromLog(c.add(c.add(deltaLog,c.mul(pm,startLog)),c.add(logP,bound)),c,sign);
        }catch(error){if(!['rank-cost-unresolved','amount-formula-unresolved','amount-unresolved'].includes(error.code))throw error;}
        // Scale BEFORE rounding a tiny r=d/s: u=|p|*r may be ordinary even
        // when r is below this context's fixed-point resolution. For r>=0,
        // 1/(1+r) <= ln(1+r)/r <= 1, hence u/(1+r) <= |p|ln(1+r) <= u.
        // The outward ratio bound is used only for this relative correction;
        // never multiply its one-unit absolute error by the huge exponent.
        try {
          const logP=yield ()=>incrementExponentLog(c,sign>0?p:neg(p)),scaled=yield ()=>c.pow10(c.add(logP,ratioLog)),one=c.fraction(1n);
          const weight=c.div(one,c.add(one,{lo:0n,hi:ratio.hi})),argument=c.mul(scaled,weight);
          const powered=yield ()=>c.exp(sign>0?argument:neg(argument));
          const increment=sign>0?c.sub(powered,one):c.sub(one,powered);
          const incrementLog=yield ()=>c.log10(increment);
          return yield* fromLog(c.add(c.mul(p,startLog),incrementLog),c,sign);
        }catch(error){if(!['rank-cost-unresolved','amount-formula-unresolved','amount-unresolved'].includes(error.code))throw error;}
      }
      const endLog=yield ()=>logarithm(incrementEndpoint(input.value,input.delta),c),signedDifference=c.mul(p,c.sub(endLog,startLog)),difference=sign>0?signedDifference:neg(signedDifference);
      if(difference.lo<=0n){
        // The absolute log enclosures may overlap for two enormous, nearby
        // stocks. The mean value theorem bounds the increment by d times
        // the endpoint derivatives, without subtracting their logarithms.
        const logP=yield ()=>incrementExponentLog(c,sign>0?p:neg(p));
        const left=c.mul(pm,startLog),right=c.mul(pm,endLog);
        const bounds={lo:left.lo<right.lo?left.lo:right.lo,hi:left.hi>right.hi?left.hi:right.hi};
        return yield* fromLog(c.add(c.add(deltaLog,logP),bounds),c,sign);
      }
      if(difference.lo>17n*c.scale){
        const tiny=difference.lo>BigInt(places+2)*c.scale;
        const correction=tiny?{lo:0n,hi:1n}:yield ()=>c.pow10(neg(difference)),end=c.mul(p,sign>0?endLog:startLog);
        if(!tiny){const adjustment=yield ()=>c.log10(c.sub(c.fraction(1n),correction));return yield* fromLog(c.add(end,adjustment),c,sign);}
        const bound={lo:end.lo-2n*correction.hi,hi:end.hi};
        if(input.q.n>input.q.d){
          // For b,d>0 and p>1, d^p < (b+d)^p-b^p < (b+d)^p.
          // Preserve the strict side when p*log10(d) is a rounding midpoint.
          const deltaPowerLog=c.times(deltaLog,input.q.n,input.q.d);
          if(deltaPowerLog.lo>=bound.lo){bound.lo=deltaPowerLog.lo;bound.openLo=true;}
          bound.openHi=true;
        }
        try{return yield* fromLog(bound,c,sign);}
        catch(error){
          if(input.q.n<=input.q.d||error.code!=='rank-cost-unresolved'||!error.rounded)throw error;
        }
        return yield* refineIncrement(bound,input.value,input.delta,input.q,c,deltaLog,endLog);
      }
      const v=yield ()=>c.pow10(difference),incrementLog=yield ()=>c.log10(c.sub(v,c.fraction(1n)));return yield* fromLog(c.add(c.mul(p,sign>0?startLog:endLog),incrementLog),c,sign);
    }
    if(input.operation==='powerOnePlusMinusOne'){
      if(scaledExponent(input)){
        const scaled=yield* smallExponentPower(input,c);
        if(scaled.value)return scaled.value;
        log=scaled.log;
      }else{
        try{const sparse=yield* sparseOnePlusPower(input,c);if(sparse)return sparse;}
        catch(error){if(!['rank-cost-unresolved','amount-formula-unresolved','amount-unresolved'].includes(error.code))throw error;}
        log=yield ()=>logarithm(A.add(input.value,1),c);log=c.times(log,input.q.n,input.q.d);
      }
      if(log.lo>17n*c.scale){
        // log10(1-10^-L) is in [-2*10^-L,0] for L>17. Enclose
        // the subtraction before Decimal rounding; do not expand 10^L.
        const correction=log.lo>BigInt(places+2)*c.scale?{lo:0n,hi:1n}:yield ()=>c.pow10(neg(log));
        // The coarse [-2*x,0] bound does not narrow as precision grows and
        // can straddle a Decimal rounding boundary forever. Refine log10(1-x)
        // when x is representable in this interval context; retain the tiny
        // outward bound only below its fixed-point resolution.
        if(log.lo<=BigInt(places+2)*c.scale){
          const adjustment=yield ()=>c.log10(c.sub(c.fraction(1n),correction));
          return yield* fromLog(c.add(log,adjustment),c);
        }
        return yield* fromLog({lo:log.lo-2n*correction.hi,hi:log.hi},c);
      }
      const powered=yield ()=>c.pow10(log);return yield* fromInterval(c.sub(powered,c.fraction(1n)),c);
    }
    if(input.operation==='logRatio'){
      log=yield* ratioLog(input,c);
      if(log.lo<=1n&&log.hi>=-1n)return yield ()=>closeRatio(input);
      return yield* fromInterval(log,c);
    }
    if(input.operation==='power'||input.operation==='powerRatio'){
     let base;
     if(reduced){
      try{
       const numerator=yield* relativePowerLog(reduced.value,c);
       base=reduced.divisor?subtractLog(numerator,yield* relativePowerLog(reduced.divisor,c),c):numerator;
      }catch(error){
       if(!['amount-unresolved','amount-formula-unresolved','rank-cost-unresolved'].includes(error?.code))throw error;
      }
     }
     if(!base){
      base=yield* powerBaseLog(input.value,c);
      if(yield ()=>A.compare(input.divisor,1)!==0){
       const divisorLog=yield ()=>logarithm(input.divisor,c);
       base=subtractLog(base,divisorLog,c);
      }
     }
     return yield* fromLog(scaleLog(base,input.q.n,input.q.d,c),c);
    }
    if(input.operation==='logOnePlusRatio'||input.operation==='powerOnePlusRatio'){try{const ratio=yield* ratioLog(input,c);
      if(ratio.hi < -BigInt(Math.floor(places/2))*c.scale)return yield* tinyOnePlus(input,ratio,c);
      const candidate=yield* largeOnePlusLog(input,c,ratio);if(candidate)return input.operation==='powerOnePlusRatio'?yield* fromLog(scaleLog(candidate,input.q.n,input.q.d,c),c):yield* fromInterval(candidate,c);}catch(error){if(!['rank-cost-unresolved','amount-formula-unresolved','amount-unresolved'].includes(error.code))throw error;}log=yield ()=>logarithm(sum||A.add(input.value,input.divisor),c);const d=yield ()=>logarithm(input.divisor,c),result=subtractLog(log,d,c);return input.operation==='powerOnePlusRatio'?yield* fromLog(scaleLog(result,input.q.n,input.q.d,c),c):yield* fromInterval(result,c);}
    if(input.operation==='log10'){log=yield ()=>logarithm(input.value,c);return yield* fromInterval(log,c);}
    log=c.fraction(0n);for(const v of numerators){const part=yield ()=>logarithm(v,c);log=input.operation==='productPower'?addLog(log,part,c):c.add(log,part);}for(const v of denominators){const part=yield ()=>logarithm(v,c);log=c.sub(log,part);}if(input.operation==='productPower')log=scaleLog(log,input.q.n,input.q.d,c);return yield* fromLog(log,c);
   }catch(e){if(e.capacity===true){
     // An endpoint enclosure must never consume a projected fallback.
     if(input.boundedRounding)throw e;
     if(input.operation==='logOnePlusRatio'){const remote=yield ()=>remoteTinyLog(input,c);if(remote)return remote;}
     if(input.operation==='logRatio'&&(yield ()=>A.project(input.value).eq(A.project(input.divisor))))return yield ()=>closeRatio(input);
     return yield ()=>capacityFormula(input);
    }if(e.code!=='rank-cost-unresolved'&&e.code!=='amount-formula-unresolved')throw e;lastFailure={code:e.code,message:e.message,places,interval:e.interval,rounded:e.rounded};}}
  const words=value=>value===undefined?undefined:A.words(value);
  throw Object.assign(Error('complete-input formula could not be certified'),{code:'amount-formula-unresolved',operation:input.operation,lastFailure,formulaInput:{operation:input.operation,numerators:input.numerators?.map(A.words),denominators:input.denominators?.map(A.words),value:words(input.value),divisor:words(input.divisor),delta:words(input.delta),exponent:typeof input.exponent==='number'||typeof input.exponent==='string'?input.exponent:input.exponent===undefined?undefined:String(input.exponent),exponentValue:words(input.exponentValue),q:input.q?{n:String(input.q.n),d:String(input.q.d)}:undefined,lastFailure}});

 }
 // Exact integer bucket of a confirmed full stock logarithm. If an interval
 // straddles an integer, decide it against the original stock boundary rather
 // than rounding the logarithm into an invented discrete qualification.
 function logarithmBucket(value,origin,width){
  value=A.from(value);if(!Number.isSafeInteger(origin)||!Number.isSafeInteger(width)||width<=0)fail('log bucket unit invalid','amount-formula-domain');
  // For a single canonical decimal the leading position is the exact
  // floor of log10. A signed remainder can move even a huge stock across
  // the boundary, so all other forms still use the directed comparison.
  const words=A.wordView(value);
  if(words.length===1&&A.enabled()&&!B.coordinateArithmetic.active()&&!W.Core.AmountProducts.isPrepared(words)){
   const m=/^([1-9]\d*)e(-?\d{1,14})$/.exec(words[0]);
   if(m){
    const offset=BigInt(m[1].length-1)+BigInt(m[2])-BigInt(origin);
    return offset>0n?String(offset/BigInt(width)):'0';
   }
  }
  return C.withWork(()=>C.task('amount-log-bucket|'+origin+'|'+width+'|'+formulaIdentity(value),function*(){
   if(yield ()=>A.compare(value,'1e'+origin)<=0)return '0';
   const floor=(n,d)=>n>=0n?n/d:-((-n+d-1n)/d);
   for(const places of (W.Core.Amount?.enabled()?[32,80,160,320,512]:[80,160,320,512])){const c=C.context(places);try{
    const log=yield ()=>logarithm(value,c),bucket=c.div(c.sub(log,c.fraction(BigInt(origin))),c.fraction(BigInt(width))),lo=floor(bucket.lo,c.scale),hi=floor(bucket.hi,c.scale);
    if(hi-lo>1n)continue;
    let count=hi;
    if(hi!==lo&&(yield ()=>A.compare(value,'1e'+String(BigInt(origin)+BigInt(width)*hi))<0))count=lo;
    return String(count<0n?0n:count);
   }catch(e){if(e.code!=='rank-cost-unresolved'&&e.code!=='amount-formula-unresolved')throw e;}}
   fail('full logarithm bucket unresolved');
  }));
 }
 // Test the original stock against divisor * k^(d/n). Scaling the integer
 // threshold preserves a sparse input tail even when raising that input to n
 // would require expanding an enormous rational numerator.
 function compareIntegerPowerBoundary(input,k){
  if(k===0n)return A.compare(input.value,0);
  const {n,d}=input.q,target=k**d;
  for(const places of [0,16,32,64,128,256,512]){
   const radicand=target*10n**(BigInt(places)*n);
   let root=1n<<BigInt(Math.ceil(radicand.toString(2).length/Number(n)));
   for(;;){
    const next=((n-1n)*root+radicand/root**(n-1n))/n;
    if(next>=root)break;
    root=next;
   }
   const scaled=r=>A.scale(input.divisor,String(r)+'e-'+places);
   const lower=A.compare(input.value,scaled(root));
   if(root**n===radicand)return lower;
   if(lower<=0)return -1;
   if(A.compare(input.value,scaled(root+1n))>=0)return 1;
  }
  // A densely specified rational can fall inside even the last enclosure.
  const Q=W.Core.RankBudget.Q,ratio=Q.divide(L.toQ(A.words(input.value)),L.toQ(A.words(input.divisor)));
  return Q.compare(Q.power(ratio,String(n)),Q.decimal(String(target)));
 }
 function floorPowerRatio(value,divisor,exponent){return C.withWork(()=>{
  const input=capture('powerRatio',[value,exponent,divisor]),result=evaluate(input);
  // At large magnitudes the nonlinear output remains the established confirmed
  // Decimal. Within exact integer output capacity, prove the original input
  // boundary before flooring; rounding to 1 must not manufacture a unit.
  // Decimal normalizes integers at 9e15. Include the transition decade so
  // a rounded estimate just above the boundary cannot lose a layer-zero unit.
  if(!input.q.n||result.gte('1e16'))return result.floor();
  if(input.q.n>64n||input.q.d>64n)fail('discrete exponent capacity');
  const limit=9000000000000000n;
  const compare=k=>compareIntegerPowerBoundary(input,k);
  const estimate=BigInt(Math.max(0,Math.min(Number(limit),Math.floor(result.toNumber()))));
  let lo=estimate,hi=estimate+1n,stride=1n;
  if(compare(lo)<0){
   hi=lo;
   while(lo>0n&&compare(lo)<0){hi=lo;lo=lo>stride?lo-stride:0n;stride*=2n;}
  }else{
   if(lo===limit)return B.max(result,B.BN(Number(limit))).floor();
   while(compare(hi)>=0){
    lo=hi;
    if(lo===limit)return B.max(result,B.BN(Number(limit))).floor();
    stride*=2n;hi=lo+stride<limit?lo+stride:limit;
   }
  }
  while(hi-lo>1n){const mid=(lo+hi)/2n;if(compare(mid)<0)hi=mid;else lo=mid;}
  return B.BN(Number(lo));
 });}
 // Private, bounded support for repeated comparison probes with one exponent.
 // The returned list contains EVERY possible scalar rounded by fromInterval.
 // No native transcendental estimate, projection of tails, or epsilon is used.
 function createPowerOnePlusMinusOneCandidates(exponent){
  const captured=capturedExponent(exponent);
  // This optional comparison shortcut must reject unsupported sparse inputs
  // before any dense rational allocation. The caller then uses the full formula.
  if(B.lt(captured,'1e-7')||B.gt(captured,1))return ()=>null;
  const q=typeof captured==='number'?C.binaryFraction(captured):rational(String(captured)),c=C.context(32),one=c.fraction(1n),p=c.fraction(q.n,q.d);
  const view=new DataView(new ArrayBuffer(8));let anchor=null;
  function candidates(interval){
   // Stay strictly inside fromInterval's scalar representation branch.
   if(interval.lo*10000000n<c.scale||interval.hi>=100000000000000n*c.scale)return null;
   const lo=C.roundFraction(interval.lo,c.scale),hi=C.roundFraction(interval.hi,c.scale),values=[];
   for(let v=lo;v<=hi&&values.length<4;){values.push(B.BN(v));if(v===hi)return values;view.setFloat64(0,v,false);view.setBigUint64(0,view.getBigUint64(0,false)+1n,false);v=view.getFloat64(0,false);}
   return null;
  }
  return value=>{
   if(q.n<=0n||q.n>q.d||q.n*10000000n<q.d)return null;
   value=A.from(value);if(hasTail(value))return null;
   const words=A.wordView(value);if(words.length!==1||!decimal(words[0]))return null;
   if(A.compare(value,1)<0||A.compare(value,'1e14')>0)return null;
   const x=rational(words[0]);if(x.n<x.d||x.n>100000000000000n*x.d)return null;
   if(q.n===q.d)return [A.project(value)];
   const sum=c.fraction(x.n+x.d,x.d);
   if(anchor){
    const r=c.div(c.sub(sum,anchor.sum),anchor.sum),radius=abs(r.lo)>abs(r.hi)?abs(r.lo):abs(r.hi);
    if(radius*8n<=c.scale){
     let term=c.mul(p,r),series=one;
     for(let k=1;k<=12;k++){
      series=c.add(series,term);
      const next=c.mul(c.times(c.mul(term,c.sub(p,c.fraction(BigInt(k)))),1n,BigInt(k+1)),r);
      // For 0<e<1 and k>=1, |t[k+2]/t[k+1]| <= |r|.
      // Enclose the entire remainder by its first term / (1-|r|).
      const size=abs(next.lo)>abs(next.hi)?abs(next.lo):abs(next.hi),tail=c.div({lo:0n,hi:size},{lo:c.scale-radius,hi:c.scale-radius}).hi;
      const bound=c.sub(c.mul(anchor.power,{lo:series.lo-tail,hi:series.hi+tail}),one),result=candidates(bound);
      if(result&&(result.length===1||k===12))return result;term=next;
     }
    }
   }
   // A suspended/failed preparation cannot publish an incomplete anchor.
   const power=c.power(sum,q.n,q.d);anchor={sum,power};return candidates(c.sub(power,one));
  };
 }
 // Comparison-only candidates in layer-one log coordinates. The input
 // remains a sparse decimal; only its <=64-digit significand is evaluated.
 // This scope belongs to one inverse with one immutable exponent.
 function createPowerOnePlusMinusOneLogCandidates(exponent){
  const captured=capturedExponent(exponent);
  if(B.lt(captured,'1e-7')||B.gt(captured,1))return ()=>null;
  const q=typeof captured==='number'?C.binaryFraction(captured):rational(String(captured)),c=C.context(32);
  const view=new DataView(new ArrayBuffer(8));let anchor=null;
  function candidates(order,mantissaLog){
   const base=c.add(c.fraction(order),{lo:mantissaLog.lo,hi:mantissaLog.hi+1n});
   const powered=c.times(base,q.n,q.d);
   if(powered.lo<=34n*c.scale||powered.hi>=9000000000000000n*c.scale)return null;
   const lo=C.roundFraction(powered.lo-2n,c.scale),hi=C.roundFraction(powered.hi,c.scale),values=[];
   for(let v=lo;v<=hi&&values.length<4;){
    values.push(B.Decimal.fromComponents(1,1,v));if(v===hi)return values;
    view.setFloat64(0,v,false);view.setBigUint64(0,view.getBigUint64(0,false)+1n,false);v=view.getFloat64(0,false);
   }return null;
  }
  return value=>{
   value=A.from(value); // wordView is the complete exact value, not its display projection.
   const words=A.wordView(value);if(words.length!==1)return null;
   const d=decimal(words[0]);if(!d||d.n<=0n)return null;
   const digits=String(d.n).length,order=d.e+BigInt(digits-1);
   if(digits>64||order<40n||order>1000000000000n)return null;
   const m=c.fraction(d.n,10n**BigInt(digits-1));
   const ln10=c.logFraction(10n,1n);
   if(anchor){
    const r=c.div(c.sub(m,anchor.m),anchor.m),radius=abs(r.lo)>abs(r.hi)?abs(r.lo):abs(r.hi);
    if(radius*8n<=c.scale){
     let term=r,sum=c.fraction(0n);
     for(let k=1;k<=12;k++){
      sum=c.add(sum,c.times(term,k%2?1n:-1n,BigInt(k)));
      const next=c.mul(term,r),size=abs(next.lo)>abs(next.hi)?abs(next.lo):abs(next.hi);
      // ln(1+r)'s remaining terms have absolute sum bounded by
      // |r|^(k+1)/((k+1)*(1-|r|)), also for negative r.
      const tail=c.times(c.div({lo:0n,hi:size},{lo:c.scale-radius,hi:c.scale-radius}),1n,BigInt(k+1)).hi;
      const log=c.add(anchor.log,c.div({lo:sum.lo-tail,hi:sum.hi+tail},ln10)),result=candidates(order,log);
      if(result&&(result.length===1||k===12))return result;
      term=next;
     }
    }
   }
   const log=c.log10(m);anchor={m,log};return candidates(order,log);
  };
 }
 W.Core.AmountFormulas=Object.freeze({curveTowerLog,stockLogBounds,createOnlineProofScope,createOfflineProofScope,incrementEndpoint,powerOnePlusMinusOneFraction:(v,n,d)=>evaluate(capture('powerOnePlusMinusOneFraction',[v,n,d])),createPowerOnePlusMinusOneCandidates,createPowerOnePlusMinusOneLogCandidates,capacityVersion:()=>capacityCounts.calls,capacityDiagnostics:()=>({calls:capacityCounts.calls,operations:{...capacityCounts.operations}}),powerOnePlusRatio:(v,d,e)=>evaluate(capture('powerOnePlusRatio',[v,e,d])),productPower:(factors,e)=>evaluate(capture('productPower',[factors,e])),logarithmBucket,powerWithExponent:(v,e)=>evaluate(capture('powerWithExponent',[v,e])),powerIncrement:(s,d,p)=>evaluate(capture('powerIncrement',[s,d,p])),floorPowerRatio,logRatio:(v,d=1)=>evaluate(capture("logRatio",[v,d])),powerOnePlusMinusOne:(v,e)=>evaluate(capture("powerOnePlusMinusOne",[v,e])),logOnePlusRatio:(v,d=1)=>evaluate(capture("logOnePlusRatio",[v,d])),powerRatio:(v,d,e)=>evaluate(capture('powerRatio',[v,e,d])),boundedPowerRatio:(v,d,e)=>evaluate({...capture('powerRatio',[v,e,d]),boundedRounding:true}),power:(v,e)=>evaluate(capture('power',[v,e])),log10:v=>evaluate(capture('log10',[v])),productQuotient,boundedProductQuotient:(n,d=[])=>evaluate({...capture('productQuotient',[n,d]),boundedRounding:true}),prepareWork:(operation,args,options)=>{const input=capture(operation,args);return C.createWork(()=>evaluate(input),options);}});
}(window.WIS));
