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
  #preparedWords;#rowKinds;#rowSigns;#extendedRows;
  static preparedWords=Object.freeze({has:value=>FinalizedRows.has(value)&&value.#preparedWords!==undefined,get:value=>FinalizedRows.has(value)?value.#preparedWords:undefined,set:(value,entry)=>{if(FinalizedRows.has(value))value.#preparedWords=entry;}});
  static rowKinds=Object.freeze({has:value=>FinalizedRows.has(value)&&value.#rowKinds!==undefined,get:value=>FinalizedRows.has(value)?value.#rowKinds:undefined,set:(value,entry)=>{if(FinalizedRows.has(value))value.#rowKinds=entry;}});
  static rowSigns=Object.freeze({has:value=>FinalizedRows.has(value)&&value.#rowSigns!==undefined,get:value=>FinalizedRows.has(value)?value.#rowSigns:undefined,set:(value,entry)=>{if(FinalizedRows.has(value))value.#rowSigns=entry;}});
  static extendedRows=Object.freeze({has:value=>FinalizedRows.has(value)&&value.#extendedRows!==undefined,get:value=>FinalizedRows.has(value)?value.#extendedRows:undefined,set:(value,entry)=>{if(FinalizedRows.has(value))value.#extendedRows=entry;}});
 }
 const { rowKeys,packedRows,coefficientKeys,rowProjections,rowLogCertificates,roughRows,negativeRows }=CanonicalRow,{ factorKeys,roughFactors }=CanonicalFactors,{ preparedWords,rowKinds,rowSigns,extendedRows }=FinalizedRows;
 const emptyFactors=new CanonicalFactors(new Map());
 const sumRanges=new WeakMap(),wordRanges=new WeakMap(),normalizedInputs=new WeakMap(),encodedInputs=new WeakMap(),tokenCache=new Map(),atomCache=new Map();let tokenBytes=0,atomBytes=0;
 const gcd=(a,b)=>{a=abs(a);while(b){const t=a%b;a=b;b=t;}return a||1n;};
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
 function canonical(row,splitWide=false){if(CanonicalRow.has(row))return row;let {n,d,e}=row;if(d<=0n)fail('Quantity product denominator');const g=gcd(n,d);n/=g;d/=g;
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
 function token(raw){if(tokenCache.has(raw))return tokenCache.get(raw);if(typeof raw!=='string'||raw.length>1048576)fail('Quantity product page capacity','amount-unresolved');const m=/^(-?)(@product:.*?)(?:\*([1-9]\d*))?$/.exec(raw);if(!m||!m[2].startsWith(PREFIX)||m[3]?.length>2048)fail('Quantity product page version/format');let v;try{v=JSON.parse(m[2].slice(PREFIX.length));}catch(e){fail('Quantity product JSON');}
  if(!v||Array.isArray(v)||Object.keys(v).sort().join(',')!=='d,e,f,n'||typeof v.n!=='string'||! /^-?(0|[1-9]\d*)$/.test(v.n)||typeof v.d!=='string'||! /^[1-9]\d*$/.test(v.d)||typeof v.e!=='string'||! /^-?(0|[1-9]\d*)$/.test(v.e)||!Array.isArray(v.f)||v.f.length>128)fail('Quantity product shape');
  if(v.n.length>2049||v.d.length>2048||v.e.length>4097)fail('Quantity product input capacity','amount-unresolved');const f=new Map();
  for(const pair of v.f){if(!Array.isArray(pair)||pair.length!==2||typeof pair[0]!=='string'||pair[0].length>8192||!B.isNumericText(pair[0])||!B.parseFinite(pair[0])||B.lte(pair[0],0)||typeof pair[1]!=='string'||! /^-?[1-9]\d*$/.test(pair[1])||pair[1].length>2049)fail('Quantity product factor');const count=BigInt(pair[1]);digits(count);f.set(pair[0],(f.get(pair[0])||0n)+count);}
  const result=canonical({n:BigInt(v.n)*(m[1]?-1n:1n)*BigInt(m[3]||1),d:BigInt(v.d),e:BigInt(v.e),f});if(raw.length<=65536){while(tokenCache.size>=1024||tokenBytes+raw.length>1048576){const first=tokenCache.keys().next().value;tokenBytes-=first.length;tokenCache.delete(first);}tokenCache.set(raw,result);tokenBytes+=raw.length;}return result;
 }
 function atom(text){
  if(atomCache.has(text)){const old=atomCache.get(text);atomCache.delete(text);atomCache.set(text,old);return old.value;}
  const value=parseAtom(text),bytes=text.length+String(value.n).length+String(value.d).length+String(value.e).length+[...value.f].reduce((n,[k,v])=>n+k.length+String(v).length,0);
  if(bytes<=65536){while(atomCache.size>=4096||atomBytes+bytes>2097152){const key=atomCache.keys().next().value;atomBytes-=atomCache.get(key).bytes;atomCache.delete(key);}atomCache.set(text,{value,bytes});atomBytes+=bytes;}return value;
 }
 function parseAtom(text){const m=/^(-?)(\d+)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(text);if(m){if(m[2].length+(m[3]?.length||0)>2048||String(m[4]||0).length>4097)fail('Quantity decimal product capacity','amount-unresolved');return canonical({n:BigInt(m[1]+m[2]+(m[3]||'')),d:1n,e:BigInt(m[4]||0)-BigInt((m[3]||'').length),f:new Map()});}
  if(!B.isNumericText(text)||!B.parseFinite(text))fail('Quantity product numeric atom');const normalized=[...L.expand(L.safeNormalize([text]))];if(normalized.length!==1)fail('Quantity product atom normalization');const word=normalized[0],match=/^(.*?)(?:\*([1-9]\d*))?$/.exec(word);if(/^-?\d+(?:\.\d*)?(?:e[+-]?\d+)?$/i.test(match[1])){const v=atom(match[1]),count=BigInt(match[2]||1);return count===1n?v:canonical({...v,n:v.n*count});}
  const negative=match[1].startsWith('-'),factor=negative?match[1].slice(1):match[1];return canonical({n:(negative?-1n:1n)*BigInt(match[2]||1),d:1n,e:0n,f:new Map([[factor,1n]])});
 }
 const ratioRowCache=new Map();let ratioRowCharacters=0;
 function ratioRows(text){
  if(W.Core.Amount?.enabled()&&ratioRowCache.has(text)){const entry=ratioRowCache.get(text);ratioRowCache.delete(text);ratioRowCache.set(text,entry);return entry.rows;}
  let r;
  if(W.Core.AmountLedger?.ratioValue)r=W.Core.AmountLedger.ratioValue(text);
  else {const m=/^(-?)(.*?)(?:\*([1-9]\d*))?$/.exec(text),body=m[2];if(!body.startsWith('@ratio:1:'))fail('Quantity rational page version');let v;try{v=JSON.parse(body.slice(9));}catch(e){fail('Quantity rational JSON');}r=Q.read(v);if(m[1])r=Q.negate(r);if(m[3])r=Q.multiply(r,Q.decimal(m[3]));}
  if(W.Core.RankExact.is(r))fail('Quantity rational expression unsupported','amount-unresolved');
  const result=Object.freeze(rows(r.terms).flatMap(t=>canonical({...t,d:t.d*BigInt(r.denominator)},true)));
  const characters=text.length+result.reduce((n,row)=>n+String(row.n).length+String(row.d).length+String(row.e).length+[...row.f].reduce((s,[key,count])=>s+key.length+String(count).length,0),0);
  if(W.Core.Amount?.enabled()&&characters<=65536){while(ratioRowCache.size>=4096||ratioRowCharacters+characters>2097152){const key=ratioRowCache.keys().next().value;ratioRowCharacters-=ratioRowCache.get(key).characters;ratioRowCache.delete(key);}ratioRowCache.set(text,{rows:result,characters});ratioRowCharacters+=characters;}return result;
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
 function rows(values){
  const result=[];let chunks=null,total=0;
  for(const raw of L.expand(values)){const text=String(raw),m=/^(.*?)(?:\*([1-9]\d*))?$/.exec(text);if(m[2]?.length>2048)fail('Quantity product repetition capacity','amount-unresolved');const count=BigInt(m[2]||1);let parsed;
   if(isProduct(text))parsed=[token(text)];
   else if(/^-?@ratio:/.test(text))parsed=ratioRows(text);
   else {parsed=splitDecimalRows(m[1],count);if(!parsed){const value=atom(m[1]);parsed=[count===1n?value:canonical({...value,n:value.n*count})];}}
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
   else merged.push(word);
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
 function* cancelWidePairs(group){
  if(!group.some(row=>row.n<0n)||!group.some(row=>row.n>0n))return null;
  const ranked=[];
  for(const row of group){
   ranked.push({row,order:row.e+rationalOrder(row.n,row.d)});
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
   const g=gcd(a.d,b.d),left=b.d/g,right=a.d/g;
   let n=a.n*left*10n**(a.e-e)+b.n*right*10n**(b.e-e),d=a.d*left;
   if(!n){out.pop();continue;}
   const divisor=gcd(n,d);n/=divisor;d/=divisor;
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
  return finishSteps(collectSteps(input,limit,false));
 }
 // If an exponent bucket cannot be stored as one fraction, retry with
 // separate denominators. Equal denominators still cancel exactly. Include
 // them in the carry check too, so distinct fractions do not re-key forever.
 const fractionKey=row=>rowKey(row)+'/'+row.d;
 function* collectSteps(input,limit,sliced=true,separate=false){
  const bucket=separate?fractionKey:rowKey;
  let processed=0;
  if(input.length===1){const row=canonical(input[0]);return row.n?[row]:[];}
  const table=new Map();for(const raw of input){if(sliced&&++processed%64===0)yield;const r=canonical(raw);if(!r.n)continue;const key=bucket(r),old=table.get(key);
   if(old){let n=old.d===r.d?old.n+r.n:old.n*r.d+r.n*old.d,d=old.d===r.d?old.d:old.d*r.d;const g=gcd(n,d);n/=g;d/=g;const merged={...old,n,d};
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
   appendArithmeticRow(result,row,limit);
  }
  const compacted=!sliced&&input.length<256?compactCoefficients(result):
   yield* compactCoefficientsSteps(result,sliced,false);
  if(compacted.length<result.length)return yield* collectSteps(compacted,limit,sliced);
  if(result.some(r=>table.get(bucket(r))!==undefined&&table.get(bucket(r)).e!==r.e)||new Set(result.map(bucket)).size!==result.length)
   return yield* collectSteps(result,limit,sliced);
  return result.sort((a,b)=>rowKey(a)<rowKey(b)?-1:rowKey(a)>rowKey(b)?1:0);
 }
 function pack(r){r=canonical(r);if(packedRows.has(r))return packedRows.get(r);const result=packRow(r);packedRows.set(r,result);return result;}
 function packRow(r){r=canonical(r);if(!r.n)return null;const sign=r.n<0n?'-':'',n=abs(r.n);
  if(!r.f.size)return r.d===1n?String(r.n)+'e'+String(r.e):sign+'@ratio:1:'+JSON.stringify({terms:[String(n)+'e'+String(r.e)],denominator:String(r.d)});
  if(r.f.size===1&&[...r.f.values()][0]===1n){
    let numerator=n,denominator=r.d;
    if(r.e>=0n&&BigInt(String(n).length)+r.e<=2048n)numerator*=10n**r.e;
    else if(r.e<0n&&BigInt(String(r.d).length)-r.e<=2048n)denominator*=10n**(-r.e);
    else return sign+PREFIX+JSON.stringify({n:String(n),d:String(r.d),e:String(r.e),f:[...r.f].map(([k,v])=>[k,String(v)])});
    const factor=[...r.f.keys()][0],term=factor+(numerator===1n?'':'*'+numerator);if(denominator===1n)return sign+term;return sign+'@ratio:1:'+JSON.stringify({terms:[term],denominator:String(denominator)});
  }
  return sign+PREFIX+JSON.stringify({n:String(n),d:String(r.d),e:String(r.e),f:[...r.f].map(([k,v])=>[k,String(v)])});
 }

 // Work-private complete-input caches are bounded by total key text, not
 // by a128-word cliff inside the supported4096-word numerical domain.
 const numericMemoKey=Symbol('numeric input memo');
 class NumericInputMemo extends Map {
  constructor(){super();this.characters=0;}
  get(key){if(!super.has(key))return undefined;const value=super.get(key);super.delete(key);super.set(key,value);return value;}
  delete(key){if(!super.has(key))return false;this.characters-=key.length;return super.delete(key);}
  clear(){super.clear();this.characters=0;}
  set(key,value){if(typeof key!=='string'||key.length>1048576)return this;if(super.has(key))this.delete(key);while(this.size>=512||this.characters+key.length>8388608)this.delete(super.keys().next().value);super.set(key,value);this.characters+=key.length;return this;}
 }
 function numericMemo(owner){if(!owner)return null;let memo=owner.get(numericMemoKey);if(!memo){memo=new NumericInputMemo();owner.set(numericMemoKey,memo);}return memo;}
 function workMemo(name){return numericMemo(W.Core.RankExact?.memo(name));}
 function mathWorkMemo(name){return numericMemo(C.memo(name));}
 function releaseWorkMemo(owner){owner?.get(numericMemoKey)?.clear();}
 function inputKey(values){if(!Array.isArray(values)||values.length>4096)return null;const frozen=Object.isFrozen(values);if(frozen&&encodedInputs.has(values))return encodedInputs.get(values);const copy=[];let characters=0,cacheable=frozen;for(let i=0;i<values.length;i++){const value=values[i];if(typeof value!=='string'||(characters+=value.length)>1048576)return null;if(cacheable){const descriptor=Object.getOwnPropertyDescriptor(values,String(i));if(!descriptor||!('value' in descriptor)||descriptor.value!==value)cacheable=false;}copy.push(value);}const key=JSON.stringify(copy);if(key.length>1048576)return null;if(cacheable)encodedInputs.set(values,key);return key;}
 function preparedInput(values){const entry=normalizedInputs.get(values);return entry&&(values===entry.words||values.length===entry.words.length&&entry.words.every((word,i)=>values[i]===word))?entry.rows:null;}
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
 const archiveKinds=new Map();
 let archiveCharacters=0;
 const kindOfLeaf=word=>isProduct(word)?1:/^-?@ratio:/.test(word)?2:0;
 function wordKinds(values){
  const rows=preparedInput(values);
  if(rows)return rowKinds.get(rows);
  let kinds=0;
  for(const word of values){
   const text=typeof word==='string',archive=text&&/^-?@sum:/.test(word);
   // A short repetition cannot exceed the ledger's 2048-digit count limit.
   // An unarchived leaf expands to its original text, including its suffix.
   if(text&&!archive&&(word.length<=2048||!word.includes('*'))){kinds|=kindOfLeaf(word);continue;}
   if(archive&&archiveKinds.has(word)){kinds|=archiveKinds.get(word);continue;}
   let found=0;
   for(const leaf of L.expand([word]))found|=kindOfLeaf(leaf);
   if(archive&&word.length<=16384){
    if(archiveKinds.size>=256||archiveCharacters+word.length>262144){archiveKinds.clear();archiveCharacters=0;}
    const owned=word.split('').join('');
    archiveKinds.set(owned,found);archiveCharacters+=owned.length;
   }
   kinds|=found;
  }
  return kinds;
 }
 function registerRows(rows,words,signs,kinds){
  const result=Object.freeze(new FinalizedRows(rows));Object.freeze(words);
  preparedWords.set(result,words);rowSigns.set(result,signs);rowKinds.set(result,kinds);extendedRows.set(result,kinds!==0);
  normalizedInputs.set(words,{rows:result,words});return result;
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
 function collectLongInput(key,decoded){
  const old=collectedInputs.get(key);
  if(old&&old.input.length===decoded.length&&decoded.every((row,i)=>{
   const prior=old.input[i];
   return row===prior||row.n===prior.n&&row.d===prior.d&&rowKey(row)===rowKey(prior);
  }))return old.result.slice();
  const result=collect(decoded),size=decoded.length+result.length;
  if(old)forgetCollection(key);
  while(collectedInputs.size>=12||collectedCharacters+key.length>2097152||collectedRowCount+size>16384){
   forgetCollection(collectedInputs.keys().next().value);
  }
  collectedInputs.set(key,{input:decoded,result:result.slice(),size});collectedCharacters+=key.length;collectedRowCount+=size;
  return result;
 }
 function prepare(values,deferCollection=false){
  const prepared=preparedInput(values);if(prepared)return deferCollection?()=>prepared:prepared;
  const key=inputKey(values),scope=key===null?null:workMemo('amount-product-nodes');
  if(scope?.has(key)){
   const cached=scope.get(key);return deferCollection?()=>cached:cached;
  }
  const decoded=rows(values),share=values.length>=64&&key!==null&&W.Core.Amount?.enabled();
  if(deferCollection)return ()=>finishPreparation(key,scope,decoded,share);
  return finishPreparation(key,scope,decoded,share);
 }
 function finishPreparation(key,scope,decoded,share){
  const result=finalizedRows(share?collectLongInput(key,decoded):collect(decoded)),words=preparedWords.get(result);
  if(scope){scope.set(key,result);const alias=inputKey(words);if(alias!==null)scope.set(alias,result);}
  return result;
 }
 function copyPrepared(values){const copy=values.slice(),rows=preparedInput(values);if(rows)normalizedInputs.set(copy,{rows,words:preparedWords.get(rows)});return copy;}
 function normalizedCopy(result){const words=preparedWords.get(result),copy=words.slice();normalizedInputs.set(copy,{rows:result,words});return copy;}
 const normalize=values=>normalizedCopy(prepare(values));
 // This single operation retains its decoded input while its collector is suspended.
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
  const affected=blocks.map(block=>[...touched].some(key=>block.factors.has(key)));
  // With the small operand first, leave overlapping carries to the original
  // ordered collector. Disjoint groups are independent in both operand orders.
  if(!leftBlocks&&affected.some(Boolean))return null;
  const changed=[];
  for(let i=0;i<blocks.length;i++)if(affected[i])for(const row of blocks[i].rows)if(touched.has(factorKey(row)))changed.push(row);
  const updates=collect([...changed,...incoming]),next=[];let cursor=0;
  for(let i=0;i<blocks.length;i++){
   const block=blocks[i],start=cursor;
   while(cursor<updates.length&&(i===blocks.length-1||rowKey(updates[cursor])<=block.lastKey))cursor++;
   if(!affected[i]&&start===cursor){next.push(block);continue;}
   const rows=affected[i]?block.rows.filter(row=>!touched.has(factorKey(row))):block.rows;
   const merged=rows.concat(updates.slice(start,cursor)).sort((a,b)=>rowKey(a)<rowKey(b)?-1:rowKey(a)>rowKey(b)?1:0);
   appendFundingBlocks(next,merged);
  }
  const rows=registerRows([].concat(...next.map(b=>b.rows)),[].concat(...next.map(b=>b.words)),
   next.reduce((flags,b)=>flags|b.signs,0),next.reduce((flags,b)=>flags|b.kinds,0));
  if(rows.length>=32)fundingBlocks.set(rows,next);
  return preparedWords.get(rows);
 }
 function collectAddition(left,right,limit=productRowsLimit){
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
 function sumView(a,b,inverse=false,known=null){
  let left,right;
  try{
   left=prepare(a);right=prepare(b);
   if(left.length+right.length>4096){
    if(inverse)return largeDifference(left,right);
    const rows=finalRows(collectAddition(left,right,workingRowsLimit),'Quantity sum term capacity','add');
    return preparedWords.get(finalizedRows(rows));
   }
   const memo=mathWorkMemo('amount-product-sum-views'),key=inverse+'|'+proofIdentity(left)+'|'+proofIdentity(right);
   if(memo?.has(key))return memo.get(key);
   let words=fundingSum(left,right,inverse)||known&&!inverse&&confirmedFundingSum(left,right,known);
   if(!words){
    if(C.isWorkActive()&&left.length+right.length>=256){
     const rows=C.task('amount-sum-collect|'+key,()=>collectAdditionSteps(left,right,productRowsLimit,inverse));
     words=preparedWords.get(finalizedRows(rows.slice()));
    }else words=preparedWords.get(finalizedRows(collectAddition(left,inverse?right.map(negateRow):right)));
   }
   if(memo)memo.set(key,words);return words;
  }catch(error){describeCapacity(error,inverse?'subtract':'add',left,right);throw error;}
 }
 function appendArithmeticRow(result,row,limit=productRowsLimit){
  const value=canonical(row,true);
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
 function divide(a,b){
  let left,right;
  try{
   right=prepare(b);
   const result=[];
   if(right.length!==1||!right[0].n)fail('Quantity quotient requires a single confirmed monomial','amount-unresolved');
   if(right[0].n<0n)fail('Quantity quotient denominator negative');
   left=prepare(a);
   for(const x of left)appendArithmeticRow(result,combine(x,right[0],true));
   return copyPrepared(preparedWords.get(finalizedRows(collect(result))));
  }catch(error){describeCapacity(error,'divide',left,right);throw error;}
 }
 // Completed proofs of numeric atoms contain only immutable integer bounds.
 // They have no state, source, policy, callback or candidate owner in the key.
 const logCertificates=new Map();let logCertificateBytes=0;
 function numericLog(c,key,factory){
  if(c!==C.context(c.places))fail('Numeric logarithm context invalid');
  const id=c.places+'|'+key;
  if(logCertificates.has(id)){const old=logCertificates.get(id);logCertificates.delete(id);logCertificates.set(id,old);return old.value;}
  const result=C.task('amount-numeric-log|'+id,factory);if(result==null)return result;
  const interval=result.log||result;if(typeof interval.lo!=='bigint'||typeof interval.hi!=='bigint'||interval.lo>interval.hi)fail('Numeric logarithm certificate invalid');
  const bounds=Object.freeze({lo:interval.lo,hi:interval.hi}),value=result.log?Object.freeze({log:bounds,negative:result.negative}):bounds;
  const bytes=id.length+String(bounds.lo).length+String(bounds.hi).length;
  if(bytes<=65536){while(logCertificates.size>=4096||logCertificateBytes+bytes>2097152){const oldest=logCertificates.keys().next().value;logCertificateBytes-=logCertificates.get(oldest).bytes;logCertificates.delete(oldest);}logCertificates.set(id,{value,bytes});logCertificateBytes+=bytes;}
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
  const memo=ownerMemo||C.memo('numeric-identities|'+namespace);let data=memo.get('ids');if(!data){data={values:new WeakMap(),keys:new Map(),characters:0,next:ownerMemo?0n:0};memo.set('ids',data);}
  if(!data.values.has(value)){
   const key=encode();let id=data.keys.get(key);
   if(id===undefined){
    // Optional result identities may evict text keys: a fresh monotonic ID
    // only misses a result cache. Proof-task identities must never evict,
    // because recreating an equal input after suspension must find its task.
    if(!ownerMemo&&(data.keys.size>=131072||data.characters+key.length>67108864))fail('Private numeric identity capacity','amount-unresolved');
    id=++data.next;
    if(!ownerMemo||key.length<=1048576){
     if(ownerMemo)while(data.keys.size>=512||data.characters+key.length>8388608){const oldest=data.keys.keys().next().value;data.characters-=oldest.length;data.keys.delete(oldest);}
     data.keys.set(key,id);data.characters+=key.length;
    }
   }else if(ownerMemo){data.keys.delete(key);data.keys.set(key,id);}
   data.values.set(value,id);
  }return data.values.get(value);
 }
 function proofIdentity(value){return numericIdentity('product-inputs',value,()=>{if(!Array.isArray(value))return 'row|'+pack(value);const words=preparedWords.get(value)||value.map(pack);return 'sum|'+(inputKey(words)??JSON.stringify(words));});}
 function rowLog(row,c){const old=W.Core.Amount?.enabled()?rowLogCertificates.get(row):null;if(old?.context===c)return old.value;const value=numericLog(c,'monomial|'+pack(row),function*(){let out=c.fraction(row.e);const coefficient=yield ()=>c.logFraction(abs(row.n),row.d),ln10=yield ()=>c.logFraction(10n,1n);out=c.add(out,c.div(coefficient,ln10));for(const [text,count]of row.f){const part=yield ()=>atomLog(text,c);out=c.add(out,c.times(part,count));}return out;});if(W.Core.Amount?.enabled()){const floor=n=>n>=0n?n/c.scale:-((-n+c.scale-1n)/c.scale),ceil=n=>-floor(-n);rowLogCertificates.set(row,Object.freeze({context:c,value,bounds:Object.freeze({lo:floor(value.lo),hi:ceil(value.hi)})}));}return value;}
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
 function roughAtomLog(text){return boundedAtomLog(text,false);}
 function boundedAtomLog(text,tight){const m=decimalAtomPattern.exec(text);if(m){const n=BigInt(m[2]+(m[3]||''));if(!n)return null;const e=BigInt(m[4]||0)-BigInt((m[3]||'').length),digits=String(n).length;return {lo:e+BigInt(digits-1),hi:e+BigInt(digits)};}
  // Coarse integer bounds need at most4097 digits here; even the512-place
  // cutoff product stays below the8192-digit proof capacity. Fine logarithms
  // retain their existing2048 coordinate limit.
  const value=B.BN(text);if(value.layer!==2||Math.abs(value.mag)>4096)return null;return roughTowerLog(value,tight);
 }
 function roughFactorLog(factors){if(roughFactors.has(factors))return roughFactors.get(factors);let lo=0n,hi=0n;for(const [text,count]of factors){const b=roughAtomLog(text);if(!b){roughFactors.set(factors,null);return null;}lo+=count>=0n?count*b.lo:count*b.hi;hi+=count>=0n?count*b.hi:count*b.lo;}const result=Object.freeze({lo,hi});roughFactors.set(factors,result);return result;}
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
  if(wordRanges.has(values))return wordRanges.get(values);
  const r=prepare(values);
  if(!sumRanges.has(r))sumRanges.set(r,positiveRowRange(r));
  const out=sumRanges.get(r);
  // Encoded inputs are immutable own string data, validated before reaching
  // here. Frozen accessors and detached mutable copies never inherit trust.
  if(encodedInputs.has(values)||values===preparedWords.get(r))wordRanges.set(values,out);return out;
 }
 // Directed significand intervals for exact rational rows. Comparing an
 // inverse probe must not first construct a thousands-digit difference.
 // No stored value is rounded: overlap always returns to the exact comparator.
 const rationalRanges=new WeakMap();
 function rationalRange(values){
  const rows=prepare(values);if(rationalRanges.has(rows))return rationalRanges.get(rows);
  const remember=value=>{const result=value&&Object.freeze(value);rationalRanges.set(rows,result);return result;};
  if(!rows.length||rows.some(row=>row.f.size))return remember(null);
  const range=signedRationalBounds(rows,24n);
  return remember(range.lo>0n?range:null);
 }
 // All rows are plain fractions with <=2048-digit coefficients. Working
 // relative to the largest order keeps non-remote shifts in [-2047,6143]
 // even at 4096 places, independent of the absolute resource exponent.
 function signedRationalBounds(rows,places){
  const orders=rows.map(row=>row.e+BigInt(String(abs(row.n)).length-String(row.d).length));
  const order=orders.reduce((a,b)=>a>b?a:b);let lo=0n,hi=0n;
  for(let i=0;i<rows.length;i++){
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
  const left=positiveRange(a),right=positiveRange(b);
  if(left&&right){if(left.lo>right.hi)return 1;if(right.lo>left.hi)return -1;}
  if(!W.Core.Amount?.enabled())return null;
  const x=rationalRange(a),y=rationalRange(b);if(!x||!y)return null;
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
 function proof(prepared,c,withLog){return C.task('product-proof|'+c.places+'|'+withLog+'|'+proofIdentity(prepared),function*(){let remotePositive=0n,remoteNegative=0n;const entries=[],bounds=prepared.map(row=>{const known=rowLogCertificates.get(row);return known?.context===c?known.bounds:roughRowLog(row);});let anchor=0;
  for(let i=1;i<bounds.length;i++)if(bounds[i]&&(!bounds[anchor]||bounds[i].lo>bounds[anchor].lo))anchor=i;
  const anchorLog=prepared.length?yield ()=>rowLog(prepared[anchor],c):null;
  for(let i=0;i<prepared.length;i++){const row=prepared[i],rough=bounds[i];
   if(rough&&anchorLog&&(rough.hi+BigInt(c.places+4))*c.scale<anchorLog.lo){if(row.n<0n)remoteNegative++;else remotePositive++;continue;}
   const log=i===anchor?anchorLog:yield ()=>rowLog(row,c);entries.push({log,negative:row.n<0n});} 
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
 const remoteMaxima=new WeakMap();
 function projectionRows(rows){
  const blocks=fundingBlocks.get(rows);
  if(!blocks||rowSigns.get(rows)!==1||!W.Core.Amount?.enabled())return rows;
  const selected=[];
  for(const block of blocks){
   let maximum=remoteMaxima.get(block);
   if(maximum===undefined){
    maximum=null;
    if(block.stable){
     let best=null;
     for(const row of block.rows){
      const p=projectionParts(row);
      if(p.sign!==1||p.layer<2||p.mag>=0||!Number.isFinite(p.layer)||!Number.isFinite(p.mag)){maximum=null;break;}
      // A higher reciprocal tower layer has smaller absolute value.
      if(!best||p.layer<best.layer||p.layer===best.layer&&p.mag>best.mag){best=p;maximum=row;}
     }
    }
    remoteMaxima.set(block,maximum);
   }
   if(maximum)selected.push(maximum);else selected.push(...block.rows);
  }
  return selected;
 }
 function value(values,captureDirect){const r=prepare(values);if(!r.length)return B.ZERO;const display=projectionRows(r);let out=dominantProjection(display);if(!out){out=B.ZERO;for(const row of display)out=B.add(out,projectRow(row));}const s=sign(values);if(B.isFiniteBN(out)&&out.sign===s){
   if(typeof captureDirect==='function'){
    // The ordered Decimal fold above is a pure function of immutable rows.
    // A mixed sign may need a fresh certificate in a different proof work.
    const words=preparedWords.get(r);captureDirect(()=>sign(words)===s);
   }
   return out;
  }
  for(const p of (W.Core.Amount?.enabled()?[32,80,160,320,512]:[80,160,320,512])){const c=C.context(p);try{const result=proof(r,c,true),log=result.log,magnitude=c.roundLayerOneExponent(log);if(Number.isFinite(magnitude)&&Math.abs(magnitude)<9e15)return B.Decimal.fromComponents(result.sign,1,magnitude);const negative=log.hi<0n,positive=negative?{lo:-log.hi,hi:-log.lo}:log,coordinate=c.round(c.log10(positive));return B.Decimal.fromComponents(result.sign,2,negative?-coordinate:coordinate);}catch(e){
   if(e.capacity){const tower=commonTowerProjection(r,s);if(tower)return tower;}
   if(e.code!=='rank-cost-unresolved')throw e;
  }}
  fail('Product quantity projection unresolved','amount-unresolved');
 }

 // Bounded storage is an explicit owner policy. Generic exact arithmetic and
 // integer/paid-price ledgers do not call this function.
 const tailPolicy=Object.freeze({id:'directed-tail-32-8-24-v3',version:3,coefficientPlaces:32,capacity:24,target:8,retainedFullRows:5,coefficientDigits:96});
 function rationalOrder(n,d){n=abs(n);let k=String(n).length-String(d).length;if(k>=0?n<d*10n**BigInt(k):n*10n**BigInt(-k)<d)k--;return BigInt(k);}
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
  const key='tail-cap-group|'+negative+'|'+signed+'|'+proofIdentity(group);
  return C.task(key,function*(){
   for(const places of [80,160,320,512]){
    try{return yield ()=>C.task(key+'|'+places,function*(){
     const c=C.context(places),logs=[];let unit=10n**BigInt(places-tailPolicy.coefficientPlaces);
     let best=-1;
     for(const row of group){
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
      if(rowLogBound.error){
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
 const continuousPolicy=Object.freeze({id:'final-continuous-32-v1',version:1,coefficientDigits:96,terms:8,relativeErrorLimit:'1e-9'});
 const needsContinuousCompaction=values=>{const rows=prepare(values);return rows.length>continuousPolicy.terms||rows.some(row=>String(abs(row.n)).length>continuousPolicy.coefficientDigits||String(row.d).length>continuousPolicy.coefficientDigits);};
 W.Core.AmountProducts=Object.freeze({samePreparedSum,positivePreparedView,ownFundingWords,isOwnedFundingWords:words=>ownedFundingWords.has(words),economyPolicy,finiteEconomic,continuousPolicy,needsContinuousCompaction,splitInteger,compact,boundFundingArchive,tailPolicy,needsCompaction,termCount:values=>prepare(values).length,wordKinds,compareRanges,numericIdentity,preparedView:values=>{const rows=preparedInput(values);return rows?preparedWords.get(rows):null;},extended:values=>{const rows=preparedInput(values);return rows?extendedRows.get(rows):null;},wordView:values=>preparedWords.get(prepare(values)),copyPrepared,sumView,isPrepared:values=>preparedInput(values)!==null,separatedPositiveProduct,mathWorkMemo,workMemo,inputKey,releaseWorkMemo,numericLog,coordinatePower10,isProduct,hasProduct,validate:raw=>{token(raw);return String(raw);},normalize,prepareNormalization,multiply,divide,sign,value,logarithm});
}(window.WIS));
