(function defineMysticSave(W){
  'use strict';
  const M=W.Cultivation.Mystic,C=W.Cultivation.MysticConfig,D=W.Cultivation.ScienceEconomy;
  const {idx,unique,entry,pair}=M;
  const record=v=>v&&typeof v==='object'&&!Array.isArray(v);
  const optional=n=>n===-1||idx(n);
  const uint=n=>Number.isSafeInteger(n)&&n>=0;
  const flag=v=>typeof v==='boolean',amount=v=>D.money(v),order=v=>D.grade(v);
  // D.exact uses blocks of 256 digits. Avoid constructing an unbounded
  // BigInt from a forged two-digit save field before Amount can validate it.
  const maxDigits=4096*256;
  const rank=n=>uint(n)&&n*Math.log10(4)<maxDigits;
  const piece=n=>uint(n)&&n<maxDigits;
  const methods=new Set(['bury','fuse','return','mirror','tribute','edict1','edict2','split','gate','earlyGate','follow','crest','subs']);
  const vector=(v,valid,n=8)=>Array.isArray(v)&&v.length===n&&v.every(t=>valid(t));
  const sameKeys=(v,sample)=>record(v)&&Object.keys(sample).length===Object.keys(v).length&&
    Object.keys(sample).every(k=>Object.prototype.hasOwnProperty.call(v,k));
  const check=(value,where)=>{if(!value)throw Error('神秘学存档数据无效 · '+where);};
  function validAuto(a){
    // Validate retired switches before discarding them on the private load copy.
    if(!record(a))return false;
    const {reserve,strict,dualBooks,autoBless,bless,...settings}=a;
    if('reserve' in a&&!flag(reserve)||'strict' in a&&!flag(strict)||
      'dualBooks' in a&&!flag(dualBooks)||'autoBless' in a&&!flag(autoBless)||
      'bless' in a&&!idx(bless,3))return false;
    return sameKeys({...M.extraSettings,...settings},M.newAuto())&&Object.entries(settings).every(([k,v])=>
      k==='otherRoles'?v===null||Array.isArray(v)&&v.length===2&&flag(v[0])&&unique(v[1]):M.validSetting(k,v));
  }
  function migrateAuto(a,x){
    // A strict book order never authorised an ordinary full-price purchase.
    const retired=a.autoBless||a.strict&&a.ritual;
    if(a.strict)a.ritual=false;
    // Do not schedule empty frames if the retired job was the only one.
    // Preserve choices that can become available again in another run.
    if(x&&retired&&a.enabled&&!a.swapAt&&!a.otherRoles?.[0]&&
      !M.taskDefinitions.some(([key])=>M.taskOn(x,key)))a.enabled=false;
    // The old default book could be present without a player choice.
    if('bless' in a&&a.ritualChoice===undefined)a.ritualChoice=0;
    delete a.reserve;delete a.strict;delete a.dualBooks;delete a.autoBless;delete a.bless;
  }
  function shape(x,defaults,label,wallet=false){
    if(wallet&&x&&Object.prototype.hasOwnProperty.call(x,'incomePool'))defaults={...defaults,incomePool:{}};
    check(sameKeys(x,defaults),label);
    for(const [k,v] of Object.entries(defaults)){
      const t=x[k];
      if(typeof v==='boolean')check(flag(t),label+'.'+k);
      if(typeof v==='number')check(Number.isFinite(t),label+'.'+k);
      if(typeof v==='string')check(amount(t),label+'.'+k);
      if(Array.isArray(v))check(Array.isArray(t),label+'.'+k);
    }
  }
  function validWorld(a,trial=false){
    check(entry(a.stage,trial?1:0,trial?3:4)&&order(a.order)&&unique(a.books)&&unique(a.redone)&&
      a.redone.every(j=>a.books.includes(j))&&(a.front===-1||a.books.includes(a.front))&&
      entry(a.orderClock,0,29999)&&amount(a.echo)&&vector(a.layers,uint),'宇宙');
    check((a.stage<3?a.order===String(a.stage):BigInt(a.order)>=3n)&&
      (a.stage>=2||!a.redone.length)&&(a.stage<2||a.books.length>=4)&&
      (a.stage<3||a.redone.includes(0))&&(a.stage<4||a.redone.length===8&&BigInt(a.order)>=99n),'世界卷');
    if(trial)return;
    check(a.layers.every(rank)&&a.bought.length<=(BigInt(a.order)>2n?BigInt(a.order)-2n:0n),'世界记录');
    check(entry(a.veil,-1,2)&&uint(a.veilUntil)&&idx(a.mark,3)&&uint(a.boxAt)&&
      vector(a.private,amount)&&vector(a.allocation,n=>entry(n,0,100))&&entry(a.initialHigh,0,600000),'题记');
    check(a.stage===4||(!a.layers.some(Boolean)&&!a.allocation.some(Boolean)&&!a.private.some(x=>x!=='0')&&a.naturalN==='0'&&a.naturalZ==='0'),'续写');
    check(a.bought.every(v=>order(v)&&BigInt(v)>=3n&&BigInt(v)<=BigInt(a.order))&&new Set(a.bought).size===a.bought.length,'购阶');
  }
  function validateStats(x){
    check(record(x.stats),'统计');
    const {total,current}=x.stats;
    check(sameKeys(x.stats,{total,current}),'统计');
    for(const row of [total,current]){
      check(sameKeys(row,M.emptyStats())&&flag(row.partial),'统计范围');
      for(const key of ['peak','gained','privatePeak','privateGained'])
        check(vector(row[key],amount),'统计金额');
    }
    for(const key of ['peak','gained','privatePeak','privateGained'])
      check(current[key].every((v,id)=>D.cmp(total[key][id],v)>=0),'统计累计');
  }
  function validate(x){
    const defaults=M.fresh();
    check(x?.version===1,'版本');
    // Optional diary entries did not exist in the earliest format-85 files.
    // Do not infer a simultaneous use from eight independently opened rites.
    if(x.h?.chorus!==undefined){
      check(x.h.chorus===true&&x.h.opened?.length===8&&M.seats(x)===8,'同坛题记');
      defaults.h.chorus=false;
    }
    if(x.chorusMs!==undefined){
      check(x.h?.chorus===true&&x.opened?.length===8&&entry(x.chorusMs,0,x.elapsed),'首次同坛');
      defaults.chorusMs=0;
    }
    if(Object.prototype.hasOwnProperty.call(x,'secondary')){
      check(optional(x.secondary),'旧仪式记录');
      defaults.secondary=-1;
    }
    const legacyStats=x.stats===undefined;
    if(legacyStats)x.stats=defaults.stats;
    // Older readers require the boolean. Normalize it only on the private
    // load copy, after checking its type. Challenge status gates the bonus.
    if(!Object.prototype.hasOwnProperty.call(x,'boost'))x.boost=true;
    shape(x,defaults,'主线',true);shape(x.h,defaults.h,'图鉴');shape(x.world,defaults.world,'世界',true);
    x.boost=true;
    const h=x.h;
    for(const k of ['elapsed','lastBurial','burials','proclaimed','moves','light','unity','readMs','reading','carry','ticket','lastAction'])
      check(uint(x[k]),k);
    for(const k of ['heat','offer','pending','bones'])check(x[k]>=0,k);
    for(const k of ['reads','rank','entered','ritual','best','world','order'])check(uint(h[k]),'图鉴.'+k);
    check(optional(x.birth)&&optional(x.pin)&&optional(x.mirror)&&optional(x.track)&&
      optional(x.guest)&&optional(x.truth)&&x.ritual>=0&&idx(x.ritual,14)&&idx(x.bless,3)&&idx(x.edict,3)&&
      entry(x.focus,-1,115)&&entry(x.guide,-1,115)&&
      entry(x.firstRing,-1,x.elapsed)&&entry(x.firstGoogol,-1,x.elapsed),'主线数值');
    check(unique(h.journey,22)&&unique(x.books,116)&&unique(x.paths,116)&&unique(x.collated,116)&&unique(x.queue,116)&&
      unique(h.books,116)&&unique(h.paid,116)&&unique(h.ends)&&unique(h.boxes)&&unique(h.won,6)&&unique(h.trials,4)&&
      unique(h.worldBooks)&&unique(h.redone)&&unique(h.opened)&&unique(h.readArts)&&unique(h.stories)&&unique(h.sealed,3)&&
      unique(x.wins,4)&&x.wins.every(n=>h.trials.includes(n))&&x.books.every(id=>h.books.includes(id)),'题名');
    check(h.paid.every(id=>h.books.includes(C.recipes[id].to))&&h.reads>=h.paid.length&&
      x.paths.every(n=>h.paid.includes(n)&&x.books.includes(C.recipes[n].from)&&x.books.includes(C.recipes[n].to))&&
      x.collated.every(n=>C.paths[n].length===2&&x.books.includes(n)),'实付');
    check(unique(x.priority)&&unique(x.opened)&&unique(x.tribute,8,3)&&unique(x.sacrifice)&&
      !x.tribute.includes(x.birth)&&!x.sacrifice.includes(x.birth)&&pair(x.subs)&&(x.birth===-1||!x.subs.includes(x.birth))&&
      pair(x.selected)&&vector(x.locked,flag,2)&&vector(x.preview,flag,2)&&x.folds.length<=8&&x.folds.every(v=>idx(v,2)),'配书');
    for(const k of ['r','best','peaks','starts','locks'])check(vector(x[k],uint),k);
    check(vector(x.stock,amount)&&vector(x.natural,amount)&&vector(x.items,uint,18)&&vector(x.progress,amount,18)&&
      vector(h.depth,n=>idx(n,6))&&vector(h.pages,n=>idx(n,6))&&vector(h.layers,uint)&&
      vector(x.other,order,4)&&vector(h.other,order,4),'原理与宝物');
    check(x.r.every(rank)&&x.best.every(rank)&&x.peaks.every(rank)&&x.items.every(piece)&&h.layers.every(rank)&&
      rank(h.rank)&&h.entered<=8&&h.world<=4&&h.ritual<=13,'计价范围');
    check(new Set(h.methods).size===h.methods.length&&h.methods.every(key=>methods.has(key)),'天赋');
    check(h.readArts.every(id=>h.pages[id]===5)&&h.pages.every((n,id)=>n<5||h.readArts.includes(id))&&
      x.opened.every(n=>h.opened.includes(n))&&x.world.layers.every((p,i)=>p<=h.layers[i]),'凭证');
    check(x.world.books.every(id=>h.worldBooks.includes(id)&&x.books.includes(108+id))&&
      x.world.redone.every(id=>h.redone.includes(id))&&
      (x.world.stage!==4||h.boxes.includes(x.birth)),'世界书证');
    const r=x.r,ids=M.list(x),reached=M.top(x);
    check(ids.length+x.paths.length===x.books.length&&x.books.every(n=>n<8?r[n]:x.paths.some(p=>C.recipes[p].to===n))&&
      r.every((v,j)=>v?(v<=x.best[j]&&x.books.includes(j)):x.stock[j]==='0'&&x.natural[j]==='0')&&
      (x.birth<0?!ids.length&&x.pin===-1:!!r[x.birth]&&!!r[x.pin])&&h.rank>=reached&&h.ritual>=x.ritual&&
      (x.mirror<0||x.birth===4&&x.mirror!==x.birth&&r[x.mirror]),'入秘');
    check(x.tribute.every(id=>r[id])&&(!x.tribute.length||x.birth===2)&&(!x.burials||x.birth===3)&&
      x.h.world>=x.world.stage&&(!x.world.stage||x.ritual===13&&ids.length===8&&x.folds.length===8)&&
      (!x.ritual||reached>=C.rituals[x.ritual-1].q),'真实阶');
    check(vector(x.seats,optional)&&unique(x.seats.filter(n=>n!==-1))&&
      x.seats.every((id,j)=>id===-1||j<M.seats(x)&&x.opened.includes(id)),'常仪');
    check(x.windows.length===6&&x.windows.every((w,i)=>record(w)&&entry(w.ms,0,[120000,60000,12000,6000,3000,1500][i]-1)&&
      amount(w.amount)&&amount(w.echo)),'复现');
    check(idx(x.clockRemainder,1000)&&idx(x.readRemainder,1000),'余时');
    check(entry(x.trial,-1,3)&&(!x.reading||x.reading===x.ticket&&x.trial===-1&&h.world>0)&&
      uint(x.readMs+x.unity)&&(!x.readMs||x.reading)&&x.unity<=h.best&&
      x.carry<=(x.unity<4000||x.unity>=3600000?0:x.unity>=2220000?3:1),'归一');
    if(x.proof!==null){
      const p=x.proof;
      check(record(p)&&['immortal','martial','science','adventurer','mystic'].includes(p.primary)&&
        entry(p.count,1,5)&&idx(p.limit,14)&&flag(p.expired)&&flag(p.advanced)&&(p.count>1||p.expired),'世界旁证');
    }
    validWorld(x.world);
    if(legacyStats){
      // Old light peaks are tiers. The only reliable lower bound is the
      // held balance. Never count an opening balance as new production.
      for(const row of [x.stats.total,x.stats.current]){
        row.peak=x.stock.slice();row.privatePeak=x.world.private.slice();row.partial=true;
      }
    }else validateStats(x);
    check(x.tests.length===4&&(x.trial<0||x.tests[x.trial]),'世界试验');
    x.tests.forEach((t,j)=>{
      if(t===null)return;
      shape(t,M.newTrial(j,0),'试验',true);
      check(t.index===j&&M.qualified(x,j)&&idx(t.birth)&&uint(t.ms)&&idx(t.remainder,1000)&&vector(t.stock,amount)&&
        unique(t.queue,19)&&unique(t.recorded,19)&&BigInt(t.order)<=99n&&
        (t.front===-1||M.trialPage(t,t.front)),'试验存档');
      validWorld(t,true);
    });
    check(vector(h.trialPlans,v=>v===null||record(v)&&unique(v.ids,19)&&flag(v.pageAuto)&&(v.recorded===undefined||unique(v.recorded,19)),4),'副本方案');
    check(validAuto(x.auto)&&record(x.orders)&&Object.keys(x.orders).length===x.queue.length,'自动化');
    for(const id of x.queue){
      const order=x.orders[id];
      check(Array.isArray(order)&&order.length===4&&optional(order[0])&&flag(order[1])&&flag(order[2])&&
        amount(order[3])&&D.cmp(order[3],M.maxCost(id))<=0&&!x.books.includes(C.recipes[id].to),'自动研习书单');
    }
    check(unique(x.plans.map(p=>p?.id),16)&&x.plans.every(p=>idx(p.birth)&&validAuto(p.auto)&&unique(p.ids,116)&&
      pair(p.subs)&&!p.subs.includes(p.birth)&&pair(p.selected)&&optional(p.truth)&&optional(p.guest)&&flag(p.early)&&flag(p.deep)&&flag(p.weak)&&flag(p.gate)),'书单');
    // The callers supply a private load candidate, never the original envelope.
    delete x.secondary;
    migrateAuto(x.auto,x);
    for(const p of x.plans)migrateAuto(p.auto);
    if(x.ritual===C.rituals.length)x.fuse=false;
    return x;
  }
  function validateMembership(s){
    const x=M.get(s);
    if(!x)return;
    if(M.frozen(s))check(M.active(s)&&idx(x.birth)&&!M.conflict(s),'副本冲突');
    if(x.world.stage>=3)check(W.Meta.HighMultiverse.unlocked(s)&&
      (M.active(s)?x.world.order===W.Meta.HighMultiverse.get(s).order:BigInt(x.world.order)<=BigInt(W.Meta.HighMultiverse.get(s).order)),'高阶账本');
    if(W.Core.Config.challenges[s.activeChallenge]?.system==='mystic')check(M.active(s),'挑战体系');
    if(M.quest(s,0))check(M.list(x).length<=1,'孤本');
    if(M.quest(s,2))check(x.birth<=0&&!x.books.includes(8),'未燃之火');
    if(M.quest(s,3)){x.bless=0;x.swap=false;}
    if(M.quest(s,5))check(!M.mastered(x).length,'末页空白');
    // Both callers pass a private, validated load candidate. Keep earned
    // badges and prices; never resume an early queue just by importing it.
    if(x.h.ritual<1)x.auto.enabled=false;
    else if(!M.has(s,1))s.meta.achievements.mys1=true;
  }
  Object.assign(M,{validate,validateMembership,validAuto});
}(window.WIS));
