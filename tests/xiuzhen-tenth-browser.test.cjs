'use strict';
const assert = require('node:assert/strict');
const {host, launch} = require('./startup-browser-helpers.cjs');
const {setup} = require('./d7-automation.test.cjs');

const start = 1800000000000;

function fixture() {
  const W = setup(), S = W.Core.State, B = W.Core.BigNum, A = W.Core.Amount;
  const X = W.Cultivation.Xiuzhen, I = W.Meta.Infinity, H = W.Meta.HighMultiverse;
  const s = S.fresh();
  s.cultivation.active = 'immortal';
  s.highestScaleIndex = 14;
  s.lastUpdateAt = start;
  s.totalElapsedSeconds = 600;
  Object.assign(s.unlockedAchievements, {powerOne:true, scale2:true, scale3:true, scale4:true, scale5:true});
  Object.assign(s.challengeCompletions, {mortalTransformation:1, yinVoidYangReal:1, heavenlyFiveDeclines:1});
  const x = X.get(s);
  Object.assign(x, {entered:true, realm:16, highestRealm:16});
  Object.assign(x.resources.nieForce, A.fieldParts('6e270'));
  Object.assign(x.resources.universeCoefficient, A.fieldParts('99000'));
  s.meta.highMultiverse = H.normalize({version:1, owner:'immortal', order:'9', amount:16});
  Object.assign(I.get(s), {points:B.BN('2e9'), unlocked:true, upgradesUnlocked:true});
  for (const id of ['C1','C2','C3','C4','C5','C6']) assert(I.purchase(s,id));
  Object.assign(I.get(s), A.fieldParts('1e9', 'points'));
  return JSON.stringify(W.Core.Save.envelope(s, false, {offlineRecoveryOverride:null}));
}

function transform(file, source) {
  return file === 'game.js'
    ? source.replace('  const UI = WIS.UI.App.create({session,', '  window.testSession = session;\n  const UI = WIS.UI.App.create({session,')
        .replace('  } = UI);', '  } = UI); window.testUI = UI;')
    : source;
}

function clickWhenReady(page, selector) {
  return page.waitForFunction(selector => {
    const button = document.querySelector(selector);
    if (!WIS.Game.canPerformSavedAction() || testSession.busy() || testSession.status().locked || !button || button.disabled) return false;
    button.click();
    return true;
  }, selector, {timeout:8000});
}

(async () => {
  const browser = await launch();
  try {
    for (const width of [1280, 390, 320]) {
      const {page, errors, url, close} = await host(browser, {raw:fixture(), width, transform, before:() => {
        window.boxTestTime = 1800000000000;
        Date.now = () => window.boxTestTime;
      }});
      try {
        await page.goto(url);
        await page.waitForFunction(() => WIS_BOOT.diagnostics().ready && testSession.active() && !testSession.busy() && !testSession.status().locked);
        await page.evaluate(() => {
          const $ = id => document.getElementById(id);
          window.goToRealms = () => {
            testUI.switchPage('cultivation');
            document.querySelector('[data-cultivation-page="realms"]').click();
            $('xiuzhen-realms').open = true;
          };
          goToRealms();
          if (!$('xiuzhen-realm-17').disabled || !$('xiuzhen-realm-17').textContent.includes('需要无限盒子')) throw Error('missing C8 gate');
          if ($('current-scale').textContent !== '高阶多元' || !$('infiniteBoxCoefficient-resource').hidden) throw Error('unearned box displayed');
          testUI.switchPage('upgrades');
          $('infinity-upgrades-tab').click();
          document.querySelector('#infinity-branches [data-branch="systems"]').click();
          document.querySelector('#infinity-tree [data-node="C8"]').click();
          if (!$('infinity-node-name').textContent.includes('无限盒子') || $('infinity-buy').disabled) throw Error('C8 selection');
        });
        await clickWhenReady(page, '#infinity-buy');
        await page.waitForFunction(() => WIS.Meta.Infinity.has(WIS.Core.Runtime.getState(), 'C8'));
        await page.evaluate(() => {
          const W = WIS, s = W.Core.Runtime.getState();
          if (W.Core.Amount.compare(W.Meta.Infinity.quantity(s), 0) !== 0) throw Error('C8 payment');
          goToRealms();
          const button = document.getElementById('xiuzhen-realm-17');
          if (button.disabled) throw Error('eligible breakthrough disabled');
        });
        await clickWhenReady(page, '#xiuzhen-realm-17');
        await page.waitForFunction(() => WIS.Cultivation.Xiuzhen.get(WIS.Core.Runtime.getState()).realm === 17);
        await page.evaluate(() => { window.boxTestTime += 300; });
        await page.waitForFunction(() => {
          const W = WIS, s = W.Core.Runtime.getState();
          return W.Core.Amount.compare(W.Cultivation.Xiuzhen.quantity(s, 'infiniteBoxCoefficient'), 0) > 0;
        });
        await page.evaluate(() => {
          const $ = id => document.getElementById(id);
          if ($('current-scale').textContent !== '无限盒子') throw Error('current scale');
          if ($('infiniteBoxCoefficient-resource').hidden || !$('highMultiverseCoefficient-resource').hidden) throw Error('box header priority');
          document.querySelector('[data-cultivation-page="abilities"]').click();
          $('xiuzhen-abilities').open = true;
          if (!$('xiuzhen-innate-infiniteBoxCoefficient').textContent.includes('自动解锁')) throw Error('free ability missing');
          const button = $('xiuzhen-buy-huangTian');
          if (button.disabled) throw Error('exact price disabled');
        });
        await clickWhenReady(page, '#xiuzhen-buy-huangTian');
        await page.waitForFunction(() => WIS.Cultivation.Xiuzhen.has(WIS.Core.Runtime.getState(), 'huangTian'));
        await page.evaluate(() => {
          const W = WIS, s = W.Core.Runtime.getState(), $ = id => document.getElementById(id);
          if (W.Core.Amount.compare(W.Cultivation.Xiuzhen.quantity(s, 'nieForce'), 0) !== 0) throw Error('exact Nie payment');
          if (!$('buy-huangTian-effect-preview').textContent.includes('^')) throw Error('Huang Tian exponent missing');
          testUI.switchPage('statistics');
          for (const [tab,prefix] of [['total','statistics-'],['current','statistics-current-']]) {
            $('statistics-' + tab + '-tab').click();
            if ($(prefix + 'highest-scale').textContent !== '无限盒子') throw Error(prefix + 'scale');
            if ($(prefix + 'highest-realm').textContent !== '修真道·第十步') throw Error(prefix + 'realm');
          }

          if (!W.Meta.Achievements.has(s, 'infiniteBox')) throw Error('box achievement was not committed');
          testUI.switchPage('achievements');
          testUI.render({forceGlobal:true, forcePage:true});
          const achievement = $('achievement-infiniteBox');
          const exponent = W.UI.Format.number(W.Meta.Achievements.infiniteBoxExponent(s), 4);
          if (!achievement?.textContent.includes('无限盒子') ||
              !achievement.querySelector('.achievement-reward strong')?.textContent.includes('^' + exponent)) {
            throw Error('box achievement or current exponent is missing');
          }
          if (document.documentElement.scrollWidth > innerWidth) throw Error('content overflow');
        });
        assert.deepEqual(errors, []);
        assert.deepEqual(await page.evaluate(() => WIS.Core.Save.diagnostics()), []);
        console.log('PASS C8, tenth breakthrough, actual online box income, exact Huang Tian, header and statistics at ' + width + 'px');
      } finally {
        await close();
      }
    }
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
