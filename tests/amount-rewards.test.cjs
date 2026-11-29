'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {setupAmount, setup75} = require('./amount-fixture.cjs');
const {loadProductionNumericRuntime} = require('./helpers/production-numeric-runtime.cjs');

function setup({W} = loadProductionNumericRuntime()) {
  const s = W.Simulation.OfflineHeadless.create({domain:W.Core.State.fresh()}, {
    checkpoint(){}, yield:()=>Promise.resolve()
  }).getState();
  return {W, A:W.Core.Amount, S:W.Core.State, I:W.Meta.Infinity,
    T:W.Meta.Treasures, L:W.Meta.TreasureLedger, s};
}

function legacyTreasureFixture() {
  const runtime = setup75();
  // Schema 75 used both models. Select model 1 before constructing the world
  // so its initial state contains no model-2 treasure anchors.
  const core = runtime.W.Core;
  core.Config = Object.freeze({...core.Config, closedBatchVersion:1});
  const fixture = setup(runtime);
  assert.equal(fixture.s.meta.closedBatchModel,1);
  assert.deepEqual(Object.keys(fixture.s.meta.treasureBatch),[]);
  return fixture;
}

test('model 1: treasure inventory keeps one item above a huge count through whole-stock payment',()=>{const {W,A,T,L,s}=legacyTreasureFixture();T.add(s,'fuBao','1e100',{applyAwardMultiplier:false});T.add(s,'fuBao',1,{applyAwardMultiplier:false});assert.equal(A.compare(A.fromParts(0,L.stock(s,'fuBao')),A.fromParts('1e100',[1])),0);assert(T.spend(s,'fuBao','1e100'));assert.equal(A.compare(A.fromParts(0,L.stock(s,'fuBao')),1),0);});
test('model 1 treasure stock migrates once and a payment survives model 2 reload', () => {
  const old = legacyTreasureFixture();
  const {W, A, T} = setup();
  const key = 'fuBao';
  const envelope = (runtime, state) => JSON.parse(JSON.stringify(
    runtime.Core.Save.envelope(state,false,{offlineRecoveryOverride:null})
  ));

  // The unit above 100 is representable in both models. The unit above 1e100
  // belongs to the legacy exact ledger and rounds down on model-2 import.
  for (const [principal, remainder] of [['100',1], ['1e100',0]]) {
    const source = old.S.fresh();
    old.T.add(source,key,principal,{applyAwardMultiplier:false});
    old.T.add(source,key,1,{applyAwardMultiplier:false});
    assert.equal(old.A.compare(old.T.quantity(source,key),old.A.add(principal,1)),0);

    const legacy = envelope(old.W,source);
    assert.equal(legacy.numericModelVersion,1);
    const state = W.Core.Save.prepare(legacy).state;
    assert.equal(state.meta.closedBatchModel,2);
    assert.equal(A.compare(T.quantity(state,key),A.add(principal,remainder)),0);
    assert.equal(T.spend(state,key,principal),true);

    const saved = envelope(W,state);
    assert.equal(saved.numericModelVersion,2);
    const loaded = W.Core.Save.prepare(saved).state;
    assert.equal(A.compare(T.quantity(loaded,key),remainder),0);
    assert.equal(T.spend(loaded,key,principal),false);
  }
});

test('Infinity upgrade purchase spends the complete point balance',()=>{const {W,A,I,s}=setup(),n=I.get(s);n.upgradesUnlocked=true;Object.assign(n,A.fieldParts(A.fromParts('1e100',[7]),'points'));const price=W.Meta.InfinityConfig.nodes['B1-1'].price;assert(I.purchase(s,'B1-1'));assert.equal(A.compare(A.field(I.get(s),'points'),A.subtract(A.fromParts('1e100',[7]),price)),0);});
test('Infinity paid ledger and normalization retain exact refundable counts',()=>{const {W,A,I,s}=setup(),n=I.get(s);n.upgrades['B1-1']=true;n.purchaseLedger=[{nodeId:'B1-1',...A.fieldParts(A.fromParts('1e100',[37]),'pricePaid')}];const next=I.normalize(n);assert.equal(A.compare(A.field(next.purchaseLedger[0],'pricePaid'),A.fromParts('1e100',[37])),0);s.meta.infinity=next;assert.equal(typeof I.investedQuantity,'function');assert.equal(A.compare(I.investedQuantity(s),A.fromParts('1e100',[37])),0);});
test('silver sea carries a subprecision fraction into one exact point',()=>{const {W,A,I,s}=setup(),n=I.get(s);for(const key of ['points','totalPointsEarned'])Object.assign(n,A.fieldParts(A.fromParts('1e100',[37]),key));n.silverSeaProgress={version:1,requirement:'1',remaining:'1e-120',carry:'0'};I.awardSilverSea(s,1,'1e-120');for(const key of ['points','totalPointsEarned'])assert.equal(A.compare(A.field(I.get(s),key),A.fromParts('1e100',[38])),0);});
test('Infinity rebirth reward retains the complete TREE rank before integer flooring',()=>{const {W,A,I,s}=setup(),rank=W.Core.Rank.add('ee20',37);W.Meta.BigNumbers.get(s).tree.rank=rank;I.get(s).unlocked=true;const preview=I.previewRebirth(s);assert(preview.quantities);assert.equal(A.compare(preview.quantities.points,W.Meta.BigNumbers.rankQuantity(rank)),0);});

