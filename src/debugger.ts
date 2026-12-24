import type { PluginHost, TargetSession } from "./plugins/api.ts";
import type { Frame } from "./editor.ts";

type Logs = { appendEntryLog: (label: string, args?: [], timestamp?: number, frame?: Frame) => void };
type CallFrame = { url: string; location: { scriptId: string; lineNumber: number; columnNumber?: number } };
type Paused = { reason: string; data?: { url?: string; eventName?: string }; callFrames: CallFrame[] };

const describe = ({ reason, data }: Paused) => {
  if (reason === "XHR") return `fetch ${data?.url ?? ""}`;
  if (reason === "DOM") return "DOM change";
  if (reason === "EventListener") return (data?.eventName ?? "event").replace(/^listener:/, "");
  return reason;
};

/** `:break click|fetch [url]|dom`, `:unbreak` and `:continue`, pausing the page in this session. */
export function breakCommands(
  host: PluginHost,
  logs: Logs,
  report: (text: string) => void,
  domNode: () => number | undefined,
) {
  let session: TargetSession | null = null;
  let undo: (() => Promise<unknown>)[] = [];
  host.onTarget((target) => {
    session = target;
    undo = [];
    const scripts = new Map<string, string>();
    target.on("Debugger.scriptParsed", ({ scriptId, url }: { scriptId: string; url: string }) => scripts.set(scriptId, url));
    target.on("Debugger.paused", (paused: Paused) => {
      const first = paused.callFrames[0];
      const top = first && { ...first, url: first.url || scripts.get(first.location.scriptId) || "" };
      // Listeners from injected or evaluated code (no URL) are not the page's; let the next one pause.
      if (paused.reason === "EventListener" && top && !top.url) return void target.send("Debugger.resume");
      const file = top?.url.split("/").pop() || "anonymous";
      const where = top ? ` at ${file}:${top.location.lineNumber + 1}` : "";
      const frame = top && { url: top.url, lineNumber: top.location.lineNumber, columnNumber: top.location.columnNumber };
      logs.appendEntryLog(`⏸ Paused on ${describe(paused)}${where}  (:continue)`, [], Date.now(), frame);
      report(`Paused on ${describe(paused)}${where}`);
    });
    target.signal.addEventListener("abort", () => (session = null), { once: true });
  });
  const page = () => {
    if (!session) throw Error("Attach to a tab first");
    return session;
  };
  return {
    break: async (arg: string) => {
      const [kind, ...rest] = arg.trim().split(/\s+/);
      const s = page();
      await s.send("Debugger.enable");
      if (kind === "click" || kind === "submit" || kind === "keydown" || kind === "input") {
        await s.send("DOMDebugger.setEventListenerBreakpoint", { eventName: kind });
        undo.push(() => s.send("DOMDebugger.removeEventListenerBreakpoint", { eventName: kind }));
        report(`Break on ${kind}`);
      } else if (kind === "fetch") {
        const url = rest.join(" ");
        await s.send("DOMDebugger.setXHRBreakpoint", { url });
        undo.push(() => s.send("DOMDebugger.removeXHRBreakpoint", { url }));
        report(`Break on fetch ${url}`.trim());
      } else if (kind === "dom") {
        const nodeId = domNode();
        if (nodeId == null) throw Error("Select an element in Elements first");
        for (const type of ["subtree-modified", "attribute-modified", "node-removed"]) {
          await s.send("DOMDebugger.setDOMBreakpoint", { nodeId, type });
          undo.push(() => s.send("DOMDebugger.removeDOMBreakpoint", { nodeId, type }));
        }
        report("Break on DOM change");
      } else throw Error("Use break click|submit|keydown|input, break fetch [url] or break dom");
    },
    unbreak: async () => {
      const s = page();
      await Promise.all(undo.map((remove) => remove().catch(() => undefined)));
      undo = [];
      await s.send("Debugger.disable");
      report("Breakpoints removed");
    },
    continue: async () => {
      await page().send("Debugger.resume");
      report("Resumed");
    },
  };
}
