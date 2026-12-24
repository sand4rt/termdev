import type { KeyEvent } from "@opentui/core";
import { findNodeById, serializeNodeDeep, clamp } from "../tree.ts";
import { Rows, classifyTextLine, handleSearchKey, movementTarget } from "../Rows.tsx";
import { serializeBodyOnly, tryPrettifyJson } from "./body.ts";
import type { UseNetTreeResult } from "./requests.ts";

type NetworkPanelProps = {
  net: UseNetTreeResult;
  focused: boolean;
  visible: number;
  columns: number;
  onHoverLine: (lineId: string | null) => void;
  onClickLine: (lineId: string) => void;
};

export function NetworkPanel(props: NetworkPanelProps) {
  const net = props.net;
  return (
    <Rows
      lines={net.flatNet()}
      scrollTop={net.netScrollTop()}
      visible={props.visible}
      selectedId={net.selectedNetNodeId()}
      focused={props.focused}
      columns={props.columns}
      classify={classifyTextLine}
      onHoverLine={props.onHoverLine}
      onClickLine={props.onClickLine}
    />
  );
}

export type NetworkKeyContext = {
  net: UseNetTreeResult;
  page: number;
  getResponseBody: (requestId: string) => Promise<{ body: string; base64Encoded: boolean }>;
  copy: (text: string) => void;
  setStatus: (status: string) => void;
};

/** Keys for the focused Network tab. Returns true if the key was handled. */
export function handleNetworkKey(key: KeyEvent, input: string, ctx: NetworkKeyContext): boolean {
  const net = ctx.net;

  if (net.netSearchOpen()) {
    return handleSearchKey(key, input, net.setNetSearchOpen, net.setNetSearchQuery);
  }

  const flat = net.flatNet();
  const index = net.selectedNetIndex();
  const target = movementTarget(key, input, index, ctx.page);
  if (target != null) {
    if (flat.length) {
      const next = clamp(target, 0, flat.length - 1);
      net.setFollowNetTail(next === flat.length - 1 && target > index);
      net.setSelectedNetNodeId(flat[next]?.nodeId ?? null);
    }
    return true;
  }

  if (input === "h" || input === "l") {
    // Requests and bodies load their children on first expand, so any closed row may open.
    if (input === "l" ? flat[index]?.expanded : !flat[index]?.expanded) return true;
    input = "z";
  }

  switch (input) {
    case "z":
      net.setFollowNetTail(false);
      void net.toggleNetExpandSelected(ctx.getResponseBody);
      return true;
    case "Z":
      net.collapseNetSelectedRegion();
      return true;
    case "y": {
      const nodeId = net.selectedNetNodeId() ?? flat[flat.length - 1]?.nodeId;
      const root = nodeId ? findNodeById(net.netTree(), nodeId) : undefined;
      if (!root) return true;
      if (root.net?.role === "body") {
        const record = net.getNetRecord(root.net.requestId);
        const raw = root.net.which === "request" ? record?.postData : record?.responseBody?.body;
        if (raw != null) return ctx.copy(tryPrettifyJson(raw).formatted), true;
      }
      const lines = root.net?.role === "body" ? serializeBodyOnly(root) : serializeNodeDeep(root, 0);
      ctx.copy(lines.join("\n"));
      return true;
    }
    case "/":
      net.setNetSearchOpen(true);
      net.setFollowNetTail(false);
      key.preventDefault();
      return true;
    case "c":
      net.clearNetwork();
      ctx.setStatus("network cleared");
      return true;
    case "f":
      net.setFollowNetTail(true);
      return true;
  }
  return false;
}
