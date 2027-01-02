import { describe, expect, it } from "vitest";
import { decodeBackup } from "./decodeBackup";

const tab = { id: 10, title: "Tab", url: "https://a.b/page" };

const session = {
  title: "Test session",
  windows: [{ id: 1, tabs: [tab] }],
  windowsNumber: 1,
  tabsNumber: 1,
  sites: [{ domain: "a.b", count: 1 }],
  dateSaved: 1234,
  dateModified: 1234,
  id: "cda86272-8ac1-4185-a8b9-0b3b5ccf3cf7",
};

const tags = { Work: 28 };

const decode = (file: unknown) => decodeBackup(JSON.stringify(file));

describe("decodeBackup", () => {
  it("reads sessions and tags", () => {
    expect(decode({ tabitha: 2, sessions: [session], tags })).toEqual({
      sessions: [session],
      tags,
    });
  });

  it("keeps names with any characters", () => {
    const title = `../<b>"Café" 🗂️ C:\\x?*|`;

    expect(
      decode({ tabitha: 2, sessions: [{ ...session, title }], tags })!
        .sessions[0]!.title,
    ).toBe(title);
  });

  it("counts windows, tabs and sites again", () => {
    const wrong = { windowsNumber: 9, tabsNumber: "x", sites: [null] };

    expect(
      decode({ tabitha: 2, sessions: [{ ...session, ...wrong }], tags }),
    ).toEqual({ sessions: [session], tags });
  });

  for (const [name, file] of [
    ["no version", { sessions: [session], tags }],
    ["another version", { tabitha: 3, sessions: [session], tags }],
    ["no sessions", { tabitha: 2, tags }],
    ["no tags", { tabitha: 2, sessions: [session] }],
    ["a tag list", { tabitha: 2, sessions: [session], tags: [28] }],
    [
      "a tag without a hue",
      { tabitha: 2, sessions: [session], tags: { Work: "red" } },
    ],
    ["null", null],
  ] as const) {
    it(`rejects a file with ${name}`, () => {
      expect(decode(file)).toBeNull();
    });
  }

  for (const [name, change] of [
    ["no id", { id: undefined }],
    ["the id of the live session", { id: "current" }],
    ["no title", { title: undefined }],
    ["a tag that is not text", { tag: 1 }],
    ["no save date", { dateSaved: undefined }],
    ["a save date that is not a number", { dateSaved: "2027-01-02" }],
    ["no window list", { windows: undefined }],
    ["no windows", { windows: [] }],
    ["a null window", { windows: [null] }],
    ["a window without tabs", { windows: [{ id: 1 }] }],
    ["an empty window", { windows: [{ id: 1, tabs: [] }] }],
    ["a null tab", { windows: [{ tabs: [null] }] }],
    ["a tab without an address", { windows: [{ tabs: [{ title: "x" }] }] }],
    ["a tab with an empty address", { windows: [{ tabs: [{ url: "" }] }] }],
    [
      "a tab title that is not text",
      { windows: [{ tabs: [{ ...tab, title: 1 }] }] },
    ],
    [
      "a tab icon that is not text",
      { windows: [{ tabs: [{ ...tab, favIconUrl: 1 }] }] },
    ],
  ] as const) {
    it(`rejects the whole file for a session with ${name}`, () => {
      expect(
        decode({
          tabitha: 2,
          sessions: [session, { ...session, ...change }],
          tags,
        }),
      ).toBeNull();
    });
  }

  it("rejects a tag with an overflowing hue", () => {
    expect(
      decodeBackup(
        `{"tabitha":2,"sessions":[${JSON.stringify(session)}],"tags":{"Work":1e309}}`,
      ),
    ).toBeNull();
  });

  it("rejects text that is not JSON", () => {
    expect(decodeBackup("{ cut off")).toBeNull();
  });
});
