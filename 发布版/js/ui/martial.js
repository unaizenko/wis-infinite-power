(function defineMartialUI(WIS) {
  "use strict";
  const metrics={started:0,cancelled:0,workerCompleted:0,localCompleted:0,fallbacks:0,failedRows:0,localSlices:0,localMaxSliceMs:0,workerAvailable:false,lastCancel:null,firstReadyMs:{},rowWaitMs:{},partialRefreshes:0};
  WIS.UI.Martial = Object.freeze({ previewMetrics:()=>({...metrics,firstReadyMs:{...metrics.firstReadyMs},rowWaitMs:{...metrics.rowWaitMs}}),create(context) {
    const M = (context.session?context.session.facade('martial',WIS.Cultivation.Martial):WIS.Cultivation.Martial), C = WIS.Cultivation.MartialConfig;
    const R = WIS.Core.Runtime, B = WIS.Core.BigNum;
    const $ = id => document.getElementById(id);
    const setText = context.setTextIfChanged;
    const labels = Object.freeze({ qi: "气", body: "体", heart: "心", soul: "神魂", joules: "J", power: "战力" });
    const actionNames = Object.freeze({ qi: "凝气", body: "锻体", heart: "炼心", soul: "神魂" });
    const lateEffects=Object.freeze({
      divineBody:'气、体获取',lawFusion:'烙印·法则进度',trueGodHeart:'全局 J、战力',thoughtUniverse:'N 获取',
      undying:'气、体及其 J、战力来源',leafHeaven:'全局 J、战力',selfTransformation:'N、N²、N^k 获取',sacrificeDao:'N^k 获取'
    });
    const families = [["golden", "金古黄梁"], ["human", "国术—人仙"], ["devour", "宇宙流"], ["shroud", "秘境流"]];
    const rows = [], abilities = [], challengeRows = [], summaryValues = [], heartRows = [], tabs = [], panels = [];
    let heartGroup, releaseActions;
    const abilityGroups = [];
    const settingsDialogs = [$("settings-dialog"), $("automation-dialog")];
    let nearby=true;
    const actionsVisible = () => rows.length > 0 && nearby && !document.hidden && !settingsDialogs.some(dialog => dialog.open) &&
      context.isControlVisible(rows[0].convert);
    let lastQuoteBatch = null, pendingQuotes = null, repeatQuote = null;
    function cancelPendingQuotes(reason="changed") {
      if (!pendingQuotes) return;
      if(!pendingQuotes.finished){metrics.cancelled++;metrics.lastCancel=reason;}
      window.clearTimeout(pendingQuotes.timer);
      pendingQuotes.worker?.cancel();
      for(const entry of pendingQuotes.queue)entry.work?.cancel();
      pendingQuotes.refresh?.numeric?.close();
      pendingQuotes.refresh?.effects.cancel();
      pendingQuotes.numeric?.close();
      pendingQuotes.effects.cancel();
      pendingQuotes=null;
    }
    function invalidateActionQuotes(reason="invalidated") { cancelPendingQuotes(reason); lastQuoteBatch = null; }
    function leaveActions() {
      repeatQuote=null;
      for (const row of rows) {
        row.cancelHold();row.freeScope=null;row.quoteOwner=null;
        if(!row.convert.disabled)row.convert.disabled=true;
      }
      invalidateActionQuotes("hidden-or-inactive");
    }
    let pending = false, activeFamily = "golden", purchaseCount = 1;
    const f = value => context.format(value, 3);
    // A rounded zero is not evidence that a conversion pays nothing.
    const quoteValue=value=>{
      const short=f(value);
      if(short!=="0" || !B.gt(value,0))return short;
      const digits=context.format(value,6);
      return digits==="0"?WIS.UI.Format.scientificMultiplier(value):digits;
    };
    const ingredients={qi:["joules"],body:["power"],heart:["qi","body"],soul:["qi","body","heart"]};
    const inputRule={
      heart:"取可用气与体的调和平均值，再除以 5。数量较少的材料影响更大。",
      soul:"先将气和体分别除以 10，再与心比较。三项的最小值和调和平均值各占一半。"
    };
    function readConversion(row){
      const data=row.reading;
      if(!data)return {title:actionNames[row.key],rows:[row.gain.textContent]};
      const {quote:p,free,inputs,stock}=data;
      const a=WIS.UI.Reading.amount;
      const terms=Object.entries(inputs).map(([k,v])=>["持有"+labels[k],a(v)]);
      const detail=[];
      const key=row.key;
      if(key==="qi"||key==="body"){
        const raw=inputs[key==="qi"?"joules":"power"],divisor=key==="qi"?10000:1000;
        detail.push(["基础投入",WIS.UI.Reading.formula([raw," ÷ ",divisor," = ",B.div(raw,divisor)])]);
      }else detail.push(inputRule[key]);
      if(p.efficiency!=null)detail.push(["兑换效率","×"+WIS.UI.Reading.factor(p.efficiency)]);
      const investment=p.investment??(p.investmentQuantity?WIS.Core.Amount.project(p.investmentQuantity):null);
      if(investment!=null)detail.push(["有效投入",a(investment)]);
      if(p.heartExponent!=null&&!B.eq(p.heartExponent,1))detail.push(["兑换指数",WIS.UI.Reading.factor(p.heartExponent)]);
      detail.push(free?"从零库存计算可达上限，只补当前库存和上限之间的差额。":"库存和资源间的差距会影响兑换效率。");
      detail.push("到账后库存达到 100 万会向下取整。实际到账为零时不扣费。");
      if(!p.allowed && p.reason)detail.push(p.reason);
      detail.push(["实际到账","+"+quoteValue(p.gain)+" "+labels[row.key]]);
      return {title:actionNames[row.key]+" · 兑换预览",lead:row.gain.textContent,
        rows:[row.costs.hidden?null:row.costs.textContent,...terms,["现有"+labels[row.key],a(stock)]],
        detail,resources:["martial-summary-"+row.key,...Object.keys(inputs).map(k=>["power","joules"].includes(k)?k:"martial-summary-"+k)],refresh:true};
    }
    const active = s => WIS.Core.Registries.isCultivationActive(s,"martial");
    const locked = () => pending || Boolean(context.getCatchUpStatus?.().locked);
    function positiveEntries(resources) {
      return Object.entries(resources || {}).filter(([, value]) => B.gt(value, 0));
    }
    function el(tag, text = "", className = "") {
      const node = document.createElement(tag); node.textContent = text; node.className = className; return node;
    }
    function button(text, id, handler) {
      const node = el("button", text, "primary-button"); node.type = "button"; node.id = id;
      if (handler) node.addEventListener("click", handler);
      return node;
    }
    async function perform(action, render, purchase = false) {
      if (locked() || !active(R.getState())) return false;
      if (purchase && context.session) {
        try { return await context.performSavedAction(() => action(R.getState()), () => {}); }
        finally { invalidateActionQuotes(); }
      }
      pending = true;
      try { return await context.performSavedAction(() => action(R.getState()), render); }
      finally { pending = false; invalidateActionQuotes(); render(); renderSummary(); }
    }
    function item(parent, name, description) {
      const article = el("article", "", "item-row"), content = el("div", "", "item-content"), control = el("div", "", "purchase-control");
      content.append(el("h2", name), el("p", description)); article.append(content, control); parent.append(article);
      return { article, content, control };
    }
    function group(parent, name, description, open = false) {
      const details = el("details", "", "upgrade-group"), summary = el("summary"), copy = el("span");
      const subtitle = el("small", description);
      copy.append(el("b", name), subtitle); summary.append(copy);
      const list = el("div", "", "item-list"); details.append(summary, list); details.open = open; parent.append(details);
      return { details, list, subtitle };
    }
    function switchFamily(key, focus = false) {
      const changed = activeFamily !== key;
      if (changed) context.rememberScroll();
      activeFamily = key;
      for (const tab of tabs) {
        const selected = tab.dataset.martialPage === key;
        tab.classList.toggle("active", selected); tab.setAttribute("aria-selected", String(selected));
        tab.tabIndex = selected ? 0 : -1;
        if (selected && focus) tab.focus();
      }
      for (const panel of panels) {
        const selected = panel.dataset.martialBranch === key;
        panel.hidden = !selected; panel.classList.toggle("active", selected);
      }
      if (changed) { renderCultivation(); context.restorePageScroll(); }
    }
    function mountActions(){
      const actions = el("div", "", "upgrade-groups martial-section"); actions.id = "martial-actions"; actions.hidden = true;
      const actionGroup = group(actions, "武道行动", "", true);
      context.initialOpen?.(actionGroup.details);
      const rules=el("button","规则说明","action-info");
      rules.id="martial-action-rules";
      rules.type="button";
      rules.setAttribute("aria-haspopup","dialog");
      actionGroup.subtitle.previousElementSibling.append(rules);
      actionGroup.details.addEventListener("toggle", () => { if (!actionGroup.details.open) leaveActions(); });
      const descriptions = { qi: "将J凝练为气。", body: "将战力转为体。", heart: "以气、体炼心。", soul: "以气、体、心凝练神魂。" };
      for (const key of M.resourceKeys) {
        const row = item(actionGroup.list, actionNames[key], descriptions[key]); row.article.id = "martial-action-" + key;
        row.control.className = "action-control";
        row.article.classList.add("action-card");
        const costs=el("small");
        const previewLine=el("p","","martial-action-preview"), gainLabel=el("em"), gain=el("b");
        previewLine.append(gainLabel,gain);
        WIS.UI.Reading.link(previewLine,()=>readConversion(row),"查看"+actionNames[key]+"的投入与实际收益");
        const convert = button(actionNames[key], "martial-convert-" + key);
        // Visibility observers can run a frame after mount. No conversion
        // may start before its first confirmed estimate.
        convert.disabled=true;
        Object.assign(row, {key, costs, gainLabel, gain, convert, awaitingQuote:false, resumeHold:null});
        const convertOnce = () => {
          // A held action must wait for a new confirmed quote after each commit.
          row.freeScope=null;
          repeatQuote=key==="heart" || key==="soul"
            ? {row,owner:displayOwner(R.getState()),attempts:0} : null;
          return perform(s => M.convert(s, key), renderActions);
        };
        let holdOwner;
        row.cancelHold = context.bindHoldButton(convert, () => {
          holdOwner = displayOwner(R.getState());
          return convertOnce();
        }, {
          managedCommit: true, repeatAction: convertOnce,
          canRepeat: () => !locked() && holdOwner === displayOwner(R.getState()) && active(R.getState()) && actionsVisible(),
          waitForRepeat(resume) {
            if (!row.awaitingQuote) return null;
            row.resumeHold = resume;
            return () => { if (row.resumeHold === resume) row.resumeHold = null; };
          }
        });
        // Move a requested local row to the front for one slice only.
        const prioritize=()=>{
          const batch=pendingQuotes;
          if(!batch||batch.worker)return;
          const i=batch.queue.findIndex(entry=>entry.row===row);
          if(i>0)batch.queue.unshift(batch.queue.splice(i,1)[0]);
        };
        row.article.addEventListener('pointerenter',prioritize);
        row.article.addEventListener('pointerdown',prioritize);
        row.control.append(previewLine,costs,convert);
        rows.push(row);
      }
      $("ordinary-actions-panel").append(actions);
      let observer;
      if(typeof IntersectionObserver==='function'){
        observer=new IntersectionObserver(entries=>{
          if(!actions.isConnected)return;
          const next=entries[entries.length-1].isIntersecting;
          if(next===nearby)return;
          nearby=next;
          if(nearby)renderActions();else leaveActions();
        },{rootMargin:'240px 0px'});
        observer.observe(actions);
      }
      const hideQuotes = () => { if (!actionsVisible()) leaveActions(); };
      $("big-number-tabs").addEventListener("click", hideQuotes);
      // The settings dialog hands off directly to automation. Observe their final
      // open state together, including Escape and the legacy dialog fallback.
      const settingsVisibility = new MutationObserver(() => {
        if (actionsVisible()) renderActions();
        else leaveActions();
      });
      for (const dialog of settingsDialogs) settingsVisibility.observe(dialog, {attributes:true, attributeFilter:["open"]});
      releaseActions = () => {
        observer?.disconnect();
        settingsVisibility.disconnect();
        $("big-number-tabs").removeEventListener("click", hideQuotes);
        leaveActions();
        actions.remove();
        rows.length = 0;
        nearby = true;
        releaseActions = null;
      };

    }
    function mountCultivation(){
      const cultivation = $("martial-progress");
      const overview = el("div", "", "martial-overview");
      const sources = el("p", "", "martial-note"); sources.id = "martial-sources"; sources.hidden = true; overview.append(sources);
      const finalSources = el("p", "", "martial-note"); finalSources.id = "martial-final-sources";
      finalSources.title = "按当前状态分别结算各项武道来源，包含倍率、挑战限制与软上限；各项预览不代表全部来源合并后的总收益。";
      overview.append(finalSources);
      heartGroup = group(overview, "心 · 量级软上限", "");
      heartGroup.list.classList.add("martial-heart-table"); heartGroup.list.id = "martial-heart-table";
      heartGroup.list.append(el("p", "按当前库存判定，需求按整心显示。阈值前最多弱化60%，达标后完全解除。"));
      for (const stage of WIS.Core.Config.softcaps) {
        const need = M.heartRequirement(stage);
        const whole = Math.ceil(B.toNumber(need));
        const literal = C.lateHeartThresholds[stage.name];
        const target = literal !== undefined ? BigInt(literal).toLocaleString("en-US") :
          Number.isSafeInteger(whole) ? whole.toLocaleString("en-US") : "约 " + f(need);
        const value = el("div");
        heartGroup.list.append(value);
        heartRows.push({ stage, target, value });
      }
      heartGroup.details.addEventListener("toggle", () => {
        if (heartGroup?.details.open && active(R.getState())) renderHeart(R.getState());
      });

      const tablist = el("div", "", "cultivation-tabs"); tablist.setAttribute("role", "tablist"); tablist.setAttribute("aria-label", "武道界面"); cultivation.append(tablist);
      const toolbar = el("div", "", "martial-toolbar");
      const filter = button("隐藏已满级", "toggle-martial-filter", async () => {
        await context.savePreference("hideMaxedMartialAbilities", !R.getState().hideMaxedMartialAbilities);
        renderCultivation();
      });
      filter.className = "secondary-button";
      const quantity = el("label", "每项", "martial-quantity");
      const count = el("select"); count.id = "martial-buy-count";
      count.setAttribute("aria-label", "单项购买数量");
      for (const value of [1,5,10,"max"]) {
        const option = el("option", value === "max" ? "最大" : value + " 级");
        option.value = String(value); count.append(option);
      }
      count.addEventListener("change", () => {
        context.cancelPurchaseQueue();
        purchaseCount = count.value === "max" ? "max" : Number(count.value);
        renderCultivation();
      });
      quantity.append(count);
      const familyBuy = button("购买本路线", "martial-buy-family", async () => {
        const family = activeFamily, name = families.find(([key]) => key === family)[1];
        if (locked() || !window.confirm("购买「"+name+"」全部可购能力？优先解锁，再尽量升级。\n将消耗相应资源，跳过占用名额的新内功和长生诀。"+(family==="human"?"\n手动购买包括穴窍，即使关闭自动升级也会尽量买满。":""))) return;
        const ok = await perform(s => M.buyFamily(s, family), () => { renderCultivation(); renderActions(); });
        if (!ok) context.showNotice("本路线暂无可批量购买的能力。");
      });
      familyBuy.className = "secondary-button";
      toolbar.append(quantity, familyBuy, filter);
      const empty = el("p", "本路线可见强化均已满级，可切换至显示全部。", "martial-note");
      empty.id = "martial-filter-empty"; empty.hidden = true;
      cultivation.append(overview, toolbar, empty);
      for (const [key, name] of families) {
        const tab = button(name, "martial-" + key + "-tab", () => switchFamily(key));
        tab.className = "cultivation-tab"; tab.dataset.martialPage = key;
        tab.setAttribute("role", "tab"); tab.setAttribute("aria-controls", "martial-" + key + "-panel");
        tab.addEventListener("keydown", event => {
          const index = tabs.indexOf(tab);
          const next = event.key === "ArrowRight" ? (index + 1) % 4 : event.key === "ArrowLeft" ? (index + 3) % 4 : event.key === "Home" ? 0 : event.key === "End" ? 3 : -1;
          if (next < 0) return; event.preventDefault(); switchFamily(families[next][0], true);
        });
        tabs.push(tab); tablist.append(tab);
        const panel = el("section", "", "cultivation-subpage"); panel.id = "martial-" + key + "-panel"; panel.dataset.martialBranch = key;
        panel.setAttribute("role", "tabpanel"); panel.setAttribute("aria-labelledby", tab.id); panels.push(panel); cultivation.append(panel);
      }
      cultivation.append(heartGroup.details);
      switchFamily(activeFamily);
    }

    function mountFamily(key) {
      const panel = panels.find(p => p.dataset.martialBranch === key);
      if (panel.firstChild) return;
      const groups = el("div", "", "upgrade-groups"); panel.append(groups);
      const categories = key === "golden"
        ? [["inner", "内功", "首次解锁占用 1 个名额，升级不再占用。太玄经不占名额。"], ["moves", "招式", "提升武道来源与转换效率。"], ["jueji", "绝技", "各门绝技的加成不同，点效果可查看当前倍率和解锁条件。"], ["shengong", "神功", "长生诀、天魔策、慈航剑典、战神图录"], ["special", "特殊能力", "挑战资格与内功名额。"], ["huntian", "浑天宝鉴", "气越多，对应量级强化的收益加成越高，最高增加50%。"]]
        : key === "devour" ? [["devour", "宇宙流", "基因与精神修炼，提升武道资源获取。"]]
        : key === "shroud" ? [["shroud", "秘境流", "根据气、体、心增强已有强化。"],["special","特殊","挑战资格与五境修行。"]]
        : [["strength", "劲力", "明劲、暗劲、化劲、罡劲、丹劲"], ["body", "肉身", "易筋、易骨、易髓"], ["boxing", "国术", "拳法与武道修行"], ["special", "特殊能力", "挑战资格与特殊功法"]];
      const categoryLists = new Map(categories.map(([category, name, description], index) => {
        const {details,list} = group(groups, name, "", index === 0);
        const summary = details.querySelector("summary");
        summary.textContent = "";
        const title = WIS.UI.Reading.groupTitle(summary, name, () => {
          const s = R.getState(), rows = category === "inner" ? slotSummary(s) : [];
          const visible = abilities.filter(a => a.article.parentNode === list && !a.article.hidden);
          const learned = visible.filter(a => M.abilityLevel(s,a.definition.key) > 0);
          if (category !== "inner") rows.push(["列表中已学",learned.length+" / "+visible.length]);
          return {title:name,lead:description,rows,refresh:true};
        });
        if (category === "inner") {
          const slots = el("small");
          slots.id = "martial-slots";
          title.append(slots);
        }
        return [category,list];
      }));
      for (const list of categoryLists.values()) {
        abilityGroups.push({family:key, details:list.closest("details"), list});
      }
      for (const a of C.abilities.filter(a => (a.family || a.group || a.branch) === key)) {
        const category = a.key==="emperorTribulation" ? "special" : key !== "human" ? a.branch : ["mingJin", "anJin", "huaJin", "gangJin", "danJin"].includes(a.key) ? "strength" : ["yiJin", "yiGu", "yiSui"].includes(a.key) ? "body" : ["stealHeaven", "innerHarmony", "reverseArt", "innate"].includes(a.key) ? "special" : "boxing";
        const name = key === "golden" ? a.name.replace(/^(内功|招式|绝技)·/,"") : a.name;
        const row = item(categoryLists.get(category), name, a.description.replace('心、魂','心、神魂'));
        row.content.querySelector("p").hidden = true;
        row.article.id = "martial-ability-" + a.key;
        const level = el("span"), requirements = el("small"), price = el("small", "", "martial-ability-price"), reason = el("small", "", "martial-reason");
        const multi = a.maxLevel > 1 && a.key !== "longXiang";
        const buy = button("解锁", "martial-buy-" + a.key);
        context.bindPurchaseClick(buy, () => {
          const count = purchaseCount;
          return perform(s => multi && count !== 1 ? M.buyBatch(s, a.key, count) : M.buy(s, a.key),
            () => { renderCultivation(); renderActions(); }, true);
        }, multi);
        const effect = el("small", "", "martial-ability-effect"), nextEffect = el("small", "", "martial-ability-next");
        row.content.append(effect, nextEffect, requirements);
        WIS.UI.Reading.link(effect,()=>abilityReading(a.key),"查看"+a.name+"的效果与条件");
        const quote = el("div", "", "martial-quote");
        quote.append(price,reason);
        row.control.append(level,quote);
        if (a.key === "acupoints") {
          const actions=el("div","","martial-purchase-actions");
          const toggle = button("", "martial-ability-automation");
          toggle.className = "secondary-button";
          toggle.hidden = true;
          toggle.setAttribute("aria-label","全部武道能力自动升级");
          actions.append(buy,toggle);
          row.control.append(actions);
        } else row.control.append(buy);
        abilities.push({ definition: a, multi, ...row, effect, nextEffect, level, requirements, price, reason, buy });
      }
    }

    function release() {
      releaseActions?.();
      if (!panels.length) return;
      $("martial-progress").textContent = "";
      abilities.length = abilityGroups.length = heartRows.length = tabs.length = panels.length = 0;
      heartGroup = null;
    }

    function mountSummary() {
      const summary = el("div", "", "martial-summary"); summary.id = "martial-summary"; summary.hidden = true;
      for (const key of M.resourceKeys) {
        const row = el("div", "", "resource-row"), wrap = el("div", "", "resource-value"), value = el("strong"); value.id = "martial-summary-" + key;
        const rate=el("small"); rate.id=value.id+"-rate";
        wrap.append(value,rate); row.append(el("span", labels[key]), wrap); summary.append(row); summaryValues.push({ key, value, row });
      }
      $("special-resources").append(summary);
    }

    function mountChallenges() {
      // Fill the martial group already created by the shared challenge catalog.
      const challenges = $("challenge-list").querySelector('[data-catalog-system-group="武道"]');
      challenges.id = "martial-challenges";
      challenges.querySelector(".catalog-empty")?.remove();
      const challengeCount = el("p", "", "martial-note"); challengeCount.id = "martial-challenge-count"; challenges.append(challengeCount);
      const note = el("p", "开启挑战会重置资源与能力。无龙心法退出时直接结算心的纪录。", "martial-note"); challenges.append(note);
      const list = challenges.querySelector(".item-list") || el("div", "", "item-list"); challenges.append(list);
      for (const [key, name, description, reward] of [
        ["martialStealHeaven", "盗天机", "挑战中关闭心对正常量级软上限的解除与弱化。目标：当前心达到30。", "按当前心提升气、体获取指数，解锁自动炼心。"],
        ["martialIntentQi", "意与气合", "气提供的J来源停用。目标：当前气≥100，且J≥1e9。", "气的J来源×3。三合挑战全部完成后解锁自动神魂。"],
        ["martialHeartIntent", "心与意合", "炼心效率减半。目标：当前心≥40。", "炼心效率×2。三合挑战全部完成后解锁自动神魂。"],
        ["martialQiPower", "气与力合", "J与战力失衡时降低领先侧的兑换效率。目标：气、体各≥200，J≥4.184e9，战力≥4.184e8。", "完成三合之一；三合全部完成解锁自动神魂。"],
        ["martialMeridians", "任督二脉", "占名额内功只允许一项。目标：当前气≥500、体≥500、心≥120。", "内功名额+2，获得先天成就提升气获取。"],
        ['martialHeartless','无心','心的加成和支撑失效。目标：达到爆城量级。','炼心不再消耗气、体。'],
        ['martialSoulWound','神伤','神魂获取指数为 0.5。目标：达到爆国量级。','神魂兑换不再消耗气、体、心。'],
        ['martialAutumn','秋风未动蝉先觉','心不再弱化或解除普通J/战力软上限。目标：体≥20000、心≥2000、J≥3.033e16、战力≥3.033e15。','心获取×50。'],
        ['martialSunMoon',WIS.Core.Config.challenges.martialSunMoon.name,'气、体、心、神魂各自按本项库存减产，除数为 1 + log10(1 + 库存)/4。目标：本轮达到爆星量级。',WIS.Core.Config.challenges.martialSunMoon.rewardDescription],
        ['martialDragon','化龙','仅秘境流能力生效且可购买；基础资源转换保留。目标：挑战内解锁化龙九变1级。','体越多，化龙九变对打岩的加成越强。'],
        ['martialSeverDao','仙三斩道','J和战力获取减慢，原本的收益越高，削弱越明显。目标：战力达到地表（'+f(WIS.Core.Config.challenges.martialSeverDao.targetMartialPower)+'）。','心对登仙台炼化神魂的加成增强。'],
        ['martialEmperor','大帝劫','气、体、心、神魂获取指数为0.75。目标：战力达到宇宙结构。','解锁秘境流·5境合一。'],
        ['martialDragonless',WIS.Core.Config.challenges.martialDragonless.name,'挑战期间无法获得神魂。主动退出时，按当时持有的心刷新最高纪录。',WIS.Core.Config.challenges.martialDragonless.rewardDescription]
      ]) {
        const [rule,goal] = description.split("目标：");
        const target=key==="martialDragonless"?"禁用神魂获取 · 退出时以当前心刷新纪录":goal;
        const row = item(list, name, "目标 · "+target.replace(/。$/,""));
        row.article.dataset.challengeKey = key; row.article.dataset.catalogSystem = "武道";
        row.article.id = "martial-challenge-" + key;
        const prerequisiteKey = WIS.Core.Config.challenges[key]?.martialPrerequisite;
        const prerequisite = C.abilities.find(a => a.key === prerequisiteKey);
        if (WIS.Core.Config.challenges[key]?.unlockAchievementKey === 'martialGrandHarmony') row.content.append(el('p','开启资格：取得武道成就·大三合。'));
        else if(key==='martialDragonless')row.content.append(el('p','开启资格：武道成就·单体。'));
        else if(key==='martialAutumn')row.content.append(el('p','开启资格：成就·打破虚空，见神不坏；资格获得后永久保留。'));
        else if (key === "martialEmperor") row.content.append(el("p", "在秘境流购买大帝劫后永久解锁。"));
        else if (prerequisite) row.content.append(el("p", `开启资格：解锁${prerequisite.name}；资格获得后永久保留。`));
        const note = row.content.querySelector("p + p");
        if (note) note.hidden = true;
        const rewardRule=WIS.Core.Config.challenges[key]?.rewardDescription||reward;
        const brief={
          martialStealHeaven:"心提升气、体获取 · 自动炼心",
          martialIntentQi:"气的 J 来源 ×3 · 内三合之一",
          martialHeartIntent:"炼心效率 ×2 · 内三合之一",
          martialQiPower:"内三合之一",
          martialMeridians:"内功名额 +2 · 凝气效率 ×2",
          martialDragonless:"气、体、心、神魂获取随纪录提升"
        }[key];
        const rewardText = el("p","奖励 · "+(brief||rewardRule),"challenge-prize");
        row.content.append(rewardText);
        const status = el("span");
        WIS.UI.Reading.challenge(row.content.querySelector("h2"),()=>({
          target,rule,status:status.textContent,reward:rewardRule,
          notes:[note?.textContent,"入场重置资源与能力。",row.record]
        }));
        const start = button("开启挑战", "martial-challenge-button-" + key, () => {
          if (locked() || !active(R.getState())) return;
          if (R.getState().activeChallenge === key) context.exitChallenge(key); else context.startChallenge(key);
          context.completePlayerAction(); renderChallenges(); renderSummary();
        });
        row.control.append(status, start); challengeRows.push(Object.assign(row,{key,status,start}));
      }
    }
    function actionRules(s,stocks) {
      const {acupoints,...abilities}=M.get(s).abilities;
      return JSON.stringify([
        s.cultivation.active,s.cultivation.additional,s.activeChallenge,s.meta.infinity?.rebirthCount,
        WIS.Cultivation.Science.contractMultiplier(s.cultivation.systems.science),
        // Automatic acupoint levels change while a preview is running.
        // Refresh estimates periodically, but never carry a changed cost mode.
        abilities,rows.map(row=>M.freeConversion(s,row.key)),M.soulBlocked(s),s.challengeCompletions,Object.keys(s.meta.achievements),
        [s.joules,s.power,...stocks].map(value=>B.gt(value,0))
      ]);
    }
    const displayOwner=s=>context.session?.displayOwner() ?? s;
    function setQuoteAvailability(row,disabled,awaiting = false) {
      if(row.convert.disabled!==disabled)row.convert.disabled=disabled;
      row.awaitingQuote = awaiting;
      if (!awaiting && row.resumeHold) {
        const resume = row.resumeHold;
        row.resumeHold = null;
        // Finish publishing this quote before a held pointer can submit again.
        queueMicrotask(resume);
      }
    }
    function disableQuote(row,message,awaiting = false,reason = "") {
      context.setActionFailure(row.article,reason);
      row.convert.classList.remove("auto-free");
      row.quoteOwner=null;
      row.reading=null;
      if(!row.costs.hidden)row.costs.hidden=true;
      setText(row.costs,"");
      row.costs.classList.remove("free-conversion");
      setText(row.gainLabel,"");
      setText(row.gain,message);
      setQuoteAvailability(row,true,awaiting);
    }
    // Ability levels affect the estimate. Only retain an already enabled free
    // action in the same run, with its sources present. convert() rechecks it.
    function freeQuoteScope(s) {
      return JSON.stringify([s.cultivation.active,s.cultivation.additional,s.activeChallenge,s.meta.infinity?.rebirthCount,
        WIS.Cultivation.Science.contractMultiplier(s.cultivation.systems.science)]);
    }
    function hasFreeSource(s,key,[qi,body,heart]) {
      if(key==="qi")return B.gt(s.joules,0);
      if(key==="body")return B.gt(s.power,0);
      return B.gt(qi,0) && B.gt(body,0) && (key!=="soul" || B.gt(heart,0));
    }
    function waitForQuotes(owner,s,stocks) {
      const scope=s && freeQuoteScope(s);
      for(const row of rows){
        if(row.quoteOwner!==owner){
          disableQuote(row,"正在计算收益…",true);
          continue;
        }
        const keep=s && !row.convert.disabled && row.freeScope===scope &&
          M.freeConversion(s,row.key) && hasFreeSource(s,row.key,stocks);
        setQuoteAvailability(row,!keep,true);
      }
    }
    // Automatic top-ups alternate between a positive gap and the cap. Keep
    // their appearance tied to the mode, never to the transient gain.
    function syncAutoMode(row,s) {
      const auto=M.get(s).automation[row.key]!==false && M.automaticUnlocked(s,row.key) &&
        M.freeConversion(s,row.key) && !(row.key==="soul" && M.soulBlocked(s));
      if(row.convert.classList.contains("auto-free")!==auto){
        row.convert.classList.toggle("auto-free",auto);
        if(row.costs.classList.contains("free-conversion"))setText(row.costs,auto?"免消耗 · 自动兑换":"免消耗");
      }
    }
    function publishQuote(row,s,p,owner) {
      if(p.precisionLimited) {
        disableQuote(row,p.reason,false,"当前精度下无法确认可兑换的数量，本次未扣除资源。");
        return;
      }
      context.setActionFailure(row.article,"");
      syncAutoMode(row,R.getState());
      const costs=positiveEntries(p.costs || p.consumed).map(([key,value])=>quoteValue(value)+" "+(labels[key] || key));
      const free=M.freeConversion(s,row.key);
      const costText=free ? (row.convert.classList.contains("auto-free")?"免消耗 · 自动兑换":"免消耗") : costs.length ? "消耗 "+costs.join("、") : "";
      const rewards=positiveEntries(p.heartRewards);
      const bonus=rewards.length ? "；消耗心额外获得："+rewards.map(([key,value])=>"+"+f(value)+" "+labels[key]).join("、") : "";
      setText(row.costs,costText);
      row.costs.classList.toggle("free-conversion",free);
      if(row.costs.hidden!==!costText)row.costs.hidden=!costText;
      setText(row.gainLabel,"预计 ");
      const inputs=Object.fromEntries(ingredients[row.key].map(k=>[k,k==="power"||k==="joules"?s[k]:M.amount(s,k)]));
      row.reading={quote:p,inputs,stock:M.amount(s,row.key),free};
      const missing=Object.keys(inputs).filter(k=>B.eq(inputs[k],0)).map(k=>labels[k]);
      const blocked=row.key==="soul" && M.soulBlocked(s);
      const reason=blocked?"挑战中无法获得神魂":missing.length?"缺"+missing.join("、"):
        p.reason==="投入不足或没有可表示的收益"?"可用投入不足":p.reason;
      const zero=!p.allowed && missing.length && !blocked && B.eq(p.gain,0);
      setText(row.gain,!p.allowed && reason ? (zero?"+0 "+labels[row.key]+" · ":"")+reason : "+"+quoteValue(p.gain)+" "+labels[row.key]+bonus);
      row.quoteOwner=owner;
      row.freeScope=free ? freeQuoteScope(s) : null;
      setQuoteAvailability(row,!p.allowed || !B.gt(p.gain,B.ZERO));
    }
    // A conversion can leave positive balances below the next price. Recheck
    // the tapped row on new income without extending the four-row cache.
    // Display values can request a quote, never authorize a conversion.
    function repeatReady(s,owner,stocks,now,failed) {
      const request=repeatQuote;
      if(!request)return false;
      const {row}=request;
      if(owner!==request.owner || !row.convert.disabled || failed.has(row.key) ||
         request.attempts>=4 || now>request.until){
        repeatQuote=null;
        return false;
      }
      if(!(now>=request.next) || !hasFreeSource(s,row.key,stocks))return false;
      return ingredients[row.key].some(k=>!B.eq(M.amount(s,k),row.reading.inputs[k])) ||
        B.lt(M.amount(s,row.key),row.reading.stock);
    }
    function startQuotes(s,owner,rules,failed,only=null) {
      const snapshot=WIS.Core.State.cloneForSimulation(s);
      const batch={owner,rules,snapshot,started:performance.now(),ready:new Map(),effects:WIS.Core.Effects.createFrozenScope(snapshot),
        queue:(only?[only]:rows.filter(row=>!failed.has(row.key))).map(row=>({row,work:null})),timer:null};
      pendingQuotes=batch;metrics.started++;
      const request={keys:batch.queue.map(entry=>entry.row.key)};
      function publish(row,source,quote){
        publishQuote(row,source.snapshot,quote,owner);
        const wait=Math.round(performance.now()-source.started);
        metrics.rowWaitMs[row.key]=wait;
        if(metrics.firstReadyMs[row.key]===undefined)metrics.firstReadyMs[row.key]=wait;
        const now=Date.now();
        batch.ready.set(row,now);
        if(repeatQuote?.row===row){
          if(!row.convert.disabled || quote.precisionLimited || repeatQuote.owner!==owner)repeatQuote=null;
          else{
            if(repeatQuote.until===undefined)repeatQuote.until=now+4000;
            repeatQuote.next=now+150*(2**repeatQuote.attempts);
          }
        }
      }
      // One refresh group at a time, only while a first quote is outstanding.
      // It owns its own newer snapshot and cannot replace a stalled proof.
      batch.refreshReady=(live,now)=>{
        if(batch.worker||!batch.ready.size||batch.queue.some(entry=>entry.refresh)||
            live.core.runtime.timeLedger.pendingContinuousTime?.some(p=>p.source==='online'&&p.clock>=1))return;
        const stale=rows.filter(row=>!failed.has(row.key)&&now-batch.ready.get(row)>=3000);
        if(!stale.length)return;
        batch.refresh?.numeric?.close();batch.refresh?.effects.cancel();
        const current=WIS.Core.State.cloneForSimulation(live);
        batch.refresh={snapshot:current,started:performance.now(),effects:WIS.Core.Effects.createFrozenScope(current)};
        for(const row of stale)batch.queue.push({row,refresh:true});
        metrics.partialRefreshes++;
      };
      const finish=()=>{
        batch.finished=true;
        if(!only)lastQuoteBatch={owner,rules,failed,at:Date.now()};
      };
      const currentRules=live=>actionRules(live,rows.map(r=>M.amount(live,r.key)))===rules;
      // Keep the independent round-robin path for unavailable workers and row
      // errors. It can publish the other three actions even if one stalls.
      metrics.workerAvailable=!!(typeof Worker==='function'&&WIS.Simulation.MathWorkerBundle&&WIS.Simulation.MathWorker);
      if(metrics.workerAvailable){
        batch.worker=WIS.Simulation.MathWorker.createWork('martial-preview',snapshot,request,{
          previewWire:{snapshot,requestQuote:context.requestQuote,domain:context.confirmedDomain?.(s)},urgent:!!only||!lastQuoteBatch,
          isCurrent:()=>pendingQuotes===batch,
          local:()=>{throw Error('武道预览转为逐行计算');}
        });
      }
      const run=()=>{
        if(pendingQuotes!==batch)return;
        const live=R.getState();
        if(!actionsVisible()) { leaveActions();return; }
        if(locked() || !active(live) || displayOwner(live)!==owner) { invalidateActionQuotes();renderActions();return; }
        try {
          if(batch.worker){
            try{
              if(!batch.worker.advance().done){
                if(batch.worker.waiting()){
                  batch.waiting=true;
                  batch.worker.onReady(()=>{if(pendingQuotes===batch&&batch.waiting){batch.waiting=false;schedule();}});
                }else schedule();
                return;
              }
              if(!currentRules(live)){invalidateActionQuotes();renderActions();return;}
              const result=batch.worker.result();
              for(const [i,entry] of batch.queue.entries())publish(entry.row,batch,result.rows[i].quote);
              metrics.workerCompleted++;finish();return;
            }catch(error){
              batch.worker.cancel();batch.worker=null;metrics.fallbacks++;
            }
          }
          const next=batch.queue.shift(),row=next.row,source=next.refresh?batch.refresh:batch;
          try {
            // Only pure numeric preparation is shared. Each row retains its
            // private proof and may fail or yield independently of the others.
            const math=WIS.Core.CertifiedRankMath;
            if(!next.work){
              if(!source.numeric)source.numeric=math.createNumericScope();
              next.work=math.createWork(()=>
                R.withEvaluationState(source.snapshot,()=>M.preview(source.snapshot,row.key),{effects:source.effects.run}),
                {numericScope:source.numeric});
            }
            const started=performance.now();
            const slice=next.work.advance({minimumOperations:8,maximumOperations:256,deadline:started+5});
            metrics.localSlices++;
            metrics.localMaxSliceMs=Math.max(metrics.localMaxSliceMs,performance.now()-started);
            if(slice.done){
              const quote=next.work.result();
              next.work.cancel();
              if(!currentRules(live)){invalidateActionQuotes();renderActions();return;}
              publish(row,source,quote);
            }else{
              // One expensive quote cannot occupy the slices for every conversion.
              batch.queue.push(next);
            }
          } catch(error) {
            next.work?.cancel();
            WIS.Core.Save.diagnose("martial-preview-"+row.key,error);
            metrics.failedRows++;failed.add(row.key);
            disableQuote(row,"本项收益暂时无法计算，收起并重新展开可重试。",false,WIS.UI.ActionView.previewFailure(error).details);
          }
          if(batch.queue.length)schedule();
          else {metrics.localCompleted++;finish();}
        } finally {
          // Pending work and its immutable snapshot live only until the next
          // scheduled slice. Release them on completion or a failed quote.
          if(pendingQuotes===batch && batch.timer===null && !batch.waiting)cancelPendingQuotes();
        }
      };
      const schedule=()=>{batch.timer=window.setTimeout(()=>{batch.timer=null;run();},0);};
      schedule();
    }
    // Follow confirmed publications, even when the full page is throttled.
    // Do not poll or start parallel work while a previous quote is pending.
    function refreshConversion() {
      if(!repeatQuote || pending || pendingQuotes || !lastQuoteBatch)return;
      const now=Date.now();
      if(now>repeatQuote.until || repeatQuote.attempts>=4){repeatQuote=null;return;}
      if(now>=repeatQuote.next)renderActions();
    }
    function renderActions() {
      const s=R.getState(), enabled=active(s);
      if(!rows.length){
        if(!enabled)return;
        mountActions();
      }
      const panel=$("martial-actions");
      if(panel.hidden!==!enabled)panel.hidden=!enabled;
      if(!enabled || !actionsVisible()){
        leaveActions();
        if(!enabled)for(const row of rows){row.quoteOwner=null;if(!row.convert.disabled)row.convert.disabled=true;}
        return;
      }
      if(locked()){
        if(context.getCatchUpStatus?.().locked){
          leaveActions();
          for(const row of rows)disableQuote(row,"结算期间暂停收益预览。");
        }else{
          invalidateActionQuotes();
          waitForQuotes(displayOwner(s));
        }
        return;
      }
      const stocks=rows.map(row=>M.amount(s,row.key));
      const owner=displayOwner(s), rules=actionRules(s,stocks), now=Date.now();
      for(const row of rows)if(row.quoteOwner===owner)syncAutoMode(row,s);
      if(pendingQuotes?.owner===owner && pendingQuotes.rules===rules){
        pendingQuotes.refreshReady(s,now);
        return;
      }
      cancelPendingQuotes();
      const reusable=lastQuoteBatch?.owner===owner && lastQuoteBatch.rules===rules;
      if(reusable && repeatReady(s,owner,stocks,now,lastQuoteBatch.failed)){
        repeatQuote.attempts++;
        startQuotes(s,owner,rules,lastQuoteBatch.failed,repeatQuote.row);
        return;
      }
      if(reusable && (lastQuoteBatch.failed.size===rows.length || now>=lastQuoteBatch.at && now-lastQuoteBatch.at<3000))return;
      if(!reusable)waitForQuotes(owner,s,stocks);
      // An existing usable quote can wait while the foreground queue drains.
      if(reusable&&s.core.runtime.timeLedger.pendingContinuousTime?.some(part=>part.source==='online'&&part.clock>=1))return;
      startQuotes(s,owner,rules,reusable?lastQuoteBatch.failed:new Set());
    }
    // Values come from the same read-only helpers used by production effects.
    function martialName(key) {
      return C.abilities.find(a=>a.key===key)?.name || key;
    }
    function slotSummary(s) {
      const names = C.abilities.filter(a=>a.slot && M.level(s,a.key)).map(a=>a.name);
      return [["内功名额", M.slotUsed(s)+" / "+M.slots(s)], names.length && ["已占用", names.join("、")],
        s.activeChallenge==="martialMeridians" && "任督二脉挑战中，内功名额限制为 1 个。"];
    }
    const qualificationChallenges = Object.freeze({
      stealHeaven:"盗天机", innerHarmony:"三合", innate:"任督二脉",
      shatterVoid:WIS.Core.Config.challenges.martialSunMoon.name, emperorTribulation:"大帝劫"
    });
    // A challenge can stay unlocked after the ability resets. Only the
    // ownership level from abilityView determines prices and the level cap.
    function abilitySummary(s, v) {
      const challenge = qualificationChallenges[v.key];
      if (challenge) {
        if (!v.level && !s.meta?.martialQualifications?.[v.key]) return ["解锁后", "获得"+challenge+"挑战资格"];
        return [v.level ? "当前效果" : "本轮未解锁", challenge+"挑战资格已获得"];
      }
      return [v.level ? "当前效果" : "解锁后", abilityEffect(s,v.key,v.level || 1)];
    }
    function abilityReading(key) {
      const s=R.getState(), v=M.abilityView(s,key);
      const fee=v.costResource, next=v.level<v.maxLevel, needs=positiveEntries(v.requirements);
      const training=key==="longXiang" && v.level;
      const visibleCost=next && !training, n=v.level || 1;
      const detail=[
        key==="jiuYang" && M.abilityEnabled(s,key) && s.activeChallenge!=="martialIntentQi" &&
          ["气提供的 J 倍率","2^"+n+" = ×"+f(M.abilityMultiplier(s,key,n))],
        v.slot && (v.level?"升级不额外占用名额。":"首次解锁占用 1 个内功名额。"),
        v.slot && slotSummary(s)[0],
        next && v.prerequisites.length && ["前置功法",v.prerequisites.map(martialName).join("、")],
        next && v.unlockNote, ...(!next?[]:needs.map(([k,value])=>[labels[k]+"要求（不扣除）",f(M.amount(s,k))+" / "+f(value)])),
        visibleCost && ["持有"+labels[fee],f(M.amount(s,fee))],
        visibleCost && ["本次消耗",f(v.cost)+" "+labels[fee]],
        next && v.reason && v.reason!==v.unlockNote && v.reason
      ].filter(Boolean);
      return {title:v.name, lead:v.effectText?.replace('心、魂','心、神魂'),rows:[
        ["等级",v.level+" / "+v.maxLevel],
        abilitySummary(s,v),
        next && v.level>0 && [training?"修炼后":"下一级",abilityEffect(s,key,v.level+1)]],
        detailTitle:"效果与条件",detail,
        resources:visibleCost?[...new Set([fee,...needs.map(([k])=>k)])].map(k=>"martial-summary-"+k):[],
        sources:key==="jiuYang" && v.level?["martialQiJ"]:null,refresh:true};
    }
    function abilityEffect(s, key, level) {
      const running = s.meta?.challenges?.activeChallenge ?? s.activeChallenge;
      if (M.essenceKeys.includes(key)) return "永久解锁烙印·"+(key==='dragonEssence'?'龙元':'凤元');
      if(!M.abilityEnabled(s,key))return "化龙挑战期间禁用";
      const tier = C.huntianForms.findIndex(([id]) => id === key) + 1;
      if (tier) return "对应强化收益增加 " + f(100 * (M.huntianFactor(s,tier,true) - 1)) + "%";
      if (key === "wind" || key === "cloud") return "额外"+(key === "wind" ? "气" : "体")+"的衰减前比例 "+f(B.mul(100,M.windCloudRatio(s)))+"%";
      if(key==='fistIntent')return '战力区域指数 ×'+f(M.abilityMultiplier(s,key,level));
      if(key==='myriadForms')return '体获取指数 ×1.10';
      if(key==='dragonTransform')return "打岩来源倍率 ×"+f(M.abilityMultiplier(s,key,level));
      if(!M.level(s,key)&&['daoAncestor','roadEnd','beyondDao'].includes(key))
        return {daoAncestor:'解锁武道多元宇宙产出',roadEnd:'解锁高阶多元升阶与产出',beyondDao:'抵达无限盒子量级'}[key];
      if(key==='daoAncestor')return '武道 N² 试算每秒 +'+f(WIS.Simulation.Compensation.previewProduction(s,'multiverseCoefficient',M.multiverseRate(s)));
      if(key==='roadEnd'){
        const H=WIS.Meta.HighMultiverse;
        return H.active(s)?'合计 '+H.symbol(H.get(s).order)+' 试算每秒 +'+f(WIS.Simulation.Compensation.previewProduction(s,H.key,H.rate(s))):'前往无限页升阶至 N³';
      }
      if(key==='beyondDao')return '武道 N^N 试算每秒 +'+f(WIS.Simulation.Compensation.previewProduction(s,'infiniteBoxCoefficient',M.infiniteBoxRate(s)));
      if(key==='redDustImmortal')return '古戈尔惩罚强度 ×'+f(M.abilityMultiplier(s,key,level));
      if(lateEffects[key]){
        const order=key==='selfTransformation'?'（k = '+WIS.Meta.HighMultiverse.get(s).order+'）':'';
        return lateEffects[key]+' ×'+f(M.abilityMultiplier(s,key,level))+order;
      }
      if(key==='fiveRealms')return "武道单体宇宙系数 N 试算每秒 +"+f(WIS.Simulation.Compensation.previewProduction(s,'universeCoefficient',M.fiveRealmsRate(s)));
      if(key==='immortalPlatform')return "神魂转换指数 "+f(M.abilityMultiplier(s,key,level));
      if(key==='warGod')return '库存过高或资源失衡时，减速指数减半';
      if(key==='shenJin')return '体产生战力的基础指数由1.25升至1.50，解锁见神不坏成就';
      if(key==='mindPlanet')return '凝气和锻体的基础投入均为1级的 '+f(level)+' 倍，随当前心增加';
      if(key==='innerWorld')return '按气和体中较少的库存计算。每秒炼心的基础投入为该库存的50%，炼化神魂为5%，气和体均不扣除';
      if(key==='divineKingdom')return '全局J、战力获取指数 '+f(M.abilityMultiplier(s,key,level));
      if(key==='fourPoles')return '元素化、极意的收益指数 '+f(M.abilityMultiplier(s,key,level))+'（需解锁原能力）';
      if(key==='otherShore')return '神速倍率额外 ×'+f(M.abilityMultiplier(s,key,level))+'（需解锁神速）';
      if(key==='daoPalace')return '杀意实质、能量循环倍率各额外 ×'+f(M.abilityMultiplier(s,key,level))+'（需解锁原能力）';
      if(key==='lifeCore')return '体独立战力来源 ×'+f(M.abilityMultiplier(s,key,level));
      if (key === "changSheng") {
        if (!M.get(s).abilities.changSheng) return "清空所有内功与龙象进度；初始自然气为0，内功价格 ×10";
        const p = M.captureChangSheng(s);
        const gain = WIS.Simulation.Compensation.previewProduction(s,'changSheng',M.changShengGain(p, 1, {frozen:true}));
        const rate = WIS.Core.Amount?.isAmount(gain) ? WIS.Core.Amount.project(gain) : gain;
        return `内功 ${p.kinds} 种；试算自然气 +${f(rate)}/秒（基础 ${f(p.base)}/秒）；内功价格 ×${10*(M.innerCount(s)+1)}`;
      }
      if (["tianMo","ciHang"].includes(key)) return `每消耗1心基础获得10${key === "tianMo" ? "气" : "体"}；实际收益按扣费后的资源计算减速`;
      if (["kuHai","mingQuan","shenQiao"].includes(key)) return `${{kuHai:"呼吸法",mingQuan:"极限运动",shenQiao:"鬼背战力"}[key]}倍率 ×${f(M.abilityMultiplier(s,key,level))}` + (key === "shenQiao" ? "；取消鬼背J惩罚（激活时生效）" : "（需解锁原强化）");
      if (key === "reverseArt") return running === "martialMeridians" ? "名额加成暂不生效（挑战限 1 项）" : "内功名额 +1";
      if (key === "qianKun") return `招式战力来源 +${f(B.mul(M.qiPowerSource(s, level),M.imprintMultiplier(s,'emperorImprint',.4)))}/秒`;
      if (key === "jiaYi") return "凝气、锻体效率 ×4；气的J来源、体的战力来源 ×0.5";
      if (["jiuYang", "longXiang"].includes(key) && running === "martialIntentQi") return "气的J来源已被挑战停用";
      const target = {
        geneEnergy: "凝气、锻体效率及直接气、体获取", crystalMeditation: "炼心、神魂兑换效率",
        gangJin: "战力获取", danJin: "凝气、锻体效率与长生诀基础产气",
        acupoints: "体的战力来源", fleshRebirth: "气的 J 来源", mingJin: "体的战力来源", anJin: "体的战力来源", huaJin: "体的战力来源",
        yiJin: "锻体效率", yiGu: "锻体效率", yiSui: "锻体效率",
        ganDong: "炼心效率", duGu: "炼心效率", sanTi: "J获取",
        taiJi: "J、战力获取", xingYi: "J、战力获取", baGua: "J、战力获取",
        jiuYang: "气的 J 来源", longXiang: "气的 J 来源", jiuYin: "战力获取",
        beiMing: "凝气效率", taiXuan: "凝气效率", xiangLong: "打岩来源",
        liuMai: "乾坤、降龙效果", yueNv: "神魂兑换效率", xiaoLi: "集中来源",
        lingXi: "集中来源", duoMing: "杀气来源", shenDao: "鬼脑来源"
      }[key];
      return `${target} ×${f(M.abilityMultiplier(s, key, level))}` + (key === "lingXi" && !s.intuitionPurchased ? "（需拥有直感）" : "");
    }
    function renderHeart(s) {
      const enabled = M.heartReliefEnabled(s);
      let next;
      for (const row of heartRows) {
        const reached = enabled && M.heartRemovesStage(s, row.stage);
        if (!reached && !next) next = row;
        if (!heartGroup.details.open) {
          if (next) break;
          continue;
        }
        const status = !enabled ? "挑战中停用" : reached ? "已解除" : `已弱化 ${f(B.mul(M.heartExponent(s, row.stage, 0), 100))}%`;
        setText(row.value, `${row.stage.name}：心 ${row.target} · ${status}`);
      }
      setText(heartGroup.subtitle, !enabled ? "当前挑战停用心的软上限效果"
        : next ? `下一档 · ${next.stage.name}，需 ${next.target} 心` : "普通量级软上限已全部解除");
    }
    const finalSourceIds = ["martialQiJ", "martialBodyPower", "martialQiPower"];
    function publishFinalSources(element, finals) {
      const amount=WIS.UI.Format.systemValue;
      const text = `气 +${amount(finals[0].final)} J/秒；体 +${amount(finals[1].final)} 战力/秒；招式 +${amount(finals[2].final)} 战力/秒。`;
      WIS.UI.SourcePreview.writeRecords(element,finals,context.format,{summary:text});
    }
    function renderCultivation() {
      const s = R.getState();
      if (!active(s) || !context.isControlVisible($("martial-progress"))) return;
      if (!panels.length) mountCultivation();
      mountFamily(activeFamily);
      if (activeFamily === "golden") setText($("martial-slots"), `名额 ${M.slotUsed(s)} / ${M.slots(s)}`);

      context.writeSourcePreview("martial-final-sources", finalSourceIds, false, null, publishFinalSources);
      renderHeart(s);
      const hiding = s.hideMaxedMartialAbilities === true;
      const filter = $("toggle-martial-filter");
      $("martial-buy-count").disabled = locked();
      let hiddenCount = 0, remaining = 0;
      for (const row of abilities) {
        const {key,family} = row.definition;
        if (family !== activeFamily) continue;
        // Decide eligibility before the visibility check so a reset or a higher cap can restore a hidden row.
        const gated = !s.unlockedAchievements.martialMiddleEra &&
          (row.definition.branch === "huntian" || key === "wind" || key === "cloud" || M.essenceKeys.includes(key) || M.middleHumanArts.includes(key));
        const maxed = !gated && hiding && M.abilityLevel(s, key) >= row.definition.maxLevel;
        if (maxed) hiddenCount++;
        if (!gated && !maxed) remaining++;
        if (row.article.hidden !== (gated || maxed)) row.article.hidden = gated || maxed;
        if (!context.isControlVisible(row.article)) continue;
        if (key === "acupoints") {
          const toggle = $("martial-ability-automation");
          const enabled = s.martialAbilityAutomationEnabled === true;
          toggle.hidden = !s.unlockedAchievements.martialHighEra;
          toggle.disabled = locked();
          toggle.setAttribute("aria-pressed", String(enabled));
          setText(toggle, "全部自动升级\n" + (enabled ? "已开启" : "已关闭"));
        }
        const v = M.abilityView(s, key);
        const preview = !v.level;
        const maxedOut = v.level >= v.maxLevel;
        const [label,effect] = abilitySummary(s,v);
        setText(row.level, v.level+"/"+v.maxLevel+" 级");
        row.level.hidden = !v.level || v.maxLevel===1 || row.definition.branch==="shengong";
        setText(row.effect, preview ? label+" · "+effect : effect);
        row.nextEffect.hidden = preview || maxedOut || row.definition.branch==="shengong";
        setText(row.nextEffect, row.nextEffect.hidden ? "" : (key==="longXiang"?"修炼后 · ":"下级 · ")+abilityEffect(s,key,v.level+1));
        const requirements = positiveEntries(v.requirements).map(([k,value])=>(labels[k]||k)+" ≥ "+f(value));
        const note = maxedOut ? "" : [requirements.length?"需 "+requirements.join("、")+"（不扣除）":"",v.unlockNote].filter(Boolean).join(" · ");
        setText(row.requirements,note);
        row.requirements.hidden = !note;
        const bulk = row.multi && purchaseCount !== 1 && v.maxLevel-v.level > 1;
        const caption = purchaseCount === "max" ? "买到最大" : "最多买" + purchaseCount + "级";
        row.price.hidden = maxedOut || key==="longXiang" && v.level>0;
        setText(row.price, row.price.hidden?"":(bulk?"下级 ":"消耗 ")+f(v.cost)+" "+(labels[v.costResource]||"神魂"));
        const firstUnlock=!v.level && !M.get(s).history?.unlockedAbilities[key];
        let reason = v.reason || (firstUnlock && s.unlockedAchievements.martialHighEra ? "首次需手动解锁" : "");
        if(reason==="前置能力未解锁")reason="需 "+v.prerequisites.filter(k=>!M.level(s,k)).map(martialName).join("、");
        if(reason==="当前资源未达到要求" || reason===v.unlockNote || reason==="已达上限")reason="";
        if(reason===labels[v.costResource]+"不足")reason="持有 "+f(M.amount(s,v.costResource));
        setText(row.reason,reason);
        row.reason.hidden=!reason;
        setText(row.buy, maxedOut ? "已满级" : bulk ? caption : v.level ? "升级" : "解锁");
        row.article.classList.toggle("at-cap", maxedOut);
        row.buy.disabled = locked() || !v.allowed; row.article.classList.toggle("purchased", v.level > 0);
      }
      for (const group of abilityGroups) {
        if (group.family !== activeFamily) continue;
        const empty = !group.list.querySelector(".item-row:not([hidden])");
        if (group.details.hidden !== empty) group.details.hidden = empty;
      }
      setText(filter, hiding ? hiddenCount ? "显示已藏 "+hiddenCount+" 项" : "显示全部" : "隐藏已满级");
      if (filter.getAttribute("aria-pressed") !== String(hiding)) filter.setAttribute("aria-pressed", String(hiding));
      $("martial-buy-family").disabled = locked() || remaining === 0;
      $("martial-filter-empty").hidden = remaining !== 0 || !hiddenCount;
    }
    function renderChallenges(isolate=(key,node,draw)=>draw()) {
      const s = R.getState(), enabled = active(s), meta = WIS.Meta.Challenges;
      if (!challengeRows.length) {
        if (!enabled) return;
        mountChallenges();
      }
      $("martial-challenges").hidden = !enabled;
      let completed = 0;
      for (const row of challengeRows) {
        const running = s.activeChallenge === row.key, count = s.challengeCompletions?.[row.key] || 0;
        if(count)completed++;
        isolate(row.key,row.article,()=>{
        const unlocked = meta.challengeUnlocked(row.key);
        row.article.hidden = !running && (!meta.challengeVisible(row.key) || Boolean(count && s.hideCompletedChallenges && !WIS.Core.Config.challenges[row.key].repeatable));
        const dragonless=row.key==='martialDragonless';
        const martial=WIS.Cultivation.Martial;
        if(dragonless && !row.article.hidden) {
          const record=f(WIS.Core.Amount.project(martial.dragonlessHistory(s)));
          const best=f(WIS.Core.Amount.project(martial.dragonlessBestHeart(s)));
          const multiplier=f(martial.dragonlessMultiplier(s));
          row.record="历史最高心 "+record+" · 有效最高心 "+best+" · 当前 ×"+multiplier+(count?" · 本轮已完成":" · 本轮未完成");
          setText(row.status,(running?"本次心 "+f(martial.amount(s,'heart')):"最高心 "+record)+" · ×"+multiplier);
        } else {
          row.record=count?(s.unlockedAchievements.eternalWitness?"普通无限转生保留记录。":"无限转生重置次数。"):"";
          setText(row.status,running?"挑战进行中":count?"本轮已完成":unlocked?"资格已解锁":"资格未解锁");
        }
        setText(row.start, running ? WIS.Meta.Challenges.exitLabel(s, row.key) : count && dragonless ? "挑战更高纪录" : count ? "重试\n无额外奖励" : "开启挑战");
        row.start.disabled = locked() || !enabled || (!running && !meta.challengeStartable(row.key));
        });
      }
      setText($("martial-challenge-count"), `完成 ${completed}/${challengeRows.length}`);
    }
    function renderSummary(focused) {
      for (const {row,key,value} of summaryValues) {
        if (!focused || row.classList.contains("focus-resource")) setText(value,WIS.UI.Format.systemValue(M.amount(R.getState(),key)));
      }
    }
    mountSummary();
    return Object.freeze({ release, switchFamily, family:()=>activeFamily, invalidateActionQuotes, leaveActions, refreshConversion, renderActions, renderCultivation, renderChallenges, renderSummary });
  } });
}(window.WIS));
