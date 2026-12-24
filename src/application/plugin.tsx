import { createEffect, createSignal, on, onCleanup, type Accessor } from "solid-js";
import type { Client } from "chrome-remote-interface";

import { ICONS, COLORS } from "../theme.ts";
import { definePlugin } from "../plugins/api.ts";
import { keepSelectionVisible } from "../plugins/keepSelectionVisible.ts";
import { ApplicationPanel, handleApplicationKey } from "./Application.tsx";
import { useApplication } from "./tree.ts";
import { createApplicationSources, DEFAULT_EXPANDED } from "./sources.ts";

const COOKIE_POLL_MS = 2000;

export function createApplicationPlugin(deps: { page: Accessor<number>; setStatus: (s: string) => void }) {
  return definePlugin({
    id: "application",
    apiVersion: 1,
    activate(host) {
      const [client, setClient] = createSignal<Client | null>(null);
      const sources = createApplicationSources(client, (id) => app.invalidate(id));
      const app = useApplication(sources.roots, deps.page, DEFAULT_EXPANDED);
      const reload = () => void app.invalidate();
      const reset = () => {
        sources.reset();
        app.resetApp();
      };

      const panel = host.panels.register({
        id: "main",
        title: "Application",
        icon: ICONS.database,
        color: COLORS.greenBright,
        key: "a",
        itemIndex: app.selectedAppIndex,
        commands: {
          set: async (value) => {
            const node = app.selectedNode();
            if (!node?.update) throw Error("Select a storage entry, cookie or IndexedDB record");
            await node.update(value);
          },
          add: async (value) => {
            const node = app.selectedNode();
            if (!node?.add) throw Error("Select an IndexedDB object store");
            await node.add(value);
          },
          reveal: () => deps.setStatus(sources.toggleCookieValues() ? "Cookie values shown" : "Cookie values masked"),
        },
        items: () =>
          app.flatApp().map((line) => ({ label: line.text, select: () => app.setSelectedAppNodeId(line.nodeId) })),
        hints: ["j/k select", "z expand", "Enter run", "x delete", "c reload"],
        range: () => ({
          start: Math.min(app.appScrollTop(), Math.max(0, app.flatApp().length - 1)),
          end: Math.min(app.flatApp().length, app.appScrollTop() + deps.page()),
          total: app.flatApp().length,
          follow: null,
        }),
        view: (props) => (
          <ApplicationPanel
            app={app}
            focused={props.focused}
            visible={props.height}
            columns={props.columns}
            onHoverLine={() => {}}
            onClickLine={(id) => {
              props.requestFocus();
              app.setSelectedAppNodeId(id);
              app.toggleAppExpandSelected();
            }}
          />
        ),
        onKey: (key, input) =>
          handleApplicationKey(key, input, {
            app,
            page: deps.page(),
            copy: host.copy,
            reload,
            setStatus: deps.setStatus,
          }),
      });

      keepSelectionVisible(panel, () => app.flatApp().length, app.selectedAppIndex, deps.page, app.setAppScrollTop);

      // Several sections (e.g. cookies) have no change events, so refresh whenever the tab is opened.
      createEffect(
        on(panel.visible, (visible) => {
          if (visible && client()) reload();
        }),
      );

      // Cookies set from page scripts (document.cookie) fire no event at all; poll while visible.
      const poll = setInterval(() => {
        if (panel.visible() && client()) app.invalidate("storage/cookies");
      }, COOKIE_POLL_MS);
      onCleanup(() => clearInterval(poll));

      host.onTarget((target) => {
        reset();
        setClient(target.client);
        target.signal.addEventListener(
          "abort",
          () => {
            setClient(null);
            reset();
          },
          { once: true },
        );
        sources.wire(target.client);
        reload();
      });
    },
  });
}
