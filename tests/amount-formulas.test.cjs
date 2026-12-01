'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{setupAmount}=require('./amount-fixture.cjs');
function setup(){const {W}=setupAmount({model:75});assert(W.Core.AmountFormulas,'AmountFormulas is missing');return {W,A:W.Core.Amount,F:W.Core.AmountFormulas,B:W.Core.BigNum};}
test('nonlinear power consumes the full input on a binary rounding boundary',()=>{const {A,F}=setup();const input=A.fromParts(2,['-1e-16']);assert.equal(A.project(input).toNumber(),2);assert.equal(F.power(input,.5).toNumber(),1.414213562373095);});
test('subtraction before a power retains the tiny confirmed remainder',()=>{const {A,F,B}=setup();const input=A.subtract(A.fromParts('1e100',['1e-120']),'1e100');assert(B.eq(F.power(input,.5),'1e-60'));});
test('logarithm sees a negative tail below the head ULP',()=>{const {A,F}=setup();const result=F.log10(A.fromParts(1,['-1e-120']));assert(result.lt(0));assert.equal(result.layer,1);assert.equal(result.mag,-120.36221568869946); /* Python Decimal(200): log10(abs(log10(1-1e-120))) */});
test('equal complete factors cancel before evaluation and zero denominators refuse',()=>{const {A,F,B}=setup();const value=A.fromParts('eee20',[37]);assert(B.eq(F.productQuotient([value,17],[value]),17));assert.throws(()=>F.productQuotient([0],[0]),e=>e.code==='amount-formula-domain');});
test('fractional layer-two coordinates and retained small gains are supported',()=>{const {A,F}=setup();const input=A.fromParts('ee30.12345',[37]);const r=F.log10(input);assert.equal(r.layer,1);assert.equal(r.mag,30.12345);});
test('formula work retains arithmetic across slices without changing output',()=>{const {A,F}=setup();const input=A.fromParts(2,['-1e-16']),expected=String(F.power(input,.5));for(const limit of [1,32,256]){const w=F.prepareWork('power',[input,.5]);let calls=0;while(!w.advance({maximumOperations:limit}).done){assert(++calls<100000);}assert.equal(String(w.result()),expected);}});
test('cancelled and stale formula work cannot publish results',()=>{const {A,F}=setup();const input=A.fromParts(2,['-1e-16']);let current=true;const stale=F.prepareWork('power',[input,.5],{isCurrent:()=>current});stale.advance({maximumOperations:1});current=false;assert.throws(()=>stale.advance(),e=>e.code==='rank-work-stale');const cancelled=F.prepareWork('power',[input,.5]);cancelled.cancel();assert.throws(()=>cancelled.result(),e=>e.code==='rank-work-cancelled');});
test('over-capacity nonlinear input uses authorized Decimal precision without mutating input',()=>{const {A,F,B}=setup(),input=A.fromParts('eee20',[37]),before=JSON.stringify(A.serialize(input));assert(B.eq(F.power(input,.5),B.pow(A.project(input),.5)));assert.equal(F.capacityDiagnostics().calls,1);assert.equal(JSON.stringify(A.serialize(input)),before);});

test('log1p evaluates tiny quantities before adding the unit baseline',()=>{const {A,F}=setup();assert.equal(typeof F.logOnePlusRatio,'function');const r=F.logOnePlusRatio(A.from('1e-120'),1);assert.equal(r.sign,1);assert.equal(r.layer,1);assert.equal(r.mag,-120.36221568869946);});
test('a Decimal formula parameter retains its canonical coefficient',()=>{const {A,F,B}=setup();assert(B.eq(F.power(A.fromParts(2,['-1e-16']),B.BN('.5')),B.BN(1.414213562373095)));});

