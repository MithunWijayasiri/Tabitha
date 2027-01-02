import { beforeEach, describe, expect, it, vi } from "vitest";
import { importBackup } from "./importBackup";

const { notification, sessions, settings, changeSetting, tags } = vi.hoisted(
  () => {
    const tags: { current: Record<string, number> } = { current: {} };
    const changeSetting = vi.fn();

    return {
      tags,
      changeSetting,
      notification: { error: vi.fn() },
      sessions: { addBackup: vi.fn() },
      settings: {
        init: async () => {},
        changeSetting,
        subscribe(run: (value: unknown) => void) {
          run({ tags: tags.current });

          return () => {};
        },
      },
    };
  },
);

vi.mock("@/core/state", () => ({ notification, sessions, settings }));

const saved = [
  {
    id: "a",
    title: "A",
    dateSaved: 1,
    windows: [{ tabs: [{ url: "https://a.b" }] }],
  },
];

const fileEvent = (content: unknown) =>
  ({
    target: {
      value: "chosen",
      files: [new File([JSON.stringify(content)], "backup.json")],
    },
  }) as unknown as Event;

beforeEach(() => {
  vi.clearAllMocks();
  sessions.addBackup.mockResolvedValue(true);
  tags.current = {};
});

describe("importBackup", () => {
  for (const [name, content] of [
    ["is not a backup", { some: "file" }],
    ["holds no sessions", { tabitha: 2, sessions: [], tags: { Work: 28 } }],
  ] as const) {
    it(`rejects a file that ${name}`, async () => {
      await importBackup(fileEvent(content));

      expect(notification.error).toHaveBeenCalledWith(
        "Choose a valid backup file",
        "This file is empty or not a Tabitha backup",
      );
      expect(sessions.addBackup).not.toHaveBeenCalled();
      expect(changeSetting).not.toHaveBeenCalled();
    });
  }

  it("resets the input so the same file can be chosen again", async () => {
    const event = fileEvent({});

    await importBackup(event);

    expect((event.target as HTMLInputElement).value).toBe("");
  });

  it("adds missing tags and keeps the colours already chosen", async () => {
    tags.current = { Work: 5 };

    await importBackup(
      fileEvent({ tabitha: 2, sessions: saved, tags: { Work: 28, Home: 150 } }),
    );

    expect(sessions.addBackup).toHaveBeenCalledWith([
      expect.objectContaining(saved[0]!),
    ]);
    expect(changeSetting).toHaveBeenCalledWith("tags", { Work: 5, Home: 150 });
  });

  it("leaves the tags alone when none are missing", async () => {
    tags.current = { Work: 5 };

    await importBackup(
      fileEvent({ tabitha: 2, sessions: saved, tags: { Work: 28 } }),
    );

    expect(changeSetting).not.toHaveBeenCalled();
  });

  it("adds no tags when the sessions could not be written", async () => {
    sessions.addBackup.mockResolvedValue(false);

    await importBackup(
      fileEvent({ tabitha: 2, sessions: saved, tags: { Work: 28 } }),
    );

    expect(changeSetting).not.toHaveBeenCalled();
  });

  it("reports a file that cannot be read", async () => {
    const event = fileEvent({});

    (event.target as HTMLInputElement).files![0]!.text = () =>
      Promise.reject(new Error("gone"));

    await importBackup(event);

    expect(notification.error).toHaveBeenCalledWith("Import failed", "gone");
  });
});
