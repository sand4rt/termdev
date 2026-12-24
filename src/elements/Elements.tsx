import type { KeyEvent } from "@opentui/core";
import { clamp } from "../tree.ts";
import { COLORS } from "../theme.ts";
import { Rows, movementTarget, treeToggles } from "../Rows.tsx";
import { SidePaneView, type SideTab, type Styles } from "./StylesPane.tsx";
import { classifyDomLine, highlightElementsLine, parseDomLineId, type DomApi, type UseDomTreeResult } from "./dom.ts";

/** Below this width the side pane moves under the tree, like Chrome DevTools. */
const SIDEBAR_MIN_COLUMNS = 110;

export type SidePaneLayout = {
  dock: "right" | "bottom";
  /** Rows and columns left for the DOM tree. */
  treeRows: number;
  treeColumns: number;
  /** Size of the side pane including its border and tab strip. */
  paneRows: number;
  paneColumns: number;
};

export function sidePaneLayout(height: number, columns: number): SidePaneLayout {
  if (columns >= SIDEBAR_MIN_COLUMNS) {
    const paneColumns = clamp(Math.floor(columns * 0.4), 36, 80);
    return { dock: "right", treeRows: height, treeColumns: columns - paneColumns, paneRows: height, paneColumns };
  }
  const paneRows = Math.min(height - 3, Math.max(6, Math.floor(height * 0.45)));
  return { dock: "bottom", treeRows: height - paneRows, treeColumns: columns, paneRows, paneColumns: columns };
}

type ElementsPanelProps = {
  dom: UseDomTreeResult;
  styles: Styles;
  tab: SideTab;
  /** Which half has keyboard focus while the panel is focused. */
  paneFocused: boolean;
  focused: boolean;
  height: number;
  columns: number;
  onHoverLine: (lineId: string | null) => void;
  onClickLine: (lineId: string) => void;
  onClickStyleLine: (line: number) => void;
};

/** Rows for the styles list: minus the border (bottom dock) and the tab strip. */
export function paneListRows(layout: SidePaneLayout): number {
  return Math.max(1, layout.paneRows - (layout.dock === "bottom" ? 2 : 1));
}

export function ElementsPanel(props: ElementsPanelProps) {
  const dom = props.dom;
  const layout = () => sidePaneLayout(props.height, props.columns);
  const right = () => layout().dock === "right";
  return (
    <box flexDirection={right() ? "row" : "column"} flexGrow={1}>
      <box flexDirection="column" width={layout().treeColumns} height={layout().treeRows}>
        <Rows
          lines={dom.flatDom()}
          scrollTop={dom.domScrollTop()}
          visible={layout().treeRows}
          selectedId={dom.selectedDomNodeId()}
          focused={props.focused && !props.paneFocused}
          columns={layout().treeColumns}
          classify={classifyDomLine}
          highlight={highlightElementsLine}
          onHoverLine={props.onHoverLine}
          onClickLine={props.onClickLine}
        />
      </box>
      <box
        flexDirection="column"
        width={layout().paneColumns}
        height={layout().paneRows}
        border={[right() ? "left" : "top"]}
        borderColor={props.focused && props.paneFocused ? COLORS.cyanBright : COLORS.border}
        paddingLeft={right() ? 1 : 0}
      >
        <SidePaneView
          styles={props.styles}
          tab={props.tab}
          focused={props.focused && props.paneFocused}
          width={layout().paneColumns - (right() ? 2 : 0)}
          rows={paneListRows(layout())}
          onClickLine={props.onClickStyleLine}
        />
      </box>
    </box>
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

  if (input === "h" || input === "l") {
    if (!treeToggles(input, flat[dom.selectedDomIndex()])) return true;
    input = "z";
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