test('finite progress retains all low words and proves a deficient exact boundary',()=>{const {W,A,s}=setup(),F=W.Core.FiniteProgress,start=A.fromParts(100,['-1e-120']),point=F.create(100,start),next=F.advance(point,A.fromParts('1e-120',['-1e-240']));assert.equal(next.crossed,false);assert.equal(A.compare(F.quantity(next.point),A.fromParts(100,['-1e-240'])),0);assert.equal(A.compare(F.remainingQuantity(next.point),'1e-240'),0);const restored=JSON.parse(JSON.stringify(next.point));assert.equal(A.compare(F.quantity(restored),F.quantity(next.point)),0);assert(F.advance(restored,A.from('1e-240')).crossed);});
test('finite progress normalization preserves more than three represented components',()=>{const {W,A,s}=setup(),F=W.Core.FiniteProgress,start=A.fromParts(10,['1e-120','1e-240','1e-360']),point=F.create(100,start);assert.equal(A.compare(F.quantity(point),start),0);const next=F.accumulate(point,A.from('1e-480'));assert.equal(A.compare(F.quantity(next),A.add(start,'1e-480')),0);});

test('model 1: real treasure progress keeps every finite residual through a fractional fixed source',()=>{const {W,A,L,s}=legacyTreasureFixture(),key='fitnessMembershipCard',start=A.fromParts(10,['1e-120','1e-240','1e-360']);W.Meta.TreasureProgress.ensure(s);L.write(s,key,A.words(start));W.Meta.TreasureProgress.advanceFixed(s,key,.1,{eligible:true,gain:1,award:1});assert.equal(A.compare(A.fromParts(0,L.progress(s,key)),A.add(start,.1)),0);});
test('model 1: treasure demand formula receives a complete integer inventory',()=>{const {W,A,T,L,s}=legacyTreasureFixture(),key='fuBao',F=W.Core.AmountFormulas,seen=[];T.add(s,key,'1e100',{applyAwardMultiplier:false});T.add(s,key,37,{applyAwardMultiplier:false});assert.equal(typeof T.quantity,'function');W.Core.AmountFormulas={...F,powerWithExponent(base,exponent){seen.push(exponent);return F.powerWithExponent(base,exponent);}};W.Meta.TreasureProgress.requirement(key,T.quantity(s,key),s);assert(seen.some(v=>A.isAmount(v)&&A.compare(v,A.fromParts('1e100',[37]))===0));});

for(const [mode,units,gain]of [['capped','1e100','1e10000'],['uncapped','1e200',1]])test('model 1: the existing '+mode+' high-batch dispatcher forwards complete inventory',()=>{const {W,A,T,L,s}=legacyTreasureFixture(),key='skyCrystal';T.add(s,key,'1e100',{applyAwardMultiplier:false});T.add(s,key,37,{applyAwardMultiplier:false});const P=W.Meta.TreasureProgress,demands=[],inverses=[];W.Meta.TreasureProgress={...P,requirement(k,n,...args){demands.push(n);return P.requirement(k,n,...args);},affordableEstimate(k,n,...args){inverses.push(n);return P.affordableEstimate(k,n,...args);}};P.advanceFixed(s,key,units,{eligible:true,gain,award:1});const seen=mode==='capped'?demands:inverses;assert(seen.some(n=>A.isAmount(n)&&A.compare(n,A.fromParts('1e100',[37]))===0));assert.equal(W.Core.AmountLedger.sign(L.stock(s,key)),1);assert.equal(s.meta.treasureProgressPending[key].length,0);});

