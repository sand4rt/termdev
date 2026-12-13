import CDPImport from "chrome-remote-interface";

const CDP: any = (CDPImport as any)?.default ?? (CDPImport as any);

export type CdpTarget = {
  id: string;
  type?: string;
  title?: string;
  url?: string;
  webSocketDebuggerUrl?: string;
};

export async function listTargets(opts: { host: string; port: number }): Promise<CdpTarget[]> {
  const targets = await CDP.List({ host: opts.host, port: opts.port });
  return (targets ?? []) as CdpTarget[];
}

export function formatTargetLine(t: CdpTarget): string {
  const title = (t.title ?? "").trim() || "(no title)";
  const url = (t.url ?? "").trim();
  const type = (t.type ?? "").trim();
  const suffix = [type ? `type=${type}` : "", url ? url : ""].filter(Boolean).join(" | ");
  return suffix ? `${title}  —  ${suffix}` : title;
}

export function pickTargetByQuery(targets: CdpTarget[], query: string): { target?: CdpTarget; index: number } {
  const q = query.trim();
  if (!q) return { index: -1 };

  const asIndex = Number(q);
  if (Number.isInteger(asIndex) && asIndex >= 0 && asIndex < targets.length) {
    return { target: targets[asIndex], index: asIndex };
  }

  const qLower = q.toLowerCase();
  const idx = targets.findIndex((t) => {
    const title = (t.title ?? "").toLowerCase();
    const url = (t.url ?? "").toLowerCase();
    return title.includes(qLower) || url.includes(qLower);
  });

  return { target: idx >= 0 ? targets[idx] : undefined, index: idx };
}
