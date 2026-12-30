(function(g){'use strict';
// For JSON scalars the wire copy is the primitive itself, except that
// JSON encodes -0 as 0 and nonfinite numbers as null. All other values
// still pass through the original JSON boundary, including toJSON hooks.
const scalar=x=>x===null||typeof x==='string'||typeof x==='boolean'||typeof x==='number'&&Number.isFinite(x);
const clone=x=>scalar(x)?(x===0?0:x):JSON.parse(JSON.stringify(x)),bytes=x=>new TextEncoder().encode(typeof x==='string'?x:JSON.stringify(x)).length,bad=k=>['__proto__','constructor','prototype'].includes(k);
function diff(a,b,path=[],out=[]){if(Object.is(a,b))return out;const obj=x=>x&&typeof x==='object'&&!Array.isArray(x);if(obj(a)&&obj(b)){const ak=Object.keys(a),bk=Object.keys(b);if(JSON.stringify(ak)===JSON.stringify(bk)&&!bk.some(bad)){for(const k of bk)diff(a[k],b[k],[...path,k],out);return out;}}if(JSON.stringify(a)!==JSON.stringify(b))out.push({path,value:clone(b)});return out;}
function apply(base,ops){let value=clone(base);if(!Array.isArray(ops))throw Error('invalid redo');for(const op of ops){if(!op||!Array.isArray(op.path)||!Object.prototype.hasOwnProperty.call(op,'value')||op.path.some(k=>typeof k!=='string'||bad(k)))throw Error('invalid redo path');if(!op.path.length){value=clone(op.value);continue;}let p=value;for(const k of op.path.slice(0,-1)){if(!p||typeof p!=='object'||!Object.prototype.hasOwnProperty.call(p,k))throw Error('missing redo parent');p=p[k];}if(!p||typeof p!=='object')throw Error('invalid redo parent');Object.defineProperty(p,op.path[op.path.length-1],{value:clone(op.value),enumerable:true,writable:true,configurable:true});}return value;}
// Packed JSON values only. Copy changed ancestors; never mutate an acknowledged base.
function freeze(value){if(value&&typeof value==='object'&&!Object.isFrozen(value)){for(const child of Object.values(value))freeze(child);Object.freeze(value);}return value;}
function smallerTextPatch(a,b,path){
 let prefix=0,suffix=0;while(prefix<Math.min(a.length,b.length)&&a[prefix]===b[prefix])prefix++;
 while(suffix<Math.min(a.length,b.length)-prefix&&a[a.length-1-suffix]===b[b.length-1-suffix])suffix++;
 // In decimal fields no JSON escaping changes the wire length. The
 // common path cancels, so compare just the fixed operation overhead
 // before allocating and stringifying either full multi-megabyte op.
 if(b.length>=4096&&/^[0-9.]+$/.test(b)){
  const overhead=JSON.stringify({text:{prefix,suffix,value:''}}).length-JSON.stringify({value:''}).length;
  if(prefix+suffix<=overhead)return null;
  return {path,text:{prefix,suffix,value:b.slice(prefix,b.length-suffix)}};
 }
 const patch={path,text:{prefix,suffix,value:b.slice(prefix,b.length-suffix)}};
 const size=JSON.stringify(patch).length;
 return size<b.length+2||size<JSON.stringify({path,value:b}).length?patch:null;
}
// Keep the existing ordered splice protocol even when edits shift a long
// interior by more than the local search window. A unique word only picks
// a candidate. Every retained word must match, including duplicates.
function blockFundingDiff(a,b,path,out,start,suffix){
 const end=a.length-suffix,stop=b.length-suffix;
 if(Math.min(a.length,b.length)<256||Math.min(end,stop)-start<64)return false;
 const positions=new Map();
 for(let i=start;i<end;i++){
  if(typeof a[i]!=='string')return false;
  positions.set(a[i],positions.has(a[i])?-1:i);
 }
 const ops=[];let old=start,next=start,retained=0;
 const emit=(i,j)=>{
  if(old!==i||next!==j)ops.push({path,splice:{index:next,deleteCount:i-old,items:b.slice(next,j)}});
 };
 for(let j=start;j<stop;j++){
  if(typeof b[j]!=='string')return false;
  let i=positions.get(b[j]);
  if(i===undefined||i<old)continue;
  let n=1;
  while(i+n<end&&j+n<stop&&a[i+n]===b[j+n])n++;
  if(n<16)continue;
  while(i>old&&j>next&&a[i-1]===b[j-1]){i--;j--;n++;}
  emit(i,j);
  if(ops.length>=64)return false;
  for(let k=0;k<n;k++)if(a.length!==b.length||a[j+k]!==b[j+k])retained+=b[j+k].length+3;
  old=i+n;next=j+n;j=next-1;
 }
 emit(end,stop);
 if(ops.length<2||!retained||retained<=JSON.stringify(ops).length)return false;
 out.push(...ops);return true;
}
function diffFundingWords(a,b,path,out){
 let i=0;while(i<b.length&&Object.is(a[i],b[i]))i++;
 if(i===b.length)return out;
 if(b.length>=256&&b.length-i>=64){
  let suffix=0;
  while(b.length-suffix>i&&a[b.length-1-suffix]===b[b.length-1-suffix])suffix++;
  if(blockFundingDiff(a,b,path,out,i,suffix))return out;
 }
 let start=-1;
 function flush(end){
  if(start<0)return;
  if(end-start===1)out.push({path:[...path,String(start)],value:b[start]});
  else {
   // The quoted values cost exactly the same in either encoding. Even with
   // the shortest possible path ["fundingTail"], two index ops cost at
   // least two bytes more than one splice. Longer paths widen the gap.
   out.push({path,splice:{index:start,deleteCount:end-start,items:b.slice(start,end)}});
  }
  start=-1;
 }
 for(;i<b.length;i++){
  const oldWord=a[i],word=b[i];
  if(Object.is(oldWord,word)){if(start>=0)flush(i);continue;}
  if(typeof oldWord==='string'&&typeof word==='string'){
   const text=word.length>=256&&smallerTextPatch(oldWord,word,[...path,String(i)]);
   if(!text){if(start<0)start=i;continue;}
   flush(i);out.push(text);
  }else{
   flush(i);compactDiff(oldWord,word,[...path,String(i)],out);
  }
 }
 flush(b.length);return out;
}
// A posting can replace a carry and insert several distant words. Keep
// matching interior runs on the acknowledged side of the existing protocol.
// Indices refer to the array after the preceding splices, in wire order.
function sparseFundingDiff(a,b,path,out,start,suffix){
 const end=a.length-suffix,stop=b.length-suffix;
 if(Math.min(end-start,stop-start)<64||Math.abs(end-stop)>12||
    !a.every(x=>typeof x==='string')||!b.every(x=>typeof x==='string'))return false;
 const ops=[];let i=start,j=start,retained=0;
 while(i<end||j<stop){
  if(i<end&&j<stop&&a[i]===b[j]){retained+=b[j].length+3;i++;j++;continue;}
  if(ops.length>=8)return false;
  let remove=end-i,insert=stop-j;
  if(Math.max(remove,insert)>12){
   let match=false;
   for(let distance=1;distance<=12&&!match;distance++){
    for(let x=0;x<=distance;x++){
     const y=distance-x;
     if(i+x>=end||j+y>=stop||a[i+x]!==b[j+y])continue;
     remove=x;insert=y;match=true;break;
    }
   }
   if(!match)return false;
  }
  ops.push({path,splice:{index:j,deleteCount:remove,items:b.slice(j,j+insert)}});
  i+=remove;j+=insert;
 }
 // Only choose this representation when even a lower bound on the
 // unchanged text exceeds the whole patch, path overhead included.
 if(ops.length<2||retained<=JSON.stringify(ops).length)return false;
 out.push(...ops);return true;
}
function compactDiff(a,b,path=[],out=[]){
 // Reuse a private traversal stack. Only changed leaves and specialized
 // splice writers own paths that can escape the comparison.
 return visit(a,b,path.slice(),out);
}
function visit(a,b,stack,out){
 if(Object.is(a,b))return out;
 if(scalar(a)&&scalar(b)&&!(typeof a==='string'&&typeof b==='string'&&b.length>=256)){
  if(a!==b)out.push({path:stack.slice(),value:b===0?0:b});
  return out;
 }
 if(Array.isArray(a)&&Array.isArray(b)&&a.length===b.length){
  if(stack[stack.length-1]==='fundingTail')return diffFundingWords(a,b,stack.slice(),out);
  for(let i=0;i<b.length;i++)if(!Object.is(a[i],b[i])){
   stack.push(String(i));visit(a[i],b[i],stack,out);stack.pop();
  }
  return out;
 }
 const object=x=>x&&typeof x==='object'&&!Array.isArray(x);
 if(object(a)&&object(b)){
  const keys=Object.keys(b),previous=Object.keys(a);
  if(previous.length===keys.length&&keys.every((k,i)=>previous[i]===k&&!bad(k))){
   for(const k of keys)if(!Object.is(a[k],b[k])){
    stack.push(k);visit(a[k],b[k],stack,out);stack.pop();
   }
   return out;
  }
 }
 const path=stack.slice(),full={path,value:b};
 if(typeof a==='string'&&typeof b==='string'&&b.length>=256){
  out.push(smallerTextPatch(a,b,path)||full);return out;
 }
 if(Array.isArray(a)&&Array.isArray(b)){
  const equal=(x,y)=>Object.is(x,y)||(object(x)||Array.isArray(x))&&(object(y)||Array.isArray(y))&&JSON.stringify(x)===JSON.stringify(y);
  let index=0,suffix=0;
  while(index<Math.min(a.length,b.length)&&equal(a[index],b[index]))index++;
  while(suffix<Math.min(a.length,b.length)-index&&equal(a[a.length-1-suffix],b[b.length-1-suffix]))suffix++;
  if(path[path.length-1]==='fundingTail'&&(sparseFundingDiff(a,b,path,out,index,suffix)||blockFundingDiff(a,b,path,out,index,suffix)))return out;
  const patch={path,splice:{index,deleteCount:a.length-index-suffix,items:clone(b.slice(index,b.length-suffix))}};
  // Even one-character values plus their commas require at least 2*n+1 wire characters.
  const size=JSON.stringify(patch).length;
  if(size<2*b.length+1||size<JSON.stringify(full).length){out.push(patch);return out;}
 }
 if(JSON.stringify(a)!==JSON.stringify(b))out.push({path,value:clone(b)});return out;
}
// Only adjacent paths in one patch share a prefix. There is no global
// dictionary to persist or carry across slots, revisions or restarts.
// The tuple is [retained key count, operation, value, ...new keys].
function packPaths(ops){
 if(!ops.length||ops.length>8192)return ops;
 const paths=[];let previous=[];
 for(const op of ops){
  const path=op.path;
  if(path.length>95)return ops;
  let keep=0;
  while(keep<path.length&&path[keep]===previous[keep])keep++;
  const row=new Array(3+path.length-keep);
  const kind=Object.prototype.hasOwnProperty.call(op,'value')?0:op.text?1:2;
  row[0]=keep;row[1]=kind;row[2]=kind===0?op.value:kind===1?op.text:op.splice;
  for(let i=keep;i<path.length;i++)row[3+i-keep]=path[i];
  previous=path;paths.push(row);
 }
 return {paths};
}
function preferPaths(ops){
 // The paths wrapper costs 10 characters. A tuple removes at least 11
 // per change even with no common prefix, and more for repeated keys.
 // Keep a lone change simple. No second serialization of large values.
 return Array.isArray(ops)&&ops.length>1?packPaths(ops):ops;
}
function checkpointOps(changes,revision){
 if(Array.isArray(changes))return [...changes.map(op=>({...op,path:['checkpoint',...op.path]})),{path:['revision'],value:revision}];
 // Called only after applyShared verified every tuple against its base.
 const paths=changes.paths.map((row,i)=>{
  const result=new Array(row.length+(i?0:1));
  result[0]=i?row[0]+1:0;result[1]=row[1];result[2]=row[2];
  if(!i)result[3]='checkpoint';
  for(let j=3;j<row.length;j++)result[i?j:j+1]=row[j];
  return result;
 });
 paths.push([0,0,revision,'revision']);
 return {paths};
}
function applyShared(base,ops,pathsMode=false){
 const stored=pathsMode==='stored';
 const path=pathsMode&&ops&&!Array.isArray(ops)&&Array.isArray(ops.paths)&&Object.keys(ops).length===1?[]:null;
 if(path){
  ops=ops.paths;
  if(!ops.length||ops.length>(stored?8193:8192))throw Error('invalid redo count');
 }
 if(!Array.isArray(ops))throw Error('invalid redo');let value=base,lastWordArray=null;const owned=new WeakSet(),copies=[];
 const copy=node=>{if(!node||typeof node!=='object')throw Error('invalid redo parent');if(owned.has(node))return node;const out=Array.isArray(node)?node.slice():{...node};owned.add(out);copies.push(out);return out;};
 const key=(parent,k)=>{if(Array.isArray(parent)&&(!/^(0|[1-9][0-9]*)$/.test(k)||!Number.isSafeInteger(Number(k))||Number(k)>=parent.length))throw Error('invalid redo array index');};
 const parents=path?[]:null,has=Object.prototype.hasOwnProperty;
 const replacement=(prior,op)=>{
  let kind;
  if(path)kind=op[1];
  else{
   const value=has.call(op,'value'),text=has.call(op,'text'),splice=has.call(op,'splice');
   if(value+text+splice!==1)throw Error('invalid redo operation');
   kind=value?0:text?1:2;
  }
  if(kind===0)return freeze(clone(path?op[2]:op.value));
  if(kind===1){const t=path?op[2]:op.text;if(typeof prior!=='string'||!t||!Number.isSafeInteger(t.prefix)||!Number.isSafeInteger(t.suffix)||t.prefix<0||t.suffix<0||t.prefix+t.suffix>prior.length||typeof t.value!=='string')throw Error('invalid text patch');return prior.slice(0,t.prefix)+t.value+prior.slice(prior.length-t.suffix);}
  const a=path?op[2]:op.splice;if(!Array.isArray(prior)||!a||!Number.isSafeInteger(a.index)||!Number.isSafeInteger(a.deleteCount)||a.index<0||a.deleteCount<0||a.index+a.deleteCount>prior.length||!Array.isArray(a.items))throw Error('invalid array splice');
  const keys=path||op.path;
  if(keys[keys.length-1]==='fundingTail'&&(a.items.length===a.deleteCount||a.items.length<=64)&&
     a.items.every(item=>typeof item==='string')&&(prior===lastWordArray||prior.every(item=>typeof item==='string'))){
   const result=copy(prior);
   lastWordArray=result;
   if(a.items.length!==a.deleteCount)result.splice(a.index,a.deleteCount,...a.items);
   else for(let i=0;i<a.items.length;i++)result[a.index+i]=a.items[i];
   return result;
  }
  return freeze(prior.slice(0,a.index).concat(clone(a.items),prior.slice(a.index+a.deleteCount)));
 };
 for(let op of ops){
  if(path){
   if(!Array.isArray(op)||op.length<3||!Number.isSafeInteger(op[0])||op[0]<0||op[0]>path.length||
      op[0]+op.length-3>(stored?96:95)||![0,1,2].includes(op[1]))throw Error('invalid redo prefix');
   path.length=op[0];
   for(let i=3;i<op.length;i++){
    if(typeof op[i]!=='string'||bad(op[i]))throw Error('invalid redo path');
    path.push(op[i]);
   }
   // Retain only parents copied by this call and still reachable through
   // the verified prefix. The preceding leaf is never a reusable parent.
   // Replacing an ancestor (including the root) drops every deeper entry.
   parents.length=Math.min(parents.length,op[0]+1,path.length);
  }else if(!op||!Array.isArray(op.path)||op.path.some(k=>typeof k!=='string'||bad(k)))throw Error('invalid redo path');
  const keys=path||op.path;
  if(!keys.length){value=replacement(value,op);continue;}
  let parent,depth=0;
  if(parents?.length){depth=parents.length-1;parent=parents[depth];}
  else{
   parent=value=copy(value);
   if(parents)parents[0]=parent;
  }
  for(;depth<keys.length-1;depth++){
   const k=keys[depth];key(parent,k);
   if(!has.call(parent,k))throw Error('missing redo parent');
   const child=copy(parent[k]);parent[k]=child;parent=child;
   if(parents)parents[depth+1]=parent;
  }
  const k=keys[keys.length-1];key(parent,k);
  // A copied JSON parent owns writable data properties. Assign an
  // existing leaf directly. A new key must never invoke an inherited setter.
  const next=replacement(parent[k],op);
  if(has.call(parent,k))parent[k]=next;
  else Object.defineProperty(parent,k,{value:next,enumerable:true,writable:true,configurable:true});
 }
 for(const node of copies)Object.freeze(node);return value;
}
function normalize(s){return {initial:s.checkpoint?null:s.initial,checkpoint:s.checkpoint?JSON.parse(s.checkpoint):null,revision:s.revision,nextSeq:s.nextSeq,journal:clone(s.journal)};}
function expand(s){return {...clone(s),checkpoint:s.checkpoint?JSON.stringify(s.checkpoint):null,receipts:clone(s.checkpoint?.receipts||{}),saveText:s.checkpoint?.engine?.saveText||null};}
const api={clone,bytes,diff,compactDiff,packPaths,preferPaths,checkpointOps,apply,applyShared,freeze,normalize,expand};if(typeof module==='object'&&module.exports)module.exports=api;else g.SessionDelta=api;
}(typeof window==='object'?window:globalThis));
