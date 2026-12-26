import type { BrowserContext, Page } from "@playwright/test";
import lz from "lz-string";
import type { Server } from "../server";
import {
  changeSettings,
  expect,
  FULL_VIEW,
  openWindow,
  OPTIONS,
  sessionRows,
  test,
  windowUrls,
} from "./fixtures";

/** Saves Alpha and Beta in the view's window plus Gamma in a second one, then closes all three. */
async function saveTwoWindowsAndClose(
  context: BrowserContext,
  view: Page,
  server: Server,
) {
  await openWindow(view, [server.url("Gamma")]);

  await expect(
    view.getByRole("button", { name: /^Current session/ }),
  ).toContainText("2 windows · 3 tabs");

  await view.getByRole("button", { name: "Save", exact: true }).click();
  await expect(sessionRows(view)).toContainText("2 windows · 3 tabs");

  for (const page of context.pages()) if (page !== view) await page.close();

  await expect.poll(() => windowUrls(view)).toHaveLength(1);
}

/*
 * Playwright reports every tab as visible, so a restored stub would redirect at
 * once. Stub pages get a visibility of their own instead, hidden until shown.
 */
function hideStubs(context: BrowserContext) {
  return context.addInitScript(() => {
    if (location.pathname !== "/src/discarded/index.html") return;

    let state = "hidden";

    Object.defineProperty(document, "visibilityState", { get: () => state });

    addEventListener("test:show", () => {
      state = "visible";
      document.dispatchEvent(new Event("visibilitychange"));
    });
  });
}

test("restores a session into new windows", async ({
  context,
  view,
  server,
  extensionUrl,
  openTabs,
  openView,
}) => {
  await openTabs("Alpha", "Beta");
  await openView();
  await changeSettings(view, { discarded: false });
  await saveTwoWindowsAndClose(context, view, server);

  const rows = sessionRows(view);

  await rows.hover();
  await rows.getByRole("button", { name: "Restore session" }).click();

  // Windows are created concurrently, so their order is not fixed.
  await expect
    .poll(async () => (await windowUrls(view)).map(String).sort())
    .toEqual(
      [
        [extensionUrl(FULL_VIEW)],
        [server.url("Alpha"), server.url("Beta")],
        [server.url("Gamma")],
      ]
        .map(String)
        .sort(),
    );
});

test("restores into new windows unloaded, apart from each active tab", async ({
  context,
  view,
  server,
  extensionUrl,
  openTabs,
  openView,
}) => {
  await hideStubs(context);
  await openTabs("Alpha", "Beta");
  await openView();
  await saveTwoWindowsAndClose(context, view, server);

  const rows = sessionRows(view);

  await rows.hover();
  await rows.getByRole("button", { name: "Restore session" }).click();

  const stub = `${extensionUrl("src/discarded/index.html")}?`;
  const describe = (url: string) =>
    url.startsWith(stub)
      ? `unloaded ${new URL(url).searchParams.get("url")}`
      : url;

  // Alpha and Beta were saved behind the view; Gamma was its window's active tab.
  await expect
    .poll(async () =>
      (await windowUrls(view)).map((urls) => String(urls.map(describe))).sort(),
    )
    .toEqual(
      [
        extensionUrl(FULL_VIEW),
        `unloaded ${server.url("Alpha")},unloaded ${server.url("Beta")}`,
        server.url("Gamma"),
      ].sort(),
    );
});

test("opens one saved window in a new window", async ({
  view,
  server,
  extensionUrl,
  openTabs,
  openView,
}) => {
  const tabs = await openTabs("Alpha", "Beta");
  await openView();
  await changeSettings(view, { discarded: false });
  await expect(view.getByRole("link")).toHaveText(["Alpha", "Beta"]);
  await view.getByRole("button", { name: "Save", exact: true }).click();
  await expect(view.getByText(/^Saved /)).toBeVisible();

  for (const tab of tabs) await tab.close();

  await view.getByRole("button", { name: "Open in a new window" }).click();

  await expect
    .poll(() => windowUrls(view))
    .toEqual([
      [extensionUrl(FULL_VIEW)],
      [server.url("Alpha"), server.url("Beta")],
    ]);
});

test("opens a session in this window", async ({
  context,
  view,
  server,
  extensionUrl,
  openTabs,
  openView,
}) => {
  await openTabs("Alpha", "Beta");
  await openView();
  await changeSettings(view, { discarded: false });
  await saveTwoWindowsAndClose(context, view, server);

  const rows = sessionRows(view);

  await rows.hover();
  await rows.getByRole("button", { name: "Open in this window" }).click();

  await expect(view.getByRole("status")).toContainText(
    "Opened 3 tabs in this window",
  );
  await expect
    .poll(() => windowUrls(view))
    .toEqual([
      [
        extensionUrl(FULL_VIEW),
        server.url("Alpha"),
        server.url("Beta"),
        server.url("Gamma"),
      ],
    ]);
});

