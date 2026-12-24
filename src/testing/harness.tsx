import { chmod, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RGBA } from "@opentui/core";
import { COLORS } from "../theme.ts";
import type { TestRendererSetup } from "@opentui/core/testing";
import { testRender } from "@opentui/solid";
import { chromium, type Browser, type Page } from "playwright-core";
import type { PluginSpec } from "../plugins/load.ts";

// The theme reads the user's config at import time; keep tests independent of it.
process.env.WEBDEVTOOLS_CONFIG = "/nonexistent/webdevtools-test-config.json";
const { App } = await import("../App.tsx");

const WIDTH = 160;
const HEIGHT = 40;

function chromePath(): string {
  return (
    process.env.CHROME_PATH ??
    Bun.which("chromium") ??
    Bun.which("chromium-browser") ??
    Bun.which("google-chrome") ??
    chromium.executablePath()
  );
}

async function readDevToolsPort(stderr: ReadableStream<Uint8Array>): Promise<number> {
  const decoder = new TextDecoder();
  let output = "";
  const timeout = setTimeout(() => void stderr.cancel(), 15_000);
  try {
    for await (const chunk of stderr) {
      output += decoder.decode(chunk, { stream: true });
      const match = output.match(/DevTools listening on ws:\/\/[^:]+:(\d+)\//);
      if (match) return Number(match[1]);
    }
  } finally {
    clearTimeout(timeout);
  }
  throw new Error(`Chromium did not open a remote debugging port:\n${output}`);
}

/** A real Chromium with CDP enabled, as the README asks users to start it. */
async function launchBrowser() {
  const profile = await mkdtemp(join(tmpdir(), "webdevtools-e2e-"));
  const proc = Bun.spawn(
    [
      chromePath(),
      "--headless=new",
      "--remote-debugging-port=0",
      `--user-data-dir=${profile}`,
      "--no-first-run",
      "--no-default-browser-check",
      "about:blank",
    ],
    { stdout: "ignore", stderr: "pipe" },
  );
  const port = await readDevToolsPort(proc.stderr);
  const browser: Browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  const close = async () => {
    // `chromium` may be a wrapper script, so ask the browser itself to quit.
    const cdp = await browser.newBrowserCDPSession();
    await cdp.send("Browser.close").catch(() => {});
    await proc.exited;
    await rm(profile, { recursive: true, force: true });
  };
  return { port, browser, close };
}

// Launched once per test process and shared by every test, like a worker-scoped fixture.
let sharedBrowser: ReturnType<typeof launchBrowser> | undefined;
const getBrowser = () => (sharedBrowser ??= launchBrowser());

/** Quits the shared browser; registered as a global afterAll in `setup.ts`. */
export async function closeBrowser() {
  const shared = sharedBrowser;
  sharedBrowser = undefined;
  if (shared) await (await shared).close();
}

// Fixtures: create them with `await using` so they are torn down when the test ends.

/** Fixture: local pages for the browser to load. */
/** Fixture: a local site. `echo` is a path that accepts WebSockets and answers every message with "echo: …". */
export function serveSite(routes: Record<string, () => Response>, { echo }: { echo?: string } = {}) {
  const server = Bun.serve({
    port: 0,
    websocket: { message: (ws, message) => void ws.send(`echo: ${message}`) },
    fetch(req, server) {
      if (echo && new URL(req.url).pathname === echo && server.upgrade(req)) return;
      const route = routes[new URL(req.url).pathname];
      return route ? route() : new Response("not found", { status: 404 });
    },
  });
  return {
    url: (path: string) => new URL(path, server.url).href,
    [Symbol.asyncDispose]: () => server.stop(true),
  };
}

/** Fixture: a new browser tab showing `url`. */
export async function openPage(url: string): Promise<Page & AsyncDisposable> {
  const { browser } = await getBrowser();
  const page = await browser.contexts()[0]!.newPage();
  await page.goto(url);
  return Object.assign(page, { [Symbol.asyncDispose]: () => page.close() });
}

/** Fixture: the webdevtools TUI attached to the shared browser, driven only through keys and the visible screen. */
export async function startTui(
  targetQuery?: string,
  { sidebar, plugins }: { sidebar?: boolean; plugins?: PluginSpec[] } = {},
) {
  const { port } = await getBrowser();
  const setup: TestRendererSetup = await testRender(
    () => <App opts={{ host: "127.0.0.1", port, network: false, pollMs: 200, targetQuery, sidebar, plugins }} />,
    { width: WIDTH, height: HEIGHT, kittyKeyboard: true },
  );

  const screen = () => setup.captureCharFrame();

  /** Rows the user sees highlighted (cursorline background). */
  const cursorLine = RGBA.fromHex(COLORS.cursorLine);
  const cursor = RGBA.fromHex(COLORS.yellow);
  const highlighted = () =>
    setup
      .captureSpans()
      .lines.map((l) =>
        l.spans
          .filter((s) => s.bg.equals(cursorLine) || s.bg.equals(cursor))
          .map((s) => s.text)
          .join("")
          .trimEnd(),
      )
      .filter(Boolean);

  const waitUntil = async (what: string, ok: () => boolean, timeoutMs = 10_000) => {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      await setup.renderOnce();
      if (ok()) return;
      await Bun.sleep(20);
    }
    throw new Error(`Timed out waiting for ${what}. Screen:\n${screen()}`);
  };

  const tui = {
    screen,
    async see(text: string) {
      await waitUntil(`"${text}" on screen`, () => screen().includes(text));
    },
    async notSee(text: string) {
      await waitUntil(`"${text}" to disappear`, () => !screen().includes(text));
    },
    /** Assert the current selection without moving it. */
    async selected(text: string) {
      await waitUntil(`"${text}" to be selected`, () => highlighted().some((row) => row.includes(text)));
    },
    /** Moves the highlight down (j) until it lands on a row containing `text`. */
    async highlight(text: string, maxSteps = 40) {
      for (let i = 0; i < maxSteps; i++) {
        await setup.renderOnce();
        if (highlighted().some((row) => row.includes(text))) return;
        setup.mockInput.pressKey("j");
      }
      throw new Error(`Could not highlight "${text}". Screen:\n${screen()}`);
    },
    async type(text: string) {
      await setup.mockInput.typeText(text);
      await setup.renderOnce();
    },
    press(key: string, modifiers?: { ctrl?: boolean; shift?: boolean; meta?: boolean }) {
      setup.mockInput.pressKey(key, modifiers);
    },
    enter() {
      setup.mockInput.pressEnter();
    },
    /** Clicks the first on-screen occurrence of `text`. */
    async click(text: string) {
      await setup.renderOnce();
      const lines = screen().split("\n");
      const y = lines.findIndex((l) => l.includes(text));
      if (y < 0) throw new Error(`"${text}" is not on screen:\n${screen()}`);
      await setup.mockMouse.click(lines[y]!.indexOf(text), y);
      await setup.renderOnce();
    },
    escape() {
      setup.mockInput.pressEscape();
    },
    async eval(expression: string) {
      tui.press(":");
      await setup.renderOnce();
      await tui.type(expression);
      setup.mockInput.pressEnter();
    },
    [Symbol.asyncDispose]: () => setup.dispose(),
  };
  return tui;
}

export function html(title: string, body = "") {
  return () =>
    new Response(`<!doctype html><title>${title}</title><body>${body}</body>`, {
      headers: { "content-type": "text/html" },
    });
}

/** Fixture: captures what webdevtools copies, without touching the developer's real clipboard. */
export async function clipboard() {
  const dir = await mkdtemp(join(tmpdir(), "webdevtools-copy-"));
  const path = process.env.PATH;
  const tool = join(dir, process.platform === "darwin" ? "pbcopy" : "wl-copy");
  await Bun.write(tool, `#!/bin/sh\ncd "\${0%/*}" || exit 1\ncat > draft && mv draft clipboard\n`);
  await chmod(tool, 0o700);
  process.env.PATH = `${dir}:${path}`;
  const file = join(dir, "clipboard");
  return {
    /** Waits for the next copy and returns it. */
    async pasted() {
      const deadline = Date.now() + 3000;
      while (!(await Bun.file(file).exists()) && Date.now() < deadline) await Bun.sleep(10);
      const text = await Bun.file(file).text();
      await rm(file);
      return text;
    },
    async [Symbol.asyncDispose]() {
      process.env.PATH = path;
      await rm(dir, { recursive: true, force: true });
    },
  };
}
