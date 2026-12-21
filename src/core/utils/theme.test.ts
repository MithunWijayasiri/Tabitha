import { describe, expect, it } from "vitest";
import { deriveAccentTokens, nextTheme, resolveTheme } from "./theme";

describe("resolveTheme", () => {
  it("honours explicit light and dark overrides", () => {
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("light", false)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
    expect(resolveTheme("dark", true)).toBe("dark");
  });

  it("follows the OS preference when set to system", () => {
    expect(resolveTheme("system", false)).toBe("light");
    expect(resolveTheme("system", true)).toBe("dark");
  });
});

describe("nextTheme", () => {
  it("cycles system -> light -> dark -> system", () => {
    expect(nextTheme("system")).toBe("light");
    expect(nextTheme("light")).toBe("dark");
    expect(nextTheme("dark")).toBe("system");
  });
});

describe("deriveAccentTokens", () => {
  it("returns undefined for blank or malformed colors", () => {
    expect(deriveAccentTokens("", "light")).toBeUndefined();
    expect(deriveAccentTokens("not-a-hex", "dark")).toBeUndefined();
    expect(deriveAccentTokens("#fff", "light")).toBeUndefined();
  });

  it("picks light content text for dark accents and dark text for bright accents", () => {
    const darkAccent = deriveAccentTokens("#0e5d51", "light")!;
    const brightAccent = deriveAccentTokens("#eab308", "light")!;

    expect(darkAccent.accentContent).toBe("0 0% 96%");
    expect(brightAccent.accentContent).toBe("240 6% 6%");
  });

  it("adapts focus and soft surface lightness for light vs dark mode", () => {
    const light = deriveAccentTokens("#2563eb", "light")!;
    const dark = deriveAccentTokens("#2563eb", "dark")!;

    expect(light.accentSoft).toContain("90%");
    expect(dark.accentSoft).toContain("17%");
    expect(light.accentFocus).not.toBe(dark.accentFocus);
  });
});
