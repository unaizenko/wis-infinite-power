(function defineAmountProducts(W){
 'use strict';
 // A shorter directed enclosure may certify the same scalar/sign result.
 // Ambiguous bounds refine through the unchanged80..512 ladder; stored
 // tail coefficients keep their separate80-place minimum and policy.
 // Exact monomials of already-confirmed atoms. Pages contain numeric data only:
 // rational coefficient * 10^exponent * product(atom^integer multiplicity).
 const L=W.Core.SignedLedger,B=W.Core.BigNum,Q=W.Core.RankBudget.Q,C=W.Core.CertifiedRankMath,PREFIX='@product:1:';
 const fail=(m,code='amount-invalid')=>{throw Object.assign(Error(m),{code});},abs=n=>n<0n?-n:n;
 const isProduct=v=>typeof v==='string'&&/^-?@product:/.test(v),hasProduct=v=>!!(wordKinds(v)&1);
 // Stamp all private cache slots onto newly owned objects before freezing.
 // The base constructor returns the supplied object, preserving prototypes,
 // own descriptors and serialization. Frozen owners may update existing slots;
 // external objects are never stamped and cannot forge a brand by reflection.
 // Keep native private-name tests on engines that support them. Older parsers
 // and CSP-restricted pages keep only the owner identity in a weak set.
 function ownerIdentity(compileTest){
  try {
   const test=compileTest();
   return {has:value=>value!==null&&(typeof value==='object'||typeof value==='function')&&test(value),owners:null};
  } catch (error) {
   if(!(error instanceof SyntaxError || error instanceof EvalError))throw error;
   const owners=new WeakSet();
   return {has:value=>owners.has(value),owners};
  }
 }
 class CanonicalRow extends class {constructor(value){return value;}} {
  static identity=ownerIdentity(()=>eval("value => #brand in value"));
  static has=CanonicalRow.identity.has;
  #brand=CanonicalRow.identity.owners?.add(this);
  #rowKeys;#packedRows;#coefficientKeys;#rowProjections;#rowLogCertificates;#roughRows;#negativeRows;
  static rowKeys=Object.freeze({has:value=>CanonicalRow.has(value)&&value.#rowKeys!==undefined,get:value=>CanonicalRow.has(value)?value.#rowKeys:undefined,set:(value,entry)=>{if(CanonicalRow.has(value))value.#rowKeys=entry;}});
  static packedRows=Object.freeze({has:value=>CanonicalRow.has(value)&&value.#packedRows!==undefined,get:value=>CanonicalRow.has(value)?value.#packedRows:undefined,set:(value,entry)=>{if(CanonicalRow.has(value))value.#packedRows=entry;}});
  static coefficientKeys=Object.freeze({has:value=>CanonicalRow.has(value)&&value.#coefficientKeys!==undefined,get:value=>CanonicalRow.has(value)?value.#coefficientKeys:undefined,set:(value,entry)=>{if(CanonicalRow.has(value))value.#coefficientKeys=entry;}});
  static rowProjections=Object.freeze({has:value=>CanonicalRow.has(value)&&value.#rowProjections!==undefined,get:value=>CanonicalRow.has(value)?value.#rowProjections:undefined,set:(value,entry)=>{if(CanonicalRow.has(value))value.#rowProjections=entry;}});
  static rowLogCertificates=Object.freeze({has:value=>CanonicalRow.has(value)&&value.#rowLogCertificates!==undefined,get:value=>CanonicalRow.has(value)?value.#rowLogCertificates:undefined,set:(value,entry)=>{if(CanonicalRow.has(value))value.#rowLogCertificates=entry;}});
  static roughRows=Object.freeze({has:value=>CanonicalRow.has(value)&&value.#roughRows!==undefined,get:value=>CanonicalRow.has(value)?value.#roughRows:undefined,set:(value,entry)=>{if(CanonicalRow.has(value))value.#roughRows=entry;}});
  static negativeRows=Object.freeze({has:value=>CanonicalRow.has(value)&&value.#negativeRows!==undefined,get:value=>CanonicalRow.has(value)?value.#negativeRows:undefined,set:(value,entry)=>{if(CanonicalRow.has(value))value.#negativeRows=entry;}});
 }
 class CanonicalFactors extends class {constructor(value){return value;}} {
  static identity=ownerIdentity(()=>eval("value => #brand in value"));
  static has=CanonicalFactors.identity.has;
  #brand=CanonicalFactors.identity.owners?.add(this);
  #factorKeys;#roughFactors;
  static factorKeys=Object.freeze({has:value=>CanonicalFactors.has(value)&&value.#factorKeys!==undefined,get:value=>CanonicalFactors.has(value)?value.#factorKeys:undefined,set:(value,entry)=>{if(CanonicalFactors.has(value))value.#factorKeys=entry;}});
  static roughFactors=Object.freeze({has:value=>CanonicalFactors.has(value)&&value.#roughFactors!==undefined,get:value=>CanonicalFactors.has(value)?value.#roughFactors:undefined,set:(value,entry)=>{if(CanonicalFactors.has(value))value.#roughFactors=entry;}});
 }
 class FinalizedRows extends class {constructor(value){return value;}} {
  static identity=ownerIdentity(()=>eval("value => #brand in value"));
  static has=FinalizedRows.identity.has;
  #brand=FinalizedRows.identity.owners?.add(this);
  #preparedWords;#rowKinds;#rowSigns;#extendedRows;#range;#rational;
  static range(rows){return rows.#range||(rows.#range={rows,bounds:positiveRowRange(rows)});}
  static rational(rows){return rows.#rational;}
  static saveRational(rows,range){rows.#rational=range;}
  static preparedWords=Object.freeze({has:value=>FinalizedRows.has(value)&&value.#preparedWords!==undefined,get:value=>FinalizedRows.has(value)?value.#preparedWords:undefined,set:(value,entry)=>{if(FinalizedRows.has(value))value.#preparedWords=entry;}});
  static rowKinds=Object.freeze({has:value=>FinalizedRows.has(value)&&value.#rowKinds!==undefined,get:value=>FinalizedRows.has(value)?value.#rowKinds:undefined,set:(value,entry)=>{if(FinalizedRows.has(value))value.#rowKinds=entry;}});
  static rowSigns=Object.freeze({has:value=>FinalizedRows.has(value)&&value.#rowSigns!==undefined,get:value=>FinalizedRows.has(value)?value.#rowSigns:undefined,set:(value,entry)=>{if(FinalizedRows.has(value))value.#rowSigns=entry;}});
  static extendedRows=Object.freeze({has:value=>FinalizedRows.has(value)&&value.#extendedRows!==undefined,get:value=>FinalizedRows.has(value)?value.#extendedRows:undefined,set:(value,entry)=>{if(FinalizedRows.has(value))value.#extendedRows=entry;}});
 }
 // Only internal dense words and copies made from them get private slots.
 // An editable copy is an alias, never an authority: preparedInput still
 // compares its current contents against the canonical frozen words.
 class PreparedWords extends class {constructor(value){return value;}} {
  static identity=ownerIdentity(()=>eval("value => #brand in value"));
  static has=PreparedWords.identity.has;
  #brand=PreparedWords.identity.owners?.add(this);
  #entry;#encoded;#range;
  constructor(array,rows,words=array){super(array);this.#entry={rows,words};}
  static entry(value){return PreparedWords.has(value)?value.#entry:externalAliases.get(value);}
  static encoded(value){return PreparedWords.has(value)?value.#encoded:externalKeys.get(value);}
  static remember(value,key){
   if(PreparedWords.has(value))value.#encoded=key;
   else externalKeys.set(value,key);
  }
  static range(value){return PreparedWords.has(value)?value.#range:externalRanges.get(value);}
  static saveRange(value,range){
   if(PreparedWords.has(value))value.#range=range;
   else externalRanges.set(value,range);
  }
 }
 const { rowKeys,packedRows,coefficientKeys,rowProjections,rowLogCertificates,roughRows,negativeRows }=CanonicalRow,{ factorKeys,roughFactors }=CanonicalFactors,{ preparedWords,rowKinds,rowSigns,extendedRows }=FinalizedRows;
 const emptyFactors=new CanonicalFactors(new Map());
 // The four hot literal tables used to delete/reinsert on every read.
 // Track recency independently of Map order so a hit is allocation-free,
 // and a miss need not scan the slots left by thousands of previous reads.
 function createLiteralCache(capacity=4096,evict=null,total=2097152,each=65536){
  if(!Number.isSafeInteger(capacity)||capacity<1||capacity>4096)fail('Invalid literal cache capacity');
  const entries=new Map();
  let first=null,last=null,characters=0;
  function unlink(entry){
   if(entry.prev)entry.prev.next=entry.next;else first=entry.next;
   if(entry.next)entry.next.prev=entry.prev;else last=entry.prev;
  }
  function append(entry){
   entry.prev=last;entry.next=null;
   if(last)last.next=entry;else first=entry;
   last=entry;
  }
  return Object.freeze({
   get size(){return entries.size;},
   get characters(){return characters;},
   has:key=>entries.has(key),
   get(key){
    const entry=entries.get(key);if(!entry)return undefined;
    if(entry!==last){unlink(entry);append(entry);}
    return entry.value;
   },
   set(key,value,size){
    if(!Number.isSafeInteger(size)||size<0||size>each||entries.has(key))return;
    while(entries.size>=capacity||characters+size>total){
     const old=first;
     unlink(old);entries.delete(old.key);characters-=old.size;
     if(evict)evict(old.key,old.value,old.size);
    }
    const entry={key,value,size,prev:null,next:null};
    entries.set(key,entry);characters+=size;append(entry);
   }
  });
 }
 const compactCache=W.Core.smallNumericCaches;
 const externalRanges=new WeakMap(),externalAliases=new WeakMap(),externalKeys=new WeakMap(),tokenCache=new Map(),atomCache=compactCache?createLiteralCache(1024,null,524288):createLiteralCache();let tokenBytes=0;
 // Repeated rational factors in an inverse solve use the same exact BigInts.
 // Cache only a bounded set of large, strictly positive operand pairs.
 const divisors=new Map();
 function gcd(a,b){
  if(b===1n)return 1n;
  a=abs(a);
  if(a===b)return a||1n;
  if(a===1n)return 1n;
  // Congruent numerators share a proof. Only the bounded remainder
  // and denominator survive here, never the original large numerator.
  const cache=b>0xffffffffn&&(b>>16384n)===0n;
  if(cache&&a>b)a%=b;
  if(!a)return b||1n;
  const left=a,right=b;
  if(cache){
   const hit=divisors.get(left);
   if(hit&&hit.right===right)return hit.value;
  }
  while(b){const t=a%b;a=b;b=t;}
  if(cache){
   if(divisors.size>=1024&&!divisors.has(left))divisors.delete(divisors.keys().next().value);
   divisors.set(left,{right,value:a});
  }
  return a||1n;
 }
 const digitBounds=new Map();
 const digitBound=limit=>{
  let bound=digitBounds.get(limit);
  if(bound===undefined){bound=10n**BigInt(limit);digitBounds.set(limit,bound);}
  return bound;
 };
 const digits=(n,limit=2048)=>{
  if(abs(n)>=digitBound(limit))fail('Quantity product digit capacity','amount-unresolved');
  return n;
 };
 // Decimal's negative layer coordinate encodes the reciprocal of the same
 // positive tower. Match the canonical words exactly, before logarithm proofs.
 function cancelReciprocalTowers(factors){
  for(const [tiny,count] of factors){
   const match=/^(e{2,}|\(e\^\d+\))-(\d+(?:\.\d+)?)$/.exec(tiny);
   if(!match)continue;
   const large=match[1]+match[2],other=factors.get(large);
   if(!other || (other>0n)!==(count>0n))continue;
   if(String(B.BN(tiny))!==tiny || String(B.BN(large))!==large)continue;
   const paired=abs(count)<abs(other)?count:other;
   if(count===paired)factors.delete(tiny);else factors.set(tiny,count-paired);
   if(other===paired)factors.delete(large);else factors.set(large,other-paired);
  }
 }
 function canonical(row,splitWide=false){if(CanonicalRow.has(row))return row;const {n,d}=row;if(d<=0n)fail('Quantity product denominator');const g=gcd(n,d);
  return canonicalReduced(row,n/g,d/g,splitWide);
 }
 function canonicalReduced(row,n,d,splitWide){
  let e=row.e;
  const denominatorZeros=L.integerTrailingZeros(d);
  if(denominatorZeros){d/=10n**denominatorZeros;e-=denominatorZeros;}
  let twos=0,fives=0;while(d%2n===0n){d/=2n;twos++;}while(d%5n===0n){d/=5n;fives++;}const shift=Math.max(twos,fives);if(shift){n*=2n**BigInt(shift-twos)*5n**BigInt(shift-fives);e-=BigInt(shift);}
  const numeratorZeros=L.integerTrailingZeros(n);
  if(numeratorZeros){n/=10n**numeratorZeros;e+=numeratorZeros;}
  digits(d);digits(e,4096);let f=row.f;
  // These maps never escape the private canonical row decoder. Arithmetic
  // that changes factors first creates another map; scalar work borrows them.
  if(!CanonicalFactors.has(f)){
   f=f.size?new Map([...f].filter(([,v])=>v!==0n).sort(([a],[b])=>a<b?-1:a>b?1:0)):emptyFactors;
   if(f.size>128)fail('Quantity product factor capacity','amount-unresolved');
   for(const count of f.values())digits(count);
   if(f.size>1)cancelReciprocalTowers(f);
   if(f.size)new CanonicalFactors(f);else f=emptyFactors;
  }
  // Multiplication and the exact base-ten shift above can widen a numerator.
  // Keep each persisted row within its limit while retaining every digit.
  if(splitWide&&abs(n)>=coefficientLimit){
   digits(n,8192);
   return splitDecimalCoefficient(n,e,d,f);
  }
  digits(n);
  return Object.freeze(new CanonicalRow({n,d,e,f}));
 }
 // Private canonical negation preserves denominator/exponent/factor ordering.
 function negateRow(row){if(negativeRows.has(row))return negativeRows.get(row);const value=Object.freeze(new CanonicalRow({...row,n:-row.n}));negativeRows.set(row,value);negativeRows.set(value,row);return value;}
 // Success is a property of the complete literal, independent of its
 // coefficient or multiplicity. Never cache failures, pages or balances here.
 const positiveLiterals=createLiteralCache(512,null,65536,256);
 function positiveFactor(text){
  if(typeof text!=='string'||text.length>8192)return false;
  if(positiveLiterals.get(text))return true;
  if(!B.isNumericText(text)||!B.parseFinite(text)||B.lte(text,0))return false;
  positiveLiterals.set(text,true,text.length);
  return true;
 }
 function token(raw){if(tokenCache.has(raw))return tokenCache.get(raw);if(typeof raw!=='string'||raw.length>1048576)fail('Quantity product page capacity','amount-unresolved');const m=/^(-?)(@product:.*?)(?:\*([1-9]\d*))?$/.exec(raw);if(!m||!m[2].startsWith(PREFIX)||m[3]?.length>2048)fail('Quantity product page version/format');let v;try{v=JSON.parse(m[2].slice(PREFIX.length));}catch(e){fail('Quantity product JSON');}
  if(!v||Array.isArray(v)||Object.keys(v).sort().join(',')!=='d,e,f,n'||typeof v.n!=='string'||! /^-?(0|[1-9]\d*)$/.test(v.n)||typeof v.d!=='string'||! /^[1-9]\d*$/.test(v.d)||typeof v.e!=='string'||! /^-?(0|[1-9]\d*)$/.test(v.e)||!Array.isArray(v.f)||v.f.length>128)fail('Quantity product shape');
  if(v.n.length>2049||v.d.length>2048||v.e.length>4097)fail('Quantity product input capacity','amount-unresolved');const f=new Map();
  for(const pair of v.f){if(!Array.isArray(pair)||pair.length!==2||!positiveFactor(pair[0])||typeof pair[1]!=='string'||! /^-?[1-9]\d*$/.test(pair[1])||pair[1].length>2049)fail('Quantity product factor');const count=BigInt(pair[1]);digits(count);f.set(pair[0],(f.get(pair[0])||0n)+count);}
  const result=canonical({n:BigInt(v.n)*(m[1]?-1n:1n)*BigInt(m[3]||1),d:BigInt(v.d),e:BigInt(v.e),f});if(raw.length<=65536){while(tokenCache.size>=1024||tokenBytes+raw.length>1048576){const first=tokenCache.keys().next().value;tokenBytes-=first.length;tokenCache.delete(first);}tokenCache.set(raw,result);tokenBytes+=raw.length;}return result;
 }
 function atom(text){
  const hit=atomCache.get(text);if(hit)return hit;
  const value=parseAtom(text),bytes=text.length+String(value.n).length+String(value.d).length+String(value.e).length+[...value.f].reduce((n,[k,v])=>n+k.length+String(v).length,0);
  atomCache.set(text,value,bytes);return value;
 }
 function parseAtom(text){const m=/^(-?)(\d+)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(text);if(m){if(m[2].length+(m[3]?.length||0)>2048||String(m[4]||0).length>4097)fail('Quantity decimal product capacity','amount-unresolved');return canonical({n:BigInt(m[1]+m[2]+(m[3]||'')),d:1n,e:BigInt(m[4]||0)-BigInt((m[3]||'').length),f:new Map()});}
  if(!B.isNumericText(text)||!B.parseFinite(text))fail('Quantity product numeric atom');const normalized=[...L.expand(L.safeNormalize([text]))];if(normalized.length!==1)fail('Quantity product atom normalization');const word=normalized[0],match=/^(.*?)(?:\*([1-9]\d*))?$/.exec(word);if(/^-?\d+(?:\.\d*)?(?:e[+-]?\d+)?$/i.test(match[1])){const v=atom(match[1]),count=BigInt(match[2]||1);return count===1n?v:canonical({...v,n:v.n*count});}
  const negative=match[1].startsWith('-'),factor=negative?match[1].slice(1):match[1];return canonical({n:(negative?-1n:1n)*BigInt(match[2]||1),d:1n,e:0n,f:new Map([[factor,1n]])});
 }
 const ratioRowCache=compactCache?createLiteralCache(1024,evictRatio,524288):
   W.Core.foregroundNumericCaches?createLiteralCache(2048,evictRatio,1048576):createLiteralCache(4096,evictRatio);
 // Repeated detached save validation scans can exceed the short LRU.
 // Keep only its expensive scalar evictions in a second, bounded pool.
 // Exact raw text is the key. Never retain an enclosing save string,
 // a prepared alias, a rank-session object or a payment decision.
 const coldRatios=new Map();
 let coldCharacters=0;
 function evictRatio(key,rows,characters){
  if(key.length<256||rows.length!==1||rows[0].f.size)return;
  const entry={rows,characters};
  while(coldRatios.size>=8192||coldCharacters+entry.characters>8388608||
        (compactCache||W.Core.foregroundNumericCaches)&&(coldRatios.size>=512||coldCharacters+entry.characters>524288)){
   const first=coldRatios.keys().next().value;
   coldCharacters-=coldRatios.get(first).characters;coldRatios.delete(first);
  }
  coldRatios.set(key.split('').join(''),entry);coldCharacters+=entry.characters;
 }
 // Decode the exact one-factor wire form emitted by packRow. In this
 // grammar a power-of-ten denominator is precisely a negative decimal
 // shift. A numerator without trailing zeroes already has the final
 // canonical scale, even when its GCD with the denominator is >1.
 // Noncanonical, integral, repeated and wide forms still use the full
 // rational decoder (including all of its version and capacity checks).
 function shiftedTowerRow(text){
  if(typeof text!=='string'||text.length>180)return null;
  const m=/^(-?)@ratio:1:\{"terms":\["(ee(-?[2-9]\d\.\d{1,17}))(?:\*([1-9]\d{0,47}))?"\],"denominator":"1(0{1,48})"\}$/.exec(text);
  if(!m||m[4]==='1'||m[4]?.endsWith('0')||String(Number(m[3]))!==m[3])return null;
  const f=new CanonicalFactors(new Map([[m[2],1n]]));
  const row=Object.freeze(new CanonicalRow({n:BigInt(m[1]+(m[4]||'1')),d:1n,e:-BigInt(m[5].length),f}));
  // The strict single-factor grammar has no escaped characters. Its
  // canonical spelling is exactly the literal just decoded by this path.
  factorKeys.set(f,'[["'+m[2]+'","1"]]');
  packedRows.set(row,text);
  wireAgreement.set(row,true);
  // A positive, canonical fractional magnitude here is in (20,100).
  // Decimal keeps layer two and the original magnitude. Use the very
  // same decimal digits as towerCoordinate, never a rounded m*1e12.
  if(m[3][0]!=='-')towerCoordinates.set(row,{row,word:m[2],
    bin:BigInt(m[3].slice(0,2)+m[3].slice(3,15).padEnd(12,'0'))});
  return row;
 }
 function ratioRows(text){
  if(W.Core.Amount?.enabled()){
   const entry=ratioRowCache.get(text);
   if(entry)return entry;
   const cold=coldRatios.get(text);
   if(cold)return cold.rows;
   const single=shiftedTowerRow(text);
   if(single){
    const one=Object.freeze([single]);
    // A load owns its prepared rows. Do not fill the rolling literal
    // table with historical coordinates that may be archived immediately.
    if(!W.Core.State?.loadNormalizationId?.())ratioRowCache.set(text,one,text.length*2);
    return one;
   }
  }
  let r;
  if(W.Core.AmountLedger?.ratioValue)r=W.Core.AmountLedger.ratioValue(text);
  else {const m=/^(-?)(.*?)(?:\*([1-9]\d*))?$/.exec(text),body=m[2];if(!body.startsWith('@ratio:1:'))fail('Quantity rational page version');let v;try{v=JSON.parse(body.slice(9));}catch(e){fail('Quantity rational JSON');}r=Q.read(v);if(m[1])r=Q.negate(r);if(m[3])r=Q.multiply(r,Q.decimal(m[3]));}
  if(W.Core.RankExact.is(r))fail('Quantity rational expression unsupported','amount-unresolved');
  const result=Object.freeze(rows(r.terms).flatMap(t=>canonical({...t,d:t.d*BigInt(r.denominator)},true)));
  const characters=text.length+result.reduce((n,row)=>n+String(row.n).length+String(row.d).length+String(row.e).length+[...row.f].reduce((s,[key,count])=>s+key.length+String(count).length,0),0);
  if(W.Core.Amount?.enabled())ratioRowCache.set(text,result,characters);
  return result;
 }
 // SignedLedger may legally merge ordinary decimal coefficients up to 8192
 // digits. Keep the product row's 2048-digit bound by decomposing the exact
 // integer coefficient in base 10^2048; this introduces no rounding or tail loss.
 function splitDecimalRows(text,count){
  if(text.length<=2048)return null;
  const m=/^(-?)(\d+)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(text);
  if(!m||m[2].length+(m[3]?.length||0)<=2048)return null;
  if(m[2].length+(m[3]?.length||0)>8192||String(m[4]||0).length>4097)fail('Quantity decimal product capacity','amount-unresolved');
  const coefficient=BigInt(m[1]+m[2]+(m[3]||''))*count,exponent=BigInt(m[4]||0)-BigInt((m[3]||'').length);
  return splitDecimalCoefficient(coefficient,exponent);
 }
 function splitDecimalCoefficient(coefficient,exponent,d=1n,f=emptyFactors){
  const digits=String(abs(coefficient)),out=[];
  const endOfCoefficient=digits.length-L.trailingZeroCount(digits);
  const origin=exponent+BigInt(digits.length-endOfCoefficient);
  for(let end=endOfCoefficient;end>0;end-=2048){
   const chunk=BigInt(digits.slice(Math.max(0,end-2048),end));
   if(chunk)out.push(canonical({n:coefficient<0n?-chunk:chunk,d,e:origin+BigInt(endOfCoefficient-end),f}));
  }
  return out;
 }
 function largeSumInput(values){
  return values.length>4096||values.some(word=>typeof word==='string'&&/^-?@sum:/.test(word));
 }
 function decodeLeaf(raw){
  const text=String(raw);
  // Preserve the repetition limit and full parser on every first read.
  // These maps contain only successfully decoded, immutable literals.
  if(W.Core.Amount?.enabled()&&(ratioRowCache.has(text)||coldRatios.has(text)))return ratioRows(text);
  if(tokenCache.has(text))return [token(text)];
  // Only complete, uncounted atoms enter this literal table. A product,
  // ratio, repetition suffix or wide decimal must take the normal decoder.
  if(text.length<=2048&&!text.includes('*')){
   const cached=atomCache.get(text);
   if(cached)return [cached];
  }
  const m=/^(.*?)(?:\*([1-9]\d*))?$/.exec(text);if(m[2]?.length>2048)fail('Quantity product repetition capacity','amount-unresolved');const count=BigInt(m[2]||1);let parsed;
   if(isProduct(text))parsed=[token(text)];
   else if(/^-?@ratio:/.test(text))parsed=ratioRows(text);
   else {parsed=splitDecimalRows(m[1],count);if(!parsed){const value=atom(m[1]);parsed=[count===1n?value:canonical({...value,n:value.n*count})];}}
  return parsed;
 }
 function rows(values){
  const result=[];let chunks=null,total=0;
  for(const raw of L.expand(values)){
   const parsed=decodeLeaf(raw);
   total+=parsed.length;
   if(total>65536)fail('quantity leaves exceed capacity','amount-unresolved');
   result.push(...parsed);
   if(result.length>4096){
    // Consolidate the completed block exactly, including signed cancellation.
    // Multiplication and proof output retain their own independent limits.
    if(!chunks)chunks=[];
    chunks.push(...collect(result.splice(0,4096)));
   }
  }
  return chunks?collect(chunks.concat(collect(result))):result;
 }
 const factorKey=row=>{const f=row.f;if(factorKeys.has(f))return factorKeys.get(f);const key=JSON.stringify([...f].map(([k,v])=>[k,String(v)]));if(CanonicalFactors.has(f))factorKeys.set(f,key);return key;};
 const rowKey=r=>{if(rowKeys.has(r))return rowKeys.get(r);const key='['+JSON.stringify(String(r.e))+','+factorKey(r)+']';if(CanonicalRow.has(r))rowKeys.set(r,key);return key;};
 const coefficientKey=row=>{if(coefficientKeys.has(row))return coefficientKeys.get(row);const key=row.n+'/'+row.d+'e'+row.e;coefficientKeys.set(row,key);return key;};
 // Exact capacity checks avoid constructing 2048-digit strings per row.
 const coefficientLimit=10n**2048n;
 function compactGroup(group){const iterator=compactGroupSteps(group);let next;do{next=iterator.next();}while(!next.done);return next.value;}
 function* compactGroupSteps(group){
  let denominator=1n,index=0;
  for(const row of group){if(denominator%row.d)denominator=denominator/gcd(denominator,row.d)*row.d;if(denominator>=coefficientLimit)return null;if(++index%8===0)yield;}
  const words=[];index=0;for(const row of group){const n=row.n*(denominator/row.d);if(abs(n)>=coefficientLimit)return null;words.push({c:n,e:row.e});if(++index%8===0)yield;}
  // Stable ordering and signed string length retain the original carry policy.
  words.sort((a,b)=>a.e<b.e?-1:a.e>b.e?1:0);yield;
  const merged=[];index=0;
  for(const word of words){const last=merged[merged.length-1],gap=last?word.e-last.e:0n;
   if(last&&gap<=2048n&&BigInt(String(word.c).length)+gap<=4096n){last.c+=word.c*10n**gap;if(!last.c)merged.pop();}
   else{
    // No subsequent exponent can reach this block. If canonical reduction
    // still exceeds the wire width, the full optional pass would fail.
    if(last&&gap>2048n&&abs(last.c)>=coefficientLimit&&last.c%10n!==0n&&
       abs(last.c)/gcd(abs(last.c),denominator)>=coefficientLimit)return null;
    merged.push(word);
   }
   if(++index%8===0)yield;
  }
  if(merged.length>=group.length)return null;
  const result=[];index=0;try{for(const word of merged){const r=canonical({n:word.c,d:denominator,e:word.e,f:emptyFactors});result.push(Object.freeze({n:r.n,d:r.d,e:r.e}));if(++index%8===0)yield;}}
  catch(error){if(error.code!=='amount-unresolved')throw error;return null;}return Object.freeze(result);
 }
 // When the shared-denominator pass would exceed the wire limit, cancel
 // close opposite terms first. All rows here have the same factor map.
 // Align only the *gap*, never an absolute exponent. Two 2048-digit
 // coefficients and a <=4095 digit shift fit the 8192-digit work budget.
 const coefficientOrders=new WeakMap();
 function coefficientOrderOf(row){
  let order=coefficientOrders.get(row);
  if(order===undefined){order=row.e+rationalOrder(row.n,row.d);if(Object.isFrozen(row))coefficientOrders.set(row,order);}
  return order;
 }
 // Reduced inputs a/b and c/d, h=gcd(b,d). The LCM numerator
 // a*(d/h)+c*(b/h) is coprime to b/h and d/h. Only h can cancel.
 // Decimal alignment preserves this property since canonical denominators
 // contain no factors 2 or 5. This also handles a zero net numerator.
 function addReduced(a,b,c,d){
  if(b===1n&&d===1n)return {n:a+c,d:1n};
  const h=b===d?b:gcd(b,d),left=d/h,right=b/h;
  const n=a*left+c*right,g=h===1n?1n:gcd(n,h);
  return {n:n/g,d:b/g*left};
 }
 function* cancelWidePairs(group){
  if(!group.some(row=>row.n<0n)||!group.some(row=>row.n>0n))return null;
  const ranked=[];
  for(const row of group){
   ranked.push({row,order:coefficientOrderOf(row)});
   if(ranked.length%16===0)yield;
  }
  ranked.sort((a,b)=>a.order>b.order?-1:a.order<b.order?1:0);
  const out=[];
  let i=0;
  for(const item of ranked){
   if(++i%16===0)yield;
   const last=out[out.length-1];
   if(!last||abs(last.order-item.order)>1n||(last.row.n<0n)===(item.row.n<0n)){
    out.push(item);continue;
   }
   const a=last.row,b=item.row,e=a.e<b.e?a.e:b.e;
   if(abs(a.e-b.e)>4095n){out.push(item);continue;}
   if(a.d>wideDenominator||b.d>wideDenominator)yield;
   const {n,d}=addReduced(a.n*10n**(a.e-e),a.d,b.n*10n**(b.e-e),b.d);
   if(!n){out.pop();continue;}
   // Canonical inputs have denominators coprime to 10. The reduced
   // denominator cannot require any extra decimal shifts.
   if(d>=coefficientLimit||abs(n)>=coefficientLimit){out.push(item);continue;}
   const order=e+rationalOrder(n,d);
   if(order+8n>last.order){out.push(item);continue;}
   out[out.length-1]={row:canonical({n,d,e,f:a.f}),order};
  }
  return out.length<group.length?out.map(item=>item.row):null;
 }
 function finishSteps(steps){
  let next=steps.next();
  while(!next.done)next=steps.next();
  return next.value;
 }
 // Existing small direct collectors retain their group work and attribution boundary.
 function compactCoefficients(rows){
  return finishSteps(compactCoefficientsSteps(rows,false,true));
 }
 function* compactCoefficientsSteps(rows,sliced,allowSuspend){
  let processed=0;
  const groups=new Map();for(const row of rows){
   const key=factorKey(row);
   if(!groups.has(key))groups.set(key,[]);
   groups.get(key).push(row);
   if(sliced&&++processed%64===0)yield;
  }
  const result=[];
  for(const group of groups.values()){
   if(group.length<2){result.push(group[0]);if(sliced&&++processed%64===0)yield;continue;}
   if(group.length>=32&&sharedTooWide(group)){
    const net=sliced?yield* cancelWidePairs(group):finishSteps(cancelWidePairs(group));
    result.push(...(net||group));continue;
   }
   // Direct calls on small inputs retain the original proof key and operation budget.
   const legacyTask=allowSuspend&&group.length>=32&&C.isWorkActive();
   let key='';
   for(const row of group){
    key+=coefficientKey(row)+';';
    if(!legacyTask&&key.length>1048576){key=null;break;}
    if(sliced&&++processed%64===0)yield;
   }
   const memo=key!==null&&key.length<=1048576?workMemo('amount-coefficient-groups'):null;
   let compact;
   if(memo?.has(key))compact=memo.get(key);
   else{
    if(legacyTask)compact=C.task('amount-coefficients|'+key,()=>compactGroupSteps(group));
    else if(sliced&&group.length>=32)compact=yield* compactGroupSteps(group);
    else compact=compactGroup(group);
    if(memo)memo.set(key,compact);
   }
   if(compact===null){
    // Retry collection after an exact reduction. It can expose a second
    // cancellation at a much lower order, even with an unrelated denominator.
    const net=sliced?yield* cancelWidePairs(group):finishSteps(cancelWidePairs(group));
    result.push(...(net||group));
   }else{
    const original=new Map();
    for(const row of group){
     original.set(coefficientKey(row),row);
     if(sliced&&++processed%64===0)yield;
    }
    for(const row of compact){
     result.push(original.get(coefficientKey(row))||canonical({...row,f:group[0].f}));
     if(sliced&&++processed%64===0)yield;
    }
   }
   if(sliced&&++processed%64===0)yield;
  }
  return result;
 }
 const productRowsLimit=4096,productPairLimit=8192;
 // Each pair can split an 8192-digit numerator into four 2048-digit rows.
 const workingRowsLimit=productPairLimit*4;
 function collect(input,limit=productRowsLimit){
  // These short, already canonical inputs cannot split, carry or cancel.
  // Return a fresh result in the same order, without a generator or LRU key.
  if(input.length===1&&CanonicalRow.has(input[0]))return input[0].n?[input[0]]:[];
  if(input.length===2&&limit>=2){
   const a=input[0],b=input[1];
   if(CanonicalRow.has(a)&&CanonicalRow.has(b)&&a.n&&b.n&&factorKey(a)!==factorKey(b))
    return rowKey(a)<rowKey(b)?[a,b]:[b,a];
  }
  return finishSteps(collectSteps(input,limit,false));
 }
 // If an exponent bucket cannot be stored as one fraction, retry with
 // separate denominators. Equal denominators still cancel exactly. Include
 // them in the carry check too, so distinct fractions do not re-key forever.
 const fractionKeys=new WeakMap();
 function fractionKey(row){
  let key=fractionKeys.get(row);
  if(key===undefined){key=rowKey(row)+'/'+row.d;fractionKeys.set(row,key);}
  return key;
 }
 // Pure numeric reuse across successive credits and identical imprints.
 // Match every canonical scalar in order, never a display string or a save.
 // Keep aliases, prices, payments and publication in the caller's scope.
 const wideDenominator=0xffffffffffffffffn;
 // If any one exponent already needs a wider reduced denominator, the
 // ordinary pass must fall back to separate denominators. Other exponents
 // cannot affect that decision. Probe only a few likely buckets in their
 // original order and return to the ordinary pass on any uncertainty.
 const bigDenominator=10n**1024n;
 function* needsSeparate(input,sliced){
  const probes=new Map(),exponents=input.length>1365?new Set():null;
  for(const r of input){
   if(exponents&&exponents.add(r.e).size>1365)return false;
   if(r.e>10000000n||r.e< -10000000n)return false;
   if(r.d>=bigDenominator&&probes.size<4)probes.set(r.e,null);
  }
  if(!probes.size)return false;
  for(const r of input){
   if(!probes.has(r.e))continue;
   const a=probes.get(r.e);
   if(!a){probes.set(r.e,r);continue;}
   if(sliced)yield;
   const v=addReduced(a.n,a.d,r.n,r.d);
   if(v.d>=digitBound(8192)||abs(v.n)>=digitBound(8192))return true;
   probes.set(r.e,v);
  }
  for(const v of probes.values())if(v.d>=coefficientLimit)return true;
  return false;
 }
 // A single pair whose LCM exceeds the wire width disproves a shared
 // denominator for the whole group. Signed cancellation still runs.
 function sharedTooWide(group){
  let first=null;
  for(const r of group)if(r.d>=bigDenominator){
   if(first)return first/gcd(first,r.d)*r.d>=coefficientLimit;
   first=r.d;
  }
  return false;
 }
 function sameSequence(a,b){
  return a.length===b.length&&sameRow(a[a.length-1],b[b.length-1])&&a.every((r,i)=>sameRow(r,b[i]));
 }
 const recentSums=[];let recentRows=0;
 // Automatic exchanges and their proofs often collect the same few
 // monomials. Keep only completed arithmetic on already decoded rows.
 // The signed coefficient and exponent grammar contains no separators,
 // and factor strings are length-prefixed. Neither sort nor drop inputs.
 const shortCollections=createLiteralCache(512);
 function shortCollectionKey(input,limit){
  let key=limit+'|';
  for(const row of input){
   if(!CanonicalRow.has(row))return null;
   const factors=factorKey(row);
   key+=coefficientKey(row)+':'+factors.length+':'+factors;
   if(key.length>2048)return null;
  }
  return key;
 }
 function* collectSteps(input,limit,sliced=true,separate=false){
  if(!separate&&input.length>=2&&input.length<=12&&W.Core.Amount?.enabled()){
   const key=shortCollectionKey(input,limit);
   if(key!==null){
    const hit=shortCollections.get(key);
    if(hit)return hit.slice();
    const rows=yield* collectUncached(input,limit,sliced,false);
    // Do not retain wider results, owners, work memos or prepared aliases.
    if(rows.length<=12&&rows.every(CanonicalRow.has)){
     const size=shortCollectionKey(rows,limit)?.length;
     if(size)shortCollections.set(key,Object.freeze(rows.slice()),key.length+size);
    }
    return rows;
   }
  }
  if(separate||input.length<32||input.length>4096||!W.Core.Amount?.enabled()||
     !input.every(r=>CanonicalRow.has(r)&&!r.f.size)||!input.some(r=>r.d>wideDenominator))
   return yield* collectUncached(input,limit,sliced,separate);
  for(let i=recentSums.length-1;i>=0;i--){
   const old=recentSums[i];
   if(old.limit===limit&&sameSequence(old.input,input))return old.result.slice();
  }
  // For <=4096 ordinary rows and <=1365 exponents, a reduced bucket below the width limit
  // has <4101 numerator digits, hence at most three chunks. No earlier
  // append can reach the 4096-row capacity or overflow the exponent.
  const split=limit>=4096&&(yield* needsSeparate(input,sliced));
  const result=yield* collectUncached(input,limit,sliced,split),size=input.length+result.length;
  if(size>4096)return result;
  while(recentSums.length>=48||recentRows+size>8192)recentRows-=recentSums.shift().size;
  recentSums.push({input:input.slice(),result:result.slice(),limit,size});recentRows+=size;
  return result;
 }
 // Different factor sets cannot share a coefficient, even after a carry.
 // Only immutable, already reduced rows qualify. Leave splitting, zeroes,
 // capacity checks and every possible collision to the general collector.
 function distinctFactors(input){
  const keys=[];
  for(const row of input){
   if(!CanonicalRow.has(row)||!row.n||row.d>=coefficientLimit)return false;
   const key=factorKey(row);
   if(keys.includes(key))return false;
   keys.push(key);
  }
  return true;
 }
 const compareRowKeys=(a,b)=>rowKey(a)<rowKey(b)?-1:rowKey(a)>rowKey(b)?1:0;
 // Two reduced rows with the same factor product can be aligned directly
 // when none of the optional carry limits can bind. Their denominators
 // contain no 2 or 5. The LCM has at most 256 digits. Each multiplied
 // coefficient has at most 384 digits before a shift of at most 512.
 // The general collector therefore produces the same single row or zero.
 const pairNumerator=10n**256n,pairDenominator=10n**128n;
 function collectPair(a,b){
  if(!CanonicalRow.has(a)||!CanonicalRow.has(b)||!a.n||!b.n||
     abs(a.n)>=pairNumerator||abs(b.n)>=pairNumerator||
     a.d>=pairDenominator||b.d>=pairDenominator||abs(a.e)>pairDenominator||
     abs(a.e-b.e)>512n||factorKey(a)!==factorKey(b))return null;
  const e=a.e<b.e?a.e:b.e;
  const {n,d}=addReduced(a.e===e?a.n:a.n*10n**(a.e-e),a.d,b.e===e?b.n:b.n*10n**(b.e-e),b.d);
  return n?[canonicalReduced({e,f:a.f},n,d,false)]:[];
 }
 function* collectUncached(input,limit,sliced,separate){
  const bucket=separate?fractionKey:rowKey;
  let processed=0;
  if(input.length===1){const row=canonical(input[0]);return row.n?[row]:[];}
  if(!separate&&input.length<=31&&input.length<=limit){
   if(distinctFactors(input))return input.slice().sort(compareRowKeys);
   if(input.length===2){const rows=collectPair(input[0],input[1]);if(rows)return rows;}
  }
  const table=new Map();for(const raw of input){if(sliced&&++processed%64===0)yield;const r=canonical(raw);if(!r.n)continue;const key=bucket(r),old=table.get(key);
   if(old){
    if(sliced&&(old.d>wideDenominator||r.d>wideDenominator))yield;
    const {n,d}=addReduced(old.n,old.d,r.n,r.d),merged={...old,n,d};
    // Bound temporary coefficients before splitting the final net numerator.
    if(abs(n)>=coefficientLimit||d>=coefficientLimit){
     if(!separate&&d>=coefficientLimit&&(d>=digitBound(8192)||abs(n)>=digitBound(8192)))
      return yield* collectSteps(input,limit,sliced,true);
     digits(n,8192);digits(d,8192);
    }
    table.set(key,merged);
   }else table.set(key,r); // validated rows and their private factor maps are immutable
  }
  // A carry can create another existing exponent (e.g. 9*x+x). Re-key until
  // no structural carry remains; every pass reduces or canonicalizes a term.
  const result=[];
  for(const row of table.values()){
   if(sliced&&++processed%64===0)yield;
   if(!row.n)continue;
   if(!separate&&row.d>=coefficientLimit)return yield* collectSteps(input,limit,sliced,true);
   appendArithmeticRow(result,row,limit,true);
  }
  const compacted=!sliced&&input.length<256?compactCoefficients(result):
   yield* compactCoefficientsSteps(result,sliced,false);
  if(compacted.length<result.length)return yield* collectSteps(compacted,limit,sliced);
  if(result.some(r=>table.get(bucket(r))!==undefined&&table.get(bucket(r)).e!==r.e)||new Set(result.map(bucket)).size!==result.length)
   return yield* collectSteps(result,limit,sliced);
  return result.sort(compareRowKeys);
 }
 // A product of ordinary positive layer-two factors has no possible
 // reciprocal cancellation or decimal carry. Accumulate exact multiplicities
 // and sort the factors once, with the same limits as general products.
 function towerProduct(values){
  if(!Array.isArray(values)||!values.length||values.length>128)return null;
  const f=new Map();
  for(const value of values){
   const name=String(value);
   if(!/^ee[1-9]\d\.\d{1,17}$/.test(name)||String(B.BN(name))!==name)return null;
   f.set(name,(f.get(name)||0n)+1n);
  }
  const row=canonical({n:1n,d:1n,e:0n,f});
  return preparedWords.get(finalizedRows([row]));
 }
 function pack(r){r=canonical(r);if(packedRows.has(r))return packedRows.get(r);const result=packRow(r);packedRows.set(r,result);return result;}
 // n,d,e are canonical BigInts. Keep the old field order and decimal
 // strings byte-for-byte and escape all factor names via factorKey.
 function packedProduct(r,sign,n){
  return sign+PREFIX+'{"n":"'+n+'","d":"'+r.d+'","e":"'+r.e+'","f":'+factorKey(r)+'}';
 }
 function packRow(r){r=canonical(r);if(!r.n)return null;const sign=r.n<0n?'-':'',n=abs(r.n);
  if(!r.f.size)return r.d===1n?String(r.n)+'e'+String(r.e):sign+'@ratio:1:'+JSON.stringify({terms:[String(n)+'e'+String(r.e)],denominator:String(r.d)});
  if(r.f.size===1&&[...r.f.values()][0]===1n){
    let numerator=n,denominator=r.d;
    if(r.e>=0n&&BigInt(String(n).length)+r.e<=2048n)numerator*=10n**r.e;
    else if(r.e<0n&&BigInt(String(r.d).length)-r.e<=2048n)denominator*=10n**(-r.e);
    else return packedProduct(r,sign,n);
    const factor=[...r.f.keys()][0],term=factor+(numerator===1n?'':'*'+numerator);if(denominator===1n)return sign+term;return sign+'@ratio:1:'+JSON.stringify({terms:[term],denominator:String(denominator)});
  }
  return packedProduct(r,sign,n);
 }

 // Work-private complete-input caches are bounded by total key text, not
 // by a128-word cliff inside the supported4096-word numerical domain.
 const numericMemoKey=Symbol('numeric input memo');
 // These work-local tables turn over several times during a single step.
 // Maintain recency by relinking hits, without creating deleted Map slots.
 class NumericInputMemo {
  constructor(){this.entries=new Map();this.clear();}
  get size(){return this.entries.size;}
  has(key){return this.entries.has(key);}
  unlink(node){
   if(node.prev)node.prev.next=node.next;else this.first=node.next;
   if(node.next)node.next.prev=node.prev;else this.last=node.prev;
  }
  append(node){
   node.prev=this.last;node.next=null;
   if(this.last)this.last.next=node;else this.first=node;
   this.last=node;
  }
  get(key){
   const node=this.entries.get(key);if(!node)return undefined;
   if(this.last!==node){this.unlink(node);this.append(node);}
   return node.value;
  }
  delete(key){
   const node=this.entries.get(key);if(!node)return false;
   this.unlink(node);this.characters-=key.length;return this.entries.delete(key);
  }
  clear(){this.entries.clear();this.first=this.last=null;this.characters=0;}
  set(key,value){
   if(typeof key!=='string'||key.length>1048576)return this;
   let node=this.entries.get(key);
   if(node){node.value=value;if(node!==this.last){this.unlink(node);this.append(node);}return this;}
   while(this.size>=512||this.characters+key.length>8388608){
    node=this.first;this.delete(node.key);
   }
   if(node){node.key=key;node.value=value;}
   else node={key,value,prev:null,next:null};
   this.entries.set(key,node);this.characters+=key.length;this.append(node);return this;
  }
 }
 function numericMemo(owner){if(!owner)return null;let memo=owner.get(numericMemoKey);if(!memo){memo=new NumericInputMemo();owner.set(numericMemoKey,memo);}return memo;}
 function workMemo(name){return numericMemo(W.Core.RankExact?.memo(name));}
 function mathWorkMemo(name){return numericMemo(C.memo(name));}
 function releaseWorkMemo(owner){owner?.get(numericMemoKey)?.clear();}
 function inputKey(values){if(!Array.isArray(values)||values.length>4096)return null;// Only dense immutable arrays are admitted below. Avoid rescanning their
  // descriptors on every subsequent lookup.
  const encoded=PreparedWords.encoded(values);if(encoded!==undefined)return encoded;
  const frozen=Object.isFrozen(values);
  // Only internally registered dense immutable strings have no observable
  // accessors. Other frozen arrays still require the descriptor checks.
  if(frozen&&PreparedWords.entry(values)?.words===values){
   const blocks=fundingBlocks.get(PreparedWords.entry(values).rows);
   if(blocks){
    // Same byte-for-byte key as JSON.stringify(values), including escaping.
    let size=1;const parts=[];
    for(const block of blocks){
     if(block.encoded===undefined)block.encoded=JSON.stringify(block.words).slice(1,-1);
     size+=block.encoded.length+1;if(size>1048576)return null;
     parts.push(block.encoded);
    }
    const result='['+parts.join(',')+']';PreparedWords.remember(values,result);return result;
   }
   let length=0;
   for(const text of values)if((length+=text.length)>1048576)return null;
   const key=JSON.stringify(values);
   if(key.length>1048576)return null;
   PreparedWords.remember(values,key);return key;
  }
  // Short scalar keys need neither a temporary array nor JSON escaping
  // for decimal words. Read a singleton getter exactly once.
  if(values.length===1){
   const value=values[0];
   if(typeof value!=='string'||value.length>1048576)return null;
   const key=value.length<=64&&/^-?[0-9]+e-?[0-9]+$/.test(value)?'["'+value+'"]':JSON.stringify([value]);
   if(key.length>1048576)return null;
   if(frozen&&Object.getOwnPropertyDescriptor(values,'0')?.value===value)PreparedWords.remember(values,key);
   return key;
  }
  // A pair is common during income and automatic quotes. Keep the same
  // JSON identity and the same single read per element even on fallback.
  if(!frozen&&values.length===2){
   const a=values[0];
   if(typeof a!=='string'||a.length>1048576)return null;
   const b=values[1];
   if(typeof b!=='string'||a.length+b.length>1048576)return null;
   const plain=a.length<=64&&b.length<=64&&/^-?\d+(?:e-?\d+)?$/.test(a)&&/^-?\d+(?:e-?\d+)?$/.test(b);
   const key=plain?'["'+a+'","'+b+'"]':JSON.stringify([a,b]);
   if(key.length>1048576)return null;
   return key;
  }
  const copy=[];let characters=0,cacheable=frozen;
  for(let i=0;i<values.length;i++){
   const value=values[i];
   if(typeof value!=='string'||(characters+=value.length)>1048576)return null;
   if(cacheable&&Object.getOwnPropertyDescriptor(values,String(i))?.value!==value)cacheable=false;
   copy.push(value);
  }
  const key=JSON.stringify(copy);if(key.length>1048576)return null;
  if(cacheable)PreparedWords.remember(values,key);
  return key;
 }
 function preparedInput(values){const entry=PreparedWords.entry(values);return entry&&(values===entry.words||values.length===entry.words.length&&entry.words.every((word,i)=>values[i]===word))?entry.rows:null;}
 // Bound a short quantity's log10 to within 11000 of its largest tower's
 // log10. Read prepared rows directly: printed aliases are not arithmetic.
 // 0 denotes one scalar with |log10| <= 11000. Null means no proof.
 function remoteTower(values,ordered=true){
  if(!values.length||values.length>64)return null;
  const rows=preparedInput(values);
  let best=null,opposite=null;
  if(rows){
   if(!rows.length||rows.length>64)return null;
   for(const {n,d,e,f} of rows){
    // An integer reciprocal tower can normalize to an arbitrarily tiny
    // plain decimal. Only a second, dominant positive tower can cover it.
    if(rows.length>1&&!f.size&&e< -9999n&&abs(n)<remoteCoefficientLimit)continue;
    if(!n||abs(n)>=remoteCoefficientLimit||d>=remoteCoefficientLimit||abs(e)>9999n)return null;
    if(!f.size){
     if(rows.length===1)return n>0n?0:null;
     continue;
    }
    if(f.size!==1)return null;
    const [atom,count]=f.entries().next().value;
    const mag=count===1n?remoteMagnitude(atom,30):null;
    if(mag===null)return null;
    if(n<0n){if(opposite===null||mag>opposite)opposite=mag;}
    else if(best===null||mag>best)best=mag;
   }
  }else{
   if(ordered){
    const anchor=W.Core.Amount?.orderedTowerAnchor(values);
    if(anchor!=null)return anchor;
   }
   for(const word of values){
    if(typeof word!=='string'||word.length>160)return null;
    if(/^-?[1-9]\d{0,127}e-?\d{1,4}$/.test(word)){
     if(values.length===1)return word[0]==='-'?null:0;
     continue;
    }
    const negative=word[0]==='-';
    const mag=negative?remoteMagnitude(word.slice(1),30):remoteMagnitude(word,30);
    if(mag===null)return null;
    if(negative){if(opposite===null||mag>opposite)opposite=mag;}
    else if(best===null||mag>best)best=mag;
   }
  }
  // A reciprocal may be the only term, or accompany a positive high
  // tower. A sum dominated by a reciprocal needs the full proof.
  if(best<0&&(rows||values).length!==1)return null;
  // Distinct canonical positive exponents in [30,100) with at most 17
  // decimal places differ by at least 1e-17. Their log10 values are
  // therefore separated by >1e13. Even 64 signed coefficients in
  // [10^-10127,10^10127] cannot cancel the leader. A tie still requires
  // the complete proof. Keep the narrow contract for unprepared input.
  if(opposite!==null&&(best===null||best<=opposite||!rows&&best-opposite<=.5))return null;
  return best;
 }
 const remoteCoefficientLimit=10n**128n;
 function remoteMagnitude(word,minimum=36){
  const match=/^ee(-?[3-9]\d\.\d{1,17})(?:\*[1-9]\d{0,23})?$/.exec(word);
  if(!match)return null;
  const mag=Number(match[1]);
  return Math.abs(mag)>=minimum&&String(mag)===match[1]?mag:null;
 }
 function samePreparedSum(values,known){
  const rows=preparedInput(values),other=preparedInput(known);
  return !!rows&&!!other&&(rows===other||rows.length===other.length&&rows.every((row,i)=>{
   const r=other[i];return row===r||row.n===r.n&&row.d===r.d&&rowKey(row)===rowKey(r);
  }));
 }
 function positivePreparedView(values){
  const rows=preparedInput(values);
  return rows&&extendedRows.get(rows)&&rowSigns.get(rows)===1?preparedWords.get(rows):null;
 }
 // Only the lexical kinds of an entire, successfully expanded archive are shared.
 // Prepared rows still take precedence over their printed representation.
 const archiveKinds=new WeakMap();
 const kindOfLeaf=word=>isProduct(word)?1:/^-?@ratio:/.test(word)?2:0;
 function wordKinds(values){
  const rows=preparedInput(values);
  if(rows)return rowKinds.get(rows);
  let kinds=0;
  for(const word of values){
   // Ordinary short words cannot be pages, ratios or products. Retain
   // expansion validation for long repetition counts and typed leaves.
   if(typeof word==='string'&&word.length<=2048&&word.charCodeAt(word[0]==='-'?1:0)!==64)continue;
   const text=typeof word==='string',archive=text&&/^-?@sum:/.test(word);
   // A short repetition cannot exceed the ledger's 2048-digit count limit.
   // An unarchived leaf expands to its original text, including its suffix.
   if(text&&!archive&&(word.length<=2048||!word.includes('*'))){kinds|=kindOfLeaf(word);continue;}
   const children=archive&&word.length<=131072?L.archiveChildren(word):null;
   if(children&&archiveKinds.has(children)){kinds|=archiveKinds.get(children);continue;}
   let found=0;
   for(const leaf of L.expand([word]))found|=kindOfLeaf(leaf);
   if(children&&Object.isFrozen(children))archiveKinds.set(children,found);
   kinds|=found;
  }
  return kinds;
 }
 function registerRows(rows,words,signs,kinds){
  const result=Object.freeze(new FinalizedRows(rows));
  Object.freeze(new PreparedWords(words,result));
  preparedWords.set(result,words);rowSigns.set(result,signs);rowKinds.set(result,kinds);extendedRows.set(result,kinds!==0);
  return result;
 }
 function finalizedRows(rows){let signs=0,kinds=0;const words=rows.map(row=>{signs|=row.n>0n?1:2;const word=pack(row);if(isProduct(word))kinds|=1;else if(/^-?@ratio:/.test(word))kinds|=2;return word;}).filter(Boolean);return registerRows(rows,words,signs,kinds);}
 // The active owner's prepared aliases always take precedence. On a miss,
 // decode normally, then reuse only the pure arithmetic on those decoded rows.
 // Repeated raw text can still decode to different rows. Each call publishes
 // a fresh prepared view and registers both original aliases in its own scope.
 const collectedInputs=new Map();let collectedCharacters=0,collectedRowCount=0;
 function forgetCollection(key){
  const old=collectedInputs.get(key);collectedCharacters-=key.length;collectedRowCount-=old.size;collectedInputs.delete(key);
 }
 // Most legacy purses are already in canonical order. Different factor
 // lists cannot carry into each other. For plain integer coefficients a
 // gap over 2048 decimal places prevents a carry and leaves their orders
 // at least two apart, even at the full 2048-digit coefficient limit.
 // Keep every decoded row, including signs, or run the ordinary collector.
 function orderedFundingRows(input){
  if(input.length<256||input.length>productRowsLimit)return null;
  const seen=new Set(),exponents=[];
  let previous=null;
  for(const row of input){
   if(!CanonicalRow.has(row)||!row.n||row.d!==1n)return null;
   const order=rowKey(row);
   if(previous!==null&&previous>=order)return null;
   previous=order;
   if(!row.f.size)exponents.push(row.e);
   else{
    const key=factorKey(row);
    if(seen.has(key))return null;
    seen.add(key);
   }
  }
  if(!seen.size)return null;
  exponents.sort((a,b)=>a<b?-1:a>b?1:0);
  for(let i=1;i<exponents.length;i++)if(exponents[i]-exponents[i-1]<=2048n)return null;
  return input.slice();
 }
 function collectLongInput(key,decoded){
  const old=collectedInputs.get(key);
  if(old&&old.input.length===decoded.length&&decoded.every((row,i)=>{
   const prior=old.input[i];
   return row===prior||row.n===prior.n&&row.d===prior.d&&rowKey(row)===rowKey(prior);
  }))return old.result.slice();
  const result=orderedFundingRows(decoded)||collect(decoded),size=decoded.length+result.length;
  if(old)forgetCollection(key);
  // A detached import already has its own input memo. Do not let a
  // long decoded history outlive an archive that replaced its tail.
  if(decoded.length>=256&&decoded.length<=productRowsLimit&&W.Core.State?.loadNormalizationId?.())return result;
  while(collectedInputs.size>=12||collectedCharacters+key.length>2097152||collectedRowCount+size>16384){
   forgetCollection(collectedInputs.keys().next().value);
  }
  collectedInputs.set(key,{input:decoded,result:result.slice(),size});collectedCharacters+=key.length;collectedRowCount+=size;
  return result;
 }
 function prepare(values,deferCollection=false){
  const prepared=preparedInput(values);if(prepared)return deferCollection?()=>prepared:prepared;
  const key=inputKey(values),scope=key===null?null:workMemo('amount-product-nodes');
  const cached=scope?.get(key);
  if(cached)return deferCollection?()=>cached:cached;
  const decoded=rows(values),share=values.length>=64&&key!==null&&W.Core.Amount?.enabled();
  if(deferCollection)return ()=>finishPreparation(key,scope,decoded,share);
  return finishPreparation(key,scope,decoded,share);
 }
 function finishPreparation(key,scope,decoded,share){
  const result=finalizedRows(share?collectLongInput(key,decoded):collect(decoded)),words=preparedWords.get(result);
  if(scope){scope.set(key,result);const alias=inputKey(words);if(alias!==null&&alias!==key)scope.set(alias,result);}
  return result;
 }
 function copyPrepared(values){
  const copy=values.slice(),rows=preparedInput(values);
  if(!rows)return copy;
  const words=preparedWords.get(rows);
  if(values===words)return new PreparedWords(copy,rows,words);
  // A caller-supplied slice method or Array species can return a foreign object.
  externalAliases.set(copy,{rows,words});
  return copy;
 }
 function normalizedCopy(result){
  const words=preparedWords.get(result);
  return new PreparedWords(words.slice(),result,words);
 }
 const normalize=values=>normalizedCopy(prepare(values));
 // This single operation retains its decoded input while its collector is suspended.
 // A sealed load candidate owns this cursor. Decode in wire order, without
 // collecting slices independently. Oversize expansions must retain the
 // original 4096-row consolidation boundaries and error diagnostics.
 function* loadNormalizationSteps(values){
  if(preparedInput(values))return yield ()=>normalize(values);
  const input=values.slice(),key=inputKey(input),scope=key===null?null:workMemo('amount-product-nodes');
  if(scope?.has(key))return normalizedCopy(scope.get(key));
  const decoded=[];
  for(const raw of L.expand(input)){
   const parsed=yield ()=>decodeLeaf(raw);
   if(decoded.length+parsed.length>4096)return yield ()=>normalize(input);
   decoded.push(...parsed);
  }
  const share=input.length>=64&&key!==null&&W.Core.Amount?.enabled();
  return yield ()=>normalizedCopy(finishPreparation(key,scope,decoded,share));
 }
 function prepareNormalization(values){const finish=prepare(values,true);return ()=>normalizedCopy(finish());}
 // Canonical carry and coefficient compaction cannot cross a factor group.
 // Retain untouched, already sorted rows; run the original collector on every
 // changed group, then merge the two canonical ordered sequences.
 // Small edits to the two long four-pole purses only recollect matching factor
 // groups. Blocks hold immutable numeric rows and wire strings. Public sums
 // retain the original flat array shape, signed order and 4096-row boundary.
 const fundingBlocks=new WeakMap(),ownedFundingWords=new WeakSet(),stableFundingRows=new WeakMap();
 function stableFundingRow(row){
  if(stableFundingRows.has(row))return stableFundingRows.get(row);
  let stable=false;
  if(row.n>0n&&row.f.size===1){
   const [[factor,power]]=row.f,word=pack(row);
   if(power===1n&&word.length<=256&&/^ee-\d+(?:\.\d+)?$/.test(factor)&&word.startsWith('@ratio:1:')&&String(B.BN(factor))===factor){
    // An imported text can decode differently from its prepared alias. Share
    // only a canonical remote monomial whose actual wire decoder agrees.
    try{
     const decoded=ratioRows(word);
     stable=decoded.length===1&&decoded[0].n===row.n&&decoded[0].d===row.d&&rowKey(decoded[0])===rowKey(row);
    }catch(error){
     // The ordinary prepared input already succeeded. A separately limited
     // wire proof may only decline sharing; suspensions and stale work propagate.
     if(!['amount-invalid','amount-unresolved','rank-cost-unresolved'].includes(error.code)&&!(error instanceof L.LedgerError))throw error;
    }
   }
  }
  stableFundingRows.set(row,stable);return stable;
 }
 // Index only canonical immutable rows. This never changes the wire
 // representation, nor does it authorize a directed archive write.
 // Only internally registered arrays contain solely packed, unpaged words.
 function fundingKinds(input){
  const entry=PreparedWords.entry(input);
  return entry&&entry.words===input&&fundingBlocks.has(entry.rows)?rowKinds.get(entry.rows):null;
 }
 function prepareFundingView(input){
  if(!W.Core.Amount?.enabled()||!input||input.length<32)return null;
  const rows=preparedInput(input);
  if(!rows||!extendedRows.get(rows))return null;
  if(!fundingBlocks.has(rows)){
   const blocks=[];appendFundingBlocks(blocks,rows);fundingBlocks.set(rows,blocks);
  }
  return preparedWords.get(rows);
 }
 // A draft normally re-decodes the wire spelling. Share a frozen tail
 // only when every decoded singleton and the full decimal group survive
 // that operation exactly. This does NOT certify any purchase or idle tick.
 const indexedTails=new WeakSet(),wireAgreement=new WeakMap();
 function sameRow(a,b){return a===b||a.n===b.n&&a.d===b.d&&rowKey(a)===rowKey(b);}
 function stableWireRow(row){
  if(wireAgreement.has(row))return wireAgreement.get(row);
  const word=pack(row);
  if(row.f.size&&word.length>256)return false;
  const decoded=rows([word]),ok=decoded.length===1&&sameRow(decoded[0],row);
  wireAgreement.set(row,ok);return ok;
 }
 // Once a list has unique non-decimal factors, replacing *all* rows in
 // touched groups preserves uniqueness iff the updates are also unique.
 const uniqueFactors=new WeakSet();
 function singletonProducts(rows){
  const seen=new Set();
  for(const row of rows)if(row.f.size){
   const group=factorKey(row);
   if(seen.has(group))return false;
   seen.add(group);
  }
  return true;
 }
 function retainFundingTail(input){
  if(!input||input.length<64||input.length>4094)return null;
  if(indexedTails.has(input))return input;
  const view=prepareFundingView(input);
  if(!view)return null;
  const list=preparedInput(view),plain=[];
  try{
   if(list.length>=256&&rowKinds.get(list)===2&&rowSigns.get(list)===1&&splitIndex(list)&&list.every(stableWireRow)){
    indexedTails.add(view);return view;
   }
   if(list.length>=256&&rowKinds.get(list)===2&&stablePlainPages(list)){
    indexedTails.add(view);return view;
   }
   if(!uniqueFactors.has(list)){
    if(!singletonProducts(list))return null;
    uniqueFactors.add(list);
   }
   for(const block of fundingBlocks.get(list)){
    if(!block.plain){
     if(!block.rows.every(stableWireRow))return null;
     block.plain=block.rows.filter(row=>!row.f.size);
    }
    plain.push(...block.plain);
    if(plain.length>160)return null;
   }
   if(plain.length>1){
    const check=collect(plain);
    if(check.length!==plain.length||check.some((r,i)=>!sameRow(r,plain[i])))return null;
   }
  }catch(error){
   if(error instanceof L.LedgerError||['amount-invalid','amount-unresolved','rank-cost-unresolved'].includes(error.code))return null;
   throw error;
  }
  indexedTails.add(view);return view;
 }
 const blockTowers=new WeakMap(),towerCoordinates=new WeakMap();
 function towerCoordinate(row){
  if(towerCoordinates.has(row))return towerCoordinates.get(row);
  let result=null;
  // Exact integer tower coordinates may decode to decimal exponents
  // (a coefficient such as 1.5 also shifts that exponent by one).
  if(!row.f.size&&row.e>9000000000000000n&&abs(row.n)<coefficientLimit&&row.d<coefficientLimit){
   const digits=String(row.e).length;
   for(const m of [digits-1,digits]){
    if(m<16||m>2048)continue;
    const offset=row.e-10n**BigInt(m);
    if(abs(offset)<=2048n){
     result={row:{...row,e:offset},word:'ee'+m,bin:BigInt(m)*1000000000000n};break;
    }
   }
  }
  if(row.f.size===1&&abs(row.e)<=2048n&&abs(row.n)<coefficientLimit&&row.d<coefficientLimit){
   const [[word,power]]=row.f;
   if(power===1n&&/^ee\d+(?:\.\d+)?$/.test(word)){
    const x=B.BN(word);
    if(x.layer===2&&x.mag>=16&&x.mag<=2048&&String(x)===word){
     const [whole,part='']=String(x.mag).split('.');
     result={row,word,bin:BigInt(whole+part.padEnd(12,'0').slice(0,12))};
    }
   }
  }
  towerCoordinates.set(row,result);return result;
 }
 function addTop(pair,item){
  if(!item)return;
  if(!pair[0]||item.bin>pair[0].bin){pair[1]=pair[0];pair[0]=item;}
  else if(!pair[1]||item.bin>pair[1].bin)pair[1]=item;
 }
 // A small noncanonical tower (or another bounded product) can be
 // represented by an upper bound, never by a candidate leader. The extra
 // 4096 matches the allowed coefficient shift at coordinate 16. The same
 // two-bin exclusion below therefore also separates every such row.
 const lowTowerBound=Object.freeze({bin:16000000000000n});
 // Each omitted positive term lies below the end of its bin times 10^4096.
 // Two further bins at coordinate >=16 cover that factor and 65536 leaves.
 function fundingUpperWord(bin){
  const n=String(bin+4n),word=String(B.BN('ee'+n.slice(0,-12)+'.'+n.slice(-12)));
  const check=positiveFundingBins([word]);
  return check&&check[0]>=bin+2n?word:null;
 }
 // A proposal only. The owner must certify the paid and next price, and
 // compare this error with the remaining funds after the cumulative debit.
 function boundedTowerFunding(values){
  if(values.length<16)return null;
  const input=prepare(values);
  if(input.length<=8)return null;
  const keep=new Set(),top=[];
  let omitted=null;
  for(const row of input){
   if(row.n<0n){keep.add(row);if(keep.size>=8)return null;continue;}
   let group=towerCoordinate(row);
   if(!group){
    const b=roughRowLog(row);
    if(!b||b.hi>10000000000004096n)return null;
    group=lowTowerBound;
   }
   const item={row,bin:group.bin};
   let i=top.length;
   while(i&&top[i-1].bin<item.bin)i--;
   top.splice(i,0,item);
   if(top.length>8){
    const dropped=top.pop().bin;
    if(omitted===null||dropped>omitted)omitted=dropped;
   }
  }
  if(!top.length||top[0].bin<=lowTowerBound.bin)return null;
  const take=8-keep.size;
  if(top[take]&&(omitted===null||top[take].bin>omitted))omitted=top[take].bin;
  if(omitted===null||top[0].bin-omitted<8n)return null;
  const bound=fundingUpperWord(omitted);
  if(!bound)return null;
  for(const item of top.slice(0,take))keep.add(item.row);
  const kept=input.filter(row=>keep.has(row));
  if(!kept.every(stableWireRow))return null;
  const words=kept.map(pack);
  return {words,errorWords:[bound],resultTerms:words.length,tower:true};
 }
 // For an indexed positive purse with distinct tower factors, a new
 // strictly higher single tower cannot cancel any old factor. Verify the
 // signed head correction on that one factor, including the reverse carry.
 function fractionalTowerCredit(tail,income,head){
  if(!indexedTails.has(tail)||tail.length<256||tail.length>4093||income.length!==1)return null;
  const old=preparedInput(tail),one=prepare(income);
  if(!old||rowSigns.get(old)!==1||one.length!==1||one[0].n<=0n||!one[0].f.size)return null;
  const item=towerCoordinate(one[0]);
  if(!item||item.word!==head||!stableWireRow(one[0]))return null;
  for(const block of fundingBlocks.get(old)){
   const top=blockTop(block);
   if(!top||top[0]&&item.bin-top[0].bin<2n)return null;
  }
  const correction=sumView(income,[head],true),rows=preparedInput(correction);
  if(rows.length!==1||rows[0].n>=0n||towerCoordinate(rows[0])?.word!==head||
     !projectRow(rows[0]).eq(B.BN(head).neg()))return null;
  const restored=sumView(correction,['-'+head],true);
  if(!samePreparedSum(restored,preparedWords.get(one)))return null;
  // Both signs of the correction dominate the old rows by the two-bin
  // proof. The old aligned decimal group and its order are unchanged.
  return sumView(tail,income);
 }
 // A positive wire leaf is bounded by 10^4096 times the tower at
 // the end of its bin. No display projection or page metadata certifies it.
 function positiveFundingBins(words){
  const prepared=preparedInput(words),bins=[];
  for(let i=0;i<words.length;i++){
   const word=words[i];
   if(typeof word!=='string'||/^-?@sum:/.test(word))return null;
   // Reuse an exact singleton round trip already verified by the funding
   // index. A different spelling or prepared alias needs its own proof.
   let row=prepared?.[i];
   if(!row||wireAgreement.get(row)!==true||pack(row)!==word){
    const decoded=rows([word]);
    if(decoded.length!==1||prepared&&(!row||!sameRow(row,decoded[0])))return null;
    row=decoded[0];
   }
   if(row.n<=0n)return null;
   const item=towerCoordinate(row);
   if(item)bins.push(item.bin);
   else{
    const b=roughRowLog(row);
    if(!b||b.hi>10000000000004096n)return null;
    bins.push(lowTowerBound.bin);
   }
  }
  return bins;
 }
 function blockTop(block){
  if(blockTowers.has(block))return blockTowers.get(block);
  let pair=[];
  for(const row of block.rows){
   if(!row.f.size&&row.e<=9000000000000000n)continue;
   const item=towerCoordinate(row);
   if(!item){
    const bounds=roughRowLog(row);
    if(!bounds||bounds.hi>10000000000004096n){pair=null;break;}
    addTop(pair,lowTowerBound);
   }else addTop(pair,item);
  }
  blockTowers.set(block,pair);return pair;
 }
 // A gap of two bins implies a coordinate gap > 1e-12. For x >= 16,
 // d(10^x)/dx > 2e16, so the log10 gap exceeds 20000. Each coefficient
 // lies inside 10^(+/-4096). Even after subtracting one unit of the
 // leading tower, a nonzero rational differs by >= 10^-4096.
 // The remaining <=4096 signed rows cannot change that comparison.
 function fineTowerBin(text){
  const [whole,fraction='']=text.slice(2).split('.');
  return BigInt(whole+fraction.padEnd(15,'0').slice(0,15));
 }
 function separatedLeader(blocks,refineSign=false){
  const pair=[];
  for(const block of blocks){
   const top=blockTop(block);if(!top)return null;
   addTop(pair,top[0]);addTop(pair,top[1]);
  }
  const [best,next]=pair;
  if(!best||best===lowTowerBound)return null;
  if(!next||best.bin-next.bin>=2n)return best;
  if(!refineSign||next.bin<19000000000000n)return null;
  // The debit and its funding can share a coarse bin. At coordinates
  // >= 19 the same separation proof holds at 1e-15. Block summaries
  // contain only two coarse leaders, so revisit ALL rows in tied bins.
  const fine=[];
  for(const block of blocks){
   const top=blockTop(block)[0];
   if(!top||best.bin-top.bin>=2n)continue;
   for(const row of block.rows){
    const item=towerCoordinate(row);
    if(item&&best.bin-item.bin<2n)addTop(fine,{original:item,bin:fineTowerBin(item.word)});
   }
  }
  return fine.length===2&&fine[0].bin-fine[1].bin>=2n?fine[0].original:null;
 }
 // Reject distant scalar quotes without materializing a new Amount. At
 // magnitudes >=19, a gap of 1e-15 in the *decimal wire text* changes the
 // exponent by >23025. The leader's coefficient shifts it by at most 4096.
 // Keep the original search and exact comparison for overlapping prices.
 function prepareTowerPrice(words){
  const list=preparedInput(words);
  if(!list||!list.length||list.length>4096||!extendedRows.get(list)||!W.Core.Amount?.enabled())return null;
  const leader=separatedLeader(fundingBlocks.get(list)||[{rows:list}]);
  if(!leader||leader.row.n<=0n)return null;
  const top=fineTowerBin(leader.word);
  const coarse=leader.bin;
  return cost=>{
   if(cost.sign!==1||cost.layer!==2||!(cost.mag>=16&&cost.mag<=2048))return null;
   const word=String(cost);
   if(!/^ee\d+(?:\.\d+)?$/.test(word))return null;
   const price=fineTowerBin(word);
   if(coarse>=19000000000000n&&price>=19000000000000000n){
    if(abs(top-price)>=2n)return top>price?1:-1;
   }else if(abs(coarse-price/1000n)>=2n)return coarse>price/1000n?1:-1;
   return null;
  };
 }
 function fundingOrder(words,price){return compareFundingPrice(words,price,false);}
 function compareFundingPrice(words,price,refine){
  if(!price||price.length!==1||!W.Core.Amount?.enabled())return null;
  const rows=preparedInput(words),blocks=rows&&fundingBlocks.get(rows);
  if(!blocks||rows.length>4096)return null;
  const decoded=preparedInput(price);
  if(decoded&&decoded.length!==1)return null;
  if(!decoded&&!/^ee\d+(?:\.\d+)?$/.test(price[0]))return null;
  const q=(decoded||prepare(price))[0];
  if(!q||q.n!==1n||q.d!==1n)return null;
  const cost=towerCoordinate(q);if(!cost||cost.row.e!==0n)return null;
  // Refinement certifies the leader against every rival in the tied bins.
  // Keep its original coarse coordinate for the comparison with the quote.
  const best=separatedLeader(blocks,refine);
  if(!best||best.row.n<=0n)return null;
  if(best.word===cost.word){
   const {n,d,e}=best.row,delta=e<0n?n-d*10n**(-e):n*10n**e-d;
   return delta>0n?1:delta<0n?-1:null;
  }
  if(abs(best.bin-cost.bin)>=2n)return best.bin>cost.bin?1:-1;
  // The same fine grid and separation proof as prepareTowerPrice.
  if(refine&&best.bin>=19000000000000n&&cost.bin>=19000000000000n){
   const gap=fineTowerBin(best.word)-fineTowerBin(cost.word);
   if(abs(gap)>=2n)return gap>0n?1:-1;
  }
  return null;
 }
 function fundingBlock(rows){
  const factors=new Set(),words=[];let signs=0,kinds=0,stable=true;
  for(const row of rows){
   factors.add(factorKey(row));const word=pack(row);words.push(word);
   signs|=row.n>0n?1:2;kinds|=isProduct(word)?1:/^-?@ratio:/.test(word)?2:0;
   if(stable&&!stableFundingRow(row))stable=false;
  }
  return {rows,words,factors,signs,kinds,stable,lastKey:rowKey(rows[rows.length-1])};
 }
 function appendFundingBlocks(output,rows){
  let start=0;
  while(rows.length-start>96){output.push(fundingBlock(rows.slice(start,start+64)));start+=64;}
  if(start<rows.length)output.push(fundingBlock(rows.slice(start)));
 }
 function ownFundingWords(values){
  if(ownedFundingWords.has(values)||values.length<32)return values;
  const rows=preparedInput(values);
  if(!rows||!extendedRows.get(rows))return values;
  let blocks=fundingBlocks.get(rows);
  if(!blocks){if(!rows.every(stableFundingRow))return values;blocks=[];appendFundingBlocks(blocks,rows);fundingBlocks.set(rows,blocks);}
  if(!blocks.every(block=>block.stable))return values;
  const words=preparedWords.get(rows);ownedFundingWords.add(words);return words;
 }
 function fundingSum(left,right,inverse){
  const leftBlocks=fundingBlocks.get(left),small=leftBlocks?right:left,blocks=leftBlocks||(!inverse&&fundingBlocks.get(right));
  if(!blocks||small.length>8)return null;
  const incoming=inverse?small.map(negateRow):small,touched=new Set(incoming.map(factorKey));
  // A small left header originally recollects the whole right operand.
  // Preserve the ordering of every multi-row factor group, including
  // decimal carry groups. Only disjoint singleton factors can be skipped.
  const distinct=uniqueFactors.has(leftBlocks?left:right);
  if(!leftBlocks&&distinct)touched.add('[]');
  else if(!leftBlocks){
   const seen=new Set();
   for(const block of blocks)for(const row of block.rows){
    const k=factorKey(row);
    if(seen.has(k))touched.add(k);
    seen.add(k);
   }
  }
  const changedKeys=[...touched];
  const affected=blocks.map(block=>changedKeys.some(key=>block.factors.has(key)));
  const changed=[];
  for(let i=0;i<blocks.length;i++)if(affected[i])for(const row of blocks[i].rows)if(touched.has(factorKey(row)))changed.push(row);
  if(changed.length+incoming.length>256)return null;
  const updates=leftBlocks?collect([...changed,...incoming]):collectAddition(incoming,changed),next=[];let cursor=0;
  for(let i=0;i<blocks.length;i++){
   const block=blocks[i],start=cursor;
   while(cursor<updates.length&&(i===blocks.length-1||rowKey(updates[cursor])<=block.lastKey))cursor++;
   if(!affected[i]&&start===cursor){next.push(block);continue;}
   const rows=affected[i]?block.rows.filter(row=>!touched.has(factorKey(row))):block.rows;
   const merged=rows.concat(updates.slice(start,cursor)).sort((a,b)=>rowKey(a)<rowKey(b)?-1:rowKey(a)>rowKey(b)?1:0);
   appendFundingBlocks(next,merged);
  }
  const length=next.reduce((n,b)=>n+b.rows.length,0);
  if(length>productRowsLimit)return null;
  const view={next,length,distinct:distinct&&singletonProducts(updates),
   kinds:next.reduce((flags,b)=>flags|b.kinds,0),words:null};
  if(length<256)return materializeFunding(view);
  fundingBlocks.set(view,next);
  if(view.distinct)uniqueFactors.add(view);
  return view;
 }
 // Private sums keep their canonical block sequence until an array consumer
 // needs it. A public sum and its mutable copies always remain real arrays.
 // Intern only exact, immutable block sequences. A weak key is the
 // original first block, never a save, a candidate or a payment decision.
 const flatByFirst=new WeakMap();
 function sameBlocks(a,b){
  if(a.length!==b.length)return false;
  for(let i=1;i<a.length;i++){
   const x=a[i],y=b[i];
   if(x===y)continue;
   if(x.rows.length!==y.rows.length||x.lastKey!==y.lastKey)return false;
   for(let j=0;j<x.rows.length;j++){
    const r=x.rows[j],s=y.rows[j];
    if(r!==s&&(!sameRow(r,s)||x.words[j]!==y.words[j]||
       rowLogCertificates.get(r)!==rowLogCertificates.get(s)))return false;
   }
  }
  return true;
 }
 function materializeFunding(view){
  if(view.words)return view.words;
  const next=view.next;
  let entries;
  if(view.length>=256){
   entries=flatByFirst.get(next[0]);
   if(!entries){entries=[];flatByFirst.set(next[0],entries);}
   for(const item of entries)if(item.length===view.length&&item.distinct===view.distinct&&sameBlocks(next,item.next))
    return view.words=item.words;
  }
  const rows=registerRows([].concat(...next.map(b=>b.rows)),[].concat(...next.map(b=>b.words)),
   next.reduce((flags,b)=>flags|b.signs,0),view.kinds);
  if(rows.length>=32){
   fundingBlocks.set(rows,next);
   if(view.distinct)uniqueFactors.add(rows);
  }
  view.words=preparedWords.get(rows);
  if(entries){
   if(entries.length>=6)entries.shift();
   entries.push(view);
  }
  return view.words;
 }
 function viewIdentity(view){
  // Charge exactly the same identity as the flat JSON, including punctuation.
  return numericIdentity('product-inputs',view,()=>'sum|['+view.next.map(block=>{
   if(block.encoded===undefined)block.encoded=JSON.stringify(block.words).slice(1,-1);
   return block.encoded;
  }).join(',')+']');
 }
 function creditFundingTail(words,income,header){
  const rows=preparedInput(words);
  if(!rows||rows.length<256||!extendedRows.get(rows)||!fundingBlocks.has(rows))return null;
  const funded=computeSum(words,income,false,null,true);
  if(Array.isArray(funded))return W.Core.AmountLedger.subtract(funded,header);
  if(!funded.kinds)return W.Core.AmountLedger.subtract(materializeFunding(funded),header);
  return copyPrepared(computeSum(null,header,true,null,false,funded));
 }
 function collectAddition(left,right,limit=productRowsLimit){
  // A short balance often pays a single price. Only the matching factor
  // group can carry. Recollect that whole group in its original order,
  // then splice it into this private array with the streaming merge's <
  // comparison. Keep the original cursor for large or sliced operations.
  if(right.length===1&&left.length<=31&&CanonicalRow.has(right[0])&&right[0].n){
   const key=factorKey(right[0]),result=[],changed=[];
   for(const row of left)(factorKey(row)===key?changed:result).push(row);
   let updates=right;
   if(changed.length){
    changed.push(right[0]);
    updates=collect(changed,limit);
   }
   if(!result.length)return updates===right?right.slice():updates;
   let index=0;
   for(const row of updates){
    const k=rowKey(row);
    while(index<result.length&&rowKey(result[index])<k)index++;
    result.splice(index++,0,row);
   }
   return result;
  }
  return finishSteps(collectAdditionSteps(left,right,limit,false,false));
 }
 function* collectAdditionSteps(left,right,limit,inverse,sliced=true){
  const touched=new Set(),unchanged=[],changed=[],incoming=inverse?[]:right;
  let processed=0;
  for(const row of right){
   touched.add(factorKey(row));
   if(inverse)incoming.push(negateRow(row));
   if(sliced&&++processed%64===0)yield;
  }
  for(const row of left){
   (touched.has(factorKey(row))?changed:unchanged).push(row);
   if(sliced&&++processed%64===0)yield;
  }
  const updates=yield* collectSteps(changed.concat(incoming),limit,sliced);
  if(!unchanged.length)return updates;
  const result=[];let i=0,j=0;
  while(i<unchanged.length&&j<updates.length){
   if(rowKey(unchanged[i])<rowKey(updates[j]))result.push(unchanged[i++]);else result.push(updates[j++]);
   if(sliced&&++processed%64===0)yield;
  }
  return result.concat(unchanged.slice(i),updates.slice(j));
 }
 // Both prepared lists are ordered by exponent and factors, with at most one
 // row per key. Cancel identical signed rationals before allocating the net
 // difference. Independent rows retain the same arithmetic work limit.
 // Calculate digit lengths only after a refusal, using already decoded numerators.
 function maxCoefficientDigits(rows){
  if(!rows)return null;
  let largest=0n;
  for(const row of rows){const n=abs(row.n);if(n>largest)largest=n;}
  return rows.length?String(largest).length:0;
 }
 function describeCapacity(error,operation,left,right){
  const detail=error?.capacityDiagnostic;
  if(!detail)return;
  detail.operation=operation;
  detail.leftTerms=left?.length??null;
  detail.rightTerms=right?.length??null;
  detail.leftMaxDigits=maxCoefficientDigits(left);
  detail.rightMaxDigits=maxCoefficientDigits(right);
  // The session/worker boundary forwards message and code, not custom Error properties.
  const frames=String(new Error().stack||'').split('\n');
  const caller=frames.slice(3,9).map(frame=>{
   const line=frame.trim().replace(/^at /,'');
   return line.split(' (')[0].split(/[\\/]/).pop();
  }).join(' <- ').replace(/["\\\u0000-\u001f]/g,' ')||operation;
  // Startup and save diagnostics retain only the first 500 characters.
  const prefix=error.capacityReason+' [WIS capacity] ';
  detail.caller='';
  detail.caller=caller.slice(0,Math.max(0,500-prefix.length-JSON.stringify(detail).length));
  error.message=prefix+JSON.stringify(detail);
 }
 function capacityFailure(reason,operation,intermediate=null,stage='intermediate'){
  const error=Object.assign(Error(reason),{code:'amount-unresolved',capacityReason:reason,
   capacityDiagnostic:{stage,intermediateTerms:intermediate?.length??0,intermediateMaxDigits:maxCoefficientDigits(intermediate)}});
  if(reason==='Quantity sum term capacity')error.sumTermCapacity=true;
  describeCapacity(error,operation,null,null);
  throw error;
 }
 function finalRows(rows,reason,operation){
  if(rows.length>productRowsLimit)capacityFailure(reason,operation,rows,'result');
  return rows;
 }
 function largeDifference(left,right){
  let i=0,j=0;
  const rows=[];
  while(i<left.length||j<right.length){
   if(i===left.length)rows.push(negateRow(right[j++]));
   else if(j===right.length)rows.push(left[i++]);
   else {
    const a=left[i],b=right[j],x=rowKey(a),y=rowKey(b);
    if(x<y)rows.push(left[i++]);
    else if(x>y)rows.push(negateRow(right[j++]));
    else {
     i++;j++;
     if(a.n!==b.n||a.d!==b.d)rows.push(a,negateRow(b));
    }
   }
   if(rows.length>workingRowsLimit)capacityFailure('Quantity sum term capacity','subtract',rows);
  }
  return preparedWords.get(finalizedRows(finalRows(collect(rows,workingRowsLimit),'Quantity sum term capacity','subtract')));
 }
 // An immediately preceding credit can supply its already canonical sum.
 // Only singleton, unchanged factor groups can bypass the collector. Recollect
 // every row sharing a header factor in original operand order and compare the
 // resulting sequence to the proposed view using exact coefficients and factors.
 function confirmedFundingSum(left,right,known){
  const expected=preparedInput(known);
  // The normal collector can temporarily split each affected 8192-digit
  // coefficient into four rows before compaction. Stay below its 4096 limit.
  if(!expected||left.length>2||right.length<16||right.length>256)return null;
  const touched=new Set(left.map(factorKey)),seen=new Set(),changed=[],updates=[];
  for(const row of right){
   const group=factorKey(row);
   if(touched.has(group)){if(changed.length===8)return null;changed.push(row);}
   else if(seen.has(group))return null;
   else seen.add(group);
  }
  // collectAddition omits disjoint left groups from collect([...overlap,...right]).
  // They are singleton header factors; keep their original, canonical rows.
  const changedFactors=new Set(changed.map(factorKey)),overlap=[];
  for(const row of left)(changedFactors.has(factorKey(row))?overlap:updates).push(row);
  updates.push(...collect([...overlap,...changed]));
  updates.sort((a,b)=>rowKey(a)<rowKey(b)?-1:rowKey(a)>rowKey(b)?1:0);
  if(expected.length!==right.length-changed.length+updates.length)return null;
  let i=0,j=0;
  for(const row of expected){
   while(i<right.length&&touched.has(factorKey(right[i])))i++;
   const actual=j<updates.length&&(i===right.length||rowKey(updates[j])<rowKey(right[i]))?updates[j++]:right[i++];
   if(actual!==row&&(actual.n!==row.n||actual.d!==row.d||rowKey(actual)!==rowKey(row)))return null;
  }
  return preparedWords.get(expected);
 }
 // A large plain funding tail with a few denominators may be impossible
 // to fold into one shared-denominator representation. Index its immutable
 // rows in the two orders used by compactGroupSteps and cancelWidePairs.
 const plainIndices=new WeakMap();
 function plainIndex(list){
  if(plainIndices.has(list))return plainIndices.get(list);
  let index=null;
  if(list.every((r,i)=>!r.f.size&&(!i||rowKey(list[i-1])<rowKey(r)))){
   const byExponent=list.slice().sort((a,b)=>a.e<b.e?-1:a.e>b.e?1:0);
   const ranked=list.map(row=>({row,order:coefficientOrderOf(row)})).sort((a,b)=>a.order>b.order?-1:a.order<b.order?1:0);
   index={byExponent,ranked};
  }
  plainIndices.set(list,index);
  return index;
 }
 // Prove the existing compactor must decline. A closed group cannot be
 // reached by any later exponent. Never publish a prefix as the result.
 function cannotFold(sorted,index){
  if(index.stop!==undefined)return true;
  let d=index.denominator;
  if(d===undefined){
   d=1n;
   for(const r of sorted)if(r.d!==1n&&d%r.d){
    d=d/gcd(d,r.d)*r.d;
    if(d>=coefficientLimit)return true;
   }
   index.denominator=d;
  }
  let value=0n,anchor=0n;
  for(let i=0;i<Math.min(sorted.length,256);i++){
   const r=sorted[i],n=r.n*(d/r.d),gap=r.e-anchor;
   if(abs(n)>=coefficientLimit){index.stop=i;return true;}
   if(!value||gap>2048n){
    if(value&&abs(value)>=coefficientLimit&&value%10n&&abs(value)/gcd(abs(value),d)>=coefficientLimit){index.stop=i;return true;}
    anchor=r.e;value=n;
   }else{
    if(BigInt(String(n).length)+gap>4096n)return false;
    value+=n*10n**gap;
   }
  }
  return false;
 }
 function insertion(list,before){
  let l=0,h=list.length;
  while(l<h){const m=(l+h)>>1;if(before(list[m]))h=m;else l=m+1;}
  return l;
 }
 // A page is owned by its immutable numeric rows. Replace only pages
 // touched by a wire edit. The flat arrays remain the public/save format.
 function editPlainPages(base,edits){
  let blocks=fundingBlocks.get(base);
  if(!blocks){blocks=[];appendFundingBlocks(blocks,base);fundingBlocks.set(base,blocks);}
  const next=[];let at=0;
  for(let i=0;i<blocks.length;i++){
   const b=blocks[i];
   if(at===edits.length||i+1<blocks.length&&edits[at].key>b.lastKey){next.push(b);continue;}
   const rows=b.rows.slice();
   while(at<edits.length&&(i+1===blocks.length||edits[at].key<=b.lastKey)){
    const {key,row,remove}=edits[at++];
    const offset=insertion(rows,x=>rowKey(x)>=key);
    rows.splice(offset,remove?1:0,...(row?[row]:[]));
   }
   appendFundingBlocks(next,rows);
  }
  const result=registerRows([].concat(...next.map(b=>b.rows)),[].concat(...next.map(b=>b.words)),
   next.reduce((s,b)=>s|b.signs,0),next.reduce((s,b)=>s|b.kinds,0));
  fundingBlocks.set(result,next);
  return result;
 }
 function mayCancel(a,b){
  return a&&b&&a.order-b.order<=1n&&(a.row.n<0n)!==(b.row.n<0n)&&finishSteps(cancelWidePairs([a.row,b.row]));
 }
 // Equal orders can change the stable sort when terms are prepended.
 // Certify all possible neighbours, independent of input order. Dense
 // bands fall back to the full collector instead of quadratic pair work.
 function isolatedEntry(ranked,pos,entry,after){
  for(let i=pos-1;i>=0&&ranked[i].order-entry.order<=1n;i--){
   if(pos-i>16||mayCancel(ranked[i],entry))return false;
  }
  if(after)for(let i=pos;i<ranked.length&&entry.order-ranked[i].order<=1n;i++){
   if(i-pos>=16||mayCancel(entry,ranked[i]))return false;
  }
  return true;
 }
 function noCancellation(index){
  if(index.separated!==undefined)return index.separated;
  const ranked=index.ranked;
  for(let i=1;i<ranked.length;i++)if(!isolatedEntry(ranked,i,ranked[i],false))return index.separated=false;
  return index.separated=true;
 }
 function stablePlainPages(list){
  const index=plainIndex(list);
  if(!index||!cannotFold(index.byExponent,index)||!noCancellation(index))return false;
  for(const block of fundingBlocks.get(list)){
   if(block.wireStable===undefined)block.wireStable=block.rows.every(stableWireRow);
   if(!block.wireStable)return false;
  }
  return true;
 }
 // A mixed rational purse can have several denominators at one exponent.
 // The existing plain index assumes a unique exponent. Keep a second,
 // private index for *already separated* canonical rows, in wire order.
 const splitIndices=new WeakMap();
 // A replay decodes into a new array. Reuse pages only for identical
 // immutable row owners. Each entry retains at most 64 ordinary rows.
 const decodedPages=new Map();
 function exponentPage(rows){
  const first=rows[0],cached=decodedPages.get(first);
  if(cached&&rows.length===cached.block.rows.length&&rows.every((r,i)=>r===cached.block.rows[i]))return cached;
  const slots=new Map();
  for(let i=0;i<rows.length;i++){
   if(slots.has(rows[i].d))return null;
   slots.set(rows[i].d,i);
  }
  const block=fundingBlock(rows);
  // A reduced sum wider than the wire proves that this exponent needs
  // separate denominators AND that the whole group's LCM cannot fit.
  // Do not infer this from the size of an intermediate fraction alone.
  let wide=false;
  if(rows.length>1&&rows.length<=64&&rows.some(r=>r.d>=bigDenominator)){
   let sum=rows[0];
   for(let i=1;i<rows.length;i++){
    const r=rows[i];
    sum=addReduced(sum.n,sum.d,r.n,r.d);
    if(sum.d>=digitBound(8192)||abs(sum.n)>=digitBound(8192))break;
   }
   wide=sum.d>=coefficientLimit;
  }
  const page={block,slots,wide};
  if(rows.length<=64){
   if(decodedPages.size>=128)decodedPages.delete(decodedPages.keys().next().value);
   decodedPages.set(first,page);
  }
  return page;
 }
 // Compact short adjacent fractions at one decimal exponent, exactly.
 // No decimal rounding, sign cancellation or movement across exponents.
 // Recollect and verify the new wire order independently. An exponent
 // may be compactable even when it has no reusable wide proof.
 function exactFractionArchive(values){
  const list=preparedInput(values);
  if(!list||list.length<128||!W.Core.Amount?.enabled()||rowKinds.get(list)!==2)return null;
  if(list.some(r=>r.f.size))return null;
  // Give larger purses more room for exact adjacent sums. These
  // bounds limit intermediate work; no coefficient is truncated.
  const bound=digitBound(list.length>=1024?1536:list.length>=512?768:384),out=[];
  let acc=null;
  for(const row of list){
   if(acc&&acc.e===row.e&&acc.d!==1n&&row.d!==1n&&acc.d<bound&&row.d<bound&&
      abs(acc.n)<bound&&abs(row.n)<bound&&(row.n<0n)===(acc.n<0n)){
    const {n,d}=addReduced(acc.n,acc.d,row.n,row.d);
    if(d<bound&&abs(n)<bound&&n%10n!==0n){
     acc=canonicalReduced(acc,n,d,false);
     continue;
    }
   }
   if(acc)out.push(acc);
   acc=row;
  }
  out.push(acc);
  if(out.length+8>list.length)return null;
  const result=finalizedRows(collect(out));
  if(result.length+8>list.length||!result.every(stableWireRow)||!sameSequence(result,collect(result)))return null;
  const words=preparedWords.get(result);
  return {words,exact:true,errorWords:[],resultTerms:result.length};
 }
 function splitIndex(list){
  if(splitIndices.has(list))return splitIndices.get(list);
  if(!list.some(r=>r.d>=bigDenominator)||!list.some((r,i)=>i&&r.e===list[i-1].e))return null;
  const groups=new Map();
  let witness=false;
  for(let i=0;i<list.length;){
   const row=list[i],key=rowKey(row);
   let end=i+1;
   while(end<list.length&&rowKey(list[end])===key)end++;
   if(row.f.size||abs(row.e)>10000000n||i&&rowKey(list[i-1])>=key||groups.size>=1365)return null;
   if(end-i>512)return null;
   const page=exponentPage(list.slice(i,end));
   if(!page)return null;
   groups.set(key,page);if(page.wide)witness=true;i=end;
  }
  if(!witness)return null;
  splitIndices.set(list,groups);
  return groups;
 }
 function splitFundingSum(base,delta,inverse,prepend){
  const groups=splitIndex(base);
  if(!groups)return null;
  const changed=new Map(),front=[],back=[];
  for(const item of delta){
   let row=inverse?negateRow(item):item;
   const key=rowKey(row);
   if(changed.has(key)||abs(row.e)>10000000n)return null;
   const page=groups.get(key),pos=page?.slots.get(row.d);
   const rows=page?page.block.rows.slice():[];
   if(pos!==undefined){
    const old=rows[pos],{n,d}=addReduced(old.n,old.d,row.n,row.d);
    if(abs(n)>=coefficientLimit||n&&n%10n===0n)return null;
    row=n?canonicalReduced(old,n,d,false):null;
    rows.splice(pos,1);
   }
   if(row){
    if(prepend){rows.unshift(row);front.push(row);}
    else if(pos===undefined){rows.push(row);back.push(row);}
    else rows.splice(pos,0,row);
   }
   if(rows.length>512)return null;
   const next=rows.length?exponentPage(rows):null;
   if(rows.length&&!next)return null;
   changed.set(key,next);
  }
  // A denominator reduction can collide with another denomination.
  // exponentPage rejected such edits. Require an untouched witness so
  // the first pass still fails for the exact input, before any carry.
  let witnessed=false;
  for(const [key,page] of groups)if(page.wide&&!changed.has(key)){witnessed=true;break;}
  if(!witnessed||groups.size+changed.size>1365)return null;
  const next=new Map(groups);
  for(const [key,page] of changed)if(page)next.set(key,page);else next.delete(key);
  const ordered=new Map([...next].sort(([a],[b])=>a<b?-1:a>b?1:0));
  const blocks=Array.from(ordered.values(),p=>p.block);
  const signs=blocks.reduce((s,b)=>s|b.signs,0);
  if(signs===3){
   // cancelWidePairs uses stable magnitude ties BEFORE the wire sort.
   const input=front.slice();
   for(const [key,old] of groups){
    if(!changed.has(key))input.push(...old.block.rows);
    else{
     const rows=changed.get(key)?.block.rows;
     if(rows)for(const r of rows)if(!front.includes(r)&&!back.includes(r))input.push(r);
    }
   }
   input.push(...back);
   if(finishSteps(cancelWidePairs(input)))return null;
  }
  const result=registerRows([].concat(...blocks.map(b=>b.rows)),[].concat(...blocks.map(b=>b.words)),
   signs,blocks.reduce((s,b)=>s|b.kinds,0));
  fundingBlocks.set(result,blocks);
  splitIndices.set(result,ordered);
  return preparedWords.get(result);
 }
 function sparsePlainSum(left,right,inverse){
  const prepend=right.length>left.length,base=prepend?right:left,delta=prepend?left:right;
  if(base.length<64||delta.length>8||prepend&&inverse||!extendedRows.get(base)||delta.some((r,i)=>r.f.size||i&&r.e===delta[i-1].e))return null;
  if(rowKinds.get(base)===2){
   const split=splitFundingSum(base,delta,inverse,prepend);
   if(split)return split;
  }
  if(base.length<256)return null;
  const index=plainIndex(base);
  if(!index||!noCancellation(index))return null;
  // Removing a row preserves pair separation. Only new rows need checks.
  const sorted=index.byExponent.slice(),ranked=index.ranked.slice(),edits=[];
  let first=base.length,sameDenominators=true;
  for(const item of delta){
   let r=inverse?negateRow(item):item;
   const key=rowKey(r),at=insertion(sorted,v=>v.e>=r.e);
   first=Math.min(first,at);
   const existing=sorted[at],remove=existing?.e===r.e;
   if(remove){
    const {n,d}=addReduced(existing.n,existing.d,r.n,r.d);
    sorted.splice(at,1);
    const order=coefficientOrderOf(existing);
    let pos=insertion(ranked,v=>v.order<=order);
    while(ranked[pos]?.order===order&&ranked[pos].row!==existing)pos++;
    if(ranked[pos]?.row!==existing)return null;
    ranked.splice(pos,1);
    if(!n){edits.push({key,remove});if(existing.d!==1n)sameDenominators=false;continue;}
    if(abs(n)>=coefficientLimit||d>=coefficientLimit||n%10n===0n)return null;
    r=canonical({n,d,e:r.e,f:emptyFactors});
    if(rowKey(r)!==key)return null;
   }
   if(r.d!==(remove?existing.d:1n))sameDenominators=false;
   edits.push({key,row:r,remove});
   sorted.splice(at,0,r);
   const order=coefficientOrderOf(r),rank=insertion(ranked,v=>v.order<=order);
   const entry={row:r,order};
   if(!isolatedEntry(ranked,rank,entry,true))return null;
   ranked.splice(rank,0,entry);
  }
  const updated={byExponent:sorted,ranked,separated:true};
  if(sameDenominators){
   updated.denominator=index.denominator;
   if(index.stop!==undefined&&first>index.stop)updated.stop=index.stop;
  }
  if(!cannotFold(sorted,updated))return null;
  edits.sort((a,b)=>a.key<b.key?-1:a.key>b.key?1:0);
  const result=editPlainPages(base,edits);
  plainIndices.set(result,updated);
  return preparedWords.get(result);
 }
 function sumView(a,b,inverse=false,known=null){
  return computeSum(a,b,inverse,known,false);
 }
 function computeSum(a,b,inverse,known,defer,view=null){
  let left,right;
  try{
   left=view||prepare(a);right=prepare(b);
   // A cancelled head contributes no rows. Keep the certified page and
   // its index intact. Public mutable results are still copied by callers.
   if(!view&&!inverse&&!left.length&&indexedTails.has(b)&&W.Core.Amount?.enabled())return b;
   if(left.length+right.length>4096){
    if(inverse)return largeDifference(view?preparedInput(materializeFunding(view)):left,right);
    const rows=finalRows(collectAddition(left,right,workingRowsLimit),'Quantity sum term capacity','add');
    return preparedWords.get(finalizedRows(rows));
   }
   const memo=mathWorkMemo('amount-product-sum-views'),key=inverse+'|'+(view?viewIdentity(view):proofIdentity(left))+'|'+proofIdentity(right);
   if(memo?.has(key)){
    const hit=memo.get(key);
    return defer||Array.isArray(hit)?hit:materializeFunding(hit);
   }
   let words=!view&&W.Core.Amount?.enabled()&&sparsePlainSum(left,right,inverse)||
    fundingSum(left,right,inverse)||known&&!inverse&&confirmedFundingSum(left,right,known);
   if(!words){
    if(view)left=preparedInput(materializeFunding(view));
    if(C.isWorkActive()&&left.length+right.length>=256){
     const rows=C.task('amount-sum-collect|'+key,()=>collectAdditionSteps(left,right,productRowsLimit,inverse));
     words=preparedWords.get(finalizedRows(rows.slice()));
    }else words=preparedWords.get(finalizedRows(collectAddition(left,inverse?right.map(negateRow):right)));
   }
   if(memo)memo.set(key,words);
   return defer||Array.isArray(words)?words:materializeFunding(words);
  }catch(error){describeCapacity(error,inverse?'subtract':'add',view&&error.capacityReason?preparedInput(materializeFunding(view)):left,right);throw error;}
 }
 function appendArithmeticRow(result,row,limit=productRowsLimit,reduced=false){
  const value=reduced&&!CanonicalRow.has(row)?canonicalReduced(row,row.n,row.d,true):canonical(row,true);
  if(Array.isArray(value))result.push(...value);else result.push(value);
  if(result.length>limit)capacityFailure('Quantity product term capacity','collect',result);
 }
 function combine(a,b,inverse=false){const f=!b.f.size?a.f:!a.f.size&&!inverse?b.f:new Map(a.f);if(f!==a.f&&f!==b.f)for(const [k,v]of b.f)f.set(k,(f.get(k)||0n)+(inverse?-v:v));return {n:a.n*(inverse?b.d:b.n),d:a.d*(inverse?abs(b.n):b.d),e:a.e+(inverse?-b.e:b.e),f};}
 function* multiplyBlocks(left,right){
  let retained=[],block=[],pairs=0;
  for(const x of left)for(const y of right){
   const term=canonical(combine(x,y),true);
   const count=Array.isArray(term)?term.length:1;
   if(block.length+count>productRowsLimit){
    retained=yield* collectSteps(retained.concat(block),workingRowsLimit,C.isWorkActive());
    block=[];
   }
   if(Array.isArray(term))block.push(...term);else block.push(term);
   if(++pairs%16===0)yield;
  }
  const rows=yield* collectSteps(retained.concat(block),workingRowsLimit,C.isWorkActive());
  return preparedWords.get(finalizedRows(finalRows(rows,'Quantity product term capacity','multiply')));
 }
 function multiply(a,b){
  let left,right;
  try{
   left=prepare(a);right=prepare(b);const pairs=left.length*right.length;
   if(pairs>productPairLimit)capacityFailure('Quantity product expansion capacity','multiply');
   // An 8192-digit numerator splits into at most four 2048-digit rows.
   if(pairs>productRowsLimit/4){
    const key='quantity-multiply|'+proofIdentity(left)+'|'+proofIdentity(right);
    return copyPrepared(C.task(key,()=>multiplyBlocks(left,right)));
   }
   const result=[];
   for(const x of left)for(const y of right)appendArithmeticRow(result,combine(x,y));
   return copyPrepared(preparedWords.get(finalizedRows(collect(result))));
  }catch(error){describeCapacity(error,'multiply',left,right);throw error;}
 }
 function quotientRows(left,denominator){
  const result=[];
  for(const x of left)appendArithmeticRow(result,combine(x,denominator,true));
  return collect(result);
 }
 // A non-terminating monomial cannot equal its projected decimal. Multiple
 // rows also require the full logarithm. Keep terminating and scalar cases
 // on the ordinary Amount path, including all of its rounding decisions.
 function prepareFormulaQuotient(a,b){
  if(!a.length||a.length>64||b.length!==1||b[0].length>1536||
     !/^[1-9]\d*e-?\d{1,32}$/.test(b[0]))return null;
  // The single-row proof skips decimal projection, so restrict its input.
  // A sum with multiple surviving rows never projects before logSteps.
  // Use exactly the ledger's decoder, collection and sign proof for mixtures
  // of ratios, decimal terms and signed towers, including cancellation.
  if(a.length===1&&(a[0].length>1536||!/^[1-9]\d*e-?\d{1,12}$/.test(a[0])))return null;
  const right=prepare(b),left=prepare(a);
  if(right.length!==1||right[0].n<=0n||!left.length)return null;
  const rows=quotientRows(left,right[0]);
  if(!rows.length||rows.length>64)return null;
  if(rows.length===1){
   const r=rows[0];
   if(a.length!==1||r.d===1n||r.f.size||abs(r.n)>=digitBound(1536)||abs(r.e)>1000000000000n)return null;
  }
  const words=preparedWords.get(finalizedRows(rows));
  if(scalarBounds(words)!==null||sign(words)!==1)return null;
  return words;
 }
 function divide(a,b){
  let left,right;
  try{
   right=prepare(b);
   if(right.length!==1||!right[0].n)fail('Quantity quotient requires a single confirmed monomial','amount-unresolved');
   if(right[0].n<0n)fail('Quantity quotient denominator negative');
   left=prepare(a);
   return copyPrepared(preparedWords.get(finalizedRows(quotientRows(left,right[0]))));
  }catch(error){describeCapacity(error,'divide',left,right);throw error;}
 }
 // Completed proofs of numeric atoms contain only immutable integer bounds.
 // They have no state, source, policy, callback or candidate owner in the key.
 const logCertificates=compactCache?createLiteralCache(1024,null,524288):createLiteralCache();
 function numericLog(c,key,factory){
  if(c!==C.context(c.places))fail('Numeric logarithm context invalid');
  const id=c.places+'|'+key;
  const prior=logCertificates.get(id);
  if(prior)return prior;
  const result=C.task('amount-numeric-log|'+id,factory);if(result==null)return result;
  const interval=result.log||result;if(typeof interval.lo!=='bigint'||typeof interval.hi!=='bigint'||interval.lo>interval.hi)fail('Numeric logarithm certificate invalid');
  const bounds=Object.freeze({lo:interval.lo,hi:interval.hi}),value=result.log?Object.freeze({log:bounds,negative:result.negative}):bounds;
  const bytes=id.length+String(bounds.lo).length+String(bounds.hi).length;
  logCertificates.set(id,value,bytes);
  return value;
 }
 // Split a decimal exponent into an exact integer power and a bounded
 // fractional power. Keep the established transcendental kernel unchanged.
 function coordinatePower10(c,a){return C.task('amount-coordinate-pow10|'+c.places+'|'+a.lo+'/'+a.hi,function*(){
  const k=a.lo>=0n?a.lo/c.scale:-((-a.lo+c.scale-1n)/c.scale);
  if(k< -2048n||k>2048n||a.hi-a.lo>c.scale)fail('Product exponent coordinate capacity','amount-unresolved');
  const fraction=c.sub(a,c.fraction(k)),residual=yield ()=>c.pow10(fraction),factor=10n**abs(k);
  return k>=0n?c.times(residual,factor):c.div(residual,c.fraction(factor));
 });}
 function atomLog(text,c){return numericLog(c,'atom|'+text,()=>atomLogSteps(text,c));}
 function* atomLogSteps(text,c){
  const v=B.BN(text),literal=/^(-?)(\d+)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.test(text);
  if(literal||v.layer===0){const row=atom(literal?text:String(v.mag));if(row.f.size)fail('Product scalar logarithm unresolved','amount-unresolved');const log=yield ()=>c.logFraction(row.n,row.d),ln10=yield ()=>c.logFraction(10n,1n);return c.add(c.fraction(row.e),c.div(log,ln10));}
  if(v.layer!==1&&(v.layer!==2||Math.abs(v.mag)>2048))throw Object.assign(Error('Product logarithm outside certified coordinate capacity'),{code:'amount-unresolved',capacity:true,factor:text,layer:v.layer,magnitude:v.mag});
  const coordinate=atom(String(Math.abs(v.mag)));if(coordinate.f.size)fail('Product coordinate unresolved','amount-unresolved');
  const q=coordinate.e<0n?{n:coordinate.n,d:coordinate.d*10n**(-coordinate.e)}:{n:coordinate.n*10n**coordinate.e,d:coordinate.d};
  let log=v.layer===1?c.fraction(q.n,q.d):yield ()=>coordinatePower10(c,c.fraction(q.n,q.d));if(v.mag<0)log={lo:-log.hi,hi:-log.lo};return log;
 }

 function numericIdentity(namespace,value,encode,ownerMemo){
  const memo=ownerMemo||C.memo('numeric-identities|'+namespace);
  let data=memo.get('ids');
  if(!data){
   // Only optional results may evict. Proof tasks must find the same
   // input after suspension. A hot result hit only moves a list node.
   const keys=ownerMemo?createLiteralCache(512,null,8388608,1048576):new Map();
   data={values:new WeakMap(),keys,characters:0,next:ownerMemo?0n:0};
   memo.set('ids',data);
  }
  let id=data.values.get(value);
  if(id!==undefined)return id;
  const key=encode();
  id=data.keys.get(key);
  if(id===undefined){
   if(!ownerMemo&&(data.keys.size>=131072||data.characters+key.length>67108864))fail('Private numeric identity capacity','amount-unresolved');
   id=++data.next;
   if(ownerMemo){
    data.keys.set(key,id,key.length);
    data.characters=data.keys.characters;
   }else{
    data.keys.set(key,id);
    data.characters+=key.length;
   }
  }
  data.values.set(value,id);
  return id;
 }
 function proofIdentity(value){return numericIdentity('product-inputs',value,()=>{if(!Array.isArray(value))return 'row|'+pack(value);const words=preparedWords.get(value)||value.map(pack);return 'sum|'+(inputKey(words)??JSON.stringify(words));});}
 // One completed prefix per kind within this private numeric owner. Never
 // publish a partial row, or add the tail to a differently rounded seed.
 const productPrefixes=Symbol('product-prefixes');
 function prefixOwner(f){return f.size>=4&&C.hasMemoScope()?C.memo(productPrefixes):null;}
 function rowLog(row,c){
  const old=W.Core.Amount?.enabled()?rowLogCertificates.get(row):null;
  if(old?.context===c)return old.value;
  const value=numericLog(c,'monomial|'+pack(row),function*(){
   let out=c.fraction(row.e);
   const coefficient=yield ()=>c.logFraction(abs(row.n),row.d),ln10=yield ()=>c.logFraction(10n,1n);
   out=c.add(out,c.div(coefficient,ln10));
   // A completed atom certificate is immutable and belongs to this exact
   // precision. Cold children still suspend outside the parent iterator.
   const prefix=c.places+'|atom|',owner=prefixOwner(row.f);
   const last=owner?.get('fine'),seed=out,steps=owner?[]:null;
   let shared=last?.context===c&&last.seed.lo===seed.lo&&last.seed.hi===seed.hi;
   let hits=0;
   for(const [text,count]of row.f){
    const step=shared&&last.steps[steps.length];
    if(step&&step.text===text&&step.count===count){
     steps.push(step);out=step.value;
    }else{
     shared=false;
     const cached=logCertificates.get(prefix+text);
     const part=cached||(yield ()=>atomLog(text,c));
     out=c.add(out,c.times(part,count));
     if(steps)steps.push({text,count,value:out});
     if(!cached)continue;
    }
    if(++hits===8){hits=0;yield;}
   }
   if(owner)owner.set('fine',{seed,context:c,steps});
   return out;
  });
  if(W.Core.Amount?.enabled()){
   const floor=n=>n>=0n?n/c.scale:-((-n+c.scale-1n)/c.scale),ceil=n=>-floor(-n);
   invalidateProofBlocks(row);
   rowLogCertificates.set(row,Object.freeze({context:c,value,bounds:Object.freeze({lo:floor(value.lo),hi:ceil(value.hi)})}));
  }
  return value;
 }
 // Certified constants enclosing10^(j/16), with integer six-decimal
 // numerators. Binary search and exact sixteenth powers prove every endpoint;
 // no floating transcendental estimate enters these discard bounds.
 const roughTowerScale=1000000n,roughTowerGrid=Object.freeze(Array.from({length:17},(_,j)=>{
  const target=10n**BigInt(j)*roughTowerScale**16n;let lo=roughTowerScale,hi=10n*roughTowerScale+1n;
  while(hi-lo>1n){const mid=(lo+hi)/2n;if(mid**16n<=target)lo=mid;else hi=mid;}
  return Object.freeze({lo,hi:lo**16n===target?lo:lo+1n});
 }));
 function roughTowerLog(value,tight=false,scaleExponent){
  const m=/^(\d+)(?:\.(\d*))?$/.exec(String(Math.abs(value.mag)));if(!m)return null;
  const denominator=10n**BigInt((m[2]||'').length),n=BigInt(m[1]+(m[2]||'')),k=n/denominator,remaining=n-k*denominator,factor=10n**(scaleExponent??k);
  let lo,hi;if(!remaining)lo=hi=factor;else{const bin=Number(remaining*16n/denominator),lower=roughTowerGrid[bin],upper=roughTowerGrid[bin+1];lo=factor*lower.lo/roughTowerScale;hi=(factor*upper.hi+roughTowerScale-1n)/roughTowerScale;}
  if(tight&&remaining){
   // Convexity puts 10^r below the chord 1+9r and above both endpoint
   // tangents. 2 < ln(10) < 3 makes these rational lower bounds outward.
   const chord=(factor*(denominator+9n*remaining)+denominator-1n)/denominator;
   const nearLow=factor*(denominator+2n*remaining)/denominator;
   const nearHigh=10n*factor*(denominator-3n*(denominator-remaining))/denominator;
   if(chord<hi)hi=chord;
   if(nearLow>lo)lo=nearLow;
   if(nearHigh>lo)lo=nearHigh;
  }
  return value.mag<0?{lo:-hi,hi:-lo}:{lo,hi};
 }
 const decimalAtomPattern=/^(-?)(\d+)(?:\.(\d*))?(?:e([+-]?\d+))?$/i;
 // The same layer-two literal can occur in many different signed rows.
 // Only complete canonical spellings are stable keys. Keep tight enclosures
 // separate, and do not reuse them for the rescaled sparse-logarithm proof.
 const towerEnclosures=[createLiteralCache(512,null,262144),createLiteralCache(512,null,262144)];
 function roughAtomLog(text){return boundedAtomLog(text,false);}
 function boundedAtomLog(text,tight){const m=decimalAtomPattern.exec(text);if(m){const n=BigInt(m[2]+(m[3]||''));if(!n)return null;const e=BigInt(m[4]||0)-BigInt((m[3]||'').length),digits=String(n).length;return {lo:e+BigInt(digits-1),hi:e+BigInt(digits)};}
  // Coarse integer bounds need at most4097 digits here; even the512-place
  // cutoff product stays below the8192-digit proof capacity. Fine logarithms
  // retain their existing2048 coordinate limit.
  const cache=typeof text==='string'&&text.length<=96&&text.startsWith('ee')?towerEnclosures[tight?1:0]:null;
  const prior=cache?.get(text);
  if(prior)return prior;
  const value=B.BN(text);
  if(value.layer!==2||Math.abs(value.mag)>4096)return null;
  const bounds=roughTowerLog(value,tight);
  if(bounds&&cache&&String(value)===text){
   // A short substring may otherwise pin an entire archive in the VM.
   const key=text.split('').join('');
   cache.set(key,Object.freeze(bounds),key.length+2*(Math.ceil(Math.abs(value.mag))+3));
  }
  return bounds;
 }
 function roughFactorLog(factors){
  if(roughFactors.has(factors))return roughFactors.get(factors);
  const owner=prefixOwner(factors),steps=owner?[]:null;
  let previous=owner?.get('rough'),lo=0n,hi=0n;
  for(const text of factors.keys()){
   const count=factors.get(text),step=previous&&previous[steps.length];
   if(step&&step.text===text&&step.count===count){
    lo=step.lo;hi=step.hi;steps.push(step);continue;
   }
   previous=null;
   const b=roughAtomLog(text);
   if(!b){roughFactors.set(factors,null);return null;}
   if(count===1n){lo+=b.lo;hi+=b.hi;}
   else if(count===-1n){lo-=b.hi;hi-=b.lo;}
   else if(count>0n){lo+=count*b.lo;hi+=count*b.hi;}
   else {lo+=count*b.hi;hi+=count*b.lo;}
   if(steps)steps.push({text,count,lo,hi});
  }
  if(owner)owner.set('rough',steps);
  const result=Object.freeze({lo,hi});roughFactors.set(factors,result);return result;
 }
 function roughRowLog(row){if(roughRows.has(row))return roughRows.get(row);const factors=roughFactorLog(row.f);if(!factors)return null;const digits=String(abs(row.n)).length-String(row.d).length,result=Object.freeze({lo:row.e+BigInt(digits-1)+factors.lo,hi:row.e+BigInt(digits+1)+factors.hi});roughRows.set(row,result);return result;}
 // Exact coarse powers-of-ten enclosures of complete signed sums. A
 // separated positive anchor can dominate all negative rows; overlapping
 // ranges deliberately provide no comparison result.
 function positiveRowRange(r){
   let lo=null,hi=null,negative=null,positives=0,negatives=0,unknown=false;
   for(const row of r){const b=roughRowLog(row);if(!b){unknown=true;break;}if(row.n>0n){positives++;lo=lo===null||b.lo>lo?b.lo:lo;hi=hi===null||b.hi>hi?b.hi:hi;}else{negatives++;negative=negative===null||b.hi>negative?b.hi:negative;}}
   let out=null;
   if(!unknown&&positives&&(negative===null||lo>negative+BigInt(String(negatives).length)))out=Object.freeze({lo:lo-(negative===null?0n:1n),hi:hi+BigInt(String(positives).length)});
   return out;
 }
 function positiveRange(values){
  const prior=PreparedWords.range(values);
  if(prior)return prior;
  const r=prepare(values);
  const out=FinalizedRows.range(r);
  // Encoded inputs are immutable own string data, validated before reaching
  // here. Frozen accessors and detached mutable copies never inherit trust.
  if(PreparedWords.encoded(values)!==undefined||values===preparedWords.get(r))PreparedWords.saveRange(values,out);
  return out;
 }
 // Directed significand intervals for exact rational rows. Comparing an
 // inverse probe must not first construct a thousands-digit difference.
 // No stored value is rounded: overlap always returns to the exact comparator.
 // Bound a short, ordinary ledger on the 64-place grid used by the
 // scalar proofs. Keep signed rows and denominators, including remainders.
 function scalarBounds(values){
  if(values.length===1&&values[0].length>64&&!preparedInput(values)){
   const decimal=/^([1-9]\d*)e(-?\d{1,12})$/.exec(values[0]);
   if(decimal&&Math.abs(Number(decimal[2])+decimal[1].length-1)>32)return null;
  }
  if(!values.length||values.length>8)return null;
  if(values.length===1&&values[0].length<=64){
   const m=/^([1-9]\d*)e(-?\d{1,2})$/.exec(values[0]);
   if(m){
    const shift=64+Number(m[2]);
    if(shift>=0&&shift+m[1].length<=97){
     const v=BigInt(m[1])*10n**BigInt(shift);
     return {lo:v,hi:v};
    }
   }
  }
  const rows=prepare(values);
  if(!rows.length||rows.length>8||rows.some(row=>row.f.size||row.e>128n||row.e< -128n))return null;
  const orders=rows.map(rationalMagnitude);
  const order=orders.reduce((a,b)=>a>b?a:b);
  if(order< -32n||order>32n)return null;
  const {lo,hi}=finishSteps(rationalBoundSteps(rows,64n+order,orders));
  return lo>0n?{lo,hi}:null;
 }
 // A factor-free row already visited by positiveRowRange has the
 // decimal order used by rationalBoundSteps exactly at rough.lo + 1.
 function rationalMagnitude(row){
  const rough=roughRows.get(row);
  return rough&&!row.f.size?rough.lo+1n:row.e+BigInt(String(abs(row.n)).length-String(row.d).length);
 }
 function rationalRange(rows){
  const previous=FinalizedRows.rational(rows);
  if(previous!==undefined)return previous;
  const remember=value=>{const result=value&&Object.freeze(value);FinalizedRows.saveRational(rows,result);return result;};
  if(!rows.length||rows.some(row=>row.f.size))return remember(null);
  const range=signedRationalBounds(rows,24n);
  return remember(range.lo>0n?range:null);
 }
 // All rows are plain fractions with <=2048-digit coefficients. Working
 // relative to the largest order keeps non-remote shifts in [-2047,6143]
 // even at 4096 places, independent of the absolute resource exponent.
 function signedRationalBounds(rows,places){return finishSteps(rationalBoundSteps(rows,places));}
 function* rationalBoundSteps(rows,places,knownOrders=null){
  const orders=knownOrders||rows.map(rationalMagnitude);
  const order=orders.reduce((a,b)=>a>b?a:b);let lo=0n,hi=0n;
  for(let i=0;i<rows.length;i++){
   if(i&&i%32===0)yield;
   const row=rows[i];
   // |row| < 10^(orders[i]+1). Remote terms remain enclosed,
   // including their signs; they are never deleted from the balance.
   if(orders[i]+1n+places<=order){if(row.n<0n)lo--;else hi++;continue;}
   const shift=row.e-order+places;
   const numerator=shift>=0n?row.n*10n**shift:row.n,denominator=shift>=0n?row.d:row.d*10n**(-shift);
   const q=numerator/denominator,r=numerator-q*denominator;
   lo+=q-(r<0n?1n:0n);hi+=q+(r>0n?1n:0n);
  }
  return {order,lo,hi};
 }
 // A common denominator is optional for a sign proof. Round outwards,
 // refine only overlapping intervals, and never round an uncertain sum to zero.
 function wideRationalSign(rows){
  for(const places of [24n,96n,384n,1536n,4096n]){
   const {lo,hi}=signedRationalBounds(rows,places);
   if(lo>0n)return 1;
   if(hi<0n)return -1;
   if(lo===hi)return 0;
  }
  return exactRationalSign(rows);
 }
 // Rare unresolved cancellation. This is a transient proof, never a stored
 // coefficient. A bounded denominator tree and sparse decimal columns avoid
 // expanding the (possibly thousands of digits long) absolute exponent.
 function exactRationalSign(rows){
  const budget=()=>{throw Object.assign(Error('Rational comparison proof budget exhausted'),
   {code:'amount-unresolved',capacity:true,capacityReason:'rational-proof-budget'});};
  let layer=[...new Set(rows.map(t=>t.d))];
  const limit=digitBound(16384);
  while(layer.length>1){
   const next=[];
   for(let i=0;i<layer.length;i+=2){
    const a=layer[i],b=layer[i+1]||1n,d=a/gcd(a,b)*b;
    if(d>=limit)budget();
    next.push(d);
   }
   layer=next;
  }
  const den=layer[0],width=String(den).length+2048+5;
  if(rows.length*width>4194304)budget();
  const sorted=rows.slice().sort((a,b)=>a.e===b.e?0:a.e>b.e?-1:1);
  let sum=0n,last=sorted[0].e;
  for(const {e,n,d} of sorted){
   const gap=last-e;
   // Every remaining scaled coefficient has < (width-4) digits,
   // and at most 4096 of them remain. A larger prefix decides the sign.
   if(sum&&gap){
    if(gap>=BigInt(width)||String(abs(sum)).length>width)return sum<0n?-1:1;
    sum*=10n**gap;
   }
   sum+=n*(den/d);last=e;
  }
  return sum===0n?0:sum>0n?1:-1;
 }
 function compareRanges(a,b){
  // A reanchor may probe multiple adjacent lower coordinates. Only the
  // prepared ledger has certified block leaders. A tie still goes through
  // the full signed payment comparison.
  if(a.length>=256&&b.length===1){
   const side=compareFundingPrice(a,b,true);if(side!==null)return side;
  }else if(b.length>=256&&a.length===1){
   const side=compareFundingPrice(b,a,true);if(side!==null)return -side;
  }
  // Retain the exact prepared rows across the coarse and rational tests.
  // A mutable input is decoded anew on its next comparison.
  const xRange=positiveRange(a),yRange=positiveRange(b);
  const left=xRange.bounds,right=yRange.bounds;
  if(left&&right){if(left.lo>right.hi)return 1;if(right.lo>left.hi)return -1;}
  if(!W.Core.Amount?.enabled())return null;
  const x=rationalRange(xRange.rows),y=rationalRange(yRange.rows);if(!x||!y)return null;
  const delta=x.order-y.order;if(delta>128n||delta< -128n)return null;
  const sx=delta>=0n?10n**delta:1n,sy=delta<0n?10n**(-delta):1n;
  return x.lo*sx>y.hi*sy?1:x.hi*sx<y.lo*sy?-1:null;
 }
 // Conservative guard for a transient nonlinear product. Positive terms
 // cannot cancel; this spread exceeds every supported coefficient/carry span.
 function separatedPositiveProduct(groups){
  if(!Array.isArray(groups)||groups.length<2||groups.length>64)return false;let separated=false;
  try{for(const words of groups){const r=prepare(words);if(!r.length||r.some(row=>row.n<=0n))return false;let maximum=null,minimum=null;
   for(const row of r){const bounds=roughRowLog(row);if(!bounds)return false;maximum=maximum===null||bounds.lo>maximum?bounds.lo:maximum;minimum=minimum===null||bounds.hi<minimum?bounds.hi:minimum;}
   if(maximum-minimum>65536n)separated=true;
  }}catch(error){if(error.code==='amount-unresolved')return false;throw error;}return separated;
 }
 // Only cache a snapshot of the same bounds the flat scan would use. A row
 // may be shared between blocks or recertified at another precision. Guards
 // have no links back to blocks or owners, and their fanout is bounded.
 const boundReaders=new WeakMap(),proofBlocks=new WeakMap();
 function invalidateProofBlocks(row){
  const readers=boundReaders.get(row);
  if(readers){for(const guard of readers)guard.valid=false;boundReaders.delete(row);}
 }
 function proofRowBound(row,c){
  const known=rowLogCertificates.get(row);
  return known?.context===c?known.bounds:roughRowLog(row);
 }
 function readProofBlock(block,c){
  const prior=proofBlocks.get(block);
  if(prior?.guard.valid&&prior.context===c)return prior;
  if(prior)prior.guard.valid=false;
  const guard={valid:true},bounds=[];
  let best=-1,maxHi=null,complete=true,positive=0n;
  for(const row of block.rows){
   const b=proofRowBound(row,c);
   if(!b)complete=false;
   else{
    if(best<0||b.lo>bounds[best].lo)best=bounds.length;
    if(maxHi===null||b.hi>maxHi)maxHi=b.hi;
   }
   bounds.push(b);
   if(row.n>=0n)positive++;
   let readers=boundReaders.get(row);
   if(!readers){readers=[];boundReaders.set(row,readers);}
   if(readers.length>=4)readers.shift().valid=false;
   readers.push(guard);
  }
  const result={context:c,guard,bounds,best,maxHi:complete?maxHi:null,positive,negative:BigInt(bounds.length)-positive};
  proofBlocks.set(block,result);
  return result;
 }
 function proof(prepared,c,withLog){return C.task('product-proof|'+c.places+'|'+withLog+'|'+proofIdentity(prepared),function*(){let remotePositive=0n,remoteNegative=0n;
  let anchor=0;
  const entries=[],blocks=prepared.length>=256&&fundingBlocks.get(prepared);
  if(blocks){
   // Snapshot before rowLog can update a row. Ties retain the first row.
   const parts=blocks.map(block=>readProofBlock(block,c));
   let offset=0,largest=null;
   for(const part of parts){
    if(part.best>=0){
     const lo=part.bounds[part.best].lo;
     if(largest===null||lo>largest){largest=lo;anchor=offset+part.best;}
    }
    offset+=part.bounds.length;
   }
   const anchorLog=yield ()=>rowLog(prepared[anchor],c);
   const padding=BigInt(c.places+4);
   let i=0;
   for(const part of parts){
    const end=i+part.bounds.length;
    if((anchor<i||anchor>=end)&&part.maxHi!==null&&(part.maxHi+padding)*c.scale<anchorLog.lo){
     remoteNegative+=part.negative;remotePositive+=part.positive;
     i=end;continue;
    }
    for(let j=0;i<end;j++,i++){
     const row=prepared[i],rough=part.bounds[j];
     if(rough&&(rough.hi+padding)*c.scale<anchorLog.lo){if(row.n<0n)remoteNegative++;else remotePositive++;continue;}
     const log=i===anchor?anchorLog:yield ()=>rowLog(row,c);
     entries.push({log,negative:row.n<0n});
    }
   }
  }else{
   const bounds=prepared.map(row=>proofRowBound(row,c));
   for(let i=1;i<bounds.length;i++)if(bounds[i]&&(!bounds[anchor]||bounds[i].lo>bounds[anchor].lo))anchor=i;
   const anchorLog=prepared.length?yield ()=>rowLog(prepared[anchor],c):null;
   for(let i=0;i<prepared.length;i++){
    const row=prepared[i],rough=bounds[i];
    if(rough&&anchorLog&&(rough.hi+BigInt(c.places+4))*c.scale<anchorLog.lo){if(row.n<0n)remoteNegative++;else remotePositive++;continue;}
    const log=i===anchor?anchorLog:yield ()=>rowLog(row,c);
    entries.push({log,negative:row.n<0n});
   }
  }
  if(!entries.length)return {sign:0,log:null};
  const anchorValue=entries.reduce((best,row)=>!best||row.log.lo>best.log.lo?row:best,null),origin=anchorValue.log,cutoff=-BigInt(c.places+2)*c.scale;
  // Directed interval addition is exact integer arithmetic. All remote
  // positive [0,1] and negative [-1,0] bounds combine without rounding.
  let sum={lo:-remoteNegative,hi:remotePositive};
  for(const row of entries){const delta=c.sub(row.log,origin),part=row===anchorValue?c.fraction(1n):delta.hi<cutoff?{lo:0n,hi:1n}:yield ()=>c.pow10(delta);sum=row.negative?c.sub(sum,part):c.add(sum,part);}
  const sign=sum.lo>0n?1:sum.hi<0n?-1:0;if(!sign)fail('Product comparison needs further refinement','rank-cost-unresolved');if(!withLog)return {sign};if(sign<0)sum={lo:-sum.hi,hi:-sum.lo};const log=yield ()=>c.log10(sum);return {sign,log:c.add(origin,log)};
 });}
 // An out-of-capacity tower can still be ordered against a small threshold
 // without evaluating its logarithm. These are one-sided INTEGER enclosures,
 // not projected comparisons; null means an unbounded endpoint. Opposing
 // unbounded factors deliberately remain unresolved.
 const remoteLogFloor=10n**4096n;
 function remoteRowBounds(row,tight=false){
  const digits=String(abs(row.n)).length-String(row.d).length;let lo=row.e+BigInt(digits-1),hi=row.e+BigInt(digits+1),remote=false;
  for(const [text,count]of row.f){
   let b=tight?boundedAtomLog(text,true):roughAtomLog(text);
   if(!b){const v=B.BN(text);if(v.sign<=0||v.layer<2)return null;
    if(v.layer===2&&Math.abs(v.mag)<=4096)return null;
    b=v.mag>0?{lo:remoteLogFloor,hi:null}:{lo:null,hi:-remoteLogFloor};remote=true;
   }
   const low=count>=0n?b.lo:b.hi,high=count>=0n?b.hi:b.lo;
   lo=lo===null||low===null?null:lo+count*low;hi=hi===null||high===null?null:hi+count*high;
  }return {lo,hi,remote};
 }
 function remoteSeparatedSign(rows,tight=false){
  const bounds=rows.map(row=>remoteRowBounds(row,tight));if(bounds.some(x=>!x)||!tight&&!bounds.some(x=>x.remote))return null;
  for(const sign of [1,-1]){let lower=null,upper=null,count=0,unbounded=false;
   for(let i=0;i<rows.length;i++){const b=bounds[i];if((rows[i].n>0n?1:-1)===sign){if(b.lo!==null&&(lower===null||b.lo>lower))lower=b.lo;}
    else {count++;if(b.hi===null)unbounded=true;else if(upper===null||b.hi>upper)upper=b.hi;}}
   if(!unbounded&&lower!==null&&upper!==null&&lower>upper+BigInt(String(count).length))return sign;
  }return null;
 }
 // Division by a common positive factor preserves the sign of the full sum.
 // Remove only powers held by every row in the same direction, so exponent
 // sizes cannot grow. Keep the original rows and their stored words intact.
 function withoutCommonFactors(rows){
  if(!rows[0].f.size||rows.some(row=>!row.f.size))return null;
  const factors=new Map();
  for(const [word,count] of rows[0].f){
   let common=count;
   for(const row of rows){
    const other=row.f.get(word)||0n;
    if(common>0n&&other>0n)common=other<common?other:common;
    else if(common<0n&&other<0n)common=other>common?other:common;
    else {common=0n;break;}
   }
   if(common)factors.set(word,common);
  }
  if(!factors.size)return null;
  return rows.map(row=>{const reduced=new Map(row.f);for(const [word,count]of factors)reduced.set(word,reduced.get(word)-count);return canonical({...row,f:reduced});});
 }
 // To certify the sign it suffices for one row to exceed the sum of every
 // opposing row. Cancel only positive common factors of each pair; smaller
 // rows of the winning sign can then be ignored. Bound the quadratic search.
 function productDominatesSum(rows){
  if(!W.Core.Amount?.enabled()||rows.length>16)return null;
  const margin=BigInt(String(rows.length).length);
  for(const anchor of rows){
   // One opaque tower times bounded factors. Products of several remote
   // inventories keep their existing precision/qualification path.
   const remote=[...anchor.f].filter(([word])=>!roughAtomLog(word));
   if(remote.length!==1||abs(remote[0][1])!==1n)continue;
   const dominates=rows.every(other=>{
    if((anchor.n>0n)===(other.n>0n))return true;
    const pair=withoutCommonFactors([anchor,other])||[anchor,other];
    const left=remoteRowBounds(pair[0],true),right=remoteRowBounds(pair[1],true);
    return left?.lo!=null&&right?.hi!=null&&left.lo>right.hi+margin;
   });
   if(dominates)return anchor.n>0n?1:-1;
  }
  return null;
 }
 // On capacity refusal, a single tower row can sometimes prove the sign of
 // the entire sum. It must exceed EACH opposing row by more than the count
 // of rows. No comparison between projected balances is sufficient here.
 function towerSeparatedSign(rows){
  const atoms=rows.map(row=>{
   if(row.f.size!==1)return null;
   const [[word,count]]=row.f;
   if(decimalAtomPattern.test(word))return null;
   const v=B.BN(word);
   return count===1n&&v.sign===1&&v.layer>=2&&Math.abs(v.mag)>=16?v:null;
  });
  const order=row=>row.e+BigInt(String(abs(row.n)).length-String(row.d).length);
  const compareCoefficients=W.Core.Amount?.enabled()===true;
  let index=-1;
  for(let i=0;i<atoms.length;i++){
   if(atoms[i]&&(index<0||atoms[i].gt(atoms[index])||
      compareCoefficients&&atoms[i].eq(atoms[index])&&order(rows[i])>order(rows[index])))index=i;
  }
  if(index<0)return null;
  const top=atoms[index],anchor=rows[index],polarity=anchor.n>0n?1:-1;
  const countMargin=BigInt(String(rows.length).length),topOrder=order(anchor);
  const left=remoteRowBounds(anchor);
  for(let i=0;i<rows.length;i++){
   const other=rows[i];
   if((other.n>0n?1:-1)===polarity)continue;
   const right=remoteRowBounds(other);
   if(left&&right&&left.lo!==null&&right.hi!==null&&left.lo>right.hi+countMargin)continue;
   const rival=atoms[i];
   // Identical tower atoms leave only rational coefficients to compare.
   if(compareCoefficients&&rival&&top.eq(rival)&&topOrder>order(other)+2n+countMargin)continue;
   if(!rival||Math.sign(top.mag)!==Math.sign(rival.mag))return null;
   const layer=Math.min(top.layer,rival.layer);
   let upper=top.mag,lower=rival.mag;
   if(top.layer!==rival.layer){
    if(!compareCoefficients)return null;
    // Express both atoms at the shallower depth. Each omitted level raises
    // 10 to a coordinate of magnitude >=16. Its absolute coordinate is
    // therefore >=10^16. Substitute only in the direction that SHRINKS
    // the gap, including when comparing reciprocals (negative coordinates).
    if(top.layer>layer&&upper>0)upper=1e16;
    else if(rival.layer>layer&&lower<0)lower=-1e16;
    else return null;
   }
   if(upper<=lower)return null;
   // The derivative of the layer-2 base-ten log sign(x)*10^abs(x) exceeds
   // 10^floor(abs(x)). At layer >=3 with |x|>=16 it exceeds 10^4096. Apply this
   // lower bound to the exact decimal coordinate difference, then account
   // for both rational coefficients (order-1 .. order+1) and the row count.
   const scale=layer===2?Math.min(4096,Math.floor(Math.min(Math.abs(lower),Math.abs(upper)))):4096;
   const a=atom(String(upper)),b=atom(String(lower)),base=a.e<b.e?a.e:b.e;
   const delta=a.n*10n**(a.e-base)-b.n*10n**(b.e-base),exponent=BigInt(scale)+base;
   if(exponent<0n||delta*10n**exponent<=order(other)-topOrder+2n+countMargin)return null;
  }
  return polarity;
 }
 // Enclose log10(abs(row)) as sparse decimal words. A layer-two atom with
 // coordinate ±(k+r) contributes ±10^r * 10^k. Keep k in the exponent field
 // so even opposite, individually unbounded factors can cancel or be ordered.
 function sparseRowLog(row){
  const numerator=abs(row.n),digits=BigInt(String(numerator).length-String(row.d).length);
  let low=row.e,high=row.e;
  if(numerator!==row.d){low+=digits-1n;high+=digits+1n;}
  const lo=[],hi=[];
  for(const [word,count] of row.f){
   let bounds=boundedAtomLog(word,true),exponent=0n;
   if(!bounds){
    const v=B.BN(word);
    if(v.sign!==1||v.layer!==2)return null;
    bounds=roughTowerLog(v,true,6n);
    if(!bounds)return null;
    exponent=BigInt(Math.floor(Math.abs(v.mag)))-6n;
   }
   lo.push(String(count*(count>0n?bounds.lo:bounds.hi))+'e'+exponent);
   hi.push(String(count*(count>0n?bounds.hi:bounds.lo))+'e'+exponent);
  }
  lo.push(String(low));hi.push(String(high));return {lo,hi};
 }
 function sparseSeparatedSign(rows){
  if(!W.Core.Amount?.enabled()||rows.length>16)return null;
  const bounds=rows.map(sparseRowLog);
  if(bounds.some(b=>!b))return null;
  for(let i=0;i<rows.length;i++){
   const rivals=rows.map((row,j)=>(row.n>0n)!==(rows[i].n>0n)?j:-1).filter(j=>j!==-1);
   // Multiplying each opposing row by their count bounds their whole sum.
   // Round log10(count) upward, retaining the exact zero for a single rival.
   const margin=String(rivals.length-1).length;
   const correction=rivals.length===1?'0':String(-margin);
   const exceeds=rivals.every(j=>L.exactSign([...bounds[i].lo,...L.negate(bounds[j].hi),correction])===1);
   if(exceeds)return rows[i].n>0n?1:-1;
  }
  if(rows.length===2&&L.exactSign([...bounds[0].lo,...L.negate(bounds[1].hi)])===0&&
     L.exactSign([...bounds[0].hi,...L.negate(bounds[1].lo)])===0)return 0;
  return null;
 }
 function sign(values){
  let r;
  try{r=prepare(values);}catch(error){
   // A plain signed decimal archive already supports an exact sparse comparison.
   if((error.capacityReason??error.message)!=='Quantity product term capacity'||
      !largeSumInput(values))throw error;
   const proven=L.exactSign(values);
   if(proven===null)throw error;
   return proven;
  }
  if(!r.length)return 0;const signs=rowSigns.get(r);if(signs===1)return 1;if(signs===2)return -1;
  if(r.length<=4096&&fundingBlocks.has(r)&&W.Core.Amount?.enabled()){
   const leader=separatedLeader(fundingBlocks.get(r),true);
   if(leader)return leader.row.n>0n?1:-1;
  }
  // Resume only a completed proof for the exact frozen rows of this load.
  // prepare() must run first: mutable inputs can acquire different rows.
  const loadId=r.length>=64 && C.isWorkActive() && W.Core.State?.loadNormalizationId?.();
  if(r.length<64||!Object.isFrozen(r))return mixedSign(r);
  let signsByRows;
  if(loadId)signsByRows=C.memo('load-product-sign|'+loadId);
  else {
   // A projection owns its budget session. Never transfer a proof to a
   // replacement candidate, or retain formula inputs after cancellation.
   if(!W.Core.Runtime?.isProjection?.()||!W.Core.RankBudget.Budget.activeSession())return mixedSign(r);
   const space=W.Core.RankExact.memo('projection-product-sign');
   if(!space.has('rows'))space.set('rows',new WeakMap());
   signsByRows=space.get('rows');
  }
  if(signsByRows.has(r))return signsByRows.get(r);
  const result=mixedSign(r);
  signsByRows.set(r,result);
  return result;
 }
 function mixedSign(r){
  const bounds=r.map(roughRowLog);if(bounds.every(Boolean)){
   const positive=bounds.filter((_,i)=>r[i].n>0n),negative=bounds.filter((_,i)=>r[i].n<0n),maximum=(values,key)=>values.reduce((v,b)=>v===null||b[key]>v?b[key]:v,null);
   if(maximum(positive,'lo')>maximum(negative,'hi')+BigInt(String(negative.length).length))return 1;
   if(maximum(negative,'lo')>maximum(positive,'hi')+BigInt(String(positive.length).length))return -1;
  }
  if(bounds.some(b=>!b)){const remote=remoteSeparatedSign(r);if(remote!==null)return remote;}
  if(r.every(t=>!t.f.size)){
   // roughRowLog for a rational is [e + digits - 1, e + digits + 1].
   // Reuse its orders for one directed proof before building a second
   // string ledger. Overlap (including possible zero) keeps the old path.
   if(r.length>=32&&r.length<=4096&&W.Core.Amount?.enabled()){
    const bound=finishSteps(rationalBoundSteps(r,48n,bounds.map(x=>x.hi-1n)));
    if(bound.lo>0n)return 1;
    if(bound.hi<0n)return -1;
   }
   let denominator=1n;
   for(const row of r){
    if(denominator%row.d)denominator=denominator/gcd(denominator,row.d)*row.d;
    if(denominator>=coefficientLimit)return wideRationalSign(r);
   }
   return L.strict.sign(r.map(row=>String(row.n*(denominator/row.d))+'e'+String(row.e)));
  }
  for(const p of (W.Core.Amount?.enabled()?[32,80,160,320,512]:[80,160,320,512]))try{return proof(r,C.context(p),false).sign;}catch(e){
   if(e.capacity===true){
    const reduced=withoutCommonFactors(r)||r;
    const separated=remoteSeparatedSign(reduced,true);if(separated!==null)return separated;
    const tower=towerSeparatedSign(reduced)??productDominatesSum(reduced)??sparseSeparatedSign(reduced);if(tower!==null)return tower;
   }
   if(e.code!=='rank-cost-unresolved')throw e;
  }fail('Product comparison unresolved','amount-unresolved');
 }
 const logarithm=(values,c)=>{const result=proof(prepare(values),c,true);if(result.sign!==1)fail('Product logarithm requires a positive quantity','amount-formula-domain');return result.log;};
 // A decoded monomial is immutable numeric data. Retain only its vendor
 // display components; every caller receives a fresh Decimal and every sum
 // still executes in the original order. No quantity/source/owner cache.
 function projectionParts(row){let parts=rowProjections.get(row);if(!parts){const value=projectedRow(row);parts=Object.freeze({sign:value.sign,layer:value.layer,mag:value.mag});rowProjections.set(row,parts);}return parts;}
 function projectRow(row){if(!W.Core.Amount?.enabled())return projectedRow(row);const parts=projectionParts(row);return B.Decimal.fromComponents_noNormalize(parts.sign,parts.layer,parts.mag);}
 function projectedRow(row){let value=B.div(L.project(String(abs(row.n))),L.project(String(row.d)));if(row.e)value=B.mul(value,B.pow10(L.project(String(row.e))));for(const [factor,count]of row.f)value=B.mul(value,B.pow(factor,L.project(String(count))));return row.n<0n?value.neg():value;}
 // The original vendor fold chooses maxabs as soon as an operand has
 // layer>=2. One huge term with |others|<=1 dominates any <=4095-term
 // prefix. For same-sign rows, a largest layer2 magnitude>=16 (or higher
 // layer) also dominates every ordinary prefix: that prefix is below
 // 10^(9e15+5), while the selected term is at least10^(1e16).
 // Mixed signs/multiple cancelling huge terms keep the original fold.
 function dominantProjection(rows){
  if(!W.Core.Amount?.enabled()||rows.length<2)return null;
  let dominant=null,huge=0,bounded=true,sign=0,mixed=false;
  for(const row of rows){const p=projectionParts(row);if(!Number.isFinite(p.layer)||!Number.isFinite(p.mag))return null;
   if(p.sign){if(sign&&sign!==p.sign)mixed=true;else if(!sign)sign=p.sign;}
   if(p.layer>=2&&p.mag>0&&p.sign){huge++;if(!dominant||p.layer>dominant.layer||p.layer===dominant.layer&&p.mag>dominant.mag)dominant=p;}
   else if(p.sign&&!(p.layer===0&&p.mag<=1||p.layer>0&&p.mag<0))bounded=false;
  }
  return dominant&&(huge===1&&bounded||!mixed&&(dominant.layer>2||dominant.mag>=16))?B.Decimal.fromComponents_noNormalize(dominant.sign,dominant.layer,dominant.mag):null;
 }
 // Recover the coordinate of T times a signed sum only when both ends of
 // that sum lie inside the very same rounding cell of the common tower T.
 function commonTowerProjection(rows,sign){
  if(!W.Core.Amount?.enabled()||!sign||rows.length<2||rows.length>16)return null;
  for(const [word,count] of rows[0].f){
   if(count!==1n||decimalAtomPattern.test(word))continue;
   const tower=B.BN(word);
   if(tower.layer<2||tower.mag<16||!rows.every(row=>row.f.get(word)===1n))continue;
   const reduced=rows.map(row=>{const f=new Map(row.f);f.delete(word);return canonical({...row,n:sign>0?row.n:-row.n,f});});
   const range=positiveRowRange(reduced);
   if(!range)continue;
   // Along [mag-1,mag+1] the derivative of log10(T) exceeds 10^k.
   // For layer >=3 even mag=15 gives log10(T)=10^(10^15).
   const k=tower.layer===2?Math.min(4096,Math.floor(tower.mag)-1):4096;
   if(k<=80)continue;
   const limit=10n**BigInt(k-80);
   if(range.lo<=-limit||range.hi>=limit)continue;
   const c=C.context(80),coordinate=atom(String(tower.mag));
   if(coordinate.f.size)continue;
   const point=coordinate.e<0n?c.fraction(coordinate.n,coordinate.d*10n**-coordinate.e):c.fraction(coordinate.n*10n**coordinate.e,coordinate.d);
   // A perturbation of at most one 80-place unit encloses both solutions.
   try{if(c.round({lo:point.lo-1n,hi:point.hi+1n})===tower.mag)return B.Decimal.fromComponents(sign,tower.layer,tower.mag);}
   catch(error){if(error.code!=='rank-cost-unresolved')throw error;}
  }
  return null;
 }
 // Across strictly positive rows, both Decimal addition backends choose the
 // larger magnitude whenever an operand has layer >= 2. A consecutive block
 // of remote positive fractions therefore has the same fold as its maximum,
 // even when the incoming accumulator is an ordinary positive number. Only
 // reuse internal immutable blocks, and leave mixed-sign cancellation alone.
 // The ordered Decimal fold can cancel equal opposite towers. A unique
 // layer-two maximum above 16 cannot have such a partner. The sum of
 // <=4096 layer-zero/one operands stays strictly below that threshold.
 // This is a display shortcut only. sign() uses a separate integer proof.
 const signedMaxima=new WeakMap();
 function dominantSignedRow(blocks){
  let top=null,tied=false;
  for(const block of blocks){
   let item=signedMaxima.get(block);
   if(item===undefined){
    item={mag:16,row:null,tied:false};
    for(const row of block.rows){
     const p=projectionParts(row);
     if(!Number.isFinite(p.mag)||!Number.isFinite(p.layer)||p.layer>2){item=null;break;}
     if(p.layer!==2||p.mag<=16)continue;
     if(p.mag>item.mag)item={mag:p.mag,row,tied:false};
     else if(p.mag===item.mag)item.tied=true;
    }
    signedMaxima.set(block,item);
   }
   if(!item)return null;
   if(!item.row)continue;
   if(!top||item.mag>top.mag){top=item;tied=item.tied;}
   else if(item.mag===top.mag)tied=true;
  }
  return !tied&&top?top.row:null;
 }
 const remoteMaxima=new WeakMap();
 function projectionRows(rows){
  const blocks=fundingBlocks.get(rows);
  if(!blocks||!W.Core.Amount?.enabled())return rows;
  if(rowSigns.get(rows)!==1){
   const best=rows.length<=4096&&dominantSignedRow(blocks);
   return best?[best]:rows;
  }
  const selected=[];
  for(const block of blocks){
   let maximum=remoteMaxima.get(block);
   if(maximum===undefined){
    maximum=null;
    if(block.signs===1){
     let best=null;
     for(const row of block.rows){
      const p=projectionParts(row);
      if(p.sign!==1||p.layer<2||!Number.isFinite(p.layer)||!Number.isFinite(p.mag)){maximum=null;break;}
      // Larger positive layers dominate; reciprocal towers run in reverse.
      if(!best||Math.sign(p.mag)*p.layer>Math.sign(best.mag)*best.layer||p.layer===best.layer&&p.mag>best.mag){best=p;maximum=row;}
     }
    }
    remoteMaxima.set(block,maximum);
   }
   if(maximum)selected.push(maximum);else selected.push(...block.rows);
  }
  return selected;
 }
 // The ordinary fold and logarithmic proof can both lose the leading
 // digits to cancellation. Enclose the signed coefficient at a common
 // decimal scale before taking a logarithm. No persisted row is rounded.
 function tryResidualProjection(rows,sign){
  if(!sign||rows.some(row=>row.f.size))return null;
  return C.task('residual-coordinate|'+sign+'|'+proofIdentity(rows),function*(){
   for(const places of [96n,384n,1536n,4096n]){
    const x=yield* rationalBoundSteps(rows,places);
    const low=sign>0?x.lo:-x.hi,high=sign>0?x.hi:-x.lo;
    if(low<=0n)continue;
    const shift=BigInt(String(low).length-1),unit=10n**shift;
    for(const precision of [80,160,320,512]){
     const c=C.context(precision);
     try{
      const mantissa={lo:c.fraction(low,unit).lo,hi:c.fraction(high,unit).hi};
      const log=c.add(c.fraction(x.order-places+shift),yield ()=>c.log10(mantissa));
      const magnitude=c.roundLayerOneExponent(log);
      if(Number.isFinite(magnitude))return B.Decimal.fromComponents(sign,1,magnitude);
      const negative=log.hi<0n,positive=negative?{lo:-log.hi,hi:-log.lo}:log;
      const coordinate=c.round(yield ()=>c.log10(positive));
      return B.Decimal.fromComponents(sign,2,negative?-coordinate:coordinate);
     }catch(error){if(error.code!=='rank-cost-unresolved')throw error;}
    }
   }
   return null;
  });
 }
 // The same immutable rows can feed both a balance and its correction.
 // Keep the ordered Decimal fold only. A new owner still proves the sign,
 // and a newly installed funding index selects its own projection path.
 const foldedRows=new WeakMap();
 // Several projections can publish the same plain decimal sequence
 // under different owners. Reuse only the ordered fold's coordinates.
 const recentFolds=[];let foldRows=0;
 // Carry the ordered Decimal fold across immutable exponent pages. A
 // changed prefix invalidates every subsequent page until all coordinates
 // agree again. Never substitute a page subtotal or cache a sign proof.
 const pageFolds=new WeakMap();
 function projectSplit(groups){
  let out=B.ZERO;
  for(const {block} of groups.values()){
   const last=pageFolds.get(block);
   if(last&&Object.is(last.sign,out.sign)&&Object.is(last.layer,out.layer)&&Object.is(last.mag,out.mag)){
    out=B.Decimal.fromComponents_noNormalize(last.s,last.l,last.m);
    continue;
   }
   const {sign,layer,mag}=out;
   for(const row of block.rows)out=B.add(out,projectRow(row));
   if(B.isFiniteBN(out))pageFolds.set(block,{sign,layer,mag,s:out.sign,l:out.layer,m:out.mag});
  }
  return out;
 }
 function foldProjection(r){
  const pages=W.Core.Amount?.enabled()&&splitIndices.get(r);
  if(pages)return projectSplit(pages);
  const display=projectionRows(r);
  const reuse=display.length>=32&&display.length<=1024&&W.Core.Amount?.enabled()&&
   display.every(row=>!row.f.size)&&display.some(row=>row.d>wideDenominator);
  if(reuse)for(let i=recentFolds.length-1;i>=0;i--){
   const old=recentFolds[i];
   if(sameSequence(old.rows,display))return B.Decimal.fromComponents_noNormalize(old.sign,old.layer,old.mag);
  }
  let out=dominantProjection(display);
  if(!out){out=B.ZERO;for(const row of display)out=B.add(out,projectRow(row));}
  if(reuse&&B.isFiniteBN(out)){
   while(recentFolds.length>=32||foldRows+display.length>4096)foldRows-=recentFolds.shift().rows.length;
   recentFolds.push({rows:display.slice(),sign:out.sign,layer:out.layer,mag:out.mag});foldRows+=display.length;
  }
  return out;
 }
 function value(values,captureDirect){
  const r=prepare(values);
  if(!r.length)return B.ZERO;
  const cacheable=r.length>=16&&W.Core.Amount?.enabled()&&FinalizedRows.has(r);
  const prior=cacheable&&foldedRows.get(r),blocks=fundingBlocks.get(r);
  const out=prior&&prior.blocks===blocks?
   B.Decimal.fromComponents_noNormalize(prior.sign,prior.layer,prior.mag):foldProjection(r);
  const s=sign(values);
  if(B.isFiniteBN(out)&&out.sign===s){
   if(cacheable&&(!prior||prior.blocks!==blocks))
    foldedRows.set(r,{blocks,sign:out.sign,layer:out.layer,mag:out.mag});
   if(typeof captureDirect==='function'){
    // The ordered Decimal fold above is a pure function of immutable rows.
    // A mixed sign may need a fresh certificate in a different proof work.
    const words=preparedWords.get(r);captureDirect(()=>sign(words)===s);
   }
   return out;
  }
  for(const p of (W.Core.Amount?.enabled()?[32,80,160,320,512]:[80,160,320,512])){const c=C.context(p);try{const result=proof(r,c,true),log=result.log,magnitude=c.roundLayerOneExponent(log);if(Number.isFinite(magnitude)&&Math.abs(magnitude)<9e15)return B.Decimal.fromComponents(result.sign,1,magnitude);const negative=log.hi<0n,positive=negative?{lo:-log.hi,hi:-log.lo}:log,coordinate=c.shortLog10Round(positive)??c.round(c.log10(positive));return B.Decimal.fromComponents(result.sign,2,negative?-coordinate:coordinate);}catch(e){
   if(e.capacity){const tower=commonTowerProjection(r,s);if(tower)return tower;}
   if(e.code!=='rank-cost-unresolved')throw e;
  }}
  const residual=W.Core.Amount?.enabled()&&tryResidualProjection(r,s);
  if(residual)return residual;
  fail('Product quantity projection unresolved','amount-unresolved');
 }

 // Bounded storage is an explicit owner policy. Generic exact arithmetic and
 // integer/paid-price ledgers do not call this function.
 const tailPolicy=Object.freeze({id:'directed-tail-32-8-24-v3',version:3,coefficientPlaces:32,capacity:24,target:8,retainedFullRows:5,coefficientDigits:96});
 function rationalOrder(n,d){n=abs(n);if(d===1n&&n)return BigInt(String(n).length-1);let k=String(n).length-String(d).length;if(k>=0?n<d*10n**BigInt(k):n*10n**BigInt(-k)<d)k--;return BigInt(k);}
 // A sufficiently separated row is the only one whose log must be
 // evaluated. Keep the original log and error interval for that row.
 // A canonical fractional coordinate below 60 has <=17 decimal places.
 // Distinct coordinates, the larger >=24, have powers of ten more than
 // 10^6 apart (already 10^23 * 2 * 10^-17). A shifted rational changes
 // its log by <10128. A plain exponent must be at most half
 // the leading decade. Even a 2048-digit coefficient cannot bridge it.
 // Thus the other rows all enter the original interval [0,1] at every precision.
 // A tie needs the full proof.
 function uniqueTowerLeader(group){
  let top=0,index=-1,plain=0n;
  for(let i=0;i<group.length;i++){
   const row=group[i];
   if(!row.n)return -1;
   if(!row.f.size){
    if(abs(row.n)>=digitBound(2048)||row.d>=digitBound(2048)||abs(row.e)>=digitBound(61))return -1;
    if(row.e>plain)plain=row.e;
    continue;
   }
   if(row.f.size!==1||abs(row.e)>9999n||abs(row.n)>=remoteCoefficientLimit||row.d>=remoteCoefficientLimit)return -1;
   const [word,count]=row.f.entries().next().value;
   if(count!==1n||!/^ee-?(?:1[5-9]|[2-5]\d)\.\d{1,17}$/.test(word))return -1;
   const text=word.slice(2),m=Number(text);
   if(String(m)!==text||Math.abs(m)<16&&B.BN(word).layer!==2)return -1;
   if(m>top){top=m;index=i;}
   else if(m===top)index=-1;
  }
  return index>=0&&top>=24&&2n*plain<=10n**BigInt(Math.trunc(top))?index:-1;
 }
 // Short, canonical layer-two terms only. At >=80 places the scaled
 // series and 13 squarings for a fractional decade have error <10^-65
 // before multiplying by 10^k (k<=60). A full decade of slack therefore
 // encloses the rounded log too. A gap of 1024 covers that slack, the
 // anchor's coefficient normalization (<1 decade), and every cutoff
 // through 512 places. Other forms retain their original capacity checks.
 function tailLeader(group){
  if(!W.Core.Amount?.enabled()||group.length>4096)return -1;
  const top=uniqueTowerLeader(group);
  if(top>=0||group.length>64)return top;
  let index=-1,lower=null,others=null;
  for(let i=0;i<group.length;i++){
   const row=group[i];
   if(!row.n||abs(row.n)>=remoteCoefficientLimit||row.d>=remoteCoefficientLimit||
      abs(row.e)>9999n||row.f.size>1)return -1;
   if(row.f.size){
    const [atom,count]=row.f.entries().next().value;
    const m=count===1n?remoteMagnitude(atom):null;
    if(m===null||Math.abs(m)>60)return -1;
   }
   const b=roughRowLog(row);
   if(!b)return -1;
   if(lower===null||b.lo>lower){
    if(index>=0){
     const prior=roughRowLog(group[index]).hi;
     if(others===null||prior>others)others=prior;
    }
    index=i;lower=b.lo;
   }else if(others===null||b.hi>others)others=b.hi;
  }
  return others!==null&&lower>others+1024n?index:-1;
 }
 function compactGroupDirected(group,negative,signed=false,continuous=false){
  if(group.length===1){const row=group[0];if(!oversizedCoefficient(row)&&!continuous)return Object.freeze({row,error:canonical({n:0n,d:1n,e:0n,f:emptyFactors})});
   // Exact integer division gives a directed32-place coefficient certificate;
   // no logarithm, scalar projection or dense power-of-ten resource is needed.
   const order=rationalOrder(row.n,row.d),shift=BigInt(tailPolicy.coefficientPlaces)-order;
   const n=abs(row.n)*(shift>0n?10n**shift:1n),d=row.d*(shift<0n?10n**(-shift):1n),rest=n%d;
   const coefficient=n/d+(negative&&rest?1n:0n),e=row.e-shift;
   return Object.freeze({row:canonical({n:negative?-coefficient:coefficient,d:1n,e,f:row.f}),error:canonical({n:rest?1n:0n,d:1n,e,f:row.f})});
  }
  if(group.length>1&&group.every(row=>factorKey(row)===factorKey(group[0]))){
   const positive=negative?group.map(negateRow):group;
   const result=finiteEconomic(preparedWords.get(finalizedRows(positive.slice())),32,negative),row=prepare(result.words)[0];
   return Object.freeze({row:negative?negateRow(row):row,error:prepare(result.errorWords)[0]||canonical({n:0n,d:1n,e:0n,f:emptyFactors})});
  }
  const dominant=tailLeader(group);
  const key='tail-cap-group|'+negative+'|'+signed+'|'+proofIdentity(group);
  return C.task(key,function*(){
   for(const places of [80,160,320,512]){
    try{return yield ()=>C.task(key+'|'+places,function*(){
     const c=C.context(places),logs=[];let unit=10n**BigInt(places-tailPolicy.coefficientPlaces);
     let best=-1;
     for(const row of group){
      if(dominant>=0&&logs.length!==dominant){logs.push(null);continue;}
      try{
       const log=yield ()=>rowLog(row,c);
       if(best<0||log.lo>logs[best].lo)best=logs.length;
       logs.push(log);
      }catch(error){
       if(!error.capacity)throw error;
       const upper=remoteRowBounds(row,true)?.hi;
       if(upper==null)throw error;
       logs.push({upper,error});
      }
     }
     if(best<0)throw logs[0].error;
     const chosen=group[best],basis=canonical({n:1n,d:1n,e:chosen.e+rationalOrder(chosen.n,chosen.d),f:chosen.f}),origin=yield ()=>rowLog(basis,c);
     let lo=0n,hi=0n;
     for(let i=0;i<group.length;i++){
      const rowLogBound=logs[i];let interval;
      if(rowLogBound===null)interval={lo:0n,hi:1n};
      else if(rowLogBound.error){
       // The absolute logarithm can exceed capacity while its weight relative
       // to the chosen basis is provably less than one fixed-point unit.
       if((rowLogBound.upper+BigInt(places+4))*c.scale>=origin.lo)throw rowLogBound.error;
       interval={lo:0n,hi:1n};
      }else{
       const delta=c.sub(rowLogBound,origin);
       if(delta.hi>c.scale && group[i]===chosen){
        // The two absolute log bounds share the same tower. Cancel it before
        // rounding to obtain the anchor's coefficient relative to its decade.
        const shift=chosen.e-basis.e;
        const numerator=abs(chosen.n)*(shift>0n?10n**shift:1n);
        const denominator=chosen.d*(shift<0n?10n**(-shift):1n);
        interval=c.fraction(numerator,denominator);
       }else if(delta.hi < -BigInt(places+4)*c.scale)interval={lo:0n,hi:1n};
       else {if(delta.hi>c.scale)throw Object.assign(Error('Tail anchor needs refinement'),{code:'rank-cost-unresolved'});interval=yield ()=>coordinatePower10(c,delta);}
      }
      if(signed&&group[i].n<0n){lo-=interval.hi;hi-=interval.lo;}else{lo+=interval.lo;hi+=interval.hi;}
     }
     if(lo<=0n)throw Object.assign(Error('Tail coefficient needs refinement'),{code:'rank-cost-unresolved'});
     // Cancellation can make the net balance much smaller than the anchor.
     // Quantize that NET interval to32 decimal places, refining the proof if
     // it does not yet resolve that many digits. Never round a tiny net to0.
     if(signed){const shift=String(lo).length-1-tailPolicy.coefficientPlaces;
      if(shift<0)throw Object.assign(Error('Tail net coefficient needs refinement'),{code:'rank-cost-unresolved'});
      unit=10n**BigInt(shift);
     }
     if(hi-lo>unit)throw Object.assign(Error('Tail coefficient needs refinement'),{code:'rank-cost-unresolved'});
     const coefficient=negative?(hi+unit-1n)/unit:lo/unit,denominator=signed?c.scale/unit:10n**BigInt(tailPolicy.coefficientPlaces),error=negative?coefficient*unit-lo:hi-coefficient*unit;
     if(coefficient<=0n)throw Object.assign(Error('Tail positive coefficient needs refinement'),{code:'rank-cost-unresolved'});
     if(error<0n||error>2n*unit)fail('Tail coefficient error certificate invalid');
     return Object.freeze({row:canonical({...basis,n:negative?-coefficient:coefficient,d:denominator}),error:canonical({...basis,n:error,d:c.scale})});
    });}catch(error){if(error.code!=='rank-cost-unresolved')throw error;}
   }
   fail('Tail compaction coefficient unresolved','amount-compaction-unresolved');
  });
 }
 // A single exact fraction can grow without increasing the row count. Owner
 // compaction must run before its next multiplication reaches the2048-digit
 // arithmetic boundary. The existing32-place directed certificate is unchanged.
 const oversizedCoefficient=row=>String(abs(row.n)).length>tailPolicy.coefficientDigits||String(row.d).length>tailPolicy.coefficientDigits;
 const needsCompaction=values=>{const rows=prepare(values);return rows.length>tailPolicy.capacity||rows.some(oversizedCoefficient);};
 // Removing remote terms can change whether compactGroupSteps can merge a
 // whole fraction group, including the leading signed terms. Keep the widest
 // pair within its alignment window as a second candidate. This is a heuristic
 // only: the owner must still prove both coordinates and the unspent bound.
 function retainAlignmentPair(decimals){
  const ordered=decimals.map(row=>({row,e:BigInt(row.word.slice(row.word.indexOf('e')+1))}));
  ordered.sort((a,b)=>a.e<b.e?-1:a.e>b.e?1:0);
  let start=0,width=0n,pair=[];
  for(const item of ordered){
   while(item.e-ordered[start].e>2048n)start++;
   const span=item.row.order-ordered[start].e;
   if(span>width){width=span;pair=[ordered[start].row,item.row];}
  }
  // Narrow groups do not need this alternate representation. Leave their
  // existing capacity retry, slicing and unpaid-source behavior untouched.
  return width>=2048n?pair:null;
 }
 function boundFundingArchive(values,preserveGrouping=false){
  if(preserveGrouping){
   if(values.length<64||values.length>4096||!values.some(w=>/^-?@ratio:/.test(w)))return null;
   // Never infer a prepared numeric row from a potentially ambiguous alias.
   const prepared=preparedInput(values);
   if(prepared){
    if(prepared.some(row=>row.f.size))return null;
    const decoded=rows(values);
    if(decoded.length!==prepared.length||decoded.some((row,i)=>{
     const r=prepared[i];return row.n!==r.n||row.d!==r.d||rowKey(row)!==rowKey(r);
    }))return null;
   }
  }
  // Each absolute decimal is strictly below 10^(digits(coefficient)+exponent).
  // Keep the largest words exactly and enclose both omitted signs independently.
  // Only the funding owner decides whether the resulting interval fits.
  const decimals=[],other=[];
  for(const word of L.expand(values)){
   if(decimals.length+other.length>=65536)return null;
   const match=/^(-?)([1-9]\d*)e(-?\d+)$/.exec(word);
   if(!match||match[2].length>4096||match[3].length>32){
    if(other.length>=8)return null;
    other.push(word);continue;
   }
   decimals.push({word,negative:!!match[1],order:BigInt(match[3])+BigInt(match[2].length)});
  }
  // A 64-word mixed purse includes its retained fraction rows.
  if(decimals.length+(preserveGrouping?other.length:0)<64)return null;
  decimals.sort((a,b)=>a.order>b.order?-1:a.order<b.order?1:0);
  let count=tailPolicy.retainedFullRows;
  if(preserveGrouping){
   const pair=retainAlignmentPair(decimals);
   if(!pair)return null;
   const keep=new Set([...decimals.slice(0,count),...pair]);
   // Keep the omitted rows in descending order so the first of each sign
   // still provides an upper bound for every term of that sign.
   decimals.sort((a,b)=>Number(keep.has(b))-Number(keep.has(a)));
   count=keep.size;
  }
  const retained=decimals.slice(0,count).map(row=>row.word);
  const omitted=[{count:0,order:0n},{count:0,order:0n}];
  for(let i=retained.length;i<decimals.length;i++){
   const row=decimals[i],bound=omitted[Number(row.negative)];
   if(!bound.count)bound.order=row.order;
   bound.count++;
  }
  const boundWord=bound=>bound.count+'e'+bound.order;
  if(omitted[1].count)retained.push('-'+boundWord(omitted[1]));
  const words=Object.freeze(other.concat(retained));
  return {words,resultTerms:words.length,errorWords:omitted.filter(bound=>bound.count).map(boundWord)};
 }
 function* compactArchive(values){
  // Retain the expansion cursor and finished blocks across proof suspensions.
  // Only append a block once its directed proof has completed.
  const partial=[],errors=[],block=[];
  let sourceTerms=0;
  function* flush(){
   const part=yield ()=>compact(block,{force:true});
   partial.push(...part.words);errors.push(...part.errorWords);block.length=0;
  }
  for(const word of L.expand(values)){
   if(++sourceTerms>65536)fail('quantity leaves exceed capacity','amount-unresolved');
   block.push(word);
   if(block.length===256)yield* flush();
  }
  if(block.length)yield* flush();
  const result=yield ()=>compact(partial,{force:true});
  return Object.freeze({...result,sourceTerms,compacted:true,
   errorWords:Object.freeze([...errors,...result.errorWords])});
 }
 function compact(values,{force=false,collapse=false,continuous=false}={}){
  // Keep the expensive failed flat preparation inside the resumable task.
  // Prepared sums can have different numeric rows for identical printed words.
  if(!collapse&&!continuous&&W.Core.Amount?.enabled()&&Array.isArray(values)&&
     !preparedInput(values)&&largeSumInput(values)){
   // L.expand reads scalar leaves as strings, including numeric legacy inputs.
   // Re-entering the same large input must not stringify its pages again.
   const memo=C.memo('archive-snapshots');
   let snapshots=memo.get('inputs');
   if(!snapshots){snapshots=new WeakMap();memo.set('inputs',snapshots);}
   let snapshot=snapshots.get(values);
   if(!snapshot||snapshot.length!==values.length||!snapshot.every((word,i)=>word===values[i])){
    snapshot=Object.freeze(Array.from(values,String));
    snapshots.set(values,snapshot);
   }
   const id=numericIdentity('archive-inputs',snapshot,()=>JSON.stringify(snapshot));
   return C.task('archive-cap|'+tailPolicy.id+'|'+force+'|'+id,function*(){
    let input;
    try{input=yield ()=>prepare(snapshot);}
    catch(error){
     if((error.capacityReason??error.message)!=='Quantity product term capacity')throw error;
     return yield* compactArchive(snapshot);
    }
    return yield ()=>compactPrepared(input,force,false,false);
   });
  }
  return compactPrepared(prepare(values),force,collapse,continuous);
 }
 function compactPrepared(input,force,collapse,continuous){
  const original=preparedWords.get(input);
  if(!W.Core.Amount?.enabled()||!force&&input.length<=tailPolicy.capacity&&!input.some(oversizedCoefficient))return Object.freeze({words:original,errorWords:Object.freeze([]),sourceTerms:input.length,resultTerms:input.length,compacted:false,policyId:tailPolicy.id});
  return C.task('tail-cap|'+tailPolicy.id+'|'+collapse+'|'+continuous+'|'+proofIdentity(input),function*(){
   // Final-form fallback: one directed signed coefficient prevents the exact
   // collector from recreating long gap-filled coefficients between retained rows.
   // Re-evaluate the ORIGINAL input so this bound includes the entire loss.
   if(collapse){
    const packed=yield ()=>compactGroupDirected(input,false,true,continuous);
    const result=finalizedRows(collect([packed.row])),loss=finalizedRows(collect([packed.error]));
    return Object.freeze({words:preparedWords.get(result),errorWords:preparedWords.get(loss),sourceTerms:input.length,resultTerms:result.length,compacted:true,policyId:tailPolicy.id});
   }
   // Projection chooses only the packing candidate/order. Directed intervals
   // below independently establish every rounding bound.
   const ordered=input.map(row=>({row,estimate:projectRow(row).abs()})).sort((a,b)=>(B.gt(b.estimate,a.estimate)?1:B.lt(b.estimate,a.estimate)?-1:0)|| (rowKey(a.row)<rowKey(b.row)?-1:rowKey(a.row)>rowKey(b.row)?1:0));
   const retained=[],rest=[];for(const {row}of ordered)(retained.length<tailPolicy.retainedFullRows&&!oversizedCoefficient(row)?retained:rest).push(row);
    const positive=Object.freeze(rest.filter(r=>r.n>0n)),negative=Object.freeze(rest.filter(r=>r.n<0n)),errors=[];
   for(const [group,isNegative]of [[positive,false],[negative,true]])if(group.length){const result=yield ()=>compactGroupDirected(group,isNegative);retained.push(result.row);if(result.error.n)errors.push(result.error);}
   const result=finalizedRows(collect(retained)),loss=finalizedRows(collect(errors));
   return Object.freeze({words:preparedWords.get(result),errorWords:preparedWords.get(loss),sourceTerms:input.length,resultTerms:result.length,compacted:true,policyId:tailPolicy.id});
  });
 }


 // Exact fractional part of a sparse quantity. Resource magnitudes never
 // become dense integers: work scales with the exponent spelling and divisor.
 // Signed rows are truncated individually; their bounded remainders are then
 // carried together, so cancellation cannot manufacture or lose an integer.
 // Modular evaluation of represented INTEGER power towers. Divisor <=1e9,
 // height <=8, and an integer top coordinate are an explicit support contract.
 // Euler lifting preserves non-coprime divisors (2/5 factors); no factoring of
 // arbitrary enormous denominators is attempted. All loops are work-owned.
 function modularPower(base,exponent,modulus){
  if(modulus===1n)return 0n;
  return C.task('integer-mod-power|'+base+'|'+exponent+'|'+modulus,function*(){
   let b=(base%modulus+modulus)%modulus,e=exponent,result=1n;
   while(e){yield ()=>{for(let i=0;i<8&&e;i++){if(e&1n)result=result*b%modulus;e>>=1n;if(e)b=b*b%modulus;}};}
   return result;
  });
 }
 function totient(modulus){return C.task('integer-totient|'+modulus,function*(){let n=modulus,value=n,p=2n;while(p*p<=n){yield ()=>{for(let i=0;i<128&&p*p<=n;i++,p=p===2n?3n:p+2n)if(n%p===0n){while(n%p===0n)n/=p;value=value/p*(p-1n);}};}if(n>1n)value=value/n*(n-1n);return value;});}
 function towerCap(height,top,limit){if(limit<=1n)return limit;if(!height)return top<limit?top:limit;const digits=BigInt(String(limit).length),e=towerCap(height-1,top,digits);if(e>=digits)return limit;const v=10n**e;return v<limit?v:limit;}
 function towerMod(height,top,modulus){if(modulus===1n)return 0n;if(!height)return top%modulus;return C.task('integer-tower-mod|'+height+'|'+top+'|'+modulus,function*(){const phi=yield ()=>totient(modulus);let exponent=yield ()=>towerMod(height-1,top,phi);if(towerCap(height-1,top,phi)>=phi)exponent+=phi;return yield ()=>modularPower(10n,exponent,modulus);});}
 function integerAtomMod(text,modulus){const value=B.BN(text);if(value.sign!==1||!Number.isInteger(value.layer)||value.layer<1||value.layer>8||value.mag<0)fail('整数幂塔超出当前求余范围','amount-integer-unresolved');const coordinate=atom(String(value.mag));if(coordinate.f.size||coordinate.d!==1n||coordinate.e<0n||coordinate.e>4096n)fail('整数幂塔坐标无法确认','amount-integer-unresolved');return towerMod(value.layer,coordinate.n*10n**coordinate.e,modulus);}
 function splitInteger(values){
  const input=prepare(values),key='amount-integer-split|'+proofIdentity(input);
  return C.task(key,function*(){
   const fractions=[];
   for(const row of input){
    const remainder=yield ()=>C.task(key+'|row|'+coefficientKey(row)+'|'+factorKey(row),function*(){
     if(row.f.size){
      if(row.d===1n&&row.e>=0n&&[...row.f].every(([atom,count])=>count>0n&&(()=>{try{L.integer(atom);return true;}catch(_){return false;}})()))return null;
      // A proper fraction contributes the signed row itself, including a
      // reciprocal tower. Its denominator never needs integer factorization.
      if(projectRow(row).abs().lt(1) &&
         (yield ()=>sign([pack(row.n<0n?negateRow(row):row),'-1']))<0)return row;
      if(row.e< -9n||[...row.f.values()].some(count=>count<0n))fail('当前进度的整数边界暂时无法确认，本次操作未提交','amount-integer-unresolved');
      const denominator=row.d*(row.e<0n?10n**(-row.e):1n);
      if(denominator>1000000000n)fail('当前整数求余分母超过支持范围，本次操作未提交','amount-integer-unresolved');
      let rest=row.n%denominator;
      if(row.e>0n){const power=yield ()=>modularPower(10n,row.e,denominator);rest=rest*power%denominator;}
      for(const [text,count] of row.f){const base=yield ()=>integerAtomMod(text,denominator),power=yield ()=>modularPower(base,count,denominator);rest=rest*power%denominator;}
      return rest?canonical({n:rest,d:denominator,e:0n,f:emptyFactors}):null;
     }
     if(row.e<0n){
      // When the coefficient has fewer digits than the negative exponent,
      // its magnitude is already below one. Preserve it without expansion.
      if(-row.e>=BigInt(String(abs(row.n)).length))return row;
      const denominator=row.d*10n**(-row.e),rest=row.n%denominator;
      return rest?canonical({...row,n:rest}):null;
     }
     if(row.d===1n)return null;
     let exponent=row.e,base=10n%row.d,power=1n%row.d;
     while(exponent){
      // At most eight modular squarings per uninterruptible callback.
      yield ()=>{for(let i=0;i<8&&exponent;i++){if(exponent&1n)power=power*base%row.d;exponent>>=1n;if(exponent)base=base*base%row.d;}};
     }
     const rest=(row.n%row.d)*power%row.d;
     return rest?canonical({...row,n:rest,e:0n}):null;
    });
    if(remainder)fractions.push(remainder);
   }
   if(!fractions.length)return Object.freeze({fractionWords:Object.freeze([])});
   const words=yield ()=>preparedWords.get(finalizedRows(collect(fractions)));
   let lo=-fractions.length,hi=fractions.length+1;
   while(hi-lo>1){const mid=Math.floor((lo+hi)/2),order=yield ()=>sign([...words,String(-mid)]);if(order>=0)lo=mid;else hi=mid;}
   const fractionWords=yield ()=>Object.freeze(normalize([...words,String(-lo)]));
   return Object.freeze({fractionWords});
  });
 }
 // Finite economic values share a deterministic coefficient rule. Common
 // factors stay symbolic; only the rational coefficient is quantized. Sparse
 // decimal bounds avoid log/exp certification and huge exponent expansion.
 // A remote symbolic term may have no representable absolute logarithm.
 // Its magnitude only nominates the basis. Exact signed comparisons against
 // adjacent coefficient cells decide the fee, including an invisible +/-1.
 function* remoteFeeCell(rows,places){
  let anchor=null;
  for(const row of rows)if(row.n>0n&&(!anchor||projectRow(row).gt(projectRow(anchor))))anchor=row;
  if(!anchor)return null;
  const words=preparedWords.get(rows),coefficientOrder=rationalOrder(anchor.n,anchor.d);
  const cell=(n,e)=>canonical({n,d:1n,e,f:anchor.f});
  const compare=row=>sign([...words,pack(negateRow(row))]);
  let order=anchor.e+coefficientOrder;
  if((yield ()=>compare(cell(1n,order)))<0)order--;
  const e=order-BigInt(places-1),shift=anchor.e-e;
  const floor=(anchor.n*(shift>0n?10n**shift:1n))/(anchor.d*(shift<0n?10n**(-shift):1n));
  const min=10n**BigInt(places-1),max=min*10n;
  for(const offset of [0n,-1n,1n]){
   const n=floor+offset;
   if(n<min||n>=max)continue;
   const lower=cell(n,e),above=yield ()=>compare(lower);
   if(above<0)continue;
   const upper=cell(n+1n,e),below=above===0?0:yield ()=>compare(upper);
   if(below>0)continue;
   const fee=above===0?lower:upper,error=above===0||below===0?[]:[cell(1n,e)];
   return Object.freeze({words:preparedWords.get(finalizedRows([fee])),errorWords:preparedWords.get(finalizedRows(error))});
  }
  return null;
 }
 function finiteEconomic(values,places=18,up=true){
  const input=prepare(values),original=preparedWords.get(input);
  if(!input.length)return Object.freeze({words:original,errorWords:Object.freeze([])});
  if(input.length===1&&input[0].d===1n&&String(abs(input[0].n)).length<=places)return Object.freeze({words:original,errorWords:Object.freeze([])});
  const key='economic-finite|'+places+'|'+up+'|'+proofIdentity(input);
  return C.task(key,function*(){
   if(!input.every(row=>factorKey(row)===factorKey(input[0]))){
    // Mixed symbolic bases retain the established bounded certificate path.
    let bounded;
    try{bounded=yield ()=>compactGroupDirected(input,false,true,true);}
    catch(error){
     if(!up||!error.capacity)throw error;
     const fee=yield* remoteFeeCell(input,places);
     if(fee)return fee;
     throw error;
    }
    const upper=up?yield ()=>finalizedRows(collect([bounded.row,bounded.error])):finalizedRows([bounded.row]);
    const result=yield ()=>finiteEconomic(preparedWords.get(upper),places,up);
    return Object.freeze({words:result.words,errorWords:preparedWords.get(finalizedRows(collect([bounded.error,...prepare(result.errorWords)])))});
   }
   let order=input[0].e+rationalOrder(input[0].n,input[0].d);
   for(const row of input){const next=row.e+rationalOrder(row.n,row.d);if(next>order)order=next;}
   let quantum=order-BigInt(places+12);
   for(let pass=0;pass<34;pass++,quantum-=64n){
    let lo=0n,hi=0n;
    for(const row of input){const pair=yield ()=>{
     if(row.e+rationalOrder(row.n,row.d)<quantum)return row.n<0n?[-1n,0n]:[0n,1n];
     const shift=row.e-quantum;if(abs(shift)>8192n)fail('费用系数超出当前支持范围，操作未提交','economic-policy-unresolved');
     const n=row.n*(shift>0n?10n**shift:1n),d=row.d*(shift<0n?10n**(-shift):1n),q=n/d,r=n%d;
     return r<0n?[q-1n,q]:r>0n?[q,q+1n]:[q,q];
    };lo+=pair[0];hi+=pair[1];}
    if(lo<=0n|| (hi-lo)*1000000000000n>lo)continue;
    const shift=Math.max(0,String(hi).length-places),unit=10n**BigInt(shift),n=up?(hi+unit-1n)/unit:lo/unit;
    const result=canonical({n,d:1n,e:quantum+BigInt(shift),f:input[0].f});
    const error=canonical({n:up?n*unit-lo:hi-n*unit,d:1n,e:quantum,f:input[0].f});
    return Object.freeze({words:preparedWords.get(finalizedRows([result])),errorWords:preparedWords.get(finalizedRows(error.n?[error]:[]))});
   }
   fail('费用相消边界超出当前支持范围，操作未提交','economic-policy-unresolved');
  });
 }
 const economyPolicy=Object.freeze({version:1,priceDigits:18,incomeDigits:32,relativeErrorTarget:'1e-9'});
 const continuousPolicy=Object.freeze({id:'final-continuous-32-v2',version:2,coefficientDigits:32,terms:2,relativeErrorLimit:'1e-24'});
 const needsContinuousCompaction=values=>{
  if(!values.length)return false;
  if(values.length===1&&!preparedInput(values)&&/^[1-9]\d{0,31}e-?\d+$/.test(values[0]))return false;
  const rows=prepare(values);
  if(rows.length>continuousPolicy.terms)return true;
  return rows.some(row=>{
   if(row.d!==1n)return true;
   const digits=String(abs(row.n)),width=continuousPolicy.coefficientDigits;
   if(digits.length<=width)return false;
   // A decimal carry can join a small exact correction to a distant
   // principal (e.g. 1e99 + 3.7). Preserve two short limbs when their
   // intervening gap is all zero. Never retain an unbounded zero span.
   return rows.length!==1||row.f.size!==0||digits.length<=2*width||
    digits.length>4*width||!/^[0]+$/.test(digits.slice(width,-width));
  });
 };
 W.Core.AmountProducts=Object.freeze({createLiteralCache,remoteTower,towerProduct,exactFractionArchive,boundedTowerFunding,fundingUpperWord,fractionalTowerCredit,positiveFundingBins,loadNormalizationSteps,fundingKinds,creditFundingTail,retainFundingTail,isIndexedTail:words=>indexedTails.has(words),prepareFundingView,prepareTowerPrice,fundingOrder,samePreparedSum,positivePreparedView,ownFundingWords,isOwnedFundingWords:words=>ownedFundingWords.has(words),economyPolicy,finiteEconomic,continuousPolicy,needsContinuousCompaction,splitInteger,compact,boundFundingArchive,tailPolicy,needsCompaction,termCount:values=>prepare(values).length,wordKinds,compareRanges,scalarBounds,prepareFormulaQuotient,numericIdentity,preparedView:values=>{const rows=preparedInput(values);return rows?preparedWords.get(rows):null;},extended:values=>{const rows=preparedInput(values);return rows?extendedRows.get(rows):null;},wordView:values=>preparedWords.get(prepare(values)),copyPrepared,sumView,isPrepared:values=>preparedInput(values)!==null,separatedPositiveProduct,mathWorkMemo,workMemo,inputKey,releaseWorkMemo,numericLog,coordinatePower10,isProduct,hasProduct,validate:raw=>{token(raw);return String(raw);},normalize,prepareNormalization,multiply,divide,sign,value,logarithm});
}(window.WIS));
