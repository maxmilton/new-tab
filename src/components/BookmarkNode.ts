import { append, clone, create, h } from "stage1";
import { compile } from "stage1/src/macro.ts" with { type: "macro" };
import { chromeBookmarks } from "#/utils.ts";
import { Link, type LinkComponent, type LinkProps } from "./Link.ts";

export type BookmarkTreeNode = Omit<chrome.bookmarks.BookmarkTreeNode, "syncing">;

type FolderPopupComponent = typeof folderPopupView;

const CLOSE_DELAY_MS = 600;
let emptyPopup: HTMLDivElement | undefined;
let arrow: SVGElement | undefined;

const folderPopupView = create("div");
folderPopupView.className = "p";

const FolderPopup = (children: readonly BookmarkTreeNode[]): FolderPopupComponent => {
  const root = clone(folderPopupView);

  if (children.length) {
    // oxlint-disable-next-line no-use-before-define
    children.forEach((item) => append(BookmarkNode(item, true), root));
  } else {
    append((emptyPopup ??= h(compile(/* html */ "<div id=e>(empty)</div>").html)), root);
  }

  return root;
};

type FolderComponent = typeof folderView & {
  $$closePopup: () => void;
};

const folderView = create("div");
folderView.className = "f";

export const Folder = (
  props: BookmarkTreeNode,
  isNested?: boolean,
  children: () => readonly BookmarkTreeNode[] | Promise<readonly BookmarkTreeNode[]> = () =>
    chromeBookmarks.getChildren(props.id),
): FolderComponent => {
  const root = clone(folderView) as FolderComponent;
  let popup: FolderPopupComponent | null;
  let timer: number | Timer;

  const clearTimer = () => clearTimeout(timer);

  const resetTimer = () => {
    clearTimer();
    timer = setTimeout(root.$$closePopup, CLOSE_DELAY_MS);
  };

  root.textContent = props.title;

  if (isNested) {
    // https://github.com/tailwindlabs/heroicons/blob/master/optimized/24/outline/arrow-right.svg
    append(
      clone(
        (arrow ??= h(
          // oxlint-disable-next-line unicorn/max-nested-calls
          compile(/* html */ '<svg class=i><path d="M12 5l7 7-7 7m7-7H5"/></svg>').html,
        )),
      ),
      root,
    );
  }

  root.$$closePopup = () => {
    popup?.remove();
    popup = null;
  };

  root.onmouseover = async () => {
    clearTimer();

    if (!popup) {
      // Immediately close any folder popups on the parent level
      // oxlint-disable-next-line typescript/no-non-null-assertion
      root
        .parentNode!.querySelectorAll<FolderComponent>(".f")
        .forEach((folder) => folder.$$closePopup());

      popup = append(FolderPopup(await children()), root);

      popup.onmouseover = clearTimer;
      popup.onmouseout = resetTimer;
    }
  };

  root.onmouseout = resetTimer;

  return root;
};

export const BookmarkNode = (
  props: LinkProps | Omit<BookmarkTreeNode, "url">,
  isNested?: boolean,
): LinkComponent | FolderComponent => ("url" in props ? Link(props) : Folder(props, isNested));
