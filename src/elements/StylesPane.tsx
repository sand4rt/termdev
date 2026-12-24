import { For, Index, Show, createMemo, createSignal } from "solid-js";
import { TextAttributes, type KeyEvent } from "@opentui/core";
import { clamp } from "../tree.ts";
import { COLORS, ICONS } from "../theme.ts";
import { fitSegments, movementTarget } from "../Rows.tsx";
import {
  declarationText,
  editDeclaration,
  isEditable,
  styleText,
  toggleDeclaration,
  type Declaration,
  type StyleBlock,
  type StylePane,
} from "./styles.ts";

export const SIDE_TABS = [{ id: "styles", title: "Styles" }] as const;
export type SideTab = (typeof SIDE_TABS)[number]["id"];

/** An open edit: declaration `decl` of `block`; `decl === declarations.length` adds a new one. */
export type StyleEdit = { block: number; decl: number; text: string; original: Declaration[] };

export type StylesDeps = {
  /** Writes declarations back to the page; the pane refreshes on success. */
  write: (block: StyleBlock, decls: Declaration[]) => Promise<void>;
  copy: (text: string, what?: string) => void;
  setStatus: (status: string) => void;
};

export function createStyles(deps: StylesDeps) {
  const [pane, setPaneSignal] = createSignal<StylePane>({ blocks: [], lines: [] });
  const [message, setMessage] = createSignal<string | null>("(select an element)");
  const [cursor, setCursor] = createSignal(0);
  const [scrollTop, setScrollTop] = createSignal(0);
  const [edit, setEdit] = createSignal<StyleEdit | null>(null);
  /** Rows of the styles list, set by the view; used for paging and keeping the cursor visible. */
  const [rows, setRows] = createSignal(10);
  type Change = { block: number; before: Declaration[]; after: Declaration[] };
  const undo: Change[] = [];
  const redo: Change[] = [];
  let version = 0;
  let saving = false;
  function resetHistory() {
    version++;
    undo.length = redo.length = 0;
  }

  const selectable = createMemo(() => pane().lines.flatMap((l, i) => (l.block != null ? [i] : [])));
  const current = () => pane().lines[cursor()];

  const reveal = (line: number) => setScrollTop((top) => clamp(top, Math.max(0, line - rows() + 1), line));

  const moveTo = (line: number) => {
    const sel = selectable();
    if (!sel.length) return;
    // Snap to the nearest selectable line in the direction of travel.
    const down = line >= cursor();
    const next = down ? (sel.find((i) => i >= line) ?? sel.at(-1)!) : (sel.findLast((i) => i <= line) ?? sel[0]!);
    setCursor(next);
    reveal(next);
  };

  const setPane = (next: StylePane, opts: { keepCursor?: boolean } = {}) => {
    setPaneSignal(next);
    setMessage(null);
    if (!opts.keepCursor) {
      resetHistory();
      setCursor(0);
      setScrollTop(0);
    }
    const sel = selectable();
    if (sel.length && !sel.includes(cursor())) setCursor(sel.findLast((i) => i <= cursor()) ?? sel[0]!);
  };

  const clear = (msg: string | null) => {
    resetHistory();
    setPaneSignal({ blocks: [], lines: [] });
    setMessage(msg);
    setEdit(null);
  };

  const write = (b: number, decls: Declaration[] | null, replay?: "undo" | "redo", before?: Declaration[]) => {
    if (saving) return;
    const block = pane().blocks[b];
    if (!block) return;
    if (!decls) return deps.setStatus("not a valid declaration (expected `name: value`)");
    const seq = version;
    saving = true;
    void deps
      .write(block, decls)
      .then(() => {
        if (seq !== version) return;
        if (replay === "undo") redo.push(undo.pop()!);
        else if (replay === "redo") undo.push(redo.pop()!);
        else {
          undo.push({ block: b, before: before ?? block.declarations, after: decls });
          if (undo.length > 100) undo.shift();
          redo.length = 0;
        }
      })
      .catch((err) => deps.setStatus(`style edit failed: ${String(err)}`))
      .finally(() => {
        saving = false;
      });
  };

  const editable = (b: number) => {
    const block = pane().blocks[b];
    if (block && isEditable(block)) return block;
    deps.setStatus("this style is read-only");
    return null;
  };

  const startEdit = (append: boolean) => {
    const line = current();
    if (line?.block == null) return;
    const block = editable(line.block);
    if (!block) return;
    if (append || line.decl == null) {
      setEdit({ block: line.block, decl: block.declarations.length, text: "", original: block.declarations });
    } else {
      setEdit({
        block: line.block,
        decl: line.decl,
        text: declarationText(block.declarations[line.decl]!).slice(0, -1),
        original: block.declarations,
      });
    }
  };

  // Typing previews on the page; writes are chained so the latest text always lands last.
  let previews: Promise<unknown> = Promise.resolve();
  let previewed = false;
  const preview = (b: number, decls: Declaration[]) => {
    previewed = true;
    previews = previews.then(() => {
      const block = pane().blocks[b];
      return block && deps.write(block, decls).catch(() => undefined);
    });
  };
  const setEditText = (text: string) => {
    const e = edit();
    if (!e) return;
    setEdit({ ...e, text });
    const decls = e.decl >= e.original.length && !text.trim() ? e.original : editDeclaration(e.original, e.decl, text);
    if (decls) preview(e.block, decls);
  };
  const cancelEdit = () => {
    const e = edit();
    setEdit(null);
    if (e && previewed) preview(e.block, e.original);
    previewed = false;
  };

  const commitEdit = () => {
    const e = edit();
    setEdit(null);
    previewed = false;
    if (!e) return;
    // An empty new declaration is just a cancelled add.
    if (e.decl >= e.original.length && !e.text.trim()) return void preview(e.block, e.original);
    const decls = editDeclaration(e.original, e.decl, e.text);
    void previews.then(() => write(e.block, decls, undefined, e.original));
  };

  /** Keys while the styles pane has focus. */
  const onKey = (key: KeyEvent, input: string): boolean => {
    const e = edit();
    if (e) {
      if (key.name === "escape") cancelEdit();
      else if (key.name === "return") commitEdit();
      else if (key.ctrl && input === "u") setEditText("");
      return true;
    }

    const target = movementTarget(key, input, cursor(), rows());
    if (target != null) {
      moveTo(clamp(target, 0, Math.max(0, pane().lines.length - 1)));
      return true;
    }
    const line = current();
    if (input === "u" || (key.ctrl && input === "r")) {
      const change = (input === "u" ? undo : redo).at(-1);
      if (change) write(change.block, input === "u" ? change.before : change.after, input === "u" ? "undo" : "redo");
      return true;
    }
    if (key.ctrl && (input === "a" || input === "x") && line?.block != null && line.decl != null) {
      const block = editable(line.block);
      const decl = block?.declarations[line.decl];
      if (block && decl && /^-?(?:\d*\.)?\d+(?:[a-z%]+)?$/i.test(decl.value)) {
        const value = decl.value.replace(/^-?(?:\d*\.)?\d+/, (n) =>
          String(Number((Number(n) + (input === "a" ? 1 : -1)).toFixed(8))),
        );
        write(
          line.block,
          block.declarations.map((d) => (d === decl ? { ...d, value } : d)),
        );
      }
      return true;
    }
    if (key.name === "return") {
      startEdit(false);
      return true;
    }
    switch (input) {
      case "i":
        startEdit(true);
        return true;
      case "t":
        if (line?.block != null && line.decl != null && editable(line.block)) {
          write(line.block, toggleDeclaration(pane().blocks[line.block]!.declarations, line.decl));
        }
        return true;
      case "x":
        if (line?.block != null && line.decl != null && editable(line.block)) {
          write(line.block, editDeclaration(pane().blocks[line.block]!.declarations, line.decl, ""));
        }
        return true;
      case "y": {
        const block = line?.block != null ? pane().blocks[line.block] : undefined;
        if (!block) return true;
        const header = block.header.map((s) => s.text).join("");
        const body = block.shown.map((i) => `  ${styleText([block.declarations[i]!])}`).join("\n");
        deps.copy(`${header} {\n${body}\n}`, "rule");
        return true;
      }
    }
    return false;
  };

  return {
    changes: () => undo.map((c) => `- ${styleText(c.before)}\n+ ${styleText(c.after)}`).join("\n"),
    pane,
    message,
    cursor,
    setCursor,
    scrollTop,
    setScrollTop,
    edit,
    setEditText,
    editing: () => edit() != null,
    rows,
    setRows,
    setPane,
    clear,
    onKey,
  };
}

