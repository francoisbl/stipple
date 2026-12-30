import { afterEach, describe, expect, it, vi } from "vitest";
import { createPlaygroundHistory } from "../../demo/state/history.js";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function setup() {
  vi.useFakeTimers();
  const buttons = Object.fromEntries(["historyUndo", "historyRedo"].map((id) => [id, {
    disabled: true,
    addEventListener: vi.fn((_, handler) => { buttons[id].click = handler; }),
  }]));
  const storage = new Map();
  const localStorage = {
    setItem: vi.fn((key, value) => storage.set(key, value)),
    getItem: vi.fn((key) => storage.get(key) ?? null),
  };
  vi.stubGlobal("localStorage", localStorage);
  vi.stubGlobal("document", { addEventListener: vi.fn() });
  let snapshot = { version: 1, value: 0, view: { zoom: 1 } };
  const toast = vi.fn();
  const restoreSnapshot = vi.fn((value) => { snapshot = structuredClone(value); return true; });
  const history = createPlaygroundHistory({
    $: (id) => buttons[id], toast, clone: structuredClone,
    workspaceSnapshot: () => structuredClone(snapshot), restoreSnapshot,
  });
  history.initializePlaygroundHistory();
  return {
    history, buttons, toast, storage, localStorage, restoreSnapshot,
    edit(value) {
      snapshot = { ...snapshot, value };
      history.scheduleHistoryCommit();
      vi.runOnlyPendingTimers();
    },
    move() { snapshot.view.zoom++; history.scheduleHistoryCommit(); vi.runOnlyPendingTimers(); },
  };
}

describe("playground history", () => {
  it("restores edits without restoring the viewport and clears redo after a new edit", () => {
    const app = setup();
    app.edit(1);
    app.buttons.historyUndo.click();
    expect(app.restoreSnapshot).toHaveBeenLastCalledWith(
      expect.objectContaining({ value: 0 }), { restoreView: false },
    );
    expect(app.buttons.historyRedo.disabled).toBe(false);
    app.edit(2);
    expect(app.buttons.historyRedo.disabled).toBe(true);
    expect(app.history.loadPersistedWorkspaceSnapshot().value).toBe(2);
  });

  it("saves viewport changes without adding an undo step", () => {
    const app = setup();
    app.move();
    expect(app.buttons.historyUndo.disabled).toBe(true);
    expect(app.history.loadPersistedWorkspaceSnapshot().view.zoom).toBe(2);
  });

  it("does not record intermediate mutations while restoring", () => {
    const app = setup();
    app.history.setRestoring(true);
    app.edit(3);
    expect(app.buttons.historyUndo.disabled).toBe(true);
    expect(app.history.loadPersistedWorkspaceSnapshot().value).toBe(0);
    app.history.setRestoring(false);
    app.edit(4);
    expect(app.buttons.historyUndo.disabled).toBe(false);
  });

  it("handles corrupt sessions and deduplicates storage warnings", () => {
    const app = setup();
    app.localStorage.getItem.mockReturnValue("not JSON");
    expect(app.history.loadPersistedWorkspaceSnapshot()).toBeNull();
    app.localStorage.setItem.mockImplementation(() => { throw new Error("quota"); });
    app.edit(1);
    app.edit(2);
    expect(app.toast).toHaveBeenCalledTimes(1);
    expect(app.toast).toHaveBeenCalledWith("Workspace could not be autosaved");
  });
});
