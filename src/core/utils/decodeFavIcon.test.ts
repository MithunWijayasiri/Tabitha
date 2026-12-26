import { compress } from "lz-string";
import { describe, expect, it } from "vitest";
import { decodeFavIcon } from "./decodeFavIcon";

describe("decodeFavIcon", () => {
  for (const icon of [
    "https://a.test/favicon.ico",
    "data:image/png;base64,iVBORw0KGgo=",
    "chrome://branding/content/icon32.png",
    "moz-extension://a/icon.png",
  ]) {
    it(`reads ${icon} stored raw or compressed`, () => {
      expect(decodeFavIcon(icon)).toBe(icon);
      expect(decodeFavIcon(compress(icon))).toBe(icon);
    });
  }
});
