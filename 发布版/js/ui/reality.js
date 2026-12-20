(function defineRealityUI(W){
  'use strict';
  const {Reality:A,RealityConfig:C,RealityModel:R,Science:S,ScienceEconomy:D}=W.Cultivation;
  const {Runtime,BigNum:B}=W.Core;
  function create({el,item,button,select,text,act,f,showAuto,locked,panels,tabs,treasureList,challengeList,ctx}){
    const state=()=>Runtime.getState(),current=()=>S.get(state()),send=(key,v)=>act('reality',key,v);
    const duration=t=>ctx.formatElapsedTime(Math.floor(t));
    const stage=k=>k===1?'单体 N':k===2?'多元 N²':'N^'+k;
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
    const rows=[];
    function project(parent,id,name,effect,level){
      const row=item(parent,id+' · '+name,effect);
      const type=id[0],i=+id[1],facility=type==='F',sim=type==='S',law=type==='R',tech=!facility&&!sim;
      row.row.dataset.scienceTech=id;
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
    const settings=item(panels.auto,'现实操纵','科技和改写沿用自动研发开关，只复购已学项目。自动突破负责进入多元和高阶，自动升阶从 N³ 起单独生效。升维前预留每笔 Hm 收入的 28%，优先造盒从 N^99 起预留 2,000 亿 Hm。');
    const strategy=select(settings.tools,'现实购买策略',['均衡发展','优先升阶','优先造盒','全部收集'].map((t,i)=>[i,t]),v=>send('strategy',+v));
    const toggles=Object.entries({auto:['自动突破至高阶',2],upgrade:['自动设施',15],ascend:['自动升阶',19],protect:['C8 专款 10 亿无限点',23],box:['自动造盒',2]}).map(([key,[label,gate]])=>{
      const b=button(settings.tools,label,()=>send(key));
      b.dataset.wide='';b.dataset.realityAuto=key;
      return (s,p)=>{b.hidden=key!=='upgrade'&&!R.achieved(s,gate)&&!(['ascend','protect'].includes(key)&&R.run(current()).high);showAuto(b,p[key],label+' · ');};
    });
    const limits=item(panels.auto,'自动升阶与模拟','无限点保底与 C8 专款分开计算。有限项目集齐后才会自动投资，按开启顺序执行。');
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
        text(settings.hint,'预留 '+f(r.reserve)+' Hm · 优先顺序 '+(p.order.join(' → ')||'按实价')+' · 禁止自动 '+(p.blocked.join('、')||'无'));
      }
      if(page==='laws'){
        text(laws.title,v.has('P36')?'已购改写全部生效':'改写位置 '+r.laws.length+' / '+R.slots(s,x));
        text(laws.info,'P21 开放改写，R04 常驻且不占位置。其余改写可免费切换。');
        text(laws.hint,'重点 '+(p.boost||'未选择')+(p.boost&&(!v.has('P36')||!v.law(p.boost))?'（未生效）':''));
        presets.forEach(draw=>draw(s,p));
      }
      if(page!=='reality')return;
      leave.hidden=!x.trial;
      text(stats.title,(x.trial?C.trials[r.id][0].split('\n')[0]+' · ':'')+f(r.hm)+' Hm　+'+f(R.hm(s,x))+' / 秒');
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
      summary.push('现实宝物 '+r.stock.reduce((a,b)=>a+b,0)+' 件 · 科幻进度 ×'+Number(A.progress(s,x)).toFixed(3));
      if(r.complete!=null)summary.push('收集 '+duration(r.complete));
      if(x.history.boxBest!=null)summary.push('首次造盒 '+duration(x.history.boxFirst)+' · 最快 '+duration(x.history.boxBest));
      text(stats.info,summary.join(' · '));
      text(stats.hint,'基础现实度来自康德计数器与宇宙进度 · 设施强度 ×'+v.E.toFixed(3)+' · 基因表达 ×'+v.Dg.toFixed(3));
      const shared=H.get(s).order;
      text(next.title,(x.trial?'挑战':'科幻')+'可用 '+stage(k)+(phase===3?' · 无限盒子':'')+'　共享已购高阶 '+(shared==='0'?'无':H.symbol(shared)));
      const first=k===2&&(x.trial||!H.unlocked(s)),gate=k===1?'C5':k===2?'C6':'C8';
      const stock=['N '+f(v.n)];if(k>=2)stock.push('N² '+f(v.b));if(k>=3)stock.push('h '+f(v.h));
      stock.push(f(x.trial?r.points:I.get(s).points)+' 无限点');
      const fee=A.feeFor(x);
      const req=k===1?'N ≥ 1,000':k===2?'N² ≥ 10'+(first?' · 500 无限点':' · 恢复已购阶位'):'N^99 及以上 · h ≥ 10';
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
          const after=R.rates(s,x,{k:k+1,h:preview.nextAmount})[2];
          notes.push('升阶后 h '+f(preview.nextAmount)+' · 科幻基础产量 '+f(after)+' / 秒');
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
      if(r.id===3)notes.push('多元以上科技、改写与现实重构仪禁用');
      if(r.restoredAt!=null&&r.age-r.restoredAt<600)notes.push('高阶重建 +20% · 剩余 '+duration(600-r.age+r.restoredAt));
      text(next.hint,notes.join(' · '));
    }
    const relics=C.relics.map(([label,source,,effect],i)=>{
      const origin=source.replace('1 点 n','1 点单体系数 N').replace('1 点 b','1 点多元系数 N²').replace('1 点 x','1 点盒子系数').replace('点 h','点高阶系数');
      const a=item(treasureList,label,'获取 · '+origin+'，积累 1 点。效果 · '+effect.replace(/([0-9])m/g,'$1 × 件数'));
      a.row.dataset.catalogSystem='科幻';a.row.dataset.realityRelic=i;a.row.classList.add('treasure-card');a.row.hidden=true;
      return x=>{
        const r=R.run(x),n=(r?.stock||x?.spaceStock)?.[i]||0;
        W.UI.Treasures.showCard(a.row,!r&&!n);
        if(!r&&!n)return;
        text(a.title,label+' ×'+n+(r?' · 生效倍率 ×'+f(1+n*[.04,.04,.05,.05,.02,.03,.03,.06][i]):' · 暂未生效'));
        text(a.hint,r?'进度 '+f(r.progress[i])+' / '+f(A.need(i,n))+' · 额外奖励 '+r.bonus[i+11]+'/100':'等待本轮创建单体宇宙');
      };
    });
    const trials=C.trials.map(([title,desc,goal,reward],i)=>{
      const a=item(challengeList,title.split('\n')[0],desc+' 目标 '+goal+' · 首通奖励 '+reward);
      a.row.dataset.catalogSystem='科幻';a.row.dataset.challengeKey='reality'+i;a.row.hidden=true;
      const b=button(a.tools,'开始挑战',()=>current()?.trial?.id===i?send('exit'):send('start',i),'primary-button');
      return (s,x)=>{
        a.row.hidden=!S.active(s)||!R.achieved(s,C.trialUnlock[i]);
        if(a.row.hidden)return;
        const playing=x?.trial?.id===i;
        const requirements=i===3?[]:i===0?['C5']:['C5','C6'];
        const missing=requirements.filter(k=>!W.Meta.Infinity.has(s,k));
        let hint=playing?'进行中 · '+duration(x.trial.age)+' · 在现实操纵中推进':(x?.wins?.[i]?'已通关':'未通关')+' · 从单体开始，临时无限点与主线隔离';
        if(requirements.length)hint+=' · 通关需要 '+requirements.join('、')+(missing.length?'（尚缺 '+missing.join('、')+'）':'（已具备）');
        if(playing&&i===3)hint+=' · n '+f(x.trial.n)+' / '+f(C.cageTarget);
        text(a.hint,hint);
        text(b,playing?'退出挑战':'开始挑战');
        b.disabled=locked()||!S.active(s)||!x?.reality||!!x.replay||!!s.activeChallenge||!!x.trial&&!playing;
      };
    });
    render.catalog=()=>{const s=state(),x=S.get(s);relics.forEach(fn=>fn(x));trials.forEach(fn=>fn(s,x));};
    return render;
  }
  W.UI.Reality=Object.freeze({create});
})(window.WIS);
