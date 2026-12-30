export const SESSION_SNAPSHOT_VERSION = 1;

export function createPlaygroundHistory({ $, toast, clone, workspaceSnapshot, restoreSnapshot }) {
  const SESSION_STORAGE_KEY = "stipple:workspace:v1";

  const HISTORY_LIMIT = 50;
  const AUTOSAVE_SIZE_LIMIT = 4_500_000;
  let playgroundHistory = [];
  let playgroundHistoryIndex = -1;
  let historyCommitTimer = 0;
  let restoringPlaygroundSnapshot = false;
  let historyTrackingReady = false;

  function workspaceSnapshotSignature(snapshot) {
    const comparable = clone(snapshot);
    delete comparable.view;
    Object.values(comparable.workspaces || {}).forEach((workspace) => {
      delete workspace.selectedIndex;
    });
    return JSON.stringify(comparable);
  }

  function updateHistoryControls() {
    $("historyUndo").disabled = playgroundHistoryIndex <= 0;
    $("historyRedo").disabled = playgroundHistoryIndex < 0
      || playgroundHistoryIndex >= playgroundHistory.length - 1;
  }

  let lastAutosaveWarning = "";
  function reportAutosaveWarning(message) {
    if (message === lastAutosaveWarning) return;
    lastAutosaveWarning = message;
    toast(message);
  }

  function persistWorkspaceSnapshot(snapshot) {
    try {
      const serialized = JSON.stringify(snapshot);
      if (serialized.length > AUTOSAVE_SIZE_LIMIT) {
        reportAutosaveWarning("This workspace is too large to autosave");
        return false;
      }
      localStorage.setItem(SESSION_STORAGE_KEY, serialized);
      lastAutosaveWarning = "";
      return true;
    } catch {
      reportAutosaveWarning("Workspace could not be autosaved");
      return false;
    }
  }

  function loadPersistedWorkspaceSnapshot() {
    try {
      const serialized = localStorage.getItem(SESSION_STORAGE_KEY);
      if (!serialized) return null;
      const snapshot = JSON.parse(serialized);
      return snapshot?.version === SESSION_SNAPSHOT_VERSION ? snapshot : null;
    } catch {
      return null;
    }
  }

  function commitPlaygroundSnapshot() {
    if (!historyTrackingReady || restoringPlaygroundSnapshot) return false;
    const snapshot = workspaceSnapshot();
    const signature = workspaceSnapshotSignature(snapshot);
    const current = playgroundHistory[playgroundHistoryIndex];
    if (current?.signature === signature) {
      current.snapshot = snapshot;
      persistWorkspaceSnapshot(snapshot);
      return false;
    }
    playgroundHistory.splice(playgroundHistoryIndex + 1);
    playgroundHistory.push({ snapshot, signature });
    if (playgroundHistory.length > HISTORY_LIMIT) playgroundHistory.shift();
    playgroundHistoryIndex = playgroundHistory.length - 1;
    persistWorkspaceSnapshot(snapshot);
    updateHistoryControls();
    return true;
  }

  function scheduleHistoryCommit(delay = 0) {
    if (!historyTrackingReady || restoringPlaygroundSnapshot) return;
    clearTimeout(historyCommitTimer);
    historyCommitTimer = setTimeout(commitPlaygroundSnapshot, delay);
  }

  function flushHistoryCommit() {
    clearTimeout(historyCommitTimer);
    historyCommitTimer = 0;
    commitPlaygroundSnapshot();
  }

  function stepPlaygroundHistory(direction) {
    flushHistoryCommit();
    const nextIndex = playgroundHistoryIndex + direction;
    if (nextIndex < 0 || nextIndex >= playgroundHistory.length) return;
    playgroundHistoryIndex = nextIndex;
    const entry = playgroundHistory[playgroundHistoryIndex];
    // Editing history should not unexpectedly pan or zoom the map. The view is
    // restored only when recovering a session after a page reload.
    if (restoreSnapshot(entry.snapshot, { restoreView: false })) {
      persistWorkspaceSnapshot(entry.snapshot);
      updateHistoryControls();
      toast(direction < 0 ? "Undone" : "Redone");
    }
  }

  function isTextEditingTarget(target) {
    return target instanceof HTMLElement && (
      target.isContentEditable
      || target.matches("textarea, input[type=text], input[type=number], input[type=search]")
    );
  }

  function initializePlaygroundHistory() {
    const initial = workspaceSnapshot();
    playgroundHistory = [{
      snapshot: initial,
      signature: workspaceSnapshotSignature(initial),
    }];
    playgroundHistoryIndex = 0;
    historyTrackingReady = true;
    persistWorkspaceSnapshot(initial);
    updateHistoryControls();

    $("historyUndo").addEventListener("click", () => stepPlaygroundHistory(-1));
    $("historyRedo").addEventListener("click", () => stepPlaygroundHistory(1));
    document.addEventListener("input", () => scheduleHistoryCommit(280));
    document.addEventListener("change", () => scheduleHistoryCommit());
    document.addEventListener("click", (event) => {
      if (event.target.closest("#historyUndo, #historyRedo")) return;
      scheduleHistoryCommit();
    });
    document.addEventListener("keydown", (event) => {
      if (event.altKey || (!event.metaKey && !event.ctrlKey) || isTextEditingTarget(event.target)) return;
      const key = event.key.toLowerCase();
      if (key === "z") {
        event.preventDefault();
        stepPlaygroundHistory(event.shiftKey ? 1 : -1);
      } else if (key === "y" && !event.shiftKey) {
        event.preventDefault();
        stepPlaygroundHistory(1);
      }
    });
  }


  return { scheduleHistoryCommit, initializePlaygroundHistory, loadPersistedWorkspaceSnapshot,
    cancelPending: () => clearTimeout(historyCommitTimer),
    setRestoring: (value) => { restoringPlaygroundSnapshot = value; },
  };
}
