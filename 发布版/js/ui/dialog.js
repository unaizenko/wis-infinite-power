(function defineDialog(WIS) {
  "use strict";
  const entries = new Map();
  const watched = new WeakSet();
  function top() {
    let last = null;
    for (const dialog of entries.keys()) if (dialog.open) last = dialog;
    return last;
  }
  function finishClose(dialog) {
    const entry = entries.get(dialog);
    if (!entry || dialog.open) return;
    entries.delete(dialog);
    if (entry.overlay) {
      entry.overlay.remove();
      dialog.classList.remove("wis-dialog-fallback");
      dialog.style.removeProperty("--dialog-depth");
    }
    const focus = document.activeElement;
    if (!document.hidden && entry.focus?.isConnected &&
        (!focus || focus === document.body || dialog.contains(focus))) {
      entry.focus.focus({preventScroll: true});
    }
  }
  function close(dialog) {
    if (!dialog) return;
    const notify = typeof dialog.close !== "function" && dialog.hasAttribute("open");
    if (typeof dialog.close === "function" && dialog.open) dialog.close();
    else dialog.removeAttribute("open");
    finishClose(dialog);
    // Fallback dialogs also release captured files, timers and callbacks.
    if (notify) dialog.dispatchEvent(new Event("close"));
  }
  function open(dialog, focus = document.activeElement) {
    if (!dialog) throw new Error("窗口不存在");
    if (dialog.open) return;
    dialog.ownerDocument?.dispatchEvent(new Event("wis-dialog-opening"));
    if (typeof dialog.showModal === "function" && typeof dialog.close === "function") {
      if (!watched.has(dialog)) {
        dialog.addEventListener("close", () => finishClose(dialog));
        watched.add(dialog);
      }
      dialog.showModal();
      entries.set(dialog, {focus});
      return;
    }
    if (typeof dialog.open !== "boolean") Object.defineProperty(dialog, "open", {configurable:true, get(){return this.hasAttribute("open");}});
    const overlay = document.createElement("div");
    const depth = (entries.get(top())?.depth || 0) + 2;
    overlay.className = "wis-dialog-overlay";
    overlay.style.setProperty("--dialog-depth", depth);
    dialog.style.setProperty("--dialog-depth", depth);
    if (!dialog.hasAttribute("data-keep-backdrop")) overlay.addEventListener("click", () => close(dialog));
    document.body.append(overlay);
    entries.set(dialog, {overlay, focus, depth});
    dialog.classList.add("wis-dialog-fallback");
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("open", "");
    if (!dialog.hasAttribute("tabindex")) dialog.tabIndex = -1;
    (dialog.querySelector("button, input, select, textarea, [tabindex]") || dialog).focus();
  }
  document.addEventListener("keydown",event=>{
    const dialog=top();
    if(!dialog?.classList.contains("wis-dialog-fallback"))return;
    if(event.key==="Escape"){
      event.preventDefault();const cancel=new Event("cancel",{cancelable:true});
      if(dialog.dispatchEvent(cancel))close(dialog);
    } else if(event.key==="Tab"){
      const items=Array.from(dialog.querySelectorAll("button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea, [tabindex='0']")).filter(item=>!item.hidden&&item.getClientRects().length);
      if(!items.length){event.preventDefault();dialog.focus();return;}
      const first=items[0],last=items[items.length-1];
      if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
      else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
    }
  });
  function bindButtonConfirmation({enabled, needsConfirmation, checkAdmission, unavailable, captureApproval}) {
    const dialog = document.getElementById("button-confirmation-dialog");
    const message = document.getElementById("button-confirmation-message");
    let pending = null;
    let approved = null;

    function dismiss() {
      pending = null;
      if (dialog.open) close(dialog);
    }
    function describe(button) {
      const name = (button.getAttribute("aria-label") || button.textContent).trim();
      const item = button.closest("article, .settings-row, .fractal-row, .tree-upgrade, .infinity-details");
      const title = item?.querySelector("h2, h3, h4, strong")?.textContent.trim();
      const checked = button.getAttribute("aria-checked") ?? button.getAttribute("aria-pressed");
      if (checked !== null && title) return (checked === "true" ? "关闭" : "开启") + title;
      return title && title !== name ? title + " · " + name : name;
    }
    function intercept(event) {
      if (dialog.open) {
        if (!dialog.contains(event.target)) {
          if (event.type === "click" && event.target === entries.get(dialog)?.overlay) dismiss();
          event.preventDefault();
          event.stopImmediatePropagation();
        }
        return;
      }
      const button = event.target.closest?.("button");
      if (!button || !enabled() || button.disabled) return;
      if (event.type === "click" && approved === button) {
        approved = null;
        return;
      }
      if (!needsConfirmation(button)) return;
      if (event.type === "keydown" && event.key !== "Enter" && event.key !== " ") return;
      checkAdmission(event);
      if (event.defaultPrevented || event.cancelBubble) return;
      // Let the browser produce one click on release. Hold handlers must not
      // submit on pointerdown or begin repeating while confirmation is enabled.
      event.stopImmediatePropagation();
      if (event.type !== "click") return;
      event.preventDefault();
      pending = {button, label: describe(button), approve: captureApproval?.(button, event)};
      message.textContent = "执行“" + pending.label + "”吗？";
      open(dialog, button);
    }
    for (const type of ["pointerdown", "keydown", "click"]) document.addEventListener(type, intercept, true);
    document.getElementById("button-confirmation-cancel").addEventListener("click", dismiss);
    document.getElementById("button-confirmation-accept").addEventListener("click", () => {
      const request = pending;
      dismiss();
      if (!request) return;
      const {button, label} = request;
      if (!button.isConnected || button.disabled || !button.getClientRects().length || describe(button) !== label) {
        unavailable();
        return;
      }
      // Run through normal admission and current prices on the confirmation
      // gesture. Keeping this synchronous also preserves file-picker activation.
      if (request.approve && !request.approve.current()) return;
      approved = button;
      try {
        if (request.approve) request.approve.commit(() => button.click());
        else button.click();
      } finally { approved = null; }
    });
    dialog.addEventListener("cancel", event => { event.preventDefault(); dismiss(); });
    dialog.addEventListener("click", event => { if (event.target === dialog) dismiss(); });
    document.addEventListener("visibilitychange", () => { if (document.hidden) dismiss(); });
    window.addEventListener("pagehide", dismiss);
  }
  WIS.UI.Dialog=Object.freeze({open,close,top,bindButtonConfirmation});
}(window.WIS));
