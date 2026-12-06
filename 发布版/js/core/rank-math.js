(function (WIS) {
  "use strict";
  // Local exact exponent factors, not a global symbolic resource evaluator.
  // Admitted with rank consumers and immutable Schema74 save bases.
  const B = WIS.Core.BigNum, L = WIS.Core.SignedLedger, R = WIS.Core.Rank;
  const MAX_DIGITS = 2048;
  const abs = n => n < 0n ? -n : n;
  const fail = message => { throw Object.assign(new Error(message), { code: "rank-cost-unresolved" }); };
  const gcd = (a, b) => { a = abs(a); b = abs(b); while (b) { const t = a % b; a = b; b = t; } return a; };
  function checked(n) {
    if (abs(n).toString().length > MAX_DIGITS) fail("局部阶位幂超过精确容量");
    return n;
  }
  function fraction(n, d) {
    if (d <= 0n) fail("局部阶位幂分母无效");
    const g = gcd(n, d);
    return { n: checked(n / g), d: checked(d / g) };
  }
  function product(a, b) {
    const g = gcd(a.n, b.d), h = gcd(b.n, a.d);
    return fraction((a.n / g) * (b.n / h), (a.d / h) * (b.d / g));
  }
  function parseBase(base) {
    const parsed = B.parseFinite(base), text = typeof base === "string" ? base.trim() : String(base);
    if (!parsed || parsed.lte(0) || text.length > MAX_DIGITS) fail("局部阶位幂底数必须是有限正十进制数");
    const m = /^\+?(\d+)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(text);
    if (!m) fail("局部阶位幂底数格式未认证");
    const n = BigInt(m[1] + (m[2] || "")), e = BigInt(m[3] || 0) - BigInt((m[2] || "").length);
    if (abs(e) > BigInt(MAX_DIGITS)) fail("局部阶位幂底数超过容量");
    return e >= 0n ? fraction(n * 10n ** e, 1n) : fraction(n, 10n ** -e);
  }
  function denseInteger(words) {
    let total = 0n;
    for (const raw of words) {
      const m = /^(-?\d+)e([+-]?\d+)$/.exec(raw);
      if (!m) fail("局部阶位差尚未取得精确整数表达");
      const e = BigInt(m[2]);
      if (e < 0n || e + BigInt(m[1].replace("-", "").length) > BigInt(MAX_DIGITS)) fail("局部阶位差超过容量");
      total = checked(total + BigInt(m[1]) * 10n ** e);
    }
    return total;
  }
  function signedInteger(words) {
    // R.add requires a nonnegative total; validate signed deltas through two
    // nonnegative accumulators, then cancel before any dense expansion.
    if (!Array.isArray(words) || words.length > R.limits.terms) fail("局部阶位差格式无效");
    const positive = [], negative = [];
    for (const word of words) {
      if (typeof word !== "string") fail("局部阶位差整数项无效");
      if (word.startsWith("-")) negative.push(word.slice(1)); else positive.push(word);
    }
    const p = R.add(0, positive), n = R.add(0, negative);
    return denseInteger(R.difference(p, n));
  }
  function power(base, k) {
    let { n, d } = base;
    if (k < 0n) { [n, d] = [d, n]; k = -k; }
    if (k === 0n || n === d) return { n: 1n, d: 1n };
    const bits = Math.max(n.toString(2).length, d.toString(2).length);
    if (k > BigInt(MAX_DIGITS * 4) / BigInt(bits)) fail("局部阶位幂证明超过容量");
    return fraction(checked(n ** k), checked(d ** k));
  }
  function guarded(fn) {
    try { return fn(); } catch (error) {
      if (error.code === "rank-cost-unresolved") throw error;
      if (error instanceof L.LedgerError || error instanceof R.RankError) fail(error.message);
      throw error;
    }
  }
  const view = value => B.div(L.project(String(value.n)), L.project(String(value.d)));
  const exactPower = (base, deltaWords) => guarded(() => {
    const value = power(parseBase(base), signedInteger(deltaWords));
    return { numerator: String(value.n), denominator: String(value.d) };
  });
  const relativePower = (base, from, to) => guarded(() => view(power(parseBase(base), denseInteger(R.difference(to, from)))));
  const withAnchors = (constants, local) => B.mul(WIS.Core.StableProductQuotient.evaluate(...constants), local);
  function projectTowerPowers(groups, constants) {
    let atom, coefficient = { n: 1n, d: 1n };
    const residual = new Map();
    for (const [key, { base, delta }] of groups) {
      const rest = [];
      for (const word of delta) {
        const negative = word.startsWith("-"), unsigned = negative ? word.slice(1) : word;
        // Exact ee integer powers of ten may have been normalized into 1e100...0.
        const sparse = /^(\d+)e(10{20,})$/.exec(unsigned);
        const counted = /^([e(][^*]*)(?:\*(\d+))?$/.exec(unsigned);
        const tower = sparse ? B.Decimal.fromComponents_noNormalize(1, 2, sparse[2].length - 1)
          : counted ? B.parseFinite(counted[1]) : null;
        if (!tower || tower.layer < 2 || tower.layer === 2 && tower.mag < 20 || tower.mag < 15) {
          rest.push(word);
          continue;
        }
        if (tower.layer >= Number.MAX_SAFE_INTEGER || atom && !tower.eq(atom)) return null;
        atom = tower;
        const count = BigInt(sparse ? sparse[1] : counted[2] || 1);
        coefficient = product(coefficient, power(base, negative ? -count : count));
      }
      residual.set(key, { base, delta: rest });
    }
    if (!atom) return null;
    for (const { delta } of residual.values()) denseInteger(delta);
    // A represented anchor with the same coordinate is exactly 10^T or
    // 10^-T. Fold it into the rational base before rounding either side.
    const remaining = constants.map((side, index) => side.filter(value => {
      if (value.layer !== atom.layer + 1 || Math.abs(value.mag) !== atom.mag) return true;
      const inverse = (value.mag < 0) !== (index === 1);
      coefficient = product(coefficient, inverse ? { n: 1n, d: 10n } : { n: 10n, d: 1n });
      return false;
    }));
    // log10(product) = T * log10(coefficient) + residual. The admitted
    // rationals and dense exponents have <= 2048 digits, hence for c != 1
    // its magnitude is between T / 10^2052 and T * 10^2052. At layer two
    // log10(T) >= 1e20, so the final coordinate moves by < 1e-16 (less
    // than half one binary64 ulp at 20). Higher layers contract even more.
    if (coefficient.n === coefficient.d) return projectLocalPowers(residual, remaining);
    return withAnchors(remaining, B.Decimal.fromComponents_noNormalize(1, atom.layer + 1,
      coefficient.n > coefficient.d ? atom.mag : -atom.mag));
  }
  function projectLocalPowers(groups, constants) {
    const keys = [...groups.keys()].sort();
    try {
      let local = { n: 1n, d: 1n };
      for (const key of keys) {
        const { base, delta } = groups.get(key);
        local = product(local, power(base, denseInteger(delta)));
      }
      return withAnchors(constants, view(local));
    } catch (error) {
      const exact = WIS.Core.RankExact, q = WIS.Core.RankBudget?.Q;
      if (error.code !== "rank-cost-unresolved" || !exact || !q) throw error;
      // Equal bases have already cancelled across both sides. Certify the
      // remaining product as a whole if the dense fraction is too large.
      let tower;
      try { tower = projectTowerPowers(groups, constants); }
      catch (proof) { if (proof.code !== "rank-cost-unresolved") throw proof; }
      if (tower) return tower;
      let value = q.decimal(1);
      for (const key of keys) {
        const { base, delta } = groups.get(key);
        const factor = exact.rankPower(q.fraction(base.n, base.d), delta);
        value = q.multiply(value, factor);
      }
      return withAnchors(constants, exact.project(value));
    }
  }
  function evaluatePowerRatio(numerators, denominators) {
    return guarded(() => {
      if (!Array.isArray(numerators) || !Array.isArray(denominators) || numerators.length + denominators.length > R.limits.terms) fail("阶位因子数量或格式无效");
      const constants = [[], []], groups = new Map();
      for (const [side, factors] of [[0, numerators], [1, denominators]]) for (const factor of factors) {
        if (factor && typeof factor === "object" && !B.isDecimal(factor)) {
          const keys = ["base", "rank", "origin", "anchor"];
          if (keys.some(k => !Object.prototype.hasOwnProperty.call(factor, k)) || Object.keys(factor).some(k => !keys.includes(k))) fail("阶位幂因子字段无效");
          const base = parseBase(factor.base), anchor = B.parseFinite(factor.anchor), key = String(base.n) + "/" + String(base.d);
          if (!anchor || anchor.lte(0)) fail("阶位幂原单位必须为有限正数");
          constants[side].push(anchor);
          let delta = R.difference(factor.rank, factor.origin);
          if (side) delta = L.negate(delta);
          const previous = groups.get(key);
          groups.set(key, { base, delta: L.strict.add(previous ? previous.delta : [], delta) });
        } else {
          const value = B.parseFinite(factor);
          if (!value || value.lt(0) || (side && value.eq(0))) fail("阶位比值常数无效");
          constants[side].push(value);
        }
      }
      // Apply the same canonical rational local factor after the authoritative
      // represented anchors have been normalized. Never subtract huge logs.
      return projectLocalPowers(groups, constants);
    });
  }
  WIS.Core.RankMath = Object.freeze({ integerDifference:(from,to)=>guarded(()=>String(denseInteger(R.difference(to,from)))), exactPower, relativePower, evaluatePowerRatio,
    limits: Object.freeze({ digits: MAX_DIGITS, factors: R.limits.terms }) });
}(window.WIS));
