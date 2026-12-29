(function defineSourceCollector(WIS) {
  "use strict";

  const { parseFinite } = WIS.Core.BigNum;

  const providers = new Map();
  let providerList = [];
  const stableTargetProviders = new Set();
  const highestPowerIndependentProviders = new Set();
  const descriptorContextIndependentProviders = new Set();
  const descriptorMemoKey = Symbol('Source descriptors');
  const statistics = { collections:0, providerCalls:0, descriptorReuses:0, valueEvaluations:0 };

  function register(id, provider, { highestPowerIndependent = false, descriptorContextIndependent = false, stableTargets = false } = {}) {
    if (!id || typeof provider !== "function" || providers.has(id)) {
      throw new Error(`来源提供器无效或重复：${id}`);
    }
    providers.set(id, provider);
    // A registration during evaluation only changes the next collection.
    providerList = Array.from(providers);
    if (descriptorContextIndependent && stableTargets) stableTargetProviders.add(id);
    if (highestPowerIndependent) highestPowerIndependentProviders.add(id);
    // This is an explicit provider contract, not an inference from function
    // arity or repeated outputs. valueAt may STILL depend on its real context.
    if (descriptorContextIndependent) descriptorContextIndependentProviders.add(id);
  }

  // Reuse one lazy accessor for every capture. Keep mutable Decimal objects
  // outside the snapshot and return a fresh projection to scalar consumers.
  class QuantityResult {
    #sign;#layer;#mag;
    constructor(quantity,initial){
      this.quantity=quantity;
      if(initial)this.remember(initial);
      Object.freeze(this);
    }
    remember(value){this.#sign=value.sign;this.#layer=value.layer;this.#mag=value.mag;}
    get value(){
      if(this.#sign===undefined)this.remember(WIS.Core.Amount.project(this.quantity));
      return WIS.Core.BigNum.Decimal.fromComponents_noNormalize(this.#sign,this.#layer,this.#mag);
    }
  }
  function sourceResult(source, state, context) {
    statistics.valueEvaluations++;
    const entry = typeof source.valueAt === "function" ? source.valueAt : source.value;
    if (typeof entry === "function" && entry.constructor?.name === "AsyncFunction") throw Error("Source 求值不能跨 await");
    const raw = typeof entry === "function" ? entry(state, context) : entry;
    const A=WIS.Core.Amount,exact=A?.enabled()===true;
    // Complete immutable quantities are already validated. Their legacy scalar
    // shadow is optional until an actual scalar consumer requests that view.
    if(exact&&A.isAmount(raw))return new QuantityResult(A.from(raw));
    const value=parseFinite(raw);
    if (value === null || value.lt(0)) {
      const error = Error(`Source 非法产出：${source.id}`);error.code = "formula-representation";throw error;
    }
    return exact?new QuantityResult(A.from(value),value):{value,quantity:null};
  }
  function collect(target,state=WIS.Core.Runtime.getState(),context={}){
    return readSources(target,state,context,false);
  }
  // A fixed quantity profile never refreshes an individual source. Keep all
  // validation and provider calls, but omit display getters and refresh closures.
  function fixedQuantities(target,state=WIS.Core.Runtime.getState(),context={}){
    if(!WIS.Core.Amount?.enabled())throw Object.assign(Error("Exact source model disabled"),{code:"amount-model-disabled"});
    return readSources(target,state,context,true);
  }
  // Only explicitly stable providers may partition fixed J/power queries.
  // Keep their original order and reevaluate each value with its own context.
  function fixedRows(entry,target){
    if(!entry.joules){
      const joules=[],power=[];
      const list=entry.list;
      for(let i=0,length=list.length;i<length;i++){
        if(!(i in list))continue;
        const row=list[i],key=row.target;
        if(key==='joules')joules.push(row);
        else if(key==='power')power.push(row);
      }
      entry.joules=joules;entry.power=power;
    }
    return entry[target];
  }
  function readSources(target,state,context,fixed){
    statistics.collections++;
    const R=WIS.Core.Runtime;
    if(state===R.state)state=R.getState();
    return R.withEvaluationState(state,()=>{
     const rows=[];
     for(const [providerId,provider] of providerList){
      if (provider.constructor?.name === "AsyncFunction") throw Error("Source provider 不能跨 await");
      const memo=descriptorContextIndependentProviders.has(providerId)?WIS.Core.Effects.scopeMemo(state):null;
      let descriptors=memo?.get(descriptorMemoKey);
      let entry=descriptors?.get(provider),sources;
      if(entry) {
        statistics.descriptorReuses++;sources=entry.list;
      } else {
        statistics.providerCalls++;sources=provider(state, context) || [];
        if (!Array.isArray(sources)) throw Error(`来源提供器必须返回数组：${providerId}`);
        if(memo){if(!descriptors){descriptors=new Map();memo.set(descriptorMemoKey,descriptors);}entry={list:sources,joules:null,power:null};descriptors.set(provider,entry);}
      }
      if (!Array.isArray(sources)) throw Error(`来源提供器必须返回数组：${providerId}`);
      if(!sources.length)continue;
      const rowsForTarget=fixed&&entry&&(target==='joules'||target==='power')&&stableTargetProviders.has(providerId)
        ?fixedRows(entry,target):sources.filter(source=>source.target===target);
      for(const source of rowsForTarget){
        const descriptor = WIS.Core.Formulas.descriptor({ provider: providerId, ...source }, {
          kind: "source", fixed, refresh: fixed?null:(current, ctx) => {
            const row = provider(current, ctx)?.find(v => v.id === source.id);
            if (!row) throw Error(`来源已不存在：${source.id}`);
            const result=sourceResult(row,current,ctx);return result.quantity||result.value;
          }
        });
        const continuation=Object.getPrototypeOf(context)===Object.prototype&&Reflect.ownKeys(context).length===0?WIS.Core.Effects.continuationMemo?.(state):null;
        let completed=continuation?.get('source-completed-values');if(continuation&&!completed){completed=new WeakMap();continuation.set('source-completed-values',completed);}
        let captured;
        if(completed?.has(source))captured=completed.get(source);
        else{captured=sourceResult(source,state,context);completed?.set(source,captured);}
        if(fixed){rows.push({id:descriptor.id,quantity:captured.quantity});continue;}
        const evaluate=descriptor.valueAt;
        const resolve=(current,ctx)=>sourceResult({id:source.id,valueAt:evaluate},current,ctx);
        const row={ ...descriptor,
          ...(captured.quantity?{quantity:captured.quantity,quantityAt:(current,ctx={})=>R.withEvaluationState(current,()=>resolve(current,ctx).quantity)}:{}),
          valueAt:(current,ctx={})=>R.withEvaluationState(current,()=>resolve(current,ctx).value) };
        if(captured.quantity)Object.defineProperty(row,'value',{enumerable:true,configurable:true,get:()=>captured.value});
        else row.value=captured.value;
        rows.push(row);
      }
     }
     return rows;
    });
  }
  function values(target, state, context = {}) {
    return collect(target, state, context).map(source => source.value);
  }

  function valuesExact(target,state,context={}){if(!WIS.Core.Amount?.enabled())throw Object.assign(Error("Exact source model disabled"),{code:"amount-model-disabled"});return collect(target,state,context).map(source=>source.quantity);}
  WIS.Core.Sources = Object.freeze({ valuesExact, fixedQuantities, supportsHighestPowerEvaluation: () => highestPowerIndependentProviders.size === providers.size, register, collect, values, providerIds:()=>Object.freeze([...providers.keys()]),
    getStatistics:()=>({...statistics}),resetStatistics(){for(const key of Object.keys(statistics))statistics[key]=0;} });
}(window.WIS));
