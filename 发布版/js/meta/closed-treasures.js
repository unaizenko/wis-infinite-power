(function(W){
 'use strict';
 const B=W.Core.BigNum,C=W.Core.ClosedFormBatch,T=W.Meta.Treasures,P=W.Meta.TreasureProgress,L=W.Meta.TreasureLedger;
 const enabled=state=>state?.meta?.closedBatchModel===2;
 const finite=(v,label)=>{const n=B.parseFinite(v);if(!n||n.lt(0))throw Object.assign(Error('Invalid closed treasure '+label),{code:'closed-treasure-input'});return B.BN(n);};
 function rule(state,key){const r=W.Meta.TreasureRules[key];if(!r)throw Error('Unknown treasure');return r.immortal&&W.Cultivation.Xiuzhen.has(state,'kongJieMie')?{...r,base:B.BN(r.base).sqrt(),...(r.type==='exponential'?{q:B.BN(r.q).sqrt()}:{exponent:r.exponent/2})}:r;}
 // For exact decade rules the last fee is 10^E, E = base + step*n.
 // A sum with stride d differs in log10 by less than -log10(1-10^-d).
 // From the thresholds below that bound is below half a coordinate ULP
 // (d=1,2,3,>=6 respectively). No ln/exp round-trip on the batch count.
 function decadeSum(start,end,stride){
  const A=W.Core.Amount;
  return A.divide(A.fromParts(0,['1e'+end,'-1e'+start]),10**stride-1);
 }
 // Only pure quotation data outlives a posting. geometricLadder reads
 // base and ratio as decimal text, and the two integer magnitudes exactly.
 // Snapshot those inputs without retaining player objects or payment rights.
 const priceLadders=new Map();
 function imprintBounds(base,ratio,n0,award){
  const valid=x=>x.layer===0&&Number.isSafeInteger(x.mag)&&x.sign>=0;
  if(!valid(n0)||!valid(award))return C.prepareGeometricBounds(base,ratio,n0,award);
  const b=String(base),q=String(ratio);
  if(b.length+q.length>256)return C.prepareGeometricBounds(base,ratio,n0,award);
  const key=JSON.stringify([b,q,n0.mag,award.mag]);
  let bounds=priceLadders.get(key);
  if(!bounds){
   bounds=C.prepareGeometricBounds(b,q,B.BN(n0.mag),B.BN(award.mag));
   if(priceLadders.size>=16)priceLadders.delete(priceLadders.keys().next().value);
   priceLadders.set(key,bounds);
  }
  return bounds;
 }
 function imprintCurve(rule,n0,award,first,knownStep=null){
  const ratio=B.ONE.div(rule.q);
  const curve=C.geometric(first,knownStep??ratio.ln().mul(award));
  const anchor=P.decadePrice(rule,n0);
  if(anchor&&!(award.eq(1)||award.eq(2)))return curve;
  if(!anchor){
   const bounds=imprintBounds(rule.base,ratio,n0,award);
   curve.sparsePricing=true;
   curve.quoteBounds=(m,places)=>m.gt(0)&&m.layer===0&&!m.eq(1)?bounds(m,places):null;
   return curve;
  }
  const start=anchor.exponent,stride=anchor.step*award.toNumber();
  const minExponent=({1:2**49,2:2**46,3:2**42,6:2**32})[stride];
  const cost=curve.cost;
  function price(m){
   if(m.layer!==0||!Number.isSafeInteger(m.mag)||!m.gt(0))return cost(m);
   const e=start+stride*(m.mag-1);
   if(e<(m.eq(1)?2**32:minExponent+stride)||e>=9e15)return cost(m);
   return B.Decimal.fromComponents(1,1,e);
  }
  // A nonempty residual can carry almost the entire fee. Compare the
  // original purse before its two Decimal components round onto that fee.
  curve.withFunding=(funds,words)=>{
   const peak=B.max(funds.funding,funds.acc),e=peak.mag;
   if(peak.layer!==1||!Number.isSafeInteger(e)||e<start||(e-start)%stride!==0||
      e<(e===start?2**32:minExponent+stride))return curve;
   const A=W.Core.Amount;
   const price=e===start?A.from(peak):decadeSum(start,e+stride,stride);
   const side=A.compare(A.fromParts(0,words()),price);
   return {...curve,key:curve.key+'|'+e+'|'+side,
    compareFunds:(r,c)=>c.eq(peak)?side:curve.compareFunds(r,c)};
  };
  curve.key=JSON.stringify(['decade',start,stride]);
  curve.scale=price(B.ONE);
  curve.cost=price;
  curve.quoteWords=(m,cost)=>{
   if(m.layer!==0||!Number.isSafeInteger(m.mag)||!m.gt(0))return null;
   if(m.eq(1))return ['1e'+start];
   const end=start+stride*m.mag;
   if(!Number.isSafeInteger(end))return null;
   return W.Core.Amount.words(decadeSum(start,end,stride));
  };
  // Above layer zero this function always returns null. Bind the
  // scalar price contract to the actual function, never a replacement.
  curve.layeredScalarQuote=curve.quoteWords;
  // A rounded head equal to the last fee cannot by itself pay all earlier
  // fees. Their sum starts at 10^(E-d) and lies below its next coordinate.
  // Preserve the legacy published-count contract; only new awards use this.
  curve.compareFunds=(record,amount)=>{
   const e=amount.mag;
   if(amount.layer!==1||e<minExponent+stride||e<=start||!Number.isSafeInteger(e)||
      (e-start)%stride!==0||!record.funding.eq(amount))return C.compareFunds(record,amount);
   const cmp=record.acc.cmp(B.Decimal.fromComponents(1,1,e-stride));
   return cmp===0&&e>start+stride?-1:cmp;
  };
  return curve;
 }
 function model(state,key,n0,award,anchor=null){const r=anchor||rule(state,key),requirement=n=>r.type==='exponential'?B.BN(r.base).mul(B.ONE.div(r.q).pow(n)):B.BN(r.base).mul(n.div(r.scale).add(1).pow(r.exponent)),first=requirement(n0);if(r.type==='exponential')return imprintCurve(r,n0,award,first);
  const scale=B.BN(r.scale),x=n0.add(scale).div(award),factor=B.BN(r.base).mul(award.div(scale).pow(r.exponent));
  const xn=x.toNumber(),native=Number.isFinite(xn)&&xn>=64;
  return {key:JSON.stringify(['treasure-power',r,String(n0),String(award)]),scale:first,normalized:native?{scale:first,cost:n=>W.Meta.RankSettlement.powerSumRatio(xn,n,r.exponent)}:null,cost:m=>m.eq(0)?B.ZERO:m.eq(1)?first:factor.mul(W.Meta.ClosedRankCost.powerSum(x,m,r.exponent)),seed:f=>P.affordableEstimateForRule(r,key,n0,f,award),fee:m=>requirement(n0.add(award.mul(m)))};
 }
 const context=(state,key,award)=>{const r=rule(state,key);return {key,type:r.type,base:String(r.base),q:r.q==null?null:String(r.q),scale:r.scale??null,exponent:r.exponent??null,award:String(award)};};
 function down(words) {
  const A = W.Core.Amount;
  let projected = L.value(words);
  if (!A?.enabled()) return B.max(0, projected);
  const exact = A.fromParts(0, words);
  if(words.length>=256)W.Core.AmountProducts.prepareFundingView(A.wordView(exact));
  if (!B.isFiniteBN(projected) || !projected.gt(0)) {
   if (A.compare(exact, A.from(0)) === 0) return B.ZERO;
   projected = A.project(exact);
  }
  // The public balance and the closed batch use different layer-zero serializers.
  // Both stored spellings must be affordable on the next read.
  function covered(value) {
   const text = String(value);
   if (A.compare(A.from(text), exact) > 0) return false;
   const batchText = value.layer === 0 ? String(value.sign * value.mag) : text;
   return text === batchText || A.compare(A.from(batchText), exact) <= 0;
  }
  if (covered(projected)) return projected;

  // Search ordered finite binary64 coordinates. Adjacent coordinates can print
  // identically, and a rational projection can overshoot by several ULPs.
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, Math.abs(projected.mag));
  const bits = view.getBigUint64(0);
  const start = projected.mag < 0 ? -bits : bits;
  const minimum = projected.layer === 0 ? 0n : -0x7fefffffffffffffn;
  function at(index) {
   view.setBigUint64(0, index < 0n ? -index : index);
   const magnitude = view.getFloat64(0);
   return B.Decimal.fromComponents(1, projected.layer, index < 0n ? -magnitude : magnitude);
  }
  let upper = start, lower, candidate;
  for (let distance = 1n; ; distance *= 2n) {
   lower = start - distance;
   if (lower < minimum) lower = minimum;
   candidate = at(lower);
   if (covered(candidate)) break;
   if (lower === minimum) throw Error('Closed treasure balance has no supported lower coordinate');
   upper = lower;
  }
  while (upper - lower > 1n) {
   const middle = lower + (upper - lower) / 2n;
   const value = at(middle);
   if (covered(value)) { lower = middle; candidate = value; }
   else upper = middle;
  }
  return candidate;
 }
 function adopt(state,key,award){const n=down(L.stock(state,key)).floor(),p=down(L.progress(state,key));return C.create({n0:n,context:context(state,key,award),funding:p});}
 function fundingTailWords(stored){
  const words=stored.fundingTail??[];
  if(!Array.isArray(words)||words.some(word=>typeof word!=='string'))throw Error('Invalid closed treasure funding tail');
  return words;
 }
 function readFundingTail(stored){
  const P=W.Core.AmountProducts;
  if(W.Core.Amount?.enabled()&&(P.isOwnedFundingWords(stored.fundingTail)||P.isIndexedTail(stored.fundingTail)))return stored.fundingTail;
  const words=fundingTailWords(stored),normalized=words.length?L.normalize(words):[];
  return storedFundingWords(stored,normalized);
 }
 function* initialFundingTail(stored,privateFunding,deadline){
  // Only a detached restore owns this immutable raw input. The ordinary
  // rational decoder can yield between leaves without changing the
  // collection boundary or trusting a wire value as a prepared row.
  const raw=stored.fundingTail;
  if(!privateFunding&&!deadline&&restoredFunding.has(raw)&&W.Core.AmountProducts.wordKinds(raw)){
   const normalized=yield* W.Core.AmountProducts.loadNormalizationSteps(raw,sourceBlock);
   return yield ()=>storedFundingWords(stored,normalized);
  }
  if((!privateFunding&&!deadline)||!(stored.fundingTail?.length>=64))return yield ()=>readFundingTail(stored);
  // Own the input across slices while preserving the row identities of a prepared tail.
  const normalize=yield ()=>W.Core.AmountLedger.prepareNormalization(
   W.Core.AmountProducts.copyPrepared(fundingTailWords(stored)));
  return yield* boundedProof(normalize,deadline);
 }
 const coreImprints=new Set(['sourceStoneImprint','emperorImprint']);
 const martialFundingArchives=new Set(['lawImprint','sacredBodyImprint','moheImprint']);
 const martialBalances=new Set(['lawImprint','sacredBodyImprint','godBodyImprint','moheImprint']);
 const coordinates=n=>[n.sign,n.layer,n.mag];
 const sameCoordinates=(n,parts)=>Object.is(n.sign,parts[0])&&Object.is(n.layer,parts[1])&&Object.is(n.mag,parts[2]);
 const restoreCoordinates=parts=>B.Decimal.fromComponents_noNormalize(...parts);
 const sameWords=(a,b)=>a===b||a.length===b.length&&a.every((word,i)=>word===b[i]);
 // Only ordinary signed words have scope-independent sign and residual value.
 // A decoded product can print exactly the same word as an ordinary ledger.
 const ordinaryWords=words=>!W.Core.AmountProducts.isPrepared(words)&&words.every(word=>
  typeof word==='string'&&!word.includes('@product:')&&!word.includes('@ratio:'));
 function fundingMemo(key,record){
  const R=W.Core.Runtime;
  if(!martialBalances.has(key)||key!==record.context.key||!W.Core.Amount.enabled()||
     !R.isProjection()||R.getMathPolicy()!==R.MathPolicy.ONLINE_EXACT||
     !W.Core.RankBudget.Budget.activeSession())return null;
  return W.Core.RankExact.memo('closed-martial-funding');
 }
 function unchangedFunding(entry,record){
  return entry&&entry.session===W.Core.RankBudget.Budget.activeSession()&&entry.owner===W.Core.Runtime.getState()&&
   sameCoordinates(record.n0,entry.anchor)&&sameCoordinates(record.funding,entry.head)&&sameCoordinates(record.acc,entry.carry)&&
   Object.keys(record.context).length===entry.rule.length&&entry.rule.every(([key,value])=>
    Object.prototype.hasOwnProperty.call(record.context,key)&&Object.is(value,record.context[key]));
 }
 function effective(record,tail,composedWords=null,key=null){
  if(!tail.length)return record;
  const A=W.Core.Amount,words=composedWords??fundingWords(record,tail),memo=fundingMemo(key,record);
  const prior=memo?.get(key),products=W.Core.AmountProducts;
  if(unchangedFunding(prior,record)){
   const matches=prior.checkResidual?products.samePreparedSum(tail,prior.tail)&&products.samePreparedSum(words,prior.words):
    sameWords(tail,prior.tail)&&sameWords(words,prior.words)&&!products.isPrepared(tail)&&!products.isPrepared(words);
   // Keep Amount alias registration and any work-local sign proof. Positive
   // prepared rows can skip their trivial sign only after exact row equality.
   if(matches&&A.fromParts(0,words)===prior.total&&(!prior.checkResidual||prior.checkResidual()))
   return C.create({...record,funding:restoreCoordinates(prior.funding),acc:restoreCoordinates(prior.acc)});
  }
  if(memo)memo.delete(key);
  if(L.sign(words)<=0)return C.create({...record,funding:0,acc:L.value(words)});
  const total=A.fromParts(0,words);
  if(activePricing&&!memo&&key&&A.wordView(total)===words){
   const pair=products.fundingCoordinates(words);
   if(pair)return C.create({...record,...pair});
  }
  const preparedTail=memo&&products.preparedView(tail),preparedWords=preparedTail&&products.positivePreparedView(words);
  let checkResidual=null;
  // The extended ledger normally calls this same value() operation. Capture
  // only a successful direct fold; nonlinear projection stays on its own path.
  const result=preparedWords&&products.extended(total.tail)===true?
   C.create({...record,funding:A.project(total),acc:products.value(total.tail,check=>{checkResidual=check;})}):
   C.create({...record,funding:A.project(total),acc:L.value(total.tail)});
  if(checkResidual||memo&&ordinaryWords(tail)&&ordinaryWords(words)&&ordinaryWords(total.tail)){
   const rule=Object.entries(record.context);
   if(rule.every(([,v])=>v===null||['string','number','boolean'].includes(typeof v))){
    memo.set(key,{session:W.Core.RankBudget.Budget.activeSession(),owner:W.Core.Runtime.getState(),anchor:coordinates(record.n0),head:coordinates(record.funding),
     carry:coordinates(record.acc),rule,tail:checkResidual?preparedTail:tail.slice(),words:checkResidual?preparedWords:Object.freeze(words.slice()),total,checkResidual,
     funding:coordinates(result.funding),acc:coordinates(result.acc)});
   }
  }
  return result;
 }
 // Repeatedly priced imprint sources grow distinct signed terms. Keep the closed
 // batch's original funding coordinates and only replace its signed residual.
 // Directed compaction rounds down. The two checks protect already published
 // awards and bound any later shortfall against unspent, rather than gross, funds.
 function* boundedProof(operation,deadline){
  if(!deadline)return yield operation;
  const work=W.Core.CertifiedRankMath.createWork(operation);
  try{
   while(!(yield ()=>work.advance({deadline:deadline(),minimumOperations:32,maximumOperations:65536})).done){}
   return work.result();
  }finally{work.cancel();}
 }
 const ARCHIVE_ERROR_RATIO = 1e-24;
 function towerProposal(tail){
  try{return W.Core.AmountProducts.boundedTowerFunding(tail);}
  catch(error){
   if(W.Core.CertifiedRankMath.isSuspension(error))throw error;
   if(['amount-compaction-unresolved','amount-unresolved','rank-cost-unresolved','ledger-capacity'].includes(error.code))return null;
   throw error;
  }
 }

 // One scientific coefficient plus at most two signed header cancellations.
 // Only install a proposal against an already priced, settled ledger.
 function* fixedPurse(record,tail,spent,verify){
   try {
    const A=W.Core.Amount,P=W.Core.AmountProducts;
    const before=yield ()=>fundingWords(record,tail);
    const packed=yield ()=>P.purseWords(before);
    // A tower may lose the whole positive change if rounded together
    // with a paid coordinate. Keep that price and compact only the rest.
    const paid=Array.isArray(spent)?spent:[String(spent)];
    let cell=packed;
    if(paid.length===1&&(yield ()=>L.compare(packed,paid)<0)){

      const rest=yield ()=>L.subtract(before,paid);
      if((yield ()=>L.sign(rest))<=0)return null;
      const afterPaid=yield ()=>P.purseWords(rest);
      if(afterPaid.length!==1)return null;
      cell=yield ()=>L.add(paid,afterPaid);
    }
    if(!cell.length||cell.length>2)return null;
    const anchor=yield ()=>C.create({...record,funding:A.project(A.fromParts(0,cell)),acc:0});
    const out=yield ()=>L.subtract(cell,[String(anchor.funding)]);
    if(out.length>3||out.some(w=>w.length>384))return null;
    const after=yield ()=>fundingWords(anchor,out);
    const same=yield ()=>effective(anchor,out,after);
    if(L.compare(after,cell)!==0)return null;
    const valid=yield ()=>{
      const residual=L.subtract(after,paid),gap=L.subtract(before,after);
      if(L.sign(residual)<0||L.sign(gap)<0)return false;
      if(L.sign(gap)>0&&(!W.Core.Runtime.isProjection()||W.Core.Runtime.getMathPolicy()!==W.Core.Runtime.MathPolicy.ONLINE_EXACT))return false;
      const left=A.fromParts(0,residual),delta=A.fromParts(0,gap);
      return A.compare(left,0)>=0&&A.compare(delta,0)>=0&&A.compare(delta,A.scale(left,ARCHIVE_ERROR_RATIO))<=0;
    };
    if(!valid||!(yield ()=>verify(after,same)))return null;
    return {tail:out,head:anchor};
   }catch(e){
    if(!['amount-compaction-unresolved','amount-unresolved','economic-policy-unresolved','rank-cost-unresolved','ledger-capacity','amount-formula-unresolved'].includes(e.code))throw e;
    return null;
   }
 }
 function* compactFundingTail(record,tail,funds,spent,deadline,quick,minimumReduction,verifyPrice=null,alignmentOnly=false,recheck=false){
  try{
   const products=W.Core.AmountProducts,A=W.Core.Amount;
   if(alignmentOnly&&!quick)return tail;
   let packed=quick|| (yield* boundedProof(()=>products.compact(tail,{force:true}),tail.length>=256?deadline:null));
   // A page can contain many rows. During a capacity retry the real posting
   // decides whether enough space was freed, independent of top-level length.
   if(minimumReduction!==null&&packed.resultTerms + minimumReduction > tail.length)return tail;
   let words=yield ()=>fundingWords(record,packed.words);
   let after=yield ()=>effective(record,packed.words,words);
   const matches=()=>after.funding.eq(funds.funding)&&after.acc.eq(funds.acc);
   const regroup=!matches();
   if(regroup){
    if(alignmentOnly||quick?.exact)return tail;
    packed=yield ()=>products.boundFundingArchive(tail,true);
    if(!packed||minimumReduction!==null&&packed.resultTerms+minimumReduction>tail.length)return tail;
    words=yield ()=>fundingWords(record,packed.words);
    after=yield ()=>effective(record,packed.words,words);
    if(!matches())return tail;
   }
   if(packed.errorWords.length){
    const available=yield ()=>L.subtract(words,Array.isArray(spent)?spent:[String(spent)]);
    if((yield ()=>L.sign(available))<=0)return tail;
    const limit=yield ()=>A.scale(A.fromParts(0,available),ARCHIVE_ERROR_RATIO);
    if((yield ()=>A.compare(A.fromParts(0,packed.errorWords),limit))>0)return tail;
   }
   if(verifyPrice&&(packed.tower||regroup||alignmentOnly||recheck)&&!(yield ()=>verifyPrice(words)))return tail;
   return packed.words;
  }catch(error){
   if(['amount-compaction-unresolved','amount-unresolved','rank-cost-unresolved'].includes(error.code))return tail;
   throw error;
  }
 }
 // Estimate work from the existing ASCII words. No expansion or serialization on a tick.
 function containsRatioWord(tail){
  const kinds=W.Core.AmountProducts.fundingKinds(tail);
  // Legacy @sum pages must not be expanded when testing the wire boundary.
  return kinds===null?tail.some(word=>/^-?@ratio:/.test(word)):!!(kinds&2);
 }
 function archiveDue(tail,previous,afterExternalWrite=false){
  const n=tail?.length||0;
  if(n<8)return false;
  const stride=n>=2048?16:n>=1024?32:n>=256?64:16;
  // Stock debits can add a row between postings. When they land on the
  // stride, the next advancing credit would otherwise miss every boundary.
  if(afterExternalWrite&&previous>=256&&previous%stride===0&&n>previous)return true;
  if(previous!=null&&Math.floor(n/stride)<=Math.floor(previous/stride)&&!(n>=4032&&n>previous))return false;
  if(n>=256)return true;
  let length=0;
  for(const word of tail){length+=word.length;if(length>=65536||n>=64&&length>=16384)return true;}
  return false;
 }
 // This is optional maintenance of a validated purse, never an award or a reprice.
 // Preserve the historical price curve and the exact side of its next boundary.
 function* archiveSteps(state,key,stored){
  const r=C.read(stored),n=B.BN(state.meta.treasures[key]),award=B.BN(r.context.award);
  const tail=yield* loadFundingTail(stored);
  const funds=yield ()=>effective(r,tail);
  const curve=yield ()=>model(state,key,r.n0,award,r.context);
  function* checkBalance(words){
   // Keep both identities stable across yields, distinct before and after packing.
   const fullFunds=yield ()=>Object.freeze(fundingWords(r,words));
   const priced=yield ()=>Object.freeze(curve.withFunding?curve.withFunding(funds,()=>fullFunds):curve);
   return yield ()=>C.solve(funds,priced,{previous:n,fullFunds});
  }
  const before=yield* checkBalance(tail);
  if(!before.count.eq(n))return null;
  const packed=yield* compactFundingTail(r,tail,funds,curve.quoteBounds?.(before.batches,64)?.hi??C.quoteWords(curve,before.batches,before.spent),null,null,1);
  if(packed===tail||packed.length>=stored.fundingTail.length)return null;
  const after=yield* checkBalance(packed);
  if(!after.count.eq(n)||!before.spent.eq(after.spent))return null;
  const bytes=words=>words.reduce((sum,w)=>sum+w.length+3,0);
  if(bytes(packed)>=bytes(stored.fundingTail))return null;
  return {...stored,fundingTail:storedFundingWords(stored,packed)};
 }
 function* organizeArchives(state){
  if(!enabled(state)||!W.Core.Amount?.enabled())return;
  const m=state.meta,math=W.Core.CertifiedRankMath;
  for(const key of T.keys){
   const stored=m.treasureBatch?.[key];
   if(!stored||stored.sourcePrefix||m.treasureProgressPending?.[key]?.length||
     m.treasureProgressStatus?.[key]?.code==='closed-funding-capacity'||!archiveDue(stored.fundingTail))continue;
   const packed=yield ()=>{
    // A protected challenge save validates two independent purses for
    // the same key in one load. A proof belongs to exactly one owner.
    try{return W.Core.State.normalizationTask('load-funding-archive',[state,key,stored],()=>archiveSteps(state,key,stored));}
    catch(error){
     if(math.isSuspension(error)||error?.code==='rank-work-stale'||error?.code==='rank-work-cancelled'||error?.code==='rank-unsafe-suspension')throw error;
     // The original record has already passed load validation. A refused proof
     // cannot make it unreadable or install a partial replacement.
     return null;
    }
   };
   if(packed&&m.treasureBatch[key]===stored)m.treasureBatch[key]=packed;
  }
 }
 const precisionRecovery={attempts:0,completed:0,maxTail:0,lastKey:null};
 // Check the two signed coordinates together. Neither the rounded headline
 // nor the size of the carry alone proves a loss of already paid funding.
 function losesFunding(before,after){
  if(after.funding.eq(before.funding))return after.acc.lt(before.acc);
  if(after.funding.gt(before.funding)&&after.acc.gte(before.acc))return false;
  return L.compare(fundingWords(after,[]),fundingWords(before,[]))<0;
 }
 function fundingWords(record,tail,add=L.add){return add([String(record.funding),String(record.acc)],tail);}
 // The synchronous posting only reads these sums. The extended ledger normally
 // returns a writable copy of this very view for callers which edit its words.
 function addFundingView(left,right){
  const products=W.Core.AmountProducts;
  return products.extended(left)===true||products.extended(right)===true?
   products.sumView(left,right):L.add(left,right);
 }
 // Both operands below came from successful ordinary ledger operations in this posting.
 // An opaque coordinate cancels by its exact atom. Other opaque atoms retain their
 // stable order, and an unpaired positive coordinate precedes ties in the old sort.
 function ordinaryRoundTrip(record,tail,funded){
  const products=W.Core.AmountProducts,coordinates=[record.funding,record.acc];
  if(products.isPrepared(funded)||products.isPrepared(tail)||funded.length<16||
     !coordinates.every(x=>x.sign===1&&x.layer===2&&x.mag>16&&!Number.isInteger(x.mag)))return false;
  const [head,carry]=coordinates.map(String);
  if(head===carry)return false;
  const missing=new Set([head,carry]);
  let i=0,j=0,decimals=0;
  while(i<funded.length||j<tail.length){
   const a=funded[i],b=tail[j];
   if(b==='-'+head||b==='-'+carry){
    if(!missing.delete(b.slice(1)))return false;
    j++;continue;
   }
   if(a===head||a===carry){
    if(!missing.delete(a))return false;
    // The new header goes before all existing atoms at an equal magnitude.
    if(i&&L.project(funded[i-1]).abs().lte(a))return false;
    i++;continue;
   }
   if(a===undefined||a!==b)return false;
   // Pages are opaque during addition. The remaining tested atoms cannot carry
   // into a header. A single canonical decimal also has no merging neighbour.
   if(!a.startsWith('@sum:')&&!/^-?ee-?\d+\.\d+(?:\*[1-9]\d*)?$/.test(a)){
    if(++decimals>1||!/^[-]?[1-9]\d*e-?\d+$/.test(a))return false;
   }
   const atom=a[0]==='-'?a.slice(1):a;
   if(atom===head||atom===carry||atom.startsWith(head+'*')||atom.startsWith(carry+'*'))return false;
   i++;j++;
  }
  return missing.size===0;
 }
 function cappedBatches(r,n,gain,award){
  const price=P.decadePrice(r,n);
  if(price&&price.exponent>=2**32&&gain.layer===1&&(award.eq(1)||award.eq(2))){
   return B.BN(Math.max(0,Math.floor((Math.floor(gain.mag)-price.exponent)/(price.step*award.mag))+1));
  }
  const last=r.type==='exponential'?gain.div(r.base).ln().div(B.ONE.div(r.q).ln()):gain.div(r.base).pow(1/r.exponent).sub(1).mul(r.scale);
  return B.max(0,last.sub(n).div(award).floor().add(1));
 }
 // The anchor owns the complete purse. Subtract the settled prefix once,
 // including any part paid by a carry or by an archived tail.
 function unspent(r,tail,curve,batches,paid){
  const steps=unspentSteps(r,tail,curve,batches,paid);
  let next=steps.next();
  while(!next.done)next=steps.next(next.value());
  return next.value;
 }
 // A load can suspend while proving the sign or the relative error. Keep
 // the actual purse and each completed price interval on its private cursor.
 function* unspentSteps(r,tail,curve,batches,paid,legacyKey=null){
  const words=yield ()=>fundingWords(r,tail);
  if(!batches.gt(0))return words;
  for(const precision of [64,192,640,2048]){
   const interval=yield ()=>curve.quoteBounds?.(batches,precision);
   if(!interval)return yield ()=>L.subtract(words,C.quoteWords(curve,batches,paid));
   const lower=yield ()=>L.subtract(words,interval.hi);
   if(interval.exact&&!legacyKey)return lower;
   const sign=yield ()=>L.sign(lower);
   // A negative lower bound on change alone proves nothing. Even the
   // cheapest certified debit must exceed the whole signed ledger.
   if(legacyKey&&sign<0&&(interval.exact||(yield ()=>L.compare(words,interval.lo))<0))
    throw Object.assign(Error('历史付款与余额不一致'),{code:'legacy-payment-deficit',treasureKey:legacyKey,precision});
   if(interval.exact)return lower;
   if(sign<=0)continue;
   const width=yield ()=>L.subtract(interval.hi,interval.lo);
   const limit=yield ()=>L.scale(lower,ARCHIVE_ERROR_RATIO);
   if((yield ()=>L.compare(width,limit))<=0)return lower;
  }
  throw Object.assign(Error('Unspent funding proof unresolved'),{code:'amount-unresolved',capacityReason:'unspent-proof'});
 }
 function remaining(state,key,r,n,tail){
  const a=B.BN(r.context.award),m=C.paidCount(r,n),curve=model(state,key,r.n0,a,r.context);
  return unspent(r,tail,curve,m,curve.cost(m));
 }
 // A zero test needs only an order, never a projected or materialized remainder.
 function hasProgress(state,key){
  const stored=state.meta.treasureBatch[key],r=C.read(stored),a=B.BN(r.context.award);
  const m=C.paidCount(r,state.meta.treasures[key]);
  const curve=model(state,key,r.n0,a,r.context);
  return C.ledgerOrder(fundingWords(r,readFundingTail(stored)),curve,m,curve.cost(m))>0;
 }
 function* loadFundingTail(stored){
  const P=W.Core.AmountProducts,words=stored.fundingTail;
  if(W.Core.Amount?.enabled()&&W.Core.CertifiedRankMath.isWorkActive()&&
     Array.isArray(words)&&words.length>=256&&!P.isPrepared(words)&&P.wordKinds(fundingTailWords(stored))){
   const normalized=yield* P.loadNormalizationSteps(words);
   return yield ()=>storedFundingWords(stored,normalized);
  }
  return yield ()=>readFundingTail(stored);
 }
 function progressWords(state,key,loading=false){
  const stored=state.meta.treasureBatch[key];
  if(loading)return W.Core.State.normalizationTask('treasure-remainder',[state,key,stored],function*(){
   const r=C.read(stored),n=B.BN(state.meta.treasures[key]),a=B.BN(r.context.award);
   const tail=yield* loadFundingTail(stored);
   const m=C.paidCount(r,n),curve=model(state,key,r.n0,a,r.context);
   const paid=yield ()=>curve.cost(m);
   return yield* unspentSteps(r,tail,curve,m,paid,r.version===1?key:null);
  });
  return remaining(state,key,C.read(stored),B.BN(state.meta.treasures[key]),readFundingTail(stored));
 }
 function carryForward(state,key,r,n,tail,spec,origin=n){
  const words=remaining(state,key,r,n,tail);
  const head=L.sign(words)>0?down(words):B.ZERO;
  return {record:C.create({n0:origin,context:spec,funding:head}),tail:L.subtract(words,[String(head)])};
 }
 function exactCredit(state,key,row,r,n,balance,tail,demand,curveFor){
  const A=W.Core.Amount,linear=rate=>({income:A.multiply(row.full,rate)});
  if(row.gain.lt(demand))return linear(row.gain);
  // The first interval may hold unpaid debt carried from a previous anchor.
  const progress=remaining(state,key,r,n,tail);
  const decimal=demand.layer===1&&demand.mag>=2**32?P.decadePrice(r.context,r.n0):null;

  const funded=L.add(progress,A.words(A.multiply(row.full,demand)));
  if(L.compare(funded,[String(demand)])<0)return linear(demand);
  const credits=A.divide(A.fromParts(0,funded),demand),cap=cappedBatches(rule(state,key),n,row.gain,row.award);
  const batches=A.compare(credits,cap)>=0?cap:down(A.words(A.integerPart(credits)));
  const next=n.add(row.award.mul(batches));
  if(batches.gt(0)&&next.eq(n))return linear(demand);
  const curve=curveFor(row.award);
  const rest=A.multiply(A.subtract(credits,batches),B.min(row.gain,P.requirement(key,next,state)));
  // Capped units have already paid each fee. Keep the proven count and
  // exact remainder instead of folding prior fees into a rounded final term.
  if(batches.gt(0)&&(curve.quoteBounds||decimal&&curve.compareFunds&&P.decadePrice(r.context,next))){
   const head=down(A.words(rest));
   return {anchor:C.create({n0:next,context:r.context,funding:head}),tail:A.words(A.subtract(rest,head))};
  }
  const paid=curve.cost(C.paidCount(r,n).add(batches));
  return {target:A.words(A.add(paid,rest))};
 }
 function storedFundingWords(record,tail){
  const key=record.context.key;
  if(!W.Core.Amount?.enabled())return tail;
  if(coreImprints.has(key)){
   const products=W.Core.AmountProducts,owned=products.ownFundingWords(tail);
   // Mixed histories need a wire-equivalence proof before draft sharing.
   return owned.length<256||products.isOwnedFundingWords(owned)?owned:products.retainFundingTail(owned)||owned;
  }
  return P.rules[key]?.immortal||tail.length>=256&&idleKeys.has(key)?W.Core.AmountProducts.retainFundingTail(tail)||tail:tail;
 }
 function storeTail(record,tail){return tail.length?{...record,fundingTail:storedFundingWords(record,tail)}:record;}
 function setStockResidual(state,key,words){
  if(words.length)(state.meta.treasureStockResidual || (state.meta.treasureStockResidual = {}))[key]=words;
  else if(state.meta.treasureStockResidual)delete state.meta.treasureStockResidual[key];
 }
 function publish(state,key,record,count,balance){const own=v=>{const n=B.BN(v);return B.Decimal.fromComponents(n.sign,n.layer,n.mag);};const m=state.meta;(m.treasureBatch || (m.treasureBatch = {}))[key]=record;m.treasures[key]=own(count);(m.treasureProgress || (m.treasureProgress = {}))[key]=own(balance);(m.treasureProgressResidual || (m.treasureProgressResidual = {}))[key]=own(B.ZERO);if(m.treasureProgressResidualTail)delete m.treasureProgressResidualTail[key];if(m.treasureProgressFinite)delete m.treasureProgressFinite[key];if(m.treasureCredits)delete m.treasureCredits[key];}
 const treasureMaps=['treasures','treasureBatch','treasureStockResidual','treasureProgress','treasureProgressResidual','treasureProgressResidualTail','treasureProgressFinite','treasureCredits','treasureProgressPending','treasureProgressStatus','treasureQualifications'];
 function atomic(state,run){const original=state.meta,next={...original};for(const k of treasureMaps)next[k]={...(original[k]||{})};state.meta=next;try{return run();}catch(e){state.meta=original;W.Core.Effects?.invalidate?.();throw e;}}
 // An initialized projection draft already isolates every map on first
 // write. Ordinary synchronous postings update one key and qualification
 // flags. Retain those entries for rollback, including a suspended proof.
 // Paired postings, migrations and externally retained cursors stay atomic.
 // The four linked body rewards publish together. A private reward
 // target may reuse the maps detached by its first successful posting.
 // Its pass belongs to the current synchronous pricing slice only.
 function createImprintCandidate(source){
  const state={...source,meta:{...source.meta}};
  if(postingOwner?.current()===source&&W.Core.Runtime.getState()===source&&
     W.Core.Runtime.isProjection()&&(!W.Core.State.isDraftContainer(source.meta)||
      source.activeChallenge==='heavenlyFiveDeclines'))
   postingOwner.imprints={source,state,meta:null,maps:null};
  return state;
 }
 function draftPosting(state,key,run){
  const m=state.meta,S=W.Core.State,R=W.Core.Runtime;
  const group=postingOwner?.imprints;
  const detached=group?.state===state&&group.source===R.getState()&&
    group.source===postingOwner.current()&&m!==group.source.meta&&martialBalances.has(key);
  if(!R.isProjection()||!detached&&R.getState()!==state)return atomic(state,run);
  // A detached live candidate acquires its own eleven maps from the first
  // atomic posting of this synchronous slice. A different branch, replaced
  // map or suspension ends that ownership. Retain per-key rollback below.
  // The decline changes the quoted gain, not map ownership. The first
  // write still snapshots every map (including proxy-backed sources).
  // Only the four detached body rewards on this synchronous pass can
  // use the local rollback. Losing the owner restores full isolation.
  const detachedDecline=detached&&group.source.activeChallenge==='heavenlyFiveDeclines'&&
   state.activeChallenge==='heavenlyFiveDeclines';
  const pass=(!state.activeChallenge||detachedDecline)&&!m.infinity?.ringChallengeActive&&!m.infinity?.daluoPath?
    (detached?group:postingOwner?.current()===state?postingOwner:null):null;
  const owned=pass&&pass.meta===m&&treasureMaps.every((name,i)=>m[name]===pass.maps[i]);
  if(!owned&&(!S.isDraftContainer?.(m)||
     !treasureMaps.every(name=>S.isDraftContainer(m[name])&&mapShape(m[name])))){
   if(!pass||S.isDraftContainer?.(m))return atomic(state,run);
   return atomic(state,()=>{
    const fresh=state.meta,result=run();
    if(fresh===state.meta&&treasureMaps.every(name=>mapShape(fresh[name]))){
     pass.maps=treasureMaps.map(name=>fresh[name]);pass.meta=fresh;
    }
    return result;
   });
  }
  if(!T.keys.every(k=>m.treasureBatch[k]))return atomic(state,run);
  const old=treasureMaps.map(name=>name==='treasureQualifications'?{...m[name]}:
    hasOwn(m[name],key)?m[name][key]:absent);
  try{return run();}
  catch(error){
   for(let i=0;i<treasureMaps.length;i++){
    const name=treasureMaps[i];
    if(name==='treasureQualifications')m[name]=old[i];
    else if(old[i]===absent)delete m[name][key];
    else m[name][key]=old[i];
   }
   W.Core.Effects?.invalidate?.();
   throw error;
  }
 }
 const absent=Symbol('missing treasure entry');
 function ensure(state){if(!enabled(state))return;if (!state.meta.treasureBatch) state.meta.treasureBatch = {};for(const key of T.keys)if(!state.meta.treasureBatch[key]){
  const stock=L.stock(state,key),progress=L.progress(state,key),award=finite(T.getTreasureAwardMultiplier(state,key),'award'),r=adopt(state,key,award);
  // Both differences may suspend. A published batch is the resume marker,
  // so never install it while the old stock residual is still live.
  const record=storeTail(r,L.subtract(progress,[String(r.funding)]));
  const residual=L.subtract(stock,[String(r.n0)]);
  publish(state,key,record,r.n0,r.funding);
  setStockResidual(state,key,residual);
 }}
 // Keep only a private copy of previously validated source words. Drafts may
 // wrap rows, and callers may replace or edit them after validation.
 const verifiedQueues=new WeakMap();
 // Only a detached session restore owns these immutable copies. The
 // save input, simulation clones and independently supplied rows stay
 // mutable and continue to require the complete per-slice input check.
 const restoredQueues=new WeakSet(),restoredFunding=new WeakSet();
 const isRestoredInput=rows=>restoredQueues.has(rows)||restoredFunding.has(rows);
 // This is only an immutable snapshot for resumable input checks. It
 // carries no arithmetic certificate. Keep every word and run the usual
 // normalization, funding and payment checks on first use.
 function sealFunding(record){
  const tail=record?.fundingTail;
  if(!Array.isArray(tail)||tail.length<256||tail.length>4096||
     restoredFunding.has(tail)||W.Core.AmountProducts.isPrepared(tail)||
     Object.keys(tail).length!==tail.length)return;
  const copy=new Array(tail.length);
  for(let i=0;i<copy.length;i++){
   const field=Object.getOwnPropertyDescriptor(tail,i);
   if(!field?.enumerable||typeof field.value!=='string')return;
   copy[i]=field.value;
  }
  restoredFunding.add(Object.freeze(copy));
  record.fundingTail=copy;
 }
 function sealRestoredQueues(state){
  if(!enabled(state))return;
  const m=state.meta;
  for(const key of martialBalances){
   const rows=m.treasureProgressPending?.[key];
   if(!Array.isArray(rows)||rows.length<32||m.treasureBatch?.[key]?.sourcePrefix||
      m.treasureProgressStatus?.[key]?.code!=='closed-funding-capacity'||
      Object.keys(rows).length!==rows.length||!rows.every(r=>r&&Object.keys(r).length===3&&
       ['units','gain','award'].every(field=>Object.prototype.hasOwnProperty.call(r,field))&&
       typeof r.gain==='string'&&typeof r.award==='string'&&Array.isArray(r.units)&&
       Object.keys(r.units).length===r.units.length&&r.units.every(w=>typeof w==='string')))continue;
   const owned=Object.freeze(rows.map(r=>Object.freeze({...r,units:Object.freeze(r.units.slice())})));
   restoredQueues.add(owned);
   m.treasureProgressPending[key]=owned;
   if(W.Core.Amount?.enabled())sealFunding(m.treasureBatch?.[key]);
  }
 }
 const sourceSnapshot=row=>({units:row.units.slice(),gain:row.gain,award:row.award});
 function matchesQueue(pending,proof){
  if(!proof||proof.length!==pending.length)return false;
  for(let i=0;i<proof.length;i++){
   const expected=proof[i],row=pending[i];
   if(!row||row.unitChunks||row.gain!==expected.gain||row.award!==expected.award)return false;
   const units=row.units,words=expected.units;
   if(!Array.isArray(units)||units.length!==words.length)return false;
   for(let j=0;j<words.length;j++)if(words[j]!==units[j])return false;
  }
  return true;
 }
 // Capture the proof created by the positive posting. Draft rows may be
 // edited in place between that posting and the zero-input reward scan.
 function checkedBlockedQueue(funding){
  const proof=verifiedQueues.get(funding);
  return proof&&proof.length>1?pending=>matchesQueue(pending,proof):null;
 }
 // A yielded operation contains only retryable arithmetic. The generator owns the
 // queue position and applies a result exactly once, after that operation returns.
 // Only a completed operation may yield: the generator already owns the
 // next input. No mutation is visible outside the private posting until install.
 const slicedPosting=Symbol('private posting'),pausedPosting=Symbol('more posting work');
 function longPosting(state,key){
  return enabled(state)&&state.meta.treasureBatch?.[key]?.fundingTail?.length>=64;
 }
 function createPosting(state,key,units,input){
  const R=W.Core.Runtime;
  if(!R.isProjection()||!input.eligible||!enabled(state))throw Error('Invalid private posting');
  const trial={...state,meta:{...state.meta}};
  let cursor=null,finished=false;
  return {advance(deadline){
   if(finished)throw Error('Posting already completed');
   return W.Core.CertifiedRankMath.withWork(()=>{
    if(!cursor)cursor=advance(trial,key,units,input.gain,input.award,slicedPosting);
    const gained=cursor.advance(deadline);
    if(gained===pausedPosting)return {done:false,completed:key};
    finished=true;return {done:true,meta:trial.meta,gained};
   });
  }};
 }
 // Read-only restoration can decode a few short literals together.
 // An expired slice advances exactly one item. Wide terms and all
 // arithmetic, price and publication steps retain their own boundary.
 const batchRead=Symbol('restored source reader');
 function sourceBlock(read){read[batchRead]=true;return read;}
 function fundingCursor(steps){
  let pending=null;
  return {
   get atOperation(){return pending!==null&&!pending.done;},
   advance(deadline=Infinity){
    if(!pending)pending=steps.next();
    while(!pending.done){
     let result;
     try{
      const operation=pending.value;
      result=operation[batchRead]?operation(deadline===Infinity||deadline-performance.now()>1?8:1):operation();
     }
     catch(error){
      if(W.Core.CertifiedRankMath.isSuspension(error))throw error;
      pending=null;
      pending=steps.throw(error);
      continue;
     }
     pending=null;
     pending=steps.next(result);
     if(!pending.done&&deadline!==Infinity&&performance.now()>=deadline)return pausedPosting;
    }
    return pending.value;
   }
  };
 }
 // A solve of the anchored exponential curve is deterministic for its
 // published count and two effective funding coordinates. Keep only the evidence
 // from that call on its newly published Decimal leaf; a reload has fresh leaves.
 const idleKeys=new Set(['willImprint','skyCrystalImprint',...martialBalances]);
 const idleReceipts=new WeakMap();
 // Only a synchronous live settlement slice can opt in. Preview,
 // historical replay, import and manual calls do not install a scope.
 let activePricing=null,postingOwner=null;
 function createOnlinePricingScope(){
  const curves=new Map();
  curves.owner=Symbol('live price scope');
  const scope=Object.freeze({run(fn,current=null){
   const prior=activePricing,outer=postingOwner;
   activePricing=curves;
   postingOwner=current?{current,meta:null,maps:null}:null;
   try{return fn();}finally{activePricing=prior;postingOwner=outer;}
  }});
  return scope;
 }
 // Only the ordinary exponential cost depends solely on these scalar
 // inputs. Each online owner retains at most 32 specs x two endpoints.
 // The text fields take <=256 characters; eight coordinate triples fit
 // in the other 768. No purse, mutable Decimal, closure or receipt escapes.
 function standardPricing(key,spec,rule,award){
  // read() copies the context to own data fields. A different schema,
  // an old anchor rule or a change in award must use the ordinary path.
  return rule.type==='exponential'&&spec.type===rule.type&&spec.key===key&&
    spec.scale===null&&spec.exponent===null&&
    (spec.award==='1'?award.eq(1):spec.award==='2'&&award.eq(2))&&
    spec.base===String(rule.base)&&spec.q===String(rule.q)&&
    Object.keys(spec).length===7;
 }
 function pricePair(key,r,award,curve=null){
  const spec=r.context;
  if(!activePricing||spec.type!=='exponential'||spec.key!==key||
     typeof spec.base!=='string'||typeof spec.q!=='string'||
     key.length+spec.base.length+spec.q.length>256||B.coordinateArithmetic.active())return null;
  if(!curve){
   const pair=activePricing.get(key);
   return pair&&pair.version===r.version&&spec.base===pair.base&&spec.q===pair.q&&
     sameCoordinates(award,pair.award)&&sameCoordinates(r.n0,pair.anchor)?pair:null;
  }
  if(curve.withFunding||curve.quoteWords||!curve.logStep)return null;
  const pair={version:r.version,base:spec.base,q:spec.q,award:coordinates(award),
    anchor:coordinates(r.n0),first:coordinates(curve.scale),step:coordinates(curve.logStep),
    latest:null,prior:null};
  if(activePricing.size>=32&&!activePricing.has(key))activePricing.delete(activePricing.keys().next().value);
  activePricing.set(key,pair);
  return pair;
 }
 function lookupPrice(pair,batches){
  if(pair.latest&&sameCoordinates(batches,pair.latest.at))return restoreCoordinates(pair.latest.value);
  if(pair.prior&&sameCoordinates(batches,pair.prior.at))return restoreCoordinates(pair.prior.value);
 }
 function rememberPrice(pair,batches,cost){
  if(!B.isFiniteBN(cost)||cost.sign<=0||hasOwn(cost,'toJSON'))return;
  pair.prior=pair.latest;
  pair.latest={at:coordinates(batches),value:coordinates(cost)};
 }
 const hasOwn=(object,key)=>Object.prototype.hasOwnProperty.call(object,key);
 const sameFields=(object,fields)=>object&&Object.keys(object).length===fields.length&&
  fields.every(([k,v])=>hasOwn(object,k)&&Object.is(object[k],v));
 const zeroStatus=Object.entries({state:'limited',code:'closed-form-batch',discardedCoordinate:'0',discardedCount:0,unabsorbedSignificant:0});
 const mapShape=value=>value&&typeof value==='object'&&!Array.isArray(value)&&
  (Object.getPrototypeOf(value)===Object.prototype||Object.getPrototypeOf(value)===null);
 const samePrepared=(words,view)=>view?W.Core.AmountProducts.samePreparedSum(words,view):!W.Core.AmountProducts.isPrepared(words);
 const sameDecimal=(x,parts)=>B.isDecimal(x)&&sameCoordinates(x,parts);
 // A published display leaf has the standard Decimal serializer. A same-value
 // replacement may carry the closed funding serializer and round differently.
 const samePublished=(value,prior,parts)=>value===prior&&!hasOwn(value,'toJSON')&&sameDecimal(value,parts);
 function idleReceipt(state,key,g,a,emptySource=false,opening=false,local=false){
  // The unit rate only prices a new row. Even on an empty source we still
  // check the queue, prefix, current award, inventory and the exact funds.
  const m=state.meta,b=m.treasureBatch?.[key],receipt=idleReceipts.get(b?.funding);
  if(!receipt||receipt.openingOnly&&(!local||receipt.pricing!==activePricing?.owner)||receipt.key!==key||receipt.policy!==W.Core.Runtime.getMathPolicy()||(!emptySource&&!opening&&!sameCoordinates(g,receipt.gain))||!sameCoordinates(a,receipt.award)||
     b.kind!=='wis-closed-batch'||b.version!==receipt.version||b.paidBatches!==receipt.paidBatches||
     Object.keys(b).length!==(receipt.tail.length?7:6)+(b.version===2?1:0)||
     b.n0!==receipt.origin||b.acc!==receipt.acc||!sameDecimal(b.n0,receipt.anchor)||!sameDecimal(b.funding,receipt.head)||!sameDecimal(b.acc,receipt.carry)||
     !sameFields(b.context,receipt.spec)||!sameFields(context(state,key,a),receipt.currentSpec))return null;
  // A successful cold call also materializes every legacy map and missing anchor.
  if(!treasureMaps.every(k=>mapShape(m[k]))||!T.keys.every(k=>m.treasureBatch[k])||
     !samePublished(m.treasures[key],receipt.stockLeaf,receipt.count)||!samePublished(m.treasureProgress[key],receipt.balanceLeaf,receipt.balance)||
     !samePublished(m.treasureProgressResidual[key],receipt.residualLeaf,[0,0,0])||!sameFields(m.treasureProgressStatus[key],zeroStatus)||
     !Array.isArray(m.treasureProgressPending[key])||m.treasureProgressPending[key].length||
     (receipt.stockWords?!opening||!hasOwn(m.treasureStockResidual,key)||
       !Array.isArray(m.treasureStockResidual[key])||!sameWords(m.treasureStockResidual[key],receipt.stockWords)||
       !samePrepared(m.treasureStockResidual[key],receipt.stockRows):hasOwn(m.treasureStockResidual,key))||
     hasOwn(m.treasureProgressResidualTail,key)||
     hasOwn(m.treasureProgressFinite,key)||hasOwn(m.treasureCredits,key)||
     hasOwn(b,'sourcePrefix')||(receipt.indexed?b.fundingTail!==receipt.tail:!sameWords(b.fundingTail??[],receipt.tail)))return null;
  return receipt;
 }
 // Mirror just the will account without the entry debit. All later credits
 // use the original quote and the same solver, including changes of award.
 function willRecord(meta){
  const record={};
  for(const name of treasureMaps){
   const value=meta[name]?.willImprint;
   if(value!==undefined)record[name]=value;
  }
  return record;
 }
 function installWill(meta,record){
  if(!record||typeof record!=='object'||Array.isArray(record)||record.treasures===undefined)
   throw Error('意志烙印恢复记录无效');
  for(const name of treasureMaps){
   const map=meta[name]={...meta[name]};
   if(record[name]===undefined)delete map.willImprint;
   else map.willImprint=record[name];
  }
 }
 // Older attempts only saved the pre-entry state. Recover later credits
 // from a difference of complete funds, never from rounded stock/progress.
 // Crossing a price anchor or a deferred queue breaks that proof.
 function recoverWill(before,current){
  const key='willImprint',initial=willRecord(before.meta);
  const entered=W.Cultivation.Martial.prepareHeartLoss(before);
  if(!entered)return initial;
  const start=entered.treasureBatch?.[key],end=current.meta.treasureBatch?.[key];
  if(!start||!end||!B.eq(start.n0,end.n0)||start.sourcePrefix||end.sourcePrefix||
    [before.meta,entered,current.meta].some(m=>m.treasureProgressPending?.[key]?.length)||
    Object.keys(start.context).some(k=>start.context[k]!==end.context[k]))return initial;
  const words=r=>fundingWords(C.read(r),readFundingTail(r));
  const extra=L.subtract(words(end),words(start));
  if(L.sign(extra)<=0)return initial;
  const trial={...before,meta:{...before.meta}};
  // The difference is already denominated in funding, not raw heart.
  P.advanceFixed(trial,key,W.Core.Amount.fromParts(0,extra),{eligible:true,gain:1,award:end.context.award});
  return willRecord(trial.meta);
 }
 function* pairedWillPosting(state,point,full,u,g,a){
  const C=W.Meta.Challenges,trial={...state,meta:{...state.meta}};
  installWill(trial.meta,C.readWill(point));
  yield* advanceFunding(trial,'willImprint',full,u,g,a,false,null);
  const updated=C.withWill(point,willRecord(trial.meta));
  const gained=yield* advanceFunding(state,'willImprint',full,u,g,a,false,null);
  state.meta.challenges={...state.meta.challenges,returnPoint:updated};
  return gained;
 }
 function advance(state,key,units,gain,award,capturePrivateWork){
  const A=W.Core.Amount,full=A.from(units),u=finite(A.project(full),'units'),g=finite(gain,'gain'),a=finite(award,'award');if(!a.gt(0)||!a.floor().eq(a))throw Error('Invalid treasure award');
  const privateFunding=typeof capturePrivateWork==='function'&&key==='originImprint'&&
   W.Core.State.isReplayableDraft(state)&&W.Core.Runtime.isProjection()&&
   W.Core.Runtime.getState()===state&&W.Core.CertifiedRankMath.isWorkActive();
  const zero=A.enabled()&&u.eq(0)&&(idleKeys.has(key)||coreImprints.has(key))&&A.wordView(full).length===0;
  const point=key==='willImprint'&&state.meta.challenges?.returnPoint;
  if(point?.will&&(!zero||point.will.pending||point.will.award!==String(a))){
   return atomic(state,()=>{
    const cursor=fundingCursor(pairedWillPosting(state,point,full,u,g,a));
    return capturePrivateWork===slicedPosting?cursor:cursor.advance();
   });
  }
  // Only the active private projection owns a complete, frozen source.
  // External posts and unbound drafts must still validate a new unit rate.
  const receipt=zero&&idleReceipt(state,key,g,a,W.Core.Runtime.isProjection()&&W.Core.Runtime.getState()===state);
  if(receipt){
   // The checked empty queue and zero source leave no writes before publication.
   try{
    const cursor=fundingCursor(advanceFunding(state,key,full,u,g,a,false,receipt));
    return capturePrivateWork===slicedPosting?cursor:cursor.advance();
   }
   catch(error){W.Core.Effects?.invalidate?.();throw error;}
  }
  // The online origin work owns an isolated replayable draft. Its cursor
  // resumes in that draft, and only a completed posting installs the result.
  if(privateFunding)return capturePrivateWork(fundingCursor(advanceFunding(state,key,full,u,g,a,true,null)));
  const run=()=>{
   const cursor=fundingCursor(advanceFunding(state,key,full,u,g,a,false,null));
   return capturePrivateWork===slicedPosting?cursor:cursor.advance();
  };
  return capturePrivateWork?atomic(state,run):draftPosting(state,key,run);
 }
 // The recovery owner already holds a private treasure transaction. Yield after
 // each arithmetic operation and keep the original row, award and price order.
 function recoveryNeeded(state,key){
  if(!enabled(state)||!coreImprints.has(key))return false;
  const record=state.meta.treasureBatch?.[key],rows=state.meta.treasureProgressPending?.[key];
  if(!rows?.length||record?.sourcePrefix)return false;
  const blocked=state.meta.treasureProgressStatus?.[key]?.code==='closed-funding-capacity';
  // A live blocked head has just been checked. New income still retries it
  // normally. Reload has no such receipt and retries even without new income.
  return blocked?!verifiedQueues.has(record?.funding):rows.length>=32||rows.some(row=>row.unitChunks);
 }
 function* recoverySteps(state,key,award,deadline){
  const steps=advanceFunding(state,key,W.Core.Amount.from(0),B.ZERO,B.ZERO,award,false,null,deadline);
  let step=steps.next();
  try{
   while(!step.done){
    let value;
    try{value=step.value();}
    catch(error){step=steps.throw(error);yield {phase:'settle',key};continue;}
    step=steps.next(value);yield {phase:'settle',key};
   }
  }finally{steps.return();}
 }
 // A refused optional proof must not repeat on every credit to the same
 // long purse. Follow the published owner only, never a treasure id or save.
 const refusedArchive=new WeakSet();
 function* advanceFunding(state,key,full,u,g,a,privateFunding,receipt,recovering=null){
   ensure(state);
   const A=W.Core.Amount,start=B.BN(state.meta.treasures[key]||0),stored=state.meta.treasureBatch[key];
   let fundingTail=yield* initialFundingTail(stored,privateFunding,recovering);
   let n=start,r=C.read(stored),balance=finite(state.meta.treasureProgress[key]||0,'balance');
   // Old saves can already own Mie with an unrooted price anchor. Only the
   // balance left after paying the published inventory belongs to the new curve.
   const baseRule=P.rules[key],activeRule=baseRule.immortal?P.ruleFor(state,key):baseRule;
   const repriced=activeRule!==baseRule && (activeRule.type==='exponential' ?
    String(activeRule.q)!==r.context.q : activeRule.exponent!==r.context.exponent);
   if(repriced){
    const oldAward=B.BN(r.context.award),batches=C.paidCount(r,n);
    const paid=batches.eq(0)?B.ZERO:model(state,key,r.n0,oldAward,r.context).cost(batches);
    if(!(A.enabled()?C.coversLedger(fundingWords(r,fundingTail),model(state,key,r.n0,oldAward,r.context),batches,paid):
       C.coversPublished(effective(r,fundingTail),paid)))throw Object.assign(Error('Closed treasure unpaid inventory'),{code:'closed-form-batch'});
    const remaining=yield ()=>unspent(r,fundingTail,model(state,key,r.n0,oldAward,r.context),batches,paid);
    balance=B.max(0,L.value(remaining));
    fundingTail=L.subtract(remaining,[String(balance)]);
    r=C.create({n0:n,context:context(state,key,a),funding:balance});
   }
   let discarded=B.ZERO,discardedCount=0,unabsorbedSignificant=0;
   // Funding and its signed tail can change after every row. Only the price
   // curve survives a credit; replacing the anchor or award starts a new one.
   let cachedCurve=null,curveAward=null,lastSettlement=null;
   function curveFor(award){
    if(cachedCurve&&curveAward.eq(award))return cachedCurve;
    lastSettlement=null;
    // Rebuild every monetary predicate. Only the two numeric constants
    // of the exact same exponential curve survive a change of funds.
    let pair=livePricing?pricePair(key,r,award):null;
    const curve=pair?imprintCurve(r.context,r.n0,award,restoreCoordinates(pair.first),restoreCoordinates(pair.step)):
      model(state,key,r.n0,award,r.context);
    if(!pair&&livePricing)pair=pricePair(key,r,award,curve);
    curveAward=award;
    // Adjacent affordable/unaffordable batch counts recur on both sides of a credit.
    const compute=curve.cost;
    let lastBatches,lastCost,priorBatches,priorCost,quotes;
    curve.cost=batches=>{
     if(batches.sign===0)return B.ZERO;
     if(batches.eq(B.ONE))return curve.scale;
     if(lastBatches&&batches.eq(lastBatches))return lastCost;
     if(priorBatches&&batches.eq(priorBatches))return priorCost;
     // Reuse only a completed pure price on this exact curve. The
     // funds-dependent withFunding comparison is rebuilt after each credit.
     // Most live purses only touch the same two neighbours. Allocate a
     // lookup table only when we would otherwise evict one of them.
     let cost,coordinate;
     if(priorBatches){
      if(!quotes){
       quotes=new Map();
       quotes.set(priorBatches.sign+'|'+priorBatches.layer+'|'+priorBatches.mag,priorCost);
       quotes.set(lastBatches.sign+'|'+lastBatches.layer+'|'+lastBatches.mag,lastCost);
      }
      coordinate=batches.sign+'|'+batches.layer+'|'+batches.mag;
      cost=quotes.get(coordinate);
     }
     if(cost===undefined){
      // Only opening neighbours recur regularly. Keep a long search
      // from evicting them with one-time intermediate estimates.
      const reuse=pair&&!quotes;
      if(reuse)cost=lookupPrice(pair,batches);
      if(cost===undefined){
       cost=compute(batches);
       if(reuse)rememberPrice(pair,batches,cost);
      }
      if(quotes){
       if(quotes.size>=64)quotes.delete(quotes.keys().next().value);
       quotes.set(coordinate,cost);
      }
     }
     priorBatches=lastBatches;priorCost=lastCost;
     lastBatches=batches;lastCost=cost;
     return cost;
    };
    cachedCurve=curve;
    return curve;
   }
   // A write, reanchor, or prefix replay replaces the private record or tail.
   // The yielding funding cursor keeps its original work-local arithmetic.
   const reuseWords=!privateFunding && A.enabled();
   const frozenTower=reuseWords&&baseRule.immortal&&!recovering&&!W.Core.CertifiedRankMath.isWorkActive()&&
    W.Core.Runtime.isProjection()&&
    W.Core.Runtime.getMathPolicy()===W.Core.Runtime.MathPolicy.OFFLINE_APPROX;
   const addWords=reuseWords?addFundingView:L.add;
   let composedRecord=null,composedTail=null,composedWords=null;
   // Inherited-tail checks and post-credit archive boundaries are distinct.
   // Exact indexing is keyed by the actual immutable rows at each settlement.
   let legacyArchiveChecked=false;
   let archiveLength=stored.fundingTail?.length||0;
   let declined=refusedArchive.has(stored.funding);
   function currentFundingWords(){
    if(!reuseWords)return fundingWords(r,fundingTail);
    if(r!==composedRecord||fundingTail!==composedTail){
     const prior=fundingMemo(key,r)?.get(key);
     let words=null;
     if(unchangedFunding(prior,r)){
      const products=W.Core.AmountProducts;
      if(prior.checkResidual&&products.samePreparedSum(fundingTail,prior.tail)){
       // Re-enter the current alias scope and capacity check before reusing rows.
       words=products.sumView([String(r.funding),String(r.acc)],fundingTail,false,prior.words);
      }else if(!prior.checkResidual&&!products.isPrepared(fundingTail)&&sameWords(fundingTail,prior.tail)){
       words=prior.words;
      }
     }
     if(!words&&shortOpening&&fundingTail.length&&fundingTail.length<32&&W.Core.AmountProducts.isPrepared(fundingTail)){
      // Stock or the incoming rate may have changed. The sum is
      // purely arithmetic, and has no authority over the next price.
      const known=openingTail!==null&&!previousPrefix&&!pending.length&&idleReceipts.get(stored.funding)?.sumRows;
      const header=[String(r.funding),String(r.acc)];
      if(W.Core.AmountProducts.extended(fundingTail)===true)
       words=W.Core.AmountProducts.sumView(header,fundingTail,false,known||null,true);
     }
     if(!words&&frozenTower)words=W.Core.AmountProducts.mergeTowerRows(fundingTail,creditHeader(r));
     if(!words)words=fundingWords(r,fundingTail,addWords);
     composedWords=words;composedRecord=r;composedTail=fundingTail;
    }
    return composedWords;
   }
   const localPrices=!!activePricing&&A.enabled()&&!privateFunding&&!recovering&&!repriced&&
    !state.activeChallenge&&!state.meta.infinity?.ringChallengeActive&&!state.meta.infinity?.daluoPath&&
    !B.coordinateArithmetic.active()&&W.Core.Runtime.isProjection()&&
    W.Core.Runtime.getMathPolicy()===W.Core.Runtime.MathPolicy.ONLINE_EXACT&&!W.Core.State.loadNormalizationId?.();
   const canCertify=A.enabled()&&(idleKeys.has(key)||(baseRule.immortal||coreImprints.has(key)&&fundingTail.length<32)&&!privateFunding&&!recovering||
    localPrices&&fundingTail.length<32);
   let settledFunds=null,idle=false;
   function* settle(allowCompaction=true,opening=null){
    if(A.enabled()&&fundingTail.length>=32)W.Core.AmountProducts.prepareFundingView(fundingTail);
    const words=frozenTower&&fundingTail.length?currentFundingWords():null;
    const towers=words&&W.Core.AmountProducts.offlineFunding(words);
    const funds=towers?C.create({...r,funding:towers.funding,acc:towers.acc}):
     yield ()=>effective(r,fundingTail,fundingTail.length?currentFundingWords():null,key);
    let interval=null;
    if(canCertify){
     settledFunds=funds;
     // Re-enter normalization, sum composition and projection in this work.
     // Prepared aliases can have identical printed words and different values.
     const proof=receipt||opening;
     if(proof&&(fundingTail===proof.tail||sameWords(fundingTail,proof.tail))&&samePrepared(fundingTail,proof.tailRows)&&
        (!fundingTail.length||samePrepared(composedWords,proof.sumRows))&&
       (!proof.sumWords||sameWords(composedWords,proof.sumWords))&&
        sameCoordinates(funds.funding,proof.effectiveHead)&&sameCoordinates(funds.acc,proof.effectiveCarry)){
      if(receipt){idle=true;return;}
      interval=proof.interval;
     }
    }
    const baseCurve=curveFor(B.BN(r.context.award));
    const curve=fundingTail.length&&baseCurve.withFunding?
      yield ()=>baseCurve.withFunding(funds,currentFundingWords):baseCurve;
    // A nextCost is available only when solve kept this published count.
    // Recheck BOTH prices after a credit, including signed or legacy funding.
    const fullFunds=A.enabled()&&(fundingTail.length||r.acc.sign&&r.funding.layer>0||
      (curve.quoteBounds||curve.quoteWords)&&r.funding.gt(0))?
     yield currentFundingWords:null;
    // At the original anchor there is no prior debit. Check the
    // first price against all decoded factors before and after a credit.
    if(towers&&!interval&&r.version===1&&r.context.type==='exponential'&&n.eq(r.n0)&&
       !curve.quoteWords&&!curve.withFunding&&curve.logStep?.gt(0)){
     const first=curve.cost(B.ONE);
     if(curve.cost(B.ZERO).eq(0)&&!curve.quoteBounds?.(B.ONE,64)&&towers.below(first))
      interval={batches:coordinates(B.ZERO),spent:coordinates(B.ZERO),nextCost:coordinates(first)};
    }
    if(interval)lastSettlement={count:n,gained:B.ZERO,batches:restoreCoordinates(interval.batches),
     spent:restoreCoordinates(interval.spent),nextCost:restoreCoordinates(interval.nextCost)};
    const options={previous:n,fullFunds,retainedDebt:!fundingTail.length&&n.eq(start),
     checkOpeningPrice:livePricing&&!lastSettlement&&!curve.withFunding&&!curve.quoteWords&&fullFunds?.length<32,
     allowNearSeed:livePricing&&r.context.type==='exponential',
     keepOpening:shortPrice&&openingTail===null&&fundingTail.length<32};
    const resumable=privateFunding||fullFunds?.length>=64&&W.Core.CertifiedRankMath.isWorkActive();
    const retained=fullFunds&&lastSettlement?.nextCost&&!interval&&!W.Core.State?.loadNormalizationId?.();
    const solve=resumable||retained?C.prepareSolve(funds,curve,options):()=>C.solve(funds,curve,options);
    const sameTier=interval||lastSettlement?.nextCost&&(yield ()=>{
     const {batches,spent,nextCost}=lastSettlement;
     if(!fullFunds)return C.coversPublished(funds,spent)&&(curve.compareFunds??C.compareFunds)(funds,nextCost)<0;
     return retained?solve.samePriceInterval(batches,spent,nextCost):C.samePriceInterval(fullFunds,curve,batches,spent,nextCost);
    });
    if(!sameTier){
     lastSettlement=yield solve;
     n=lastSettlement.count;
     r=C.recordPayment(r,lastSettlement);
    }
    balance=B.max(0,r.funding.sub(lastSettlement.spent));
    if(fullFunds&&(curve.quoteBounds||curve.quoteWords)&&!fundingTail.length&&!r.acc.sign&&lastSettlement.batches.gt(0)){
     const change=yield ()=>unspent(r,fundingTail,curve,lastSettlement.batches,lastSettlement.spent);
     balance=B.max(0,L.value(change));
    }
    // Ordinary runs keep their short tails small. A healthy inherited long
    // ledger can accept credits exactly; avoid a large synchronous proof on
    // the first purchase. Compact on crossing the next 16-word boundary so
    // later ticks need not keep pricing the inherited ledger. Full or blocked
    // ledgers still compact before another credit.

    if(allowCompaction&&A.enabled()&&n.gt(0)&&(fundingTail.length>4||fundingTail.some(w=>w.length>384))&&!previousPrefix&&!recovering&&!repriced&&!pending.length&&
       (idleKeys.has(key)||coreImprints.has(key)||baseRule.immortal||key==='originImprint')){
      const paid=yield ()=>curve.quoteBounds?.(lastSettlement.batches,64)?.hi??C.quoteWords(curve,lastSettlement.batches,lastSettlement.spent);
      // With no debit, a purse of at most two rounded atoms cannot
      // preserve three independent positive factors. Keep the exact tail.
      const separate=towers&&words.length>=3&&paid.length===1&&paid[0]==='0';
      const small=!separate&&(yield* fixedPurse(r,fundingTail,paid,(words,head)=>{
        const priced=baseCurve.withFunding?baseCurve.withFunding(head,()=>words):baseCurve;
        const {batches:m,spent}=lastSettlement;
        // Compaction changed the purse. For consecutive integer stock and
        // batch grids, proving the same pair against it is sufficient.
        // Recheck the receipt and both prices, never the previous order.
        if(livePricing&&priced.sparsePricing&&n.layer===0&&m.layer===0&&Number.isSafeInteger(m.mag+1)&&
           Number.isSafeInteger(n.mag+2)&&head.n0.layer===0&&Number.isSafeInteger(head.n0.mag)&&
           (head.context.award==='1'||head.context.award==='2')&&lastSettlement.openingCost){
         const paid=C.recordPayment(head,lastSettlement),upper=lastSettlement.openingCost;
         if(C.paidCount(paid,n).eq(m)&&priced.cost(m).eq(spent)&&priced.cost(m.add(1)).eq(upper)&&
            C.samePriceInterval(words,priced,m,spent,upper))return true;
        }
        if(!C.coversLedger(words,priced,m,spent))return false;
        const check=C.solve(C.recordPayment(head,lastSettlement),priced,{previous:n,fullFunds:words});
        return check.count.eq(n)&&check.spent.eq(lastSettlement.spent);
      }));

      if(small){
       // The opening header and residual form one rollback point, even
       // if this proposal absorbs the entire tail before the first row.
       if(openingTail!==null)openingPurse={record:r,balance};
       fundingTail=small.tail;archiveLength=fundingTail.length;
       r=small.head;settledFunds=null;balance=B.max(0,r.funding.sub(lastSettlement.spent));
       return;
      }
    }
    const crossedFundingBlock=Math.floor(fundingTail.length/16)>Math.floor((stored.fundingTail?.length||0)/16);
    const compactCore=coreImprints.has(key)&&(fundingTail.length<256||crossedFundingBlock||fundingTail.length>=4096-64||
      recovering||state.meta.treasureProgressStatus[key]?.code==='closed-funding-capacity');
    // Inherited ordinary funding can contain thousands of leaves inside a
    // few dozen pages. Run the same affordability and unspent-error checks
    // once per posting before carrying that archive through the next tick.
    // An opening scan may inspect inherited pages, but cannot consume a
    // later credit's stride. Recheck only a newly crossed immortal boundary.
    // Equal-length edits never cross archiveDue's stride. Only try an
    // inherited large immortal purse after its sole new row has posted.
    // Never interfere with prefix replay, repricing or capacity recovery.
    const stalled=allowCompaction&&baseRule.immortal&&legacyArchiveChecked&&!declined&&
     !repriced&&!previousPrefix&&!recovering&&!pending.length&&rows.length===1&&
     openingTail===null&&fundingTail.length>=1024&&fundingTail.length===stored.fundingTail?.length;
    // Checking inherited funds cannot consume a later credit's boundary.
    // Retry only on an actual mixed-purse crossing; recovery and repricing
    // remain owned by their original paths.
    const postedBoundary=legacyArchiveChecked&&allowCompaction&&!previousPrefix&&!recovering&&!repriced&&
     idleKeys.has(key)&&!pending.length&&openingTail===null&&fundingTail.length>=64&&
     Math.floor(fundingTail.length/64)>Math.floor(archiveLength/64)&&containsRatioWord(fundingTail);
    const periodic=postedBoundary||(!legacyArchiveChecked||baseRule.immortal)&&!previousPrefix&&!recovering&&
     (stalled||archiveDue(fundingTail,archiveLength,baseRule.immortal&&legacyArchiveChecked&&archiveLength===stored.fundingTail?.length));
    const recheck=periodic&&legacyArchiveChecked;
    const inheritedArchive=!legacyArchiveChecked&&baseRule.immortal&&fundingTail.length>=64&&
      W.Core.AmountProducts?.fundingKinds?.(stored.fundingTail)==null&&
      stored.fundingTail?.some(word=>word.startsWith('@sum:')||word.startsWith('-@sum:'));
    // Existing core ledgers stay indexed until a block boundary. An
    // inherited martial tower can also be reduced on its opening quote.
    const tryTower=allowCompaction&&!previousPrefix&&!recovering&&!repriced&&
     martialBalances.has(key)&&fundingTail.length>=16&&
     (crossedFundingBlock||(!legacyArchiveChecked&&!declined&&fundingTail.length>=64));
    const tower=tryTower&&(yield ()=>towerProposal(fundingTail));
    if(allowCompaction&&A.enabled()&&(fundingTail.length>=64||periodic||tower)){
     const mixedBoundary=!legacyArchiveChecked&&!previousPrefix&&!recovering&&
      Math.floor(fundingTail.length/64)>Math.floor((stored.fundingTail?.length||0)/64)&&
      containsRatioWord(fundingTail);
     // Fresh martial credits can rebuild a flat decimal tail before it pages.
     // Keep prepared products on their own arithmetic path and try each purse once.
     const martialArchive=!legacyArchiveChecked&&martialFundingArchives.has(key)&&ordinaryWords(fundingTail);
     const covered=key==='originImprint'||coreImprints.has(key)||baseRule.immortal||martialFundingArchives.has(key);
     const generalArchive=!legacyArchiveChecked&&!covered&&ordinaryWords(fundingTail);
     let exact=null;
     if(postedBoundary){
      try{exact=yield ()=>W.Core.AmountProducts.exactFractionArchive(fundingTail);}
      catch(error){
       if(!['amount-compaction-unresolved','amount-unresolved','rank-cost-unresolved','ledger-capacity'].includes(error.code))throw error;
      }
     }
     const quick=exact||tower||(martialArchive||inheritedArchive||generalArchive)&&(yield ()=>W.Core.AmountProducts.boundFundingArchive(fundingTail));
     if(periodic)archiveLength=fundingTail.length;
     legacyArchiveChecked=true;
     const regular=key==='originImprint'||compactCore||inheritedArchive||quick||periodic;
     const alignment=!regular&&mixedBoundary&&(yield ()=>W.Core.AmountProducts.boundFundingArchive(fundingTail,true));
     if(regular||alignment)
      fundingTail=yield* compactFundingTail(r,fundingTail,funds,
       yield ()=>curve.quoteBounds?.(lastSettlement.batches,64)?.hi??
        C.quoteWords(curve,lastSettlement.batches,lastSettlement.spent),recovering,quick||alignment,generalArchive?8:1,words=>{
         const priced=baseCurve.withFunding?baseCurve.withFunding(funds,()=>words):baseCurve;
         if(!C.coversLedger(words,priced,lastSettlement.batches,lastSettlement.spent))return false;
         const check=C.solve(C.recordPayment(funds,lastSettlement),priced,{previous:n,fullFunds:words});
         return check.count.eq(n)&&check.spent.eq(lastSettlement.spent);
        },!!alignment,recheck);
     if(periodic||tower)declined=!!(stalled||tower)&&fundingTail.length===archiveLength;
    }
   }
   // A run is local to this private FIFO and this curve. Only a
   // successfully priced row can replace it. On a miss the original
   // path starts from the last accepted signed residual.
   let run=null,priorHeader=null;
   function creditHeader(record){
    // Reuse only two immutable spellings. The new signed income and
    // both funding comparisons still go through the posting cursor.
    if(priorHeader&&sameCoordinates(record.funding,priorHeader.main)&&
       sameCoordinates(record.acc,priorHeader.carry))return priorHeader.words;
    const words=[String(record.funding),String(record.acc)];
    if(sealedRun)priorHeader={main:coordinates(record.funding),carry:coordinates(record.acc),words:Object.freeze(words)};
    return words;
   }
   function finishRun(){
    if(run){fundingTail=run.tail();run=null;}
    return fundingTail;
   }
   function openRun(){
    if(!legacyArchiveChecked||!cachedCurve||!lastSettlement||
       fundingTail.length<64||fundingTail.length>4080||
       !curveAward.eq(B.BN(r.context.award)))return null;
    const {batches,spent}=lastSettlement,upper=batches.add(1);
    if(spent.layer>1||!upper.gt(batches)||upper.layer!==0||!Number.isSafeInteger(upper.mag))return null;
    // A purchase has no retained nextCost. Quote the successor only
    // for a reversible integer receipt with a distinct next inventory.
    if(!lastSettlement.nextCost&&(!lastSettlement.gained.gt(0)||
       ![r.n0,n,curveAward].every(v=>v.layer===0&&Number.isSafeInteger(v.mag))||
       !Number.isSafeInteger(n.mag+curveAward.mag)||r.n0.mag+curveAward.mag*batches.mag!==n.mag||
       !r.n0.add(curveAward.mul(upper)).floor().gt(n)||!C.paidCount(r,n).eq(batches)))return null;
    const nextCost=lastSettlement.nextCost||cachedCurve.cost(upper);
    if(!nextCost.gt(0)||!nextCost.isFinite()||nextCost.layer>1)return null;
    function price(m,cost,side){
     if(cost.eq(0))return [];
     const bounds=cachedCurve.quoteBounds?.(m,64);
     return A.wordView(A.fromParts(0,bounds?.[side]??C.quoteWords(cachedCurve,m,cost)));
    }
    const cursor=W.Core.AmountProducts.prepareFundingRun(currentFundingWords(),
     price(batches,spent,'hi'),price(upper,nextCost,'lo'));
    return cursor&&{post:cursor.post,nextCost};
   }
   function* postExact(row,demand,compactAfter=true){
    const {income,target,anchor,tail}=yield ()=>exactCredit(state,key,row,r,n,balance,fundingTail,demand,curveFor);
    if(anchor){
     r=anchor;n=r.n0;fundingTail=tail;cachedCurve=null;lastSettlement=null;
    }else if(income){
     if(A.compare(income,0)>0){
      const head=income===row.unitOwner?B.BN(String(row.units)):A.project(income);
      const next=C.credit(r,head).record;
      // Preserve the persisted ordering when extended terms cancel into plain signed words.
      const header=creditHeader(next);
      if(runsAllowed&&compactAfter&&row.gain.lt(demand)){
       const cursor=run||openRun();
       let unpriced=null;
       const posted=cursor&&(yield ()=>cursor.post(A.wordView(income),header,tail=>{unpriced=tail;}));
       if(posted){
        if(!lastSettlement.nextCost)lastSettlement={...lastSettlement,nextCost:cursor.nextCost,gained:B.ZERO};
        run=posted;r=next;settledFunds=null;
        balance=B.max(0,r.funding.sub(lastSettlement.spent));
        return;
       }
       if(unpriced){
        // Do not install the old price or replay this credit. Recompose
        // the total and verify both price boundaries in the normal solver.
        run=null;fundingTail=unpriced;r=next;
        yield* settle(compactAfter);
        return;
       }
      }
      finishRun();
      const delayed=reuseWords&&!fundingMemo(key,next)&&fundingTail.length>=256?
       yield ()=>W.Core.AmountProducts.creditFundingTail(currentFundingWords(),A.wordView(income),header):null;
      let funded,split=null;
      if(delayed)fundingTail=delayed;
      else{
       funded=yield ()=>{
        const opening=currentFundingWords(),credit=reuseWords?A.wordView(income):A.words(income);
        return frozenTower&&W.Core.AmountProducts.mergeTowerRows(opening,credit)||addWords(opening,credit);
       };
       if(frozenTower){
        const residual=W.Core.AmountProducts.mergeTowerRows(funded,header,true);
        if(residual&&W.Core.AmountProducts.extended(residual))split=W.Core.AmountProducts.copyPrepared(residual);
       }
       if(reuseWords&&livePricing&&shortPrice)
        split=yield ()=>W.Core.AmountProducts.splitFundingHeader(funded,header);
       fundingTail=split||(yield ()=>L.subtract(funded,header));
      }
      r=next;
      if(split){
       // The original sum and this exact signed residual are the two
       // outputs of one split. Settlement still proves both price bounds.
       composedWords=funded;composedRecord=r;composedTail=fundingTail;
      }else if(!delayed&&reuseWords&&livePricing&&fundingTail.length&&fundingTail.length<=6&&
         W.Core.AmountProducts.isPrepared(funded)&&W.Core.AmountProducts.extended(fundingTail)===true){
       // Rejoin the actual signed tail with this credit's header. A sum
       // is borrowed only if its freshly validated rows match exactly.
       composedWords=yield ()=>W.Core.AmountProducts.sumView(header,fundingTail,false,funded);
       composedRecord=r;composedTail=fundingTail;
      }else if(!delayed&&reuseWords&&fundingMemo(key,r)&&fundingTail.length>=16){
       const products=W.Core.AmountProducts;
       const known=products.extended(fundingTail)===true&&products.isPrepared(funded)?
        products.sumView([String(r.funding),String(r.acc)],fundingTail,false,funded):
        ordinaryRoundTrip(r,fundingTail,funded)?funded:null;
       if(known){composedWords=known;composedRecord=r;composedTail=fundingTail;}
      }
     }
    }else{
     const current=currentFundingWords();
     if(L.compare(target,current)>0){
      r=C.credit(r,A.project(A.fromParts(0,L.subtract(target,current)))).record;
      fundingTail=yield ()=>L.subtract(target,[String(r.funding),String(r.acc)]);
     }
    }
    finishRun();
    yield* settle(compactAfter);
   }
   function* postScalar(row,demand,income){
    const x=C.credit(r,income);
    // settle() has verified the opening payment. Discard the provisional
    // header before touching any price, source cursor or publication cache.
    // In the constant-price income branch both headers share the same signed
    // tail. Compare their exact delta before publishing, even on a small rise.
    const verifyCredit=key==='moheImprint'&&row.gain.lt(demand)&&!W.Core.Reset?.legacyRewardReplay?.();
    if(A.enabled()&&income.gt(0)&&(verifyCredit?
       L.compare(fundingWords(x.record,[]),L.add(fundingWords(r,[]),[String(income)]))!==0:
       losesFunding(r,x.record))){
     precisionRecovery.attempts++;precisionRecovery.lastKey=key;
     yield* postExact(row,demand);
     precisionRecovery.completed++;
     precisionRecovery.maxTail=Math.max(precisionRecovery.maxTail,fundingTail.length);
     return;
    }
    r=x.record;
    discarded=discarded.add(x.discardedCoordinate);
    discardedCount+=x.discardedCount;
    unabsorbedSignificant+=x.unabsorbedSignificant;
    yield* settle();
   }
   // A large signed cancellation can make the existing directed
   // archive too coarse for the unspent remainder. Keep the largest
   // decimals and every fraction intact. Only retry a linear credit on
   // the same paid curve and within the existing archive error bound.
   function* retryMixedCredit(row,demand,spent,tail,funds){
    if(!martialBalances.has(key)||previousPrefix||recovering||repriced||
       !row.gain.lt(demand)||tail.length<64)return false;
    const quick=yield ()=>W.Core.AmountProducts.boundFundingArchive(tail,false,true);
    if(!quick||quick.resultTerms>=tail.length)return false;
    const curve=curveFor(row.award),paid=C.paidCount(r,n);
    const debit=yield ()=>curve.quoteBounds?.(paid,64)?.hi??C.quoteWords(curve,paid,spent);
    const reduced=yield* compactFundingTail(r,tail,funds,debit,null,quick,1,words=>{
     const price=curve.withFunding?curve.withFunding(funds,()=>words):curve;
     if(!C.coversLedger(words,price,paid,spent))return false;
     const check=C.solve(funds,price,{previous:n,fullFunds:words});
     return check.count.eq(n)&&check.batches.eq(paid)&&check.spent.eq(spent);
    },true);
    if(reduced===tail)return false;
    fundingTail=reduced;
    yield* postExact(row,demand,false);
    // The true credited purse is between the posted lower bound and
    // that amount plus the full archive error. Neither may buy more.
    if(quick.errorWords.length){
     const upper=yield ()=>L.add(currentFundingWords(),quick.errorWords);
     const high=yield ()=>effective(r,upper,upper);
     const check=yield ()=>C.solve(high,curve.withFunding?curve.withFunding(high,()=>upper):curve,
      {previous:n,fullFunds:upper});
     if(!check.count.eq(n)||!check.batches.eq(lastSettlement.batches)||!check.spent.eq(lastSettlement.spent))return false;
    }
    return true;
   }
   // A reduced purse is private until this same FIFO source has actually posted.
   function* retryCapacity(row,demand,spent){
    try{
     const tail=fundingTail;
     const funds=yield ()=>effective(r,tail);
     const quick=ordinaryWords(tail)&&(yield ()=>W.Core.AmountProducts.boundFundingArchive(tail));
     fundingTail=yield* compactFundingTail(r,tail,funds,spent,recovering,quick,null);
     if(fundingTail===tail)return yield* retryMixedCredit(row,demand,spent,tail,funds);
     yield* postExact(row,demand,false);
     return true;
    }catch(error){
     if(['amount-compaction-unresolved','amount-unresolved','rank-cost-unresolved'].includes(error.code))return false;
     throw error;
    }
   }
   const rows=[],pending=state.meta.treasureProgressPending[key]||[];let deferred=[],prefixRecord=null;
   const runsAllowed=pending.length>=32&&reuseWords&&!privateFunding&&!recovering&&!repriced&&
    !stored.sourcePrefix&&martialBalances.has(key)&&!W.Core.CertifiedRankMath.isWorkActive();
   const sealedRun=runsAllowed&&restoredQueues.has(pending);
   let capacityBlocked=false;
   const unpaid=row=>({units:A.words(row.full),gain:String(row.gain),award:String(row.award)});
   const blockedStatus=()=>({state:'blocked',code:'closed-funding-capacity',message:'宝物资金项已满，未结算来源按顺序保留。'});
   // The published prefix is already in the rebased balance. Its queue owns
   // just the unpaid suffix, so it must not replay the old anchor.
   const previousPrefix=repriced?null:stored.sourcePrefix;
   if(previousPrefix&&pending.length&&(!u.gt(0)||!g.gt(0)))return B.ZERO;
   const proof=!previousPrefix&&pending.length>1&&state.meta.treasureProgressStatus[key]?.code==='closed-funding-capacity'?
    verifiedQueues.get(stored.funding):null;
   const verified=matchesQueue(pending,proof);
   const readSource=row=>{
    // A full restored source already owns every slot. A synthetic zero
    // header cannot consume a 4097th slot or hide a malformed unit.
    const amount=row.units.length===4096?{full:A.addWords(0,row.units)}:{full:A.fromParts(0,row.units)};
    amount.units=L.value(row.units);
    amount.gain=sealedRun&&row.gain==='1'?B.BN(1):finite(row.gain,'pending gain');
    amount.award=sealedRun&&(row.award==='1'||row.award==='2')?B.BN(+row.award):finite(row.award??a,'pending award');
    // L.value already projected this exact unit. For a short positive
    // normalized decimal the public head is BN(String(projection)).
    // Its correction is bounded by the same small coefficient width.
    // Pass the original word, including its last digit, to the ledger.
    if(sealedRun&&amount.gain.eq(1)&&row.units.length===1&&
       /^[1-9]\d{0,31}e(?:0|-?[1-9]\d{0,8})$/.test(row.units[0])){
     const words=A.wordView(amount.full);
     if(words.length===1&&words[0]===row.units[0]&&!W.Core.AmountProducts.isPrepared(words)&&
        amount.units.sign===1&&amount.units.layer<=1)amount.unitOwner=amount.full;
    }
    return amount;
   };
   // The detached queue is frozen. Advance the private cursor only
   // after a successful decode, even across a suspended proof.
   if(!verified){
    if(restoredQueues.has(pending)){
     let at=0;
     const read=sourceBlock((limit=1)=>{
      for(let i=0;i<limit&&at<pending.length;i++){
       const row=pending[at],small=row.units.length===1&&row.units[0].length<=64&&
         row.gain.length<=64&&row.award?.length<=64&&!row.units[0].includes('@');
       if(i&&!small)break;
       rows.push(readSource(row));at++;
       if(!small)break;
      }
     });
     while(at<pending.length)yield read;
    }else{
     for(const row of P.Pending.inputs(pending))rows.push(recovering?(yield ()=>readSource(row)):readSource(row));
    }
   }
   function* retryQueue(){for(const row of pending)yield readSource(row);yield* rows;}
   let retryHead=verified,nextProof=null;
   let incoming=full;
   if(previousPrefix&&rows.length){
    const first=rows[0],spec=context(state,key,first.award);
    if(String(first.gain)===previousPrefix.gain&&Object.keys(spec).every(k=>String(spec[k])===String(previousPrefix.record.context[k]))){
     // Replay the same source from its original unpaid balance. The pending
     // row owns only the unposted suffix; earlier prefixes are never added twice.
     if(first.gain.eq(g)&&first.award.eq(a)){
      first.full=A.addWords(first.full,previousPrefix.units);first.units=A.project(first.full);
      // Only the shortfall takes priority over intervening rows of another context.
      if(rows.length>1&&A.compare(first.full,first.units)<0){
       const missing=A.subtract(first.units,first.full),topUp=A.compare(incoming,missing)<0?incoming:missing;
       incoming=A.subtract(incoming,topUp);first.full=A.add(first.full,topUp);first.units=A.project(first.full);
      }
      n=finite(previousPrefix.count,'prefix count');balance=finite(previousPrefix.balance,'prefix balance');
      r=C.read(previousPrefix.record);fundingTail=readFundingTail(previousPrefix.record);
     }else first.priorPrefix=previousPrefix;
    }
   }
   if(g.gt(0)&&A.compare(incoming,0)>0){
    const last=rows[rows.length-1];
    if(previousPrefix&&last&&last.gain.eq(g)&&last.award.eq(a)){last.full=A.add(last.full,incoming);last.units=A.project(last.full);}
    else rows.push({full:incoming,units:A.project(incoming),gain:g,award:a});
   }
   let openingTail=fundingTail,openingPurse=null;
   // Only the opening proof can carry over. A subsequent credit must
   // check both prices against the actual new purse.
   // A short, published exponential purse is re-decoded in this owner.
   // Reuse only its opening interval after comparison of both actual
   // prepared sums and projections above. A new gain only prices the
   // incoming row. Never reuse an opening interval
   // through a queue, a challenge or a load.
   const shortOpening=canCertify&&!privateFunding&&!recovering&&!repriced&&!state.activeChallenge&&
    W.Core.Runtime.isProjection()&&W.Core.Runtime.getMathPolicy()===W.Core.Runtime.MathPolicy.ONLINE_EXACT&&
    !W.Core.State.loadNormalizationId?.()&&fundingTail.length>0&&fundingTail.length<32;
   const livePricing=!!activePricing&&!state.activeChallenge&&!state.meta.infinity?.ringChallengeActive&&
    !state.meta.infinity?.daluoPath&&!recovering&&!repriced&&!pending.length&&!previousPrefix&&
    rows.length===1&&!W.Core.State.loadNormalizationId?.()&&standardPricing(key,r.context,activeRule,a)&&
    W.Core.Runtime.isProjection()&&W.Core.Runtime.getMathPolicy()===W.Core.Runtime.MathPolicy.ONLINE_EXACT;
   // A successful purchase can finish with a different anchor. Carry
   // only a price bracket from the final single row on the live curve.
   const shortPrice=localPrices&&rows.length===1&&!pending.length&&!previousPrefix&&
    (livePricing||r.context.type==='power'&&r.context.key===key)&&fundingTail.length<32;
   const openingProof=canCertify&&!receipt&&!recovering&&!repriced&&rows.length===1&&!pending.length&&!previousPrefix&&
    (shortPrice||shortOpening||fundingTail===stored.fundingTail&&W.Core.AmountProducts.isIndexedTail(fundingTail))&&
    idleReceipt(state,key,g,a,false,shortPrice||shortOpening,shortPrice);
   yield* settle(!(pending.length&&state.meta.treasureProgressStatus[key]?.code==='closed-funding-capacity'),openingProof);
   if(idle){
    // Preserve the exact normalized rows this work would publish, including
    // hidden prepared-row identity. The remaining published fields were checked.
    if(fundingTail.length){
     const m=state.meta,batches=m.treasureBatch,record={...stored,fundingTail};
     if(W.Core.Runtime.isProjection()&&W.Core.Runtime.getState()===state&&
        W.Core.State.isDraftContainer(m)&&W.Core.State.isDraftContainer(batches))batches[key]=record;
     else state.meta={...m,treasureBatch:{...batches,[key]:record}};
    }
    return B.ZERO;
   }
   // A sealed martial queue uses one fixed requirement rule. Inventory
   // and award may change at every row, so keep only the last quote,
   // never a decision about funding, stock or a posted credit.
   const shareDemand=sealedRun&&
    !baseRule.immortal&&baseRule.type==='exponential'&&Object.isFrozen(baseRule);
   let quoted=null;
   for(const row of verified?retryQueue():rows){
    const firstRetry=retryHead;retryHead=false;
    if(capacityBlocked){deferred.push(unpaid(row));continue;}
    if(deferred.length){deferred=P.Pending.append(deferred,row.full,row.gain,row.award);continue;}
    const spec=context(state,key,row.award);
    const rebased=Object.keys(spec).some(k=>String(spec[k])!==String(r.context[k]));
    if(run&&rebased)finishRun();
    const committedRecord=openingPurse?.record??r,committedCount=n,committedBalance=openingPurse?.balance??balance;
    let committedTail=openingTail??fundingTail;
    openingTail=null;openingPurse=null;
    const committedSpent=lastSettlement.spent;
    if(rebased){
     if(A.enabled()&&(fundingTail.length||r.version===2)&&n.gt(r.n0)){
      const carry=yield ()=>carryForward(state,key,r,n,fundingTail,spec);
      r=carry.record;fundingTail=carry.tail;balance=r.funding;
     }else r=C.create({n0:n,context:spec,funding:balance,acc:r.acc});
     cachedCurve=null;lastSettlement=null;
    }
    let demand;
    if(quoted&&!rebased&&sameCoordinates(n,quoted.count)&&sameCoordinates(row.award,quoted.award)){
     demand=restoreCoordinates(quoted.price);
    }else{
     demand=P.requirement(key,n,state);
     if(shareDemand)quoted={count:coordinates(n),award:coordinates(row.award),price:coordinates(demand)};
    }
    if(run&&!row.gain.lt(demand))committedTail=finishRun();
    const cappedDecade=demand.layer===1&&demand.mag>=2**32&&row.gain.gte(demand)&&P.decadePrice(r.context,n);
    const pricedTail=fundingTail.length&&row.unitOwner===row.full;
    if(pricedTail||row.full.tail.length||fundingTail.length||cappedDecade||A.enabled()&&row.gain.gte(demand)&&curveFor(row.award).quoteBounds){
     // Preserve input words through cost comparison, persisting only the net
     // unfused residual of the two closed-batch funding coordinates.
     const previousRecord=r,previousBalance=balance,priorRun=run;
     let previousTail=fundingTail;
     try{
      yield* postExact(row,demand);
      continue;
     }catch(error){
      if(priorRun){run=null;previousTail=committedTail=priorRun.tail();}
      // Initial settlement already verified the published purse. Only the
      // attempted credit exceeds the independent-row budget; roll back its
      // anchor as well as its funds before keeping the original source.
      if(error.sumTermCapacity && (previousTail.length||committedTail.length)){
       // A changed award can fold part of the old tail into a new
       // anchor. Retry that anchor with its own residual. Only final
       // rollback restores the published record and its original tail.
       r=rebased?previousRecord:committedRecord;fundingTail=rebased?previousTail:committedTail;
       n=committedCount;balance=rebased?previousBalance:committedBalance;
       cachedCurve=null;lastSettlement=null;
       if(error.capacityDiagnostic?.stage==='result'&&A.enabled()&&
          (yield* retryCapacity(row,demand,rebased?B.ZERO:committedSpent)))continue;
       if(previousPrefix && row===rows[0]){
        const queue=pending.slice();
        if(g.gt(0)&&A.compare(full,0)>0)queue.push(unpaid({full,gain:g,award:a}));
        state.meta.treasureProgressPending[key]=queue;state.meta.treasureProgressStatus[key]=blockedStatus();
        return B.ZERO;
       }
       r=committedRecord;fundingTail=committedTail;n=committedCount;balance=committedBalance;
       capacityBlocked=true;
       // Legacy/chunked sources must still pass through unpaid() so that
       // their resolved award and individual units survive the next retry.
       const intactHead=!verified&&!previousPrefix&&pending.length&&row===rows[0]&&pending.every(entry=>
        !entry.unitChunks&&Array.isArray(entry.units)&&typeof entry.gain==='string'&&typeof entry.award==='string');
       if(firstRetry||intactHead){
        // The first source still cannot post. Preserve every already checked
        // successor, and append only the newly validated income.
        deferred=pending.slice();nextProof=firstRetry?proof.slice():null;
        if(g.gt(0)&&A.compare(full,0)>0){
         const fresh=unpaid({full,gain:g,award:a});
         deferred.push(fresh);nextProof?.push(sourceSnapshot(fresh));
        }
        break;
       }
       deferred.push(unpaid(row));continue;
      }
      if(!error.capacity||error.code!=='amount-unresolved'||!(error.layer>=2))throw error;
      // A remote product can exceed the proof budget even when the input
      // itself is orderable. Settle an affordable source prefix and retain
      // the entire unpaid suffix in its original FIFO context.
      const prefix=down(A.words(row.full)),rest=A.subtract(row.full,prefix);
      r=previousRecord;fundingTail=previousTail;row.units=prefix;
      if(A.compare(rest,0)>0){
       deferred=P.Pending.append(deferred,rest,row.gain,row.award);
       prefixRecord=row.priorPrefix?{...row.priorPrefix,units:A.words(A.addWords(prefix,row.priorPrefix.units))}:
        {units:A.words(A.from(prefix)),count:String(n),balance:String(balance),gain:String(row.gain),record:storeTail(r,fundingTail)};
      }
     }
    }
    if(row.gain.lt(demand)){yield* postScalar(row,demand,row.gain.mul(row.units));continue;}
    // Integrate source units across a capped interval in reward-credit units.
    // Each consumed unit pays the requirement at that interval's count.
    const cap=cappedBatches(rule(state,key),n,row.gain,row.award),credits=balance.div(demand).add(row.units),m=B.min(credits.floor(),cap),next=n.add(row.award.mul(m));
    if(m.gt(0)&&next.eq(n)){yield* postScalar(row,demand,row.units.mul(demand));continue;}
    const rest=credits.sub(m).mul(B.min(row.gain,P.requirement(key,next,state))),curve=curveFor(row.award),total=C.paidCount(r,n).add(m),target=curve.cost(total).add(rest);
    yield* postScalar(row,demand,B.max(0,target.sub(r.funding)));
   }
   finishRun();
   const published=storeTail(r,fundingTail);
   if(prefixRecord)published.sourcePrefix=prefixRecord;
   if(declined&&!capacityBlocked&&!prefixRecord&&fundingTail.length===stored.fundingTail?.length)
    refusedArchive.add(published.funding);
   if(capacityBlocked)verifiedQueues.set(published.funding,nextProof||deferred.map(sourceSnapshot));
   function finish(){
    publish(state,key,published,n,balance);state.meta.treasureProgressPending[key]=deferred;state.meta.treasureProgressStatus[key]=capacityBlocked?blockedStatus():{state:'limited',code:'closed-form-batch',discardedCoordinate:String(discarded),discardedCount,unabsorbedSignificant};
    const gained=n.sub(start);if(gained.lt(0))throw Error('Closed treasure replay reduced published inventory');
    const products=W.Core.AmountProducts;
    const indexed=canCertify&&fundingTail.length>=(baseRule.immortal?64:256)&&products.isIndexedTail(published.fundingTail)&&
      composedTail===fundingTail&&lastSettlement?.nextCost&&products.preparedView(composedWords);
    const next=shortPrice?C.openingCost(lastSettlement):lastSettlement?.nextCost;
    const signed=!!next&&(shortOpening||shortPrice)&&!!fundingTail.length&&composedTail===fundingTail&&fundingTail.length<32&&
      composedWords?.length<=32&&fundingTail.every(w=>w.length<=512)&&composedWords.every(w=>w.length<=512);
    const plain=shortPrice&&r.context.type==='power'&&!fundingTail.length&&r.funding.layer===0&&r.acc.layer===0;
    const short=next&&(plain||(shortOpening||shortPrice)&&signed);
    const acquired=gained.gt(0);
    if(acquired){W.Core.Effects?.invalidate?.();P.rememberQualifications(state);}
    const continued=shortPrice&&short&&!cachedCurve?.withFunding&&!prefixRecord&&
     (r.context.type==='power'||r.context.type==='exponential')&&lastSettlement.count.eq(n);
    const stable=!acquired&&lastSettlement?.gained.eq(0)&&r.context.type==='exponential'&&
     (idleKeys.has(key)||coreImprints.has(key)&&fundingTail.length<32||indexed||shortOpening&&short);
    if(canCertify&&(continued||stable)&&settledFunds&&!pending.length&&!previousPrefix&&!deferred.length&&
            !capacityBlocked&&(fundingTail.length<=256||indexed)&&
            Object.values(r.context).every(v=>v===null||['string','number','boolean'].includes(typeof v))){
     const interval=indexed||short?{batches:coordinates(lastSettlement.batches),
      spent:coordinates(lastSettlement.spent),nextCost:coordinates(next)}:null;
     const stock=short&&state.meta.treasureStockResidual?.[key];
     const retainStock=Array.isArray(stock)&&stock.length<=32&&stock.every(w=>typeof w==='string'&&w.length<=512);
     if(short&&hasOwn(state.meta.treasureStockResidual,key)&&!retainStock)return gained;
     idleReceipts.set(published.funding,{key,openingOnly:!stable,pricing:stable?null:activePricing?.owner,version:published.version,paidBatches:published.paidBatches,policy:W.Core.Runtime.getMathPolicy(),gain:coordinates(g),award:coordinates(a),
      stockWords:retainStock?stock.slice():null,stockRows:retainStock?products.preparedView(stock):null,
      origin:r.n0,acc:r.acc,anchor:coordinates(r.n0),head:coordinates(r.funding),carry:coordinates(r.acc),spec:Object.entries(r.context),
      currentSpec:Object.entries(context(state,key,a)),count:coordinates(n),balance:coordinates(balance),
      stockLeaf:state.meta.treasures[key],balanceLeaf:state.meta.treasureProgress[key],residualLeaf:state.meta.treasureProgressResidual[key],
      interval,indexed:!!indexed,sumWords:short&&signed?composedWords.slice():null,
      tail:indexed?published.fundingTail:fundingTail.slice(),tailRows:products.preparedView(fundingTail),sumRows:products.preparedView(composedWords),
      effectiveHead:coordinates(settledFunds.funding),effectiveCarry:coordinates(settledFunds.acc)});
    }
    return gained;
   }
   return receipt?draftPosting(state,key,finish):finish();
 }
 const shengOwner=Symbol('whole Sheng grant');
 function write(state,key,words,isStock=false,owner=null){
  const A=W.Core.Amount,full=A.fromParts(0,words),main=A.project(full),stored=state.meta.treasureBatch[key],r=C.read(stored);
  if(isStock){
   if(A.compare(full,A.integerPart(full))!==0)throw Error('Noninteger closed stock');
   const old=B.BN(state.meta.treasures[key]),balance=B.BN(state.meta.treasureProgress[key]||0);
   if(!main.eq(old)){
    const tail=readFundingTail(stored);
    if(A.enabled()&&(tail.length||r.version===2)&&old.gt(r.n0)){
     const carry=carryForward(state,key,r,old,tail,r.context,main);
     publish(state,key,storeTail(carry.record,carry.tail),main,carry.record.funding);
    }else publish(state,key,storeTail(C.create({n0:main,context:r.context,funding:balance,acc:r.acc}),tail),main,balance);
   }
   // A whole Sheng grant at the very same published count changes only
   // the exact stock residual. Rebind that field of a verified opening.
   // The next posting still rechecks inventory, rule, funding and both
   // payment boundaries. No transfer through a reanchor or a challenge.
   const prior=owner===shengOwner&&activePricing&&main.eq(old)&&!state.activeChallenge&&
    !state.meta.infinity?.ringChallengeActive&&!state.meta.infinity?.daluoPath&&
    W.Core.Runtime.isProjection()&&W.Core.Runtime.getState()===state&&
    state.meta.treasureBatch[key]===stored&&idleReceipts.get(stored.funding);
   const retain=prior?.interval&&!prior.indexed&&prior.stockWords&&full.tail.length&&
    full.tail.length<=32&&full.tail.every(word=>typeof word==='string'&&word.length<=512)&&
    idleReceipt(state,key,restoreCoordinates(prior.gain),restoreCoordinates(prior.award),false,true,true);
   setStockResidual(state,key,full.tail);
   if(retain)return {funding:stored.funding,prior,receipt:{...prior,stockWords:full.tail.slice(),
    stockRows:W.Core.AmountProducts.preparedView(full.tail)}};
  }else{
   publish(state,key,storeTail(C.create({n0:state.meta.treasures[key],context:r.context,funding:main}),full.tail),state.meta.treasures[key],main);
  }
 }
 // The surrounding transaction owns all treasure maps. Reuse the integer
 // proof for identical immutable gains, but read each stock after prior awards.
 function shengTransaction(state,run){
  W.Core.Runtime.assertMutable();
  if(!enabled(state)||!W.Core.Amount?.enabled())throw Error('Closed Sheng unavailable');
  const retained=[];
  const result=L.transaction(state,()=>{
   const A=W.Core.Amount,deltas=new Map();
   let initialized=false,active=true;
   function award(key,whole){
    if(!active||!T.isTreasure(key)||!P.rules[key]?.immortal)throw Error('Invalid Sheng award');
    const input=A.from(whole);
    let delta=deltas.get(input);
    if(!delta){
     if(A.compare(input,A.integerPart(input))!==0)throw Error('Noninteger external treasure amount');
     delta=A.multiply(input,1);deltas.set(input,delta);
    }
    if(!initialized){ensure(state);initialized=true;}
    const next=A.add(T.quantity(state,key),delta);
    const receipt=write(state,key,A.wordView(next),true,shengOwner);
    if(receipt)retained.push(receipt);
    W.Core.Effects?.invalidate?.();P.rememberQualifications(state);
    A.project(delta);
   }
   try{return run(award);}finally{active=false;}
  });
  // Funding leaves may be shared with an earlier immutable snapshot.
  // A failed grant must not displace its receipt, even for a single slice.
  for(const {funding,prior,receipt} of retained)
   if(idleReceipts.get(funding)===prior)idleReceipts.set(funding,receipt);
  return result;
 }
 function external(state,key,amount,award,spend){
  W.Core.Runtime.assertMutable();if(!T.isTreasure(key))throw Error('Unknown treasure');
  const A=W.Core.Amount,input=A.from(amount);
  if(A.compare(input,A.integerPart(input))!==0)throw Error('Noninteger external treasure amount');
  const delta=A.multiply(input,award);
  return atomic(state,()=>{
   ensure(state);const old=T.quantity(state,key);
   if(spend&&(A.compare(delta,0)===0||A.compare(delta,old)>0))return false;
   const next=spend?A.subtract(old,delta):A.add(old,delta);
   write(state,key,A.words(next),true);W.Core.Effects?.invalidate?.();P.rememberQualifications(state);
   return spend?true:A.project(delta);
  });
 }
 function validatePrefix(state,key,stored,current){
  const prefix=stored.sourcePrefix;if(!prefix)return;
  const A=W.Core.Amount,original=C.read(prefix.record),units=A.fromParts(0,prefix.units),count=finite(prefix.count,'source prefix count');
  const anchor=C.restorePayment(original,count);
  finite(prefix.balance,'source prefix balance');
  if(!finite(prefix.gain,'source prefix gain').gt(0)||A.compare(units,0)<=0||!state.meta.treasureProgressPending?.[key]?.length||count.lt(anchor.n0)||count.gt(current)||!count.floor().eq(count))throw Error('Invalid closed treasure source prefix');
  const award=B.BN(anchor.context.award),paid=C.paidCount(anchor,count),curve=model(state,key,anchor.n0,award,anchor.context);
  const cost=curve.cost(paid);
  const tail=readFundingTail(prefix.record);
  if(!(A.enabled()?C.coversLedger(fundingWords(anchor,tail),curve,paid,cost):
     C.coversPublished(effective(anchor,tail),cost)))throw Error('Unpaid closed treasure source prefix');
  return anchor===original?prefix:{...prefix,record:{...prefix.record,...anchor}};
 }
 const pricedImprints=new Set(['emperorImprint','sourceStoneImprint','sacredBodyImprint','godBodyImprint']);
 // The old geometric curve ran the exponent through ln/exp. Its rounded
 // quotes cannot be reconstructed from the new integer decade coordinate.
 // Only import can grandfather a proven purchase. Live solves stay strict.
 function migrateImprint(state,key,stored,r,n,award,batches,tail,funds,cost,curve,covered){
  const rule=P.rules[key],m=state.meta;
  if(!pricedImprints.has(key)||
     !W.Core.Amount?.enabled()||stored.sourcePrefix||m.treasureProgressPending?.[key]?.length||
     m.treasureStockResidual?.[key]?.length||m.treasureProgressStatus?.[key]?.code==='closed-funding-capacity'||
     ![1,2].some(a=>award.eq(a))||!batches.gt(0)||!batches.floor().eq(batches)||
     !P.decadePrice(rule,n)||!P.decadePrice(rule,r.n0)||cost.layer!==1||
     !Number.isSafeInteger(cost.mag)||cost.mag<2**32)return null;
  const canonical=context(state,key,award);
  if(Object.keys(canonical).some(k=>canonical[k]!==r.context[k]))return null;
  const ratio=B.ONE.div(rule.q),first=B.BN(rule.base).mul(ratio.pow(r.n0));
  const legacy=C.geometric(first,ratio.ln().mul(award));
  const paid=legacy.cost(batches),next=legacy.cost(batches.add(1));
  // Check the adjacent quotes too: very high exponents can lose monotonicity.
  const previous=batches.sub(1),priorQuote=legacy.cost(previous);
  if(paid.eq(cost)||priorQuote.gt(paid)||!next.gt(paid)||C.compareFunds(funds,paid)<0)return null;
  const balance=B.max(0,r.funding.sub(paid));
  if(!balance.eq(m.treasureProgress[key]??0))return null;
  const purse=fundingWords(r,tail);
  if(L.compare(purse,[String(paid)])<0||L.compare(purse,[String(next)])>=0)return null;
  if(!priorQuote.lt(paid)){
   // Tied legacy quotes cannot prove the last award. Never migrate the
   // purchase. Give copy repair a hint only for an exactly funded prefix.
   if(covered||!priorQuote.eq(paid)||r.version!==1||!previous.gt(0)||
      m.treasureProgressResidual?.[key]?.length||
      ![n,r.n0,batches].every(v=>v.layer===0&&Number.isSafeInteger(v.toNumber())))return null;
   const priorCost=curve.cost(previous),after=n.sub(award);
   if(!priorCost.lt(cost)||!r.n0.add(previous.mul(award)).eq(after)||
      !B.max(0,r.funding.sub(priorCost)).eq(balance)||
      !C.coversLedger(purse,curve,previous,priorCost)||C.coversLedger(purse,curve,batches,cost))return null;
   throw Object.assign(Error('Closed treasure unpaid inventory'),{code:'closed-form-batch',
    imprintRollback:{key,before:String(n),after:String(after),count:String(award)}});
  }
  const remaining=L.subtract(purse,[String(paid)]);
  const anchor=C.create({n0:n,context:canonical,funding:balance});
  const residual=L.subtract(remaining,[String(balance)]);
  if(L.compare(fundingWords(anchor,residual),remaining)!==0)return null;
  return storeTail(anchor,residual);
 }
 // The schema-77 reader (through 0.3.3.12) charged this particular
 // coordinate on reload. It was not a search for the largest affordable
 // count. Preserve the entire purse and the curve, then validate the debit
 // exactly as for a stored receipt below, before publishing any replacement.
 function tryLegacyTreasureReceipt(state,key,stored,r,n,award){
  const meta=state.meta;
  if(r.version!==1||n.layer!==1||r.context.type!=='exponential'||!key.endsWith('Imprint')||
     !stored.fundingTail?.length||stored.sourcePrefix||meta.treasureProgressPending?.[key]?.length||
     meta.treasureStockResidual?.[key]?.length||meta.treasureProgressResidualTail?.[key]?.length||
     meta.treasureProgressStatus?.[key]?.code==='closed-funding-capacity'||
     meta.challenges?.activeChallenge||meta.challenges?.returnPoint||
     !(award.eq(1)||award.eq(2))||!award.eq(T.getTreasureAwardMultiplier(state,key)))return null;
  const expected=context(state,key,award);
  if(Object.keys(r.context).length!==Object.keys(expected).length||
     Object.keys(expected).some(k=>expected[k]!==r.context[k]))return null;
  const m=n.sub(r.n0).div(award).ceil();
  if(m.layer!==1||!m.gt(0)||!r.n0.add(award.mul(m)).floor().eq(n))return null;
  const receipt=C.recordPayment(r,{count:n,batches:m});
  // The old and new unspent calculations must quote exactly the same
  // Decimal coordinate, not just the same projected inventory or price.
  return receipt.version===2&&sameCoordinates(C.paidCount(receipt,n),coordinates(m))?receipt:null;
 }
 // Bound each independent proof to one raw and one indexed purse per key.
 // Only cache a successful numeric check. Read ownership, validate
 // receipts and count, and test the current challenge on every pass.
 const writerProofs=new WeakMap();
 // This guards the already-paid batch only. Never post, normalize or grant
 // pending units in a writer. Keep only an exact bounded string for plain
 // ordered rows. Chunked queues and partially funded prefixes use the full path.
 function writerQueue(rows){
  if(rows==null)return '';
  if(!Array.isArray(rows)||rows.length>8192)return null;
  if(!rows.length)return '';
  let size=0;
  for(const row of rows){
   if(!row||typeof row.gain!=='string'||typeof row.award!=='string'||
      !Array.isArray(row.units)||!row.units.length||Object.keys(row).length!==3)return null;
   size+=row.gain.length+row.award.length;
   for(const word of row.units)if(typeof word!=='string'||(size+=word.length+3)>1048576)return null;
  }
  const text=JSON.stringify(rows);
  return text.length<=1048576?text:null;
 }
 function writerProof(writer,state,key,stored,r,n,batches,kind){
  const products=W.Core.AmountProducts,tail=stored.fundingTail,m=state.meta;
  if(!writer||typeof writer!=='object'||!Array.isArray(tail)||tail.length<64||tail.length>4096||
     !W.Core.Amount.enabled()||W.Core.CertifiedRankMath.hasMemoScope()||stored.sourcePrefix||
     !B.isFiniteBN(n)||!B.isFiniteBN(batches)||
     m.challenges?.returnPoint||state.activeChallenge||
     r.context.key!==key||Object.values(r.context).some(v=>v!==null&&typeof v!=='string'&&
      typeof v!=='boolean'&&!Number.isFinite(v)))return null;
  // Prepared aliases can print like raw words. Only privately retained,
  // immutable views may match by identity. Never mix them with wire data.
  const prepared=products.isPrepared(tail);
  if(prepared&&!(products.isOwnedFundingWords(tail)||products.isIndexedTail(tail)))return null;
  const input=prepared?tail:products.inputKey(tail);
  if(input===null)return null;
  const signature=JSON.stringify([m.closedBatchModel,r.version,r.paidBatches,r.context,
   ...[n,r.n0,r.funding,r.acc,batches].map(coordinates)]);
  if(signature.length>4096)return null;
  const queue=writerQueue(m.treasureProgressPending?.[key]);
  if(queue===null)return null;
  let cache=writerProofs.get(writer);
  if(!cache){cache=new Map();writerProofs.set(writer,cache);}
  const slot=kind+'|'+key+(prepared?'|indexed':'|raw'),prior=cache.get(slot);
  return {hit:prior?.input===input&&prior.signature===signature&&prior.queue===queue,
   remember:()=>cache.set(slot,{input,signature,queue})};
 }
 // Legacy files sometimes publish the next representable inventory above
 // a paid receipt. Reconcile only a private load, never a live purchase.
 function reconcilePaidStock(state){
  const meta=state.meta;
  if(meta.closedBatchModel!==2)return;
  return W.Core.State.normalizationTask('treasure-paid-stock',[state],function*(){
   const replacements=[];
   for(const key of T.keys){
    const stored=meta.treasureBatch?.[key];
    if(stored?.version!==2||stored.context?.type!=='exponential'||stored.context.key!==key||
       stored.sourcePrefix||meta.treasureStockResidual?.[key]?.length||meta.treasureProgressPending?.[key]?.length)continue;
    const n=B.BN(meta.treasures[key]);
    if(n.layer!==1||n.sign!==1)continue;
    const r=C.read(stored),{batches,count}=C.paidProjection(r);
    if(count.eq(n)||count.layer!==1||batches.layer!==1||!count.gt(r.n0)||!count.lt(n))continue;
    const award=B.BN(r.context.award);
    if(!award.eq(1)&&!award.eq(2))continue;
    const bits=new DataView(new ArrayBuffer(8));
    function next(v){
     bits.setFloat64(0,v.mag);
     bits.setBigUint64(0,bits.getBigUint64(0)+1n);
     return B.Decimal.fromComponents(1,1,bits.getFloat64(0));
    }
    const higher=next(batches);
    if(!next(count).eq(n)||!r.n0.add(award.mul(higher)).floor().eq(n)||
       !n.sub(r.n0).div(award).ceil().eq(higher))continue;
    // Prove that even the full signed purse cannot buy the displayed
    // neighbour. A tie, underfunding, or an ambiguous price still fails.
    const tail=yield* loadFundingTail(stored);
    const words=yield ()=>fundingWords(r,tail);
    const curve=yield ()=>model(state,key,r.n0,award,r.context);
    const paid=yield ()=>curve.cost(batches),upper=yield ()=>curve.cost(higher);
    if(!upper.gt(paid)||!(yield ()=>C.coversLedger(words,curve,batches,paid))||
       (yield ()=>C.coversLedger(words,curve,higher,upper)))continue;
    replacements.push([key,count]);
   }
   for(const [key,count] of replacements)meta.treasures[key]=count;
   return replacements.length;
  });
 }
 // Both the migration and the final domain check discard the progress
 // result. Reuse success only, never a mutable remainder or a spending right.
 function validateProgress(state,key,writer){
  const stored=state.meta.treasureBatch?.[key];
  let proof=null;
  if(writer&&enabled(state)&&stored?.fundingTail?.length>=64){
   const r=C.read(stored),n=B.BN(state.meta.treasures[key]);
   proof=writerProof(writer,state,key,stored,r,n,C.paidCount(r,n),'progress');
   if(proof?.hit)return;
  }
  W.Meta.TreasureLedger.progress(state,key,true);
  proof?.remember();
 }
 function* validateSteps(state,legacyPricing,legacyReceipt,writer){
  const replacements=[];
  for(const key of T.keys){
   const stored=state.meta.treasureBatch?.[key];if(!stored)continue;
   const r=C.read(stored),n=B.BN(state.meta.treasures[key]),award=B.BN(r.context.award);
   if(n.lt(r.n0)||!n.floor().eq(n)||!award.gt(0)||state.meta.treasureProgressFinite?.[key])
    throw Error('Invalid closed treasure ownership');
   if(state.meta.treasureStockResidual?.[key]?.length)yield ()=>T.quantity(state,key);
   const sourcePrefix=stored.sourcePrefix?yield ()=>validatePrefix(state,key,stored,n):undefined;
   let restored;
   try{restored=C.restorePayment(r,n);}
   catch(error){
    if(!legacyReceipt||error.reason!=='legacy-batch-tie')throw error;
    restored=tryLegacyTreasureReceipt(state,key,stored,r,n,award);
    if(!restored)throw error;
   }
   const batches=restored.version===2?C.paidCount(restored,n):n.sub(r.n0).div(award);
   const imprint=pricedImprints.has(key);
   // Historical queues can carry independent grants. Only a nonempty
   // prefix on an integer decade curve uses the 1-or-2 purchase contract.
   if(imprint&&n.gt(r.n0)&&P.decadePrice(P.rules[key],n)&&
      ((!award.eq(1)&&!award.eq(2))||!batches.eq(batches.floor())))
    throw Error('Invalid closed treasure ownership or multiplier: unpaid inventory');
   const proof=!legacyPricing&&!legacyReceipt&&restored===r&&writerProof(writer,state,key,stored,r,n,batches,'paid');
   if(proof?.hit)continue;
   const curve=yield ()=>model(state,key,r.n0,award,r.context);
   const cost=yield ()=>curve.cost(batches.ceil());
   const tail=yield ()=>readFundingTail(stored);
   const funds=yield ()=>effective(r,tail);
   // Historical two-coordinate batches can own a negative binary carry.
   // Retain that debt only at the paid head, never for a signed archive.
   const historicalDebt=!tail.length&&r.acc.sign<0&&r.funding.eq(cost)&&cost.layer>0;
   const covered=!historicalDebt&&(tail.length||r.context.type==='exponential')&&W.Core.Amount?.enabled()?
    yield ()=>C.coversLedger(fundingWords(r,tail),curve,batches.ceil(),cost):
    C.coversPublished(funds,cost);
   // An older, higher charge also passes today's funding check. Its old
   // balance distinguishes a settled prefix from a genuinely cheaper one.
   // An ambiguous or already-current purse must never get a second credit.
   if(legacyPricing&&imprint&&(!covered||
      !B.max(0,r.funding.sub(cost)).eq(state.meta.treasureProgress[key]??0))){
    const replacement=yield ()=>migrateImprint(state,key,stored,r,n,award,batches,tail,funds,cost,curve,covered);
    if(replacement){replacements.push([key,replacement]);continue;}
   }
   if(!covered)throw Object.assign(Error('Closed treasure unpaid inventory'),{code:'closed-form-batch'});
   if(proof)proof.remember();
   if(restored!==r||sourcePrefix!==stored.sourcePrefix)replacements.push([key,{...stored,...restored,...(sourcePrefix?{sourcePrefix}:{})}]);
  }
  for(const [key,record]of replacements)state.meta.treasureBatch[key]=record;
 }
 function validate(state,legacyPricing=false,legacyReceipt=false,writer=null){
  return W.Core.State.normalizationTask('closed-treasure-validation',[state,legacyPricing,legacyReceipt,writer],()=>validateSteps(state,legacyPricing,legacyReceipt,writer));
 }
 W.Meta.ClosedTreasures=Object.freeze({enabled,model,advance,createOnlinePricingScope,createImprintCandidate,precisionDiagnostics:()=>({...precisionRecovery}),willRecord,installWill,recoverWill,longPosting,createPosting,progressWords,validateProgress,reconcilePaidStock,hasProgress,organizeArchives,ensure,adopt,down,external,write,validate,checkedBlockedQueue,sealRestoredQueues,isRestoredInput,isRestoredQueue:rows=>restoredQueues.has(rows),ownsRecovery:key=>coreImprints.has(key),recoveryNeeded,recoverySteps,shengTransaction});
}(window.WIS));
