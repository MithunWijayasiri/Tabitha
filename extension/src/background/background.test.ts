import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  stored: {} as Record<string, unknown>,
  onAlarm: undefined as unknown as (alarm: { name: string }) => void,
  getAlarm: vi.fn(),
  createAlarm: vi.fn(),
  clearAlarm: vi.fn(),
  saveSession: vi.fn(),
  pruneAutosaves: vi.fn(),
  iterateSessions: vi.fn(),
  sendMessage: vi.fn(),
}));

vi.mock("webextension-polyfill", () => {
  const event = () => ({ addListener: vi.fn() });

  const browser = {
    alarms: {
      get: mocks.getAlarm,
      create: mocks.createAlarm,
      clear: mocks.clearAlarm,
      onAlarm: {
        addListener: (listener: typeof mocks.onAlarm) =>
          (mocks.onAlarm = listener),
      },
    },
    contextMenus: { onClicked: event() },
    runtime: {
      getURL: (path: string) => `chrome-extension://test/${path}`,
      onInstalled: event(),
      onMessage: event(),
    },
    storage: {
      local: {
        get: async (keys: string | Record<string, unknown>) =>
          typeof keys === "string"
            ? { [keys]: mocks.stored[keys] }
            : { ...keys, ...mocks.stored },
      },
    },
  };

  return { default: browser, storage: browser.storage };
});

vi.mock("@/core/utils/saveSession", () => ({
  saveSession: mocks.saveSession,
}));
vi.mock("@/core/utils/database", () => ({ sessionStore: mocks }));
vi.mock("@/core/utils/messages", () => ({ sendMessage: mocks.sendMessage }));

const settle = () => new Promise((resolve) => setTimeout(resolve));

async function fireAutosave(stored: Record<string, unknown>) {
  mocks.stored = stored;

  await import("./background");

  mocks.onAlarm({ name: "tabitha-autosave" });

  await settle();
}

beforeEach(() => {
  vi.resetModules();
  vi.resetAllMocks();

  mocks.saveSession.mockResolvedValue({
    status: "saved",
    session: { id: "new" },
  });
  mocks.pruneAutosaves.mockResolvedValue(["old"]);
});

describe("autosave alarm", () => {
  it("saves nothing and drops the alarm once the setting is off", async () => {
    mocks.getAlarm.mockResolvedValue({ periodInMinutes: 15 });

    await fireAutosave({});

    expect(mocks.saveSession).not.toHaveBeenCalled();
    expect(mocks.clearAlarm).toHaveBeenCalledWith("tabitha-autosave");
    expect(mocks.createAlarm).not.toHaveBeenCalled();
  });

  it("keeps one autosave by default", async () => {
    await fireAutosave({ "tabitha.autoSave": true });

    expect(mocks.pruneAutosaves).toHaveBeenCalledWith(1, "new");
    expect(mocks.iterateSessions).not.toHaveBeenCalled();
    expect(mocks.sendMessage).toHaveBeenCalledWith({
      message: "sessionsDeleted",
      ids: ["old"],
    });
  });

  it("keeps autoSaveMaxSessions when replacing is off", async () => {
    await fireAutosave({
      "tabitha.autoSave": true,
      "tabitha.autoSaveReplace": false,
      "tabitha.autoSaveMaxSessions": 4,
    });

    expect(mocks.pruneAutosaves).toHaveBeenCalledWith(4, "new");
  });

  it("broadcasts nothing when no autosave was pruned", async () => {
    mocks.pruneAutosaves.mockResolvedValueOnce([]);

    await fireAutosave({ "tabitha.autoSave": true });

    expect(mocks.iterateSessions).not.toHaveBeenCalled();
    expect(mocks.sendMessage).not.toHaveBeenCalled();
  });

  it("deletes nothing when no new autosave was written", async () => {
    mocks.saveSession.mockResolvedValueOnce({ status: "unchanged" });
    await fireAutosave({ "tabitha.autoSave": true });

    mocks.saveSession.mockRejectedValueOnce(new Error("quota"));
    await fireAutosave({ "tabitha.autoSave": true });

    expect(mocks.saveSession).toHaveBeenCalledTimes(2);
    expect(mocks.pruneAutosaves).not.toHaveBeenCalled();
  });
});
