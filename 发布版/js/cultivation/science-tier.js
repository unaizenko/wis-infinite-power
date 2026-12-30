(function defineScienceTier(W){
'use strict';
// Authoritative high-tier integers. Mantissa has 72 places. Construction
// uses a coarser 36-place grid so neighbouring cumulative prices remain
// distinguishable. Rank is used for search only, never as a level or fee.
const gate=15000;
const L=W.Cultivation.ScienceLedger;
const width=72,maxBatch=10n**18n;
// Codec budget for an untrusted exponent, not for a transient product.
// All arithmetic stays in BigInt until an explicit rate/display projection.
const tiny=v=>typeof v==='string'&&v[72]==='e'&&v[73]==='-'&&/^[1-9]\d{71}e-[1-9]\d{4,4095}$/.test(v)&&BigInt(v.slice(74))>10000n;
const wide=v=>L.sparse(v)||tiny(v)||typeof v==='string'&&v.length>89&&v[72]==='e'&&compact(v);
const ten=n=>10n**BigInt(n);
const insist=(condition,why)=>{if(!condition)throw RangeError(why);};
const zero=Object.freeze({c:0n,e:0n});
function value(c,e=0n,up=false){
  insist(c>=0n,'negative quantity');
  if(!c)return zero;
  const shift=String(c).length-width;
  if(shift>0){
    const base=ten(shift);
    c=(c+(up?base-1n:0n))/base;
    if(c===ten(width)){c/=10n;e++;}
  }else if(shift<0)c*=ten(-shift);
  e+=BigInt(shift);
  return Object.freeze({c,e});
}
const one=value(1n);
function cmp(a,b){
  if(!a.c||!b.c||a.e===b.e)return a.c===b.c?0:a.c>b.c?1:-1;
  return a.e>b.e?1:-1;
}
function sum(a,b,up=false){
  if(!a.c||!b.c)return a.c?a:b;
  if(a.e<b.e)return sum(b,a,up);
  const gap=a.e-b.e;
  if(gap>BigInt(width))return up?value(a.c+1n,a.e):a;
  return value(a.c*ten(gap)+b.c,b.e,up);
}
function minus(a,b,up=false){
  if(!b.c)return a;
  insist(cmp(a,b)>=0,'unfunded debit');
  if(a.e-b.e>BigInt(width))return up?a:value(a.c*10n-1n,a.e-1n);
  return value(a.c*ten(a.e-b.e)-b.c,b.e,up);
}
const mul=(a,b)=>value(a.c*b.c,a.e+b.e);
function div(a,b){
  insist(b.c>0n,'zero divisor');
  return value(a.c*ten(width+2)/b.c,a.e-b.e-BigInt(width+2));
}
function power(a,n){
  let out=one;
  for(;n;n>>=1n){
    if(n&1n)out=mul(out,a);
    if(n>1n)a=mul(a,a);
  }
  return out;
}
// Integer twentieth root at constant width. Compute n^(43/20) after
// reducing the exponent modulo 20, without ever expanding 10^order.
function area(n){
  if(!n.c)return zero;
  const exp=43n*n.e,rem=(exp%20n+20n)%20n;
  const a=n.c**43n*ten(rem);
  let v=1n<<BigInt(Math.ceil(a.toString(2).length/20));
  for(let i=0;i<64;i++){
    const w=(19n*v+a/v**19n)/20n;
    if(w>=v){
      insist(v**20n<=a&&(v+1n)**20n>a,'uncertified price');
      return value(v,(exp-rem)/20n);
    }
    v=w;
  }
  throw Error('root budget');
}
const growth=value(101n,-2n),idle=value(10001n,-4n),fixed=value(1750n);
function advance(level,capacity,count){
  if(!count)return {level,capacity};
  insist(count>=0n&&count<=maxBatch,'unsupported expansion count');
  const next=mul(level,power(growth,count));
  const delta=sum(mul(minus(next,level),value(1n,-3n)),mul(fixed,value(count)));
  return {level:next,capacity:sum(capacity,delta)};
}

const compact=v=>typeof v==='string'&&v.length>=75&&v.length<=4170&&/^[1-9]\d{71}e\+[1-9]\d{0,4095}$/.test(v);
const high=v=>compact(v)||typeof v==='string'&&v.length>=gate&&/^\d+$/.test(v);
const active=x=>high(x.limit);
function read(v){
  if(typeof v==='bigint')return value(v);
  if(L.sparse(v))return read(L.round(v,72));
  if(W.Core.BigNum.isDecimal(v)&&v.sign>0&&v.layer===2&&Math.abs(v.mag)>=15)
    return read(W.Core.Penalties.scienceRateWord(v.mag));
  const t=String(v);
  const m=/^(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d{1,4096}))?$/.exec(t);
  if(!m)throw Error('科幻高段数值格式错误');
  const digits=(m[1]+(m[2]||'')).replace(/^0+/,'');
  if(!digits)return zero;
  const head=digits.slice(0,width);
  return value(BigInt(head),BigInt(m[3]||0)+BigInt(digits.length-head.length-(m[2]?.length||0)));
}
function text(n){
  if(!n.c)return '0';
  const digits=String(n.c);
  if(n.e>0n){
    const e=String(n.e);
    insist(e.length<=4096,'科幻指数超出当前存档协议');
    return digits+'e+'+e;
  }
  if(!n.e)return digits;
  if(n.e< -10000n){
    insist(String(-n.e).length<=4096,'科幻负指数超出存档协议');
    return digits+'e'+n.e;
  }
  const p=width+Number(n.e);
  return (p<=0?'0.'+'0'.repeat(-p)+digits:digits.slice(0,p)+'.'+digits.slice(p)).replace(/0+$/,'').replace(/\.$/,'');
}
function digits(v){
  const n=read(v);
  return n.c?n.e+72n:1n;
}
function order(v){
  const size=digits(v);
  return size<=9007199254740991n?Number(size):size;
}
// Projection is not an ordering, fee or authorization. For huge
// orders explicitly choose the layer instead of parsing Infinity.
function project(v){
  const n=read(v),B=W.Core.BigNum;
  if(!n.c)return B.ZERO;
  const order=n.e+71n;
  const head=Number(String(n.c).slice(0,17))/1e16;
  if(order> -9000000000000000n&&order<9000000000000000n)return B.Decimal.fromComponents(1,1,Number(order)+Math.log10(head));
  const d=String(order<0n?-order:order);
  return B.Decimal.fromComponents(1,2,(order<0n?-1:1)*(d.length-1+Math.log10(Number(d.slice(0,16))/1e15)));
}
function round(v,places){
  const n=read(v),unit=ten(width-places);
  return text(value(n.c/unit*unit,n.e));
}
const grid=10n**35n,span=grid*9n,trim=10n**36n;
function rank(v){
  const n=read(v);
  if(!n.c)return 0n;
  if(n.e< -36n)return n.c/ten(-n.e);
  return (n.e+36n)*span+n.c/trim;
}
function device(index){
  insist(index>=0n,'negative device index');
  if(index<grid)return String(index);
  const offset=(index-grid)/span;
  return text(value(index-offset*span,offset));
}
const sub=(a,b)=>text(minus(read(a),read(b)));
const add=(a,b)=>text(sum(read(a),read(b)));
const times=(a,b)=>text(mul(read(a),read(b)));
const compare=(a,b)=>cmp(read(a),read(b));
const ratio=(a,b)=>text(div(read(a),read(b)));
const gridText=n=>device(rank(text(n)));
function target(x,count=1n){
  const l=read(x.limit),c=read(x.capacity??times(add(x.limit,1),10));
  const end=advance(l,c,count),prior=advance(l,c,count-1n);
  const stop=x.prefs.stages.reduce((v,p)=>compare(p.limit,x.limit)>0&&(!v||compare(v,p.limit)>0)?p.limit:v,null);
  return {level:stop&&cmp(end.level,read(stop))>=0?stop:text(end.level),
    capacity:gridText(end.capacity),previous:gridText(prior.capacity)};
}
function grow(x,n){
  return text(mul(read(x.limit),power(idle,BigInt(n))));
}
function toCredit(v){
  const n=read(v);
  return n.e>=0n?maxBatch:n.e< -72n?0n:n.c/ten(-n.e);
}
function fitsCapacity(x){
  // Final tier of maxCapacity is sum floor(i/100000) + 1750*i.
  // Use the exact integer validator before the transition, and the
  // high-unit upper envelope only on compact levels.
  const n=read(x.limit),c=read(x.capacity);
  // Compare the scaled polynomial without packing L^2 into a save
  // field. Exact integer coefficients also cover the equality case.
  if(2n*(n.e+71n)-6n>c.e+71n)return true;
  if(2n*(n.e+71n)+2n<c.e+71n)return false;
  const scale=n.e*2n-6n;
  const diff=c.e-scale;
  const left=diff>=0n?c.c*ten(diff):c.c;
  const right=5n*n.c*n.c*(diff<0n?ten(-diff):1n);
  // The linear term is positive and smaller than a unit of the
  // comparison grid because compact L has at least 15,000 digits.
  return left<=right;
}

// At the final tier the logarithmic surcharge is constant. Integral
// offsets cancel. Apply the same discount on both sides of any old-row
// break and round the cumulative endpoints once on the new grid.
const curve=div(value(3255n*20n*1000000n),mul(value(43n),area(value(1000n))));
const boundary=10n**36n,keys=['acc','joules','power'];
function prices(x,heat,s,fraction,batchPrices){
  const memo=new Map(),coeff=new Map();
  const small={...x,limit:'1000000000000000000000',old:{}};
  const old={};
  for(const k of keys){
    old[k]=rank(x.old[k]);
    small.old[k]=String(old[k]<boundary?old[k]:boundary);
  }
  const low=batchPrices(small,heat,s);
  function endpoint(i){
    if(!memo.has(i))memo.set(i,area(read(device(i))));
    return memo.get(i);
  }
  function factor(k,before){
    const id=k+before;
    if(!coeff.has(id)){
      const [a,b]=fraction(x,k,0n,heat,s,10n**21n,before?1n:0n);
      const surcharge=x.reality?.owned.includes('M32')?111n:122n;
      coeff.set(id,mul(curve,div(value(a*surcharge),value(b*100n))));
    }
    return coeff.get(id);
  }
  function price(k,start,end=start+1n){
    if(start>=end)return '0';
    if(end<=boundary)return String(low(k,start,end));
    let fee='0';
    if(start<boundary){fee=String(low(k,start,boundary));start=boundary;}
    while(start<end){
      const stop=start<old[k]&&old[k]<end?old[k]:end;
      const a=factor(k,start<old[k]);
      const from=mul(a,endpoint(start)),to=mul(a,endpoint(stop));
      insist(cmp(to,from)>0,'高段设备价格没有递增');
      fee=L.add(fee,L.sub(text(to),text(from)));
      start=stop;
    }
    return fee;
  }
  return price;
}
const min=(a,b)=>a<b?a:b,max=(a,b)=>a>b?a:b;
const half=i=>i<boundary?(i+1n)/2n:rank(times(device(i),'0.5'));
function canPay(x,wallet,fee){
  const prepaid=x.deviceReserve;
  if(!prepaid)return L.cmp(wallet,fee)>=0;
  return L.cmp(prepaid,fee)>=0||L.cmp(wallet,L.sub(fee,prepaid))>=0;
}
function quotation(x,price,goal){
  const fee=price('acc',rank(x.acc),goal.acc);
  const gen=L.add(price('joules',rank(x.joules),goal.joules),price('power',rank(x.power),goal.power));
  return {tier:true,acc:device(goal.acc),joules:device(goal.joules),power:device(goal.power),fee:L.add(fee,gen),gen};
}
// Search a monotone grid interval. Its width is bounded by the exponent
// coordinate and 36 coefficient digits, never by the expanded level.
function* purchase(x,price,manual,one,mode,immediate,raise,gens){
  const cap=rank(x.capacity);
  const from=Object.fromEntries(keys.map(k=>[k,rank(x[k])]));
  const wallet=manual?x.token:L.sub(x.token,x.reserved);
  const bill=goal=>quotation(x,price,goal);
  let cursor={...from},q=bill(cursor);
  function* buy(start,end,at){
    if(start>=end)return true;
    const accept=i=>{
      const g=at(i),next=bill(g);
      if(!canPay(x,wallet,next.fee))return false;
      cursor=g;q=next;return true;
    };
    if(!accept(start+1n))return false;
    if(end===start+1n||accept(end))return true;
    let lo=start+1n,hi=end;
    while(hi>lo+1n){
      yield;
      const mid=(hi+lo)/2n;
      if(accept(mid))lo=mid;else hi=mid;
    }
    return false;
  }
  if(manual){
    const end=manual==='acc'?cap:cursor.acc;
    yield* buy(cursor[manual],one?min(cursor[manual]+1n,end):end,n=>({...from,[manual]:n}));
    return q;
  }
  if(immediate&&cursor.acc===cap)return q;
  function* catchUp(end){
    if(!gens.length)return true;
    if(mode===0){
      for(const k of gens){
        const start=cursor;
        if(!(yield* buy(start[k],end,n=>({...start,[k]:n}))))return false;
      }
      return true;
    }
    const start=cursor,lo=gens.reduce((v,k)=>min(v,start[k]),end);
    const equalize=n=>Object.assign({...start},...gens.map(k=>({[k]:max(start[k],n)})));
    if(yield* buy(lo,end,equalize))return true;
    for(const k of gens)if(cursor[k]<end&&cursor[k]===gens.reduce((v,j)=>min(v,cursor[j]),end)){
      const current=cursor;
      if(!(yield* buy(current[k],current[k]+1n,n=>({...current,[k]:n}))))break;
    }
    return false;
  }
  if(!raise){yield* catchUp(cursor.acc);return q;}
  if(mode===3||!gens.length){
    if((yield* buy(cursor.acc,cap,n=>({...from,acc:n})))&&!immediate)yield* catchUp(cap);
    return q;
  }
  if(!(yield* catchUp(mode===1?half(cursor.acc):cursor.acc)))return q;
  const start=cursor;
  const linked=n=>{
    const goal=mode===1?half(n):n;
    return Object.assign({...start,acc:n},...gens.map(k=>({[k]:max(start[k],goal)})));
  };
  const end=immediate&&mode!==1?cap-1n:cap;
  if(!(yield* buy(cursor.acc,end,linked))){
    if(mode!==1){
      const row=cursor;
      if(yield* buy(row.acc,row.acc+1n,n=>({...row,acc:n})))yield* catchUp(cursor.acc);
    }
    return q;
  }
  if(end!==cap){const row=cursor;yield* buy(end,cap,n=>({...row,acc:n}));}
  else if(!immediate)yield* catchUp(cap);
  return q;
}
// All devices are retained. Bulk only until the first strategy boundary.
// A failed prefix leaves the partial row to purchase() in original order.
function* prefix(x,price,credit,mode,wait){
  const a=x.prefs.auto,wallet=L.sub(x.token,x.reserved),available=toCredit(credit);
  if(!a.acc||!a.expand||available<2n||wallet==='0'&&!x.deviceReserve||x.tech.G02&&x.seeds<20||
     wait&&(!a.joules||!a.power))return null;
  const first=rank(x.acc);
  if(keys.some(k=>rank(x.old[k])>rank(x[k])||rank(x[k])>first))return null;
  // Above the final tier even the accumulator alone costs more than
  // 10^(b/110-10) after b complete expansions. Keep one extra endpoint.
  let hi=min(available,(max(digits(wallet),digits(x.deviceReserve||0))+12n)*110n);
  const stop=x.prefs.stages.reduce((v,p)=>compare(p.limit,x.limit)>0&&(!v||compare(v,p.limit)>0)?p.limit:v,null);
  if(stop&&compare(target(x,hi).level,stop)>=0){
    let low=0n;
    while(hi-low>1n){
      yield;const mid=(low+hi)/2n;
      if(compare(target(x,mid).level,stop)>=0)hi=mid;else low=mid;
    }
  }
  function quote(n,refill){
    const end=target(x,n),prev=rank(end.previous),acc=refill?rank(end.capacity):prev;
    const goal=wait?prev:mode===1?half(prev):prev-1n;
    const old={acc:prev},to={acc};
    for(const k of ['joules','power']){
      old[k]=a[k]&&mode!==3?max(rank(x[k]),goal):rank(x[k]);
      to[k]=refill&&a[k]?acc:old[k];
    }
    const q=quotation(x,price,to);
    if(!canPay(x,wallet,q.fee))return null;
    return {q,target:end,count:n,old:Object.fromEntries(keys.map(k=>[k,device(old[k])])),refill};
  }
  if(hi<2n)return null;
  // A dry wallet can reject a remote full-block trial without a root.
  if(!quote(1n,false))return null;
  if(hi===available&&(!stop||compare(target(x,hi).level,stop)<0)){
    const full=quote(hi,true);if(full)return full;
  }
  let best=quote(hi,false);
  if(best)return best;
  let lo=1n;
  while(hi-lo>1n){
    yield;const mid=(lo+hi)/2n,probe=quote(mid,false);
    if(probe){best=probe;lo=mid;}else hi=mid;
  }
  return best;
}
// Validate the candidate before installing any of its roots. Decode the
// changed subsystem through the cold reader on representation changes.
// Ordinary steps need only the anchor, grid and live wallet invariants.
function checkCandidate(candidate,prior){
  const next=candidate?.cultivation?.systems?.science;
  if(!next)return;
  const prev=prior?.cultivation?.systems?.science;
  const D=W.Cultivation.ScienceEconomy;
  const changed=(a,b)=>!!a&&(!b||a.tier!==b.tier||
    ['token','deviceReserve','limit','capacity'].some(k=>wide(a[k])&&!wide(b[k]))||
    typeof a.tierGrowth?.ticks!==typeof b.tierGrowth?.ticks&&typeof a.tierGrowth?.ticks==='string'||
    [a.incomePool?.token,a.deviceReserve,a.reality?.paid,a.reality?.incomePool?.hm].some((v,i)=>
      L.paged(v)&&!L.paged([b.incomePool?.token,b.deviceReserve,b.reality?.paid,b.reality?.incomePool?.hm][i])));
  for(const x of [next,next.replay]){
    if(x?.tier!==1)continue;
    if(!compact(x.limit)||!fitsCapacity(x)||!D.money(x.token)||D.cmp(x.token,x.reserved)<0||
       x.tierGrowth&&grow(x.tierGrowth,x.tierGrowth.ticks)!==x.limit||
       ['capacity',...keys].some(k=>device(rank(x[k]))!==x[k]||rank(x[k])>rank(x.capacity)))
      throw Object.assign(Error('科幻候选未通过容量、刻度或余额校验'),{code:'science-candidate-invalid'});
  }
  if(changed(next,prev)||changed(next.replay,prev?.replay)||
      W.Core.SaveCompatibility.wideFile(candidate)&&!W.Core.SaveCompatibility.wideFile(prior)){
    const record=JSON.parse(JSON.stringify(next));
    W.Cultivation.ScienceModel.validate(record,candidate);
    W.Core.IncomePool.validate({cultivation:{systems:{science:record}}});
  }
}
W.Cultivation.ScienceTier=Object.freeze({checkCandidate,gate,tiny,compact,wide,digits,project,high,active,rank,device,order,fitsCapacity,canPay,
  encode:v=>text(read(v)),round,add,sub,times,ratio,compare,target,grow,prices,purchase,prefix});
}(window.WIS));
