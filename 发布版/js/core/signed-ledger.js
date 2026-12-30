(function defineSignedLedger(WIS) {
  "use strict";
  const { BN, Decimal, ZERO } = WIS.Core.BigNum;
  const MAX_TERMS = 128, MAX_DIGITS = 2048;
  class LedgerError extends Error {}
  // The caller owns this optional, input-keyed mathematical memo. No domain lookup.
  let injectedCache = null;
  function setCache(cache) {
    if (cache !== null && (!cache || ["get", "wordText", "pow10"].some(k => typeof cache[k] !== "function")))
      throw Error("Invalid signed ledger cache");
    injectedCache = cache;
  }
  // A bounded page is an exact archive, not a rounded replacement. Its
  // projection is used only for display; signed comparisons refine its words.
  // Each page has <= 64 entries and immutable length-prefixed text, so caches
  // reuse old pages without re-expanding every historic source on every tick.
  // Preserve the small-page limits. Large pages must not evict every
  // short word. Charge both the owned text and the child slices.
  const pagePool=limit=>({entries:new Map(),characters:0,limit});
  const smallPages=pagePool(256*1024),largePages=pagePool(3*1024*1024);
  const poolFor=text=>text.length<=16384?smallPages:largePages;
  function page(raw) {
    const text = String(raw), negative = text.startsWith('-');
    if(!text.startsWith('@sum:',negative ? 1 : 0))return null;
    const pool=poolFor(text),pageCache=pool.entries;
    const saved = pageCache.get(text);
    if(saved)return saved.children;
    // A short page may be a substring of a much larger archive. On admission
    // own its UTF-16 units before retaining either the key or its child slices.
    const cacheable = text.length <= 131072;
    const owned = !cacheable ? text : text.length<1024 ? text.split('').join('') : JSON.parse(JSON.stringify(text));
    const body = negative ? owned.slice(1) : owned;
    const words=[];let cursor=5;
    while(cursor<body.length){
      const colon=body.indexOf(':',cursor),sizeText=body.slice(cursor,colon);
      const size=/^[1-9]\d{0,8}$/.test(sizeText)?Number(sizeText):NaN;
      if(colon<0||!Number.isSafeInteger(size)||colon+1+size>body.length||words.length>=64)
        throw new LedgerError('账本压缩页无效');
      words.push(body.slice(colon+1,colon+1+size));cursor=colon+1+size;
    }
    if(!words.length)throw new LedgerError('账本压缩页为空');
    const children = negative ? words.map(w=>w.startsWith('-') ? w.slice(1) : '-'+w) : words;
    if(cacheable){
      // Full key, child text (including inverted signs), and any later unit word share one budget.
      const characters = text.length * 2 + children.length;
      while(pageCache.size >= 256 || pool.characters + characters > pool.limit){
        const first=pageCache.keys().next().value;
        pool.characters-=pageCache.get(first).characters;
        pageCache.delete(first);
      }
      pageCache.set(owned,{children:Object.freeze(children),unit:null,owned,characters});
      pool.characters += characters;
    }
    return children;
  }
  const packPage=words=>'@sum:'+words.map(w=>String(w).length+':'+w).join('');
  const depths=new Map();
  function pageDepth(word){
    if(depths.has(word))return depths.get(word);
    const children=page(word),depth=children?1+Math.max(...children.map(pageDepth)):0;
    if(depths.size>8192)depths.clear();depths.set(word,depth);return depth;
  }
  function* expand(values,depth=0) {
    if(depth>32)throw new LedgerError('账本压缩页嵌套超过输入安全容量');
    for(const raw of values){
      // A short literal cannot exceed the repetition-count limit. Only
      // archive pages need their count multiplied into child terms.
      if(typeof raw==='string'&&raw.length<=MAX_DIGITS&&!raw.startsWith('@sum:',raw[0]==='-'?1:0)){
        yield raw;
        continue;
      }
      const item=counted(raw),children=page(item.term);
      if(children){for(const word of expand(children,depth+1)){
        const w=counted(word);yield w.term+(w.count*item.count===1n?'':'*'+String(w.count*item.count));
      }}else yield String(raw);
    }
  }
  // The bundled Decimal parser first tries Number on integer coefficients.
  // A 309+ digit coefficient can therefore become Infinity and be misparsed.
  // Move the decimal point BEFORE entering that parser. Only the bounded
  // significand is rounded by Decimal; the exact word remains in the ledger.
  // Preserve LRU order and both capacity limits without deleting and
  // reinserting hot entries thousands of times per settlement step.
  const compact=WIS.Core.smallNumericCaches,projectionCapacity=compact?1024:4096;
  const literalProjections=new Map();
  let literalProjectionCharacters=0,oldest=null,newest=null;
  function unlinkProjection(entry){
    if(entry.older)entry.older.newer=entry.newer;
    else oldest=entry.newer;
    if(entry.newer)entry.newer.older=entry.older;
    else newest=entry.older;
  }
  function touchProjection(entry){
    if(entry===newest)return;
    if(entry.older||entry.newer)unlinkProjection(entry);
    entry.older=newest;entry.newer=null;
    if(newest)newest.newer=entry;
    else oldest=entry;
    newest=entry;
  }
  function rememberProjection(text,result){
    if(literalProjections.has(text))return;
    const characters=text.length+48;
    while(literalProjections.size>=projectionCapacity||literalProjectionCharacters+characters>2097152){
      const victim=oldest;
      unlinkProjection(victim);
      literalProjectionCharacters-=victim.characters;
      literalProjections.delete(victim.text);
    }
    const entry={text,characters,sign:result.sign,layer:result.layer,mag:result.mag,older:null,newer:null};
    literalProjections.set(text,entry);literalProjectionCharacters+=characters;
    touchProjection(entry);
  }
  // Reuse the three unary adapters across lookups without passing the
  // cache's optional arguments into normalizers with a second parameter.
  const projectCached=raw=>uncached_project(raw);
  const parseCached=raw=>uncached_decimalWord(raw);
  const normalizeCached=words=>uncached_normalize(words);
  function project(raw) {
    const text=typeof raw==='string'?raw:typeof raw==='number'?String(raw):null,eligible=WIS.Core.Amount?.enabled()&&text!==null&&text.length<=8192;
    const hit=eligible&&literalProjections.get(text);
    if(hit){
      touchProjection(hit);
      return Decimal.fromComponents_noNormalize(hit.sign,hit.layer,hit.mag);
    }
    const literal=eligible&&WIS.Core.BigNum.isNumericText(text);
    const cache = injectedCache,result=cache ? cache.get('project', raw, projectCached,literal) : uncached_project(raw);
    if(literal)rememberProjection(text,result);
    return result;
  }
  function counted(raw) {
    if(typeof raw==='string'&&!raw.includes('*'))return {term:raw,count:1n};
    if(/^-?@sum:/.test(String(raw)))return {term:String(raw),count:1n};
    if(typeof raw!=='string'&&!String(raw).includes('*'))return {term:String(raw),count:1n};
    // Automatic quotes repeatedly decompose the same signed tower with
    // hundred-digit counts. Reuse only complete parses in the rank work.
    const memo=typeof raw==='string'&&raw.length<=512&&raw.startsWith('ee',raw[0]==='-'?1:0)&&
      WIS.Core.RankBudget?.Budget.activeSession()?WIS.Core.RankExact.memo('ledger-tower-counts'):null;
    const hit=memo?.get(raw);
    if(hit)return hit;
    const match = /^(.*?)\*([1-9]\d*)$/.exec(String(raw));
    if (!match) return { term: String(raw), count: 1n };
    if (match[2].length > MAX_DIGITS) throw new LedgerError("账本重复次数超过安全容量，输入保留");
    const result={term:match[1],count:BigInt(match[2])};
    if(memo&&memo.size<512)memo.set(raw,Object.freeze(result));
    return result;
  }
  function repeatWord(raw,n){
    const item=counted(raw),children=page(item.term);
    if(children){
      const pool=poolFor(item.term),pageCache=pool.entries;
      const count = n * item.count, entry = count === 1n ? pageCache.get(item.term) : null;
      if(entry && entry.unit !== null)return entry.unit;
      const result = packPage(children.map(w=>repeatWord(w,count)));
      if(entry && pageCache.get(item.term) === entry && pool.characters + result.length <= pool.limit){
        if(result===entry.owned)entry.unit=entry.owned;
        else{
          entry.unit=result;
          entry.characters+=result.length;
          pool.characters+=result.length;
        }
      }
      return result;
    }
    const count=n*item.count;return item.term+(count===1n?'':'*'+count);
  }
  function decimalSpelling(text) {
    if (text[0] === '+' && /[.\d]/.test(text[1] || '')) text = text.slice(1);
    if (text[0] === '.') return '0' + text;
    if (text.startsWith('-.')) return '-0' + text.slice(1);
    return text;
  }
  // The vendor can read long, finite decimal literals as zero or Infinity.
  // Resolve that case with the same decimal-point shift as ledger projection.
  function parseScalar(value) {
    const parsed = WIS.Core.BigNum.parseFinite(value);
    if (typeof value !== 'string' || (parsed && parsed.sign !== 0)) return parsed;
    const text = value.trim();
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text)) return parsed;
    if (parsed && !/[1-9]/.test(text.split(/e/i,1)[0])) return parsed;
    return project(text);
  }
  const pageProjections=new WeakMap();
  function uncached_project(raw) {
    const countedTerm = counted(raw);
    if (countedTerm.count !== 1n) return project(countedTerm.term).mul(project(String(countedTerm.count)));
    const children=page(countedTerm.term);
    if(children){
      let coords=pageProjections.get(children);
      if(!coords){
        const folded=value(children);
        coords=[folded.sign,folded.layer,folded.mag];
        pageProjections.set(children,coords);
      }
      return Decimal.fromComponents_noNormalize(...coords);
    }
    const text=decimalSpelling(String(raw).trim().replace(/^\+/, ""));
    const m=/^(-?)(\d+)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(text);
    let safe=text;
    if(m) {
      const digits=(m[2]+(m[3]||"")).replace(/^0+/, "");
      if(!digits) return ZERO;
      // Adjust only the exponent. All significand digits are copied below.
      const offset=digits.length-1-(m[3]||"").length,rawExponent=m[4]||"0";
      const short=rawExponent.length<=15;
      const exponent=short?Number(rawExponent)+offset:BigInt(rawExponent)+BigInt(offset);
      if (!short && String(exponent).replace('-', '').length > 300) {
        const result=Decimal.pow(10,project(String(exponent))).mul(new Decimal(`${m[1]}${digits[0]}.${digits.slice(1)||'0'}`));
        if(!result.isFinite()||result.isNan())throw new LedgerError('账本层级投影无效');
        return result;
      }
      // The complete significand is < 10, regardless of the coefficient length.
      safe=`${m[1]}${digits[0]}.${digits.slice(1)||"0"}e${exponent}`;
    }
    const result=WIS.Core.BigNum.decodeDecimal(safe);
    if(!result.isFinite() || result.isNan()) throw new LedgerError("宝物账本词项无法安全投影");
    return result;
  }
  // Local additive accounting, NOT a replacement for the game's number library.
  // Decimal words use BigInt only for aligning nearby decimal places. Widely
  // separated / higher-layer words stay separate instead of being rounded away.
  function decimalWord(text) {
    const cache = injectedCache;
    return cache ? cache.get('decimalWord', text, parseCached) : uncached_decimalWord(text);
  }
  function trailingZeroCount(digits) {
    let end = digits.length;
    while (end && digits.charCodeAt(end - 1) === 48) end--;
    return digits.length - end;
  }
  function integerTrailingZeros(value) {
    return value && value % 10n === 0n ? BigInt(trailingZeroCount(String(value))) : 0n;
  }
  function uncached_decimalWord(text) {
    const m = /^(-?)(\d+)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(text);
    if (!m) return null;
    const digits = m[2] + (m[3] || ""), e = Number(m[4] || 0) - (m[3] || "").length;
    if (!Number.isSafeInteger(e) || digits.length > MAX_DIGITS * 2) return null;
    const zeros = trailingZeroCount(digits);
    if (zeros === digits.length) return { c: 0n, e };
    const c = BigInt(m[1] + digits.slice(0, digits.length - zeros));
    // Successive Number increments stop changing the exponent at 2^53.
    return { c, e: zeros ? Math.min(2 ** 53, e + zeros) : e };
  }
  let settlementDepth=0;
  function withSettlement(fn){
    settlementDepth++;
    try{return fn();}finally{settlementDepth--;}
  }
  // These are the same coefficients as exactWord, with exponents small
  // enough to align using an exact integer index. Keep the input scale.
  const ordinaryText=/^-?\d+(?:\.\d*)?(?:e[+-]?\d{1,12})?$/i;
  const ordinaryWord=/^-?[1-9]\d*e(?:0|-?[1-9]\d{0,11})$/;
  function carryTerm(text){
    if(typeof text!=='string'||text.length>160||!ordinaryText.test(text))return null;
    const at=text.indexOf('e');
    if(at<0&&text.includes('E'))return null;
    const digits=at<0?text:text.slice(0,at),point=digits.indexOf('.');
    let e=at<0?0:Number(text.slice(at+1));
    if(point<0)return {c:BigInt(digits),e};
    return {c:BigInt(digits.slice(0,point)+digits.slice(point+1)),e:e-(digits.length-point-1)};
  }
  function shortRun(values){
    if(values.length<2||values.length>3)return null;
    let a=carryTerm(values[0]);if(!a)return null;
    let b=carryTerm(values[1]);if(!b)return null;
    let c=values.length===3?carryTerm(values[2]):null;
    if(values.length===3&&!c)return null;
    if(!a.c){a=b;b=c;c=null;}
    if(b&&!b.c){b=c;c=null;}
    if(!a.c&&b){a=b;b=null;}
    if(!a.c)return [];
    if(!b||!b.c)return [String(a.c)+'e'+a.e];
    // Match the ledger's stable, ascending sort. If the first two
    // cancel, the last word determines the surviving scale by itself.
    if(a.e>b.e){const t=a;a=b;b=t;}
    if(c&&c.c&&b.e>c.e){
      const t=b;b=c;c=t;
      if(a.e>b.e){const t=a;a=b;b=t;}
    }
    if(b.e-a.e>160||c?.c&&c.e-a.e>160)return null;
    let sum=a.c+b.c*carryPowers[b.e-a.e];
    if(c&&c.c){
      if(!sum)return [String(c.c)+'e'+c.e];
      sum+=c.c*carryPowers[c.e-a.e];
    }
    return sum?[String(sum)+'e'+a.e]:[];
  }
  const wordText = w => injectedCache?.wordText(w) ?? `${w.c}e${w.e}`;
  // A late natural-treasure posting repeatedly normalizes the same low
  // decimal words against a changing head. Prove once that no adjacent
  // pair can merge or overlap, using mergeDecimalWords' signed width rules.
  // The first correction can touch the head, so leave it out of the run.
  let fixedTail=null;
  function separatedTail(tail){
    if(!Array.isArray(tail)||tail.length<12||tail.length>MAX_TERMS)return null;
    const words=tail.slice(1);
    let top,above,aboveWidth,previous;
    for(const word of words){
      if(typeof word!=='string'||word.length>8206||!ordinaryWord.test(word))return null;
      const width=word.indexOf('e'),digits=width-(word[0]==='-'?1:0);
      if(digits>8192)return null;
      const e=Number(word.slice(width+1));
      if(above===undefined)top=e+Math.max(MAX_DIGITS,digits)+1;
      else{
        const gap=above-e;
        if(gap<digits||gap<=MAX_DIGITS&&gap+aboveWidth<=2*MAX_DIGITS)return null;
      }
      const d=project(word).abs();
      if(previous&&!previous.gt(d))return null;
      previous=d;above=e;aboveWidth=width;
    }
    return {words,top};
  }
  function withFundingTail(tail,fn){
    const outer=fixedTail;
    try{
      fixedTail=settlementDepth&&WIS.Core.Amount?.enabled()?separatedTail(tail):null;
      return fn();
    }finally{fixedTail=outer;}
  }
  function normalizeHead(words,run){
    const low=run.words,extra=words.length-low.length;
    if(extra<0||extra>8||words.length>MAX_TERMS)return null;
    const at=words.indexOf(low[0]);
    if(at<0||at>extra)return null;
    for(let i=1;i<low.length;i++)if(words[at+i]!==low[i])return null;
    const head=words.slice(0,at).concat(words.slice(at+low.length));
    const result=wideDecimalSum(head,run.top);
    return result&&result.concat(low);
  }
  function fundingOrder(words,price){
    if(!fixedTail||typeof price!=='string'||price[0]==='-'||!Array.isArray(words))return null;
    const difference=normalizeHead(words.concat('-'+price),fixedTail);
    // A single surviving high coefficient strictly dominates the sum of
    // every disjoint lower position. Exact cancellation exposes the first
    // signed low word. Never infer order from the projected balance.
    if(!difference||difference.length>fixedTail.words.length+1)return null;
    return difference[0][0]==='-'?-1:1;
  }
  function wideDecimalSum(words,minExponent=null){
  // The funding ledger often holds thousands of digits per term. Keep the
  // exact spelling until two coefficients actually need alignment. Apply
  // mergeDecimalWords' signed width and gap tests in the same stable order.
  // Overlap outside that budget still requires the general block reducer.
  if(minExponent===null){
    if(words.length<12||words.length>MAX_TERMS)return null;
    if(!(words[words.length>>1]?.length>=512||words[0]?.length>=512||words[words.length-1]?.length>=512))return null;
  }
  // Keep at most two input/output pairs for this private math owner.
  // Exact string comparison also protects mutable input arrays on resume.
  const math=WIS.Core.CertifiedRankMath;
  const memo=minExponent===null&&math?.hasMemoScope()?math.memo('wide-decimal-sums'):null;
  if(memo)for(const entry of memo.values()){
   if(entry.input.length===words.length&&entry.input.every((v,i)=>v===words[i]))return entry.output.slice();
  }
  const list=[];
  for(const word of words){
   if(typeof word!=='string'||word.length>8206)return null;
   if(word.length<=96){
     if(!/^-?\d+(?:\.\d+)?(?:e[+-]?\d{1,12})?$/.test(word))return null;
     const p=exactWord(word);
     if(!p||p.e>9999999999999n||p.e< -9999999999999n)return null;
     if(p.c)list.push({e:Number(p.e),t:p._canonical,k:p._coefficientLength,c:p.c});
   }else{
     const pos=word.indexOf('e'),i=word[0]==='-'?1:0;
     if(pos<1+i||pos-i>8192||word.charCodeAt(i)===48||!/^-?[1-9]\d*e(?:0|-?[1-9]\d{0,11})$/.test(word))return null;
     list.push({e:Number(word.slice(pos+1)),k:pos,t:word,c:null});
   }
  }
  // A debit reaching the tail, or a head requiring the general block
  // reducer below, must be normalized together with all old words.
  if(minExponent!==null&&list.some(x=>x.e<minExponent))return null;
  list.sort((a,b)=>a.e-b.e);
  const out=[];
  for(const item of list){
    const tail=out[out.length-1],gap=tail?item.e-tail.e:0;
    if(tail&&gap<=MAX_DIGITS&&gap+item.k<=2*MAX_DIGITS){
      if(tail.c===null)tail.c=BigInt(tail.t.slice(0,tail.k));
      const right=item.c??BigInt(item.t.slice(0,item.k));
      tail.c+=right*10n**BigInt(gap);
      if(!tail.c)out.pop();
      else tail.t=null;
    }else{
      if(tail){
        const width=tail.t?tail.k-(tail.t[0]==='-'?1:0):String(tail.c<0n?-tail.c:tail.c).length;
        if(width>gap)return null;
      }
      out.push(item);
    }
  }
  const result=out.map(x=>{const t=x.t||String(x.c)+'e'+x.e;return {t,d:project(t).abs()}}).sort((a,b)=>b.d.cmp(a.d)).map(x=>x.t);
  if(memo&&memo.size<2&&words.every(t=>typeof t==='string')){
   memo.set(memo.size,{input:words.slice(),output:result.slice()});
  }
  return result;
}
  function normalize(values, limit = MAX_TERMS) {
    if(limit===MAX_TERMS&&settlementDepth&&Array.isArray(values)&&values.length>=12&&WIS.Core.Amount?.enabled()){
      if(fixedTail){const head=normalizeHead(values,fixedTail);if(head)return head;}
      const wide=wideDecimalSum(values);if(wide)return wide;
    }
    if (limit !== MAX_TERMS) return uncached_normalize(values, limit);
    if(settlementDepth&&WIS.Core.Amount?.enabled()&&Array.isArray(values)){
      if(!values.length)return [];
      if(values.length===1){
        const text=values[0];
        if(typeof text==='string'&&text.length<=160&&ordinaryWord.test(text))return [text];
      }else if(values.length<=3){
        const run=shortRun(values);
        if(run)return run;
      }
    }
    const cache = injectedCache;
    return cache ? cache.get('normalize', values, normalizeCached) : uncached_normalize(values);
  }
  // Use the cached spelling when available. A private scaled coefficient
  // can be thousands of digits wide and need only an integer width test.
  function coefficientFits(word,places,signed){
    const sign=word.c<0n?1:0;
    if(word.c===word._originalC||places>BigInt(2*MAX_DIGITS)||word.c>-10000000000000000n&&word.c<10000000000000000n){
      const length=word.c===word._originalC?word._coefficientLength:String(word.c).length;
      return BigInt(length-(signed?0:sign))<=places;
    }
    const digits=places-(signed?BigInt(sign):0n);
    return digits>0n&&(sign?-word.c:word.c)<10n**digits;
  }
  function mergeDecimalWords(words) {
    words.sort((a,b) => a.e<b.e?-1:a.e>b.e?1:0);
    const merged = [];
    for (const word of words) {
      const last = merged[merged.length-1];
      const gap = last ? word.e-last.e : 0n;
      if (last && gap <= BigInt(MAX_DIGITS) &&
          coefficientFits(word,BigInt(MAX_DIGITS*2)-gap,true)) {
        last.c += word.c * (injectedCache?.pow10(gap) ?? 10n ** gap);
        if (!last.c) merged.pop();
      } else if (last && !coefficientFits(last,gap,false)) {
        // The coefficients overlap but cannot fit in one local word. Cancel
        // their common digits exactly, without allocating across exponent gaps.
        return mergeDecimalWords(decimalBlocks(words));
      } else merged.push({...word});
    }
    return merged;
  }
  // Private successive decimal scales for an adaptive training curve. Carry
  // at exactly the same points as Amount.multiply, subtract and add. Only
  // the last balances escape, as fresh ordinary words for a full readback.
  function decimalStepLedger(input) {
    if(!Array.isArray(input)||input.length<2||input.length>24||
       input.some(w=>typeof w!=='string'||!/^\d+e-?\d{1,7}$/.test(w)))throw new LedgerError("分段战力输入无效");
    let stock=input.map(exactWord).sort((a,b)=>a.e<b.e?-1:a.e>b.e?1:0),gain=[];
    const normalize=words=>mergeDecimalWords(words).filter(w=>w.c);
    const limit=10n**BigInt(2*MAX_DIGITS);
    // At most 96 words enter any addition, below the 128-word page limit.
    // Distinct positions keep the same stable sort within either operand.
    const valid=rows=>rows.length>0&&rows.length<=48&&rows.every((w,i)=>
      w.c<limit&&w.c> -limit&&(!i||w.e>rows[i-1].e));
    const store=rows=>rows.map(wordText).sort((a,b)=>project(b).abs().cmp(project(a).abs()));
    return {
      step(factorText){
        if(typeof factorText!=='string'||!/^[1-9]\d{0,23}e\d{1,7}$/.test(factorText))return false;
        const factor=exactWord(factorText);
        if(!factor||factor.c<=0n||factor.e<2200n||factor.e>10000000n||!valid(stock))return false;
        // SignedLedger.scale normalizes the product before Amount reads it.
        const scaled=normalize(stock.map(({c,e})=>({c:c*factor.c,e:e+factor.e})));
        if(!valid(scaled))return false;
        const next=normalize(scaled);
        // Shared words can be stripped before subtraction. Keep such a
        // boundary on the original path, including its exact grouping.
        if(!valid(next)||next.some(a=>stock.some(b=>a.e===b.e&&a.c===b.c)))return false;
        const change=normalize(next.concat(stock.map(({c,e})=>({c:-c,e}))));
        if(!valid(change))return false;
        const total=gain.length?normalize(gain.concat(change)):change;
        if(!valid(total))return false;
        stock=next;gain=total;
        return true;
      },
      finish:()=>[store(stock),store(gain)]
    };
  }
  function decimalBlocks(words) {
    const width=BigInt(MAX_DIGITS*2), radix=10n**width, blocks=new Map();
    for (const {c,e} of words) {
      const offset=(e%width+width)%width;
      let index=(e-offset)/width, digits=c*10n**offset;
      while (digits) {
        blocks.set(index,(blocks.get(index)||0n)+digits%radix);
        digits/=radix; index++;
      }
    }
    const indices=[...blocks.keys()].sort((a,b)=>a<b?-1:a>b?1:0), result=[];
    for (let i=0;i<indices.length;i++) {
      const index=indices[i], digits=blocks.get(index), carry=digits/radix;
      const remainder=digits%radix;
      if (remainder) {
        const text=String(remainder), coefficient=text.slice(0,text.length-trailingZeroCount(text));
        result.push({c:BigInt(coefficient),e:index*width+BigInt(text.length-coefficient.length)});
      }
      if (carry) {
        const next=index+1n;
        if (!blocks.has(next)) indices.splice(i+1,0,next);
        blocks.set(next,(blocks.get(next)||0n)+carry);
      }
    }
    return result;
  }
  // Two short coefficients fit in one carry group through MAX_DIGITS.
  // Beyond it they cannot overlap. With <=12 exponent digits, Decimal
  // projection preserves their magnitude order even at the largest gap.
  function shortDecimalSum(values){
    if(values.length!==1)return decimalSum(values,false);
    // One word needs no carry. Copy its coefficient digits exactly,
    // including trailing zeros. Only the <=12 digit exponent is numeric.
    const text=values[0];
    if(typeof text!=='string'||text.length>64)return null;
    if(/^-?[1-9]\d*e(?:0|-?[1-9]\d{0,11})$/.test(text))return [text];
    const match=/^(-?)(\d+)(?:\.(\d*))?(?:e([+-]?\d{1,12}))?$/i.exec(text);
    if(!match)return null;
    const fraction=match[3]||'',digits=(match[2]+fraction).replace(/^0+/,'');
    return digits?[match[1]+digits+'e'+(Number(match[4]||0)-fraction.length)]:[];
  }
  // The projection residual has two known decimal operands. Limit the
  // aligned coefficient to 2048 digits and delegate wider inputs as usual.
  function projectionDifference(values){
    return values.length===2?decimalSum(values,true):null;
  }
  const carryPowers=Array.from({length:161},(_,i)=>10n**BigInt(i));
  function decimalSum(values,projection){
    if(values.length<1||values.length>2)return null;
    let c=0n,e=0n;
    for(const text of values){
      if(typeof text!=='string'||text.length>(projection?1024:64))return null;
      const initial=text.charCodeAt(text[0]==='-'?1:0);
      if(initial<48||initial>57||!/^-?\d+(?:\.\d*)?(?:e[+-]?\d{1,12})?$/i.test(text))return null;
      const w=exactWord(text);
      if(!w.c)continue;
      if(!c){c=w.c;e=w.e;continue;}
      const gap=e-w.e;if(projection&&(gap>1023n||gap< -1023n))return null;
      if(gap>BigInt(MAX_DIGITS))return [String(c)+'e'+String(e),w._canonical];
      if(gap< -BigInt(MAX_DIGITS))return [w._canonical,String(c)+'e'+String(e)];
      if(gap>0n){c=c*(gap<=160n?carryPowers[Number(gap)]:10n**gap)+w.c;e=w.e;}
      else if(gap<0n)c+=w.c*(gap>=-160n?carryPowers[-Number(gap)]:10n**(-gap));
      else c+=w.c;
    }
    return c?[String(c)+'e'+String(e)]:[];
  }
  // Repeated late-game credits frequently cancel against their own
  // displayed head. The general ledger groups these exact opaque atoms
  // by canonical magnitude. Integral layer-two exponents use decimal words.
  // In this range adjacent canonical tower exponents m differ by at
  // least 1e-17. For |m| >= 20, the signed base-10 orders of
  // adjacent towers differ by >2000. Neither
  // 32 counts of at most 256 digits (< 10^258 in total) nor a
  // 512-digit decimal at |exponent| < 10^12 can bridge the gap.
  // Retain the narrow parser contract for callers testing short literals.
  function shortTowerSum(values){return groupTowers(values,false);}
  function settlementTowerSum(values){return groupTowers(values,true);}
  const shortTowerKey=Symbol(),wideTowerKey=Symbol();
  const shortResidual=/^-?[1-9]\d{0,127}e(?:0|-?[1-9]\d{0,11})$/;
  const wideResidual=/^-?[1-9]\d{0,511}e(?:0|-?[1-9]\d{0,11})$/;
  const narrowTower=/^-?ee(-?[2-9]\d\.\d{1,17})(?:\*([1-9]\d{0,63}))?$/;
  const wideTower=/^-?ee(-?[2-9]\d\.\d{1,17})(?:\*([1-9]\d{0,255}))?$/;
  function groupTowers(values,wide){
    if(!values.length||values.length>(wide?32:12))return null;
    const residual=wide?wideResidual:shortResidual,tower=wide?wideTower:narrowTower;
    // Only a private arithmetic scope can reuse a validated signed parse.
    // Keep the two repetition limits separate. Never cache a sum or its array.
    let parsed,decimal=null,first,firstCount,firstText,second,secondCount,secondText,groups=null;
    for(const raw of values){
      if(typeof raw!=='string'||raw.length>(wide?528:160))return null;
      const start=raw[0]==='-'?1:0;
      if(raw[start]!=='e'){
        if(decimal!==null||!residual.test(raw))return null;
        decimal=raw;continue;
      }
      if(parsed===undefined)parsed=WIS.Core.CertifiedRankMath?.hasMemoScope?.()&&WIS.Core.Amount?.enabled()
        ? WIS.Core.RankExact.memo(wide?wideTowerKey:shortTowerKey) : null;
      const hit=parsed?.get(raw);
      let mag,signed;
      if(hit){mag=hit.mag;signed=hit.signed;}
      else{
        const m=tower.exec(raw);
        if(!m)return null;
        mag=Number(m[1]);
        if(Math.abs(mag)<20||String(mag)!==m[1])return null;
        const n=m[2]?BigInt(m[2]):1n;
        signed=start?-n:n;
        if(parsed&&parsed.size<256)parsed.set(raw,Object.freeze({mag,signed}));
      }

      // The two signed endpoints of a posting fit in registers. Keep
      // descending order without a map, a key array or a comparison sort.
      const spelling=raw.endsWith('*1')?raw.slice(0,-2):raw;
      if(first===undefined){first=mag;firstCount=signed;firstText=spelling;continue;}
      if(!groups){
        if(first===mag){firstCount+=signed;firstText=null;continue;}
        if(second===undefined){
          if(mag>first){second=first;secondCount=firstCount;secondText=firstText;first=mag;firstCount=signed;firstText=spelling;}
          else{second=mag;secondCount=signed;secondText=spelling;}
          continue;
        }
        if(second===mag){secondCount+=signed;secondText=null;continue;}
        groups=new Map();groups.set(first,firstCount);groups.set(second,secondCount);
      }
      groups.set(mag,(groups.get(mag)||0n)+signed);
    }
    if(first===undefined)return null;
    if(second===undefined&&decimal===null){
      if(!firstCount)return [];
      return [firstText||towerText(first,firstCount)];
    }
    const result=[];
    if(groups){
      for(const mag of [...groups.keys()].sort((a,b)=>b-a))
        decimal=appendTower(result,mag,groups.get(mag),null,decimal);
    }else{
      decimal=appendTower(result,first,firstCount,firstText,decimal);
      if(second!==undefined)decimal=appendTower(result,second,secondCount,secondText,decimal);
    }
    if(decimal)result.push(decimal);
    return result;
  }
  function towerText(mag,n){
    const count=n<0n?-n:n;
    return (n<0n?'-ee':'ee')+mag+(count===1n?'':'*'+count);
  }
  // A validated unmerged term keeps its canonical spelling. Only merged
  // signed counts need another integer and magnitude conversion.
  function appendTower(result,mag,n,text,decimal){
    if(!n)return decimal;
    if(mag<0&&decimal){result.push(decimal);decimal=null;}
    result.push(text||towerText(mag,n));
    return decimal;
  }
  function countedTowerSum(values) {
    if(values.length<1||values.length>2)return null;
    let base,count=0n;
    for(const raw of values){
      if(typeof raw!=='string'||raw.length>64)return null;
      const match=/^(-?)(ee-?\d{2,3}\.\d{1,17})(?:\*([1-9]\d{0,23}))?$/.exec(raw);
      if(!match||base!==undefined&&match[2]!==base)return null;
      base=match[2];
      const n=BigInt(match[3]||1);
      count+=match[1]?-n:n;
    }
    const value=project(base);
    if(value.layer!==2||Number.isInteger(value.mag)||String(value)!==base)return null;
    if(!count)return [];
    const magnitude=count<0n?-count:count;
    return [(count<0n?'-':'')+base+(magnitude===1n?'':'*'+magnitude)];
  }
  function uncached_normalize(values, limit = MAX_TERMS) {
    if(limit>=1&&Array.isArray(values)&&WIS.Core.Amount?.enabled()){
      const short=shortDecimalSum(values)||settlementTowerSum(values)||countedTowerSum(values);
      if(short&&short.length<=limit)return short;
    }
    const words = [], opaque = new Map();
    for (const raw of values) {
      const item = counted(raw), text = item.term;
      if(page(text)){
        const negative=text.startsWith('-'),key=negative?text.slice(1):text;
        opaque.set(key,(opaque.get(key)||0n)+(negative?-1n:1n)*item.count);continue;
      }
      const word=exactWord(text);
      // mergeDecimalWords copies the accumulator before changing it.
      // Until then a unit multiplicity can borrow the immutable parse.
      if (word) {
        if(word.c!==0n)words.push(item.count===1n?word:{c:word.c*item.count,e:word.e});
      }
      else {
        // Do not round away exact decimal words that exceed our local capacity.
        if (/^-?\d+(?:\.\d*)?(?:e[+-]?\d+)?$/i.test(text))
          throw new LedgerError("宝物账本十进制词项超过安全容量，操作未提交");
        const value = project(text);
        if (!value.isFinite() || value.isNan()) throw new LedgerError("宝物账本包含非法数值");
        if (!value.eq(0)) {
          const key = String(value.abs());
          const finiteWord=exactWord(String(value));
          if(finiteWord){words.push(item.count===1n?finiteWord:{c:finiteWord.c*item.count,e:finiteWord.e});continue;}
          // Exact integer logarithms fit a sparse exponent (ee1000 requires
          // 1001 exponent digits, not 10^1000 digits of the value). Larger
          // towers stay as layer atoms and use dominance bounds below.
          if(value.layer===2&&Number.isSafeInteger(value.mag)&&Math.abs(value.mag)<=4000){
            words.push({c:BigInt(value.sign)*item.count,e:(value.mag<0?-1n:1n)*10n**BigInt(Math.abs(value.mag))});continue;
          }
          opaque.set(key, (opaque.get(key) || 0n) + BigInt(value.sign) * item.count);
        }
      }
    }
    const merged = mergeDecimalWords(words);
    const result = [...merged.filter(w=>w.c!==0n).map(wordText), ...Array.from(opaque, ([term, count]) => {
      if (count === 0n) return null;
      const magnitude = count < 0n ? -count : count;
      if (String(magnitude).length > MAX_DIGITS) throw new LedgerError("账本重复次数超过安全容量，输入保留");
      return `${count < 0n ? "-" : ""}${repeatWord(term,magnitude)}`;
    }).filter(Boolean)];
    if(result.some(t=>/^-?@sum:/.test(t))&&exactSign(result)===0)return [];
    if (result.length > limit) {
      const error=new LedgerError("宝物账本残差层数超过安全容量，操作未提交");
      error.code='ledger-capacity';error.terms=result;throw error;
    }
    // One projection per word, not two parses on every sort comparison.
    return result.map(text=>({text,magnitude:project(text).abs()}))
      .sort((a,b)=>b.magnitude.cmp(a.magnitude)).map(item=>item.text);
  }
  function value(terms) { return terms.reduceRight((sum,t)=>sum.add(project(t)), ZERO); }
  function safeNormalize(values,limit=MAX_TERMS) {
    try{return normalize(values,limit);}catch(error){
      if(error.code!=='ledger-capacity')throw error;
      let words=error.terms;
      // Lossless interval compression: the exact children remain available
      // for refinement. MAX_TERMS still bounds every active normalization;
      // no discarded tail, guessed sign, or enlarged flat ledger.
      while(words.length>limit){
        words.sort((a,b)=>pageDepth(a)-pageDepth(b));
        const size=Math.min(64,words.length);
        words=[packPage(words.slice(0,size)),...words.slice(size)];
      }
      return normalize(words,limit);
    }
  }
  // Sparse base-10 blocks: work is proportional to represented digits/terms,
  // never to the exponent. Signed carries cancel exactly without filling gaps.
  // This also handles overlapping words which cannot fit one local coefficient.
  function exactSign(values) {
    const proof=decimalDominance(values);if(proof!==null)return proof;
    const blocks=new Map(),base=blockBase;
    const put=(e,c)=>blocks.set(e,(blocks.get(e)||0n)+c);
    if(!values.some(largePage)){
      if(!addBlocks(values,put))return null;
    }else for(const raw of values){
      const archive=largePage(raw)?summaries.get(raw):null;
      if(archive?.blocks){
        for(const [q,c] of archive.blocks)put(q,c);
      }else if(archive){
        const parts=new Map();
        if(!addBlocks([raw],(q,c)=>parts.set(q,(parts.get(q)||0n)+c)))return null;
        for(const [q,c] of parts)put(q,c);
        if(parts.size<=512)remember(raw,archive.bound,parts);
      }else if(!addBlocks([raw],put))return null;
    }
    const keys=[...blocks.keys()].sort((a,b)=>a<b?-1:a>b?1:0);
    let leading=0n;
    for(let i=0;i<keys.length;i++){
      const e=keys[i],c=blocks.get(e),carry=c/base,remainder=c%base;
      if(remainder)leading=remainder;
      if(carry){const next=e+1n;if(!blocks.has(next))keys.splice(i+1,0,next);put(next,carry);}
    }
    return leading<0n?-1:leading>0n?1:0;
  }
  const blockWidth=256n,blockBase=10n**blockWidth;
  function addBlocks(values,put){
    for(const raw of expand(values)){
      const item=counted(raw),w=exactWord(item.term);
      if(!w)return false;
      let q=w.e/blockWidth,r=w.e%blockWidth;if(r<0n){q--;r+=blockWidth;}
      let c=w.c*item.count*10n**r;
      while(c){put(q,c%blockBase);c/=blockBase;q++;}
    }
    return true;
  }
  // Cache only complete top-level decimal pages. No carry, comparison result,
  // owner or credit is retained. A nested use still goes through expand's
  // depth checks. Signed keys distinguish a page from its additive inverse.
  const summaries=new Map(),summaryLimit=4*1024*1024;
  let summarySize=0;
  const largePage=key=>typeof key==='string'&&key.length>=1024&&key.length<=131072&&/^-?@sum:/.test(key);
  function remember(key,bound,blocks=null){
    const previous=summaries.get(key);
    if(previous){summarySize-=previous.size;summaries.delete(key);}
    const size=key.length+256+(blocks?.size??0)*384;
    while(summarySize+size>summaryLimit||summaries.size>=512){
      const oldest=summaries.keys().next().value;
      summarySize-=summaries.get(oldest).size;summaries.delete(oldest);
    }
    // Do not pin the parent of a nested page sliced from a large file.
    const owned=poolFor(key).entries.get(key)?.owned??JSON.parse(JSON.stringify(key));
    summaries.set(owned,{bound,blocks,size});summarySize+=size;
  }
  const wordCache=new Map(),boundsCache=new Map(),wordOrder=[],boundsOrder=[];
  const wordCapacity=compact?1024:8192,wordLimit=compact?196608:1048576;
  let wordCursor=0,wordCharacters=0,boundsCursor=0;
  function decimalBounds(raw){
    const key=String(raw);
    if(largePage(key)){const saved=summaries.get(key);if(saved)return saved.bound;}
    else if(boundsCache.has(key))return boundsCache.get(key);
    const item=counted(key),children=page(item.term);
    let bound;
    if(children)bound=combineBounds(children.map(decimalBounds));
    else {const w=exactWord(item.term);if(!w)return null;
      const c=w.c*item.count,order=w.e+BigInt((c<0n?-c:c).toString().length);
      bound={p:c>0n?order:null,n:c<0n?order:null,pc:c>0n?1n:0n,nc:c<0n?1n:0n};}
    if(largePage(key)){if(bound)remember(key,bound);return bound;}
    if(key.length>8192)return bound;
    if(boundsCache.size>=8192){
      boundsCache.delete(boundsOrder[boundsCursor]);boundsOrder[boundsCursor]=key;
      boundsCursor=(boundsCursor+1)%8192;
    }else boundsOrder.push(key);
    boundsCache.set(key,bound);return bound;
  }
  function combineBounds(rows){
    if(rows.some(r=>r===null))return null;
    const max=(a,b)=>a===null?b:b===null?a:a>b?a:b;
    return rows.reduce((a,b)=>({p:max(a.p,b.p),n:max(a.n,b.n),pc:a.pc+b.pc,nc:a.nc+b.nc}),{p:null,n:null,pc:0n,nc:0n});
  }
  function decimalDominance(values){
    const b=combineBounds(values.map(decimalBounds));if(!b)return null;
    if(!b.pc&&!b.nc)return 0;if(!b.nc)return 1;if(!b.pc)return -1;
    // Largest positive >= 10^(p-1); every opposing word < 10^n.
    // These are exact integer-exponent bounds, without floating log estimates.
    if(b.p-1n>=b.n+BigInt(String(b.nc).length))return 1;
    if(b.n-1n>=b.p+BigInt(String(b.pc).length))return -1;
    return null;
  }
  function exactWord(text) {
    // A layer-two spelling cannot match the finite decimal grammar below.
    if(typeof text==='string'&&text.startsWith('ee',text[0]==='-'?1:0))return null;
    const cached=wordCache.get(text);if(cached)return cached;
    let c,e,width,canonical;
    // The short canonical writer preserves every coefficient zero and
    // never emits a positive exponent sign or leading exponent zero.
    // Both widths are below the full decoder's independent limits.
    if(typeof text==='string'&&text.length<=64&&/^-?[1-9]\d*e(?:0|-?[1-9]\d{0,11})$/.test(text)){
      width=text.indexOf('e');c=BigInt(text.slice(0,width));e=BigInt(text.slice(width+1));canonical=text;
    }else{
      const spelling=decimalSpelling(String(text));
      const m=/^(-?)(\d+)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(spelling);
      if(!m)return null;
      if(m[2].length+(m[3]||'').length>8192||(m[4]||'').length>4096)
        throw new LedgerError('账本词项文本超过局部安全容量，输入保留');
      c=BigInt(m[1]+m[2]+(m[3]||''));e=BigInt(m[4]||0)-BigInt((m[3]||'').length);
      const coefficient=String(c);
      width=coefficient.length;canonical=coefficient+'e'+e;
    }
    const result={c,e,_originalC:c,_originalE:e,_coefficientLength:width,_canonical:canonical===text?text:canonical};
    // Bound both the spelling and its canonical representation. Keep FIFO
    // order across multi-entry evictions without scanning Map tombstones.
    if(typeof text!=='string'||text.length>65536)return result;
    const size=text.length+canonical.length;
    while(wordCache.size>=wordCapacity||wordCharacters+size>wordLimit){
      const key=wordOrder[wordCursor];
      wordCharacters-=key.length+wordCache.get(key)._canonical.length;
      wordCache.delete(key);wordOrder[wordCursor]=undefined;
      wordCursor=(wordCursor+1)%wordCapacity;
    }
    wordOrder[(wordCursor+wordCache.size)%wordCapacity]=text;
    wordCache.set(text,result);wordCharacters+=size;return result;
  }
  // Directed fixed-point intervals for the rare true near-cancellation case.
  // All roundoff and the remaining positive Taylor/atanh tails are enclosed.
  // This is local comparison precision, independent of the game's projections.
  const comparisonContexts=new Map();
  let retryGuardDigits=4096;
  function comparisonPrecision(digits){
    if(comparisonContexts.has(digits))return comparisonContexts.get(digits);
    const Q=10n**BigInt(digits),point=n=>[n,n];
    const floor=(a,b)=>{const q=a/b;return a<0n&&a%b?q-1n:q;};
    const ceil=(a,b)=>-floor(-a,b);
    const add=(a,b)=>[a[0]+b[0],a[1]+b[1]],neg=a=>[-a[1],-a[0]],sub=(a,b)=>add(a,neg(b));
    const mul=(a,b)=>{const v=[a[0]*b[0],a[0]*b[1],a[1]*b[0],a[1]*b[1]];
      return [floor(v.reduce((x,y)=>x<y?x:y),Q),ceil(v.reduce((x,y)=>x>y?x:y),Q)];};
    const divideInteger=(a,n)=>[floor(a[0],n),ceil(a[1],n)];
    const div=(a,b)=>{if(b[0]<=0n)throw new LedgerError('比较区间分母非正');
      const v=[floor(a[0]*Q,b[0]),floor(a[0]*Q,b[1]),ceil(a[1]*Q,b[0]),ceil(a[1]*Q,b[1])];
      return [v.reduce((x,y)=>x<y?x:y),v.reduce((x,y)=>x>y?x:y)];};
    const one=point(Q);
    function lnMantissa(a){
      const z=div(sub(a,one),add(a,one)),zz=mul(z,z);let power=z,total=z;
      for(let k=3n;;k+=2n){power=mul(power,zz);const term=divideInteger(power,k);total=add(total,term);
        if(term[1]<=1n){total=[total[0],total[1]+4n];break;}}
      return [2n*total[0],2n*total[1]];
    }
    const ln2=lnMantissa(point(2n*Q));
    function lnInteger(n){if(n===1n)return point(0n);
      const k=BigInt(n.toString(2).length-1),a=divideInteger(point(n*Q),2n**k);
      return add(lnMantissa(a),[k*ln2[0],k*ln2[1]]);}
    const ln10=lnInteger(10n);
    function expPositive(a){let halves=0;
      while(a[1]>Q/8n){a=divideInteger(a,2n);halves++;}
      let term=one,total=one;
      for(let k=1n;;k++){term=divideInteger(mul(term,a),k);total=add(total,term);
        if(term[1]<=1n){total=[total[0],total[1]+2n];break;}}
      while(halves--)total=mul(total,total);return total;}
    const exp=a=>a[1]<=0n?div(one,expPositive(neg(a))):a[0]>=0n?expPositive(a)
      :[div(one,expPositive(point(-a[0])))[0],expPositive(point(a[1]))[1]];
    function fixedWord(w){const e=w.e+BigInt(digits);return e>=0n?point(w.c*10n**e)
      :[floor(w.c,10n**(-e)),ceil(w.c,10n**(-e))];}
    const ctx={Q,point,add,sub,mul,div,exp,ln10,lnInteger,fixedWord,logs:new Map()};
    if(comparisonContexts.size>=4)comparisonContexts.delete(comparisonContexts.keys().next().value);
    comparisonContexts.set(digits,ctx);return ctx;
  }
  function intervalSign(atoms){
    // Opaque tower logs with a manageable represented coordinate can be
    // refined locally. Higher towers normally have already proved dominance.
    let extra=0,reciprocalExtra=0,largestCountDigits=0,anchorLogLower=0;
    const reciprocalTerms=new Set();
    for(const raw of atoms){
      const item=counted(raw);if(exactWord(item.term))continue;
      const v=project(item.term).abs();if(v.layer!==2||Math.abs(v.mag)>8192)return null;
      if(v.mag<0){
        reciprocalTerms.add(raw);
        reciprocalExtra=Math.max(reciprocalExtra,Math.ceil(-v.mag));
        largestCountDigits=Math.max(largestCountDigits,String(item.count).length);
      }else{
        extra=Math.max(extra,Math.ceil(v.mag));
        // Exact small integer lower bound for log10 of this tower.
        anchorLogLower=Math.max(anchorLogLower,10**Math.min(12,Math.floor(v.mag)));
      }
    }
    // A reciprocal atom has magnitude <1 even when its coordinate is huge.
    // If its entire multiplicity is below the last precision window of a
    // proven anchor, reserve one outward unit for it in every trial.
    const skipReciprocals=reciprocalTerms.size>0&&anchorLogLower>extra+retryGuardDigits+largestCountDigits+1;
    if(!skipReciprocals)extra=Math.max(extra,reciprocalExtra);
    const precisions=[80,160,320,640,1280,2560,4096];
    for(let p=8192;p<=retryGuardDigits;p*=2)precisions.push(p);
    for(const guards of precisions){
      const c=comparisonPrecision(extra+guards),logs=[];
      let tinyPositive=0n,tinyNegative=0n;
      for(const raw of atoms){const item=counted(raw),w=exactWord(item.term);
        if(skipReciprocals&&reciprocalTerms.has(raw)){
          if(item.term.startsWith('-'))tinyNegative++;else tinyPositive++;
          continue;
        }
        const cached=c.logs.get(String(raw));if(cached){logs.push(cached);continue;}
        let log,negative;
        if(w){const coefficient=(w.c<0n?-w.c:w.c)*item.count;if(!coefficient)continue;
          log=c.add(c.point(w.e*c.Q),c.div(c.lnInteger(coefficient),c.ln10));negative=w.c<0n;
        }else{
          const value=project(item.term),m=exactWord(String(Math.abs(value.mag)));
          const magnitude=c.exp(c.mul(c.fixedWord(m),c.ln10));
          // A negative layer-two coordinate represents a reciprocal tower.
          const exponent=value.mag<0?[-magnitude[1],-magnitude[0]]:magnitude;
          log=c.add(exponent,c.div(c.lnInteger(item.count),c.ln10));negative=value.sign<0;
        }
        const row={log,negative};logs.push(row);
        if(c.logs.size>=8192)c.logs.delete(c.logs.keys().next().value);c.logs.set(String(raw),row);
      }
      if(!logs.length)return 0;
      const anchor=logs.reduce((a,r)=>a>r.log[1]?a:r.log[1],logs[0].log[1]);
      let sum=[-tinyNegative,tinyPositive];
      for(const row of logs){const delta=c.sub(row.log,c.point(anchor));
        // Each term below the precision window contributes strictly < 1 ulp.
        const value=delta[1]<-BigInt(extra+guards)*c.Q?[0n,1n]:c.exp(c.mul(delta,c.ln10));
        sum=c.add(sum,row.negative?[-value[1],-value[0]]:value);
      }
      if(sum[0]>0n)return 1;if(sum[1]<0n)return -1;
    }
    return null;
  }
  // Pages have immutable children and signed inversions have their own
  // children. Cache only flat page summaries, never a balance or a verdict.
  const towerPages=new WeakMap(),towerCountLimit=10n**BigInt(MAX_DIGITS);
  function collectTowers(terms,depth=0){
    if(depth>32)return null;
    const towers=new Map();
    let leaves=0;
    function add(mag,count){
      const total=(towers.get(mag)??0n)+count;
      if(total>=towerCountLimit||total<=-towerCountLimit)return false;
      towers.set(mag,total);
      return true;
    }
    let flat=true;
    for(const raw of terms){
      const children=page(raw);
      if(children){
        flat=false;
        let part=towerPages.get(children);
        if(!part){
          part=collectTowers(children,depth+1);
          if(!part)return null;
          if(part.flat&&Object.isFrozen(children))towerPages.set(children,part);
        }
        leaves+=part.leaves;
        if(leaves>65536)return null;
        for(const [mag,count]of part.towers)if(!add(mag,count))return null;
        continue;
      }
      if(++leaves>65536)return null;
      const {term,count}=counted(raw);
      if(/^-?ee-?\d+(?:\.\d+)?$/.test(term)){
        const value=project(term);
        if(value.layer!==2||!Number.isFinite(value.mag))return null;
        if(value.mag>=0&&!add(value.mag,value.sign<0?-count:count))return null;
      }else if(term.length>8192||!(/^-?\d+(?:\.\d*)?(?:e[+-]?\d{1,18})?$/i.test(term))){
        return null;
      }
    }
    return {leaves,towers,flat};
  }
  // Gross receipts can contain thousands of decimal words on both sides of
  // a cancelled tower. Prove a dominant remaining tower before aligning them.
  function dominantTower(terms) {
    const summary=collectTowers(terms);
    if(!summary)return null;
    const {towers}=summary;
    let p=0,n=0;
    for(const [mag,count]of towers){
      if(count>0n)p=Math.max(p,mag);
      if(count<0n)n=Math.max(n,mag);
    }
    // log10(ee20) = 10^20. A gap of 1e-12 at that threshold
    // separates the log10 values by over 10^8, well above 2048
    // multiplicity digits and 65536 leaves. Decimal orders < 10^19.
    if(Math.max(p,n)<20||Math.abs(p-n)<1e-12)return null;
    return p>n?1:-1;
  }
  function archivedTowerSign(terms,limit){
    if(terms.length<32||!terms.some(t=>/^-?@sum:/.test(t)))return null;
    const math=WIS.Core.CertifiedRankMath;
    const memo=math?.isWorkActive()?math.memo('signed-archive-towers'):null;
    const bucket=memo?.get(terms.length);
    if(bucket)for(const row of bucket){
      if(row.limit===limit&&row.words.every((word,i)=>word===terms[i]))return row.sign;
    }
    const sign=dominantTower(terms);
    if(sign!==null&&memo&&(!bucket||bucket.length<8)){
      const size=terms.reduce((n,t)=>n+t.length,0);
      const used=memo.get('characters')??0;
      if(used+size<=131072){
        const rows=bucket||[];
        rows.push({limit,words:terms.slice(),sign});
        if(!bucket)memo.set(terms.length,rows);
        memo.set('characters',used+size);
      }
    }
    return sign;
  }
  function sign(terms, limit = MAX_TERMS) {
    if(limit>=1&&Array.isArray(terms)&&WIS.Core.Amount?.enabled()){
      const short=settlementTowerSum(terms);
      if(short&&short.length<=limit)return !short.length?0:short[0][0]==='-'?-1:1;
    }
    terms = safeNormalize(terms, limit);
    if (!terms.length) return 0;
    // Normalization has already validated atoms and removed exact zeros. A
    // one-sided sum needs no sparse BigInt alignment or logarithm interval.
    // Archive pages may contain mixed signs, so they still use full refinement.
    if(!terms.some(t=>/^-?@sum:/.test(t))){
      if(terms.every(t=>!String(t).startsWith('-')))return 1;
      if(terms.every(t=>String(t).startsWith('-')))return -1;
    }
    const exact=exactSign(terms);if(exact!==null)return exact;
    const tower=archivedTowerSign(terms,limit);if(tower!==null)return tower;
    const refined=safeNormalize([...expand(terms)],limit);
    const atoms=[...expand(refined)];
    if(!atoms.length)return 0;
    const positive=atoms.filter(t=>!t.startsWith('-')),negative=atoms.filter(t=>t.startsWith('-'));
    if(!positive.length)return -1;if(!negative.length)return 1;
    // Cancel equal represented tower atoms before any projection. Distinct
    // tower magnitudes are ordered using the vendor's layer/magnitude model.
    // Comparing the largest atom against an upper bound for ALL opponents
    // proves the sign; it never assumes that the first approximate sum wins.
    const bound=side=>side.map(t=>project(t).abs()).sort((a,b)=>b.cmp(a));
    const p=bound(positive),n=bound(negative);
    if(positive.length===1&&negative.length===1){
      const a=counted(positive[0]),b=counted(negative[0]);
      if(a.count===b.count&&!exactWord(a.term)&&!exactWord(b.term)){
        const cmp=project(a.term).abs().cmp(project(b.term).abs());if(cmp)return cmp;
      }
    }
    const dominates=(a,b)=>{
      if(!a.gt(b[0]))return false;
      const ratio=a.log10().sub(b[0].log10());
      // Four decimal guard orders bound projection/addition roundoff. Near
      // cancellation falls through to exact decimal blocks, not a sign guess.
      return ratio.gt(BN(b.length).log10().add(4));
    };
    // Outside the local logarithm domain, canonical layer spacing dwarfs all
    // bounded integer coefficients. A magnitude gap still must be proved;
    // equal projections never choose a sign here.
    if(dominates(p[0],n))return 1;if(dominates(n[0],p))return -1;
    // Refine only genuine near cancellation. Building thousands of BigInt
    // logarithm digits before this already-proven bound can block a tick for
    // seconds after a high batch, despite an obvious dominant sign.
    const refinedSign=intervalSign(atoms);if(refinedSign!==null)return refinedSign;
    const error=new LedgerError('账本区间包含零，需要精确抵消或批量边界恢复');
    error.code='signed-interval';error.interval={low:negative.slice(),high:positive.slice(),representation:'exact signed word sums'};
    error.recoverable=true;
    throw error;
  }
  const negateWord=t=>String(t).startsWith("-")?String(t).slice(1):"-"+t;
  const negate=terms=>terms.map(negateWord);
  const add = (terms, amount, limit = MAX_TERMS) => normalize([...terms, ...amount], limit);
  const subtract = (terms, amount, limit = MAX_TERMS) => add(terms, negate(amount), limit);
  const compare = (terms, amount, limit = MAX_TERMS) => sign(safeNormalize([...terms,...negate(amount)],limit),limit);
  const bounded = limit => Object.freeze({ project, value, normalize: t => safeNormalize(t,limit), sign: t => sign(t,limit), add: (a,b) => safeNormalize([...a,...b],limit), subtract: (a,b) => safeNormalize([...a,...negate(b)],limit), compare: (a,b) => compare(a,b,limit) });
  function scale(terms, factor) {
    const f = exactWord(String(factor));
    return normalize(terms.map(t=>{
      const children=page(String(t));
      if(children)return packPage(scale(children,factor));
      const item=counted(t),w = exactWord(item.term);
      if (w && f) {
        const c=w.c*f.c*item.count,e=w.e+f.e;
        if(c.toString().replace(/^-/,"").length>8192 || String(e).length>4096)
          throw new LedgerError("宝物账本精确乘积超过安全容量，操作未提交");
        return wordText({c,e});
      }
      if(f&&f.e>=0n&&f.e<=4096n){
        const n=f.c*10n**f.e;
        if(!n)return '0';
        return repeatWord(n<0n?negate([String(t)])[0]:String(t),n<0n?-n:n);
      }
      const termValue=project(t), factorValue=project(factor), product=termValue.mul(factorValue);
      if (!product.isFinite() || product.isNan() || (!termValue.eq(0) && !factorValue.eq(0) && product.eq(0)))
        throw new LedgerError("宝物账本乘积无法表示，操作未提交");
      return String(product);
    }));
  }
  // Exact reduced fractions of represented decimal inputs. No reciprocal expansion,
  // expression chain or per-award denominator accumulation. The separate bound
  // accommodates an existing 4096-digit word plus its decimal place alignment.
  const FRACTION_DIGITS=8192;
  const gcd=(a,b)=>{a=a<0n?-a:a;b=b<0n?-b:b;while(b){const r=a%b;a=b;b=r;}return a;};
  function fraction(n,d=1n,reduced=false) {
    if(d===0n) throw new LedgerError("奖励进度分母为零");
    if(d<0n){n=-n;d=-d;}
    if(!reduced){const g=gcd(n,d);n/=g;d/=g;}
    if(n.toString().length>FRACTION_DIGITS || d.toString().length>FRACTION_DIGITS)
      throw new LedgerError("奖励进度分式超过安全容量，输入保留");
    return {n,d};
  }
  function fromDecimal(raw) {
    const w=decimalWord(String(raw));
    if(!w || Math.abs(w.e)>FRACTION_DIGITS) throw new LedgerError("奖励进度分式无法精确表示此数值");
    return w.e>=0 ? fraction(w.c*10n**BigInt(w.e)) : fraction(w.c,10n**BigInt(-w.e));
  }
  const plus=(a,b)=>{const g=gcd(a.d,b.d),n=a.n*(b.d/g)+b.n*(a.d/g),h=gcd(n,g);
    return fraction(n/h,(a.d/g)*(b.d/h),true);};
  const times=(a,b)=>{const g=gcd(a.n,b.d),h=gcd(b.n,a.d);return fraction((a.n/g)*(b.n/h),(a.d/h)*(b.d/g),true);};
  const minus=(a,b)=>plus(a,{n:-b.n,d:b.d});
  const quotient=(a,b)=>times(a,fraction(b.d,b.n,true));
  const fromWords=words=>words.reduce((a,w)=>plus(a,fromDecimal(w)),fraction(0n));
  const creditCache=new WeakMap();
  // A validated fraction may follow an exact in-memory domain copy. The
  // source words are checked every time: edits and imported JSON must validate.
  const cachedCredit=c=>{const v=creditCache.get(c);return v&&v.n===c.n&&v.d===c.d?v:null;};
  const cacheCredit=(c,value)=>{const entry={n:c.n,d:c.d,value:Object.freeze(value)};creditCache.set(c,entry);return entry.value;};
  const readCredit=c=>cachedCredit(c)?.value || cacheCredit(c,fraction(BigInt(c.n),BigInt(c.d)));
  function inheritCredit(source,target) {
    if(!source||!target)return;
    const entry=cachedCredit(source);
    if(entry&&source.n===target.n&&source.d===target.d)creditCache.set(target,entry);
  }
  const Credit=Object.freeze({fraction,fromDecimal,fromWords,plus,minus,times,quotient,
    compare:(a,b)=>{const v=a.n*b.d-b.n*a.d;return v>0n?1:v<0n?-1:0;},
    floor:a=>a.n>=0n?a.n/a.d:(a.n-a.d+1n)/a.d,
    read:readCredit,inherit:inheritCredit,actual:c=>times(readCredit(c),fromDecimal(c.unit)),
    value:a=>project(String(a.n)).div(project(String(a.d))),
    store:(a,unit)=>{const c={version:1,n:String(a.n),d:String(a.d),unit:String(unit)};cacheCredit(c,a);return c;},
    limit:FRACTION_DIGITS});
  function integer(amount) {
    if (!(typeof amount === "number" || typeof amount === "string" || amount instanceof Decimal) ||
        (typeof amount === "string" && !amount.trim())) throw new LedgerError("宝物数量必须是有效非负整数");
    if(typeof amount === "string" && (amount.length>MAX_DIGITS*2 ||
        !/^(?:\+?\d+(?:\.\d*)?(?:e[+-]?\d+)?|e{2,}\+?\d+(?:\.\d+)?|\(e\^\d+\)\+?\d+(?:\.\d+)?)$/i.test(amount.trim())))
      throw new LedgerError("宝物数量格式无效");
    const parsed = project(amount);
    if (!parsed.isFinite() || parsed.isNan() || parsed.lt(0) || !parsed.floor().eq(parsed))
      throw new LedgerError("宝物数量必须是有效非负整数");
    // Inspect decimal input BEFORE Decimal can round a fractional huge value.
    const word=decimalWord(typeof amount === "string" ? amount.trim().replace(/^\+/,"") : String(amount));
    if(word && word.c!==0n && word.e<0) throw new LedgerError("宝物数量不能包含小数");
    return parsed;
  }
  WIS.Core.SignedLedger=Object.freeze({...bounded(MAX_TERMS),setCache,withSettlement,withFundingTail,fundingOrder,parseScalar,shortDecimalSum,shortTowerSum,settlementTowerSum,projectionDifference,trailingZeroCount,integerTrailingZeros,LedgerError,Credit,bounded,scale,integer,safeNormalize,negate,
    strict:Object.freeze({normalize,sign,add,subtract,compare}),decimalStepLedger,exactSign,expand,archiveChildren:page,MAX_TERMS,
    retryPrecision:()=>{retryGuardDigits=Math.min(65536,retryGuardDigits*2);}});
}(window.WIS));

