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
  /** WebSocket messages, oldest first. */
  frames?: { sent: boolean; data: string }[];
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

const JSON_NODE_LIMIT = 5000;

/** A parsed JSON body as tree nodes: objects and arrays collapse, values show inline. */
export function jsonTree(body: string, newId: () => string): LogNode[] | null {
  const trimmed = body.trim();
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) return null;
  let value: unknown;
  try {
    value = JSON.parse(trimmed);
  } catch {
    return null;
  }
  let budget = JSON_NODE_LIMIT;
  const children = (v: object): LogNode[] =>
    Object.entries(v).flatMap(([key, child]) => (budget-- > 0 ? [node(key, child)] : []));
  const node = (key: string, v: unknown): LogNode => {
    if (v && typeof v === "object") {
      const count = Object.keys(v).length;
      const summary = Array.isArray(v) ? `[…] ${count} ${count === 1 ? "item" : "items"}` : `{…} ${count} ${count === 1 ? "key" : "keys"}`;
      return { id: newId(), kind: "entry", label: `${key}: ${summary}`, expanded: false, children: children(v) };
    }
    return { id: newId(), kind: "text", text: `${key}: ${JSON.stringify(v)}` };
  };
  return value && typeof value === "object" ? children(value) : null;
}

/** One-sided lines of an LCS line diff: `- ` only in a, `+ ` only in b. */
export function lineDiff(a: string[], b: string[]): string[] {
  const n = a.length,
    m = b.length;
  const lcs = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--) lcs[i]![j] = a[i] === b[j] ? lcs[i + 1]![j + 1]! + 1 : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!);
  const out: string[] = [];
  let i = 0,
    j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) (i++, j++);
    else if (j >= m || (i < n && lcs[i + 1]![j]! >= lcs[i]![j + 1]!)) out.push(`- ${a[i++]}`);
    else out.push(`+ ${b[j++]}`);
  }
  return out;
}

/** The parts of a request worth comparing, one per line. */
export function requestLines(r: NetRecord, body: string | undefined): string[] {
  const headers = (h: Record<string, string> | undefined, which: string) =>
    Object.entries(h ?? {})
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${which} ${k.toLowerCase()}: ${v}`);
  return [
    `${r.method ?? ""} ${r.url ?? ""}`,
    `status ${r.status ?? r.errorText ?? "pending"}`,
    ...headers(r.requestHeaders, "request"),
    ...(r.postData != null ? splitLines(tryPrettifyJson(r.postData).formatted).map((l) => `request body ${l}`) : []),
    ...headers(r.responseHeaders, "response"),
    ...(body != null ? splitLines(tryPrettifyJson(body).formatted) : []),
  ];
}

type HarHeader = { name: string; value: string };
type HarEntry = {
  startedDateTime: string;
  time: number;
  request: { method: string; url: string; headers: HarHeader[]; postData?: { mimeType: string; text: string } };
  response: {
    status: number;
    statusText: string;
    headers: HarHeader[];
    content: { size: number; mimeType: string; text?: string; encoding?: string };
  };
};

const harHeaders = (h?: Record<string, string>): HarHeader[] =>
  Object.entries(h ?? {}).map(([name, value]) => ({ name, value }));

/** HAR 1.2, as Chrome DevTools exports it (without cookies and detailed timings). */
export function toHar(records: { record: NetRecord; body?: { body: string; base64Encoded: boolean } }[]) {
  return {
    log: {
      version: "1.2",
      creator: { name: "webdevtools", version: "0.0.1" },
      pages: [],
      entries: records.map(({ record: r, body }) => ({
        startedDateTime: new Date((r.wallTime ?? Date.now() / 1000) * 1000).toISOString(),
        time: duration(r) ?? 0,
        request: {
          method: r.method ?? "GET",
          url: r.url ?? "",
          httpVersion: r.protocol ?? "",
          headers: harHeaders(r.requestHeaders),
          queryString: [...new URL(r.url ?? "", "http://localhost").searchParams].map(([name, value]) => ({ name, value })),
          cookies: [],
          headersSize: -1,
          bodySize: r.postData?.length ?? 0,
          ...(r.postData != null ? { postData: { mimeType: r.requestHeaders?.["Content-Type"] ?? "", text: r.postData } } : {}),
        },
        response: {
          status: r.status ?? 0,
          statusText: r.statusText ?? r.errorText ?? "",
          httpVersion: r.protocol ?? "",
          headers: harHeaders(r.responseHeaders),
          cookies: [],
          content: {
            size: body?.body.length ?? 0,
            mimeType: r.mimeType ?? "",
            ...(body ? { text: body.body, ...(body.base64Encoded ? { encoding: "base64" } : {}) } : {}),
          },
          redirectURL: "",
          headersSize: -1,
          bodySize: r.encodedDataLength ?? -1,
        },
        cache: {},
        timings: { send: 0, wait: duration(r) ?? 0, receive: 0 },
      })),
    },
  };
}

export function fromHar(har: { log?: { entries?: HarEntry[] } }): Omit<NetRecord, "requestId">[] {
  const headers = (list: HarHeader[] = []) => Object.fromEntries(list.map((h) => [h.name, h.value]));
  return (har.log?.entries ?? []).map((e) => {
    const start = Date.parse(e.startedDateTime) / 1000;
    return {
      wallTime: start,
      startTimestamp: start,
      endTimestamp: start + (e.time || 0) / 1000,
      method: e.request.method,
      url: e.request.url,
      requestHeaders: headers(e.request.headers),
      postData: e.request.postData?.text,
      status: e.response.status,
      statusText: e.response.statusText,
      mimeType: e.response.content.mimeType,
      responseHeaders: headers(e.response.headers),
      ...(e.response.content.text != null
        ? { responseBody: { body: e.response.content.text, base64Encoded: e.response.content.encoding === "base64" } }
        : {}),
    };
  });
}
