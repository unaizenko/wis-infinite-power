(function defineScienceUI(W){
  'use strict';
  const S=W.Cultivation.Science,C=W.Cultivation.ScienceConfig,D=W.Cultivation.ScienceEconomy;
  const T=W.Cultivation.ScienceTier;
  const Replay=W.Cultivation.ScienceReplay;
  const R=W.Core.Runtime,B=W.Core.BigNum,H=W.Meta.HighMultiverse;
  const $=id=>document.getElementById(id);
  function create(ctx){
    const actions=ctx.session?ctx.session.facade('science',S):S;
    const f=n=>ctx.format(D.projectBalance(W.Cultivation.ScienceLedger.paged(n)?n:String(n)),3);
    const text=ctx.setTextIfChanged,reading=W.UI.Reading;
    function hide(node,value){if(node.hidden!==value)node.hidden=value;}
    function disable(node,value){if(node.disabled!==value)node.disabled=value;}
    function press(node,value){
      const next=String(value);
      if(node.getAttribute('aria-pressed')!==next)node.setAttribute('aria-pressed',next);
    }
    let busy=false,pendingBatch=null,page='milestones',universeRoute=false;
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
    function showAuto(btn,enabled,label=''){
      press(btn,enabled);
      text(btn,label+(enabled?'已开启':'已关闭'));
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
    function estimate(remaining,rate,unit){
      if(!rate||!B.gt(rate,0)||!B.gt(remaining,0))return '';
      const left=B.div(remaining,rate);
      if(unit)return '按单项操作估算，还需约 '+f(B.lt(left,1e12)?Math.ceil(Number(left)):left)+' '+unit;
      return '+'+f(rate)+' 进度/秒 · '+W.UI.Treasures.time(left,f)+'（1 倍速）';
    }
    const root=$('science-progress'),daily=$('science-actions');
    const panels={},tabs={};
    // Use the same requirements for navigation and rows. Prices are checked
    // separately so the next purchase stays visible while saving up for it.
    const researchGroups={G:[],M:[],P:[],E:[]};
    for(const [id] of C.research)researchGroups[id[0]]?.push(id);
    const automation=[['joules','自动升级 J',5n],['power','自动升级战力',5n],['acc','自动升级累加器',6n],
      ['expand','自动扩容',10n],['wait','等待两台生成器满级',10n],['research','自动研发'],['foil','自动择优展开二向箔']];
    const autoAvailable=(s,x,l)=>l?S.available(s,x,l):S.has(s,2);
    function updateTabs(s,x){
      const projects=key=>researchGroups[key].some(id=>x.tech[id]||!S.reason(s,x,id));
      hide(tabs.G,!projects('G'));
      hide(tabs.M,!projects('M'));
      // Signing a contract is available before the first psionic research.
      hide(tabs.P,!!x.replaying&&!projects('P'));
      hide(tabs.space,!universeRoute&&!x.universe&&!projects('E'));
      hide(tabs.auto,!(x.reality||S.has(s,31)||S.won(s,2)||Replay.unlocked(s)&&!x.replaying||
        automation.some(([,,l])=>autoAvailable(s,x,l))||S.available(s,x,30000000000n)));
      const model=W.Cultivation.RealityModel;
      hide(tabs.reality,!x.reality);
      hide(tabs.laws,!x.reality||!model.acquired(x,'P21')&&!model.achieved(s,17));
      if(tabs[page].hidden)page='milestones';
    }
    function tokenRateText(x,rate){
      if(x.trial)return frozen;
      return reading.confirmed('token',' Token')?.text??'预计 +'+reading.amount(rate)+' Token/秒';
    }
    let headerView;
    function mountHeader(){
      const topline=el(root,'div','sci-stats'),flow=el(topline,'div','sci-token-flow');
      const balance=el(flow,'strong'),income=el(flow,'span'),status=el(topline,'span');
      const filter=button(topline,'隐藏满级科技和已解锁里程碑',()=>{
        act('set','hideCompleted',Replay.view(R.getState()).prefs.hideCompleted!==true);
      });
      filter.id='science-hide-completed';
      filter.dataset.uiLink='';
      reading.link(balance,()=>reading.balance('token'));
      reading.link(income,()=>reading.balance('token'));
      reading.link(status,()=>{
        const s=R.getState(),x=Replay.view(s);
        return {title:'科幻进度',lead:'上限器 '+f(x.limit)+' 级',rows:[seedStatus(x),['基因锁',x.locks+'/4 阶'],
          ['累加器等级',f(x.acc)+' / '+f(D.cap(x))]],resources:['token'],refresh:true};
      });
      const nav=el(root,'div','cultivation-tabs sci-tabs');
      const names={milestones:'里程碑',G:'基因',M:'机械',P:'灵能',auto:'自动化',space:'宇宙工程',reality:'现实操纵',laws:'现实改写'};
      for(const [k,label] of Object.entries(names)){
        tabs[k]=button(nav,label,()=>{universeRoute=false;page=k;render();},'cultivation-tab');
        tabs[k].dataset.sciencePage=k;
        // Keep stable targets for research routing, but only attach a tab
        // after its first data pass, including any unlocked reality rows.
        const panel=panels[k]=document.createElement('section');
        panel.className='item-list';
        panel.hidden=k!==page;
      }
      const returnToMain=button(topline,'结算重演',()=>act('replay','finish'),'primary-button');
      returnToMain.hidden=true;
      return (s,x,l,rate)=>{
        updateTabs(s,x);
        nav.classList.toggle('single-row',Object.values(tabs).filter(tab=>!tab.hidden).length<=4);
        nav.classList.toggle('has-reality',!!x.reality);
        hide(returnToMain,!x.replaying);
        const hiding=x.prefs.hideCompleted===true;
        hide(filter,!hiding&&l===0n&&!(x.milestoneLevel>0)&&!x.reality&&!Object.keys(x.tech).length);
        const disabled=locked();
        if(filter.disabled!==disabled)filter.disabled=disabled;
        press(filter,hiding);
        text(filter,hiding?'显示已完成':'隐藏已完成');
        text(balance,quoteValue(x.token)+' Token');
        text(income,tokenRateText(x,rate));
        text(status,x.replaying?'文明重演 · ×'+f(Replay.boost(s,x)):page==='milestones'?'科幻进度':'上限器 '+f(x.limit)+' 级');
        for(const k in panels){
          hide(panels[k],k!==page);
          tabs[k].classList.toggle('active',k===page);
          press(tabs[k],k===page);
        }
      };
    }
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
    const projectedToken=n=>D.projectBalance(String(n));
    const quoteValue=n=>{
      const value=reading.amount(projectedToken(n));
      return value==='0'&&D.cmp(n,0)>0?'< 0.001':value;
    };
    // A tiny shortfall can distinguish a disabled button from a ready one.
    // For a near purchase, preserve the small ledger tail alongside the price.
    const tinyGap=n=>String(n).length<=16&&D.cmp(n,'0.01')<0;
    function deviceLevel(level,cap,raw=level,maximum=cap){
      const current=f(raw),limit=raw===maximum?current:f(maximum);
      if(level>cap)return current+'（保留等级）';
      if(level<cap&&current===limit){
        if(cap<1000000n)return level+' / '+cap;
        return current+' · 差 '+f(D.sub(maximum,raw))+' 级';
      }
      return current+' / '+limit;
    }
    function device(parent,k,name){
      const row=item(parent,name,'');
      row.row.dataset.device=k;
      const meter=el(row.title.parentNode,'progress','device-level');
      row.title.after(meter);
      meter.max=1000;
      meter.setAttribute('aria-hidden','true');
      const unit=k==='acc'?'Token':k==='joules'?'J':'战力';
      reading.link(row.info,()=>{
        const s=R.getState(),x=Replay.view(s),ceiling=k==='acc'?D.cap(x):x.acc;
        const limit=T.active(x)?T.rank(ceiling):BigInt(ceiling);
        const available=D.sub(x.token,x.reserved);
        const level=T.active(x)?T.rank(x[k]):BigInt(x[k]),held=['持有 Token',quoteValue(x.token)];
        const rows=[['等级',deviceLevel(level,limit,x[k],ceiling)],level>limit&&['当前上限',f(ceiling)],
          held,['研发预留',quoteValue(x.reserved)],['未预留',quoteValue(available)]];
        if(level<limit){
          const cost=S.cost(s,x,k);
          rows.push(['下一级',quoteValue(cost)+' Token']);
          if(T.active(x)?!T.canPay(x,x.token,cost):D.cmp(x.token,cost)<0){
            const gap=D.sub(cost,x.token);
            const close=tinyGap(gap)&&D.cmp(cost,1000)<0&&x.token.length<=16;
            if(close)held[1]=x.token;
            const difference=close?cost+' − '+x.token+' = '+gap:
              quoteValue(cost)===held[1]?quoteValue(gap):
              reading.formula([projectedToken(cost),' − ',projectedToken(x.token),' = ',projectedToken(gap)]);
            rows.push(['还差',difference+' Token']);
          }else if(D.cmp(available,cost)<0)rows.push(['本次动用研发预留',quoteValue(D.sub(cost,available))+' Token']);
        }
        if(k==='acc'&&x.accBatch){
          const b=x.accBatch;
          rows.push(['上次批购',b.from+' → '+b.to+' 级'],['已支付',quoteValue(b.paid)+' Token']);
          if(b.resetAt)rows.push('随后扩容至 '+f(b.resetAt)+' 级，累加器回到 1 级。',D.cmp(b.cleared,0)>0&&['另清空',f(b.cleared)+' Token']);
        }
        const posted=k==='acc'&&!x.trial?reading.confirmed('token',' Token'):null;
        if(posted)rows.push(...posted.rows);
        const detail=k==='acc'?tokenSteps(s,x):[];
        if(k!=='acc'&&x.replaying&&!x.trial){
          const inputs=W.UI.SourcePreview.generatorInputs(s,x,k==='joules'?0:1);
          for(const term of inputs)detail.push([term.label,reading.formula(term.parts)]);
        }
        if(k!=='acc')detail.push('生成器等级上限取决于累加器等级。');
        detail.push('批购会升到当前余额和上限允许的最高等级。手动购买可使用研发预留。',
          T.active(x)?'高段设备按 36 位有效数字的刻度升级，累计价格保留 72 位。超出钱包精度的预付款可抵扣后续设备费。':'升级按新旧等级的累计价差收费。折扣相同时，批购与逐次升级同价。');
        if(x.deviceReserve)rows.push(['设备预付余额',f(x.deviceReserve)+' Token']);
        return {title:name,lead:posted?.text??row.info.textContent,rows,detail,
          detailTitle:k==='acc'?'当前产出试算':x.replaying?'计算过程':'升级规则',refresh:true,resources:k==='acc'?['token']:[k,'token'],
          sources:k==='acc'||x.replaying||x.trial?[]:[k==='joules'?'scienceJ':'sciencePower']};
      });
      const one=button(row.tools,'',()=>act('buy',k),'primary-button sci-price');
      el(one,'span','buy-label','升级');
      const price=el(one,'small','buy-cost');
      one.dataset.scienceBuy=k;
      const batch=button(row.tools,'批购',async()=>{
        if(locked())return;
        pendingBatch=k;
        batch.disabled=true;text(batch,'批购中');
        try{await act('buy',k,true);}
        finally{pendingBatch=null;text(batch,'批购');}
      });
      batch.dataset.scienceBatch=k;
      batch.title='按累计价差购买到当前余额可负担的最高等级';
      return (s,x,r,quote)=>{
        const high=T.active(x),ceiling=k==='acc'?D.cap(x):x.acc;
        const cap=high?T.rank(ceiling):BigInt(ceiling),level=high?T.rank(x[k]):BigInt(x[k]),max=level>=cap;
        const maximum=k==='acc'?(x.capacity||String(cap)):x.acc;
        // Keep the numerator exact even when levels exceed Number.MAX_VALUE.
        const fill=cap<=0n?0:max?1000:high?Math.floor(1000*B.toNumber(B.div(D.project(x[k]),D.project(ceiling)))):Number(level*1000n/cap);
        if(!meter.hasAttribute('value')||meter.value!==fill)meter.value=fill;
        text(row.title,name+'  '+deviceLevel(level,cap,x[k],maximum));
        const info=k==='acc'?tokenRateText(x,r)
          :'试算 +'+W.UI.Format.systemValue(r)+' '+unit+'/秒';
        text(row.info,info);
        const b=k==='acc'&&x.accBatch;
        const receipt=b?b.from+' → '+b.to+'，支付 '+b.paid+' Token':'';
        if(row.info.title!==receipt)row.info.title=receipt;
        const levels=x[k]+' / '+maximum;
        if(row.title.title!==levels)row.title.title=levels;
        const cost=max?null:quote(k,level);
        text(batch,pendingBatch===k?'批购中':'批购');
        const missing=!max&&(high?!T.canPay(x,x.token,cost):D.cmp(x.token,cost)<0);
        const label=max||x.trial?'':f(cost)+' Token';
        text(price,label.length>12?'':label?' '+label:'');
        let hint='';
        if(max)hint=k!=='acc'?'先提升 Token 累加器':
          !S.expansionRetention(s,x,D.expansion(x).level).generators?'已满级，扩容会清空 Token':
          S.canExpand(s,x)?'已满级，可免费扩容':'已满级，扩容条件见下方';
        else if(missing){
          const gap=D.sub(cost,x.token);
          hint='还差 '+(tinyGap(gap)?gap:quoteValue(gap))+' Token';
        }
        else if(D.cmp(x.reserved,0)>0)hint=D.cmp(D.sub(x.token,x.reserved),cost)<0?
          '升级会动用研发预留':'批购可能动用研发预留';
        const hints=[label.length>12?'下一级 '+label:'',hint];
        if(!max&&k==='acc'&&D.cmp(x.acc,x.old.acc)<0){
          const pct=D.repurchasePercent(S.level(x));
          if(pct<100n)hints.push('重购至 '+f(x.old.acc)+' 级，费用再乘 '+pct+'%（已计入）');
        }
        if(!max&&k==='acc'&&x.prefs.auto.expand&&S.available(s,x,10n)){
          const keep=S.expansionRetention(s,x,D.expansion(x).level);
          if(!keep.acc)hints.push('自动扩容时累加器回到 1 级'+(keep.generators?'':'，清空剩余 Token'));
        }
        if(b)hints.push('上次批购 +'+f(D.sub(b.to,b.from))+' 级');
        text(row.hint,hints.filter(Boolean).join(' · '));
        if(x.trial){text(row.info,frozen);text(row.hint,'退出挑战后可继续升级');}
        const disabled=locked()||!!x.trial||max||missing;
        disable(one,disabled);
        disable(batch,disabled);
      };
    }
    function seedStatus(x){
      const count='基因种子 '+x.seeds+'/20';
      if(x.seeds===20)return count+'（已集满）';
      return count+(x.tech.G02?' · 培育进度 '+(x.seedProgress??0)+'/2':' · 研发 G02 开始培育');
    }
    // Daily devices and the cultivation tabs have independent lifetimes.
    function mountResearch(key,parent){
      const draws=[];
      for(const [id,name,pre,max,,effect] of C.research){
        if(id[0]==='U')continue;
        const calculator=id[0]==='T';
        const target=calculator?'daily':panels[id[0]]?id[0]:'space';
        if(target!==key)continue;
        const r=item(parent,name,effect);
        const check=/^(T[12]|G(0[1-9]|1[0-9]|20)|M(0[12478]|10|1[6789])|P(04|07|09|10|12|13|16|17))$/.test(id);
        r.row.dataset.scienceTech=id;
        r.row.classList.add('sci-command');
        if(id==='T1')text(r.info,'每级 Token ×1.1');
        else if(id==='T2')text(r.info,'提高基础 Token 产量指数');
        else if(id==='E3')text(r.info,'开放单体宇宙创建。');
        else if(id==='P15')text(r.info,'每 2.5 游戏日 J、战力 +5% · 上限 +60%');
        else if(effect.length>47)text(r.info,effect.split('。')[0]+'。');
        reading.link(r.info,()=>{
          const s=R.getState(),x=Replay.view(s),n=x.tech[id]||0;
          const rows=[effect,pre.length&&['前置',pre.join('、')],['当前等级',n+' / '+max]];
          if(id==='P04')rows.push('计入福、禄、寿、五弊、完全境界、无月、星球压制、太阳之力、银河、黑洞。每种挑战只计一次。');
          if(n<max)rows.push(['研发费用',f(D.price(x,id))+' Token'],['持有',f(x.token)+' Token'],S.reason(s,x,id));
          return {title:id+' · '+name,rows,detail:check&&!x.trial&&!S.reason(s,x,id)?sciencePreview(s,x,id,n).split('\n'):[],
            resources:['token'],refresh:true};
        });
        const buy=button(r.tools,'',()=>act('research',id),'primary-button sci-price');
        const label=el(buy,'span','buy-label'),amount=el(buy,'small','buy-cost');
        const pick=button(r.tools,'自动',()=>act('set','selected',id));
        const priority=button(r.tools,'置顶',()=>act('set','priority',id));
        const draw=(s,x)=>{
          const n=x.tech[id]||0,why=S.reason(s,x,id);
          const slots=s.activeChallenge==='sciEmpire'&&/^[GMP]/.test(id)?S.empireSlots(x):null;
          const showLimit=why==='名额已预留'||(why==='名额已满'&&slots?.missing.includes(id));
          hide(r.row,!n&&!!why&&!showLimit||!calculator&&x.prefs.hideCompleted===true&&n===max);
          if(r.row.hidden)return;
          const fee=D.price(x,id);
          text(r.title,id+' · '+name+'  '+n+'/'+max);
          let detail='';
          if(id==='G09'||id==='P09'||id==='E1'){
            const count=D.kinds(x);
            detail='已持有 '+count+'/11 种 · '+(n?'当前':'研发后')+
              (id==='G09'?'表达上限 +'+count*64+' 次':id==='P09'?'生成器 +'+count*10+'%':'分形 +'+count*20+'%');
          }
          if(id==='G02')detail=seedStatus(x)+' · 两台生成器 +'+(x.seeds*2)+'%';
          if(id==='G05'&&n){
            const maxExp=S.expressionLimit(x);
            const base=x.reality?W.Cultivation.RealityModel.devices(s,x).base:1.003;
            detail=['joules','power'].map((k,i)=>{
              const times=Math.min(maxExp,Number(x[k])-1);
              const more=S.extraExpressions(x,k,maxExp);
              return (i?'战力':'J')+' 表达 '+times+'/'+maxExp+
                (B.gt(more,0)?'，超限 +'+f(more):'')+' 次，×'+f(B.pow(base,B.add(times,more)));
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
            detail='当前指数 '+W.UI.Format.systemValue(1.008+.005*n+.001*(x.tech.M10||0)+(x.foil?.004:0)+(law?.005:0));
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
          if(slots){
            const {used,missing,remaining}=slots;
            const note=missing.length&&remaining>0?'预留给 '+missing.slice(0,remaining).join('、'):
              why==='名额已满'?'可用其他已解锁宝物达标，或退出后重新挑战':'';
            detail=[detail,'科技 '+used+'/8',note].filter(Boolean).join(' · ');
          }
          text(r.hint,[detail,why==='已满级'||why==='名额已预留'?'':why,x.funds[id]?'已存 '+f(x.funds[id]):''].filter(Boolean).join(' · '));
          const price=fee?f(fee)+' Token':'';
          const longPrice=calculator&&price.length>12;
          if(longPrice&&n!==max&&!x.trial)text(r.hint,[detail,why,'消耗 '+price].filter(Boolean).join(' · '));
          text(label,n===max?'已满级':n?'升级':'研发');
          text(amount,n<max&&price&&!longPrice?' '+price:'');
          if(x.trial)text(r.hint,frozen);
          disable(buy,locked()||!!x.trial||!!why||D.cmp(x.token,fee)<0);
          const unavailable=!S.has(s,2)||n===max||!S.known(x,id);
          hide(pick,unavailable);hide(priority,unavailable);
          const selected=x.prefs.selected.includes(id);
          showAuto(pick,selected,'复购');
          disable(priority,!selected);
        };
        draws.push(draw);
      }
      return draws;
    }
    function mountActions(){
      const dailyList=daily.querySelector('.item-list');
      const guide=el(daily.querySelector('summary'),'button','sci-guide reading-link','如何升级设备和扩容');
      guide.type='button';
      reading.link(guide,{title:'升级与扩容',lead:'先升级累加器',rows:[
        '累加器提高 Token 产量，也会提高两台生成器的等级上限。两台生成器分别产出 J 和战力。',
        '累加器满级即可手动扩容，无需等待生成器。扩容会提升上限器等级和设备上限，解锁里程碑。',
        '扩容前请检查卡片上本次清空和保留的项目。',
        '批购会升到余额和上限允许的最高等级。手动购买可以使用研发预留。',
        '设备按目标等级与当前等级的累计价差收费。折扣相同时，批购和逐次升级同价。']});
      const generators=[['joules','J 生成器'],['power','战力生成器']].map(([k,n])=>device(dailyList,k,n));
      const acc=device(dailyList,'acc','Token 累加器');
      const limit=item(dailyList,'Token 上限器','');
      const expand=button(limit.tools,'免费扩容',()=>act('expand'),'primary-button');
      limit.row.classList.add('sci-expansion');
      limit.info.classList.add('sci-lines');
      limit.hint.classList.add('sci-lines');
      const condition=el(limit.info.parentNode,'small','sci-note');
      reading.link(limit.info,()=>{
        const s=R.getState(),x=Replay.view(s);
        if(!x)return {title:'Token 上限器',rows:[]};
        const {title,rows,detail}=expansionInfo(s,x);
        return {title,rows,detailTitle:'扩容规则',detail,resources:['token'],refresh:true};
      });
      expand.id='science-expand';
      const calculators=mountResearch('daily',dailyList);
      const switches=[['M12','ignite','行星发动机'],['M13','drive','戴森群供能'],['M14','foil','二向箔'],['','overclock','热寂生产模式']].map(([id,k,name])=>{
        const r=item(dailyList,name,''),btn=button(r.tools,'切换',()=>act('switch',k));
        return (s,x)=>{
          hide(r.row,id?!x.tech[id]:s.activeChallenge!=='sciHeat');
          if(r.row.hidden)return;
          const next={...x,[k]:k==='drive'?(x.drive+1)%(x.tech.M13+1):!x[k]};
          disable(btn,locked()||!!x.trial||k==='foil'&&!(x.tech.T1===3&&x.tech.T2===2));
          text(r.title,name+' · '+(k==='drive'?x.drive+' 档':k==='overclock'?S.strategies[+x[k]]:x[k]?'已开启':'已关闭'));
          text(r.info,x.trial?frozen:btn.disabled?'需乘法器和指数器均满级':'切换后 J '+f(S.generators(s,next)[0])+'/秒，Token '+f(S.previewTokenRate(s,next))+'/秒');
        };
      });
      // Opening or refreshing the reading may precede the next action-card paint.
      function expansionInfo(s,x){
        const l=S.level(x),target=D.expansion(x);
        const title=(T.active(x)?'高段 · ':'')+'上限器 '+f(x.limit)+' → '+f(target.level)+' 级';
        const keep=S.expansionRetention(s,x,target.level);
        const ready=!x.trial&&target.level!==l&&S.canExpand(s,x);
        const points=ready?S.seedPoints(x):0;
        const delta=T.active(x)?D.sub(target.capacity,D.cap(x)):target.capacity-D.cap(x);
        const currentCapacity=f(x.capacity||D.cap(x)),nextCapacity=f(target.capacity);
        const increase='设备等级上限 '+currentCapacity+' → '+nextCapacity+' 级'+(D.cmp(delta,10)>0?'（+'+f(delta)+'）':'');
        const reset=!keep.generators?'清空 Token 和预留，三台设备重置至 1 级。':!keep.acc?'保留 Token、预留和生成器，累加器回到 1 级。':'保留 Token、预留和全部设备。';
        const next=nextMilestone(s,x,l);
        const gap=next?next.n-l:0n;
        const eta=Number(gap)/Number(l||1n)*x.age;
        const preview=S.available(s,x,1000000000000000n)&&next?' · 尚差 '+f(gap)+' 级，按本轮平均扩容速度'+(l>0n&&eta>0?'预计还需 '+ctx.formatElapsedTime(Math.ceil(eta)):'暂无法估时'):'';
        const hint=next?'下一里程碑 '+next.value+' · '+(next.benefit?.[2]&&S.retained(s,x,next.n)?next.benefit[2]:next.desc)+preview:'已完成全部里程碑';
        const pace=x.replaying?'文明重演 · Token ×'+f(Replay.boost(s,x)):Replay.active(s,x)?
          (x.rebuild.best==='0'?'基础重建':'文明重演加成')+
          (x.reality?' · Token 和 Hm ×':' · Token ×')+f(Replay.boost(s,x)):'';
        const credit=Replay.credit(x)??1;
        const available=typeof credit==='string'?credit.split('.')[0]:Math.floor(credit);
        const wait=l>=D.retain?'每游戏秒可扩容 '+f(Replay.speed(s,x))+' 次 · 当前可扩容 '+(available>Number.MAX_SAFE_INTEGER?f(available):available)+' 次':'';
        const capacity=l<D.retain||available>=1;
        const reason=!ready&&target.level!==l?(D.cmp(x.acc,D.cap(x))<0?'需累加器满级':!capacity?'等待扩容额度':'本挑战已达扩容上限'):'';
        const policy=S.has(s,31)?'购买策略 · '+C.deviceModes[S.deviceMode(s,x)]:'';
        const growth=l>=D.selfGrowth?'自增长 · 每 0.1 游戏秒 +0.01%（下次 +'+f(T.active(x)?T.times(x.limit,'0.0001'):l/10000n)+' 级），离线有效':'';
        const percent=l>=D.proportional?'扩容额外增加设备上限 '+f(T.active(x)?T.times(x.limit,'0.00001'):l/100000n)+' 级（已计入）':'';
        const bonus=points?'本次扩容 +'+points+' 点':'';
        const seed=x.tech.G02&&x.seeds<20?seedStatus(x):'';
        const unlock=l===0n?'开放基因、机械':next&&next.n===target.level?milestoneBrief(next):'';
        const discount=expansionDiscount(x,l);
        const retention=keep.acc?'':keep.generators?'上限器达到 1.2 亿级后，扩容也会保留累加器。':
          '扩容至 30 级起保留 Token、研发预留和两台生成器。获得「无损扩容」可提前保留。';
        const first=l===0n&&!x.trial;
        const rows=x.trial?[frozen]:[
          ['设备等级上限',currentCapacity+' → '+nextCapacity+' 级'],
          first&&['Token 产量','×1.46'], ['累加器',f(x.acc)+' / '+currentCapacity+' 级'],
          reset,reason,first&&unlock];
        const idle=l>=D.retain&&!Replay.locked(s)?'离线也会积累扩容额度，最多保留 1 游戏秒。离线期间不自动购买设备或扩容。':'';
        const detail=x.trial?[]:[discount,retention,seed,bonus,growth,percent,policy,pace,wait,idle,!first&&hint].filter(Boolean);
        const notes=x.trial?'':[reason,unlock,seed,bonus,growth,percent,policy].filter(Boolean).join(' · ');
        return {title,rows,detail,keep,ready,info:increase+(l===0n?' · Token ×1.46':''),hint:x.trial?frozen:reset,notes};
      }
      return (s,x)=>{
        const rate=S.previewTokenRate(s,x);
        // Share only the integral endpoints of this synchronous paint.
        // Manual actions still revalidate against the live wallet.
        let prices;
        const quote=(key,level)=>{
          if(!prices)prices=T.active(x)?D.tierPrices(x,s.activeChallenge==='sciHeat',s):D.batchPrices(x,s.activeChallenge==='sciHeat',s);
          return prices(key,level);
        };
        const rates=S.generators(s,x);generators.forEach((fn,i)=>fn(s,x,rates[i],quote));
        acc(s,x,rate,quote);
        const {title,keep,ready,info,hint,notes}=expansionInfo(s,x);
        text(limit.title,title);
        text(expand,!keep.generators?'扩容并清零':'免费扩容');
        text(limit.info,info);
        text(limit.hint,hint);
        limit.hint.classList.toggle('sci-reset',!keep.acc&&!x.trial);
        text(condition,notes);
        hide(condition,!notes);
        disable(expand,locked()||!ready);
        switches.forEach(fn=>fn(s,x));
        calculators.forEach(draw=>draw(s,x));
      };
    }
    function mountGene(){
      const gene=item(panels.G,'基因训练','不消耗 J，不增加战力。手动和自动共用 '+C.geneInterval+' 个游戏秒冷却。');
      const train=button(gene.tools,'训练一次',()=>act('geneTrain'),'primary-button');
      const autoGene=button(gene.tools,'',()=>act('set','gene'));
      train.id='science-gene-train';autoGene.id='science-gene-auto';
      reading.link(gene.info,()=>{
        const s=R.getState(),x=Replay.view(s),rates=S.engineeringGenerators(s,x);
        const strength=S.geneStrength(s,x,rates);
        return {title:'基因训练',lead:gene.title.textContent,rows:[gene.hint.textContent,gene.info.textContent],
          detail:[B.gt(strength,0)&&['训练强度',reading.formula(['(',rates[0],' ÷ 10)^0.75 = ',strength])],
            '按 J 生成器独立秒产计算。战力库存惩罚不影响强度。',
            '训练可解开基因锁、叠加技能上传，并计入「保持沉默」和「黑暗森林」。',
            '始祖病毒按训练前锁阶累计，星兽晶核按强度累计。每种宝物每次最多计入一次基础掉落所需进度，复制和额外奖励照常生效。',
            '自动训练离线有效，双倍收益不缩短冷却。'],refresh:true};
      });
      function renderGene(s,x){
        hide(gene.row,!x.tech.G06);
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
        disable(train,locked()||!!reason||cooldown>0);
        disable(autoGene,locked()||!!isolated);
        showAuto(autoGene,auto,'自动');
      }
      return renderGene;
    }
    function updateRelicOptions(control,x,offset){
      C.relics.forEach(([,tech],i)=>{
        const option=control.options[i+offset];
        disable(option,!x.tech[tech]);
        hide(option,!x.tech[tech]&&!option.selected);
      });
    }
    function mountPsi(){
      const contract=item(panels.P,'轮回之终末','');
      contract.row.classList.add('sci-contract');
      const terms=tier=>'全局正常收益 ×'+tier.multiplier+'，持续现实 '+tier.hours+' 小时，不受游戏速度影响';
      const earlyEnd='加成包括 J、战力、法力（含吐纳、周天和探寻）、武道兑换、Token 和现实度。分形产出、超分形 G 进度、树构造点和 TREE 超构造进度均按契约倍率提升，可与在线双倍收益相乘。免消耗兑换只补足加成后的上限。文明重演副本不享受契约加成。主动无限转生、进入或结束无限挑战会提前结束契约，不触发到期清算。普通挑战保留倒计时。';
      const expiry='到期强制无限转生，先自动结算进行中的文明重演，再重置全部体系的本轮进度。「一证永证」可保留体系挑战通关记录、文明重演有效成绩和快照。符合普通条件时正常发点并计次，未达条件仍重置，不发点、不计次、不提前解锁无限强化。离线到期后，剩余离线时间自动转为等时双倍在线收益。';
      const resetRules=[...earlyEnd.split('。'),...expiry.split('。')].filter(Boolean);
      const remaining=seconds=>seconds?'生效中 · 剩余 '+W.UI.Format.contractRemaining(seconds):'';
      reading.link(contract.title,()=>{
        const s=R.getState(),x=Replay.view(s);
        const seconds=Math.ceil(x.remaining),best=S.unlockedContract(s),tier=seconds?S.signedContract(x):best;
        const next=C.contractTiers[best.index+1];
        const upgrade=best!==tier?'下次签约可用 '+terms(best):
          next?'下一档「'+C.achievements[next.achievement][0]+'」解锁 '+terms(next):'';
        return {title:'轮回之终末 · 契约条款',lead:terms(tier),refresh:true,
          rows:[['签约消耗','1 Token'],remaining(seconds),'签约时确定期限和倍率。契约不可撤销，生效期间不能重复签约或续期。',upgrade],
          detailTitle:'加成与重置',detail:resetRules};
      },'查看契约的加成、期限与重置范围');
      const warning=$('science-contract-warning');
      const sign=button(contract.tools,'签订契约',()=>{
        const s=R.getState(),tier=S.unlockedContract(s);
        if(warning.open||locked()||!S.canPurchaseAt(s,'perform',['sign',true]))return;
        if(!window.confirm('轮回之终末 · 契约条款\n'+terms(tier)+'。\n签约消耗 1 Token。契约不可撤销，生效期间不能重复签约或续期。到期将强制无限转生。\n'+earlyEnd+'\n继续查看重置清单？'))return;
        const keep=W.Core.Reset.challengePlan(s,'infinity').systems;
        text($('science-contract-challenges'),keep
          ?'已获得「一证永证」，保留体系挑战通关记录、文明重演有效成绩和快照，仍会重置上述进度。'
          :'未获得「一证永证」，将重置体系挑战通关记录（含现实挑战）、文明重演有效成绩和快照。');
        text($('science-contract-summary'),terms(tier)+'。确认后立即扣除 1 Token，签约不可撤销。');
        $('science-contract-accept').onclick=()=>{
          if(!warning.open)return;
          W.UI.Dialog.close(warning);
          const current=R.getState();
          if(locked()||!S.canPurchaseAt(current,'perform',['sign',true])||S.unlockedContract(current)!==tier||
            W.Core.Reset.challengePlan(current,'infinity').systems!==keep){
            R.call('showNotice','签约条件已变化，请重新查看契约。');return;
          }
          act('sign',true);
        };
        W.UI.Dialog.open(warning,sign);
        warning.querySelector('.contract-warning-body').scrollTop=0;
      });
      $('science-contract-cancel').onclick=()=>W.UI.Dialog.close(warning);
      sign.id='science-contract';
      const research=mountResearch('P',panels.P);
      const perfume=item(panels.P,'香料预知 · 调度','指定目标进度 ×2，其余 ×0.8。');
      const focus=select(perfume.tools,'香料目标',[[-1,'关闭'],[-2,'追踪最低库存'],...C.relics.map((r,i)=>[i,r[0]])],v=>act('switch','focus',+v));
      return (s,x)=>{
        hide(contract.row,!!x.replaying);
        const seconds=Math.ceil(x.remaining),best=S.unlockedContract(s),tier=seconds?S.signedContract(x):best;
        const time=remaining(seconds);
        contract.row.classList.toggle('sci-command',!seconds);
        text(contract.info,(seconds?'':'1 Token · ')+'全局正常收益 ×'+tier.multiplier+' · 现实 '+tier.hours+' 小时');
        text(contract.hint,(time?time+'。':'签约不可撤销。')+'到期强制无限转生，重置全部体系本轮进度。');
        hide(contract.tools,!!seconds);
        hide(sign,!!seconds);disable(sign,locked()||!S.canPurchaseAt(s,'perform',['sign',true]));
        hide(perfume.row,!x.tech.P05);disable(focus,locked()||!!x.trial);if(focus.value!==String(x.focus))focus.value=x.focus;
        if(x.tech.P05)updateRelicOptions(focus,x,2);
        for(const draw of research)draw(s,x);
      };
    }
    function mountAuto(){
      function command(name,desc=''){
        const entry=item(panels.auto,name,desc);
        entry.row.classList.add('sci-command');
        return entry;
      }
      const purchase=command('设备购买策略');
      const purchaseSelect=select(purchase.tools,'设备购买策略',C.deviceModes.map((t,i)=>[i,t]),v=>act('set','deviceMode',+v));
      const purchaseNotes=[
        '累加器每升一级就补齐生成器。落后时先补 J，再补战力。',
        '优先提升累加器。开启自动升级的生成器至少跟到累加器的一半，向上取整。累加器满级后再补齐或扩容。',
        '先补等级较低的生成器，两台都追上后再提升累加器。',
        '先单独升满累加器。可自动扩容时立即扩容，暂停等待双满。无法扩容时再补生成器。'
      ];
      const purchaseRule='只影响已开启的设备自动化。研发预留的 Token 不参与自动购买。';
      const foilRule='技术奇点解锁。研发 M14 且两种算器满级后，自动比较展开与收起时的 Token 秒产，选择更高的一项。';
      reading.link(purchase.title,()=>{
        const s=R.getState(),x=Replay.view(s);
        return {title:'设备购买策略',lead:S.has(s,31)?'当前 · '+C.deviceModes[S.deviceMode(s,x)]:purchase.info.textContent,
          rows:[purchaseRule,x.trial&&frozen],detailTitle:'各策略的顺序',
          detail:purchaseNotes.map((note,i)=>[C.deviceModes[i],note]),refresh:true};
      });
      const toggles=automation.map(([k,n,l])=>{
        const row=command(n,l?'上限器 '+l+' 级开放':'技术奇点解锁');
        if(k==='foil'){
          text(row.info,'比较 Token 秒产，取较高值');
          reading.link(row.title,()=>({title:n,lead:foilRule,rows:[row.hint.textContent,toggle.textContent],refresh:true}));
        }
        const toggle=button(row.tools,'',()=>act('set',k));
        toggle.dataset.scienceAuto=k;
        return (s,x)=>{
          const available=autoAvailable(s,x,l);
          hide(row.row,!available);
          if(!available)return;
          if(l)text(row.info,S.retained(s,x,l)?'永久保留 · 无人值守':S.level(x)<l?'重建或重演期间可用':'上限器 '+l+' 级开放');
          if(k==='foil'){
            const pending=!x.tech.M14?'等待研发 M14':x.tech.T1!==3||x.tech.T2!==2?'等待乘法器和指数器满级':x.foil?'当前已展开':'当前已收起';
            text(row.hint,x.prefs.auto.foil?(x.trial?frozen:pending):'');
          }
          const ignored=k==='wait'&&S.deviceMode(s,x)===3;
          disable(toggle,locked()||ignored);
          showAuto(toggle,!ignored&&x.prefs.auto[k]);
          if(ignored){
            text(row.info,'极限扩容期间暂停等待，切换策略后恢复原设置。');
            text(toggle,'已暂停');
          }
        };
      });
      const rebuild=command('文明重演加成');
      reading.link(rebuild.title,()=>({title:'文明重演加成',lead:'有效成绩按同一倍率提高 Token 和 Hm 产量，并加快扩容。暂无有效成绩时，主线与科幻基础挑战的 Token 和 Hm 在线、离线均持续 ×4，不受上限器等级限制。现实挑战只增产 Hm。',rows:[rebuild.hint.textContent],refresh:true}));
      const enable=button(rebuild.tools,'',()=>act('replay','toggle'));
      enable.dataset.scienceAuto='rebuild';
      const discovery=command('失落帝国 · 指定宝物','指定宝物进度再 ×2');
      reading.link(discovery.title,()=>({title:'失落帝国 · 指定宝物',lead:discovery.hint.textContent,refresh:true,
        rows:[['基础宝物','进度 ×2'],['现实宝物','进度 ×1.5'],'可指定一种已解锁的基础宝物，进度再 ×2。获得后持续生效，可随时更换或取消。']}));
      const seek=select(discovery.tools,'指定宝物',[[-1,'不指定'],...C.relics.map((r,i)=>[i,r[0]])],v=>act('discovery',+v));
      const budget=item(panels.auto,'研发预算','');
      budget.row.id='science-budget';
      const allocation=el(budget.info.parentNode,'small','sci-note');
      const spendingRule='手动购买可动用预留，创建单体宇宙只能用未预留的 Token。Hm 单独结算。';
      reading.link(budget.title,()=>{
        const s=R.getState(),x=Replay.view(s);
        return {title:'研发预算',lead:budget.info.textContent,refresh:true,
          rows:[budget.hint.textContent,['持有',quoteValue(x.token)+' Token'],['已预留',quoteValue(x.reserved)+' Token'],
            ['设备可用',reading.formula([projectedToken(x.token),' − ',projectedToken(x.reserved),' = ',projectedToken(D.sub(x.token,x.reserved))])+' Token']],
          detailTitle:'预留与使用',detail:['自动研发只复购曾经研发的项目，首次研发需手动。','有复购目标时，按设置的比例从新增 Token 中预留。已有预算可继续复购，关闭自动研发可释放余额。',spendingRule]};
      });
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
        hide(budget.row,!unlocked);
        if(!unlocked)return;
        mode.value=p.mode;
        if(document.activeElement!==ratio&&document.activeElement!==applyRatio)ratio.value=share;
        disable(applyRatio,locked());
        const active=p.auto.research&&!x.trial;
        const queue=active?S.order(s,x):[];
        text(budget.info,'当前设置 '+share+'% · 复购时每 100 Token 研发预留 '+share+'，其余 '+(100-share)+' 供设备使用');
        let note;
        if(x.trial)note='现实挑战期间暂停分配 Token。';
        else if(!p.auto.research)note='自动研发已关闭，预留已释放。';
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
        text(allocation,'已预留 '+f(x.reserved)+' Token · 设备可用 '+f(D.sub(x.token,x.reserved))+' Token');
      }
      const stages=item(panels.auto,'分阶段研发','填写未来上限器等级，保存当前策略与比例。');
      const at=el(stages.tools,'input','sci-select');at.inputMode='numeric';at.placeholder='上限器等级';
      button(stages.tools,'保存',()=>act('set','stage',at.value));button(stages.tools,'清除计划',()=>act('set','clearStages'));
      const reserveNote=el(panels.auto,'p','sci-note');
      return (s,x,l,rate)=>{
        const unlocked=S.has(s,31),modeId=S.deviceMode(s,x);
        hide(purchase.row,!unlocked);
        if(purchaseSelect.value!==String(modeId))purchaseSelect.value=modeId;
        disable(purchaseSelect,locked()||!unlocked||!!x.trial);
        text(purchase.info,purchaseNotes[modeId].split('。')[0]+'。');
        text(purchase.hint,x.trial?frozen:'');
        toggles.forEach(fn=>fn(s,x));
        renderBudget(s,x,rate);
        hide(rebuild.row,!Replay.unlocked(s)||!!x.replaying);
        if(!rebuild.row.hidden){
          text(rebuild.info,x.trial?'增产挑战内的 Hm':x.rebuild.best==='0'?'基础重建 · 增产 Token 和 Hm':'增产 Token 和 Hm · 加快扩容');
          showAuto(enable,x.rebuild.enabled);
          disable(enable,locked()||!Replay.bonusAllowed(s,x));
          text(rebuild.hint,replayText(s,x));
        }
        hide(discovery.row,!S.won(s,2));
        if(!discovery.row.hidden){
          if(seek.value!==String(x.discovery??-1))seek.value=x.discovery??-1;
          disable(seek,locked()||!!x.trial);
          updateRelicOptions(seek,x,1);
          const target=C.relics[x.discovery];
          const pending=target&&!x.tech[target[1]]?' · 指定已暂停，等待研发 '+target[1]:'';
          text(discovery.hint,'已持有 '+D.kinds(x)+'/11 种基础宝物，最终 Token 产量 +'+D.kinds(x)+'%'+pending);
        }
        hide(stages.row,!S.available(s,x,30000000000n));
        text(reserveNote,S.has(s,2)&&x.prefs.mode===4?'自定义顺序 · '+(x.prefs.priority.filter(k=>x.prefs.selected.includes(k)).join(' → ')||'尚未置顶项目'):'');
        text(stages.hint,x.prefs.stages.map(v=>f(v.limit)+' 级 '+S.modes[v.mode]+' '+v.ratio+'%').join(' · '));
      };
    }
    function mountSpace(){
      const universe=item(panels.space,'模拟宇宙','');
      universe.row.id='science-universe';
      universe.row.classList.add('sci-command');
      const go=button(universe.tools,'创建 · 1e49 Token',()=>act('universe'));
      go.classList.add('sci-price');
      const c1Link=reading.button(universe.tools,'前往 C1',from=>reading.jump(ctx.infinityRoute('C1'),from));
      c1Link.id='science-go-c1';
      reading.link(universe.info,()=>{
        const s=R.getState(),x=Replay.view(s);
        return {title:'创建单体宇宙',lead:universe.info.textContent,rows:[
          ['研发 E3',x.tech.E3?'已完成':'1e48 Token'],['无限强化 C1',W.Meta.Infinity.has(s,'C1')?'已持有':'尚未持有'],
          ['创建费用','1e49 未预留的 Token'],['已预留',f(x.reserved)+' Token'],
          '创建后产出单体系数 N 和现实度 Hm，开放现实设施与后续科技。'],resources:['token'],refresh:true};
      });
      return (s,x)=>{
        hide(universe.row,!x.universe&&!x.tech.E3&&!universeRoute);
        if(universe.row.hidden)return;
        const U=W.Meta.UniverseCoefficients;
        const stock=U.keys.slice(0,x.universe).map((key,i)=>['N','N²','N^N'][i]+' '+f(U.amount(s,key)));
        if(x.universe>=2&&H.active(s))stock.push(H.symbol(H.get(s).order)+' '+f(H.amount(s)));
        text(universe.hint,stock.join(' · '));
        const c1=W.Meta.Infinity.has(s,'C1'),free=D.sub(x.token,x.reserved),enough=D.cmp(free,'1e49')>=0;
        universe.info.classList.add('sci-lines');
        hide(c1Link,c1||!!x.replaying||!!x.universe);
        const unmet=[!x.tech.E3&&'E3 递归宇宙',!c1&&'无限强化 C1'].filter(Boolean);
        text(universe.info,x.replaying?'重演中不能创建单体宇宙。':x.universe?'后续突破与升阶在「现实操纵」中进行。':
          [unmet.length?'需 '+unmet.join('、'):'', '可用 Token '+f(free)+'（不含预留）'].filter(Boolean).join('\n'));
        go.hidden=x.universe!==0||!!x.replaying;go.disabled=locked()||!x.tech.E3||!c1||!enough;
      };
    }
    const milestoneData=C.milestones.map(([value,kind,desc])=>{
      const n=D.integer(value);
      const early=S.early.findIndex(([target])=>D.integer(target)===n);
      const direct=S.gates.slice(10).indexOf(n);
      return {value,n,kind,desc,early,direct,benefit:C.retention[n]};
    }).sort((a,b)=>a.n<b.n?-1:a.n>b.n?1:0);
    // A direct threshold already bypassed via a permanent early unlock is
    // never the next target. The action card uses this same ordered list.
    const nextMilestone=(s,x,l)=>milestoneData.find(m=>m.n>l&&!(m.direct>=0&&x.early[m.direct])&&
      (!m.benefit||m.benefit[2]||!S.retained(s,x,m.n)));
    // Only defer cold layout, never data or controls. Keep the first rows
    // fully measured. Native content-visibility can reveal any scrolled-to
    // row immediately, and a few paints restore exact heights everywhere.
    const warmed=new Set();
    function warmList(key,tailFor){
      if(warmed.has(key)||typeof window.requestAnimationFrame!=='function'||
         !window.matchMedia?.('(max-width: 730px)').matches)return;
      warmed.add(key);
      const tail=tailFor();
      for(const row of tail)row.classList.add('sci-warming');
      function batch(){
        const n=page===key&&!root.hidden?4:tail.length;
        for(const row of tail.splice(0,n))row.classList.remove('sci-warming');
        if(tail.length)window.requestAnimationFrame(batch);
      }
      if(tail.length)window.requestAnimationFrame(()=>window.requestAnimationFrame(batch));
    }
    function expansionDiscount(x,l){
      return l<50n?['旧等级重购',x.tech.M03?'原价的 35%':'原价的 45%']:
        ['设备基础折扣',x.tech.M03?'原价的 95%':'原价的 97%'];
    }
    function milestoneReading(m){
      const s=R.getState(),x=Replay.view(s);
      const title='上限器 '+m.value+' 级 · '+m.kind;
      const rows=m.n===1n?[
        ['开放','基因、机械飞升'],['Token 产量','×1.46'],
        ['初期设备上限','每次扩容 +'+C.capacityTiers[0][1]+' 级'],
        expansionDiscount(x,0n),
        '达到 50 级后改用新的设备折扣。',
        '扩容至 30 级起保留 Token、研发预留和两台生成器。获得「无损扩容」可提前保留。'
      ]:m.desc.split('。').filter(Boolean).map(t=>t+'。');
      return {title,lead:m.label,rows:[m.detail,...rows],resources:['token'],refresh:true};
    }
    function milestoneBrief(m){
      if(m.n===1n)return 'Token ×1.46 · 开放基因、机械';
      if(m.n===2n)return 'Token ×上限器等级 · 开放乘法器';
      if(m.n===3n)return '解除爆墙的 J 和战力软上限';
      if(m.n===4n)return '生成器产量 ×上限器等级';
      if(m.n===5n)return '开放两台生成器自动升级';
      if(m.n===6n)return '开放累加器自动升级';
      if(m.n===10n)return '开放自动扩容';
      if(m.n===30n)return '扩容保留 Token、预留和生成器';
      if(m.n===50n)return '地表前扩容提速，设备降价';
      if(m.n===100000000n)return '三台设备同级时，同步倍率 +0.15';
      const sentence=m.desc.split(/[。；]/)[0];
      return sentence.length<=40?sentence:m.kind+' · 查看效果';
    }
    function mountMilestones(){
      // Keep DOM references out of the list read by daily actions.
      const milestones=milestoneData.map(m=>({...m}));
      const overview=el(panels.milestones,'div','sci-milestone-summary');
      const summary=el(overview,'span');
      let full=false;
      // Move the target and pending conditions ahead of completed rewards.
      // Keep DOM, keyboard order and visual order in sync on both list modes.
      function orderRows(){
        const rank=m=>m.status==='next'?0:m.status==='pending'?1:m.status==='active'?3:2;
        const order=full?milestones:milestones.slice().sort((a,b)=>rank(a)-rank(b));
        let before=overview;
        for(const m of order){
          if(before.nextElementSibling!==m.view.row)before.after(m.view.row);
          before=m.view.row;
        }
      }
      const toDevice=reading.button(overview,'前往累加器',from=>reading.jump({
        page:'actions',tab:'ordinary-actions',label:'Token 累加器',selector:'#science-actions [data-device="acc"]',
        reveal(){
          const group=daily.querySelector('details'),open=group.open;
          group.open=true;
          return ()=>{group.open=open;};
        }
      },from));
      const more=reading.button(overview,'完整里程碑',()=>{full=!full;render();});
      const jump=reading.button(overview,'定位下一项',()=>{
        panels.milestones.querySelector('[data-status="next"]')?.scrollIntoView({block:'center'});
      });
      for(const m of milestones){
        const r=item(panels.milestones,'上限器 '+m.value+' 级 · '+m.kind,m.desc);
        r.row.classList.add('sci-milestone');
        r.row.dataset.level=String(m.n);
        m.view=r;
        m.brief=milestoneBrief(m);
        m.badge=el(r.tools,'span','sci-badge');
        reading.link(r.title,()=>milestoneReading(m));
      }
      function renderMilestones(s,x,l){
        const next=nextMilestone(s,x,l);
        hide(jump,!full||!next);
        hide(toDevice,!!x.trial);
        text(more,full?'精简里程碑':'完整里程碑');
        press(more,full);
        let orderChanged=false;
        let rates;
        const auto=x.prefs.auto;
        const on=enabled=>enabled?'已开启':'已关闭';
        text(summary,next?'上限器 '+f(l)+' → '+next.value+' 级':'上限器 '+f(l)+' 级 · 已完成');
        for(const m of milestones){
          const {n,early,direct,view,badge}=m;
          const reached=l>=n,kept=m.benefit&&S.retained(s,x,n);
          const mixed=kept&&m.benefit[2];
          const disabled=m.benefit&&S.blocked(s,n);
          let state=reached?'active':m.n===next?.n?'next':'locked';
          let label=reached?'已生效':m.n===next?.n?'下一项':'未达到';
          // Only the formatted distance depends solely on the two levels.
          // Re-evaluate retention, generator progress and automation every time.
          if(!reached&&m.distanceLevel!==l){
            m.distanceText='尚差 '+f(n-l)+' 级';
            m.distanceLevel=l;
          }
          let detail=reached?'':m.distanceText;
          if(early>=0){
            const [,a,b]=S.early[early];
            if(x.early[early]||l>=S.gates[10+early]){
              state='active';label=x.early[early]?'已提前解除':'已直接解除';detail='本轮持续生效';
            }else{
              if(reached){state='pending';label='待产量达标';}
              if(!rates)rates=S.engineeringGenerators(s,x).map(value=>({value,label:f(value)}));
              if(!m.targets)m.targets=[f(a),f(b)];
              const progress=(i,t)=>rates[i].label+' / '+m.targets[i]+(B.gte(rates[i].value,t)?' ✓':'');
              detail=[detail,'计入 J 秒产 '+progress(0,a),'计入战力秒产 '+progress(1,b)].filter(Boolean).join(' · ');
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
              detail='累乘 '+used+'/'+max+' 次 · 每次 ×'+reading.factor(base)+' · 合计 ×'+reading.factor(base**used);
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
              if((reached||kept)&&m.n!==next?.n)state='pending';
            }
            if(kept&&mixed&&!reached)detail='';
            detail=[...notes,detail].filter(Boolean).join(' · ');
          }
          // These nodes belong only to this card. Compare the finished display
          // values, so a new snapshot need not read every unchanged DOM subtree.
          const last=m===milestones[milestones.length-1];
          const hidden=!!(x.prefs.hideCompleted===true&&state==='active'||!full&&state==='locked'&&!kept);
          const small=!full&&state==='active'&&reached;
          if(m.hidden===hidden&&m.status===state&&m.label===label&&m.detail===detail&&m.small===small&&m.full===full)continue;
          if(m.full!==full||m.status!==state)orderChanged=true;
          m.full=full;
          const near=!full&&state==='locked'&&!last&&!kept;
          view.row.classList.toggle('sci-near',near);
          const kind=last?'自增长':m.kind;
          text(view.title,(full||last?'上限器 ':'')+m.value+' 级'+(near||!full&&!small&&m.brief.startsWith(kind)?'':' · '+kind));
          text(view.info,full&&m.n!==1n?m.desc:m.brief);
          if(m.small!==small)view.row.classList.toggle('sci-compact',small);
          m.small=small;
          hide(view.row,hidden);
          if(view.row.dataset.status!==state)view.row.dataset.status=state;
          text(badge,label);hide(badge,!full&&label==='未达到'&&!last);
          // The title already opens the full reward. Keep the retention source
          // and the current run's restrictions alongside its short effect.
          let visibleDetail=detail;
          if(!full&&kept&&detail.length>36){
            visibleDetail=detail.replace(' · '+m.benefit[1],'');
            if(mixed)visibleDetail=visibleDetail.replace(' · '+mixed,'');
          }
          text(view.hint,visibleDetail);hide(view.hint,!visibleDetail||!full&&visibleDetail===m.distanceText);
          m.hidden=hidden;m.status=state;m.label=label;m.detail=detail;
        }
        if(orderChanged)orderRows();
        // Spread the cold typesetting of distant locked rows across a few paints.
        // Only plain locked rows qualify. Unlocks, the target, and retained bonuses
        // are always laid out immediately, including on a filter change.
        warmList('milestones',()=>milestones.slice(8)
          .filter(m=>m.status==='locked'&&!m.benefit&&!m.hidden).map(m=>m.view.row));
      }
      return renderMilestones;
    }
    const views=new Map();
    let dailyView;
    function mountTab(key){
      if(key==='milestones')return mountMilestones();
      if(key==='auto')return mountAuto();
      if(key==='reality'||key==='laws')return ()=>{};
      const panel=panels[key],gene=key==='G'?mountGene():null;
      const empty=el(panel,'p','sci-milestone-summary','当前没有可研发的项目。');
      const draws=key==='P'?[mountPsi()]:mountResearch(key,panel);
      const space=key==='space'?mountSpace():null;
      return (s,x)=>{
        gene?.(s,x);
        space?.(s,x);
        for(const draw of draws)draw(s,x);
        return empty;
      };
    }
    const treasureList=catalog('treasure-list'),challengeList=catalog('challenge-list');
    function rewardText(score,tier=false){
      const {factor,speed:raw}=Replay.reward(score);
      const speed=tier||T.compact(score)?Replay.adjustedSpeed(raw):raw;
      return 'Token ×'+f(factor)+'，Hm ×'+f(factor)+'，上限器 1.2 亿级起每游戏秒可扩容 '+f(speed)+' 次';
    }
    function replayText(s,x){
      const a=x.rebuild,active=Replay.active(s,x);
      if(x.trial&&a.best!=='0'){
        const factor=Replay.hmFactor(s,x);
        const status=factor>1?'现实挑战中生效 · Hm ×'+f(factor):
          !a.enabled?'加成已关闭，可在科幻 → 自动化中开启':'当前挑战暂停加成';
        return '有效成绩 '+f(a.best)+' 级 · '+status+' · 退出挑战后可重演';
      }
      const paused=Replay.locked(s)&&!Replay.bonusAllowed(s,x)?(s.meta.infinity.ringChallengeActive?'圆环之理期间无法重演，加成暂停':'其他挑战中暂停加成，结束后可重演'):
        !a.enabled?'加成已关闭，可在科幻 → 自动化中开启':
        x.replay?'重演期间主线加成暂停':'';
      const status=active?(s.activeChallenge?'科幻挑战中生效':'主线持续生效'):paused;
      if(a.best!=='0')return '有效成绩 '+f(a.best)+' 级 · '+status+' · '+rewardText(a.best,x.tier===1);
      const score=a.record==='0'?'暂无有效成绩':'历史最佳仅作记录，本轮暂无有效成绩';
      const guide=score+' · 成绩不封顶，重演上限器达到 1 级后手动结算，改用成绩倍率';
      if(!Replay.bonusAllowed(s,x)||s.meta.infinity.daluoPath&&!s.activeChallenge&&!x.trial)
        return paused&&!x.replay?guide+' · '+paused:guide;
      const resource=x.trial?'Hm':x.reality?'Token 和 Hm':'Token';
      const basic='基础重建 · '+resource+' ×4';
      const effect=paused||'在线与离线持续生效';
      return basic+' · '+effect+' · '+(x.trial||s.activeChallenge?'结束挑战后可重演':guide);
    }
    const relicRows=[];
    const treasures=C.relics.map(([name,k,source,effect],i)=>{
      return (s,x,rates)=>{
        const hidden=!x||!x.tech[k]&&!x.stock[i];
        let r=relicRows[i];
        if(!r){
          if(hidden)return;
          r=relicRows[i]=W.UI.Treasures.createCard(treasureList,'科幻',name);
          const next=relicRows.slice(i+1).find(Boolean)?.row||treasureList.querySelector('[data-reality-relic]');
          if(next)treasureList.insertBefore(r.row,next);
        }
        if(!W.UI.Treasures.showCard(r.row,hidden))return;
        const n=x.stock[i],m=D.effective(x,i),multiple=a=>'×'+f(a);
        const value=['J 生成器每级 +'+f(5*n)+' J/秒','战力生成器 '+multiple(1+.01*n*x.locks),'锻炼获得的战力 '+multiple(1+.05*n),
          '生成器费用 ÷'+f(1+.0025*n),'点火损失 '+f(30/(1+.2*n))+'%','挑战中 Token '+multiple(1+.005*n),
          'J 生成器 '+multiple(1+(x.tech.P13?.12:.06)*m),'战力生成器 '+multiple(1+(x.tech.P13?.12:.06)*m),
          'Token '+multiple(1+.0025*m),'其他基础科幻宝物进度 '+multiple(1+.03*m),'J、战力 '+multiple(1+.02*m)][i];
        const designated=S.won(s,2)&&x.discovery===i;
        const total=value+(designated?' · 失落帝国指定':'');
        const formula=effect.replace('0.06m',x.tech.P13?'0.12m':'0.06m').replace('nk','n × k').replace(/([0-9])([nm])/g,'$1 × $2')
          .replace(/(?<![A-Za-z])[nmk](?![A-Za-z])/g,key=>({n:String(n),m:f(m),k:String(x.locks)})[key]);
        const rule=formula+(i>=6?' 按 '+f(m)+' 件生效。':'');
        const waiting=!x.tech[k]?'需 '+k:i===1&&!x.locks?'需要基因锁至少一阶':i===4&&x.tech.T1!==3?'需乘法器满级':i===5&&!x.foil?'请展开二向箔':i===9&&!S.available(s,x,20000n)?(S.blocked(s,20000n)?'挑战禁用':'需上限器 20k 级'):i===10&&!x.tech.T2?'请激活指数器':'';
        const unit=['级 J 生成器','次同阶锻炼','战力（锻炼获得）','级上限器','Token（升级生成器）','','','','','级累加器',''][i];
        const need=S.need(i,n),rate=rates[i];
        const remaining=i===5||i===10?D.progressLeft(x.progress[i],D.timerFee(i,n)):B.sub(need,x.progress[i]);
        const reason=B.lte(remaining,0)?'进度已保留，库存可容纳时随下次获取继续结算':
          x.trial?frozen:!S.active(s)?'科幻未启用':waiting||
          (x.replaying&&(i===1||i===2)?'重演期间暂停锻炼':!rate?'当前无对应产出':'');
        const extra=x.reality?.owned.includes('P27')?'额外奖励 '+x.reality.bonus[i]+'/100':'';
        const copies=x.tech.M05?'复制进度 '+x.copies[i]+'/5':'';
        const status=reason?'暂停：'+reason:estimate(remaining,rate,unit);
        W.UI.Treasures.renderCard(r,{count:n,effect:total,source:source.replace('k 点',x.locks+' 点'),
          progress:x.progress[i],demand:need,remainingPositive:B.gt(remaining,0),status,detail:[rule,extra,copies].filter(Boolean).join('\n')},f);
      };
    });
    let challengeView;
    function mountChallenges(){
      const replay=item(challengeList,'文明重演','主线暂停，终末照常倒计时。资源不带回。');
      reading.link(replay.info,()=>{
        const s=R.getState(),main=S.get(s),a=main.rebuild;
        return {title:'文明重演',lead:replay.info.textContent,rows:[replayText(s,main),['历史最佳',f(a.record)+' 级'],
          '上限器等级即成绩。可手动结算，无限转生前也会自动结算，取更高分。常规主线、科幻大罗和六项科幻基础挑战的 Token 与 Hm 按同一倍率增产。七项现实挑战只增产 Hm。基础挑战和现实挑战中不能开始或接续重演。',
          '重演内 Token 基础 ×10，超过 1e21 级后，倍率为 10 ×（副本上限器等级 ÷ 1e21）^0.14342（指数近似值）。设备自动化从 0 级可用，仅可复购主线已学科技。',
          '副本上限器达到 1.2 亿、1e12、1e21 级时，每游戏秒分别可扩容 1、2、4 次。超过 1e21 级后，副本等级每增至 10 倍，扩容速度再乘 1.08，区间内连续增长。',
          '主线和重演副本离线时也会积累扩容额度。手动与自动扩容共用，闲置额度最多保留 1 游戏秒。重演期间只有副本积累，离线时不自动扩容。',
          '成绩 1.2 亿级时 Token 和 Hm 均为 ×100，每游戏秒可扩容 32 次。此后至 1e21 级，成绩每增至 10 倍，产量倍率加 20，每游戏秒的扩容额度加 4 次。',
          '超过 1e21 级后，成绩每增至 10 倍，Token 和 Hm 的产量倍率与基础扩容速度都再乘 1.08。上限器进入 15,000 位高段或已结算高段成绩后，每游戏秒 5 万次以上的扩容增速逐渐放缓，趋近 10 万次。等级继续增长。'],refresh:true};
      });
      replay.row.dataset.challengeKey=C.replay.id;
      replay.row.dataset.catalogSystem='科幻';
      replay.row.hidden=true;
      const start=button(replay.tools,'从零开始',()=>act('replay','start'),'primary-button');
      const resume=button(replay.tools,'接续重演',()=>act('replay','resume'));
      const finish=button(replay.tools,'结算重演',()=>act('replay','finish'),'primary-button');
      function renderReplay(s){
        const main=S.get(s),run=main?.replay;
        replay.row.hidden=!S.active(s)||!Replay.unlocked(s);
        if(replay.row.hidden)return;
        const a=main.rebuild,improves=run&&D.cmp(run.limit,a.best)>0;
        text(replay.title,run?'文明重演 · 本次 '+f(run.limit)+' 级':'文明重演');
        text(replay.hint,[
          run&&S.level(run)>=D.retain?'副本每游戏秒可扩容 '+f(Replay.speed(s,run))+' 次':'',
          run?'现在结算'+(improves?'可获 '+rewardText(run.limit,main.tier===1):a.best==='0'?'无奖励，需先提升上限器':'不会提高有效成绩'):'',
          s.meta.infinity.daluoPath==='science'?'大罗兼修中，以本轮结算的成绩加成':'',
          replayText(s,main),
          main.archive?'可接续 '+f(main.archive.limit)+' 级':'',
          run?'无限转生前自动结算':''
        ].filter(Boolean).join(' · '));
        start.hidden=!!run;resume.hidden=!!run||!main.archive;finish.hidden=!run;
        start.disabled=resume.disabled=locked()||!!main.trial||Replay.locked(s)||W.Cultivation.Adventurer?.inHeart(s);
        finish.disabled=locked();
      }
      // The original descriptions remain the source of the full rules.
      const brief={
        sciBrain:['上限器 50 级 · 三台设备满级','生成器停产','生成器 ×1.5，重购再减 10%'],
        sciRevolt:['上限器 1.2k 级','机械仅限晶体管、复用电路','Token ×1.15，50 级起累加器减价 10%'],
        sciEmpire:['上限器 20k 级 · 本轮 3 种宝物攒够首件','飞升科技限 8 种','基础宝物进度 ×2，现实宝物 ×1.5'],
        sciForest:['上限器 550k 级 · 单次锻炼或基因训练达 '+C.forestTarget,'自动战力停产','科幻锻炼 ×2，技能上传 120 秒'],
        sciHeat:['上限器 3M 级','禁用三种算器','累乘器每次倍率 +0.0002'],
        sciAnswer:['上限器 3M 级 · T2、P14、1.5k 信标','禁用基因、机械','J 和战力 ×1.2，解锁超越轮回']
      };
      const challenges=C.challenges.map(({id,name,goal,description,rewardDescription})=>{
        const [target,rule,bonus]=brief[id]||[goal,description,rewardDescription];
        const r=item(challengeList,name,'目标 · '+target);
        el(r.hint.parentNode,'small','challenge-rule',rule);
        el(r.hint.parentNode,'small','challenge-prize','首通 · '+bonus);
        let progress;
        reading.challenge(r.title,()=>({target:goal,rule:description,reward:rewardDescription,
          status:progress,notes:['入场重置行动、强化与体系进度。']}));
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
            const factor=Replay.boost(s,x);
            if(factor>1)hint+=(x.rebuild.best==='0'?' · 基础重建 Token ×':' · 文明重演 Token ×')+f(factor);
            if(id==='sciEmpire'){
              const {used,missing,remaining}=S.empireSlots(x);
              hint+=' · 科技 '+used+'/8 · 宝物达标 '+S.empireCount(x)+'/3';
              const targets=C.relics.flatMap(([name,key],i)=>{
                const earned=x.empire?.[i]||0,need=S.need(i,0);
                if(!x.tech[key]&&!B.gt(earned,0)&&![6,7,8].includes(i))return [];
                return [name+' '+(D.progressLeft(earned,need)==='0'?'已达标':!x.tech[key]?'待研发 '+key:f(earned)+' / '+f(need))];
              });
              hint+=' · 本次首件进度（独立于库存） · '+targets.join('，');
              if(missing.length)hint+=remaining>=missing.length?' · 已预留给 '+missing.join('、'):
                ' · 剩余名额不足以研发 '+missing.join('、')+'，可用其他已解锁宝物达标，或退出后重新挑战。';
            }
            if(id==='sciForest')hint+=' · '+(x.trained||x.forestTrained?'锻炼或基因训练已达标':
              x.tech.G06?'基因训练强度 '+f(S.geneStrength(s,x))+' / '+C.forestTarget:'可锻炼或研发 G06 后进行基因训练');
            if(id==='sciAnswer')hint+=' · T2 '+(x.tech.T2?'已激活':'未激活')+' · P14 '+(x.tech.P14?'已研发':'未研发')+' · 信标 '+f(x.signal)+'/1.5k（预计 +'+f(S.signalRate(s,x))+'/游戏秒）';
          }
          progress=hint;
          text(r.hint,hint.split(' · 本次首件进度')[0]);
          text(btn,playing?exit:'开始挑战');btn.disabled=locked()||!playing&&!W.Meta.Challenges.challengeStartable(id);
        };
      });
      return s=>{
        renderReplay(s);
        for(const draw of challenges)draw(s);
      };
    }
    let drawReality;
    function reality(x){
      if(!drawReality&&(x?.reality||x?.spaceStock)){
        drawReality=W.UI.Reality.create({el,item,button,select,text,act,f,estimate,preview,showAuto,locked,panels,treasureList,challengeList,ctx});
      }
      return drawReality;
    }
    function render(){
      const s=R.getState(),x=Replay.view(s);
      if(!S.active(s)||!x)return;
      const l=S.level(x),rate=S.previewTokenRate(s,x);
      if(!headerView)headerView=mountHeader();
      headerView(s,x,l,rate);
      if(!views.has(page))views.set(page,mountTab(page));
      const empty=views.get(page)(s,x,l,rate);
      reality(x)?.(s,x,page);
      if(empty)hide(empty,!x.prefs.hideCompleted||!!panels[page].querySelector('[data-science-tech]:not([hidden])'));
      // Offscreen automatic controls still need readable labels on the first
      // paint. Limit deferred layout to the three long research lists.
      if(page==='G'||page==='M'||page==='P')
        warmList(page,()=>Array.from(panels[page].children)
          .filter(row=>!row.hidden&&row.classList.contains('sci-row')).slice(5));
      if(!panels[page].parentNode)root.append(panels[page]);
    }
    function release(){
      if(dailyView){
        daily.querySelector('.item-list').textContent='';
        daily.querySelector('.sci-guide')?.remove();
        daily.hidden=true;
        dailyView=null;
      }
      if(!headerView)return;
      if(views.has('P')){
        const warning=$('science-contract-warning');
        if(warning.open)W.UI.Dialog.close(warning);
        $('science-contract-accept').onclick=$('science-contract-cancel').onclick=null;
      }
      drawReality?.release();
      views.clear();
      warmed.clear();
      headerView=null;
      universeRoute=false;
      root.textContent='';
      for(const key of Object.keys(panels)){
        delete panels[key];
        delete tabs[key];
      }
    }
    function showGoal(tab){
      const original=page,previous=universeRoute;
      universeRoute=tab==='space';
      page=tab;
      render();
      return ()=>{universeRoute=previous;page=original;if(headerView&&S.active(R.getState()))render();};
    }
    const statViews=new WeakMap(),space=W.Cultivation.RealityConfig;
    const basicProjects=C.research.filter(([id])=>id[0]!=='U');
    const branches=[['G','基因'],['M','机械'],['P','灵能'],['T','Token 算器'],['E','宇宙工程']];
    const universeNames=['未创世','单体宇宙','多元宇宙','高阶多元','无限盒子'];
    function renderStatistics(s,current,section){
      const x=S.get(s),row=S.statistics(x,current,s);
      let view=statViews.get(section);
      if(!view){
        const list=el(section,'dl','statistics-facts system-statistics-facts');
        section.querySelector('table').before(list);
        const cells=new Map();
        const fact=(label,value,full=false)=>{
          let cell=cells.get(label);
          if(!cell){
            const item=el(list,'div');
            if(full)item.style.gridColumn='1 / -1';
            el(item,'dt','',label);cell=el(item,'dd');cells.set(label,cell);
          }
          hide(cell.parentNode,value==null);
          if(value!=null)text(cell,String(value));
        };
        const note=el(section,'small');
        list.after(note);
        view={fact,note};statViews.set(section,view);
      }
      const {fact,note}=view,ids=new Set(row.tech);
      const base=basicProjects.filter(([id])=>ids.has(id)),advanced=space.items.filter(([id])=>ids.has(id));
      const laws=advanced.filter(([id])=>id[0]==='R').length;
      const branch=key=>base.some(([id])=>id[0]===key);
      const phase=laws?'现实改写':advanced.length?'现实操纵':branch('E')?'宇宙工程':
        branch('P')?'灵能飞升':branch('M')||branch('G')?'基因 / 机械':branch('T')?'Token 算器':'未研发';
      const count=n=>row.partial&&!n?'未记录':(row.partial?'≥ ':'')+W.UI.Format.count(n)+' 次';
      const score=current?x.rebuild.best:x.rebuild.record;
      const passed=C.challenges.filter((_,i)=>row.basic&(1<<i)),won=space.trials.filter((_,i)=>row.realityWins&(1<<i));
      fact('最高上限器',f(row.limit)+' 级');
      fact('最高科技阶段',phase);
      fact('基础科技',base.length+' / '+basicProjects.length);
      for(const [key,label] of branches){
        const group=basicProjects.filter(([id])=>id[0]===key);
        fact(label+'研发',group.filter(([id])=>ids.has(id)).length+' / '+group.length);
      }
      fact('常规锻炼',count(row.training));
      fact('基因训练',count(row.genes));
      fact('基因种子峰值',row.seeds+' / 20');
      fact('基因锁',row.locks+' / 4');
      fact('技能上传峰值',row.skill+' / 5');
      if(current)fact('当前技巧',(x.age-x.lastTrain<=(S.won(s,3)?120:60)?x.skill:0)+' / 5');
      fact('基础挑战',passed.length+' / '+C.challenges.length);
      fact('文明重演结算',count(row.replays));
      fact(current?'重演有效成绩':'重演历史最佳',score==='0'?'暂无':f(score)+' 级');
      if(current){
        fact('重演中 · 未结算',x.replay?f(x.replay.limit)+' 级':null);
        fact('可接续重演',x.archive?f(x.archive.limit)+' 级':null);
      }
      fact('最高宇宙阶段',universeNames[row.stage]);
      fact('高阶多元最高阶位',row.order==='0'?'尚未达到':H.symbol(row.order));
      fact('最快造盒',row.boxTime===null?'暂无':ctx.formatElapsedTime(Math.floor(row.boxTime)));
      fact('现实设施最高总等级',(row.partial&&!current&&row.facilities>0&&row.facilities<48?'≥ ':'')+row.facilities+' / 48');
      fact('现实科技',(advanced.length-laws)+' / 48');
      fact('现实改写',laws+' / 12');
      fact('现实挑战',won.length+' / '+space.trials.length);
      if(current)fact('现实挑战中',x.trial?space.trials[x.trial.id][0].split('\n')[0]:null);
      fact('已通过基础挑战',passed.length?passed.map(c=>c.name).join('、'):null,true);
      fact('已通过现实挑战',won.length?won.map(c=>c[0].split('\n')[0]).join('、'):null,true);
      text(note,(current?'本轮从本次无限转生起统计。':'')+'科技按项目去重，重演和现实挑战的临时进度单独计算。'+
        (row.partial?'旧档按已有记录补录，部分历史不完整。':''));
    }
    return {render,release,showGoal,renderStatistics,renderActions(){
      const s=R.getState();
      hide(daily,!S.active(s));
      if(daily.hidden)return;
      const x=Replay.view(s);
      if(!dailyView)dailyView=mountActions();
      dailyView(s,x);
    },renderChallenges(){
      const s=R.getState();
      if(!challengeView&&S.active(s))challengeView=mountChallenges();
      challengeView?.(s);
      reality(S.get(s))?.catalog();
    },renderTreasures(){
      reality(S.get(R.getState()))?.catalog(true);
      const s=R.getState(),x=Replay.view(s);
      const rates=x&&C.relics.some(([,key])=>x.tech[key])?S.relicPreview(s,x):[];
      if(x||relicRows.length)treasures.forEach(fn=>fn(s,x,rates));
    }};
  }
  function tokenSteps(s,x){
    if(x.trial)return ['现实挑战期间主线暂停。'];
    const {amount:f,factor:multiplier,formula}=W.UI.Reading;
    const v=S.tokenRate(s,x,x.foil,false,null,true);
    const base=B.mul(10,v.acc),rate=W.Simulation.Compensation.preview(s,'token',v.result);
    const unit=value=>f(value)+' Token/秒';
    const factor=(name,n)=>n!=null&&!B.eq(n,1)&&[name,'×'+multiplier(n)];
    const changed=(name,before,after)=>!B.eq(before,after)&&[name,unit(after)];
    const milestones=v.milestones.length&&['增产里程碑','×'+v.milestones.map(multiplier).join(' × ')];
    return [['累加器基础',formula([B.BN(v.acc),' × 10 = ',base])+' Token/秒'],
      factor('上限器等级',v.limit),factor('首次扩容',v.initial),milestones,
      factor('机械科技',v.machines),factor('同步生产',v.same),factor('乘法器',v.multiplier),
      v.n&&['累乘器',formula(['×',v.base,'^',v.n,' = ×',v.product])],
      factor('双向供能',v.feed),
      v.exponent&&['指数器与法则',formula([v.beforePower,' ^ ',v.exponent,' = ',v.raw])],
      !v.exponent&&!B.eq(v.raw,base)&&!B.eq(v.raw,rate)&&['基础小计',unit(v.raw)],
      factor('科技、宝物与挑战',v.final),
      changed('现实加成后',v.output,v.reality),changed('兼修后',v.reality,v.cultivation),
      changed('成就加成后',v.cultivation,v.rate),changed('古戈尔惩罚后',v.rate,v.capped),
      factor('文明重演或重建',v.bonus),factor('轮回之终末',v.contract),
      factor('失落帝国宝物',v.collection),factor('主线上限器 1e10 级起至 1e12 级前',v.midgame),
      factor('高贵的心灵',W.Simulation.Compensation.heartFactor(s)),
      W.Simulation.Compensation.eligibleAtEnqueue(s)&&['在线补偿','×2'],
      !B.eq(base,rate)&&['当前试算',unit(rate)]].filter(Boolean);
  }
  W.UI.Science=Object.freeze({create,tokenSteps});
}(window.WIS));
