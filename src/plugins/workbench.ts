import { createMemo, createSignal, type Accessor } from "solid-js";
import type { Client } from "chrome-remote-interface";

import type { CdpTarget } from "../browser-tabs/tabs.ts";
import { connectAgent } from "./agent.ts";
import { createTreePanel } from "./TreePanel.tsx";
import type {
  DialogOptions,
  Disposable,
  PanelHandle,
  PanelOptions,
  PluginHost,
  SidebarOptions,
  TargetSession,
} from "./api.ts";

export type Focus = "sidebar" | "main";

export type RegisteredPanel = Omit<PanelOptions, "hints"> & {
  pluginId: string;
  hints: Accessor<string[]>;
};

export type RegisteredSidebar = SidebarOptions & { pluginId: string };

export type OpenDialog = DialogOptions & { id: number; resolve: (value: string | null) => void };

type TargetHandler = { pluginId: string; fn: (target: TargetSession) => void | Promise<void> };

/** The id of the built-in Targets sidebar view. */
export const TARGETS_SIDEBAR = "targets";

/** Keys the host or the built-in panels use; panel shortcuts may not take them. */
/** Keys already used after Space; panels are reached with Space plus their key. */
const RESERVED_KEYS = new Set([..."fcbdts"]);

export type Workbench = ReturnType<typeof createWorkbench>;

export function createWorkbench(deps: {
  log: (text: string) => void;
  copy: (text: string, what?: string) => void;
  initialFocus: Focus;
}) {
  const [panels, setPanels] = createSignal<RegisteredPanel[]>([]);
  const [activePanelId, setActivePanelId] = createSignal<string | null>(null);
  const [sidebars, setSidebars] = createSignal<RegisteredSidebar[]>([]);
  const [activeSidebarId, setActiveSidebarId] = createSignal(TARGETS_SIDEBAR);
  const [focus, setFocus] = createSignal<Focus>(deps.initialFocus);
  const [statusItems, setStatusItems] = createSignal<{ pluginId: string; text: string }[]>([]);
  const [dialogs, setDialogs] = createSignal<OpenDialog[]>([]);

  const activePanel = createMemo(() => {
    const list = panels();
    return list.find((p) => p.id === activePanelId()) ?? list[0] ?? null;
  });
  const activeSidebar = createMemo(
    () => sidebars().find((s) => s.id === activeSidebarId()) ?? null,
  );

  const report = (pluginId: string, what: string, err: unknown) =>
    deps.log(`[plugin:${pluginId}] ${what}: ${err instanceof Error ? err.message : String(err)}`);

  /** Runs plugin code so one failing plugin cannot take the host down. */
  const guard = <T>(pluginId: string, what: string, fn: () => T, fallback: T): T => {
    try {
      const out = fn();
      if (out instanceof Promise) out.catch((err) => report(pluginId, what, err));
      return out;
    } catch (err) {
      report(pluginId, what, err);
      return fallback;
    }
  };

  // ------------------------------------------------------------- panels

  const registerPanel = (pluginId: string, opts: PanelOptions): PanelHandle => {
    const id = `${pluginId}.${opts.id}`;
    if (panels().some((p) => p.id === id)) throw new Error(`panel ${id} is already registered`);
    let key = opts.key;
    const taken = key?.toLowerCase();
    if (taken && (RESERVED_KEYS.has(taken) || panels().some((p) => p.key?.toLowerCase() === taken))) {
      deps.log(`[plugin:${pluginId}] panel key "${key}" is taken; use [ ] to reach ${opts.title}`);
      key = undefined;
    }
    const hints = opts.hints;
    const entry: RegisteredPanel = {
      ...opts,
      id,
      key,
      pluginId,
      hints: typeof hints === "function" ? hints : () => hints ?? [],
    };
    setPanels((list) => [...list, entry]);
    const visible = () => activePanel()?.id === id;
    return {
      id,
      visible,
      focused: () => visible() && focus() === "main",
      show: () => setActivePanelId(id),
      dispose: () => {
        setPanels((list) => list.filter((p) => p !== entry));
        if (activePanelId() === id) setActivePanelId(null);
      },
    };
  };

  const selectPanel = (id: string) => {
    if (panels().some((p) => p.id === id)) setActivePanelId(id);
  };

  const cyclePanel = (delta: number) => {
    const list = panels();
    if (!list.length) return;
    const i = Math.max(0, list.findIndex((p) => p.id === activePanel()?.id));
    setActivePanelId(list[(i + delta + list.length) % list.length]!.id);
  };

  // ------------------------------------------------------------- sidebar

  const registerSidebar = (pluginId: string, opts: SidebarOptions) => {
    const id = `${pluginId}.${opts.id}`;
    const entry: RegisteredSidebar = { ...opts, id, pluginId };
    setSidebars((list) => [...list, entry]);
    return {
      id,
      show: () => setActiveSidebarId(id),
      dispose: () => {
        setSidebars((list) => list.filter((s) => s !== entry));
        if (activeSidebarId() === id) setActiveSidebarId(TARGETS_SIDEBAR);
      },
    };
  };

  /** Targets first, then plugin views. */
  const cycleSidebar = () => {
    const ids = [TARGETS_SIDEBAR, ...sidebars().map((s) => s.id)];
    const i = ids.indexOf(activeSidebarId());
    setActiveSidebarId(ids[(i + 1) % ids.length]!);
  };

  // ------------------------------------------------------------- dialogs

  let nextDialogId = 1;
  const openDialog = (opts: DialogOptions) => {
    const id = nextDialogId++;
    let resolveFn!: (value: string | null) => void;
    const promise = new Promise<string | null>((resolve) => {
      resolveFn = resolve;
    });
    const settle = (value: string | null) => {
      if (!dialogs().some((d) => d.id === id)) return;
      setDialogs((list) => list.filter((d) => d.id !== id));
      resolveFn(value);
    };
    setDialogs((list) => [...list, { ...opts, id, resolve: settle }]);
    return Object.assign(promise, { close: () => settle(null) });
  };

  const topDialog = () => dialogs().at(-1) ?? null;

  // ------------------------------------------------------------- targets

  const targetHandlers: TargetHandler[] = [];
  let current: TargetSession | null = null;
  let currentAbort: AbortController | null = null;

  const runTargetHandler = (h: TargetHandler, target: TargetSession) =>
    guard(h.pluginId, "onTarget", () => h.fn(target), undefined);

  const startTarget = (client: Client, info: CdpTarget) => {
    endTarget();
    const abort = new AbortController();
    currentAbort = abort;
    current = createTargetSession(client, info, abort.signal);
    for (const h of [...targetHandlers]) runTargetHandler(h, current);
  };

  const endTarget = () => {
    currentAbort?.abort();
    currentAbort = null;
    current = null;
  };

  // ------------------------------------------------------------- per-plugin host

  const createHost = (pluginId: string): PluginHost => {
    const host: PluginHost = {
      pluginId,
      panels: {
        register: (opts) => registerPanel(pluginId, opts),
        tree: (opts) => createTreePanel(opts, (o) => registerPanel(pluginId, o), (text) => deps.copy(text)),
      },
      sidebar: { register: (opts) => registerSidebar(pluginId, opts) },
      dialogs: { open: openDialog },
      status: {
        set: (text) =>
          setStatusItems((items) => {
            const rest = items.filter((i) => i.pluginId !== pluginId);
            return text ? [...rest, { pluginId, text }] : rest;
          }),
      },
      onTarget: (fn): Disposable => {
        const h: TargetHandler = { pluginId, fn };
        targetHandlers.push(h);
        // Plugins may load after auto-attach; catch them up on the current target.
        if (current) runTargetHandler(h, current);
        return {
          dispose: () => {
            const i = targetHandlers.indexOf(h);
            if (i >= 0) targetHandlers.splice(i, 1);
          },
        };
      },
      log: deps.log,
      copy: deps.copy,
    };
    return host;
  };

  return {
    panels,
    activePanel,
    selectPanel,
    cyclePanel,
    sidebars,
    activeSidebarId,
    activeSidebar,
    cycleSidebar,
    showTargetsSidebar: () => setActiveSidebarId(TARGETS_SIDEBAR),
    focus,
    setFocus,
    statusItems,
    dialogs,
    topDialog,
    startTarget,
    endTarget,
    createHost,
    guard,
  };
}

