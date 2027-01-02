(function defineAdventurer(W){
  'use strict';
  const M=W.Cultivation.AdventurerModel,C=W.Cultivation.AdventurerConfig,N=W.Cultivation.AdventurerLevels;
  const {active,get,heartLevel,fresh,has,trial,hist,autoGrowth,omniRace,growthRate,smartUnlocked,kinds,rank,view,profile,validIndex,F,maxLevel}=M;
  const {BigNum:B,Runtime:R,Effects:E}=W.Core;
  // Reuse the finite decimal ledger for spendable divinity. Project only for rates.
  const D=W.Cultivation.ScienceEconomy;
  const copy=a=>JSON.parse(JSON.stringify(a));
  const record=(s,i)=>W.Meta.Achievements.record(s,'adv'+i);
  const add=(a,i)=>{if(!a.includes(i))a.push(i);};
  const toggle=(a,i,n)=>{if(a.includes(i))a.splice(a.indexOf(i),1);else if(a.length<n)a.push(i);else return false;return true;};
  const reached=(s,key,value)=>W.Core.Resources.canAfford(key,value,s);
  const wins=x=>x.wins.length;
  function select(s){
    if(!get(s)){
      const x=s.cultivation.systems.adventurer=fresh();
      // The first automatic hit must not consume the initial race choice.
      x.freeRace=true;
    }
  }
  const known=x=>[...new Set([...(x.learned||[]),...M.purchased(x)])];
  function inheritance(s){
    for(let i=C.inheritanceTiers.length-1;i>=0;i--){
      const tier=C.inheritanceTiers[i];
      if(has(s,tier.id))return tier;
    }
    return null;
  }
  function rebirthLevel(s,x){
    const tier=inheritance(s);
    return tier&&!trial(s,4)?Math.max(1,Math.floor(x.high*tier.rate)):1;
  }
  function inheritedGrowth(s,x,quest){
    const tier=inheritance(s);
    if(!tier||!x||quest==='advQuest4')return 0;
    return N.wide(x.growth)?tier.cap:Math.min(tier.cap,Math.floor(x.growth*tier.rate));
  }
  function reset(old,id,keep=false,disable=false,source,quest){
    const x=fresh();x.freeRace=true;
    if(!old)return x;
    const ordinary=id==='challenge'||id==='cultivation';
    x.stats.total=M.statistics(old,false);
    if(ordinary)x.stats.current=M.statistics(old,true);
    if(id!=='outer')x.items=old.items.slice();
    for(const k of ['gates','plans','history','lockedRecord'])x[k]=copy(old[k]);
    x.sssRaces=(old.sssRaces||[]).slice();
    x.learned=known(old);x.hideOwned=!!old.hideOwned;
    if(!disable){x.autoLearn=!!old.autoLearn;x.autoSpecial=!!old.autoSpecial;}
    if(id==='infinity'&&!disable)x.smart=old.smart;
    if(ordinary||keep)x.wins=old.wins.slice();
    if(ordinary||keep||id==='infinity'&&old.carryHeart)x.heart=old.heart;
    x.carryHeart=ordinary&&old.carryHeart;
    if(ordinary){
      x.progress=old.progress.slice();x.races=old.races.slice();
      if(!disable){x.smart=old.smart;x.queue=old.queue.slice();}
    }
    if(id==='challenge'&&source)x.balance=x.growth=inheritedGrowth(source,old,quest);
    if(x.balance)M.recordGrowth(x);
    if(quest==='advQuest1')x.race=2;
    if(quest==='advQuest8')x.soloBest=0;
    return x;
  }
  function restore(next,live){
    const saved=get(live);if(!saved)return;
    const target=get(next)||fresh();
    target.stats={total:M.statistics(saved,false),current:M.statistics(saved,true)};
    for(const k of ['items','progress','gates','plans','wins','history','lockedRecord','races'])target[k]=copy(saved[k]);
    for(const race of saved.sssRaces||[])add(target.sssRaces,race);
    target.learned=[...new Set([...known(target),...known(saved)])];
    next.cultivation.systems.adventurer=target;
  }
  // All bloodlines share the current tier once the omni trait is active.
  // During file import the flat activeChallenge alias is not attached yet.
  function registerOmniRanks(s,x,tier){
    if(tier<3||!omniRace(s)||s.meta.challenges.activeChallenge==='advQuest1')return false;
    const {total,current}=x.stats;
    for(let i=0;i<C.races.length;i++){
      if(x.races.length<C.races.length)add(x.races,i);
      if(current.ranks[i]<tier)current.ranks[i]=tier;
      if(total.ranks[i]<tier)total.ranks[i]=tier;
    }
    return true;
  }
  // The ordinary career cap is 8000. Derive the god levels once from the
  // high-water mark, even across offline batches, auto levels and reloads.
  function multiProgress(x,careerM){
    const earned=Math.min(100,x.multiLevels);
    if(!x.god||!careerM||earned===100)return earned;
    const start=x.multiStart??8000,high=hist(x);
    if(N.compare(high,start)<=0)return earned;
    if(N.compare(high,N.add(start,100-earned))>=0)return 100;
    return earned+Number(BigInt(high)-BigInt(start));
  }
  function trainable(s,x,id){
    return !!x.god&&!x.heartRun&&!trial(s,1)&&!has(s,23)&&rank(x)===6&&
      validIndex(id,C.races.length)&&id!==x.race&&!x.sssRaces.includes(id);
  }
  const fullCollection=x=>x.items.slice(0,16).every(Boolean);
  function readerRepeat(s){
    const x=get(s);
    if(!x||has(s,12)||!fullCollection(x))return null;
    return C.challenges.find(c=>x.gates.includes(c.id)&&s.challengeCompletions[c.id]>0)?.id;
  }
  function unlockOmni(s,x,tier,loading=false){
    if(x.heartRun||trial(s,1)||hist(x)<8000||x.sssRaces.length!==C.races.length||has(s,23))return;
    // Preserve the fraction of the current fruit when gaining elf SSS.
    if(x.race!==5&&tier===6&&!trial(s,7))x.food=x.food*70000/100000;
    if(loading)s.meta.achievements.adv23=true;else record(s,23);
  }
  function restoreMilestones(s){
    const x=get(s),flags=s.meta.achievements;
    if(!x)return;
    if(x.rebirths||x.history.length||x.wins.includes(4)||x.best>=C.selfEvolution.level&&!trial(s,4))flags.adv13=true;
    if(x.dragon>=100)flags.adv11=true;
    if(x.multiLevels>=100||x.god&&!x.heartRun&&multiProgress(x,profile(s,x).careerM)>=100)flags.adv3=true;
    // Wins and inventory alone cannot prove their ordering. Repeat a quest
    // for the reader achievement; a job list is likewise no growth receipt.
    if(x.god&&!trial(s,1)&&!x.heartRun&&rank(x)===6)add(x.sssRaces,x.race);
    unlockOmni(s,x,rank(x),true);
    if(registerOmniRanks(s,x,rank(x))&&x.races.length>=4)flags.adv5=true;
    // adv8 records the same 1000-level milestone across resets, including older saves.
    if(has(s,8)||hist(x)>=1000)flags.adv24=true;
    else if(flags.adv24){
      delete flags.adv24;
      x.autoLearn=x.autoSpecial=false;
    }
  }
  function recordMulti(x,multi){
    x.stats.current.multi=Math.max(x.stats.current.multi,multi);
    x.stats.total.multi=Math.max(x.stats.total.multi,multi);
  }
  function check(s,x,multi){
    const careerM=multi===undefined?profile(s,x).careerM:multi;
    recordMulti(x,careerM);
    const h=hist(x),n=kinds(x),c=wins(x);
    const tier=rank(x);
    if(tier===6&&!trial(s,1))add(x.sssRaces,x.race);
    unlockOmni(s,x,tier);
    if(tier>=3&&!trial(s,1)&&!x.heartRun&&!registerOmniRanks(s,x,tier))add(x.races,x.race);
    const tests=[x.items[0],h>=51,h>=100,multiProgress(x,careerM)>=100,n>=8,x.races.length>=4,h>=501,
      x.special.includes(4),h>=1000,x.passive,false,x.dragon>=100,false,x.rebirths,
      h>=100&&n>=5,h>=501&&c>=2,reached(s,'core.power',2.24e31)&&c>=3,reached(s,'core.power',2.28e40)&&c>=5,
      reached(s,'core.power',3e68)&&c>=7,x.god>0,x.god>0&&B.gt(W.Meta.UniverseCoefficients.amount(s,'universeCoefficient'),0),
      x.god===4,x.black>=1];
    tests.forEach((yes,i)=>{if(yes&&!has(s,i))record(s,i);});
    if(x.god&&!W.Meta.Achievements.has(s,'systemProficiency'))W.Meta.Achievements.record(s,'systemProficiency');
    if(!has(s,24)&&(h>=1000||has(s,8)))record(s,24);
  }
  function goal(s,id){
    const x=get(s),L=x?.level||0;
    if(!x)return false;
    return [L>=100,L>=201,L>=301,L>=201,x.rebirths>0&&L>=301,L>=501,
      L>=1000&&x.kills[7]>=100,x.cap>=3000,reached(s,'core.power',3e68)&&x.kills[14]>=100][Number(id.slice(8))];
  }
  function complete(s,id){
    const x=get(s);add(x.wins,Number(id.slice(8)));
    if(fullCollection(x))record(s,12);
    check(s,x);
  }
  function credit(x,n,flow){
    const before=x.balance;
    if(N.wide(n)?x.god!==4||!N.validWide(n):!Number.isSafeInteger(n)||n<0)throw Error('成长值超出可结算范围');
    const earned=N.add(x.growth,n);
    if(x.god!==4&&N.wide(earned))throw Error('成长值超出可结算范围');
    if(N.wide(earned)){
      // Apply the same credited delta to both owners. Rounding the lifetime
      // counter separately would erase past job payments and refund rights.
      const balance=BigInt(W.Core.IncomePool.decimal(x,'balance',String(x.balance),n));
      x.growth=N.pack(BigInt(x.growth)+balance-BigInt(x.balance));
      x.balance=N.pack(balance);
    }else{ x.growth=earned;x.balance=N.add(x.balance,n); }
    if(x.balance!==before)M.recordGrowth(x,N.wide(earned)?N.pack(BigInt(x.balance)-BigInt(before)):n);
    if(flow)W.Simulation.RateReceipts.decimalCredit(flow,'growth',String(n),String(before),String(x.balance));
  }
  function accrue(x,amount,flow){
    if(!amount||amount==='0')return;
    // Split in decimal even for ordinary levels. A float addition can round
    // a sum just below one up to a spendable point before auto-learning.
    const split=N.splitWide(amount,x.carry);
    if(split.whole)credit(x,split.whole,flow);
    x.carry=split.carry;
  }
  function claim(x,automatic=false,flow){
    const whole=Math.floor(x.pending);
    credit(x,whole,flow);
    if(automatic)accrue(x,D.sub(x.pending,whole),flow);
    x.pending=0;x.start=x.high;x.best=Math.max(x.best,x.high);
  }
  function clearCareer(x){
    M.archive(x);
    x.learned=known(x);
    x.balance+=x.refund;x.refund=0;
    M.recordGrowth(x);
    x.jobs=[];x.enabled=[];x.skills=[];x.freePair=[];x.queue=[];
    x.prey=[];x.mimic=[];x.marked=0;
  }
  function rebirth(s,current,race){
    const status=M.rebirthStatus(s,current);
    if(!status.allowed||trial(s,1)&&race!==2||omniRace(s)&&race!==current.race)return false;
    const x=copy(current);
    const king=profile(s,x).j(22);
    const entry=(omniRace(s)?'全能种族':C.races[x.race][0])+' · Lv.'+x.high+' · '+
      (x.enabled.map(i=>C.jobs[i][2]).join('、')||'无职业')+' · 战力 '+s.power;
    x.history.unshift(entry);
    if(x.lockedRecord)x.history=[x.lockedRecord,...x.history.filter(v=>v!==x.lockedRecord)];
    x.history=x.history.slice(0,2);
    const startLevel=rebirthLevel(s,x);
    if(!smartUnlocked(s,x)){
      x.smart=true;x.targets=[];
    }
    if(!status.settledFirst)claim(x);
    clearCareer(x);
    for(const row of [x.stats.total,x.stats.current]){
      row.rebirths++;row.inherit=Math.max(row.inherit,startLevel);
    }
    x.high=x.level=x.start=startLevel;x.exp=0;x.rebirths++;changeRace(x,race);
    // Reset power and career resources without restarting the shared run clock.
    const next=W.Core.Reset.apply('reincarnation',s,()=>R.call('freshState'),{overrides:{
      reincarnationElapsedSeconds:s.reincarnationElapsedSeconds,
      'cultivation.active':s.cultivation.active,...(s.cultivation.additional?{'cultivation.additional':s.cultivation.additional}:{}),
      ...(s.cultivation.paused?{'cultivation.paused':s.cultivation.paused}:{}),lastUpdateAt:Date.now()
    }});
    next.cultivation.systems.adventurer=x;
    if(king)record(next,10);
    check(next,x);
    R.setState(next);R.call('resetTransientAccumulators');return true;
  }
  function changeRace(x,race){
    if(x.race!==race)M.archive(x);
    // A legacy save can change race before its first settlement.
    if(x.race!==race&&rank(x)===6)add(x.sssRaces,x.race);
    const size=r=>r===5&&rank(x)>=6?70000:100000;
    x.food=x.food*size(race)/size(x.race);
    x.race=race;
  }
  const jobPrice=(s,id)=>Math.ceil(C.jobs[id][3]*(has(s,1)?.9:1));
  // Only manual additions for missing achievements may reopen a sealed
  // career. Never disable an existing job or revoke a qualification.
  function canSupplement(s,x,id,o=profile(s,x)){
    if(!x.god||x.heartRun||trial(s,0)||!validIndex(id,C.jobs.length)||x.enabled.includes(id))return false;
    const [tier,l]=C.jobs[id];
    if(hist(x)<l||tier>1&&!o.tiers[tier-1])return false;
    if(id===22&&!has(s,10))return true;
    if(o.careerM>=2||has(s,11)&&(o.careerM>=1||has(s,3)))return false;
    // A new same-tier job must actually add a part-time qualification.
    if(!o.tiers[tier]||id===10||id===11||id===34&&x.items.slice(0,16).filter(Boolean).length<14)return false;
    const after=profile(s,{...x,enabled:[...x.enabled,id]});
    return after.careerM>o.careerM;
  }
  function noteFirstMulti(x,o){
    if(x.god&&!o.careerM&&N.compare(hist(x),8000)>0)x.multiStart=hist(x);
  }
  function cost(s,x,id,o=profile(s,x)){
    if(id<35){
      const [tier,l]=C.jobs[id];
      if((x.god&&!canSupplement(s,x,id,o))||trial(s,0)||x.jobs.includes(id)||hist(x)<l||tier>1&&!o.tiers[tier-1]||
        id===10&&(trial(s,5)||!o.j(0)||!o.j(1))||id===11&&(trial(s,5)||!o.j(2)||!o.j(3))||
        id===34&&x.items.slice(0,16).filter(Boolean).length<14)return null;
      return jobPrice(s,id);
    }
    if(id<77){
      const i=id-35;
      if(x.god||x.skills.includes(i)||hist(x)<C.skills[i][1]||!o.prereq[i])return null;
      return Math.ceil(C.skills[i][3]*(i<16&&o.is(0,1)?.9:1));
    }
    const i=id-77;
    if(x.god<(i>=9?3:2)||x.divine.includes(i)||i===10&&!o.d(5)||i===11&&D.cmp(x.total,30000)<0||i===12&&D.cmp(x.total,80000)<0)return null;
    if(i>=6&&i<=8&&![[0,1],[3,4],[5,2]][i-6].every(o.d))return null;
    return C.divine[i][1];
  }
  const affordable=(x,id,fee)=>fee!==null&&(id>=77?D.cmp(x.mana,fee)>=0:x.balance>=fee);
  function canPurchaseAt(s,method,args=[]){
    const [op,id]=args;
    if(method!=='perform'||op!=='buy')return undefined;
    if(!validIndex(id,90)||!active(s)||get(s).heartRun||W.Cultivation.ScienceReplay.isolated(s))return false;
    const x=get(s);
    return affordable(x,id,cost(s,x,id));
  }
  function buy(s,x,id){
    const o=profile(s,x),fee=cost(s,x,id,o);
    if(!affordable(x,id,fee))return false;
    if(id>=77){
      x.mana=D.sub(x.mana,fee);x.divine.push(id-77);
    }else{
      const paid=o.is(0,4)&&(id===10||id===11)?fee*.9:fee;
      if(x.god)noteFirstMulti(x,o);
      x.balance=x.god?N.add(x.balance,-paid):x.balance-paid;x.refund+=paid;
      if(id<35){x.jobs.push(id);x.enabled.push(id);}
      else{
        x.skills.push(id-35);
        if(id===57&&!x.prey.length&&x.items[0])x.prey.push(0);
      }
    }
    add(x.learned,id);
    if(!x.god){
      const after=profile(s,x);
      x.exp*=after.need/o.need;
      recordMulti(x,after.m);
    }
    return true;
  }
  function autoBuy(s,x){
    if(M.careerUnlocked(x))for(const id of x.queue)if((!x.god||id>=77)&&!M.owns(x,id))buy(s,x,id);
    if(!(x.autoLearn||x.autoSpecial)||!has(s,24))return;
    // Relearn one eligible, affordable purchase per settlement. First-time choices stay manual.
    let choice=null,lowest=Infinity,o;
    for(const id of x.learned){
      if(M.owns(x,id))continue;
      if(id>=90){
        const i=id-90;
        if(!x.autoSpecial||x.god||!M.repeatableUnlock(i)||x.level<C.special[i][1])continue;
        if(special(s,x,i))return;
      }else if(x.autoLearn&&!!x.god===(id>=77)){
        const fee=cost(s,x,id,o||(o=profile(s,x)));
        if(affordable(x,id,fee)&&fee<lowest){
          lowest=fee;choice=id;
        }
      }
    }
    if(choice!==null)buy(s,x,choice);
  }
  const sealFunds=x=>N.add(x.balance,Math.floor(x.pending));
  function sealPrerequisites(s,x,o=profile(s,x)){
    return !x.god&&x.level===8000&&o.r===6&&o.tiers[10]>0&&x.kills[15]>=100&&
      x.items.slice(0,16).filter(Boolean).length>=13&&W.Meta.Infinity.has(s,'C1');
  }
  function seal(s,x,o=profile(s,x)){
    return sealPrerequisites(s,x,o)&&sealFunds(x)>=1e6&&Number.isSafeInteger(x.growth+Math.floor(x.pending));
  }
  function promote(s,x){
    const H=W.Meta.HighMultiverse,I=id=>W.Meta.Infinity.has(s,id);
    if(x.god===1&&I('C5')&&reached(s,'meta.universe.universeCoefficient',1000)&&D.cmp(x.mana,1500)>=0)x.mana=D.sub(x.mana,1500);
    else if(x.god===2&&I('C6')&&reached(s,'meta.universe.multiverseCoefficient',10)&&D.cmp(x.total,5000)>=0){/* no payment */}
    else if(x.god===3&&I('C8')&&BigInt(H.get(s).order)>=99n&&reached(s,'meta.multiverse.highMultiverseCoefficient',10)&&D.cmp(x.mana,100000)>=0)x.mana=D.sub(x.mana,100000);
    else return false;
    x.god++;x.secondRole=null;return true;
  }
  const feeFor=(x,i,s)=>i===1?0:Math.ceil(C.special[i][2]*((x.race===0||s&&omniRace(s))&&rank(x)>=5&&[0,1,2,3,5].includes(i)?.9:1));
  function special(s,x,i,race){
    const paid=feeFor(x,i,s);
    if(x.god||x.level<Math.max(paid+1,paid?C.special[i][1]:1)||x.special.includes(i)||i===7&&!seal(s,x)||
      i===1&&(!validIndex(race,6)||race===x.race||trial(s,1)||omniRace(s)))return false;
    if(i===1&&!x.freeRace&&M.resetOnRaceChange(s,x)&&x.level<C.special[1][1])return false;
    if(i===7)claim(x,autoGrowth(s,x));
    if(paid){x.level-=paid;x.exp=0;}
    if(i===1){
      if(M.resetOnRaceChange(s,x)){x.level=1;x.exp=0;}
      x.freeRace=false;changeRace(x,race);
    }else if(i===2){clearCareer(x);x.autoLearn=false;}
    else{
      x.special.push(i);
      if(M.repeatableUnlock(i))add(x.learned,90+i);
      if(i===0&&!x.features.length)x.features.push(1);
      if(i===7){if(!has(s,13)&&autoGrowth(s,x))record(s,13);x.god=1;x.divine=[0,1,2];x.balance-=1e6;}
    }
    return true;
  }
  function drop(x,i,n,firstMultiplier=1){
    x.progress[i]+=n;
    let need=C.monsters[i][10]*2**x.items[i];
    while(x.progress[i]>=need){
      x.progress[i]-=need;
      // Undo only the one-time tracking multiplier on excess progress.
      if(!x.items[i]&&firstMultiplier>1)x.progress[i]/=firstMultiplier;
      x.items[i]++;
      need=C.monsters[i][10]*2**x.items[i];
    }
  }
  function orchard(s,x,o){
    if(!x.special.includes(4)||x.cap===8000)return;
    const {size,yield:fruitYield}=M.fruitRules(s,o);
    const batches=Math.floor(x.food/size);
    if(batches){x.food-=size*batches;x.fruit=Math.min(55-x.paid,x.fruit+batches*fruitYield);}
    const [,next,need]=C.fruit.find(([start])=>x.cap===start);
    if(x.high>=x.cap&&x.fruit>=need&&!(trial(s,8)&&x.cap===6000)){x.fruit-=need;x.paid+=need;x.cap=next;}
  }
  const retrainFactor=o=>25*o.relic(3)*(o.is(0,2)?1.5:1)*(o.is(1,2)?1.3:1)*(o.j(13)?2:1);
  function levelUp(s,x,o,exp,flow){
    const cap=maxLevel(x);
    if(N.full(x))return;
    if(cap===null&&(N.wide(o.need)||typeof x.exp!=='number'||!Number.isSafeInteger(Math.floor(x.exp+exp))))
      return N.gainExperience(x,exp,()=>retrainFactor(o));
    x.exp+=exp;
    let need=o.need;
    while((cap===null||x.level<cap)&&x.exp>=need){
      x.exp-=need;
      const l=++x.level;
      // The old level used the whole party. Only the eligible share of the
      // excess belongs to the remaining time after a challenge gate.
      if(l===16&&trial(s,3)){
        const spider=o.selected.find(row=>row.i===2);
        x.exp=spider?.exp&&o.exp?x.exp*(spider.exp/o.exp):0;
      }
      if(l===51&&trial(s,5)&&!o.m)x.exp=0;
      if(l===100&&o.win(0))x.exp/=1.5;
      if(l===hist(x)){
        // Only the part above the old record loses the re-training bonuses.
        x.exp/=retrainFactor(o);
      }
      if(l>x.high){
        if(!x.god){
          // Growth grants are integral thousandths before the final floor.
          x.pending=(Math.round(x.pending*1000)+(F(l)-F(l-1))*(l<=x.best?1:10)*Math.round(o.gm*100))/1000;
          if(l>x.best&&o.m)x.multiLevels++;
        }
        x.high=l;

        if(!x.god&&[1000,1500,3000,6000].includes(l)&&!x.claimed.includes(l)){claim(x,autoGrowth(s,x),flow);x.claimed.push(l);}
      }
      need=x.god?10*l:profile(s,x).need;
    }
    if(N.full(x))x.exp=x.ascend=0;
  }
  function tick(s,x,v,dt,deferAutomation,flow){
    const post=x.god>0,T=W.Simulation.RateReceipts;
    if(flow)T.income(flow,'growth',0);
    const black=x.god===4&&reached(s,'meta.universe.infiniteBoxCoefficient',10)&&
      W.Core.Amount.compare(W.Meta.UniverseCoefficients.quantity(s,'infiniteBoxCoefficient'),10)>0&&C.goddessRelics.every(i=>x.items[i]);
    for(const row of v.selected){
      const {i,q,progress}=row;
      x.kills[i]+=q*dt;
      if(i===15&&v.careerM>=2)x.dragon+=q*dt;
      if(i===24&&black)x.black+=q*dt;
      drop(x,i,progress*dt,row.firstMultiplier);
    }
    if(v.k(25))for(const i of v.prey)if(!v.selected.some(y=>y.i===i))drop(x,i,v.passiveProgress*dt);
    if(post)x.after+=v.kills*dt;
    x.food+=v.food*dt;
    levelUp(s,x,v,v.exp*dt,flow);
    if(!x.passive&&x.high>=1500&&reached(s,'core.power',2.24e31))x.passive=true;
    const automatic=autoGrowth(s,x),income=D.mul(growthRate(s,x,v),dt);
    const settling=automatic&&x.pending>0;
    if(settling)claim(x,true,flow);
    accrue(x,income,flow);
    if(automatic&&(settling||income>0)){
      if(!has(s,13))record(s,13);
      if(v.j(22)&&!has(s,10))record(s,10);
    }
    if(post&&x.godAuto&&!N.full(x))N.autoLevel(x,N.scaleRate(v.auto,dt));
    if(post){
      const gain=D.mul(v.mana,dt),before=x.mana;
      const payment=W.Core.IncomePool.decimalPayment(x,'mana',x.mana,gain);
      x.total=D.income(x.total,payment.received);x.mana=payment.balance;
      if(D.cmp(x.total,x.mana)<0)x.total=x.mana;
      if(payment.received!=='0')M.recordMana(x,payment.received);
      if(flow)T.decimalCredit(flow,'divinity',gain,before,x.mana);
    }
    orchard(s,x,v);check(s,x,v.careerM);
    if(!deferAutomation){
      const {balance,mana}=x;
      autoBuy(s,x);
      if(flow){
        T.decimalChange(flow,'growth',balance,x.balance);
        T.decimalChange(flow,'divinity',mana,x.mana);
      }
    }
  }
  function settle(s,unit){
    if(!active(s))return;
    const x=get(s),dt=unit.seconds;
    if(!dt)return;
    if(x.heartRun){x.heartRun.seconds=W.Simulation.SettlementClock.add(x.heartRun.seconds,dt);return;}
    const v=view(unit.snapshot);
    tick(s,x,v,dt,unit.options?.deferAutomation,unit.flow);
  }
  function repeatCost(x,key){
    if(x[key]>1024)throw Error('神力强化次数超出范围');
    return String((key==='world'?100000n:50000n)*3n**BigInt(x[key]));
  }
  function selectTarget(s,x,v,i){
    if(!v.rows.some(row=>row.i===i))return false;
    if(trial(s,2)){
      if(x.soloBest>=v.rows.length)return false;
      x.soloBest=v.rows.length;x.targets=[i];
    }else if(v.slots===1)x.targets=x.targets[0]===i?[]:[i];
    else return toggle(x.targets,i,v.slots);
    return true;
  }
  function heartResetBlock(s){
    return get(s)?.heartRun?'请先在挑战页结算或放弃「高贵的心灵」。':'';
  }
  function heartConflict(s){
    const path=s.meta.infinity.daluoPath;
    if(path&&(path!=='adventurer'||s.cultivation.active!=='adventurer'||s.cultivation.additional?.length))
      return '大罗兼修中须单独修行职业者';
    if(s.activeChallenge||s.meta.infinity.ringChallengeActive||
       W.Cultivation.ScienceReplay.isolated(s))return '请先结束其他挑战';
    if(s.cultivation.systems.science?.remaining)return '请先结束科幻契约';
    return '';
  }
  function heartBlock(s){
    if(!active(s)||!has(s,20))return '需先取得「神化」';
    return heartConflict(s);
  }
  // Files and active slots must agree after all systems and outer challenges load.
  // An older build could pause the challenger itself. Rejoin only an explicitly
  // paused partner. Do not run selection rewards, settle time or replace the run.
  function restoreHeartMembership(s){
    if(!get(s)?.heartRun)return;
    if(heartConflict(s))throw Error('高贵的心灵挑战状态无效：与其他挑战或契约冲突');
    if(active(s))return;
    const c=s.cultivation;
    if(!Array.isArray(c.paused)||!c.paused.includes('adventurer')||
       !W.Core.Registries.cultivationSystems.get(c.active)||!W.Meta.Achievements.has(s,'systemMastery'))
      throw Error('高贵的心灵挑战状态无效：缺少职业者体系');
    c.additional=[...(c.additional||[]),'adventurer'];
    c.paused=c.paused.filter(id=>id!=='adventurer');
    if(!c.paused.length)delete c.paused;
  }
  function perform(s,op,i,arg){
    if(W.Cultivation.Mystic?.frozen(s))return false;
    if(!active(s)||W.Cultivation.ScienceReplay.isolated(s))return false;
    R.assertMutable();
    const x=get(s),o=profile(s,x),before=o.need,level=x.level;
    if(x.heartRun){
      if(op!=='exitHeart'&&op!=='abandonHeart')return false;
      if(op==='exitHeart'){
        M.archive(x);
        x.heart=heartLevel(x.heartRun.seconds);x.carryHeart=true;
        W.Meta.Challenges.noteWin(s.meta.challenges,'advNobleHeart');
      }
      x.heartRun=null;E.invalidate();return true;
    }
    switch(op){
      case 'toggle':
        if(i==='hideOwned'){x.hideOwned=!x.hideOwned;return true;}
        if(i==='autoLearn'||i==='autoSpecial'){
          if(!has(s,24))return false;
          x[i]=!x[i];return true;
        }
        if(i==='smart'){
          if(!smartUnlocked(s,x)||trial(s,2))return false;
          // Freeze the currently active set when handing control to the player.
          x.targets=x.smart?view(s,x).selected.map(row=>row.i):[];
          x.smart=!x.smart;break;
        }
        if(!['godAuto','goddess'].includes(i)||i==='godAuto'&&!x.god||i==='goddess'&&!has(s,22))return false;
        x[i]=!x[i];break;
      case 'mode':
        if(!smartUnlocked(s,x)||trial(s,2)||!validIndex(i,4)||i===3&&!x.god||i===2&&!x.special.includes(4))return false;
        x.mode=i;break;
      case 'target':if(!selectTarget(s,x,view(s),i))return false;break;
      case 'lockRecord':
        if(!validIndex(i,x.history.length))return false;
        x.lockedRecord=x.lockedRecord===x.history[i]?'':x.history[i];break;
      case 'collect':
        if(!smartUnlocked(s,x)||trial(s,2))return false;
        x.targets=[];x.smart=true;
        x.orders=view(s,x).rows.filter(y=>!x.items[y.i]).map(y=>[y.i,1]);
        break;
      case 'clear':if(trial(s,2))return false;x.targets=[];break;
      case 'order':
        if(!x.special.includes(3)||!validIndex(i,25)||!Number.isSafeInteger(arg)||arg<0)return false;
        x.orders=x.orders.filter(p=>p[0]!==i);if(arg)x.orders.push([i,arg]);break;
      case 'rebirth':if(!validIndex(i,6))return false;return rebirth(s,x,i);
      case 'race':
        if(!special(s,x,1,i))return false;
        break;
      case 'special':
        if(!validIndex(i,8)||!special(s,x,i,arg))return false;break;
      case 'trainRace':
        if(!trainable(s,x,i))return false;
        add(x.sssRaces,i);add(x.races,i);
        for(const row of [x.stats.total,x.stats.current])row.ranks[i]=6;
        break;
      case 'job':
        if(!x.jobs.includes(i)||trial(s,0)||x.god&&!canSupplement(s,x,i,o)||!toggle(x.enabled,i,35))return false;
        if(x.god)noteFirstMulti(x,o);
        break;
      case 'buy':
        if(!validIndex(i,90)||!buy(s,x,i))return false;
        check(s,x);E.invalidate();return true;
      case 'queue':
        if(!M.careerUnlocked(x)||!validIndex(i,90)||!toggle(x.queue,i,90))return false;
        break;
      case 'feature':{
        if(!o.featureSlots||!validIndex(i,3))return false;
        // Only replace an active choice. Extra slots may be dormant after a race or job change.
        if(o.feats.includes(i))x.features.splice(x.features.indexOf(i),1);
        else{
          const next=o.feats.slice();
          if(next.length===o.featureSlots)next.shift();
          x.features=[...next,i,...x.features.slice(o.featureSlots).filter(id=>id!==i)];
        }
        break;
      }
      case 'pair':
        if(!x.special.includes(5)||x.god||!validIndex(i,35))return false;
        if(x.freePair.includes(i))toggle(x.freePair,i,2);
        else{
          if(!o.j(i))return false;
          if(x.freePair.length===2||x.freePair.some(n=>!o.j(n)))x.freePair=[];
          if(x.freePair.length&&!profile(s,{...x,freePair:[x.freePair[0],i]}).free)return false;
          x.freePair.push(i);
        }
        break;
      case 'prey':
        if(!o.k(22)||!validIndex(i,25)||!x.items[i]||!toggle(x.prey,i,o.is(2,4)?2:1))return false;break;
      case 'mimic':
        if(!o.k(24)||!validIndex(i,6)||i===x.race||!toggle(x.mimic,i,o.is(2,6)?2:1))return false;break;
      case 'mark':
        if(!o.k(6)||!validIndex(i,25))return false;x.marked=i;break;

      case 'gate':{
        if(!validIndex(i,9))return false;
        const {id,gate:[lv,fee]}=C.challenges[i];
        if(x.level<lv||x.gates.includes(id)||s.activeChallenge)return false;
        x.level=N.add(x.level,-fee);x.exp=0;x.gates.push(id);break;
      }
      case 'promote':if(!promote(s,x))return false;break;
      case 'role':{
        if(!x.god||x.god>=3||!validIndex(i,3)||o.roles.includes(i))return false;
        const leaving=arg===undefined?x.role:arg;
        if(!o.roles.includes(leaving))return false;
        M.archive(x);
        if(x.god===2)x.secondRole=leaving===x.role?o.roles[1]:i;
        if(leaving===x.role)x.role=i;
        break;
      }
      case 'repeat':{
        if(x.god!==4||!['world','release'].includes(i))return false;
        const fee=repeatCost(x,i);
        if(D.cmp(x.mana,fee)<0)return false;
        x.mana=D.sub(x.mana,fee);x[i]++;break;
      }
      case 'heart':
        if(heartBlock(s))return false;
        x.heartRun={seconds:0};E.invalidate();return true;
      default:return false;
    }
    if(!x.god&&x.level===level)x.exp*=profile(s,x).need/before;
    check(s,x);E.invalidate();return true;
  }
  const unlockLevel=stage=>C.monsters.slice(2,15).find(row=>B.eq(stage.threshold,row[3]))?.[1];
  const removes=(s,stage)=>active(s)&&M.unlockProgress(get(s))>=unlockLevel(stage);
  W.Cultivation.Adventurer=Object.freeze({...M,select,reset,restore,goal,complete,perform,settle,inheritance,rebirthLevel,inheritedGrowth,
    canSupplement,trainable,readerRepeat,multiProgress,
    canPurchaseAt,cost,jobPrice,seal,sealPrerequisites,sealFunds,feeFor,removes,unlockLevel,heartBlock,heartResetBlock,restoreHeartMembership,check,restoreMilestones,repeatCost});
}(window.WIS));