export type Styles = ReturnType<typeof createStyles>;

/** Footer input shown while a declaration is being edited. */
export function StyleEditInput(props: { styles: Styles }) {
  return (
    <box flexDirection="row" height={1}>
      <text wrapMode="none" fg={COLORS.cyanBright} attributes={TextAttributes.BOLD}>
        {ICONS.code} css{" "}
      </text>
      <input
        flexGrow={1}
        focused
        value={props.styles.edit()?.text ?? ""}
        placeholder="name: value  (empty deletes)"
        onInput={props.styles.setEditText}
      />
      <text wrapMode="none" attributes={TextAttributes.DIM}>
        {" "}
        (Enter apply, Esc cancel, Ctrl+U clear)
      </text>
    </box>
  );
}

export function SidePaneView(props: {
  styles: Styles;
  tab: SideTab;
  focused: boolean;
  width: number;
  rows: number;
  onClickLine: (line: number) => void;
}) {
  const s = props.styles;
  const maxTop = () => Math.max(0, s.pane().lines.length - props.rows);
  const top = () => clamp(s.scrollTop(), 0, maxTop());
  const visible = () =>
    s
      .pane()
      .lines.slice(top(), top() + props.rows)
      .map((line, i) => ({ line, index: top() + i }));
  return (
    <box
      flexDirection="column"
      flexGrow={1}
      onMouseScroll={(e) => {
        const dir = e.scroll?.direction;
        if (dir === "up" || dir === "down") s.setScrollTop(clamp(top() + (dir === "up" ? -3 : 3), 0, maxTop()));
      }}
    >
      <text wrapMode="none">
        <For each={SIDE_TABS}>
          {(t) => (
            <span
              style={{
                fg: t.id === props.tab ? COLORS.cyanBright : COLORS.gray,
                attributes: t.id === props.tab ? TextAttributes.BOLD | TextAttributes.UNDERLINE : 0,
              }}
            >
              {t.title}
            </span>
          )}
        </For>
      </text>
      <Show
        when={!s.message()}
        fallback={
          <text wrapMode="none" fg={COLORS.gray}>
            {s.message()}
          </text>
        }
      >
        <Index each={visible()}>
          {(item) => {
            const selected = () => props.focused && item().index === s.cursor();
            const segments = () =>
              item().line.segments.length
                ? fitSegments(item().line.segments, Math.max(10, props.width), selected())
                : [{ text: " " }];
            return (
              <text
                wrapMode="none"
                bg={selected() ? COLORS.cursorLine : undefined}
                onMouseDown={() => item().line.block != null && props.onClickLine(item().index)}
              >
                <For each={segments()}>
                  {(seg) => (seg.color ? <span style={{ fg: seg.color }}>{seg.text}</span> : seg.text)}
                </For>
              </text>
            );
          }}
        </Index>
      </Show>
    </box>
  );
}
