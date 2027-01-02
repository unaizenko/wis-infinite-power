(function defineInfinityUI(WIS){
  'use strict';
  WIS.UI.Infinity=Object.freeze({create(context){
    const I=(context.session?context.session.facade('infinity',WIS.Meta.Infinity):WIS.Meta.Infinity),C=WIS.Meta.InfinityConfig,R=WIS.Core.Runtime,s=R.state,$=id=>document.getElementById(id);
    const f=value=>context.format(value,0),label={unimplemented:'尚未实装 / 后续开放',purchased:'已购买',exclusive:'互斥锁定',prerequisite:'未满足前置',available:'可购买',unaffordable:'点数不足'};
    let upgrades=false,branch='regular',nodeId=null,displayedRun=0;
    const nodeViews=new Map();
    const nodeName=node=>`${node.id} ${node.name}`;
    const text=(el,value)=>{if(el.textContent!==value)el.textContent=value;};
    const attribute=(el,name,value)=>{if(el.getAttribute(name)!==value)el.setAttribute(name,value);};
    const repaint=()=>R.call('renderImmediately');
    const element=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text)el.textContent=text;return el;};
    const reading=WIS.UI.Reading;
    function replayNotice(plan){
      if(!s.cultivation.systems.science?.replay)return '';
      const keep=(plan||WIS.Core.Reset.challengePlan(s,'infinity')).systems;
      return '转生前将自动结算文明重演。'+(keep?'「一证永证」保留有效成绩和接续快照。':
        '转生后仅保留历史最佳，清空有效成绩和接续快照。');
    }
    function consequences(respec,v){
      const tempo=respec==='tempo';
      const plan=WIS.Core.Reset.challengePlan(s,'infinity');
      const ends=s.cultivation.systems.science?.remaining>0;
      const reset='重置行动、普通强化和体系进度。';
      const stock='高阶多元库存清零，阶位与历史最高保留。';
      const cap='每种宝物最多保留 '+f(v.cap)+' 件。';
      const extra=[
        v.block,
        replayNotice(plan),
        v.allowed&&WIS.Core.Reset.initialPowerNotice(s),
        v.allowed&&WIS.Core.Reset.mahayanaNotice(s,respec!==true&&I.has(s,'C2')&&s.cultivationAutomationTarget==='immortal'),
        ends?'本次操作将结束轮回之终末契约，不触发到期清算。':'',
        s.meta.challenges.returnPoint?'本次转生将结束挑战，之后无法恢复挑战前的进度。':'',
        s.activeChallenge&&WIS.Core.Config.challenges[s.activeChallenge]?.manualCompletion?'未结算的挑战纪录不计入。':''
      ].filter(Boolean);
      const scope=plan.systems?'保留体系挑战与有效纪录。':'重置体系挑战、三尸入口与有效纪录。';
      const saved=WIS.Simulation.Compensation.eligibleAtEnqueue(s)?'剩余双倍时间保留。':'';
      const refund=tempo?'清空节奏强化，返还 '+f(v.refund)+' 实际支付点数。保留常规、体系、大数分支的无限强化。':
        respec?'清空无限强化，返还 '+f(v.refund)+' 实际支付点数。':'';
      const lead='本轮获得 '+f(v.points)+' 无限点数';
      const count=plan.clear.length?'清除 '+plan.clear.length+' 项挑战完成记录。':'';
      const prompt=[(tempo?'仅重置节奏分支并进行一次无限转生':respec?'重置无限强化并进行一次无限转生':'无限转生')+' · '+lead+'。'+refund,...extra,reset+cap,scope+count,stock+saved,'确定继续吗？'].filter(Boolean).join('\n');
      const rows=[...extra,refund,reset,cap,stock,saved,scope,
        ['将清除的挑战',plan.clear.join('、')||'无'],['保留的挑战',plan.preserved.join('、')||'无'],
        '体系挑战包括现实挑战。三尸入口、无龙与炼气有效纪录、文明重演有效纪录和快照随体系挑战处理。'];
      return {title:tempo?'无限重置·节奏':respec?'重置强化与转生':'无限转生',lead,rows,prompt,refresh:true};
    }
    function pointsReading(){
      const n=I.get(s),v=I.previewRebirth(s),M=WIS.Meta.BigNumbers,A=WIS.Meta.Achievements;
      const rank=M.get(s).tree.rank,rapid=I.rapidPointMultiplier(s),multi=A.multiverseAchievementMultiplier(s,"infiniteMultiverse");
      const {amount,factor}=reading;
      const rows=[["持有",amount(n.points)],["累计获得",amount(n.totalPointsEarned)],
        ["已投入无限强化",amount(I.invested(s))],["无限转生",n.rebirthCount+" 次"]];
      const income=[["本轮阶位","TREE("+WIS.UI.Format.rank(rank)+")"],
        M.rankCompare(rank,C.minimumTree)<0?"本轮达到 TREE("+C.minimumTree+") 后可获得转生点数。":
          A.has(s,"seventhTree")?["第七颗树？","3 + (阶数 − 3) × (阶数 − 2) ÷ 2"]:["基础点数",WIS.UI.Format.rank(rank)],
        A.has(s,"infinityPower")&&["无限之力","+3"],
        I.has(s,"B2")&&["无限-1","×"+factor(C.pointMultiplier)],
        !WIS.Core.BigNum.eq(rapid,1)&&["快速 · 宇宙意志","×"+factor(rapid)],
        !WIS.Core.BigNum.eq(multi,1)&&["无限多元","×"+factor(multi)],
        ["本次转生收益","+"+amount(v.points)+" 点"],!v.allowed&&"当前无法进行普通无限转生。"];
      const automatic=reading.confirmed("infinityPoints"," 点");
      if(automatic?.receipt.cost)rows.push(...automatic.rows,
        "升阶费用只在自动升阶时扣除。上方按本次结算的游戏秒数折算，不含手动消费和转生。");
      if(A.has(s,"silverSea")){
        const rate=WIS.Simulation.Compensation.previewProduction(s,"silverSea",I.silverSeaRate(s));
        const posted=reading.confirmed("silverSea"," 点");
        if(posted)rows.push(["银海 · 实际入账",posted.text]);
        income.push(["银海 · 预计累积","+"+amount(rate)+" 点/秒"],
          "达到单体宇宙且可转生时，银海每秒按转生收益的 1% 累积，满 1 点到账。");
      }
      return {title:"无限点数",rows,refresh:true,sections:[["转生收益试算",income],
        ["点数用途",["用于购买无限强化和高阶多元升阶。重置强化只返还实际投入无限强化的点数。"]]]};
    }
    function route(id){
      const node=C.nodes[id];
      return {page:'upgrades',label:nodeName(node),selector:'[data-node="'+id+'"]',
        locked:()=>!I.get(s).upgradesUnlocked||I.has(s,id)&&s.hideUnlockedInfinityUpgrades,
        why:I.has(s,id)?'已经持有此强化，可在无限强化页取消筛选后查看。':'无限强化尚未开放。请先在行动页推进 TREE，进行无限转生。',
        reveal(){
          const before={branch,upgrades};
          upgrades=true;branch=node.branch;
          renderUpgrades();
          return ()=>{branch=before.branch;upgrades=before.upgrades;renderUpgrades();};
        }};
    }
    async function rebirth(respec){const v=I.previewRebirth(s,{respec});if(!v.allowed)return;
      const expectedRebirthCount=displayedRun;
      if(!window.confirm(consequences(respec,v).prompt))return;
      try{await R.call('infinityRebirth',{respec,expectedRebirthCount});repaint();}catch(error){console.error(error);R.call('showNotice',`无限转生未完成：${error.message}`);}
    }
    function renderActions(){
      const n=I.get(s);
      context.summary('无限点数', f(n.points), '已转生 ' + n.rebirthCount + ' 次');
      $('go-infinity-upgrades').hidden=!n.upgradesUnlocked;
      const H=WIS.Meta.HighMultiverse,single=WIS.Meta.UniverseCoefficients.singleUniverseActive(s),fourth=WIS.Meta.UniverseCoefficients.multiverseActive(s);
      const record=H.highest(s),hasHistory=record.order!=='0',retainedTier=H.unlocked(s);
      const U=WIS.Meta.UniverseCoefficients,stocks=[
        ['universeCoefficient',single],
        ['multiverseCoefficient',fourth],['infiniteBoxCoefficient',U.infiniteBoxActive(s)]
      ].map(([key,enabled])=>[key,enabled||WIS.Core.BigNum.gt(U.amount(s,key),0)]);
      $('infinity-universe-resources').hidden=!stocks.some(([,visible])=>visible)&&!retainedTier&&!hasHistory;
      $('infinity-universe-resources').parentElement.hidden=$('infinity-universe-resources').hidden;
      $('infinity-high-multiverse-highest-row').hidden=!hasHistory;
      if(hasHistory)text($('infinity-high-multiverse-highest'),context.format(record.coefficient,2)+' '+H.symbol(record.order));
      for(const [key,visible] of stocks){
        $('infinity-'+key+'-row').hidden=!visible;
        if(visible)text($('infinity-'+key),context.format(U.amount(s,key),2));
      }
      $('infinity-high-multiverse-row').hidden=!retainedTier;
      if(retainedTier){text($('infinity-high-multiverse-label'),'高阶多元（'+H.symbol(H.get(s).order)+'）'+(H.active(s)?'':' · 阶位已保留，产出未恢复'));text($('infinity-high-multiverse'),context.format(H.amount(s),2));}
      $('high-multiverse-upgrade').hidden=!fourth&&!retainedTier&&!H.eligible(s);
      if(fourth||retainedTier||H.eligible(s)){
        const advance=H.preview(s);
        const conditions=[
          !advance.prerequisite&&'需 C6',
          !advance.eligible&&'体系资格未满足或被封印',
          !advance.enoughCoefficient&&('需 '+advance.fromSymbol+' 系数 ≥ '+advance.threshold)
        ].filter(Boolean);
        text($('high-multiverse-condition'),conditions.join(' · '));
        $('high-multiverse-condition').hidden=!conditions.length;
        const auto=I.has(s,'B7')?' · B7 自动升阶'+(H.automaticEnabled(s)?'已开启':'已关闭'):'';
        text($('high-multiverse-cost'),'费用：'+f(advance.cost)+' 无限点数'+(advance.enoughPoints?'':'（点数不足）')+auto);
        text($('high-multiverse-preview'),context.format(advance.coefficient,2)+' '+advance.fromSymbol+' → '+context.format(advance.nextAmount,2)+' '+advance.toSymbol+' · 保留 N、N²');
        $('high-multiverse-promote').disabled=!advance.allowed;
      }
      const v=I.previewRebirth(s);displayedRun=n.rebirthCount;
      text($('infinity-balance'),'累计获得 '+f(n.totalPointsEarned)+' 无限点数');
      text($('infinity-gain'),'本次无限转生 +'+f(v.points)+' 无限点数');
      $('infinity-silver-sea').hidden=!WIS.Meta.Achievements.has(s,'silverSea');
      if(!$('infinity-silver-sea').hidden){
        const posted=reading.confirmed('silverSea',' 点');
        const rate=WIS.Simulation.Compensation.previewProduction(s,'silverSea',I.silverSeaRate(s));
        text($('infinity-silver-sea'),'银海 · '+(posted?'入账 '+posted.text+' · ':'')+'预计累积 +'+context.format(rate,2)+' 点/秒，满 1 点到账');
      }
      const risk=s.cultivation.systems.science?.remaining>0?'终末提前解约，不触发清算。':'';
      text($('infinity-preview'),replayNotice()+risk+'重置行动、普通强化与体系进度。每种宝物最多保留 '+f(v.cap)+' 件。查看清单');
      $('infinity-rebirth').disabled=!v.allowed;
      const first=v.allowed&&!n.upgradesUnlocked;
      $('infinity-requirement').hidden=v.allowed&&!first;
      text($('infinity-requirement'),v.block|| (first?'转生后开启无限强化。C1 需 '+f(C.nodes.C1.price)+' 点，可跨轮累积。':'需要当前 TREE ≥ TREE(3)'));
    }
    function renderUpgrades(){const n=I.get(s);$('infinity-upgrade-tabs').hidden=!n.upgradesUnlocked;if(!n.upgradesUnlocked)upgrades=false;
      text($('upgrades-page').querySelector('.page-header .section-label'),upgrades?'消耗无限点数':'消耗战力');
      text($('upgrades-page').querySelector('.page-header > p'),upgrades?'选择强化查看效果，使用无限点数购买。':'消耗战力进行强化。');
      $('ordinary-upgrades-panel').hidden=upgrades;$('infinity-upgrades-panel').hidden=!upgrades;
      $('ordinary-upgrades-tab').setAttribute('aria-selected',String(!upgrades));$('infinity-upgrades-tab').setAttribute('aria-selected',String(upgrades));
      $('ordinary-upgrades-panel').classList.toggle('hide-unlocked-upgrades',s.hideUnlockedUpgrades);
      for(const [id,hidden] of [['toggle-upgrade-filter',s.hideUnlockedUpgrades],['toggle-infinity-upgrade-filter',s.hideUnlockedInfinityUpgrades]]){
        text($(id),hidden?'显示全部强化':'隐藏已解锁强化');attribute($(id),'aria-pressed',String(hidden));
        $(id).hidden=upgrades!==(id==='toggle-infinity-upgrade-filter');
      }
      if(!upgrades){closeDetails();$('context-resource').hidden=true;return false;}
      context.summary('无限点数', f(n.points), '');displayedRun=n.rebirthCount;
      const visibleNodes=Object.values(C.nodes).filter(node=>node.branch===branch&&(!s.hideUnlockedInfinityUpgrades||!I.has(s,node.id)));
      const visibleRows=[...new Set(visibleNodes.map(node=>node.position.row))].sort((a,b)=>a-b);
      if(nodeId&&!visibleNodes.some(node=>node.id===nodeId))closeDetails();
      $('infinity-filter-empty').hidden=visibleNodes.length>0;
      text($('infinity-points'),'无限点数：'+f(n.points));
      for(const el of $('infinity-branches').children)el.setAttribute('aria-selected',String(el.dataset.branch===branch));
      const tree=$('infinity-tree');
      const rowNodes=new Map(visibleRows.map(row=>[row,visibleNodes.filter(n=>n.position.row===row).sort((a,b)=>a.position.column-b.position.column)]));
      const gcd=(a,b)=>b?gcd(b,a%b):a;
      const columns=[...rowNodes.values()].reduce((count,nodes)=>count*nodes.length/gcd(count,nodes.length),1);
      tree.style.setProperty('--infinity-columns',columns);
      for(const node of Object.values(C.nodes)){
        let view=nodeViews.get(node.id);
        if(!view){
          const button=element('button','infinity-node');button.type='button';button.dataset.node=node.id;
          button.setAttribute('aria-haspopup','dialog');
          button.setAttribute('aria-controls','infinity-details');
          button.append(element('strong','',nodeName(node)));
          view={button};
          button.addEventListener('click',()=>{
            nodeId=node.id;
            renderDetails();
            WIS.UI.Dialog.open($('infinity-details'),button);
          });
          nodeViews.set(node.id,view);tree.append(button);
        }
        const hidden=node.branch!==branch||(s.hideUnlockedInfinityUpgrades&&I.has(s,node.id));
        if(view.button.hidden!==hidden)view.button.hidden=hidden;
        if(hidden)continue;
        const row=visibleRows.indexOf(node.position.row)+1;
        const status=I.status(s,node.id);
        if(status!==view.status){
          if(view.status)view.button.classList.remove(view.status);
          view.button.classList.add(status);
          view.status=status;
        }
        view.button.classList.toggle('infinity-child',row>1);
        attribute(view.button,"aria-label",nodeName(node)+"，"+label[status]);
        {
          const siblings=rowNodes.get(node.position.row),span=columns/siblings.length;
          view.button.style.gridRow=String(row);view.button.style.gridColumn=String(siblings.indexOf(node)*span+1)+' / span '+span;
        }
      }
      const block=WIS.Cultivation.Adventurer.heartResetBlock(s)||WIS.Cultivation.Mystic.resetBlock(s);
      $('infinity-respec').disabled=!!block;
      $('infinity-reset-block').hidden=!block;
      text($('infinity-reset-block'),block);
      $('infinity-tempo-reset').hidden=branch!=='tempo';
      if(branch==='tempo'){
        const v=I.previewRebirth(s,{respec:'tempo'});
        $('infinity-respec-tempo').disabled=!v.allowed;
        text($('infinity-tempo-invested'),I.has(s,'E1')?'节奏可退 '+f(v.refund)+' 点 · 同时进行一次无限转生':'尚未购买节奏强化');
      }
      text($('infinity-invested'),'已投入 '+f(I.invested(s))+' 无限点数 · 查看退款与重置清单');renderDetails();return true;
    }
    function closeDetails(){
      if(nodeId)WIS.UI.Dialog.close($('infinity-details'));
      nodeId=null;
    }
    function renderDetails(){
      if(!nodeId)return;
      const node=C.nodes[nodeId],status=I.status(s,nodeId);
      text($('infinity-node-name'),nodeName(node));
      text($('infinity-node-price'),status==='purchased'?'已购买':f(node.price)+' 无限点数 · '+label[status]);
      text($('infinity-node-prerequisites'),'前置：'+(node.prerequisites.map(id=>nodeName(C.nodes[id])).join(node.prerequisiteMode==='any'?' / ':' + ')||'无')+(node.prerequisiteMode==='any'?'（任意一项）':''));
      const use=nodeId==='C1'?'科幻和神秘学创建单体宇宙需要 C1。':'';
      text($('infinity-node-effect'),WIS.Cultivation.Science.active(s)?use+node.description:node.description+use);
      $('infinity-buy').hidden=status==='purchased';
      $('infinity-buy').disabled=status!=='available';
    }
    function renderChallenges(isolate=(key,node,draw)=>draw()){for(const [id,def] of Object.entries(C.challenges)){const card=$(`infinity-challenge-${id}`);isolate(id,card,()=>{card.hidden=!WIS.Meta.Challenges.challengeVisible(id);if(card.hidden)return;
      let status;
      if(id==='daluoCultivation'){
        const names={immortal:'仙道',martial:'武道',science:'科幻',adventurer:'职业者',mystic:'神秘学'}, n=I.get(s);
        const remaining=C.daluoPaths.filter(key=>!n.daluoVictories.includes(key));
        status='已通关：'+(n.daluoVictories.map(key=>names[key]).join('、')||'无')+
          (n.daluoPath?'　'+(names[n.daluoPath]?'锁定：'+names[n.daluoPath]:'等待选择体系'):
            remaining.length?'　未通关：'+remaining.map(key=>names[key]).join('、'):'');
      }else status=`${(def.achievementKey||def.rewardKey)?'本轮完成':'完成'}：${s.challengeCompletions[id]||0}/${def.maxCompletions}${I.isChallengeActive(s,id)?id==='infinityRing'?'　进行中':`　当前 ${context.format(s.activeChallengeElapsedSeconds + (def.deadlineSeconds ? s.meta.challenges.discardedElapsedSeconds || 0 : 0),2)}秒`:''}`;
      const active=I.isChallengeActive(s,id);
      const block=active&&def.ringReset&&(WIS.Cultivation.Adventurer.heartResetBlock(s)||WIS.Cultivation.Mystic.resetBlock(s));
      text(card.querySelector('.infinity-challenge-status'),block?status+' · '+block:status);
      const earned=def.rewardKey?I.rewardUnlocked(s,id):def.achievementKey&&WIS.Meta.Achievements.has(s,def.achievementKey);
      text(card.querySelector('.infinity-challenge-reward'),def.rewardKey
        ? earned?`已生效 · 无限点数 ×${context.format(I.rapidPointMultiplier(s),4)}`:'首通 · 宇宙意志提高无限点数收益'
        : def.achievementKey
        ? earned?'对应成就已获得':id==='infinityRing'?'首通 · 获得「一证永证」':`首次完成：${def.rewardDescription}`
        : `奖励：${def.rewardDescription}`);
      // The reading return button may precede the challenge controls.
      const button=card.querySelector('.purchase-control > button');
      const done=def.achievementKey||def.rewardKey?earned:
        WIS.Meta.Challenges.isCompletionLimitReached(def,WIS.Meta.Challenges.completionCount(s,id));
      text(button,active?WIS.Meta.Challenges.exitLabel(s,id):done?'重复挑战\n无额外奖励':'开启挑战');
      button.disabled=!!block||(!active&&!WIS.Meta.Challenges.challengeStartable(id));
    });}}
    function bind(){
      const tab=element('button','','无限');tab.id='infinity-tab';tab.type='button';tab.setAttribute('role','tab');$('big-number-tabs').append(tab);
      tab.setAttribute('aria-controls','infinity-panel');
      const panel=element('section','infinity-panel');panel.id='infinity-panel';panel.hidden=true;
      panel.innerHTML='<h2 id="infinity-gain"></h2><p id="infinity-balance"></p><section class="infinity-details" id="infinity-universe-resources" hidden><h3>宇宙数量</h3><p id="infinity-universeCoefficient-row" hidden>单体宇宙（N）：<strong id="infinity-universeCoefficient">0</strong></p><p id="infinity-multiverseCoefficient-row" hidden>多元宇宙（N²）：<strong id="infinity-multiverseCoefficient">0</strong></p><p id="infinity-infiniteBoxCoefficient-row" hidden>无限盒子（N^N）：<strong id="infinity-infiniteBoxCoefficient">0</strong></p><p id="infinity-high-multiverse-row" hidden><span id="infinity-high-multiverse-label">高阶多元</span>：<strong id="infinity-high-multiverse">0</strong></p><p id="infinity-high-multiverse-highest-row" hidden>历史最高高阶多元：<strong id="infinity-high-multiverse-highest">0</strong>（跨转生保留）</p></section><section class="infinity-details" id="high-multiverse-upgrade" hidden><h3>高阶多元</h3><p id="high-multiverse-condition"></p><p id="high-multiverse-cost"></p><p id="high-multiverse-preview"></p><button type="button" class="primary-button" id="high-multiverse-promote">高阶多元+</button></section><p id="infinity-silver-sea" hidden></p><p id="infinity-preview"></p><p id="infinity-requirement"></p><button type="button" class="primary-button" id="infinity-rebirth">无限转生</button>';
      panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby','infinity-tab');
      const inventory=element('details','infinity-details');
      inventory.append(element('summary','','宇宙库存'),panel.querySelector('#infinity-universe-resources'));
      inventory.querySelector('h3').remove();
      const jump=element('button','secondary-button','前往无限强化');
      jump.id='go-infinity-upgrades';jump.type='button';jump.dataset.uiLink='upgrades';
      jump.addEventListener('click',()=>{if(!I.get(s).upgradesUnlocked)return;upgrades=true;context.switchPage('upgrades');});
      panel.append(inventory,panel.querySelector('#high-multiverse-upgrade'),jump);
      $('actions-page').append(panel);$('infinity-rebirth').addEventListener('click',()=>rebirth(false));
      $('high-multiverse-promote').addEventListener('click',()=>context.performSavedAction(()=>context.session?context.session.dispatch({type:'action',group:'high',method:'promote',args:[]}):WIS.Meta.HighMultiverse.promote(s),renderActions));
      const page=$('upgrades-page'),ordinary=element('div');ordinary.id='ordinary-upgrades-panel';
      for(const child of [...page.children])if(!child.classList.contains('page-header'))ordinary.append(child);
      const tabs=element('div','big-number-tabs');tabs.id='infinity-upgrade-tabs';tabs.hidden=true;tabs.innerHTML='<button type="button" id="ordinary-upgrades-tab">普通强化</button><button type="button" id="infinity-upgrades-tab">无限强化</button>';
      const up=element('section','infinity-panel');up.id='infinity-upgrades-panel';up.hidden=true;
      up.innerHTML='<h2>无限强化</h2><p id="infinity-points"></p><div class="infinity-branches" id="infinity-branches" role="tablist"></div><div class="infinity-tree" id="infinity-tree"></div><p id="infinity-filter-empty" hidden>本分支强化已全部解锁。</p><p id="infinity-reset-block" hidden></p><div id="infinity-tempo-reset" hidden><p id="infinity-tempo-invested"></p><button type="button" class="secondary-button" id="infinity-respec-tempo">无限重置·节奏</button></div><p id="infinity-invested"></p><button type="button" class="secondary-button" id="infinity-respec">重置无限强化并转生</button>';
      for(const [id,key] of [['toggle-upgrade-filter','hideUnlockedUpgrades'],['toggle-infinity-upgrade-filter','hideUnlockedInfinityUpgrades']]){
        const filter=element('button','secondary-button','隐藏已解锁强化');filter.id=id;filter.type='button';filter.setAttribute('aria-pressed','false');
        page.querySelector('.page-header').append(filter);
        filter.addEventListener('click',async()=>{await context.savePreference(key,!s[key]);repaint();});
      }
      const dialog=element('dialog','settings-dialog infinity-details');
      dialog.id='infinity-details';dialog.setAttribute('aria-labelledby','infinity-node-name');
      dialog.innerHTML='<h3 id="infinity-node-name"></h3><p id="infinity-node-effect"></p><p id="infinity-node-prerequisites"></p><p id="infinity-node-price"></p><div><button type="button" class="secondary-button" id="infinity-close">关闭</button><button type="button" class="primary-button" id="infinity-buy" data-confirm-action>购买</button></div>';
      document.body.append(dialog);
      $('infinity-close').addEventListener('click',closeDetails);
      dialog.addEventListener('close',()=>{if(!dialog.open)nodeId=null;});
      dialog.addEventListener('cancel',event=>{event.preventDefault();closeDetails();});
      const empty=element('p','filter-empty','当前筛选下没有可显示的强化，可切换至显示全部。');
      empty.id='ordinary-filter-empty';empty.hidden=true;ordinary.append(empty);
      const back=element('button','secondary-button','返回无限');
      back.dataset.uiLink='actions';back.type='button';back.addEventListener('click',()=>context.openInfinity());
      up.insertBefore(back,up.querySelector('#infinity-tempo-reset'));
      page.append(tabs,ordinary,up);
      reading.link($('infinity-preview'),()=>consequences(false,I.previewRebirth(s)));
      reading.link($('infinity-gain'),()=>consequences(false,I.previewRebirth(s)));
      reading.link($('infinity-balance'),pointsReading);
      reading.link($('infinity-silver-sea'),pointsReading);
      reading.link($('infinity-tempo-invested'),()=>consequences('tempo',I.previewRebirth(s,{respec:'tempo'})));
      reading.link($('infinity-invested'),()=>consequences(true,I.previewRebirth(s,{respec:true})));
      reading.link($('high-multiverse-preview'),()=>{
        const H=WIS.Meta.HighMultiverse,advance=H.preview(s);
        return {title:'高阶多元升阶',lead:$('high-multiverse-preview').textContent,refresh:true,
          rows:[['C6 · 体系高阶多元',advance.prerequisite?'已解锁':'未解锁'],['当前体系资格',advance.eligible?'已满足':'未满足或封印'],
            [advance.fromSymbol+' 系数 ≥ '+advance.threshold,context.format(advance.coefficient,2)],$('high-multiverse-cost').textContent]};
      });
      for(const key of ['universeCoefficient','multiverseCoefficient','infiniteBoxCoefficient','high-multiverse']){
        reading.link($('infinity-'+key),()=>reading.balance(key));
      }
      function showUpgrades(next){
        if(next===upgrades)return;
        context.rememberScroll();upgrades=next;repaint();context.restorePageScroll();
      }
      $('ordinary-upgrades-tab').addEventListener('click',()=>showUpgrades(false));
      $('infinity-upgrades-tab').addEventListener('click',()=>showUpgrades(true));
      for(const [key,name] of Object.entries(C.branches)){const button=element('button','',name);button.type='button';button.dataset.branch=key;button.setAttribute('role','tab');button.addEventListener('click',()=>{closeDetails();branch=key;renderUpgrades();});$('infinity-branches').append(button);}
      $('infinity-buy').addEventListener('click',()=>{
        const id=nodeId;
        if(!dialog.open||!id||I.status(s,id)!=='available')return;
        context.performSavedAction(()=>I.purchase(s,id),()=>{
          if(id===nodeId)closeDetails();
          renderUpgrades();
        });
      });
      $('infinity-respec-tempo').addEventListener('click',()=>rebirth('tempo'));
      $('infinity-respec').addEventListener('click',()=>rebirth(true));
      const root=$('challenge-list'),challengePanel=root.querySelector('[data-catalog-system-group="普通"] > .item-list');
      const infiniteGroup=element('details','upgrade-group catalog-group');infiniteGroup.dataset.catalogSystemGroup='无限';
      const summary=element('summary');summary.innerHTML='<span><b>无限挑战</b><small>按各挑战规则重置进度</small></span>';
      const infinitePanel=element('div','item-list');infiniteGroup.append(summary,infinitePanel);
      challengePanel.closest('details').after(infiniteGroup);
      for(const [id,def] of Object.entries(C.challenges)){const card=element('article','item-row');card.id=`infinity-challenge-${id}`;card.dataset.challengeKey=id;card.dataset.catalogSystem=I.isInfinityChallenge(id)?'无限':'普通';card.hidden=true;
        const info=element('div','item-content'),control=element('div','purchase-control'),button=element('button','primary-button','开启挑战');button.type='button';
        const heading=element('h2','',def.name);
        const goal=def.targetG?'G'+def.targetG:def.targetTree?'TREE('+def.targetTree+')':
          id==='daluoCultivation'?'抵达无限盒子量级':def.targetXiuzhenRealm?'抵达单体宇宙量级':'无限转生后5秒内抵达宇宙结构';
        const brief={daluoCultivation:'按圆环重置，锁定首次选择的体系',
          infinityRing:'入场重置，结束时按条件恢复挑战记录',infinityFast:'入场无限转生，超时失败'};
        const prize=element('small','infinity-challenge-reward challenge-prize');
        const progress=element('span','infinity-challenge-status');
        info.append(heading,element('p','','目标 · '+goal),
          element('small','challenge-rule',brief[id]||def.description),prize);
        control.append(progress,button);
        reading.challenge(heading,()=>({target:goal,rule:def.description,reward:def.rewardDescription,
          status:progress.textContent,links:context.challengeProgressLinks(id),
          notes:[def.ringReset?WIS.Core.Reset.outerRule(s):def.resetLevel==='infinity'?'退出不恢复。':'',prize.textContent]}));
        button.addEventListener('click',()=>{if(I.isChallengeActive(s,id))context.exitChallenge(id);else context.startChallenge(id);});card.append(info,control);(I.isInfinityChallenge(id)?infinitePanel:challengePanel).append(card);}
    }
    return {bind,renderActions,renderUpgrades,renderChallenges,route,pointsReading,isUpgrades:()=>upgrades};
  }});
}(window.WIS));

