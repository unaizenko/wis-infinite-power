(function defineMartialConfig(WIS) {
  "use strict";
  const branches = Object.freeze({ huntian: { name: "浑天宝鉴" }, neijia: { name: "内家拳" }, inner: { name: "内功" }, moves: { name: "招式" }, jueji: { name: "绝技" }, special: { name: "特殊能力" }, shengong: { name: "神功" }, devour: { name: "宇宙流" }, shroud: { name: "秘境流" } });
  const upgradeResources = Object.freeze({ xingYi:"body", jiuYang:"qi", jiuYin:"qi", qianKun:"qi", xiangLong:"qi", liuMai:"qi", duoMing:"qi" });
  const huntianForms = Object.freeze([
    ["baiYunYan","白云烟","爆砖"], ["meiXiaDang","玫霞荡","爆墙"],
    ["tuKunLun","土昆仑","爆屋"], ["biXueBing","碧雪冰","爆楼"],
    ["ziXingHe","紫星河","爆街"], ["xuanHunDun","玄混沌","爆城"],
    ["dianCangHai","靛沧海","爆国"], ["jinChenXi","金晨曦","爆大陆"],
    ["xueQiongCang","血穹苍","地表"], ["xuanYuZhou","玄宇宙","爆星及以上"]
  ].map(Object.freeze));
  const abilities = [
    ...huntianForms.map(([key,name,tier], index) => [key,name,"huntian",1,10 * (index + 1),{},[],
      "根据当前气，提升" + tier + "强化的数值收益。烙印·天晶可进一步提升加成。"]),
    ["acupoints","穴窍","neijia",1296,100,{},[],"每级让体提供的战力倍率增加 1/12，满级为 109 倍。"],
    ["fistIntent","拳意实质","neijia",1,1200,{},[],"神魂越多，战力区域指数越高，最多趋近 1.10。"],
    ["fleshRebirth","血肉衍生","neijia",1,3000,{},[],"气提供的 J 乘以 1 + log10(1 + 当前体)。"],
    ["myriadForms","千变万化","neijia",1,10000,{},[],"体获取指数 ×1.10。连续收益按每秒速率计算，低于 1 的收益保底。"],
    ["shatterVoid","粉碎真空","neijia",1,30000,{},[],"永久解锁武道挑战·眀还日月，暗反虚空。"],
    ["mingJin", "明劲", "neijia", 1, 1, { body: 3 }, [], "根据当前J，提升体提供的战力来源。"],
    ["yiJin", "易筋", "neijia", 1, 1, { body: 3 }, [], "提高锻体的兑换效率。"],
    ["anJin", "暗劲", "neijia", 1, 2, { body: 10 }, ["mingJin"], "提升体提供的战力来源。"],
    ["yiGu", "易骨", "neijia", 1, 3, { body: 20 }, ["yiJin"], "根据当前战力，提高锻体的兑换效率。"],
    ["huaJin", "化劲", "neijia", 1, 4, { qi: 30, body: 30 }, ["anJin"], "根据当前气，提升体提供的战力来源。"],
    ["gangJin", "罡劲", "neijia", 1, 30, { qi: 300, body: 300, heart: 40 }, ["huaJin"], "全局战力获取倍率×10。"],
    ["danJin", "丹劲", "neijia", 1, 60, { qi: 1000, body: 1000, heart: 120 }, ["gangJin"], "根据健身等级提升气、体获取。"],
    ["yiSui", "易髓", "neijia", 1, 6, { body: 100 }, ["yiGu"], "根据当前体，提高锻体的兑换效率。"],
    ["ganDong", "感动", "neijia", 1, 2, { heart: 1 }, [], "提高炼心的兑换效率。"],
    ["sanTi", "三体式", "neijia", 1, 3, { heart: 3 }, [], "提升全局J获取。"],
    ["taiJi", "国术·太极拳", "neijia", 1, 6, { heart: 10 }, [], "提升全局J与战力获取。", "guoshu"],
    ["xingYi", "国术·形意拳", "neijia", 12, 2, { heart: 15 }, [], "随等级提升全局J与战力获取。", "guoshu"],
    ["baGua", "国术·八卦掌", "neijia", 1, 8, { body: 200, heart: 20 }, [], "提升全局J与战力获取。", "guoshu"],
    ["stealHeaven", "盗天机", "neijia", 1, 5, { heart: 10 }, [], "解锁盗天机挑战；完成挑战后，心可进一步增强气、体获取。"],
    ["dragonEssence", "龙元", "special", 1, 10, {}, [], "永久解锁烙印·龙元，健身产出 J 时积累进度。"],
    ["phoenixEssence", "凤元", "special", 1, 10, {}, [], "永久解锁烙印·凤元，成功锻炼或集中产生战力时积累进度。"],
    ["wind", "风", "special", 1, 10, {}, [], "获得体时，基础额外获得实际所得10%的气，额外气按自身库存和心的支撑衰减。额外收益不再触发云。"],
    ["cloud", "云", "special", 1, 10, {}, [], "获得气时，基础额外获得实际所得10%的体，额外体按自身库存和心的支撑衰减。额外收益不再触发风。"],
    ["innerHarmony", "内三合", "special", 1, 10, { heart: 40 }, [], "解锁三合挑战；全部完成后，炼心可保留部分气、体。"],
    ["reverseArt", "逆练功法", "special", 1, 12, { heart: 60 }, [], "增加可同时修炼的内功名额。"],
    ["innate", "先天", "special", 1, 15, { heart: 120 }, [], "解锁任督二脉挑战；完成后提升气的兑换效率。"],
    ["changSheng", "神功·长生诀", "shengong", 1, 100, { heart: 120 }, ["innate"], "解锁时清空内功等级和龙象修炼进度。此后每秒自然产气，修炼的内功种类越多，产气越快。内功解锁和付费升级的价格从原价的10倍起，每多一种内功就再加10倍原价。"],
    ["tianMo", "神功·天魔策", "shengong", 1, 200, { heart: 200 }, ["innate"], "每消耗1心，基础获得10气。"],
    ["ciHang", "神功·慈航剑典", "shengong", 1, 200, { heart: 200 }, ["innate"], "每实际消耗1心，基础获得10体。"],
    ["geneEnergy", "基因源能", "devour", 9, [200,400,800,1600,3200,6400,12800,25600,51200], { qi:1000,body:1000,heart:120 }, [], "提升气、体获取。"],
    ["crystalMeditation", "水晶冥想", "devour", 1, 600, { heart:300 }, [], "提升心、魂获取。"],
    ["kuHai", "苦海", "shroud", 1, 1000, { qi:10000 }, [], "根据气，提升呼吸法倍率。"],
    ["mingQuan", "命泉", "shroud", 1, 2000, { body:10000 }, ["kuHai"], "根据体，提升极限运动倍率。"],
    ["shenQiao", "神桥", "shroud", 1, 5000, { heart:1000 }, ["mingQuan"], "取消鬼背的负面效果，并根据心提升鬼背战力倍率。"],
    ["jiuYang", "内功·九阳神功", "inner", 9, [1,1,2,2,3,3,4,4,5], {}, [], "随等级提升气提供的独立J来源。"],
    ["jiuYin", "内功·九阴真经", "inner", 9, [1,1,2,2,3,3,4,4,5], {}, [], "根据当前气和功法等级，提升全局战力获取。"],
    ["beiMing", "内功·北冥神功", "inner", 1, 3, {}, [], "根据当前J，提高凝气的兑换效率。"],
    ["longXiang", "内功·龙象般若功", "inner", 13, 5, { heart: 5 }, [], "提升气提供的J来源。解锁后通过修炼自动升级，当前体越多，修炼越快。"],
    ["taiXuan", "内功·太玄经", "inner", 1, 10, { heart: 20 }, [], "提高凝气的兑换效率，不占内功名额。"],
    ["jiaYi", "内功·嫁衣神功", "inner", 1, 12, { heart: 40 }, [], "大幅提高凝气与锻体的兑换效率，同时降低气、体提供的基础来源。"],
    ["qianKun", "招式·乾坤大挪移", "moves", 6, [1,2,4,8,16,32], { qi: 20 }, [], "让当前气提供额外的独立战力来源，随等级提升。"],
    ["xiangLong", "招式·降龙十八掌", "moves", 18, 1, {}, [], "随等级提升打岩来源，也受六脉神剑强化。"],
    ["liuMai", "招式·六脉神剑", "moves", 6, 1, { qi: 20 }, [], "根据当前气和等级，强化乾坤大挪移与降龙十八掌。"],
    ["duGu", "招式·独孤九剑", "moves", 1, 5, { heart: 20 }, [], "提高炼心的兑换效率。"],
    ["yueNv", "招式·越女剑法", "moves", 1, 8, { heart: 40 }, [], "提高神魂的兑换效率。"],
    ["xiaoLi", "绝技·小李飞刀", "jueji", 1, 8, { heart: 30 }, [], "根据当前心，提升集中来源。", "jueji"],
    ["lingXi", "绝技·灵犀一指", "jueji", 1, 8, { heart: 30 }, [], "拥有直感时，根据当前心进一步增强集中来源。", "jueji"],
    ["duoMing", "绝技·夺命十三剑", "jueji", 13, 2, { heart: 30 }, [], "每练成一剑，杀气来源倍率在原有基础上提高 50%。", "jueji"],
    ["shenDao", "绝技·神刀斩", "jueji", 1, 12, { heart: 60 }, [], "提升鬼脑来源。", "jueji"]
    ,['warGod','神功·战神图录','shengong',1,5000,{heart:1000},['changSheng','tianMo','ciHang'],'武道资源越多，继续获取就越慢。战神图录减轻这种减速，也减轻气、体或心过度领先时的额外减速。'],
    ['shenJin','神劲','neijia',1,3000,{body:10000,heart:1000},['danJin','yiSui'],'需获得内三合成就。体越多，体带来的战力收益增长越快。'],
    ['mindPlanet','识海星球','devour',3,[1200,3600,10800],{heart:500},['crystalMeditation'],'每秒自动凝气和锻体。心越多，两者的基础投入越高。升级可同步提高两项投入。'],
    ['lifeCore','命核','devour',1,3000,{body:5000},['geneEnergy'],'需基因源能3级。体越多，命核对体所产战力的加成越高。'],
    ['innerWorld','体内世界','devour',1,15000,{qi:50000,body:50000,heart:2000},['mindPlanet','lifeCore'],'需识海星球3级。每秒自动获得心和神魂。气、体之中较少的一项决定基础投入。解锁时获得源能法则成就。'],
    ['divineKingdom','神国','devour',1,80000,{qi:500000,body:500000,heart:10000},['innerWorld'],'气、体、心、神魂都能增强神国，提高全局J和战力的获取指数。'],
    ['otherShore','彼岸','shroud',1,10000,{body:30000},['shenQiao'],'体越多，神速的倍率越高。需先解锁神速才能生效。'],
    ['daoPalace','道宫','shroud',1,30000,{qi:150000,heart:3000},['otherShore'],'气越多，杀意实质和能量循环的倍率越高。各项加成在对应能力解锁后生效。'],
    ['fourPoles','四极','shroud',1,100000,{body:1000000,heart:15000},['daoPalace'],'体越多，元素化和极意产生的收益加成越强。各项加成在对应能力解锁后生效。']
    ,['dragonTransform','化龙九变','shroud',9,200000,{body:2000000},['fourPoles'],'每升一级，打岩的基础加成变为上一级的5倍，所需的体和神魂费用也会翻倍。完成化龙挑战后，体还能进一步增强打岩。'],
    ['immortalPlatform','登仙台','shroud',1,200000000,{body:1000000000,heart:100000},['dragonTransform'],'需化龙九变9级。心越多，炼化神魂时的加成越强。完成仙三斩道挑战可进一步增强这项效果。']
    ,['emperorTribulation','大帝劫','shroud',1,400000000,{},['immortalPlatform'],'首次购买需 C1·体系无限。购买后永久解锁大帝劫挑战。'],
    ['fiveRealms','5境合一','shroud',1,500000000,{},[],'完成大帝劫后可购买。购买后达到单体宇宙量级，根据气、体、心、魂的当前库存每秒获得单体宇宙系数 N。基础产出超过 1000 后按对数增长。'],
    ['divineBody','神体','devour',1,'1e9',{},['divineKingdom'],'根据当前 N 提升气、体获取。'],
    ['lawFusion','法则融合','devour',1,'1e10',{},['divineBody'],'根据当前 N 提升烙印·法则获取进度。'],
    ['trueGodHeart','真神之心','devour',1,'1e11',{},['lawFusion'],'根据当前 N 提升全局 J 和战力获取。'],
    ['thoughtUniverse','一念宇宙','devour',1,'1e12',{},['trueGodHeart'],'根据烙印·法则数量提升 N 获取。'],
    ['redDustImmortal','红尘中仙','shroud',1,'1e9',{},['fiveRealms'],'古戈尔惩罚强度降低 10%。'],
    ['undying','不朽不灭','shroud',1,'1e10',{},['redDustImmortal'],'气、体获取 ×2，气提供的 J 和体提供的战力 ×2。'],
    ['daoAncestor','一道之祖','shroud',1,'1e12',{},['undying'],'需 C5·体系多元。按5境合一的基础产出每秒获得 N²，解锁武道成就·彼岸。'],
    ['leafHeaven','一叶遮天','shroud',1,'1e14',{},['daoAncestor'],'根据当前 N² 提升全局 J 和战力获取。'],
    ['roadEnd','路尽','shroud',1,'1e16',{},['leafHeaven'],'需 C6·体系高阶多元。在无限页升至 N³ 后，按5境合一的基础产出每秒获得 N^k。'],
    ['selfTransformation','他化自在','shroud',1,'1e24',{},['roadEnd'],'按当前高阶多元阶数 k 提升 N、N²、N^k 获取，倍率为 1 + 0.15 × k。'],
    ['sacrificeDao','祭道','shroud',1,'1e60',{},['selfTransformation'],'根据当前 N 和 N² 提升 N^k 获取。'],
    ['beyondDao','祭道之上','shroud',1,'1e270',{},['sacrificeDao'],'需 C8·无限盒子。根据气、体、心、神魂库存每秒获得 N^N。四项库存的几何平均值超过 1e270 后，增长放缓。']
  ].map(([key,name,branch,maxLevel,price,requirements,prerequisites,description,group]) => Object.freeze({ key,name,branch,family:branch === "neijia" ? "human" : ["devour","shroud"].includes(branch) ? branch : "golden",maxLevel,price,upgradeResource:upgradeResources[key] || "soul",requirements:Object.freeze(requirements),prerequisites:Object.freeze(prerequisites),description,group,slot:branch === "inner" && key !== "taiXuan" }));
  const balance = Object.freeze({
    absolute:Object.freeze({qi:Object.freeze({threshold:1000,power:.25}),body:Object.freeze({threshold:1000,power:.25}),heart:Object.freeze({threshold:120,power:.25}),soul:Object.freeze({threshold:100,power:.15})}),
    relative:Object.freeze({qi:Object.freeze({support:"heart",floor:50,factor:5,power:.5}),body:Object.freeze({support:"heart",floor:50,factor:5,power:.5}),heart:Object.freeze({support:"soul",floor:10,factor:3,power:.5})}),
    heartReliefCap:.6,heartReliefPower:2
  });
  WIS.Cultivation.MartialConfig = Object.freeze({ balance, huntianForms, abilities:Object.freeze(abilities), branches, heartThresholds:Object.freeze({ "墙":1,"屋":10,"楼":40,"街":120,"城":1000 }),
    // Extend the city-to-country log slope and publish three significant digits past country.
    lateHeartThresholds:Object.freeze({
      "爆国":20150,"爆大陆":101000,"地表":503000,"爆星":18900000,
      "恒星":5070000000,"星系":9380000000000,"超星系团":200000000000000,"宇宙结构":"193000000000000000" }) });
}(window.WIS));
