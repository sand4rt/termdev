import { expect, test } from "bun:test";

import { parseCli } from "./cli.ts";
import { configPath, parseConfig, parseUiConfig } from "./config.ts";

test("parseConfig maps keys", () => {
  expect(parseConfig({ host: "h", port: 1, target: "x", network: true, poll: 0 })).toEqual({
    host: "h",
    port: 1,
    targetQuery: "x",
    network: true,
    pollMs: 0,
  });
});

test("parseConfig rejects bad types", () => {
  expect(() => parseConfig({ port: "9222" })).toThrow();
  expect(() => parseConfig([])).toThrow();
});

test("CLI flags override config", () => {
  const opts = parseCli(["--port", "9333"], { port: 1234, host: "h" });
  expect(opts.port).toBe(9333);
  expect(opts.host).toBe("h");
});

test("configPath respects env", () => {
  expect(configPath({ TERMDEV_CONFIG: "/a.json" })).toBe("/a.json");
  expect(configPath({ XDG_CONFIG_HOME: "/x" })).toBe("/x/termdev/config.json");
});

test("parseUiConfig reads icons/colors/gradient/limits", () => {
  const ui = parseUiConfig({
    icons: { logo: "T" },
    targetIcons: { page: "P" },
    colors: { red: "#ff0000" },
    headerGradient: ["#000000", "#ffffff"],
    limits: { logMaxLines: 10 },
  });
  expect(ui.icons.logo).toBe("T");
  expect(ui.targetIcons.page).toBe("P");
  expect(ui.colors.red).toBe("#ff0000");
  expect(ui.headerGradient).toEqual(["#000000", "#ffffff"]);
  expect(ui.limits.logMaxLines).toBe(10);
});

test("parseUiConfig rejects bad values", () => {
  expect(() => parseUiConfig({ icons: { logo: 1 } })).toThrow();
  expect(() => parseUiConfig({ headerGradient: [] })).toThrow();
  expect(() => parseUiConfig({ limits: { nope: 1 } })).toThrow();
  expect(() => parseUiConfig({ limits: { logMaxLines: -1 } })).toThrow();
});
