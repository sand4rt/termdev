import type { KeyEvent } from "@opentui/core";
import { clamp } from "../tree.ts";
import { COLORS } from "../theme.ts";
import { Rows, movementTarget, type LineStyle, treeToggles } from "../Rows.tsx";
import { GROUP_TITLES, type UseApplicationResult } from "./tree.ts";
import { SECTION_TITLES } from "./sources.ts";

type ApplicationPanelProps = {
  app: UseApplicationResult;
  focused: boolean;
  visible: number;
  columns: number;
  onHoverLine: (lineId: string | null) => void;
  onClickLine: (lineId: string) => void;
};

export function classifyAppLine(line: string): LineStyle {
  if (GROUP_TITLES.includes(line)) return { color: COLORS.greenBright };
  if (SECTION_TITLES.has(line)) return { color: COLORS.blue };
  if (line.startsWith("»")) return { color: COLORS.magentaBright };
  if (line.startsWith("error") || line.startsWith("installability")) return { color: COLORS.red };
  if (line.startsWith("(")) return { dim: true };
  if (/^[^\s=][^=]* = /.test(line)) return { color: COLORS.cyan };
  return {};
}

export function ApplicationPanel(props: ApplicationPanelProps) {
  const app = props.app;
  return (
    <Rows
      lines={app.flatApp()}
      scrollTop={app.appScrollTop()}
      visible={props.visible}
      selectedId={app.selectedAppNodeId()}
      focused={props.focused}
      columns={props.columns}
      classify={classifyAppLine}
      onHoverLine={props.onHoverLine}
      onClickLine={props.onClickLine}
    />
  );
}

export type ApplicationKeyContext = {
  app: UseApplicationResult;
  page: number;
  copy: (text: string, what?: string) => void;
  reload: () => void;
  setStatus: (status: string) => void;
};

/** Keys for the focused Application tab. Returns true if the key was handled. */
export function handleApplicationKey(key: KeyEvent, input: string, ctx: ApplicationKeyContext): boolean {
  const app = ctx.app;
  const flat = app.flatApp();

  const target = movementTarget(key, input, app.selectedAppIndex(), ctx.page);
  if (target != null) {
    if (flat.length) app.setSelectedAppNodeId(flat[clamp(target, 0, flat.length - 1)]?.nodeId ?? null);
    return true;
  }

  if (input === "h" || input === "l") {
    if (!treeToggles(input, flat[app.selectedAppIndex()])) return true;
    input = "z";
  }

  const node = app.selectedNode();

  if (key.name === "return" && node?.activate) {
    const run = node.activate;
    ctx.setStatus(`running: ${node.label}`);
    void run()
      .then((msg) => {
        ctx.setStatus(msg);
        ctx.reload();
      })
      .catch((err) => ctx.setStatus(`failed: ${String(err?.message ?? err)}`));
    return true;
  }

  if (input === "z" || key.name === "return") {
    app.toggleAppExpandSelected();
    return true;
  }

  switch (input) {
    case "Z":
      app.collapseAppSelectedRegion();
      return true;
    case "y":
      if (node?.copy != null) ctx.copy(node.copy);
      return true;
    case "x": {
      if (!node?.remove) {
        ctx.setStatus("nothing to delete here");
        return true;
      }
      const label = node.label.split(" = ")[0];
      void node
        .remove()
        .then(() => {
          ctx.setStatus(`deleted ${label}`);
          ctx.reload();
        })
        .catch((err) => ctx.setStatus(`delete failed: ${String(err?.message ?? err)}`));
      return true;
    }
    case "c":
      ctx.reload();
      ctx.setStatus("application reloaded");
      return true;
    case "/":
      return true;
  }
  return false;
}
