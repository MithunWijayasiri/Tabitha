import { describe, expect, it } from "vitest";
import { isInputTarget } from "./input";

const target = (tagName: string, isContentEditable = false) =>
  ({ tagName, isContentEditable }) as HTMLElement;

describe("isInputTarget", () => {
  it.each(["INPUT", "TEXTAREA", "SELECT"])("treats %s as typing", (tag) => {
    expect(isInputTarget(target(tag))).toBe(true);
  });

  it("treats a contenteditable element as typing", () => {
    expect(isInputTarget(target("DIV", true))).toBe(true);
  });

  it("lets other elements through", () => {
    expect(isInputTarget(target("BUTTON"))).toBe(false);
  });
});
