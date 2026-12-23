import {
  createSignal,
  createMemo,
  createEffect,
  on,
  type Accessor,
  type Setter,
} from "solid-js";
import type { LogNode, FlatLogLine, RemoteObject } from "../tree.ts";
import { formatRemoteObject } from "../format.ts";
import {
  splitLines,
  clamp,
  flattenLogTree,
  updateNodeById,
  findNodeById,
  isObjectExpandable,
} from "../tree.ts";
import { LOG_MAX_LINES } from "../theme.ts";

export type UseLogTreeResult = {
  logTree: Accessor<LogNode[]>;
  flatLogs: Accessor<FlatLogLine[]>;
  selectedLogNodeId: Accessor<string | null>;
  setSelectedLogNodeId: Setter<string | null>;
  followTail: Accessor<boolean>;
  setFollowTail: Setter<boolean>;
  logScrollTop: Accessor<number>;
  setLogScrollTop: Setter<number>;
  selectedLogIndex: Accessor<number>;
  logSearchQuery: Accessor<string>;
  setLogSearchQuery: Setter<string>;
  logSearchOpen: Accessor<boolean>;
  setLogSearchOpen: Setter<boolean>;
  appendTextLog: (line: string) => void;
  appendEntryLog: (label: string, args?: RemoteObject[], timestamp?: number, frame?:LogNode['frame']) => void;
  clearLogs: () => void;
  toggleExpandSelected: (getProperties: (objectId: string) => Promise<LogNode[]>) => Promise<void>;
  collapseSelectedRegion: () => void;
  newNodeId: () => string;
};