test('high multiverse promotion debits the complete nonrefundable point balance',()=>{const {W,A,I,s}=setup(),H=W.Meta.HighMultiverse,X=W.Cultivation.Xiuzhen;s.cultivation.active='immortal';X.get(s).realm=12;X.get(s).highestRealm=12;s.meta.highMultiverse={...H.fresh(),order:'3',owner:'immortal'};Object.assign(s.meta.highMultiverse,A.fieldParts(A.from('1e100')));I.get(s).upgrades.C6=true;Object.assign(I.get(s),A.fieldParts(A.fromParts('1e100',[37]),'points'));const preview=H.preview(s);assert(preview.allowed);assert(H.promote(s));assert.equal(A.compare(I.quantity(s),A.subtract(A.fromParts('1e100',[37]),preview.cost)),0);assert.equal(I.get(s).purchaseLedger.length,0);});
test('exploration lifetime statistics retain a tiny confirmed increment',()=>{const {W,A,s}=setup(),stats=s.meta.statistics;Object.assign(stats,A.fieldParts(A.fromParts('1e100',[37]),'explorationTotal'));W.Cultivation.ImmortalLogic.addExplorationProgress(.1);assert.equal(A.compare(A.field(stats,'explorationTotal'),A.fromParts('1e100',['37','.1'])),0);});
test('model 1: natural treasure crossing retains the full tiny remainder',()=>{const {W,A,s}=legacyTreasureFixture(),X=W.Cultivation.ExplorationProgress,F=W.Core.FiniteProgress;s.goldenCoreUnlocked=true;s.explorationRewards=X.fresh();s.explorationRewards.natural=F.create(10,A.fromParts(10,['-1e-120','-1e-240','-1e-360']));const gain=X.natural(s,A.fromParts('1e-120',['1e-240','1e-360','1e-480']));assert(W.Core.BigNum.eq(gain,1));assert.equal(A.compare(F.quantity(s.explorationRewards.natural),'1e-480'),0);});
test('seize progress refuses an exact deficient threshold and retains its carry',()=>{const {W,A,s}=setup(),X=W.Cultivation.ExplorationProgress;s.explorationRewards={...X.fresh(),seize:'100',seizeResidual:['-1e-120']};assert.equal(X.seize(s,A.fromParts('1e-120',['-1e-240'])),false);assert.equal(A.compare(A.fromParts(s.explorationRewards.seize,s.explorationRewards.seizeResidual),A.fromParts(100,['-1e-240'])),0);assert(X.seize(s,'1e-240'));assert(s.unlockedAchievements.seizeFoundation);});

test('model 1: natural treasure can consume the last exact level below a huge cap',()=>{const {W,A,T,s}=legacyTreasureFixture(),X=W.Cultivation.ExplorationProgress,F=W.Core.FiniteProgress,B=W.Core.BigNum;s.goldenCoreUnlocked=true;s.spiritWorldAscensionUnlocked=true;s.naturalTreasureLevel=B.BN('1e100');s.explorationRewards={...X.fresh(),levelResidual:['37']};T.add(s,'mysticHeavenSacredTree','5e99',{applyAwardMultiplier:false});T.add(s,'mysticHeavenSacredTree',9,{applyAwardMultiplier:false});const demand=B.mul(2000,W.Core.AmountFormulas.powerWithExponent(A.from(B.div(1,.6)),A.fromParts('1e100',[27])));s.explorationRewards.natural=F.create(demand);assert(X.belowCap(s));assert(B.eq(X.natural(s,demand),1));assert.equal(A.compare(A.fromParts(0,X.levelWords(s)),A.fromParts('1e100',[38])),0);assert.equal(X.belowCap(s),false);});

test('model 1: small exponential treasure batches retain the geometric cumulative law at huge stock',()=>{const {W,A,T,L,s}=legacyTreasureFixture(),P=W.Meta.TreasureProgress,key='fuBao';T.add(s,key,'1e100',{applyAwardMultiplier:false});T.add(s,key,37,{applyAwardMultiplier:false});P.ensure(s);const original=T.quantity(s,key),first=P.requirement(key,original,s);L.write(s,key,A.words(A.scale(A.from(first),2)));P.advanceFixed(s,key,0,{eligible:true,gain:0,award:1});assert.equal(A.compare(T.quantity(s,key),A.add(original,1)),0);assert.equal(A.compare(A.fromParts(0,L.progress(s,key)),first),0);});

