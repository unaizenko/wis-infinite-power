(function defineFixedSegment(WIS) {
  "use strict";
  const B = WIS.Core.BigNum, R = WIS.Core.Runtime, E = WIS.Core.Effects, S = WIS.Core.State;
  const clock = () => performance.now();
  let collecting = null;
  let statistics = { segments:0, onlineTicks:0, offlineGameSeconds:0, onlineGameSeconds:0, operations:0, sourceMs:0, rewardMs:0, automationMs:0, maxUnitMs:0, maxWorkMs:0 };
  // Opt-in, bounded summaries only; attempts (including rolled-back work) count
  // as cost, while confirmed game-time counters retain transaction semantics.
  let profiling=false, costRows=Object.create(null), onlineDebt=null;
  function recordCost(name,elapsed) {
    WIS.Simulation.Profiler?.record(name,elapsed);
    if(!profiling)return;
    if(!costRows[name]&&Object.keys(costRows).length>=64)return;
    const row=costRows[name] || (costRows[name] = {calls:0,totalMs:0,maxMs:0});
    row.calls++;row.totalMs+=elapsed;row.maxMs=Math.max(row.maxMs,elapsed);
  }
  const diagnostics=Object.freeze({
    enable(value=true){profiling=value===true;}, enabled:()=>profiling,
    record:recordCost,
    measure(name,fn){if(!profiling&&!WIS.Simulation.Profiler.enabled())return fn();const began=clock();try{return fn();}finally{recordCost(name,clock()-began);}},
    debt(seconds){if(!profiling)return;const now=clock();
      if(!onlineDebt)onlineDebt={first:seconds,last:seconds,max:seconds,samples:0,firstAt:now,lastAt:now};
      onlineDebt.last=seconds;onlineDebt.max=Math.max(onlineDebt.max,seconds);onlineDebt.samples++;onlineDebt.lastAt=now;},
    summary:()=>({enabled:profiling,costs:Object.fromEntries(Object.entries(costRows).map(([k,v])=>[k,{...v}])),onlineDebt:onlineDebt&&{...onlineDebt}}),
    reset(){costRows=Object.create(null);onlineDebt=null;}
  });
  const prepared = new WeakMap();
  function collectCandidates(kind, candidates, defaultResource, operationsPerTick) {
    if (!collecting) return false;
    // Fixed category/list order is the published end-segment priority. Capture
    // eligibility BEFORE income/rewards; no newly unlocked chain in this unit.
    collecting.push({kind, defaultResource, operationsPerTick,
      candidates:candidates.filter(c => c.available())});
    return true;
  }
  // Only deterministic, read-only income quotes enter here. A settlement, a
  // payment or an RNG draw is never replayed by the arithmetic fallback.
  const quoteFailures=new Set(['rank-unsafe-suspension','amount-formula-unresolved',
    'rank-cost-unresolved','amount-unresolved','amount-integer-unresolved',
    'amount-boundary-unresolved','amount-compaction-unresolved','amount-budget-unresolved',
    'rank-unresolved','signed-interval','precision-stalled','economic-policy-unresolved']);
  function incomplete(stage){
    throw Object.assign(Error('Incomplete settlement: '+stage),{code:'incomplete-settlement'});
  }
  function incomeRecovery(){
    const C=WIS.Core.CertifiedRankMath,issues=[];
    let recovery=null,sequence=0;
    function check(error){
      if(!quoteFailures.has(error?.code))throw error;
    }
    function* attempts(key,calculate,lost,first,conservative){
      let error=first;
      for(const limit of [256,65536]){
        // Fresh task tables, independent memo, same immutable inputs. The
        // final attempt grants a single large slice in this simulation worker.
        const work=C.createWork(calculate,{isolated:true});
        let operations=0;
        try{
          for(;;){
            const step=yield ()=>work.advance({maximumOperations:limit});
            operations+=step.operations;
            if(step.done){
              const value=work.result();
              if(value==null)incomplete(key);
              return value;
            }
            // A slow, still valid quote is NOT permission to discard income.
            if(operations>=65536)throw Object.assign(Error('Income proof still pending: '+key),{code:'online-no-progress'});
          }
        }catch(e){check(e);error=e;}
        finally{work.cancel();}
      }
      if(conservative){
        const proof=C.createWork(conservative,{isolated:true});
        try{
          const result=yield ()=>proof.advance({maximumOperations:65536});
          // An unfinished proof keeps the candidate pending for safe recovery.
          if(!result.done)throw Object.assign(Error('Conservative proof still pending: '+key),{code:'online-no-progress'});
          if(proof.result()!=null){
            issues.push({key,code:error.code,conservative:true});
            return proof.result();
          }
        }catch(e){check(e);}
        finally{proof.cancel();}
      }
      const value=lost();
      issues.push({key,code:error.code,...(first.parent?{parent:first.parent,child:first.child}:{})});
      return value;
    }
    function recover(key,error,calculate,lost,conservative){
      check(error);
      // A later rate may suspend and re-enter the same immutable quote.
      // Retain the recovery task ID through that entire source work. Commit
      // callbacks (wind/cloud) can have different inputs and never share it.
      const retained=C.isWorkActive();
      if(retained&&recovery==null)recovery=new Map();
      let task=retained&&recovery.get(key);
      if(!task){
        const id='income-retry|'+key+'|'+(++sequence);
        task=()=>C.task(id,()=>attempts(key,calculate,lost,error,conservative));
        if(retained)recovery.set(key,task);
      }
      return task();
    }
    function income(key,calculate,lost=()=>WIS.Core.Amount.from(0),retry=calculate,conservative=null){
      if(recovery?.has(key)&&C.isWorkActive())return recovery.get(key)();
      try{return calculate();}
      catch(error){return recover(key,error,retry,lost,conservative);}
    }
    income.recover=recover;
    income.issues=issues;
    return income;
  }
  // The holder is the private unit, not the player or the global economy.
  // Sharing an immutable rate never combines the individual reward postings.
  const unitScales=new WeakMap();
  function finalGain(value){
    const A=WIS.Core.Amount;
    return A?.enabled()&&A.isAmount(value)?A.sampledCredit(value):value;
  }
  function durationProduct(A,rate,seconds,products){
    if(!A.isCanonicalAmount(rate))return finalGain(A.scale(rate,seconds));
    if(!products.has(rate))products.set(rate,finalGain(A.scale(rate,seconds)));
    return products.get(rate);
  }
  function checkUnit(unit){
    if(unit?.mysticFrozen&&unit.cultivation?.completed&&unit.groups?.length===0)return;
    if(!unit||!Array.isArray(unit.groups)||!unit.sources||!unit.plan?.gains||!unit.cultivation?.completed)incomplete('fixed');
    if(!WIS.Core.Amount?.enabled())return;
    if(!unit.plan.quantities||!unit.sources.quantities||!Array.isArray(unit.sources.rewards))incomplete('profile');
    if(unit.sources.rewards.length!==WIS.Meta.Treasures.keys.length)incomplete('treasures');
    for(const key of WIS.Simulation.FixedSources.keys)
      if(unit.sources.quantities[key]==null||unit.plan.quantities[key]==null||unit.plan.gains[key]==null)incomplete(key);
    if(unit.changShengGain==null)incomplete('changSheng');
    for(const key of WIS.Cultivation.Martial.resourceKeys)
      if(unit.martialPassiveGains?.[key]==null)incomplete(key);
  }
  function prepare(state, seconds, options = {}) {
    return R.withState(state,()=>E.withFrozenState(state,()=>prepareProfile(state,seconds,options)));
  }
  function bigNumberOptions(state,sources,options) {
    if(options.offline)return {fixedSources:true,offlineSnapshot:true};
    const A=WIS.Core.Amount;
    if(!A?.enabled())return {fixedSources:false,powerAt:offset=>B.add(state.power,B.mul(sources.rates.power,offset))};
    const power=WIS.Core.Resources.readExact('core.power',state);
    if(!sources.quantities||!Object.prototype.hasOwnProperty.call(sources.quantities,'power'))throw Object.assign(Error('完整战力来源缺失'),{code:'formula-representation'});
    const rate=A.from(sources.quantities.power);
    return {fixedSources:false,powerAt:offset=>A.add(power,A.scale(rate,offset))};
  }
  function prepareProfile(state, seconds, options = {}) {
    const iterator=prepareProfileStages(state,seconds,options);
    try {
      let next=iterator.next();
      while(!next.done)next=iterator.next(next.value());
      return next.value;
    } finally {iterator.return();}
  }
  function priceChangSheng(profile,seconds,options){
    const {state,income}=options,M=WIS.Cultivation.Martial;
    const quote=()=>M.changShengGain(profile,seconds,options);
    return income?income('changSheng',quote,undefined,
      ()=>M.changShengGain(profile,seconds,{state}),
      ()=>M.changShengGain(profile,seconds,{state,conservative:true})):quote();
  }
  // Both public paths use these business stages. Only their scope drivers
  // differ: sync keeps prepare's outer state; quantity work retains one frozen
  // snapshot owner across slices. Child arithmetic runs in yielded thunks.
  function* prepareProfileStages(state,seconds,options,scopes=null) {
    // Independent reading and world trials bypass every main-line source,
    // clock, retained reward, RNG roll and automation in the same candidate.
    if(state.cultivation.systems.mystic&&WIS.Cultivation.Mystic.frozen(state)){
      const zero=Object.fromEntries(WIS.Simulation.FixedSources.keys.map(k=>[k,B.ZERO]));
      const unit={mysticFrozen:true,started:clock(),seconds,options,groups:[],snapshot:state,
        sources:{rates:zero,quantities:zero,rewards:[]},plan:{gains:zero,quantities:zero},cultivation:{completed:true},flow:{}};
      return scopes||options.deferRankMath?{createMathWork:()=>null,finish:()=>unit}:unit;
    }
    const C=WIS.Simulation.Compensation,online=options.frozenOffline?1:C.factor();
    const factor=C.incomeFactor(state,online);
    if(options.evolutionPlan||options.mapPlan||options.compiledResources)return WIS.Simulation.LegacySettlementCheckpoints.retired();
    const started=clock();
    const income=options.onlineIncome&&scopes&&WIS.Core.Amount?.enabled()&&!options.offline&&!options.frozenOffline?incomeRecovery():null;
    const resumeKey={};
    const retained=()=>{options.onPhase?.('retained-progress');WIS.Meta.TreasureProgress.ensure(state);if(!options.frozenOffline)WIS.Cultivation.ExplorationProgress.settleRetained(state,resumeKey);};
    yield ()=>scopes?R.withState(state,()=>E.withFrozenState(state,retained)):retained();
    const snapshot=yield ()=>{options.onPhase?.('snapshot');return options.borrowSources?state:S.cloneForSimulation(state);};
    const scope=scopes?E.createFrozenScope(snapshot):null;if(scope)scopes.push(scope);
    const read=scope?callback=>R.withState(snapshot,()=>scope.run(callback)):callback=>callback();
    const snapshotRead=scope?read:callback=>R.withState(snapshot,()=>E.withFrozenState(snapshot,callback));
    const quote=callback=>options.rateBatch?E.withProductionRates(snapshot,options.rateBatch,callback):callback();
    let sources=yield ()=>read(()=>{
      options.onPhase?.('rates');
      return options.sourceProfile||quote(()=>WIS.Simulation.FixedSources.query(snapshot,{includeFrozenMartialRates:options.frozenOffline===true,income,production:options.production}));
    }),groups=[];
    if(options.resumeRates)sources=yield ()=>WIS.Simulation.FixedSources.resumeRates(snapshot,sources,online);
    const plan=yield ()=>read(()=>{options.onPhase?.('gains');return WIS.Simulation.FixedSources.calculate(snapshot,sources.rates,seconds,sources.processes,sources.caps,sources.quantities,income,options.production);});
    if(seconds>.5&&snapshot.cultivation.systems.science?.reality?.sim[0])
      yield ()=>snapshotRead(()=>WIS.Meta.HighMultiverse.limitRecovery(snapshot,plan));
    // Keep the raw source API, caps and costs exact. Only finalized,
    // fully integrated credits enter the continuous precision policy.
    if(plan.quantities){
      const bounded=new Map(),A=WIS.Core.Amount;
      for(const [key,raw] of Object.entries(plan.quantities)){
        const row=sources.continued?.[key];
        if(row){
          const delta=yield ()=>WIS.Simulation.FixedSources.cumulativeCredit(sources.quantities[key],seconds,row);
          plan.quantities[key]=delta;plan.gains[key]=A.project(delta);continue;
        }
        if(!bounded.has(raw))bounded.set(raw,yield ()=>finalGain(raw));
        const value=bounded.get(raw);
        if(value!==raw){plan.quantities[key]=value;plan.gains[key]=A.project(value);}
      }
    }
    if(!options.offline&&options.runAchievementAutomations)yield ()=>snapshotRead(()=>{const previous=collecting;collecting=groups;try{options.runAchievementAutomations();}finally{collecting=previous;}});
    const products=new Map();
    const cultivation=yield ()=>read(()=>{
      const cultivation = {...sources.cultivation};
    for (const key of ["passiveMana","explorationMana","explorationAmount"]) cultivation[key]=B.mul(cultivation[key],seconds);

    Object.assign(cultivation, { mana:plan.gains.mana, immortalPower:plan.gains.immortalPower,
      ...(plan.quantities?{quantities:{...plan.quantities,...Object.fromEntries(['passiveMana','explorationMana','explorationAmount'].map(k=>[k,durationProduct(WIS.Core.Amount,sources.cultivation.quantities?.[k]??sources.cultivation[k],seconds,products)]))}}:{}),completed:true, processedSeconds:seconds, elapsedSeconds:seconds, remainingSeconds:0,
      immortalPowerActiveSeconds:B.gt(plan.gains.immortalPower,0)?seconds:0,
      xiuzhen:{...Object.fromEntries(WIS.Cultivation.Xiuzhen.resourceKeys.map(k=>[k,plan.gains[k]])),...(plan.quantities?{quantities:Object.fromEntries(WIS.Cultivation.Xiuzhen.resourceKeys.map(k=>[k,plan.quantities[k]]))}:{})},
      finalExplorationLoad:B.add(snapshot.minorTribulationExplorationLoad,cultivation.explorationAmount) });
    // Use the public tribulation preview for its actual load law (including
    // realm restrictions); its changed exponent is only used next segment.
    if (B.gt(cultivation.explorationAmount,0)) R.withState(snapshot,()=>E.withFrozenState(snapshot,()=> {
      const preview=WIS.Cultivation.ImmortalLogic.minorTribulationPreviewForExploration(cultivation.explorationAmount);
      cultivation.finalExplorationLoad=preview.nextLoad;
    }));
      return cultivation;
    });
    const mystic=snapshot.cultivation.systems.mystic?yield ()=>snapshotRead(()=>WIS.Cultivation.Mystic.snapshot(snapshot,factor)):null;
    const science=snapshot.cultivation.systems.science?yield ()=>snapshotRead(()=>quote(()=>WIS.Cultivation.Science.snapshot(snapshot))):null;
    const bigNumbersUnlocked=yield ()=>options.frozenOffline?read(()=>WIS.Meta.BigNumbers.get(snapshot).unlocked):snapshotRead(()=>WIS.Meta.BigNumbers?.syncUnlock(snapshot));
    // BigNumbers' private transaction both assigns a replacement and writes to
    // that plain replacement. Materialize a foreground draft before preparing
    // it so intervening tree reads cannot hide those writes behind a COW child.
    const bigNumbersState=bigNumbersUnlocked&&options.foregroundSource?options.foregroundSource():snapshot;
    const flow={},bigCredits=bigNumbersUnlocked?{}:null;
    const bigOptions=yield ()=>bigNumberOptions(bigNumbersState,sources,options);
    if(income)bigOptions.income=income;
    // BigNumbers combines the online factor with the score in its own snapshot.
    bigOptions.productionFactor=online;
    if(bigCredits)bigOptions.credits=bigCredits;
    const createMathWork=()=>options.frozenOffline?WIS.Meta.BigNumbers.prepareFrozenWork(snapshot,seconds,WIS.Meta.BigNumbers.captureFrozen(snapshot),{isCurrent:()=>true,credits:bigCredits}):bigNumbersUnlocked?WIS.Meta.BigNumbers.prepareWork(bigNumbersState,seconds,bigOptions,{isCurrent:()=>true}):null;
    function* finishStages(bigNumbers){
    if(bigNumbersUnlocked&&(!bigNumbers||bigNumbers.resources?.length!==5||bigNumbers.resources.some(row=>row?.amount==null)))incomplete('bigNumbers');
    const gainOptions={state:snapshot,frozen:options.frozenOffline===true,income};
    // This candidate owns one Chang Sheng award until its price completes or it is cancelled.
    if(scopes && !gainOptions.frozen){
      gainOptions.penaltyStrengthGroup={};
      if(income)gainOptions.incomeScope=options.incomeScope;
      if(sources.changSheng?.kinds)gainOptions.changShengProgress={};
    }
    const contract=WIS.Cultivation.Science.contractMultiplier(snapshot.cultivation.systems.science);
    gainOptions.liveMartialBounds=!!(options.liveMartialBounds&&income&&gainOptions.incomeScope&&
      seconds===.1&&(factor===1||factor===2)&&contract===1&&!snapshot.activeChallenge&&
      snapshot.cultivation.additional?.length&&!snapshot.meta.infinity.ringChallengeActive&&
      !snapshot.meta.infinity.daluoPath&&!WIS.Cultivation.ScienceReplay?.isolated(snapshot)&&
      !WIS.Cultivation.Adventurer?.inHeart(snapshot));
    const normalChangSheng=yield ()=>priceChangSheng(sources.changSheng,seconds,gainOptions);
    const deferredChangSheng=gainOptions.changShengProgress?.deferred===true;
    const passiveCredit=(key,value)=>{
      const gain=factor===1?value:C.scale(key,value,factor);
      return contract!==1?WIS.Cultivation.Science.scaleGain(gain,contract):gain;
    };
    const changShengGain=yield ()=>finalGain(passiveCredit('changSheng',normalChangSheng));
    // The proof bounds raw gain by dt. A doubled credit still stays
    // below one. Re-price from the retained snapshot if posting needs it.
    if(contract===1&&!options.offline&&!gainOptions.frozen&&(options.onlineIncome||options.foregroundSource)&&
       seconds>0&&seconds<=.1&&seconds*factor<1)
      gainOptions.deferred=[];
    const martialPassiveGains=yield* WIS.Cultivation.MartialAmount.passiveGainStages(sources.martialPassive,seconds,gainOptions);
    if(contract!==1||factor!==1)for(const key of Object.keys(martialPassiveGains)){
      const value=martialPassiveGains[key];
      martialPassiveGains[key]=yield ()=>passiveCredit(key,value);
    }
    const deferredMartial=gainOptions.deferred?.length?gainOptions.deferred:null;
    const sourceMs=clock()-started;statistics.sourceMs+=sourceMs;recordCost("sourcePreparation",sourceMs);
    const unit={ flow,bigCredits,science,mystic,...(income?{income}:{}), snapshot, seconds, sources, groups, plan, cultivation, bigNumbers, changShengGain, deferredChangSheng, martialPassiveGains, deferredMartial, options, started, productionFactor:factor,
      frozenStart:options.frozenOffline ? {activeChallenge:snapshot.activeChallenge,
        activeChallengeElapsedSeconds:snapshot.activeChallengeElapsedSeconds,discardedElapsedSeconds:snapshot.meta.challenges.discardedElapsedSeconds||0,power:snapshot.activeChallenge==='infinityFast'&&WIS.Core.Amount?.enabled()
          ? WIS.Core.Resources.readExact('core.power',snapshot) : B.BN(snapshot.power),
        powerReserve:snapshot.activeChallenge==='infinityFast'?snapshot.core.resources.incomePool?.power?.slice():undefined} : null };
    if(products.size)unitScales.set(unit,{seconds,products});
    return unit;
    }
    // Each quantity finish work owns one candidate and one duration. Its generator
    // retains completed income stages when a deeper proof exhausts the slice.
    const finish=bigNumbers=>{
      if(scopes)return WIS.Core.CertifiedRankMath.task('quantity-source-finish',()=>finishStages(bigNumbers));
      const stages=finishStages(bigNumbers);
      let step=stages.next();
      while(!step.done)step=stages.next(step.value());
      return step.value;
    };
    if(scopes||options.deferRankMath===true)return {finish,createMathWork};
    const bigNumbers=yield ()=>options.frozenOffline?WIS.Meta.BigNumbers.prepareFrozen(snapshot,seconds,WIS.Meta.BigNumbers.captureFrozen(snapshot),bigCredits):bigNumbersUnlocked?R.withState(bigNumbersState,()=>E.withFrozenState(bigNumbersState,()=>WIS.Meta.BigNumbers.prepare(bigNumbersState,seconds,bigOptions))):null;
    return yield ()=>finish(bigNumbers);
  }
  // Per proof, never per player. A busy slice resets the cap. The math
  // owner still checks the original deadline on every operation.
  function proofSlice(work){
    let maximumOperations=256;
    return deadline=>{
      const result=work.advance({deadline,minimumOperations:1,maximumOperations});
      if(!result.done){
        const spare=result.operations>=maximumOperations&&Number.isFinite(deadline)&&deadline-clock()>1;
        maximumOperations=spare?Math.min(maximumOperations*2,2048):256;
      }
      return result;
    };
  }
  function prepareWork(state,seconds,options={}) {
    let preparation=null,work=null,value=null,closed=false,sourceWork=null,finishWork=null,advanceFinish=null;const scopes=[],whole=WIS.Core.Amount?.enabled(),math=WIS.Core.CertifiedRankMath;
    const release=()=>{for(const scope of scopes)scope.cancel();scopes.length=0;};
    const cancel=()=>{closed=true;work?.cancel();sourceWork?.cancel();finishWork?.cancel();release();preparation=null;value=null;};
    return {advance(deadline=Infinity){if(closed)throw Error('preparation work closed');try{
      if(!preparation){
        if(whole){if (!sourceWork) sourceWork = math.createWork(()=>math.task('quantity-source-preparation',()=>prepareProfileStages(state,seconds,options,scopes)),{numericScope:options.numericScope});const next=sourceWork.advance({deadline,minimumOperations:1,maximumOperations:65536});if(!next.done)return next;preparation=sourceWork.result();if(!preparation?.finish||!preparation.createMathWork)incomplete("sources");release();}
        else preparation=WIS.Simulation.FixedSegment.prepare(state,seconds,{...options,deferRankMath:true});
        options.onPreparedProgress?.('sources');
        return {done:false};
      }
      if(!finishWork){
        if(!work)work=preparation.createMathWork();
        if(work){
          const next=work.advance({deadline,maximumOperations:256});
          if(next.phase==='initialized')options.onPreparedProgress?.('big-numbers-initialized');
          if(!next.done)return next;
        }
        const result=work?work.result():null;
        if(!whole){value=preparation.finish(result);return {done:true};}
        finishWork=math.createWork(()=>preparation.finish(result),{numericScope:options.numericScope});
        advanceFinish=proofSlice(finishWork);
      }
      const finished=advanceFinish(deadline);
      if(finished.done)value=finishWork.result();
      return finished;
    }catch(error){cancel();throw error;}},result:()=>value,cancel};
  }

  // Apply only the fields changed by a real public purchase in its isolated
  // cost/qualification domain. Unrelated rewards, clocks and other purchases
  // on the candidate state survive; resource debits include their signed tails.
  function installChanges(target, before, after) {
    for (const key of Object.keys(after)) {
      const a=before?.[key], b=after[key];
      if (a===b || B.isDecimal(a)&&B.isDecimal(b)&&B.eq(a,b)) continue;
      if (b && typeof b === "object" && !B.isDecimal(b) && !Array.isArray(b) && a && typeof a === "object") {
        installChanges(target[key],a,b);
      } else if (JSON.stringify(a)!==JSON.stringify(b)) target[key]=b;
    }
  }
  function copySpendable(from,to) {
    const A=WIS.Core.Amount,copyWords=item=>Array.isArray(item)?A?.enabled()&&A.isCanonicalTail(item)?item:item.slice():item;
    // Copy end-unit available assets, while all discounts, qualifications and
    // caps are still the start snapshot. Each candidate changes its OWN levels.
    to.core.resources = {...from.core.resources};
    to.cultivation.systems.immortal.resources = {...from.cultivation.systems.immortal.resources};
    const x=from.cultivation.systems.immortal.xiuzhen;
    if(x) {
      const n=to.cultivation.systems.immortal.xiuzhen;
      n.resources=Object.fromEntries(Object.entries(x.resources).map(([key,value])=>[key,
        Object.fromEntries(Object.entries(value).map(([field,item])=>[field,copyWords(item)]))]));
      for(const k of ["manaSpent","manaSpentResidual","manaDebitResidual"]) n[k]=copyWords(x[k]);
    }
  }
  function* runQiCooperatively(callback){return callback();}
  function* runAutomations(state, unit, completed) {
    if(unit.options.offline) {
      let count=0;
      // End-state purchases may enable each other, but never recompute this
      // segment's income. Yield between passes while the candidate stays private.
      while(true) {
        const began=clock();
        E.invalidate();
        // Qi is the first realm operation, before any other automation mutates
        // this pass. Its deferred signal therefore permits retrying this pass;
        // arbitrary automation failures are never caught/retried here.
        const changes=yield* runQiCooperatively(()=>WIS.Simulation.RateReceipts.observe(unit.flow,()=>R.withState(state,()=>Number(unit.options.runAchievementAutomations?.())||0)));
        const unlocked=unit.options.afterAutomation?.(state)===true;
        statistics.automationMs+=clock()-began;
        if(!(changes>0)&&!unlocked)break;
        count+=changes;yield;
      }
      return count;
    }
    const frames=unit.options.automationOpportunities ?? Math.max(1,Math.ceil(unit.seconds/WIS.Core.Config.fixedSettlement.discreteCadenceSeconds-1e-9));
    let count=0;
    for (const group of unit.groups) {
      let opportunities=frames*group.operationsPerTick;
      for (const candidate of group.candidates) {
        const began=clock();
        if (opportunities<=0) break;
        // The borrowed base is only a four-root diff input. createDraft
        // attaches the legacy aliases to the actual automation state below.
        const base=unit.options.borrowSources ? {...unit.snapshot} : S.cloneForSimulation(unit.snapshot);
        if(unit.options.borrowSources){base.core={...base.core};base.cultivation={...base.cultivation,systems:{...base.cultivation.systems,immortal:{...base.cultivation.systems.immortal,xiuzhen:{...base.cultivation.systems.immortal.xiuzhen}}}};}
        copySpendable(state,base);
        if (candidate.currentTreasureProgress) {
          // Mie settles progress accumulated BEFORE this purchase, including
          // this frame's natural and Sheng rewards. Other eligibility remains
          // the frozen start snapshot used by every automatic purchase.
          const keys=["treasureBatch","treasures","treasureStockResidual","treasureProgress","treasureProgressResidual",
            "treasureProgressResidualTail","treasureProgressFinite","treasureProgressPending","treasureProgressStatus","treasureQualifications","treasureCredits"];
          // State.toSerializable is a structural clone, not normalization. Its
          // partial domain still inherits Credit ownership exactly as the full
          // clone, without traversing unrelated resource/statistic histories.
          const input=WIS.Core.Amount?.enabled()?{meta:Object.fromEntries(keys.filter(key=>state.meta[key]!==undefined).map(key=>[key,state.meta[key]]))}:state;
          const current = S.toSerializable(input).meta;
          base.meta = {...base.meta};
          for (const key of keys)if (current[key] !== undefined) base.meta[key] = current[key];
        }
        const draft=unit.options.borrowSources ? S.createDraft(base,{frame:unit.snapshot}) : null;
        const shadow=draft?draft.state:base;
        const before=draft?base:S.toSerializable(shadow);
        let operations=0, purchased=0;
        const payments={};
        yield* runQiCooperatively(()=>WIS.Simulation.RateReceipts.observe(payments,()=>R.withState(shadow,()=>E.withIsolatedState(shadow,()=> {
          if (candidate.runOn) { purchased=Number(candidate.runOn(shadow))||0;operations=purchased?1:0; }
          else if (candidate.run) {purchased=Number(candidate.run())||0;operations=purchased?1:0;}
          else if (candidate.buyMax) {purchased=Number(candidate.buyMax())||0;operations=purchased?1:0;}
          else while (operations<opportunities && candidate.available()) {
            const key=candidate.resourceKey || group.defaultResource, cost=candidate.cost();
            if(!B.isFiniteBN(cost) || !B.gt(cost,0)) throw Error("自动购买成本无效；本段未提交");
            const paid=["joules","power"].includes(key) ? WIS.Core.Resources.spend(key,cost)
              : WIS.Core.Resources.spendSystem("immortal",key,cost);
            if(!paid) break;
            candidate.apply(); operations++; purchased++;
          }
        }))));
        if(operations) {WIS.Simulation.RateReceipts.merge(unit.flow,payments);installChanges(state,before,draft?draft.finish():S.toSerializable(shadow));opportunities-=operations;count+=purchased;}
        const automationMs=clock()-began;statistics.automationMs+=automationMs;recordCost("automation",automationMs);
        // This candidate has been consumed even when its purchase was unaffordable.
        completed?.('automation');
        yield;
      }
    }
    return count;
  }
  // Each closed reward owns one ledger cursor and one private draft. A suspended
  // arithmetic operation resumes against those same funds and queue position.
  function createFixedRewardWork(state,key,units,input) {
    const C=WIS.Core.CertifiedRankMath,A=WIS.Core.Amount,T=WIS.Meta.TreasureProgress,keys=['core','powerSystem','cultivation','meta'],roots=keys.map(k=>state[k]);
    const copy=value=>{const n=B.BN(value);return B.Decimal.fromComponents_noNormalize(n.sign,n.layer,n.mag);};
    const amount=A.from(units),quote=Object.freeze({eligible:input.eligible,gain:copy(input.gain),award:copy(input.award)});
    const randomUnsupported=Object.assign(Error('Reward requires its formal state RNG'),{code:'fixed-reward-rng-unsupported'}),rejectRandom=()=>{throw randomUnsupported;};
    let installed=false;
    const draft=S.createDraft(state,{replayable:true}),trial=draft.state;
    let fundingWork=null;
    function advanceReward(){
      if(!fundingWork){
        const gained=T.advanceFixed(trial,key,amount,quote,cursor=>{fundingWork=cursor;});
        if(!fundingWork)return gained;
      }
      return fundingWork.advance();
    }
    const work=C.createWork(function prepareFixedReward(){
      try{
        const gained=R.withState(trial,()=>R.withRandomSource(rejectRandom,()=>E.withIsolatedState(trial,advanceReward)));
        fundingWork=null;
        return {next:draft.finish(),gained};
      }catch(error){
        // A suspension outside a yielded operation unwound its generator.
        // Replay that case (and legacy rewards) from a clean private trial.
        if(!C.isSuspension(error)||!fundingWork?.atOperation){fundingWork=null;draft.reset();}
        throw error;
      }
    },{isCurrent:()=>!installed&&R.getState()===state&&keys.every((k,i)=>state[k]===roots[i])});
    return {advance:deadline=>work.advance({deadline,minimumOperations:1,maximumOperations:65536}),
      install(){const result=work.result();if(!result)throw Error('Reward work incomplete');for(const key of keys)if(result.next[key]!==state[key])state[key]=result.next[key];installed=true;return result.gained;},
      needsFormalRandom:error=>error===randomUnsupported,runFormal:()=>T.advanceFixed(state,key,amount,quote),cancel(){fundingWork=null;work.cancel();}};
  }
  // A positive core credit just verified this tier, or retried the blocked
  // head of a full purse. The later zero-input scan can use that result only
  // inside the same fixed unit while its complete inputs still agree.
  function coreImprintReceipt(state,key) {
    const A=WIS.Core.Amount;
    const meta=state.meta,record=meta.treasureBatch?.[key];
    if(!record||record.kind!=='wis-closed-batch'||record.version!==1)return null;
    const status=meta.treasureProgressStatus?.[key];
    const blocked=status?.code==='closed-funding-capacity';
    const pending=meta.treasureProgressPending?.[key];
    const rule=WIS.Meta.TreasureRules[key];
    const checkQueue=blocked&&WIS.Meta.ClosedTreasures.checkedBlockedQueue(record.funding);
    if(blocked&&(!checkQueue||record.fundingTail?.length!==4094||rule.immortal))return null;
    const message=status?.message;
    function samePosting(meta) {
      const status=meta.treasureProgressStatus?.[key],queue=meta.treasureProgressPending?.[key];
      const absent=table=>!table||!Object.prototype.hasOwnProperty.call(table,key);
      const expected=blocked
        ? status?.state==='blocked'&&status.code==='closed-funding-capacity'&&status.message===message&&Object.keys(status).length===3&&
          queue===pending&&WIS.Meta.TreasureRules[key]===rule
        : status?.state==='limited'&&status.code==='closed-form-batch'&&status.discardedCoordinate==='0'&&
          status.discardedCount===0&&status.unabsorbedSignificant===0&&Object.keys(status).length===5&&Array.isArray(queue)&&queue.length===0;
      return expected&&meta.closedBatchModel===2&&!Object.prototype.hasOwnProperty.call(meta.treasureBatch[key],'sourcePrefix')&&
        absent(meta.treasureCredits)&&absent(meta.treasureProgressFinite)&&absent(meta.treasureProgressResidualTail)&&
        !meta.treasureStockResidual?.[key]?.length&&meta.treasureProgressResidual?.[key]?.sign===0;
    }
    if(!samePosting(meta))return null;
    const context=JSON.stringify(record.context),tail=record.fundingTail;
    // Only this owned representation is proven identical on the next cold read.
    // Legacy/mixed words must still pass through their normal normalization.
    if(tail!==undefined&&(!WIS.Core.AmountProducts.isOwnedFundingWords(tail)||tail.length+2>4096||record.acc.sign<0))return null;
    const fields=m=>{const r=m.treasureBatch[key];return [m.treasures[key],m.treasureProgress[key],r.n0,r.funding,r.acc];};
    const captured=fields(meta),components=captured.map(n=>[n.sign,n.layer,n.mag]);
    return reward=>{
      const current=state.meta,r=current.treasureBatch?.[key];
      if(!r||!samePosting(current)||r.kind!=='wis-closed-batch'||r.version!==1||
          Object.keys(r).length!==(tail?7:6)||JSON.stringify(r.context)!==context||
          !B.eq(reward.award,r.context.award)||!B.isFiniteBN(reward.gain)||B.lt(reward.gain,0)||
          A.compare(reward.quantityUnits??reward.units,0)!==0)return false;
      if(!fields(current).every((n,i)=>n===captured[i]&&n.sign===components[i][0]&&n.layer===components[i][1]&&n.mag===components[i][2]))return false;
      return r.fundingTail===tail&&(!blocked||checkQueue(pending));
    };
  }
  // All three phases share one private candidate and one atomic receipt.
  // In particular, martial credits cannot fund a purchase in this unit.
  function* commitParts(state,unit,options={}) {
    if(unit.mysticFrozen){
      if(!WIS.Cultivation.Mystic.frozen(state))throw Error('研读或世界试验已结束');
      yield* WIS.Cultivation.Mystic.frozenParts(state,unit.seconds,unit.options.offline&&!unit.options.historicalOnline);
      E.invalidate();
      return {flow:unit.flow,gainedPearls:0,resourceGains:unit.plan.gains,operations:0};
    }
    if(unit.science?.replay&&state.cultivation.systems.science?.replay||unit.science?.space?.trial&&state.cultivation.systems.science?.trial){
      const token=yield* WIS.Cultivation.Science.settleParts(state,unit,options);
      if(token!==undefined)WIS.Simulation.RateReceipts.income(unit.flow,'token',WIS.Cultivation.ScienceEconomy.projectBalance(token));
      return {flow:unit.flow,gainedPearls:0,resourceGains:Object.fromEntries(Object.keys(unit.plan.gains).map(k=>[k,B.ZERO])),operations:0};
    }
    const policy=R.getMathPolicy(),schema=WIS.Core.Config.saveVersion;
    const numericScope=options.numericScope??(WIS.Core.Amount?.enabled()&&options.projection&&typeof options.rewardDeadline==='function'?WIS.Core.CertifiedRankMath.createNumericScope({isCurrent:()=>R.getState()===state&&R.isProjection()&&R.getMathPolicy()===policy&&WIS.Core.Config.saveVersion===schema}):null);
    try{
      const gainedPearls=yield* commitContinuous(state,unit,options,numericScope);
      const operations=yield* settleEndEvents(state,unit,options,numericScope);
      return yield* postNaturalIncome(state,unit,options,numericScope,gainedPearls,operations);
    }finally{if(!options.numericScope)numericScope?.close();}
  }
  function* commitContinuous(state,unit,options,numericScope) {
    const {seconds,sources,plan,cultivation}=unit,credit=options.privateResources||((callback)=>callback());
    const power=WIS.Core.Registries.getActivePower(state), immortal=WIS.Core.Registries.getSettlementCultivation(state);
    function* commitNumeric(callback){
      const work=options.projection&&typeof options.rewardDeadline==='function'?WIS.Core.Resources.createPrivateOperationWork(callback,state,{numericScope}):null;
      if(!work){const value=credit(callback);options.onCommitProgress?.('resource');return value;}
      try{for(;;){const next=work.advance(options.rewardDeadline());if(next.done)break;
        if(next.completed)options.onCommitProgress?.('treasure:'+next.completed);
        yield;}const value=credit(()=>work.install());options.onCommitProgress?.('resource');return value;}
      finally{work.cancel();}
    }
    const coreReceipts=new Map();
    const onCoreImprint=options.projection&&!unit.options.offline&&!unit.options.skipTreasureRolls&&WIS.Meta.ClosedTreasures?.enabled(state)?
      key=>coreReceipts.set(key,coreImprintReceipt(state,key)):undefined;
    unit.options.onPhase?.("continuous-commit");
    const receipts=WIS.Simulation.RateReceipts;
    const before=receipts.beforeCredits(state,plan);
    if(WIS.Core.Amount?.enabled()&&typeof power?.commitAutomaticGainsParts==='function'){
      const parts=power.commitAutomaticGainsParts(state,{joules:plan.gains.joules,power:plan.gains.power,quantities:plan.quantities,rates:{joulesPerSecond:sources.rates.joules,powerPerSecond:sources.rates.power}},{writeRates:!options.projection,powerPeak:options.powerPeak,onCoreImprint});
      let next=parts.next();while(!next.done){const value=yield* commitNumeric(next.value);yield;next=parts.next(value);}
    }else{credit(()=>power?.commitAutomaticGains?.(state,{joules:plan.gains.joules,power:plan.gains.power,quantities:plan.quantities,rates:{joulesPerSecond:sources.rates.joules,powerPerSecond:sources.rates.power}},{writeRates:!options.projection,powerPeak:options.powerPeak}));if(WIS.Core.Amount?.enabled()){options.onCommitProgress?.('resource');yield;}}
    if(WIS.Core.Amount?.enabled()&&typeof immortal?.commitAutomaticGainParts==='function'){
      const parts=immortal.commitAutomaticGainParts(state,cultivation,{writeRates:!options.projection,skipTreasureRolls:true});
      let next=parts.next();while(!next.done){const value=yield* commitNumeric(next.value);yield;next=parts.next(value);}
    }else{credit(()=>immortal?.commitAutomaticGain?.(state,cultivation,{writeRates:!options.projection,skipTreasureRolls:true}));if(WIS.Core.Amount?.enabled()){options.onCommitProgress?.('resource');yield;}}
    credit(()=>WIS.Simulation.ResourceGroups.commitAdditional(state,plan.gains,plan.quantities));
    unit.confirmedGains=receipts.confirmedGains(state,unit,before);
    const points=WIS.Meta.Infinity.awardSilverSea(state,seconds,sources.silverSeaQuantityRate??sources.silverSeaRate??B.ZERO);
    if(WIS.Meta.Achievements.has(state,'silverSea')){
      receipts.income(unit.flow,'silverSea',points);
      receipts.income(unit.flow,'infinityPoints',points);
    }
    // Preserve the already-funded point ledger. The shared promotion installs
    // a new ledger, and can also originate in a cultivation automation.
    unit.fundedInfinity=state.meta.infinity;
    unit.pointOrder=state.meta.highMultiverse?.order;
    for(const [key,debit] of Object.entries(plan.debits)) if(WIS.Core.Amount?.enabled()&&plan.debitQuantities?WIS.Core.Amount.compare(plan.debitQuantities[key],0)>0:B.gt(debit,0)) {
      const paid=WIS.Core.Amount?.enabled()&&plan.debitQuantities?WIS.Core.Resources.debitExact(WIS.Simulation.ResourceGroups.resourceIdFor(key),plan.debitQuantities[key],state):["joules","power"].includes(key)?WIS.Core.Resources.spend(key,debit):WIS.Core.Resources.spendSystem("immortal",key,debit);
      if(!paid) throw Error("固定持续消耗无法提交；本段未提交");
      WIS.Simulation.RateReceipts.record(unit.flow,'spent',key,debit);
    }
    options.onCommitProgress?.('additional');
    yield;
    unit.options.onPhase?.("progress-settlement");
    let gainedPearls=B.ZERO;
    if(!unit.options.skipTreasureRolls) {
      // Several treasures share the same immutable exact source. Scale it
      // once for this duration. Pricing, pending rows and RNG stay per reward.
      const scales=unitScales.get(unit);
      const scaledUnits=scales?.seconds===seconds?scales.products:new Map();
      for(const reward of sources.rewards) if(reward.eligible&&(B.gt(reward.key==="originImprint" ? plan.gains.nieForce||0 : reward.units,0)||!coreReceipts.get(reward.key)?.(reward)&&WIS.Meta.TreasureProgress.hasUnsettled(state,reward.key))) {
        unit.options.onPhase?.('treasure:'+reward.key);
        const began=clock();
        const A=WIS.Core.Amount,whole=A?.enabled();
        const progress=unit.options.frozenOffline ? undefined : reward.key==="originImprint" ? whole?A.scale(plan.quantities.nieForce,reward.gain):B.mul(plan.gains.nieForce||0,reward.gain) : undefined;
        const units=progress??(whole?durationProduct(A,reward.quantityUnits??reward.units,seconds,scaledUnits):B.mul(reward.units,seconds)),input=progress===undefined?reward:{...reward,gain:B.ONE};
        let gained;
        const privateReward=whole&&R.isProjection()&&typeof options.rewardDeadline==='function';
        if(privateReward&&!unit.options.offline&&reward.key!=='originImprint'&&WIS.Meta.ClosedTreasures?.longPosting?.(state,reward.key)){
          const posting=WIS.Meta.ClosedTreasures.createPosting(state,reward.key,units,input);
          let part,cpuMs=0;
          do{
            const t=clock();part=posting.advance(options.rewardDeadline());cpuMs+=clock()-t;
            if(!part.done){options.onCommitProgress?.('treasure:'+reward.key);yield;}
          }while(!part.done);
          state.meta=part.meta;gained=part.gained;
          statistics.rewardMs+=cpuMs;recordCost('treasure:'+reward.key,cpuMs);WIS.Simulation.Profiler.record('treasure.'+reward.key,cpuMs);
        }else if(privateReward&&reward.key==='originImprint'){
          let work=null,cpuMs=clock()-began;
          try{
            let t=clock();try{work=createFixedRewardWork(state,reward.key,units,input);}finally{cpuMs+=clock()-t;}
            try{
              for(;;){let next;t=clock();try{next=work.advance(options.rewardDeadline());}finally{cpuMs+=clock()-t;}if(next.done)break;yield;}
              t=clock();try{gained=work.install();}finally{cpuMs+=clock()-t;}
            }catch(error){if(!work.needsFormalRandom(error))throw error;t=clock();try{gained=work.runFormal();}finally{cpuMs+=clock()-t;}}
          }finally{
            const t=clock();try{work?.cancel();}finally{cpuMs+=clock()-t;}
            // Count every attempted CPU interval, including cancellation, but
            // never charge time spent yielded to the browser as calculation.
            statistics.rewardMs+=cpuMs;recordCost('treasure:'+reward.key,cpuMs);WIS.Simulation.Profiler.record('treasure.'+reward.key,cpuMs);
          }
        }else{
          gained=WIS.Simulation.Profiler.measure('treasure.'+reward.key,()=>WIS.Meta.TreasureProgress.advanceFixed(state,reward.key,units,input));
          const rewardMs=clock()-began;statistics.rewardMs+=rewardMs;recordCost('treasure:'+reward.key,rewardMs);
        }
        // A finished posting is real progress even if the next reward needs another host slice.
        options.onCommitProgress?.('treasure:'+reward.key);
        if(reward.key==='tianNiPearl') gainedPearls=gained;
        yield;
      }
      const progress=state.explorationRewards, incoming=B.gt(cultivation.explorationAmount,0);
      const naturalEligible=sources.natural.eligible;
      if(naturalEligible && (incoming||progress?.natural?.length||
          progress?.version===2&&B.gte(progress.natural.carry,progress.natural.remaining))) {
        const began=clock();
        diagnostics.measure("naturalTreasure",()=>WIS.Cultivation.ExplorationProgress.natural(state,WIS.Simulation.Compensation.scale("natural",cultivation.quantities?.explorationAmount??cultivation.explorationAmount,unit.productionFactor??1),sources.natural));
        statistics.rewardMs+=clock()-began;
        options.onCommitProgress?.('natural');
        yield;
      }
      if(sources.seizeEligible && !state.unlockedAchievements?.seizeFoundation && (incoming||progress?.seize?.length)) {
        const began=clock();
        diagnostics.measure("seizeFoundation",()=>WIS.Cultivation.ExplorationProgress.seize(state,cultivation.quantities?.explorationAmount??cultivation.explorationAmount));
        statistics.rewardMs+=clock()-began;
        options.onCommitProgress?.('seize');
        yield;
      }
    }
    if (!unit.options.skipTreasureRolls && sources.sheng?.keys.length) {
      WIS.Cultivation.Xiuzhen.awardSheng(state,seconds,sources.sheng);
      options.onCommitProgress?.('sheng');
      yield;
    }
    return gainedPearls;
  }
  // A discrete opportunity is consumed only after the production interval.
  function* settleMartialEvents(state,unit,options,numericScope) {
    const {seconds}=unit;
    // Martial progression belongs to the private fixed-step candidate.
    // Its conversions get one paid opportunity per cadence, never an offline purchase loop.
    if (WIS.Cultivation.Martial?.active(state)) {
      const M=WIS.Cultivation.Martial,A=WIS.Core.Amount;
      const automationTime=unit.options.frozenOffline?
        (A?.enabled()?A.field(M.get(state),'automationTime'):M.get(state).automationTime):null;
      M.advance(state,seconds,unit.options.automationPeriod);
      if(unit.options.frozenOffline){if(A?.enabled())Object.assign(WIS.Cultivation.Martial.get(state),A.fieldParts(automationTime,'automationTime'));else WIS.Cultivation.Martial.get(state).automationTime=automationTime;}
      // A reset may have moved this clock independently of the logical beat.
      else if(M.automationReady(state)) {
        if(numericScope){
          yield* M.automateParts(state,{flow:unit.flow,numericScope,incomeScope:unit.options.incomeScope,rewardDeadline:options.rewardDeadline,
            onCommitProgress:options.onCommitProgress,onCostStage:options.onCostStage});
          options.onCostStage?.(null);
        }
        else M.automate(state,unit.flow);
        options.onCommitProgress?.('martial');
        if(options.onCommitProgress)yield;
      }
    }
  }
  function bigNumberReceipts(state,unit){
    const {bigNumbers:next,bigCredits:credits,flow}=unit;
    if(!credits||!next)return;
    const M=WIS.Meta.BigNumbers,previous=M.get(state),T=WIS.Simulation.RateReceipts,A=WIS.Core.Amount;
    if(credits.construction==null&&next.tree)T.income(flow,'construction',B.ZERO);
    for(const [key,planned] of Object.entries(credits)){
      let received=planned;
      if(WIS.Core.ResourcePrecision?.active()){
        if(key==='construction'){
          // Without D8 the rank transition clears the old points and carry
          // before the remaining time earns construction for the new rank.
          const reset=previous.tree.phase==='super'&&next.tree.phase==='explicit'&&!WIS.Meta.Infinity.has(state,'D8');
          if(reset)flow.constructionReset=true;
          const opening=reset?A.from(0):M.treeQuantity(previous.tree,key);
          // A split D8 quote can be a Decimal. Its actual credit still includes carry.
          received=T.postedAmount(flow,key,planned,opening,M.treeQuantity(next.tree,key));
        }else if(A.isAmount(planned)&&/^fractal[1-5]$/.test(key)){
          const i=Number(key.slice(-1))-1;
          received=T.postedAmount(flow,key,planned,A.field(previous.resources[i]),A.field(next.resources[i]));
        }
      }
      T.income(flow,key,received);
    }
  }
  function* settleEndEvents(state,unit,options,numericScope) {
    const {seconds}=unit;
    unit.options.onPhase?.("end-events");
    bigNumberReceipts(state,unit);
    if(unit.options.offline) {
      if(unit.bigNumbers)state.meta.bigNumbers=unit.bigNumbers;
      WIS.Meta.BigNumbers?.syncMilestones(state);
      unit.options.beforeEndEvents?.(state,seconds,unit);
    }
    yield* settleMartialEvents(state,unit,options,numericScope);
    let operations=unit.options.frozenOffline ? 0 : yield* runAutomations(state,unit,options.onCommitProgress);
    if(!unit.options.offline&&unit.bigNumbers) state.meta.bigNumbers=unit.bigNumbers;
    // Big-number purchases use this frame's committed coefficients/construction.
    // Running earlier would let the prepared domain overwrite the purchase.
    if(!unit.options.offline && typeof unit.options.runAchievementAutomations==='function')
      operations+=WIS.Simulation.RateReceipts.observe(unit.flow,()=>R.withState(state,()=>WIS.Meta.BigNumbers.automate(state,unit.flow)));
    return operations;
  }
  function* resolveDeferred(quote,numericScope,options){
    if(!numericScope)return quote();
    const work=WIS.Core.CertifiedRankMath.createWork(quote,{numericScope});
    try{
      const advance=proofSlice(work);
      while(!advance(options.rewardDeadline()).done)yield;
      return work.result();
    }finally{work.cancel();}
  }
  function* postNaturalIncome(state,unit,options,numericScope,gainedPearls,operations) {
    const {seconds,sources,plan}=unit;
    // Receipts are private to this candidate. Keep plan.gains untouched:
    // its martial slots must never feed natural production back into grants.
    const natural={},amounts=WIS.Core.Amount;
    function onCredit(key,value){
      const field='martial'+key[0].toUpperCase()+key.slice(1);
      options.onNaturalCredit?.(field,value);
      natural[field]=natural[field]==null?value:
        amounts?.enabled()?amounts.add(natural[field],value):B.add(natural[field],value);
    }
    // Natural qi is awarded after all same-frame conversions and purchases.
    let chang=unit.changShengGain;
    if(unit.deferredChangSheng){
      const M=WIS.Cultivation.MartialAmount;
      if(!M.truncatesTinyTowerGain(M.stock(state,'qi'))){
        // A conversion may have spent the stock. Replay the exact opening
        // with a fresh price owner, before testing any other passive credit.
        const replay={state:unit.snapshot,income:unit.income,incomeScope:unit.options.incomeScope,
          penaltyStrengthGroup:{},changShengProgress:{}};
        const quote=()=>finalGain(WIS.Simulation.Compensation.scale('changSheng',
          priceChangSheng(sources.changSheng,seconds,replay),unit.productionFactor));
        chang=yield* resolveDeferred(quote,numericScope,options);
      }
    }
    WIS.Cultivation.Martial.awardChangSheng(state,chang,unit.options.frozenOffline ? unit.snapshot : null,unit.income,onCredit,unit.flow);
    let passive=unit.martialPassiveGains;
    if(unit.deferredMartial){
      const resolve=()=>WIS.Cultivation.MartialAmount.resolvePassive(unit.martialPassiveGains,
        unit.deferredMartial,unit.sources.martialPassive,seconds,unit.snapshot,state,unit.income,unit.productionFactor);
      passive=yield* resolveDeferred(resolve,numericScope,options);
    }
    WIS.Cultivation.Martial.awardPassive(state,passive,unit.options.frozenOffline ? unit.snapshot : null,unit.income,onCredit,unit.flow);
    if(state.cultivation.systems.adventurer)WIS.Cultivation.Adventurer.settle(state,unit);
    if(unit.mystic)operations+=yield* WIS.Cultivation.Mystic.settleParts(state,unit);
    const tokenGain=state.cultivation.systems.science?yield* WIS.Cultivation.Science.settleParts(state,unit,options):undefined;
    if(!unit.options.offline&&!unit.options.frozenOffline&&!unit.options.deferAutomation&&WIS.Meta.HighMultiverse.automate(state))operations++;
    const {fundedInfinity:funded,pointOrder}=unit;
    if(funded&&funded!==state.meta.infinity&&pointOrder!==state.meta.highMultiverse?.order&&amounts?.enabled()){
      const after=amounts.field(state.meta.infinity,'points'),before=amounts.field(funded,'points');
      if(amounts.compare(before,after)>0){
        WIS.Simulation.RateReceipts.record(unit.flow,'spent','infinityPoints',amounts.subtract(before,after));
      }
    }
    E.invalidate();
    for(const key of WIS.Simulation.FixedSources.keys) WIS.tmp.rates[key+"PerSecond"]=sources.rates[key];
    if(unit.income?.issues.length)unit.options.rateBatch?.discard();
    const resourceGains=unit.confirmedGains;
    if(tokenGain!==undefined)resourceGains.token=WIS.Cultivation.ScienceEconomy.projectBalance(tokenGain);
    for(const [key,value] of Object.entries(natural)){
      resourceGains[key]=amounts?.enabled()?amounts.project(value):value;
      WIS.tmp.rates[key+"PerSecond"]=B.div(resourceGains[key],seconds);
    }
    unit.options.onPhase?.("next-state");
    return {gainedPearls,resourceGains,operations,...(unit.flow?.added||unit.flow?.spent||unit.flow?.uncredited||unit.flow?.withCarry?{flow:unit.flow}:{})};
  }
  function confirm(unit,result,workMs) {
    if(unit.options.offline&&!unit.options.historicalOnline) {statistics.segments++;statistics.offlineGameSeconds+=unit.seconds;}
    else {statistics.onlineTicks++;statistics.onlineGameSeconds+=unit.seconds;}
    statistics.operations+=result.operations;
    statistics.maxUnitMs=Math.max(statistics.maxUnitMs,workMs);
  }
  function commit(state,unit,options={}) {
    const started=clock();
    const iterator=commitParts(state,unit,options);
    let next;
    do {next=iterator.next();} while(!next.done);
    confirm(unit,next.value,clock()-unit.started);WIS.Simulation.Profiler.record('settlementBody',clock()-started);
    return next.value;
  }
  function createWork(state,seconds,options) {
    if(options?.frozenOffline!==true||options.evolutionPlan||options.mapPlan||options.compiledResources)return WIS.Simulation.LegacySettlementCheckpoints.retired();
    function failed(error){return error;}
    try {
    // Only the four domain roots are installed. Keep legacy accessors on
    // the private frame and build effect indices on their first read.
    const detached=options.offline===true&&!options.historicalOnline&&WIS.Core.Amount?.enabled();
    const candidate=detached?S.cloneSettlementInput(state):S.cloneForSimulation(state);
    const roots=[state.core,state.powerSystem,state.cultivation,state.meta];
    const mathPolicy=options.offline===true ? R.MathPolicy.OFFLINE_APPROX : R.MathPolicy.ONLINE_EXACT;
    if(!options.frozenOffline)R.withMathPolicy(mathPolicy,()=>R.withState(candidate,()=>R.withOfflineExecution(()=>E.withIsolatedState(candidate,()=>WIS.Cultivation.ExplorationProgress.settleRetained(candidate)))));
    let unit, preparation, parts, closed=false, workMs=0,revision=0,phase='prepare';
    const notifyPhase=options.onPhase;options={...options,onPhase(next){if(phase!==next||next==='science-growth'){phase=next;revision++;}notifyPhase?.(next);}};

    return {
      progress(){return {phase,revision};},
      advance(deadline) {
        const proofStart=WIS.Core.CertifiedRankMath.progressVersion();
        try {
        if(closed) throw Error("固定段候选已失效");
        let next,growthBlocks=0;
        do {
          const began=clock(),rates={...WIS.tmp.rates};
          try {next=R.withMathPolicy(mathPolicy,()=>R.withState(candidate,()=>R.withProjection(()=>R.withOfflineExecution(()=>
            E.withIsolatedState(candidate,()=> {

              const settlementStarted=clock();
              try {if(!unit) {
                if(!preparation)preparation=prepareWork(candidate,seconds,{...options,borrowSources:true});
                if(!preparation.advance(deadline).done)return {done:false};
                unit=preparation.result();
                // The detached segment owns rollback. Only enter the private
                // resource scope for a synchronous credit, never across a yield.
                const privateResources=WIS.Core.Amount?.enabled()
                  ? callback=>WIS.Core.Resources.withPrivateCandidate(candidate,callback) : null;
                parts=commitParts(candidate,unit,{projection:true,privateResources});
                return {done:false};
              }
              return parts.next();
              } finally {WIS.Simulation.Profiler.withScope('offline',()=>WIS.Simulation.Profiler.record("settlementWallMs",clock()-settlementStarted));}
            },detached)))));}
          finally {
            for(const key of Object.keys(WIS.tmp.rates))if(!Object.prototype.hasOwnProperty.call(rates,key))delete WIS.tmp.rates[key];
            Object.assign(WIS.tmp.rates,rates);
          }
          const cost=clock()-began;workMs+=cost;statistics.maxWorkMs=Math.max(statistics.maxWorkMs,cost);
          if(next.done) {

            closed=true;
            const token=Object.freeze({kind:"fixed-segment-v1",seconds});
            prepared.set(token,{candidate,roots,unit,result:next.value,workMs});
            return {done:true,token};
          }
          // Bound work even on hosts with a coarse clock. Unbounded callers may still drain the candidate.
          if(phase==='science-growth'&&Number.isFinite(deadline)&&++growthBlocks>=16)break;
        } while(clock()<deadline);
        return {done:false};
         } catch(error) {closed=true;preparation?.cancel();parts?.return?.();throw failed(error);}
        finally {revision+=WIS.Core.CertifiedRankMath.progressVersion()-proofStart;}
      },
      close(){closed=true;preparation?.cancel();parts?.return?.();}
    };
    } catch(error) {throw failed(error);}
  }
  function takePrepared(token,state) {
    const value=prepared.get(token);
    if(!value || value.roots.some((root,i)=>root!==[state.core,state.powerSystem,state.cultivation,state.meta][i]))
      throw Error("固定段的起始状态已改变；重新准备后才能提交");
    prepared.delete(token);
    return value;
  }
  function installPrepared(state,value) {

    // Time registration may happen while candidate work yields. It is neither
    // candidate income nor a formula effect: preserve the live watermark/quota.
    const runtime=state.core.runtime, candidateRuntime=value.candidate.core.runtime;
    // Presentation changes are accepted while this frozen income candidate yields.
    const preferences=state.core.preferences;
    for(const key of ["core","powerSystem","cultivation","meta"])state[key]=value.candidate[key];
    state.core={...state.core,preferences:{...state.core.preferences}};
    for(const key of S.presentationPreferenceKeys)state.core.preferences[key]=preferences[key];
    state.core.runtime=value.unit.options.beforeEndEvents ? {...runtime,
      reincarnationElapsedSeconds:candidateRuntime.reincarnationElapsedSeconds,
      currentScaleElapsedSeconds:candidateRuntime.currentScaleElapsedSeconds} : runtime;
    confirm(value.unit,value.result,value.workMs);
    return value.result;
  }

  // Decimal's normalized mag is log10 iterated `layer` times for large
  // positive values. Compare in that finite coordinate, never one fixed log.
  function resourceCoordinate(value) {
    if(!B.isFiniteBN(value)||B.lt(value,0))throw Error('资源坐标必须有限且非负');
    const n=B.BN(value);
    return {layer:n.layer,coordinate:n.sign===0?0:n.mag};
  }
  function compareResourceCoordinates(reference,value) {
    const a=resourceCoordinate(reference),b=resourceCoordinate(value);
    const layerChanged=a.layer!==b.layer;
    return {reference:a,value:b,layerChanged,majorDeviation:layerChanged?true:null,classification:layerChanged?"major-layer-change":"review-coordinate-difference",
      coordinateDelta:layerChanged?null:b.coordinate-a.coordinate,
      normalizedCoordinateDelta:layerChanged?null:(b.coordinate-a.coordinate)/Math.max(1,Math.abs(a.coordinate)),
      // Raw ratios are supplemental only for layer 0/1; never a pass criterion.
      relativeDiagnostic:Math.max(a.layer,b.layer)<=1?String(B.div(B.sub(value,reference),B.max(1,reference))):null};
  }

  function planOffline(state,remaining,options) {return WIS.Simulation.CheckpointStrategy.plan(state,remaining,options);}
  function validateBudget(value) {return WIS.Simulation.CheckpointStrategy.validateBudget(value);}

  WIS.Simulation.FixedSegment=Object.freeze({checkUnit,settlementOrder:Object.freeze(["retained-progress","snapshot","rates","gains","continuous-commit","progress-settlement","end-events","next-state"]),resourceCoordinate,compareResourceCoordinates,planOffline,validateBudget,diagnostics,collectCandidates,prepare,prepareWork,commit,commitParts,confirm,createWork,
    confirmOnlineSegment(seconds,result,workMs){statistics.onlineTicks+=result.compatibilitySubsteps||Math.ceil(seconds/WIS.Core.Config.fixedSettlement.discreteCadenceSeconds-1e-9);
      statistics.onlineGameSeconds+=seconds;statistics.operations+=result.operations;statistics.maxUnitMs=Math.max(statistics.maxUnitMs,workMs);},takePrepared,installPrepared,
    confirmed:()=>({segments:statistics.segments,onlineTicks:statistics.onlineTicks,offlineGameSeconds:statistics.offlineGameSeconds,onlineGameSeconds:statistics.onlineGameSeconds,operations:statistics.operations}),
    restoreConfirmed:point=>{if(point)Object.assign(statistics,point);},
    metrics:()=>({...statistics,sourceEvaluations:WIS.Simulation.FixedSources.evaluations()}),
    resetMetrics:()=>{for(const k of Object.keys(statistics))statistics[k]=0;WIS.Simulation.FixedSources.resetMetrics();} });
}(window.WIS));
