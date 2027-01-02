(function definePathStatistics(W){
  'use strict';
  const {MartialConfig:K,Xiuzhen:X,ImmortalLogic:L}=W.Cultivation;
  const choices=['immortal','martial'];
  const counts=['immortalChoices','martialChoices','scatter','rebirth','heart'];
  const fields=W.Core.State.fieldGroups['cultivation.systems.immortal.abilities'];
  const spells=L.getAbilityIds().map(id=>[id,fields.includes(id+'Level')?id+'Level':id+'Unlocked']);
  const challenges=Object.entries(W.Core.Config.challenges).filter(([,c])=>choices.includes(c.system));
  const achievements=W.Meta.Achievements.pathCatalog();
  const known=s=>achievements.filter(a=>s.meta.achievements[a.key]).map(a=>a.key);
  const empty=()=>({immortalChoices:0,martialChoices:0,scatter:0,rebirth:0,heart:0,
    realm:0,xiuzhen:0,root:0,immortalStage:0,martialStage:0,immortal:{},martial:{},arts:[],wins:[],partial:false});
  const selected=(s,id)=>s.cultivation.active===id||s.cultivation.additional?.includes(id)||s.cultivation.paused?.includes(id);
  function initial(s){
    const total=empty(),current=empty(),prior=known(s);
    const im=s.cultivation.systems.immortal,ma=s.cultivation.systems.martial;
    current.immortalChoices=Number(!!selected(s,'immortal'));
    current.martialChoices=Number(!!selected(s,'martial'));
    total.immortalChoices=Math.max(current.immortalChoices,s.immortalSelectionCount||0);
    total.martialChoices=current.martialChoices;
    // The first scatter after a rebirth starts above its granted effect.
    // A retained scatter can also predate the latest rebirth.
    const scatter=s.scatterRebuildLevel||0;
    current.scatter=total.scatter=scatter?Math.max(1,scatter-(s.reincarnationEffectLevel||0)):0;
    // Mahayana may have granted all three effect levels without a single reset.
    if(s.reincarnationLevel<3||!s.meta.achievements.mahayana&&s.advancedRealmLevel<5)
      current.rebirth=total.rebirth=s.reincarnationLevel||0;
    const evidence=prior.length||total.immortalChoices||total.martialChoices||total.scatter||total.rebirth||
      s.lifetimeHighestCultivationRealmLevel||s.permanentRootLevel||im.xiuzhen?.lifetimeHighestRealm||
      Object.keys(im.history.manualAbilities).length||Object.keys(ma.abilities).length||ma.history||
      s.meta.statistics.martialHistory||challenges.some(([id])=>s.challengeCompletions[id]);
    total.partial=current.partial=!!evidence;
    return {total,current,prior};
  }
  // Observe on a detached row. Archiving before an action destroys levels
  // preserves both manual and automatic purchases without granting them back.
  function observe(s,row,lifetime){
    const im=s.cultivation.systems.immortal,ma=s.cultivation.systems.martial,n=im.xiuzhen;
    const immortal={...row.immortal},martial={...row.martial};
    for(const [id,key] of spells){
      const value=Math.max(Number(im.abilities[key])||0,lifetime&&im.history.manualAbilities[key]===true?1:0);
      if(value)immortal[id]=Math.max(value,immortal[id]||0);
    }
    for(const {key} of K.abilities){
      const value=Math.max(ma.abilities[key]||0,lifetime&&ma.history?.unlockedAbilities[key]?1:0);
      if(value)martial[key]=Math.max(value,martial[key]||0);
    }
    const arts=new Set(row.arts),wins=new Set(row.wins);
    for(const {key} of X.abilities)if(n.abilities[key]||lifetime&&n.history.abilities[key])arts.add(key);
    for(const [id] of challenges)if(s.challengeCompletions[id]>0)wins.add(id);
    if(lifetime){
      if(s.meta.achievements.martialSingleUniverse)martial.fiveRealms=1;
      if(s.meta.achievements.martialOtherShore)martial.daoAncestor=1;
    }
    const realm=Math.max(row.realm,W.Cultivation.Immortal.realmLevel(s),s.currentRebirthHighestCultivationRealmLevel||0,
      lifetime?s.lifetimeHighestCultivationRealmLevel||0:0,lifetime?im.history.manualRealmLevel||0:0);
    const xiuzhen=Math.max(row.xiuzhen,lifetime?X.lifetimeRealmLevel(n):n.realm);
    // A fifth step or Road's End qualifies for promotion. The actual high
    // order is a shared value, so require this path's own progress too.
    const high=s.meta.highMultiverse?.order!=='0'&&!!s.meta.highMultiverse?.order;
    const immortalStage=Math.max(row.immortalStage,xiuzhen>=17?4:
      xiuzhen>=13||high&&n.realm>=12?3:xiuzhen>=11?2:xiuzhen>=7?1:0);
    const martialStage=Math.max(row.martialStage,martial.beyondDao?4:
      martial.selfTransformation||martial.sacrificeDao||high&&ma.abilities.roadEnd?3:
      martial.daoAncestor||martial.leafHeaven||martial.roadEnd?2:martial.fiveRealms?1:0);
    return {...row,immortal,martial,arts:[...arts],wins:[...wins],realm,xiuzhen,immortalStage,martialStage,
      root:Math.max(row.root,s.permanentRootLevel||0)};
  }
  function view(s,current){
    const data=s.meta.statistics.pathProgress||initial(s);
    const row=observe(s,current?data.current:data.total,!current);
    row.achievements=known(s).filter(key=>!current||!data.prior.includes(key));
    return row;
  }
  // Sparse saves sort object keys. Rebuild the same order on archive and
  // load so a save round trip preserves the exact session checkpoint.
  function ordered(row){
    const result=empty();
    for(const key of Object.keys(result))result[key]=row[key];
    for(const k of choices)result[k]=Object.fromEntries(Object.entries(row[k]).sort(([a],[b])=>a<b?-1:a>b?1:0));
    return result;
  }
  function archive(s,infinity=false){
    const prior=s.meta.statistics.pathProgress||initial(s);
    if(!s.meta.statistics.pathProgress&&!prior.total.partial)return;
    return {total:ordered(observe(s,prior.total,true)),current:infinity?empty():ordered(observe(s,prior.current,false)),
      prior:infinity?known(s):prior.prior.slice()};
  }
  function increment(data,key){
    if(!counts.includes(key)||!Number.isSafeInteger(data.total[key]+1))throw Error('仙武统计次数无效');
    return {...data,total:{...data.total,[key]:data.total[key]+1},current:{...data.current,[key]:data.current[key]+1}};
  }
  function count(s,key){
    const stats=s.meta.statistics;
    const pathProgress=increment(stats.pathProgress||initial(s),key);
    s.meta={...s.meta,statistics:{...stats,pathProgress}};
  }
  function validate(data){
    const check=ok=>{if(!ok)throw Error('仙武统计记录无效');};
    const object=v=>v&&typeof v==='object'&&!Array.isArray(v);
    const ids=(v,list)=>Array.isArray(v)&&v.length<=list.length&&new Set(v).size===v.length&&v.every(id=>list.includes(id));
    const uint=(v,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(v)&&v>=0&&v<=max;
    check(object(data)&&ids(data.prior,achievements.map(a=>a.key)));
    const {total,current}=data;
    for(const row of [total,current]){
      check(object(row)&&typeof row.partial==='boolean'&&counts.every(key=>uint(row[key]))&&
        uint(row.immortalStage,4)&&uint(row.martialStage,4)&&uint(row.realm,W.Core.Config.realms.length+3)&&uint(row.xiuzhen,X.realms.length)&&uint(row.root,3));
      check(ids(row.arts,X.abilities.map(a=>a.key))&&ids(row.wins,challenges.map(([id])=>id)));
      // Empty dictionaries are omitted by the sparse file writer.
      for(const k of choices)if(row[k]===undefined)row[k]={};
      check(object(row.immortal)&&object(row.martial));
      for(const [id,n] of Object.entries(row.immortal))check(spells.some(([key])=>key===id)&&uint(n)&&n>0);
      for(const [id,n] of Object.entries(row.martial))check(K.abilities.some(a=>a.key===id&&uint(n,a.maxLevel)&&n>0));
    }
    for(const k of [...counts,'realm','xiuzhen','root','immortalStage','martialStage'])check(current[k]<=total[k]);
    for(const k of ['arts','wins'])check(current[k].every(id=>total[k].includes(id)));
    for(const k of choices)for(const [id,n] of Object.entries(current[k]))check(n<=total[k][id]);
    return {total:ordered(total),current:ordered(current),prior:data.prior};
  }
  W.Cultivation.PathStatistics=Object.freeze({spells,challenges,achievements,view,archive,initial,increment,count,validate});
})(window.WIS);
