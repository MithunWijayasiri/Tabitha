import fs from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import path from "node:path";

export const EXTENSION = path.resolve(
  import.meta.dirname,
  "../../../../extension",
);

/** Packages are installed in extension/, where an import from here does not look. */
export const require = createRequire(path.join(EXTENSION, "package.json"));

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Polls fn until truthy and returns that value; errors count as "not yet". */
export async function until(fn, label, timeout = 8000) {
  const end = Date.now() + timeout;
  let lastError;
  while (Date.now() < end) {
    try {
      const value = await fn();
      if (value) return value;
      lastError = undefined;
    } catch (error) {
      lastError = error;
    }
    await sleep(150);
  }
  throw new Error(
    `timeout: ${label}${lastError ? ` (${lastError.message})` : ""}`,
  );
}

/** Settles with the first of promises, or rejects when none settles in time. */
export const bounded = (label, ms, ...promises) =>
  Promise.race([
    ...promises,
    new Promise((_, reject) => {
      setTimeout(() => reject(new Error(`timeout: ${label}`)), ms).unref();
    }),
  ]);

/** Runs a cleanup step. Failure is reported, not thrown, so it cannot hide the scenario's error. */
export async function cleanup(failure, step) {
  try {
    await step();
  } catch (error) {
    console.error(`FAIL: ${failure}: ${error.message}`);
    process.exitCode = 1;
  }
}

/** JS expression for the first button whose text or aria-label contains name. */
export const button = (name) =>
  `[...document.querySelectorAll('button')].find((b) => (b.textContent + (b.getAttribute('aria-label') ?? '')).includes(${JSON.stringify(name)}))`;

/** JS expression for a rendered element's center in its viewport, else null. */
export const centerOf = (element) => `(() => {
  const el = ${element};
  if (!el?.getClientRects().length) return null;
  el.scrollIntoView({ block: 'nearest' });
  const { x, y, width, height } = el.getBoundingClientRect();
  return { x: x + width / 2, y: y + height / 2 };
})()`;

export const savePng = (dir, name, base64) =>
  fs.writeFileSync(path.join(dir, `${name}.png`), base64, "base64");

/** Local web pages: `url("Alpha")` is a page titled "Alpha". */
export async function startServer() {
  const server = http.createServer((req, res) => {
    const name = decodeURIComponent(req.url.slice(1)).replace(
      /[&<]/g,
      (char) => `&#${char.charCodeAt(0)};`,
    );
    res.setHeader("content-type", "text/html; charset=utf-8");
    res.end(`<!doctype html><title>${name}</title><h1>${name}</h1>`);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    url: (name) =>
      `http://127.0.0.1:${server.address().port}/${encodeURIComponent(name)}`,
    close: () => {
      server.closeAllConnections();
      server.close();
    },
  };
}
