(function definePathStatisticsUI(W){
  'use strict';
  const {PathStatistics:P,MartialConfig:K,Martial:M,Xiuzhen:X,Immortal}=W.Cultivation;
  const {Amount:A,Config:C}=W.Core;
  const spellNames={
    immortalLife:'仙道贵生',qiSpell:'炼气法术',circulation:'周天',manaLiquefaction:'法力液化',
    technique:'功法',foundationSpell:'筑基法术',longevity:'延年益寿200载',goldenCoreLongevity:'延年益寿400载',
    manaSolidification:'法力固化',magicTreasure:'法宝',minorTechnique:'功法小成',flyingEscape:'飞遁',
    materialControl:'御物',divineSense:'神识',greatCultivator:'大修士',secondNascentSoul:'第二元婴',
    longevity800:'延年益寿800载',spiritWorldAscension:'飞升灵界',auraControl:'操控灵气',equalHeavenLongevity:'寿与天齐',
    fiveElements:'五行俱全',heavenlyTreasure:'通天灵宝',abundantAura:'灵气充沛',brahmaDemonArt:'梵圣真魔功',
    trueSpiritTransformation:'真灵变',silverTadpoleScript:'银蝌文',voidRefiningToQi:'炼虚为气',immortalRealmDivineAbility:'仙界神通',
    spiritRefiningArt:'炼神术',perfectedTechnique:'功法大成',heavenEarthAura:'天地元气',divineAbilityMastery:'神通通神',
    dualInfantUnity:'双婴合一',auraIntoBody:'元气入体',externalIncarnation:'身外化身',demonRealmJourney:'魔界之游',
    returnToOrigin:'返本归元',natalMagicTreasure:'本命法宝',perfectedTechniqueCompletion:'功法圆满',roamSpiritWorld:'纵横灵界',
    descendRealm:'降界',mysticHeavenlyTreasure:'玄天灵宝',nascentSoulCompletion:'元婴大成',spiritTravelVoid:'神游太虚',
    goldenSealScript:'金篆文',undyingPrimordialSpirit:'不灭元神',immortalAperture:'仙窍',xuanImmortalBody:'玄仙之躯',
    law:'法则',immortalApertureII:'仙窍Ⅱ',spiritDomain:'灵域',threadsOfLaw:'法则之丝',
    immortalApertureIII:'仙窍Ⅲ',spiritCaptureReturn:'摄灵返源',indestructibleDharmaBody:'法体不灭',immortalApertureIV:'仙窍Ⅳ',
    fiveElementsTreasure:'五行至宝',lawAffinity:'法则亲和',flawlessJadeBody:'无瑕玉体',spiritDomainWorldTransformation:'灵域化界',
    immortalApertureV:'仙窍Ⅴ',immortalApertureVI:'仙窍Ⅵ',immortalApertureVII:'仙窍Ⅶ',soulQualitativeChange:'神魂质变',
    trinity:'三位一体',unityWithDao:'与道合真',lawOrigin:'法则本源',lawCrystalFilament:'法则晶丝',
    severThreeCorpses:'斩三尸',ultimateImmortalAperture:'终极仙窍',daoLawUnity:'大道归一',daoDomain:'界域',
    daoPower:'道祖威能',daoTimeLaw:'时间法则',daoAssimilation:'天道同化'
  };
  const families=[['golden','金古黄梁'],['human','国术—人仙'],['devour','宇宙流'],['shroud','秘境流']];
  const stages=['尚未达到单体','单体宇宙','多元宇宙','高阶多元','无限盒子'];
  const inner=K.abilities.filter(a=>a.branch==='inner');
  const views=new WeakMap();
  function element(parent,tag,css='',label=''){
    const node=document.createElement(tag);node.className=css;node.textContent=label;parent.append(node);return node;
  }
  function controls(section){
    if(views.has(section))return views.get(section);
    const facts=section.id.endsWith('-immortal')?section.querySelector('dl'):element(section,'dl');
    facts.classList.add('statistics-facts','system-statistics-facts');
    const detail=element(section,'details','statistics-section path-statistics-details');
    element(detail,'summary','','能力、挑战与成就明细');
    const list=element(detail,'dl','statistics-facts system-statistics-facts path-statistics-list');
    const note=element(section,'small');
    section.querySelector('table').before(facts,detail,note);
    const cells=new Map();
    function put(label,value,expanded=false){
      let cell=cells.get(label);
      if(!cell){
        const item=element(expanded?list:facts,'div');
        element(item,'dt','',label);cell=element(item,'dd');cells.set(label,cell);
      }
      if(cell.textContent!==String(value))cell.textContent=String(value);
    }
    const view={put,note};views.set(section,view);return view;
  }
  const ratio=(n,cap)=>n+' / '+cap;
  const count=(n,partial)=>partial&&!n?'未记录':(partial?'≥ ':'')+W.UI.Format.count(n);
  const labelList=names=>names.length?names.join('、'):'暂无';
  const rootName=(s,n)=>C.reincarnationRoots[n]?.name||(s.meta.achievements.seizeFoundation?'中品灵根':'下品灵根');
  const named=(items,levels,partial)=>labelList(items.filter(a=>levels[a.key]).map(a=>a.name+
    (a.maxLevel>1?' '+(partial&&levels[a.key]<a.maxLevel?'≥ ':'')+ratio(levels[a.key],a.maxLevel):'')));
  // Use prerequisite evidence for the historical display only. Never grant
  // the corresponding challenge reward or populate a new run from it.
  function provenChallenges(s,row){
    const ids=new Set(row.wins);
    if(row.xiuzhen>=1)ids.add('mortalTransformation');
    if(row.xiuzhen>=4)ids.add('yinVoidYangReal');
    if(row.xiuzhen>=7)ids.add('heavenlyFiveDeclines');
    if(row.realm>=13)for(const key of ['severEvilCorpse','severGoodCorpse','severSelfCorpse'])ids.add(key);
    if(s.meta.challenges.qiLayerHistory>=C.challenges.qiRefiningHundredThousandYears.targetQiLayer)ids.add('qiRefiningHundredThousandYears');
    if(row.martial.fiveRealms)ids.add('martialEmperor');
    if(s.meta.achievements.martialInnate)ids.add('martialMeridians');
    if(s.meta.challenges.dragonlessHistory&&A.compare(M.dragonlessHistory(s),0)>0)ids.add('martialDragonless');
    return ids;
  }
  function render(s,current,format){
    const row=P.view(s,current),scope=current?'current':'total';
    const result={},achieved=new Set(row.achievements);
    const passed=!current&&row.partial?provenChallenges(s,row):new Set(row.wins);
    for(const id of ['immortal','martial']){
      const immortal=id==='immortal',group=immortal?'仙道':'武道';
      const section=document.getElementById('statistics-'+scope+'-'+id);
      const {put,note}=controls(section);
      const challenges=P.challenges.filter(([,c])=>c.system===id);
      const wins=challenges.filter(([key])=>passed.has(key));
      const rules=P.achievements.filter(a=>a.system===group),earned=rules.filter(a=>achieved.has(a.key));
      const n=row[id+'Choices'],stage=row[id+'Stage'];
      const seen=n||stage||wins.length||earned.length||Object.keys(row[id]).length||
        (immortal?row.xiuzhen||row.realm||row.arts.length||row.scatter||row.rebirth:row.heart);
      result[id]=!!seen;
      if(immortal){
        const key=current?'statistics-current-highest-realm':'statistics-highest-realm';
        const realm=row.xiuzhen?'修真道·'+X.realms[row.xiuzhen-1].name:Immortal.realmName(row.realm);
        const label=document.getElementById(key);
        if(label.textContent!==realm)label.textContent=realm;
        if(current)put('选择次数',count(n,row.partial));
        else{
          const selections=document.getElementById('statistics-immortal-selections');
          const value=row.partial?count(n,true):format(n,0);if(selections.textContent!==value)selections.textContent=value;
        }
        const unknown=!current&&row.partial&&row.root===0&&s.meta.achievements.mahayana;
        put(current?'当前灵根':'最高灵根',unknown?'未记录':rootName(s,row.root));
        put('永久灵根',unknown?'未记录':C.reincarnationRoots[row.root]?.name||'未获得');
        put('散功次数',count(row.scatter,row.partial));
        put('主动转世次数',count(row.rebirth,row.partial));
        if(current)put('转世效果',ratio(s.reincarnationEffectLevel,3));
        put('仙道能力',ratio(Object.keys(row.immortal).length,P.spells.length));
        put('修真道能力',ratio(row.arts.length,X.abilities.length));
        put('炼气最高层数',format(current?s.bestQiLayer:Math.max(s.bestQiLayer,s.meta.challenges.qiLayerHistory||0),0));
        put('功法与神通',labelList(P.spells.filter(([key])=>row.immortal[key]).map(([key,field])=>
          spellNames[key]+(field.endsWith('Level')?' '+(row.partial?'≥ ':'')+row.immortal[key]+' 级':''))),true);
        put('修真道能力明细',labelList(X.abilities.filter(a=>row.arts.includes(a.key)).map(a=>a.name)),true);
      }else{
        const levels=row.martial;
        put('选择次数',count(n,row.partial));
        put('炼心次数',count(row.heart,row.partial));
        put('无龙心法最高心',format(A.project(current?M.dragonlessBestHeart(s):M.dragonlessHistory(s))));
        put('已学能力',ratio(Object.keys(levels).length,K.abilities.length));
        put('满级能力',ratio(K.abilities.filter(a=>levels[a.key]===a.maxLevel).length,K.abilities.length));
        put('已学内功',ratio(inner.filter(a=>levels[a.key]).length,inner.length));
        if(current&&M.active(s))put('当前内功槽位',ratio(M.slotUsed(s),M.slots(s)));
        else if(current)put('当前内功槽位','未启用');
        put('内功最高等级',named(inner,levels,row.partial),true);
        for(const [family,name] of families){
          const items=K.abilities.filter(a=>a.family===family);
          put(name,ratio(items.filter(a=>levels[a.key]).length,items.length));
          put(name+'明细',named(items.filter(a=>a.branch!=='inner'),levels,row.partial),true);
        }
        const steps=['fiveRealms','daoAncestor','roadEnd','selfTransformation','sacrificeDao','beyondDao'];
        put('武道里程碑',labelList(steps.filter(k=>levels[k]).map(k=>K.abilities.find(a=>a.key===k).name)),true);
      }
      put('最高宇宙阶段',stages[stage]);
      put(group+'挑战',ratio(wins.length,challenges.length));
      if(current||immortal)put(current?'本轮新增成就':'已获仙道成就',ratio(earned.length,rules.length));
      put('已通过挑战',labelList(wins.map(([,c])=>c.name)),true);
      put(current?'本轮新增成就明细':'已获成就明细',labelList(earned.map(a=>a.name)),true);
      const hint=(current?'本轮从本次无限转生起统计。':'')+'能力按各自最高等级统计。'+
        (row.partial?'早期记录不完整，≥ 表示可确认的下限。':'')+
        (wins.some(([id])=>!row.wins.includes(id))?'部分历史挑战按境界和能力前置条件推定。':'');
      if(note.textContent!==hint)note.textContent=hint;
    }
    return result;
  }
  W.UI.PathStatistics={render};
})(window.WIS);
