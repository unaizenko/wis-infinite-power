(function defineMysticAutomation(W){
  'use strict';
  const M=W.Cultivation.Mystic,C=W.Cultivation.MysticConfig,D=W.Cultivation.ScienceEconomy;
  const {idx,arr,won,has,quest,get,entry,scaled}=M;
  const budget=o=>o.x.replay&&o.y.n>=1e7?64:16;
  const waitLimit=o=>Math.min(o.x.auto.wait,o.phase.period/6000);
  function ready(o,key){
    const a=o.x.auto;
    return (a[key]||a.rankAll&&(key==='lead'||key==='follow')||
      a.chooseRites&&(key==='smartRites'||key==='adaptiveRites'))&&M.canConfigure(o,key);
  }
  const keyFor=(kind,id)=>kind+':'+id;
  // Reuse only the structural part of a reading list. Costs, ranks, orders,
  // challenges and affordability are checked against the live context.
  const studyOrder=C.recipes.slice().sort((a,b)=>a.q-b.q||a.c-b.c||a.id-b.id);
  const remaining=new WeakMap();
  function nextBook(o,route){
    const {x,s,books,R}=o;
    if(books.k>=C.books.length)return null;
    let rows=remaining.get(books);
    if(!rows){
      rows=studyOrder.filter(t=>books.owns.has(t.from)&&!books.owns.has(t.to));
      remaining.set(books,rows);
    }
    let first=null;
    const repeat=has(s,11);
    for(const row of rows){
      if(row.q>R||first&&row.q>first.q)break;
      if(route?.has(row.to))continue;
      if(x.queue.length&&C.paths[row.to].some(k=>x.orders[k]))continue;
      if(M.studyReason(o,row))continue;
      if(!repeat||x.h.paid.includes(row.id))return row;
      if(!first)first=row;
    }
    return first;
  }
  function mode(o){
    const a=o.x.auto;
    if(o.y.n>=1e5){
      const stage=a.stages.find(z=>z[0]===o.x.world.stage);
      if(stage)return stage[1];
    }
    if(a.mode===0)return o.x.world.stage===4?8:o.j===13?7:o.j<13&&o.R>=C.rituals[o.j].q?5:6;
    return a.mode===1?3:a.mode===2?(o.x.world.stage===4?8:4):a.mode;
  }
  function riteOrder(o,n=mode(o)){
    const list=o.x.auto.open;
    if(!list.length||!ready(o,'adaptiveRites'))return list;
    const preferred=n===3?[1,0,2]:n===4?[2,5,0]:n===5?[7,3,4]:n>=7?[7,4,5]:[0,1,2];
    return [...preferred.filter(id=>list.includes(id)),...list.filter(id=>!preferred.includes(id))];
  }
  function foundation(x){
    return x.auto.keep.map((keep,j)=>x.auto.pinned.includes(j)?D.add(x.stock[j],1):keep==='0'?'0':scaled(keep));
  }
  const sealed=(a,n)=>a.pinned.includes(n)||a.keep[n]!=='0';
  function schedule(o,frame){
    const {x,s,i,j,r,R,F,y,own,books}=o,a=x.auto,t=x.world.stage,n=mode(o);
    const locks=foundation(x),blocked=arr(false),preparation=arr(false);
    let note=null;
    function hold(q,kind){
      // A U(37) bill can be orders of magnitude above a newly joined
      // principle's purse. Reserve it against every other purchase, but
      // let an explicitly enabled, unpinned follower first reach its next
      // cheaper rank. Price the same bill again immediately afterwards.
      const worldBill=['world','reread','multi','high','box'].includes(kind);
      for(const [who,amt] of q.terms||[]){
        if(blocked[who])continue;
        if(worldBill&&r[who]<R&&!sealed(a,who)&&D.cmp(x.stock[who],amt)<0&&
          D.cmp(M.standard(r[who],o.proof),amt)<0)preparation[who]=true;
        locks[who]=D.add(locks[who],amt);blocked[who]=true;
      }
    }
    const options={payer:a.payer,split:i===4&&a.split&&(x.mirror>=0||!a.fallback),fallback:a.fallback};
    // Compare only within the last sixth of the cycle, capped by the saved setting.
    const wait=i===5&&o.phase.wait>0&&o.phase.wait<=waitLimit(o)&&ready(o,'wait')?o.phase.wait:0;
    // Compute a purse at most once per decision, even with several pending
    // orders. Subtract only that decision's current locks from its projection.
    let forecast;
    function crestPayer(price,discount,payer){
      let chosen=-1;
      for(const id of own){
        if(payer!==-1&&payer!==id||a.pinned.includes(id))continue;
        if(!forecast)forecast=arr(null);
        const funds=forecast[id]??(forecast[id]=M.expectedStock(o,id,wait));
        const free=locks[id]==='0'?funds:D.cmp(funds,locks[id])>0?D.sub(funds,locks[id]):'0';
        if(price&&D.cmp(free,price)>=0)return -1;
        if(!blocked[id]&&(chosen<0||id===x.pin)&&D.cmp(free,discount)>=0)chosen=id;
      }
      return chosen;
    }
    function action(kind,id,v={},reserve=true,cap=null){
      const key=keyFor(kind,id);
      if(frame.failed.has(key))return null;
      if(v.split&&!M.canConfigure(o,'split')){
        frame.failed.add(key);
        if(!note)note={kind,id,error:i===4?'请先手动与镜像共同支付一次。':'仅限本命为镜时共同支付。可移出书单后重新加入。'};
        return null;
      }
      let available=locks;
      if(kind==='rise'&&preparation[id]&&ready(o,'follow')&&r[id]<R){
        available=locks.slice();available[id]='0';
      }
      let q=M.quote(o,kind,id,v,available);
      if(q.error&&v.split&&v.fallback&&!q.short){
        v={...v,split:false};q=M.quote(o,kind,id,v,locks);
      }
      // Buy an authorised, affordable step immediately. Only hold the discounted
      // amount when it can be paid before the normal price (or the order caps it).
      const over=q.price&&cap&&D.cmp(q.price,cap)>0;
      if(wait&&(q.short||over&&!q.error)&&q.price&&['study','ritual','rite','fold'].includes(kind)){
        const future=D.mul(q.price,.72),payer=v.payer??-1;
        if(!cap||D.cmp(future,cap)<=0){
          const who=crestPayer(over?null:q.price,future,payer);
          if(who>=0){
            reserve=true;
            q={...q,short:true,crest:true,error:'等候盛时 · '+wait.toFixed(1)+' 秒',terms:[[who,future]]};
          }
        }
      }
      // Settlement always requotes. A price above the order cap never locks funds.
      if(over&&!q.crest)
        q={...q,error:'研究费超过本单上限',short:false};
      if(q.error){
        frame.failed.add(key);
        if(reserve&&q.short&&q.terms)hold(q,kind);
        if(!note||q.short&&!note.short)note={kind,id,error:q.error,terms:q.terms||[],short:q.short};
        return null;
      }
      return {kind,id,v,q,locks};
    }
    const config=(kind,id,v={})=>({kind,id,v,config:true,locks});
    function roles(){
      if(i===1&&ready(o,'light')&&o.main&&x.h.books.length<C.books.length&&(x.focus<8||books.owns.has(x.focus))&&!frame.changed.has('goal')){
        const next=C.recipes.find(row=>!x.h.books.includes(row.to)&&!M.studyReason(o,row));
        if(next)return config('goal',next.to);
      }
      if(ready(o,'reassign')&&a.roles.length){
        const allowed=a.roles.filter(n=>n!==i&&r[n]&&!sealed(a,n));
        if(i===4&&x.h.methods.includes('mirror')&&allowed.length&&!frame.changed.has('bind')){
          const who=allowed.find(n=>r[n]===R)??allowed[0];
          if(x.mirror!==who)return config('bind',who);
        }
        if(i===2&&x.h.methods.includes('tribute')&&!frame.changed.has('tribute')){
          const ids=allowed.filter(n=>r[n]>=R-2&&!(t===0&&o.j===13&&r[n]>=20&&D.cmp(x.stock[n],scaled(D.mul(M.U(20),120)))<0)).slice(0,3);
          if(ids.join()!==x.tribute.join())return config('tribute',0,{ids});
        }
      }
      if(i===7&&ready(o,'proclaim')&&o.near.length>=2&&x.proclaimed!==R){
        const id=a.edict===3?(j<13&&!M.powerAt(s,C.rituals[j].power)?2:1):a.edict;
        if(x.h.methods.includes('edict'+id))return config('edict',id);
      }
      if(ready(o,'weak')&&!x.weak&&o.w[o.two])return config('weak',1);
      if(j>=3&&!x.altUsed&&ready(o,'swapAt')&&R>=a.swapAt&&!frame.changed.has('subs')&&
        a.altSubs.some(k=>idx(k))&&!a.altSubs.includes(i)&&a.altSubs.every(k=>k===-1||r[k]&&books.d[k])&&a.altSubs.join()!==x.subs.join()&&x.moves<M.moves(o))return config('subs',0,{ids:a.altSubs.slice()});
      return null;
    }
    function ritual(){
      if(!ready(o,'ritual')||j>=a.ritualStop||!a.ritualList.includes(j))return null;
      const row=C.rituals[j];
      if(!row||R<row.q||F<row.f||own.length<row.n||books.k<row.k)return null;
      return action('ritual',j,{...options,bless:a.ritualChoice??0});
    }
    function entryNext(){
      if(!ready(o,'enter')||own.length>=8||quest(s,0)||R<M.priceR(x,own.length))return null;
      if(i===6&&R<C.entry[own.length]&&!ready(o,'allowEarly'))return null;
      const target=[...x.priority,...a.standby].find(n=>!r[n]&&books.tags[n]>=2);
      if(target==null){
        if(note==null)note={kind:'enter',id:x.priority.find(n=>!r[n])??-1,error:'缺少名单中原理的Ⅱ阶藏义'};
        return null;
      }
      return action('enter',target,options);
    }
    function fold(){
      if(!ready(o,'fold')||F===8||R<C.folds[F].q)return null;
      const edit=o.main&&!x.amended&&a.flipAt===F+1&&a.correction>=0&&
        (a.correction===F-1||F===5&&x.mayAmend&&a.correction<5);
      return action('fold',F,{...options,witness:!!a.folds[F],cite:a.cite,change:edit?a.correction:-1});
    }
    function common(){
      if(!ready(o,'common')||!a.open.length)return null;
      const seats=M.available(s,x),order=riteOrder(o,n);
      if(!seats)return null;
      let seat=x.seats.findIndex((n,k)=>k<seats&&n===-1&&!a.keepSeat.includes(k)&&x.locks[k]<=x.elapsed);
      // If every usable seat is full, only a higher-priority entry in
      // this list may replace the last one. A failed quote leaves it intact.
      let limit=order.length;
      if(seat<0){
        if(!ready(o,'smartRites')&&!ready(o,'adaptiveRites'))return null;
        limit=0;
        for(let k=0;k<seats;k++){
          const priority=order.indexOf(x.seats[k]);
          if(priority>limit&&x.locks[k]<=x.elapsed&&!a.keepSeat.includes(k)){
            seat=k;limit=priority;
          }
        }
      }
      if(seat<0)return null;
      for(let k=0;k<limit;k++){
        const id=order[k];
        if(x.seats.includes(id))continue;
        const q=action('rite',id,{...options,seat,replace:true},false);
        if(q)return q;
      }
      return null;
    }
    function research(){
      if(!a.read&&!a.known&&!a.light&&!a.dependencies&&!a.chapters&&!a.collate&&!a.arts)return null;
      const read=ready(o,'read'),freeStudy=read&&a.studyAll,repeat=ready(o,'known');
      const ids=read?x.queue.slice():[];
      const add=(id,first=false)=>{
        const paths=C.paths[C.recipes[id].to];
        // A paused order, payer or maximum price applies even if another
        // strategy finds the same title via a different recipe.
        if(paths.some(k=>x.orders[k])){
          if(!read||!x.orders[id])return;
        }
        const at=ids.indexOf(id);
        if(first){
          if(at>=0)ids.splice(at,1);
          ids.unshift(id);
        }else if(at<0)ids.push(id);
      };
      // Paid recipe ids are unique. Keep the first blocked row for the
      // progress message; skip later rows missing their source or rank.
      if(repeat&&books.k<x.h.books.length)for(const id of x.h.paid){
        const row=C.recipes[id];
        if(books.owns.has(row.to)||ids.length&&(row.q>R||!books.owns.has(row.from)))continue;
        if(x.queue.length&&C.paths[row.to].some(k=>x.orders[k]))continue;
        ids.push(id);
      }
      if((ready(o,'chapters')||freeStudy&&M.canConfigure(o,'chapters'))&&o.main)for(const school of [i,...x.subs]){
        if(!idx(school)||!r[school]||o.d[school]>=5)continue;
        add(C.paths[C.chains[school][o.d[school]]][0]);
      }
      // Preserve the chosen recipe for each title until the next purchase.
      // A direct alternative must not reserve the funds of its prerequisite.
      let route=null;
      if(x.focus>=8&&!books.owns.has(x.focus)){
        const light=i===1&&ready(o,'light')&&o.main;
        const fill=ready(o,'dependencies')||freeStudy&&M.canConfigure(o,'dependencies');
        const path=fill?M.focusedPath(o,true,options):null;
        if(path?.ids.length){
          route=new Map();
          for(let k=path.ids.length-1;k>=0;k--){
            const id=path.ids[k];
            route.set(C.recipes[id].to,id);
            add(id,true);
          }
        }else if(light||freeStudy)for(const id of C.paths[x.focus])add(id);
      }
      const valid=ids.filter(id=>{
        const row=C.recipes[id];
        return (!route?.has(row.to)||route.get(row.to)===id)&&!M.studyReason(o,row);
      });
      const basics=(repeat||freeStudy)&&won(s,2),lit=x.focus>=8&&o.main&&(i===1&&ready(o,'light')||freeStudy);
      if(basics||lit){
        const priority=id=>route?.has(C.recipes[id].to)?-2:lit&&C.recipes[id].to===x.focus?-1:basics&&id>=8?1:0;
        valid.sort((a,b)=>priority(a)-priority(b));
      }
      let visited=null;
      for(const id of valid){
        const row=C.recipes[id],paths=C.paths[row.to];
        if(paths.length>1){
          if(!visited)visited=new Set();
          if(visited.has(row.to))continue;
          visited.add(row.to);
        }
        const siblings=paths.length===1?paths:paths.filter(n=>valid.includes(n));
        if(siblings.length>1&&won(s,0)&&!x.orders[id]){
          const price=k=>{const t=C.recipes[k];return M.cost(o,'book',t.q,t.c,1,t);};
          siblings.sort((a,b)=>D.cmp(price(a),price(b)));
        }
        for(const k of siblings){
          const order=x.orders[k];
          const v=order?M.orderPayment(o,order):options;
          const p=action('study',k,v,n===3||x.focus===row.to||!!route?.has(row.to),order?.[3]);
          if(p)return p;
        }
      }
      // A saved order owns all paths to its book, even when it is blocked.
      // Don't spend its budget on unrelated books while an order awaits funds.
      if(freeStudy&&(!x.queue.length||!valid.some(k=>x.orders[k]))){
        const row=nextBook(o,route);
        if(row){
          let id=row.id;
          if(won(s,0)&&C.paths[row.to].length>1){
            const cost=k=>{const r=C.recipes[k];return M.cost(o,'book',r.q,r.c,1,r);};
            for(const k of C.paths[row.to])if(k!==id&&!M.studyReason(o,C.recipes[k])&&D.cmp(cost(k),cost(id))<0)id=k;
          }
          const step=action('study',id,options,false);
          if(step)return step;
        }
      }
      if((ready(o,'collate')||freeStudy&&M.canConfigure(o,'collate'))&&!quest(s,1)&&R>=5)for(const path of C.sheets[17]){
        const id=C.recipes[path].to;
        if(!books.owns.has(id)||x.collated.includes(id)||C.paths[id].some(k=>M.studyReason(o,C.recipes[k],true)))continue;
        const q=action('collate',id);if(q)return q;
      }
      if(ready(o,'arts'))for(const id of a.spells){
        if(x.h.pages[id]===5)continue;
        const q=action('art',id,{page:x.h.pages[id]},false);
        if(q)return q;
      }
      if(!note&&ids.length)note={kind:'study',id:ids[0],error:M.studyReason(o,C.recipes[ids[0]])};
      return null;
    }
    function follow(){
      if(!ready(o,'follow'))return null;
      const candidates=own.filter(k=>r[k]<R&&(!a.followStop||r[k]<a.followStop)&&!sealed(a,k));
      candidates.sort((j,k)=>r[j]-r[k]||j-k);
      for(const id of candidates){
        const p=action('rise',id,{expected:r[id]},false);
        if(p)return p;
      }
      return null;
    }
    function lead(){
      if(!ready(o,'lead')||a.leadStop&&r[i]>=a.leadStop||sealed(a,i)||a.until&&j>=a.until)return null;
      if(j<13&&R>=37&&r[i]===R&&n!==4||n===7&&t===0&&r[i]>=37)return null;
      if(ready(o,'pauseLead')&&a.orderGap>0&&own.some(k=>R-r[k]>=a.orderGap))return null;
      const v={expected:r[i]};
      if(i===0&&x.paid&&r[i]===R){
        const modes=x.h.methods,next=C.rituals[j];
        const reward=a.furnace||(a.rankAll?(modes.includes('return')?1:modes.includes('fuse')?2:0):0);
        const costMode=reward===3&&M.canChoose(o,'furnace',3);
        const prefer=reward===2||costMode&&next&&D.cmp(M.ritualCost(o,next),scaled(a.forgeAt))>=0;
        if(prefer&&next&&!x.fuse&&modes.includes('fuse'))v.fuse=true;
        else if(!reward||!modes.includes('return')||reward===3&&!costMode){
          if(!note)note={kind:'rise',id:i,error:!next?'已完成全部主仪式，请先手动回火一次。':
            !reward?'请手动选择升阶奖励':x.fuse?'下场主仪式已半价，请先手动回火一次。':'请先手动使用所选的升阶奖励。'};
          return null;
        }
      }
      if(i===3&&x.sacrifice.length&&M.canConfigure(o,'sacrifice')&&R-x.lastBurial>=2&&R>=3&&!quest(s,4)){
        const eligible=x.sacrifice.filter(k=>k!==i&&r[k]===R&&!sealed(a,k)&&!blocked[k]);
        if(eligible.length){v.victim=eligible[0];v.confirm=true;}
      }
      return action('rise',i,v,false);
    }
    function world(){
      const a0=x.world;
      if(j<13)return null;
      if(ready(o,'repeat')&&x.h.world>t&&(a.rebuildAll||a.approve.includes(t))){
        const op=['create','multi','high','box'][t];
        if(op&&(op!=='high'||W.Meta.HighMultiverse.unlocked(s))){
          const q=action(op,0);
          if(q)return q;
        }
      }
      if(t===0)return null;
      if(ready(o,'world')){
        for(const id of a.worldBooks)if(!a0.books.includes(id)&&r[id]>=20&&M.reached(s,0,C.world[id].need)){
          const q=action('world',id,{},r[id]>=36||sealed(a,id));if(q)return q;
        }
        const revisit=a.worldAll&&!a.rewrite.length?a.worldBooks:a.rewrite;
        if(t>1&&M.canConfigure(o,'rewrite'))for(const id of revisit)if(a0.books.includes(id)&&!a0.redone.includes(id)){
          const q=action('reread',id,{},r[id]>=36||sealed(a,id));if(q)return q;
        }
      }
      if(ready(o,'front')&&!frame.changed.has('front')&&a0.books.length){
        const h=W.Meta.HighMultiverse.amount(s),goal=a.frontGoal&&M.canConfigure(o,'frontGoal')?a.frontGoal-1:Math.min(2,t-1);
        const mirror=M.rewriteActive(x,4),retain=M.pageRetention(x);
        const page=id=>M.openPage({...a0,front:id},i,retain,h,false,mirror)[goal];
        let id=a0.front,rate=page(id);
        for(const candidate of a0.books){
          const next=page(candidate);
          if(next>rate){id=candidate;rate=next;}
        }
        if(id!==a0.front)return action('front',id);
      }
      if(ready(o,'veil')&&!frame.changed.has('veil')&&a0.veilUntil<=x.elapsed){
        const id=a.veils.find(j=>M.veilAllowed(a0,y,j));
        if(id!=null&&id!==a0.veil)return action('veil',id);
      }
      if(t!==4)return null;
      if(ready(o,'autoMark')&&a0.mark!==a.mark&&!frame.changed.has('mark'))return action('mark',a.mark);
      if(ready(o,'write')){
        const least=Math.min(...a0.layers),gap=ready(o,'writeGap')?a.writeGap:0;
        const ids=a.writeOrder.length?a.writeOrder.slice():own.slice().sort((a,b)=>a0.layers[a]-a0.layers[b]||a-b);
        for(const id of ids){
          if(a.pinned.includes(id)||gap&&a0.layers[id]>=least+gap)continue;
          if(a.writeStop&&a0.layers[id]>=a.writeStop||r[id]<38+a0.layers[id])continue;
          const q=action('write',id,{layer:a0.layers[id]+1});if(q)return q;
        }
      }
      return null;
    }
    const ops=n===3?[research,ritual,entryNext,fold,common,world,follow,lead]:
      n===4?[follow,lead,ritual,entryNext,fold,research,common,world]:
      n===5?[ritual,entryNext,fold,follow,common,research,lead,world]:
      n===7?[world,ritual,fold,entryNext,research,follow,common,lead]:
      n===8?[world,follow,lead,ritual,fold,entryNext,common,research]:
      [ritual,entryNext,fold,common,research,world,follow,lead];
    const cfg=roles();
    if(cfg)return cfg;
    for(const op of ops){const q=op();if(q)return q;}
    return {stop:note||{error:'暂无可执行的自动化操作。'},locks};
  }
  function frameFor(o){return {live:o.live,bookmarks:o.items[17],changed:new Set(),failed:new Set()};}
  function nextAuto(s,view){
    if(!M.enabled(s)||!M.canDelegate(s,get(s)))return null;
    const o=view?.s===s?view:M.context(s);
    return schedule(o,frameFor(o));
  }
  function automate(s,onRankReturn){
    const x=get(s);
    if(!x?.auto.enabled||!M.enabled(s)||!M.canDelegate(s,x))return 0;
    let o=M.context(s);
    const frame=frameFor(o),limit=budget(o);
    let used=0;
    while(used<limit){
      o.live=frame.live;o.bookmarks=frame.bookmarks;
      const p=schedule(o,frame);
      if(p.stop)break;
      const {kind,id,v}=p;
      if(p.config){
        if(!M.configure(o,kind,id,v))break;
        if(kind==='subs')x.altUsed=true;
        M.check(s);
      }else if(!M.transact(o,kind,id,v,p.q))break;
      if(kind==='rise'&&x.stock[id]!=='0')onRankReturn?.(id,x.stock[id]);
      frame.changed.add(kind);
      if(!['front','mark','veil','collate'].includes(kind))frame.failed.clear();
      used++;o=M.context(s);
    }
    if(used)W.Core.Effects.invalidate();
    return used;
  }
  Object.assign(M,{budget,waitLimit,mode,riteOrder,foundation,nextAuto,automate});
}(window.WIS));
