import { definePlugin, type AgentChannel, type TargetSession } from "webdevtools/plugin";
import { reactAgent } from "./agent.ts";

type Snapshot = {
  nodes: { id: string; parentId: string | null; label: string }[];
  live: boolean;
  react: boolean;
  /** React registered itself, but nothing is mounted yet. */
  injected: boolean;
};
type Location = { url: string; lineNumber: number; columnNumber: number };
type Inspected = { name: string; key: string | null; props: [string, string][]; source?: Location } | null;

export default definePlugin({
  id: "react",
  apiVersion: 1,
  activate(host) {
    let target: TargetSession | null = null;
    let location: Location | undefined;

    const panel = host.panels.tree({
      id: "components",
      title: "React",
      icon: "⚛",
      key: "r",
      sourceLocation: () => location,
      emptyText: "Attach to a page to inspect its React components",
      hints: ["j/k select", "z expand", "y copy", "R reload page"],
      onKey: (_key, input) => {
        if (input === "R" && target) {
          void target.reload().catch((err) => host.log(`[react] reload failed: ${err}`));
          return true;
        }
        return false;
      },
    });

    const inspect = async (agent: AgentChannel, t: TargetSession, id: string | null) => {
      location = undefined;
      if (!id) return panel.setDetails(null);
      try {
        const info = await agent.request<Inspected>("inspect", { id });
        // Ignore replies for a selection, document or target the user has already left.
        if (t.signal.aborted || panel.selected() !== id) return;
        if (!info) return panel.setDetails(null);
        location = info.source;
        panel.setDetails([
          `<${info.name}>${info.key != null ? ` key=${info.key}` : ""}`,
          "",
          ...(info.source ? [`gd ${info.source.url}:${info.source.lineNumber + 1}`] : []),
          "props",
          ...(info.props.length ? info.props.map(([k, v]) => `  ${k}: ${v}`) : ["  (none)"]),
        ]);
      } catch {
        if (!t.signal.aborted && panel.selected() === id) panel.setDetails(null);
      }
    };

    host.onTarget(async (t) => {
      target = t;
      panel.clear();
      panel.setMessage("Looking for React…");
      t.signal.addEventListener(
        "abort",
        () => {
          if (target === t) target = null;
          panel.clear();
          host.status.set(null);
        },
        { once: true },
      );

      // A navigation drops the old document's components before the new ones report in.
      t.onDocument(() => {
        location = undefined;
        panel.clear();
        panel.setMessage("Looking for React…");
        host.status.set(null);
      });

      const agent = await t.connectAgent(reactAgent, { start: "document-start" });
      agent.on("components", (snap: Snapshot) => {
        if (t.signal.aborted) return;
        if (!snap.react) {
          panel.setNodes([]);
          panel.setMessage(snap.injected ? "Waiting for React to render…" : "No React detected on this page");
          return;
        }
        panel.setNodes(snap.nodes);
        panel.setMessage(snap.live ? null : "Snapshot only: press R to reload the page for live updates");
        host.status.set(snap.live ? "⚛ live" : "⚛ snapshot");
        void inspect(agent, t, panel.selected());
      });
      panel.onSelect((id) => void inspect(agent, t, id), { signal: t.signal });
    });
  },
});
