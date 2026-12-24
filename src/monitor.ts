import { createEffect, onCleanup } from "solid-js";
import { definePlugin, type TargetSession } from "./plugins/api.ts";
import { coverageLine, topFunctions, unusedBytes, vitals } from "./performance.ts";

const metrics = [
  "JSHeapUsedSize",
  "Nodes",
  "JSEventListeners",
  "Documents",
  "Frames",
  "LayoutCount",
  "RecalcStyleCount",
  "TaskDuration",
  "ScriptDuration",
];

export const monitor = definePlugin({
  id: "monitor",
  apiVersion: 1,
  activate(host) {
    const watches = new Set<string>();
    const series = new Map<string, number[]>();
    let session: TargetSession | undefined;
    let running = false;
    let profiling = false;
    let covering: { sheets: Map<string, string>; dispose: () => void } | undefined;
    const page = () => {
      if (!session) throw Error("Attach to a tab first");
      return session;
    };
    const panel = host.panels.tree({
      id: "main",
      title: "Performance",
      key: "M",
      emptyText: "Attach to see live metrics",
      commands: {
        watch: (expr) => {
          if (!expr) throw Error("Use watch <expression>");
          watches.add(expr);
        },
        unwatch: (expr) => {
          if (expr) watches.delete(expr);
          else watches.clear();
        },
        profile: async () => {
          const { client } = page();
          if (!profiling) {
            await client.Profiler.enable();
            await client.Profiler.start();
            profiling = true;
            return host.status.set("Profiling… run :profile again to stop");
          }
          profiling = false;
          host.status.set(null);
          const { profile } = await client.Profiler.stop();
          await host.dialogs.open({ title: "CPU profile", lines: topFunctions(profile) });
        },
        coverage: async () => {
          const target = page();
          const { client } = target;
          if (!covering) {
            // Stylesheet URLs arrive as styleSheetAdded; re-enabling CSS replays them for loaded sheets.
            const sheets = new Map<string, string>();
            const listener = target.on("CSS.styleSheetAdded", ({ header }) => {
              if (header.sourceURL) sheets.set(header.styleSheetId, header.sourceURL);
            });
            await client.CSS.disable();
            await client.CSS.enable();
            await client.Profiler.enable();
            await client.Profiler.startPreciseCoverage({ callCount: true, detailed: true });
            await client.CSS.startRuleUsageTracking();
            const removed = target.on("CSS.styleSheetRemoved", ({ styleSheetId }) => sheets.delete(styleSheetId));
            covering = { sheets, dispose: () => (listener.dispose(), removed.dispose()) };
            // Like Chrome: reload so code that ran at startup is measured too.
            await target.reload();
            return host.status.set("Recording coverage since reload… run :coverage again to stop");
          }
          const { sheets, dispose } = covering;
          covering = undefined;
          host.status.set(null);
          dispose();
          const [{ result }, { ruleUsage }] = await Promise.all([
            client.Profiler.takePreciseCoverage(),
            client.CSS.stopRuleUsageTracking(),
          ]);
          await client.Profiler.stopPreciseCoverage();
          const scripts = result
            .filter((script) => /^https?:/.test(script.url))
            .map((script) => ({ url: script.url, ...unusedBytes(script) }));
          const styles = await Promise.all(
            [...sheets].map(async ([styleSheetId, url]) => {
              const text = await client.CSS.getStyleSheetText({ styleSheetId }).then(
                (r) => r.text,
                () => null,
              );
              if (text == null) return null;
              const used = ruleUsage
                .filter((rule) => rule.styleSheetId === styleSheetId && rule.used)
                .reduce((n, rule) => n + rule.endOffset - rule.startOffset, 0);
              return { url, size: text.length, unused: Math.max(0, text.length - used) };
            }),
          );
          const rows = [...scripts, ...styles.filter((s) => s !== null)].sort((a, b) => b.unused - a.unused);
          await host.dialogs.open({
            title: "Coverage since :coverage",
            lines: rows.length ? rows.map((r) => coverageLine(r.url, r.size, r.unused)) : ["(no scripts or stylesheets)"],
          });
        },
      },
    });
    async function update() {
      const target = session;
      if (!target || running || !panel.visible()) return;
      running = true;
      try {
        const { metrics: sample } = await target.client.Performance.getMetrics();
        const rows = [...(await vitals(target).catch(() => [])), ...sample
          .filter((m) => metrics.includes(m.name))
          .map(({ name, value }) => {
            const values = series.get(name) ?? [];
            values.push(value);
            if (values.length > 30) values.shift();
            series.set(name, values);
            const min = Math.min(...values),
              span = Math.max(...values) - min;
            const spark = values.map((n) => "▁▂▃▄▅▆▇█"[Math.round((7 * (n - min)) / (span || 1))]).join("");
            const formatted =
              name === "JSHeapUsedSize"
                ? `${(value / 1048576).toFixed(1)} MiB`
                : name.endsWith("Duration")
                  ? `${value.toFixed(2)} s`
                  : String(value);
            return { id: name, label: `${name.padEnd(20)} ${formatted.padStart(12)}  ${spark}` };
          })];
        for (const expression of watches) {
          if (target.signal.aborted || !panel.visible()) return;
          const { result, exceptionDetails } = await target.client.Runtime.evaluate({
            expression,
            returnByValue: true,
            throwOnSideEffect: true,
            timeout: 300,
          });
          const value = exceptionDetails
            ? "(unavailable)"
            : (result.unserializableValue ?? JSON.stringify(result.value) ?? result.description ?? result.type);
          rows.push({ id: `watch:${expression}`, label: `${expression} = ${value.slice(0, 300)}` });
        }
        if (!target.signal.aborted) panel.setNodes(rows);
      } catch (err) {
        if (!target.signal.aborted) panel.setMessage(String(err));
      } finally {
        running = false;
      }
    }
    host.onTarget(async (target) => {
      target.signal.addEventListener(
        "abort",
        () => {
          session = undefined;
          profiling = false;
          covering?.dispose();
          covering = undefined;
          host.status.set(null);
          series.clear();
          watches.clear();
          panel.clear();
        },
        { once: true },
      );
      await target.client.Performance?.enable?.();
      if (!target.signal.aborted) {
        session = target;
        void update();
      }
    });
    createEffect(() => {
      if (!panel.visible()) return;
      void update();
      const timer = setInterval(update, 1000);
      onCleanup(() => clearInterval(timer));
    });
  },
});