test('quantity region retains small sources through a rational multiplier',()=>{const {W,A}=setup();assert.equal(typeof W.Core.Formulas.regionQuantity,'function');const out=W.Core.Formulas.regionQuantity([A.fromParts('1e100',[37]),1],{multipliers:[.1],exponents:[1]});assert.equal(A.compare(A.subtract(out,'1e99'),'3.8'),0);});
test('quantity source combines signed additive terms before clamping',()=>{const {W,A}=setup();assert.equal(typeof W.Core.Formulas.sourceQuantity,'function');assert.equal(A.compare(W.Core.Formulas.sourceQuantity({base:-1,additive:2,multipliers:[3]}),3),0);assert.equal(A.compare(W.Core.Formulas.sourceQuantity({base:-2,additive:1}),0),0);});
test('quantity formula applies nonlinear exponents to complete inputs',()=>{const {W,A}=setup();assert.equal(typeof W.Core.Formulas.regionQuantity,'function');const out=W.Core.Formulas.regionQuantity([A.fromParts(2,['-1e-16'])],{exponents:[.5]});assert.equal(A.project(out).toNumber(),1.414213562373095);});
test('quantity softcaps qualify against the complete threshold balance',()=>{const {W,A}=setup();assert.equal(typeof W.Core.Formulas.sourceQuantity,'function');const below=A.fromParts(100,['-1e-120']),out=W.Core.Formulas.sourceQuantity({base:below,softcaps:[v=>W.Core.Formulas.quantityPowerSoftcap(v,100,.5)]});assert.equal(A.compare(out,below),0);});

test('log ratio keeps the signed subprecision offset at an exact unit boundary',()=>{const {A,F}=setup();assert.equal(typeof F.logRatio,'function');const low=F.logRatio(A.fromParts(100,['-1e-120']),100);assert.equal(low.sign,-1);assert.equal(low.layer,1);assert.equal(low.mag,-122.36221568869946);});

test('power of one plus a tiny quantity retains the positive difference from one',()=>{const {A,F}=setup();assert.equal(typeof F.powerOnePlusMinusOne,'function');const r=F.powerOnePlusMinusOne(A.from('1e-120'),.5);assert.equal(r.sign,1);assert.equal(r.layer,1);assert.equal(r.mag,-120.30102999566398);});

test('superlinear power minus one proves the upper side of a large exponent midpoint',()=>{
  const {A,F}=setup();
  const value=A.fromParts('1e2466309171146907',['5e1555272653984958']);
  // (1+x)^p-1 > x^p for x>0 and p>1. The dominant exponent
  // multiplied by 5/4 lies exactly at 3082886463933633.75.
  const result=F.powerOnePlusMinusOne(value,1.25);
  assert.equal(result.layer,1);
  assert.equal(result.mag,3082886463933634);
  assert.equal(F.powerOnePlusMinusOne('1e2466309171146905',1.25).mag,3082886463933631.5);
});

test('power-minus-one projects a layer-two result without expanding its digits',()=>{const {A,F}=setup(),r=F.powerOnePlusMinusOne(A.fromParts('ee30.12345',[37]),.5);assert.equal(r.layer,2);assert.equal(r.mag,29.822420004336017);});


test('power increments preserve positive changes below a large stock coordinate ULP',()=>{const {W}=setup(),A=W.Core.Amount,F=W.Core.AmountFormulas,B=W.Core.BigNum;assert.equal(typeof F.powerIncrement,'function');for(const [start,delta,p,expected] of [[A.from('1e100'),'1e-100',1.25,'1.25e-75'],[A.fromParts(100,['-1e-120']),'1e-110',2,'2e-108'],[A.from('1e-120'),'1e-120',.5,'4.1421356237309505e-61']]){const result=F.powerIncrement(start,delta,p);assert(B.gt(result,0));assert(Math.abs(B.div(result,expected).toNumber()-1)<1e-13);}const high=F.powerIncrement(A.fromParts('ee30',[37]),37,1.25);assert(B.gt(high,0));assert(B.eq(high,B.mul(B.pow('ee30',.25),46.25)));});

