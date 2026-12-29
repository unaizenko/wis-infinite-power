(function defineRealityUI(W){
  'use strict';
  const {Reality:A,RealityConfig:C,RealityModel:R,Science:S,ScienceEconomy:D}=W.Cultivation;
  const {Runtime,BigNum:B}=W.Core;
  function create(options){
    const state=()=>Runtime.getState(),current=()=>S.get(state()),send=(key,v)=>options.act('reality',key,v);
    const shared={...options,state,current,send,duration:t=>options.ctx.formatElapsedTime(Math.floor(t))};
    // A new run can retain relics before it unlocks reality. Catalogs still
    // work then, but the project controls have nothing to display.
    const views=new Map();
    let catalog;
    function draw(s,x,page){
      if(page==='milestones'||page==='space')return;
      if(!views.has(page)&&x.reality)views.set(page,createPanels(shared,page));
      views.get(page)?.(s,x,page);
    }
    draw.release=()=>views.clear();
    draw.catalog=treasures=>{
      if(!catalog)catalog=createCatalog(shared);
      catalog(treasures);
    };
    return draw;
  }
  function createPanels({el,item,button,select,text,f,preview,showAuto,locked,panels,duration,state,current,send},key){
    const stage=k=>k===1?'单体 N':k===2?'多元 N²':'N^'+k;
    function realityReading() {
      const s=state(),x=current(),v=R.view(s,x);
      if(!v)return null;
      const {r,k,phase}=v, n=W.UI.Format.systemValue, steps=R.hm(s,x,v,true);
      const {factor,formula}=W.UI.Reading;
      const rate=W.Simulation.Compensation.preview(s,'hm',steps.final);
      const remaining=C.items.filter(([id,,level])=>!r.owned.includes(id)&&(level<0?phase===3:level<=k));
      const tech=r.owned.filter(id=>id[0]!=='R').length;
      const adjust=(label,value)=>!B.eq(value,1)&&[label,'×'+factor(value)];
      const stage=(label,before,after)=>!B.eq(before,after)&&[label,n(after)+' Hm/秒'];
      const confirmed=W.UI.Reading.confirmed('hm',' Hm',n);
      return {title:x.trial?'挑战 · 现实度':'现实度',lead:confirmed?.text??'预计 +'+n(rate)+' Hm/秒',
        rows:[['持有',f(r.hm)+' Hm'],['突破预留',f(r.reserve)+' Hm'],['累计支出',f(r.spent)+' Hm'],
          ['设施支出',f(r.facSpent||0)+' Hm'],['峰值',f(r.peak)+' Hm'],...(confirmed?.rows||[])],
        detailTitle:'当前产出试算',detail:[
          ['设施强度','×'+factor(v.E)],['康德计数器',formula([r.fac[0],' × ',v.E,' = ',r.fac[0]*v.E])+' 级'],
          ['设施、宇宙与宝物的基础产量',n(steps.base)+' Hm/秒'],
          adjust('科技',steps.tech),adjust('现实改写',steps.laws),adjust('挑战和模拟',steps.bonus),
          steps.I!==1&&['产量指数','^'+factor(steps.I)],
          stage('合计',steps.base,steps.gross),stage('挑战修正',steps.gross,steps.rate),
          stage('成就与通关加成',steps.rate,steps.bonusRate),stage('兼修修正',steps.bonusRate,steps.shared),
          stage('古戈尔惩罚',steps.shared,steps.adjusted),adjust('终末契约',steps.contract),adjust(x.rebuild.best==='0'?'基础重建':'文明重演',steps.replay),
          adjust('高贵的心灵',W.Simulation.Compensation.heartFactor(s)),
          W.Simulation.Compensation.eligibleAtEnqueue(s)&&['在线补偿','×2'],
          ['预计产出',n(rate)+' Hm/秒'],
          ['本轮用时',duration(r.age)],['设施 / 科技 / 改写',r.fac.reduce((a,b)=>a+b,0)+'/48 · '+tech+'/48 · '+(r.owned.length-tech)+'/12'],
          ['本阶段剩余研发',f(remaining.reduce((a,b)=>D.add(a,A.cost(x,b[0],s)),'0'))+' Hm'],
          ['现实宝物',r.stock.reduce((a,b)=>a+b,0)+' 件'],['P23、P24 进度','×'+factor(A.progress(s,x))],
          ['基因表达强化','×'+factor(v.Dg)],r.complete!=null&&['收集',duration(r.complete)],
          x.history.boxBest!=null&&['首次造盒',duration(x.history.boxFirst)],x.history.boxBest!=null&&['最快造盒',duration(x.history.boxBest)]],
        refresh:true};
    }
    let stats,next,advance,promote,promotionLabel,promotionPrice,leave,laws,choose,focus,advanceReading;
    if(key==='reality'){
      const guide=el(panels.reality,'button','reading-link sci-guide','现实度与宇宙突破怎么推进');
      guide.type='button';
      W.UI.Reading.link(guide,{title:'现实度与宇宙突破',rows:[
        '现实度 Hm 用于建造设施、研发科技、购买改写和突破。优先升级康德计数器提高基础产量。前四座设施的有效等级等于实际等级乘以设施强度。',
        '单体系数 N 取 J 秒产的十分之一与战力秒产中较小者。宇宙工程、宝物、训练和提前解除均不计超限表达。进入多元后，N 推动多元系数 N² 增长。两种系数都能提高 Hm 产量。',
        '进入 N³ 后，积累当前高阶系数并消耗无限点升阶。到达 N⁹⁹ 后可创建无限盒子。单体、多元和高阶系数的库存越高，新增产量越低，已有库存不会因此减少。',
        '科技中的数量级按 log₁₀(1 + 数值) 计算。峰值指达到过的最高余额，累计消耗只统计已花费的资源。基因表达强化提高 G21、G22、G24、G29、G30、G33 的相关加成。'
      ]});
      stats=item(panels.reality,'现实度','');
      next=item(panels.reality,'宇宙突破','');
      stats.row.id='reality-balance';
      next.row.id='reality-advance';
      next.row.classList.add('sci-command');
      next.info.classList.add('sci-lines');
      W.UI.Reading.link(stats.title,realityReading,'查看现实度收支与产量计算');
      W.UI.Reading.link(next.title,()=>{
        const quote=advanceReading?.promotion;
        if(!quote)return advanceReading;
        const amount=W.UI.Reading.amount;
        const original=amount(W.Meta.HighMultiverse.price(quote.order));
        return {...advanceReading,detail:[
          ['升阶原价',original+' 无限点'],
          ['折后价',original+' × '+(100-quote.discount)+'%'],
          ['向上取整',amount(quote.cost)+' 无限点'],
          ...advanceReading.detail
        ]};
      },'查看突破条件、费用和库存');
      advance=button(next.tools,'突破',()=>send('advance'),'primary-button');
      promote=button(next.tools,'',()=>send('promote'),'secondary-button sci-price');
      promotionLabel=el(promote,'span','buy-label');
      promotionPrice=el(promote,'small','buy-cost');
      leave=button(stats.tools,'退出挑战',()=>send('exit'));
    }else if(key==='laws'){
      laws=item(panels.laws,'改写位置','');
      laws.row.classList.add('sci-command');
      W.UI.Reading.link(laws.title,()=>({
        title:'现实改写',lead:laws.title.textContent,
        rows:[laws.hint.textContent,'P21 开放 1 个位置，达到第 2、3、10、40、80 阶各增加 1 个。',
          'R04 常驻，不占位置。其余已购改写可免费切换。',
          'P36 使已购改写全部生效，只有 R02、R04、R05 不可重点强化。']
      }),'查看名额、切换与重点强化规则');
      button(laws.tools,'应用推荐组合',()=>send('recommend'));
    }else if(key==='P'){
      choose=item(panels.P,'现实宝物定向','指定宝物进度 ×2');
      choose.row.classList.add('sci-command');
      focus=select(choose.tools,'现实宝物',C.relics.map(([label],i)=>[i,label]),v=>send('focus',+v));
    }
    // Compute only requested previews on the active page. Compare the same
    // stocks, clock and stage, without calling a purchase or switching laws.
    function projectPreview(s,x,v,id){
      const {r,k,phase}=v,law=id[0]==='R',facility=id[0]==='F',i=Number(id[1]);
      const next={...r};
      if(facility){next.fac=r.fac.slice();next.fac[i]++;}
      else{
        if(!r.owned.includes(id))next.owned=[...r.owned,id];
        if(law&&id!=='R04'&&!r.laws.includes(id))next.laws=[id,...r.laws];
      }
      const after={...x,[x.trial?'trial':'reality']:next};
      if(id==='P22')after.psionic=1+.03*v.Uc;
      const nv=R.view(s,after);
      if(law&&!nv.law(id))return '当前阶段无法启用。';
      if(law&&!v.has('P36')&&id!=='R04'&&r.laws.length>=R.slots(s,x))
        return '改写位置已满。先停用一条改写，再预览启用后的产量。';
      const rows=['按当前库存'+(law?'启用后':facility?'升级后':'研发后')+'的预计秒产，不计本次付款和新成就'];
      const add=(name,a,b)=>{if(!B.eq(a,b))rows.push(name+' '+preview(a,b));};
      add('现实度',A.previewHm(s,x,v),A.previewHm(s,after,nv));
      const a=S.generators(s,x,null,v),b=S.generators(s,after,null,nv);
      if(!x.trial){
        add('J 生成器',a[0],b[0]);add('战力生成器',a[1],b[1]);
        add('Token',S.previewTokenRate(s,x,v),S.previewTokenRate(s,after,nv));
      }
      const base=A.previewRates(s,x,null,v),result=A.previewRates(s,after,null,nv);
      for(const j of [0,1,2,3]){
        if(j===1&&k<2||j===2&&k<3||j===3&&phase!==3)continue;
        add(['单体','多元','高阶','盒子'][j]+'系数（科幻产出）',base[j],result[j]);
      }
      if(rows.length===1)rows.push('当前条件下，所列资源的基础秒产没有变化。其他效果见项目说明。');
      return rows.join('\n');
    }
    function currentEffect(s,x,v,id){
      const {Dg,order:k,r,p,u,z,w,has,amp,Uc,Vc}=v;
      const times=n=>'×'+W.UI.Reading.factor(n),mult=n=>times(1+n);
      switch(id){
        case 'G21':return '单体 '+mult(.25*x.locks*Dg)+' · 每次表达 '+times(1.003+.00003*Uc);
        case 'G22':return '生成器 '+times((1+.2*p*Dg)*(1+.05*Uc));
        case 'G24':return '多元 '+mult(.12*u*Dg);
        case 'G25':return '强化系数 +'+f(.03*v.v)+' · 生成器 '+mult(.06*Vc);
        case 'G27':return '指数 +'+f(.004*Math.log10(k))+(x.trial?'':' · 高阶 '+times(R.investment(r)));
        case 'G28':case 'P29':return '当前衰减指数 '+f((has('G28')?.35:.5)/(has('P29')?1+.04*p:1));
        case 'G29':return '单体、多元 '+mult(.01*k*Dg);
        case 'G30':return '高阶 '+mult(.035*p*Dg);
        case 'G31':return '强化系数 +'+f(.025*p)+' · J 和战力 '+mult(.05*p);
        case 'G33':return '高阶 '+mult(.04*u*Dg);
        case 'G35':return '指数 +'+f(.01*z*(has('G36')?v.g35Boost:1));
        case 'G36':return 'G35 增量 '+times(v.g35Boost)+' · 盒子 '+mult(.05*x.locks)+' · 强化系数 +'+f(.02*v.expression);
        case 'M21':return '现实度 '+mult(.01*R.L(x.limit))+' · Token '+mult(.05*Uc);
        case 'M22':return '现实度 '+mult(.08*u);
        case 'M23':return 'Token '+mult(.1*p);
        case 'M24':return '基础强度 +'+f(.02*v.industry);
        case 'M25':return '现实度 '+mult(.03*p);
        case 'M26':return '现实度 '+mult(.08*R.L(W.Meta.Infinity.get(s).rebirthCount))+' · Token 追加指数 '+f(1+.05*Math.log1p(v.v/2));
        case 'M27':return '高阶 '+mult(.011*k)+(x.trial?'':' · 升阶费用 −'+R.promotionDiscount(r)+'%');
        case 'M28':return '单体、多元 '+mult(.25*Math.log10(k));
        case 'M29':return '高阶 '+times(B.pow(1.003,k-9))+' · 三台设备 '+times(v.ten);
        case 'M34':return '高阶 '+mult(.04*(u+v.v));
        case 'M35':return '现实度指数 +'+f(.012*R.L(z))+' · Token '+mult(.05*z);
        case 'M36':return '盒子 '+mult(.06*(u+v.v+w));
        case 'P22':return '现实度 '+mult(.02*D.kinds(x))+' · 灵能宝物生效件数 '+mult(.03*Uc);
        case 'P23':return '进度 '+mult(.04*p);
        case 'P24':return '进度 '+times(1.3*(1+.04*Vc));
        case 'P27':return '每件 +'+Math.min(k,100)+' 奖励点';
        case 'P28':return '现实度 '+mult(.05*w);
        case 'P30':return '已获 '+v.count+' 项 · 现实度 '+mult(.002*v.count)+' · J 和战力 '+mult(.001*Math.min(200,v.count));
        case 'P33':return '高阶 '+mult(.05*v.v);
        case 'P34':return '盒子 '+mult(.1*p);
        case 'P35':return '进度 '+mult(.12*z);
        case 'R01':return '生成器指数 +'+f(.02*amp(id));
        case 'R03':return '现实度 '+mult((has('P31')?.55:.35)*amp(id));
        case 'R06':return '单体、多元 '+mult(.6*amp(id));
        case 'R07':return '高阶 '+mult(.3*amp(id));
        case 'R08':return '现实度 '+mult((has('P32')?.06:.04)*(v.win(4)?1.5:1)*R.L(r.spent)*amp(id));
        case 'R09':return '宝物进度 '+mult(.45*amp(id));
        case 'R10':return '单体、多元 '+mult(.015*k*amp(id));
        case 'R11':return '分形 '+mult(.15*p*amp(id))+' · 现实度 '+mult(Math.min(.15,.025*R.L(B.div(r.paid,'1e45'))));
        case 'R12':return '盒子 '+mult(.8*amp(id));
      }
    }
    // Formula notes use named inputs. Actual rate previews above always call
    // the production functions, including current prerequisites and penalties.
    const formulas={
      F2:'生成器倍率 = 1 + 0.025 × 有效等级 × 现实度峰值的数量级。',
      G21:'单体倍率 = 1 + 25% × 基因锁阶数 × 基因表达强化系数。每次表达的底数 = 1.003 + 0.00003 × 单体数量级（最多计 12）。',
      G22:'生成器倍率 = (1 + 0.2 × 现实度峰值数量级 × 基因表达强化系数) × (1 + 0.05 × 单体数量级)。单体最多计 12 个数量级。',
      G24:'多元倍率 = 1 + 0.12 × 单体数量级 × 基因表达强化系数。',
      G27:'指数增量 = 0.004 × log₁₀(宇宙阶数)。主线高阶产量 × [1 + 0.1 × log₁₀(1 + 本轮已花 Hm)]。',
      G33:'高阶倍率 = 1 + 0.04 × 单体数量级 × 基因表达强化系数。全局指数加成 = 0.02% × 宇宙阶数 ÷ (宇宙阶数 + 80)。',
      M26:'Token 追加指数 = 1 + 0.05 × ln(1 + 多元数量级 ÷ 2)。ln 为自然对数。',
      G35:'盒子数量级 z 超过 10 后按 20 − 100 ÷ z 计算，指数增量最多 0.2，另受 G36 强化。',
      G36:'峰值数量级 p 超过 20 后按 40 − 400 ÷ p 强化 G35，最高为原增量的 3 倍。',
      M35:'盒子数量级 z 超过 10 后按 20 − 100 ÷ z 计算。现实度指数增量 = 0.012 × log₁₀(1 + 有效数量级)。',
      P35:'盒子数量级 z 超过 10 后按 20 − 100 ÷ z 计算，进度倍率最高 ×3.4。',
      P29:'高阶库存衰减指数 = 基础指数 ÷ (1 + 0.04 × 现实度峰值数量级)。基础为 0.5，研发 G28 后为 0.35。',
      R11:'现实度加成 = 2.5% × log₁₀(1 + 设备累计支出 ÷ 1e45)，最高 15%。重点强化仅提高分形加成。'
    };
    function simulationEffect(i,n,{r,h},explain=false){
      const gain=(name,pct)=>name+(explain?'　1 + '+n+' × '+pct+'% = ':' ×')+W.UI.Reading.factor(1+n*(pct/100));
      const join='\n';
      if(i===0){
        const recovery=W.UI.Reading.factor(R.recovery(n,h));
        return gain('生成器',10)+join+(explain?
          '高阶恢复　1 + 0.5 × '+n+' / '+(n+10)+' × (1 − '+f(B.min(h,10))+' / 10) ≈ '+recovery:'恢复 ×'+recovery);
      }
      if(i===1){
        const discount=R.promotionDiscount(r,n);
        const terms=explain?(r.owned.includes('M27')?'10% + '+Math.min(n,5)+' × 2% = ':'未研发 M27，'):'−';
        return gain('Token',8)+join+gain('现实度',3)+join+(explain?'升阶减免 ':'升阶费 ')+terms+discount+'%';
      }
      return gain('单体、多元与盒子',6)+join+gain('高阶',12);
    }
    const rows=[];
    function project(parent,id,name,effect,level){
      const row=item(parent,id+' · '+name,effect);
      const type=id[0],i=+id[1],facility=type==='F',sim=type==='S',law=type==='R',tech=!facility&&!sim;
      row.row.dataset.scienceTech=id;
      row.row.classList.add('sci-command');
      const formula=formulas[id];
      const costLine=()=>!buy.hidden&&price.textContent&&['本次费用',price.textContent.trim()];
      if(sim){
        row.info.classList.add('simulation-effect');
        W.UI.Reading.link(row.info,()=>{
          const x=current(),v=R.view(state(),x);
          if(!v)return null;
          const {r}=v,n=r.sim[i];
          return {title:row.title.textContent,rows:[effect,row.hint.textContent,costLine(),
            ['持有',f(r.hm)+' Hm'],['突破预留',f(r.reserve)+' Hm']],
            detailTitle:'本级与下一级',detail:[
              [n+' 级',simulationEffect(i,n,v,true)],[(n+1)+' 级',simulationEffect(i,n+1,v,true)]
            ],refresh:true};
        },'对照本级与下一级的计算');
      }else{
        const first=effect.split('。')[0];
        if(effect.length>43&&first.length<effect.length)text(row.info,first+'。');
        W.UI.Reading.link(row.info,()=>{
          const s=state(),x=current(),v=R.view(s,x);
          if(!v)return null;
          const {r}=v,owned=r.owned.includes(id),full=facility&&r.fac[i]===C.facilities[i][1];
          const canPreview=!full&&(!A.reason(s,x,id)||law&&owned&&!v.law(id))&&(!owned||law&&!v.law(id));
          const rows=[effect,row.hint.textContent,costLine(),['持有',f(r.hm)+' Hm'],['突破预留',f(r.reserve)+' Hm']];
          if(facility&&i<4)rows.push(['有效等级',r.fac[i]+' × '+f(v.E)+' = '+f(r.fac[i]*v.E)]);
          const detail=[formula,...(canPreview?projectPreview(s,x,v,id).split('\n'):[])].filter(Boolean);
          return {title:row.title.textContent,rows,detail,detailTitle:formula?'计算方式与产量':'产量变化',
            links:[['查看现实度收支',realityReading]],refresh:true};
        });
      }
      const buy=button(row.tools,'',()=>{
        const x=current(),r=R.run(x),fee=A.cost(x,id,state());
        if(D.cmp(D.sub(r.hm,r.reserve),fee)>=0)return send('buy',id);
        if(!sim&&window.confirm('本次需支付 '+f(fee)+' Hm，将动用突破预留。确认购买？'))send('confirm',id);
      },'primary-button sci-price');
      el(buy,'span','buy-label',tech?'研发':'升级');
      const price=el(buy,'small','buy-cost');
      buy.dataset.realityBuy=id;
      const more=button(row.tools,sim?'批购':'批量升级',()=>send('batch',id));
      const toggle=button(row.tools,'启用',()=>send(R.acquired(current(),'P36')?'boost':'law',id));
      const order=button(row.tools,'置顶',()=>send('priority',id));
      const auto=button(row.tools,'自动',()=>sim?send('sim',i):send('block',id));
      rows.push((s,x,page,v)=>{
        if(parent!==panels[page])return;
        const r=v?.r,p=x.prefs.reality,owned=r?.owned.includes(id);
        const full=facility&&r?.fac[i]===C.facilities[i][1];
        const why=r&&A.reason(s,x,id);
        const purchased=owned||facility&&r?.fac[i]>0||sim&&r?.sim[i]>0;
        row.row.hidden=!r||!purchased&&!!why||x.prefs.hideCompleted&&(full||owned&&!law);
        if(row.row.hidden)return;
        const fee=owned||full?'0':A.cost(x,id,s);
        const tier=level===-1?'无限盒子':stage(level);
        const status=law&&owned?(v.law(id)?'生效中':'未启用'):owned?'已研发':full?'已满级':why;
        let suffix=tech?' · '+tier:facility?' '+r.fac[i]+' / '+C.facilities[i][1]:' '+r.sim[i]+' 级';
        text(row.title,(facility?'F'+(i+1):id)+' · '+name+suffix);
        if(sim)text(row.info,simulationEffect(i,r.sim[i],v));
        const note=[status];
        if(facility&&i<4)note.push('有效等级 '+f(r.fac[i]*v.E));
        if(id==='F2')note.push('生成器 '+(v.has('G32')?'和单体 ':'')+'×'+f(v.W3));
        if(tech&&owned&&(law?v.law(id):v.has(id))){
          const live=currentEffect(s,x,v,id);
          if(live)note.push('当前 '+live);
        }
        if(id==='G33'&&v.k>=level&&!x.trial){
          const bonus=W.UI.Reading.amount((R.dimensionExponent(v.k)-1)*100);
          note.push((owned?'当前':'研发后')+' J、战力指数 +'+bonus+'%');
        }
        if(tech&&!owned&&!S.known(x,id))note.push('首次需手动研发');
        if(id==='R11')note.push('设备实付 '+f(r.paid)+' Token');
        const cost=owned||full?'':f(fee)+' Hm';
        text(price,cost&&cost.length<=12?' '+cost:'');
        if(cost.length>12)note.push('消耗 '+cost);
        if(cost)note.push(D.cmp(r.hm,fee)<0?'余额不足':D.cmp(D.sub(r.hm,r.reserve),fee)<0?'需动用预留':'');
        if(owned&&law&&v.amp(id)>1)note.push('加成部分 ×'+W.UI.Reading.factor(v.amp(id)));
        text(row.hint,note.filter(Boolean).join(' · '));
        buy.hidden=owned||full;buy.disabled=locked()||!!why||D.cmp(sim?D.sub(r.hm,r.reserve):r.hm,fee)<0;
        more.hidden=tech||full;
        more.disabled=buy.disabled||D.cmp(D.sub(r.hm,r.reserve),fee)<0;
        order.hidden=!tech||owned||!S.known(x,id);
        auto.hidden=facility||owned||tech&&!S.known(x,id)||!R.achieved(s,2);
        if(sim){
          const pos=p.sim.indexOf(i);
          showAuto(auto,pos>=0,pos>=0?'第 '+(pos+1)+' 位 · ':'自动');
        }else showAuto(auto,!p.blocked.includes(id),'复购');
        const all=v.has('P36');
        toggle.hidden=!law||!owned||id==='R04'||all&&!C.enhanced.includes(id);
        text(toggle,all?(p.boost===id?'取消重点':'设为重点'):v.law(id)?'停用':'启用');
        toggle.disabled=locked()||!all&&!v.law(id)&&r.laws.length>=R.slots(s,x);
        row.tools.hidden=buy.hidden&&more.hidden&&toggle.hidden&&order.hidden&&auto.hidden;
      });
    }
    if(key==='reality'){
      C.facilities.forEach(([name,,, ,desc],i)=>project(panels.reality,'F'+i,name,desc));
      C.simulations.forEach(([name,,,desc],i)=>project(panels.reality,'S'+i,name,desc));
    }
    for(const [id,name,k,,,effect] of C.items){
      const parent=panels[id[0]]||panels.laws;
      if(parent===panels[key])project(parent,id,name,effect,k);
    }
    function input(parent,label,change){
      const wrap=el(parent,'label','sci-note',label+' ');
      const field=el(wrap,'input','sci-select');
      field.size=9;field.addEventListener('change',()=>change(field.value.trim()));
      return value=>{if(document.activeElement!==field)field.value=value;};
    }
    const presets=key==='laws'?[0,1,2].map(i=>{
      const a=item(panels.laws,'预设 '+(i+1),'');
      a.row.classList.add('reality-preset');
      button(a.tools,'保存当前',()=>send('save',[i]));
      button(a.tools,'应用',()=>send('load',[i]));
      const set=input(a.tools,'到达阶数时切换（0 关闭）',v=>send('switchAt',[i,+v]));
      return (s,p)=>{
        a.row.hidden=!R.acquired(current(),'P21')&&!R.achieved(s,17);
        text(a.info,(p.presets[i].join('、')||'空')+' · 重点 '+(p.targets[i]||'无'));
        set(p.switchAt[i]);
      };
    }):[];
    let settings,strategy,toggles,limits,hold,stop,floor;
    if(key==='auto'){
      settings=item(panels.auto,'现实操纵','');
      settings.row.classList.add('reality-controls');
      const policies=['按置顶顺序购买，其余优先低价项目。','优先购买提高高阶产量的科技和前置。','优先发展高阶，从第 99 阶起预留 2e11 Hm 造盒。','第 99 阶起，等盒前设施、科技与改写全部购齐后再自动造盒。'];
      const names=['均衡发展','优先升阶','优先造盒','全部收集'];
      strategy=select(settings.tools,'现实购买策略',names.map((t,i)=>[i,t]),v=>send('strategy',+v));
      W.UI.Reading.link(settings.title,()=>{
        const x=current(),r=R.run(x),p=x.prefs.reality;
        if(!r)return null;
        return {title:'现实操纵',lead:names[p.strategy],rows:[
          policies[p.strategy],['突破预留',f(r.reserve)+' Hm'],['优先顺序',p.order.join(' → ')||'按实价'],
          ['禁止自动购买',p.blocked.join('、')||'无'],
          '科技和改写沿用自动研发开关，只复购已学项目。','开启 C8 专款会预留 10 亿无限点，购入 C8 后不再预留。',
          '自动突破负责进入多元和高阶，自动升阶从 N³ 起单独生效。',
          '进入多元及首次进入或恢复高阶前，每笔 Hm 收入预留 28%，攒够本次突破费后停止预留。'
        ],refresh:true};
      },'查看购买顺序和突破预留规则');
      toggles=Object.entries({auto:['自动突破至高阶',2],upgrade:['自动设施',15],ascend:['自动升阶',19],protect:['C8 专款 10亿',23],box:['自动造盒',2]}).map(([key,[label,gate]])=>{
        const b=button(settings.tools,label,()=>send(key));
        b.dataset.realityAuto=key;
        if(key==='protect')b.setAttribute('aria-description','预留 10 亿无限点用于 C8');
        return (s,p)=>{b.hidden=key!=='upgrade'&&!R.achieved(s,gate)&&!(['ascend','protect'].includes(key)&&R.run(current()).high);showAuto(b,p[key],label+' · ');};
      });
      limits=item(panels.auto,'自动升阶与模拟','');
      limits.row.classList.add('reality-limits');
      W.UI.Reading.link(limits.title,{title:'自动升阶与模拟',rows:[
        '自动升阶时，无限点保底与 C8 专款相加。到达设定阶数时停止自动升阶。',
        '48 项现实科技、12 条改写全部研发且五座设施全部满级后，按开启顺序自动投资长期模拟，并保留设置的 Hm。'
      ]},'查看保底、停阶与模拟规则');
      hold=input(limits.tools,'无限点保底',v=>send('hold',v));
      stop=input(limits.tools,'停在第几阶',v=>send('stop',+v));
      floor=input(limits.tools,'模拟 Hm 保底',v=>send('floor',v));
    }
    function render(s,x,page){
      const v=R.view(s,x),p=x.prefs.reality;
      if(choose)choose.row.hidden=!v?.has('P25');
      if(settings)settings.row.hidden=limits.row.hidden=!v;
      rows.forEach(draw=>draw(s,x,page,v));
      if(!v)return;
      const {k,r,phase}=v,H=W.Meta.HighMultiverse,I=W.Meta.Infinity;
      if(page==='P')focus.value=p.focus;
      if(page==='auto'){
        strategy.value=p.strategy;toggles.forEach(draw=>draw(s,p));hold(p.hold);stop(p.stop);floor(p.floor);
        text(settings.hint,['预留 '+f(r.reserve)+' Hm',p.order.length?'置顶 '+p.order.length+' 项':'',
          p.blocked.length?'禁用 '+p.blocked.length+' 项':''].filter(Boolean).join(' · '));
      }
      if(page==='laws'){
        text(laws.title,v.has('P36')?'已购改写全部生效':'改写位置 '+r.laws.length+' / '+R.slots(s,x));
        text(laws.hint,'重点 '+(p.boost||'未选择')+(p.boost&&(!v.has('P36')||!v.law(p.boost))?'（未生效）':''));
        presets.forEach(draw=>draw(s,p));
      }
      if(page!=='reality')return;
      leave.hidden=!x.trial;
      stats.row.classList.toggle('sci-command',!!x.trial);
      const receipt=W.UI.Reading.confirmed('hm',' Hm',W.UI.Format.systemValue);
      const rateText=receipt?.text??'预计 +'+W.UI.Format.systemValue(A.previewHm(s,x,v))+' Hm/秒';
      text(stats.title,(x.trial?C.trials[r.id][0].split('\n')[0]+' · ':'')+f(r.hm)+' Hm　'+rateText);
      const shared=H.get(s).order;
      const first=k===2&&(x.trial||!H.unlocked(s)),gate=k===1?'C5':k===2?'C6':'C8';
      const fee=A.feeFor(x),complete=phase===3||!!x.trial&&k>=3;
      const req=k===1?'N ≥ 1,000':k===2?'N² ≥ 10':'第 99 阶及以上 · 高阶系数 ≥ 10';
      const payment='消耗 '+f(fee)+' Hm'+(first?' 和 500 无限点':'');
      const missing=!I.has(s,gate)?'需 '+gate+' · ':'';
      text(stats.info,D.cmp(r.reserve,'0')>0?'突破预留 '+f(r.reserve)+' Hm':'');
      const progress=k===1?'N '+f(v.n):k===2?'N² '+f(v.b):'高阶系数 '+f(v.h);
      text(next.title,(x.trial?'挑战 · ':'')+(phase===3?'无限盒子':stage(k))+' · '+progress);
      text(next.info,complete?'':missing+req+'（不扣除）\n'+payment);
      advanceReading={title:'宇宙突破',lead:next.title.textContent,
        get sections(){
          if(!x.trial)return [];
          return ['trialN','trialB','trialH'].slice(0,k).map((id,i)=>
            [['挑战 · 单体 N','挑战 · 多元 N²','挑战 · 高阶系数'][i],W.UI.Reading.confirmed(id)?.rows]);
        },
        rows:[!complete&&['无限强化 '+gate,I.has(s,gate)?'已获得':'未获得'],!complete&&['条件（不扣除）',req],
          !complete&&payment,['持有',f(r.hm)+' Hm'],['无限点',f(x.trial?r.points:I.get(s).points)],
          ['单体 N',f(v.n)],k>=2&&['多元 N²',f(v.b)],k>=3&&['高阶系数',f(v.h)],
          !x.trial&&['共享已购阶位',shared==='0'?'无':H.symbol(shared)],
          k===2&&!first&&'恢复已购高阶，无需再次支付无限点。',x.trial&&'本页显示挑战内的临时资源。'],
        refresh:true};
      advance.hidden=phase===3||!!x.trial&&k>=3;
      text(advance,k===1?'进入多元':k===2?first?'进入 N³':'恢复高阶':'创建无限盒子');
      const coefficient=complete?null:A.coefficientGate(s,x);
      advance.disabled=complete||locked()||!I.has(s,gate)||D.cmp(r.hm,fee)<0||!coefficient.met||
        (k===2&&first&&(x.trial?r.points<500:W.Core.Amount.compare(I.quantity(s),500)<0))||k>=3&&k<99;
      promote.hidden=k<3;
      const notes=[],brief=[];
      if(coefficient&&!coefficient.met&&f(k===1?v.n:k===2?v.b:v.h)===f(k===1?1000:10))
        brief.push((k===1?'N':k===2?'N²':'高阶系数')+' 尚缺 '+W.UI.Format.readout(B.BN(coefficient.missing()),W.UI.Format.number));
      if(k>=3){
        const preview=x.trial?null:H.preview(s),cost=preview?.cost??H.price(String(k));
        const target='升至 '+(preview?.toSymbol??stage(k+1)),price=f(cost)+' 无限点';
        text(promotionLabel,target.length>13?'升阶':target);
        text(promotionPrice,price.length>12?'':' '+price);
        if(price.length>12)brief.push('升阶消耗 '+price);
        const discount=preview?.discount?'（−'+preview.discount+'%）':'';
        advanceReading.rows.push([target,price+discount]);
        if(preview?.discount)advanceReading.promotion={order:shared,cost,discount:preview.discount};
        if(preview&&!preview.enoughPoints)brief.push('升阶所需无限点不足');
        else if(preview&&!preview.enoughCoefficient)brief.push('升阶需高阶系数 ≥ '+f(preview.threshold));
        promote.disabled=locked()||(preview?!preview.allowed:r.points<Number(cost)||D.cmp(r.h,10)<0);
        if(preview){
          const after=A.previewRates(s,x,{k:k+1,h:preview.nextAmount})[2];
          notes.push('升阶后高阶系数 '+f(preview.nextAmount)+' · 科幻产量 '+f(after)+' / 秒');
        }
        if(!x.trial&&r.high)notes.push('无限点保底 '+f(p.hold)+' · C8 专款 '+(p.protect&&!I.has(s,'C8')?'10 亿':'0'));
        if(k>=p.stop)brief.push('已到自动停阶目标');
        if(k>=99&&phase!==3&&!x.trial&&D.cmp(fee,r.hm)>0)brief.push('造盒尚缺 '+f(D.sub(fee,r.hm))+' Hm');
      }
      if(p.strategy===3&&k>=99&&phase!==3){
        const blocked=A.projects.find(id=>!A.reason(s,x,id)&&(id[0]==='F'?!p.upgrade:!S.known(x,id)||!x.prefs.auto.research||p.blocked.includes(id)));
        if(blocked)brief.push('收集等待授权 · '+blocked);
      }
      if(x.trial)brief.push(C.trials[r.id][1]+' 目标 '+C.trials[r.id][2]);
      if(r.id===2){
        const left=t=>f(100/(1+t/300)**.6)+'%';
        brief.push('当前剩余产量 '+left(r.age)+' · 60 秒后 '+left(r.age+60));
      }
      if(r.id===3)brief.push('单体系数 N '+f(r.n)+' / '+f(C.cageTarget)+'，达标自动通关');
      if(r.restoredAt!=null&&r.age-r.restoredAt<600)brief.push('高阶重建 +20% · 剩余 '+duration(600-r.age+r.restoredAt));
      text(next.hint,brief.join(' · '));
      advanceReading.detail=brief.concat(notes);
      advanceReading.detailTitle='当前进度';
    }
    return render;
  }
  function createCatalog({item,button,text,f,estimate,locked,treasureList,challengeList,duration,state,current,send}){
    const relics=C.relics.map(([label,source,,effect],i)=>{
      const a=W.UI.Treasures.createCard(treasureList,'科幻',label);
      a.row.dataset.realityRelic=i;
      const origin=source+'，积累 1 点。',rule=effect.replace(/([0-9])m/g,'$1 × 件数');
      return (x,inputs)=>{
        const r=R.run(x),n=(r?.stock||x?.spaceStock)?.[i]||0;
        if(!W.UI.Treasures.showCard(a.row,!r&&!n))return;
        const total=effect.split(' ×')[0]+' ×'+f(1+n*[.04,.04,.05,.05,.02,.03,.03,.06][i]);
        if(!r){
          W.UI.Treasures.renderCard(a,{count:n,effect:total+' · 暂未生效',source:origin,
            status:'暂停：等待本轮创建单体宇宙',detail:rule},f);
          return;
        }
        const need=A.need(i,n),unit=['','','','','级设施','Hm 消耗','次实付升阶',''][i];
        const extra=r.owned.includes('P27')?'\n额外奖励 '+r.bonus[i+11]+'/100':'';
        const remaining=B.sub(need,r.progress[i]);
        const rate=inputs&&B.gt(inputs[i],0)?A.progressRate(state(),x,i,inputs[i]):null;
        let note=rate?estimate(remaining,rate,unit):'暂停：暂无对应产出';
        if(i===6&&!r.high)note='暂停：进入高阶后可通过实付升阶获取';
        if(i===7&&R.stage(x)!==3)note='暂停：等待本轮创建无限盒子';
        if(i===4&&r.fac.every((value,j)=>value===C.facilities[j][1]))note='暂停：设施已满级';
        if(i===4&&r.id===6)note='暂停：本次挑战禁用设施';
        if(i===6&&inputs&&B.gt(inputs[8]||0,0))note+='，或按自然产量估算 · '+estimate(remaining,A.progressRate(state(),x,i,inputs[8]),'');
        if(!inputs)note=x.replay?'暂停：文明重演中':'暂停：科幻未启用';
        if(B.gte(r.progress[i],need))note='暂停：库存已达发放上限，剩余进度已保留';
        W.UI.Treasures.renderCard(a,{count:n,effect:total,source:origin,progress:r.progress[i],
          demand:need,status:note,detail:rule+extra},f);
      };
    });
    const trials=C.trials.map(([title,desc,goal,reward],i)=>{
      const a=item(challengeList,title.split('\n')[0],'目标 · '+goal);
      const prize=document.createElement('small');
      prize.className='challenge-prize';prize.textContent='首通 · '+reward;
      a.hint.after(prize);
      W.UI.Reading.challenge(a.title,()=>({target:goal,rule:desc,reward,status:a.hint.textContent,
        notes:['从单体开始，使用独立的临时资源。达标自动通关，途中退出不带回进度。']}));
      a.row.dataset.catalogSystem='科幻';a.row.dataset.challengeKey='reality'+i;a.row.hidden=true;
      const b=button(a.tools,'开始挑战',()=>current()?.trial?.id===i?send('exit'):send('start',i),'primary-button');
      return (s,x)=>{
        const playing=x?.trial?.id===i,completed=!!x?.wins?.[i];
        a.row.hidden=!S.active(s)||!R.achieved(s,C.trialUnlock[i])||
          (s.hideCompletedChallenges&&completed&&!playing);
        if(a.row.hidden)return;
        const requirements=i===3?[]:i===0?['C5']:['C5','C6'];
        const missing=requirements.filter(k=>!W.Meta.Infinity.has(s,k));
        let hint=playing?'进行中 · '+duration(x.trial.age)+' · 在现实操纵中推进':(completed?'已通关':'未通关')+' · 退出不带回进度';
        if(requirements.length)hint+=' · 通关需要 '+requirements.join('、')+(missing.length?'（尚缺 '+missing.join('、')+'）':'（已具备）');
        if(playing){
          const replay=W.Cultivation.ScienceReplay.hmFactor(s,x);
          if(replay>1)hint+=(x.rebuild.best==='0'?' · 基础重建 Hm ×':' · 文明重演 Hm ×')+f(replay);
        }
        if(playing&&i===3)hint+=' · 单体系数 N '+f(x.trial.n)+' / '+f(C.cageTarget);
        if(!x?.reality)hint+=' · 请先在本轮创建单体宇宙';
        text(a.hint,hint);
        text(b,playing?'退出挑战':'开始挑战');
        b.disabled=locked()||!S.active(s)||!x?.reality||!!x.replay||W.Cultivation.Adventurer?.inHeart(s)||!!s.activeChallenge||!!x.trial&&!playing;
      };
    });
    return (treasures=false)=>{
      const s=state(),x=S.get(s);
      if(!treasures){trials.forEach(fn=>fn(s,x));return;}
      let inputs;
      if(x?.reality&&S.active(s)&&!x.replay){
        const v=R.view(s,x),rates=A.previewRates(s,x,null,v);
        inputs=[A.previewHm(s,x,v),...rates.slice(0,3),1,1,1,rates[3],v.k>=99?B.div(rates[2],100):null];
      }
      relics.forEach(fn=>fn(x,inputs));
    };
  }
  W.UI.Reality=Object.freeze({create});
})(window.WIS);