function createTargetSession(client: Client, info: CdpTarget, signal: AbortSignal): TargetSession {
  const raw = client as any;

  const on = (event: string, handler: (params: any) => void): Disposable => {
    if (signal.aborted) return { dispose() {} };
    raw.on(event, handler);
    const dispose = () => {
      raw.removeListener?.(event, handler);
      signal.removeEventListener("abort", dispose);
    };
    signal.addEventListener("abort", dispose, { once: true });
    return { dispose };
  };

  const send = async <T,>(method: string, params?: Record<string, unknown>): Promise<T> => {
    if (signal.aborted) throw new Error("target detached");
    const out = (await raw.send(method, params ?? {})) as T;
    if (signal.aborted) throw new Error("target detached");
    return out;
  };

  // Main-frame document lifetimes: a navigation aborts everything bound to the old document.
  let docAbort = new AbortController();
  signal.addEventListener("abort", () => docAbort.abort(), { once: true });
  const docListeners = new Set<(doc: { signal: AbortSignal }) => void>();
  on("Page.frameNavigated", ({ frame }) => {
    if (frame?.parentId) return;
    docAbort.abort();
    docAbort = new AbortController();
    for (const fn of [...docListeners]) fn({ signal: docAbort.signal });
  });

  const session: TargetSession = {
    info,
    client,
    signal,
    send,
    on,
    onDocument: (fn) => {
      docListeners.add(fn);
      if (!signal.aborted) fn({ signal: docAbort.signal });
      return { dispose: () => docListeners.delete(fn) };
    },
    reload: async () => {
      await send("Page.reload");
    },
    connectAgent: (agent, opts) => connectAgent(session, () => docAbort.signal, agent, opts),
  };
  return session;
}
