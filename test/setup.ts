import "@maxmilton/test-utils/extend";
import { expect, mock, spyOn } from "bun:test";

// TODO: Remove this temp workaround. Add things from this file to `@maxmilton/test-utils` instead.
// Used by `debug()` in @maxmilton/test-utils/dom
global.$console = console;

function asyncReturn<T>(value: T) {
  function call(...args: [...unknown[], (result: T) => void]): void;
  function call(...args: unknown[]): Promise<T>;
  function call(...args: unknown[]): Promise<T> | undefined {
    const callback = args.at(-1);

    if (typeof callback === "function") {
      // oxlint-disable-next-line promise/prefer-await-to-callbacks
      (callback as (result: T) => void)(value);
      return;
    }

    return Promise.resolve(value);
  }

  return call;
}

function setupMocks(): void {
  // @ts-expect-error - noop stub
  global.performance.mark = () => {};
  // @ts-expect-error - noop stub
  global.performance.measure = () => {};

  // oxlint-disable-next-line unicorn/no-useless-undefined
  const noReturnValue = asyncReturn(undefined);

  global.chrome = {
    // @ts-expect-error - partial mock
    bookmarks: {
      getChildren: asyncReturn<chrome.bookmarks.BookmarkTreeNode[]>([]),
      search: asyncReturn<chrome.bookmarks.BookmarkTreeNode[]>([]),
    },
    // @ts-expect-error - partial mock
    history: {
      search: asyncReturn<chrome.history.HistoryItem[]>([]),
    },
    runtime: {
      // @ts-expect-error - partial mock
      onInstalled: {
        addListener: () => {},
      },
      // @ts-expect-error - partial mock
      onStartup: {
        addListener: () => {},
      },
      openOptionsPage: noReturnValue,
    },
    // @ts-expect-error - partial mock
    sessions: {
      getRecentlyClosed: asyncReturn<chrome.sessions.Session[]>([]),
    },
    storage: {
      // @ts-expect-error - partial mock
      local: {
        get: asyncReturn({ t: "" }),
        remove: noReturnValue,
        set: noReturnValue,
      },
      // @ts-expect-error - partial mock
      sync: {
        clear: noReturnValue,
        get: asyncReturn({}),
        remove: noReturnValue,
        set: noReturnValue,
      },
    },
    tabs: {
      // @ts-expect-error - partial mock
      create: asyncReturn({}),
      // @ts-expect-error - partial mock
      getCurrent: asyncReturn({}),
      // @ts-expect-error - partial mock
      onMoved: {
        addListener: () => {},
      },
      // @ts-expect-error - partial mock
      onRemoved: {
        addListener: () => {},
      },
      // @ts-expect-error - partial mock
      onUpdated: {
        addListener: () => {},
      },
      query: asyncReturn<chrome.tabs.Tab[]>([]),
      remove: noReturnValue,
      // @ts-expect-error - partial mock
      update: asyncReturn<chrome.tabs.Tab>({}),
    },
    topSites: {
      get: asyncReturn<chrome.topSites.MostVisitedURL[]>([]),
    },
    windows: {
      // @ts-expect-error - partial mock
      update: asyncReturn({}),
    },
  };
}

/** Resets the DOM and all mocks; test files can share a single window. */
export async function reset(): Promise<void> {
  mock.restore();

  // Undefined in test files which use the node environment
  // oxlint-disable-next-line typescript/no-unnecessary-condition
  if (global.happyDOM) {
    await happyDOM.abort();
    // Set here because bunfig.toml doesn't support environment options
    happyDOM.setURL("chrome-extension://cpcibnbdmpmcmnkhoiilpnlaepkepknb/");
    happyDOM.settings.device.prefersColorScheme = "light";
    happyDOM.virtualConsolePrinter.clear();
    document.head.replaceChildren();
    document.body.replaceChildren();
    document.adoptedStyleSheets = [];
    document.onclick = null; // set in src/newtab.ts
    window.onresize = null; // set in src/components/BookmarkBar.ts
  }

  setupMocks();
}

/**
 * Spies on every console method.
 *
 * @returns A function which asserts that none were called (1 assertion).
 */
export function consoleSpy(): () => void {
  const methods = (Object.keys(console) as (keyof Console)[]).filter(
    (key) => key !== "Console" && typeof console[key] === "function",
  );
  const spies = methods.map((method) => spyOn(console, method));

  return /** Check */ () => {
    const calls = spies.flatMap((spy) => spy.mock.calls);
    for (const spy of spies) spy.mockRestore();
    expect(calls).toBeEmpty();
  };
}

await reset();
