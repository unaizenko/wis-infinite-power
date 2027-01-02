(function defineScienceEconomy(W) {
  'use strict';
  const H=W.Cultivation.ScienceTier,L=W.Cultivation.ScienceLedger;
  const ledger=v=>H.compact(v)||H.tiny(v)||L.sparse(v);
  // Decimal pairs [coefficient, scale]. Persistent amounts are canonical strings.
  // Purchases never subtract a projected Decimal from an accumulated balance.
  // Only cache canonical output or validated plain inputs. Exponent
  // privileges (addWord) and Decimal objects never cross this boundary.
  // CertifiedRankMath binds this map to the current private numeric work.
  function decimalMemo(text){
    if(typeof text!=='string'||text.length<128||text.length>262144||/[eE]/.test(text))return null;
    return W.Core.CertifiedRankMath?.memo('science-decimal-pairs');
  }
  function remember(memo,key,pair){
    if(memo&&!memo.has(key)){
      // Up to 48 entries and 2 Mi characters plus their coefficients.
      if(memo.size>=48||(memo.characters||0)+key.length>2097152){
        memo.clear();memo.characters=0;
      }
      memo.set(key,pair);memo.characters=(memo.characters||0)+key.length;
    }
    return pair;
  }
  function parts(value,exponentLimit=4096,compact=false) {
    if(typeof value==='bigint'&&value>=0n)return [value,0];
    const memo=decimalMemo(value),hit=memo?.get(value);
    if(hit)return hit;
    const m=/^(\d+)(?:\.(\d+))?(?:e\+?(-?\d+))?$/i.exec(String(value));
    if(!m||(Math.abs(Number(m[3]||0))>exponentLimit&&!W.Core.BigNum.isDecimal(value))) throw Error('Token 数值超出十进制结算范围');
    const n=BigInt(m[1]+(m[2]||'')),d=(m[2]||'').length-Number(m[3]||0);
    if(compact&&d<0)return [n,d];
    return remember(memo,value,d<0?[n*10n**BigInt(-d),0]:[n,d]);
  }
  function format(n,d=0){
    if(n<0n)throw Error('Token 余额不足');
    if(!n)return '0';
    const text=L.integerText(n);
    if(!d){
      if(text.length>=128)remember(decimalMemo(text),text,[n,0]);
      return text;
    }
    // A long integer zero run followed by a decimal point must not be
    // searched for a trailing zero suffix at each potential starting digit.
    const t=text.padStart(d+1,'0'),cut=t.length-d;
    let end=t.length;
    while(end>cut&&t.charCodeAt(end-1)===48)end--;
    const result=end===cut?t.slice(0,cut):t.slice(0,cut)+'.'+t.slice(cut,end);
    if(end===t.length&&result.length>=128)remember(decimalMemo(result),result,[n,d]);
    return result;
  }
  const hugeView=v=>W.Core.BigNum.isDecimal(v)&&v.layer===1&&Math.abs(v.mag)>=4096||W.Core.BigNum.isDecimal(v)&&v.layer===2&&Math.abs(v.mag)>=15;
  const decimal=value=>money(value)?value:hugeView(value)?H.encode(value):format(...parts(value));
  function align(a,b,op,wordLimit){
    const [x,i]=parts(a),[y,j]=parts(b,wordLimit);
    if(i===j)return op(x,y,i);
    return i>j?op(x,y*10n**BigInt(i-j),i):op(x*10n**BigInt(j-i),y,j);
  }
  // Canonical long integers are already base 10. Each limb and the
  // carry are exact safe integers (abs(sum) < 2 * 10^15). Never round
  // a wallet through a floating-point representation of the whole value.
  function digitSum(a,b,sign){
    const size=Math.max(a.length,b.length),out=new Array(Math.ceil(size/15));
    let carry=0,i=a.length,j=b.length;
    for(let k=out.length-1;k>=0;k--,i-=15,j-=15){
      const x=i<=0?0:+a.slice(i>15?i-15:0,i);
      const y=j<=0?0:+b.slice(j>15?j-15:0,j);
      let v=x+sign*y+carry;
      if(v<0){v+=1e15;carry=-1;}
      else if(v>=1e15){v-=1e15;carry=1;}
      else carry=0;
      out[k]=(''+v).padStart(15,'0');
    }
    if(carry<0)throw Error('Token 余额不足');
    const digits=out.join('');
    return carry?'1'+digits:digits.replace(/^0+/,'')||'0';
  }
  const digitPair=(a,b)=>typeof a==='string'&&typeof b==='string'&&
    (a.length>=4096||b.length>=4096)&&grade(a)&&grade(b);
  function add(a,b){
    if(ledger(a)||ledger(b))return L.add(a,b);
    if(b==='0'&&money(a))return a;
    if(a==='0'&&money(b))return b;
    return digitPair(a,b)?digitSum(a,b,1):align(a,b,(x,y,d)=>format(x+y,d));
  }
  // Only ordinary wallet credits and production records opt into the limit.
  // The exact string primitives also serve prices, time, integer growth and debits.
  const ordinary=v=>W.Core.ResourcePrecision?.decimal(v)??v;
  const credited=(before,total)=>W.Core.ResourcePrecision?.credited(before,total)??total;
  const income=(before,gain)=>credited(before,add(before,gain));
  // Amount words may use a larger exponent than an input literal. Bound
  // expansion by the Amount word budget or the existing length of a larger purse.
  const wordExponentLimit=8199;
  function addWord(a,b,length=0){
    const limit=Math.max(wordExponentLimit,length);
    if(ledger(a)||ledger(b))return L.add(a,b);
    if(a?.length>=4096&&grade(a)&&typeof b==='string'){
      const m=/^([1-9]\d{0,47})e(\d{1,7})$/.exec(b);
      if(m&&+m[2]<=limit)return digitSum(a,m[1]+'0'.repeat(+m[2]),1);
    }
    return align(a,b,(x,y,d)=>format(x+y,d),limit);
  }
  function sub(a,b){
    if(ledger(a)||ledger(b))return L.sub(a,b);
    if(b==='0'&&money(a))return a;
    return digitPair(a,b)?digitSum(a,b,-1):align(a,b,(x,y,d)=>format(x-y,d));
  }
  // Compact values have exactly 72 significant digits. Compare integer
  // widths without constructing a dense wallet or rounding the bill.
  function compactOrder(text,other){
    const order=BigInt(text.slice(74))+71n;
    if(typeof other==='bigint'&&other>=0n){
      // 2^(3k) < 10^k. A close call still goes to the exact ledger.
      if(BigInt(other.toString(2).length)<=3n*order)return 1;
    }else if(H.compact(other)){
      const exponent=BigInt(other.slice(74))+71n;
      if(order!==exponent)return order>exponent?1:-1;
      return text===other?0:text>other?1:-1;
    }else if(typeof other==='string'&&grade(other)){
      const d=BigInt(other.length-1);
      if(order!==d)return order>d?1:-1;
    }
    return null;
  }
  function cmp(a,b){
    if(hugeView(a)||hugeView(b))return H.compare(a,b);
    if(ledger(a)||ledger(b)){
      if(H.compact(a))return compactOrder(a,b)??L.cmp(a,b);
      if(H.compact(b)){
        const order=compactOrder(b,a);
        if(order!==null)return -order;
      }
      return L.cmp(a,b);
    }
    if((a?.length>128||b?.length>128)&&money(a)&&money(b)){
      const i=a.indexOf('.'),j=b.indexOf('.');
      const left=i<0?a.length:i,right=j<0?b.length:j;
      // Canonical fractions have no trailing zero, so a proper prefix
      // always represents the smaller value at equal integer length.
      return left!==right?(left>right?1:-1):a>b?1:a<b?-1:0;
    }
    return align(a,b,(x,y)=>x>y?1:x<y?-1:0);
  }
  // Both prices are canonical nonnegative integer strings.
  const comparePrice=(a,b)=>ledger(a)||ledger(b)?L.cmp(a,b):a.length-b.length||(a===b?0:a<b?-1:1);
  function mul(a,b){
    if(ledger(a)||ledger(b))return L.times(a,b);
    const [x,i]=parts(a),[y,j]=parts(b);
    return format(x*y,i+j);
  }
  // Keep powers of ten separate through both exact multiplications.
  // Only the final canonical output needs its integer zeros expanded.
  function production(rate,duration,factor,tier=false){
    if(tier||ledger(duration)||hugeView(rate)&&(rate.layer>1||rate.mag>70000))
      return H.times(H.times(rate,duration),factor);
    const [a,i]=parts(rate,4096,true),[b,j]=parts(duration,4096,true),[c,k]=parts(factor,4096,true);
    const value=a*b*c,d=i+j+k;
    if(!value)return '0';
    return d<0?L.integerText(value)+'0'.repeat(-d):format(value,d);
  }
  function integer(n){
    const [v,d]=parts(n);
    if(d)throw Error('等级必须为整数');
    return v;
  }
  const faster=1000000000n,proportional=10000000000n,selfGrowth=10n**21n;
  // Keep the legacy numeric field below the next growth boundary.
  // A non-round-tripping fraction also retains its exact decimal text.
  const growthView=seconds=>Math.min(Number(seconds),.09999999999999999);
  const grade=v=>H.compact(v)||typeof v==='string'&&/^(0|[1-9]\d*)$/.test(v);
  // break_eternity parses long plain decimal strings through Number. Only
  // project for rates and display. The balance and pricing paths stay exact.
  // Private integer counters need only the same first 18 decimal digits
  // as project(String(n)). Prove the digit count with an integer power.
  function orderOf(n){
    const guess=Math.floor((n.toString(2).length-1)*Math.LOG10E*Math.LN2);
    let scale=10n**BigInt(guess),order=guess;
    while(scale>n){scale/=10n;order--;}
    while(scale*10n<=n){scale*=10n;order++;}
    return {scale,order};
  }
  function project(value){
    if(H.wide(value))return H.project(value);
    if(typeof value==='bigint'){
      if(value<10n**308n)return String(value);
      const {scale,order}=orderOf(value);
      const digits=String(value/(scale/10n**17n));
      return digits[0]+'.'+digits.slice(1)+'e'+order;
    }
    if(typeof value!=='string'||value.length<309||!/^\d{309,}(?:\.\d+)?$/.test(value))return value;
    const point=value.indexOf('.');
    return value[0]+'.'+value.slice(1,18)+'e'+((point<0?value.length:point)-1);
  }
  const retain=120000000n, keepToken=30n;
  const money=v=>H.compact(v)||H.tiny(v)||L.valid(v)||typeof v==='string'&&/^(0|[1-9]\d*)(?:\.\d*[1-9])?$/.test(v);
  // Amount has a per-atom size limit. Split very long decimal balances into
  // exact base-ten blocks without rounding the fractional part.
  function exact(v){
    const A=W.Core.Amount;
    // Normalization appends an exponent (even e0) and a debit can add a sign.
    // Only canonical unsigned decimals may take the block path.
    if(L.sparse(v)){
      const words=L.words(v);
      return A.fromParts(words[0],words.slice(1));
    }
    if(v.length<=8184||!money(v))return A.from(v);
    const [whole,frac='']=v.split('.'),digits=whole+frac,words=[];
    // A single Amount accepts 4096 input words. Align large wallets
    // to the ledger's base-10 block grid without losing low digits.
    const width=digits.length>65536?4096:256;
    for(let i=0;i<digits.length;i+=width){
      const term=digits.slice(i,i+width).replace(/^0+/,'');
      if(term)words.push(term+'e'+(whole.length-Math.min(i+width,digits.length)));
    }
    return A.fromParts(words[0]||'0',words.slice(1));
  }
  // Display and receipt projection only. Very small plain fractions can
  // underflow when a Decimal parser takes the native Number shortcut.
  function projectBalance(value){
    const A=W.Core.Amount;
    if(typeof value==='string'&&value.length>300&&value.startsWith('0.')&&A?.enabled())
      return A.project(exact(value));
    return W.Core.BigNum.BN(project(value));
  }
  const cap=x=>H.active(x)?x.capacity??H.times(H.add(x.limit,1),10):x.capacity?integer(x.capacity):10n*(integer(x.limit)+1n);
  const milestones=W.Cultivation.ScienceConfig.milestones.map(row=>integer(row[0]));
  const tiers=W.Cultivation.ScienceConfig.capacityTiers.map(([at,step])=>[integer(at),BigInt(step)]);
  function capacityGain(l){
    const extra=l>=proportional?l/100000n:0n;
    for(let i=tiers.length-1;i>0;i--)if(l>=tiers[i][0])return tiers[i][1]+extra;
    return tiers[0][1];
  }
  // Old saves may already have 10*(L+1). Stops can shorten a jump to one
  // level, but cannot grant more than one expansion per limiter level.
  function maxCapacity(l){
    // Sum floor(i/100000) for proportional <= i < l. Even a stage
    // placed every single level must not exceed this historical bound.
    const prefix=n=>{
      const q=n/100000n;
      return 50000n*q*(q-1n)+q*(n%100000n);
    };
    let max=10n+(l>proportional?prefix(l)-prefix(proportional):0n);
    for(let i=tiers.length-1;i>=0;i--){
      const [at,step]=tiers[i];
      if(l>at){max+=(l-at)*step;l=at;}
    }
    return max;
  }
  // A preset inherited by a fresh run may be in the compact tier.
  // No exact block below the gate can cross more than 72 orders.
  function exactPreset(v){
    if(!H.compact(v))return BigInt(v);
    if(H.order(v)>H.gate+72)return null;
    return BigInt(v.slice(0,72))*10n**BigInt(v.slice(74));
  }
  function expansion(x,l,capacity=cap(x)){
    if(H.active(x))return H.target(x);
    if(l==null)l=integer(x.limit);
    let level=l+(l<30n?1n:l<50n?5n:l<retain?l/5n:l<faster?l/200n:l/100n);
    for(const stop of milestones)if(stop>l&&stop<level)level=stop;
    for(const plan of x.prefs.stages){
      const stop=exactPreset(plan.limit);
      if(stop>l&&stop<level)level=stop;
    }
    // Capacity follows the number of expansions, even when the limiter skips levels.
    return {level,capacity:capacity+(level>l?capacityGain(l):0n)};
  }
  // An uninterrupted block above the final tier. Split L at
  // 1000*100^b: its high part remains divisible by both 100 and 100000
  // before every step. All per-step floor errors therefore live in r.
  // The high part's capacity contribution is the exact geometric sum.
  const blockLimit=16384;
  function jump(l,b,powers){
    if(b<=12){
      let delta=0n;
      for(let i=0;i<b;i++){delta+=l/100000n;l+=l/100n;}
      return [l,delta];
    }
    // At most two distinct lengths per depth. Share only the exact
    // coefficients for this block, never a level or a capacity.
    let factors=powers.get(b);
    if(!factors){
      const n=BigInt(b),v=100n**n,w=101n**n;
      factors={split:1000n*v,level:1000n*w,gain:w-v};
      powers.set(b,factors);
    }
    const q=l/factors.split,r=l-q*factors.split;
    const a=b>>1,[mid,g1]=jump(r,a,powers),[end,g2]=jump(mid,b-a,powers);
    return [q*factors.level+end,q*factors.gain+g1+g2];
  }
  function expansionBlock(l,capacity,count){
    if(l<selfGrowth||!Number.isSafeInteger(count)||count<1||count>blockLimit)
      throw RangeError('Invalid final-tier expansion block');
    const [before,gain]=jump(l,count-1,new Map()),fixed=tiers[tiers.length-1][1];
    const previous=capacity+BigInt(count-1)*fixed+gain;
    return {level:before+before/100n,capacity:previous+fixed+before/100000n,previous};
  }
  function nextStop(x,l){
    let next=null;
    function consider(n){if(n>l&&(next===null||n<next))next=n;}
    for(const n of milestones)consider(n);
    for(const p of x.prefs.stages){const point=exactPreset(p.limit);if(point!==null)consider(point);}
    return next;
  }
  const repurchase=W.Cultivation.ScienceConfig.repurchaseTiers.map(([at,pct])=>[integer(at),BigInt(pct)]);
  function repurchasePercent(l){
    if(l<50n||l>=retain)return 100n;
    for(let i=repurchase.length-1;i>=0;i--)if(l>=repurchase[i][0])return repurchase[i][1];
    return 100n;
  }
  const kinds=x=>x.stock.filter(v=>v>0).length;
  const original=(x,i)=>i>=6&&x.tech.P17&&x.stock.slice(6).every(Boolean)?Math.max(...x.stock.slice(6)):x.stock[i];
  function effective(x,i){
    const n=original(x,i);
    if(i<6||!x.reality)return n;
    if(x.trial)return x.trial.owned.includes('P22')?n*(1+.03*Math.min(12,W.Cultivation.RealityModel.L(x.trial.n))):n;
    return n*(x.psionic??1);
  }
  function price(x,id){
    const row=W.Cultivation.ScienceConfig.byId[id],n=x.tech[id]||0;
    if(!row||n>=row[3])return null;
    let cost=integer(row[4])*(id==='T1'?10000n:id==='T2'?100n:2n)**BigInt(n);
    if(n&&['G18','M17'].includes(id))cost=10n**43n;
    if(id==='G20')cost=BigInt(8+4*n)*10n**42n;
    if(n&&x.tech.M15&&/^[GMP]/.test(id))cost=cost*4n/5n;
    return String(cost);
  }
  // Fixed-point primitives for the cumulative device curve.
  function root20(y,bits=Math.ceil(y.toString(2).length/20)){
    // Removing 20*k low bits of y drops exactly k low bits of its floor
    // root. Start Newton above the answer with the high half already known.
    const k=bits>128?Math.floor(bits/2)-4:0;
    let a;
    if(k)a=(root20(y>>BigInt(20*k),bits-k)+1n)<<BigInt(k);
    else{
      // Only estimate the high bits of a starting point. Check the upper
      // bound with integers before Newton, even on older Math.pow engines.
      const shift=Math.max(0,bits-40),top=Number(y>>BigInt(20*shift));
      const guess=Math.ceil(Math.pow(top,1/20));
      a=Number.isSafeInteger(guess)&&guess>0?BigInt(guess)<<BigInt(shift):0n;
      if(a**20n<y)a=1n<<BigInt(bits);
    }
    for(;;){
      const b=(19n*a+y/a**19n)/20n;
      if(b>=a)return a;
      a=b;
    }
  }
  function lnRatio(n,d,u){
    const z=u*(n-d)/(n+d),zz=z*z/u;
    let t=z,sum=0n;
    for(let k=1n;t;k+=2n){sum+=t/k;t=t*zz/u;}
    return sum*2n;
  }
  function stop(x,l){
    if(H.active(x))return x.prefs.stages.some(p=>cmp(p.limit,x.limit)===0);
    if(l==null)l=integer(x.limit);
    return milestones.includes(l)||x.prefs.stages.some(p=>exactPreset(p.limit)===l);
  }
  function fraction(x,key,n,heat,s,l,old){
    const t=x.tech;
    let a=1n,b=1n;
    const ratio=(v,w=100n)=>{a*=v;b*=w;};
    ratio(key==='acc'?60n:key==='power'&&l>=1200n?18n:20n);
    if(l>=50n)ratio(t.M03?95n:97n);
    else if(n<old)ratio(t.M03?35n:45n);
    if(key==='acc'){
      // Scale with the current limiter, not the device or retained milestone.
      // Apply the same ratio at both endpoints of the cumulative price.
      if(l>550n)ratio(2200n+(l<retain?l:retain)-550n,2200n);
      if(l>=50n&&s?.challengeCompletions?.sciRevolt)ratio(90n);
      if(l>=50n&&l<retain&&n<old)ratio(repurchasePercent(l));
    }
    if(key!=='acc'){
      if(s?.challengeCompletions?.sciBrain&&n<old)ratio(90n);
      if(t.M11)ratio(98n);
      if(t.G17){
        const [metal,digits]=parts(effective(x,9)),base=90n*10n**BigInt(digits);
        ratio(base,base+metal);
      }
      ratio(400n,400n+BigInt(x.stock[3]));
      if(heat&&x.overclock)ratio(130n);
    }
    return [a,b];
  }
  // The cumulative curve uses a 32-place fixed-point unit. Above level 1000
  // integrate the former power price between half-level boundaries. Increase
  // root precision with level size so neighbouring totals remain distinct.
  const unit=10n**32n;
  const two=lnRatio(2n,1n,unit),ten=3n*two+lnRatio(10n,8n,unit);
  // Compute a candidate for floor(u*(t^3/8e9)^(1/20)) without first
  // materialising u^20. The seed and inverse-root steps have no authority
  // to round a price. Both adjacent inequalities are certified below.
  function power20(v,p,bias){
    const mul=(a,b)=>(a*b+bias)>>p;
    const square=mul(v,v),four=mul(square,square),five=mul(four,v),ten=mul(five,five);
    return mul(ten,ten);
  }
  function* certifiedRoot(t,u){
    const cube=t*t*t,k=BigInt(Math.floor((cube.toString(2).length-34)/20));
    // floor(2^p * a), with a = t^3/(8e9 * 2^(20k)).
    function scaled(p){
      const shift=p-20n*k;
      return (shift>=0n?cube<<shift:cube>>(-shift))/8000000000n;
    }
    const bits=BigInt(u.toString(2).length)+k+48n;
    let p=50n;
    const seed=Math.floor(2**50*Math.pow(Number(scaled(p))/2**50,-.05));
    if(!Number.isSafeInteger(seed)||seed<=0)return null;
    let y=BigInt(seed);
    // Work backwards from the required precision. Each Newton step
    // still at most doubles the preceding precision minus 30 guard bits.
    const ladder=[];
    for(let n=(bits+63n)>>1n;n>p;n=(n+31n)>>1n)ladder.push(n);
    while(ladder.length){
      const next=ladder.pop();
      y<<=next-p;p=next;
      const error=(1n<<p)-((scaled(p)*power20(y,p,0n))>>p);
      y+=((y*error)>>p)/20n;
      if(y<=0n)return null;
      if(p>=16384n)yield;
    }
    // Use the inverse at half precision for the final division. Let
    // Q=2^bits, z=a^(1/20)*y/2^p. Bound Q*z^20 with integer products.
    const scale=u<<k,one=1n<<bits,target=scaled(bits),v=y<<(bits-p);
    if(p>=16384n)yield;
    if(v<=one){
      // At most 19 downward truncations with factors in [0,1],
      // plus the scaled input and the final product.
      const h=((target*power20(v,bits,0n))>>bits)-one;
      const err=2n+19n*((target>>bits)+1n),gap=(h<0n?-h:h)+err;
      if(p>=16384n)yield;
      if(2n*gap<=one){
        // On [1/2,3/2] the second derivative of x^(1/20) has
        // magnitude <1. Thus Q*z differs from Q+h/20 by at most
        // err + gap^2/Q, allowing one more unit for division by 20.
        const bound=scale*(err+2n+((gap*gap)>>bits));
        const num=scale*(one+h/20n),r=(num>>(bits-p))/y;
        const rem=num-((r*y)<<(bits-p));
        if(p>=16384n)yield;
        if(rem>=bound&&rem+bound<v)return r;
      }
    }
    // For a near-integer endpoint, refine and test both neighbours.
    y=v;p=bits;
    y+=((y*(one-((target*power20(y,p,0n))>>p)))>>p)/20n;
    if(y<=0n)return null;
    const r=(scale<<p)/y,bias=one-1n;
    if(p>=16384n)yield;
    // ceil((r/scale)^20) <= floor(a) and floor(((r+1)/scale)^20)
    // > floor(a), all expressed in units of 2^-p.
    const upper=power20(((r<<p)+scale-1n)/scale,p,bias);
    if(p>=16384n)yield;
    const lower=power20(((r+1n)<<p)/scale,p,0n);
    return upper<=target&&lower>target?r:null;
  }
  function finish(work){
    let item;
    do{item=work.next();}while(!item.done);
    return item.value;
  }
  const certifyDeviceAt=10n**32n;
  function* powerAreaParts(t){
    // t is twice the half-level boundary. Integral of n (n/1000)^0.15.
    const u=t<10n**12n?unit:orderOf(t).scale*10n**21n;
    // A 32-digit device boundary already produces a root operand
    // thousands of bits wide. Accept the scaled inverse only after
    // both integer neighbours are certified; retain the exact fallback.
    const certified=t>=certifyDeviceAt?yield* certifiedRoot(t,u):null;
    if(t>=cooperativeLevel)yield;
    const r=certified??root20(t**3n*u**20n/8000000000n);
    return 5n*t*t*r/(43n*(u/unit));
  }
  const cooperativeLevel=10n**4096n;
  const powerArea=t=>finish(powerAreaParts(t));
  const startArea=powerArea(2001n),loLog=2000000000n,hiLog=2n*10n**20n;
  const logOffset=20n*unit*unit/(43n*ten);
  const loArea=powerArea(loLog),hiArea=powerArea(hiLog);
  function surcharge(t,area){
    // Integrate the logarithmic factor only on [1e9,1e20]. It is constant above.
    if(t<=loLog)return 0n;
    if(t>=hiLog)return (11n*unit*area-(hiArea-loArea)*logOffset)/(50n*unit);
    let d=loLog,k=0n;
    while(2n*d<=t){d*=2n;k++;}
    const log=(k*two+lnRatio(t,d,unit))*unit/ten;
    return (area*log-(area-loArea)*logOffset)/(50n*unit);
  }
  const triangle=n=>n*(n-1n)/2n;
  // Neighbouring quotes frequently revisit the same high boundary.
  // Only n determines this integral and surcharge. Apply M32, discounts
  // and endpoint rounding on every quote. Retain no stock or buy result.
  // Keep pure integration endpoints only. Bound both the entry count
  // and estimated payload (key, area, surcharge).
  const deviceAreas=new Map(),areaBudget=512*1024;
  // Give a large committed boundary room beside its successor. Bound
  // payload independently of the number of requested or cancelled quotes.
  const sharedBudget=2*1024*1024;
  let areaBytes=0;
  function clearDeviceAreas(){deviceAreas.clear();areaBytes=0;}
  function rememberArea(n,row){
    // A second candidate can complete this pure endpoint while we yield.
    if(deviceAreas.has(n))return;
    const digits=n.toString(2).length;
    // area grows as n^2.15 with fixed precision. Reserve 3 bits per
    // input bit for each output and ample room for the fixed scale.
    const bytes=256+Math.ceil(7*digits/8);
    if(bytes>sharedBudget/2)return;
    while(deviceAreas.size>=64||areaBytes+bytes>sharedBudget){
      const oldest=deviceAreas.keys().next().value;
      areaBytes-=deviceAreas.get(oldest).bytes;
      deviceAreas.delete(oldest);
    }
    areaBytes+=bytes;
    deviceAreas.set(n,{...row,bytes});
  }
  // Price to arrive at n, measured from the start of this pricing interval.
  function* areaParts(n,half){
    if(n<=550n){
      const v=triangle(n);
      return (155n*302500n*v+3100n*v*v)*unit/302500n;
    }
    if(n<=1001n)return 3255n*(triangle(n)-triangle(550n))*unit;
    let row=deviceAreas.get(n);
    if(!row){
      const t=2n*n-1n,p=yield* powerAreaParts(t);
      row={base:p-startArea,extra:surcharge(t,p)};
      rememberArea(n,row);
    }
    return 3255n*(row.base+row.extra/(half?2n:1n));
  }
  // The high tier supplies immutable integers already parsed by this
  // private quote. Recheck the source strings if the caller mutates x.
  function batchPrices(x,heat,s,prepareHigh=false){
    const input=prepareHigh?{limit:x.limit,old:{...x.old}}:null;
    const level=input&&integer(input.limit);
    const prior={};
    function oldLevel(key){
      if(!input||x.old[key]!==input.old[key])return integer(x.old[key]);
      return prior[key]??(prior[key]=integer(input.old[key]));
    }
    const half=x.reality?.owned.includes('M32'),memo=new Map();
    let bytes=0;
    function* prepareBase(n){
      if(memo.has(n))return memo.get(n);
      const value=yield* areaParts(n,half);
      const cost=n<cooperativeLevel?256+Math.ceil(n.toString(2).length/2):
        256+Math.ceil((n.toString(2).length+value.toString(2).length)/8);
      if(memo.size>=32||bytes+cost>areaBudget){memo.clear();bytes=0;}
      // Retain even one huge endpoint until the waiting quote consumes it.
      memo.set(n,value);bytes+=cost;
      return value;
    }
    const base=n=>memo.get(n)??finish(prepareBase(n));
    // Each segment has a constant discount. Round its endpoints independently:
    // an intermediate endpoint then cancels for every partition of a purchase.
    function price(key,from,to=from+1n){
      let sum=0n;
      if(from>=to)return sum;
      const old=oldLevel(key);
      const limit=input&&input.limit===x.limit?level:integer(x.limit);
      while(from<to){
        let end=to;
        if(from<old&&old<end)end=old;
        if(from<550n&&end>550n)end=550n;
        if(from<1001n&&end>1001n)end=1001n;
        const [a,b]=fraction(x,key,from,heat,s,limit,old),den=b*unit;
        const total=n=>(a*base(n)+den/2n)/den;
        // A shared boundary starts the following interval at zero.
        sum+=total(end)-(from===550n||from===1001n?0n:total(from));
        from=end;
      }
      return sum;
    }
    if(input)price.oldLevel=oldLevel;
    price.prepare=function*(from,to,old){
      if(from>=to||to<cooperativeLevel)return;
      if(from>=cooperativeLevel)yield* prepareBase(from);
      if(old!==undefined&&old>from&&old<to&&old>=cooperativeLevel)yield* prepareBase(old);
      yield* prepareBase(to);
    };
    return price;
  }
  const tierPrices=(x,heat,s)=>H.prices(x,heat,s,fraction,batchPrices);
  function cost(x,key,heat=false,row=null,s=null){
    if(H.active(x))return tierPrices(x,heat,s)(key,H.rank(x[key]));
    return batchPrices(x,heat,s)(key,BigInt(x[key]));
  }
  // Only group consecutive drops whose subtraction cannot change the represented balance.
  // Prices increase with stock. P27 adds at most one per unit and M05 at most one per drop.
  function dropCount(value,after,need,i,stock,award){
    const B=W.Core.BigNum;
    if(!B.eq(value,after))return 1;
    let count=1;
    for(let n=32;;n*=2){
      const upper=stock+(n-1)*(2*award+1);
      if(!Number.isSafeInteger(stock+n*(2*award+1))||!Number.isSafeInteger(n*award*100+99))break;
      const fee=need(i,upper);
      if(B.lt(value,fee)||!B.eq(B.sub(value,fee),value))break;
      count=n;
    }
    return count;
  }
  // A timer pays the same decimal rate over each slice. Keep its remainder
  // through price and goal comparisons. Layered or legacy numeric strings
  // still use BigNum, never exponentiate an unbounded save value as a BigInt.
  function progressWord(v){
    const word=String(v);
    return word.length<=4096 && /^\d+(?:\.\d+)?(?:e(?:\+?\d{1,2}|-\d{1,3}))?$/i.test(word);
  }
  function timedCredit(rate,seconds){
    return progressWord(rate)&&progressWord(seconds)?mul(rate,seconds):String(W.Core.BigNum.mul(rate,seconds));
  }
  function addProgress(amount,delta){
    const B=W.Core.BigNum;
    if(progressWord(amount)&&progressWord(delta)&&!B.gt(amount,'1e60')&&!B.gt(delta,'1e60'))return add(amount,delta);
    return String(B.add(amount,delta));
  }
  function progressLeft(value,goal){
    if(progressWord(value)&&progressWord(goal))return cmp(value,goal)>=0?'0':sub(goal,value);
    const B=W.Core.BigNum;
    return String(B.max(0,B.sub(goal,value)));
  }
  const timerFee=(i,n)=>format((BigInt(n)+4n)**2n*(i===5?3750n:9375n),2);

  // After 100 drops both P27 and M05 remainders repeat. Sum (stock+4)^2
  // across these blocks in sixteenths, without projecting the total to Number.
  function quadraticDrops(value,i,stock,award,rate,bonus,copy,copies){
    const B=W.Core.BigNum;
    // Even MAX_SAFE_INTEGER drops at the maximum representable stock
    // cost less than 1e50. Never expand a layered balance into a BigInt.
    const huge=B.gt(value,'1e60'),limit=BigInt(Number.MAX_SAFE_INTEGER);
    const [balance,scale]=huge?[0n,0]:parts(value),unit=10n**BigInt(scale);
    const base=i===5?600n:1500n,price=unit*base,budget=balance*16n;
    if(!huge&&budget<price*(BigInt(stock)+4n)**2n)return {stock,bonus,copies,progress:String(value)};
    const issued=BigInt(award),points=BigInt(rate)*issued;
    const extra=n=>BigInt(bonus)+n*points;
    const copied=n=>BigInt(copies)+(copy?n:0n);
    const inventory=n=>BigInt(stock)+n*issued+extra(n)/100n+copied(n)/5n;
    const stride=inventory(100n)-BigInt(stock);
    const sums=[0n],squares=[0n];
    for(let j=0;j<100;j++){
      const a=inventory(BigInt(j))+4n;
      sums.push(sums[j]+a);squares.push(squares[j]+a*a);
    }
    function cost(n){
      const q=n/100n,t=Number(n%100n),shift=q*stride;
      const blocks=q*squares[100]+stride*q*(q-1n)*sums[100]+
        100n*stride*stride*q*(q-1n)*(2n*q-1n)/6n;
      return price*(blocks+squares[t]+2n*shift*sums[t]+BigInt(t)*shift*shift);
    }
    let low=0n,high=1n;
    const fits=n=>inventory(n)<=limit&&(huge||cost(n)<=budget);
    while(fits(high)){low=high;high*=2n;}
    while(high-low>1n){
      const mid=(low+high)/2n;
      if(fits(mid))low=mid;else high=mid;
    }
    const total=inventory(low);
    // 1/16 = 625/10000. Keep the fraction even at a price boundary.
    return {stock:Number(total),bonus:Number(extra(low)%100n),copies:Number(copied(low)%5n),
      progress:huge?String(B.sub(value,format(cost(low)*625n,4))):format((budget-cost(low))*625n,scale+4)};
  }
  W.Cultivation.ScienceEconomy=Object.freeze({ledger,tierPrices,quadraticDrops,timedCredit,addProgress,progressLeft,timerFee,decimal,integer,add,addWord,integerText:n=>format(n),wordExponentLimit,ordinary,credited,income,sub,cmp,comparePrice,dropCount,mul,production,price,cost,batchPrices,clearDeviceAreas,cap,maxCapacity,faster,proportional,selfGrowth,growthView,grade,money,exact,project,projectBalance,expansion,expansionBlock,blockLimit,nextStop,stop,retain,keepToken,repurchasePercent,kinds,effective});
}(window.WIS));
