(function defineAdventurerModel(W){
  'use strict';
  const C=W.Cultivation.AdventurerConfig,B=W.Core.BigNum,N=W.Cultivation.AdventurerLevels;
  const get=s=>s?.cultivation?.systems?.adventurer;
  const active=s=>!!get(s)&&W.Core.Registries.isCultivationActive(s,'adventurer');
  const inHeart=s=>!!get(s)?.heartRun;
  const stage=s=>active(s)&&!inHeart(s)?get(s).god:0;
  const has=(s,i)=>W.Meta.Achievements.has(s,'adv'+i);
  const trial=(s,i)=>(s.activeChallenge??s.meta?.challenges?.activeChallenge)==='advQuest'+i;
  // Both tables are ascending and start at the minimum value. Keep older WebViews supported.
  function threshold(rows,column,value){
    let i=rows.length-1;
    while(i>0&&value<rows[i][column])i--;
    return i;
  }
  const rank=x=>threshold(C.evolution,1,x.growth);
  const kinds=x=>x.items.filter(Boolean).length;
  const hist=N.highest;
  const autoGrowth=(s,x=get(s))=>hist(x)>=C.selfEvolution.level&&!trial(s,4);
  function rebirthStatus(s,x=get(s)){
    const visible=!!x&&!x.god&&!x.heartRun&&hist(x)>=16&&!autoGrowth(s,x);
    // Only a recorded milestone can stand in for unclaimed growth on the first rebirth.
    const settledFirst=visible&&x.rebirths===0&&x.pending===0&&x.high===x.start&&x.claimed.includes(x.start);
    const allowed=visible&&x.level>=16&&(settledFirst||(x.high>x.start&&x.pending>0));
    return {visible,allowed,settledFirst};
  }
  const omniRace=s=>has(s,23)&&!inHeart(s)&&!trial(s,1);
  const smartUnlocked=(s,x=get(s))=>x.rebirths>0||has(s,13)||autoGrowth(s,x);
  const careerUnlocked=x=>hist(x)>=C.jobs[0][1];
  const maxLevel=N.cap;
  const count=x=>x.wins.length;
  const heartGrowth=level=>Math.min(.3,.1*Math.log10(1+level/100));
  const heartMana=level=>Math.sqrt(1+level/100);
  const resetOnRaceChange=(s,x)=>!has(s,5)&&!autoGrowth(s,x);
  const fruitRules=(s,o)=>({
    size:o.is(5,6)&&!trial(s,7)?70000:100000,
    yield:get(s).special.includes(6)&&!trial(s,7)?2:1
  });
  const divineBonus=x=>x.god?Math.min(3,Math.log10(1+Number(x.total)/100000)):0;
  const F=l=>Math.floor((N.wide(l)?8000:Math.min(l,8000))**2/16);
  // Invert the accumulated level cost exactly at the integer boundary.
  const heartTime=l=>(l-1)/10+(l-1)*(l-2)/20000;
  function heartLevel(t){
    let n=Math.floor(1+40000*t/(1999+Math.sqrt(1999**2+80000*t)));
    if(heartTime(n)>t)n--;if(heartTime(n+1)<=t)n++;
    return Math.max(1,n);
  }
  const currentLevel=x=>x?.heartRun?heartLevel(x.heartRun.seconds):x?.level||0;
  const unlockProgress=x=>x.heartRun?currentLevel(x):hist(x);
  // Separate actual receipts from the progression counters. Inherited growth,
  // refunds and balance replacements can raise a peak without new income.
  const emptyStats=()=>({
    peakGrowth:0,growth:0,peakMana:'0',mana:'0',level:1,rebirths:0,inherit:0,multi:0,
    jobs:[],ranks:Array(C.races.length).fill(-1),god:0,roles:[],release:0,world:0,wins:[],heart:0,partial:false
  });
  const maxInt=(a,b)=>N.compare(a,b)>0?a:b;
  const union=(a,b)=>[...new Set([...a,...b])];
  function recordGrowth(x,delta=0){
    for(const row of [x.stats.total,x.stats.current]){
      row.peakGrowth=maxInt(row.peakGrowth,x.balance);
      if(delta)row.growth=N.add(row.growth,delta);
    }
  }
  function recordMana(x,delta='0'){
    const D=W.Cultivation.ScienceEconomy;
    for(const row of [x.stats.total,x.stats.current]){
      if(D.cmp(x.mana,row.peakMana)>0)row.peakMana=x.mana;
      if(delta!=='0')row.mana=D.add(row.mana,delta);
    }
  }
  // Merge live progress on a private copy for display, or before the career
  // is replaced. A heart run has its own temporary level and loadout.
  function statistics(x,current){
    const row=x.stats[current?'current':'total'],ranks=row.ranks.slice();
    ranks[x.race]=Math.max(ranks[x.race],rank(x));
    if(!current){
      for(const id of x.races)ranks[id]=Math.max(ranks[id],3);
      for(const id of x.sssRaces)ranks[id]=6;
    }
    const jobs=current?x.jobs:union(x.jobs,x.learned.filter(id=>id<C.jobs.length));
    const result={...row,ranks,level:maxInt(row.level,hist(x)),jobs:union(row.jobs,jobs),
      roles:union(row.roles,godRoles(x)),wins:union(row.wins,x.wins)};
    for(const k of ['god','release','world','heart','rebirths'])result[k]=Math.max(row[k],x[k]);
    return result;
  }
  function archive(x){
    x.stats={total:statistics(x,false),current:statistics(x,true)};
  }
  // Older resets kept some evidence outside the live career. These bounds
  // are display records only. Never rebuild reward IDs or spendable balances.
  function recoverLifetime(s,x){
    const row=x.stats.total;
    const achieved=i=>s?.meta?.achievements?.['adv'+i]===true;
    const divine=x.learned.filter(id=>id>=80&&id<90);
    const stage=achieved(21)||achieved(22)?4:divine.some(id=>id>=86)?3:
      divine.length?2:achieved(19)||achieved(20)?1:0;
    row.god=Math.max(row.god,stage);
    const level=row.god||achieved(23)?8000:achieved(9)?1500:achieved(8)||achieved(24)?1000:
      achieved(6)||achieved(15)?501:achieved(2)||achieved(14)?100:achieved(1)?51:1;
    row.level=maxInt(row.level,level);
    row.multi=Math.max(row.multi,achieved(11)?2:achieved(3)?1:0);
    row.rebirths=Math.max(row.rebirths,x.history.length,achieved(13)?1:0);
    for(const entry of x.history){
      const match=/^[^·]+ · Lv\.(\d{1,4}) · /.exec(entry);
      if(match&&Number(match[1])<=8000)row.level=maxInt(row.level,Number(match[1]));
    }
  }
  function challengeMinimum(s,row){
    const known=row.wins.length;
    if(!row.partial)return known;
    return Math.max(known,has(s,18)?7:has(s,17)?5:has(s,16)?3:has(s,15)?2:has(s,12)?1:0);
  }
  function validateStatistics(x,domain,check){
    const D=W.Cultivation.ScienceEconomy;
    if(x.stats===undefined){
      const opening={...emptyStats(),partial:true,growth:x.growth,peakGrowth:x.balance,mana:x.total,peakMana:x.mana};
      if(domain&&!x.heartRun)opening.multi=profile(domain,x).m;
      x.stats={total:opening,current:opening};
      archive(x);recoverLifetime(domain,x);
      return;
    }
    const shape=(o,sample)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===Object.keys(sample).length&&
      Object.keys(sample).every(k=>Object.prototype.hasOwnProperty.call(o,k));
    const uint=n=>Number.isSafeInteger(n)&&n>=0;
    const money=v=>typeof v==='string'&&/^(0|[1-9]\d*)(?:\.\d*[1-9])?$/.test(v);
    check(shape(x.stats,{total:0,current:0}));
    const {total,current}=x.stats,lists={jobs:C.jobs.length,roles:C.godJobs.length,wins:C.challenges.length};
    const precise=['level','peakGrowth','growth'],counts=['rebirths','inherit','multi','god','world','release','heart'];
    for(const row of [total,current]){
      check(shape(row,emptyStats())&&typeof row.partial==='boolean');
      check(precise.every(k=>uint(row[k])||typeof row[k]==='string'&&/^[1-9]\d*$/.test(row[k])&&N.validWide(row[k])));
      check(row.level>=1&&counts.every(k=>uint(row[k]))&&row.god<=4&&row.multi<=C.jobs.length&&row.inherit<=8000);
      check(money(row.mana)&&money(row.peakMana));
      check(Array.isArray(row.ranks)&&row.ranks.length===C.races.length&&row.ranks.every(n=>n===-1||validIndex(n,C.evolution.length)));
      for(const [k,n] of Object.entries(lists))
        check(Array.isArray(row[k])&&new Set(row[k]).size===row[k].length&&row[k].every(id=>validIndex(id,n)));
    }
    check(precise.every(k=>N.compare(total[k],current[k])>=0)&&counts.every(k=>total[k]>=current[k]));
    check(D.cmp(total.mana,current.mana)>=0&&D.cmp(total.peakMana,current.peakMana)>=0);
    check(current.ranks.every((n,i)=>total.ranks[i]>=n)&&Object.keys(lists).every(k=>current[k].every(id=>total[k].includes(id))));
  }
  const fresh=()=>({
    stats:{total:emptyStats(),current:emptyStats()},
    version:2,level:1,exp:0,high:1,best:1,start:1,growth:0,balance:0,pending:0,carry:0,
    race:0,races:[],sssRaces:[],jobs:[],enabled:[],skills:[],refund:0,special:[],features:[],freePair:[],prey:[],mimic:[],marked:0,
    cap:1000,fruit:0,food:0,paid:0,claimed:[],rebirths:0,history:[],lockedRecord:'',multiLevels:0,dragon:0,freeRace:false,
    kills:Array(25).fill(0),items:Array(25).fill(0),progress:Array(25).fill(0),
    smart:false,mode:0,targets:[],orders:[],queue:[],plans:[],learned:[],autoLearn:false,autoSpecial:false,hideOwned:false,solo:0,soloBest:0,
    gates:[],wins:[],heart:0,heartRun:null,carryHeart:false,passive:false,
    god:0,role:0,secondRole:null,mana:'0',total:'0',ascend:0,godAuto:true,divine:[],after:0,black:0,goddess:true,release:0,world:0
  });
  const validIndex=(n,length)=>Number.isInteger(n)&&n>=0&&n<length;
  const validQueue=a=>Array.isArray(a)&&a.length<=90&&new Set(a).size===a.length&&a.every(v=>validIndex(v,90));
  // Paid abilities share the purchase IDs. Entry, reset and ritual actions are never replayed.
  const repeatableUnlock=i=>[0,3,4,5,6].includes(i);
  function purchased(x){
    return [...x.jobs,...x.skills.map(i=>35+i),...x.divine.filter(i=>i>=3).map(i=>77+i),
      ...x.special.filter(repeatableUnlock).map(i=>90+i)];
  }
  const owns=(x,id)=>id<35?x.jobs.includes(id):id<77?x.skills.includes(id-35):
    id<90?x.divine.includes(id-77):x.special.includes(id-90);
  // Old single-role saves keep their main role. Fill the second slot without charging.
  function godRoles(x){
    if(!x.god)return [];
    if(x.god>=3)return [0,1,2];
    if(x.god===1)return [x.role];
    return [x.role,x.secondRole??(x.role===0?1:0)];
  }
  function validate(x,domain){
    const check=b=>{if(!b)throw Error('职业者存档数据无效');};
    check(x?.version===1||x?.version===2);
    if(x.version===1){
      // Validate the retired manual-hunt settings before removing them
      // from a detached copy. Hunting is always active in the current model.
      check(typeof x.auto==='boolean'&&Number.isFinite(x.cooldown)&&x.cooldown>=0&&x.cooldown<=1);
      const {auto,cooldown,...current}=x;
      x={...current,version:2};
    }else check(x.auto===undefined&&x.cooldown===undefined);
    // Earlier saves tracked A rank only. The current SSS race is recorded on the next check.
    if(!Object.prototype.hasOwnProperty.call(x,'sssRaces'))x={...x,sssRaces:[]};
    const defaults=fresh();
    for(const k of ['learned','autoLearn','autoSpecial','hideOwned','secondRole']){
      if(!Object.prototype.hasOwnProperty.call(x,k))x={...x,[k]:defaults[k]};
    }
    for(const k of Object.keys(defaults)){
      const v=x[k],t=defaults[k];
      if(x.god===4&&['level','high','growth','balance','exp'].includes(k)&&
        (N.validWide(v)||k==='exp'&&N.validRatio(v)))continue;
      if(typeof t==='number')check(Number.isFinite(v)&&v>=0&&
        (['exp','pending','carry','food','dragon','mana','total','ascend','after','black'].includes(k)||Number.isSafeInteger(v)));
      if(typeof t==='boolean')check(typeof v==='boolean');
      if(Array.isArray(t))check(Array.isArray(v));
    }
    for(const [k,n] of Object.entries({jobs:35,enabled:35,skills:42,special:8,divine:13,features:3,races:6,sssRaces:6,mimic:6,prey:25,targets:25,freePair:35,wins:9})){
      check(new Set(x[k]).size===x[k].length&&x[k].every(i=>validIndex(i,n)));
    }
    check(x.learned.length<=92&&new Set(x.learned).size===x.learned.length&&
      x.learned.every(i=>validIndex(i,97)&&(i<77||i>=80&&i<90||repeatableUnlock(i-90))));
    check(!x.heartRun||x.god>0||domain&&has(domain,20));
    check(x.god===0||[0,1,2].every(i=>x.divine.includes(i)));
    check(x.divine.every(i=>i<3||x.god>=(i<9?2:3)));
    check(!x.divine.includes(10)||x.divine.includes(5));
    check(!x.divine.includes(7)||x.divine.includes(3)&&x.divine.includes(4));
    check(!x.divine.includes(8)||x.divine.includes(5));
    check(x.enabled.every(i=>x.jobs.includes(i))&&x.freePair.length<=2&&x.mimic.length<=2&&x.prey.length<=2);
    check(x.claimed.every(i=>[1000,1500,3000,6000].includes(i))&&new Set(x.claimed).size===x.claimed.length);
    check(x.gates.every(id=>Object.prototype.hasOwnProperty.call(C.challengeMap,id))&&new Set(x.gates).size===x.gates.length);
    check(x.level>=1&&(maxLevel(x)===null||x.level<=maxLevel(x))&&N.compare(x.level,x.high)<=0&&N.compare(x.start,x.high)<=0&&x.best>=1&&x.best<=8000);
    check(x.carry<1&&x.ascend<1&&x.soloBest<=25);
    if(x.multiStart!==undefined)check(x.god>0&&(Number.isSafeInteger(x.multiStart)||x.god===4&&N.validWide(x.multiStart))&&
      N.compare(x.multiStart,8000)>=0&&N.compare(x.multiStart,hist(x))<=0);
    const D=W.Cultivation.ScienceEconomy;
    for(const v of [x.mana,x.total])check(typeof v==='string'&&v.length<1024&&/^\d+(?:\.\d+)?$/.test(v)&&Number.isFinite(Number(v))&&D.decimal(v)===v);
    check(x.race<6&&x.god<=4&&x.role<3&&x.mode<4&&x.marked<25&&D.cmp(x.mana,x.total)<=0&&N.compare(N.add(x.balance,x.refund),x.growth)<=0);
    check(x.secondRole===null||x.god===2&&validIndex(x.secondRole,3)&&x.secondRole!==x.role);
    check(x.god||x.total==='0');
    check([1000,1500,3000,4200,5000,6000,8000].includes(x.cap)&&x.fruit+x.paid<=55);
    check(!x.god?x.high<=x.cap&&!x.divine.length:x.cap===8000&&x.growth>=2250000&&x.special.includes(7)&&x.items.slice(0,16).filter(Boolean).length>=13&&x.kills[15]>=100);
    check(x.heartRun===null||Number.isFinite(x.heartRun.seconds)&&x.heartRun.seconds>=0);
    for(const k of ['items','progress','kills'])check(x[k].length===25&&x[k].every(t=>Number.isFinite(t)&&t>=0));
    check(x.items.every((t,i)=>Number.isInteger(t)&&t<1024&&x.progress[i]<C.monsters[i][10]*2**t));
    const orders=a=>Array.isArray(a)&&a.length<=25&&a.every(v=>Array.isArray(v)&&validIndex(v[0],25)&&Number.isSafeInteger(v[1])&&v[1]>0);
    check(orders(x.orders)&&validQueue(x.queue)&&x.plans.length<=4&&x.plans.every(p=>p===null||[p.enabled,p.freePair,p.features].every((a,i)=>Array.isArray(a)&&a.length<=[35,2,3][i]&&new Set(a).size===a.length&&a.every(n=>validIndex(n,i===2?3:35)))&&validQueue(p.queue)&&orders(p.orders)&&Array.isArray(p.targets)&&p.targets.every(i=>validIndex(i,25))&&validIndex(p.mode,4)));
    check(typeof x.lockedRecord==='string'&&(!x.lockedRecord||x.history.includes(x.lockedRecord)));
    check(x.history.length<=2&&x.history.every(h=>typeof h==='string'&&h.length<300));
    // An imported plan alone never proves a purchase.
    const learned=[...new Set([...x.learned,...purchased(x)])];
    const result={...x,learned};
    validateStatistics(result,domain,check);
    return result;
  }
  // Both the settlement and the on-demand breakdown use the same source checks.
  const slotLevels=[1000,3000,6000],godSlotGains=[0,2,2,3,4];
  function slotLimit(s,x,v,detail){
    const rule=trial(s,2)?'solo':!smartUnlocked(s,x)?'locked':x.god===4&&has(s,22)?'full':'normal';
    if(detail)detail.rule=rule;
    if(!detail&&rule!=='normal')return rule==='full'?C.monsters.length:1;
    let total=0;
    function add(kind,id,met,amount=1){
      const active=met&&(rule==='normal'||(rule==='full'?kind==='achievement':kind==='base'));
      if(active)total+=amount;
      if(detail)detail.sources.push({kind,id,amount,met,active});
    }
    if(rule==='full')add('achievement',22,true,C.monsters.length);
    add('base',0,true);
    add('job',6,v.j(6));
    add('job',14,v.j(14));
    add('skill',28,v.k(28));
    add('challenge',2,v.win(2));
    const army=v.is(1)||v.j(22);
    add('army',4,army&&v.r>=4);
    add('army',5,army&&v.r>=5);
    const high=hist(x);
    for(const level of slotLevels)add('level',level,high>=level);
    for(let g=1;g<godSlotGains.length;g++)add('god',g,x.god>=g,godSlotGains[g]);
    add('divine',5,v.d(5));
    add('divine',10,v.d(10),3);
    return total;
  }
  function slotBreakdown(s,v=profile(s)){
    const detail={sources:[]};
    detail.slots=slotLimit(s,get(s),v,detail);
    return detail;
  }
  // The challenge has its own level. Never mutate or import the stored loadout.
  function effectiveState(x){
    if(!x.heartRun)return x;
    const level=currentLevel(x);
    return {...fresh(),level,high:level,best:level,wins:x.wins,heartRun:x.heartRun};
  }
  const profile=(s,x=get(s))=>loadout(s,effectiveState(x));
  function loadout(s,x){
    const r=trial(s,1)?0:rank(x),race=trial(s,1)?2:x.race;
    const omni=omniRace(s);
    const is=(a,b=0)=>!x.heartRun&&(race===a||omni&&validIndex(a,C.races.length))&&r>=b;
    const set=new Set(),tiers=Array(11).fill(0),j=i=>set.has(i),n=kinds(x);
    if(!trial(s,0))C.jobs.forEach(([t,l],i)=>{
      if(!x.enabled.includes(i)||hist(x)<l||t>1&&!tiers[t-1])return;
      if(i===10&&(trial(s,5)||!j(0)||!j(1))||i===11&&(trial(s,5)||!j(2)||!j(3))||i===34&&x.items.slice(0,16).filter(Boolean).length<14)return;
      set.add(i);tiers[t]++;
    });
    const prereq=[j(0),j(0)&&j(1),j(2),j(3),j(4),j(1),j(2)||j(7),j(6),j(5)&&j(9),j(10),j(11),j(13),j(12),j(14),j(16),j(16),
      j(20),j(21),j(23),j(27),j(31),!!tiers[10],is(2),is(2,1)&&j(1),!omni&&is(2,2)&&j(7),is(2,4)&&j(18)&&x.skills.includes(22),
      is(3),is(3,1)&&j(2),is(3,3)&&j(14),is(3,5)&&j(25),is(4,1)&&j(0),is(4,3)&&j(12),is(4,4)&&(j(16)||j(18)),
      is(0,1),is(0,3)&&j(6),is(1,4),j(16)&&j(22),is(5,2)&&j(7),true,r>=3,x.special.includes(4),true];
    const k=i=>x.skills.includes(i)&&prereq[i],d=i=>x.divine.includes(i),win=i=>x.wins.includes(i);
    const base=a=>is(a)||k(24)&&x.mimic.slice(0,is(2,6)?2:1).includes(a);
    const pair=x.freePair,careerFree=x.special.includes(5)&&pair.length===2&&pair.every(j)&&
      C.jobs[pair[0]][0]===C.jobs[pair[1]][0]&&!(j(10)&&pair.includes(0)&&pair.includes(1)||j(11)&&pair.includes(2)&&pair.includes(3));
    // Sealed jobs still qualify for achievements, without changing XP costs,
    // hunt multipliers, or the number of active god roles.
    const careerM=Math.max(0,tiers.reduce((a,b)=>a+Math.max(0,b-1),0)-Number(j(10))-Number(j(11))-Number(careerFree));
    const m=x.god?0:careerM,free=!x.god&&careerFree;
    const exemptBlade=!x.god&&k(1)&&!j(10)&&free&&pair.includes(0)&&pair.includes(1);
    const b=Number(!x.god&&k(1)&&!j(10)&&!exemptBlade&&m>0);
    const p=Math.max(.05,.2-.02*has(s,3)-.05*k(41)-.05*has(s,11)-.03*win(5));
    const L=x.level,need=x.god?N.need(L):Math.min((10*L)**((1+p)**m),10*L*4.8**b*(1+1.25*p)**(m-b));
    const featureSlots=x.special.includes(0)&&!trial(s,8)?1+Number(is(0,3))+Number(j(25)):0;
    const feats=x.features.slice(0,featureSlots);
    const roles=godRoles(x),bless=C.godScale(x.god),war=roles.includes(0),magic=roles.includes(1),harvest=roles.includes(2);
    const gm=(1+heartGrowth(x.heart)+.1*k(38)+.15*k(39)+.25*win(4)+.1*has(s,12)+.1*has(s,2))*(harvest?bless.rate:1);
    const prey=k(22)?x.prey.slice(0,is(2,4)?2:1):[];
    const perItem=i=>i===0&&win(1)?.05:C.monsters[i][11];
    const relic=(i,f=perItem(i))=>1+(x.items[i]+(prey.includes(i)&&x.items[i]?3:0))*f*(prey.includes(i)&&k(23)?is(2,5)?1.4:1.2:1);
    const jobExp=[tiers[5]&&!j(16)?1.18:1,j(16)&&j(17)?1.08:1,m>=2?1.15:1];
    const v={j,k,is,d,base,free,omni,r,n,roles,bless,war,magic,harvest,slots:0,gm,prey,relic,perItem,need,m,careerM,p,b,exemptBlade,win,feats,featureSlots,tiers,prereq,jobExp};
    if(!x.heartRun)v.slots=slotLimit(s,x,v);
    return v;
  }
  // Both the earlier corridor and the innate skill supply the same continuous income.
  function growthRate(s,x,o=view(s,x),seconds=1){
    if(x.heartRun||trial(s,4))return 0;
    const base=x.passive||autoGrowth(s,x)?F(x.level)*o.gm/36000:0;
    const ordinary=base+(x.god>=3?5*o.kills*(o.harvest?o.bless.rate:1):0);
    // The earth dragon scale only affects the corridor and harvest.
    if(!o.goddessGrowth)return ordinary*seconds*o.relic(18);
    return N.scaleRate(N.sumRates(ordinary*o.relic(18),o.goddessGrowth),seconds);
  }
  const factor=(ok,n)=>ok?n:1;
  // Ratios beyond Number's range stay in BigNum through the first log.
  const ratioOf=(amount,need)=>typeof amount==='number'?amount/need:B.div(amount,need);
  const below=(r,n)=>typeof r==='number'?r<n:B.lt(r,n);
  const logRatio=r=>typeof r==='number'?Math.log10(r):B.toNumber(B.log10(r),Infinity);
  function excess(r,log=logRatio(r)){
    if(log<=4)return 0;
    if(Number.isFinite(log))return Math.log10(log/4);
    // Even the first logarithm can overflow, for example at ee400.
    const value=B.toNumber(B.log10(B.div(B.log10(r),4)),NaN);
    if(!Number.isFinite(value))throw new RangeError('有效击败量超出可结算范围');
    return value;
  }
  function K(r){
    if(below(r,1))return Math.sqrt(typeof r==='number'?r:B.toNumber(r));
    const log=logRatio(r);
    return 3-8/(4+log)+.25*excess(r,log);
  }
  function values(s,x,o){
    const {j,k,is,d,base,n,win,relic:t,feats,m,b,tiers,r,bless,war,magic,harvest}=o;
    const L=x.level,wide=N.wide(L),l=wide?8000:Math.min(8000,L),back=N.compare(L,hist(x))<0,g=x.god,co=count(x);
    const idx=threshold(C.levels,0,l),[a,v]=C.levels[idx],[z,w]=C.levels[idx+1]||[8001,v];
    const raw=Math.max(10*l,v*(w/v)**((l-a)/(z-a))/(1200*Math.max(1,l/140)**1.9));
    const q=1+.045*Math.max(0,l-1000)/7000;
    const budget=.01*(!!tiers[5]+!!tiers[10]+(r>=5)+(r>=6))+.0025*((co>=4)+(co>=7));
    const X=raw**(Math.min(q,1+budget)/q);
    const hero=k(14)?1+n*(is(0,6)?.024:.02):1;
    const U=W.Meta.UniverseCoefficients,H=W.Meta.HighMultiverse;
    // Keep the legacy projection for production. Hunts use the full balances.
    const hunt={P:s.power,U:0,V:0,H:0,B:0};
    if(g){
      hunt.U=U.amount(s,'universeCoefficient');
      hunt.V=U.amount(s,'multiverseCoefficient');
      hunt.B=U.amount(s,'infiniteBoxCoefficient');
      hunt.H=H.amount(s);
    }
    const stock={};
    for(const key of Object.keys(hunt)){
      const amount=B.toNumber(hunt[key],Infinity);
      stock[key]=Math.min(1e300,amount);
      if(Number.isFinite(amount))hunt[key]=amount;
    }
    // Factor the uncapped level multiplier out of both local yields before
    // projection. The equipment and job factors still fit the original range.
    const levelFactor=wide?B.add(1,B.mul(B.div(B.sub(N.project(L),8000),1000),t(23))):1;
    const growthLog=N.wide(x.growth)?B.toNumber(B.log10(B.add(1,N.project(x.growth)))):Math.log10(1+x.growth);
    const common=(1+growthLog)*factor(win(0),1.25)*hero*factor(j(17),1.3)*factor(j(33),1.35)*factor(j(34),n>=16?2:1.4)*
      factor(k(20),1+.02*x.items.slice(0,17).filter(Boolean).length)*factor(k(3),is(0,6)?1.18:1.15)*factor(is(4,2),1.2)*
      t(6)*t(7)*t(9)*t(12)*t(15)*t(16)*
      factor(g,10*(wide?1:1+Math.max(0,L-8000)/1000*t(23))*(1+Math.log10(1+stock.B))*(1+.2*x.release));
    const J=common*(1+(has(s,5)?.05*x.sssRaces.length:0))*factor(base(0),1.2)*factor(base(5),1.3)*factor(is(4,5),3)*factor(j(3),1.8)*factor(j(15),2)*
      factor(j(21),2.5)*factor(j(30),3)*factor(k(17),1.5**Math.floor(n/10))*factor(magic,bless.production);
    const physical=common*factor(j(0),1.65)*factor(j(4),1.5)*factor(j(8),1.4)*factor(j(10),1.4)*factor(j(12),1.5)*
      factor(j(16),1.6)*factor(j(20),1.5)*factor(j(23),1.6)*factor(j(26),1.5)*factor(j(29),1.5)*factor(j(32),1.6)*
      factor(k(9),1.3)*factor(k(15),1+.1*co)*factor(k(36),1.5)*factor(is(1,3),1.3)*factor(base(4),1.2)*
      factor(is(4,3),1.4)*factor(is(4,4)&&s.activeChallenge,2)*factor(is(4,6),3)*t(4)*t(10);
    // Use local coefficients only, before global effects or simultaneous paths.
    const magicShare=.10*j(21)+.10*j(24)+.20*j(33);
    const P=Math.max(physical,10*J*magicShare)*factor(war,bless.production)*factor(win(6),1.5);
    const linkCap=g===4?6+.4*Math.min(10,x.release):6;
    const link=value=>Math.min(linkCap,wide?B.toNumber(B.log10(B.add(1,B.mul(value,levelFactor)))):Math.log10(1+value));
    const pc=link(P),jc=link(J);
    const amp=win(8)?1.25:1,up=(i,f)=>d(i)?1+amp*f:1;
    const speed=t(2)*t(11)*factor(j(7),1.15)*factor(k(4),1.2)*factor(k(13),1.2)*factor(j(22),1.5)*factor(has(s,10),1.15)*factor(k(18),1.15)*
      factor(back&&j(26),1.25)*factor(g,(1+.05*pc)*t(22)*up(2,.5)*factor(harvest,bless.rate));
    const gain=factor(harvest,bless.divine)*(1+x.heart/100)*factor(win(0)&&L<100,1.5)*t(0)*t(5)*t(13)*hero*factor(j(1),1.13)*factor(j(3),1.08)*
      factor(j(7),1.18)*factor(j(9),1.1)*factor(j(15),1.15)*factor(j(24),1.08*1.15)*factor(j(25),1.12)*factor(j(34),1.15)*
      o.jobExp[0]*o.jobExp[1]*factor(k(4),1.06)*factor(b,4)*factor(o.exemptBlade,1.12)*o.jobExp[2]*
      factor(feats.includes(1),1.1)*factor(is(0,2),1.08)*factor(is(0,3),1.12)*factor(base(1),1.03)*factor(is(1,4),1.15)*
      factor(is(2,2),1+.02*Math.floor(n/2))*factor(is(3,2),1.12)*factor(is(4,2),1.06)*factor(is(5,2),1.05*1.06**2)*
      (1+.04*is(3,5)+.08*k(19))*factor(back,25*t(3)*factor(is(0,2),1.5)*factor(is(1,2),1.3)*factor(j(13),2));
    const catalog=factor(has(s,0),1.25)*(has(s,4)?1+.02*Math.min(n,25):1);
    const drop=catalog*t(1)*t(8)*t(14)*factor(j(2),1.35)*factor(j(7),1.5)*factor(j(11),1.25)*factor(j(18),2)*
      factor(j(28),2)*factor(k(7),1.5)*factor(k(34),1.15)*factor(k(35),1+.06*Math.floor(n/5))*factor(is(1,1),1.1)*
      factor(is(1,6),2)*factor(is(3,2),1.5)*factor(is(5,3),1.3)*factor(m&&win(5),1.5)*factor(feats.includes(2),1.25*factor(k(33),1.15))*
      factor(x.mode===1&&k(10),1+.03*n)*factor(d(9),1.5)*up(3,.5)*up(4,d(7)?.6:.35)*factor(harvest,bless.divine);
    const gainBase=factor(back,25*factor(k(11)&&x.rebirths>0&&L<x.best,2));
    const joules=10*X*J*gainBase,power=X*P*gainBase*factor(trial(s,6),.5);
    return {X,stock,hunt,speed,drop,catalog,gain,pc,jc,linkCap,up,
      joules:wide?B.mul(joules,levelFactor):joules,power:wide?B.mul(power,levelFactor):power};
  }
  function view(s,x=get(s)){
    x=effectiveState(x);
    const o=loadout(s,x),v=values(s,x,o);
    const {j,k,is,d,base,win,prey,feats,relic:t}=o,{hunt,pc,jc,up}=v;
    const H=W.Meta.HighMultiverse,g=x.god,L=x.level,high=g>=3&&H.unlocked(s),D=g?2**(g-1):0;
    const open=g===4?25:high?24:g>=2?21:g?19:0,rows=[];
    const farming=L<8000&&N.full(x)||x.mode===2;
    const mod=factor(feats.includes(0),.8)*factor(k(2),.7)*factor(is(4,1),.8);
    const width=factor(win(3),1.2)*factor(j(5),1.25)*factor(j(27),1.4)*factor(is(3,1),1.2)*
      factor(is(3,6),1.5)*factor(is(5,1),1.1)*factor(k(29),1+.15*feats.length);
    const dest=C.goddessRelics;
    const huntPower=g?1+.03*excess(ratioOf(hunt.P,1e100)):1;
    for(const [i,[name,lv,key,req,full,w,e,div,item,,cost]] of C.monsters.entries()){
      if(x.heartRun)break;
      if(i<17?hist(x)<lv||i===16&&below(hunt.P,1e100)&&!x.items[i]&&!x.kills[i]:i>=open)continue;
      const ratio=ratioOf(hunt[key],req*mod),r=k(0)&&below(ratio,1)?Math.min(1,2*ratio):ratio;
      const half=(trial(s,3)&&i===2?100:w)*width;
      // Past the safe range every monster's Gaussian XP retention is already zero.
      const gap=N.wide(L)?0:Math.max(0,(L-full)/half-(is(5,4)?.5:0));
      const retention=N.wide(L)?0:2**(-gap*gap*factor(k(8),.5)*factor(is(3,4),.5));
      rows.push({i,name,item,req:req*mod,ratio,r,retention,e,div,unit:k(26)&&below(r,1)?r**.4:K(r),
        powerFactor:key==='P'?1:huntPower,cost:cost*2**x.items[i]});
    }
    const goddess=g===4&&has(s,22)&&x.goddess&&!x.heartRun;
    const borrowed=goddess?Math.max(0,...rows.filter(y=>dest.includes(y.i)&&x.items[y.i]).map(y=>y.unit)):-1;
    const smart=smartUnlocked(s,x)&&x.smart&&!trial(s,2);
    const tracking=smart&&x.orders.length>0&&has(s,6);
    for(const row of rows){
      const {i,ratio,retention:a,e,div,unit,cost}=row;
      const best=Math.max(borrowed,unit),eff=borrowed>=0&&unit>0?best+.1*Math.max(0,3-best):unit;
      const met=!below(ratio,1);
      const q=eff*v.speed*row.powerFactor*factor(!met&&base(3),1.1)*factor(met&&k(5),1.12)*factor(met&&k(9),1.1)*
        factor(is(2,3)&&x.items[i],1.1)*factor(k(31)&&!below(ratio,10),1.2)*factor(k(27)&&a<1,1.25)*
        factor(k(12)&&[15,18,20,21,22,23].includes(i),1.5)*factor(k(36)&&[7,14,15].includes(i),1.2);
      row.trackedFirst=tracking&&!x.items[i]&&x.orders.some(([id,num])=>id===i&&num>0);
      row.firstMultiplier=factor(row.trackedFirst,1.5);
      const progress=q*v.drop*row.firstMultiplier*factor(j(31)&&i<17,1.5)*factor(k(6)&&i===x.marked,1.6)*factor(k(30)&&met,1.4)*
        factor(j(19),Math.min(3,1+.1*(Math.max(...x.items)-x.items[i])))*factor(i===0&&base(2),2)*factor(is(2,1),prey.includes(i)?2:!k(22)&&i===0?1.5:1)*
        factor(k(37),x.items[i]<5?2:1.2)*factor(is(3,3)&&a<1,1.5);
      row.efficiency=eff;row.q=q;row.progress=progress;row.divinity=q*div;
      row.exp=trial(s,3)&&L>=16&&i!==2||trial(s,5)&&L>=51&&!o.m?0:q*e*a*v.gain;
      row.food=!x.special.includes(4)||x.cap===8000?0:q*e*(trial(s,7)?(L===x.cap?1-a:0):
        (1-a+(win(7)&&L<x.cap?.1*a:0)+(is(5,5)&&farming?.2:0))*factor(k(40),2));
      row.score=farming?row.food:x.mode===1?progress/(cost-x.progress[i]):x.mode===3?row.divinity:row.exp;
    }
    let selected=[];
    const pick=i=>{const row=rows.find(a=>a.i===i);if(row&&!selected.includes(row)&&selected.length<o.slots)selected.push(row);};
    x.targets.forEach(pick);
    if(smart){
      for(const [i,num] of x.orders)if(x.items[i]<num)pick(i);
      if(L>=7500&&x.kills[15]<100)pick(15);
      if(g)for(const r of rows.filter(y=>y.i>=17).reverse())pick(r.i);
      const sorted=rows.slice().sort((a,b)=>b.score-a.score||b.i-a.i);
      if(sorted.length)pick(sorted[0].i);
      for(const r of sorted)if(!x.items[r.i])pick(r.i);
      sorted.forEach(a=>pick(a.i));
    }
    if(!selected.length)pick(0);
    const sum=fn=>selected.reduce((a,b)=>a+fn(b),0);
    // Shared production gets the best complete combination on one target per resource.
    let bestJ=1,bestPower=1;
    for(const y of selected){
      const full=y.retention===1,elf=factor(is(5,6)&&full,1.5);
      bestJ=Math.max(bestJ,elf);
      bestPower=Math.max(bestPower,elf*factor(k(32)&&below(y.ratio,.01),4)*factor(k(16)&&full,2));
    }
    if(N.wide(L)){v.joules=B.mul(v.joules,bestJ);v.power=B.mul(v.power,bestPower);}
    else {v.joules*=bestJ;v.power*=bestPower;}
    // Off-target predation uses base progress, not the active hunt's drop bonuses.
    const passiveProgress=k(25)?.05*Math.max(0,...selected.map(y=>y.q))*v.catalog:0;
    const flow=sum(y=>y.divinity);
    const growthLog=N.wide(x.growth)?B.toNumber(B.log10(B.add(1,B.div(N.project(x.growth),1e6)))):Math.log10(1+x.growth/1e6);
    const natural=D*(1+.25*growthLog+.05*count(x));
    const manaBoost=heartMana(x.heart)*(1+.1*jc)*t(17)*up(0,.5)*factor(d(12),2)*factor(o.magic,o.bless.divine);
    const divineAuto=D/5*(1+Math.sqrt(x.total/1000))*t(20)*factor(o.magic,o.bless.rate);
    const {goddessLevel,goddessGrowth:reward}=goddess?N.goddessRates(L,o.gm):{goddessLevel:0,goddessGrowth:0};
    const goddessGrowth=trial(s,4)?0:reward;
    const auto=N.sumRates(divineAuto,goddessLevel);
    return {...o,...v,rows,selected,smart,auto,divineAuto,goddessLevel,goddessGrowth,goddessFloor:borrowed,
      passiveProgress,mana:(natural+flow)*manaBoost,manaBoost,high,
      exp:sum(y=>y.exp),food:sum(y=>y.food),kills:sum(y=>y.q),mw:(1+.10*Math.min(pc,jc))*(1+.15*divineBonus(x))};
  }
  const big=(s,tree)=>{
    if(!active(s))return 1;
    const x=get(s),challenge=1+.03*count(x);
    if(x.heartRun)return tree?1:challenge;
    const skill=profile(s).k(21);
    return tree?factor(skill,1.15)*(1+.1*divineBonus(x))*(1+.02*Math.min(3,Math.floor(kinds(x)/5))):factor(skill,1.25)*challenge;
  };
  W.Cultivation.AdventurerModel=Object.freeze({active,stage,inHeart,currentLevel,unlockProgress,heartLevel,heartTime,get,fresh,recordGrowth,recordMana,statistics,challengeMinimum,archive,godRoles,heartGrowth,heartMana,fruitRules,purchased,owns,repeatableUnlock,resetOnRaceChange,divineBonus,validate,has,trial,hist,autoGrowth,rebirthStatus,omniRace,growthRate,smartUnlocked,careerUnlocked,rank,kinds,count,F,K,profile,view,slotBreakdown,maxLevel,atLevelCap:N.full,experience:N.experience,validIndex,big});
}(window.WIS));
