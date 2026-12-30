(function defineExplorationProgress(WIS) {
  'use strict';
  const B=WIS.Core.BigNum;
  const amountModel=()=>WIS.Core.Amount?.enabled()===true;
  const amountInput=value=>Array.isArray(value)?WIS.Core.Amount.fromParts(0,value):WIS.Core.Amount.from(value);

  const L=()=>WIS.Meta.TreasureLedger;
  const fail=message=>{throw new Error('探寻进度：'+message+'；本帧未提交，输入与时间保留');};
  // Local fixed-point precision grows with the number of digits in the
  // level/exponent. Its 40+ guard digits are spent on this formula chain only.
  // Each cumulative boundary deterministically selects its own precision, so
  // saving, cache eviction and splitting cannot change an earlier boundary.
  function abs(n){return n<0n?-n:n;}
  const precisionCache=new Map();
  function precision(integerDigits=1){
    const digits=Math.max(80,Math.ceil((integerDigits+40)/32)*32);
    if(digits>4096)fail('需求精度超过 4000 位等级的局部容量');
    if(precisionCache.has(digits))return precisionCache.get(digits);
    const DP=BigInt(digits),FP=10n**DP;
    const fixed=text=>{const t=parse(text),e=t.e+DP;if(abs(e)>8192n)fail('高精度常量超出范围');
      return e>=0n?t.c*10n**e:t.c/10n**(-e);};
    const logMantissa=x=>{const z=(x-FP)*FP/(x+FP),zz=z*z/FP;let term=z,sum=z;
      for(let n=3n;n<BigInt(digits*4+32);n+=2n){term=term*zz/FP;const delta=term/n;sum+=delta;if(!delta)break;}
      return 2n*sum;};
    const LN2=logMantissa(2n*FP);
    // Reuse the first normalized mantissa (from LN10) when a coefficient
    // requests it again. One exact value per existing precision context;
    // dynamic logarithm inputs cannot grow this slot or capture player state.
    let firstLnMantissa,firstLnValue;
    function ln(x){if(x<=0n)fail('对数输入无效');let k=0n;
      while(x>=2n*FP){x/=2n;k++;}while(x<FP){x*=2n;k--;}
      const value=x===firstLnMantissa?firstLnValue:logMantissa(x);
      if(firstLnMantissa===undefined){firstLnMantissa=x;firstLnValue=value;}
      return value+k*LN2;}
    const LN10=ln(10n*FP),log=x=>ln(x)*FP/LN10;
    function exp(x){let halves=0;while(abs(x)>FP/8n){x/=2n;halves++;if(halves>20)fail('指数超出局部高精度域');}
      let sum=FP,term=FP;for(let n=1n;n<BigInt(digits*2+64);n++){term=term*x/(FP*n);sum+=term;if(!term)break;}
      while(halves--)sum=sum*sum/FP;return sum;}
    const ctx={DP,FP,LN10,fixed,ln,exp};
    // A high-level demand needs HIGH/BASE, but not the low-level sum or
    // inverse's coefficients. Keep the same expressions and precision; build
    // each constant only when read, within the existing bounded context cache.
    for(const [key,calculate] of Object.entries({
      LOW:()=>(ln(20n*FP)-ln(13n*FP))*FP/LN10,
      HIGH:()=>(ln(5n*FP)-ln(3n*FP))*FP/LN10,
      BASE:()=>log(2000n*FP),LOG15:()=>log(15n*FP/10n)
    }))Object.defineProperty(ctx,key,{enumerable:true,configurable:true,get(){
      const value=calculate();Object.defineProperty(ctx,key,{value,enumerable:true});return value;
    }});
    if(precisionCache.size>=8)precisionCache.delete(precisionCache.keys().next().value);
    precisionCache.set(digits,ctx);return ctx;
  }
  function pack(c,e){
    if(!c)return null;
    const zeros=WIS.Core.SignedLedger.integerTrailingZeros(c);
    if(zeros){c/=10n**zeros;e+=zeros;}
    return String(c)+'e'+String(e);
  }
  function parse(word){const counted=/^(.*?)\*([1-9]\d*)$/.exec(String(word));
    const text=String(counted?counted[1]:word).replace(/^(-?)\./,(_m,sign)=>sign+'0.');
    const m=/^(-?)(\d+)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(text);
    if(!m||m[2].length+(m[3]||'').length>8192||(m[4]||'').length>4096)fail('进度词项格式或容量无效');
    return {c:BigInt((m[1]||'')+m[2]+(m[3]||''))*BigInt(counted?counted[2]:1),e:BigInt(m[4]||0)-BigInt((m[3]||'').length)};}
  function fromLog(log,ctx){const {FP,DP,LN10,exp}=ctx;let exponent=log/FP,tail=log%FP;if(tail<0n){tail+=FP;exponent--;}
    return pack(exp(tail*LN10/FP),exponent-DP);}
  // Pure input conversion is one of the hottest online paths at very high
  // exploration values. Cache only the mathematical conversion, never a
  // settlement/reward result. Keys use Decimal's complete runtime state, not
  // formatted UI text. Returned arrays are copies so callers cannot mutate the
  // cached value. The cache is bounded by both entry count and represented text.
  const INPUT_CACHE_MAX_ENTRIES=64,INPUT_CACHE_MAX_CHARS=256*1024;
  const inputCache=new Map();let inputCacheChars=0;
  const inputKey=v=>`${v.sign}|${v.layer}|${String(v.mag)}`;
  function cachedInput(key){const entry=inputCache.get(key);if(!entry)return null;
    inputCache.delete(key);inputCache.set(key,entry);return entry.words.slice();}
  function rememberInput(key,words){
    const frozen=Object.freeze(words.slice()),chars=key.length+frozen.reduce((n,w)=>n+String(w??'').length,0);
    if(chars>INPUT_CACHE_MAX_CHARS)return words;
    const previous=inputCache.get(key);if(previous){inputCacheChars-=previous.chars;inputCache.delete(key);}
    while(inputCache.size&&(inputCache.size>=INPUT_CACHE_MAX_ENTRIES||inputCacheChars+chars>INPUT_CACHE_MAX_CHARS)){
      const oldest=inputCache.keys().next().value,entry=inputCache.get(oldest);inputCache.delete(oldest);inputCacheChars-=entry.chars;
    }
    inputCache.set(key,{words:frozen,chars});inputCacheChars+=chars;return frozen.slice();
  }
  function input(value){if(amountModel())return WIS.Core.Amount.words(amountInput(value));
    if(/^-?\d+(?:\.\d*)?(?:e[+-]?\d+)?$/i.test(String(value)))return normalize([String(value)]);
    const v=B.BN(value);if(!v.isFinite()||v.sign<0)fail('有效探寻量必须有限非负');if(v.eq(0))return [];
    if(v.layer===0)return normalize([String(v)]);
    if(v.layer>=3||(v.layer===2&&Math.abs(v.mag)>4000))return normalize([String(v)]);
    const key=inputKey(v),hit=cachedInput(key);if(hit)return hit;
    let exponent;const ctx=precision(v.layer===2?Math.ceil(Math.abs(v.mag))+1:1);
    if(v.layer===1)exponent=ctx.fixed(String(v.mag));
    else if(v.layer===2&&Math.abs(v.mag)<=4000)exponent=ctx.exp(ctx.fixed(String(Math.abs(v.mag)))*ctx.LN10/ctx.FP)*(v.mag<0?-1n:1n);
    else return normalize([String(v)]);
    return rememberInput(key,[fromLog(exponent,ctx)]);
  }
  const signed=()=>amountModel()?WIS.Core.AmountLedger:WIS.Core.SignedLedger;
  const normalize=values=>signed().normalize(values);
  const add=(a,b)=>signed().add(a,b);
  const minus=(a,b)=>signed().subtract(a,b);
  const sign=words=>signed().sign(words);
  const compare=(a,b)=>signed().compare(a,b);
  const scale=(a,n,d=1n)=>normalize(a.map(word=>{const t=parse(word);if((t.c*n)%d===0n)return pack(t.c*n/d,t.e);
    // Used only with denominator 2 in the cumulative analytic expression.
    if(d===2n)return pack(t.c*n*5n,t.e-1n);fail('非有限十进制缩放');}));
  function project(words){if(amountModel())return Array.isArray(words)?WIS.Core.AmountLedger.value(words):WIS.Core.Amount.isAmount(words)?WIS.Core.Amount.project(words):B.BN(words);if(!Array.isArray(words))return B.BN(words);return normalize(words).reduceRight((sum,word)=>{if(!/^-?\d/.test(word))return B.add(sum,signed().project(word));const t=parse(word),digits=abs(t.c).toString();
    // A thousand-digit exponent cannot go through the vendor's Number-first
    // scientific string parser. This is a UI/formula projection only; the
    // exact signed word is retained for all requirement/debit decisions.
    const exponent=L().project(String(t.e+BigInt(digits.length-1)));
    const value=B.mul(B.pow10(exponent),B.BN(`${digits[0]}.${digits.slice(1,33)||0}`));
    return B.add(sum,t.c<0n?B.mul(value,-1):value);},B.ZERO);}
  function integer(words){const all=normalize(words);let n=0n;
    for(const w of signed().expand(all)){const t=parse(w);if(t.e<0n||t.e>4096n)fail('等级整数超出可验证范围');n+=t.c*10n**t.e;}
    if(n<0n)fail('等级为负');return n;}
  function logValue(words,ctx=precision()){const {FP,DP,LN10,ln}=ctx;const n=normalize(words);if(sign(n)<=0)fail('累计需求必须为正');
    const t=parse(n.reduce((a,b)=>compare([a],[b])>=0?a:b)),digits=t.c.toString(),head=BigInt((digits+'0'.repeat(Number(DP))).slice(0,Number(DP)+1));
    return (t.e+BigInt(digits.length-1))*FP+ln(head)*FP/LN10;}
  const costCache=new Map();
  function cumulative(n){if(n<0n||String(n).length>4000)fail('需求超过 4000 位等级的局部容量');const key=String(n);if(costCache.has(key))return costCache.get(key);
    let result=[];const ctx=precision(key.length);
    if(n<=10n){for(let k=0n;k<n;k++)result=add(result,[fromLog(ctx.FP+k*ctx.LOW,ctx)]);}
    else result=add(cumulative(10n),minus(scale([fromLog(ctx.BASE+(n-10n)*ctx.HIGH,ctx)],3n,2n),['3000']));
    if(costCache.size>=128)costCache.delete(costCache.keys().next().value);costCache.set(key,result);return result;}
  const F=()=>WIS.Core.FiniteProgress;
  const fresh=()=>({version:2,natural:F().create(10),seize:"0",...(amountModel()?{seizeResidual:[]}:{}),levelResidual:[]});
  const levelWords=s=>L().normalize([s.naturalTreasureLevel??0,...(s.explorationRewards?.levelResidual||[])]);
  const capWords=s=>L().add([s.spiritWorldAscensionUnlocked?20:10],L().scale(L().stock(s,'mysticHeavenSacredTree'),2));
  const belowCap=s=>L().compare(levelWords(s),capWords(s))<0;
  function legacyEnsure(s){
    let p=s.explorationRewards;
    if(p?.version===1)return p;
    if(p?.version!=null&&p.version!==0)fail('不支持的进度版本');
    p={version:1,natural:[],seize:[],levelResidual:[...(p?.levelResidual||[])]};
    // Only the old not-yet-integer exploration remainder was unconsumed by
    // either random judgement. Never reconstruct inputs from lifetime totals.
    const old=L().normalize([s.explorationProgress??0,...(s.explorationProgressResidual||[])]);
    if(L().sign(old)>0){if(s.goldenCoreUnlocked&&belowCap(s))p.natural=normalize(old);
      if(!s.unlockedAchievements?.seizeFoundation)p.seize=normalize(old);}
    s.explorationRewards=p;return p;
  }
  function representedDemand(level) {
    if(WIS.Core.Amount?.isAmount(level)){
      const A=WIS.Core.Amount,n=A.from(level);if(!n.tail.length)return representedDemand(A.project(n));
      return A.compare(n,10)<0?B.mul(10,WIS.Core.AmountFormulas.powerWithExponent(A.from(B.div(1,.65)),n)):B.mul(2000,WIS.Core.AmountFormulas.powerWithExponent(A.from(B.div(1,.6)),A.subtract(n,10)));
    }
    const n=B.BN(level);return n.lt(10)?B.mul(10,B.pow(B.div(1,.65),n))
      :B.mul(2000,B.pow(B.div(1,.6),B.sub(n,10)));
  }
  function demandAt(s) { return representedDemand(amountModel()?WIS.Core.Amount.fromParts(0,levelWords(s)):signed().value(levelWords(s))); }
  function ensure(s) {
    if(s.explorationRewards?.version===2)return s.explorationRewards;
    const p=legacyEnsure(s),natural=project(p.natural),seize=project(p.seize);
    if(natural.lt(0)||seize.lt(0))fail('进度为负');
    s.explorationRewards={version:2,natural:F().create(demandAt(s),natural),
      seize:String(seize),levelResidual:p.levelResidual||[],
      ...(p.approximation?{approximation:{code:p.approximation.code,exactRemainder:false}}:{})};
    return s.explorationRewards;
  }
  function validate(s) {
    const p=ensure(s);F().validate(p.natural);
    if(!B.parseFinite(p.seize)||B.lt(p.seize,0))fail('夺基进度无效');
    if(amountModel())WIS.Core.Amount.field(p,'seize');
    const words=levelWords(s);if(L().sign(words)<0)fail('等级余额为负');
    for(const w of signed().expand(words))L().integer(String(w).replace(/^-/,'').replace(/\*\d+$/,''));return s;
  }
  function naturalQuantityBatch(stock,progress,limit,first,step,estimate){
    const A=WIS.Core.Amount,Fm=WIS.Core.AmountFormulas,available=A.fromParts(0,progress),cap=A.fromParts(0,limit),one=A.from(1),zero=A.from(0);
    const cost=m=>{
      if(A.compare(m,0)===0)return zero;if(A.compare(m,1)===0)return A.from(first);
      const factor=m.tail.length?A.subtract(A.from(Fm.powerWithExponent(A.from(step.exp()),m)),1):A.from(F().geometric.cumulative(B.ONE,step,A.project(m)));
      return m.tail.length?A.divide(A.multiply(first,factor),step.exp().sub(1)):A.multiply(first,factor);
    };
    let lo=zero,hi=A.add(A.from(estimate),one);if(A.compare(hi,cap)>0)hi=cap;
    let price=cost(hi),rounds=0;
    while(A.compare(price,available)<=0&&A.compare(hi,cap)<0){lo=hi;hi=A.scale(hi,2);if(A.compare(hi,cap)>0)hi=cap;price=cost(hi);if(++rounds>64)fail('天材地宝批次未取得有界上界');}
    if(A.compare(price,available)<=0)return {count:hi,cost:price};
    for(let i=0;A.compare(A.subtract(hi,lo),one)>0;i++){
      if(i>=512)fail('天材地宝相邻批次超出认证容量');
      const mid=A.integerPart(A.scale(A.add(lo,hi),.5)),next=cost(mid);
      if(A.compare(next,available)<=0)lo=mid;else hi=mid;
    }
    return {count:lo,cost:cost(lo)};
  }
  function settleNatural(s,amount,frozen,previous) {
    const ceiling=frozen?.cap||capWords(s),original=levelWords(s),G=F().geometric;
    if(!(frozen?.eligible??s.goldenCoreUnlocked)||compare(original,ceiling)>=0)return B.ZERO;
    let stock=original,progress=add(previous.natural,Array.isArray(amount)?amount:[amount]);
    if(sign(progress)<0)fail('收入为负');
    let approximation=previous.approximation;
    // Only two demand regions: levels 0..9, then the post-10 geometric law.
    for(let region=0;region<2;region++){
      const n=signed().value(stock),pv=signed().value(progress);
      if(!pv.gt(0)||compare(stock,ceiling)>=0)break;
      const regionCap=n.lt(10)&&compare(ceiling,[10])>0?[10]:ceiling;
      const limit=B.max(0,signed().value(minus(regionCap,stock)).floor());
      if(!limit.gt(0))break;
      const q=n.lt(10)?.65:.6,step=B.div(1,q).ln(),first=representedDemand(amountModel()?WIS.Core.Amount.fromParts(0,stock):n);
      const fullProgress=amountModel()?WIS.Core.Amount.fromParts(0,progress):null,below=amountModel()?WIS.Core.Amount.compare(fullProgress,first)<0:pv.lt(first),ratio=amountModel()&&!below?WIS.Core.AmountFormulas.productQuotient([fullProgress],[first]):null;
      const estimate=below?B.ZERO:B.max(1,G.inverse(amountModel()?B.ZERO:first.ln(),amountModel()?ratio.ln():pv.ln(),step,step.exp().sub(1).ln()));
      if(!estimate.gt(0))break;
      const costAt=m=>G.cumulative(first,step,m);
      let count,approximate=G.unresolvable(estimate);
      if(approximate)count=B.min(estimate,limit);
      else if(amountModel()){
        const batch=naturalQuantityBatch(stock,progress,minus(regionCap,stock),first,step,estimate),A=WIS.Core.Amount;
        if(A.compare(batch.count,0)===0)break;
        progress=minus(progress,A.words(batch.cost));stock=add(stock,A.words(batch.count));
        if(compare(stock,regionCap)<0)break;continue;
      }else {
        try {count=B.min(F().batchCount(pv,estimate,costAt),limit);}
        catch(error){if(!['batch-cost','batch-unit'].includes(error.code))throw error;
          // Match treasure tails: keep unconfirmed progress, continue the frame.
          approximation={code:'precision-limited',exactRemainder:false};break;}
      }
      if(!count.gt(0))break;
      if(approximate&&count.lt(limit)){
        // Same high-batch closure as treasures: represented high income is used
        // once; independently represented positive low words remain spendable.
        progress=normalize([...signed().expand(progress)].filter(w=>{
          const v=signed().project(w);return v.gt(0)&&v.layer<2;
        }));
      } else {
        const cost=costAt(count);
        if(!cost.isFinite()||compare(progress,[cost])<0)break;
        progress=minus(progress,[cost]);
      }
      stock=add(stock,[count]);
      if(approximate)approximation={code:'high-geometric-batch',exactRemainder:false};
      if(compare(stock,regionCap)<0)break;
    }
    const main=signed().value(stock),gained=signed().value(minus(stock,original));
    s.naturalTreasureLevel=main;
    installNatural(s,previous,progress,minus(stock,[main]),approximation);
    if(gained.gt(0))WIS.Core.Effects?.invalidate?.();return gained;
  }
  // Shared represented batch calculations keep all progress in finite v2. The
  // state stays finite v2 throughout; no v2 -> legacy state -> v2 transition.
  function installNatural(s,previous,words,levelResidual=previous.levelResidual,approximation=previous.approximation) {
    const base={version:2,natural:ensure(s).natural,seize:previous.seize,...(amountModel()?{seizeResidual:[...(previous.seizeResidual||[])]}:{}),levelResidual:levelResidual||[],
      ...(approximation?{approximation:{code:approximation.code,exactRemainder:false}}:{})};
    s.explorationRewards=base;
    s.explorationRewards={...base,natural:F().create(demandAt(s),amountModel()?amountInput(words):project(words))};
  }
  function natural(s,amount,frozen,resumeKey) {
    if(WIS.Meta.ClosedTreasures?.enabled(s))return WIS.Cultivation.ClosedNatural.natural(s,amount,frozen,resumeKey);
    const p=ensure(s),ceiling=frozen?.cap||capWords(s);
    if(!(frozen?.eligible??s.goldenCoreUnlocked))return B.ZERO;
    const gain=amountModel()?amountInput(amount):Array.isArray(amount)?project(amount):B.BN(amount);
    const next=F().bulk(p.natural,gain,{level:amountModel()?amountInput(levelWords(s)):signed().value(levelWords(s)),cap:amountModel()?amountInput(ceiling):signed().value(ceiling),settle(){
      const point=p.natural,local={...p,natural:amountModel()?WIS.Core.Amount.words(F().quantity(point)):normalize([point.requirement,B.BN(point.remaining).neg(),point.carry])};
      return {settled:true,gained:settleNatural(s,amountModel()?WIS.Core.Amount.words(gain):gain,frozen,local)};
    }});
    if(next.settled)return next.gained;
    s.explorationRewards={...p,natural:next.point};return B.ZERO;
  }
  function seize(s,amount) {
    if(s.unlockedAchievements?.seizeFoundation)return false;
    const p=ensure(s);
    if(amountModel()){
      const A=WIS.Core.Amount,gain=amountInput(amount),progress=A.add(A.field(p,'seize'),gain);
      if(A.compare(progress,100)<0){s.explorationRewards={...p,...A.fieldParts(progress,'seize')};return false;}
      WIS.Meta.Achievements.record(s,'seizeFoundation');s.explorationRewards={...p,seize:'0',seizeResidual:[]};return true;
    }
    const gain=Array.isArray(amount)?project(amount):B.BN(amount);
    if(!gain.isFinite()||gain.lt(0))fail('夺基输入无效');
    const progress=B.add(p.seize,gain);
    if(progress.lt(100)){s.explorationRewards={...p,seize:String(progress)};return false;}
    WIS.Meta.Achievements.record(s,'seizeFoundation');s.explorationRewards={...p,seize:'0'};return true;
  }
  function view(s){const p=ensure(s),atCap=!belowCap(s);let demand=null,reason=null;
    try{if(!atCap){F().validate(p.natural);demand=B.BN(p.natural.requirement);
      if(!demand.isFinite()||!demand.gt(0))throw Error('天材地宝需求无效');}}catch(e){demand=null;reason=e.message;}
    return {level:L().value(levelWords(s)),levelResidual:p.levelResidual,cap:L().value(capWords(s)),atCap,
      progress:p.naturalBatch?WIS.Cultivation.ClosedNatural.balance(p,s.naturalTreasureLevel):F().value(p.natural),demand,seizeProgress:B.BN(p.seize),reason};}
  function boundaries(s,rate){if(!B.gt(rate,0))return [];const p=ensure(s),rows=[];
    if(s.goldenCoreUnlocked&&belowCap(s)){
      const left=[F().remaining(p.natural)];
      rows.push({key:'naturalTreasure',pausedReason:null,remainingSeconds:B.div(B.max(0,project(left)),rate)});
    }
    if(!s.unlockedAchievements?.seizeFoundation)rows.push({key:'seizeFoundation',pausedReason:null,
      remainingSeconds:B.div(B.max(0,B.sub(100,p.seize)),rate)});
    return rows;
  }
  function settleRetained(s,resumeKey) {
    if(WIS.Meta.ClosedTreasures?.enabled(s))return atomicNatural(s,B.ZERO,undefined,resumeKey);
    const p=ensure(s);
    if(s.goldenCoreUnlocked&&belowCap(s)&&(amountModel()?WIS.Core.Amount.compare(F().quantity(p.natural),p.natural.requirement)>=0:B.gte(p.natural.carry,p.natural.remaining)))return atomicNatural(s,B.ZERO);
    return B.ZERO;
  }
  function atomicNatural(s,amount,frozen,resumeKey){const progress=s.explorationRewards,level=s.naturalTreasureLevel;
    try{return natural(s,amount,frozen,resumeKey);}catch(error){s.explorationRewards=progress;s.naturalTreasureLevel=level;WIS.Core.Effects?.invalidate?.();throw error;}}
  WIS.Cultivation.ExplorationProgress=Object.freeze({fresh,ensure,validate,natural:atomicNatural,settleRetained,seize,view,boundaries,levelWords,capWords,belowCap,
    math:Object.freeze({normalize,add,minus,compare,project,input,cumulative,integer,logValue})});
}(window.WIS));
