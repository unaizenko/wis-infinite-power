(function defineBigNumberPage(WIS) {
  "use strict";
  const progressUnit=requirement=>WIS.Core.BigNum.eq(requirement,100)?"%":" 进度点";
  WIS.UI.BigNumbers = Object.freeze({ progressUnit, create(context) {
    const M = (context.session?context.session.facade('numbers',WIS.Meta.BigNumbers):WIS.Meta.BigNumbers), B = WIS.Core.BigNum;
    const state = WIS.Core.Runtime.state, $ = id => document.getElementById(id);
    let lastGraham = false;
    const text = (id, value) => { const el = $(id); if (el.textContent !== value) el.textContent = value; };
    const f = (x, digits = 4) => WIS.UI.Format.quantity(x, digits);
    const rankText = WIS.UI.Format.rank;
    const quantity = (value, order) => `${f(value, 2)} ${M.SYMBOLS[order]}`;
    const rows = [], milestones = [], treeRows = [];
    const C=WIS.Simulation.Compensation;
    const preview=(key,value)=>C.preview(state,key,value);
    const heartRow=()=>mult("高贵的心灵",C.heartFactor(state));
    function proficiency(base) {
      const names=WIS.Meta.Achievements.proficiencyNames(state);
      return names.length>0&&["体系精通","×"+base**names.length+"（"+names.join("、")+"）"];
    }
    const I=WIS.Meta.Infinity,config=WIS.Meta.InfinityConfig;
    const n=value=>WIS.UI.Reading.amount(value),factor=value=>WIS.UI.Reading.factor(value);
    // An integer rank divided by 64 needs up to six decimal places. Keep
    // that operand readable before multiplying, e.g. 872 / 64 = 13.625.
    const formula=(parts,base)=>WIS.UI.Reading.formula(parts,v=>v===base?f(v,6):n(v));
    const mult=(label,value)=>value!=null&&!B.eq(value,1)&&[label,"×"+factor(value)];
    function globalRows(){
      return [mult("轮回之终末",I.bigContractMultiplier(state)),heartRow(),C.eligibleAtEnqueue(state)&&["在线补偿","×2"]];
    }
    function production(parts,rate,unit){
      const exponent=WIS.Core.Penalties.cultivationGainExponent(state);
      return [exponent!==1&&["兼修前",n(parts.raw)+"/秒"],
        exponent!==1&&["兼修收益指数","(1 + 产量)^"+factor(exponent)+" − 1"],
        ...globalRows(),["预计产出","+"+n(rate)+" "+unit+"/秒"]];
    }
    function estimate(missing,rate){
      if(!B.gt(rate,0)||!B.gt(missing,0))return null;
      const time=B.div(missing,rate),seconds=B.toNumber(time,Infinity);
      return seconds>=1e8?n(time)+" 游戏秒":seconds<1?"不足 1 游戏秒":WIS.UI.Format.elapsedTime(Math.ceil(seconds));
    }
    function grahamReading(){
      const parts={},v=M.grahamView(state,parts),limit=M.maximumG(state);
      const complete=limit!==null&&M.rankCompare(v.gIndex,limit)>=0;
      const tier="G"+rankText(v.gIndex),progress=v.progress;
      const requirement=I.gRequirement(state,v.gIndex),missing=B.sub(requirement,progress);
      const rate=preview("graham",v.speed),unit=progressUnit(requirement);
      const time=!complete&&estimate(missing,rate);
      const target=complete?tier+" · 本阶段完成":tier+" → G"+rankText(M.rankAdd(v.gIndex,1));
      const rows=[["当前阶位",target],!complete&&["本阶进度",n(progress)+" / "+n(requirement)],
        !complete&&B.gt(missing,0)&&["还差",n(missing)+" 进度点"],
        time&&["按当前速度",time],
        !complete&&B.lte(missing,0)&&"已有进度达到本阶需求，后续各阶按各自需求结算。",
        complete&&(M.treeUnlocked(state)?"已开放大数·树。":"达成「古戈尔」后开放大数·树。")];
      const speed=[["基础速度",M.BASE_SUPER_SPEED+unit+"/秒"],["G 里程碑","×"+factor(parts.milestones)],
        ["第五分形库存 Q",n(parts.q)],["超越分形","×"+factor(parts.fractal)],
        proficiency(2),mult("无限节奏",parts.tempo),
        ...(parts.fractals||[]).map((v,i)=>mult("超超分形 · 分形-"+(i+1),v)),...globalRows()];
      if(complete)speed.push("当前上限为 G64，取得 D1-1「超越葛立恒」后可继续升阶。");
      else speed.push(["预计速度",f(rate)+unit+"/秒"],"第五分形持续增加，实际进度按结算期间的产量计算。");
      return {resource:"graham",unit,title:"超分形",projectedRate:complete?B.ZERO:rate,rows,
        sections:[[complete?"进度加成 · 已达上限":"当前进度试算",speed],
          ["阶位规则",["G1 是 3↑↑↑↑3。再升一阶，两个 3 之间的箭头数等于上一阶的值。"]]],refresh:true};
    }
    function fractalReading(i){
      const v=M.fractalView(state,i),p=v.parts,resource="fractal"+(i+1),done=v.level>i;
      const symbol=M.SYMBOLS[i],name="分形-"+(i+1),rate=preview(resource,v.rate);
      const base=i===0?"战力与分形基础":"基础产出";
      const inputs=[i===0&&["战力来源",n(M.currentBaseYRate(state))+" Y/秒"],
        i===0&&"每游戏秒开始时按 log₁₀(战力) ÷ 1e8 取值，秒内沿用该读数。分形-1 强化后每秒另加 1 Y。",
        [base,quantity(v.base,i)+"/秒"],mult("无限节奏",p.tempo),mult("职业者",p.adventurer),mult("神秘学",p.mystic??1),
        mult("虚实转换",p.reality),mult("分形生命",p.locks),mult("自复制探针",p.probe),
        mult("真G1 奖励",p.reward),proficiency(4),mult("无限大数 · 单体宇宙",p.universe),
        mult("分形递进 · 分形-"+i,p.previous),
        ...(p.divisors||[]).map((d,j)=>["真G1 · 分形-"+(j+1)+" 限制","÷"+factor(d)]),
        ...production(p,rate,symbol)];
      const next=done?i+1:i,spend=[];
      if(next<5&&next<v.level){
        spend.push("已用于强化分形-"+(next+1)+"。当前库存仍可参与已解锁的大数加成。");
      }else if(next<5){
        const source=Math.max(0,next-1);
        spend.push(["强化分形-"+(next+1),quantity(M.COSTS[next],source)],
          v.level===next&&["当前条件",M.canPurchase(state,next+1)?"可强化":"库存不足"],
          next===4&&"强化后开放 G1，第五分形的库存 Q 会提高超分形推进速度。");
        if(!done){
          const added=I.finalBigGain(state,I.fractalGainMultiplier(state,i));
          spend.push(["强化后新增来源","+"+quantity(preview(resource,added),i)+"/秒"]);
        }
        if(I.has(state,"D7-1"))spend.push(["自动升级分形",state.fractalAutomationEnabled?"已开启":"已关闭"]);
      }else spend.push("第五分形的库存 Q 持续提高超分形进度速度。");
      return {resource,symbol,projectedRate:rate,title:name+" · "+symbol,rows:[["持有",quantity(v.amount,i)],["已强化",v.level+" / 5"]],
        sections:[["当前产出试算",inputs],["分形用途",spend]],refresh:true};
    }
    // Keep small products inspectable. If the factors do not fit, the
    // individual rows still describe each stage without a long wrapped expression.
    function constructionEquation(p,node,rate){
      const expression=[p.base];
      const times=value=>{if(!B.eq(value,1))expression.push(" × ",value);};
      for(const value of [node,p.g,p.tempo,p.reward,p.proficiency,p.science,p.adventurer,p.mystic??1])times(value);
      const exponent=WIS.Core.Penalties.cultivationGainExponent(state);
      if(exponent!==1){
        expression.unshift("((1 + ");
        expression.push(")^",exponent," − 1)");
      }
      times(I.bigContractMultiplier(state));
      times(C.heartFactor(state));
      if(C.eligibleAtEnqueue(state))times(2);
      if(expression.length<5)return null;
      const equation=formula([...expression," = ",rate],p.base);
      return equation.length<=52?equation:null;
    }
    function treeTarget(v){
      const tier=r=>"TREE("+rankText(r)+")";
      if(v.phase==="complete")return tier(v.rank);
      return M.rankCompare(v.rank,3)<0?"目标 "+tier(v.target):tier(v.rank)+" → "+tier(v.target);
    }
    function superReading(){
      const v=M.treeView(state);
      if(v.phase!=="super")return treeReading();
      const speed=preview("treeSuper",v.superMultiplier);
      const seconds=v.remainingSeconds/C.previewFactor(state);
      return {title:"超构造",lead:treeTarget(v),refresh:true,
        rows:[["当前进度",f(v.superCompleted)+" / "+f(v.superRequirement)],
          ["按当前倍率预计",!Number.isFinite(seconds)?"极长":seconds<=0?"已达到需求":seconds<1?"不足 1 游戏秒":WIS.UI.Format.elapsedTime(Math.ceil(seconds))],
          I.has(state,"D11-1")&&["本次超构造时间",f(v.superElapsedSeconds)+" 游戏秒"]],
        detailTitle:"倍率来源",detail:[...v.superSources.map(o=>[o.name,"×"+factor(o.multiplier)]),
          heartRow(),C.eligibleAtEnqueue(state)&&["在线补偿","×2"],["实际总进度倍率","×"+factor(speed)]]};
    }
    function treeReading(){
      const parts={},v=M.treeView(state,parts),g=M.get(state).gIndex;
      const ordinary=v.phase==="explicit",superMode=v.phase==="super";
      const stage=ordinary?"普通构造":superMode?"超构造":"本阶段完成";
      const rate=preview("construction",v.constructionRate),u=v.upgrades;
      const stock=WIS.Core.Amount?.enabled()?WIS.Core.Amount.project(M.treeQuantity(v,"construction")):v.construction;
      const rows=[["持有",n(stock)+" 构造点"],[stage,treeTarget(v)]];
      const income=[];
      if(parts.base!=null){
        income.push(["根据G阶位","G"+rankText(g)+" → "+formula(["阶数 ÷ ",64," = ",parts.base],parts.base)],
          ["节点构造 · "+u.node.level+" 级","×"+factor(u.node.multiplier)],
          mult("G-T · (1 + 阶数 ÷ "+config.gTreeDivisor+")^"+config.gTreePower,parts.g),
          mult("无限节奏",parts.tempo),mult("真TREE3 奖励",parts.reward),proficiency(3),
          mult("意识之海",parts.science),mult("职业者",parts.adventurer),mult("神秘学",parts.mystic??1),
          ...production(parts,rate,"构造点"),constructionEquation(parts,u.node.multiplier,rate));
      }else{
        income.push(["预计产出","0 构造点/秒"],
          !v.unlocked?"达到 G64 并达成「古戈尔」，或取得 D5 后达到 G1，即可开始构造。":
          !v.available?"本阶段已完成。取得 D1-2「超越树」后可继续构造 TREE(4)。":
          superMode?"超构造期间暂停获得构造点。取得 D8「超构造点」后可继续产出。":"开始下一阶构造后恢复产出。");
      }
      const sections=[["当前产出试算",income]];
      if(ordinary&&v.available&&v.unlocked){
        const auto=I.has(state,"D7-3")&&state.treeSuperAutomationEnabled;
        const threshold=M.treeSuperThresholdWork(state,v.target);
        const work=WIS.Core.Amount?.enabled()?WIS.Core.Amount.project(M.treeQuantity(v,"sequenceWork")):v.sequenceWork;
        const speed=M.treeSequenceGain(state,rate);
        const wait=!v.canEnter&&estimate(B.sub(threshold,work),speed);
        sections.push(["坏序列与超构造",[
          ["当前坏序列","T"+n(v.currentIndex)+" / T"+n(v.thresholdIndex)],
          ["分枝构造 · "+u.branch.level+" 级","×"+factor(u.branch.multiplier)],
          ["每秒推进",B.eq(u.branch.multiplier,1)?n(speed):formula([rate," × ",u.branch.multiplier," = ",speed])],
          ["进入所需进度",v.canEnter?"已达到":n(work)===n(threshold)?"接近门槛，尚未达到":n(work)+" / "+n(threshold)],
          wait&&["按当前速度解锁",wait],
          ["实际衰减阈值","T"+n(v.decayIndex)],
          I.has(state,"D7-3")&&["自动进入超构造",auto?"已开启":"已关闭"],
          auto&&["自动进入倍率","×"+factor(M.treeEffectiveSuperMultiplier(state,{forAutoEntry:true}))+" / ×"+factor(state.treeSuperAutomationMultiplier)],
          "坏序列按新产出的构造点推进，不扣库存。分枝只加快推进，标签提高衰减阈值。"]]);
      }else if(superMode){
        sections.push(["超构造进度",[
          ["当前进度",f(v.superCompleted)+" / "+f(v.superRequirement)],
          ["进度倍率","×"+factor(preview("treeSuper",v.superMultiplier))],
          v.superPointIncome?"D8 生效，继续获得构造点并在升阶时保留余额。普通坏序列暂停推进。":"普通坏序列暂停推进，超构造进度按独立倍率增长。",
          !v.superUpgrades&&"取得 D9「超构造强化」后，可在超构造期间升级。"]]);
      }
      if(v.available&&v.unlocked&&(ordinary||superMode&&v.superUpgrades)){
        const automatic=I.has(state,"D7-2")?(state.treeUpgradeAutomationEnabled?"已开启":"已关闭"):"需 D7-2 自律构造";
        const costs=[["自动升级树构造",automatic]];
        const affects={node:"产量",branch:"推进",label:"衰减阈值",amplify:"超构造倍率"};
        for(const key of Object.keys(M.TREE_UPGRADES)){
          const upgrade=u[key];
          if(!upgrade.unlocked)continue;
          const status=upgrade.level>=Number.MAX_SAFE_INTEGER?"已达上限":!upgrade.active?"需达到衰减阈值":upgrade.canPurchase?"可升级":"点数不足";
          costs.push([upgrade.name+" · "+affects[key]+" ×"+factor(upgrade.effect),n(upgrade.cost)+" 点 · "+status]);
        }
        costs.push("升级扣除构造点。自动升级按上列顺序检查，手动升级不计入每秒收支。",
          superMode&&"进入时的基础倍率已锁定。升级分枝或标签不会改变本次超构造的基础倍率。");
        sections.push(["下一级费用",costs]);
      }
      if(ordinary)sections.push(["构造规则",["第 i 棵树最多有 i 个节点，且任何更早的树都不能嵌入后续树。"]]);
      return {resource:"construction",title:"树构造点",projectedRate:rate,rows,sections,refresh:true,
        links:superMode?[["查看超构造倍率来源",superReading]]:[]};
    }
    function summaryReading(construction){
      if(construction)return treeReading();
      const header=M.headerSummary(state,false);
      return header.phase==="tree"?treeReading():header.phase==="g"?grahamReading():fractalReading(header.dominantOrder);
    }
    function renderTree() {
      const v = M.treeView(state), locked = context.getCatchUpStatus().locked === true;
      text("tree-target", v.phase === "complete" ? `TREE(${rankText(v.rank)})` : M.rankCompare(v.rank,3)<0
        ? `目标：TREE(${rankText(v.target)})` : `TREE(${rankText(v.rank)}) → TREE(${rankText(v.target)})`);
      $("tree-target").hidden = v.phase === "super";
      for (const phase of ["explicit", "super", "complete"]) $("tree-" + phase).hidden = v.phase !== phase;
      $("tree-construction-panel").hidden = v.phase !== "explicit" && !(v.phase === "super" && v.superPointIncome);
      $("tree-upgrades").hidden = v.phase !== "explicit" && !v.superUpgrades;
      if ($("tree-construction-panel").hidden) $("context-resource").hidden = true;
      if (!$("tree-construction-panel").hidden) {
        const decayText = `T${context.format(v.decayIndex, 0)}`;
        text("tree-construction", context.format(v.construction, 4));
        text("tree-rate", `预计 +${context.format(preview('construction',v.constructionRate), 4)} /秒`);
        context.summary("树构造点", $("tree-construction").textContent, null);
        treeRows.forEach(row => {
          const {key,el,level,effect,cost,button}=row;
          const u = v.upgrades[key]; el.hidden = !u.unlocked; if (!u.unlocked) return; level.textContent = `Lv.${u.level}`; cost.textContent = `费用：${f(u.cost)}`;
          const multiplier = context.format(u.multiplier, 2);
          row.explanation = key === "label"
            ? `实际衰减阈值 ×${u.effect}/级\n当前：${decayText}\n下一等级：T${context.format(v.nextDecayIndex, 0)}${v.phase === "super" && v.superUpgrades ? "\n超构造中可直接升级，进入倍率保持不变" : u.active ? "" : `\n达到当前阈值后可升级`}`
            : key === "amplify" ? `超构造倍率 ×${u.effect}/级 · 当前 ×${multiplier}\n本次升级后，下一费用 ×${f(B.mul(u.growth,B.pow(u.growthStep,u.level)))}`
            : `${key === "node" ? "树构造点获取" : "坏序列推进"} ×${u.effect}/级 · 当前 ×${multiplier}`;
          const summary=v.phase==="super"||key==="amplify"?row.explanation.split("\n")[0]:row.explanation;
          if(effect.textContent!==summary)effect.textContent=summary;
          button.textContent = key === "label" && !u.active ? "升级：锁定" : "升级";
          button.disabled = locked || !u.canPurchase;
        });
      }
      if (v.phase === "explicit") {
        text("tree-sequence-title", M.rankCompare(v.labels,3)===0 ? "三标签坏序列" : `${rankText(v.labels)}标签坏序列`);
        text("tree-sequence", `当前：T${context.format(v.currentIndex, 0)}`);
        const thresholdText = `T${context.format(v.thresholdIndex, 0)}`;
        const decayText = `T${context.format(v.decayIndex, 0)}`;
        text("tree-construction-threshold", `实际构造阈值：${thresholdText}`);
        text("tree-decay-threshold", `实际衰减阈值：${decayText}`);
        $("tree-unlock").hidden = v.canEnter;
        text("tree-unlock-target", `超构造解锁：${thresholdText}`);
        $("tree-unlock-bar").value = v.unlockProgress;
        text("tree-unlock-progress", `${context.format(v.unlockProgress * 100, 2)}%`);
        $("tree-entry").hidden = false;
        text("tree-entry-base", `若现在进入超构造：进度倍率 ×${context.format(preview("treeSuper",v.superMultiplier), 2)}`);
        $("tree-enter").disabled = locked || !v.canEnter;
        $("tree-enter").hidden = !v.canEnter;
        text("tree-entry-note", v.continuousSuper && B.gt(v.superProgress,0)
          ? `已保留超构造进度：${f(v.superCompleted)}；再次进入后继续结算。继续构造可提高超构造基础。`
          : "继续构造可提高超构造基础。");
        $("tree-entry-note").hidden = false;
      } else if (v.phase === "super") {
        $("tree-super-bar").value = v.superProgressFraction;
        text("tree-super-progress", `TREE(${rankText(v.rank)}) → TREE(${rankText(v.target)})：${f(v.superCompleted)} / ${f(v.superRequirement)}（${f(B.mul(v.superProgress,100))}%）`);
        $("tree-super-time").hidden = !WIS.Meta.Infinity.has(state,"D11-1");
        text("tree-super-time", `本次超构造时间：${f(v.superElapsedSeconds)} 游戏秒（跨TREE保留）`);
        const boost=C.previewFactor(state),heart=C.heartFactor(state);
        text("tree-super-base", `实际总进度倍率 ×${context.format(preview("treeSuper",v.superMultiplier), 3)}`);
        text("tree-super-sources", `来源：${v.superSources.map(source => `${source.name} ×${f(source.multiplier)}`).join(" · ")}${heart>1?" · 高贵的心灵 ×"+heart:""}${C.eligibleAtEnqueue(state)?" · 在线补偿 ×2":""}`);
        text("tree-super-eta", Number.isFinite(v.remainingSeconds)
          ? `按当前倍率预计：${WIS.UI.Format.elapsedTime(Math.ceil(v.remainingSeconds/boost))}` : "预计：极长（以进度需求为准）");
      } else {
        text("tree-complete-rank", `TREE(${rankText(v.rank)})`);
        text("tree-next-note", v.available ? `下一目标：TREE(${rankText(v.target)})` : "后续 TREE 阶位暂未开放");
        $("tree-next").hidden = !v.available; $("tree-next").disabled = locked;
      }
    }
    function render() {
      if (context.actionTab() === "tree") { renderTree(); return; }
      if (context.actionTab() !== "big-number") return;
      const treeUnlocked = !$("tree-tab").hidden;
      const v = M.view(state), order = v.dominantOrder, graham = M.rankCompare(v.gIndex,0)>0;
      text("big-number-page-dominant", M.rankCompare(v.tree.rank,3)>=0 ? `TREE(${rankText(v.tree.rank)})` : graham ? `G${rankText(v.gIndex)}` : quantity(v.amounts[order], order));
      text("big-number-secondary", graham ? `次级：${quantity(v.amounts[4], 4)}；Q = ${f(v.amounts[4], 2)}`
        : order > 0 ? `次级：${quantity(v.amounts[order - 1], order - 1)}` : "更高阶符号尚未解锁");
      $("super-fractal-panel").hidden = !graham;
      if (graham !== lastGraham) $("fractal-panel").open = !graham;
      lastGraham = graham;
      text("fractal-summary", `分形：已完成 ${v.fractalLevel}/5`);
      rows.forEach(({ el, stock, effect, status, button }, i) => {
        const done = i < v.fractalLevel, next = i === v.fractalLevel;
        const holdings = `当前资源：${quantity(v.amounts[i], i)}`;
        if (stock.textContent !== holdings) stock.textContent = holdings;
        const rateText = `预计获取：+${quantity(preview('fractal'+(i+1),v.rates[i]), i)}/秒` + (done ? ""
          : `\n强化后新增来源：+${quantity(preview("fractal"+(i+1),WIS.Meta.Infinity.finalBigGain(state,WIS.Meta.Infinity.fractalGainMultiplier(state, i))), i)}/秒${i === 4 ? "；解锁 G1" : ""}`);
        if (effect.textContent !== rateText) effect.textContent = rateText;
        el.hidden = !done && !next;
        el.classList.toggle("fractal-complete", done);
        el.classList.toggle("fractal-future", !done && !next);
        text(status.id, `费用：${quantity(M.COSTS[i], Math.max(0, i - 1))}`);
        status.hidden = done;
        button.disabled = !next || !M.canPurchase(state, i + 1) || context.getCatchUpStatus().locked === true;
        button.textContent = done ? "已强化" : next ? "强化" : "需要上一分形";
      });
      if (graham) {
        const maximum = M.maximumG(state), complete = maximum !== null && M.rankCompare(v.gIndex,maximum)>=0;
        const over = !complete && B.gt(v.progress, v.requirement);
        text("super-fractal-next", over ? "当前阶位：G" + rankText(v.gIndex) : complete ? treeUnlocked ? `G${rankText(v.gIndex)} · 本阶段完成；大数·树已开放` : `G${rankText(v.gIndex)} · 本阶段完成；完成古戈尔成就后开放大数·树` : `下一阶位：G${rankText(M.rankAdd(v.gIndex,1))}`);
        text("super-fractal-progress", complete ? "本阶段已完成" : over ? "累计进度点 " + f(v.progress) + " · 每阶需求 " + f(v.requirement) : `${f(v.progress)} / ${f(v.requirement)}`);
        $("super-fractal-bar").hidden = over;
        $("super-fractal-bar").value = complete ? 100 : Math.min(100, B.toNumber(B.mul(B.div(v.progress,v.requirement),100), 0));
        text("super-fractal-sources", complete ? "" : "预计进度速度："+f(preview("graham",v.speed))+progressUnit(v.requirement)+"/秒");
        const nextTarget = M.MILESTONES.find(g => M.rankCompare(g,v.gIndex)>0);
        milestones.forEach(({ el, rank }) => {
          el.classList.toggle("complete", M.rankCompare(v.gIndex,rank)>=0); el.classList.toggle("next", nextTarget === rank);
          el.textContent = `G${rank}${M.rankCompare(v.gIndex,rank)>=0 ? " ✓" : nextTarget === rank ? " · 下一目标" : ""}`;
        });
      }
    }
    function bind() {
      const reading=WIS.UI.Reading;
      reading.link($("super-fractal-progress"),grahamReading,"查看下一阶进度与计算");
      reading.link($("super-fractal-sources"),grahamReading);
      const treeBalance=()=>reading.balance("context-amount");
      reading.link($("tree-construction"),treeBalance);
      reading.link($("tree-rate"),treeBalance);
      reading.link($("tree-rules"),treeBalance,"查看构造规则、产量和升级效果");
      reading.link($("tree-super-base"),superReading);
      const treeAction = action => {
        if (context.getCatchUpStatus().locked) return;
        const previous = context.achievementStates();
        return context.performSavedAction(action, () => { context.notifyNewAchievements(previous); WIS.Core.Runtime.call("render"); render(); });
      };
      $("tree-enter").addEventListener("click", () => treeAction(() => M.enterTreeSuper(state)));
      $("tree-next").addEventListener("click", () => treeAction(() => M.startNextTree(state)));
      for (const [key, rule] of Object.entries(M.TREE_UPGRADES)) {
        const el = document.createElement("article"); el.className = "tree-upgrade";
        const title = document.createElement("strong"), level = document.createElement("span"), cost = document.createElement("small");
        const effect = document.createElement("p"); effect.className = "tree-upgrade-effect";
        title.textContent = rule.name; title.title = rule.description;
        const button = document.createElement("button"); button.type = "button"; button.className = "primary-button";
        button.id = `tree-upgrade-${key}`; button.textContent = "升级";
        button.title = rule.description;
        const row={key,el,title,level,effect,cost,button,explanation:""};
        reading.link(effect,()=>({title:rule.name,lead:rule.description,rows:[level.textContent,...row.explanation.split("\n"),cost.textContent],refresh:true}));
        el.append(title,level,effect,cost,button); $("tree-upgrades").append(el); treeRows.push(row);
        context.bindHoldButton(button.id, () => treeAction(() => M.purchaseTreeUpgrade(state, key)), {
          managedCommit: true, purchase: !!context.session, canRepeat: () => context.actionTab() === "tree" && context.isControlVisible(button) && M.canPurchaseTreeUpgrade(state,key)
        });
      }
      for (let i = 0; i < 5; i++) {
        const el = document.createElement("article"); el.className = "fractal-row";
        const label = document.createElement("div"), title = document.createElement("strong"), stock = document.createElement("p"), effect = document.createElement("p"), status = document.createElement("small");
        title.textContent = `分形-${i + 1}`;
        stock.className = "fractal-stock";
        effect.className = "fractal-rate source-gain-preview";
        reading.link(effect,()=>fractalReading(i));
        if (i === 0) effect.title = "当前获取包含战力来源与已解锁分形来源及其倍率。战力来源每秒开始时取值，该秒内保持固定。";
        status.id = `fractal-status-${i}`; label.append(title, stock, effect, status);
        const button = document.createElement("button"); button.type = "button"; button.className = "primary-button";
        button.id = `buy-fractal-${i + 1}`;
        context.bindPurchaseClick(button, () => {
          if (context.getCatchUpStatus().locked) return;
          const previous = context.achievementStates();
          return context.performSavedAction(() => M.purchase(state, i + 1), () => {
            context.notifyNewAchievements(previous); WIS.Core.Runtime.call("render"); render();
          });
        });
        el.append(label, button); $("fractal-list").append(el); rows.push({ el, stock, effect, status, button });
      }
      for (const rank of M.MILESTONES) {
        const el = document.createElement("span"); $("graham-milestones").append(el); milestones.push({ el, rank });
      }
      render();
    }
    return { render, bind, summaryReading };
  } });
}(window.WIS));
