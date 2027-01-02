import { describe, expect, it } from "vitest";
import { decodeBackup } from "./decodeBackup";

const sessions = [
  {
    title: "Test session",
    windows: [{ id: 1, tabs: [{ id: 10, title: "Tab", url: "https://a.b" }] }],
    tabsNumber: 1,
    dateSaved: 1234,
    dateModified: 1234,
    id: "cda86272-8ac1-4185-a8b9-0b3b5ccf3cf7",
  },
];

const tags = { Work: 28 };

describe("decodeBackup", () => {
  it("reads sessions and tags", () => {
    expect(
      decodeBackup(JSON.stringify({ tabitha: 2, sessions, tags })),
    ).toEqual({ sessions, tags });
  });

  it("reads a version 1 file, which has no tags", () => {
    expect(decodeBackup(JSON.stringify({ tabitha: 1, sessions }))).toEqual({
      sessions,
      tags: {},
    });
  });

  for (const [name, file] of [
    ["no version", { sessions, tags }],
    ["a newer version", { tabitha: 3, sessions, tags }],
    ["no sessions", { tabitha: 2, tags }],
    [
      "a session without windows",
      { tabitha: 2, sessions: [{ id: "x", title: "No windows" }], tags },
    ],
    ["no tags", { tabitha: 2, sessions }],
    ["a tag list", { tabitha: 2, sessions, tags: [28] }],
    ["a tag without a hue", { tabitha: 2, sessions, tags: { Work: "red" } }],
    ["null", null],
  ] as const) {
    it(`rejects a file with ${name}`, () => {
      expect(decodeBackup(JSON.stringify(file))).toBeNull();
    });
  }

  it("rejects text that is not JSON", () => {
    expect(decodeBackup("TBTH1 not json")).toBeNull();
  });
});
