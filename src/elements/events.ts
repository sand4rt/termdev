import type { Client } from "chrome-remote-interface";
import type { CdpDomNode, DomEvent } from "./dom.ts";

const HIGHLIGHT_CONFIG = {
  showInfo: true,
  contentColor: { r: 111, g: 168, b: 220, a: 0.66 },
  paddingColor: { r: 147, g: 196, b: 125, a: 0.55 },
  borderColor: { r: 255, g: 229, b: 153, a: 0.66 },
  marginColor: { r: 246, g: 178, b: 107, a: 0.66 },
};

export function wireDom(client: Client, onDomEvent: (ev: DomEvent) => void): void {
  const DOM = (client as any).DOM;

  DOM?.documentUpdated?.(() => onDomEvent({ type: "documentUpdated" }));
  DOM?.setChildNodes?.((p: any) =>
    onDomEvent({ type: "setChildNodes", parentId: p.parentId, nodes: p.nodes ?? [] }),
  );
  DOM?.childNodeInserted?.((p: any) =>
    onDomEvent({
      type: "childNodeInserted",
      parentNodeId: p.parentNodeId,
      previousNodeId: p.previousNodeId,
      node: p.node,
    }),
  );
  DOM?.childNodeRemoved?.((p: any) =>
    onDomEvent({ type: "childNodeRemoved", parentNodeId: p.parentNodeId, nodeId: p.nodeId }),
  );
  DOM?.childNodeCountUpdated?.((p: any) =>
    onDomEvent({
      type: "childNodeCountUpdated",
      nodeId: p.nodeId,
      childNodeCount: p.childNodeCount,
    }),
  );
  DOM?.attributeModified?.((p: any) =>
    onDomEvent({
      type: "attributeModified",
      nodeId: p.nodeId,
      name: String(p.name),
      value: String(p.value ?? ""),
    }),
  );
  DOM?.attributeRemoved?.((p: any) =>
    onDomEvent({ type: "attributeRemoved", nodeId: p.nodeId, name: String(p.name) }),
  );
  DOM?.characterDataModified?.((p: any) =>
    onDomEvent({
      type: "characterDataModified",
      nodeId: p.nodeId,
      characterData: String(p.characterData ?? ""),
    }),
  );
}

function domApi(client: Client | null) {
  const DOM = (client as any)?.DOM;
  if (!DOM) throw new Error("DOM domain is not available (not attached?)");
  return DOM;
}

export async function getDocument(client: Client | null): Promise<CdpDomNode> {
  const res = await domApi(client).getDocument({ depth: 2 });
  return res.root as CdpDomNode;
}

export async function requestChildNodes(client: Client | null, nodeId: number): Promise<void> {
  await domApi(client).requestChildNodes({ nodeId, depth: 1 });
}

export async function getOuterHTML(client: Client | null, nodeId: number): Promise<string> {
  const res = await domApi(client).getOuterHTML({ nodeId });
  return String(res?.outerHTML ?? "");
}

export async function highlightNode(client: Client | null, nodeId: number): Promise<void> {
  await (client as any)?.Overlay?.highlightNode?.({ nodeId, highlightConfig: HIGHLIGHT_CONFIG });
}

export async function hideHighlight(client: Client | null): Promise<void> {
  await (client as any)?.Overlay?.hideHighlight?.();
}
