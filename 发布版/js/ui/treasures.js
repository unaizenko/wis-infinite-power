(function defineTreasurePresentation(WIS) {
  "use strict";
  const B = WIS.Core.BigNum;
  const sourceNames = Object.freeze({
    "健身实际产生 J": "健身", "健身实际产生J": "健身", "打岩实际产生战力": "打岩",
    "极意实际产生战力": "极意", "当前量级有效时间": "当前量级停留时间",
    "有效探寻量": "探寻", "周天；成功吐纳另计": "周天、吐纳", "实际产生仙灵力": "仙灵力获取"
  });
  const sourcesByKey = Object.freeze({
    lawImprint:"实际获得气、体", originImprint:"涅力获取", fitnessMembershipCard: "健身", superLollipop: "健身", skyCrystal: "打岩", fiveSpiritStone: "极意",
    cosmicFiber: "当前量级停留时间", cosmicWill: "当前量级停留时间",
    tianNiPearl: "探寻、周天、吐纳", baLingChi: "周天、吐纳",
    mysteriousGreenBottle: "探寻", fuBao: "探寻", xuTianDing: "探寻", wanYaoFan: "探寻",
    phantomHeavenMirror: "探寻", mysticHeavenSacredTree: "探寻", mysticHeavenSpiritSlayingSword: "探寻",
    fiveElementsTreasure: "仙灵力获取", immortalCrystal: "仙灵力获取", yuanCrystal:"仙力获取"
  });
  const reported = new Map();
  function time(seconds, format, conservative = false) {
    if (seconds === null || seconds === undefined || !B.isFiniteBN(seconds) || B.lt(seconds, 0)) return "—";
    const value = B.BN(seconds);
    if (B.lt(value, .1)) return "即将获得";
    if (B.gte(value, 86400)) {
      const days = B.div(value, 86400), n = B.toNumber(days, Infinity);
      return `约${n < 10 ? (conservative ? Math.ceil(n * 10) / 10 : n).toFixed(1).replace(/\.0$/, "") : n < 1e9 ? (conservative ? Math.ceil(n) : Math.round(n)) : format(days, 3)}天`;
    }
    const n = Math.max(1, (conservative ? Math.ceil : Math.round)(B.toNumber(value, 0)));
    if (n < 60) return `约${n}秒`;
    if (n < 3600) return `约${Math.floor(n / 60)}分${n % 60 ? n % 60 + "秒" : ""}`;
    const minutes = conservative ? Math.ceil(n / 60) : Math.floor(n / 60);
    return `约${Math.floor(minutes / 60)}小时${minutes % 60 ? minutes % 60 + "分" : ""}`;
  }
  function percentage(info) {
    const progress = B.parseFinite(info.progress), demand = B.parseFinite(info.demand);
    if (info.remainderCertainty !== 'exact' || info.pendingInputs > 0 || !progress || !demand ||
        progress.lt(0) || !demand.gt(0) || progress.gt(demand)) return null;
    const fraction = B.div(progress, demand), n = B.toNumber(fraction, NaN);
    if (!Number.isFinite(n) || (n === 0 && B.gt(info.progress, 0)) || (n >= 1 && info.remainingPositive)) return null;
    return WIS.UI.Format.progressPercentage(n);
  }
  function pauseReason(key, info) {
    const reason = info.pausedReason;
    if (!reason) return "";
    if (reason.startsWith("来源暂无实际产出")) {
      if (["immortalCrystal", "fiveElementsTreasure"].includes(key)) return "当前无仙灵力产出";
      if (key === "yuanCrystal") return "当前无仙力产出";
      if (["fitnessMembershipCard", "superLollipop"].includes(key)) return "当前无健身产出";
      if (key === "dragonEssence") return "当前无健身产出";
      if (key === "phoenixEssence") return "成功锻炼可积累进度";
      if (key === "skyCrystal") return "当前无打岩产出";
      if (key === "fiveSpiritStone") return "当前无极意产出";
      return "当前无持续产出";
    }
    // Show player-facing prerequisites only; never echo arbitrary engine errors.
    if (/^(当前未选择仙道|当前未选择武道|尚未解锁龙元|尚未解锁凤元|尚未取得对应成就|宝物界面尚未解锁|尚未取得五灵石获取资格|尚未解锁五行至宝|尚未取得虚本源|尚未达到超星系团量级|尚未达到宇宙结构量级|尚未解锁(?:通天|玄天)灵宝\d+)$/.test(reason))
      return reason.replace("获取资格", "");
    return "当前无法获取";
  }
  const imprintSources = Object.freeze({skyCrystalImprint:"心",moheImprint:"风、云额外给予的气和体",willImprint:"心", emperorImprint:"战力", sacredBodyImprint:"体", godBodyImprint:"体", sourceStoneImprint:"J", lawImprint:"气、体"});
  function pausedCultivationMessage(reason, pausedCultivations) {
    if (reason === "当前未选择武道" && pausedCultivations?.includes("martial")) return "武道兼修已暂停，恢复后继续积累";
    if (reason === "当前未选择仙道" && pausedCultivations?.includes("immortal")) return "仙道兼修已暂停，恢复后继续积累";
    return "";
  }
  function progressView(key, info, format, pausedCultivations) {
    const cultivationMessage = pausedCultivationMessage(info.pausedReason, pausedCultivations);
    if (imprintSources[key]) {
      const source = key === "willImprint" ? "来源：获得或失去心" : "来源：实际获得" + imprintSources[key];
      const progress = "进度：" + format(info.progress,4) + " / " + format(info.demand,4);
      const requirement = key === "skyCrystalImprint" ? "尚未取得中武时代成就" : key === "moheImprint" ? "尚未取得风云成就" : key === "willImprint" ? "尚未取得魂成就" : key === "lawImprint" ? "尚未取得源能法则成就" : "尚未取得四极成就";
      const paused = info.pausedReason === "当前未选择武道" || info.pausedReason === requirement;
      const rule = key === "willImprint" ? `每获得或失去 1 心，积累 ${format(info.heartProgress,4)} 进度` : key === "lawImprint" ? "转换、自动产出与实际资源奖励均可积累；预览不计入" : "实际正向入账累计；预览、扣款与读取存档不计入";
      const status = cultivationMessage || info.pausedReason;
      const percent = percentage(info);
      const next = percent ? "下一件 " + percent : progress;
      return {summary:paused ? next + " · 暂停：" + status : next, details:paused ? [source,progress] : [source,progress,rule],
        lines:[source,progress,paused ? status : rule]};
    }
    const sources = (info.sources || []).map(s => sourceNames[s]).filter(Boolean).join("、") || sourcesByKey[key] || "暂无来源";
    const direct = B.gt(info.shengRate || 0, 0);
    const lines = ["来源：" + sources];
    if (direct) lines.push(`空玄·生：每秒 +${format(info.shengRate, 4)} 件`);
    const details = [lines[0]], summary = lines.slice(1);
    const pause = cultivationMessage || pauseReason(key, info);
    const blocked = info.remainderCertainty === 'blocked' || info.precision?.state === "blocked";
    if (info.closedHigh && !blocked) {
      const income = "进度收入：每秒 " + format(info.rate,4);
      lines.push(income);
      if (pause) lines.push(pause);
      if (pause || direct) details.push(income);
      if (pause || !direct) summary.push(pause || income);
      return {lines,details,summary:summary.join(" · ")};
    }
    if (blocked) {
      const failed = /ledger|invalid|failed|capacity/.test(info.precision?.code || "");
      lines.push(failed ? "结算异常，请重试" : "结算中");
      summary.push(lines[lines.length - 1]);
      if (failed) {
        const signature = `${info.precision?.code}|${info.precision?.message}`;
        if (reported.get(key) !== signature) {
          reported.set(key, signature);
          console.warn("WIS treasure display: settlement issue", { key, precision: info.precision, pausedReason: info.pausedReason });
        }
      }
    } else {
      reported.delete(key);
      const known = info.remainderCertainty === 'known-lower-bound';
      const seconds = info.displayRemainingSeconds;
      const eta = !B.gt(info.rate, 0) ? ((info.sources || []).length || sourcesByKey[key] ? "当前无产出" : "暂无来源")
        : info.displayEtaMode === 'unavailable' || seconds == null ? "暂无法估计"
        : info.displayEtaMode === 'conservative' ? `≤${B.lt(seconds, .1) ? '约0.1秒' : time(seconds, format, true)}`
        : time(seconds, format);
      const percent = percentage(info);
      const validDemand = B.parseFinite(info.demand);
      const demand = validDemand && validDemand.gt(0) ? format(validDemand, 4) : "暂无法计算";
      lines.push(`${known ? '已知进度' : '进度'}：${format(info.progress, 4)} / ${demand}`);
      details.push(lines[lines.length - 1]);
      const next = [percent, pause ? null : eta].filter(Boolean);
      if (next.length) summary.push((direct ? "自然获取" : "下一件") + " " + next.join(" · "));
      lines.push(`${direct ? "自然获取预计" : "预计"}：${eta}`);
      if (percent !== null) lines.push(`下次获得：${percent}`);
    }
    if (pause) {
      const status = (direct ? "自然获取暂停：" : "暂停：") + pause;
      lines.push(status);
      summary.push(status);
    }
    return {lines, details, summary:summary.join(" · ")};
  }

  function acquisition(key, info, format, pausedCultivations) {
    return progressView(key,info,format,pausedCultivations).lines.join("\n");
  }

  const knownCards = new WeakSet(), changedCatalogs = new WeakSet();
  function updateGroupCounts(catalog) {
    if (changedCatalogs.delete(catalog)) WIS.UI.Cards.updateCatalogGroupCounts(catalog, "宝物");
  }

  function showCard(card, hidden) {
    if (!knownCards.has(card) || card.hidden !== hidden) {
      knownCards.add(card);
      changedCatalogs.add(card.parentElement.parentElement.parentElement);
      if (card.hidden !== hidden) card.hidden = hidden;
    }
    // The item list is the direct child of its catalog group.
    return !hidden && card.parentElement.parentElement.open !== false;
  }

  let prepareReading;
  function bindReader(prepare) { prepareReading = prepare; }

  function linkEffect(title, effect, progress, note) {
    if (!effect) return;
    WIS.UI.Reading.link(effect,()=>{
      if (prepareReading?.(effect.closest("article")) === false)
        return {title:"宝物",lead:"正在更新宝物进度…",refresh:true};
      const membership=effect.id==="fitness-membership-card-effect";
      const method=membership?"加到健身倍率上，和其他同类加成相加。":note;
      const summary=progress.previousElementSibling?.textContent;
      const detail=progress.textContent.split("\n").filter(Boolean);
      return {title:title.textContent.trim(),lead:effect.textContent,rows:[method,summary],
        detailTitle:"如何获得",detail,
        sources:membership?["fitness"]:null,
        resources:membership?["joules"]:[],refresh:true};
    },"查看宝物效果和获得进度");
  }

  function mountProgress(content, progress) {
    const details = content.ownerDocument.createElement("details");
    details.className = "card-details treasure-details";
    details.append(content.ownerDocument.createElement("summary"), progress);
    content.append(details);
  }

  // Dynamic catalogs use the same nodes as the pre-mounted treasure cards.
  function createCard(list, system, name) {
    const node = (parent, tag, className = "") => {
      const child = list.ownerDocument.createElement(tag);
      child.className = className;
      parent.append(child);
      return child;
    };
    const row = node(list, "article", "item-row treasure-card");
    row.dataset.catalogSystem = system;
    row.hidden = true;
    const content = node(row, "div", "item-content"), title = node(content, "h2");
    node(title, "b").textContent = name;
    title.append(" ");
    const count = node(title, "span"), effect = node(content, "div", "treasure-effect");
    const progress = list.ownerDocument.createElement("div");
    progress.className = "treasure-acquisition";
    mountProgress(content, progress);
    linkEffect(title,effect,progress);
    return {row, count, effect, progress};
  }

  // Only the locally tracked catalogs supply an exact progress/goal pair here.
  // Ledger-backed treasures retain their own certainty, ETA and pause rules.
  function renderCard(card, {count, effect, source, progress, demand, status, detail, remainingPositive}, format) {
    const amount = "×" + WIS.UI.Format.number(count,0);
    if (card.count.textContent !== amount) card.count.textContent = amount;
    if (card.effect.textContent !== effect) card.effect.textContent = effect;
    const details = ["来源：" + source], summary = [];
    if (demand != null && progress != null) {
      const percent = percentage({progress, demand, remainderCertainty:"exact", remainingPositive:remainingPositive ?? B.lt(progress,demand)});
      const fraction = format(progress,4) + " / " + format(demand,4);
      summary.push("下一件 " + (percent || fraction));
      details.push("进度：" + fraction);
    }
    if (status) summary.push(status);
    if (detail) details.push(detail);
    writeProgress(card.progress, {summary:summary.join(" · "), details});
  }

  function renderProgress(progress, key, info, format, pausedCultivations) {
    if (!progress) return;
    writeProgress(progress, progressView(key, info, format, pausedCultivations));
  }

  function writeProgress(progress, view) {
    const summary = progress.previousElementSibling?.tagName === "SUMMARY" ? progress.previousElementSibling : null;
    const text = (summary ? view.details : view.lines).join("\n");
    if (progress.textContent !== text) progress.textContent = text;
    if (summary && summary.textContent !== view.summary) summary.textContent = view.summary;
  }
  function mount(root) {
    root.querySelectorAll("#treasure-list .item-row").forEach(card => {
      if (card.classList.contains("treasure-card")) return;
      const content = card.querySelector(".item-content"), title = content.querySelector("h2");
      const count = card.querySelector('[id$="-count"]'), effect = card.querySelector('[id$="-effect"]');
      const progress = card.querySelector('[id$="-final-chance"]') || card.querySelector('[id$="-chance"]');
      if (!count || !progress) return;
      linkEffect(title,effect,progress,content.querySelector("p")?.textContent);
      content.querySelectorAll("p").forEach(p => p.remove());
      title.append(" ", count); count.textContent = "×0";
      if (effect) {
        effect.classList.add("treasure-effect");
        content.append(effect);
      }
      progress.classList.add("treasure-acquisition");
      mountProgress(content, progress);
      // Keep legacy IDs available to existing render bindings; no visible details.
      card.querySelector(".purchase-control").hidden = true;
      card.classList.add("treasure-card");
    });
  }
  WIS.UI.Treasures = Object.freeze({ time, percentage, acquisition, showCard, updateGroupCounts, createCard, renderCard, mountProgress, renderProgress, bindReader, mount });
  mount(document);
}(window.WIS));
