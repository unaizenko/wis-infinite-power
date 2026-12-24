(function defineUIFormat(WIS) {
  "use strict";
  const { BN:legacyBN, abs: absBN, div: divBN, gt, gte, isFiniteBN, isNaNBN, toNumber } = WIS.Core.BigNum;
  // Presentation is the only generic projection boundary for complete values.
  const displayValue=value=>WIS.Core.Amount?.isAmount(value)?WIS.Core.Amount.project(value):value;
  const BN=value=>legacyBN(displayValue(value));
  function formatCompact(value, divisor, suffix) {
    const scaled = toNumber(divBN(displayValue(value), displayValue(divisor)));
    const rounded = Math.abs(scaled) >= 999.995
      ? Math.sign(scaled) * 999.99
      : Number(scaled.toFixed(2));
    return `${rounded}${suffix}`;
  }

  function trimFixed(value, fractionDigits = 2) {
    return value.toFixed(fractionDigits).replace(/\.?0+$/, "");
  }

  // Display policy only: nine-digit scientific exponents use existing ee notation.
  const SCIENTIFIC_EXPONENT_DISPLAY_LIMIT = 1e8;
  function formatScientificParts(mantissa, exponent, sign = 1, fractionDigits = 2) {
    const scale = Math.pow(10, fractionDigits);
    let roundedMantissa = Math.round((mantissa + 1e-12) * scale) / scale;
    let adjustedExponent = Math.trunc(exponent);
    if (roundedMantissa >= 10) {
      roundedMantissa = 1;
      adjustedExponent += 1;
    }
    if (adjustedExponent >= SCIENTIFIC_EXPONENT_DISPLAY_LIMIT) {
      const magnitude = Math.log10(exponent + Math.log10(mantissa));
      return `${sign < 0 ? "-" : ""}ee${formatLayerMagnitude(magnitude)}`;
    }
    if (adjustedExponent <= -SCIENTIFIC_EXPONENT_DISPLAY_LIMIT) {
      const magnitude = Math.log10(-(exponent + Math.log10(mantissa)));
      return `${sign < 0 ? "-" : ""}e-e${formatLayerMagnitude(magnitude)}`;
    }
    return `${sign < 0 ? "-" : ""}${trimFixed(roundedMantissa, fractionDigits)}e${adjustedExponent}`;
  }

  function formatLayerMagnitude(magnitude) {
    if (!Number.isFinite(magnitude)) return "0";
    const sign = Math.sign(magnitude) || 1;
    const absolute = Math.abs(magnitude);
    if (absolute < 1e9) return `${sign < 0 ? "-" : ""}${trimFixed(absolute)}`;
    const exponent = Math.floor(Math.log10(absolute));
    return formatScientificParts(absolute / Math.pow(10, exponent), exponent, sign);
  }

  function formatLargeDecimal(decimal) {
    const sign = decimal.sign;
    const layer = Math.trunc(decimal.layer);
    const magnitude = decimal.mag;
    if (!Number.isFinite(sign) || !Number.isFinite(layer) || !Number.isFinite(magnitude)) return "0";
    if (layer <= 1) {
      const exponent = layer === 0
        ? Math.floor(Math.log10(magnitude))
        : Math.floor(magnitude);
      const mantissa = layer === 0
        ? magnitude / Math.pow(10, exponent)
        : Math.pow(10, magnitude - exponent);
      return formatScientificParts(mantissa, exponent, sign);
    }
    if (magnitude < 0) {
      const exponentLayer = layer - 1;
      const prefix = exponentLayer <= 5 ? "e".repeat(exponentLayer) : `(e^${exponentLayer})`;
      return `${sign < 0 ? "-" : ""}e-${prefix}${formatLayerMagnitude(-magnitude)}`;
    }
    const layerPrefix = layer <= 5 ? "e".repeat(layer) : `(e^${layer})`;
    return `${sign < 0 ? "-" : ""}${layerPrefix}${formatLayerMagnitude(magnitude)}`;
  }

  // Reuse locale rules across paints, without retaining any balances.
  const fractionalFormats=new Map();
  function formatNumber(value, maximumFractionDigits = 2) {
    const decimal = BN(value);
    if (!isFiniteBN(decimal) || isNaNBN(decimal)) return "0";
    if (decimal.layer > 0 && decimal.mag < 0) return formatLargeDecimal(decimal);
    if (gte(absBN(decimal), 1e9)) return formatLargeDecimal(decimal);
    const number = decimal.toNumber();
    const absolute = Math.abs(number);
    if (absolute >= 1e6) return formatCompact(number, 1e6, "M");
    if (absolute >= 1e3) return formatCompact(number, 1e3, "k");
    if (maximumFractionDigits === 0 || Number.isInteger(number)) {
      // Below 1000 the original zh-CN integer has no grouping. Preserve
      // negative zero, and let locale formatting handle the 999.5 carry.
      const rounded = Math.round(number);
      if (Math.abs(rounded) < 1000) return Object.is(rounded, -0) ? "-0" : String(rounded);
      return rounded.toLocaleString("zh-CN");
    }
    if(!Number.isInteger(maximumFractionDigits)||maximumFractionDigits<0||maximumFractionDigits>20||
       typeof Intl==="undefined"||!Intl.NumberFormat){
      return number.toLocaleString("zh-CN",{minimumFractionDigits:0,maximumFractionDigits});
    }
    // A short decimal already within precision needs no locale rounding.
    // Exponential notation and every rounding case keep the same formatter.
    if (absolute >= 1e-6) {
      const text = String(number);
      const dot = text.indexOf(".");
      if (dot >= 0 && text.length - dot - 1 <= maximumFractionDigits) return text;
    }
    let formatter=fractionalFormats.get(maximumFractionDigits);
    if(!formatter){
      formatter=new Intl.NumberFormat("zh-CN",{minimumFractionDigits:0,maximumFractionDigits});
      fractionalFormats.set(maximumFractionDigits,formatter);
    }
    return formatter.format(number);
  }

  // Use the card's notation for both sides of a link. Keep signed amounts
  // visible when the chosen precision would print a non-zero value as zero.
  function formatReadout(value, show = formatNumber) {
    const text = show(value);
    if (text !== "0" && text !== "-0") return text;
    const n = BN(value);
    if (!isFiniteBN(n) || !n.sign) return "0";
    return (n.sign < 0 ? "-" : "") + scientificMultiplier(absBN(n));
  }

  // Whole-unit targets and refunds keep the same suffixes without moving
  // the boundary. For example, the A-tier target must stay at exactly 15.625k.
  function formatCount(value) {
    if (Number.isSafeInteger(value) && value >= 1e3 && value < 1e9)
      return value < 1e6 ? (value / 1e3) + "k" : (value / 1e6) + "M";
    return formatReadout(value);
  }

  // Individual martial and device cards use three fractional places.
  const systemNumber = value => formatNumber(value, 3);
  const systemValue = value => formatReadout(value, systemNumber);

  function formatSmallMultiplier(value, maximumFractionDigits = 5) {
    const decimal = BN(value);
    if (!isFiniteBN(decimal) || isNaNBN(decimal)) return "0";
    const absolute = absBN(decimal);
    if (!gt(absolute, 0)) return "0";
    return gte(absolute, "1e-4")
      ? formatNumber(decimal, maximumFractionDigits)
      : formatLargeDecimal(decimal);
  }

  // Multiplier-only display; ordinary resources and costs keep k/M.
  function scientificMultiplier(value) {
    const decimal = WIS.Core.BigNum.parseFinite(displayValue(value));
    if (!decimal || decimal.lt(0)) return "—";
    if (decimal.eq(0) || decimal.eq(1)) return decimal.toString();
    if (decimal.layer >= 2 && decimal.mag < 0) return formatLargeDecimal(decimal);
    if (decimal.layer >= 2) {
      const prefix = decimal.layer <= 5 ? "e".repeat(decimal.layer) : `(e^${decimal.layer})`;
      return prefix + formatLayerMagnitude(decimal.mag);
    }
    let exponent = decimal.layer === 0 ? Math.floor(Math.log10(decimal.mag)) : Math.floor(decimal.mag);
    const mantissa = decimal.layer === 0 ? decimal.mag / Math.pow(10, exponent) : Math.pow(10, decimal.mag - exponent);
    return formatScientificParts(mantissa, exponent, 1, 3);
  }

  function formatContractRemaining(seconds) {
    const left=Math.max(0,Math.ceil(seconds)), hours=Math.floor(left/3600), minutes=Math.floor(left%3600/60);
    return (hours?hours+'小时':'')+(hours||minutes?minutes+'分':'')+left%60+'秒（现实时间）';
  }
  function formatGameRemaining(seconds) {
    const {secondsPerDay,secondsPerHour}=WIS.Core.Config.calendar;
    const left=Math.max(0, Math.ceil(seconds));
    const days=Math.floor(left/secondsPerDay), hours=Math.floor(left%secondsPerDay/secondsPerHour);
    return (days?days+'天':'')+(hours||days?hours+'小时':'')+left%secondsPerHour+'分钟（游戏时间）';
  }
  function formatGameCalendar(totalSeconds) {
    const {hoursPerDay,secondsPerHour}=WIS.Core.Config.calendar;
    const totalMinutes = Math.max(0, Math.floor(totalSeconds));
    let totalHours = Math.floor(totalMinutes / secondsPerHour);
    const hoursPerMonth = hoursPerDay * 30;
    const hoursPerYear = hoursPerMonth * 12;
    const years = Math.floor(totalHours / hoursPerYear);
    totalHours %= hoursPerYear;
    const months = Math.floor(totalHours / hoursPerMonth);
    totalHours %= hoursPerMonth;
    const days = Math.floor(totalHours / hoursPerDay);
    const hours = totalHours % hoursPerDay;
    const parts = [];
    if (years > 0) parts.push(`${formatNumber(years, 0)}年`);
    if (months > 0 || years > 0) parts.push(`${months}月`);
    if (days > 0 || months > 0 || years > 0) parts.push(`${days}日`);
    if (hours > 0 || parts.length > 0) parts.push(`${hours}小时`);
    parts.push(`${totalMinutes % 60}分钟`);
    return parts.join("");
  }

  function formatElapsedTime(totalSeconds) {
    const seconds = Math.max(0, Math.floor(totalSeconds));
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor(seconds % 86400 / 3600);
    const minutes = Math.floor(seconds % 3600 / 60);
    const remainingSeconds = seconds % 60;
    if (days > 0) return `${days}天${hours}小时`;
    if (hours > 0) return `${hours}小时${minutes}分钟`;
    if (minutes > 0) return `${minutes}分钟${remainingSeconds}秒`;
    return `${remainingSeconds}秒`;
  }

  function formatMultiplierGroups(groups, multiplierEffectValue) {
    return Object.entries(groups).map(([groupName, effects]) => `${groupName}：${effects.map((effect, index) => {
      const effectName = typeof effect === "object" && effect !== null ? effect.name : `乘区${index + 1}`;
      return `${effectName} ×${formatNumber(multiplierEffectValue(effect), 2)}`;
    }).join("、")}`).join("；");
  }

  function progressPercentage(n) {
    const percent = n * 100;
    if (percent > 0 && percent < .1) return "小于0.1%";
    if (percent < 100 && Number(percent.toFixed(1)) === 100) return "大于99.9%";
    return percent.toFixed(1) + "%";
  }

  // Rank presentation shares scientific notation across G and TREE; residual words remain visible.
  function formatRankNumber(value){
    return gte(absBN(BN(value)),1000)?scientificMultiplier(value):formatNumber(value,0);
  }
  function formatRank(value){
    const R=WIS.Core.Rank,L=WIS.Core.SignedLedger;
    if(!R)return formatRankNumber(value);
    const rank=R.read(value);if(typeof rank==='number')return formatRankNumber(rank);
    const words=R.difference(rank,0);if(!words.length)return '0';
    return words.map((word,index)=>{
      const negative=word.startsWith('-'),raw=negative?word.slice(1):word,m=/^(.*)\*([1-9]\d*)$/.exec(raw),decimal=/^(\d+)e([+-]?\d+)$/.exec(raw);
      let text;if(m)text=formatRankNumber(L.project(m[2]))+' × '+formatRankNumber(L.project(m[1]));
      else if(decimal&&decimal[1]!=='1'&&L.project(raw).eq(L.project('1e'+decimal[2])))text=formatRankNumber(L.project(decimal[1]))+' × '+formatRankNumber(L.project('1e'+decimal[2]));
      else text=formatRankNumber(L.project(raw));
      return (index?negative?' − ':' + ':negative?'−':'')+text;
    }).join('');
  }

  // A positive stock must not disappear when precision switches at a threshold.
  // Presentation only: no rounding is written back to the quantity or save.
  function formatQuantity(value, digits = 2) {
    const n=BN(value),magnitude=absBN(n);
    return gt(magnitude,0)&&!gte(magnitude,BN('1e-'+digits))
      ? scientificMultiplier(n) : formatNumber(n,digits);
  }
  const formatCost = (value) => formatNumber(WIS.Core.Amount?.enabled()?WIS.Core.Amount.project(WIS.Core.Amount.price(value)):value, 0);
  WIS.UI.Format = Object.freeze({
    elapsedTime: formatElapsedTime, gameCalendar: formatGameCalendar, gameRemaining: formatGameRemaining, contractRemaining: formatContractRemaining, multiplierGroups: formatMultiplierGroups, progressPercentage,
    compact: formatCompact,
    number: formatNumber, readout: formatReadout, count: formatCount, systemValue, quantity: formatQuantity, rank: formatRank,
    cost: formatCost,
    scientificMultiplier, smallMultiplier: formatSmallMultiplier
  });

}(window.WIS));
