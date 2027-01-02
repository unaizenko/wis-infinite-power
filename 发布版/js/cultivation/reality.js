(function defineRealityActions(W){
  'use strict';
  const R=W.Cultivation.RealityModel,C=W.Cultivation.RealityConfig,B=W.Core.BigNum,D=W.Cultivation.ScienceEconomy;
  const {run,stage,tier,achieved}=R, H=()=>W.Meta.HighMultiverse;
  const own=(object,key)=>Object.prototype.hasOwnProperty.call(object,key);
  const count=r=>r.fac.reduce((a,b)=>a+b,0);
  const techCount=r=>r.owned.filter(id=>id[0]!=='R').length;
  const facilities=C.facilities.map((_,i)=>'F'+i);
  const simulations=C.simulations.map((_,i)=>'S'+i);
  const projects=[...facilities,...C.items.map(v=>v[0])];
  const need=(i,n)=>B.mul([100,1000,100,20,3,500,3,10][i],B.pow([10,5,4,2,1.6,10,1.8,4][i],n));
  function init(x){
    x.reality=R.fresh();if(x.spaceStock){x.reality.stock=x.spaceStock;delete x.spaceStock;}
    if(x.prefs.reality==null)x.prefs.reality=R.options();
    if(x.wins==null)x.wins=Array(7).fill(false);
  }
  function recordOrder(s,x){
    if(x.trial||!x.reality?.high)return;
    const order=H().get(s).order;
    for(const row of [x.stats.total,x.stats.current])if(order!==row.order&&D.cmp(order,row.order)>0)row.order=order;
  }
  function mark(s,x){
    if(!x.reality||x.trial)return;
    recordOrder(s,x);
    const r=x.reality,k=tier(s,x);
    x.psionic=r.owned.includes("P22")?1+.03*R.view(s,x).Uc:1;
    if(x.universe===3&&r.boxTime==null){
      r.boxTime=r.age;
      if(x.history.boxFirst==null)x.history.boxFirst=r.age;
      x.history.boxBest=Math.min(x.history.boxBest??r.age,r.age);
    }
    if(r.owned.length===60&&r.complete==null)r.complete=r.age;
    const flags=[true,count(r)>=5,techCount(r)>=6,r.owned.some(id=>id[0]==='R'),k>=2,k>=3,
      k>=10,k>=20,k>=40,k>=60,k>=80,k>=99,x.universe===3,r.stock.every(Boolean),count(r)===48,r.owned.length===60,r.owned.includes('P26')];
    flags.forEach((v,i)=>{if(v&&!achieved(s,i+14))W.Meta.Achievements.record(s,'sci'+(i+14));});
    for(const key of x.universe===3?['universe','infiniteBox','systemMastery']:['universe']){
      if(!s.meta.achievements[key])W.Meta.Achievements.record(s,key);
    }
  }
  function progress(s,x){
    if(!x.reality)return 1;
    return R.relicProgress(s,x);
  }
  function extra(s,x,i,amount,room=Number.MAX_SAFE_INTEGER){
    const r=run(x);
    if(!r?.owned.includes('P27'))return 0;
    const points=r.bonus[i]+Math.min(100,tier(s,x))*amount;
    if(!Number.isSafeInteger(points))throw Error('科幻宝物奖励点无效');
    if(Math.floor(points/100)>room)return null;
    r.bonus[i]=points%100;
    return Math.floor(points/100);
  }
  // A drop and its P27/M05 extras must fit together. On a full inventory
  // leave both remainders and the unspent price untouched.
  function issue(s,x,i,stock,n,award,copy=false){
    const copies=copy?x.copies[i]+n:0,base=n*award;
    const next=stock+base+Math.floor(copies/5);
    if(!Number.isSafeInteger(next))return null;
    const bonus=extra(s,x,i,base,Number.MAX_SAFE_INTEGER-next);
    if(bonus===null)return null;
    if(copy)x.copies[i]=copies%5;
    return next+bonus;
  }
  function progressFactors(s,x){
    const factor=(achieved(s,24)&&tier(s,x)>=80?1.2:1)*(achieved(s,27)?1.1:1)*progress(s,x);
    const common=B.mul(W.Meta.Treasures.getTreasureChanceMultiplier(s),W.Meta.Achievements.otherShoreMultiplier(s));
    // Receipt-based sources already include their production multipliers.
    const empire=W.Cultivation.ScienceModel.won(s,2)?1.5:1;
    return {factor,common,empire};
  }
  function progressRate(s,x,i,base,sample=null){
    const r=run(x),f=sample?(sample.factors??(sample.factors=progressFactors(s,x))):progressFactors(s,x);
    const focus=r.owned.includes('P25')&&x.prefs.reality.focus===i?2:1;
    return B.mul(base,B.mul(f.common,f.factor*focus*f.empire));
  }
  function reward(s,x,i,base,sample=null){
    if(!B.gt(base,0))return;
    const r=run(x),award=Number(W.Meta.Treasures.getTreasureAwardMultiplier(s));
    if(!Number.isSafeInteger(award)||award<1)throw Error('现实宝物件数无效');
    let value=B.add(r.progress[i],progressRate(s,x,i,base,sample)),fee;
    while(B.gte(value,fee=need(i,r.stock[i]))){
      const next=B.sub(value,fee),n=D.dropCount(value,next,need,i,r.stock[i],award);
      const stock=issue(s,x,i+11,r.stock[i],n,award);
      if(stock===null)break;
      value=next;r.stock[i]=stock;
    }
    r.progress[i]=String(value);
  }
  function reason(s,x,id){
    const r=run(x),k=tier(s,x);
    if(!r)return '需创建单体宇宙';
    if(facilities.includes(id)){
      const i=+id[1];
      if(r.fac[i]>=C.facilities[i][1])return '已满级';
      if(r.id===6||i===4&&r.id===3)return '挑战禁用';
      return i===4&&k<2?'需多元宇宙':'';
    }
    if(simulations.includes(id))return r.owned.includes('M36')&&stage(x)===3?'':'需研究 M36';
    if(!own(C.byId,id))return '无此项目';
    const [,,level,deps]=C.byId[id];
    if(r.owned.includes(id))return '已研发';
    if(r.id===1&&id[0]==='G'||r.id===3&&level!==1||r.id===5&&id[0]==='R')return '挑战禁用';
    if(level<0&&stage(x)!==3)return '需无限盒子';
    if(level>k)return level===2?'需多元宇宙':'需 N^'+level;
    const missing=deps.filter(d=>!x.tech[d]&&!r.owned.includes(d));
    return missing.length?'需 '+missing.join('、'):'';
  }
  function cost(x,id,s){
    if(own(C.byId,id)){
      const price=BigInt(C.byId[id][4]);
      const repeat=s&&!x.trial&&id[0]!=='R'&&achieved(s,16)&&x.learned.includes(id);
      return String(repeat?(9n*price+9n)/10n:price);
    }
    const i=+id[1],r=run(x);
    if(id[0]==='S'){
      const [,start,ratio]=C.simulations[i];
      // Reject an impossible allocation before exponentiation. Even 3^3 exceeds 10,
      // so this price alone would exceed the 16 Mi-unit save envelope.
      if(r.sim[i]>=3*16*1024*1024)throw Error('模拟价格超出存档容量');
      return D.integerText(BigInt(start)*BigInt(ratio)**BigInt(r.sim[i]));
    }
    const [,,start,ratio]=C.facilities[i],v=BigInt(start)*BigInt(ratio)**BigInt(r.fac[i]);
    const discount=(r.owned.includes('R04')?1:0)+(s&&!x.trial&&x.returning&&achieved(s,15)&&count(r)<5?1:0);
    const divisor=5n**BigInt(discount);
    return String((v*4n**BigInt(discount)+divisor-1n)/divisor);
  }
  function debit(s,x,fee){
    const r=run(x);
    r.hm=D.sub(r.hm,fee);r.spent=D.add(r.spent,fee);
    if(r.reserve!=='0'&&D.cmp(r.reserve,r.hm)>0)r.reserve=r.hm;
    reward(s,x,5,fee);
  }
  function purchaseFee(s,x,id,override=false){
    if(typeof id!=='string'||reason(s,x,id))return null;
    const r=run(x),fee=cost(x,id,s);
    return D.cmp(override||r.reserve==='0'?r.hm:D.sub(r.hm,r.reserve),fee)<0?null:fee;
  }
  function purchase(s,x,id,override=false,floor=null){
    const r=run(x),fee=purchaseFee(s,x,id,override);
    if(fee===null||floor!==null&&floor!=='0'&&D.cmp(r.hm,D.add(floor,fee))<0)return false;
    debit(s,x,fee);
    if(id[0]==='F'){r.facSpent=D.add(r.facSpent||0,fee);r.fac[+id[1]]++;reward(s,x,4,1);}
    else if(id[0]==='S')r.sim[+id[1]]++;
    else{
      r.owned.push(id);if(!x.trial)W.Cultivation.ScienceModel.remember(x,id);
      if(id[0]==='R'&&id!=='R04'&&r.laws.length<R.slots(s,x))r.laws.push(id);
    }
    return true;
  }
  function feeFor(x){
    return stage(x)===1?'3500':!run(x).high?'45000':stage(x)===2?'200000000000':'0';
  }
  function reserve(s,x,gain='0'){
    const p=x.prefs.reality,r=run(x),fee=feeFor(x);
    if(fee==='200000000000'){
      r.reserve=p.strategy===2&&tier(s,x)>=99?(D.cmp(r.hm,fee)>0?fee:r.hm):'0';
    }else{
      const target=D.add(r.reserve,D.mul(gain,'0.28'));
      r.reserve=D.cmp(target,fee)>0?fee:target;
      if(D.cmp(r.reserve,r.hm)>0)r.reserve=r.hm;
    }
  }
  function preset(s,x,index){
    const p=x.prefs.reality,r=run(x);
    r.manualLaws=true;r.laws=p.presets[index].filter(id=>r.owned.includes(id)).slice(0,R.slots(s,x));
    p.boost=p.targets[index];
  }
  function recommend(s,x){
    const r=run(x);
    if(r.manualLaws||r.owned.includes('P36'))return;
    const ids=['R12','R07','R03','R05','R08','R11','R06','R10','R09','R01','R02'];
    r.laws=ids.filter(id=>r.owned.includes(id)).slice(0,R.slots(s,x));
  }
  function rankChanged(s,x){
    const p=x.prefs.reality;
    run(x).reserve='0';reserve(s,x);recommend(s,x);
    if(run(x).owned.includes('P21')||achieved(s,17)){
      const i=p.switchAt.indexOf(tier(s,x));
      if(i!==-1)preset(s,x,i);
    }
  }
  function pointReserve(s,x){
    const p=x.prefs.reality;
    return x.trial?'0':D.add(p.hold,p.protect&&(run(x).high&&H().unlocked(s)||achieved(s,23))&&!W.Meta.Infinity.has(s,'C8')?'1e9':0);
  }
  function promote(s,x,auto=false){
    const r=run(x),p=x.prefs.reality,Hm=H(),k=tier(s,x);
    if(!r.high||k<3)return false;
    if(auto&&(!x.trial&&W.Cultivation.Mystic?.autoStop(s)||k>=p.stop||(!p.ascend&&(x.trial||!Hm.automaticEnabled(s)))))return false;
    if(x.trial){
      const cost=Number(Hm.price(String(k)));
      if(k>=99||r.points<cost||D.cmp(r.h,10)<0)return false;
      r.points-=cost;r.k++;W.Core.IncomePool?.clear(r,'h');r.best=r.h=D.decimal(B.pow(r.h,1/r.k));
    }else{
      const v=Hm.preview(s);
      if(!v.allowed)return false;
      const I=W.Meta.Infinity,A=W.Core.Amount;
      const hold=pointReserve(s,x);
      if(auto&&A.compare(I.quantity(s),A.add(A.from(hold),v.costQuantity??A.from(v.cost)))<0)return false;
      return Hm.promote(s); // Shared promotion publishes the reward too.
    }
    promoted(s,x);return true;
  }
  function promoted(s,x){
    if(!run(x)?.high)return;
    recordOrder(s,x);
    reward(s,x,6,1);rankChanged(s,x);
  }
  // The panel, manual breakthrough and automation must compare the same
  // unprojected coefficient. A quoted 1,000 can still be one digit short.
  function coefficientGate(s,x){
    const k=tier(s,x),r=run(x),A=W.Core.Amount,U=W.Meta.UniverseCoefficients;
    const target=k===1?1000:10;
    if(x.trial){
      const v=k===1?r.n:k===2?r.b:r.h;
      return {met:D.cmp(v,target)>=0,missing:()=>D.projectBalance(D.sub(target,v))};
    }
    const amount=k<3?U.quantity(s,U.keys[k-1]):A.field(H().get(s));
    return {met:A.compare(amount,target)>=0,missing:()=>A.project(A.subtract(target,amount))};
  }
  function advance(s,x,auto=false){
    const r=run(x),k=tier(s,x),fee=feeFor(x),I=W.Meta.Infinity,A=W.Core.Amount;
    if(stage(x)===3||D.cmp(r.hm,fee)<0)return false;
    if(k===1){
      if(!I.has(s,'C5')||!coefficientGate(s,x).met)return false;
      if(x.trial)r.k=2;else x.universe=2;
    }else if(!r.high){
      if(!I.has(s,'C6')||!coefficientGate(s,x).met)return false;
      r.high=true;
      if(x.trial){
        r.k=3;r.points-=500;W.Core.IncomePool?.clear(r,'h');r.best=r.h=D.decimal(B.pow(r.b,1/3));
        reward(s,x,6,1);
      }else if(!H().unlocked(s)){
        if(auto&&A.compare(I.quantity(s),A.from(D.add(500,pointReserve(s,x))))<0||!H().promote(s)){r.high=false;return false;}
      }else r.restoredAt=r.age;
    }else{
      if(x.trial||!I.has(s,'C8')||k<99||!coefficientGate(s,x).met)return false;
      x.universe=3;
    }
    debit(s,x,fee);rankChanged(s,x);return true;
  }
  function goal(r){
    return r.id===3?D.cmp(r.n,C.cageTarget)>=0:r.k>=[2,3,3,0,5,10,10][r.id];
  }
  function finish(s,x){
    if(x.trial&&goal(x.trial)){
      const id=x.trial.id;
      W.Meta.Challenges.noteWin(s.meta.challenges,'reality'+id,!!x.wins[id]);
      x.wins[id]=true;delete x.trial;return true;
    }
    return false;
  }
  const highPriority=new Set(['G27','G28','G30','G33','G34','M27','M29','M31','M34','P27','P29','P33','R07']);
  function automate(s,x){
    const p=x.prefs.reality,r=run(x);
    for(let i=0;i<220;i++){
      const k=tier(s,x),box=r.high&&stage(x)===2,collect=p.strategy===3&&box&&k>=99;
      const allowed=(!box?p.auto:p.box)&&!collect;
      if(allowed&&advance(s,x,true)){if(finish(s,x))return;continue;}
      if(promote(s,x,true)){if(finish(s,x))return;continue;}
      const research=achieved(s,2)&&x.prefs.auto.research;
      if(!collect&&!p.upgrade&&!research)break;
      const choices=projects.filter(id=>!reason(s,x,id));
      if(collect&&!choices.length&&p.box&&advance(s,x))continue;
      const priority=new Set();
      if(p.strategy===1||p.strategy===2){
        const add=id=>{
          if(!C.byId[id]||r.owned.includes(id)||priority.has(id))return;
          priority.add(id);C.byId[id][3].forEach(add);
        };
        for(const id of highPriority)if(C.byId[id][2]<=k)add(id);
      }
      const weight=id=>p.order.includes(id)?p.order.indexOf(id):99;
      const available=D.sub(r.hm,r.reserve).split('.')[0];
      let best;
      for(const id of choices){
        if(p.blocked.includes(id)||!(id[0]==='F'?p.upgrade:research&&W.Cultivation.ScienceModel.known(x,id)))continue;
        const fee=cost(x,id,s);
        if(D.comparePrice(fee,available)>0)continue;
        const high=Number(priority.has(id)),order=weight(id);
        if(!best||(best.high-high||order-best.order||D.comparePrice(fee,best.fee)||id.localeCompare(best.id))<0)
          best={id,fee,high,order};
      }
      if(!best||!purchase(s,x,best.id))break;
      if(best.id[0]==='R')recommend(s,x);
    }
    if(!x.trial&&achieved(s,2)&&r.owned.length===60&&count(r)===48){
      for(const i of p.sim)purchase(s,x,'S'+i,false,p.floor);
    }
  }
  function toggle(list,id){
    const i=list.indexOf(id);
    if(i<0)list.push(id);else list.splice(i,1);
  }
  function edit(s,x,kind,v){
    if(!x.reality)return false;
    const r=run(x),p=x.prefs.reality;
    if(kind==='start'&&!W.Cultivation.Mystic?.frozen(s)&&Number.isInteger(v)&&C.trials[v]&&!s.activeChallenge&&!W.Cultivation.Adventurer?.inHeart(s)&&!x.trial&&achieved(s,C.trialUnlock[v])){
      x.trial=R.fresh(v);return true;
    }
    if(kind==='exit'&&x.trial){delete x.trial;return true;}
    if(kind==='advance')return advance(s,x);
    if(kind==='promote')return promote(s,x);
    if(kind==='buy'||kind==='confirm')return purchase(s,x,v,kind==='confirm');
    if(kind==='batch'&&(facilities.includes(v)||simulations.includes(v))){
      let n=0;
      while(n<100&&purchase(s,x,v))n++;
      return n>0;
    }
    if(kind==='law'&&typeof v==='string'&&v[0]==='R'&&v!=='R04'&&r.owned.includes(v)&&!r.owned.includes('P36')){
      if(!r.laws.includes(v)&&r.laws.length>=R.slots(s,x))return false;
      r.manualLaws=true;toggle(r.laws,v);return true;
    }
    if(kind==='boost'&&r.owned.includes('P36')&&C.enhanced.includes(v)&&r.owned.includes(v)){
      p.boost=p.boost===v?'':v;return true;
    }
    if(kind==='focus'&&Number.isInteger(v)&&C.relics[v]&&r.owned.includes('P25')){p.focus=v;return true;}
    if(['save','load','switchAt'].includes(kind)&&Array.isArray(v)){
      const [i,level]=v;
      if(!Number.isInteger(i)||i<0||i>2||!(r.owned.includes('P21')||achieved(s,17)))return false;
      if(kind==='save'){p.presets[i]=r.laws.slice();p.targets[i]=p.boost;}
      else if(kind==='load')preset(s,x,i);
      else if(Number.isSafeInteger(level)&&level>=0)p.switchAt[i]=level;
      else return false;
      return true;
    }
    if(kind==='recommend'){r.manualLaws=false;recommend(s,x);return true;}
    if(kind==='strategy'&&Number.isInteger(v)&&v>=0&&v<=3){p.strategy=v;reserve(s,x);return true;}
    if(kind==='priority'&&own(C.byId,v)&&W.Cultivation.ScienceModel.known(x,v)){
      p.order=[v,...p.order.filter(t=>t!==v)];return true;
    }
    if(kind==='block'&&own(C.byId,v)){toggle(p.blocked,v);return true;}
    if(kind==='sim'&&Number.isInteger(v)&&C.simulations[v]&&achieved(s,2)){toggle(p.sim,v);return true;}
    if(kind==='stop'&&Number.isSafeInteger(v)&&v>=3){p.stop=v;return true;}
    if(['floor','hold'].includes(kind)&&typeof v==='string'&&/^\d{1,200}(e\d{1,3})?$/.test(v)){
      p[kind]=D.decimal(v);return true;
    }
    if(kind==='upgrade'||(kind==='ascend'&&(r.high||achieved(s,19)))||(kind==='protect'&&(r.high||achieved(s,23)))){
      p[kind]=!p[kind];return true;
    }
    const gates={auto:2,box:2};
    if(own(gates,kind)&&achieved(s,gates[kind])){p[kind]=!p[kind];return true;}
    return false;
  }
  function perform(s,kind,v){
    const systems=s.cultivation.systems,old=systems.science,meta=s.meta;
    if(old?.replay)return false;
    const x=JSON.parse(JSON.stringify(old));
    let ok=false;
    try{
      systems.science=x;
      if(!edit(s,x,kind,v))return false;
      finish(s,x);
      W.Cultivation.Science.validate(x);
      mark(s,x);
      ok=true;return true;
    }finally{
      if(!ok){systems.science=old;if(s.meta!==meta)s.meta=meta;}
      W.Core.Effects.invalidate();
    }
  }
  function previewHm(s,x,view=null){
    return W.Simulation.Compensation.preview(s,'hm',R.hm(s,x,view));
  }
  const rateKeys=['universeCoefficient','multiverseCoefficient','highMultiverseCoefficient','infiniteBoxCoefficient'];
  function previewRates(s,x,preview=null,view=null,outputs=null){
    return R.rates(s,x,preview,view,outputs).map((rate,i)=>
      W.Simulation.Compensation.previewProduction(s,rateKeys[i],rate));
  }
  function capture(s,x,view=null,outputs=null){
    if(!x.reality)return;
    const rates=R.rates(s,x,null,view,outputs);
    let shares;
    if(!x.trial&&s.cultivation.additional?.length){
      const U=W.Meta.UniverseCoefficients,all=U.rates(s,null,null,true),ours=rates;
      shares=ours.map((value,i)=>{
        const total=i===2?H().rate(s,true):all[U.keys[i===3?2:i]];
        return B.gt(total,0)?B.min(1,B.div(value,total)):B.ZERO;
      });
    }
    return {hm:R.captureHm(s,x,view),rates,k:tier(s,x),trial:!!x.trial,shares};
  }
  function settle(s,x,unit,hmSeconds=unit.seconds){
    const shot=unit.science.space;
    if(!shot||!x.reality)return;
    const r=run(x),seconds=unit.seconds,offline=unit.options?.offline||unit.options?.frozenOffline;
    const factor=unit.productionFactor||1,dt=D.mul(seconds,factor);
    const duration=hmSeconds===seconds?dt:D.mul(hmSeconds,factor);
    const income=B.isDecimal(shot.hm)&&(shot.hm.layer>1||shot.hm.layer===1&&Math.abs(shot.hm.mag)>=4096)?
      W.Cultivation.ScienceTier.times(shot.hm,duration):D.mul(shot.hm,duration);
    const opening=r.hm,T=W.Simulation.RateReceipts;
    const payment=W.Core.IncomePool.decimalPayment(r,'hm',opening,income);
    r.age=W.Simulation.SettlementClock.add(r.age,seconds);r.hm=payment.balance;
    const credited=r.hm;
    if(unit.flow)T.decimalCredit(unit.flow,'hm',income,opening,credited);
    if(!x.trial)W.Cultivation.ScienceModel.earned(x,'hm',payment.received,r.hm);
    if(D.cmp(r.hm,r.peak)>0)r.peak=D.credited(r.peak,r.hm);
    reserve(s,x,payment.received);
    // Normal drops change only stock, progress and bonus, none of which
    // feeds these factors. A trial posts n/b/h in this loop, so its next
    // reward must re-read the just-credited inputs. Never span automation.
    const sample=x.trial?null:{factors:null};
    reward(s,x,0,D.project(income),sample);
    const keys=[...W.Meta.UniverseCoefficients.keys];keys.splice(2,0,H().key);
    for(let i=0;i<4;i++){
      let delta;
      if(x.trial){
        if(i===3)continue;
        const key=['n','b','h'][i];
        delta=D.mul(shot.rates[i],D.mul(dt,W.Cultivation.ScienceModel.contractMultiplier(x)));
        const before=r[key];
        r[key]=W.Core.IncomePool.decimal(r,key,r[key],delta);
        if(unit.flow)T.decimalCredit(unit.flow,'trial'+key.toUpperCase(),delta,before,r[key]);
        if(i===2&&D.cmp(r.h,r.best)>0)r.best=r.h;
      }else{
        if(!B.gt(shot.rates[i],0))continue;
        const key=keys[i],gross=unit.plan.gains[key];
        delta=gross??B.mul(shot.rates[i],B.mul(dt,W.Cultivation.ScienceModel.contractMultiplier(x)));
        if(shot.shares)delta=B.mul(delta,shot.shares[i]);
      }
      reward(s,x,[1,2,3,7][i],delta,sample);
      if(i===2&&shot.k>=99)reward(s,x,6,B.div(delta,100),sample);
    }
    if(!finish(s,x)&&!offline&&!unit.options?.deferAutomation)automate(s,x);
    if(unit.flow&&run(x)===r)T.decimalChange(unit.flow,'hm',credited,r.hm);
    mark(s,x);
  }
  W.Cultivation.Reality=Object.freeze({init,mark,progress,progressRate,debit,extra,issue,need,reason,cost,purchaseFee,feeFor,coefficientGate,perform,previewHm,previewRates,capture,settle,promoted,projects});
})(window.WIS);