test('variable exponent power consumes a full near-one base and huge exponent',()=>{const {W,A,F}=setup();assert.equal(typeof F.powerWithExponent,'function');const result=F.powerWithExponent(A.fromParts(1,['1e-120']),A.from('1e120'));assert(Math.abs(result.toNumber()-Math.E)<1e-14);assert(W.Core.BigNum.eq(F.powerWithExponent(A.from(2),A.from(3)),W.Core.BigNum.pow(2,3)));assert(W.Core.BigNum.isFiniteBN(F.powerWithExponent(A.from(2),A.fromParts('ee20',[37]))));});
test('negative power increments support the full treasure Euler corrections',()=>{const {W,A,F}=setup(),result=F.powerIncrement(A.from(10),A.from(1),-.5);assert(Math.abs(result.toNumber()-(1/Math.sqrt(11)-1/Math.sqrt(10)))<1e-16);const tiny=F.powerIncrement(A.from('1e100'),A.from('1e-100'),-.5);assert(W.Core.BigNum.lt(tiny,0));assert(Math.abs(W.Core.BigNum.div(tiny,'-5e-251').toNumber()-1)<1e-13);});


test('complete nonlinear input covers the real graph above the former log-coordinate limit',()=>{const {W}=setupAmount({model:75}),A=W.Core.Amount,B=W.Core.BigNum;for(const [atom,mag]of [['ee1050.8198758068766',1050.5188458112127],['ee2048',2047.698970004336]]){assert.equal(W.Core.AmountFormulas.power(A.fromParts(atom,[37]),.5).mag,mag,atom);assert(B.eq(W.Core.AmountFormulas.power(A.from(atom),.5),B.pow(atom,.5)));} /* Python Decimal(200): mag + log10(.5), nearest binary64 */});


test('scoped formula reuse distinguishes complete equal-head inputs and keeps A B A isolation',()=>{const {W,A,F}=setup(),low=A.fromParts(2,['-1e-16']),high=A.fromParts(2,['1e-16']);W.Core.RankExact.withWork(()=>{const first=F.power(low,.5),middle=F.power(high,.5),last=F.power(low,.5);assert.equal(first.toNumber(),1.414213562373095);assert.equal(middle.toNumber(),1.4142135623730951);assert.equal(last.toNumber(),first.toNumber());assert(Object.isFrozen(last));});});


test('lazy product projections survive one-operation formula slices on every fast path',()=>{const {W,A,F}=setup(),make=()=>A.multiply(A.fromParts('ee30.12345',[37]),A.fromParts(1,['1e-120']));for(const [operation,args]of [['powerIncrement',()=>[2,make(),1]],['powerOnePlusMinusOne',()=>[make(),1]],['power',()=>[make(),1]],['log10',()=>[make()]],['logRatio',()=>[make(),2]],['logOnePlusRatio',()=>[make(),2]],['powerOnePlusRatio',()=>[make(),.5,2]],['productQuotient',()=>[[make(),2],[]]],['powerWithExponent',()=>[make(),2]]]){const expected=F.prepareWork(operation,args()).runSync(),work=F.prepareWork(operation,args());let slices=0;while(!work.advance({maximumOperations:1}).done)assert(++slices<100000,operation);assert(W.Core.BigNum.eq(work.result(),expected),operation);}});


test('a canonical multiword nonlinear input does not project its stock merely to select the exact formula',()=>{const {setupFuture}=require('./rank-schema-fixture.cjs'),{W}=setupFuture({transformSource(file,source){return file==='js/core/amount.js'?`WIS.Core.AmountLedger={...WIS.Core.AmountLedger,value(){throw Object.assign(Error('unneeded stock projection'),{code:'projection-probe'});}};`+source:source;}}),A=W.Core.Amount,input=A.fromParts('ee30.12345',[37]);assert(A.words(input).length>1);assert.equal(W.Core.AmountFormulas.power(input,.5).mag,29.822420004336017);});

