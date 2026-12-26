import { beforeEach, describe, expect, it, vi } from "vitest";
import { get } from "svelte/store";
import { addTag } from "@/core/utils/tag";
import { handleFilterListChange } from "@/core/utils/handleFilterListChange";

const local = vi.hoisted(() => ({
  get: vi.fn(async (keys: unknown) => (typeof keys === "object" ? keys : {})),
  set: vi.fn(async () => {}),
  remove: vi.fn(async () => {}),
  clear: vi.fn(async () => {}),
  onChanged: { addListener: vi.fn() },
}));

vi.mock("webextension-polyfill", () => ({
  default: {
    runtime: { getURL: (path: string) => path },
    storage: { local },
  },
  storage: { local },
}));

// Filled after the import: a factory importing ./settings would wait on itself.
const state = vi.hoisted(() => ({ settings: undefined as unknown }));

vi.mock("@/core/state", () => ({
  notification: { set: vi.fn() },
  get settings() {
    return state.settings;
  },
}));
// The barrel also loads popup.ts, which reads document.
vi.mock("@/core/constants", () => import("../constants/shared"));
vi.mock("@/core/utils", async () => ({
  ...(await import("../utils/storage")),
  ...(await import("../utils/log")),
}));

const { settings } = await import("./settings");
state.settings = settings;

beforeEach(() => settings.init());

describe("reset", () => {
  it("drops added tags", () => {
    addTag("Work", { bgColor: "#000000", textColor: "#ffffff" });

    const onChanged = local.onChanged.addListener.mock.calls[0]![0];

    onChanged({ "tabitha.tags": { oldValue: get(settings).tags } });

    expect(get(settings).tags).toEqual({});
  });
});

describe("URL filter list", () => {
  it("is removed from storage when the textarea is cleared", () => {
    const textarea = { value: " \n " };

    handleFilterListChange(
      { currentTarget: textarea } as unknown as Parameters<
        typeof handleFilterListChange
      >[0],
      "https://*/*",
    );

    expect(local.remove).toHaveBeenCalledWith("tabitha.urlFilterList");
    expect(textarea.value).toBe("");
    expect(get(settings).urlFilterList).toBeUndefined();
  });
});