test('legacy finite-progress reads cannot activate future residual fields',()=>{const {W}=setupAmount({model:74}),A=W.Core.Amount,F=W.Core.FiniteProgress,p={version:1,requirement:'100',remaining:'90',carry:'0',residual:['999']};assert.equal(A.compare(F.quantity(p),10),0);assert.equal(A.compare(F.remainingQuantity(p),90),0);});

test('treasure transactions share only their own synchronous numeric preparation',()=>{const {W}=loadProductionNumericRuntime(),A=W.Core.Amount,L=W.Meta.TreasureLedger,s=W.Core.State.fresh();let first;L.transaction(s,()=>{first=A.fromParts('1e100',[37]);assert.equal(A.fromParts('1e100',[37]),first,'same treasure transaction repeated complete numeric preparation');});L.transaction(s,()=>assert.notEqual(A.fromParts('1e100',[37]),first,'preparation escaped its transaction'));const meta=s.meta;assert.throws(()=>L.transaction(s,()=>{s.meta.treasures.fuBao=3;throw Error('late treasure failure');}));assert.equal(s.meta,meta);});

test('Xiuzhen Sheng progress retains every exact tail through normalization, income preparation and Save reload',()=>{const {W}=loadProductionNumericRuntime(),A=W.Core.Amount,F=W.Core.FiniteProgress,X=W.Cultivation.Xiuzhen,S=W.Core.State,s=S.fresh(),value=A.fromParts('.25',['1e-120','1e-240']),point=F.create(1,value);assert(point.residual.length>0);X.get(s).shengProgress.fuBao=point;const normalized=X.normalize(X.get(s));assert.equal(A.compare(F.quantity(normalized.shengProgress.fuBao),value),0,'normalization discarded a confirmed Sheng tail');const gains=Object.fromEntries(X.resourceKeys.map(k=>[k,W.Core.BigNum.ONE]));assert.equal(A.compare(F.quantity(X.prepare(s,gains).shengProgress.fuBao),value),0,'income preparation discarded a confirmed Sheng tail');const loaded=W.Core.Save.prepare(JSON.parse(JSON.stringify(W.Core.Save.envelope(s,false,{offlineRecoveryOverride:null})))).state;assert.equal(A.compare(F.quantity(X.get(loaded).shengProgress.fuBao),value),0,'save reload discarded a confirmed Sheng tail');});

test('late Sheng failure discards COW progress and earlier treasure awards together',()=>{const {W}=loadProductionNumericRuntime(),A=W.Core.Amount,S=W.Core.State,X=W.Cultivation.Xiuzhen,s=S.fresh();X.get(s).shengProgress.fuBao=W.Core.FiniteProgress.create(1,A.fromParts('.5',['1e-120']));const before=JSON.stringify(S.toSerializable(s)),old=X.get(s);assert.throws(()=>X.awardSheng(s,1,{rate:W.Core.BigNum.ONE,quantityRate:A.from(1),keys:['fuBao','invalid']}),/Unknown Sheng/);assert.equal(X.get(s),old);assert.equal(JSON.stringify(S.toSerializable(s)),before);});

test('confirmed finite numeric points are immutable leaves in simulation clones, while exported data remains detached',()=>{const {W}=loadProductionNumericRuntime(),A=W.Core.Amount,F=W.Core.FiniteProgress,S=W.Core.State,s=S.fresh(),value=A.fromParts('.25',['1e-120','1e-240']),point=F.create(1,value);assert(Object.isFrozen(point),'confirmed finite point remains mutable');assert(Object.isFrozen(point.residual));s.meta.treasureProgressFinite={fuBao:point};const simulation=S.cloneForSimulation(s),exported=S.toSerializable(s);assert.equal(simulation.meta.treasureProgressFinite.fuBao,point,'simulation reparsed an immutable numeric leaf');assert.notEqual(exported.meta.treasureProgressFinite.fuBao,point);assert.notEqual(exported.meta.treasureProgressFinite.fuBao.residual,point.residual);exported.meta.treasureProgressFinite.fuBao.remaining='0';assert.equal(A.compare(F.quantity(point),value),0);const original=W.Core.Amount;W.Core.Amount={...original,fromParts(){throw Error('repeated finite point validation');}};assert.equal(F.validate(point),point);W.Core.Amount=original;const raw={version:1,requirement:'1',remaining:'1',carry:'0',residual:['1e-120']},before=JSON.stringify(raw);F.validate(raw);assert.equal(JSON.stringify(raw),before);assert.equal(Object.isFrozen(raw),false);raw.residual[0]='bad';assert.throws(()=>F.validate(raw));});

