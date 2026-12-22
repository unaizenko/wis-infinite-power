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
    let heartGroup;
    const abilityGroups = [];
    const settingsDialogs = [$("settings-dialog"), $("automation-dialog")];
    let nearby=true;
    const actionsVisible = () => nearby && !document.hidden && !settingsDialogs.some(dialog => dialog.open) &&
      context.isControlVisible(rows[0].convert);
    let lastQuoteBatch = null, pendingQuotes = null;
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
      for (const row of rows) {
        row.cancelHold();row.freeScope=null;row.quoteOwner=null;
        if(!row.convert.disabled)row.convert.disabled=true;
      }
      invalidateActionQuotes("hidden-or-inactive");
    }
    let mounted = false, pending = false, activeFamily = "golden", purchaseCount = 1;
    const f = value => context.format(value, 3);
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
    function mount() {
      if (mounted) return; mounted = true;
      const actions = el("div", "", "upgrade-groups martial-section"); actions.id = "martial-actions"; actions.hidden = true;
      const actionGroup = group(actions, "武道行动", "自动兑换可在设置中开启。", true);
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
        const convert = button(actionNames[key], "martial-convert-" + key);
        // Visibility observers can run a frame after mount. No conversion
        // may start before its first confirmed estimate.
        convert.disabled=true;
        Object.assign(row, {key, costs, gainLabel, gain, convert, awaitingQuote:false, resumeHold:null});
        const convertOnce = () => {
          // A held action must wait for a new confirmed quote after each commit.
          row.freeScope=null;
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
      if(typeof IntersectionObserver==='function'){
        const observer=new IntersectionObserver(entries=>{
          const next=entries[entries.length-1].isIntersecting;
          if(next===nearby)return;
          nearby=next;
          if(nearby)renderActions();else leaveActions();
        },{rootMargin:'240px 0px'});
        observer.observe(actions);
      }
      $("big-number-tabs").addEventListener("click", () => { if (!actionsVisible()) leaveActions(); });
      // The settings dialog hands off directly to automation. Observe their final
      // open state together, including Escape and the legacy dialog fallback.
      const settingsVisibility = new MutationObserver(() => {
        if (actionsVisible()) renderActions();
        else leaveActions();
      });
      for (const dialog of settingsDialogs) settingsVisibility.observe(dialog, {attributes:true, attributeFilter:["open"]});

      const cultivation = $("martial-progress");
      const overview = el("div", "", "martial-overview");
      overview.append(el("p", "首次解锁消耗神魂，升级消耗见各项说明。前置要求不扣除，解锁即生效。", "martial-note"));
      const sources = el("p", "", "martial-note"); sources.id = "martial-sources"; overview.append(sources);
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
        if (heartGroup.details.open && active(R.getState())) renderHeart(R.getState());
      });

      const tablist = el("div", "", "cultivation-tabs"); tablist.setAttribute("role", "tablist"); tablist.setAttribute("aria-label", "武道界面"); cultivation.append(tablist);
      const toolbar = el("div", "", "martial-toolbar");
      const slots = el("p", "", "martial-note"); slots.id = "martial-slots";
      const filter = button("隐藏已满级", "toggle-martial-filter", async () => {
        await context.savePreference("hideMaxedMartialAbilities", !R.getState().hideMaxedMartialAbilities);
        renderCultivation();
      });
      filter.className = "secondary-button";
      const quantity = el("label", "单项购买", "martial-quantity");
      const count = el("select"); count.id = "martial-buy-count";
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
      toolbar.append(slots, quantity, familyBuy, filter);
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
        const groups = el("div", "", "upgrade-groups"); panel.append(groups);
        const categories = key === "golden"
          ? [["inner", "内功", "首次解锁占用名额，升级不再占用；太玄经不占名额。"], ["moves", "招式", "提升武道来源与转换效率。"], ["jueji", "绝技", "各项能力按自身效果生效。"], ["shengong", "神功", "长生诀、天魔策、慈航剑典、战神图录"], ["special", "特殊能力", "挑战资格与内功名额。"], ["huntian", "浑天宝鉴", "气越多，对应量级强化的收益加成越高，最高增加50%。"]]
          : key === "devour" ? [["devour", "宇宙流", "基因与精神修炼，提升武道资源获取。"]]
          : key === "shroud" ? [["shroud", "秘境流", "根据气、体、心增强已有强化。"],["special","特殊","挑战资格与五境修行。"]]
          : [["strength", "劲力", "明劲、暗劲、化劲、罡劲、丹劲"], ["body", "肉身", "易筋、易骨、易髓"], ["boxing", "国术", "拳法与武道修行"], ["special", "特殊能力", "挑战资格与特殊功法"]];
        const categoryLists = new Map(categories.map(([category, name, description], index) => [category, group(groups, name, description, index === 0).list]));
        for (const list of categoryLists.values()) {
          abilityGroups.push({family:key, details:list.closest("details"), list});
        }
        for (const a of C.abilities.filter(a => (a.family || a.group || a.branch) === key)) {
          const category = a.key==="emperorTribulation" ? "special" : key !== "human" ? a.branch : ["mingJin", "anJin", "huaJin", "gangJin", "danJin"].includes(a.key) ? "strength" : ["yiJin", "yiGu", "yiSui"].includes(a.key) ? "body" : ["stealHeaven", "innerHarmony", "reverseArt", "innate"].includes(a.key) ? "special" : "boxing";
          const row = item(categoryLists.get(category), a.name, a.description);
          const prerequisites = (a.prerequisites || []).map(key => C.abilities.find(other => other.key === key)?.name || key);
          if (prerequisites.length) row.content.append(el("p", "能力前置：" + prerequisites.join("、")));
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
          if (a.key === "acupoints") {
            const toggle = button("", "martial-ability-automation");
            toggle.className = "secondary-button";
            toggle.hidden = true;
            row.content.append(toggle);
          }
          row.control.append(level, price, reason, buy);
          abilities.push({ definition: a, multi, ...row, effect, nextEffect, level, requirements, price, reason, buy });
        }

      }
      cultivation.append(heartGroup.details);
      switchFamily(activeFamily);

      const summary = el("div", "", "martial-summary"); summary.id = "martial-summary"; summary.hidden = true;
      for (const key of M.resourceKeys) {
        const row = el("div", "", "resource-row"), wrap = el("div", "", "resource-value"), value = el("strong"); value.id = "martial-summary-" + key;
        wrap.append(value); row.append(el("span", labels[key]), wrap); summary.append(row); summaryValues.push({ key, value, row });
      }
      $("special-resources").append(summary);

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
        const row = item(list, "挑战·" + name, description); row.article.dataset.challengeKey = key; row.article.dataset.catalogSystem = "武道";
        row.article.id = "martial-challenge-" + key;
        const prerequisiteKey = WIS.Core.Config.challenges[key]?.martialPrerequisite;
        const prerequisite = C.abilities.find(a => a.key === prerequisiteKey);
        if (WIS.Core.Config.challenges[key]?.unlockAchievementKey === 'martialGrandHarmony') row.content.append(el('p','开启资格：取得武道成就·大三合。'));
        else if(key==='martialDragonless')row.content.append(el('p','开启资格：武道成就·单体。'));
        else if(key==='martialAutumn')row.content.append(el('p','开启资格：成就·打破虚空，见神不坏；资格获得后永久保留。'));
        else if (key === "martialEmperor") row.content.append(el("p", "在秘境流购买大帝劫后永久解锁。"));
        else if (prerequisite) row.content.append(el("p", `开启资格：解锁${prerequisite.name}；资格获得后永久保留。`));
        const rewardText = el("p", "奖励：" + reward); row.content.append(rewardText);
        const status = el("span");
        const start = button("开启挑战", "martial-challenge-button-" + key, () => {
          if (locked() || !active(R.getState())) return;
          if (R.getState().activeChallenge === key) context.exitChallenge(key); else context.startChallenge(key);
          context.completePlayerAction(); renderChallenges(); renderSummary();
        });
        row.control.append(status, start); challengeRows.push({ key, ...row, status, start, rewardText });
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
      const costs=positiveEntries(p.costs || p.consumed).map(([key,value])=>f(value)+" "+(labels[key] || key));
      const free=M.freeConversion(s,row.key);
      const costText=free ? (row.convert.classList.contains("auto-free")?"免消耗 · 自动兑换":"免消耗") : costs.length ? "本次消耗："+costs.join("、") : "";
      const rewards=positiveEntries(p.heartRewards);
      const bonus=rewards.length ? "；消耗心额外获得："+rewards.map(([key,value])=>"+"+f(value)+" "+labels[key]).join("、") : "";
      setText(row.costs,costText);
      row.costs.classList.toggle("free-conversion",free);
      if(row.costs.hidden!==!costText)row.costs.hidden=!costText;
      setText(row.gainLabel,"预计 ");
      setText(row.gain,"+"+f(p.gain)+" "+labels[row.key]+(p.reason ? " · "+p.reason : "")+bonus);
      row.quoteOwner=owner;
      row.freeScope=free ? freeQuoteScope(s) : null;
      setQuoteAvailability(row,!p.allowed || !B.gt(p.gain,B.ZERO));
    }
    function startQuotes(s,owner,rules,failed) {
      const snapshot=WIS.Core.State.cloneForSimulation(s);
      const batch={owner,rules,snapshot,started:performance.now(),ready:new Map(),effects:WIS.Core.Effects.createFrozenScope(snapshot),
        queue:rows.filter(row=>!failed.has(row.key)).map(row=>({row,work:null})),timer:null};
      pendingQuotes=batch;metrics.started++;
      const request={keys:batch.queue.map(entry=>entry.row.key)};
      function publish(row,source,quote){
        publishQuote(row,source.snapshot,quote,owner);
        const wait=Math.round(performance.now()-source.started);
        metrics.rowWaitMs[row.key]=wait;
        if(metrics.firstReadyMs[row.key]===undefined)metrics.firstReadyMs[row.key]=wait;
        batch.ready.set(row,Date.now());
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
        lastQuoteBatch={owner,rules,failed,at:Date.now()};
      };
      const currentRules=live=>actionRules(live,rows.map(r=>M.amount(live,r.key)))===rules;
      // Keep the independent round-robin path for unavailable workers and row
      // errors. It can publish the other three actions even if one stalls.
      metrics.workerAvailable=!!(typeof Worker==='function'&&WIS.Simulation.MathWorkerBundle&&WIS.Simulation.MathWorker);
      if(metrics.workerAvailable){
        batch.worker=WIS.Simulation.MathWorker.createWork('martial-preview',snapshot,request,{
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
    function renderActions() {
      mount(); const s=R.getState(), enabled=active(s);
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
      if(reusable && (lastQuoteBatch.failed.size===rows.length || now>=lastQuoteBatch.at && now-lastQuoteBatch.at<3000))return;
      if(!reusable)waitForQuotes(owner,s,stocks);
      // An existing usable quote can wait while the foreground queue drains.
      if(reusable&&s.core.runtime.timeLedger.pendingContinuousTime?.some(part=>part.source==='online'&&part.clock>=1))return;
      startQuotes(s,owner,rules,reusable?lastQuoteBatch.failed:new Set());
    }
    // Values come from the same read-only helpers used by production effects.
    function abilityEffect(s, key, level) {
      const running = s.meta?.challenges?.activeChallenge ?? s.activeChallenge;
      const qualification = { stealHeaven: "盗天机挑战", innerHarmony: "三合挑战", innate: "任督二脉挑战", emperorTribulation: "大帝劫挑战" }[key];
      if (qualification) {
        const earned = level || s.meta?.martialQualifications?.[key] || (key === "emperorTribulation" && s.challengeCompletions?.martialEmperor);
        return qualification + "资格" + (earned ? "已获得" : "未获得");
      }
      if (WIS.Cultivation.Martial.essenceKeys.includes(key))
        return level ? "永久解锁烙印·"+(key==='dragonEssence'?'龙元':'凤元') : "未解锁";
      if (!level) return "未解锁";
      if(!M.abilityEnabled(s,key))return "化龙挑战期间禁用";
      const tier = C.huntianForms.findIndex(([id]) => id === key) + 1;
      if (tier) return "对应强化收益增加 " + f(100 * (M.huntianFactor(s,tier,true) - 1)) + "%";
      if (key === "wind" || key === "cloud") return "额外"+(key === "wind" ? "气" : "体")+"的衰减前比例 "+f(B.mul(100,M.windCloudRatio(s)))+"%";
      if(key==='shatterVoid')return '解锁挑战·眀还日月，暗反虚空';
      if(key==='fistIntent')return '战力区域指数 ×'+f(M.abilityMultiplier(s,key,level));
      if(key==='myriadForms')return '体获取指数 ×1.10';
      if(key==='dragonTransform')return "打岩来源倍率 ×"+f(M.abilityMultiplier(s,key,level));
      if(!M.level(s,key)&&['daoAncestor','roadEnd','beyondDao'].includes(key))
        return {daoAncestor:'解锁武道多元宇宙产出',roadEnd:'解锁高阶多元升阶与产出',beyondDao:'抵达无限盒子量级'}[key];
      if(key==='daoAncestor')return '武道 N² 每秒 +'+f(WIS.Simulation.Compensation.previewProduction(s,'multiverseCoefficient',M.multiverseRate(s)));
      if(key==='roadEnd'){
        const H=WIS.Meta.HighMultiverse;
        return H.active(s)?'合计 '+H.symbol(H.get(s).order)+' 每秒 +'+f(WIS.Simulation.Compensation.previewProduction(s,H.key,H.rate(s))):'前往无限页升阶至 N³';
      }
      if(key==='beyondDao')return '武道 N^N 每秒 +'+f(WIS.Simulation.Compensation.previewProduction(s,'infiniteBoxCoefficient',M.infiniteBoxRate(s)));
      if(key==='redDustImmortal')return '古戈尔惩罚强度 ×'+f(M.abilityMultiplier(s,key,level));
      if(lateEffects[key]){
        const order=key==='selfTransformation'?'（k = '+WIS.Meta.HighMultiverse.get(s).order+'）':'';
        return lateEffects[key]+' ×'+f(M.abilityMultiplier(s,key,level))+order;
      }
      if(key==='fiveRealms')return "当前每秒获得的单体宇宙系数 N："+f(WIS.Simulation.Compensation.previewProduction(s,'universeCoefficient',M.fiveRealmsRate(s)));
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
        return `内功 ${p.kinds} 种；自然气 +${f(rate)}/秒（基础 ${f(p.base)}/秒）；内功价格 ×${10*(M.innerCount(s)+1)}`;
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
        acupoints: "体的战力来源", fleshRebirth: "气的J来源", mingJin: "体的战力来源", anJin: "体的战力来源", huaJin: "体的战力来源",
        yiJin: "锻体效率", yiGu: "锻体效率", yiSui: "锻体效率",
        ganDong: "炼心效率", duGu: "炼心效率", sanTi: "J获取",
        taiJi: "J、战力获取", xingYi: "J、战力获取", baGua: "J、战力获取",
        jiuYang: "气的J来源", longXiang: "气的J来源", jiuYin: "战力获取",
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
      const text = `最终获取：气 +${f(finals[0].final)} J/秒；体 +${f(finals[1].final)} 战力/秒；招式 +${f(finals[2].final)} 战力/秒。`;
      WIS.UI.SourcePreview.writeRecords(element,finals,context.format,{summary:text});
    }
    function renderCultivation() {
      mount(); const s = R.getState(), enabled = active(s);
      if (!enabled || !context.isControlVisible($("martial-progress"))) return;
      setText($("martial-slots"), `内功名额：已用 ${M.slotUsed(s)} / ${M.slots(s)}`);
      const sources = M.sources(s);
      setText($("martial-sources"), `武道来源：+${f(sources.joules)} J/秒；体 +${f(sources.power)} 战力/秒；招式 +${f(sources.qiPower)} 战力/秒。`);
      context.writeSourcePreview("martial-final-sources", finalSourceIds, false, null, publishFinalSources);
      renderHeart(s);
      const hiding = s.hideMaxedMartialAbilities === true;
      const filter = $("toggle-martial-filter");
      $("martial-slots").hidden = activeFamily !== "golden";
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
          setText(toggle, "武道能力自动升级（全部）" + (enabled ? "已开启" : "已关闭"));
        }
        const v = M.abilityView(s, key);
        setText(row.level, `层级：${v.level}/${v.maxLevel}`);
        row.level.hidden = row.definition.branch === "shengong";
        setText(row.effect, "当前：" + abilityEffect(s, v.key, v.level));
        row.nextEffect.hidden = row.definition.branch === "shengong" || v.level >= v.maxLevel || Boolean(s.meta?.martialQualifications?.[v.key]);
        setText(row.nextEffect, row.nextEffect.hidden ? "" : `${v.level ? v.key === "longXiang" ? "下级修炼效果" : "升级后" : "解锁后"}：${abilityEffect(s, v.key, v.level + 1)}`);
        const requirements = positiveEntries(v.requirements).map(([key, value]) => `${labels[key] || key}≥${f(value)}`);
        const resourceNote = requirements.length ? "资源要求：" + requirements.join("、") : "";
        const unlockNote = v.unlockNote && v.unlockNote !== v.reason ? v.unlockNote : "";
        setText(row.requirements, resourceNote || unlockNote);
        row.requirements.hidden = !resourceNote && !unlockNote;
        const bulk = row.multi && purchaseCount !== 1 && v.maxLevel-v.level > 1;
        const caption = purchaseCount === "max" ? "买到最大" : "最多买" + purchaseCount + "级";
        setText(row.price, `${bulk ? "下一级" : ""}${labels[v.costResource] || "神魂"}价格：${f(v.cost)}`);
        const firstUnlock=!v.level && !M.get(s).history?.unlockedAbilities[key];
        setText(row.reason, v.reason || (firstUnlock && s.unlockedAchievements.martialHighEra ? "首次需手动解锁" : "")); setText(row.buy, v.level >= v.maxLevel ? "已满级" : bulk ? caption : v.level ? "升级" : "解锁");
        row.article.classList.toggle("at-cap", v.level >= v.maxLevel);
        row.buy.disabled = locked() || !v.allowed; row.article.classList.toggle("purchased", v.level > 0);
      }
      for (const group of abilityGroups) {
        if (group.family !== activeFamily) continue;
        const empty = !group.list.querySelector(".item-row:not([hidden])");
        if (group.details.hidden !== empty) group.details.hidden = empty;
      }
      setText(filter, hiding ? "显示全部（已隐藏 " + hiddenCount + "）" : "隐藏已满级");
      if (filter.getAttribute("aria-pressed") !== String(hiding)) filter.setAttribute("aria-pressed", String(hiding));
      $("martial-buy-family").disabled = locked() || remaining === 0;
      $("martial-filter-empty").hidden = remaining !== 0 || !hiddenCount;
    }
    function renderChallenges(isolate=(key,node,draw)=>draw()) {
      mount(); const s = R.getState(), enabled = active(s), meta = WIS.Meta.Challenges;
      $("martial-challenges").hidden = !enabled;
      let completed = 0;
      for (const row of challengeRows) {
        const running = s.activeChallenge === row.key, count = s.challengeCompletions?.[row.key] || 0;
        if(count)completed++;
        isolate(row.key,row.article,()=>{
        const unlocked = meta.challengeUnlocked(row.key);
        row.article.hidden = !running && (!meta.challengeVisible(row.key) || Boolean(count && s.hideCompletedChallenges && !WIS.Core.Config.challenges[row.key].repeatable));
        const reward = WIS.Core.Config.challenges[row.key]?.rewardDescription;
        if (reward) setText(row.rewardText, "奖励：" + reward);
        const dragonless=row.key==='martialDragonless';
        const martial=WIS.Cultivation.Martial;
        if(dragonless && !row.article.hidden) setText(row.status,(running?'本次心 '+f(martial.amount(s,'heart'))+' · ':'')+'历史最高心 '+f(WIS.Core.Amount.project(martial.dragonlessHistory(s)))+' · 有效最高心 '+f(WIS.Core.Amount.project(martial.dragonlessBestHeart(s)))+' · 当前 ×'+f(martial.dragonlessMultiplier(s))+(count?' · 本轮已完成':' · 本轮未完成'));
        else setText(row.status, running ? "挑战进行中" : count ? "本轮已完成 · "+(s.unlockedAchievements.eternalWitness?"普通无限转生保留":"无限转生重置次数") : unlocked ? "资格已解锁" : "资格未解锁");
        setText(row.start, running ? WIS.Meta.Challenges.exitLabel(s, row.key) : count && dragonless ? "挑战更高纪录" : count ? "重试（无额外奖励）" : "开启挑战");
        row.start.disabled = locked() || !enabled || (!running && !meta.challengeStartable(row.key));
        });
      }
      setText($("martial-challenge-count"), `完成 ${completed}/${challengeRows.length}`);
    }
    function renderSummary(focused) {
      for (const {row,key,value} of summaryValues) {
        if (!focused || row.classList.contains("focus-resource")) setText(value,f(M.amount(R.getState(),key)));
      }
    }
    mount();
    return Object.freeze({ family:()=>activeFamily, invalidateActionQuotes, leaveActions, renderActions, renderCultivation, renderChallenges, renderSummary });
  } });
}(window.WIS));
