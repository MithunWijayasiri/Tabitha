// Saves from the popup and the context menu, then walks the palette, full view and options page.
import assert from "node:assert/strict";

export default async (s) => {
  const header = `document.querySelector('header p').textContent.replace(/\\s+/g, ' ')`;
  const selectedRow = `Boolean(document.querySelector('li[class*=bg-accent-soft]'))`;
  const shows = (view, pattern) =>
    s.until(
      async () => pattern.test(await view.evaluate(header)),
      `header ${pattern}`,
    );

  const alpha = await s.openTab(s.url("Alpha"));
  await s.openTab(s.url("Beta"));

  const popup = await s.openPopup();
  await shows(popup, /0 sessions/);
  await popup.screenshot("1-popup-empty");

  await popup.click(s.button("Save"));
  await shows(popup, /1 session\b/);
  await popup.screenshot("2-popup-saved");

  await s.press("Control", "k");
  await s.type("full view");
  const commands = await popup.evaluate(
    `[...document.querySelectorAll('[role=option]')].map((o) => o.textContent.trim())`,
  );
  assert.deepEqual(commands, ["Open full view"]);
  await popup.screenshot("3-popup-palette");
  await s.press("Enter");

  const fullView = await s.tab("?tab=true");
  await shows(fullView, /1 session\b/);

  await alpha.contextMenu(`document.querySelector('h1')`, "Save window");
  await shows(fullView, /2 sessions/);
  // Shortcuts go to the focused view, so click into it first.
  await fullView.click(`document.querySelector('header h1')`);
  await s.press("c");
  await s.until(
    async () => !(await fullView.evaluate(selectedRow)),
    "current session selected",
  );
  await s.press("e");
  await s.until(
    () => fullView.evaluate(selectedRow),
    "a saved session is selected",
  );
  await fullView.screenshot("4-full-view");

  const options = await s.openTab("src/options/index.html#backup");
  await options.screenshot("5-options-backup");
  s.log("saved", await fullView.evaluate(header));
};
