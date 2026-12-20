(function defineScienceReplay(W){
  'use strict';
  const D=W.Cultivation.ScienceEconomy;
  const copy=v=>JSON.parse(JSON.stringify(v));
  const tiers=[[0,4,1],[100,10,2],[1200,20,4],[20000,40,8],[3000000,70,16],[120000000,100,32]];
  function tier(best){
    for(let i=tiers.length-1;i>=0;i--)if(BigInt(best)>=BigInt(tiers[i][0]))return tiers[i];
    return tiers[0];
  }
  const locked=s=>!!(s.activeChallenge||s.meta?.challenges?.activeChallenge||s.meta?.infinity?.ringChallengeActive||s.meta?.infinity?.daluoPath);
  const isolated=s=>!!(s?.cultivation?.systems?.science?.trial||s?.cultivation?.systems?.science?.replay);
  const view=s=>{const main=s.cultivation.systems.science;return main?.replay||main;};
  const initial=peak=>({peak,boundary:'0',best:'0',record:'0',spent:0,enabled:true});
  const unlocked=s=>W.Meta.Achievements.has(s,W.Cultivation.ScienceConfig.replay.unlockAchievementKey);
  function remember(s,x){
    if(x.rebuild&&!x.ceiling&&!x.trial&&!locked(s)&&BigInt(x.limit)>BigInt(x.rebuild.peak))x.rebuild.peak=x.limit;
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
    return !!(a?.enabled&&!x.trial&&!x.replay&&unlocked(s)&&BigInt(x.limit)<BigInt(a.boundary)&&!locked(s));
  }
  function speed(s,x){
    return active(s,x)?tier(x.rebuild.best)[2]:1;
  }
  function boost(s,x){
    if(x.ceiling)return 10;
    return active(s,x)&&x.rebuild.spent<60?tier(x.rebuild.best)[1]:1;
  }
  function validate(x,s,nested,fail){
    const grade=v=>typeof v==='string'&&/^(0|[1-9]\d{0,180})$/.test(v)&&BigInt(v)<=10n**180n;
    if(x.credit!=null&&(!Number.isFinite(x.credit)||x.credit<0||x.credit>32))fail();
    if(nested){
      if(!grade(x.ceiling)||BigInt(x.limit)>BigInt(x.ceiling)||x.rebuild||x.archive||x.replay||x.trial||x.reality||x.remaining||x.universe)fail();
      return;
    }
    if(x.ceiling!==undefined)fail();
    if(x.rebuild===undefined)x.rebuild=initial(s&&locked(s)?'0':x.limit);
    const a=x.rebuild;
    if(!a||![a.peak,a.boundary,a.best,a.record].every(grade)||BigInt(a.boundary)>BigInt(a.peak)||
       BigInt(a.record)>BigInt(a.peak)||BigInt(a.best)>BigInt(a.record)||typeof a.enabled!=='boolean'||
       !Number.isFinite(a.spent)||a.spent<0||a.spent>60)fail();
    if(x.returning!==undefined&&typeof x.returning!=='boolean')fail();
    if(x.replay&&(x.trial||s&&(locked(s)||!unlocked(s))))fail();
    if(x.replay&&x.replay.ceiling!==a.peak)fail();
    for(const y of [x.archive,x.replay]){
      if(y===undefined)continue;
      if(!y||y.replay||y.archive||BigInt(y.ceiling)>BigInt(a.peak))fail();
      W.Cultivation.ScienceModel.validate(y,s,true);
    }
    if(x.archive&&!tiers.slice(1).some(([n])=>String(n)===x.archive.limit))fail();
  }
  function edit(s,main,op){
    if(locked(s)||main.trial||!unlocked(s))return false;
    if(op==='toggle'&&!main.replay){main.rebuild.enabled=!main.rebuild.enabled;
      if(main.credit!=null)main.credit=Math.min(main.credit,speed(s,main));
      return true;}
    if(op==='finish'&&main.replay){
      const level=main.replay.limit,a=main.rebuild;
      if(BigInt(level)>BigInt(a.record))a.record=level;
      if(BigInt(level)>BigInt(a.best))a.best=level;
      delete main.replay;return true;
    }
    if(main.rebuild.peak==='0'||main.replay||!(op==='start'||op==='resume'&&main.archive))return false;
    const run=op==='start'?W.Cultivation.ScienceModel.fresh():copy(main.archive);
    delete run.rebuild;
    run.ceiling=main.rebuild.peak;
    if(op==='start'){
      run.prefs=copy(main.prefs);
      for(const key of ['acc','joules','power','expand'])run.prefs.auto[key]=true;
    }
    run.learned=main.learned.slice();
    main.replay=run;return true;
  }
  function checkpoint(main){
    const run=main.replay;
    if(!run||main.archive&&BigInt(main.archive.limit)>=BigInt(run.limit))return;
    if(tiers.slice(1).some(([n])=>String(n)===run.limit))main.archive=copy(run);
  }
  W.Cultivation.ScienceReplay=Object.freeze({tiers,tier,locked,isolated,view,initial,unlocked,remember,reset,restore,active,speed,boost,validate,edit,checkpoint});
}(window.WIS));