test('canonical multiword quantities retain nonempty tails under finite carries and sparse rational normalization',()=>{const {A}=setup(),cases=[['1e100',['1e-120']],['ee30.12345',[37]],['1e2048',['-1e-120']],['1e100',[37,-12]],['ee30.12345',['-37']],['100',['-1e-120']]];for(const [main,tail]of cases){const value=A.fromParts(main,tail);if(A.words(value).length>1)assert(value.tail.length>0,JSON.stringify([main,tail]));}for(const [head,tail]of [[100,[-99]],[1,['.1','-.1']],[10,['-1','1']]]){const value=A.fromParts(head,tail);assert.equal(A.words(value).length,1);assert.equal(value.tail.length,0);}});


test('remote signed tails select the correct side of an exact logarithmic binary midpoint',()=>{const {A,F}=setup();for(const [tail,expected]of [[1,84442493013196.81],[-1,84442493013196.8]]){const value=A.fromParts('1e422212465065984',[tail]),result=F.power(value,.2);assert.equal(result.layer,1);assert.equal(result.mag,expected);const ratio=F.powerRatio(A.fromParts('1e422212465065985',[tail]),10,.2);assert.equal(ratio.layer,1);assert.equal(ratio.mag,expected);}});


test('a repeated immutable complete formula input reuses its scoped identity without serializing quantity words again',()=>{const {setup75}=require('./amount-fixture.cjs'),{W,context}=setup75({transformSource(file,source){return file==='js/core/amount-formulas.js'?`self.formulaKeyWords=0;(()=>{const A=WIS.Core.Amount;WIS.Core.Amount={...A,words(...args){self.formulaKeyWords++;return A.words(...args);}};})();`+source:source;}}),A=W.Core.Amount,F=W.Core.AmountFormulas,value=A.fromParts(2,['-1e-16']);W.Core.RankExact.withWork(()=>{assert.equal(F.power(value,.5).toNumber(),1.414213562373095);context.formulaKeyWords=0;assert.equal(F.power(value,.5).toNumber(),1.414213562373095);assert.equal(context.formulaKeyWords,0,'complete immutable input was serialized just to identify it');assert.equal(F.power(A.fromParts(2,['1e-16']),.5).toNumber(),1.4142135623730951);});});


test('formula preparation captures a Decimal exponent before the caller can mutate it',()=>{const {A,F,B}=setup(),exponent=B.BN(.5),work=F.prepareWork('power',[A.from(2),exponent]);exponent.mag=.25;assert.equal(work.runSync().toNumber(),Math.sqrt(2));});


test('a higher-layer nonlinear result does not require rounding an unused first-layer coordinate',()=>{const {A,F}=setup(),result=F.powerRatio(A.fromParts('3e432345564227567616',[1]),3,.2);assert.equal(result.layer,2);assert.equal(result.mag,16.93686100323057);});


test('exact rank-factor projection skips an irrelevant huge logarithm midpoint for both signs',()=>{const {W}=setup(),E=W.Core.RankExact,Q=W.Core.RankBudget.Q;for(const sign of [1,-1]){const value=E.rankPower(Q.decimal(10),[String(BigInt(sign)*86469112845513528n)]),result=E.project(value);assert.equal(result.sign,1);assert.equal(result.layer,2);assert.equal(result.mag,sign*16.93686100323057);}});


test('a certified nonlinear positive product avoids expanding widely separated complete factors',()=>{const {W,A,B}=setup(),base=A.fromParts('1e16000000000000001',[1]),multiplier=A.fromParts(1,['1e-100000']),original=A.multiply;W.Core.Amount={...A,multiply(left,right){if(A.words(left).length>1&&A.words(right).length>1)throw Error('unneeded distributive expansion');return original(left,right);}};const value=W.Core.Formulas.sourceQuantity({base,multipliers:[multiplier],exponents:[.5]});assert.equal(A.project(value).layer,1);assert.equal(A.project(value).mag,8000000000000001);const ordinary=W.Core.Formulas.sourceQuantity({base:2,multipliers:[3],exponents:[.5]});assert(B.eq(A.project(ordinary),B.pow(6,.5)));});

