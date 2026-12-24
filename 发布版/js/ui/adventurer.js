(function defineAdventurerUI(W){
  'use strict';
  const A=W.Cultivation.Adventurer,C=W.Cultivation.AdventurerConfig,R=W.Core.Runtime,B=W.Core.BigNum;
  const $=id=>document.getElementById(id);
  const phases=['凡人','新生神','上位神','主神','创世神'];
  const ledger={P:'战力',U:'单体',V:'多元',H:'高阶多元',B:'盒子'};
  function create(ctx){
    const facade=ctx.session?ctx.session.facade('adventurer',A):A;
    const text=ctx.setTextIfChanged,fmt=n=>ctx.format(B.BN(W.Cultivation.ScienceEconomy.project(n)),2);
    const levelText=n=>typeof n==='string'||n>=1e10?fmt(n):String(n);
    const wholeCount=W.UI.Format.count, lastGate=C.evolution[C.evolution.length-1][1];
    const totalGrowth=n=>n<lastGate?wholeCount(n):fmt(n);
    const el=(p,t,c='',label='')=>{const a=document.createElement(t);a.className=c;a.textContent=label;p.append(a);return a;};
    const btn=(p,label,fn,c='secondary-button')=>{
      const b=el(p,'button',c,label);b.type='button';b.addEventListener('click',fn);return b;
    };
    const card=(p,title,desc='')=>{
      const row=el(p,'article','item-row sci-row'),body=el(row,'div','item-content');
      const name=el(body,'h2','',title),info=el(body,'p','',desc),hint=el(body,'small','sci-note'),tools=el(row,'div','sci-tools');
      return {row,name,info,hint,tools};
    };
    let busy=false,page=0;
    const reading=W.UI.Reading;
    const tierName=t=>'ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ'[t-1]+'阶';
    const phrase=desc=>desc.replace('重练 经验','重练经验').replace(/等级双产/g,'等级提供的 J 和战力').replace('兼职参数 p','兼职对升级需求的影响');
    function jobDetails(){
      const s=R.getState(),x=A.get(s),v=A.profile(s,x);
      return {title:'升级经验',lead:fmt(A.experience(x))+' / '+fmt(v.need),refresh:true,
        rows:[['当前等级',String(x.level)],['基础需求',levelText(x.level)+' × 10 = '+fmt(x.god?v.need:10*x.level)],['有效兼职',v.m+' 份'],
          ['兼职参数',Math.round(v.p*100)+'%'],['升级需求',fmt(v.need)],
          '同阶多启用一个职业，通常多一份兼职。兼职提高升级所需经验。',
          '合并职业和神话豁免可减少计入的份数。登神后不再计算兼职。',
          '职业加成影响等级提供的 J 和战力。带 ★ 的称号也按职业就职。'],
        detail:[['普通兼职上限倍率','×'+fmt(1+1.25*v.p)],v.b?'魔力附刃生效，其中一份兼职的上限倍率为 ×4.8。':'',
          '基础需求为等级 ×10。按兼职参数提高指数，最高不超过基础需求乘以各份上限倍率。']};
    }
    const evolution=C.selfEvolution;
    const growthFlow=(s,x,v)=>'+'+fmt(A.growthRate(s,x,v))+'/秒';
    function growthDetails(){
      const s=R.getState(),x=A.get(s),v=A.view(s),automatic=A.autoGrowth(s,x);
      return {title:'成长值',lead:'可用 '+fmt(x.balance),refresh:true,rows:[
        ['累计获得',totalGrowth(x.growth)],['成长值倍率','×'+fmt(v.gm)],(!automatic||x.pending>0)&&['待结算',fmt(x.pending)],
        (automatic||x.passive)&&['持续获得',growthFlow(s,x,v)],
        automatic&&['固有技能 · '+evolution.name,evolution.effect],
        automatic&&'升级获得的成长值另计。持续收入与灵魂回廊共用，未满 1 点的部分累计到下次。',
        ['洗礼可退',wholeCount(x.refund)],'就职和学习技能消耗可用成长值。',
        !automatic&&'16 级起可在行动页转生，领取待结算的成长值。若成长值已自动结算，仍可首次转生。']};
    }
    function yieldDetails(){
      const s=R.getState(),x=A.get(s),v=A.view(s);
      return x.god?{title:'神力',lead:'+'+fmt(v.mana)+'/秒',rows:[['持有',fmt(x.mana)],['累计',fmt(x.total)],
        ...v.selected.filter(y=>y.divinity).map(y=>[y.name,fmt(y.divinity)+'/秒']),['总倍率','×'+fmt(v.manaBoost)],'自然增长与讨伐所得合计后乘以倍率。'],refresh:true}:
      {title:'职业者等级产出',rows:[['等级提供的 J',fmt(v.joules)+'/秒'],['等级提供的战力',fmt(v.power)+'/秒'],'以上为套用全局效果前的产出。'],
        sources:['adventurerjoules','adventurerpower'],resources:['joules','power'],refresh:true};
    }
    function summaryReading(key){
      const s=R.getState(),x=A.active(s)&&A.get(s);
      if(!x)return null;
      if(x.heartRun)return {title:'挑战等级',rows:[heartLabel(x)],refresh:true};
      if(key==='adventurer-level')return jobDetails();
      if(key==='adventurer-growth')return growthDetails();
      if(key==='adventurer-divinity')return yieldDetails();
      if(key==='adventurer-fruit'){
        const v=A.view(s);
        return {title:'金苹果',lead:'持有 '+fmt(x.fruit),refresh:true,rows:[
          ['养分',fmt(x.food)+' / '+fmt(foodNeed(s,v))],['养分增长',fmt(v.food)+'/秒'],
          ...v.selected.filter(y=>y.food>0).map(y=>[y.name,fmt(y.food)+'/秒']),
          '积累养分可获得金苹果。']};
      }
      return null;
    }
    function monsterDetails(i){
      const s=R.getState(),x=A.get(s),v=A.view(s),y=v.rows.find(it=>it.i===i);
      const [title,,key,,full,width,base,,item,effect]=C.monsters[i];
      const rows=[['宝物',item+' ×'+x.items[i]],phrase(effect)+'每件 +'+fmt(v.perItem(i)*100)+'%。'];
      if(y) rows.push(['推荐'+ledger[key],fmt(y.req)],['达标比例',fmt(y.ratio*100)+'%'],
        y.r!==y.ratio&&['鉴定后',fmt(y.r*100)+'%'],['有效击败',fmt(y.q)+'/秒'],
        ['经验保留',fmt(100*y.retention)+'%'],['下件进度',fmt(x.progress[i])+' / '+fmt(y.cost)],
        ['进度增长',fmt(y.progress)+'/秒'],y.trackedFirst&&['迷宫的常客','追踪首件进度 ×1.5'],['本轮击败',fmt(x.kills[i])],
        y.food>0&&['养分',fmt(y.food)+'/秒'],y.divinity>0&&['神力',fmt(y.divinity)+'/秒']);
      const detail=[['每次基础经验',base],['满额至',full+' 级'],['基础衰减半宽',width+' 级'],
        '超过满额等级后，等级差越大，保留的经验越少。半宽越大，衰减越慢。'];
      if(y)detail.push(['经验倍率','×'+fmt(v.gain)],'每秒经验由有效击败次数、基础经验、经验保留率和倍率相乘得到。试炼限制可令经验归零。');
      return {title,lead:y?(v.selected.includes(y)?'讨伐中':'若选择此目标')+' · '+fmt(y.exp)+' 经验/秒':'尚未开放',rows,detail,refresh:true};
    }
    function huntDetails(){
      const s=R.getState(),x=A.get(s),v=A.view(s);
      if(x.heartRun)return {title:'高贵的心灵',rows:['挑战期间主线暂停，退出时在挑战页确认。']};
      return {title:'讨伐收益',lead:'+'+fmt(v.exp)+' 经验/秒',refresh:true,
        rows:[['有效击败',fmt(v.kills)+'/秒'],'每个目标单独结算，再把经验相加。'],
        links:v.selected.map(y=>[y.name+' · '+fmt(y.exp)+' 经验/秒',()=>monsterDetails(y.i)]).concat([['查看升级经验',jobDetails]])};
    }
    const locked=()=>busy||ctx.getCatchUpStatus().locked;
    async function act(...args){
      if(locked())return;
      busy=true;
      try{await ctx.performSavedAction(()=>facade.perform(R.getState(),...args),()=>{});}
      finally{
        busy=false;
        ctx.markPagesDirty(['actions','cultivation','challenges','treasures']);
        R.call('renderImmediately');
      }
    }
    const confirmAct=(msg,...args)=>{if(window.confirm(msg))act(...args);};
    function catalog(id){
      const list=$(id).querySelector('[data-catalog-system-group="职业者"]');
      list.querySelector('.catalog-empty')?.remove();return el(list,'div','item-list');
    }
    const root=$('adventurer-progress'),daily=$('adventurer-actions');
    const all=(p,labels,op)=>labels.map((label,i)=>btn(p,label,()=>act(op,i)));
    const mark=(b,on)=>{b.setAttribute('aria-pressed',String(!!on));b.classList.toggle('active',!!on);};
    function heartProgress(x){
      const t=x.heartRun.seconds,l=A.heartLevel(t),ratio=(t-A.heartTime(l))/(A.heartTime(l+1)-A.heartTime(l));
      return {t,l,exp:10*l*ratio};
    }
    const foodNeed=(s,o)=>o.is(5,6)&&!A.trial(s,7)?70000:100000;
    function renderSummary(s){
      const x=A.active(s)?A.get(s):null;
      ctx.setHiddenIfChanged($('adventurer-level-resource'),!x);
      ctx.setHiddenIfChanged($('adventurer-growth-resource'),!x||!!x.heartRun);
      const orchard=x&&!x.heartRun&&x.special.includes(4)&&x.cap<8000;
      ctx.setHiddenIfChanged($('adventurer-fruit-resource'),!orchard);
      ctx.setHiddenIfChanged($('adventurer-divinity-resource'),!x?.god||!!x.heartRun);
      if(!x)return false;
      const heart=x.heartRun?heartProgress(x):null;
      text($('adventurer-level-label'),heart?'挑战等级':'职业者等级');
      text($('adventurer-level'),'Lv.'+(heart?heart.l:levelText(x.level)));
      const profile=heart?null:A.profile(s,x),need=heart?10*heart.l:profile.need;
      text($('adventurer-exp'),!heart&&A.atLevelCap(x)?'等级已满':'经验 '+fmt(heart?heart.exp:A.experience(x))+' / '+fmt(need));
      if(!heart){
        if(orchard){
          text($('adventurer-fruit'),String(x.fruit));
          text($('adventurer-food'),'养分 '+fmt(x.food)+' / '+fmt(foodNeed(s,profile)));
        }
        text($('adventurer-growth'),fmt(x.balance));
        text($('adventurer-pending'),x.god?'累计 '+totalGrowth(x.growth):
          A.autoGrowth(s,x)?growthFlow(s,x,profile):'待结算 '+fmt(Math.floor(x.pending)));
        if(x.god){
          text($('adventurer-divinity'),fmt(x.mana));
          text($('adventurer-total-divinity'),'累计 '+fmt(x.total));
        }
      }
      return true;
    }
    const heartLabel=x=>{
      const {t,l,exp}=heartProgress(x);
      const target=[100,500,1000,3000,10000].find(v=>v>l)||Math.ceil((l+1)/10000)*10000;
      return '挑战 Lv.'+l+' · 经验 '+fmt(exp)+' / '+fmt(10*l)+' · 结算经验 ×'+fmt(1+l/100)+' · 成长 +'+fmt(100*A.heartGrowth(l))+'%'+' · 至 '+target+' 级约 '+fmt(A.heartTime(target)-t)+' 秒';
    };
    // A default target is not a pinned target. Only smart selection needs a pin.
    function targetControl(a,b,s,x,v,i,row){
      const name=C.monsters[i][0];
      b.hidden=false;
      if(!row){text(a.name,name);text(b,'未开放');mark(b,false);b.disabled=true;return;}
      const pinned=x.targets.includes(i),on=v.selected.includes(row),smart=v.smart;
      const single=v.slots===1,current=on&&!smart&&(single||v.rows.length===1);
      const status=smart?(pinned?' · 已固定':' · 自动选中'):pinned?' · 讨伐中':' · 默认目标';
      text(a.name,name+(current?' · 当前目标':on?status:''));
      if(current){b.hidden=true;return;}
      const label=smart?(pinned?'取消固定':'固定目标'):
        single?'切换目标':pinned?'移出讨伐':x.targets.length?'加入讨伐':'选为目标';
      text(b,label);
      mark(b,smart?pinned:on);
      b.disabled=locked()||!!x.heartRun||(!pinned&&!single&&x.targets.length>=v.slots)||
        A.trial(s,2)&&x.soloBest>=v.rows.length;
    }
    // Daily actions, catalogs and cultivation tabs have independent lifetimes.
    let dailyView,challengeView,cultivationView;
    function mountActions(){
      const details=el(daily,'details','upgrade-group');details.open=true;
      el(el(details,'summary'),'b','','职业者 · 讨伐');
      const action=card(details,'冒险者');
      action.row.classList.add('adv-action');
      reading.link(action.info,huntDetails);
      const smart=btn(action.tools,'自动选怪',()=>act('toggle','smart'));
      const rebirth=card(details,'冒险者转生','重置等级、J、战力与普通强化，保留职业、技能与宝物。');
      const settledNotice='成长值已自动结算，首转不重复发放';
      rebirth.row.classList.add('adv-action');
      const racePick=el(rebirth.tools,'select','sci-select');racePick.setAttribute('aria-label','转生种族');
      el(racePick,'option','','保留种族').value='-1';
      C.races.forEach(([name],i)=>el(racePick,'option','',name).value=i);
      const reb=btn(rebirth.tools,'主动转生',()=>{
        const s=R.getState(),x=A.get(s),status=A.rebirthStatus(s,x);
        if(locked()||!status.allowed)return;
        const lead=status.settledFirst?settledNotice+'。确认重置':'领取成长值并重置';
        confirmAct(lead+'本轮等级、J、战力和普通强化？','rebirth',+racePick.value<0?x.race:+racePick.value);
      });
      reb.id='adventurer-rebirth';
      const income=card(details,'固有技能 · '+evolution.name);
      income.row.classList.add('adv-action','adv-single');
      reading.link(income.info,growthDetails);
      const records=el(details,'details','adv-history');
      el(records,'summary','','转生履历');
      const historyRows=[0,1].map(i=>{
        const a=card(records,'');a.row.classList.add('adv-action');
        const lock=btn(a.tools,'锁定履历',()=>act('lockRecord',i));
        return (x)=>{
          a.row.hidden=!x.history[i];if(a.row.hidden)return;
          const pinned=x.lockedRecord===x.history[i];
          text(a.name,'履历 '+(i+1)+(pinned?' · 已锁定':''));
          text(a.info,x.history[i]);lock.disabled=locked();
          text(lock,(pinned?'解锁':'锁定')+'履历 '+(i+1));
        };
      });
      const autoMode=card(details,'自动选怪','固定目标优先占用讨伐位，空位按下方策略自动补齐。');
      const autoModes=all(autoMode.tools,['练级','收集','培育','神力'],'mode');
      const unpin=btn(autoMode.tools,'解除全部固定',()=>act('clear'));
      const list=el(details,'div','item-list'),actionRows=C.monsters.map(([name],i)=>{
        const a=card(list,name),b=btn(a.tools,'选择目标',()=>act('target',i));
        reading.link(a.info,()=>monsterDetails(i));
        a.row.classList.add('adv-action');
        b.dataset.advTarget=i;return {...a,b};
      });
      return function renderActions(){
        const s=R.getState(),x=A.get(s);
        const v=A.view(s);
        const names=v.selected.map(y=>y.name),unlocked=A.smartUnlocked(s,x),solo=A.trial(s,2);
        const targets=names.length>2?names.length+' / '+v.slots+' 个目标':names.join('、')+'（'+names.length+' / '+v.slots+'）';
        text(action.name,x.heartRun?heartLabel(x):'自动讨伐 · '+targets);
        text(action.info,x.heartRun?'主线暂停，请在挑战页确认退出。':'+'+fmt(v.exp)+' 经验/秒 · 击败 '+fmt(v.kills)+'/秒');
        const guide=solo?'独行者试炼中，每开放一种新怪物可切换一次目标。':
          v.smart?'可以固定目标，空位按所选策略自动补齐。':
          v.rows.length===1?'4 级开放独角兔':v.slots===1?'在下方切换讨伐目标。':'在下方选择目标，每种怪物都按完整次数结算。';
        const unlock=unlocked||solo?'':A.hist(x)<16?'16 级首转解锁自动选怪':'首转解锁自动选怪';
        text(action.hint,x.heartRun?'仅等级和挑战效果生效':unlock?guide.replace(/。$/,'')+' · '+unlock:guide);
        action.tools.hidden=!!x.heartRun||!unlocked||solo;
        action.row.classList.toggle('adv-single',action.tools.hidden);
        smart.disabled=locked();mark(smart,v.smart);
        text(smart,'自动选怪 · '+(v.smart?'开':'关'));
        const automatic=A.autoGrowth(s,x),status=A.rebirthStatus(s,x);
        rebirth.row.hidden=!status.visible;
        racePick.hidden=A.trial(s,1)||v.omni;
        if(racePick.hidden)racePick.value='-1';
        income.row.hidden=!automatic||!!x.heartRun||!!x.god;
        if(!income.row.hidden){
          text(income.info,'成长值 '+growthFlow(s,x,v)+' · 升级收益自动到账');
          text(income.hint,'无需转生，保留等级与经验。');
        }
        reb.disabled=!status.allowed||locked();
        const payout=status.settledFirst?settledNotice:'待领取 '+Math.floor(x.pending)+' 成长值';
        text(rebirth.hint,(x.level<16?'当前等级不足 16 级 · ':'')+payout+' · 历史最高 Lv.'+levelText(A.hist(x)));
        records.hidden=!x.history.length||!!x.heartRun;
        if(!records.hidden)historyRows.forEach(draw=>draw(x));
        autoMode.row.hidden=!v.smart||!!x.heartRun;
        unpin.hidden=!x.targets.length;
        autoModes.forEach((b,i)=>{mark(b,x.mode===i);b.hidden=i===3&&!x.god||i===2&&!x.special.includes(4);});
        list.hidden=!!x.heartRun;
        for(const [i,a] of actionRows.entries()){
          const y=v.rows.find(row=>row.i===i);a.row.hidden=!y;if(!y)continue;
          targetControl(a,a.b,s,x,v,i,y);
          a.row.classList.toggle('adv-single',a.b.hidden);
          const onTarget=v.selected.includes(y);
          text(a.info,'+'+fmt(y.exp)+' 经验/秒 · 推荐'+ledger[C.monsters[i][2]]+' '+fmt(y.req)+(y.food?' · '+fmt(y.food)+' 养分/秒':'')+(y.divinity?' · '+fmt(y.divinity)+' 神力/秒':''));
          text(a.hint,y.item+' ×'+x.items[i]+(y.trackedFirst?' · 追踪首件 ×1.5':'')+(v.k(6)&&i===x.marked?' · 印记 ×1.6':'')+' · '+fmt(x.progress[i])+' / '+fmt(y.cost)+(onTarget&&y.progress>0?' · 下件约 '+fmt((y.cost-x.progress[i])/y.progress)+' 秒':''));
        }
      };
    }
    function renderActions(){
      const enabled=A.active(R.getState());
      if(daily.hidden===enabled)daily.hidden=!enabled;
      if(!enabled)return;
      if(!dailyView)dailyView=mountActions();
      dailyView();
    }
    function mountCultivation(){
      const titles=['职业','种族','技能','怪物图鉴','特殊'];
      const top=el(root,'div','sci-stats'),level=el(top,'strong'),growth=el(top,'span'),god=el(top,'span');
      reading.link(level,jobDetails);
      reading.link(growth,growthDetails);
      reading.link(god,yieldDetails);
      const nav=el(root,'div','cultivation-tabs sci-tabs'),draw=titles.map(()=>[]),tabs=[],panels=[];
      titles.forEach((name,i)=>{
        const b=btn(nav,name,()=>{page=i;render();},'cultivation-tab');
        b.dataset.adventurerPage=i;tabs.push(b);
        panels.push(el(root,'section','item-list'));
      });
      // A non-null price means all prerequisites are met, even with an empty balance.
      function showPurchase(s,x,id,owned,fee){
        return owned||fee!==null||A.careerUnlocked(x)&&x.queue.includes(id);
      }
      function showSkills(s,x,v){
        if(A.autoGrowth(s,x)||x.skills.length||x.divine.length)return true;
        if(A.hist(x)<C.skills[0][1]&&!x.queue.length)return false;
        const offered=id=>showPurchase(s,x,id,false,A.cost(s,x,id,v));
        return C.skills.some((_,i)=>offered(35+i))||C.divine.some((_,i)=>offered(77+i));
      }
      const showPlan=(s,x)=>A.careerUnlocked(x)&&!A.trial(s,2);
      function showSpecial(s,x,v,i){
        if(i===1)return false;
        if(x.god)return i===0&&x.special.includes(0);
        if(x.special.includes(i))return true;
        if(x.level<C.special[i][1])return false;
        if(i===2)return !!(x.jobs.length||x.skills.length);
        return i!==7||A.sealPrerequisites(s,x,v);
      }
      function missing(s,x,v,id){
        const gates=[];
        if(id<35){
          const [tier,l]=C.jobs[id];
          if(A.trial(s,0))return '本次试炼禁用职业';
          if(A.hist(x)<l)gates.push('需达到 '+l+' 级');
          if(tier>1&&!v.tiers[tier-1]){
            const prev=tierName(tier-1);
            gates.push(x.jobs.some(n=>C.jobs[n][0]===tier-1)?'需启用'+prev+'职业':'先就职任一'+prev+'职业');
          }
          if(id===10||id===11){
            if(A.trial(s,5))gates.push('本次试炼禁止合并');
            else for(const i of id===10?[0,1]:[2,3])if(!v.j(i))gates.push('需启用'+C.jobs[i][2]);
          }
          if(id===34&&x.items.slice(0,16).filter(Boolean).length<14)gates.push('需 14 种普通宝物');
        }else if(id<77){
          const [,l,gate]=C.skills[id-35];
          if(A.hist(x)<l)gates.push('需达到 '+l+' 级');
          if(id===59&&v.omni)return '全能种族已包含全部血脉效果';
          if(!v.prereq[id-35])gates.push('前置 · '+gate);
        }else{
          const i=id-77;
          if(x.god<(i>=9?3:2))gates.push('需晋升'+(i>=9?'主神':'上位神'));
          const needs=i>=6&&i<9?[[0,1],[3,4],[5,2]][i-6]:i===10?[5]:[];
          for(const n of needs)if(!v.d(n))gates.push('需学习'+C.divine[n][0]);
          if(i===11||i===12){
            const total=i===11?30000:80000;
            if(W.Cultivation.ScienceEconomy.cmp(x.total,total)<0)gates.push('累计神力需 '+fmt(total));
          }
        }
        return gates.join(' · ');
      }
      function purchase(index,title,desc,id,lv){
        const short=id===5||id===27?'打低级怪时，经验衰减更慢。':id===35?'实力不足时，达标比例翻倍，最多按 100% 计算。':
          id===36?'剑士与魔法师兼职时，经验 ×4，升级需求也提高。':phrase(desc);
        const a=card(panels[index],title,short);
        reading.link(a.info,()=>{
          const s=R.getState(),x=A.get(s),v=A.profile(s,x);
          const rows=[id===35?short:phrase(desc),['开放条件与标价',lv],
            id<35&&A.has(s,1)&&['公会的常客','就职费用降低 10%，现需 '+fmt(A.jobPrice(s,id))+' 成长值（向上取整）。'],a.hint.textContent];
          if(id<35&&!x.god&&!A.trial(s,0)&&(x.jobs.includes(id)||A.cost(s,x,id,v)!==null)){
            const active=x.enabled.includes(id);
            const enabled=active?x.enabled.filter(i=>i!==id):x.enabled.concat(id);
            const after=A.profile(s,{...x,enabled,jobs:x.jobs.includes(id)?x.jobs:x.jobs.concat(id)});
            rows.push([active?'停用后':'启用后','有效兼职 '+v.m+' → '+after.m+'，升级经验 '+fmt(v.need)+' → '+fmt(after.need)]);
            for(const [i,label] of ['Ⅴ阶且未启用勇者','勇者与圣女','至少两份有效兼职'].entries()){
              if(v.jobExp[i]>1||after.jobExp[i]>1)rows.push([label,'讨伐经验 ×'+v.jobExp[i]+' → ×'+after.jobExp[i]]);
            }
          }
          return {title,rows,links:[['升级经验怎么算',jobDetails]],resources:['adventurer-growth','adventurer-divinity'],refresh:true};
        });
        const b=btn(a.tools,'购买',()=>act('buy',id));b.dataset.advBuy=id;
        a.row.classList.add('adv-purchase');
        const queue=btn(a.tools,'加入队列',()=>act('queue',id));
        const on=id<35?btn(a.tools,'启用',()=>act('job',id)):null;
        const pair=on?btn(a.tools,'神话豁免',()=>act('pair',id)):null;
        draw[index].push((s,x,v)=>{
          const div=id>=77,owned=id<35?x.jobs.includes(id):div?x.divine.includes(id-77):x.skills.includes(id-35);
          const live=id<35?v.j(id):div?owned:v.k(id-35),fee=A.cost(s,x,id,v),queued=x.queue.indexOf(id);
          a.row.hidden=!showPurchase(s,x,id,owned,fee);
          if(a.row.hidden)return;
          b.hidden=owned;b.disabled=fee===null||(div?W.Cultivation.ScienceEconomy.cmp(x.mana,fee)<0:fee>x.balance)||locked();
          const gate=fee===null&&!live?missing(s,x,v,id):'';
          const price=fee??(id<35?A.jobPrice(s,id):div?C.divine[id-77][1]:Math.ceil(C.skills[id-35][3]*(id<51&&v.is(0,1)?.9:1)));
          const refund=v.is(0,4)&&(id===10||id===11);
          const paid=refund?price*.9:price;
          text(b,(id<35?'就职\n':'学习\n')+fmt(paid)+(div?' 神力':' 成长值'));
          let hint=owned?(live?'生效中':id<35&&!x.enabled.includes(id)?'已停用':gate||'前置未满足，已休眠'):gate;
          if(!owned&&refund)hint+=(hint?' · ':'')+'需持有 '+fmt(price)+' 成长值';
          if(!owned&&!gate&&id<35&&fee!==null){
            const after=A.profile(s,{...x,jobs:x.jobs.concat(id),enabled:x.enabled.concat(id)});
            if(after.need!==v.need)hint+=(hint?' · ':'')+'升级经验 '+fmt(v.need)+' → '+fmt(after.need);
          }
          text(a.hint,hint);
          a.hint.hidden=!hint;
          queue.hidden=owned||!A.careerUnlocked(x);text(queue,queued<0?'加入队列':'移出队列 '+(queued+1));
          if(on){
            on.hidden=!owned||!!x.god;text(on,x.enabled.includes(id)?'停用':'启用');
            pair.hidden=!live||!!x.god||!x.special.includes(5);text(pair,x.freePair.includes(id)?'取消豁免':'神话豁免');
          }
        });
      }
      function jobs(){
        const jobInfo=card(panels[0],'职业履历');
        jobInfo.row.classList.add('adv-career');
        reading.link(jobInfo.info,jobDetails);
        const roles=C.godJobs.map(([name,effect,hint],i)=>{
          const a=card(panels[0],name,effect+hint),b=btn(a.tools,'选择神职',()=>act('role',i));return (x)=>{a.row.hidden=!x.god;b.disabled=x.role===i;text(b,b.disabled?'在职':'选择神职');};
        });
        draw[0].push((s,x,v)=>{
          text(jobInfo.name,x.god?'普通职业履历已封存':A.hist(x)<16?'自动讨伐中':'职业履历');
          const guide=A.hist(x)<16?'16 级可转生，领取成长值后就职。':
            A.trial(s,0)?'本次试炼禁用职业':!x.god&&A.hist(x)>=51&&!v.tiers[1]?'启用任一Ⅰ阶职业后开放Ⅱ阶职业':'';
          text(jobInfo.info,guide||'有效兼职 '+v.m+' · 升级经验 '+fmt(v.need));
          roles.forEach(f=>f(x));
        });
        C.jobs.forEach(([t,l,name,cost,effect],i)=>purchase(0,'ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ'[t-1]+'　'+name,effect,i,'Lv.'+l+' · '+cost+' 成长值'));
      }
      function races(){
        const blood=card(panels[1],'血脉进化');
        blood.row.classList.add('adv-blood');
        reading.link(blood.name,()=>{
          const s=R.getState(),x=A.get(s),normal=!A.trial(s,1)&&!x.god;
          return {title:blood.name.textContent,lead:blood.hint.textContent,
            rows:[blood.info.textContent,normal&&'按累计成长值自动进阶，花费成长值不降阶。各阶效果叠加。',normal&&!A.autoGrowth(s,x)&&!A.omniRace(s)&&'转生时可免费改换。'],
            refresh:true};
        });
        const bar=el(blood.row.firstElementChild,'progress','adv-growth');
        bar.setAttribute('aria-label','下一阶所需累计成长值');
        const lineage=el(blood.row.firstElementChild,'div','sci-note sci-lines');
        const promote=btn(blood.tools,'晋升神格',()=>act('promote'));
        draw[1].push((s,x,v)=>{
          const fixed=A.trial(s,1),race=fixed?2:x.race,row=C.evolution[v.r],next=C.evolution[v.r+1];
          const current=row[0]+' · '+(v.omni?'全能种族':row[race+2]);
          lineage.hidden=fixed||v.omni||!x.sssRaces.length&&v.r<6;
          if(!lineage.hidden){
            const missing=C.races.filter((_,i)=>!x.sssRaces.includes(i)).map(([name])=>name);
            const levelGoal=A.hist(x)>=8000?'已达 8000 级':'最高等级 '+A.hist(x)+' / 8000';
            text(lineage,'全能种族 · SSS '+x.sssRaces.length+' / '+C.races.length+' · '+levelGoal+
              (missing.length?'\n还差'+missing.join('、'):'')+(x.god?'\n本轮血脉已固定，下一轮可继续收集。':''));
          }
          text(blood.name,x.god?phases[x.god]:'当前血脉 · '+current);
          promote.hidden=!x.god||x.god===4;
          blood.row.classList.toggle('adv-purchase',!promote.hidden);
          blood.tools.hidden=promote.hidden;
          text(blood.info,fixed?'最弱魔物挑战期间固定为 D 级史莱姆。':
            v.omni?'全能种族已生效。六族共享 '+row[0]+' 阶及以下效果，满足对应种族前置。':x.god?'血脉已固定为 '+current+'。':
            A.has(s,5)?'改换种族保留等级和经验。':x.freeRace?'本次可免费改换':'51 级起可消耗等级改换，清空本级经验。');
          bar.hidden=fixed||!!x.god||!next;
          if(!bar.hidden){
            if(bar.max!==next[1])bar.max=next[1];
            if(bar.value!==x.growth)bar.value=x.growth;
          }
          text(blood.hint,x.god?['','上位神 · C5，单体 ≥1000，支付 1500 神力','主神 · C6，多元 ≥10，累计神力 ≥5000','创世神 · C8，公共 N⁹⁹ 及以上，高阶 ≥10，支付 10 万神力','无等级上限'][x.god]:
            fixed?'本次挑战无法进阶或改换种族。':'累计成长值 '+totalGrowth(x.growth)+(next?' / '+wholeCount(next[1])+' · 距 '+next[0]+' 级'+(v.omni?'':next[race+2])+' 还差 '+wholeCount(next[1]-x.growth):' · 已达最高阶'));
        });
        C.races.forEach(([name,...effects],i)=>{
          const block=el(panels[1],'article','adv-race'),head=el(block,'div','adv-race-head');
          block.dataset.advRace=i;
          const label=el(head,'h2','',name),stage=el(label,'span','adv-race-stage');
          const tools=el(head,'div','sci-tools');
          const swap=btn(tools,'改换种族',()=>act('race',i)),mimic=btn(tools,'拟态',()=>act('mimic',i));
          const fold=el(block,'details','adv-race-fold'),summary=el(fold,'summary');
          const header=el(fold,'div','adv-tier adv-tier-heading');
          for(const title of ['阶位与形态','累计成长值','本阶新增效果','状态'])el(header,'span','',title);
          const rows=C.evolution.map(([rank,need,...forms],idx)=>{
            const row=el(fold,'div','adv-tier');row.dataset.advTier=rank;
            const form=el(row,'div','adv-form');
            el(form,'b','adv-grade',rank);el(form,'strong','',forms[i]);
            const gate=el(row,'span','adv-threshold');
            el(gate,'span','adv-mobile-only','累计成长值 ');gate.append(wholeCount(need));
            el(row,'span','adv-race-bonus',effects[idx]);
            return {row,status:el(row,'span','adv-tier-state')};
          });
          let previous;
          draw[1].push((s,x,v)=>{
            const fixed=A.trial(s,1),current=v.is(i),fee=A.feeFor(x,1,s);
            block.hidden=!current&&!v.k(24)&&(fixed||!!x.god||fee>0&&x.level<C.special[1][1]);
            if(block.hidden)return;
            if(previous!==current){
              fold.open=current&&!v.omni;previous=current;
              block.classList.toggle('is-equipped',current);
            }
            const tier=C.evolution[v.r];
            text(stage,(v.omni?'已生效':current?'当前血脉':fixed||x.god?'血脉预览':'改换预览')+' · '+tier[0]+' '+tier[i+2]);
            text(summary,fold.open?'进阶效果':tier[0]+' 阶 · '+effects[v.r]);
            swap.hidden=current||fixed||!!x.god;
            swap.disabled=locked()||fee>0&&x.level<C.special[1][1];
            text(swap,fee===0?'免费改换':'消耗 '+fee+' 级改换');
            mimic.hidden=v.omni||!v.k(24)||current;
            mark(mimic,x.mimic.includes(i));
            const copied=!current&&v.base(i);
            text(mimic,copied?'取消拟态':'拟态 D 阶');
            tools.hidden=swap.hidden&&mimic.hidden;
            rows.forEach(({row,status},r)=>{
              row.hidden=r>v.r+(fixed||x.god?0:1);
              if(row.hidden)return;
              const active=current&&r<=v.r||r===0&&copied;
              row.classList.toggle('is-active',active);
              row.classList.toggle('is-present',current&&r===v.r);
              text(status,active?current?r===v.r?'当前阶位':'已生效':'拟态生效':
                r<=v.r?'已达标':r===v.r+1&&!fixed?'下一阶':'未达标');
            });
          });
        });
      }
      function skills(){
        const innate=card(panels[2],'固有技能 · '+evolution.name,evolution.effect);
        innate.row.classList.add('adv-career');
        reading.link(innate.info,growthDetails);
        draw[2].push((s,x,v)=>{
          innate.row.hidden=!A.autoGrowth(s,x);
          if(!innate.row.hidden)text(innate.hint,evolution.level+' 级自动习得 · 成长值 '+growthFlow(s,x,v));
        });
        C.divine.forEach(([name,fee,e],i)=>purchase(2,name,e,77+i,(i<9?'上位神':'主神')+' · '+fee+' 神力'));
        C.skills.forEach(([name,l,gate,cost,e],i)=>purchase(2,name,e,35+i,'Lv.'+l+' · '+gate+' · '+cost+' 成长值'));
      }
      function monsters(){
        const targets=card(panels[3],'怪物图鉴','每种怪物掉落一种宝物');
        reading.link(targets.name,()=>({title:'怪物图鉴',lead:targets.hint.textContent,refresh:true,
          rows:['每种怪物对应一种宝物，每多一件，下件需求翻倍。',
            '出手频率提高时，每秒有效击败量、经验和讨伐获得的宝物进度同比增加。',
            '等级 J 和战力分别取单个目标能触发的最佳组合。增加目标不会摊薄加成。']}));
        const markInfo=el(targets.row.firstElementChild,'p');
        const collect=btn(targets.tools,'追踪缺失首件',()=>act('collect'));
        const modes=all(targets.tools,['练级','收集','培育','神力'],'mode');
        const clear=btn(targets.tools,'清除选择',()=>act('clear'));
        draw[3].push((s,x,v)=>{
          markInfo.hidden=!v.k(6);
          if(!markInfo.hidden)text(markInfo,'猎人印记 · '+C.monsters[x.marked][0]+'。讨伐时，'+C.monsters[x.marked][8]+'进度 ×1.6。更换印记不切换目标。');
          collect.hidden=!A.smartUnlocked(s,x)||A.trial(s,2);
          clear.hidden=!x.targets.length||A.trial(s,2);
          text(clear,v.smart?'解除全部固定':'恢复默认目标');
          text(targets.hint,'同时讨伐 '+v.selected.length+' / '+v.slots+' · 宝物 '+v.n+' / '+C.monsters.length);
          modes.forEach((b,i)=>{mark(b,i===x.mode);b.hidden=!v.smart||i===3&&!x.god||i===2&&!x.special.includes(4);});
          targets.tools.hidden=collect.hidden&&clear.hidden&&!v.smart;
        });
        C.monsters.forEach(([name,,key,,,,,,item,effect],i)=>{
          const a=card(panels[3],name);
          reading.link(a.info,()=>monsterDetails(i));
          const pick=btn(a.tools,'选择',()=>act('target',i)),prey=btn(a.tools,'捕食',()=>act('prey',i)),markBtn=btn(a.tools,'猎人印记',()=>act('mark',i));
          markBtn.dataset.advMark=i;
          const order=btn(a.tools,'委托',()=>{
            const x=A.get(R.getState()),n=window.prompt('目标库存件数，输入 0 撤销委托',String(x.items[i]+1));
            if(n!==null&&/^\d+$/.test(n))act('order',i,+n);
          });
          draw[3].push((s,x,v)=>{
            const row=v.rows.find(y=>y.i===i),task=x.orders.find(p=>p[0]===i);
            a.row.hidden=!row;
            if(a.row.hidden)return;
            text(a.info,item+' · '+phrase(effect)+'每件 +'+fmt(v.perItem(i)*100)+'% · '+fmt(row.exp)+' 经验/秒');
            text(a.hint,'推荐'+ledger[key]+' '+fmt(row.req)+' · 有效击败 '+fmt(row.q)+'/秒 · '+x.items[i]+' 件'+(row.trackedFirst?' · 追踪首件 ×1.5':''));
            targetControl(a,pick,s,x,v,i,row);
            prey.hidden=!v.k(22)||!x.items[i];mark(prey,x.prey.includes(i));
            markBtn.hidden=!v.k(6);mark(markBtn,x.marked===i);
            markBtn.disabled=locked()||x.marked===i;
            text(markBtn,x.marked===i?'印记 ×1.6':'设为印记');
            order.hidden=!x.special.includes(3);text(order,task?'委托 ×'+task[1]:'委托');
            a.tools.hidden=pick.hidden&&prey.hidden&&markBtn.hidden&&order.hidden;
          });
        });
      }
      function special(){
        const plan=card(panels[4],'公会计划');
        plan.row.classList.add('adv-plan');
        reading.link(plan.name,()=>{
          const s=R.getState(),x=A.get(s),v=A.view(s);
          return {title:'公会计划',lead:plan.info.textContent,refresh:true,
            rows:['有足够资源时按加入队列的顺序购买。保存计划会记录购买队列、已启用职业、讨伐选择、委托和专长。',
              '1000、1500、3000、6000 级自动结算成长值。',
              A.autoGrowth(s,x)&&evolution.name+' · '+evolution.effect,
              x.passive||A.autoGrowth(s,x)?['持续收入基础',fmt(A.F(x.level))+' × '+fmt(v.gm)+' ÷ 36000 = '+fmt(A.F(x.level)*v.gm/36000)+'/秒']:'历史等级达到 1500 且战力达到爆星后开启回廊。',
              A.trial(s,4)&&'本次试炼暂停被动成长值。',
              ['金苹果',x.fruit+' 枚'],['养分',fmt(x.food)+' / '+fmt(foodNeed(s,v))],
              ['养分增长',fmt(v.food)+'/秒']],
            links:[['成长值收支',growthDetails]]};
        });
        for(let i=0;i<4;i++){
          const save=btn(plan.tools,'保存 '+(i+1),()=>act('savePlan',i)),load=btn(plan.tools,'应用 '+(i+1),()=>act('loadPlan',i));
          draw[4].push((s,x)=>{save.disabled=locked();load.disabled=locked()||!x.plans[i];});
        }
        draw[4].push((s,x,v)=>{
          plan.row.hidden=!showPlan(s,x);
          if(plan.row.hidden)return;
          text(plan.info,A.autoGrowth(s,x)?evolution.name+' · 成长值 '+growthFlow(s,x,v):'待结算 '+fmt(Math.floor(x.pending))+' 成长值'+
            (x.passive?' · 回廊 '+(A.trial(s,4)?'暂停':'基础 +'+fmt(A.F(x.level)*v.gm/36000)+'/秒'):''));
          text(plan.hint,x.queue.length?'购买队列 · '+x.queue.map(id=>id<35?C.jobs[id][2]:id<77?C.skills[id-35][0]:C.divine[id-77][0]).join(' → '):'在职业或技能页加入队列，资源足够时自动购买。');
        });
        const sealConditions=x=>['C1 · 8000 级 · SSS · Ⅹ阶在职',
          ['终焉之龙',fmt(x.kills[15])+' / 100'],['普通宝物',x.items.slice(0,16).filter(Boolean).length+' / 13'],
          ['成长值（含待领）',fmt(A.sealFunds(x))+' / 100 万']];
        C.special.forEach(([name,lv,fee,e],i)=>{
          if(i===1)return;
          const a=card(panels[4],i===2?'洗礼 · 重置职业与技能':name,e);
          a.row.classList.add('adv-special','adv-purchase');
          if(i===0||i===7){
            text(a.info,i===7?'消耗 100 万成长值，登神后血脉固定。':'洞察、博学、幸运可切换');
            reading.link(a.name,()=>{
              const x=A.get(R.getState());
              return {title:name,lead:e,refresh:true,rows:i===7?sealConditions(x):[a.hint.textContent]};
            });
          }
          const b=btn(a.tools,'购买',()=>{
            const s=R.getState(),x=A.get(s),cost=A.feeFor(x,i,s);
            const msg=i===2?'消耗 '+cost+' 级，清空本级经验、职业、技能、豁免组合和购买队列，退还 '+wholeCount(x.refund)+' 成长值。确认洗礼？':
              '确认扣除 '+cost+' 级并开启'+name+'？'+(i===7?'先结清待领成长值，再扣 100 万成长值。'+(!A.omniRace(s)?'本轮登神后不能再换种族，尚未集齐六族 SSS。':''):'');
            confirmAct(msg,'special',i);
          });
          const labels=['洞察','博学','幸运'],feats=i===0?all(a.tools,labels,'feature'):[];
          draw[4].push((s,x,v)=>{
            const cost=A.feeFor(x,i,s),owned=x.special.includes(i);
            a.row.hidden=!showSpecial(s,x,v,i);
            if(a.row.hidden)return;
            b.hidden=owned;b.disabled=locked()||x.level<lv||i===7&&!A.seal(s,x,v);
            text(b,'消耗 '+cost+' 级');
            const gate=x.level<lv?'需要 Lv.'+lv:'可开启';
            if(i===0){
              const replace=v.feats.length===v.featureSlots&&v.featureSlots<labels.length;
              a.row.classList.toggle('adv-purchase',!owned);
              text(a.hint,!owned?'Lv.30 开启 · 默认博学，可免费切换':!v.featureSlots?'本次挑战禁用冒险专长。':
                '已选 '+v.feats.length+' / '+v.featureSlots+' · '+(replace?'点击新专长替换「'+labels[v.feats[0]]+'」。':'点击专长即可选用或取消。'));
              feats.forEach((button,k)=>{
                button.hidden=!owned;button.disabled=locked()||!v.featureSlots;mark(button,v.feats.includes(k));
              });
            }else if(i===2){
              text(a.hint,(x.level<lv?'需要 Lv.'+lv+' · ':'')+'可退还 '+wholeCount(x.refund)+' 成长值'+(A.autoGrowth(s,x)?'':' · 转生会保留职业与技能'));
            }else text(a.hint,i===7?(A.seal(s,x,v)?'条件已满足':x.level<lv?gate+' · 查看条件':'尚未满足登神条件'):owned?'已开启':gate);
          });
        });
        const voice=card(panels[4],'世界之声'),lawExponent=W.Cultivation.AdventurerSystem.worldLawExponent;
        voice.row.classList.add('adv-purchase');
        reading.link(voice.name,()=>{
          const s=R.getState(),x=A.get(s),v=A.view(s),bonus=A.divineBonus(x);
          return {title:'世界之声',lead:voice.info.textContent,refresh:true,
            rows:['自动升级可与讨伐并行。消费神力不影响累计加成。',
              ['累计神力',fmt(x.total)],['自动升级速度',fmt(v.auto)+' 级/秒'],
              lawExponent(s)>1&&['世界法则','高阶多元每阶使 J 和战力获取指数 +0.01，最高 ^2。'],
              ['神力加成值','log₁₀(1 + '+fmt(x.total)+' ÷ 100000)，上限 3，当前 '+fmt(bonus)],
              ['J 联动',fmt(v.jc)+' / '+fmt(v.linkCap)+'，提升神力获取'],
              ['战力联动',fmt(v.pc)+' / '+fmt(v.linkCap)+'，提升有效击败量'],
              ['系数联动',fmt(1+.1*Math.min(v.pc,v.jc))+' × '+fmt(1+.15*bonus)+' = '+fmt(v.mw)],
              x.god===4&&A.has(s,22)&&['女神之力','保留 25 个讨伐位。开启时，已持有的四件指定宝物中，取对应怪物的最高基础效率作为下限，再补足与 3 之间差距的 10%。基础效率为 0 的目标除外。'],
              ['树构造点的神力倍率','1 + 0.1 × '+fmt(bonus)+' = '+fmt(1+.1*bonus)]],
            detailTitle:'神格进度',detail:[['我更强！',fmt(x.black)+' / 1'],
              ...[17,19,21,24].map(i=>[C.monsters[i][8],x.items[i]?'已获得':'0 / 1'])],
            links:[['神力来源',yieldDetails]]};
        });
        const voiceBtn=btn(voice.tools,'自动升级',()=>act('toggle','godAuto')),goddess=btn(voice.tools,'女神之力',()=>act('toggle','goddess'));
        draw[4].push((s,x,v)=>{
          voice.row.hidden=!x.god;mark(voiceBtn,x.godAuto);goddess.hidden=!A.has(s,22)||x.god!==4;mark(goddess,x.goddess);
          text(voiceBtn,'自动升级 · '+(x.godAuto?'开':'关'));
          text(goddess,'女神之力 · '+(x.goddess?'开':'关'));
          const law=lawExponent(s);
          text(voice.info,'神力 +'+fmt(v.mana)+'/秒'+(law>1?' · 世界法则 · J 和战力获取 ^'+law:''));
          text(voice.hint,A.atLevelCap(x)?'等级已满':x.godAuto?'自动提升 +'+fmt(v.auto)+' 级/秒':'自动升级已关闭');
        });
        ['release','world'].forEach((key,i)=>{
          const a=card(panels[4],i?'世界再造':'神性解放',i?'每级使盒子原始产量 +15%':'每级使等级提供的 J 和战力 +20%。前 10 级每级使两项联动上限 +0.4。');
          a.row.classList.add('adv-purchase');
          const b=btn(a.tools,'提升',()=>act('repeat',key));
          draw[4].push((s,x,v)=>{
            a.row.hidden=x.god!==4;if(a.row.hidden)return;
            const fee=A.repeatCost(x,key),unit=i?.15:.2,current=1+unit*x[key];
            text(b,'消耗 '+fmt(fee)+' 神力');b.disabled=W.Cultivation.ScienceEconomy.cmp(x.mana,fee)<0;
            text(a.hint,'已提升 '+x[key]+' 次 · ×'+fmt(current)+' → ×'+fmt(current+unit)+
              (i?'':' · 联动上限 '+fmt(v.linkCap)+(v.linkCap<10?' → '+fmt(v.linkCap+.4):'（已满）')));
          });
        });
      }
      const builders=[jobs,races,skills,monsters,special];
      return function render(){
        const s=R.getState(),x=A.get(s);if(!A.active(s))return;
        const v=A.view(s);
        text(level,x.heartRun?heartLabel(x):'Lv.'+levelText(x.level)+(A.maxLevel(x)===null?'':' / '+A.maxLevel(x))+' · 经验 '+fmt(A.experience(x))+' / '+fmt(v.need));
        text(growth,'成长值 '+fmt(x.balance)+' · 累计 '+totalGrowth(x.growth)+' · '+(v.omni?'全能种族':C.evolution[v.r][A.trial(s,1)?4:x.race+2]));
        text(god,x.god?phases[x.god]+' · 神力 '+fmt(x.mana)+'（+'+fmt(v.mana)+'/秒）':'基础 J +'+fmt(v.joules)+'/秒 · 战力 +'+fmt(v.power)+'/秒');
        tabs[2].hidden=!showSkills(s,x,v);
        tabs[4].hidden=!x.god&&!showPlan(s,x)&&!C.special.some((_,i)=>showSpecial(s,x,v,i));
        if(tabs[page].hidden)page=0;
        tabs.forEach((b,i)=>{mark(b,i===page);panels[i].hidden=i!==page||!!x.heartRun;});
        nav.hidden=!!x.heartRun;
        if(x.heartRun)return;
        if(!draw[page].length)builders[page]();
        draw[page].forEach(f=>f(s,x,v));
      };
    }
    function render(){
      if(!A.active(R.getState()))return;
      if(!cultivationView) cultivationView=mountCultivation();
      cultivationView();
    }
    function release(){
      if(cultivationView){
        root.textContent='';
        cultivationView=null;
      }

      if(dailyView){
        daily.hidden=true;
        daily.textContent='';
        dailyView=null;
      }
      if(challengeView)renderChallenges();
    }
    // Retained loot remains visible even if this system is no longer selected.
    const treasureRows=[];
    let treasures;
    function renderTreasures(){
      const s=R.getState(),x=A.get(s);
      if(!x&&!treasureRows.length)return;
      const T=W.UI.Treasures;
      let v;
      C.monsters.forEach(([name,,,,,,,,item,effect,base],i)=>{
        const hidden=!x||!x.items[i]&&!x.progress[i]&&!x.kills[i];
        let a=treasureRows[i];
        if(!a){
          if(hidden)return;
          if(!treasures)treasures=catalog('treasure-list');
          a=treasureRows[i]=T.createCard(treasures,'职业者',item);
          const next=treasureRows.slice(i+1).find(Boolean);
          if(next)treasures.insertBefore(a.row,next.row);
        }
        if(!T.showCard(a.row,hidden))return;
        if(!v)v=A.view(s,x);
        const count=x.items[i],progress=x.progress[i],demand=base*2**count;
        const paused=x.heartRun?'高贵的心灵进行中':!A.active(s)?'职业者未启用':'';
        const target=v.selected.find(y=>y.i===i),prey=v.prey.includes(i);
        const passive=!target&&prey&&v.k(25);
        const rate=target?target.progress:passive?v.passiveProgress:0;
        const marked=v.k(6)&&x.marked===i;
        const status=paused?'暂停：'+paused:rate>0?
          (passive?'暴食之王 · ':'')+'+'+ctx.format(rate,4)+' 进度/秒 · '+T.time((demand-progress)/rate,ctx.format):
          target?'暂停：暂无有效击败':v.rows.some(y=>y.i===i)?'暂停：未讨伐':'暂停：目标未开放';
        const detail=['每件 +'+fmt(v.perItem(i)*100)+'%。每获得一件，下件需求翻倍。'];
        if(!count&&v.firstItem&&!passive)detail.push('首件获取进度 ×2。');
        if(target?.trackedFirst)detail.push('迷宫的常客使追踪首件进度再乘 1.5，获得首件后停止加成。');
        if(i===21)detail.push('先按已购阶位削弱职业者产量，再应用魔石倍率。');
        if(v.catalog>1)detail.push('图鉴学者使宝物进度提升 '+Math.round((v.catalog-1)*100)+'%。');
        if(prey&&count)detail.push('捕食额外计 3 件'+(v.k(23)?'，单件效果再 ×'+(v.is(2,5)?'1.4':'1.2'):'')+'。');
        if(i===4||i===10)detail.push('每秒战力取加成后的物理产量与由等级 J 换算的产量中较高的一项。');
        if(i===2||i===11||i===22)detail.push('出手频率提高时，讨伐经验和宝物进度同比增加。');
        const total=effect+' ×'+ctx.format(v.relic(i),4)+(paused?' · 暂未生效':'');
        T.renderCard(a,{count,effect:total,source:'讨伐'+name+(marked?'（猎人印记 ×1.6）':''),
          progress,demand,status:(marked?'猎人印记 · ':'')+status,detail:detail.join('\n')},ctx.format);
      });
    }
    function mountChallenges(){
      const challenges=catalog('challenge-list');
      const noble=card(challenges,'高贵的心灵','从 1 级开始，仅等级与挑战效果生效。主线暂停。最后一次确认退出的等级决定经验倍率和成长加成。经验倍率每提高十倍，成长加成增加 10 个百分点，最高 30%。');
      noble.row.dataset.challengeKey='advNobleHeart';
      const heartRule=noble.info.textContent;
      text(noble.info,'从 1 级开始，主线暂停。确认退出会覆盖上次奖励。');
      reading.challenge(noble.name,()=>({target:noble.info.textContent,rule:heartRule,status:noble.hint.textContent,
        reward:'经验倍率每提高十倍，成长加成增加 10 个百分点，最高 30%。'}));
      const enter=btn(noble.tools,'开始挑战',()=>act('heart')),finish=btn(noble.tools,'确认退出',()=>confirmAct('按当前等级覆盖上次经验倍率和成长加成，确认结算？','exitHeart'));
      const cancel=btn(noble.tools,'放弃并恢复',()=>act('abandonHeart'));
      const quests=C.challenges.map(({id,name,goal,rewardDescription,gate:[lv,fee]},i)=>{
        const a=card(challenges,name,goal);
        el(a.hint.parentNode,'small','challenge-prize','首通 · '+rewardDescription);
        reading.challenge(a.name,()=>({target:goal,rule:lv+' 级开放。首次解锁消耗 '+fee+' 级。',
          reward:rewardDescription,status:a.hint.textContent}));
        a.row.dataset.challengeKey=id;
        const b=btn(a.tools,'开始挑战',()=>{
          const s=R.getState(),x=A.get(s);
          if(s.activeChallenge===id)return ctx.exitChallenge(id);
          if(!x?.gates.includes(id))return confirmAct('消耗 '+fee+' 级解锁挑战入口？','gate',i);
          return ctx.startChallenge(id);
        });
        return (s,x)=>{
          const playing=s.activeChallenge===id,open=x?.gates.includes(id);
          a.row.hidden=!A.active(s)||!!x.heartRun||!playing&&(!open&&x.level<lv||open&&!W.Meta.Challenges.challengeVisible(id));
          b.disabled=locked()||!playing&&(open?!W.Meta.Challenges.challengeStartable(id):!!s.activeChallenge);
          text(b,playing?W.Meta.Challenges.exitLabel(s,id):open?'开始挑战':'解锁 · '+fee+' 级');
          text(a.hint,playing?'进行中 · Lv.'+levelText(x.level):x?.wins.includes(i)?'已通关':'Lv.'+lv+' 开放');
        };
      });
      return function renderChallenges(){
        const s=R.getState(),x=A.get(s);
        quests.forEach(f=>f(s,x));
        noble.row.hidden=!A.active(s)||!A.has(s,20);
        if(noble.row.hidden)return;
        enter.hidden=!!x.heartRun;finish.hidden=cancel.hidden=!x.heartRun;
        enter.disabled=!!s.activeChallenge||!x.god||!!s.cultivation.systems.science?.remaining||!!s.meta.infinity.daluoPath||!!s.meta.infinity.ringChallengeActive;
        text(noble.hint,(x.heartRun?heartLabel(x)+' · ':'')+'已结算经验 ×'+fmt(1+x.heart/100)+' · 成长 +'+fmt(100*A.heartGrowth(x.heart))+'%');
      };
    }
    function renderChallenges(){
      if(!challengeView){
        if(!A.active(R.getState()))return;
        challengeView=mountChallenges();
      }
      challengeView();
    }
    return {render,renderActions,renderChallenges,renderTreasures,renderSummary,summaryReading,release};
  }
  W.UI.Adventurer=Object.freeze({create});
}(window.WIS));
