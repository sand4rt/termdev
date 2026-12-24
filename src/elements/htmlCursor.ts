import type { KeyEvent } from "@opentui/core";
import type { Client } from "chrome-remote-interface";
import { createSignal } from "solid-js";
import { clamp } from "../tree.ts";
import { formatDomNode, parseDomLineId, type DomNodeRecord, type UseDomTreeResult } from "./dom.ts";

// Vim small words: keyword runs and punctuation runs, skipping whitespace.
const words = (text: string) => [...text.matchAll(/[\p{L}\p{N}_]+|[^\p{L}\p{N}_\s]+/gu)];

type Field = {
  start: number;
  value: string;
  kind: "tag" | "name" | "value" | "text" | "contents";
  name?: string;
};

/** Map the displayed row back to real DOM fields, not the collapsed HTML preview. */
function fields(node: DomNodeRecord, closing: boolean): Field[] {
  if (node.nodeType === 3) return [{ start: 1, value: node.nodeValue.replace(/\s+/g, " ").trim(), kind: "text" }];
  if (node.nodeType !== 1) return [];
  const tag = node.localName || node.nodeName.toLowerCase();
  const result: Field[] = [{ start: closing ? 2 : 1, value: tag, kind: "tag" }];
  if (closing) return result;
  let start = tag.length + 2;
  for (let i = 0; i < node.attributes.length; i += 2) {
    const name = node.attributes[i]!, value = node.attributes[i + 1]!;
    result.push({ start, value: name, kind: "name", name });
    start += name.length;
    if (value) {
      result.push({ start: start + 2, value, kind: "value", name });
      start += value.length + 3;
    }
    start++;
  }
  return result;
}

type Draft = {
  node: DomNodeRecord;
  lineId: string;
  line: string;
  field: Field;
  from: number;
  to: number;
  insert: string;
  raw: string;
  original?: Promise<string | undefined>;
};

async function apply(c: Client, d: Draft) {
  const { node, field, from, to, insert } = d;
  const { nodeId } = node;
  const value = field.value.slice(0, from) + insert + field.value.slice(to);
  if (field.kind === "contents") {
    const original = await d.original;
    if (original == null || (await c.DOM.getOuterHTML({ nodeId })).outerHTML !== original)
      throw Error("Element changed while editing");
    const { object } = await c.DOM.resolveNode({ nodeId });
    const objectId = object.objectId;
    if (!objectId) throw Error("Element unavailable");
    try {
      const { exceptionDetails } = await c.Runtime.callFunctionOn({
        objectId,
        functionDeclaration: "function (html) { this.innerHTML = html; }",
        arguments: [{ value }],
      });
      if (exceptionDetails) throw Error(exceptionDetails.text);
    } finally {
      await c.Runtime.releaseObject({ objectId });
    }
    return;
  }
  if (field.kind === "text") {
    // The tree collapses whitespace and truncates long text. Preserve the original outside the edit.
    if (node.nodeValue !== d.raw) throw Error("Text changed while editing");
    const offsets = [...d.raw.matchAll(/\S|\s+/g)].filter((m) => m.index !== 0 || m[0].trim());
    const start = offsets[from]!.index;
    const end = offsets[to]?.index ?? d.raw.length;
    await c.DOM.setNodeValue({ nodeId, value: d.raw.slice(0, start) + insert + d.raw.slice(end) });
    return;
  }
  if (field.kind === "tag") {
    if (!/^[a-zA-Z][\w:.-]*$/.test(value)) throw Error("Invalid tag name");
    return (await c.DOM.setNodeName({ nodeId, name: value })).nodeId;
  }
  const name = field.name!;
  const index = node.attributes.findIndex((attr, i) => i % 2 === 0 && attr === name);
  if (index < 0 || node.attributes[index + 1] !== d.raw) throw Error("Attribute changed while editing");
  if (field.kind === "value") await c.DOM.setAttributeValue({ nodeId, name, value });
  else {
    if (!/^[\w:.-]+$/.test(value)) throw Error("Invalid attribute name");
    const escaped = d.raw.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
    await c.DOM.setAttributesAsText({ nodeId, name, text: `${value}="${escaped}"` });
  }
}