test('nonlinear positive factors can be certified without allocating a forbidden expanded intermediate',()=>{const {W,A}=setup(),tails=Array.from({length:70},(_,i)=>'1e-'+String(100000*(i+1))),left=A.fromParts('ee30.12345',tails),right=A.fromParts('ee20.12345',tails);assert.throws(()=>A.multiply(left,right),e=>e.code==='amount-unresolved');const value=W.Core.Formulas.regionQuantity([left],{multipliers:[right],exponents:[.5]});assert.equal(A.project(value).layer,2);assert.equal(A.project(value).mag,29.82242000437945);});


test('quantity product-power fallback preserves zero, signed and ordinary vendor cases',()=>{const {W,A,F,B}=setup();assert.equal(A.compare(W.Core.Formulas.sourceQuantity({base:0,multipliers:[2],exponents:[0]}),0),0);assert.throws(()=>W.Core.Formulas.sourceQuantity({base:1,softcaps:[3]}),e=>e.code==='formula-representation');for(const [left,right]of [[A.from(2),A.from(3)],[A.fromParts('1e100000',['-1']),A.fromParts(1,['1e-100000'])]])for(const exponent of [.25,.5,.75,1.25])assert(B.eq(F.productPower([left,right],exponent),F.power(A.multiply(left,right),exponent)));});

test('fused positive powers match expanded certification and retain cooperative proof work',()=>{const {W,A,F,B}=setup();for(let i=0;i<24;i++){const left=A.fromParts('1e'+String(100000+i*17),[String(i+1)]),right=A.fromParts('1e1000',['1e-100000']),e=B.BN([.25,.5,.75,1.25][i%4]),expected=F.power(A.multiply(left,right),e),actual=F.productPower([left,right],e);assert(B.eq(actual,expected),String(i));}const left=A.fromParts('1e16000000000000001',[1]),right=A.fromParts(1,['1e-100000']),work=F.prepareWork('productPower',[[left,right],.5]);let slices=0;while(!work.advance({maximumOperations:1}).done)assert(++slices<100000);assert.equal(work.result().mag,8000000000000001);const cancelled=F.prepareWork('productPower',[[left,right],.5]);cancelled.advance({maximumOperations:1});cancelled.cancel();assert.throws(()=>cancelled.result(),e=>e.code==='rank-work-cancelled');});

test('smooth full-value curves do not project multiword stock to choose their nonlinear branch',()=>{const {setup75}=require('./amount-fixture.cjs'),{W,context}=setup75({transformSource(file,source){return file==='js/core/amount.js'?`(()=>{const L=WIS.Core.AmountLedger;WIS.Core.AmountLedger={...L,value(words){if(self.blockSmoothStockProjection&&words.includes('ee30.12345'))throw Error('smooth stock projection probe');return L.value(words);}};})();`+source:source;}}),A=W.Core.Amount,value=A.fromParts('ee30.12345',[37]);context.blockSmoothStockProjection=true;const result=W.Core.Formulas.quantitySmoothPowerSoftcap(value,'ee20',.8,.2,2);assert(W.Core.BigNum.gt(result,0));});

test('nonlinear proofs read owned canonical words without reconstructing the same product sum',()=>{const {setup75}=require('./amount-fixture.cjs'),{W,context}=setup75({transformSource(file,source){return file==='js/core/amount-products.js'?source.replace('function collect(input){',`function collect(input){if(self.blockLogRecollection)throw Error('nonlinear product recollection probe');`):source;}}),A=W.Core.Amount,F=W.Core.AmountFormulas,C=W.Core.CertifiedRankMath,value=A.divide(A.fromParts('ee30.12345',[37]),3),expected=F.power(value,.5);A.from(1);context.blockLogRecollection=true;const work=F.prepareWork('power',[value,.5]);let slices=0;while(!work.advance({maximumOperations:1}).done)assert(++slices<100000);assert(W.Core.BigNum.eq(work.result(),expected));});

