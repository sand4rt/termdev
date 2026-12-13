import { For, Show, createEffect, createMemo, createSignal, on, untrack } from "solid-js";
import { TextAttributes } from "@opentui/core";

import { COLORS } from "../theme.ts";
import { clamp, truncate, type FlatLogLine } from "../tree.ts";
import { Rows, movementTarget } from "../Rows.tsx";
import type {
  Disposable,
  PanelHandle,
  PanelOptions,
  TreeNode,
  TreePanelHandle,
  TreePanelOptions,
} from "./api.ts";

/** Builds a panel for "list of nodes + details for the selected one" on top of the generic panel API. */
export function createTreePanel(
  opts: TreePanelOptions,
  register: (opts: PanelOptions) => PanelHandle,
  copy: (text: string) => void,
): TreePanelHandle {
  const [nodes, setNodesSignal] = createSignal<TreeNode[]>([]);
  const [collapsed, setCollapsed] = createSignal(new Set<string>());
  const [selected, setSelected] = createSignal<string | null>(null);
  const [scrollTop, setScrollTop] = createSignal(0);
  const [details, setDetails] = createSignal<string[] | null>(null);
  const [message, setMessage] = createSignal<string | null>(null);
  const [height, setHeight] = createSignal(10);

  const byId = createMemo(() => new Map(nodes().map((n) => [n.id, n])));

  const flat = createMemo<FlatLogLine[]>(() => {
    const map = byId();
    const children = new Map<string | null, TreeNode[]>();
    for (const n of nodes()) {
      const parent = n.parentId && map.has(n.parentId) ? n.parentId : null;
      let list = children.get(parent);
      if (!list) children.set(parent, (list = []));
      list.push(n);
    }
    const closed = collapsed();
    const out: FlatLogLine[] = [];
    const walk = (parentId: string | null, indent: number) => {
      for (const n of children.get(parentId) ?? []) {
        const expandable = children.has(n.id);
        const expanded = expandable && !closed.has(n.id);
        out.push({ nodeId: n.id, parentId, indent, text: n.label, expandable, expanded });
        if (expanded) walk(n.id, indent + 1);
      }
    };
    walk(null, 0);
    return out;
  });

  const selectedIndex = () => {
    const id = selected();
    return id == null ? -1 : flat().findIndex((l) => l.nodeId === id);
  };

  createEffect(
    on([selectedIndex, () => flat().length, height], ([sel, len, visible]) => {
      if (sel < 0) return;
      setScrollTop((top) => {
        let next = clamp(top, 0, Math.max(0, len - visible));
        if (sel < next) next = sel;
        if (sel >= next + visible) next = sel - visible + 1;
        return next;
      });
    }),
  );

  const selectListeners = new Set<(id: string | null) => void>();
  createEffect(
    on(
      selected,
      (id) => {
        for (const fn of [...selectListeners]) fn(id);
      },
      { defer: true },
    ),
  );

  const toggle = (id: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const handle = register({
    ...opts,
    capturesInput: () => false,
    range: () => {
      const len = flat().length;
      const start = Math.min(scrollTop(), Math.max(0, len - 1));
      return { start, end: Math.min(len, start + height()), total: len, follow: null };
    },
    hints: opts.hints ?? ["j/k select", "z expand", "y copy"],
    view: (props) => {
      createEffect(() => setHeight(props.height));
      const detailWidth = () => (details() ? Math.floor(props.columns * 0.4) : 0);
      return (
        <Show
          when={flat().length > 0}
          fallback={
            <box flexGrow={1}>
              <text fg={COLORS.gray}>{message() ?? opts.emptyText ?? "(empty)"}</text>
            </box>
          }
        >
          <box flexDirection="column" flexGrow={1}>
            <Show when={message()}>
              <text wrapMode="none" fg={COLORS.yellow}>
                {message()}
              </text>
            </Show>
            <box flexDirection="row" flexGrow={1}>
              <Rows
                lines={flat()}
                scrollTop={scrollTop()}
                visible={props.height - (message() ? 1 : 0)}
                selectedId={selected()}
                focused={props.focused}
                columns={props.columns - detailWidth()}
                classify={(_, line) => {
                  const n = byId().get(line.nodeId);
                  return { color: n?.color, dim: n?.dim };
                }}
                onHoverLine={() => {}}
                onClickLine={(id) => {
                  props.requestFocus();
                  setSelected(id);
                }}
              />
              <Show when={details()}>
                <box
                  flexDirection="column"
                  width={detailWidth()}
                  border={["left"]}
                  borderColor={COLORS.border}
                  paddingLeft={1}
                >
                  <For each={details()!.slice(0, props.height)}>
                    {(line) => (
                      <text wrapMode="none" attributes={line.startsWith("(") ? TextAttributes.DIM : 0}>
                        {truncate(line, detailWidth() - 2)}
                      </text>
                    )}
                  </For>
                </box>
              </Show>
            </box>
          </box>
        </Show>
      );
    },
    onKey: (key, input) => {
      const lines = flat();
      const target = movementTarget(key, input, selectedIndex(), height());
      if (target != null) {
        if (lines.length) setSelected(lines[clamp(target, 0, lines.length - 1)]!.nodeId);
        return true;
      }
      const id = selected();
      if ((input === "z" || key.name === "return") && id) {
        const line = lines.find((l) => l.nodeId === id);
        if (line?.expandable) toggle(id);
        return true;
      }
      if (input === "Z" && id) {
        const parent = lines.find((l) => l.nodeId === id)?.parentId;
        if (parent) {
          toggle(parent);
          setSelected(parent);
        }
        return true;
      }
      if (input === "y" && id) {
        if (opts.onKey?.(key, input)) return true;
        const label = byId().get(id)?.label ?? "";
        copy([label, ...(details() ?? [])].join("\n"));
        return true;
      }
      return opts.onKey?.(key, input) ?? false;
    },
  });

  return {
    ...handle,
    setNodes: (next) => {
      setNodesSignal(next);
      const id = untrack(selected);
      if (id != null && !next.some((n) => n.id === id)) setSelected(null);
      else if (id == null && next.length) setSelected(untrack(flat)[0]?.nodeId ?? null);
    },
    setDetails,
    setMessage,
    selected,
    onSelect: (fn, o): Disposable => {
      selectListeners.add(fn);
      const dispose = () => selectListeners.delete(fn);
      o?.signal?.addEventListener("abort", dispose, { once: true });
      return { dispose };
    },
    clear: () => {
      setNodesSignal([]);
      setSelected(null);
      setDetails(null);
      setMessage(null);
      setCollapsed(new Set<string>());
    },
  };
}
