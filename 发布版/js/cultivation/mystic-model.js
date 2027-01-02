(function defineMysticModel(W){
  'use strict';
  const {BigNum:B,Amount:A,Registries:G,Resources:Q}=W.Core;
  const C=W.Cultivation.MysticConfig,D=W.Cultivation.ScienceEconomy;
  const M=W.Cultivation.Mystic={};
  const get=s=>s?.cultivation?.systems?.mystic;
  const active=s=>!!get(s)&&G.isCultivationActive(s,'mystic');
  const frozen=s=>!!get(s)?.reading||get(s)?.trial>=0;
  const enabled=s=>active(s)&&get(s).birth>=0&&!frozen(s);
  const stage=s=>enabled(s)?get(s).world.stage:0;
  const softcaps=new Map(W.Core.Config.softcaps.map((row,id)=>[row.name,id+1]));
  const removes=(s,stage)=>enabled(s)&&get(s).ritual>=(softcaps.get(stage.name)??Infinity);
  const has=(s,i)=>W.Meta.Achievements.has(s,'mys'+i);
  const quest=(s,i)=>s.activeChallenge==='mysticQuest'+i;
  const won=(s,i)=>!quest(s,i)&&W.Meta.Challenges.completionCount(s,'mysticQuest'+i)>0;
  const daluoMystic=s=>s.meta.infinity.daluoPath==='mystic'&&s.cultivation.active==='mystic'&&!s.cultivation.additional?.length;
  const ordinary=s=>!s.activeChallenge&&!s.meta.infinity.ringChallengeActive&&!s.meta.infinity.daluoPath&&!s.cultivation.systems.science?.trial&&!s.cultivation.systems.science?.replay&&!s.cultivation.systems.adventurer?.heartRun&&!frozen(s);
  const idx=(i,n=8)=>Number.isInteger(i)&&i>=0&&i<n;
  const arr=(v=0,n=8)=>Array(n).fill(v);
  const copy=v=>JSON.parse(JSON.stringify(v));
  const grant=(list,id)=>{if(!list.includes(id))list.push(id);};
  const sum=a=>a.reduce((s,v)=>s+v,0);
  const count=a=>a.reduce((s,v)=>s+(v?1:0),0);
  const moneyMin=(v,u)=>D.cmp(v,u)<0?v:u;
  function product(start,...factors){
    let result=String(start);
    for(const scale of factors)if(scale!==1)result=D.mul(result,scale);
    return result;
  }
  // ScienceEconomy keeps exact decimal words. Preserve tails in both directions
  // at the public Amount boundary, including small negative debit tails.
  function decimal(amount){
    let up='0',down='0';
    for(const word of A.words(amount)){
      if(word[0]==='-')down=D.addWord(down,word.slice(1),down.length);
      else up=D.addWord(up,word,up.length);
    }
    return down==='0'?up:D.sub(up,down);
  }
  const units=new Map(),baseCosts=new Map();
  function U(r){
    if(!Number.isSafeInteger(r)||r<1)throw Error('无效原理阶位');
    let u=units.get(r);
    if(!u){
      u=(1n<<BigInt(2*(r-1))).toString();
      if(units.size>=128)units.delete(units.keys().next().value);
      units.set(r,u);
    }
    return u;
  }
  // Exponents are sampled as in the shared formula layer. Multiplication by
  // the price unit and every subsequent transaction stay in exact decimal.
  const duration=(r,p=1.45)=>D.add(50,D.mul('6.65',(r-1)**p));
  function standard(r,discount=1){
    let t=baseCosts.get(r);
    if(!t){
      t=product(U(r),6,duration(r));
      if(baseCosts.size>=128)baseCosts.delete(baseCosts.keys().next().value);
      baseCosts.set(r,t);
    }
    return discount===1?t:timesFraction(t,discount);
  }
  // All private wallets, payments, natural receipts and wheel credits use
  // thirds. This makes 1/6 and 1/12 exact. Never divide a wallet for payment.
  const scaled=(v,discount=1)=>product(v,discount===1/6?.5:discount===1/12?.25:discount*3);
  // The public precision policy bounds a credited NET wallet, never a fee.
  // Find the significant decimal place after division by three. Truncating
  // the stored numerator instead would occasionally move the boundary.
  function limitStock(before,total){
    const P=W.Core.ResourcePrecision;
    if(!P?.active()||total==='0')return total;
    const point=total.indexOf('.'),places=point<0?0:total.length-1-point;
    const digits=total.replace('.','').replace(/^0+/,''),n=BigInt(digits);
    const shift=digits.length-(digits[0]<'3'?1:0)-P.places;
    if(shift<=0&&n%3n===0n)return total;
    const factor=10n**BigInt(Math.abs(shift));
    const cut=shift>0?n/(3n*factor)*(3n*factor):n*factor/3n*3n;
    const scale=places-Math.min(0,shift);
    const literal=cut.toString().padStart(scale+1,'0');
    const next=scale?D.decimal(literal.slice(0,-scale)+'.'+literal.slice(-scale)):literal;
    return D.cmp(next,before)>=0?next:D.cmp(total,before)>=0?before:total;
  }
  const creditStock=(previous,amount,total)=>amount==='0'?previous:limitStock(previous,total??D.add(previous,amount));
  const exact=v=>A.divide(D.exact(v),3);
  // Reduce thirds before projecting, including exact tenths and tiny fees.
  const project=v=>v==='0'||v===0?B.ZERO:A?.enabled()?A.project(exact(v)):B.div(D.project(v),3);
  const timesFraction=(v,f)=>f===1/6?D.mul(div3(v),.5):f===1/12?D.mul(div3(v),.25):D.mul(v,f);
  function div3(v){
    const raw=v.replace('.',''),n=BigInt(raw);
    if(n%3n)throw Error('原理价格不能整除');
    const t=(n/3n).toString().padStart(raw.length,'0'),j=v.indexOf('.');
    return D.decimal(j<0?t:t.slice(0,j)+'.'+t.slice(j));
  }
  const ratio=(v,u)=>B.toNumber(B.div(D.project(v),D.project(u)));
  const powerAt=(s,need)=>A.compare(Q.readExact('core.power',s),A.from(need))>=0;
  const firstPower=s=>powerAt(s,'1e100');
  const list=x=>x.r.map((r,i)=>r?i:-1).filter(i=>i>=0);
  const top=x=>Math.max(...x.r);
  const mastered=x=>x.books.filter(i=>i>=108);
  const everMastered=(x,i)=>x.h.paid.some(id=>C.recipes[id].to===108+i);
  const priceClasses=['book','enter','ritual','rite','fold'];
  const hFresh=()=>({
    journey:[],books:[],paid:[],reads:0,ritual:0,fold:false,rank:0,entered:0,won:[],trials:[],trialPlans:arr(null,4),ends:[],boxes:[],
    pages:arr(),depth:arr(),readArts:[],world:0,order:0,worldBooks:[],redone:[],opened:[],methods:[],sealed:[],stories:[],
    layers:arr(),other:arr('0',4),best:0
  });
  const worldFresh=()=>({
    stage:0,layers:arr(),private:arr('0'),allocation:arr(),veil:-1,veilUntil:0,rebuilt:false,returning:false,books:[],redone:[],front:-1,mark:0,orderClock:0,order:'0',bought:[],
    initialHigh:0,echo:'0',naturalN:'0',naturalZ:'0',
    lastN:'0',lastH:'0',lastZ:'0',boxAt:0
  });
  // Same denomination as the wallets. A rank change clears natural receipts,
  // but statistics span all ranks and ordinary rebuilds within a rebirth.
  const emptyStats=()=>({peak:arr('0'),gained:arr('0'),privatePeak:arr('0'),privateGained:arr('0'),partial:false});
  function recordIncome(x,id,balance,gain,dedicated=false){
    const {total,current}=x.stats,peak=dedicated?'privatePeak':'peak',earned=dedicated?'privateGained':'gained';
    if(D.cmp(balance,total[peak][id])>0)total[peak][id]=balance;
    if(D.cmp(balance,current[peak][id])>0)current[peak][id]=balance;
    if(gain==='0')return;
    const old=total[earned][id],sum=D.add(old,gain);
    total[earned][id]=sum;
    current[earned][id]=current[earned][id]===old?sum:D.add(current[earned][id],gain);
  }
  function fresh(){
    return {
      stats:{total:emptyStats(),current:emptyStats()},
      version:1,birth:-1,pin:-1,r:arr(),best:arr(),stock:arr('0'),books:[],paths:[],collated:[],
      elapsed:0,clockRemainder:0,ritual:0,bless:0,swap:false,fuse:false,early:false,deep:false,gate:true,mirror:-1,
      tribute:[],lastBurial:0,burials:0,edict:0,proclaimed:0,paid:false,firstGoogol:-1,firstRing:-1,
      subs:[-1,-1],preview:[false,false],moves:0,firstSubs:false,extraMove:false,altUsed:false,weak:false,truth:-1,
      selected:[-1,-1],locked:[false,false],guest:-1,folds:[],amended:false,mayAmend:false,
      opened:[],seats:arr(-1),locks:arr(),starts:arr(),focus:-1,
      heat:0,peaks:arr(),light:0,offer:0,pending:0,bones:0,natural:arr('0'),
      windows:Array.from({length:6},()=>({ms:0,amount:'0',echo:'0'})),
      items:arr(0,18),progress:arr('0',18),track:-1,h:hFresh(),world:worldFresh(),trial:-1,tests:[null,null,null,null],wins:[],
      unity:0,reading:0,readMs:0,readRemainder:0,carry:0,boost:true,ticket:0,proof:null,
      replay:false,library:false,auto:M.newAuto(),plans:[],guide:-1,priority:[],queue:[],orders:{},sacrifice:[],
      other:arr('0',4),lastAction:0
    };
  }
  const anchors=[[0,0],[40,10],[180,100],[540,1000],[1200,1e4],[2220,1e5],[3600,1e6],[5400,1e7],[14400,1e10],[86400,1e22]];
  const bands=[[0,1,0,0],[10,3.25,.05,.02],[100,5,.10,.05],[1000,10,.15,.10],[1e4,25,.2,.15],[1e5,50,.25,.2],[1e6,100,.3,.25]];
  // Save accepted integer milliseconds only. Reward and high-water mark are
  // projections of committed time, never of the system clock or an open run.
  function score(ms){
    if(!Number.isSafeInteger(ms)||ms<0)throw Error('无效研读时长');
    const t=ms/1000;
    let log=0;
    if(t<40)log=Math.log10(Math.floor(t/4));
    else if(t>86400)log=22*Math.sqrt(t/86400);
    else for(let j=2;j<anchors.length;j++){
      const [a,u]=anchors[j-1],[b,v]=anchors[j];
      if(t<=b){log=t===b?Math.log10(v):Math.log10(u)+Math.log10(v/u)*(t-a)/(b-a);break;}
    }
    const layers=t<40?Math.floor(t/4):log<=15?Math.floor(10**log):B.pow10(log);
    const n=log>15?1e15:layers;
    if(n<=1e6){
      let j=0;
      while(bands[j][0]<n)j++;
      const b=bands[j],a=bands[Math.max(0,j-1)];
      const q=n===b[0]?1:Math.log((1+n)/(1+a[0]))/Math.log((1+b[0])/(1+a[0]));
      const at=i=>q===1?b[i]:a[i]+(b[i]-a[i])*q;
      return {ms,layers,n,log:n?Math.log10(n):0,M:at(1),b:at(2),g:at(3)};
    }
    if(log<=15)log=Math.log10(n);
    const l=log-6;
    return {ms,layers,n,log,M:100*(1+l)**.65,b:.3+.05*l/(1+l),g:.25+.05*l/(1+l)};
  }
  const emptyScore=Object.freeze(score(0));
  // The outer reset moved the old score into outerRecords. Only the live
  // ledger earns bonuses here. Keep ordinary-only mechanics separate.
  const unityEnabled=s=>ordinary(s)||(daluoMystic(s)&&!frozen(s)&&!M.conflict(s));
  const rewards=(s,x=get(s))=>x&&x.unity&&unityEnabled(s)?score(x.unity):emptyScore;
  function settleReading(x,keep){
    if(!x.reading)return false;
    const prev=x.unity;
    x.unity+=x.readMs;x.reading=0;x.readMs=0;x.h.best=Math.max(x.h.best,x.unity);
    if(keep||x.unity>=3600000)x.carry=0;
    else if(prev<2220000&&x.unity>=2220000)x.carry=3;
    else if(prev<4000&&x.unity>=4000)x.carry=1;
    return true;
  }
  const priceR=(x,i)=>x.birth===6&&x.gate?C.early[i]:C.entry[i];
  const seats=x=>count([x.h.ritual>=2,x.h.ritual>=3,x.h.ritual>=6,x.h.fold,x.h.ritual>=10,x.h.world>0,x.h.best>=540000,x.h.best>=1200000]);
  const available=(s,x)=>x.ritual>=2&&!quest(s,3)&&!quest(s,5)?seats(x):0;
  const realName=i=>C.signs[i]||'未选择';
  const tag=(id,i)=>C.books[id]?.tags.find(t=>t[0]===i)?.[1]||0;
  const bookData=new WeakMap();
  function knowledge(x){
    const cached=bookData.get(x);
    if(cached&&cached.books===x.books&&cached.k===x.books.length)return cached;
    const owns=new Set(x.books),tags=arr(),ids=arr(-1);
    for(const id of x.books)for(const [i,l] of C.books[id].tags){
      if(l>tags[i]){tags[i]=l;ids[i]=id;}
    }
    const d=C.chains.map(chain=>{let n=0;while(n<chain.length&&owns.has(chain[n]))n++;return n;});
    const o={books:x.books,k:x.books.length,owns,tags,ids,d,grand:mastered(x),c:sum(d.map(n=>Math.min(4,n)))};
    bookData.set(x,o);
    return o;
  }
  function proofActive(s,x=get(s)){
    const p=x?.proof;
    return !!(p&&!p.expired&&p.limit&&ordinary(s)&&s.cultivation.active===p.primary&&
      G.activeCultivationIds(s).length>=p.count&&x.ritual<p.limit&&top(x)<=C.rituals[p.limit-1].q);
  }
  function proofOffer(s,x=get(s)){
    let limit=0;
    while(limit<13&&powerAt(s,C.rituals[limit].power))limit++;
    const count=G.activeCultivationIds(s).length+1;
    return {primary:s.cultivation.active,count,limit,expired:false,
      advanced:!!(x&&rewards(s,x).n>=1e4&&C.signs.every((_,i)=>everMastered(x,i)))};
  }
  function onSelected(s,former){
    const x=get(s);
    if(!x)return;
    if(!x.proof&&former?.primary&&ordinary(s))x.proof=former;
    if(x.proof&&!proofActive(s,x)&&ordinary(s))x.proof.expired=true;
  }
  const proofFactor=(s,x,y)=>proofActive(s,x)?(x.proof.advanced&&y.n>=1e4?1/6:1/4)*(x.proof.count>2?.5:1):1;
  function freshRun(prev,mode='run',keep=false,limit=0){
    const x=fresh();
    if(!prev)return x;
    const outer=mode==='outer',ordinaryReset=mode==='infinity',run=mode==='run';
    for(const k of ['h','plans','auto','track','ticket'])x[k]=copy(prev[k]);
    x.stats.total=copy(prev.stats.total);
    if(run)x.stats.current=copy(prev.stats.current);
    if(run)x.other=prev.other.slice();
    else x.h.other=x.h.other.map((v,j)=>BigInt(prev.other[j])>BigInt(v)?prev.other[j]:v);
    if(!outer)x.items=run?prev.items.slice():prev.items.map(n=>Math.min(n,limit));
    if(run){x.proof=copy(prev.proof);if(x.proof)x.proof.expired=true;}
    if(run||keep&&!outer){x.wins=prev.wins.slice();x.tests=copy(prev.tests);}
    if(run||!outer&&keep||ordinaryReset&&(prev.carry||prev.unity>=3600000)){
      x.unity=prev.unity;x.readRemainder=prev.readRemainder;
      x.carry=run?prev.carry:keep||prev.unity>=3600000?0:prev.carry-1;
    }
    return x;
  }
  Object.assign(M,{get,active,enabled,stage,frozen,ordinary,daluoMystic,unityEnabled,removes,has,quest,won,idx,arr,copy,grant,sum,count,moneyMin,product,decimal,
    U,duration,scaled,limitStock,creditStock,exact,project,standard,timesFraction,ratio,powerAt,firstPower,list,top,mastered,everMastered,priceClasses,worldFresh,
    emptyStats,recordIncome,fresh,freshRun,anchors,bands,score,rewards,settleReading,priceR,seats,available,realName,tag,knowledge,proofOffer,proofActive,
    proofFactor,onSelected});
}(window.WIS));