test('independent nested rank scopes cannot alias different formula inputs in one proof work',()=>{const {setup75}=require('./amount-fixture.cjs'),{W}=setup75(),A=W.Core.Amount,F=W.Core.AmountFormulas,C=W.Core.CertifiedRankMath,E=W.Core.RankExact,low=A.fromParts(2,['-1e-16']),high=A.fromParts(2,['1e-16']),work=C.createWork(()=>[E.withWork(()=>F.power(low,.5)),E.withWork(()=>F.power(high,.5)),E.withWork(()=>F.power(low,.5))]);let slices=0;while(!work.advance({maximumOperations:1}).done)assert(++slices<100000);assert.deepEqual(Array.from(work.result(),value=>value.toNumber()),[1.414213562373095,1.4142135623730951,1.414213562373095]);});

test('formula proof naming remains stable when nested scopes recreate equal immutable inputs after each yield',()=>{const {setup75}=require('./amount-fixture.cjs'),{W}=setup75(),A=W.Core.Amount,F=W.Core.AmountFormulas,C=W.Core.CertifiedRankMath,E=W.Core.RankExact,work=C.createWork(()=>[E.withWork(()=>F.power(A.fromParts(2,['-1e-16']),.5)),E.withWork(()=>F.power(A.fromParts(2,['1e-16']),.5))]);let slices=0;while(!work.advance({maximumOperations:1}).done)assert(++slices<100000);assert.deepEqual(Array.from(work.result(),value=>value.toNumber()),[1.414213562373095,1.4142135623730951]);});

test('large log-one-plus ratios prove complete input without materializing a shifted historical stock',()=>{const {setup75}=require('./amount-fixture.cjs'),{W,context}=setup75({transformSource(file,source){return file==='js/core/amount-formulas.js'?`(()=>{const A=WIS.Core.Amount;WIS.Core.Amount={...A,add(a,b){if(self.blockLargeLogAddition&&a===self.largeLogStock)throw Error('large log stock addition probe');return A.add(a,b);}};})();`+source:source;}}),A=W.Core.Amount,F=W.Core.AmountFormulas,value=A.fromParts('ee30.12345',[37]),expected=F.logOnePlusRatio(value,10000);context.largeLogStock=value;context.blockLargeLogAddition=true;assert(W.Core.BigNum.eq(F.logOnePlusRatio(value,10000),expected));});

test('power-one-plus ratio matches the former full-value expression including ordinary and signed-tail inputs',()=>{const {A,F,B}=setup();assert.equal(typeof F.powerOnePlusRatio,'function');for(const value of [A.from(0),A.from(2),A.fromParts(100,['-1e-120']),A.fromParts('ee30.12345',[37]),A.divide(A.fromParts('1e100',[37]),3)])for(const divisor of [1,1000,'1e8'])for(const p of [.18,.5,.75])assert(B.eq(F.powerOnePlusRatio(value,divisor,p),value.tail.length?F.powerRatio(A.add(value,divisor),divisor,p):B.pow(B.add(1,B.div(A.project(value),divisor)),p)));});

test('log-one-plus preserves an exact cancellation midpoint and proves its strictly positive neighbour',()=>{const {A,F,B}=setup(),center=A.fromParts(0,['@product:1:'+JSON.stringify({n:'1',d:'1',e:'7999999999999877',f:[['e123.5','1']]})]),below=A.subtract(center,1);assert(B.eq(F.logOnePlusRatio(below,1),'8000000000000000'));assert(B.eq(F.logOnePlusRatio(center,1),'8000000000000001'));});

test('power-one-plus complete ratio cancellation releases unfinished cooperative work',()=>{const {A,F}=setup(),input=A.fromParts('ee30.12345',[37]),work=F.prepareWork('powerOnePlusRatio',[input,.5,'1e8']);assert.equal(work.advance({maximumOperations:1}).done,false);work.cancel();assert.throws(()=>work.result(),e=>e.code==='rank-work-cancelled');});


test('ordinary power-one-plus ratio preserves the original divide then add order',()=>{const {A,F,B}=setup();for(const x of [.01,.1,2,17])for(const d of [3,1000,1e8])for(const p of [.18,.5,.75])assert(B.eq(F.powerOnePlusRatio(A.from(x),d,p),B.pow(B.add(1,B.div(x,d)),p)),`${x}/${d} ^${p}`);});


