(function defineBigNumberPage(WIS) {
  "use strict";
  WIS.UI.BigNumbers = Object.freeze({ create(context) {
    const M = (context.session?context.session.facade('numbers',WIS.Meta.BigNumbers):WIS.Meta.BigNumbers), B = WIS.Core.BigNum;
    const state = WIS.Core.Runtime.state, $ = id => document.getElementById(id);
    let lastGraham = false;
    const text = (id, value) => { const el = $(id); if (el.textContent !== value) el.textContent = value; };
    const f = (x, digits = 4) => WIS.UI.Format.quantity(x, digits);
    const rankText = WIS.UI.Format.rank;
    const quantity = (value, order) => `${f(value, 2)} ${M.SYMBOLS[order]}`;
    const rows = [], milestones = [], treeRows = [];
    const preview=(key,value)=>WIS.Simulation.Compensation.preview(state,key,value);
    function proficiency(base) {
      const names=WIS.Meta.Achievements.proficiencyNames(state);
      return names.length>0&&["体系精通","×"+base**names.length+"（"+names.join("、")+"）"];
    }
    function grahamReading() {
      const v=M.view(state),target=M.rankAdd(v.gIndex,1),limit=M.maximumG(state);
      const complete=limit!==null&&M.rankCompare(v.gIndex,limit)>=0;
      const rate=preview("graham",v.speed),extra=WIS.Meta.Infinity.gSpeedBeforeContract(state);
      const contract=WIS.Meta.Infinity.bigContractMultiplier(state);
      const missing=B.sub(v.requirement,v.progress), {amount:n,factor}=WIS.UI.Reading;
      const time=B.gt(rate,0)&&B.gt(missing,0)?B.div(missing,rate):null;
      const seconds=time&&B.toNumber(time,Infinity);
      return {title:"超分形",lead:"G"+rankText(v.gIndex)+(complete?" · 本阶段完成":" → G"+rankText(target)),
        rows:[["当前进度",n(v.progress)],proficiency(2),!complete&&["本阶需求",n(v.requirement)],
          !complete&&B.gt(missing,0)&&["还差",n(missing)],
          !complete&&time&&["按当前速度",seconds>=1e8?n(time)+" 游戏秒":seconds<1?"不足 1 游戏秒":WIS.UI.Format.elapsedTime(Math.ceil(seconds))],
          !complete&&B.lt(missing,0)&&"累计进度已超过本阶需求，后续阶位按各自需求结算。"],
        detail:[["基础速度",M.BASE_SUPER_SPEED+"%/秒"],["G 里程碑","×"+factor(v.milestoneMultiplier)],
          ["超越分形","×"+factor(v.fractalMultiplier)],["其他进度加成","×"+factor(B.div(extra,2**WIS.Meta.Achievements.singleUniverseCount(state)))],
          contract!==1&&["轮回之终末","×"+factor(contract)],
          WIS.Simulation.Compensation.eligibleAtEnqueue(state)&&["在线补偿","×2"],
          !B.eq(rate,v.speed)&&["双倍前",n(v.speed)+"%/秒"],["最终速度",n(rate)+"%/秒"],
          "G1 是 3↑↑↑↑3。再升一阶，两个 3 之间的箭头数等于上一阶的值。"],refresh:true};
    }
    function treeReading() {
      const v=M.treeView(state);
      return {title:"树构造点",lead:context.format(v.construction,4)+" 构造点",
        rows:[["当前目标","TREE("+rankText(v.target)+")"],proficiency(3),["实际衰减阈值","T"+context.format(v.decayIndex,0)],
          ["预计获得","+"+WIS.UI.Reading.amount(preview("construction",v.constructionRate))+" /秒"]],
        detailTitle:"构造说明",detail:[$("tree-construction-source").textContent,
          "第 i 棵树最多拥有 i 个节点，且任何更早的树不得嵌入后续树。",
          ...treeRows.filter(row=>!row.el.hidden).map(row=>[row.title.textContent,row.explanation])],refresh:true};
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
        const boost=WIS.Simulation.Compensation.eligibleAtEnqueue(state)?2:1;
        text("tree-super-base", `实际总进度倍率 ×${context.format(preview("treeSuper",v.superMultiplier), 3)}`);
        text("tree-super-sources", `来源：${v.superSources.map(source => `${source.name} ×${f(source.multiplier)}`).join(" · ")}${boost===2?" · 在线补偿 ×2":""}`);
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
          : `\n强化后新增来源：+${quantity(WIS.Meta.Infinity.finalBigGain(state,WIS.Meta.Infinity.fractalGainMultiplier(state, i)), i)}/秒${i === 4 ? "；解锁 G1" : ""}`);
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
        text("super-fractal-sources", complete ? "" : "预计进度速度："+f(preview("graham",v.speed))+"%/秒");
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
      reading.link($("tree-construction"),treeReading);
      reading.link($("tree-rate"),treeReading);
      reading.link($("tree-rules"),treeReading,"查看构造规则、产量和升级效果");
      reading.link($("tree-super-base"),()=>{
        const v=M.treeView(state);
        return {title:"超构造",lead:$("tree-super-progress").textContent,
          rows:[$("tree-super-eta").textContent,!$("tree-super-time").hidden&&$("tree-super-time").textContent],detailTitle:"倍率来源",detail:[...v.superSources.map(o=>[o.name,"×"+f(o.multiplier)]),
            WIS.Simulation.Compensation.eligibleAtEnqueue(state)&&["在线补偿","×2"],$("tree-super-base").textContent],refresh:true};
      });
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
        reading.link(effect,()=>{
          const v=M.view(state),after=M.rankCompare(v.fractalLevel,i)>0;
          return {title:title.textContent,lead:quantity(v.amounts[i],i),
            rows:[effect.title,proficiency(4), !after&&status.textContent],detail:[
              ["现有产出",quantity(v.rates[i],i)+"/秒"],["分形来源倍率","×"+f(WIS.Meta.Infinity.fractalGainMultiplier(state,i))+(WIS.Meta.Achievements.singleUniverseCount(state)?"（含体系精通）":"")],
              ["最终获取",quantity(preview("fractal"+(i+1),v.rates[i]),i)+"/秒"],
              !after&&effect.textContent.split("\n")[1]],refresh:true};
        });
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
    return { render, bind };
  } });
}(window.WIS));
