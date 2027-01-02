(function defineMysticWorld(W){
  'use strict';
  const C=W.Cultivation.MysticConfig,M=W.Cultivation.Mystic,D=W.Cultivation.ScienceEconomy;
  const {BigNum:B,Amount:A,Resources:Q,Effects:E}=W.Core;
  const H=W.Meta.HighMultiverse,U=W.Meta.UniverseCoefficients;
  const {get,has,idx,grant,arr,sum,fail,product,scaled,won}=M;
  const orderOf=s=>H.get(s).order;
  const rawKeys=[U.keys[0],U.keys[1],H.key,U.keys[2]];
  const stock=(s,j)=>U.quantity(s,rawKeys[j]);
  const reached=(s,j,amount)=>A.compare(stock(s,j),amount)>=0;
  const cost=(r,k,...factors)=>scaled(product(M.U(r),k,...factors));
  const free=(x,j,lock)=>lock&&D.cmp(x.stock[j],lock[j])<0?'0':lock?D.sub(x.stock[j],lock[j]):x.stock[j];
  const high=o=>o.x.world.stage>=3;
  const endlessEcho=x=>x.wins.includes(3);
  const pageRetention=x=>(x.wins.includes(0)?.5:1/3)+.03*Math.min(C.treasures[16].limit,x.items[16]);
  const rewriteActive=(x,id)=>x.world.redone.includes(id)&&(x.birth===id||endlessEcho(x));
  function worldQuote(o,kind,id,v={},locks){
    const {s,x,books,i,r,R,y}=o,a=x.world,t=a.stage;
    const Cn=key=>W.Meta.Infinity.has(s,key);
    let bills=arr('0'),special=null,extra=null;
    if(kind==='create'){
      if(t||!Cn('C1'))return fail(t?'已经创世':'需要无限强化 C1');
      if(x.ritual!==13||o.F!==8||R<37||Math.min(...r)<20)return fail('需完成无边之环、8 次合卷，八种原理均达 20 阶');
      if(!M.firstPower(s))return fail('战力需达到 1e100');
      if(books.grand.length<4||!books.owns.has(108+i))return fail('需本命大成卷与另三部大成卷');
      bills=arr(cost(20,120));
      const fee=cost(37,200),payer=v.payer??-1;
      if(payer!==-1&&!idx(payer))return fail('额外付款方无效');
      const target=payer===-1?[i,...o.own].find(j=>D.cmp(free(x,j,locks),D.add(fee,bills[j]))>=0)??i:payer;
      bills[target]=D.add(bills[target],fee);extra=target;
    }else if(kind==='world'){
      const row=C.world[id];
      if(!t||!row||a.books.includes(id))return fail('请先创世或选择未读的世界卷');
      if(!books.owns.has(108+id)||r[id]<20)return fail('需要'+M.name(108+id)+'，对应原理需达到 20 阶');
      if(!reached(s,0,row.need))return fail('单体系数需达到 '+row.need);
      bills[id]=cost(37,row.c,has(s,20)&&a.rebuilt?.75:1);
    }else if(kind==='front'){
      if(!t||id!==-1&&!a.books.includes(id)||id===a.front)return fail('首页仅能用本轮已读世界卷');
    }else if(kind==='multi'){
      if(t!==1||!Cn('C5')||a.books.length<4||!reached(s,0,1000))return fail('需 C5、4 部世界卷和 1,000 单体系数');
      bills=arr(cost(37,40));
    }else if(kind==='reread'){
      const row=C.world[id];
      if(t<2||!row||!a.books.includes(id)||a.redone.includes(id))return fail('进入多元后，每部已读世界卷可回读一次');
      if(!id?!reached(s,1,5):t<3||BigInt(orderOf(s))<BigInt(row.order))return fail(id?'需要本系高阶 N^'+row.order:'需要 N²≥5');
      bills[id]=cost(37,row.fee,has(s,18)?.80:1);
    }else if(kind==='high'){
      if(t!==2||!Cn('C6')||!a.redone.includes(0)||!reached(s,1,10))return fail('需 C6、10 多元系数和《余烬生天》');
      if(!H.unlocked(s)){
        extra=H.preview(s);
        if(!extra.enoughPoints)return fail('首次开立还需 '+extra.cost+' 无限点');
      }
      bills=arr(cost(37,60));
    }else if(kind==='promote'){
      if(t<3||!H.preview(s).allowed)return fail('公共升阶条件不足');
    }else if(kind==='box'){
      if(t!==3||!Cn('C8')||a.redone.length!==8||a.books.length!==8||
        BigInt(orderOf(s))<99n||!reached(s,2,10))return fail('需 C8、8 次回读、高阶达到 N⁹⁹ 且系数达到 10');
      bills=arr(cost(37,240));
    }else if(kind==='mark'){
      if(t!==4||!idx(id,3)||a.mark===id)return fail('入盒后可选一种新题记');
    }else if(kind==='veil'){
      if(!t||id===a.veil||id!==-1&&!M.veilAllowed(a,y,id))return fail('尚未满足这重帷幕的开启条件');
      if(x.elapsed<a.veilUntil)return fail('换帷间隔 60 秒');
    }else if(kind==='write'){
      if(t!==4||!idx(id))return fail('入盒后方可续写');
      const layer=a.layers[id]+1;
      if(v.layer!=null&&v.layer!==layer)return fail('层数已改变');
      if(r[id]<37+layer)return fail(C.signs[id]+'需达到 '+(37+layer)+' 阶');
      const bill=cost(37+layer,100+20*layer,1-.02*Math.min(C.treasures[17].limit,o.bookmarks??x.items[17]),
        endlessEcho(x)?C.corridor.write:1,M.veil(a,y)===2?.8:1);
      special=[id,M.moneyMin(a.private[id],bill)];
      bills[id]=D.sub(bill,special[1]);
    }else return fail('未知世界动作');
    const terms=[],missing=[];
    bills.forEach((amount,j)=>{
      if(amount==='0')return;
      terms.push([j,amount]);
      if(D.cmp(free(x,j,locks),amount)<0)missing.push(j);
    });
    const result={terms,extra,special};
    if(missing.length)Object.assign(result,{short:true,error:missing.map(j=>C.signs[j]).join('、')+'余额不足',missing});
    return result;
  }
  function promoted(s,purchased=false){
    const x=get(s);
    if(!x||!M.enabled(s)||x.world.stage<3||!H.unlocked(s))return;
    const a=x.world,order=orderOf(s);
    if(order!==a.order){a.order=order;a.orderClock=0;a.echo='0';}
    x.h.order=Math.max(x.h.order,Number(BigInt(order)>100n?100n:BigInt(order)));
    if(purchased&&!a.bought.includes(order)){
      a.bought.push(order);M.earn(s,13,'1');
    }
    M.check(s);
  }
  function applyWorld(o,kind,id,v,p){
    const {x,s,i}=o,a=x.world;
    // Commit N³ through the shared receipt. A rejected quote leaves both
    // ledgers untouched. Restored orders do not spend points or root again.
    if(kind==='high'&&!H.unlocked(s)){
      a.stage=3;
      let ok=false;
      try{ok=H.promote(s);}finally{if(!ok)a.stage=2;}
      if(!ok)return false;
    }
    if(kind==='promote')return H.promote(s);
    if(p.terms.length)M.charge(o,p);
    if(p.special)a.private[id]=D.sub(a.private[id],p.special[1]);
    switch(kind){
      case 'create':
        a.stage=1;a.order='1';a.rebuilt=has(s,20);a.returning=has(s,21);break;
      case 'multi':a.stage=2;a.order='2';break;
      case 'world':a.books.push(id);grant(x.h.worldBooks,id);M.earn(s,16,'1');break;
      case 'front':a.front=id;break;
      case 'reread':a.redone.push(id);grant(x.h.redone,id);M.earn(s,16,'1');break;
      case 'high':
        a.stage=3;
        a.initialHigh=a.returning?600000:0;
        promoted(s,false);break;
      case 'box':
        a.stage=4;a.boxAt=x.elapsed;a.mark=0;grant(x.h.boxes,i);break;
      case 'mark':a.mark=id;break;
      case 'veil':a.veil=id;a.veilUntil=x.elapsed+60000;if(id>=0)grant(x.h.sealed,id);break;
      case 'write':
        a.layers[id]++;x.h.layers[id]=Math.max(x.h.layers[id],a.layers[id]);M.earn(s,17,'1');
        break;
    }
    x.h.world=Math.max(x.h.world,a.stage);
    return true;
  }
  function openPage(a,i,retain,h,trial=false,mirror=false){
    const p=[0,0,0],order=BigInt(a.order);
    for(const j of a.books){
      const factor=j===a.front?1:j===i?retain:0;
      if(!factor)continue;
      const echo=j!==a.front&&!trial?.54:1;
      if(j===0)p[0]+=.70*factor;
      if(j===1)p[1]+=.80*factor;
      if(j===2){p[0]+=.40*factor;p[1]+=.40*factor;}
      if(j===3&&B.lt(h,5))p[2]+=1.10*factor*echo;
      if(j===4){p[0]+=.15*factor;p[1]+=.15*factor;p[2]+=.15*factor*echo;}
      if(j===5&&order%2n===0n)p[2]+=factor*echo;
      if(j===6)p[2]+=.60*factor*echo;
      if(j===7)p[2]+=.10*a.redone.length*factor*echo;
    }
    if(mirror)p[2]+=.18*Math.max(p[0],p[1]);
    return p;
  }
  const compress=y=>B.mul(10,B.BN(B.add(1,B.BN(B.add(1,B.div(y,10))).ln())).ln());
  // A world trial can contain thousands of private beats. Reuse the
  // weakening only within this invocation. The order, input to compress
  // and arithmetic mode determine this one pure subexpression completely.
  function trialPricing(){
    let saved=null;
    return (value,order)=>{
      const exact=A.enabled();
      if(saved&&saved.order===order&&saved.value===value&&saved.exact===exact)return saved.result;
      const result=H.weaken(compress(value),order);
      saved={value,order,exact,result};
      return result;
    };
  }
  function worldBase(a,i,n,b,h,retain,special,veil,trial=false,all=false,pricing=null){
    // Trials use one birth index (or -1). The main run may instead
    // supply its paid rereads, including the birth volume exactly once.
    const active=id=>special===id||Array.isArray(special)&&special.includes(id);
    const k=a.order,home=openPage(a,i,retain,h,trial,active(4)),mark=a.stage===4&&a.mark===2?1.30:1;
    const basis=2+.10*a.books.length+.15*a.redone.length+.2*Math.log2(1+sum(a.layers))+
      (all?.35:.25)*Math.log2(1+Math.min(...a.layers));
    const stockN=B.div(n,1000),denN=B.add(1,stockN);
    const single=B.div(basis*(1+home[0])*(veil===0?1.25:1)*mark,B.pow(denN,active(0)?.38:.5));
    const multi=a.stage<2?B.ZERO:B.div(B.mul(compress(B.pow(stockN,active(2)?.63:.5)),
      (1+home[1])*(veil===0?1.25:1)*mark),B.sqrt(B.add(1,B.div(b,1000))));
    let high=B.ZERO;
    if(a.stage>=3){
      const bonus=active(1)?Math.min(.6,.16*B.toNumber(B.BN(denN).ln())):0;
      const decay=(active(6)?.32:.5)-(veil===1?.14:0);
      const low=active(3)?1+.12*Math.max(0,3-B.toNumber(h)):1;
      const input=.68*(basis+bonus);
      const raw=trial&&pricing?pricing(input,k):H.weaken(compress(input),k);
      high=B.div(B.mul(raw,(active(7)?2.42:2.3)*(1+home[2])*low*mark),B.pow(B.add(1,B.div(h,10)),decay));
    }
    const box=a.stage<4?B.ZERO:B.mul(B.log10(denN),basis*(a.mark===0?1.5:1)*(veil===2?1.10:1));
    return [single,multi,high,box];
  }
  function worldRates(s){
    if(!M.stage(s))return [B.ZERO,B.ZERO,B.ZERO,B.ZERO];
    return E.memoFrozen('mystic.worldRates',()=>{
      const o=M.view(s);
      return worldRatesAt(o,o.x.world,M.lift(o));
    },s);
  }
  function worldRatesAt(o,a,boost){
    const {s,x,i,y,items}=o;
    const n=U.amount(s,U.keys[0]),b=U.amount(s,U.keys[1]),h=H.amount(s);
    const retain=pageRetention(x);
    const echo=endlessEcho(x);
    const raw=worldBase(a,i,n,b,h,retain,echo?a.redone:rewriteActive(x,i)?i:-1,M.veil(a,y),false,has(s,23));
    const gift=M.gift(y),multi=(1+M.treasureBonus(12,items[12]))*(has(s,19)?1.10:1);
    const serpent=1+M.treasureBonus(13,items[13]);
    const high=(has(s,22)?1.1:1)*(a.initialHigh>0?1.25:1)*(x.wins.includes(1)&&B.lt(h,3)?1.25:1);
    const extra=[multi,multi,serpent*high*(echo?C.corridor.high:1),serpent*(echo?C.corridor.box:1)];
    const reward=won(s,5)?1.10:1;
    return raw.map((value,j)=>B.mul(value,reward*boost[j]*extra[j]*(j===3?gift.box:gift.world)));
  }
  // Quote one additional layer against the same inventory and active bonuses.
  // Keep hypothetical worlds out of the live state's frozen rate cache.
  function writePreviews(o){
    const {s,x}=o,a=x.world;
    if(a.stage!==4)return null;
    const e=M.evidence(o),boost=M.lift(o,e),second=M.second(o,e);
    const before={total:e.total,lo:e.lo,rates:worldRates(s),increment:second.increment,
      bookmark:{count:x.items[17],progress:x.progress[17],need:M.need(17,x.items[17])}};
    const bookmark=M.treasureCredit(s,17,'1'),total=e.total+1;
    // World production uses only total and minimum. Interpretation also
    // depends on the distribution, so calculate it with each full vector.
    const ratesByMinimum=new Map();
    const after=e.pages.map((level,id)=>{
      const pages=e.pages.slice();
      pages[id]=level+1;
      const lo=Math.min(...pages),world={...a,layers:pages};
      if(!ratesByMinimum.has(lo))ratesByMinimum.set(lo,worldRatesAt(o,world,boost));
      const {increment}=M.second(o,{...e,a:world,pages,total,lo});
      return {total,lo,rates:ratesByMinimum.get(lo),increment,bookmark};
    });
    return {before,after,second,boost};
  }
  function contribute(s,result,parts){
    if(!M.stage(s))return;
    const v=worldRates(s);
    if(parts)parts.mystic=v[parts.index];
    U.keys.forEach((key,j)=>{result[key]=B.add(result[key],v[j===2?3:j]);});
  }
  function shares(s){
    const raw=worldRates(s);
    if(!s.cultivation.additional?.length)return raw.map(v=>B.gt(v,0)?B.ONE:B.ZERO);
    const rates=U.rates(s,null,null,true);
    return rawKeys.map((key,j)=>{
      if(!B.gt(raw[j],0))return B.ZERO;
      const total=j===2?H.rate(s,true):rates[key];
      if(!B.gt(total,0))return B.ZERO;
      // A projected tower reciprocal loses the numerator. Freeze the exact
      // ratio so a matching posted tower can cancel before decimal conversion.
      if((total.layer>=2||raw[j].layer>=2)&&B.lt(raw[j],total))return A.divide(raw[j],total);
      return B.min(1,B.div(raw[j],total));
    });
  }
  // Public awards use WIS frozen offline intervals. Cut them at the next
  // change of a world multiplier or payment of a high-order echo. The
  // private ledger still prices every 100 ms inside the candidate.
  function offlineSpan(s,limit){
    const x=get(s),a=x.world;
    if(a.stage<3)return limit;
    if(a.initialHigh>0)limit=Math.min(limit,a.initialHigh/1000);
    if(rewriteActive(x,5))limit=Math.min(limit,(30000-a.orderClock)/1000);
    return limit;
  }
  // Credit the shared universe only once. These receipts are non-spendable
  // attribution for the period's own production, excluding roots and gifts.
  function receipts(s,plan,income,ms,confirmed=null){
    const x=get(s),a=x.world;
    if(!a.stage)return;
    const read=j=>{
      const key=rawKeys[j],v=income.quantities?.[key]??income.gains[key]??0;
      const share=plan.shares[j],exact=A.isAmount(share);
      if((exact?A.compare(share,0)<=0:!B.gt(share,0))||A.compare(v,0)<=0)return '0';
      const accepted=confirmed?.[key]??W.Core.ResourcePrecision?.increase(plan.stocks[j],A.from(v))??A.from(v);
      if(A.compare(accepted,0)===0)return '0';
      const q=!exact&&B.eq(share,1)?accepted:A.multiply(accepted,share);
      try{return M.decimal(q);}catch(e){
        if(e.code)throw e; // Never reinterpret a cancelled proof or ledger fault.
        // Test the net product, never the share alone. A receipt below
        // the smallest expandable word cannot fund a decimal progress unit.
        if(A.compare(q,0)>0&&A.compare(q,'1e-'+D.wordExponentLimit)<0)return '0';
        // A shared wallet can retain a rational debit tail. Its credited
        // share need not have a finite decimal expansion. Only a verified
        // downward result can fund the finite, non-spendable receipt.
        const certified=W.Core.ResourcePrecision?.limit(q);
        if(!certified||A.compare(certified,q)>0)throw e;
        // Cut only trailing fractional digits outside the word range.
        // Never expand a tower exponent or round a partial unit upward.
        const words=A.wordView(certified);
        const row=words.length===1&&/^([1-9]\d*)e-(\d+)$/.exec(words[0]);
        if(row&&Number(row[2])>D.wordExponentLimit){
          const keep=row[1].length-(Number(row[2])-D.wordExponentLimit);
          return keep>0?D.addWord('0',row[1].slice(0,keep)+'e-'+D.wordExponentLimit):'0';
        }
        return M.decimal(certified);
      }
    };
    const n=read(0),z=a.stage===4?read(3):'0',h=a.stage>=3?read(2):'0';
    a.lastN=n;a.lastZ=z;a.lastH=h;
    if(a.stage===4){a.naturalN=D.add(a.naturalN,n);a.naturalZ=D.add(a.naturalZ,z);}
    if(n!=='0')M.earn(s,12,n,plan.factors);
    if(h!=='0')M.earn(s,13,D.mul(h,.01),plan.factors);
    if(a.stage<3)return;
    a.initialHigh=Math.max(0,a.initialHigh-ms);
    if(a.order!==orderOf(s)){promoted(s);return;}
    if(rewriteActive(x,5))a.echo=D.add(a.echo,h);
    a.orderClock+=ms;
    if(a.orderClock>=30000){
      const gift=M.moneyMin('0.65',D.mul(a.echo,.18));
      a.echo='0';a.orderClock%=30000;
      if(gift!=='0')Q.creditExact('meta.multiverse.'+H.key,D.exact(gift),s);
    }
  }
  // Same-origin rebuilding is certified per contributor at the start of
  // a new run. Public highest-ever order cannot certify a different path.
  const owners=['immortal','martial','science','adventurer'];
  function recordOther(s){
    const x=get(s);
    if(!x)return;
    for(let j=0;j<4;j++){
      const id=owners[j];
      if(!W.Core.Registries.isCultivationActive(s,id))continue;
      const api=W.Core.Registries.cultivationSystems.get(id);
      const now=id==='immortal'?W.Cultivation.Xiuzhen.fourthStepActive(s)?2:W.Cultivation.Xiuzhen.thirdStepActive(s)?1:0:
        id==='martial'?U.martialMultiverse(s)?2:U.martialSingleUniverse(s)?1:0:
        id==='science'?Math.min(2,W.Cultivation.ScienceUniverse.stage(s)):Math.min(2,W.Cultivation.Adventurer.stage(s));
      const reached=H.unlocked(s)&&api.highMultiverseEligible?.(s)?orderOf(s):String(now||0);
      if(BigInt(reached)>BigInt(x.other[j]))x.other[j]=reached;
    }
  }
  function legacy(s,id,order){
    const x=get(s);
    if(!x||x.unity<540000||!M.ordinary(s)||!W.Core.Registries.isCultivationActive(s,id))return 1;
    const j=owners.indexOf(id);
    return j<0||BigInt(x.h.other[j])<BigInt(order)?1:M.gift(M.rewards(s,x)).legacy;
  }
  function rebuild(s,id,order,value){
    const factor=legacy(s,id,order);
    return factor===1?value:B.mul(value,factor);
  }
  function autoStop(s){
    const x=get(s);
    return !!(M.stage(s)>=3&&x.auto.highStop>0&&BigInt(orderOf(s))>=BigInt(x.auto.highStop));
  }
  Object.assign(M,{endlessEcho,rewriteActive,pageRetention,offlineSpan,rawKeys,stock,reached,worldQuote,applyWorld,promoted,openPage,worldBase,worldRates,writePreviews,contribute,
    shares,receipts,recordOther,legacy,rebuild,autoStop,trialPricing});
}(window.WIS));
