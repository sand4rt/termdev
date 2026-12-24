import { createSignal, createMemo, createEffect, on, type Accessor, type Setter } from "solid-js";
import type { LogNode, FlatLogLine } from "../tree.ts";
import { formatResponseBody, jsonTree, matchesRequest, duration, type NetRecord } from "./body.ts";
import { formatTime } from "../format.ts";
import { clamp, flattenLogTree, updateNodeById, findNodeById } from "../tree.ts";
import { NET_MAX_ITEMS, HEADER_LIMIT, BODY_LINE_LIMIT } from "../theme.ts";

export type UseNetTreeResult = {
  netTree: Accessor<LogNode[]>;
  flatNet: Accessor<FlatLogLine[]>;
  selectedNetNodeId: Accessor<string | null>;
  setSelectedNetNodeId: Setter<string | null>;
  followNetTail: Accessor<boolean>;
  setFollowNetTail: Setter<boolean>;
  netScrollTop: Accessor<number>;
  setNetScrollTop: Setter<number>;
  selectedNetIndex: Accessor<number>;
  netSearchQuery: Accessor<string>;
  setNetSearchQuery: Setter<string>;
  netSearchOpen: Accessor<boolean>;
  setNetSearchOpen: Setter<boolean>;
  clearNetwork: () => void;
  toggleWaterfall: () => void;
  upsertNet: (rid: string, patch: Partial<NetRecord>) => void;
  ensureNetRequestNode: (rid: string) => void;
  updateNetNodeLabel: (rid: string) => void;
  toggleNetExpandSelected: (
    getResponseBody: (requestId: string) => Promise<{ body: string; base64Encoded: boolean }>,
  ) => Promise<void>;
  collapseNetSelectedRegion: () => void;
  getNetRecord: (rid: string) => NetRecord | undefined;
  /** Every request still in the list, oldest first. */
  records: () => NetRecord[];
};

