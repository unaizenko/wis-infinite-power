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
      let digit=sum%radix;
      if(digit>=half)digit-=radix;
      if(digit< -half)digit+=radix;
      if(digit)map.set(i,digit);else map.delete(i);
      c=(sum-digit)/radix;i++;
    }
  }
  function atom(map,c,e){
    if(!c)return;
    const shift=(e%block+block)%block;
    put(map,(e-shift)/block,c*10n**shift);
  }
  const entry=/^(-?[1-9]\d{0,71})@(0|-?[1-9]\d{0,4095})$/;
  function row(t){
    const m=entry.exec(t);if(!m)fail();
    const c=BigInt(m[1]),i=BigInt(m[2]);
    if(c< -half||c>=half)fail();
    return [i,c];
  }
  function rows(v,limit=Infinity,suffix=false){
    const out=[];
    for(let at=1;at<=v.length&&out.length<limit;){
      const j=v.indexOf(',',at);
      const t=row(v.slice(at,j<0?v.length:j));
      if(out.length?out[out.length-1][0]<=t[0]:!suffix&&t[1]<=0n)fail();
      out.push(t);
      if(j<0)break;
      at=j+1;
    }
    return out;
  }
  function feed(map,v,sign=1n){
    if(sparse(v)){
      for(const [i,c] of rows(expand(v)))put(map,i,c*sign);
      return;
    }
    const m=/^(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d{1,4096}))?$/.exec(String(v));
    if(!m)fail();
    const digits=m[1]+(m[2]||'');
    let e=BigInt(m[3]||0)-BigInt(m[2]?.length||0);
    for(let n=digits.length;n>0;n-=72,e+=72n)atom(map,sign*BigInt(digits.slice(Math.max(n-72,0),n)),e);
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
    return '~'+pack(list);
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
      const floor=sorted(m).at(-1)[0];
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
  const cmp=(a,b)=>swap(a,b)?-combine(b,a,-1n,true):combine(a,b,-1n,true);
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
  W.Cultivation.ScienceLedger=Object.freeze({sparse,page,paged,expand,valid,add,sub,cmp,times,round,words,fromWords});
}(window.WIS));
