(function defineScienceActions(W){
  'use strict';
  const B=W.Core.BigNum,C=W.Cultivation.ScienceConfig,D=W.Cultivation.ScienceEconomy,M=W.Cultivation.ScienceModel;
  const Replay=W.Cultivation.ScienceReplay;
  const {get,active,level,has,won}=M;
  const Reality=W.Cultivation.Reality;
  const keys=x=>Object.keys(x.tech).filter(k=>/^[GMP]/.test(k));
  const cost=(s,x,k)=>D.cost(x,k,s.activeChallenge==='sciHeat',null,s);
  const need=(i,n)=>{
    if(i===1)return B.mul(80,B.pow(1+n/4,1.5));
    if(i===5||i===10)return B.mul(i===5?600:1500,B.pow(1+n/4,2));
    const base=[600,0,'1e44',200,'1e20',0,'1e10','1e9','1e10','1e6'];
    return B.mul(base[i],B.pow([100,0,1e7,100,1000,0,1e8,1e8,1000,40][i],n));
  };
  function relicCredits(s,x,inputs,prior){
    const eligible=Object.keys(inputs).map(Number).filter(i=>prior.tech[C.relics[i][1]]&&B.gt(inputs[i],0));
    if(!eligible.length)return;
    const min=Math.min(...eligible.map(i=>prior.stock[i]));
    const lowest=eligible.filter(i=>prior.stock[i]===min);
    const t=prior.tech,T=W.Meta.Treasures;
    const focus=t.P05&&prior.focus===-2?(lowest.includes(prior.lastFocus)?prior.lastFocus:lowest[0]):prior.focus;
    const credits=[];
    const factor=B.mul(T.getTreasureChanceMultiplier(s),W.Meta.Achievements.otherShoreMultiplier(s));
    const metal=D.effective(prior,9);
    for(const i of eligible){
      const spice=t.P05&&eligible.includes(focus)?(focus===i?2:.8):1;
      const mult=(has(s,8)?1.1:1)*(i>=6&&has(s,1)?1.05:1)*Reality.progress(s,prior)*(t.P06?1.5:1)*(i===9?1:1+.03*metal)*spice*(t.P08&&lowest.includes(i)?1.5:1)*
        (won(s,2)?1.25:1)*(t.M20&&(i===5||i===10)?1.25:1);
      const seek=won(s,2)&&x.discovery===i&&!x.stock[i];
      credits.push([i,B.mul(inputs[i],B.mul(factor,seek?mult*1.25:mult)),seek]);
    }
    return {credits,focus};
  }
  function signalRate(s,x){
    if(!x.tech.P14||!x.tech.T2||!B.gt(M.tokenRate(s,x),0))return B.ZERO;
    const [j,p]=M.generators(s,x);
    const inputs={5:x.foil?1:0,6:j,7:p,8:1,10:1};
    return relicCredits(s,x,inputs,x).credits.find(([i])=>i===10)[1];
  }
  function drop(s,x,inputs,prior=x){
    const result=relicCredits(s,x,inputs,prior);
    if(!result)return;
    x.lastFocus=result.focus;
    const award=Number(W.Meta.Treasures.getTreasureAwardMultiplier(s));
    if(!Number.isSafeInteger(award)||award<1)throw Error('科幻宝物发放数量无效');
    for(const [i,credit,seek] of result.credits){
      if(s.activeChallenge==='sciEmpire'){
        if(x.empire==null)x.empire=Array(11).fill('0');
        x.empire[i]=String(B.min(need(i,0),B.add(x.empire[i],credit)));
      }
      if(i===10)x.signal=String(B.add(x.signal,credit));
      let p=B.add(x.progress[i],credit),count=0;
      let fee;
      while(B.gte(p,fee=need(i,x.stock[i]))){
        const next=B.sub(p,fee),n=D.dropCount(p,next,need,i,x.stock[i],award);
        p=next;
        x.stock[i]+=n*award+Reality.extra(s,x,i,n*award);
        if(prior.tech.M05){
          const copies=x.copies[i]+n;
          x.copies[i]=copies%5;
          x.stock[i]+=Math.floor(copies/5);
        }
        if(++count>4096||!Number.isSafeInteger(x.stock[i]))throw Error('科幻宝物结算超过单段容量');
      }
      if(seek&&x.stock[i])x.discovery=-1;
      x.progress[i]=String(p);
    }
  }
  function train(s,gain){
    if(!active(s)||Replay.isolated(s))return;
    const x=get(s),A=W.Core.Amount,q=A?.isAmount(gain)?A.project(gain):gain;
    drop(s,x,{1:x.locks,2:q});
    const reached=v=>A?.isAmount(gain)?A.compare(gain,v)>=0:B.gte(q,v);
    if(s.activeChallenge==='sciForest'&&reached(C.forestTarget))x.forestTrained=true;
    if(reached('1e20'))x.trained=true;
    if(x.tech.G06)x.locks=Math.max(x.locks,['1e4','1e8','1e16','1e32'].filter(reached).length);
    if(x.tech.P03){x.skill=x.age-x.lastTrain>(won(s,3)?120:60)?1:Math.min(5,x.skill+1);x.lastTrain=x.age;}
    M.record(s,x);
  }
  function reason(s,x,id){
    if(!Object.prototype.hasOwnProperty.call(C.byId,id))return '无此项目';
    const [, ,deps,max]=C.byId[id],l=level(x),ch=s.activeChallenge,t=x.tech;
    if(x.ceiling&&!M.known(x,id))return '重演仅限主线已学项目';
    if(t[id]>=max)return '已满级';
    if(id==='T1'||id==='T2'){
      const gate=id==='T1'?2n:3000000n;
      if(M.blocked(s,gate))return '热寂禁用';
      if(!M.available(s,x,gate))return id==='T1'?'需上限器 2 级':'需上限器 300 万级';
    }
    if(/^[GMP]/.test(id)){
      if(M.blocked(s,1n)&&id[0]!=='P'||ch==='sciRevolt'&&id[0]==='M'&&!['M01','M03'].includes(id))return '挑战禁用';
      if(ch==='sciEmpire'&&!t[id]&&keys(x).length>=8)return '名额已满';
      if(!M.available(s,x,id[0]==='P'?12n:1n))return id[0]==='P'?'需上限器 12 级':'需首次扩容';
    }
    if(id==='G02'&&l>=29n)return '已停售';
    if(id==='P04'&&!M.normal(s))return '需完成普通挑战';
    if(id==='P07'&&!C.challengeMap[ch])return '限科幻挑战';
    if(id==='P10'&&!M.victories(s))return '需科幻首胜';
    if(id==='P18'&&M.victories(s)!==6)return '需通关六项';
    if(id[0]==='U')return '已并入现实科技';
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
    x.tech[id]=(x.tech[id]||0)+1;M.remember(x,id);
    return true;
  }
  const empireSlots=x=>({used:keys(x).length,missing:['P01','P02'].filter(k=>!x.tech[k])});
  const researchIndex=new Map(C.research.map(([id],i)=>[id,i]));
  function order(s,x,future=false){
    const p=x.prefs,t=x.tech;
    const slots=s.activeChallenge==='sciEmpire'?empireSlots(x):null;
    const allowed=p.selected.filter(k=>{
      if(k[0]==='U'||!M.known(x,k))return false;
      if(slots&&!t[k]&&/^[GMP]/.test(k)&&!slots.missing.includes(k)&&8-slots.used<=slots.missing.length)return false;
      const why=reason(s,x,k);
      return future ? why&&!['已满级','已停售','挑战禁用','热寂禁用','名额已满','无此项目'].includes(why) : !why;
    });
    let preferred;
    const score=k=>{
      if(p.mode===1&&/^[MT]/.test(k))return -1;
      if(p.mode===2&&k[0]==='G'){
        if(preferred===undefined){
          const gate=M.early.find(([a],i)=>level(x)>=D.integer(a)&&!x.early[i]);
          preferred=null;
          if(gate){
            const [j,v]=M.generators(s,x);
            preferred=B.lt(B.div(j,gate[1]),B.div(v,gate[2]))?'G03':'G04';
          }
        }
        if(k===preferred)return -2;
        return -1;
      }
      if(p.mode===3&&k[0]==='P')return C.relics.some((r,i)=>r[1]===k&&!x.stock[i])?-2:-1;
      if(p.mode===4&&p.priority.includes(k))return p.priority.indexOf(k)-p.priority.length;
      return 0;
    };
    const list=allowed.map(k=>({id:k,score:score(k),cost:D.price(x,k),index:researchIndex.get(k)}));
    return list.sort((a,b)=>a.score-b.score||D.comparePrice(a.cost,b.cost)||a.index-b.index).slice(0,1+(t.M06||0));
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
  function canExpand(s,x){
    if(BigInt(x.acc)!==D.cap(x)||x.limit===x.ceiling)return false;
    if(s.activeChallenge==='sciBrain'&&level(x)>=50n)return false;
    return level(x)<D.retain||(x.credit??1)>=1;
  }
  function expand(s,x,inputs){
    if(!canExpand(s,x))return false;
    const {level:n,capacity}=D.expansion(x);
    if(n<=level(x))return false;
    const keep=M.expansionRetention(s,x,n);
    // Distinguish a completed manual batch from a subsequent expansion reset.
    if(!keep.acc&&x.accBatch&&!x.accBatch.resetAt){
      x.accBatch={...x.accBatch,resetAt:String(n),cleared:keep.generators?'0':x.token};
    }
    if(!keep.generators){x.token='0';release(x);}
    if(level(x)>=D.retain)x.credit=(x.credit??1)-1;
    else if(n>=D.retain)x.credit=0;
    if(x.rebuild)x.rebuild.spent=0;
    x.capacity=String(capacity);
    const delta=n-level(x);
    if(n<30n&&x.tech.G02&&x.acc===x.joules&&x.acc===x.power)x.seeds=Math.min(20,x.seeds+1);
    x.limit=String(n);
    if(D.stop(x)&&n>=D.retain)x.credit=0;
    Replay.remember(s,x);
    for(const k of M.devices){
      x.old[k]=x[k];
      if(!(k==='acc'?keep.acc:keep.generators))x[k]='1';
    }
    inputs[3]=D.add(inputs[3],delta);
    for(const v of x.prefs.stages)if(BigInt(v.limit)===n){x.funds={};x.prefs.mode=v.mode;x.prefs.ratio=v.ratio;}
    return true;
  }
  const counters=()=>({0:0,3:0,4:'0',9:0});
  const full=(x,k)=>BigInt(x[k])>=(k==='acc'?D.cap(x):BigInt(x.acc));
  // Sum individually rounded integer prices against one balance, then post one payment.
  function buy(s,x,k,inputs,manual,count=1){
    const first=BigInt(x[k]),end=k==='acc'?D.cap(x):BigInt(x.acc);
    if(first>=end)return 0;
    const funds=manual?x.token:D.sub(x.token,x.reserved);
    const available=BigInt(funds.split('.')[0]),quote=count>1?{...x}:x;
    let fee=0n,n=first;
    for(let i=0;i<count&&n<end;i++){
      if(i)quote[k]=String(n);
      const next=fee+cost(s,quote,k);
      if(next>available)break;
      fee=next;n++;
    }
    const bought=Number(n-first);
    if(!bought||!pay(x,fee))return 0;
    if(x.reality)x.reality.paid=D.add(x.reality.paid,fee);
    x[k]=String(n);
    if(k==='joules')inputs[0]+=bought;
    if(k==='acc'){if(M.available(s,x,20000n))inputs[9]+=bought;}
    else if(x.tech.T1===3)inputs[4]=D.add(inputs[4],fee);
    return bought;
  }
  // Reprice each expansion boundary. Synchronized rows share a root interval.
  function buyRows(s,x,inputs,remaining){
    const first=BigInt(x.acc),limit=level(x),end=D.cap(x)-(limit<D.retain&&!x.prefs.auto.wait&&x.prefs.auto.expand?1n:0n);
    const available=BigInt(D.sub(x.token,x.reserved).split('.')[0]);
    const heat=s.activeChallenge==='sciHeat',quote={...x};
    let total=0n,generators=0n,n=first;
    while(n<end&&n-first<remaining){
      quote.acc=quote.joules=quote.power=String(n);
      const bounds=n>1000000000n?new Map():null;
      const acc=D.cost(quote,'acc',heat,bounds,s);
      if(total+acc>available)break;
      const joules=D.cost(quote,'joules',heat,bounds,s);
      const shared=limit<1200n&&x.old.joules===x.old.power;
      const pair=joules+(shared?joules:D.cost(quote,'power',heat,bounds,s));
      if(total+acc+pair>available)break;
      total+=acc+pair;generators+=pair;n++;
    }
    const count=Number(n-first);
    if(count){
      if(!pay(x,total))throw Error('设备批购余额发生变化');
      if(x.reality)x.reality.paid=D.add(x.reality.paid,total);
      x.acc=x.joules=x.power=String(n);
      inputs[0]+=count;
      if(M.available(s,x,20000n))inputs[9]+=count;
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
    // to Number. A change in pricing or automation returns to expand().
    const sync=a.joules&&a.power&&a.acc;
    let rows=BigInt(x.acc)<1000000000n?2048:512;
    for(let step=0;step<512;step++){
      const l=level(x);
      if(x.limit===x.ceiling)break;
      if(sync&&x.acc===x.joules&&x.acc===x.power&&!full(x,'acc')&&
          (l>=D.retain||M.available(s,x,6n)&&M.available(s,x,5n))){
        // Before retention each complete row still consumes three of the 512 actions.
        const budget=l>=D.retain?rows:Math.floor((512-step)/3);
        const count=budget?buyRows(s,x,inputs,BigInt(budget)):0;
        if(l>=D.retain){
          rows-=count;
          if(rows===0)break;
        }else if(count)step+=3*count-1;
        if(count)continue;
      }
      // In immediate mode, a full accumulator takes precedence over generator spending.
      if(a.expand&&!a.wait&&full(x,'acc')&&M.available(s,x,10n)&&canExpand(s,x)){
        if(!expand(s,x,inputs)||D.stop(x))break;
        continue;
      }
      const missing=['joules','power'].find(k=>a[k]&&!full(x,k)&&M.available(s,x,5n));
      if(missing){
        const bought=buy(s,x,missing,inputs,false,512-step);
        if(!bought)break;
        step+=bought-1;
      }
      else if(full(x,'acc')){
        if(!a.expand||!M.available(s,x,10n)||a.wait&&!(full(x,'joules')&&full(x,'power')))break;
        if(!expand(s,x,inputs)||D.stop(x))break;
      }else if(!a.acc||!M.available(s,x,6n)||!buy(s,x,'acc',inputs,false))break;
    }
  }
  function refresh(s,x){
    if(level(x)>=10n**16n){
      const [j,p]=M.generators(s,x);
      M.early.forEach(([a,b,c],i)=>{if(level(x)>=D.integer(a)&&B.gte(j,b)&&B.gte(p,c))x.early[i]=true;});
    }
    M.record(s,x);
  }
  function configure(s,x,k,v){
    const p=x.prefs;
    if(Object.prototype.hasOwnProperty.call(p.auto,k))p.auto[k]=!p.auto[k];
    else if(k==='mode'&&M.modes[v])p.mode=v;
    else if(k==='ratio'&&Number.isInteger(v)&&v>=0&&v<=100)p.ratio=v;
    else if(k==='selected'&&Object.prototype.hasOwnProperty.call(C.byId,v)){
      p.selected=p.selected.includes(v)?p.selected.filter(a=>a!==v):[...p.selected,v];
    }else if(k==='priority'&&Object.prototype.hasOwnProperty.call(C.byId,v)){
      p.priority=[v,...p.priority.filter(a=>a!==v)];p.mode=4;
    }else if(k==='stage'&&M.available(s,x,30000000000n)&&typeof v==='string'&&/^\d{1,180}$/.test(v)&&BigInt(v)>level(x)&&(p.stages.length<24||p.stages.some(a=>a.limit===D.decimal(v)))){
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
    const main=get(s);
    // A terminal reset can leave the player without an active cultivation system.
    if(op==='dismissSettlement'){
      if(!main?.offlineSettlement||main.offlineSettlement.stamp!==k)return false;
      delete main.offlineSettlement;
      return true;
    }
    if(!active(s))return false;
    if(op==='replay'){
      const next=JSON.parse(JSON.stringify(main));
      if(!Replay.edit(s,next,k))return false;
      M.validate(next,s);
      s.cultivation.systems.science=next;
      W.Core.Effects.invalidate();return true;
    }
    if(main.replay&&['reality','universe','sign'].includes(op))return false;
    if(op==='reality')return Reality.perform(s,k,v);
    if(op==='universe'&&get(s).universe)return Reality.perform(s,'advance');
    if(get(s).trial&&op!=='set'&&op!=='sign')return false;
    // Filtering is independent of research automation and never releases a budget.
    if(op==='set'&&k==='hideCompleted'){
      if(typeof v!=='boolean')return false;
      const current=Replay.view(s);
      current.prefs={...current.prefs,hideCompleted:v};
      return true;
    }
    const x=JSON.parse(JSON.stringify(Replay.view(s))),t=x.tech,inputs=counters();
    let ok=false;
    switch(op){
      case 'buy':{
        if(!M.devices.includes(k))break;
        const count=v===true?D.batchSize(x,k):1,from=x[k],balance=x.token;
        const bought=buy(s,x,k,inputs,true,count);
        if(!bought||BigInt(x[k])-BigInt(from)!==BigInt(bought))break;
        if(k==='acc'&&v===true)x.accBatch={from,to:x.acc,paid:D.sub(balance,x.token)};
        ok=true;
        break;
      }
      case 'expand':ok=expand(s,x,inputs);break;
      case 'discovery':
        if(won(s,2)&&Number.isInteger(k)&&(k===-1||C.relics[k]&&!x.stock[k])){x.discovery=k;ok=true;}
        break;
      case 'research':ok=research(s,x,k);break;
      case 'sign':
        if(k===true&&!x.remaining&&pay(x,'1')){
          const tier=M.unlockedContract(s);
          delete x.offlineSettlement;
          x.remaining=tier.seconds;x.contractTier=tier.index;
          if(x.history.signed===undefined)x.history.signed=x.elapsed;
          ok=true;
        }
        break;
      case 'seed':
        if(level(x)>=29n&&t.G10&&x.seeds<10&&pay(x,500000000000000n*2n**BigInt(x.replanted))){x.replanted++;x.seeds++;ok=true;}break;
      case 'switch':
        if(k==='ignite'&&t.M12||k==='foil'&&t.M14&&t.T1===3&&t.T2===2||k==='overclock'&&s.activeChallenge==='sciHeat'){
          x[k]=!x[k];if(k==='foil')x.prefs.auto.foil=false;ok=true;
        }else if(k==='drive'&&t.M13){x.drive=(x.drive+1)%(t.M13+1);ok=true;}
        else if(k==='focus'&&t.P05&&Number.isInteger(v)&&v>=-2&&v<=10&&(v<0||t[C.relics[v][1]])){x.focus=v;ok=true;}
        break;
      case 'set':if(has(s,2)||['acc','joules','power','expand','wait'].includes(k))ok=configure(s,x,k,v);break;
      case 'universe':ok=W.Cultivation.ScienceUniverse.breakthrough(s,x);break;
    }
    if(!ok)return false;
    drop(s,x,inputs);
    if(main.replay){
      M.validate(x,s,true);main.replay=x;Replay.checkpoint(main);
      W.Core.Effects.invalidate();return true;
    }
    M.validate(x);
    s.cultivation.systems.science=x;
    refresh(s,x);Reality.mark(s,x);W.Core.Effects.invalidate();return true;
  }
  function snapshot(s){
    if(!active(s))return null;
    const x=Replay.view(s);
    if(x.ceiling)return {replay:true,rate:M.tokenRate(s,x),j:B.ZERO,p:B.ZERO};
    // Scope these values to this read-only snapshot. Never reuse them after a purchase.
    const view=x.reality?W.Cultivation.RealityModel.view(s,x):null;
    const outputs=M.generators(s,x,null,view),[j,p]=outputs;
    const share=(v,values)=>B.gt(v,0)?B.div(v,B.max(v,values.reduce((a,b)=>B.add(a,b),B.ZERO))):B.ZERO;
    const S=W.Power.ScaleLogic;
    // Before other power sources open, the generator owns the entire credit.
    const solo=!s.activeChallenge&&!s.cultivation.additional?.length&&!s.focusPurchased&&!s.rockLevel&&
      !s.ghostBrainPurchased&&!s.ultimateIntentPurchased&&!B.gt(S.fiveSpiritStoneCount(),0);
    return {space:Reality.capture(s,x,view,outputs),rate:M.tokenRate(s,x,x.foil,true,view),j:x.tech.P01?share(j,S.jSourceGains()):B.ZERO,p:!B.gt(p,0)?B.ZERO:solo?B.ONE:share(p,S.currentAutomaticPowerSourceGains())};
  }
  function settle(s,unit){
    const {seconds,science,plan}=unit,main=get(s),x=main?.replay||main;
    if(!x)return;
    let produced;
    x.elapsed+=seconds;
    if(main.replay)main.elapsed+=seconds;
    if(x.trial&&science&&active(s)){
      Reality.settle(s,x,unit);
    }else if(science&&active(s)){
      const prior={...x,tech:{...x.tech},stock:x.stock.slice()},inputs=counters();
      const online=!unit.options?.offline&&!unit.options?.frozenOffline;
      const speed=Replay.speed(s,x);
      const bonus=online&&!x.ceiling?Replay.boost(s,x):1;
      let duration=D.decimal(seconds);
      if(bonus>1){
        const dt=Math.min(60-x.rebuild.spent,seconds);
        duration=D.add(duration,D.mul(dt,bonus-1));
        x.rebuild.spent=Math.min(60,x.rebuild.spent+dt);
      }
      if(online&&level(x)>=D.retain){
        const credit=(x.credit??0)+seconds*speed;
        x.credit=Math.min(512,Math.round(credit*1e9)/1e9);
      }
      const gain=D.mul(D.mul(science.rate,duration),unit.productionFactor||1);
      produced=gain;
      x.age+=seconds;x.token=D.add(x.token,gain);M.earned(x,'token',gain,x.token);
      inputs[6]=B.mul(plan.gains.joules,science.j);
      inputs[7]=B.mul(plan.gains.power,science.p);
      x.fed=String(B.add(x.fed,inputs[7]));
      inputs[8]=gain;inputs[5]=x.foil?seconds:0;inputs[10]=x.tech.T2&&B.gt(gain,0)?seconds:0;
      if(online){
        allocate(s,x,gain);automate(s,x,inputs);
        if(x.credit!=null)x.credit=Math.min(x.credit,Replay.speed(s,x));
      }
      drop(s,x,inputs,prior);
      if(main.replay)Replay.checkpoint(main);
      else {refresh(s,x);Reality.settle(s,x,unit);}
    }
    if(main.remaining){
      if(seconds>main.remaining+1e-8)throw Error('终末契约需按到期时间分段');
      if(main.remaining-seconds<=1e-9){
        delete main.trial;delete main.replay;
        W.Cultivation.ScienceUniverse.liquidate(s,seconds,!!unit.options?.offline&&!unit.options.historicalOnline);
      }else main.remaining-=seconds;
    }
    W.Core.Effects.invalidate();
    // Report gross production before the research and equipment debits.
    return produced;
  }
  W.Cultivation.Science=Object.freeze({...M,pay,canExpand,reason,need,order,empireSlots,signalRate,cost,perform,train,snapshot,settle});
}(window.WIS));
