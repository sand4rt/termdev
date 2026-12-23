import type { Client } from "chrome-remote-interface";

export function fuzzy(label: string, query: string) {
  let i = 0;
  const text = label.toLowerCase();
  for (const char of query.toLowerCase()) {
    i = text.indexOf(char, i) + 1;
    if (!i) return false;
  }
  return true;
}

export function browserCommands(client: () => Client | null | undefined, report: (s: string) => void) {
  const page = () => {
    const c = client();
    if (!c) throw Error("Attach to a tab first");
    return c;
  };
  const network = (profile: string) => {
    if (!["slow-3g", "offline", "online"].includes(profile)) throw Error("Use slow-3g, offline or online");
    const slow = profile === "slow-3g";
    return page().Network.emulateNetworkConditions({
      offline: profile === "offline",
      latency: slow ? 400 : 0,
      downloadThroughput: slow ? 50000 : -1,
      uploadThroughput: slow ? 50000 : -1,
    });
  };
  const scheme = (value: string) =>
    page().Emulation.setEmulatedMedia({ features: value ? [{ name: "prefers-color-scheme", value }] : [] });
  return {
    reload: () => page().Page.reload(),
    "reload!": () => page().Page.reload({ ignoreCache: true }),
    offline: () => network("offline"),
    online: () => network("online"),
    throttle: network,
    cache: (mode: string) => {
      if (!["on", "off"].includes(mode)) throw Error("Use cache on|off");
      return page().Network.setCacheDisabled({ cacheDisabled: mode === "off" });
    },
    dark: () => scheme("dark"),
    light: () => scheme("light"),
    auto: () => scheme(""),
    media: (mode: string) => {
      if (!["print", "screen", "reset", "reduced-motion", "high-contrast"].includes(mode))
        throw Error("Unknown media mode");
      const features =
        mode === "reduced-motion"
          ? [{ name: "prefers-reduced-motion", value: "reduce" }]
          : mode === "high-contrast"
            ? [{ name: "prefers-contrast", value: "more" }]
            : [];
      return page().Emulation.setEmulatedMedia({ media: features.length || mode === "reset" ? "" : mode, features });
    },
    cpu: (value: string) => {
      const rate = Number(value);
      if (!(rate >= 1 && rate <= 100)) throw Error("Use cpu 1–100");
      return page().Emulation.setCPUThrottlingRate({ rate });
    },
    viewport: (value: string) => {
      if (value === "reset") return page().Emulation.clearDeviceMetricsOverride();
      const presets = new Map([
        ["mobile", "390x844"],
        ["tablet", "820x1180"],
        ["desktop", "1440x900"],
      ]);
      const match = /^(\d{1,4})x(\d{1,4})$/.exec(presets.get(value) ?? value);
      if (!match || !Number(match[1]) || !Number(match[2]))
        throw Error("Use viewport 390x844, mobile, tablet, desktop or reset");
      return page().Emulation.setDeviceMetricsOverride({
        width: Number(match[1]),
        height: Number(match[2]),
        deviceScaleFactor: 1,
        mobile: value === "mobile" || value === "tablet",
      });
    },
    screenshot: async (mode: string) => {
      const { Page } = page();
      const size = mode === "full" ? (await Page.getLayoutMetrics()).cssContentSize : undefined;
      const { data } = await Page.captureScreenshot(
        size ? { captureBeyondViewport: true, clip: { ...size, scale: 1 } } : {},
      );
      const path = `screenshot-${Date.now()}.png`;
      await Bun.write(path, Buffer.from(data, "base64"));
      report(`Saved ${path}`);
    },
  };
}
