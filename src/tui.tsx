import { createSignal, createMemo, createEffect, on } from "solid-js";
import { createCliRenderer, type KeyEvent } from "@opentui/core";
import { render, useKeyboard, useRenderer, useTerminalDimensions } from "@opentui/solid";

import type { CliOptions } from "./cli.ts";
import { formatTime } from "./format.ts";

import { useTargets } from "./hooks/useTargets.ts";
import { useCdpClient, type CdpClientCallbacks } from "./hooks/useCdpClient.ts";
import { useLogTree } from "./hooks/useLogTree.ts";
import { useNetTree } from "./hooks/useNetTree.ts";
import { useClipboard } from "./hooks/useClipboard.ts";

import { Header } from "./components/Header.tsx";
import { Footer } from "./components/Footer.tsx";
import { TargetList } from "./components/TargetList.tsx";
import { RightPanel } from "./components/RightPanel.tsx";

import {
  HEADER_HEIGHT,
  FOOTER_HEIGHT,
  MIN_ROWS,
  TARGET_LINES_PER_ITEM,
} from "./utils/constants.ts";
import { clamp, findNodeById, serializeNodeDeep, serializeBodyOnly } from "./utils/tree.ts";

type RuntimeOptions = {
  host: string;
  port: number;
  network: boolean;
  pollMs: number;
  targetQuery?: string;
};

type AppProps = {
  opts: RuntimeOptions;
};

type Focus = "targets" | "right";
type RightTab = "logs" | "network";

/** Maps an OpenTUI key event to the printable character (or key name for ctrl/meta combos). */
function keyInput(key: KeyEvent): string {
  if (key.ctrl || key.meta) return key.name;
  return key.sequence.length === 1 ? key.sequence : key.name;
}

