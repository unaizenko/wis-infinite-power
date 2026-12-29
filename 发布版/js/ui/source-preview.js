(function defineSourcePreview(WIS) {
  "use strict";
  const B = WIS.Core.BigNum, R = WIS.Core.Runtime, E = WIS.Core.Effects;
  const S = WIS.Power.ScaleLogic, I = WIS.Cultivation.ImmortalLogic;
  const labels = { joules: "J", power: "战力", mana: "法力", immortalPower: WIS.Simulation.Compensation.incomeNames.immortalPower, xianForce: WIS.Cultivation.Xiuzhen.labels.xianForce, yuanForce: WIS.Cultivation.Xiuzhen.labels.yuanForce, nieForce: WIS.Cultivation.Xiuzhen.labels.nieForce, universeCoefficient: "单体宇宙系数N", multiverseCoefficient: "多元宇宙系数N²" };
  const unlocks = {
    focus: "focusPurchased", ghostBrain: "ghostBrainPurchased", killingIntent: "killingIntentPurchased",
    elementalization: "elementalizationPurchased", ultimateIntent: "ultimateIntentPurchased",
    magicTreasure: "magicTreasureUnlocked", brahmaDemonArt: "brahmaDemonArtUnlocked",
    spiritDomain: "spiritDomainUnlocked", daoPower: "daoPowerUnlocked", circulation: "circulationUnlocked",
    automaticExploration: "roamSpiritWorldUnlocked"
  };
  const names = {
    baseJ: "基础 J", fitness: "健身", achievement: "成就", killingIntent: "杀气", elementalization: "元素化",
    training: "锻炼", focus: "集中", rock: "打岩", ghostBrain: "鬼脑", ultimateIntent: "极意",
    breathing: "吐纳", circulation: "周天", refineTheVoid: "炼化虚空", exploration: "探寻（合计）",
    explorationNormal: "普通探寻", explorationFuBao: "符宝探寻", automaticExploration: "纵横灵界",
    immortalPower: WIS.Simulation.Compensation.incomeNames.immortalPower, xianForce: WIS.Cultivation.Xiuzhen.labels.xianForce, yuanForce: WIS.Cultivation.Xiuzhen.labels.yuanForce, nieForce: WIS.Cultivation.Xiuzhen.labels.nieForce, universeCoefficient: "单体宇宙系数N", multiverseCoefficient: "多元宇宙系数N²"
  };
  const primary = Object.keys(names);
  const quantityModel=()=>WIS.Core.Amount?.enabled()?WIS.Core.Amount:null;
  const display=value=>WIS.Core.Amount?.isAmount(value)?WIS.Core.Amount.project(value):B.BN(value);
  const stock=(resource,state)=>quantityModel()?WIS.Simulation.ResourceGroups.readExact(state,resource):state[resource];
  const penalty = (resource, gain, state) => WIS.Core.Penalties.applyGoogolPenalty(resource, stock(resource,state), quantityModel()?quantityModel().from(gain):gain, state);
  // Read the actual machine operands also during an isolated replay, where
  // the main J and power ledger intentionally refers to a different state.
  function generatorInputs(s,x,index) {
    const {steps,reality}=WIS.Cultivation.Science.generators(s,x,null,null,false,true);
    const v=steps[index],rows=[];
    const add=(label,...parts)=>rows.push({label,parts:parts.map(p=>typeof p==="string"?p:display(p))});
    if(!v){add("挑战限制","当前不产出");return rows;}
    const factor=(label,n,op="×")=>{if(!B.eq(n,1))add(label,op,n);};
    const plain=B.mul(B.mul(v.level,v.limit),v.base);
    const args=[B.BN(v.level)];
    if(!B.eq(v.limit,1))args.push(" × ",B.BN(v.limit));
    add("生成器基础",...args," × ",v.base," = ",plain);
    factor("基因科技",v.genes);
    factor("专项强化",v.dedicated);
    if(v.exp)add("基因表达","×",v.expression,"^",v.exp);
    if(v.more)add("额外表达","×",v.expression,"^",v.more);
    if(!B.eq(v.raw,plain))add("指数前",v.raw);
    if(!B.eq(v.exponent,1))add("生成器指数",v.raw," ^ ",v.exponent," = ",v.powered);
    factor("共同与宝物加成",v.boost);
    factor(index?"基因锁与科技":"发动机与供能",v.device);
    if(v.transfer)add("协同补足","+",v.transfer);
    factor("现实加成",reality);
    return rows;
  }
  // A resource link asks for the whole shared ledger. Capture each producer
  // in the same quote so a small source survives next to a much larger one.
  function coefficientQuote(state,key){
    const {UniverseCoefficients:U,HighMultiverse:H,Achievements:A}=WIS.Meta;
    const high=key===H.key,box=key==="infiniteBoxCoefficient";
    const index=high?2:box?3:U.keys.indexOf(key);
    const p={key,index},inputs=[],process=[];
    const final=high?H.rate(state,false,null,p):U.rates(state,null,null,false,p)[key];
    const label=high?H.symbol(H.get(state).order):box?"N^N":index===1?"N²":"N";
    const names={
      immortal:"仙道 · "+["空门之力","踏天","第五步","第十步"][index],
      martial:"武道 · "+["五境合一","一道之祖","路尽","祭道之上"][index],
      science:"科幻 · 模拟宇宙",adventurer:"职业者 · 登神",mystic:"神秘学 · 世界书"
    };
    const contributing=id=>p[id]!=null&&B.gt(p[id],0);
    const sources=Object.keys(names).filter(contributing);
    const X=WIS.Cultivation.Xiuzhen;
    if(contributing("immortal")){
      if(index!==1)inputs.push({label:"仙道 · 持有涅力",parts:[display(X.amount(state,"nieForce"))]});
      if(index===1||box)inputs.push({label:"仙道 · 持有 N",parts:[display(U.amount(state,"universeCoefficient"))]});
      if(index===1)inputs.push({label:"踏天 · 双重对数压缩前",parts:["√(N ÷ 1k) = ",display(X.multiverseRate(state))]});
      if(index===0){
        const ability=X.universeGainMultiplier(state);
        if(!B.eq(ability,1))inputs.push({label:"仙道 · 能力倍率",parts:["×",display(ability)]});
      }
      if(index<=1){
        const decay=X.universeStockMultiplier(state,key);
        if(!B.eq(decay,1))inputs.push({label:"仙道 · 库存衰减",parts:["×",display(decay)]});
      }
    }
    for(const system of sources)
      inputs.push({label:names[system],parts:[display(p[system])," "+label+"/秒"]});
    const step=(label,op,value)=>{
      if(value!=null&&!B.eq(value,1))process.push({label,op,value:display(value)});
    };
    const note=label=>process.push({op:"note",label});
    const subtotal=sources.length>1;
    if(!sources.length){
      if(high&&!H.active(state))note("当前保留阶位，需恢复体系的高阶多元资格才会产出。");
      else if(index===0&&X.thirdStepActive(state)&&!X.has(state,"emptyGate"))note("在修真道习得「空门之力」后，可从涅力生成 N。");
      else if(index===1&&X.fourthStepActive(state)&&B.eq(U.amount(state,"universeCoefficient"),0))note("踏天已解锁。当前 N 为 0，积累 N 后才能从踏天获得 N²。");
      else note("当前没有体系在产出 "+label+"。");
    }else{
      if(high)note("各体系先按当前阶位弱化高阶产量，再结算对应的能力加成与库存衰减。");
      if(contributing("martial"))note("武道来源取决于气、体、心和神魂的有效库存。");
      step("体系能力倍率","multiply",p.multiplier);
      step("库存衰减","divide",p.decay);
      const feedback=box?B.ONE:A.infiniteBoxExponent(state),penalty=WIS.Core.Penalties.cultivationGainExponent(state);
      if(high||p.merge){
        step("无限盒子指数","shiftedPower",feedback);
        step("兼修收益指数","shiftedPower",penalty);
      }else if(!B.eq(feedback,1)||penalty!==1){
        if(!B.eq(feedback,1))inputs.push({label:"各项已含无限盒子指数",parts:["^",display(feedback)]});
        if(penalty!==1)inputs.push({label:"各项已含兼修收益指数",parts:["^",display(penalty)]});
      }
    }
    return {inputs,process,raw:p.raw??final,final,label,subtotal};
  }
  // actionFinals may reuse only exact action results computed synchronously by
  // this caller for currentState. It is ignored for an unlock candidate.
  function query(ids, currentState = R.getState(), { assumeUnlocked = false, includeProcess = false, includeInputs = false, combined = "", actionFinals = null } = {}) {
    if (currentState === R.state) currentState = R.getState();
    const needsUnlock = assumeUnlocked && (ids || []).some(id =>
      (unlocks[id] && !currentState[unlocks[id]]) ||
      (["xianForce", "yuanForce"].includes(id) && !WIS.Cultivation.Xiuzhen.get(currentState).abilities[id]));
    const state = needsUnlock ? WIS.Core.State.cloneForSimulation(currentState) : currentState;
    if (needsUnlock) for (const id of ids) {
      if (unlocks[id]) state[unlocks[id]] = true;
      if (["xianForce", "yuanForce"].includes(id)) {
        const domain = state.cultivation.systems.immortal;
        (domain.xiuzhen || (domain.xiuzhen = WIS.Cultivation.Xiuzhen.fresh())).abilities[id] = true;
      }
    }
    return R.withProjection(() => R.withEvaluationState(state, () => {
      let external, exploration;
      const externalSources = () => external || (external = [
        ...WIS.Core.Sources.collect("joules", state),
        ...WIS.Core.Sources.collect("power", state, { fitnessJBonus: S.fitnessJBonus() })
      ]);
      const explorationSources = () => {
        if (exploration) return exploration;
        const cost = I.explorationPowerCost(), enabled = I.explorationEnabled() && B.gte(cost, "1e6");
        const amount = enabled ? I.explorationAmountForCost(cost, { cache: false }) : B.ZERO;
        const sources = enabled ? I.explorationManaSources(amount) : [B.ZERO, B.ZERO];
        return exploration = { cost, amount, sources, rawAmount: enabled ? I.rawExplorationAmountForCost(cost) : B.ZERO,
          exponent: I.minorTribulationPreviewForExploration(amount).manaExponent };
      };
      function resourceFinal(resource, raw, id) {
        const A=quantityModel();if (A?A.compare(raw,0)<=0:!B.gt(raw, 0)) return B.ZERO;
        if(A){if(resource==='joules'||resource==='power')return S.previewSourceQuantity(resource,raw,id);return penalty(resource,I.finalManaQuantityFromSources([raw],stock('mana',state)),state);}
        if (resource === "joules" || resource === "power") {
          const adjusted = resource === "power" ? S.challengeAdjustedPowerSource(raw, id) : raw;
          const region = resource === "power" ? S.preSoftcapPowerGainFromSources([adjusted]) : S.preSoftcapJGainFromSources([adjusted]);
          const manaSource = id === "manaJ" || id === "qiManaPower";
          return penalty(resource, S.resourceSoftcapSettlementForComponents(
            manaSource ? B.ZERO : region, manaSource ? region : B.ZERO, state[resource]
          ), state);
        }
        return penalty(resource, I.finalManaGainFromSources([raw]), state);
      }
      // Detail-only metadata: use the settlement's current helpers, never final/raw.
      // Source multipliers are already included in raw and must not be applied twice.
      function processFor(id, resource) {
        const steps = [];
        const add = (label, op, value, groups) => steps.push({ label, op, value: display(value), groups });
        const note = label => steps.push({ label, op: "note" });
        const product = values => quantityModel()?display(values.reduce((total,value)=>quantityModel().multiply(total,value),quantityModel().from(1))):values.reduce((total, value) => B.mul(total, value), B.ONE);
        const grouped = (label, op, groups, total, bonus = B.ZERO) => {
          const factors = Object.entries(groups).map(([name, effects]) => ({
            name, value: product(effects.map(effect => effect.value))
          })).filter(group => !B.eq(group.value, 1));
          add(label, op, total ?? product(factors.map(group => group.value)), factors);
          if (!B.eq(bonus, 0)) steps[steps.length - 1].bonus = display(bonus);
        };
        const exponent = (label, value) => { if (!B.eq(value, 1)) add(label, "power", value); };
        const time = () => exponent("时间法则", I.daoTimeLawExponent());
        const googol = (progressive = false) => {
          const amount = WIS.Cultivation.Xiuzhen.resourceKeys.includes(resource) ? WIS.Cultivation.Xiuzhen.amount(state, resource) : stock(resource,state);
          const value = WIS.Core.Penalties.googolPenaltyMultiplier(resource, amount, state);
          if (!B.eq(value, 1)) add(progressive ? "古戈尔惩罚（起始值）" : "古戈尔惩罚", "multiply", value);
        };
        if (["joules", "power"].includes(resource)) {
          if (resource === "power") {
            const limit = S.activePowerSourceChallengeExponent(id);
            if (B.lt(limit, 1)) add("来源挑战限制", "shiftedPower", limit);
          }
          grouped("区域倍率", "multiply", resource === "joules" ? S.jMultiplierGroups() : S.powerMultiplierGroups());
          grouped("区域指数", "power", E.groups(resource, "regionExponent", state),
            resource === "joules" ? S.jGainExponent() : S.powerGainExponent());
          exponent("天人衰劫", I.celestialDeclineExponent());
          time();
          const manaSource = id === "manaJ" || id === "qiManaPower";
          const progressive = id === "training";
          add((manaSource && I.qiRefiningChallengeActive() ? "法力来源软上限" : "资源软上限") +
            (progressive ? "（起始指数）" : ""), "softcap",
            S.resourceSoftcapExponent(stock(resource,state), manaSource ? "mana" : "normal"));
          const planet = S.planetSuppressionSoftcapExponent(stock(resource,state));
          if (!B.eq(planet, 1)) add("星球压制" + (progressive ? "（起始指数）" : ""), "softcap", planet);
          if (progressive) note("单次锻炼按库存变化分段结算软上限，以上为起始参数");
          googol(progressive);
          if(WIS.Cultivation.Martial.active(state)&&state.activeChallenge==='martialSeverDao')add("仙三斩道", "shiftedPower", .5);
        } else if (resource === "mana") {
          const exploration = ["exploration", "explorationNormal", "explorationFuBao", "automaticExploration"].includes(id);
          const automatic = id === "automaticExploration";
          const progressive = id === "breathing" || (exploration && !automatic);
          if (automatic) add("还原单次探寻来源", "divide", WIS.Core.Config.exploration.automaticEfficiency);
          grouped(progressive ? "法力区域倍率（起始值）" : "法力区域倍率", "multiply", I.manaMultiplierGroups());
          if (id === "breathing") add("主动吐纳重修", "multiply", I.scatterRebuildManaMultiplier());
          grouped("法力区域指数", "power", E.groups("mana", "regionExponent", state),
            B.add(E.product("mana", "regionExponent", state), I.greatLuoManaExponentBonus()), I.greatLuoManaExponentBonus());
          time();
          if (exploration) {
            grouped("探寻区域倍率", "multiply", E.groups("exploration", "regionMultiplier", state));
            grouped("探寻指数", "power", E.groups("exploration", "sourceExponent", state));
            exponent("小天劫", automatic ? I.minorTribulationExplorationManaExponent() : explorationSources().exponent);
          }
          exponent("道无涯", WIS.Cultivation.Xiuzhen.daoWuYaExponent(state));
          exponent("天人衰劫", I.immortalPowerManaSuppressionExponent());
          if (automatic) add("自动探寻效率", "multiply", WIS.Core.Config.exploration.automaticEfficiency);
          googol(progressive);
          if (progressive) note(`按本次行动的法力变化分段结算，${id === "breathing" ? "吐纳来源衰减与" : ""}境界瓶颈随库存更新；以上为起始参数`);
        } else if (resource === "immortalPower") {
          grouped("仙灵力区域倍率", "multiply", I.immortalPowerMultiplierGroups());
          const groups = { ...E.groups(resource, "regionExponent", state) };
          if (state.activeChallenge === "severSelfCorpse") groups["斩自我尸额外限制"] = [{ value: I.selfCorpseImmortalPowerLimitExponent() }];
          grouped("仙灵力区域指数", "power", groups, I.immortalPowerRegionExponent(),
            B.add(I.goldenNatureImmortalPowerExponentBonus(), I.greatLuoManaExponentBonus()));
          time(); exponent("道无涯", WIS.Cultivation.Xiuzhen.daoWuYaExponent(state)); googol();
        } else {
          if (["universeCoefficient","multiverseCoefficient"].includes(resource)) {
            const martial = resource === "universeCoefficient" && WIS.Core.Registries.isCultivationActive(state,"martial");
            if (resource === "multiverseCoefficient") note("双重对数压缩：10×ln[1+ln(1+基础产出/10)]");
            const M=WIS.Cultivation.Martial;
            if (martial && M.level(state,'fiveRealms')) note("五境合一按气、体、心、神魂的库存计算基础产出");
            if (resource==='multiverseCoefficient' && M.level(state,'daoAncestor')) note("一道之祖按气、体、心、神魂的库存计算基础产出");
            if (martial && M.level(state,'thoughtUniverse')) add("一念宇宙","multiply",M.abilityMultiplier(state,'thoughtUniverse'));
            if (M.level(state,'selfTransformation')) add("他化自在","multiply",M.abilityMultiplier(state,'selfTransformation'));
            if (!martial || WIS.Core.Registries.isCultivationActive(state,"immortal")) {
              if (resource === "universeCoefficient") add("修真能力倍率", "multiply", WIS.Cultivation.Xiuzhen.universeGainMultiplier(state));
              add("库存衰减", "multiply", WIS.Cultivation.Xiuzhen.universeStockMultiplier(state,resource));
            }
            if (B.gt(WIS.Meta.Achievements.infiniteBoxExponent(state),1)) note("无限盒子进一步提高最终收益");
          } else {
            if(resource!=="nieForce")googol();
            if(["xianForce","yuanForce","nieForce"].includes(resource)){
              const gain=WIS.Core.Penalties.cultivationGainExponent(state);
              if(gain!==1)add("兼修收益指数","shiftedPower",gain);
            }
          }
          if (!steps.length) add("来源层之后无额外乘区", "multiply", 1);
        }
        return steps;
      }
      // Only detail requests ask for inputs. A term is text or a display
      // projection from this evaluation. No UI numeral feeds a quote.
      function inputsFor(id, raw) {
        const rows=[];
        const add=(label,...parts)=>rows.push({label,parts:parts.map(x=>typeof x==="string"?x:display(x))});
        const factor=(label,value,op="×")=>{if(!B.eq(display(value),1))add(label,op,value);};
        const effect=(target,layer="sourceMultiplier")=>{
          const byGroup=E.groups(target,layer,state);
          for(const [name,entries] of Object.entries(byGroup)){
            const value=entries.reduce((n,step)=>B.mul(n,display(step.value)),B.ONE);
            factor(name+(layer==="sourceExponent"?"指数":"倍率"),value,layer==="sourceExponent"?"^":"×");
          }
        };
        if(id==="achievement"){
          const earned=WIS.Meta.Achievements.states();
          if(earned.brick)add("成就",Object.values(earned).filter(Boolean).length," 项 × 0.1 = ",raw);
          else add("成就","达成爆砖后，每项 +0.1 J/秒");
        }else if(id==="fitness"){
          const level=S.effectiveFitnessLevel();
          add("健身实际等级",state.runningLevel);
          if(state.humanGhostTransformationPurchased)add("人鬼化","打岩 ",state.rockLevel," 级折算后 +",level-state.runningLevel);
          add("有效等级",level," × 2 = ",level*2);
          const life=S.longevityFitnessMultiplier(),base=E.product("fitness","baseMultiplier",state);
          const carbon=S.carbonLimitFitnessBonus(),card=S.fitnessMembershipCardFitnessBonus();
          if(!B.eq(life,1)||!B.eq(base,1)||!B.eq(carbon,0)||!B.eq(card,0))
            add("健身倍率",life," × ",base," + ",carbon," + ",card);
          effect("fitness");factor("健身来源指数",S.fitnessSourceExponent(),"^");
        }else if(id==="rock"){
          const {level:n,original,ghost,split}=S.rockLevelDetails();
          add("打岩实际等级",state.rockLevel);
          if(original!==state.rockLevel)add("爆国成就","⌊",state.rockLevel," × 1.2⌋ = ",original);
          if(ghost)add("鬼人化","健身 ",state.runningLevel," 级折算后 +",ghost);
          if(split)add("大陆分裂",state.rockLevel,"^1.8 折算后 +",split);
          if(ghost||split)add("合计后向下取整","⌊",original," + ",ghost," + ",split,"⌋ = ",n);
          // A bonus level alone does not start the rock source.
          if(state.rockLevel<=0){
            add("开启条件","打岩升到 1 级后开始产出");
            if(n>0){
              add("待生效的额外等级","+",n," 级");
              return rows;
            }
          }
          add("有效等级", "16 × ",n,"^1.2 = ",B.mul(16,B.pow(n,1.2)));
          effect("rock");effect("rock","sourceExponent");
        }else if(id==="training"||id==="focus"){
          add("基础战力","⌊(",stock("joules",state)," ÷ 10)^0.75⌋ = ",S.baseConversionGain());
          factor("锻炼衰减",S.trainingPowerDecayMultiplier());
          effect(id);
          if(id==="training")factor("锻炼来源指数",S.trainingSourceExponent(),"^");
          else {effect("focus","sourceExponent");add("平滑衰减前",S.rawFocusPowerPerSecond());}
        }else if(id==="killingIntent"){
          add("集中与提取比例",S.actualFocusPowerPerSecond()," × ",S.killingIntentExtractionRatio());
          effect(id);factor("杀气波动",S.killingIntentWaveExponent(),"^");
        }else if(id==="elementalization"||id==="ultimateIntent"){
          add(id==="elementalization"?"健身来源":"集中来源",id==="elementalization"?S.fitnessJBonus():S.focusPowerPerSecond());
          add("基础换算","1e12 × (来源 ÷ 1e12)^1.4");
          effect(id);effect(id,"sourceExponent");
        }else if(id==="ghostBrain"){
          add("鬼脑基础",S.ghostBrainPowerBonus());
          factor("脑域开发",S.brainDomainDevelopmentExponent(),"^");
        }else if(id==="fiveSpiritStoneJ"||id==="fiveSpiritStonePower"){
          const t=WIS.Core.Config.scaleTreasures.fiveSpiritStone,j=id==="fiveSpiritStoneJ";
          add("五灵石",j?t.joulesBase:t.powerBase," × [(1 + ",S.fiveSpiritStoneCount(),")^",j?t.joulesExponent:t.powerExponent," − 1]");
        }else if(id==="manaJ"){
          add("法力换算",I.manaJRawBonus());
          factor("法力液化",I.manaLiquefactionManaJMultiplier());
          factor("转世",I.reincarnationManaJExponent(),"^");effect(id,"sourceExponent");
        }else if(id==="magicTreasure"){
          add("法力换算","10 × ",I.magicTreasureManaCurve());
          effect(id);effect(id,"sourceExponent");
        }else if(id==="breathing"){
          add("消耗",stock("joules",state)," J");add("吐纳基础",I.effectiveBaseBreathingManaGain());
          effect(id);effect(id,"sourceExponent");
        }else if(id==="circulation"){
          add("吐纳 × 周天比例",I.breathingManaSource()," × ",I.circulationPercent());
          factor("周天指数",I.circulationSourceExponent(),"^");
        }else if(id==="immortalPower"){
          const c=WIS.Core.Config.immortalPower;
          add("法力换算",c.baseMultiplier," × (",stock("mana",state)," ÷ ",c.manaScale,")^",c.manaExponent);
        }else if(["xianForce","yuanForce","nieForce"].includes(id)){
          const X=WIS.Cultivation.Xiuzhen;
          if(B.eq(display(raw),0)){
            add("产出条件",X.sealed(state)?"本次挑战封印修真道":id==="nieForce"?"突破第三步·空涅":"习得修真能力「"+X.labels[id]+"」");
            return rows;
          }
          const ability=key=>factor(X.abilities.find(a=>a.key===key).name,X.abilityMultiplier(state,key));
          if(id==="xianForce"){
            add("仙灵力换算","20k × [1 + log₁₀(1 + ",stock("immortalPower",state)," ÷ 1e40)]");
            ability("materialSpirit");ability("rules");
          }else if(id==="yuanForce"){
            add("仙力换算","1k + (1 + ",X.amount(state,"xianForce")," ÷ 1e8)^0.75");
            ability("crystal");ability("worldAura");
          }else{
            add("元力换算","10k + (",X.amount(state,"yuanForce")," ÷ 1e16)^0.25");
            for(const key of ["spiritualGod","mergeHeaven","eternalMultiverse","tierNie"])ability(key);
            factor("第五步前修炼",X.nieTrainingMultiplier(state));
          }
          factor("大天尊",WIS.Meta.Achievements.greatHeavenlyVenerableMultiplier(state));
          if(id==="yuanForce")factor("元晶",X.yuanCrystalMultiplier(state));
          factor("道无涯",X.daoWuYaExponent(state),"^");
          if(id==="nieForce")factor("煌天",X.abilityMultiplier(state,"huangTian"),"^");
        }else if(id==="martialQiJ"||id==="martialBodyPower"||id==="martialQiPower"){
          const M=WIS.Cultivation.Martial,qi=id!=="martialBodyPower",joules=id==="martialQiJ";
          const key=qi?"qi":"body",current=quantityModel()?M.quantity(state,key):M.amount(state,key);
          const level=id=>M.level(state,id);
          const exponent=!qi&&level("shenJin")?1.5:1.25;
          add((qi?"气":"体")+"的换算",joules?20:2," × [(1 + ",current,")^",exponent," − 1] ÷ (2^",exponent," − 1)");
          const skill=id=>{
            if(!level(id))return;
            const name=WIS.Cultivation.MartialConfig.abilities.find(a=>a.key===id).name;
            factor(name,M.abilityMultiplier(state,id));
          };
          if(id==="martialQiPower"){
            factor("乾坤大挪移等级",level("qianKun"));skill("liuMai");
          }else{
            const skills=qi?["fleshRebirth","jiuYang","longXiang","undying"]:
              ["mingJin","anJin","huaJin","acupoints","lifeCore","undying"];
            skills.forEach(skill);
            if(level("jiaYi"))factor("嫁衣神功",.5);
            if(qi){
              if(state.activeChallenge==="martialIntentQi")add("挑战限制","气暂停产出 J");
              else if(B.gt(state.challengeCompletions?.martialIntentQi??0,0))factor("挑战奖励",3);
            }
          }
          factor(joules?"烙印·源石":"烙印·帝经",M.imprintMultiplier(state,joules?"sourceStoneImprint":"emperorImprint",.4));
        }else if(id==="scienceJ"||id==="sciencePower"){
          return generatorInputs(state,WIS.Cultivation.Science.get(state),id==="scienceJ"?0:1);
        }else if(id==="mysticjoules"||id==="mysticpower"){
          const M=WIS.Cultivation.Mystic,o=M.context(state),dual=M.second(o),i=id==="mysticjoules"?0:1;
          add("最高真实阶",o.R);add("普通知识",o.books.k);add("主仪式",o.j);add("合卷",o.F);
          add("分封",M.crown(o).H);add("知识层",dual.K);
          if(dual.q[i]>0)add("二次释读 q",dual.q[i]);
        }else if(id==="adventurerjoules"||id==="adventurerpower"){
          const a=WIS.Cultivation.Adventurer,x=a.get(state),v=a.view(state);
          add("职业者等级",x.level);add("累计成长值",x.growth);
          add("等级基础",v.X,id==="adventurerjoules"?" × 10":" × 1");
        }
        return rows;
      }
      // A single joint quotation shares the frozen state used for the
      // individual inputs. Never sum independently capped source quotes.
      function combinedRate(resource) {
        const isJ=resource==="joules",amount=stock(resource,state);
        const p=isJ?S.createAutomaticJRateProfile():S.createAutomaticPowerRateProfile();
        const region=p.rawRate(),capped=p.settledRate();
        const rate=quantityModel()?(isJ?S.automaticJSettledQuantityAt:S.automaticPowerSettledQuantityAt)(amount,p):
          (isJ?S.automaticJSettledPerSecondAt:S.automaticPowerSettledPerSecondAt)(amount,p);
        return {region:display(region),capped:display(capped),final:display(WIS.Simulation.Compensation.preview(state,resource,rate)),
          cultivation:display(WIS.Core.Penalties.cultivationGainExponent(state)),split:I.qiRefiningChallengeActive()};
      }
      function one(id) {
        let raw = B.ZERO, final, resource = "power", unit = "秒", extra = [], coefficient;
        switch (id) {
          case "baseJ": raw = state.powerSystem.active === "scale" ? B.ONE : B.ZERO; resource = "joules"; break;
          case "fitness": raw = quantityModel()?S.fitnessJQuantityBonus():S.fitnessJBonus(); resource = "joules"; break;
          case "achievement": raw = S.achievementJBonus(); resource = "joules"; break;
          case "killingIntent": raw = S.killingIntentJBonus(); resource = "joules"; break;
          case "elementalization": raw = S.elementalizationJSource(); resource = "joules"; break;
          case "training": raw = S.trainingPowerSource(); final = S.conversionGain(); unit = "次"; break;
          case "focus": raw = S.focusPowerPerSecond(); break;
          case "rock": raw = S.rockPowerPerSecond(); break;
          case "ghostBrain": raw = S.ghostBrainPowerSource(); break;
          case "ultimateIntent": raw = S.ultimateIntentPowerSource(); break;
          case "breathing": raw = I.breathingManaSource(); final = !needsUnlock && actionFinals?.breathing != null ? actionFinals.breathing : I.breathingManaGainProgressive(); resource = "mana"; unit = "次"; break;
          case "circulation": raw = I.circulationManaSource(); resource = "mana"; break;
          case "refineTheVoid": raw = I.immortalCultivationActive() && state.qiRefiningUnlocked && state.unlockedAchievements.refineTheVoid ? B.ONE : B.ZERO; resource = "mana"; break;
          case "exploration":
          case "explorationNormal":
          case "explorationFuBao":
          case "automaticExploration": {
            const d = explorationSources(); resource = "mana";
            const automatic = id === "automaticExploration";
            const active = !automatic || state.roamSpiritWorldUnlocked;
            const sources = id === "explorationNormal" ? [d.sources[0]] : id === "explorationFuBao" ? [d.sources[1]] : d.sources;
            raw = active ? quantityModel()?sources.reduce((sum,v)=>quantityModel().add(sum,v),quantityModel().from(0)):B.sum(sources) : B.ZERO; unit = automatic ? "秒" : "次";
            if (automatic) {
              const efficiency = WIS.Core.Config.exploration.automaticEfficiency;
              raw = quantityModel()?quantityModel().scale(raw,efficiency):B.mul(raw, efficiency);
              final = I.getAutomaticExplorationManaRate(state);
              extra = [{ raw: active ? B.mul(d.rawAmount, efficiency) : B.ZERO,
                final: active ? B.mul(d.amount, efficiency) : B.ZERO, rawLabel: "原始探寻量", label: "有效探寻量", unit }];
            } else {
              final = id === "exploration" ? (!needsUnlock && actionFinals?.exploration != null ? actionFinals.exploration : I.explorationManaGainProgressive(d.cost, d.amount, d.exponent))
                : I.explorationManaGainProgressive(d.cost, d.amount, d.exponent, sources);
              if (id === "exploration") extra = [{ raw: d.rawAmount, final: d.amount, rawLabel: "原始探寻量", label: "有效探寻量", unit }];
            }
            break;
          }
          case "immortalPower": raw = I.immortalPowerBasePerSecond(); final = quantityModel()?I.immortalPowerQuantityPerSecond():I.immortalPowerPerSecond(); resource = id; break;
          case "infiniteBoxCoefficient":
          case "highMultiverseCoefficient":
          case "xianForce":
          case "yuanForce":
          case "nieForce":
          case "universeCoefficient":
          case "multiverseCoefficient": {
            resource = id;
            if(id==="highMultiverseCoefficient"||id==="infiniteBoxCoefficient"||includeInputs&&WIS.Meta.UniverseCoefficients.shared(id)){
              coefficient=coefficientQuote(state,id);
              ({raw,final}=coefficient);
              break;
            }
            const X = WIS.Cultivation.Xiuzhen;
            if (WIS.Meta.UniverseCoefficients.shared(id) && WIS.Core.Registries.isCultivationActive(state,"martial")) {
              const immortalRaw = WIS.Core.Registries.isCultivationActive(state,"immortal") ? X.rawRates(state)[id] : B.ZERO;
              const M=WIS.Cultivation.Martial;
              raw = B.add(immortalRaw,id==='universeCoefficient'?M.singleUniverseBaseRate(state):M.multiverseBaseRate(state));
              final = WIS.Meta.UniverseCoefficients.rates(state)[id];
            } else {
              raw = X.rawRates(state)[id]; final = X.rates(state)[id];
            }
            break;
          }
          default: {
            const source = externalSources().find(s => s.id === id);
            if (!source) throw Error(`未注册的来源预览：${id}`);
            raw = quantityModel()?source.quantity:source.value; resource = source.target;
          }
        }
        if (["power", "joules"].includes(resource) && state.powerSystem.active !== "scale") raw = final = B.ZERO;
        final=final??resourceFinal(resource,raw,id);
        const science=WIS.Cultivation.Science;
        const contract=science.contractMultiplier(state.cultivation.systems.science);
        const compensation=WIS.Simulation.Compensation;
        const boosted=unit==='秒'&&compensation.eligibleAtEnqueue(state);
        if(unit==='秒'){
          const source=resource==='mana'?(id==='automaticExploration'?'explorationMana':'passiveMana'):resource;
          // Scale's quantity quote and the automatic exploration quote include
          // the contract. The other per-second source cards start before it.
          const priced=id==='automaticExploration'||(quantityModel()&&['joules','power'].includes(resource));
          final=priced?compensation.preview(state,source,final):compensation.previewProduction(state,source,final);
        }
        const process=includeProcess?(coefficient?.process??processFor(id,resource)):null;
        if(process&&contract!==1)
          process.push({label:'轮回之终末',op:'multiply',value:B.BN(contract)});
        const heart=compensation.heartFactor(state);
        if(unit==='秒'&&heart!==1&&process)process.push({label:'高贵的心灵',op:'multiply',value:B.BN(heart)});
        if(boosted&&process)process.push({label:'在线补偿',op:'multiply',value:B.BN(2)});
        return { id, name: coefficient?"各体系产出":names[id] || externalSources().find(s => s.id === id)?.name || id,
          ...(coefficient?{label:coefficient.label,inputs:coefficient.inputs,subtotal:coefficient.subtotal}:{}),
          ...(includeInputs && needsUnlock ? {projectedUnlock:true} : {}),
          ...(!coefficient&&includeInputs && (B.gt(display(raw),0)||["training","breathing","fitness","rock","xianForce","yuanForce","nieForce"].includes(id)) ? {inputs:inputsFor(id,raw)} : {}),
          ...(includeInputs && resource==="power" && combined==="power" ?
            {contribution:display(S.challengeAdjustedPowerSource(display(raw),id))} : {}),
          ...(includeInputs && combined===resource && (id==="baseJ"||id==="focus") && state.powerSystem.active==="scale" ?
            {combinedRate:combinedRate(resource)} : {}),
          resource, raw: display(raw), final: display(final), unit, extra:extra.map(row=>({...row,raw:display(row.raw),final:display(row.final)})),
          ...(includeProcess ? { process,
            effectiveLevel: id === "fitness" ? S.effectiveFitnessLevel() : id === "rock" ? S.effectiveRockLevel() : null,
            extraProcess: extra.length ? [{ label: "探寻量：神识", op: "multiply", value: B.BN(I.divineSenseMultiplier()) }] : [] } : {}) };
      }
      return (ids || [...primary, ...externalSources().map(s => s.id)]).map(one);
    }));
  }
  function processText(steps, format) {
    const amount = value => B.gt(value, 0) && B.lt(value, "0.001")
      ? WIS.UI.Format.scientificMultiplier(value) : format(value, 5);
    return steps.map(step => {
      if (step.op === "note") return step.label;
      const value = amount(step.value);
      const expression = step.op === "power" ? `^${value}`
        : step.op === "divide" ? `÷${value}`
        : ["softcap", "shiftedPower"].includes(step.op) ? `(1 + x)^${value} − 1` : `×${value}`;
      const factors = (step.groups || []).map(group =>
        `${group.name}${step.op === "power" ? "^" : "×"}${amount(group.value)}`);
      if (step.bonus) factors.push(`指数乘积后加成 +${amount(step.bonus)}`);
      const groups = factors.length ? `〔${factors.join("，")}〕` : "";
      return `${step.label} ${expression}${groups}`;
    }).join(" → ");
  }
  function text(records, format, { includeProcess = false, finalOnly = false } = {}) {
    if (!Array.isArray(records)) records = [records];
    const parts = records.flatMap(r => [{ ...r, label: r.label || labels[r.resource] }, ...(r.extra || [])]);
    const amount = value => WIS.UI.Format.readout(value, format);
    const line = key => parts.map(r => {
      const sign=finalOnly&&!B.lt(r[key],0)?"+":"";
      const label=key==="raw"?r.rawLabel||r.label:r.label;
      return sign+amount(r[key])+" "+label+"/"+r.unit;
    }).join("；");
    if(finalOnly)return line("final");
    const process = includeProcess ? `\n乘区：${records.map(r => processText(r.process || [], format) +
      (r.extraProcess?.length ? `；${processText(r.extraProcess, format)}` : "")).join("；")}` : "";
    return `原始获取：${line("raw")}${process}\n最终获取：${line("final")}`;
  }
  function writeRecords(element, records, format, options) {
    if (!element) return;
    if (!element.classList.contains("source-gain-preview")) element.classList.add("source-gain-preview");
    if (element.hasAttribute?.("data-source-link") && WIS.UI.Reading) {
      const result=options?.summary??text(records,format,{finalOnly:true});
      WIS.UI.Reading.sourceLink(element,records,result,!!options?.assumeUnlocked);
    } else {
      const value=text(records,format);
      if(element.textContent!==value)element.textContent=value;
    }
    const title = options?.assumeUnlocked ? "未解锁的来源按解锁后预览；最终获取按该来源单独结算。" : "按当前状态单独结算该来源。";
    if (element.title !== title) element.title = title;
    return records;
  }
  function write(element, ids, format, state, options) {
    if (!element) return;
    return writeRecords(element, query(Array.isArray(ids) ? ids : [ids], state, options), format, options);
  }
  WIS.UI.SourcePreview = Object.freeze({ query, text, write, writeRecords, names, generatorInputs });
}(window.WIS));