test("restores tabs unloaded and loads each one when it is shown", async ({
  context,
  view,
  server,
  extensionUrl,
  openTabs,
  openView,
}) => {
  await hideStubs(context);

  const tabs = await openTabs("Alpha", "Beta");
  await openView();
  await expect(view.getByRole("link")).toHaveText(["Alpha", "Beta"]);
  await view.getByRole("button", { name: "Save", exact: true }).click();

  const rows = sessionRows(view);

  await expect(rows).toContainText("1 window · 2 tabs");

  for (const tab of tabs) await tab.close();

  await rows.hover();
  await rows.getByRole("button", { name: "Open in this window" }).click();

  const stub = `${extensionUrl("src/discarded/index.html")}?url=`;

  const stubFor = (name: string) =>
    context
      .pages()
      .find(
        (page) =>
          page.url().startsWith(stub) &&
          new URL(page.url()).searchParams.get("url") === server.url(name),
      );

  await expect.poll(() => stubFor("Alpha") && stubFor("Beta")).toBeTruthy();

  const alpha = stubFor("Alpha")!;
  const beta = stubFor("Beta")!;

  // The stub stands in for the page: its title, not its address.
  await expect(alpha).toHaveTitle("Alpha");
  await expect(beta).toHaveTitle("Beta");

  // An unloaded tab still counts as the page it stands for.
  await view.getByRole("button", { name: /^Current session/ }).click();
  await expect(view.getByRole("link", { name: "Beta" })).toHaveAttribute(
    "href",
    server.url("Beta"),
  );

  await alpha.evaluate(() => dispatchEvent(new Event("test:show")));

  await expect(alpha).toHaveURL(server.url("Alpha"));
  await expect(alpha.getByRole("heading", { name: "Alpha" })).toBeVisible();
  expect(beta.url()).toContain(stub);
});

test("shows and restores favicons from old and new backups", async ({
  context,
  view,
  server,
  extensionUrl,
  openView,
}) => {
  await hideStubs(context);

  const icon = (color: string) =>
    `data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'><rect width='16' height='16' fill='${color}'/></svg>`;

  const tab = (id: number, name: string, favIconUrl: string) => ({
    id,
    title: name,
    url: server.url(name),
    favIconUrl,
    active: false,
  });

  await openView(`${OPTIONS}#backup`);
  await view.getByLabel("Import sessions").setInputFiles({
    name: "icons.tab.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        tabitha: 1,
        sessions: [
          {
            id: "00000000-0000-4000-8000-000000000001",
            title: "Icons",
            dateSaved: 1,
            windowsNumber: 1,
            tabsNumber: 2,
            windows: [
              {
                id: 1,
                tabs: [
                  // Compressed is how v0.2.0 and earlier stored icons.
                  tab(1, "Old", lz.compress(icon("red"))),
                  tab(2, "New", icon("blue")),
                ],
              },
            ],
          },
        ],
      }),
    ),
  });
  await expect(
    view.getByRole("status").filter({ hasText: "Imported 1, skipped 0" }),
  ).toBeVisible();

  await openView();

  const rows = sessionRows(view);

  await rows.getByRole("button", { name: /1 window · 2 tabs/ }).click();
  await expect(view.getByRole("link")).toHaveText(["Old", "New"]);

  const icons = view.locator("li img");

  await expect(icons).toHaveCount(2);
  await expect(icons.nth(0)).toHaveAttribute("src", icon("red"));
  await expect(icons.nth(1)).toHaveAttribute("src", icon("blue"));

  await rows.hover();
  await rows.getByRole("button", { name: "Open in this window" }).click();

  const stub = extensionUrl("src/discarded/index.html");

  await expect
    .poll(async () =>
      (await windowUrls(view))
        .flat()
        .filter((url) => url.startsWith(stub))
        .map((url) => new URL(url).searchParams.get("icon")),
    )
    .toEqual([icon("red"), icon("blue")]);
});

test("a restore stub without an address goes nowhere", async ({
  view,
  extensionUrl,
}) => {
  // The navigate event fires as soon as a page asks to leave.
  await view.addInitScript(() => {
    const { navigation } = window as unknown as { navigation: EventTarget };

    navigation.addEventListener("navigate", () => {
      document.documentElement.dataset.leaving = "true";
    });
  });

  const stub = extensionUrl("src/discarded/index.html?title=Nowhere");

  // goto resolves on load, after the stub's script has run.
  await view.goto(stub);
  await view.evaluate(() =>
    document.dispatchEvent(new Event("visibilitychange")),
  );

  await expect(view.locator("html")).not.toHaveAttribute("data-leaving");
  await expect(view).not.toHaveTitle("Nowhere");
  expect(view.url()).toBe(stub);
});