export function useNetTree(visibleLogLines: Accessor<number>): UseNetTreeResult {
  const [netTree, setNetTree] = createSignal<LogNode[]>([]);
  const [followNetTail, setFollowNetTail] = createSignal(true);
  const [netScrollTop, setNetScrollTop] = createSignal(0);
  const [selectedNetNodeId, setSelectedNetNodeId] = createSignal<string | null>(null);
  const [netSearchOpen, setNetSearchOpen] = createSignal(false);
  const [netSearchQuery, setNetSearchQuery] = createSignal("");

  const netById = new Map<string, NetRecord>();
  let isExpanding = false;
  let nextNodeId = 0;

  const newNodeId = () => `net_n${++nextNodeId}`;

  const filteredNetTree = createMemo(() => {
    const tree = netTree();
    const q = netSearchQuery().trim().toLowerCase();
    if (!q) return tree;

    return tree.filter((n) => {
      const hay = `${n.label ?? ""} ${n.text ?? ""}`.toLowerCase();
      return matchesRequest(netById.get(n.net?.requestId ?? ""), hay, q);
    });
  });

  const [waterfall, setWaterfall] = createSignal(false);
  const flatNet = createMemo(() => {
    const nodes = filteredNetTree();
    if (!waterfall()) return flattenLogTree(nodes);
    const records = nodes.map((n) => netById.get(n.net?.requestId ?? ""));
    let start = Infinity,
      end = -Infinity;
    for (const r of records) {
      if (r?.startTimestamp == null) continue;
      start = Math.min(start, r.startTimestamp);
      end = Math.max(end, r.endTimestamp ?? r.startTimestamp);
    }
    const scale = 18 / Math.max(0.001, end - start);
    return flattenLogTree(
      nodes.map((n, i) => {
        const r = records[i];
        if (r?.startTimestamp == null) return n;
        const offset = Math.min(17, Math.floor((r.startTimestamp - start) * scale));
        const width = Math.max(1, Math.ceil(((r.endTimestamp ?? end) - start) * scale) - offset);
        const bar = (" ".repeat(offset) + (r.endTimestamp ? "━" : "┄").repeat(width)).padEnd(18);
        return { ...n, label: `│${bar}│ ${n.label}` };
      }),
    );
  });

  const selectedNetIndex = createMemo(() => {
    const flat = flatNet();
    if (!flat.length) return -1;
    const sel = selectedNetNodeId();
    if (!sel) return flat.length - 1;
    const idx = flat.findIndex((l) => l.nodeId === sel);
    return idx >= 0 ? idx : flat.length - 1;
  });

  createEffect(
    on(
      [flatNet, followNetTail, visibleLogLines, selectedNetNodeId],
      ([flat, follow, visible, selected]) => {
        const len = flat.length;
        if (!len) {
          setSelectedNetNodeId(null);
          setNetScrollTop(0);
          return;
        }

        if (follow) {
          setSelectedNetNodeId(flat[len - 1]?.nodeId ?? null);
          setNetScrollTop(Math.max(0, len - visible));
          return;
        }

        // Filtering can replace the entire result set without changing its length.
        const current = flat[selectedNetIndex()]?.nodeId;
        if (current && current !== selected) setSelectedNetNodeId(current);
        setNetScrollTop((top) => clamp(top, 0, Math.max(0, len - visible)));
      },
    ),
  );

  createEffect(
    on(netSearchQuery, (q) => {
      if (q.trim()) setFollowNetTail(false);
    }),
  );

  const upsertNet = (rid: string, patch: Partial<NetRecord>) => {
    const prev = netById.get(rid) ?? ({ requestId: rid } as NetRecord);
    netById.set(rid, { ...prev, ...patch });
  };

  const getNetRecord = (rid: string) => netById.get(rid);

  const getNetLabel = (rid: string) => {
    const r = netById.get(rid);
    const time = formatTime(r?.wallTime != null ? r.wallTime * 1000 : Date.now());
    const method = r?.method ?? "";
    const url = r?.url ?? "";
    const status = typeof r?.status === "number" ? r.status : undefined;
    const tail = r?.errorText ? ` ✖ ${r.errorText}` : status != null ? ` ${status}` : "";
    const ms = duration(r);
    return `[${time}] ${method} ${url}${tail}${ms != null ? ` ${ms}ms` : ""}`.trimEnd();
  };

  const buildHeadersChildren = (headers?: Record<string, string>) => {
    const entries = Object.entries(headers ?? {});
    entries.sort((a, b) => a[0].localeCompare(b[0]));
    const sliced = entries.slice(0, HEADER_LIMIT);
    const children: LogNode[] = sliced.map(([k, v]) => ({
      id: newNodeId(),
      kind: "text" as const,
      text: `${k}: ${v}`,
    }));
    if (entries.length > HEADER_LIMIT) {
      children.push({
        id: newNodeId(),
        kind: "meta" as const,
        text: `… (${entries.length - HEADER_LIMIT} more headers)`,
      });
    }
    if (children.length === 0) children.push({ id: newNodeId(), kind: "meta" as const, text: "(no headers)" });
    return children;
  };

  const textNode = (text: string): LogNode => ({
    id: newNodeId(),
    kind: "text" as const,
    text,
  });

  const buildNetChildren = (rid: string): LogNode[] => {
    const r = netById.get(rid);
    const meta: LogNode[] = [];
    if (r?.type) meta.push(textNode(`type: ${r.type}`));
    if (r?.timing) {
      const parts = [];
      for (const [label, a, b] of [
        ["dns", "dnsStart", "dnsEnd"],
        ["connect", "connectStart", "connectEnd"],
        ["tls", "sslStart", "sslEnd"],
        ["wait", "sendEnd", "receiveHeadersStart"],
      ] as const) {
        const from = r.timing[a],
          to = r.timing[b];
        if (from != null && to != null && from >= 0 && to >= from) parts.push(`${label} ${(to - from).toFixed(1)}ms`);
      }
      if (parts.length) meta.push(textNode(parts.join("  ")));
    }
    if (r?.initiator) meta.push(textNode(`initiator: ${r.initiator}`));
    if (typeof r?.encodedDataLength === "number") meta.push(textNode(`bytes: ${r.encodedDataLength}`));

    const reqHeadersNode: LogNode = {
      id: `net:${rid}:reqHeaders`,
      kind: "entry" as const,
      label: `Request Headers (${Object.keys(r?.requestHeaders ?? {}).length})`,
      expanded: false,
      children: buildHeadersChildren(r?.requestHeaders),
      net: { requestId: rid, role: "headers", which: "request" },
    };

    const resLineParts: string[] = [];
    if (typeof r?.status === "number") resLineParts.push(String(r.status));
    if (r?.statusText) resLineParts.push(r.statusText);
    if (r?.mimeType) resLineParts.push(r.mimeType);
    const resMeta: LogNode[] = [];
    if (r?.protocol) resMeta.push(textNode(`protocol: ${r.protocol}`));
    if (r?.remoteIPAddress) {
      const port = typeof r.remotePort === "number" ? `:${r.remotePort}` : "";
      resMeta.push(textNode(`remote: ${r.remoteIPAddress}${port}`));
    }
    if (r?.fromDiskCache) resMeta.push(textNode(`fromDiskCache: true`));
    if (r?.fromServiceWorker) resMeta.push(textNode(`fromServiceWorker: true`));

    const resHeadersNode: LogNode = {
      id: `net:${rid}:resHeaders`,
      kind: "entry" as const,
      label: `Response Headers (${Object.keys(r?.responseHeaders ?? {}).length})`,
      expanded: false,
      children: buildHeadersChildren(r?.responseHeaders),
      net: { requestId: rid, role: "headers", which: "response" },
    };

    const bodyNode: LogNode = {
      id: `net:${rid}:body`,
      kind: "entry" as const,
      label: "Response Body",
      expanded: false,
      children: [{ id: newNodeId(), kind: "meta" as const, text: "(press z to load)" }],
      net: { requestId: rid, role: "body" },
    };

    const responseNode: LogNode = {
      id: `net:${rid}:response`,
      kind: "entry" as const,
      label: `Response${resLineParts.length ? `: ${resLineParts.join(" ")}` : ""}`,
      expanded: false,
      children: [resHeadersNode, ...resMeta, bodyNode],
      net: { requestId: rid, role: "response" },
    };

    const reqMeta: LogNode[] = [];
    if (r?.postData) {
      reqMeta.push({
        id: `net:${rid}:reqBody`,
        kind: "entry" as const,
        label: "Request Body",
        expanded: false,
        children: [{ id: newNodeId(), kind: "meta" as const, text: "(press z to view)" }],
        net: { requestId: rid, role: "body", which: "request" },
      });
    }

    const messages: LogNode[] =
      r?.type === "WebSocket"
        ? [
            {
              id: `net:${rid}:messages`,
              kind: "entry" as const,
              label: "Messages",
              expanded: false,
              children: [{ id: newNodeId(), kind: "meta" as const, text: "(press z to show)" }],
              net: { requestId: rid, role: "messages" },
            },
          ]
        : [];
    return [...meta, reqHeadersNode, ...reqMeta, responseNode, ...messages];
  };

  const buildBodyChildren = (body: string, base64Encoded: boolean): LogNode[] => {
    const tree = base64Encoded ? null : jsonTree(body, newNodeId);
    if (tree) return [{ id: newNodeId(), kind: "meta" as const, text: "(json)" }, ...tree];
    const { lines, typeHint } = formatResponseBody(body, base64Encoded);
    const children: LogNode[] = [
      { id: newNodeId(), kind: "meta" as const, text: typeHint },
      ...lines.slice(0, BODY_LINE_LIMIT).map(textNode),
    ];
    if (lines.length > BODY_LINE_LIMIT) {
      children.push({
        id: newNodeId(),
        kind: "meta" as const,
        text: `… (${lines.length - BODY_LINE_LIMIT} more lines)`,
      });
    }
    return children;
  };

  const ensureNetRequestNode = (rid: string) => {
    setNetTree((prev) => {
      const id = `net:${rid}`;
      if (findNodeById(prev, id)) {
        return updateNodeById(prev, id, (n) => ({ ...n, label: getNetLabel(rid) }));
      }
      const next = prev.concat([
        {
          id,
          kind: "entry" as const,
          label: getNetLabel(rid),
          expanded: false,
          net: { requestId: rid, role: "request" },
        },
      ]);
      return next.length > NET_MAX_ITEMS ? next.slice(next.length - NET_MAX_ITEMS) : next;
    });
  };

  /** Rebuilt request details keep what the user already expanded or loaded. */
  const keepExpansion = (next: LogNode[], prev: LogNode[] | undefined): LogNode[] => {
    if (!prev?.length) return next;
    const byId = new Map(prev.map((n) => [n.id, n]));
    return next.map((n) => {
      const old = byId.get(n.id);
      if (!old?.expanded) return n;
      if (n.net?.role === "body") return { ...n, expanded: true, children: old.children };
      return { ...n, expanded: true, children: keepExpansion(n.children ?? [], old.children) };
    });
  };

  const updateNetNodeLabel = (rid: string) => {
    const id = `net:${rid}`;
    setNetTree((prev) =>
      updateNodeById(prev, id, (n) => {
        const children =
          Array.isArray(n.children) && n.children.length > 0
            ? keepExpansion(buildNetChildren(rid), n.children)
            : n.children;
        return { ...n, label: getNetLabel(rid), children };
      }),
    );
  };

  const clearNetwork = () => {
    setNetTree([]);
    netById.clear();
    setSelectedNetNodeId(null);
    setNetScrollTop(0);
    setFollowNetTail(true);
    setNetSearchQuery("");
  };

  const setNodeExpanded = (nodeId: string, expanded: boolean) =>
    setNetTree((prev) => updateNodeById(prev, nodeId, (n) => ({ ...n, expanded })));

  const setNodeChildren = (nodeId: string, children: LogNode[]) =>
    setNetTree((prev) => updateNodeById(prev, nodeId, (n) => ({ ...n, loading: false, children })));

  const toggleNetExpandSelected = async (
    getResponseBody: (requestId: string) => Promise<{ body: string; base64Encoded: boolean }>,
  ) => {
    if (isExpanding) return;
    const flat = flatNet();
    if (!flat.length) return;
    const nodeId = selectedNetNodeId() ?? flat[flat.length - 1]?.nodeId;
    if (!nodeId) return;

    const node = findNodeById(netTree(), nodeId);
    if (!node) return;

    const hasChildren = Array.isArray(node.children) && node.children.length > 0;
    const expandable = node.kind === "entry" ? hasChildren || Boolean(node.net) : false;
    if (!expandable) return;

    const nextExpanded = !node.expanded;

    if (node.net?.role === "request") {
      const rid = node.net.requestId;
      setNetTree((prev) =>
        updateNodeById(prev, nodeId, (n) => {
          const already = Array.isArray(n.children) && n.children.length > 0;
          const children = already ? n.children : buildNetChildren(rid);
          return { ...n, expanded: nextExpanded, children };
        }),
      );
      return;
    }

    if (node.net?.role === "messages") {
      setNodeExpanded(nodeId, nextExpanded);
      if (!nextExpanded) return;
      const frames = netById.get(node.net.requestId)?.frames ?? [];
      setNodeChildren(
        nodeId,
        frames.length
          ? frames.slice(-BODY_LINE_LIMIT).map((f) => textNode(`${f.sent ? "↑" : "↓"} ${f.data}`))
          : [{ id: newNodeId(), kind: "meta" as const, text: "(no messages yet)" }],
      );
      return;
    }

    if (node.net?.role === "body" && node.net?.which === "request") {
      setNodeExpanded(nodeId, nextExpanded);
      if (!nextExpanded) return;

      const record = netById.get(node.net.requestId);
      if (record?.postData) {
        setNodeChildren(nodeId, buildBodyChildren(record.postData, false));
      }
      return;
    }

    if (node.net?.role === "body") {
      const rid = node.net.requestId;
      setNodeExpanded(nodeId, nextExpanded);
      if (!nextExpanded) return;

      const record = netById.get(rid);
      if (record?.responseBody) {
        const rb = record.responseBody;
        setNodeChildren(nodeId, buildBodyChildren(rb.body, rb.base64Encoded));
        return;
      }

      isExpanding = true;
      setNetTree((prev) =>
        updateNodeById(prev, nodeId, (n) => ({
          ...n,
          loading: true,
          children: [{ id: newNodeId(), kind: "meta" as const, text: "(loading response body...)" }],
        })),
      );
      try {
        const body = await getResponseBody(rid);
        upsertNet(rid, { responseBody: body });
        setNodeChildren(nodeId, buildBodyChildren(body.body, body.base64Encoded));
      } catch (err) {
        setNodeChildren(nodeId, [{ id: newNodeId(), kind: "meta" as const, text: `[body] ! ${String(err)}` }]);
      } finally {
        isExpanding = false;
      }
      return;
    }

    setNodeExpanded(nodeId, nextExpanded);
  };

  const collapseNetSelectedRegion = () => {
    const flat = flatNet();
    const tree = netTree();
    if (!flat.length) return;
    const currentId = selectedNetNodeId() ?? flat[flat.length - 1]?.nodeId;
    if (!currentId) return;

    const current = findNodeById(tree, currentId);
    if (current?.expanded) {
      setNodeExpanded(currentId, false);
      return;
    }

    const flatIndex = flat.findIndex((l) => l.nodeId === currentId);
    if (flatIndex < 0) return;
    let parentId = flat[flatIndex]?.parentId ?? null;
    while (parentId) {
      const parentNode = findNodeById(tree, parentId);
      if (parentNode?.expanded) {
        setSelectedNetNodeId(parentId);
        setNodeExpanded(parentId, false);
        return;
      }
      const parentFlatIndex = flat.findIndex((l) => l.nodeId === parentId);
      parentId = parentFlatIndex >= 0 ? flat[parentFlatIndex]!.parentId : null;
    }
  };

  return {
    netTree,
    flatNet,
    selectedNetNodeId,
    setSelectedNetNodeId,
    followNetTail,
    setFollowNetTail,
    netScrollTop,
    setNetScrollTop,
    selectedNetIndex,
    netSearchQuery,
    setNetSearchQuery,
    netSearchOpen,
    setNetSearchOpen,
    clearNetwork,
    toggleWaterfall: () => setWaterfall((v) => !v),
    upsertNet,
    ensureNetRequestNode,
    updateNetNodeLabel,
    toggleNetExpandSelected,
    collapseNetSelectedRegion,
    getNetRecord,
    records: () => netTree().flatMap((n) => (n.net ? [netById.get(n.net.requestId)!].filter(Boolean) : [])),
  };
}
