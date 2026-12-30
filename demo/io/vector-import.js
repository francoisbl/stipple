import { startVectorImport } from "./import-client.js";

export function createVectorImportController({ $, toast, maxFeatures, replaceWithImportedFeatures }) {
  let active = null;
  const triggers = document.querySelectorAll(".import-trigger");
  const progress = $("vectorImportProgress");
  const status = $("vectorImportStatus");

  function setBusy(busy) {
    const focusedTrigger = [...triggers].includes(document.activeElement);
    const focusedProgress = progress.contains(document.activeElement);
    triggers.forEach((element) => {
      element.disabled = busy;
      if (busy) element.setAttribute("aria-busy", "true");
      else element.removeAttribute("aria-busy");
    });
    progress.hidden = !busy;
    if (busy && focusedTrigger) $("cancelVectorImport").focus();
    if (!busy && focusedProgress) triggers[0]?.focus();
  }

  async function openVectorFiles(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    const previous = active;
    const request = {};
    active = request;
    previous?.job?.cancel();
    status.textContent = "Preparing import…";
    setBusy(true);
    try {
      request.job = startVectorImport(files, {
        maxFeatures,
        onProgress: (message) => { if (active === request) status.textContent = message; },
      });
      const result = await request.job.promise;
      if (active !== request) return;
      status.textContent = "Adding polygons to the map…";
      // Nothing in the current workspace changes before the worker succeeds.
      replaceWithImportedFeatures(result.features, result.names);
      toast(result.message);
    } catch (error) {
      if (active === request) toast(error?.name === "AbortError" ? "Import cancelled"
        : error instanceof Error ? error.message : "This dataset could not be opened");
    } finally {
      if (active === request) { active = null; setBusy(false); }
    }
  }

  $("cancelVectorImport").addEventListener("click", () => active?.job?.cancel());
  triggers.forEach((trigger) => {
    trigger.addEventListener("click", () => $("vectorFile").click());
  });
  $("vectorFile").addEventListener("change", (event) => {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    void openVectorFiles(files);
  });

  const mapShell = document.querySelector(".map-shell");
  let vectorDragDepth = 0;
  mapShell.addEventListener("dragenter", (event) => {
    event.preventDefault();
    vectorDragDepth++;
    mapShell.classList.add("is-dragging");
  });
  mapShell.addEventListener("dragover", (event) => {
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
  });
  mapShell.addEventListener("dragleave", () => {
    vectorDragDepth = Math.max(0, vectorDragDepth - 1);
    if (vectorDragDepth === 0) mapShell.classList.remove("is-dragging");
  });
  mapShell.addEventListener("drop", (event) => {
    event.preventDefault();
    vectorDragDepth = 0;
    mapShell.classList.remove("is-dragging");
    void openVectorFiles(event.dataTransfer?.files);
  });
  window.addEventListener("pagehide", () => active?.job?.cancel());
  return { openVectorFiles };
}
