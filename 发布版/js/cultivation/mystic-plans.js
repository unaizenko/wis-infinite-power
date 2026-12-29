(function defineMysticPlans(W){
  'use strict';
  const M=W.Cultivation.Mystic,C=W.Cultivation.MysticConfig,D=W.Cultivation.ScienceEconomy;
  const {idx,arr,has,won,quest,copy,scaled,product}=M;
  const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  const unique=(a,n=8,m=n)=>Array.isArray(a)&&a.length<=m&&a.every(i=>idx(i,n))&&new Set(a).size===a.length;
  const pair=a=>Array.isArray(a)&&a.length===2&&a.every(n=>idx(n)||n===-1)&&(a[0]===-1||a[0]!==a[1]);
  const entry=(value,min,max)=>Number.isSafeInteger(value)&&value>=min&&value<=max;
  const money=v=>typeof v==='string'&&v.length<=256&&D.money(v);
  const strategies=['推进','收集','专精','求知','精进','仪式','均衡','创世','永续'];
  const autoTitles={
    enabled:'启用自动化',read:'按书单研究',known:'重读已知书目',collate:'自动校勘',dependencies:'补齐已读前置',lead:'本命升阶',follow:'其他原理追赶',
    light:'照亮并研究新书',chapters:'研究本命和副读的专篇',adaptiveRites:'按当前目标调整常仪',inheritSubs:'重修沿用已保存的副读',
    enter:'按名单入秘',ritual:'举行主仪式',common:'自动布置常仪',fold:'依次合卷',arts:'研读秘术',repeat:'自动重建已到达的世界',
    world:'按顺序研究世界卷',front:'自动选择首页',write:'自动续写',split:'与镜像共同支付',fallback:'不足时改用一种原理支付',
    cite:'引用指定书',reassign:'自动选择供养者或镜像',proclaim:'颁布敕令',allowEarly:'优先提前入秘',
    pauseLead:'优先缩小阶差',smartRites:'自动调整席位',veil:'依次切换帷幕',weak:'借用第二副读天赋',autoMark:'选择题记',faster:'优先耗时最短的读法'
  };
  // These opt-ins are absent in older saves. In particular, a saved
  // book list authorises only those recipes until the player chooses more.
  const extraSettings={light:false,chapters:false,adaptiveRites:false,inheritSubs:false,frontGoal:0,otherRoles:null,
    rankAll:false,studyAll:false,chooseRites:false,worldAll:false,rebuildAll:false,ritualChoice:0};
  const taskDefinitions=[
    ['lead','自动原理升阶','点数足够时提升本命，或让落后的原理追赶最高阶。'],
    ['enter','自动入秘','依次学习符合条件的原理。'],
    ['read','自动研习','优先书单和追踪，再从低阶开始研究。'],
    ['common','自动选择常仪','优先补空席。解锁换仪后可调整席位。'],
    ['ritual','自动举行主仪式','依次举行主仪式。两本书都已读时，使用指定加持。未指定时需到祭坛手动举行。'],
    ['fold','自动合卷','按合卷读法依次合卷，有引证书时优先使用。'],
    ['arts','自动研读秘术','满足条件后继续研读秘术。'],
    ['light','自动照亮','研究照亮的书，再寻找未发现的书。'],
    ['tribute','自动选择供养','最多选择三种原理供养杯。'],
    ['bind','自动选择镜像','优先选择达到最高阶的原理。'],
    ['split','自动共同支付','镜与镜像各付 40%。'],
    ['proclaim','自动颁布敕令','只用已颁布过的敕令。'],
    ['wait','自动等候盛时','点数足够时立即支付。临近盛时，若折后能更早付清，则等到盛时再付。'],
    ['inheritSubs','自动沿用副读','重修时沿用同一本命保存的副读。'],
    ['weak','自动借用天赋','第二副读生效后，借用其弱化天赋。'],
    ['repeat','自动重建','只重建已到达的世界阶段。首次突破仍需手动。'],
    ['world','自动研习世界卷','依次研究世界卷。首次回读后可自动回读。'],
    ['front','自动选择首页','选择最有利于当前产量的世界卷。'],
    ['veil','自动选择帷幕','冷却结束后切换到可用的优先帷幕。'],
    ['autoMark','自动沿用题记','重修入盒后，沿用开启时的题记。'],
    ['write','自动续写','优先续写层数较低的世界卷。']
  ];
  const canManage=(s,x)=>canDelegate(s,x)&&has(s,3);
  const savedSubs=(x,birth=x.birth)=>x.plans.find(p=>p.id===2+birth)||x.plans.find(p=>p.id<2&&p.birth===birth);
  const taskNames=Object.fromEntries(taskDefinitions.map(([key,title])=>[key,title]));
  const roleKey=key=>key==='tribute'||key==='bind'?'reassign':key;
  const taskHelp=Object.fromEntries(taskDefinitions.map(([key,,help])=>[key,help]));
  function newAuto(){
    return {...extraSettings,enabled:false,read:false,known:false,collate:false,dependencies:false,lead:false,follow:false,
      enter:false,ritual:false,common:false,fold:false,arts:false,repeat:false,world:false,front:false,write:false,
      split:false,fallback:true,cite:true,reassign:false,proclaim:false,allowEarly:true,
      pauseLead:false,smartRites:false,veil:false,weak:false,autoMark:false,faster:false,
      mode:0,payer:-1,leadStop:0,followStop:0,ritualStop:13,highStop:99,writeStop:0,orderGap:2,
      edict:1,furnace:0,forgeAt:'0',wait:0,until:0,writeGap:0,correction:-1,flipAt:0,
      roles:[],road:[],standby:[],open:[],spells:[],worldBooks:[],rewrite:[],writeOrder:[],veils:[],mark:0,
      folds:[0,0,0,0,0,1,1,1],ritualList:Array.from({length:13},(_,j)=>j),pinned:[],keep:arr('0'),keepSeat:[],
      altSubs:[-1,-1],swapAt:0,approve:[],stages:[]};
  }
  const bounds={frontGoal:[0,3],ritualChoice:[0,2],mode:[0,8],payer:[-1,7],leadStop:[0,1e9],followStop:[0,1e9],ritualStop:[0,13],
    highStop:[0,1e9],writeStop:[0,1e9],orderGap:[0,1e9],edict:[1,3],furnace:[0,3],
    wait:[0,120],until:[0,13],writeGap:[0,1e9],correction:[-1,6],flipAt:[0,8],mark:[0,2],swapAt:[0,1e9]};
  function validSetting(key,v){
    if(own(autoTitles,key)||key==='rankAll'||key==='studyAll'||key==='chooseRites'||key==='worldAll'||key==='rebuildAll')return typeof v==='boolean';
    if(own(bounds,key))return entry(v,...bounds[key]);
    switch(key){
      case 'forgeAt':return money(v);
      case 'folds':return Array.isArray(v)&&v.length===8&&v.every(j=>idx(j,2));
      case 'keep':return Array.isArray(v)&&v.length===8&&v.every(money);
      case 'veils':return unique(v,3);
      case 'ritualList':return unique(v,13);
      case 'altSubs':return pair(v);
      case 'approve':return unique(v,4);
      case 'stages':return Array.isArray(v)&&v.length<=5&&v.every(row=>Array.isArray(row)&&row.length===2&&
        idx(row[0],5)&&entry(row[1],3,8))&&new Set(v.map(row=>row[0])).size===v.length;
      case 'roles':case 'road':case 'standby':case 'open':case 'spells':case 'worldBooks':
      case 'rewrite':case 'writeOrder':case 'pinned':case 'keepSeat':return unique(v);
      default:return false;
    }
  }
  // A pre-update save may have 再读 from rank III but no completed ritual.
  // A past candle plus the achievement are both required, even after a reset.
  const canDelegate=(s,x)=>!!(x&&x.h.ritual>0&&has(s,1));
  const canList=(s,x)=>canDelegate(s,x)&&has(s,2);
  function canConfigure(o,key){
    const {x,s}=o;
    if(!canDelegate(s,x))return false;
    const h=x.h,i=x.birth;
    switch(key){
      case 'rankAll':return canConfigure(o,'lead')||canConfigure(o,'follow');
      case 'chooseRites':return canConfigure(o,'common');
      case 'worldAll':return canConfigure(o,'world');
      case 'sheets':return has(s,2);
      case 'known':return has(s,11);
      case 'collate':return h.journey.includes(11);
      case 'dependencies':return h.books.length>=20;
      case 'lead':case 'leadStop':case 'until':return has(s,2)&&h.ritual>=2;
      case 'follow':case 'followStop':return has(s,2)&&(h.methods.includes('follow')||h.world>0);
      case 'enter':case 'road':case 'standby':return has(s,4);
      case 'ritual':case 'ritualStop':case 'ritualList':return has(s,3);
      case 'ritualChoice':return has(s,3)&&!quest(s,3);
      case 'inheritSubs':{
        if(!has(s,3)||!idx(i))return false;
        const plan=savedSubs(x);
        // Use the same plan as birth(), including an intentionally empty
        // full plan. The second slot alone cannot run without its bonus.
        return !!plan&&plan.subs.some((n,k)=>idx(n)&&n!==i&&(!k||(o.y||M.rewards(s,x)).n>=1e4));
      }
      case 'fold':case 'folds':case 'cite':case 'correction':case 'flipAt':return has(s,5)&&h.fold;
      case 'common':case 'open':case 'keepSeat':return has(s,2)&&h.ritual>=2&&h.opened.length>0;
      case 'smartRites':return has(s,3)&&h.ritual>=6&&h.opened.length>0;
      case 'adaptiveRites':return h.ritual>=6&&h.opened.length>0&&has(s,5);
      case 'chapters':return has(s,5);
      case 'arts':case 'spells':return has(s,5)&&h.ritual>=13&&h.pages.some(Boolean);
      case 'repeat':case 'approve':case 'rebuildAll':return has(s,7)&&h.world>0;
      case 'world':case 'worldBooks':case 'front':return has(s,7)&&h.worldBooks.length>0;
      case 'rewrite':return has(s,7)&&h.redone.length>0;
      case 'frontGoal':return has(s,19);
      case 'veil':case 'veils':return has(s,7)&&h.sealed.length>0;
      case 'highStop':return h.world>=3;
      case 'autoMark':case 'mark':return has(s,8);
      case 'write':case 'writeOrder':case 'writeStop':return has(s,8)&&h.layers.some(Boolean);
      case 'pauseLead':case 'orderGap':return won(s,4)&&canConfigure(o,'lead');
      case 'faster':return won(s,1);
      case 'stages':return (o.y||M.rewards(s,x)).n>=1e5;
      case 'altSubs':case 'swapAt':return x.wins.includes(2)&&(o.y||M.rewards(s,x)).n>=1e4;
      case 'writeGap':return x.wins.includes(3)&&canConfigure(o,'write');
      case 'weak':return (o.y||M.rewards(s,x)).n>=1e6;
      case 'furnace':return i===0&&canConfigure(o,'lead')&&(h.methods.includes('return')||h.methods.includes('fuse'));
      case 'forgeAt':return canConfigure(o,'furnace')&&h.depth[0]>=2;
      case 'light':return i===1&&has(s,11);
      case 'roles':case 'reassign':return has(s,2)&&(i===2&&h.methods.includes('tribute')||i===4&&h.methods.includes('mirror'));
      case 'sacrifice':return i===3&&canConfigure(o,'lead')&&h.methods.includes('bury');
      case 'split':case 'fallback':return i===4&&has(s,2)&&h.methods.includes('split');
      case 'wait':return i===5&&h.methods.includes('crest');
      case 'allowEarly':return i===6&&has(s,4)&&h.methods.includes('earlyGate');
      case 'proclaim':case 'edict':return i===7&&has(s,2)&&(h.methods.includes('edict1')||h.methods.includes('edict2'));
      case 'enabled':case 'read':case 'studyAll':case 'payer':case 'mode':case 'keep':case 'pinned':return true;
      default:return false;
    }
  }
  function canChoose(o,key,value){
    if(!canConfigure(o,key))return false;
    const h=o.x.h;
    if(key==='furnace'&&value){
      if(value===1)return h.methods.includes('return');
      if(value===2)return h.methods.includes('fuse');
      return h.depth[0]>=2&&h.methods.includes('return')&&h.methods.includes('fuse');
    }
    if(key==='edict')return value===3?h.methods.includes('edict1')&&h.methods.includes('edict2'):h.methods.includes('edict'+value);
    if(key==='approve')return value.every(k=>k<h.world);
    return true;
  }
  function canTask(o,key){
    const {x}=o;
    if(!x||!idx(x.birth)||!M.enabled(o.s))return false;
    if(!canDelegate(o.s,x))return false;
    if(key==='weak'&&x.subs[1]<0)return false;
    if(key==='arts'&&!M.ordinary(o.s))return false;
    if(key==='autoMark'&&!x.world.mark&&!x.auto.mark&&!x.auto.autoMark)return false;
    if((key==='split'||key==='wait')&&!['read','ritual','common','fold'].some(k=>taskOn(x,k)&&canTask(o,k))&&
       !(key==='split'&&taskOn(x,'enter')&&canTask(o,'enter')))return false;
    if(key==='enter'&&quest(o.s,0)||key==='common'&&(quest(o.s,3)||quest(o.s,5)))return false;
    if(key==='lead')return canConfigure(o,'rankAll');
    if(key==='tribute'&&x.birth!==2||key==='bind'&&x.birth!==4)return false;
    return (key==='enabled'||own(taskNames,key))&&canConfigure(o,roleKey(key));
  }
  function taskOn(x,key){
    const a=x?.auto;
    if(!a||key!=='enabled'&&!own(taskNames,key))return false;
    if(key==='common'&&!a.open.length||key==='arts'&&!a.spells.length||
      key==='repeat'&&!a.rebuildAll&&!a.approve.length||key==='ritual'&&!a.ritualList.length||
      key==='enter'&&!x.priority.length&&!a.standby.length||
      key==='world'&&!a.worldBooks.length&&!a.rewrite.length||
      key==='veil'&&!a.veils.length||(key==='tribute'||key==='bind')&&!a.roles.length)return false;
    if(key==='lead')return !!(a.rankAll||a.lead||a.follow);
    if(key==='read')return !!(a.read||a.known||a.chapters||a.dependencies||a.collate||x.birth===1&&a.light);
    return !!a[roleKey(key)];
  }
  function hasTasks(o){
    const a=o.x.auto;
    return taskDefinitions.some(([key])=>taskOn(o.x,key)&&canTask(o,key))||
      !!(a.swapAt&&a.altSubs.some(n=>idx(n))&&canConfigure(o,'swapAt'));
  }
  // Both UI surfaces submit the same single validated settings change.
  // An explicit pause (including loading a plan) protects the other jobs.
  function taskPatch(o,key,on){
    if(typeof on!=='boolean'||!canTask(o,key))return null;
    if(key==='enabled')return on&&!hasTasks(o)?null:{enabled:on};
    const {x}=o,a=x.auto,can=k=>canConfigure(o,k);
    const patch={};
    if(on&&!a.enabled&&!hasTasks(o))patch.enabled=true;
    if(key==='lead'){
      patch.rankAll=on;
      patch.lead=on&&can('lead');patch.follow=on&&can('follow');
    }else if(key==='read'){
      patch.read=patch.studyAll=on;
      if(!on){
        patch.known=patch.chapters=patch.dependencies=patch.collate=false;
        if(x.birth===1)patch.light=false;
      }
    }else if(key==='wait'){
      patch.wait=on?10:0;
    }else{
      patch[roleKey(key)]=on;
    }
    if(!on){
      if(a.enabled&&!hasTasks({...o,x:{...x,auto:{...a,...patch}}}))patch.enabled=false;
      return patch;
    }
    const all=()=>C.signs.map((_,j)=>j);
    if(key==='read'&&a.known)patch.known=false;
    if(key==='enter'&&!x.priority.length&&!a.standby.length)patch.road=C.routes[x.birth].slice();
    if(key==='common'&&!a.open.length){
      patch.open=all();patch.chooseRites=true;
    }
    if(key==='ritual'&&!a.ritualList.length)patch.ritualList=C.rituals.map(r=>r.id);
    if(key==='arts'&&!a.spells.length)patch.spells=all();
    if((key==='tribute'||key==='bind')&&!a.roles.length)patch.roles=C.routes[x.birth].slice();
    if(key==='proclaim'){
      if(canChoose(o,'edict',3))patch.edict=3;
      else if(!canChoose(o,'edict',a.edict))patch.edict=x.h.methods.includes('edict1')?1:2;
    }
    if(key==='repeat'&&(!a.approve.length||a.rebuildAll)){
      patch.rebuildAll=true;
      patch.approve=Array.from({length:x.h.world},(_,j)=>j);
    }
    if(key==='world'&&!a.worldBooks.length&&!a.rewrite.length){
      patch.worldBooks=all();patch.worldAll=true;
      if(can('rewrite'))patch.rewrite=all();
    }
    if(key==='veil'&&!a.veils.length)patch.veils=[2,1,0];
    if(key==='autoMark'&&x.world.stage===4&&x.world.mark>0)patch.mark=x.world.mark;
    return patch;
  }
  function settings(o,patch){
    if(!patch||typeof patch!=='object'||Array.isArray(patch)||!Object.keys(patch).length)return false;
    for(const [key,v] of Object.entries(patch)){
      if(!validSetting(key,v)||v!==false&&!canChoose(o,key,v))return false;
    }
    if(patch.altSubs?.includes(o.i))return false;
    Object.assign(o.x.auto,copy(patch));
    if(patch.approve&&!patch.rebuildAll&&o.x.auto.rebuildAll)o.x.auto.rebuildAll=false;
    if(patch.road){
      if(o.j>=3&&o.x.priority.join()!==patch.road.join())o.x.preview=[false,false];
      o.x.priority=patch.road.slice();
    }
    return true;
  }
  const chapter=n=>C.sheets.slice(8,16).map(row=>row[n]);
  function sheetAvailable(o,j){
    if(!idx(j,23)||!o.main||!canList(o.s,o.x))return false;
    if(j<8)return !!o.r[j];
    if(j===16&&o.R>=2)return true;
    if(j===19&&o.j>=1||j===20&&o.j>=2)return true;
    const ids=j>=19?chapter(j-19):C.sheets[j];
    return ids.some(id=>!M.studyReason(o,C.recipes[id]));
  }
  // Outside a Mirror run the active list belongs to Cup. The other
  // principle's list never confers permission to bind or collect tribute.
  function swapRoles(a){
    const other=a.otherRoles;
    a.otherRoles=a.reassign||a.roles.length?[a.reassign,a.roles]:null;
    a.reassign=other?other[0]:false;
    a.roles=other?other[1]:[];
  }
  function orderPayment(o,order){
    const [payer,dual,fallback]=order;
    return {payer,split:dual&&(!fallback||o.i===4&&o.x.mirror>=0),fallback};
  }
  const maxCost=id=>{const row=C.recipes[id];return scaled(product(M.U(row.q),row.c));};
  // Orders are keyed by recipe, not by title. A paid sibling closes the
  // other order; no unapproved path can be substituted on a later tick.
  function authorize(o,ids,v={}){
    const {x,s}=o;
    if(!canDelegate(s,x))return false;
    const payer=v.payer??x.auto.payer,split=v.split??x.auto.split,fallback=v.fallback??x.auto.fallback;
    if(!entry(payer,-1,7)||typeof split!=='boolean'||typeof fallback!=='boolean'||v.limit!=null&&!money(v.limit))return false;
    let added=false;
    for(const n of ids){
      // A sheet, plan or admission can overlap an earlier instruction.
      // Never extend a price ceiling or change its payer without cancellation.
      if(x.books.includes(C.recipes[n].to)||own(x.orders,n))continue;
      x.queue.push(n);added=true;
      const limit=v.limit==null?maxCost(n):M.moneyMin(maxCost(n),scaled(v.limit));
      x.orders[n]=[payer,split,fallback,limit];
    }
    // Editing a list never changes either the master switch or the reading switch.
    return added;
  }
  function attachment(o,id,v){
    const mode=v.attach??0;
    if(mode===0&&v.ids==null)return [];
    if(!canList(o.s,o.x)||!o.main||o.own.length>2||!idx(id)||!entry(mode,1,3))return null;
    const allowed=[...(mode&1?C.sheets[id]:[]),...(mode&2?C.sheets[id+8]:[])];
    if(v.ids==null)return allowed;
    if(!unique(v.ids,116,allowed.length)||v.ids.some(n=>!allowed.includes(n)))return null;
    return v.ids.slice();
  }
  function enqueue(o,v){
    const {x,s}=o,{ids,sheet=-1}=v;
    if(!canDelegate(s,x)||!unique(ids,116)||!ids.length)return false;
    if(sheet!==-1){
      if(!sheetAvailable(o,sheet))return false;
      const permitted=sheet>=19?chapter(sheet-19):C.sheets[sheet];
      if(ids.some(i=>!permitted.includes(i)))return false;
    }else if(ids.length>1&&!canList(s,x)&&!(canConfigure(o,'dependencies')&&ids.every(n=>x.h.paid.includes(n))))return false;
    return authorize(o,ids,v);
  }
  function cancel(x,id){
    if(id===-1){x.queue=[];x.orders={};return true;}
    if(!x.queue.includes(id))return false;
    x.queue.splice(x.queue.indexOf(id),1);delete x.orders[id];return true;
  }
  const pinOrder=(x,n)=>x.pin===n?0:n+1;
  const payRate=(o,j)=>(o.payRates||(o.payRates=M.efficiencies(o)))[j]*
    (o.x.world.stage===4?(100-o.x.world.allocation[j])/100:1);
  // Estimates only. Actual payment is quoted again on the settlement tick.
  function expectedStock(o,j,seconds){
    const rate=payRate(o,j),start=o.x.stock[j];
    return rate?D.add(start,scaled(product(M.U(o.r[j]),rate,seconds))):start;
  }
  function eta(o,price,payer=-1,locks=null){
    const {x}=o;
    let time=Infinity,who=-1;
    for(const j of o.own){
      if(payer!==-1&&payer!==j||locks&&x.auto.pinned.includes(j))continue;
      const income=payRate(o,j);
      const bill=locks?D.add(price,locks[j]):price;
      const t=D.cmp(x.stock[j],bill)>=0?0:income?M.ratio(D.sub(bill,x.stock[j]),scaled(M.U(x.r[j])))/income:Infinity;
      if(who===-1||t<time||t===time&&pinOrder(x,j)<pinOrder(x,who)){time=t;who=j;}
    }
    return {time,who};
  }
  // Only immutable book references are shared. Ownership, orders, prices,
  // stock and speed can all change after one purchase.
  const sourcesBySign=C.signs.map((_,i)=>C.books.filter(b=>M.tag(b.id,i)>0).map(b=>b.id));
  function routeRows(o,target,knownOnly){
    const {x,s,books}=o,allowed=knownOnly?new Set(x.h.paid):null;
    const titles=new Set([target]),rows=[],searched=arr(Infinity);
    const noHelp=quest(s,1),noAsh=quest(s,2),noGrand=quest(s,5);
    // Walk backwards over sources and possible supporting books. A queued
    // recipe owns its title until it is paid for or explicitly removed.
    for(const to of titles){
      if(books.owns.has(to)||noAsh&&to===8||noGrand&&to>=108)continue;
      const paths=C.paths[to],ordered=x.queue.length&&paths.some(k=>x.orders[k]);
      for(const k of paths){
        if(allowed&&!allowed.has(k)||ordered&&!x.orders[k])continue;
        const row=C.recipes[k],via=row.via;
        rows.push(row);titles.add(row.from);
        if(noHelp||M.studyLevel(o,row)>=row.level)continue;
        const level=Math.max(1,row.level-(o.live[6]?1:0));
        if(searched[via]<=level)continue;
        searched[via]=level;
        for(const id of sourcesBySign[via])if(M.tag(id,via)>=level)titles.add(id);
      }
    }
    return rows.sort((a,b)=>a.id-b.id);
  }
  // Quote a reading path in order, without touching the live purses. Prices and
  // income stay at today's rates. A later purchase can use a different payer.
  function readingEstimate(o,ids,prices,options){
    const {x,own}=o,stock=x.stock.slice();
    const sim={...o,x:{...x,stock}};
    let time=0,total='0';
    for(const id of ids){
      const price=prices.get(id),order=x.orders[id];
      if(order&&D.cmp(price,order[3])>0)return {time:Infinity,reason:'有研究超过书单上限'};
      const v=order?orderPayment(o,order):options;
      let bill=M.payment(sim,price,v);
      if(bill.error&&!bill.short&&v.split&&v.fallback)bill=M.payment(sim,price,{...v,split:false});
      if(bill.error&&!bill.short)return {time:Infinity,reason:bill.error};
      let terms=bill.terms;
      if(bill.short){
        let wait=Infinity;
        if(terms.length===1){
          const single=eta(sim,price,v.payer);
          wait=single.time;terms=[[single.who,price]];
        }
        if(v.split){
          const pair=v.fallback?M.payment(sim,price,{...v,fallback:false}).terms:bill.terms;
          if(pair?.length===2){
            const delay=Math.max(...pair.map(([n,p])=>eta(sim,p,n).time));
            if(delay<=wait){wait=delay;terms=pair;}
          }
        }
        if(!Number.isFinite(wait))return {time:Infinity,reason:'按当前产量无法付清'};
        time+=wait;
        if(id!==ids[ids.length-1])for(const n of own)stock[n]=expectedStock(sim,n,wait);
      }
      for(const [n,p] of terms){
        total=D.add(total,p);
        // A projected duration is approximate. Never create a negative balance
        // from its last decimal place or reuse this estimate for settlement.
        stock[n]=D.cmp(stock[n],p)>0?D.sub(stock[n],p):'0';
      }
    }
    return {time,price:total};
  }
  function pathTo(o,target,knownOnly=false,options={}){
    if(!idx(target,C.books.length))return null;
    const {x,s,books,r}=o,choices=new Map();
    const fastest=won(s,1)&&x.auto.faster,rows=C.recipes,prices=new Map(),estimates=new Map();
    function estimate(path){
      if(!path.ids.length)return path;
      if(o.own.length===1&&!x.queue.length&&!options.split&&(options.payer==null||options.payer===-1||options.payer===o.i))
        return {time:eta(o,path.price).time,price:path.price};
      const key=path.ids.join(',');
      if(!estimates.has(key))estimates.set(key,readingEstimate(o,path.ids,prices,options));
      return estimates.get(key);
    }
    function compare(a,b){
      const missing=a.ids.length-b.ids.length;
      if(!fastest&&missing)return missing;
      if(a===b)return 0;
      const x=estimate(a),y=estimate(b);
      return x.time-y.time||missing||D.cmp(x.price??a.price,y.price??b.price)||a.id-b.id;
    }
    // Relax the graph by title. Each pass can only replace a proof by a
    // cheaper acyclic proof. Current real knowledge seeds the search.
    for(const id of books.books)choices.set(id,{id,ids:[],price:'0',time:0,q:0});
    const relevant=routeRows(o,target,knownOnly);
    for(let level=0;level<relevant.length;level++){
      let changed=false;
      for(const row of relevant){
        const {id,from,via,q,to}=row,prev=choices.get(from);
        if(!prev)continue;
        const req=[prev];
        if(M.studyLevel(o,row)<row.level){
          const extra=quest(s,1)?[]:Array.from(choices.values()).filter(t=>M.tag(t.id,via)+(o.live[6]?1:0)>=row.level&&M.tag(t.id,via)>0);
          if(extra.length)req.push(extra.sort(compare)[0]);
          else if(!r[via])continue;
        }
        const ids=Array.from(new Set(req.flatMap(t=>t.ids)));
        if(ids.some(k=>rows[k].to===to))continue;
        ids.push(id);
        const previous=choices.get(to);
        if(previous&&previous.ids.length===ids.length&&ids.every((v,k)=>v===previous.ids[k]))continue;
        if(previous&&!fastest&&previous.ids.length<ids.length)continue;
        let price='0',minimum=q;
        for(const n of ids){
          const z=rows[n];
          if(!prices.has(n))prices.set(n,M.cost(o,'book',z.q,z.c,1,z));
          price=D.add(price,prices.get(n));minimum=Math.max(minimum,z.q);
        }
        const result={id:to,ids,price,q:minimum};
        if(!previous||compare(result,previous)<0){choices.set(to,result);changed=true;}
      }
      if(!changed)break;
    }
    const result=choices.get(target);
    return result?{...result,...estimate(result)}:null;
  }
  // Lamp may preview an unknown route. Only full automatic study with the
  // complete catalogue may expand beyond previously paid prerequisites.
  function focusedPath(o,automatic=false,options={}){
    const {x,s,i,books}=o;
    if(x.focus<8||books.owns.has(x.focus))return null;
    const explore=has(s,12);
    const all=automatic?explore&&x.auto.read&&x.auto.studyAll:explore||i===1;
    return pathTo(o,x.focus,!all,options);
  }
  // Count and apply exactly the same changes. Never copy task switches,
  // spending permissions, sub-readings or an empty execution list.
  function worldPlanChanges(o){
    const {s,x}=o,a=x.auto;
    if(!has(s,23))return [];
    const keys=['mode','frontGoal','highStop','writeStop','writeGap','worldBooks','rewrite','writeOrder']
      .filter(k=>a[k]!==undefined&&canConfigure(o,k)&&(!Array.isArray(a[k])||a[k].length));
    const stages=a.stages.length&&canConfigure(o,'stages')?a.stages:[];
    const changes=[];
    for(const plan of x.plans){
      if(plan.id<2||plan.id>=10)continue;
      const dest=plan.auto,patch={};
      for(const key of keys){
        const value=a[key],old=dest[key]??extraSettings[key];
        if(Array.isArray(value)?value.length!==old.length||value.some((v,i)=>v!==old[i]):value!==old)patch[key]=value;
      }
      if(stages.some(([stage,mode])=>!dest.stages.some(([n,v])=>n===stage&&v===mode))){
        const merged=new Map(dest.stages);
        for(const [stage,mode] of stages)merged.set(stage,mode);
        patch.stages=Array.from(merged);
      }
      if(Object.keys(patch).length)changes.push({plan,patch});
    }
    return changes;
  }
  function savePlan(o,id){
    const {x,i,s}=o,base=id===0&&has(s,3),more=id===1&&has(s,18);
    const full=entry(id,2,9)&&id-2===i&&x.h.boxes.includes(i);
    const task=entry(id,10,15)&&has(s,17)&&quest(s,id-10);
    if(!canDelegate(s,x)||!base&&!more&&!full&&!task)return false;
    const plan={id,birth:i,auto:copy(x.auto),ids:Array.from(new Set([...x.paths,...x.queue])),subs:x.subs.slice(),
      truth:x.truth,selected:x.selected.slice(),guest:x.guest,early:x.early,deep:x.deep,weak:x.weak,gate:x.gate};
    x.plans=x.plans.filter(p=>p.id!==id);x.plans.push(plan);return true;
  }
  function loadPlan(o,id){
    const {x,i,s}=o,p=x.plans.find(t=>t.id===id);
    if(!p||!canDelegate(s,x)||id===0&&(!has(s,3)||p.birth!==i&&!has(s,6))||id===1&&!has(s,18)||
      id>=10&&(!has(s,17)||!quest(s,id-10))||id>=2&&id<10&&(p.birth!==i||!x.h.boxes.includes(i)))return false;
    const permitted=p.ids.filter(n=>x.h.paid.includes(n)&&!x.books.includes(C.recipes[n].to));
    const cfg=copy(p.auto);
    cfg.enabled=false;cfg.pinned=x.auto.pinned.slice();cfg.keep=x.auto.keep.slice();cfg.keepSeat=x.auto.keepSeat.slice();
    cfg.otherRoles=x.auto.otherRoles??null;
    if(p.birth!==i||i!==2&&i!==4){
      cfg.reassign=x.auto.reassign;cfg.roles=x.auto.roles.slice();
    }
    x.auto=cfg;
    if(x.ritual<3){
      x.priority=(cfg.road.length?cfg.road:C.routes[i]).slice();
      x.subs=p.subs.map(n=>n===i?-1:n);
      x.truth=p.truth;
      x.weak=p.weak;
      if(!x.locked.some(Boolean)){x.selected=p.selected.slice();x.guest=p.guest;}
    }
    if(permitted.length)authorize(o,permitted);
    x.auto.enabled=false;
    return true;
  }
  Object.assign(M,{canManage,savedSubs,taskDefinitions,taskNames,taskHelp,canTask,taskOn,hasTasks,taskPatch,
    newAuto,extraSettings,swapRoles,orderPayment,canDelegate,canList,canChoose,strategies,autoTitles,validSetting,canConfigure,settings,unique,pair,entry,money,
    chapter,sheetAvailable,maxCost,authorize,attachment,enqueue,cancel,eta,expectedStock,pathTo,focusedPath,worldPlanChanges,savePlan,loadPlan});
}(window.WIS));
