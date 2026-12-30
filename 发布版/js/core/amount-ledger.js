(function defineAmountLedger(W){
 'use strict';
 // Bounded data-only rational pages extend NEW quantities. Legacy SignedLedger
 // and Rank keep their existing wire format and mathematical contracts.
 const P=W.Core.AmountProducts;if(!P)throw Object.assign(Error('AmountLedger requires exact product data'),{code:'amount-dependency'});
 const L=W.Core.SignedLedger,B=W.Core.BigNum,Q=W.Core.RankBudget.Q,PREFIX='@ratio:1:';
 const fail=(message,code='amount-invalid')=>{throw Object.assign(Error(message),{code});};
 const isRatio=raw=>typeof raw==='string'&&/^-?@ratio:/.test(raw);
 // Strict numeric page decoding only. Values contain frozen strings and
 // denominators; rank-session trust is never inherited by another owner.
 const parsedRatios=W.Core.smallNumericCaches?P.createLiteralCache(1024,null,524288):
   W.Core.foregroundNumericCaches?P.createLiteralCache(2048,null,1048576):P.createLiteralCache();
 function rememberRatio(raw,value){
  if(!W.Core.Amount?.enabled()||raw.length>65536)return;
  if(W.Core.RankExact.is(value)||!Object.isFrozen(value)||!Object.isFrozen(value.terms))fail('rational numeric decoder result invalid');
  const characters=raw.length+value.denominator.length+value.terms.reduce((n,word)=>n+word.length,0);if(characters>65536)return;
  parsedRatios.set(raw,value,characters);return true;
 }
 // A display checkpoint needs validity, not a reduced pair. After the
 // regular page and field checks, these literals always fit BEFORE gcd:
 // a 512-digit coefficient/denominator shifted by at most 999 places, or
 // a canonical layer-two atom with a bounded integer count. Neither
 // reduction nor a leading negation can make them wider. Project the
 // literal, but never install a reduced ratio or reuse an arithmetic proof.
 function boundedWireFraction(data){
  if(data.terms.length!==1||Q.limits.digits<1511||
     !Object.prototype.hasOwnProperty.call(data,'terms')||!Object.prototype.hasOwnProperty.call(data,'denominator')||
     !/^[1-9]\d{0,511}$/.test(data.denominator)||!W.Core.Amount?.enabled())return false;
  const term=data.terms[0];
  if(/^[1-9]\d{0,511}e(?:0|-?[1-9]\d{0,2})$/.test(term)){
   L.project(term);
   return true;
  }
  const atom=/^(ee(-?[2-9]\d\.\d{1,17}))(?:\*[1-9]\d{0,255})?$/.exec(term);
  if(!atom||String(Number(atom[2]))!==atom[2])return false;
  L.project(atom[1]);
  return true;
 }
 function readRatio(raw){return decodeRatio(raw,false);}
 function decodeRatio(raw,wire){
  if(typeof raw!=='string'||raw.length>1048576)fail('rational quantity page capacity','amount-unresolved');
  if(W.Core.Amount?.enabled()){const hit=parsedRatios.get(raw);if(hit)return hit;}
  // Ordinary immutable records already belong to parsedRatios. Reserve
  // work-local storage for oversized inputs and the legacy numeric path.
  const cache=!W.Core.Amount?.enabled()||raw.length>65536?P.workMemo('amount-ratio-reads'):null;
  if(cache?.has(raw))return cache.get(raw);
  const m=/^(-?)(@ratio:.*?)(?:\*([1-9]\d*))?$/.exec(raw);if(!m||!m[2].startsWith(PREFIX)||m[3]?.length>2048)fail('rational quantity page version/format');
  let data;try{data=JSON.parse(m[2].slice(PREFIX.length));}catch(e){fail('rational quantity page JSON');}
  if(!data||Array.isArray(data)||Object.keys(data).sort().join(',')!=='denominator,terms'||typeof data.denominator!=='string'||!Array.isArray(data.terms)||data.terms.some(v=>typeof v!=='string'||isRatio(v)))fail('rational quantity page shape');
  if(wire&&!m[3]&&boundedWireFraction(data))return;
  let value=Q.read(data);if(m[1])value=Q.negate(value);if(m[3])value=Q.multiply(value,Q.decimal(m[3]));if(!rememberRatio(raw,value)&&cache)cache.set(raw,value);return value;
 }
 function validate(raw,purpose){if(P.isProduct(raw)){P.validate(raw);return String(raw);}if(isRatio(raw)){if(purpose==='wire')decodeRatio(raw,true);else readRatio(raw);return String(raw);}for(const word of L.expand([raw])){if(isRatio(word)){readRatio(word);continue;}const m=/^(.*?)(?:\*([1-9]\d*))?$/.exec(String(word));if(!m||m[2]?.length>2048||!B.isNumericText(m[1])||!(B.parseFinite(m[1])||B.isFiniteBN(L.project(m[1]))))fail('quantity numeric word invalid');}return String(raw);}
 const hasRatio=values=>!!(P.wordKinds(values)&2);
 function toQ(values){
  if(P.hasProduct(values))fail('Product quantity cannot be read as a plain rational','amount-unresolved');
  const key=P.inputKey(values),cache=key===null?null:P.workMemo('amount-to-q');
  if(cache?.has(key))return cache.get(key);
  const ordinary=[];let result=Q.decimal(0),empty=true;
  for(const raw of L.expand(values)){validate(raw);if(isRatio(raw)){const value=readRatio(raw);result=empty?value:Q.add(result,value);empty=false;}else ordinary.push(String(raw));}
  if(ordinary.length){const terms=[...L.expand(L.safeNormalize(ordinary))],value=Q.read({terms,denominator:'1'});result=empty?value:Q.add(result,value);}
  if(cache)cache.set(key,result);return result;
 }
 function packed(value){value=Q.read(value);if(W.Core.RankExact.is(value)||!Array.isArray(value.terms)||typeof value.denominator!=='string')fail('Quantity rational expression requires a certified nonlinear projection','amount-unresolved');return value.denominator==='1'?value.terms.slice():[PREFIX+JSON.stringify(value)];}
 function normalizer(values){return P.extended(values)===true?P.copyPrepared:P.wordKinds(values)?P.normalize:L.safeNormalize;}
 const normalize=values=>normalizer(values)(values);
 // The Amount and batch adapters consume these words before publishing a
 // balance. Keep the mutable public ledger separate from those read paths.
 function normalizeView(values){
  if(P.extended(values)===true)return P.preparedView(values);
  return P.wordKinds(values)?P.wordView(values):L.safeNormalize(values);
 }
 function addView(a,b){
  if(P.extended(a)===true||P.extended(b)===true)return P.sumView(a,b);
  return normalizeView([...a,...b]);
 }
 function subtractView(a,b){
  if(P.extended(a)===true||P.extended(b)===true)return P.sumView(a,b,true);
  return addView(a,negate(b));
 }
 // The owner keeps this input unchanged until its one normalization finishes.
 function prepareNormalization(values){
  const apply=normalizer(values);
  return apply===P.normalize?P.prepareNormalization(values):()=>apply(values);
 }
 const negate=values=>P.extended(values)===true?P.copyPrepared(P.sumView([],values,true)):L.negate(values);
 const add=(a,b)=>P.extended(a)===true||P.extended(b)===true?P.copyPrepared(P.sumView(a,b)):normalize([...a,...b]);
 const subtract=(a,b)=>P.extended(a)===true||P.extended(b)===true?P.copyPrepared(P.sumView(a,b,true)):add(a,negate(b));
 const sign=values=>P.isPrepared(values)||P.wordKinds(values)?P.sign(values):L.strict.sign(values);
 const compare=(a,b)=>sign(subtractView(a,b));
 const value=values=>{const kind=P.extended(values);return (kind===null?P.wordKinds(values):kind)?P.value(values):L.value(values);};
 const scale=(values,factor)=>scaleWith(values,factor,P.multiply);
 const scaleView=(values,factor)=>scaleWith(values,factor,P.multiplyView);
 function scaleWith(values,factor,multiplyWords){
  if(P.wordKinds(values))return multiplyWords(values,[factor]);
  const normalizedFactor=L.safeNormalize([factor]);if(!normalizedFactor.length)return [];
  const f=normalizedFactor[0],m=/^(-?\d+)e([+-]?\d+)$/.exec(f),opaque=[...L.expand(values)].some(v=>!/^(-?\d+)e([+-]?\d+)(?:\*[1-9]\d*)?$/.test(v));
  if(!hasRatio(values)&&(!opaque||m&&BigInt(m[2])>=0n&&BigInt(m[2])+BigInt(m[1].replace('-','').length)<=2048n)){try{return L.scale(values,f);}catch(e){if(!(e instanceof L.LedgerError))throw e;return multiplyWords(values,[f]);}}
  return multiplyWords(values,[f]);
 }
 const multiply=(a,b)=>P.multiply(a,b);
 const divide=(a,b)=>divideWith(a,b,P.divide),divideView=(a,b)=>divideWith(a,b,P.divideView);
 function divideWith(a,b,divideWords){
  if(P.hasProduct(a)||P.hasProduct(b))return divideWords(a,b);
  const denominator=[...L.expand(b)];
  if(denominator.length===1&&!isRatio(denominator[0])&&!String(denominator[0]).startsWith('-'))return divideWords(a,b);
  try{return packed(Q.dividePlain(toQ(a),toQ(b)));}
  catch(e){if(e.code!=='rank-cost-unresolved'&&e.code!=='amount-unresolved'&&!(e instanceof L.LedgerError))throw e;return divideWords(a,b);}
 }
 const api={...L,ratioValue:readRatio,isProduct:P.isProduct,hasProduct:P.hasProduct,productLogarithm:P.logarithm,multiply,multiplyView:P.multiplyView,divide,divideView,scaleView,isRatio,hasRatio,validate,toQ,fromQ:packed,normalize,prepareNormalization,safeNormalize:normalize,normalizeView,sign,compare,add,addView,subtract,subtractView,negate,value,scale,project:raw=>isRatio(String(raw))||P.isProduct(String(raw))?value([String(raw)]):L.project(raw)};
 api.strict=Object.freeze({normalize,sign,compare,add,subtract});api.bounded=()=>api;W.Core.AmountLedger=Object.freeze(api);
}(window.WIS));
