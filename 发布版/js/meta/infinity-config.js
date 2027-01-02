(function defineInfinityConfig(WIS) {
  'use strict';
  const rows = [
    ['B1-1','regular','无限宝物',1,[],null,null,'treasure',0,0,'转生时按累计获得的无限点数计算宝物保留上限：每点可保留 999 件，最低上限为 999 件。本次收益也计入。'],
    ['B1-2','regular','挑战-1',1,[],null,null,'retainChallenges',0,1,'无限转生保留福、禄、寿、五弊的完成奖励。'],
    ['B2','regular','无限-1',2,['B1-1','B1-2'],null,null,'points',1,0,'无限点数获取 ×2。'],
    ['B3-1','regular','界限突破-1',3,['B2'],null,null,'earlySoftcap',2,0,'削弱恒星及以前的量级软上限30%。'],
    ['B3-2','regular','界限突破-2',3,['B2'],null,null,'lateSoftcap',2,1,'削弱星系至宇宙结构的量级软上限30%。'],
    ['B4','regular','古戈尔适应',5,['B3-1','B3-2'],null,null,'googol',3,0,'削弱古戈尔惩罚强度35%。'],
    ['B5-1','regular','挑战-2',8,['B4'],null,null,'retainPowerChallenges',4,0,'无限转生保留完全境界、无月、星球压制挑战的完成次数与奖励。'],
    ['B5-2','regular','挑战-3',8,['B4'],null,null,'retainCosmicChallenges',4,1,'无限转生保留太阳之力、银河、黑洞挑战的完成次数与奖励。'],
    ['B6','regular','古戈尔延迟',32,['B5-1','B5-2'],null,null,'googolDelay',5,0,'古戈尔惩罚改为每10个数量级增加一次。'],
    ['B7','regular','自动升阶',50,['B6'],null,null,'autoHighMultiverse',6,0,'在线时自动升阶高阶多元，每阶照常消耗无限点数。可在自动化管理中关闭。'],
    ['C1','systems','体系无限',5,[],null,null,'systems',0,0,'仙道达到碎涅后，需此强化才能开启天人五衰挑战并突破第三步。武道首次购买大帝劫、职业者举行登神仪式也需此强化。'],
    ['C2','systems','自律体系',10,['C1'],null,null,'autoCultivation',1,0,'在设置的自动化管理中选择体系；转生后自动选择，默认关闭。'],
    ['C3','systems','无限大数',50,['C2'],null,null,'universeY',2,0,'根据当前单体宇宙系数N提升Y获取。'],
    ['C4','systems','圆环之理',100,['C3'],null,null,'ringChallenge',3,0,'解锁无限挑战·圆环之理。'],
    ['C5','systems','体系多元',500,['C4'],null,null,'systemsMultiverse',4,0,'解锁体系进入多元的突破资格。'],
    ['C6','systems','体系高阶多元',1500,['C5'],null,null,'systemsHighMultiverse',5,0,'解锁高阶多元的突破资格。'],
    ['C7-1','systems','体系重置',500,['C6'],null,null,'cultivationReset',6,0,'在体系页主动重置当前体系资源、境界、能力及自动化进度，保留体系选择和共享进度；挑战中不可用。'],
    ['C7-2','systems','体系切换',500,['C6'],null,null,'cultivationSwitch',6,1,'在体系页重置体系进度并切换仙道、武道、科幻、职业者或神秘学；保留J、战力、大数、宝物、成就、挑战奖励与历史统计。'],
    ['C8','systems','无限盒子',1e9,['C6'],null,null,'systemsInfiniteBox',7,0,'解锁仙道·修真道第十步和武道·祭道之上、科幻·模拟宇宙、职业者·创世神及神秘学·无尽之书的无限盒子资格。'],
    ['D1-1','numbers','超越葛立恒',1,[],null,null,'grahamCap',0,0,'允许突破G65及以上阶位。'],
    ['D1-2','numbers','超越树',1,[],null,null,'treeCap',0,1,'允许突破TREE(4)及以上阶位。'],
    ['D2-1','numbers','分形递进',2,['D1-1'],null,null,'fractal',1,0,'前一级分形资源强化后一级获取。'],
    ['D2-2','numbers','G-T',2,['D1-2'],null,null,'construction',1,1,'G阶位提升树构造点获取'],
    ['D3','numbers','大数挑战-1',5,['D2-1','D2-2'],null,null,'numberChallenges',2,0,'解锁挑战真G1、真葛立恒、真TREE3。'],
    ['D4','numbers','T-G',7,['D3'],null,null,'grahamRequirement',3,0,'根据树阶位降低G阶位提升需求。'],
    ['D5','numbers','G树分离',12,['D4'],null,null,'earlyTree',4,0,'抵达G1即可开启大数·树界面并推进树构造。'],
    ['D6','numbers','G超升阶',21,['D5'],null,null,'gRankReduction',5,0,'G原始进度需求先减去当前G阶位，减完后最低为42。'],
    ['D7-1','numbers','自律分形',24,['D6'],null,null,'autoFractal',6,0,'解锁自动升级分形，可在设置的自动化管理中开关。'],
    ['D7-2','numbers','自律构造',24,['D6'],null,null,'autoTreeUpgrades',6,1,'解锁自动升级节点、分枝、标签构造及已解锁的超构造增幅，可在设置的自动化管理中开关。'],
    ['D7-3','numbers','自律超构造',24,['D6'],null,null,'autoTreeSuper',6,2,'解锁自动进入超构造，可在设置的自动化管理中设定进入倍率；满足解锁条件和倍率后自动进入。'],
    ['D8','numbers','超构造点',30,['D7-1','D7-2','D7-3'],null,null,'superConstructionPoints',7,0,'超构造期间也获得树构造点，完成超构造并进入下一阶时保留未消费的构造点；不推进普通坏序列。'],
    ['D9','numbers','超构造强化',36,['D8'],null,null,'superConstructionUpgrades',8,0,'超构造期间也可升级树构造强化，标签构造无需达到衰减阈值。支持长按及自律构造，进入时锁定的基础倍率不变。'],
    ['D10','numbers','树构造超越',42,['D9'],null,null,'continuousTreeSuper',9,0,'开启自动进入超构造时，完成当前TREE目标后保持超构造，沿用锁定基础倍率推进下一目标；关闭后完成当前目标便停止，保留构造点、强化及剩余进度。离线期间，已进入的超构造按离线开始时的收益结算；自动开启时可连续升阶，关闭时完成当前目标便停止。'],
    ['D11-1','numbers','超构造推进-1',49,['D10'],null,null,'superTimeBoost',10,0,'根据本次超构造时间提升超构造倍率，退出超构造重置。'],
    ['D11-2','numbers','超构造推进-2',49,['D10'],null,null,'superUpgradeBoost',10,1,'解锁树构造强化4·超构造增幅：每级超构造倍率×1.2。'],
    ['D11-3','numbers','超构造推进-3',49,['D10'],null,null,'superRankBoost',10,2,'每完成一阶 TREE，超构造倍率就再乘以 1.2。'],
    ['D12','numbers','超超分形',500,['D11-1','D11-2','D11-3'],null,null,'superFractalAll',11,0,'五级分形库存分别加快 G 进度。一级（Y）的强化基数为 0.025，二至五级分别取一级的 2、3、4、5 倍。每级倍率为 1 + 基数 × log10(1 + 该级库存)，五级倍率相乘。离线期间按离线开始时的库存计算。'],
    ['E1','tempo','快速',3,[],null,null,'quick',0,0,'J与战力获取 ×100。'],
    ['E2-1','tempo','在线-1',5,['E1'],'tempo','online','tempoGain',1,0,'J、战力倍率从10000衰减至50，约92分钟衰减至最低。'],
    ['E2-2','tempo','常规-1',5,['E1'],'tempo','steady','tempoGain',1,1,'J与战力固定 ×2000。'],
    ['E2-3','tempo','离线-1',5,['E1'],'tempo','offline','tempoGain',1,2,'J、战力倍率从500增长至5000，约27小时增长至最高。'],
    ['E3-1','tempo','在线-2',7,['E2-1'],null,'online','tempoSoftcap',2,0,'J、战力量级软上限削弱效果从60%降至10%，112分钟衰减至最低。'],
    ['E3-2','tempo','常规-2',7,['E2-2'],null,'steady','tempoSoftcap',2,1,'量级软上限固定削弱30%。'],
    ['E3-3','tempo','离线-2',7,['E2-3'],null,'offline','tempoSoftcap',2,2,'J、战力量级软上限削弱效果从10%升至55%，约27小时增长至最高。'],
    ['E4','tempo','节奏挑战-1',9,['E3-1','E3-2','E3-3'],null,null,'fastChallenge',3,0,'解锁无限挑战·快速：开启时进行一次无限转生，5秒内抵达宇宙结构。']
  ];
  const lateTempo=Object.freeze({
    4:Object.freeze({target:'分形1–5获取',price:12,onlineStart:5e6,onlineEnd:5e4,steady:1e5,offlineStart:1e4,offlineEnd:1e6,minutes:30,hours:6}),
    5:Object.freeze({target:'超分形进度速度',price:18,onlineStart:64,onlineEnd:16,steady:32,offlineStart:8,offlineEnd:48,minutes:60,hours:8}),
    6:Object.freeze({target:'树构造点获取',price:27,onlineStart:2e6,onlineEnd:2e4,steady:5e5,offlineStart:1e4,offlineEnd:1e6,minutes:90,hours:12}),
    7:Object.freeze({target:'超构造倍率',price:40,onlineStart:64,onlineEnd:16,steady:32,offlineStart:8,offlineEnd:48,minutes:120,hours:16})
  });
  for(const [tier,v] of Object.entries(lateTempo)){
    const routes=[
      ['online','在线',`从 ×${v.onlineStart} 线性降至 ×${v.onlineEnd}，本周目 ${v.minutes} 分钟后维持下限。舍弃时间计入衰减。`],
      ['steady','常规',`固定 ×${v.steady}。`],
      ['offline','离线',`从 ×${v.offlineStart} 线性升至 ×${v.offlineEnd}，本周目已结算 ${v.hours} 小时后维持上限。`]
    ];
    routes.forEach(([route,label,description],column)=>{
      const slot=column+1;
      rows.push([`E${tier}-${slot}`,'tempo',`${label}-${tier-1}`,v.price,[`E${tier-1}-${slot}`],null,route,
        'tempoE'+tier,Number(tier),column,v.target+description]);
    });
  }
  const nodes=Object.freeze(Object.fromEntries(rows.map(([id,branch,name,price,prerequisites,exclusiveGroup,route,effectId,row,column,description])=>
    [id,Object.freeze({id,branch,name,price,implemented:true,prerequisites:Object.freeze(prerequisites),prerequisiteMode:prerequisites.length>1?'any':'all',exclusiveGroup,route,effectId,position:Object.freeze({row,column}),description})])));
  const daluoPaths=Object.freeze(['immortal','martial','science','adventurer','mystic']);
  WIS.Meta.InfinityConfig=Object.freeze({nodes,lateTempo,daluoPaths,branches:Object.freeze({regular:'常规',systems:'体系',numbers:'大数',tempo:'节奏'}),
    highMultiverse:Object.freeze({firstCost:500,costNumerator:11,costDenominator:10,minimumCoefficient:10}),
    minimumTree:3,treasureCap:999,pointMultiplier:2,softcapWeakening:.30,googolWeakening:.35,earlyLastStage:'恒星',
    retainedChallenges:Object.freeze(['innateDeficiency','powerless','longevity','fiveMisfortunes']),
    retainedChallengeGroups:Object.freeze({
      'B5-1':Object.freeze(['completeRealm','moonless','planetSuppression']),
      'B5-2':Object.freeze(['solarPower','galaxy','blackHole'])
    }),
    gRankMinimum:42,
    superFractalWeights:Object.freeze([0.025,0.05,0.075,0.1,0.125]),
    fractalLogOffset:1,fractalPower:.5,fractalReward:10,gTreeDivisor:8,gTreePower:2,
    gRequirement:100,gChallengeCoefficient:.01,gRewardExponent:.95,treeChallengeExponent:1.10,treeReward:3,
    gCapacityStart:64,gCapacityDivisor:8,gCapacityPower:2,
    treeTimeBoostSeconds:600,treeRankBoost:1.2,
    treeGBase:10,treeGStart:3,treeWork:'1e9',treeDecayWork:'1e9',treeSeconds:28800,treeTimeGrowth:1.4,
    quickMultiplier:100,tempo:Object.freeze({online:Object.freeze({floor:50,amplitude:9950,halfLife:90}),steady:2000,
      offline:Object.freeze({floor:500,amplitude:4500,halfLife:1800})}),
    softcapTempo:Object.freeze({online:Object.freeze({floor:.10,amplitude:.50,halfLife:120}),steady:.30,
      offline:Object.freeze({floor:.10,amplitude:.45,halfLife:1800})}),
    fastSeconds:5,fastTargetScale:14,fastStockOffset:10,fastLogOffset:1,
    challenges:Object.freeze({
      trueG1:Object.freeze({name:'真G1',maxCompletions:1,infinityUpgrade:'D3',targetG:1,resetBigNumbers:true,catalogSystem:'大数',description:'各低层分形累计削弱高层获取。',achievementKey:'trueG1',rewardDescription:'解锁成就·真G1'}),
      trueGraham:Object.freeze({name:'真葛立恒',maxCompletions:1,infinityUpgrade:'D3',targetG:64,resetBigNumbers:true,catalogSystem:'大数',description:'根据G阶位，增加提升G阶位需求。',achievementKey:'trueGraham',rewardDescription:'解锁成就·真葛立恒'}),
      trueTree3:Object.freeze({name:'真TREE3',maxCompletions:1,infinityUpgrade:'D3',targetTree:3,resetBigNumbers:true,catalogSystem:'大数',description:'超构造阈值提高至原阈值^1.10。',achievementKey:'trueTree3',rewardDescription:'解锁成就·真TREE3'}),
      daluoCultivation:Object.freeze({name:'大罗兼修',maxCompletions:daluoPaths.length,unlockAchievementKey:'dualCultivation',ringReset:true,catalogSystem:'无限',resetLevel:'infinity',description:'按圆环之理重置。首次选择体系后，本次挑战只能修行该体系，转生后仍然锁定。选择科幻后可进行文明重演，按本轮有效成绩获得加成。选择职业者后，已获得「神化」即可挑战「高贵的心灵」。选择神秘学后可研读「万象归一」和进行世界试验。本次研读的加成在结算后生效。',rewardDescription:'每个不同体系首次抵达无限盒子，兼修指数 +0.05。'}),
      infinityRing:Object.freeze({name:'圆环之理',ringReset:true,maxCompletions:1,infinityUpgrade:'C4',targetXiuzhenRealm:7,catalogSystem:'无限',resetLevel:'infinity',achievementKey:'eternalWitness',description:'保留累计游玩时间、无限、成就、自动化开关及手动升级记录，重置其他进度，重新抵达单体宇宙。期间可进行普通、体系挑战及转生。',rewardDescription:'获得普通成就·一证永证：普通无限转生、重置无限强化和快速入场保留体系挑战及有效纪录。圆环之理和大罗兼修通关或退出时恢复，首次通关圆环也生效。'}),
      infinityFast:Object.freeze({name:'快速',maxCompletions:1,infinityUpgrade:'E4',deadlineSeconds:5,requiredScaleIndex:14,catalogSystem:'无限',resetLevel:'infinity',rewardKey:'infinityFast',description:'开启时进行一次无限转生；5秒内抵达宇宙结构，超时失败。',rewardDescription:'永久提升无限点数获取。持有的宇宙意志越多，提升越大，但每多一枚带来的加成逐渐减小'})
    })});
}(window.WIS));

