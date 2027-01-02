(function defineResetProfiles(WIS) {
  "use strict";

  const { BN, isDecimal } = WIS.Core.BigNum;
  const profiles = new Map();
  const REBIRTH_LEVEL = Object.freeze({ SYSTEM: 1, CHALLENGE: 2, INFINITE: 3 });
  const currentRebirthStatistics = Object.freeze([
    "currentRebirthHighestJ", "currentRebirthTotalJ", "currentRebirthHighestPower",
    "currentRebirthTotalPower", "currentRebirthHighestScaleIndex", "currentRebirthHighestMana",
    "currentRebirthTotalMana", "currentRebirthHighestImmortalPower",
    "currentRebirthTotalImmortalPower", "currentRebirthHighestCultivationRealmLevel"
  ]);
  const clone = (value) => {
    if (isDecimal(value)) return BN(value);
    if (Array.isArray(value)) return value.map(clone);
    if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, clone(entry)]));
    return value;
  };
  const getPath = (root, path) => path.split(".").reduce((value, key) => value?.[key], root);
  const setPath = (root, path, value) => {
    const keys = path.split(".");
    const finalKey = keys.pop();
    const parent = keys.reduce((target, key) => (target[key] || (target[key] = {})), root);
    parent[finalKey] = clone(value);
  };

  function register(id, profile) {
    if (!id || profiles.has(id)) throw new Error(`重置配置重复或无效：${id}`);
    profiles.set(id, Object.freeze({
      id,
      base: "fresh",
      rebirthLevel: null,
      rebirthType: null,
      preserve: [],
      clear: [],
      preservePaths: [],
      clearPaths: [],
      ...profile
    }));
  }

  function describe(id) {
    return profiles.get(id) || null;
  }

  // A challenge entry at the outer level starts a separate run. An ordinary
  // rebirth *inside* it still uses the normal infinity rules.
  function legacyRewardReplay(){
    const r=WIS.Core.Runtime;
    return r?.has?.('legacyRewardReplay')&&r.call('legacyRewardReplay')===true;
  }
  function legacyMahayanaReplay(){
    const r=WIS.Core.Runtime;
    return legacyRewardReplay() || (r?.has?.('legacyMahayanaReplay') && r.call('legacyMahayanaReplay')===true);
  }
  function mahayanaNotice(source,active){
    if(!WIS.Meta.Achievements.has(source,"mahayana"))return "";
    return active?"「大乘」生效，本轮转世 3/3，转世重修效果补齐至 3 层。":"启用仙道时，「大乘」自动补齐 3 层转世重修效果。";
  }
  function keepsChallengeTeam(s,key) {
    return key!=="fiveMisfortunes" && !!s.cultivation.additional?.length && !s.meta.infinity.daluoPath;
  }

  function threeDeficienciesPower(source) {
    return WIS.Meta.Achievements.has(source, "threeDeficiencies") ? 1000 : 0;
  }

  function initialPowerNotice(source) {
    const power = threeDeficienciesPower(source);
    return power ? "「三缺」提供 " + power + " 初始战力。" : "";
  }

  function grantThreeDeficienciesPower(next, { source = next, settle } = {}) {
    const base = threeDeficienciesPower(source);
    if (!base) return 0;
    const gained = settle ? settle(base) : base;
    if (WIS.Core.Amount?.enabled()) WIS.Core.Resources.creditExact("core.power", gained, next);
    else WIS.Core.Resources.add("power", gained, next);
    for (const key of ["totalPower", "lifetimeTotalPower", "currentRebirthTotalPower"])
      WIS.Core.State.addStatistic(next, key, gained);
    return gained;
  }

  // One credit per new life, before deriving its peaks and scale. A restored
  // challenge snapshot never crosses this boundary. Old journals keep their
  // original system-only award at the immortal action boundary.
  function finalizeRebirth(next) {
    const awarded = !legacyRewardReplay() && grantThreeDeficienciesPower(next);
    if (awarded && next.activeChallenge === "blackHole") {
      // A black hole deliberately disables the load-time base tier estimate.
      // Use the new life's loss-adjusted requirement, never the old run's.
      const balance = WIS.Core.Amount?.enabled() ? WIS.Core.Resources.readExact("core.power", next) : next.power;
      next.highestScaleIndex = WIS.Core.Runtime.withState(next, () => WIS.Power.ScaleLogic.scaleIndexForPower(balance));
    }
    return WIS.Core.State.normalizeDomain(WIS.Core.State.toSerializable(next));
  }

  function challengePlan(s,kind) {
    if(!['scatter','reincarnation','challenge','infinity','outer','cultivation'].includes(kind))
      throw Error('未登记挑战重置类型 '+kind);
    const outer=kind==='outer',lower=!outer&&kind!=='infinity';
    const systems=lower||(!outer&&WIS.Meta.Achievements.has(s,'eternalWitness'));
    const cfg=WIS.Meta.InfinityConfig;
    const groups={'B1-2':cfg.retainedChallenges,...cfg.retainedChallengeGroups};
    const byKey=new Map();
    for(const [node,keys] of Object.entries(groups))for(const key of keys)byKey.set(key,node);
    const keep=new Set(),clear=[],preserved=[];
    for(const [key,d] of Object.entries(WIS.Core.Config.challenges)){
      const node=byKey.get(key);
      if(!d.system&&!node&&!cfg.challenges[key])throw Error('未登记挑战保留规则 '+key);
      const retained=lower||(d.system?systems:!outer&&node&&WIS.Meta.Infinity.has(s,node));
      if(retained)keep.add(key);
      if(s.challengeCompletions[key]>0)(retained?preserved:clear).push(d.name);
    }
    return {systems,keep,clear,preserved};
  }
  function applyChallengePlan(next,s,kind){
    const {systems,keep}=challengePlan(s,kind);
    const source=s.meta.challenges,target=next.meta.challenges;
    for(const key of keep)if(s.challengeCompletions[key]>0)next.challengeCompletions[key]=s.challengeCompletions[key];
    // Store the former best separately only when an effective record expires.
    // Old saves already hold the effective value. Never reconstruct it from history.
    const M=WIS.Cultivation.Martial,A=WIS.Core.Amount;
    if(source.dragonlessHistory)target.dragonlessHistory=clone(source.dragonlessHistory);
    if(source.qiLayerHistory)target.qiLayerHistory=source.qiLayerHistory;
    if(legacyRewardReplay()){
      if(source.dragonlessBestHeart)target.dragonlessBestHeart=clone(source.dragonlessBestHeart);
      if(systems)next.bestQiLayer=s.bestQiLayer;
      return false;
    }
    if(systems){
      next.bestQiLayer=s.bestQiLayer;
      next.threeCorpseChallengesUnlocked=s.threeCorpseChallengesUnlocked;
      if(source.dragonlessBestHeart)target.dragonlessBestHeart=clone(source.dragonlessBestHeart);
    }else{
      if(source.dragonlessBestHeart)target.dragonlessHistory=A.fieldParts(M.dragonlessHistory(s));
      if(s.bestQiLayer>0)target.qiLayerHistory=Math.max(s.bestQiLayer,source.qiLayerHistory||0);
    }
    return systems;
  }
  // Only effective challenge records are suspended. Never store a live attempt,
  // resource wallet, historical maximum or the inner challenge's return point.
  function captureOuterRecords(s,key) {
    const counts={},ch=s.meta.challenges,{science,adventurer,mystic}=s.cultivation.systems;
    for(const [id,n] of Object.entries(ch.challengeCompletions)){
      if(n>0&&!WIS.Meta.InfinityConfig.challenges[id])counts[id]=n;
    }
    const saved={key,counts};
    if(ch.bestQiLayer)saved.qi=ch.bestQiLayer;
    if(ch.threeCorpseChallengesUnlocked)saved.corpse=true;
    if(ch.dragonlessBestHeart)saved.heart=ch.dragonlessBestHeart;
    if(science&&(science.wins?.some(Boolean)||science.archive||science.rebuild?.best&&science.rebuild.best!=='0'))
      saved.science={wins:science.wins,best:science.rebuild.best,archive:science.archive};
    if(adventurer&&(adventurer.heart||adventurer.wins.length))
      saved.adventurer={wins:adventurer.wins,heart:adventurer.heart};
    if(mystic&&(mystic.unity||mystic.readRemainder||mystic.wins.length||mystic.tests.some(Boolean)))
      saved.mystic={wins:mystic.wins,tests:mystic.tests,unity:mystic.unity,readRemainder:mystic.readRemainder};
    if(Object.keys(counts).length||Object.keys(saved).length>2)return JSON.stringify(saved);
  }

  // Validate suspended scores on empty runs with their own permanent unlocks.
  // A string keeps the inactive record immutable across ordinary rebirths.
  function readOuterRecords(s,key) {
    const text=s.meta.infinity.outerRecords;
    const fail=()=>{throw Error('外层挑战封存记录无效');};
    if(typeof text!=='string'||!key)fail();
    const r=JSON.parse(text),systems=s.cultivation.systems,A=WIS.Core.Amount;
    const shape=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>keys.includes(k));
    if(!shape(r,['key','counts','qi','corpse','heart','science','adventurer','mystic'])||r.key!==key||
       !shape(r.counts,Object.keys(WIS.Core.Config.challenges)))fail();
    for(const [id,n] of Object.entries(r.counts)){
      if(WIS.Meta.InfinityConfig.challenges[id]||!Number.isInteger(n)||n<1||n>WIS.Core.Config.challenges[id].maxCompletions)fail();
    }
    if(r.qi!==undefined&&(!Number.isSafeInteger(r.qi)||r.qi<=0))fail();
    if(r.corpse!==undefined&&r.corpse!==true)fail();
    if(r.heart!==undefined){
      const best=A.field(r.heart);
      if(A.compare(best,0)<=0)fail();
      r.heart=A.fieldParts(best);
    }
    if(r.science!==undefined){
      const v=r.science,C=WIS.Cultivation.Science;
      if(!systems.science||!shape(v,['wins','best','archive']))fail();
      const probe=C.reset(systems.science,'outer');
      probe.rebuild.best=v.best;
      if(v.wins!==undefined)probe.wins=v.wins;
      if(v.archive!==undefined)probe.archive=v.archive;
      C.validate(probe,s);
    }
    if(r.adventurer!==undefined){
      const v=r.adventurer,C=WIS.Cultivation.Adventurer;
      if(!systems.adventurer||!shape(v,['wins','heart']))fail();
      C.validate({...C.reset(systems.adventurer,'outer'),wins:v.wins,heart:v.heart},s);
    }
    if(r.mystic!==undefined){
      const v=r.mystic,C=WIS.Cultivation.Mystic;
      if(!systems.mystic||!shape(v,['wins','tests','unity','readRemainder']))fail();
      C.validate({...C.freshRun(systems.mystic,'outer'),wins:v.wins,tests:v.tests,unity:v.unity,readRemainder:v.readRemainder});
    }
    return r;
  }

  function restoreOuterRecords(s,key) {
    if(s.meta.infinity.outerRecords===undefined)return;
    const r=readOuterRecords(s,key),{systems,keep}=challengePlan(s,'infinity');
    const ch=s.meta.challenges,A=WIS.Core.Amount;
    for(const [id,n] of Object.entries(r.counts)){
      if(keep.has(id))ch.challengeCompletions[id]=Math.max(ch.challengeCompletions[id]||0,n);
    }
    if(systems){
      ch.bestQiLayer=Math.max(ch.bestQiLayer,r.qi||0);
      if(r.corpse)ch.threeCorpseChallengesUnlocked=true;
      if(r.heart&&A.compare(A.field(r.heart),WIS.Cultivation.Martial.dragonlessBestHeart(s))>0)
        ch.dragonlessBestHeart=r.heart;
      const {science,adventurer,mystic}=s.cultivation.systems;
      if(r.science){
        const v=r.science,D=WIS.Cultivation.ScienceEconomy,R=WIS.Cultivation.ScienceReplay;
        if(v.wins)science.wins=v.wins.map((won,i)=>won||!!science.wins?.[i]);
        if(D.cmp(v.best,science.rebuild.best)>0)science.rebuild.best=v.best;
        const a=v.archive,b=science.archive;
        if(a&&(!b||D.cmp(a.limit,b.limit)>0||a.limit===b.limit&&D.cmp(R.credit(a)??0,R.credit(b)??0)>0))
          science.archive=a;
      }
      if(r.adventurer){
        adventurer.wins=[...new Set([...adventurer.wins,...r.adventurer.wins])];
        adventurer.heart=Math.max(adventurer.heart,r.adventurer.heart);
      }
      if(r.mystic){
        const v=r.mystic;
        mystic.wins=[...new Set([...mystic.wins,...v.wins])];
        mystic.tests=mystic.tests.map((t,i)=>mystic.wins.includes(i)?null:t||v.tests[i]);
        if(v.unity>mystic.unity||v.unity===mystic.unity&&v.readRemainder>mystic.readRemainder){
          mystic.unity=v.unity;mystic.readRemainder=v.readRemainder;mystic.carry=0;
        }
      }
    }
    delete s.meta.infinity.outerRecords;
  }

  function outerRule(s){
    const n=s.meta.infinity;
    if((n.ringChallengeActive||n.daluoPath)&&n.outerRecords===undefined)
      return '本次没有封存的入场记录，结束时仅保留挑战中取得的进度。';
    return '入场时无限转生次数归零，通关或退出时不恢复入场前的次数。挑战期间入场前的记录不生效。通关或退出时，持有「一证永证」则恢复体系挑战及有效纪录，普通挑战按当时持有的无限强化恢复。新旧成绩取较高值，不恢复入场前的资源和修行进度。';
  }
  function challengeSummary(s,kind,legacyList=false){
    if(legacyRewardReplay())return "";
    const plan=challengePlan(s,kind);
    const text=[plan.systems?'保留体系挑战（含现实挑战）、已购三尸入口、无龙与炼气有效纪录、文明重演有效纪录和快照':'重置体系挑战（含现实挑战）、三尸入口、无龙与炼气有效纪录、文明重演有效纪录和快照，保留历史最高'];
    // All outer entries suspend the same categories. Listing each past win
    // can overflow the 2048-byte journal command when the prompt is echoed.
    const compact=kind==='outer'&&plan.clear.length>0&&!legacyList;
    if(plan.clear.length)text.push(compact?'本轮已完成的 '+plan.clear.length+' 项挑战暂不生效':'清除本轮完成 '+plan.clear.join('、'));
    if(plan.preserved.length)text.push('保留完成 '+plan.preserved.join('、'));
    if(s.activeChallenge&&WIS.Core.Config.challenges[s.activeChallenge]?.manualCompletion)text.push('本次尚未退出结算的纪录不会计入');
    if(s.cultivation.systems.science?.remaining)text.push('本次操作将结束轮回之终末契约，不触发到期清算');
    if(s.cultivation.systems.mystic){
      const note=WIS.Cultivation.Mystic.retention(s,kind);
      text.push(compact?note.replace(/。$/,''):note);
    }
    if(kind==='outer')text.push('已获快速奖励、大罗胜利和永久解锁资格保留',outerRule(s));
    return text.join('。').replace(/。+$/,'')+'。';
  }

  function preservesContent(id,state) {
    return false; // Compatibility query: no achievement preserves all gameplay content.
  }
  // These are player choices and records of manual actions, not owned levels.
  // Use the incoming state: scatter rebuilds martial in its current-domain copy.
  function preservePlayerRecords(next, previous) {
    next.core.preferences = clone(previous.core.preferences);
    const carry=previous.core.runtime.elapsedCarrySeconds;
    if(carry!==undefined&&next.totalElapsedSeconds===previous.totalElapsedSeconds)
      next.core.runtime.elapsedCarrySeconds=carry;
    const before = previous.cultivation.systems, after = next.cultivation.systems;
    next.powerSystem.systems.scale.history = clone(previous.powerSystem.systems.scale.history);
    after.immortal.history = clone(before.immortal.history);
    if (before.immortal.xiuzhen?.history)
      after.immortal.xiuzhen.history = clone(before.immortal.xiuzhen.history);
    if(before.martial?.history)after.martial.history=clone(before.martial.history);
    Object.assign(after.martial.automation, before.martial?.automation);
  }
  function preserveChallengeRecords(next, current) {
    const {reincarnationElapsedSeconds, currentScaleElapsedSeconds} = next.core.runtime;
    next.core.runtime = {...clone(current.core.runtime), reincarnationElapsedSeconds, currentScaleElapsedSeconds};
    const {runElapsed, discardedRunElapsed, daluoPath} = current.meta.infinity;
    Object.assign(next.meta.infinity, {runElapsed, discardedRunElapsed, daluoPath});
    preservePlayerRecords(next, current);
  }

  // Entering a challenge archives the entire martial run. When that same
  // run is reinstated, only later closed runs and the challenge run are new.
  function historyAfterReturn(before, live) {
    const M=WIS.Cultivation.Martial, A=WIS.Core.Amount;
    const original=before.meta.statistics.martialHistory || {};
    const atEntry=M.archiveStatistics(before) || {};
    const closed=live.meta.statistics.martialHistory || {};
    const result={};
    for(const key of M.resourceKeys){
      const read=(rows,field)=>rows[key]?A.field(rows[key],field):A.from(0);
      const run=M.resourceRecord(live,key);
      const extra=A.subtract(read(closed,"total"),read(atEntry,"total"));
      if(A.compare(extra,0)<0)throw Error("武道历史统计与挑战恢复记录不符");
      const total=A.add(A.add(read(original,"total"),extra),run.total);
      if(A.compare(total,0)<=0)continue;
      const archivedPeak=A.compare(extra,0)>0?read(closed,"peak"):read(original,"peak");
      const peak=A.compare(archivedPeak,run.peak)>0?archivedPeak:run.peak;
      // The archived peak may be the restored run's own peak.
      result[key]={...A.boundedFieldParts(A.compare(peak,total)>0?total:peak,"peak"),...A.boundedFieldParts(total,"total")};
    }
    return result;
  }

  // The challenge profile starts fresh and preserves meta. Reverse just
  // the reset-owned fields on a private return point, never on live state.
  function restoreChallenge(next,current,definition) {
    const S=WIS.Core.State, H=WIS.Meta.HighMultiverse;
    const old=next.meta, live=S.cloneForSimulation(current);
    const history=historyAfterReturn(next,live);
    const will=WIS.Meta.Challenges.creditsEntryHeart(next)?WIS.Meta.ClosedTreasures.willRecord(old):null;
    const meta=live.meta;
    // Restore both the head and its exact tail. Power statistics outside
    // meta live on the saved scale, while lifetime statistics stay live.
    const tails=meta.statistics.amountTails;
    for(const key of currentRebirthStatistics)meta.statistics[key]=old.statistics[key];
    for(const key of S.statisticKeys){
      if(!currentRebirthStatistics.includes(key)&&S.fieldGroups["meta.statistics"].includes(key))continue;
      const tail=old.statistics.amountTails[key];
      if(tail)tails[key]=tail;else delete tails[key];
    }
    if(Object.keys(history).length)meta.statistics.martialHistory=history;
    else delete meta.statistics.martialHistory;
    delete meta.challenges.returnPoint;
    for(const key of ["activeChallenge","activeChallengeElapsedSeconds","discardedElapsedSeconds"])
      meta.challenges[key]=old.challenges[key];
    if(definition.resetBigNumbers)meta.bigNumbers=old.bigNumbers;
    // Stock has a dimension. Never relabel an old N^k balance as N^(k+1).
    const high=H.rebirthState(live);
    meta.highMultiverse=high.order===old.highMultiverse.order?
      {...old.highMultiverse,highest:high.highest}:high;
    if(will)WIS.Meta.ClosedTreasures.installWill(meta,will);
    // Xiuzhen retains counters across system resets, including the shared
    // coefficients. Their balances and the two growth timers belong to the
    // original run. Do not overwrite the legacy coefficient accessors.
    meta.universeCoefficients=old.universeCoefficients;
    next.meta=meta;
    WIS.Cultivation.Xiuzhen.retainRecords(WIS.Cultivation.Xiuzhen.get(next),current);
    next.permanentRootLevel=current.permanentRootLevel;
    const paths=WIS.Cultivation.PathStatistics.archive(live);
    if(paths)meta.statistics.pathProgress=paths;
    WIS.Cultivation.Adventurer.restore(next,live);
    if(live.cultivation.systems.mystic)WIS.Cultivation.Mystic.restore(next,live);
    const science=live.cultivation.systems.science;
    if(science){
      const restored=next.cultivation.systems.science||WIS.Cultivation.Science.fresh();
      next.cultivation.systems.science=restored;
      WIS.Cultivation.Science.copyContract(restored,science);
      for(const k of ['elapsed','claimed','stock','history','prefs'])restored[k]=science[k];
      restored.milestoneLevel=Math.max(restored.milestoneLevel||0,science.milestoneLevel||0);
      if(science.rebuild){
        // Keep the main run's boundary and timer, but honor a bonus toggled off inside the challenge.
        if(restored.rebuild.enabled&&!science.rebuild.enabled)WIS.Cultivation.ScienceReplay.capCredit(restored,1);
        restored.rebuild.enabled=science.rebuild.enabled;
        if(science.archive)restored.archive=clone(science.archive);
      }
      if(science.wins)restored.wins=science.wins.slice();
      if(science.stats)restored.stats=WIS.Cultivation.Science.archiveStatistics(science,live);
      restored.learned=[...new Set([...(restored.learned||[]),...(science.learned||[])])];
      const stock=science.reality?.stock||science.spaceStock;
      if(stock){
        if(restored.reality)restored.reality.stock=stock.slice();
        else restored.spaceStock=stock.slice();
      }
    }
    preserveChallengeRecords(next,current);
    WIS.Cultivation.ImmortalLogic.reconcileMahayanaReincarnationEffects(next);
    return next;
  }

  function apply(id, currentState, createFreshState, { context = {}, overrides = {} } = {}) {
    const profile = profiles.get(id);
    if (!profile) throw new Error(`未注册重置配置：${id}`);
    const currentDomain = WIS.Core.State.normalizeDomain(WIS.Core.State.toSerializable(currentState));
    if(WIS.Cultivation.Mystic?.frozen(currentDomain))throw Error('请先退出神秘学独立挑战');
    // Finish on the private reset input before applying challenge retention.
    // A rejected reset or failed save leaves the running replay untouched.
    if(id==='infinity'){
      const block=WIS.Cultivation.Adventurer?.heartResetBlock(currentDomain);
      if(block)throw Error(block);
      const science=currentDomain.cultivation.systems.science;
      if(science?.replay&&!WIS.Cultivation.ScienceReplay.edit(currentDomain,science,'finish'))
        throw Error('无法结算文明重演，已取消无限转生');
    }
    if(currentDomain.cultivation.systems.mystic)WIS.Cultivation.Mystic.recordOther(currentDomain);
    if(profile.rebirthLevel && !context.heartLossSettled) {
      const settled=WIS.Cultivation.Martial.prepareHeartLoss(currentDomain);
      if(settled)currentDomain.meta=settled;
    }
    // Capture before scatter clears the current-domain copy. An adventurer
    // rebirth shares this profile but does not supply a reincarnation level.
    const P=WIS.Cultivation.PathStatistics;
    let paths=P.archive(currentDomain,id==='infinity');
    if(id==='scatter'&&overrides.scatterRebuildLevel>currentDomain.scatterRebuildLevel)
      paths=P.increment(paths||P.initial(currentDomain),'scatter');
    if(id==='reincarnation'&&overrides.reincarnationLevel>currentDomain.reincarnationLevel)
      paths=P.increment(paths||P.initial(currentDomain),'rebirth');
    const freshDomain = WIS.Core.State.normalizeDomain(WIS.Core.State.toSerializable(createFreshState()));
    const current = WIS.Core.State.toFlat(currentDomain);
    const fresh = WIS.Core.State.toFlat(freshDomain);
    const currentTails=clone(currentDomain.meta.statistics.amountTails||{}),freshTails=clone(freshDomain.meta.statistics.amountTails||{});
    const result = profile.base === "current" ? currentDomain : freshDomain;
    const preserve = typeof profile.preserve === "function" ? profile.preserve(current, context) : profile.preserve;
    preserve.forEach((key) => {
      if (Object.prototype.hasOwnProperty.call(current, key)) result[key] = clone(current[key]);
    });
    const clear = typeof profile.clear === "function" ? profile.clear(current, context) : profile.clear;
    clear.forEach((key) => { result[key] = clone(fresh[key]); });
    const preservePaths = typeof profile.preservePaths === "function" ? profile.preservePaths(currentDomain, context) : profile.preservePaths;
    preservePaths.forEach((path) => setPath(result, path, getPath(currentDomain, path)));
    const clearPaths = typeof profile.clearPaths === "function" ? profile.clearPaths(currentDomain, context) : profile.clearPaths;
    clearPaths.forEach((path) => setPath(result, path, getPath(freshDomain, path)));
    const A=WIS.Core.Amount,S=WIS.Core.State;
    if(A?.enabled()){
      const map={};for(const key of S.statisticKeys){
        const path=Object.entries(S.fieldGroups).find(([,keys])=>keys.includes(key))[0]+'.'+key;
        let owner=profile.base==='current'?currentDomain:freshDomain;
        if(preserve.includes(key))owner=currentDomain;if(clear.includes(key))owner=freshDomain;
        if(preservePaths.some(p=>path===p||path.startsWith(p+'.')))owner=currentDomain;
        if(clearPaths.some(p=>path===p||path.startsWith(p+'.')))owner=freshDomain;
        const tail=(owner===currentDomain?currentTails:freshTails)[key];if(tail?.length)map[key]=clone(tail);
      }
      result.meta.statistics.amountTails=map;
    }
    const progressKeys = ["treasureBatch", "treasureProgressFinite", "treasureCredits", "treasureProgress", "treasureProgressResidual", "treasureStockResidual", "treasureProgressResidualTail", "treasureProgressPending", "treasureProgressStatus", "treasureQualifications", "treasureProgressVersion"];
    if (preserve.includes("treasureImprints")) progressKeys.forEach(key => { result.meta[key] = clone(currentDomain.meta[key]); });
    if (clear.includes("treasureImprints") || clearPaths.includes("meta.treasures"))
      progressKeys.forEach(key => { result.meta[key] = clone(freshDomain.meta[key]); });
    const keepSystemChallenges=profile.rebirthLevel&&applyChallengePlan(result,currentDomain,id);
    if (profile.rebirthLevel) {
      currentRebirthStatistics.forEach((key) => { result[key] = clone(fresh[key]);if(A?.enabled())delete result.meta.statistics.amountTails[key]; });
      result.reincarnationElapsedSeconds = clone(fresh.reincarnationElapsedSeconds);
    }
    if(clear.includes("explorationProgress")) {
      const p=result.explorationRewards;
      result.explorationRewards={version:1,natural:[],seize:[],levelResidual:clone(p?.levelResidual||[])};
    }
    result.core.runtime.randomState = currentDomain.core.runtime.randomState;
    result.core.runtime.timeLedger = clone(currentDomain.core.runtime.timeLedger);
    result.core.runtime.compensation = clone(currentDomain.core.runtime.compensation);
    for (const key of ["joules", "power", "mana", "immortalPower"]) {
      if (clear.includes(key)) {
        const container = ["joules", "power"].includes(key) ? result.core.resources : result.cultivation.systems.immortal.resources;
        container[`${key}GainResidualTail`] = [];
        WIS.Core.IncomePool?.clear(container,key);
      }
    }
    // Dual membership survives a challenge reset, but neither system's run progress does.
    if (id === "challenge" && keepsChallengeTeam(currentDomain,overrides.activeChallenge)) {
      result.cultivation.active = currentDomain.cultivation.active;
      result.cultivation.additional = clone(currentDomain.cultivation.additional);
    }
    Object.entries(overrides).forEach(([key, value]) => {
      if (key.includes(".")) setPath(result, key, value);
      else {result[key] = clone(value);if(A?.enabled()&&S.statisticKeys.includes(key))delete result.meta.statistics.amountTails[key];}
    });
    WIS.Cultivation.Xiuzhen?.reset(result, currentDomain, id, overrides.activeChallenge);
    if(id!=="scatter")result.meta.highMultiverse=WIS.Meta.HighMultiverse.rebirthState(currentDomain);
    // Every rebirth rebuilds the four temporary balances and purchased martial
    // abilities; permanent qualifications remain in the preserved meta branch.
    if (profile.rebirthLevel) {
      const martial = WIS.Cultivation.Martial;
      const history = martial.archiveStatistics(currentDomain);
      if (history) result.meta.statistics.martialHistory = history;
      result.cultivation.systems.martial = martial.fresh();
    }
    const mystic=currentDomain.cultivation.systems.mystic;
    if(mystic){
      const mode=id==='challenge'?'run':context.mysticForced?'forced':'infinity';
      // finalizeRebirth validates team membership before the challenge UI runs.
      if(id==='challenge'&&WIS.Core.Config.challenges[overrides.activeChallenge]?.system==='mystic'){
        result.cultivation.active='mystic';
        delete result.cultivation.additional;
        delete result.cultivation.paused;
      }
      result.cultivation.systems.mystic=['challenge','infinity'].includes(id)
        ?WIS.Cultivation.Mystic.reset(mystic,mode,keepSystemChallenges,currentDomain.disableAutoOnCultivationReset===true)
        :clone(mystic);
    }
    const adv=currentDomain.cultivation.systems.adventurer;
    if(adv)result.cultivation.systems.adventurer=['challenge','infinity'].includes(id)
      ? WIS.Cultivation.Adventurer.reset(adv,id,keepSystemChallenges,false,currentDomain,overrides.activeChallenge) : clone(adv);
    const science=currentDomain.cultivation.systems.science;
    if(science)result.cultivation.systems.science=['challenge','infinity'].includes(id)?
      WIS.Cultivation.Science.reset(science,id):clone(science);
    // These records live outside challengeCompletions. Only restore completed
    // results and the saved checkpoint, never the active trial or replay.
    if(science&&id==='infinity'&&keepSystemChallenges){
      const next=result.cultivation.systems.science;
      WIS.Cultivation.ScienceReplay.restore(next,science);
      if(science.wins)next.wins=science.wins.slice();
    }
    preservePlayerRecords(result, currentState);
    if(paths)result.meta.statistics.pathProgress=paths;
    const normalized = profile.rebirthLevel ? finalizeRebirth(result) : S.normalizeDomain(S.toSerializable(result));
    // A challenge can still force a different system after this reset.
    if(profile.rebirthLevel===REBIRTH_LEVEL.SYSTEM)
      WIS.Cultivation.ImmortalLogic.reconcileMahayanaReincarnationEffects(normalized);
    // Match Save.finishMigration at this committed reset boundary.
    WIS.Cultivation.ExplorationProgress?.validate(normalized);
    return normalized;
  }

  const metaAndStatistics = Object.freeze([
    "lifetimeHighestJ", "lifetimeHighestPower", "lifetimeHighestScaleIndex", "lifetimeTotalJ",
    "lifetimeTotalPower", "lifetimeHighestMana", "lifetimeTotalMana", "lifetimeHighestImmortalPower",
    "lifetimeTotalImmortalPower", "lifetimeHighestCultivationRealmLevel",
    "immortalSelectionCount", "totalElapsedSeconds", "unlockedAchievements", "symbolicPowerMilestones",
    "treasureImprints", "challengeCompletions", "bestQiLayer", "hideUnlockedAchievements",
    "martialAbilityAutomationEnabled", "immortalAbilityAutomationEnabled", "immortalRealmAutomationEnabled",
    "scaleUpgradeAutomationEnabled", "scaleActionAutomationEnabled", "theme"
  ]);

  register("scatter", {
    base: "current",
    rebirthLevel: REBIRTH_LEVEL.SYSTEM,
    rebirthType: "scatter",
    clear: (_state, { nextScatterLevel = 1 }) => [
      "joules", "joulesGainResidual", "power", "powerGainResidual",
      "highestPower", "totalPower", "maxSinglePowerGain", "brickUnlocked", "wallUnlocked",
      "highestScaleIndex", "runningLevel", "rockLevel", "rockLevelAtReset", "myStylePurchased", "intuitionPurchased",
      "sonicMovementPurchased", "carbonLimitPurchased", "killingIntentPurchased", "rockStrikePurchased",
      "highSpeedMetabolismPurchased", "enduranceEnhancementPurchased", "bulletTimePurchased",
      "dynamicFocusPurchased", "superPerceptionPurchased", "invulnerablePurchased", "regenerationPurchased",
      "superpowerPurchased", "superSpeedThinkingPurchased", "mountainCollapsePurchased", "mindDivisionLevel",
      "hyperRegenerationPurchased", "superpowerEvolutionPurchased", "earthSplitPurchased", "godspeedPurchased",
      "subtlePurchased", "mentalDomainPurchased", "skySplitPurchased", "biologicalQuantificationPurchased",
      "ghostManTransformationPurchased", "destroyCountryPurchased", "humanGhostTransformationPurchased",
      "killingIntentSubstancePurchased", "energyCyclePurchased",
      "mountainShatterPurchased", "bioenergyPurchased", "elementalizationPurchased",
      "killingIntentPerceptionPurchased", "killingIntentWavePurchased", "ultimateIntentPurchased",
      "brainDomainDevelopmentPurchased", "continentSplitPurchased", "continentCollapsePurchased",
      "waveEyePurchased", "elementalAwakeningPurchased", "moonfallPurchased", "flowStatePurchased",
      "selfhoodPurchased", "freedomPurchased", "chicxulubMeteoritePurchased",
      "planetWillPurchased", "starSpiritPurchased", "starShatterPurchased", "spaceQuakePurchased",
      "selflessPurchased", "supernaturalFirePurchased", "fiveSpiritStonePurchased", "selfSuppressionPurchased",
      "stellarFurnacePurchased", "stellarTreasureSeekingPurchased", "gravitationalCollapsePurchased",
      "galacticReturnPurchased", "stellarSeaGiftPurchased", "stellarResonancePurchased",
      "greatAttractorPurchased", "largeScaleAdaptationPurchased", "superclusterCollapsePurchased",
      "cosmicWebPurchased", "scaleUnificationPurchased", "spacetimeFrameworkPurchased",
      "ghostBackPurchased",
      "superLollipopRollProgress", "fiveSpiritStoneRollProgress", "currentScaleElapsedSeconds",
      "ghostBackActive", "immortalSpiritPowerUnlocked",
      "mana", "manaGainResidual", "immortalPower", "immortalPowerGainResidual",
      "explorationProgress", "explorationProgressResidual", "explorationAttemptResidual", "qiRefiningUnlocked", "foundationUnlocked", "goldenCoreUnlocked", "advancedRealmLevel",
      "minorTribulationExplorationLoad",
      ...(nextScatterLevel < 2 ? ["transcendentPurchased", "focusPurchased", "breathingMethodPurchased", "extremeExercisePurchased"] : []),
      ...(nextScatterLevel < 3 ? ["waterPurchased", "ghostBrainPurchased", "naturalStrengthPurchased", "mentalPowerPurchased", "lifePowerPurchased"] : [])
    ]
  });
  register("reincarnation", {
    rebirthLevel: REBIRTH_LEVEL.SYSTEM,
    rebirthType: "reincarnation",
    preserve: [...metaAndStatistics, "activeChallenge", "activeChallengeElapsedSeconds", "discardedElapsedSeconds", "reincarnationManaJRewardLevel"],
    preservePaths: ["meta"]
  });
  register("challenge", {
    rebirthLevel: REBIRTH_LEVEL.CHALLENGE,
    rebirthType: "challenge",
    preserve: [...metaAndStatistics, "permanentRootLevel"],
    preservePaths: ["meta"]
  });
  register("infinity", {
    rebirthLevel: REBIRTH_LEVEL.INFINITE,
    rebirthType: "infinite",
    preserve: metaAndStatistics.filter(key => !["treasureImprints", "challengeCompletions", "bestQiLayer"].includes(key)),
    preservePaths: ["meta.infinity", "meta.martialQualifications"]
  });

  WIS.Core.Reset = Object.freeze({ REBIRTH_LEVEL, register, describe, apply, legacyRewardReplay, legacyMahayanaReplay, mahayanaNotice, keepsChallengeTeam, threeDeficienciesPower, initialPowerNotice, grantThreeDeficienciesPower, finalizeRebirth, challengePlan, applyChallengePlan, captureOuterRecords, readOuterRecords, restoreOuterRecords, outerRule, challengeSummary, preservePlayerRecords, preserveChallengeRecords, restoreChallenge, preservesContent });
}(window.WIS));
