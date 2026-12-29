(function defineProgressGoal(WIS) {
  "use strict";
  // One short hint from confirmed state. No timers, mutations or DOM reads.
  const {Config,Registries,BigNum:B}=WIS.Core;
  const {Achievements:A,BigNumbers:N,Infinity:I,InfinityConfig:C,HighMultiverse:H}=WIS.Meta;
  const {Martial:M,Xiuzhen:X,Adventurer:V,Science:S,ScienceUniverse:U}=WIS.Cultivation;
  const martial=new Map(WIS.Cultivation.MartialConfig.abilities.map(a=>[a.key,a]));
  const threeCorpses=Object.keys(Config.challenges).filter(key=>Config.challenges[key].threeCorpseOrder)
    .sort((a,b)=>Config.challenges[a].threeCorpseOrder-Config.challenges[b].threeCorpseOrder);
  const research=WIS.Cultivation.ScienceConfig.byId;
  // Limit hints to the final engineering projects and their direct entry research.
  const engineering=["E3",...research.E3[2],...research.E3[2].flatMap(id=>research[id][2])];
  const names={C1:"单体宇宙",C5:"多元宇宙",C6:"高阶多元",C8:"无限盒子"};
  const action=(text,tab,selector)=>({text,page:"actions",tab,selector});
  const system=(text,id,selector,tab)=>({text,page:"cultivation",system:id,selector,tab});
  const challenge=(text,key)=>({text,page:"challenges",challenge:key,selector:'[data-challenge-key="'+key+'"]'});
  const train=text=>action(text,"ordinary-actions",".training-row");
  const promote=text=>action(text,"infinity","#high-multiverse-upgrade");
  const choose=text=>({text,page:"cultivation",selector:"#system-tools"});

  // Card labels are independent of the page's lazy mounting and hidden notes.
  const targets={
    sciEmpire:"上限器 20k 级，攒够 3 种首件进度",
    sciForest:"上限器550k，锻炼或基因≥"+WIS.Cultivation.ScienceConfig.forestTarget,
    sciAnswer:"上限器3M、T2、P14、信标1.5k",
    mysticQuest0:"Ⅴ阶、10 本普通书并点烛",mysticQuest1:"取得 3 种原理",
    mysticQuest2:"炉Ⅲ、秘火及另 2 种原理",mysticQuest3:"完成授玺",
    mysticQuest4:"引星且 5 项达 18 阶",mysticQuest5:"完环且战力≥1e100",
    advQuest0:"达到 100 级",advQuest1:"达到 201 级",advQuest2:"达到 301 级",
    advQuest3:"讨伐迷宫幼蛛至 201 级",advQuest4:"主动转生后升至 301 级",advQuest5:"达到 501 级",
    advQuest6:"1000 级，击败霜巨人王 100 只",advQuest7:"等级上限突破至 3000",advQuest8:"战力≥3e68，击败创世残骸 100 只",
    martialDragon:"解锁化龙九变 1 级",martialDragonless:"退出时按当前心结算",
    martialStealHeaven:"心达到 30",martialHeartIntent:"心达到 40",
    martialIntentQi:"气 ≥100、J ≥1e9",martialQiPower:"查看气、体、J 和战力要求",
    martialMeridians:"气、体 ≥500，心 ≥120",martialAutumn:"查看体、心、J 和战力要求",
    mortalTransformation:"重回炼气道·化神",yinVoidYangReal:"重回第一步·问鼎",
    heavenlyFiveDeclines:"元力 ≥1e20，J 和战力 ≥3e68",
    qiRefiningHundredThousandYears:"达到 10 万层，退出结算",
    daluoCultivation:"抵达无限盒子",infinityRing:"重回单体宇宙",infinityFast:"5 秒内重回宇宙结构"
  };
  function challengeGoal(s,key) {
    const d=Config.challenges[key];
    if(!d)return "";
    if(key==="qiRefiningHundredThousandYears"&&s.currentQiLayer>=d.targetQiLayer)return "已达标，可继续修炼或退出结算";
    if(targets[key])return targets[key];
    if(d.targetMartialPower)return "当前战力≥"+String(d.targetMartialPower).replace("e+","e");
    if(d.targetAdvancedRealmLevel)return "抵达"+Config.realms[d.targetAdvancedRealmLevel-1].name;
    if(d.targetG)return "达到 G"+d.targetG;
    if(d.targetTree)return "完成 TREE("+d.targetTree+")";
    const stages=d.requiredScaleIndices;
    const index=stages?stages[Math.min(s.challengeCompletions[key]||0,stages.length-1)]:
      d.requiredScaleIndex??d.targetMartialScale;
    if(index!=null)return (d.requiresJAndPower?"J 和战力均达到":"达到")+Config.scales[index].name;
    return d.goal?.replace(/。$/,"")||"";
  }
  function activeChallenge(s) {
    const sc=s.cultivation.systems.science,inf=I.get(s);
    const mx=s.cultivation.systems.mystic;
    if(mx?.reading)return system("万象归一 · 查看收益或退出结算","mystic",'#mystic-progress [data-challenge-key="mysticRead"]',0);
    if(mx?.trial>=0){
      const {Mystic, MysticConfig}=WIS.Cultivation;
      const goal=Mystic.trialGoal(Mystic.trial(mx))?"已达标，可确认完成":
        ["重新进入多元","升至 N⁹","达到 N²⁵ 且回读五卷","查看回读、阶位与库存要求"][mx.trial];
      return system(MysticConfig.trials[mx.trial][0]+" · "+goal,"mystic",
        '#mystic-progress [data-challenge-key="mysticTest'+mx.trial+'"]',0);
    }
    if(s.cultivation.systems.adventurer?.heartRun)return challenge("高贵的心灵 · 查看等级与结算","advNobleHeart");
    if(sc?.replay)return challenge("文明重演 · 查看进度与结算",WIS.Cultivation.ScienceConfig.replay.id);
    if(sc?.trial){
      const trial=WIS.Cultivation.RealityConfig.trials[sc.trial.id];
      return system(trial[0].split("\n")[0]+" · "+trial[2],"science","#reality-advance","reality");
    }
    const key=s.activeChallenge||(inf.daluoPath?"daluoCultivation":inf.ringChallengeActive?"infinityRing":null);
    if(!key)return null;
    const d=Config.challenges[key];
    if(!d)return null;
    if(key==="daluoCultivation"&&!s.cultivation.active)return choose("大罗兼修 · 选择本次修行体系");
    const goal=challengeGoal(s,key);
    return challenge(d.name+" · "+(goal&&goal.length<=20?goal:"查看挑战目标"),key);
  }

  function upgradeNeed(gate,key) {
    const name=C.nodes[key].name;
    return "需"+(name.includes(names[gate])?"强化":name)+" "+key;
  }
  // C prices are whole points up to 1e9. Only balances with tails need the full ledger.
  function pointGap(s,price) {
    const inf=I.get(s),amount=WIS.Core.Amount;
    if(inf.pointsResidual?.length&&amount?.enabled()){
      const balance=I.quantity(s);
      return amount.compare(balance,price)>=0?0:B.toNumber(amount.project(amount.subtract(price,balance)),0);
    }
    return B.lt(inf.points,price)?price-B.toNumber(inf.points,0):0;
  }
  function toInfinity(s,gate,gap) {
    const n=N.get(s),inf=I.get(s),price=C.nodes.C1.price;
    // Some old saves reached a higher scale before their first rebirth.
    // Preserve the required node and name the step the link actually opens.
    const prefix=gate!=="C1"?names[gate]+upgradeNeed(gate,gate)+" · ":
      inf.upgradesUnlocked?"C1 "+(price-gap)+"/"+price+" 点 · ":"";
    if(!n.unlocked&&(!A.has(s,"trueScale14")||!N.isUnlocked(s))){
      if(!A.has(s,"trueScale14"))return train(prefix?prefix+"单次锻炼≥3e68 战力":"真宇宙结构 · 单次锻炼获得 3e68 战力");
      return train(prefix?prefix+"当前战力达到 1e100":"当前战力达到 1e100 开启大数");
    }
    if(n.fractalLevel<5){
      const level=n.fractalLevel+1;
      const label=prefix?prefix+"分形升至 "+level+" 级":"大数 · 强化分形 "+level+"/5";
      return action(label,"big-number","#buy-fractal-"+level);
    }
    if(!N.treeUnlocked(s)){
      if(N.rankCompare(n.gIndex,64)>=0)return train((prefix||"达成古戈尔 · ")+"战力达到 1e100");
      return action(prefix+"推进至 G64 · 开启大数·树","big-number","#super-fractal-panel");
    }
    if(N.rankCompare(n.tree.rank,C.minimumTree)<0){
      const running=n.tree.phase==="super";
      return action(prefix+(running?"完成 TREE(3) 超构造":"推进 TREE(3) · 查看超构造"),
        "tree",running?"#tree-super":"#tree-entry");
    }
    return action(prefix+"TREE(3) 已达成 · 查看转生收益","infinity","#infinity-gain");
  }

  function upgrade(s,gate,format) {
    // C5 also requires C2 → C3 → C4. Follow the actual branch, not a suggested build.
    let key=gate;
    while(C.nodes[key].prerequisites.length){
      const parent=C.nodes[key].prerequisites[0];
      if(I.has(s,parent))break;
      key=parent;
    }
    const node=C.nodes[key];
    const gap=pointGap(s,node.price);
    if(gap){
      const count=String(gap).replace(/\B(?=(\d{3})+(?!\d))/g,",");
      return {text:names[gate]+" · "+key+" 还差 "+count+" 点",node:key};
    }
    const need=upgradeNeed(gate,key);
    return {text:names[gate]+" · "+need+"（"+format(node.price,0)+" 点）",node:key};
  }
  function immortal(s) {
    if(!X.unlocked(s)){
      if(A.has(s,"qiPathComplete"))return challenge("仙道 · 完成化凡，开启修真道","mortalTransformation");
      const next=!s.qiRefiningUnlocked?["炼气","qi-refining"]:!s.foundationUnlocked?["筑基","foundation"]:
        !s.goldenCoreUnlocked?["结丹","golden-core"]:null;
      const realm=Config.realms[s.advancedRealmLevel];
      if(!next&&realm?.key==="daoAncestor"&&!s.challengeCompletions.severSelfCorpse){
        if(!s.threeCorpseChallengesUnlocked)
          return system("仙道 · 解锁斩三尸","immortal","#sever-three-corpses-ability","abilities");
        const key=threeCorpses.find(k=>!s.challengeCompletions[k]);
        if(key)return challenge("仙道 · 完成"+Config.challenges[key].name,key);
      }
      if(next||realm){
        const [name,slug]=next||[realm.name,realm.slug];
        return system("炼气道 · 突破"+name,"immortal","#"+slug+"-stage","realms");
      }
      return system("仙道 · 查看炼气道境界","immortal","#immortal-realms-panel","realms");
    }
    const d=X.realms[X.get(s).realm];
    if(!d)return null;
    if(d.level===4&&!s.challengeCompletions.yinVoidYangReal)return challenge("修真道 · 完成阴虚阳实","yinVoidYangReal");
    if(d.level===7&&!s.challengeCompletions.heavenlyFiveDeclines)return challenge("单体宇宙 · 完成天人五衰","heavenlyFiveDeclines");
    const order=X.firstOrderGate(s,d);
    if(order&&!order.met)return promote(d.name+" · 先升至 "+H.symbol(String(order.minimum)));
    return system("修真道 · 突破"+d.name,"immortal","#xiuzhen-realm-"+d.level,"realms");
  }
  function martialPath(s,gate) {
    if(gate==="C1"&&M.emperorPurchased(s)&&!s.challengeCompletions.martialEmperor)
      return challenge("单体宇宙 · 完成大帝劫挑战","martialEmperor");
    let key=gate==="C1"?(s.challengeCompletions.martialEmperor?"fiveRealms":"emperorTribulation"):
      gate==="C5"?"daoAncestor":gate==="C6"?"roadEnd":"beyondDao";
    // Only follow the chosen breakthrough's prerequisite chain, never rank all abilities.
    while(true){
      const predecessor=martial.get(key).prerequisites.find(k=>!M.abilityLevel(s,k));
      if(!predecessor)break;
      key=predecessor;
    }
    if(key==="immortalPlatform"&&M.abilityLevel(s,"dragonTransform")<9)key="dragonTransform";
    const d=martial.get(key),order=M.firstOrderMinimum(s,key);
    if(order&&BigInt(H.get(s).order)<BigInt(order))return promote(d.name+" · 先升至 "+H.symbol(String(order)));
    if(key==="beyondDao"&&!I.has(s,"C8"))return null;
    return system("秘境流 · "+(key==="dragonTransform"?"化龙九变升至 9 级":"解锁"+d.name),"martial","#martial-ability-"+key,d.family);
  }

  function researchStep(s,ids) {
    const x=S.get(s),D=WIS.Cultivation.ScienceEconomy;
    let waiting,ready;
    for(const id of ids){
      if(x.tech[id]||!research[id][2].every(dep=>x.tech[dep])||S.reason(s,x,id))continue;
      if(D.cmp(x.token,D.price(x,id))>=0){ready=id;break;}
      if(!waiting)waiting=id;
    }
    const id=ready||waiting;
    if(!id)return null;
    const label=ready?"研发 "+id+" "+research[id][1]:"为 "+id+" 积累 Token";
    return system("单体宇宙 · "+label,"science",'[data-science-tech="'+id+'"]',id[0]==="E"?"space":id[0]);
  }

  // Only follow the deeper E3 dependencies when the player asks for details.
  function engineeringEntry(s) {
    const ids=new Set(["E3"]);
    for(const id of ids)for(const dep of research[id][2])ids.add(dep);
    return researchStep(s,ids)||action("查看 Token 累加器","ordinary-actions",'#science-actions [data-device="acc"]');
  }

  function science(s,gate) {
    if(gate!=="C1"){
      const next=gate==="C5"?"进入多元宇宙":gate==="C6"?"进入高阶多元":"查看造盒条件";
      return system("现实操纵 · "+next,"science","#reality-advance","reality");
    }
    if(!S.get(s).tech.E3)return researchStep(s,engineering)||{text:"单体宇宙 · 查看 E3 研发条件",details:"science"};
    return system("单体宇宙 · 创建需 1e49 可用 Token","science","#science-universe","space");
  }
  function adventurer(s) {
    const x=V.get(s);
    if(x.god){
      if(x.god===3&&BigInt(H.get(s).order)<99n)return promote("创世神 · 先升至 N⁹⁹");
      return system("职业者 · 晋升"+["","上位神","主神","创世神"][x.god],"adventurer","#adventurer-promotion",1);
    }
    if(x.level>=8000)return system("单体宇宙 · 查看登神仪式","adventurer","#adventurer-special-7",4);
    if(x.level>=WIS.Cultivation.AdventurerConfig.special[4][1]&&!x.special.includes(4))
      return system("职业者 · 查看世界树的幼苗","adventurer","#adventurer-special-4",4);
    if(x.level===x.cap&&x.special.includes(4)){
      if(x.smart&&x.mode!==2&&V.smartUnlocked(s,x))
        return {...system("职业者 · 培育金苹果突破等级上限","adventurer","#adventurer-cultivate",3),focusControl:true};
      return {text:"职业者 · 查看金苹果培育进度",details:"apple"};
    }
    return action("职业者 · 讨伐升级至 "+Math.min(x.cap,8000)+" 级","ordinary-actions","#adventurer-actions .adv-action");
  }
  function mystic(s) {
    const x=s.cultivation.systems.mystic,cfg=WIS.Cultivation.MysticConfig;
    const open=(label,key,tab=4)=>system("神秘学 · "+label,"mystic",'#mystic-progress [data-mystic="'+key+'"]',tab);
    if(x.birth<0)return system("神秘学 · 选择初本","mystic","#mystic-progress .mys-origins",0);
    const ritual=cfg.rituals[x.ritual];
    if(ritual)return open("准备"+ritual.name,"ritual",2);
    const w=x.world,first=cfg.world[0],total=cfg.world.length;
    const reread=id=>open("回读"+WIS.Cultivation.Mystic.name(id),"reread"+id);
    if(w.stage===4)return afterBox(s);
    if(!w.stage)return open("完成创世","create");
    if(w.stage===2){
      if(!w.books.includes(0))return open("研究《"+first.name+"》","world0");
      if(!w.redone.includes(0))return reread(0);
      return open("开通高阶多元","high");
    }
    if(w.stage===3&&BigInt(H.get(s).order)<99n){
      const order=Number(H.get(s).order),M=WIS.Cultivation.Mystic;
      // The eight volumes unlock at different orders. Share one read-only view.
      let view;
      for(const book of cfg.world){
        const id=book.id,owned=w.books.includes(id);
        if(w.redone.includes(id)||(owned?book.order>order:!x.books.includes(108+id)))continue;
        if(!view)view=M.view(s);
        if(!M.worldQuote(view,owned?"reread":"world",id).error)
          return owned?reread(id):open("研究《"+book.name+"》","world"+id);
      }
      return open("升至 "+H.symbol(String(order+1)),"promote");
    }
    const need=w.stage===1?4:total;
    if(w.books.length<need){
      // Prefer a missing volume with its corresponding grand book already learned.
      const unread=r=>!w.books.includes(r.id);
      const book=cfg.world.find(r=>unread(r)&&x.books.includes(108+r.id))||cfg.world.find(unread);
      return open("研究世界卷 "+w.books.length+"/"+need,"world"+book.id);
    }
    if(w.stage===1)return open("进入多元宇宙","multi");
    const next=cfg.world.find(r=>!w.redone.includes(r.id));
    if(next)return reread(next.id);
    return open("将书写入其自身","box");
  }

  function pathFor(s,gate,preferred) {
    // In a joint run only guide a path that has reached the relevant stage.
    const active=s.cultivation.active;
    if(!s.cultivation.additional?.length)return active;
    const ready=id=>{
      if(!Registries.isCultivationActive(s,id))return false;
      if(gate==="C1")return true;
      const stage=gate==="C5"?1:gate==="C6"?2:3;
      if(id==="immortal")return X.get(s).realm>=[0,7,11,12][stage];
      if(id==="martial")return M.abilityLevel(s,["","fiveRealms","daoAncestor","roadEnd"][stage])>0;
      if(id==="mystic")return WIS.Cultivation.Mystic.stage(s)>=stage;
      if(id==="science")return stage===3?U.high(s):U.stage(s)>=stage;
      return V.stage(s)>=stage;
    };
    if(preferred&&ready(preferred))return preferred;
    return ready(active)?active:s.cultivation.additional.find(ready)||active;
  }
  function afterBox(s) {
    const paths=A.singleUniverseCount(s),total=C.daluoPaths.length,done=I.get(s).daluoVictories.length;
    const label=paths<total?"体系精通 "+paths+"/"+total:
      !A.has(s,"dualCultivation")?"查看兼修条件":done<total?"大罗兼修 "+done+"/"+total:"已完成";
    return {text:"最高量级 · "+label,details:"box"};
  }
  function resolve(s,gate,preferred,format) {
    return activeChallenge(s)||progression(s,gate,preferred,format);
  }
  function progression(s,gate,preferred,format) {
    if(gate==="box")return afterBox(s);
    if(!gate)return null;
    const path=pathFor(s,gate,preferred);
    const emperor=gate==="C1"&&path==="martial"&&(M.emperorPurchased(s)||s.challengeCompletions.martialEmperor);
    // The last upgrade alone cannot replace a required first-time order.
    if(gate==="C8"&&I.has(s,"C6")&&!I.has(s,gate)){
      if(path==="immortal"){
        const next=X.realms[X.get(s).realm];
        if(next&&(next.upgrade!==gate||X.firstOrderGate(s,next)?.met===false))return immortal(s);
      }else if(path==="martial"){
        const next=martialPath(s,gate);
        if(next)return next;
      }else if(BigInt(H.get(s).order)<99n){
        if(path==="mystic")return mystic(s);
        if(path==="adventurer")return promote("创世神 · 先升至 N⁹⁹");
        if(path==="science")return system("现实操纵 · 先升至 N⁹⁹","science","#reality-advance","reality");
      }
    }
    if(!I.has(s,gate)&&!emperor){
      const inf=I.get(s);
      const gap=gate==="C1"&&inf.upgradesUnlocked?pointGap(s,C.nodes.C1.price):0;
      if(!inf.upgradesUnlocked||gap)return toInfinity(s,gate,gap);
      return upgrade(s,gate,format);
    }
    if(!path)return choose("选择修行体系 · 继续突破");
    if(path==="mystic")return mystic(s);
    if(gate==="C6"&&H.eligible(s)&&path!=="science")return promote("高阶多元 · 查看 N² → N³ 升阶");
    if(path==="science")return science(s,gate);
    if(path==="adventurer")return adventurer(s);
    if(path==="martial")return martialPath(s,gate);
    return immortal(s);
  }
  WIS.UI.ProgressGoal=Object.freeze({resolve,progression,challengeGoal,engineeringEntry,pointGap});
}(window.WIS));