export function useLogTree(visibleLogLines: Accessor<number>): UseLogTreeResult {
  const [logTree, setLogTree] = createSignal<LogNode[]>([]);
  const [followTail, setFollowTail] = createSignal(true);
  const [logScrollTop, setLogScrollTop] = createSignal(0);
  const [selectedLogNodeId, setSelectedLogNodeId] = createSignal<string | null>(null);
  const [logSearchOpen, setLogSearchOpen] = createSignal(false);
  const [logSearchQuery, setLogSearchQuery] = createSignal("");

  let nextNodeId = 0;
  let isExpanding = false;

  const newNodeId = () => `n${++nextNodeId}`;

  const filteredLogTree = createMemo(() => {
    const tree = logTree();
    const q = logSearchQuery().trim().toLowerCase();
    if (!q) return tree;

    return tree.filter((n) => {
      const hay = `${n.label ?? ""} ${n.text ?? ""}`.toLowerCase();
      if (n.kind === "entry" && Array.isArray(n.args)) {
        const argsPreview = n.args
          .map(formatRemoteObject)
          .join(" ")
          .toLowerCase();
        if (argsPreview.includes(q)) return true;
      }
      return hay.includes(q);
    });
  });

  const flatLogs = createMemo(() => flattenLogTree(filteredLogTree()));

  const selectedLogIndex = createMemo(() => {
    const flat = flatLogs();
    if (!flat.length) return -1;
    const sel = selectedLogNodeId();
    if (!sel) return flat.length - 1;
    const idx = flat.findIndex((l) => l.nodeId === sel);
    return idx >= 0 ? idx : flat.length - 1;
  });

  createEffect(
    on(
      [flatLogs, followTail, visibleLogLines, selectedLogNodeId],
      ([flat, follow, visible, selected]) => {
        const len = flat.length;
        if (!len) {
          setSelectedLogNodeId(null);
          setLogScrollTop(0);
          return;
        }

        if (follow) {
          setSelectedLogNodeId(flat[len - 1]?.nodeId ?? null);
          setLogScrollTop(Math.max(0, len - visible));
          return;
        }

        const current = flat[selectedLogIndex()]?.nodeId;
        if (current && current !== selected) setSelectedLogNodeId(current);
        setLogScrollTop((top) => clamp(top, 0, Math.max(0, len - visible)));
      },
    ),
  );

  createEffect(
    on(logSearchQuery, (q) => {
      if (q.trim()) setFollowTail(false);
    }),
  );

  const pushNodes = (nodes: LogNode[]) => {
    setLogTree((prev) => {
      const next = prev.concat(nodes);
      if (next.length > LOG_MAX_LINES)
        return next.slice(next.length - LOG_MAX_LINES);
      return next;
    });
  };

  const appendTextLog = (line: string) => {
    pushNodes(
      splitLines(line).map((t) => ({
        id: newNodeId(),
        kind: "text" as const,
        text: t,
      })),
    );
  };

  const appendEntryLog = (
    label: string,
    args: RemoteObject[] = [],
    timestamp?: number,
    frame?: LogNode['frame'],
  ) => {
    pushNodes([
      {
        id: newNodeId(),
        kind: "entry" as const,
        frame,
        label,
        args,
        timestamp,
        expanded: false,
      },
    ]);
  };

  const clearLogs = () => {
    setLogTree([]);
    setSelectedLogNodeId(null);
    setLogScrollTop(0);
    setFollowTail(true);
  };

  const ensureEntryChildren = (node: LogNode): LogNode => {
    if (node.kind !== "entry") return node;
    if (node.children && node.children.length > 0) return node;
    const args = Array.isArray(node.args) ? node.args : [];
    const children: LogNode[] = args.map((obj, i) => ({
      id: `${node.id}:arg:${i}`,
      kind: "arg" as const,
      object: obj,
      expanded: false,
    }));
    return { ...node, children };
  };

  const loadingNode = (): LogNode => ({
    id: newNodeId(),
    kind: "meta" as const,
    text: "(loading properties...)",
  });

  const loadProperties = async (
    nodeId: string,
    objectId: string,
    getProperties: (objectId: string) => Promise<LogNode[]>,
  ) => {
    isExpanding = true;
    try {
      const children = await getProperties(objectId);
      setLogTree((prev) =>
        updateNodeById(prev, nodeId, (n) => ({ ...n, loading: false, children })),
      );
    } catch (err) {
      setLogTree((prev) =>
        updateNodeById(prev, nodeId, (n) => ({
          ...n,
          loading: false,
          children: [
            { id: newNodeId(), kind: "meta" as const, text: `[props] ! ${String(err)}` },
          ],
        })),
      );
    } finally {
      isExpanding = false;
    }
  };

  const toggleExpandSelected = async (
    getProperties: (objectId: string) => Promise<LogNode[]>,
  ) => {
    if (isExpanding) return;
    const flat = flatLogs();
    if (!flat.length) return;
    const nodeId = selectedLogNodeId() ?? flat[flat.length - 1]?.nodeId;
    if (!nodeId) return;

    const node = findNodeById(logTree(), nodeId);
    if (!node) return;

    const expandable =
      node.kind === "entry"
        ? Array.isArray(node.args) && node.args.length > 0
        : node.kind === "arg"
          ? isObjectExpandable(node.object)
          : node.kind === "prop"
            ? isObjectExpandable(node.value)
            : false;

    if (!expandable) return;

    const nextExpanded = !node.expanded;

    if (node.kind === "entry") {
      const args = Array.isArray(node.args) ? node.args : [];
      const firstArg = args[0] as RemoteObject | undefined;
      const autoExpandArg0 =
        nextExpanded && args.length === 1 && isObjectExpandable(firstArg);
      const arg0Id = `${nodeId}:arg:0`;

      setLogTree((prev) =>
        updateNodeById(prev, nodeId, (n) => {
          const ensured = ensureEntryChildren(n);
          if (!autoExpandArg0) return { ...ensured, expanded: nextExpanded };

          const children = Array.isArray(ensured.children) ? ensured.children : [];
          const first = children[0];
          const rest = children.slice(1);
          const updatedFirst = first
            ? { ...first, expanded: true, loading: true, children: [loadingNode()] }
            : first;
          return {
            ...ensured,
            expanded: nextExpanded,
            children: updatedFirst ? [updatedFirst, ...rest] : children,
          };
        }),
      );

      if (autoExpandArg0 && firstArg?.objectId) {
        await loadProperties(arg0Id, firstArg.objectId, getProperties);
      }
      return;
    }

    setLogTree((prev) =>
      updateNodeById(prev, nodeId, (n) => ({ ...n, expanded: nextExpanded })),
    );

    if (!nextExpanded) return;

    const obj = node.kind === "arg" ? node.object : node.value;
    if (!isObjectExpandable(obj)) return;

    if (Array.isArray(node.children) && node.children.length > 0 && !node.loading)
      return;

    setLogTree((prev) =>
      updateNodeById(prev, nodeId, (n) => ({
        ...n,
        loading: true,
        children: [loadingNode()],
      })),
    );

    await loadProperties(nodeId, obj.objectId, getProperties);
  };

  const collapseSelectedRegion = () => {
    const flat = flatLogs();
    const tree = logTree();
    if (!flat.length) return;
    const currentId = selectedLogNodeId() ?? flat[flat.length - 1]?.nodeId;
    if (!currentId) return;

    const current = findNodeById(tree, currentId);
    if (current?.expanded) {
      setLogTree((prev) =>
        updateNodeById(prev, currentId, (n) => ({ ...n, expanded: false })),
      );
      return;
    }

    const flatIndex = flat.findIndex((l) => l.nodeId === currentId);
    if (flatIndex < 0) return;

    let parentId = flat[flatIndex]?.parentId ?? null;
    while (parentId) {
      const parentNode = findNodeById(tree, parentId);
      if (parentNode?.expanded) {
        const pid = parentId;
        setSelectedLogNodeId(pid);
        setLogTree((prev) =>
          updateNodeById(prev, pid, (n) => ({ ...n, expanded: false })),
        );
        return;
      }

      const parentFlatIndex = flat.findIndex((l) => l.nodeId === parentId);
      parentId = parentFlatIndex >= 0 ? flat[parentFlatIndex]!.parentId : null;
    }
  };

  return {
    logTree,
    flatLogs,
    selectedLogNodeId,
    setSelectedLogNodeId,
    followTail,
    setFollowTail,
    logScrollTop,
    setLogScrollTop,
    selectedLogIndex,
    logSearchQuery,
    setLogSearchQuery,
    logSearchOpen,
    setLogSearchOpen,
    appendTextLog,
    appendEntryLog,
    clearLogs,
    toggleExpandSelected,
    collapseSelectedRegion,
    newNodeId,
  };
}
