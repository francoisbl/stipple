const focusable = 'button:not(:disabled), a[href], input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), summary, [tabindex="0"]';
const available = (elements) => [...elements].filter((element) => !element.hidden && element.getClientRects().length);

/** Native button choices retain Tab/Space/Enter and announce their active state. */
function installPressedGroup(root, label) {
  root.setAttribute("role", "group");
  root.setAttribute("aria-label", label);
  const sync = (button) => {
    if (button.matches("button")) button.setAttribute("aria-pressed", String(button.classList.contains("active")));
  };
  root.querySelectorAll("button").forEach(sync);
  // The editor already renders active classes, including on replacement motif
  // buttons. Observe only those classes/insertions; ARIA writes cannot loop.
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === "attributes") sync(record.target);
      else for (const node of record.addedNodes) if (node instanceof Element) {
        sync(node);
        node.querySelectorAll("button").forEach(sync);
      }
    }
  });
  observer.observe(root, { attributes: true, attributeFilter: ["class"], childList: true, subtree: true });
  root.addEventListener("keydown", (event) => {
    const buttons = available(root.querySelectorAll("button:not(:disabled)"));
    const index = buttons.indexOf(event.target);
    const next = navigationIndex(event.key, index, buttons.length);
    if (index < 0 || next === null) return;
    event.preventDefault();
    buttons[next].focus();
    buttons[next].click();
  });
  return observer;
}

export function navigationIndex(key, index, length) {
  if (!length || index < 0) return null;
  if (key === "Home") return 0;
  if (key === "End") return length - 1;
  if (key === "ArrowLeft" || key === "ArrowUp") return (index + length - 1) % length;
  if (key === "ArrowRight" || key === "ArrowDown") return (index + 1) % length;
  return null;
}

function installTabs(root) {
  root.addEventListener("keydown", (event) => {
    // Horizontal tabs leave Up/Down available for scrolling.
    if (["ArrowUp", "ArrowDown"].includes(event.key)) return;
    const tabs = available(root.querySelectorAll('[role="tab"]:not(:disabled)'));
    const next = navigationIndex(event.key, tabs.indexOf(event.target), tabs.length);
    if (next === null) return;
    event.preventDefault();
    tabs[next].focus();
    tabs[next].click();
  });
}

/** Non-modal popovers: enter on open, Escape/exit returns control naturally. */
export function installPopover(trigger, popover) {
  trigger.setAttribute("aria-controls", popover.id);
  const isMenu = popover.getAttribute("role") === "menu";
  let pointerFocusTransition = false;
  const markPointerFocusTransition = () => {
    // Safari focuses an ancestor container for some native button clicks.
    // Its default mousedown focus change must not remove the clicked action.
    pointerFocusTransition = true;
    setTimeout(() => { pointerFocusTransition = false; }, 0);
  };
  popover.addEventListener("mousedown", markPointerFocusTransition, true);
  trigger.addEventListener("mousedown", markPointerFocusTransition, true);
  const items = () => available(popover.querySelectorAll(isMenu ? '[role^="menuitem"]:not(:disabled)' : focusable));
  const close = () => { popover.hidden = true; };
  const sync = () => {
    const open = !popover.hidden;
    trigger.setAttribute("aria-expanded", String(open));
    if (open) {
      const options = items();
      const first = options.find((item) => item.getAttribute("aria-checked") === "true") ?? options[0];
      if (isMenu) options.forEach((item) => { item.tabIndex = item === first ? 0 : -1; });
      first?.focus();
    } else {
      trigger.classList.remove("active", "open");
      if (popover.contains(document.activeElement)) trigger.focus();
    }
  };
  const observer = new MutationObserver(sync);
  observer.observe(popover, { attributes: true, attributeFilter: ["hidden"] });
  popover.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (isMenu) {
      const options = items();
      const next = navigationIndex(event.key, options.indexOf(document.activeElement), options.length);
      if (next !== null) {
        event.preventDefault();
        options.forEach((item, index) => { item.tabIndex = index === next ? 0 : -1; });
        options[next].focus();
      }
    }
  });
  trigger.addEventListener("keydown", (event) => {
    if (!isMenu || !["ArrowDown", "ArrowUp"].includes(event.key)) return;
    event.preventDefault();
    if (popover.hidden) trigger.click();
    queueMicrotask(() => {
      const options = items();
      const next = event.key === "ArrowUp" ? options.at(-1) : options[0];
      options.forEach((item) => { item.tabIndex = item === next ? 0 : -1; });
      next?.focus();
    });
  });
  const closeOnExit = (event) => {
    // WebKit can blur a focused button to body on pointer-down, with no
    // related target, before delivering the action's click. Keep it open for
    // that ambiguous transition; outside clicks and Escape close it explicitly.
    if (pointerFocusTransition || !event.relatedTarget || popover.contains(event.relatedTarget) || event.relatedTarget === trigger) return;
    // A native Tab transition can temporarily put focus on body between its
    // focusout/focusin events. Wait for the full transition before closing.
    setTimeout(() => {
      if (!popover.hidden && document.hasFocus() && !popover.contains(document.activeElement) && document.activeElement !== trigger) close();
    }, 0);
  };
  popover.addEventListener("focusout", closeOnExit);
  trigger.addEventListener("focusout", closeOnExit);
  return observer;
}

