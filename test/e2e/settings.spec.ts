import type { Page } from "@playwright/test";
import type { ThemesData } from "#/types.ts";
import { expect, test } from "./fixtures.ts";

const getTheme = (page: Page, theme: "auto" | "dark") =>
  page.evaluate(async (name) => {
    const response = await fetch("themes.json");
    const themes = (await response.json()) as ThemesData;
    return themes[name];
  }, theme);

/** Whether the page is expected to request `url` as a `type` resource. */
function isExpected(origin: string, url: string, type: string): boolean {
  return (
    (type === "document" && url === `${origin}/settings.html`)
    || (type === "stylesheet" && url === `${origin}/settings.css`)
    || (type === "script" && url === `${origin}/settings.js`)
    || (type === "fetch" && url === `${origin}/themes.json`)
  );
}

test.describe("settings page", () => {
  test("has title and does not redirect", async ({ page, extensionId }) => {
    await page.goto(`chrome-extension://${extensionId}/settings.html`);
    await expect(page).toHaveTitle("New Tab");
    await expect(page).toHaveURL(`chrome-extension://${extensionId}/settings.html`); // didn't redirect
  });

  test("renders headings", async ({ page, extensionId }) => {
    await page.goto(`chrome-extension://${extensionId}/settings.html`);
    expect(await page.locator("h1").all()).toHaveLength(0);
    const h2 = await page.locator("h2").all();
    await expect(h2[0]).toHaveText("Experimental");
    await expect(h2[0]).toBeAttached();
    expect(h2).toHaveLength(1);
    const h3 = await page.locator("h3").all();
    await expect(h3[0]).toHaveText("Sync Settings");
    await expect(h3[0]).toBeAttached();
    expect(h3).toHaveLength(1);
  });

  test("renders setting labels in order", async ({ page, extensionId }) => {
    await page.goto(`chrome-extension://${extensionId}/settings.html`);
    const labels = await page.locator("label").all();
    await expect(labels[0]).toHaveText("Theme");
    await expect(labels[1]).toHaveText("Show bookmarks bar");
    await expect(labels[2]).toHaveText("Sections");
    await expect(labels[3]).toHaveText("Reset");
    await expect(labels[4]).toHaveText("Automatically sync settings");
    await expect(labels[0]).toBeAttached();
    await expect(labels[1]).toBeAttached();
    await expect(labels[2]).toBeAttached();
    await expect(labels[3]).toBeAttached();
    await expect(labels[4]).toBeAttached();
    expect(labels).toHaveLength(5);
  });

  test("reorders sections by dragging", async ({ page, extensionId }) => {
    await page.goto(`chrome-extension://${extensionId}/settings.html`);
    const enabled = page.locator(".item-list").first();
    await enabled
      .getByText("Open Tabs", { exact: true })
      .dragTo(enabled.getByText("Top Sites", { exact: true }), { targetPosition: { x: 8, y: 4 } });
    await expect(enabled.locator("li")).toHaveText([
      "Bookmarks(search only)",
      "History(search only)",
      "Open Tabs",
      "Top Sites",
      "Recently Closed Tabs",
    ]);
  });

  test("drops below the last section to append", async ({ page, extensionId }) => {
    await page.goto(`chrome-extension://${extensionId}/settings.html`);
    const rows = page.locator(".item-list").first().locator("li");
    const disabled = page.locator(".item-list").last();
    await rows.first().dragTo(disabled);
    const last = rows.last();
    const height = await last.evaluate((row) => row.clientHeight);
    await disabled.locator("li").dragTo(last, { targetPosition: { x: 8, y: height - 2 } });
    await expect(rows.last()).toHaveText("Open Tabs");
  });

  test("moves a section between lists", async ({ page, extensionId }) => {
    await page.goto(`chrome-extension://${extensionId}/settings.html`);
    const enabled = page.locator(".item-list").first();
    const disabled = page.locator(".item-list").last();
    await enabled.getByText("Open Tabs", { exact: true }).dragTo(disabled);
    await expect(enabled.locator("li")).toHaveCount(4);
    await expect(disabled.locator("li")).toHaveText(["Open Tabs"]);
    await disabled
      .getByText("Open Tabs", { exact: true })
      .dragTo(enabled.locator("li").first(), { targetPosition: { x: 8, y: 4 } });
    await expect(disabled.locator("li")).toHaveCount(0);
    await expect(enabled.locator("li").first()).toHaveText("Open Tabs");
  });

  test("reset restores the default section order", async ({ page, extensionId }) => {
    await page.goto(`chrome-extension://${extensionId}/settings.html`);
    const enabled = page.locator(".item-list").first();
    const disabled = page.locator(".item-list").last();
    await enabled.getByText("Open Tabs", { exact: true }).dragTo(disabled);
    await expect(disabled.locator("li")).toHaveText(["Open Tabs"]);
    await page.getByRole("button", { name: "Reset all settings" }).click();
    await expect(disabled.locator("li")).toHaveCount(0);
    await expect(enabled.locator("li")).toHaveText([
      "Open Tabs",
      "Bookmarks(search only)",
      "History(search only)",
      "Top Sites",
      "Recently Closed Tabs",
    ]);
  });

  // accepted tradeoff: visual regression
  test("matches screenshot", async ({ page, extensionId }) => {
    await page.goto(`chrome-extension://${extensionId}/settings.html`);
    await expect(page).toHaveScreenshot("settings-default.png");
  });

  test("has no console messages", async ({ page, extensionId }) => {
    const themes = page.waitForResponse(`chrome-extension://${extensionId}/themes.json`);
    await page.goto(`chrome-extension://${extensionId}/settings.html`);
    await themes; // last async load step finished
    expect(await page.consoleMessages()).toHaveLength(0);
  });

  test("has no unhandled errors", async ({ page, extensionId }) => {
    const themes = page.waitForResponse(`chrome-extension://${extensionId}/themes.json`);
    await page.goto(`chrome-extension://${extensionId}/settings.html`);
    await themes; // last async load step finished
    expect(await page.pageErrors()).toHaveLength(0);
  });

  test("makes no external or unexpected requests", async ({ page, extensionId }) => {
    await page.goto(`chrome-extension://${extensionId}/settings.html`, {
      waitUntil: "networkidle",
    });
    const rawRequests = await page.requests();
    const requests = rawRequests.map((req) => ({
      url: req.url(),
      type: req.resourceType(),
    }));
    const expected = requests.filter((req) =>
      isExpected(`chrome-extension://${extensionId}`, req.url, req.type),
    );
    const unexpected = requests.filter(
      (req) => !isExpected(`chrome-extension://${extensionId}`, req.url, req.type),
    );

    expect(unexpected).toEqual([]); // guard: lists the offending requests
    expect(unexpected).toHaveLength(0);
    expect(expected).toHaveLength(4);
  });
});