test('model 1: treasure initialization adopts validated finite records without trusting foreign frozen data or dropping unknown fields',()=>{const {W,s}=legacyTreasureFixture(),F=W.Core.FiniteProgress,raw={version:1,requirement:'10',remaining:'9',carry:'1e-120',residual:['1e-240']};s.meta.treasureProgressFinite={fuBao:raw};W.Meta.TreasureProgress.ensure(s);assert.equal(F.isCanonical(s.meta.treasureProgressFinite.fuBao),true,'loaded finite record stayed unverified mutable data');assert.equal(Object.isFrozen(raw),false);assert.equal(raw.residual[0],'1e-240');const unknown={...raw,note:'retained'},next=F.canonical(unknown);assert.equal(next.note,'retained');assert.equal(F.isCanonical(next),false);assert.throws(()=>F.validate(Object.freeze({...raw,residual:Object.freeze(['bad'])})));assert.throws(()=>F.record(1,2,0));});

test('confirmed finite records capture mutable Decimal tail parameters as immutable numeric text',()=>{const {W}=loadProductionNumericRuntime(),A=W.Core.Amount,F=W.Core.FiniteProgress,tail=W.Core.BigNum.BN('1e-120'),point=F.record(1,1,0,[tail]);tail.mag=-240;assert.equal(A.compare(F.quantity(point),'1e-120'),0,'mutable parameter changed a confirmed finite record');assert.equal(typeof point.residual[0],'string');});

test('Sheng shares completed integer splitting only for the same full prior progress within one award',()=>{const {W}=loadProductionNumericRuntime(),A=W.Core.Amount,F=W.Core.FiniteProgress,X=W.Cultivation.Xiuzhen,T=W.Meta.Treasures,s=W.Core.State.fresh(),keys=['fuBao','tianNiPearl','mysteriousGreenBottle'];const p=A.fromParts('.25',['1e-120']),different=A.fromParts('.25',['2e-120']);X.get(s).shengProgress[keys[0]]=F.create(1,p);X.get(s).shengProgress[keys[1]]=F.create(1,p);X.get(s).shengProgress[keys[2]]=F.create(1,different);let splits=0;W.Core.Amount={...A,integerPart(value){if(A.compare(value,2)>0&&A.compare(value,3)<0)splits++;return A.integerPart(value);}};const rate=A.fromParts(2,['1e-240']);X.awardSheng(s,1,{rate:A.project(rate),quantityRate:rate,keys});assert.equal(splits,2,'equal full progress was split repeatedly or distinct tails were collapsed');for(const key of keys)assert.equal(A.compare(T.quantity(s,key),2),0);assert.equal(A.compare(F.quantity(X.get(s).shengProgress[keys[0]]),A.add(p,'1e-240')),0);assert.equal(A.compare(F.quantity(X.get(s).shengProgress[keys[2]]),A.add(different,'1e-240')),0);const retained=X.get(s).shengProgress[keys[1]],before=JSON.stringify(retained);assert(F.isCanonical(retained));assert(Object.isFrozen(retained));X.awardSheng(s,1,{rate:W.Core.BigNum.BN('.1'),quantityRate:A.from('.1'),keys:[keys[0]]});assert.equal(JSON.stringify(retained),before);assert.equal(X.get(s).shengProgress[keys[1]],retained);assert.equal(A.compare(F.quantity(X.get(s).shengProgress[keys[0]]),A.add(A.add(p,'1e-240'),'.1')),0);});

test('repeated Sheng targets use their updated progress and later calls use their new frozen rate',()=>{const {W}=loadProductionNumericRuntime(),A=W.Core.Amount,X=W.Cultivation.Xiuzhen,F=W.Core.FiniteProgress,T=W.Meta.Treasures,s=W.Core.State.fresh();X.get(s).shengProgress.fuBao=F.create(1,'.25');X.awardSheng(s,1,{rate:W.Core.BigNum.BN('2.6'),quantityRate:A.from('2.6'),keys:['fuBao','fuBao']});assert.equal(A.compare(T.quantity(s,'fuBao'),5),0);assert.equal(A.compare(F.quantity(X.get(s).shengProgress.fuBao),'.45'),0);X.awardSheng(s,1,{rate:W.Core.BigNum.BN('3.6'),quantityRate:A.from('3.6'),keys:['fuBao']});assert.equal(A.compare(T.quantity(s,'fuBao'),9),0);assert.equal(A.compare(F.quantity(X.get(s).shengProgress.fuBao),'.05'),0);});
