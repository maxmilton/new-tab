import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { compile, DECLARATION, lookup, walk } from "@maxmilton/test-utils/css";
import { performanceSpy } from "@maxmilton/test-utils/spy";
import type { UserStorageData } from "#/types.ts";
import { DEFAULT_SECTION_ORDER } from "#/utils.ts";
import { consoleSpy, reset } from "../setup.ts";

// Completely reset DOM and global state between tests
afterEach(reset);

const SCRIPT_PATH = Bun.resolveSync("./dist/newtab.js", ".");

async function load(mockUserSettings?: UserStorageData) {
  if (mockUserSettings) {
    mockUserSettings.t ??= "";
    chrome.storage.local.get = () => Promise.resolve(mockUserSettings);
  }

  // Workaround for hack in src/BookmarkBar.ts that waits for styles to be loaded
  document.head.appendChild(document.createElement("style"));

  // Cache-bust the dynamic import so each test gets a fresh module instance.
  await import(`${SCRIPT_PATH}?bust=${Bun.nanoseconds()}`);
  await happyDOM.waitUntilComplete();
}

describe.serial("newtab app", () => {
  test("renders a non-trivial body", async () => {
    expect.assertions(1);
    await load();
    expect(document.body.getHTML().length).toBeGreaterThan(1000);
  });

  test("mounts search, bookmark bar and menu", async () => {
    expect.assertions(4);
    await load();
    expect(document.body.querySelector("#b")).toBeTruthy();
    expect(document.body.querySelector("#s")).toBeTruthy();
    expect(document.body.querySelector("#m")).toBeTruthy();
    expect(document.body.querySelector("#d")).toBeTruthy();
  });

  test("renders sections in default order", async () => {
    expect.assertions(2);
    await load();
    const headings = [...document.body.querySelectorAll("h2")].map((h2) => h2.textContent);
    expect(headings).toHaveLength(5);
    expect(headings).toEqual([
      "Open Tabs",
      "Bookmarks",
      "History",
      "Top Sites",
      "Recently Closed Tabs",
    ]);
  });

  test("does not call any console methods", async () => {
    expect.assertions(2);
    const check = consoleSpy();
    await load();
    check();
    expect(happyDOM.virtualConsolePrinter.read()).toBeArrayOfSize(0); // errors reported by happy-dom
  });

  test("does not call any performance methods", async () => {
    expect.assertions(10); // one per spied performance method
    const check = performanceSpy();
    await load();
    check();
  });

  test("does not call fetch()", async () => {
    expect.assertions(1);
    using spy = spyOn(global, "fetch");
    await load();
    expect(spy).not.toHaveBeenCalled();
  });

  test("gets stored user settings once", async () => {
    expect.assertions(1);
    using spy = spyOn(chrome.storage.local, "get");
    await load();
    expect(spy).toHaveBeenCalledTimes(1);
  });

  test("hides bookmark bar when storage.b is true", async () => {
    expect.assertions(1);
    await load({ t: "", b: true });
    expect(document.body.querySelector("#b")).toBeFalsy();
  });

  test("shows bookmark bar when storage.b is false", async () => {
    expect.assertions(1);
    await load({ t: "", b: false });
    expect(document.body.querySelector("#b")).toBeTruthy();
  });

  test("renders sections in the order given by storage.o", async () => {
    expect.assertions(1);
    const order = DEFAULT_SECTION_ORDER.toReversed();
    await load({ t: "", o: order });
    const headings = [...document.body.querySelectorAll("h2")].map((h2) => h2.textContent);
    expect(headings).toEqual(order);
  });
});

// TODO: Test themes logic
const css = await Bun.file("dist/newtab.css").text();

describe("CSS", () => {
  const ast = compile(css);

  test("does not contain any @media queries", () => {
    expect.assertions(1);
    expect(css).not.toInclude("@media");
  });

  test("does not contain any @font-face rules", () => {
    expect.assertions(1);
    expect(css).not.toInclude("@font-face");
  });

  test("does not contain any @import rules", () => {
    expect.assertions(1);
    expect(css).not.toInclude("@import");
  });

  test("does not contain any comments", () => {
    expect.assertions(4);
    expect(css).not.toInclude("/*");
    expect(css).not.toInclude("*/");
    expect(css).not.toInclude("//"); // inline comments or URL protocol
    expect(css).not.toInclude("<!");
  });

  test('does not contain ":root"', () => {
    expect.assertions(1);
    expect(css).not.toInclude(":root");
  });

  test("compiled AST is not empty", () => {
    expect.assertions(1);
    expect(ast).not.toBeEmpty();
  });

  test('does not have any rules with a ":root" selector', () => {
    expect.assertions(1);
    const elements = lookup(ast, ":root");
    expect(elements).toBeUndefined();
  });

  // CSS custom properties (variables) should only defined in themes
  test("does not have any CSS variable declarations", () => {
    expect.assertions(1);
    let found = 0;
    walk(ast, (element) => {
      // oxlint-disable-next-line bun:test/no-conditional-in-test
      if (element.type === DECLARATION && (element.props as string).startsWith("--")) {
        found += 1;
      }
    });
    expect(found).toBe(0);
  });
});
