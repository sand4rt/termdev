import type { Client } from "chrome-remote-interface";

/** Resolves the element at viewport CSS pixel (x, y) to a frontend nodeId, pushing its ancestor path into the tree. */
export async function nodeAtLocation(client: Client | null, x: number, y: number): Promise<number | null> {
  const DOM = (client as any)?.DOM;
  if (!DOM) return null;
  const hit = await DOM.getNodeForLocation({
    x: Math.round(x),
    y: Math.round(y),
    includeUserAgentShadowDOM: false,
    ignorePointerEventsNone: true,
  });
  if (hit?.nodeId) return hit.nodeId as number;
  if (!hit?.backendNodeId) return null;
  const pushed = await DOM.pushNodesByBackendIdsToFrontend({ backendNodeIds: [hit.backendNodeId] });
  return (pushed?.nodeIds?.[0] as number | undefined) || null;
}
