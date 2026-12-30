(function defineReading(WIS) {
  "use strict";
  // UI-only descriptions. Functions read a card on demand, never on every tick.
  const views = new WeakMap(), rateFields = new WeakMap();
  const $ = id => document.getElementById(id);
  const B = WIS.Core.BigNum, F = WIS.UI.Format;
  const state = () => WIS.Core.Runtime.getState();
  let ui, panel, content, heading, origin, current, trail = [], previous;
  let request = null, screen = null, backToPage;

  function el(parent, tag, value, css) {
    const node = document.createElement(tag);
    if (css) node.className = css;
    if (value != null) node.textContent = value;
    parent.append(node);
    return node;
  }
  function button(parent, label, fn, css = "reading-link") {
    const node = el(parent, "button", label, css);
    node.type = "button";
    node.dataset.uiLink = "";
    node.addEventListener("click", event => {
      event.preventDefault();
      event.stopPropagation();
      fn(node);
    });
    return node;
  }
  function link(node, read, description) {
    if (!node) return;
    if (!views.has(node)) {
      node.dataset.reading = "";
      node.dataset.uiLink = "";
      if (node.tagName !== "BUTTON") {
        node.setAttribute("role", "button");
        node.tabIndex = 0;
      }
      node.setAttribute("aria-haspopup", "dialog");
      if (description) node.setAttribute("aria-description", description);
    }
    views.set(node, read);
    return node;
  }
  // A real button inside the summary reads the rule. The rest of the
  // native summary stays in charge of expanding and collapsing the list.
  function groupTitle(summary, label, read) {
    const heading = document.createElement("button");
    heading.type = "button";
    heading.className = "reading-link group-rule";
    heading.textContent = label;
    summary.setAttribute("aria-label", "展开或收起" + label);
    summary.classList.add("has-group-rule");
    summary.prepend(heading);
    return link(heading,read,"查看"+label+"说明");
  }
  function challenge(heading, read) {
    link(heading,()=>{
      const {target,rule,reward,status,links,notes=[]}=read();
      return {title:heading.textContent+" · 挑战规则",lead:target,refresh:true,links,
        rows:[status,rule,...notes],detailTitle:"挑战奖励",detail:reward?[reward]:[]};
    },"查看挑战目标、限制与奖励");
  }
  function unlink(node) {
    if (!node || !views.delete(node)) return;
    if(node.hasAttribute("data-source-link"))node.removeAttribute("aria-busy");
    for (const name of ["data-reading","data-ui-link","aria-haspopup","aria-description"]) node.removeAttribute(name);
    if (node.tagName !== "BUTTON") {
      node.removeAttribute("role");
      node.removeAttribute("tabindex");
    }
  }
  function amount(n) {
    return n == null ? "暂未确认" : F.readout(n);
  }
  // Do not turn an active bonus or penalty into ×1 or ^1.
  function factor(n) {
    const text=amount(n);
    if(text!=="1" || B.eq(n,1))return text;
    const precise=F.number(n,6);
    if(precise!=="1")return precise;
    const change=B.sub(n,1);
    return "(1 "+(B.lt(change,0)?"−":"+")+" "+F.scientificMultiplier(B.abs(change))+")";
  }
  // Choose the relation for the printed operands only. The result is always
  // supplied by the quote. Keep exact sums such as 1 + 0.6 = 1.6.
  function formula(parts, show=amount) {
    const equation=parts.some(p=>typeof p==="string"&&p.includes(" = "));
    let rounded=false;
    const text=parts.map((p,i)=>{
      if(typeof p==="string")return p;
      const multiplier=typeof parts[i-1]==="string"&&/[×^÷]\s*$/.test(parts[i-1]) ||
        typeof parts[i+1]==="string"&&/^\s*\^/.test(parts[i+1]);
      const label=multiplier?factor(p):show(p);
      if(equation&&!rounded){
        const n=B.BN(p);
        // Ignore ordinary binary tails (e.g. 6 × 0.1). Never re-use the
        // displayed number in resource accounting or a purchase decision.
        const printed=Number(label.replace(/k$/,"e3").replace(/M$/,"e6"));
        rounded=n.layer!==0||Number(n.toNumber().toPrecision(15))!==printed;
      }
      return label;
    }).join("");
    return rounded?text.replace(" = "," ≈ "):text;
  }
  function lines(parent, items) {
    if (!items) return;
    for (const row of items) {
      if (!row) continue;
      if (typeof row === "string") el(parent, "p", row, "reading-note");
      else if (row[1] != null && row[1] !== "") {
        const line = el(parent, "div", null, "reading-row");
        el(line, "span", row[0]);
        el(line, "strong", row[1]);
      }
    }
  }
  function section(parent, label) {
    const box = el(parent, "section", null, "reading-section");
    el(box, parent === content ? "h3" : "h4", label);
    return box;
  }
  function stop() {
    const old = request;
    request = null;
    old?.cancel();
  }
  function identity() {
    const s = state(),mx=s.cultivation.systems.mystic;
    return [ui.owner(),s.meta.infinity.rebirthCount,s.activeChallenge,s.cultivation.active,
      mx?.birth,mx?.reading,mx?.trial,
      String(s.cultivation.additional),s.cultivation.systems.science?.trial?.id,!!s.cultivation.systems.science?.replay,
      !!s.cultivation.systems.adventurer?.heartRun,s.meta.infinity.daluoPath,s.meta.infinity.ringChallengeActive];
  }
  function valid(mark) {
    return mark && identity().every((v,i) => v === mark[i]);
  }
  function sync() {
    if (!ui) return;
    if (panel.open && !valid(screen)) close();
    if (previous && !valid(previous.mark)) clearReturn();
  }
  function close() {
    stop();
    trail = [];
    const fromResource=origin?.classList?.contains("resource-row");
    screen = current = origin = null;
    WIS.UI.Dialog.close(panel);
    // A rotation can collapse the very row that opened the dialog.
    if(fromResource&&!document.hidden&&(document.activeElement===document.body||panel.contains(document.activeElement)))
      $("toggle-resource-panel")?.focus({preventScroll:true});
    content.textContent = "";
  }
  function explainNotation(){
    if(!content.querySelector(".reading-notation")&&/e-e/.test(content.textContent))
      el(content,"p","e-e 表示极小的量级。只有开头的负号表示减少。","reading-note reading-notation");
  }
  function update() {
    if (!current || !valid(screen)) return close();
    stop();
    const spec = typeof current === "function" ? current() : current;
    if (!spec) return close();
    heading.textContent = spec.title;
    content.textContent = "";
    $("reading-back").hidden = !trail.length;
    $("reading-refresh").hidden = !spec.refresh;
    if (spec.lead) {
      const lead=el(content,"strong",spec.lead,"reading-lead");
      // Keep short rate units together when a long subtraction wraps.
      const unit=spec.receipt&&spec.lead.match(/ (\S{1,12}\/秒)$/)?.[1];
      if(unit){
        lead.textContent=spec.lead.slice(0,-unit.length);
        lead.classList.add("reading-rate");
        el(lead,"span",unit,"reading-unit");
      }
    }
    lines(content, spec.rows);
    for (const [title,rows] of spec.sections || []) {
      if (rows?.length) lines(section(content,title),rows);
    }
    if (spec.detail?.length) lines(section(content, spec.detailTitle || "计算过程"), spec.detail);
    if (spec.sources?.length) {
      const box = section(content, spec.sourceTitle || "产出计算");
      preview(spec.sources,el(box, "div"),spec.assumeUnlocked,spec.combined,spec.sourceCard);
    }
    if(spec.afterSources?.length)lines(section(content,"用途与条件"),spec.afterSources);
    for (const step of spec.links || []) {
      if (step) button(content,step[0],() => {
        if (step[1]?.page) return jump(step[1],origin);
        trail.push([current,content.scrollTop]);
        current = step[1];
        update();
        $("reading-back").focus({preventScroll:true});
      });
    }
    for (const key of spec.resources || []) {
      const value = $(key);
      const target = value?.closest(".resource-row");
      if (!target || target.closest(".resource-row")?.hidden || !views.has(target)) continue;
      const name=resourceTitle(target);
      button(content, /[A-Za-z]/.test(name)?"查看 "+name+" 收支":"查看"+name+"收支", () => {
        trail.push([current,content.scrollTop]);
        current = views.get(target);
        update();
        $("reading-back").focus({preventScroll:true});
      });
    }
    explainNotation();
    content.scrollTop = 0;
  }
  function goBack() {
    if (!trail.length) return close();
    const [last,top] = trail.pop();
    current = last;
    update();
    content.scrollTop = top;
    $("reading-close").focus({preventScroll:true});
  }
  function open(read, from) {
    if (!ui || !read || !WIS.Core.Runtime.canPresentState()) return;
    origin = from;
    current = read;
    trail = [];
    screen = identity();
    update();
    if (!current) return;
    WIS.UI.Dialog.open(panel, origin);
    $("reading-close").focus({preventScroll:true});
  }
  function clearReturn() {
    if (previous) {
      const entry=previous;
      previous=null;
      entry.target?.classList.remove("reading-highlight");
      for(const fold of entry.opened||[])fold.open=false;
      entry.undo?.();
    }
    if(backToPage&&!backToPage.hidden){
      backToPage.hidden=true;
      panel.before(backToPage);
    }
  }
  function focusTarget(target) {
    target.focus({preventScroll:true});
    target.scrollIntoView({block:"center"});
  }
  function jump(route, from) {
    if (!ui) return;
    if (panel.open) close();
    const item = document.querySelector('.nav-item[data-page="'+route.page+'"]');
    if (!item || item.hidden || item.disabled || route.locked?.()) {
      open({title:route.label || "尚未开放",rows:[route.why || "达到开放条件后，可前往此处查看。"]},from);
      return;
    }
    // Repeated hints should not turn the destination into its own return address.
    const repeat=previous&&previous.from===from&&previous.selector===route.selector&&valid(previous.mark)
      ? previous : null;
    if(repeat){
      const target=repeat.target;
      if(!target)return; // First jump is still waiting for its animation frame.
      if(!target.closest("[hidden]")&&target.getClientRects().length){
        focusTarget(target);
        return;
      }
    }
    clearReturn();
    const entry = {from,selector:route.selector,mark:identity(),here:repeat?.here||ui.location(),scroll:repeat?.scroll??window.scrollY};
    previous = entry;
    ui.visit(route);
    const undo = route.reveal?.();
    entry.undo = typeof undo === "function" ? undo : null;
    const back = backToPage;
    back.textContent = "← 返回" + entry.here.label;
    requestAnimationFrame(() => {
      if (entry !== previous) return;
      if(!valid(entry.mark)){clearReturn();return;}
      let target = document.querySelector(route.selector);
      if(route.expand){
        // A disabled purchase cannot receive keyboard focus. Highlight its card instead.
        if(target?.closest("[hidden]") || !target)target=route.fallback && document.querySelector(route.fallback);
        if(!route.focusControl||target?.disabled)
          target=target?.closest("article") || target?.closest(".mys-tools") || target;
        entry.opened=[];
        for(let el=target;el;el=el.parentElement){
          if(el.tagName==="DETAILS"&&!el.open){el.open=true;entry.opened.push(el);}
        }
      }
      if (!target || target.closest("[hidden]") || (route.expand&&!target.getClientRects().length)) {
        restore();
        ui.notice(route.why || "当前无法查看这项内容");
        return;
      }
      entry.target = target;
      const holder=target.matches("[data-device]") ? target.querySelector(".sci-tools") :
        target.querySelector(".item-content") || target.closest("article")?.querySelector(".item-content");
      if(holder)holder.prepend(back);
      else target.before(back);
      back.hidden=false;
      target.classList.add("reading-highlight");
      if (!target.hasAttribute("tabindex") && !target.matches("button,input,select,a")) target.tabIndex = -1;
      focusTarget(target);
    });
  }
  function restore() {
    const entry = previous;
    clearReturn();
    if (!entry || !valid(entry.mark)) return;
    ui.visit(entry.here);
    requestAnimationFrame(() => {
      if (entry.from?.isConnected) entry.from.focus({preventScroll:true});
      window.scrollTo(0,entry.scroll);
    });
  }
  // Each worker query owns a frozen copy. Receipts and independent source
  // previews have different meanings, especially after shared soft caps.
  function inputs(parent, row, inline=false) {
    for(const step of row.inputs||[]){
      const expr=formula(step.parts);
      lines(parent,[[inline?row.name:step.label,expr]]);
    }
  }
  function factors(parent,steps) {
    for(const step of steps) {
      if(step.op==="note"){lines(parent,[step.label]);continue;}
      if(B.eq(step.value,1)&&!step.bonus&&!step.groups?.length)continue;
      const value=factor(step.value);
      const op=step.op==="power"?"^"+value:step.op==="divide"?"÷"+value:
        ["softcap","shiftedPower"].includes(step.op)?"(1 + x)^"+value+" − 1":"×"+value;
      const only=step.groups?.length===1&&!step.bonus&&B.eq(step.groups[0].value,step.value);
      if(only){
        lines(parent,[[step.label+" · "+step.groups[0].name,op]]);
        continue;
      }
      lines(parent,[[step.label,op]]);
      if(step.groups?.length||step.bonus) {
        const group=el(parent,"div",null,"reading-factors");
        for(const g of step.groups||[])if(!B.eq(g.value,1))lines(group,[[g.name,(step.op==="power"?"^":"×")+factor(g.value)]]);
        if(step.bonus)lines(group,[["指数乘积后加成","+"+amount(step.bonus)]]);
      }
    }
  }
  function renderCombined(slot,rows,shown,headline) {
    const total=headline.combinedRate;
    const unit=" "+labels[headline.resource]+"/秒";
    const sources=section(slot,"基础值");
    const values=[];
    for(const r of shown){
      const input=r.contribution??r.raw;
      values.push(input);
      if(r.id==="achievement"&&r.inputs?.length)inputs(sources,r,true);
      else if(!r.inputs?.length && B.eq(r.raw,input))lines(sources,[[r.name,amount(input)+unit]]);
      else{
        lines(sources,[[r.name,amount(input)+unit]]);
        const base=el(sources,"div",null,"reading-factors");
        inputs(base,r);
        if(!B.eq(input,r.raw)){
          lines(base,[["限制前",amount(r.raw)]]);
          factors(base,(r.process||[]).filter(it=>it.label==="来源挑战限制"));
        }
      }
    }
    // An addition here is an explanation of projected quantities only.
    // The final row always uses the complete joint quote from the worker.
    const sum=values.length?B.sum(values):B.ZERO;
    const parts=values.flatMap((v,i)=>i?[" + ",v]:[v]);
    const addition=values.length>1&&values.length<=6?formula([...parts," = ",sum]):"";
    const expr=addition&&addition.length<=65?addition:amount(sum);
    const process=(headline.process||[]).filter(p=>p.label!=="来源挑战限制"&&(p.op==="note"||!B.eq(p.value,1)||p.bonus||p.groups?.length));
    const plain=!process.length&&B.eq(total.cultivation,1)&&B.eq(total.final,sum)&&B.eq(total.region,total.capped);
    if(plain){
      lines(sources,[["最终获取",expr+unit]]);
      return;
    }
    lines(sources,[["来源小计",expr+unit]]);
    const region=section(slot,"合并计算");
    const after=p=>p.op==="softcap"||/古戈尔|仙三斩道|终末|高贵的心灵|在线补偿/.test(p.label);
    factors(region,process.filter(p=>!after(p)));
    if(!B.eq(sum,total.region))lines(region,[["区域计算后",amount(total.region)+unit]]);
    const cap=process.filter(p=>p.op==="softcap");
    if(total.split)lines(region,["炼气挑战中，法力来源和普通来源分别计算软上限。"]);
    factors(region,cap);
    if(!B.eq(total.region,total.capped))lines(region,[["软上限后",amount(total.capped)+unit]]);
    factors(region,process.filter(p=>after(p)&&p.op!=="softcap"&&!/终末|高贵的心灵|在线补偿/.test(p.label)));
    if(!B.eq(total.cultivation,1))lines(region,[["兼修收益指数","^"+factor(total.cultivation)]]);
    factors(region,process.filter(p=>/终末|高贵的心灵|在线补偿/.test(p.label)));
    lines(region,[["最终获取",amount(total.final)+unit]]);
  }
  // Cards retain the confirmed result. Open one fresh, independent quote
  // on demand so that its operands and next threshold have the same owner.
  function sourceLink(node, records, result, assumeUnlocked) {
    const ids=records.map(r=>r.id);
    const name=ids.length===1?records[0].name:
      ids.includes("martialQiJ")?"武道":ids.includes("fiveSpiritStoneJ")?"五灵石":"来源合计";
    const resources=[...new Set(records.map(r=>r.resource==="immortalPower"?"immortal-power":r.resource))];
    if(ids[0]==="training"||ids[0]==="breathing")resources.push("joules");
    let value=node.querySelector(".source-value");
    if (node.getAttribute("aria-busy")==="true") {
      const caption=node.querySelector(".source-caption");
      if(caption)caption.textContent="最终获取：";
      node.removeAttribute("aria-busy");
    }
    if(!value){
      node.textContent="";
      el(node,"span","最终获取：","source-caption");
      value=el(node,"span",null,"source-value");
    }
    if(value.textContent!==result){
      // Keep the three rates intact when a large value pushes the next one to a new line.
      if(node.id==="martial-final-sources"){
        value.textContent="";
        for(const part of result.match(/[^；。]+[；。]?/g)||[]){
          const rate=el(value,"span",part.replace(/[；。]$/,""));
          if(/[；。]$/.test(part))el(rate,"span",part.slice(-1),"source-stop");
        }
      }else value.textContent=result;
    }
    link(node,()=>({title:name+" · 收益",sourceTitle:"计算过程",sources:ids,
      rows:ids[0]==="training"?[$("training-availability").title]:[],
      sourceCard:true,assumeUnlocked,resources,refresh:true}),"查看"+name+"的计算过程");
  }
  function nextStep(parent, row, quote, snapshot) {
    if(row.id==="training"&&quote.nextPowerJ!=null)
      lines(parent,[["下一点基础战力需要",amount(quote.nextPowerJ)+" J"]]);
    if(row.id==="breathing"){
      const next=WIS.UI.ActionView.nextManaRequirement(quote.value?.nextManaJ,snapshot.joules);
      lines(parent,[next.amount!=null?["下一档基础法力需要",amount(next.amount)+" J"]:"暂时无法计算下一档需求。"]);
    }
  }
  const systemSources=new Set(["martialQiJ","martialBodyPower","martialQiPower","scienceJ","sciencePower"]);
  function preview(ids, slot, assumeUnlocked=false, combined="", sourceCard=false) {
    stop();
    const note = el(slot,"p","正在计算…","reading-note");
    let work, unsubscribe, timer, snapshot;
    try { snapshot=WIS.Core.State.cloneForSimulation(state()); }
    catch { note.textContent="当前无法读取分项，可稍后刷新。"; return; }
    const job = {cancel(){ clearTimeout(timer); unsubscribe?.(); work?.cancel(); }};
    request = job;
    const alive = () => job === request && panel.open && slot.isConnected && valid(screen);
    const run = () => {
      if (!alive()) return job.cancel();
      try {
        if (!work) {
          const breathing=sourceCard&&ids.length===1&&ids[0]==="breathing";
          const kind=breathing?"breathing-preview":"source-preview";
          const args=breathing?{includeProcess:true,includeInputs:true}:
            {ids,options:{includeProcess:true,assumeUnlocked,includeInputs:true,combined}};
          const local=()=>WIS.Simulation.PureMathWork.create(kind,snapshot,args,{isCurrent:alive});
          work=WIS.Simulation.MathWorker?.createWork(kind,snapshot,args,{local,isCurrent:alive}) || local();
          unsubscribe = work.onReady?.(() => {timer = setTimeout(run,0);});
        }
        const step = work.advance({deadline:performance.now()+3,maximumOperations:256,minimumOperations:32});
        if (!step.done) {
          if (!work.waiting?.()) timer = setTimeout(run,8);
          return;
        }
        const quote=work.result(), rows=quote.records;
        if (!alive()) return job.cancel();
        const shown = rows.filter(r => sourceCard || rows.length===1 || B.gt(r.raw,0) || B.gt(r.final,0));
        const joint=combined&&rows.find(it=>it.combinedRate);
        if(joint){
          note.remove();
          renderCombined(slot,rows,shown,joint);
          explainNotation();
          stop();
          return;
        }
        note.textContent = !shown.length ? "这些来源当前没有产出。" :
          assumeUnlocked ? "按解锁后的状态单独试算。" : shown.length>1 ? "各来源按当前状态独立试算。共享软上限时，合计请以上方实际结算为准。" : "按当前状态单独试算。";
        const shared=shown.length===1&&/Coefficient$/.test(shown[0].resource);
        if((sourceCard||shared)&&shown.length===1){
          if(shown[0].projectedUnlock)note.textContent="按解锁后的状态试算。";
          else note.remove();
        }
        for (const row of shown) {
          const label = row.label || labels[row.resource] || "";
          const line=(sourceCard||shared)&&shown.length===1?slot:section(slot,row.name);
          const show=systemSources.has(row.id)?F.systemValue:amount;
          const unit = " "+label+"/"+row.unit;
          inputs(line,row);
          const explainedZero=row.inputs?.length&&B.eq(row.raw,0)&&B.eq(row.final,0);
          lines(line,[!explainedZero&&(!shared||row.subtotal)&&[shared?"来源小计":sourceCard?"原始获取":"基础值",show(row.raw)+unit],
            !row.inputs?.length&&row.effectiveLevel!=null && ["有效等级",row.effectiveLevel]]);
          factors(line,[...(row.process||[]),...(row.extraProcess||[])]);
          for(const ex of row.extra||[])lines(line,[[ex.rawLabel,amount(ex.raw)+"/"+ex.unit],[ex.label,amount(ex.final)+"/"+ex.unit]]);
          lines(line,[["最终获取",show(row.final)+unit]]);
          if(sourceCard)nextStep(line,row,quote,snapshot);
        }
        explainNotation();
        stop();
      } catch (error) {
        slot.textContent = "";
        el(slot,"p","暂时无法核实分项，可稍后刷新。","reading-note");
        WIS.Core.Save.diagnose?.("reading-preview",error);
        stop();
      }
    };
    timer = setTimeout(run,0);
  }
  const labels = {joules:"J",power:"战力",mana:"法力",immortalPower:"仙灵力",
    xianForce:"仙力",yuanForce:"元力",nieForce:"涅力",universeCoefficient:"N",multiverseCoefficient:"N²",
    token:"Token",construction:"树构造点",graham:"超分形",infiniteBoxCoefficient:"N^N",
    martialQi:"气",martialBody:"体",martialHeart:"心",martialSoul:"神魂"};
  const notes = {
    mana:"周天、炼化虚空与自动探寻属于自动产出。手动吐纳和探寻按次结算。",
    immortalPower:"由法力持续产生，不消耗法力。仙窍和境界会影响产量。",
    "adventurer-growth":"转生或阶段结算后可使用成长值。习得自我进化后自动结算。学习技能和就职会消耗可用余额。",
    "adventurer-level":"升级需求随职业和兼职变化。经验来自当前讨伐目标。",
    "adventurer-fruit":"在特殊页种树后，讨伐低级怪物损失的基础经验转为养分。成熟收获金苹果，满级时自动消耗并突破上限。",
    "adventurer-divinity":"当前神力可用于学习，累计获得不会因消费减少。"
  };
  function sources(key,s) {
    if (key==="joules" || key==="power") {
      const j=key==="joules";
      const ids=j ? ["baseJ","fitness","achievement","killingIntent","elementalization","fiveSpiritStoneJ"]
        : ["focus","rock","ghostBrain","ultimateIntent","fiveSpiritStonePower"];
      const a=WIS.Cultivation;
      if (WIS.Core.Registries.isCultivationActive(s,"immortal")) ids.push(...(j ? ["manaJ","spiritDomain"] : ["magicTreasure","brahmaDemonArt","daoPower","qiManaPower"]));
      if (a.Martial.active(s)) ids.push(...(j?["martialQiJ"]:["martialBodyPower","martialQiPower"]));
      if (a.Science.active(s)) ids.push(j?"scienceJ":"sciencePower");
      if (a.Adventurer.active(s)) ids.push("adventurer"+key);
      if (a.Mystic?.enabled(s)) ids.push("mystic"+key);
      return ids;
    }
    if (key==="mana") return ["circulation","refineTheVoid","automaticExploration"];
    if (["immortalPower","xianForce","yuanForce","nieForce"].includes(key)||/Coefficient$/.test(key)) return [key];
    return [];
  }
  function resourceTitle(group) {
    return group.closest(".resource-row")?.firstElementChild?.textContent.trim() || "资源";
  }
  function balance(id) {
    const key=id==='high-multiverse'?'highMultiverseCoefficient':id;
    const node=$(key);
    const group=node?.closest(".resource-value");
    return group?resource(group):null;
  }
  function coefficientReading(s,key){
    const H=WIS.Meta.HighMultiverse,U=WIS.Meta.UniverseCoefficients;
    const high=key===H.key,box=key==="infiniteBoxCoefficient";
    const symbol=high?H.symbol(H.get(s).order):labels[key];
    const row=high?H.get(s):WIS.Cultivation.Xiuzhen.resourceRecord(s,key);
    const show=v=>amount(WIS.Core.Amount?.isAmount(v)?WIS.Core.Amount.project(v):v);
    const rows=[["持有",show(U.amount(s,key))+" "+symbol],
      [high?"本阶累计":"本轮累计",show(row.total)],["库存峰值",show(row.peak)]];
    const detail=[];
    if(high||key==="multiverseCoefficient"&&!H.unlocked(s)){
      const v=H.preview(s);
      detail.push(["升至 "+v.toSymbol,v.allowed?"条件已满足":
        !v.prerequisite?"需 C6 体系高阶多元":!v.eligible?"需体系升阶资格":!v.enoughCoefficient?"系数不足":"无限点数不足"],
        ["所需系数",v.fromSymbol+" ≥ "+show(v.threshold)],["升阶费用",show(v.cost)+" 无限点数"],
        v.eligible&&["升阶后系数",show(v.nextAmount)+" "+v.toSymbol],
        "升阶保留 N 和 N²，费用从无限点数中扣除。");
    }else if(box){
      const exp=WIS.Meta.Achievements.infiniteBoxExponent(s);
      detail.push(["无限盒子指数","^"+factor(exp)],"提升单体、多元和高阶多元获取。该指数不作用于无限盒子自身。");
    }else if(key==="universeCoefficient"){
      detail.push("达到第四步·踏天后，仙道按持有的 N 生成 N²，不消耗 N。");
    }else detail.push("N² 可用于学习修真能力。升至高阶多元后仍保留这笔库存。");
    return {rows,detail,symbol};
  }
  function martialReading(s,key){
    const M=WIS.Cultivation.Martial;
    const value=k=>WIS.Core.Amount?.enabled()?WIS.Core.Amount.project(M.quantity(s,k)):M.amount(s,k);
    const stock=F.systemValue(value(key)),rows=[],detail=[],exchange=[];
    const basic=key==="qi"||key==="body",blocked=key==="soul"&&M.soulBlocked(s);
    const free=M.freeConversion(s,key),on=M.get(s).automation[key]!==false;
    const gate=basic?"需达到"+WIS.Core.Config.scales[3].name:key==="heart"?"需完成盗天机":"需达成内三合";
    rows.push(["自动兑换",blocked?"无龙心法中暂停":!M.automaticUnlocked(s,key)?gate:on?"已开启":"已关闭"]);
    if(B.gte(value(key),1e6))rows.push("武道库存达到 100 万后，新增收益按整点处理。");
    if(blocked)return {stock,rows,sections:[["获取限制",["无龙心法挑战期间无法获得神魂，被动产出与兑换均暂停。"]]]};
    if(basic){
      const qi=key==="qi",input=ui.balance(qi?"joules":"power"),divisor=qi?10000:1000;
      exchange.push(["持有"+(qi?" J":"战力"),amount(input)],["基础投入",formula([input," ÷ ",divisor," = ",B.div(input,divisor)])]);
      if(qi&&M.level(s,"changSheng")){
        const n=M.innerCount(s);
        detail.push(["长生诀",n+" 种内功 · "+n+"² = "+n*n]);
      }
      const level=M.level(s,"mindPlanet");
      if(level){
        const heart=M.heartDisabled(s)?B.ZERO:value("heart");
        detail.push(["识海星球",formula(["2 × ",level," × √(1 + ",heart,") = ",B.mul(2*level,B.sqrt(B.add(1,heart)))])]);
      }
    }else{
      const qi=value("qi"),body=value("body"),heart=value("heart");
      exchange.push(["气 / 体",amount(qi)+" / "+amount(body)]);
      if(key==="heart"){
        if(!free&&M.harmony(s))exchange.push("内三合生效，先从气、体中各留出相当于当前有效心的数量。");
        exchange.push("可用气、体的调和平均值除以 5，作为炼心的基础投入。");
      }else exchange.push(["心",amount(heart)],"将气、体各除以 10，再与心比较。取三者最小值和调和平均值的平均数。");
      if(M.level(s,"innerWorld")){
        const ratio=key==="heart"?.5:.05;
        detail.push(["体内世界",formula(["min(",qi,", ",body,") × ",ratio," = ",B.mul(B.min(qi,body),ratio)])]);
      }
    }
    exchange.push(["兑换效率","×"+factor(M.efficiency(s,key))],
      free?"免消耗，按当前原料计算上限，仅补足高于库存的差额。":"实际到账后才消耗原料。手动兑换不计入每秒收支。");
    if(detail.length){
      const boost=M.acquisitionMultiplier(s,key);
      if(!B.eq(boost,1))detail.push(["获取倍率","×"+factor(boost)]);
      detail.push("每秒基础投入还会受当前库存和功法影响，实际到账见上方收支。");
    }
    return {stock,rows,sections:[["被动产出 · 基础投入",detail],
      [{qi:"凝气",body:"锻体",heart:"炼心",soul:"神魂"}[key]+" · 每次兑换",exchange]]};
  }
  // The confirmed net is authoritative even when the rounded amounts
  // appear identical. In that case show it directly above the breakdown.
  function netEquation(receipt,show){
    const {gross,cost,net,unit}=receipt;
    if(cost==null||net==null||!B.gt(cost,0))return "";
    if(!B.eq(net,0)&&show(gross)===show(cost))return "";
    const equation=formula([gross," − ",cost,B.lt(net,0)?" = −":" = ",B.abs(net)],show);
    return equation.length<=34?equation+unit+"/秒":"";
  }
  function rateHeadline(view,show,symbol) {
    const {resource,unit}=view.receipt;
    const value=netEquation(view.receipt,show)||view.text.replace(/^（|）$/g,"");
    const name=symbol||labels[resource];
    return unit||!name?value:value.replace(/\/秒$/," "+name+"/秒");
  }
  function depositHint(receipt){
    const A=WIS.Core.Amount;
    try{
      const balance=WIS.Simulation.RateReceipts.settlementBalance(state(),receipt.resource);
      const gap=WIS.Core.ResourcePrecision.nextCredit(balance);
      if(!gap)return null;
      // An integer-only owner cannot accept a fractional step.
      const whole=receipt.resource==="growth"||receipt.resource.startsWith("martial")&&A.compare(balance,1e6)>=0;
      const amount=A.project(gap);
      if(!B.isFiniteBN(amount)||!B.gt(amount,0))return null;
      return ["当前入账门槛",F.readout(whole?B.max(1,amount):amount)+(receipt.unit||"")+"/次"];
    }catch(_){return null;}
  }
  function receiptRows(receipt,show,perGameSecond=false) {
    const {gross,theoretical=gross,cost=B.ZERO,net=gross,unit="",source,stale}=receipt;
    const per=v=>show(v)+unit+"/秒";
    const loss=B.lt(net,0),zero=B.eq(net,0);
    const rows=[
      ["统计范围",(stale?"上次":"最近确认")+" · "+source+(perGameSecond?" · 每游戏秒":"自动收支")],
      ["理论产出","+"+per(theoretical)],
      ["实际入账","+"+per(gross)],
      ["自动消耗",(B.gt(cost,0)?"−":"")+per(cost)],
      [zero?"收支持平":loss?"净减少":"净增加",per(B.abs(net))]
    ];
    const h=receipt.history;
    if(h){
      const signed=v=>(B.lt(v,0)?"−":B.gt(v,0)?"+":"")+show(B.abs(v))+unit;
      const span=n=>Number(n.toFixed(3));
      rows.push([(h.partial?"本拍已结":"本拍净增")+" · "+span(h.seconds)+" 游戏秒",signed(h.delta)]);
      if(h.game)rows.push(["最近 "+span(h.game)+" 游戏秒净增",signed(h.total)]);
      if(h.elapsed){
        rows.push(["近 "+span(h.elapsed)+" 现实秒平均",signed(h.average)+"/现实秒"],
          ["已结算 · 待结 · 舍弃",span(h.paid)+" · "+span(h.pending)+" · "+span(h.lost)+" 秒"],
          "按连续确认的自动收支统计。待结为当前队列，其余时间为窗口内的现实秒数。");
      }
    }
    let pending;
    try{pending=WIS.Simulation.RateReceipts.pendingBalance(state(),receipt.resource);}catch(_){}
    if(pending)rows.push(["当前待入账",F.readout(WIS.Core.Amount.project(pending),show)+unit]);
    if(B.gt(gross,theoretical))rows.push("实际入账含此前累计的收益，补发部分已计入本次收支。");
    if(pending||B.gt(theoretical,gross)){
      rows.push(depositHint(receipt));
      if(B.gt(theoretical,gross))rows.push(B.eq(gross,0)?"单次产出低于当前库存的入账精度。":"部分产出低于当前库存的入账精度。");
      rows.push("余额保留 24 位有效数字。正收益因精度未到账的部分会限量累计，包括部分到账后的尾数。待入账金额不能消费，凑足门槛后随正收益入账。");
    }
    return rows;
  }
  function confirmed(resource,unit="",show=F.number){
    const view=ui?.readResourceRate?.({resource,unit,show});
    if(!view?.receipt)return null;
    return {text:view.text.replace(/^（|）$/g,""),receipt:view.receipt,
      get rows(){return receiptRows(view.receipt,v=>F.readout(v,show));}};
  }
  function resource(group) {
    const stock=group.querySelector("strong"),rate=group.querySelector("small");
    // The header may still show the previous rank or resource. Select the
    // unit, balance and preview from the current confirmed state on refresh.
    let field=rateFields.get(rate);
    const dominant=stock.id==="big-number-dominant",s=state();
    const big=(dominant||field?.resource==="construction")?ui.bigNumber(!dominant):null;
    if(big)field={resource:big.resource,unit:big.unit||"",show:dominant?F.quantity:F.number};
    if(stock.id==="context-amount"&&!field)return ui.infinity();
    // Lower-tier balances remain accessible on the infinity page even
    // while only the highest unit has a visible row in the resource bar.
    if(/Coefficient$/.test(stock.id)&&!field)field={resource:stock.id,show:F.number,unit:""};
    const view=field&&ui.readResourceRate(field),receipt=view?.receipt;
    const key=field?.resource || (stock.id==="immortal-power"?"immortalPower":stock.id);
    const combined=["joules","power"].includes(key)?key:"";
    const coefficient=/Coefficient$/.test(key)?coefficientReading(s,key):null;
    const label=key==="highMultiverseCoefficient"?"高阶多元 · "+coefficient.symbol:big?.title||resourceTitle(group);
    const rows=big?.rows||coefficient?.rows||[];
    if(stock.id==="mystic-stock"){
      const mystic=ui.mystic?.(stock.id);
      if(mystic)return mystic;
    }
    if(stock.id.startsWith("adventurer-")){
      const view=ui.adventurer?.(stock.id);
      if(view)return view;
    }
    const martial=stock.id.startsWith("martial-summary-")&&WIS.Cultivation.Martial.active(s)
      ?martialReading(s,stock.id.slice("martial-summary-".length)):null;
    if(!big&&!coefficient){
      const value=["joules","power","mana","immortalPower"].includes(key)?amount(ui.balance(key)):
        ["xianForce","yuanForce","nieForce"].includes(key)?amount(WIS.Cultivation.Xiuzhen.amount(s,key)):stock.textContent;
      rows.push(["持有",martial?.stock??value]);
    }
    const show=v=>F.readout(v,field?.show);
    if (receipt) {
      const {gross,net}=receipt;
      rows.push(...receiptRows(receipt,show,!!(big||coefficient)));
      if(net!=null&&B.lt(net,0)&&!big)rows.push(key==="token"?"可在「科幻 · 自动化」检查设备升级和研发预算。":
        "可在「设置 · 自动化管理」检查消耗。");
      if(big&&show(gross)!==show(big.projectedRate))
        rows.push("上方是已结算的产出。下方按当前等级和加成试算，数值可能不同。");
      if (receipt.hint) rows.push(["相对速率",receipt.hint],"相对速率按当前库存计算，不代表一秒后的库存倍率。");
    } else if(rate&&!rate.hidden){
      const message=view?.text??rate.textContent;
      if(message&&message!=="更新中…")rows.push(message);
    }
    let detail,detailTitle;
    if (key==="token") {
      const x=WIS.Cultivation.ScienceReplay.view(s),D=WIS.Cultivation.ScienceEconomy;
      if (x) {
        const show=v=>amount(D.projectBalance(v))+" Token";
        rows[0]=["持有",amount(D.projectBalance(x.token))];
        rows.push(["研发预留",show(x.reserved)],["未预留",show(D.sub(x.token,x.reserved))]);
        detailTitle="当前产出试算";
        detail=WIS.UI.Science.tokenSteps(s,x);
      }
    }
    if (notes[key]&&!combined) rows.push(notes[key]);
    if(martial)rows.push(...martial.rows);
    if (receipt && !combined&&!big&&!coefficient)rows.push(martial?"按结算游戏时间折算，含被动产出和自动兑换。":"上方秒速按最近确认的游戏时间折算。例如 0.1 游戏秒结算一拍，本拍净增是该拍秒速的十分之一。");
    return {title:label+" · "+(receipt?"收支":"详情"),lead:receipt?rateHeadline(view,show,big?.symbol||coefficient?.symbol):"",receipt,rows,
      detail,detailTitle,sections:big?.sections||martial?.sections,links:big?.links,
      sources:sources(key,s),sourceTitle:combined||coefficient?"当前产出试算":"产出来源与计算",
      afterSources:coefficient?.detail,combined,refresh:true};
  }
  function attachResource(group) {
    // On narrow layouts the value wrapper uses display:contents. The row
    // remains a real, focusable touch target in compact and expanded modes.
    const row=group?.parentElement;
    if (row && !views.has(row)) link(row,()=>resource(group),"查看余额与收支");
  }
  function record(element,data) {
    if (!element) return;
    attachResource(element.parentElement);
    if (data) rateFields.set(element,data);
    else rateFields.delete(element);
  }
  function init(context) {
    ui=context;
    panel=$("reading-dialog");
    content=$("reading-body");
    heading=$("reading-title");
    document.querySelectorAll(".resource-panel .resource-value").forEach(attachResource);
    $("reading-back").addEventListener("click",goBack);
    $("reading-close").addEventListener("click",close);
    $("reading-refresh").addEventListener("click",update);
    backToPage=$("reading-return");
    backToPage.addEventListener("click",restore);
    panel.addEventListener("cancel",event=>{event.preventDefault();goBack();});
    panel.addEventListener("close",()=>{
      if(!panel.open&&current){stop();trail=[];screen=current=origin=null;content.textContent="";}
    });
    panel.addEventListener("click",event=>{
      if(event.target!==panel)return;
      const r=panel.getBoundingClientRect();
      if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)close();
    });
    document.addEventListener("click",event=>{
      const node=event.target.closest?.("[data-reading]");
      if (!node || !views.has(node) || event.defaultPrevented) return;
      event.preventDefault();
      open(views.get(node),node);
    });
    document.addEventListener("keydown",event=>{
      if (!["Enter"," "].includes(event.key) || event.repeat || event.defaultPrevented) return;
      const node=event.target;
      if (!views.has(node) || node.tagName==="BUTTON") return;
      event.preventDefault();
      node.click();
    });
  }
  WIS.UI.Reading=Object.freeze({init,link,unlink,groupTitle,challenge,button,open,record,jump,sync,clearReturn,amount,factor,formula,balance,sourceLink,confirmed});
}(window.WIS));
