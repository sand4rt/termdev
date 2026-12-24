import { createSignal, createMemo, createEffect, on, type Accessor, type Setter } from "solid-js";
import { clamp, type FlatLogLine } from "../tree.ts";

/** A row in the Application tree. Children are either static or fetched lazily on first expand. */
export type AppNode = {
  id: string;
  label: string;
  kind?: "group" | "section" | "info";
  children?: AppNode[];
  load?: () => Promise<AppNode[]>;
  /** Text copied with `y`. */
  copy?: string;
  /** Deleted with `x`. */
  remove?: () => Promise<void>;
  /** Replaced with `:set`. */
  update?: (value: string) => Promise<unknown>;
  /** Stores a new child with `:add`. */
  add?: (value: string) => Promise<unknown>;
  /** Run with Enter on leaf rows (e.g. "force run"); returns a status message. */
  activate?: () => Promise<string>;
};

export const APP_LINE_PREFIX = "app:";
const VALUE_PREVIEW_LIMIT = 200;

export function preview(value: string): string {
  const s = value.replace(/\s+/g, " ");
  return s.length > VALUE_PREVIEW_LIMIT ? `${s.slice(0, VALUE_PREVIEW_LIMIT)}…` : s;
}

/** Pretty-prints JSON values; returns the raw lines otherwise. */
export function formatStorageValue(value: string): string[] {
  const t = value.trim();
  if ((t.startsWith("{") || t.startsWith("[")) && t.length > 1) {
    try {
      return JSON.stringify(JSON.parse(t), null, 2).split("\n");
    } catch {
      // not JSON
    }
  }
  return value.split("\n");
}

/** Static child rows showing a (possibly multi-line) value. */
export function valueLines(parentId: string, value: string, extra: string[] = []): AppNode[] {
  return [...formatStorageValue(value), ...extra].map((text, n) => ({
    id: `${parentId}\0v${n}`,
    label: text || " ",
    copy: value,
  }));
}

/** A `key = value` row that expands to the full value. */
export function keyValueNode(
  parentId: string,
  key: string,
  value: string,
  opts: { extra?: string[]; remove?: () => Promise<void>; update?: AppNode['update'] } = {},
): AppNode {
  const id = `${parentId}/${key}`;
  const lines = formatStorageValue(value);
  const short = lines.length === 1 && value.length <= VALUE_PREVIEW_LIMIT && !opts.extra?.length;
  return {
    id,
    label: `${key} = ${preview(value)}`,
    children: short ? undefined : valueLines(id, value, opts.extra),
    copy: value,
    remove: opts.remove,
    update:opts.update,
  };
}

export function infoNode(parentId: string, text: string): AppNode {
  return { id: `${parentId}\0info:${text}`, label: `(${text})`, kind: "info" };
}

export type UseApplicationResult = {
  flatApp: Accessor<FlatLogLine[]>;
  selectedAppNodeId: Accessor<string | null>;
  setSelectedAppNodeId: Setter<string | null>;
  appScrollTop: Accessor<number>;
  setAppScrollTop: Setter<number>;
  selectedAppIndex: Accessor<number>;
  selectedNode: () => AppNode | undefined;
  /** Drops lazily-loaded children so they are fetched again. */
  invalidate: (id?: string) => void;
  resetApp: () => void;
  toggleAppExpandSelected: () => void;
  collapseAppSelectedRegion: () => void;
};

type Loaded = { status: "loading" } | { status: "ok"; nodes: AppNode[] } | { status: "error"; error: string };

