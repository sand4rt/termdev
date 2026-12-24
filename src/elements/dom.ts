import { createSignal, createMemo, createEffect, on, type Accessor, type Setter } from "solid-js";
import { clamp, type FlatLogLine } from "../tree.ts";
import { COLORS } from "../theme.ts";
import type { Segment } from "../Rows.tsx";
import { CSS_COLORS, highlightCss, highlightCssTextLine, type CssColors } from "./css.ts";

/** Subset of CDP DOM.Node that we keep around. */
export type CdpDomNode = {
  nodeId: number;
  parentId?: number;
  nodeType: number;
  nodeName: string;
  localName?: string;
  nodeValue?: string;
  childNodeCount?: number;
  children?: CdpDomNode[];
  attributes?: string[];
  publicId?: string;
  systemId?: string;
};

export type DomNodeRecord = {
  nodeId: number;
  parentId: number | null;
  nodeType: number;
  nodeName: string;
  localName: string;
  nodeValue: string;
  attributes: string[];
  childNodeCount: number;
  /** undefined = children not loaded yet */
  children?: number[];
};

export type DomEvent =
  | { type: "documentUpdated" }
  | { type: "setChildNodes"; parentId: number; nodes: CdpDomNode[] }
  | { type: "childNodeInserted"; parentNodeId: number; previousNodeId: number; node: CdpDomNode }
  | { type: "childNodeRemoved"; parentNodeId: number; nodeId: number }
  | { type: "childNodeCountUpdated"; nodeId: number; childNodeCount: number }
  | { type: "attributeModified"; nodeId: number; name: string; value: string }
  | { type: "attributeRemoved"; nodeId: number; name: string }
  | { type: "characterDataModified"; nodeId: number; characterData: string };

const ELEMENT_NODE = 1;
const TEXT_NODE = 3;
const COMMENT_NODE = 8;
const DOCUMENT_NODE = 9;
const DOCUMENT_TYPE_NODE = 10;

const TEXT_PREVIEW_LIMIT = 200;

export const DOM_LINE_PREFIX = "dom:";

export function domLineId(nodeId: number): string {
  return `${DOM_LINE_PREFIX}${nodeId}`;
}

export function parseDomLineId(lineId: string | null | undefined): number | null {
  if (!lineId || !lineId.startsWith(DOM_LINE_PREFIX)) return null;
  // Closing-tag / loading lines ("dom:12:close") resolve to their owning node.
  const n = Number(lineId.slice(DOM_LINE_PREFIX.length).split(":")[0]);
  return Number.isFinite(n) ? n : null;
}

export type DomApi = {
  getDocument: () => Promise<CdpDomNode>;
  requestChildNodes: (nodeId: number) => Promise<void>;
};

export type UseDomTreeResult = {
  flatDom: Accessor<FlatLogLine[]>;
  selectedDomNodeId: Accessor<string | null>;
  setSelectedDomNodeId: Setter<string | null>;
  domScrollTop: Accessor<number>;
  setDomScrollTop: Setter<number>;
  selectedDomIndex: Accessor<number>;
  hasDomNode: (nodeId: number) => boolean;
  node: (nodeId: number) => DomNodeRecord | undefined;
  isElement: (nodeId: number) => boolean;
  /** Expands every ancestor of the node and selects it. */
  revealDomNode: (nodeId: number) => boolean;
  rootId: Accessor<number|null>;
  /** Labels like `div#app.card` for element ancestors, nearest first. */
  ancestorLabels: (nodeId: number) => string[];
  loadDocument: (api: DomApi) => Promise<void>;
  resetDom: () => void;
  handleDomEvent: (ev: DomEvent) => void;
  toggleDomExpandSelected: (api: DomApi) => Promise<void>;
  collapseDomSelectedRegion: () => void;
};

function isWhitespaceText(n: DomNodeRecord): boolean {
  return n.nodeType === TEXT_NODE && n.nodeValue.trim() === "";
}

