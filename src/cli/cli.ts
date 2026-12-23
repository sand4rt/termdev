import { resolvePluginPath } from "../plugins/load.ts";

export type CliOptions = {
  host: string;
  port: number;
  targetQuery?: string;
  network: boolean;
  pollMs: number;
  sidebar: boolean;
  panel?: string;
  inspect?: { x: number; y: number };
  plugins: string[];
  help: boolean;
};

export const HELP_TEXT = `webdevtools (Bun + TS)

Usage:
  webdevtools [options]

  # or inside this repo:
  bun run webdevtools -- [options]

Options:
  --host <host>         Chrome remote debugging host (default: 127.0.0.1)
  --port <port>         Chrome remote debugging port (default: 9222)
  --target <query>      Auto-attach to first target whose title/url matches query
  --network             Also show basic Network events
  --poll <ms>           Auto refresh targets every N ms (default: 2000, 0 disables)
  --no-sidebar          Start with the Targets sidebar hidden
  --panel <name>        Panel to show after attaching (e.g. console, network, elements)
  --inspect <x>,<y>     Select the element at viewport CSS pixel x,y in Elements
  --plugin <path>       Load a plugin module (repeatable; adds to config "plugins")
  --help, -h            Show help

Config file:
  Defaults are read from $XDG_CONFIG_HOME/webdevtools/config.json
  (override the path with $WEBDEVTOOLS_CONFIG). CLI flags take precedence.
  Keys: host, port, target, network, poll, plugins

Chrome launch example:
  # macOS
  open -na "Google Chrome" --args --remote-debugging-port=9222 --user-data-dir=/tmp/chrome-cdp

  # Linux/Windows (conceptually)
  chrome --remote-debugging-port=9222 --user-data-dir=/tmp/chrome-cdp
`;

export function parseCli(argv: string[], defaults: Partial<CliOptions> = {}): CliOptions {
  const opts: CliOptions = {
    host: "127.0.0.1",
    port: 9222,
    network: false,
    pollMs: 2000,
    sidebar: true,
    help: false,
    ...defaults,
    plugins: [...(defaults.plugins ?? [])],
  };

  const args = [...argv];
  while (args.length > 0) {
    const cur = args.shift();
    if (!cur) break;

    if (cur === "--help" || cur === "-h") {
      opts.help = true;
      continue;
    }

    if (cur === "--network") {
      opts.network = true;
      continue;
    }

    if (cur === "--no-network") {
      opts.network = false;
      continue;
    }

    if (cur === "--poll") {
      const v = args.shift();
      if (!v) throw new Error("--poll requires a value");
      const ms = Number(v);
      if (!Number.isFinite(ms) || ms < 0) throw new Error(`Invalid --poll: ${v}`);
      opts.pollMs = ms;
      continue;
    }

    if (cur === "--no-sidebar") {
      opts.sidebar = false;
      continue;
    }

    if (cur === "--panel") {
      const v = args.shift();
      if (!v) throw new Error("--panel requires a value");
      opts.panel = v;
      continue;
    }

    if (cur === "--inspect") {
      const v = args.shift();
      if (!v) throw new Error("--inspect requires x,y");
      const [x, y] = v.split(",").map(Number);
      if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error(`Invalid --inspect: ${v}`);
      opts.inspect = { x: x!, y: y! };
      continue;
    }

    if (cur === "--no-poll") {
      opts.pollMs = 0;
      continue;
    }

    if (cur === "--host") {
      const v = args.shift();
      if (!v) throw new Error("--host requires a value");
      opts.host = v;
      continue;
    }

    if (cur === "--port") {
      const v = args.shift();
      if (!v) throw new Error("--port requires a value");
      const p = Number(v);
      if (!Number.isFinite(p) || p <= 0) throw new Error(`Invalid --port: ${v}`);
      opts.port = p;
      continue;
    }

    if (cur === "--plugin") {
      const v = args.shift();
      if (!v) throw new Error("--plugin requires a path");
      opts.plugins.push(resolvePluginPath(v, process.cwd()));
      continue;
    }

    if (cur === "--target") {
      const v = args.shift();
      if (!v) throw new Error("--target requires a value");
      opts.targetQuery = v;
      continue;
    }

    throw new Error(`Unknown argument: ${cur}`);
  }

  return opts;
}
