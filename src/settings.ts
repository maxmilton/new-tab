import { append, clone, collect, h } from "stage1";
import { list } from "stage1/lite";
import { compile } from "stage1/src/macro.ts" with { type: "macro" };
import type { SectionOrderItem, SyncStorageData, ThemesData, UserStorageData } from "./types.ts";
import { DEFAULT_SECTION_ORDER, storage } from "./utils.ts";

// TODO: Show errors in the UI.

// TODO: Show a message when the user has disabled all sections.

type SectionOrder = readonly [
  enabled: readonly SectionOrderItem[],
  disabled: readonly SectionOrderItem[],
];
type ItemIndex = readonly [listIndex: 0 | 1, itemIndex: number];

const DRAG_TYPE = "text/plain";
const DEFAULT_THEME = "auto";

const { local: localStore, sync: syncStore } = chrome.storage;

// oxlint-disable-next-line unicorn/prefer-top-level-await
const themesData = fetch("themes.json").then((response) => response.json() as Promise<ThemesData>);

const hasStorageSync = async (): Promise<boolean> => {
  try {
    await syncStore.set({ _: 1 });
    await syncStore.remove("_");
    return !chrome.runtime.lastError;
  } catch {
    return false;
  }
};

const searchOnlyView = h(compile(/*html*/ '<small class="so muted">(search only)</small>').html);

// https://tabler-icons.io/i/grip-vertical
const sectionMeta = compile(/*html*/ `
  <li class=item draggable=true>
    <svg viewBox="0 0 24 24" class=icon>
      <circle cx=9 cy=5 r=1 />
      <circle cx=9 cy=12 r=1 />
      <circle cx=9 cy=19 r=1 />
      <circle cx=15 cy=5 r=1 />
      <circle cx=15 cy=12 r=1 />
      <circle cx=15 cy=19 r=1 />
    </svg>
  </li>
`);
const sectionView = h(sectionMeta.html);

interface SectionRow {
  readonly name: SectionOrderItem;
}

const sectionRow = (name: SectionOrderItem): SectionRow => ({ name });

const bindSectionLists = (
  enabled: HTMLUListElement,
  disabled: HTMLUListElement,
  onMove: (order: SectionOrder) => void,
) => {
  let currentOrder: SectionOrder;
  let dragged: ItemIndex | undefined;
  let marker: Element | undefined;

  const clearMarker = () => {
    marker?.classList.remove("over", "after");
    marker = undefined;
  };

  const endDrag = () => {
    dragged = undefined;
    clearMarker();
  };

  const sectionList = (parent: HTMLUListElement, listIndex: 0 | 1) => {
    // Each row midpoint separates the insertion slots before and after it.
    const insertionIndex = (y: number) => {
      const rows = parent.children;
      for (let i = 0; i < rows.length; ++i) {
        const rect = rows[i].getBoundingClientRect();
        if (y < rect.top + rect.height / 2) return i;
      }
      return rows.length;
    };

    parent.ondragover = (event) => {
      if (!dragged) return;
      event.preventDefault();
      // oxlint-disable-next-line typescript/no-non-null-assertion
      event.dataTransfer!.dropEffect = "move";
      const before = parent.children[insertionIndex(event.clientY)] as Element | undefined;
      const next = before ?? parent.lastElementChild;
      clearMarker();
      if (next) {
        marker = next;
        next.classList.add(before ? "over" : "after");
      }
    };
    parent.ondragleave = (event) => {
      if (!parent.contains(event.relatedTarget as Node | null)) clearMarker();
    };
    parent.ondrop = (event) => {
      if (!dragged) return;
      event.preventDefault();
      const [fromList, fromIndex] = dragged;
      let toIndex = insertionIndex(event.clientY);
      endDrag();
      if (fromList === listIndex) {
        // oxlint-disable-next-line no-plusplus
        if (fromIndex < toIndex) --toIndex;
        if (fromIndex === toIndex) return;
      }
      const order = [[...currentOrder[0]], [...currentOrder[1]]] satisfies SectionOrder;
      const [item] = order[fromList].splice(fromIndex, 1);
      order[listIndex].splice(toIndex, 0, item);
      onMove(order);
    };

    return list(parent, "name", ({ name: item }: SectionRow) => {
      const root = clone(sectionView);
      root.append(item);

      if (item === DEFAULT_SECTION_ORDER[1] || item === DEFAULT_SECTION_ORDER[2]) {
        append(clone(searchOnlyView), root);
      }

      root.ondragstart = (event) => {
        // oxlint-disable-next-line typescript/no-non-null-assertion
        event.dataTransfer!.setData(DRAG_TYPE, item);
        dragged = [listIndex, currentOrder[listIndex].indexOf(item)];
        root.classList.add("dragging");
      };

      root.ondragend = () => {
        root.classList.remove("dragging");
        endDrag();
      };

      return root;
    });
  };
  const renderEnabled = sectionList(enabled, 0);
  const renderDisabled = sectionList(disabled, 1);

  return (order: SectionOrder) => {
    renderEnabled(order[0].map(sectionRow));
    renderDisabled(order[1].map(sectionRow));
    currentOrder = order;
  };
};

