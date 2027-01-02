(function defineAdventurerUI(W){
  'use strict';
  const A=W.Cultivation.Adventurer,C=W.Cultivation.AdventurerConfig,R=W.Core.Runtime,B=W.Core.BigNum;
  const $=id=>document.getElementById(id);
  const phases=['凡人','新生神','上位神','主神','创世神'];
  const ledger={P:'战力',U:'单体',V:'多元',H:'高阶多元',B:'盒子'};
  function create(ctx){
    const facade=ctx.session?ctx.session.facade('adventurer',A):A;
    const text=ctx.setTextIfChanged,fmt=n=>ctx.format(W.Cultivation.ScienceEconomy.projectBalance(n),2);
    const levelText=n=>typeof n==='string'||n>=1e10?fmt(n):String(n);
    function rebirthBasis(s,x){
      const tier=A.inheritance(s);
      if(!tier)return '';
      return A.trial(s,4)?'「空白的履历」禁用传承':'本次最高 Lv.'+levelText(x.high)+' × '+tier.percent+'%';
    }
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
    const softcaps=W.Core.Config.softcaps.map(stage=>[stage.name,A.unlockLevel(stage)]).filter(([,l])=>l!=null);
    function softcapDetails(){
      const x=A.get(R.getState()),high=A.hist(x);
      return {title:'量级软上限',lead:'本轮最高 Lv.'+levelText(high),refresh:true,
        rows:['达到对应等级后解除普通 J 和战力的量级软上限。本轮扣级、改换种族和冒险者转生不会撤销。挑战的额外压制仍生效。',
          ...softcaps.map(([name,l])=>[name,'Lv.'+l+(high>=l?' · 已解除':' · 未达成')])]};
    }
    function exemption(s,x,v){
      if(!x.special.includes(5)||x.god)return '';
      const ids=x.freePair,names=ids.map(i=>C.jobs[i][2]).join('＋');
      if(!ids.length)return '神话豁免未启用 · 请选择两个同阶职业';
      if(ids.some(i=>!v.j(i)))return '豁免未生效 · '+names+' 有职业未启用';
      if(ids.length<2)return '豁免待配对 · '+names+'，再选一个'+tierName(C.jobs[ids[0]][0])+'职业';
      if(!v.free)return '豁免未生效 · '+names+' 已合并或不同阶';
      const before=A.profile(s,{...x,freePair:[]});
      return '豁免生效 · '+names+' · 兼职 '+before.m+' → '+v.m+' · 升级经验 '+fmt(before.need)+' → '+fmt(v.need);
    }
    function jobDetails(){
      const s=R.getState(),x=A.get(s),v=A.profile(s,x);
      return {title:'升级经验',lead:fmt(A.experience(x))+' / '+fmt(v.need),refresh:true,
        rows:[['当前等级',String(x.level)],['基础需求',levelText(x.level)+' × 10 = '+fmt(x.god?v.need:10*x.level)],['有效兼职',v.m+' 份'],
          ['兼职参数',Math.round(v.p*100)+'%'],['升级需求',fmt(v.need)],
          '同阶多启用一个职业，通常多一份兼职。兼职提高升级所需经验。',
          '同阶职业数减 1，最低为 0，各阶相加。魔剑士、退魔师各合并一对，有效豁免再少计一份。登神后保留兼职成就资格，升级经验按零兼职计算。',
          exemption(s,x,v),['本轮最高等级',levelText(A.hist(x))],'当前等级决定升级需求和基础产量。本轮最高等级决定职业开放、重练和普通软上限解除。',
          '职业加成影响等级提供的 J 和战力。带 ★ 的称号也按职业就职。'],
        links:[['查看软上限解除等级',softcapDetails]],
        detail:[['普通兼职上限倍率','×'+fmt(1+1.25*v.p)],v.b?'魔力附刃生效，其中一份兼职的上限倍率为 ×4.8。':'',
          '基础需求为等级 ×10。按兼职参数提高指数，最高不超过基础需求乘以各份上限倍率。']};
    }
    const evolution=C.selfEvolution;
    const growthFlow=(s,x,v)=>'+'+fmt(A.growthRate(s,x,v))+'/秒';
    function growthDetails(){
      const s=R.getState(),x=A.get(s),v=A.view(s),automatic=A.autoGrowth(s,x);
      return {title:'成长值',lead:'可用 '+fmt(x.balance),refresh:true,rows:[
        ['累计获得',totalGrowth(x.growth)],['成长值倍率','×'+fmt(v.gm)],(!automatic||x.pending>0)&&['待结算',fmt(x.pending)],
        v.harvest&&['丰穰神','持续成长与讨伐收割各 ×'+v.bless.rate+'，已计入收益'],
        v.goddessGrowth>0&&['女神之力','+'+fmt(v.goddessGrowth)+'/秒 · 已计入持续获得'],
        v.goddessGrowth>0&&'当前等级^0.8 × 0.1 × 成长值倍率，不受 8000 级限制，不叠加地龙鳞。',
        x.god>=3&&['主神收割','每秒 '+fmt(v.kills)+' 有效击败 × 5'+(v.harvest?' × '+v.bless.rate:'')+'，再计入地龙鳞'],
        ...(reading.confirmed('growth')?.rows||[]),
        (automatic||x.passive)&&['持续收入试算',growthFlow(s,x,v)],
        automatic&&['固有技能 · '+evolution.name,evolution.effect],
        automatic&&((x.god?'登神后升级不额外发放成长值。':'升级获得的成长值另计。')+'持续收入与灵魂回廊共用，未满 1 点的部分累计到下次。'),
        ['转生或洗礼可退',wholeCount(x.refund)],'就职和学习技能消耗可用成长值。1000、1500、3000、6000 级首次达到时自动结算待领成长值。',
        !automatic&&'16 级起可在行动页转生，领取待结算的成长值。若成长值已自动结算，仍可首次转生。']};
    }
    const divineRate=(v,posted=reading.confirmed('divinity'))=>posted?.text??'预计 +'+W.UI.Format.readout(v.mana,fmt)+'/秒';
    function yieldDetails(){
      const s=R.getState(),x=A.get(s),v=A.view(s);
      const posted=x.god&&reading.confirmed('divinity');
      return x.god?{title:'神力',lead:divineRate(v,posted),rows:[['持有',fmt(x.mana)],['累计',fmt(x.total)],
        ...(posted?.rows||[]),['当前产出试算','+'+W.UI.Format.readout(v.mana,fmt)+'/秒'],
        ...v.selected.filter(y=>y.divinity).map(y=>[y.name,fmt(y.divinity)+'/秒']),x.heart>0&&['高贵的心灵','×'+fmt(A.heartMana(x.heart))+'（已计入总倍率）'],['总倍率','×'+fmt(v.manaBoost)],'自然增长与讨伐所得合计后乘以倍率。'],refresh:true}:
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
        return appleDetails();
      }
      return null;
    }
    function monsterDetails(i){
      const s=R.getState(),x=A.get(s),v=A.view(s),y=v.rows.find(it=>it.i===i);
      const [title,,key,,full,width,base,,item,effect]=C.monsters[i];
      const rows=[['宝物',item+' ×'+x.items[i]],phrase(effect)+'每件 +'+fmt(v.perItem(i)*100)+'%。'];
      if(y) rows.push(['推荐'+ledger[key],fmt(y.req)],['达标比例',ctx.format(B.mul(y.ratio,100),2)+'%'],
        y.r!==y.ratio&&['鉴定后',fmt(y.r*100)+'%'],['基础击败效率',fmt(y.unit)],
        v.goddessFloor>=0&&['女神之力',fmt(y.unit)+' → '+fmt(y.efficiency)+' 基础效率'],
        key!=='P'&&['战力联动','×'+fmt(y.powerFactor)],['有效击败',fmt(y.q)+'/秒'],
        ['经验保留',fmt(100*y.retention)+'%'],['下件进度',fmt(x.progress[i])+' / '+fmt(y.cost)],
        ['进度增长',fmt(y.progress)+'/秒'],y.trackedFirst&&['迷宫的常客','追踪首件进度 ×1.5'],['本轮击败',fmt(x.kills[i])],
        y.food>0&&['养分',fmt(y.food)+'/秒'],y.divinity>0&&['神力',fmt(y.divinity)+'/秒']);
      const detail=[['每次基础经验',base],['满额至',full+' 级'],['基础衰减半宽',width+' 级'],
        '超过满额等级后，等级差越大，保留的经验越少。半宽越大，衰减越慢。'];
      if(y){
        detail.push(['经验倍率','×'+fmt(v.gain)],'每秒经验由有效击败次数、基础经验、经验保留率和倍率相乘得到。试炼限制可令经验归零。');
        if(y.unit>=2)detail.push('超过推荐值 1 万倍后，基础效率无上限，额外增加 0.25 × log₁₀(log₁₀(达标倍数) / 4)。');
        if(key!=='P')detail.push('战力超过 1e104 后，登神怪物额外获得战力联动。倍率 = 1 + 0.03 × log₁₀((log₁₀(战力) − 100) / 4)。');
      }
      return {title,lead:y?(v.selected.includes(y)?'讨伐中':'若选择此目标')+' · '+fmt(y.exp)+' 经验/秒':'尚未开放',rows,detail,refresh:true};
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
    const godGates=['','8000 级完成登神仪式','C5，单体 ≥1000，支付 1500 神力',
      'C6，多元 ≥10，累计神力 ≥5000','C8，公共 N⁹⁹ 及以上，高阶 ≥10，支付 10 万神力'];
    function slotLabel({kind,id}){
      switch(kind){
        case 'base':return '基础讨伐位';
        case 'job':return C.jobs[id][2];
        case 'skill':return C.skills[id][0];
        case 'challenge':return C.challenges[id].name;
        case 'army':return '魔王军 · '+C.evolution[id][0]+' 阶';
        case 'level':return '本轮最高 '+id+' 级';
        case 'god':return phases[id];
        case 'divine':return C.divine[id][0];
        case 'achievement':return C.achievements[id][0];
      }
    }
    function slotGate(s,x,v,{kind,id,met}){
      if(met){
        if(A.trial(s,2))return '试炼期间暂停';
        if(kind==='job')return '首转后需重新就职';
        if(kind==='skill')return '首转后需重新学习';
        if(kind==='army'&&!v.is(1))return '首转后需恢复魔王军资格';
        return '多目标开放后生效';
      }
      if(kind==='level')return '还差 '+(id-A.hist(x))+' 级';
      if(kind==='god')return godGates[id];
      if(kind==='challenge'){
        const {id:key,gate:[level,fee]}=C.challenges[id];
        return (x.gates.includes(key)?'':level+' 级花费 '+fee+' 级开启，')+'试炼内升至 301 级';
      }
      if(kind==='army'){
        const race=v.is(1)||v.j(22);
        return [!race&&'魔族或启用★魔王',v.r<id&&'累计 '+wholeCount(C.evolution[id][1])+' 成长值',
          A.trial(s,1)&&'本次试炼固定 D 阶'].filter(Boolean).join(' · ');
      }
      if(kind==='job'){
        if(x.god)return '登神前就职并启用';
        const gate=missing(s,x,v,id);
        if(x.jobs.includes(id))return gate||'已停用，需重新启用';
        return gate||'就职需 '+wholeCount(A.jobPrice(s,id))+' 成长值';
      }
      if(kind==='skill'){
        if(x.god)return '登神前以蜘蛛 A 阶启用★迷宫的恶梦并学习';
        const needs=[];
        if(A.hist(x)<C.skills[id][1])needs.push('达到 '+C.skills[id][1]+' 级');
        if(!v.is(3,3))needs.push('蜘蛛 A 阶');
        if(!v.j(14))needs.push('启用'+C.jobs[14][2]);
        if(!x.skills.includes(id))needs.push(C.skills[id][3]+' 成长值');
        return needs.join(' · ');
      }
      return [missing(s,x,v,77+id),C.divine[id][1]+' 神力'].filter(Boolean).join(' · ');
    }
    function slotDetails(){
      const s=R.getState(),x=A.get(s);
      if(x.heartRun)return huntDetails();
      const v=A.view(s),{rule,slots,sources}=A.slotBreakdown(s,v);
      const used=v.selected.length,free=slots-used,rows=[],current=[],paused=[],locked=[],shortcut=[];
      if(rule==='solo')rows.push('独行者试炼期间只能讨伐 1 种怪物，退出后恢复正常上限。');
      if(rule==='locked')rows.push(A.trial(s,4)?'本次试炼暂停自我进化，请先完成冒险者转生。':
        '首次冒险者转生或习得「自我进化」（'+evolution.level+' 级）后，额外讨伐位生效。');
      if(rule==='full')rows.push('「我更强！」使创世神直接拥有 '+slots+' 位，常规加成不再叠加。关闭「女神之力」仍保留全部位置。');
      if(free>0)rows.push(used===v.rows.length?'已选中所有开放的怪物，每种只能占用一位。':'可在怪物图鉴选择更多目标，或开启自动选怪补齐空位。');
      for(const part of sources){
        const {kind,id,amount,active,met}=part,name=slotLabel(part);
        if(active){
          const origin=kind==='army'?(v.is(1)?'（魔族）':'（★魔王）'):'';
          current.push([name+origin,kind==='achievement'?amount+' 位':'+'+amount+' 位']);
          continue;
        }
        if(met&&rule==='full')continue;
        const owned=kind==='job'&&x.jobs.includes(id)||kind==='skill'&&x.skills.includes(id);
        (met||owned?paused:locked).push([name+' +'+amount+' 位',slotGate(s,x,v,part)]);
      }
      if(rule==='normal'&&v.is(1)&&v.j(22)&&v.r>=4)rows.push('魔族和★魔王共用魔王军的讨伐位，每阶只算一次。');
      if(rule!=='full'){
        const achieved=A.has(s,22);
        shortcut.push(achieved?'已获得。晋升创世神后直接拥有 25 位。':'创世神获得此成就后直接拥有 25 位，与常规加成不叠加。');
        if(!achieved){
          const lack=C.goddessRelics.filter(i=>!x.items[i]).map(i=>C.monsters[i][8]);
          shortcut.push(['指定宝物',lack.length?'还缺'+lack.join('、'):'已集齐'],
            '集齐后，在无限盒子系数严格大于 10 时，累计有效击败黑翼之霸王 1 次。',['有效击败',fmt(x.black)+' / 1']);
        }
      }
      return {title:'同时讨伐',lead:'已用 '+used+' / '+slots+' 位 · 空闲 '+free+' 位',refresh:true,rows,
        sections:[['当前来源',current],['暂未生效',paused],
          [rule==='full'?'尚未解锁的常规途径（已满）':'尚未解锁的途径',locked],['特殊成就 · 我更强！',shortcut]]};
    }
    function linkSlots(node){
      node.dataset.advSlots='';
      reading.link(node,slotDetails,'查看讨伐位来源与解锁条件');
    }
    function huntDetails(){
      const s=R.getState(),x=A.get(s),v=A.view(s);
      if(x.heartRun)return {title:'高贵的心灵',rows:['职业者仅挑战等级与挑战效果生效，职业、技能、宝物、种族和特殊能力暂时无效。','讨伐暂停，公共收益、大数和其他体系照常结算。请在挑战页确认退出。']};
      return {title:'讨伐收益',lead:'预计 +'+fmt(v.exp)+' 经验/秒',refresh:true,
        rows:[['有效击败',fmt(v.kills)+'/秒'],'每个目标单独结算，再把经验相加。'],
        links:v.selected.map(y=>[y.name+' · '+fmt(y.exp)+' 经验/秒',()=>monsterDetails(y.i)]).concat([['查看升级经验',jobDetails]])};
    }
    const locked=()=>busy||ctx.getCatchUpStatus().locked;
    async function act(...args){
      if(locked())return;
      busy=true;
      try{return await ctx.performSavedAction(()=>facade.perform(R.getState(),...args),()=>{});}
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
    const foodNeed=(s,o)=>A.fruitRules(s,o).size;
    function appleDetails(){
      const s=R.getState(),x=A.get(s),v=A.view(s),rules=A.fruitRules(s,v),tier=C.fruit.find(([cap])=>cap===x.cap);
      const restricted=A.trial(s,7);
      return {title:'金苹果',lead:'持有 '+x.fruit+' 枚',refresh:true,rows:[
        '701 级起在「特殊」种下世界树。讨伐等级偏低的怪物时，因等级衰减损失的基础经验会变成养分。经验加成不计入养分。',
        restricted?'失乐园中仅达到等级上限时产生养分，果树增益暂停。':'可手选经验已衰减的怪物，或将自动选怪设为「培育」，优先选择养分高的目标。',
        ['每次成熟',wholeCount(rules.size)+' 养分 → '+rules.yield+' 枚金苹果'],
        ['养分',fmt(x.food)+' / '+wholeCount(rules.size)],['养分增长试算',fmt(v.food)+'/秒'],
        ...v.selected.map(y=>[y.name,fmt(y.food)+'/秒 · 经验衰减 '+fmt(100*(1-y.retention))+'%']),
        v.food>0&&['下次成熟','约 '+fmt((rules.size-x.food)/v.food)+' 秒'],
        !restricted&&v.win(7)&&'失乐园奖励使未满级时保留的基础经验额外转化 10% 养分。',
        !restricted&&v.k(40)&&'丰收的加护使养分 ×2。',
        !restricted&&v.is(5,5)&&'精灵 SS 在满级或培育模式下额外获得 20% 基础养分。',
        tier?(A.trial(s,8)&&x.cap===6000?'本挑战上限为 6000 级。':'本轮达到 '+x.cap+' 级且持有 '+tier[2]+' 枚时自动扣除，等级上限提升到 '+tier[1]+'。'):'已突破至 8000 级，停止培育。'],
        detailTitle:'突破所需金苹果',detail:C.fruit.map(([from,to,n])=>[from+' → '+to,n+' 枚'])};
    }
    const statisticsSections=new Map();
    function makeStatistics(current){
      const scope=current?'current':'total',panel=$('statistics-'+scope+'-panel');
      const section=el(panel,'details','statistics-section');
      section.id='statistics-'+scope+'-adventurer';
      el(el(section,'summary'),'h2','','职业者');
      const facts=el(section,'dl','statistics-facts system-statistics-facts'),cells=new Map();
      const note=el(section,'small'),table=el(section,'table','statistics-table');
      table.setAttribute('aria-label','职业者资源');
      const head=el(el(table,'thead'),'tr'),body=el(table,'tbody');
      const labels=['资源','最高值','累计获得'];
      for(const label of labels)el(head,'th','',label).scope='col';
      const values=[];
      for(const label of ['成长值','神力']){
        const tr=el(body,'tr');el(tr,'th','',label).scope='row';
        for(const column of labels.slice(1)){
          const td=el(tr,'td');
          el(td,'small','',column).setAttribute('aria-hidden','true');
          values.push(el(td,'b'));
        }
      }
      const detail=el(section,'details','statistics-section');
      el(detail,'summary','','职业、种族与挑战明细');
      const lists=el(detail,'dl','statistics-facts system-statistics-facts adv-statistics-lists');
      function fact(label,value,parent=facts){
        let cell=cells.get(label);
        if(!cell){
          const item=el(parent,'div');
          el(item,'dt','',label);cell=el(item,'dd');cells.set(label,cell);
        }
        ctx.setHiddenIfChanged(cell.parentNode,value==null);
        if(value!=null)text(cell,String(value));
      }
      return {section,fact,values,note,lists};
    }
    function renderStatistics(s,current){
      const x=A.get(s);
      let view=statisticsSections.get(current);
      if(!view){
        if(!x)return;
        view=makeStatistics(current);statisticsSections.set(current,view);
      }
      const {section,fact,values,note,lists}=view;
      ctx.setHiddenIfChanged(section,!x);if(!x)return;
      const row=A.statistics(x,current),tier=A.inheritance(s),v=current?A.profile(s,x):null;
      const names=(ids,source,index=0)=>ids.map(i=>source[i][index]).join('、')||'无';
      const stage=['未登神','单体宇宙','多元宇宙','高阶多元','无限盒子'];
      const level=n=>n?'Lv.'+levelText(n):'暂无';
      const legacy=!current&&row.partial;
      const minimum=legacy?'≥ ':'';
      fact('最高等级',minimum+level(row.level));
      fact('冒险者转生',row.rebirths?minimum+wholeCount(row.rebirths)+' 次':legacy?'未记录':'0 次');
      fact('最高转生起始等级',legacy&&!row.inherit?'未记录':level(row.inherit));
      fact('已解锁传承',tier?tier.percent+'%':'未解锁');
      fact('已学职业',row.jobs.length+' / '+C.jobs.length);
      fact('最多有效兼职',row.multi?minimum+row.multi+' 份':legacy?'未记录':'0 份');
      if(current){
        fact('当前种族',v.omni?'全能种族':C.races[x.race][0]);
        fact('当前进化',C.evolution[A.rank(x)][0]+' · '+C.evolution[A.rank(x)][x.race+2]);
      }
      fact('最高进化',C.evolution[Math.max(...row.ranks)][0]);
      fact('SSS 种族',row.ranks.filter(n=>n===6).length+' / '+C.races.length);
      const stagePrefix=legacy&&row.god<4?'至少':'';
      fact('最高神格',legacy&&!row.god?'未记录':stagePrefix+phases[row.god]);
      fact('最高世界阶段',legacy&&!row.god?'未记录':stagePrefix+stage[row.god]);
      fact(current?'当前神职':'历任神职',legacy&&row.god&&!row.roles.length?'未记录':names(current?A.godRoles(x):row.roles,C.godJobs));
      fact('神性解放最高等级',row.release);
      fact('世界再造最高等级',row.world);
      const wins=legacy?A.challengeMinimum(s,row):row.wins.length;
      fact('职业者挑战',legacy&&!wins?'未记录':(wins===C.challenges.length?'':minimum)+wins+' / '+C.challenges.length);
      fact('高贵的心灵 · 最高',level(row.heart));
      if(current){
        fact('心灵已结算',level(x.heart));
        fact('心灵挑战中',x.heartRun?level(A.currentLevel(x)):null);
        fact('当前在职',x.heartRun||!A.active(s)?'暂停':x.god?'已登神':names(x.enabled.filter(v.j),C.jobs,2),lists);
        fact('当前有效兼职',!x.heartRun&&A.active(s)?v.m+' 份':'暂停',lists);
      }
      fact('已学职业明细',names(row.jobs,C.jobs,2),lists);
      fact('各族最高进化',row.ranks.map((n,i)=>n<0?'':C.races[i][0]+' '+C.evolution[n][0]).filter(Boolean).join('、'),lists);
      fact('已通过挑战',row.wins.map(id=>C.challenges[id].name).join('、')||(legacy?'名称未记录':'无'),lists);
      if(!current)x.history.concat(['','']).slice(0,2).forEach((entry,i)=>fact('转生记录 '+(i+1),entry||null,lists));
      text(note,(current?'本轮从本次无限转生起统计。':'')+'累计获得按实际到账统计，退款和挑战继承不重复计入。'+
        (row.partial?'旧档沿用已有记录，历史数据可能不完整。':''));
      [row.peakGrowth,row.growth,row.peakMana,row.mana].forEach((n,i)=>{
        const unknown=legacy&&(n===0||n==='0')&&(i<2?row.rebirths||row.god:row.god);
        text(values[i],unknown?'未记录':fmt(n));
      });
    }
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
        const posted=(x.god||A.autoGrowth(s,x))&&reading.confirmed('growth');
        text($('adventurer-pending'),posted?.text??(x.god?'累计 '+totalGrowth(x.growth):
          A.autoGrowth(s,x)?'预计 '+growthFlow(s,x,profile):'待结算 '+fmt(Math.floor(x.pending))));
        if(x.god){
          text($('adventurer-divinity'),fmt(x.mana));
          text($('adventurer-total-divinity'),reading.confirmed('divinity')?.text??'累计 '+fmt(x.total));
        }
      }
      return true;
    }
    const globalReward=level=>'全局收益 ×'+W.Simulation.Compensation.heartMultiplier(level);
    const heartLabel=x=>{
      const {t,l,exp}=heartProgress(x);
      const target=[100,500,1000,3000,10000].find(v=>v>l)||Math.ceil((l+1)/10000)*10000;
      return '挑战 Lv.'+l+' · 经验 '+fmt(exp)+' / '+fmt(10*l)+' · 结算经验 ×'+fmt(1+l/100)+' · 成长 +'+fmt(100*A.heartGrowth(l))+'%'+' · 神力 ×'+fmt(A.heartMana(l))+' · '+globalReward(l)+' · 至 '+target+' 级约 '+fmt(A.heartTime(target)-t)+' 秒';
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
      linkSlots(action.name);
      reading.link(action.info,huntDetails);
      const smart=btn(action.tools,'自动选怪',()=>act('toggle','smart'));
      const rebirth=card(details,'冒险者转生','重置等级、经验、J、战力与普通强化。清空职业、技能和相关配置，退回净支出。保留本轮用时、宝物、特殊能力和购买记录。');
      const settledNotice='成长值已自动结算，首转不重复发放';
      rebirth.row.classList.add('adv-action');
      const racePick=el(rebirth.tools,'select','sci-select');racePick.setAttribute('aria-label','转生种族');
      el(racePick,'option','','保留种族').value='-1';
      C.races.forEach(([name],i)=>el(racePick,'option','',name).value=i);
      const reb=btn(rebirth.tools,'主动转生',()=>{
        const s=R.getState(),x=A.get(s),status=A.rebirthStatus(s,x);
        if(locked()||!status.allowed)return;
        const lead=status.settledFirst?settledNotice+'。确认重置':'领取成长值并重置';
        const basis=rebirthBasis(s,x);
        const start=(basis?basis+'，':'')+'转生后从 '+A.rebirthLevel(s,x)+' 级开始。';
        const bonus=W.Core.Registries.isCultivationActive(s,'immortal')?W.Core.Reset.mahayanaNotice(s,true):'';
        confirmAct(lead+'本轮等级、经验、J、战力和普通强化？职业、技能、印记、捕食、拟态、豁免和队列重置，返还 '+wholeCount(x.refund)+' 成长值。'+start+bonus+W.Core.Reset.initialPowerNotice(s)+(x.autoLearn?'已开启自动重修。':''),'rebirth',+racePick.value<0?x.race:+racePick.value);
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
        text(action.info,x.heartRun?'职业者暂停讨伐，公共收益、大数和其他体系照常结算。':'预计 +'+fmt(v.exp)+' 经验/秒 · 击败 '+fmt(v.kills)+'/秒');
        const guide=solo?'独行者试炼中，每开放一种新怪物可切换一次目标。':
          v.smart?'可以固定目标，空位按所选策略自动补齐。':
          v.rows.length===1?'4 级开放独角兔':v.slots===1?'在下方切换讨伐目标。':'在下方选择目标，每种怪物都按完整次数结算。';
        const unlock=unlocked||solo?'':A.hist(x)<16?'16 级首转解锁自动选怪':'首转解锁自动选怪';
        text(action.hint,x.heartRun?'仅挑战等级与挑战效果生效，前往挑战页退出。':unlock?guide.replace(/。$/,'')+' · '+unlock:guide);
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
          text(income.info,'成长值 '+(reading.confirmed('growth')?.text??'预计 '+growthFlow(s,x,v))+' · 升级收益自动到账');
          text(income.hint,'无需转生，保留等级与经验。');
        }
        reb.disabled=!status.allowed||locked();
        const payout=status.settledFirst?settledNotice:'待领取 '+Math.floor(x.pending)+' 成长值';
        const basis=status.visible&&rebirthBasis(s,x);
        const forecast=basis?basis+' · 转生后 '+A.rebirthLevel(s,x)+' 级':'历史最高 Lv.'+levelText(A.hist(x));
        text(rebirth.hint,(x.level<16?'当前等级不足 16 级 · ':'')+payout+' · '+forecast);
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
      const tools=el(root,'div','adv-options');
      const limits=el(tools,'button','secondary-button','软上限');limits.type='button';
      reading.link(limits,softcapDetails);
      const hide=btn(tools,'隐藏已解锁',()=>act('toggle','hideOwned'));hide.id='adventurer-owned-filter';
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
      const showLearning=(s,x)=>A.has(s,24)||x.queue.length>0;
      function showSpecial(s,x,v,i){
        if(i===1)return false;
        if(x.god)return i===0&&x.special.includes(0);
        if(x.special.includes(i))return true;
        if(x.level<C.special[i][1])return false;
        if(i===2)return !!(x.jobs.length||x.skills.length);
        // At the level cap show the remaining ritual requirements, even before they are met.
        return true;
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
          const supplement=x.god&&id<35&&(owned?A.canSupplement(s,x,id,v):fee!==null);
          a.row.hidden=owned&&x.hideOwned&&!supplement||!showPurchase(s,x,id,owned,fee);
          if(a.row.hidden)return;
          b.hidden=owned;b.disabled=fee===null||(div?W.Cultivation.ScienceEconomy.cmp(x.mana,fee)<0:fee>x.balance)||locked();
          const gate=fee===null&&!live?missing(s,x,v,id):'';
          const price=fee??(id<35?A.jobPrice(s,id):div?C.divine[id-77][1]:Math.ceil(C.skills[id-35][3]*(id<51&&v.is(0,1)?.9:1)));
          const refund=v.is(0,4)&&(id===10||id===11);
          const paid=refund?price*.9:price;
          text(b,(supplement?'补职\n':id<35?'就职\n':'学习\n')+fmt(paid)+(div?' 神力':' 成长值'));
          let hint=owned?(live?'生效中':id<35&&!x.enabled.includes(id)?'已停用':gate||'前置未满足，已休眠'):gate;
          if(!owned&&refund)hint+=(hint?' · ':'')+'需持有 '+fmt(price)+' 成长值';
          if(!owned&&!gate&&id<35&&fee!==null){
            const after=A.profile(s,{...x,jobs:x.jobs.concat(id),enabled:x.enabled.concat(id)});
            if(after.need!==v.need)hint+=(hint?' · ':'')+'升级经验 '+fmt(v.need)+' → '+fmt(after.need);
          }
          if(supplement)hint=(id===22&&!A.has(s,10)?'启用后由自我进化结算，完成魔王转生。':'仅从补职后开始累计成就进度。')+'本次登神期间不可停用。';
          text(a.hint,hint);
          a.hint.hidden=!hint;
          queue.hidden=owned||!A.careerUnlocked(x)||x.god&&id<77&&queued<0;text(queue,queued<0?'加入队列':'移出队列 '+(queued+1));
          if(on){
            on.hidden=!owned||!!x.god&&!supplement;text(on,supplement?'补职启用':x.enabled.includes(id)?'停用':'启用');
            const picked=x.freePair.includes(id),partner=x.freePair.length===1&&!picked&&v.j(x.freePair[0]);
            pair.hidden=!owned||!!x.god||!x.special.includes(5)||!live&&!picked;
            if(!pair.hidden){
              const invalid=partner&&!A.profile(s,{...x,freePair:[x.freePair[0],id]}).free;
              pair.disabled=locked()||invalid;
              text(pair,picked?v.free?'已豁免 · 取消':'已选 · 取消':invalid?
                (C.jobs[x.freePair[0]][0]!==C.jobs[id][0]?'需同阶':'已合并'):partner?'配对豁免':x.freePair.length?'重新配对':'神话豁免');
              mark(pair,picked);
            }
          }
        });
      }
      function jobs(){
        const jobInfo=card(panels[0],'职业履历');
        jobInfo.row.classList.add('adv-career');
        reading.link(jobInfo.info,jobDetails);
        const roles=C.godJobs.map(([name,describe],i)=>{
          const a=card(panels[0],name);
          a.row.dataset.advRole=i;
          const swap=[0,1].map(slot=>btn(a.tools,'',()=>{
            const old=A.godRoles(A.get(R.getState()))[slot];
            if(old!==undefined)act('role',i,old);
          }));
          return (x,v)=>{
            a.row.hidden=!x.god;
            if(!x.god)return;
            const active=v.roles.includes(i);
            text(a.info,describe(v.bless));
            text(a.hint,active?'已生效':'未生效');
            swap.forEach((b,slot)=>{
              const current=v.roles[slot];
              b.hidden=active||current===undefined;
              if(!b.hidden){
                text(b,x.god===1?'选择神职':'替换'+C.godJobs[current][0]);
                b.disabled=locked();
              }
            });
          };
        });
        draw[0].push((s,x,v)=>{
          text(jobInfo.name,x.god?'普通职业履历已封存':A.hist(x)<16?'自动讨伐中':'职业履历');
          const guide=A.hist(x)<16?'16 级可转生，领取成长值后就职。':
            A.trial(s,0)?'本次试炼禁用职业':!x.god&&A.hist(x)>=51&&!v.tiers[1]?'启用任一Ⅰ阶职业后开放Ⅱ阶职业':'';
          text(jobInfo.info,guide||'有效兼职 '+v.m+' · 升级经验 '+fmt(v.need));
          text(jobInfo.hint,[exemption(s,x,v),x.hideOwned&&x.jobs.length?'已隐藏 '+x.jobs.length+' 个职业':''].filter(Boolean).join(' · '));
          if(x.god){
            text(jobInfo.name,phases[x.god]+' · 神职 '+v.roles.length+'/'+C.godJobs.length);
            text(jobInfo.info,v.roles.map(i=>C.godJobs[i][0]).join('、')+' 生效中 · 神职不计兼职');
            text(jobInfo.hint,x.god<3?'新生神可选一职，上位神可选两职，主神起三职同时生效。':'三项神职全部生效。');
          }
          if(A.careerUnlocked(x)){
            const pending=[];
            if(!A.has(s,3))pending.push('左右开弓 '+A.multiProgress(x,v.careerM)+' / 100 级');
            if(!A.has(s,11))pending.push('百艺归一 '+Math.floor(x.dragon)+' / 100 只');
            if(x.god&&!A.has(s,10))pending.push(v.j(22)?'魔王转生待成长值结算':'魔王转生需启用★魔王');
            if(pending.length)text(jobInfo.hint,[jobInfo.hint.textContent,x.god?'成就计入 '+v.careerM+' 份兼职，缺少时可手动补职。':'',...pending].filter(Boolean).join(' · '));
          }
          roles.forEach(f=>f(x,v));
        });
        C.jobs.forEach(([t,l,name,cost,effect],i)=>purchase(0,'ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ'[t-1]+'　'+name,effect,i,'Lv.'+l+' · '+cost+' 成长值'));
      }
      function races(){
        const blood=card(panels[1],'血脉进化');
        blood.row.id='adventurer-promotion';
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
              (missing.length?'\n还差'+missing.join('、'):'')+(x.god?'\n可在下方培养缺少的血脉，保留当前种族与等级。':''));
          }
          text(blood.name,x.god?phases[x.god]:'当前血脉 · '+current);
          promote.hidden=!x.god||x.god===4;
          blood.row.classList.toggle('adv-purchase',!promote.hidden);
          blood.tools.hidden=promote.hidden;
          text(blood.info,fixed?'最弱魔物挑战期间固定为 D 级史莱姆。':
            v.omni?'全能种族已生效。六族共享 '+row[0]+' 阶及以下效果，满足对应种族前置。':x.god?'血脉已固定为 '+current+'。':
            !A.resetOnRaceChange(s,x)?'改换种族保留等级和经验。':(x.freeRace?'首次随时可改换。':'51 级起可再次改换。')+'改换后回到 1 级，经验清零，保留待领成长值。');
          bar.hidden=fixed||!!x.god||!next;
          if(!bar.hidden){
            if(bar.max!==next[1])bar.max=next[1];
            if(bar.value!==x.growth)bar.value=x.growth;
          }
          text(blood.hint,x.god?(x.god===4?'无等级上限':phases[x.god+1]+' · '+godGates[x.god+1]):
            fixed?'本次挑战无法进阶或改换种族。':'累计成长值 '+totalGrowth(x.growth)+(next?' / '+wholeCount(next[1])+' · 距 '+next[0]+' 级'+(v.omni?'':next[race+2])+' 还差 '+wholeCount(next[1]-x.growth):' · 已达最高阶'));
        });
        C.races.forEach(([name,...effects],i)=>{
          const block=el(panels[1],'article','adv-race'),head=el(block,'div','adv-race-head');
          block.dataset.advRace=i;
          const label=el(head,'h2','',name),stage=el(label,'span','adv-race-stage');
          const tools=el(head,'div','sci-tools');
          const swap=btn(tools,'改换种族',()=>{
            const s=R.getState(),x=A.get(s);
            if(A.resetOnRaceChange(s,x)&&(x.level>1||x.exp>0))
              confirmAct('改换为'+C.races[i][0]+'后回到 1 级、经验清零。保留最高等级和待领成长值，不触发转生。确认改换？','race',i);
            else act('race',i);
          }),mimic=btn(tools,'拟态',()=>act('mimic',i));
          const train=btn(tools,'培养至 SSS',()=>act('trainRace',i));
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
            const fixed=A.trial(s,1),current=v.is(i),reset=A.resetOnRaceChange(s,x),blocked=reset&&!x.freeRace&&x.level<C.special[1][1];
            train.hidden=!A.trainable(s,x,i);train.disabled=locked();
            block.hidden=train.hidden&&!current&&!v.k(24)&&(fixed||!!x.god||blocked);
            if(block.hidden)return;
            if(previous!==current){
              fold.open=current&&!v.omni;previous=current;
              block.classList.toggle('is-equipped',current);
            }
            const tier=C.evolution[v.r];
            text(stage,(v.omni?'已生效':current?'当前血脉':fixed||x.god?'血脉预览':'改换预览')+' · '+tier[0]+' '+tier[i+2]);
            text(summary,fold.open?'进阶效果':tier[0]+' 阶 · '+effects[v.r]);
            swap.hidden=current||fixed||!!x.god;
            swap.disabled=locked()||blocked;
            text(swap,reset?'改换至 1 级':'免费改换');
            mimic.hidden=v.omni||!v.k(24)||current;
            mark(mimic,x.mimic.includes(i));
            const copied=!current&&v.base(i);
            text(mimic,copied?'取消拟态':'拟态 D 阶');
            tools.hidden=swap.hidden&&mimic.hidden&&train.hidden;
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
          innate.row.hidden=x.hideOwned||!A.autoGrowth(s,x);
          if(!innate.row.hidden)text(innate.hint,evolution.level+' 级自动习得 · 成长值试算 '+growthFlow(s,x,v));
        });
        C.divine.forEach(([name,fee,e],i)=>purchase(2,name,e,77+i,(i<9?'上位神':'主神')+' · '+fee+' 神力'));
        C.skills.forEach(([name,l,gate,cost,e],i)=>purchase(2,name,e,35+i,'Lv.'+l+' · '+gate+' · '+cost+' 成长值'));
      }
      function monsters(){
        const targets=card(panels[3],'怪物图鉴','每种怪物掉落一种宝物');
        targets.row.id='adventurer-monsters';
        const count=el(targets.hint,'span'),treasures=el(targets.hint,'span');
        linkSlots(count);
        reading.link(targets.name,()=>({title:'怪物图鉴',lead:targets.hint.textContent,refresh:true,links:[['查看讨伐位来源',slotDetails]],
          rows:['每种怪物对应一种宝物，每多一件，下件需求翻倍。',
            '出手频率提高时，每秒有效击败量、经验和讨伐获得的宝物进度同比增加。',
            '等级 J 和战力分别取单个目标能触发的最佳组合。增加目标不会摊薄加成。']}));
        const markInfo=el(targets.row.firstElementChild,'p');
        const collect=btn(targets.tools,'追踪缺失首件',()=>act('collect'));
        const modes=all(targets.tools,['练级','收集','培育','神力'],'mode');
        modes[2].id='adventurer-cultivate';
        const clear=btn(targets.tools,'清除选择',()=>act('clear'));
        draw[3].push((s,x,v)=>{
          markInfo.hidden=!v.k(6);
          if(!markInfo.hidden)text(markInfo,'猎人印记 · '+C.monsters[x.marked][0]+'。讨伐时，'+C.monsters[x.marked][8]+'进度 ×1.6。更换印记不切换目标。');
          collect.hidden=!A.smartUnlocked(s,x)||A.trial(s,2);
          clear.hidden=!x.targets.length||A.trial(s,2);
          text(clear,v.smart?'解除全部固定':'恢复默认目标');
          text(count,'同时讨伐 '+v.selected.length+' / '+v.slots);
          text(treasures,' · 宝物 '+v.n+' / '+C.monsters.length);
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
        const learn=card(panels[4],'自动重修');
        learn.row.classList.add('adv-learning');
        const auto=btn(learn.tools,'',()=>act('toggle','autoLearn')),specialAuto=btn(learn.tools,'',()=>act('toggle','autoSpecial'));
        auto.id='adv-auto-learn';specialAuto.id='adv-auto-special';
        const label=id=>id<35?C.jobs[id][2]:id<77?C.skills[id-35][0]:id<90?C.divine[id-77][0]:C.special[id-90][0];
        reading.link(learn.name,()=>{
          const x=A.get(R.getState());
          return {title:learn.name.textContent,refresh:true,rows:[
            '手动加入队列的项目按排列顺序优先购买。只有实际买过的项目会进入重修记录。',
            A.has(R.getState(),24)&&'每次结算最多重修一项。职业、技能和神化能力按可支付的低价优先，仍需满足前置。洗礼会关闭职业和技能重修。',
            A.has(R.getState(),24)&&'特殊能力会扣除等级并清空本级经验，只重开冒险专长、狩猎委托、世界树的幼苗、神话位阶和伊甸园。',
            ['购买队列',x.queue.map(label).join('、')||'空'],
            A.has(R.getState(),24)&&['已解锁过',x.learned.map(label).join('、')||'暂无']]};
        });
        draw[4].push((s,x)=>{
          learn.row.hidden=!showLearning(s,x);
          if(learn.row.hidden)return;
          const unlocked=A.has(s,24);
          text(learn.name,unlocked?'自动重修':'购买队列');
          text(learn.info,unlocked?'只重修买过的项目，按当前费用扣成长值或神力。特殊能力会扣级并清空本级经验。':'满足条件时依次自动购买。最高达到 1000 级后开放自动重修。');
          text(learn.hint,x.queue.length?'队列 · '+x.queue.map(label).join(' → '):'已记录 '+x.learned.length+' 项 · 点击标题查看');
          auto.hidden=!unlocked;specialAuto.hidden=!unlocked||!!x.god;
          text(auto,'职业与技能 · '+(x.autoLearn?'开':'关'));mark(auto,x.autoLearn);
          text(specialAuto,'特殊能力 · '+(x.autoSpecial?'开':'关'));mark(specialAuto,x.autoSpecial);
        });
        function ritualHint(s,x,v){
          if(!W.Meta.Infinity.has(s,'C1'))return '需无限强化 C1';
          if(v.r!==6)return '需 SSS 血脉';
          if(!v.tiers[10])return '需启用一项 Ⅹ 阶职业';
          if(x.kills[15]<100)return '终焉之龙 '+fmt(x.kills[15])+' / 100';
          const items=x.items.slice(0,16).filter(Boolean).length;
          return items<13?'普通宝物 '+items+' / 13':'成长值（含待领）'+fmt(A.sealFunds(x))+' / 100 万';
        }
        const sealConditions=x=>['C1 · 8000 级 · SSS · Ⅹ阶在职',
          ['终焉之龙',fmt(x.kills[15])+' / 100'],['普通宝物',x.items.slice(0,16).filter(Boolean).length+' / 13'],
          ['成长值（含待领）',fmt(A.sealFunds(x))+' / 100 万']];
        C.special.forEach(([name,lv,fee,e],i)=>{
          if(i===1)return;
          const a=card(panels[4],i===2?'洗礼 · 重置职业与技能':name,e);
          a.row.id='adventurer-special-'+i;
          a.row.classList.add('adv-special','adv-purchase');
          if(i===0||i===7){
            text(a.info,i===7?'消耗 100 万成长值，登神后血脉固定。':'洞察、博学、幸运可切换');
            reading.link(a.name,()=>{
              const x=A.get(R.getState());
              return {title:name,lead:e,refresh:true,rows:i===7?sealConditions(x):[a.hint.textContent]};
            });
          }
          if(i===4)reading.link(a.name,appleDetails);
          const b=btn(a.tools,'购买',()=>{
            const s=R.getState(),x=A.get(s),cost=A.feeFor(x,i,s);
            const msg=i===2?'消耗 '+cost+' 级，清空本级经验、职业、技能、豁免组合和购买队列，关闭职业与技能自动重修，退还 '+wholeCount(x.refund)+' 成长值。确认洗礼？':
              '确认扣除 '+cost+' 级并开启'+name+'？'+(i===7?'先结清待领成长值，再扣 100 万成长值。'+(!A.omniRace(s)?'登神后种族固定，仍可培养缺少的 SSS 血脉。':''):'');
            confirmAct(msg,'special',i);
          });
          const labels=['洞察','博学','幸运'],feats=i===0?all(a.tools,labels,'feature'):[];
          draw[4].push((s,x,v)=>{
            const cost=A.feeFor(x,i,s),owned=x.special.includes(i);
            a.row.hidden=!showSpecial(s,x,v,i)||x.hideOwned&&owned&&i!==0;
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
              text(a.hint,(x.level<lv?'需要 Lv.'+lv+' · ':'')+'可退还 '+wholeCount(x.refund)+' 成长值'+(x.autoLearn?' · 洗礼会关闭职业与技能重修':''));
            }else if(i===4&&owned){
              const [,next,need]=C.fruit.find(([start])=>start===x.cap)||[];
              text(a.hint,need?'金苹果 '+x.fruit+' / '+need+' · 满 '+x.cap+' 级自动突破至 '+next+' 级 · 点击标题查看培育规则':'已完成全部突破');
            }else if(i===5&&owned)text(a.hint,exemption(s,x,v));
            else text(a.hint,i===7?(A.seal(s,x,v)?'条件已满足':ritualHint(s,x,v)):owned?'已开启':gate);
          });
        });
        const voice=card(panels[4],'世界之声'),lawExponent=W.Cultivation.AdventurerSystem.worldLawExponent;
        const voiceText=(s,v,exp)=>{
          const law=lawExponent(s);
          return '神力 '+divineRate(v)+(law>1?' · 世界法则 ^'+law:'')+' · 含神职 J ^'+exp.joules+' · 战力 ^'+exp.power;
        };
        voice.row.classList.add('adv-purchase');
        reading.link(voice.name,()=>{
          const s=R.getState(),x=A.get(s),v=A.view(s),bonus=A.divineBonus(x);
          const exp=W.Cultivation.AdventurerSystem.gainExponents(s);
          return {title:'世界之声',lead:voiceText(s,v,exp),refresh:true,
            rows:['自动升级可与讨伐并行。消费神力不影响累计加成。',
              ['累计神力',fmt(x.total)],['自动升级速度',x.godAuto?fmt(v.auto)+' 级/秒':'已关闭'],
              ['神力自动升级',fmt(v.divineAuto)+' 级/秒'+(x.godAuto?'':' · 暂停')],
              v.magic&&['魔神','神力 ×'+v.bless.divine+'，神力自动升级速度 ×'+v.bless.rate],
              v.harvest&&['丰穰神','有效击败与成长值各 ×'+v.bless.rate+'，讨伐经验与宝物进度各 ×'+v.bless.divine],
              ['职业者获取指数合计','J ^'+exp.joules+'，战力 ^'+exp.power],
              v.magic&&['魔神 · J 指数','+'+v.bless.joulePoints/100],v.war&&['战神 · 战力指数','+'+v.bless.powerPoints/100],
              lawExponent(s)>1&&['世界法则','高阶多元每阶使 J 和战力获取指数 +0.01，最高 ^2。'],
              ['神力加成值','log₁₀(1 + '+fmt(x.total)+' ÷ 100000)，上限 3，当前 '+fmt(bonus)],
              ['J 联动',fmt(v.jc)+' / '+fmt(v.linkCap)+'，提升神力获取'],
              ['战力联动',fmt(v.pc)+' / '+fmt(v.linkCap)+'，提升有效击败量'],
              ['系数联动',fmt(1+.1*Math.min(v.pc,v.jc))+' × '+fmt(1+.15*bonus)+' = '+fmt(v.mw)],
              x.god===4&&A.has(s,22)&&['女神之力',x.goddess?'生效中 · 借用效率 '+fmt(v.goddessFloor):'已关闭 · 仍保留 25 个讨伐位'],
              v.goddessLevel>0&&['女神额外等级',x.godAuto?'+'+fmt(v.goddessLevel)+' 级/秒':'自动升级已关闭'],
              v.goddessGrowth>0&&['女神额外成长值','+'+fmt(v.goddessGrowth)+'/秒 · 成长值倍率 ×'+fmt(v.gm)],
              x.god===4&&A.has(s,22)&&'额外等级 = 当前等级^0.8 × 0.01，与神力自动升级相加。关闭自动升级只暂停升级，仍获得成长值。',
              x.god===4&&A.has(s,22)&&'额外成长值 = 当前等级^0.8 × 0.1 × 成长值倍率。已计入丰穰神，不受 8000 级限制。',
              x.god===4&&A.has(s,22)&&'对基础效率大于 0 的目标，取自身与下列已持有宝物对应怪物中的最高效率。低于 3 时补足差距的 10%，达到或超过 3 时保留全部效率。',
              x.god===4&&A.has(s,22)&&'例如自身效率为 1，借用效率为 2，最终效率为 2.1。各目标的效率变化可在怪物详情查看。',
              ['树构造点的神力倍率','1 + 0.1 × '+fmt(bonus)+' = '+fmt(1+.1*bonus)]],
            detailTitle:'神格进度',detail:[['我更强！',fmt(x.black)+' / 1'],
              ...C.goddessRelics.map(i=>[C.monsters[i][8],x.items[i]?'已获得'+(x.god===4?' · 基础效率 '+fmt(v.rows.find(y=>y.i===i).unit):''):'0 / 1'])],
            links:[['神力来源',yieldDetails]]};
        });
        const voiceBtn=btn(voice.tools,'自动升级',()=>toggleVoice('godAuto')),goddess=btn(voice.tools,'女神之力',()=>toggleVoice('goddess'));
        async function toggleVoice(key){
          if(locked())return;
          // Both switches use the same action slot, even before the next draw.
          voiceBtn.disabled=goddess.disabled=true;
          try{await act('toggle',key);}
          finally{voiceBtn.disabled=goddess.disabled=locked();}
        }
        draw[4].push((s,x,v)=>{
          voiceBtn.disabled=goddess.disabled=locked();
          voice.row.hidden=!x.god;mark(voiceBtn,x.godAuto);goddess.hidden=!A.has(s,22)||x.god!==4;mark(goddess,x.goddess);
          text(voiceBtn,'自动升级 · '+(x.godAuto?'开':'关'));
          text(goddess,'女神之力 · '+(x.goddess?'开':'关'));
          text(voice.info,voiceText(s,v,W.Cultivation.AdventurerSystem.gainExponents(s)));
          const total=A.atLevelCap(x)?'等级已满':x.godAuto?'自动提升 +'+fmt(v.auto)+' 级/秒':'自动升级已关闭';
          const bonus=v.goddessGrowth?' · 女神额外'+(x.godAuto?'等级 +'+fmt(v.goddessLevel)+'/秒，':'')+'成长值 +'+fmt(v.goddessGrowth)+'/秒':'';
          text(voice.hint,total+bonus);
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
        text(growth,x.heartRun?'职业、技能、宝物、种族和特殊能力暂时无效。':'成长值 '+fmt(x.balance)+' · 累计 '+totalGrowth(x.growth)+' · '+(v.omni?'全能种族':C.evolution[v.r][A.trial(s,1)?4:x.race+2]));
        text(god,x.god&&!x.heartRun?phases[x.god]+' · 神力 '+fmt(x.mana)+'（'+divineRate(v)+'）':'基础 J +'+fmt(v.joules)+'/秒 · 战力 +'+fmt(v.power)+'/秒');
        tabs[2].hidden=!showSkills(s,x,v);
        const nextCap=softcaps.find(([,l])=>A.unlockProgress(x)<l);
        text(limits,nextCap?'软上限 · '+nextCap[0]+' Lv.'+nextCap[1]:'软上限 · 全部解除');
        tools.hidden=!!x.heartRun;
        hide.hidden=![0,2,4].includes(page);
        text(hide,x.hideOwned?'显示已解锁':'隐藏已解锁');mark(hide,x.hideOwned);
        tabs[4].hidden=!x.god&&!showLearning(s,x)&&!C.special.some((_,i)=>showSpecial(s,x,v,i));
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
        if(!x.heartRun&&A.has(s,0))detail.push('第一份委托使所有职业者宝物进度 ×1.25。');
        if(v.j(7))detail.push('斥候使每秒有效击败量 ×1.15，直接讨伐时宝物进度再 ×1.5。');
        if(target?.trackedFirst)detail.push('迷宫的常客使追踪首件进度再乘 1.5，获得首件后停止加成。');
        if(i===21)detail.push('先按已购阶位削弱职业者产量，再应用魔石倍率。');
        if(!x.heartRun&&A.has(s,4))detail.push('图鉴学者使职业者宝物进度提升 '+(2*Math.min(25,v.n))+'%。');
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
      const noble=card(challenges,'高贵的心灵','大罗兼修锁定职业者后也可开启。与圆环之理、其他内层挑战、文明重演和科幻契约互斥。挑战期间不能退出大罗、无限转生或重置无限强化。请先结算或放弃心灵挑战，再进行这些操作。从 1 级开始，职业者仅挑战等级与挑战效果生效，职业、技能、宝物、种族和特殊能力暂时无效。主线、大数和其他体系照常运行。「神化」解锁后可反复进入，无需重新登神。最后一次确认退出的等级决定经验、成长、神力和全局收益加成。全局收益在 0、1000、5000、10000 级分别为 ×1、×2、×3、×4，区间内逐级增长，最高 ×4。经验倍率每提高十倍，成长加成增加 10 个百分点，最高 30%。');
      noble.row.dataset.challengeKey='advNobleHeart';
      const heartRule=noble.info.textContent;
      text(noble.info,'从 1 级开始，职业者仅挑战等级与挑战效果生效。全局收益逐级提升，1000 级 ×2，5000 级 ×3，10000 级 ×4 封顶。确认退出按本次等级覆盖奖励，放弃则保留上次成绩。');
      const heartSummary=noble.info.textContent;
      reading.challenge(noble.name,()=>({target:noble.info.textContent,rule:heartRule,status:noble.hint.textContent,
        reward:'全局收益最高 ×4，覆盖在线双倍收益对应的产出与进度。离线也生效，在线双倍期间合计最高 ×8。经验 ×(1 + 退出等级 ÷ 100)，神力获取乘以经验倍率的平方根。经验倍率每提高十倍，成长加成增加 10 个百分点，最高 30%。'}));
      const enter=btn(noble.tools,'开始挑战',()=>act('heart')),finish=btn(noble.tools,'确认退出',()=>confirmAct('按当前等级覆盖上次经验、成长、神力和全局收益加成，确认结算？','exitHeart'));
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
          const repeat=!playing&&open&&A.readerRepeat(s)===id;
          text(b,playing?W.Meta.Challenges.exitLabel(s,id):repeat?'重复挑战':open?'开始挑战':'解锁 · '+fee+' 级');
          text(a.hint,playing?'进行中 · Lv.'+levelText(x.level):repeat?'已通关 · 再次通关可获得「终卷读者」':x?.wins.includes(i)?'已通关':'Lv.'+lv+' 开放');
        };
      });
      return function renderChallenges(){
        const s=R.getState(),x=A.get(s);
        quests.forEach(f=>f(s,x));
        noble.row.hidden=!A.active(s)||!A.has(s,20);
        if(noble.row.hidden)return;
        enter.hidden=!!x.heartRun;finish.hidden=cancel.hidden=!x.heartRun;
        const blocked=A.heartBlock(s);
        const inDaluo=s.meta.infinity.daluoPath==='adventurer';
        const warning=x.heartRun?(inDaluo?'退出大罗、无限转生或重置无限强化前，请先结算或放弃。进行中的心灵挑战存档需要新版客户端。':'无限转生或重置无限强化前，请先结算或放弃。'):'';
        text(noble.info,heartSummary+warning);
        enter.disabled=!!blocked||locked();
        text(enter,x.heart?'再次挑战':'开始挑战');
        text(noble.hint,(x.heartRun?heartLabel(x)+' · ':blocked?blocked+' · ':'')+'已结算 Lv.'+x.heart+' · '+globalReward(x.heart)+' · 经验 ×'+fmt(1+x.heart/100)+' · 成长 +'+fmt(100*A.heartGrowth(x.heart))+'% · 神力 ×'+fmt(A.heartMana(x.heart)));
      };
    }
    function renderChallenges(){
      if(!challengeView){
        if(!A.active(R.getState()))return;
        challengeView=mountChallenges();
      }
      challengeView();
    }
    function setAutomation(key,value){
      const x=A.get(R.getState());
      if(!x||!['autoLearn','autoSpecial'].includes(key))return false;
      return x[key]===value||act('toggle',key);
    }
    function showGoal(tab){
      const previous=page;
      page=tab;render();
      return ()=>{page=previous;if(cultivationView)render();};
    }
    return {render,showGoal,renderActions,renderChallenges,renderTreasures,renderSummary,renderStatistics,summaryReading,release,setAutomation};
  }
  W.UI.Adventurer=Object.freeze({create});
}(window.WIS));
