(function defineScienceModel(W) {
  'use strict';
  const C=W.Cultivation.ScienceConfig,D=W.Cultivation.ScienceEconomy,B=W.Core.BigNum;
  const H=W.Cultivation.ScienceTier;
  const Replay=W.Cultivation.ScienceReplay;
  const RM=W.Cultivation.RealityModel;
  const {add,mul,div,pow,log10,gte}=B;
  const get=s=>s.cultivation?.systems?.science;
  const active=s=>W.Core.Registries.isCultivationActive(s,'science');
  const has=(s,i)=>s.meta.achievements['sci'+i]===true;
  function unlockedContract(s){
    for(let i=C.contractTiers.length-1;i>0;i--){
      const tier=C.contractTiers[i];
      if(has(s,tier.achievement))return tier;
    }
    return C.contractTiers[0];
  }
  // Old saves only carry the countdown and always use the original terms.
  const signedContract=x=>C.contractTiers[x.contractTier??0];
  const contractMultiplier=x=>x?.remaining?signedContract(x).multiplier:1;
  function copyContract(target,source){
    if(!target)return;
    target.remaining=source?.remaining??0;
    if(target.remaining&&source.contractTier!==undefined)target.contractTier=source.contractTier;
    else delete target.contractTier;
    if(target.remaining&&source.contractRounding)target.contractRounding=source.contractRounding;
    else delete target.contractRounding;
  }
  const won=(s,i)=>!!s.challengeCompletions[C.challenges[i].id];
  const victories=s=>C.challenges.filter((_,i)=>won(s,i)).length;
  const normal=s=>['innateDeficiency','powerless','longevity','fiveMisfortunes','completeRealm','moonless','planetSuppression','solarPower','galaxy','blackHole'].filter(k=>s.challengeCompletions[k]>0).length;
  // This record includes ordinary challenges. Replay.peak remains main-line only.
  // No retained feature has a threshold above 1e15 (a safe integer).
  const lastTier=1e15;
  const milestoneLevel=v=>Math.min(lastTier,Number(v));
  function grantMilestones(s,x,loading=false){
    const n=x.milestoneLevel=Math.max(x.milestoneLevel,milestoneLevel(x.limit));
    const grant=i=>{
      if(has(s,i))return;
      if(loading)s.meta.achievements['sci'+i]=true;
      else W.Meta.Achievements.record(s,'sci'+i);
    };
    if(n>=1)grant(0);
    if(n>=10)grant(31);
    if(n>=30)grant(32);
    if(n>=100)grant(2);
    if(n>=3e10)grant(33);
  }
  function restoreMilestones(s,x){
    // Only restore facts proven by recorded levels or achievements. Never
    // reconstruct the player's purchases, replay score or challenge wins.
    if(x.tech.P01)s.meta.achievements.sci1=true;
    if(x.tech.T2===2)s.meta.achievements.sci7=true;
    if(D.kinds(x)>=5)s.meta.achievements.sci8=true;
    const known=has(s,33)?3e10:has(s,7)?3e6:has(s,2)||has(s,3)?100:
      has(s,32)?30:has(s,1)?12:has(s,31)?10:has(s,0)||x.history.expand!==undefined?1:0;
    x.milestoneLevel=Math.max(x.milestoneLevel,known,milestoneLevel(x.rebuild.peak));
    grantMilestones(s,x,true);
    for(const run of [x.replay,x.archive])if(run)run.milestoneLevel=x.milestoneLevel;
  }
  function retained(s,x,n){
    const spec=C.retention[n];
    return !!spec&&has(s,spec[0])&&x.milestoneLevel>=n;
  }
  function blocked(s,n){
    return s.activeChallenge==='sciHeat'&&(n===2n||n===20000n||n===3000000n)||
      s.activeChallenge==='sciAnswer'&&n===1n;
  }
  // Use the configured decimal literal. Converting a projected BigNum back to Amount shifts the exact boundary.
  const surface=W.Core.Config.scales.find(v=>v.name==='地表').powerLiteral;
  function atSurface(s,x){
    if(x.surfaceReached)return true;
    if(x.replaying)return false;
    const A=W.Core.Amount;
    const reached=k=>A?.enabled()?A.compare(W.Core.Resources.readExact('core.'+k,s),surface)>=0:gte(s[k],surface);
    return reached('power')||reached('joules');
  }
  function available(s,x,n){
    if(blocked(s,n))return false;
    if(atLevel(x,n))return true;
    if(retained(s,x,n))return n!==D.retain||atSurface(s,x);
    // Challenge automation still requires its own milestones.
    return (n===5n||n===6n||n===10n)&&(!!x.replaying||!Replay.locked(s)&&Replay.active(s,x));
  }
  function expansionRetention(s,x,target){
    if(H.compact(target))return {generators:true,acc:true};
    return {generators:target>=D.keepToken||retained(s,x,D.keepToken),
      acc:target>=D.retain||available(s,x,D.retain)};
  }
  const make=v=>Array(11).fill(v);
  const devices=['acc','joules','power'];
  const modes=['均衡','工业','生物','灵能','自定义'];
  const strategies=['均衡生产','超频生产'];
  const settings=()=>({auto:{acc:true,joules:true,power:true,expand:true,wait:true,research:true,foil:false},
    deviceMode:0,hideCompleted:false,ratio:25,mode:0,priority:[],stages:[],selected:C.research.filter(r=>!/^[EU]/.test(r[0])).map(r=>r[0])});
  const resourceKeys=['token','hm','peakToken','peakHm'];
  const emptyStats=()=>({
    token:'0',hm:'0',peakToken:'0',peakHm:'0',limit:'0',tech:[],training:0,genes:0,locks:0,skill:0,seeds:0,
    replays:0,basic:0,realityWins:0,facilities:0,stage:0,order:'0',boxTime:null,partial:false
  });
  const maximum=(a,b)=>a===b||D.cmp(a,b)>=0?a:b;
  const scienceStage=x=>x.universe===3?4:x.reality?.high?3:x.universe;
  const mask=flags=>flags.reduce((n,flag,i)=>flag?n|(1<<i):n,0);
  function countEvent(x,key,n=1){
    if(!Number.isSafeInteger(x.stats.total[key]+n))throw Error('科幻统计次数超出范围');
    x.stats.total[key]+=n;x.stats.current[key]+=n;
  }
  // Merge the main career only. The independent replay and reality trial have
  // temporary equipment, research, facilities and orders of their own.
  function statistics(x,current,s){
    const row=x.stats[current?'current':'total'],r=x.reality;
    const tech=new Set(row.tech);
    if(!current)for(const id of x.learned)tech.add(id);
    for(const id of Object.keys(x.tech))tech.add(id);
    if(r)for(const id of r.owned)tech.add(id);
    const out={...row,tech:[...tech],limit:maximum(row.limit,x.limit),
      stage:Math.max(row.stage,scienceStage(x)),realityWins:row.realityWins|mask(x.wins||[])};
    if(!current)out.limit=maximum(out.limit,x.rebuild.peak);
    if(s)out.basic|=mask(C.challenges.map(c=>s.meta.challenges.challengeCompletions[c.id]>0));
    for(const key of ['locks','skill','seeds'])out[key]=Math.max(row[key],x[key]);
    if(r){
      out.facilities=Math.max(row.facilities,r.fac.reduce((a,b)=>a+b,0));
      if(r.high&&s&&active(s)&&!x.trial&&!x.replay)out.order=maximum(out.order,W.Meta.HighMultiverse.get(s).order);
    }
    for(const time of [r?.boxTime,current?null:x.history.boxBest])
      if(time!=null)out.boxTime=out.boxTime===null?time:Math.min(out.boxTime,time);
    return out;
  }
  function archiveStatistics(x,s){
    return {...x.stats,total:statistics(x,false,s),current:statistics(x,true,s)};
  }
  function migrateStatistics(x,s){
    // Older saves do not retain exact session counts. Only a positive settled
    // score proves a completed replay. A checkpoint alone proves no finish.
    for(const key of ['total','current']){
      const row=x.stats[key];
      x.stats[key]={...emptyStats(),...row,partial:true};
    }
    if(x.replaying)return;
    x.stats=archiveStatistics(x,s);
    const {total,current}=x.stats;
    total.replays=Number(x.rebuild.record!=='0');current.replays=Number(x.rebuild.best!=='0');
    total.limit=maximum(total.limit,String(x.milestoneLevel));
    if(!s)return;
    if(has(s,10))total.basic=63;
    else if(has(s,9))total.basic|=31;
    if(has(s,28))total.facilities=48;
    else if(has(s,15))total.facilities=Math.max(total.facilities,5);
    for(const [i,k] of [3,10,20,40,60,80,99].entries())
      if(has(s,19+i))total.order=maximum(total.order,String(k));
    if(has(s,26)||total.boxTime!==null)total.order=maximum(total.order,'99');
    const stage=has(s,26)||total.boxTime!==null?4:total.order!=='0'?3:has(s,18)?2:has(s,14)||x.returning?1:0;
    total.stage=Math.max(total.stage,stage);
  }
  function validateStatistics(x,s,fail){
    const {total,current}=x.stats;
    if([total,current].every(row=>Object.keys(row).length===resourceKeys.length&&resourceKeys.every(k=>k in row))){
      migrateStatistics(x,s);return;
    }
    const counts=['training','genes','replays'],bounds={locks:4,skill:5,seeds:20,stage:4,facilities:48,basic:63,realityWins:127};
    const caps=Object.keys(bounds),valid=id=>typeof id==='string'&&
      (id[0]!=='U'&&Object.prototype.hasOwnProperty.call(C.byId,id)||Object.prototype.hasOwnProperty.call(W.Cultivation.RealityConfig.byId,id));
    for(const row of [total,current]){
      if(typeof row.partial!=='boolean'||!D.grade(row.limit)||H.compact(row.limit)&&H.order(row.limit)<H.gate||
        typeof row.order!=='string'||!/^(0|[3-9]|[1-9]\d+)$/.test(row.order)||
        !counts.every(k=>Number.isSafeInteger(row[k])&&row[k]>=0)||
        !caps.every(k=>Number.isInteger(row[k])&&row[k]>=0&&row[k]<=bounds[k])||
        !Array.isArray(row.tech)||!row.tech.every(valid)||new Set(row.tech).size!==row.tech.length||
        row.boxTime!==null&&(!Number.isFinite(row.boxTime)||row.boxTime<0))fail();
    }
    if([...counts,...caps].some(k=>current[k]>total[k])||['basic','realityWins'].some(k=>(current[k]&total[k])!==current[k])||
      D.cmp(total.limit,current.limit)<0||D.cmp(total.order,current.order)<0||current.tech.some(id=>!total.tech.includes(id))||
      current.boxTime!==null&&(total.boxTime===null||total.boxTime>current.boxTime))fail();
  }
  function earned(x,key,gain,balance){
    const peak=key==='token'?'peakToken':'peakHm';
    const {total,current}=x.stats,opening=total[key],high=D.ordinary(balance);
    total[key]=D.income(opening,gain);
    current[key]=current[key]===opening?total[key]:D.income(current[key],gain);
    if(D.cmp(high,total[peak])>0)total[peak]=high;
    if(D.cmp(high,current[peak])>0)current[peak]=high;
  }
  function remember(x,id){
    if(!x.learned.includes(id))x.learned.push(id);
  }
  const known=(x,id)=>!!x.tech[id]||x.learned.includes(id);
  function fresh(){
    return {version:3,milestoneLevel:0,surfaceReached:false,rebuild:Replay.initial('0'),token:'0',reserved:'0',funds:{},limit:'0',acc:'1',joules:'1',power:'1',
      old:{acc:'1',joules:'1',power:'1'},tech:{},seeds:0,seedProgress:0,replanted:0,locks:0,skill:0,age:0,lastTrain:-61,
      stock:make(0),progress:make('0'),copies:make(0),early:[false,false,false],fed:'0',signal:'0',
      trained:false,foil:false,ignite:false,drive:0,overclock:false,focus:-1,universe:0,claimed:false,
      contractClock:2,remaining:0,elapsed:0,history:{},learned:[],stats:{total:emptyStats(),current:emptyStats()},prefs:settings()};
  }
  function validate(x,s,nested=false){
    const fail=()=>{throw Error('科幻体系存档无效');};
    const range=(v,max,min=0)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
    const valid=id=>typeof id==='string'&&Object.prototype.hasOwnProperty.call(C.byId,id);
    const money=D.money;
    const arr=(v,n,check)=>Array.isArray(v)&&v.length===n&&v.every(check);
    const record=v=>v&&typeof v==='object'&&!Array.isArray(v);
    if(!record(x)||!Number.isFinite(x.remaining)||x.remaining<0)fail();
    if(x?.contractTier!==undefined&&(!range(x.contractTier,C.contractTiers.length-1)||!x.remaining))fail();
    if(s&&x?.contractTier&&!has(s,signedContract(x).achievement))fail();
    if(x.offlineSettlement!==undefined){
      const r=x.offlineSettlement;
      if(nested||x.remaining||!record(r)||!range(r.tier,C.contractTiers.length-1)||
        !Number.isFinite(r.stamp)||r.stamp<0||!Number.isFinite(r.clockSeconds)||r.clockSeconds<0||
        typeof r.counted!=='boolean'||typeof r.points!=='string'||r.points.length>256||
        !B.parseFinite(r.points)||B.lt(r.points,0)||(!r.counted&&r.points!=='0'))fail();
    }
    // Preserve the fraction remaining at the signed tier. Legacy days had
    // 86400 seconds, then 1440 game seconds. Version 2 uses wall seconds.
    if(x.version===3&&x.contractClock!==2)fail();
    if(x.contractClock===undefined||x.contractClock===1){
      const oldScale=x.contractClock===1 ? .5 : 30;
      if(x.remaining>signedContract(x).seconds*oldScale)fail();
      x.remaining/=oldScale;
      x.contractClock=2;
    }
    if(x.contractClock!==2)fail();
    if(x.contractRounding!==undefined&&(!x.remaining||!Number.isFinite(x.contractRounding)||Math.abs(x.contractRounding)>1e-10))fail();
    // Legacy paid seeds are already included in seeds. Never credit past expansions.
    if(x.seedProgress===undefined)x.seedProgress=0;
    if(![x.old,x.tech,x.prefs,x.prefs?.auto,x.funds,x.history].every(record)||![1,2,3].includes(x.version)||!money(x.token)||!money(x.reserved)||D.cmp(x.reserved,x.token)>0||
       !range(x.locks,4)||!range(x.skill,5)||!range(x.seeds,20)||!range(x.replanted,Math.min(x.seeds,10))||
       !range(x.seedProgress,x.tech.G02&&x.seeds<20?1:0)||
       !range(x.universe,3)||!range(x.focus,10,-2)||!range(x.drive,x.tech.M13||0)||
       ![x.remaining,x.elapsed,x.age,x.lastTrain].every(Number.isFinite)||x.remaining<0||x.remaining>signedContract(x).seconds||x.age<0||
       !arr(x.stock,11,n=>range(n,Number.MAX_SAFE_INTEGER))||!arr(x.copies,11,n=>range(n,4))||
       !arr(x.early,3,n=>typeof n==='boolean')||!arr(x.progress,11,v=>B.parseFinite(v)&&B.gte(v,0))||
       ![x.fed,x.signal].every(v=>B.parseFinite(v)&&B.gte(v,0)))fail();
    if(x.accBatch!==undefined){
      const b=x.accBatch;
      if(!record(b)||!D.grade(b.from)||!D.grade(b.to)||!money(b.paid)||D.cmp(b.from,1)<0||(H.active(x)?H.rank(b.to)>H.rank(D.cap(x)):D.cmp(b.to,D.cap(x))>0)||
         D.cmp(b.to,b.from)<=0||D.cmp(b.paid,0)<=0||
         (b.resetAt!==undefined&&(!D.grade(b.resetAt)||D.cmp(b.resetAt,1)<0||D.cmp(b.resetAt,x.limit)>0||!money(b.cleared))))fail();
    }
    if(x.geneCooldown!==undefined&&(!x.tech.G06||!Number.isFinite(x.geneCooldown)||x.geneCooldown<=0||x.geneCooldown>C.geneInterval))fail();
    if(x.prefs.auto.gene!==undefined&&typeof x.prefs.auto.gene!=='boolean')fail();
    if(x.forestTrained!==undefined&&typeof x.forestTrained!=='boolean')fail();
    if(Object.entries(x.history).some(([key,v])=>!['first','best','expand','signed','boxFirst','boxBest'].includes(key)||!Number.isFinite(v)||v<0))fail();
    if(x.elapsed<0||x.age>x.elapsed+Math.max(1,x.elapsed*1e-6)||x.lastTrain>x.age||x.focus>=0&&!x.tech[C.relics[x.focus][1]])fail();
    if(x.universe&&!x.tech.E3||x.locks&&!x.tech.G06||x.skill&&!x.tech.P03)fail();
    if(!D.grade(x.limit)||H.compact(x.limit)&&H.order(x.limit)<H.gate)fail();
    if(x.tier!==undefined&&(x.tier!==1||!H.compact(x.limit)||!D.grade(x.capacity)))fail();
    if(x.tierGrowth!==undefined){
      const a=x.tierGrowth;
      if(x.tier!==1||!record(a)||!H.compact(a.limit)||H.order(a.limit)<H.gate||
         !(Number.isSafeInteger(a.ticks)&&a.ticks>0||
           typeof a.ticks==='string'&&/^[1-9]\d{15,4095}$/.test(a.ticks)&&BigInt(a.ticks)>9007199254740991n)||H.grow(a,a.ticks)!==x.limit)fail();
    }
    if(x.tier===1){
      for(const k of devices){
        if(!D.grade(x[k])||!D.grade(x.old[k])||H.device(H.rank(x[k]))!==x[k]||
           H.device(H.rank(x.old[k]))!==x.old[k])fail();
      }
      if(H.device(H.rank(x.capacity))!==x.capacity)fail();
    }else if([x.acc,x.joules,x.power,x.capacity,...Object.values(x.old)].some(H.compact))fail();
    if(H.compact(x.limit)&&x.tier!==1)fail();
    if(x.deviceReserve!==undefined&&(!H.active(x)||!money(x.deviceReserve)))fail();
    const tail=x.growthRemainderExact;
    if(tail!==undefined&&(!D.money(tail)||tail.length>326||!tail.startsWith('0.0')||
       D.growthView(tail)!==x.growthRemainder||D.decimal(x.growthRemainder)===tail))fail();
    if(x.growthRemainder!==undefined&&(!Number.isFinite(x.growthRemainder)||x.growthRemainder<0||x.growthRemainder>=1||level(x)<D.selfGrowth))fail();
    if(x.capacity!=null&&(!D.grade(x.capacity)||D.cmp(x.capacity,10)<0||
       (H.compact(x.limit)?!H.fitsCapacity(x):D.cmp(x.capacity,D.maxCapacity(D.integer(x.limit)))>0)))fail();
    for(const k of devices){
      if(!D.grade(x[k])||!D.grade(x.old[k])||D.cmp(x.old[k],1)<0||D.cmp(x[k],1)<0||D.cmp(x[k],D.cap(x))>0||D.cmp(x.old[k],D.cap(x))>0)fail();
    }
    if(x.milestoneLevel===undefined)x.milestoneLevel=0;
    if(x.surfaceReached===undefined)x.surfaceReached=false;
    if(!range(x.milestoneLevel,lastTier)||typeof x.surfaceReached!=='boolean')fail();
    // Generators may exceed the reset accumulator until the surface milestone.
    for(const key of ['joules','power'])if(D.cmp(x[key],x.acc)>0&&
      (level(x)===0n||level(x)<30n&&(x.milestoneLevel<30||s&&!has(s,32))||level(x)>=D.retain||x[key]!==x.old[key]))fail();
    for(const [id,n] of Object.entries(x.tech)){
      if(!valid(id)||x.version!==1&&id[0]==='U'||!range(n,C.byId[id][3],1)||C.byId[id][2].some(k=>!x.tech[k]))fail();
    }
    const p=x.prefs;
    for(const ids of [p.selected,p.priority])if(!Array.isArray(ids)||!ids.every(valid)||new Set(ids).size!==ids.length)fail();
    if(p.deviceMode===undefined)p.deviceMode=0;
    if(!range(p.deviceMode,C.deviceModes.length-1))fail();
    if(p.hideCompleted!==undefined&&typeof p.hideCompleted!=='boolean')fail();
    if(!record(p.auto)||!range(p.ratio,100)||!range(p.mode,4)||!Array.isArray(p.stages)||p.stages.length>24||
       p.stages.some(v=>!D.grade(v.limit)||D.cmp(v.limit,x.milestoneLevel>=3e10?1n:30000000000n)<0||!range(v.mode,4)||!range(v.ratio,100)))fail();
    if(!Object.keys(settings().auto).every(k=>typeof p.auto[k]==='boolean')||
       !['trained','foil','ignite','overclock','claimed'].every(k=>typeof x[k]==='boolean')||
       (x.foil&&(!x.tech.M14||x.tech.T1!==3||x.tech.T2!==2))||(x.ignite&&!x.tech.M12))fail();
    if(Object.entries(x.funds).some(([k,v])=>!valid(k)||!money(v))||
       D.cmp(Object.values(x.funds).reduce(D.add,'0'),x.reserved)>0)fail();
    Replay.validate(x,s,nested,fail);
    if(x.empire!==undefined&&!arr(x.empire,11,v=>typeof v==='string'&&B.parseFinite(v)&&B.gte(v,0)))fail();
    if(x.discovery!==undefined&&!range(x.discovery,10,-1))fail();
    RM.migrate(x,s);RM.validate(x,s);
    x.version=3;
    if(x.learned===undefined)x.learned=[];
    if(!Array.isArray(x.learned)||new Set(x.learned).size!==x.learned.length||
       x.learned.some(id=>typeof id!=='string'||!(valid(id)&&id[0]!=='U'||Object.prototype.hasOwnProperty.call(W.Cultivation.RealityConfig.byId,id))))fail();
    for(const id of [...Object.keys(x.tech),...(x.reality?.owned||[])])remember(x,id);
    if(x.stats===undefined){
      const previous={token:'0',hm:'0',peakToken:x.token,peakHm:x.reality?.peak||'0'};
      x.stats={total:{...previous},current:{...previous},partial:true};
    }
    for(const row of [x.stats?.total,x.stats?.current])if(!record(row)||resourceKeys.some(key=>!money(row[key])))fail();
    if(resourceKeys.some(key=>D.cmp(x.stats.total[key],x.stats.current[key])<0))fail();
    validateStatistics(x,s,fail);
    return x;
  }
  function reset(old,kind,off=false){
    const x=fresh();
    if(old)x.prefs=JSON.parse(JSON.stringify(old.prefs));
    // A C7 switch can create the first science branch. Apply the same choice
    // to fresh defaults and to inherited preferences, including locked devices.
    if(off){
      for(const k in x.prefs.auto)x.prefs.auto[k]=false;
      if(x.prefs.reality)Object.assign(x.prefs.reality,{upgrade:false,ascend:false,auto:false,box:false,sim:[]});
    }
    if(!old)return x;
    x.learned=[...new Set([...(old.learned||[]),...Object.keys(old.tech),...(old.reality?.owned||[])])];
    if(old.stats){
      x.stats=archiveStatistics(old);
      if(kind==='infinity'||kind==='outer')x.stats.current=emptyStats();
    }
    x.milestoneLevel=Math.max(old.milestoneLevel||0,milestoneLevel(old.limit));
    Replay.reset(x,old,kind);
    x.history={...old.history};x.elapsed=old.elapsed;
    if(kind!=='infinity'&&kind!=='outer')copyContract(x,old);
    if(old.discovery!==undefined)x.discovery=old.discovery;
    if(kind!=='outer'){
      x.stock=old.stock.slice();
      if(old.reality||old.spaceStock)x.spaceStock=(old.reality?.stock||old.spaceStock).slice();
      if(old.wins&&kind!=='infinity')x.wins=old.wins.slice();
    }
    if(!['outer','infinity'].includes(kind))x.claimed=old.claimed;
    return x;
  }
  function select(s){
    const x=get(s)||fresh();
    if(!get(s))restoreMilestones(s,x);
    if(!x.claimed&&has(s,12)){
      const payment=W.Core.IncomePool.decimalPayment(x,'token',x.token,'1000');
      x.token=payment.balance;earned(x,'token',payment.received,x.token);
    }
    x.claimed=true;s.cultivation.systems.science=x;
  }
  const gates=['3','18','42','550','18000','550000','3.5e6','1.2e8','5e10','6e13','1e17','2e18','2e20'].map(D.integer);
  const early=[['1e16','5e29','1e29'],['2e17','2e31','4e30'],['5e18','1e33','2e32']];
  // All gates are at or below selfGrowth. Actual production and
  // construction always read x.limit, never this milestone sentinel.
  const level=x=>H.compact(x.limit)?D.selfGrowth:x.limit.length>=128?D.integer(x.limit):BigInt(x.limit);
  const equal=x=>x.acc===x.joules&&x.acc===x.power;
  // Persisted levels are validated canonical unsigned integers. No
  // parsing of a many-thousand-digit integer for a small milestone.
  function atLevel(x,n){
    if(typeof x.limit!=='string'||x.limit.length<128||typeof n!=='bigint'||n<0n)return level(x)>=n;
    return H.compact(x.limit)?D.cmp(x.limit,n)>=0:D.comparePrice(x.limit,String(n))>=0;
  }
  const isOpen=(x,i)=>atLevel(x,gates[i])||i>=10&&x.early[i-10];
  function removes(s,stage){
    if(!active(s)||!get(s))return false;
    const i=W.Core.Config.softcaps.findIndex(a=>a.name===stage.name);
    return i>=0&&isOpen(get(s),i);
  }
  function expressionLimit(x){
    return 256+(x.reality&&RM.acquired(x,'G26')?256:0)+256*(x.tech.G10||0)+(x.tech.G09?64*D.kinds(x):0);
  }
  // Keep the original complete expressions in device, relic and project inputs.
  // Only the two direct resource sources receive the diminishing tail.
  function extraExpressions(x,key,k=expressionLimit(x)){
    if(!x.tech.G05||!x.tech.G20||Number(x[key])<=k+1)return B.ZERO;
    const ratio=div(B.sub(D.project(x[key]),1),k);
    const z=Math.max(0,Number(log10(ratio))*Math.LN10);
    if(!x.reality||!RM.acquired(x,'G26'))
      return Number.isFinite(k*z)?k*z:mul(k*Math.LN10,log10(ratio));
    // expm1 preserves the first level over the limit. Very large levels
    // require a layered exponent even when the logarithm is still finite.
    return z<13000?k*Math.expm1(.05*z)/.05:mul(k/.05,B.sub(pow(ratio,.05),1));
  }
  function engineeringGenerators(s,x=get(s),preview=null,view=null){
    return generators(s,x,preview,view,true);
  }
  // Only an explicit read request collects intermediate operands. Normal
  // production keeps its original return type and allocates no trace objects.
  function generators(s,x=get(s),preview=null,view=null,engineering=false,explain=false){
    const t=x.tech,l=level(x),n=D.kinds(x);
    const steps=explain===true?[null,null]:null;
    if(s.activeChallenge==='sciBrain')return steps?{rates:[B.ZERO,B.ZERO],steps}:[B.ZERO,B.ZERO];
    const extra=x.reality?RM.devices(s,x,preview,view):null;
    const k=expressionLimit(x);
    const exponent=(extra?.exponent||0)+(1000+10*(t.G13||0)+20*(t.G15||0)+25*(t.G18||0)+50*(t.G20||0))/1000;
    const genes=2**['G01','G08','G11','G14','G16'].reduce((a,id)=>a+(t[id]||0),0);
    const common=(has(s,11)?1.05:1)*(1+.02*x.seeds)*(t.G12?1+.05*x.seeds+.25*x.locks:1)*(t.P09?1+.1*n:1)*
      (won(s,0)?1.5:1)*(s.activeChallenge==='sciHeat'&&x.overclock?.5:1);
    const single=(key,base,id,i)=>{
      const exp=t.G05?Math.min(k,Number(x[key])-1):0;
      const level=D.project(x[key]),limit=l>=4n?D.project(x.limit):1,dedicated=t[id]?2:1,expression=extra?.base||1.003;
      const more=!engineering&&exp===k&&t.G20?extraExpressions(x,key,k):null;
      const boost=common*(1+(t.P13?.12:.06)*D.effective(x,i));
      const calculate=()=>{
        let raw=mul(mul(level,limit),base*genes*dedicated*expression**exp);
        const step=steps&&(steps[i-6]={level,limit,base,genes,dedicated,expression,exp,exponent});
        if(more!==null&&B.gt(more,0)){
          raw=mul(raw,pow(expression,more));
          if(step)step.more=more;
        }
        const powered=pow(raw,exponent);
        if(step)Object.assign(step,{raw,powered,boost});
        return mul(powered,boost);
      };
      // The two generator cores are independent. Never cache their transfer,
      // the share of total production or the income credited to fed.
      const batch=!preview&&!steps&&W.Core.Effects.rateBatch(s);
      return batch?batch.derive('generator:'+key,[level,limit,base,genes,dedicated,expression,exp,more,exponent,boost],calculate):calculate();
    };
    const jBase=single('joules',100*(1+(t.G07||0))+5*x.stock[0],'G03',6);
    const jFactor=(x.ignite?1-.3/(1+.2*x.stock[4]):1)*(1-.1*x.drive);
    let j=mul(jBase,jFactor),p=B.ZERO;
    if(steps)steps[0].device=jFactor;
    if(s.activeChallenge!=='sciForest'){
      const pBase=single('power',10*(1+(t.G07||0)),'G04',7);
      const pFactor=1.25**x.locks*(1+.01*x.stock[1]*x.locks)*(t.G17?1+.1*D.effective(x,9):1);
      p=mul(pBase,pFactor);
      if(steps)steps[1].device=pFactor;
    }
    if(t.G19&&B.gt(j,0)&&B.gt(p,0)){
      const a=div(j,10);
      if(B.lt(a,p)){
        if(steps)steps[0].transfer=p;
        j=add(j,p);
      }else if(B.gt(a,p)){
        const transfer=mul(a,.1);
        if(steps)steps[1].transfer=transfer;
        p=add(p,transfer);
      }
    }
    const rates=extra?[mul(j,extra.factor),mul(p,extra.factor)]:[j,p];
    return steps?{rates,steps,reality:extra?.factor??1}:rates;
  }
  const boosts=C.milestones.filter(r=>r[1]==='增产').map(([v,,,multiplier])=>[D.integer(v),multiplier]);
  function tokenRate(s,x=get(s),foil=x.foil,baseOnly=false,view=null,explain=false){
    const t=x.tech,l=level(x),sync=equal(x),wins=victories(s);
    const steps=explain===true?{milestones:[]}:null;
    let factor=l?1.46:1;
    if(steps)steps.initial=factor;
    for(const [limit,v] of boosts)if(l>=limit){
      factor*=v;
      if(steps)steps.milestones.push(v);
    }
    const machines=(t.M01?1.03:1)*1.015**['M02','M04','M16','M19'].reduce((a,k)=>a+(t[k]||0),0);
    factor*=machines;
    if(sync){
      const same=1+(available(s,x,100000000n)?.15:0)+(t.M07?.03:0)+.02*(t.M17||0);
      factor*=same;
      if(steps)steps.same=same;
    }
    const heat=s.activeChallenge==='sciHeat';
    if(!heat){
      if(!foil){
        const multiplier=1.1**(t.T1||0);
        factor*=multiplier;
        if(steps)steps.multiplier=multiplier;
      }
      if(available(s,x,20000n)){
        const base=(t.M08?1.0015:1.0014)+(won(s,4)?.0002:0),n=Math.min(Number(x.acc)-1,won(s,4)?768:512);
        const product=base**n;
        factor*=product;
        if(steps)Object.assign(steps,{base,n,product});
      }
    }
    const acc=D.project(x.acc),limit=l>=2n?D.project(x.limit):1;
    let raw=mul(mul(acc,limit),10*factor);
    const bidirectional=1000000000000n;
    if(available(s,x,bidirectional)){
      const batch=!steps&&W.Core.Effects.rateBatch(s);
      const feedback=()=>add(1,mul(.004,log10(add(1,x.fed))));
      const feed=batch?batch.derive('scienceFeedback',[x.fed],feedback):feedback();
      raw=mul(raw,feed);
      if(steps)steps.feed=feed;
    }
    if(steps)steps.beforePower=raw;
    if(x.reality&&!view)view=RM.view(s,x);
    const delta=view?.law('R02')?5:0;
    if(!heat&&(t.T2||delta)){
      const exponent=(1000+delta+(t.T2?8+5*t.T2+(t.M10||0)+(foil?4:0):0))/1000;
      raw=pow(raw,exponent);
      if(steps)steps.exponent=exponent;
    }
    let final=(1+.0025*D.effective(x,8))*(1+.01*normal(s)*(t.P04||0))*(t.P10?1+.03*wins:1)*
      (won(s,1)?1.15:1)*(x.ignite?1.03:1)*(1+.025*x.drive)*(t.P16?1+.004*Math.min(...x.stock.slice(6)):1);
    if(t.M18)final*=1+.004*Math.min(10,...['M','P','G'].map(a=>Object.keys(t).filter(k=>k[0]===a).length));
    if(t.P12){
      const i=gates.findIndex((_,i)=>!isOpen(x,i));
      if(i>=0){const target=i<10?gates[i]:D.integer(early[i-10][0]);if(l*2n>=target&&l<target)final*=1.05;}
    }
    if(C.challengeMap[s.activeChallenge]){
      final*=(t.P07?1.10:1)*(1+.005*x.stock[5]);
      if(l<30n&&has(s,32))final*=2;
    }
    if(heat)final*=x.overclock?1.25:sync?1.15:1;
    if(s.activeChallenge==='sciAnswer')final*=1+.1*D.kinds(x);
    const output=mul(raw,final),reality=x.reality?RM.token(s,x,output,view):output;
    let rate=W.Core.Penalties.cultivationGain(s,reality);
    if(steps)steps.cultivation=rate;
    if(has(s,13))rate=mul(rate,1.1);
    if(has(s,10))rate=mul(rate,1.05);
    if(has(s,0)&&l===0n)rate=mul(rate,1.1);
    const bonus=baseOnly?1:Replay.boost(s,x);
    const collection=won(s,2)?1+.01*D.kinds(x):1;
    const capped=penalize(s,'token',x.token,rate),contract=contractMultiplier(x);
    const combined=bonus*contract*collection;
    // Use the current limiter, even when bidirectional supply was retained from a previous run.
    const midgame=l>=D.proportional&&l<bidirectional&&!x.replaying&&!x.trial&&!x.replay&&!Replay.locked(s)?2:1;
    const boosted=mul(capped,Number.isFinite(combined)?combined:mul(mul(bonus,contract),collection));
    const result=midgame===1?boosted:mul(boosted,midgame);
    return steps?Object.assign(steps,{acc,limit,machines,raw,final,output,reality,rate,capped,bonus,contract,collection,midgame,result}):result;
  }
  function penalize(s,key,stock,rate){
    if(H.tiny(stock)||!D.ledger(stock)&&stock.split('.')[0].length<101)return rate;
    return W.Core.Penalties.applyDecimalGoogolPenalty(key,stock,rate,s);
  }
  // Only direct income is priced here. Receipts and linked rewards already
  // inherit any multiplier through the credited resource.
  function contractGain(s,value){
    return scaleGain(value,contractMultiplier(get(s)));
  }
  function scaleGain(v,f){
    if(f===1)return v;
    const A=W.Core.Amount;
    return A?.isAmount(v)?A.scale(v,f):mul(v,f);
  }
  function finalGain(s,v,training=false){
    if(!active(s)||!get(s))return v;
    const x=get(s),t=x.tech;
    let f=(1+.02*D.effective(x,10))*(won(s,5)?(t.P18?1.5:1.2):t.P18?1.5:1)*(t.P15?1+.05*Math.min(12,Math.floor(x.age/3600)):1);
    if(training)f*=(won(s,3)?2:1)*(1+.05*x.stock[2])*(x.age-x.lastTrain<=(won(s,3)?120:60)?1+.2*x.skill:1);
    return scaleGain(v,f);
  }
  const empireCount=x=>(x.empire||[]).filter((v,i)=>D.progressLeft(v,W.Cultivation.Science.need(i,0))==='0').length;
  function goal(s,key){
    const x=get(s);
    if(!x)return false;
    const l=level(x);
    return ({sciBrain:l>=50n&&equal(x)&&D.cmp(x.acc,D.cap(x))===0,sciRevolt:l>=1200n,sciEmpire:l>=20000n&&empireCount(x)>=3,
      sciForest:l>=550000n&&(x.trained||x.forestTrained===true),sciHeat:l>=3000000n,sciAnswer:l>=3000000n&&!!x.tech.T2&&D.progressLeft(x.signal,1500)==='0'})[key];
  }
  function record(s,x){
    if(x.milestoneLevel<lastTier&&x.milestoneLevel<level(x))grantMilestones(s,x);
    if(!x.surfaceReached&&retained(s,x,D.retain)&&atSurface(s,x))x.surfaceReached=true;
    Replay.remember(s,x);
    if(s.activeChallenge&&C.challengeMap[s.activeChallenge]){
      const i=C.challenges.findIndex(c=>c.id===s.activeChallenge);
      if(won(s,i)){x.stats.total.basic|=1<<i;x.stats.current.basic|=1<<i;}
    }
    const a=level(x),t=x.tech,firstFive=C.challenges.slice(0,5).every((_,i)=>won(s,i));
    const flags=[a>0n,t.P01,a>=100n,a>=100n,t.M06===2,x.stock.slice(6,9).every(Boolean),x.trained,
      t.T2===2,D.kinds(x)>=5,firstFive,firstFive&&won(s,5),x.remaining>0,false,gte(s.power,'1e100')];
    flags.forEach((ok,i)=>{if(ok&&!has(s,i))W.Meta.Achievements.record(s,'sci'+i);});
    if(flags[0]&&x.history.expand===undefined)x.history.expand=x.age;
    if(flags[13]&&x.firstGoogol===undefined){
      x.firstGoogol=x.age;if(x.history.first===undefined)x.history.first=x.age;x.history.best=Math.min(x.history.best??x.age,x.age);
    }
  }
  W.Cultivation.ScienceModel=Object.freeze({unlockedContract,signedContract,contractMultiplier,copyContract,restoreMilestones,retained,available,blocked,expansionRetention,statistics,archiveStatistics,countEvent,scienceStage,earned,known,remember,penalize,active,get,has,won,normal,victories,fresh,reset,select,validate,
    empireCount,level,devices,modes,strategies,gates,early,removes,record,goal,expressionLimit,extraExpressions,engineeringGenerators,generators,tokenRate,scaleGain,contractGain,finalGain});
}(window.WIS));
