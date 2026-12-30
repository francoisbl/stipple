export function installPanelResizer({ map, $ }) {
  // Resizable desktop style panel. The chosen width is local UI state, so it
  // is remembered independently from the exported pattern configuration.
  const PANEL_WIDTH_KEY = "stipple:panel-width:v2";
  const PANEL_WIDTH_DEFAULT = 360;
  const PANEL_WIDTH_MIN = 280;
  const PANEL_WIDTH_MAX = 720;
  const MAP_WIDTH_MIN = 280;
  const workspace = document.querySelector(".workspace");
  const panelResizer = $("panelResizer");
  let panelWidth = PANEL_WIDTH_DEFAULT;
  let resizeFrame = 0;

  function maximumPanelWidth() {
    const workspaceWidth = workspace.getBoundingClientRect().width;
    const railWidth = window.innerWidth <= 760 ? 40 : 48;
    return Math.max(
      PANEL_WIDTH_MIN,
      Math.min(PANEL_WIDTH_MAX, workspaceWidth - railWidth - MAP_WIDTH_MIN),
    );
  }

  function setPanelWidth(value, persist = false) {
    panelWidth = Math.round(Math.max(PANEL_WIDTH_MIN, Math.min(maximumPanelWidth(), value)));
    workspace.style.setProperty("--panel-width", `${panelWidth}px`);
    panelResizer.setAttribute("aria-valuenow", String(panelWidth));
    panelResizer.setAttribute("aria-valuemax", String(maximumPanelWidth()));
    panelResizer.setAttribute("aria-valuetext", `${panelWidth} pixels`);
    if (persist) {
      try { localStorage.setItem(PANEL_WIDTH_KEY, String(panelWidth)); } catch { /* private mode */ }
    }
    cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(() => map.resize());
  }

  try {
    const savedPanelWidth = Number(localStorage.getItem(PANEL_WIDTH_KEY));
    if (Number.isFinite(savedPanelWidth) && savedPanelWidth > 0) panelWidth = savedPanelWidth;
  } catch { /* private mode */ }
  setPanelWidth(panelWidth);

  panelResizer.addEventListener("pointerdown", (event) => {
    if (window.innerWidth <= 760 || event.button !== 0) return;
    event.preventDefault();
    panelResizer.setPointerCapture(event.pointerId);
    document.body.classList.add("is-resizing-panel");
  });
  panelResizer.addEventListener("pointermove", (event) => {
    if (!panelResizer.hasPointerCapture(event.pointerId)) return;
    const workspaceRight = workspace.getBoundingClientRect().right;
    setPanelWidth(workspaceRight - event.clientX);
  });
  function finishPanelResize(event) {
    if (!panelResizer.hasPointerCapture(event.pointerId)) return;
    panelResizer.releasePointerCapture(event.pointerId);
    document.body.classList.remove("is-resizing-panel");
    setPanelWidth(panelWidth, true);
  }
  panelResizer.addEventListener("pointerup", finishPanelResize);
  panelResizer.addEventListener("pointercancel", finishPanelResize);
  panelResizer.addEventListener("dblclick", () => setPanelWidth(PANEL_WIDTH_DEFAULT, true));
  panelResizer.addEventListener("keydown", (event) => {
    const step = event.shiftKey ? 40 : 10;
    let next = panelWidth;
    if (event.key === "ArrowLeft") next += step;
    else if (event.key === "ArrowRight") next -= step;
    else if (event.key === "Home") next = PANEL_WIDTH_MIN;
    else if (event.key === "End") next = maximumPanelWidth();
    else if (event.key === "Enter") next = PANEL_WIDTH_DEFAULT;
    else return;
    event.preventDefault();
    setPanelWidth(next, true);
  });
  window.addEventListener("resize", () => {
    if (window.innerWidth > 760) setPanelWidth(panelWidth);
    else map.resize();
  });

}