export function useApplication(
  roots: Accessor<AppNode[]>,
  visibleLines: Accessor<number>,
  defaultExpanded: string[],
): UseApplicationResult {
  const [expanded, setExpanded] = createSignal<Set<string>>(new Set(defaultExpanded));
  const [loaded, setLoaded] = createSignal<Map<string, Loaded>>(new Map());
  const [selectedAppNodeId, setSelectedAppNodeId] = createSignal<string | null>(null);
  const [appScrollTop, setAppScrollTop] = createSignal(0);
  let generation = 0;

  const setLoad = (id: string, v: Loaded | null) =>
    setLoaded((prev) => {
      const next = new Map(prev);
      if (v) next.set(id, v);
      else next.delete(id);
      return next;
    });

  const seq = new Map<string, number>();

  const startLoad = (node: AppNode, keepStale = false) => {
    if (!node.load) return;
    const gen = generation;
    const n = (seq.get(node.id) ?? 0) + 1;
    seq.set(node.id, n);
    const current = () => gen === generation && seq.get(node.id) === n;
    // When refreshing, keep showing the old rows until the new ones arrive.
    if (!keepStale) setLoad(node.id, { status: "loading" });
    node
      .load()
      .then((nodes) => current() && setLoad(node.id, { status: "ok", nodes }))
      .catch((err) => current() && setLoad(node.id, { status: "error", error: String(err?.message ?? err) }));
  };

  const view = createMemo(() => {
    const exp = expanded();
    const cache = loaded();
    const out: FlatLogLine[] = [];
    const byId = new Map<string, AppNode>();
    const toLoad: AppNode[] = [];

    const walk = (node: AppNode, parentId: string | null, indent: number) => {
      const lineId = `${APP_LINE_PREFIX}${node.id}`;
      byId.set(lineId, node);
      const expandable = !!(node.load || node.children?.length);
      const isOpen = expandable && exp.has(node.id);
      out.push({ nodeId: lineId, parentId, indent, text: node.label, expandable, expanded: isOpen });
      if (!isOpen) return;

      let kids = node.children;
      if (!kids && node.load) {
        const c = cache.get(node.id);
        if (!c) toLoad.push(node);
        if (!c || c.status === "loading") kids = [infoNode(node.id, "loading…")];
        else if (c.status === "error") kids = [infoNode(node.id, `unavailable: ${c.error}`)];
        else kids = c.nodes.length ? c.nodes : [infoNode(node.id, "empty")];
      }
      for (const k of kids ?? []) walk(k, lineId, indent + 1);
    };
    for (const r of roots()) walk(r, null, 0);
    return { flat: out, byId, toLoad };
  });

  createEffect(on(view, (v) => v.toLoad.forEach((n) => startLoad(n))));

  const flatApp = () => view().flat;

  const selectedAppIndex = createMemo(() => {
    const flat = flatApp();
    if (!flat.length) return -1;
    const sel = selectedAppNodeId();
    const idx = sel ? flat.findIndex((l) => l.nodeId === sel) : -1;
    return idx >= 0 ? idx : 0;
  });

  createEffect(
    on([() => flatApp().length, visibleLines], ([len, visible]) => {
      setAppScrollTop((top) => clamp(top, 0, Math.max(0, len - visible)));
    }),
  );

  const toggle = (id: string, open?: boolean) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (open ?? !next.has(id)) next.add(id);
      else next.delete(id);
      return next;
    });

  const currentLine = () => flatApp()[selectedAppIndex()];
  const nodeOf = (lineId: string) => view().byId.get(lineId);

  return {
    flatApp,
    selectedAppNodeId,
    setSelectedAppNodeId,
    appScrollTop,
    setAppScrollTop,
    selectedAppIndex,
    selectedNode: () => {
      const line = currentLine();
      return line ? nodeOf(line.nodeId) : undefined;
    },
    invalidate: (id) => {
      const ids = id ? [id] : [...loaded().keys()];
      const exp = expanded();
      for (const nid of ids) {
        const node = nodeOf(`${APP_LINE_PREFIX}${nid}`);
        // Open sections refresh in place; anything else is simply refetched on next expand.
        if (node?.load && exp.has(nid) && loaded().get(nid)?.status === "ok") startLoad(node, true);
        else setLoad(nid, null);
      }
    },
    resetApp: () => {
      generation++;
      setLoaded(new Map());
      setSelectedAppNodeId(null);
      setAppScrollTop(0);
    },
    toggleAppExpandSelected: () => {
      const line = currentLine();
      const node = line && nodeOf(line.nodeId);
      if (line?.expandable && node) toggle(node.id);
    },
    collapseAppSelectedRegion: () => {
      const line = currentLine();
      if (!line) return;
      const lineId = line.expandable && line.expanded ? line.nodeId : line.parentId;
      const node = lineId ? nodeOf(lineId) : undefined;
      if (!lineId || !node) return;
      setSelectedAppNodeId(lineId);
      toggle(node.id, false);
    },
  };
}

export const GROUP_TITLES = ["Application", "Storage", "Background services", "Frames"];