export function App(props: AppProps) {
  const opts = props.opts;
  const renderer = useRenderer();
  const dimensions = useTerminalDimensions();
  const columns = () => dimensions().width || 100;
  const safeRows = () => Math.max(MIN_ROWS, dimensions().height || 30);

  const [focus, setFocus] = createSignal<Focus>("targets");
  const [rightTab, setRightTab] = createSignal<RightTab>("logs");
  const [evalOpen, setEvalOpen] = createSignal(false);
  const [evalText, setEvalText] = createSignal("");
  const [targetScrollTop, setTargetScrollTop] = createSignal(0);

  let isAttaching = false;

  const mainHeight = () => Math.max(1, safeRows() - HEADER_HEIGHT - FOOTER_HEIGHT);
  const panelInnerHeight = () => Math.max(3, mainHeight() - 2);
  const visibleLogLines = () => Math.max(3, panelInnerHeight() - 1 - (evalOpen() ? 2 : 1));
  const visibleTargetItems = () =>
    Math.max(1, Math.floor((panelInnerHeight() - 1) / TARGET_LINES_PER_ITEM));

  const {
    flatLogs,
    selectedLogNodeId,
    setSelectedLogNodeId,
    followTail,
    setFollowTail,
    logScrollTop,
    setLogScrollTop,
    selectedLogIndex,
    logSearchQuery,
    setLogSearchQuery,
    logSearchOpen,
    setLogSearchOpen,
    appendTextLog,
    appendEntryLog,
    clearLogs,
    toggleExpandSelected,
    collapseSelectedRegion,
    logTree,
  } = useLogTree(visibleLogLines);

  const {
    flatNet,
    selectedNetNodeId,
    setSelectedNetNodeId,
    followNetTail,
    setFollowNetTail,
    netScrollTop,
    setNetScrollTop,
    selectedNetIndex,
    netSearchQuery,
    setNetSearchQuery,
    netSearchOpen,
    setNetSearchOpen,
    clearNetwork,
    upsertNet,
    ensureNetRequestNode,
    updateNetNodeLabel,
    toggleNetExpandSelected,
    collapseNetSelectedRegion,
    netTree,
  } = useNetTree(visibleLogLines);

  const { copyToClipboard } = useClipboard();

  const {
    targets,
    selectedIndex,
    setSelectedIndex,
    attachedIndex,
    setAttachedIndex,
    status,
    setStatus,
    host,
    refreshTargets,
    getAutoAttachTarget,
  } = useTargets(opts.host, opts.port, opts.pollMs, opts.targetQuery, appendTextLog);

  const cdpCallbacks: CdpClientCallbacks = {
    onLog: (label, args, timestamp) => {
      const time = formatTime(timestamp ?? Date.now());
      appendEntryLog(`[${time}] ${label}`, args, timestamp);
    },
    onTextLog: (text) => {
      const time = formatTime(Date.now());
      appendTextLog(`[${time}] ${text}`);
    },
    onNetworkRequest: (rid, patch) => {
      upsertNet(rid, patch);
      ensureNetRequestNode(rid);
    },
    onNetworkResponse: (rid, patch) => {
      upsertNet(rid, patch);
      ensureNetRequestNode(rid);
      updateNetNodeLabel(rid);
    },
    onNetworkFinished: (rid, patch) => {
      upsertNet(rid, patch);
      ensureNetRequestNode(rid);
      updateNetNodeLabel(rid);
    },
    onNetworkFailed: (rid, patch) => {
      upsertNet(rid, patch);
      ensureNetRequestNode(rid);
      updateNetNodeLabel(rid);
    },
    onDisconnect: () => {
      appendTextLog("[transport] disconnected");
      setStatus("disconnected (press r to refresh targets)");
      setAttachedIndex(null);
    },
  };

  const { attach, detach, evaluate, getProperties, getResponseBody, ping } = useCdpClient(
    cdpCallbacks,
    { network: opts.network },
  );

  const exit = () => {
    void detach().finally(() => renderer.destroy());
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

      const success = await attach(t, host(), opts.port);
      if (!success) {
        setStatus(`attach failed: ${title}`);
        return;
      }

      setAttachedIndex(index);
      appendTextLog(`[attached] ${title}`);
      setStatus(`attached: ${title}  |  ${host()}:${opts.port}`);
      setFocus("right");
      setRightTab("logs");
    } finally {
      isAttaching = false;
    }
  };

  const handleDetach = async () => {
    await detach();
    setAttachedIndex(null);
    setStatus(`detached  |  ${host()}:${opts.port}`);
  };

  const submitEval = async () => {
    const expr = evalText().trim();
    setEvalText("");
    setEvalOpen(false);

    if (!expr) return;

    appendTextLog(`[eval] ${expr}`);

    const result = await evaluate(expr);
    if (!result) {
      appendTextLog("[eval] ! not attached (select a target and press Enter)");
      return;
    }

    if (result.exceptionDetails) {
      const text = String(result.exceptionDetails.text ?? "exception");
      appendTextLog(`[eval] ! ${text}`);
      if (result.exceptionDetails.exception) {
        appendEntryLog(`eval!`, [result.exceptionDetails.exception], Date.now());
      }
      return;
    }

    if (result.result) {
      appendEntryLog(`eval =>`, [result.result], Date.now());
    }
  };

  createEffect(
    on(
      () => targets().length > 0,
      (hasTargets) => {
        if (!opts.targetQuery || !hasTargets) return;
        const picked = getAutoAttachTarget();
        if (picked) {
          setSelectedIndex(picked.index);
          void attachByIndex(picked.index);
        } else {
          appendTextLog(`[auto-attach] no match for: ${opts.targetQuery}`);
        }
      },
    ),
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

  const keepSelectionVisible = (
    tab: RightTab,
    flatLen: () => number,
    selIdx: () => number,
    setTop: (fn: (top: number) => number) => void,
  ) => {
    createEffect(
      on([focus, rightTab, selIdx, flatLen, visibleLogLines], ([f, t, sel, len, visible]) => {
        if (f !== "right" || t !== tab) return;
        if (!len || sel < 0) return;
        setTop((top) => {
          let nextTop = clamp(top, 0, Math.max(0, len - visible));
          if (sel < nextTop) nextTop = sel;
          if (sel >= nextTop + visible) nextTop = sel - visible + 1;
          return nextTop;
        });
      }),
    );
  };

  keepSelectionVisible("logs", () => flatLogs().length, selectedLogIndex, setLogScrollTop);
  keepSelectionVisible("network", () => flatNet().length, selectedNetIndex, setNetScrollTop);

  useKeyboard((key) => {
    const input = keyInput(key);

    if (key.ctrl && input === "c") {
      exit();
      return;
    }

    if (evalOpen()) {
      if (key.name === "escape") {
        setEvalOpen(false);
        setEvalText("");
      } else if (key.name === "return") {
        void submitEval();
      }
      return;
    }

    if (netSearchOpen() || logSearchOpen()) {
      const setOpen = netSearchOpen() ? setNetSearchOpen : setLogSearchOpen;
      const setQuery = netSearchOpen() ? setNetSearchQuery : setLogSearchQuery;
      if (key.name === "escape" || key.name === "return") {
        setOpen(false);
      } else if (key.ctrl && input === "u") {
        setQuery("");
      }
      return;
    }

    if (key.name === "tab") {
      setFocus((f) => (f === "targets" ? "right" : "targets"));
      return;
    }

    if (input === "q" || key.name === "escape") {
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

    const up = key.name === "up" || input === "k";
    const down = key.name === "down" || input === "j";

    if (focus() === "targets") {
      const max = Math.max(0, targets().length - 1);
      if (up) {
        setSelectedIndex((i) => clamp(i - 1, 0, max));
        return;
      }
      if (down) {
        setSelectedIndex((i) => clamp(i + 1, 0, max));
        return;
      }
      if (key.name === "return") {
        void attachByIndex(selectedIndex());
        return;
      }
    } else {
      if (input === "l") {
        setRightTab("logs");
        return;
      }
      if (input === "n") {
        setRightTab("network");
        return;
      }
      if (input === "[" || input === "]") {
        setRightTab((t) => (t === "logs" ? "network" : "logs"));
        return;
      }

      const isLogs = rightTab() === "logs";
      const activeFlat = isLogs ? flatLogs() : flatNet();
      const activeIndex = isLogs ? selectedLogIndex() : selectedNetIndex();
      const setActiveSelected = isLogs ? setSelectedLogNodeId : setSelectedNetNodeId;
      const setActiveFollow = isLogs ? setFollowTail : setFollowNetTail;

      const moveTo = (idx: number) => {
        const nextIdx = clamp(idx, 0, activeFlat.length - 1);
        setActiveFollow(nextIdx === activeFlat.length - 1 && idx > activeIndex);
        setActiveSelected(activeFlat[nextIdx]?.nodeId ?? null);
      };

      if (up) {
        if (activeFlat.length) moveTo(activeIndex - 1);
        return;
      }
      if (down) {
        if (activeFlat.length) moveTo(activeIndex + 1);
        return;
      }
      if (key.name === "pageup" || (key.ctrl && input === "u")) {
        if (activeFlat.length) moveTo(activeIndex - visibleLogLines());
        return;
      }
      if (key.name === "pagedown" || (key.ctrl && input === "d")) {
        if (activeFlat.length) moveTo(activeIndex + visibleLogLines());
        return;
      }

      if (input === "z") {
        if (isLogs) void toggleExpandSelected(getProperties);
        else void toggleNetExpandSelected(getResponseBody);
        return;
      }

      if (input === "Z") {
        if (isLogs) collapseSelectedRegion();
        else collapseNetSelectedRegion();
        return;
      }

      if (input === "y") {
        if (!activeFlat.length) return;
        const nodeId =
          (isLogs ? selectedLogNodeId() : selectedNetNodeId()) ??
          activeFlat[activeFlat.length - 1]?.nodeId;
        if (!nodeId) return;

        const root = findNodeById(isLogs ? logTree() : netTree(), nodeId);
        if (!root) return;

        const text =
          root.net?.role === "body"
            ? serializeBodyOnly(root).join("\n")
            : serializeNodeDeep(root, 0).join("\n");
        void copyToClipboard(text).then((ok) => {
          setStatus(ok ? "copied" : "copy failed (no clipboard tool)");
        });
        return;
      }

      if (input === "/") {
        if (isLogs) {
          setLogSearchOpen(true);
          setFollowTail(false);
        } else {
          setNetSearchOpen(true);
          setFollowNetTail(false);
        }
        key.preventDefault();
        return;
      }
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
      if (focus() === "right" && rightTab() === "network") {
        clearNetwork();
        setStatus("network cleared");
      } else {
        clearLogs();
        setStatus("logs cleared");
      }
      return;
    }

    if (input === "f") {
      if (focus() === "right" && rightTab() === "network") setFollowNetTail(true);
      else setFollowTail(true);
      return;
    }

    if (input === "?") {
      appendTextLog(
        "Keys: tab focus | q/esc quit | r refresh | targets: ↑↓/j k + enter attach | right: l logs / n network / [ ] switch | j/k select | z toggle | Z collapse | y copy | / filter | : eval | d detach | p ping | c clear(logs/network) | f follow",
      );
    }
  });

  const attachedTitle = createMemo(() => {
    const idx = attachedIndex();
    if (idx == null) return null;
    const t = targets()[idx];
    if (!t) return "(attached)";
    return (t.title ?? "").trim() || t.url || "(attached)";
  });

  return (
      <box flexDirection="column" width="100%" height="100%">
        <Header
          host={host()}
          port={opts.port}
          connected={attachedIndex() !== null}
          targetsCount={targets().length}
          attachedTitle={attachedTitle()}
          columns={columns()}
        />

        <box flexDirection="row" flexGrow={1} height={mainHeight()}>
          <TargetList
            targets={targets()}
            selectedIndex={selectedIndex()}
            attachedIndex={attachedIndex()}
            focused={focus() === "targets"}
            panelInnerHeight={panelInnerHeight()}
            columns={columns()}
            targetScrollTop={targetScrollTop()}
          />

          <RightPanel
            focused={focus() === "right"}
            rightTab={rightTab()}
            flatLogs={flatLogs()}
            flatNet={flatNet()}
            selectedLogNodeId={selectedLogNodeId()}
            selectedNetNodeId={selectedNetNodeId()}
            logScrollTop={logScrollTop()}
            netScrollTop={netScrollTop()}
            followTail={followTail()}
            followNetTail={followNetTail()}
            visibleLogLines={visibleLogLines()}
            evalOpen={evalOpen()}
            evalText={evalText()}
            setEvalText={setEvalText}
            logSearchOpen={logSearchOpen()}
            logSearchQuery={logSearchQuery()}
            setLogSearchQuery={setLogSearchQuery}
            netSearchOpen={netSearchOpen()}
            netSearchQuery={netSearchQuery()}
            setNetSearchQuery={setNetSearchQuery}
            columns={columns()}
          />
        </box>

        <Footer connected={attachedIndex() !== null} status={status()} columns={columns()} />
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
        }}
      />
    ),
    renderer,
  );

  await exited;
}
