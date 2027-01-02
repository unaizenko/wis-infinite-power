(function defineScienceLedger(W){
  'use strict';
  // Balanced limbs avoid expanding a borrowed run of nines. Only the
  // amount owner stores this text. Level and price projections never do.
  const radix=10n**72n,half=radix/2n,block=72n;
  // Pages are stored oldest (lowest) first, so an appended page
  // preserves all existing indexes in checkpoint deltas. No detached IDs.
  const size=96;
  const paged=v=>!!v&&typeof v==='object'&&typeof v.head==='string'&&v.head[0]==='~'&&Array.isArray(v.pages);
  const sparse=v=>typeof v==='string'?v[0]==='~':paged(v);
  const expand=v=>paged(v)?v.head+','+v.pages.slice().reverse().join(','):v;
  function page(v,older){
    if(typeof v!=='string'||v[0]!=='~')return v;
    const items=v.slice(1).split(',');
    if(items.length<size&&older?.length)return page(v+','+older.slice().reverse().join(','));
    if(items.length<size*2)return older?.length?{head:v,pages:older}:v;
    const pages=older?older.slice():[];
    while(items.length>=size*2)pages.push(items.splice(-size).join(','));
    return {head:'~'+items.join(','),pages};
  }
  const checkExponent=e=>{
    if(String(e<0n?-e:e).length>4096)
      throw Object.assign(Error('科幻账本指数超出存档协议'),{code:'science-exponent-range'});
    return e;
  };
  const fail=()=>{throw Object.assign(Error('科幻精确差额记录无效'),{code:'science-ledger-invalid'});};
  function put(map,i,c){
    while(c){
      const sum=(map.get(i)||0n)+c;
      if(sum>= -half&&sum<half){
        if(sum)map.set(i,sum);else map.delete(i);
        return;
      }
      let digit=sum%radix;
      if(digit>=half)digit-=radix;
      if(digit< -half)digit+=radix;
      if(digit)map.set(i,digit);else map.delete(i);
      c=(sum-digit)/radix;i++;
    }
  }
  const entry=/^(-?[1-9]\d{0,71})@(0|-?[1-9]\d{0,4095})$/;
  function row(t){
    const m=entry.exec(t);if(!m)fail();
    const c=BigInt(m[1]),i=BigInt(m[2]);
    if(c< -half||c>=half)fail();
    return [i,c];
  }
  // Only complete, immutable text is a key. Never cache a page object,
  // a suffix, a partial validation, or a result of comparing two balances.
  function rowMemo(v){
    if(v.length<2048||v.length>131072)return null;
    return W.Core.CertifiedRankMath?.memo('science-ledger-rows');
  }
  function remember(memo,v,list){
    if(!memo||list.length>2048||memo.has(v))return;
    if(memo.size>=12||(memo.chars||0)+v.length>524288||(memo.count||0)+list.length>8192){
      memo.clear();memo.chars=memo.count=0;
    }
    memo.chars=(memo.chars||0)+v.length;memo.count=(memo.count||0)+list.length;
    for(const pair of list)Object.freeze(pair);
    memo.set(v,Object.freeze(list));
  }
  function rows(v,limit=Infinity,suffix=false){
    const memo=!suffix&&limit===Infinity?rowMemo(v):null,hit=memo?.get(v);
    if(hit)return hit;
    const out=[];
    for(let at=1;at<=v.length&&out.length<limit;){
      const j=v.indexOf(',',at);
      const t=row(v.slice(at,j<0?v.length:j));
      if(out.length?out[out.length-1][0]<=t[0]:!suffix&&t[1]<=0n)fail();
      out.push(t);
      if(j<0)break;
      at=j+1;
    }
    remember(memo,v,out);
    return out;
  }
  // Some WebViews take quadratic time to print a large BigInt. Split
  // the exact integer at 288 * 2^i decimal places, padding each low
  // half independently. Cache only eight constant divisors (up to
  // 36,864 places). Even larger high halves still print in full.
  const textPowers=[],textThreshold=10n**1024n;
  function splitPower(i){
    if(!textPowers[i]){
      const width=288<<i,bits=BigInt(width),five=5n**bits;
      textPowers[i]={width,bits,five,base:five<<bits};
    }
    return textPowers[i];
  }
  function printBlocks(n,i){
    if(i<0)return String(n);
    const {width,bits,five,base}=textPowers[i];
    if(n<base)return printBlocks(n,i-1);
    // floor(floor(n/2^k)/5^k) = floor(n/10^k) for n >= 0.
    const q=(n>>bits)/five,r=n-((q*five)<<bits);
    return printBlocks(q,i-1)+printBlocks(r,i-1).padStart(width,'0');
  }
  function integerText(n){
    if(typeof n!=='bigint'||n<textThreshold)return String(n);
    let depth=0;
    while(depth<8&&n>=splitPower(depth).base)depth++;
    return printBlocks(n,depth-1);
  }
  function feed(map,v,sign=1n){
    if(sparse(v)){
      const list=rows(expand(v));
      if(!map.size&&sign===1n){for(const [i,c] of list)map.set(i,c);}
      else for(const [i,c] of list)put(map,i,sign===1n?c:-c);
      return;
    }
    const m=/^(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d{1,4096}))?$/.exec(integerText(v));
    if(!m)fail();
    const digits=m[1]+(m[2]||'');
    const e=BigInt(m[3]||0)-BigInt(m[2]?.length||0);
    // Each successive group advances exactly one base-10^72 cell.
    const shift=(e%block+block)%block,factor=sign*10n**shift;
    let i=(e-shift)/block;
    for(let n=digits.length;n>0;n-=72,i++)put(map,i,factor*BigInt(digits.slice(Math.max(n-72,0),n)));
  }
  const sorted=map=>[...map].sort(([a],[b])=>a>b?-1:a<b?1:0);
  // Four leading signed limbs cover 72 digits including a borrow. The
  // first omitted limb determines the direction of the entire tail.
  function leading(list,places=72){
    if(!list.length)return {c:0n,e:0n,exact:true};
    const base=list[0][0]-3n;
    let n=0n,sticky=0n;
    for(const [i,c] of list){
      if(i<base){sticky=c;break;}
      n+=c*radix**(i-base);
    }
    if(sticky<0n)n--;
    const shift=BigInt(String(n).length-places),unit=10n**shift;
    return {c:n/unit,e:base*block+shift,exact:!sticky&&n%unit===0n};
  }
  function format({c,e}){
    if(!c)return '0';
    const t=String(c),p=BigInt(t.length)+e;
    if(p>72n)return t.padEnd(72,'0')+'e+'+checkExponent(p-72n);
    if(e< -10000n)return t.padEnd(72,'0')+'e'+checkExponent(p-72n);
    if(e>=0n)return t+'0'.repeat(Number(e));
    const n=Number(p);
    return (n<=0?'0.'+'0'.repeat(-n)+t:t.slice(0,n)+'.'+t.slice(n)).replace(/0+$/,'').replace(/\.$/,'');
  }
  const pack=list=>list.map(([i,c])=>c+'@'+i).join(',');
  function write(list){
    if(!list.length)return '0';
    if(list[0][1]<=0n)throw Error('科幻余额不足');
    checkExponent(list[0][0]*block);checkExponent(list.at(-1)[0]*block);
    const top=leading(list);
    if(top.exact)return format(top);
    const value='~'+pack(list);
    remember(rowMemo(value),value,list);
    return value;
  }
  function valid(v){
    if(!sparse(v))return false;
    try{
      if(paged(v)){
        const length=v.head.split(',').length;
        if(Object.keys(v).length!==2||length<size||length>=size*2||!v.pages.length||
           !v.pages.every(t=>typeof t==='string'&&t.split(',').length===size))return false;
        v=expand(v);
      }
      const list=rows(v);
      if(!list.length)return false;
      return write(list)===v;
    }catch{return false;}
  }
  function parts(v){
    if(sparse(v))return rows(expand(v));
    const m=new Map();feed(m,v);return sorted(m);
  }
  function round(v,places){
    return format(leading(sparse(v)?rows(paged(v)?v.head:v,5):parts(v),places));
  }
  function combine(a,b,sign,comparison=false){
    if(a===b&&sign===-1n)return comparison?0:'0';
    const m=new Map();
    if(paged(a)){
      // A separated high edit leaves every signed limb of the tail
      // unchanged. Any overlap or cancellation reopens the affected sum.
      const top=a.pages.at(-1),edge=BigInt(top.slice(top.indexOf('@')+1,top.indexOf(',')));
      const terms=parts(b);
      if(!terms.length||terms.at(-1)[0]>edge){
        const result=combine(a.head,b,sign,comparison);
        if(comparison&&result)return result;
        if(!comparison&&sparse(result))return page(result,a.pages);
      }
      a=expand(a);
    }
    // Merge into the longer operand. No lower limb contributes a
    // carry until another term touches it, so it remains immutable.
    if(sparse(a)){
      feed(m,b,sign);
      if(!m.size)return comparison?1:a;
      const floor=sorted(m).at(-1)[0],known=rowMemo(a)?.get(a);
      if(known?.length&&known.at(-1)[0]>=floor){
        for(const [i,c] of known)put(m,i,c);
        const list=sorted(m);
        return comparison?!list.length?0:list[0][1]<0n?-1:1:write(list);
      }
      for(let at=1;at<=a.length;){
        const j=a.indexOf(',',at);
        const [i,c]=row(a.slice(at,j<0?a.length:j));
        if(i<floor){
          const prefix=sorted(m);
          if(comparison)return (prefix[0]?.[1]??c)>0n?1:-1;
          if((prefix[0]?.[1]??c)<0n)throw Error('科幻余额不足');
          // More than four nonzero limbs can never collapse to one
          // 72-place word. Examine at most five, even after cancellation.
          const tail=a.slice(at);
          if(prefix.length>=4||rows('~'+tail,5-prefix.length,true).length+prefix.length>=5)
            return '~'+(prefix.length?pack(prefix)+',':'')+tail;
          return write(prefix.concat(rows('~'+tail,4,true)));
        }
        put(m,i,c);
        if(j<0)break;
        at=j+1;
      }
    }else{
      feed(m,a);feed(m,b,sign);
    }
    const list=sorted(m);
    return comparison?!list.length?0:list[0][1]<0n?-1:1:write(list);
  }
  const weight=v=>paged(v)?v.pages.length*size*80+v.head.length:v.length;
  const swap=(a,b)=>sparse(b)&&(!sparse(a)||weight(a)<weight(b));
  function add(a,b){return swap(a,b)?combine(b,a,1n):combine(a,b,1n);}
  const sub=(a,b)=>combine(a,b,-1n);
  function cmp(a,b){
    if(a===b)return 0;
    if(typeof a==='string'&&typeof b==='string'&&a[0]==='~'&&b[0]==='~'){
      // A balanced digit differs by at most radix - 1. The finite
      // suffix therefore weighs less than one unit of the first mismatch.
      const left=rows(a),right=rows(b);
      for(let n=0;n<left.length||n<right.length;n++){
        const x=left[n],y=right[n];
        if(!y||x&&x[0]>y[0])return x[1]>0n?1:-1;
        if(!x||y[0]>x[0])return y[1]>0n?-1:1;
        if(x[1]!==y[1])return x[1]>y[1]?1:-1;
      }
      return 0;
    }
    return swap(a,b)?-combine(b,a,-1n,true):combine(a,b,-1n,true);
  }
  function times(a,b){
    const m=new Map(),right=parts(b);
    for(const [i,c] of parts(a))for(const [j,d] of right)put(m,i+j,c*d);
    return write(sorted(m));
  }
  function words(v){return parts(v).map(([i,c])=>c+'e'+(block*i));}
  function fromWords(list){
    const m=new Map();
    for(const v of list){
      const t=String(v);
      if(t[0]==='-')feed(m,t.slice(1),-1n);else feed(m,t);
    }
    return write(sorted(m));
  }
  W.Cultivation.ScienceLedger=Object.freeze({integerText,sparse,page,paged,expand,valid,add,sub,cmp,times,round,words,fromWords});
}(window.WIS));