test('a signed-tail cancellation still evaluates the full one-plus input',()=>{const {setup75}=require('./amount-fixture.cjs'),{W,context}=setup75({transformSource(file,source){return file==='js/core/amount-formulas.js'?`(()=>{const A=WIS.Core.Amount;WIS.Core.Amount={...A,project(v){if(self.forbidOriginalOnePlus&&v===self.originalOnePlus)throw Error('projected original cancelled stock');return A.project(v);}};})();`+source:source;}}),A=W.Core.Amount,F=W.Core.AmountFormulas,x=A.fromParts(2,['-1e-120']),d=A.from('1e-120'),expected=F.powerRatio(A.add(x,d),d,.5);context.originalOnePlus=x;context.forbidOriginalOnePlus=true;assert(W.Core.BigNum.eq(F.powerOnePlusRatio(x,d,.5),expected));});


test('one rank owner reuses completed pure formulas across its separate numeric proof works',()=>{const {setup75}=require('./amount-fixture.cjs'),{W,context}=setup75({transformSource(file,source){return file==='js/core/amount-formulas.js'?source.replace('function* steps(input){','function* steps(input){if(self.countFormulaBodies)self.formulaBodies=(self.formulaBodies||0)+1;'):source;}}),A=W.Core.Amount,F=W.Core.AmountFormulas,C=W.Core.CertifiedRankMath,E=W.Core.RankExact,value=A.fromParts(2,['-1e-16']);context.countFormulaBodies=true;context.formulaBodies=0;E.withWork(()=>{const first=C.createWork(()=>F.power(value,.5)).runSync(),second=C.createWork(()=>F.power(A.fromParts(2,['-1e-16']),.5)).runSync();assert(W.Core.BigNum.eq(first,second));assert.equal(context.formulaBodies,1,'same owner repeated a completed pure formula');const changed=C.createWork(()=>F.power(A.fromParts(2,['1e-16']),.5)).runSync();assert.notEqual(changed.toNumber(),first.toNumber());});const completed=context.formulaBodies;E.withWork(()=>C.createWork(()=>F.power(value,.5)).runSync());assert.equal(context.formulaBodies,completed+1,'formula results crossed rank owner lifetimes');});


test('candidate formula reuse keeps native and coordinate arithmetic contexts separate',()=>{const {setup75}=require('./amount-fixture.cjs'),{W,context}=setup75({transformSource(file,source){return file==='js/core/amount-formulas.js'?source.replace('function* steps(input){','function* steps(input){self.backendFormulaBodies=(self.backendFormulaBodies||0)+1;'):source;}}),A=W.Core.Amount,F=W.Core.AmountFormulas,C=W.Core.CertifiedRankMath,E=W.Core.RankExact,B=W.Core.BigNum;E.withWork(()=>{const native=C.createWork(()=>F.power(1.23456789,.75)).runSync();assert(B.eq(native,B.pow(1.23456789,.75)));const coordinate=B.coordinateArithmetic.run(()=>C.createWork(()=>F.power(1.23456789,.75)).runSync());assert(B.coordinateArithmetic.run(()=>B.eq(coordinate,B.pow(1.23456789,.75))));assert.equal(context.backendFormulaBodies,2);});});

