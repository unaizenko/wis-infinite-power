(function defineSimulationStep(WIS) {
  "use strict";

  WIS.Simulation = WIS.Simulation || {};
  WIS.Simulation.Step = Object.freeze({
    create(context) {
      const {
        getState, persistStateNow, updateLifetimeStatistics,
        recordCurrentAchievements, markAchievementsDirty, markCostGroupsDirty,
        checkActiveChallengeCompletion,
        runAchievementAutomations, showScaleNotice, scaleRequirement
      } = context;
      const CONFIG = WIS.Core.Config;
      const SCALE_THRESHOLDS = CONFIG.scales;
      const CHALLENGE_DEFINITIONS = CONFIG.challenges;
      const {
        BN, ZERO, add, sub, mul, div, abs, log10, eq, gt, max: maxBN, lt, lte, gte, toNumber
      } = WIS.Core.BigNum;
      const MAX_SAFE_INTEGER_BN = BN(Number.MAX_SAFE_INTEGER);
      const simulationStepSeconds = context.simulationStepSeconds;
      const clock=WIS.Simulation.SettlementClock;
      const epsilon = context.epsilon;
      const boundaryBisections = context.boundaryBisections;
      const monotonicNow = typeof context.clockNow === "function"
        ? context.clockNow
        : () => typeof performance !== "undefined" && typeof performance.now === "function"
          ? performance.now()
          : Date.now();
      const actualScaleRequirement = typeof scaleRequirement === "function"
        ? scaleRequirement
        : (scaleIndex) => SCALE_THRESHOLDS[scaleIndex]?.power ?? ZERO;
      let transactionDepth = 0;
      let deferredSaveRequested = false;
      // Tokens only reuse a deterministic gain plan. Treasure rolls, purchases,
      // achievements and the resource commit still execute on the live state.
      const preparedPlans = new WeakMap();


      function invalidateDeferredQi() {}


      function stepStateKey(state) {
        return JSON.stringify(WIS.Core.State.toSerializable(state),
          (key, value) => key === "lastUpdateAt" ? undefined : value);
      }

      function cloneStepState(state) {
        // fromFlat reconstructs manual purchase history from current ownership;
        // that loses retained history after a reset. Preserve the complete
        // domain while retaining its legacy accessors for production formulas.
        return WIS.Core.State.cloneForSimulation(state);
      }

      function integrationMethod(options = {}) {
        return options.integrationMethod === "midpoint" ? "midpoint" : "end";
      }

      function planningBudgetExpired(options = {}) {
        const deadlineMs = Number(options.deadlineMs);
        return Number.isFinite(deadlineMs) && monotonicNow() >= deadlineMs;
      }

      function beginPlanningUnit(options) {
        const budget = options.workBudget;
        if (budget && budget.operations >= budget.maximumOperations) return false;
        if (planningBudgetExpired(options) && !(budget?.ensureProgress && budget.operations === 0)) {
          return false;
        }
        if (budget) budget.operations += 1;
        return true;
      }

      function compatibleRewardCount(value) {
        const count = maxBN(ZERO, BN(value)).floor();
        return lte(count, MAX_SAFE_INTEGER_BN)
          ? Math.max(0, Math.floor(toNumber(count, 0)))
          : count;
      }

      function requestSave() {
        if (WIS.Core.Runtime.isProjection()) return;
        if (transactionDepth > 0) {
          deferredSaveRequested = true;
          return;
        }
        persistStateNow();
      }

      function flushDeferredSave() {
        if (transactionDepth > 0 || !deferredSaveRequested) return;
        deferredSaveRequested = false;
        persistStateNow();
      }

      function beginTransaction() {
        transactionDepth += 1;
      }

      function endTransaction() {
        transactionDepth = Math.max(0, transactionDepth - 1);
        flushDeferredSave();
      }

      function advancesMainClock(state,seconds,clockRatio=1){
        if(state.cultivation.systems.mystic&&WIS.Cultivation.Mystic.frozen(state))return false;
        const science=state.cultivation.systems.science;
        return !science||WIS.Cultivation.Science.advancesMainClock(science,clock.multiply(seconds,clockRatio));
      }
      function projectStepTimes(projection, elapsedSeconds) {
        projection.meta.infinity = {...projection.meta.infinity,runElapsed:clock.add(projection.meta.infinity.runElapsed,elapsedSeconds)};
        projection.reincarnationElapsedSeconds = clock.add(projection.reincarnationElapsedSeconds,elapsedSeconds);
        projection.currentScaleElapsedSeconds = clock.add(projection.currentScaleElapsedSeconds,elapsedSeconds);
        if (projection.activeChallenge) {
          const timeLimit = CHALLENGE_DEFINITIONS[projection.activeChallenge]?.timeToLimitSeconds;
          const nextElapsed = clock.add(projection.activeChallengeElapsedSeconds,elapsedSeconds);
          projection.activeChallengeElapsedSeconds = timeLimit
            ? Math.min(Math.max(0,clock.subtract(timeLimit,projection.meta.challenges.discardedElapsedSeconds||0)), nextElapsed)
            : nextElapsed;
        }
      }

      function calculateAutomaticStepPlan(elapsedSeconds, activePowerSystem, activeCultivationSystem, options = {}) {
        const state = options.sourceState || getState();
        const method = integrationMethod(options);
        const reusable = options.withMeta === true || (elapsedSeconds > simulationStepSeconds && (options.offline === true || options.projection === true));
        const sourceKey = reusable ? stepStateKey(state) : null;
        const mayIntegrateFrozenClock = options.offline === true && method === "midpoint" &&
          options.stableInventoryIntegration !== false && elapsedSeconds > simulationStepSeconds &&
          activePowerSystem?.id === "scale" &&
          (!activeCultivationSystem || activeCultivationSystem.id === "immortal") &&
          !state.activeChallenge && !automationMayChangeFormula(state) &&
          (state.unlockedAchievements?.trainingUp || state.totalElapsedSeconds >= 600 ||
            state.totalElapsedSeconds + elapsedSeconds <= 600) &&
          (!SCALE_THRESHOLDS[state.highestScaleIndex + 1] ||
            lt(state.power, actualScaleRequirement(state.highestScaleIndex + 1, state)));
        const sampleAt = (clockOffset) => {
          // The crystal end-source query owns an already isolated disposable
          // domain. Reuse only its single end sample; never borrow live state
          // or a multi-sample/frozen-clock plan.
          const projection = options.disposableSource === true && method === "end" &&
            options.offline !== true && !reusable ? state : cloneStepState(state);
          const startingClocks = {
            reincarnationElapsedSeconds: projection.reincarnationElapsedSeconds,
            currentScaleElapsedSeconds: projection.currentScaleElapsedSeconds,
            activeChallengeElapsedSeconds: projection.activeChallengeElapsedSeconds
          };
          const startingInfinityTime=projection.meta.infinity.runElapsed;
          return WIS.Core.Runtime.withState(projection, () =>
            WIS.Core.Effects.withIsolatedState(projection, () => {
              // Resource-dependent softcap integrators remain unchanged. This
              // samples only explicit clock multipliers at the requested time.
              projectStepTimes(projection, clockOffset);
              const power = activePowerSystem?.calculateAutomaticGains?.(projection, elapsedSeconds)
                ?? { joules: ZERO, power: ZERO, rates: {} };
              projection.joules = add(projection.joules, power.joules);
              projection.power = add(projection.power, power.power);
              const cultivation = activeCultivationSystem?.planAutomaticGain?.(
                projection, elapsedSeconds
              ) ?? { completed: true, elapsedSeconds, processedSeconds: elapsedSeconds, remainingSeconds: 0 };
              const sample = { projection, power, cultivation };
              if (mayIntegrateFrozenClock && frozenInventoryPlan(state, sample, elapsedSeconds)) {
                sample.clockTreasureDrivers = [
                  WIS.Power.ScaleLogic.fitnessJBonus(), WIS.Power.ScaleLogic.rockPowerPerSecond(),
                  WIS.Power.ScaleLogic.ultimateIntentPowerSource(),
                  activeCultivationSystem ? WIS.Cultivation.ImmortalLogic.circulationManaPerSecond() : ZERO,
                  cultivation.immortalPowerActiveSeconds ?? 0
                ].map((value) => gt(value, ZERO)).join("|");
                sample.newClockAchievement = Object.entries(WIS.Meta.Achievements.states()).some(
                  ([key, completed]) => completed && !state.unlockedAchievements?.[key]
                );
              }
              Object.assign(projection, startingClocks);
              projection.meta.infinity={...projection.meta.infinity,runElapsed:startingInfinityTime};
              projectStepTimes(projection, elapsedSeconds);
              return sample;
            })
          );
        };
        let plan = sampleAt(elapsedSeconds * (method === "midpoint" ? 0.5 : 1));
        if (plan.clockTreasureDrivers !== undefined && !plan.newClockAchievement) {
          const start = sampleAt(0);
          if (start.clockTreasureDrivers === plan.clockTreasureDrivers && !start.newClockAchievement) {
            const end = sampleAt(elapsedSeconds);
            if (end.clockTreasureDrivers === plan.clockTreasureDrivers && !end.newClockAchievement) {
              plan = integrateFrozenClockPlans(state, start, plan, end, elapsedSeconds) || plan;
            }
          }
        }
        if (reusable) {
          const token = Object.freeze({ kind: "automatic-step-plan", elapsedSeconds, integrationMethod: method });
          preparedPlans.set(token, { sourceKey, elapsedSeconds, method, incomeFactor: WIS.Simulation.Compensation.factor(),
            offlineExecution: WIS.Core.Runtime.isOfflineExecution(),
            stableInventoryIntegration: options.stableInventoryIntegration !== false,
            activePowerSystem, activeCultivationSystem, plan });
          plan.preparedStepPlan = token;
        }
        return plan;
      }

      function frozenInventoryPlan(source, plan, seconds) {
        if (WIS.Cultivation.Xiuzhen?.get(source).entered || WIS.Cultivation.Xiuzhen?.has(source, "yuanForce")) return false;
        const cultivation = plan.cultivation;
        if (cultivation.completed === false || cultivation.event || cultivation.instantEvent ||
            (cultivation.processedSeconds !== undefined && cultivation.processedSeconds !== seconds) ||
            (cultivation.finalExplorationLoad !== undefined &&
              !eq(cultivation.finalExplorationLoad, source.minorTribulationExplorationLoad))) return false;
        const gains = { joules: plan.power.joules, power: plan.power.power,
          mana: cultivation.mana ?? ZERO, immortalPower: cultivation.immortalPower ?? ZERO };
        return Object.entries(gains).every(([key, gain]) => {
          const container = key === "joules" || key === "power"
            ? source.core.resources : source.cultivation.systems.immortal.resources;
          const pending = add(WIS.Core.Resources.ledger().value([container[`${key}GainResidual`] ?? ZERO, ...(container[`${key}GainResidualTail`] || [])]), gain);
          return eq(add(source[key], pending), source[key]);
        });
      }

      function logarithmicGainMean(left, right) {
        if (eq(left, right)) return left;
        if (!gt(left, ZERO) || !gt(right, ZERO)) return null;
        const logRatio = log10(div(right, left));
        if (lte(abs(logRatio), 1e-8)) return mul(add(left, right), 0.5);
        return div(sub(right, left), mul(logRatio, Math.LN10));
      }

      function integrateFrozenClockPlans(source, start, middle, end, seconds) {
        const explorationAmount = middle.cultivation.explorationAmount ?? ZERO;
        if (![start, end].every((sample) =>
          eq(sample.cultivation.explorationAmount ?? ZERO, explorationAmount))) return null;
        const integrate = (read) => {
          const first = logarithmicGainMean(read(start) ?? ZERO, read(middle) ?? ZERO);
          const second = logarithmicGainMean(read(middle) ?? ZERO, read(end) ?? ZERO);
          return first === null || second === null ? null : mul(add(first, second), 0.5);
        };
        const joules = integrate((plan) => plan.power.joules);
        const power = integrate((plan) => plan.power.power);
        const passiveMana = integrate((plan) => plan.cultivation.passiveMana);
        const explorationMana = integrate((plan) => plan.cultivation.explorationMana);
        const immortalPower = integrate((plan) => plan.cultivation.immortalPower);
        if ([joules, power, passiveMana, explorationMana, immortalPower].some((value) => value === null)) return null;
        const mana = add(passiveMana, explorationMana);
        const integrated = {
          ...middle,
          power: { ...middle.power, joules, power,
            rates: { ...middle.power.rates, joulesPerSecond: div(joules, seconds), powerPerSecond: div(power, seconds) } },
          cultivation: { ...middle.cultivation, mana, passiveMana, explorationMana, immortalPower,
            passiveManaGain: passiveMana, explorationManaGain: explorationMana, immortalPowerGain: immortalPower },
          stableInventoryIntegrated: true
        };
        // Including carried residuals is essential: a collection of tiny gains
        // may finally become representable even though each sample was frozen.
        return frozenInventoryPlan(source, integrated, seconds) ? integrated : null;
      }

      

      function requirementForState(scaleIndex, source) {
        return WIS.Core.Runtime.withState(source, () =>
          WIS.Core.Effects.withIsolatedState(source, () =>
            actualScaleRequirement(scaleIndex, source)
          )
        );
      }

      function nextScaleBoundarySeconds(
        maxSeconds,
        activePowerSystem,
        finalProjection,
        offline = false,
        options = {}
      ) {
        const finish = (seconds, budgetExhausted = false, continuation = null) => options.withMeta
          ? Object.freeze({
            seconds,
            budgetExhausted,
            reason: budgetExhausted ? "known-boundary-budget" : null,
            continuation
          })
          : seconds;
        const state = getState();
        const nextScaleIndex = state.highestScaleIndex + 1;
        const nextScale = SCALE_THRESHOLDS[nextScaleIndex];
        if (!nextScale) return finish(maxSeconds);
        const sourceKey = options.sourceKey ?? (options.withMeta || options.continuation
          ? JSON.stringify(WIS.Core.State.toSerializable(state),
            (key, value) => key === "lastUpdateAt" ? undefined : value)
          : null);
        const resumable = options.continuation;
        const work = resumable?.kind === "scale-boundary-v2" &&
          resumable.sourceKey === sourceKey && resumable.maximum === maxSeconds &&
          resumable.offline === offline && resumable.integrationMethod === integrationMethod(options)
          ? resumable
          : {
            kind: "scale-boundary-v2", sourceKey, maximum: maxSeconds, offline,
            integrationMethod: integrationMethod(options),
            checked: false, lower: 0, upper: maxSeconds, iteration: 0
          };
        const pause = () => finish(Math.min(maxSeconds, simulationStepSeconds), true, work);
        if (!work.checked) {
          if (!beginPlanningUnit(options)) return pause();
          const currentRequirement = actualScaleRequirement(nextScaleIndex, state);
          const finalRequirement = requirementForState(nextScaleIndex, finalProjection);
          if (!lt(state.power, currentRequirement) || !gte(finalProjection.power, finalRequirement)) {
            return finish(maxSeconds);
          }
          work.checked = true;
        }
        const boundaryPrecision = Math.max(epsilon, simulationStepSeconds * 0.25, Number.EPSILON * maxSeconds * 4);
        const bisections = offline
          ? Math.max(8, Math.ceil(Math.log2(Math.max(1, maxSeconds / boundaryPrecision))))
          : boundaryBisections;
        while (work.iteration < bisections) {
          if (!beginPlanningUnit(options)) return pause();
          const middle = (work.lower + work.upper) * 0.5;
          const projection = cloneStepState(state);
          const projectedResult = WIS.Core.Runtime.withState(projection, () =>
            WIS.Core.Effects.withIsolatedState(projection, () => {
              projectStepTimes(projection, middle * (integrationMethod(options) === "midpoint" ? 0.5 : 1));
              const power = activePowerSystem?.calculateAutomaticGains?.(projection, middle)
                ?? { joules: ZERO, power: ZERO };
              projection.joules = add(projection.joules, power.joules);
              projection.power = add(projection.power, power.power);
              if (integrationMethod(options) === "midpoint") projectStepTimes(projection, middle * 0.5);
              return {
                power: projection.power,
                requirement: actualScaleRequirement(nextScaleIndex, projection)
              };
            })
          );
          if (gte(projectedResult.power, projectedResult.requirement)) work.upper = middle;
          else work.lower = middle;
          work.iteration += 1;
        }
        return finish(work.upper);
      }

      function nextChallengeTimeBoundarySeconds(maxSeconds, state = getState(), clockRatio=1) {
        maxSeconds=Math.min(maxSeconds,WIS.Cultivation.Science.contractBoundary(state.cultivation.systems.science,clockRatio));
        const challenge = state.activeChallenge ? CHALLENGE_DEFINITIONS[state.activeChallenge] : null;
        const limit = Number(challenge?.deadlineSeconds || challenge?.timeToLimitSeconds) || 0;
        const current = Math.max(0, Number(clock.add(state.activeChallengeElapsedSeconds,state.meta.challenges.discardedElapsedSeconds||0)) || 0);
        if (!(limit > current) || clock.add(current,maxSeconds) <= limit) return maxSeconds;
        return clock.subtract(limit,current);
      }

      function automationMayChangeFormula(state) {
        const achievements = state.unlockedAchievements || {};
        return Boolean(
          (state.scaleUpgradeAutomationEnabled && achievements.scale6) ||
          ((state.scaleFitnessAutomationEnabled || state.scaleRockAutomationEnabled) && achievements.trueScale7) ||
          (state.immortalAbilityAutomationEnabled && achievements.infantSpirit) ||
          (state.immortalRealmAutomationEnabled && achievements.bodyIntegration)
        );
      }

      function automaticChangesAtPlan(stepPlan, seconds, activePowerSystem) {
        const liveState = getState();
        const projection = cloneStepState(stepPlan.projection);
        const cultivation = stepPlan.cultivation;
        projection.mana = cultivation.finalMana ?? add(projection.mana, cultivation.mana ?? ZERO);
        projection.immortalPower = cultivation.finalImmortalPower ??
          add(projection.immortalPower, cultivation.immortalPower ?? ZERO);
        const previousRates = { ...WIS.tmp.rates };
        return WIS.Core.Runtime.withProjection(() => WIS.Core.Runtime.withRandomSource(() => {
          throw new Error("Automatic purchase boundary prediction must not draw random numbers");
        }, () => {
          WIS.Core.Runtime.setState(projection);
          try {
            return WIS.Core.Effects.withIsolatedState(projection, () => {
              activePowerSystem?.afterStep?.(projection, seconds);
              recordCurrentAchievements();
              return runAchievementAutomations() > 0;
            });
          } finally {
            WIS.Core.Runtime.setState(liveState);
            WIS.Core.Effects.invalidate();
            Object.assign(WIS.tmp.rates, previousRates);
          }
        }));
      }

      function nextAutomationBoundarySeconds(maxSeconds, activePowerSystem, activeCultivationSystem, plan, options = {}) {
        const finish = (seconds, budgetExhausted = false, continuation = null) => ({ seconds, budgetExhausted, continuation });
        if (!automationMayChangeFormula(getState()) || !(maxSeconds > simulationStepSeconds)) return finish(maxSeconds);
        const resumable = options.continuation;
        const work = resumable?.kind === "automation-boundary-v1" &&
          resumable.sourceKey === options.sourceKey && resumable.maximum === maxSeconds &&
          resumable.integrationMethod === integrationMethod(options)
          ? resumable
          : {
            kind: "automation-boundary-v1", sourceKey: options.sourceKey,
            maximum: maxSeconds, integrationMethod: integrationMethod(options),
            checked: false, lower: 0, upper: maxSeconds
          };
        const pause = () => finish(Math.min(maxSeconds, simulationStepSeconds), true, work);
        if (!work.checked) {
          if (!beginPlanningUnit(options)) return pause();
          const finalPlan = plan?.preparedStepPlan?.elapsedSeconds === maxSeconds
            ? plan : calculateAutomaticStepPlan(maxSeconds, activePowerSystem, activeCultivationSystem, options);
          if (!automaticChangesAtPlan(finalPlan, maxSeconds, activePowerSystem)) return finish(maxSeconds);
          work.checked = true;
        }
        // Buying at an interval's end in both the full and the half trial can
        // hide the same missed multiplier interval. Locate its first reachable
        // time instead of relying only on equal final discrete signatures.
        while (work.upper - work.lower > Math.max(epsilon, simulationStepSeconds * 0.25)) {
          if (!beginPlanningUnit(options)) return pause();
          const middle = (work.lower + work.upper) * 0.5;
          const trial = calculateAutomaticStepPlan(middle, activePowerSystem, activeCultivationSystem, options);
          if (automaticChangesAtPlan(trial, middle, activePowerSystem)) work.upper = middle;
          else work.lower = middle;
        }
        return finish(work.upper);
      }

      function nextKnownSimulationBoundarySeconds(maxSeconds, options = {}) {
        if (options.offline && !WIS.Core.Runtime.isOfflineExecution()) {
          return WIS.Core.Runtime.withOfflineExecution(() =>
            nextKnownSimulationBoundarySeconds(maxSeconds, options));
        }
        const finish = (seconds, budgetExhausted = false, continuation = null, preparedStepPlan = null) => options.withMeta
          ? Object.freeze({
            seconds,
            budgetExhausted,
            reason: budgetExhausted ? "known-boundary-budget" : null,
            continuation,
            preparedStepPlan
          })
          : seconds;
        const state = getState();
        const activePowerSystem = WIS.Core.Registries.getActivePower(state);
        const activeCultivationSystem = WIS.Core.Registries.getSettlementCultivation(state);
        const sourceKey = options.sourceKey ?? JSON.stringify(WIS.Core.State.toSerializable(state),
          (key, value) => key === "lastUpdateAt" ? undefined : value);
        const resumable = options.continuation;
        const work = resumable?.kind === "known-boundary-v2" &&
          resumable.sourceKey === sourceKey && resumable.maximum === maxSeconds &&
          resumable.offline === (options.offline === true) &&
          resumable.integrationMethod === integrationMethod(options)
          ? resumable
          : {
            kind: "known-boundary-v2", sourceKey, maximum: maxSeconds,
            offline: options.offline === true,
            integrationMethod: integrationMethod(options),
            boundarySeconds: nextChallengeTimeBoundarySeconds(maxSeconds,state,options.clockRatio),
            stepPlan: null, scaleContinuation: null, scaleChecked: false, automationContinuation: null
          };
        const pause = () => finish(Math.min(work.boundarySeconds, simulationStepSeconds), true, work);
        if (!work.stepPlan) {
          if (!beginPlanningUnit(options)) return pause();
          work.stepPlan = calculateAutomaticStepPlan(
            work.boundarySeconds, activePowerSystem, activeCultivationSystem, options
          );
          if (work.stepPlan.cultivation.instantEvent) {
            return finish(Math.min(work.boundarySeconds, simulationStepSeconds));
          }
          const plannedCultivationSeconds = work.stepPlan.cultivation.processedSeconds === undefined
            ? work.boundarySeconds
            : Number(work.stepPlan.cultivation.processedSeconds);
          if (Number.isFinite(plannedCultivationSeconds) && plannedCultivationSeconds > 0) {
            work.boundarySeconds = Math.min(work.boundarySeconds, plannedCultivationSeconds);
          }
        }
        if (!work.scaleChecked) {
          const scaleBoundary = nextScaleBoundarySeconds(
            work.boundarySeconds,
            activePowerSystem,
            work.stepPlan.projection,
            options.offline === true,
            { ...options, sourceKey, continuation: work.scaleContinuation, withMeta: true }
          );
          work.scaleContinuation = scaleBoundary.continuation;
          if (scaleBoundary.budgetExhausted) return pause();
          work.boundarySeconds = Math.min(work.boundarySeconds, scaleBoundary.seconds);
          work.scaleChecked = true;
        }
        if (options.offline === true) {
          const automationBoundary = nextAutomationBoundarySeconds(
            work.boundarySeconds, activePowerSystem, activeCultivationSystem, work.stepPlan,
            { ...options, sourceKey, continuation: work.automationContinuation }
          );
          work.automationContinuation = automationBoundary.continuation;
          if (automationBoundary.budgetExhausted) return pause();
          work.boundarySeconds = Math.min(work.boundarySeconds, automationBoundary.seconds);
        }
        return finish(work.boundarySeconds, false, null,
          work.stepPlan.preparedStepPlan?.elapsedSeconds === work.boundarySeconds
            ? work.stepPlan.preparedStepPlan : null);
      }

      

      

      

      // A deliberately narrow certificate, not an endpoint-equality heuristic.
      // Base J before any formula-bearing progression has a constant source.
      // Coupled resources retain their local compatibility kernel until a
      // dependency-specific integrator can prove the same discrete feedback.
      function constantSourceInterval(state) {
        const zero=v=>v===false||v===0||v==='0'||WIS.Core.BigNum.isDecimal(v)&&eq(v,ZERO);
        const immortal=state.cultivation.systems.immortal;
        return state.powerSystem.active==='scale'&&!state.cultivation.active&&eq(state.power,ZERO)&&eq(state.highestPower,ZERO)&&lt(state.joules,1000)&&
          Object.values(state.powerSystem.systems.scale.upgrades).every(zero)&&
          Object.values(state.powerSystem.systems.scale.actions).every(zero)&&
          Object.values(immortal.abilities).every(zero)&&Object.values(immortal.persistent).every(zero)&&
          !immortal.xiuzhen?.entered&&!state.activeChallenge&&
          Object.values(state.challengeCompletions).every(zero)&&
          Object.keys(state.unlockedAchievements).every(k=>k==='trainingUp')&&
          Object.values(state.meta.treasures).every(v=>eq(v,ZERO))&&
          !Object.values(state.meta.treasureProgressPending).some(v=>v.length)&&
          !Object.keys(state.meta.infinity.upgrades).length&&!state.meta.bigNumbers.unlocked;
      }
      function findNextSimulationBoundary(state,maxDt,options={}) {
        const continuous=options.source==='offline'||constantSourceInterval(state);
        let seconds=continuous?maxDt:Math.min(maxDt,options.cadence||simulationStepSeconds);
        let reason=continuous?'none':'discrete-cadence';
        const limit=CHALLENGE_DEFINITIONS[state.activeChallenge]?.deadlineSeconds || CHALLENGE_DEFINITIONS[state.activeChallenge]?.timeToLimitSeconds;
        if(options.source==='online') {
          const challengeSeconds=nextChallengeTimeBoundarySeconds(seconds,state,options.clockRatio);
          if(challengeSeconds<seconds){seconds=challengeSeconds;reason='challenge';}
        } else {const ruleElapsed=clock.add(state.activeChallengeElapsedSeconds,state.meta.challenges.discardedElapsedSeconds||0);if(limit>ruleElapsed&&limit-ruleElapsed<seconds){seconds=limit-ruleElapsed;reason='challenge';}}
        const clockRatio=options.clockRatio||0;
        if(options.source!=="offline"&&continuous&&!state.unlockedAchievements.trainingUp&&clockRatio>0&&state.totalElapsedSeconds<600&&
          (600-state.totalElapsedSeconds)/clockRatio<seconds){seconds=(600-state.totalElapsedSeconds)/clockRatio;reason='achievement';}
        return {seconds,reason,event:reason==='none'?null:reason,continuous};
      }
      const onlinePrepared=new WeakMap();
      const onlineMetrics={segments:0,gameSeconds:0,compatibilitySubsteps:0,continuousSegments:0,domainClones:0,workMs:0,maxWorkMs:0};
      function onlineStateKey(state=getState()) {return JSON.stringify({core:state.core,powerSystem:state.powerSystem,cultivation:state.cultivation,meta:state.meta},function(key,value){if(key==='timeLedger'||key==='lastUpdateAt')return undefined;const original=this[key];if(original&&typeof original==='object'){const tag=Object.prototype.toString.call(original),boxed=tag==='[object String]'||tag==='[object Number]'||tag==='[object Boolean]'||tag==='[object BigInt]';if((boxed||typeof value!=='object'||typeof original.toJSON==='function'&&!Object.prototype.hasOwnProperty.call(original,'toJSON'))&&!WIS.Core.BigNum.isDecimal(original))return {...original};}return value;});}
      // These checks run for every stored field on every resume of the same step.
      const prototypeOf=Object.getPrototypeOf, sameValue=Object.is;
      const owns=Function.prototype.call.bind(Object.prototype.hasOwnProperty);
      const getterOf=typeof Object.prototype.__lookupGetter__==='function'
        ? Function.prototype.call.bind(Object.prototype.__lookupGetter__) : null;
      function quantityInputCheck(state) {
        return captureSettlementInput(state,null);
      }
      const snapshotKeys=Object.keys,snapshotArray=Array.isArray,finiteScalar=Number.isFinite;
      const snapshotExtensible=Object.isExtensible;
      function captureSettlementInput(state,initial) {
        // A private work owns these exact containers. Compare all stored data
        // directly; unfamiliar JS objects keep the defensive serializer.
        const B=WIS.Core.BigNum,skip=key=>key==='timeLedger'||key==='lastUpdateAt',unsupported={},visited=new WeakMap();
        const rows=[],decimals=[],extensible=[],empty=[],roots={};
        let copyFields=0;
        function capture(owner,key,copyItem){
          const value=owner[key];roots[key]=value;
          return captureValue(value,copyItem);
        }
        function captureValue(value,copyItem){
          if(value===null||typeof value==='string'||typeof value==='boolean'||typeof value==='number'&&finiteScalar(value))return value;
          if(!value||typeof value!=='object')throw unsupported;
          if(B.isDecimal(value)){
            decimals.push({value,prototype:prototypeOf(value),sign:value.sign,layer:value.layer,mag:value.mag});
            return copyItem?B.BN(value):value;
          }
          const array=snapshotArray(value);
          if(array?WIS.Core.Amount?.isCanonicalTail?.(value)||WIS.Meta.ClosedTreasures?.isRestoredInput?.(value):
             WIS.Core.FiniteProgress?.isCanonical(value)){
            // The parent records the reference. A non-extensible owner
            // cannot change its prototype, even while the slice is paused.
            if(snapshotExtensible(value))extensible.push({value,prototype:prototypeOf(value)});
            return value;
          }
          const prototype=prototypeOf(value);
          // A single colour per owner distinguishes an active ancestor
          // from a fully checked alias. Cycles still use the serializer.
          const seen=visited.get(value);
          if(seen){
            if(!seen.done)throw unsupported;
            return copyItem?copyItem(value):value;
          }
          if(!array&&prototype!==Object.prototype&&prototype!==null||typeof value.toJSON==='function')throw unsupported;
          // Compact the private key list in place. Time registration is
          // independent of this candidate; every other stored field counts.
          const keys=snapshotKeys(value),values=keys.length?new Array(keys.length):empty;
          // Sparse arrays, special species and non-index fields keep
          // Array.map semantics through the regular domain copier.
          let copy=copyItem?(array?prototype===Array.prototype&&keys.length===value.length&&
            value.constructor===Array&&value.map===Array.prototype.map?new Array(value.length):null:{}):null;
          const row={value,prototype,array,length:array?value.length:null,keys,values,done:false};
          visited.set(value,row);
          rows.push(row);
          let kept=0;
          // Estimate the size of a detached branch during the existing
          // validation walk. Sparse arrays still cost their entire length.
          copyFields+=array?Math.max(value.length,keys.length):keys.length;
          for(let i=0;i<keys.length;i++){
            const child=keys[i];
            if(copy&&array&&child!==String(i))copy=null;
            if(skip(child)){
              if(copy)copy[child]=copyItem(value[child]);
              continue;
            }
            // Object.keys just supplied own enumerable names. On ordinary
            // data, avoid allocating a descriptor for every leaf. Never invoke
            // a getter here. Setter-only slots read undefined and take the
            // same defensive serializer as every other unsupported value.
            let item;
            if(getterOf){
              if(getterOf(value,child))throw unsupported;
              item=value[child];
              if(item===undefined)throw unsupported;
            }else{
              const descriptor=Object.getOwnPropertyDescriptor(value,child);
              if(!descriptor||!('value' in descriptor))throw unsupported;
              item=descriptor.value;
            }
            if(i!==kept)keys[kept]=child;
            values[kept++]=item;
            // Walk children from the same read. Each container's parent
            // already retains its exact identity for the next resume.
            const scalar=item===null||typeof item==='string'||typeof item==='boolean'||typeof item==='number'&&finiteScalar(item);
            const entry=scalar?item:captureValue(item,copy?copyItem:null);
            if(copy){
              if(child==='__proto__')Object.defineProperty(copy,child,{value:entry,writable:true,enumerable:true,configurable:true});
              else copy[child]=entry;
            }
          }
          if(kept<keys.length)keys.length=values.length=kept;
          row.done=true;
          return copy||(copyItem?copyItem(value):value);
        }
        try{
          if(initial)initial.candidate=WIS.Core.State.cloneSettlementInput(state,capture);
          else for(const key of ['core','powerSystem','cultivation','meta'])capture(state,key);
        }catch(error){if(error!==unsupported)throw error;const key=onlineStateKey(state);return ()=>onlineStateKey(state)===key;}
        // For the standard, empty enumerable prototype chains, every
        // enumerated key is own. Recheck on each resume, including after
        // an inherited key was added or an Array prototype changed.
        function noEnumerableKeys(proto){for(const key in proto)return false;return true;}
        const check=()=>{
          const objectProto=Object.prototype,arrayProto=Array.prototype;
          const plain=noEnumerableKeys(objectProto),arrays=plain&&noEnumerableKeys(arrayProto);
          if(state.core!==roots.core||state.powerSystem!==roots.powerSystem||state.cultivation!==roots.cultivation||state.meta!==roots.meta)return false;
          for(const row of decimals){
            const value=row.value;
            if(prototypeOf(value)!==row.prototype||!sameValue(value.sign,row.sign)||!sameValue(value.layer,row.layer)||!sameValue(value.mag,row.mag))return false;
          }
          for(const row of extensible)if(prototypeOf(row.value)!==row.prototype)return false;
          for(const row of rows){
            const value=row.value;
            if(prototypeOf(value)!==row.prototype)return false;
            if(row.array&&value.length!==row.length||typeof value.toJSON==='function')return false;
            const direct=row.prototype===null||row.prototype===objectProto&&plain||row.prototype===arrayProto&&arrays;
            let index=0;
            for(const key in value){
              if(!direct&&!owns(value,key))continue;
              if(key!==row.keys[index]){
                if(skip(key))continue;
                return false;
              }
              if(!sameValue(value[key],row.values[index]))return false;
              index++;
            }
            if(index!==row.keys.length)return false;
          }return true;
        };
        check.copyFields=copyFields;
        return check;
      }
      function transferError(message){return Object.assign(Error(message),{code:'online-candidate-invalid'});}
      function transferInput(domain,seconds,timeSegment,tick,rates,transient){
        return {snapshot:{domain,powerTransient:transient[0],cultivationTransient:transient[1]},tick,rates,seconds,timeSegment};
      }
      function transferTree(value,active=new WeakSet()){
        const B=WIS.Core.BigNum,A=WIS.Core.Amount;
        if(value===null||typeof value==='string'||typeof value==='boolean')return;
        if(typeof value==='number'){if(!Number.isFinite(value))throw transferError('nonfinite candidate number');return;}
        if(B.isDecimal(value)){if(!value.isFinite()||value.isNan()||![-1,0,1].includes(value.sign)||!Number.isSafeInteger(value.layer)||value.layer<0)throw transferError('invalid candidate Decimal');return;}
        if(A?.isAmount(value)){A.serialize(value);return;}
        if(!value||typeof value!=='object'||active.has(value))throw transferError('non-data candidate value');
        const proto=Object.getPrototypeOf(value);if(!Array.isArray(value)&&proto!==Object.prototype&&proto!==null)throw transferError('candidate prototype');
        active.add(value);for(const key of Reflect.ownKeys(value)){
          if(typeof key!=='string')throw transferError('candidate symbol');
          const d=Object.getOwnPropertyDescriptor(value,key);if(!d||!('value' in d))throw transferError('candidate accessor');
          transferTree(d.value,active);
        }active.delete(value);
      }
      function validateCandidatePacket(packet,seconds,ownDecimals=false){
        const S=WIS.Core.State,B=WIS.Core.BigNum;
        const keys=['kind','input','seconds','candidate','result','rates','candidateTick','transient','workMs'];
        if(packet?.towerBindings!==undefined)keys.push('towerBindings');
        if(!packet||typeof packet!=='object'||Array.isArray(packet)||Object.keys(packet).sort().join('|')!==keys.sort().join('|'))throw transferError('candidate packet fields');
        transferTree(packet);
        if(packet.kind!=='online-candidate-v1'||packet.seconds!==seconds||typeof packet.input!=='string'||!Number.isFinite(packet.workMs)||packet.workMs<0||!Number.isSafeInteger(packet.candidateTick)||packet.candidateTick<0)throw transferError('candidate packet identity');
        if(!packet.candidate||Object.keys(packet.candidate).sort().join('|')!=='core|cultivation|meta|powerSystem')throw transferError('candidate domain roots');
        S.validateContainerShapes(packet.candidate);S.validateRankSchema(packet.candidate,WIS.Core.Config.saveVersion,true);
        WIS.Core.Save.verifyBindings({data:packet.candidate,towerBindings:packet.towerBindings},true);
        const candidate=S.cloneForSimulation(packet.candidate);
        if(ownDecimals){
          // Simulation clones normally share Decimal values. A transfer receiver
          // must also own their mutable components before retaining the token.
          const visited=new WeakSet();
          const detach=value=>{
            if(!value||typeof value!=='object'||visited.has(value)||WIS.Core.FiniteProgress?.isCanonical(value)||WIS.Core.Amount?.isCanonicalTail?.(value))return;
            visited.add(value);
            for(const key of Object.keys(value)){
              const child=value[key];
              if(B.isDecimal(child))value[key]=B.Decimal.fromComponents_noNormalize(child.sign,child.layer,child.mag);
              else detach(child);
            }
          };detach(candidate);
        }
        for(const [key,base] of Object.entries(S.defaults)){
          const value=candidate[key];if(value===undefined)throw transferError('missing candidate state field: '+key);
          if(typeof base==='boolean'&&typeof value!=='boolean'||(typeof base==='number'||B.isDecimal(base))&&!B.parseFinite(value))throw transferError('invalid candidate state field: '+key);
        }
        for(const key of ['totalElapsedSeconds','reincarnationElapsedSeconds','currentScaleElapsedSeconds','lastUpdateAt'])if(typeof candidate[key]!=='number'||!Number.isFinite(candidate[key])||candidate[key]<0)throw transferError('candidate clock field: '+key);
        if(!clock.validElapsedCarry(candidate.core.runtime))throw transferError('candidate elapsed carry');
        const random=candidate.core.runtime.randomState;if(!Number.isInteger(random)||random<0||random>4294967295)throw transferError('candidate RNG');
        const r=packet.result;
        if(!r||typeof r!=='object'||!Number.isFinite(r.processedSeconds)||r.processedSeconds<=0||r.processedSeconds>seconds+epsilon||!Number.isFinite(r.remainingSeconds)||r.remainingSeconds<0||Math.abs(r.remainingSeconds-Math.max(0,seconds-r.processedSeconds))>epsilon||r.clockCommitted!==true||!Number.isSafeInteger(r.operations)||r.operations<0||!Number.isSafeInteger(r.compatibilitySubsteps)||r.compatibilitySubsteps<0||!Number.isFinite(r.logicalTickRemaining)||r.logicalTickRemaining<0||r.logicalTickRemaining>simulationStepSeconds+epsilon)throw transferError('candidate processed range');
        if(r.continuousSegments!==undefined&&(!Number.isSafeInteger(r.continuousSegments)||r.continuousSegments<0)||r.queueRemainingClockSeconds!==undefined&&(!Number.isFinite(r.queueRemainingClockSeconds)||r.queueRemainingClockSeconds<0))throw transferError('candidate result counters');
        if(!B.parseFinite(r.gainedPearls)||B.lt(r.gainedPearls,0)||!r.resourceGains||fixedKeys().some(key=>!Object.prototype.hasOwnProperty.call(r.resourceGains,key)||!B.parseFinite(r.resourceGains[key])))throw transferError('candidate gains');
        if(r.challengeWins!==undefined&&(!Array.isArray(r.challengeWins)||r.challengeWins.length>4||
          r.challengeWins.some(win=>typeof win?.key!=='string'||typeof win.repeat!=='boolean')))
          throw transferError('candidate challenge notices');
        if(!packet.rates||typeof packet.rates!=='object'||Array.isArray(packet.rates)||!Array.isArray(packet.transient)||packet.transient.length!==2)throw transferError('candidate presentation');
        for(const value of Object.values(packet.rates))if(!B.parseFinite(value))throw transferError('candidate rate');
        const expectedTransient=[WIS.Core.Registries.getActivePower(candidate)?.snapshotTreasureTransient?.(),WIS.Core.Registries.getSettlementCultivation(candidate)?.snapshotTreasureTransient?.()];
        for(let i=0;i<2;i++){
          const row=packet.transient[i],expected=expectedTransient[i];
          if(expected==null){if(row!==null)throw transferError('unexpected candidate transient');continue;}
          if(!row||typeof row!=='object'||Array.isArray(row)||Object.keys(row).sort().join('|')!==Object.keys(expected).sort().join('|')||Object.values(row).some(value=>typeof value!=='number'||!Number.isFinite(value)||value<0))throw transferError('candidate transient');
        }
        return candidate;
      }
      const pricing=WIS.Core.Config.fixedSettlement,inner=pricing.legacySampleSeconds;
      const legacySampling=(s,segment)=>(pricing.version===5||segment.legacyPricing===true||s.core.runtime.legacyPricing===true)&&segment.source==='online'&&!segment.historicalOnline&&inner<simulationStepSeconds&&
        WIS.Core.Registries.isCultivationActive(s,'immortal');
      const liveSampling=(s,segment)=>segment.source==='online'&&!segment.historicalOnline&&
        clock.liveIncome(s.core.runtime,segment);
      const sampleRemaining=cadence=>clock.remaining(inner,clock.subtract(simulationStepSeconds,cadence),inner,epsilon);
      function createOnlineCandidateReceiver(seconds,timeSegment={}){
        const S=WIS.Core.State,P=WIS.Simulation.WorkerProtocol;
        if(!Number.isFinite(seconds)||seconds<=0||timeSegment.source!=='online'||timeSegment.atomicCadence!==true||timeSegment.martialIntervals||timeSegment.martialCheckpoint)throw transferError('online candidate request');
        const original=getState(),roots=['core','powerSystem','cultivation','meta'].map(k=>original[k]);
        const inputCurrent=WIS.Core.Amount?.enabled()?quantityInputCheck(original):(()=>{const key=onlineStateKey(original);return ()=>onlineStateKey(original)===key;})();
        const current=()=>getState()===original&&inputCurrent()&&roots.every((root,i)=>root===[original.core,original.powerSystem,original.cultivation,original.meta][i]);
        const transient=[WIS.Core.Registries.getActivePower(original)?.snapshotTreasureTransient?.(),WIS.Core.Registries.getSettlementCultivation(original)?.snapshotTreasureTransient?.()];
        const input=P.encode(transferInput(S.cloneForSimulation(original),seconds,timeSegment,WIS.tmp.tick,{...WIS.tmp.rates},transient));
        let request;
        const queueSpeed=timeSegment.queueClockSeconds>0&&timeSegment.queueSpeed>0?timeSegment.queueSpeed:0;
        const clockRatio=queueSpeed?1/queueSpeed:(timeSegment.clockRatio||0);
        if(!Number.isFinite(clockRatio)||clockRatio<0)throw transferError('candidate clock ratio');
        const startedAt=original.totalElapsedSeconds;
        // Derive the allowed number of private samples from our reservation,
        // never from an untrusted worker counter. A credit can split one sample.
        const legacy=legacySampling(original,timeSegment),live=liveSampling(original,timeSegment);
        const phase=timeSegment.logicalTickRemaining>epsilon?timeSegment.logicalTickRemaining:
          original.core.runtime.onlineCadenceRemaining||simulationStepSeconds;
        const creditEnd=timeSegment.compensationEligible&&clockRatio>0&&WIS.Simulation.Compensation.eligibleAtEnqueue(original)
          ?clock.divide(WIS.Simulation.Compensation.get(original).balance,clockRatio):Infinity;
        function expectedSamples(dt){
          if(!legacy&&!live)return pricing.version>=6&&dt>phase+epsilon?-1:1;
          if(dt>phase+epsilon)return -1;
          let count=1,split=creditEnd<dt-epsilon;
          const interval=live?pricing.discreteCadenceSeconds:inner;
          for(let edge=live?clock.incomeRemaining(phase,original.core.runtime,timeSegment):sampleRemaining(phase);edge<dt-epsilon;edge=clock.add(edge,interval)){
            if(Math.abs(edge-creditEnd)<=epsilon)split=false;
            count++;
          }
          return count+Number(split);
        }
        let closed=false,accepted=false,token=null;
        return Object.freeze({encodedRequest:input,get request(){return request||(request=P.decode(input));},valid:()=>!closed&&!accepted&&current(),close(){closed=true;if(token)onlinePrepared.delete(token);},accept(packet){
          if(closed||accepted)throw transferError('candidate receiver consumed');
          if(!current()){closed=true;throw Object.assign(Error('online candidate input changed'),{code:'rank-work-stale'});}
          // The private Worker channel authenticates the request/build. These are
          // framing/type/range checks, not a second proof of the Worker's math.
          if(packet?.input!==input)throw transferError('candidate input mismatch');
          // Validation clones the candidate once. Copy only the small mutable metadata;
          // encoding/decoding the entire returned domain again blocks the UI.
          const candidate=validateCandidatePacket(packet,seconds,true);
          const copy=P.decode(P.encode({result:packet.result,rates:packet.rates,transient:packet.transient}));
          WIS.Simulation.FixedSources.validateWindow(candidate.core.runtime);
          const r=copy.result,expectedElapsed=startedAt+r.processedSeconds*clockRatio;
          // This bridge admits exactly one formal atomic unit. Never let packet
          // counters enlarge the clock tolerance; local multi-unit work is unchanged.
          if(legacy&&r.continuousSegments||r.compatibilitySubsteps+(r.continuousSegments||0)!==expectedSamples(r.processedSeconds))throw transferError('candidate atomic unit count');
          const clockTolerance=epsilon+Number.EPSILON*Math.max(1,Math.abs(startedAt),Math.abs(expectedElapsed))*3;
          if(Math.abs(candidate.totalElapsedSeconds-expectedElapsed)>clockTolerance||candidate.core.runtime.onlineCadenceRemaining!==(r.logicalTickRemaining||simulationStepSeconds))throw transferError('candidate clock mismatch');
          if(!current()){closed=true;throw Object.assign(Error('online candidate input changed'),{code:'rank-work-stale'});}
          accepted=true;token=Object.freeze({kind:'online-segment-v1',seconds});
          onlinePrepared.set(token,{candidate,roots,result:copy.result,rates:copy.rates,candidateTick:packet.candidateTick,transient:copy.transient,workMs:packet.workMs,offlineSource:false,current:()=>!closed&&current()});return token;
        }});
      }
      function exportOnlineCandidate(token){
        const value=onlinePrepared.get(token),P=WIS.Simulation.WorkerProtocol;
        if(!value||value.offlineSource||!value.transferInput||!value.current())throw transferError('candidate token cannot export');
        const payload={kind:'online-candidate-v1',input:P.encode(value.transferInput()),seconds:token.seconds,candidate:value.candidate,result:value.result,rates:value.rates,candidateTick:value.candidateTick,transient:value.transient,workMs:value.workMs};
        const bindings=WIS.Core.Save.towerBindings(payload.candidate,true);
        if(Object.keys(bindings).length)payload.towerBindings=bindings;
        const packet=P.decode(P.encode(payload));validateCandidatePacket(packet,token.seconds);onlinePrepared.delete(token);return packet;
      }

      // Installation replaces roots in place. A load or slot change replaces
      // the live domain. Drop the old scope even if that domain later returns.
      let proofOwners=new WeakMap();
      const proofOwner=state=>context.onlineProofOwner?.(state)??state;
      let rateHistories=new WeakMap();
      function beginRateBatch(state,policy){
        if(!WIS.Core.Amount?.enabled())return null;
        const owner=proofOwner(state);
        let history=rateHistories.get(owner);
        if(!history){
          history=WIS.Simulation.ProductionWindow.createRateHistory();
          rateHistories=new WeakMap();
          rateHistories.set(owner,history);
        }
        return history?.begin(policy);
      }
      // Each offline simulation owns its bounded literal and formula caches.
      // Never hold a projection open across a yield or a slot change.
      let offlineProofs=new WeakMap();
      function offlineWork(state,seconds,options){
        const work=WIS.Simulation.FixedSegment.createWork(state,seconds,options);
        if(options.historicalOnline||!WIS.Core.Amount?.enabled())return work;
        let scope=offlineProofs.get(state);
        if(!scope){
          scope={formulas:WIS.Core.AmountFormulas.createOfflineProofScope(),
            projections:WIS.Core.Amount.createProjectionScope({offline:true})};
          offlineProofs=new WeakMap();
          offlineProofs.set(state,scope);
        }
        return {...work,advance(deadline){
          return scope.projections.run(()=>scope.formulas.run(()=>work.advance(deadline)));
        }};
      }
      function onlineProofScope(state){
        if(!WIS.Core.Amount?.enabled())return null;
        const owner=proofOwner(state);
        let scope=proofOwners.get(owner);
        if(!scope){
          scope={formulas:WIS.Core.AmountFormulas.createOnlineProofScope(),
            pricing:WIS.Meta.ClosedTreasures.createOnlinePricingScope(),
            projections:WIS.Core.Amount.createProjectionScope(),
            production:WIS.Simulation.ProductionWindow.createHistory(),
            income:WIS.Cultivation.MartialAmount.createIncomeScope()};
          proofOwners=new WeakMap();
          proofOwners.set(owner,scope);
        }
        return scope;
      }
      // Preview and settlement share only bounded proofs keyed by complete
      // immutable operands. Each task owns its state, budget and continuations.
      // No rates, eligibility, payments or history flow from the UI to a commit.
      function createBalancePreview({times,boosted},isCurrent=()=>true){
        const R=WIS.Core.Runtime,Budget=WIS.Core.RankBudget.Budget;
        const original=getState(),scope=onlineProofScope(original);
        const input=WIS.Core.State.cloneForSimulation(original);
        const current=()=>isCurrent()&&getState()===original;
        const work=WIS.Simulation.FixedSources.createBalanceWork(input,
          {times,boosted,displayWindow:true},{isCurrent:current,isolated:true});
        const session=Budget.createSession({isCurrent:current});
        return Object.freeze({
          advance(options){
            const run=()=>work.advance(options);
            return R.withMathPolicy(R.MathPolicy.ONLINE_EXACT,()=>R.withProjection(()=>
              Budget.withSession(session,()=>scope?scope.projections.run(()=>scope.formulas.run(run)):run())));
          },
          result:work.result,
          cancel(){try{work.cancel();}finally{session.close();}}
        });
      }
      function createOnlineWork(seconds, timeSegment={}) {
        const R=WIS.Core.Runtime,S=WIS.Core.State,E=WIS.Core.Effects,F=WIS.Simulation.FixedSegment,C=WIS.Simulation.Compensation;
        // The five-second infinite challenge shares discrete ordering across sources;
        // true offline retains its numeric policy, source and clock accounting.
        if(timeSegment.source==='offline'||timeSegment.martialIntervals||timeSegment.martialCheckpoint)return WIS.Simulation.LegacySettlementCheckpoints.retired();
        const offlineSource=false;
        const original=getState(), roots=['core','powerSystem','cultivation','meta'].map(k=>original[k]),inputKey=WIS.Core.Amount?.enabled()?null:onlineStateKey(original);
        const initial={};
        const inputCurrent=WIS.Core.Amount?.enabled()?captureSettlementInput(original,initial):()=>onlineStateKey(original)===inputKey;
        const current=()=>getState()===original&&inputCurrent();
        let candidate=initial.candidate||S.cloneForSimulation(original), closed=false, workMs=0, remaining=seconds, progress=0;
        const Budget=WIS.Core.RankBudget?.Budget,budgetSession=WIS.Core.Config.saveVersion>=74&&Budget?Budget.createSession({isCurrent:()=>!closed}):null;
        const proofs=budgetSession?onlineProofScope(original):null;
        // Offline recovery can also label a short bridge "online". Only
        // the live scheduler marks an atomic or grouped reservation.
        const livePrices=proofs&&timeSegment.queueClockSeconds===undefined&&
          (timeSegment.atomicCadence===true||timeSegment.atomicCadence===false&&timeSegment.sampleScaleRates===true)&&
          liveSampling(original,timeSegment)?proofs.pricing:null;
        const rateBatch=beginRateBatch(original,R.MathPolicy.ONLINE_EXACT);
        // Combine numerical preparation across the reservation, never the
        // snapshots or tasks. Each cadence still captures and posts separately.
        const schema=WIS.Core.Config.saveVersion;
        const numericScope=proofs?WIS.Core.CertifiedRankMath.createNumericScope({
          isCurrent:()=>!closed&&R.getState()===candidate&&R.isProjection()&&
            R.getMathPolicy()===R.MathPolicy.ONLINE_EXACT&&WIS.Core.Config.saveVersion===schema
        }):null;
        const withBudget=fn=>budgetSession?Budget.withSession(budgetSession,fn):fn();
        // Recovery bridges share the same clock cursor as Loop's online part.
        // Keep its per-step subtraction order across commits/save-resume; a
        // rounded bridge budget must never become a new source-sampling tail.
        const queueSpeed=!offlineSource&&timeSegment.queueClockSeconds>0&&timeSegment.queueSpeed>0?timeSegment.queueSpeed:0;
        let queueClockRemaining=queueSpeed?timeSegment.queueClockSeconds:0;
        const cadenceEnd=queueSpeed&&timeSegment.cadenceEnd===true;
        onlineMetrics.domainClones++;
        let cadence=timeSegment.logicalTickRemaining>epsilon?timeSegment.logicalTickRemaining:
          candidate.core.runtime.onlineCadenceRemaining>epsilon?candidate.core.runtime.onlineCadenceRemaining:simulationStepSeconds;
        if(!Number.isFinite(cadence)||cadence>simulationStepSeconds+epsilon)throw Error('在线自动化时钟无效，输入保留');
        const result={processedSeconds:0,resourceGains:Object.fromEntries(fixedKeys().map(k=>[k,ZERO])),operations:0,gainedPearls:ZERO,clockCommitted:true,compatibilitySubsteps:0};
        const natural={},amounts=WIS.Core.Amount;
        function onNaturalCredit(field,value){
          if(amounts?.enabled())natural[field]=amounts.add(natural[field]||0,value);
        }
        let rates={...WIS.tmp.rates},candidateTick=WIS.tmp.tick;
        const transients=()=>[WIS.Core.Registries.getActivePower(candidate)?.snapshotTreasureTransient?.(),WIS.Core.Registries.getSettlementCultivation(candidate)?.snapshotTreasureTransient?.()];
        // Only completed, retained work moves the watchdog. Phase labels alone
        // are diagnostic, including when a private proof has to resume.
        let phase='start',lastCompleted='start',maxSliceMs=0;
        const costs={preparationMs:0,quoteMs:0,creditMs:0};
        let costStage=null;
        const onCostStage=name=>{costStage=name;};
        const onPhase=name=>{phase=name;};
        let replayingImprints=false;
        const completed=name=>{
          lastCompleted=phase=name;progress++;
          if(!replayingImprints&&typeof name==='string'&&name.startsWith('treasure:')&&
             WIS.Meta.ClosedTreasures?.isRestoredQueue?.(original.meta.treasureProgressPending?.[name.slice(9)]))
            replayingImprints=true;
        };
        const diagnostics=()=>{
          const key=phase.startsWith('treasure:')?phase.slice(9):null;
          const tailLength=key?candidate.meta?.treasureBatch?.[key]?.fundingTail?.length:undefined;
          return {phase,lastCompleted,progress,maxSliceMs:Math.ceil(maxSliceMs),tailLength};
        };
        let transient=transients(),sliceDeadline=Infinity,activePreparation=null,activeCommit=null;
        const inputTick=candidateTick,inputRates={...rates},inputTransient=transient,inputSegment={...timeSegment};
        const exportInput=()=>transferInput(original,seconds,inputSegment,inputTick,inputRates,inputTransient);
        function restoreTransient(values){WIS.Core.Registries.getActivePower(candidate)?.restoreTreasureTransient?.(values[0]);WIS.Core.Registries.getSettlementCultivation(candidate)?.restoreTreasureTransient?.(values[1]);}



        
        // The legacy flag selects backlog time accounting only. Each cadence prices its own snapshot.
        const batchedTime=timeSegment.sampleScaleRates===true && timeSegment.atomicCadence===false &&
          WIS.Core.Amount?.enabled() && seconds>simulationStepSeconds+epsilon;
        const production=WIS.Core.Amount?.enabled() ? WIS.Simulation.ProductionWindow.create(proofs?.production) : null;
        function prepareCadence(dt,defer,boundary,covered){
          return C.withFactor(covered?2:1,()=>F.prepareWork(candidate,dt,{
            resumeRates:pricing.version>=6&&!candidate.core.runtime.legacyPricing&&!timeSegment.legacyPricing,
            onPhase,onPreparedProgress:completed,borrowSources:true,production,rateBatch,numericScope,incomeScope:proofs?.income,onlineIncome:timeSegment.source==="online",
            liveMartialBounds:!!livePrices&&timeSegment.atomicCadence===true&&!defer,
            deferAutomation:defer,runAchievementAutomations:defer?undefined:runAchievementAutomations,
            automationPeriod:liveSampling(candidate,timeSegment)?pricing.discreteCadenceSeconds:simulationStepSeconds,
            automationOpportunities:boundary.continuous?Math.max(1,Math.ceil(dt/simulationStepSeconds-1e-9)):1,
            offline:false,clockRatio:timeSegment.clockRatio
          }));
        }
        function* run(){
          while((queueSpeed&&!cadenceEnd?clock.multiply(queueClockRemaining,queueSpeed):remaining)>epsilon){
            if(queueSpeed&&!(cadence>epsilon))cadence=simulationStepSeconds;
            
            // Internal bridge roundoff cannot shorten its final cadence. The
            // real queue end, challenge and compensation boundaries still cap dt.
            const horizon=queueSpeed?Math.min(clock.multiply(queueClockRemaining,queueSpeed),
              cadenceEnd?(timeSegment.strictQueueEnd?remaining:Math.max(remaining,cadence)):Infinity):remaining;
            const covered=timeSegment.compensationEligible&&timeSegment.clockRatio>0&&C.eligibleAtEnqueue(candidate);
            const compensationLimit=covered?clock.divide(C.get(candidate).balance,timeSegment.clockRatio):Infinity;
            // Match advanceProfiledStep: compensation caps the requested span
            // before the shared formal Step challenge-boundary calculation.
            const onlineHorizon=offlineSource?horizon:Math.min(horizon,compensationLimit);
            // Subdivide only live exact income. Anchor samples to the saved outer
            // phase so a credit cutoff or save in mid-sample cannot shift the grid.
            const live=liveSampling(candidate,timeSegment),sample=legacySampling(candidate,timeSegment);
            const incomeLeft=live?clock.incomeRemaining(cadence,candidate.core.runtime,timeSegment):
              sample?sampleRemaining(cadence):cadence;
            const windowSeconds=live||sample?Math.min(onlineHorizon,incomeLeft):onlineHorizon;
            const boundary=findNextSimulationBoundary(candidate,windowSeconds,{cadence,clockRatio:timeSegment.clockRatio,
              source:offlineSource?undefined:'online'});
            let dt=boundary.seconds;
            if(covered)dt=Math.min(dt,compensationLimit);
            // Loop assigns the source-tail opportunity before Step's challenge
            // cutoff. Compensation can still defer it, even when its cutoff is
            // later than the challenge deadline within this same cadence.
            const deferSeconds=offlineSource?dt:Math.min(cadence,windowSeconds);
            const defer=live?dt+epsilon<incomeLeft:!boundary.continuous&&deferSeconds+epsilon<cadence;
            
            const amounts=Object.fromEntries(fixedKeys().map(k=>[k,WIS.Simulation.ResourceGroups.read(candidate,k)]));
            costStage='preparationMs';
            const preparation=prepareCadence(dt,defer,boundary,covered);activePreparation=preparation;
            while(!C.withFactor(covered?2:1,()=>preparation.advance(sliceDeadline)).done)yield;
            const unit=preparation.result();F.checkUnit(unit);activePreparation=null;completed('prepared');yield;costStage=null;
            // Automation reads the frozen start plus the spendable balance
            // after credits. In a short live multi-path step it is cheaper
            // to fork one private writer than proxy every reward and imprint.
            // Keep the original start (including its captured callbacks).
            const retainStart=unit.groups.some(group=>group.candidates.length);
            const fork=retainStart&&live&&timeSegment.atomicCadence===true&&result.processedSeconds===0&&
              !candidate.activeChallenge&&candidate.cultivation.additional?.length&&inputCurrent.copyFields<=8192&&
              (candidate.core.runtime.timeLedger?.pendingContinuousTime?.length??0)<=64;
            if((unit.deferredMartial||unit.deferredChangSheng)&&!retainStart)unit.snapshot=S.cloneForSimulation(candidate);
            const draft=retainStart&&!fork?S.createDraft(candidate):null;
            if(fork){
              candidate=S.cloneSettlementInput(candidate);
              onlineMetrics.domainClones++;
            }else if(draft)candidate=draft.state;
            R.setState(candidate);
            const powerPeak={};
            const advanceMain=advancesMainClock(candidate,dt,timeSegment.clockRatio);
            const iterator=F.commitParts(candidate,unit,{projection:true,numericScope,powerPeak,onNaturalCredit,onCostStage,onCommitProgress:completed,rewardDeadline:()=>sliceDeadline,...(WIS.Core.Amount?.enabled()?{privateResources:callback=>WIS.Core.Resources.withPrivateCandidate(candidate,callback)}:{})});activeCommit=iterator;let part;
            do {part=C.withFactor(covered?2:1,()=>iterator.next());if(!part.done)yield;}while(!part.done);
            activeCommit=null;completed('committed');const value=part.value;
            if(unit.income?.issues.length){
              // Keep only one bounded diagnostic per resource for this candidate.
              if(result.incomeIssues==null)result.incomeIssues={};
              for(const issue of unit.income.issues)result.incomeIssues[issue.key]=issue;
            }
            if(advanceMain){
              projectStepTimes(candidate,dt);
              WIS.Core.Registries.getActivePower(candidate)?.afterStep?.(candidate,dt,powerPeak);
            }
            if(!unit.mysticFrozen){
              updateLifetimeStatistics();recordCurrentAchievements();WIS.Meta.BigNumbers?.syncUnlock(candidate);checkActiveChallengeCompletion();
            }
            // Carry wins on the private result across draft and Worker boundaries.
            // Only installing this result can make a notification visible.
            const wins=WIS.Meta.Challenges.takeWins(candidate);
            if(wins){
              if(result.challengeWins==null)result.challengeWins=[];
              result.challengeWins.push(...wins);
            }
            if(covered)C.consume(candidate,clock.multiply(dt,timeSegment.clockRatio));
            // Match the old ordering: the play-time achievement is checked after
            // the end-unit effects, before preparing the next source snapshot.
            candidate.core.runtime.lastSettlement={seconds:dt,gains:value.resourceGains,
              mainChanged:Object.fromEntries(fixedKeys().map(k=>[k,!eq(amounts[k],WIS.Simulation.ResourceGroups.read(candidate,k))])),at:candidate.totalElapsedSeconds};
            const elapsedClock=queueSpeed?clock.divide(dt,queueSpeed):clock.multiply(dt,timeSegment.clockRatio||0);
            if(!live&&sample&&(!queueSpeed||timeSegment.strictQueueEnd)){
              const elapsed=clock.add(result.processedSeconds,dt);
              clock.addElapsed(candidate,queueSpeed?clock.divide(elapsed,queueSpeed):clock.multiply(elapsed,timeSegment.clockRatio||0),original);
            }else clock.addElapsed(candidate,elapsedClock,candidate,live);
            if(queueSpeed)queueClockRemaining=Math.max(0,clock.subtract(queueClockRemaining,elapsedClock));
            if(!unit.mysticFrozen&&!candidate.unlockedAchievements?.trainingUp&&candidate.totalElapsedSeconds>=600)recordCurrentAchievements();
            if(draft)candidate=draft.finish();R.setState(candidate);E.invalidate();
            remaining=Math.max(0,clock.subtract(remaining,dt));
            // The fixed segment (including martial automation) just consumed
            // this same dt. Carry its exact complement across owners and saves.
            cadence=clock.remaining(cadence,dt,simulationStepSeconds,epsilon);
            candidate.core.runtime.onlineCadenceRemaining=cadence;
            const rt=candidate.core.runtime;
            if(cadence===simulationStepSeconds){
              delete rt.legacyPricing;delete rt.halfSecondPricing;
            }else if(timeSegment.halfSecondPricing&&!rt.legacyPricing)rt.halfSecondPricing=true;
            delete rt.incomeWindow;
            if(!unit.mysticFrozen&&unit.options.resumeRates&&WIS.Core.Amount?.enabled()&&cadence<simulationStepSeconds&&(!live||dt+epsilon<incomeLeft)&&
               !result.incomeIssues&&!boundary.continuous&&boundary.reason!=='challenge'&&
               (!covered||C.eligibleAtEnqueue(candidate))){
              const factor=covered?2:1;
              const next=WIS.Core.CertifiedRankMath.createWork(()=>
                C.withFactor(factor,()=>WIS.Simulation.FixedSources.rememberRates(candidate,unit.sources,factor,cadence,dt)),{numericScope});
              try{
                while(!next.advance({deadline:sliceDeadline,minimumOperations:1,maximumOperations:65536}).done)yield;
                const carry=next.result();if(carry)rt.incomeWindow=carry;
              }finally{next.cancel();}
            }
            
            
            result.processedSeconds=clock.add(result.processedSeconds,dt);result.operations+=value.operations;
            result.gainedPearls=add(result.gainedPearls,value.gainedPearls);
            for(const k of fixedKeys())result.resourceGains[k]=add(result.resourceGains[k],value.resourceGains[k]);
            if(value.flow)result.flow=WIS.Simulation.RateReceipts.merge(result.flow,value.flow);
            if(value.resourceGains.token!=null)result.resourceGains.token=add(result.resourceGains.token??ZERO,value.resourceGains.token);
            if(boundary.continuous)result.continuousSegments=(result.continuousSegments||0)+1;else result.compatibilitySubsteps++;
            yield;
            if(timeSegment.atomicCadence===true&&(!sample&&!live||cadence===simulationStepSeconds||boundary.reason==='challenge'))break;
          }
          for(const [field,value] of Object.entries(natural))result.resourceGains[field]=amounts.project(value);
          const shortPayment=result.processedSeconds+epsilon<WIS.Core.Config.fixedSettlement.discreteCadenceSeconds;
          if(shortPayment||result.flow?.spent)
            WIS.Simulation.RateReceipts.reconcileNet(result,original,candidate,shortPayment);
          // Automatic promotion changes the unit itself. The preceding
          // coefficient income cannot be priced in the new order.
          if(original.meta.highMultiverse?.order!==candidate.meta.highMultiverse?.order)
            result.changedRateUnits=['highMultiverseCoefficient'];
          if(original.cultivation.systems.science?.trial?.k!==candidate.cultivation.systems.science?.trial?.k){
            if(result.changedRateUnits==null)result.changedRateUnits=[];
            result.changedRateUnits.push('trialH');
          }
          if(timeSegment.atomicCadence!==true&&!batchedTime)result.processedSeconds=seconds;
          result.remainingSeconds=Math.max(0,clock.subtract(seconds,result.processedSeconds));
          if(queueSpeed)result.queueRemainingClockSeconds=queueClockRemaining;
          result.logicalTickRemaining=cadence===simulationStepSeconds?0:cadence;
          
          return result;
        }
        const iterator=run();
        const closeWork=()=>{closed=true;activePreparation?.cancel();activePreparation=null;try{activeCommit?.return();}finally{activeCommit=null;try{iterator.return();}finally{numericScope?.close();budgetSession?.close();}}};
        return {localSlices:true,replayingImprints:()=>replayingImprints,stageCosts:()=>({...costs}),checksInputOnAdvance:WIS.Core.Amount?.enabled()===true,advance(deadline){
          if(closed)throw Error('在线结算段已失效');
          if(!current()){closeWork();throw Object.assign(Error('online candidate input changed'),{code:'rank-work-stale'});}
          sliceDeadline=deadline;let next;
          
          const before=getState(),liveRates={...WIS.tmp.rates},tick=WIS.tmp.tick,liveTransient=transients();
          const proofBefore=WIS.Core.CertifiedRankMath.progressVersion(),began=monotonicNow();
          let lastBoundary=began,longestPart=0,entryRates;
          // Install the private arithmetic owner once per synchronous slice.
          // Each sub-operation still gets a fresh effect snapshot.
          const runPriced=livePrices&&liveSampling(candidate,timeSegment)?()=>livePrices.run(advanceParts,()=>candidate):advanceParts;
          // The projection scope selects its safe scalar range on entry.
          // Install this job's owner first, and unwind both on every yield.
          const runSlice=()=>withBudget(proofs?()=>proofs.projections.run(()=>proofs.formulas.run(runPriced)):advanceParts);
          function advanceParts(){
            do {
              const stage=costStage;
              next=E.withIsolatedState(candidate,()=>iterator.next(),!!proofs);
              const end=monotonicNow();
              // Charge only synchronous work. Host waits between slices and
              // checkpoint ACKs have independent clocks.
              const category=costStage||stage;
              if(category)costs[category]+=Math.max(0,end-lastBoundary);
              longestPart=Math.max(longestPart,end-lastBoundary);
              lastBoundary=end;
              if(next.done||end>=deadline)return;
              // Sub-operations keep their own effect snapshot. Reset their visible
              // rates exactly as on a host yield, without reinstalling live owners.
              E.invalidate();
              Object.assign(WIS.tmp.rates,entryRates);
            }while(true);
          }
          function candidateRandom(){
            let value=(candidate.core.runtime.randomState>>>0)||0x6d2b79f5;
            value^=value<<13;value^=value>>>17;value^=value<<5;
            candidate.core.runtime.randomState=value>>>0;
            return (value>>>0)/4294967296;
          }
          try{
            R.setState(candidate);entryRates={...WIS.tmp.rates};restoreTransient(transient);WIS.tmp.tick=candidateTick;
            R.withMathPolicy(R.MathPolicy.ONLINE_EXACT,()=>R.withProjection(()=>R.withOfflineExecution(()=>R.withRandomSource(candidateRandom,runSlice))));
            transient=transients();candidateTick=WIS.tmp.tick;rates={...WIS.tmp.rates};
          }catch(error){closeWork();throw error;}
          finally{
            restoreTransient(liveTransient);R.setState(before);WIS.tmp.tick=tick;
            E.invalidate();Object.assign(WIS.tmp.rates,liveRates);
          }
          progress+=WIS.Core.CertifiedRankMath.progressVersion()-proofBefore;
          const end=monotonicNow(),cost=end-began;
          maxSliceMs=Math.max(maxSliceMs,cost);workMs+=cost;onlineMetrics.workMs+=cost;
          onlineMetrics.maxWorkMs=Math.max(onlineMetrics.maxWorkMs,longestPart,end-lastBoundary);
          if(next.done){
            closed=true;numericScope?.close();budgetSession?.close();const token=Object.freeze({kind:'online-segment-v1',seconds});
            onlinePrepared.set(token,{candidate,roots,result,rates,candidateTick,transient,workMs,offlineSource,current,rateBatch,transferInput:exportInput});
            return {done:true,token};
          }
          return {done:false};
        },diagnostics,elapsedWorkMs:()=>workMs,progress:()=>progress,valid:()=>!closed&&current(),close:closeWork};
      }
      const fixedKeys=()=>WIS.Simulation.ResourceGroups.keys;
      
      // Registration replaces the immutable keys array. Only field names
      // survive a segment, never rates, candidate data or live watermarks.
      let rateKeys,rateFields;
      function publishInstalledRates(result){
        const keys=fixedKeys();
        if(keys!==rateKeys){rateFields=keys.map(k=>k+'PerSecond');rateKeys=keys;}
        const rates=WIS.tmp.rates,gains=result.resourceGains,seconds=result.processedSeconds;
        for(let i=0;i<keys.length;i++)rates[rateFields[i]]=div(gains?.[keys[i]]??ZERO,seconds);
      }
      function rejectUnpayablePrefix(token, order) {
        const value = onlinePrepared.get(token);
        if (!value || !value.current() || value.result.incomeIssues ||
            value.result.processedSeconds !== token.seconds) return false;
        const rules = order.group==='mystic' ? WIS.Cultivation.Mystic :
          order.group==='adventurer' ? WIS.Cultivation.Adventurer :
          order.group==='science' ? WIS.Cultivation.Science :
          order.group==='martial' ? WIS.Cultivation.Martial :
          order.group==='immortal' ? WIS.Cultivation.ImmortalLogic : WIS.Power.ScaleLogic;
        const allowed = rules.canPurchaseAt(value.candidate, order.method, order.args);
        if (allowed !== false) return false;
        onlinePrepared.delete(token);
        return true;
      }
      function installOnlineSegment(token) {
        const value=onlinePrepared.get(token),state=getState();
        if(value?.current&&!value.current())throw Object.assign(Error('online candidate input changed'),{code:'rank-work-stale'});
        const roots=value?.roots;
        if(!roots||roots[0]!==state.core||roots[1]!==state.powerSystem||roots[2]!==state.cultivation||roots[3]!==state.meta)throw Error('在线段起始状态已改变');
        WIS.Core.Amount?.checkDomain(value.candidate);
        WIS.Cultivation?.ScienceTier?.checkCandidate(value.candidate,state);
        onlinePrepared.delete(token);
        // New time registration belongs to the live queue, never to the candidate.
        value.candidate.core.runtime.timeLedger=state.core.runtime.timeLedger;
        value.candidate.core.runtime.lastUpdateAt=state.core.runtime.lastUpdateAt;
        Object.assign(state,{core:value.candidate.core,powerSystem:value.candidate.powerSystem,cultivation:value.candidate.cultivation,meta:value.candidate.meta});
        WIS.tmp.tick=value.candidateTick;Object.assign(WIS.tmp.rates,value.rates);
        WIS.Core.Registries.getActivePower(state)?.restoreTreasureTransient?.(value.transient[0]);
        WIS.Core.Registries.getSettlementCultivation(state)?.restoreTreasureTransient?.(value.transient[1]);
        if(value.offlineSource)WIS.Simulation.FixedSegment.confirm({seconds:value.result.processedSeconds,options:{offline:true}},value.result,value.workMs);
        else {
          WIS.Simulation.FixedSegment.confirmOnlineSegment(value.result.processedSeconds,value.result,value.workMs);
          onlineMetrics.segments++;onlineMetrics.gameSeconds+=value.result.processedSeconds;
          onlineMetrics.continuousSegments+=value.result.continuousSegments||0;
          onlineMetrics.compatibilitySubsteps+=value.result.compatibilitySubsteps;
        }
        if(value.result.operations)markCostGroupsDirty();markAchievementsDirty();
        // End-unit invalidation clears transient source rates. Publish only the
        // gains in this installed candidate, after all hooks, as the direct
        // exact path already does. An unfinished work keeps the old display.
        if(WIS.Core.Amount?.enabled()&&value.result.processedSeconds>0)
          publishInstalledRates(value.result);
        if(value.result.challengeWins)for(const {key,repeat} of value.result.challengeWins)
          WIS.Meta.Challenges.noteWin(state.meta.challenges,key,repeat);
        if(value.result.processedSeconds>0)value.rateBatch?.publish();
        return value.result;
      }

      function advanceGameStep(elapsedSeconds, silentTreasureRolls, options = {}) {
        const profiler=WIS.Simulation.Profiler,scope=options.foreground||options.timeSegment?.source==='online'?'online':'offline';
        const R=WIS.Core.Runtime,source=options.timeSegment?.source;
        // A task source takes precedence over the legacy offline option. No
        // source/option means exact, even when called by an Offline runner.
        const historicalFrozen=source==='online'&&options.timeSegment.historicalOnline===true&&options.preparedFixedSegment?.kind==='fixed-segment-v1';
        const policy=historicalFrozen||source==='offline'||source==null&&options.offline===true ? R.MathPolicy.OFFLINE_APPROX : R.MathPolicy.ONLINE_EXACT;
        const run=()=>R.withMathPolicy(policy,()=>profiler.withScope(scope,()=>profiler.measure('totalStep',()=>advanceProfiledStep(elapsedSeconds,silentTreasureRolls,options))));
        return run();
      }
      function advanceProfiledStep(elapsedSeconds, silentTreasureRolls, options = {}) {
        if (options.preparedOnlineSegment) return installOnlineSegment(options.preparedOnlineSegment);
        if (options.preparedFixedSegment?.kind==='online-segment-v1') return installOnlineSegment(options.preparedFixedSegment);
        if (options.preparedFixedSegment) options={...options,
          fixedCandidate:WIS.Simulation.FixedSegment.takePrepared(options.preparedFixedSegment,getState())};
        const C = WIS.Simulation.Compensation, segment = options.timeSegment;
        const clockRatio = segment?.source === 'online' && segment.compensationEligible === true
          ? Number(segment.clockRatio) : 0;
        if (!Number.isFinite(clockRatio) || clockRatio < 0) throw Error('在线补偿时间比例无效');
        const covered = clockRatio > 0 && C.eligibleAtEnqueue(getState());
        const seconds = covered ? Math.min(elapsedSeconds, clock.divide(C.get(getState()).balance,clockRatio)) : elapsedSeconds;
        const run = () => advanceAtomicStep(seconds, silentTreasureRolls, {
          ...options, compensationClockRatio: covered ? clockRatio : 0,
          // An exhausted credit can split income within one online tick, but
          // must not create an additional automatic purchase opportunity.
          deferAutomation: options.deferAutomation || covered && seconds + epsilon < Math.min(elapsedSeconds,simulationStepSeconds)
        });
        return C.withFactor(covered ? 2 : 1, () =>
          options.offline && !WIS.Core.Runtime.isOfflineExecution()
            ? WIS.Core.Runtime.withOfflineExecution(run) : run());
      }

      function advanceAtomicStep(elapsedSeconds, silentTreasureRolls, options) {
        const original = getState();
        if(WIS.Meta.TreasureProgress.Recovery.needed(original))
          return {processedSeconds:0,eventCommitted:false,treasureRecoveryRequired:true};
        const roots = ["core", "powerSystem", "cultivation", "meta"];
        const previous = Object.fromEntries(roots.map(key => [key, original[key]]));
        const rates = { ...WIS.tmp.rates }, previousTick = WIS.tmp.tick;
        const amounts = Object.fromEntries(fixedKeys().map(key => [key, WIS.Simulation.ResourceGroups.read(original,key)]));
        const power = WIS.Core.Registries.getActivePower(original);
        const cultivation = WIS.Core.Registries.getSettlementCultivation(original);
        const transient = [power?.snapshotTreasureTransient?.(), cultivation?.snapshotTreasureTransient?.()];
        const savedDeferred = deferredSaveRequested;
        const fixedConfirmed = WIS.Simulation.FixedSegment.confirmed();
        // All calculations, ledger checks, treasure rolls and event/automation
        // effects execute on disposable branches. No persistence before success.
        const S = WIS.Core.State;
        let draft = options.foreground ? S.createDraft(original) : null;
        // Nested currency commits can replace a whole root with a plain object
        // that still shares unchanged branches with the live state. Keep the
        // draft's root setters installed until all end-of-step writes finish.
        let descriptors=null;
        function mountForeground(){
          if(!descriptors)descriptors=Object.fromEntries(roots.map(key=>[key,Object.getOwnPropertyDescriptor(original,key)]));
          Object.defineProperties(original,Object.fromEntries(roots.map(key=>[key,Object.getOwnPropertyDescriptor(draft.state,key)])));
        }
        function detachForeground(){
          if(descriptors){Object.defineProperties(original,descriptors);descriptors=null;}
        }
        if(draft)mountForeground();
        else if(!options.fixedCandidate)Object.assign(original,S.toSerializable(original));
        if (draft) options = { ...options, foregroundSource: () => draft.finish(), beginForegroundCommit(unit) {
          // Finish the planning draft before any income is committed. Automation
          // keeps this immutable start domain, while writes use a fresh COW draft.
          const snapshot = draft.finish();
          for (const key of ["sources", "plan", "cultivation", "bigNumbers"])
            unit[key] = draft.finishValue(unit[key]);
          unit.snapshot = snapshot;
          draft = S.createDraft(snapshot);
          mountForeground();
        } };
        transactionDepth++;
        try {
          const result = WIS.Core.Runtime.atomic(() => {
            const result = advanceFixedStep(elapsedSeconds, silentTreasureRolls, options);
            if (result.processedSeconds > 0 && options.compensationClockRatio > 0) {
              result.compensationClockSeconds = WIS.Simulation.Compensation.consume(
                getState(), clock.multiply(result.processedSeconds,options.compensationClockRatio));
            }
            if (!(result.processedSeconds > 0) && !result.eventCommitted) {
              detachForeground();
              Object.assign(original, previous);
            } else if (!options.projection && !WIS.Core.Runtime.isProjection()) {
              getState().core.runtime.lastSettlement = {
                seconds: result.processedSeconds, gains: result.resourceGains || {},
                mainChanged: Object.fromEntries(Object.entries(amounts).map(([key, value]) => [key, !eq(value, WIS.Simulation.ResourceGroups.read(getState(),key))])),
                at: getState().totalElapsedSeconds
              };
            }
            if (draft && (result.processedSeconds > 0 || result.eventCommitted)) {
              // A hook can replace a root (for example a challenge reset).
              Object.assign(draft.state, Object.fromEntries(roots.map(key => [key, original[key]])));
              const wins=WIS.Meta.Challenges.takeWins(original);
              const finished=draft.finish();
              WIS.Core.Amount?.checkDomain(finished);
              WIS.Cultivation?.ScienceTier?.checkCandidate(finished,previous);
              if(wins)for(const {key,repeat} of wins)WIS.Meta.Challenges.noteWin(finished.meta.challenges,key,repeat);
              detachForeground();
              Object.assign(original,finished);
              // Materialization copies enumerable fields. Reattach the old
              // Xiuzhen accessors only to a newly committed resources map.
              const rows=original.cultivation?.systems?.immortal?.xiuzhen?.resources;
              if(rows&&rows!==previous.cultivation?.systems?.immortal?.xiuzhen?.resources)
                WIS.Meta.UniverseCoefficients.bindLegacyView(original);
            }
            return result;
          });
          // Publish AFTER end-unit hooks and atomic notifications can invalidate
          // effects. These are the gains actually committed, including compensation.
          if (result.processedSeconds > 0 && !options.projection && !WIS.Core.Runtime.isProjection()) {
            for (const key of fixedKeys())
              WIS.tmp.rates[key + "PerSecond"] = div(result.resourceGains?.[key] ?? ZERO, result.processedSeconds);
            options.fixedCandidate?.unit.options.rateBatch?.publish();
          }
          return result;
        } catch (error) {
          detachForeground();
          WIS.Simulation.FixedSegment.restoreConfirmed(fixedConfirmed);
          Object.assign(original, previous);
          if (getState() !== original) WIS.Core.Runtime.setState(original);
          for (const key of Object.keys(WIS.tmp.rates)) delete WIS.tmp.rates[key];
          Object.assign(WIS.tmp.rates, rates);
          power?.restoreTreasureTransient?.(transient[0]);
          cultivation?.restoreTreasureTransient?.(transient[1]);
          WIS.tmp.tick = previousTick;
          deferredSaveRequested = savedDeferred;
          throw error;
        } finally {
          detachForeground();
          transactionDepth--;
          const committedRates = { ...WIS.tmp.rates };
          WIS.Core.Effects.invalidate();
          Object.assign(WIS.tmp.rates, committedRates);
        }
      }

      function advanceFixedStep(elapsedSeconds, silentTreasureRolls, options) {
        const state = getState(), requested = Math.max(0, Number(elapsedSeconds) || 0);
        const isOffline = options.timeSegment?.source === "offline";
        const historicalFrozen=options.timeSegment?.historicalOnline===true&&options.fixedCandidate?.unit.options.historicalOnline===true;
        const frozenOffline=(isOffline||historicalFrozen)&&options.fixedCandidate?.unit.options.frozenOffline===true;
        // Rule 2 freezes income for the whole absence. Clocks and challenge
        // outcomes are observed after that private income has been prepared.
        const seconds = frozenOffline ? options.fixedCandidate.unit.seconds : nextChallengeTimeBoundarySeconds(Math.min(requested,
          isOffline ? (options.fixedCandidate?.unit.seconds ?? options.macroSeconds ?? CONFIG.fixedSettlement.offlineSeconds) : simulationStepSeconds),state,options.timeSegment?.clockRatio);
        if (!(seconds > 0)) return { processedSeconds: 0, remainingSeconds: requested };
        const unit = options.fixedCandidate ? null : WIS.Simulation.FixedSegment.prepare(state, seconds, {
          deferAutomation:options.deferAutomation,
          runAchievementAutomations: options.deferAutomation ? undefined : runAchievementAutomations,
          skipTreasureRolls: options.skipTreasureRolls,
          borrowSources: options.foreground === true,
          dynamicResources: false,
          compiledResources: options.compiledResources,
          foregroundSource: options.foregroundSource,
          offline: isOffline,clockRatio:options.timeSegment?.clockRatio
        });
        if(options.fixedCandidate && options.fixedCandidate.unit.seconds!==seconds) throw Error("固定段时间边界已改变");
        if (unit) options.beginForegroundCommit?.(unit);
        // True offline prepared work already publishes before end events.
        // Online keeps the observation private until its existing afterStep.
        const initialCadence=state.core.runtime.onlineCadenceRemaining||simulationStepSeconds;
        const powerPeak=isOffline ? undefined : {};
        const advanceMain=!options.fixedCandidate?.unit.options.beforeEndEvents&&advancesMainClock(state,seconds,options.timeSegment?.clockRatio);
        const result = options.fixedCandidate
          ? WIS.Simulation.FixedSegment.installPrepared(state,options.fixedCandidate)
          : WIS.Simulation.FixedSegment.commit(state, unit, {...options,powerPeak});
        if(historicalFrozen){
          // A two-second exact prefix can end in a partial beat. Freezing
          // the rest of the row must not reset the original outer phase.
          delete state.core.runtime.incomeWindow;
          state.core.runtime.onlineCadenceRemaining=clock.remaining(initialCadence,seconds,simulationStepSeconds,epsilon);
          if(state.core.runtime.onlineCadenceRemaining===simulationStepSeconds)delete state.core.runtime.halfSecondPricing;
        }
        if((options.fixedCandidate?.unit||unit)?.mysticFrozen)
          return {...result,processedSeconds:seconds,remainingSeconds:Math.max(0,requested-seconds),requiresReplan:seconds+epsilon<requested,formulaChanged:false};
        if(advanceMain)projectStepTimes(state, seconds);
        // All new effects start in the next unit. No ordinary scale bisection,
        // no re-query after income, loot or any of the end-unit purchases.
        if(advanceMain)WIS.Core.Registries.getActivePower(state)?.afterStep?.(state, seconds,powerPeak);
        updateLifetimeStatistics();
        if (recordCurrentAchievements() && !options.projection) markAchievementsDirty();
        WIS.Meta.BigNumbers?.syncUnlock(state);
        if (result.operations && !options.projection) markCostGroupsDirty();
        checkActiveChallengeCompletion(frozenOffline ? {offlineIncome:options.fixedCandidate.unit} : undefined);
        return { ...result, processedSeconds: seconds, remainingSeconds: Math.max(0, requested-seconds),
          requiresReplan: seconds + epsilon < requested, formulaChanged: result.operations > 0 };
      }

      

      function advanceGame(elapsedSeconds, { offline = false, clockSeconds = elapsedSeconds } = {}) {
        const state = getState();
        const safeElapsed = Math.max(0, Number(elapsedSeconds) || 0);
        if (safeElapsed <= 0) return { gainedPearls: 0, processedSeconds: 0, remainingSeconds: 0, remainingClockSeconds: 0 };
        const safeClockSeconds = Math.max(0, Number(clockSeconds) || 0);
        const previousScaleIndex = state.highestScaleIndex;
        let gainedPearls = 0;
        let processedSeconds = 0;
        let remaining = safeElapsed;
        const maxSteps = offline ? CONFIG.offlineMaxSteps : 5000;
        for (let step = 0; step < maxSteps && remaining > epsilon; step += 1) {
          const stepSeconds = Math.min(simulationStepSeconds, remaining);
          const result = advanceGameStep(stepSeconds, offline, { offline, timeSegment:{...(offline&&state.cultivation.systems.mystic?{source:'offline'}:{}),clockRatio:safeClockSeconds/safeElapsed} });
          gainedPearls = compatibleRewardCount(add(gainedPearls, result.gainedPearls));
          processedSeconds += result.processedSeconds;
          remaining = Math.max(0, remaining - result.processedSeconds);
          if (result.remainingSeconds > 0) break;
        }
        const processedClockSeconds = safeElapsed > 0
          ? safeClockSeconds * Math.min(1, processedSeconds / safeElapsed)
          : 0;
        clock.addElapsed(state,processedClockSeconds);
        if (!offline && state.highestScaleIndex > previousScaleIndex) {
          showScaleNotice(SCALE_THRESHOLDS
            .slice(previousScaleIndex + 1, state.highestScaleIndex + 1)
            .map((scale) => scale.name));
        }
        return {
          gainedPearls,
          processedSeconds,
          remainingSeconds: Math.max(0, safeElapsed - processedSeconds),
          remainingClockSeconds: Math.max(0, safeClockSeconds - processedClockSeconds)
        };
      }

      return Object.freeze({
        invalidateDeferredQi, hasDeferredQi:()=>false,
        createBalancePreview, prepareOnlineWork:createOnlineWork, onlineProofStats:()=>proofOwners.get(proofOwner(getState()))?.formulas.stats()??null,
        onlineIncomeStats:()=>proofOwners.get(proofOwner(getState()))?.income.stats()??null, createOnlineCandidateReceiver, exportOnlineCandidate, rejectUnpayablePrefix, onlineStateKey, findNextSimulationBoundary, onlineMetrics:()=>({...onlineMetrics}),
        restoreOnlineMetrics(point){if(point)for(const k of ['segments','gameSeconds','compatibilitySubsteps','continuousSegments'])onlineMetrics[k]=point[k];},
        planOfflineMacro(){return WIS.Simulation.LegacySettlementCheckpoints.retired();},
        prepareFixedWork(seconds, options={}) {
          if(options.frozenOffline===true)return offlineWork(getState(),seconds,{
            rateBatch:beginRateBatch(getState(),WIS.Core.Runtime.MathPolicy.OFFLINE_APPROX),
            offline:true,frozenOffline:true,...(options.historicalOnline===true?{historicalOnline:true}:{}),clockRatio:options.clockRatio,
            beforeEndEvents(candidate,dt,unit) {
              projectStepTimes(candidate,dt);
              if(CHALLENGE_DEFINITIONS[candidate.activeChallenge]?.deadlineSeconds)
                checkActiveChallengeCompletion({offlineIncome:unit});
              WIS.Core.Registries.getActivePower(candidate)?.afterStep?.(candidate,dt);
              updateLifetimeStatistics();
              recordCurrentAchievements();
            }
          });
          return WIS.Simulation.LegacySettlementCheckpoints.retired();
        },
        requestSave, beginTransaction, endTransaction,
        projectStepTimes, calculateAutomaticStepPlan,
        nextKnownSimulationBoundarySeconds, advanceGameStep, advanceGame
      });
    }
  });
}(window.WIS));
