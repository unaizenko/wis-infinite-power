(function(W){
 "use strict";
 // Local outward-rounded arithmetic. No global Decimal backend replacement.
 const fail=m=>{throw Object.assign(Error(m),{code:'rank-cost-unresolved'});};
 // Binary conversions contain no callback or yield. Their8-byte scratch
 // never escapes, while decoded bits are retained as independent primitives.
 const binaryView=new DataView(new ArrayBuffer(8));
 const abs=n=>n<0n?-n:n;
 const floor=(n,d)=>{if(d<=0n)fail('positive denominator required');return n>=0n?n/d:-((-n+d-1n)/d);};
 const ceil=(n,d)=>{if(d<=0n)fail('positive denominator required');const q=n/d;return n>0n&&q*d!==n?q+1n:q;};
 // One quotient serves both directed endpoints of an exact rational point.
 // This preserves integer bounds while avoiding duplicate large temporaries.
 function quotientBounds(n,d){const q=n/d,r=n-q*d;return r===0n?{lo:q,hi:q}:r>0n?{lo:q,hi:q+1n}:{lo:q-1n,hi:q};}
 function binaryFraction(x){
  if(typeof x!=='number'||!Number.isFinite(x))fail('finite binary64 required');
  const v=binaryView;v.setFloat64(0,x,false);const bits=v.getBigUint64(0,false),sign=bits>>63n?-1n:1n,e=Number((bits>>52n)&2047n),f=bits&((1n<<52n)-1n);
  if(!e&&!f)return {n:0n,d:1n};let n=(e?f+(1n<<52n):f)*sign,d=1n,k=(e?e-1023:-1022)-52;
  if(k>=0)n<<=BigInt(k);else d<<=BigInt(-k);return {n,d};
 }
 // BigInt -> binary64 preserves the leading bit except when rounding UP
 // to a power of two. Correct just that case with the original integer.
 // A finite positive BigInt is never subnormal. Beyond binary64 use the
 // original exact length, including at the overflow midpoint.
 function bitLength(n){
  const value=Number(n);
  if(!Number.isFinite(value))return n.toString(2).length;
  binaryView.setFloat64(0,value,false);
  const head=binaryView.getUint32(0,false),bits=(head>>>20)-1022;
  if(!(head&0xfffff)&&!binaryView.getUint32(4,false)&&n<(1n<<BigInt(bits-1)))return bits-1;
  return bits;
 }
 function roundFraction(n,d){
  if(typeof n!=='bigint'||typeof d!=='bigint'||d<=0n)fail('rational rounding input');
  return n===0n?0:roundedCell(n,n,d,bitLength(d));
 }
 // Both endpoints are on the same side of zero. Round the smaller
 // magnitude once, then test the other endpoint against its upper
 // midpoint with integer arithmetic. At a binade boundary the old grid
 // is finer, so a miss still requires the independent endpoint checks.
 function roundedCell(low,high,d,bits){
  if(high<low||low<=0n&&high>=0n)return null;
  const negative=high<0n,n=negative?-high:low;
  let e=bitLength(n)-bits;
  if(e>=0?n<(d<<BigInt(e)):(n<<BigInt(-e))<d)e--;
  if(e>1023)return negative?-Infinity:Infinity;
  const shift=e>=-1022?52-e:1074,k=BigInt(Math.abs(shift));
  const a=shift>=0?n<<k:n,b=shift>=0?d:d<<k;
  let q=a/b;
  const twice=(a-q*b)*2n,up=twice>b||twice===b&&q%2n!==0n;
  if(up)q++;
  if(low!==high){
   const width=high-low,right=twice+2n*(shift>=0?width<<k:width),limit=up?3n*b:b;
   if(right>limit||right===limit&&q%2n!==0n)return null;
  }
  // q is at most 2^53, and 2^-shift is exactly representable.
  // Handle the subnormal scale separately, including negative zero.
  let unit=Number.MIN_VALUE;
  if(shift<=1022){
   binaryView.setUint32(0,(1023-shift)<<20,false);
   binaryView.setUint32(4,0,false);unit=binaryView.getFloat64(0,false);
  }else if(shift<1074)unit=Number.MIN_VALUE*2**(1074-shift);
  return (negative?-Number(q):Number(q))*unit;
 }
 // An open endpoint at an EXACT binary midpoint selects its interior
 // neighbour. Every comparison here is rational; no tolerance is introduced.
 function interiorRound(n,d,direction){
  const value=roundFraction(n,d);if(!Number.isFinite(value))return value;
  let next;if(value===0)next=direction>0?Number.MIN_VALUE:-Number.MIN_VALUE;
  else {const view=binaryView;view.setFloat64(0,value,false);let bits=view.getBigUint64(0,false);bits+=(value>0)===(direction>0)?1n:-1n;view.setBigUint64(0,bits,false);next=view.getFloat64(0,false);}
  if(!Number.isFinite(next))return value;
  const a=binaryFraction(value),b=binaryFraction(next);
  return n*(2n*a.d*b.d)===d*(a.n*b.d+b.n*a.d)?next:value;
 }
 // Tasks contain only private arithmetic. A yielded thunk executes outside its
 // parent generator so a suspended child never closes the parent's iterator.
 const suspended=Object.freeze({code:'rank-work-suspended'});let activeWork=null;
 let progressVersion=0,childKey=null,inside=0;
 // Never resume an iterator that has unwound through .next() or .throw().
 // A normal pause from a yielded callback is handled outside this boundary.
 const label=key=>String(key).slice(0,64).split('|')[0];
 function resume(job,key,value,throwing){
  inside++;try{return throwing?job.iterator.throw(value):job.iterator.next(value);}
  catch(error){
   if(error!==suspended)throw error;
   const parent=label(key),child=label(childKey);
   throw Object.assign(Error('Unsafe proof suspension: '+parent+' -> '+child),{code:'rank-unsafe-suspension',parent,child});
  }finally{if(--inside===0)childKey=null;}
 }
 // A bounded formula can use the same directed arithmetic without an
 // outer iterator. Never restart a suspended iterator via this path.
 // Keep the cooperative job for a small slice or a generator parent.
 function tryDirect(key,fn,input,remember=false){
  const work=activeWork;
  if(!work)return fn(input);
  const saved=work.tasks.get(key);
  if(saved?.done&&remember)return saved.value;
  if(inside||work.maximumOperations<8||saved||work.tasks.size>=131072||
     work.operations>=work.maximumOperations||
     work.operations>=work.minimumOperations&&performance.now()>=work.deadline)return null;
  const value=fn(input);
  if(value!=null&&work.operations<work.maximumOperations){
   work.operations++;progressVersion++;
   // A leaf that is not memoized by its caller must also survive a
   // later sibling's suspension, even in a sequence of identical leaves.
   if(remember){work.tasks.set(key,{done:true,value});work.completed++;}
  }
  return value;
 }
 function task(key,factory){
  if(!activeWork)return cached('task|'+key,()=>{const iterator=factory();let next=iterator.next();while(!next.done){let input;try{input=typeof next.value==='function'?next.value():undefined;}catch(error){next=iterator.throw(error);continue;}next=iterator.next(input);}return next.value;});
  let job=activeWork.tasks.get(key);if(!job){if(activeWork.tasks.size>=131072)fail('private proof task capacity');job={iterator:factory(),next:null,done:false,value:undefined,ready:false,input:undefined,throwing:false,error:null};activeWork.tasks.set(key,job);}
  if(job.error)throw job.error;if(job.done)return job.value;
  try{for(;;){
   if(activeWork.operations>=activeWork.maximumOperations||activeWork.operations>=activeWork.minimumOperations&&performance.now()>=activeWork.deadline){if(inside)childKey=key;throw suspended;}
   if(!job.next){activeWork.operations++;job.next=resume(job,key);progressVersion++;}
   if(job.next.done){job.done=true;activeWork.completed++;job.value=job.next.value;job.iterator=null;job.next=null;return job.value;}
   let value;if(job.ready)value=job.input;else try{value=typeof job.next.value==='function'?job.next.value():undefined;}catch(error){if(error===suspended){if(inside)childKey=key;throw error;}value=error;job.throwing=true;}job.ready=false;job.input=undefined;
   if(activeWork.operations>=activeWork.maximumOperations||activeWork.operations>=activeWork.minimumOperations&&performance.now()>=activeWork.deadline){job.input=value;job.ready=true;if(inside)childKey=key;throw suspended;}
   activeWork.operations++;const throwing=job.throwing;job.throwing=false;job.next=resume(job,key,value,throwing);progressVersion++;
  }}catch(error){if(error!==suspended){job.error=error;job.iterator=null;}throw error;}
 }
 // Sibling pure calculations may share immutable preparation inside ONE
 // candidate commit. Task iterators/results remain private to each work.
 const numericScopes=new WeakMap();
 function numericScopeCurrent(scope){const data=numericScopes.get(scope);return !!data&&!data.closed&&data.isCurrent();}
 function createNumericScope({isCurrent=()=>true}={}){
  if(typeof isCurrent!=='function')fail('numeric owner predicate');const data={closed:false,isCurrent};
  const scope=Object.freeze({close(){if(data.closed)return;data.closed=true;data.isCurrent=null;const spaces=runtimeMemos.get(scope);if(spaces){for(const memo of spaces.values()){W.Core.AmountProducts?.releaseWorkMemo?.(memo);memo.clear();}spaces.clear();}runtimeMemos.delete(scope);}});
  numericScopes.set(scope,data);return scope;
 }
 function createWork(evaluate,{isCurrent=()=>true,numericScope=null,isolated=false}={}){
  if(numericScope!==null&&!numericScopes.has(numericScope))fail('numeric owner invalid');
  const owner={numericScope,tasks:new Map(),memo:new Map(),completed:0,operations:0,maximumOperations:0,minimumOperations:1,deadline:0};let status='pending',value=null,error=null,totalOperations=0,finished=null,released=false;
  function release(){if(released)return;released=true;owner.tasks.clear();owner.memo.clear();const spaces=runtimeMemos.get(owner);if(spaces){for(const memo of spaces.values()){W.Core.AmountProducts?.releaseWorkMemo?.(memo);memo.clear();}spaces.clear();}runtimeMemos.delete(owner);evaluate=null;}
  const check=()=>{if(status==='cancelled')throw Object.assign(Error('proof work cancelled'),{code:'rank-work-cancelled'});if(error)throw error;
   let current=false;try{current=isCurrent()&&(!numericScope||numericScopeCurrent(numericScope));}catch(e){current=false;}if(!current){status='failed';value=null;error=Object.assign(Error('proof work owner changed'),{code:'rank-work-stale'});release();throw error;}};
  const work={advance({maximumOperations=256,minimumOperations=1,deadline=Infinity}={}){check();if(!Number.isSafeInteger(minimumOperations)||minimumOperations<1||minimumOperations>maximumOperations||!Number.isSafeInteger(maximumOperations)||maximumOperations<1||maximumOperations>65536||typeof deadline!=='number'||Number.isNaN(deadline))fail('proof slice budget');if(status==='done')return {done:true,operations:0};
   const previous=activeWork,previousMemo=workMemo;if(isolated)workMemo=null;owner.operations=0;owner.maximumOperations=maximumOperations;owner.minimumOperations=minimumOperations;owner.deadline=deadline;activeWork=owner;
   try{value=withWork(evaluate,owner.memo);status='done';finished={tasks:owner.tasks.size,completed:owner.completed};release();return {done:true,operations:owner.operations};}
   catch(e){if(e===suspended)return {done:false,operations:owner.operations};status='failed';value=null;error=e;release();throw e;}
   finally{totalOperations+=owner.operations;activeWork=previous;if(isolated)workMemo=previousMemo;}},diagnostics(){return {status,totalOperations,tasks:finished?.tasks??owner.tasks.size,completed:finished?.completed??(released?0:owner.completed),pending:[...owner.tasks.entries()].filter(([,j])=>!j.done).map(([key])=>key.slice(0,90)).slice(0,8)};},result(){check();return status==='done'?value:null;},cancel(){status='cancelled';value=null;finished=null;release();},runSync(){while(!work.advance({maximumOperations:65536}).done){}return work.result();}};return Object.freeze(work);
 }
 let workMemo=null;
 const runtimeMemos=new WeakMap();
 function memo(name){const owner=activeWork?.numericScope||activeWork||workMemo;if(!owner)return new Map();let spaces=runtimeMemos.get(owner);if(!spaces){spaces=new Map();runtimeMemos.set(owner,spaces);}if(!spaces.has(name))spaces.set(name,new Map());return spaces.get(name);}
 function withWork(fn,memo){if(workMemo)return fn();const previous=workMemo;workMemo=memo||activeWork?.memo||new Map();try{return fn();}finally{workMemo=previous;}}
 function cached(key,fn){if(!workMemo)return fn();if(workMemo.has(key))return workMemo.get(key);const result=Object.freeze(fn());if(workMemo.size>=2048)workMemo.delete(workMemo.keys().next().value);workMemo.set(key,result);return result;}
 // Pure fixed-point kernel certificates, with no state or formula outputs.
 // The key is the COMPLETE directed input consumed by the existing series.
 const numericCertificates=new Map(),certificateOrder=new Array(4096);
 let numericCertificateBytes=0,oldestCertificate=0;
 function numericCertificate(key,compute){
  if(!W.Core.Amount?.enabled())return compute();
  if(numericCertificates.has(key))return numericCertificates.get(key).value;
  const result=compute(); // A suspended/failed/partial job never reaches storage.
  if(typeof result.lo!=='bigint'||typeof result.hi!=='bigint'||result.lo>result.hi)fail('numeric certificate bounds');
  const value=Object.freeze({lo:result.lo,hi:result.hi}),bytes=key.length+String(value.lo).length+String(value.hi).length;
  // FIFO avoids repeatedly scanning deleted Map slots on a long hot run.
  if(bytes<=65536&&!numericCertificates.has(key)){
   while(numericCertificates.size>=certificateOrder.length||numericCertificateBytes+bytes>2097152){
    const first=certificateOrder[oldestCertificate];
    certificateOrder[oldestCertificate]=undefined;
    oldestCertificate=(oldestCertificate+1)%certificateOrder.length;
    numericCertificateBytes-=numericCertificates.get(first).bytes;numericCertificates.delete(first);
   }
   certificateOrder[(oldestCertificate+numericCertificates.size)%certificateOrder.length]=key;
   numericCertificates.set(key,{value,bytes});numericCertificateBytes+=bytes;
  }
  return value;
 }
 const contexts=new Map();
 // At this scale the integer part of log10(stock) can itself contain
 // thousands of digits. Retain the fraction needed to locate the next decade.
 // Directed binary bounds for 10^fraction. The normal log context has
 // at most 512 decimal places; a tower may need thousands just for the
 // integral part. Cache only the pure ln(10) interval at a given precision.
 const logTenBounds=new Map();
 function* logTen(bits){
   if(logTenBounds.has(bits))return logTenBounds.get(bits);
   // ln(10) = 6 atanh(1/3) + 2 atanh(1/9). Each integer division
   // loses < 1 unit per term; after the first zero power the tail is < 2.
   const unit=1n<<bits;
   let lo=0n,hi=0n;
   for(const [d,w] of [[3n,6n],[9n,2n]]){
     let v=unit/d,k=1n,sum=0n;
     while(v){
       sum+=v/k;v/=d*d;k+=2n;
       if(k%256n===1n)yield;
     }
     lo+=w*sum;hi+=w*(sum+k/2n+2n);
   }
   const bounds={lo,hi};
   if(logTenBounds.size>=4)logTenBounds.delete(logTenBounds.keys().next().value);
   logTenBounds.set(bits,bounds);
   return bounds;
 }
 function* fractionalPower(unit,decimals){
   if(!decimals)return {lo:unit,hi:unit};
   // Reduce the argument by 2^h. x < 2^(2-h); terms after the
   // truncation contribute < 2 fixed-point units including the tail.
   const length=unit.toString(2).length,h=Math.ceil(Math.sqrt(length))+3;
   const bits=BigInt(Math.ceil((length+2*h+64)/256)*256);
   const one=1n<<bits,scale=10n**BigInt(decimals.length)<<BigInt(h);
   const log=yield* logTen(bits),num=BigInt(decimals);
   const xLo=log.lo*num/scale,xHi=(log.hi*num+scale-1n)/scale;
   let lo=one,hi=one,a=one,b=one;
   const end=Math.ceil(Number(bits)/(h-2));
   for(let i=1;i<=end;i++){
     const den=BigInt(i)<<bits;
     a=a*xLo/den;b=(b*xHi+den-1n)/den;
     lo+=a;hi+=b;
     if(i%16===0)yield;
   }
   hi+=2n;
   for(let i=0;i<h;i++){
     lo=lo*lo>>bits;
     hi=(hi*hi+one-1n)>>bits;
     if(i%16===15)yield;
   }
   return {lo:unit*lo>>bits,hi:(unit*hi+one-1n)>>bits};
 }

 function context(places=80){
  if(!Number.isSafeInteger(places)||places<32||places>512)fail('precision capacity');
  return contexts.get(places)??createContext(places);
 }
 // Keep the series closures and large constants off the cache-hit path.
 function createContext(places){
  const S=10n**BigInt(places),one={lo:S,hi:S};
  const capacity=10n**8192n,negativeCapacity=-capacity;const bound=v=>{if(v>=capacity||v<=negativeCapacity)fail('interval allocation capacity');return v;};
  const fraction=(n,d=1n)=>{if(typeof n!=='bigint'||typeof d!=='bigint'||d<=0n)fail('rational interval input');const value=quotientBounds(n*S,d);return {lo:bound(value.lo),hi:bound(value.hi)};};
  const add=(a,b)=>({lo:bound(a.lo+b.lo),hi:bound(a.hi+b.hi)}),sub=(a,b)=>({lo:bound(a.lo-b.hi),hi:bound(a.hi-b.lo)});
  function mul(a,b){if(a.lo===a.hi&&b.lo===b.hi){const value=quotientBounds(a.lo*b.lo,S);return {lo:bound(value.lo),hi:bound(value.hi)};}let lo,hi;
   if(a.lo>=0n&&b.lo>=0n){lo=a.lo*b.lo;hi=a.hi*b.hi;}
   else if(a.hi<=0n&&b.hi<=0n){lo=a.hi*b.hi;hi=a.lo*b.lo;}
   else if(a.lo>=0n&&b.hi<=0n){lo=a.hi*b.lo;hi=a.lo*b.hi;}
   else if(a.hi<=0n&&b.lo>=0n){lo=a.lo*b.hi;hi=a.hi*b.lo;}
   else{const p=a.lo*b.lo,q=a.lo*b.hi,r=a.hi*b.lo,t=a.hi*b.hi;lo=p<q?p:q;if(r<lo)lo=r;if(t<lo)lo=t;hi=p>q?p:q;if(r>hi)hi=r;if(t>hi)hi=t;}
   return {lo:bound(floor(lo,S)),hi:bound(ceil(hi,S))};
  }
  function div(a,b){if(b.lo<=0n)fail('interval denominator not positive');if(a.lo===a.hi&&b.lo===b.hi){const value=quotientBounds(a.lo*S,b.lo);return {lo:bound(value.lo),hi:bound(value.hi)};}const lower=a.lo>=0n?b.hi:b.lo,upper=a.hi<=0n?b.hi:b.lo;return {lo:bound(floor(a.lo*S,lower)),hi:bound(ceil(a.hi*S,upper))};}
  // All series denominators are positive integers below 4096. Cache
  // their directed reciprocals by the exact small integer, lazily. This
  // avoids a BigInt allocation and hash lookup for every series term.
  const reciprocalConstants=Object.create(null),integerCapacity=10n**BigInt(8192-places),negativeIntegerCapacity=-integerCapacity,roundUp=S-1n;
  const closeScale=10n**BigInt(Math.ceil(places/2)),shortLimit=10n**180n;
  function reciprocalAt(index){
   return reciprocalConstants[index]||(reciprocalConstants[index]=Object.freeze(fraction(1n,BigInt(index))));
  }
  // For a nonnegative term t and integer divisor k with t*(k-1)<S,
  // multiplying by the two rounded reciprocals is exact using only a
  // short division. When S%k!=0, the lower product lies less than 1/k
  // below t/k and the upper less than 1/k above it. For t>0 they round
  // to (t-1)/k and t/k+1, including multiples of k. At t=0 the lower
  // expression still gives 0 (k>1 and BigInt division truncates).
  const divisors=[];
  function seriesDivisor(index){
   if(divisors[index])return divisors[index];
   const k=BigInt(index);
   return divisors[index]={k,up:k-1n,exact:S%k===0n};
  }
  // Fold the two positive divisions into a single division by S*k.
  // With an exact reciprocal the original nested floor/ceil compose.
  // Otherwise, for the old truncated term a=floor(product/S), (a-1)/k
  // equals (product-S)/(S*k), also at a=0 because k>=2. Similarly
  // floor(ceil(product/S)/k)+1 uses the bias S*k+S-1.
  const exponentialDivisors=[];
  function exponentialDivisor(index){
   if(exponentialDivisors[index])return exponentialDivisors[index];
   const k=BigInt(index),divisor=S*k,exact=S%k===0n;
   return exponentialDivisors[index]={divisor,exact,bias:exact?divisor-1n:divisor+roundUp};
  }
  function scale(a,n,d=1n){
   if(typeof n!=='bigint'||typeof d!=='bigint'||d<=0n)fail('rational interval input');
   if(d===1n){if(n>=integerCapacity||n<=negativeIntegerCapacity)fail('interval allocation capacity');if(a.lo===a.hi){const value=bound(a.lo*n);return {lo:value,hi:value};}return n>=0n?{lo:bound(a.lo*n),hi:bound(a.hi*n)}:{lo:bound(a.hi*n),hi:bound(a.lo*n)};}
   return mul(a,n===1n&&d<=4096n?reciprocalAt(Number(d)):fraction(n,d));
  }
  function logMantissa(n,d){
   if(!W.Core.Amount?.enabled())return task(places+'|mantissa|'+n+'/'+d,()=>logMantissaSteps(n,d));
   const y=fraction(n-d,n+d),yy=mul(y,y),key=places+'|mantissa-interval|'+y.lo+'/'+y.hi;
   if(y.lo<0n||yy.hi>=S)fail('log normalization');
   return numericCertificate(key,()=>task(key,()=>logMantissaSteps(n,d,{y,yy})));
  }
  function* logMantissaSteps(n,d,prepared=null){
   const y=prepared?prepared.y:fraction(n-d,n+d),yy=prepared?prepared.yy:mul(y,y);if(y.lo<0n||yy.hi>=S)fail('log normalization');let term=y,sum=fraction(0n),tail;
   // One cooperative resume performs at most four unchanged series terms.
   // Integer operations, rounding, termination and precision are identical.
   const batch=W.Core.Amount?.enabled()?4:1;
   if(batch>1){
    // yy.hi<S and y.lo>=0 imply 0<=term<=S throughout. Each positive
    // reciprocal is <=S; at most1088 sums are <=1088*S (<10^516).
    // All intermediate results therefore satisfy the original10^8192 bound.
    // These are the SAME positive-interval floors/ceils, without per-term
    // wrapper allocation or repeated sign/capacity classification.
    let termLo=y.lo,termHi=y.hi,sumLo=0n,sumHi=0n;
    for(let j=0;j<places*2+64;j++){
     if(j===0){sumLo+=termLo;sumHi+=termHi;}
     else {
      // 1<=n/d<=2 gives y<=1/3 before rounding and yy.hi<=S/4.
      // termHi<=S/4^j+2, so 2*j*termHi<S for 1<=j<1088.
      const {k,exact,up}=seriesDivisor(2*j+1);
      if(exact){sumLo+=termLo/k;sumHi+=(termHi+up)/k;}
      else {sumLo+=(termLo-1n)/k;sumHi+=termHi/k+1n;}
     }
     termLo=termLo*yy.lo/S;termHi=(termHi*yy.hi+roundUp)/S;
     if(termHi<=4n){tail=div(scale({lo:termLo,hi:termHi},1n,BigInt(2*j+3)),sub(one,yy));return {lo:2n*sumLo,hi:2n*(sumHi+tail.hi)};}
     if((j+1)%batch===0)yield;
    }fail('log series operation capacity');
   }
   for(let j=0;j<places*2+64;j++){
    sum=add(sum,scale(term,1n,BigInt(2*j+1)));term=mul(term,yy);
    if(term.hi<=4n){tail=div(scale(term,1n,BigInt(2*j+3)),sub(one,yy));return {lo:2n*sum.lo,hi:2n*(sum.hi+tail.hi)};}
    if((j+1)%batch===0)yield;
   }fail('log series operation capacity');
  }

  let lnTwoConstant=null,lnTenConstant=null;
  function logTwo(){if(lnTwoConstant)return lnTwoConstant;const result=logMantissa(2n,1n);lnTwoConstant=Object.freeze(result);return result;}
  function logFraction(n,d){if(d===1n&&n===2n&&lnTwoConstant)return lnTwoConstant;if(d===1n&&n===10n&&lnTenConstant)return lnTenConstant;const result=task(places+'|ln|'+n+'/'+d,()=>logFractionBody(n,d));if(d===1n&&n===10n)lnTenConstant=Object.freeze(result);return result;}
  function* logFractionBody(n,d){
   if(n<=0n||d<=0n)fail('log input not positive');
   // For x>0, 1-1/x <= ln(x) <= x-1. Within half the
   // current decimal precision of1 this enclosure is already <=two ulps wide.
   // Preserve the full signed offset without reducing precision or subtracting
   // two unrelated mantissa certificates. Legacy arithmetic is unchanged.
   const delta=n-d;
   if(W.Core.Amount?.enabled()&&abs(delta)*closeScale<d)return {lo:bound(floor(delta*S,n)),hi:bound(ceil(delta*S,d))};
   let e=bitLength(n)-bitLength(d);
   if(e>=0?n<(d<<BigInt(e)):(n<<BigInt(-e))<d)e--;
   if(e>=0)d<<=BigInt(e);else n<<=BigInt(-e);
   const mantissa=yield ()=>logMantissa(n,d),ln2=yield ()=>logTwo();return add(mantissa,scale(ln2,BigInt(e)));
  }
  const ln=a=>numericCertificate(places+'|ln-interval|'+a.lo+'/'+a.hi,()=>task(places+'|ln-interval|'+a.lo+'/'+a.hi,function*(){if(a.lo<=0n)fail('log interval not positive');const lo=yield ()=>logFraction(a.lo,S),hi=yield ()=>logFraction(a.hi,S);return {lo:lo.lo,hi:hi.hi};}));
  function expPoint(x){
   if(typeof x==='bigint'&&x>=0n&&W.Core.Amount?.enabled()){
    if(x>2048n*S)fail('exponential magnitude capacity');
    // fraction(x,8192*S) is exactly x/8192 in scaled integer units.
    // The reduced interval is the complete input to the series and squarings.
    const head=x>>13n,reduced={lo:head,hi:x&8191n?head+1n:head};
    const key=places+'|exp-reduced|'+reduced.lo+(reduced.lo===reduced.hi?'!':'+');
    return numericCertificate(key,()=>task(key,()=>expPointBody(x,reduced)));
   }
   const key=places+'|exp|'+x;return numericCertificate(key,()=>task(key,()=>expPointBody(x)));
  }
  function* expPointBody(x,reduced=null){
   if(x<0n){const value=yield ()=>expPoint(-x);return div(one,value);}if(x>2048n*S)fail('exponential magnitude capacity');
   const y=reduced||fraction(x,8192n*S);let term=one,sum=one,answer;
   if(W.Core.Amount?.enabled()){
    // y.hi<=S/4. The upper rounded reciprocal is <=S, so the
    // pre-division term hi<=S/4^n+2, hence (n-1)*hi<S throughout
    // n<=1600. A zero y.hi ends the loop at the exact divisor 1.
    let termLo=S,termHi=S,sumLo=S,sumHi=S;
    for(let n=1;n<places*3+64;n++){
     if(n===1){termLo=y.lo;termHi=y.hi;}
     else {
      const {divisor,exact,bias}=exponentialDivisor(n);
      const product=termLo*y.lo;
      termLo=(exact?product:product-S)/divisor;
      termHi=(termHi*y.hi+bias)/divisor;
     }
     sumLo+=termLo;sumHi+=termHi;
     if(termHi<=4n){
      const nextReciprocal=reciprocalAt(n+1);
      const nextHi=(((termHi*y.hi+roundUp)/S)*nextReciprocal.hi+roundUp)/S;
      answer={lo:sumLo,hi:sumHi+2n*nextHi};break;
     }
     // As in logMantissaSteps, resume after at most four original terms.
     if(n%4===0)yield;
    }
   }else for(let n=1;n<places*3+64;n++){
    term=scale(mul(term,y),1n,BigInt(n));sum=add(sum,term);
    if(term.hi<=4n){const next=scale(mul(term,y),1n,BigInt(n+1));answer={lo:sum.lo,hi:sum.hi+2n*next.hi};break;}
    yield;
   }
   if(!answer)fail('exp series operation capacity');
   if(reduced){
    // Positive interval squaring: retain both directed roundings and bounds
    // at each original step, without allocating intermediate intervals.
    let {lo,hi}=answer;
    for(let j=1;j<=13;j++){
     lo=bound(lo*lo/S);hi=bound((hi*hi+roundUp)/S);
     if(j%4===0)yield;
    }
    return {lo,hi};
   }
   for(let j=0;j<13;j++){answer=mul(answer,answer);yield;}return answer;
  }
  const exp=a=>{
   const key=places+'|exp-interval|'+a.lo+'/'+a.hi;
   return numericCertificate(key,()=>task(key,function*(){
    // A positive series computes each endpoint independently. The upper
    // terms are monotone in y.hi, so the larger argument stops no earlier.
    // When the smaller one would stop, its lower term is <=4. The next
    // multiplier is <=1/4 and the divisor >=2, hence the next lower term
    // and all later ones are exactly zero. Pairing preserves BOTH original
    // integers through all 13 squarings, even with different stop indices.
    if(typeof a.lo==='bigint'&&typeof a.hi==='bigint'&&a.lo<a.hi&&
       (a.lo>=0n||a.hi<=0n)&&W.Core.Amount?.enabled()){
     const inverse=a.hi<=0n,x=inverse?-a.hi:a.lo,z=inverse?-a.lo:a.hi;
     if(z<=2048n*S&&(x>>13n)!==(z>>13n)){
      const result=yield* expPointBody(x,{lo:x>>13n,hi:(z+8191n)>>13n});
      return inverse?div(one,result):result;
     }
    }
    const lo=yield ()=>expPoint(a.lo),hi=yield ()=>expPoint(a.hi);
    return {lo:lo.lo,hi:hi.hi};
   }));
  };
  function* isqrt(n){if(n<0n)fail('negative square root');if(n<2n)return n;let x=1n<<BigInt(Math.ceil(bitLength(n)/2));for(;;){const y=(x+n/x)/2n;if(y>=x)return x;x=y;yield;}}
  const sqrt=a=>numericCertificate(places+'|sqrt|'+a.lo+'/'+a.hi,()=>task(places+'|sqrt|'+a.lo+'/'+a.hi,function*(){if(a.lo<0n)fail('negative square root');const lo=yield* isqrt(a.lo*S),v=a.hi*S,hi=yield* isqrt(v);return {lo,hi:hi*hi===v?hi:hi+1n};}));
  const number=x=>{const q=binaryFraction(x);return fraction(q.n,q.d);};
  const round=a=>{
   if(typeof a.lo==='bigint'&&typeof a.hi==='bigint'){
    const value=roundedCell(a.lo,a.hi,S,scaleBits);
    if(value!==null)return value;
   }
   const lo=roundFraction(a.lo,S),hi=roundFraction(a.hi,S);if(!Object.is(lo,hi))throw Object.assign(Error('rounding boundary unresolved'),{code:'rank-cost-unresolved',places,interval:{lo:String(a.lo),hi:String(a.hi),scale:String(S)},rounded:{lo:String(lo),hi:String(hi)}});return lo;};
  const roundOpen=a=>{if(!a.openLo&&!a.openHi)return round(a);const lo=a.openLo?interiorRound(a.lo,S,1):roundFraction(a.lo,S),hi=a.openHi?interiorRound(a.hi,S,-1):roundFraction(a.hi,S);if(!Object.is(lo,hi))return round(a);return lo;};
  const roundLayerOneExponent=a=>a.lo>=9000000000000000n*S||a.hi<=-9000000000000000n*S?null:roundOpen(a);
  const roundScalarComponent=a=>a.lo>0n&&a.hi*100000000000000000n<S||a.hi<0n&&-a.lo*100000000000000000n<S?null:roundLayerOneExponent(a);
  // Terminal log10 rounding only. Reduce x to 2^e * (k/128) * z
  // with 1 <= z <= 129/128. The small table contains ordinary certified
  // logFraction results, never a rounded display coordinate or state.
  const anchors=[],coefficientLimit=10n**128n,scaleBits=S.toString(2).length;
  function shortLog10Round(a){
   if(places!==32||!W.Core.Amount?.enabled()||a.lo<1000000000000000n*S||
      a.hi<a.lo||a.hi>shortLimit||a.hi-a.lo>a.lo/1000000000000000000n)return null;
   let e=BigInt(bitLength(a.lo)-scaleBits);
   if(a.lo<(S<<e))e--;
   const unit=S<<e,k=(a.lo<<7n)/unit,base=unit*k;
   const l=a.lo<<7n,h=a.hi<<7n;
   if((h-base)*128n>base)return null;
   const enclosure=reducedLog(l,h,base,k,e,7);
   const decimal=div(enclosure,logFraction(10n,1n));
   const value=roundedCell(decimal.lo,decimal.hi,S,scaleBits);
   if(value!==null)return value;
   const left=roundFraction(decimal.lo,S),right=roundFraction(decimal.hi,S);
   return left===right?left:null;
  }
  // Only the initial 32-place formula pass uses this enclosure. Exact
  // ledger proofs and all later refinements keep their original intervals.
  function coefficientLog(n){
   if(places!==32||typeof n!=='bigint'||n<1n||n>=coefficientLimit||!W.Core.Amount?.enabled())return null;
   const e=BigInt(bitLength(n)-1),l=n<<7n,k=l>>e;
   return reducedLog(l,l,k<<e,k,e,13);
  }
  // The decimal coefficient and exponent are known exactly. A cold
  // anchor must still yield in the normal logFraction generator.
  function directWordLog(raw){
   if(places!==32||!W.Core.Amount?.enabled()||raw.length>143||
      !/^-?[1-9]\d{0,127}e-?\d{1,12}$/.test(raw))return null;
   const at=raw.indexOf('e'),negative=raw[0]==='-';
   const digits=raw.slice(negative?1:0,at),power=BigInt(raw.slice(at+1));
   if(/^10*$/.test(digits)){
    const x=(power+BigInt(digits.length-1))*S;
    return {log:{lo:x,hi:x},negative};
   }
   if(!lnTenConstant||!lnTwoConstant)return null;
   const n=BigInt(digits),e=BigInt(bitLength(n)-1),l=n<<7n,k=l>>e;
   if(!anchors[Number(k-128n)])return null;
   const ln=reducedLog(l,l,k<<e,k,e,13),shift=power*S;
   // ln is positive. Use the same two outward divisions as div(ln,ln10).
   return {log:{lo:shift+ln.lo*S/lnTenConstant.hi,
    hi:shift+(ln.hi*S+lnTenConstant.lo-1n)/lnTenConstant.lo},negative};
  }
  const binaryOffsets=[];
  function reducedLog(l,h,base,k,e,last){
   const index=Number(k-128n);
   const anchor=anchors[index]||(anchors[index]=Object.freeze({...logFraction(k,128n)}));
   const binary=e>=0n&&e<426n&&places===32?
    (binaryOffsets[Number(e)]||(binaryOffsets[Number(e)]=scale(logTwo(),e))):scale(logTwo(),e);
   const offset=add(anchor,binary);
   // log(z)=2*atanh(y), 0<=y=(z-1)/(z+1)<=1/257.
   // Four terms leave < y^9, seven leave < y^15. Round both endpoints outward.
   const lowProduct=(l-base)*S,lowSum=l+base;
   let lo=lowProduct/lowSum,hi;
   if(l===h)hi=lo*lowSum===lowProduct?lo:lo+1n;
   else{const highSum=h+base;hi=((h-base)*S+highSum-1n)/highSum;}
   const ll=lo*lo/S,hh=(hi*hi+roundUp)/S;
   let lower=lo,upper=hi;
   for(let j=3;j<=last;j+=2){
    const {k:divisor,up}=seriesDivisor(j);
    lo=lo*ll/S;hi=(hi*hh+roundUp)/S;
    lower+=lo/divisor;upper+=(hi+up)/divisor;
    // ceil(1 * hh / S) stays 1 for 0 < hh <= S. All remaining
    // upper quotients are exactly one and the lower terms stay zero.
    if(lo===0n&&hi===1n&&hh>0n&&hh<=S){upper+=BigInt((last-j)/2);break;}
   }
   return add(offset,{lo:2n*lower,hi:2n*upper+(hi*hh+roundUp)/S});
  }
  const result=Object.freeze({scale:S,places,shortLog10Round,coefficientLog,directWordLog,fraction,number,add,sub,mul,div,times:scale,ln,logFraction,exp,sqrt,round,roundOpen,roundLayerOneExponent,roundScalarComponent,log10:a=>div(ln(a),logFraction(10n,1n)),pow10:a=>exp(mul(a,logFraction(10n,1n))),power:(a,n,d=1n)=>exp(scale(ln(a),n,d))});contexts.set(places,result);return result;
 }
 function certify(op,x){if(typeof x!=='number'||!Number.isFinite(x)||op==='log10'&&x<=0)fail('transcendental input');if(op==='pow10'&&x>309)return Infinity;if(op==='pow10'&&x< -325)return 0;
  for(const p of [80,160,320,512]){const c=context(p);try{return c.round(c[op](c.number(x)));}catch(e){if(e.code!=='rank-cost-unresolved')throw e;}}fail('binary64 rounding not certified');
 }
 W.Core.CertifiedRankMath=Object.freeze({fractionalPower,progressVersion:()=>progressVersion,memo,withWork,task,tryDirect,createNumericScope,createWork,isWorkActive:()=>activeWork!==null,hasMemoScope:()=>!!(activeWork||workMemo),isSuspension:e=>e===suspended,context,binaryFraction,roundFraction,log10Number:x=>certify('log10',x),pow10Number:x=>certify('pow10',x)});
}(window.WIS));
