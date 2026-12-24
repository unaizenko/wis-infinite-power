(function defineScienceReplay(W){
  'use strict';
  const D=W.Cultivation.ScienceEconomy;
  const copy=v=>JSON.parse(JSON.stringify(v));
  // Preserve the old payouts at their exact scores. Between them the
  // multipliers grow with log(score + 1), then continue per decade.
  const anchors=[[0,4,1],[100,10,2],[1200,20,4],[20000,40,8],[3000000,70,16],[120000000,100,32]];
  const round=n=>Math.round(n*1e9)/1e9;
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
    const [last,f,v]=anchors[anchors.length-1];
    const digits=String(score);
    const decades=Number.isFinite(n)?Math.log10(n/last):
      digits.length-16+Math.log10(Number(digits.slice(0,16))/last);
    return {factor:round(f+20*decades),speed:round(v+4*decades)};
  }
  const checkpointLevel=limit=>anchors.some(([n])=>n>0&&String(n)===limit);
  // Science Daluo accepts scored replays, but never imports the normal run's
  // basic rebuild bonus or writes challenge levels to the normal run's peak.
  const inChallenge=s=>!!(s.activeChallenge||s.meta?.challenges?.activeChallenge||s.meta?.infinity?.ringChallengeActive);
  const regular=s=>!inChallenge(s)&&!s.meta?.infinity?.daluoPath;
  function locked(s){
    const path=s.meta?.infinity?.daluoPath;
    return inChallenge(s)||!!path&&path!=='science';
  }
  const isolated=s=>!!(s?.cultivation?.systems?.science?.trial||s?.cultivation?.systems?.science?.replay);
  const view=s=>{const main=s.cultivation.systems.science;return main?.replay||main;};
  const initial=peak=>({peak,boundary:'0',best:'0',record:'0',spent:0,enabled:true});
  const unlocked=s=>W.Meta.Achievements.has(s,W.Cultivation.ScienceConfig.replay.unlockAchievementKey);
  function remember(s,x){
    if(x.rebuild&&!x.replaying&&!x.trial&&regular(s)&&BigInt(x.limit)>BigInt(x.rebuild.peak))x.rebuild.peak=x.limit;
  }
  function reset(x,old,kind){
    const a=old.rebuild||initial(old.limit);
    x.rebuild={...a,spent:0,boundary:kind==='challenge'?'0':a.peak};
    if(kind==='infinity'||kind==='outer')x.rebuild.best='0';
    else if(old.archive)x.archive=copy(old.archive);
    if(old.universe||old.returning)x.returning=true;
  }
  function restore(x,old){
    if(!old?.rebuild)return;
    x.rebuild.best=old.rebuild.best;
    if(old.archive)x.archive=copy(old.archive);
  }
  function active(s,x){
    const a=x.rebuild;
    return !!(a?.enabled&&!x.trial&&!x.replay&&unlocked(s)&&
      (a.best!=='0'?!locked(s):regular(s)&&BigInt(x.limit)<BigInt(a.boundary)));
  }
  function speed(s,x){
    if(x.replaying){
      const level=BigInt(x.limit);
      return level<10n**12n?1:level<D.selfGrowth?2:level<10n**50n?4:8;
    }
    return active(s,x)?reward(x.rebuild.best).speed:1;
  }
  // Keep the numeric field for old saves and UI. Retain a decimal companion
  // only when conversion to Number would lose part of a purchase credit.
  const credit=x=>x.creditExact??x.credit;
  function creditView(value){
    const n=Number(value);
    // A fraction just below an integer must never enable a purchase early.
    return Number.isInteger(n)&&D.cmp(value,n)<0?n-n*Number.EPSILON:n;
  }
  function setCredit(x,value){
    x.credit=typeof value==='number'?value:creditView(value);
    if(typeof value==='string'&&D.decimal(x.credit)!==value)x.creditExact=value;
    else delete x.creditExact;
  }
  function capCredit(x,cap){
    if(x.credit!=null&&D.cmp(credit(x),cap)>0)setCredit(x,cap);
  }
  function boost(s,x){
    if(x.replaying){
      if(BigInt(x.limit)<=D.selfGrowth)return 10;
      const B=W.Core.BigNum;
      return B.mul(10,B.pow(B.div(D.project(x.limit),'1e21'),.11));
    }
    if(!active(s,x))return 1;
    return x.rebuild.best==='0'&&x.rebuild.spent>=60?1:reward(x.rebuild.best).factor;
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
      if(x.credit==null||!D.money(x.creditExact)||!Number.isFinite(Number(x.creditExact)))fail();
      // An older client may have spent or capped the numeric balance alone.
      // Never restore its stale companion over the newer transaction.
      if(creditView(x.creditExact)!==x.credit)delete x.creditExact;
    }
    if(nested&&x.credit!=null&&D.cmp(credit(x),1)>0)fail();
    if(nested){
      if(x.replaying!==true||x.ceiling!==undefined||x.rebuild||x.archive||x.replay||x.trial||x.reality||x.remaining||x.universe)fail();
      return;
    }
    if(x.ceiling!==undefined||x.replaying!==undefined)fail();
    if(x.rebuild===undefined)x.rebuild=initial(s&&!regular(s)?'0':x.limit);
    const a=x.rebuild;
    if(!a||![a.peak,a.boundary,a.best,a.record].every(grade)||BigInt(a.boundary)>BigInt(a.peak)||
       BigInt(a.best)>BigInt(a.record)||typeof a.enabled!=='boolean'||
       !Number.isFinite(a.spent)||a.spent<0||a.spent>60)fail();
    if(x.returning!==undefined&&typeof x.returning!=='boolean')fail();
    if(x.replay&&(x.trial||s&&(locked(s)||!unlocked(s))))fail();
    if(x.credit!=null&&D.cmp(credit(x),reward(a.best).speed)>0)fail();
    for(const y of [x.archive,x.replay]){
      if(y===undefined)continue;
      if(!y||y.replay||y.archive)fail();
      // Old saves bounded the run by the main peak. Check that relationship
      // once, before removing the obsolete stop from both live and saved runs.
      if(y.ceiling!==undefined){
        if(y.replaying!==undefined||!grade(y.ceiling)||!grade(y.limit)||BigInt(y.limit)>BigInt(y.ceiling)||
           (y===x.replay?y.ceiling!==a.peak:BigInt(y.ceiling)>BigInt(a.peak)))fail();
        delete y.ceiling;y.replaying=true;
      }
      W.Cultivation.ScienceModel.validate(y,s,true);
    }
    if(x.archive&&!checkpointLevel(x.archive.limit)&&
       (x.archive.limit==='0'||BigInt(x.archive.limit)>BigInt(a.record)))fail();
  }
  function edit(s,main,op){
    if(locked(s)||main.trial||!unlocked(s))return false;
    if(op==='toggle'&&!main.replay){main.rebuild.enabled=!main.rebuild.enabled;
      capCredit(main,speed(s,main));
      return true;}
    if(op==='finish'&&main.replay){
      const level=main.replay.limit,a=main.rebuild;
      if(BigInt(level)>BigInt(a.record))a.record=level;
      if(BigInt(level)>BigInt(a.best))a.best=level;
      checkpoint(main,true);
      delete main.replay;return true;
    }
    if(main.replay||!(op==='start'||op==='resume'&&main.archive))return false;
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
    const run=main.replay;
    if(!run||run.limit==='0'||main.archive&&BigInt(main.archive.limit)>=BigInt(run.limit))return;
    if(settled||checkpointLevel(run.limit))main.archive=copy(run);
  }
  W.Cultivation.ScienceReplay=Object.freeze({reward,locked,isolated,view,initial,unlocked,remember,reset,restore,active,speed,credit,setCredit,capCredit,boost,validate,validateMembership,edit,checkpoint});
}(window.WIS));
