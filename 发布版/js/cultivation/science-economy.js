(function defineScienceEconomy(W) {
  'use strict';
  // Decimal pairs [coefficient, scale]. Persistent amounts are canonical strings.
  // Purchases never subtract a projected Decimal from an accumulated balance.
  function parts(value) {
    const m=/^(\d+)(?:\.(\d+))?(?:e\+?(-?\d+))?$/i.exec(String(value));
    if(!m||Math.abs(Number(m[3]||0))>4096) throw Error('Token 数值超出十进制结算范围');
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
  function align(a,b,op){
    const [x,i]=parts(a),[y,j]=parts(b),d=Math.max(i,j);
    return op(x*10n**BigInt(d-i),y*10n**BigInt(d-j),d);
  }
  const add=(a,b)=>align(a,b,(x,y,d)=>format(x+y,d));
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
  const maxLevel=10n**180n;
  const retain=120000000n, keepToken=30n;
  const cap=x=>x.capacity?BigInt(x.capacity):10n*(BigInt(x.limit)+1n);
  const milestones=W.Cultivation.ScienceConfig.milestones.map(row=>integer(row[0]));
  const tiers=W.Cultivation.ScienceConfig.capacityTiers.map(([at,step])=>[integer(at),BigInt(step)]);
  function capacityGain(l){
    for(let i=tiers.length-1;i>0;i--)if(l>=tiers[i][0])return tiers[i][1];
    return tiers[0][1];
  }
  // Old saves may already have 10*(L+1). Stops can shorten a jump to one
  // level, but cannot grant more than one expansion per limiter level.
  function maxCapacity(l){
    let max=10n;
    for(let i=tiers.length-1;i>=0;i--){
      const [at,step]=tiers[i];
      if(l>at){max+=(l-at)*step;l=at;}
    }
    return max;
  }
  function expansion(x){
    const l=BigInt(x.limit);
    let level=l+(l<30n?1n:l<50n?5n:l<retain?l/5n:l/200n);
    const edge=x.rebuild?.best==='0'?BigInt(x.rebuild.boundary):0n;
    if(l<edge&&level>edge)level=edge;
    if(level>maxLevel)level=maxLevel;
    for(const stop of milestones)if(stop>l&&stop<level)level=stop;
    for(const plan of x.prefs.stages){
      const stop=BigInt(plan.limit);
      if(stop>l&&stop<level)level=stop;
    }
    // Capacity follows the number of expansions, even when the limiter skips levels.
    return {level,capacity:cap(x)+(level>l?capacityGain(l):0n)};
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
  // Integer enclosure of (n / 1000)^(3/20). Logarithms use the atanh
  // expansion after range reduction to [1,2]. No floating price decisions.
  function root20(y){
    let a=1n<<BigInt(Math.ceil(y.toString(2).length/20));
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
  function logFactor(n,u){
    if(n<=1000000000n)return [u,u];
    if(n>=10n**20n)return [122n*u/100n,122n*u/100n];
    const digits=n.toString().length-1,base=10n**BigInt(digits);
    if(n===base){const q=u+BigInt(digits-9)*u/50n;return [q,q];}
    let d=base,k=0n;
    while(2n*d<=n){d*=2n;k++;}
    const two=lnRatio(2n,1n,u),ten=3n*two+lnRatio(10n,8n,u);
    const log=BigInt(digits-9)*u+(k*two+lnRatio(n,d,u))*u/ten;
    // z <= 1/3. Even at 256 decimal places the discarded tail and
    // accumulated fixed-point errors are below 10^5 units.
    return [u+log/50n-100000n,u+log/50n+100000n];
  }
  function stop(x){
    const l=BigInt(x.limit);
    return milestones.includes(l)||x.prefs.stages.some(p=>BigInt(p.limit)===l)||(x.rebuild?.best==='0'&&x.limit===x.rebuild.boundary);
  }
  function fraction(x,key,n,heat,s){
    const l=BigInt(x.limit),t=x.tech;
    let a=n*(155n*302500n+3100n*(n<550n?n*n:302500n)),b=302500n;
    const ratio=(v,w=100n)=>{a*=v;b*=w;};
    ratio(key==='acc'?60n:key==='power'&&l>=1200n?18n:20n);
    if(l>=50n)ratio(t.M03?95n:97n);
    else if(n<BigInt(x.old[key]))ratio(t.M03?35n:45n);
    if(key==='acc'){
      // Scale with the current limiter, not the device or retained milestone.
      // Fold into the exact price fraction before the single per-level rounding.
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
  function cost(x,key,heat=false,row=null,s=null){
    const n=BigInt(x[key]),[a,b]=fraction(x,key,n,heat,s);
    const round=(v,w)=>(2n*v+w)/(2n*w);
    if(n<=1000n)return round(a,b);
    // Before the logarithmic surcharge, an inexpensive estimate can propose
    // the nearest integer. Both half-integer boundaries are proved with
    // integer powers, including exact ties. An unsuccessful guess falls back.
    if(n<=1000000000n){
      const q=BigInt(Math.round(Number(a)/Number(b)*(Number(n)/1000)**.15));
      const target=(2n*a)**20n*n**3n;
      const above=k=>(k*b)**20n*1000000000n>target;
      if(!above(2n*q-1n)&&above(2n*q+1n))return q;
    }
    for(const precision of [40n,96n,256n]){
      // The three devices share one proved interval at a synchronized level.
      let interval=row?.get(precision);
      if(!interval){
        const u=10n**precision,y=n**3n*u**20n/1000000000n,r=root20(y);
        interval=[u,r,r**20n===y?r:r+1n,...logFactor(n,u)];
        row?.set(precision,interval);
      }
      const [u,r,upper,lo,hi]=interval,half=x.reality?.owned.includes('M32');
      const value=half?round(a*r*(lo+u),2n*b*u*u):round(a*r*lo,b*u*u);
      if(value===round(a*upper*(half?hi+u:hi),b*u*u*(half?2n:1n)))return value;
    }
    throw Error('设备单价无法确认，已保留余额');
  }
  // For 1001 <= n <= 1e9, price = fixed ratio * n*(n/1000)^(3/20).
  // Enclose the latter once per block with the degree-7 Taylor polynomial
  // of (1+k/n)^(23/20). All coefficients and error bounds are integers.
  const scale=10n**32n,radicand=scale**20n/1000000000n;
  function priceBlock(n){
    const width=n<65536n?n/128n:512n;
    const c=[n*root20(n**3n*radicand)];
    for(let j=1n;j<=8n;j++)c.push(c[c.length-1]*(43n-20n*j)/(20n*j*n));
    // c0 is low by < n units. Recurrence truncation gives < 3 units
    // for each subsequent coefficient. The alternating tail is bounded
    // by term 8 since 0 <= k/n <= 1/128.
    const eighth=c.pop();
    const error=n+21n*width**7n+((eighth<0n?-eighth:eighth)+3n)*width**8n;
    return {start:n,end:n+width,c,error};
  }
  // Quote-local only. The device ratios can change at each old-level
  // discount boundary. Recreate the quote after every expansion.
  function batchPrices(x,heat,s){
    const ratios={},quote={...x};
    let block,last,base,bounds;
    return function price(key,n){
      if(last!==n){
        last=n;bounds=n>1000000000n?new Map():null;
        if(n>1000n&&n<=1000000000n){
          if(!block||n<block.start||n>=block.end)block=priceBlock(n);
          const k=n-block.start,c=block.c;
          base=c[7];
          for(let i=6;i>=0;i--)base=base*k+c[i];
        }
      }
      if(n>1000n&&n<=1000000000n){
        let r=ratios[key];
        if(!r||r.discount!==(n<r.old)){
          const [a,b]=fraction(x,key,n,heat,s),old=BigInt(x.old[key]);
          r=ratios[key]={a:a/n,b:b*scale,old,discount:n<old};
        }
        // a is exactly divisible by n in the linear part of fraction().
        const v=base*r.a+r.b/2n,err=block.error*r.a;
        const price=v/r.b,rem=v-price*r.b;
        if(rem>=err&&rem+err<r.b)return price;
      }
      quote[key]=String(n);
      return cost(quote,key,heat,bounds,s);
    };
  }
  // Only group consecutive drops whose subtraction cannot change the represented balance.
  // Prices increase with stock. P27 adds at most one per unit and M05 at most one per drop.
  function dropCount(value,after,need,i,stock,award){
    const B=W.Core.BigNum;
    if(!B.eq(value,after))return 1;
    let count=1;
    for(let n=32;n<=65536;n*=2){
      const upper=stock+(n-1)*(2*award+1);
      if(!Number.isSafeInteger(upper)||!Number.isSafeInteger(n*award*100+99))break;
      const fee=need(i,upper);
      if(B.lt(value,fee)||!B.eq(B.sub(value,fee),value))break;
      count=n;
    }
    return count;
  }
  W.Cultivation.ScienceEconomy=Object.freeze({decimal,integer,add,sub,cmp,comparePrice,dropCount,mul,price,cost,batchPrices,cap,maxCapacity,maxLevel,expansion,stop,retain,keepToken,repurchasePercent,kinds,effective});
}(window.WIS));
