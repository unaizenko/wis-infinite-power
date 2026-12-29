(function defineMysticActions(W){
  'use strict';
  const M=W.Cultivation.Mystic,C=W.Cultivation.MysticConfig,D=W.Cultivation.ScienceEconomy;
  const {Effects:E,Runtime:R}=W.Core;
  const {get,active,enabled,frozen,idx,entry,quest,has,grant,copy,unique,pair}=M;
  const library=['study','rise','enter','ritual','rite','fold','collate','art'];
  const worlds=['create','world','multi','high','front','reread','promote','box','write','veil','mark'];
  const special=['read','readEnd','test','testPause','testFinish','testQueue','testAct'];
  const settings=['pin','bind','tribute','edict','gate','track','dismiss','bless','subs','weak','truth','arts','guest',
    'boost','goal','queue','cancel','auto','planSave','planLoad','sacrifice','allocation','approve','guide','order','presetAll'];
  const actions=['birth',...library,...worlds,...settings,...special];
  const flags=['early','deep','gate','split','fallback','confirm','fuse','replace','cite','requireCite',
    'witness','enabled','pageAuto','restart','weak','rest','swap'];
  const numbers=['id','payer','expected','victim','bless','seat','partner','change','page','layer',
    'sheet','birth','ticket','guest','attach','percent','plan'];
  const arrays=['ids','subs','order','roles','folds','priority'];
  const topKeys=new Set([...flags,...numbers,...arrays,'op','limit','patch']);
  function validAction(kind,id,v={}){
    if(!actions.includes(kind)||!Number.isSafeInteger(id)||id< -1||kind!=='readEnd'&&id>1e9||
      !v||typeof v!=='object'||Array.isArray(v))return false;
    for(const [k,value] of Object.entries(v)){
      if(!topKeys.has(k))return false;
      if(flags.includes(k)&&typeof value!=='boolean')return false;
      if(numbers.includes(k)&&(!Number.isSafeInteger(value)||value< -1))return false;
      if(arrays.includes(k)&&(!Array.isArray(value)||value.length>116||value.some(n=>!entry(n,-1,115))))return false;
      if(k==='op'&&!['world','front','multi','reread','high','promote'].includes(value))return false;
      if(k==='limit'&&!M.money(value))return false;
      if(k==='patch'&&(!value||typeof value!=='object'||Array.isArray(value)||Object.entries(value).some(([j,t])=>!M.validSetting(j,t))))return false;
    }
    return true;
  }
  function select(s,former){
    if(!get(s))s.cultivation.systems.mystic=M.fresh();
    const x=get(s);
    if(!x.proof&&!former?.primary)x.proof={primary:'mystic',count:1,limit:0,expired:true,advanced:false};
    M.onSelected(s,former);
  }
  function birth(s,id,v){
    const x=get(s);
    if(!idx(id)||x.birth!==-1||quest(s,2)&&id!==0||v.subs&&(!pair(v.subs)||v.subs.includes(id))||
      v.priority&&!unique(v.priority)||v.ids!=null||v.attach||v.plan!=null)return false;
    const resume=x.auto.enabled&&x.auto.inheritSubs&&M.ordinary(s)&&M.canDelegate(s,x)&&has(s,3);
    const saved=resume&&M.savedSubs(x,id);
    x.birth=x.pin=id;x.gate=v.gate??true;
    x.deep=id===1&&!!v.deep;
    x.early=id===5&&!!v.early;
    if(id===4)M.swapRoles(x.auto);
    x.replay=x.h.ritual===13;x.library=x.replay;
    x.mayAmend=x.replay&&x.items.slice(0,8).every(n=>n>=80)&&x.items[14]>=2&&x.items[15]>=3;
    M.enter(x,id);x.h.rank=Math.max(x.h.rank,1);
    x.priority=(v.priority??(x.auto.road.length?x.auto.road:C.routes[id])).slice();
    if(saved){
      const second=M.context(s).beta>0;
      x.subs=saved.subs.map((n,k)=>n===id||k===1&&!second?-1:n);
    }
    if(v.subs)x.subs=v.subs.slice();
    if(!M.canDelegate(s,x))x.auto.enabled=false;
    return true;
  }
  const moves=o=>(o.y.n>=1e3?2:1)+(o.main&&o.x.replay&&has(o.s,16)&&!o.x.extraMove?1:0);
  function setSubs(o,ids){
    const {x,i,j,beta,main}=o;
    if(!pair(ids)||ids.includes(i)||ids.every((n,k)=>n===x.subs[k]))return false;
    if(ids[1]!==x.subs[1]&&ids[1]!==-1&&!beta)return false;
    if(j>=3){
      const changed=ids.map((n,k)=>n!==x.subs[k]);
      if(x.firstSubs){
        const regular=o.y.n>=1e3?2:1;
        if(x.moves>=moves(o))return false;
        if(x.moves>=regular)x.extraMove=true;else x.moves++;
      }
      changed.forEach((b,k)=>{if(b)x.preview[k]=false;});
      x.firstSubs=true;
    }
    // A wheel changing slots cannot redeem the old weight under a new
    // ceiling. Keep each clock's remainder, including dormant score bands.
    if(x.subs.indexOf(5)!==ids.indexOf(5))M.clearWheel(x);
    x.subs=ids.slice();return true;
  }
  function setArts(o,ids){
    const {x,main,y}=o;
    if(!main||!x.library||!pair(ids)||ids[1]!==-1&&y.n<1e3&&x.selected[1]!==ids[1])return false;
    if(ids.some((n,j)=>x.locked[j]&&x.selected[j]!==n))return false;
    x.selected=ids.slice();return true;
  }
  function configure(o,kind,id,v){
    const {s,x,i,r,R,books,y,one,two}=o;
    const optional=idx(id)||id===-1;
    switch(kind){
      case 'pin':if(!idx(id)||!r[id])return false;x.pin=id;break;
      case 'order':
        if(!unique(v.ids))return false;
        if(o.j>=3)x.preview=[false,false];
        x.priority=v.ids.slice();break;
      case 'bind':
        if(i!==4||!optional||id===i||id!==-1&&!r[id])return false;
        x.mirror=id;if(id>=0)grant(x.h.methods,'mirror');break;
      case 'tribute':
        if(i!==2||!unique(v.ids,8,3)||v.ids.some(n=>n===i||!r[n]))return false;
        x.tribute=v.ids.slice();if(v.ids.length)grant(x.h.methods,'tribute');break;
      case 'edict':
        if(i!==7||o.near.length<2||R===x.proclaimed||![1,2].includes(id))return false;
        x.edict=id;x.proclaimed=R;grant(x.h.methods,'edict'+id);break;
      case 'gate':if(i!==6||!idx(id,2))return false;x.gate=!!id;break;
      case 'track':if(!has(s,15)||!optional)return false;x.track=id;break;
      case 'dismiss':
        if(!idx(id)||x.seats[id]<0)return false;
        x.seats[id]=-1;break;
      case 'bless':
        if(!x.swap||!M.won(s,3)||!x.bless||v.expected!=null&&v.expected!==x.ritual)return false;
        x.bless=3-x.bless;x.swap=false;break;
      case 'subs':return setSubs(o,v.ids);
      case 'weak':
        if(!idx(id,2)||id&&!(y.n>=1e6&&o.w[two]))return false;
        x.weak=!!id;break;
      case 'truth':
        if(!optional||o.j>=3||!o.late||id!==-1&&!M.everMastered(x,id))return false;
        x.truth=id;break;
      case 'arts':return setArts(o,v.ids);
      case 'guest':
        if(!optional||id!==-1&&(!r[id]||!books.d[id]||i===id||x.subs.includes(id))||!x.library)return false;
        if(x.guest===5&&id!==5)M.clearWheel(x);
        x.guest=id;break;
      case 'boost':if(!idx(id,2)||!x.h.world)return false;x.boost=!!id;break;
      case 'goal':
        if(id!==-1&&(!idx(id,116)||!has(s,0)&&i!==1))return false;
        x.focus=id;break;
      case 'guide':
        if(id!==-1&&!idx(id,116))return false;
        x.guide=id;break;
      case 'queue':return M.enqueue(o,v);
      case 'cancel':return M.cancel(x,id);
      case 'auto':return M.settings(o,v.patch);
      case 'planSave':return M.savePlan(o,id);
      case 'planLoad':return M.loadPlan(o,id);
      case 'sacrifice':
        if(i!==3||!unique(v.ids)||v.ids.includes(i)||v.ids.length&&(!v.confirm||!M.canConfigure(o,'sacrifice')))return false;
        x.sacrifice=v.ids.slice();break;
      case 'allocation':
        if(x.world.stage!==4||!optional||!entry(v.percent,0,100))return false;
        if(id<0)x.world.allocation.fill(v.percent);else x.world.allocation[id]=v.percent;
        break;
      case 'approve':
        if(!M.canConfigure(o,'fold')||!M.validSetting('folds',v.folds))return false;
        x.auto.folds=v.folds.slice();x.auto.fold=true;break;
      case 'presetAll':{
        const updates=M.worldPlanChanges(o);
        if(!updates.length)return false;
        for(const {plan,patch} of updates)Object.assign(plan.auto,copy(patch));
        break;
      }
      default:return false;
    }
    return true;
  }
  function quote(o,kind,id,v={},locks){
    if(library.includes(kind)){
      if(kind==='rise'&&v.expected!=null&&v.expected!==o.r[id])return M.fail('原理阶位已改变');
      if(kind==='fold'&&v.folds&&(!M.canConfigure(o,'fold')||!M.validSetting('folds',v.folds)))return M.fail('首次合卷请手动选择研习或见证');
      return M.libraryQuote(o,kind,id,v,locks);
    }
    if(worlds.includes(kind))return M.worldQuote(o,kind,id,v,locks);
    return M.fail('未知交易');
  }
  function transact(o,kind,id,v,p){
    if(p.error)return false;
    if(library.includes(kind)){
      M.applyLibrary(o,kind,id,v,p);
      if(kind==='fold'&&v.folds){
        o.x.auto.folds=v.folds.slice();o.x.auto.fold=true;
      }
      if(kind==='ritual'&&id===2)o.x.firstSubs=o.x.subs.some(n=>n>=0);
      if(kind==='enter'&&o.i===6)grant(o.x.h.methods,'gate');
    }else if(!M.applyWorld(o,kind,id,v,p))return false;
    M.check(o.s);
    o.x.lastAction++;
    return true;
  }
  function apply(s,kind,id,v){
    if(special.includes(kind))return M.specialAction(s,kind,id,v);
    if(frozen(s)||!active(s)||W.Cultivation.Adventurer?.inHeart(s)||W.Cultivation.ScienceReplay?.isolated(s))return false;
    if(kind==='birth')return birth(s,id,v);
    if(!enabled(s))return false;
    const o=M.context(s);
    if(settings.includes(kind))return configure(o,kind,id,v);
    const bill=quote(o,kind,id,v);
    if(!transact(o,kind,id,v,bill))return false;
    // Only a player's successful action teaches the corresponding rule.
    const methods=o.x.h.methods;
    if(bill.terms?.length===2&&o.i===4)grant(methods,'split');
    if(kind==='rise'&&id!==o.i&&!bill.lead)grant(methods,'follow');
    if(kind==='enter'&&o.i===6&&o.R<C.entry[o.own.length])grant(methods,'earlyGate');
    if(o.i===5&&o.phase.crest&&bill.terms?.length&&['study','ritual','rite','fold'].includes(kind))grant(methods,'crest');
    return true;
  }
  function perform(s,kind,id=0,v={}){
    R.assertMutable();
    if(!validAction(kind,id,v)||!get(s))return false;
    // Session commands own a candidate. Standalone callers receive the same
    // all-or-nothing publication, including a possible public N³ purchase.
    const before=get(s),meta=s.meta,achievements=meta.achievements;
    s.cultivation.systems.mystic=copy(before);
    s.meta={...meta,achievements:{...achievements}};
    let ok=false;
    try{
      if(!apply(s,kind,id,v))return false;
      // A manual decision must survive the next automation opportunity.
      const current=get(s);
      if(kind==='front')current.auto.front=false;
      if(kind==='mark')current.auto.autoMark=false;
      if(kind==='veil')current.auto.veil=false;
      if(kind==='tribute'||kind==='bind')current.auto.reassign=false;
      if(kind==='weak'&&id===0)current.auto.weak=false;
      if(kind==='subs'){
        if(current.subs.some(n=>n>=0))grant(current.h.methods,'subs');
        if(current.ritual>=3)current.altUsed=true;
      }
      if(kind==='goal'&&id===-1&&current.auto.light)current.auto.light=false;
      if(kind==='edict'&&current.auto.edict!==3&&!current.h.methods.includes('edict'+current.auto.edict))current.auto.edict=id;
      if(kind==='birth'||settings.includes(kind))M.check(s);
      ok=true;return true;
    }finally{
      if(!ok){s.cultivation.systems.mystic=before;s.meta=meta;}
      E.invalidate();
    }
  }
  function canPurchaseAt(s,method,args=[]){
    const [kind,id=0,v={}]=args;
    if(method!=='perform'||!validAction(kind,id,v))return false;
    if(!library.includes(kind)&&!worlds.includes(kind))return undefined;
    if(!enabled(s))return false;
    return !quote(M.context(s),kind,id,v).error;
  }
  function snapshot(s){
    if(!enabled(s))return null;
    return M.productionPlan(s);
  }
  function approvedMs(owner,key,seconds){
    const micros=Math.round(seconds*1e6)+owner[key];
    if(!Number.isSafeInteger(micros)||micros<0)throw Error('神秘学计时时长无效');
    owner[key]=micros%1000;
    return Math.floor(micros/1000);
  }
  function* frozenParts(s,seconds,offline=false){
    const x=get(s);
    if(x.reading){
      M.advanceFrozen(s,approvedMs(x,'readRemainder',seconds));return;
    }
    const t=M.trial(x);
    let left=approvedMs(t,'remainder',seconds),n=0;
    const pricing=left>100?M.trialPricing():null;
    while(left>0&&!M.trialGoal(t)){
      const dt=Math.min(left,100-t.ms%100);
      M.advanceFrozen(s,dt,offline,pricing);left-=dt;
      if(++n%8===0)yield;
    }
  }
  const balances=x=>({stock:x.stock.slice(),private:x.world.private.slice()});
  function reportStocks(flow,opening,x,expected){
    const T=W.Simulation.RateReceipts;
    for(const field of ['stock','private']){
      const now=field==='stock'?x.stock:x.world.private;
      opening[field].forEach((before,id)=>{
        const amount=expected?.[field][id],after=now[id];
        if(before===after&&!amount&&!(expected&&field==='stock'&&x.r[id]>0))return;
        const key=(field==='stock'?'mystic':'mysticPrivate')+id;
        const paid=D.cmp(before,after)>0;
        const value=M.project(paid?D.sub(before,after):D.sub(after,before));
        if(paid)T.record(flow,'spent',key,value);
        else T.income(flow,key,value);
        if(amount)T.report(flow,key,M.project(amount),value);
      });
    }
  }
  function* settleParts(s,unit){
    if(!unit.mystic||!enabled(s))return 0;
    const x=get(s),ms=approvedMs(x,'clockRemainder',unit.seconds);
    let n=0,left=ms,plan=unit.mystic;
    const opening=unit.flow&&balances(x),expected=opening&&{stock:[],private:[]};
    const offline=unit.options.offline&&!unit.options.historicalOnline;
    while(left>0){
      const o=M.context(s),span=M.boundary(o,left);
      if(span<=0)throw Error('神秘学结算边界无效');
      if(left<ms)plan=M.localPlan(s,o,unit.mystic);
      const group=offline?M.batch(s,o,plan,span,expected):0;
      const dt=group||Math.min(span,100-x.elapsed%100);
      if(!group)M.produce(s,plan,dt,o,expected);
      left-=dt;
      if(left>0&&(group||++n%8===0))yield;
    }
    if(ms&&x.world.stage)M.receipts(s,unit.mystic,unit.plan,ms,unit.confirmedQuantities);
    if(opening)reportStocks(unit.flow,opening,x,expected);
    const runAuto=!offline&&!unit.options.deferAutomation&&x.auto.enabled;
    const funded=runAuto&&opening&&balances(x);
    const onRankReturn=funded?(id,award)=>{
      // A rise consumes all old stock. Its award belongs to the new rank
      // and may itself be spent by a later action in this same batch.
      const T=W.Simulation.RateReceipts,key='mystic'+id;
      T.record(unit.flow,'spent',key,M.project(funded.stock[id]));
      T.income(unit.flow,key,M.project(award));
      funded.stock[id]=award;
    }:undefined;
    const actions=runAuto?M.automate(s,onRankReturn):0;
    if(actions&&funded)reportStocks(unit.flow,funded,get(s));
    if(s.cultivation.additional?.length&&x.unity>=540000)M.recordOther(s);
    E.invalidate();
    return actions;
  }
  function settle(s,unit){
    const it=settleParts(s,unit);
    let out=it.next();while(!out.done)out=it.next();
    return out.value;
  }
  function reset(old,mode,keep=false,disable=false,cap=Number.MAX_SAFE_INTEGER){
    const x=M.freshRun(old,mode,keep,cap);
    if(old?.birth===4)M.swapRoles(x.auto);
    if(disable)x.auto.enabled=false;
    return x;
  }
  Object.assign(M,{actions,library,worlds,special,validAction,select,birth,moves,setSubs,configure,quote,transact,
    perform,canPurchaseAt,snapshot,approvedMs,frozenParts,settleParts,settle,reset});
}(window.WIS));
