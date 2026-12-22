(function defineScienceUI(W){
  'use strict';
  const S=W.Cultivation.Science,C=W.Cultivation.ScienceConfig,D=W.Cultivation.ScienceEconomy;
  const Replay=W.Cultivation.ScienceReplay;
  const R=W.Core.Runtime,B=W.Core.BigNum,H=W.Meta.HighMultiverse;
  const $=id=>document.getElementById(id);
  function create(ctx){
    const actions=ctx.session?ctx.session.facade('science',S):S;
    const f=n=>ctx.format(B.BN(D.project(String(n))),3);
    const text=ctx.setTextIfChanged;
    let busy=false,pendingBatch=null,page='milestones';
    const frozen='现实挑战期间主线暂停';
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
    function showAuto(btn,enabled,label='',available=true){
      const pressed=available&&enabled;
      btn.setAttribute('aria-pressed',String(pressed));
      text(btn,label+(!available?'未解锁':pressed?'已开启':'已关闭'));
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
    function explain(parent,title,guide=false){
      const details=el(parent,'details','sci-explain'+(guide?' sci-guide':''));
      el(details,'summary','',title);
      if(!guide)details.setAttribute('name','science-effect-preview');
      const body=el(details,'span','sci-note');
      return {details,body};
    }
    function estimate(remaining,rate,unit){
      if(!rate||!B.gt(rate,0)||!B.gt(remaining,0))return '';
      const left=B.div(remaining,rate);
      if(unit)return ' · 按单项操作估算，还需约 '+f(B.lt(left,1e12)?Math.ceil(Number(left)):left)+' '+unit;
      const seconds=Number(left);
      const eta=seconds<86400000?ctx.formatElapsedTime(Math.ceil(seconds)):f(B.div(left,86400))+' 天';
      return ' · 约 +'+f(rate)+' 进度/秒，按当前速度还需 '+eta+'（1 倍速）';
    }
    const root=$('science-progress'),daily=$('science-actions');
    const topline=el(root,'div','sci-stats'),balance=el(topline,'strong'),income=el(topline,'span'),status=el(topline,'span');
    const filter=button(topline,'隐藏满级科技和已解锁里程碑',()=>{
      act('set','hideCompleted',Replay.view(R.getState()).prefs.hideCompleted!==true);
    });
    filter.id='science-hide-completed';
    const nav=el(root,'div','cultivation-tabs sci-tabs'),panels={},tabs={};
    const names={milestones:'里程碑',G:'基因',M:'机械',P:'灵能',auto:'自动化',space:'宇宙工程',reality:'现实操纵',laws:'现实改写'};
    for(const [k,label] of Object.entries(names)){
      tabs[k]=button(nav,label,()=>{page=k;render();},'cultivation-tab');
      tabs[k].dataset.sciencePage=k;
      panels[k]=el(root,'section','item-list');panels[k].hidden=k!==page;
    }
    const contract=item(panels.P,'轮回之终末','');
    const terms=tier=>'全局正常收益 ×'+tier.multiplier+'，持续 '+tier.days+' 个游戏日（1 倍速约 '+tier.days*W.Core.Config.calendar.secondsPerDay/3600+' 小时）';
    const earlyEnd='加成包括 J、战力、法力（含吐纳、周天和探寻）、武道兑换、Token 和现实度。免消耗兑换只补足加成后的上限。文明重演副本不享受契约加成。主动无限转生、进入或结束无限挑战会提前结束契约，不触发到期清算。普通挑战保留倒计时。';
    const expiry='到期强制无限转生，沿用「一证永证」的保留规则。符合普通条件时正常发点并计次，未达条件仍重置，不发点、不计次、不提前解锁无限强化。离线到期后，剩余离线时间自动转为等时双倍在线收益。';
    const sign=button(contract.tools,'签订契约',()=>{
      const tier=S.unlockedContract(R.getState());
      if(window.confirm(terms(tier)+'。签约后不可撤销、叠加或续期。'+earlyEnd+expiry+'确认消耗 1 Token 签订契约？'))act('sign',true);
    });
    sign.id='science-contract';
    const dailyList=daily.querySelector('.item-list');
    const guide=explain(daily,'如何升级设备和扩容',true);
    dailyList.parentNode.insertBefore(guide.details,dailyList);
    text(guide.body,'先升级累加器，增加 Token 秒产并提高两台生成器的等级上限。J 生成器和战力生成器分别持续产出 J 和战力。累加器满级后可手动扩容，无需等生成器满级。扩容会提升上限器等级和设备上限，解锁新里程碑。扩容前请查看本次保留与重置的项目。设备按目标等级与当前等级的累计价格之差收费。折扣相同时，批购和逐次升级同价。');
    const preview=(before,after)=>f(before)+' → '+f(after)+'/秒'+(B.gt(before,0)&&!B.eq(before,after)?'（×'+f(B.div(after,before))+'）':'');
    function sciencePreview(s,x,id,n){
      const level=n+1;
      const after={...x,tech:{...x.tech,[id]:level}};
      const notes=['按当前库存预览第 '+level+' 级，未扣除费用'];
      if(id==='T2'){
        const exp=k=>1+(k?.008+.005*k+.001*(x.tech.M10||0)+(x.foil?.004:0):0)+
          (x.reality&&W.Cultivation.RealityModel.view(s,x).law('R02')?.005:0);
        notes.push('指数 '+f(exp(n))+' → '+f(exp(level)));
      }
      const rate=S.previewTokenRate(s,x),future=S.previewTokenRate(s,after);
      if(!B.eq(rate,future)||id[0]==='T')notes.push('Token '+preview(rate,future));
      const current=S.generators(s,x),next=S.generators(s,after);
      for(const i of [0,1])if(!B.eq(current[i],next[i]))notes.push((i?'战力':'J')+' 生成器 '+preview(current[i],next[i]));
      if(notes.length===1)notes.push('当前条件下不会直接改变三台设备的秒产。');
      return notes.join('\n');
    }
    function device(parent,k,name){
      const row=item(parent,name,'');
      const one=button(row.tools,'升级',()=>act('buy',k),'primary-button');
      one.dataset.scienceBuy=k;
      const batch=button(row.tools,'批购',async()=>{
        if(locked())return;
        pendingBatch=k;
        batch.disabled=true;text(batch,'批购中');
        try{await act('buy',k,true);}
        finally{pendingBatch=null;text(batch,'批购');}
      });
      batch.dataset.scienceBatch=k;
      return (s,x,r)=>{
        const cap=k==='acc'?D.cap(x):BigInt(x.acc),max=BigInt(x[k])>=cap;
        text(row.title,name+'  '+f(x[k])+(BigInt(x[k])>cap?'（保留等级）':' / '+f(cap)));
        let info='独立产量 '+f(r)+' / 秒';
        if(k==='acc'&&x.accBatch){
          const b=x.accBatch;
          info+=' · 上次批购 +'+f(BigInt(b.to)-BigInt(b.from))+' 级，支付 '+f(b.paid)+' Token';
          if(b.to.length<=12)info+='（'+b.from+' → '+b.to+'）';
          if(b.resetAt)info+=' · 随后扩容至 '+f(b.resetAt)+' 级，累加器回到 1 级'+(D.cmp(b.cleared,0)>0?'，另清空 '+f(b.cleared)+' Token':'');
          row.info.title=b.from+' → '+b.to+'，支付 '+b.paid+' Token';
        }else row.info.title='';
        text(row.info,info);
        row.title.title=x[k]+' / '+String(cap);
        const cost=max?null:S.cost(s,x,k);
        text(batch,pendingBatch===k?'批购中':'批购');
        batch.title='按累计价差购买到当前余额可负担的最高等级';
        let hint=max?(k==='acc'?!S.expansionRetention(s,x,D.expansion(x).level).generators?'已满级，扩容会清空 Token':S.canExpand(s,x)?'已满级，可免费扩容':'已满级，扩容条件见下方':'先提升 Token 累加器'):'下一级 '+f(cost)+' Token';
        if(!max&&k==='acc'&&BigInt(x.acc)<BigInt(x.old.acc)){
          const pct=D.repurchasePercent(S.level(x));
          if(pct<100n)hint+=' · 重购至 '+f(x.old.acc)+' 级，费用再乘 '+pct+'%（已计入）';
        }
        if(!max&&k==='acc'&&x.prefs.auto.expand&&S.available(s,x,10n)){
          const keep=S.expansionRetention(s,x,D.expansion(x).level);
          if(!keep.acc)hint+=' · 自动扩容时累加器回到 1 级'+(keep.generators?'':'，清空剩余 Token');
        }
        text(row.hint,hint);
        if(x.trial){text(row.info,frozen);text(row.hint,'退出挑战后可继续升级');}
        one.disabled=batch.disabled=locked()||!!x.trial||max||D.cmp(x.token,cost)<0;
      };
    }
    const generators=[['joules','J 生成器'],['power','战力生成器']].map(([k,n])=>device(dailyList,k,n));
    const acc=device(dailyList,'acc','Token 累加器');
    const limit=item(dailyList,'Token 上限器','');
    const expand=button(limit.tools,'免费扩容',()=>act('expand'),'primary-button');
    expand.id='science-expand';
    function seedStatus(x){
      const count='基因种子 '+x.seeds+'/20';
      if(x.seeds===20)return count+'（已集满）';
      return count+(x.tech.G02?' · 培育进度 '+(x.seedProgress??0)+'/2':' · 研发 G02 开始培育');
    }
    const gene=item(panels.G,'基因训练','不消耗 J，不增加战力。手动和自动共用 '+C.geneInterval+' 个游戏秒冷却。');
    const train=button(gene.tools,'训练一次',()=>act('geneTrain'),'primary-button');
    const autoGene=button(gene.tools,'',()=>act('set','gene'));
    train.id='science-gene-train';autoGene.id='science-gene-auto';
    const geneGuide=explain(gene.info.parentNode,'训练规则',true);
    text(geneGuide.body,'训练强度 = (J 生成器独立秒产 ÷ 10) ^ 0.75，不受战力库存惩罚影响。训练可解开基因锁、叠加技能上传，并计入「保持沉默」和「黑暗森林」。始祖病毒按训练前锁阶累计，星兽晶核按强度累计。每种宝物每次最多计入一次基础掉落所需进度，复制和额外奖励照常生效。自动训练离线有效，双倍收益不缩短冷却。');
    function renderGene(s,x){
      gene.row.hidden=!x.tech.G06;
      if(gene.row.hidden)return;
      const isolated=x.replaying||x.trial,auto=!!x.prefs.auto.gene;
      const strength=S.geneStrength(s,x),cooldown=x.geneCooldown||0;
      const reason=x.trial?frozen:x.replaying?'文明重演期间暂停训练':s.activeChallenge==='sciAnswer'?'挑战禁用基因科技':
        !B.gt(strength,0)?'J 生成器停产，训练暂停':'';
      const next=C.geneThresholds[x.locks];
      text(gene.title,'基因训练 · '+(reason?'暂停':'强度 '+f(strength)));
      const tier='基因锁 '+x.locks+'/4 阶'+(next?' · 下一阶需 '+next:'');
      const skill=x.tech.P03?' · 技巧 '+(x.age-x.lastTrain<=(S.won(s,3)?120:60)?x.skill:0)+'/5 层':'';
      text(gene.hint,tier+skill+' · '+(reason||(cooldown?(auto?'下次自动训练 ':'冷却 ')+Math.ceil(cooldown*10)/10+' 秒':'可训练')));
      train.disabled=locked()||!!reason||cooldown>0;
      autoGene.disabled=locked()||!!isolated;
      showAuto(autoGene,auto,'自动');
    }
    const empty={};
    for(const k of ['G','M','P','space']){
      empty[k]=el(panels[k],'p','sci-milestone-summary','此页科技均已满级。');
      empty[k].hidden=true;
    }
    const research=[],calculators=[];
    for(const [id,name,pre,max,,effect] of C.research){
      if(id[0]==='U')continue;
      const calculator=id[0]==='T';
      const key=panels[id[0]]?id[0]:'space';
      const r=item(calculator?dailyList:panels[key],name,effect);
      const check=/^(T[12]|G(0[1-9]|1[0-9]|20)|M(0[12478]|10|1[6789])|P(04|07|09|10|12|13|16|17))$/.test(id)?
        explain(r.info.parentNode,'查看设备产量变化'):null;
      r.row.dataset.scienceTech=id;
      const buy=button(r.tools,'研发',()=>act('research',id),'primary-button');
      if(id==='P04'){
        const eligible=explain(r.info.parentNode,'哪些普通挑战计入加成');
        text(eligible.body,'福、禄、寿、五弊、完全境界、无月、星球压制、太阳之力、银河、黑洞。重复通关同一项不增加种类数。');
      }
      const pick=button(r.tools,'自动',()=>act('set','selected',id));
      const priority=button(r.tools,'置顶',()=>act('set','priority',id));
      const draw=(s,x)=>{
        if(!calculator&&key!==page)return;
        const n=x.tech[id]||0;
        r.row.hidden=!calculator&&x.prefs.hideCompleted===true&&n===max;
        if(r.row.hidden)return;
        const why=S.reason(s,x,id),fee=D.price(x,id);
        if(check){
          check.details.hidden=!!x.trial||!!why;
          if(!check.details.hidden&&check.details.open)text(check.body,sciencePreview(s,x,id,n));
        }
        text(r.title,id+' · '+name+'  '+n+'/'+max);
        let detail='';
        if(id==='G09'||id==='P09'||id==='E1'){
          const count=D.kinds(x);
          detail='已持有 '+count+'/11 种 · '+(n?'当前':'研发后')+
            (id==='G09'?'表达上限 +'+count*64+' 次':id==='P09'?'生成器 +'+count*10+'%':'分形 +'+count*20+'%');
        }
        if(id==='G02')detail=seedStatus(x)+' · 两台生成器 +'+(x.seeds*2)+'%';
        if(id==='G05'&&n){
          const maxExp=256+256*(x.tech.G10||0)+(x.tech.G09?64*D.kinds(x):0)+(x.reality&&W.Cultivation.RealityModel.acquired(x,'G26')?256:0);
          const base=x.reality?W.Cultivation.RealityModel.devices(s,x).base:1.003;
          detail=['joules','power'].map((k,i)=>{
            const times=Math.min(maxExp,Number(x[k])-1);
            return (i?'战力':'J')+' 表达 '+times+'/'+maxExp+' 次，×'+f(base**times);
          }).join(' · ');
        }
        if(id==='G06')detail='已解开 '+x.locks+'/4 阶 · '+(!n?'研发后可进行基因训练':x.locks<4?'下阶需训练强度或锻炼战力达到 '+C.geneThresholds[x.locks]:'全部解开');
        if(id==='P03'&&n)detail='当前技巧 '+(x.age-x.lastTrain<=(S.won(s,3)?120:60)?x.skill:0)+'/5 层';
        if(id==='P16'){
          const min=Math.min(...x.stock.slice(6));
          detail='最低库存 '+f(min)+' 件 · '+(n?'当前':'研发后')+' Token +'+f(.4*min)+'%';
        }
        if(id==='T2'&&n){
          const law=x.reality&&W.Cultivation.RealityModel.view(s,x).law('R02');
          detail='当前指数 '+(1.008+.005*n+.001*(x.tech.M10||0)+(x.foil?.004:0)+(law?.005:0)).toFixed(3);
        }
        if(id==='P04'){
          const count=S.normal(s);
          detail='指定普通挑战 '+count+'/10 种 · 当前 Token +'+count*n+'%'+(n<max?' → 下级 +'+count*(n+1)+'%':'');
        }
        if(id==='P15'){
          const steps=Math.min(12,Math.floor(x.age/3600));
          detail=(n?'当前':'现在研发可得')+' J 和战力 +'+steps*5+'%'+(steps===12?'（已达上限）':' · 距下次提升 '+W.UI.Format.gameRemaining(3600-x.age%3600));
        }
        if(id==='P10')detail='基础科幻挑战 '+S.victories(s)+'/6 种 · '+(n?'当前':'研发后')+' Token +'+S.victories(s)*3+'%';
        if(id==='T1'&&n)detail=x.foil?'二向箔已展开，乘法器暂停':'当前乘法器 ×'+f(1.1**n);
        if(id==='M06')detail='可同时资助 '+(1+n)+' 项 · '+(S.has(s,2)&&x.prefs.auto.research?'按预算分配':'自动研发未开启');
        if(s.activeChallenge==='sciEmpire'&&/^[GMP]/.test(id)){
          const {used,missing}=S.empireSlots(x);
          const warn=!n&&!missing.includes(id)&&missing.length&&8-used<=missing.length;
          detail=[detail,'科技 '+used+'/8',warn?'手动研发将占用 '+missing.join('、')+' 的预留名额':''].filter(Boolean).join(' · ');
        }
        text(r.hint,[detail,pre.length?'前置 '+pre.join(' + '):'',why,fee?f(fee)+' Token':'',x.funds[id]?'已存 '+f(x.funds[id]):''].filter(Boolean).join(' · '));
        text(buy,n===max?'已满级':n?'升级':'研发');
        if(x.trial)text(r.hint,frozen);
        buy.disabled=locked()||!!x.trial||!!why||D.cmp(x.token,fee)<0;
        pick.hidden=priority.hidden=!S.has(s,2)||n===max||!S.known(x,id);
        const selected=x.prefs.selected.includes(id);
        showAuto(pick,selected,'复购');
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
        btn.disabled=locked()||!!x.trial||k==='foil'&&!(x.tech.T1===3&&x.tech.T2===2);
        text(r.title,name+' · '+(k==='drive'?x.drive+' 档':k==='overclock'?S.strategies[+x[k]]:x[k]?'已开启':'已关闭'));
        text(r.info,x.trial?frozen:btn.disabled?'需乘法器和指数器均满级':'切换后 J '+f(S.generators(s,next)[0])+'/秒，Token '+f(S.previewTokenRate(s,next))+'/秒');
      };
    });
    const perfume=item(panels.P,'香料预知 · 调度','指定目标进度 ×2，其余 ×0.8。');
    const focus=select(perfume.tools,'香料目标',[[-1,'关闭'],[-2,'追踪最低库存'],...C.relics.map((r,i)=>[i,r[0]])],v=>act('switch','focus',+v));
    const purchase=item(panels.auto,'设备购买策略','');
    const purchaseSelect=select(purchase.tools,'设备购买策略',C.deviceModes.map((t,i)=>[i,t]),v=>act('set','deviceMode',+v));
    const purchaseNotes=[
      '累加器每升一级就补齐生成器。落后时先补 J，再补战力。',
      '优先提升累加器。开启自动升级的生成器至少跟到累加器的一半，向上取整。累加器满级后再补齐或扩容。',
      '先补等级较低的生成器，两台都追上后再提升累加器。',
      '先单独升满累加器。可自动扩容时立即扩容，暂停等待双满。无法扩容时再补生成器。'
    ];
    const toggles=[['joules','自动升级 J',5],['power','自动升级战力',5],['acc','自动升级累加器',6],['expand','自动扩容',10],['wait','等待两台生成器满级',10],['research','自动研发'],['foil','自动择优展开二向箔']].map(([k,n,l])=>{
      const row=item(panels.auto,n,l?'上限器 '+l+' 级开放':'技术奇点解锁');
      const toggle=button(row.tools,'',()=>act('set',k));
      toggle.dataset.scienceAuto=k;
      return (s,x)=>{
        const available=l?S.available(s,x,BigInt(l)):S.has(s,2);
        if(l)text(row.info,S.retained(s,x,BigInt(l))?'永久保留 · 无人值守':available&&S.level(x)<l?'重建或重演期间可用':'上限器 '+l+' 级开放');
        if(k==='foil'){
          const pending=!x.tech.M14?'等待研发 M14':x.tech.T1!==3||x.tech.T2!==2?'等待乘法器和指数器满级':x.foil?'当前已展开':'当前已收起';
          text(row.info,'技术奇点解锁。研发 M14 且两种算器满级后，自动比较展开与收起时的 Token 秒产，选择更高的一项。');
          text(row.hint,available&&x.prefs.auto.foil?(x.trial?frozen:pending):'');
        }
        const ignored=k==='wait'&&S.deviceMode(s,x)===3;
        toggle.disabled=locked()||!available||ignored;
        showAuto(toggle,!ignored&&x.prefs.auto[k],'',available);
        if(ignored){
          text(row.info,'极限扩容期间暂停等待，切换策略后恢复原设置。');
          text(toggle,'已暂停');
        }
      };
    });
    const rebuild=item(panels.auto,'文明重演加成','常规主线按有效成绩持续增产 Token，突破历史最高后仍生效。离线仅增产，挑战期间暂停。');
    const enable=button(rebuild.tools,'',()=>act('replay','toggle'));
    enable.dataset.scienceAuto='rebuild';
    const discovery=item(panels.auto,'失落帝国 · 指定宝物','基础宝物进度 ×2，现实宝物进度 ×1.5。指定一种已解锁的基础宝物，进度再 ×2。获得后持续生效，可随时更换或取消。');
    const seek=select(discovery.tools,'指定宝物',[[-1,'不指定'],...C.relics.map((r,i)=>[i,r[0]])],v=>act('discovery',+v));
    const budget=item(panels.auto,'研发预算','');
    budget.row.id='science-budget';
    const allocation=el(budget.info.parentNode,'small','sci-note');
    const mode=select(budget.tools,'研发策略',S.modes.map((t,i)=>[i,t]),v=>act('set','mode',+v));
    const percent=el(budget.tools,'label','sci-percent','研发占比');
    const ratio=el(percent,'input','sci-select');
    ratio.type='number';ratio.min=0;ratio.max=100;ratio.required=true;
    ratio.setAttribute('aria-label','研发预算百分比');
    el(percent,'span','','%');
    const applyRatio=button(budget.tools,'设置比例',()=>{
      if(ratio.reportValidity())act('set','ratio',ratio.valueAsNumber);
    });
    ratio.addEventListener('keydown',e=>{if(e.key==='Enter')applyRatio.click();});
    function renderBudget(s,x,rate){
      const p=x.prefs,unlocked=S.has(s,2),share=p.ratio;
      budget.tools.hidden=!unlocked;
      allocation.hidden=!unlocked;
      if(!unlocked){
        text(budget.info,'获得「技术奇点」后开放。只复购曾研发的项目，首次研发需手动。');
        text(budget.hint,'');
        return;
      }
      mode.value=p.mode;
      if(document.activeElement!==ratio&&document.activeElement!==applyRatio)ratio.value=share;
      applyRatio.disabled=locked();
      const active=p.auto.research&&!x.trial;
      const queue=active?S.order(s,x):[];
      text(budget.info,'当前设置 '+share+'% · 有复购目标时，每新增 100 Token，研发预留 '+share+'，其余 '+(100-share)+' 可供设备自动升级。');
      let note;
      if(x.trial)note='现实挑战期间暂停分配 Token。';
      else if(!p.auto.research)note='自动研发已关闭，预留已释放。开启后只复购曾经研发的项目。';
      else if(!share)note='不再新增预留。已有预算仍可复购，关闭自动研发可释放余额。';
      else if(!queue.length){
        const next=x.tech.M09&&S.order(s,x,true)[0];
        note=next?'等待 '+next.id+'，分布式存储最多预留其费用的 '+(25*x.tech.M09)+'%。':'暂无可复购项目，全部收入可用于设备。首次研发需手动。';
      }else{
        note='预计研发 '+f(B.mul(rate,share/100))+' Token/秒 · '+queue.length+' 项'+(queue.length>1?'平分新增预算':'')+' · '+
          queue.map(v=>v.id+' 已存 '+f(x.funds[v.id]||0)+' / '+f(v.cost)).join('，');
        if(share===100)note+='。全部新收入用于研发，设备可能暂停升级。';
      }
      text(budget.hint,note);
      text(allocation,'已预留 '+f(x.reserved)+' Token · 设备可用 '+f(D.sub(x.token,x.reserved))+' Token。手动购买可动用预留，创建单体宇宙只能用未预留的 Token。Hm 单独结算。');
    }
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
      return {value,n,kind,desc,early,direct,benefit:C.retention[n]};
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
    const nextMilestone=(s,x,l)=>milestones.find(m=>m.n>l&&!(m.direct>=0&&x.early[m.direct])&&
      (!m.benefit||m.benefit[2]||!S.retained(s,x,m.n)));
    function renderMilestones(s,x,l){
      const next=nextMilestone(s,x,l);
      jump.hidden=!next;
      const [j,p]=S.generators(s,x);
      const auto=x.prefs.auto;
      const on=enabled=>enabled?'已开启':'已关闭';
      text(summary,'当前上限器 '+f(l)+' 级 · '+(next?'下一里程碑 '+next.value+' 级，尚差 '+f(next.n-l)+' 级':'已完成全部里程碑'));
      for(const m of milestones){
        const {n,early,direct,view,badge}=m;
        const reached=l>=n,kept=m.benefit&&S.retained(s,x,n);
        const mixed=kept&&m.benefit[2];
        const disabled=m.benefit&&S.blocked(s,n);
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
        }else if((reached||kept)&&m.kind==='功能'){
          label='已解锁';
          if(n===5n)detail='自动升级 · J '+on(auto.joules)+'，战力 '+on(auto.power);
          if(n===6n)detail='自动升级累加器'+on(auto.acc);
          if(n===10n)detail='自动扩容'+on(auto.expand)+(auto.expand&&auto.wait&&S.deviceMode(s,x)!==3?'，等待两台生成器升满':'');
          if(n===20000n&&!disabled){
            label='已生效';
            const max=S.won(s,4)?768:512,used=Math.min(Number(x.acc)-1,max);
            const base=(x.tech.M08?1.0015:1.0014)+(S.won(s,4)?.0002:0);
            detail='累乘 '+used+'/'+max+' 次 · 每次 ×'+base.toFixed(4)+' · 合计 ×'+f(base**used);
          }
          if(n===3000000n)label=x.tech.T2?'已激活':'待激活';
          if(n===100000000n)label=x.acc===x.joules&&x.acc===x.power?'已生效':'待设备同级';
          if(label.startsWith('待'))state='pending';
        }
        if(m.benefit){
          const [id,feature]=m.benefit;
          const notes=[];
          if(kept){
            notes.push('永久保留 · '+C.achievements[id][0]+' · '+feature);
            if(mixed)notes.push(mixed+' · '+(reached?'本轮已达到':'本轮 '+m.value+' 级生效'));
            if(n===D.retain&&!reached)notes.push(S.available(s,x,n)?'已触及地表，扩容保留累加器':'本轮尚未触及地表');
            if(!mixed){
              const pending=label.startsWith('待');
              state=pending?'pending':'active';
              if(!disabled&&(pending||label==='已激活'))notes.push(label);
              label='永久保留';
              if(!reached&&detail.startsWith('尚差'))detail='';
            }else if(!reached)label='部分保留';
          }else if(reached&&!disabled)notes.push('本轮生效');
          else if((n===5n||n===6n||n===10n)&&S.available(s,x,n))notes.push('重建或重演期间可用');
          if(disabled){
            notes.push(feature+' · 挑战禁用');
            label='挑战禁用';
            if(m!==next)state='pending';
          }
          if(kept&&mixed&&!reached)detail='';
          detail=[...notes,detail].filter(Boolean).join(' · ');
        }
        view.row.hidden=x.prefs.hideCompleted===true&&state==='active';
        if(view.row.dataset.status!==state)view.row.dataset.status=state;
        text(badge,label);text(view.hint,detail);view.hint.hidden=!detail;
      }
    }
    const reserveNote=el(panels.auto,'p','sci-note');
    const universe=item(panels.space,'模拟宇宙','');
    const go=button(universe.tools,'突破',()=>act('universe'));
    const treasureList=catalog('treasure-list'),challengeList=catalog('challenge-list');
    const replay=item(challengeList,'文明重演','上限器等级即成绩，成绩不封顶。手动结算取更高分，常规主线持续受益，突破历史最高仍有效。重演内 Token 固定 ×10，设备自动化从 0 级可用，仅可复购主线已学科技。主线暂停，终末继续计时，资源不带回。');
    replay.row.dataset.challengeKey=C.replay.id;
    replay.row.dataset.catalogSystem='科幻';
    replay.row.hidden=true;
    const start=button(replay.tools,'从零开始',()=>act('replay','start'),'primary-button');
    const resume=button(replay.tools,'接续重演',()=>act('replay','resume'));
    const finish=button(replay.tools,'结算重演',()=>act('replay','finish'),'primary-button');
    const returnToMain=button(topline,'结算重演',()=>act('replay','finish'),'primary-button');
    returnToMain.hidden=true;
    function rewardText(score){
      const {factor,speed}=Replay.reward(score);
      return 'Token ×'+f(factor)+'，上限器 1.2 亿级起每游戏秒可扩容 '+f(speed)+' 次';
    }
    function replayText(s,x){
      const a=x.rebuild,active=Replay.active(s,x);
      const paused=!a.enabled?'加成已关闭，可在科幻 → 自动化中开启':
        x.replay||x.trial||Replay.locked(s)?'主线加成在挑战中暂停，返回常规主线后恢复':'';
      if(a.best!=='0')return '有效成绩 '+f(a.best)+' 级 · '+(active?'主线持续生效':paused)+' · '+rewardText(a.best);
      const score=a.record==='0'?'暂无有效成绩':'历史最佳仅作记录，本轮暂无有效成绩';
      const guide=score+' · 重演上限器达到 1 级后手动结算，即可获得持续加成';
      if(a.boundary==='0')return a.enabled?guide:guide+' · '+paused;
      const basic=guide+' · 基础重建至 '+f(a.boundary)+' 级前，每级在线前 60 游戏秒 Token ×4';
      return basic+' · '+(paused||(!active?'已达到重建目标':a.spent>=60?'本级加成已用完':'本级剩余 '+Math.ceil(60-a.spent)+' 游戏秒'));
    }
    function renderReplay(s){
      const main=S.get(s),run=main?.replay;
      replay.row.hidden=!S.active(s)||!Replay.unlocked(s);
      if(replay.row.hidden)return;
      const a=main.rebuild,improves=run&&BigInt(run.limit)>BigInt(a.best);
      text(replay.title,run?'文明重演 · 本次 '+f(run.limit)+' 级':'文明重演');
      text(replay.hint,[
        run?'现在结算'+(improves?'可获 '+rewardText(run.limit):a.best==='0'?'无奖励，需先提升上限器':'不会提高有效成绩'):'',
        replayText(s,main),'历史最佳 '+f(a.record)+' 级',
        main.archive?'可接续 '+f(main.archive.limit)+' 级':'',
        '成绩 1.2 亿级时 Token ×100、每游戏秒扩容 32 次。此后成绩每增至 10 倍，倍率加 20、次数加 4，区间内逐步提升。'
      ].filter(Boolean).join(' · '));
      start.hidden=!!run;resume.hidden=!!run||!main.archive;finish.hidden=!run;
      start.disabled=resume.disabled=locked()||!!main.trial||Replay.locked(s);
      finish.disabled=locked();
    }
    const relicRows=[];
    const treasures=C.relics.map(([name,k,source,effect],i)=>{
      return (s,x,rates)=>{
        const hidden=!x||!x.tech[k]&&!x.stock[i];
        let r=relicRows[i];
        if(!r){
          if(hidden)return;
          r=relicRows[i]=item(treasureList,name,'');
          r.row.dataset.catalogSystem='科幻';
          r.row.classList.add('treasure-card');
          const next=relicRows.slice(i+1).find(Boolean)?.row||treasureList.querySelector('[data-reality-relic]');
          if(next)treasureList.insertBefore(r.row,next);
        }
        W.UI.Treasures.showCard(r.row,hidden);
        if(hidden)return;
        const n=x.stock[i],m=D.effective(x,i),multiple=a=>'×'+f(a);
        const value=['每级 +'+5*n+' J/秒','战力生成器 '+multiple(1+.01*n*x.locks),'锻炼 '+multiple(1+.05*n),
          '生成器费用 ÷'+f(1+.0025*n),'点火损失 '+f(30/(1+.2*n))+'%','挑战中 Token '+multiple(1+.005*n),
          'J 生成器 '+multiple(1+(x.tech.P13?.12:.06)*m),'战力生成器 '+multiple(1+(x.tech.P13?.12:.06)*m),
          'Token '+multiple(1+.0025*m),'其他基础科幻宝物进度 '+multiple(1+.03*m),'J、战力 '+multiple(1+.02*m)][i];
        const designated=S.won(s,2)&&x.discovery===i;
        text(r.title,name+' ×'+n+' · '+value+(designated?' · 失落帝国指定':''));
        const formula=effect.replace('0.06m',x.tech.P13?'0.12m':'0.06m').replace('nk','n × k').replace(/([0-9])([nm])/g,'$1 × $2')
          .replace(/(?<![A-Za-z])[nmk](?![A-Za-z])/g,key=>({n:String(n),m:f(m),k:String(x.locks)})[key]);
        text(r.info,'获取 · '+source.replace('k 点',x.locks+' 点')+'　效果 · '+formula+(i>=6?' 按 '+f(m)+' 件生效。':''));
        const waiting=!x.tech[k]?'需 '+k:i===1&&!x.locks?'需要基因锁至少一阶':i===4&&x.tech.T1!==3?'需乘法器满级':i===5&&!x.foil?'请展开二向箔':i===9&&!S.available(s,x,20000n)?(S.blocked(s,20000n)?'挑战禁用':'需上限器 2 万级'):i===10&&!x.tech.T2?'请激活指数器':'';
        const unit=['级 J 生成器','次同阶锻炼','战力（锻炼获得）','级上限器','Token（升级生成器）','','','','','级累加器',''][i];
        const need=S.need(i,n),rate=rates[i];
        const remaining=i===5||i===10?D.progressLeft(x.progress[i],D.timerFee(i,n)):B.sub(need,x.progress[i]);
        const reason=B.lte(remaining,0)?'进度已保留，库存可容纳时随下次获取继续结算':
          x.trial?frozen:!S.active(s)?'科幻未启用':waiting||
          (x.replaying&&(i===1||i===2)?'重演期间暂停锻炼':!rate?'当前无对应产出':'');
        const extra=x.reality?.owned.includes('P27')?' · 额外奖励 '+x.reality.bonus[i]+'/100':'';
        const copies=x.tech.M05?' · 复制进度 '+x.copies[i]+'/5':'';
        text(r.hint,'进度 '+f(x.progress[i])+' / '+f(need)+(reason?' · 暂停 · '+reason:estimate(remaining,rate,unit))+extra+copies);
      };
    });
    const challenges=C.challenges.map(({id,name,goal,description,rewardDescription})=>{
      const r=item(challengeList,name,description+' '+goal+' 首通奖励 · '+rewardDescription);
      r.row.dataset.challengeKey=id;r.row.hidden=true;
      const btn=button(r.tools,'开始挑战',()=>R.getState().activeChallenge===id?ctx.exitChallenge(id):ctx.startChallenge(id),'primary-button');
      return s=>{
        const playing=s.activeChallenge===id;
        r.row.hidden=!W.Meta.Challenges.challengeVisible(id);
        const exit=W.Meta.Challenges.exitLabel(s,id);
        let hint=s.challengeCompletions[id]?'已通关':'尚未通关';
        if(playing){
          const x=S.get(s);
          hint='进行中 · '+(exit==='放弃并恢复'?'放弃可恢复入场前被重置的进度':'入场时未记录恢复点，退出保留本轮进度')+' · 上限器 '+f(x.limit)+' 级';
          if(S.has(s,32)&&S.level(x)<30n)hint+=' · 30 级前 Token ×2';
          if(id==='sciEmpire'){
            const {used,missing}=S.empireSlots(x);
            hint+=' · 科技 '+used+'/8 · 宝物达标 '+S.empireCount(x)+'/3';
            const targets=C.relics.flatMap(([name,key],i)=>{
              const earned=x.empire?.[i]||0,need=S.need(i,0);
              if(!x.tech[key]&&!B.gt(earned,0)&&![6,7,8].includes(i))return [];
              return [name+' '+(D.progressLeft(earned,need)==='0'?'已达标':!x.tech[key]?'待研发 '+key:f(earned)+' / '+f(need))];
            });
            hint+=' · 本次首件进度（独立于库存） · '+targets.join('，');
            if(missing.length)hint+=' · 建议研发 '+missing.join('、');
          }
          if(id==='sciForest')hint+=' · '+(x.trained||x.forestTrained?'锻炼或基因训练已达标':
            x.tech.G06?'基因训练强度 '+f(S.geneStrength(s,x))+' / '+C.forestTarget:'可锻炼或研发 G06 后进行基因训练');
          if(id==='sciAnswer')hint+=' · T2 '+(x.tech.T2?'已激活':'未激活')+' · P14 '+(x.tech.P14?'已研发':'未研发')+' · 信标 '+f(x.signal)+'/1,500（预计 +'+f(S.signalRate(s,x))+'/游戏秒）';
        }
        text(r.hint,hint);
        text(btn,playing?exit:'开始挑战');btn.disabled=locked()||!playing&&!W.Meta.Challenges.challengeStartable(id);
      };
    });
    let drawReality;
    tabs.reality.hidden=tabs.laws.hidden=true;
    function reality(x){
      if(!drawReality&&(x?.reality||x?.spaceStock)){
        drawReality=W.UI.Reality.create({el,item,button,select,text,act,f,explain,estimate,preview,showAuto,locked,panels,tabs,treasureList,challengeList,ctx});
      }
      return drawReality;
    }
    function render(){
      const s=R.getState(),x=Replay.view(s);
      if(!S.active(s)||!x)return;
      returnToMain.hidden=!x.replaying;
      contract.row.hidden=!!x.replaying;
      go.disabled=!!x.replaying;
      const l=S.level(x),rate=S.previewTokenRate(s,x);
      if(!x.reality&&['laws','reality'].includes(page))page='space';
      const hiding=x.prefs.hideCompleted===true;
      filter.disabled=locked();
      filter.setAttribute('aria-pressed',String(hiding));
      text(filter,hiding?'显示全部科技和里程碑':'隐藏满级科技和已解锁里程碑');
      const penalty=S.penalize(s,'token',x.token,B.ONE);
      text(balance,f(x.token)+' Token');text(income,x.trial?frozen:'+'+f(rate)+' / 秒'+(B.lt(penalty,1)?' · 古戈尔惩罚 ×'+f(penalty):''));
      text(status,(x.replaying?'文明重演 · Token ×10 · ':'')+'上限器 '+f(x.limit)+' 级 · '+seedStatus(x)+' · 基因锁 '+x.locks+'/4 阶');
      for(const k in panels){
        panels[k].hidden=k!==page;tabs[k].classList.toggle('active',k===page);
        tabs[k].setAttribute('aria-pressed',String(k===page));
      }

      if(page==='G')renderGene(s,x);
      reality(x)?.(s,x,page);
      if(page==='P'){
        const seconds=Math.ceil(x.remaining),best=S.unlockedContract(s),tier=seconds?S.signedContract(x):best;
        const next=C.contractTiers[best.index+1];
        text(contract.info,'1 Token · '+terms(tier)+'。'+earlyEnd+expiry);
        let hint=seconds?'生效中 · 剩余 '+W.UI.Format.gameRemaining(seconds):'签约时确定期限和倍率，不可撤销、叠加或续期。';
        if(best!==tier)hint+=' · 下次签约可用 '+terms(best);
        else if(next)hint+=' · 下一档「'+C.achievements[next.achievement][0]+'」解锁 '+terms(next);
        text(contract.hint,hint);
        sign.hidden=!!seconds;sign.disabled=locked()||D.cmp(x.token,1)<0;
        perfume.row.hidden=!x.tech.P05;focus.disabled=locked()||!!x.trial;focus.value=x.focus;
        C.relics.forEach((r,i)=>focus.options[i+2].disabled=!x.tech[r[1]]);
      }
      if(page==='auto'){
        const unlocked=S.has(s,31),modeId=S.deviceMode(s,x);
        purchaseSelect.value=modeId;
        purchaseSelect.disabled=locked()||!unlocked||!!x.trial;
        text(purchase.info,!unlocked?'上限器首次达到 10 级，获得「无人值守」后永久开放。':purchaseNotes[modeId]);
        text(purchase.hint,x.trial?frozen:unlocked?'只影响已开启的设备自动化。研发预留的 Token 不参与自动购买。':'');
        toggles.forEach(fn=>fn(s,x));
        renderBudget(s,x,rate);
        rebuild.row.hidden=!Replay.unlocked(s)||!!x.replaying;
        if(!rebuild.row.hidden){
          showAuto(enable,x.rebuild.enabled);
          enable.disabled=locked()||!!x.trial||Replay.locked(s);
          text(rebuild.hint,replayText(s,x));
        }
        discovery.row.hidden=!S.won(s,2);
        if(!discovery.row.hidden){
          seek.value=x.discovery??-1;
          seek.disabled=locked()||!!x.trial;
          C.relics.forEach(([,tech],i)=>seek.options[i+1].disabled=!x.tech[tech]);
          const target=C.relics[x.discovery];
          const pending=target&&!x.tech[target[1]]?' · 指定已暂停，等待研发 '+target[1]:'';
          text(discovery.hint,'已持有 '+D.kinds(x)+'/11 种基础宝物，最终 Token 产量 +'+D.kinds(x)+'%'+pending);
        }
        stages.row.hidden=!S.available(s,x,30000000000n);
        text(reserveNote,S.has(s,2)&&x.prefs.mode===4?'自定义顺序 · '+(x.prefs.priority.filter(k=>x.prefs.selected.includes(k)).join(' → ')||'尚未置顶项目'):'');
        text(stages.hint,x.prefs.stages.map(v=>f(v.limit)+' 级 '+S.modes[v.mode]+' '+v.ratio+'%').join(' · '));
      }
      if(page==='milestones')renderMilestones(s,x,l);
      if(page==='space'){
        const U=W.Meta.UniverseCoefficients;
        const stock=U.keys.slice(0,x.universe).map((key,i)=>['N','N²','N^N'][i]+' '+f(U.amount(s,key)));
        if(x.universe>=2&&H.active(s))stock.push(H.symbol(H.get(s).order)+' '+f(H.amount(s)));
        text(universe.hint,stock.join(' · '));
        const c1=W.Meta.Infinity.has(s,'C1'),free=D.sub(x.token,x.reserved),enough=D.cmp(free,'1e49')>=0;
        const mark=ok=>ok?'✓ ':'尚缺 ';
        universe.info.classList.add('sci-lines');
        text(universe.info,x.replaying?'重演中不能创建单体宇宙。':x.universe?'后续突破、升阶请前往「现实操纵」':
          [mark(x.tech.E3)+'E3 递归宇宙',mark(c1)+'无限强化 C1',
            (enough?'✓ ':'未达标 · ')+'可用 Token '+f(free)+' / 1e49（不含研发预留）',
            '创建时消耗 1e49 Token，开始生产单体系数 N 和现实度 Hm，开放现实设施与后续科技。'].join('\n'));
        go.hidden=x.universe!==0||!!x.replaying;go.disabled=locked()||!x.tech.E3||!c1||!enough;
      }
      for(const draw of research)draw(s,x);
      if(empty[page])empty[page].hidden=!hiding||!!panels[page].querySelector('[data-science-tech]:not([hidden])');
    }
    return {render,renderActions(){
      const s=R.getState(),x=Replay.view(s);daily.hidden=!S.active(s);
      if(daily.hidden)return;
      const l=S.level(x),rate=S.previewTokenRate(s,x);
      const rates=S.generators(s,x);generators.forEach((fn,i)=>fn(s,x,rates[i]));
      acc(s,x,rate);
      const target=D.expansion(x);
      text(limit.title,'上限器 '+f(l)+' → '+f(target.level)+' 级');
      const keep=S.expansionRetention(s,x,target.level);
      text(expand,!keep.generators?'扩容并清零':'免费扩容');
      const ready=!x.trial&&target.level!==l&&S.canExpand(s,x);
      const points=ready?S.seedPoints(x):0;
      limit.info.classList.add('sci-lines');
      text(limit.info,'设备等级上限 '+f(D.cap(x))+' → '+f(target.capacity)+' 级（+'+f(target.capacity-D.cap(x))+'）\n'+(!keep.generators?'清空 Token 和预留，三台设备重置至 1 级。':!keep.acc?'保留 Token、预留和两台生成器，累加器重置至 1 级。':'保留 Token、研发预留和全部设备。')+'\n'+seedStatus(x)+(points?' · 本次扩容 +'+points+' 点':''));
      const next=nextMilestone(s,x,l);
      const gap=next?next.n-l:0n;
      const eta=Number(gap)/Number(l||1n)*x.age;
      const preview=S.available(s,x,1000000000000000n)&&next?' · 尚差 '+f(gap)+' 级，按本轮平均扩容速度'+(l>0n&&eta>0?'预计还需 '+ctx.formatElapsedTime(Math.ceil(eta)):'暂无法估时'):'';
      const hint=next?'下一里程碑 '+next.value+' · '+(next.benefit?.[2]&&S.retained(s,x,next.n)?next.benefit[2]:next.desc)+preview:'已完成全部里程碑';
      const pace=x.replaying?'文明重演 · Token ×10':Replay.active(s,x)?
        (x.rebuild.best==='0'?'基础重建至 '+f(x.rebuild.boundary)+' 级':'文明重演加成')+' · Token ×'+f(Replay.boost(s,x)):'';
      const wait=l>=D.retain?'每游戏秒可扩容 '+f(Replay.speed(s,x))+' 次 · 当前可扩容 '+Math.floor(x.credit??1)+' 次':'';
      const capacity=l>=D.retain?(x.credit??1)>=1:true;
      const reason=!ready&&target.level!==l?(BigInt(x.acc)<D.cap(x)?'累加器升满后可扩容':!capacity?'等待扩容额度':'本挑战已达扩容上限'):'';
      const policy=S.has(s,31)?'购买策略 · '+C.deviceModes[S.deviceMode(s,x)]:'';
      const growth=l>=D.selfGrowth?'自增长 · 每游戏秒 +0.01%（下次 +'+f(l/10000n)+' 级），离线有效':'';
      const percent=l>=D.proportional?'扩容额外增加设备上限 '+f(l/100000n)+' 级（已计入）':'';
      text(limit.hint,[reason,growth,percent,policy,pace,wait,hint].filter(Boolean).join(' · '));
      if(x.trial)text(limit.hint,frozen);
      expand.disabled=locked()||!ready;
      switches.forEach(fn=>fn(s,x));
      calculators.forEach(draw=>draw(s,x));
    },renderChallenges:()=>{renderReplay(R.getState());reality(S.get(R.getState()))?.catalog();challenges.forEach(fn=>fn(R.getState()));},renderTreasures:()=>{
      reality(S.get(R.getState()))?.catalog(true);
      const s=R.getState(),x=Replay.view(s);
      const rates=x&&C.relics.some(([,key])=>x.tech[key])?S.relicPreview(s,x):[];
      if(x||relicRows.length)treasures.forEach(fn=>fn(s,x,rates));
    }};
  }
  W.UI.Science=Object.freeze({create});
}(window.WIS));
