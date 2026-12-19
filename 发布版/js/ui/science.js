(function defineScienceUI(W){
  'use strict';
  const S=W.Cultivation.Science,C=W.Cultivation.ScienceConfig,D=W.Cultivation.ScienceEconomy;
  const R=W.Core.Runtime,B=W.Core.BigNum,H=W.Meta.HighMultiverse;
  const $=id=>document.getElementById(id);
  function create(ctx){
    const actions=ctx.session?ctx.session.facade('science',S):S;
    const high=ctx.session?ctx.session.facade('high',H):H;
    const f=n=>ctx.format(B.BN(String(n)),3);
    const text=ctx.setTextIfChanged;
    let busy=false,page='milestones';
    const locked=()=>busy||ctx.getCatchUpStatus().locked;
    const run=async callback=>{
      if(locked()||!S.active(R.getState()))return;
      busy=true;
      try{await ctx.performSavedAction(callback,()=>{});}
      finally{busy=false;R.call('renderImmediately','cultivation');R.call('renderImmediately','actions');}
    };
    const act=(...args)=>run(()=>actions.perform(R.getState(),...args));
    function el(parent,tag,cls='',label=''){
      const a=document.createElement(tag);a.className=cls;a.textContent=label;parent.append(a);return a;
    }
    function button(root,label,click,cls='secondary-button'){
      const b=el(root,'button',cls,label);b.type='button';b.addEventListener('click',click);return b;
    }
    function item(root,name,desc){
      const row=el(root,'article','item-row sci-row'),body=el(row,'div','item-content');
      const title=el(body,'h2','',name),info=el(body,'p','',desc);
      const hint=el(body,'small','sci-note'),tools=el(row,'div','sci-tools');
      return {row,title,info,hint,tools};
    }
    function catalog(id){
      const root=$(id).querySelector('[data-catalog-system-group="科幻"]');
      root.querySelector('.catalog-empty')?.remove();
      return el(root,'div','item-list');
    }
    function select(root,label,values,change){
      const node=el(root,'select','sci-select');node.setAttribute('aria-label',label);
      values.forEach(([v,t])=>{el(node,'option','',t).value=v;});
      node.addEventListener('change',()=>change(node.value));return node;
    }
    const root=$('science-progress'),daily=$('science-actions');
    const topline=el(root,'div','sci-stats'),balance=el(topline,'strong'),income=el(topline,'span'),status=el(topline,'span');
    const filter=button(topline,'隐藏满级科技和已解锁里程碑',()=>{
      act('set','hideCompleted',S.get(R.getState()).prefs.hideCompleted!==true);
    });
    filter.id='science-hide-completed';
    const nav=el(root,'div','cultivation-tabs sci-tabs'),panels={},tabs={};
    const names={milestones:'里程碑',G:'基因',M:'机械',P:'灵能',auto:'自动化',space:'宇宙工程'};
    for(const [k,label] of Object.entries(names)){
      tabs[k]=button(nav,label,()=>{page=k;render();},'cultivation-tab');
      tabs[k].dataset.sciencePage=k;
      panels[k]=el(root,'section','item-list');panels[k].hidden=k!==page;
    }
    const contract=item(panels.P,'轮回之终末','1 Token · 全局正常收益 ×2，持续 30 个游戏日。到期强制重置。符合普通无限转生条件时正常发点并计次，未达条件不发点、不计次。');
    const sign=button(contract.tools,'签订契约',()=>{
      if(window.confirm('签约后无法撤销。30 个游戏日后将强制无限转生。届时符合普通无限转生条件，正常获得无限点并计一次转生。未达条件仍会重置，不发点、不计次，也不提前解锁无限强化。确认消耗 1 Token 签订契约？'))act('sign',true);
    });
    sign.id='science-contract';
    const dailyList=daily.querySelector('.item-list');
    function device(parent,k,name){
      const row=item(parent,name,'');
      const one=button(row.tools,'升级',()=>act('buy',k),'primary-button');
      one.dataset.scienceBuy=k;
      const batch=button(row.tools,'批购',()=>act('buy',k,true));
      batch.dataset.scienceBatch=k;
      return (s,x,r)=>{
        const cap=k==='acc'?D.cap(x):BigInt(x.acc),max=BigInt(x[k])>=cap;
        text(row.title,name+'  '+f(x[k])+(BigInt(x[k])>cap?'（保留等级）':' / '+f(cap)));
        text(row.info,'独立产量 '+f(r)+' / 秒');
        row.title.title=x[k]+' / '+String(cap);
        const cost=max?null:S.cost(s,x,k);
        const size=D.batchSize(x,k);
        text(batch,cap-BigInt(x[k])>BigInt(size)?'批购 '+size+' 级':'批购');
        batch.title='按余额逐级支付，单次最多 '+size+' 级';
        text(row.hint,max?(k==='acc'?'已满级，可免费扩容':'先提升 Token 累加器'):'下一级 '+f(cost)+' Token');
        one.disabled=batch.disabled=locked()||max||D.cmp(x.token,cost)<0;
      };
    }
    const generators=[['joules','J 生成器'],['power','战力生成器']].map(([k,n])=>device(dailyList,k,n));
    const acc=device(dailyList,'acc','Token 累加器');
    const limit=item(dailyList,'Token 上限器','');
    const expand=button(limit.tools,'免费扩容',()=>act('expand'),'primary-button');
    expand.id='science-expand';
    const mutations=item(panels.G,'基因重构','可补种至 10 枚，正常收集上限 20 枚。');
    const seed=button(mutations.tools,'补种',()=>act('seed'));
    const empty={};
    for(const k of ['G','M','P','space']){
      empty[k]=el(panels[k],'p','sci-milestone-summary','此页科技均已满级。');
      empty[k].hidden=true;
    }
    const research=[],calculators=[];
    for(const [id,name,pre,max,,effect] of C.research){
      const calculator=id[0]==='T';
      const key=panels[id[0]]?id[0]:'space';
      const r=item(calculator?dailyList:panels[key],name,effect);
      r.row.dataset.scienceTech=id;
      const buy=button(r.tools,'研发',()=>act('research',id),'primary-button');
      const pick=button(r.tools,'自动',()=>act('set','selected',id));
      const priority=button(r.tools,'置顶',()=>act('set','priority',id));
      const draw=(s,x)=>{
        if(!calculator&&key!==page)return;
        const n=x.tech[id]||0;
        r.row.hidden=!calculator&&x.prefs.hideCompleted===true&&n===max;
        if(r.row.hidden)return;
        const why=S.reason(s,x,id),fee=D.price(x,id);
        text(r.title,id+' · '+name+'  '+n+'/'+max);
        text(r.hint,[pre.length?'前置 '+pre.join(' + '):'',why,fee?f(fee)+' Token':'',x.funds[id]?'已存 '+f(x.funds[id]):''].filter(Boolean).join(' · '));
        text(buy,n===max?'已满级':n?'升级':'研发');
        buy.disabled=locked()||!!why||D.cmp(x.token,fee)<0;
        pick.hidden=priority.hidden=!S.has(s,2)||n===max;
        text(pick,x.prefs.selected.includes(id)?'自动 ✓':'自动 −');
        priority.disabled=!x.prefs.selected.includes(id);
      };
      (calculator?calculators:research).push(draw);
    }
    const switches=[['M12','ignite','行星发动机'],['M13','drive','戴森群供能'],['M14','foil','二向箔'],['','overclock','热寂生产模式']].map(([id,k,name])=>{
      const r=item(dailyList,name,''),btn=button(r.tools,'切换',()=>act('switch',k));
      return (s,x)=>{
        r.row.hidden=id?!x.tech[id]:s.activeChallenge!=='sciHeat';
        if(r.row.hidden)return;
        const next={...x,[k]:k==='drive'?(x.drive+1)%(x.tech.M13+1):!x[k]};
        btn.disabled=locked()||k==='foil'&&!(x.tech.T1===3&&x.tech.T2===2);
        text(r.title,name+' · '+(k==='drive'?x.drive+' 档':k==='overclock'?S.strategies[+x[k]]:x[k]?'已开启':'已关闭'));
        text(r.info,btn.disabled?'需乘法器和指数器均满级':'切换后 J '+f(S.generators(s,next)[0])+'/秒，Token '+f(S.tokenRate(s,next))+'/秒');
      };
    });
    const perfume=item(panels.P,'香料预知 · 调度','指定目标进度 ×2，其余 ×0.8。');
    const focus=select(perfume.tools,'香料目标',[[-1,'关闭'],[-2,'追踪最低库存'],...C.relics.map((r,i)=>[i,r[0]])],v=>act('switch','focus',+v));
    const toggles=[['joules','自动升级 J',5],['power','自动升级战力',5],['acc','自动升级累加器',6],['expand','自动扩容',10],['wait','等待两台生成器满级',10],['research','自动研发'],['foil','自动择优展开二向箔']].map(([k,n,l])=>{
      const row=item(panels.auto,n,l?'上限器 '+l+' 级开放':'技术奇点解锁');
      const toggle=button(row.tools,'',()=>act('set',k));
      return (s,x)=>{toggle.disabled=locked()||(l?S.level(x)<l:!S.has(s,2));text(toggle,x.prefs.auto[k]?'开启':'关闭');};
    });
    const budget=item(panels.auto,'研发预算','达到上限器 100 级后永久开放。自定义模式可在科技列表置顶目标。');
    const mode=select(budget.tools,'研发策略',S.modes.map((t,i)=>[i,t]),v=>act('set','mode',+v));
    const ratio=el(budget.tools,'input','sci-select');ratio.type='number';ratio.min=0;ratio.max=100;
    ratio.setAttribute('aria-label','研发预算百分比');
    button(budget.tools,'设置比例',()=>act('set','ratio',Number(ratio.value)));
    const stages=item(panels.auto,'分阶段研发','填写未来上限器等级，保存当前策略与比例。');
    const at=el(stages.tools,'input','sci-select');at.inputMode='numeric';at.placeholder='上限器等级';
    button(stages.tools,'保存',()=>act('set','stage',at.value));button(stages.tools,'清除计划',()=>act('set','clearStages'));
    const overview=el(panels.milestones,'div','sci-milestone-summary');
    const summary=el(overview,'span');
    const jump=button(overview,'定位下一项',()=>{
      panels.milestones.querySelector('[data-status="next"]')?.scrollIntoView({block:'center'});
    });
    const milestones=C.milestones.map(([value,kind,desc])=>{
      const n=D.integer(value);
      const early=S.early.findIndex(([target])=>D.integer(target)===n);
      const direct=S.gates.slice(10).indexOf(n);
      return {value,n,kind,desc,early,direct};
    }).sort((a,b)=>a.n<b.n?-1:a.n>b.n?1:0);
    for(const m of milestones){
      const r=item(panels.milestones,'上限器 '+m.value+' 级 · '+m.kind,m.desc);
      r.row.classList.add('sci-milestone');
      r.row.dataset.level=String(m.n);
      m.view=r;
      m.badge=el(r.tools,'span','sci-badge');
    }
    // A direct threshold already bypassed via a permanent early unlock is
    // never the next target. The action card uses this same ordered list.
    const nextMilestone=(x,l)=>milestones.find(m=>m.n>l&&!(m.direct>=0&&x.early[m.direct]));
    function renderMilestones(s,x,l){
      const next=nextMilestone(x,l);
      jump.hidden=!next;
      const [j,p]=S.generators(s,x);
      const auto=x.prefs.auto;
      const on=enabled=>enabled?'已开启':'已关闭';
      text(summary,'当前上限器 '+f(l)+' 级 · '+(next?'下一里程碑 '+next.value+' 级，尚差 '+f(next.n-l)+' 级':'已完成全部里程碑'));
      for(const m of milestones){
        const {n,early,direct,view,badge}=m;
        const reached=l>=n;
        let state=reached?'active':m===next?'next':'locked';
        let label=reached?'已生效':m===next?'下一项':'未达到';
        let detail=reached?'':'尚差 '+f(n-l)+' 级';
        if(early>=0){
          const [,a,b]=S.early[early];
          if(x.early[early]||l>=S.gates[10+early]){
            state='active';label=x.early[early]?'已提前解除':'已直接解除';detail='本轮持续生效';
          }else{
            if(reached){state='pending';label='待产量达标';}
            const progress=(v,t)=>f(v)+' / '+f(t)+(B.gte(v,t)?' ✓':'');
            detail=[detail,'J 秒产 '+progress(j,a),'战力秒产 '+progress(p,b)].filter(Boolean).join(' · ');
          }
        }else if(direct>=0&&x.early[direct]){
          state='active';label='已提前解除';detail='无需再达到此等级';
        }else if(reached&&m.kind==='解除'){
          label='已解除';
        }else if(reached&&m.kind==='功能'){
          label='已解锁';
          if(n===5n)detail='自动升级 · J '+on(auto.joules)+'，战力 '+on(auto.power);
          if(n===6n)detail='自动升级累加器'+on(auto.acc);
          if(n===10n)detail='自动扩容'+on(auto.expand)+(auto.expand&&auto.wait?'，等待两台生成器升满':'');
          if(n===20000n)label=s.activeChallenge==='sciHeat'?'挑战禁用':'已生效';
          if(n===3000000n)label=s.activeChallenge==='sciHeat'?'挑战禁用':x.tech.T2?'已激活':'待激活';
          if(n===100000000n)label=x.acc===x.joules&&x.acc===x.power?'已生效':'待设备同级';
          if(label.startsWith('待')||label==='挑战禁用')state='pending';
        }
        // Reaching an early entry level alone does not remove the softcap.
        view.row.hidden=x.prefs.hideCompleted===true&&(state==='active'||(reached&&early<0));
        if(view.row.dataset.status!==state)view.row.dataset.status=state;
        text(badge,label);text(view.hint,detail);view.hint.hidden=!detail;
      }
    }
    const reserveNote=el(panels.auto,'p','sci-note');
    const universe=item(panels.space,'模拟宇宙','');
    const go=button(universe.tools,'突破',()=>act('universe'));
    const promote=button(universe.tools,'高阶升阶',()=>run(()=>high.promote(R.getState())));
    const treasureList=catalog('treasure-list'),challengeList=catalog('challenge-list');
    // Keep unopened science relics out of startup layout. Later unlocks
    // insert in catalogue order, including when tech paths unlock in reverse.
    const relicRows=[];
    const treasures=C.relics.map(([name,k,source,effect],i)=>{
      return x=>{
        const hidden=!x||!x.tech[k]&&!x.stock[i];
        let r=relicRows[i];
        if(!r){
          if(hidden)return;
          r=relicRows[i]=item(treasureList,name,source+' '+effect);
          r.row.dataset.catalogSystem='科幻';
          r.row.classList.add('treasure-card');
          const next=relicRows.slice(i+1).find(Boolean);
          if(next)treasureList.insertBefore(r.row,next.row);
        }
        W.UI.Treasures.showCard(r.row,hidden);
        if(hidden)return;
        text(r.title,name+' ×'+x.stock[i]+' · 效果按 '+D.effective(x,i)+' 件计算');
        text(r.hint,(x.tech[k]?'进度 ':'暂停 · 需 '+k+'  ')+f(x.progress[i])+' / '+f(S.need(i,x.stock[i])));
      };
    });
    const challenges=C.challenges.map(({id,name,goal,description,rewardDescription})=>{
      const r=item(challengeList,name,description+' '+goal+' 首通奖励 · '+rewardDescription);
      r.row.dataset.challengeKey=id;r.row.hidden=true;
      const btn=button(r.tools,'开始挑战',()=>R.getState().activeChallenge===id?ctx.exitChallenge(id):ctx.startChallenge(id),'primary-button');
      return s=>{
        const playing=s.activeChallenge===id;
        r.row.hidden=!W.Meta.Challenges.challengeVisible(id);
        text(r.hint,playing?'进行中 · 退出保留本轮进度':s.challengeCompletions[id]?'已通关':'尚未通关');
        text(btn,playing?'退出挑战':'开始挑战');btn.disabled=locked()||!playing&&!W.Meta.Challenges.challengeStartable(id);
      };
    });
    function render(){
      const s=R.getState(),x=S.get(s);
      if(!S.active(s)||!x)return;
      const l=S.level(x),rate=S.tokenRate(s,x);
      const hiding=x.prefs.hideCompleted===true;
      filter.disabled=locked();
      filter.setAttribute('aria-pressed',String(hiding));
      text(filter,hiding?'显示全部科技和里程碑':'隐藏满级科技和已解锁里程碑');
      text(balance,f(x.token)+' Token');text(income,'+'+f(rate)+' / 秒');
      text(status,'上限器 '+f(x.limit)+' 级 · 种子 '+x.seeds+' · 基因锁 '+x.locks+' 阶');
      for(const k in panels){
        panels[k].hidden=k!==page;tabs[k].classList.toggle('active',k===page);
        tabs[k].setAttribute('aria-pressed',String(k===page));
      }

      if(page==='G'){
        mutations.row.hidden=!x.tech.G10||l<29n||x.seeds>=10;
        const fee=500000000000000n*2n**BigInt(x.replanted);
        seed.disabled=locked()||D.cmp(x.token,fee)<0;text(seed,'补种 '+f(fee)+' Token');
      }
      if(page==='P'){
        const seconds=Math.ceil(x.remaining);
        text(contract.hint,seconds?'生效中 · 剩余 '+ctx.formatElapsedTime(seconds)+' · 预计清算 '+new Date(Date.now()+seconds*1000).toLocaleString()+'（按 1 倍速）':'必须手动确认，不可撤销、叠加或续期。');
        sign.hidden=!!seconds;sign.disabled=locked()||D.cmp(x.token,1)<0;
        perfume.row.hidden=!x.tech.P05;focus.value=x.focus;
        C.relics.forEach((r,i)=>focus.options[i+2].disabled=!x.tech[r[1]]);
      }
      if(page==='auto'){
        toggles.forEach(fn=>fn(s,x));mode.value=x.prefs.mode;
        if(document.activeElement!==ratio)ratio.value=x.prefs.ratio;
        budget.tools.hidden=!S.has(s,2);stages.row.hidden=l<30000000000n;
        text(budget.hint,'预留 '+f(x.reserved)+' Token · '+x.prefs.ratio+'% · '+S.order(s,x).map(v=>v.id).join(' / '));
        text(reserveNote,(x.prefs.ratio===100?'预算已设为 100%，设备可能停止升级。':'')+
          (x.prefs.mode===4?'自定义顺序 · '+(x.prefs.priority.filter(k=>x.prefs.selected.includes(k)).join(' → ')||'尚未置顶项目'):''));
        text(stages.hint,x.prefs.stages.map(v=>v.limit+' 级 '+S.modes[v.mode]+' '+v.ratio+'%').join(' · '));
      }
      if(page==='milestones')renderMilestones(s,x,l);
      if(page==='space'){
        const U=W.Meta.UniverseCoefficients;
        const stock=U.keys.slice(0,x.universe).map((key,i)=>['N','N²','N^N'][i]+' '+f(U.amount(s,key)));
        if(x.universe>=2&&H.active(s))stock.push(H.symbol(H.get(s).order)+' '+f(H.amount(s)));
        text(universe.hint,stock.join(' · '));
        text(universe.info,['递归宇宙、C1、1e49 Token','C5、N ≥ 1000、1e51 Token','C8、N^99 且系数 ≥ 10、1e58 Token','已达无限盒子'][x.universe]);
        go.hidden=x.universe===3;go.disabled=locked()||!x.tech.E3;
        promote.hidden=x.universe<2;
        if(!promote.hidden){const v=H.preview(s);text(promote,v.toSymbol+' · '+f(v.cost)+' 无限点');promote.disabled=locked()||!v.allowed;}
      }
      for(const draw of research)draw(s,x);
      if(empty[page])empty[page].hidden=!hiding||!!panels[page].querySelector('[data-science-tech]:not([hidden])');
    }
    return {render,renderActions(){
      const s=R.getState(),x=S.get(s);daily.hidden=!S.active(s);
      if(daily.hidden)return;
      const l=S.level(x),rate=S.tokenRate(s,x);
      const rates=S.generators(s,x);generators.forEach((fn,i)=>fn(s,x,rates[i]));
      acc(s,x,rate);
      text(limit.title,'上限器 '+f(l)+' 级 · 下次上限 '+f(D.cap(x)+10n));
      text(limit.info,l<29n?'扩容重置全部设备至 1 级。':l<49n?'扩容保留两台生成器。':'扩容保留全部设备。');
      const next=nextMilestone(x,l);
      const gap=next?next.n-l:0n;
      const eta=Number(gap)/Number(l||1n)*x.age;
      const preview=l>=1000000000000000n&&next?' · 尚差 '+f(gap)+' 级，按本轮平均扩容速度'+(eta>0?'预计还需 '+ctx.formatElapsedTime(Math.ceil(eta)):'暂无法估时'):'';
      text(limit.hint,l===28n&&!x.tech.G02?'本次扩容后基因种子停售。':next?'下一里程碑 '+next.value+' · '+next.desc+preview:'已完成全部里程碑');
      expand.disabled=locked()||BigInt(x.acc)!==D.cap(x);
      switches.forEach(fn=>fn(s,x));
      calculators.forEach(draw=>draw(s,x));
    },renderChallenges:()=>challenges.forEach(fn=>fn(R.getState())),renderTreasures:()=>{
      const x=S.get(R.getState());
      if(x||relicRows.length)treasures.forEach(fn=>fn(x));
    }};
  }
  W.UI.Science=Object.freeze({create});
}(window.WIS));
