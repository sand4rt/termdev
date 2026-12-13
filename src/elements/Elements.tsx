import type { KeyEvent } from "@opentui/core";
import { clamp } from "../tree.ts";
import { Rows, movementTarget } from "../Rows.tsx";
import { classifyDomLine, highlightElementsLine, parseDomLineId, type DomApi, type UseDomTreeResult } from "./dom.ts";

type ElementsPanelProps = {
  dom: UseDomTreeResult;
  focused: boolean;
  visible: number;
  columns: number;
  onHoverLine: (lineId: string | null) => void;
  onClickLine: (lineId: string) => void;
};

export function ElementsPanel(props: ElementsPanelProps) {
  const dom = props.dom;
  return (
    <Rows
      lines={dom.flatDom()}
      scrollTop={dom.domScrollTop()}
      visible={props.visible}
      selectedId={dom.selectedDomNodeId()}
      focused={props.focused}
      columns={props.columns}
      classify={classifyDomLine}
      highlight={highlightElementsLine}
      onHoverLine={props.onHoverLine}
      onClickLine={props.onClickLine}
    />
  );
}

export type ElementsKeyContext = {
  dom: UseDomTreeResult;
  page: number;
  api: DomApi;
  getOuterHTML: (nodeId: number) => Promise<string>;
  copy: (text: string, what?: string) => void;
  reload: () => void;
  clearHover: () => void;
  setStatus: (status: string) => void;
};

/** Keys for the focused Elements tab. Returns true if the key was handled. */
export function handleElementsKey(key: KeyEvent, input: string, ctx: ElementsKeyContext): boolean {
  const dom = ctx.dom;
  const flat = dom.flatDom();

  const target = movementTarget(key, input, dom.selectedDomIndex(), ctx.page);
  if (target != null) {
    if (flat.length) {
      ctx.clearHover();
      dom.setSelectedDomNodeId(flat[clamp(target, 0, flat.length - 1)]?.nodeId ?? null);
    }
    return true;
  }

  if (input === "z" || key.name === "return") {
    void dom.toggleDomExpandSelected(ctx.api);
    return true;
  }

  switch (input) {
    case "Z":
      dom.collapseDomSelectedRegion();
      return true;
    case "y": {
      const id = parseDomLineId(dom.selectedDomNodeId());
      if (id == null) return true;
      void ctx
        .getOuterHTML(id)
        .then((html) => ctx.copy(html, "outerHTML"))
        .catch((err) => ctx.setStatus(`copy failed: ${String(err)}`));
      return true;
    }
    case "c":
      ctx.reload();
      ctx.setStatus("elements reloaded");
      return true;
    case "/":
      return true;
  }
  return false;
}