const meta = compile(/*html*/ `
  <div>
    <div class=row>
      <label>Theme</label>
      <select @theme>
        <option value=auto>Automatic (light/dark)</option>
        <option value=light>Light</option>
        <option value=dark>Dark</option>
        <option value=black>Black</option>
        <option value=catppuccin-latte>Catppuccin Latte</option>
        <option value=catppuccin-frappe>Catppuccin Frappe</option>
        <option value=catppuccin-macchiato>Catppuccin Macchiato</option>
        <option value=catppuccin-mocha>Catppuccin Mocha</option>
        <option value=hacker-blue>Hacker Blue</option>
        <option value=hacker-pink>Hacker Pink</option>
        <option value=hacker-terminal>Hacker Terminal</option>
        <option value=neon-dreams>Neon Dreams</option>
        <option value=tilde-club>Tilde Club</option>
      </select>
    </div>

    <div class=row>
      <label>
        <input @bookmarks type=checkbox class=box> Show bookmarks bar
      </label>
    </div>

    <div class=row>
      <label>Sections</label>
      <fieldset>
        <legend>DISPLAY (in order)</legend>
        <ul @enabled class=item-list></ul>
      </fieldset>
      <fieldset>
        <legend>DISABLED</legend>
        <ul @disabled class=item-list></ul>
      </fieldset>
    </div>

    <div class=row>
      <label>Reset</label>
      <button @reset>Reset all settings</button>
    </div>

    <hr>

    <h2>Experimental</h2>

    <h3>Sync Settings</h3>

    <div class=row>
      @syncstatus
    </div>

    <div class=row>
      <label>
        <input @sync type=checkbox class=box disabled> Automatically sync settings
      </label>
      <small class=muted>Sync on profile startup (requires sign-in)</small>
    </div>

    <div class=row>
      <button @pull disabled>Pull now (local ⟸ sync)</button>
      <button @push disabled>Push now (local ⟹ sync)</button>
      <button @clear disabled>Reset sync data</button>
    </div>
  </div>
`);