test.describe("settings sync", () => {
  test("pull persists and renders the remote preferences", async ({ page, extensionId }) => {
    await page.goto(`chrome-extension://${extensionId}/settings.html`);
    const remote = { ts: 123, data: { n: "dark", b: true, o: ["Top Sites", "Open Tabs"] } };
    await page.evaluate(async (snapshot) => {
      await chrome.storage.local.set({ s: true });
      await chrome.storage.sync.set(snapshot);
    }, remote);
    await page.reload();
    await page.getByRole("button", { name: "Pull now" }).click();
    const checkSettings = async () => {
      await expect(page.locator("select")).toHaveValue("dark");
      await expect(page.getByLabel("Show bookmarks bar")).not.toBeChecked();
      const lists = page.locator(".item-list");
      await expect(lists.first().locator("li")).toHaveText(["Top Sites", "Open Tabs"]);
      await expect(lists.last().locator("li")).toHaveText([
        "Bookmarks(search only)",
        "History(search only)",
        "Recently Closed Tabs",
      ]);
    };
    await checkSettings();
    await page.reload();
    await checkSettings();
    const dark = await getTheme(page, "dark");
    expect(await page.evaluate(() => chrome.storage.local.get(["n", "b", "o", "s", "t"]))).toEqual({
      ...remote.data,
      s: true,
      t: dark,
    });
    await expect(page.getByRole("button", { name: "Pull now" })).toBeEnabled();
    expect(await page.evaluate(() => chrome.storage.sync.get())).toEqual(remote);
  });

  test("empty snapshot restores defaults and preserves local-only data", async ({
    page,
    extensionId,
  }) => {
    await page.goto(`chrome-extension://${extensionId}/settings.html`);
    await page.evaluate(async () => {
      await chrome.storage.local.set({ n: "dark", b: true, o: [], s: true, extra: 1 });
      await chrome.storage.sync.set({ ts: 123, data: {} });
    });
    await page.reload();
    await page.getByRole("button", { name: "Pull now" }).click();
    await expect(page.getByLabel("Show bookmarks bar")).toBeChecked();
    await expect(page.locator(".item-list").first().locator("li")).toHaveCount(5);
    const auto = await getTheme(page, "auto");
    expect(
      await page.evaluate(() => chrome.storage.local.get(["n", "b", "o", "t", "s", "extra"])),
    ).toEqual({ t: auto, s: true, extra: 1 });
  });

  test("automatic sync persists locally and pulls an explicitly empty order", async ({
    page,
    extensionId,
  }) => {
    await page.goto(`chrome-extension://${extensionId}/settings.html`);
    await page.evaluate(() => chrome.storage.sync.set({ ts: 123, data: { o: [] } }));
    await page.reload();
    const toggle = page.getByLabel("Automatically sync settings");
    await toggle.check();
    await expect(page.locator(".item-list").last().locator("li")).toHaveCount(5);
    await page.reload();
    await expect(toggle).toBeChecked();
    await expect(page.locator(".item-list").first().locator("li")).toHaveCount(0);
    expect(await page.evaluate(() => chrome.storage.local.get(["s", "o"]))).toEqual({
      s: true,
      o: [],
    });
    await toggle.uncheck();
    await expect.poll(() => page.evaluate(() => chrome.storage.local.get("s"))).toEqual({});
    await page.reload();
    await expect(toggle).not.toBeChecked();
  });
});
