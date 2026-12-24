import {
  createSignal,
  createMemo,
  createEffect,
  on,
  getOwner,
  runWithOwner,
  onMount,
  onCleanup,
  untrack,
  For,
  Show,
} from "solid-js";
import { createCliRenderer, TextAttributes, type KeyEvent } from "@opentui/core";
import { render, useKeyboard, useRenderer, useTerminalDimensions } from "@opentui/solid";

import type { CliOptions } from "./cli/cli.ts";
import { formatTime } from "./format.ts";
import { useSession } from "./session.ts";
import { useClipboard } from "./clipboard.ts";
import { hintKey, HelpDialog, movementTarget } from "./Rows.tsx";
import { browserCommands, fuzzy } from "./commands.ts";
import { editor, source } from "./editor.ts";
import { monitor } from "./monitor.ts";
import { breakCommands } from "./debugger.ts";
import { listenForCode } from "./run.ts";
import { clamp, truncate } from "./tree.ts";
import { COLORS, ICONS, KEYBINDS } from "./theme.ts";
import { matchCombo, type KeybindAction } from "./keybinds.ts";

import { BrowserTabs, TARGET_LINES_PER_ITEM } from "./browser-tabs/BrowserTabs.tsx";
import { useBrowserTabs } from "./browser-tabs/useBrowserTabs.ts";

import { EvalInput } from "./console/Console.tsx";
import { useLogTree } from "./console/logs.ts";
import { loadHistory, propertyNames, runEval, saveHistory, unbalanced } from "./console/eval.ts";

import { createConsolePlugin } from "./console/plugin.tsx";
import { createNetworkPlugin } from "./network/plugin.tsx";
import { createElementsPlugin } from "./elements/plugin.tsx";
import { createApplicationPlugin } from "./application/plugin.tsx";

