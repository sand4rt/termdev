import { createEffect, createMemo, createSignal, on, type Accessor } from "solid-js";
import type { Client } from "chrome-remote-interface";

import { ICONS, COLORS } from "../theme.ts";
import { definePlugin } from "../plugins/api.ts";
import { keepSelectionVisible } from "../plugins/keepSelectionVisible.ts";
import { ElementsPanel, handleElementsKey } from "./Elements.tsx";
import { useDomTree, parseDomLineId } from "./dom.ts";
import { nodeAtLocation } from "./inspect.ts";
import {
  wireDom,
  getDocument,
  requestChildNodes,
  getOuterHTML,
  highlightNode,
  hideHighlight,
} from "./events.ts";

export function createElementsPlugin(deps: {
  page: Accessor<number>;
  setStatus: (s: string) => void;
  inspect?: { x: number; y: number };
}) {
  return definePlugin({
    id: "elements",
    apiVersion: 1,
    activate(host) {
      const dom = useDomTree(deps.page);
      const [client, setClient] = createSignal<Client | null>(null);
      const [hoveredLineId, setHoveredLineId] = createSignal<string | null>(null);

      const api = {
        getDocument: () => getDocument(client()),
        requestChildNodes: (nodeId: number) => requestChildNodes(client(), nodeId),
      };
      const reload = async () => {
        const c = client();
        try {
          await dom.loadDocument(api);
        } catch (err) {
          if (c === client()) host.log(`[dom] ! ${String(err)}`);
        }
      };

      // --inspect selects the element at that point once, on the first attached target.
      let pendingInspect = deps.inspect;
      const inspectInitial = async (c: Client) => {
        const at = pendingInspect;
        if (!at || c !== client()) return;
        pendingInspect = undefined;
        try {
          const id = await nodeAtLocation(c, at.x, at.y);
          if (id == null || !dom.revealDomNode(id)) deps.setStatus(`no element at ${at.x},${at.y}`);
        } catch (err) {
          host.log(`[dom] inspect ! ${String(err)}`);
        }
      };

      const panel = host.panels.register({
        id: "main",
        title: "Elements",
        icon: ICONS.code,
        color: COLORS.cyanBright,
        key: "e",
        hints: ["j/k select", "z expand", "y copy html", "c reload"],
        range: () => ({
          start: Math.min(dom.domScrollTop(), Math.max(0, dom.flatDom().length - 1)),
          end: Math.min(dom.flatDom().length, dom.domScrollTop() + deps.page()),
          total: dom.flatDom().length,
          follow: null,
        }),
        view: (props) => (
          <ElementsPanel
            dom={dom}
            focused={props.focused}
            visible={props.height}
            columns={props.columns}
            onHoverLine={setHoveredLineId}
            onClickLine={(id) => {
              props.requestFocus();
              dom.setSelectedDomNodeId(id);
            }}
          />
        ),
        onKey: (key, input) =>
          handleElementsKey(key, input, {
            dom,
            page: deps.page(),
            api,
            getOuterHTML: (id) => getOuterHTML(client(), id),
            copy: host.copy,
            reload: () => void reload(),
            clearHover: () => setHoveredLineId(null),
            setStatus: deps.setStatus,
          }),
      });

      keepSelectionVisible(panel, () => dom.flatDom().length, dom.selectedDomIndex, deps.page, dom.setDomScrollTop);

      // Highlight the hovered element (or the keyboard selection) in the browser.
      const highlightTarget = createMemo(() => {
        if (!client() || !panel.visible()) return null;
        dom.flatDom(); // re-evaluate when the tree changes (node may have been removed)
        const id =
          parseDomLineId(hoveredLineId()) ??
          (panel.focused() ? parseDomLineId(dom.selectedDomNodeId()) : null);
        return id != null && dom.hasDomNode(id) ? id : null;
      });

      let highlighted: number | null = null;
      createEffect(
        on(highlightTarget, (id) => {
          if (id === highlighted) return;
          highlighted = id;
          const p = id != null ? highlightNode(client(), id) : hideHighlight(client());
          p.catch(() => {
            highlighted = null;
          });
        }),
      );

      host.onTarget((target) => {
        dom.resetDom();
        highlighted = null;
        setClient(target.client);
        target.signal.addEventListener(
          "abort",
          () => {
            void hideHighlight(target.client).catch(() => {});
            setClient(null);
            setHoveredLineId(null);
            dom.resetDom();
          },
          { once: true },
        );
        wireDom(target.client, (ev) => {
          if (target.signal.aborted) return;
          if (ev.type === "documentUpdated") return void reload();
          dom.handleDomEvent(ev);
        });
        void reload().then(() => inspectInitial(target.client));
      });
    },
  });
}
