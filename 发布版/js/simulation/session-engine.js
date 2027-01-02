// Session authority. Main-thread consumers receive only durable published snapshots.
(function(W){
 'use strict';
 const recoverableSettlementCodes=new Set([
  'amount-unresolved','amount-formula-unresolved','amount-boundary-unresolved','amount-budget-unresolved',
  'amount-integer-unresolved','amount-compaction-unresolved','rank-unresolved','rank-cost-unresolved',
  'economic-policy-unresolved','signed-interval','precision-stalled','finite-time-singularity',
  'rank-unsafe-suspension','incomplete-settlement','online-no-progress','online-candidate-timeout'
 ]);
 function create(initial,host){
  const P=W.Simulation.WorkerProtocol,S=W.Core.State,R=W.Core.Runtime,A=W.Simulation.SessionActions,copy=x=>P.decode(P.encode(x));
  let loop,reservation=null,activeAction=null,frozen=initial.frozen===true,saveText=initial.saveText||null;
  let importHold=null,onlineSettled=false,incomeAlert=null;
  // Presentation only. Keep the last confirmed batch across clock-only frames.
  let challengeNotice=initial.challengeNotice||null;
  function collectWins(){
   const wins=W.Meta.Challenges.takeWins(h.getState());
   if(wins)challengeNotice={serial:(challengeNotice?.serial||0)+1,wins};
  }
  let pendingTrainingCombo=initial.pendingTrainingCombo===true,trainingPredecessor=null;
  let devSpeed=W.Core.Build.enableSpeedControls && [5,20,100].includes(initial.devSpeed) ? initial.devSpeed : 1;
  // Clock-only clones and ordinary action drafts stay in the same run.
  const rateOwners=new WeakMap();let ownerSerial=0,previewActionRevision=0;
  function rateOwner(state){if(!rateOwners.has(state))rateOwners.set(state,{id:++ownerSerial});return rateOwners.get(state);}
  let committed={tick:initial.tick||0,rates:copy(initial.rates||{})};
  host.setNow(initial.now);
  if(initial.snapshot?.towerBindings!==undefined)
   W.Core.Save.verifyBindings({data:initial.snapshot.domain,towerBindings:initial.snapshot.towerBindings});
  const rawLedger=initial.snapshot?.domain?.core?.runtime?.timeLedger;
  const savedLedger=S.recoverResetLedger(rawLedger);
  const savedParts=initial.loop?.onlineIntervals;
  if(savedLedger!==rawLedger && !Array.isArray(savedParts))throw Error('缺少重置后的时间队列');
  if((savedLedger&&savedLedger.version!==1)||savedParts?.some(part=>part.source==='discard')||savedLedger?.pendingContinuousTime?.some(part=>part.source==='discard')){
   const normalized=S.normalizeTimeLedger(savedLedger);
   if(savedParts){
    const checked=S.normalizeTimeLedger({...savedLedger,pendingContinuousTime:savedParts});
    const clock=checked.pendingContinuousTime.reduce((sum,p)=>sum+(p.source==='online'?p.clock:0),0);
    if(!Number.isFinite(initial.loop.onlineAccumulator)||Math.abs(clock-initial.loop.onlineAccumulator)>1e-9)throw Error('在线检查点等待时长无效');
    if(P.encode(checked.pendingContinuousTime)!==P.encode(normalized.pendingContinuousTime))throw Error('有序时间检查点不一致');
   }
  }
  const h=W.Simulation.OfflineHeadless.create(initial.snapshot,{
   // Clock-only clones already share this private run identity. Reading it
   // must not allocate a presentation serial or change a checkpoint.
   onlineProofOwner:state=>rateOwners.get(state)||state,
   checkpoint(){host.changed(true);return true;},
   onlineWatchdogNow:host.onlineWatchdogNow,
   getRateIdentity:()=>loop.rateIdentity(),
   onCommittedRecovery:(result,identity,source)=>{
    collectWins();
    return loop.publishCommittedRates(result,identity,source);
   },
   yield(privateCandidate,offlineTail){if(!privateCandidate)publish();return host.yield(offlineTail);}
  });
  // A restored slot can return before its first page paint. Verify the
  // migrated producer and shared rows before any proposal, replay or export.
  // Xiuzhen supplies a detached default for a completely absent legacy branch.
  const X=W.Cultivation.Xiuzhen,restored=h.getState();
  for(const key of X.resourceKeys){
   const entry=X.resourceEntry(restored,key);
   if(entry?.amount==null)throw Error('活动存档缺少资源记录 · '+X.labels[key]);
  }
  // Install only on the private restored domain after the FIFO and total
  // have matched. Leave the original checkpoint intact on any failure.
  if(savedLedger!==rawLedger)h.getState().core.runtime.timeLedger.version=savedLedger.version;
  // The simulation and speculative work carry only an attempt ID. Keep the
  // immutable payload private to this session. Detached saves/checkpoints
  // reattach the same string, so unchanged deltas never encode it again.
  let returnPayload = null;
  function detachReturnPoint(){
   const point=h.getState().meta.challenges.returnPoint;
   if(!point){returnPayload=null;return;}
   if(typeof point.text==='string'){
    returnPayload={id:point.id,text:point.text};
    delete point.text;
   }
   if(!returnPayload||returnPayload.id!==point.id)throw Error('挑战恢复记录缺失');
  }
  function attachReturnPoint(domain){
   const point=domain.meta.challenges.returnPoint;
   if(!point)return;
   if(!returnPayload||point.id!==returnPayload.id)throw Error('挑战恢复记录已失效');
   point.text=returnPayload.text;
  }
  // Only the watermark, pending clock and detached challenge archive need
  // editing before the synchronous encoder takes ownership of the whole tree.
  function transportDomain(source){
   let meta=source.meta;
   const c=meta.challenges;
   if(c.returnPoint)meta={...meta,challenges:{...c,returnPoint:{...c.returnPoint}}};
   const core={...source.core,runtime:{...source.core.runtime}};
   return {core,powerSystem:source.powerSystem,cultivation:source.cultivation,meta};
  }
  if(initial.loop && h.getState().meta.challenges.returnPoint)W.Meta.Challenges.prepareReturnPoint(h.getState());
  detachReturnPoint();
  // A durable session slot bypasses file migration. Reconcile only on cold restore.
  if(initial.loop)S.restoreCheckpointAchievements(h.getState(),initial.snapshot.domain.meta);
  W.tmp.tick=committed.tick;W.tmp.rates=copy(committed.rates);
  // Only a fresh page or imported file can promote already registered debt.
  // Reservations and admitted input retain the exact economics of their prefix.
  const coldOnline=(host.historicalOnline??initial.fromSave)===true&&
   initial.pendingAction==null&&!pendingTrainingCombo&&!initial.importHeld;
  const historicalOnline=coldOnline&&!initial.reservation;
  if(initial.loop&&historicalOnline){
   // Only the detached cold candidate may receive uniquely proven receipts.
   // A tie must remain available for manual repair, not prevent rescue access.
   try{W.Core.ClosedBatchMigration?.checkpoint(h.getState());}
   catch(e){if(e.reason!=='legacy-batch-tie'&&e.message!=='Ambiguous legacy paid batches')throw e;}
  }
  if(initial.recovery&&!h.offline.restorePersistenceSnapshot(initial.recovery,0,{checkpoint:false,fromStorage:true,historicalOnline,discardPausedOnLoad:historicalOnline,allowBatchRetry:!initial.reservation&&initial.pendingAction==null&&!pendingTrainingCombo&&!initial.importHeld}))throw Error('unsupported recovery snapshot');
  function publish(){collectWins();committed={tick:W.tmp.tick,rates:copy(W.tmp.rates)};host.changed();}
  function restore(snapshot){
   R.setState(W.Simulation.OfflineHeadless.restoreCheckpointDomain(snapshot.domain));
   W.Power.Scale.restoreTreasureTransient(snapshot.powerTransient);
   W.Cultivation.Immortal.restoreTreasureTransient(snapshot.cultivationTransient);
  }
  const prepare=(seconds,segment)=>{
   const saved={index:0,seconds,segment:copy(segment)},job=h.step.prepareOnlineWork(seconds,segment);reservation=saved;
   return {...job,close(){job.close();if(reservation===saved)reservation=null;W.tmp.tick=committed.tick;W.tmp.rates=copy(committed.rates);}};
  };
  loop=W.Simulation.Loop.create({
   getState:h.getState,onlineWatchdogNow:host.onlineWatchdogNow,postOnlineTask:host.postOnlineTask,flushTrainingCombo,rateIdentity:()=>{const state=h.getState();return W.Simulation.Loop.committedRateIdentity(state,rateOwner(state));},offline:h.offline,epsilon:1e-10,simulationStepSeconds:W.Simulation.SettlementClock.phasePeriod(),onlineBatchSeconds:W.Core.Config.fixedSettlement.onlineBatchSeconds,onlineSliceBudgetMs:12,maxOnlineStepsPerFrame:8,
   onFirstOnlineSettlement(){onlineSettled=true;host.changed();},
   effectiveDevSpeed:()=>devSpeed,isInitialLoadComplete:()=>true,isStateReady:()=>true,
   requestRender(){host.changed();},flushRender(){},scheduleRender(){},saveState(){host.changed();},
   rejectUnpayablePrefix:h.step.rejectUnpayablePrefix,
   prepareOnlineWork:prepare,advanceGameStep(...args){const result=h.step.advanceGameStep(...args);
    // Surface only issues from an installed candidate, never from preview/cancel.
    if(result?.incomeIssues)incomeAlert={at:h.getState().totalElapsedSeconds,issues:result.incomeIssues};
    reservation=null;publish();return result;},
   onlineStateKey:h.step.onlineStateKey,onlineFailureKey:W.Simulation.Loop.onlineFailureKey,
   commitDiscard(parts,reason){const before=h.getState(),state=S.cloneForSimulation(before),result=W.Simulation.DiscardEffects.apply(state,parts,reason);if(result.events.length===0)rateOwners.set(state,rateOwner(before));R.setState(state);host.changed();return true;},
   onOnlineSettlementError(error,source){
    const payment=W.Simulation.Loop.paymentFailure(error);
    if(source!=='candidate'||!payment&&!recoverableSettlementCodes.has(error?.code))throw error;
    // The Loop already closed the candidate and recorded the pause in its checkpoint.
    host.changed();
   }
  });
  const rule=initial.settlementRule??4,phaseClock=W.Simulation.SettlementClock;
  if(initial.loop||initial.fromSave){
   if(!phaseClock.supportedRule(rule))throw Error('会话结算规则不受支持');
   const runtime=h.getState().core.runtime;
   if(runtime.onlineCadenceRemaining!=null)
    runtime.onlineCadenceRemaining=phaseClock.restorePhase(runtime.onlineCadenceRemaining,rule);
   phaseClock.inheritPricing(runtime,rule);
   W.Cultivation.Martial.restoreAutomation(h.getState(),rule);
   if(initial.loop)loop.restore({...initial.loop,onlineIntervals:initial.loop.onlineIntervals?.map(part=>phaseClock.restorePart(part,rule)),tickRemaining:phaseClock.restorePhase(initial.loop.tickRemaining,rule)},null,initial.publishedRates);
  }
  if(pendingTrainingCombo)loop.setTrainingPrefix(initial.trainingComboPrefix??initial.loop?.trainingComboPrefix);
  if(initial.loop&&coldOnline)loop.handoffHistoricalOnline(initial.reservation?.seconds);
  if(!initial.loop&&initial.fromSave){loop.setLastTickAt(h.getState().lastUpdateAt);loop.restoreClosedTime(initial.recovery,{historicalOnline});if(initial.imported)h.offline.holdCatchUpUntilUserStart('import');}else if(!initial.loop)loop.setLastTickAt(initial.now);
  if(historicalOnline)h.offline.markLoadedRecovery();
  W.Meta.ClosedTreasures?.sealRestoredQueues?.(h.getState());
  if(initial.importHeld)importHold=loop.beginImportHold(initial.now);
  if(initial.reservation){
   const saved=copy(initial.reservation);
   if(saved.segment?.logicalTickRemaining!=null)
    saved.segment.logicalTickRemaining=W.Simulation.SettlementClock.restorePhase(saved.segment.logicalTickRemaining,initial.settlementRule??4);
   if(saved.segment)Object.assign(saved.segment,phaseClock.carryPricing(saved.segment,rule));
   loop.restoreSessionReservation(saved);
  }
  function updateActionProgress(state){
   W.Meta.Achievements.recordCurrent();
   S.updateLifetimeStatistics(state,W.Cultivation.ImmortalLogic.cultivationRealmLevel());
   W.Meta.BigNumbers.syncUnlock(state);
  }
  function publishCompletedAction(){loop.markActionRatesHistorical();previewActionRevision++;publish();}
  function completeAction(){updateActionProgress(h.getState());publishCompletedAction();}
  function rebirth(options,{finishProgress=false}={}){
   const before=h.snapshot(),recovery=h.offline.getPersistenceSnapshot(),online=loop.snapshot(),publishedRates=loop.getCommittedRates();
   return W.Meta.Infinity.commitRebirth(options,{
    getState:h.getState,capture:()=>({before,recovery,online,publishedRates}),
    cancel(){h.offline.cancelCatchUp();loop.invalidateOnlineScheduler();},
    install(next){R.setState(next);loop.restoreAfterActionReset(online,before.domain.core.runtime.timeLedger);W.Power.Scale.resetTransient();W.Cultivation.Immortal.resetTransient();},
    save(){if(finishProgress)updateActionProgress(h.getState());host.changed();},
    restore(saved){restore(saved.before);h.offline.restorePersistenceSnapshot(saved.recovery,0,{checkpoint:false});loop.restore(saved.online,null,saved.publishedRates);}
   });
  }
  R.bind({
   state:h.getState,setState:h.installState,
   legacyRewardReplay:()=>host.legacyRewardReplay?.()===true,
   legacyMahayanaReplay:()=>host.legacyMahayanaReplay?.()===true,
   infinityRebirth:rebirth,
   requestQiBatch:render=>loop.requestQiBatch(render),
   beforePlayerAction:options=>loop.beforePlayerAction(options),
   requestDeferredAction:factory=>loop.requestDeferredAction(factory),
   isDeferredActionPending:()=>loop.isDeferredActionPending(),
   cancelDeferredAction:reason=>loop.cancelDeferredAction(reason)
  });
  // A durable slot bypasses file migration. Finish its accepted inputs
  // before changing an active immortal's old, partially restored levels.
  let checkMahayana=true;
  function restoreMahayanaReward(){
   if(!checkMahayana||W.Core.Reset.legacyMahayanaReplay()||reservation||activeAction!==null||
      loop.isDeferredActionPending()||h.offline.getCatchUpStatus().locked)return;
   checkMahayana=false;
   const current=h.getState();
   if(!W.Core.Registries.isCultivationActive(current,'immortal'))return;
   const draft=S.createDraft(current);
   if(!W.Cultivation.ImmortalLogic.reconcileMahayanaReincarnationEffects(draft.state))return;
   const next=draft.finish();
   rateOwners.set(next,rateOwner(current));
   R.setState(next);
   loop.markActionRatesHistorical();
   previewActionRevision++;
  }
  restoreMahayanaReward();
  function at(value){
   if(!Number.isSafeInteger(value)||value<0)throw Error('invalid clock');
   if(value<host.now())loop.rebaseClock(value);
   host.setNow(value);
  }
  // Keep the achievement count of an already-funded candidate frozen. The
  // accepted reward survives in its slot until the next safe domain commit.
  function flushTrainingCombo(){
   if(!pendingTrainingCombo || reservation || loop.trainingPrefix()>0 ||
      (trainingPredecessor!==null && activeAction===trainingPredecessor) ||
      h.offline.getCatchUpStatus().locked || h.offline.getPendingCatchUpSeconds()>1e-10)return;
   const state=h.getState();
   if(!W.Meta.Achievements.has(state,'lightningFiveWhip')){
    const draft=S.createDraft(state);
    W.Meta.Achievements.record(draft.state,'lightningFiveWhip');
    const next=draft.finish();
    rateOwners.set(next,rateOwner(state));
    R.setState(next);
    loop.markActionRatesHistorical();
    previewActionRevision++;
   }
   pendingTrainingCombo=false;trainingPredecessor=null;loop.setTrainingPrefix(null);
  }
  const saveOwner=Object.freeze({});
  let saveTiming=null;
  const clock=()=>globalThis.performance?.now?.()??0;
  function saveError(error,phase){
   const reason=W.Core.Save.diagnosticCode?.(error)??error?.code;
   const code=reason&&reason!=='save-unknown'?reason:'save-validation';
   return Object.assign(Error(String(error?.message||error)),{savePhase:phase,code});
  }
  function exportSave({periodic=false,rebuild=false}={}){
   const preserveSourceModels=periodic||rebuild;
   const start=clock();
   if(!preserveSourceModels)h.offline.invalidateSourceModels();
   // Save.envelope validates bindings and makes the single private copy.
   const state=transportDomain(h.getState());state.core.runtime.lastUpdateAt=host.now();
   attachReturnPoint(state);
   let envelope;
   try{envelope=W.Core.Save.envelope(state,false,{offlineRecoveryOverride:h.offline.getPersistenceSnapshot(),pendingTrainingCombo,trainingComboPrefix:loop.trainingPrefix()},saveOwner);}catch(e){throw saveError(e,"envelope");}
   const built=clock();
   const failure=loop.lastOnlineFailure();
   if(failure)envelope.lastOnlineFailure=failure;
   try{saveText=W.Core.Save.checkedText(envelope,undefined,saveOwner,{periodic,storage:true});}catch(e){throw saveError(e,"readback");}
   saveTiming={sequence:(saveTiming?.sequence||0)+1,buildMs:built-start,readbackMs:clock()-built,periodic:preserveSourceModels};
   return saveText;
  }
  function finish(id,status,value,code){if(activeAction===id)activeAction=null;flushTrainingCombo();host.completed(id,status,value,code);publish();}
  function captureActionTime(m){
   // Older journal entries have no observation timestamp. Their last clock is authoritative.
   const when=m.at===undefined?host.now():m.at;
   at(when);loop.captureForegroundTime(when);
  }
  function afterForeground(m,id,run){
   if(activeAction!==null||loop.isDeferredActionPending()||h.offline.getCatchUpStatus().locked)return {status:'cancelled',value:false};
   captureActionTime(m);
   let immediate=true,result;
   activeAction=id;
   let accepted;
   function applyAtBoundary(){
    activeAction=null;
    if(immediate){result=run();return;}
    try{const done=run();finish(id,done.status,done.value);}
    catch(error){finish(id,'failed',String(error.message||error));}
   }
   function cancelled(){
    activeAction=null;
    if(immediate)result={status:'cancelled',value:false};else finish(id,'cancelled',false);
   }
   // Ordinary purchases and hunt target changes can follow the earned time in the same checkpoint.
   // No training, exploration, reset or challenge can take this shortcut.
   const simplePurchase=m.type==='action' && m.group==='scale' &&
    (['buyRunning','buyRock','buyGym','buyExercise'].includes(m.method) ||
     (m.manual?.kind==='scale' && m.method.startsWith('buy') && m.method!=='buyUpgrade'));
   const adventurer=m.type==='action'&&m.group==='adventurer'&&m.method==='perform'&&Array.isArray(m.args);
   const huntTarget=adventurer&&m.args[0]==='target'&&!h.getState().activeChallenge;
   // TREE continuous advancement also reads this flag during a super run.
   const science=m.type==='action'&&m.group==='science'&&m.method==='perform'&&Array.isArray(m.args);
   const cadencePreference=adventurer&&m.args[0]==='toggle'&&m.args[1]==='hideOwned'||
    science&&m.args[0]==='set'&&['hideCompleted','deviceMode'].includes(m.args[1])||
    m.type==='preference'&&
    (['scaleUpgradeAutomationEnabled','scaleFitnessAutomationEnabled','scaleRockAutomationEnabled',
      'immortalAbilityAutomationEnabled','immortalRealmAutomationEnabled','highMultiverseAutomationEnabled','fractalAutomationEnabled',
      'treeSuperAutomationMultiplier','treeUpgradeAutomationEnabled','cultivationAutomationTarget'].includes(m.key)||
      m.key==='martialAbilityAutomationEnabled'&&!W.Core.Registries.isCultivationActive(h.getState(),'martial')||
      m.key==='treeSuperAutomationEnabled'&&h.getState().meta.bigNumbers?.tree?.phase!=='super');
   try{accepted=loop.requestActionBoundary(applyAtBoundary,cancelled,{afterPrefixCommit:simplePurchase||huntTarget,cadencePreference,
     order:m.type==='action'&&m.group==='mystic'&&Array.isArray(m.args)&&
       (W.Cultivation.Mystic.library.includes(m.args[0])||W.Cultivation.Mystic.worlds.includes(m.args[0]))||
       adventurer&&m.args[0]==='buy'||
       science&&['buy','research','expand','sign','reality'].includes(m.args[0])||
       m.type==='action'&&['scale','martial','immortal'].includes(m.group)&&
       /^(buy|unlock|convert$|setAutomation$)/.test(m.method)?m:null});}
   catch(error){activeAction=null;throw error;}
   immediate=false;
   if(!accepted){activeAction=null;return {status:'cancelled',value:false};}
   return result||{status:'pending'};
  }
  function action(m,id){
   if(!A.accepts(m.group,m.method))throw Error('unsupported resource command');
   if(activeAction!==null||loop.isDeferredActionPending()||h.offline.getCatchUpStatus().locked)throw Error('action already pending');
   const training=m.group==='scale'&&m.method==='train';
   const batch=m.group==='science'&&m.method==='perform'&&Array.isArray(m.args)&&m.args.length===3&&
    m.args[0]==='buy'&&m.args[2]===true&&!m.manual;
   const cooperative=batch||training||m.group==='immortal'&&['breathe','explore'].includes(m.method);
   if(!cooperative)return afterForeground(m,id,()=>{
    if(loop.beforePlayerAction()===false)return {status:'cancelled',value:false};
    loop.invalidateOnlineScheduler();
    const before=h.snapshot(),online=loop.snapshot(),recovery=h.offline.getPersistenceSnapshot(),publishedRates=loop.getCommittedRates(),previousConfirm=window.confirm;
    try{window.confirm=text=>{if(m.confirmation===String(text))return true;throw Error('SESSION_CONFIRM:'+String(text));};
     if(m.group==='challenges' && m.method==='exitChallenge'){
      // An outer win can expire the displayed recovery while the user confirms.
      if(m.expectedChallenge!==undefined&&m.expectedChallenge!==h.getState().activeChallenge)return {status:'cancelled',value:false};
      if(m.returnId && m.returnId!==h.getState().meta.challenges.returnPoint?.id)return {status:'cancelled',value:false};
      attachReturnPoint(h.getState());
     }
     const result=A.invoke(m);
     if(m.group==='xiuzhen'||m.group==='science'||m.group==='adventurer'||m.group==='mystic'&&result!==false&&!W.Cultivation.Mystic.frozen(h.getState()))W.Meta.Challenges.checkActiveChallengeCompletion();
     completeAction();
     detachReturnPoint();
     return {status:'done',value:result===false?false:true};
    }catch(error){restore(before);h.offline.restorePersistenceSnapshot(recovery,0,{checkpoint:false});loop.restore(online,null,publishedRates);throw error;}
    finally{window.confirm=previousConfirm;}
   });
   captureActionTime(m);
   activeAction=id;
   const promise=loop.requestDeferredAction(state=>{
    // A prior settlement can end a trial. Decide on the actual action boundary.
    if(!A.allowed(state,m.group))return false;
    const I=W.Cultivation.ImmortalLogic;
    const raw=batch?W.Cultivation.Science.createBatchWork(state,m.args[1])
     :m.group==='scale'&&m.method==='train'?W.Power.ScaleLogic.createTrainingActionWork(state,m.args?.[0]!==false,{worker:false})
     :m.group==='immortal'&&m.method==='breathe'?I.createBreathingActionWork(state)
     :m.group==='immortal'&&m.method==='explore'?I.createExplorationActionWork(state):null;
    if(!raw)throw Error('missing cooperative action');
    return {...raw,commit(){
     if(!A.allowed(h.getState(),m.group)){raw.cancel('isolated');return false;}
     const {powerTransient,cultivationTransient}=h.snapshot({borrow:true});
     const before=committed,revision=previewActionRevision;
     try{
      const result=R.atomic(()=>{
       const value=raw.commit();
       if(batch){
        if(!value)return false;
        W.Meta.Challenges.checkActiveChallengeCompletion();
       }
       // The installed candidate can still share unchanged branches with the
       // previous owner. Keep completion writes in their own private draft.
       const completion=S.createDraft(h.getState());
       R.withState(completion.state,()=>updateActionProgress(completion.state));
       R.setState(completion.finish());
       return value;
      });
      if(batch&&!result)return false;
      rateOwners.set(h.getState(),rateOwner(state));
      publishCompletedAction();
      if(batch)detachReturnPoint();
      return result;
     }catch(error){
      R.setState(state);
      W.Power.Scale.restoreTreasureTransient(powerTransient);
      W.Cultivation.Immortal.restoreTreasureTransient(cultivationTransient);
      committed=before;previewActionRevision=revision;
      throw error;
     }
    },cancel(reason){raw.cancel(reason);W.tmp.tick=committed.tick;W.tmp.rates=copy(committed.rates);}};
   },{order:batch?m:null,waitForHistory:training&&h.offline.getCatchUpStatus().historicalOnlinePending});
   promise.then(value=>finish(id,value===false?'cancelled':'done',value),
    error=>finish(id,'failed',String(error.message||error),training?error?.code:undefined));
   host.changed();return {status:'pending'};
  }
  function changePreference(m){
   if(activeAction!==null||loop.isDeferredActionPending())throw Error('请等待当前操作完成');
   const preferences=h.getState().core.preferences;
   // Old journal entries may still set these keys. Replay without changing the fixed policy.
   if(Object.prototype.hasOwnProperty.call(W.Core.State.fixedOfflinePreferences,m.key))
    return {status:'done',value:W.Core.State.fixedOfflinePreferences[m.key]};
   if(m.key==='treeSuperAutomationMultiplier'){
    const value=W.Core.BigNum.parseFinite(m.value);
    if(!value||value.lt(1))throw Error('invalid automation multiplier');
    preferences[m.key]=value;publish();return {status:'done',value:String(value)};
   }
   if(!Object.prototype.hasOwnProperty.call(preferences,m.key)||!['boolean','string'].includes(typeof preferences[m.key])||typeof m.value!==typeof preferences[m.key])throw Error('invalid preference');
   // A display-only change can keep the same fractional queue. Retire a private
   // candidate before changing its preferences so its snapshot cannot undo the choice.
   if(preferences[m.key]!==m.value){
    if(reservation)loop.invalidateOnlineScheduler();
    h.offline.invalidateOnlineRecoveryWork();
   }
   preferences[m.key]=m.value;host.changed();return {status:'done',value:m.value};
  }
  function skipBlocker(){
   if(pendingTrainingCombo)return '训练连击尚未结算';
   if(reservation||activeAction!=null||loop.isDeferredActionPending())return '正在确认先前的操作';
   if(importHold||frozen)return '正在切换存档';
   return null;
  }
  function recoveryStatus(){
   const status=h.offline.getCatchUpStatus(),reason=(status.skipOnline||status.retrySkip)&&skipBlocker();
   return reason?{...status,skipOnline:null,retrySkip:null,skipBlockedReason:reason}:status;
  }
  function command(m,id){
   if(!m||typeof m.type!=='string')throw Error('unsupported command');
   if(importHold&&!['importRelease','save'].includes(m.type))throw Error('import session held');
   if(frozen&&!['return','save','freeze'].includes(m.type))throw Error('session frozen');
   if(m.type==='devSpeed'){
    if(!W.Core.Build.enableSpeedControls||![1,5,20,100].includes(m.value))throw Error('无效的调试倍率');
    at(m.at);loop.captureForegroundTime(m.at);host.changed();
    if(m.value!==devSpeed&&!loop.canChangeForegroundSpeed())return {status:'cancelled',value:false};
    devSpeed=m.value;return {status:'done'};
   }
   if(m.type==='clock'){at(m.at);loop.runMainTick();host.changed();return {status:'done'};}
   if(m.type==='save'){at(m.at);loop.prepareSave({captureOnly:true,periodic:m.periodic===true});
    // A mirror request consumes only the acknowledged checkpoint. The
    // last complete export remains available until a full save succeeds.
    if(!(m.periodic===true&&m.checkpointOnly===true))exportSave({periodic:m.periodic===true});
    host.changed();return {status:'done'};}
   if(m.type==='freeze'){at(m.at);loop.prepareSave({closing:true,captureOnly:true});frozen=true;exportSave();host.changed();return {status:'done'};}
   if(m.type==='return'){at(m.at);if(m.newPage===true)devSpeed=1;frozen=false;const seconds=loop.restoreClosedTime(h.offline.getPersistenceSnapshot());if(m.newPage===true&&historicalOnline)h.offline.markLoadedRecovery();host.changed();return {status:'done',seconds};}
   if(m.type==='importHold'){at(m.at);loop.captureForegroundTime(m.at);importHold=loop.beginImportHold(m.at);if(!importHold)throw Error('import already held');publish();return {status:'done'};}
   if(m.type==='importRelease'){
    at(m.at);
    if(importHold)loop.finishImportHold(importHold.token,{accountElapsed:true,reason:m.reason||'import-cancel'});
    importHold=null;
    // The picker owns time through release. Start the away interval at that same boundary.
    if(m.away===true){loop.prepareSave({closing:true,captureOnly:true});frozen=true;exportSave();}
    publish();return {status:'done'};
   }
   if(m.type==='cancel'){loop.cancelDeferredAction(m.reason||'cancelled');publish();return {status:'done'};}
   if(W.Cultivation.Mystic?.frozen(h.getState())&&
     (m.type==='rebirth'||m.type==='trainingCombo'||m.type==='action'&&m.group!=='mystic'||
      m.type==='preference'&&/Automation/.test(m.key)))return {status:'done',value:false};
   if(m.type==='trainingCombo'){
    if(!W.Meta.Achievements.isTrainingCombo(m.times))throw Error('无效的五连击输入');
    if(pendingTrainingCombo||W.Meta.Achievements.has(h.getState(),'lightningFiveWhip'))return {status:'done',value:false};
    if(m.at!==undefined)captureActionTime(m);
    pendingTrainingCombo=true;trainingPredecessor=activeAction;loop.setTrainingPrefix();
    flushTrainingCombo();host.changed();return {status:'done',value:true};
   }
   if(m.type==='action')return action(m,id);
   if(m.type==='preference'){
    if(h.getState().core.preferences[m.key]===m.value)return changePreference(m);
    return /Automation/.test(m.key)?afterForeground(m,id,()=>changePreference(m)):changePreference(m);
   }
   if(m.type==='rebirth')return afterForeground(m,id,()=>{
    if(activeAction!==null||h.offline.getCatchUpStatus().locked)throw Error('settlement pending');
    if(loop.beforePlayerAction()===false)throw Error('settlement pending');
    if(W.Cultivation.Adventurer?.inHeart(h.getState()))return {status:'cancelled',value:false};
    rebirth(m.options||{},{finishProgress:true});
    publishCompletedAction();
    return {status:'done',value:true};
   });
   if(m.type==='recovery'){
    if(m.method==='retryOnlineSettlement'){captureActionTime(m);return {status:'done',value:loop.retryOnlineSettlement()};}
    const allowed=['simulateOfflineProgress','retryCatchUp','startCatchUp','pauseCatchUpByPlayer','acknowledgeCatchUp','abandonCatchUp','convertOfflineToCompensation','skipOnlineHead'];
    if(!allowed.includes(m.method))throw Error('unsupported recovery command');
    if(m.method==='skipOnlineHead'&&skipBlocker())
      return {status:'done',value:false};
    captureActionTime(m);
    // Clearing a report (including a duplicate acknowledgement) cannot
    // replace the time queue or cancel an in-flight foreground reservation.
    // Joining the runner must also preserve input already admitted behind it.
    const joinsRecovery=m.method==='startCatchUp' ||
     (m.method==='simulateOfflineProgress' && !(m.args?.[0]>0));
    // A foreground tick can already be admitted while the first page paints.
    // With no catch-up work, simulateOfflineProgress(0) returns immediately.
    // Cancelling that tick here would strand its income until another clock.
    const emptyJoin=reservation!==null&&m.method==='simulateOfflineProgress'&&
      m.args?.[0]===0&&h.offline.getPendingCatchUpSeconds()===0;
    if(m.method!=='acknowledgeCatchUp'&&!emptyJoin&&!(joinsRecovery&&loop.isDeferredActionPending()))
     loop.invalidateOnlineScheduler();
    const result=m.method==='retryCatchUp'
      ?h.offline.retryCatchUp(m.args?.[0],()=>!skipBlocker())
      :h.offline[m.method](...(m.args||[]));
    if(result&&typeof result.then==='function'){result.then(value=>{host.completed(id,'done',typeof value==='string'?value:true);publish();},error=>{host.completed(id,'failed',String(error.message||error));publish();});publish();return {status:'pending'};}
    publish();
    if(m.method==='convertOfflineToCompensation'||m.method==='abandonCatchUp')return {status:'done',value:result};
    return {status:'done',value:typeof result==='boolean'?result:true};
   }
   throw Error('unsupported command');
  }
  return Object.freeze({
   onlineTiming:loop.onlineTiming,lastSaveTiming:()=>saveTiming&&{...saveTiming},
   createBalancePreview(request,current){
    if(frozen||importHold||activeAction||pendingTrainingCombo||reservation||loop.isDeferredActionPending()||
       loop.settlementStatus().stopped||h.offline.getCatchUpStatus().locked)return null;
    return h.step.createBalancePreview(request,current);
   },
   hasOnlineReservation:()=>reservation!==null,
   canGroupAction:()=>activeAction!==null&&!frozen&&!importHold&&!pendingTrainingCombo&&
    loop.hasActionPrefix()&&!h.offline.getCatchUpStatus().locked,
   canGroupOnlineCheckpoint:()=>!frozen&&!importHold&&activeAction===null&&!pendingTrainingCombo&&
    !loop.isDeferredActionPending()&&loop.getUnprocessedOnlineClockSeconds()>1e-10&&
    !loop.settlementStatus().stopped&&!h.offline.getCatchUpStatus().locked&&
    h.offline.getPendingCatchUpSeconds()<=1e-10,
   command,flushTrainingCombo,restoreMahayanaReward,pending:()=>loop.isDeferredActionPending(),
   checkpoint:({borrow=false}={})=>{
    // The Loop owns registered pending time while an online candidate is in flight.
    // Align detached display/recovery data without changing that candidate's inputs.
    const timing=loop.snapshot(),snapshot=h.snapshot({borrow});
    if(borrow)snapshot.domain=transportDomain(snapshot.domain);
    if(!snapshot.domain.meta.challenges.returnPoint)returnPayload=null;
    attachReturnPoint(snapshot.domain);
    const bindings=W.Core.Save.towerBindings(snapshot.domain);
    if(Object.keys(bindings).length)snapshot.towerBindings=bindings;
    const runtime=snapshot.domain.core.runtime;
    runtime.timeLedger={...runtime.timeLedger,pendingContinuousTime:copy(timing.onlineIntervals)};
    return {settlementRule:W.Core.Config.fixedSettlement.version,presentationVersion:rateOwner(h.getState()).id+':'+previewActionRevision,snapshot,tick:committed.tick,rates:copy(committed.rates),publishedRates:copy(loop.getCommittedRates()),loop:timing,reservation:copy(reservation),
     recovery:h.offline.getPersistenceSnapshot(),status:recoveryStatus(),settlement:loop.settlementStatus(),precision:W.Meta.ClosedTreasures?.precisionDiagnostics?.(),
     now:host.now(),onlineSettled,...(incomeAlert?{incomeAlert}:{}),...(challengeNotice?{challengeNotice}:{}),devSpeed,saveText,frozen,importHeld:!!importHold,pendingAction:activeAction,...(pendingTrainingCombo?{pendingTrainingCombo:true,trainingComboPrefix:loop.trainingPrefix()}:{})};
   },
   getState:h.getState,loop,rebuildExport:()=>exportSave({rebuild:true})
  });
 }
 W.Simulation.SessionEngine=Object.freeze({create});
}(window.WIS));
