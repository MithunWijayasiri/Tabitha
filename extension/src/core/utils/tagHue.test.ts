import { describe, expect, it, vi } from "vitest";

vi.mock("webextension-polyfill", () => ({
  default: { runtime: { getURL: (path: string) => path } },
}));

const { tagHue } = await import("./tagHue");
const { tagHues } = await import("@/core/constants/shared");

const [first, second] = tagHues as [number, number];

describe("tagHue", () => {
  it("keeps the hue of a listed tag", () => {
    expect(tagHue({ Work: second }, "Work")).toBe(second);
  });

  it("fills the gap a deleted tag left", () => {
    expect(tagHue({ Home: second }, "Work")).toBe(first);
  });

  it("reuses a hue only once every hue is taken", () => {
    const tags: Record<string, number> = {};

    for (const index of tagHues.keys())
      tags[`tag${index}`] = tagHue(tags, `tag${index}`);

    expect(Object.values(tags)).toEqual(tagHues);
    expect(tagHue(tags, "one more")).toBe(first);
  });

  it("does not mistake an inherited property for a tag", () => {
    expect(tagHue({}, "constructor")).toBe(first);
  });
});
