(function defineIncomePool(W){
  'use strict';
  const A=W.Core.Amount, P=W.Core.ResourcePrecision;
  // The reserve belongs to the wallet, never to its display, aliases or price.
  // Retain a small exact sum between compactions, never an archive of credits.
  const maxTerms=4, maxChars=512, decimalDigits=48, maxDecimalExponent=1048576;
  const owns=(v,k)=>Object.prototype.hasOwnProperty.call(v,k);
  const fits=words=>words.length<=maxTerms&&words.reduce((n,v)=>n+v.length,0)<=maxChars;
  function changed(owner,key,reserve){
    const pool={...owner.incomePool};
    if(reserve!=null)pool[key]=reserve;
    else delete pool[key];
    return Object.keys(pool).length?pool:null;
  }
  function set(owner,key,reserve){
    if(reserve==null&&!owner.incomePool?.[key])return;
    const next=changed(owner,key,reserve);
    if(next)owner.incomePool=next;
    else delete owner.incomePool;
  }
  function clear(owner,key){set(owner,key,null);}
  // Prepared numeric operations are pure until their owning draft commits.
  function install(owner,parts){
    Object.assign(owner,parts);
    if(parts.incomePool===null)delete owner.incomePool;
  }
  function transfer(from,to){
    if(from?.incomePool)to.incomePool={...from.incomePool};
    return to;
  }
  function bounded(value,old){
    let words=A.wordView(value);
    if(!words.length)return null;
    if(!fits(words)){
      // A precision certificate must not round up or undo a previously
      // accumulated reserve. An unprovable overflow cannot mint a credit.
      const small=P.limit(value);
      if(!small||!fits(A.wordView(small))||A.compare(small,value)>0||
        (old&&A.compare(small,A.fromParts(0,old))<0))return old??null;
      words=A.wordView(small);
    }
    return A.copyDecimalWords(words);
  }
  // The private quote may see the same wallet through a normalized
  // draft. Keep its complete balance, never the projected stock. Only a
  // single ordinary reserve can carry a prepared posting across slices.
  const offers=new WeakMap();
  function quoteIncrease(entry,before,credit,free,consumer=null){
    let balance=null,stored=null;
    const accepted=P.increase(before,credit,(sum,normal)=>{balance=sum;stored=normal;});
    if(!balance||A.compare(accepted,0)<=0)return {gain:accepted};
    const deposit=free?accepted:credit,pending=entry.incomePool?.amount;
    if(deposit!==credit){
      // A free conversion discards the part beyond its payable target.
      // Only the exact form (target - stock) + stock = target can reuse
      // the settled amount. These are three ordinary tower words without
      // aliases, fractional coefficients, pages or further corrections.
      const start=A.wordView(before),change=A.wordView(deposit),end=A.wordView(stored);
      const valid=change.length===2&&start.length===1&&end.length===1&&
        A.orderedTowerAnchor(change)!==null&&change[0]===end[0]&&change[1]==='-'+start[0]&&
        /^ee[3-9]\d\.\d{1,17}$/.test(start[0])&&/^ee[3-9]\d\.\d{1,17}$/.test(end[0])&&
        !W.Core.AmountProducts.isPrepared(start)&&!W.Core.AmountProducts.isPrepared(end);
      balance=valid?stored:null;
    }
    let gain=accepted,parts=null;
    if(pending){
      balance=balance??A.add(before,deposit);
      parts=amount(entry,'amount',before,balance,deposit);
      gain=A.postedDelta(A.field(parts),before);
    }
    const offer=Object.freeze({gain,deposit});
    if(!balance||!A.isCanonicalAmount(before)||!A.isCanonicalAmount(deposit))return offer;
    if(pending&&(!Array.isArray(pending)||pending.length!==1||typeof pending[0]!=='string'||
       pending[0].length>maxChars||!/^[1-9]\d*e-?\d{1,12}$/.test(pending[0])||
       Object.keys(entry.incomePool).length!==1||W.Core.AmountProducts.isPrepared(pending)))return offer;
    offers.set(consumer??offer,{before,balance,parts,deposit,word:pending?.[0],policy:W.Core.Runtime.getMathPolicy(),
      session:W.Core.RankBudget.Budget.activeSession()});
    return offer;
  }
  function consumeIncrease(offer,entry,before,deposit){
    const proof=offers.get(offer);
    if(!proof)return null;
    offers.delete(offer);
    if(proof.before!==before||proof.deposit!==deposit||!P.active()||W.Core.BigNum.coordinateArithmetic.active()||
       proof.policy!==W.Core.Runtime.getMathPolicy()||proof.session!==W.Core.RankBudget.Budget.activeSession())return null;
    const pending=entry.incomePool?.amount;
    if(proof.word===undefined)return pending?null:proof;
    return Array.isArray(pending)&&pending.length===1&&pending[0]===proof.word&&
      !W.Core.AmountProducts.isPrepared(pending)&&Object.keys(entry.incomePool).length===1?proof:null;
  }
  function amount(owner,key,before,balance,gain,tail){
    const ordinary=A.boundedFieldParts(balance,key,tail,before);
    if(!P.active())return ordinary;
    const pending=owner.incomePool?.[key];
    const normal=A.field(ordinary,key,tail);
    // An unrounded credit on an existing grid needs no extra work. addWords
    // can also return the old node for a tiny gain, so check that case below.
    if(!pending&&normal===balance&&normal!==before)return ordinary;
    const order=normal===before?0:A.compare(normal,before);
    if(order<0)return ordinary;
    const missed=order===0;
    let eligible;
    // For two small finite positive terms the same ledger can add them
    // directly. A proof that the sum is still below one place eliminates
    // a second projection of the large balance on each idle tick.
    if(missed&&Array.isArray(gain)&&typeof gain[0]==='string'&&P.negligible(before,gain)&&
        (!pending||P.negligible(before,pending))){
      const words=pending?W.Core.AmountLedger.add(pending,gain):gain;
      if(!pending||P.negligible(before,words)){
        ordinary.incomePool=changed(owner,key,A.copyDecimalWords(words));
        return ordinary;
      }
      eligible=A.fromParts(0,words);
    }else{
      // A missed deposit may already have been skipped by addWords. For
      // a partial one take only the exact loss, including any paid change
      // carried by the opening balance. No prior reserve is in balance.
      const loss=missed?(Array.isArray(gain)?A.fromParts(0,gain):A.from(gain))
        :balance!==normal&&A.compare(balance,normal)>0?A.subtract(balance,normal):null;
      if(missed&&A.compare(loss,0)<=0)return ordinary;
      // An exact payment on the new grid can leave an older, smaller
      // reserve untouched. Do not allocate a fresh pool for it each tick.
      if(!loss&&(!pending||P.negligible(normal,pending)))return ordinary;
      const saved=pending?A.fromParts(0,pending):null;
      eligible=loss&&saved?A.add(saved,loss):loss||saved;
    }
    let result=ordinary,rest=eligible;
    const unpaid=pending&&A.wordView(eligible);
    if(unpaid&&!P.negligible(normal,unpaid)&&
        !(P.places===24&&W.Core.AmountProducts.belowTowerGrid(A.wordView(normal),unpaid))){
      // A payment may have shortened the gap. Re-evaluate the grid once
      // on the settled balance plus all unpaid terms, never on a debit.
      const sum=A.addWords(normal,unpaid,true);
      const posted=P.limit(sum,normal);
      if(posted&&A.compare(posted,normal)>0){
        rest=A.subtract(eligible,A.subtract(posted,normal));
        result=A.fieldParts(posted,key,tail);
      }
    }
    const reserve=bounded(rest,result===ordinary?pending:null);
    if(pending||reserve)result.incomePool=changed(owner,key,reserve);
    return result;
  }

  // New reserves can accompany a positive posting. Use the actual cash
  // change both when a reserve first appears and when the last part pays.
  function opening(owner,key){
    if(!P.active())return null;
    return {balance:A.field(owner,key,key+'GainResidualTail',key+'GainResidual'),pending:!!owner.incomePool?.[key]};
  }
  function settled(owner,key,initial,planned){
    if(!initial||!initial.pending&&!owner.incomePool?.[key])return planned;
    const after=A.field(owner,key,key+'GainResidualTail',key+'GainResidual');
    return A.postedDelta(after,initial.balance);
  }

  // Decimal wallets (including the three-times units of principles) keep
  // their own rounding and never convert a price or a reserve through Number.
  const economy=()=>W.Cultivation.ScienceEconomy;
  function encodeDecimal(raw){
    if(raw==='0')return null;
    const point=raw.indexOf('.'),digits=raw.replace('.','').replace(/^0+/,'');
    const scale=point<0?0:raw.length-point-1;
    const coeff=digits.slice(0,decimalDigits).replace(/0+$/,'');
    return coeff+'e'+(digits.length-scale-coeff.length);
  }
  function decimalReserve(owner,key){
    const word=owner.incomePool?.[key];
    if(W.Cultivation.ScienceLedger?.paged(word))return word;
    if(word?.[0]==='!')return word.slice(1);
    if(word&&(key==='token'||key==='hm')&&(owner.tier===1||Number(word.split('e')[1])>maxDecimalExponent))return W.Cultivation.ScienceTier.encode(word);
    return word?economy().addWord('0',word,maxDecimalExponent):'0';
  }
  function validDecimal(key,word,wide=false){
    if((key==='token'||key==='hm')&&W.Cultivation.ScienceLedger?.paged(word))return W.Cultivation.ScienceLedger.valid(word);
    if((key==='token'||key==='hm')&&typeof word==='string'&&word[0]==='!'){
      const v=word.slice(1),S=W.Cultivation;
      return v!=='0'&&(S.ScienceLedger.valid(v)||S.ScienceTier.compact(v)||S.ScienceTier.tiny(v)||v.length<=10002&&S.ScienceEconomy.money(v)&&S.ScienceLedger.fromWords([v])===v);
    }
    if(wide&&(key==='token'||key==='hm')&&typeof word==='string'&&/^[1-9](?:\d{0,46}[1-9])?e[1-9]\d{6,14}$/.test(word))return true;
    if(typeof word!=='string'||word.length>64||!(/^[1-9](?:\d{0,46}[1-9])?e(?:0|-?[1-9]\d{0,6})$/).test(word))return false;
    const e=Number(word.split('e')[1]);
    return Math.abs(e)<=maxDecimalExponent&&(key!=='balance'||e>=0);
  }
  function compactReserve(rest){
    const [c,e]=rest.split('e+'),head=c.slice(0,decimalDigits).replace(/0+$/,'');
    return head+'e'+(BigInt(e)+BigInt(c.length-head.length));
  }
  function saveDecimal(owner,key,rest,released=false,exact=false){
    const tier=(key==='token'||key==='hm')&&W.Cultivation.ScienceTier?.compact(rest);
    const scientific=key==='token'||key==='hm';
    if(scientific&&W.Cultivation.ScienceTier?.tiny(rest)){set(owner,key,'!'+rest);return;}
    if(scientific&&W.Cultivation.ScienceLedger?.sparse(rest)){
      const L=W.Cultivation.ScienceLedger,v=L.page(rest);
      set(owner,key,L.paged(v)?v:'!'+v);return;
    }
    const word=tier?compactReserve(rest):encodeDecimal(rest);
    if(exact&&!tier&&word&&W.Cultivation.ScienceLedger.cmp(rest,word)!==0){set(owner,key,'!'+rest);return;}
    // A compact reserve may have more than 48 significant digits, or
    // carry into a wider exponent. Retain its exact value in that case.
    if(tier&&(!validDecimal(key,word,true)||W.Cultivation.ScienceTier.encode(word)!==rest)){
      set(owner,key,'!'+rest);return;
    }
    if(word&&!validDecimal(key,word,tier)){
      // Never persist a value the reader cannot expand. A credit beyond the
      // cap cannot replace earlier savings or replay an already paid sum.
      if(released)clear(owner,key);
      return;
    }
    set(owner,key,word);
  }
  function decimal(owner,key,before,gain,credit=economy().income,raw){
    if(gain==='0')return before;
    const D=economy(),regular=credit===D.income;
    if(regular&&P.active()&&(key==='token'||key==='hm')&&
       (D.ledger(before)||D.ledger(gain)||W.Cultivation.ScienceLedger?.paged(owner.incomePool?.[key])||owner.incomePool?.[key]?.[0]==='!')){
      const L=W.Cultivation.ScienceLedger;
      const previous=decimalReserve(owner,key);
      const total=L.add(L.add(previous,before),gain);
      const posted=D.credited(before,total);
      const pending=L.sub(total,posted);
      saveDecimal(owner,key,pending,false,true);
      return posted;
    }
    const full=raw??D.add(before,gain);
    const normal=regular?D.credited(before,full):credit(before,gain,full);
    if(!P.active()||full===before)return normal;
    const prior=owner.incomePool?.[key];
    if(!prior&&normal===full)return normal;
    const total=prior?(key==='token'||key==='hm')&&(owner.tier===1||W.Cultivation.ScienceTier.compact(full)||Number(prior.split('e')[1])>maxDecimalExponent)?
      D.add(full,W.Cultivation.ScienceTier.encode(prior)):D.addWord(full,prior,maxDecimalExponent):full;
    const after=!prior?normal:regular?D.credited(before,total):credit(before,D.sub(total,before),total);
    if(after===normal&&normal===full)return normal;
    saveDecimal(owner,key,D.sub(total,after),after!==normal);
    return after;
  }

  function decimalPayment(owner,key,before,planned){
    const balance=decimal(owner,key,before,planned);
    return {balance,received:balance===before?'0':economy().sub(balance,before)};
  }

  const eight=Array.from({length:8},(_,i)=>'stock'+i);
  const trialKeys=[...eight,'n','b','h'];
  function wallets(s,visit){
    const systems=s?.cultivation?.systems,m=s?.meta;
    if(visit(s?.core?.resources,['joules','power'])||
       visit(systems?.immortal?.resources,['mana','immortalPower']))return true;
    for(const k of ['xianForce','yuanForce','nieForce']){
      if(visit(systems?.immortal?.xiuzhen?.resources?.[k],['amount']))return true;
    }
    for(const k of ['universeCoefficient','multiverseCoefficient','infiniteBoxCoefficient']){
      if(visit(m?.universeCoefficients?.[k],['amount']))return true;
    }
    for(const k of ['qi','body','heart','soul']){
      if(visit(systems?.martial?.resources?.[k],['amount']))return true;
    }
    if(visit(m?.highMultiverse,['amount'])||visit(m?.bigNumbers?.tree,['construction']))return true;
    for(let i=0;i<5;i++)if(visit(m?.bigNumbers?.resources?.[i],['amount']))return true;
    const sci=systems?.science;
    for(const x of [sci,sci?.replay,sci?.archive]){
      if(x&&(visit(x,['token'],true)||visit(x.reality,['hm'],true)||visit(x.trial,['hm','n','b','h'],true)))return true;
    }
    const x=systems?.mystic;
    if(visit(systems?.adventurer,['balance','mana'],true)||visit(x,eight,true)||visit(x?.world,eight,true))return true;
    for(let i=0;i<4;i++)if(visit(x?.tests?.[i],trialKeys,true))return true;
    return false;
  }
  const present=owner=>owner!=null&&owns(owner,'incomePool');
  function has(s){
    if(wallets(s,present))return true;
    // Return points use a canonical, uncompressed WorkerProtocol header.
    // Inspect only that header even if the frozen state is several MB.
    const text=s?.meta?.challenges?.returnPoint?.text;
    return typeof text==='string'&&/"(?:schemaVersion|scienceTierBaseVersion)"\s*:\s*86\s*[,}]/.test(text.slice(0,200));
  }
  function invalid(){throw Object.assign(Error('小额收益累计池格式或容量无效'),{code:'income-pool-invalid'});}
  function validate(s){
    wallets(s,(owner,keys,finite)=>{
      if(!present(owner))return;
      const pool=owner.incomePool;
      if(!pool||typeof pool!=='object'||Array.isArray(pool)||!Object.keys(pool).length)invalid();
      for(const [key,entry] of Object.entries(pool)){
        if(!keys.includes(key))invalid();
        if(finite){
          if(!validDecimal(key,entry,owner.tier===1||!!W.Cultivation.ScienceTier?.compact(owner[key])))invalid();
        }else{
          if(!Array.isArray(entry)||entry.length<1||entry.length>maxTerms||entry.some(v=>typeof v!=='string'||!v.length)||!fits(entry))invalid();
          try{
            const q=A.fromParts(0,entry);
            if(A.compare(q,0)<=0||!fits(A.wordView(q)))invalid();
          }catch(error){
            if(error.code!=='amount-invalid'&&error.code!=='amount-negative')throw error;
            invalid();
          }
        }
      }
    });
    return s;
  }
  W.Core.IncomePool=Object.freeze({amount,quoteIncrease,consumeIncrease,opening,settled,decimal,decimalPayment,clear,transfer,install,decimalReserve,saveDecimal,validate,has,decimalDigits,decimalLimit:10n**BigInt(decimalDigits)});
}(window.WIS));