const Settings = () => {
  const root = h(meta.html);
  const {
    [meta.ref.theme]: theme,
    [meta.ref.bookmarks]: bookmarks,
    [meta.ref.enabled]: enabled,
    [meta.ref.disabled]: disabled,
    [meta.ref.reset]: reset,
    [meta.ref.syncstatus]: syncStatus,
    [meta.ref.sync]: sync,
    [meta.ref.pull]: pull,
    [meta.ref.push]: push,
    [meta.ref.clear]: clear,
  } = collect(root, meta.p);

  let pushSyncData: ((force?: boolean) => Promise<void>) | undefined;
  const updateTheme = async (themeName: string) => {
    theme.value = themeName;

    await localStore.set({
      n: themeName,
      t: (await themesData)[themeName],
    });

    if (themeName === DEFAULT_THEME) {
      await localStore.remove("n");
    }

    void pushSyncData?.();
  };

  const saveOrder = (order: SectionOrder) => {
    // oxlint-disable-next-line no-use-before-define
    renderOrder(order);
    // When section order is same as default, we don't need to store it
    if (String(order[0]) === String(DEFAULT_SECTION_ORDER)) {
      void localStore.remove("o");
    } else {
      void localStore.set({ o: order[0] });
    }

    void pushSyncData?.();
  };

  const renderOrder = bindSectionLists(enabled, disabled, saveOrder);
  theme.onchange = () => updateTheme(theme.value);

  bookmarks.onchange = async () => {
    // oxlint-disable-next-line unicorn/prefer-ternary
    if (bookmarks.checked) {
      // When value is same as default, we don't need to store it
      await localStore.remove("b");
    } else {
      await localStore.set({ b: true });
    }

    void pushSyncData?.();
  };

  reset.onclick = () => {
    void updateTheme(DEFAULT_THEME);
    saveOrder([DEFAULT_SECTION_ORDER, []]);
  };

  const renderSettings = ({ n, b, o }: Readonly<UserStorageData>) => {
    const enabledOrder: readonly SectionOrderItem[] = o ?? DEFAULT_SECTION_ORDER;
    theme.value = n ?? DEFAULT_THEME;
    bookmarks.checked = !b;
    renderOrder([
      enabledOrder,
      DEFAULT_SECTION_ORDER.filter((item) => !enabledOrder.includes(item)),
    ]);
  };

  renderSettings(storage);

  /* ********************************** */
  // Experimental sync settings feature //
  /* ********************************** */

  sync.checked = Boolean(storage.s);

  const updateSync = ({ ts, data }: Readonly<SyncStorageData>) => {
    syncStatus.data = ts
      ? `Sync data found (last updated: ${new Date(ts).toLocaleString()})`
      : "No sync data found";

    // oxlint-disable-next-line no-multi-assign
    pull.disabled = clear.disabled = !ts;
    push.disabled = false;
    sync.disabled = false;

    const pullNow = async () => {
      if (!data) return;

      const values: Record<string, unknown> = { t: (await themesData)[data.n ?? DEFAULT_THEME] };
      const missing: string[] = [];
      for (const key of ["n", "b", "o"] as const) {
        if (data[key] === undefined) missing.push(key);
        else values[key] = data[key];
      }

      await localStore.set(values);
      if (missing.length) await localStore.remove(missing);
      renderSettings(data);
    };

    pull.onclick = pullNow;

    sync.onchange = async () => {
      if (sync.checked) {
        await localStore.set({ s: true });
        await pullNow();
      } else {
        await localStore.remove("s");
      }
    };

    pushSyncData = async (shouldForceUpdate?: boolean) => {
      const { t: _t, s, ...rest } = await localStore.get<UserStorageData>();

      if (shouldForceUpdate || s) {
        const newSyncData: SyncStorageData = {
          data: rest,
          ts: Date.now(),
        };
        void syncStore.set(newSyncData);
        updateSync(newSyncData);
      }
    };

    // oxlint-disable-next-line typescript/no-non-null-assertion
    push.onclick = () => pushSyncData!(true);

    clear.onclick = () => {
      void syncStore.clear();
      updateSync({});
    };
  };

  void hasStorageSync().then((canSync) => {
    if (canSync) {
      syncStore.get<SyncStorageData>(updateSync);
      // TODO: Listen for sync data changes?
      // syncStore.onChanged.addListener((changes) => {});
    } else {
      syncStatus.data = "Not signed in or sync not supported";
    }
  });

  return root;
};

append(Settings(), document.body);
