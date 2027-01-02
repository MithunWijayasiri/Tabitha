import { beforeEach, describe, expect, it, vi } from "vitest";
import { exportBackup } from "./exportBackup";

const { notification, sessionStore, settings, click } = vi.hoisted(() => ({
  notification: { error: vi.fn(), warning: vi.fn() },
  sessionStore: { iterateSessions: vi.fn(), hydrate: vi.fn() },
  settings: {
    init: async () => {},
    subscribe(run: (value: unknown) => void) {
      run({ tags: { Work: 28 } });

      return () => {};
    },
  },
  click: vi.fn(),
}));

vi.mock("@/core/state", () => ({ notification, settings }));
vi.mock("@/core/utils", () => ({ sessionStore }));
vi.mock("@/core/constants", () => ({ EXT_NAME: "Tabitha" }));

const anchor = { style: {}, download: "", click, remove: vi.fn() };

function store(total: number) {
  sessionStore.iterateSessions.mockImplementation(
    async (_index: string, callback: (batch: unknown[]) => void) => {
      callback([{ id: "a" }]);

      return total;
    },
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  sessionStore.hydrate.mockResolvedValue({ id: "a", windows: [] });
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:test");
  vi.stubGlobal("document", {
    createElement: () => anchor,
    body: { appendChild: vi.fn() },
  });
});

describe("exportBackup", () => {
  it("writes sessions and tags to a dated JSON file", async () => {
    store(1);

    await exportBackup();

    const blob = vi.mocked(URL.createObjectURL).mock.calls[0]![0] as Blob;

    expect(JSON.parse(await blob.text())).toEqual({
      tabitha: 2,
      exportedAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT.*Z$/),
      sessions: [{ id: "a", windows: [] }],
      tags: { Work: 28 },
    });
    expect(anchor.download).toMatch(/^tabitha-backup-\d{4}-\d\d-\d\d\.json$/);
  });

  it("reports unreadable settings and downloads nothing", async () => {
    store(1);
    vi.spyOn(settings, "init").mockRejectedValueOnce(new Error("no storage"));

    await exportBackup();

    expect(notification.error).toHaveBeenCalledWith(
      "Export failed",
      "no storage",
    );
    expect(click).not.toHaveBeenCalled();
  });

  it("warns when unreadable records were left out", async () => {
    store(3);

    await exportBackup();

    expect(click).toHaveBeenCalled();
    expect(notification.warning).toHaveBeenCalledWith(
      "Backup is incomplete",
      "2 unreadable session(s) left out",
    );
  });

  it("stays quiet when every record was exported", async () => {
    store(1);

    await exportBackup();

    expect(click).toHaveBeenCalled();
    expect(notification.warning).not.toHaveBeenCalled();
  });
});
