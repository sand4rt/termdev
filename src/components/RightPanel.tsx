import { For, Match, Switch, createMemo } from "solid-js";
import { TextAttributes } from "@opentui/core";
import type { FlatLogLine } from "../types/log.ts";
import { ICONS, COLORS } from "../utils/constants.ts";
import { truncate, clamp } from "../utils/tree.ts";

type RightTab = "logs" | "network";

type RightPanelProps = {
  focused: boolean;
  rightTab: RightTab;
  flatLogs: FlatLogLine[];
  flatNet: FlatLogLine[];
  selectedLogNodeId: string | null;
  selectedNetNodeId: string | null;
  logScrollTop: number;
  netScrollTop: number;
  followTail: boolean;
  followNetTail: boolean;
  visibleLogLines: number;
  evalOpen: boolean;
  evalText: string;
  setEvalText: (text: string) => void;
  logSearchOpen: boolean;
  logSearchQuery: string;
  setLogSearchQuery: (query: string) => void;
  netSearchOpen: boolean;
  netSearchQuery: string;
  setNetSearchQuery: (query: string) => void;
  columns: number;
};

function classifyLogLine(line: string): { color?: string; dim?: boolean } {
  const l = line.toLowerCase();
  if (
    l.includes("exception") ||
    l.includes("console.error") ||
    l.includes("log.error")
  )
    return { color: COLORS.red };
  if (
    l.includes("warn") ||
    l.includes("warning") ||
    l.includes("console.warn") ||
    l.includes("log.warning")
  ) {
    return { color: COLORS.yellow };
  }
  if (l.startsWith("[eval]") || l.startsWith("eval>")) return { color: COLORS.green };
  if (l.includes("[props]")) return { color: COLORS.cyan };
  if (l.includes("net.request")) return { color: COLORS.cyan, dim: true };
  if (l.includes("net.response")) return { color: COLORS.cyan, dim: true };
  if (l.startsWith("[hint]")) return { color: COLORS.magenta };
  if (l.startsWith("[attached]") || l.startsWith("[transport]"))
    return { color: COLORS.green };
  const trimmed = line.trimStart();
  if (/^"[^"]+"\s*:/.test(trimmed)) return { color: COLORS.cyan };
  if (/^\s*(null|true|false|-?\d+\.?\d*)\s*,?\s*$/.test(trimmed))
    return { color: COLORS.yellow };
  return { dim: false };
}

export function RightPanel(props: RightPanelProps) {
  const activeFlat = () => (props.rightTab === "logs" ? props.flatLogs : props.flatNet);
  const activeScrollTop = () =>
    props.rightTab === "logs" ? props.logScrollTop : props.netScrollTop;
  const activeSelectedId = () =>
    props.rightTab === "logs" ? props.selectedLogNodeId : props.selectedNetNodeId;
  const activeFollow = () => (props.rightTab === "logs" ? props.followTail : props.followNetTail);

  const viewport = createMemo(() => {
    const flat = activeFlat();
    if (!flat.length) return { start: 0, endExclusive: 0, lines: [] as FlatLogLine[] };
    const start = clamp(activeScrollTop(), 0, Math.max(0, flat.length - props.visibleLogLines));
    const endExclusive = clamp(start + props.visibleLogLines, 0, flat.length);
    return { start, endExclusive, lines: flat.slice(start, endExclusive) };
  });

  const lineWidth = () => Math.max(10, Math.floor(props.columns * 0.67) - 6);
  const tabAttr = (active: boolean) => (active ? TextAttributes.BOLD : TextAttributes.NONE);
  const hintKey = (k: string) => <span style={{ fg: COLORS.yellow }}>{k}</span>;

  return (
    <box
      flexDirection="column"
      flexGrow={1}
      border
      borderStyle="rounded"
      borderColor={props.focused ? COLORS.green : COLORS.gray}
      paddingX={1}
    >
      <text wrapMode="none" attributes={TextAttributes.BOLD}>
        <span
          style={{
            fg: props.rightTab === "logs" ? COLORS.yellowBright : COLORS.gray,
            attributes: tabAttr(props.rightTab === "logs"),
          }}
        >
          {ICONS.list} Logs
        </span>
        <span style={{ fg: COLORS.gray }}> │ </span>
        <span
          style={{
            fg: props.rightTab === "network" ? COLORS.magentaBright : COLORS.gray,
            attributes: tabAttr(props.rightTab === "network"),
          }}
        >
          {ICONS.network} Network
        </span>
        {"  "}
        <span style={{ fg: COLORS.gray }}>
          ({viewport().start + 1}-{viewport().endExclusive}/{activeFlat().length})
        </span>
        <span style={{ fg: activeFollow() ? COLORS.green : COLORS.yellow }}>
          {activeFollow() ? ` ${ICONS.connected} follow` : ` ${ICONS.disconnected} paused`}
        </span>
        <span style={{ fg: COLORS.greenBright }}>{props.focused ? ` ${ICONS.star}` : ""}</span>
      </text>

      <box flexDirection="column" flexGrow={1}>
        <For each={viewport().lines}>
          {(line) => {
            const isSelected = () => props.focused && line.nodeId === activeSelectedId();
            const icon = line.expandable ? (line.expanded ? ICONS.expand : ICONS.collapse) : " ";
            const rendered = `${" ".repeat(line.indent * 2)}${icon} ${line.text}`;
            const style = classifyLogLine(line.text);
            const attributes = () =>
              (isSelected() ? TextAttributes.INVERSE : 0) |
              (style.dim || (!isSelected() && !props.focused) ? TextAttributes.DIM : 0);
            return (
              <text wrapMode="none" fg={style.color} attributes={attributes()}>
                {truncate(rendered, lineWidth())}
              </text>
            );
          }}
        </For>
      </box>

      <Switch
        fallback={
          <text wrapMode="none" attributes={TextAttributes.DIM}>
            {hintKey("l")} logs {hintKey("n")} network {hintKey("j/k")} select {hintKey("z")} expand{" "}
            {hintKey("/")} filter {hintKey(":")} eval
          </text>
        }
      >
        <Match when={props.evalOpen}>
          <box flexDirection="row" height={1}>
            <text wrapMode="none" fg={COLORS.greenBright} attributes={TextAttributes.BOLD}>
              {ICONS.zap} js›{" "}
            </text>
            <input flexGrow={1} focused value={props.evalText} onInput={props.setEvalText} />
            <text wrapMode="none" attributes={TextAttributes.DIM}>
              {" "}(Enter run, Esc cancel)
            </text>
          </box>
        </Match>
        <Match when={props.netSearchOpen}>
          <box flexDirection="row" height={1}>
            <text wrapMode="none" fg={COLORS.cyanBright} attributes={TextAttributes.BOLD}>
              {ICONS.search} /{" "}
            </text>
            <input flexGrow={1} focused value={props.netSearchQuery} onInput={props.setNetSearchQuery} />
            <text wrapMode="none" attributes={TextAttributes.DIM}>
              {" "}(Enter done, Esc close, Ctrl+U clear)
            </text>
          </box>
        </Match>
        <Match when={props.logSearchOpen}>
          <box flexDirection="row" height={1}>
            <text wrapMode="none" fg={COLORS.cyanBright} attributes={TextAttributes.BOLD}>
              {ICONS.search} /{" "}
            </text>
            <input flexGrow={1} focused value={props.logSearchQuery} onInput={props.setLogSearchQuery} />
            <text wrapMode="none" attributes={TextAttributes.DIM}>
              {" "}(Enter done, Esc close, Ctrl+U clear)
            </text>
          </box>
        </Match>
      </Switch>
    </box>
  );
}
