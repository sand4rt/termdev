import type { Accessor } from "solid-js";

import { ICONS, COLORS } from "../theme.ts";
import { definePlugin } from "../plugins/api.ts";
import { keepSelectionVisible } from "../plugins/keepSelectionVisible.ts";
import { SearchInput } from "../Rows.tsx";
import { NetworkPanel, handleNetworkKey } from "./Network.tsx";
import { useNetTree } from "./requests.ts";
import { getResponseBody, wireNetwork } from "./events.ts";

export function createNetworkPlugin(deps: {
  page: Accessor<number>;
  webSockets: boolean;
  setStatus: (s: string) => void;
}) {
  return definePlugin({
    id: "network",
    apiVersion: 1,
    activate(host) {
      const net = useNetTree(deps.page);
      const panel = host.panels.register({
        id: "main",
        title: "Network",
        icon: ICONS.network,
        color: COLORS.magentaBright,
        key: "n",
        hints: ["j/k select", "z expand", "/ filter", "c clear", "f follow"],
        capturesInput: net.netSearchOpen,
        range: () => ({
          start: Math.min(net.netScrollTop(), Math.max(0, net.flatNet().length - 1)),
          end: Math.min(net.flatNet().length, net.netScrollTop() + deps.page()),
          total: net.flatNet().length,
          follow: net.followNetTail(),
        }),
        footer: () =>
          net.netSearchOpen() && (
            <SearchInput value={net.netSearchQuery()} onInput={net.setNetSearchQuery} />
          ),
        view: (props) => (
          <NetworkPanel
            net={net}
            focused={props.focused}
            visible={props.height}
            columns={props.columns}
            onHoverLine={() => {}}
            onClickLine={(id) => {
              props.requestFocus();
              net.setFollowNetTail(false);
              net.setSelectedNetNodeId(id);
            }}
          />
        ),
        onKey: (key, input) =>
          handleNetworkKey(key, input, {
            net,
            page: deps.page(),
            getResponseBody: (id) => getResponseBody(client, id),
            copy: host.copy,
            setStatus: deps.setStatus,
          }),
      });

      keepSelectionVisible(panel, () => net.flatNet().length, net.selectedNetIndex, deps.page, net.setNetScrollTop);

      let client: Parameters<typeof getResponseBody>[0] = null;
      // Requests keep being recorded while another panel is visible.
      host.onTarget((target) => {
        client = target.client;
        target.signal.addEventListener("abort", () => (client = null), { once: true });
        const live = () => !target.signal.aborted;
        wireNetwork(
          target.client,
          {
            onRequest: (rid, patch) => {
              if (!live()) return;
              net.upsertNet(rid, patch);
              net.ensureNetRequestNode(rid);
            },
            onUpdate: (rid, patch) => {
              if (!live()) return;
              net.upsertNet(rid, patch);
              net.ensureNetRequestNode(rid);
              net.updateNetNodeLabel(rid);
            },
            onTextLog: (text) => live() && host.log(text),
          },
          { webSockets: deps.webSockets },
        );
      });
    },
  });
}