/** Keep keyboard focus when a legend or motif list is rebuilt after an edit. */
export function preserveRenderedFocus(container) {
  const active = document.activeElement;
  if (!container.contains(active)) return () => {};
  const sample = active.dataset.svgSample;
  const feature = active.closest("[data-feature]")?.dataset.feature;
  const transfer = active.classList.contains("legend-style-transfer-trigger");
  return () => {
    const candidates = container.querySelectorAll("button");
    const replacement = [...candidates].find((button) => sample !== undefined
      ? button.dataset.svgSample === sample
      : button.closest("[data-feature]")?.dataset.feature === feature &&
        button.classList.contains("legend-style-transfer-trigger") === transfer);
    replacement?.focus({ preventScroll: true });
  };
}

export function motionDuration(duration) {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : duration;
}

export function installAccessibility() {
  const groups = [
    ["#designContextTabs", "Design context"], ["#toolTabs", "Style sections"],
    [".pattern-family-grid", "Pattern family"], ["[data-pattern-subtypes=lines] .pattern-subtype-grid", "Line style"],
    ["[data-pattern-subtypes=marks] .pattern-subtype-grid", "Mark shape"], ["#motifGrid", "Motifs"],
    ["#sequenceSchemePicker", "Class scheme"], ["#sequenceVariationPicker", "Graduated variation"],
    ["#sequencePresetRamps", "Graduated pattern family"], ["#angleSeg", "Direction"],
    ["#geometricScaleModeSeg", "Geometric scale unit"], ["#geometricPixelRatioSeg", "Rendering density"],
    ["#fontStyleSeg", "Font style"], ["#fontWeightSeg", "Font weight"], ["#fontLayoutSeg", "Text rows"],
    ["#fontScaleModeSeg", "Text scale unit"], ["#svgDistributionSeg", "Motif distribution"],
    ["#svgBoundarySeg", "At the boundary"], ["#svgScaleModeSeg", "Motif scale unit"], ["#dashSeg", "Dash style"],
  ];
  const observers = groups.map(([selector, label]) => installPressedGroup(document.querySelector(selector), label));
  document.querySelectorAll('[role="tablist"]').forEach(installTabs);
  for (const [triggerId, panelId] of [
    ["resourcesMenuButton", "resourcesMenuPopover"], ["layersTrigger", "layersPopover"],
    ["basemapTrigger", "basemapPopover"], ["exportFooterBtn", "exportDrawer"],
  ]) observers.push(installPopover(document.getElementById(triggerId), document.getElementById(panelId)));
  document.getElementById("chooseSvgFile").addEventListener("click", () => document.getElementById("svgFillCustomFile").click());
  window.addEventListener("pagehide", (event) => {
    if (!event.persisted) observers.forEach((observer) => observer.disconnect());
  });
}
