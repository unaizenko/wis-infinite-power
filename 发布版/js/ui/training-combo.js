(function defineTrainingCombo(WIS) {
  "use strict";

  function bind({train, practice, owner, available, practiceOwnerAvailable, earned, confirmationEnabled, submit, failure}) {
    const rules = WIS.Meta.Achievements;
    let epoch = {}, practiceArmed = false, times = [], pending = false;
    let pointer = null, keyboard = null;
    const clickGestures = new WeakMap();
    const surface = train.parentElement;
    const targetButton = node => node === surface ? train : node;
    const relevant = button => button === train || button === practice;
    const pressKey = key => key === "Enter" || key === " ";
    const valid = g => g && g.epoch === epoch && g.owner === owner() && available() && !earned();
    const repeatDelayMs = 420; // Same initial delay as a held economic action.

    function render() {
      const hidden = earned();
      if (practice.hidden !== hidden) practice.hidden = hidden;
      const focusable = train.disabled && !hidden && !confirmationEnabled();
      if (surface.tabIndex !== (focusable ? 0 : -1)) surface.tabIndex = focusable ? 0 : -1;
      if (focusable && !surface.hasAttribute("role")) {
        surface.setAttribute("role", "button");
        surface.setAttribute("aria-label", "锻炼连击（当前无收益）");
      } else if (!focusable && surface.hasAttribute("role")) {
        surface.removeAttribute("role"); surface.removeAttribute("aria-label");
      }
      const label = practiceArmed ? "点击练习（2 秒内 5 次）" : "练习闪电五连鞭（不消耗 J）";
      if (practice.textContent !== label) practice.textContent = label;
      if (practice.dataset && practice.dataset.armed !== String(practiceArmed)) practice.dataset.armed = String(practiceArmed);
    }
    function reset() {
      epoch = {}; times = []; pending = false; practiceArmed = false;
      pointer = null; keyboard = null;
      render();
    }
    function count(g) {
      if (!valid(g) || !g.countable || g.counted || !g.released || !g.approved || pending) return;
      g.counted = true;
      if (times.length && g.at < times[times.length - 1]) times = [];
      times = times.filter(t => g.at - t <= rules.trainingWindowMs);
      times.push(g.at);
      if (!rules.isTrainingCombo(times)) return;
      const evidence = times;
      times = []; pending = true;
      // submit captures this slot synchronously. No delayed callback may submit to a replacement.
      Promise.resolve(submit(evidence, g.owner)).catch(error => {
        if (g.epoch === epoch && g.owner === owner()) failure(error);
      }).finally(() => { if (g.epoch === epoch && g.owner === owner()) pending = false; });
    }
    function begin(button, event) {
      return { button, at: event.timeStamp, epoch, owner: owner(),
        countable: (button === train || practiceArmed) && available(),
        approved: button === practice || !confirmationEnabled(), released: false, counted: false };
    }
    function release(g, event) {
      if (!g || g.released) return;
      g.released = true;
      if (event.timeStamp - g.at >= repeatDelayMs) g.countable = false;
      count(g);
    }

    // Observe the physical gesture before the action disables its button or the
    // confirmation dialog captures it. An economic hold never generates extra inputs.
    window.addEventListener("pointerdown", event => {
      const button = targetButton(event.target);
      if (!event.isTrusted || !relevant(button) || event.button !== 0 || !event.isPrimary) return;
      pointer = begin(button, event);
      pointer.id = event.pointerId;
    }, true);
    window.addEventListener("pointerup", event => {
      if (pointer?.id !== event.pointerId || pointer.released) return;
      const bounds = (pointer.button === train ? surface : practice).getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX >= bounds.right || event.clientY < bounds.top || event.clientY >= bounds.bottom) pointer.countable = false;
      release(pointer, event);
    }, true);
    window.addEventListener("pointercancel", event => {
      if (pointer?.id === event.pointerId) pointer = null;
    }, true);
    window.addEventListener("keydown", event => {
      const button = targetButton(event.target);
      if (!event.isTrusted || !relevant(button) || !pressKey(event.key)) return;
      if (event.repeat) { event.preventDefault(); return; }
      keyboard = begin(button, event);
      if (event.target === surface) event.preventDefault();
      keyboard.key = event.key;
    }, true);
    window.addEventListener("keyup", event => {
      if (keyboard?.key === event.key) release(keyboard, event);
    }, true);
    window.addEventListener("click", event => {
      const button = targetButton(event.target);
      if (!event.isTrusted || !relevant(button)) return;
      const pointing = event.detail > 0 || !!event.pointerType;
      let g = pointing ? pointer : keyboard;
      if (g?.button !== button || g.clicked) g = null;
      // Native assistive activation can produce a click without a pointer or key pair.
      if (!g && !pointing) { g = begin(button, event); g.released = true; }
      if (!g) return;
      g.clicked = true;
      clickGestures.set(event, g);
      count(g);
    }, true);
    function armPractice() {
      if (earned() || practiceArmed) return;
      practiceArmed = true; render();
    }
    practice.addEventListener("click", () => { if (available()) armPractice(); });
    document.addEventListener("visibilitychange", () => { if (document.hidden) reset(); });
    window.addEventListener("blur", () => { pointer = null; keyboard = null; });
    render();
    return {
      render, reset, isArmed: () => practiceArmed,
      approval(button, event) {
        if (!relevant(button)) return null;
        const g = clickGestures.get(event), openedEpoch = epoch, openedOwner = owner();
        return {
          current: () => epoch === openedEpoch && owner() === openedOwner &&
            (button === practice ? practiceOwnerAvailable() : available()),
          commit(replay) {
            // Arming is consent for this owner. The five physical inputs still require admission.
            if (button === practice) { armPractice(); return; }
            replay();
            if (g) { g.approved = true; count(g); }
          }
        };
      }
    };
  }
  WIS.UI.TrainingCombo = Object.freeze({bind});
}(window.WIS));
