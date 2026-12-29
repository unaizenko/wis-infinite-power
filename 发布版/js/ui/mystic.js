(function defineMysticUI(W){
  'use strict';
  const M=W.Cultivation.Mystic,C=W.Cultivation.MysticConfig,D=W.Cultivation.ScienceEconomy;
  const L=W.UI.MysticGuide,{BigNum:B,Runtime:R,Amount:A}=W.Core;
  const $=id=>document.getElementById(id),sign=id=>C.signs[id]||'空置',title=M.name;
  const tabs=['原理','书库','祭坛','秘术','世界书','自动化','图鉴'];
  const startingPlan=['沿用已学奖励','优先回火','优先熔铸','按主仪式消耗选择'];
  const ranks=['','Ⅰ','Ⅱ','Ⅲ','Ⅳ','Ⅴ','Ⅵ','Ⅶ','Ⅷ','Ⅸ','Ⅹ'];
  const rank=v=>ranks[v]||v+' 阶';
  const rankName=v=>ranks[v]?ranks[v]+'阶':rank(v);
  const number=n=>String(n).padStart(2,'0');
  const timer=ms=>{const s=Math.floor(ms/1000);return number(Math.floor(s/3600))+':'+number(Math.floor(s/60)%60)+':'+number(s%60);};
  const pct=v=>(v*100).toFixed(2).replace(/\.?0+$/,'')+'%';
  const all=C.signs.map((_,i)=>i),without=(a,i)=>a.filter(n=>n!==i);
  const toggle=(a,i)=>a.includes(i)?without(a,i):[...a,i];
  const tagText=(n,t)=>sign(n)+rank(t);
  const bookTags=C.books.map(b=>b.tags.map(([n,t])=>tagText(n,t)).join('、'));
  const readings=all.map(()=>[]),fromBook=C.books.map(()=>[]);
  for(const row of C.recipes){
    readings[row.via].push(row);
    fromBook[row.from].push(row);
  }
  const readTitle=from=>'解读'+(from==='未发现'?'未发现的书':from);
  // Show one sufficient source. A book lends its rank, never its points.
  function studyNeed(o,row){
    const n=row.via,level=row.level,need='需要'+tagText(n,level);
    if(o.r[n]>=level)return need+(o.r[n]===level?'（自身已掌握）':'（自身'+tagText(n,o.r[n])+'）');
    const a={};
    M.studyLevel(o,row,a);
    if(a.limited&&!o.books.owns.has(row.from))return need+'（仅限自身或本书藏义）';
    if(a.book>=level)return need+'（'+title(a.id)+'提供'+(a.book===level?'':tagText(n,a.book))+'）';
    if(a.book+a.boost>a.self){
      const origin=title(a.id)+(a.boost?'提供':'仅提供')+tagText(n,a.book);
      return need+'（'+origin+(a.boost?'，启扉提高至'+tagText(n,a.book+1):'')+'）';
    }
    if(a.self)return need+'（自身仅'+tagText(n,a.self)+'）';
    if(a.relic)return need+'（宝物「'+C.treasures[n].name+'」'+(level>1?'仅提供'+tagText(n,1):'提供')+'）';
    return need+(a.limited?'（无字之书 · 自身和本书均不满足）':'（尚未掌握，也没有对应藏义）');
  }
  function studyName(o,row,from){
    return readTitle(from)+' · '+studyNeed(o,row);
  }
  function studyGain(o,id){
    const hot=M.won(o.s,2);
    return sign(id)+'的基础产量 '+(hot?'1.5':'1')+' → '+(hot&&o.x.best[id]<4?'2.4':'2');
  }
  // Point to a use of the new book without disclosing an unseen result.
  function nextUse(o,id){
    const {s,x,books,own,r,R}=o;
    for(const [n,t] of C.books[id].tags){
      if(t>=2&&!r[n]&&!M.quest(s,0)){
        const need=M.priceR(x,own.length);
        return R<need?'任一原理达到'+rankName(need)+'后，可入秘'+sign(n)+'。':
          '已满足'+sign(n)+'的藏义要求，可在「原理」中入秘。';
      }
    }
    for(const [n,t] of C.books[id].tags){
      if(r[n]>=t)continue;
      const row=readings[n].find(z=>z.level<=t&&r[n]<z.level&&books.owns.has(z.from)&&!books.owns.has(z.to)&&
        (!M.quest(s,1)||z.from===id)&&!(M.quest(s,2)&&z.to===8)&&!(M.quest(s,5)&&z.to>=108));
      if(row)return (R<row.q?'最高阶达到'+rankName(row.q)+'后，':'')+tagText(n,t)+'可用于解读'+title(row.from)+'。';
    }
    return '';
  }
  // Rituals use the actual packing returned by the quote. Multiple books
  // and a relic may add to the assistant's own rank, unlike research.
  function packedRank(o,n,need,pack){
    const terms=[];
    if(o.r[n])terms.push(['自身',o.r[n]]);
    for(const id of pack.ids){
      const v=M.tag(id,n);
      if(v)terms.push([title(id),v]);
    }
    if(pack.relic===n)terms.push(['「'+C.treasures[n].name+'」',1]);
    const required='需要'+tagText(n,need);
    if(terms.length===1){
      const [name,t]=terms[0];
      return required+'（'+(name==='自身'?'自身'+tagText(n,t):name+'提供'+(t>need?tagText(n,t):''))+'）';
    }
    return required+'（'+terms.map(([source,t])=>source+tagText(n,t)).join(' + ')+'）';
  }
  function create(ctx){
    const api=ctx.session?ctx.session.facade('mystic',M):M;
    const text=ctx.setTextIfChanged;
    // Live rates refresh frequently. Leave reflected HTML attributes and
    // assistive state alone until the corresponding value actually changes.
    const prop=(el,k,v)=>{if(el[k]!==v)el[k]=v;};
    const attr=(el,k,v)=>{const value=String(v);if(el.getAttribute(k)!==value)el.setAttribute(k,value);};
    const fmt=(n,d=3)=>ctx.format(D.projectBalance(n),d);
    const money=n=>fmt(M.project(n)),book=(x,n)=>x.h.books.includes(n)||x.birth===1&&x.focus===n?title(n):'未发现';
    const held=(o,id)=>o.books.owns.has(id);
    let busy=false,page=0,tabBook=0,tabSchool=-1,filter='all',sourceBook=-1,legend='',marked=-1,spread=-1;
    let split=false,fallback=true,foldChange=-1,cite=true,batch=false,askSheet=-1,sheetIds=[];
    let origin=0,deep=false,early=false,fallbackFirst=true,lastBirth=-2,visitor=0;
    let admission=-1,additions=null;
    const locked=()=>busy||ctx.getCatchUpStatus().locked;
    const root=$('mystic-progress'),daily=$('mystic-actions'),back=$('reading-return');
    function repaint(){ctx.markPagesDirty(['actions','cultivation','challenges','treasures','achievements']);R.call('renderImmediately');}
    async function act(kind,id=0,v={}){
      if(locked())return false;
      busy=true;
      try{
        const result=await ctx.performSavedAction(()=>api.perform(R.getState(),kind,id,v),()=>{});
        if(result===false){
          const complete=kind==='rise'&&v.fuse&&M.get(R.getState())?.ritual===C.rituals.length;
          ctx.showNotice?.(complete?'已完成全部主仪式，未升阶。请选择回火。':'这次操作未完成，请重新查看所需条件和费用。');
        }else if(result===true&&kind==='study'){
          const row=C.recipes[id],x=M.get(R.getState());
          if(row&&x?.paths.includes(id))ctx.showNotice?.('获得'+title(row.to)+' · '+bookTags[row.to]+'藏义',2200);
        }
        return result;
      }finally{busy=false;repaint();}
    }
    const confirm=(message,kind,id,v)=>{if(window.confirm(message))return act(kind,id,v);};
    const auto=patch=>act('auto',0,{patch});
    const settings=(key,value)=>auto({[key]:value});
    const rankTasks=['lead','enter','tribute','bind','split','proclaim','wait'];
    const worldTasks=['repeat','world','front','veil','autoMark','write'];
    // Before the overview unlocks, each newly earned switch lives beside its action.
    const localTasks=o=>M.canDelegate(o.s,o.x)&&!M.canManage(o.s,o.x);
    function setTask(key,on){
      const s=R.getState();
      if(!M.enabled(s))return false;
      const patch=M.taskPatch(M.context(s),key,on);
      return patch?auto(patch):false;
    }
    function taskButtons(p,o,keys,caption=''){
      if(!M.canDelegate(o.s,o.x))return;
      const a=o.x.auto,available=keys.filter(k=>M.canTask(o,k));
      if(!available.length)return;
      const panel=caption?box(p,'tasks-'+keys[0],'mys-block'):p;
      if(caption)head(panel,'title',caption);
      const list=box(panel,'jobs-'+keys[0],'mys-switches mys-jobs');
      for(const key of available){
        const on=M.taskOn(o.x,key),name=M.taskNames[key];
        const b=toggleButton(list,'auto-'+key,name+' · '+(on?a.enabled?'开':'暂停':'关'),on,()=>setTask(key,!on));
        attr(b,'role','switch');attr(b,'aria-label',name);attr(b,'aria-checked',!!on);
        prop(b,'title',M.taskHelp[key]);
      }
      if(!caption&&!a.enabled&&M.hasTasks(o)){
        btn(list,'resume','继续自动化',()=>setTask('enabled',true));
      }
    }
    function rankHint(p,o){
      if(!M.canTask(o,'lead'))return;
      const a=o.x.auto;
      if(!a.rankAll&&M.taskOn(o.x,'lead')&&M.canConfigure(o,'lead')&&M.canConfigure(o,'follow')&&a.lead!==a.follow){
        const choices=controls(p,'rankRange');
        el(choices,'span','notice','',a.lead?'仅本命自动升阶':'仅自动追赶');
        btn(choices,'allRanks','全部原理自动升阶',()=>setTask('lead',true));
        return;
      }
      if(!M.canConfigure(o,'lead'))note(p,'rankHelp','落后的原理可自动追赶。完成「结绳」后，本命也可自动升阶。');
      else if(!M.canConfigure(o,'follow'))note(p,'rankHelp','自动升阶暂时只对本命生效。手动提升一次落后的原理后，其余原理也可自动追赶。');
    }
    function studyHint(p,o){
      const {x}=o,a=x.auto;
      if(!M.canTask(o,'read'))return;
      if(a.read&&!a.studyAll){
        const line=controls(p,'listed');
        el(line,'span','label','','仅研习书单 · 剩余 '+x.queue.length+' 条');
        btn(line,'readAll','改为自动选书',()=>setTask('read',true));
      }else if(!a.read&&M.taskOn(x,'read')){
        const onlyLight=o.i===1&&a.light&&!a.known&&!a.chapters&&!a.dependencies&&!a.collate;
        btn(controls(p,'listed'),'readAll',(onlyLight?'仅研习照亮的书':'沿用旧研习设置')+' · 改为自动选书',()=>setTask('read',true));
      }else note(p,'studyHint','自动研习优先书单和追踪目标，再从低阶开始选书。');
      if(x.queue.length&&!M.taskOn(x,'read')){
        btn(controls(p,'queue-state'),'runSheet','仅研习书单',()=>auto({read:true,studyAll:false,
          ...(!a.enabled&&!M.hasTasks(o)?{enabled:true}:{})}));
      }
    }
    const payment=o=>({payer:-1,split:o.i===4&&split&&o.x.mirror>=0,fallback});
    function price(q){
      if(!q)return '';
      if(q.free)return '本轮已开启，再次启用免费';
      const t=q.terms?.map(([j,v])=>money(v)+' 点'+sign(j))||[];
      if(q.special&&q.special[1]!=='0')t.push('专用余额 '+money(q.special[1]));
      return t.length===8?'八种原理各付 '+money(q.terms.find(([j])=>j!==q.extra)[1])+(q.extra!=null&&typeof q.extra==='number'?'，'+sign(q.extra)+' 合计 '+money(q.terms[q.extra][1]):''):t.join(' ＋ ');
    }
    function label(p,o){
      const {kind,id}=p;
      switch(kind){
        case 'study':{
          const row=C.recipes[id];
          return studyName(o,row,book(o.x,row.from));
        }
        case 'ritual':return C.rituals[id]?.name;
        case 'enter':return '入秘 · '+sign(id);
        case 'fold':return '合卷 · '+C.folds[id]?.name;
        case 'rise':return sign(id)+'升阶';
        case 'world':return C.world[id]?.name;
        case 'reread':return '回读 · '+C.world[id]?.again;
        case 'write':return '续写 · '+sign(id);
        case 'rite':return '上坛 · '+C.rites[id]?.name;
        case 'art':return C.arts[id]?.name;
        default:return ({create:'创世',multi:'进入多元',high:'开立高阶',box:'入盒',front:'更换首页',veil:'更换帷幕',
          goal:'照亮新书',edict:'颁布敕令',mark:'题记',bind:'镜像',collate:'校勘',subs:'换读',weak:'借用',tribute:'供养'})[kind]||'';
      }
    }
    // Reuse mounted controls. A live balance update must not rebuild a form
    // under the pointer, close a disclosure or discard a partially typed order.
    const slots=new WeakMap(),ownedKeys=new WeakMap();
    let pending;
    function draw(parent,work){
      if(!parent)return;
      const older=pending;pending=new Map();
      try{
        pending.set(parent,0);work();
        for(const [p,n] of pending){
          while(p.children.length>n)p.lastElementChild.remove();
          if(p[cleanup])p[cleanup]();
        }
      }finally{pending=older;}
    }
    const cleanup=Symbol('mysticDeferred');
    function el(p,tag,key,css='',value){
      let index=pending.get(p)||0;
      let nodes=slots.get(p);if(!nodes){nodes=new Map();slots.set(p,nodes);}
      const k=tag+':'+key;
      let a=nodes.get(k);
      if(!a){
        a=document.createElement(tag);nodes.set(k,a);
        if(tag==='button')a.type='button';
      }
      // Reading owns the temporary return link and highlight during navigation.
      if(a.className!==css){
        if(a.classList.contains("reading-highlight"))css+=" reading-highlight";
        if(a.className!==css)a.className=css;
      }
      let at=p.children[index];
      if(at===back)at=p.children[++index];
      if(at!==a)p.insertBefore(a,at||null);
      pending.set(p,index+1);
      if(value!==undefined)text(a,String(value));
      else if(!['input','progress'].includes(tag))pending.set(a,0);
      if(nodes.size>150)p[cleanup]=()=>{for(const [id,e] of nodes)if(e.parentNode!==p)nodes.delete(id);delete p[cleanup];};
      return a;
    }
    const box=(p,k,css='mys-row')=>el(p,'div',k,css);
    const note=(p,k,v,css='mys-note')=>el(p,'p',k,css,v);
    const head=(p,k,v,css='mys-title')=>el(p,'h3',k,css,v);
    const controls=(p,k='tools')=>box(p,k,'mys-tools');
    function bookHeading(body,name,side){
      const header=side?box(body,'head','mys-study-heading'):body;
      const h=el(header,'h2','name','',name);
      if(side){
        const d=el(header,'details','side','mys-side');
        el(d,'summary','name','','旁证书');
        note(d,'about','解读初本获得的进阶藏书，含Ⅱ阶藏义。首次获得旁证书后，所有旁证书的研究消耗降低 20%。');
      }
      return h;
    }
    const row=(p,key,name,info,hint='',side=false)=>{
      const q=el(p,'article',key,'item-row mys-card'),body=box(q,'body','item-content');
      const h=bookHeading(body,name,side);
      if(info)note(body,'info',info,'mys-copy');
      if(hint)el(body,'small','hint','mys-note',hint);
      return {q,body,h,tools:controls(q)};
    };
    function btn(p,key,title,action,disabled=false,highlight=false){
      const b=el(p,'button',key,highlight?'primary-button':'secondary-button',title);
      prop(b,'disabled',!!(disabled||locked()));
      b.onclick=action;
      attr(b,'data-mystic',key);
      return b;
    }
    function toggleButton(p,key,caption,value,action,disabled=false){
      const b=btn(p,key,caption,action,disabled);
      attr(b,'aria-pressed',!!value);
      return b;
    }
    function select(p,key,name,items,value,change,disabled=false){
      const l=el(p,'label',key,'mys-control');
      el(l,'span','title','',name);
      const input=el(l,'select','sel');
      for(const [id,v] of items){
        const option=el(input,'option',id,'',v);
        attr(option,'value',id);
      }
      prop(input,'disabled',!!(disabled||locked()));
      const sync=()=>{if(document.activeElement!==input&&input.value!==String(value))input.value=String(value);};
      sync();input[cleanup]=sync;
      input.onchange=()=>change(Number(input.value));
      return input;
    }
    const options=ids=>ids.map(n=>[n,sign(n)]);
    function field(p,key,name,value,change,numberOnly=true){
      const l=el(p,'label',key,'mys-control');
      el(l,'span','title','',name);
      const input=el(l,'input','input');
      prop(input,'type',numberOnly?'number':'search');
      if(numberOnly){prop(input,'min','0');prop(input,'step','1');}
      if(document.activeElement!==input&&input.value!==String(value))input.value=value;
      input.onchange=()=>change(numberOnly?Math.floor(Number(input.value)):input.value.trim());
      return input;
    }
    function details(p,key,name){
      const d=el(p,'details',key,'mys-details');
      el(d,'summary','title','',name);return d;
    }
    function meter(p,key,value,label){
      const a=el(p,'progress',key,'mys-meter');
      attr(a,'max',1);attr(a,'value',Math.max(0,Math.min(1,value||0)));
      attr(a,'aria-label',label);return a;
    }
    function changePage(n){
      if(n!==1)sourceBook=-1;
      page=n;render();
    }
    function openLibrary(tab,{school=-1,from=-1}={}){
      tabBook=tab;tabSchool=school;sourceBook=from;spread=-1;
      changePage(1);
    }
    const showStudies=()=>openLibrary(0);
    const local=callback=>()=>{callback();render();};
    function mirrorPayment(p,o){
      if(o.own.length===1||o.i!==4)return;
      const tools=controls(p,'pay');
      toggleButton(tools,'dual','和镜像共同支付',split,local(()=>{split=!split;}),o.x.mirror<0);
      if(split)toggleButton(tools,'fallback','余额不足时改由一种原理支付',fallback,local(()=>{fallback=!fallback;}));
    }
    function firstBookTip(id){
      return title(id)+'含'+bookTags[id]+'藏义。未入秘也可借用藏义，研究消耗'+sign(id)+'点数。';
    }
    function chooseOrders(p,o,ids,selected,change){
      for(const [index,id] of ids.entries()){
        const r=C.recipes[id],has=held(o,r.to),queued=o.x.queue.includes(id);
        const prior=r.from<8?-1:ids.findIndex(k=>C.recipes[k].to===r.from);
        const source=r.from<8?title(r.from):book(o.x,r.from);
        const text=(index+1)+'. '+studyName(o,r,source==='未发现'&&prior>=0?'第 '+(prior+1)+' 条所得的书':source);
        const known=o.x.h.books.includes(r.to)?' → '+title(r.to):'';
        const line=controls(p,'question'+id);
        toggleButton(line,'pickOrder'+id,text+known,!has&&!queued&&selected.includes(id),
          local(()=>change(toggle(selected,id))),has||queued);
        const missing=prior>=0&&!held(o,r.from)&&!o.x.queue.includes(ids[prior])&&!selected.includes(ids[prior]);
        const requirement=missing?'需先完成第 '+(prior+1)+' 条 · ':'';
        el(line,'small','price','mys-note',has?'已掌握':queued?'已在书单中':
          requirement+(r.q>1?'最高阶需达'+rankName(r.q)+' · ':'')+'最多花费 '+money(M.maxCost(id)));
      }
    }
    function talentNotes(p,id,late,phase,opening){
      const [condition,...effects]=L.talent(id,late);
      let rule=condition;
      if(opening&&id===0){
        rule='开局先研究一本书，再将炉升至Ⅱ阶，即可选择回火或熔铸。直接升阶无法获得奖励。';
        const base=M.standard(2,opening.proof);
        effects[0]=['回火','升至Ⅱ阶后获得 '+money(D.mul(base,.22))+' 点炉（升至Ⅲ阶的基础消耗 '+money(base)+' × 22%）。'];
      }
      if(opening&&id===1){
        effects[0]=['速读','每 12 本书使所有原理产量 +2%，最多 +18%。'];
        effects[1]=['精读','每 12 本书使所有原理产量 +2.4%，最多 +21.6%。'];
      }
      if(opening&&id===2){
        rule='供养杯的原理落后最高阶超过 2 阶时暂停供养，追上后自动恢复。';
        effects.push(['杯的产量','1 种供养 +8.5%，2 种 +17%，3 种 +25.5%。']);
      }
      if(id===5)rule='每个周期持续 '+phase.period/1000+' 秒，最后 '+phase.period/3000+' 秒为盛时。提前首次盛时不改变周期。';
      if(opening&&id===7)rule='每次最高阶提高后可重选敕令。最高阶为Ⅴ阶时，除冠外还需两种原理达到Ⅲ阶，敕令才会生效。';
      note(p,'effect',rule,'mys-copy');
      if(!effects.length)return;
      const list=box(p,'effects','mys-effects');
      effects.forEach(([name,value],i)=>{
        const entry=box(list,i,'mys-effect');
        el(entry,'b','name','',name);
        el(entry,'span','value','',value);
      });
    }
    function picker(p,o){
      const {x,s}=o;
      const forced=M.quest(s,2),late=x.h.ritual===13&&x.h.world>0&&o.y.n>=1e4;
      const phase=M.phase(x,o.y.n,late);
      if(forced)origin=0;
      const block=box(p,'opening','mys-intro');
      head(block,'heading',forced?'未燃之火 · 仅限《火》':'选择初本');
      note(block,'instructions',forced?'本次挑战禁读《灰烬》，可先选择《火》中需要灯Ⅰ或杯Ⅰ的读法。':
        '选择初本后，获得对应的本命原理和天赋。'+(M.quest(s,0)?'本次挑战仅限一种原理。':'本轮还可逐步掌握其余七种原理。'),'mys-copy');
      if(!x.h.ritual)note(block,'points','已掌握的原理会自动积累点数，可用于研究新书、升阶和举行仪式。');
      const grid=box(p,'origins','mys-origins');
      for(const id of all){
        if(forced&&id!==0)continue;
        const b=el(grid,'button',id,'mys-origin');
        attr(b,'data-mystic-origin',id);attr(b,'aria-pressed',origin===id);
        el(b,'span','seal','mys-seal',sign(id));
        const body=el(b,'span','body','mys-origin-body');
        el(body,'b','title','',title(id)+' · '+C.verbs[id]);
        el(body,'span','description','',L.originText(id,late,phase.period));
        b.onclick=local(()=>{origin=id;});
      }
      const read=box(p,'read','mys-intro');
      head(read,'title',title(origin)+' · '+L.talentNames[origin]);
      talentNotes(read,origin,late,phase,o);
      const tools=controls(read);
      if(origin===1)select(tools,'lamp','本轮读法',[[0,'速读'],[1,'精读']],+deep,n=>{deep=!!n;});
      if(origin===5){
        const start=phase.period/1500;
        select(tools,'wheel','首次盛时',[[0,'第 '+start+' 秒开始'],[1,'提前到第 '+start/2+' 秒']],+early,n=>{early=!!n;});
      }
      if(origin===6)toggleButton(tools,'gate',fallbackFirst?'提前入秘已开启 · Ⅱ阶可学第二种原理':'提前入秘已关闭 · Ⅲ阶可学第二种原理',fallbackFirst,local(()=>{fallbackFirst=!fallbackFirst;}));
      // Only copy the selected talent. A saved plan must never start a run or a queue.
      const saved=(origin===1||origin===5||origin===6)&&M.savedSubs(x,origin);
      if(saved&&saved.birth===origin){
        const label=saved.id<2?'主线方案 '+(saved.id+1):sign(origin)+'完整方案';
        const choice=origin===1?(saved.deep?'精读':'速读'):origin===5?(saved.early?'提前首次盛时':'正常盛时'):(saved.gate?'提前入秘':'关闭提前入秘');
        if(origin===1?deep!==saved.deep:origin===5?early!==saved.early:fallbackFirst!==saved.gate){
          btn(tools,'useOpening','沿用'+label+' · '+choice,local(()=>{
            if(origin===1)deep=saved.deep;
            if(origin===5)early=saved.early;
            if(origin===6)fallbackFirst=saved.gate;
          }));
        }
      }
      btn(controls(read,'start'),'manual','开始研读',()=>act('birth',origin,{deep,early,gate:fallbackFirst}),false,true);
    }
    function opener(p,o){
      const {x,i,j,R,books,F,own}=o,next=C.rituals[j];
      const g=box(p,'banner','mys-banner');
      const line=box(g,'main','mys-banner-body');
      el(line,'div','badge','mys-seal',sign(i));
      const main=box(line,'text','mys-stack');
      head(main,'title',title(i)+'　'+sign(i)+rank(x.r[i])+' · 本命');
      const progress=box(main,'summary','mys-counts mys-note');
      const counts=['藏书 '+books.k+' / 116',own.length+' 种原理','主仪式 '+j+' / 13'];
      if(F)counts.push('合卷 '+F+'/8');
      counts.forEach((v,k)=>el(progress,'span',k,'',v));
      const right=box(g,'right','mys-stack');
      const v=M.sources(o.s);
      note(right,'power','战力 +'+fmt(v.power)+'/秒','mys-rate');
      note(right,'j','J +'+fmt(v.joules)+'/秒 · 未计入全局效果');
      if(next&&page!==2){
        const block=box(p,'goal','mys-goal');
        const need=['最高阶 '+R+'/'+next.q,'原理 '+own.length+'/'+next.n+' 种','藏书 '+books.k+'/'+next.k+' 本'];
        if(next.f)need.push('合卷 '+F+'/'+next.f);
        if(!M.powerAt(o.s,next.power))need.push('需 '+fmt(next.power)+' 战力');
        const info=box(block,'text','mys-stack');
        head(info,'next','下一场主仪式 · '+next.name);
        note(info,'need',need.join('　'));
        const q=ritualPreview(o,payment(o));
        const routes=controls(block,'routes');
        if(!j&&books.k<next.k){
          note(info,'nextStep','初本计入藏书，还需研究 '+(next.k-books.k)+' 本新书。同一本书有多种读法。');
          if(page!==1)btn(routes,'readFirst','前往书库',showStudies,false,true);
        }else if(!j&&R<next.q){
          note(info,'nextStep','将'+sign(i)+'升至Ⅱ阶后，前往祭坛点烛。');
          if(page!==0)btn(routes,'firstRank','前往升阶',()=>changePage(0),false,true);
        }
        btn(routes,'route',q.pick&&!q.error?'前往祭坛选择加持':'前往祭坛',()=>changePage(2),false,!q.error);
      }
      if(x.proof?.limit&&!x.proof.expired){
        const r=C.rituals[x.proof.limit-1];
        note(p,'proof','世界旁证 · '+(M.proofActive(o.s)?'研究、入秘、仪式、合卷和升阶消耗降至 '+pct(o.proof):'暂未生效')+
          '。完成「'+r.name+'」或最高阶超过'+rankName(r.q)+'后失效。');
      }
      const nav=el(p,'nav','tabs','mys-tabs');
      attr(nav,'aria-label','神秘学分栏');
      for(let k=0;k<tabs.length;k++){
        if(k===3&&!x.library||k===4&&j<13&&!x.h.world||k===5&&!M.canManage(o.s,x))continue;
        const tab=toggleButton(nav,'page-'+k,tabs[k],page===k,()=>changePage(k));
        attr(tab,'data-mystic-page',k);
      }
    }
    function talents(p,o){
      const {x,i,r,R,near,y,phase,live,ordained}=o;
      const other=without(o.own,i),section=box(p,'talent','mys-block');
      head(section,'name',sign(i)+' · '+L.talentNames[i]);
      const pick=controls(section);
      if(i===0){
        const state=!x.paid&&R===1?'先在书库研究一本书，再将炉升至Ⅱ阶，可选回火或熔铸。直接升阶没有奖励。':
          !x.paid?'本阶尚未消耗原理点数。研究、入秘、仪式和合卷均计入。':
          r[i]<R?'炉需先升至 '+rank(R)+'，再升阶可选奖励。':
          x.fuse||o.j===13?'本次升阶可回火。':'本次升阶可选回火或熔铸。';
        note(section,'summary',state+(o.j===13?'本轮主仪式已全部完成。':x.fuse?'下次主仪式消耗已减半。':''));
      }
      if(i===1){
        const count=o.books.k-o.own.length;
        note(section,'lamp',(x.deep?'精读 · 研究消耗降低 15%':'速读 · 研究消耗降低 40%')+
          ' · 已读 '+count+' 本（不含初本）'+(o.reads?' · 所有原理产量 +'+pct(o.reads*(x.deep?.024:.02)):''));
        note(section,'tier',o.reads===9?'增产已达上限。':'再读 '+(12-count%12)+' 本，所有原理产量再提高 '+pct(x.deep?.024:.02)+'。');
      }
      if(i===2){
        note(section,'cup',other.length?'每增加一种供养，杯的产量 +8.5%。供养杯的原理产量降低 35%，且需达到 '+rank(Math.max(1,R-2))+'。':'学会第二种原理后，可指定其供养杯。');
        if(x.tribute.length)note(section,'active','生效 '+o.supply.length+' 种，杯产量 +'+pct(.085*o.supply.length)+'。');
        other.forEach(n=>toggleButton(pick,'supply'+n,sign(n)+(near.includes(n)?'':' · 阶数不足'),x.tribute.includes(n),
          ()=>act('tribute',0,{ids:toggle(x.tribute,n)}),x.tribute.length>=3&&!x.tribute.includes(n)));
      }
      if(i===3){
        const required=Math.max(3,x.lastBurial+2),same=other.filter(n=>r[n]===R);
        if(x.burials)note(section,'burials','本轮送葬 '+x.burials+' 次 · 战力产量 +'+pct(.03*Math.min(20,x.burials)));
        note(section,'tomb',R<required?'墓与另一种原理同为最高阶且达到 '+rank(required)+' 后可送葬。':
          r[i]<R?'墓升到当前最高阶 '+rank(R)+' 后可送葬。':!same.length?'另需一种原理升到 '+rank(R)+'。':
          '可送葬'+same.map(sign).join('、')+'。被送葬的原理退回Ⅰ阶，点数清零。');
      }
      if(i===4){
        if(other.length)select(pick,'mirror','镜像',[[-1,'不绑定'],...options(other)],x.mirror,n=>act('bind',n));
        note(section,'mirror',x.mirror<0?(other.length?'可指定一种原理为镜像。':'学会第二种原理后，可将其设为镜像。'):
          r[i]!==R?'镜需达到当前最高阶 '+rank(R)+'。':r[x.mirror]===R?'镜产量 +17%。共同支付时，镜和'+sign(x.mirror)+'各付 40%。':
          r[x.mirror]===R-1?'可共同支付。'+sign(x.mirror)+'再升一阶，镜产量 +17%。':sign(x.mirror)+'升至 '+rank(R-1)+' 后可共同支付。');
      }
      if(i===5){
        const {crest}=phase;
        note(section,'wheel',(crest?'盛时 · 原理产量 ×1.6，研究、仪式和合卷消耗降低 28%':'平时 · 原理产量 ×'+(o.late?.972:.92))+
          '　'+fmt(crest?(phase.period-phase.time)/1000:phase.wait,1)+' 秒后'+(crest?'结束盛时':'进入盛时'));
      }
      if(i===6){
        toggleButton(pick,'gate',x.gate?'提前入秘 · 已开启':'提前入秘 · 已关闭',x.gate,()=>act('gate',+!x.gate));
        const limit=C.entry.filter(q=>q<=R).length,amount=o.own.length;
        const effect=!x.gate?'按通常阶数入秘，无额外产量。':amount>limit?'所有原理产量 +48%，持续至'+rankName(C.entry[amount-1])+'。':
          amount===8?'已掌握全部原理，无提前入秘加成。':'第 '+(amount+1)+' 种原理的入秘要求由'+rankName(C.entry[amount])+'降至'+rankName(C.early[amount])+'，消耗也按'+rankName(C.early[amount])+'计算。';
        note(section,'gate','当前最高阶 '+rank(R)+'，通常可掌握 '+limit+' 种，已掌握 '+amount+' 种。'+effect);
      }
      if(i===7){
        const floor=rank(Math.max(1,R-2));
        note(section,'crown',near.length<2?'除冠外，还需 '+(2-near.length)+' 种原理达到 '+floor+'，敕令才会生效。':
          (['可选一道敕令。','征役生效。','昭告生效。'][ordained])+(x.proclaimed===R?'最高阶提高后可重选。':''));
        [1,2].forEach(n=>toggleButton(pick,'edict'+n,n===1?'征役 · 升阶消耗降低 28%':'昭告 · 战力产量 ×5',x.edict===n,()=>act('edict',n),near.length<2||x.proclaimed===R));
      }
      const rules=details(section,'rules','天赋效果与生效条件');
      rules.ontoggle=()=>{if(rules.open)render();};
      if(rules.open)talentNotes(rules,i,o.late,phase);
      if(y.n>0){
        const before=o.j<13,base=before&&o.main&&x.replay&&R<37?3:1;
        const gain=before?Math.max(base,y.M):1+.5*Math.log10(y.M);
        note(section,'boost','万象归一 '+fmt(y.layers)+' 层 · 原理产量 ×'+fmt(gain)+(before&&base>y.M?'（重修保底）':'')+
          (before?' · 研究、入秘、仪式和合卷消耗降低 '+pct(y.b):'')+' · 学派效果 +'+pct(y.g));
      }
    }
    function ranksPanel(p,o,brief=false){
      const {s,x,i,r,own,R}=o,rates=M.efficiencies(o);
      const ids=[x.pin,...own.filter(n=>n!==x.pin)];
      for(const n of ids){
        if(brief&&n!==x.pin)break;
        const q=M.rise(o,n),rate=M.product(M.U(r[n]),rates[n]),privateFund=x.world.private[n],sum=D.add(x.stock[n],privateFund);
        const available=privateFund==='0'?money(sum):money(x.stock[n])+' ＋ '+money(privateFund)+' 专用';
        const ready=q.afford,eta=ready?0:rate==='0'?Infinity:M.ratio(D.sub(q.price,sum),M.scaled(rate));
        const posted=W.UI.Reading.confirmed('mystic'+n);
        const lost=posted&&B.eq(posted.receipt.gross,0)&&B.gt(posted.receipt.theoretical,0);
        const item=row(p,'rank'+n,sign(n)+' '+rank(r[n])+(n===i?' · 本命':'')+(n===x.pin&&own.length>1?' · 置顶':''),
          '持有 '+available+' 点'+sign(n)+' · 升阶需 '+money(q.price)+' 点'+'　'+(posted?.text??'预计 +'+fmt(rate)+'/秒'),
          ready?'升阶会清空'+sign(n)+'的点数，超出部分不保留。':lost?'单次产出低于入账精度，点资源栏查看累计金额':rates[n]?M.ordinary(s)&&x.world.allocation[n]?'升阶时会一并用掉专用余额':'按当前产量，还需约 '+fmt(eta,1)+' 秒。':'已停产，请先让落后的原理升阶');
        prop(item.q,'id',(brief?'mystic-action-':'mystic-rank-')+n);
        meter(item.body,'meter',M.ratio(sum,q.price),sign(n)+'升阶进度');
        const change={expected:r[n]};
        if(n===0&&q.birthLead&&x.paid){
          // The next rank may exceed the last rank covered by 世界旁证.
          const nextProof=x.proof?.limit&&r[n]+1>C.rituals[x.proof.limit-1].q?1:o.proof;
          const refund=D.mul(M.standard(r[n]+1,nextProof),.22);
          btn(item.tools,'return','回火升阶 · 获得 '+money(refund)+' 点炉',()=>act('rise',n,change),!ready,true);
          if(!x.fuse&&o.j<C.rituals.length)btn(item.tools,'fuse','熔铸升阶 · 下场主仪式半价',()=>act('rise',n,{...change,fuse:true}),!ready);
          else if(o.j<13)note(item.body,'fused','下场主仪式已半价，这次仍可回火。');
        }else btn(item.tools,'raise'+n,'升至 '+rank(r[n]+1),()=>act('rise',n,change),!ready,ready);
        if(!brief&&x.pin!==n)btn(item.tools,'pin'+n,'置顶',()=>act('pin',n));
        if(!brief&&q.canBury)for(const v of own.filter(j=>j!==i&&r[j]===R)){
          const t=M.rise(o,i,v);
          btn(item.tools,'bury'+v,'送葬'+sign(v)+'并升阶 · 消耗 '+money(t.price)+' 点墓',()=>confirm(
            sign(v)+'将从 '+rank(R)+' 退回Ⅰ阶，清空 '+money(D.add(x.stock[v],x.world.private[v]))+' 点'+sign(v)+'。'+
            (x.queue.length?'书单还有 '+x.queue.length+' 条研究，原理不足时会暂停。':'')+'确认送葬并升阶？',
            'rise',i,{victim:v,confirm:true,expected:R}),!t.afford);
        }
      }
    }
    function unityPause(o,layers,what){
      if(!o.main)return '当前挑战中，'+what+'暂停';
      if(!o.x.boost)return '归一加成已关闭，'+what+'暂停';
      if(o.y.n<layers)return what+'需万象归一达到 '+fmt(layers)+' 层';
      return '';
    }
    function subPanel(p,o){
      const {x,i,beta,j,d,w,same,one,two}=o;
      if(o.R<3&&!x.h.ritual)return;
      const a=box(p,'subs','mys-block');
      head(a,'title','副读与学派');
      const kin=all.filter(n=>same[n]).map(sign).join('、');
      note(a,'learn','副读可获得其他学派的部分效果，本命天赋不变。'+title(i)+'含有'+kin+'的藏义，副读这两种原理时有同源加成。');
      note(a,'limit',j<3?'可提前选定。完成「立坛」、学会对应原理并读完该学派首册专篇后生效。':
        (x.firstSubs?'':'首次选择不消耗次数。')+'还能更换 '+Math.max(0,M.moves(o)-x.moves)+' 次，最高阶提高后恢复。');
      if(j<3||x.preview.some(Boolean)&&o.R<30){
        const help=details(a,'previewHelp','预习与同源加成');
        note(help,'preview','立坛前选定副读。立坛后，若已有该原理的Ⅱ阶藏义且尚未入秘，本命产量 +9%，第二副读按比例计算。轮到该原理入秘且点数足够时，或最高阶达到 30 阶时，预习结束。');
        note(help,'kin','与初本同源时，第一副读的生效比例提高 10 个百分点，最高 90%。第二副读的折算比例提高 15 个百分点。');
      }
      const picks=controls(a);
      x.subs.forEach((n,k)=>{
        if(k===1&&!beta&&n===-1)return;
        const choices=without(all,i).filter(t=>t!==x.subs[1-k]).map(t=>[t,sign(t)+(same[t]?' · 同源':'')+(o.r[t]?'':' · 待入秘')]);
        select(picks,'slot'+k,k?'第二副读':'第一副读',[[-1,'留空'],...choices],n,id=>{
          const ids=x.subs.slice();ids[k]=id;act('subs',0,{ids});
        },k===1&&!beta);
      });
      if(beta&&one>=0&&two>=0)btn(picks,'swapSlots','交换',()=>act('subs',0,{ids:[two,one]}));
      if(o.y.n>=1e6&&two>=0){
        toggleButton(picks,'weak','借用'+sign(two),x.weak,()=>act('weak',+!x.weak),!w[two]&&!x.weak);
        if(x.weak&&x.auto.weak)note(a,'weakAuto','停止借用时，同时关闭自动借用天赋。');
      }
      if(o.late){
        select(picks,'truth','原典真解',[[-1,'留空'],...all.filter(n=>M.everMastered(x,n)).map(n=>[n,sign(n)+' · '+C.truth[n][0]])],
          x.truth,n=>act('truth',n),j>=3);
        if(j<3)note(a,'truthHelp','立坛前可选曾读完大成卷的原理。立坛后，本命或生效中的副读可发挥真解效果。');
        if(x.truth>=0)note(a,'truth',C.truth[x.truth][1]+(o.truth>=0?' · 生效':j<3?' · 尚未立坛':' · 需选为本命或生效中的副读'));
      }else if(x.truth>=0){
        note(a,'truth',sign(x.truth)+' · '+C.truth[x.truth][0]+' · '+(unityPause(o,1e4,'原典真解')||'普通重修时生效'));
      }
      if(x.weak&&two>=0)note(a,'weak',C.weak[two]+' · '+(o.weak===two?'生效':unityPause(o,1e6,'借用天赋')||'第二副读生效后启用'));
      const ability=M.ability(o),q=M.rise(o,i),measures=['余温 '+fmt(x.heat)+' · 回炼减免 '+pct(q.fire),
        '峰值 '+x.light+' 格 · 增产 '+pct(ability.lamp*w[1]*o.amp),'供养 '+fmt(x.offer)+' · 增产 '+pct(ability.cup*w[2]*o.amp),
        '归葬 '+fmt(x.bones)+' · 升阶费用指数 '+fmt(q.p,5),'映照'+['灯','杯','合卷','仪式加持'][ability.order[0]]+' · 增产 '+pct(ability.mirror*w[4]*o.amp),
        '待复现 '+money(o.window.amount)+' · '+fmt((o.phase.window-o.window.ms)/1000)+' 秒后结算',
        '升阶减免 '+pct(q.gate)+' · 减费起点 '+fmt(24-12*o.rho(6)),'权柄 ×'+fmt(ability.authority.H)+' · 本命产量 ×'+fmt(ability.authority.bonus)];
      if(ability.extra)note(a,'pre','预习 · 本命产量 +'+pct(ability.extra));
      for(const n of all.filter(n=>n===i||x.subs.includes(n)||w[n])){
        const b=row(a,'power'+n,sign(n)+' · '+C.verbs[n]+'　专篇 '+d[n]+'/5'+(w[n]?' · 生效比例 '+pct(w[n]):''),
          w[n]?measures[n]:n===two&&!beta?unityPause(o,1e4,'第二副读'):!o.r[n]?'尚未掌握这种原理':
            !d[n]?'先研究首册专篇'+(x.h.books.includes(C.chains[n][0])?title(C.chains[n][0]):''):'需完成「立坛」',L.schools[n]);
        if(n===7&&ability.authority.seal)note(b.body,'seal','所罗门之印 · 权柄基础值 +'+fmt(ability.authority.seal,2));
        if(d[n]<5)btn(b.tools,'book'+n,'查看专篇',()=>openLibrary(1,{school:n}));
      }
    }
    // Only use the opening book's own paths. Undiscovered book titles
    // stay hidden until the player reads them.
    function entryHint(list,o,order){
      const {i,x}=o,ids=C.sheets[i],known=o.books.owns;
      for(const target of order){
        const id=ids.find(k=>{
          const r=C.recipes[k];
          return M.tag(r.to,target)>=2&&r.q===2&&M.tag(r.from,r.via)>=r.level;
        });
        if(id==null)continue;
        const next=C.recipes[id],ready=known.has(next.from);
        const before=ready?null:ids.find(k=>C.recipes[k].to===next.from&&C.recipes[k].from===i);
        if(!ready&&before==null)continue;
        const step=ready?next:C.recipes[before];
        const level=o.R<next.q?sign(i)+'升至'+rankName(next.q)+'后，':'';
        const first=studyName(o,step,title(step.from));
        const path=ready?level+first:first+'。'+level+'再解读新书，需要'+tagText(next.via,next.level);
        const end=book(x,next.to);
        note(list,'hint','学习'+sign(target)+'　'+path+'。可获得'+(end==='未发现'?sign(target)+'Ⅱ藏义':end+'（'+sign(target)+'Ⅱ）')+'。');
        if(!o.x.queue.includes(step.id)){
          btn(controls(list,'locate'),'entry-study','查看'+title(step.from)+'的读法',()=>openLibrary(0,{from:step.from}));
        }
        return true;
      }
      return false;
    }
    function principles(p,o){
      if(localTasks(o)){
        taskButtons(p,o,rankTasks);
        rankHint(p,o);
      }
      ranksPanel(p,o);
      const {x,own,s,books}=o;
      if(!M.quest(s,0)&&own.length<8){
        const q=M.priceR(x,own.length),list=box(p,'entry','mys-block');
        head(list,'h','入秘 · 学习第 '+(own.length+1)+' 种原理');
        const order=[...new Set([...x.priority,...all])].filter(j=>!x.r[j]);
        const allowed=o.main&&own.length<=2&&M.canList(s,x),qualified=order.filter(n=>books.tags[n]>=2);
        note(list,'req','任一原理达到'+rankName(q)+'，并取得含对应Ⅱ阶或更高藏义的书，即可消耗原理点数入秘。');
        note(list,'gain','入秘后获得对应初本。新原理独立积累点数，可用于研究、升阶和仪式。'+(own.length===1?'「结绳」需掌握两种原理。':''));
        if(o.main&&x.replay&&M.has(s,6))note(list,'admissionDiscount','八扉皆开 · 入秘消耗降低 25%。');
        if(qualified.length)mirrorPayment(list,o);
        if(allowed&&qualified.length){
          const n=qualified.includes(admission)?admission:qualified[0];
          if(n!==admission){admission=n;additions=null;}
          const ids=additions||[];
          const active=ids.filter(k=>!held(o,C.recipes[k].to)&&!x.queue.includes(k));
          const d=details(list,'ask','随读 · '+sign(n)+'入秘后加入书单（已选 '+active.length+' 条）');
          select(d,'admission','为哪种原理选书',options(qualified),n=>{admission=n;additions=null;render();});
          note(d,'scope','入秘后，所选研究加入书单。原有书单和自动化设置不变。');
          const tools=controls(d,'pick');
          btn(tools,'noOrders','只入秘，不加书',local(()=>{additions=[];}));
          btn(tools,'initialOnly','选初本书单',local(()=>{additions=C.sheets[n].slice();}));
          btn(tools,'chapterOnly','选学派专篇',local(()=>{additions=C.sheets[n+8].slice();}));
          btn(tools,'bothOrders','全部选中',local(()=>{additions=[...C.sheets[n],...C.sheets[n+8]];}));
          if(d.open){
            for(const k of [n,n+8]){
              head(d,'type'+k,sheetName(k));
              chooseOrders(d,o,C.sheets[k],ids,v=>{additions=v;});
            }
          }
          d.ontoggle=()=>{if(d.open)render();};
        }
        if(!qualified.length&&(own.length>1||!entryHint(list,o,order)))note(list,'missing','尚无符合条件的书。可在「书库 → 已有藏义」查看藏义。');
        const bar=controls(list,'choices');
        for(const n of qualified){
          const ids=allowed&&n===admission&&additions?additions
            .filter(k=>!held(o,C.recipes[k].to)&&!x.queue.includes(k)):[];
          const v={...payment(o),...(ids.length?{attach:3,ids}:{})};
          const qp=M.quote(o,'enter',n,v);
          const b=btn(bar,'enter'+n,'学习'+sign(n)+' · '+(qp.price?price(qp)||money(qp.price):'需最高阶'+rankName(q))+(ids.length?' · 附 '+ids.length+' 项研究':''),
            ()=>act('enter',n,v),!!qp.error,!qp.error);
          prop(b,'title',title(books.ids[n])+'提供'+tagText(n,books.tags[n])+'　'+(qp.error||price(qp)));
        }
        if(qualified.length)note(list,'proof',qualified.map(n=>title(books.ids[n])+'提供'+tagText(n,books.tags[n])).join('　'));
      }
      if(localTasks(o))relatedSettings(p,o);
      talents(p,o);subPanel(p,o);
    }
    const sheetName=n=>n<8?sign(n)+' · 初本书单':n<16?sign(n-8)+' · 专篇':['炉的旁支','八条另解','八部大成卷','入门篇','第二册','第三册','第四册'][n-16];
    function requestPanel(p,o){
      const {s,x}=o;
      if(!o.main||!M.canList(s,x))return;
      const allSheets=Array.from({length:23},(_,i)=>i).filter(n=>M.sheetAvailable(o,n));
      const sheet=allSheets.includes(askSheet)?askSheet:allSheets.find(n=>n===x.birth)??allSheets[0];
      if(sheet==null)return;
      const available=n=>(n>=19?M.chapter(n-19):C.sheets[n]).filter(id=>!held(o,C.recipes[id].to)&&!x.queue.includes(id));
      const open=allSheets.filter(id=>available(id).length);
      if(!open.length)return;
      const next=open.includes(askSheet)?askSheet:open[0];
      const d=details(p,'sheets','批量加入书单 · '+sheetName(next)+' · 还有 '+available(next).length+' 条');
      if(!d.open){
        d.ontoggle=()=>{if(d.open)render();};return;
      }
      const ids=available(next);
      if(askSheet!==next){askSheet=next;sheetIds=[];}
      const top=controls(d);
      select(top,'sheet','范围',open.map(n=>[n,sheetName(n)]),next,id=>{askSheet=id;sheetIds=[];render();});
      btn(top,'wholeSheet','全选',local(()=>{sheetIds=ids.slice();}),ids.every(id=>sheetIds.includes(id)));
      btn(top,'clearSheet','全部取消',local(()=>{sheetIds=[];}),!sheetIds.length);
      for(const id of ids){
        const r=C.recipes[id];
        const line=controls(d,'choose'+id);
        toggleButton(line,'requested'+id,(sheetIds.includes(id)?'✓ ':'')+studyName(o,r,book(x,r.from))+' → '+book(x,r.to),
          sheetIds.includes(id),local(()=>{sheetIds=toggle(sheetIds,id);}));
        el(line,'small','price','mys-note',(r.q>1?'最高阶需达'+rankName(r.q)+' · ':'')+'最多花费 '+money(M.maxCost(id)));
      }
      const pending=ids.filter(n=>sheetIds.includes(n));
      note(d,'charge','只添加勾选的研究。已加入的项目本轮不会重复扣费。');
      btn(controls(d,'confirm'),'queue-sheet','加入书单 · '+pending.length+' 条',()=>act('queue',0,{...payment(o),sheet:next,ids:pending}),!pending.length,true);
    }
    function knowledgePanel(top,o){
      const {books,s,items,live,r}=o;
      const types=all.filter(n=>books.tags[n]);
      const d=details(top,'meanings','已有藏义 · '+types.length+' 种');
      d.ontoggle=()=>{if(d.open)render();};
      if(!d.open)return;
      note(d,'def','书中记载的原理称为藏义。藏义可用于研究、入秘和开启常仪，不会消耗，也不产生点数。');
      const table=el(d,'table','list','mys-meanings');
      attr(table,'aria-label','自身阶位与藏义来源');
      const h=el(el(table,'thead','head'),'tr','titles');
      ['原理','自身','最高藏义','来源'].forEach((name,k)=>attr(el(h,'th',k,'',name),'scope','col'));
      const body=el(table,'tbody','body');
      for(const n of types){
        const tr=el(body,'tr',n);
        attr(el(tr,'th','name','',sign(n)),'scope','row');
        el(tr,'td','self','',r[n]?rank(r[n]):'未入秘');
        el(tr,'td','book','',tagText(n,books.tags[n]));
        el(tr,'td','source','',title(books.ids[n]));
      }
      note(d,'single','同阶藏义只列一本。入秘只看书中原有的藏义。');
      if(M.quest(s,1)){
        note(d,'limit','「无字之书」中，研究只看自身和正在解读的书。');return;
      }
      note(d,'rank','研究取自身、单本藏义和宝物中的最高阶，不相加。');
      if(live[6])note(d,'boost','启扉生效，研究时已有藏义提高 1 阶。表中为原有阶位。');
      const relics=all.filter(n=>items[n]);
      if(relics.length)note(d,'items','研究时可用的宝物　'+relics.map(n=>C.treasures[n].name+'（'+tagText(n,1)+'）').join('、'));
    }
    // This line follows the last confirmed recipe even after a reload or
    // a batch. Only a successful manual study gets a transient notice.
    function recentStudy(p,o){
      const paths=o.x.paths,last=C.recipes[paths[paths.length-1]];
      if(!last)return;
      const b=box(p,'lastStudy','mys-result');
      const gain=C.basics[last.via]===last.to?studyGain(o,last.via):'';
      const use=nextUse(o,last.to);
      el(b,'strong','last','', '最近研究　'+title(last.to)+' · '+bookTags[last.to]+'藏义');
      if(gain||use)note(b,'effect',[gain,use].filter(Boolean).join('。'));
    }
    function studyBlock(o,r,reason){
      if(!reason)return '';
      if(M.quest(o.s,2)&&r.to===8||M.quest(o.s,5)&&r.to>=108)return reason;
      if(!held(o,r.from))return book(o.x,r.from)==='未发现'?'尚未取得前置书':'请先取得'+title(r.from);
      if(o.R<r.q)return '最高阶需达'+rankName(r.q)+'（当前'+rankName(o.R)+'）';
      // studyNeed already names the missing rank and any available source.
      return '';
    }
    function studyPreview(o,r,v,choice={}){
      const reason=choice.reason??M.studyReason(o,r);
      const offer=reason?null:M.quote(o,'study',r.id,v);
      const cost=offer?.price??choice.cost??M.cost(o,'book',r.q,r.c,1,r);
      const q=offer||{...M.payment(o,cost,v),error:reason};
      // Until an automatic payer can afford the price, the quoted shortfall
      // is a suggestion for the pinned purse, not a final payer.
      const unsure=q.short&&v.payer===-1&&o.own.length>1&&q.terms?.length===1;
      const amount=(!unsure&&price(q))||money(cost)+' 点原理';
      const fee=(reason?'预计消耗 ':'消耗 ')+amount;
      let hint=reason?studyBlock(o,r,reason):q.error||'';
      if(!reason&&q.short){
        const wait=q.terms?.length===1?M.eta(o,cost,v.payer).time:Infinity;
        hint='点数不足'+(Number.isFinite(wait)?'，约需 '+fmt(wait,1)+' 秒':'');
      }
      // Keep only presentation values here. The click handler submits the
      // actual recipe id and payment choice for a fresh, authoritative quote.
      return {cost,fee,hint,disabled:!!q.error};
    }
    function studyCard(p,key,o,r,preview,knownTo,canRead=false){
      const x=o.x,owned=held(o,r.to),src=readTitle(book(x,r.from));
      const card=el(p,'article',key,'item-row mys-card');
      const body=box(card,'body','item-content');
      bookHeading(body,knownTo?title(r.to):src,M.side(r));
      attr(card,'data-mystic-recipe',r.id);
      if(owned){
        note(body,'owned','本轮已掌握 · '+bookTags[r.to]+'藏义');
      }else{
        note(body,'requirement',(knownTo?src+' · ':'')+studyNeed(o,r),'mys-copy');
        const effect=[];
        if(knownTo)effect.push('获得'+bookTags[r.to]+'藏义');
        if(C.basics[r.via]===r.to)effect.push(studyGain(o,r.via));
        if(effect.length)note(body,'benefit',effect.join(' · '));
        const status=[preview.hint];
        if(canRead&&tabBook!==2&&x.queue.includes(r.id))status.push('已加入书单');
        if(x.h.paid.includes(r.id))status.push('曾用过此读法');
        note(body,'fee',preview.fee,'mys-copy mys-study-cost');
        const message=status.filter(Boolean).join(' · ');
        if(message)note(body,'status',message);
      }
      return {q:card,body,tools:controls(card)};
    }
    function library(p,o){
      const {x,s,books,own}=o;
      const top=box(p,'library','mys-block');
      const canRead=M.canDelegate(s,x);
      if(!canRead&&tabBook===2)tabBook=0;
      head(top,'head','藏书 '+books.k+' / 116'+(canRead?'　·　书单 '+x.queue.length+' 条':''));
      if(localTasks(o)){
        taskButtons(top,o,['read','light']);
        if(tabBook===0||tabBook===2)studyHint(top,o);
      }else if(canRead&&tabBook===2&&x.queue.length){
        if(!M.taskOn(x,'read'))note(top,'queue-note','可在「自动化」开启自动研习，或选择「仅研习书单」。');
        else if(!x.auto.enabled)note(top,'queue-note','自动化已暂停。');
      }
      if(tabBook===4)note(top,'tip','部分书有两种读法。两种读法的条件都满足后，可免费校勘，每本每轮限一次。校勘不计作第二次研究。');
      else if(tabBook===2)note(top,'tip','按加入书单时的设置支付。点数不足或超出消耗上限时，暂缓该项研究。');
      else if(tabBook===3)note(top,'tip','本轮已读的书可以反复使用。选择「查看读法」可查看还能从这本书中读出什么。');
      else if(tabBook===1)note(top,'tip','各学派有 5 册专篇，第 5 册为大成卷。依次研究专篇可强化学派效果。');
      else{
        note(top,'tip',M.quest(s,1)?'本次研究仅限自身和正在解读的书，其他藏书及宝物无效。':
          own.length===1&&o.j<2?firstBookTip(o.i):
          '研究可借用藏义，点数从已掌握的原理中扣除。');
        note(top,'gain','藏书从第 2 本起，每本使神秘学 J 和战力基础产量 +2%。'+(books.k>1?'当前 +'+pct(.02*(books.k-1))+'。':''));
      }
      knowledgePanel(top,o);
      if(own.length>1&&tabBook===0&&!(o.i===4&&split&&x.mirror>=0)){
        note(top,'payment','从点数足够的原理中，自动选产量最高的一种支付。产量相同时优先用置顶原理。');
      }
      mirrorPayment(top,o);
      requestPanel(top,o);
      const filters=controls(top,'filters');
      ['研究新书','学派','书单','已掌握','另解'].forEach((title,i)=>{
        if(i===2&&!canRead)return;
        toggleButton(filters,'filter'+i,title,tabBook===i,()=>openLibrary(i));
      });
      const byBook=tabBook===0&&held(o,sourceBook);
      if(byBook){
        el(filters,'strong','source','',title(sourceBook)+'的读法');
        btn(filters,'allStudies','查看全部研究',showStudies);
      }else if(tabBook===1||tabBook===0){
        select(filters,'school','学派',[[-1,'全部'],...all.map(n=>[n,sign(n)+' · '+C.schools[n]])],tabSchool,k=>{tabSchool=k;spread=-1;render();});
      }
      if(tabBook!==3)recentStudy(p,o);
      const known=id=>x.h.books.includes(id)||o.i===1&&x.focus===id||M.has(s,12);
      if(x.focus>=8){
        const focus=box(p,'focus','mys-block');
        const visible=known(x.focus);
        head(focus,'target',(o.i===1?'照亮 · ':'追踪 · ')+(visible?title(x.focus):'新书'));
        const path=visible?M.focusedPath(o,false,payment(o)):null;
        if(held(o,x.focus))note(focus,'steps','本轮已掌握 · '+bookTags[x.focus]+'藏义');
        else{
          // A new title has no past payment path. Its visible recipe is a
          // valid lead without exposing either book before its discovery.
          const options=C.paths[x.focus].map(k=>C.recipes[k]).filter(t=>held(o,t.from));
          const first=path?.ids.length?C.recipes[path.ids[0]]:options.find(t=>!M.studyReason(o,t))||options[0];
          if(first){
            const why=studyBlock(o,first,M.studyReason(o,first));
            note(focus,'steps',studyName(o,first,book(x,first.from))+(why?' · '+why:''),'mys-copy');
          }else note(focus,'steps','尚未取得前置书。');
          if(path?.ids.length>1){
            note(focus,'route',path.ids.map(id=>o.i===1?title(C.recipes[id].to):book(x,C.recipes[id].to)).join(' → ')+
              (o.R<path.q?' · 最高阶需达'+rankName(path.q):''));
            const timing=path.reason?'':path.time===0?'点数已够':'按当前产量还需约 '+fmt(path.time,1)+' 秒';
            note(focus,'price',path.reason||'按当前费用共需 '+money(path.price)+' 点原理 · '+timing);
          }else if(first){
            const pending=x.orders[first.id];
            const preview=studyPreview(o,first,pending?M.orderPayment(o,pending):payment(o));
            note(focus,'price',preview.fee);
          }
          if(path?.ids.length&&M.canConfigure(o,'dependencies')&&
            (M.has(s,12)||path.ids.every(n=>x.h.paid.includes(n)))&&path.ids.some(n=>!x.orders[n])){
            btn(controls(focus),'deps','将这条路线加入书单',()=>act('queue',0,{...payment(o),ids:path.ids}));
          }
        }
        btn(controls(focus,'stop'),'unfocus','取消追踪',()=>act('goal',-1));
      }
      if(tabBook===3){
        // Keep the whole list addressable for search, focus and scroll. Its rows
        // depend on the reading history and unlocks, never on the live balances.
        const list=box(p,'ownedBooks','mys-content mys-owned');
        const stamp=JSON.stringify([o.i,x.books,x.paths,x.best,o.d,M.won(o.s,2),locked()]);
        if(ownedKeys.get(list)===stamp){pending.delete(list);return;}
        const sources=[];
        for(const k of x.paths)sources[C.recipes[k].to]=C.recipes[k];
        for(const id of x.books){
          const skill=C.chains.findIndex(a=>a.includes(id));
          const tags='藏义　'+bookTags[id]+(id>=8&&id<16?' · '+studyGain(o,id-8):'');
          const path=sources[id],mastered=skill>=0&&o.d[skill]===5;
          const source=path?'解读'+title(path.from)+'所得 · 需要'+tagText(path.via,path.level):
            id===o.i?'本命初本':'入秘'+sign(id)+'时获得';
          const item=row(list,'owned'+id,title(id),tags,source+(mastered?' · 已精通'+C.schools[skill]:''),path&&M.side(path));
          const more=fromBook[id].filter(t=>!held(o,t.to));
          if(more.length)btn(item.tools,'ask'+id,'查看读法 · '+more.length+' 种',()=>openLibrary(0,{from:id}));
        }
        ownedKeys.set(list,stamp);
        return;
      }
      if(tabBook===2){
        const h=controls(p,'pending');
        btn(h,'clear','清空书单',()=>confirm('取消本轮书单里所有未完成的研究？已经学会的书会保留。','cancel',-1),!x.queue.length);
      }
      let comparisons=0;
      if(tabBook===4){
        for(const id of C.sheets[17]){
          const target=C.recipes[id].to;
          if(!held(o,target))continue;
          const used=C.paths[target].find(k=>x.paths.includes(k)),alt=C.paths[target].find(k=>k!==used);
          const first=C.recipes[used],other=C.recipes[alt];
          const q=M.quote(o,'collate',target),done=x.collated.includes(target);
          const item=row(p,'collate'+id,title(target),'本轮解读'+title(first.from)+'所得 · '+bookTags[target]+'藏义',
            '另一种读法　'+studyName(o,other,book(x,other.from)));
          const missing=studyBlock(o,other,M.studyReason(o,other,true));
          const status=done?'本轮已校勘':M.quest(s,1)?'无字之书中不能校勘':missing||q.error||'免费校勘 · 手稿进度 +1';
          note(item.body,'comparison','已用读法 '+C.paths[target].filter(n=>x.h.paid.includes(n)).length+'/2 · '+status);
          btn(item.tools,'compare'+id,'校勘',()=>act('collate',target),!!q.error);
          comparisons++;
        }
      }
      const recipes=byBook?fromBook[sourceBook]:C.recipes;
      const rows=tabBook===2?x.queue.map(id=>C.recipes[id]):recipes.filter(r=>{
        if(tabBook===0&&(!held(o,r.from)||held(o,r.to)))return false;
        if(tabBook===1&&(!C.chains.some(a=>a.includes(r.to))||r.sheet===17))return false;
        if(tabBook===4&&(r.sheet!==17||held(o,r.to)))return false;
        return tabSchool<0||C.chains[tabSchool].includes(r.to)||r.sheet===tabSchool;
      });
      const limit=spread===tabBook?rows.length:12;
      // Only the default list is price sorted. Form payment terms for
      // visible rows, not for every hidden school, order and alternate.
      const chargeFrom=payment(o);
      const choices=tabBook===0?rows.map(r=>({r,reason:M.studyReason(o,r),cost:M.cost(o,'book',r.q,r.c,1,r)}))
        .sort((a,b)=>!!a.reason-!!b.reason||(a.cost===b.cost?0:D.cmp(a.cost,b.cost))||a.r.id-b.r.id).slice(0,limit):
        rows.slice(0,limit).map(r=>({r}));
      if(!rows.length&&!comparisons)note(p,'empty',tabBook===2?'书单为空。可在「研究新书」中选择要读的书。':
        byBook?title(sourceBook)+'已无可研究的内容。':'当前筛选下没有其他条目。');
      // Each recipe has already passed its own preconditions and discounts
      // before sharing a payment preview. One render, one funding choice,
      // exact internal prices only. Individual orders never use this map.
      const offers=tabBook===0?new Map():null;
      for(const choice of choices){
        const r=choice.r,order=tabBook===2?x.orders[r.id]:null;
        const v=order?M.orderPayment(o,order):chargeFrom,owned=held(o,r.to);
        let preview=offers&&!choice.reason?offers.get(choice.cost):null;
        if(!owned&&!preview){
          preview=studyPreview(o,r,v,choice);
          if(offers&&!choice.reason)offers.set(choice.cost,preview);
        }
        const item=studyCard(p,'study'+r.id,o,r,preview,known(r.to),canRead);
        if(tabBook===2){
          const [who,dual,allow,cap]=x.orders[r.id];
          const single=who<0?'':sign(who);
          const method=!dual?single:!allow?'仅限镜与镜像共同支付':o.i!==4?single:
            '镜与镜像共同支付，不足时改用'+(who<0?'其他足额原理':sign(who));
          note(item.body,'author',(method?'书单支付 · '+method+'　':'')+'上限 '+money(cap)+' 点'+
            (D.cmp(preview.cost,cap)>0?' · 费用超出上限，暂缓自动研究':''));
        }
        if(owned)continue;
        btn(item.tools,'study'+r.id,'研究',()=>act('study',r.id,v),preview.disabled,!preview.disabled);
        if(canRead&&x.queue.includes(r.id))btn(item.tools,'cancel'+r.id,'移出书单',()=>act('cancel',r.id));
        else if(canRead)btn(item.tools,'queue'+r.id,'加入书单',()=>act('queue',0,{...v,ids:[r.id]}));
        if((o.i===1||M.has(s,0))&&x.focus!==r.to)btn(item.tools,'goal'+r.id,o.i===1?'照亮':'追踪',()=>act('goal',r.to));
      }
      if(rows.length>12)btn(controls(p,'more'),'spread',limit<rows.length?'展开其余 '+(rows.length-limit)+' 条':'收起',local(()=>{spread=limit<rows.length?tabBook:-1;}));
    }
    const blessingEffect=['','所有原理产量 +18%','J 和战力产量 ×4'];
    const blessingTitle=(row,id)=>title(id===1?row.study:row.witness);
    // A pending choice has a shared price but no authorised transaction.
    function ritualPreview(o,v){
      const q=M.quote(o,'ritual',o.j,v);
      if(!q.pick)return q;
      const cost=M.ritualCost(o,C.rituals[o.j],q.bookMask);
      return {pick:true,bookMask:q.bookMask,...M.payment(o,cost,v)};
    }
    function mainRitual(section,o,next){
      const {s,x,j,i,own,R,F,books}=o,restricted=M.quest(s,3);
      const v=payment(o),q=ritualPreview(o,v);
      const mask=q.bookMask??M.ritualBooks(o,next),choose=mask===3&&!restricted;
      note(section,'reward','解除「'+W.Core.Config.softcaps[j].name+'」软上限，J 和战力基础产量 ×'+fmt(B.pow10(next.log))+'。','mys-copy');
      if(!q.terms){
        const missing=[];
        if(R<next.q)missing.push('最高阶需达到'+rankName(next.q));
        if(own.length<next.n)missing.push('还需掌握 '+(next.n-own.length)+' 种原理');
        if(books.k<next.k)missing.push('还差 '+(next.k-books.k)+' 本书');
        if(F<next.f)missing.push('还需合卷 '+(next.f-F)+' 次');
        if(!M.powerAt(s,next.power))missing.push('战力需达到 '+fmt(next.power));
        note(section,'need',missing.length?missing.join('，')+'。':q.error);
      }
      const duration=j===C.rituals.length-1?'本轮持续生效':'持续至下场主仪式';
      if(restricted){
        note(section,'challenge','无主祭坛 · 本场不获得加持。'+(mask?'已读对应书籍，消耗降低 25%。':''));
      }else if(choose){
        note(section,'books','两本书都已读，消耗降低 25%。加持二选一，'+duration+'。');
      }else if(mask){
        note(section,'book',blessingTitle(next,mask)+'使本次消耗降低 25%，'+blessingEffect[mask]+'，'+duration+'。');
      }
      if(x.fuse)note(section,'fuse','熔铸生效，本场消耗再减半。');
      if(q.terms){
        const undecided=q.short&&own.length>1&&q.terms.length===1;
        const cost=undecided?'任一原理需有 '+money(q.price)+' 点':'本次消耗 '+price(q);
        note(section,'charge',cost+(q.short&&!undecided?' · 点数不足':''),'mys-copy');
      }else if(!v.split){
        note(section,'charge','预计消耗 '+money(M.ritualCost(o,next,mask))+' 点'+(own.length===1?sign(i):'原理'));
      }
      const actions=controls(section,'proceed');
      if(choose){
        for(const n of [1,2])btn(actions,n===1?'boostStudy':'boostPower',
          '举行'+next.name+' · '+blessingTitle(next,n)+' · '+blessingEffect[n],
          ()=>act('ritual',j,{...v,bless:n}),!!q.error,true);
      }else btn(actions,'ritual','举行'+next.name,()=>act('ritual',j,v),!!q.error,true);
      if(books.k<next.k)btn(actions,'readFirst','前往书库',showStudies);
      else if(R<next.q||own.length<next.n)btn(actions,'firstRank',R<next.q?'前往升阶':'前往入秘',()=>changePage(0));
    }
    function altar(p,o){
      const {x,s,i,j,R,own,books,F,live}=o,next=C.rituals[j];
      if(localTasks(o))taskButtons(p,o,['common','ritual','fold']);
      mirrorPayment(p,o);
      const section=box(p,'ritual','mys-block');
      head(section,'title',next?'第 '+(j+1)+' 场主仪式 · '+next.name:'无边之环已完成');
      if(next)mainRitual(section,o,next);
      if(j&&x.bless){
        const last=C.rituals[j-1];
        note(section,'bonus','当前加持 · '+blessingTitle(last,x.bless)+' · '+blessingEffect[x.bless]);
        if(x.swap&&M.won(s,3)){
          const alt=3-x.bless;
          btn(controls(section,'swap'),'bless','改用'+blessingTitle(last,alt)+' · '+blessingEffect[alt]+'（限一次）',
            ()=>act('bless',0,{expected:j}));
        }
      }
      if(C.caps[j]){
        const info=details(section,'knowledge','知识层数 '+fmt(Math.min(C.caps[j],books.c/4+F))+' / '+C.caps[j]);
        note(info,'effect','各学派的前 4 册专篇每册 +0.25 层，每次合卷 +1 层。每层使神秘学 J 和战力基础产量 ×10。');
      }
      if(R>=20||F){
        const block=box(p,'folds','mys-block'),r=C.folds[F];
        head(block,'title','合卷 '+F+'/8　'+o.I+' 卷研习，'+o.V+' 卷见证');
        if(F){
          const reduction=M.rise(o,i).delta;
          note(block,'desc','当前合卷加成 · 原理产量 +'+pct(.02*(F+o.I)*o.Babel)+(o.V?' · 战力和 J 产量 +'+pct(.25*o.V*o.Babel):'')+
            (reduction?' · 见证使本次升阶消耗降低 '+pct(reduction):''));
          note(block,'recent',x.folds.map((z,k)=>sign(k)+(z?'·见证':'·研习')).join('　'));
        }
        if(r){
          note(block,'next','第 '+(F+1)+' 卷 · '+r.name+'　需最高阶 '+rank(r.q)+'。研习和见证只能选一种，加成持续至本轮结束。','mys-copy');
          const picks=controls(block);
          toggleButton(picks,'cite','引用'+title(r.book)+' · 合卷消耗降低 35%',cite&&books.owns.has(r.book),local(()=>{cite=!cite;}),!books.owns.has(r.book));
          if(o.main&&!x.amended&&F){
            const choices=F===5&&x.mayAmend?[0,1,2,3,4]:[F-1];
            if(!choices.includes(foldChange))foldChange=-1;
            select(picks,'flip','每轮可改一次',[[-1,'保留'],...choices.map(n=>[n,'第 '+(n+1)+' 卷改为'+(x.folds[n]?'研习':'见证')])],foldChange,n=>{foldChange=n;render();});
          }else foldChange=-1;
          const v={...payment(o),change:foldChange,cite},q=M.quote(o,'fold',F,v);
          note(block,'price',(q.error||'合并'+title(C.restated[i])+'和'+title(q.partner)+'，保留原书')+(q.terms?.length?'　消耗 '+price(q):''));
          const next=controls(block,'apply');
          for(const [id,text] of [[0,'研习 · 原理产量 +'+pct(.04*o.Babel)],[1,'见证 · 原理产量 +'+pct(.02*o.Babel)+'，J 和战力产量 +'+pct(.25*o.Babel)]])btn(next,'fold'+id,text,()=>act('fold',F,{...v,witness:!!id}),!!q.error);
        }
      }
      const seats=M.available(s,x),n=M.count(live);
      head(p,'seats',n===8?'八仪同坛':seats?'常仪 · '+n+' / '+seats+' 席':'常仪');
      note(p,'locked',M.quest(s,3)||M.quest(s,5)?'当前挑战禁用常仪。':!seats?'完成「结绳」后开启常仪。每席可维持一种效果。':
        '常仪上坛后持续生效。同一席位间隔 60 秒才能再布置，提前撤下仍需等待。本轮再次启用免费。');
      if(seats>=7&&o.main)note(p,'chorusEffect','创世后，同时启用 7 种常仪可提高宇宙、无限盒子和专用点数产量，并增强二次释读。8 种齐全时效果更强。');
      if(x.chorusMs!==undefined)note(p,'chorus','本轮首次八仪同坛用时 '+timer(x.chorusMs)+'。');
      for(let k=0;k<seats;k++){
        const id=x.seats[k],left=x.locks[k]-x.elapsed;
        const status=id===-1?(left>0?Math.ceil(left/1000)+' 秒后可布置':'可布置'):
          (left>0?'生效中 · '+Math.ceil(left/1000)+' 秒后可换仪':'生效中 · 可换仪');
        const r=row(p,'seat'+k,'第 '+(k+1)+' 席 · '+(C.rites[id]?.name||'空席'),status,C.rites[id]?.effect);
        if(id!==-1)btn(r.tools,'dismiss'+k,'撤下',()=>act('dismiss',k));
        if(x.auto.common&&M.canTask(o,'common'))toggleButton(r.tools,'protect'+k,'保留此席',x.auto.keepSeat.includes(k),
          ()=>settings('keepSeat',toggle(x.auto.keepSeat,k)));
      }
      if(seats)for(const r of C.rites){
        if(x.seats.includes(r.id))continue;
        const v=payment(o),q=M.quote(o,'rite',r.id,v);
        const requirement=title(r.book)+' · 需要'+tagText(r.a,r.m)+'、'+tagText(r.b,r.n);
        const item=row(p,'rite'+r.id,r.name,r.effect,q.free?price(q):requirement+
          (q.error?' · '+q.error:'')+(q.terms?' · 消耗 '+price(q):''));
        if(q.pack){
          const sources=[[r.a,r.m],[r.b,r.n]].filter(([n,level])=>o.r[n]<level);
          if(sources.length)note(item.body,'sources',sources.map(([n,level])=>packedRank(o,n,level,q.pack)).join('　'));
        }
        btn(item.tools,'rite'+r.id,q.free?'免费启用':'开启常仪',()=>act('rite',r.id,v),!!q.error,!q.error);
      }
      const d=details(p,'requirements','席位解锁条件与主仪式要求');
      note(d,'unlock',L.rituals.map((name,k)=>'第 '+(k+1)+' 席 · '+name).join('　'));
      for(const r of C.rituals)note(d,'gate'+r.id,(r.id<j?'✓ ':'')+r.name+'　'+r.q+' 阶 · '+r.n+' 种原理 · '+r.k+' 本书'+(r.f?' · '+r.f+' 次合卷':'')+' · '+fmt(r.power)+' 战力');
    }
    function artBooks(branches,[,main,extra],depths){
      return branches.slice(0,extra?3:2).map((k,b)=>
        sign(k)+' '+(depths?depths[k]+'/':'')+(b===2?extra:main)+' 册').join('、');
    }
    function arts(p,o){
      const {x,y,d}=o;
      if(localTasks(o))taskButtons(p,o,['arts']);
      head(p,'title','交叉秘术 · '+M.sum(x.h.pages)+' / 40 页');
      note(p,'limit','每门秘术共 5 页，消耗本命点数研读，已读页数永久保留。全部读完后，完成「立坛」并满足本轮专篇要求即可启用。生效后本轮不可更换。');
      const bar=controls(p);
      for(let j=0;j<(y.n>=1e3||x.selected[1]>=0?2:1);j++){
        const choices=all.filter(n=>n!==x.selected[1-j]).map(n=>[n,C.arts[n].name]);
        select(bar,'art'+j,'第 '+(j+1)+' 门秘术',[[-1,'留空'],...choices],x.selected[j],n=>{
          const ids=x.selected.slice();ids[j]=n;act('arts',0,{ids});
        },x.locked[j]||j===1&&y.n<1e3);
      }
      if(x.selected.includes(0)){
        select(bar,'guest','召唤对象',[[-1,'空置'],...options(o.own.filter(n=>o.i!==n&&!x.subs.includes(n)&&d[n]))],x.guest,n=>act('guest',n));
      }
      for(const a of C.arts){
        const id=a.id,n=x.h.pages[id],leaf=C.leaves[n],q=M.quote(o,'art',id,{page:n});
        const required=leaf||[0,2,1];
        const active=o.arts[id],selected=x.selected.includes(id);
        const state=active?'生效':leaf?'研读中':!selected?'可选用':
          id===x.selected[1]&&y.n<1e3?unityPause(o,1e3,'第二门秘术'):
          !o.main?'仅普通重修可用':o.j<3?'需完成「立坛」':'专篇不足';
        const r=row(p,'art'+id,a.name+' · '+n+'/5 页'+(!n?'':' · '+state),a.effect,
          (leaf?'下一页所需专篇　':'本轮生效所需专篇　')+artBooks(a.branches,required,d));
        const side=details(r.body,'path','各页研读条件与消耗');
        side.ontoggle=()=>{if(side.open)render();};
        if(side.open)a.pages.forEach((name,j)=>{
          const [level,,,cost]=C.leaves[j];
          note(side,j,(n>j?'✓ ':'')+name+'　最高阶需达到'+rankName(level)+' · '+artBooks(a.branches,C.leaves[j])+' · '+fmt(M.product(M.U(level),cost))+' 点'+sign(o.i));
        });
        if(leaf){
          note(r.body,'next','下一页「'+a.pages[n]+'」 · 最高阶需达到'+rankName(leaf[0])+' · 消耗 '+fmt(M.product(M.U(leaf[0]),leaf[3]))+' 点'+sign(o.i)+
            (!o.main?' · 仅普通重修可研读':q.short?' · 点数不足':''));
          btn(r.tools,'page'+id,'研读下一页',()=>act('art',id,{page:n}),!!q.error,true);
        }
      }
    }
    function world(p,o){
      const {s,x,i,books,y}=o,a=x.world,t=a.stage,H=W.Meta.HighMultiverse;
      if(localTasks(o))taskButtons(p,o,worldTasks);
      const card=box(p,'next','mys-block');
      head(card,'title',['创世仪式','单体 · 创造界','多元 · 回读','高阶 · N^'+a.order,'无尽之书 · 第 '+M.sum(a.layers)+' 层'][t]);
      if(t<4){
        const kind=['create','multi','high','box'][t],label=['创世','进入多元','开启高阶','造出无限盒子'][t];
        const v={payer:-1},q=M.quote(o,kind,0,v);
        const req=[
          '需购买 C1，战力达到 1e100，完成无边之环及 8 次合卷。八种原理均达 20 阶，读完至少 4 部大成卷（含本命）。',
          '需 C5、单体系数达到 1,000，读完 4 部世界卷。',
          '需 C6、多元系数达到 10，读完《余烬生天》。'+(H.unlocked(s)?'沿用已购高阶和库存。':'首次开启 N³ 需消耗无限点。'),
          '需 C8、高阶达到 N⁹⁹，系数达到 10，读齐 8 部世界卷并全部回读。'
        ][t];
        note(card,'require',req,'mys-copy');
        const cost=price(q)||(t?'八种原理各付 '+fmt(M.product(M.U(37),[0,40,60,240][t])):
          '八种原理各付 '+fmt(M.product(M.U(20),120))+'，另由一种原理支付 '+fmt(M.product(M.U(37),200)));
        const bill=cost+(q.extra?.cost?'　'+fmt(q.extra.cost)+' 无限点':'');
        note(card,'state',(q.error||'已满足条件')+'　'+bill);
        btn(controls(card,'advance'),kind,label,()=>confirm(bill+'。确认'+label+'？',kind,0,v),!!q.error,true);
      }
      if(!t)return;
      const rates=M.worldRates(s),lift=M.lift(o),second=M.second(o),gift=M.gift(y);
      const table=box(card,'rates','mys-metrics');
      for(const j of [0,1,2,3]){
        if(t<=j)continue;
        const cell=box(table,j,'mys-stack');
        el(cell,'span','label','mys-note',['单体','多元','高阶','无限盒子'][j]);
        el(cell,'b','value','',fmt(A.project(M.stock(s,j))));
        el(cell,'small','rate','mys-note','神秘学 +'+fmt(rates[j])+'/秒');
      }
      if(t>=3){
        const h=H.preview(s),control=controls(card,'high');
        btn(control,'promote','升至 '+h.toSymbol+' · '+fmt(h.cost)+' 无限点',()=>act('promote'),!h.allowed,true);
        note(card,'auto','高阶由各体系共用 · '+(H.automaticEnabled(s)?'允许自动升阶':'购买 B7 并开启自动升阶后生效')+(x.auto.highStop?' · 自动升至 N^'+x.auto.highStop:''));
        if(H.automaticEnabled(s)&&M.canConfigure(o,'highStop')){
          toggleButton(control,'stopHigh','升至 N⁹⁹ 后停止',x.auto.highStop===99,()=>settings('highStop',x.auto.highStop===99?0:99));
        }
      }
      const detailsBox=details(card,'modifiers','二次释读与产量加成');
      note(detailsBox,'q','二次释读提高 J 和战力的产量指数。世界卷、回读、常仪、秘术及续写均可提高加成。当前知识层数 '+second.K+'。');
      note(detailsBox,'inc','J 产量的十进制指数 +'+fmt(second.increment[0],4)+' · 战力产量的十进制指数 +'+fmt(second.increment[1],4));
      if(t===4)note(detailsBox,'receipts','造盒后神秘学累计产出 · 单体 '+fmt(a.naturalN)+' · 无限盒子 '+fmt(a.naturalZ)+'。不计转入和开根。');
      note(detailsBox,'terms','世界书　'+lift.map((v,k)=>['单体','多元','高阶','无限盒子','专用点数产量'][k]+' ×'+fmt(v)).join('　'));
      if(y.n)note(detailsBox,'gift','万象归一 · 宇宙产量 ×'+fmt(gift.world)+'　无限盒子产量 ×'+fmt(gift.box)+(gift.legacy>1?'　其他体系恢复旧阶 ×'+fmt(gift.legacy):''));
      if(a.redone.length){
        const veil=box(p,'veil','mys-block');
        const liveVeil=M.veil(a,y);
        head(veil,'h','三重帷幕 · '+(M.veils[liveVeil]||'空置'));
        if(a.veil>=0&&liveVeil!==a.veil)note(veil,'paused',unityPause(o,[1e3,1e4,1e5][a.veil],M.veils[a.veil])||'尚未满足所选帷幕的生效条件。');
        note(veil,'rules','同时只能启用一重帷幕。'+(x.elapsed<a.veilUntil?'还需 '+fmt((a.veilUntil-x.elapsed)/1000,1)+' 秒可更换。':'更换间隔 60 秒。'));
        for(const n of [0,1,2]){
          const on=a.veil===n,q=M.quote(o,'veil',on?-1:n);
          const r=row(veil,'v'+n,M.veils[n],['归一 1,000 层、回读 1 卷 · 单体和多元产量 +25%','归一 1 万层、回读 4 卷 · 高阶库存衰减指数 −0.14','归一 10 万层、回读 8 卷并造盒 · 续写费用 −20%，造盒产量 +10%'][n]);
          toggleButton(r.tools,'veil'+n,on?'撤下':'启用',on,()=>act('veil',on?-1:n),!!q.error);
        }
      }
      if(t===4){
        const inside=box(p,'inside','mys-block');
        head(inside,'h','封底题记');
        const tools=controls(inside);
        for(const [j,[name,effect]] of C.marks.entries())toggleButton(tools,'mark'+j,name+' · '+effect.replace(/。$/,''),a.mark===j,()=>act('mark',j),a.mark===j);
        note(inside,'account','指定比例的新产出转为专用点数，产量 ×'+fmt(lift[4])+'。专用点数仅用于对应原理升阶和续写，不可转回，不计宝物进度。');
        const distribution=controls(inside,'allot');
        for(const n of [0,50,100])btn(distribution,'allot'+n,'各原理转入 '+n+'%',()=>act('allocation',-1,{percent:n}));
      }
      if(x.auto.front||x.auto.veil||x.auto.autoMark)note(p,'manual','手动更换首页、帷幕或题记会关闭对应的自动选择。');
      head(p,'volumes','世界卷 '+a.books.length+'/8　回读 '+a.redone.length+'/8');
      note(p,'front','每部世界卷使基础系数 +0.1，每回读一卷再 +0.15。放在首页的世界卷提供全部首页加成，同时只能放一卷。');
      if(M.has(s,18)&&a.redone.length<8)note(p,'rereadDiscount','书外有书 · 世界卷回读消耗降低 20%。');
      if(a.books.includes(i)&&a.front!==i){
        const keep=(x.wins.includes(0)?.5:1/3)+.03*Math.min(4,x.items[16]);
        note(p,'echo','本命卷未放在首页时保留部分加成（本命余韵）。单体、多元保留 '+pct(keep)+'，高阶保留 '+pct(.54*keep)+'。');
      }
      for(const r of C.world){
        const j=r.id,have=a.books.includes(j),done=a.redone.includes(j),open=M.quote(o,'world',j),again=M.quote(o,'reread',j);
        const text=(have?(j===a.front?'首页生效':j===i?'本命余韵生效':'未放在首页'):'未研究')+' · 首页效果　'+r.effect;
        const need='需'+title(108+j)+'、'+sign(j)+' 20 阶'+(r.need?'、单体系数 ≥ '+r.need:'');
        const cost=have?'':price(open)||fmt(M.product(M.U(37),r.c,M.has(s,20)&&a.rebuilt?.75:1))+' 点'+sign(j);
        const req=have?done?'已回读':again.error||'回读消耗 '+price(again):need+' · 研究消耗 '+cost+(open.short?' · 点数不足':'');
        const item=row(p,'world'+j,sign(j)+' · '+r.name+(done?'　'+r.again:''),text,'持有 '+money(x.stock[j])+' 点'+sign(j)+' · '+req);
        if(j===i)note(item.body,'rewrite','回读「'+r.again+'」'+(done?'已生效　':'后　')+r.rewrite);
        if(!have)btn(item.tools,'world'+j,'研究',()=>act('world',j),!!open.error,true);
        else{
          toggleButton(item.tools,'front'+j,a.front===j?'撤下首页':'放在首页',a.front===j,()=>act('front',a.front===j?-1:j));
          if(!done)btn(item.tools,'reread'+j,'回读'+title(j),()=>act('reread',j),!!again.error,true);
        }
        if(t===4){
          const layer=a.layers[j]+1,q=M.quote(o,'write',j,{layer});
          note(item.body,'write','已续写 '+a.layers[j]+' 层 · 专用点数 '+money(a.private[j])+' · '+(q.error||'续写消耗 '+price(q)));
          select(item.tools,'allocation','转为专用点数',[0,25,50,75,100].map(n=>[n,n+'%']),a.allocation[j],percent=>act('allocation',j,{percent}));
          btn(item.tools,'write'+j,'续写第 '+layer+' 层',()=>act('write',j,{layer}),!!q.error,true);
        }
      }
    }
    const pillars=[[2,1],[3,2],[1,2],[3,3],[1,3],[2,4],[3,5],[1,5],[2,6],[2,7]];
    let node=0,metal=0,aspect=0;
    function lifeTree(p,o){
      const {s,x,i,books,live,arts,y}=o,a=x.world;
      const tree=details(p,'tree','生命树 · 十个源质');
      tree.ontoggle=()=>{if(tree.open)render();};
      if(!tree.open)return;
      const above=box(tree,'veils','mys-stack');
      note(above,'roots','无 Ain　→　无限 Ain Soph　→　无限光 Ain Soph Aur','mys-copy');
      const veil=M.veil(a,y);
      note(above,'active',veil>=0?'当前生效　'+M.veils[veil]:'首次回读后可在世界书选择一重帷幕。');
      const grid=box(tree,'grid','mys-life mys-tools');
      L.tree.forEach(([name],j)=>{
        const b=toggleButton(grid,'source'+j,name,node===j,local(()=>{node=j;}));
        const [col,k]=pillars[j];
        prop(b.style,'gridColumn',String(col));prop(b.style,'gridRow',String(k));
      });
      const [name,spell,question]=L.tree[node];
      head(tree,'name',name+'　'+spell);note(tree,'q',question,'mys-copy');
      const answer=()=>{
        switch(node){
          case 0:return '本命为'+sign(i)+'。'+L.originText(i,o.late,o.phase.period);
          case 1:{
            const r=C.recipes.find(r=>!M.studyReason(o,r)&&!x.h.books.includes(r.to));
            return r?studyName(o,r,title(r.from))+'。':'暂时没有可发现的新书。';
          }
          case 2:return '研究取自身、单本藏义和宝物中的最高阶。'+all.filter(n=>books.tags[n]).map(n=>tagText(n,books.tags[n])+title(books.ids[n])).join('　');
          case 3:return o.supply.length?o.supply.map(sign).join('、')+'各保留 65% 产量，杯增加 '+pct(o.supply.length*.085)+'。':'暂无供养。以杯为本命时可选其他原理供养。';
          case 4:return '本轮送葬 '+x.burials+' 次。自动化锁定的原理　'+(x.auto.pinned.map(sign).join('、')||'无')+'。手动研究和举行仪式时仍可消耗这些点数。';
          case 5:return x.selected.some(n=>n>=0)?x.selected.filter(n=>n>=0).map(n=>{
            const [j,k,u]=C.arts[n].branches;
            return C.arts[n].name+'　'+sign(j)+'与'+sign(k)+'，'+sign(u)+'旁证。'+(arts[n]?'已生效':'待满足条件');
          }).join('　'):'尚未选择秘术。立坛后，三门专篇分别需读完 2、2、1 册。';
          case 6:return '历史最高 '+fmt(M.score(x.h.best).layers)+' 层 · 当前有效 '+fmt(y.layers)+' 层。'+M.retention(s,'infinity');
          case 7:{
            const v=M.ability(o),names=['灯','杯','合卷','仪式加持'];
            return v.order.map(n=>names[n]+' '+pct(v.candidates[n])).join('　')+'。镜按基础加成计算，实际增产 '+pct(v.mirror*o.w[4]*o.amp)+'。';
          }
          case 8:return '生效常仪　'+(C.rites.filter((_,j)=>live[j]).map(r=>r.name).join('、')||'无')+'。最近一卷　'+(o.last<0?'尚未合卷':o.last?'见证':'研习')+'。';
          case 9:return sign(x.pin)+'的普通余额 '+money(x.stock[x.pin])+'，专用余额 '+money(a.private[x.pin])+'。'+(W.UI.Reading.confirmed('mystic'+x.pin)?.text||'收支以最近一笔已结算收入为准。');
        }
      };
      note(tree,'answer',answer());
      const to=[0,1,1,0,5,3,5,0,2,0][node];
      if((to!==3||x.library)&&(to!==5||M.canManage(o.s,x)))btn(controls(tree),'visitSource','查看'+tabs[to],()=>changePage(to));
    }
    function correspondences(p,o){
      const {x,live}=o,a=x.world;
      const d=details(p,'layers','四界 · 常仪、合卷、世界卷与回读');
      d.ontoggle=()=>{if(d.open)render();};
      if(!d.open)return;
      const tools=controls(d);
      select(tools,'which','查看原理',options(all),aspect,n=>{aspect=n;render();});
      const r=C.rites[aspect],v=C.folds[aspect],w=C.world[aspect];
      const seen=a.books.includes(aspect),done=a.redone.includes(aspect);
      const records=[
        r.name+(live[aspect]?'已在坛上':x.opened.includes(aspect)?'已开设，当前未生效':'本轮未开设')+'。'+r.effect,
        '《'+v.name+'》'+(aspect>=x.folds.length?'尚未合卷':x.folds[aspect]?'选了见证':'选了研习'),
        '《'+w.name+'》'+(!seen?'本轮未读':a.front===aspect?'在首页':o.i===aspect?'保留本命余韵':'已读，未放在首页'),
        '《'+w.again+'》'+(!done?'本轮未回读':o.i===aspect?'本命回读生效'+w.rewrite:'已回读，基础系数 +0.15')
      ];
      L.worlds.forEach(([world],j)=>note(d,j,world+'　'+records[j]));
    }
    function indexEntries(p,o,term){
      const {x}=o;
      const matches=t=>!term||t.includes(term)||t.includes(legend);
      const pair=details(p,'metals','七曜与金属 · 炼金术');
      pair.ontoggle=()=>{if(pair.open)render();};
      if(pair.open){
        const bar=controls(pair);
        L.metals.forEach(([name,symbol],j)=>toggleButton(bar,'metal'+j,name,metal===j,local(()=>{metal=j;})));
        note(pair,'entry',L.metals[metal].join('　·　')+'。从《七曜》可对读《原初质料》，不另收集金属。','mys-copy');
      }
      const paths=details(p,'paths','三十二条智慧路径与八个终页');
      paths.ontoggle=()=>{if(paths.open)render();};
      if(paths.open){
        for(const a of C.arts){
          note(paths,'art'+a.id,a.name+'　'+a.branches.map(sign).join(' · '),'mys-copy');
          a.pages.forEach((page,n)=>note(paths,a.id+'-'+n,(x.h.pages[a.id]>n?'✓ ':'○ ')+(n===4?'终页':number(1+a.id*4+n))+'　'+page+'　'+a.hints[n]));
        }
      }
      if(x.h.journey.includes(11)){
        const two=details(p,'paths2','读书会的两份笔记 · 同名与另解');
        two.ontoggle=()=>{if(two.open)render();};
        if(two.open)for(const p of C.sheets[17]){
          const id=C.recipes[p].to;
          if(!x.h.books.includes(id))continue;
          const entry=k=>{
            const r=C.recipes[k];
            return studyName(o,r,book(x,r.from))+(x.h.paid.includes(k)?' · 已研究':' · 未研究');
          };
          note(two,id,title(id)+'　'+C.paths[id].map(entry).join('　/　'));
        }
      }
      if(!term)return;
      const texts=[
        ...L.tree.map(r=>r.join('　')),...L.metals.map(r=>r.join('　')),
        ...C.arts.map(a=>a.name+'　'+a.pages.join(' · ')+'　'+a.effect),
        ...C.treasures.map(t=>t.name+'　'+t.effect),
        ...C.achievements.map(([name,when,what])=>name+'　'+when+'　'+what),
        ...C.rituals.map(r=>r.name+'　最高阶 '+r.q),
        ...C.world.map(r=>r.name+'　'+r.again+'　'+r.rewrite)
      ];
      for(const [j,t] of texts.entries())if(matches(t))note(p,'match'+j,t,'mys-copy');
    }
    function showCatalogRows(d){
      // A query must also find matches in closed sections. Rebuild the
      // details from the current confirmed state on either toggle.
      d.ontoggle=()=>{if(page===6&&d.isConnected)render();};
      return d.open||!!legend;
    }
    function catalog(p,o){
      const {x,s}=o,h=x.h;
      head(p,'collection','普通 '+h.books.length+'/116　交叉 '+M.sum(h.pages.map(n=>Math.min(n,4)))+'/32　终页 '+h.readArts.length+'/8');
      const worlds=box(p,'worlds','mys-block');
      head(worlds,'title','四界与生命树');
      L.worlds.slice().reverse().forEach(([title,need,name],j)=>{
        const on=[h.redone.length,h.world,h.fold,h.ritual>=2][j];
        note(worlds,j,title+'　'+(on?name:'待'+need),on?'mys-copy':'mys-note');
      });
      if(h.sealed.length)note(worlds,'seen','曾揭开的帷幕　'+h.sealed.map(n=>M.veils[n]).join(' · '));
      correspondences(worlds,o);lifeTree(worlds,o);
      if(h.chorus)note(worlds,'chorus','八仪同坛　守炉的人添了炭，守夜的人拨正了灯芯。第八个人离开时，书页自己翻到了下一行。');
      const tar=details(p,'tarot','愚者之旅 · '+h.journey.length+' / 22');
      if(tar.open)for(let j=0;j<22;j++){
        const [name,need]=L.tarot[j],yes=h.journey.includes(j);
        note(tar,j,(yes?'✓ ':'○ ')+name+'　'+need,yes?'mys-copy':'mys-note');
      }
      tar.ontoggle=()=>{if(tar.open)render();};
      const roots=details(p,'origins','初本原文与封底 · '+h.boxes.length+' / 8');
      if(showCatalogRows(roots))all.forEach(n=>note(roots,n,h.books.includes(n)?title(n)+'　'+C.origins[n][2]+'　'+C.origins[n][4]+(h.boxes.includes(n)?'　'+L.endings[n]:''):sign(n)+' · 未发现'));
      const f=controls(p);
      field(f,'lookup','检索书名、旧名与旁注',legend,v=>{legend=v;render();},false);
      const term=Object.prototype.hasOwnProperty.call(C.oldNames,legend)?C.oldNames[legend]:legend;
      indexEntries(p,o,term);
      for(const [k,group] of L.notes.entries()){
        if(legend&&!group.join(' ').includes(term)&&!group.join(' ').includes(legend))continue;
        const d=details(p,'note'+k,group[0]);
        if(showCatalogRows(d))for(let n=1;n<group.length;n++)note(d,n,group[n]);
      }
      if(!legend)note(p,'tip','术式和四界对应采用游戏设定。塔罗旅程只记录经历，不另发奖励。');
      const start=box(p,'all','mys-block');
      head(start,'shelf','学派书目 · 记录本轮与历史');
      for(const n of all){
        const d=details(start,'school'+n,sign(n)+' · '+C.schools[n]+'　'+o.d[n]+'/5');
        if(!showCatalogRows(d))continue;
        const ids=[n,...C.sheets[n].map(j=>C.recipes[j].to),...C.chains[n]];
        for(const id of ids){
          if(legend&&!C.books[id].name.includes(term))continue;
          note(d,id,book(x,id)+'　'+(held(o,id)?o.d[n]===5&&C.chains[n].includes(id)?'已精通':'已掌握':h.books.includes(id)?'已发现':'待探索')+
            (h.books.includes(id)?' · 藏义 '+bookTags[id]:'')+(id>=8&&h.books.includes(id)?' · 已研究 '+C.paths[id].filter(k=>h.paid.includes(k)).length+'/'+C.paths[id].length:''));
        }
      }
      const other=details(start,'side','交叉旁支与异名');
      if(!showCatalogRows(other))return;
      for(const n of C.sheets[16]){
        const id=C.recipes[n].to;
        note(other,n,book(x,id)+(h.books.includes(id)?' · 藏义 '+bookTags[id]:''));
      }
      for(const [old,name] of Object.entries(C.oldNames))if(!term||[old,name].some(t=>t.includes(term)))note(other,old,old+' → '+name);
    }
    function taskWait(o){
      const {x,s,i}=o,a=x.auto;
      if(M.taskOn(x,'lead')&&x.r[i]===o.R&&o.R>=37&&!x.world.stage&&M.mode(o)!==4){
        if(o.j<13)return '暂缓升阶，先完成无边之环。';
        if(!x.h.world)return '暂缓升阶，首次创世需手动确认。';
      }
      if(a.read&&!a.studyAll&&!x.queue.length&&!a.known&&!a.chapters&&!a.dependencies)return '书单为空。';
      if(a.common&&o.j<2&&M.canTask(o,'common'))return '本轮结绳后可布置常仪。';
      if(a.inheritSubs&&M.canTask(o,'inheritSubs')&&o.j>=3)return '重修时沿用副读。';
      if(a.enter&&!M.quest(s,0)&&o.own.length<8&&o.R<M.priceR(x,o.own.length))
        return '入秘需任一原理达到'+rankName(M.priceR(x,o.own.length))+'。';
      return '';
    }
    function nextTask(panel,o){
      const {s,x}=o;
      const go=M.nextAuto(s,o),next=go?.stop||go;
      if(!next?.kind){
        const why=taskWait(o);
        note(panel,'pending',why||next?.error||'满足条件后继续。');
        return;
      }
      const charge=price(go?.q);
      const task=label(next,o);
      const status=next.kind==='study'&&next.error&&next.error===M.studyReason(o,C.recipes[next.id])?
        studyBlock(o,C.recipes[next.id],next.error):next.error;
      note(panel,'pending','下一项　'+task+(status?' · '+status:charge?' · 消耗 '+charge:''),'mys-copy');
      if(next.short&&next.terms?.length){
        note(panel,'accounts',next.terms.map(([n,amount])=>sign(n)+'点数　持有 '+money(x.stock[n])+'，需 '+money(amount)).join('　'));
      }
    }
    // Optional choices are shown only once they have an effect. A retained
    // spending limit or lock is lifted only by a separate player action.
    function relatedSettings(p,o){
      const {x,s,i}=o,a=x.auto,can=k=>M.canConfigure(o,k);
      const held=a.keep.some(k=>k!=='0'),old=a.payer!==-1||held||a.pinned.length||a.keepSeat.length||
        a.mode||a.leadStop||a.followStop||a.until||a.ritualStop!==13||a.writeStop||a.highStop!==99;
      if(!old&&!(a.open.length&&!a.chooseRites&&can('smartRites'))&&
        !['furnace','allowEarly','faster','pauseLead','frontGoal','writeGap','stages','altSubs','fold'].some(can))return;
      const main=details(p,'choices',old?'自动化设置 · 沿用已有设置':'自动化设置');
      main.ontoggle=()=>{if(main.open)render();};
      if(!main.open)return;
      const custom=controls(main,'options');
      function pick(k,caption,on=!!a[k]){
        if(can(k))toggleButton(custom,k,caption+' · '+(on?'开':'关'),on,()=>settings(k,!on));
      }
      pick('faster','追踪时优先选择耗时短的读法');
      pick('allowEarly','允许提前入秘');
      const integer=(parent,key,label)=>field(parent,key,label,a[key],n=>{if(M.validSetting(key,n))settings(key,n);else render();});
      if(can('pauseLead')){
        pick('pauseLead','阶差过大时暂停本命自动升阶');
        if(a.pauseLead)integer(custom,'orderGap','暂停本命升阶的阶差（0 不限）');
      }
      if(can('furnace')){
        const items=startingPlan.map((name,n)=>[n,name]).filter(([n])=>M.canChoose(o,'furnace',n));
        select(custom,'furnace','炉的升阶奖励',items,items.some(([n])=>n===a.furnace)?a.furnace:0,n=>settings('furnace',n));
        if(a.furnace===3&&M.canChoose(o,'furnace',3))field(custom,'min','主仪式折后消耗达到此值时熔铸',a.forgeAt,v=>{if(M.money(v))settings('forgeAt',v);},false);
      }
      if(can('smartRites')&&a.open.length&&!a.chooseRites){
        const choices=[[0,'只补空席'],[1,'按名单顺序调整']];
        if(can('adaptiveRites'))choices.push([2,'随当前进度调整']);
        const style=a.adaptiveRites&&can('adaptiveRites')?2:a.smartRites?1:0;
        select(custom,'style','常仪布置',choices,style,n=>auto({smartRites:n===1,adaptiveRites:n===2}));
        if(style===2)note(main,'preferred','当前顺序　'+M.riteOrder(o).map(id=>C.rites[id].name).join('、'));
      }
      if(can('frontGoal'))select(custom,'frontGoal','首页优先提高',[[0,'随当前阶段'],[1,'单体产量'],[2,'多元产量'],[3,'高阶产量']],a.frontGoal||0,n=>settings('frontGoal',n));
      if(can('writeGap'))integer(custom,'writeGap','最大续写层差，0 不限');
      if(can('stages')){
        const t=x.world.stage,order=a.stages.find(row=>row[0]===t);
        select(custom,'stage'+t,'本阶段优先',[[ -1,'自动'],...M.strategies.map((v,id)=>[id,v]).slice(3)],order?.[1]??-1,n=>{
          const stages=a.stages.filter(r=>r[0]!==t);
          if(n>=0)stages.push([t,n]);
          settings('stages',stages);
        });
      }
      if(can('altSubs')){
        const alt=details(main,'alt','镜外之人 · 候补组合');
        note(alt,'rule','归一 1 万层且已立坛后，达到指定阶数时自动换一次副读，消耗换读次数。需学会对应原理并读完首册。');
        if(x.altUsed)note(alt,'used','本轮已更换副读，不再自动换读。');
        const duo=controls(alt);
        for(let j=0;j<2;j++){
          const ids=all.filter(n=>n!==i&&n!==a.altSubs[1-j]);
          select(duo,'pick'+j,j?'第二副读':'第一副读',[[-1,'留空'],...options(ids)],a.altSubs[j],n=>{
            const pair=a.altSubs.slice();pair[j]=n;settings('altSubs',pair);
          });
        }
        if(a.altSubs.some(n=>n>=0))integer(duo,'swapAt','换读阶位，0 关闭');
        else note(alt,'empty','选好候补副读后才会换读。');
      }
      if(can('fold')){
        const folio=details(main,'folds','合卷读法');
        const F=x.folds.length;
        if(!a.fold&&C.folds[F]&&(o.R>=20||F)){
          const folds=all.map(j=>j<F?x.folds[j]:j===i||j===7?1:0);
          btn(controls(folio,'recommend'),'recommend','按推荐读法安排合卷',()=>confirm('第 '+(F+1)+' 卷起依次选择'+folds.slice(F).map(n=>n?'见证':'研习').join('、')+'。'+
            (a.enabled?'满足条件后自动合卷。':'自动化已暂停，继续后生效。')+'确定吗？','approve',0,{folds}));
        }
        const line=controls(folio);
        all.forEach(n=>toggleButton(line,'folio'+n,sign(n)+(a.folds[n]?' · 见证':' · 研习'),!!a.folds[n],()=>{
          const folds=a.folds.slice();folds[n]=1-folds[n];settings('folds',folds);
        },n<x.folds.length));
      }
      if(!old)return;
      const clear=controls(main,'clear');
      if(a.payer!==-1)btn(clear,'unpinPayment','解除指定消耗'+sign(a.payer),()=>settings('payer',-1));
      if(a.pinned.length)btn(clear,'unlock','解除锁定 · '+a.pinned.map(sign).join('、'),()=>settings('pinned',[]));
      if(a.keepSeat.length)btn(clear,'keepSeat','解除席位保留 · '+a.keepSeat.map(n=>n+1).join('、'),()=>settings('keepSeat',[]));
      if(held)btn(clear,'keep','解除点数预留',()=>confirm('解除所有原理的点数预留？','auto',0,{patch:{keep:all.map(()=> '0')}}));
      if(a.mode)btn(clear,'mode','恢复默认顺序 · 当前'+M.strategies[a.mode],()=>settings('mode',0));
      for(const [key,name,value] of [['leadStop','本命升阶',0],['followStop','追赶',0],['until','暂停升阶的仪式',0],
        ['ritualStop','主仪式',13],['writeStop','续写',0],['highStop','高阶',99]]){
        if(can(key)&&a[key]!==value)btn(clear,key,'恢复'+name+'上限 · 当前 '+a[key],()=>settings(key,value));
      }
    }
    function talentHint(o){
      const {x,i,s}=o,used=id=>x.h.methods.includes(id);
      if(i===5){
        if(!used('crest'))return '在盛时手动研究、举行仪式或合卷一次，解锁自动等候盛时。免费布置常仪不计。';
        if(!M.canTask(o,'wait'))return '开启自动研习、主仪式、常仪或合卷后，可设置自动等候盛时。';
      }
      if(i===1&&!M.has(s,11))return '图鉴收录 50 本书后，可自动照亮新书。';
      if(!M.has(s,2))return '';
      if(i===0&&M.canConfigure(o,'lead')){
        if(!used('return')&&!used('fuse'))return '升阶时手动选过的奖励，才能自动使用。';
        if(!used('return'))return '手动回火一次后，主仪式已半价或已完环时可自动回火。';
      }
      if(i===2&&!used('tribute'))return '手动指定一次供养者后，可自动选择供养。';
      if(i===3&&!used('bury')&&M.canConfigure(o,'lead')&&!M.quest(s,4))return '手动送葬一次后，可指定本轮自动升阶时允许送葬的原理。';
      if(i===4){
        if(!used('mirror'))return '手动指定一次镜像后，可自动选择镜像。';
        if(!used('split'))return '手动与镜像共同支付一次后，可开启自动共同支付。';
        if(!M.canTask(o,'split'))return '开启自动研习、入秘、主仪式、常仪或合卷后，可设置自动共同支付。';
      }
      if(i===6&&M.canTask(o,'enter')&&!used('earlyGate'))return '手动提前入秘一次后，自动入秘也可提前。';
      if(i===7&&!used('edict1')&&!used('edict2'))return '手动颁布过的敕令，才能自动颁布。';
      return '';
    }
    function automation(p,o){
      const {x,s,i,own}=o,a=x.auto,can=key=>M.canConfigure(o,key);
      if(!M.canManage(s,x))return;
      const panel=box(p,'automation','mys-block');
      const active=M.hasTasks(o);
      if(active){
        btn(controls(panel),'enable',a.enabled?'暂停神秘学自动化':'继续自动化',()=>setTask('enabled',!a.enabled),false,!a.enabled);
        if(a.enabled)nextTask(panel,o);
        else note(panel,'pending','自动化已暂停，继续后按当前设置执行。');
      }
      note(panel,'offline','自动化仅在线时执行，离线时照常积累原理点数。');
      taskButtons(p,o,['lead','enter','read','common','ritual','fold','arts'],'修习');
      if(M.taskOn(x,'ritual')&&can('ritualChoice')){
        select(controls(p,'ritualEffect'),'ritualChoice','主仪式加持（两本都已读时）',
          [[0,'每场手选'],[1,blessingEffect[1]],[2,blessingEffect[2]]],a.ritualChoice??0,n=>settings('ritualChoice',n));
        if(!a.ritualChoice)note(p,'ritualHint','两本书都已读时，请到祭坛选择加持并举行。其他自动化照常执行。');
      }
      rankHint(p,o);
      studyHint(p,o);
      if(a.common&&M.canTask(o,'common'))note(p,'riteHint',can('smartRites')?'先补空席，冷却结束后可更换常仪。':'有空席时，自动布置符合条件的常仪。');
      taskButtons(p,o,['light','tribute','bind','split','wait','proclaim','inheritSubs','weak'],'本命与副读');
      const hint=talentHint(o);
      if(hint)note(p,'talentHint',hint);
      if(M.canTask(o,'wait')&&a.wait)note(p,'waitHint','点数足够且未超过书单上限时立即支付。若等到盛时更快，或折后才符合上限，则保留折后所需点数。当前最多等 '+fmt(M.waitLimit(o),2)+' 秒。');
      taskButtons(p,o,worldTasks,'世界书');
      if(can('repeat'))note(p,'repeatHint','重建只到曾达到的阶段。首次创世、进入多元、开启高阶和造盒需手动确认。');
      if(can('sacrifice')&&own.length>1){
        const main=details(p,'burial','本轮允许送葬 · '+(x.sacrifice.map(sign).join('、')||'无'));
        if(main.open){
          note(main,'danger','自动送葬会将所选原理退回Ⅰ阶并清空余额。仅本轮生效。');
          const list=controls(main,'bury');
          for(const n of without(own,3)){
            const ids=toggle(x.sacrifice,n);
            toggleButton(list,'sacrifice'+n,sign(n)+' · '+money(x.stock[n]),x.sacrifice.includes(n),()=>ids.length?
              confirm('允许本轮自动送葬'+ids.map(sign).join('、')+'？送葬后退回Ⅰ阶并清空余额，无法撤销。','sacrifice',0,{ids,confirm:true}):
              act('sacrifice',0,{ids}));
          }
        }
        main.ontoggle=()=>{if(main.open)render();};
      }
      relatedSettings(p,o);
      const slots=M.has(s,3)?[0]:[];
      if(M.has(s,18))slots.push(1);
      if(x.h.boxes.includes(i))slots.push(2+i);
      if(M.has(s,17))C.challenges.forEach((_,n)=>{if(M.quest(s,n))slots.push(10+n);});
      if(!slots.length)return;
      const records=details(p,'saved','跨轮方案与书单');
      records.ontoggle=()=>{if(records.open)render();};
      if(!records.open)return;
      note(records,'notice',(M.has(s,6)?'主线方案可跨本命载入。':'主线方案 1 限同一本命。')+
        '载入后自动化暂停，保留本轮初本设置。副读、真解和秘术仅在立坛前载入。已有秘术锁定时不更换。');
      const source=M.savedSubs(x);
      for(const id of slots){
        const saved=x.plans.find(k=>k.id===id),label=id<2?'主线方案 '+(id+1):id<10?sign(i)+'完整方案':C.challenges[id-10].name;
        const r=row(records,id,label,saved?'来自'+sign(saved.birth)+' · '+saved.ids.filter(n=>x.h.paid.includes(n)).length+' 条可复用，'+saved.ids.filter(n=>!x.h.paid.includes(n)).length+' 条未研究':'空置');
        if(saved&&saved===source){
          const ids=saved.subs.filter((n,k)=>n>=0&&n!==i&&(!k||o.beta));
          note(r.body,'subs',ids.length?'自动沿用副读时，从此方案选取'+ids.map(sign).join('、')+'。':
            saved.subs[1]>=0?'只保存了第二副读。万象归一达到 1 万层并开启加成后，可自动沿用。':
            '自动沿用副读优先使用此方案。此方案未保存副读。');
        }
        btn(r.tools,'save'+id,saved?'更新':'保存',()=>saved?confirm('更新这份方案？','planSave',id):act('planSave',id));
        if(saved&&(id!==0||saved.birth===i||M.has(s,6)))btn(r.tools,'load'+id,'载入并暂停',()=>act('planLoad',id));
      }
      if(M.has(s,23)){
        const count=M.worldPlanChanges(o).length;
        if(count)btn(controls(records,'batch'),'presetAll','同步世界设置 · '+count+' 份本命方案',()=>confirm(
          '将阶段优先顺序、首页目标、续写层差、各卷顺序及高阶和续写上限同步到 '+count+' 份本命方案？'+
          '未指定的阶段和空名单不覆盖原设置。各方案的开关、书单和副读保持不变。','presetAll',0));
        else note(records,'synced',x.plans.some(k=>k.id>=2&&k.id<10)?'本命方案的世界设置已同步。':'保存本命完整方案后，可批量同步世界设置。');
      }
    }
    const firstLayer=M.score(4000);
    const progress=ms=>{
      const q=M.score(ms),gift=M.gift(q),next=ms<4000?[4,1]:M.anchors.find(([s])=>s*1000>ms);
      return {q,next,time:timer(ms),text:fmt(q.layers)+' 层'+(q.n?' · 学派效果 +'+pct(q.g):''),
        universe:'单体、多元和高阶 ×'+fmt(gift.world)+' · 无限盒子 ×'+fmt(gift.box)+(gift.legacy>1?' · 其他体系重建 ×'+fmt(gift.legacy):'')};
    };
    function reading(p,s,x,live){
      const i=x.birth,t=x.unity+x.readMs,v=progress(t),section=el(p,'article','reading','mys-block');
      attr(section,'data-challenge-key','mysticRead');
      const conflict=M.conflict(s);
      head(section,'name','万象归一 · '+title(i));
      note(section,'limits','仅可研读本命初本。研读期间所有体系停产，主线暂停。离线时间计入研读，退出时结算。','mys-copy');
      if(!v.q.n)note(section,'purpose','层数按累计研读时间计算，提高原理和宇宙产量。完成「无边之环」前还可降低研究、入秘、仪式和合卷消耗。');
      note(section,'result',v.time+'　'+(live?'退出后合计　':'已结算　')+v.text,'mys-rate');
      if(v.q.n){
        note(section,'production','原理产量 · 完环前 ×'+fmt(v.q.M)+'，完环后 ×'+fmt(1+.5*Math.log10(v.q.M)));
        note(section,'cost','完环前，研究、入秘、仪式和合卷消耗降低 '+pct(v.q.b)+'。'+(v.q.M<3?'普通重修未达到 37 阶时，原理产量倍率最低为 ×3。':''));
        note(section,'universe',v.universe);
      }
      if(v.next){
        const [at,n]=v.next,prev=at===40?4:M.anchors[M.anchors.indexOf(v.next)-1]?.[0]||0;
        meter(section,'progress',(t/1000-prev)/(at-prev),'下一档进度');
        const item=C.milestones.find(r=>r[0]===n);
        note(section,'goal','再读 '+timer(Math.ceil(at-t/1000)*1000)+' 达到 '+fmt(n)+' 层'+
          (n===1?' · 完环前原理产量 ×'+fmt(firstLayer.M)+'，完环后 ×'+fmt(1+.5*Math.log10(firstLayer.M)):item?' · '+item[1]+'　'+item[2]:''));
      }
      const recorded=t>=3600000?'普通无限转生保留成绩':t>=2220000&&x.unity<2220000?'下 3 次普通无限转生保留成绩':
        t>=4000&&x.unity<4000?'可保留至下次普通无限转生':x.carry?'普通无限转生还可保留 '+x.carry+' 次':'普通无限转生后清除成绩';
      if(v.q.n||x.h.best>=4000)note(section,'carry','历史最高 '+fmt(M.score(x.h.best).layers)+' 层 · '+(M.eternal(s)?'一证永证 · 保留成绩':recorded));
      if(live&&x.unity)note(section,'session','本次已读 '+timer(x.readMs));
      if(conflict)note(section,'conflict','请先退出'+conflict);
      if(!x.boost)note(section,'off','加成已关闭，研读时间和成绩仍会记录。');
      const r=controls(section);
      if(live)btn(r,'readEnd','退出并结算',()=>act('readEnd',x.reading),false,true);
      else{
        btn(r,'read',x.unity?'接续研读':'开始研读',()=>confirm('研读期间所有体系停产，主线暂停。退出时结算。开始研读？','read',i),!!conflict,true);
        toggleButton(r,'boost','归一加成',x.boost,()=>act('boost',+!x.boost));
      }
    }
    function trialPanel(p,s,x){
      const t=M.trial(x),[name,,target,reward]=C.trials[t.index],complete=M.trialGoal(t),ticket=x.ticket;
      const a=el(p,'article','trial','mys-block');
      attr(a,'data-challenge-key','mysticTest'+x.trial);
      note(a,'label','独立世界试验 · '+sign(t.birth)+'　'+timer(t.ms),'mys-kicker');
      head(a,'name',name+(complete?' · 达标待确认':''));
      note(a,'goal',target,'mys-copy');
      note(a,'reward','奖励　'+reward);
      note(a,'freeze','主线暂停。试验中八种原理固定为 37 阶，各产出 2.4 份/秒。');
      note(a,'stocks','N '+fmt(t.n)+'　N² '+fmt(t.b)+'　高阶 N^'+t.order+' · '+fmt(t.h),'mys-rate');
      note(a,'books','世界卷 '+t.books.length+'/8 · 回读 '+t.redone.length+'/8 · 首页 '+(C.world[t.front]?.name||'空置'));
      if(t.index===1)note(a,'dead',t.ms%120000<20000?'停产 · '+fmt(20-t.ms%120000/1000)+' 秒后恢复':'下次停产还有 '+fmt(120-t.ms%120000/1000)+' 秒');
      const tools=controls(a);
      if(complete)btn(tools,'testFinish','确认完成并返回',()=>act('testFinish',t.index,{ticket}),false,true);
      btn(tools,'testPause','暂存并返回主线',()=>act('testPause',t.index,{ticket}));
      if(complete)return;
      const fire=(op,id=0)=>act('testAct',id,{op,ticket});
      const allowed=Array.from({length:19},(_,n)=>n).filter(n=>M.trialAllowed(x,t,n));
      if(M.canDelegate(s,x)&&M.has(s,7)&&allowed.length){
        const pageOK=t.index!==0&&(x.h.worldBooks.length||t.books.length);
        const current=t.queue.filter(n=>allowed.includes(n));
        const queue=(ids,enabled=t.auto,pageAuto=t.pageAuto)=>act('testQueue',0,{ids,enabled,pageAuto:!!(pageOK&&pageAuto),ticket});
        const todo=controls(a,'orders');
        const available=current.length?current:allowed;
        const running=t.auto&&current.length>0;
        toggleButton(todo,'preset','自动重复已完成的操作 · '+(running?'开':'关'),running,()=>queue(available,!running,!running&&pageOK));
        if(running&&pageOK)toggleButton(todo,'pageAuto','自动选择首页 · '+(t.pageAuto?'开':'关'),t.pageAuto,()=>queue(available,true,!t.pageAuto));
        note(a,'help','只重复主线或本项试验中已完成的操作。达标后手动领取奖励。');
      }
      const current=t.stage===1?'multi':t.stage===2?'high':'promote';
      const ok=t.stage===1?t.books.length>=4&&D.cmp(t.n,1000)>=0&&t.stock.every(v=>D.cmp(v,40)>=0):
        t.stage===2?t.redone.includes(0)&&D.cmp(t.b,10)>=0&&t.stock.every(v=>D.cmp(v,60)>=0):D.cmp(t.h,10)>=0&&t.order!=='99';
      btn(controls(a,'level'),'step',t.stage===1?'多元 · 各 40 份':t.stage===2?'高阶 · 各 60 份':'升至 N^'+(Number(t.order)+1),()=>fire(current),!ok,true);
      for(const r of C.world){
        const id=r.id,owned=t.books.includes(id),done=t.redone.includes(id),item=row(p,'trial'+id,
          sign(id)+' · '+r.name,fmt(t.stock[id])+' 份　'+(done?'已回读':owned?r.again+' · '+r.fee+' 份 · '+(id?'至少 N^'+r.order:'N²≥5'):'需 N≥'+r.need+' · '+r.c+' 份'),r.effect);
        if(!owned)btn(item.tools,'study'+id,'研究',()=>fire('world',id),D.cmp(t.n,r.need)<0||D.cmp(t.stock[id],r.c)<0);
        if(owned&&!done)btn(item.tools,'again'+id,'回读',()=>fire('reread',id),(id?Number(t.order)<r.order:D.cmp(t.b,5)<0)||D.cmp(t.stock[id],r.fee)<0);
        if(M.trialPage(t,id))toggleButton(item.tools,'front'+id,'首页',t.front===id,()=>fire('front',t.front===id?-1:id));
      }
    }
    function catalogList(id){
      const section=$(id)?.querySelector('[data-catalog-system-group="神秘学"]');
      if(!section)return null;
      let list=section.querySelector('.mys-list');
      if(!list){
        section.querySelector('.catalog-empty')?.remove();
        list=document.createElement('div');list.className='item-list mys-list';section.append(list);
      }
      return list;
    }
    function renderChallenges(){
      const s=R.getState(),x=M.get(s);
      if(!x&&!$('challenge-list')?.querySelector('.mys-list'))return;
      const list=catalogList('challenge-list');
      draw(list,()=>{
        if(!x||!M.active(s))return;
        if(x.reading)return reading(list,s,x,true);
        if(x.trial>=0)return trialPanel(list,s,x);
        if(x.h.world&&x.birth>=0)reading(list,s,x,false);
        for(const c of C.challenges){
          const playing=s.activeChallenge===c.id,i=C.challenges.indexOf(c);
          const unlocked=M.challengeAllowed(s,c.id),won=M.won(s,i);
          if(!playing&&(!unlocked&&x.h.ritual<1||s.hideCompletedChallenges&&won))continue;
          const item=row(list,c.id,c.name,c.goal,playing?'挑战中 · 中途退出保留进度，无奖励':won?'本轮有效':x.h.won.includes(i)?'历史通关 · 可重做':unlocked?'可挑战':c.gate);
          attr(item.q,'data-challenge-key',c.id);
          note(item.body,'prize',c.rewardDescription+'　通关后超分形 G 进度 +2%。','challenge-prize');
          btn(item.tools,'start'+i,playing?'退出挑战':won?'再次挑战':'开始挑战',()=>playing?ctx.exitChallenge(c.id):ctx.startChallenge(c.id),
            !playing&&!W.Meta.Challenges.challengeStartable(c.id),playing);
        }
        if(!x.h.world||x.birth<0)return;
        const panel=box(list,'tests','mys-block');
        head(panel,'title','世界试验');
        note(panel,'info','试验使用独立资源，期间主线暂停。各项试验可单独暂存，达标后手动领取奖励。');
        select(controls(panel),'origin','试验本命',options(all),visitor,n=>{visitor=n;});
        C.trials.forEach(([name,need,desc,prize],j)=>{
          const done=x.wins.includes(j);
          if(done&&s.hideCompletedChallenges)return;
          const t=x.tests[j],r=row(list,'test'+j,name,desc,done?'本轮有效':!M.qualified(x,j)?need:t?'已暂存 · '+sign(t.birth)+' '+timer(t.ms):x.h.trials.includes(j)?'历史通关 · 可重做':'未完成');
          attr(r.q,'data-challenge-key','mysticTest'+j);
          note(r.body,'prize',prize,'challenge-prize');
          const blocked=!!M.conflict(s)||!M.qualified(x,j)||done;
          if(!done)btn(r.tools,'test'+j,t?'接续试验':'开始试验',()=>act('test',j,{birth:visitor}),blocked);
          if(t)btn(r.tools,'restart'+j,'重新开始',()=>confirm('清除本题暂存，以'+sign(visitor)+'重新开始？','test',j,{birth:visitor,restart:true}),blocked);
        });
      });
    }
    const treasureViews=[];
    function renderTreasures(){
      const s=R.getState(),x=M.get(s),T=W.UI.Treasures;
      if(!x&&!treasureViews.length)return;
      const container=catalogList('treasure-list');
      if(!container)return;
      for(const item of C.treasures){
        const id=item.id;
        let c=treasureViews[id];
        if(!c||c.row.parentNode!==container){
          if(!x)continue;
          c=treasureViews[id]=T.createCard(container,'神秘学',item.name);
        }
        if(!T.showCard(c.row,!x))continue;
        const tracked=x.track===id;
        T.renderCard(c,{count:x.items[id],effect:item.effect,source:item.from,progress:id<8?M.project(x.progress[id]):D.projectBalance(x.progress[id]),
          demand:D.projectBalance(M.need(id,x.items[id])),status:!M.enabled(s)?'暂停':tracked?'追踪中 · 进度 ×2':'自然累计',
          detail:(id<8?'研究时可提供'+tagText(id,1)+'，开启常仪时可补足 1 阶。这两项效果不随件数叠加。':'')+
            '首件需 '+item.price+'，之后每件需求 ×'+item.growth+'。'+(M.has(s,14)?'秘宝收藏家使进度 ×1.5。':'')},ctx.format);
        if(id<8&&M.has(s,15)){
          if(!c.track){
            c.track=document.createElement('button');c.track.type='button';c.track.className='secondary-button';
            c.row.append(c.track);
          }
          ctx.setHiddenIfChanged(c.track,false);prop(c.track,'disabled',!!(locked()||!M.enabled(s)));
          text(c.track,tracked?'取消追踪':'追踪');c.track.onclick=()=>act('track',tracked?-1:id);
        }else if(c.track)ctx.setHiddenIfChanged(c.track,true);
      }
    }
    function render(){
      const s=R.getState(),x=M.get(s);
      if(!x||!M.active(s))return release();
      if(x.birth!==lastBirth){
        lastBirth=x.birth;page=0;tabBook=0;tabSchool=-1;askSheet=sourceBook=spread=-1;legend='';split=false;
        additions=null;admission=-1;aspect=x.birth<0?0:x.birth;sheetIds=[];
      }
      draw(root,()=>{
        if(x.reading)return reading(root,s,x,true);
        if(x.trial>=0)return trialPanel(root,s,x);
        const o=M.context(s);
        if(x.birth<0)return picker(root,o);
        if(page===3&&!x.library||page===4&&o.j<13&&!x.h.world||page===5&&!M.canManage(s,x))page=0;
        opener(root,o);
        const content=box(root,'panel'+page,'mys-content');
        [principles,library,altar,arts,world,automation,catalog][page](content,o);
      });
    }
    function renderActions(){
      const s=R.getState(),x=M.get(s),show=M.active(s)&&!!x;
      ctx.setHiddenIfChanged(daily,!show);
      if(!show)return;
      draw(daily,()=>{
        if(x.reading)return reading(daily,s,x,true);
        if(x.trial>=0){
          const t=M.trial(x);
          note(daily,'trial',C.trials[x.trial][0]+' · '+timer(t.ms)+'　主线暂停，可在挑战页操作。');return;
        }
        if(x.birth<0){note(daily,'hint','在体系页选定初本，开启神秘学。');return;}
        const o=M.context(s);
        head(daily,'title','神秘学 · '+title(x.birth));
        ranksPanel(daily,o,true);
        recentStudy(daily,o);
        const id=C.recipes.find(r=>!M.studyReason(o,r))?.id;
        if(id!=null){
          const r=C.recipes[id],v=payment(o),preview=studyPreview(o,r,v,{reason:''});
          const item=studyCard(daily,'quick',o,r,preview,book(x,r.to)!=='未发现'||M.has(s,12));
          btn(item.tools,'quick-study','研究',()=>act('study',id,v),preview.disabled,!preview.disabled);
        }
      });
    }
    function renderSummary(s){
      const x=M.get(s),show=M.active(s)&&x?.birth>=0;
      ctx.setHiddenIfChanged($('mystic-stock-resource'),!show);
      if(!show)return null;
      const id=x.pin;
      text($('mystic-label'),x.reading?'万象归一':x.trial>=0?'世界试验':sign(id)+' · '+rank(x.r[id]));
      text($('mystic-stock'),x.reading?fmt(M.score(x.unity+x.readMs).layers)+' 层':x.trial>=0?'N^'+M.trial(x).order:money(x.stock[id]));
      text($('mystic-hint'),x.reading?timer(x.unity+x.readMs):x.trial>=0?C.trials[x.trial][0]:
        x.books.length+' 本 · '+(x.ritual===13?'已完环':'待'+C.rituals[x.ritual].name));
      return x;
    }
    function summaryReading(key){
      if(key!=='mystic-stock')return;
      const s=R.getState(),x=M.get(s);
      if(!x||x.birth<0)return;
      if(M.frozen(s))return {title:x.reading?'万象归一':'世界试验',rows:['主线暂停。请在挑战或体系页返回。'],refresh:true};
      const o=M.context(s),rates=M.efficiencies(o);
      const sections=[],rows=[];
      for(const n of [x.pin,...o.own.filter(id=>id!==x.pin)]){
        const name=sign(n)+' '+rank(x.r[n]),ordinary=W.UI.Reading.confirmed('mystic'+n);
        const reserve=W.UI.Reading.confirmed('mysticPrivate'+n);
        rows.push([name,money(x.stock[n])+(ordinary?'　'+ordinary.text:'')]);
        sections.push([name+' · 普通余额',[...(ordinary?.rows||[]),
          ['分配前预计产量','+'+fmt(M.product(M.U(x.r[n]),rates[n]))+'/秒']]]);
        if(reserve||x.world.private[n]!=='0')sections.push([name+' · 专用余额',[
          ['持有',money(x.world.private[n])],...(reserve?.rows||[]),'仅用于对应原理的升阶和续写。']]);
      }
      return {title:'神秘学 · '+title(x.birth),rows,sections,
        resources:['joules','power'],sources:['mysticjoules','mysticpower'],refresh:true};
    }
    function release(){
      if(root?.childElementCount){root.replaceChildren();slots.delete(root);}
      if(daily?.childElementCount&&!M.active(R.getState())){daily.replaceChildren();slots.delete(daily);daily.hidden=true;}
      lastBirth=-2;
    }
    function showGoal(tab=0){
      const before=page;page=tab;render();
      return ()=>{page=before;if(root.childElementCount)render();};
    }
    return {render,release,showGoal,renderActions,renderChallenges,renderTreasures,renderSummary,summaryReading,setAutomation:setTask};
  }
  W.UI.Mystic=Object.freeze({create});
}(window.WIS));
