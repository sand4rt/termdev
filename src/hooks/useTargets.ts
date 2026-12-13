import { createSignal, createEffect, on, onCleanup, onMount, type Accessor, type Setter } from "solid-js";
import { listTargets } from "../cdp.ts";
import { pickTargetByQuery } from "../targets.ts";
import type { CdpTarget } from "../types.ts";
import { clamp } from "../utils/tree.ts";

export type UseTargetsResult = {
  targets: Accessor<CdpTarget[]>;
  selectedIndex: Accessor<number>;
  setSelectedIndex: Setter<number>;
  attachedIndex: Accessor<number | null>;
  setAttachedIndex: Setter<number | null>;
  status: Accessor<string>;
  setStatus: Setter<string>;
  host: Accessor<string>;
  refreshTargets: (preferIndex?: number) => Promise<void>;
  getAutoAttachTarget: () => { target: CdpTarget; index: number } | null;
};

export function useTargets(
  initialHost: string,
  port: number,
  pollMs: number,
  targetQuery: string | undefined,
  onHint: (msg: string) => void,
): UseTargetsResult {
  const [host, setHost] = createSignal(initialHost);
  const [targets, setTargets] = createSignal<CdpTarget[]>([]);
  const [selectedIndex, setSelectedIndex] = createSignal(0);
  const [attachedIndex, setAttachedIndex] = createSignal<number | null>(null);
  const [status, setStatus] = createSignal<string>(`connecting to ${initialHost}:${port}...`);

  let lastFetchError: string | null = null;
  let hasShownConnectHelp = false;

  const refreshTargets = async (preferIndex?: number) => {
    const h = host();
    setStatus(`fetching targets from ${h}:${port} ...`);

    const prevSelectedId = targets()[selectedIndex()]?.id ?? null;
    const prevAttachedIndex = attachedIndex();
    const prevAttachedId =
      prevAttachedIndex == null ? null : (targets()[prevAttachedIndex]?.id ?? null);

    try {
      const t = await listTargets({ host: h, port });
      setTargets(t);

      const selectedById =
        prevSelectedId != null ? t.findIndex((x) => x.id === prevSelectedId) : -1;
      const attachedById =
        prevAttachedId != null ? t.findIndex((x) => x.id === prevAttachedId) : -1;

      const idxRaw =
        selectedById >= 0
          ? selectedById
          : typeof preferIndex === "number"
            ? preferIndex
            : selectedIndex();
      setSelectedIndex(clamp(idxRaw, 0, Math.max(0, t.length - 1)));

      setAttachedIndex(attachedById >= 0 ? attachedById : null);
      lastFetchError = null;
      setStatus(`targets: ${t.length}  |  ${h}:${port}`);
      return;
    } catch (err) {
      const firstErr = String(err);

      if (h === "localhost") {
        try {
          const t = await listTargets({ host: "127.0.0.1", port });
          setHost("127.0.0.1");
          setTargets(t);
          setSelectedIndex(
            clamp(
              typeof preferIndex === "number" ? preferIndex : selectedIndex(),
              0,
              Math.max(0, t.length - 1),
            ),
          );
          onHint("[hint] localhost failed; switched host to 127.0.0.1");
          setStatus(`targets: ${t.length}  |  127.0.0.1:${port}`);
          return;
        } catch {
          // fallthrough
        }
      }

      if (lastFetchError !== firstErr) {
        onHint(firstErr);
        lastFetchError = firstErr;
      }
      setTargets([]);
      setStatus(`failed to fetch targets from ${h}:${port}`);

      if (!hasShownConnectHelp) {
        hasShownConnectHelp = true;
        onHint(
          [
            "[hint] Start Chrome with remote debugging enabled:",
            '  open -na "Google Chrome" --args --remote-debugging-port=9222 --user-data-dir=/tmp/chrome-cdp',
            "[hint] Verify endpoint:",
            `  curl http://${h}:${port}/json/list`,
          ].join("\n"),
        );
      }
    }
  };

  const getAutoAttachTarget = () => {
    const t = targets();
    if (!targetQuery || !t.length) return null;
    const picked = pickTargetByQuery(t, targetQuery);
    if (picked.target && picked.index >= 0) {
      return { target: picked.target, index: picked.index };
    }
    return null;
  };

  onMount(() => {
    void refreshTargets();
    if (pollMs > 0) {
      const id = setInterval(() => void refreshTargets(), pollMs);
      onCleanup(() => clearInterval(id));
    }
  });

  createEffect(
    on(
      () => targets().length,
      (len) => setSelectedIndex((i) => clamp(i, 0, Math.max(0, len - 1))),
    ),
  );

  return {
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
  };
}
