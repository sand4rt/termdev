import type { TargetSession } from "./plugins/api.ts";

type Rating = "good" | "needs improvement" | "poor";
const rate = (value: number, good: number, poor: number): Rating =>
  value <= good ? "good" : value <= poor ? "needs improvement" : "poor";

/** Installs PerformanceObservers once per document and reads what they collected so far. */
const VITALS = `(() => {
  if (!window.__webdevtoolsVitals) {
    const v = (window.__webdevtoolsVitals = { cls: 0, inp: null, lcp: null, fcp: null });
    const observe = (type, fn, options = {}) => {
      try {
        new PerformanceObserver((list) => list.getEntries().forEach(fn)).observe({ type, buffered: true, ...options });
      } catch {}
    };
    observe("largest-contentful-paint", (e) => (v.lcp = e.startTime));
    observe("paint", (e) => e.name === "first-contentful-paint" && (v.fcp = e.startTime));
    observe("layout-shift", (e) => !e.hadRecentInput && (v.cls += e.value));
    observe("event", (e) => e.interactionId && (v.inp = Math.max(v.inp ?? 0, e.duration)), { durationThreshold: 16 });
  }
  const nav = performance.getEntriesByType("navigation")[0];
  return { ...window.__webdevtoolsVitals, ttfb: nav ? nav.responseStart : null };
})()`;

type Vitals = { lcp: number | null; fcp: number | null; cls: number; inp: number | null; ttfb: number | null };

/** Web Vitals rows, rated with the thresholds web.dev uses. */
export async function vitals(target: TargetSession) {
  const { result } = await target.client.Runtime.evaluate({ expression: VITALS, returnByValue: true });
  const v = result.value as Vitals;
  const ms = (name: string, value: number | null, good: number, poor: number, waiting = "(waiting)") =>
    value == null
      ? `${name.padEnd(6)} ${waiting}`
      : `${name.padEnd(6)} ${`${Math.round(value)} ms`.padStart(9)}  ${rate(value, good, poor)}`;
  return [
    ms("LCP", v.lcp, 2500, 4000),
    ms("INP", v.inp, 200, 500, "(no interaction yet)"),
    `${"CLS".padEnd(6)} ${v.cls.toFixed(3).padStart(9)}  ${rate(v.cls, 0.1, 0.25)}`,
    ms("FCP", v.fcp, 1800, 3000),
    ms("TTFB", v.ttfb, 800, 1800),
  ].map((label) => ({ id: `vital:${label.slice(0, 4)}`, label }));
}

type ProfileNode = {
  id: number;
  callFrame: { functionName: string; url: string; lineNumber: number };
};
type Profile = { nodes: ProfileNode[]; samples?: number[]; timeDeltas?: number[] };

/** Functions by self time, busiest first. */
export function topFunctions(profile: Profile, limit = 20): string[] {
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const self = new Map<string, number>();
  const samples = profile.samples ?? [],
    deltas = profile.timeDeltas ?? [];
  samples.forEach((id, i) => {
    const frame = byId.get(id)?.callFrame;
    if (!frame || /^\((idle|program|root|garbage collector)\)$/.test(frame.functionName)) return;
    const file = frame.url ? `${frame.url.split("/").pop()}:${frame.lineNumber + 1}` : "native";
    const key = `${frame.functionName || "(anonymous)"}  ${file}`;
    self.set(key, (self.get(key) ?? 0) + (deltas[i + 1] ?? deltas[i] ?? 0) / 1000);
  });
  const rows = [...self].sort((a, b) => b[1] - a[1]).slice(0, limit);
  return rows.length
    ? ["self time  function", ...rows.map(([key, time]) => `${`${time.toFixed(1)} ms`.padStart(9)}  ${key}`)]
    : ["(no JavaScript ran while profiling)"];
}

type Range = { startOffset: number; endOffset: number; count: number };
type ScriptCoverage = { url: string; functions: { ranges: Range[] }[] };

/** Bytes never executed, from V8 block coverage (inner ranges override the ones around them). */
export function unusedBytes(script: ScriptCoverage) {
  const ranges = script.functions
    .flatMap((f) => f.ranges)
    .sort((a, b) => a.startOffset - b.startOffset || b.endOffset - a.endOffset);
  const size = Math.max(0, ...ranges.map((r) => r.endOffset));
  const used = new Uint8Array(size);
  for (const r of ranges) used.fill(r.count > 0 ? 1 : 0, r.startOffset, r.endOffset);
  return { size, unused: used.reduce((n, u) => n + (u ? 0 : 1), 0) };
}

export function coverageLine(url: string, size: number, unused: number) {
  const pct = size ? Math.round((100 * unused) / size) : 0;
  const kb = (n: number) => (n >= 1024 ? `${(n / 1024).toFixed(1)} KB` : `${n} B`);
  const path = /^https?:/.test(url) ? new URL(url).pathname + new URL(url).search : url;
  return `${`${pct}% unused`.padStart(11)}  ${kb(unused).padStart(9)} of ${kb(size).padEnd(9)}  ${path}`;
}
