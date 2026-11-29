'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{W,setRank}=require('./helpers/challenge-runtime.cjs');
const B=W.Core.BigNum,S=W.Core.State,I=W.Meta.Infinity,N=W.Meta.BigNumbers,A=W.Meta.Achievements;
function ready({g=64,tree=4,reward=true,d4=true,d6=true,challenge=null}={}){const s=S.fresh();Object.assign(s.meta.infinity,{unlocked:true,upgradesUnlocked:true,points:B.BN(1000)});for(const id of ['D1-1','D1-2','D2-1','D2-2','D3','D4','D5','D6'])assert(I.purchase(s,id));if(!d6)delete s.meta.infinity.upgrades.D6;if(!d4)delete s.meta.infinity.upgrades.D4;s.activeChallenge=challenge;if(reward)A.record(s,'trueGraham');return setRank(s,{g,tree});}
function expected(s,g){let r=B.mul(B.pow(100,s.activeChallenge==='trueGraham'?1+.01*g:1),B.pow(B.add(1,B.div(Math.max(g-64,0),8)),2));if(I.has(s,'D6'))r=B.max(42,B.sub(r,g));if(I.has(s,'D4'))r=B.div(r,B.pow(10,Math.max(N.get(s).tree.rank-3,0)));return A.has(s,'trueGraham')&&B.gt(r,1)?B.pow(r,.95):r;}
const near=(a,b,tol=2e-12)=>assert(B.lte(B.abs(B.sub(a,b)),B.mul(B.abs(b),tol)),String(a)+' != '+String(b));
test('modifiers subtract then divide then power, with raw capacity and challenge baseline',()=>{
 for(const challenge of [null,'trueGraham'])for(const reward of [false,true])for(const d4 of [false,true])for(const d6 of [false,true])for(const tree of [3,4,8]){const s=ready({challenge,reward,d4,d6,tree});const before=JSON.stringify(S.toSerializable(s));for(const g of [1,32,57,58,63,64,65,72,100,1000,100000,1e13])near(I.gRequirement(s,g),expected(s,g));assert.equal(JSON.stringify(S.toSerializable(s)),before);}
 const s=ready();near(I.gRequirement(s,64),Math.pow(4.2,.95));delete s.meta.infinity.upgrades.D6;assert(B.gt(I.gRequirement(s,64),Math.pow(4.2,.95)));
});
test('online and frozen batches match independent per-rank demands',()=>{
 for(const challenge of [null,'trueGraham'])for(const reward of [false,true])for(const d6 of [false,true])for(const [start,count] of [[1,65],[57,80],[64,129],[100,333],[200,2500],[100000,200]]){
  const s=ready({g:start,challenge,reward,d6,tree:4});let cost=B.ZERO,frozenCost=B.ZERO;for(let g=start;g<start+count;g++){const demand=expected(s,g);cost=B.add(cost,B.div(demand,N.milestoneMultiplier(g)));frozenCost=B.add(frozenCost,demand);}
  const extra=B.mul(expected(s,start+count),.01),k=N.view(s).milestoneMultiplier;N.get(s).superProgress=B.mul(B.add(cost,B.div(extra,32)),k);N.advance(s,0);assert.equal(N.get(s).gIndex,start+count,JSON.stringify({challenge,reward,d6,start,count}));near(B.add(B.div(N.get(s).superProgress,32),cost),B.add(cost,B.div(extra,32)),1e-10);
  const f=ready({g:start,challenge,reward,d6,tree:4});N.get(f).superProgress=B.add(frozenCost,extra);const out=N.prepareFrozen(f,0);assert.equal(out.gIndex,start+count,'frozen '+JSON.stringify({challenge,reward,d6,start,count}));near(B.add(out.superProgress,frozenCost),B.add(frozenCost,extra),1e-10);
 }
});
test('million-rank powered batch remains bounded and matches compensated direct reference',()=>{
 const s=ready({g:128,tree:8});let total=0,carry=0;for(let g=128;g<1000128;g++){const raw=Math.max(42,100*Math.pow(1+(g-64)/8,2)-g)/1e5,r=raw>1?Math.pow(raw,.95):raw,y=r-carry,t=total+y;carry=(t-total)-y;total=t;}
 const extra=B.mul(expected(s,1000128),.05);N.get(s).superProgress=B.add(total,extra);const now=performance.now();N.advance(s,0);assert.equal(N.get(s).gIndex,1000128);near(B.add(N.get(s).superProgress,total),B.add(total,extra),2e-12);assert(performance.now()-now<3000,'batch should not enumerate a million demands');
});
function funded(state, funding, tail = 0) {
 const n = N.get(state);
 // Use the same current-format raw pricing record as a fresh frozen settlement.
 const {gBatch} = N.prepareFrozen(state, 0);
 n.gBatch = W.Core.ClosedFormBatch.create({...gBatch, funding, acc:tail});
 n.superProgress = B.BN(funding);
 return state;
}
test('signed insufficient/exact single-rank boundary and existing progress survive save/load', () => {
 for (const challenge of [null,'trueGraham']) {
  // G50 has raw demand 100 or 1000. D6 subtracts 50 and TREE4 divides by ten.
  const demand = challenge ? 95 : 5;
  for (const tail of [-5e-16,-1e-30,0,1e-30,5e-16]) {
   const s = funded(ready({g:50,challenge,tree:4,reward:false}),demand,tail);
   const loaded = W.Core.Save.prepare(JSON.parse(JSON.stringify(W.Core.Save.envelope(s,false,{offlineRecoveryOverride:null})))).state;
   assert.equal(N.get(loaded).gIndex,50);
   assert(B.eq(N.get(loaded).superProgress,demand));
   assert(B.eq(N.get(loaded).gBatch.acc,tail));
   for (const state of [s,loaded]) {
    const out = N.prepareFrozen(state,0);
    assert.equal(out.gIndex,tail < 0 ? 50 : 51);
    assert(B.eq(out.superProgress,tail < 0 ? demand : 0));
   }
  }
 }
});
test('cumulative exact and signed boundaries through 4096 retain discrete rank', () => {
 const start = 1000;
 for (const count of [128,129,2048,2049,4096]) {
  // Every term has denominator 16. The integer numerator fits in binary64 here.
  let numerator = 0n;
  for (let i = start; i < start + count; i++) {
   const g = BigInt(i);
   numerator += 25n*(g-56n)**2n-16n*g;
  }
  assert(numerator <= BigInt(Number.MAX_SAFE_INTEGER));
  const price = Number(numerator)/16;
  for (const tail of [-.25,-5e-16,-1e-30,0,1e-30,5e-16,.25]) {
   const s = funded(ready({g:start,tree:3,reward:false}),price,tail);
   assert.equal(N.prepareFrozen(s,0).gIndex,start+count-(tail < 0 ? 1 : 0),JSON.stringify({count,tail}));
  }
  // For the powered challenge these sums are transcendental. Bracket the
  // threshold independently, then check both adjacent stored funding values.
  const challenge = 'trueGraham', sample = ready({g:start,tree:4,challenge});
  let direct = B.ZERO;
  for (let g = start; g < start+count; g++) direct = B.add(direct,expected(sample,g));
  const margin = B.mul(expected(sample,start+count-1),.01);
  const context = N.prepareFrozen(sample,0).gBatch.context;
  const quoted = W.Meta.ClosedRankCost.model(start,context).cost(B.BN(count));
  near(quoted,direct);
  function nextFunding(direction) {
   const bits = new DataView(new ArrayBuffer(8));
   bits.setFloat64(0,quoted.mag);
   bits.setBigUint64(0,bits.getBigUint64(0)+BigInt(direction));
   return B.Decimal.fromComponents(quoted.sign,quoted.layer,bits.getFloat64(0));
  }
  for (const [money,ranks] of [[B.sub(direct,margin),count-1],[nextFunding(-1),count-1],
      [quoted,count],[nextFunding(1),count],[B.add(direct,margin),count]]) {
   const s = funded(ready({g:start,tree:4,challenge}),money);
   assert.equal(N.prepareFrozen(s,0).gIndex,start+ranks,JSON.stringify({challenge,count,money:String(money)}));
  }
 }
});
