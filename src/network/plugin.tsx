import type { Accessor } from "solid-js";

import { ICONS, COLORS } from "../theme.ts";
import { definePlugin } from "../plugins/api.ts";
import { keepSelectionVisible } from "../plugins/keepSelectionVisible.ts";
import { SearchInput } from "../Rows.tsx";
import { NetworkPanel, handleNetworkKey } from "./Network.tsx";
import { useNetTree } from "./requests.ts";
import { getResponseBody, wireNetwork } from "./events.ts";
import { curl, fromHar, lineDiff, requestLines, toHar, type NetRecord } from "./body.ts";
import { selectedRoot } from "../tree.ts";
import { edit } from "../editor.ts";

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
      let documentSignal: AbortSignal | undefined;
      let marked: string | undefined;
      /** The response body, cached on the record; undefined when the browser no longer has it. */
      const body = async (r: NetRecord) => {
        if (r.responseBody || r.type === "WebSocket") return r.responseBody;
        try {
          const responseBody = await getResponseBody(client, r.requestId);
          net.upsertNet(r.requestId, { responseBody });
          return responseBody;
        } catch {
          return undefined;
        }
      };
      function selected() {
        const root = selectedRoot(net.flatNet(), net.selectedNetIndex(), net.netTree());
        const request = net.getNetRecord(root?.net?.requestId ?? "");
        if (!request) throw Error("Select a request");
        return request;
      }
      const panel = host.panels.register({
        id: "main",
        title: "Network",
        icon: ICONS.network,
        color: COLORS.magentaBright,
        key: "n",
        itemIndex: net.selectedNetIndex,
        sourceLocation: () => selected().frame,
        evalContext: async () => {
          const r = selected();
          const response = await body(r);
          const text = response && !response.base64Encoded ? response.body : undefined;
          let json: unknown;
          try {
            json = text != null ? JSON.parse(text) : undefined;
          } catch {
            /* Not JSON. */
          }
          return {
            $req: { url: r.url, method: r.method, headers: r.requestHeaders ?? {}, body: r.postData },
            $res: { status: r.status, statusText: r.statusText, headers: r.responseHeaders ?? {}, body: text },
            $json: json,
          };
        },
        items: () =>
          net.flatNet().map((line) => ({
            label: line.text,
            select: () => {
              net.setFollowNetTail(false);
              net.setSelectedNetNodeId(line.nodeId);
            },
          })),
        commands: {
          diff: async () => {
            const request = selected();
            if (!marked || marked === request.requestId || !net.getNetRecord(marked)) {
              marked = request.requestId;
              return deps.setStatus(`Marked ${request.url} for :diff; select another request and run :diff again`);
            }
            const before = net.getNetRecord(marked)!;
            marked = undefined;
            const [a, b] = await Promise.all([before, request].map(async (r) => requestLines(r, (await body(r))?.body)));
            const changes = lineDiff(a!, b!);
            await host.dialogs.open({
              title: `${before.url}  →  ${request.url}`,
              lines: changes.length ? changes : ["(identical)"],
            });
          },
          har: async (arg) => {
            const [action, ...rest] = arg.trim().split(/\s+/);
            const file = rest.join(" ");
            if (!file || (action !== "export" && action !== "import")) throw Error("Use har export|import file.har");
            if (action === "export") {
              const records = await Promise.all(net.records().filter((r) => r.url).map(async (record) => ({ record, body: await body(record) })));
              await Bun.write(file, JSON.stringify(toHar(records), null, 2));
              return deps.setStatus(`Saved ${records.length} requests to ${file}`);
            }
            const entries = fromHar(await Bun.file(file).json());
            entries.forEach((entry, i) => {
              const rid = `har:${Date.now()}:${i}`;
              net.upsertNet(rid, entry);
              net.ensureNetRequestNode(rid);
              net.updateNetNodeLabel(rid);
            });
            deps.setStatus(`Imported ${entries.length} requests from ${file}`);
          },
          resend: async () => {
            const req = selected(),
              signal = documentSignal,
              c = client;
            if (!signal || !c) throw Error("No document");
            const contentType = Object.entries(req.requestHeaders ?? {}).find(
              ([k]) => k.toLowerCase() === "content-type",
            )?.[1];
            const draft = await edit(
              JSON.stringify({ url: req.url, method: req.method, contentType, body: req.postData }, null, 2),
              "json",
              signal,
            );
            if (signal.aborted || !draft) return;
            const { url, method, body, contentType: type } = JSON.parse(draft);
            const result = await c.Runtime.evaluate({
              expression: `fetch(${JSON.stringify(url)},${JSON.stringify({ method, body, headers: type ? { "Content-Type": type } : {}, credentials: "omit", mode: "same-origin", redirect: "error" })}).then(r=>r.status)`,
              awaitPromise: true,
              returnByValue: true,
            });
            if (result.exceptionDetails)
              throw Error(result.exceptionDetails.exception?.description ?? "Request failed");
          },
          clear: net.clearNetwork,
          filter: net.setNetSearchQuery,
          waterfall: net.toggleWaterfall,
          curl: () => host.copy(curl(selected()), "cURL"),
          url: () => host.copy(selected().url ?? "", "URL"),
          response: async () => host.copy((await getResponseBody(client, selected().requestId)).body, "response"),
        },
        hints: ["j/k select", "z expand", "/ filter", "c clear", "f follow"],
        capturesInput: net.netSearchOpen,
        range: () => ({
          start: Math.min(net.netScrollTop(), Math.max(0, net.flatNet().length - 1)),
          end: Math.min(net.flatNet().length, net.netScrollTop() + deps.page()),
          total: net.flatNet().length,
          follow: net.followNetTail(),
        }),
        footer: () =>
          net.netSearchOpen() && <SearchInput value={net.netSearchQuery()} onInput={net.setNetSearchQuery} />,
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
        target.onDocument((doc) => {
          documentSignal = doc.signal;
        });
        net.clearNetwork();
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
            onFrame: (rid, frame) => {
              if (!live()) return;
              const frames = net.getNetRecord(rid)?.frames ?? [];
              net.upsertNet(rid, { frames: [...frames.slice(-999), frame] });
            },
          },
          { webSockets: deps.webSockets },
        );
      });
    },
  });
}
