(function defineCardUI(WIS) {
  "use strict";

  const { BN } = WIS.Core.BigNum;
  const powerCosts = WIS.Core.Config.costs.power;
  const immortalCosts = WIS.Core.Config.costs.immortal;
  const catalogSystems = Object.freeze([
    Object.freeze({ key: "普通", label: "普通", description: "不限定修行体系" }),
    Object.freeze({ key: "仙道", label: "仙道", description: "仙道体系内容" }),
    Object.freeze({ key: "武道", label: "武道", description: "武道体系内容" }),
    Object.freeze({ key: "科幻", label: "科幻", description: "科幻体系内容" }),
    Object.freeze({ key: "异能", label: "异能", description: "异能体系内容" }),
    Object.freeze({ key: "职业者", label: "职业者", description: "职业者体系内容" }),
    Object.freeze({ key: "神秘学", label: "神秘学", description: "神秘学体系内容" })
  ]);

  WIS.UI.byId = (id) => document.getElementById(id);
  WIS.UI.setPurchased = (row, button, purchased, purchasedLabel, availableLabel) => {
    row.classList.toggle("purchased", purchased);
    button.textContent = purchased ? purchasedLabel : availableLabel;
  };

  // Static catalog labels only. All purchase checks still use Amount.price.
  const formatCost = value => Number.isSafeInteger(value)&&value>=0 ||
      typeof value==="string"&&/^\d{1,12}(?:e\d{1,2})?$/.test(value)
    ? WIS.UI.Format.number(value,0) : WIS.UI.Format.cost(value);

  function sortByCost(root = document) {
    root.querySelectorAll("[data-sort-by-cost]").forEach((list) => {
      const currentRows = [...list.children];
      const sortedRows = [...currentRows].sort((left, right) => BN(left.dataset.sortCost).cmp(BN(right.dataset.sortCost)));
      if (sortedRows.some((row, index) => row !== currentRows[index])) sortedRows.forEach((row) => list.appendChild(row));
    });
  }

  function renderAchievementCards(container, definitions, {hideCompleted=false, reward=a=>a.reward, bind}={}) {
    // Compose the catalogue off-screen. Each group, counter, filter and
    // dialog link is ready by the time the first card reaches the page.
    const view=document.createElement("div");
    const escape=text=>String(text).replace(/&/g,"&amp;").replace(/</g,"&lt;")
      .replace(/>/g,"&gt;").replace(/"/g,"&quot;");
    view.innerHTML=definitions.map(a=>
      '<article class="item-row achievement'+(a.completed?' completed':'')+'" id="achievement-'+escape(a.key)+
      '" data-catalog-system="'+escape(a.system||"普通")+'"'+(hideCompleted&&a.completed?' hidden':'')+'>'+
      '<div class="achievement-state">'+(a.completed?'已达成':'未达成')+'</div>'+
      '<div class="item-content"><h2>'+escape(a.name)+'</h2><p>'+escape(a.description)+'</p></div>'+
      '<div class="achievement-reward"><strong>'+escape(reward(a))+'</strong></div></article>'
    ).join("");
    if(bind)definitions.forEach((a,i)=>bind(a,view.children[i]));
    organizeCatalogGroups(view,"成就");
    updateCatalogGroupCounts(view,"成就");
    container.className=view.className;
    if (container.replaceChildren) container.replaceChildren(...view.children);
    else {
      container.textContent = "";
      container.append(...view.children);
    }
  }

  function organizeCatalogGroups(container, contentName) {
    if (!container) return;
    const items = [...container.querySelectorAll(":scope > article")];
    container.className = "upgrade-groups catalog-groups";
    container.textContent = "";
    catalogSystems.forEach((system) => {
      const matchingItems = items.filter((item) => (item.dataset.catalogSystem || "普通") === system.key);
      const group = document.createElement("details");
      group.className = "upgrade-group catalog-group";
      group.dataset.catalogSystemGroup = system.key;
      const summary = document.createElement("summary");
      summary.innerHTML = `<span><b>${system.label}${contentName}</b><small>${matchingItems.length > 0 ? `${matchingItems.length}项` : "暂无内容"}</small></span>`;
      group.appendChild(summary);
      if (matchingItems.length > 0) {
        const list = document.createElement("div");
        list.className = "item-list";
        matchingItems.forEach((item) => list.appendChild(item));
        group.appendChild(list);
      } else {
        const empty = document.createElement("p");
        empty.className = "catalog-empty";
        empty.textContent = `当前版本暂无${system.label}${contentName}。`;
        group.appendChild(empty);
      }
      container.appendChild(group);
    });
    if(contentName==="成就"||contentName==="宝物"){
      const message=document.createElement("p");
      message.className="catalog-no-results";
      message.hidden=true;
      message.textContent=contentName==="成就"?"当前筛选下没有成就。":"当前没有可显示的宝物。";
      container.appendChild(message);
    }
  }

  // The counts describe buttons already rendered by the active page. Reading
  // them never asks the economy for a second quote or changes purchase order.
  const summaryViews = new WeakMap();
  function showProgress(group, done, total, available) {
    let view = summaryViews.get(group);
    if (!view) {
      const summary = group.querySelector(":scope > summary");
      const label = summary.querySelector("small");
      const note = summary.appendChild(document.createElement("em"));
      const stats = summary.appendChild(document.createElement("span"));
      const count = stats.appendChild(document.createElement("small"));
      const meter = stats.appendChild(document.createElement("progress"));
      summary.classList.add("group-summary");
      note.className = "group-ready";
      stats.className = "group-count";
      meter.setAttribute("aria-hidden", "true");
      if (label) {
        if (available !== undefined && !summary.classList.contains("has-group-rule")) summary.title = label.textContent;
        label.hidden = true;
      }
      view = { note, count, meter };
      summaryViews.set(group, view);
    }
    if (view.done !== done || view.total !== total) {
      view.count.textContent = done + " / " + total;
      view.count.setAttribute("aria-label", (available === undefined ? "已达成 " : "已完成 ") + done + " 项，共 " + total + " 项");
      view.meter.max = total || 1;
      view.meter.value = done;
      group.classList.toggle("group-complete", total > 0 && done === total);
      view.done = done;
      view.total = total;
    }
    const hint = available ? "可购 " + available : done && done === total ? "已完成" : "";
    if (view.hint !== hint) {
      view.note.textContent = hint;
      view.note.hidden = !hint;
      view.hint = hint;
    }
  }

  // The ordinary catalogue is mounted once. Sorting only moves existing
  // articles. On a remount the list itself changes, invalidating its cache.
  const upgradeLists = new WeakMap();
  function updateUpgradeGroup(group, hiding) {
    if (group.hidden) return false;
    const list = group.querySelector(":scope > .item-list");
    if (!list) return false;
    let entries = upgradeLists.get(list);
    if (!entries || entries.length !== list.childElementCount) {
      entries = Array.from(list.children, row => ({row, button:row.querySelector("button.primary-button")}));
      upgradeLists.set(list, entries);
    }
    let total = 0, done = 0, ready = 0;
    for (const {row,button} of entries) {
      if (row.hidden || !button) continue;
      total++;
      if (row.classList.contains("purchased")) done++;
      else if (!button.disabled && !button.hidden) ready++;
    }
    showProgress(group, done, total, ready);
    const visible = total > 0 && (!hiding || done < total);
    group.classList.toggle("filtered-out", !visible);
    return visible;
  }

  function updateCatalogGroupCounts(container, contentName) {
    if (!container) return;
    let hasVisibleItems=false;
    container.querySelectorAll(":scope > [data-catalog-system-group]").forEach((group) => {
      const system = catalogSystems.find((entry) => entry.key === group.dataset.catalogSystemGroup);
      const summary = group.querySelector(":scope > summary small");
      if (!system || !summary) return;
      const rows = [...group.querySelectorAll(":scope > .item-list > article")];
      const unlockedCount = rows.filter(item => !item.hidden).length;
      if (contentName === "成就") {
        showProgress(group, rows.filter(item => item.classList.contains("completed")).length, rows.length);
      } else {
        const text = unlockedCount + "项";
        if (summary.textContent !== text) summary.textContent = text;
      }
      if(contentName==="成就"||contentName==="宝物")group.hidden=unlockedCount===0;
      if(unlockedCount)hasVisibleItems=true;
    });
    const empty=container.querySelector(":scope > .catalog-no-results");
    if(empty&&empty.hidden!==hasVisibleItems)empty.hidden=hasVisibleItems;
  }

  function renderUpgradeCards(container, definitions) {
    container.innerHTML = definitions.map((upgrade) => {
      const preview = `<span id="${upgrade.previewId}">${upgrade.preview}</span>`;
      return `
      <article class="item-row" id="${upgrade.id}-upgrade" data-sort-cost="${upgrade.cost}">
        <div class="item-content"><h2>${upgrade.name}</h2>${upgrade.primaryPreview ? preview : `<p>${upgrade.description}</p>`}</div>
        <div class="purchase-control">
          ${upgrade.primaryPreview ? "" : preview}
          <small>消耗 ${formatCost(upgrade.cost)} ${upgrade.resource || "战力"}</small>
          <button id="buy-${upgrade.id}" class="primary-button" type="button">升级</button>
        </div>
      </article>
    `;
    }).join("");
  }

  const scaleUpgradeGroups = Object.freeze({
    normal: Object.freeze([
      { id: "gym", name: "跑步", description: "根据当前战力提升 J 获取。", previewId: "gym-preview", preview: "解锁后：J 获取 ×1", cost: powerCosts.gym },
      { id: "exercise", name: "运动", description: "根据当前 J 提升 J 获取。", previewId: "exercise-preview", preview: "解锁后：J 获取随 J 变动", cost: powerCosts.exercise }
    ]),
    brick: Object.freeze([
      { id: "focus", name: "集中", description: "每秒获得相当于锻炼基础战力2%的战力。", previewId: "focus-preview", preview: "当前实际：+0 战力/秒", cost: powerCosts.focus },
      { id: "transcendent", name: "超凡之力", description: "根据当前战力提升战力获取。", previewId: "transcendent-preview", preview: "解锁后：战力获取随战力变动", cost: powerCosts.transcendent },
      { id: "breathing-method", name: "呼吸法", description: "跑步基础倍率×1.5。", previewId: "breathing-method-preview", preview: "解锁后：跑步倍率 ×1.5", cost: powerCosts.breathingMethod },
      { id: "extreme-exercise", name: "极限运动", description: "运动基础倍率×1.5。", previewId: "extreme-exercise-preview", preview: "解锁后：运动倍率 ×1.5", cost: powerCosts.extremeExercise }
    ]),
    house: Object.freeze([
      { id: "my-style", name: "我流", description: "当前 J 越多，健身倍率越高。", previewId: "my-style-preview", preview: "解锁后：健身倍率 ×1.00", cost: powerCosts.myStyle },
      { id: "intuition", name: "直感", description: "根据当前战力，提升集中倍率。", previewId: "intuition-preview", preview: "解锁后：集中倍率 ×1.00", cost: powerCosts.intuition },
      { id: "ghost-back", name: "鬼背", description: "激活时，J 获取的基础倍率为 0.75，战力获取的基础倍率为 1.75。", previewId: "ghost-back-preview", preview: "解锁后：可在行动界面开启鬼背", cost: powerCosts.ghostBack },
      { id: "sonic-movement", name: "音速移动", description: "使跑步倍率×3.8。", previewId: "sonic-movement-preview", preview: "解锁后：跑步倍率 ×3.80", cost: powerCosts.sonicMovement },
      { id: "carbon-limit", name: "碳基界限", description: "根据当前 J 计算，和其他健身倍率加成相加。", previewId: "carbon-limit-preview", preview: "解锁后：健身倍率加法 +0", cost: powerCosts.carbonLimit },
      { id: "killing-intent", name: "杀气", description: "根据当前战力，每秒获得J。", previewId: "killing-intent-preview", preview: "解锁后实际：+0 J/秒", cost: powerCosts.killingIntent }
    ]),
    country: Object.freeze([
      { id: "biological-quantification", name: "生体量化", description: "使健身 J 来源 ×12，并提高30级健身上限。", previewId: "biological-quantification-preview", preview: "解锁后：健身 J ×12；健身上限 +30", cost: powerCosts.biologicalQuantification },
      { id: "ghost-man-transformation", name: "鬼人化", description: "使打岩生效等级额外增加健身实际等级。", previewId: "ghost-man-transformation-preview", preview: "解锁后：打岩生效等级 + 健身实际等级", cost: powerCosts.ghostManTransformation },
      { id: "destroy-country", name: "灭国", description: "使打岩来源 ×1e4，并提高50级打岩上限。", previewId: "destroy-country-preview", preview: "解锁后：打岩 ×1e4；打岩上限 +50", cost: powerCosts.destroyCountry },
      { id: "human-ghost-transformation", name: "人鬼化", description: "使健身生效等级额外增加打岩实际等级。", previewId: "human-ghost-transformation-preview", preview: "解锁后：健身生效等级 + 打岩实际等级", cost: powerCosts.humanGhostTransformation },
      { id: "killing-intent-substance", name: "杀意实质", description: "使杀气从集中战力中提取 J 的比例 ×5。", previewId: "killing-intent-substance-preview", preview: "解锁后：杀气提取比例 ×5", cost: powerCosts.killingIntentSubstance },
      { id: "energy-cycle", name: "能量循环", description: "使鬼脑独立战力来源 ×12。", previewId: "energy-cycle-preview", preview: "解锁后：鬼脑来源 ×12", cost: powerCosts.energyCycle },
      { id: "mountain-shatter", name: "崩岳", description: "使战力区域结果 ^1.015。", previewId: "mountain-shatter-preview", preview: "解锁后：战力区域 ^1.015", cost: powerCosts.mountainShatter },
      { id: "bioenergy", name: "生物能源", description: "使 J 区域获取 ×3。", previewId: "bioenergy-preview", preview: "解锁后：J 区域 ×3", cost: powerCosts.bioenergy }
    ]),
    continent: Object.freeze([
      { id: "elementalization", name: "元素化", description: "根据健身最终来源形成独立 J 来源。", previewId: "elementalization-preview", preview: "解锁后：独立 J 来源 1e12 ×（健身最终来源 / 1e12）^1.4", cost: powerCosts.elementalization },
      { id: "killing-intent-perception", name: "杀意感知", description: "将杀气从集中最终实际战力中提取 J 的比例由0.00005%提高至0.05%。", previewId: "killing-intent-perception-preview", preview: "解锁后：杀气提取比例 0.05%", cost: powerCosts.killingIntentPerception },
      { id: "killing-intent-wave", name: "杀意波动", description: "根据当前战力提高杀气来源指数，最高1.10。", previewId: "killing-intent-wave-preview", preview: "解锁后：杀气来源指数随战力提高", cost: powerCosts.killingIntentWave },
      { id: "ultimate-intent", name: "极意", description: "根据集中来源层形成独立战力来源。", previewId: "ultimate-intent-preview", preview: "解锁后：独立战力来源 1e12 ×（集中来源层 / 1e12）^1.4", cost: powerCosts.ultimateIntent },
      { id: "brain-domain-development", name: "脑域开发", description: "根据当前战力提高鬼脑来源指数，最高1.20。", previewId: "brain-domain-development-preview", preview: "解锁后：鬼脑来源指数随战力提高", cost: powerCosts.brainDomainDevelopment },
      { id: "continent-split", name: "大陆分裂", description: "打岩生效等级额外增加打岩实际等级的1.8次方。", previewId: "continent-split-preview", preview: "解锁后：打岩生效等级 + 打岩实际等级^1.8", cost: powerCosts.continentSplit },
      { id: "continent-collapse", name: "大陆崩溃", description: "根据当前战力提高打岩来源指数，最高1.50。", previewId: "continent-collapse-preview", preview: "解锁后：打岩来源指数随战力提高", cost: powerCosts.continentCollapse }
    ]),
    surface: Object.freeze([
      { id: "wave-eye", name: "波动眼", description: "使杀气来源总指数额外 ×1.75。", previewId: "wave-eye-preview", preview: "解锁后：杀气来源指数 ×1.75", cost: powerCosts.waveEye },
      { id: "elemental-awakening", name: "元素觉醒", description: "使元素化独立 J 来源 ^1.52。", previewId: "elemental-awakening-preview", preview: "解锁后：元素化来源 ^1.52", cost: powerCosts.elementalAwakening },
      { id: "moonfall", name: "月落", description: "使打岩来源在来源指数之前 ×50。", previewId: "moonfall-preview", preview: "解锁后：打岩来源 ×50", cost: powerCosts.moonfall },
      { id: "flow-state", name: "心流", description: "根据集中来源层动态提高极意来源倍率，最高 ×1e7。", previewId: "flow-state-preview", preview: "解锁后：集中来源层联动极意，最高 ×1e7", cost: powerCosts.flowState },
      { id: "selfhood", name: "自我", description: "使极意来源额外 ^1.04。", previewId: "selfhood-preview", preview: "解锁后：极意来源 ^1.04", cost: powerCosts.selfhood },
      { id: "freedom", name: "自在", description: "使极意来源再额外 ^1.03。", previewId: "freedom-preview", preview: "解锁后：极意来源 ^1.03", cost: powerCosts.freedom },
      { id: "chicxulub-meteorite", primaryPreview: true, name: "希克苏鲁伯陨石", description: "使战力区域获取 ×10。", previewId: "chicxulub-meteorite-preview", preview: "解锁后：战力区域 ×10", cost: powerCosts.chicxulubMeteorite }
    ]),
    star: Object.freeze([
      { id: "planet-will", name: "星球意志", description: "根据当前 J 强化元素化独立 J 来源，倍率最高 ×1e8。", previewId: "planet-will-preview", preview: "解锁后：元素化来源获得动态倍率", cost: powerCosts.planetWill, resource: "战力" },
      { id: "star-spirit", name: "星灵", description: "每个已完成挑战层数使全部宝物进度获取 ×1.06。", previewId: "star-spirit-preview", preview: "解锁后：宝物进度获取随挑战总层数提高", cost: powerCosts.starSpirit, resource: "战力" },
      { id: "star-shatter", name: "碎星", description: "根据打岩生效等级提高打岩独立来源倍率，渐近 ×1e5。", previewId: "star-shatter-preview", preview: "解锁后：打岩来源获得等级倍率", cost: powerCosts.starShatter, resource: "战力" },
      { id: "space-quake", name: "空间震", description: "仅使爆星阶段的动态软上限损失降低3%。", previewId: "space-quake-preview", preview: "解锁后：爆星软上限损失 ×0.97", cost: powerCosts.spaceQuake, resource: "战力" },
      { id: "selfless", primaryPreview: true, name: "无我", description: "使极意独立战力来源 ×1e5。", previewId: "selfless-preview", preview: "解锁后：极意来源 ×1e5", cost: powerCosts.selfless, resource: "战力" },
      { id: "supernatural-fire", name: "超自然发火", description: "根据排除本效果自身倍率后的集中最终实际收益，一次计算战力区域倍率，无硬上限。", previewId: "supernatural-fire-preview", preview: "解锁后：按不含自身的集中最终实际收益计算倍率", cost: powerCosts.supernaturalFire, resource: "战力" },
      { id: "five-spirit-stone", name: "五灵石", description: "解锁永久宝物烙印·五灵石的获取资格。", previewId: "five-spirit-stone-preview", preview: "解锁后：极意有效时每秒判定五灵石", cost: powerCosts.fiveSpiritStone, resource: "战力" },
      { id: "self-suppression", name: "自我抑制", description: "将空间震修正前的正常J量级软上限损失的30%转化为额外J区域指数；未触发软上限时无效果。", previewId: "self-suppression-preview", preview: "解锁后：根据基础J软上限指数提高J区域指数", cost: powerCosts.selfSuppression, resource: "战力" }
    ]),
    stellar: Object.freeze([
      { id: "stellar-furnace", primaryPreview: true, name: "恒星熔炉", description: "使公共 J 区域倍率 ×1e12。", previewId: "stellar-furnace-preview", preview: "解锁后：J 区域 ×1e12", cost: powerCosts.stellarFurnace },
      { id: "stellar-treasure-seeking", name: "星核寻珍", description: "使所有宝物进度获取 ×1.5；每个来源单位仍最多提供一次奖励所需进度。", previewId: "stellar-treasure-seeking-preview", preview: "解锁后：所有宝物进度获取 ×1.5", cost: powerCosts.stellarTreasureSeeking },
      { id: "gravitational-collapse", primaryPreview: true, name: "引力坍缩", description: "使公共战力区域倍率 ×1e12。", previewId: "gravitational-collapse-preview", preview: "解锁后：战力区域 ×1e12", cost: powerCosts.gravitationalCollapse }
    ]),
    galaxy: Object.freeze([
      { id: "galactic-return", primaryPreview: true, name: "银河回流", description: "使公共 J 区域倍率 ×1e12。", previewId: "galactic-return-preview", preview: "解锁后：J 区域 ×1e12", cost: powerCosts.galacticReturn },
      { id: "stellar-sea-gift", name: "星海馈赠", description: "成功获得可堆叠宝物时，获得数量 ×2；不增加判定次数。", previewId: "stellar-sea-gift-preview", preview: "解锁后：可堆叠宝物获得数量 ×2", cost: powerCosts.stellarSeaGift },
      { id: "stellar-resonance", primaryPreview: true, name: "群星共振", description: "使公共战力区域倍率 ×1e4。", previewId: "stellar-resonance-preview", preview: "解锁后：战力区域 ×1e4", cost: powerCosts.stellarResonance }
    ]),
    supercluster: Object.freeze([
      { id: "great-attractor", primaryPreview: true, name: "巨引源", description: "使公共 J 区域指数 ^1.02。", previewId: "great-attractor-preview", preview: "解锁后：J 区域 ^1.02", cost: powerCosts.greatAttractor },
      { id: "large-scale-adaptation", primaryPreview: true, name: "大尺度适应", description: "使统一古戈尔惩罚强度 ×0.95。", previewId: "large-scale-adaptation-preview", preview: "解锁后：古戈尔惩罚强度 ×0.95", cost: powerCosts.largeScaleAdaptation },
      { id: "supercluster-collapse", primaryPreview: true, name: "超团坍缩", description: "使公共战力区域指数 ^1.02。", previewId: "supercluster-collapse-preview", preview: "解锁后：战力区域 ^1.02", cost: powerCosts.superclusterCollapse }
    ]),
    cosmic: Object.freeze([
      { id: "cosmic-web", primaryPreview: true, name: "宇宙网", description: "使公共 J 区域指数 ^1.03。", previewId: "cosmic-web-preview", preview: "解锁后：J 区域 ^1.03", cost: powerCosts.cosmicWeb },
      { id: "scale-unification", name: "尺度统一", description: "使统一古戈尔惩罚强度 ×0.85，并与其他强度修正乘算。", previewId: "scale-unification-preview", preview: "解锁后：古戈尔惩罚强度 ×0.85", cost: powerCosts.scaleUnification },
      { id: "spacetime-framework", primaryPreview: true, name: "时空骨架", description: "使公共战力区域指数 ^1.03。", previewId: "spacetime-framework-preview", preview: "解锁后：战力区域 ^1.03", cost: powerCosts.spacetimeFramework }
    ])
  });

  function mountConfiguredCards(root = document) {
    Object.entries(scaleUpgradeGroups).forEach(([group, definitions]) => {
      const container = root.getElementById(`${group}-upgrade-list`);
      if (container) renderUpgradeCards(container, definitions);
    });
  }

  const cardCatalog = Object.freeze({
  "wall-upgrade-list": "\r\n                  <article class=\"item-row\" id=\"water-upgrade\" data-sort-cost=\"20000\">\r\n                    <div class=\"item-content\">\r\n                      <h2>击水</h2>\r\n                      <p>根据最高战力，提升 J 获取。</p>\r\n                    </div>\r\n                    <div class=\"purchase-control\">\r\n                      <span id=\"water-preview\">解锁后：J 获取 ×1</span>\n                      <small>消耗 20k 战力</small>\r\n                      <button id=\"buy-water\" class=\"primary-button\" type=\"button\">升级</button>\r\n                    </div>\r\n                  </article>\r\n\r\n                  <article class=\"item-row\" id=\"ghost-brain-upgrade\" data-sort-cost=\"50000\">\r\n                    <div class=\"item-content\">\r\n                      <h2>鬼脑</h2>\r\n                      <p>根据最高战力，每秒获得战力。</p>\r\n                    </div>\r\n                    <div class=\"purchase-control\">\r\n                      <span id=\"ghost-brain-preview\">解锁后实际：+0 战力/秒</span>\n                      <small>消耗 50k 战力</small>\r\n                      <button id=\"buy-ghost-brain\" class=\"primary-button\" type=\"button\">升级</button>\r\n                    </div>\r\n                  </article>\r\n\r\n                  <article class=\"item-row\" id=\"natural-strength-upgrade\" data-sort-cost=\"10000\">\r\n                    <div class=\"item-content\">\r\n                      <h2>天生神力</h2>\r\n                      <p>根据当前 J，增加战力获取。</p>\r\n                    </div>\r\n                    <div class=\"purchase-control\">\r\n                      <span id=\"natural-strength-preview\">解锁后：战力获取 ×1</span>\r\n                      <small>消耗 10k 战力</small>\r\n                      <button id=\"buy-natural-strength\" class=\"primary-button\" type=\"button\">升级</button>\r\n                    </div>\r\n                  </article>\r\n\r\n                  <article class=\"item-row\" id=\"mental-power-upgrade\" data-sort-cost=\"100000\">\r\n                    <div class=\"item-content\">\r\n                      <h2>精神力量</h2>\r\n                      <p>使集中获得战力百分比提高1个百分点。</p>\n                    </div>\r\n                    <div class=\"purchase-control\">\r\n                      <span id=\"mental-power-preview\">解锁后：集中比例 +1个百分点</span>\n                      <small>消耗 100k 战力</small>\r\n                      <button id=\"buy-mental-power\" class=\"primary-button\" type=\"button\">升级</button>\r\n                    </div>\r\n                  </article>\r\n\r\n                  <article class=\"item-row\" id=\"life-power-upgrade\" data-sort-cost=\"200000\">\r\n                    <div class=\"item-content\">\r\n                      <h2>生命力量</h2>\r\n                      <p>使健身倍率×1.5。</p>\r\n                    </div>\r\n                    <div class=\"purchase-control\">\r\n                      <span id=\"life-power-preview\">解锁后：健身倍率 ×1.50</span>\r\n                      <small>消耗 200k 战力</small>\r\n                      <button id=\"buy-life-power\" class=\"primary-button\" type=\"button\">升级</button>\r\n                    </div>\r\n                  </article>\r\n                ",
  "house-upgrade-list": "\r\n                  <article class=\"item-row\" id=\"my-style-upgrade\" data-sort-cost=\"20000000\">\r\n                    <div class=\"item-content\"><h2>我流</h2><p>根据当前J，增加健身倍率（加法）。</p></div>\r\n                    <div class=\"purchase-control\"><span id=\"my-style-preview\">解锁后：健身倍率 ×1.00</span><small>消耗 20M 战力</small><button id=\"buy-my-style\" class=\"primary-button\" type=\"button\">升级</button></div>\r\n                  </article>\r\n\r\n                  <article class=\"item-row\" id=\"intuition-upgrade\" data-sort-cost=\"50000000\">\r\n                    <div class=\"item-content\"><h2>直感</h2><p>根据当前战力，提升集中倍率。</p></div>\r\n                    <div class=\"purchase-control\"><span id=\"intuition-preview\">解锁后：集中倍率 ×1.00</span><small>消耗 50M 战力</small><button id=\"buy-intuition\" class=\"primary-button\" type=\"button\">升级</button></div>\r\n                  </article>\r\n\r\n                  <article class=\"item-row\" id=\"sonic-movement-upgrade\" data-sort-cost=\"100000000\">\r\n                    <div class=\"item-content\"><h2>音速移动</h2><p>使跑步倍率×3.8。</p></div>\r\n                    <div class=\"purchase-control\"><span id=\"sonic-movement-preview\">解锁后：跑步倍率 ×3.80</span><small>消耗 100M 战力</small><button id=\"buy-sonic-movement\" class=\"primary-button\" type=\"button\">升级</button></div>\r\n                  </article>\r\n\r\n                  <article class=\"item-row\" id=\"carbon-limit-upgrade\" data-sort-cost=\"150000000\">\r\n                    <div class=\"item-content\"><h2>碳基界限</h2><p>根据当前J，增加健身倍率（加法）。</p></div>\r\n                    <div class=\"purchase-control\"><span id=\"carbon-limit-preview\">解锁后：健身倍率加法 +0</span><small>消耗 150M 战力</small><button id=\"buy-carbon-limit\" class=\"primary-button\" type=\"button\">升级</button></div>\r\n                  </article>\r\n\r\n                  <article class=\"item-row\" id=\"killing-intent-upgrade\" data-sort-cost=\"300000000\">\r\n                    <div class=\"item-content\"><h2>杀气</h2><p>根据当前战力，每秒获得J。</p></div>\n                    <div class=\"purchase-control\"><span id=\"killing-intent-preview\">解锁后实际：+0 J/秒</span><small>消耗 300M 战力</small><button id=\"buy-killing-intent\" class=\"primary-button\" type=\"button\">升级</button></div>\r\n                  </article>\r\n                ",
  "building-upgrade-list": "\r\n                  <article class=\"item-row\" id=\"rock-strike-upgrade\" data-sort-cost=\"600000000\">\r\n                    <div class=\"item-content\"><h2>岩击</h2><p>使打岩倍率×2，并提升20级打岩等级上限。</p></div>\r\n                    <div class=\"purchase-control\"><span id=\"rock-strike-preview\">解锁后：打岩来源 ×2；等级上限 +20</span><small>消耗 600M 战力</small><button id=\"buy-rock-strike\" class=\"primary-button\" type=\"button\">升级</button></div>\r\n                  </article>\r\n\r\n                  <article class=\"item-row\" id=\"high-speed-metabolism-upgrade\" data-sort-cost=\"1500000000\">\r\n                    <div class=\"item-content\"><h2>高速代谢</h2><p>使手动锻炼来源×1.75。</p></div>\r\n                    <div class=\"purchase-control\"><span id=\"high-speed-metabolism-preview\">解锁后：锻炼来源 ×1.75</span><small>消耗 1.5e9 战力</small><button id=\"buy-high-speed-metabolism\" class=\"primary-button\" type=\"button\">升级</button></div>\r\n                  </article>\r\n\r\n                  <article class=\"item-row\" id=\"endurance-enhancement-upgrade\" data-sort-cost=\"4000000000\">\r\n                    <div class=\"item-content\"><h2>耐力强化</h2><p>使健身倍率×2，并提升20级健身等级上限。</p></div>\r\n                    <div class=\"purchase-control\"><span id=\"endurance-enhancement-preview\">解锁后：健身倍率 ×2；等级上限 +20</span><small>消耗 4e9 战力</small><button id=\"buy-endurance-enhancement\" class=\"primary-button\" type=\"button\">升级</button></div>\r\n                  </article>\r\n\r\n                  <article class=\"item-row\" id=\"bullet-time-upgrade\" data-sort-cost=\"10000000000\">\r\n                    <div class=\"item-content\"><h2>子弹时间</h2><p>使战力获取×1.5。</p></div>\r\n                    <div class=\"purchase-control\"><span id=\"bullet-time-preview\">解锁后：战力获取 ×1.5</span><small>消耗 1e10 战力</small><button id=\"buy-bullet-time\" class=\"primary-button\" type=\"button\">升级</button></div>\r\n                  </article>\r\n\r\n                  <article class=\"item-row\" id=\"dynamic-focus-upgrade\" data-sort-cost=\"20000000000\">\r\n                    <div class=\"item-content\"><h2>动态专注</h2><p>使集中倍率×1.5。</p></div>\r\n                    <div class=\"purchase-control\"><span id=\"dynamic-focus-preview\">解锁后：集中倍率 ×1.5</span><small>消耗 2e10 战力</small><button id=\"buy-dynamic-focus\" class=\"primary-button\" type=\"button\">升级</button></div>\r\n                  </article>\r\n                ",
  "street-upgrade-list": "\r\n                  <article class=\"item-row\" id=\"super-perception-upgrade\" data-sort-cost=\"50000000000\">\r\n                    <div class=\"item-content\"><h2>超直感</h2><p>使直感的倍率×1.5。</p></div>\r\n                    <div class=\"purchase-control\"><span id=\"super-perception-preview\">解锁后：直感效果 ×1.5</span><small>消耗 5e10 战力</small><button id=\"buy-super-perception\" class=\"primary-button\" type=\"button\">升级</button></div>\r\n                  </article>\r\n                  <article class=\"item-row\" id=\"invulnerable-upgrade\" data-sort-cost=\"80000000000\">\r\n                    <div class=\"item-content\"><h2>金刚不坏</h2><p>使健身获取提升1.15指数。</p></div>\r\n                    <div class=\"purchase-control\"><span id=\"invulnerable-preview\">解锁后：健身来源 ^1.15</span><small>消耗 8e10 战力</small><button id=\"buy-invulnerable\" class=\"primary-button\" type=\"button\">升级</button></div>\r\n                  </article>\r\n                  <article class=\"item-row\" id=\"regeneration-upgrade\" data-sort-cost=\"150000000000\">\r\n                    <div class=\"item-content\"><h2>再生</h2><p>使健身倍率×5。</p></div>\r\n                    <div class=\"purchase-control\"><span id=\"regeneration-preview\">解锁后：健身倍率 ×5</span><small>消耗 1.5e11 战力</small><button id=\"buy-regeneration\" class=\"primary-button\" type=\"button\">升级</button></div>\r\n                  </article>\r\n                  <article class=\"item-row\" id=\"superpower-upgrade\" data-sort-cost=\"300000000000\">\r\n                    <div class=\"item-content\"><h2>异能</h2><p>使战力获取提升1.05指数。</p></div>\r\n                    <div class=\"purchase-control\"><span id=\"superpower-preview\">解锁后：战力区域 ^1.05</span><small>消耗 3e11 战力</small><button id=\"buy-superpower\" class=\"primary-button\" type=\"button\">升级</button></div>\r\n                  </article>\r\n                  <article class=\"item-row\" id=\"super-speed-thinking-upgrade\" data-sort-cost=\"500000000000\">\r\n                    <div class=\"item-content\"><h2>超速思维</h2><p>使杀气倍率×5。</p></div>\r\n                    <div class=\"purchase-control\"><span id=\"super-speed-thinking-preview\">解锁后：杀气倍率 ×5</span><small>消耗 5e11 战力</small><button id=\"buy-super-speed-thinking\" class=\"primary-button\" type=\"button\">升级</button></div>\r\n                  </article>\r\n                  <article class=\"item-row\" id=\"mountain-collapse-upgrade\" data-sort-cost=\"800000000000\">\r\n                    <div class=\"item-content\"><h2>崩山</h2><p>使打岩获取提升1.1指数，并提升20级打岩等级上限。</p></div>\r\n                    <div class=\"purchase-control\"><span id=\"mountain-collapse-preview\">解锁后：打岩来源 ^1.10；等级上限 +20</span><small>消耗 8e11 战力</small><button id=\"buy-mountain-collapse\" class=\"primary-button\" type=\"button\">升级</button></div>\r\n                  </article>\r\n                ",
  "city-upgrade-list": "\n                  <article class=\"item-row\" id=\"mind-division-upgrade\" data-sort-cost=\"5000000000000000\">\n                    <div class=\"item-content\"><h2>思维分割</h2><p>可升3级，每级使集中比例+0.5个百分点。</p></div>\n                    <div class=\"purchase-control\"><span id=\"mind-division-preview\">当前：0/3级</span><small id=\"mind-division-cost\">消耗 5e15 战力</small><button id=\"buy-mind-division\" class=\"primary-button\" type=\"button\">升级</button></div>\n                  </article>\n                  <article class=\"item-row\" id=\"hyper-regeneration-upgrade\" data-sort-cost=\"100000000000000000\">\n                    <div class=\"item-content\"><h2>超速再生</h2><p>将再生倍率由×5提升至×15，并增加20级健身上限。</p></div>\n                    <div class=\"purchase-control\"><span id=\"hyper-regeneration-preview\">解锁后：再生 ×15；健身上限 +20</span><small>消耗 1e17 战力</small><button id=\"buy-hyper-regeneration\" class=\"primary-button\" type=\"button\">升级</button></div>\n                  </article>\n                  <article class=\"item-row\" id=\"mental-domain-upgrade\" data-sort-cost=\"300000000000000000\">\n                    <div class=\"item-content\"><h2>精神领域</h2><p>使鬼脑独立战力来源×5。</p></div>\n                    <div class=\"purchase-control\"><span id=\"mental-domain-preview\">解锁后：鬼脑来源倍率 ×5</span><small>消耗 3e17 战力</small><button id=\"buy-mental-domain\" class=\"primary-button\" type=\"button\">升级</button></div>\n                  </article>\n                  <article class=\"item-row\" id=\"earth-split-upgrade\" data-sort-cost=\"800000000000000000\">\n                    <div class=\"item-content\"><h2>裂地</h2><p>根据当前打岩等级提高崩山指数，并使打岩等级上限 +20。</p></div>\n                    <div class=\"purchase-control\"><span id=\"earth-split-preview\">解锁后：崩山指数随当前打岩等级提高；打岩上限 +20</span><small>消耗 8e17 战力</small><button id=\"buy-earth-split\" class=\"primary-button\" type=\"button\">升级</button></div>\n                  </article>\n                  <article class=\"item-row\" id=\"godspeed-upgrade\" data-sort-cost=\"1200000000000000000\">\n                    <div class=\"item-content\"><h2>神速</h2><p>根据当前战力提高音速移动指数，使音速移动倍率由 ×3.8 提升为 ×(3.8^x)。</p></div>\n                    <div class=\"purchase-control\"><span id=\"godspeed-preview\">解锁后：音速移动指数 1.015；音速移动倍率 ×3.88</span><small>消耗 1.2e18 战力</small><button id=\"buy-godspeed\" class=\"primary-button\" type=\"button\">升级</button></div>\n                  </article>\n                  <article class=\"item-row\" id=\"superpower-evolution-upgrade\" data-sort-cost=\"2000000000000000000\">\n                    <div class=\"item-content\"><h2>异能进化</h2><p>将异能的战力区域指数由 1.05 提高至 1.06。</p></div>\n                    <div class=\"purchase-control\"><span id=\"superpower-evolution-preview\">解锁后：异能指数 1.06</span><small>消耗 2e18 战力</small><button id=\"buy-superpower-evolution\" class=\"primary-button\" type=\"button\">升级</button></div>\n                  </article>\n                  <article class=\"item-row\" id=\"subtle-upgrade\" data-sort-cost=\"4000000000000000000\">\n                    <div class=\"item-content\"><h2>入微</h2><p>使集中来源在来源软上限前提高至^1.05。</p></div>\n                    <div class=\"purchase-control\"><span id=\"subtle-preview\">解锁后：集中来源 ^1.05</span><small>消耗 4e18 战力</small><button id=\"buy-subtle\" class=\"primary-button\" type=\"button\">升级</button></div>\n                  </article>\n                  <article class=\"item-row\" id=\"sky-split-upgrade\" data-sort-cost=\"8000000000000000000\">\n                    <div class=\"item-content\"><h2>裂天</h2><p>根据当前战力提高鬼脑来源倍率。</p></div>\n                    <div class=\"purchase-control\"><span id=\"sky-split-preview\">解锁后：鬼脑来源倍率 ×1</span><small>消耗 8e18 战力</small><button id=\"buy-sky-split\" class=\"primary-button\" type=\"button\">升级</button></div>\n                  </article>\n                ",
  "root-ability-list": "\r\n                      <article class=\"item-row purchased\" id=\"low-grade-root-ability\">\r\n                        <div class=\"item-content\"><h2>下品灵根</h2><p>法力获取×1.1；筑基、结丹、元婴的境界要求分别叠加×1.1。</p></div>\r\n                        <div class=\"purchase-control\"><span id=\"low-grade-root-preview\">法力获取 ×1.10</span><small id=\"low-grade-root-requirement\">前三层境界要求累计叠加</small><button id=\"low-grade-root-state\" class=\"primary-button\" type=\"button\" disabled>已生效</button></div>\r\n                      </article>\r\n                      <article class=\"item-row purchased\" id=\"medium-grade-root-ability\" hidden>\r\n                        <div class=\"item-content\"><h2>中品灵根</h2><p>法力获取×1.15；筑基、结丹、元婴的境界要求分别叠加×1.05。</p></div>\r\n                        <div class=\"purchase-control\"><span id=\"medium-grade-root-preview\">法力获取 ×1.15</span><small id=\"medium-grade-root-requirement\">前三层境界要求累计叠加</small><button id=\"medium-grade-root-state\" class=\"primary-button\" type=\"button\" disabled>已生效</button></div>\r\n                      </article>\r\n                      <article class=\"item-row purchased\" id=\"high-grade-root-ability\" hidden>\r\n                        <div class=\"item-content\"><h2>上品灵根</h2><p>法力获取×2；境界要求倍率×1，不再提高突破需求。</p></div>\r\n                        <div class=\"purchase-control\"><span id=\"high-grade-root-preview\">法力获取 ×2.00</span><small id=\"high-grade-root-requirement\">前三层境界要求累计 ×1.000</small><button id=\"high-grade-root-state\" class=\"primary-button\" type=\"button\" disabled>永久生效</button></div>\r\n                      </article>\r\n                      <article class=\"item-row purchased\" id=\"earth-root-ability\" hidden>\r\n                        <div class=\"item-content\"><h2>地灵根</h2><p>法力获取×4；筑基、结丹、元婴的境界要求分别叠加×0.9。</p></div>\r\n                        <div class=\"purchase-control\"><span id=\"earth-root-preview\">法力获取 ×4.00</span><small id=\"earth-root-requirement\">元婴及以后累计 ×0.729</small><button id=\"earth-root-state\" class=\"primary-button\" type=\"button\" disabled>永久生效</button></div>\r\n                      </article>\r\n                      <article class=\"item-row purchased\" id=\"heaven-root-ability\" hidden>\r\n                        <div class=\"item-content\"><h2>天灵根</h2><p>法力获取×8；筑基、结丹、元婴的境界要求分别叠加×0.75。</p></div>\r\n                        <div class=\"purchase-control\"><span id=\"heaven-root-preview\">法力获取 ×8.00</span><small id=\"heaven-root-requirement\">元婴及以后累计 ×0.422</small><button id=\"heaven-root-state\" class=\"primary-button\" type=\"button\" disabled>永久生效</button></div>\r\n                      </article>\r\n                    ",
  "qi-ability-list": "\r\n                      <article class=\"item-row purchased\" id=\"qi-bottleneck-ability\" data-sort-cost=\"0\">\r\n                        <div class=\"item-content\">\r\n                          <h2>筑基瓶颈</h2>\r\n                          <p>法力越接近当前筑基实际需求，法力获取下降越快；突破筑基后解除。</p>\r\n                        </div>\r\n                        <div class=\"purchase-control\">\r\n                          <span id=\"qi-bottleneck-preview\">当前法力获取 ×1.00</span>\r\n                          <small id=\"foundation-bottleneck-point\">拐点：220 法力</small>\r\n                          <button id=\"qi-bottleneck-state\" class=\"primary-button\" type=\"button\" disabled>已生效</button>\r\n                        </div>\r\n                      </article>\r\n\r\n                      <article class=\"item-row\" id=\"qi-spell-ability\" data-sort-cost=\"20\">\r\n                        <div class=\"item-content\">\r\n                          <h2>炼气法术</h2>\r\n                          <p>每级提供×1.08战力获取。</p>\r\n                        </div>\r\n                        <div class=\"purchase-control\">\r\n                          <span id=\"qi-spell-level\">当前：0/3级（本能力战力获取 ×1.00）</span>\r\n                          <small id=\"qi-spell-cost\">消耗 20 法力</small>\r\n                          <button id=\"buy-qi-spell\" class=\"primary-button\" type=\"button\">升级</button>\r\n                        </div>\r\n                      </article>\r\n\r\n                      <article class=\"item-row\" id=\"immortal-life-ability\" data-sort-cost=\"80\">\r\n                        <div class=\"item-content\">\r\n                          <h2>仙道贵生</h2>\r\n                          <p>舍弃部分战力获取，换取更高的法力获取。</p>\r\n                        </div>\r\n                        <div class=\"purchase-control\">\r\n                          <span id=\"immortal-life-preview\">解锁后：战力 ×0.95；法力 ×1.10</span>\r\n                          <small id=\"immortal-life-cost\">消耗 80 法力</small>\r\n                          <button id=\"unlock-immortal-life\" class=\"primary-button\" type=\"button\">解锁</button>\r\n                        </div>\r\n                      </article>\r\n                    ",
  "foundation-ability-list": "\r\n                      <article class=\"item-row purchased\" id=\"foundation-bottleneck-ability\" data-sort-cost=\"0\">\r\n                        <div class=\"item-content\">\r\n                          <h2>结丹瓶颈</h2>\r\n                          <p>法力越接近当前结丹实际需求，法力获取下降越快；突破结丹后解除。</p>\r\n                        </div>\r\n                        <div class=\"purchase-control\">\r\n                          <span id=\"foundation-bottleneck-preview\">当前法力获取 ×1.00</span>\r\n                          <small id=\"golden-core-bottleneck-point\">拐点：8k 法力</small>\r\n                          <button id=\"foundation-bottleneck-state\" class=\"primary-button\" type=\"button\" disabled>已生效</button>\r\n                        </div>\r\n                      </article>\r\n\r\n                      <article class=\"item-row\" id=\"technique-ability\" data-sort-cost=\"1200\">\r\n                        <div class=\"item-content\">\r\n                          <h2>功法</h2>\r\n                          <p>提升全部法力获取与 J 获取。</p>\r\n                        </div>\r\n                        <div class=\"purchase-control\">\r\n                          <span id=\"technique-preview\">解锁后：法力 ×1.50；J ×1.50</span>\r\n                          <small>消耗 1.2k 法力</small>\r\n                          <button id=\"unlock-technique\" class=\"primary-button\" type=\"button\">解锁</button>\r\n                        </div>\r\n                      </article>\r\n\r\n                      <article class=\"item-row\" id=\"circulation-stage\" data-sort-cost=\"400\">\r\n                        <div class=\"item-content\">\r\n                          <h2>周天</h2>\r\n                          <p>每秒自动获得当前吐纳法力的6%；功法小成后提高至8%。</p>\n                        </div>\r\n                        <div class=\"purchase-control\">\r\n                          <span id=\"circulation-preview\">解锁后：+0 法力/秒</span>\r\n                          <small>消耗 400 法力</small>\r\n                          <button id=\"unlock-circulation\" class=\"primary-button\" type=\"button\">解锁</button>\r\n                        </div>\r\n                      </article>\r\n\r\n                      <article class=\"item-row\" id=\"mana-liquefaction-ability\" data-sort-cost=\"800\">\r\n                        <div class=\"item-content\">\r\n                          <h2>法力液化</h2>\r\n                          <p>降低法力获取，提升法力的 J 来源，并提高吐纳 J 曲线指数。</p>\r\n                        </div>\r\n                        <div class=\"purchase-control\">\r\n                          <span id=\"mana-liquefaction-preview\">解锁后：法力 ×0.80；法力 J 来源 ×1.50；吐纳 J 曲线指数 +0.3</span>\r\n                          <small id=\"mana-liquefaction-cost\">消耗 800 法力</small>\r\n                          <button id=\"unlock-mana-liquefaction\" class=\"primary-button\" type=\"button\">解锁</button>\r\n                        </div>\r\n                      </article>\r\n\r\n                      <article class=\"item-row\" id=\"longevity-ability\" data-sort-cost=\"200\" hidden>\r\n                        <div class=\"item-content\">\r\n                          <h2>延年益寿200载</h2>\r\n                          <p>每级使健身等级上限 +10，并提供健身倍率 ×2；本能力各级倍率加算。</p>\r\n                        </div>\r\n                        <div class=\"purchase-control\">\r\n                          <span id=\"longevity-level\">当前：0/2级</span>\r\n                          <small id=\"longevity-cost\">消耗 200 法力</small>\r\n                          <button id=\"buy-longevity\" class=\"primary-button\" type=\"button\">升级</button>\r\n                        </div>\r\n                      </article>\r\n\r\n                      <article class=\"item-row\" id=\"foundation-spell-ability\" data-sort-cost=\"300\">\r\n                        <div class=\"item-content\">\r\n                          <h2>筑基法术</h2>\r\n                          <p>每级提供×1.5战力获取。</p>\r\n                        </div>\r\n                        <div class=\"purchase-control\">\r\n                          <span id=\"foundation-spell-level\">当前：0/3级（本能力战力获取 ×1.00）</span>\r\n                          <small id=\"foundation-spell-cost\">消耗 300 法力</small>\r\n                          <button id=\"buy-foundation-spell\" class=\"primary-button\" type=\"button\">升级</button>\r\n                        </div>\r\n                      </article>\r\n                    ",
  "golden-core-ability-list": "\r\n                      <article class=\"item-row purchased\" id=\"golden-core-bottleneck-ability\" data-sort-cost=\"0\">\r\n                        <div class=\"item-content\">\r\n                          <h2>元婴瓶颈</h2>\r\n                          <p>法力越接近当前元婴实际需求，法力获取下降越快；突破元婴后解除。</p>\r\n                        </div>\r\n                        <div class=\"purchase-control\">\r\n                          <span id=\"golden-core-bottleneck-preview\">当前法力获取 ×1.00</span>\r\n                          <small id=\"nascent-soul-bottleneck-point\">拐点：当前元婴实际需求</small>\r\n                          <button id=\"golden-core-bottleneck-state\" class=\"primary-button\" type=\"button\" disabled>已生效</button>\r\n                        </div>\r\n                      </article>\r\n\r\n                      <article class=\"item-row\" id=\"natural-treasure-ability\" data-sort-cost=\"9007199254739991\">\r\n                        <div class=\"item-content\">\r\n                          <h2>天材地宝</h2>\r\n                          <p>按有效探寻量积累独立进度升级，保留小数。每级使法力基础倍率增加 24%，再计算衰减。</p>\r\n                        </div>\r\n                        <div class=\"purchase-control\">\r\n                          <span id=\"natural-treasure-level\">当前：0/10级（法力获取 ×1.00）</span>\r\n                          <small id=\"natural-treasure-chance\">独立进度 0 / 10 有效探寻量</small>\r\n                          <small>需求按原概率倒数计算；满级不再接收新输入</small>\r\n                          <button id=\"natural-treasure-state\" class=\"primary-button\" type=\"button\" disabled>仅可通过探寻升级</button>\r\n                        </div>\r\n                      </article>\r\n\r\n                      <article class=\"item-row\" id=\"golden-core-longevity-ability\" data-sort-cost=\"10000\">\r\n                        <div class=\"item-content\">\r\n                          <h2>延年益寿400载</h2>\r\n                          <p>每级使健身等级上限 +10，并提供健身倍率 ×4；本能力各级倍率加算。</p>\r\n                        </div>\r\n                        <div class=\"purchase-control\">\r\n                          <span id=\"golden-core-longevity-level\">当前：0/2级</span>\r\n                          <small id=\"golden-core-longevity-cost\">消耗 10k 法力</small>\r\n                          <button id=\"buy-golden-core-longevity\" class=\"primary-button\" type=\"button\">升级</button>\r\n                        </div>\r\n                      </article>\r\n\r\n                      <article class=\"item-row\" id=\"mana-solidification-ability\" data-sort-cost=\"16000\">\r\n                        <div class=\"item-content\">\r\n                          <h2>法力固化</h2>\r\n                          <p>降低法力获取，提升战力获取，并提高吐纳 J 曲线指数。</p>\r\n                        </div>\r\n                        <div class=\"purchase-control\">\r\n                          <span id=\"mana-solidification-preview\">解锁后：法力 ×0.90；战力 ×1.15；吐纳 J 曲线指数 +0.4</span>\r\n                          <small id=\"mana-solidification-cost\">消耗 16k 法力</small>\r\n                          <button id=\"unlock-mana-solidification\" class=\"primary-button\" type=\"button\">解锁</button>\r\n                        </div>\r\n                      </article>\r\n\r\n                      <article class=\"item-row\" id=\"minor-technique-ability\" data-sort-cost=\"20000\">\r\n                        <div class=\"item-content\">\r\n                          <h2>功法小成</h2>\r\n                          <p>将周天比例由6%提高至8%。</p>\n                        </div>\r\n                        <div class=\"purchase-control\">\r\n                          <span id=\"minor-technique-preview\">解锁后：周天比例 6% → 8%</span>\r\n                          <small>消耗 20k 法力</small>\r\n                          <button id=\"unlock-minor-technique\" class=\"primary-button\" type=\"button\">解锁</button>\r\n                        </div>\r\n                      </article>\r\n\r\n                      <article class=\"item-row\" id=\"magic-treasure-ability\" data-sort-cost=\"30000\">\r\n                        <div class=\"item-content\">\r\n                          <h2>法宝</h2>\r\n                          <p>根据当前法力，形成独立自动战力来源。</p>\r\n                        </div>\r\n                        <div class=\"purchase-control\">\r\n                          <span id=\"magic-treasure-preview\">解锁后实际：+0 战力/秒</span>\r\n                          <small>消耗 30k 法力</small>\r\n                          <button id=\"unlock-magic-treasure\" class=\"primary-button\" type=\"button\">解锁</button>\r\n                        </div>\r\n                      </article>\r\n\r\n                      <article class=\"item-row\" id=\"scatter-rebuild-ability\" data-sort-cost=\"9007199254739992\">\r\n                        <div class=\"item-content\">\r\n                          <h2>散功重修</h2>\r\n                          <p id=\"scatter-rebuild-description\">第一次保留普通人强化；重置资源、量级与境界，但保留仙道能力。</p>\r\n                        </div>\r\n                        <div class=\"purchase-control\">\r\n                          <span id=\"scatter-rebuild-level\">当前：0/3次</span>\r\n                          <small id=\"scatter-rebuild-preview\">结丹需求 ×1；元婴需求 ×1；吐纳法力 ×1</small>\n                          <small>消耗：不消耗法力，重置当前轮次进度</small>\r\n                          <button id=\"scatter-rebuild\" class=\"primary-button\" type=\"button\">散功重修</button>\r\n                        </div>\r\n                      </article>\r\n                    ",
  "nascent-soul-ability-list": "\r\n                      <article class=\"item-row purchased\" id=\"nascent-soul-bottleneck-ability\" data-sort-cost=\"0\">\r\n                        <div class=\"item-content\">\r\n                          <h2>化神瓶颈</h2>\r\n                          <p>法力越接近当前化神实际需求，法力获取下降越快；突破化神后解除。</p>\r\n                        </div>\r\n                        <div class=\"purchase-control\">\r\n                          <span id=\"nascent-soul-bottleneck-preview\">当前法力获取 ×1.00</span>\r\n                          <small id=\"spirit-transformation-bottleneck-point\">拐点：当前化神实际需求</small>\r\n                          <button id=\"nascent-soul-bottleneck-state\" class=\"primary-button\" type=\"button\" disabled>已生效</button>\r\n                        </div>\r\n                      </article>\r\n\r\n                      <article class=\"item-row\" id=\"material-control-ability\" data-sort-cost=\"50000000\">\r\n                        <div class=\"item-content\"><h2>御物</h2><p>使法宝独立战力来源×5。</p></div>\r\n                        <div class=\"purchase-control\"><span id=\"material-control-preview\">解锁后：法宝来源倍率 ×5</span><small>消耗 50M 法力</small><button id=\"unlock-material-control\" class=\"primary-button\" type=\"button\">解锁</button></div>\r\n                      </article>\r\n\r\n                      <article class=\"item-row\" id=\"flying-escape-ability\" data-sort-cost=\"100000000\">\r\n                        <div class=\"item-content\">\r\n                          <h2>飞遁</h2>\r\n                          <p>使普通探寻来源×10。</p>\n                        </div>\r\n                        <div class=\"purchase-control\">\r\n                          <span id=\"flying-escape-preview\">解锁后：普通探寻来源 ×10</span>\r\n                          <small>消耗 100M 法力</small>\r\n                          <button id=\"unlock-flying-escape\" class=\"primary-button\" type=\"button\">解锁</button>\r\n                        </div>\r\n                      </article>\r\n\r\n                      <article class=\"item-row\" id=\"longevity-800-ability\" data-sort-cost=\"100000000\">\r\n                        <div class=\"item-content\">\r\n                          <h2>延年益寿800载</h2>\r\n                          <p>每级使健身等级上限 +10，并提供健身倍率 ×8；本能力各级倍率加算，最多4级。</p>\r\n                        </div>\r\n                        <div class=\"purchase-control\">\r\n                          <span id=\"longevity-800-level\">当前：0/4级</span>\r\n                          <small id=\"longevity-800-cost\">消耗 100M 法力</small>\r\n                          <button id=\"buy-longevity-800\" class=\"primary-button\" type=\"button\">升级</button>\r\n                        </div>\r\n                      </article>\r\n\r\n                      <article class=\"item-row\" id=\"divine-sense-ability\" data-sort-cost=\"250000000\">\r\n                        <div class=\"item-content\"><h2>神识</h2><p>使每次获得的有效探寻量×1.25。</p></div>\r\n                        <div class=\"purchase-control\"><span id=\"divine-sense-preview\">解锁后：有效探寻量 ×1.25</span><small>消耗 250M 法力</small><button id=\"unlock-divine-sense\" class=\"primary-button\" type=\"button\">解锁</button></div>\r\n                      </article>\r\n\r\n                      <article class=\"item-row\" id=\"great-cultivator-ability\" data-sort-cost=\"500000000\">\n                        <div class=\"item-content\"><h2>大修士</h2><p>每个当前已解锁仙道境界提供×1.5 J 获取，本能力内部加算。</p></div>\n                        <div class=\"purchase-control\"><span id=\"great-cultivator-preview\">解锁后：根据当前境界提供 J 获取</span><small>消耗 500M 法力</small><button id=\"unlock-great-cultivator\" class=\"primary-button\" type=\"button\">解锁</button></div>\n                      </article>\n\n                      <article class=\"item-row\" id=\"second-nascent-soul-ability\" data-sort-cost=\"1000000000\">\n                        <div class=\"item-content\"><h2>第二元婴</h2><p>使周天最终比例×1.8，不影响主动吐纳和其他法力来源。</p></div>\n                        <div class=\"purchase-control\"><span id=\"second-nascent-soul-preview\">解锁后：周天最终比例 ×1.8</span><small>消耗 1e9 法力</small><button id=\"unlock-second-nascent-soul\" class=\"primary-button\" type=\"button\">解锁</button></div>\n                      </article>\n\r\n                      <article class=\"item-row\" id=\"reincarnation-ability\" data-sort-cost=\"9007199254739993\">\r\n                        <div class=\"item-content\"><h2>转世重修</h2><p id=\"reincarnation-description\">提升永久灵根并重置本轮绝大多数进度；需要确认，自动升级不会执行。</p></div>\r\n                        <div class=\"purchase-control\"><span id=\"reincarnation-level\">当前：0/3次</span><small id=\"reincarnation-preview\">下一次：上品灵根；重返元婴后法力 J 来源 ^1.05</small><small>消耗：不消耗法力，重置当前轮次进度</small><button id=\"reincarnate\" class=\"primary-button\" type=\"button\">转世重修</button></div>\r\n                      </article>\r\n                    ",
  "spirit-transformation-ability-list": "\n                      <article class=\"item-row purchased\" id=\"spirit-transformation-bottleneck-ability\" data-sort-cost=\"0\">\n                        <div class=\"item-content\"><h2>炼虚瓶颈</h2><p>法力越接近当前炼虚实际需求，法力获取下降越快；突破炼虚后解除。</p></div>\n                        <div class=\"purchase-control\"><span id=\"spirit-transformation-bottleneck-preview\">当前法力获取 ×1.00</span><small id=\"void-refinement-bottleneck-point\">拐点：当前炼虚实际需求</small><button id=\"spirit-transformation-bottleneck-state\" class=\"primary-button\" type=\"button\" disabled>已生效</button></div>\n                      </article>\n                      <article class=\"item-row\" id=\"spirit-world-ascension-ability\" data-sort-cost=\"1000000000000\">\n                        <div class=\"item-content\"><h2>飞升灵界</h2><p>使探寻法力 ×8，并使天材地宝等级上限 +10。</p></div>\n                        <div class=\"purchase-control\"><span id=\"spirit-world-ascension-preview\">解锁后：探寻法力 ×8；天材地宝等级上限 +10</span><small>消耗 1e12 法力</small><button id=\"unlock-spirit-world-ascension\" class=\"primary-button\" type=\"button\">解锁</button></div>\n                      </article>\n                      <article class=\"item-row\" id=\"aura-control-ability\" data-sort-cost=\"3000000000000\">\n                        <div class=\"item-content\"><h2>操控灵气</h2><p>根据当前战力提高吐纳法力获取，周天通过吐纳来源间接受益。</p></div>\n                        <div class=\"purchase-control\"><span id=\"aura-control-preview\">解锁后：吐纳法力获取 ×1</span><small>消耗 3e12 法力</small><button id=\"unlock-aura-control\" class=\"primary-button\" type=\"button\">解锁</button></div>\n                      </article>\n                      <article class=\"item-row\" id=\"equal-heaven-longevity-ability\" data-sort-cost=\"8000000000000\">\n                        <div class=\"item-content\"><h2>寿与天齐</h2><p>健身等级上限+10，并提供独立健身倍率×8。</p></div>\n                        <div class=\"purchase-control\"><span id=\"equal-heaven-longevity-preview\">解锁后：健身 ×8；等级上限 +10</span><small>消耗 8e12 法力</small><button id=\"unlock-equal-heaven-longevity\" class=\"primary-button\" type=\"button\">解锁</button></div>\n                      </article>\n                      <article class=\"item-row purchased\" id=\"minor-tribulation-ability\" data-sort-cost=\"0\">\n                        <div class=\"item-content\"><h2>小天劫</h2><p>根据单次探寻中探寻量，削弱探寻收益。</p></div>\n                        <div class=\"purchase-control\"><span id=\"minor-tribulation-preview\">小天劫负荷 0/150</span><small id=\"minor-tribulation-recovery\">战力 ^0.995；探寻法力 ^0.950</small><button class=\"primary-button\" type=\"button\" disabled>化神自带</button></div>\n                      </article>\n                      <article class=\"item-row\" id=\"five-elements-ability\" data-sort-cost=\"10000000000000\">\n                        <div class=\"item-content\"><h2>五行俱全</h2><p>使周天比例增加5个百分点。</p></div>\n                        <div class=\"purchase-control\"><span id=\"five-elements-preview\">解锁后：周天比例 +5个百分点</span><small>消耗 1e13 法力</small><button id=\"unlock-five-elements\" class=\"primary-button\" type=\"button\">解锁</button></div>\n                      </article>\n                      <article class=\"item-row\" id=\"abundant-aura-ability\" data-sort-cost=\"10000000000000\">\n                        <div class=\"item-content\"><h2>灵气充沛</h2><p>使吐纳 J 曲线指数 +0.8。</p></div>\n                        <div class=\"purchase-control\"><span id=\"abundant-aura-preview\">解锁后：吐纳 J 曲线指数至少 +0.8</span><small>消耗 1e13 法力</small><button id=\"unlock-abundant-aura\" class=\"primary-button\" type=\"button\">解锁</button></div>\n                      </article>\n                      <article class=\"item-row\" id=\"heavenly-treasure-ability\" data-sort-cost=\"5000000000000\">\n                        <div class=\"item-content\"><h2>通天灵宝</h2><p>可升3级，依次解锁永久烙印：仙道·虚天鼎、仙道·八灵尺、仙道·万妖幡；已有烙印会自动恢复对应等级。</p></div>\n                        <div class=\"purchase-control\"><span id=\"heavenly-treasure-level\">当前：0/3级</span><small id=\"heavenly-treasure-cost\">消耗 5e12 法力</small><button id=\"buy-heavenly-treasure\" class=\"primary-button\" type=\"button\">升级</button></div>\n                      </article>\n                    ",
  "dao-ancestor-ability-list": "\r\n                      <article class=\"item-row\" id=\"dao-law-unity-ability\"><div class=\"item-content\"><h2>大道归一</h2><p>法则与法则本源生效后，将最终法则倍率提高到原倍率的 1.60 次方。</p></div><div class=\"purchase-control\"><span id=\"dao-law-unity-preview\">解锁后：最终法则倍率 ^1.60</span><small>消耗 1e24 仙灵力</small><button id=\"unlock-dao-law-unity\" class=\"primary-button\" type=\"button\">解锁</button></div></article>\r\n                      <article class=\"item-row\" id=\"dao-domain-ability\"><div class=\"item-content\"><h2>界域</h2><p>根据当前仙灵力提升灵域效果。</p></div><div class=\"purchase-control\"><span id=\"dao-domain-preview\">解锁后：灵域来源获得无上限指数</span><small>消耗 3e24 仙灵力</small><button id=\"unlock-dao-domain\" class=\"primary-button\" type=\"button\">解锁</button></div></article>\r\n                      <article class=\"item-row\" id=\"dao-power-ability\"><div class=\"item-content\"><h2>道祖威能</h2><p>根据当前仙灵力获取战力。</p></div><div class=\"purchase-control\"><span id=\"dao-power-preview\">解锁后：生成独立战力来源</span><small>消耗 1e25 仙灵力</small><button id=\"unlock-dao-power\" class=\"primary-button\" type=\"button\">解锁</button></div></article>\r\n                      <article class=\"item-row\" id=\"dao-time-law-ability\"><div class=\"item-content\"><h2>时间法则</h2><p>按本次转生实际经过时间，无上限指数提升J、战力、法力与仙灵力获取，并在量级软上限前结算。</p></div><div class=\"purchase-control\"><span id=\"dao-time-law-preview\">解锁后：按本次转生时间提升四类资源</span><small>消耗 3e25 仙灵力</small><button id=\"unlock-dao-time-law\" class=\"primary-button\" type=\"button\">解锁</button></div></article>\r\n                      <article class=\"item-row\" id=\"dao-assimilation-ability\"><div class=\"item-content\"><h2>天道同化</h2><p>根据仙灵力逐层弱化所有仍生效的正常量级软上限；不影响挑战及其他特殊软上限。</p></div><div class=\"purchase-control\"><span id=\"dao-assimilation-preview\">解锁后：逐层弱化正常量级软上限</span><small>消耗 1e26 仙灵力</small><button id=\"unlock-dao-assimilation\" class=\"primary-button\" type=\"button\">解锁</button></div></article>",
  "realm-card-list": "\r\n                  <article class=\"item-row\" id=\"qi-refining-stage\">\r\n                    <div class=\"item-content\">\r\n                      <h2>炼气</h2>\r\n                      <p>解锁资源·法力（法力可提供J）与行动·吐纳，并使健身倍率×5，解除爆墙软上限。</p>\r\n                    </div>\r\n                    <div class=\"purchase-control\">\r\n                      <span>开启仙道修炼</span>\r\n                      <small>消耗 10k 战力</small>\r\n                      <button id=\"unlock-qi-refining\" class=\"primary-button\" type=\"button\">解锁</button>\r\n                    </div>\r\n                  </article>\r\n\r\n                  <article class=\"item-row\" id=\"foundation-stage\" hidden>\r\n                    <div class=\"item-content\">\r\n                      <h2>筑基</h2>\r\n                      <p>百日筑基，吐纳更难获得法力，解除爆屋软上限。</p>\r\n                    </div>\r\n                    <div class=\"purchase-control\">\r\n                      <span>进入筑基境界</span>\r\n                      <small id=\"foundation-cost\">消耗 220 法力</small>\r\n                      <button id=\"unlock-foundation\" class=\"primary-button\" type=\"button\">解锁</button>\r\n                    </div>\r\n                  </article>\r\n\r\n                  <article class=\"item-row\" id=\"golden-core-stage\" hidden>\r\n                    <div class=\"item-content\">\r\n                      <h2>结丹</h2>\r\n                      <p>凝聚金丹，吐纳更难获得法力，解除爆楼软上限。</p>\r\n                    </div>\r\n                    <div class=\"purchase-control\">\r\n                      <span>进入结丹境界</span>\r\n                      <small id=\"golden-core-cost\">消耗 9.68k 法力</small>\r\n                      <button id=\"unlock-golden-core\" class=\"primary-button\" type=\"button\">解锁</button>\r\n                    </div>\r\n                  </article>\r\n\r\n                  <article class=\"item-row\" id=\"nascent-soul-stage\" hidden>\r\n                    <div class=\"item-content\"><h2>元婴</h2><p>破丹凝婴，解除爆街软上限。</p></div>\r\n                    <div class=\"purchase-control\"><span>进入元婴境界</span><small id=\"nascent-soul-cost\"></small><button id=\"unlock-nascent-soul\" class=\"primary-button\" type=\"button\">解锁</button></div>\r\n                  </article>\r\n\r\n                  <article class=\"item-row\" id=\"spirit-transformation-stage\" hidden>\r\n                    <div class=\"item-content\"><h2>化神</h2><p>化神纵横，解除爆城软上限。</p></div>\r\n                    <div class=\"purchase-control\"><span>进入化神境界</span><small id=\"spirit-transformation-cost\"></small><button id=\"unlock-spirit-transformation\" class=\"primary-button\" type=\"button\">解锁</button></div>\r\n                  </article>\r\n\r\n                  <article class=\"item-row\" id=\"void-refinement-stage\" hidden>\r\n                    <div class=\"item-content\"><h2>炼虚</h2><p>炼化虚空。</p></div>\r\n                    <div class=\"purchase-control\"><span>进入炼虚境界</span><small id=\"void-refinement-cost\"></small><button id=\"unlock-void-refinement\" class=\"primary-button\" type=\"button\">解锁</button></div>\r\n                  </article>\r\n\r\n                  <article class=\"item-row\" id=\"body-integration-stage\" hidden>\r\n                    <div class=\"item-content\"><h2>合体</h2><p>灵气合体，解除爆国软上限。</p></div>\r\n                    <div class=\"purchase-control\"><span>进入合体境界</span><small id=\"body-integration-cost\"></small><button id=\"unlock-body-integration\" class=\"primary-button\" type=\"button\">解锁</button></div>\r\n                  </article>\r\n\r\n                  <article class=\"item-row\" id=\"mahayana-stage\" hidden>\r\n                    <div class=\"item-content\"><h2>大乘</h2><p>元婴大成，解除爆大陆软上限。</p></div>\r\n                    <div class=\"purchase-control\"><span>进入大乘境界</span><small id=\"mahayana-cost\"></small><button id=\"unlock-mahayana\" class=\"primary-button\" type=\"button\">解锁</button></div>\r\n                  </article>\r\n\r\n                  <article class=\"item-row\" id=\"true-immortal-stage\" hidden>\r\n                    <div class=\"item-content\"><h2>真仙</h2><p>飞升仙界，解锁仙灵力，解除地表软上限。</p></div>\r\n                    <div class=\"purchase-control\"><span>进入真仙境界</span><small id=\"true-immortal-cost\"></small><button id=\"unlock-true-immortal\" class=\"primary-button\" type=\"button\">解锁</button></div>\r\n                  </article>\r\n\r\n                  <article class=\"item-row\" id=\"golden-immortal-stage\" hidden>\r\n                    <div class=\"item-content\"><h2>金仙</h2><p>突破金仙。</p></div>\r\n                    <div class=\"purchase-control\"><span>进入金仙境界</span><small id=\"golden-immortal-cost\"></small><button id=\"unlock-golden-immortal\" class=\"primary-button\" type=\"button\">解锁</button></div>\r\n                  </article>\r\n\r\n                  <article class=\"item-row\" id=\"taiyi-stage\" hidden>\r\n                    <div class=\"item-content\"><h2>太乙</h2><p>突破太乙，解除爆星软上限。</p></div>\r\n                    <div class=\"purchase-control\"><span>进入太乙境界</span><small id=\"taiyi-cost\"></small><button id=\"unlock-taiyi\" class=\"primary-button\" type=\"button\">解锁</button></div>\r\n                  </article>\r\n\r\n                  <article class=\"item-row\" id=\"daluo-stage\" hidden>\r\n                    <div class=\"item-content\"><h2>大罗</h2><p>突破大罗。</p></div>\r\n                    <div class=\"purchase-control\"><span>进入大罗境界</span><small id=\"daluo-cost\"></small><button id=\"unlock-daluo\" class=\"primary-button\" type=\"button\">解锁</button></div>\r\n                  </article>\r\n\r\n                  <article class=\"item-row\" id=\"dao-ancestor-stage\" hidden>\r\n                    <div class=\"item-content\"><h2>道祖</h2><p>突破道祖，解除恒星软上限。</p></div>\r\n                    <div class=\"purchase-control\"><span>进入道祖境界</span><small id=\"dao-ancestor-cost\"></small><button id=\"unlock-dao-ancestor\" class=\"primary-button\" type=\"button\">解锁</button></div>\r\n                  </article>\r\n                    "
});

  const catalogCostBindings = Object.freeze({
    "water-upgrade": [powerCosts.water, "战力"],
    "ghost-brain-upgrade": [powerCosts.ghostBrain, "战力"],
    "natural-strength-upgrade": [powerCosts.naturalStrength, "战力"],
    "mental-power-upgrade": [powerCosts.mentalPower, "战力"],
    "life-power-upgrade": [powerCosts.lifePower, "战力"],
    "my-style-upgrade": [powerCosts.myStyle, "战力"],
    "intuition-upgrade": [powerCosts.intuition, "战力"],
    "sonic-movement-upgrade": [powerCosts.sonicMovement, "战力"],
    "carbon-limit-upgrade": [powerCosts.carbonLimit, "战力"],
    "killing-intent-upgrade": [powerCosts.killingIntent, "战力"],
    "rock-strike-upgrade": [powerCosts.rockStrike, "战力"],
    "high-speed-metabolism-upgrade": [powerCosts.highSpeedMetabolism, "战力"],
    "endurance-enhancement-upgrade": [powerCosts.enduranceEnhancement, "战力"],
    "bullet-time-upgrade": [powerCosts.bulletTime, "战力"],
    "dynamic-focus-upgrade": [powerCosts.dynamicFocus, "战力"],
    "super-perception-upgrade": [powerCosts.superPerception, "战力"],
    "invulnerable-upgrade": [powerCosts.invulnerable, "战力"],
    "regeneration-upgrade": [powerCosts.regeneration, "战力"],
    "superpower-upgrade": [powerCosts.superpower, "战力"],
    "super-speed-thinking-upgrade": [powerCosts.superSpeedThinking, "战力"],
    "mountain-collapse-upgrade": [powerCosts.mountainCollapse, "战力"],
    "mind-division-upgrade": [powerCosts.mindDivision[0], "战力", false],
    "hyper-regeneration-upgrade": [powerCosts.hyperRegeneration, "战力"],
    "mental-domain-upgrade": [powerCosts.mentalDomain, "战力"],
    "earth-split-upgrade": [powerCosts.earthSplit, "战力"],
    "godspeed-upgrade": [powerCosts.godspeed, "战力"],
    "superpower-evolution-upgrade": [powerCosts.superpowerEvolution, "战力"],
    "subtle-upgrade": [powerCosts.subtle, "战力"],
    "sky-split-upgrade": [powerCosts.skySplit, "战力"],
    "qi-spell-ability": [immortalCosts.qiSpell[0], "法力", false],
    "immortal-life-ability": [immortalCosts.immortalLife, "法力", false],
    "technique-ability": [immortalCosts.technique, "法力"],
    "circulation-stage": [immortalCosts.circulation, "法力"],
    "mana-liquefaction-ability": [immortalCosts.manaLiquefaction, "法力", false],
    "longevity-ability": [immortalCosts.longevity[0], "法力", false],
    "foundation-spell-ability": [immortalCosts.foundationSpell[0], "法力", false],
    "golden-core-longevity-ability": [immortalCosts.goldenCoreLongevity[0], "法力", false],
    "mana-solidification-ability": [immortalCosts.manaSolidification, "法力", false],
    "minor-technique-ability": [immortalCosts.minorTechnique, "法力"],
    "magic-treasure-ability": [immortalCosts.magicTreasure, "法力"],
    "material-control-ability": [immortalCosts.materialControl, "法力"],
    "flying-escape-ability": [immortalCosts.flyingEscape, "法力"],
    "longevity-800-ability": [immortalCosts.longevity800[0], "法力", false],
    "divine-sense-ability": [immortalCosts.divineSense, "法力"],
    "great-cultivator-ability": [immortalCosts.greatCultivator, "法力"],
    "second-nascent-soul-ability": [immortalCosts.secondNascentSoul, "法力"],
    "spirit-world-ascension-ability": [immortalCosts.spiritWorldAscension, "法力"],
    "aura-control-ability": [immortalCosts.auraControl, "法力"],
    "equal-heaven-longevity-ability": [immortalCosts.equalHeavenLongevity, "法力"],
    "five-elements-ability": [immortalCosts.fiveElements, "法力"],
    "abundant-aura-ability": [immortalCosts.abundantAura, "法力"],
    "heavenly-treasure-ability": [immortalCosts.heavenlyTreasure[0], "法力", false],
    "qi-refining-stage": [immortalCosts.qiRefining, "战力"]
  });

  function applyCatalogCosts(root = document, section = "all") {
    Object.entries(catalogCostBindings).forEach(([rowId, [cost, resource, updateLabel = true]]) => {
      if(section!=="all"&&section!==(rowId.endsWith("-upgrade")?"upgrades":
        rowId.endsWith("-ability")?"abilities":"realms"))return;
      const row = root.getElementById(rowId);
      if (!row) return;
      applyCost(row,cost,resource,updateLabel);
    });
  }

  function applyCost(row,cost,resource,updateLabel=true){
    row.dataset.sortCost=String(cost);
    if(!updateLabel)return;
    const label=[...row.querySelectorAll("small")].find(small=>/^消耗\s/.test(small.textContent.trim()));
    if(label)label.textContent=`消耗 ${formatCost(cost)} ${resource}`;
  }

  function mountUpgradeGroup(key,list){
    const definitions=scaleUpgradeGroups[key];
    if(definitions){renderUpgradeCards(list,definitions);return;}
    list.innerHTML=cardCatalog[list.id];
    for(const row of list.children){
      const binding=catalogCostBindings[row.id];
      if(binding)applyCost(row,...binding);
    }
  }

  function mountCardCatalog(root = document, section = 'all') {
    Object.entries(cardCatalog).forEach(([containerId, markup]) => {
      const group = containerId === 'realm-card-list' ? 'realms'
        : containerId.endsWith('-ability-list') ? 'abilities' : 'upgrades';
      if (section !== 'all' && section !== group) return;
      const container = root.getElementById(containerId);
      if (container) container.innerHTML = markup;
    });
    applyCatalogCosts(root,section);
  }

  document.querySelectorAll("#challenge-list > [data-challenge-key]").forEach((card) => {
    const challenge = WIS.Core.Config.challenges[card.dataset.challengeKey];
    card.dataset.catalogSystem = challenge?.catalogSystem || challenge?.system || "普通";
  });
  organizeCatalogGroups(document.getElementById("treasure-list"), "宝物");
  organizeCatalogGroups(document.getElementById("challenge-list"), "挑战");

  WIS.UI.Cards = Object.freeze({ sortByCost, renderAchievementCards, renderUpgradeCards, organizeCatalogGroups, updateCatalogGroupCounts, updateUpgradeGroup, scaleUpgradeGroups, cardCatalog, catalogCostBindings, applyCatalogCosts, mountCardCatalog, mountConfiguredCards, mountUpgradeGroup });
}(window.WIS));
