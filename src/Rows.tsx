import { For, createMemo } from "solid-js";
import { TextAttributes, type KeyEvent } from "@opentui/core";
import { ICONS, COLORS } from "./theme.ts";
import { clamp, truncate, type FlatLogLine } from "./tree.ts";

export type LineStyle = { color?: string; dim?: boolean };
export type Segment = { text: string; color?: string; cursor?: boolean };

/** Scroll just the current row when the cursor moves past the viewport. */
function cursorSegments(segments: Segment[], column: number, width: number): Segment[] {
  const result: Segment[] = [];
  const start = Math.max(0, column - width + 2);
  let offset = 0;
  for (const segment of segments) {
    const from = Math.max(0, start - offset);
    const at = column - offset;
    if (at >= from && at < segment.text.length) {
      result.push({ ...segment, text: segment.text.slice(from, at) },
        { text: segment.text[at]!, cursor: true }, { ...segment, text: segment.text.slice(at + 1) });
    } else if (from < segment.text.length) result.push({ ...segment, text: segment.text.slice(from) });
    offset += segment.text.length;
  }
  return result;
}

/** Fits segments into `width` columns like `truncate`, optionally padding to full width. */
export function fitSegments(segments: Segment[], width: number, pad: boolean): Segment[] {
  const full = segments.map((s) => s.text).join("");
  const fitted = truncate(full, width);
  const keep = fitted.length < full.length ? fitted.length - 1 : fitted.length;
  const out: Segment[] = [];
  let used = 0;
  for (const s of segments) {
    if (used >= keep) break;
    const text = s.text.slice(0, keep - used);
    out.push({ ...s, text });
    used += text.length;
  }
  if (fitted.length < full.length) out.push({ text: "…" });
  if (pad && fitted.length < width) out.push({ text: " ".repeat(width - fitted.length) });
  return out;
}

export function viewport(flat: FlatLogLine[], scrollTop: number, visible: number) {
  if (!flat.length) return { start: 0, endExclusive: 0, lines: [] as FlatLogLine[] };
  const start = clamp(scrollTop, 0, Math.max(0, flat.length - visible));
  const endExclusive = clamp(start + visible, 0, flat.length);
  return { start, endExclusive, lines: flat.slice(start, endExclusive) };
}

type RowsProps = {
  lines: FlatLogLine[];
  scrollTop: number;
  visible: number;
  selectedId: string | null;
  focused: boolean;
  columns: number;
  cursor?: { column: number; preview?: string };
  classify: (text: string, line: FlatLogLine) => LineStyle;
  /** Optional per-token coloring; overrides the classify color for the line text. */
  highlight?: (text: string, line: FlatLogLine) => Segment[];
  onHoverLine: (lineId: string | null) => void;
  onClickLine: (lineId: string) => void;
};

export function Rows(props: RowsProps) {
  const view = createMemo(() => viewport(props.lines, props.scrollTop, props.visible));
  const lineWidth = () => Math.max(10, props.columns);

  return (
    <box flexDirection="column" flexGrow={1}>
      <For each={view().lines}>
        {(line) => {
          const isSelected = () => props.focused && line.nodeId === props.selectedId;
          const icon = line.expandable ? (line.expanded ? ICONS.expand : ICONS.collapse) : " ";
          const rendered = `${" ".repeat(line.indent * 2)}${icon} ${line.text}`;
          const style = props.classify(line.text, line);
          const attributes = () => (style.dim ? TextAttributes.DIM : 0);
          const segments = () => {
            const cursor = isSelected() && props.cursor;
            const prefix = `${" ".repeat(line.indent * 2)}${icon} `;
            const text = (cursor && cursor.preview) || line.text;
            const parts = [{ text: prefix }, ...props.highlight!(text, line)];
            return fitSegments(cursor ? cursorSegments(parts, prefix.length + cursor.column, lineWidth()) : parts,
              lineWidth(), isSelected());
          };
          return (
            <text
              wrapMode="none"
              fg={style.color}
              bg={isSelected() ? COLORS.cursorLine : undefined}
              attributes={attributes()}
              onMouseOver={() => props.onHoverLine(line.nodeId)}
              onMouseOut={() => props.onHoverLine(null)}
              onMouseDown={() => props.onClickLine(line.nodeId)}
            >
              {props.highlight ? (
                <For each={segments()}>
                  {(seg) => seg.cursor ? <span style={{ bg: COLORS.yellow, fg: "#000000" }}>{seg.text}</span>
                    : seg.color ? <span style={{ fg: seg.color }}>{seg.text}</span> : seg.text}
                </For>
              ) : isSelected() ? (
                truncate(rendered, lineWidth()).padEnd(lineWidth())
              ) : (
                truncate(rendered, lineWidth())
              )}
            </text>
          );
        }}
      </For>
    </box>
  );
}

