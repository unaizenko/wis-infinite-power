(function bootstrapWISNamespace(global) {
  "use strict";

  const WIS = global.WIS = global.WIS || {};
  WIS.Core = WIS.Core || {};
  WIS.Power = WIS.Power || {};
  WIS.Cultivation = WIS.Cultivation || {};
  WIS.Meta = WIS.Meta || {};
  WIS.UI = WIS.UI || {};
  // Long-lived views and the production session see a stream of one-off
  // economic values. Keep fewer historical literals than batch validation.
  WIS.Core.foregroundNumericCaches = typeof global.importScripts === "function"
    ? global.name === "wis-session" : global.document?.defaultView === global;
  // The installed Android page and its long-lived worker share a small
  // literal budget. No user-agent or worker name can change the arithmetic.
  WIS.Core.smallNumericCaches = (typeof global.importScripts === "function" &&
    (global.name === "wis-pure-math" || global.name === "wis-mirror-check")) ||
    (WIS.Core.foregroundNumericCaches && /;\s*wv\b/.test(global.navigator?.userAgent || ""));
  const rawBuild = global.WIS_BUILD && typeof global.WIS_BUILD === "object"
    ? global.WIS_BUILD
    : {};
  WIS.Core.Build = Object.freeze({
    buildId: typeof rawBuild.id === "string" ? rawBuild.id : "",
    mode: rawBuild.mode === "development" ? "development" : "release",
    appUpdateManifestUrl: typeof rawBuild.appUpdateManifestUrl === "string" ? rawBuild.appUpdateManifestUrl : "",
    enableSpeedControls: rawBuild.enableSpeedControls === true,
    enableFormulaDetails: rawBuild.enableFormulaDetails === true
  });
  // 仅存在于运行时的单 tick 快照；不进入 state，因此不会改变存档格式。
  WIS.tmp = WIS.tmp || {
    tick: 0,
    rates: {
      joulesPerSecond: 0,
      powerPerSecond: 0,
      manaPerSecond: 0,
      immortalPowerPerSecond: 0,
      passiveTreasureManaPerSecond: 0,
      automaticExplorationManaPerSecond: 0
    }
  };
}(window));
