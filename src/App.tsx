import { createSignal, createMemo, createEffect, on, getOwner, runWithOwner, onMount, untrack, For, Show } from "solid-js";
import { createCliRenderer, TextAttributes, type KeyEvent } from "@opentui/core";
import {
  render,
  useKeyboard,
  useRenderer,
  useTerminalDimensions,
} from "@opentui/solid";

import type { CliOptions } from "./cli/cli.ts";
import { formatTime } from "./format.ts";
import { useSession } from "./session.ts";
import { useClipboard } from "./clipboard.ts";
import { hintKey, HelpDialog } from "./Rows.tsx";
import { clamp, truncate } from "./tree.ts";
import { COLORS, ICONS, KEYBINDS } from "./theme.ts";
import { matchCombo, type KeybindAction } from "./keybinds.ts";

import { BrowserTabs, TARGET_LINES_PER_ITEM } from "./browser-tabs/BrowserTabs.tsx";
import { useBrowserTabs } from "./browser-tabs/useBrowserTabs.ts";

import { EvalInput } from "./console/Console.tsx";
import { useLogTree } from "./console/logs.ts";
import { runEval } from "./console/eval.ts";

import { createConsolePlugin } from "./console/plugin.tsx";
import { createNetworkPlugin } from "./network/plugin.tsx";
import { createElementsPlugin } from "./elements/plugin.tsx";
import { createApplicationPlugin } from "./application/plugin.tsx";

import { createWorkbench, TARGETS_SIDEBAR, type OpenDialog, type RegisteredPanel, type RegisteredSidebar } from "./plugins/workbench.ts";
import { loadPlugin, type PluginSpec } from "./plugins/load.ts";
import type { Plugin, ViewProps } from "./plugins/api.ts";

const MIN_ROWS = 12;

type RuntimeOptions = {
  host: string;
  port: number;
  network: boolean;
  pollMs: number;
  targetQuery?: string;
  sidebar?: boolean;
  panel?: string;
  inspect?: { x: number; y: number };
  plugins?: PluginSpec[];
};

type AppProps = {
  opts: RuntimeOptions;
};

/** Maps an OpenTUI key event to the printable character (or key name for ctrl/meta combos). */
function keyInput(key: KeyEvent): string {
  if (key.ctrl || key.meta) return key.name;
  return key.sequence.length === 1 ? key.sequence : key.name;
}

