(function defineScienceReplay(W){
  'use strict';
  const D=W.Cultivation.ScienceEconomy;
  const copy=v=>JSON.parse(JSON.stringify(v));
  // Preserve the old payouts at their exact scores. Between them the
  // multipliers grow with log(score + 1), then continue per decade.
  const anchors=[[0,4,1],[100,10,2],[1200,20,4],[20000,40,8],[3000000,70,16],[120000000,100,32]];
  const round=n=>Math.round(n*1e9)/1e9;
  const [last,baseFactor,baseSpeed]=anchors[anchors.length-1];
  const compoundStart=Math.log10(1e21/last);
  const compoundBase=round(baseFactor+20*compoundStart);
  const compoundSpeed=round(baseSpeed+4*compoundStart);
  function scoreDecades(score,n=Number(score)){
    if(Number.isFinite(n))return Math.log10(n/last);
    const H=W.Cultivation.ScienceTier;
    if(H.compact(score)){
      const n=H.digits(score);
      if(n>9007199254740991n)return W.Core.BigNum.log10(H.project(score));
      return Number(n-16n)+Math.log10(Number(score.slice(0,16))/last);
    }
    const digits=String(score);
    return digits.length-16+Math.log10(Number(digits.slice(0,16))/last);
  }
  // Apply the same fractional-decade growth to each rate's own 1e21 base.
  const decadeGrowth=1.08;
  // Above 1e21 the run's cost compensation also tracks the expansion rate.
  const replayTokenExponent=.11+Math.log10(decadeGrowth);
  function compoundGrowth(decades){
    const B=W.Core.BigNum;
    if(B.isDecimal(decades))return B.pow(decadeGrowth,B.sub(decades,compoundStart));
    const extra=decades-compoundStart,growth=decadeGrowth**extra;
    // Check the largest base before rounding any of the three rates.
    return Number.isFinite(compoundBase*growth*1e9)?growth:W.Core.BigNum.pow(decadeGrowth,extra);
  }
  const scaled=(base,growth)=>typeof growth==='number'?round(base*growth):W.Core.BigNum.mul(base,growth);
  function reward(score){
    const n=Number(score);
    for(let i=1;i<anchors.length;i++){
      const [end,factor,speed]=anchors[i];
      if(n>end)continue;
      if(n===end)return {factor,speed};
      const [start,f,v]=anchors[i-1];
      const t=Math.log((n+1)/(start+1))/Math.log((end+1)/(start+1));
      return {factor:round(f+(factor-f)*t),speed:round(v+(speed-v)*t)};
    }
    const decades=scoreDecades(score,n);
    if(decades<=compoundStart)return {factor:round(baseFactor+20*decades),speed:round(baseSpeed+4*decades)};
    const growth=compoundGrowth(decades);
    return {factor:scaled(compoundBase,growth),speed:scaled(compoundSpeed,growth)};
  }
  const checkpointLevel=limit=>anchors.some(([n])=>n>0&&String(n)===limit);
  const challengeKey=s=>s.activeChallenge||s.meta?.challenges?.activeChallenge;
  function outerLocked(s){
    const path=s.meta?.infinity?.daluoPath;
    return !!s.meta?.infinity?.ringChallengeActive||!!path&&path!=='science';
  }
  const basicChallenge=s=>Object.prototype.hasOwnProperty.call(W.Cultivation.ScienceConfig.challengeMap,challengeKey(s));
  // Production bonuses do not allow nested replays or change the main peak.
  const locked=s=>!!challengeKey(s)||outerLocked(s);
  const regular=s=>!locked(s)&&!s.meta?.infinity?.daluoPath;
  const isolated=s=>!!(s?.cultivation?.systems?.science?.trial||s?.cultivation?.systems?.science?.replay);
  const view=s=>{const main=s.cultivation.systems.science;return main?.replay||main;};
  const initial=peak=>({peak,best:'0',record:'0',enabled:true});
  const unlocked=s=>W.Meta.Achievements.has(s,W.Cultivation.ScienceConfig.replay.unlockAchievementKey);
  function remember(s,x){
    if(x.rebuild&&!x.replaying&&!x.trial&&regular(s)&&D.cmp(x.limit,x.rebuild.peak)>0)x.rebuild.peak=x.limit;
  }
  function reset(x,old,kind){
    const a=old.rebuild||initial(old.limit);
    x.rebuild={peak:a.peak,best:a.best,record:a.record,enabled:a.enabled};
    if(kind==='infinity'||kind==='outer')x.rebuild.best='0';
    else if(old.archive)x.archive=copy(old.archive);
    if(old.universe||old.returning)x.returning=true;
  }
  function restore(x,old){
    if(!old?.rebuild)return;
    x.rebuild.best=old.rebuild.best;
    if(old.archive)x.archive=copy(old.archive);
  }
  function bonusAllowed(s,x){
    if(!x.rebuild||x.replay||!unlocked(s)||outerLocked(s))return false;
    return !challengeKey(s)||!x.trial&&basicChallenge(s);
  }
  function rebuilding(s,x){
    const a=x.rebuild;
    return !!(a?.enabled&&a.best==='0'&&bonusAllowed(s,x)&&
      (regular(s)||x.trial||basicChallenge(s)));
  }
  function productionActive(s,x){
    const a=x.rebuild;
    return !!(a?.enabled&&(a.best==='0'?rebuilding(s,x):bonusAllowed(s,x)));
  }
  function hmFactor(s,x){
    return productionActive(s,x)?reward(x.rebuild.best).factor:1;
  }
  const active=(s,x)=>!x.trial&&productionActive(s,x);
  function rawSpeed(s,x){
    if(x.replaying){
      const level=W.Cultivation.ScienceModel.level(x);
      if(level<D.selfGrowth)return level<10n**12n?1:2;
      return scaled(4,compoundGrowth(scoreDecades(x.limit)));
    }
    return active(s,x)?reward(x.rebuild.best).speed:1;
  }
  // Keep both value and slope continuous at 50k. At extreme scores
  // each second still buys more expansion, with a finite rate asymptote.
  // No level cap, clock compression or device-dependent branch.
  function adjustedSpeed(v){
    if(W.Core.BigNum.gte(v,'1e22'))return 100000;
    return W.Core.BigNum.lte(v,50000)?v:round(100000-2500000000/Number(v));
  }
  function speed(s,x){
    const v=rawSpeed(s,x);
    return x.tier===1||W.Cultivation.ScienceTier.compact(x.rebuild?.best)?adjustedSpeed(v):v;
  }
  function enterTier(s,x){
    if(x.tier===1)return;
    x.tier=1;
    // Keep banked whole purchases and fractional credit until the same
    // one-second cap used on speed toggles. Never reset an old meter.
    capCredit(x,speed(s,x));
  }
  // Automation and the UI use the numeric view. Retain a decimal companion
  // only when conversion to Number would lose part of a purchase credit.
  const credit=x=>x.creditExact??x.credit;
  function creditView(value){
    const n=W.Cultivation.ScienceLedger.sparse(value)?Number(D.project(value)):Number(value);
    // Only the numeric view saturates. Purchases and the one-second cap use creditExact.
    if(n===Infinity)return Number.MAX_VALUE;
    // A fraction just below an integer must never enable a purchase early.
    return Number.isInteger(n)&&D.cmp(value,n)<0?n-n*Number.EPSILON:n;
  }
  function setCredit(x,value){
    if(W.Core.BigNum.isDecimal(value))value=D.decimal(value);
    x.credit=typeof value==='number'?value:creditView(value);
    if(typeof value==='string'&&D.decimal(x.credit)!==value)x.creditExact=value;
    else delete x.creditExact;
  }
  function capCredit(x,cap){
    if(x.credit!=null&&D.cmp(credit(x),cap)>0)setCredit(x,cap);
  }
  // Only historical v1/v2 records projected an older cap. The elapsed
  // watermark prevents a historical purchase from being credited again.
  const releasedCap=x=>x.replaying?1:round(baseSpeed+4*scoreDecades(x.rebuild.best));
  function restoreCredit(x,fail){
    const key=x.replaying?'replayCredit':'fullCredit',saved=x[key];
    if(saved===undefined)return;
    if(x.version===3||!saved||x.credit==null||!D.money(saved.amount)||!Number.isFinite(saved.elapsed)||
       saved.elapsed<0||saved.elapsed>x.elapsed)fail();
    // A legacy client can spend credit or refill its balance. Never undo either.
    if(saved.elapsed===x.elapsed&&x.creditExact===undefined&&x.credit===releasedCap(x)){
      if(D.cmp(saved.amount,x.credit)<=0)fail();
      setCredit(x,saved.amount);
    }
    delete x[key];
  }
  function boost(s,x){
    if(x.replaying){
      if(D.cmp(x.limit,D.selfGrowth)<=0)return 10;
      const B=W.Core.BigNum;
      return B.mul(10,B.pow(B.div(D.project(x.limit),'1e21'),replayTokenExponent));
    }
    return x.trial?1:hmFactor(s,x);
  }
  // Membership is restored after the science record (including additional systems).
  function validateMembership(s){
    if(isolated(s)&&!W.Core.Registries.isCultivationActive(s,'science'))
      throw Error('科幻隔离进度缺少生效中的科幻体系');
  }
  function validate(x,s,nested,fail){
    const grade=D.grade;
    if(x.credit!=null&&(!Number.isFinite(x.credit)||x.credit<0))fail();
    if(x.creditExact!==undefined){
      if(x.credit==null||!D.money(x.creditExact))fail();
      if(!W.Cultivation.ScienceLedger.sparse(x.creditExact)&&!Number.isFinite(Number(x.creditExact))&&x.credit!==Number.MAX_VALUE)fail();
      // An older client may have spent or capped the numeric balance alone.
      // Never restore its stale companion over the newer transaction.
      if(creditView(x.creditExact)!==x.credit){
        if(x.version===3)fail();
        delete x.creditExact;
      }
    }
    if(nested){
      if(x.replaying!==true||x.ceiling!==undefined||x.fullCredit!==undefined||x.rebuild||x.archive||x.replay||x.trial||x.reality||x.remaining||x.universe)fail();
      restoreCredit(x,fail);
      if(x.credit!=null&&D.cmp(credit(x),speed(s,x))>0)fail();
      return;
    }
    if(x.ceiling!==undefined||x.replaying!==undefined||x.replayCredit!==undefined)fail();
    const legacy=x.version!==3,missing=x.rebuild===undefined;
    if(missing){
      if(!legacy)fail();
      x.rebuild=initial(s&&!regular(s)?'0':x.limit);
    }
    const a=x.rebuild;
    if(!a||![a.peak,a.best,a.record].every(grade)||D.cmp(a.best,a.record)>0||typeof a.enabled!=='boolean')fail();
    if(legacy&&!missing){
      if(!grade(a.boundary)||D.cmp(a.boundary,a.peak)>0||
         !Number.isFinite(a.spent)||a.spent<0||a.spent>60)fail();
      delete a.boundary;delete a.spent;
    }else if(a.boundary!==undefined||a.spent!==undefined)fail();
    if(x.returning!==undefined&&typeof x.returning!=='boolean')fail();
    if(x.replay&&(x.trial||s&&(locked(s)||!unlocked(s))))fail();
    restoreCredit(x,fail);
    if(x.credit!=null&&D.cmp(credit(x),reward(a.best).speed)>0)fail();
    if((x.tier===1||W.Cultivation.ScienceTier.compact(a.best))&&x.credit!=null&&D.cmp(credit(x),100000)>0)fail();
    for(const y of [x.archive,x.replay]){
      if(y===undefined)continue;
      if(!y||y.replay||y.archive)fail();
      // Old saves bounded the run by the main peak. Check that relationship
      // once, before removing the obsolete stop from both live and saved runs.
      if(y.ceiling!==undefined){
        if(y.replaying!==undefined||!grade(y.ceiling)||!grade(y.limit)||D.cmp(y.limit,y.ceiling)>0||
           (y===x.replay?y.ceiling!==a.peak:D.cmp(y.ceiling,a.peak)>0))fail();
        delete y.ceiling;y.replaying=true;
      }
      W.Cultivation.ScienceModel.validate(y,s,true);
    }
    if(x.archive&&!checkpointLevel(x.archive.limit)&&
       (x.archive.limit==='0'||D.cmp(x.archive.limit,a.record)>0))fail();
  }
  function edit(s,main,op){
    if(op==='toggle'){
      if(!bonusAllowed(s,main))return false;
      main.rebuild.enabled=!main.rebuild.enabled;
      capCredit(main,speed(s,main));
      return true;
    }
    if(locked(s)||main.trial||!unlocked(s))return false;
    if(op==='finish'&&main.replay){
      const level=main.replay.limit,a=main.rebuild;
      if(D.cmp(level,a.record)>0)a.record=level;
      if(D.cmp(level,a.best)>0)a.best=level;
      W.Cultivation.ScienceModel.countEvent(main,'replays');
      checkpoint(main,true);
      delete main.replay;
      if(W.Cultivation.ScienceTier.compact(a.best))capCredit(main,speed(s,main));
      return true;
    }
    if(W.Cultivation.Mystic?.frozen(s)||W.Cultivation.Adventurer?.inHeart(s)||main.replay||!(op==='start'||op==='resume'&&main.archive))return false;
    const run=op==='start'?W.Cultivation.ScienceModel.fresh():copy(main.archive);
    delete run.rebuild;
    delete run.ceiling; // The source archive is validated separately on commit.
    run.replaying=true;
    run.milestoneLevel=main.milestoneLevel;
    if(op==='start')run.prefs=copy(main.prefs);
    run.learned=main.learned.slice();
    main.replay=run;return true;
  }
  function checkpoint(main,settled=false){
    const run=main.replay,archive=main.archive;
    if(!run||run.limit==='0'||!settled&&!checkpointLevel(run.limit))return;
    if(archive&&D.cmp(archive.limit,run.limit)>0)return;
    // A resumed run can bank more credit without gaining a level.
    if(archive?.limit===run.limit&&(!settled||D.cmp(credit(run)??0,credit(archive)??1)<=0))return;
    main.archive=copy(run);
  }
  W.Cultivation.ScienceReplay=Object.freeze({reward,locked,isolated,view,initial,unlocked,remember,reset,restore,bonusAllowed,rebuilding,hmFactor,active,speed,adjustedSpeed,enterTier,credit,setCredit,capCredit,boost,validate,validateMembership,edit,checkpoint});
}(window.WIS));
