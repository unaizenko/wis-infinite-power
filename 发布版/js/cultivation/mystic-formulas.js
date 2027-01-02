(function defineMysticFormulas(W){
  'use strict';
  const C=W.Cultivation.MysticConfig,M=W.Cultivation.Mystic,D=W.Cultivation.ScienceEconomy;
  const {BigNum:B,Penalties:P,Effects:E}=W.Core;
  const {get,has,quest,won,idx,arr,list,top,count,sum,knowledge,ordinary,rewards,product,scaled,U,standard,duration}=M;
  const base=[.60,.55,.45,.40,.70,.50,.80,.70],advanced=[.72,.62,.65,.58,.57,.69,.74,.54];
  const logs=[0],windows=[120000,60000,12000,6000,3000,1500];
  for(const r of C.rituals)logs.push(logs[r.id]+r.log);
  const tier=n=>n>=1e6?5:n>=1e5?4:n>=1e4?3:n>=1e3?2:n>=100?1:0;
  const pulse=(o)=>o.i===5||o.R>=22?1:o.R>=15?.9:.8;
  function phase(x,n,late){
    const t=tier(n),period=!late?120000:t===5?7500:t===4?15000:30000;
    const time=(x.elapsed+(x.birth===5&&x.early?period/3:0))%period,crest=time>=2*period/3;
    return {t,window:windows[t],period,time,crest,wait:crest?0:(2*period/3-time)/1000};
  }
  const readyArt=(id,q,k)=>{
    const [a,b,u]=C.arts[id].branches;
    return k.d[a]>=q[1]&&k.d[b]>=q[1]&&k.d[u]>=q[2];
  };
  function context(s){
    const x=get(s),R=top(x),i=x.birth,r=x.r,own=list(x),j=x.ritual,books=knowledge(x),d=books.d;
    const main=ordinary(s),y=rewards(s,x),late=x.replay&&x.h.world>0&&y.n>=1e4;
    const phaseNow=phase(x,y.n,late),beta=y.n>=1e5?.5:y.n>=1e4?.30:0,reads=Math.min(9,Math.floor((books.k-own.length)/12));
    const arts=arr(false),rights=M.available(s,x),live=arr(false);
    if(main&&x.library&&j>=3){
      x.selected.forEach((id,slot)=>{
        if(idx(id)&&(slot===0||y.n>=1e3)&&x.h.pages[id]===5&&readyArt(id,[0,2,1],books))arts[id]=true;
      });
    }
    for(let n=0;n<rights;n++)if(x.seats[n]>=0&&x.elapsed>=x.starts[n])live[x.seats[n]]=true;
    const {items}=x,rho=n=>items[n]/(50+items[n]);
    const amp=(1+y.g)*(has(s,13)?1.10:1);
    const w=arr(),same=arr(false),weights=late?advanced:base;
    const bonus=.02*Math.min(C.treasures[14].limit,items[14])+(x.wins.includes(2)?.10:0);
    if(idx(i)){
      if(d[i])w[i]=1;
      for(const [id] of C.books[i].tags)same[id]=id!==i;
    }
    const [one,two]=x.subs;
    if(j>=3){
      x.subs.forEach((id,slot)=>{
        if(!idx(id)||id===i||!r[id]||!d[id]||slot===1&&(!beta||id===one))return;
        const a=Math.min(.9,weights[id]+bonus);
        w[id]=slot===0?Math.min(.9,a+(same[id]?.1:0)):a*(beta+(same[id]?.15:0));
      });
      if(arts[0]&&idx(x.guest)&&r[x.guest]&&d[x.guest]&&R%4<3&&x.guest!==i&&!x.subs.includes(x.guest))w[x.guest]=.30;
    }
    const weak=x.weak&&w[two]&&y.n>=1e6?two:-1;
    const truth=late&&j>=3&&w[x.truth]&&(x.truth===i||x.subs.includes(x.truth))?x.truth:-1;
    const F=x.folds.length,V=count(x.folds),I=F-V,last=F?x.folds[F-1]:-1;
    const Babel=1+.03*Math.min(C.treasures[15].limit,items[15]);
    const near=own.filter(id=>id!==i&&r[id]>=Math.max(1,R-2)),ordained=i===7&&near.length>=2?x.edict:0;
    const supply=i===2?near.filter(id=>x.tribute.includes(id)):[];
    const proof=M.proofFactor(s,x,y);
    const o={x,s,i,R,r,own,j,books,d,main,y,late,phase:phaseNow,beta,reads,arts,live,items,rho,amp,w,same,
      one,two,weak,truth,F,V,I,last,Babel,near,ordained,supply,proof,window:x.windows[phaseNow.t]};
    return o;
  }
  // The frozen calculation is shared by source panels and coefficient providers.
  // Transactions always take a new snapshot after a debit or a rule change.
  const view=s=>E.memoFrozen('mystic.formulas',()=>context(s),s);
  function preview(o){
    const {x,i,j,R,main,arts,beta,r,books}=o;
    if(!main||j<3||R>=30)return 0;
    const u=(id,slot)=>x.preview[slot]&&idx(id)&&!r[id]&&books.tags[id]>=2&&
      !M.delayedEntry(o,id);
    return (.09+(arts[4]?.105:0))*((u(x.subs[0],0)?1:0)+(beta&&u(x.subs[1],1)?beta:0));
  }
  function crown(o){
    const {own,r,w,R,d,i,two,late,items,amp,near,truth}=o;
    const highest=r[i]===R?i:r.indexOf(R);
    const a=own.filter(n=>n!==highest).map(n=>.025*Math.min(r[n]-1,10)).sort((a,b)=>b-a);
    const H0=1+sum(a);
    if(!w[7])return {H:H0,H0,H1:H0,bonus:1,seal:0};
    // Add once after the normal split so one ally and a fully read school both benefit.
    const k=d[7]+1,seal=(items[7]>=40?.02:items[7]>=8?.01:0)*a.length;
    const H1=a.slice(0,k).reduce((v,n)=>v*(1+n),1+sum(a.slice(k)))+seal;
    const H=H0+w[7]*amp*(H1-H0)*(two===7?.25:1);
    let bonus=1+.432*w[7]*amp*(H1/H0-1)*(late&&i!==7?.9:1);
    if(truth===7&&near.length>=3)bonus+=Math.min(.026*w[7],.24*(bonus-1));
    return {H,H0,H1,bonus,seal};
  }
  function starBonus({own,i,R,r}){
    return Math.min(.055,sum(own.map(n=>n===i?0:R-r[n]>=2?.026:.009)));
  }
  function ability(o){
    const {x,i,R,r,d,w,y,rho,amp,truth,near,weak,reads,supply,arts,one,late,F,I}=o;
    const S=Math.min(18,y.M),lx=Math.log10(1+x.light),root=a=>Math.sqrt(a*S/40000);
    const ordinaryCup=root(x.offer),cupRoot=truth===2&&x.offer>0?root(x.offer+210):ordinaryCup;
    const candidates=[r[1]?.018*d[1]*lx:0,r[2]?.09*d[2]*ordinaryCup/(1+ordinaryCup):0,.02*(F+I),x.bless===1?.18:0];
    const order=[0,1,2,3].sort((a,b)=>candidates[b]-candidates[a]||a-b);
    const a=candidates[order[0]],b=candidates[order[1]];
    const lamp=.018*d[1]*(i===1?lx:Math.min(lx,1)+.46*Math.max(0,lx-1))*
      (1+.50*rho(1))*(truth===1?1+.105*Math.min(1,lx/2):1);
    const cup=.0846*d[2]*cupRoot/(1+cupRoot)*(1+.50*rho(2));
    const mirror=1.05*(.25+.09*d[4])*((a+.25*rho(4)*b)*(late&&i!==4?.95:1)+(truth===4?.093*b:0));
    const authority=crown(o),extra=preview(o);
    let benefit=authority.bonus*(1+lamp*w[1]*amp)*(1+cup*w[2]*amp)*(1+mirror*w[4]*amp)*(1+extra);
    if(weak===7&&near.length>=2)benefit*=1.03;
    if(weak===2&&near.length>=2)benefit*=1.065;
    if(weak===1)benefit*=1+.006*reads;
    if(weak===4&&r[4]===R)benefit*=1.08;
    if(arts[4]&&!extra&&w[one]&&R<34)benefit*=1.045;
    if(arts[6])benefit*=1+starBonus(o);
    if(arts[7]&&R%2)benefit*=1.05;
    if(i===2)benefit*=1+.085*supply.length;
    if(i===4&&r[x.mirror]===R&&r[i]===R)benefit*=1.17;
    return {benefit,authority,extra,lamp,cup,mirror,candidates,order};
  }
  function treasureBonus(id,count){
    const {rate,limit}=C.treasures[id];
    return rate*Math.max(0,count-limit);
  }
  function efficiencies(o,frozenExponent,inputs=null,previous=null){
    const {s,x,i,j,items,reads,R,r,books,live,phase,late,own,supply,y,main,F,I,Babel}=o;
    const rebuild=main&&x.replay&&R<37?3:1,unity=j===13?1+.5*Math.log10(y.M):Math.max(rebuild,y.M);
    // Add surplus pieces to the clock bonus before applying the common
    // cultivation exponent. The original four capped effects stay separate.
    let shared=treasureBonus(10,items[10]);
    for(let id=14;id<=17;id++)shared+=treasureBonus(id,items[id]);
    let all=unity*(1+.02*(F+I)*Babel)*(1+shared)*(x.bless===1?1.18:1);
    if(i===1)all*=1+(x.deep?.024:.02)*reads;
    if(i===5)all*=phase.crest?1.6:late?.972:.92;
    if(i===6&&x.gate&&own.length>C.entry.filter(q=>q<=R).length)all*=1.48;
    if(has(s,11))all*=1+.0015*x.h.books.length;
    if(x.world.stage===4&&x.world.mark===1)all*=4;
    const equal=quest(s,4)&&R-Math.min(...own.map(n=>r[n]))>5;
    const {benefit}=ability(o),hot=won(s,2),catchUp=won(s,4);
    const exp=frozenExponent??P.cultivationGainExponent(s),rates=arr();
    for(const n of own){
      if(equal&&r[n]===R)continue;
      const initial=books.owns.has(n+8)?hot&&x.best[n]<4?2.4:2:hot?1.5:1;
      let v=initial*(1+R-r[n])**2*all*(1+treasureBonus(n,items[n]));
      if(i===n)v*=benefit;
      else if(supply.includes(n))v*=.65;
      if(live[0]&&n===x.pin)v*=1.12;
      if(live[2]&&r[n]<R)v*=1.6;
      if(live[5]&&D.cmp(x.stock[n],D.mul(standard(r[n],o.proof),.5))>=0)v*=1.30;
      if(catchUp&&R-r[n]>=2)v*=1.5;
      // Re-evaluate every condition, including the wheel and stock cutoffs.
      // Only the final scalar power is identical for equal operands.
      if(inputs)inputs[n]=v;
      rates[n]=exp===1?v:previous?.exponent===exp&&previous.inputs?.[n]===v
        ?previous.rates[n]:B.toNumber(P.applyCultivationGain(B.BN(v),exp));
    }
    return rates;
  }
  function baseSources(o){
    const {x,i,r,j,R,books,F,items,live,Babel,V,ordained,own}=o;
    if(!idx(i))return {joules:B.ZERO,power:B.ZERO};
    const log=logs[j]+Math.min(C.caps[j],books.c/4+F);
    const G=(1+.25*V*Babel)*(x.bless===2?4:1)*(live[7]?1+.4*own.length:1);
    const multiplier=10*(1+.02*(books.k-1))*crown(o).H*G;
    const batch=E.rateBatch(o.s);
    const calculate=()=>B.mul(B.mul(B.pow(2,R-1),B.pow10(log)),multiplier);
    const base=batch?batch.derive('mysticBase',[R,log,multiplier],calculate):calculate();
    const jRate=10*(1+treasureBonus(8,items[8]))*(live[4]?5:1);
    const pRate=(1+treasureBonus(9,items[9]))*(1+.03*Math.min(20,x.burials))*(ordained===2?5:1)*
      (live[3]?3*1.2**books.grand.length:1)*(live[4]?1.5:1);
    return {joules:B.mul(base,jRate),power:B.mul(base,pRate)};
  }
  function prime(k){
    if(k<2)return false;
    for(let a=2;a*a<=k;a++)if(k%a===0)return false;
    return true;
  }
  function rise(o,id,victim=-1){
    const {x,s,i,r,R,w,d,rho,late,amp,truth,weak,near,V,F,j,arts,last,ordained,proof}=o;
    if(!idx(id)||!r[id]||!Number.isSafeInteger(r[id]+1))return {error:'请选择已掌握的原理'};
    const lead=r[id]===R,birthLead=lead&&id===i;
    const threshold=standard(r[id],proof),canBury=birthLead&&i===3&&R>=3&&R-x.lastBurial>=2;
    if(victim!==-1&&(!canBury||!idx(victim)||victim===i||r[victim]!==R))return {error:'墓与另一种原理须同为最高阶，首次需Ⅲ阶，之后每隔 2 阶可送葬'};
    let price=threshold,p=1.45,fire=0,gate=0,delta=0;
    if(birthLead){
      const z=Math.log2(1+x.bones*(truth===3?1.7:1));
      const y=i===3?z:Math.min(z,2)+(late?.76:.55)*Math.max(z-2,0);
      p=Math.max(1.34-.04*rho(3),p-.004*w[3]*d[3]*amp*y);
      fire=w[0]*Math.min((late&&i!==0?.332:.30)+.10*rho(0),amp*.0901*((1+x.heat/50)**(.70+.07*d[0])-1));
      gate=Math.min(.20,.02*w[6]*d[6]*amp*Math.max(0,Math.log2(Number(duration(R))/(truth===6?338:420))));
      const next=C.rituals[j],ready=next&&(V||arts[5])&&M.powerAt(s,next.power);
      if(V&&ready){
        const weight=sum(x.folds.map((v,n)=>v?w[n]:0));
        delta=Math.min(.12,.030*Math.sqrt(.28*V+1.80*weight)+(last===1?.024:0));
      }
      price=product(scaled(product(U(R),2,duration(R,p)),proof),1-fire,1-gate,1-delta,
        weak===3&&near.length?.94:1,victim!==-1?late?.64:.56:1,ordained===1?.72:1,
        arts[2]&&prime(R+1)?.902:1,arts[3]&&last===1?.925:1,
        arts[5]&&ready&&next.q-R>=1&&next.q-R<=2?.95:1);
    }
    return {price,threshold,p,fire,gate,delta,canBury,lead,birthLead,afford:D.cmp(x.world.private[id]==='0'?x.stock[id]:D.add(x.stock[id],x.world.private[id]),price)>=0};
  }
  function cost(o,kind,q,c,discount=1,row=null){
    const {x,s,w,d,amp,rho,y,i,proof,j,weak,live,arts,phase,last,R,one,two,main}=o;
    const a=24-12*rho(6);
    if(c>a&&w[6])c=Math.max(.35*c,c+w[6]*amp*(a*(c/a)**(1-.05*d[6])-c));
    const factor=[discount,j<13?1-y.b:1];
    if(live[1]&&(kind==='book'||kind==='fold'))factor.push(.80);
    if(kind==='book'){
      if(i===1)factor.push(x.deep?.85:.60);
      if(main&&x.replay&&x.h.books.includes(row.to))factor.push(.5,has(s,12)?.80:1);
      if(won(s,0))factor.push(q<=3?.50:.85);
      if(row.from<8&&row.q===2&&has(s,9))factor.push(.8);
      if(row.sheet===17&&has(s,10))factor.push(.7);
      if(weak===1)factor.push(.95);
      if(arts[4]&&w[one]&&w[two]&&!preview(o))factor.push(.90);
    }
    if(kind==='ritual')factor.push(has(s,17)?.80:1,x.fuse?.5:1);
    if(kind==='enter'){
      if(main&&x.replay&&has(s,6))factor.push(.75);
      if(weak===6)factor.push(.85);
    }
    if(kind==='fold'){
      factor.push(1-.03*Math.min(C.treasures[15].limit,x.items[15]));
      if(weak===5&&x.elapsed%phase.period>=2*phase.period/3)factor.push(.90);
    }
    if(i===5&&phase.crest&&kind!=='enter')factor.push(.72);
    if(arts[3]&&last===0&&['book','ritual','fold'].includes(kind))factor.push(.85);
    if(arts[7]&&R%2===0&&['book','enter','ritual'].includes(kind))factor.push(.88);
    return scaled(product(U(q),c,...factor),proof);
  }
  Object.assign(M,{tier,pulse,phase,readyArt,context,view,preview,crown,starBonus,ability,treasureBonus,efficiencies,baseSources,prime,rise,cost});
}(window.WIS));
