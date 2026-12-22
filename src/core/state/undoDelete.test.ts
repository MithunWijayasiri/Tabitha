import { describe, expect, it, vi } from "vitest";
import type { Session } from "@/core/types";
import { createDeletedSessionUndo } from "./undoDelete";

const deletedSession: Session = {
  id: "11111111-1111-4111-8111-111111111111",
  title: "Sprint notes",
  dateSaved: 1700000000000,
  dateModified: 1700000005000,
  windowsNumber: 1,
  tabsNumber: 1,
  tag: "Work",
  windows: [
    {
      focused: true,
      incognito: false,
      alwaysOnTop: false,
      tabs: [
        {
          index: 0,
          title: "Docs",
          url: "https://example.com/docs",
          highlighted: false,
          active: true,
          pinned: false,
          incognito: false,
        },
      ],
    },
  ],
};

describe("createDeletedSessionUndo", () => {
  it("restores the full hydrated session with original id and dates", async () => {
    const undo = createDeletedSessionUndo();
    const save = vi.fn(async () => {});

    undo.remember(deletedSession);

    const restored = await undo.restore(save);

    expect(save).toHaveBeenCalledWith(deletedSession);
    expect(restored?.session).toEqual(deletedSession);
    expect(undo.peek()).toBeUndefined();
  });

  it("returns the lastSaved guard the delete cleared", async () => {
    const undo = createDeletedSessionUndo();
    const lastSaved = { id: deletedSession.id, signature: "sig" };

    undo.remember(deletedSession, lastSaved);

    const restored = await undo.restore(async () => {});

    expect(restored?.lastSaved).toEqual(lastSaved);
  });

  it("is a one-shot restore so a second undo does nothing", async () => {
    const undo = createDeletedSessionUndo();
    const save = vi.fn(async () => {});

    undo.remember(deletedSession);
    await undo.restore(save);

    const second = await undo.restore(save);

    expect(second).toBeUndefined();
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("clears the cached session when a subsequent mutation happens", async () => {
    const undo = createDeletedSessionUndo();
    const save = vi.fn(async () => {});

    undo.remember(deletedSession);
    undo.clear();

    const restored = await undo.restore(save);

    expect(restored).toBeUndefined();
    expect(save).not.toHaveBeenCalled();
  });

  it("keeps the snapshot when the save fails so undo can be retried", async () => {
    const undo = createDeletedSessionUndo();
    const save = vi.fn(async () => {
      throw new Error("IDB quota");
    });

    undo.remember(deletedSession);

    await expect(undo.restore(save)).rejects.toThrow("IDB quota");

    const retried = await undo.restore(async () => {});

    expect(retried?.session).toEqual(deletedSession);
    expect(undo.peek()).toBeUndefined();
  });
});
