(function defineAdventurerLevels(W){
  'use strict';
  const B=W.Core.BigNum,D=W.Cultivation.ScienceEconomy;
  // The wire format keeps ordinary integers unchanged. Beyond the safe range
  // store all digits; BigInt is local to the arithmetic, never a JSON value.
  const limit=BigInt(Number.MAX_SAFE_INTEGER);
  const pack=n=>n<=limit?Number(n):String(n);
  const wide=n=>typeof n==='string';
  const validWide=n=>D.grade(n)&&D.comparePrice(n,String(limit))>0;
  const compare=(a,b)=>!wide(a)&&!wide(b)?a-b:D.comparePrice(String(a),String(b));
  const add=(a,b)=>!wide(a)&&Number.isSafeInteger(a+b)?a+b:pack(BigInt(a)+BigInt(b));
  const project=n=>B.BN(D.project(n));
  const caps=[null,10000,30000,100000,null];
  const cap=x=>x.god?caps[x.god]:x.cap;
  function full(x){
    const max=cap(x);
    return max!==null&&x.level>=max;
  }
  const highest=x=>wide(x.high)?x.high:Math.max(x.high,x.best);
  function reached(x,level){
    x.level=level;
    if(compare(level,x.high)>0)x.high=level;
  }

  // God levels cost 10*level XP. Keep the exact fraction when automatic
  // levels rescale existing XP. Project only for the two UI readouts.
  function fraction(v){
    if(typeof v==='object')return [BigInt(v.n),BigInt(v.d)];
    if(wide(v)||Number.isInteger(v))return [BigInt(v),1n];
    const [i,f='']=D.decimal(v).split('.');
    return [BigInt(i+f),10n**BigInt(f.length)];
  }
  function gcd(a,b){
    while(b){const r=a%b;a=b;b=r;}
    return a;
  }
  function storeExp(n,d){
    if(!n)return 0;
    const g=gcd(n,d);
    return d===g?pack(n/g):{n:String(n/g),d:String(d/g)};
  }
  const validRatio=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===2&&
    D.grade(v.n)&&v.n!=='0'&&D.grade(v.d)&&v.d!=='0'&&v.d!=='1'&&gcd(BigInt(v.n),BigInt(v.d))===1n;
  const experience=x=>typeof x.exp==='object'?B.div(project(x.exp.n),project(x.exp.d)):x.exp;
  const need=level=>wide(level)||!Number.isSafeInteger(10*level)?String(level)+'0':10*level;

  function gainExperience(x,gain,retrain){
    if(!gain&&!x.exp)return;
    let [n,d]=fraction(x.exp);
    if(gain){
      const [a,b]=fraction(gain);
      n=n*b+a*d;d*=b;
    }
    let start=BigInt(x.level);
    if(n<10n*start*d){if(gain)x.exp=storeExp(n,d);return;}
    // Sum 10*(start+i) for a batch. Crossing the old best removes the
    // re-training bonus from the excess exactly once, as in the scalar loop.
    const cost=count=>5n*count*(2n*start+count-1n);
    const gap=BigInt(highest(x))-start;
    if(gap>0n&&cost(gap)*d<=n){
      const [a,b]=fraction(retrain());
      n=(n-cost(gap)*d)*b;d*=a;start+=gap;
    }
    const budget=n/d;
    let lo=0n,hi=1n;
    while(cost(hi)<=budget){lo=hi;hi*=2n;}
    while(hi-lo>1n){
      const mid=(lo+hi)/2n;
      if(cost(mid)<=budget)lo=mid;else hi=mid;
    }
    x.exp=storeExp(n-cost(lo)*d,d);
    reached(x,pack(start+lo));
  }

  // L^(4/5) is shared by the two goddess incomes. A wide level may not fit
  // in a Number. Take the integer fifth root with 18 fractional digits.
  function goddessRates(level,gm){
    if(!wide(level)){
      const power=level**.8;
      return {goddessLevel:.01*power,goddessGrowth:.1*power*gm};
    }
    const n=BigInt(level)**4n*10n**90n;
    let root=1n<<BigInt(Math.ceil(n.toString(2).length/5));
    for(;;){
      const next=(4n*root+n/(root**4n))/5n;
      if(next>=root)break;
      root=next;
    }
    return {goddessLevel:D.mul(root,'1e-20'),goddessGrowth:D.mul(D.mul(root,'1e-19'),gm)};
  }
  const sumRates=(base,bonus)=>wide(bonus)?D.add(base,bonus):base+bonus;
  const scaleRate=(rate,seconds)=>wide(rate)?D.mul(rate,seconds):rate*seconds;
  function splitWide(delta,carry){
    const [integer,fraction='0']=D.add(delta,carry).split('.');
    // A value just below one must not round up to an invalid saved carry.
    return {whole:pack(BigInt(integer)),carry:Math.min(Number('0.'+fraction),1-Number.EPSILON/2)};
  }
  function autoLevel(x,delta){
    const max=cap(x),progress=wide(delta)?0:x.ascend+delta;
    const whole=Math.floor(progress);
    // The next XP requirement can cross the safe range before the level does.
    if(!wide(delta)&&(max!==null||!wide(x.level)&&typeof x.exp==='number'&&Number.isSafeInteger(10*(x.level+whole)))){
      const count=max===null?whole:Math.min(max-x.level,whole);
      x.exp*=(x.level+count)/x.level;
      reached(x,x.level+count);
      x.ascend=progress-count;
      if(full(x))x.exp=x.ascend=0;
      return;
    }
    // Split before adding the carry so a huge single tick cannot swallow it.
    let count;
    if(wide(delta)){
      const split=splitWide(delta,x.ascend);
      count=BigInt(split.whole);x.ascend=split.carry;
    }else{
      const integer=Math.floor(delta),rest=x.ascend+(delta-integer);
      count=BigInt(integer)+BigInt(Math.floor(rest));
      x.ascend=rest-Math.floor(rest);
    }
    if(!count)return;
    const old=BigInt(x.level),next=old+count;
    if(x.exp){
      const [n,d]=fraction(x.exp);
      x.exp=storeExp(n*next,d*old);
    }
    reached(x,pack(next));
  }
  W.Cultivation.AdventurerLevels=Object.freeze({pack,wide,validWide,compare,add,project,cap,full,highest,
    validRatio,experience,need,gainExperience,autoLevel,goddessRates,sumRates,scaleRate,splitWide});
}(window.WIS));
