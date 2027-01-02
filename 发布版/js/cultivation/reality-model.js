(function defineRealityModel(W){
  'use strict';
  const B=W.Core.BigNum,D=W.Cultivation.ScienceEconomy,C=W.Cultivation.RealityConfig;
  const {add,mul,div,pow,log10,BN}=B;
  const ceiling=Object.freeze(BN(1e30));
  const L=n=>B.toNumber(B.min(ceiling,log10(add(B.ONE,D.project(n))))),log=n=>L(n)*Math.LN10;
  // Shared coefficients can predate this science run. A continuous tail keeps
  // the initial slope and approaches twice the threshold, even for +Infinity.
  const soften=(value,start)=>value<=start?value:start*(2-start/value);
  const get=s=>s.cultivation.systems.science;
  const active=s=>W.Core.Registries.isCultivationActive(s,'science');
  const run=x=>x?.trial||x?.reality;
  const achieved=(s,i)=>!!s.meta.achievements['sci'+i];
  const arr=(n,v=0)=>Array(n).fill(v);
  const options=()=>({strategy:0,auto:false,order:[],blocked:[],upgrade:false,ascend:false,box:false,
    hold:'0',protect:false,stop:99,focus:0,boost:'',sim:[],floor:'0',presets:[[],[],[]],targets:['','',''],switchAt:[0,0,0]});
  function fresh(id=-1){
    const r={hm:'0',peak:'0',spent:'0',paid:'0',reserve:'0',age:0,fac:arr(5),sim:arr(3),
      owned:[],laws:[],stock:arr(8),progress:arr(8,'0'),bonus:arr(19),high:false,id};
    if(id>=0)Object.assign(r,{k:1,n:'0',b:'0',h:'0',best:'0',points:51762934});
    return r;
  }
  const stage=x=>x.trial?(x.trial.k>=2?2:1):x.universe;
  const tier=(s,x)=>x.trial?.k??(x.reality?.high?Math.max(2,Number(W.Meta.HighMultiverse.get(s).order)):Math.min(2,x.universe));
  const slots=(s,x,k=tier(s,x))=>1+[2,3,10,40,80].filter(n=>n<=k).length+Number(!!x.wins?.[5]);
  const acquired=(x,id)=>run(x)?.owned.includes(id);
  function migrate(x,s){
    if(x.version===1){
      const r=x.universe?fresh():null;
      if(r){
        const shared=s?.meta.highMultiverse;
        const paid=shared?.owner==='science'||Object.keys(x.tech).some(id=>/^U2[012]$/.test(id));
        r.high=x.universe===3||!!(x.universe===2&&paid&&shared&&shared.order!=='0');
        for(let i=0;i<4;i++)for(let j=0;j<3;j++){
          const key='U'+i+j;
          if(!x.tech[key])continue;
          const target='GMP'[j]+[21,24,27,35][i];
          if(r.mapped==null)r.mapped=[];
          r.mapped.push(target);r.owned.push(target);
          delete x.tech[key];
        }
        x.reality=r;x.prefs.reality=options();x.wins=arr(7,false);
      }
      for(const k of ['selected','priority'])x.prefs[k]=x.prefs[k].filter(id=>id[0]!=='U');
      for(const id in x.funds)if(id[0]==='U')delete x.funds[id];
      x.version=2;
    }
    return x;
  }
  function validate(x,s){
    const fail=()=>{throw Error('现实操纵存档无效');};
    const int=(n,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
    const money=n=>typeof n==='string'&&(n.length<8200||D.ledger(n))&&D.decimal(n)===n;
    // Hm balances and lifetime debits use the same canonical decimal/ledger grammar as science stats.
    const balance=n=>typeof n==='string'&&D.money(n);
    const list=(a,n,check)=>Array.isArray(a)&&a.length===n&&a.every(check);
    const unique=(a,check)=>Array.isArray(a)&&new Set(a).size===a.length&&a.every(check);
    const tech=id=>typeof id==='string'&&Object.prototype.hasOwnProperty.call(C.byId,id);
    const law=id=>tech(id)&&id[0]==='R'&&id!=='R04';
    const focus=id=>id===''||C.enhanced.includes(id);
    const p=x.prefs?.reality;
    if(p&&(!Object.keys(options()).every(k=>typeof p[k]===typeof options()[k])||!int(p.strategy,3)||!int(p.focus,7)||
      !int(p.stop)||p.stop<3||!money(p.hold)||!money(p.floor)||!unique(p.order,tech)||!unique(p.blocked,tech)||
      !unique(p.sim,i=>int(i,2))||!focus(p.boost)||!list(p.targets,3,focus)||!list(p.switchAt,3,n=>int(n))||
      !list(p.presets,3,v=>unique(v,law)&&v.length<=7)))fail();
    if(x.spaceStock&&x.reality)fail();
    if(x.spaceStock&&!list(x.spaceStock,8,n=>int(n)))fail();
    if(x.psionic!=null&&(!Number.isFinite(x.psionic)||x.psionic<1||x.psionic>1.36))fail();
    if(x.wins&&!list(x.wins,7,v=>typeof v==='boolean'))fail();
    if(Boolean(x.universe)!==!!x.reality||x.trial&&!x.reality||x.reality&&(!p||!x.wins))fail();
    for(const r of [x.reality,x.trial]){
      if(!r)continue;
      const trial=r===x.trial;
      if(trial?(!int(r.id,6)||!int(r.k,99)||!r.k||!int(r.points,51762934)||![r.n,r.b,r.h,r.best].every(money)||r.high!==(r.k>=3)):r.id!==-1||typeof r.high!=='boolean'||r.high&&x.universe<2||x.universe===3&&!r.high)fail();
      if(!D.money(r.paid)||![r.hm,r.peak,r.spent,r.reserve].every(balance)||D.cmp(r.hm,r.peak)>0||D.cmp(r.reserve,r.hm)>0||
        !Number.isFinite(r.age)||r.age<0||!list(r.fac,5,(n,i)=>int(n,C.facilities[i][1]))||!list(r.sim,3,n=>int(n))||
        !unique(r.owned,tech)||!unique(r.laws,id=>law(id)&&r.owned.includes(id))||r.laws.length>7||
        !list(r.stock,8,n=>int(n))||!list(r.bonus,19,n=>int(n,99))||!list(r.progress,8,v=>typeof v==='string'&&B.parseFinite(v)&&B.gte(v,0)))fail();
      if(r.restoredAt!=null&&(trial||!r.high||!Number.isFinite(r.restoredAt)||r.restoredAt<0||r.restoredAt>r.age))fail();
      if(r.manualLaws!=null&&typeof r.manualLaws!=='boolean')fail();
      if(r.facSpent!=null&&(!balance(r.facSpent)||D.cmp(r.facSpent,r.spent)>0))fail();
      if(r.mapped!=null&&(trial||!unique(r.mapped,id=>/^[GMP](21|24|27|35)$/.test(id)&&r.owned.includes(id))))fail();
      for(const id of r.owned){
        if(r.mapped?.includes(id))continue;
        const [,,level,deps]=C.byId[id];
        if(deps.some(dep=>!x.tech[dep]&&!r.owned.includes(dep))||
          (level===-1?trial||x.universe!==3:level>(trial?r.k:r.high?Infinity:x.universe)))fail();
        if(trial&&(r.id===1&&id[0]==='G'||r.id===3&&level!==1||r.id===5&&id[0]==='R'))fail();
      }
      if(r.sim.some(Boolean)&&!r.owned.includes('M36'))fail();
      if(trial&&(r.id===6&&r.fac.some(Boolean)||r.id===5&&r.laws.length||r.k<2&&r.fac[4]))fail();
      if(s){
        const k=trial?r.k:r.high?Number(s.meta.highMultiverse?.order||0):x.universe;
        if(!trial&&r.high&&k<3||r.laws.length>slots(s,x,k))fail();
        if(r.owned.some(id=>C.byId[id][2]>k&&!r.mapped?.includes(id)))fail();
      }
      for(const k of ['boxTime','complete','first','bestTime'])if(r[k]!=null&&(!Number.isFinite(r[k])||r[k]<0))fail();
    }
  }
  // Lightweight readers use the same live tech, trial and slot rules
  // as a full production view without projecting unrelated balances.
  function access(s,x,r=run(x),k=tier(s,x),phase=stage(x)){
    const win=i=>!!x.wins[i];
    const has=id=>r.owned.includes(id)&&(C.byId[id][2]===-1?phase===3:k>=C.byId[id][2])&&
      !(r.id===1&&id[0]==='G'||r.id===5&&id[0]==='R');
    const law=id=>has(id)&&(id==='R04'||has('P36')||r.laws.slice(0,slots(s,x,k)).includes(id));
    const amp=id=>!law(id)?0:!C.enhanced.includes(id)?1:1+(has('P33')?.1:0)+(has('P36')&&x.prefs.reality.boost===id?(win(5)?.35:.25):0);
    return {r,k,phase,win,has,law,amp};
  }
  const universe=(s,x,r,U=W.Meta.UniverseCoefficients)=>x.trial?r.n:U.amount(s,U.keys[0]);
  const multiverse=(s,x,r,phase,U=W.Meta.UniverseCoefficients)=>phase<2?0:x.trial?r.b:U.amount(s,U.keys[1]);
  const boxLog=(s,phase,U=W.Meta.UniverseCoefficients)=>phase===3?L(U.amount(s,U.keys[2])):0;
  const completed=(s,has)=>has('P30')?Object.values(s.meta.achievements).filter(v=>v===true).length:0;
  function relicProgress(s,x){
    const {has,r,phase}=access(s,x);
    return (has('P23')?1+.04*L(r.peak):1)*(has('P24')?1.30*(1+.04*Math.min(L(multiverse(s,x,r,phase)),12)):1);
  }
  function fractalFactor(s,x){
    const {r,amp}=access(s,x);
    return 1+.15*L(r.peak)*amp('R11');
  }
  function view(s,x=get(s),preview=null){
    const r=run(x);
    if(!r)return null;
    const U=W.Meta.UniverseCoefficients,H=W.Meta.HighMultiverse,k=preview?.k??tier(s,x),phase=stage(x);
    const n=universe(s,x,r,U),b=multiverse(s,x,r,phase,U);
    const h=preview?.h??(k<3?0:x.trial?r.h:H.amount(s)),u=L(n),v=L(b),p=L(r.peak);
    const box=boxLog(s,phase,U),z=soften(box,10),expression=Math.min(box,20);
    // Keep unlocks, G33 and the saved order exact. Only the production
    // formulas use a finite order so M29 drops fit the safe integer stock.
    const order=Math.min(k,1e15),industry=soften(v,100),g35Boost=1+.05*soften(p,20);
    const w=k<3?0:L(x.trial?r.best:H.get(s).peak);
    const {win,has,law,amp}=access(s,x,r,k,phase);
    const Dg=1+(has('G25')?.03*v:0)+(has('G31')?.025*p:0)+(win(1)?.12:0)+(has('G36')?.02*expression:0);
    const E=(1+.04*r.fac[4]+(has('M24')?.02*industry:0))*(1+.02*r.stock[4])*(win(2)?1.1:1)*(achieved(s,28)?1.05:1);
    const W3=1+.025*r.fac[2]*E*p,ten=has('M29')?1+.02*Math.min(20,Math.floor(k/10)):1;
    const Uc=Math.min(u,12),Vc=Math.min(v,12);
    const count=completed(s,has);
    return {r,k,order,industry,n,b,h,u,v,z,expression,g35Boost,p,w,phase,has,law,amp,win,Dg,E,W3,ten,Uc,Vc,count};
  }
  function devices(s,x,preview,computed=null){
    const {r,order:k,z,g35Boost,p,has,amp,Dg,W3,ten,Uc,Vc}=computed||view(s,x,preview);
    return {
      base:1.003+(has('G21')?.00003*Uc:0),
      exponent:(has('G27')?.004*Math.log10(k):0)+(has('G35')?.01*z*(has('G36')?g35Boost:1):0)+.02*amp('R01'),
      factor:ten*W3*(1+.03*r.stock[6])*(1+.1*r.sim[0])*(has('G22')?(1+.2*p*Dg)*(1+.05*Uc):1)*(has('G25')?1+.06*Vc:1)
    };
  }
  function token(s,x,y,computed=null){
    const {r,has,ten,Uc,p,v,z}=computed||view(s,x);
    const base=mul(y,ten*(has('M21')?1+.05*Uc:1)*(has('M23')?1+.1*p:1)*(has('M35')?1+.05*z:1));
    return mul(has('M26')&&B.gt(base,1)?pow(base,1+.05*Math.log1p(v/2)):base,1+.08*r.sim[1]);
  }
  // J and power feed subsequent production. Bound only G33's exponent,
  // including orders too large to project to a finite Number.
  const dimensionExponent=k=>1+.0002*(1-80/(k+80));
  function effects(s){
    const x=get(s);
    if(!x?.reality||x.trial||!active(s))return [];
    const {has,k,r}=access(s,x),p=has('G31')?L(r.peak):0,count=completed(s,has),list=[];
    for(const target of ['joules','power']){
      const put=(id,name,layer,value)=>list.push({id:'science'+id+target,name,group:'科幻',target,layer,value});
      if(has('G31'))put('G31','概念生命','regionMultiplier',1+.05*p);
      if(has('P30'))put('P30','阿卡夏记录','regionMultiplier',1+.001*Math.min(count,200));
      if(has('G33'))put('G33','全维存在','regionExponent',dimensionExponent(k));
    }
    return list;
  }
  // The detail panel can request the intermediate results of this exact evaluation.
  // Ordinary projections and settlement continue to return the scalar only.
  function hm(s,x,computed=null,explain=false){
    return calculateHm(s,x,computed,W.Cultivation.ScienceReplay.hmFactor(s,x),explain);
  }
  // Science.settleParts applies basic rebuilding once through the same
  // exact decimal duration as Token. A settled score is already in the rate.
  function captureHm(s,x,computed){
    return x.rebuild?.best==='0'?calculateHm(s,x,computed,1):hm(s,x,computed);
  }
  function calculateHm(s,x,computed,replay,explain=false){
    const {r,has,amp,win,u,v,order:k,w,z,p,E,count}=computed||view(s,x);
    const [a,d]=r.fac.map(n=>n*E),m=r.stock;
    const base=(2+2*a+1.5*u)*(1+.025*u)*(1+.4*v)*Math.max(1,k-1)**1.55*(1+.1*w)*
      (has('M33')?1.24:1.22)**d*(1+.04*m[0])*(1+.03*m[5]);
    const tech=(has('M21')?1+.01*L(D.project(x.limit)):1)*(has('M22')?1+.08*u:1)*(has('M25')?1+.03*p:1)*
      (has('M26')?1+.08*L(W.Meta.Infinity.get(s).rebirthCount):1)*(has('M31')?1.12:1)*(has('G34')?1.15:1)*
      (has('P22')?1+.02*D.kinds(x):1)*(has('P26')?1.08:1)*(has('P28')?1+.05*w:1)*(1+.002*count)*(has('P34')?1.1:1);
    const laws=(1+amp('R03')*(has('P31')?.55:.35))*(1+amp('R08')*(has('P32')?.06:.04)*(win(4)?1.5:1)*L(r.spent))*
      (1+(amp('R11')?Math.min(.15,.025*L(div(D.project(r.paid),'1e45'))):0));
    const bonus=(win(6)?1+.04*x.wins.filter(Boolean).length:1)*(1+.03*r.sim[1]);
    const I=1+(has('M32')?.01:0)+(has('M35')?.012*L(z):0)+(win(0)?.01:0);
    const gross=pow(base*tech*laws*bonus,I);
    let rate=gross;
    if(r.id===0)rate=pow(rate,.8);
    if(r.id===2)rate=div(rate,(1+r.age/300)**.6);
    if(r.id===4)rate=div(rate,1+.12*L(r.spent));
    const challengeFactor=win(4)&&!r.owned.includes('R08')?1.1:1;
    const lawFactor=achieved(s,17)&&r.owned.some(id=>id[0]==='R')?1.1:1;
    const bonusRate=mul(rate,challengeFactor*lawFactor*(achieved(s,21)?1.05:1)*(achieved(s,25)?1.05:1)*(achieved(s,29)?1.1:1));
    const shared=W.Core.Penalties.cultivationGain(s,bonusRate);
    const adjusted=W.Cultivation.ScienceModel.penalize(s,'hm',r.hm,shared);
    const contract=W.Cultivation.ScienceModel.contractMultiplier(x);
    const contracted=mul(adjusted,contract);
    const final=replay===1?contracted:mul(contracted,replay);
    return explain?{base,tech,laws,bonus,I,gross,rate,bonusRate,shared,adjusted,contract,replay,final}:final;
  }
  const investment=r=>1+.10*L(r.spent);
  const recovery=(level,h)=>1+.5*level/(level+10)*(1-B.toNumber(B.min(h,10))/10);
  const promotionDiscount=(r,level=r.sim[1])=>r.owned.includes('M27')?
    10+(r.owned.includes('M36')?2*Math.min(5,level):0):0;
  function rates(s,x=get(s),preview=null,computed=null,outputs=null){
    // Engineering reads the same tier and balances in this synchronous
    // quote. Never carry the view into the next rate or device purchase.
    if(!computed)computed=view(s,x,preview);
    const {r,n,b,h,order:k,u,v,w,p,phase,has,amp,win,Dg,E,W3}=computed;
    const [j,combat]=outputs||W.Cultivation.Science.engineeringGenerators(s,x,preview,computed),R=L(B.min(div(j,10),combat))/50;
    const compress=y=>10*Math.log1p(log(div(y,10)));
    const both=(has('G29')?1+.01*k*Dg:1)*(has('M28')?1+.25*Math.log10(k):1)*(win(3)?1.15:1)*
      (1+.6*amp('R06'))*(1+.015*k*amp('R10'));
    const a=R*1.59**(r.fac[3]*E)*(has('G21')?1+.25*x.locks*Dg:1)*(has('G32')?W3:1)*(1+.04*r.stock[1])*both;
    const multi=phase>=2?compress(B.sqrt(div(n,1000)))*(has('G24')?1+.12*u*Dg:1)*(1+.05*r.stock[2])*both:0;
    const beta=(has('G28')?.35:.5)/(has('P29')?1+.04*p:1);
    const high=k<3?0:Math.expm1(2/k*Math.log1p(compress(.68*R)))*
      (has('G30')?1+.035*p*Dg:1)*(has('G33')?1+.04*u*Dg:1)*(has('G34')?1.35:1)*
      (has('M27')?1+.011*k:1)*(has('M31')?1.15:1)*
      (has('M34')?1+.04*(u+v):1)*(has('P27')?1.22:1)*(has('P33')?1+.05*v:1)*
      (1+.30*amp('R07'))*(1+.05*r.stock[3])*(win(3)?1.05:1)*
      (achieved(s,19)&&r.restoredAt!=null&&r.age-r.restoredAt<600?1.2:1)*
      (achieved(s,20)&&k<10?1.25:1)*(achieved(s,23)&&k>=60?1.15:1);
    // Boost the science contribution exactly once, ahead of shared rewards.
    const highFactor=x.trial||x.replay?1:(has('G27')?investment(r):1)*
      (!preview?.withoutRecovery&&has('M36')&&r.sim[0]?recovery(r.sim[0],h):1);
    const box=phase===3?R*L(div(n,1000))*(has('G36')?1+.05*x.locks:1)*(has('P34')?1+.1*p:1)*
      (has('M36')?1+.06*(u+v+w):1)*(1+.8*amp('R12'))*(1+.06*r.stock[7])*(x.wins.every(Boolean)?1.1:1):0;
    return [div(a,pow(add(1,div(n,1000)),has('G23')?.4:.5)),div(multi,B.sqrt(add(1,div(b,1000)))),
      div(mul(mul(high,highFactor),has('M29')?pow(1.003,k-9):1),pow(add(1,div(h,10)),beta)),BN(box)].map((y,i)=>mul(y,(1+(i===2 ? .12 : .06)*r.sim[2])*(achieved(s,[14,18,22,26][i])?(i===3?1.1:1.05):1)));
  }
  function globalProgress(s){
    const x=get(s);
    if(!x?.reality||!active(s))return 1;
    const {has,phase,amp}=access(s,x),z=has('P35')?soften(boxLog(s,phase),10):0;
    return (1+.45*amp('R09'))*(has('P35')?1+.12*z:1);
  }
  function speed(s){
    const x=s?.cultivation?.systems?.science;
    return x?.reality&&active(s)&&view(s,x).law('R05')?1.2:1;
  }
  W.Cultivation.RealityModel=Object.freeze({fresh,options,run,stage,tier,slots,acquired,achieved,migrate,validate,view,relicProgress,fractalFactor,devices,token,dimensionExponent,effects,hm,captureHm,investment,recovery,promotionDiscount,rates,globalProgress,speed,L});
})(window.WIS);
