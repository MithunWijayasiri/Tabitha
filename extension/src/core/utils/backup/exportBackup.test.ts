import { beforeEach, describe, expect, it, vi } from "vitest";
import { exportBackup } from "./exportBackup";

const { notification, sessionStore, click } = vi.hoisted(() => ({
  notification: { error: vi.fn(), warning: vi.fn() },
  sessionStore: { iterateSessions: vi.fn(), hydrate: vi.fn() },
  click: vi.fn(),
}));

vi.mock("@/core/state", () => ({ notification }));
vi.mock("@/core/utils", () => ({ sessionStore }));
vi.mock("@/core/constants", () => ({ EXT_NAME: "Tabitha" }));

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
    createElement: () => ({ style: {}, click, remove: vi.fn() }),
    body: { appendChild: vi.fn() },
  });
});

describe("exportBackup", () => {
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
