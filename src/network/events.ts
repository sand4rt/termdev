import type { Client } from "chrome-remote-interface";
import type { NetRecord } from "./body.ts";

export type NetworkCallbacks = {
  onRequest: (rid: string, patch: Partial<NetRecord>) => void;
  onUpdate: (rid: string, patch: Partial<NetRecord>) => void;
  onTextLog: (text: string) => void;
  onFrame: (rid: string, frame: { sent: boolean; data: string }) => void;
};

export function wireNetwork(client: Client, cb: NetworkCallbacks, opts: { webSockets: boolean }): void {
  const Network = (client as any).Network;

  Network?.requestWillBeSent?.((p: any) => {
    const rid = String(p?.requestId ?? "");
    if (!rid) return;
    const req = p?.request;
    const frame = p?.initiator?.stack?.callFrames?.[0] ?? p?.initiator;
    cb.onRequest(rid, {
      startTimestamp: p?.timestamp,
      wallTime: p?.wallTime,
      method: String(req?.method ?? ""),
      url: String(req?.url ?? ""),
      requestHeaders: (req?.headers ?? {}) as Record<string, string>,
      postData: typeof req?.postData === "string" ? req.postData : undefined,
      frame: frame?.url ? frame : undefined,
      initiator: frame?.url ? `${frame.url}:${(frame.lineNumber ?? 0) + 1}` : undefined,
      type: p?.type ? String(p.type) : undefined,
    });
  });

  Network?.responseReceived?.((p: any) => {
    const rid = String(p?.requestId ?? "");
    if (!rid) return;
    const res = p?.response;
    cb.onUpdate(rid, {
      status: typeof res?.status === "number" ? res.status : undefined,
      statusText: typeof res?.statusText === "string" ? res.statusText : undefined,
      mimeType: typeof res?.mimeType === "string" ? res.mimeType : undefined,
      timing: res?.timing,
      protocol: typeof res?.protocol === "string" ? res.protocol : undefined,
      remoteIPAddress: typeof res?.remoteIPAddress === "string" ? res.remoteIPAddress : undefined,
      remotePort: typeof res?.remotePort === "number" ? res.remotePort : undefined,
      fromDiskCache: Boolean(res?.fromDiskCache),
      fromServiceWorker: Boolean(res?.fromServiceWorker),
      responseHeaders: (res?.headers ?? {}) as Record<string, string>,
    });
  });

  Network?.loadingFinished?.((p: any) => {
    const rid = String(p?.requestId ?? "");
    if (!rid) return;
    cb.onUpdate(rid, {
      endTimestamp: p?.timestamp,
      encodedDataLength: typeof p?.encodedDataLength === "number" ? p.encodedDataLength : undefined,
    });
  });

  Network?.loadingFailed?.((p: any) => {
    const rid = String(p?.requestId ?? "");
    if (!rid) return;
    cb.onUpdate(rid, {
      endTimestamp: p?.timestamp,
      errorText: typeof p?.errorText === "string" ? p.errorText : "failed",
      canceled: Boolean(p?.canceled),
    });
  });

  Network?.webSocketCreated?.((p: any) => {
    const rid = String(p?.requestId ?? "");
    if (rid) cb.onRequest(rid, { url: String(p?.url ?? ""), type: "WebSocket", method: "GET", wallTime: Date.now() / 1000 });
  });
  Network?.webSocketHandshakeResponseReceived?.((p: any) => {
    const rid = String(p?.requestId ?? "");
    if (!rid) return;
    cb.onUpdate(rid, {
      status: typeof p?.response?.status === "number" ? p.response.status : undefined,
      statusText: p?.response?.statusText,
      requestHeaders: p?.response?.requestHeaders,
      responseHeaders: p?.response?.headers,
    });
  });
  for (const [event, sent] of [["webSocketFrameSent", true], ["webSocketFrameReceived", false]] as const)
    Network?.[event]?.((p: any) => {
      const rid = String(p?.requestId ?? "");
      if (rid) cb.onFrame(rid, { sent, data: String(p?.response?.payloadData ?? "") });
    });

  if (opts.webSockets) {
    Network?.webSocketFrameSent?.((p: any) => {
      const payload = String(p?.response?.payloadData ?? "");
      const truncated = payload.length > 200 ? payload.slice(0, 200) + "…" : payload;
      cb.onTextLog(`ws.sent ${truncated}`.trimEnd());
    });

    Network?.webSocketFrameReceived?.((p: any) => {
      const payload = String(p?.response?.payloadData ?? "");
      const truncated = payload.length > 200 ? payload.slice(0, 200) + "…" : payload;
      cb.onTextLog(`ws.recv ${truncated}`.trimEnd());
    });
  }
}

export async function getResponseBody(
  client: Client | null,
  requestId: string,
): Promise<{ body: string; base64Encoded: boolean }> {
  const Network = (client as any)?.Network;
  if (!Network?.getResponseBody) {
    throw new Error("Network.getResponseBody is not available (not attached?)");
  }
  const res = await Network.getResponseBody({ requestId });
  return {
    body: String(res?.body ?? ""),
    base64Encoded: Boolean(res?.base64Encoded),
  };
}
