import { describe, expect, it } from "vitest";
import { deriveAccentTokens, nextTheme, resolveTheme } from "./theme";

function luminance(triplet: string) {
  const [h, s, l] = triplet.replace(/%/g, "").split(" ").map(Number) as [
    number,
    number,
    number,
  ];
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const channel = (n: number) => {
    const k = (n + h / 30) % 12;
    const c = l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(8) + 0.0722 * channel(4);
}

function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [
    number,
    number,
  ];
  return (hi + 0.05) / (lo + 0.05);
}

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

  it("adapts soft surface lightness for light vs dark mode", () => {
    const light = deriveAccentTokens("#2563eb", "light")!;
    const dark = deriveAccentTokens("#2563eb", "dark")!;

    expect(light.accentSoft).toContain("90%");
    expect(dark.accentSoft).toContain("17%");
  });

  it("keeps accent text at 4.5:1 or above for every preset", () => {
    for (const hex of ["#cf4630", "#e11d48", "#2563eb", "#b8801e"]) {
      const tokens = deriveAccentTokens(hex, "light")!;

      expect(
        contrast(tokens.accentContent, tokens.accent),
        hex,
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("leaves accents that already meet 4.5:1 unchanged", () => {
    expect(deriveAccentTokens("#2563eb", "light")!.accent).toBe("221 83% 53%");
    expect(deriveAccentTokens("#0e5d51", "dark")!.accent).toBe("171 74% 21%");
  });

  it("moves the hover background away from the content text", () => {
    const presets = [
      "#cf4630",
      "#b8801e",
      "#2563eb",
      "#4f46e5",
      "#7c3aed",
      "#e11d48",
      "#0d9488",
      "#52525b",
    ];

    for (const hex of presets) {
      for (const mode of ["light", "dark"] as const) {
        const tokens = deriveAccentTokens(hex, mode)!;
        const base = contrast(tokens.accentContent, tokens.accent);
        const hover = contrast(tokens.accentContent, tokens.accentFocus);

        expect(hover, `${hex} ${mode}`).toBeGreaterThan(base);
      }
    }
  });
});
