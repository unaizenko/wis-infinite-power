(function defineResourcePrecision(W) {
  'use strict';
  // The unit is the 24th significant decimal place of the NET balance.
  // Prices, paid/spent certificates, counters and progress clocks do not use it.
  const A=W.Core.Amount,P=W.Core.AmountProducts,places=24,version=1;
  const active=()=>A.enabled()&&W.Core.Config.fixedSettlement.version>=7;
  const cache=new WeakMap();
  const literal=(digits,exponent)=>{
    const trimmed=digits.replace(/0+$/,'');
    const removed=digits.length-trimmed.length;
    return A.from(trimmed+'e'+(exponent+(typeof exponent==='bigint'?BigInt(removed):removed)));
  };

  // Canonical positive words are usually separated. Read at most 24 places,
  // counting internal zeros, with no expansion across exponent gaps. A packed
  // product can return its decimal rows in a different order after a carry.
  function separated(rows) {
    rows.sort((a,b)=>b.high-a.high);
    for(let i=1;i<rows.length;i++)if(rows[i].high>rows[i-1].low)return null;
    const top=rows[0].high;
    let digits='';
    for(const row of rows){
      const offset=top-row.high;
      if(offset>=places)break;
      digits=digits.padEnd(offset,'0')+row.digits.slice(0,places-offset);
      if(digits.length===places)break;
    }
    return literal(digits,top-digits.length);
  }

  // Exact, sparse base-10^9 carry for signed decimal corrections. At most
  // 4096 terms contribute a limb (< 4.1e12 in total, safely integral).
  // Borrow through an empty range is represented as one run of nines.
  function signed(rows) {
    // The limb is small, but its decimal position can be far beyond 2^53.
    const radix=1000000000,blocks=new Map(),runs=[];
    for(const {digits,low,negative} of rows){
      const exponent=BigInt(low),offset=(exponent%9n+9n)%9n;
      let key=(exponent-offset)/9n;
      const text=digits+'0'.repeat(Number(offset));
      for(let end=text.length;end>0;end-=9,key++){
        const part=Number(text.slice(Math.max(0,end-9),end));
        if(part)blocks.set(key,(blocks.get(key)||0)+(negative?-part:part));
      }
    }
    let carry=0,last;
    function push(key,n){
      const next=Math.floor(n/radix),part=n-next*radix;
      if(part)runs.push({key,part,count:1n});
      last=key;carry=next;
    }
    for(const key of [...blocks.keys()].sort((a,b)=>a<b?-1:a>b?1:0)){
      if(carry&&last+1n<key)push(last+1n,carry);
      if(carry===-1&&last+1n<key)runs.push({key:key-1n,part:radix-1,count:key-last-1n});
      push(key,blocks.get(key)+carry);
    }
    if(carry<0)throw Error('Negative ordinary balance');
    if(carry)push(last+1n,carry);
    if(!runs.length)return A.from(0);
    const first=runs[runs.length-1],top=9n*first.key+BigInt(String(first.part).length);
    let digits='';
    for(let i=runs.length-1;i>=0&&digits.length<places;i--){
      const {key,part,count}=runs[i],offset=top-9n*(key+1n);
      if(offset>=BigInt(places))break;
      const text=i===runs.length-1?String(part):String(part).padStart(9,'0');
      const nines=count>3n?places:9*Number(count-1n);
      digits=digits.padEnd(Math.max(0,Number(offset)),'0')+text+'9'.repeat(nines);
    }
    digits=digits.slice(0,places);
    return literal(digits,top-BigInt(digits.length));
  }

  // Ratios and higher layers have their own certified directed arithmetic.
  // Unknown capacity or unresolved cancellation cannot turn into free money.
  function symbolic(value,words){
    // A tower coordinate is atomic. Its explicit integer multiplier still
    // belongs to the resource and can itself be hundreds of digits long.
    const tower=/^(?:ee|\(e\^)/.test(words[0]);
    const onGrid=tower&&(!words[0].includes('*')||/\*[1-9]\d{0,23}0*$/.test(words[0]));
    if(words.length===1&&onGrid)return value;
    try{
      // A positive tower plus a remote positive deposit is already in its
      // correct cell. Never round that anchor down by one place merely
      // because an interval proof for the combined logarithm straddles it.
      if(words.length>1&&onGrid&&!P.isPrepared(words)&&words.every(w=>!/^[-@]/.test(w))){
        const head=A.fromParts(0,[words[0]]),rest=A.fromParts(0,words.slice(1));
        if(A.compare(A.scale(rest,'1e24'),head)<0)return head;
      }
      return W.Core.CertifiedRankMath.withWork(()=>{
        // A separated positive tower has a certified one-unit maximum
        // loss below 10^-22 of this balance. Only the unchanged prepared
        // view can consume that proof without rebuilding the error.
        const lower=places===24&&P.ordinaryTowerWords(words);
        if(lower){
          const direct=A.fromParts(0,lower);
          if(A.wordView(direct)===lower)return direct;
        }
        const result=P.finiteEconomic(words,places,false,true);
        if(!result.words.length)return null;
        const next=A.fromParts(0,result.words);
        if(result.errorWords.length&&A.compare(A.fromParts(0,result.errorWords),A.scale(next,'1e-22'))>0)return null;
        return next;
      });
    }catch(error){
      if(['amount-unresolved','rank-cost-unresolved','economic-policy-unresolved','amount-compaction-unresolved','ledger-capacity'].includes(error.code))return null;
      throw error;
    }
  }
  function reduce(value){
    const words=A.wordView(value);
    if(!words.length)return value;
    if(words.length===1){
      const m=/^([1-9]\d*)e(-?\d+)$/.exec(words[0]);
      if(!m)return symbolic(value,words);
      if(m[1].length<=places)return value;
      const exponent=BigInt(m[2])+BigInt(m[1].length-places);
      return A.from(m[1].slice(0,places)+'e'+exponent);
    }
    if(words.length>4096||P.extended(words)===true)return symbolic(value,words);
    const rows=[];let smallPositive=true;
    for(const text of words){
      const m=/^(-?)([1-9]\d*)e(-?\d+)$/.exec(text);
      if(!m)return symbolic(value,words);
      const wide=m[3].length>14,low=wide?BigInt(m[3]):Number(m[3]),negative=m[1]==='-';
      rows.push({digits:m[2],low,high:wide?null:low+m[2].length,negative});
      if(negative||wide)smallPositive=false;
    }
    return (smallPositive&&separated(rows))||signed(rows);
  }
  // Two validated, single, positive decimals. A balance on the grid has
  // no fractional remainder to combine with a deposit below its last unit.
  // An exact post-purchase balance may have such a remainder: never skip it.
  function negligible(previous,incoming){
    if(!active()||incoming.length!==1)return false;
    const prior=A.wordView(previous);
    if(prior.length!==1)return false;
    const a=prior[0],b=incoming[0];
    if(a.length>40||b.length>40||!short.test(a)||!short.test(b))return false;
    const i=a.indexOf('e'),j=b.indexOf('e');
    return Number(b.slice(j+1))+j<=Number(a.slice(i+1))+i-places;
  }
  const short=/^[1-9]\d{0,23}e-?\d{1,14}$/;
  // UI hint for a single finite decimal. Do not project to Decimal first:
  // the gap after a payment may be much smaller than the normal grid step.
  // Decline symbolic, multi-word and exceptionally wide representations.
  function nextCredit(balance){
    if(!active()||balance==null)return null;
    const words=A.wordView(balance);
    if(words.length!==1||words[0].length>1024)return null;
    const match=/^([1-9]\d*)e(-?\d{1,14})$/.exec(words[0]);
    if(!match)return null;
    const digits=match[1],extra=digits.length-places,exponent=BigInt(match[2]);
    if(extra<=0)return A.from('1e'+(exponent+BigInt(extra)));
    const rest=BigInt(digits.slice(places));
    return A.from((10n**BigInt(extra)-rest)+'e'+exponent);
  }
  // Only completed, immutable Amount nodes carry a cached certificate. A
  // credit too small to repay the last exact debit cannot lower the stock.
  function limit(input,previous){
    const value=A.from(input);
    if(!active())return value;
    let next=cache.get(value);
    if(!next){
      next=reduce(value);
      if(!next)return null;
      cache.set(value,next);cache.set(next,next);
    }
    if(previous!==undefined&&next!==value){
      const order=A.compare(next,previous);
      if(!order||order<0&&A.compare(value,previous)>=0)return A.from(previous);
    }
    return next;
  }
  function quantity(input,previous){
    return limit(input,previous)??A.compact(input).value;
  }

  // A paid conversion must have a positive result in the destination wallet.
  // Report the net amount the same write will install, not the price estimate.
  function increase(current,gain,retain=null){
    if(!active()||A.compare(gain,0)===0)return gain;
    const sum=A.add(current,gain),stored=quantity(sum,current);
    if(retain)retain(sum,stored);
    if(stored===sum)return gain;
    return A.compare(stored,current)>0?A.subtract(stored,current):A.from(0);
  }

  // Finite-decimal owners use canonical unsigned strings, including integer
  // wallets. Keep their existing wire format without a Number conversion.
  function decimal(text){
    if(!active())return text;
    const tier=W.Cultivation?.ScienceTier;
    if(W.Cultivation?.ScienceLedger?.sparse(text))return W.Cultivation.ScienceLedger.round(text,places);
    if(text.length<=places)return text;
    if(tier?.compact(text)||tier?.tiny(text))return tier.round(text,places);
    const point=text.indexOf('.'),whole=point<0?text.length:point;
    const first=text.search(/[1-9]/);
    if(first<0)return '0';
    let stop=first+places;
    if(point>=first&&point<stop)stop++;
    if(stop>=text.length)return text;
    if(stop<=whole)return text.slice(0,stop).padEnd(whole,'0');
    return text.slice(0,stop).replace(/0+$/,'').replace(/\.$/,'');
  }
  function credited(previous,total){
    const next=decimal(total);
    if(next===total)return total;
    const D=W.Cultivation.ScienceEconomy;
    return D.cmp(next,previous)>=0?next:D.cmp(total,previous)>=0?previous:total;
  }
  // Only old wallets are converted. A current wallet may contain the exact
  // remainder of a purchase. Re-rounding it on each cold load charges again.
  function migrate(state){
    if(!active())return;
    const mark=state.meta.ordinaryPrecisionVersion;
    if(mark===version)return;
    if(mark!==undefined)throw Object.assign(Error('不支持的普通资源精度版本'),{code:'ordinary-precision-version'});
    return W.Core.State.normalizationTask('ordinary-resource-upgrade',[state],()=>upgrade(state));
  }
  function* upgrade(state){
    const systems=state.cultivation.systems,meta=state.meta,tree=meta.bigNumbers?.tree;
    const stock=(box,key)=>{
      if(!box||box[key]===undefined)return;
      const tail=key+'GainResidualTail',scalar=key+'GainResidual';
      const q=A.field(box,key,tail,scalar);
      Object.assign(box,A.fieldParts(quantity(q),key,tail));
      box[scalar]=W.Core.BigNum.ZERO;
    };
    const bound=(row,key)=>{
      if(row?.[key]!==undefined)Object.assign(row,A.fieldParts(quantity(A.field(row,key)),key));
    };
    // Combine an old separate mana debit before reducing the net amount.
    if(systems.immortal.xiuzhen?.manaDebitResidual?.length)yield ()=>W.Cultivation.Xiuzhen.validate(state);
    for(const key of ['joules','power'])yield ()=>stock(state.core.resources,key);
    for(const key of ['mana','immortalPower'])yield ()=>stock(systems.immortal.resources,key);
    yield ()=>stock(tree,'construction');
    yield ()=>bound(tree,'totalConstruction');
    const rows=[...Object.values(systems.martial?.resources||{}),
      ...Object.values(meta.statistics?.martialHistory||{}),
      ...W.Cultivation.Xiuzhen.resourceKeys.map(k=>W.Cultivation.Xiuzhen.resourceEntry(state,k)),
      meta.highMultiverse,...(meta.bigNumbers?.resources||[])];
    for(const row of rows)for(const field of ['amount','total','peak'])yield ()=>bound(row,field);
    yield ()=>bound(meta.highMultiverse?.highest,'coefficient');
    const D=W.Cultivation.ScienceEconomy,science=systems.science;
    for(const x of [science,science?.archive,science?.replay])if(x){
      // Funds are already committed allocations within a wallet.
      const wallet=(v,held)=>{const next=decimal(v);return held&&D.cmp(next,held)<0?held:next;};
      x.token=wallet(x.token,x.reserved);
      for(const r of [x.reality,x.trial])if(r){
        r.hm=wallet(r.hm,r.reserve);
        r.peak=wallet(r.peak,r.hm);
        for(const key of ['n','b','h','best'])if(r[key]!==undefined)r[key]=decimal(r[key]);
      }
      for(const row of [x.stats?.current,x.stats?.total])if(row)
        for(const k of ['token','hm','peakToken','peakHm'])row[k]=decimal(row[k]);
    }
    const mystic=systems.mystic;
    if(mystic){
      // Main wallets store three times the spendable amount. Independent
      // trials already use their own decimal units. Keep proof, production,
      // progress and earmarked funds separate from the ordinary wallets.
      for(let i=0;i<mystic.stock.length;i++)yield ()=>{
        mystic.stock[i]=W.Cultivation.Mystic.limitStock('0',mystic.stock[i]);
      };
      for(const t of mystic.tests)if(t)yield ()=>{
        t.stock=t.stock.map(decimal);
        for(const k of ['n','b','h'])t[k]=decimal(t[k]);
      };
    }
    const adv=systems.adventurer;
    if(adv){
      const N=W.Cultivation.AdventurerLevels;
      adv.mana=decimal(adv.mana);adv.total=decimal(adv.total);
      const paid=BigInt(adv.growth)-BigInt(adv.balance);
      adv.balance=N.pack(BigInt(decimal(String(adv.balance))));
      adv.growth=N.pack(BigInt(adv.balance)+paid);
    }
    meta.ordinaryPrecisionVersion=version;
  }
  W.Core.ResourcePrecision=Object.freeze({active,places,version,limit,quantity,increase,negligible,nextCredit,decimal,credited,migrate});
}(window.WIS));