export function App(props: AppProps) {
  const opts = props.opts;
  const owner = getOwner();
  const renderer = useRenderer();
  const dimensions = useTerminalDimensions();
  const columns = () => dimensions().width || 100;
  const safeRows = () => Math.max(MIN_ROWS, dimensions().height || 30);

  const [evalOpen, setEvalOpen] = createSignal(false);
  const [evalText, setEvalText] = createSignal("");
  const [helpOpen, setHelpOpen] = createSignal(false);
  const [targetScrollTop, setTargetScrollTop] = createSignal(0);
  const [sidebarVisible, setSidebarVisible] = createSignal(opts.sidebar !== false);
  // Inner width of the main panel: minus the sidebar and the main box's paddingX={1}.
  const panelColumns = () =>
    Math.max(10, columns() - (sidebarVisible() ? Math.floor(columns() * 0.33) : 0) - 2);

  let leaderPending = false;
  let isAttaching = false;

  const mainHeight = () => Math.max(1, safeRows());
  const panelInnerHeight = () => Math.max(3, mainHeight() - 2);
  const footerRows = () =>
    evalOpen() ? 2 : wb.activePanel()?.capturesInput?.() || wb.statusItems().length ? 1 : 0;
  const visibleLines = () =>
    Math.max(3, panelInnerHeight() - 1 - footerRows());
  const visibleTargetItems = () =>
    Math.max(1, Math.floor((panelInnerHeight() - 1) / TARGET_LINES_PER_ITEM));

  const logs = useLogTree(visibleLines);
  const { copyToClipboard } = useClipboard();

  const {
    targets,
    selectedIndex,
    setSelectedIndex,
    attachedIndex,
    setAttachedIndex,
    setStatus,
    host,
    refreshTargets,
    getAutoAttachTarget,
  } = useBrowserTabs(
    opts.host,
    opts.port,
    opts.pollMs,
    opts.targetQuery,
    logs.appendTextLog,
  );

  const logText = (text: string) => {
    logs.appendTextLog(`[${formatTime(Date.now())}] ${text}`);
  };

  const copy = (text: string, what?: string) => {
    void copyToClipboard(text).then((ok) => {
      setStatus(ok ? (what ? `copied ${what}` : "copied") : "copy failed (no clipboard tool)");
    });
  };

  const wb = createWorkbench({
    log: logText,
    copy,
    initialFocus: opts.sidebar === false ? "main" : "sidebar",
  });
  const focus = wb.focus;
  const setFocus = wb.setFocus;

  // Plugins run inside the app's owner so their effects are disposed with it, even when loaded later.
  const activate = (plugin: Plugin) =>
    runWithOwner(owner, () =>
      wb.guard(plugin.id, "activate", () => plugin.activate(wb.createHost(plugin.id)), undefined),
    );

  const builtins: Plugin[] = [
    createConsolePlugin({ logs, page: visibleLines, setStatus }),
    createNetworkPlugin({ page: visibleLines, webSockets: opts.network, setStatus }),
    createElementsPlugin({ page: visibleLines, setStatus, inspect: opts.inspect }),
    createApplicationPlugin({ page: visibleLines, setStatus }),
  ];
  for (const p of builtins) activate(p);

  onMount(() => {
    void (async () => {
      const seen = new Set(builtins.map((p) => p.id));
      for (const spec of opts.plugins ?? []) {
        const name = typeof spec === "string" ? spec : spec.id;
        try {
          const plugin = await loadPlugin(spec);
          if (seen.has(plugin.id)) throw new Error(`a plugin with id "${plugin.id}" is already loaded`);
          seen.add(plugin.id);
          activate(plugin);
        } catch (err) {
          logText(`[plugin] failed to load ${name}: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
    })();
  });

  const { getClient, attach, detach, ping } = useSession({
    wire: (client, target) => wb.startTarget(client, target),
    onError: logText,
    onDisconnect: () => {
      logs.appendTextLog("[transport] disconnected");
      setStatus("disconnected (press r to refresh targets)");
      setAttachedIndex(null);
      wb.endTarget();
    },
  });

  const exit = () => {
    wb.endTarget();
    void detach().finally(() => renderer.destroy());
  };

  // The requested --panel (or Elements for --inspect) is shown on the first attach only.
  let initialPanelPending = true;
  const initialPanel = (): string | undefined => {
    if (!initialPanelPending) return undefined;
    initialPanelPending = false;
    const want = (opts.panel ?? (opts.inspect ? "elements" : undefined))?.toLowerCase();
    if (!want) return undefined;
    const match = wb
      .panels()
      .find((p) => [p.id, p.pluginId, p.title, p.key].some((n) => n?.toLowerCase() === want));
    if (!match) logText(`[panel] no panel named: ${opts.panel}`);
    return match?.id;
  };

  const attachByIndex = async (index: number) => {
    if (isAttaching) return;
    isAttaching = true;
    try {
      const t = targets()[index];
      if (!t) {
        setStatus("invalid selection");
        return;
      }

      const title = (t.title ?? "").trim() || "(no title)";
      setStatus(`attaching: ${title}`);
      wb.endTarget();

      const success = await attach(t, { host: host(), port: opts.port });
      if (!success) {
        setStatus(`attach failed: ${title}`);
        return;
      }

      setAttachedIndex(index);
      logs.appendTextLog(`[attached] ${title}`);
      setStatus(`attached: ${title}  |  ${host()}:${opts.port}`);
      setSidebarVisible(false);
      setFocus("main");
      wb.selectPanel(initialPanel() ?? "logs.main");
    } finally {
      isAttaching = false;
    }
  };

  const handleDetach = async () => {
    wb.endTarget();
    await detach();
    setAttachedIndex(null);
    setStatus(`detached  |  ${host()}:${opts.port}`);
  };

  const hasTargets = createMemo(() => targets().length > 0);
  createEffect(
    on(
      hasTargets,
      (hasTargets) => {
        if (!opts.targetQuery || !hasTargets) return;
        const picked = getAutoAttachTarget();
        if (picked) {
          setSelectedIndex(picked.index);
          void attachByIndex(picked.index);
        } else {
          logs.appendTextLog(`[auto-attach] no match for: ${opts.targetQuery}`);
        }
      },
    ),
  );

  createEffect(
    on(
      [selectedIndex, () => targets().length, visibleTargetItems],
      ([sel, len, visible]) => {
        setTargetScrollTop((top) => {
          const curTop = clamp(top, 0, Math.max(0, len - visible));
          if (sel < curTop) return sel;
          if (sel >= curTop + visible) return sel - visible + 1;
          return curTop;
        });
      },
    ),
  );

  const activePanel = wb.activePanel;
  const panelKey = (key: KeyEvent, input: string): boolean => {
    const p = activePanel();
    return p?.onKey ? wb.guard(p.pluginId, "onKey", () => p.onKey!(key, input), false) : false;
  };

  const handleDialogKey = (dialog: OpenDialog, key: KeyEvent, input: string) => {
    if (key.name === "escape") return dialog.resolve(null);
    const actions = dialog.actions ?? [];
    const hit = actions.find((a) => a.key === input) ?? (key.name === "return" ? actions[0] : undefined);
    if (hit) dialog.resolve(hit.value);
  };

  useKeyboard((key) => {
    const input = keyInput(key);

    if (key.ctrl && input === "c") {
      exit();
      return;
    }

    // A dialog owns the keyboard until it closes; focus is untouched, so it returns to its caller.
    const dialog = wb.topDialog();
    if (dialog) {
      handleDialogKey(dialog, key, input);
      key.preventDefault();
      return;
    }

    if (evalOpen()) {
      if (key.name === "escape") {
        setEvalOpen(false);
        setEvalText("");
      } else if (key.name === "return") {
        const expr = evalText();
        setEvalText("");
        setEvalOpen(false);
        void runEval(getClient(), expr, logs);
      }
      return;
    }

    // An open input inside a panel (e.g. search) captures all keys.
    if (activePanel()?.capturesInput?.()) {
      panelKey(key, input);
      return;
    }

    if (helpOpen()) {
      if (input === "?" || input === "q" || key.name === "escape") setHelpOpen(false);
      key.preventDefault();
      return;
    }
    if (input === "?") {
      setHelpOpen(true);
      key.preventDefault();
      return;
    }

    const runAction = (action: KeybindAction) => {
      if (action === "toggleSidebar") {
        const next = !sidebarVisible();
        setSidebarVisible(next);
        setFocus(next ? "sidebar" : "main");
      } else if (action === "cycleSidebar") {
        setSidebarVisible(true);
        wb.cycleSidebar();
        setFocus("sidebar");
      } else if (action === "focusLeft") {
        if (sidebarVisible()) setFocus("sidebar");
      } else if (action === "focusRight") {
        setFocus("main");
      }
    };
    const actions = Object.entries(KEYBINDS.binds) as [
      KeybindAction,
      (typeof KEYBINDS.binds)[KeybindAction],
    ][];

    if (leaderPending) {
      leaderPending = false;
      const hit = actions.find(([, b]) => b.leader && matchCombo(b.combo, key));
      if (hit) runAction(hit[0]);
      key.preventDefault();
      return;
    }
    if (matchCombo(KEYBINDS.leader, key)) {
      leaderPending = true;
      key.preventDefault();
      return;
    }
    const direct = actions.find(([, b]) => !b.leader && matchCombo(b.combo, key));
    if (direct) {
      runAction(direct[0]);
      key.preventDefault();
      return;
    }

    if (input === "q" || key.name === "escape") {
      // Leaving a plugin sidebar view goes back to Targets before it quits.
      if (focus() === "sidebar" && wb.activeSidebarId() !== TARGETS_SIDEBAR) {
        wb.showTargetsSidebar();
        return;
      }
      exit();
      return;
    }

    if (input === "r") {
      void refreshTargets();
      return;
    }

    if (input === ":") {
      setEvalOpen(true);
      setEvalText("");
      key.preventDefault();
      return;
    }

    if (focus() === "sidebar") {
      const sidebar = wb.activeSidebar();
      if (sidebar) {
        if (sidebar.onKey && wb.guard(sidebar.pluginId, "onKey", () => sidebar.onKey!(key, input), false)) return;
      } else {
        const max = Math.max(0, targets().length - 1);
        if (key.name === "up" || input === "k") {
          setSelectedIndex((i) => clamp(i - 1, 0, max));
          return;
        }
        if (key.name === "down" || input === "j") {
          setSelectedIndex((i) => clamp(i + 1, 0, max));
          return;
        }
        if (key.name === "return") {
          void attachByIndex(selectedIndex());
          return;
        }
      }
    } else {
      const shortcut = wb.panels().find((p) => p.key && p.key === input);
      if (shortcut) return void wb.selectPanel(shortcut.id);
      if (input === "[" || input === "]") return void wb.cyclePanel(input === "]" ? 1 : -1);
      if (panelKey(key, input)) return;
    }

    if (input === "d") {
      void handleDetach();
      return;
    }

    if (input === "p") {
      ping();
      return;
    }

    if (input === "c") {
      logs.clearLogs();
      setStatus("logs cleared");
      return;
    }

    if (input === "f") {
      logs.setFollowTail(true);
      return;
    }
  });

  const range = createMemo(() => activePanel()?.range?.() ?? null);

  const viewProps: ViewProps = {
    get height() {
      return visibleLines();
    },
    get columns() {
      return panelColumns();
    },
    get focused() {
      return focus() === "main";
    },
    requestFocus: () => setFocus("main"),
  };

  const sidebarWidth = () => Math.floor(columns() * 0.33);
  const sidebarViewProps: ViewProps = {
    get height() {
      return panelInnerHeight() - 1;
    },
    get columns() {
      return sidebarWidth() - 1;
    },
    get focused() {
      return focus() === "sidebar";
    },
    requestFocus: () => setFocus("sidebar"),
  };

  const footer = () => {
    const p = activePanel();
    const custom = p?.footer?.();
    if (custom) return custom;
    const status = wb.statusItems().map((s) => s.text).join("  ");
    if (!status) return null;
    return (
      <text wrapMode="none" fg={COLORS.cyan} attributes={TextAttributes.DIM}>
        {status}
      </text>
    );
  };

  return (
    <box flexDirection="column" width="100%" height="100%">
      <box flexDirection="row" flexGrow={1} height={mainHeight()}>
        <Show when={sidebarVisible()}>
          <Show
            when={wb.activeSidebar()}
            keyed
            fallback={
              <BrowserTabs
                targets={targets()}
                selectedIndex={selectedIndex()}
                attachedIndex={attachedIndex()}
                focused={focus() === "sidebar"}
                panelInnerHeight={panelInnerHeight()}
                columns={columns()}
                targetScrollTop={targetScrollTop()}
              />
            }
          >
            {(sidebar: RegisteredSidebar) => (
              <box flexDirection="column" width={sidebarWidth()} border={["right"]} borderColor={COLORS.border}>
                <text wrapMode="none" attributes={TextAttributes.BOLD} fg={COLORS.cyanBright}>
                  {truncate(`${sidebar.title}  (q back to Targets)`, sidebarWidth() - 1)}
                </text>
                {untrack(() => sidebar.view(sidebarViewProps))}
              </box>
            )}
          </Show>
        </Show>

        <box flexDirection="column" flexGrow={1} paddingX={1}>
          <text wrapMode="none" attributes={TextAttributes.BOLD}>
            <For each={wb.panels()}>
              {(p, i) => (
                <>
                  <Show when={i() > 0}>
                    <span style={{ fg: COLORS.gray }}> │ </span>
                  </Show>
                  <span
                    style={{
                      fg: activePanel()?.id === p.id ? (p.color ?? COLORS.white) : COLORS.gray,
                      attributes: activePanel()?.id === p.id ? TextAttributes.BOLD : TextAttributes.NONE,
                    }}
                  >
                    {p.icon ? `${p.icon} ${p.title}` : p.title}
                  </span>
                </>
              )}
            </For>
            {"  "}
            <span style={{ fg: COLORS.gray }}>
              {range() ? `(${range()!.start + 1}-${range()!.end}/${range()!.total})` : ""}
            </span>
            <span style={{ fg: range()?.follow ? COLORS.green : COLORS.yellow }}>
              {range()?.follow == null
                ? ""
                : range()!.follow
                  ? ` ${ICONS.connected} follow`
                  : ` ${ICONS.disconnected} paused`}
            </span>
            <span style={{ fg: COLORS.greenBright }}>
              {focus() === "main" ? ` ${ICONS.star}` : ""}
            </span>
          </text>

          <Show when={activePanel()} keyed>
            {(p: RegisteredPanel) => (
              <box flexDirection="column" flexGrow={1}>
                {untrack(() =>
                  wb.guard(p.pluginId, "view", () => p.view(viewProps), (
                    <text fg={COLORS.red}>{`${p.title} failed to render; see Logs`}</text>
                  )),
                )}
              </box>
            )}
          </Show>
          <Show when={evalOpen()} fallback={footer()}>
            <EvalInput value={evalText()} onInput={setEvalText} />
          </Show>
        </box>
      </box>

      <Show when={helpOpen()}>
        <HelpDialog
          panels={wb.panels().filter((p) => p.key).map((p) => [p.key!, p.title.toLowerCase()] as [string, string])}
          hints={activePanel()?.hints() ?? []}
        />
      </Show>

      <Show when={wb.topDialog()} keyed>
        {(dialog: OpenDialog) => <Dialog dialog={dialog} columns={columns()} rows={safeRows()} />}
      </Show>
    </box>
  );
}

function Dialog(props: { dialog: OpenDialog; columns: number; rows: number }) {
  const width = () => Math.min(props.columns - 4, 70);
  const lines = () => props.dialog.lines ?? [];
  const actions = () => props.dialog.actions ?? [];
  const height = () => lines().length + (actions().length ? 2 : 0) + 3;
  return (
    <box
      position="absolute"
      left={Math.max(0, Math.floor((props.columns - width()) / 2))}
      top={Math.max(0, Math.floor((props.rows - height()) / 3))}
      width={width()}
      height={height()}
      border
      borderColor={COLORS.cyanBright}
      backgroundColor={COLORS.cursorLine}
      flexDirection="column"
      paddingX={1}
      title={props.dialog.title}
    >
      <For each={lines()}>{(line) => <text wrapMode="none">{truncate(line, width() - 4)}</text>}</For>
      <Show when={actions().length}>
        <text> </text>
        <text wrapMode="none">
          <For each={actions()}>
            {(a) => (
              <>
                {hintKey(a.key)} {a.label}{"  "}
              </>
            )}
          </For>
          <span style={{ fg: COLORS.gray }}>esc close</span>
        </text>
      </Show>
    </box>
  );
}

export async function runTui(opts: CliOptions): Promise<void> {
  const renderer = await createCliRenderer({ exitOnCtrlC: false });
  const exited = new Promise<void>((resolve) =>
    renderer.once("destroy", () => resolve()),
  );

  await render(
    () => (
      <App
        opts={{
          host: opts.host,
          port: opts.port,
          network: opts.network,
          pollMs: opts.pollMs,
          targetQuery: opts.targetQuery,
          sidebar: opts.sidebar,
          panel: opts.panel,
          inspect: opts.inspect,
          plugins: opts.plugins,
        }}
      />
    ),
    renderer,
  );

  await exited;
}
