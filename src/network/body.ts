import { splitLines, type LogNode } from "../tree.ts";

export type NetRecord = {
  frame?: import("../editor.ts").Frame;
  requestId: string;
  startTimestamp?: number;
  wallTime?: number;
  timing?: Record<string, number>;
  endTimestamp?: number;
  method?: string;
  url?: string;
  type?: string;
  initiator?: string;
  requestHeaders?: Record<string, string>;
  postData?: string;
  status?: number;
  statusText?: string;
  mimeType?: string;
  protocol?: string;
  remoteIPAddress?: string;
  remotePort?: number;
  fromDiskCache?: boolean;
  fromServiceWorker?: boolean;
  responseHeaders?: Record<string, string>;
  encodedDataLength?: number;
  errorText?: string;
  canceled?: boolean;
  responseBody?: { body: string; base64Encoded: boolean };
};

export function matchesRequest(record: NetRecord | undefined, label: string, query: string) {
  return query
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .every((term) => {
      const threshold = /^(size|duration)(>=|<=|>|<)(\d+)$/.exec(term);
      if (threshold) {
        const value = threshold[1] === "size" ? record?.encodedDataLength : duration(record);
        if (value == null) return false;
        const limit = Number(threshold[3]);
        return threshold[2] === ">"
          ? value > limit
          : threshold[2] === "<"
            ? value < limit
            : threshold[2] === ">="
              ? value >= limit
              : value <= limit;
      }
      const status = /^status:?(>=|<=|>|<|=|:)(\d+)$/.exec(term);
      if (status) {
        const n = record?.status,
          expected = Number(status[2]);
        if (n == null) return false;
        switch (status[1]) {
          case ">":
            return n > expected;
          case "<":
            return n < expected;
          case ">=":
            return n >= expected;
          case "<=":
            return n <= expected;
          default:
            return n === expected;
        }
      }
      const field = /^(method|type|domain)[:=](.+)$/.exec(term);
      if (field) {
        if (field[1] === "domain") return URL.parse(record?.url ?? "")?.hostname.includes(field[2]!) ?? false;
        return record?.[field[1] as "method" | "type"]?.toLowerCase() === field[2];
      }
      return `${label} ${record?.url ?? ""}`.toLowerCase().includes(term);
    });
}

export function duration(record?: NetRecord) {
  if (record?.startTimestamp == null || record.endTimestamp == null) return;
  return Math.max(0, Math.round((record.endTimestamp - record.startTimestamp) * 1000));
}

export function curl(record: NetRecord) {
  const quote = (s: string) => `'${s.replaceAll("'", "'\\''")}'`;
  const args = ["curl", "--globoff", "-X", quote(record.method ?? "GET")];
  for (const [k, v] of Object.entries(record.requestHeaders ?? {})) {
    if (/^(accept|content-type|accept-language)$/i.test(k)) args.push("-H", quote(`${k}: ${v}`));
  }
  if (record.postData != null) args.push("--data-raw", quote(record.postData));
  return [...args, "--", quote(record.url ?? "")].join(" ");
}

export function serializeBodyOnly(node: LogNode): string[] {
  if (node.kind === "meta") {
    return [];
  }
  if (node.kind === "text") {
    return [node.text ?? ""];
  }
  if (node.kind === "entry" && node.net?.role === "body") {
    const children = Array.isArray(node.children) ? node.children : [];
    const out: string[] = [];
    for (const c of children) {
      out.push(...serializeBodyOnly(c));
    }
    return out;
  }
  const children = Array.isArray(node.children) ? node.children : [];
  const out: string[] = [];
  for (const c of children) {
    out.push(...serializeBodyOnly(c));
  }
  return out;
}

export function tryPrettifyJson(body: string): { formatted: string; isJson: boolean } {
  const trimmed = body.trim();
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) {
    return { formatted: body, isJson: false };
  }
  try {
    const parsed = JSON.parse(trimmed);
    const pretty = JSON.stringify(parsed, null, 2);
    return { formatted: pretty, isJson: true };
  } catch {
    return { formatted: body, isJson: false };
  }
}

export function formatResponseBody(body: string, base64Encoded: boolean): { lines: string[]; typeHint: string } {
  if (base64Encoded) {
    const preview = body.length > 100 ? body.slice(0, 100) + "..." : body;
    return { lines: [preview], typeHint: "(base64 encoded)" };
  }

  const { formatted, isJson } = tryPrettifyJson(body);
  const lines = splitLines(formatted);
  const typeHint = isJson ? "(json, formatted)" : "(text)";
  return { lines, typeHint };
}
