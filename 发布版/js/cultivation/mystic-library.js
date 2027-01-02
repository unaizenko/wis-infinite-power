(function defineMysticLibrary(W){
  'use strict';
  const C=W.Cultivation.MysticConfig,M=W.Cultivation.Mystic,D=W.Cultivation.ScienceEconomy;
  const {idx,arr,tag,quest,won,has,product,scaled,U,priceR,cost,realName,grant,top,standard,ratio,knowledge}=M;
  const fail=error=>({error});
  const name=id=>'《'+C.books[id].name+'》';
  const side=row=>row.q===2&&row.from<8;
  function learn(x,id){
    if(x.books.includes(id))return;
    x.books.push(id);grant(x.h.books,id);
  }
  function enter(x,id){
    x.r[id]=x.best[id]=1;x.stock[id]='0';x.natural[id]='0';
    W.Core.IncomePool?.clear(x,'stock'+id);
    learn(x,id);x.h.entered=Math.max(x.h.entered,M.list(x).length);
  }
  // The simulation only needs the rank. Visible book rows can also ask for
  // its sources without rescanning the library or allocating on each tick.
  function studyLevel(o,row,source){
    const n=row.via,limited=quest(o.s,1);
    const book=limited?tag(row.from,n):o.books.tags[n];
    const boost=!limited&&book&&o.live[6]?1:0;
    const relic=!limited&&o.items[n]?1:0;
    if(source){
      source.limited=limited;
      source.self=o.r[n];
      source.book=book;
      source.id=limited?row.from:o.books.ids[n];
      source.boost=boost;
      source.relic=relic;
    }
    return Math.max(o.r[n],book+boost,relic);
  }
  function studyReason(o,row,held=false){
    if(!row)return '未找到这种读法';
    const {s,R,books}=o,{from,to,q,via,level}=row;
    if(!held&&books.owns.has(to))return '已掌握这本书';
    if(quest(s,2)&&to===8)return '未燃之火中禁读《灰烬》';
    if(quest(s,5)&&to>=108)return '末页空白中禁读大成卷';
    if(!books.owns.has(from))return '请先取得'+name(from);
    if(R<q)return '最高阶需达到 '+q+' 阶';
    if(studyLevel(o,row)<level)return '需'+C.signs[via]+'达到 '+level+' 阶'+(quest(s,1)?'，仅限自身或本书藏义':'，可用单本藏义满足');
    return '';
  }
  function enterReason(o,id){
    if(!idx(id)||o.r[id])return '请选择尚未入秘的原理';
    if(quest(o.s,0))return '「孤本」只能掌握一种原理';
    const q=priceR(o.x,o.own.length);
    if(o.R<q)return '任一原理达到 '+q+' 阶后可入秘';
    return o.books.tags[id]<2?'需要一本含'+C.signs[id]+'Ⅱ或更高藏义的书':'';
  }
  function entryTarget(o){
    const {x,i}=o;
    const order=x.priority.length?x.priority:C.routes[i]||[];
    return order.find(n=>!x.r[n]&&o.books.tags[n]>=2)??-1;
  }
  const enough=(x,id,amount,locks)=>D.cmp(x.stock[id],locks&&locks[id]!=='0'?D.add(amount,locks[id]):amount)>=0;
  function payment(o,price,v={},locks,allowed=true){
    const {x,i,r,R,own}=o,requested=v.payer??-1,dual=v.split===true,mirror=x.mirror;
    if(requested!==-1&&(!idx(requested)||!r[requested]))return fail('尚未掌握用于支付的原理');
    if(dual){
      if(i!==4)return fail('本命为镜时才能共同支付');
      if(!idx(mirror)||!r[mirror])return fail('请先指定镜像');
      if(!allowed||r[i]!==R||r[mirror]<R-1)return fail('镜需处于最高阶，镜像最多落后 1 阶');
      const cut=D.mul(price,.4),terms=[[i,cut],[mirror,cut]];
      if(terms.every(([n,a])=>enough(x,n,a,locks)))return {price,terms};
      if(!v.fallback)return {price,terms,short:true,error:'共同支付时，双方各需折后费用的 40%'};
    }
    const candidates=requested===-1?own:[requested];
    let payer=-1,best=-1;
    for(const n of candidates){
      if(!enough(x,n,price,locks))continue;
      if(candidates.length===1){payer=n;break;}
      // Common factors cancel. Only compute full rates if there is a tie
      // between affordable wallets. Ranking never participates in payment.
      const rates=o.payRates||(o.payRates=M.efficiencies(o));
      const rank=rates[n]?Math.log(rates[n])+(r[n]-1)*Math.LN2*2:-Infinity;
      if(payer===-1||rank>best||rank===best&&n===x.pin){best=rank;payer=n;}
    }
    if(payer>=0)return {price,terms:[[payer,price]]};
    const id=requested!==-1?requested:x.pin;
    return {price,terms:[[id,price]],short:true,error:'可用原理不足'};
  }
  function delayedEntry(o,id){
    if(entryTarget(o)!==id||enterReason(o,id))return false;
    const n=o.own.length,q=priceR(o.x,n),price=cost(o,'enter',q,20*n);
    const x=o.x;
    if(o.own.some(k=>enough(x,k,price)))return true;
    return o.i===4&&x.r[4]===o.R&&x.r[x.mirror]>=o.R-1&&
      enough(x,4,D.mul(price,.4))&&enough(x,x.mirror,D.mul(price,.4));
  }
  function charge(o,p){
    const {x,R}=o;
    for(const [n,amount] of p.terms){
      x.stock[n]=D.sub(x.stock[n],amount);
      if(p.warm)x.heat+=ratio(amount,scaled(U(R)));
    }
    if(p.warm)x.paid=true;
  }
  // Only common rites combine books and a relic to meet their two ranks.
  function pack(o,demands,required=[]){
    const {s,books,r,items}=o,slots=won(s,3)?3:2;
    const needs=demands.map(([n,level])=>Math.max(0,level-r[n]));
    if(required.length>slots||required.some(id=>!books.owns.has(id)))return null;
    const passes=(ids,relic)=>demands.every(([n],k)=>{
      let have=relic===n?1:0;
      for(const id of ids)have+=tag(id,n);
      return have>=needs[k];
    });
    const relics=demands.map(([n])=>n).filter(n=>items[n]);
    const check=(ids,use)=>{
      if(!use)return passes(ids,-1)?{ids:ids.slice(),relic:-1}:null;
      for(const n of relics)if(passes(ids,n))return {ids:ids.slice(),relic:n};
      return null;
    };
    const direct=check(required,false);
    if(direct)return direct;
    const counts=new Map(),pool=[],ids=required.slice();
    for(let id=0;id<C.books.length;id++){
      if(!books.owns.has(id)||required.includes(id))continue;
      let key=0;
      for(let k=0;k<demands.length;k++)key=key*16+Math.min(needs[k],tag(id,demands[k][0]));
      if(!key||(counts.get(key)||0)>=slots-ids.length)continue;
      counts.set(key,(counts.get(key)||0)+1);pool.push(id);
    }
    function search(k,start,use){
      if(k===0)return check(ids,use);
      for(let n=start;n<=pool.length-k;n++){
        ids.push(pool[n]);
        const p=search(k-1,n+1,use);ids.pop();
        if(p)return p;
      }
      return null;
    }
    for(let total=1;total<=slots-required.length+1;total++){
      if(total<=slots-required.length){
        const found=search(total,0,false);if(found)return found;
      }
      if(relics.length){
        const found=search(total-1,0,true);if(found)return found;
      }
    }
    return null;
  }
  function ritualBooks(o,row){
    return (o.books.owns.has(row.study)?1:0)|(o.books.owns.has(row.witness)?2:0);
  }
  const ritualCost=(o,row,mask=ritualBooks(o,row))=>cost(o,'ritual',row.q,row.c,mask?.75:1);
  function ritualParts(o,v={}){
    const {s,j,own,R,F,books}=o,row=C.rituals[j];
    if(!row)return fail('无边之环已完成');
    if(R<row.q)return fail('最高阶需达到 '+row.q+' 阶');
    if(own.length<row.n)return fail('还差 '+(row.n-own.length)+' 种原理');
    if(books.k<row.k)return fail('还差 '+(row.k-books.k)+' 本书');
    if(F<row.f)return fail('还差 '+(row.f-F)+' 次合卷');
    if(!M.powerAt(s,row.power))return fail('战力需达到 '+row.power);
    const want=v.bless??0;
    if(!idx(want,3))return fail('无此加持');
    const mask=ritualBooks(o,row),restricted=quest(s,3);
    // The challenge keeps the discount. A choice elsewhere must be explicit.
    if(mask===3&&!restricted&&!want)return {error:'请到祭坛选择本场加持',pick:true,bookMask:mask};
    const bless=restricted?0:mask===3?want:mask;
    return {bookMask:mask,bless,swap:mask===3&&!!bless&&won(s,3)};
  }
  function riteParts(o,id,v){
    const {s,x,R,books}=o,row=C.rites[id],n=M.available(s,x);
    if(!n)return fail('需本轮完成结绳且未禁用常仪');
    if(!row||x.seats.includes(id))return fail('该常仪已上坛或不存在');
    const seat=v.seat??x.seats.findIndex((a,k)=>k<n&&a===-1&&x.elapsed>=x.locks[k]);
    if(!idx(seat,n)||x.locks[seat]>x.elapsed)return fail('无空席或所选席位仍在冷却');
    if(x.seats[seat]!==-1&&!v.replace)return fail('该席已有常仪');
    if(x.opened.includes(id))return {seat,free:true};
    if(!books.owns.has(row.book))return fail('缺少'+name(row.book));
    if(R<row.q)return fail('最高阶需达到 '+row.q+' 阶');
    const p=pack(o,[[row.a,row.m],[row.b,row.n]],[row.book]);
    return p?{seat,pack:p}:fail('现有书籍和宝物不足以补齐两种原理的阶数');
  }
  function libraryQuote(o,kind,id,v={},locks){
    const {x,s,i,j,r,books,F,main,R,own,live}=o;
    let price,details={};
    if(kind==='study'){
      const row=C.recipes[id],error=studyReason(o,row);
      if(error)return {error};
      price=cost(o,'book',row.q,row.c,1,row);
    }else if(kind==='collate'){
      if(quest(s,1)||!books.owns.has(id)||x.collated.includes(id)||C.paths[id]?.length!==2||
        C.paths[id].some(k=>studyReason(o,C.recipes[k],true)))return fail('需满足两种读法，且本轮尚未校勘');
      return {};
    }else if(kind==='enter'){
      const error=enterReason(o,id);if(error)return {error};
      details.orders=M.attachment(o,id,v);
      if(!details.orders)return fail('获得「同席」后，普通局前两次入秘可附带该原理的初本书单和专篇');
      price=cost(o,'enter',priceR(x,own.length),20*own.length);
    }else if(kind==='ritual'){
      if(id!==j)return fail('当前仪式已改变');
      details=ritualParts(o,v);if(details.error)return details;
      const row=C.rituals[id];
      price=ritualCost(o,row,details.bookMask);
    }else if(kind==='rite'){
      details=riteParts(o,id,v);if(details.error||details.free)return details;
      const row=C.rites[id];price=cost(o,kind,row.q,row.c);
    }else if(kind==='fold'){
      const row=C.folds[F];
      if(!row||id!==F)return fail('请依次合卷');
      if(R<row.q)return fail('最高阶需达到 '+row.q+' 阶');
      if(!books.owns.has(C.restated[i]))return fail('需本命重释书'+name(C.restated[i]));
      const partner=own.find(n=>n!==i&&r[n]>=(live[6]?2:3)&&(v.partner==null||v.partner===-1||v.partner===n));
      if(partner===undefined)return fail('另需一种达到'+(live[6]?'Ⅱ':'Ⅲ')+'阶的原理及其初本');
      const change=v.change??-1;
      if(change!==-1&&(!idx(change,F)||!main||x.amended||change!==F-1&&!(x.mayAmend&&F===5)))return fail('本次不能订正这卷');
      const cite=v.cite!==false&&books.owns.has(row.book);
      if(v.requireCite&&!cite)return fail('等待引证'+name(row.book));
      details={partner,cite,change,witness:v.witness===true};
      price=cost(o,kind,row.q,row.c,cite?.65:1);
    }else if(kind==='art'){
      if(!idx(id)||!main||!x.library)return fail('完成无边之环后，可在普通重修时学习');
      const step=x.h.pages[id],leaf=C.leaves[step];
      if(!leaf)return fail('已掌握全部五页');
      if(v.page!=null&&v.page!==step)return fail('书页已改变');
      if(R<leaf[0]||!M.readyArt(id,leaf,books))return fail('需达到 '+leaf[0]+' 阶，三门专篇分别读完 '+leaf[1]+'、'+leaf[1]+'、'+leaf[2]+' 册');
      return payment(o,scaled(product(U(leaf[0]),leaf[3])),{payer:i},locks,false);
    }else if(kind==='rise'){
      const victim=v.victim??-1,plan=M.rise(o,id,victim);
      if(plan.error)return plan;
      if(locks&&locks[id]!=='0'||victim!==-1&&locks&&locks[victim]!=='0')return fail('此原理已预留，暂不自动升阶');
      if(victim!==-1&&(!v.confirm||v.expected!=null&&v.expected!==R))return fail('请确认退阶与清空损失');
      if(v.fuse&&j>=C.rituals.length)return fail('已完成全部主仪式，请选择回火');
      if(v.fuse&&x.fuse)return fail('下场主仪式已半价');
      return plan.afford?plan:{...plan,short:true,error:'升阶余额不足'};
    }else return fail('未知书库动作');
    return {...details,...payment(o,price,v,locks),warm:true};
  }
  function clearWheel(x){
    for(const w of x.windows){w.amount='0';w.echo='0';}
  }
  function necromancy(natural,base,late){
    const rate=late?.036:.045,cap=D.mul(base,rate);
    return {rate,cap,retained:M.moneyMin(cap,D.mul(natural,.20))};
  }
  function applyRise(o,id,v,p){
    const {x,i,r,late,w,weak,truth,arts,R}=o,old=x.natural[id],pre=x.stock[id];
    const resetStock=j=>{
      x.world.private[j]='0';x.stock[j]=x.natural[j]='0';
      W.Core.IncomePool?.clear(x,'stock'+j);
      W.Core.IncomePool?.clear(x.world,'stock'+j);
    };
    if(v.victim!=null&&v.victim>=0){
      const a=v.victim;
      r[a]=1;resetStock(a);x.burials++;x.lastBurial=R;
      grant(x.h.methods,'bury');
    }
    r[id]++;x.best[id]=Math.max(r[id],x.best[id]);
    resetStock(id);
    if(!p.lead)return;
    x.h.rank=Math.max(x.h.rank,r[id]);
    x.bones+=Math.min(1,ratio(old,p.threshold),ratio(pre,p.threshold));
    x.heat=truth===0?.18*Math.min(x.heat,80):0;
    x.moves=0;x.proclaimed=0;
    const t=standard(r[id],M.proofFactor(o.s,x,o.y));
    if(p.birthLead){
      if(i===0&&x.paid){
        if(v.fuse&&!x.fuse){x.fuse=true;grant(x.h.methods,'fuse');}
        else{x.stock[id]=D.mul(t,.22);grant(x.h.methods,'return');}
      }
      if(i!==0&&late&&w[0]&&x.paid)x.stock[id]=D.add(x.stock[id],product(t,.041,w[0]));
      if(weak===0&&x.paid)x.stock[id]=D.add(x.stock[id],D.mul(t,.07));
      if(arts[1])x.stock[id]=D.add(x.stock[id],necromancy(old,t,late).retained);
    }
    // The old rank and reserve were cleared above. Only the new rank's
    // return award may leave a fresh remainder in this wallet.
    x.stock[id]=W.Core.IncomePool.decimal(x,'stock'+id,'0',x.stock[id],M.creditStock);
    M.recordIncome(x,id,x.stock[id],x.stock[id]);
    x.paid=false;
  }
  function applyLibrary(o,kind,id,v,p){
    const {x,s,i}=o;
    if(p.terms)charge(o,p);
    switch(kind){
      case 'study':{
        const row=C.recipes[id],discovery=has(s,0)&&!x.h.books.includes(row.to);
        learn(x,row.to);x.paths.push(id);grant(x.h.paid,id);x.h.reads++;
        for(const n of C.paths[row.to])M.cancel(x,n);
        M.earn(s,8,discovery?'2':'1');
        break;
      }
      case 'collate':x.collated.push(id);M.earn(s,14,'1');break;
      case 'enter':
        enter(x,id);
        if(p.orders.length)M.authorize(o,p.orders,v);
        break;
      case 'ritual':
        x.bless=p.bless;x.swap=p.swap;x.fuse=false;
        x.ritual++;x.h.ritual=Math.max(x.h.ritual,x.ritual);
        if(x.ritual===3)x.preview=x.subs.map(n=>idx(n));
        if(x.ritual===13){x.firstRing=x.elapsed;grant(x.h.ends,i);}
        M.earn(s,9,'1');
        break;
      case 'rite':
        grant(x.opened,id);grant(x.h.opened,id);x.seats[p.seat]=id;
        x.locks[p.seat]=x.elapsed+60000;x.starts[p.seat]=x.elapsed;
        break;
      case 'fold':
        if(p.change!==-1){x.folds[p.change]=1-x.folds[p.change];x.amended=true;}
        x.folds.push(p.witness?1:0);x.h.fold=true;M.earn(s,15,'1');break;
      case 'art':x.h.pages[id]++;if(x.h.pages[id]===5)grant(x.h.readArts,id);break;
      case 'rise':applyRise(o,id,v,p);break;
    }
  }
  Object.assign(M,{fail,name,side,learn,enter,studyLevel,studyReason,enterReason,entryTarget,payment,delayedEntry,charge,pack,
    ritualBooks,ritualCost,ritualParts,riteParts,libraryQuote,clearWheel,necromancy,applyLibrary});
}(window.WIS));
