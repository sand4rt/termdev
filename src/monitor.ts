import { createEffect, onCleanup } from "solid-js";
import { definePlugin, type TargetSession } from "./plugins/api.ts";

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
      },
    });
    async function update() {
      const target = session;
      if (!target || running || !panel.visible()) return;
      running = true;
      try {
        const { metrics: sample } = await target.client.Performance.getMetrics();
        const rows = sample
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
          });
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
