(function defineMysticInterpretation(W){
  'use strict';
  const C=W.Cultivation.MysticConfig,M=W.Cultivation.Mystic,D=W.Cultivation.ScienceEconomy;
  const {BigNum:B}=W.Core;
  const {sum,count,idx}=M,lg=Math.log10,l2=Math.log2,clamp=x=>Math.min(1,Math.max(0,x));
  const harmonic=(a,b)=>a*b?2*a*b/(a+b):0;
  const prime=k=>{if(k<2)return false;for(let i=2;i*i<=k;i++)if(k%i===0)return false;return true;};
  const logPlus=(v,div)=>B.toNumber(B.log10(B.add(1,B.div(D.project(v),div))));
  // Each identity is certified by the actual, continuous five-book chain.
  // Never infer a paid volume from a world count or a shared high order.
  function evidence(o){
    const {i,x,d,w,y,truth}=o,a=x.world;
    const k=a.stage<3?Math.max(1,a.stage):Math.max(3,Number(a.order));
    const W=a.books.length,V=a.redone.length;
    const sig=d.map((n,j)=>n===5?((a.books.includes(j)?1:0)+(a.redone.includes(j)?1:0))/2:0);
    const group=[i,o.one,o.two].filter((id,j)=>j===0||idx(id)&&w[id]>0);
    const weight=M.arr();
    if(a.redone.includes(i))weight[i]=1;
    if(w[o.one])weight[o.one]=.68;
    if(w[o.two])weight[o.two]=y.n>=1e5?.52:.32;
    if(idx(truth))weight[truth]+=.86;
    const spells=x.selected.filter(id=>o.arts[id]).map(id=>{
      const b=C.arts[id].branches;
      return {id,read:.60+.40*b.filter(n=>a.redone.includes(n)).length/3,used:.70+.10*b.filter(n=>group.includes(n)).length};
    });
    const pages=a.stage===4?a.layers:M.arr(),lo=Math.min(...pages),total=sum(pages);
    return {a,k,W,V,sig,group,weight,spells,pages,lo,total,slots:count(o.live)};
  }
  const caps=[.68,.72,.78,.96,.72];
  function lift(o,p=evidence(o)){
    if(!o.main||!o.x.world.stage)return [1,1,1,1,1];
    const {k,W,V,sig,weight,slots,spells}=p,w=W/8,v=V/8,r=o.live;
    const even=k%2===0,late=k>=40,bonus=slots===8?.115:slots===7?.045:0;
    const cols=[.045*(sig[0]+sig[1])+(r[0]?.065:0),
      .05*(sig[2]+sig[4])+(r[1]?.080:0),
      .036*(sig[3]+sig[5]+sig[6]+sig[7])+(r[3]?.05:0)+(even&&r[5]?.085:0)+(r[6]?.009*V:0),
      .016*sum(sig)+(r[4]?.07:0)+(r[7]?.014*W:0),
      .025*(sig[0]+sig[2]+sig[3]+sig[7])+(r[2]?.085:0)];
    const signs=[
      [.18,0,(late?.079:.133)*w,.04,.20],
      [.12,.135,.096*w,.116,0],
      [0,.22,.123*v,.125,.06],
      [0,0,late?.092:.128,.155,.02],
      [.071,.071,.096,.092,.084],
      [0,0,even?.157:.084,even?.075:.145,.10],
      [.03,.083,late?.111:.04,.073,.195],
      [.06*w,.06*w,.119*w,.172*v,0]
    ];
    function add(row,factor){for(let c=0;c<5;c++)cols[c]+=factor*row[c];}
    weight.forEach((share,j)=>{if(share&&sig[j])add(signs[j],share*sig[j]);});
    for(const {id,read} of spells){
      const row=[
        [.09,.12,.048*w,.058,.04],
        [0,0,late?.052:.096,.045,.14],
        [0,0,id===2&&prime(k)?.21:.014,.065,.10],
        [.06,0,.055,.12,.01],
        [.14,.16,.085*(1-v),.065,0],
        [.035,.045,k%5===4?.185:.028,.066,.06],
        [0,.09,.066*v,.083,.08],
        [even?.09:0,0,even?.105:.026,even?.12:.04,.06]
      ][id];
      add(row,read);
    }
    return cols.map((v,j)=>1+caps[j]*Math.tanh((v+bonus)/caps[j]));
  }
  // v2.5 §§228–235. q is a log of the knowledge exponent. Only its
  // difference from the old knowledge term is added to the local source.
  function second(o,p=evidence(o)){
    const {i,y}=o,{a,k,W,V,sig,group,weight,slots,spells,pages,total,lo}=p;
    const K=Math.min(C.caps[o.j],o.books.c/4+o.F);
    if(!o.main||!W||!K)return {q:[0,0],K,increment:[B.ZERO,B.ZERO]};
    const N=a.stage===4?logPlus(a.naturalN,10000)*(i===0&&a.redone.includes(0)?.92:1):0;
    const Z=a.stage===4?logPlus(a.naturalZ,1000):0,L=.20*l2(1+total)+.25*l2(1+lo);
    const w=W/8,v=V/8,u=clamp((k-1)/98),t=clamp(lg(1+lo)/lg(155)),aN=N/(1+N);
    const beyond=Number.isFinite(k)?.65*l2(1+Math.max(0,k-99)/20):.65*B.toNumber(B.log10(a.order))/Math.LOG10E/Math.LN2-.65*l2(20);
    const common=5.5*(.10*W+.15*V)+2*L+beyond;
    const base=[common+.50*N+.65*aN+3.10*Z,common+.28*N+.38*aN+3.29*Z];
    const met=Z/(1+Z),done=clamp((k-1)/39),fire=clamp(lg(1+110*total/8+10*sum(pages.map(z=>z*z))/8)/6);
    const sun=Math.max(aN,met),cup=harmonic(aN,met),tomb=clamp(Math.floor(l2(1+lo))/7);
    const wheel=Math.floor(lo/8),pair=clamp(l2(1+wheel)/4),gate=Math.max(0,sum(base)/2-22);
    const seal=Math.sqrt((lo+1)/(1+total/8))*Math.sqrt(w*v);
    const F=[
      [.28+.52*fire+.17*u,.18+.26*fire+.09*u],
      [.51+.43*sun,.19+.21*aN],
      [.23+.36*cup+.10*v,.29+.37*cup+.12*v],
      [.19+.25*tomb+.17*done,.25+.48*tomb+.17*done],
      [0,0],
      [.32+.37*pair+(wheel%2?0:.23),.32+.37*pair+(wheel%2?.23:0)],
      [.16+.39*gate/(9+gate)+.09*u,.32+.64*gate/(7+gate)+.16*u],
      [.18+.27*seal+.29*t*seal,.25+.36*seal+.23*t*seal]
    ];
    const other=group.filter(j=>j!==4&&sig[j]&&(j!==i||a.redone.includes(j)));
    F[4]=[0,1].map(c=>.17+.65*Math.max(0,...other.map(j=>F[j][1-c]*sig[j])));
    const book=.15*sum(sig)/8,rites=slots===8?.115:slots===7?.055:0;
    const S=y.n<1e3?0:y.log>15?y.log-3:lg(1+y.n/1e3),unity=.31*S/(2+S);
    const effects=[
      [.11+.08*w,.04+.055*v],[.03+.065*tomb,.05+.18*(1-tomb)],
      [.07+.09*(1-pair),.04+.10*pair],[.025+.075*seal,.085+.10*fire],
      [.15-.065*v,.11-.06*v+.12*(1-sun)],[lo%5>=3?.165:.05,lo%5<3?.155:.05],
      [.04+.13*cup,.04+.14*cup],[lo%2?.04:.19,lo%2?.19:.04]
    ];
    const scale=(W+V)/16;
    const columns=base.map((b,c)=>{
      const ops=sum(weight.map((weight,j)=>sig[j]*weight*F[j][c]));
      const row=sum(o.live.map((on,j)=>on?.019*F[j][c]:0));
      const magic=sum(spells.map(({id,read,used})=>read*used*effects[id][c]));
      return b+scale*(book+rites+unity+row+magic+.90*Math.tanh(ops/2.35));
    });
    // Both finishing terms see the same pair, before either is corrected.
    const diff=columns[0]-columns[1],late=gate/(gate+9);
    const fix=[
      [.07*fire,0],[.24+.26*(1-t),.05*(1-t)],
      [.10+.29*cup*clamp(.6-diff),.10+.29*cup*clamp(.6+diff)],
      [.09*done+.12*tomb,.05+.28*tomb],
      [.10+.64*Math.min(.40,Math.max(0,-diff)),.10+.64*Math.min(.40,Math.max(0,diff))],
      [wheel%2?.08:.33,wheel%2?.33:.08],[.05+.23*late,.09+.35*late],
      [.16*seal+.12*t*seal,.16*seal+.12*t*seal]
    ][i];
    const m=a.redone.includes(i)?sig[i]*scale:0;
    const q=columns.map((v,c)=>v+m*fix[c]);
    const increment=q.map(value=>value<14?B.BN(K*Math.expm1(value*Math.LN10)):B.mul(K,B.sub(B.pow10(value),1)));
    return {q,K,increment,N,Z,L,base,book,rites,unity};
  }
  function sources(s){
    if(!M.enabled(s))return {joules:B.ZERO,power:B.ZERO};
    const o=M.view(s),a=M.baseSources(o);
    if(!o.x.world.books.length||!o.main)return a;
    const {increment}=second(o);
    return {joules:B.mul(a.joules,B.pow10(increment[0])),power:B.mul(a.power,B.pow10(increment[1]))};
  }
  const unityLevels=[1,1.1,1.25,1.5,2,2.5,3];
  function gift(y){
    const {n,log}=y;
    if(n>1e6)return {world:3*(log-5)**.36,box:2*(log-5)**.31,legacy:1.5};
    let k=0;
    while(M.bands[k][0]<n)k++;
    const b=M.bands[k][0],a=M.bands[Math.max(0,k-1)][0];
    const world=b===n?unityLevels[k]:unityLevels[k-1]+(unityLevels[k]-unityLevels[k-1])*Math.log((1+n)/(1+a))/Math.log((1+b)/(1+a));
    return {world,box:1+(world-1)/2,legacy:n<1000?1:Math.min(1.5,1+(world-1)/4)};
  }
  const veils=['无限光','无限','无'];
  const veilAllowed=(a,y,id)=>id===0?y.n>=1000&&a.redone.length>=1:id===1?y.n>=1e4&&a.redone.length>=4:
    id===2&&y.n>=1e5&&a.redone.length===8&&a.stage===4;
  const veil=(a,y)=>veilAllowed(a,y,a.veil)?a.veil:-1;
  Object.assign(M,{evidence,lift,second,sources,gift,veils,veilAllowed,veil});
}(window.WIS));
