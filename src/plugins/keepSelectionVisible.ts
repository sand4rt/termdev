import { createEffect, on, type Accessor } from "solid-js";

import { clamp } from "../tree.ts";
import type { PanelHandle } from "./api.ts";

/** Keeps the selected row of a built-in tree in view while its panel is focused. */
export function keepSelectionVisible(
  panel: PanelHandle,
  flatLen: Accessor<number>,
  selIdx: Accessor<number>,
  page: Accessor<number>,
  setTop: (fn: (top: number) => number) => void,
) {
  createEffect(
    on([panel.focused, selIdx, flatLen, page], ([focused, sel, len, visible]) => {
      if (!focused || !len || sel < 0) return;
      setTop((top) => {
        let next = clamp(top, 0, Math.max(0, len - visible));
        if (sel < next) next = sel;
        if (sel >= next + visible) next = sel - visible + 1;
        return next;
      });
    }),
  );
}
