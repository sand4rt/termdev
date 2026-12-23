import type { Client } from "chrome-remote-interface";
import type { LogNode, RemoteObject } from "../tree.ts";

export type ConsoleCallbacks = {
  onLog: (label: string, args: RemoteObject[], timestamp?: number, frame?: import("../editor.ts").Frame) => void;
  onTextLog: (text: string) => void;
};

export function wireConsole(client: Client, cb: ConsoleCallbacks): void {
  const { Runtime, Console, Log } = client as any;

  Runtime?.consoleAPICalled?.((p: any) => {
    const type = String(p?.type ?? "log");
    const args = Array.isArray(p?.args) ? (p.args as RemoteObject[]) : [];
    cb.onLog(`console.${type}`, args, p?.timestamp, p?.stackTrace?.callFrames?.[0]);
  });

  Runtime?.exceptionThrown?.((p: any) => {
    const details = p?.exceptionDetails;
    const text = details?.text ? String(details.text) : "exception";
    const args = details?.exception ? ([details.exception] as RemoteObject[]) : [];
    cb.onLog(`exception ${text}`.trimEnd(), args, p?.timestamp, details?.stackTrace?.callFrames?.[0] ?? details);
  });

  Console?.messageAdded?.((p: any) => {
    const msg = p?.message ?? p;
    const source = typeof msg?.source === "string" ? String(msg.source) : "";
    if (source === "console-api") return;

    const level = String(msg?.level ?? "log");
    const text = String(msg?.text ?? "");
    const params = Array.isArray(msg?.parameters) ? (msg.parameters as RemoteObject[]) : [];
    cb.onLog(`console.${level} ${text}`.trimEnd(), params, msg?.timestamp);
  });

  Log?.entryAdded?.((p: any) => {
    const entry = p?.entry ?? p;
    const level = String(entry?.level ?? "info");
    const text = String(entry?.text ?? "");
    const url = entry?.url ? ` (${entry.url})` : "";
    cb.onTextLog(`log.${level} ${text}${url}`.trimEnd());
  });
}

export async function getProperties(client: Client | null, objectId: string): Promise<LogNode[]> {
  const Runtime = (client as any)?.Runtime;
  if (!Runtime?.getProperties) {
    throw new Error("Runtime.getProperties is not available (not attached?)");
  }

  const res = await Runtime.getProperties({
    objectId,
    ownProperties: true,
    accessorPropertiesOnly: false,
    generatePreview: true,
  });

  const list: any[] = Array.isArray(res?.result) ? res.result : [];
  const items = list
    .filter((p: any) => p && typeof p.name === "string" && p.value)
    .map((p: any) => ({
      name: String(p.name),
      value: p.value as RemoteObject,
      enumerable: Boolean(p.enumerable),
    }));

  items.sort((a, b) => Number(b.enumerable) - Number(a.enumerable) || a.name.localeCompare(b.name));

  const LIMIT = 80;
  const sliced = items.slice(0, LIMIT);
  let nodeCounter = 0;
  const newNodeId = () => `prop_${++nodeCounter}_${Date.now()}`;

  const children: LogNode[] = sliced.map((it) => ({
    id: newNodeId(),
    kind: "prop" as const,
    name: it.name,
    value: it.value,
    expanded: false,
  }));

  if (items.length > LIMIT) {
    children.push({
      id: newNodeId(),
      kind: "meta" as const,
      text: `… (${items.length - LIMIT} more properties)`,
    });
  }

  return children;
}
