(function bootstrapWISNamespace(global) {
  "use strict";

  const WIS = global.WIS = global.WIS || {};
  WIS.Core = WIS.Core || {};
  WIS.Power = WIS.Power || {};
  WIS.Cultivation = WIS.Cultivation || {};
  WIS.Meta = WIS.Meta || {};
  WIS.UI = WIS.UI || {};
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
