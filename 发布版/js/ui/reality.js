(function defineRealityUI(W){
  'use strict';
  const {Reality:A,RealityConfig:C,RealityModel:R,Science:S,ScienceEconomy:D}=W.Cultivation;
  const {Runtime,BigNum:B}=W.Core;
  function create({el,item,button,select,text,act,f,explain,estimate,preview,showAuto,locked,panels,tabs,treasureList,challengeList,ctx}){
    const state=()=>Runtime.getState(),current=()=>S.get(state()),send=(key,v)=>act('reality',key,v);
    const duration=t=>ctx.formatElapsedTime(Math.floor(t));
    const stage=k=>k===1?'单体 N':k===2?'多元 N²':'N^'+k;
    const guide=explain(panels.reality,'现实度与宇宙突破怎么推进',true);
    text(guide.body,[
      '现实度 Hm 用于建造设施、研发科技、购买改写和突破。优先升级康德计数器提高基础产量。前四座设施的有效等级等于实际等级乘以设施强度。',
      '两台生成器中较弱的一台决定单体系数 N 的基础产量，比较时将 J 秒产除以 10。进入多元后，N 推动多元系数 N² 增长。两种系数都能提高 Hm 产量。',
      '进入 N³ 后，积累当前高阶系数并消耗无限点升阶。到达 N⁹⁹ 后可创建无限盒子。单体、多元和高阶系数的库存越高，新增产量越低，已有库存不会因此减少。',
      '科技中的数量级按 log₁₀(1 + 数值) 计算。峰值指达到过的最高余额，累计消耗只统计已花费的资源。基因表达强化提高 G21、G22、G24、G29、G30、G33 的相关加成。'
    ].join('\n'));
    const stats=item(panels.reality,'现实度','');
    const next=item(panels.reality,'宇宙突破','');
    const advance=button(next.tools,'突破',()=>send('advance'),'primary-button');
    const promote=button(next.tools,'升阶',()=>send('promote'));
    promote.dataset.wide='';
    const leave=button(stats.tools,'退出挑战',()=>send('exit'));
    const laws=item(panels.laws,'改写位置','');
    button(laws.tools,'应用推荐组合',()=>send('recommend'));
    const choose=item(panels.P,'现实宝物定向','P25 · 指定一种现实宝物，进度翻倍。');
    const focus=select(choose.tools,'现实宝物',C.relics.map(([label],i)=>[i,label]),v=>send('focus',+v));
    // Recompute only open previews on the active page. Compare the same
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
      const base=A.previewRates(s,x,null,v,a),result=A.previewRates(s,after,null,nv,b);
      for(const j of [0,1,2,3]){
        if(j===1&&k<2||j===2&&k<3||j===3&&phase!==3)continue;
        add(['单体','多元','高阶','盒子'][j]+'系数（科幻产出）',base[j],result[j]);
      }
      if(rows.length===1)rows.push('当前条件下，所列资源的基础秒产没有变化。其他效果见项目说明。');
      return rows.join('\n');
    }
    function currentEffect(s,x,v,id){
      const {Dg,order:k,r,p,u,z,w,has,amp,Uc,Vc}=v;
      const times=n=>'×'+f(n),mult=n=>times(1+n);
      switch(id){
        case 'G21':return '单体 '+mult(.25*x.locks*Dg)+' · 每次表达 ×'+(1.003+.00003*Uc).toFixed(6);
        case 'G22':return '生成器 '+times((1+.2*p*Dg)*(1+.05*Uc));
        case 'G24':return '多元 '+mult(.12*u*Dg);
        case 'G25':return '强化系数 +'+f(.03*v.v)+' · 生成器 '+mult(.06*Vc);
        case 'G27':return '指数 +'+f(.004*Math.log10(k));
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
        case 'M27':return '高阶 '+mult(.011*k);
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
      G27:'指数增量 = 0.004 × log₁₀(宇宙阶数)。',
      G33:'高阶倍率 = 1 + 0.04 × 单体数量级 × 基因表达强化系数。全局指数加成 = 0.02% × 宇宙阶数 ÷ (宇宙阶数 + 80)。',
      M26:'Token 追加指数 = 1 + 0.05 × ln(1 + 多元数量级 ÷ 2)。ln 为自然对数。',
      G35:'盒子数量级 z 超过 10 后按 20 − 100 ÷ z 计算，指数增量最多 0.2，另受 G36 强化。',
      G36:'峰值数量级 p 超过 20 后按 40 − 400 ÷ p 强化 G35，最高为原增量的 3 倍。',
      M35:'盒子数量级 z 超过 10 后按 20 − 100 ÷ z 计算。现实度指数增量 = 0.012 × log₁₀(1 + 有效数量级)。',
      P35:'盒子数量级 z 超过 10 后按 20 − 100 ÷ z 计算，进度倍率最高 ×3.4。',
      P29:'高阶库存衰减指数 = 基础指数 ÷ (1 + 0.04 × 现实度峰值数量级)。基础为 0.5，研发 G28 后为 0.35。',
      R11:'现实度加成 = 2.5% × log₁₀(1 + 设备累计支出 ÷ 1e45)，最高 15%。重点强化仅提高分形加成。'
    };
    const rows=[];
    function project(parent,id,name,effect,level){
      const row=item(parent,id+' · '+name,effect);
      const type=id[0],i=+id[1],facility=type==='F',sim=type==='S',law=type==='R',tech=!facility&&!sim;
      row.row.dataset.scienceTech=id;
      const formula=formulas[id];
      const check=sim?null:explain(row.info.parentNode,formula?'计算方式与产量预览':'预览产量变化');
      const buy=button(row.tools,tech?'研发':'升级',()=>{
        const x=current(),r=R.run(x),fee=A.cost(x,id,state());
        if(D.cmp(D.sub(r.hm,r.reserve),fee)>=0)return send('buy',id);
        if(!sim&&window.confirm('本次需支付 '+f(fee)+' Hm，将动用突破预留。确认购买？'))send('confirm',id);
      },'primary-button');
      buy.dataset.realityBuy=id;
      const more=button(row.tools,sim?'批购':'批量升级',()=>send('batch',id));
      const toggle=button(row.tools,'启用',()=>send(R.acquired(current(),'P36')?'boost':'law',id));
      const order=button(row.tools,'置顶',()=>send('priority',id));
      const auto=button(row.tools,'自动',()=>sim?send('sim',i):send('block',id));
      rows.push((s,x,page,v)=>{
        if(parent!==panels[page])return;
        const r=v?.r,p=x.prefs.reality,owned=r?.owned.includes(id);
        const full=facility&&r?.fac[i]===C.facilities[i][1];
        row.row.hidden=!r||sim&&!v.has('M36')||x.prefs.hideCompleted&&(full||owned&&!law);
        if(row.row.hidden)return;
        const why=A.reason(s,x,id),fee=owned||full?'0':A.cost(x,id,state());
        const tier=level===-1?'无限盒子':stage(level);
        const status=law&&owned?(v.law(id)?'生效中':'未启用'):owned?'已研发':full?'已满级':why;
        let suffix=tech?' · '+tier:facility?' '+r.fac[i]+' / '+C.facilities[i][1]:' '+r.sim[i]+' 级';
        text(row.title,(facility?'F'+(i+1):id)+' · '+name+suffix);
        if(sim){
          const factors=n=>[[.1],[.08,.03],[.06]][i].map(d=>'×'+(1+n*d).toFixed(2)).join('、');
          text(row.info,effect+'　'+factors(r.sim[i])+' → '+factors(r.sim[i]+1));
        }
        const note=[status];
        if(check){
          const canPreview=!full&&(!why||law&&owned&&!v.law(id))&&(!owned||law&&!v.law(id));
          check.details.hidden=!canPreview&&!formula;
          if(!check.details.hidden&&check.details.open){
            text(check.body,[formula,canPreview?projectPreview(s,x,v,id):''].filter(Boolean).join('\n'));
          }
        }
        if(facility&&i<4)note.push('有效等级 '+f(r.fac[i]*v.E));
        if(id==='F2')note.push('生成器 '+(v.has('G32')?'和单体 ':'')+'×'+f(v.W3));
        if(tech&&owned&&(law?v.law(id):v.has(id))){
          const live=currentEffect(s,x,v,id);
          if(live)note.push('当前 '+live);
        }
        if(id==='G33'&&v.k>=level&&!x.trial){
          const bonus=((R.dimensionExponent(v.k)-1)*100).toFixed(4);
          note.push((owned?'当前':'研发后')+' J、战力指数 +'+bonus+'%');
        }
        if(tech&&!owned&&!S.known(x,id))note.push('首次需手动研发');
        if(id==='R11')note.push('设备实付 '+f(r.paid)+' Token');
        if(!owned&&!full)note.push(f(fee)+' Hm',D.cmp(r.hm,fee)<0?'余额不足':D.cmp(D.sub(r.hm,r.reserve),fee)<0?'需动用预留':'');
        if(owned&&law&&v.amp(id)>1)note.push('加成部分 ×'+v.amp(id).toFixed(2));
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
      });
    }
    C.facilities.forEach(([name,,, ,desc],i)=>project(panels.reality,'F'+i,name,desc));
    C.simulations.forEach(([name,,,desc],i)=>project(panels.reality,'S'+i,name,desc));
    for(const [id,name,k,,,effect] of C.items)project(panels[id[0]]||panels.laws,id,name,effect,k);
    function input(parent,label,change){
      const wrap=el(parent,'label','sci-note',label+' ');
      const field=el(wrap,'input','sci-select');
      field.size=9;field.addEventListener('change',()=>change(field.value.trim()));
      return value=>{if(document.activeElement!==field)field.value=value;};
    }
    const presets=[0,1,2].map(i=>{
      const a=item(panels.laws,'预设 '+(i+1),'');
      button(a.tools,'保存当前',()=>send('save',[i]));
      button(a.tools,'应用',()=>send('load',[i]));
      const set=input(a.tools,'到达阶数时切换（0 关闭）',v=>send('switchAt',[i,+v]));
      return (s,p)=>{
        a.row.hidden=!R.acquired(current(),'P21')&&!R.achieved(s,17);
        text(a.info,(p.presets[i].join('、')||'空')+' · 重点 '+(p.targets[i]||'无'));
        set(p.switchAt[i]);
      };
    });
    const settings=item(panels.auto,'现实操纵','科技和改写沿用自动研发开关，只复购已学项目。自动突破负责进入多元和高阶，自动升阶从 N³ 起单独生效。进入多元及首次进入或恢复高阶前，每笔 Hm 收入预留 28%，攒够本次突破费后停止预留。');
    const policies=['按置顶顺序购买，其余优先低价项目。','优先购买提高高阶产量的科技和前置。','优先发展高阶，从第 99 阶起预留 2,000 亿 Hm 造盒。','第 99 阶起，等盒前设施、科技与改写全部购齐后再自动造盒。'];
    const strategy=select(settings.tools,'现实购买策略',['均衡发展','优先升阶','优先造盒','全部收集'].map((t,i)=>[i,t]),v=>send('strategy',+v));
    const toggles=Object.entries({auto:['自动突破至高阶',2],upgrade:['自动设施',15],ascend:['自动升阶',19],protect:['C8 专款 10 亿无限点',23],box:['自动造盒',2]}).map(([key,[label,gate]])=>{
      const b=button(settings.tools,label,()=>send(key));
      b.dataset.wide='';b.dataset.realityAuto=key;
      return (s,p)=>{b.hidden=key!=='upgrade'&&!R.achieved(s,gate)&&!(['ascend','protect'].includes(key)&&R.run(current()).high);showAuto(b,p[key],label+' · ');};
    });
    const limits=item(panels.auto,'自动升阶与模拟','自动升阶时，无限点保底与 C8 专款相加。48 项现实科技、12 条改写全部研发且五座设施全部满级后，按开启顺序自动投资长期模拟，并保留设置的 Hm。');
    const hold=input(limits.tools,'无限点保底',v=>send('hold',v));
    const stop=input(limits.tools,'停在第几阶',v=>send('stop',+v));
    const floor=input(limits.tools,'模拟 Hm 保底',v=>send('floor',v));
    function render(s,x,page){
      const v=R.view(s,x),p=x.prefs.reality;
      tabs.reality.hidden=tabs.laws.hidden=!v;
      choose.row.hidden=!v?.has('P25');
      settings.row.hidden=limits.row.hidden=!v;
      rows.forEach(draw=>draw(s,x,page,v));
      if(!v)return;
      const {k,r,phase}=v,H=W.Meta.HighMultiverse,I=W.Meta.Infinity;
      if(page==='P')focus.value=p.focus;
      if(page==='auto'){
        strategy.value=p.strategy;toggles.forEach(draw=>draw(s,p));hold(p.hold);stop(p.stop);floor(p.floor);
        text(settings.hint,policies[p.strategy]+' 预留 '+f(r.reserve)+' Hm · 优先顺序 '+(p.order.join(' → ')||'按实价')+' · 禁止自动 '+(p.blocked.join('、')||'无'));
      }
      if(page==='laws'){
        text(laws.title,v.has('P36')?'已购改写全部生效':'改写位置 '+r.laws.length+' / '+R.slots(s,x));
        text(laws.info,'P21 开放 1 个位置，达到第 2、3、10、40、80 阶各增加 1 个。R04 常驻，不占位置。其余已购改写可免费切换。P36 后仅 R02、R04、R05 不可重点强化。');
        text(laws.hint,'重点 '+(p.boost||'未选择')+(p.boost&&(!v.has('P36')||!v.law(p.boost))?'（未生效）':''));
        presets.forEach(draw=>draw(s,p));
      }
      if(page!=='reality')return;
      leave.hidden=!x.trial;
      text(stats.title,(x.trial?C.trials[r.id][0].split('\n')[0]+' · ':'')+f(r.hm)+' Hm　+'+f(A.previewHm(s,x,v))+' / 秒');
      const total=r.fac.reduce((a,b)=>a+b,0),tech=r.owned.filter(id=>id[0]!=='R').length;
      const summary=['峰值 '+f(r.peak),'已用 '+f(r.spent),'预留 '+f(r.reserve),'本轮 '+duration(r.age),
        '设施 '+total+'/48','科技 '+tech+'/48','改写 '+(r.owned.length-tech)+'/12'];
      {
        const remaining=C.items.filter(([id,,level])=>!r.owned.includes(id)&&(level<0?phase===3:level<=k));
        summary.push('本阶段剩余科技与改写 '+f(remaining.reduce((a,b)=>D.add(a,A.cost(x,b[0],s)),'0'))+' Hm');
      }
      const penalty=S.penalize(s,'hm',r.hm,B.ONE);
      if(B.lt(penalty,1))summary.push('古戈尔惩罚 ×'+f(penalty));
      summary.push('设施支出 '+f(r.facSpent||0)+' Hm');
      summary.push('现实宝物 '+r.stock.reduce((a,b)=>a+b,0)+' 件 · P23、P24 进度倍率 ×'+Number(A.progress(s,x)).toFixed(3));
      if(r.complete!=null)summary.push('收集 '+duration(r.complete));
      if(x.history.boxBest!=null)summary.push('首次造盒 '+duration(x.history.boxFirst)+' · 最快 '+duration(x.history.boxBest));
      text(stats.info,summary.join(' · '));
      text(stats.hint,'基础现实度来自康德计数器与宇宙进度 · 设施强度 ×'+v.E.toFixed(3)+' · 基因表达强化 ×'+v.Dg.toFixed(3));
      const shared=H.get(s).order;
      text(next.title,(x.trial?'挑战':'科幻')+'可用 '+stage(k)+(phase===3?' · 无限盒子':'')+'　共享已购高阶 '+(shared==='0'?'无':H.symbol(shared)));
      const first=k===2&&(x.trial||!H.unlocked(s)),gate=k===1?'C5':k===2?'C6':'C8';
      const stock=['N '+f(v.n)];if(k>=2)stock.push('N² '+f(v.b));if(k>=3)stock.push('高阶系数 '+f(v.h));
      stock.push(f(x.trial?r.points:I.get(s).points)+' 无限点');
      const fee=A.feeFor(x);
      const req=k===1?'N ≥ 1,000':k===2?'N² ≥ 10'+(first?' · 500 无限点':' · 恢复已购阶位'):'第 99 阶及以上 · 高阶系数 ≥ 10';
      if(phase!==3&&!(x.trial&&k>=3))stock.push('需 '+gate+(I.has(s,gate)?' ✓':' 未取得')+' · '+req+' · '+f(fee)+' Hm');
      text(next.info,stock.join(' · '));
      advance.hidden=phase===3||!!x.trial&&k>=3;
      text(advance,k===1?'进入多元':k===2?first?'进入 N³':'恢复高阶':'创建无限盒子');
      advance.disabled=locked()||!I.has(s,gate)||D.cmp(r.hm,fee)<0||(k===1?B.lt(v.n,1000):k===2?B.lt(v.b,10)||first&&!x.trial&&B.lt(I.get(s).points,500):k<99||B.lt(v.h,10));
      promote.hidden=k<3;
      const notes=[];
      if(k>=3){
        const preview=x.trial?null:H.preview(s),cost=preview?.cost??H.price(String(k));
        text(promote,'升至 '+stage(k+1)+' · '+f(cost)+' 无限点');
        promote.disabled=locked()||(preview?!preview.allowed:r.points<Number(cost)||B.lt(r.h,10));
        if(preview){
          const after=A.previewRates(s,x,{k:k+1,h:preview.nextAmount})[2];
          notes.push('升阶后高阶系数 '+f(preview.nextAmount)+' · 科幻产量 '+f(after)+' / 秒');
        }
        if(!x.trial&&r.high)notes.push('无限点保底 '+f(p.hold)+' · C8 专款 '+(p.protect&&!I.has(s,'C8')?'10 亿':'0'));
        if(k>=p.stop)notes.push('已到自动停阶目标');
        if(k>=99&&phase!==3&&!x.trial)notes.push('造盒尚缺 '+f(D.cmp(fee,r.hm)>0?D.sub(fee,r.hm):0)+' Hm');
      }
      if(p.strategy===3&&k>=99&&phase!==3){
        const blocked=A.projects.find(id=>!A.reason(s,x,id)&&(id[0]==='F'?!p.upgrade:!S.known(x,id)||!x.prefs.auto.research||p.blocked.includes(id)));
        if(blocked)notes.push('收集等待授权 · '+blocked);
      }
      if(x.trial)notes.push(C.trials[r.id][1]+' 目标 '+C.trials[r.id][2]);
      if(r.id===2){
        const left=t=>f(100/(1+t/300)**.6)+'%';
        notes.push('当前剩余产量 '+left(r.age)+' · 60 秒后 '+left(r.age+60));
      }
      if(r.id===3)notes.push('单体系数 N '+f(r.n)+' / '+f(C.cageTarget)+'，达标自动通关');
      if(r.restoredAt!=null&&r.age-r.restoredAt<600)notes.push('高阶重建 +20% · 剩余 '+duration(600-r.age+r.restoredAt));
      text(next.hint,notes.join(' · '));
    }
    const relics=C.relics.map(([label,source,,effect],i)=>{
      const a=item(treasureList,label,'获取 · '+source+'，积累 1 点。效果 · '+effect.replace(/([0-9])m/g,'$1 × 件数'));
      a.row.dataset.catalogSystem='科幻';a.row.dataset.realityRelic=i;a.row.classList.add('treasure-card');a.row.hidden=true;
      return (x,inputs)=>{
        const r=R.run(x),n=(r?.stock||x?.spaceStock)?.[i]||0;
        W.UI.Treasures.showCard(a.row,!r&&!n);
        if(!r&&!n)return;
        text(a.title,label+' ×'+n+(r?' · 生效倍率 ×'+f(1+n*[.04,.04,.05,.05,.02,.03,.03,.06][i]):' · 暂未生效'));
        if(!r){text(a.hint,'等待本轮创建单体宇宙');return;}
        const need=A.need(i,n),unit=['','','','','级设施','Hm 消耗','次实付升阶',''][i];
        const extra=r.owned.includes('P27')?' · 额外奖励 '+r.bonus[i+11]+'/100':'';
        const remaining=B.sub(need,r.progress[i]);
        const rate=inputs&&B.gt(inputs[i],0)?A.progressRate(state(),x,i,inputs[i]):null;
        let note=inputs?rate?estimate(remaining,rate,unit):' · 暂无对应产出':'';
        if(inputs&&i===6&&!R.run(x).high)note=' · 进入高阶后可通过实付升阶获取';
        if(inputs&&i===7&&R.stage(x)!==3)note=' · 等待本轮创建无限盒子';
        if(i===4&&r.fac.every((value,j)=>value===C.facilities[j][1]))note=' · 设施已满级';
        if(i===4&&r.id===6)note=' · 本次挑战禁用设施';
        if(i===6&&inputs&&B.gt(inputs[8]||0,0))note+='，或按自然产量估算'+estimate(remaining,A.progressRate(state(),x,i,inputs[8]),'');
        if(!inputs)note=' · 当前暂停';
        if(B.gte(r.progress[i],need))note=' · 库存已达发放上限，剩余进度已保留';
        text(a.hint,'进度 '+f(r.progress[i])+' / '+f(need)+extra+note);
      };
    });
    const trials=C.trials.map(([title,desc,goal,reward],i)=>{
      const a=item(challengeList,title.split('\n')[0],desc+' 目标 '+goal+' · 首通奖励 '+reward);
      a.row.dataset.catalogSystem='科幻';a.row.dataset.challengeKey='reality'+i;a.row.hidden=true;
      const b=button(a.tools,'开始挑战',()=>current()?.trial?.id===i?send('exit'):send('start',i),'primary-button');
      return (s,x)=>{
        const playing=x?.trial?.id===i,completed=!!x?.wins?.[i];
        a.row.hidden=!S.active(s)||!R.achieved(s,C.trialUnlock[i])||
          (s.hideCompletedChallenges&&completed&&!playing);
        if(a.row.hidden)return;
        const requirements=i===3?[]:i===0?['C5']:['C5','C6'];
        const missing=requirements.filter(k=>!W.Meta.Infinity.has(s,k));
        let hint=playing?'进行中 · '+duration(x.trial.age)+' · 在现实操纵中推进':(completed?'已通关':'未通关')+' · 从单体开始，使用独立的临时资源。达标自动通关，途中退出不带回进度';
        if(requirements.length)hint+=' · 通关需要 '+requirements.join('、')+(missing.length?'（尚缺 '+missing.join('、')+'）':'（已具备）');
        if(playing&&i===3)hint+=' · 单体系数 N '+f(x.trial.n)+' / '+f(C.cageTarget);
        if(!x?.reality)hint+=' · 请先在本轮创建单体宇宙';
        text(a.hint,hint);
        text(b,playing?'退出挑战':'开始挑战');
        b.disabled=locked()||!S.active(s)||!x?.reality||!!x.replay||!!s.activeChallenge||!!x.trial&&!playing;
      };
    });
    render.catalog=(treasures=false)=>{
      const s=state(),x=S.get(s);
      if(!treasures){trials.forEach(fn=>fn(s,x));return;}
      let inputs;
      if(x?.reality&&S.active(s)&&!x.replay){
        const v=R.view(s,x),rates=A.previewRates(s,x,null,v);
        inputs=[A.previewHm(s,x,v),...rates.slice(0,3),1,1,1,rates[3],v.k>=99?B.div(rates[2],100):null];
      }
      relics.forEach(fn=>fn(x,inputs));
    };
    return render;
  }
  W.UI.Reality=Object.freeze({create});
})(window.WIS);
