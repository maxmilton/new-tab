import { clone, h, type RefsOf } from "stage1";
import { compile } from "stage1/src/macro.ts" with { type: "macro" };

export interface LinkProps {
  readonly title: string;
  readonly url: string;
}

export type LinkComponent = typeof view;

type Refs = RefsOf<typeof meta>;

const meta = compile(/* html */ `
  <a>
    <img @img decoding=async>
    @text
  </a>
`);
const view = h(meta.html);

export const Link = (props: LinkProps): LinkComponent => {
  const root = clone(view);

  // Access DOM nodes directly (without stage1 collect function) to improve
  // performance. This component is rendered frequently so keep overhead low.

  (root.firstChild as Refs["@img"]).src =
    "_favicon?size=16&pageUrl=" + encodeURIComponent((root.href = props.url));
  // oxlint-disable-next-line no-multi-assign
  root.title = (root.lastChild as Refs["@text"]).data = props.title;

  return root;
};