export function hintKey(k: string) {
  return <span style={{ fg: COLORS.yellow }}>{k}</span>;
}

const HELP_SECTIONS: [string, [string, string][]][] = [
  ["General", [
    ["ctrl+h / ctrl+l", "focus left / right pane"],
    ["<leader>t", "toggle sidebar"],
    ["r", "refresh targets"],
    [":", "commands / JS"],
    ["Space f", "find"],
    ["gg/G", "first/last"],
    ["gd", "source"],
    ["/ n N", "search, next, previous"],
    ["h / l", "collapse / expand"],
    ["V", "visual selection"],
    ["yy dd cc", "copy, delete, change"],
    [".", "repeat change"],
    [":detach", "detach"],
    ["p", "ping"],
    ["q / esc", "quit"],
  ]],
  ["Targets", [
    ["j/k ↑↓", "select"],
    ["enter", "attach"],
  ]],
];

/** `panels` are `[key, title]` tab shortcuts; `hints` are the active panel's `"key label"` hints. */
export function HelpDialog(props: { panels: [string, string][]; hints: string[] }) {
  const sections = (): [string, [string, string][]][] => [
    ...HELP_SECTIONS,
    ["Panels", [...props.panels, ["gT gt", "previous / next tab"]]],
    ...(props.hints.length
      ? [["This panel", props.hints.map((h) => {
          const [k, ...rest] = h.split(" ");
          return [k ?? "", rest.join(" ")] as [string, string];
        })] as [string, [string, string][]]]
      : []),
  ];
  return (
    <box position="absolute" width="100%" height="100%" justifyContent="center" alignItems="center">
      <box
        flexDirection="column"
        border
        borderStyle="single"
        borderColor={COLORS.cyanBright}
        paddingX={2}
        paddingY={1}
      >
        <For each={sections()}>
          {([title, keys]) => (
            <box flexDirection="column" marginBottom={1}>
              <text wrapMode="none" attributes={TextAttributes.BOLD}>{title}</text>
              <For each={keys}>
                {([k, desc]) => (
                  <text wrapMode="none">
                    {hintKey(k.padEnd(12))}
                    {desc}
                  </text>
                )}
              </For>
            </box>
          )}
        </For>
        <text wrapMode="none" attributes={TextAttributes.DIM}>? / esc to close</text>
      </box>
    </box>
  );
}

export function SearchInput(props: { value: string; onInput: (value: string) => void }) {
  return (
    <box flexDirection="row" height={1}>
      <text wrapMode="none" fg={COLORS.cyanBright} attributes={TextAttributes.BOLD}>
        {ICONS.search} /{" "}
      </text>
      <input flexGrow={1} focused value={props.value} onInput={props.onInput} />
      <text wrapMode="none" attributes={TextAttributes.DIM}>
        {" "}
        (Enter done, Esc close, Ctrl+U clear)
      </text>
    </box>
  );
}

/** Handles keys while a search input is open. Returns true if the key was consumed. */
export function handleSearchKey(
  key: KeyEvent,
  input: string,
  setOpen: (open: boolean) => void,
  setQuery: (query: string) => void,
): boolean {
  if (key.name === "escape" || key.name === "return") setOpen(false);
  else if (key.ctrl && input === "u") setQuery("");
  return true;
}

/** Vim-style h/l on a tree row: whether it should toggle the row (collapse an open one, expand a closed one). */
export function treeToggles(input: string, line: FlatLogLine | undefined): boolean {
  return input === "l" ? !!line?.expandable && !line.expanded : !!line?.expanded;
}

/** Index to move to for up/down/page keys, or null if the key is not a movement key. */
export function movementTarget(key: KeyEvent, input: string, index: number, page: number): number | null {
  if (input === 'gg') return 0;
  if (input === 'G') return Number.MAX_SAFE_INTEGER;
  const counted = /^(\d+)([jkG])$/.exec(input);
  if (counted) return counted[2] === 'G' ? Number(counted[1])-1 : index + Number(counted[1]) * (counted[2] === 'j' ? 1 : -1);
  if (key.ctrl && (input === 'u' || input === 'd')) return index + (input === 'u' ? -1 : 1) * Math.max(1, Math.floor(page/2));
  if (key.name === "up" || input === "k") return index - 1;
  if (key.name === "down" || input === "j") return index + 1;
  if (key.name === "pageup" || (key.ctrl && input === "u")) return index - page;
  if (key.name === "pagedown" || (key.ctrl && input === "d")) return index + page;
  return null;
}

/** Colors for console-style text rows (shared by Logs and Network). */
export function classifyTextLine(line: string): LineStyle {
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
  if (l.startsWith("[eval]") || l.startsWith("eval>"))
    return { color: COLORS.green };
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
