(function defineWorkerProtocol(WIS) {
  'use strict';
  // Transfer normalized Decimal components, never its structured-cloned plain
  // object or a rounded display string. Ordinary JSON saves remain compatible.
  const reusableCheckpoints=new WeakSet();
  // The session supplies only its own detached, acknowledged wire tree.
  // Always read live leaves again. Only unchanged *encoded* branches can
  // be shared, so an in-place edit can never change a previous checkpoint.
  function pack(value, checkpoint, previous) {
    if(typeof value==='string'){
      if(checkpoint?.deferText)checkpoint.minimumLength+=value.length+2;
      return value;
    }
    if(value?.kind==='wis-amount'){
      const out=WIS.Core.Amount.serialize(WIS.Core.Amount.read(value));
      if(checkpoint?.session){Object.freeze(out.tail);Object.freeze(out);}
      return out;
    }
    if(WIS.Core.BigNum.isDecimal(value)) {
      if(!value.isFinite()||value.isNan())throw Error('Worker Decimal 非有限');
      if(checkpoint?.deferText)checkpoint.minimumLength+=20; // {"$wisDecimal":[0,0,0]}
      const sign=value.sign||0,layer=value.layer||0,mag=value.mag||0;
      const bits=previous&&Object.prototype.hasOwnProperty.call(previous,'$wisDecimal')&&previous.$wisDecimal;
      if(Array.isArray(bits)&&bits.length===3&&bits[0]===sign&&bits[1]===layer&&bits[2]===mag&&
          Object.keys(previous).length===1)return previous;
      const out={$wisDecimal:[sign,layer,mag]};
      if(checkpoint?.session){Object.freeze(out.$wisDecimal);Object.freeze(out);}
      return out;
    }
    if(Array.isArray(value)){
      if(!checkpoint)return value.map(item=>pack(item));
      if(checkpoint.deferText)checkpoint.minimumLength+=2+Math.max(0,value.length-1);
      const old=Array.isArray(previous)?previous:null;
      let result=old?null:[],i=0;
      for(;i<value.length;i++){
        const before=old&&i<old.length?old[i]:undefined,item=pack(value[i],checkpoint,before)??null;
        if(!result){
          if(Object.is(item,before))continue;
          result=old.slice(0,i);
        }
        result.push(item);
      }
      if(!result){
        if(old.length===i)return old;
        result=old.slice(0,i);
      }
      return checkpoint.session?Object.freeze(result):result;
    }
    if(value&&typeof value==='object'){
      if(!checkpoint){
        const result={...value};
        for(const k of Object.keys(result)){
          const item=result[k];
          if(item&&typeof item==='object'||typeof item==='number')result[k]=pack(item);
        }
        return result;
      }
      // An enumerable custom JSON hook observes its receiver and property key.
      // Preserve the ordinary encoder for that subtree and defer to the wire text.
      if(Object.prototype.propertyIsEnumerable.call(value,'toJSON') && typeof value.toJSON==='function'){
        checkpoint.customJSON=true;
        return pack(value);
      }
      const old=previous&&typeof previous==='object'&&Object.getPrototypeOf(previous)===null?previous:null;
      const prior=old&&Object.keys(old);
      let result=old?null:Object.create(null),fields=0;
      for(const key of Object.keys(value)){
        const before=old?.[key],item=pack(value[key],checkpoint,before);
        if(item===undefined)continue;
        if(checkpoint.deferText)checkpoint.minimumLength+=key.length+3+(fields?1:0);
        if(!result&&prior[fields]===key&&Object.is(before,item)){fields++;continue;}
        if(!result)result=prefix(old,prior,fields);
        result[key]=item;
        fields++;
      }
      if(checkpoint.deferText)checkpoint.minimumLength+=2;
      if(!result){
        if(fields===prior.length)return old;
        result=prefix(old,prior,fields);
      }
      return checkpoint.session?Object.freeze(result):result;
    }
    if(checkpoint){
      if(typeof value==='bigint')throw TypeError('Worker checkpoint contains BigInt');
      if(typeof value==='function'||typeof value==='symbol')return undefined;
      if(checkpoint.deferText){
        if(typeof value==='number')checkpoint.minimumLength+=1;
        else if(typeof value==='boolean'||value===null)checkpoint.minimumLength+=value===false?5:4;
      }
      if(value===0)return 0;
    }
    if(typeof value==='number'&&!Number.isFinite(value))throw Error('Worker 数值非有限');
    return value;
  }
  function prefix(old,keys,count){
    const out=Object.create(null);
    for(let i=0;i<count;i++){const key=keys[i];out[key]=old[key];}
    return out;
  }
  function encodeCheckpoint(value,deferText=false,previous) {
    // An explicit third argument (null on the first revision) opts in.
    // A caller's shallow freeze or a custom JSON hook gives no ownership.
    const session=arguments.length>=3,mode={customJSON:false,deferText,minimumLength:0,session};
    const packed=pack(value,mode,deferText&&reusableCheckpoints.has(previous)?previous:undefined);
    if(session&&!mode.customJSON&&packed&&typeof packed==='object')reusableCheckpoints.add(packed);
    if(!deferText||mode.customJSON){
      const text=JSON.stringify(packed);
      return {text,packed:mode.customJSON?JSON.parse(text):packed,minimumLength:text?.length||0};
    }
    // Structural lower bound permits small deltas without stringifying the full state.
    let text;
    return {packed,minimumLength:mode.minimumLength,get text(){return text??(text=JSON.stringify(packed));}};
  }
  function validateWords(words,purpose) {
    const ledger=WIS.Core.AmountLedger;
    for(const word of ledger.expand(words))ledger.validate(word,purpose);
  }

  // Proofs are private to one confirmed owner and one successful frame.
  // Compare the original word text, including packed-page framing and signs.
  function createConfirmedDecoder() {
    let previous=[];
    return function decodeConfirmed(value) {
      const next=[];
      let remainingWords=16384,remainingChars=2*1024*1024;
      function verify(words,source,field) {
        if(typeof source!=='string'||source.length>64||words.length<64||words.length>remainingWords||next.length>=32){
          validateWords(words,'wire');return;
        }
        let chars=0;
        for(const word of words){
          chars+=word.length;
          if(chars>remainingChars||word.length>16384){validateWords(words,'wire');return;}
        }
        remainingWords-=words.length;remainingChars-=chars;
        const prior=previous[next.length],old=prior?.source===source&&prior.field===field?prior.words:null;
        let start=0,end=words.length;
        if(old){
          while(start<end&&start<old.length&&words[start]===old[start])start++;
          let oldEnd=old.length;
          while(end>start&&oldEnd>start&&words[end-1]===old[oldEnd-1]){end--;oldEnd--;}
        }
        if(start<end){
          const changed=old?words.slice(start,end).filter((word,i)=>word!==old[start+i]):words;
          validateWords(changed,'wire');
        }
        if(start===words.length&&old?.length===words.length){next.push(prior);return;}
        // A parsed word may be a slice of a much larger JSON message. Own the
        // string data on admission and keep it private from the mutable view.
        const owned=words.map((word,i)=>{
          const j=old&&i>=end?old.length-(words.length-i):i;
          return old&&old[j]===word?old[j]:word.split('').join('');
        });
        next.push({source:source.split('').join(''),field,words:owned});
      }
      const result=unpack(value,verify);
      previous=next;
      return result;
    };
  }
  function closedWords(words,verify,source,field) {
    if(!Array.isArray(words))throw Error('Worker 闭式账本词项无效');
    for(const word of words)if(typeof word!=='string')throw Error('Worker 闭式账本词项无效');
    if(verify)verify(words,source,field);else validateWords(words);
    return words;
  }
  function readClosed(decoded,verify) {
    const record=WIS.Core.ClosedFormBatch.read(decoded);
    // All objects and arrays in decoded already belong to this transfer.
    // G and TREE funding can also carry an exact signed residual.
    if(decoded.fundingTail!==undefined)record.fundingTail=closedWords(decoded.fundingTail,verify,record.context?.key,'fundingTail');
    if(decoded.sourcePrefix!==undefined){
      const prefix=decoded.sourcePrefix, B=WIS.Core.BigNum;
      if(!WIS.Meta.Treasures.isTreasure(record.context?.key) || !prefix || prefix.record?.kind!=='wis-closed-batch' ||
          prefix.record.context?.key!==record.context.key || prefix.record.sourcePrefix!==undefined)throw Error('Worker 宝物来源前缀无效');
      const units=closedWords(prefix.units,verify,record.context.key,'units'), count=B.parseFinite(prefix.count), balance=B.parseFinite(prefix.balance), gain=B.parseFinite(prefix.gain);
      if(!units.length || !count || count.lt(0) || !count.floor().eq(count) || !balance || balance.lt(0) || !gain || gain.lte(0))throw Error('Worker 宝物来源前缀数值无效');
      // Ownership, pending source units and the paid anchor are checked together by ClosedTreasures.validate.
      record.sourcePrefix={units,count:prefix.count,balance:prefix.balance,gain:prefix.gain,record:prefix.record};
    }
    return record;
  }
  function unpack(value,verify,mirror=false) {
    if(value?.kind==='wis-amount')return WIS.Core.Amount.read(value);
    if(Array.isArray(value)){
      if(!verify)return value.map(item=>unpack(item,verify,mirror));
      // The confirmed tree is JSON. Keep fresh mutable children for the
      // consumer, with no callback or recursive call per scalar entry.
      const result=new Array(value.length);
      for(let i=0;i<result.length;i++){
        const item=value[i];
        if(item!==undefined||i in value)result[i]=item&&typeof item==='object'?unpack(item,verify):item;
      }
      return result;
    }
    if(value&&typeof value==='object') {
      if(Object.prototype.hasOwnProperty.call(value,'$wisDecimal')) {
        const c=value.$wisDecimal;
        if(Object.keys(value).length!==1||!Array.isArray(c)||c.length!==3||
          c[0]!==-1&&c[0]!==0&&c[0]!==1||!Number.isInteger(c[1])||c[1]<0||!Number.isFinite(c[2]))throw Error('Worker Decimal 编码无效');
        const n=Decimal.fromComponents_noNormalize(c[0],c[1],c[2]);
        if(!n.isFinite()||n.isNan())throw Error('Worker Decimal 无效');
        return n;
      }
      // Confirmed frames are frozen JSON. A shallow data-property copy also
      // keeps "__proto__" inert. Rebuild every child, never alias a mutable view.
      const decoded={...value};
      for(const key of Object.keys(decoded)){
        const child=decoded[key];
        if(child&&typeof child==='object')decoded[key]=unpack(child,verify,mirror);
      }
      // Component transfer preserves binary values; restore the closed record's
      // local JSON boundary before its Worker result is cloned or saved.
      if(decoded.kind!=='wis-closed-batch')return decoded;
      const record=readClosed(decoded,verify);
      if(!mirror)return record;
      // Migrated receipts can follow fundingTail. Keep their original
      // serialization order, copying only fields rebuilt by readClosed.
      const keys=Object.keys(decoded);
      if(keys.length!==Object.keys(record).length||keys.some(k=>!Object.prototype.hasOwnProperty.call(record,k)))
        throw Error('Worker 闭式账本字段不一致');
      // A normalized save can still own the exact archived decimal spellings.
      // Keep those strings after readClosed validates them. Rebuilt Decimal
      // objects retain their own JSON boundary for component transfers.
      for(const field of ['n0','funding','acc']){
        if(typeof decoded[field]==='string')record[field]=decoded[field];
      }
      return Object.fromEntries(keys.map(k=>[k,record[k]]));
    }
    return value;
  }
  // Recover only the Decimal wire representation. The regular protocol
  // reader also reconstructs balances and validates every closed ledger.
  // This decoder is private to file export and never installs its output.
  function rescueDecimal(key,value){
   if(!value||typeof value!=='object')return value;
   if(Object.prototype.hasOwnProperty.call(value,'$wisDecimal'))return unpack(value);
   if(value.kind==='wis-closed-batch'){
    // Preserve the batch writer's binary64 JSON spelling, including debt.
    for(const field of ['n0','funding','acc']){
     const n=value[field];
     if(WIS.Core.BigNum.isDecimal(n)&&n.layer===0)
      Object.defineProperty(n,'toJSON',{value:()=>String(n.sign*n.mag)});
    }
   }
   return value;
  }
  // No session, persistence or clock ownership. The mirror may be prepared
  // before the host acquires the slot lock. Only a later load can start it.
  function prepareMirror(message) {
    const P=WIS.Simulation.WorkerProtocol;
    const {build,id,protocol}=message;
    try{
      if(build!==WIS.Core.Build.buildId||protocol!==P.version||typeof message.text!=='string')throw Error('Invalid mirror request');
      const input=WIS.Core.Save.unpackSave(JSON.parse(message.text));
      // Legacy backlog disposal owns a host load timestamp. Keep that path local.
      if(!Number.isInteger(input.schemaVersion)||input.schemaVersion<76)throw Error('Legacy mirror');
      const task=WIS.Core.Save.prepareWork(input);
      task.runSync();
      const {state,data,...flags}=task.result();
      const plain=WIS.Core.State.toSerializable(state),domain=P.encode(plain);
      // Decline any wire shape that cannot be restored losslessly. The
      // expanded input data is not needed by bootstrap and stays here.
      if(JSON.stringify(P.decodeMirror(domain))!==JSON.stringify(plain))throw Error('Unsupported mirror shape');
      return {type:'mirror-ready',protocol,build,id,domain,flags};
    }catch{return {type:'mirror-fallback',protocol,build,id};}
  }
  WIS.Simulation.WorkerProtocol=Object.freeze({version:1,prepareMirror,decodeFileCheckpoint:text=>JSON.parse(text,rescueDecimal),createConfirmedDecoder,encodeCheckpoint,encode:value=>JSON.stringify(pack(value)),decode:text=>unpack(JSON.parse(text)),decodeMirror:text=>unpack(JSON.parse(text),undefined,true),decodeValue:value=>unpack(value)});
}(window.WIS));
