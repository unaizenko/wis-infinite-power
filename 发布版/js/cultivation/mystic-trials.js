(function defineMysticTrials(W){
  'use strict';
  const C=W.Cultivation.MysticConfig,M=W.Cultivation.Mystic,D=W.Cultivation.ScienceEconomy;
  const {BigNum:B}=W.Core,{idx,arr,get,grant}=M;
  function conflict(s){
    if(s.activeChallenge)return W.Meta.Challenges.get(s.activeChallenge)?.name||'其他挑战';
    if(s.meta.infinity.daluoPath&&!M.daluoMystic(s))return '大罗兼修';
    if(s.meta.infinity.ringChallengeActive)return '圆环之理';
    if(s.cultivation.systems.science?.remaining)return '轮回之终末契约';
    if(s.cultivation.systems.science?.trial)return '现实挑战';
    if(W.Cultivation.ScienceReplay?.isolated(s))return '文明重演';
    if(W.Cultivation.Adventurer?.inHeart(s))return '高贵的心灵';
    return '';
  }
  function resetBlock(s){
    const x=get(s);
    return x?.reading?'请先退出并结算「万象归一」。':x?.trial>=0?'请先暂存或完成世界试验。':'';
  }
  const qualified=(x,j)=>!!x&&[x.h.world>=1,x.h.world>=2,x.h.order>=10,x.h.order>=60][j]===true;
  const trial=x=>x.tests[x.trial];
  function newTrial(index,birth){
    // All eight principles stay at 37. Their private balances are denominated
    // in U(37), so every receipt is an exact finite decimal.
    return {index,birth,ms:0,remainder:0,stock:arr('0'),n:'0',b:'0',h:'0',stage:1,order:'1',layers:arr(),
      echo:'0',orderClock:0,books:[],redone:[],front:-1,auto:false,queue:[],recorded:[],pageAuto:false};
  }
  function trialGoal(t){
    if(!t)return false;
    const order=Number(t.order);
    return [t.stage>=2,order>=9,order>=25&&t.redone.length>=5,
      order>=99&&D.cmp(t.h,10)>=0&&t.redone.length===8&&t.stock.every(v=>D.cmp(v,240)>=0)][t.index];
  }
  function trialPage(t,id){
    return t.index!==0&&t.books.includes(id)&&(t.index!==2||id===t.birth);
  }
  function trialAction(t,kind,id){
    const k=Number(t.order),book=C.world[id];
    const canAll=n=>t.stock.every(v=>D.cmp(v,n)>=0);
    const payAll=n=>{t.stock=t.stock.map(v=>D.sub(v,n));};
    if(kind==='world'&&idx(id)&&!t.books.includes(id)&&D.cmp(t.n,book.need)>=0&&D.cmp(t.stock[id],book.c)>=0){
      t.stock[id]=D.sub(t.stock[id],book.c);t.books.push(id);
    }else if(kind==='front'&&t.front!==id&&(id===-1||trialPage(t,id))){
      t.front=id;
    }else if(kind==='multi'&&k===1&&D.cmp(t.n,1000)>=0&&t.books.length>=4&&canAll(40)){
      payAll(40);t.order='2';t.stage=2;
    }else if(kind==='reread'&&idx(id)&&k>=2&&t.books.includes(id)&&!t.redone.includes(id)&&
      (id?k>=book.order:D.cmp(t.b,5)>=0)&&D.cmp(t.stock[id],book.fee)>=0){
      t.stock[id]=D.sub(t.stock[id],book.fee);t.redone.push(id);
    }else if(kind==='high'&&k===2&&t.redone.includes(0)&&D.cmp(t.b,10)>=0&&canAll(60)){
      payAll(60);t.stage=3;t.order='3';W.Core.IncomePool?.clear(t,'h');t.h=D.decimal(B.pow(t.b,1/3));
    }else if(kind==='promote'&&k>=3&&k<99&&D.cmp(t.h,10)>=0){
      t.order=String(k+1);W.Core.IncomePool?.clear(t,'h');t.h=D.decimal(B.pow(t.h,1/(k+1)));t.orderClock=0;t.echo='0';
    }else return false;
    return true;
  }
  // The trial ledger is independent. A preset only repeats actions previously
  // completed on the main path or recorded by hand in this trial.
  function trialAllowed(x,t,n){
    if(!x||!idx(n,19))return false;
    const h=x.h;
    if(t.recorded.includes(n))return true;
    if(n<8)return h.worldBooks.includes(n);
    if(n<16)return h.redone.includes(n-8);
    return n===16?h.world>=2:n===17?h.world>=3:h.order>=4;
  }
  function trialAuto(t,x){
    if(!t.auto||!x||trialGoal(t))return;
    for(const n of t.queue){
      if(!trialAllowed(x,t,n))continue;
      if(n<8)trialAction(t,'world',n);
      else if(n<16)trialAction(t,'reread',n-8);
      else if(n===16)trialAction(t,'multi',0);
      else if(n===17)trialAction(t,'high',0);
      else if(n===18&&Number(t.order)<[2,9,25,99][t.index])trialAction(t,'promote',0);
    }
    if(t.pageAuto&&t.index!==0){
      const picks=t.stage===1?[0,2,4]:t.stage===2?[1,2,4]:
        [D.cmp(t.h,5)<0?3:-1,Number(t.order)%2?-1:5,t.redone.length>6?7:6,6,4];
      const next=t.index===2?t.birth:picks.find(n=>trialPage(t,n));
      if(trialPage(t,next))t.front=next;
    }
  }
  function advanceTrial(t,ms,offline=false,pricing=null,x=null){
    if(trialGoal(t))return;
    if(ms<=0||ms>100||!Number.isSafeInteger(ms))throw Error('世界试验须按固定拍结算');
    const dt=ms/1000,amount=ms===100?'0.24':D.mul(2.4,dt);
    const pool=W.Core.IncomePool,opening=t.stock[0],raw=D.add(opening,amount),credited=D.credited(opening,raw);
    for(let i=0;i<8;i++){
      const key='stock'+i;
      t.stock[i]=t.stock[i]===opening&&credited===raw&&!t.incomePool?.[key]
        ?credited:pool.decimal(t,key,t.stock[i],amount);
    }
    if(t.index!==1||t.ms%120000>=20000){
      const special=t.index===3||!t.redone.includes(t.birth)?-1:t.birth;
      const [n,b,h]=M.worldBase(t,t.birth,B.BN(t.n),B.BN(t.b),B.BN(t.h),1/3,special,-1,true,false,pricing);
      t.n=pool.decimal(t,'n',t.n,D.mul(n,dt));
      if(t.stage>=2)t.b=pool.decimal(t,'b',t.b,D.mul(b,dt));
      if(t.stage>=3){
        const before=t.h;
        t.h=pool.decimal(t,'h',before,D.mul(h,dt));
        if(special===5&&t.index!==1)t.echo=D.add(t.echo,D.sub(t.h,before));
      }
    }
    if(t.stage>=3){
      t.orderClock+=ms;
      if(t.orderClock>=30000){
        t.h=pool.decimal(t,'h',t.h,M.moneyMin('0.65',D.mul(.18,t.echo)));t.echo='0';t.orderClock%=30000;
      }
    }
    t.ms+=ms;if(!offline)trialAuto(t,x);
  }
  function advanceFrozen(s,ms,offline=false,pricing=null){
    const x=get(s);
    if(!x||!M.frozen(s)||!Number.isSafeInteger(ms)||ms<0)return false;
    if(x.reading){
      if(!Number.isSafeInteger(x.unity+x.readMs+ms))throw Error('研读时长超出可保存范围');
      x.readMs+=ms;
    }else advanceTrial(trial(x),ms,offline,pricing,M.canDelegate(s,x)&&M.has(s,7)?x:null);
    return true;
  }
  function specialAction(s,kind,id,v={}){
    const x=get(s);
    if(!x||!M.active(s)||!idx(x.birth))return false;
    if(x.reading){
      if(kind!=='readEnd'||id!==x.reading)return false;
      if(!M.settleReading(x,M.eternal(s)))return false;
      M.check(s);return true;
    }
    if(x.trial>=0){
      const t=trial(x);
      // Direct callers can pause an unfinished trial with its index alone.
      // A submitted ticket must match even for a pause. Payments, edits and
      // the completed checkpoint always require the current visit's ticket.
      if(v.ticket!==x.ticket&&(kind!=='testPause'||v.ticket!=null||trialGoal(t)))return false;
      if(kind==='testPause'||kind==='testFinish'){
        if(id!==x.trial)return false;
        if(kind==='testFinish'){
          if(!trialGoal(t))return false;
          grant(x.h.trials,id);grant(x.wins,id);x.tests[id]=null;
        }
        x.trial=-1;return true;
      }
      if(trialGoal(t))return false;
      if(kind==='testQueue'){
        if(!M.canDelegate(s,x)||!M.has(s,7)||!Array.isArray(v.ids)||v.ids.length>19||
           v.enabled===true&&v.ids.length===0||new Set(v.ids).size!==v.ids.length||v.ids.some(n=>!trialAllowed(x,t,n))||
           v.pageAuto&&(t.index===0||!x.h.worldBooks.length&&!t.books.length))return false;
        t.queue=v.ids.slice();t.auto=v.enabled===true;t.pageAuto=v.pageAuto===true;
        x.h.trialPlans[t.index]={ids:t.queue.slice(),pageAuto:t.pageAuto,recorded:t.recorded.slice()};
        return true;
      }
      if(kind!=='testAct'||!trialAction(t,v.op,id))return false;
      const n=v.op==='world'?id:v.op==='reread'?8+id:v.op==='multi'?16:v.op==='high'?17:v.op==='promote'?18:-1;
      if(n>=0){
        grant(t.recorded,n);
        const old=x.h.trialPlans[t.index];
        x.h.trialPlans[t.index]={ids:old?.ids||[],pageAuto:!!old?.pageAuto,recorded:t.recorded.slice()};
      }
      return true;
    }
    if(conflict(s)||M.frozen(s))return false;
    if(kind==='read'&&x.h.world>=1&&id===x.birth){
      x.reading=++x.ticket;x.readMs=0;grant(x.h.stories,id);return true;
    }
    if(kind==='test'&&idx(id,4)&&qualified(x,id)&&!x.wins.includes(id)){
      if(v.birth!=null&&!idx(v.birth))return false;
      if(!x.tests[id]||v.restart===true){
        const fresh=newTrial(id,v.birth??x.birth);
        fresh.recorded=(x.h.trialPlans[id]?.recorded||x.tests[id]?.recorded||[]).slice();
        x.tests[id]=fresh;
      }
      x.trial=id;x.ticket++;return true;
    }
    return false;
  }
  Object.assign(M,{conflict,resetBlock,qualified,trial,newTrial,trialGoal,trialPage,trialAction,trialAllowed,advanceTrial,advanceFrozen,specialAction});
}(window.WIS));