test('common super-large monomial factors cancel exactly before logarithm capacity is consulted',()=>{const {W,A,F,B}=setup(),base=A.from('ee3466.9568595935007');for(const coefficient of [2,3,17]){const numerator=A.scale(base,coefficient);assert(B.eq(F.productQuotient([numerator],[base]),coefficient));const work=F.prepareWork('productQuotient',[[numerator],[base]]);while(!work.advance({maximumOperations:1}).done){}assert(B.eq(work.result(),coefficient));}assert(B.eq(F.productQuotient([A.scale(base,3)],[A.scale(base,2)]),'1.5'));});
test('super-large quotient proof retains positive residuals while cancelling its common scale',()=>{const {A,F,B}=setup(),base='ee3466.9568595935007',numerator=A.fromParts(0,[base+'*2','117664991765912524379189257247013e110791542984','4140466224688269e-14']),denominator=A.from(base);assert(B.eq(F.productQuotient([numerator],[denominator]),2));const work=F.prepareWork('productQuotient',[[numerator],[denominator]]);let turns=0;while(!work.advance({maximumOperations:1}).done)assert(++turns<100000);assert(B.eq(work.result(),2));assert(B.eq(F.productQuotient([numerator],[A.scale(denominator,2)]),1));});
test('capacity policy is confined to formula boundary; underlying proof still refuses oversized coordinates',()=>{const {W,A,F,B}=setup(),x=A.fromParts('ee3466.9568595935007',[1]);assert(B.eq(F.log10(x),B.log10(A.project(x))));assert.equal(F.capacityDiagnostics().calls,1);assert.throws(()=>W.Core.AmountProducts.logarithm(A.wordView(x),W.Core.CertifiedRankMath.context(32)),e=>e.code==='amount-unresolved');});

test('tiny power-minus-one keeps the full increment for both small and amplified results', () => {
  const {A,F,B}=setup();
  const tiny=A.from('ee-50.71098273716965');
  const work=F.prepareWork('powerOnePlusMinusOne',[tiny,'1.005464480874317']);
  while(!work.advance({maximumOperations:8}).done) {}
  assert(B.eq(work.result(),A.project(tiny)));
  assert(B.eq(F.powerOnePlusMinusOne('1e-600',.5),B.BN('5e-601')));
  // x=10^-600 and p=10^600: the correctly rounded result is exp(1)-1.
  assert.equal(F.powerOnePlusMinusOne('1e-600','1e600').toNumber(),1.7182818284590453);
});

test('log ratios retain increments beyond absolute proof precision', () => {
  const {A,B,F}=setup();
  const base=A.from('1e100'), above=A.fromParts('1e100',['1e-490']);
  const expected=B.Decimal.fromComponents(1,1,-590.3622156886995);
  assert(B.eq(F.logOnePlusRatio('1e-600',1),B.Decimal.fromComponents(1,1,-600.3622156886995)));
  assert(B.eq(F.logRatio(above,base),expected));
  assert(B.eq(F.logRatio(base,above),expected.neg()));
  const work=F.prepareWork('logRatio',[above,base]);
  while(!work.advance({maximumOperations:1}).done) {}
  assert(B.eq(work.result(),expected));
  const capacity=F.capacityDiagnostics().calls;
  for(const tiny of ['ee-50.71098273716965','eee-20']){
    const stock=A.fromParts(1,[tiny]);
    assert(B.eq(F.logOnePlusRatio(tiny,1),B.BN(tiny)));
    assert(B.eq(F.logRatio(stock,1),B.BN(tiny)));
    assert(B.eq(F.logRatio(1,stock),B.BN(tiny).neg()));
  }
  assert.equal(F.capacityDiagnostics().calls,capacity);
});

test('power-one-plus ratio retains a subprecision increment amplified by the exponent',()=>{
  const {A,F}=setup();
  assert.equal(F.powerOnePlusRatio(A.from('1e-600'),1,'1e600').toNumber(),Math.E);
});


test('exact fractional exponent work resumes with every denominator digit',()=>{
  const {F}=setup(),order='1'+'0'.repeat(499);
  const work=F.prepareWork('powerOnePlusMinusOneFraction',['ee499',2,order]);
  let slices=0;
  while(!work.advance({maximumOperations:1}).done)assert(++slices<100000);
  assert.equal(work.result().toNumber(),99);
});

test('a remote martial gain or loss selects the correct side of a power midpoint', () => {
  const {A,F}=setup(), exponent=0.1206896551724137;
  const above=A.fromParts('1e1000',[1]), below=A.fromParts('1e1000',[-1]);
  assert.equal(F.power(above,exponent).mag,120.68965517241371);
  assert.equal(F.power(below,exponent).mag,120.6896551724137);
});
