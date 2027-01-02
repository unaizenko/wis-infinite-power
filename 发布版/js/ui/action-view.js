(function defineActionView(WIS) {
  "use strict";
  const B = WIS.Core.BigNum;
  // Read published values only: never evaluate rules, pay, roll RNG or save.
  function nextManaRequirement(next, current) {
    if (next === undefined) return { status: "pending" };
    const amount = B.BN(next), stock = B.BN(current);
    if (!B.isFiniteBN(amount) || B.isNaNBN(amount) || !B.gt(amount, 0) ||
        !B.isFiniteBN(stock) || B.isNaNBN(stock) || B.lt(stock, 0)) return { status: "unavailable" };
    const distant = B.gt(stock, 0) && B.gt(B.sub(B.log10(amount), B.log10(stock)), 6);
    return { status: distant ? "distant" : "ready", amount };
  }
  function training({ enough, busy, waitingForHistory, previewGain, geneAvailable, guardedPower }) {
    if (busy && waitingForHistory) return { enabled: false, reasonCode: "busy", label: "等待在线结算…", reason: "已收到锻炼操作，点击前的在线时间结清后会自动执行。" };
    if (busy) return { enabled: false, reasonCode: "busy", label: "正在处理…", reason: "当前操作完成后即可继续。" };
    if (!enough) return { enabled: false, reasonCode: "need-j", label: "锻炼", reason: "至少需要 10 J。" };
    const quoted = previewGain != null && B.isFiniteBN(previewGain) && !B.isNaNBN(previewGain) && B.gte(previewGain, 0);
    const low = quoted && B.lt(previewGain, 1);
    // A cached estimate can be stale. Only the actual transaction decides whether to spend J.
    if (guardedPower && quoted && !low && B.gt(guardedPower, B.mul(previewGain, "1e" + WIS.Core.ResourcePrecision.places))) {
      return { enabled: true, reasonCode: "tiny-power", label: "锻炼", reason: "预估增幅极小。若实际无法提高战力，本次锻炼会保留 J。" };
    }
    const reason = geneAvailable
      ? "上次计算的收益不足 1 战力。可前往「科幻 → 基因」进行基因训练，不消耗 J。"
      : "上次计算的收益不足 1 战力；继续积累 J 后可再试。";
    return { enabled: true, reasonCode: null, label: "锻炼", reason: low ? reason : "" };
  }
  function previewFailure(error) {
    const code = typeof error?.code === "string" ? error.code : "preview-unavailable";
    const detail = typeof error?.message === "string" ? error.message : String(error || "");
    return { code, message: "暂时无法计算收益。", details: code + (detail ? "\n" + detail : "") };
  }
  function trainingFailure(error) {
    if (error?.savePhase || !["amount-unresolved","amount-formula-unresolved","rank-cost-unresolved","ledger-capacity"].includes(error?.code)) return null;
    return {message:"本次锻炼无法核算，已保留 J。可稍后重试或查看原因。",details:previewFailure(error).details};
  }
  WIS.UI.ActionView = Object.freeze({ nextManaRequirement, training, previewFailure, trainingFailure });
}(window.WIS));
