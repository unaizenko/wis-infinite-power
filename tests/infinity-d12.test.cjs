'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{setup75}=require('./amount-fixture.cjs');
const {W}=setup75(),B=W.Core.BigNum,A=W.Core.Amount,F=W.Core.AmountFormulas,S=W.Core.State,I=W.Meta.Infinity,M=W.Meta.BigNumbers,C=W.Meta.ClosedRankSettlement;
const serial=s=>JSON.parse(JSON.stringify(S.toSerializable(s))),close=(a,b,t='1e-12')=>assert(B.lte(B.abs(B.sub(a,b)),B.mul(B.max(1,B.abs(b)),t)),`${a} != ${b}`);
function ready(owned=true){const s=S.fresh();Object.assign(s.meta.infinity,{unlocked:true,upgradesUnlocked:true,points:B.BN(10000),totalPointsEarned:B.BN(10000)});for(const id of Object.keys(W.Meta.InfinityConfig.nodes).filter(x=>x[0]==='D'&&x!=='D12'))assert(I.purchase(s,id),id);W.Meta.Achievements.record(s,'googol');const n=M.get(s);Object.assign(n,{unlocked:true,fractalLevel:5,beyondFractal:true,gIndex:64});n.purchases.fill(true);n.tree.rank=3;n.rankBasis=W.Core.RankBasis.create(n);s.meta.closedBatchModel=2;if(owned)assert(I.purchase(s,'D12'),'D12 purchase');return s;}
test('D12 multiplies the five tier factors',()=>{
  const s=ready();
  for(let tier=0;tier<5;tier++)stock(s,tier,99);
  close(I.gSpeedMultiplier(s),1.05*1.10*1.15*1.20*1.25);
});
function stock(s,i,x){Object.assign(M.get(s).resources[i],A.fieldParts(A.from(x)));}
test('D12 costs500 once; allD11 prerequisites; new node is implemented',()=>{const d=W.Meta.InfinityConfig.nodes.D12;assert(d,'D12 missing');assert.equal(d.price,500);assert.equal(d.branch,'numbers');assert.equal(d.implemented,true);assert.deepEqual(Array.from(d.prerequisites),['D11-1','D11-2','D11-3']);const s=ready(false),p=I.quantity(s);assert(I.purchase(s,'D12'));assert.equal(A.compare(A.subtract(p,I.quantity(s)),500),0);assert(!I.purchase(s,'D12'));const fresh=S.fresh();Object.assign(fresh.meta.infinity,{upgradesUnlocked:true,points:B.BN(10000)});assert(!I.purchase(fresh,'D12'));});
test('unowned is exactly one and makes no source queries',()=>{const s=ready(false),old=W.Core.AmountFormulas;W.Core.AmountFormulas={...old,logOnePlusRatio(){throw Error('unexpected query')}};try{assert(B.eq(I.gSpeedMultiplier(s),1));}finally{W.Core.AmountFormulas=old;}});
test('D12 extra G speed uses the first tier as the base for all five tiers',()=>{
  const s=ready();
  assert(B.eq(I.gSpeedMultiplier(s),1));
  stock(s,0,99);
  const firstTierBonus=B.sub(I.gSpeedMultiplier(s),1);
  assert(B.gt(firstTierBonus,0));
  for(let tier=1;tier<=5;tier++){
    const isolated=ready();
    stock(isolated,tier-1,99);
    close(I.gSpeedMultiplier(isolated),B.add(1,B.mul(tier,firstTierBonus)));
  }
});
test('full quantity tails enter stable log and high values remain finite and monotone',()=>{const s=ready();stock(s,0,A.fromParts(99,['1']));close(I.gSpeedMultiplier(s),1+.025*Math.log10(101),'1e-14');for(const i of [0,1,2,3,4]){let prev=B.ONE;for(const v of ['1e100','ee20','eee20']){stock(s,i,v);const x=I.gSpeedMultiplier(s);assert(B.isFiniteBN(x)&&B.gte(x,prev));prev=x;}}});
test('official G preparation credits exactly one extra multiplier without changing prices',()=>{for(const challenge of [null,'trueGraham'])for(const fixedSources of [false,true]){const a=ready(false),b=ready();for(const s of [a,b]){s.activeChallenge=challenge;for(let i=0;i<5;i++)stock(s,i,99);}const m=I.gSpeedMultiplier(b);assert.deepEqual(JSON.parse(JSON.stringify(W.Meta.RankSettlement.rules(a,'base'))),JSON.parse(JSON.stringify(W.Meta.RankSettlement.rules(b,'base'))));for(const s of [a,b])C.advanceG(M.get(s),.1,M.quantity(s,4),s,{fixedSources});close(M.get(b).gBatch.funding,B.mul(M.get(a).gBatch.funding,m));assert(B.gte(M.get(b).superProgress,0));}});
test('frozen profile captures the same UI rate and freezes D12 inputs',()=>{const a=ready(false),b=ready();for(const s of [a,b])for(let i=0;i<5;i++)stock(s,i,99);const pa=M.captureFrozen(a),pb=M.captureFrozen(b),m=I.gSpeedMultiplier(b);close(pb.g.rate,B.mul(pa.g.rate,m));close(pb.g.rate,M.view(b).speed);stock(b,0,'1e100');C.frozenG(M.get(b),10,pb.g);close(M.get(b).gBatch.funding,B.mul(pb.g.rate,10));assert(B.gte(M.get(b).superProgress,0));});
test('purchased D12 survives Save and refund includes500; previews have no mutation',()=>{let s=ready();s=W.Core.Save.prepare(W.Core.Save.envelope(s)).state;const before=serial(s),v=I.previewRebirth(s,{respec:true});const loaded=W.Core.Save.prepare(W.Core.Save.envelope(s)).state;assert.deepEqual(serial(loaded),before);assert(I.has(loaded,'D12'));close(v.refund,I.invested(s));assert(B.gte(v.refund,500));I.gSpeedMultiplier(s);M.captureFrozen(s);assert.deepEqual(serial(s),before);});
test('D12 ownership does not start G before final fractal unlock',()=>{const s=ready(),n=M.get(s);n.gIndex=0;n.fractalLevel=0;n.purchases.fill(false);n.rankBasis=W.Core.RankBasis.create(n);stock(s,0,99);assert(B.eq(M.captureFrozen(s).g.rate,0));assert.equal(M.captureFrozen(s).g.active,false);});
test('cooperative preparation and cancellation keep source state atomic',()=>{const s=ready();for(let i=0;i<5;i++)stock(s,i,99);const before=serial(s),work=M.prepareWork(s,.1);const first=work.advance({maximumOperations:1});assert(!first.done);work.cancel();assert.deepEqual(serial(s),before);const next=M.prepareWork(s,.1);let done=false;for(let k=0;k<10000&&!done;k++)done=next.advance({maximumOperations:8}).done;assert(done);assert(next.result());assert.deepEqual(serial(s),before);});
module.exports={ready};

test('every D11 prerequisite is required and respec refunds actual payment',()=>{const s=ready(false);for(const id of ['D11-1','D11-2','D11-3']){delete s.meta.infinity.upgrades[id];assert(!I.purchase(s,'D12'));s.meta.infinity.upgrades[id]=true;}const before=I.previewRebirth(s,{respec:true}).refund;assert(I.purchase(s,'D12'));close(B.sub(I.previewRebirth(s,{respec:true}).refund,before),500);});
test('math failure during real advance rolls back all persistent fields',()=>{const s=ready();for(let i=0;i<5;i++)stock(s,i,99);const before=serial(s),original=W.Core.AmountFormulas;let calls=0;W.Core.AmountFormulas={...original,logOnePlusRatio(...args){if(++calls===2)throw Error('D12 injected');return original.logOnePlusRatio(...args);}};try{assert.throws(()=>M.advance(s,.1),/D12 injected/);assert.deepEqual(serial(s),before);}finally{W.Core.AmountFormulas=original;}});
