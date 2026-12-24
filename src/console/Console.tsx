import { TextAttributes, type KeyEvent } from "@opentui/core";
import { COLORS, ICONS } from "../theme.ts";
import { findNodeById, serializeNodeDeep, clamp, type LogNode } from "../tree.ts";
import { Rows, classifyTextLine, handleSearchKey, movementTarget, treeToggles } from "../Rows.tsx";
import type { UseLogTreeResult } from "./logs.ts";

type ConsolePanelProps = {
  logs: UseLogTreeResult;
  focused: boolean;
  visible: number;
  columns: number;
  onHoverLine: (lineId: string | null) => void;
  onClickLine: (lineId: string) => void;
};

export function ConsolePanel(props: ConsolePanelProps) {
  const logs = props.logs;
  return (
    <Rows
      lines={logs.flatLogs()}
      scrollTop={logs.logScrollTop()}
      visible={props.visible}
      selectedId={logs.selectedLogNodeId()}
      focused={props.focused}
      columns={props.columns}
      classify={classifyTextLine}
      onHoverLine={props.onHoverLine}
      onClickLine={props.onClickLine}
    />
  );
}

export function EvalInput(props: { value: string; onInput: (value: string) => void }) {
  return (
    <box flexDirection="row" height={1}>
      <text wrapMode="none" fg={COLORS.greenBright} attributes={TextAttributes.BOLD}>
        {ICONS.zap} :{" "}
      </text>
      <input flexGrow={1} focused value={props.value} onInput={props.onInput} />
      <text wrapMode="none" attributes={TextAttributes.DIM}>
        {" "}
        (Enter run, Esc cancel)
      </text>
    </box>
  );
}

export type ConsoleKeyContext = {
  logs: UseLogTreeResult;
  page: number;
  getProperties: (objectId: string) => Promise<LogNode[]>;
  copy: (text: string, what?: string) => void;
  setStatus: (status: string) => void;
};

/** Keys for the focused Logs tab. Returns true if the key was handled. */
export function handleConsoleKey(key: KeyEvent, input: string, ctx: ConsoleKeyContext): boolean {
  const logs = ctx.logs;

  if (logs.logSearchOpen()) {
    return handleSearchKey(key, input, logs.setLogSearchOpen, logs.setLogSearchQuery);
  }

  const flat = logs.flatLogs();
  const index = logs.selectedLogIndex();
  const target = movementTarget(key, input, index, ctx.page);
  if (target != null) {
    if (flat.length) {
      const next = clamp(target, 0, flat.length - 1);
      logs.setFollowTail(next === flat.length - 1 && target > index);
      logs.setSelectedLogNodeId(flat[next]?.nodeId ?? null);
    }
    return true;
  }

  if (input === "h" || input === "l") {
    if (!treeToggles(input, flat[index])) return true;
    input = "z";
  }

  switch (input) {
    case "z":
      logs.setFollowTail(false);
      void logs.toggleExpandSelected(ctx.getProperties);
      return true;
    case "Z":
      logs.collapseSelectedRegion();
      return true;
    case "y": {
      const nodeId = logs.selectedLogNodeId() ?? flat[flat.length - 1]?.nodeId;
      const root = nodeId ? findNodeById(logs.logTree(), nodeId) : undefined;
      if (root) ctx.copy(serializeNodeDeep(root, 0).join("\n"));
      return true;
    }
    case "/":
      logs.setLogSearchOpen(true);
      logs.setFollowTail(false);
      key.preventDefault();
      return true;
    case "c":
      logs.clearLogs();
      ctx.setStatus("logs cleared");
      return true;
    case "f":
      logs.setFollowTail(true);
      return true;
  }
  return false;
}
