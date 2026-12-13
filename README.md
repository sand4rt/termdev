# webdevtools

A Bun + TypeScript **Chrome DevTools Protocol (CDP)** client with a terminal UI ([OpenTUI](https://github.com/anomalyco/opentui) + Solid) for:

- **Logs**: console output + exceptions (supports selecting each line and expanding objects)
- **Network**: request list with expandable request/response details (JSON responses are automatically formatted)
- **Eval**: run JavaScript in the attached page from the terminal
<img width="1364" height="580" alt="screenshot-20251226-132300" src="https://github.com/user-attachments/assets/7838a271-f59c-42d5-b03e-9d862a2de0c6" />


## Prerequisites

- Google Chrome (or Chromium-based browser)

## Start Chrome with CDP enabled (macOS)

Quit any running Chrome first (Cmd+Q), then run:

```bash
open -na "Google Chrome" --args \
  --remote-debugging-port=9222 \
  --user-data-dir=/tmp/chrome-cdp
```

Verify CDP is reachable:

```bash
curl http://127.0.0.1:9222/json/version
```

## Example

https://github.com/user-attachments/assets/6b8df7be-1860-438f-baff-72f5377ee7ba

## Install

```bash
npm install -g @taotao7/webdevtools

# or develop locally
bun install
```

### Nix / Home Manager

```nix
# flake.nix
inputs.webdevtools.url = "github:taotao7/termdev";

# home-manager config
imports = [ inputs.webdevtools.homeManagerModules.default ];

programs.webdevtools = {
  enable = true;
  host = "127.0.0.1";
  port = 9222;
  target = "localhost:3000"; # optional auto-attach
  network = false;
  poll = 2000;               # ms, 0 disables
};
```

This writes `~/.config/webdevtools/config.json`. You can also run it directly with `nix run github:taotao7/termdev`.

## Config file

webdevtools reads defaults from `$XDG_CONFIG_HOME/webdevtools/config.json` (you can set a different path with `$WEBDEVTOOLS_CONFIG`). CLI flags override it.

```json
{ "host": "127.0.0.1", "port": 9222, "target": "example.com", "network": false, "poll": 2000 }
```

The look and data limits can be overridden too (every key is optional):

```json
{
  "icons": { "logo": ">", "connected": "●", "disconnected": "○" },
  "targetIcons": { "page": "P", "service_worker": "S" },
  "siteIcons": [
    { "domains": ["github.com", "*.github.io"], "glyph": "", "color": "#e6edf3", "priority": 2 },
    { "domains": ["*"], "glyph": "󰖟" }
  ],
  "colors": { "green": "#a6e3a1", "gray": "#6c7086", "cursorLine": "#313244" },
  "headerGradient": ["#89b4fa", "#cba6f7"],
  "limits": { "logMaxLines": 5000, "netMaxItems": 1500, "propertyLimit": 80, "headerLimit": 120, "bodyLineLimit": 300 }
}
```

Icon and color names are listed in `src/theme.ts`; the default colors match the `github_dark_dimmed` Neovim theme, and `cursorLine` is the background of the selected row and `border` is the sidebar separator. The `html*` colors (`htmlTag`, `htmlAttr`, `htmlValue`, `htmlPunct`, `htmlText`, `htmlComment`, `htmlKeyword`) control syntax highlighting in the Elements panel, and the `css*` colors (`cssSelector`, `cssClass`, `cssProperty`, `cssValue`, `cssUnit`, `cssAtRule`, `cssString`, `cssFunction`, `cssComment`, `cssPunct`) highlight `<style>` contents and `style="..."` attributes there. In Home Manager they are `programs.webdevtools.icons`, `targetIcons`, `siteIcons`, `colors`, `headerGradient` and `limits.*`.

`siteIcons` gives page, iframe and webview targets an icon based on the host of their URL. A domain can be an exact host, `*.suffix` (the suffix and its subdomains), or `*` (any URL). When several entries match, the highest `priority` wins, then the most specific domain. Targets with no match use `targetIcons`. The entries have the same shape as Glyphbook's `icons.websites`, so in Home Manager you can pass them straight through:

```nix
programs.webdevtools.siteIcons = map (i: { inherit (i) domains glyph color priority; }) config.glyphbook.icons.websites;
```

### Keybinds

```json
{ "keybinds": { "leader": "space", "toggleSidebar": "<leader>e" } }
```

Keys look like `e`, `E` (shift), `ctrl+x`, `alt+e`, `space`. Prefix with `<leader>` to make it a leader sequence. In Home Manager: `programs.webdevtools.keybinds.*`.

## Plugins

Plugins add panels (tabs), sidebar views, footer status items and dialogs, and can run code inside the inspected page. Logs, Network, Elements and Application are built with the same API.

List plugin modules in the config file (relative paths are resolved against the config file's directory), or pass `--plugin <path>` (repeatable):

```json
{ "plugins": ["./plugins/react-inspector/plugin.ts"] }
```

A plugin is a `.ts`/`.tsx` file with a default export. Views are [OpenTUI](https://github.com/anomalyco/opentui) + Solid JSX; imports of `solid-js`, `@opentui/*` and `webdevtools/plugin` resolve to webdevtools' own copies at runtime, so there is no build step:

```tsx
import { createSignal } from "solid-js";
import { definePlugin } from "webdevtools/plugin";

export default definePlugin({
  id: "hello",
  apiVersion: 1,
  activate(host) {
    const [count, setCount] = createSignal(0);
    host.panels.register({
      id: "main",
      title: "Hello",
      key: "h",
      view: () => <text>Hello from a plugin: {count()}</text>,
      onKey: (_key, input) => input === "+" && (setCount((c) => c + 1), true),
    });
  },
});
```

What `host` offers (types: [`src/plugins/api.ts`](src/plugins/api.ts)):

| API | Use |
|---|---|
| `panels.register({ id, title, key?, view, onKey?, footer?, hints? })` | A tab with its own view and keys. `view` gets `height`, `columns`, `focused`. |
| `panels.tree({ id, title, emptyText? })` | A ready-made tree with selection, expand/collapse and a details pane: `setNodes`, `setDetails`, `setMessage`, `onSelect`. |
| `sidebar.register({ id, title, view })` | An extra sidebar view, reached with `<leader>s`; `q` returns to Targets. |
| `status.set(text)` | A short item in the footer. |
| `dialogs.open({ title, lines, actions })` | A modal; resolves with the chosen action or `null` on Esc. |
| `onTarget((target) => …)` | Runs on every attach. `target.on/send` (CDP), `target.signal` (aborted on detach/switch/disconnect), `target.onDocument` (new main-frame document), `target.reload()`. |
| `target.connectAgent(fn, { start: "document-start" })` | Runs `fn` inside the page (before the page's own scripts on later loads). The agent gets `api.emit(event, data)` and `api.handle(method, fn)`; the plugin gets `agent.on(event)` and `agent.request(method, params)`, which rejects if the document changed. |
| `log(text)`, `copy(text)` | Write to Logs, copy to the clipboard. |

Panel shortcut keys that are already taken (by the host or a built-in panel) are ignored; the panel is still reachable with `[` / `]`. A plugin that fails to load or throws is reported in Logs and does not affect the others.

Examples: [`examples/hello`](examples/hello/plugin.tsx) (panel, status item, dialog, sidebar) and [`examples/react-inspector`](examples/react-inspector/plugin.ts), a read-only React component tree with props. Attached to an already-running page it shows a snapshot; press `R` to reload the page for live updates.

## Test

```bash
bun run test
```

Each feature folder in `src/` has a `*.test.tsx` user journey (shared setup lives in `src/testing/harness.tsx`). Each one starts a headless Chromium with CDP, uses Playwright to act on local pages, and drives the real TUI with keystrokes, asserting only on what's visible on screen. Chromium is taken from `$CHROME_PATH`, then `chromium`/`google-chrome` on `PATH`, then Playwright's own download (`bunx playwright-core install chromium`).

## Build

This project uses Bun's bundler (with the OpenTUI Solid plugin) to create a single executable file:

```bash
bun run build
```

The bundled file is output to `bin/webdevtools.js`. OpenTUI uses Bun's FFI, so **Bun (>= 1.2) is required at runtime**, also for the globally installed CLI.

## Run

```bash
# After installation (uses bundled file)
webdevtools

# or inside this repo (development mode):
bun run webdevtools        # runs source directly (Solid JSX via bunfig.toml preload)
bun run dev            # watch mode

# Run the bundled file directly:
bun bin/webdevtools.js
```

Common options:

```bash
# auto attach by title/url substring (or numeric index)
webdevtools --target "example.com"

# change port
webdevtools --port 9333

# auto refresh targets every N ms (0 disables)
webdevtools --poll 1000

# include extra websocket frame logs
webdevtools --network
```

## UI controls

### Focus

- `Tab`: toggle focus between **Targets** (left) and **Right panel** (Logs/Network)
- `Space e` (`<leader>e`): show/hide the Targets sidebar

### Targets (left)

- `j/k` or `↑/↓`: move selection
- `Enter`: attach to selected target

### Right panel tabs

- `l`: switch to **Logs**
- `n`: switch to **Network**
- `[` / `]`: switch tab

### Logs / Network filter

- `/`: search/filter logs or network requests by substring (like Chrome DevTools)
- `Esc` / `Enter`: close search
- `Ctrl+U`: clear query

**Filter behavior**: Similar to Chrome DevTools, the filter matches against:
- **Logs**: log level (console.log, console.error, etc.), message text, and object previews
- **Network**: URL, HTTP method, and status code

### Logs / Network navigation

- `j/k` or `↑/↓`: move selection
- `PgUp/PgDn` or `Ctrl+U/Ctrl+D`: page up/down
- `y`: copy selected line to clipboard
- `z`: expand/collapse selected node (expand Response Body to view formatted JSON)
- `Z`: collapse the current region (closest expanded parent)
- `f`: follow tail (manually enable auto-scroll to latest entries)
- `c`: clear logs (in Logs tab) or clear network requests (in Network tab)

**Note**: New network requests are added to the list without automatically moving the cursor. Press `f` to enable auto-follow if you want to track new requests automatically.

### Eval (run JavaScript in the attached page)

- `:`: open input
- `Enter`: run
- `Esc`: cancel

### Quit

- `q` / `Esc` / `Ctrl+C`
