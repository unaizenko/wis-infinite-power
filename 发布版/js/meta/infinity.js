(function defineInfinity(WIS) {
  'use strict';
  const B=WIS.Core.BigNum,C=WIS.Meta.InfinityConfig;
  const amountModel=()=>WIS.Core.Amount?.enabled()===true;
  const amount=()=>WIS.Core.Amount;
  const countQuantity=value=>{const A=amount(),v=A.from(value),integer=A.integerPart(v);if(A.compare(v,integer)!==0)throw Error('无限点数/支付记录必须为非负整数');return v;};
  const quantity=(state,key='points')=>amountModel()?countQuantity(amount().field(get(state),key)):amount().from(get(state)[key]||0);
  function paidRecord(row){
    if(!row||!Object.prototype.hasOwnProperty.call(row,'pricePaid')||row.pricePaid==null)
      throw Error('无限付款记录缺少实付金额');
    return row;
  }
  const paidQuantity=row=>countQuantity(amount().field(paidRecord(row),'pricePaid'));
  const investedQuantity=state=>(get(state)?.purchaseLedger||[]).reduce((v,row)=>amount().add(v,paidQuantity(row)),amount().from(0));
  function fractionRecord(value){const A=amount(),v=A.from(value);if(A.compare(v,1)>=0)throw Error('银海小数进度越界');const parts=A.serialize(v);return {version:2,amount:parts.main,residual:parts.tail.slice()};}
  function fractionValue(raw){
    const A=amount();
    if(raw?.version===2){if(Object.keys(raw).some(k=>!['version','amount','residual'].includes(k))||!Object.prototype.hasOwnProperty.call(raw,'amount')||!Array.isArray(raw.residual))throw Error('银海小数进度无效');const value=A.field(raw);if(A.compare(value,1)>=0)throw Error('银海小数进度越界');return value;}
    const p=normalizeSilverSeaProgressLegacy(raw);return A.fromParts(0,[1,B.BN(p.remaining).neg(),p.carry]);
  }
  const fresh=()=>({version:1,points:B.BN(0),totalPointsEarned:B.BN(0),rebirthCount:0,unlocked:false,upgradesUnlocked:false,upgrades:{},purchaseLedger:[],runElapsed:0,discardedRunElapsed:0,challengeRewards:{},ringChallengeActive:false,daluoPath:null,daluoVictories:[],silverSeaProgress:amountModel()?{version:2,amount:"0",residual:[]}:{version:1,requirement:"1",remaining:"1",carry:"0"}});
  function money(v) {const x=B.parseFinite(v??0);if(!x||x.lt(0)||!x.eq(x.floor()))throw Error('无限点数/支付记录必须为非负整数');return x;}
  function normalizeSilverSeaProgress(raw){return amountModel()?fractionRecord(fractionValue(raw)):normalizeSilverSeaProgressLegacy(raw);}
  function normalizeSilverSeaProgressLegacy(raw) {
    if(raw==null)return {version:1,requirement:"1",remaining:"1",carry:"0"};
    const L=WIS.Meta.TreasureLedger;
    WIS.Core.FiniteProgress.validate(raw);
    if(raw.version!==1||!B.eq(raw.requirement,1)||!B.isFiniteBN(raw.remaining)||B.lt(raw.remaining,0)||B.gt(raw.remaining,1)||!B.isFiniteBN(raw.carry))
      throw Error('银海小数进度无效');
    const fraction=L.normalize([1,B.BN(raw.remaining).neg(),raw.carry]);
    if(L.sign(fraction)<0||L.compare(fraction,[1])>=0)throw Error('银海小数进度越界');
    return {version:1,requirement:"1",remaining:String(raw.remaining),carry:String(raw.carry)};
  }
  function normalize(raw,achievement=false,legacyFastReward=false) {
    const n=fresh();if(raw!=null&&(typeof raw!=='object'||Array.isArray(raw)))throw Error('无限状态无效');
    if(raw?.version!=null&&raw.version!==1)throw Error('无限状态版本无效');
    if(raw?.version===1){
      if(raw.ringChallengeActive!=null&&typeof raw.ringChallengeActive!=='boolean')throw Error('圆环之理挑战状态无效');
      n.ringChallengeActive=raw.ringChallengeActive===true;
      const paths=C.daluoPaths;
      n.daluoPath=raw.daluoPath??null;
      if(n.daluoPath!==null && (n.ringChallengeActive || !['pending',...paths].includes(n.daluoPath)))throw Error('大罗兼修锁定状态无效');
      const victories=raw.daluoVictories??[];
      if(!Array.isArray(victories)||victories.some(id=>!paths.includes(id))||new Set(victories).size!==victories.length)throw Error('大罗兼修通关记录无效');
      n.daluoVictories=Array.from(victories);
      if(raw.outerRecords!==undefined){
        if(typeof raw.outerRecords!=='string'||!(n.daluoPath||n.ringChallengeActive))throw Error('外层挑战封存状态不符');
        n.outerRecords=raw.outerRecords;
      }
      n.points=money(raw.points);n.totalPointsEarned=money(raw.totalPointsEarned);
      if(amountModel())for(const key of ['points','totalPointsEarned'])Object.assign(n,amount().fieldParts(countQuantity(amount().field(raw,key)),key));
      n.silverSeaProgress=normalizeSilverSeaProgress(raw.silverSeaProgress);
      if(!Number.isSafeInteger(raw.rebirthCount)||raw.rebirthCount<0)throw Error('无限转生次数无效');
      if(!Number.isFinite(raw.runElapsed)||raw.runElapsed<0)throw Error('无限周目时间无效');
      n.rebirthCount=raw.rebirthCount;n.runElapsed=raw.runElapsed;
      if(raw.discardedRunElapsed!=null&&(!Number.isFinite(raw.discardedRunElapsed)||raw.discardedRunElapsed<0))throw Error("无限舍弃时间无效");
      n.discardedRunElapsed=raw.discardedRunElapsed??0;
      if(raw.challengeRewards!=null&&(typeof raw.challengeRewards!=='object'||Array.isArray(raw.challengeRewards)))throw Error('无限挑战奖励记录无效');
      for(const [id,value] of Object.entries(raw.challengeRewards||{})){
        if(C.challenges[id]?.resetLevel!=='infinity'||value!==true)throw Error('未知无限挑战奖励');n.challengeRewards[id]=true;
      }
      if(!raw.upgrades||typeof raw.upgrades!=='object'||Array.isArray(raw.upgrades)||!Array.isArray(raw.purchaseLedger))throw Error('无限强化记录无效');
      for(const [id,v] of Object.entries(raw.upgrades)){if(!C.nodes[id]||v!==true)throw Error('未知无限强化');n.upgrades[id]=true;}
      const paid=new Set();n.purchaseLedger=raw.purchaseLedger.map(e=>{
        if(!e||!n.upgrades[e.nodeId]||paid.has(e.nodeId))throw Error('无限付款记录不匹配');paid.add(e.nodeId);return amountModel()?{nodeId:e.nodeId,...amount().fieldParts(paidQuantity(e),'pricePaid')}:{nodeId:e.nodeId,pricePaid:money(paidRecord(e).pricePaid)};
      });
      if(paid.size!==Object.keys(n.upgrades).length)throw Error('无限强化缺少实际付款记录');
      for(const id of paid){const node=C.nodes[id];if(!prerequisites(n,node))throw Error('无限强化前置不满足');
        if(node.exclusiveGroup&&Object.values(C.nodes).some(o=>o.id!==id&&o.exclusiveGroup===node.exclusiveGroup&&n.upgrades[o.id]))throw Error('无限强化路线互斥');}
    }
    if(legacyFastReward)n.challengeRewards.infinityFast=true;
    n.unlocked=achievement||raw?.unlocked===true||n.rebirthCount>0;
    n.upgradesUnlocked=raw?.version===1&&(raw.upgradesUnlocked===true||n.rebirthCount>0);
    return n;
  }
  const get=s=>s.meta.infinity;
  const has=(s,id)=>get(s)?.upgrades?.[id]===true;
  function prerequisites(n,node){return node.prerequisiteMode==='any'?node.prerequisites.some(id=>n.upgrades[id]):node.prerequisites.every(id=>n.upgrades[id]);}
  function status(s,id){const node=C.nodes[id],n=get(s);if(!node||!n?.upgradesUnlocked)return 'prerequisite';if(node.implemented===false)return 'unimplemented';if(has(s,id))return 'purchased';
    if(node.exclusiveGroup&&Object.values(C.nodes).some(o=>o.id!==id&&o.exclusiveGroup===node.exclusiveGroup&&has(s,o.id)))return 'exclusive';
    if(!prerequisites(n,node))return 'prerequisite';return (amountModel()?amount().compare(quantity(s),node.price)>=0:B.gte(n.points,node.price))?'available':'unaffordable';}
  function purchase(s,id){WIS.Core.Runtime.assertMutable();if(status(s,id)!=='available')return false;const n=get(s),price=money(C.nodes[id].price);
    // Settlement candidates validate domain root identity before publishing.
    s.meta={...s.meta,infinity:{...n,...(amountModel()?amount().fieldParts(amount().subtract(quantity(s),price),'points'):{points:B.sub(n.points,price)}),upgrades:{...n.upgrades,[id]:true},purchaseLedger:[...n.purchaseLedger,{nodeId:id,pricePaid:price}]}};
    if(id==='D1-2')WIS.Meta.BigNumbers.continueUnlockedTree(s);
    WIS.Core.Effects?.invalidate();return true;}
  function cultivationActionStatus(s,target=null,resetSystem=null){
    const current=s.cultivation?.active;
    if(!['immortal','martial','science','adventurer','mystic'].includes(current))return 'unselected';
    const infinity=get(s);
    if(WIS.Cultivation.Mystic?.frozen(s))return 'challenge';
    if((resetSystem??current)==='adventurer'&&WIS.Cultivation.Adventurer?.inHeart(s))return 'challenge';
    if(WIS.Cultivation.ScienceReplay?.isolated(s)||s.activeChallenge||infinity?.ringChallengeActive||(infinity?.daluoPath && target!==infinity.daluoPath))return 'challenge';
    if(resetSystem!==null && (target!==null || !WIS.Core.Registries.isCultivationActive(s,resetSystem)))return 'invalid-target';
    if(target!==null&&!['immortal','martial','science','adventurer','mystic'].includes(target))return 'invalid-target';
    if(target!==null && WIS.Core.Registries.isCultivationActive(s,target))return 'same-system';
    return has(s,target===null?'C7-1':'C7-2')?'ready':'locked';
  }
  // New commands seal the displayed choice alongside the target. Old journals
  // omitted it and must replay their original per-system switch policy.
  function prepareCultivationAction(s,target=null,disableAuto,resetSystem=null){
    if(disableAuto!==undefined && typeof disableAuto!=='boolean')throw Error('体系自动化选项无效');
    if(cultivationActionStatus(s,target,resetSystem)!=='ready')return null;
    const S=WIS.Core.State,copy=S.cloneForSimulation(s),fresh=S.normalizeDomain(S.toSerializable(S.fresh())),current=resetSystem??s.cultivation.active;
    WIS.Cultivation.ExplorationProgress.ensure(fresh);
    // Copy historical fields verbatim, including their complete Amount tails.
    const retainResourceHistory=(next,old)=>{for(const [key,entry] of Object.entries(next||{}))for(const [field,value] of Object.entries(old?.[key]||{}))if(/^(total|spent|peak)(Residual|$)/.test(field))entry[field]=value;};
    for(const id of new Set([current,...(target===null?[]:[target])])){
      const old=copy.cultivation.systems[id],next=fresh.cultivation.systems[id];
      if(id==='mystic'){
        copy.cultivation.systems.mystic=WIS.Cultivation.Mystic.reset(old,'run',true,disableAuto);
        continue;
      }
      if(id==='adventurer'){
        copy.cultivation.systems.adventurer=WIS.Cultivation.Adventurer.reset(old,'cultivation',false,disableAuto);
        continue;
      }
      if(id==='science'){
        copy.cultivation.systems.science=WIS.Cultivation.Science.reset(old,'cultivation',disableAuto===true);
        continue;
      }
      if(old.history)next.history=old.history;
      if(old.persistent)next.persistent=old.persistent;
      retainResourceHistory(next.resources,old.resources);
      if(id==='immortal'){
        const x=old.xiuzhen,n=next.xiuzhen;
        n.history=x.history;n.lifetimeHighestRealm=Math.max(x.lifetimeHighestRealm||0,x.highestRealm||0,x.realm||0,x.history?.realm||0);
        n.manaSpent=x.manaSpent;n.manaSpentResidual=x.manaSpentResidual;
        retainResourceHistory(n.resources,x.resources);
        if(disableAuto!==false){
          copy.core.preferences.immortalAbilityAutomationEnabled=false;
          copy.core.preferences.immortalRealmAutomationEnabled=false;
        }
      }
      if(id==='martial'){
        copy.rockLevelAtReset=S.rockLevelForReset(copy);
        if(disableAuto===true)copy.core.preferences.martialAbilityAutomationEnabled=false;
        for(const key of WIS.Cultivation.Martial.resourceKeys)
          next.automation[key]=disableAuto===false ? old.automation[key] : false;
      }
      copy.cultivation.systems[id]=next;
    }
    if(target!==null)copy.cultivation.active=target;
    if(target==='mystic'||current==='mystic'&&target===null)WIS.Cultivation.Mystic.select(copy);
    if(copy.cultivation.systems.mystic?.proof&&!WIS.Cultivation.Mystic.proofActive(copy))copy.cultivation.systems.mystic.proof.expired=true;
    if(target==='science'||current==='science'&&target===null)WIS.Cultivation.Science.select(copy);
    if(target==='immortal')WIS.Cultivation.ImmortalLogic.grantMahayanaReincarnationEffects(copy);
    // Retained treasures confer permanent qualifications; match load immediately.
    const cultivation=S.normalizeDomain(S.toSerializable(copy)).cultivation;
    const carriedMeta=(current==='martial'||target==='martial' ? WIS.Cultivation.Martial.prepareHeartLoss(s) : null) || s.meta;
    const P=WIS.Cultivation.PathStatistics;
    let paths=P.archive(s);
    if(target==='immortal'||target==='martial')paths=P.increment(paths||P.initial(s),target+'Choices');
    const meta=paths?{...carriedMeta,statistics:{...carriedMeta.statistics,pathProgress:paths}}:carriedMeta;
    if(target==='immortal')meta.statistics.immortalSelectionCount=s.immortalSelectionCount+1;
    return {cultivation,preferences:copy.core.preferences,meta,rockLevelAtReset:copy.rockLevelAtReset};
  }
  function changeCultivation(s,target=null,disableAuto,resetSystem=null){
    WIS.Core.Runtime.assertMutable();
    const prepared=prepareCultivationAction(s,target,disableAuto,resetSystem);if(!prepared)return false;
    // All potentially failing work finishes before either domain root is installed.
    s.rockLevelAtReset=prepared.rockLevelAtReset;
    s.cultivation=prepared.cultivation;s.core={...s.core,preferences:prepared.preferences};s.meta=prepared.meta;
    WIS.Meta.UniverseCoefficients.bindLegacyView(s);
    WIS.Core.Effects.invalidate();return true;
  }
  const ledgerTotal=rows=>rows.reduce((v,e)=>B.add(v,paidRecord(e).pricePaid),B.BN(0));
  const invested=s=>amountModel()?amount().project(investedQuantity(s)):ledgerTotal(get(s)?.purchaseLedger||[]);
  const completed=(s,id)=>(s.challengeCompletions?.[id]||0)>0;
  const rewardUnlocked=(s,id)=>C.challenges[id]?.rewardKey?get(s).challengeRewards?.[C.challenges[id].rewardKey]===true:WIS.Meta.Achievements.has(s,C.challenges[id]?.achievementKey);
  function tempoValue(s,table,prefix){const t=get(s)?.runElapsed||0;
    if(has(s,prefix+'1'))return table.online.floor+table.online.amplitude*Math.pow(2,-(t+(get(s)?.discardedRunElapsed||0))/table.online.halfLife);
    if(has(s,prefix+'2'))return table.steady;
    if(has(s,prefix+'3'))return table.offline.floor+table.offline.amplitude*(-Math.expm1(-Math.LN2*t/table.offline.halfLife));
    return prefix==='E2-'?1:0;}
  function lateTempoMultiplier(s,tier){
    const n=get(s),upgrades=n?.upgrades,rule=C.lateTempo[tier];
    if(upgrades?.[`E${tier}-1`]){
      const elapsed=n.runElapsed+(n.discardedRunElapsed||0);
      const fraction=Math.min(1,elapsed/(rule.minutes*60));
      return rule.onlineStart+(rule.onlineEnd-rule.onlineStart)*fraction;
    }
    if(upgrades?.[`E${tier}-2`])return rule.steady;
    if(upgrades?.[`E${tier}-3`]){
      const fraction=Math.min(1,n.runElapsed/(rule.hours*3600));
      return rule.offlineStart+(rule.offlineEnd-rule.offlineStart)*fraction;
    }
    return 1;
  }
  const tempoMultiplier=s=>B.BN((has(s,'E1')?C.quickMultiplier:1)*tempoValue(s,C.tempo,'E2-'));
  const dynamicTempo=s=>['E2-1','E2-3','E3-1','E3-3'].some(id=>has(s,id));
  function softcapWeakening(s,stage){const stages=WIS.Core.Config.scales,early=stages.findIndex(x=>x.name===stage)<=stages.findIndex(x=>x.name===C.earlyLastStage);
    const b=has(s,early?'B3-1':'B3-2')?C.softcapWeakening:0,e=tempoValue(s,C.softcapTempo,'E3-');return 1-(1-b)*(1-e);}
  function interpolate(softened,raw,w){if(w<=0)return softened;if(w>=1)return raw;if(B.lte(raw,0))return B.BN(0);if(B.lte(softened,0))return B.BN(0);
    return B.pow10(B.add(B.mul(B.log10(softened),1-w),B.mul(B.log10(raw),w)));}
  // Pre-science saves and runtimes need no contract reader.
  function bigContractMultiplier(s){
    const x=s.cultivation?.systems?.science;
    return x?.remaining?WIS.Cultivation.Science.contractMultiplier(x):1;
  }
  function applyBigContract(s,value){
    const factor=bigContractMultiplier(s);
    return factor===1?value:WIS.Cultivation.Science.scaleGain(value,factor);
  }
  // Fractals and construction points also have a cultivation exponent. G and TREE progress do not.
  const finalBigGain=(s,value)=>applyBigContract(s,WIS.Core.Penalties.cultivationGain(s,value));
  // Only on-demand readers supply a breakdown. Retain the original arithmetic
  // order and report the operands themselves, including any challenge divisors.
  function commonFractalGain(s,parts){
    const tempo=lateTempoMultiplier(s,4),adventurer=WIS.Cultivation.AdventurerModel?.big(s,false)??1;
    let m=B.mul(tempo,adventurer);
    if(WIS.Cultivation.Mystic?.enabled(s)){
      const M=WIS.Cultivation.Mystic,x=M.get(s);
      const mystic=(1+.03*M.knowledge(x).grand.length)*(1+M.treasureBonus(11,x.items[11]));
      m=B.mul(m,mystic);if(parts)parts.mystic=mystic;
    }
    if(parts)Object.assign(parts,{tempo,adventurer});
    const x=s.cultivation.systems.science;
    if(x&&WIS.Cultivation.Science.active(s)){
      if(x.reality&&!x.trial){
        const reality=WIS.Cultivation.RealityModel.fractalFactor(s,x);
        m=B.mul(m,reality);
        if(parts)parts.reality=reality;
      }
      if(x.tech.E0){
        const locks=1.25**x.locks;
        m=B.mul(m,locks);
        if(parts)parts.locks=locks;
      }
      if(x.tech.E1){
        const probe=1+.2*WIS.Cultivation.ScienceEconomy.kinds(x);
        m=B.mul(m,probe);
        if(parts)parts.probe=probe;
      }
    }
    if(rewardUnlocked(s,'trueG1')){
      m=B.mul(m,C.fractalReward);
      if(parts)parts.reward=C.fractalReward;
    }
    const paths=WIS.Meta.Achievements.singleUniverseCount(s);
    if(paths)m=B.mul(m,4**paths);
    return m;
  }
  function fractalStockLog(s,order){
    const N=WIS.Meta.BigNumbers;
    return WIS.Core.Amount?.enabled()?WIS.Core.Effects.productionMagnitude(N.quantity(s,order)):
      B.log10(B.add(N.amount(s,order),C.fractalLogOffset));
  }
  function fractalGainMultiplier(s,order,parts){
    return fractalOrderGain(s,order,parts,commonFractalGain(s,parts),
      i=>B.add(1,B.pow(fractalStockLog(s,i),C.fractalPower)));
  }
  // One private post-TREE, pre-fractal sample. No values from this
  // closure may be carried into G pricing, previews or the next tick.
  function fractalSample(s){
    const factors=new Array(5);
    const factor=i=>factors[i]??(factors[i]=B.add(1,B.pow(fractalStockLog(s,i),C.fractalPower)));
    let common=null;
    return order=>fractalOrderGain(s,order,null,common??(common=commonFractalGain(s)),factor);
  }
  function fractalOrderGain(s,order,parts,m,factor){
    const A=WIS.Core.Amount,F=WIS.Core.AmountFormulas,whole=A?.enabled();
    if(order===0&&has(s,'C3')){
      const universe=whole?F.power(A.add(1,WIS.Meta.UniverseCoefficients.quantity(s,'universeCoefficient')),4):B.pow(B.add(1,WIS.Meta.UniverseCoefficients.amount(s,'universeCoefficient')),4);
      m=B.mul(m,universe);
      if(parts)parts.universe=universe;
    }
    if(order>0&&has(s,'D2-1')){
      const previous=factor(order-1);
      m=B.mul(m,previous);
      if(parts)parts.previous=previous;
    }
    if(s.activeChallenge==='trueG1')for(let i=0;i<order;i++){
      const divisor=factor(i);
      m=B.div(m,divisor);
      if(parts){
        if(parts.divisors==null)parts.divisors=[];
        parts.divisors.push(divisor);
      }
    }
    return m;
  }
  const safeRank = value => typeof value==='number' && Number.isSafeInteger(value);
  const ranks=()=>WIS.Meta.BigNumbers, exact=()=>ranks().exactRanksEnabled();
  const projected=value=>exact()?ranks().rankProjection(value):B.BN(value);
  const rankOffset = (value,offset) => safeRank(value) ? Math.max(0,value-offset) : exact()?projected(ranks().rankOffsetValue(value,offset)):B.max(0,B.sub(value,offset));
  const challengeGExponent = g => safeRank(g) ? 1+C.gChallengeCoefficient*g : B.add(1,B.mul(C.gChallengeCoefficient,exact()?projected(g):g));
  // Historical pre-capacity save migration basis; current costs use gRequirement.
  function gBaseRequirement(s,g){
    const base=B.pow(C.gRequirement,s.activeChallenge==='trueGraham'?challengeGExponent(g):1);
    return rewardUnlocked(s,'trueGraham')?B.pow(base,C.gRewardExponent):base;
  }
  // Raw baseline includes challenge difficulty and the G64 capacity curve.
  // Modifiers then run in order: D6 subtraction/floor, D4 division, reward power.
  function gRequirementBeforeRank(s,g){
    const base=B.pow(C.gRequirement,s.activeChallenge==='trueGraham'?challengeGExponent(g):1);
    const factor=B.add(1,B.div(rankOffset(g,C.gCapacityStart),C.gCapacityDivisor));
    const capacity=s.activeChallenge!=='trueGraham'&&C.gCapacityPower===2?B.mul(factor,factor):B.pow(factor,C.gCapacityPower);
    return B.mul(base,capacity);
  }
  function gDivisorFactor(s){
    if(!has(s,'D4'))return B.ONE;const n=ranks().get(s),basis=n.rankBasis?.tree;
    if(!exact()||!basis)return B.pow(C.treeGBase,rankOffset(n.tree.rank,C.treeGStart));
    return {base:C.treeGBase,rank:ranks().rankOffsetValue(n.tree.rank,C.treeGStart),origin:ranks().rankOffsetValue(basis.originRank,C.treeGStart),anchor:B.pow(C.treeGBase,rankOffset(ranks().legacyRankProjection(basis.originRank),C.treeGStart))};
  }
  const gRequirementDivisor=s=>exact()?ranks().factorValue(gDivisorFactor(s)):has(s,'D4')?B.pow(C.treeGBase,rankOffset(ranks().get(s).tree.rank,C.treeGStart)):B.ONE;
  function gRequirementAfterRank(s,value){
    const divided=exact()?WIS.Core.RankMath.evaluatePowerRatio([value],[gDivisorFactor(s)]):B.div(value,gRequirementDivisor(s));
    return rewardUnlocked(s,'trueGraham')&&B.gt(divided,1)?B.pow(divided,C.gRewardExponent):divided;
  }
  function gRankPolynomial(s,g){
    if(B.lt(g,C.gCapacityStart)||s.activeChallenge==='trueGraham'||C.gCapacityPower!==2)return null;
    const h=C.gCapacityStart-C.gCapacityDivisor,a=B.sub(g,h);
    const length=B.div(B.mul(C.gCapacityDivisor,C.gCapacityDivisor),C.gRequirement);
    const offset=B.div(B.sub(a,length),length);
    return {constant:B.sub(B.mul(a,offset),h),linear:B.add(1,B.mul(2,offset)),quadratic:B.div(1,length)};
  }
  function gRequirement(s,g){
    const raw=gRequirementBeforeRank(s,g);
    const afterRank=has(s,'D6')?B.max(C.gRankMinimum,B.sub(raw,exact()?projected(g):g)):raw;
    return gRequirementAfterRank(s,afterRank);
  }
  function gSpeedBeforeContract(s,parts){
    const bonus=lateTempoMultiplier(s,5);
    let tempo=B.BN(bonus*2**WIS.Meta.Achievements.singleUniverseCount(s));
    if(WIS.Cultivation.Mystic?.enabled(s)){
      const mystic=1+.02*WIS.Cultivation.Mystic.countWins(s);
      tempo=B.mul(tempo,mystic);if(parts)parts.mystic=mystic;
    }
    if(parts)parts.tempo=bonus;
    if(!has(s,'D12'))return tempo;
    const N=WIS.Meta.BigNumbers,whole=WIS.Core.Amount?.enabled();
    // All five fractal stocks are sampled at the online step's start. Offline
    // captures this factor in the existing frozen G income, exactly once.
    // The fourth-arrow exposure integral stays in BigNumbers unchanged.
    return C.superFractalWeights.reduce((total,weight,order)=>{
      const log=whole?WIS.Core.Effects.productionMagnitude(N.quantity(s,order)):B.log10(B.add(1,N.amount(s,order)));
      const multiplier=B.add(1,B.mul(weight,log));
      if(parts){
        if(parts.fractals==null)parts.fractals=[];
        parts.fractals.push(multiplier);
      }
      return B.mul(total,multiplier);
    },tempo);
  }
  // The contract also accelerates Q itself. This factor applies to new G progress only.
  const gSpeedMultiplier=(s,parts)=>applyBigContract(s,gSpeedBeforeContract(s,parts));
  function treeGainMultiplier(s,parts){
    const adventurer=WIS.Cultivation.AdventurerModel?.big(s,true)??1;
    const science=s.cultivation.systems.science?.tech.E2&&WIS.Cultivation.Science.active(s)?1+.05*WIS.Cultivation.Science.victories(s):1;
    const g=has(s,'D2-2')?(WIS.Core.Amount?.enabled()
      ?WIS.Core.AmountFormulas.power(WIS.Core.Amount.add(1,WIS.Core.Amount.divide(ranks().rankQuantity(ranks().get(s).gIndex),C.gTreeDivisor)),C.gTreePower)
      :B.pow(B.add(1,B.div(exact()?projected(ranks().get(s).gIndex):ranks().get(s).gIndex,C.gTreeDivisor)),C.gTreePower)):1;
    const tempo=lateTempoMultiplier(s,6),reward=rewardUnlocked(s,'trueTree3')?C.treeReward:1;
    const proficiency=3**WIS.Meta.Achievements.singleUniverseCount(s);
    if(parts)Object.assign(parts,{adventurer,science,g,tempo,reward,proficiency});
    const raw=B.mul(adventurer,B.mul(science,B.mul(g,tempo*reward*proficiency)));
    if(!WIS.Cultivation.Mystic?.enabled(s))return raw;
    const mystic=1+.03*WIS.Cultivation.Mystic.list(s.cultivation.systems.mystic).length;
    if(parts)parts.mystic=mystic;
    return B.mul(raw,mystic);
  }
  function effects(s){
    const tempo=tempoMultiplier(s);
    return [
      {id:'infinityJ',name:'无限节奏',group:'无限',target:'joules',layer:'regionMultiplier',value:tempo},
      {id:'infinityPower',name:'无限节奏',group:'无限',target:'power',layer:'regionMultiplier',value:new B.Decimal(tempo)},
      {id:'infinityGoogol',name:'古戈尔适应',group:'无限',target:'googolPenalty',layer:'strengthMultiplier',value:has(s,'B4')?1-C.googolWeakening:1}
    ];
  }
  const isInfinityChallenge=id=>C.challenges[id]?.resetLevel==='infinity';
  const isChallengeActive=(s,id)=>id==='infinityRing'?get(s).ringChallengeActive===true:id==='daluoCultivation'?!!get(s).daluoPath:s.activeChallenge===id;
  function challengeEntryAllowed(s,id){const def=C.challenges[id],n=get(s);if(!isInfinityChallenge(id)||WIS.Cultivation.Mystic?.frozen(s)||s.activeChallenge||WIS.Cultivation.Adventurer?.inHeart(s))return false;
    if(def.ringReset&&(n.ringChallengeActive||n.daluoPath))return false;
    return def.unlockAchievementKey?WIS.Meta.Achievements.has(s,def.unlockAchievementKey):n.unlocked&&n.upgradesUnlocked&&has(s,def.infinityUpgrade);}
  function recordChallengeReward(s,id){
    WIS.Core.Runtime.assertMutable();if(!isInfinityChallenge(id))throw Error('不是无限挑战');
    if(rewardUnlocked(s,id))return false;const n=get(s);s.meta.infinity={...n,challengeRewards:{...n.challengeRewards,[id]:true}};WIS.Core.Effects.invalidate();return true;
  }
  function rapidChallengeStepSeconds(s,seconds) {
    const remaining=C.fastSeconds-(s.activeChallengeElapsedSeconds+(s.meta.challenges.discardedElapsedSeconds||0)),cadence=WIS.Core.Config.fixedSettlement.discreteCadenceSeconds;
    return Math.min(seconds,cadence,remaining>1e-9?remaining:cadence);
  }
  function rapidPointMultiplier(s) {
    if(!rewardUnlocked(s,'infinityFast'))return B.ONE;
    if(amountModel()){
      const A=amount(),F=WIS.Core.AmountFormulas,stock=WIS.Meta.Treasures.quantity(s,'cosmicWill');
      return B.add(1,F.log10(A.add(C.fastLogOffset,F.log10(A.add(stock,C.fastStockOffset)))));
    }
    const stock=WIS.Meta.Treasures.count(s,'cosmicWill');
    return B.add(1,B.log10(B.add(C.fastLogOffset,B.log10(B.add(stock,C.fastStockOffset)))));
  }
  // Refund only the purchases being removed, at their recorded cost.
  const tempoPurchase=row=>C.nodes[row.nodeId]?.branch==='tempo';
  // Silver Sea pays on TREE eligibility even while a manual reset is locked.
  function previewRebirth(s,options={},n=get(s)) {
    const quote=rebirthQuote(s,options,n),block=WIS.Cultivation.Adventurer?.heartResetBlock(s);
    return block?{...quote,allowed:false,block}:quote;
  }
  function rebirthQuote(s,{respec=false,challengeKey=null,terminal=false}={},n=get(s)) {
    const rank=WIS.Meta.BigNumbers.get(s).tree.rank;
    const reached=ranks().rankCompare(rank,C.minimumTree)>=0;
    // A rebirth settles the replay on its private reset input. Previewing
    // the main run must not settle it or allow a nested challenge.
    const science=s.cultivation?.systems?.science;
    const blocked=WIS.Cultivation.Mystic?.frozen(s)||science?.trial||(science?.replay&&challengeKey!=null);
    if(respec!==false&&respec!==true&&respec!=='tempo')throw Error('未知的无限重置范围');
    const ledger=n.purchaseLedger||[];
    const refundRows=respec==='tempo'?ledger.filter(tempoPurchase):ledger;
    const allowed=!blocked&&(respec!=='tempo'||refundRows.length>0)&&(challengeKey!=null?(!respec&&challengeEntryAllowed(s,challengeKey)):
      n.unlocked&&(respec?n.upgradesUnlocked:reached));
    // Expiry can force the reset, never the eligibility for a payout.
    const noPoints=!reached||C.challenges[challengeKey]?.ringReset||(terminal&&!allowed);
    let multiplier=B.BN(has(s,'B2')?C.pointMultiplier:1);
    multiplier=B.mul(B.mul(multiplier,rapidPointMultiplier(s)),WIS.Meta.Achievements.multiverseAchievementMultiplier(s,"infiniteMultiverse"));
    // The permanent curve uses this run's TREE rank. Infinity Power stays additive before multipliers.
    if(amountModel()){
      const A=amount(),Q=WIS.Core.RankBudget.Q,L=WIS.Core.AmountLedger,value=Q.fromRank(rank),base=WIS.Meta.Achievements.has(s,'seventhTree')?Q.add(Q.decimal(3),Q.divide(Q.multiply(Q.subtract(value,Q.decimal(3)),Q.subtract(value,Q.decimal(2))),Q.decimal(2))):value;
      const fullBase=A.fromParts(0,L.fromQ(base)),points=noPoints?A.from(0):A.integerPart(A.multiply(A.add(fullBase,WIS.Meta.Achievements.has(s,'infinityPower')?3:0),multiplier));
      const earned=A.add(countQuantity(A.field(n,'totalPointsEarned')),points),candidateCap=has(s,'B1-1')?A.scale(earned,C.treasureCap):A.from(C.treasureCap),cap=A.compare(candidateCap,C.treasureCap)>=0?candidateCap:A.from(C.treasureCap),refund=respec?refundRows.reduce((v,row)=>A.add(v,paidQuantity(row)),A.from(0)):A.from(0);
      return {allowed,points:A.project(points),cap:A.project(cap),refund:A.project(refund),quantities:{points,cap,refund},rebirthCount:n.rebirthCount};
    }
    let base;
    if(exact()&&!safeRank(rank)){
      const Q=WIS.Core.RankBudget.Q;const value=Q.fromRank(rank);
      base=Q.project(WIS.Meta.Achievements.has(s,'seventhTree')?Q.add(Q.decimal(3),Q.divide(Q.multiply(Q.subtract(value,Q.decimal(3)),Q.subtract(value,Q.decimal(2))),Q.decimal(2))):value);
    }else base=WIS.Meta.Achievements.has(s,'seventhTree')?B.add(3,B.div(B.mul(B.sub(rank,3),B.sub(rank,2)),2)):B.BN(rank);
    const points=noPoints?B.BN(0):B.mul(B.add(base,WIS.Meta.Achievements.has(s,'infinityPower')?3:0),multiplier).floor();
    const earned=B.add(n.totalPointsEarned,points),cap=has(s,'B1-1')?B.max(C.treasureCap,B.mul(C.treasureCap,earned)):B.BN(C.treasureCap);
    return {allowed,points,cap,refund:respec?ledgerTotal(refundRows):B.BN(0),rebirthCount:n.rebirthCount};
  }
  // A replay pauses passive main-run income even when manual rebirth is available.
  function silverSeaActive(s){
    return WIS.Meta.Achievements.has(s,'silverSea')&&!WIS.Cultivation.ScienceReplay?.isolated(s)&&
      WIS.Meta.HighMultiverse.currentOrder(s)!=='0';
  }
  function silverSeaQuantityRate(s){
    const A=amount();
    if(!silverSeaActive(s))return A.from(0);
    const v=rebirthQuote(s);
    return v.allowed?A.divide(v.quantities.points,100):A.from(0);
  }
  function silverSeaRate(s) {
    if(amountModel())return amount().project(silverSeaQuantityRate(s));
    if(!silverSeaActive(s))return B.ZERO;
    const v=rebirthQuote(s);
    return v.allowed?B.div(v.points,100):B.ZERO;
  }
  function awardSilverSea(s,seconds,rate) {
    WIS.Core.Runtime.assertMutable();
    if(amountModel()){
      const A=amount(),time=A.from(seconds),source=A.from(rate),gain=A.multiply(time,source);if(A.compare(gain,0)===0)return B.ZERO;
      const n=get(s),total=A.add(fractionValue(n.silverSeaProgress),gain),whole=A.integerPart(total),rest=A.subtract(total,whole),next={...n,...A.fieldParts(countQuantity(A.add(quantity(s),whole)),'points'),...A.fieldParts(countQuantity(A.add(quantity(s,'totalPointsEarned'),whole)),'totalPointsEarned'),silverSeaProgress:fractionRecord(rest)};
      s.meta={...s.meta,infinity:next};return A.project(whole);
    }
    const dt=B.parseFinite(seconds),r=B.parseFinite(rate);
    if(!dt||!r||B.lt(dt,0)||B.lt(r,0))throw Error('银海收益参数无效');
    const gain=B.mul(r,dt);if(!B.isFiniteBN(gain))throw Error('银海收益无法表示');
    if(B.eq(gain,0))return B.ZERO;
    const n=get(s),L=WIS.Meta.TreasureLedger,p=normalizeSilverSeaProgress(n.silverSeaProgress);
    // Separate the integer gain before accumulating sub-point progress. Huge
    // income must not erase a saved fraction or require a huge-minus-one sum.
    let whole=gain.floor();
    const fraction=L.add([1,B.BN(p.remaining).neg(),p.carry],L.subtract([gain],[whole]));
    const crosses=L.compare(fraction,[1])>=0;
    const rest=crosses?L.subtract(fraction,[1]):fraction;
    if(L.sign(rest)<0||L.compare(rest,[1])>=0)throw Error('银海小数边界无法表示');
    if(crosses)whole=B.add(whole,1);
    const remaining=L.value(L.subtract([1],rest));
    const carry=L.value(L.subtract(rest,L.subtract([1],[remaining])));
    const next={...n,points:money(B.add(n.points,whole)),totalPointsEarned:money(B.add(n.totalPointsEarned,whole)),
      silverSeaProgress:{version:1,requirement:"1",remaining:String(remaining),carry:String(carry)}};
    s.meta={...s.meta,infinity:next};return whole;
  }
  // A serialized UI command cannot impersonate a settlement boundary.
  const deadline=Symbol('science deadline');
  function prepareTerminal(s,seconds,offline=false){
    const remaining=s.cultivation.systems.science?.remaining;
    if(!(remaining>0&&Math.abs(remaining-seconds)<=1e-8))throw Error('终末契约未到期');
    return prepareRebirth(s,{terminal:deadline,offline});
  }
  function prepareRebirth(s,options={}) {
    WIS.Core.Runtime.assertMutable();const old=normalize(get(s),s.unlockedAchievements.tree3===true),v=previewRebirth(s,options,old);
    if(v.block)throw Error(v.block);
    const terminal=options.terminal===deadline;
    if(options.terminal&&!terminal)throw Error('终末清算仅允许由到期结算触发');
    if(!terminal&&!v.allowed)throw Error('当前不能无限转生');
    if(options.expectedRebirthCount!=null&&options.expectedRebirthCount!==old.rebirthCount)throw Error('无限周目已改变');
    if(v.allowed&&old.rebirthCount>=Number.MAX_SAFE_INTEGER)throw Error('无限转生次数超出安全范围');
    if(C.challenges[options.challengeKey]?.ringReset) {
      // An outer challenge must allow the inner system challenges needed for realm 7.
      const next=WIS.Core.State.fresh();
      next.core.runtime.compensation=WIS.Simulation.Compensation.copyForRebirth(s);
      if(s.cultivation.systems.mystic)next.cultivation.systems.mystic=WIS.Cultivation.Mystic.reset(s.cultivation.systems.mystic,'outer');
      if(s.cultivation.systems.adventurer)next.cultivation.systems.adventurer=WIS.Cultivation.Adventurer.reset(s.cultivation.systems.adventurer,'outer');
      if(s.cultivation.systems.science)next.cultivation.systems.science=WIS.Cultivation.Science.reset(s.cultivation.systems.science,'outer');
      next.unlockedAchievements={...s.unlockedAchievements};
      WIS.Core.Reset.applyChallengePlan(next,s,'outer');
      if(s.meta.martialQualifications.shatterVoid)next.meta.martialQualifications.shatterVoid=true;
      if(WIS.Cultivation.Martial.emperorPurchased(s))next.meta.martialQualifications.emperorTribulation=true;
      for(const key of WIS.Cultivation.Martial.essenceKeys)
        if(WIS.Cultivation.Martial.essenceUnlocked(s,key))next.meta.martialQualifications[key]=true;
      next.totalElapsedSeconds=s.totalElapsedSeconds;
      next.meta.highMultiverse=WIS.Meta.HighMultiverse.rebirthState(s);
      WIS.Core.Reset.preservePlayerRecords(next,s);
      const paths=WIS.Cultivation.PathStatistics.archive(s,true);
      if(paths)next.meta.statistics.pathProgress=paths;
      next.core.runtime.randomState=s.core.runtime.randomState;
      // Keep the infinity economy together so retained upgrades remain valid and refundable.
      next.meta.infinity={...next.meta.infinity,unlocked:old.unlocked,upgradesUnlocked:old.upgradesUnlocked,
        points:old.points,totalPointsEarned:old.totalPointsEarned,...(amountModel()?{pointsResidual:old.pointsResidual.slice(),totalPointsEarnedResidual:old.totalPointsEarnedResidual.slice()}:{}),silverSeaProgress:old.silverSeaProgress,upgrades:old.upgrades,
        purchaseLedger:old.purchaseLedger,challengeRewards:old.challengeRewards.infinityFast?{infinityFast:true}:{},ringChallengeActive:options.challengeKey==='infinityRing',
        daluoPath:options.challengeKey==='daluoCultivation'?'pending':null,daluoVictories:old.daluoVictories};
      const records=WIS.Core.Reset.captureOuterRecords(s,options.challengeKey);
      if(records!==undefined)next.meta.infinity.outerRecords=records;
      return WIS.Core.Reset.finalizeRebirth(next);
    }
    const challengeEntry=options.challengeKey!=null;
    const settledMeta=WIS.Cultivation.Martial.prepareHeartLoss(s);
    if(settledMeta) {
      s=WIS.Core.State.cloneForSimulation(s);
      s.meta=settledMeta;
    }
    const next=WIS.Core.Reset.apply('infinity',s,()=>WIS.Core.State.fresh(),{context:{infinityChallenge:challengeEntry,heartLossSettled:true,mysticForced:!!(terminal||options.respec||options.challengeKey==='infinityFast')}});
    const retained=!challengeEntry&&WIS.Core.Reset.preservesContent('infinity',s);
    if(!retained)for(const key of WIS.Meta.Treasures.keys){
      if(amountModel()){const A=amount(),stock=A.fromParts(0,WIS.Meta.TreasureLedger.stock(s,key)),kept=A.compare(stock,v.quantities.cap)<=0?stock:v.quantities.cap;WIS.Meta.TreasureLedger.write(next,key,A.words(kept),true);}
      else {const kept=B.min(WIS.Meta.Treasures.count(s,key),v.cap);WIS.Meta.TreasureLedger.write(next,key,[kept],true);}
    }
    next.meta.infinity={...old,...(amountModel()?{...amount().fieldParts(amount().add(amount().field(old,'points'),v.quantities.points),'points'),...amount().fieldParts(amount().add(amount().field(old,'totalPointsEarned'),v.quantities.points),'totalPointsEarned')}:{points:B.add(old.points,v.points),totalPointsEarned:B.add(old.totalPointsEarned,v.points)}),rebirthCount:old.rebirthCount+(v.allowed?1:0),unlocked:old.unlocked||v.allowed,upgradesUnlocked:old.upgradesUnlocked||v.allowed,runElapsed:retained?old.runElapsed:0,discardedRunElapsed:retained?old.discardedRunElapsed:0};
    if(terminal){
      if(options.offline){
        const signed=s.cultivation.systems.science;
        // Display receipt only. Points and eligibility use this exact rebirth quote.
        next.cultivation.systems.science.offlineSettlement={
          stamp:signed.elapsed,tier:signed.contractTier??0,counted:v.allowed,points:String(v.points),clockSeconds:0
        };
      }
      WIS.Core.Reset.restoreOuterRecords(next,old.daluoPath?'daluoCultivation':'infinityRing');
      next.meta.infinity.daluoPath=null;next.meta.infinity.ringChallengeActive=false;
      next.activeChallenge=null;delete next.meta.challenges.returnPoint;
    }
    const mystic=next.cultivation.systems.mystic;
    if(mystic&&!terminal&&!challengeEntry&&!options.respec&&WIS.Cultivation.Mystic.enabled(s)&&v.allowed)WIS.Cultivation.Mystic.grant(mystic.h.journey,20);
    if(mystic&&!retained)mystic.items=mystic.items.map(n=>amountModel()?
      amount().compare(n,v.quantities.cap)>0?Number(v.cap):n:B.gt(n,v.cap)?Number(v.cap):n);
    const adventurer=next.cultivation.systems.adventurer;
    if(adventurer&&!retained)adventurer.items=adventurer.items.map(n=>B.gt(n,v.cap)?Number(v.cap):n);
    const science=next.cultivation.systems.science;
    if(science?.spaceStock&&!retained)science.spaceStock=science.spaceStock.map(n=>B.gt(n,v.cap)?Number(v.cap):n);
    if(science&&!retained)science.stock=science.stock.map(n=>B.gt(n,v.cap)?Number(v.cap):n);
    if(challengeEntry){next.activeChallenge=options.challengeKey;next.activeChallengeElapsedSeconds=0;next.meta.challenges.discardedElapsedSeconds=0;}
    if(options.respec){
      const n=next.meta.infinity;
      if(amountModel())Object.assign(n,amount().fieldParts(amount().add(amount().field(n,'points'),v.quantities.refund),'points'));
      else n.points=B.add(n.points,v.refund);
      n.purchaseLedger=options.respec==='tempo'?old.purchaseLedger.filter(row=>!tempoPurchase(row)):[];
      n.upgrades=Object.fromEntries(n.purchaseLedger.map(row=>[row.nodeId,true]));
    }
    if(has(next,'C2') && next.cultivationAutomationTarget)
      WIS.Cultivation.ImmortalLogic.applyCultivationSelection(next,next.cultivationAutomationTarget==='immortal'?'仙道':next.cultivationAutomationTarget==='mystic'?'神秘学':next.cultivationAutomationTarget==='adventurer'?'职业者':next.cultivationAutomationTarget==='science'?'科幻':'武道');
    // Old time and pending work belong to the old run. Runtime cancels their generations on install.
    if(!retained){const ledger=s.core.runtime.timeLedger;next.core.runtime.timeLedger={...WIS.Core.State.fresh().core.runtime.timeLedger,discardedClock:ledger.discardedClock,discardedGame:ledger.discardedGame,lastDiscard:ledger.lastDiscard};}
    next.core.runtime.compensation=WIS.Simulation.Compensation.copyForRebirth(s);
    // Reset.apply already credited this life, including Fast and terminal resets.
    return WIS.Core.State.normalizeDomain(WIS.Core.State.toSerializable(next));
  }
  function commitRebirth(options,host) {
    const original=host.getState(),next=prepareRebirth(original,options),snapshot=host.capture();
    if(host.getState()!==original)throw Error('无限转生起始状态已改变');
    try {host.cancel();host.install(next);if(host.save()===false)throw Error("无限转生保存失败");}
    catch(error){host.restore(snapshot);throw error;}
    return next;
  }
  WIS.Meta.Infinity=Object.freeze({cultivationActionStatus,prepareCultivationAction,changeCultivation,fresh,normalize,get,quantity,investedQuantity,silverSeaQuantityRate,has,hasInfinityUpgrade:has,status,purchase,invested,previewRebirth,silverSeaRate,awardSilverSea,prepareRebirth,
    prepareTerminal,commitRebirth,completed,rewardUnlocked,isInfinityChallenge,isChallengeActive,challengeEntryAllowed,recordChallengeReward,rapidChallengeStepSeconds,rapidPointMultiplier,tempoMultiplier,lateTempoMultiplier,dynamicTempo,softcapWeakening,interpolate,bigContractMultiplier,applyBigContract,finalBigGain,fractalGainMultiplier,fractalSample,gDivisorFactor,gBaseRequirement,gRequirementBeforeRank,gRequirementDivisor,gRequirementAfterRank,gRankPolynomial,gRequirement,gSpeedBeforeContract,gSpeedMultiplier,treeGainMultiplier,effects});
}(window.WIS));