export function createHtmlCursor(dom: UseDomTreeResult, client: () => Client | null, status: (s: string) => void) {
  const [column, setColumn] = createSignal(0);
  const [draft, setDraft] = createSignal<Draft>();
  const current = () => dom.flatDom()[dom.selectedDomIndex()];
  const position = () => Math.min(column(), Math.max(0, (current()?.text.length ?? 1) - 1));
  const cursor = () => {
    const d = draft();
    if (!d) return { column: position() };
    const start = d.field.start + d.from;
    return { column: start + d.insert.length, preview: d.line.slice(0, start) + d.insert + d.line.slice(d.field.start + d.to) };
  };

  function onKey(key: KeyEvent, input: string) {
    const d = draft();
    if (d) {
      key.preventDefault();
      if (key.name === "escape" || key.name === "return") {
        setDraft(undefined);
        const c = client();
        if (c && dom.node(d.node.nodeId) === d.node && dom.selectedDomNodeId() === d.lineId) {
          setColumn(d.field.start + d.from + Math.max(0, d.insert.length - 1));
          void apply(c, d).then((id) => {
            if (id && c === client()) dom.revealDomNode(id);
          }).catch((err) => status(String(err)));
        }
      } else if (key.ctrl && input === "u") setDraft(undefined);
      else if (key.name === "backspace") setDraft({ ...d, insert: d.insert.slice(0, -1) });
      else if (!key.ctrl && !key.meta && [...key.sequence].length === 1 && key.sequence >= " ")
        setDraft({ ...d, insert: d.insert + key.sequence });
      return true;
    }
    const line = current();
    if (!line || key.ctrl || key.meta) return false;
    const text = line.text;
    const col = position();
    if (input === "cit") {
      const c = client();
      const id = parseDomLineId(line.nodeId);
      const selected = id && dom.node(id);
      const node = selected && selected.nodeType !== 1 && selected.parentId ? dom.node(selected.parentId) : selected;
      if (!c || !node || node.nodeType !== 1) { status("Select an element or its contents"); return true; }
      if (/^(area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)$/.test(node.localName)) {
        status("Void elements have no contents");
        return true;
      }
      dom.revealDomNode(node.nodeId);
      const open = formatDomNode(node, true, true);
      const field: Field = { start: open.length, value: "", kind: "contents" };
      const original = c.DOM.getOuterHTML({ nodeId: node.nodeId }).then((r) => r.outerHTML).catch(() => undefined);
      setDraft({ node, lineId: dom.selectedDomNodeId()!, line: `${open}</${node.localName}>`, field,
        from: 0, to: 0, insert: "", raw: "", original });
      return true;
    }
    if (input === "cw" || input === "ciw" || input === "ciq" || input === 'ci"' || input === "ci'") {
      const id = parseDomLineId(line.nodeId);
      const node = id && dom.node(id);
      const quoted = input !== "cw" && input !== "ciw";
      const field = node && fields(node, line.nodeId.endsWith(":close")).find((f) => quoted
        ? f.kind === "value" && f.start + f.value.length >= col
        : f.start + f.value.length > col);
      if (quoted && !field) { status("No quoted attribute value here"); return true; }
      if (!node || !field) { status("Move to a tag, attribute or text word"); return true; }
      let from = quoted ? 0 : Math.max(0, col - field.start);
      let to = field.value.length;
      if (!quoted) {
        const token = words(field.value).find((m) => m.index + m[0].length > from);
        if (token) {
          if (input === "ciw") from = token.index;
          to = from < token.index ? token.index : token.index + token[0].length;
        }
      }
      if (field.start + to > text.length - 1) { status("Use cc to edit the full element"); return true; }
      const index = node.attributes.findIndex((attr, i) => i % 2 === 0 && attr === field.name);
      const raw = field.kind === "text" ? node.nodeValue : node.attributes[index + 1] ?? "";
      setDraft({ node, lineId: line.nodeId, line: text, field, from, to, insert: "", raw });
      return true;
    }
    if (input === "0" || input === "^") setColumn(0);
    else if (input === "$") setColumn(text.length - 1);
    else {
      const motion = /^(\d*)([hlwbe])$/.exec(input);
      if (!motion) return false;
      const count = Number(motion[1]) || 1;
      const op = motion[2];
      if (op === "h" || op === "l") setColumn(clamp(col + (op === "h" ? -count : count), 0, text.length - 1));
      else {
        const stops = words(text).map((m) => m.index + (op === "e" ? m[0].length - 1 : 0));
        setColumn(op === "b" ? stops.filter((n) => n < col).at(-count) ?? 0
          : stops.filter((n) => n > col)[count - 1] ?? text.length - 1);
      }
    }
    return true;
  }

  return { cursor, onKey, editing: () => !!draft(), reset: () => { setDraft(undefined); setColumn(0); } };
}
