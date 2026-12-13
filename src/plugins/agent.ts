import type { AgentChannel, AgentOptions, AgentSource, Disposable, TargetSession } from "./api.ts";

let nextAgentId = 1;

/** The in-page wrapper: main frame only, installed at most once per document, talks back through a CDP binding. */
function wrapAgent(key: string, binding: string, source: AgentSource, early: boolean): string {
  const body = typeof source === "function" ? source.toString() : source;
  return `(() => {
  if (window !== window.top) return;
  const agents = (globalThis.__wdtAgents ??= {});
  if (agents[${JSON.stringify(key)}]) return;
  const send = globalThis[${JSON.stringify(binding)}];
  const handlers = {};
  const early = ${early};
  agents[${JSON.stringify(key)}] = {
    async request(method, params) {
      const h = handlers[method];
      if (!h) throw new Error("agent has no handler for " + method);
      return await h(params);
    },
  };
  const api = {
    early,
    emit(event, data) { send(JSON.stringify({ event, data, early })); },
    handle(method, fn) { handlers[method] = fn; },
  };
  (${body})(api);
})()`;
}

export async function connectAgent(
  session: TargetSession,
  docSignal: () => AbortSignal,
  source: AgentSource,
  opts: AgentOptions = {},
): Promise<AgentChannel> {
  const id = nextAgentId++;
  const key = `agent${id}`;
  const binding = `__wdtAgent${id}`;
  const listeners = new Map<string, Set<(data: any, meta: { early: boolean }) => void>>();
  const subs: Disposable[] = [];
  let scriptId: string | null = null;
  let disposed = false;

  subs.push(
    session.on("Runtime.bindingCalled", ({ name, payload }) => {
      if (name !== binding || disposed) return;
      let msg: { event: string; data: unknown; early: boolean };
      try {
        msg = JSON.parse(payload);
      } catch {
        return;
      }
      for (const fn of listeners.get(msg.event) ?? []) fn(msg.data, { early: msg.early });
    }),
  );

  await session.send("Runtime.addBinding", { name: binding });
  if (opts.start === "document-start") {
    const res = await session.send<{ identifier: string }>("Page.addScriptToEvaluateOnNewDocument", {
      source: wrapAgent(key, binding, source, true),
    });
    scriptId = res.identifier;
  }

  const lateSource = wrapAgent(key, binding, source, false);
  const injectNow = (contextId?: number) =>
    session
      .send("Runtime.evaluate", { expression: lateSource, ...(contextId ? { contextId } : {}) })
      .catch(() => {});

  // New main-world documents get the agent too; the wrapper skips documents that already ran it at document-start.
  subs.push(
    session.on("Runtime.executionContextCreated", ({ context }) => {
      const aux = context?.auxData ?? {};
      if (disposed || !aux.isDefault || aux.frameId !== session.info.id) return;
      void injectNow(context.id);
    }),
  );

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    for (const s of subs) s.dispose();
    listeners.clear();
    if (session.signal.aborted) return;
    if (scriptId) void session.send("Page.removeScriptToEvaluateOnNewDocument", { identifier: scriptId }).catch(() => {});
    void session.send("Runtime.removeBinding", { name: binding }).catch(() => {});
  };
  session.signal.addEventListener("abort", dispose, { once: true });

  // Defer the first injection until listeners can be attached by the caller.
  queueMicrotask(() => void injectNow());

  return {
    dispose,
    on(event, fn) {
      let set = listeners.get(event);
      if (!set) listeners.set(event, (set = new Set()));
      set.add(fn);
      return { dispose: () => set!.delete(fn) };
    },
    async request<T>(method: string, params?: unknown): Promise<T> {
      const signal = docSignal();
      const res = await session.send<any>("Runtime.evaluate", {
        expression: `(() => {
          const a = globalThis.__wdtAgents?.[${JSON.stringify(key)}];
          if (!a) throw new Error("agent is not loaded in this document");
          return a.request(${JSON.stringify(method)}, ${JSON.stringify(params ?? null)});
        })()`,
        awaitPromise: true,
        returnByValue: true,
      });
      if (signal.aborted) throw new Error("document changed");
      if (res.exceptionDetails) {
        throw new Error(res.exceptionDetails.exception?.description ?? res.exceptionDetails.text);
      }
      return res.result?.value as T;
    },
  };
}