function formatAttributes(attrs: string[]): string {
  let out = "";
  for (let i = 0; i + 1 < attrs.length; i += 2) {
    const name = attrs[i]!;
    const value = attrs[i + 1]!;
    out += value === "" ? ` ${name}` : ` ${name}="${value}"`;
  }
  return out;
}

export function elementLabel(n: DomNodeRecord): string {
  let label = n.localName || n.nodeName.toLowerCase();
  for (let i = 0; i + 1 < n.attributes.length; i += 2) {
    const value = n.attributes[i + 1]!.trim();
    if (n.attributes[i] === "id" && value) label += `#${value}`;
    if (n.attributes[i] === "class" && value) label += value.split(/\s+/).map((c) => `.${c}`).join("");
  }
  return label;
}

export function formatDomNode(n: DomNodeRecord, expanded: boolean, hasChildren: boolean): string {
  switch (n.nodeType) {
    case ELEMENT_NODE: {
      const tag = n.localName || n.nodeName.toLowerCase();
      const open = `<${tag}${formatAttributes(n.attributes)}>`;
      if (!hasChildren) return `${open}</${tag}>`;
      return expanded ? open : `${open}…</${tag}>`;
    }
    case TEXT_NODE: {
      const t = n.nodeValue.replace(/\s+/g, " ").trim();
      const s = t.length > TEXT_PREVIEW_LIMIT ? `${t.slice(0, TEXT_PREVIEW_LIMIT)}…` : t;
      return `"${s}"`;
    }
    case COMMENT_NODE:
      return `<!--${n.nodeValue}-->`;
    case DOCUMENT_TYPE_NODE:
      return `<!DOCTYPE ${n.nodeName}>`;
    case DOCUMENT_NODE:
      return "#document";
    default:
      return n.nodeName;
  }
}

