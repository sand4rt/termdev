import { splitLines, type LogNode } from "../tree.ts";

export type NetRecord = {
  requestId: string;
  startTimestamp?: number;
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

export function formatResponseBody(
  body: string,
  base64Encoded: boolean,
): { lines: string[]; typeHint: string } {
  if (base64Encoded) {
    const preview = body.length > 100 ? body.slice(0, 100) + "..." : body;
    return { lines: [preview], typeHint: "(base64 encoded)" };
  }

  const { formatted, isJson } = tryPrettifyJson(body);
  const lines = splitLines(formatted);
  const typeHint = isJson ? "(json, formatted)" : "(text)";
  return { lines, typeHint };
}
