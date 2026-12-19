(function defineScienceActions(W){
  'use strict';
  const B=W.Core.BigNum,C=W.Cultivation.ScienceConfig,D=W.Cultivation.ScienceEconomy,M=W.Cultivation.ScienceModel;
  const {get,active,level,has,won}=M;
  const keys=x=>Object.keys(x.tech).filter(k=>/^[GMP]/.test(k));
  const cost=(s,x,k)=>D.cost(x,k,s.activeChallenge==='sciHeat');
  const need=(i,n)=>{
    if(i===1)return B.mul(80,B.pow(1+n/4,1.5));
    if(i===5||i===10)return B.mul(i===5?600:1500,B.pow(1+n/4,2));
    const base=[600,0,'1e44',200,'1e20',0,'1e10','1e9','1e10','1e6'];
    return B.mul(base[i],B.pow([100,0,1e7,100,1000,0,1e8,1e8,1000,40][i],n));
  };
  function drop(s,x,inputs,prior=x){
    const eligible=Object.keys(inputs).map(Number).filter(i=>prior.tech[C.relics[i][1]]&&B.gt(inputs[i],0));
    if(!eligible.length)return;
    const min=Math.min(...eligible.map(i=>prior.stock[i]));
    const lowest=eligible.filter(i=>prior.stock[i]===min);
    const t=prior.tech,T=W.Meta.Treasures;
    const focus=t.P05&&prior.focus===-2?(lowest.includes(prior.lastFocus)?prior.lastFocus:lowest[0]):prior.focus;
    x.lastFocus=focus;
    const factor=B.mul(T.getTreasureChanceMultiplier(s),W.Meta.Achievements.otherShoreMultiplier(s));
    const award=Number(T.getTreasureAwardMultiplier(s));
    if(!Number.isSafeInteger(award)||award<1)throw Error('科幻宝物发放数量无效');
    const metal=D.effective(prior,9);
    for(const i of eligible){
      const spice=t.P05&&eligible.includes(focus)?(focus===i?2:.8):1;
      const mult=(t.P06?1.5:1)*(i===9?1:1+.03*metal)*spice*(t.P08&&lowest.includes(i)?1.5:1)*
        (won(s,2)?1.25:1)*(t.M20&&(i===5||i===10)?1.25:1);
      const credit=B.mul(inputs[i],B.mul(factor,mult));
      if(i===10)x.signal=String(B.add(x.signal,credit));
      let p=B.add(x.progress[i],credit),count=0;
      while(B.gte(p,need(i,x.stock[i]))){
        p=B.sub(p,need(i,x.stock[i]));
        x.stock[i]+=award;
        if(t.M05&&++x.copies[i]===5){x.copies[i]=0;x.stock[i]++;}
        if(++count>4096||!Number.isSafeInteger(x.stock[i]))throw Error('科幻宝物结算超过单段容量');
      }
      x.progress[i]=String(p);
    }
  }
  function train(s,gain){
    if(!active(s))return;
    const x=get(s),A=W.Core.Amount,q=A?.isAmount(gain)?A.project(gain):gain;
    drop(s,x,{1:x.locks,2:q});
    const reached=v=>A?.isAmount(gain)?A.compare(gain,v)>=0:B.gte(q,v);
    if(reached('1e20'))x.trained=true;
    if(x.tech.G06)x.locks=Math.max(x.locks,['1e4','1e8','1e16','1e32'].filter(reached).length);
    if(x.tech.P03){x.skill=x.age-x.lastTrain>60?1:Math.min(5,x.skill+1);x.lastTrain=x.age;}
    M.record(s,x);
  }
  function reason(s,x,id){
    if(!Object.prototype.hasOwnProperty.call(C.byId,id))return '无此项目';
    const [, ,deps,max]=C.byId[id],l=level(x),ch=s.activeChallenge,t=x.tech;
    if(t[id]>=max)return '已满级';
    if(id==='T1'||id==='T2'){
      if(ch==='sciHeat')return '热寂禁用';
      if(l<(id==='T1'?2n:3000000n))return id==='T1'?'需上限器 2 级':'需上限器 300 万级';
    }
    if(/^[GMP]/.test(id)){
      if(ch==='sciAnswer'&&id[0]!=='P'||ch==='sciRevolt'&&id[0]==='M'&&!['M01','M03'].includes(id))return '挑战禁用';
      if(ch==='sciEmpire'&&!t[id]&&keys(x).length>=8)return '名额已满';
      if(l<(id[0]==='P'?12n:1n))return id[0]==='P'?'需上限器 12 级':'需首次扩容';
    }
    if(id==='G02'&&l>=29n)return '已停售';
    if(id==='P04'&&!M.normal(s))return '需完成普通挑战';
    if(id==='P07'&&!C.challengeMap[ch])return '限科幻挑战';
    if(id==='P10'&&!M.victories(s))return '需科幻首胜';
    if(id==='P18'&&M.victories(s)!==6)return '需通关六项';
    if(id[0]==='U'&&![x.universe>=1,x.universe>=2,W.Meta.HighMultiverse.active(s),x.universe===3][id[1]])return '待宇宙突破';
    const missing=deps.filter(k=>!t[k]);
    return missing.length?'需 '+missing.join('、'):'';
  }
  const release=x=>{x.reserved='0';x.funds={};};
  function pay(x,fee){
    if(D.cmp(x.token,fee)<0)return false;
    x.token=D.sub(x.token,fee);
    if(D.cmp(x.token,x.reserved)<0){x.reserved=x.token;x.funds={};}
    return true;
  }
  function research(s,x,id){
    if(reason(s,x,id)||!pay(x,D.price(x,id)))return false;
    x.tech[id]=(x.tech[id]||0)+1;
    return true;
  }
  function order(s,x,future=false){
    const p=x.prefs,t=x.tech;
    const allowed=p.selected.filter(k=>{
      const why=reason(s,x,k);
      return future ? why&&!['已满级','已停售','挑战禁用','热寂禁用','名额已满','无此项目'].includes(why) : !why;
    });
    const score=k=>{
      if(p.mode===1&&/^[MT]/.test(k))return -1;
      if(p.mode===2&&k[0]==='G'){
        const i=M.early.findIndex(([a],j)=>level(x)>=D.integer(a)&&!x.early[j]);
        if(i>=0){
          const [j,v]=M.generators(s,x),[,a,b]=M.early[i];
          if(k===(B.lt(B.div(j,a),B.div(v,b))?'G03':'G04'))return -2;
        }
        return -1;
      }
      if(p.mode===3&&k[0]==='P')return C.relics.some((r,i)=>r[1]===k&&!x.stock[i])?-2:-1;
      if(p.mode===4&&p.priority.includes(k))return p.priority.indexOf(k)-p.priority.length;
      return 0;
    };
    const list=allowed.map(k=>({id:k,score:score(k),cost:D.price(x,k),index:C.research.indexOf(C.byId[k])}));
    return list.sort((a,b)=>a.score-b.score||D.cmp(a.cost,b.cost)||a.index-b.index).slice(0,1+(t.M06||0));
  }
  function allocate(s,x,income){
    const p=x.prefs;
    if(!has(s,2)||!p.auto.research){release(x);return;}
    x.reserved=D.add(x.reserved,D.mul(income,p.ratio/100));
    for(let round=0;round<C.research.length*3;round++){
      const targets=order(s,x);
      if(!targets.length){
        const future=x.tech.M09&&order(s,x,true)[0]?.id;
        const keep=future&&x.tech.M09?D.mul(D.price(x,future),x.tech.M09*.25):'0';
        if(D.cmp(x.reserved,keep)>0)x.reserved=keep;
        x.funds={};return;
      }
      let remaining=x.reserved;
      const funds={};
      for(const {id} of targets){
        funds[id]=x.funds[id]||'0';
        remaining=D.sub(remaining,funds[id]);
      }
      const n=targets.length;
      const share=n===3?String(BigInt(remaining.split('.')[0])/3n):D.mul(remaining,1/n);
      for(const {id} of targets)funds[id]=D.add(funds[id],share);
      x.funds=funds;
      const hit=targets.find(v=>D.cmp(funds[v.id],v.cost)>=0);
      if(!hit)return;
      x.reserved=D.sub(x.reserved,hit.cost);delete funds[hit.id];
      if(!research(s,x,hit.id))throw Error('研发报价已经变化');
    }
  }
  function expand(x,inputs){
    if(BigInt(x.acc)!==D.cap(x))return false;
    const n=level(x)+1n;
    if(n<30n&&x.tech.G02&&x.acc===x.joules&&x.acc===x.power)x.seeds=Math.min(20,x.seeds+1);
    x.limit=String(n);
    for(const k of M.devices){
      x.old[k]=x[k];
      if(n<(k==='acc'?50n:30n))x[k]='1';
    }
    inputs[3]++;
    for(const v of x.prefs.stages)if(BigInt(v.limit)===n){x.funds={};x.prefs.mode=v.mode;x.prefs.ratio=v.ratio;}
    return true;
  }
  const counters=()=>({0:0,3:0,4:'0',9:0});
  const full=(x,k)=>BigInt(x[k])>=(k==='acc'?D.cap(x):BigInt(x.acc));
  function buy(s,x,k,inputs,manual){
    if(full(x,k))return false;
    const fee=cost(s,x,k);
    if(!manual&&D.cmp(D.sub(x.token,x.reserved),fee)<0||!pay(x,fee))return false;
    x[k]=String(BigInt(x[k])+1n);
    if(k==='joules')inputs[0]++;
    if(k==='acc'){if(level(x)>=20000n&&s.activeChallenge!=='sciHeat')inputs[9]++;}
    else if(x.tech.T1===3)inputs[4]=D.add(inputs[4],fee);
    return true;
  }
  // From limit 50 on, expansion keeps all three levels. Between two caps
  // each paid row has the same order: accumulator, joule, power. Aggregate
  // only complete rows. Leave partial rows for the ordinary buyer below.
  function buyRows(s,x,inputs,remaining){
    const first=BigInt(x.acc),end=D.cap(x);
    const available=BigInt(D.sub(x.token,x.reserved).split('.')[0]);
    const heat=s.activeChallenge==='sciHeat';
    let total=0n,generators=0n,n=first;
    const quote={...x};
    while(n<end&&n-first<remaining){
      quote.acc=quote.joules=quote.power=String(n);
      const acc=D.cost(quote,'acc',heat);
      if(total+acc>available)break;
      const pair=D.cost(quote,'joules',heat)+D.cost(quote,'power',heat);
      if(total+acc+pair>available)break;
      total+=acc+pair;generators+=pair;n++;
    }
    const count=Number(n-first);
    if(count){
      if(!pay(x,total))throw Error('设备批购余额发生变化');
      x.acc=x.joules=x.power=String(n);
      inputs[0]+=count;
      if(level(x)>=20000n&&!heat)inputs[9]+=count;
      if(x.tech.T1===3)inputs[4]=D.add(inputs[4],generators);
    }
    return count;
  }
  function automate(s,x,inputs){
    const a=x.prefs.auto;
    if(a.foil&&x.tech.M14&&x.tech.T1===3&&x.tech.T2===2){
      const open=M.tokenRate(s,x,true),closed=M.tokenRate(s,x,false);
      if(!B.eq(open,closed))x.foil=B.gt(open,closed);
    }
    // Work is bounded per settlement, not by converting asset quantities
    // to Number. Crossing a cap always re-enters expand before repricing.
    const sync=a.joules&&a.power&&a.acc;
    let rows=BigInt(x.acc)<1000000000n?1024:96;
    for(let step=0;step<512;step++){
      const l=level(x);
      if(l>=50n&&sync&&x.acc===x.joules&&x.acc===x.power&&!full(x,'acc')){
        const count=buyRows(s,x,inputs,BigInt(rows));
        rows-=count;
        if(rows===0)break;
        if(count)continue;
      }
      const missing=['joules','power'].find(k=>a[k]&&l>=5n&&!full(x,k));
      if(missing){if(!buy(s,x,missing,inputs,false))break;}
      else if(full(x,'acc')){
        if(!a.expand||l<10n||a.wait&&!(full(x,'joules')&&full(x,'power')))break;
        expand(x,inputs);
      }else if(l<6n||!a.acc||!buy(s,x,'acc',inputs,false))break;
    }
  }
  function refresh(s,x){
    if(level(x)>=10n**16n){
      const [j,p]=M.generators(s,x);
      M.early.forEach(([a,b,c],i)=>{if(level(x)>=D.integer(a)&&B.gte(j,b)&&B.gte(p,c))x.early[i]=true;});
    }
    M.record(s,x);
  }
  function configure(x,k,v){
    const p=x.prefs;
    if(Object.prototype.hasOwnProperty.call(p.auto,k))p.auto[k]=!p.auto[k];
    else if(k==='mode'&&M.modes[v])p.mode=v;
    else if(k==='ratio'&&Number.isInteger(v)&&v>=0&&v<=100)p.ratio=v;
    else if(k==='selected'&&Object.prototype.hasOwnProperty.call(C.byId,v)){
      p.selected=p.selected.includes(v)?p.selected.filter(a=>a!==v):[...p.selected,v];
    }else if(k==='priority'&&Object.prototype.hasOwnProperty.call(C.byId,v)){
      p.priority=[v,...p.priority.filter(a=>a!==v)];p.mode=4;
    }else if(k==='stage'&&level(x)>=30000000000n&&typeof v==='string'&&/^\d{1,180}$/.test(v)&&BigInt(v)>level(x)&&p.stages.length<24){
      p.stages=p.stages.filter(a=>a.limit!==D.decimal(v));
      p.stages.push({limit:D.decimal(v),ratio:p.ratio,mode:p.mode});
      p.stages.sort((a,b)=>D.cmp(a.limit,b.limit));
    }else if(k==='clearStages')p.stages=[];
    else return false;
    if(!p.auto.research)release(x);
    else if(['mode','priority','selected'].includes(k))x.funds={};
    return true;
  }
  function perform(s,op,k,v){
    W.Core.Runtime.assertMutable();
    if(!active(s))return false;
    // Filtering is independent of research automation and never releases a budget.
    if(op==='set'&&k==='hideCompleted'){
      if(typeof v!=='boolean')return false;
      const current=get(s);
      current.prefs={...current.prefs,hideCompleted:v};
      return true;
    }
    const x=JSON.parse(JSON.stringify(get(s))),t=x.tech,inputs=counters();
    let ok=false;
    switch(op){
      case 'buy':{
        if(!M.devices.includes(k))break;
        const count=v===true?D.batchSize(x,k):1;
        for(let n=0;n<count&&buy(s,x,k,inputs,true);n++)ok=true;
        break;
      }
      case 'expand':ok=expand(x,inputs);break;
      case 'research':ok=research(s,x,k);break;
      case 'sign':
        if(k===true&&!x.remaining&&pay(x,'1')){x.remaining=2592000;if(x.history.signed===undefined)x.history.signed=x.elapsed;ok=true;}
        break;
      case 'seed':
        if(level(x)>=29n&&t.G10&&x.seeds<10&&pay(x,500000000000000n*2n**BigInt(x.replanted))){x.replanted++;x.seeds++;ok=true;}break;
      case 'switch':
        if(k==='ignite'&&t.M12||k==='foil'&&t.M14&&t.T1===3&&t.T2===2||k==='overclock'&&s.activeChallenge==='sciHeat'){
          x[k]=!x[k];if(k==='foil')x.prefs.auto.foil=false;ok=true;
        }else if(k==='drive'&&t.M13){x.drive=(x.drive+1)%(t.M13+1);ok=true;}
        else if(k==='focus'&&t.P05&&Number.isInteger(v)&&v>=-2&&v<=10&&(v<0||t[C.relics[v][1]])){x.focus=v;ok=true;}
        break;
      case 'set':if(has(s,2)||['acc','joules','power','expand','wait'].includes(k))ok=configure(x,k,v);break;
      case 'universe':ok=W.Cultivation.ScienceUniverse.breakthrough(s,x);break;
    }
    if(!ok)return false;
    drop(s,x,inputs);M.validate(x);
    s.cultivation.systems.science=x;
    refresh(s,x);W.Core.Effects.invalidate();return true;
  }
  function snapshot(s){
    if(!active(s))return null;
    const x=get(s),[j,p]=M.generators(s,x);
    const share=(v,values)=>B.gt(v,0)?B.div(v,B.max(v,values.reduce((a,b)=>B.add(a,b),B.ZERO))):B.ZERO;
    const S=W.Power.ScaleLogic;
    return {rate:M.tokenRate(s,x),j:share(j,S.jSourceGains()),p:share(p,S.currentAutomaticPowerSourceGains())};
  }
  function settle(s,unit){
    const {seconds,science,plan}=unit,x=get(s);
    if(!x)return;
    let produced;
    x.elapsed+=seconds;
    if(science&&active(s)){
      const prior={...x,tech:{...x.tech},stock:x.stock.slice()},inputs=counters();
      const gain=D.mul(D.mul(science.rate,seconds),unit.productionFactor||1);
      produced=gain;
      x.age+=seconds;x.token=D.add(x.token,gain);
      inputs[6]=B.mul(plan.gains.joules,science.j);
      inputs[7]=B.mul(plan.gains.power,science.p);
      x.fed=String(B.add(x.fed,inputs[7]));
      inputs[8]=gain;inputs[5]=x.foil?seconds:0;inputs[10]=x.tech.T2&&B.gt(gain,0)?seconds:0;
      allocate(s,x,gain);automate(s,x,inputs);drop(s,x,inputs,prior);refresh(s,x);
    }
    if(x.remaining){
      if(seconds>x.remaining+1e-8)throw Error('终末契约需按到期时间分段');
      if(x.remaining-seconds<=1e-9)W.Cultivation.ScienceUniverse.liquidate(s,seconds);
      else x.remaining-=seconds;
    }
    W.Core.Effects.invalidate();
    // Report gross production before the research and equipment debits.
    return produced;
  }
  W.Cultivation.Science=Object.freeze({...M,reason,need,order,cost,perform,train,snapshot,settle});
}(window.WIS));
