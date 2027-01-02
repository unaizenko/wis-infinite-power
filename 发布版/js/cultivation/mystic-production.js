(function defineMysticProduction(W){
  'use strict';
  const C=W.Cultivation.MysticConfig,M=W.Cultivation.Mystic,D=W.Cultivation.ScienceEconomy;
  const {BigNum:B,Effects:E}=W.Core;
  const {get,has,idx,won,quest,grant,arr,top,product,U,scaled,standard,knowledge,ratio}=M;
  const eternal=s=>W.Meta.Achievements.has(s,'eternalWitness');
  const award=(s,n)=>W.Meta.Achievements.record(s,'mys'+n);
  const alt=C.sheets[17].map(id=>C.recipes[id].to);
  const nextNeeds=new Map(),lights=new Map();
  function need(id,n){
    const key=id+':'+n;
    let price=nextNeeds.get(key);
    if(price)return price;
    const def=C.treasures[id];
    price=String(def.price);
    let scale=String(def.growth);
    for(let k=n;k;k=Math.floor(k/2)){
      if(k%2)price=D.mul(price,scale);
      if(k>1)scale=D.mul(scale,scale);
    }
    if(nextNeeds.size>=128)nextNeeds.delete(nextNeeds.keys().next().value);
    nextNeeds.set(key,price);
    return price;
  }
  function treasureFactors(s,opening){
    const T=W.Meta.Treasures,Z=W.Meta.Achievements;
    // Shared rewards are posted before this private ledger is advanced.
    // Do not read a newly awarded cosmic will back into this interval.
    const common=opening?.common??D.decimal(B.mul(T.getTreasureChanceMultiplier(s),Z.ordinaryTreasureRequirementDivisor(s)));
    const pieces=opening?.pieces??B.toNumber(T.getTreasureAwardMultiplier(s));
    return {common,pieces,progress:product(common,has(s,14)?1.5:1)};
  }
  function treasureCredit(s,id,value,factors=treasureFactors(s),thirds=false){
    const x=get(s);
    const unit=id<8?3:1;
    let p=D.add(x.progress[id],product(value,thirds?1:unit,factors.progress,id===x.track&&has(s,15)?2:1));
    let n=x.items[id],price=product(need(id,n),unit);
    while(D.cmp(p,price)>=0){
      p=D.sub(p,price);n+=factors.pieces;price=product(need(id,n),unit);
    }
    return {progress:p,count:n,need:price};
  }
  function earn(s,id,value,factors,thirds=false){
    const x=get(s),{progress,count:n}=treasureCredit(s,id,value,factors,thirds);
    x.progress[id]=progress;
    if(n===x.items[id])return;
    x.items[id]=n;
    if(!has(s,14)&&x.items.filter(Boolean).length>=8)award(s,14);
    if(!has(s,15)&&x.items.slice(0,8).every(Boolean))award(s,15);
  }
  function lightThreshold(level){
    let t=lights.get(level);
    if(!t){
      t=D.mul(300,D.sub(U(level+1),1));
      if(lights.size>=96)lights.delete(lights.keys().next().value);
      lights.set(level,t);
    }
    return t;
  }
  function peak(previous,wallet){
    if(D.cmp(wallet,lightThreshold(previous+1))<0)return previous;
    let t=Math.max(previous+1,Math.floor(B.toNumber(B.log10(D.project(wallet)))/Math.log10(4))-4);
    while(D.cmp(wallet,lightThreshold(t))<0)t--;
    while(D.cmp(wallet,lightThreshold(t+1))>=0)t++;
    return t;
  }
  function challengeAllowed(s,id){
    const x=get(s),n=C.challenges.findIndex(row=>row.id===id);
    return !!x&&n>=0&&x.h.ritual>=[2,3,5,6,10,13][n]&&(n<5||W.Meta.Infinity.has(s,'C1'));
  }
  function goal(s,id){
    const x=get(s);
    if(!M.enabled(s))return false;
    switch(id){
      case 'mysticQuest0':return top(x)>=5&&x.books.length>=10&&x.ritual>=1&&M.list(x).length===1;
      case 'mysticQuest1':return M.list(x).length>=3;
      case 'mysticQuest2':return x.birth===0&&x.r[0]>=3&&x.books.includes(C.restated[0])&&M.list(x).length>=3;
      case 'mysticQuest3':return x.ritual>=6;
      case 'mysticQuest4':return x.ritual>=9&&x.r.filter(v=>v>=18).length>=5;
      case 'mysticQuest5':return x.ritual===13&&M.firstPower(s);
      default:return false;
    }
  }
  function complete(s,id){
    const x=get(s),i=C.challenges.findIndex(row=>row.id===id);
    if(x&&i>=0){grant(x.h.won,i);check(s);}
  }
  function check(s){
    const x=get(s);
    if(!x||M.frozen(s))return;
    const {h,world:a}=x,k=knowledge(x),n=M.list(x).length;
    const checks=[x.books.some(id=>id>=8&&id<32),h.ritual>=1,n>=2,x.ritual>=3,n>=4,
      k.grand.length>=1,n>=8,h.world>=1,h.boxes.length>0,x.paths.some(id=>M.side(C.recipes[id])),
      alt.some(id=>C.paths[id].every(path=>h.paid.includes(path))),h.books.length>=50,h.books.length===116,
      k.d.every(depth=>depth===5),x.items.filter(Boolean).length>=8,x.items.slice(0,8).every(Boolean),
      h.won.length>=3,h.won.length===6,h.best>=1200000,a.books.length===8,h.order>=10,
      a.stage>=3&&BigInt(a.order)>=40n&&a.redone.includes(5),h.order>=80,h.boxes.length===8];
    for(let i=0;i<checks.length;i++)if(checks[i]&&!has(s,i))award(s,i);
    if(a.stage){
      if(a.redone.length){
        const score=M.rewards(s,x);
        for(let id=0;id<3;id++)if(M.veilAllowed(a,score,id))grant(h.sealed,id);
      }
      if(!W.Meta.Achievements.has(s,'universe'))W.Meta.Achievements.record(s,'universe');
      if(!W.Meta.Achievements.has(s,'systemProficiency'))W.Meta.Achievements.record(s,'systemProficiency');
      if(a.stage===4){
        if(!W.Meta.Achievements.has(s,'infiniteBox'))W.Meta.Achievements.record(s,'infiniteBox');
        if(!W.Meta.Achievements.has(s,'systemMastery'))W.Meta.Achievements.record(s,'systemMastery');
      }
    }
    const cards=[x.birth>=0,h.reads,h.books.includes(81),h.books.includes(38),h.books.includes(53),
      h.books.includes(90),h.fold,h.entered>=4,h.rank>=10,k.grand.length,h.books.includes(98),x.collated.length,
      x.folds.length>=4,h.books.includes(103),x.seats.filter(id=>id>=0).length>=2,h.books.includes(40),h.won.includes(3),
      h.ritual>=9,h.pages[4]===5,h.ritual>=10,false,h.world>=1];
    cards.forEach((yes,j)=>{if(yes)grant(h.journey,j);});
    k.d.forEach((d,i)=>{h.depth[i]=Math.max(h.depth[i],d);});
    if(x.ritual>=3){
      const {arts,live}=M.context(s);
      if(x.chorusMs===undefined&&live.every(Boolean)){
        x.chorusMs=x.elapsed;h.chorus=true;
      }
      for(let j=0;j<2;j++)if(arts[x.selected[j]])x.locked[j]=true;
    }
    if(x.proof&&!x.proof.expired&&M.ordinary(s)&&!M.proofActive(s,x))x.proof.expired=true;
  }
  const countWins=s=>{
    let n=0;
    if(get(s))for(let i=0;i<6;i++)if(won(s,i))n++;
    return n;
  };
  // Keep both multipliers on the segment, including across private 100 ms
  // repricing. Only previews may infer eligibility from the remaining balance.
  function combined(s,factor){
    return product(factor,W.Cultivation.Science.contractMultiplier(s.cultivation.systems.science));
  }
  const previewMultiplier=s=>combined(s,W.Simulation.Compensation.previewFactor(s));
  function localPlan(s,o,opening=null,factor=opening?.factor??W.Simulation.Compensation.incomeFactor(s),previous=null){
    const multiplier=opening?.multiplier??combined(s,factor);
    const exponent=opening?.exponent??W.Core.Penalties.cultivationGainExponent(s);
    const inputs=exponent===1?null:[];
    return {exponent,factor,multiplier,inputs,rates:M.efficiencies(o,exponent,inputs,previous),factors:treasureFactors(s,opening?.factors),
      supply:o.x.world.stage===4?M.lift(o)[4]:1};
  }
  function productionPlan(s,factor){
    const o=M.view(s),plan=localPlan(s,o,null,factor);
    if(o.x.world.stage){
      plan.shares=M.shares(s);plan.stocks=M.rawKeys.map((_,j)=>M.stock(s,j));
    }
    return plan;
  }
  // Track the pre-cut amount in the wallet's own units. Publish the
  // difference once per segment, never once per private 100 ms tick.
  function expect(target,id,amount,ticks=1){
    if(amount==='0')return;
    const gain=ticks===1?amount:D.mul(amount,ticks);
    target[id]=target[id]?D.add(target[id],gain):gain;
  }
  function tickWindow(o,added,ms,eligible,expected){
    const {x,i,w,d,amp,late,truth,window,phase,rho}=o;
    const lambda=M.pulse(o);
    if(w[5]&&added!=='0'){
      const pulse=product(added,w[5],D.add(.1,D.mul(.052,d[5])),amp,lambda);
      window.amount=D.add(window.amount,pulse);
    }
    window.ms+=ms;
    if(window.ms<phase.window)return;
    if(!w[5]){
      window.ms%=phase.window;
      window.amount=window.echo='0';
      return;
    }
    if(window.ms>phase.window)throw Error('复现须分窗结算');
    let next='0';
    if(w[5]&&eligible){
      const t=standard(o.R,o.proof);
      const limit=product(t,w[5],(late&&i!==5?.22:.15)+.10*rho(5),lambda);
      const extra=M.moneyMin(limit,D.add(window.amount,window.echo));
      if(expected)expect(expected.stock,i,extra);
      const before=x.stock[i];
      x.stock[i]=W.Core.IncomePool.decimal(x,'stock'+i,before,extra,M.creditStock);
      M.recordIncome(x,i,x.stock[i],D.sub(x.stock[i],before));
      if(truth===5)next=M.moneyMin(D.mul(window.amount,.46),D.mul(t,.065));
    }
    window.ms=0;window.amount='0';window.echo=next;
  }
  function streams(o,plan,ms){
    const rows=[],{x,i,own,r}=o;
    for(const id of own){
      const rate=plan.rates[id];
      if(!rate)continue;
      // Multiply the exact decimal stream before allocation, precision and
      // inherited receipts. Do not inflate the clock or a carried balance.
      const total=product(U(r[id]),rate,ms/1000,plan.multiplier),a=x.world;
      const fraction=a.stage===4?a.allocation[id]:0;
      const saving=fraction?scaled(product(total,fraction/100,plan.supply)):'0';
      const amount=scaled(fraction?D.mul(total,(100-fraction)/100):total);
      rows.push({id,amount,saving,full:Math.min(2,rate*Number(plan.multiplier)*((100-fraction)/100))*(ms/1000)});
    }
    return rows;
  }
  // Repeat the very same downward credit at each beat, on an integer grid.
  // Adjacent equal increments may share their decimal conversion. The grid
  // changes precisely at 3 * 10^k, including the first credit after a fee.
  function creditSeries(before,amount,ticks,record=false,owner=null,key=null){
    if(amount==='0')return {after:before,parts:record?[[ticks,'0']]:null};
    const policy=W.Core.ResourcePrecision;
    if(!policy?.active())return {after:D.add(before,D.mul(amount,ticks)),parts:record?[[ticks,amount]]:null};
    const dec=t=>t.includes('.')?t.length-t.indexOf('.')-1:0;
    const pool=W.Core.IncomePool,saved=owner?pool.decimalReserve(owner,key):'0';
    const scale=Math.max(dec(before),dec(amount)+policy.places,dec(saved));
    const raw=t=>BigInt(t.replace('.',''))*10n**BigInt(scale-dec(t));
    const format=n=>{
      if(!n)return '0';
      const t=String(n).padStart(scale+1,'0');
      return (t.slice(0,-scale)+'.'+t.slice(-scale)).replace(/0+$/,'').replace(/\.$/,'');
    };
    const delta=raw(amount),parts=record?[]:null;
    let balance=raw(before),step=0n,ceiling=0n,last=-1n;
    let pending=raw(saved),released=false;
    // A rounded series often alternates between the same two increments.
    // Share only their exact spelling within this scale. Always settle each
    // tick, including changes to the grid and bounded reserve.
    const labels=record?new Map([[delta,amount],[0n,'0']]):null;
    // Use the same grid for an individual tick and a release. It can change
    // within this batch, including when a release crosses a power of ten.
    const floor=total=>{
      if(total>=ceiling){
        const digits=String(total);
        step=3n*10n**BigInt(digits.length-(digits[0]<'3'?1:0)-policy.places);
        ceiling=step*10n**BigInt(policy.places);
      }
      return total/step*step;
    };
    function append(increase){
      if(last!==increase){
        let label=labels.get(increase);
        if(label===undefined){label=format(increase);labels.set(increase,label);}
        parts.push([0,label]);
      }
      parts[parts.length-1][0]++;
      last=increase;
    }
    for(let i=0;i<ticks;i++){
      const total=balance+delta+pending;
      const next=floor(total);
      const increase=next>balance?next-balance:0n;
      if(owner){
        if(increase>delta)released=true;
        pending=total-balance-increase;
        // Keep even a long, mixed-precision series bounded at each tick.
        if(pending>=pool.decimalLimit){
          const cut=10n**BigInt(String(pending).length-pool.decimalDigits);
          pending=pending/cut*cut;
        }
      }
      balance+=increase;
      if(record)append(increase);
      // After landing on this grid, each remaining credit pays either
      // floor(delta/step) units or one more. Only use this recurrence
      // when no rounding boundary or reserve truncation can intervene.
      const left=ticks-i-1;
      if(i===0&&owner&&left>=2&&balance===next&&step<=pool.decimalLimit){
        const end=balance+pending+delta*BigInt(left);
        if(end<ceiling){
          const low=delta/step*step,carry=delta-low;
          if(record){
            const high=low+step;
            for(let j=0;j<left;j++){
              pending+=carry;
              if(pending>=step){pending-=step;released=true;append(high);}
              else append(low);
            }
          }else{
            pending+=carry*BigInt(left);
            if(pending>=step){released=true;pending%=step;}
          }
          balance=end-pending;
          break;
        }
      }
    }
    if(owner&&(pending||saved!=='0'))pool.saveDecimal(owner,key,format(pending),released);
    return {after:format(balance),parts};
  }
  function boundary(o,left){
    const {x,window,phase}=o;
    // With no wheel weight an aligned empty window changes no income.
    // Keep off-grid boundaries: they can still split a rounded credit.
    const split=o.w[5]||window.ms%100!==x.elapsed%100;
    let ms=Math.min(left,split?phase.window-window.ms:Infinity,10000-x.elapsed%10000);
    if(o.i===5)ms=Math.min(ms,(phase.crest?phase.period:phase.period*2/3)-phase.time);
    return ms;
  }
  // Only combine whole private beats with a constant formula. Before a
  // treasure, a threshold or a selected ritual changes, end the run early.
  // The crossing itself goes through the normal single-beat path.
  function batch(s,o,plan,ms,expected){
    const {x,books,i,live,r}=o;
    if(x.elapsed%100||ms<200)return 0;
    let ticks=Math.floor(ms/100);
    const rows=streams(o,plan,100);
    const cap=(v,threshold,increment,reserve='0')=>{
      if(ticks<2||increment==='0'||D.cmp(v,threshold)>=0)return;
      // Only settled stock can enable a rite. Pending income can shorten
      // the run, even if a fee has left it larger than the remaining gap.
      const upper=reserve==='0'?v:D.add(v,reserve);
      const enough=n=>D.cmp(D.add(upper,D.mul(increment,n)),threshold)>=0;
      if(!enough(ticks))return;
      let lo=0,hi=ticks;
      while(hi>lo+1){
        const mid=(lo+hi)>>1;
        if(enough(mid))hi=mid;else lo=mid;
      }
      ticks=lo;
    };
    const stop=(id,receipt)=>cap(x.progress[id],D.mul(need(id,x.items[id]),id<8?3:1),
      product(receipt,plan.factors.progress,id===x.track&&has(s,15)?2:1));
    // Preview ceases as soon as the next named principle is affordable.
    // Both the ordinary route and a legal mirror split can cross that line.
    const target=o.R<30&&x.preview.some(Boolean)?M.entryTarget(o):-1;
    let entryCost=null,mirrorCost=null;
    if(target>=0&&x.subs.includes(target)&&!M.enterReason(o,target)&&!M.delayedEntry(o,target)){
      entryCost=M.cost(o,'enter',M.priceR(x,o.own.length),20*o.own.length);
      if(i===4&&r[i]===o.R&&r[x.mirror]>=o.R-1)mirrorCost=D.mul(entryCost,.4);
    }
    for(const {id,amount} of rows){
      // A release can advance an unlock or an item boundary earlier.
      const reserve=W.Core.IncomePool.decimalReserve(x,'stock'+id);
      if(entryCost)cap(x.stock[id],entryCost,amount,reserve);
      if(mirrorCost&&(id===i||id===x.mirror))cap(x.stock[id],mirrorCost,amount,reserve);
      if(live[5])cap(x.stock[id],D.mul(standard(r[id],o.proof),.5),amount,reserve);
      // A subprecision credit that leaves the wallet untouched cannot fund
      // a receipt later in the same constant-rate run.
      if(books.owns.has(id+8))stop(id,D.add(amount,reserve));
    }
    // Independent time-based treasure progress uses heart and compensation
    // only, like other progress sources. Never multiply point receipts again.
    const progress=product(.1,plan.factor);
    if(live.includes(true))stop(10,progress);
    if(books.grand.length)stop(11,progress);
    if(ticks<2)return 0;
    let added='0';
    const contributions=[];
    for(const {id,amount,saving,full} of rows){
      if(expected){expect(expected.stock,id,amount,ticks);expect(expected.private,id,saving,ticks);}
      if(saving!=='0'){
        const prior=x.world.private[id];
        x.world.private[id]=creditSeries(prior,saving,ticks,false,x.world,'stock'+id).after;
        M.recordIncome(x,id,x.world.private[id],D.sub(x.world.private[id],prior),true);
      }
      const before=x.stock[id],{after,parts}=creditSeries(before,amount,ticks,true,x,'stock'+id);
      const value=D.sub(after,before);
      x.stock[id]=after;
      M.recordIncome(x,id,after,value);
      x.natural[id]=D.add(x.natural[id],value);
      x.peaks[id]=peak(x.peaks[id],after);
      if(books.owns.has(id+8))earn(s,id,value,plan.factors,true);
      if(id===i)added=value;
      // The denominator and full-rate shortcut belong to this row only.
      // Reuse equal projections, never multiply a floating credit by count.
      const values=new Array(ticks);
      let ratios,unit,index=0;
      for(const [count,inc] of parts){
        let f=full;
        if(inc!==amount){
          if(!ratios){ratios=new Map();unit=scaled(U(r[id]));}
          f=ratios.get(inc);
          if(f===undefined){f=Math.min(.2,M.ratio(inc,unit));ratios.set(inc,f);}
        }
        values.fill(f,index,index+count);index+=count;
      }
      contributions.push(values);
    }
    // Preserve the exact order of all floating point cup contributions.
    for(let k=0;k<ticks;k++)for(const values of contributions)x.pending+=values[k];
    const dt=ticks*100;
    if(live.includes(true))earn(s,10,product(dt/1000,plan.factor),plan.factors);
    if(books.grand.length)earn(s,11,product(dt/1000,plan.factor),plan.factors);
    tickWindow(o,added,dt,plan.rates[i]>0,expected);
    if(x.firstGoogol===-1&&M.firstPower(s))x.firstGoogol=x.elapsed+100;
    x.elapsed+=dt;
    if(x.elapsed%10000===0){x.light=M.sum(x.peaks);x.offer+=x.pending;x.pending=0;}
    return dt;
  }
  // Every duration is an accepted settlement duration. No Date, RNG or
  // display values enter the ledger. Income is fixed before queued payments.
  function produce(s,plan,ms,o=M.context(s),expected){
    if(!Number.isSafeInteger(ms)||ms<=0)return;
    const {rates,factors}=plan,{x,i,books,r,live}=o;
    const dt=ms/1000;
    if(Math.floor((x.elapsed+ms-1)/10000)!==Math.floor(x.elapsed/10000))
      throw Error('神秘学须在固定计价边界结算');
    let added='0';
    for(const {id,amount,saving,full} of streams(o,plan,ms)){
      if(expected){expect(expected.stock,id,amount);expect(expected.private,id,saving);}
      if(saving!=='0'){
        const prior=x.world.private[id];
        x.world.private[id]=W.Core.IncomePool.decimal(x.world,'stock'+id,prior,saving,M.creditStock);
        M.recordIncome(x,id,x.world.private[id],D.sub(x.world.private[id],prior),true);
      }
      const before=x.stock[id],raw=D.add(before,amount);
      const installed=W.Core.IncomePool.decimal(x,'stock'+id,before,amount,M.creditStock,raw);
      const value=installed===raw?amount:D.sub(installed,before);
      x.stock[id]=installed;
      M.recordIncome(x,id,installed,value);
      x.natural[id]=D.add(x.natural[id],value);
      x.peaks[id]=peak(x.peaks[id],x.stock[id]);
      x.pending+=installed===raw?full:Math.min(2*dt,M.ratio(value,scaled(U(r[id]))));
      if(id===i)added=value;
      if(books.owns.has(id+8))earn(s,id,value,factors,true);
    }
    if(live.includes(true))earn(s,10,product(dt,plan.factor),factors);
    if(books.grand.length)earn(s,11,product(dt,plan.factor),factors);
    tickWindow(o,added,ms,rates[i]>0,expected);
    x.elapsed+=ms;
    if(x.elapsed%10000===0){x.light=M.sum(x.peaks);x.offer+=x.pending;x.pending=0;}
    if(x.firstGoogol===-1&&M.firstPower(s))x.firstGoogol=x.elapsed;
    
  }
  function restore(next,live){
    const a=get(live);
    if(!a)return;
    const b=get(next)||M.fresh();
    for(const k of ['h','stats','wins','tests','items','progress','plans','track','ticket'])b[k]=M.copy(a[k]);
    next.cultivation.systems.mystic=b;
  }
  function retention(s,kind,cap=null){
    const x=get(s);
    if(!x)return '';
    const outer=kind==='outer',normal=kind==='infinity',keep=eternal(s)&&!outer;
    const carry=normal&&!keep&&x.unity<3600000&&x.carry>0;
    const saved=keep||carry||(normal&&x.unity>=3600000)||kind==='run';
    const items=outer?0:sumKept(x,cap);
    const records=keep||kind==='run'?'保留':'清除';
    return '神秘学'+records+'基础挑战和世界试验奖励。万象归一'+
      (saved?'保留时间和成绩'+(carry?'，剩余保留次数 '+x.carry+' → '+(x.carry-1):''):'清除时间、剩余保留次数和加成，暂停第二副读和天赋借用')+
      (cap==null&&!outer?'':'。保留 '+items+' 件宝物')+'。图鉴和永久解锁保留。';
  }
  function sumKept(x,cap){
    return x.items.reduce((t,n)=>t+(cap==null?n:Math.min(n,B.toNumber(cap))),0);
  }
  Object.assign(M,{retention,eternal,award,need,treasureCredit,earn,lightThreshold,peak,challengeAllowed,goal,complete,check,countWins,
    previewMultiplier,localPlan,productionPlan,produce,restore,creditSeries,boundary,batch});
}(window.WIS));
