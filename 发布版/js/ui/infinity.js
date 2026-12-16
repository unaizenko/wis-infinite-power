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
    async function rebirth(respec){const v=I.previewRebirth(s,{respec});if(!v.allowed)return;
      const expectedRebirthCount=displayedRun;
      const retained=WIS.Meta.Achievements.has(s,'eternalWitness');
      if(!window.confirm(`${respec?'重置无限强化并进行一次无限转生':'无限转生'}：本轮获得 ${f(v.points)} 无限点数，将重置行动、普通强化及体系进度，${`每种宝物最多保留 ${f(v.cap)}${retained?'；一证永证保留体系挑战':''}`}${respec?`；清空无限强化，返还 ${f(v.refund)} 实际支付点数`:''}；高阶多元阶位和历史最高记录保留，当前库存清零。${WIS.Simulation.Compensation.eligibleAtEnqueue(s)?'剩余双倍时间保留。':''}${s.meta.challenges.returnPoint?'本次转生将结束挑战，之后无法恢复挑战前的进度。':''}确定继续吗？`))return;
      try{await R.call('infinityRebirth',{respec,expectedRebirthCount});repaint();}catch(error){console.error(error);R.call('showNotice',`无限转生未完成：${error.message}`);}
    }
    function renderActions(){
      const n=I.get(s);
      context.summary('无限点数', f(n.points), '已转生 ' + n.rebirthCount + ' 次');
      $('go-infinity-upgrades').hidden=!n.upgradesUnlocked;
      const X=WIS.Cultivation.Xiuzhen,H=WIS.Meta.HighMultiverse,single=WIS.Meta.UniverseCoefficients.singleUniverseActive(s),fourth=WIS.Meta.UniverseCoefficients.multiverseActive(s);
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
        text($('high-multiverse-condition'),'升阶条件：C6·体系高阶多元'+(advance.prerequisite?'（已解锁）':'（未解锁）')+'；当前体系高阶多元资格'+(advance.eligible?'（已满足）':'（未满足或封印）')+'；当前'+advance.fromSymbol+'系数 ≥ '+advance.threshold+'（当前 '+context.format(advance.coefficient,2)+'）');
        text($('high-multiverse-cost'),'费用：'+f(advance.cost)+' 无限点数'+(advance.enoughPoints?'':'（点数不足）'));
        text($('high-multiverse-preview'),'升阶预览：'+context.format(advance.coefficient,2)+' '+advance.fromSymbol+' → '+context.format(advance.nextAmount,2)+' '+advance.toSymbol+'；N、N²库存保留');
        $('high-multiverse-promote').disabled=!advance.allowed;
      }
      const v=I.previewRebirth(s);displayedRun=n.rebirthCount;
      text($('infinity-balance'),'累计获得 '+f(n.totalPointsEarned)+' 无限点数');
      text($('infinity-gain'),'本次转生 +'+f(v.points)+' 无限点数');
      $('infinity-silver-sea').hidden=!WIS.Meta.Achievements.has(s,'silverSea');
      if(!$('infinity-silver-sea').hidden)text($('infinity-silver-sea'),'银海：+'+context.format(WIS.Simulation.Compensation.preview(s,'silverSea',I.silverSeaRate(s)),2)+' 无限点数/秒');
      text($('infinity-preview'),'重置行动、普通强化与体系进度。保留高阶多元阶位和历史最高，清空当前高阶库存。每种宝物最多保留 '+f(v.cap)+(WIS.Meta.Achievements.has(s,'eternalWitness')?'。':'，挑战按无限强化规则重置。'));
      $('infinity-rebirth').disabled=!v.allowed;
      $('infinity-requirement').hidden=v.allowed;
      text($('infinity-requirement'),'需要当前 TREE ≥ TREE(3)');
    }
    function renderUpgrades(){const n=I.get(s);$('infinity-upgrade-tabs').hidden=!n.upgradesUnlocked;if(!n.upgradesUnlocked)upgrades=false;
      text($('upgrades-page').querySelector('.page-header .section-label'),upgrades?'消耗无限点数':'消耗战力');
      text($('upgrades-page').querySelector('.page-header > p'),upgrades?'选择强化查看效果，使用无限点数购买。':'消耗战力进行强化。');
      $('ordinary-upgrades-panel').hidden=upgrades;$('infinity-upgrades-panel').hidden=!upgrades;
      $('ordinary-upgrades-tab').setAttribute('aria-selected',String(!upgrades));$('infinity-upgrades-tab').setAttribute('aria-selected',String(upgrades));
      $('ordinary-upgrades-panel').classList.toggle('hide-unlocked-upgrades',s.hideUnlockedUpgrades);
      for(const [id,hidden] of [['toggle-upgrade-filter',s.hideUnlockedUpgrades],['toggle-infinity-upgrade-filter',s.hideUnlockedInfinityUpgrades]]){
        text($(id),hidden?'显示全部强化':'隐藏已解锁强化');attribute($(id),'aria-pressed',String(hidden));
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
          const button=element('button');button.type='button';button.dataset.node=node.id;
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
        const status=I.status(s,node.id),classes=`infinity-node ${status}${row>1?' infinity-child':''}`;
        if(view.button.className!==classes)view.button.className=classes;
        attribute(view.button,"aria-label",nodeName(node)+"，"+label[status]);
        {
          const siblings=rowNodes.get(node.position.row),span=columns/siblings.length;
          view.button.style.gridRow=String(row);view.button.style.gridColumn=String(siblings.indexOf(node)*span+1)+' / span '+span;
        }
      }
      $('infinity-invested').textContent=`已投入无限点数：${f(I.invested(s))}`;renderDetails();return true;
    }
    function closeDetails(){
      if(nodeId)WIS.UI.Dialog.close($('infinity-details'));
      nodeId=null;
    }
    function renderDetails(){
      if(!nodeId)return;
      const node=C.nodes[nodeId],status=I.status(s,nodeId);
      text($('infinity-node-name'),nodeName(node));
      text($('infinity-node-price'),'价格：'+f(node.price)+' 无限点数 · '+label[status]);
      text($('infinity-node-prerequisites'),'前置：'+(node.prerequisites.map(id=>nodeName(C.nodes[id])).join(node.prerequisiteMode==='any'?' / ':' + ')||'无')+(node.prerequisiteMode==='any'?'（任意一项）':''));
      text($('infinity-node-effect'),node.description);
      $('infinity-buy').hidden=status==='purchased';
      $('infinity-buy').disabled=status!=='available';
    }
    function renderChallenges(){for(const [id,def] of Object.entries(C.challenges)){const card=$(`infinity-challenge-${id}`);card.hidden=!WIS.Meta.Challenges.challengeVisible(id);if(card.hidden)continue;
      let status;
      if(id==='daluoCultivation'){
        const names={immortal:'仙道',martial:'武道'}, n=I.get(s);
        status='已通关：'+(n.daluoVictories.map(key=>names[key]).join('、')||'无')+(n.daluoPath?'　'+(names[n.daluoPath]?'锁定：'+names[n.daluoPath]:'等待选择体系'):'');
      }else status=`${(def.achievementKey||def.rewardKey)?'本轮完成':'完成'}：${s.challengeCompletions[id]||0}/${def.maxCompletions}${I.isChallengeActive(s,id)?id==='infinityRing'?'　进行中':`　当前 ${context.format(s.activeChallengeElapsedSeconds + (def.deadlineSeconds ? s.meta.challenges.discardedElapsedSeconds || 0 : 0),2)}秒`:''}`;
      text(card.querySelector('.infinity-challenge-status'),status);
      const earned=def.rewardKey?I.rewardUnlocked(s,id):def.achievementKey&&WIS.Meta.Achievements.has(s,def.achievementKey);
      text(card.querySelector('.infinity-challenge-reward'),def.rewardKey
        ? `${earned?'永久奖励已获得':'首次完成奖励'}：${def.rewardDescription}；当前 ×${context.format(I.rapidPointMultiplier(s),4)}`
        : def.achievementKey
        ? earned?'对应成就已获得':`首次完成：${def.rewardDescription}`
        : `奖励：${def.rewardDescription}`);
      const button=card.querySelector('button');text(button,I.isChallengeActive(s,id)?WIS.Meta.Challenges.exitLabel(s,id):((def.achievementKey||def.rewardKey)?earned:s.challengeCompletions[id])?'重复挑战（无额外奖励）':'开启挑战');button.disabled=!I.isChallengeActive(s,id)&&!WIS.Meta.Challenges.challengeStartable(id);}}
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
      up.innerHTML='<h2>无限强化</h2><p id="infinity-points"></p><div class="infinity-branches" id="infinity-branches" role="tablist"></div><div class="infinity-tree" id="infinity-tree"></div><p id="infinity-filter-empty" hidden>本分支强化已全部解锁。</p><p id="infinity-invested"></p><button type="button" id="infinity-respec">重置无限强化并转生</button>';
      for(const [parent,id,key] of [[ordinary,'toggle-upgrade-filter','hideUnlockedUpgrades'],[up,'toggle-infinity-upgrade-filter','hideUnlockedInfinityUpgrades']]){
        const filter=element('button','secondary-button','隐藏已解锁强化');filter.id=id;filter.type='button';filter.setAttribute('aria-pressed','false');parent.prepend(filter);
        filter.addEventListener('click',async()=>{if(context.session)await context.session.preference(key,!s[key]);else s[key]=!s[key];context.saveState();repaint();});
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
      up.insertBefore(back,up.querySelector('#infinity-invested'));
      page.append(tabs,ordinary,up);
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
      $('infinity-respec').addEventListener('click',()=>rebirth(true));
      const root=$('challenge-list'),challengePanel=root.querySelector('[data-catalog-system-group="普通"] > .item-list');
      const infiniteGroup=element('details','upgrade-group catalog-group');infiniteGroup.dataset.catalogSystemGroup='无限';
      const summary=element('summary');summary.innerHTML='<span><b>无限挑战</b><small>按各挑战规则重置进度</small></span>';
      const infinitePanel=element('div','item-list');infiniteGroup.append(summary,infinitePanel);
      challengePanel.closest('details').after(infiniteGroup);
      for(const [id,def] of Object.entries(C.challenges)){const card=element('article','item-row');card.id=`infinity-challenge-${id}`;card.dataset.challengeKey=id;card.dataset.catalogSystem=I.isInfinityChallenge(id)?'无限':'普通';card.hidden=true;
        const info=element('div','item-content'),control=element('div','purchase-control'),button=element('button','primary-button','开启挑战');button.type='button';
        info.append(element('h2','',['trueG1','trueGraham','trueTree3','infinityRing'].includes(id)?def.name:`${I.isInfinityChallenge(id)?'无限挑战':'挑战'}·${def.name}`),element('p','',def.description));
        control.append(element('span','infinity-challenge-status'),element('small','',`目标：${def.targetG?`G${def.targetG}`:def.targetTree?`TREE(${def.targetTree})`:id==='daluoCultivation'?'抵达无限盒子量级':def.targetXiuzhenRealm?'抵达单体宇宙量级':'无限转生后5秒内抵达宇宙结构'}`),element('small','infinity-challenge-reward'),button);
        button.addEventListener('click',()=>{if(I.isChallengeActive(s,id))context.exitChallenge(id);else context.startChallenge(id);});card.append(info,control);(I.isInfinityChallenge(id)?infinitePanel:challengePanel).append(card);}
    }
    return {bind,renderActions,renderUpgrades,renderChallenges,isUpgrades:()=>upgrades};
  }});
}(window.WIS));

