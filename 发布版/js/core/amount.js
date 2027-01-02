(function defineAmount(WIS) {
  'use strict';
  // Confirmed represented quantities, not an unbounded real-number evaluator.
  // This module is not assembled until every economic consumer is admitted.
  const B=WIS.Core.BigNum,L=WIS.Core.AmountLedger,R=WIS.Core.Rank;
  if(!B||!L||!R)throw Object.assign(Error('Amount requires BigNum, AmountLedger and Rank'),{code:'amount-dependency'});
  const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  // Match the product ledger's private branding. The constant feature
  // probes are optional: old WebViews and CSP use a WeakSet for identity.
  function ownerIdentity(compile){
    try{
      const has=compile();
      return {has:v=>v!==null&&typeof v==='object'&&has(v)};
    }catch(error){
      if(!(error instanceof SyntaxError||error instanceof EvalError))throw error;
      const owners=new WeakSet();
      return {has:v=>owners.has(v),owners};
    }
  }
  // Compact exact decimal path. Only positive canonical scalars enter it.
  // BigInt is capped at 32 decimal digits, the exponent at signed int32.
  // Keep the coefficient spelling (including trailing zeros) for old saves.
  const limit=10n**32n;
  // Keep derived data on the quantity that owns it. A step creates hundreds
  // of short-lived balances. A module-wide map for each derived field would
  // make the collector revisit those associations long after the step ends.
  // The base returns our own plain record, preserving its prototype and wire keys.
  // Keep plain enumerable wire fields while sharing both lazy accessors.
  // Only the node retains its projection. Large memo keys are not needed
  // for projectionTable (which accepts at most 1024 characters).
  const mainField={enumerable:true,get(){return AmountNode.parts(this).main;}};
  const tailFieldDescriptor={enumerable:true,get(){return AmountNode.parts(this).tail;}};
  class AmountNode extends class {constructor(record){return record;}} {
    static identity=ownerIdentity(()=>eval("value => #words in value"));
    #words;#scalar;#key;#head;#mode;#parts;#boundTail;#remote;
    // The complete immutable ledger owns this proof, including a failed
    // separation. A different signed remainder gets a different owner.
    static remote(value){
      if(value.#remote===undefined)value.#remote=WIS.Core.AmountProducts.remoteTower(AmountNode.words(value));
      return value.#remote;
    }
    constructor(words,key,mode,scalar){
      super({kind:'wis-amount',version:1});
      Object.defineProperty(this,'main',mainField);
      Object.defineProperty(this,'tail',tailFieldDescriptor);
      this.#mode=mode;
      this.#words=words;
      this.#scalar=scalar;
      if(key!=null&&key.length<=4096)this.#key=key;
      AmountNode.identity.owners?.add(this);
      Object.freeze(this);
    }
    static parts(value){
      if(!value.#parts){
        const words=AmountNode.words(value);
        // Projection of a lazy product is also a canonical lookup point.
        // Respect any prepared row already registered under this spelling.
        value.#parts=value.#mode==='scalar'&&(!enabled()||WIS.Core.CertifiedRankMath.hasMemoScope())?
          (enabled()?decimalNode(value.#scalar.c,value.#scalar.e,words):make(words)):
          projectNode(value,words,AmountNode.key(value),value.#mode);
      }
      return value.#parts;
    }
    static words(value){
      if(!value.#words){
        const {c,e}=value.#scalar;
        value.#words=Object.freeze([String(c)+'e'+e]);
      }
      return value.#words;
    }
    static available(value){return value.#scalar;}
    static scalar(value){
      if(value.#scalar===undefined)value.#scalar=decimalSlot(value.#words);
      return value.#scalar;
    }
    static key(value){
      // A lazy decimal amount owns just one unescaped integer/exponent
      // word. Both proof owners can use the same immutable spelling.
      if(value.#key===undefined&&value.#mode==='scalar')value.#key='["'+AmountNode.words(value)[0]+'"]';
      return value.#key;
    }
    static head(value){return value.#head;}
    static setHead(value,head){value.#head=head;}
    static boundTail(value,head){
      if(!value.#boundTail){
        const words=WIS.Core.AmountProducts.copyPrepared(value.tail);
        value.#boundTail=new FieldTail(words,{main:value.main,value,
          head:{sign:head.sign,layer:head.layer,mag:head.mag}});
      }
      return value.#boundTail;
    }
  }
  const known=AmountNode.identity;
  // Stock, total and peak may point to the same immutable quantity. Share
  // only that exact tail. No caller-owned Decimal is retained on the node.
  class FieldTail extends class {constructor(array){return array;}} {
    static identity=ownerIdentity(()=>eval("value => #pair in value"));
    #pair;
    constructor(array,pair){
      super(array);this.#pair=pair;
      FieldTail.identity.owners?.add(this);
      Object.freeze(this);
    }
    static get(tail){return FieldTail.identity.has(tail)?tail.#pair:undefined;}
  }
  function decimalSlot(words){
    if(words.length!==1||words[0].length>44||WIS.Core.AmountProducts.isPrepared(words))return null;
    const m=/^([1-9][0-9]{0,31})e(-?[0-9]{1,10})$/.exec(words[0]);
    if(!m)return null;
    const e=Number(m[2]);
    if((e|0)!==e)return null;
    return {c:BigInt(m[1]),e,width:words[0].length};
  }
  const scalarSlot=AmountNode.scalar;
  function decimalProduct(left,right){
    if(!left||!right||left.width+right.width>60)return null;
    const e=left.e+right.e;
    if((e|0)!==e)return null;
    const c=left.c*right.c;
    // Wider products used to serialize through scaleDecimal and then
    // parse the identical positive word. Preserve that canonical lookup
    // (unlike the small lazy result) and every trailing coefficient zero.
    if(c>=limit)return wideCarry&&enabled()&&!B.coordinateArithmetic.active()?decimalNode(c,e):null;
    // A chain of exact products stays numeric until a ledger, projection
    // or serialization needs words. No intermediate rounding is permitted.
    return new AmountNode(null,null,'scalar',{c,e,width:44});
  }
  // A pair of ordinary positive scalar nodes needs no signed-word round
  // trip. Match shortDecimalSum's exact finer exponent, including every
  // trailing zero. Never expand a large gap or bypass a prepared alias.
  const shifts=Array.from({length:161},(_,i)=>10n**BigInt(i));
  // Same registration as makeInWork, in both insertion orders. A prepared
  // product can print the exact same decimal spelling as an ordinary sum.
  // Keep the original normalized width for subsequent bounded products.
  function decimalNode(c,e,words=null){
    const word=words?words[0]:String(c)+'e'+e,key=word;
    const memo=WIS.Core.CertifiedRankMath.hasMemoScope()?WIS.Core.AmountProducts.workMemo('amount-canonical-nodes'):null;
    const prior=memo?.get(key);
    if(prior)return prior;
    const result=new AmountNode(words??Object.freeze([word]),key,'ordinary',c<limit?{c,e,width:word.length}:null);
    memo?.set(key,result,key.length+4);
    return result;
  }
  // The whole incoming value and the rounded balance may each have a
  // wider coefficient than an ordinary wallet. Preserve the finer scale
  // of two single signed words exactly, including trailing zeros. Keep
  // the 32-digit scalar contract for subsequent comparisons and products.
  // Wide carries are private to a real exact settlement slice. Keep the
  // ordinary signed-word path in previews and unowned projection scopes.
  let wideCarry=false;
  function carryOperand(amount){
    const words=AmountNode.words(amount);
    if(words.length!==1)return null;
    const word=words[0];
    if(word.length<=32||word.length>160||word[0]<'1'||word[0]>'9'||
       !/^[1-9]\d*e-?\d{1,10}$/.test(word)||WIS.Core.AmountProducts.isPrepared(words))return null;
    const at=word.indexOf('e'),e=Number(word.slice(at+1));
    return (e|0)===e?{c:BigInt(word.slice(0,at)),e}:null;
  }
  function decimalChange(a,b,subtract){
    const left=scalarSlot(a)||(wideCarry&&carryOperand(a));
    if(!left)return null;
    const right=scalarSlot(b)||(wideCarry&&carryOperand(b));
    if(!right)return null;
    const gap=left.e-right.e;
    if(wideCarry?gap< -160||gap>160:gap<=-32||gap>=32)return null;
    const x=gap>0?left.c*shifts[gap]:left.c;
    const y=gap<0?right.c*shifts[-gap]:right.c;
    const c=subtract?x-y:x+y;
    if(c<=0n||!wideCarry&&c>=limit)return null;
    return decimalNode(c,Math.min(left.e,right.e));
  }
  // The ledger parses these same significand digits after a decimal-point
  // shift. Preserve that shift on overflow and underflow, where the layer
  // coordinate must be calculated from a mantissa in [1,10).
  // Subtract the printed head as integers, never as a binary64 balance.
  function scalarProjection(value,word){
    // For words up to 84 characters the normalized scientific spelling
    // also fits decodeDecimal's 96-character exact parser. Wider inputs
    // and prepared aliases retain the ordinary ledger projection.
    const left=scalarSlot(value)||(wideCarry&&carryOperand(value));
    if(!left)return null;
    const n=parseFloat(word);
    let head;
    if(n>=1/9e15&&n<9e15)head=B.Decimal.fromComponents_noNormalize(1,0,n);
    else if(Number.isFinite(n)&&n>1e-307)head=B.Decimal.fromComponents_noNormalize(1,1,Math.log10(n));
    else{
      const digits=word.indexOf('e');
      const mantissa=digits===1?Number(word[0]):parseFloat(word[0]+'.'+word.slice(1,digits));
      head=B.Decimal.fromComponents(1,1,(left.e+digits-1)+Math.log10(mantissa));
    }
    const main=String(head);
    if(!/^[0-9]+(?:\.[0-9]+)?(?:e[+-]?\d{1,12})?$/.test(main))return null;
    const exponent=main.indexOf('e'),body=exponent<0?main:main.slice(0,exponent);
    const point=body.indexOf('.');
    const right=BigInt(point<0?body:body.slice(0,point)+body.slice(point+1));
    const scale=(exponent<0?0:Number(main.slice(exponent+1)))-(point<0?0:body.length-point-1);
    const gap=left.e-scale;
    if(wideCarry?gap< -160||gap>160:gap<=-32||gap>=32)return null;
    const c=gap<0?left.c-right*shifts[-gap]:left.c*shifts[gap]-right;
    const tail=c?projectionTail([String(c)+'e'+Math.min(left.e,scale)]):[];
    // Both layers can print a rounded mantissa. As on the general path,
    // project() decodes that exact text before returning a mutable copy.
    return Object.freeze({main,tail:Object.freeze(tail),head:null});
  }
  let zeroAmount=null,oneAmount=null;
  const fail=(message,code='amount-invalid')=>{throw Object.assign(Error(message),{code});};
  // Bounded, immutable literal parser data only. Quantities, balances and
  // candidate results never enter this cache; the native parser is unchanged.
  // A bounded FIFO for immutable scalar parses. Hits must not churn the
  // insertion order (or make the next eviction scan deleted Map slots).
  const scalarTokens=new Map(),scalarOrder=new Array(WIS.Core.smallNumericCaches?1024:4096);
  let scalarTokenCharacters=0,scalarFirst=0;
  function numericScalar(text){
    const hit=scalarTokens.get(text);if(hit)return hit.value;
    if(!B.isNumericText(text))return null;const parsed=L.parseScalar(text)||L.project(text);if(!B.isFiniteBN(parsed))return null;
    const value=Object.freeze(B.Decimal.fromComponents_noNormalize(parsed.sign,parsed.layer,parsed.mag)),characters=text.length+48;
    if(characters<=8192){
      while(scalarTokens.size>=scalarOrder.length||scalarTokenCharacters+characters>2097152){
        const key=scalarOrder[scalarFirst];
        scalarOrder[scalarFirst]=undefined;
        scalarFirst=(scalarFirst+1)%scalarOrder.length;
        scalarTokenCharacters-=scalarTokens.get(key).characters;
        scalarTokens.delete(key);
      }
      scalarOrder[(scalarFirst+scalarTokens.size)%scalarOrder.length]=text;
      scalarTokens.set(text,{value,characters});
      scalarTokenCharacters+=characters;
    }
    return value;
  }
  // Pure literal text only; no quantity or candidate result is retained.
  // Decimal components are mutable, and custom conversion remains dynamic.
  let decimalLiterals=new WeakMap();
  const decimalPrototype=B.Decimal.prototype,decimalToString=decimalPrototype.toString;
  function decimalLiteral(value){
    // In a private online slice most mutable heads are short-lived.
    // Read them live instead of allocating descriptor records. Frozen
    // constants and callers outside the slice retain literal reuse.
    if(projections&&!Object.isFrozen(value))return String(value);
    // Only a frozen, already verified data-property owner can bypass
    // the descriptor checks. Prototype conversion can still change.
    const prior=decimalLiterals.get(value);
    if(prior?.fixed&&decimalPrototype.toString===decimalToString&&value[Symbol.toPrimitive]===undefined)return prior.text;
    const sign=Object.getOwnPropertyDescriptor(value,'sign'),layer=Object.getOwnPropertyDescriptor(value,'layer'),mag=Object.getOwnPropertyDescriptor(value,'mag');
    const standard=Object.getPrototypeOf(value)===decimalPrototype&&decimalPrototype.toString===decimalToString&&!own(value,'toString')&&value[Symbol.toPrimitive]===undefined&&sign&&'value'in sign&&layer&&'value'in layer&&mag&&'value'in mag;
    const previous=standard?prior:null;
    if(previous&&Object.is(previous.sign,sign.value)&&Object.is(previous.layer,layer.value)&&Object.is(previous.mag,mag.value))return previous.text;
    const source=value;value=String(value);
    if(standard)decimalLiterals.set(source,{sign:sign.value,layer:layer.value,mag:mag.value,text:value,fixed:Object.isFrozen(source)});
    return value;
  }
  function atom(value){
    if(B.isDecimal(value))value=decimalLiteral(value);
    else if(typeof value==='number'){if(!Number.isFinite(value))fail('quantity must be finite');value=String(value);}
    // Only a validated repetition-free literal enters scalarTokens.
    if(typeof value==='string'&&scalarTokens.has(value)&&value.trim()===value)return value;
    if(L.isProduct?.(value)){L.validate(value);return value;}
    if(L.isRatio?.(value)){L.validate(value);return value;}
    if(typeof value!=='string'||!value.trim()||value.length>8192)fail('quantity atom invalid');
    const text=value.trim();
    if(!text.includes('*')){
      if(!numericScalar(text))fail('quantity atom invalid');
      return text;
    }
    const match=/^(.*?)(?:\*([1-9]\d*))?$/.exec(text),body=match[1];
    if(match[2]&&match[2].length>2048)fail('quantity repetition exceeds capacity','amount-unresolved');
    if(!numericScalar(body))fail('quantity atom invalid');
    return text;
  }
  const ordinaryArchiveCounts=new WeakMap();
  function validateArchiveLeaves(text){
    const memo=WIS.Core.AmountProducts.workMemo('amount-verified-archive-leaves');
    let count=0;
    for(const word of text){
      const archive=/^-?@sum:/.test(word);
      const ordinary=!word.includes('@product:')&&!word.includes('@ratio:');
      // Ordinary top-level atoms were just validated. A stored leaf count was
      // obtained by fully decoding this exact signed archive in the same work.
      const children=ordinary&&archive?L.archiveChildren(word):null;
      const known=ordinary?(archive?(ordinaryArchiveCounts.get(children)??memo?.get(word)):1):undefined;
      if(known!==undefined){
        count+=known;
        if(count>65536)fail('quantity leaves exceed capacity','amount-unresolved');
        continue;
      }
      const start=count;
      for(const leaf of L.expand([word])){
        if(++count>65536)fail('quantity leaves exceed capacity','amount-unresolved');
        atom(leaf);
      }
      if(children)ordinaryArchiveCounts.set(children,count-start);
      if(archive&&ordinary&&memo)memo.set(word,count-start);
    }
  }
  // settlementTowerSum returns a fully ordered signed sum. Remember its
  // provenance only for our own frozen output, never caller-owned words.
  const orderedTowers=new WeakSet();
  // A settlementTowerSum has already grouped equal atoms. With a
  // positive leader m >= 30, even the closest distinct exponent (gap
  // >= 1e-17) is separated by >1e13 in log10. The one possible decimal
  // has order below 1e12+512. Neither it nor 32 signed counts of up to
  // 256 digits can cancel the leading group. Its log10 is therefore
  // within 260 of 10^m. The words themselves remain the exact balance.
  function orderedTowerAnchor(words){
    if(!orderedTowers.has(words)||!words[0].startsWith('ee'))return null;
    const end=words[0].indexOf('*');
    const m=Number(words[0].slice(2,end<0?undefined:end));
    return m>=30?m:null;
  }
  // These predicates have no quantity or candidate state. Keep them
  // independent of the short-lived arrays they inspect.
  const beginsTower=v=>typeof v==='string'&&(v.startsWith('ee')||v.startsWith('-ee'));
  const positiveWord=w=>/^[1-9]\d*e-?\d+$/.test(w);
  const decimalWord=w=>/^-?[1-9]\d*e-?\d{1,12}$/.test(w);
  const signedTower=w=>w[0]==='-'&&w.includes('ee');
  function normalized(values,knownKey){
    if(!Array.isArray(values)||values.length>4096)fail('quantity words exceed capacity','amount-unresolved');
    const prepared=WIS.Core.AmountProducts.preparedView(values);if(prepared)return prepared;
    // Tiny plain operands are completely validated by the bounded grammar.
    // Use the same carry as SignedLedger, without a second Decimal parse.
    if(knownKey===undefined&&values.length<=2&&enabled()){
      const short=L.shortDecimalSum(values);
      if(short)return Object.freeze(short);
    }
    if(values.length<=32&&enabled()&&values.some(beginsTower)){
      const short=L.settlementTowerSum(values);
      if(short){
        if(short.length>1)orderedTowers.add(short);
        return Object.freeze(short);
      }
    }
    const key=knownKey===undefined?WIS.Core.AmountProducts.inputKey(values):knownKey,memo=key===null?null:WIS.Core.AmountProducts.workMemo('amount-normalized-words');
    const prior=memo?.get(key);if(prior)return prior;
    let paged=false;const text=values.map(v=>{if(typeof v==='string'&&/^-?@sum:/.test(v)){paged=true;if(v.length>1048576)fail('quantity page exceeds capacity','amount-unresolved');return v;}return atom(v);});
    if(paged)validateArchiveLeaves(text);
    const normalized=L.normalizeView(text),result=WIS.Core.AmountProducts.preparedView(normalized)||Object.freeze(normalized);if(memo)memo.set(key,result);return result;
  }
  function make(values,knownKey){
    const C=WIS.Core.CertifiedRankMath;
    return C.hasMemoScope()?makeInWork(values,knownKey):C.withWork(()=>makeInWork(values,knownKey));
  }
  // A Decimal remainder can arrive through either the ordinary sum or a
  // product coefficient. Store the same decimal spelling at both exits.
  function projectionTail(words) {
    let changed = null;
    for (let i=0;i<words.length;i++) {
      const text=words[i], separator=text.indexOf('e');
      if(separator<1 || text[separator-1]!=='0')continue;
      if(!/^-?[1-9]\d*e-?\d+$/.test(text))continue;
      let end=separator;
      while(text.charCodeAt(end-1)===48)end--;
      const exponent=String(BigInt(text.slice(separator+1))+BigInt(separator-end));
      if(exponent.length>4096)continue;
      if(!changed)changed=words.slice();
      changed[i]=text.slice(0,end)+'e'+exponent;
    }
    return changed||words;
  }
  // Ordinary wallet remainders and pending credits share a decimal
  // spelling. Shift only exact coefficient zeros, never round a word.
  function copyDecimalWords(words) {
    const result=projectionTail(words);
    return result===words?Array.from(words):result;
  }
  // Recompose a large signed tower correction by editing just the head's
  // factor group. First certify cold decoding of every immutable tail block.
  // Hidden aliases, capacity limits and ambiguous carries keep the full check.
  function exactTowerSplit(words,text,tail){
    const P=WIS.Core.AmountProducts;
    if(enabled()&&tail.length<=8&&projections&&P.exactTowerCorrection(words,text,tail)){
      // A canonical-node alias also belongs to this owner. Resolve it
      // using the normal node lookup, preserving any mismatch detection.
      return P.samePreparedSum(AmountNode.words(make(words)),words);
    }
    if(!enabled()||tail.length<64||tail.length>4094||!P.isPrepared(words)||!P.isPrepared(tail))return false;
    const stable=P.retainFundingTail(tail);
    if(!stable||!P.inputKey(stable)||P.inputKey(stable).length+text.length+3>1048576)return false;
    try{return P.samePreparedSum(P.sumView([text],stable),words);}
    catch(error){
      if((L.LedgerError&&error instanceof L.LedgerError)||['amount-invalid','amount-unresolved','rank-cost-unresolved'].includes(error.code))return false;
      throw error;
    }
  }
  // Projection slots hold only completed frozen parts of short decimal
  // or tower sums. Keys include all signed words, never the displayed head.
  // The separate scalar table below owns no live state or work handles.
  let projections=null,operandPairs=null;
  // One completed sum and comparison per left operand, discarded on
  // yield, interruption or nested scope exit. Both keys are immutable
  // canonical amounts, including any signed tails and prepared rows.
  function operandPair(a,b){
    if(!operandPairs||!enabled()||B.coordinateArithmetic.active())return null;
    const runtime=WIS.Core.Runtime;
    if(!runtime.isProjection()||runtime.getMathPolicy()!==runtime.MathPolicy.ONLINE_EXACT)return null;
    let pair=operandPairs.get(a);
    if(!pair||pair.right!==b){
      pair={right:b,sum:undefined,order:undefined};
      operandPairs.set(a,pair);
    }
    return pair;
  }
  function createProjectionScope({offline=false}={}){
    const slots=new Map(),order=new Array(512);
    const withSlots=WIS.Core.AmountProducts.createSettlementSlots();
    // Validated scalar text only. The node owns frozen words and its
    // independent projection, never a rank session or a candidate state.
    const atoms=new Map(),atomOrder=new Array(1024);
    let atomCursor=0;
    let cursor=0,hits=0,writes=0;
    const table={
      offline,
      atom(text){
        let result=atoms.get(text);
        if(result)return result;
        // The caller already validated this literal. Integral tower
        // coordinates can turn into decimal words, so only bypass
        // grouping for canonical nonintegral, uncounted atoms.
        const direct=text.startsWith('ee')&&/^ee-?[2-9]\d\.\d{1,17}$/.test(text)&&
          String(Number(text.slice(2)))===text.slice(2);
        result=direct?WIS.Core.CertifiedRankMath.withWork(()=>makeInWork(Object.freeze([text]),undefined,true)):make([text]);
        const words=AmountNode.words(result);
        if(words.length===1&&words[0].length<=64&&!WIS.Core.AmountProducts.isPrepared(words)){
          if(atoms.size===atomOrder.length)atoms.delete(atomOrder[atomCursor]);
          atoms.set(text,result);atomOrder[atomCursor]=text;
          atomCursor=(atomCursor+1)%atomOrder.length;
        }
        return result;
      },
      read(key){const parts=slots.get(key);if(parts)hits++;return parts;},
      write(key,parts){
        if(slots.has(key))return;
        if(slots.size===order.length)slots.delete(order[cursor]);
        order[cursor]=key;cursor=(cursor+1)%order.length;
        slots.set(key,parts);writes++;
      }
    };
    return Object.freeze({
      run(fn){
        const previous=projections,outerPairs=operandPairs,outerLiterals=decimalLiterals;
        const previousCarry=wideCarry,runtime=WIS.Core.Runtime;
        wideCarry=!!WIS.Core.RankBudget?.Budget.activeSession()&&runtime.isProjection()&&
          runtime.getMathPolicy()===runtime.MathPolicy.ONLINE_EXACT&&!B.coordinateArithmetic.active();
        // Mutable Decimal inputs are memoized only during this slice.
        projections=table;operandPairs=new WeakMap();decimalLiterals=new WeakMap();
        try{return withSlots(fn);}finally{
          wideCarry=previousCarry;
          projections=previous;operandPairs=outerPairs;decimalLiterals=outerLiterals;
        }
      },
      stats:()=>({entries:slots.size,hits,writes})
    });
  }
  // Complete normalized positive tower atoms, including their exact
  // repetition counts. No prepared products or aliases of the display head.
  const towerAtom=word=>word.length<=64&&/^ee-?\d{2,3}\.\d{1,17}(?:\*[1-9]\d{0,23})?$/.test(word);
  // For a canonical atom a*N, subtracting exactly the printed atom a
  // leaves a*(N-1). Never assume that multiplication retained its head.
  function repeatedTowerTail(word,text){
    const at=word.indexOf('*');
    if(at<0)return word===text?[]:null;
    if(word.slice(0,at)!==text)return null;
    const rest=BigInt(word.slice(at+1))-1n;
    return rest===0n?[]:[rest===1n?text:text+'*'+rest];
  }
  function projectionTable(words,key,tower){
    if(!projections||!key||key.length>1024||!words.length||words.length>8||
       !enabled()||B.coordinateArithmetic.active()||WIS.Core.AmountProducts.isPrepared(words))return null;
    const runtime=WIS.Core.Runtime;
    const policy=projections.offline?runtime.MathPolicy.OFFLINE_APPROX:runtime.MathPolicy.ONLINE_EXACT;
    return runtime.isProjection()&&runtime.getMathPolicy()===policy&&
      (tower||words.every(decimalWord))?projections:null;
  }
  function makeInWork(values,knownKey,canonicalTower=false){
    const words=canonicalTower?values:normalized(values,knownKey);
    // Singleton keys are their complete literal, disjoint from the '['
    // prefix of a list. Check all spelling restrictions before using this
    // namespace. Escape lazily for proofs, with the original memo charge.
    const plain=words.length===1&&words[0].length<=64&&/^[1-9]\d*e-?\d+$/.test(words[0]);
    const tower=canonicalTower||!plain&&words.length===1&&towerAtom(words[0])&&enabled()&&!WIS.Core.AmountProducts.isPrepared(words);
    const ordered=words.length>1&&orderedTowers.has(words);
    const single=words.length===1&&words[0].length<=512?words[0]:null;
    const scalar=plain||tower||single&&/^[0-9eE+*.-]+$/.test(single);
    const ratio=!scalar&&single&&/^@ratio:1:\{"terms":\["[0-9eE+*.-]+"\],"denominator":"[0-9]+"\}$/.test(single);
    const key=scalar||ratio?single:words.length===0?'[]':ordered?JSON.stringify(words):WIS.Core.AmountProducts.inputKey(words);
    const memo=key===null?null:WIS.Core.AmountProducts.workMemo('amount-canonical-nodes');
    const existing=memo?.get(key);if(existing)return existing;
    const size=key===null?0:key.length+(ratio?12:scalar?4:0);
    // normalized() has already validated and removed zero decimal words.
    // A positive ordinary sum has a known sign; do not normalize it a second
    // time. Mixed signs, pages and extended products keep the original proof.
    const sign=words.length===0?0:ordered?(words[0][0]==='-'?-1:1):plain||tower||words.every(positiveWord)?1:L.strict.sign(words);if(sign<0)fail('quantity balance is negative','amount-negative');
    if(sign===0&&words.length){const value=zeroAmount||make([]);if(memo)memo.set(key,value,size);return value;}
    const result=new AmountNode(words,key,tower?'tower':ordered?'ordered':'ordinary');
    if(memo)memo.set(key,result,size);
    return result;
  }
  function projectNode(value,words,key,mode){
    const C=WIS.Core.CertifiedRankMath;
    if(!C.hasMemoScope())return C.withWork(()=>projectNode(value,words,key,mode));
    const tower=mode==='tower',ordered=mode==='ordered',positive=words.length>0;
    let parts;
    const table=projectionTable(words,key,tower||ordered);
    if(table&&(parts=table.read(key))){
      if(parts.head)AmountNode.setHead(value,parts.head);
      return parts;
    }
    if(!tower&&words.length===1&&words[0].length<=(wideCarry?84:44)&&words[0][0]!=='@'&&enabled()&&
       !B.coordinateArithmetic.active()&&(parts=scalarProjection(value,words[0]))){
      if(table)table.write(key,parts);
      return parts;
    }
    // Keep the usual exact binding and signed recomposition checks below.
    const fraction=wideCarry&&words.length===1&&words[0][0]==='@'&&WIS.Core.AmountProducts.fractionalParts(words);
    let main=fraction?fraction.main:tower?L.project(words[0]):L.value(words);
    if(positive&&B.lte(main,0))main=WIS.Core.AmountProducts.value(words);
    if(!B.isFiniteBN(main)||B.lt(main,0)||positive&&!B.gt(main,0))fail('quantity projection unresolved','amount-unresolved');
    const text=String(main);
    let tail=fraction?fraction.tail:tower&&main.layer===2&&!Number.isInteger(main.mag)&&repeatedTowerTail(words[0],text);
    // The unprepared scalar and its displayed head are both small
    // decimal words. Align their integer coefficients exactly once.
    if(!tail&&main.layer<=1&&words.length===1&&words[0].length<=64&&
       enabled()&&!WIS.Core.AmountProducts.isPrepared(words)){
      const delta=L.projectionDifference([words[0],'-'+text]);
      if(delta)tail=projectionTail(delta);
    }
    if(!tail){
      const difference=combineWords(words,[text],true);
      const direct=enabled()&&words.length===1&&words[0].length>64&&words[0].length<=1024&&
        !WIS.Core.AmountProducts.isPrepared(difference)&&L.projectionDifference(difference);
      tail=projectionTail(direct||normalized(difference));
    }
    // Keep the actual projection. Reparsing its spelling through a second
    // Decimal cache must never choose a different tower coordinate.
    if(main.layer>=2){
      const head=B.Decimal.fromComponents_noNormalize(main.sign,main.layer,main.mag);
      if(String(head)!==text)fail('Tower projection changed','amount-binding');
      if(tail.some(signedTower)&&
         !exactTowerSplit(words,text,tail)&&compare(value,make([text,...tail]))!==0)
        fail('Tower correction changed the exact balance at '+text,'amount-binding');
      AmountNode.setHead(value,head);
    }
    const head=(tower||ordered)&&table&&main.layer>=2?Object.freeze({sign:main.sign,layer:main.layer,mag:main.mag}):null;
    parts=Object.freeze({main:text,tail:Object.freeze(tail),head});
    if(table&&(main.layer<2||head)&&text.length<=128&&tail.length<=10&&
       !WIS.Core.AmountProducts.isPrepared(tail)&&tail.every(w=>w.length<=1024))table.write(key,parts);
    return parts;
  }
  function read(value){
    if(!value||typeof value!=='object'||Array.isArray(value)||B.isDecimal(value)||value.kind!=='wis-amount'||value.version!==1||
       !['kind','version','main','tail'].every(k=>own(value,k))||Object.keys(value).some(k=>!['kind','version','main','tail'].includes(k))||typeof value.main!=='string'||!Array.isArray(value.tail)||value.tail.some(v=>typeof v!=='string'))fail('quantity record invalid');
    const main=numericScalar(value.main);if(!main||main.lt(0))fail('quantity main invalid');return make([atom(value.main),...value.tail]);
  }
  function from(value){
    if(zeroAmount&&(value===0||value==='0'))return zeroAmount;
    if(oneAmount&&(value===1||value==='1'))return oneAmount;
    if(known.has(value))return value;
    if(value&&typeof value==='object'&&!B.isDecimal(value))return read(value);
    const text=atom(value);
    if(text==='0')return zeroAmount||(zeroAmount=make([text]));
    if(text==='1')return oneAmount||(oneAmount=make([text]));
    const cache=WIS.Core.RankExact?.memo('amount-atoms');
    if(cache?.has(text))return cache.get(text);
    const R=WIS.Core.Runtime;
    const reuse=projections&&text.length<=64&&enabled()&&!B.coordinateArithmetic.active()&&
      R.isProjection()&&scalarTokens.has(text)&&(projections.offline?
        R.getMathPolicy()===R.MathPolicy.OFFLINE_APPROX:
        R.getMathPolicy()===R.MathPolicy.ONLINE_EXACT&&WIS.Core.RankBudget?.Budget.activeSession());
    const created=reuse?projections.atom(text):make([text]);
    if(cache){if(cache.size>=256)cache.delete(cache.keys().next().value);cache.set(text,created);}
    return created;
  }
  const fromParts=(main,tail=[])=>{
    // An unchanged output from fieldParts already owns its exact ledger.
    const pair=FieldTail.get(tail);
    if(pair&&boundHeadMatches(pair.head,main))return pair.value;
    if(!pair&&main===0&&Array.isArray(tail)&&!tail.length)return from(0);
    const m=main===0?'0':atom(main),n=main===0?B.ZERO:numericScalar(m);
    if(!n||n.lt(B.ZERO)||!Array.isArray(tail))fail('quantity parts invalid');
    if(pair&&pair.main===m)return pair.value;
    if(n.eq(B.ZERO)){
      const prepared=WIS.Core.AmountProducts.extendedView(tail);
      if(prepared)return make(prepared);
    }
    if(!tail.length)return from(m);if(n.eq(B.ZERO)&&tail.length===1&&typeof tail[0]==='string'&&B.isNumericText(tail[0]))return from(tail[0]);
    const input=[m,...tail],key=WIS.Core.AmountProducts.inputKey(input),memo=key===null?null:WIS.Core.AmountProducts.workMemo('amount-parts');
    const prior=memo?.get(key);if(prior)return prior;const value=make(input,key);
    if(memo)memo.set(key,value);return value;};
  const wordView=value=>AmountNode.words(from(value));
  // Reuse the complete, already validated key. Its identity includes all
  // signed corrections. Projection text alone is never a proof identity.
  function wordKey(value){
    const amount=from(value);
    const key=AmountNode.key(amount);
    if(key!==undefined&&key[0]==='[')return key;
    if(key!==undefined&&key[0]!=='@')return '["'+key+'"]';
    return WIS.Core.AmountProducts.inputKey(AmountNode.words(amount));
  }
  const words=value=>WIS.Core.AmountProducts.copyPrepared(wordView(value));
  // Both operands were strictly decoded already. Identical signed words
  // cancel exactly; only the changed middle needs another arithmetic proof.
  function differentWords(x,y){let begin=0,endX=x.length,endY=y.length;while(begin<endX&&begin<endY&&x[begin]===y[begin])begin++;while(endX>begin&&endY>begin&&x[endX-1]===y[endY-1]){endX--;endY--;}return begin||endX!==x.length||endY!==y.length?[x.slice(begin,endX),y.slice(begin,endY)]:[x,y];}
  // Compare single positive decimal words in scientific coordinates. Equal
  // orders need only zero-padding the significands, never 10^exponentGap or
  // a dense subtraction. This is an exact payment-safe comparison.
  function compareSingleWords(x,y){
    if(x.length!==1||y.length!==1)return null;
    const a=/^([1-9]\d*)e([+-]?\d+)$/.exec(x[0]),b=/^([1-9]\d*)e([+-]?\d+)$/.exec(y[0]);
    if(!a||!b)return null;
    // The decimal order depends only on the exponent and digit count.
    // Up to 15 characters plus the word length always fits a safe integer.
    const short=a[2].length<=15&&b[2].length<=15;
    const ao=short?Number(a[2])+a[1].length:BigInt(a[2])+BigInt(a[1].length);
    const bo=short?Number(b[2])+b[1].length:BigInt(b[2])+BigInt(b[1].length);
    if(ao!==bo)return ao<bo?-1:1;
    const length=Math.max(a[1].length,b[1].length),ac=a[1].padEnd(length,'0'),bc=b[1].padEnd(length,'0');
    return ac===bc?0:ac<bc?-1:1;
  }
  // Range comparison is only an accelerator. Legal long signed decimal tails
  // can exceed a product-row quota during merging; the ledger can still prove
  // their exact order without truncating coefficients or raising that quota.
  function sparseDecimalOrder(x,y,price=false){
    const maxLength=price?96:64;
    // A difference of the two leading integers is either zero or >= one
    // unit at the finer exponent. At most 14 remote signed terms each
    // smaller than 1/100 of that unit cannot reverse a nonzero difference.
    if(!x.length||!y.length||x.length+y.length>16)return null;
    const P=WIS.Core.AmountProducts;
    if(P.isPrepared(x)||P.isPrepared(y))return null;
    const head=word=>typeof word==='string'&&word.length<=maxLength&&/^([1-9]\d*)e(-?\d{1,12})$/.exec(word);
    const a=head(x[0]),b=head(y[0]);if(!a||!b)return null;
    const ae=Number(a[2]),be=Number(b[2]);
    const left=ae+a[1].length,right=be+b[1].length;
    // At least two decades apart: the smaller head is below 0.1 of
    // the larger, and 14 terms below 0.001 each cannot close that gap.
    const cut=price&&Math.abs(left-right)>=2?Math.max(left,right)-4:Math.min(ae,be)-2;
    for(const terms of [x,y])for(let i=1;i<terms.length;i++){
      const word=terms[i];
      if(typeof word!=='string'||word.length>maxLength)return null;
      const term=/^-?([1-9]\d*)e(-?\d{1,12})$/.exec(word);
      if(!term||Number(term[2])+term[1].length>cut)return null;
    }
    if(left!==right)return left<right?-1:1;
    const width=Math.max(a[1].length,b[1].length);
    const l=a[1].padEnd(width,'0'),r=b[1].padEnd(width,'0');
    return l===r?null:l<r?-1:1;
  }
  // Directed 64-digit price bounds include an exponent suffix. A tie
  // or any overlap must go through the full amount and precision ladder.
  function sparsePriceOrder(words,bounds){
    if(!Array.isArray(words)||!enabled())return null;
    const lower=sparseDecimalOrder(words,bounds.lo,true);
    if(lower!==1||bounds.exact)return lower;
    return sparseDecimalOrder(words,bounds.hi,true)===1?1:null;
  }
  // A wide decimal peak can contain thousands of zeroes between deposits.
  // When positive coefficients occupy disjoint positions, there is no
  // carry. Compare their digit runs without building the full subtraction.
  function decimalRuns(words){
    const runs=[];
    for(const word of words){
      const m=/^([1-9]\d*)e(-?\d{1,12})$/.exec(word);
      if(!m||m[1].length>8192)return null;
      const low=Number(m[2]);
      runs.push({digits:m[1],low,high:low+m[1].length});
    }
    runs.sort((a,b)=>a.low-b.low);
    for(let i=1;i<runs.length;i++)if(runs[i-1].high>runs[i].low)return null;
    return runs;
  }
  // The remaining run may start with zeroes after a shared prefix.
  // Advance to its next nonzero digit, even across a gap between deposits.
  function consumePrefix(runs,head,width){
    head.digits=head.digits.slice(width).replace(/^0+/,'');
    if(!head.digits)runs.pop();
    else head.high=head.low+head.digits.length;
  }
  function compareDecimalRuns(x,y){
    const a=decimalRuns(x),b=a&&decimalRuns(y);
    if(!b)return null;
    while(a.length&&b.length){
      const u=a[a.length-1],v=b[b.length-1];
      if(u.high!==v.high)return u.high<v.high?-1:1;
      const width=Math.min(u.digits.length,v.digits.length);
      const left=u.digits.slice(0,width),right=v.digits.slice(0,width);
      if(left!==right)return left<right?-1:1;
      consumePrefix(a,u,width);
      consumePrefix(b,v,width);
    }
    return a.length?1:b.length?-1:0;
  }
  const wideWord=w=>w.length>2048,longWord=w=>w.length>256;
  const archived=w=>w.startsWith('@sum:')||w.startsWith('-@sum:');
  function compareRangesOrLedger(P,x,y){
    // Compare X+ + Y- with Y+ + X- without materializing a subtraction.
    // Each side still needs a disjoint decimal partition. Never infer the
    // amount of a prepared row from its visible spelling.
    if(x.length+y.length>=12&&x.length+y.length<=128&&enabled()&&
       (x.some(longWord)||y.some(longWord))&&!P.isPrepared(x)&&!P.isPrepared(y)){
      const left=[],right=[];
      for(const word of x)if(word[0]==='-')right.push(word.slice(1));else left.push(word);
      for(const word of y)if(word[0]==='-')left.push(word.slice(1));else right.push(word);
      const order=compareDecimalRuns(left,right);
      if(order!==null)return order;
    }
    if(x.length+y.length<=64&&(x.some(wideWord)||y.some(wideWord))&&
       enabled()&&!P.isPrepared(x)&&!P.isPrepared(y)){
      const result=compareDecimalRuns(x,y);
      if(result!==null)return result;
    }
    if(x.length+y.length>2&&enabled()){
      // The ledger already certifies the sign of this small signed
      // difference by ordering tower atoms and adding their exact counts.
      // Products, ties with multiple scalar tails and wider counts fall back.
      if(x.length+y.length<=32&&(x[0].startsWith('ee')||y[0].startsWith('ee'))&&
         !P.isPrepared(x)&&!P.isPrepared(y)){
        const diff=L.settlementTowerSum([...x,...L.negate(y)]);
        if(diff)return !diff.length?0:diff[0][0]==='-'?-1:1;
      }
      const order=sparseDecimalOrder(x,y);
      if(order!==null)return order;
    }
    // A validated decimal archive is already a sparse exact sum. Avoid
    // building a product row for every historical deposit just to order it.
    if(x.some(archived)||y.some(archived)){
      const order=L.exactSign([...x,...WIS.Core.SignedLedger.negate(y)]);
      if(order!==null)return order;
    }
    try{return P.compareRanges(x,y);}catch(error){
      const reason=error.capacityReason??error.message;
      if(error.code!=="amount-unresolved"||
        (reason!=="Quantity product digit capacity"&&reason!=="Quantity product term capacity"))throw error;
      const order=L.exactSign([...x,...WIS.Core.SignedLedger.negate(y)]);
      if(order===null)throw error;
      return order;
    }
  }
  function compareWords(originalX,originalY){
    const [x,y]=differentWords(originalX,originalY);
    if(!x.length)return y.length?-L.strict.sign(y):0;
    if(!y.length)return L.strict.sign(x);
    const single=compareSingleWords(x,y);if(single!==null)return single;
    const P=WIS.Core.AmountProducts;
    if(x.length+y.length>2||x.some(longWord)||y.some(longWord)||P.extended(x)===true||P.extended(y)===true){
      const order=compareRangesOrLedger(P,x,y);if(order!==null)return order;
    }
    return L.strict.compare(x,y);
  }
  function compare(a,b){
    a=from(a);b=from(b);if(a===b)return 0;
    const x=AmountNode.words(a),y=AmountNode.words(b);
    if(!x.length)return y.length?-1:0;
    if(!y.length)return 1;
    // Do not allocate a coefficient merely to order decimal digit strings.
    if(x.length===1&&y.length===1&&enabled()){
      const left=AmountNode.available(a),right=left&&AmountNode.available(b);
      if(right){
        const gap=left.e-right.e;
        if(gap>=32||gap<=-32)return gap>0?1:-1;
        const ac=gap>0?left.c*shifts[gap]:left.c,bc=gap<0?right.c*shifts[-gap]:right.c;
        return ac===bc?0:ac<bc?-1:1;
      }
    }
    const pair=operandPair(a,b);
    if(pair?.order!==undefined)return pair.order;
    // Distinct canonical fractional tower coordinates differ by at
    // least 1e-17. At magnitude 30 their logarithms are >1e13 apart,
    // beyond both certified coefficient ranges. Ties, uncertain signs
    // and unsupported coordinates still use the exact ledger comparison.
    if(pair&&x.length<=8&&y.length<=8&&(x[0].startsWith('ee')||y[0].startsWith('ee')||
       x[0][0]==='@'||y[0][0]==='@')){
      const left=AmountNode.remote(a),right=left!==null?AmountNode.remote(b):null;
      if(right!==null&&left!==right){
        pair.order=left>right?1:-1;
        return pair.order;
      }
    }
    const order=compareWords(x,y);
    if(pair)pair.order=order;
    return order;
  }
  function combineWords(x,y,inverse=false){return WIS.Core.AmountProducts.extended(x)===true||WIS.Core.AmountProducts.extended(y)===true?WIS.Core.AmountProducts.sumView(x,y,inverse):[...x,...(inverse?L.negate(y):y)];}
  function add(a,b){
    a=from(a);b=from(b);
    const x=AmountNode.words(a),y=AmountNode.words(b);
    if(!x.length)return b;if(!y.length)return a;
    const pair=operandPair(a,b);
    if(pair?.sum)return pair.sum;
    const sum=x.length===1&&y.length===1&&enabled()&&decimalChange(a,b,false)||make(combineWords(x,y));
    if(pair)pair.sum=sum;
    return sum;
  }
  // Continuous production passes the actual immutable rate product.
  // The spelling stays available to the income pool and imprint adapter.
  // A scalar must take the same finer decimal scale as shortDecimalSum.
  function addCredit(value,gain,ordinary){
    value=from(value);gain=from(gain);
    const incoming=AmountNode.words(gain);
    if(projections&&enabled()&&incoming.length===1&&scalarSlot(gain)){
      if(ordinary&&WIS.Core.ResourcePrecision?.negligible(value,incoming))return value;
      const sum=decimalChange(value,gain,false);
      if(sum)return sum;
    }
    return addWords(value,incoming,ordinary);
  }
  function addWords(value,change,ordinary=false){
    value=from(value);
    const incoming=normalized(change);
    if(!incoming.length||ordinary===true&&WIS.Core.ResourcePrecision?.negligible(value,incoming))return value;
    const current=AmountNode.words(value);
    return make(current.length?combineWords(current,incoming):incoming);
  }
  function subtract(a,b){
    a=from(a);b=from(b);
    if(a===b)return from(0);
    if(!AmountNode.words(b).length)return a;
    if(enabled()){
      const difference=decimalChange(a,b,true);
      if(difference)return difference;
    }
    const [x,y]=differentWords(AmountNode.words(a),AmountNode.words(b));
    return make([...x,...L.negate(y)]);
  }
  // A total or an imprint may already have measured this exact posting.
  // Hold only this slice's two immutable scalar endpoints. A further
  // credit, debit, rebase or yield forces a fresh difference. Re-enter the
  // active canonical table on a hit to preserve prepared alias priority.
  function postedDelta(after,before){
    if(!operandPairs||!known.has(after)||!known.has(before)||after===before)
      return subtract(after,before);
    const pair=operandPair(after,before),prior=pair?.posted;
    if(prior){
      const {c,e}=AmountNode.available(prior);
      return decimalNode(c,e,AmountNode.words(prior));
    }
    const value=subtract(after,before);
    if(pair&&AmountNode.available(after)&&AmountNode.available(before)&&AmountNode.available(value)&&
       Math.abs(AmountNode.available(after).e-AmountNode.available(before).e)<=160)pair.posted=value;
    return value;
  }
  const normalize=value=>from(value);
  // A canonical amount owns immutable text. Parse that text once, but
  // never expose a shared mutable Decimal to a caller or another draft.
  function project(value){
    const v=from(value),text=v.main;
    let head=AmountNode.head(v);
    if(!head){
      head=B.BN(text);
      AmountNode.setHead(v,head);
    }
    return B.Decimal.fromComponents_noNormalize(head.sign,head.layer,head.mag);
  }
  // Only components leave this check. The caller cannot mutate the
  // private projection or bypass the printed head's normal read-back.
  function matchesProjection(value,head){
    const amount=from(value);
    const h=AmountNode.head(amount)||project(amount);
    return h.sign===head.sign&&h.layer===head.layer&&h.mag===head.mag;
  }
  const serialize=value=>{const v=from(value);return {kind:v.kind,version:v.version,main:v.main,tail:WIS.Core.AmountProducts.copyPrepared(v.tail)};};
  // A bounded table of ordinary scalar literals. The factor is fully
  // validated on its first use. No product, owner or candidate is retained.
  const ordinaryFactors=new Map();
  function scaleFactor(factor){
    const text=atom(factor);
    if(!enabled()||text.length>32||!/^\d+(?:\.\d+)?$/.test(text))return normalized([text]);
    const existing=ordinaryFactors.get(text);
    if(existing)return existing;
    const words=normalized([text]);
    if(ordinaryFactors.size<64)ordinaryFactors.set(text,words);
    return words;
  }
  // This entry accepts ONLY a strictly positive, canonical decimal
  // operand. The public adapters still validate zero, signs and capacities.
  function scaleDecimal(value,factor){
    if(factor==='1e0')return value;
    const values=AmountNode.words(value);
    if(values.length===1&&values[0].length+factor.length<=60&&enabled()&&!WIS.Core.AmountProducts.isPrepared(values)){
      const a=/^([1-9]\d*)e(-?\d{1,11})$/.exec(values[0]);
      const b=a&&/^([1-9]\d*)e(-?\d{1,11})$/.exec(factor);
      // The product fits a single short word. Keep coefficient zeros,
      // just as the signed ledger does, including across a decimal carry.
      if(b)return make([String(BigInt(a[1])*BigInt(b[1]))+'e'+String(BigInt(a[2])+BigInt(b[2]))]);
    }
    try{
      // A tower is an opaque SignedLedger term. A canonical decimal
      // with a negative exponent always takes the product route in
      // scaleWith, even when its coefficient ends with zeroes.
      if(wideCarry&&values.length===1&&values[0].startsWith('ee')&&
         factor.length<=64&&/^[1-9]\d*e-[1-9]\d{0,11}$/.test(factor))
        return make(L.multiplyView(values,[factor]));
      return make(L.scaleView(values,factor));
    }
    catch(error){if(error.code==='rank-cost-unresolved'||error instanceof L.LedgerError)fail('quantity scale exceeds exact factor capacity','amount-unresolved');throw error;}
  }
  function scale(value,factor){
    value=from(value);
    if(factor===1)return value;
    const f=scaleFactor(factor);
    if(!f.length)return from(0);
    if(f.length===1&&/^[1-9]\d*e-?\d+$/.test(f[0])){
      if(f[0]==='1e0')return value;
      if(enabled()){
        const product=decimalProduct(scalarSlot(value),decimalSlot(f));
        if(product)return product;
      }
      return scaleDecimal(value,f[0]);
    }
    if(L.strict.sign(f)<0)fail('quantity scale negative');
    if(!/^(-?\d+)e([+-]?\d+)$/.test(f[0]))fail('opaque scale requires certified formula adapter','amount-unresolved');
    return scaleDecimal(value,f[0]);
  }
  function multiply(a,b){
    a=from(a);b=from(b);
    if(a===zeroAmount||b===zeroAmount)return from(0);
    if(b===oneAmount)return AmountNode.words(a).length?a:from(0);
    if(enabled()){
      const right=scalarSlot(b);
      if(right&&!(right.c===1n&&right.e===0)){
        const product=decimalProduct(scalarSlot(a),right);
        if(product)return product;
      }
    }
    const x=AmountNode.words(a),y=AmountNode.words(b);
    if(!x.length||!y.length)return from(0);
    // A short canonical factor has already passed atom and sign checks.
    // Longer words must still go through the general capacity checks.
    if(y.length===1&&y[0].length<=64&&/^[1-9]\d*e-?\d{1,12}$/.test(y[0])&&enabled())return scaleDecimal(a,y[0]);
    const scalar=words=>words.length===1&&/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(words[0]);
    if(scalar(y))return scale(a,y[0]);
    if(scalar(x))return scale(b,x[0]);
    if(!L.multiply)fail('quantity product needs rational adapter','amount-unresolved');
    return make(L.multiplyView(x,y));
  }
  function divide(a,b){a=from(a);b=from(b);if(compare(b,0)===0)fail('quantity division by zero');if(!L.divide)fail('quantity quotient needs rational adapter','amount-unresolved');return make(L.divideView(AmountNode.words(a),AmountNode.words(b)));}
  function splitInteger(value){return WIS.Core.CertifiedRankMath.withWork(()=>{
    value=from(value);const proof=WIS.Core.AmountProducts.splitInteger(wordView(value)),fraction=make(proof.fractionWords);
    return Object.freeze({whole:subtract(value,fraction),fraction});
  });}
  const integerPart=value=>splitInteger(value).whole;
  function floor(value){
    const values=wordView(value);
    if(L.hasProduct?.(values))fail('Product integer quotient needs a separate proof','amount-unresolved');
    if(L.hasRatio?.(values)){try{const pair=WIS.Core.RankBudget.Q.fractionPair(L.toQ(values)),n=BigInt(pair.n),d=BigInt(pair.d);return R.read(String(n/d));}catch(e){if(e.code!=='rank-cost-unresolved')throw e;fail('opaque rational quotient needs an integer proof','amount-unresolved');}}
    const integers=[],fractions=[];
    for(const raw of L.expand(values)){const repeated=/^(.*?)(?:\*([1-9]\d*))?$/.exec(raw),body=repeated[1],times=BigInt(repeated[2]||1),m=/^(-?\d+)(?:e([+-]?\d+))?$/i.exec(body);
      if(m){const c=BigInt(m[1])*times,e=BigInt(m[2]||0);if(e>=0n){integers.push(String(c)+'e'+String(e));continue;}const digits=String(c<0n?-c:c).length;
        if(-e>=BigInt(digits)){fractions.push(String(c)+'e'+String(e));continue;}const d=10n**(-e),q=c/d,r=c%d;if(q)integers.push(String(q));if(r)fractions.push(String(r)+'e'+String(e));
      }else{try{L.integer(body);integers.push(raw);}catch(error){if(!(error instanceof L.LedgerError))throw error;fractions.push(raw);}}
    }
    // Each remaining summand lies strictly between -1 and 1.
    let lo=-fractions.length,hi=fractions.length+1;while(hi-lo>1){const mid=Math.floor((lo+hi)/2);if(L.strict.compare(fractions,[String(mid)])>=0)lo=mid;else hi=mid;}
    return R.read({kind:'wis-rank',version:1,terms:normalized([...integers,String(lo)])});
  }
  const fieldTail=key=>key==='amount'?'residual':key+'Residual';
  const inputStamp=value=>B.isDecimal(value)?{value,decimal:true,sign:value.sign,layer:value.layer,mag:value.mag}:{value,decimal:false};
  const matchesInput=(stamp,value)=>stamp?.value===value&&(!stamp.decimal||B.isDecimal(value)&&stamp.sign===value.sign&&stamp.layer===value.layer&&Object.is(stamp.mag,value.mag));
  function boundHeadMatches(stamp,head){
    return B.isDecimal(head)&&Object.getPrototypeOf(head)===decimalPrototype&&
      head.toString===decimalToString&&head[Symbol.toPrimitive]===undefined&&
      head.sign===stamp.sign&&head.layer===stamp.layer&&Object.is(head.mag,stamp.mag);
  }
  function field(record,key='amount',tailKey=fieldTail(key),scalarTailKey=null){
    if(!record||typeof record!=='object'||Array.isArray(record))fail('quantity owner record invalid');
    const head=record[key]??0,tail=record[tailKey]??[],leading=scalarTailKey?record[scalarTailKey]??0:null;
    if(!Array.isArray(tail))fail('quantity owner tail invalid');
    const pair=FieldTail.get(tail);
    if(pair&&(leading===null||atom(leading)==='0')&&(boundHeadMatches(pair.head,head)||pair.main===atom(head)))return pair.value;
    if(pair&&tail.length&&pair.head.layer>=2)checkBinding(head,tail,key);
    const memo=WIS.Core.RankExact?.memo('amount-owner-fields'),id=key+'\0'+tailKey+'\0'+scalarTailKey;
    let owners=memo?.get('records');if(memo&&!owners){owners=new WeakMap();memo.set('records',owners);}
    let rows=owners?.get(record);const previous=rows?.get(id);
    if(previous&&matchesInput(previous.head,head)&&matchesInput(previous.leading,leading)&&previous.tail.length===tail.length&&previous.tail.every((v,i)=>v===tail[i]))return previous.value;
    const headText=atom(head),leadingText=leading===null?null:atom(leading),value=fromParts(headText,leadingText===null||leadingText==='0'?tail:[leadingText,...tail]);
    if(owners){if(!rows){rows=new Map();owners.set(record,rows);}rows.set(id,{head:inputStamp(head),leading:inputStamp(leading),tail:tail.slice(),value});}return value;
  }
  function checkBinding(head,tail,key){
    const pair=FieldTail.get(tail);
    if(!pair||!tail.length||pair.head.layer<2)return;
    if(boundHeadMatches(pair.head,head))return;
    if(atom(head)!==pair.main)fail(key+' 主值与尾账不匹配 '+String(head)+' / '+pair.main,'amount-binding');
  }
  // Only the official owners bind a tail to its head. Arithmetic can still
  // use individual terms (including negative terms) as independent operands.
  function checkDomain(state,visit){
    visitTails(state,(label,head,tail,scalar)=>{
      checkBinding(head,tail,label);
      if(visit)visit(label,head,tail,scalar);
    });
  }
  function visitTails(state,visit){
    if(!enabled())return;
    function inspect(box,key,tail,scalar,label=key){
      if(!tail?.length)return;
      const head=box[key]??0;
      visit(label,head,tail,scalar??0);
    }
    const systems=state.cultivation?.systems;
    for(const box of [state.core?.resources,systems?.immortal?.resources]){
      if(!box)continue;
      for(const name of Object.keys(box))if(name.endsWith('GainResidualTail')){
        const key=name.slice(0,-'GainResidualTail'.length);
        inspect(box,key,box[name],box[key+'GainResidual']);
      }
    }
    const martial=systems?.martial?.resources;
    if(martial)for(const id of Object.keys(martial)){
      const entry=martial[id];
      if(entry)for(const k of ['amount','total','spent','peak'])inspect(entry,k,entry[fieldTail(k)],0,id+'.'+k);
    }
    const stats=state.meta?.statistics;
    if(stats?.amountTails)for(const key of Object.keys(stats.amountTails)){
      const owner=WIS.Core.State.fieldGroups['powerSystem.systems.scale.progress'].includes(key)
        ?state.powerSystem?.systems?.scale?.progress:stats;
      inspect(owner||{},key,stats.amountTails[key]);
    }
  }
  function fieldParts(value,key='amount',tailKey=fieldTail(key)){
    value=from(value);
    const head=project(value);
    return {[key]:head,[tailKey]:AmountNode.boundTail(value,head)};
  }

  // Archival fields can contain a distant rational and a large decimal
  // head. Recombining the signed correction can change the next floating
  // projection, even when the complete sum is exactly the same. Keep a
  // valid written split when it is already a projection or a two-cycle.
  function archivedFieldParts(record,key){
    const tailKey=fieldTail(key),tail=record[tailKey],head=record[key];
    const value=field(record,key),pair=FieldTail.get(tail);
    if(pair&&pair.value===value&&boundHeadMatches(pair.head,head))
      return {[key]:B.Decimal.fromComponents_noNormalize(head.sign,head.layer,head.mag),[tailKey]:tail};
    const normal=fieldParts(value,key);
    if(!tail?.length||!tail.some(w=>typeof w==='string'&&w.includes('@ratio:'))||
       !tail.every(w=>typeof w==='string'))return normal;
    const text=String(head),saved=B.parseFinite(text);
    if(!saved||saved.layer!==1||saved.sign!==1||String(saved)!==text)return normal;
    if(text!==value.main){
      try{
        const roundTrip=fromParts(value.main,value.tail);
        if(roundTrip.main!==text||compare(value,roundTrip)!==0)return normal;
      }catch(error){
        // Failure of the optional second projection cannot invalidate a
        // successful load. A suspended proof must still resume as usual.
        if(!['amount-unresolved','ledger-capacity','rank-cost-unresolved'].includes(error?.code))throw error;
        return normal;
      }
    }
    // field() above has decoded this entire ledger. Bind an immutable
    // copy to that exact value, never to the displayed approximation.
    const {sign,layer,mag}=saved;
    const bound=new FieldTail(Array.from(tail),{main:text,value,head:{sign,layer,mag}});
    return {[key]:B.Decimal.fromComponents_noNormalize(sign,layer,mag),[tailKey]:bound};
  }

  const shortUnpagedTail=tail=>tail.length<=WIS.Core.AmountProducts.tailPolicy.capacity&&!tail.some(w=>/^-?@(?:sum|ratio|product):/.test(w));
  function compact(value){return WIS.Core.CertifiedRankMath.withWork(()=>compactInWork(value));}
  function compactInWork(value){
    value=from(value);const P=WIS.Core.AmountProducts,tail=value.tail,policy=P.tailPolicy;
    const unchanged=()=>Object.freeze({value,lossUpper:from(0),compacted:false,policyId:policy.id});
    if(!enabled()||!tail.length)return unchanged();
    const shortTail=shortUnpagedTail(tail);
    if(shortTail&&!tail.some(word=>{
      if(word.length<=policy.coefficientDigits)return false;
      const decimal=/^[+-]?(\d+)(?:\.(\d*))?(?:e[+-]?\d+)?$/i.exec(word);
      return decimal&&decimal[1].length+(decimal[2]?.length||0)>policy.coefficientDigits;
    }))return unchanged();
    try{
      if(!P.needsCompaction(tail))return unchanged();
      // Complete immutable amounts may recur in stock/peak/total owners within
      // one candidate. Never retain partial proofs or cross-candidate results.
      const memo=WIS.Core.RankExact.memo('amount-compaction|'+P.tailPolicy.id);
      let results=memo.get('values');if(!results){results=new WeakMap();memo.set('values',results);}
      if(results.has(value))return results.get(value);
      const tailOnly=P.termCount(tail)<=P.tailPolicy.capacity;
      let result=P.compact(tailOnly?tail:wordView(value),{force:true}),next;
      try{next=make(tailOnly?[value.main,...result.words]:result.words);}catch(error){if(error.code==='amount-negative')fail('Tail compression cannot preserve a nonnegative balance','amount-compaction-unresolved');throw error;}
      if(P.termCount(next.tail)>P.tailPolicy.target||P.needsCompaction(next.tail)){
        result=P.compact(wordView(value),{force:true,collapse:true});next=make(result.words);
        if(P.termCount(next.tail)>P.tailPolicy.target||P.needsCompaction(next.tail))fail('Tail compression capacity certificate failed','amount-compaction-unresolved');
      }
      const completed=Object.freeze({value:next,lossUpper:make(result.errorWords),compacted:result.compacted,sourceTerms:result.sourceTerms,resultTerms:result.resultTerms,policyId:result.policyId});
      results.set(value,completed);return completed;
    }catch(error){
      // Only the newly opted-in short tail may retain its exact input on a failed proof.
      if(shortTail&&(error.code==='amount-compaction-unresolved'||error.code==='ledger-capacity'||
        error.code==='amount-unresolved'&&(error.capacity===true||[
          'Quantity product digit capacity','Quantity decimal product capacity','Quantity product term capacity',
          'Quantity product expansion capacity','Quantity sum term capacity','quantity leaves exceed capacity',
          'quantity words exceed capacity','Product exponent coordinate capacity','Private numeric identity capacity'
        ].includes(error.capacityReason??error.message))))return unchanged();
      throw error;
    }
  }
  function price(value){return WIS.Core.CertifiedRankMath.withWork(()=>{
    value=from(value);const P=WIS.Core.AmountProducts;
    return make(P.finiteEconomic(wordView(value),P.economyPolicy.priceDigits,true).words);
  });}
  // Only FINAL continuous gains opt in here. Prices use their separate policy;
  // integer progress and generic exact arithmetic retain all terms. The error bound
  // covers the complete gain, including cancellation, and is checked before use.

  // Downward credit only. A missing certificate keeps the original ledger.
  function sampledCredit(value){
   return WIS.Core.CertifiedRankMath.withWork(()=>{
    const exact=from(value),words=wordView(exact);
    // Compact decimal sums with at most two short terms already fit the bound.
    if(words.length<=2&&words.every(w=>w.length<=192&&/^-?[1-9]\d*e-?\d+$/.test(w)&&
      (w.length<=24||w.slice(0,w.indexOf('e')).replace(/0/g,'').length<=24)))return exact;
    try{
     const directed=words.length===2&&WIS.Core.AmountProducts.sampledTowerWords(words);
     if(directed){
      const next=make(directed);
      if(wordView(next)===directed)return next;
     }
     const v=WIS.Core.AmountProducts.finiteEconomic(words,24,false);
     if(v.words.length!==1)return exact;
     const next=make(v.words);
     if(v.errorWords.length&&(compare(next,0)<=0||compare(make(v.errorWords),scale(next,'1e-20'))>0))return exact;

     return next;
    }catch(e){
     if(['amount-unresolved','economic-policy-unresolved','rank-cost-unresolved','amount-compaction-unresolved'].includes(e.code))return exact;
     throw e;
    }
   });
  }
  function boundContinuousGain(value){return WIS.Core.CertifiedRankMath.withWork(()=>{
    value=from(value);const P=WIS.Core.AmountProducts,unchanged=()=>Object.freeze({value,lossUpper:from(0),compacted:false,policyId:P.continuousPolicy.id});
    if(!P.needsContinuousCompaction(wordView(value)))return unchanged();
    try{
      const result=P.finiteEconomic(wordView(value),P.economyPolicy.incomeDigits,false),next=make(result.words),lossUpper=make(result.errorWords);
      if(compare(next,0)===0&&compare(value,0)>0||compare(lossUpper,scale(value,P.continuousPolicy.relativeErrorLimit))>0||P.needsContinuousCompaction(wordView(next)))return unchanged();
      return Object.freeze({value:next,lossUpper,compacted:true,policyId:P.continuousPolicy.id});
    }catch(error){if(['economic-policy-unresolved','amount-compaction-unresolved','amount-unresolved','rank-cost-unresolved'].includes(error.code))return unchanged();throw error;}
  });}
  function boundedFieldParts(value,key='amount',tailKey=fieldTail(key),previous){
    const precision=WIS.Core.ResourcePrecision;
    if(precision?.active()&&key!=='spent'){
      const limited=precision.limit(value,previous);
      if(limited)return fieldParts(limited,key,tailKey);
    }
    const proof=compact(value);
    // Protect positive credits admitted by the v3 long-coefficient trigger.
    // The pre-existing paged and over-capacity paths still bound the owner tail.
    if(previous!==undefined&&proof.compacted&&shortUnpagedTail(from(value).tail)&&compare(proof.value,previous)<=0&&compare(value,previous)>0)
      return fieldParts(value,key,tailKey);
    return fieldParts(proof.value,key,tailKey);
  }

  function creditFieldParts(value,key,exact=false,previous){
    const A=WIS.Core.Amount;
    return exact||key==='spent'?A.fieldParts(value,key):A.boundedFieldParts(value,key,undefined,previous);
  }
  function recordCredit(entry,gain,{terms=null,statistic='total',ledgerIncome=null,updatePeak=true,offer=null}={}){
    const A=WIS.Core.Amount;
    let peakValue;
    if(ledgerIncome){
      // Xiuzhen writes the bounded balance before computing its total, then
      // compares the stored balance (including any compaction) to the peak.
      const P=WIS.Core.AmountProducts,previous=field(entry);
      // Both fields receive the same immutable income, but each has its
      // own debit history and compaction proof. Keep the original order.
      const addIncome=base=>{
        const words=wordView(base);
        if(P.extended(words)===true||P.extended(ledgerIncome)===true)
          return fromParts(0,P.sumView(words,ledgerIncome));
        return fromParts(0,L.add(words,ledgerIncome));
      };
      const balance=addIncome(previous),pool=WIS.Core.ResourcePrecision?.active()?WIS.Core.IncomePool:null;
      const stored=pool?pool.amount(entry,'amount',previous,balance,ledgerIncome):creditFieldParts(balance,'amount',false,previous);
      const total=field(entry,'total');
      const stats=creditFieldParts(stored.incomePool===undefined?addIncome(total):A.add(total,postedDelta(field(stored),previous)),'total');
      if(pool)pool.install(entry,stored);
      else Object.assign(entry,stored);
      Object.assign(entry,stats);
      peakValue=A.field(entry);
    }else{
      const previous=A.field(entry);
      const held=offer&&!terms&&statistic==='total'?WIS.Core.IncomePool.consumeIncrease(offer,entry,previous,gain):null;
      const balance=terms?A.fromParts(0,[...A.words(previous),...terms])
        :statistic==='spent'?A.subtract(previous,gain):held?.balance??A.add(previous,gain);
      const addStatistic=()=>A.add(A.field(entry,statistic),gain??A.fromParts(0,
        statistic==='spent'?WIS.Core.AmountLedger.negate(terms):terms));
      // The Xiuzhen registry computes the statistic before preparing either
      // field. Other owners bound the balance first. Both install them together.
      const preparedStatistic=gain==null?addStatistic():null;
      const pool=statistic!=='spent'&&WIS.Core.ResourcePrecision?.active()?WIS.Core.IncomePool:null;
      const stored=pool?held?.parts??pool.amount(entry,'amount',previous,balance,gain??terms):creditFieldParts(balance,'amount',statistic==='spent',previous);
      const stats=creditFieldParts(stored.incomePool===undefined?preparedStatistic??addStatistic():
        A.add(A.field(entry,statistic),postedDelta(A.field(stored),previous)),statistic);
      if(pool)pool.install(entry,stored);
      else Object.assign(entry,stored);
      Object.assign(entry,stats);
      peakValue=WIS.Core.ResourcePrecision?.active()?A.field(entry):balance;
    }
    if(updatePeak&&A.compare(peakValue,A.field(entry,'peak'))>0){
      Object.assign(entry,creditFieldParts(peakValue,'peak'));
    }
  }

  // Private proof ownership and cancellation match the simulation's work API.
  // Never turn a suspended comparison into an equality or an unpaid result.
  function compareProof(left,right,options={}){
    const M=WIS.Core.CertifiedRankMath,a=from(left),b=from(right);
    return M.createWork(()=>M.task('amount-order',function*(){
      const x=wordView(a),y=wordView(b);
      if(x.length&&y.length){
        const order=yield ()=>compareRangesOrLedger(WIS.Core.AmountProducts,x,y);
        if(order!==null)return order;
      }
      return yield ()=>compare(a,b);
    }),{...options,isolated:true});
  }
  let legacyDepth=0;
  const enabled=()=>WIS.Core.Config?.saveVersion>=75&&legacyDepth===0;
  function withLegacy(work){legacyDepth++;try{return work();}finally{legacyDepth--;}}
  WIS.Core.Amount=Object.freeze({createProjectionScope,checkBinding,checkDomain,visitTails,recordCredit,creditFieldParts,price,sampledCredit,boundContinuousGain,compact,boundedFieldParts,isCanonicalTail:tail=>FieldTail.identity.has(tail)||WIS.Cultivation?.ClosedNatural?.isPageTail?.(tail)||WIS.Core.AmountProducts.isOwnedFundingWords(tail)||WIS.Core.AmountProducts.isIndexedTail(tail),isCanonicalAmount:value=>known.has(value),enabled,withLegacy,field,fieldParts,archivedFieldParts,from:(value=0)=>from(value),fromParts,read,serialize,wordView,wordKey,words,copyDecimalWords,orderedTowerAnchor,remoteTower:value=>AmountNode.remote(from(value)),add,addCredit,addWords,subtract,postedDelta,compare,compareProof,sparsePriceOrder,project,matchesProjection,normalize,splitInteger,integerPart,floor,scale,multiply,divide,isAmount:v=>known.has(v)||!!v&&typeof v==='object'&&v.kind==='wis-amount'});
}(window.WIS));
