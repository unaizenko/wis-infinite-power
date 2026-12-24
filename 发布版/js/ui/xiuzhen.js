(function defineXiuzhenUI(WIS) {
  "use strict";
  WIS.UI.Xiuzhen = Object.freeze({ create(context) {
    const X = (context.session?context.session.facade('xiuzhen',WIS.Cultivation.Xiuzhen):WIS.Cultivation.Xiuzhen), R = WIS.Core.Runtime, B = WIS.Core.BigNum;
    const $ = id => document.getElementById(id), rows = [], groups = [];
    let mounted = false, lastRealm = -1;
    const mountedPages = new Set();
    const f = value => context.format(value, 4);
    const upgradeNames = { C1:"体系无限", C5:"体系多元", C6:"体系高阶多元", C8:"无限盒子" };
    const effectLabels = Object.freeze({ body: "J获取", materialSpirit: "仙力获取",
      crystal: "元力获取", worldAura: "元力获取", rules: "仙灵力、仙力获取", divineArt: "战力获取", innerWorld:"N获取", virtualOrigin:"N获取", spiritualGod:"涅力获取", spokenLaw:"J与战力获取", mergeHeaven:"涅力获取", followLaw:"J与战力获取指数", zunYang:"N获取", originBody:"本源进度", kongNieZhang:"仙道宝物进度", kongLingYuan:"自动探寻量与法力", kongXuanSheng:"每种已解锁仙道宝物", kongJieMie:"仙道宝物进度需求", daoWuYa:"五种仙道资源获取指数", daoYuan:"本源每次自然奖励数量", originMultiverse:"高阶多元获取", eternalMultiverse:"涅力获取", tierNie:"涅力获取", tierTranscendence:"J与战力获取指数", huangTian:"涅力获取" });
    function el(tag, text, className) {
      const n = document.createElement(tag); if (text) n.textContent = text; if (className) n.className = className; return n;
    }
    function fold(title, id) {
      const n = el("details", "", "upgrade-group xiuzhen-fold"); n.id = id; n.open = true;
      const summary = el("summary"), label = el("span"); label.append(el("b", title)); summary.append(label);
      n.append(summary); return n;
    }
    function perform(action) {
      if (context.getCatchUpStatus().locked) return;
      return context.performSavedAction(() => action(R.getState()), () => {if(!context.session){R.call("render");render();}},
        () => {if(!context.session)WIS.Meta.Challenges.checkActiveChallengeCompletion();});
    }
    function row(parent, name, description, cost, resource, action, key) {
      const item = el("article", "", "item-row"), content = el("div", "", "item-content");
      content.append(el("h2", name), el("p", description));
      const control = el("div", "", "purchase-control"), price = el("small", `消耗 ${f(cost)} ${X.labels[resource]}`);
      const button = el("button", "强化", "primary-button"); button.type = "button"; button.id = "xiuzhen-" + key;
      context.bindPurchaseClick(button, () => perform(action)); control.append(price, button); item.append(content, control); parent.append(item);
      let preview;
      if (["buy-xianForce", "buy-yuanForce"].includes(key)) {
        preview = el("span", "", "source-gain-preview"); preview.id = key + "-source-preview";
        control.prepend(preview);
      }
      let effectPreview;
      if (key.startsWith("buy-") && effectLabels[key.slice(4)]) {
        effectPreview = el("span", "", "source-gain-preview"); effectPreview.id = key + "-effect-preview";
        control.prepend(effectPreview);
      }
      const title=content.querySelector("h2"), descriptionLine=content.querySelector("p");
      const level=key.startsWith("realm-")?Number(key.slice(6)):0;
      const realm=level?X.realms[level-1]:null;
      const short={7:"开启涅力产出，不扣元力。",11:"获得踏天，按 N 产出 N²。",12:"解锁高阶产出，升至 N³ 后生效。",17:"获得「十」，开启 N^N 产出。"};
      if(short[level])descriptionLine.textContent=short[level];
      const read=()=>{
        const s=R.getState(), acquired=item.classList.contains("purchased");
        const detail=[], resources=[];
        if(!acquired&&resource){
          const stock=resource==="mana"?s.mana:X.amount(s,resource);
          detail.push(["持有"+X.labels[resource],WIS.UI.Reading.amount(stock)],["消耗",f(cost)+" "+X.labels[resource]]);
          resources.push(resource);
          if(realm?.upgrade)detail.push([realm.upgrade+" · "+upgradeNames[realm.upgrade],WIS.Meta.Infinity.has(s,realm.upgrade)?"已获得":"需先购买"]);
          if(level===12){
            const minimum=X.fifthStepMinimum(s);
            detail.push(minimum?["N²（不扣除）",f(X.amount(s,"multiverseCoefficient"))+" / "+minimum]:"已达过第五步，重修免 N² 要求。");
            if(minimum)resources.push("multiverseCoefficient");
          }
          if(realm?.firstOrder){
            const gate=X.firstOrderGate(s,realm);
            detail.push(gate?["已购阶位（不扣除）",WIS.Meta.HighMultiverse.get(s).order+" / "+gate.minimum]:"重修免高阶多元阶位要求。");
          }
        }
        return {title:name,lead:description,rows:[effectPreview?.textContent,acquired&&button.textContent],
          detailTitle:realm?"突破条件":"强化条件",detail,
          sources:preview?[key.slice(4)]:[],assumeUnlocked:!acquired,resources,refresh:true};
      };
      WIS.UI.Reading.link(title,read,"查看"+name+"的效果和条件");
      if(effectPreview)WIS.UI.Reading.link(effectPreview,read);
      return { item, price, button, preview, effectPreview };
    }
    function mountRealms() {
      const oldRealm = $("realm-card-list").closest("details");
      oldRealm.querySelector("b").textContent = "仙道·炼气道";
      const realms = fold("仙道·修真道", "xiuzhen-realms");
      realms.open = false;
      $("immortal-realms-panel").append(realms);
      const note = el("p", "", "big-number-note"); note.id = "xiuzhen-unlock-note"; realms.append(note);
      X.realms.forEach(r => rows.push({ type: "realm", definition: r, ...row(realms, r.name,
        r.level < 4 ? r.level === 2 ? "开放仙力。" : r.level === 3 ? "开放元力体系。" : "完成挑战·化凡后解锁；开放意境、元神。"
          : r.level < 7 ? `取消${["星系", "超星系团", "宇宙结构"][r.level - 4]}软上限。` : r.level === 7 ? "购买无限强化·体系无限后可在碎涅开启天人五衰，完成挑战后可突破。自动获得能力·涅力，按当前元力生成涅力，不持续扣除元力。" : r.level === 11 ? "需要无限强化·体系多元；突破后自动获得踏天，按当前单体宇宙系数N持续产生多元宇宙系数N²，不消耗N。" : r.level === 12 ? "需要无限强化·体系高阶多元。突破后获得高阶多元产出能力，在行动·无限支付无限点数进入 N³ 后开始产出。" : r.upgrade === "C8" ? "需要无限强化·无限盒子。突破后自动获得「十」，开始产出 N^N，并解锁「煌天」。" : "解锁本境界的付费能力。", r.cost, r.resource,
        state => X.get(state).realm === r.level - 1 && X.breakthrough(state), "realm-" + r.level) }));
    }
    function mountAbilities() {
      const abilitiesPanel = $("immortal-abilities-panel"), oldContent = abilitiesPanel.querySelector(".upgrade-groups");
      const filter = el("button", "隐藏已解锁能力", "secondary-button");
      filter.id = "toggle-immortal-ability-filter"; filter.type = "button";
      filter.addEventListener("click", async () => {
        await context.savePreference("hideUnlockedImmortalAbilities", !R.getState().hideUnlockedImmortalAbilities);
        R.call("renderImmediately");
      });
      abilitiesPanel.prepend(filter);
      const oldAbilities = fold("仙道·炼气道能力", "qi-path-abilities");
      abilitiesPanel.insertBefore(oldAbilities, oldContent); oldAbilities.append(oldContent);
      const newAbilities = fold("仙道·修真道能力", "xiuzhen-abilities"); abilitiesPanel.append(newAbilities);
      X.realms.forEach(r => {
        const group = fold(r.name, "xiuzhen-ability-group-" + r.level); groups.push({ group, level: r.level }); newAbilities.append(group);
        X.abilities.filter(a => a.realm === r.level).forEach(a => rows.push({ type: "ability", definition: a,
          ...row(group, a.name, a.description, a.cost, a.resource, state => X.buy(state, a.key), "buy-" + a.key) }));
      });
      const innate=el("p","能力·涅力：突破空涅自动获得。每秒基础涅力为 10000 + (元力 / 1e16)^0.25。本轮突破第五步前，首次修炼涅力获取 ×10，曾达第五步则改为 ×1000。突破第五步后取消该加成。灵神和神融天地可进一步提高产出。","big-number-note");
      innate.id="xiuzhen-innate-nie"; $("xiuzhen-ability-group-7").prepend(innate);
      for (const [level,key,name,description] of [
        [11,"taTian","踏天","根据N产出N²。"],
        [12,"highMultiverse","五","根据涅力获取高阶多元倍数。"],
        [17,"infiniteBoxCoefficient","十","根据当前涅力与 N 持续生成 N^N。"]
      ]) {
        const group=$("xiuzhen-ability-group-"+level);
        const card=row(group,name,description,0,"nieForce",()=>false,"innate-status-"+key);
        card.item.id="xiuzhen-innate-"+key; group.prepend(card.item);
        rows.push({type:"innate",definition:{realm:level,key},...card});
      }
    }
    function mountPage(page) {
      if (mountedPages.has(page)) return false;
      WIS.UI.Cards.mountCardCatalog(document, page);
      if (page === "realms") mountRealms();
      else mountAbilities();
      mountedPages.add(page);
      return true;
    }
    // Challenge and treasure routes must work without opening cultivation.
    function bind() {
      if (mounted) return; mounted = true;
      $("toggle-immortal-realm-filter").addEventListener("click", async () => {
        await context.savePreference("hideUnlockedImmortalRealms", !R.getState().hideUnlockedImmortalRealms);
        R.call("renderImmediately");
      });
      const origin=WIS.UI.Treasures.createCard($("treasure-list").querySelector('[data-catalog-system-group="仙道"] > .item-list'),"仙道","烙印·本源");
      origin.row.id="xiuzhen-origin-treasure";
      origin.count.id="xiuzhen-origin-count";
      origin.effect.id="xiuzhen-origin-effect";
      origin.progress.id="xiuzhen-origin-status";
      for (const [key, description, reward, rule] of [
        ["mortalTransformation", "禁用探寻及已获得的仙道能力、倍率、指数和特殊效果，保留吐纳、其他法力来源及炼气道基础突破，重新抵达炼气道·化神。", "可突破修真道·化神"],
        ["yinVoidYangReal", "使J、战力获取变为^0.85；同时受到福、禄、寿最高档挑战限制，重新抵达第一步·问鼎。", "可突破第二步·窥涅。"],
        ["heavenlyFiveDeclines", "达到碎涅且已购买体系无限后可开启。已解除的 J、战力软上限恢复一半削弱。目标：元力 ≥1e20，J 和战力均 ≥3e68。", "解锁第三步·空涅的突破资格。", "每个已解除的软上限保留原削弱的 50%，仍可被软上限弱化效果降低。未解除的部分按原规则生效。"]
      ]) {
        const card = el("article", "", "item-row"); card.id = "xiuzhen-challenge-" + key;
        card.dataset.challengeKey = key; card.dataset.catalogSystem = "仙道";
        const content = el("div", "", "item-content"), heading = el("h2", WIS.Core.Config.challenges[key].name);
        const goal = key === "mortalTransformation" ? "重新抵达炼气道·化神" :
          key === "yinVoidYangReal" ? "重新抵达第一步·问鼎" : description.split("目标：")[1];
        content.append(heading, el("p", "目标 · " + goal), el("p", "奖励：" + reward, "challenge-prize"));
        const control = el("div", "", "purchase-control"), status = el("span"); status.id = "xiuzhen-challenge-status-" + key;
        WIS.UI.Reading.challenge(heading, ()=>({target:goal,rule:description,notes:[rule],status:status.textContent,reward}));
        const button = el("button", "开启挑战", "primary-button"); button.type = "button"; button.id = "xiuzhen-challenge-button-" + key;
        button.addEventListener("click", () => { if (context.getCatchUpStatus().locked) return;
          if (R.state.activeChallenge === key) context.exitChallenge(key); else context.startChallenge(key); context.completePlayerAction(); renderChallenges(); });
        control.append(status, button); card.append(content, control);
        $("challenge-list").querySelector('[data-catalog-system-group="仙道"] > .item-list').append(card);
      }
      renderChallenges();
    }
    function renderChallenges(isolate=(key,node,draw)=>draw()) {
      if (!mounted) return;
      const s = R.getState();
      for (const key of ["mortalTransformation", "yinVoidYangReal", "heavenlyFiveDeclines"]) {
        const running = s.activeChallenge === key, count = s.challengeCompletions[key] || 0;
        isolate(key,$("xiuzhen-challenge-" + key),()=>{
        $("xiuzhen-challenge-" + key).hidden = !WIS.Meta.Challenges.challengeVisible(key);
        context.setTextIfChanged($("xiuzhen-challenge-status-" + key), running ? "挑战进行中" : `完成：${count}/1`);
        const button = $("xiuzhen-challenge-button-" + key);
        context.setTextIfChanged(button, running ? WIS.Meta.Challenges.exitLabel(s, key) : count ? "重复挑战\n无额外奖励" : "开启挑战");
        button.disabled = context.getCatchUpStatus().locked || (!running && !WIS.Meta.Challenges.challengeStartable(key));
        });
      }
      WIS.UI.Cards.updateCatalogGroupCounts($("challenge-list"), "挑战");
    }
    function render({ page = null, writePreview = null } = {}) {
      if (!mounted) return;
      if (!page) page = $("immortal-abilities-panel").classList.contains("active") ? "abilities" : "realms";
      if (!mountedPages.has(page)) return;
      const s = R.getState(), n = X.get(s), unlocked = X.unlocked(s), locked = context.getCatchUpStatus().locked;
      if (page !== "realms") {
        const hiding = s.hideUnlockedImmortalAbilities;
        $("immortal-abilities-panel").classList.toggle("hide-unlocked-abilities", hiding);
        $("toggle-immortal-ability-filter").textContent = hiding ? "显示全部能力" : "隐藏已解锁能力";
        $("toggle-immortal-ability-filter").setAttribute("aria-pressed", String(hiding));
      }
      if (page !== "realms") $("xiuzhen-abilities").hidden = !X.available(s) || n.realm < 1;
      if (page !== "abilities") {
      const hiding = s.hideUnlockedImmortalRealms === true;
      const filter = $("toggle-immortal-realm-filter");
      context.setTextIfChanged(filter, hiding ? "显示全部境界" : "隐藏已解锁境界");
      if (filter.getAttribute("aria-pressed") !== String(hiding)) filter.setAttribute("aria-pressed", String(hiding));
      const hideXiuzhen = !X.available(s) || (hiding && n.realm >= X.realms.length);
      context.setHiddenIfChanged($("xiuzhen-realms"), hideXiuzhen);
      context.setHiddenIfChanged($("immortal-realms-empty"), !(hiding && $("qi-path-realms").hidden && hideXiuzhen));
      $("xiuzhen-unlock-note").hidden = !unlocked;
      $("xiuzhen-unlock-note").textContent = X.sealed(s)
        ? (X.qiPathSealed(s) ? "化凡挑战期间仙道能力封印；结束后按当前已获得状态恢复。"
          : "炼气十万年期间修真道封印，历史境界不解除软上限；无限炼气可继续推进。退出后恢复原有修真道资格。")
        : `当前：${n.realm ? X.realms[n.realm - 1].name : "等待突破第一步·化神"}。炼气道继续生效。`;
      }
      rows.forEach(r => {
        if (page === "realms" && r.type !== "realm" || page === "abilities" && r.type === "realm") return;
        const d = r.definition, innate = r.type === "innate", done = r.type === "realm" ? n.realm >= d.level : innate ? n.realm >= d.realm : !!n.abilities[d.key];
        const available = r.type === "realm" ? n.realm === d.level - 1 && X.canBreakthrough(s) : !innate && X.canBuy(s, d.key);
        context.setHiddenIfChanged(r.item,r.type === "realm" ? d.level > n.realm + 1 || (s.hideUnlockedImmortalRealms && done) : d.realm > n.realm);
        r.item.classList.toggle("purchased", done);
        context.setHiddenIfChanged(r.price,innate || done);
        r.item.classList.toggle("xiuzhen-locked", !unlocked || (r.type === "ability" && n.realm < d.realm));
        let label = "突破";
        if (r.type === "realm" && !r.item.hidden && !done) {
          if (d.level === 4 && !s.challengeCompletions.yinVoidYangReal) label = "需要完成阴虚阳实";
          else if (d.upgrade && !WIS.Meta.Infinity.has(s, d.upgrade)) label = "需要" + upgradeNames[d.upgrade];
          else if (d.level === 7 && !s.challengeCompletions.heavenlyFiveDeclines) label = "需要完成天人五衰";
          let note;
          if (d.level === 12) {
            const minimum = X.fifthStepMinimum(s);
            note = minimum ? "首次需多元宇宙系数 N² ≥ " + minimum + "（不消耗）" : "已达过第五步，重修免 N² 要求";
            if (label === "突破" && !X.meetsFifthStepMinimum(s)) label = "需要 N² ≥ " + minimum;
          } else if (d.firstOrder) {
            const gate = X.firstOrderGate(s, d);
            if (gate) {
              const symbol = "N" + String(gate.minimum).replace(/[0-9]/g, digit => "⁰¹²³⁴⁵⁶⁷⁸⁹"[digit]);
              note = "首次需高阶多元达到 " + symbol + (gate.met ? "（已满足）" : "（行动·无限升阶）");
              if (!gate.met && label === "突破") label = "需要 " + symbol;
            } else note = "重修免高阶多元阶位要求";
          }
          context.setTextIfChanged(r.price,"消耗 " + f(d.cost) + " " + X.labels[d.resource] + (note?"\n"+note:""));
        }
        context.setTextIfChanged(r.button,innate ? "自动解锁" : done ? r.type === "ability" ? "已强化" : "已突破"
          : r.type === "realm" ? label : "强化");
        const disabled=innate || locked || done || !available;
        if(r.button.disabled!==disabled)r.button.disabled=disabled;
        if (r.effectPreview) {
          const text = d.key === "kongXuanSheng" ? `当前：每种已解锁的其他仙道宝物 +${f(WIS.Simulation.Compensation.previewProduction(s,'sheng',X.shengIncome(s).rate))}／秒`
            : d.key === "kongJieMie" ? `当前：仙道宝物进度需求 ^${X.has(s,d.key) ? "0.5" : "1"}`
            : `当前：${effectLabels[d.key]} ${["followLaw","daoWuYa","tierTranscendence","huangTian"].includes(d.key) ? "^" : "×"}${f(X.abilityMultiplier(s, d.key))}`;
          if (r.effectPreview.textContent !== text) r.effectPreview.textContent = text;
        }
        if (r.preview) {
          if (writePreview) writePreview(r.preview.id, d.key, !done);
          else WIS.UI.SourcePreview.write(r.preview, d.key, context.format, s, { assumeUnlocked: !done });
        }
      });
      if (page !== "realms") {
      if (n.realm !== lastRealm) {
        groups.forEach(({ group, level }) => { group.open = level === Math.max(1, n.realm); }); lastRealm = n.realm;
      }
      groups.forEach(({ group, level }) => {
        group.hidden = n.realm < level;
        group.classList.toggle("xiuzhen-locked", !unlocked || n.realm < level);
      });
      if (X.qiPathSealed(s)) $("qi-path-abilities").querySelectorAll("button:not([data-ui-link])").forEach(b => { b.disabled = true; });
      }
    }
    function drawOriginText() {
      const s=R.getState();
      context.setTextIfChanged($("xiuzhen-origin-count"),`×${f(WIS.Meta.Treasures.count(s,"originImprint"))}`);
      context.setTextIfChanged($("xiuzhen-origin-effect"),`N获取 ×${f(X.abilityMultiplier(s,"virtualOrigin"))}`);
    }
    function renderTreasures(renderProgress) {
      if (!mounted) return;
      const s=R.getState(), count=WIS.Meta.Treasures.count(s,"originImprint");
      if (WIS.UI.Treasures.showCard($("xiuzhen-origin-treasure"), !X.has(s,"virtualOrigin") && !B.gt(count,0))) {
        renderProgress($("xiuzhen-origin-status"),"originImprint",drawOriginText);
      }
    }
    function release() {
      if (mountedPages.has("realms")) {
        $("realm-card-list").textContent = "";
        $("xiuzhen-realms").remove();
      }
      if (mountedPages.has("abilities")) {
        // Restore the static list containers before discarding their wrappers.
        const qi = $("qi-path-abilities");
        qi.replaceWith(qi.querySelector(".upgrade-groups"));
        $("toggle-immortal-ability-filter").remove();
        $("xiuzhen-abilities").remove();
        $("advanced-realm-ability-groups").textContent = "";
        $("immortal-abilities-panel").querySelectorAll('[id$="-ability-list"]').forEach(list => { list.textContent = ""; });
      }
      mountedPages.clear();
      rows.length = groups.length = 0;
      lastRealm = -1;
    }
    return { bind, mountPage, release, render, renderChallenges, renderTreasures };
  } });
}(window.WIS));
