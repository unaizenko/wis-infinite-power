(function defineScienceEconomy(W) {
  'use strict';
  // Decimal pairs [coefficient, scale]. Persistent amounts are canonical strings.
  // Purchases never subtract a projected Decimal from an accumulated balance.
  function parts(value,exponentLimit=4096) {
    const m=/^(\d+)(?:\.(\d+))?(?:e\+?(-?\d+))?$/i.exec(String(value));
    if(!m||(Math.abs(Number(m[3]||0))>exponentLimit&&!W.Core.BigNum.isDecimal(value))) throw Error('Token 数值超出十进制结算范围');
    const n=BigInt(m[1]+(m[2]||'')),d=(m[2]||'').length-Number(m[3]||0);
    return d<0?[n*10n**BigInt(-d),0]:[n,d];
  }
  function format(n,d=0){
    if(n<0n)throw Error('Token 余额不足');
    if(!d||!n)return String(n);
    const t=String(n).padStart(d+1,'0');
    return (t.slice(0,-d)+'.'+t.slice(-d)).replace(/0+$/,'').replace(/\.$/,'');
  }
  const decimal=value=>format(...parts(value));
  function align(a,b,op,wordLimit){
    const [x,i]=parts(a),[y,j]=parts(b,wordLimit),d=Math.max(i,j);
    return op(x*10n**BigInt(d-i),y*10n**BigInt(d-j),d);
  }
  const add=(a,b)=>align(a,b,(x,y,d)=>format(x+y,d));
  // Only ordinary wallet credits and production records opt into the limit.
  // The exact string primitives also serve prices, time, integer growth and debits.
  const ordinary=v=>W.Core.ResourcePrecision?.decimal(v)??v;
  const credited=(before,total)=>W.Core.ResourcePrecision?.credited(before,total)??total;
  const income=(before,gain)=>credited(before,add(before,gain));
  // Amount words may use a larger exponent than an input literal. Bound
  // expansion by the Hm file limit or the existing length of a larger purse.
  const addWord=(a,b,length=0)=>align(a,b,(x,y,d)=>format(x+y,d),Math.max(8199,length));
  const sub=(a,b)=>align(a,b,(x,y,d)=>format(x-y,d));
  const cmp=(a,b)=>align(a,b,(x,y)=>x>y?1:x<y?-1:0);
  // Both prices are canonical nonnegative integer strings.
  const comparePrice=(a,b)=>a.length-b.length||(a===b?0:a<b?-1:1);
  function mul(a,b){
    const [x,i]=parts(a),[y,j]=parts(b);
    return format(x*y,i+j);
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
  const grade=v=>typeof v==='string'&&/^(0|[1-9]\d*)$/.test(v);
  // break_eternity parses long plain decimal strings through Number. Only
  // project for rates and display. The balance and pricing paths stay exact.
  function project(value){
    if(typeof value!=='string'||value.length<309||!/^\d{309,}(?:\.\d+)?$/.test(value))return value;
    const point=value.indexOf('.');
    return value[0]+'.'+value.slice(1,18)+'e'+((point<0?value.length:point)-1);
  }
  const retain=120000000n, keepToken=30n;
  const money=v=>typeof v==='string'&&/^(0|[1-9]\d*)(?:\.\d*[1-9])?$/.test(v);
  // Amount has a per-atom size limit. Split very long decimal balances into
  // exact base-ten blocks without rounding the fractional part.
  function exact(v){
    const A=W.Core.Amount;
    // Normalization appends an exponent (even e0) and a debit can add a sign.
    // Only canonical unsigned decimals may take the block path.
    if(v.length<=8184||!money(v))return A.from(v);
    const [whole,frac='']=v.split('.'),digits=whole+frac,words=[];
    for(let i=0;i<digits.length;i+=256){
      const term=digits.slice(i,i+256).replace(/^0+/,'');
      if(term)words.push(term+'e'+(whole.length-Math.min(i+256,digits.length)));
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
  const cap=x=>x.capacity?BigInt(x.capacity):10n*(BigInt(x.limit)+1n);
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
  function expansion(x,l=BigInt(x.limit),capacity=cap(x)){
    let level=l+(l<30n?1n:l<50n?5n:l<retain?l/5n:l<faster?l/200n:l/100n);
    for(const stop of milestones)if(stop>l&&stop<level)level=stop;
    for(const plan of x.prefs.stages){
      const stop=BigInt(plan.limit);
      if(stop>l&&stop<level)level=stop;
    }
    // Capacity follows the number of expansions, even when the limiter skips levels.
    return {level,capacity:capacity+(level>l?capacityGain(l):0n)};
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
  function stop(x,l=BigInt(x.limit)){
    return milestones.includes(l)||x.prefs.stages.some(p=>BigInt(p.limit)===l);
  }
  function fraction(x,key,n,heat,s){
    const l=BigInt(x.limit),t=x.tech;
    let a=1n,b=1n;
    const ratio=(v,w=100n)=>{a*=v;b*=w;};
    ratio(key==='acc'?60n:key==='power'&&l>=1200n?18n:20n);
    if(l>=50n)ratio(t.M03?95n:97n);
    else if(n<BigInt(x.old[key]))ratio(t.M03?35n:45n);
    if(key==='acc'){
      // Scale with the current limiter, not the device or retained milestone.
      // Apply the same ratio at both endpoints of the cumulative price.
      if(l>550n)ratio(2200n+(l<retain?l:retain)-550n,2200n);
      if(l>=50n&&s?.challengeCompletions?.sciRevolt)ratio(90n);
      if(l>=50n&&l<retain&&n<BigInt(x.old.acc))ratio(repurchasePercent(l));
    }
    if(key!=='acc'){
      if(s?.challengeCompletions?.sciBrain&&n<BigInt(x.old[key]))ratio(90n);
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
  function powerArea(t){
    // t is twice the half-level boundary. Integral of n (n/1000)^0.15.
    const u=t<10n**12n?unit:10n**BigInt(t.toString().length+20);
    const r=root20(t**3n*u**20n/8000000000n);
    return 5n*t*t*r/(43n*(u/unit));
  }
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
  // Price to arrive at n, measured from the start of this pricing interval.
  function area(n,half){
    if(n<=550n){
      const v=triangle(n);
      return (155n*302500n*v+3100n*v*v)*unit/302500n;
    }
    if(n<=1001n)return 3255n*(triangle(n)-triangle(550n))*unit;
    const t=2n*n-1n,p=powerArea(t);
    return 3255n*(p-startArea+surcharge(t,p)/(half?2n:1n));
  }
  function batchPrices(x,heat,s){
    const half=x.reality?.owned.includes('M32'),memo=new Map();
    const base=n=>{
      if(!memo.has(n))memo.set(n,area(n,half));
      return memo.get(n);
    };
    // Each segment has a constant discount. Round its endpoints independently:
    // an intermediate endpoint then cancels for every partition of a purchase.
    return function price(key,from,to=from+1n){
      let sum=0n;
      const old=BigInt(x.old[key]);
      while(from<to){
        let end=to;
        if(from<old&&old<end)end=old;
        if(from<550n&&end>550n)end=550n;
        if(from<1001n&&end>1001n)end=1001n;
        const [a,b]=fraction(x,key,from,heat,s),den=b*unit;
        const total=n=>(a*base(n)+den/2n)/den;
        // A shared boundary starts the following interval at zero.
        sum+=total(end)-(from===550n||from===1001n?0n:total(from));
        from=end;
      }
      return sum;
    };
  }
  function cost(x,key,heat=false,row=null,s=null){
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
  W.Cultivation.ScienceEconomy=Object.freeze({quadraticDrops,timedCredit,addProgress,progressLeft,timerFee,decimal,integer,add,addWord,ordinary,credited,income,sub,cmp,comparePrice,dropCount,mul,price,cost,batchPrices,cap,maxCapacity,faster,proportional,selfGrowth,growthView,grade,money,exact,project,projectBalance,expansion,stop,retain,keepToken,repurchasePercent,kinds,effective});
}(window.WIS));
