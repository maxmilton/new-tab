import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { compile, DECLARATION, lookup, walk } from "@maxmilton/test-utils/css";
import { performanceSpy } from "@maxmilton/test-utils/spy";
import themes from "../../dist/themes.json" with { type: "json" };
import { consoleSpy, reset } from "../setup.ts";

// Completely reset DOM and global state between tests
afterEach(reset);

const MODULE_PATH = Bun.resolveSync("./dist/settings.js", ".");

async function load() {
  const fetchMock = spyOn(global, "fetch").mockImplementation(((input: RequestInfo | URL) => {
    if (input === "themes.json") {
      return Promise.resolve(Response.json(themes));
    }
    // oxlint-disable-next-line typescript/no-base-to-string typescript/restrict-template-expressions
    throw new Error(`Unexpected fetch call: ${input}`);
  }) as typeof fetch);

  // Cache-bust the dynamic import so each test gets a fresh module instance.
  await import(`${MODULE_PATH}?bust=${Bun.nanoseconds()}`);
  await happyDOM.waitUntilComplete();

  return fetchMock;
}

describe.serial("settings app", () => {
  test("renders entire settings app", async () => {
    expect.assertions(1);
    await load();
    expect(document.body.getHTML().length).toBeGreaterThan(600);

    // TODO: More and better assertions.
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

  test("fetches only themes.json, once", async () => {
    expect.assertions(2);
    const fetchMock = await load();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith("themes.json");
  });

  test("gets stored user settings once on load", async () => {
    expect.assertions(1);
    using spy = spyOn(chrome.storage.local, "get");
    await load();
    expect(spy).toHaveBeenCalledTimes(1);
  });
});

const css = await Bun.file("dist/settings.css").text();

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
