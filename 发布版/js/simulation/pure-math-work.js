(function definePureMathWork(WIS){
  'use strict';
  // Shared exact evaluators. These functions never install state, save, or award.
  function create(kind,snapshot,request={},options={}){
    const C=WIS.Core.CertifiedRankMath,R=WIS.Core.Runtime,S=WIS.Power.ScaleLogic,I=WIS.Cultivation.ImmortalLogic;
    const effects=WIS.Core.Effects.createFrozenScope(snapshot);
    const manaScope=kind==='breathing-preview'?I.createManaPreviewScope?.(snapshot):null;
    const evaluate=()=>{
      if(kind==='balance-window'){
        const A=WIS.Core.Amount,F=WIS.Simulation.FixedSources,G=WIS.Simulation.ResourceGroups;
        const times=request.times,rule=WIS.Core.Config.fixedSettlement;
        if(rule.version!==6||!Array.isArray(times)||!times.length||times.length>4||
           times.some((t,i)=>!Number.isFinite(t)||t<=(times[i-1]||0)||t>=rule.discreteCadenceSeconds))throw Error('余额时间范围无效');
        return WIS.Simulation.Compensation.withFactor(request.boosted?2:1,()=>C.task('balance-window',function*(){
          const profile=yield ()=>F.query(snapshot,{resourcesOnly:true});
          const rows=[];
          for(const dt of times){
            const row={};
            for(const key of ['joules','power','mana','immortalPower']){
              row[key]=yield ()=>{
                const rate=profile.quantities?.[key]??profile.rates[key];
                const row=F.matchingRow(snapshot,key,rate,request.boosted?2:1);
                const gain=F.cumulativeCredit(rate,dt,row);
                return A.add(G.readExact(snapshot,key),gain);
              };
            }
            rows.push(row);
          }
          return {rows};
        }));
      }
      if(kind==='martial-preview'){
        const keys=request.keys;
        if(!Array.isArray(keys)||!keys.length||keys.length>4||new Set(keys).size!==keys.length||
          keys.some(key=>!['qi','body','heart','soul'].includes(key)))throw Error('武道预览请求无效');
        return {rows:C.task('martial-preview-rows',function*(){
          const rows=[];
          for(const key of keys){
            const p=yield ()=>WIS.Cultivation.Martial.preview(snapshot,key);
            // No receipts or payment objects are accepted from a preview.
            rows.push({key,quote:{gain:p.gain,allowed:!!p.allowed,reason:p.reason||'',
              precisionLimited:!!p.precisionLimited,costs:p.costs||p.consumed||{},heartRewards:p.heartRewards||{}}});
          }
          return rows;
        })};
      }
      if(kind==='training-gain')return {gain:S.conversionGainQuantity()};
      if(kind==='source-preview'){
        const records=C.task('source-preview-records',function*(){
          // Preserve completed rows across worker slices. An unlock preview is
          // one joint candidate: keep its original all-unlocks-at-once semantics.
          if(request.options?.assumeUnlocked)return yield ()=>WIS.UI.SourcePreview.query(request.ids,snapshot,request.options);
          const rows=[];
          for(const id of request.ids)rows.push(...(yield ()=>WIS.UI.SourcePreview.query([id],snapshot,request.options)));
          return rows;
        });
        const nextPowerJ=request.ids.includes('training')?C.task('training-next-power-cost',function*(){return yield ()=>S.joulesForNextBasePower();}):undefined;
        return {records,nextPowerJ};
      }
      if(kind==='breathing-preview'){
        const nextManaJ=C.task('breathing-next-cost',function*(){return yield ()=>I.joulesForNextBaseMana();});
        const query=()=>({mana:I.breathingManaGainProgressive(),nextManaJ});
        const value=C.task('action-preview-value',function*(){return yield ()=>manaScope?manaScope.run(query):query();});
        const records=C.task('action-preview-records',function*(){return yield ()=>WIS.UI.SourcePreview.query(['breathing'],snapshot,{includeProcess:request.includeProcess===true,actionFinals:{breathing:value.mana}});});
        return {value,records};
      }
      throw Error('Unknown pure math request');
    };
    const work=C.createWork(()=>kind==='breathing-preview'||kind==='martial-preview'?effects.run(()=>R.withEvaluationState(snapshot,evaluate)):R.withState(snapshot,()=>effects.run(evaluate)),options);
    return Object.freeze({advance:o=>work.advance(o),result:()=>work.result(),cancel(){work.cancel();effects.cancel();manaScope?.cancel();}});
  }
  WIS.Simulation.PureMathWork=Object.freeze({create});
}(window.WIS));
