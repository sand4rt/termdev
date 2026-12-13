import type { SiteIcon } from "../config.ts";

function hostOf(url: string): string | null {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host || null;
  } catch {
    return null;
  }
}

/** 3 = exact, 2 = `*.suffix`, 1 = `*`, 0 = no match. */
function specificity(pattern: string, host: string | null): number {
  if (pattern === "*") return 1;
  if (host === null) return 0;
  if (pattern === host) return 3;
  if (pattern.startsWith("*.")) {
    const suffix = pattern.slice(2);
    if (host === suffix || host.endsWith(`.${suffix}`)) return 2;
  }
  return 0;
}

/** Best matching site icon for a URL: highest priority, then the most specific domain pattern. */
export function matchSiteIcon(icons: readonly SiteIcon[], url: string): SiteIcon | undefined {
  const host = hostOf(url);
  let best: { icon: SiteIcon; spec: number; len: number } | undefined;
  for (const icon of icons) {
    for (const pattern of icon.domains) {
      const spec = specificity(pattern, host);
      if (spec === 0) continue;
      const len = pattern.length;
      if (
        !best ||
        icon.priority > best.icon.priority ||
        (icon.priority === best.icon.priority && (spec > best.spec || (spec === best.spec && len > best.len)))
      ) {
        best = { icon, spec, len };
      }
    }
  }
  return best?.icon;
}
