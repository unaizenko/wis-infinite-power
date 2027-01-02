(function defineScienceActions(W){
  'use strict';
  const B=W.Core.BigNum,C=W.Cultivation.ScienceConfig,D=W.Cultivation.ScienceEconomy,M=W.Cultivation.ScienceModel;
  const H=W.Cultivation.ScienceTier;
  const Replay=W.Cultivation.ScienceReplay;
  const {get,active,level,has,won}=M;
  const Reality=W.Cultivation.Reality,RM=W.Cultivation.RealityModel;
  const dropBudget=4096;
  const keys=x=>Object.keys(x.tech).filter(k=>/^[GMP]/.test(k));
  const cost=(s,x,k)=>D.cost(x,k,s.activeChallenge==='sciHeat',null,s);
  const need=(i,n)=>{
    if(i===1)return B.mul(80,B.pow(1+n/4,1.5));
    if(i===5||i===10)return B.mul(i===5?600:1500,B.pow(1+n/4,2));
    const base=[600,0,'1e44',200,C.battery.base,0,'1e10','1e9','1e10','1e6'];
    return B.mul(base[i],B.pow([100,0,1e7,100,C.battery.growth,0,1e8,1e8,1000,40][i],n));
  };
  function relicCredits(s,x,inputs,prior){
    const projected=[];
    const eligible=Object.keys(inputs).map(Number).filter(i=>{
      if(!prior.tech[C.relics[i][1]])return false;
      projected[i]=i===9&&inputs[9]===inputs[0]&&projected[0]!==undefined?
        projected[0]:D.project(inputs[i]);
      return B.gt(projected[i],0);
    });
    if(!eligible.length)return;
    const min=Math.min(...eligible.map(i=>prior.stock[i]));
    const lowest=eligible.filter(i=>prior.stock[i]===min);
    const t=prior.tech,T=W.Meta.Treasures;
    const focus=t.P05&&prior.focus===-2?(lowest.includes(prior.lastFocus)?prior.lastFocus:lowest[0]):prior.focus;
    const credits=[];
    const factor=B.mul(T.getTreasureChanceMultiplier(s),W.Meta.Achievements.otherShoreMultiplier(s));
    const metal=D.effective(prior,9),empire=won(s,2);
    for(const i of eligible){
      const spice=t.P05&&eligible.includes(focus)?(focus===i?2:.8):1;
      const mult=(has(s,8)?1.1:1)*(i>=6&&has(s,1)?1.05:1)*Reality.progress(s,prior)*(t.P06?1.5:1)*(i===9?1:1+.03*metal)*spice*(t.P08&&lowest.includes(i)?1.5:1)*
        (empire?(prior.discovery===i?4:2):1)*(t.M20&&(i===5||i===10)?1.25:1);
      const rate=B.mul(factor,mult);
      credits.push([i,i===5||i===10?D.timedCredit(rate,inputs[i]):B.mul(projected[i],rate)]);
    }
    return {credits,focus};
  }
  function previewTokenRate(s,x=get(s),view=null){
    if(x.trial)return B.ZERO;
    return W.Simulation.Compensation.preview(s,'token',M.tokenRate(s,x,x.foil,false,view));
  }
  // These four independent streams use compensated production time. Zro
  // follows actual Token receipts, including rebuilding and the contract.
  function naturalInputs(inputs,x,outputs,token,productionSeconds){
    if(outputs){
      inputs[6]=B.mul(outputs[0],productionSeconds);
      inputs[7]=B.mul(outputs[1],productionSeconds);
    }
    inputs[8]=token;
    inputs[5]=x.foil?productionSeconds:0;
    inputs[10]=x.tech.T2&&B.gt(D.project(token),0)?productionSeconds:0;
    return inputs;
  }
  // One steady second or a single isolated action, with the same eligibility,
  // target selection and progress multipliers as settlement. Never award items.
  function relicPreview(s,x){
    if(!active(s)||x.trial)return [];
    const outputs=x.tech.P01?M.engineeringGenerators(s,x):null;
    const seconds=W.Simulation.Compensation.previewFactor(s);
    const inputs=naturalInputs({},x,outputs,previewTokenRate(s,x),seconds);
    const rates=Object.fromEntries(relicCredits(s,x,inputs,x)?.credits||[]);
    for(const i of [5,10])if(rates[i]!=null)rates[i]=B.BN(rates[i]);
    const units=[1,x.locks,1,1,x.tech.T1===3?1:0,0,0,0,0,M.available(s,x,20000n)?1:0];
    for(const i of [0,1,2,3,4,9]){
      if(!units[i]||!x.tech[C.relics[i][1]]||x.replaying&&(i===1||i===2))continue;
      rates[i]=relicCredits(s,x,{[i]:units[i]},x).credits[0][1];
    }
    return rates;
  }
  function signalRate(s,x){
    return x.tech.P14&&x.tech.T2?relicPreview(s,x)[10]??B.ZERO:B.ZERO;
  }
  function drop(s,x,inputs,prior=x,sessions=0){
    const result=relicCredits(s,x,inputs,prior);
    if(!result)return;
    x.lastFocus=result.focus;
    const award=Number(W.Meta.Treasures.getTreasureAwardMultiplier(s));
    if(!Number.isSafeInteger(award)||award<1)throw Error('科幻宝物发放数量无效');
    for(const [i,credit] of result.credits){
      if(s.activeChallenge==='sciEmpire'){
        if(x.empire==null)x.empire=Array(11).fill('0');
        const total=i===5||i===10?D.addProgress(x.empire[i],credit):String(B.add(x.empire[i],sessions?B.mul(credit,sessions):credit));
        const target=need(i,0);
        x.empire[i]=D.progressLeft(total,target)==='0'?String(target):total;
      }
      if(sessions){geneDrops(s,x,i,credit,award,sessions,prior.tech.M05);continue;}
      if(i===5||i===10){
        if(i===10)x.signal=D.addProgress(x.signal,credit);
        const p=D.addProgress(x.progress[i],credit);
        if(B.lt(p,600)){x.progress[i]=p;continue;}
        const r=RM.run(x),rate=r?.owned.includes('P27')?Math.min(100,RM.tier(s,x)):0;
        const batch=D.quadraticDrops(p,i,x.stock[i],award,rate,r?.bonus[i]??0,prior.tech.M05,x.copies[i]);
        x.stock[i]=batch.stock;x.copies[i]=batch.copies;
        if(rate)r.bonus[i]=batch.bonus;
        x.progress[i]=batch.progress;
        continue;
      }
      let p=B.add(x.progress[i],credit),count=0;
      let fee;
      while(B.gte(p,fee=need(i,x.stock[i]))){
        if(count>=dropBudget)break;
        const next=B.sub(p,fee),n=D.dropCount(p,next,need,i,x.stock[i],award);
        const stock=Reality.issue(s,x,i,x.stock[i],n,award,prior.tech.M05);
        if(stock===null)break;
        p=next;x.stock[i]=stock;count++;
      }
      x.progress[i]=String(p);
    }
  }
  // Gene training credits at most one price per session. Keep ordinary
  // progress intact, including fractions accumulated before this action.
  function geneDrops(s,x,i,credit,award,count,copy){
    let p=B.BN(x.progress[i]);
    while(count>0){
      const stock=x.stock[i],fee=need(i,stock);
      let rounds=1,drops=1,next=p;
      if(B.gte(credit,fee)){
        // The worst possible inventory includes a P27 extra per unit and
        // one M05 copy per drop. Group only fully funded sessions.
        while(2*drops<=count){
          const n=drops*2,upper=stock+(2*award+1)*n;
          if(!Number.isSafeInteger(upper)||!Number.isSafeInteger(n*award*100+99)||
             B.lt(credit,need(i,upper)))break;
          drops=n;
        }
        rounds=drops;
      }else{
        // Jump directly to the next price boundary or the end of the batch.
        const balance=n=>B.add(p,B.mul(credit,n));
        const end=balance(count);
        if(B.lt(end,fee)){p=end;break;}
        let hi=count;
        while(rounds<hi){
          const mid=rounds+Math.floor((hi-rounds)/2);
          if(B.gte(balance(mid),fee))hi=mid;else rounds=mid+1;
        }
        next=B.sub(balance(rounds),fee);
      }
      const total=Reality.issue(s,x,i,stock,drops,award,copy);
      if(total===null){p=B.add(p,B.mul(B.min(credit,fee),count));break;}
      x.stock[i]=total;p=next;count-=rounds;
    }
    x.progress[i]=String(p);
  }
  function trainingEffects(s,x,gain,at,count){
    const A=W.Core.Amount;
    const reached=v=>A?.isAmount(gain)?A.compare(gain,v)>=0:B.gte(gain,v);
    if(s.activeChallenge==='sciForest'&&reached(C.forestTarget))x.forestTrained=true;
    if(reached('1e20'))x.trained=true;
    if(x.tech.G06)x.locks=Math.max(x.locks,C.geneThresholds.filter(reached).length);
    if(x.tech.P03){
      const first=at-(count-1)*C.geneInterval;
      const old=first-x.lastTrain>(won(s,3)?120:60)?0:x.skill;
      x.skill=Math.min(5,old+count);x.lastTrain=at;
      for(const row of [x.stats.total,x.stats.current])row.skill=Math.max(row.skill,x.skill);
    }
  }
  function train(s,gain){
    if(!active(s)||Replay.isolated(s))return;
    const x=get(s),A=W.Core.Amount;
    drop(s,x,{1:x.locks,2:A?.isAmount(gain)?A.project(gain):gain});
    M.countEvent(x,'training');
    trainingEffects(s,x,gain,x.age,1);
    M.record(s,x);
  }
  function geneAvailable(s,x=get(s)){
    return !!x?.tech.G06&&active(s)&&!Replay.isolated(s)&&!x.replaying&&
      s.activeChallenge!=='sciAnswer'&&s.activeChallenge!=='sciBrain';
  }
  function geneStrength(s,x=get(s),rates=null){
    if(!geneAvailable(s,x))return B.ZERO;
    const j=(rates||M.engineeringGenerators(s,x))[0];
    return B.gt(j,0)?B.pow(B.div(j,10),.75):B.ZERO;
  }
  function geneTrain(s,x,strength,count,at){
    // Only the first session can change the lock tier for a fixed output.
    const old=x.locks;
    M.countEvent(x,'genes',count);
    trainingEffects(s,x,strength,at,count);
    if(count>1&&old!==x.locks){
      drop(s,x,{1:old,2:strength},x,1);
      drop(s,x,{1:x.locks,2:strength},x,count-1);
    }else drop(s,x,{1:old,2:strength},x,count);
  }
  function advanceGenes(s,x,seconds,rates){
    if((!x.geneCooldown&&!x.prefs.auto.gene)||!geneAvailable(s,x))return;
    const auto=x.prefs.auto.gene,interval=C.geneInterval;
    const left=Math.round(((x.geneCooldown||interval)-seconds)*1e9)/1e9;
    if(left>0){x.geneCooldown=left;return;}
    if(!auto){delete x.geneCooldown;return;}
    const strength=geneStrength(s,x,rates);
    if(!B.gt(strength,0))return;
    const count=1+Math.floor(-left/interval),tail=(-left)%interval;
    if(!Number.isSafeInteger(count))throw Error('基因训练时间超出范围');
    geneTrain(s,x,strength,count,x.age-tail);
    x.geneCooldown=Math.round((interval-tail)*1e9)/1e9;
  }
  function empireSlots(x){
    const used=keys(x).length,missing=['P01','P02'].filter(k=>!x.tech[k]);
    return {used,missing,remaining:8-used};
  }
  function empireBlock(x,id,slots){
    if(!slots||x.tech[id]||!/^[GMP]/.test(id))return '';
    if(slots.remaining<=0)return '名额已满';
    return slots.remaining<=slots.missing.length&&!slots.missing.includes(id)?'名额已预留':'';
  }
  function reason(s,x,id,slots=s.activeChallenge==='sciEmpire'?empireSlots(x):null){
    if(!Object.prototype.hasOwnProperty.call(C.byId,id))return '无此项目';
    const [, ,deps,max]=C.byId[id],ch=s.activeChallenge,t=x.tech;
    if(x.replaying&&!M.known(x,id))return '重演仅限主线已学项目';
    if(t[id]>=max)return '已满级';
    if(id==='T1'||id==='T2'){
      const gate=id==='T1'?2n:3000000n;
      if(M.blocked(s,gate))return '热寂禁用';
      if(!M.available(s,x,gate))return id==='T1'?'需上限器 2 级':'需上限器 300 万级';
    }
    if(/^[GMP]/.test(id)){
      if(M.blocked(s,1n)&&id[0]!=='P'||ch==='sciRevolt'&&id[0]==='M'&&!['M01','M03'].includes(id))return '挑战禁用';
      if(!M.available(s,x,id[0]==='P'?12n:1n))return id[0]==='P'?'需上限器 12 级':'需首次扩容';
    }
    if(id==='P04'&&!M.normal(s))return '需完成普通挑战';
    if(id==='P07'&&!C.challengeMap[ch])return '限科幻挑战';
    if(id==='P10'&&!M.victories(s))return '需科幻首胜';
    if(id==='P18'&&M.victories(s)!==6)return '需通关六项';
    if(id[0]==='U')return '已并入现实科技';
    const missing=deps.filter(k=>!t[k]);
    return missing.length?'需 '+missing.join('、'):empireBlock(x,id,slots);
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
  const researchIndex=new Map(C.research.map(([id],i)=>[id,i]));
  function order(s,x,future=false){
    const p=x.prefs,t=x.tech;
    const slots=s.activeChallenge==='sciEmpire'?empireSlots(x):null;
    const allowed=p.selected.filter(k=>{
      if(k[0]==='U'||!M.known(x,k))return false;
      // Future budgets must also skip reserved seats before prerequisites unlock.
      if(future&&empireBlock(x,k,slots))return false;
      const why=reason(s,x,k,slots);
      return future ? why&&!['已满级','挑战禁用','热寂禁用','名额已满','无此项目'].includes(why) : !why;
    });
    let preferred;
    const score=k=>{
      if(p.mode===1&&/^[MT]/.test(k))return -1;
      if(p.mode===2&&k[0]==='G'){
        if(preferred===undefined){
          const gate=M.early.find(([a],i)=>level(x)>=D.integer(a)&&!x.early[i]);
          preferred=null;
          if(gate){
            const [j,v]=M.engineeringGenerators(s,x);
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
  function allocate(s,x,income,defer){
    const p=x.prefs;
    if(!has(s,2)||!p.auto.research){release(x);return;}
    // With no current or future research target, the complete reservation
    // would be released this same pass. Deferred automation still banks it.
    const first=defer?null:order(s,x);
    if(first&&!first.length&&(!x.tech.M09||!order(s,x,true).length)){release(x);return;}
    x.reserved=D.add(x.reserved,D.mul(income,p.ratio/100));
    // The earmark is part of the wallet and may not borrow rounded-off income.
    if(D.cmp(x.reserved,x.token)>0)x.reserved=x.token;
    if(defer)return; // Reserve each credit, spend only at the automation boundary.
    for(let round=0;round<C.research.length*3;round++){
      const targets=round===0?first:order(s,x);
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
      const share=n===3?D.ledger(remaining)?H.ratio(remaining,3):String(BigInt(remaining.split('.')[0])/3n):D.mul(remaining,1/n);
      for(const {id} of targets)funds[id]=D.add(funds[id],share);
      x.funds=funds;
      const hit=targets.find(v=>D.cmp(funds[v.id],v.cost)>=0);
      if(!hit)return;
      x.reserved=D.sub(x.reserved,hit.cost);delete funds[hit.id];
      if(!research(s,x,hit.id))throw Error('研发报价已经变化');
    }
  }
  // Activation belongs exclusively to a private action or settlement
  // candidate. Merely reading a save, rendering or cancelling is inert.
  function activate(s,x){
    if(!H.active(x)||x.tier===1)return;
    const cap=D.cap(x);
    Replay.enterTier(s,x);
    x.limit=H.encode(x.limit);
    x.capacity=H.device(H.rank(cap));
    for(const k of M.devices){
      x[k]=H.device(H.rank(x[k]));
      x.old[k]=H.device(H.rank(x.old[k]));
    }
    for(const stage of x.prefs.stages)if(H.high(stage.limit))stage.limit=H.encode(stage.limit);
    if(x.rebuild)for(const k of ['peak','best','record'])
      if(H.high(x.rebuild[k]))x.rebuild[k]=H.encode(x.rebuild[k]);
  }
  function* tierQuote(s,x,manual,one){
    const price=D.tierPrices(x,s.activeChallenge==='sciHeat',s);
    const a=x.prefs.auto,mode=manual?0:deviceMode(s,x);
    const generators=manual||!M.available(s,x,5n)?[]:['joules','power'].filter(k=>a[k]);
    const immediate=!manual&&a.expand&&(mode===3||!a.wait)&&M.available(s,x,10n)&&
      canExpand(s,{...x,acc:x.capacity});
    return yield* H.purchase(x,price,manual,one,mode,immediate,a.acc&&M.available(s,x,6n),generators);
  }
  function tierPayment(x,fee){
    if(D.cmp(fee,0)<=0||!H.canPay(x,x.token,fee))throw Error('高段设备付款无效');
    const credit=x.deviceReserve||'0';
    // A debit smaller than a wallet quantum must not vanish or be
    // charged again on every single purchase. Carry any excess payment.
    if(D.cmp(credit,fee)>=0){
      x.deviceReserve=D.sub(credit,fee);
    }else{
      const due=D.sub(fee,credit),opening=x.token;
      // Preserve the older quantum-sized prepayment on the device
      // branch, but settle the difference as an exact signed sum.
      if(H.compact(opening)){
        const candidate=H.sub(opening,due);
        if(D.cmp(candidate,x.reserved)>=0&&D.cmp(D.sub(opening,candidate),due)>=0)x.token=candidate;
        else if(!pay(x,due))throw Error('高段设备余额发生变化');
      }else if(!pay(x,due))throw Error('高段设备余额发生变化');
      const debit=D.sub(opening,x.token);
      if(D.cmp(debit,due)<0)throw Error('高段设备扣款不足');
      x.deviceReserve=D.sub(debit,due);
    }
    if(x.deviceReserve==='0')delete x.deviceReserve;
    else x.deviceReserve=W.Cultivation.ScienceLedger.page(x.deviceReserve);
  }
  function installTierQuote(s,x,inputs,q){
    const acc=D.sub(q.acc,x.acc),joules=D.sub(q.joules,x.joules);
    if(acc==='0'&&joules==='0'&&q.power===x.power)return false;
    tierPayment(x,q.fee);
    if(x.reality)x.reality.paid=W.Cultivation.ScienceLedger.page(D.add(x.reality.paid,q.fee));
    for(const k of M.devices)x[k]=q[k];
    inputs[0]=D.add(inputs[0],joules);
    if(M.available(s,x,20000n))inputs[9]=D.add(inputs[9],acc);
    if(x.tech.T1===3)inputs[4]=D.add(inputs[4],q.gen);
    return true;
  }
  function installTierExpansion(s,x,inputs,n,capacity,count,previous){
    const from=x.limit;
    if(H.compare(n,from)<=0)return false;
    const points=seedPoints(x);
    if(points){
      const total=(x.seedProgress??0)+points;
      x.seeds=Math.min(20,x.seeds+Math.floor(total/2));
      x.seedProgress=x.seeds===20?0:total%2;
    }
    x.capacity=capacity;
    delete x.tierGrowth;
    x.limit=H.encode(n);
    for(const k of M.devices)x.old[k]=previous?previous[k]:x[k];
    Replay.setCredit(x,D.stop(x)?0:D.sub(Replay.credit(x)??1,count));
    Replay.remember(s,x);
    inputs[3]=D.add(inputs[3],D.sub(x.limit,from));
    applyStages(x,from,x.limit);
    return true;
  }
  function canExpand(s,x){
    if(H.active(x)?H.rank(x.acc)!==H.rank(D.cap(x)):D.integer(x.acc)!==D.cap(x))return false;
    if(s.activeChallenge==='sciBrain'&&level(x)>=50n)return false;
    return level(x)<D.retain||D.cmp(Replay.credit(x)??1,1)>=0;
  }
  // Called for a ready expansion, while all three levels still belong to the old cap.
  function seedPoints(x){
    if(!x.tech.G02||x.seeds>=20)return 0;
    const fullPair=x.joules===x.acc&&x.power===x.acc;
    return (fullPair?2:1)+(x.tech.G10?1:0);
  }
  function expand(s,x,inputs){
    if(!canExpand(s,x))return false;
    return commitExpansion(s,x,inputs,D.expansion(x),1);
  }
  function commitExpansion(s,x,inputs,{level:n,capacity},count,previous=null){
    if(typeof n==='string')return installTierExpansion(s,x,inputs,n,capacity,count,previous);
    if(n<=level(x))return false;
    const keep=M.expansionRetention(s,x,n);
    const points=seedPoints(x);
    if(points){
      const total=(x.seedProgress??0)+points;
      x.seeds=Math.min(20,x.seeds+Math.floor(total/2));
      x.seedProgress=x.seeds===20?0:total%2;
    }
    // Distinguish a completed manual batch from a subsequent expansion reset.
    if(!keep.acc&&x.accBatch&&!x.accBatch.resetAt){
      x.accBatch={...x.accBatch,resetAt:String(n),cleared:keep.generators?'0':x.token};
    }
    if(!keep.generators){x.token='0';W.Core.IncomePool?.clear(x,'token');release(x);}
    if(level(x)>=D.retain)Replay.setCredit(x,D.sub(Replay.credit(x)??1,count));
    else if(n>=D.retain)Replay.setCredit(x,0);
    x.capacity=previous&&D.integer(x.acc)===capacity?x.acc:D.integerText(capacity);
    const delta=n-level(x);
    x.limit=D.integerText(n);
    if(D.stop(x)&&n>=D.retain)Replay.setCredit(x,0);
    Replay.remember(s,x);
    // Equal endpoints can share the immutable decimal text, including
    // the two generators left at the starting level by mode 3.
    const before=previous?new Map():null;
    for(const k of M.devices){
      if(previous&&!before.has(previous[k]))before.set(previous[k],D.integerText(previous[k]));
      x.old[k]=previous?before.get(previous[k]):x[k];
      if(!(k==='acc'?keep.acc:keep.generators))x[k]='1';
    }
    inputs[3]+=delta;
    applyStages(x,n-delta,n);
    return true;
  }
  function applyStages(x,from,to){
    // A saved plan need not be sorted. Only the last crossed level survives.
    let latest=from,stage;
    for(const v of x.prefs.stages){
      const threshold=v.limit;
      if(D.cmp(threshold,latest)>0&&D.cmp(threshold,to)<=0){latest=threshold;stage=v;}
    }
    if(stage){x.funds={};x.prefs.mode=stage.mode;x.prefs.ratio=stage.ratio;}
  }
  function growTier(s,x,ticks){
    // Re-evaluate one uninterrupted stretch from its first value, not
    // from a previously rounded endpoint. Expansion seals the stretch.
    const prior=x.limit,anchor=x.tierGrowth??{limit:prior,ticks:0};
    const sum=BigInt(anchor.ticks)+BigInt(ticks);
    const total=sum<=9007199254740991n?Number(sum):String(sum);
    x.limit=H.grow(anchor,total);
    x.tierGrowth={limit:anchor.limit,ticks:total};
    applyStages(x,prior,x.limit);
    Replay.remember(s,x);
  }
  // Count earned tenths before compounding. Only actual expansions
  // award seeds and device space. The remainder is always in game seconds.
  function* growLimiter(s,x,seconds,unit,options){
    activate(s,x);
    const from=level(x);
    if(from<D.selfGrowth||!(seconds>0))return;
    // V6 stored [0, 1) unused seconds. Consume any full tenths once on
    // the first positive advance, never during load. Split decimal digits
    // first so a large absence cannot round an incomplete tick up.
    const carry=x.growthRemainderExact??x.growthRemainder??0;
    const [whole,fraction='0']=D.add(carry,seconds).split('.');
    const ticks=Number(whole+fraction[0]);
    if(!Number.isSafeInteger(ticks))throw Error('上限器自增长时间无效');
    const tail=fraction.length>1?'0.0'+fraction.slice(1):'0';
    x.growthRemainder=D.growthView(tail);
    if(tail!=='0'&&D.decimal(x.growthRemainder)!==tail)x.growthRemainderExact=tail;
    else delete x.growthRemainderExact;
    if(!ticks)return;
    if(x.tier===1)return growTier(s,x,ticks);
    const cut=x.limit.length+Math.ceil(ticks/20000)>=H.gate?10n**BigInt(H.gate-1):null;
    const block=Math.max(1,Math.min(2048,Math.floor(1000000/x.limit.length)));
    let to=from;
    // Each tick floors independently. Keep the local cursor private until installation.
    for(let i=0;i<ticks;){
      const end=Math.min(ticks,i+block);
      for(;i<end;i++){
        to+=to/10000n;
        if(cut&&to>=cut){
          if(!x.capacity)x.capacity=String(D.cap(x));
          x.limit=D.integerText(to);
          applyStages(x,from,to);
          Replay.remember(s,x);
          activate(s,x);
          if(ticks>i+1)growTier(s,x,ticks-i-1);
          return;
        }
      }
      if(i<ticks&&options.projection){
        unit.options.onPhase?.('science-growth');
        options.onCommitProgress?.('science-growth');
        yield;
      }
    }
    if(!x.capacity)x.capacity=String(D.cap(x));
    x.limit=D.integerText(to);
    applyStages(x,from,to);
    Replay.remember(s,x);
  }
  function rebuildDuration(seconds){
    return D.mul(seconds,Replay.reward('0').factor);
  }
  const counters=()=>({0:0n,3:0n,4:0n,9:0n});
  function wholeBudget(v){
    if(W.Cultivation.ScienceLedger.sparse(v)){
      if(H.digits(v)>70000n)return 10n**70000n;
      const words=W.Cultivation.ScienceLedger.words(v);
      const pairs=words.map(t=>t.split('e').map(BigInt)),shift=pairs.reduce((n,[,e])=>e<n?e:n,0n);
      return pairs.reduce((v,[c,e])=>v+c*10n**(e-shift),0n)/10n**(-shift);
    }
    if(H.tiny(v))return 0n;
    if(!H.compact(v))return BigInt(v.split('.')[0]);
    // The lower tier never quotes beyond one 16,384-jump block.
    // Even a maximal legacy capacity has fewer than 30k digits.
    return H.order(v)>70000?10n**70000n:BigInt(v.slice(0,72))*10n**BigInt(v.slice(74));
  }
  const full=(x,k)=>H.active(x)?H.rank(x[k])>=H.rank(k==='acc'?D.cap(x):x.acc):BigInt(x[k])>=(k==='acc'?D.cap(x):D.integer(x.acc));
  // A quote owns its device cursors. No intermediate price, payment or level
  // is visible to the game, including when a worker pauses midway through a row.
  function* deviceQuote(s,x,manualKey=null,one=false){
    if(H.active(x)){
      if(!manualKey)activate(s,x);
      else if(x.capacity==null)x.capacity=D.cap(x);
      return yield* tierQuote(s,x,manualKey,one);
    }
    const cap=D.cap(x),funds=manualKey?x.token:D.sub(x.token,x.reserved);
    const q={acc:D.integer(x.acc),joules:D.integer(x.joules),power:D.integer(x.power),fee:0n,gen:0n};
    const budget=wholeBudget(funds),price=D.batchPrices(x,s.activeChallenge==='sciHeat',s);
    // Search complete rows first. A partial final row follows the same key
    // order, including the linked prefix and duplicate acc in Token priority.
    function* run(keys,rows,linked=1){
      if(rows<=0n)return true;
      const counts=new Map();
      for(const k of keys)counts.set(k,(counts.get(k)||0n)+1n);
      function* quote(n){
        let fee=0n,gen=0n;
        for(const [k,count] of counts){
          const end=q[k]+n*count;
          if((x.capacity||x.limit).length>=4096)yield* price.prepare(q[k],end,D.integer(x.old[k]));
          const amount=price(k,q[k],end);
          fee+=amount;
          if(k!=='acc')gen+=amount;
        }
        return {fee,gen};
      }
      const remaining=budget-q.fee;
      let lo=0n,hi=rows,best={fee:0n,gen:0n};
      if(rows>1n)yield;
      // With an uncapped limiter, capacity can dwarf the available funds.
      // Bracket with actual bills before pricing a distant full-cap endpoint.
      let upper;
      if(rows>65536n){
        // Price a likely affordable full endpoint once. Bit lengths are
        // a search hint only; even a miss re-enters the ordinary bracket.
        const bits=rows.toString(2).length;
        if(bits>256&&remaining.toString(2).length>=Math.floor(bits*2.15)){
          const fullBill=yield* quote(rows);
          if(fullBill.fee<=remaining){
            q.fee+=fullBill.fee;q.gen+=fullBill.gen;
            for(const [k,count] of counts)q[k]+=rows*count;
            yield;
            return true;
          }
          yield;
        }
        for(let n=1n;n<rows;n=n===1n?65536n:n*n){
          const bill=yield* quote(n);
          if(bill.fee>remaining){hi=n;upper=bill;break;}
          lo=n;best=bill;
          yield;
        }
      }
      if(!upper)upper=yield* quote(rows);
      if(upper.fee<=remaining){lo=rows;best=upper;}
      else {
        // For huge gaps, bracket the affordable order of magnitude first.
        // A marginal price can propose a closer endpoint. Only exact totals
        // move the bracket, even at a discount or curve boundary.
        let attempts=0;
        while(hi-lo>1n){
          let mid=(lo+hi)/2n;
          if(hi>65536n&&attempts++%8!==7){
            if(!lo)mid=1n;
            else if(hi>lo*4n)mid=1n<<BigInt((hi.toString(2).length+lo.toString(2).length-1)>>1);
            else{
              const slope=upper.fee-(yield* quote(hi-1n)).fee;
              if(slope>0n){
                const step=(upper.fee-remaining)/slope||1n;
                // If the tangent leaves the bracket, interpolate between
                // the two known bills rather than walking individual levels.
                const next=step<hi-lo?hi-step:lo+(hi-lo)*(remaining-best.fee)/(upper.fee-best.fee);
                mid=next>lo?next:lo+1n;
              }
            }
          }
          const r=yield* quote(mid);
          if(r.fee<=remaining){lo=mid;best=r;}else{hi=mid;upper=r;}
          yield;
        }
      }
      if(rows>1n)yield;
      q.fee+=best.fee;q.gen+=best.gen;
      for(const [k,count] of counts)q[k]+=lo*count;
      if(lo===rows)return true;
      let fee=0n,gen=0n;
      const partial={...q};
      for(let i=0;i<keys.length;i++){
        const k=keys[i],amount=price(k,partial[k]++);
        fee+=amount;
        if(k!=='acc')gen+=amount;
        if(q.fee+fee>budget)break;
        if(i+1>=linked){
          for(const key of counts.keys())q[key]=partial[key];
          q.fee+=fee;q.gen+=gen;fee=gen=0n;
        }
      }
      return false;
    }
    if(manualKey){
      const end=manualKey==='acc'?cap:q.acc;
      yield* run([manualKey],one&&q[manualKey]<end?1n:end-q[manualKey]);
      return q;
    }
    const a=x.prefs.auto,mode=deviceMode(s,x);
    const raise=a.acc&&M.available(s,x,6n);
    const gens=M.available(s,x,5n)?['joules','power'].filter(k=>a[k]):[];
    const immediate=a.expand&&(mode===3||!a.wait)&&M.available(s,x,10n)&&
      canExpand(s,{...x,acc:String(cap)});
    function* catchUp(end){
      if(mode===0){
        for(const k of gens)if(!(yield* run([k],end-q[k])))return false;
        return true;
      }
      // Favor the lower generator, then buy paired levels. Disabled devices never join.
      while(gens.some(k=>q[k]<end)){
        const low=gens.reduce((n,k)=>q[k]<n?q[k]:n,end);
        const next=gens.reduce((n,k)=>q[k]>low&&q[k]<n?q[k]:n,end);
        if(!(yield* run(gens.filter(k=>q[k]===low),next-low)))return false;
      }
      return true;
    }
    if(q.acc===cap&&immediate)return q;
    if(!raise){yield* catchUp(q.acc);return q;}
    if(mode===3||!gens.length){
      if((yield* run(['acc'],cap-q.acc))&&!immediate)yield* catchUp(q.acc);
      return q;
    }
    if(mode===1){
      if(!(yield* catchUp((q.acc+1n)/2n)))return q;
      while(q.acc<cap){
        const low=gens.reduce((n,k)=>q[k]<n?q[k]:n,cap);
        const edge=2n*low<cap?2n*low:cap;
        if(edge>q.acc){
          if(!(yield* run(['acc'],edge-q.acc)))return q;
          continue;
        }
        const linked=['acc',...gens.filter(k=>q[k]===low)];
        if(cap-q.acc===1n){
          if(!(yield* run(linked,1n,linked.length)))return q;
        }else{
          const rows=gens.reduce((n,k)=>q[k]>low&&q[k]-low<n?q[k]-low:n,(cap-q.acc)/2n);
          if(!(yield* run([...linked,'acc'],rows,linked.length)))return q;
        }
      }
      if(!immediate)yield* catchUp(cap);
      return q;
    }
    if(!(yield* catchUp(q.acc)))return q;
    const end=immediate?cap-1n:cap;
    while(q.acc<end){
      const edge=gens.reduce((n,k)=>q[k]>q.acc&&q[k]<n?q[k]:n,end);
      if(!(yield* run(['acc',...gens.filter(k=>q[k]===q.acc)],edge-q.acc)))return q;
    }
    if(immediate)yield* run(['acc'],1n);
    return q;
  }
  function advanceQuote(work,deadline=Infinity){
    for(;;){
      const part=work.next();
      if(part.done)return part.value;
      if(deadline!==Infinity&&(window.performance?.now?window.performance.now():Date.now())>=deadline)return null;
    }
  }
  function commitQuote(s,x,inputs,q){
    if(q.tier)return installTierQuote(s,x,inputs,q);
    const acc=q.acc-D.integer(x.acc),joules=q.joules-D.integer(x.joules);
    if(!acc&&!joules&&q.power===D.integer(x.power))return false;
    const fee=x.token.length>=4096?D.integerText(q.fee):q.fee;
    if(!pay(x,fee))throw Error('设备批购余额发生变化');
    if(x.reality)x.reality.paid=D.add(x.reality.paid,fee);
    x.acc=D.integerText(q.acc);
    x.joules=q.joules===q.acc?x.acc:D.integerText(q.joules);
    x.power=q.power===q.acc?x.acc:q.power===q.joules?x.joules:D.integerText(q.power);
    if(joules)inputs[0]+=joules;
    if(acc&&M.available(s,x,20000n))inputs[9]+=acc;
    if(q.gen&&x.tech.T1===3)inputs[4]+=q.gen;
    return true;
  }
  const deviceMode=(s,x)=>has(s,31)?x.prefs.deviceMode||0:0;
  // Called immediately after a retained expansion. At this point old[k] === x[k],
  // the limiter surcharge is capped and cumulative prices telescope. No drops,
  // research or income updates occur until the automation loop returns.
  function* expansionBatch(s,x,wait){
    const a=x.prefs.auto,mode=deviceMode(s,x);
    if(!a.acc||level(x)<D.retain||
       (x.tech.G02&&x.seeds<20)||(wait&&(!a.joules||!a.power)))return;
    const count=Math.min(1024,Math.floor(x.credit??0));
    if(count<2)return;
    const available=D.sub(x.token,x.reserved);
    const budget=wholeBudget(available);
    if(!budget)return;
    // Each payment fills the cap BEFORE its expansion. Keep every rounded
    // limiter step and stop on the first milestone or player preset.
    const path=[{level:level(x),capacity:D.cap(x)}];
    for(let i=0;i<count;i++){
      const at=path[i],next=D.expansion(x,at.level,at.capacity);
      path.push(next);
      if(D.stop(x,next.level))break;
      if((i+1)%64===0)yield;
    }
    const price=D.batchPrices(x,s.activeChallenge==='sciHeat',s);
    function quote(n){
      const acc=path[n-1].capacity;
      // With immediate expansion, Token priority buys half, balanced and
      // generator priority omit the final generator row, and mode 3 skips both.
      const target=wait?acc:mode===1?(acc+1n)/2n:acc-1n;
      const generator=k=>{
        const current=BigInt(x[k]);
        return mode!==3&&a[k]&&target>current?target:current;
      };
      const joules=generator('joules'),power=generator('power');
      const gen=price('joules',D.integer(x.joules),joules)+price('power',D.integer(x.power),power);
      return {acc,joules,power,gen,fee:gen+price('acc',D.integer(x.acc),acc)};
    }
    // An incomplete final row still goes through the normal device strategy.
    let lo=1,hi=path.length-1;
    const all=quote(hi);
    if(all.fee<=budget)return {q:all,target:path[hi],count:hi};
    let best;
    while(lo+1<hi){
      yield;
      const n=Math.floor((lo+hi)/2),q=quote(n);
      if(q.fee<=budget){lo=n;best=q;}
      else hi=n;
    }
    if(best)return {q:best,target:path[lo],count:lo};
  }
  // Above the last milestone every device is retained, the limiter
  // surcharge is constant, and no seed or research event intervenes.
  // Price a whole prefix by its two ends, retaining the levels just BEFORE
  // the last expansion separately from the final (possibly refilled) row.
  function* highExpansionQuote(s,x,wait){
    const a=x.prefs.auto,l=level(x);
    if(l<D.selfGrowth||!a.acc||!a.expand||
       !M.available(s,x,10n)||!M.available(s,x,6n)||!M.available(s,x,5n)||
       (x.tech.G02&&x.seeds<20)||(wait&&(!a.joules||!a.power)))return;
    const mode=deviceMode(s,x),cap=D.cap(x),from={};
    const price=D.batchPrices(x,s.activeChallenge==='sciHeat',s,true);
    for(const k of M.devices){
      from[k]=D.integer(x[k]);
      if(from[k]>cap||price.oldLevel(k)>from[k])return;
    }
    if(from.joules>from.acc||from.power>from.acc)return;
    const credit=Replay.credit(x);
    // The numeric view can round up near an integer. Only bounded whole
    // credits from the exact companion may authorize the final refill.
    const available=x.credit>D.blockLimit?D.blockLimit+1:
      typeof credit==='number'?Math.floor(credit):Number(credit.split('.')[0]);
    if(!Number.isSafeInteger(available)||available<2)return;
    const spendable=D.sub(x.token,x.reserved).split('.')[0];
    // Tiny wallets should keep the cheap near-end search. This heuristic
    // selects an algorithm only; every accepted bill is still checked.
    if(spendable==='0'||!D.ledger(spendable)&&spendable.length+8<x.acc.length)return;
    let budget;
    const width=D.ledger(spendable)?H.digits(spendable):BigInt(spendable.length);
    // A bit length b is strictly below 10^ceil(0.30103*b).
    // Only skip parsing an obviously larger purse. The final pay()
    // still checks and debits the full decimal amount, including reserves.
    function fits(bill){
      if(budget===undefined&&width>4096n&&
         BigInt(Math.ceil(bill.toString(2).length*30103/100000))<width)return true;
      return bill<=(budget??(budget=wholeBudget(spendable)));
    }
    const stop=D.nextStop(x,l);
    let count=Math.min(available,D.blockLimit);
    // Every full prefix buys at least the devices needed just before
    // expansion two. Each target is nondecreasing, and price rounds the
    // same discounted endpoints for the entire quote. An unpaid minimum
    // leaves the ordinary single-device and single-expansion path intact.
    // Keep the cooperative huge-level search and first-stop handling.
    let minimum;
    if(count>=8&&l<10n**256n&&cap<10n**256n&&(stop===null||l+l/100n<stop)){
      minimum=yield* quote(2,D.expansionBlock(l,cap,2),false);
      if(!minimum)return;
    }
    let end=D.expansionBlock(l,cap,count);
    // Challenges used to switch curves on the first individual jump into
    // the compact tier. Keep that whole jump, then price its refill there.
    // 1.01^200 < 10, so most blocks need no large boundary integer.
    const gate=s.activeChallenge&&x.limit.length+Math.ceil(count/200)>=H.gate?10n**BigInt(H.gate-1):null;
    const boundary=gate!==null&&(stop===null||gate<stop)?gate:stop;
    if(boundary!==null&&end.level>=boundary){
      let lo=0,hi=count;
      while(lo+1<hi){
        yield;
        const mid=(lo+hi)>>1,probe=D.expansionBlock(l,cap,mid);
        if(probe.level<boundary)lo=mid;
        else {hi=mid;end=probe;}
      }
      if(hi<2)return;
      count=hi;
      // Capacity uses the level before the jump, even if the preset
      // cuts the jump short. Reaching the preset discards unused credit.
      if(stop!==null&&end.level>=stop)end.level=stop;
    }
    function* quote(n,target,refill){
      const previous=target.previous;
      const goal=wait?previous:mode===1?(previous+1n)/2n:previous-1n;
      const generator=k=>mode!==3&&a[k]&&goal>from[k]?goal:from[k];
      const old={acc:previous,joules:generator('joules'),power:generator('power')};
      const acc=refill?target.capacity:previous;
      const joules=refill&&a.joules?acc:old.joules;
      const power=refill&&a.power?acc:old.power;
      yield;
      yield* price.prepare(from.acc,acc);
      const fee=price('acc',from.acc,acc);
      if(!fits(fee))return;
      yield;
      yield* price.prepare(from.joules,joules);
      yield* price.prepare(from.power,power);
      const gen=price('joules',from.joules,joules)+price('power',from.power,power);
      if(!fits(fee+gen))return;
      return {q:{acc,joules,power,gen,fee:fee+gen},target,count:n,old,refill};
    }
    if(count===available&&end.level!==stop&&(gate===null||end.level<gate)){
      const filled=yield* quote(count,end,true);
      if(filled)return filled;
    }
    const all=yield* quote(count,end,false);
    if(all)return all;
    // Incomplete credit or funding: keep the largest paid full prefix.
    // One expansion and a partial final row use the original device order.
    let lo=minimum?2:1,hi=count,best=minimum;
    while(lo+1<hi){
      yield;
      const mid=(lo+hi)>>1;
      const q=yield* quote(mid,D.expansionBlock(l,cap,mid),false);
      if(q){best=q;lo=mid;}else hi=mid;
    }
    return best;
  }
  function* finishQuote(work,options){
    let q;
    while((q=advanceQuote(work,options.rewardDeadline?.()))===null){
      options.onCommitProgress?.('science');
      yield;
    }
    return q;
  }
  function* automate(s,x,inputs,options){
    const a=x.prefs.auto;
    if(a.foil&&x.tech.M14&&x.tech.T1===3&&x.tech.T2===2){
      const open=M.tokenRate(s,x,true),closed=M.tokenRate(s,x,false);
      if(!B.eq(open,closed))x.foil=B.gt(open,closed);
    }
    const wait=a.wait&&deviceMode(s,x)!==3;
    // A basic challenge can use the replay speed even though entering a replay
    // is locked. Brain's level-50 stop must still go through canExpand.
    const batchable=!Replay.locked(s)||(s.activeChallenge!=='sciBrain'&&Replay.bonusAllowed(s,x));
    for(;;){
      activate(s,x);
      if(x.tier===1&&a.expand&&x.credit>=2&&M.available(s,x,10n)&&M.available(s,x,6n)&&M.available(s,x,5n)&&s.activeChallenge!=='sciBrain'){
        const prices=D.tierPrices(x,s.activeChallenge==='sciHeat',s);
        const block=yield* finishQuote(H.prefix(x,prices,Replay.credit(x),deviceMode(s,x),wait),options);
        if(block){
          commitQuote(s,x,inputs,block.q);
          commitExpansion(s,x,inputs,block.target,block.count,block.old);
          if(block.refill||D.stop(x))break;
        }
      }else if(batchable&&x.tier!==1&&a.expand&&x.credit>=2&&level(x)>=D.selfGrowth){
        const block=yield* finishQuote(highExpansionQuote(s,x,wait),options);
        if(block){
          commitQuote(s,x,inputs,block.q);
          commitExpansion(s,x,inputs,block.target,block.count,block.old);
          if(block.refill||D.stop(x))break;
          if(options.rewardDeadline){options.onCommitProgress?.('science');yield;}
          if(block.count===D.blockLimit||(s.activeChallenge&&H.active(x)))continue;
        }
      }
      const q=yield* finishQuote(deviceQuote(s,x),options);
      commitQuote(s,x,inputs,q);
      if(!a.expand||!M.available(s,x,10n)||!full(x,'acc')||
         wait&&!(full(x,'joules')&&full(x,'power'))||!expand(s,x,inputs)||D.stop(x))break;
      if(options.rewardDeadline){options.onCommitProgress?.('science');yield;}
      // After a single purchase clears an old discount or the last seed,
      // retry the challenge's tier-aware quote before buying another row.
      if(batchable&&x.credit>=2&&!H.active(x)&&(!s.activeChallenge||level(x)<D.selfGrowth)){
        const batch=yield* finishQuote(expansionBatch(s,x,wait),options);
        if(batch){
          commitQuote(s,x,inputs,batch.q);
          commitExpansion(s,x,inputs,batch.target,batch.count);
          if(D.stop(x))break;
        }
      }
    }
  }
  function refresh(s,x){
    if(level(x)>=10n**16n){
      const [j,p]=M.engineeringGenerators(s,x);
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
    }else if(k==='stage'&&M.available(s,x,30000000000n)&&typeof v==='string'&&/^\d+$/.test(v)&&D.cmp(D.decimal(v),x.limit)>0&&(p.stages.length<24||p.stages.some(a=>a.limit===D.decimal(v)))){
      const limit=H.high(v)&&H.active(x)?H.encode(v):D.decimal(v);
      p.stages=p.stages.filter(a=>D.cmp(a.limit,limit)!==0);
      p.stages.push({limit,ratio:p.ratio,mode:p.mode});
      p.stages.sort((a,b)=>D.cmp(a.limit,b.limit));
    }else if(k==='clearStages')p.stages=[];
    else return false;
    if(!p.auto.research)release(x);
    else if(['mode','priority','selected'].includes(k))x.funds={};
    return true;
  }
  // The session loop seals the action boundary and advances this quote on its own clock.
  function createBatchWork(s,k){
    const R=W.Core.Runtime,source=active(s)&&Replay.view(s);
    const allowed=source&&!get(s).trial&&M.devices.includes(k);
    const fingerprint=()=>JSON.stringify([source,s.activeChallenge,s.challengeCompletions]);
    const key=allowed&&fingerprint();
    const [device,activeChallenge,challengeCompletions]=allowed?JSON.parse(key):[];
    const pricing={activeChallenge,challengeCompletions};
    const work=allowed&&deviceQuote(pricing,device,k);
    let q;
    let ready=!allowed,closed=false;
    const valid=()=>!closed&&R.getState()===s&&(!allowed||active(s)&&Replay.view(s)===source);
    return {
      valid,
      advance(deadline=Infinity){
        if(!valid())throw Error('批购状态已改变');
        if(!ready){q=advanceQuote(work,deadline);ready=!!q;}
        return {done:ready};
      },
      cancel(){closed=true;},
      commit(){
        if(!ready||!valid())throw Error('批购已取消或计算尚未完成');
        closed=true;
        if(!allowed||(q.tier?H.rank(q[k])===H.rank(source[k]):q[k]===BigInt(source[k]))||key!==fingerprint())return false;
        const candidate=W.Core.State.cloneForSimulation(s);
        const ok=R.withState(candidate,()=>execute(candidate,'buy',k,true,q));
        if(ok)R.setState(candidate);
        return ok;
      }
    };
  }
  // A speculative action cut owns no time until the first unit can actually be paid.
  // For a batch the full search still belongs to the cooperative quote.
  function canPurchaseAt(s,method,args=[]){
    const [op,k,v]=args,main=get(s);
    if(method!=='perform'||!main||!active(s))return false;
    const x=Replay.view(s);
    if(op==='reality'){
      if(main.replay||!main.reality)return false;
      if(['buy','confirm','batch'].includes(k))return Reality.purchaseFee(s,x,v,k==='confirm')!==null;
      return undefined;
    }
    if(main.trial&&op!=='sign')return false;
    if(op==='buy')return M.devices.includes(k)&&!full(x,k)&&
      (H.active(x)?H.canPay(x,x.token,cost(s,x,k)):D.cmp(x.token,cost(s,x,k))>=0);
    if(op==='research')return !reason(s,x,k)&&D.cmp(x.token,D.price(x,k))>=0;
    if(op==='expand')return canExpand(s,x)&&D.cmp(D.expansion(x).level,x.limit)>0;
    if(op==='sign')return k===true&&!W.Cultivation.Mystic?.frozen(s)&&!W.Cultivation.Adventurer?.inHeart(s)&&!main.replay&&!x.remaining&&D.cmp(x.token,'1')>=0;
    return undefined;
  }
  function perform(s,op,k,v){return execute(s,op,k,v,null);}
  function execute(s,op,k,v,prepared){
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
    if(op==='set'&&k==='deviceMode'){
      if(!has(s,31)||!Number.isInteger(v)||!C.deviceModes[v])return false;
      const current=Replay.view(s);
      current.prefs={...current.prefs,deviceMode:v};
      return true;
    }
    if(op==='set'&&k==='hideCompleted'){
      if(typeof v!=='boolean')return false;
      const current=Replay.view(s);
      current.prefs={...current.prefs,hideCompleted:v};
      return true;
    }
    if(op==='set'&&k==='gene'){
      if(!main.tech.G06||Replay.isolated(s))return false;
      main.prefs.auto.gene=!main.prefs.auto.gene;
      if(main.prefs.auto.gene&&!main.geneCooldown)main.geneCooldown=C.geneInterval;
      return true;
    }
    const x=JSON.parse(JSON.stringify(Replay.view(s))),t=x.tech,inputs=counters();
    if(op==='buy'||op==='expand')activate(s,x);
    let ok=false;
    switch(op){
      case 'buy':{
        if(!M.devices.includes(k))break;
        const count=v===true?null:1,from=x[k],balance=x.token;
        const q=prepared||advanceQuote(deviceQuote(s,x,k,count===1));
        if(!commitQuote(s,x,inputs,q))break;
        if(k==='acc'&&v===true)x.accBatch={from,to:x.acc,paid:q.tier?q.fee:D.sub(balance,x.token)};
        ok=true;
        break;
      }
      case 'expand':ok=expand(s,x,inputs);break;
      case 'discovery':
        if(won(s,2)&&Number.isInteger(k)&&(k===-1||C.relics[k]&&x.tech[C.relics[k][1]])){x.discovery=k;ok=true;}
        break;
      case 'geneTrain':{
        if(x.geneCooldown||Replay.isolated(s))break;
        const strength=geneStrength(s,x);
        if(!B.gt(strength,0))break;
        geneTrain(s,x,strength,1,x.age);
        x.geneCooldown=C.geneInterval;
        ok=true;break;
      }
      case 'research':ok=research(s,x,k);break;
      case 'sign':
        if(k===true&&!W.Cultivation.Mystic?.frozen(s)&&!W.Cultivation.Adventurer?.inHeart(s)&&!x.remaining&&pay(x,'1')){
          const tier=M.unlockedContract(s);
          delete x.offlineSettlement;
          x.remaining=tier.seconds;x.contractTier=tier.index;
          if(x.history.signed===undefined)x.history.signed=x.elapsed;
          ok=true;
        }
        break;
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
    if(x.replaying)return {replay:true,rate:M.tokenRate(s,x),generatorRates:x.tech.P01?M.engineeringGenerators(s,x):null,p:B.ZERO};
    // Scope these values to this read-only snapshot. Never reuse them after a purchase.
    const view=x.reality?W.Cultivation.RealityModel.view(s,x):null;
    const outputs=M.engineeringGenerators(s,x,null,view);
    const share=(v,values)=>B.gt(v,0)?B.div(v,B.max(v,values.reduce((a,b)=>B.add(a,b),B.ZERO))):B.ZERO;
    const S=W.Power.ScaleLogic;
    // Before other power sources open, the generator owns the entire credit.
    const solo=!s.activeChallenge&&!s.cultivation.additional?.length&&!s.focusPurchased&&!s.rockLevel&&
      !s.ghostBrainPurchased&&!s.ultimateIntentPurchased&&!B.gt(S.fiveSpiritStoneCount(),0);
    const p=solo?outputs[1]:M.generators(s,x,null,view)[1];
    return {space:Reality.capture(s,x,view,outputs),rate:M.tokenRate(s,x,x.foil,true,view),
      generatorRates:(x.tech.P01||x.tech.G06&&x.prefs.auto.gene)?outputs:null,
      p:!B.gt(p,0)?B.ZERO:solo?B.ONE:share(p,S.currentAutomaticPowerSourceGains())};
  }
  // The ledger owns elapsed wall time. Project only the deadline into game
  // seconds for segment splitting. Never consult the player's current speed.
  function contractBoundary(x,clockRatio=1){
    if(!x?.remaining||clockRatio===0)return Infinity;
    if(!(clockRatio>0&&Number.isFinite(clockRatio)))throw Error('终末契约时钟倍率无效');
    return W.Simulation.SettlementClock.divide(x.remaining,clockRatio);
  }
  const terminalDue=(x,dt)=>x.remaining>0&&x.remaining-dt<=1e-9;
  function advanceContract(s,elapsed,offline=false){
    const main=get(s);
    if(!main?.remaining||elapsed===0)return false;
    if(!Number.isFinite(elapsed)||elapsed<0||elapsed>main.remaining+1e-8)throw Error('终末契约需按到期时间分段');
    if(terminalDue(main,elapsed)){
      // Reality trials exit here. The infinity reset settles the live replay.
      delete main.trial;
      W.Cultivation.ScienceUniverse.liquidate(s,elapsed,offline);
      return true;
    }
    // Repeated fractions of a wall second (e.g. 0.5 / 1.2) must not
    // accumulate a visible extra tick over a multi-day contract.
    const previous=main.remaining, debit=elapsed+(main.contractRounding??0);
    const left=W.Simulation.SettlementClock.subtract(previous,debit);
    const rounding=debit-(previous-left);
    const {exactMicros}=W.Simulation.SettlementClock;
    if(rounding && !(exactMicros(previous)&&exactMicros(debit)&&exactMicros(left)))
      main.contractRounding=rounding;
    else if(main.contractRounding!==undefined)delete main.contractRounding;
    main.remaining=left;
    return false;
  }
  // Capture at segment entry: finishing a trial or liquidating can replace the active run.
  const advancesMainClock=(x,dt)=>!x||!(x.trial||x.replay||terminalDue(x,dt));
  function* settleParts(s,unit,options={}){
    const {seconds,science,plan}=unit,main=get(s),x=main?.replay||main;
    if(!x)return;
    let produced;
    const clock=W.Simulation.SettlementClock;
    x.elapsed=clock.add(x.elapsed,seconds);
    if(main.replay)main.elapsed=clock.add(main.elapsed,seconds);
    if(x.trial&&science&&active(s)){
      // The main limiter stays frozen, so the trial's Hm has one rate for this segment.
      Reality.settle(s,x,unit,Replay.rebuilding(s,x)?rebuildDuration(seconds):seconds);
    }else if(science&&active(s)){
      const prior={...x,tech:{...x.tech},stock:x.stock.slice()},inputs=counters();
      const online=!unit.options?.offline&&!unit.options?.frozenOffline;
      // Only the active main run or replay banks offline credit. Challenges keep their online rules.
      const earnCredit=online||!Replay.locked(s);
      activate(s,x);
      const speed=Replay.speed(s,x);
      const sustained=x.rebuild&&x.rebuild.best!=='0';
      const rebuilding=Replay.rebuilding(s,x);
      const bonus=sustained?Replay.boost(s,x):1;
      yield* growLimiter(s,x,seconds,unit,options);
      let duration=D.decimal(seconds);
      if(B.gt(bonus,1))duration=D.mul(duration,W.Core.BigNum.isDecimal(bonus)?D.decimal(bonus):bonus);
      else if(rebuilding)duration=rebuildDuration(seconds);
      if(earnCredit&&level(x)>=D.retain){
        Replay.setCredit(x,D.add(Replay.credit(x)??0,D.mul(seconds,W.Core.BigNum.isDecimal(speed)?D.decimal(speed):speed)));
      }
      const gain=D.production(science.rate,duration,unit.productionFactor||1,H.active(x));
      const opening=x.token;
      const payment=W.Core.IncomePool.decimalPayment(x,'token',opening,gain);
      x.age=clock.add(x.age,seconds);x.token=payment.balance;M.earned(x,'token',payment.received,x.token);
      produced=unit.flow?W.Simulation.RateReceipts.decimalCredit(unit.flow,'token',gain,opening,x.token,payment.received):gain;
      advanceGenes(s,x,seconds,science.generatorRates);
      naturalInputs(inputs,prior,science.generatorRates,gain,seconds*(unit.productionFactor??1));
      // Bidirectional supply still counts the actual credited power share.
      x.fed=String(B.add(x.fed,B.mul(plan.gains.power,science.p)));
      if(online){
        const credited=x.token;
        allocate(s,x,payment.received,unit.options?.deferAutomation);
        if(!unit.options?.deferAutomation)yield* automate(s,x,inputs,options);
        // Allocation reserves are still in stock. Include only real payments,
        // including the unretained stock cleared by an automatic expansion.
        W.Simulation.RateReceipts.decimalChange(unit.flow,'token',credited,x.token);
      }
      // Online automation spends first. Both paths keep at most one second at the current speed.
      if(earnCredit)Replay.capCredit(x,Replay.speed(s,x));
      drop(s,x,inputs,prior);
      if(main.replay)Replay.checkpoint(main);
      else {
        refresh(s,x);
        // Hm uses the same interval as Token, even if automation has since expanded.
        Reality.settle(s,x,unit,rebuilding?duration:seconds);
      }
    }
    if(main.remaining)advanceContract(s,W.Simulation.SettlementClock.multiply(seconds,unit.options?.clockRatio??1),
      !!unit.options?.offline&&!unit.options.historicalOnline);
    W.Core.Effects.invalidate();
    // Report gross production before the research and equipment debits.
    return produced;
  }
  function settle(s,unit){
    const parts=settleParts(s,unit);
    let next;
    do{next=parts.next();}while(!next.done);
    return next.value;
  }
  W.Cultivation.Science=Object.freeze({...M,pay,canExpand,seedPoints,reason,need,order,empireSlots,previewTokenRate,relicPreview,signalRate,cost,canPurchaseAt,perform,createBatchWork,train,geneAvailable,geneStrength,snapshot,deviceMode,contractBoundary,advanceContract,advancesMainClock,settleParts,settle});
}(window.WIS));
