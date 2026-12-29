(function defineOnlineCompensation(WIS) {
  'use strict';
  WIS.Simulation = WIS.Simulation || {};
  // One multiplier per independent stream. Never multiply balances, payments,
  // linked receipts, held samples, automation opportunities or elapsed time.
  const categories = {
    production: ['joules','power','passiveMana','explorationMana','immortalPower','xianForce','yuanForce','nieForce',
      'universeCoefficient','multiverseCoefficient','infiniteBoxCoefficient','highMultiverseCoefficient',
      'qi','body','heart','soul','changSheng','silverSea','sheng','construction','token','hm',
      'fractal1','fractal2','fractal3','fractal4','fractal5'],
    progress: ['graham','treeSuper','natural','tianNiPearl','mysteriousGreenBottle','fuBao','fitnessMembershipCard',
      'superLollipop','skyCrystal','fiveSpiritStone','xuTianDing','baLingChi','wanYaoFan','phantomHeavenMirror',
      'mysticHeavenSacredTree','mysticHeavenSpiritSlayingSword','fiveElementsTreasure','immortalCrystal',
      'yuanCrystal','cosmicFiber','cosmicWill','dragonEssence','phoenixEssence'],
    inherited: ['mana','martialQi','martialBody','martialHeart','martialSoul','sequenceWork','linkqi','linkbody',
      'originImprint','emperorImprint','sourceStoneImprint','sacredBodyImprint','godBodyImprint',
      'willImprint','skyCrystalImprint','moheImprint','lawImprint'],
    excluded: ['seize']
  };
  const policy = Object.freeze(Object.fromEntries(Object.entries(categories)
    .flatMap(([kind,keys])=>keys.map(key=>[key,kind]))));
  // Read the last confirmed score even if another system is active. Never
  // spend the online time balance or change the cadence for this reward.
  const maxHeartFactor=4;
  // Each interval adds one multiplier point. Divide once after adding
  // the whole points so decimal ledgers and tooltips use the same rate.
  function heartMultiplier(level){
    if(level<=1000)return (1000+level)/1000;
    if(level<=5000)return (2*4000+level-1000)/4000;
    if(level<10000)return (3*5000+level-5000)/5000;
    return maxHeartFactor;
  }
  const heartFactor=state=>heartMultiplier(state.cultivation?.systems?.adventurer?.heart??0);
  const incomeFactor=(state,online=productionFactor)=>online*heartFactor(state);
  const previewFactor=state=>incomeFactor(state,eligibleAtEnqueue(state)?2:1);
  function scale(key,value,factor=productionFactor) {
    const kind=policy[key];
    if(!Object.prototype.hasOwnProperty.call(policy,key))throw Error('未分类的在线收益来源 '+key);
    if(factor===1||kind==='inherited'||kind==='excluded')return value;
    if(!Number.isFinite(factor)||factor<1||factor>2*maxHeartFactor)throw Error('收益倍率无效');
    const A=WIS.Core.Amount;
    return A?.isAmount(value)?A.scale(value,factor):WIS.Core.BigNum.mul(value,factor);
  }
  // Match the minimum schedulable online clock interval, including after reservation.
  function usableSeconds(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) throw Error('在线补偿时长无效');
    return seconds > 1e-10 ? seconds : 0;
  }
  const eligibleAtEnqueue = state => !WIS.Cultivation?.Mystic?.frozen(state)&&usableSeconds(state.core?.runtime?.compensation?.balance ?? 0) > 0;
  // Presentation only. Settlement always uses the eligible queued segment.
  function preview(state,key,value) {
    return scale(key,value,previewFactor(state));
  }
  // Raw passive rates bypass the settlement groups in standalone UI queries.
  // Rates already priced by their owner (scale, fractals, TREE) use preview.
  function previewProduction(state,key,value) {
    return WIS.Cultivation.Science.contractGain(state,preview(state,key,value));
  }
  let productionFactor = 1;
  const fresh = () => ({ version: 1, balance: 0, totalGranted: 0, totalConsumed: 0,
    grantSequence: 0, lastConversion: null });
  function normalize(raw) {
    if (raw == null) return fresh();
    if (!raw || raw.version !== 1) throw Error('在线补偿版本无效');
    for (const key of ['balance', 'totalGranted', 'totalConsumed'])
      if (!Number.isFinite(raw[key]) || raw[key] < 0) throw Error('在线补偿时长无效');
    if (!Number.isSafeInteger(raw.grantSequence) || raw.grantSequence < 0 ||
        (raw.lastConversion !== null && raw.lastConversion !== 'conversion-' + raw.grantSequence))
      throw Error('在线补偿转换标识无效');
    if (Math.abs(raw.totalGranted - raw.totalConsumed - raw.balance) >
        1e-8 * Math.max(1, raw.totalGranted)) throw Error('在线补偿账目不一致');
    const balance = usableSeconds(raw.balance);
    return { version: 1, balance, totalGranted: raw.totalGranted,
      totalConsumed: raw.totalConsumed + (balance ? 0 : raw.balance), grantSequence: raw.grantSequence, lastConversion: raw.lastConversion };
  }
  const get = state => state.core.runtime.compensation;
  function withFactor(factor, work) {
    if (factor !== 1 && factor !== 2) throw Error('在线补偿倍率无效');
    const previous = productionFactor;
    productionFactor = factor;
    try { return work(); } finally { productionFactor = previous; }
  }
  function consume(state, seconds) {
    const old = get(state);
    if (!Number.isFinite(seconds) || seconds < 0 || seconds > old.balance + 1e-10)
      throw Error('在线补偿额度不足，结算未提交');
    const clock=WIS.Simulation.SettlementClock;
    const balance = usableSeconds(Math.max(0, clock.subtract(old.balance,seconds)));
    const spent = balance ? seconds : old.balance;
    state.core.runtime.compensation = { ...old, balance, totalConsumed: clock.add(old.totalConsumed,spent) };
    return spent;
  }
  function grant(state, seconds) {
    const old = get(state), sequence = old.grantSequence + 1;
    if (!usableSeconds(seconds) || !Number.isSafeInteger(sequence) ||
        !Number.isFinite(old.balance + seconds) || !Number.isFinite(old.totalGranted + seconds))
      throw Error('在线补偿转换时长无效');
    const clock=WIS.Simulation.SettlementClock;
    const next = { ...old, balance: clock.add(old.balance,seconds), totalGranted: clock.add(old.totalGranted,seconds),
      grantSequence: sequence, lastConversion: 'conversion-' + sequence };
    state.core.runtime.compensation = next;
    return next;
  }
  WIS.Simulation.Compensation = Object.freeze({ fresh, normalize, get, grant, consume, withFactor,
    factor: () => productionFactor,
    eligibleAtEnqueue, usableSeconds, copyForRebirth: state => normalize(get(state)),
    incomeNames: Object.freeze({immortalPower:"仙灵力"}),
    policy, scale, heartMultiplier, heartFactor, incomeFactor, previewFactor, preview, previewProduction });
}(window.WIS));