import {
  createWorkbench,
  TARGETS_SIDEBAR,
  type OpenDialog,
  type RegisteredPanel,
  type RegisteredSidebar,
} from "./plugins/workbench.ts";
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
  const panelColumns = () => Math.max(10, columns() - (sidebarVisible() ? Math.floor(columns() * 0.33) : 0) - 2);

  let leaderPending = false;
  let isAttaching = false;

  const mainHeight = () => Math.max(1, safeRows());
  const panelInnerHeight = () => Math.max(3, mainHeight() - 2);
  const footerRows = () => (evalOpen() ? 2 : wb.activePanel()?.capturesInput?.() || wb.statusItems().length ? 1 : 0);
  const visibleLines = () => Math.max(3, panelInnerHeight() - 1 - footerRows());
  const visibleTargetItems = () => Math.max(1, Math.floor((panelInnerHeight() - 1) / TARGET_LINES_PER_ITEM));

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
  } = useBrowserTabs(opts.host, opts.port, opts.pollMs, opts.targetQuery, logs.appendTextLog);

  const logText = (text: string) => {
    logs.appendTextLog(`[${formatTime(Date.now())}] ${text}`);
  };

  const copy = (text: string, what?: string) => {
    void copyToClipboard(text).then((ok) => {
      notify(ok ? (what ? `copied ${what}` : "copied") : "copy failed (no clipboard tool)");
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

  /** Plugin messages go to the visible status line, and to the Targets status as before. */
  const notify = (text: string) => {
    setStatus(text);
    report(text);
  };
  const builtins: Plugin[] = [
    createConsolePlugin({ logs, page: visibleLines, setStatus: notify }),
    createNetworkPlugin({ page: visibleLines, webSockets: opts.network, setStatus: notify }),
    createElementsPlugin({ page: visibleLines, setStatus: notify, inspect: opts.inspect }),
    createApplicationPlugin({ page: visibleLines, setStatus: notify }),
    monitor,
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
    const match = wb.panels().find((p) => [p.id, p.pluginId, p.title, p.key].some((n) => n?.toLowerCase() === want));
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
    on(hasTargets, (hasTargets) => {
      if (!opts.targetQuery || !hasTargets) return;
      const picked = getAutoAttachTarget();
      if (picked) {
        setSelectedIndex(picked.index);
        void attachByIndex(picked.index);
      } else {
        logs.appendTextLog(`[auto-attach] no match for: ${opts.targetQuery}`);
      }
    }),
  );

  createEffect(
    on([selectedIndex, () => targets().length, visibleTargetItems], ([sel, len, visible]) => {
      setTargetScrollTop((top) => {
        const curTop = clamp(top, 0, Math.max(0, len - visible));
        if (sel < curTop) return sel;
        if (sel >= curTop + visible) return sel - visible + 1;
        return curTop;
      });
    }),
  );

  const activePanel = wb.activePanel;
  type Jump = () => void;
  const marks = new Map<string, Jump>();
  const back: Jump[] = [],
    forward: Jump[] = [];
  wb.createHost("navigation").onTarget((target) => {
    target.signal.addEventListener(
      "abort",
      () => {
        marks.clear();
        back.length = forward.length = 0;
      },
      { once: true },
    );
  });
  function position(): Jump | undefined {
    const p = activePanel();
    if (!p) return;
    const item = p.items?.()[p.itemIndex?.() ?? -1];
    return () => {
      wb.selectPanel(p.id);
      setFocus("main");
      item?.select();
    };
  }
  function jump(to: Jump | undefined, stack = back, clear = true) {
    if (!to) return report("No jump available");
    const here = position();
    if (here) stack.push(here);
    if (stack.length > 100) stack.shift();
    if (clear) forward.length = 0;
    to();
  }
  const message = wb.createHost("command").status;
  const report = (text: string) => message.set(text);
  const breaks = breakCommands(wb.createHost("debugger"), logs, report, () =>
    wb.panels().find((p) => p.domNode)?.domNode?.(),
  );
  onCleanup(listenForCode((code) => evalInPage(code)));
  const history: string[] = loadHistory();
  /** Lines of an unfinished block typed so far. */
  let continued: string[] = [];
  const [continuedLines, setContinuedLines] = createSignal(0);
  const [completions, setCompletions] = createSignal("");
  let historyIndex = 0;
  let draft = "";
  let completing = false;
  const [choice, setChoice] = createSignal(0);
  const commands = (): Record<string, (arg: string) => unknown> => ({
    ...browserCommands(getClient, report),
    ...breaks,
    source: async () => {
      const { item, server } = await source(activePanel()?.sourceLocation?.());
      await editor("source", item, server);
    },
    breakpoint: async () => {
      const { item, server } = await source(activePanel()?.sourceLocation?.());
      await editor("breakpoint", item, server);
    },
    debug: () => {
      const i = attachedIndex();
      if (i == null) throw Error("Attach to a tab first");
      return editor("debug", { port: opts.port, url: targets()[i]?.url });
    },
    ...Object.fromEntries(
      wb.panels().map((p) => [
        p.title.toLowerCase(),
        () => {
          wb.selectPanel(p.id);
          setFocus("main");
        },
      ]),
    ),
    help: () => setHelpOpen(true),
    detach: () => handleDetach(),
    clear: logs.clearLogs,
    eval: (expr) => evalInPage(expr),
    ...activePanel()?.commands,
  });
  const matches = createMemo(() => {
    if (!evalOpen()) return [];
    const q = evalText();
    if (q.startsWith("find ")) {
      const query = q.slice(5);
      const tabs = targets().map((t, i) => ({ label: `Tab ${t.title} ${t.url}`, select: () => void attachByIndex(i) }));
      return [
        ...tabs,
        ...wb.panels().flatMap((p) =>
          (p.items?.() ?? []).map((item) => ({
            label: `${p.title} ${item.label}`,
            select: () =>
              jump(() => {
                wb.selectPanel(p.id);
                setFocus("main");
                item.select();
              }),
          })),
        ),
      ]
        .filter((item) => fuzzy(item.label, query))
        .slice(0, 50);
    }
    if (q.includes(" ") || q.startsWith("/")) return [];
    return ["find", ...Object.keys(commands())]
      .filter((name) => fuzzy(name, q))
      .sort((a, b) => Number(b.startsWith(q)) - Number(a.startsWith(q)))
      .map((label) => ({ label, select: () => setEvalText(label + " ") }));
  });
  function remember(expr: string) {
    if (!expr.trim() || history.at(-1) === expr) return;
    history.push(expr);
    if (history.length > 200) history.shift();
    saveHistory(history);
  }
  /** Tab on JavaScript: completes the property being typed, from the attached page. */
  async function completeExpression() {
    const text = evalText();
    const match = /(?:^|[^\w$.])((?:[\w$]+\.)*)([\w$]*)$/.exec(text);
    if (!match) return;
    const [, path = "", prefix = ""] = match;
    const names = await propertyNames(getClient(), path.slice(0, -1) || "globalThis");
    const found = names.filter((n) => n.startsWith(prefix)).sort();
    if (!found.length || evalText() !== text) return;
    let common = found[0]!;
    for (const name of found) while (!name.startsWith(common)) common = common.slice(0, -1);
    setEvalText(text + common.slice(prefix.length));
    setCompletions(found.length > 1 ? found.slice(0, 12).join("  ") + (found.length > 12 ? "  …" : "") : "");
  }
  function prompt(initial = "") {
    completing = false;
    historyIndex = history.length;
    setChoice(0);
    setEvalText(initial);
    setEvalOpen(true);
  }
  /** Runs JavaScript in the page, with `$req`, `$res` and `$json` from the selected request when used. */
  async function evalInPage(expr: string) {
    const names = [...new Set(expr.match(/\$[a-z]+\b/g) ?? [])];
    if (names.length) {
      const values: Record<string, unknown> = {};
      for (const p of wb.panels()) Object.assign(values, await p.evalContext?.().catch(() => ({})));
      const used = Object.fromEntries(Object.entries(values).filter(([k]) => names.includes(k)));
      if (Object.keys(used).length)
        await getClient()?.Runtime.evaluate({ expression: `Object.assign(globalThis, ${JSON.stringify(used)})` });
    }
    return runEval(getClient(), expr, logs);
  }
  async function execute(line: string) {
    const [name, ...rest] = line.trim().split(" ");
    const actions = commands();
    try {
      if (name && Object.hasOwn(actions, name)) await actions[name]!(rest.join(" "));
      else await evalInPage(line);
    } catch (err) {
      report(String(err));
    }
  }
  let pending = "";
  let lastSearch = "";
  let lastChange: (() => void) | undefined;
  let visual: number | null = null;
  const panelKey = (key: KeyEvent, input: string): boolean => {
    const p = activePanel();
    const handled = p?.onKey ? wb.guard(p.pluginId, "onKey", () => p.onKey!(key, input), false) : false;
    if (handled && ((key.ctrl && (input === "a" || input === "x")) || (!key.ctrl && (input === "x" || input === "t"))))
      lastChange = () => panelKey(key, input);
    return handled;
  };
  /** Moves to the next item containing `query`, wrapping around like Vim's search. */
  function search(query: string, direction: 1 | -1) {
    const p = activePanel();
    const items = p?.items?.() ?? [];
    const q = query.toLowerCase();
    const from = p?.itemIndex?.() ?? -1;
    for (let step = 1; step <= items.length; step++) {
      const i = (((from + step * direction) % items.length) + items.length) % items.length;
      if (items[i]!.label.toLowerCase().includes(q)) return jump(() => items[i]!.select());
    }
    report(`Pattern not found: ${query}`);
  }
  const panelHints = () =>
    wb
      .panels()
      .filter((p) => p.key)
      .map((p) => `${p.key!.toLowerCase()} ${p.title}`);
  const popup = (prefix: string) =>
    report(
      (prefix === "g"
        ? ["g first", "t next tab", "T previous tab", "d source"]
        : ["f find", "c command", "b breakpoint", "d debug", "t sidebar", "s cycle sidebar", ...panelHints()]
      ).join("  "),
    );
  const showVisual = () => {
    const i = activePanel()?.itemIndex?.() ?? 0;
    if (visual != null) report(`-- VISUAL -- ${Math.abs(i - visual) + 1} lines`);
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
      if (key.name === "tab") {
        key.preventDefault();
        const list = matches();
        if (!list.length && !evalText().startsWith("/")) {
          void completeExpression();
          return;
        }
        if (list.length && (completing || key.shift || evalText().startsWith("find ")))
          setChoice((i) => (i + (key.shift ? -1 : 1) + list.length) % list.length);
        completing = true;
        return;
      }
      if (key.name === "up" || key.name === "down") {
        key.preventDefault();
        if (historyIndex === history.length) draft = evalText();
        historyIndex = clamp(historyIndex + (key.name === "up" ? -1 : 1), 0, history.length);
        completing = false;
        setEvalText(history[historyIndex] ?? draft);
        setChoice(0);
        return;
      }
      if (key.name === "escape") {
        continued = [];
        setContinuedLines(0);
        setEvalOpen(false);
        setEvalText("");
      } else if (key.name === "return") {
        const expr = evalText();
        const match = matches()[choice()];
        if (expr.startsWith("find ")) {
          if (match) {
            setEvalOpen(false);
            match.select();
          }
          return;
        }
        if (match && (completing || expr === "find")) {
          completing = false;
          match.select();
          setChoice(0);
          return;
        }
        if (!expr.startsWith("/") && (continued.length || unbalanced(expr))) {
          const lines = [...continued, expr];
          if (unbalanced(lines.join("\n"))) {
            continued = lines;
            setEvalText("");
            setContinuedLines(lines.length);
            return;
          }
          continued = [];
          setContinuedLines(0);
          setEvalText("");
          setEvalOpen(false);
          remember(lines.join("\n"));
          void execute(lines.join("\n"));
          return;
        }
        remember(expr);
        setEvalText("");
        setEvalOpen(false);
        if (expr.startsWith("/")) {
          if (expr.length > 1) lastSearch = expr.slice(1);
          if (lastSearch) search(lastSearch, 1);
        } else if (expr.trim()) void execute(expr);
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
    message.set(null);
    if (key.ctrl && input === "w" && pending !== "<C-w>") {
      pending = "<C-w>";
      report(pending);
      return;
    }
    if (pending) {
      const sequence = pending + input;
      pending = "";
      if (key.name === "escape") return;
      if (sequence.startsWith("<C-w>")) {
        if (focus() === "sidebar") {
          if (input === "l" || input === "w") setFocus("main");
        } else if (!panelKey(key, sequence) && sidebarVisible() && (input === "h" || input === "w")) {
          setFocus("sidebar");
        }
        return;
      }
      if (sequence === "ci") {
        pending = sequence;
        report(pending);
        return;
      }
      if (sequence.startsWith("ci")) {
        panelKey(key, sequence);
        return;
      }
      if (sequence === "cw" || /^\d+[hlwbe]$/.test(sequence)) {
        if (panelKey(key, sequence)) return;
      }
      if (/^m[a-z]$/.test(sequence)) {
        const here = position();
        if (here) marks.set(input, here);
        return;
      }
      if (/^'[a-z]$/.test(sequence)) return jump(marks.get(input));
      if (sequence === "gt" || sequence === "gT") return jump(() => wb.cyclePanel(sequence === "gt" ? 1 : -1));
      if (sequence === "yy" || sequence === "dd") {
        panelKey(key, sequence === "yy" ? "y" : "x");
        return;
      }
      if (sequence === "cc") {
        if (!panelKey(key, sequence)) panelKey({ ...key, name: "return" } as KeyEvent, "");
        return;
      }
      if (sequence === "gd") {
        void execute("source");
        return;
      }
      if (sequence === "gg" || /^\d+[jkG]$/.test(sequence)) {
        if (focus() === "main") {
          panelKey(key, sequence);
          showVisual();
        }
        else
          setSelectedIndex(
            clamp(
              movementTarget(key, sequence, selectedIndex(), visibleTargetItems())!,
              0,
              Math.max(0, targets().length - 1),
            ),
          );
        return;
      }
      if (/^\d+$/.test(sequence)) {
        pending = sequence.slice(0, 6);
        report(pending);
        return;
      }
    }
    if (key.ctrl && input === "o") return jump(back.pop(), forward, false);
    if (key.ctrl && input === "i") return jump(forward.pop(), back, false);
    if (
      !key.ctrl &&
      !key.meta &&
      (input === "g" ||
        input === "m" ||
        input === "'" ||
        /^[1-9]$/.test(input) ||
        (focus() === "main" && visual == null && /^[ydc]$/.test(input))) &&
      !leaderPending
    ) {
      pending = input;
      if (input === "g") popup("g");
      else report(input);
      return;
    }
    if (visual != null && focus() === "main") {
      if (key.name === "escape" || input === "V") {
        visual = null;
        return;
      }
      if (input === "y") {
        const p = activePanel();
        const i = p?.itemIndex?.() ?? visual;
        const labels = (p?.items?.() ?? []).slice(Math.min(i, visual), Math.max(i, visual) + 1).map((it) => it.label);
        visual = null;
        copy(labels.join("\n"), `${labels.length} lines`);
        return;
      }
      panelKey(key, input);
      showVisual();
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
    const actions = Object.entries(KEYBINDS.binds) as [KeybindAction, (typeof KEYBINDS.binds)[KeybindAction]][];

    if (leaderPending) {
      leaderPending = false;
      const hit = actions.find(([, b]) => b.leader && matchCombo(b.combo, key));
      if (hit) runAction(hit[0]);
      else if (input === "f") prompt("find ");
      else if (input === "c") prompt();
      else if (input === "b") void execute("breakpoint");
      else if (input === "d") void execute("debug");
      else {
        const panel = wb.panels().find((p) => p.key?.toLowerCase() === input);
        if (panel) jump(() => wb.selectPanel(panel.id));
      }
      key.preventDefault();
      return;
    }
    if (matchCombo(KEYBINDS.leader, key)) {
      leaderPending = true;
      popup(" ");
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

    if (key.ctrl && (input === "r" || input === "a" || input === "x") && focus() === "main") {
      panelKey(key, input);
      return;
    }
    if (input === "r") {
      void refreshTargets();
      return;
    }

    if (input === ":") {
      prompt();
      key.preventDefault();
      return;
    }

    if (focus() === "sidebar") {
      const sidebar = wb.activeSidebar();
      if (sidebar) {
        if (sidebar.onKey && wb.guard(sidebar.pluginId, "onKey", () => sidebar.onKey!(key, input), false)) return;
      } else {
        const max = Math.max(0, targets().length - 1);
        const target = movementTarget(key, input, selectedIndex(), visibleTargetItems());
        if (target != null) {
          setSelectedIndex(clamp(target, 0, max));
          return;
        }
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
      if (input === "/") {
        prompt("/");
        key.preventDefault();
        return;
      }
      if (input === "F") return void panelKey(key, "/");
      if (input === "n" || input === "N") {
        if (!lastSearch) return report("No previous search");
        return search(lastSearch, input === "n" ? 1 : -1);
      }
      if (input === ".") return lastChange ? lastChange() : report("Nothing to repeat");
      if (input === "V") {
        visual = activePanel()?.itemIndex?.() ?? 0;
        showVisual();
        return;
      }
      if (input === "[" || input === "]") return jump(() => wb.cyclePanel(input === "]" ? 1 : -1));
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
    const status = wb
      .statusItems()
      .map((s) => s.text)
      .join("  ");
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
                : range()?.follow
                  ? ` ${ICONS.connected} follow`
                  : ` ${ICONS.disconnected} paused`}
            </span>
            <span style={{ fg: COLORS.greenBright }}>{focus() === "main" ? ` ${ICONS.star}` : ""}</span>
          </text>

          <Show when={activePanel()} keyed>
            {(p: RegisteredPanel) => (
              <box flexDirection="column" flexGrow={1}>
                {untrack(() =>
                  wb.guard(
                    p.pluginId,
                    "view",
                    () => p.view(viewProps),
                    <text fg={COLORS.red}>{`${p.title} failed to render; see Logs`}</text>,
                  ),
                )}
              </box>
            )}
          </Show>
          <Show when={evalOpen()} fallback={footer()}>
            <text wrapMode="none" fg={COLORS.cyanBright}>
              {continuedLines()
                ? `… ${continuedLines()} more line${continuedLines() > 1 ? "s" : ""} above; close the block to run, Esc cancels`
                : completions() ||
                  (matches().length
                    ? `[${choice() + 1}/${matches().length}] ${matches()[choice()]?.label ?? ""}   Tab cycle`
                    : "↑↓ history")}
            </text>
            <EvalInput
              value={evalText()}
              onInput={(value) => {
                completing = false;
                setCompletions("");
                setChoice(0);
                setEvalText(value);
              }}
            />
          </Show>
        </box>
      </box>

      <Show when={helpOpen()}>
        <HelpDialog
          panels={wb
            .panels()
            .filter((p) => p.key)
            .map((p) => [`Space ${p.key!.toLowerCase()}`, p.title.toLowerCase()] as [string, string])}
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
                {hintKey(a.key)} {a.label}
                {"  "}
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
  const exited = new Promise<void>((resolve) => renderer.once("destroy", () => resolve()));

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