export function useDomTree(visibleLines: Accessor<number>): UseDomTreeResult {
  const nodes = new Map<number, DomNodeRecord>();
  const [rootId, setRootId] = createSignal<number | null>(null);
  const [version, setVersion] = createSignal(0);
  const [expanded, setExpanded] = createSignal<Set<number>>(new Set());
  const [selectedDomNodeId, setSelectedDomNodeId] = createSignal<string | null>(null);
  const [domScrollTop, setDomScrollTop] = createSignal(0);
  let loadSeq = 0;

  const bump = () => setVersion((v) => v + 1);

  const removeSubtree = (nodeId: number) => {
    const n = nodes.get(nodeId);
    if (!n) return;
    for (const c of n.children ?? []) removeSubtree(c);
    nodes.delete(nodeId);
  };

  const ingest = (raw: CdpDomNode, parentId: number | null): number => {
    const existing = nodes.get(raw.nodeId);
    if (existing?.children) for (const c of existing.children) removeSubtree(c);
    const rec: DomNodeRecord = {
      nodeId: raw.nodeId,
      parentId,
      nodeType: raw.nodeType,
      nodeName: raw.nodeName,
      localName: raw.localName ?? "",
      nodeValue: raw.nodeValue ?? "",
      attributes: raw.attributes ?? [],
      childNodeCount: raw.childNodeCount ?? raw.children?.length ?? 0,
      children: raw.children ? raw.children.map((c) => ingest(c, raw.nodeId)) : undefined,
    };
    nodes.set(raw.nodeId, rec);
    return raw.nodeId;
  };

  const visibleChildren = (n: DomNodeRecord): number[] =>
    (n.children ?? []).filter((c) => {
      const cn = nodes.get(c);
      return cn && !isWhitespaceText(cn);
    });

  const nodeHasChildren = (n: DomNodeRecord) =>
    n.children ? visibleChildren(n).length > 0 : n.childNodeCount > 0;

  const flatDom = createMemo<FlatLogLine[]>(() => {
    version();
    const root = rootId();
    const exp = expanded();
    if (root == null) return [];
    const rootNode = nodes.get(root);
    if (!rootNode) return [];

    const out: FlatLogLine[] = [];
    const walk = (id: number, parentLine: string | null, indent: number, inStyle = false) => {
      const n = nodes.get(id);
      if (!n || isWhitespaceText(n)) return;
      const hasChildren = nodeHasChildren(n);
      const isExpanded = hasChildren && exp.has(id);
      const lineId = domLineId(id);
      out.push({
        nodeId: lineId,
        parentId: parentLine,
        indent,
        text: formatDomNode(n, isExpanded, hasChildren),
        expandable: hasChildren,
        expanded: isExpanded,
        ...(inStyle && n.nodeType === TEXT_NODE ? { lang: "css" as const } : {}),
      });
      if (!isExpanded) return;
      if (!n.children) {
        out.push({
          nodeId: `${lineId}:loading`,
          parentId: lineId,
          indent: indent + 1,
          text: "(loading…)",
          expandable: false,
          expanded: false,
        });
        return;
      }
      const isStyle = n.nodeType === ELEMENT_NODE && (n.localName || n.nodeName).toLowerCase() === "style";
      for (const c of n.children) walk(c, lineId, indent + 1, isStyle);
      if (n.nodeType === ELEMENT_NODE) {
        out.push({
          nodeId: `${lineId}:close`,
          parentId: lineId,
          indent,
          text: `</${n.localName || n.nodeName.toLowerCase()}>`,
          expandable: false,
          expanded: false,
        });
      }
    };
    // Skip the #document wrapper itself; show its children at top level.
    for (const c of rootNode.children ?? []) walk(c, null, 0);
    return out;
  });

  const selectedDomIndex = createMemo(() => {
    const flat = flatDom();
    if (!flat.length) return -1;
    const sel = selectedDomNodeId();
    const idx = sel ? flat.findIndex((l) => l.nodeId === sel) : -1;
    return idx >= 0 ? idx : 0;
  });

  createEffect(
    on([() => flatDom().length, visibleLines], ([len, visible]) => {
      setDomScrollTop((top) => clamp(top, 0, Math.max(0, len - visible)));
    }),
  );

  const resetDom = () => {
    loadSeq++;
    nodes.clear();
    setRootId(null);
    setExpanded(new Set<number>());
    setSelectedDomNodeId(null);
    setDomScrollTop(0);
    bump();
  };

  const loadDocument = async (api: DomApi) => {
    const seq = ++loadSeq;
    const doc = await api.getDocument();
    if (seq !== loadSeq) return;
    nodes.clear();
    const id = ingest(doc, null);
    setRootId(id);

    // Auto-expand <html> and <body> so there is something useful to look at.
    const auto = new Set<number>();
    const html = (nodes.get(id)?.children ?? [])
      .map((c) => nodes.get(c))
      .find((n) => n?.nodeType === ELEMENT_NODE);
    if (html) {
      auto.add(html.nodeId);
      const body = (html.children ?? [])
        .map((c) => nodes.get(c))
        .find((n) => n?.localName === "body");
      if (body) {
        auto.add(body.nodeId);
        if (!body.children) void api.requestChildNodes(body.nodeId).catch(() => {});
      }
    }
    setExpanded(auto);
    setSelectedDomNodeId(html ? domLineId(html.nodeId) : null);
    setDomScrollTop(0);
    bump();
  };

  const handleDomEvent = (ev: DomEvent) => {
    switch (ev.type) {
      case "documentUpdated":
        // Handled by the caller (needs to re-fetch the document).
        return;
      case "setChildNodes": {
        const parent = nodes.get(ev.parentId);
        if (!parent) return;
        for (const c of parent.children ?? []) removeSubtree(c);
        parent.children = ev.nodes.map((n) => ingest(n, ev.parentId));
        parent.childNodeCount = parent.children.length;
        break;
      }
      case "childNodeInserted": {
        const parent = nodes.get(ev.parentNodeId);
        if (!parent) return;
        parent.childNodeCount += 1;
        if (!parent.children) break;
        const id = ingest(ev.node, ev.parentNodeId);
        const prevIdx = ev.previousNodeId ? parent.children.indexOf(ev.previousNodeId) : -1;
        parent.children = [...parent.children];
        parent.children.splice(prevIdx + 1, 0, id);
        break;
      }
      case "childNodeRemoved": {
        const parent = nodes.get(ev.parentNodeId);
        if (parent) {
          parent.childNodeCount = Math.max(0, parent.childNodeCount - 1);
          if (parent.children) parent.children = parent.children.filter((c) => c !== ev.nodeId);
        }
        removeSubtree(ev.nodeId);
        break;
      }
      case "childNodeCountUpdated": {
        const n = nodes.get(ev.nodeId);
        if (!n) return;
        n.childNodeCount = ev.childNodeCount;
        break;
      }
      case "attributeModified": {
        const n = nodes.get(ev.nodeId);
        if (!n) return;
        const attrs = [...n.attributes];
        let found = false;
        for (let i = 0; i + 1 < attrs.length; i += 2) {
          if (attrs[i] === ev.name) {
            attrs[i + 1] = ev.value;
            found = true;
            break;
          }
        }
        if (!found) attrs.push(ev.name, ev.value);
        n.attributes = attrs;
        break;
      }
      case "attributeRemoved": {
        const n = nodes.get(ev.nodeId);
        if (!n) return;
        const attrs: string[] = [];
        for (let i = 0; i + 1 < n.attributes.length; i += 2) {
          if (n.attributes[i] !== ev.name) attrs.push(n.attributes[i]!, n.attributes[i + 1]!);
        }
        n.attributes = attrs;
        break;
      }
      case "characterDataModified": {
        const n = nodes.get(ev.nodeId);
        if (!n) return;
        n.nodeValue = ev.characterData;
        break;
      }
    }
    bump();
  };

  const currentNodeId = (): number | null => {
    const flat = flatDom();
    const idx = selectedDomIndex();
    if (idx < 0) return null;
    return parseDomLineId(flat[idx]?.nodeId);
  };

  const toggleDomExpandSelected = async (api: DomApi) => {
    const id = currentNodeId();
    if (id == null) return;
    const n = nodes.get(id);
    if (!n || !nodeHasChildren(n)) return;
    const isOpen = expanded().has(id);
    setExpanded((prev) => {
      const next = new Set(prev);
      if (isOpen) next.delete(id);
      else next.add(id);
      return next;
    });
    if (!isOpen && !n.children) {
      try {
        await api.requestChildNodes(id);
      } catch {
        // ignore; node may have been removed
      }
    }
  };

  const collapseDomSelectedRegion = () => {
    const id = currentNodeId();
    if (id == null) return;
    if (expanded().has(id)) {
      setSelectedDomNodeId(domLineId(id));
      setExpanded((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      return;
    }
    let p = nodes.get(id)?.parentId ?? null;
    while (p != null) {
      if (expanded().has(p)) {
        const pid = p;
        setSelectedDomNodeId(domLineId(pid));
        setExpanded((prev) => {
          const next = new Set(prev);
          next.delete(pid);
          return next;
        });
        return;
      }
      p = nodes.get(p)?.parentId ?? null;
    }
  };

  return {
    flatDom,
    selectedDomNodeId,
    setSelectedDomNodeId,
    domScrollTop,
    setDomScrollTop,
    selectedDomIndex,
    hasDomNode: (id) => nodes.has(id),
    node: (id) => nodes.get(id),
    isElement: (id) => nodes.get(id)?.nodeType === ELEMENT_NODE,
    rootId,
    revealDomNode: (id) => {
      if (!nodes.has(id)) return false;
      setExpanded((prev) => {
        const next = new Set(prev);
        for (let p = nodes.get(id)?.parentId ?? null; p != null; p = nodes.get(p)?.parentId ?? null) next.add(p);
        return next;
      });
      setSelectedDomNodeId(domLineId(id));
      bump();
      return true;
    },
    ancestorLabels: (id) => {
      const out: string[] = [];
      for (let p = nodes.get(id)?.parentId ?? null; p != null; p = nodes.get(p)?.parentId ?? null) {
        const n = nodes.get(p);
        if (n?.nodeType === ELEMENT_NODE) out.push(elementLabel(n));
      }
      return out;
    },
    loadDocument,
    resetDom,
    handleDomEvent,
    toggleDomExpandSelected,
    collapseDomSelectedRegion,
  };
}

export type HtmlColors = {
  tag: string;
  attr: string;
  value: string;
  punct: string;
  text: string;
  comment: string;
  keyword: string;
};

export const HTML_COLORS: HtmlColors = {
  tag: COLORS.htmlTag,
  attr: COLORS.htmlAttr,
  value: COLORS.htmlValue,
  punct: COLORS.htmlPunct,
  text: COLORS.htmlText,
  comment: COLORS.htmlComment,
  keyword: COLORS.htmlKeyword,
};

/** Splits a formatted DOM line into colored tokens. */
export function highlightDomLine(line: string, HL: HtmlColors = HTML_COLORS, css: CssColors = CSS_COLORS): Segment[] {
  if (line.startsWith("<!--")) return [{ text: line, color: HL.comment }];
  if (line.startsWith("<!DOCTYPE")) {
    return [
      { text: "<!", color: HL.punct },
      { text: "DOCTYPE", color: HL.keyword },
      { text: line.slice(9, -1), color: HL.attr },
      { text: ">", color: HL.punct },
    ];
  }
  if (!line.startsWith("<")) return [{ text: line, color: line.startsWith("(") ? HL.comment : HL.text }];

  const out: Segment[] = [];
  const re = /(<\/?)([^\s>\/]+)|\s+([^\s=>]+)(?:(=)("[^"]*"))?|(\/?>)|(…)/gy;
  let m: RegExpExecArray | null;
  let last = 0;
  while ((m = re.exec(line))) {
    if (m[1]) out.push({ text: m[1], color: HL.punct }, { text: m[2]!, color: HL.tag });
    else if (m[3]) {
      out.push({ text: m[0].slice(0, m[0].length - m[3].length - (m[4] ? 1 + m[5]!.length : 0)) });
      out.push({ text: m[3], color: HL.attr });
      if (m[4] && m[3].toLowerCase() === "style" && m[5]!.length > 2) {
        out.push({ text: "=", color: HL.punct }, { text: '"', color: HL.value });
        out.push(...highlightCss(m[5]!.slice(1, -1), true, css));
        out.push({ text: '"', color: HL.value });
      } else if (m[4]) out.push({ text: "=", color: HL.punct }, { text: m[5]!, color: HL.value });
    } else if (m[6]) out.push({ text: m[6], color: HL.punct });
    else out.push({ text: m[7]!, color: HL.comment });
    last = re.lastIndex;
  }
  if (last < line.length) out.push({ text: line.slice(last), color: HL.text });
  return out;
}

/** Highlights an Elements row: CSS for `<style>` text, HTML otherwise. */
export function highlightElementsLine(text: string, line: FlatLogLine): Segment[] {
  return line.lang === "css" ? highlightCssTextLine(text) : highlightDomLine(text);
}

export function classifyDomLine(line: string): { color?: string; dim?: boolean } {
  if (line.startsWith("<!--")) return { color: COLORS.gray, dim: true };
  if (line.startsWith("<!DOCTYPE")) return { color: COLORS.gray };
  if (line.startsWith("<")) return { color: COLORS.magentaBright };
  if (line.startsWith('"')) return { color: COLORS.white };
  if (line.startsWith("(")) return { dim: true };
  return {};
}
