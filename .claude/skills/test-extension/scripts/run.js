// Usage: node run.js <chrome|firefox> <scenario.js>
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { ROOT, button, sleep, startServer, until } from "./lib.js";

const TIMEOUT_MS = 60_000;

async function main() {
  const [browserName, file] = process.argv.slice(2);
  if (!["chrome", "firefox"].includes(browserName) || !file) {
    throw new Error("Usage: node run.js <chrome|firefox> <scenario.js>");
  }
  if (!fs.existsSync(path.join(ROOT, "dist", browserName, "manifest.json"))) {
    throw new Error(`dist/${browserName}/ is not built`);
  }
  const { default: scenario } = await import(pathToFileURL(file));
  const { default: launch } = await import(`./${browserName}.js`);
  const shots = fs.mkdtempSync(
    path.join(os.tmpdir(), `tabitha-shots-${browserName}-`),
  );
  console.log(`[${browserName}] screenshots: ${shots}`);
  // Ctrl+C or a missing await ends the scenario, not the process, so cleanup still runs.
  const aborted = new Promise((_, reject) => {
    process.on("SIGINT", () => reject(new Error("interrupted")));
    process.on("unhandledRejection", (error) => {
      // Set and printed here too: it can arrive after the scenario already passed.
      process.exitCode = 1;
      console.error(`FAIL: call without await: ${error?.message ?? error}`);
      reject(error);
    });
  });
  aborted.catch(() => {});
  const server = await startServer();
  try {
    const browser = await launch(shots);
    let timer;
    try {
      // Own deadline instead of an outer kill, which would leave the browser and its profile behind.
      await Promise.race([
        scenario({
          ...browser,
          browserName,
          url: server.url,
          button,
          sleep,
          until,
          log: (label, value) =>
            console.log(`[${browserName}] ${label}:`, JSON.stringify(value)),
        }),
        aborted,
        new Promise((_, reject) => {
          timer = setTimeout(
            () => reject(new Error("scenario timed out")),
            TIMEOUT_MS,
          );
        }),
      ]);
      console.log(`[${browserName}] PASS`);
    } finally {
      clearTimeout(timer);
      await browser.close();
    }
  } finally {
    server.close();
  }
}

main().then(
  () => process.exit(),
  (error) => {
    console.error(`FAIL: ${error.message}`);
    process.exit(1);
  },
);
