import { decompress } from "lz-string";

/**
 * Icons are stored as they are; sessions and backups made up to v0.2.0 hold them
 * lz-string compressed. Compressed text never starts with an ASCII character, so
 * it cannot pass for a url.
 */
export function decodeFavIcon(stored: string) {
  return /^[a-z-]+:/i.test(stored) ? stored : decompress(stored);
}
