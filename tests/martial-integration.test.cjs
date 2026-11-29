'use strict';
const assert=require('node:assert/strict');
// Exercise the original official martial save protocol and its challenge reset rules.
const {W,context}=require('./amount-fixture.cjs').setup75({targetSchema:71});
context.confirm=()=>true;
const S=W.Core.State,R=W.Core.Runtime,B=W.Core.BigNum,M=W.Cultivation.Martial,C=W.Meta.Challenges;
const install=s=>W.Simulation.OfflineHeadless.create({domain:S.normalizeDomain(S.toSerializable(s))},{checkpoint(){},yield:()=>Promise.resolve()}).getState();
assert.equal(W.Core.Config.saveKey,'wis-infinite-power-save-v2');
assert.equal(W.Core.Config.saveVersion,71);
let choice=install(S.fresh());W.Cultivation.ImmortalLogic.chooseCultivation('武道');assert.equal(choice.cultivation.active,null,'martial follows standard cultivation choice gate');
choice.meta.achievements.scale2=true;choice.activeChallenge='fiveMisfortunes';W.Cultivation.ImmortalLogic.chooseCultivation('武道');assert.equal(choice.cultivation.active,null);
choice.activeChallenge=null;W.Cultivation.ImmortalLogic.chooseCultivation('武道');assert.equal(choice.cultivation.active,'martial');
W.Cultivation.ImmortalLogic.chooseCultivation('仙道');assert.equal(choice.cultivation.active,'martial','selection cannot be switched after choosing');
let s=S.fresh();s.cultivationSystem='武道';assert.equal(s.cultivation.active,'martial');
assert.equal(s.cultivationSystem,'武道');assert.equal(M.amount(s,'qi').toString(),'0');
const aliased=S.toSerializable(s);aliased.cultivation.active='武道';assert.equal(S.normalizeDomain(aliased).cultivation.active,'martial');
s.cultivation.systems.martial.resources.qi.amount=B.BN(123);
let envelope=W.Core.Save.envelope(s), loaded=W.Core.Save.prepare(envelope).state;
assert.equal(loaded.cultivation.active,'martial');assert(M.amount(loaded,'qi').eq(123));
assert(W.Core.Save.prepare({...envelope,testVariant:undefined}).state);
const broken=S.toSerializable(s);broken.cultivation.systems.martial.resources.qi.amount='-1';
assert.throws(()=>S.normalizeDomain(broken));
s=install(S.fresh());s.cultivation.active='martial';W.Core.Resources.setSystem('martial','heart',200,s);W.Core.Resources.setSystem('martial','soul',100,s);
assert(M.buy(s,'innerHarmony'),'inner harmony ability can unlock its own challenges before harmony achievement');
assert(s.meta.martialQualifications.innerHarmony);assert(M.buy(s,'innate'),'innate ability can unlock meridians before innate achievement');assert(s.meta.martialQualifications.innate);
const qualifications=W.Core.Save.prepare(W.Core.Save.envelope(s)).state.meta.martialQualifications;
assert(qualifications.innerHarmony&&qualifications.innate,'both challenge qualification keys survive strict save normalization');
s=install(S.fresh());s.cultivation.active='martial';s.cultivation.systems.martial.abilities.sanTi=1;s.cultivation.systems.martial.abilities.reverseArt=1;
for(const key of ['martialIntentQi','martialHeartIntent','martialQiPower','martialMeridians'])assert.equal(C.challengeUnlocked(key),false,'unrelated abilities do not unlock '+key);
s.cultivation.systems.martial.abilities.innerHarmony=1;
for(const key of ['martialIntentQi','martialHeartIntent','martialQiPower'])assert(C.challengeUnlocked(key));
s.cultivation.systems.martial.abilities.innate=1;assert(C.challengeUnlocked('martialMeridians'));
assert(W.Meta.Achievements.challengesUnlocked(),'martial abilities unlock challenges page before ordinary scale4');
s.cultivation.systems.martial.resources.heart.amount=B.BN(30);s.joules=B.BN(1000000);s.power=B.BN(100000);
const preQi=M.preview(s,'qi'),preBody=M.preview(s,'body');s.challengeCompletions.martialStealHeaven=1;
assert(M.preview(s,'qi').gain.gt(preQi.gain));assert(M.preview(s,'body').gain.gt(preBody.gain));
s.cultivation.systems.martial.resources.qi.amount=B.BN(1000);s.cultivation.systems.martial.resources.body.amount=B.BN(1000);
const rewardHeart=M.preview(s,'heart');s.challengeCompletions.martialStealHeaven=0;
assert(M.preview(s,'heart').gain.eq(rewardHeart.gain),'steal reward does not exponentiate heart conversion');
s=S.fresh();s.cultivation.active='martial';s.meta.martialQualifications={stealHeaven:true,innerHarmony:true,innate:true};
s.cultivation.systems.martial.resources.qi.amount=B.BN(100);s.cultivation.systems.martial.abilities.stealHeaven=1;
s=install(s);assert(C.challengeUnlocked('martialStealHeaven'));C.startChallenge('martialStealHeaven');
s=R.getState();assert.equal(s.cultivation.active,'martial');assert.equal(s.activeChallenge,'martialStealHeaven');
assert(M.amount(s,'qi').eq(0));assert.equal(M.get(s).abilities.stealHeaven||0,0);assert(s.meta.martialQualifications.stealHeaven);
C.exitChallenge();assert(C.challengeUnlocked('martialStealHeaven'),'qualification survives fresh-resource retry');
C.startChallenge('martialStealHeaven');s=R.getState();s.cultivation.systems.martial.resources.heart.amount=B.BN(30);
assert(C.checkActiveChallengeCompletion());assert.equal(s.challengeCompletions.martialStealHeaven,1);
for(const key of ['martialIntentQi','martialHeartIntent','martialQiPower'])s.challengeCompletions[key]=1;
W.Meta.Achievements.recordCurrent();assert(W.Meta.Achievements.has(s,'martialHarmony'));
s.highestScaleIndex=6;W.Meta.Achievements.recordCurrent();assert(!W.Meta.Achievements.has(s,'martialFlow'));assert(!W.Meta.Achievements.has(s,'martialFlowCity'));
assert(!W.Meta.Achievements.definitions().some(a=>['martialFlow','martialFlowCity'].includes(a.key)));
const legacy=S.toSerializable(s);legacy.meta.achievements.martialFlow=true;legacy.meta.achievements.martialFlowCity=true;
const restored=S.normalizeDomain(legacy);assert(!restored.meta.achievements.martialFlow);assert(!restored.meta.achievements.martialFlowCity);
assert.equal(JSON.stringify(restored.cultivation.systems.martial),JSON.stringify(s.cultivation.systems.martial),'retiring achievements preserves earned balances, levels and progress');
const ordinary=S.fresh();install(ordinary);const p=W.Power.ScaleLogic.resourceSoftcapExponent(B.BN('1e10'));
s=S.fresh();s.cultivation.active='martial';s.cultivation.systems.martial.resources.heart.amount=B.BN(1000);s=install(s);
assert(B.BN(W.Power.ScaleLogic.resourceSoftcapExponent(B.BN('1e10'))).gt(p));
const special=W.Power.ScaleLogic.specialResourceSoftcapExponent(B.BN('1e10'));
s.activeChallenge='martialStealHeaven';W.Core.Effects.invalidate();
assert(B.BN(W.Power.ScaleLogic.resourceSoftcapExponent(B.BN('1e10'))).eq(p));
assert(B.BN(W.Power.ScaleLogic.specialResourceSoftcapExponent(B.BN('1e10'))).eq(special));
assert(B.BN(W.Power.ScaleLogic.resourceSoftcapExponent(B.BN('1e10'),'mana')).eq(p),'heart does not relax Mana-derived gains');
assert.equal(W.Core.Registries.getActiveCultivation(s).id,'martial');
assert(W.Core.Sources.collect('joules',s).some(x=>x.id==='martialQiJ'));
// Each threshold removes only its own and earlier stages; falling heart restores
// their pressure. With the live 0.6 cap and quadratic relief, sqrt(5/6)
// of each requirement removes exactly half of the pressure.
s=S.fresh();s.cultivation.active='martial';s=install(s);
const scale=W.Power.ScaleLogic, high=B.BN('1e30');
const baseline=scale.resourceSoftcapStageExponents(high);
for(const [name,threshold] of [['爆墙',1],['爆屋',10],['爆楼',40],['爆街',120],['爆城',1000]]) {
 s.cultivation.systems.martial.resources.heart.amount=B.BN(threshold*Math.sqrt(5/6));W.Core.Effects.invalidate();
 const partial=scale.resourceSoftcapStageExponents(high).find(x=>x.name===name);
 const original=baseline.find(x=>x.name===name);
 assert(partial,name+' partial heart stage survives');
 assert(B.BN(partial.exponent).sub(B.add(original.exponent,B.mul(B.sub(1,original.exponent),.5))).abs().lt('1e-12'),name+' half pressure relief');
 s.cultivation.systems.martial.resources.heart.amount=B.BN(threshold);W.Core.Effects.invalidate();
 assert(!scale.resourceSoftcapStageExponents(high).some(x=>x.name===name),name+' complete removal');
 s.cultivation.systems.martial.resources.heart.amount=B.ZERO;W.Core.Effects.invalidate();
 assert(scale.resourceSoftcapStageExponents(high).some(x=>x.name===name),name+' reactivates after conversion/spend');
}
const borrowed=M.get(s);W.Core.Resources.addSystem('martial','qi',5,s);
assert.notEqual(M.get(s),borrowed);assert(borrowed.resources.qi.amount.eq(0));assert(M.amount(s,'qi').eq(5));
const draft=S.createDraft(s);W.Core.Resources.addSystem('martial','qi',7,draft.state);
assert(M.amount(draft.state,'qi').eq(12));assert(M.amount(s,'qi').eq(5),'discarded COW cannot leak martial inventory');
assert(!W.Core.Resources.spendSystem('martial','qi',6,s));assert(M.amount(s,'qi').eq(5));
assert(W.Core.Resources.spendTerms('cultivation.martial.qi',['1','1'],s));assert(M.amount(s,'qi').eq(3));
for(const key of M.resourceKeys){
 const id='cultivation.martial.'+key, definition=W.Core.Registries.resources.get(id);
 assert.equal(definition.owner,'martial');assert.equal(definition.snapshot,false);
 W.Core.Resources.set(id,100,s);const before=JSON.stringify(S.toSerializable(s));
 for(const cost of [-1,NaN,Infinity,'bad',101]){assert.equal(W.Core.Resources.spend(id,cost,s),false);assert.equal(JSON.stringify(S.toSerializable(s)),before);}
 assert(W.Core.Resources.spend(id,0,s));assert.equal(JSON.stringify(S.toSerializable(s)),before,'zero payment has no side effect');
 W.Core.Resources.set(id,'2e10000',s);assert(W.Core.Resources.spend(id,'1e10000',s));assert(M.amount(s,key).eq('1e10000'));
}
for (const key of ['martialIntentQi','martialHeartIntent','martialQiPower','martialMeridians']) {
 s=S.fresh();s.cultivation.active='martial';s.meta.martialQualifications={innerHarmony:true,innate:true};s=install(s);C.startChallenge(key);s=R.getState();
 assert(!C.checkActiveChallengeCompletion(),key+' zero balances do not complete');
 const def=W.Core.Config.challenges[key];
 for(const [field,resource] of [['targetMartialQi','qi'],['targetMartialBody','body'],['targetMartialHeart','heart']])
   if(def[field]!==undefined)s.cultivation.systems.martial.resources[resource].amount=B.BN(def[field]);
 if(def.targetMartialJ!==undefined)s.joules=B.BN(def.targetMartialJ);
 if(def.targetMartialPower!==undefined)s.power=B.BN(def.targetMartialPower);
 if(key==='martialQiPower') s.joules=B.BN('1e20'); // Completion no longer requires balanced inventories.
 assert(C.checkActiveChallengeCompletion(),key+' complete goal');assert.equal(s.challengeCompletions[key],1);
}
console.log('PASS martial isolation, strict state/save, challenge reset/retry/completion, achievements, ordinary-only heart softcaps and adapter');
// Existing Effects candidate evaluation must read the candidate's current qi,
// even when it reuses a prepared descriptor from a different source snapshot.
{
 const a=S.fresh();a.cultivation.active='martial';a.cultivation.systems.martial.abilities.jiuYin=1;a.cultivation.systems.martial.resources.qi.amount=B.BN(99);
 const b=S.cloneForSimulation(a);b.cultivation.systems.martial.resources.qi.amount=B.BN(999);
 W.Core.Effects.withIsolatedState(a,()=>{
  assert(B.eq(W.Core.Effects.value('martial-jiuYin-power',a),1.2));
  W.Core.Effects.withState(b,()=>assert(B.eq(W.Core.Effects.value('martial-jiuYin-power',a),1.3),'dynamic martial effect reads candidate qi'));
  assert(B.eq(W.Core.Effects.value('martial-jiuYin-power',a),1.2),'candidate evaluation restores source snapshot');
 });
 console.log('PASS martial dynamic Effects candidate evaluation A/B/A');
}

const legacyFlat=S.normalize({unlockedAchievements:{martialFlow:true,martialFlowCity:true,martialHarmony:true}});
assert(!legacyFlat.meta.achievements.martialFlow&&!legacyFlat.meta.achievements.martialFlowCity);
assert(legacyFlat.meta.achievements.martialHarmony,'unrelated achievements survive migration');
