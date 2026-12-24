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

Icon and color names are listed in `src/theme.ts`; the default colors match the `github_dark_dimmed` Neovim theme, and `cursorLine` is the background of the selected row and `border` is the sidebar separator. The `html*` colors (`htmlTag`, `htmlAttr`, `htmlValue`, `htmlPunct`, `htmlText`, `htmlComment`, `htmlKeyword`) control syntax highlighting in the Elements panel, and the `css*` colors (`cssSelector`, `cssClass`, `cssProperty`, `cssValue`, `cssUnit`, `cssAtRule`, `cssString`, `cssFunction`, `cssComment`, `cssPunct`) highlight `<style>` contents, `style="..."` attributes and the Styles pane there. In Home Manager they are `programs.webdevtools.icons`, `targetIcons`, `siteIcons`, `colors`, `headerGradient` and `limits.*`.

`siteIcons` gives page, iframe and webview targets an icon based on the host of their URL. A domain can be an exact host, `*.suffix` (the suffix and its subdomains), or `*` (any URL). When several entries match, the highest `priority` wins, then the most specific domain. Targets with no match use `targetIcons`. The entries have the same shape as Glyphbook's `icons.websites`, so in Home Manager you can pass them straight through:

```nix
programs.webdevtools.siteIcons = map (i: { inherit (i) domains glyph color priority; }) config.glyphbook.icons.websites;
```

### Keybinds

```json
{ "keybinds": { "leader": "space", "toggleSidebar": "<leader>t" } }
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

### Command line and navigation

`:` or `Space c` opens the command line. Type a command or JavaScript. Use
`eval <expression>` when JavaScript collides with a command name. Up/down recall
session history. Tab/Shift-Tab cycle completions; Enter accepts a completion,
then Enter runs the command. `Space f` searches browser tabs and loaded rows in
Logs, Network, Elements and Application. Enter jumps to the highlighted match.

- `gg`, `G`, `12G`, `5j`, `5k`: first, last, numbered row and counted movement.
- `ma`, `'a`: mark and return to a row. Marks are local to the attached target.
- `Ctrl-o` / `Ctrl-i`: back/forward through panel and picker jumps (some terminals send Tab for Ctrl-i).
- `:logs`, `:network`, `:elements`, `:application`, `:performance`: switch panels.
- `:reload`, `:reload!`, `:cache off|on`, `:offline`, `:throttle slow-3g`, `:online`.
- `:viewport mobile|tablet|desktop|390x844|reset`, `:cpu 4` (`1` resets), `:dark`, `:light`, `:auto`,
  `:media print|screen|reduced-motion|high-contrast|reset`, `:screenshot [full]` (PNG in the working directory).

Panel commands are available when that panel is selected:

| Panel | Commands |
| --- | --- |
| Logs (`Space l`) | `:filter text`, `:clear`, `:quickfix`, `:scratch [expression]` |
| Network (`Space n`) | JSON bodies open as a tree. WebSockets list their messages under **Messages**. `:diff` (once to mark, once on another request) compares two requests. `:har export file.har` / `:har import file.har`. `:waterfall`, `:url`, `:curl`, `:response`, `:resend`, `:filter method:post status:>=400 type:fetch domain:example.org duration>100 size>256` (milliseconds and bytes; empty filter resets) |
| Elements (`Space e`) | `:class add\|remove\|toggle name...`, `:inspect selector`, `:focus`, `:scroll`, `:force hover` / `:force reset`, `:edit`. `:box`, `:computed [property]`, `:listeners`, `:accessibility` and `:changes` send details to Logs. |
| Styles (Tab in Elements) | Typing a declaration previews it on the page; `Esc` puts it back. The selected element's box model is drawn below the rules. `gd` on a rule opens its stylesheet in Neovim. `Ctrl-a`/`Ctrl-x` adjust a numeric value. `u`/`Ctrl-r` undo/redo while inspecting the same element. |
| Application (`Space a`) | `:set value` replaces the selected local/session storage key, cookie or IndexedDB record (JSON). `:add {json}` stores a record in the selected object store. Cookie values show as `••••••` until `:reveal`; `y` always copies the real value. |
| Performance (`Space m`) | Web Vitals (LCP, INP, CLS, FCP, TTFB) rated like web.dev, live metrics and 30-sample charts. `:profile` starts and stops a CPU profile and lists functions by self time. `:coverage` reloads, records, and on the second run lists unused bytes per script and stylesheet. `:watch document.title` adds a live expression; `:unwatch [expression]` removes one or all. Sampling runs while visible. |

### Neovim bridge

With `nvim/webdevtools.lua` loaded, webdevtools started anywhere (for example from a qutebrowser binding)
finds your running Neovim: `gd` picks the one whose working directory contains the file, other actions the
one used last. `gd` follows the source maps your dev server serves. You can also run `:WebDevTools [target]`
in Neovim. Alternatively set `WEBDEVTOOLS_NVIM` to `v:servername` and
`WEBDEVTOOLS_ROOT` to the project directory before launching the TUI.
`gd` opens a console call site, request initiator or React development source
when available. The resolver checks local project files and adjacent `.map` files.
`Space b` toggles a breakpoint there. `Space d` (`:debug`) requests a DAP attach
to the current tab URL. `:DebugAttach [url]` in Neovim uses localhost:9222.

`:'<,'>WebDevToolsRun` (or `:WebDevToolsRun` for the whole buffer) runs the lines in the attached page
and echoes the result in Neovim.

`:break click` (also `submit`, `keydown`, `input`), `:break fetch [url part]` and `:break dom` (the element
selected in Elements) pause the page right there. The pause shows up in Logs with its location, so `gd` opens it in
Neovim. `:continue` resumes and `:unbreak` removes them all.

`:quickfix` exports the latest resolvable browser errors to quickfix and diagnostics.
`:scratch`, `:edit` and `:resend` open one-shot Neovim drafts. Write to run JavaScript,
replace outer HTML or send the edited same-origin request without credentials.
Close without saving to cancel. `:curl` includes the request body and selected content headers.

### Focus

- `Ctrl-h` / `Ctrl-l`: focus the sidebar / main panel
- `Space t` (`<leader>t`): show/hide the Targets sidebar

### Targets (left)

- `j/k` or `↑/↓`: move selection
- `Enter`: attach to selected target

### Right panel tabs

- `Space l` / `Space n` / `Space e` / `Space a` / `Space m`: Logs, Network, Elements, Application, Performance
- `gt` / `gT` or `]` / `[`: next / previous tab
- Pressing `Space` or `g` lists what can follow

### Vim

- `/text` Enter: jump to the next row containing text; `n` / `N`: next / previous match
- `h` / `l`: collapse / expand the selected row outside Elements
- In the Elements tree, `h` / `l` move by character, `j` / `k` by row, `w` / `b` by word and `e` to the end of a word. Counts work (`3w`, `2j`). `0` / `$` jump to the start / end of the row.
- `cw` changes from the cursor to the end of a word in a tag, attribute name, value or text node. Type the replacement directly in the tree, then `Esc` or `Enter` to apply, `Ctrl-u` to cancel. For example, on `<div class="old card">`, type `04wcwnew` then `Esc` to replace `old` with `new`.
- `ciw` replaces the entire word even from the middle. `ciq` (also `ci"` or `ci'`) replaces the quoted attribute value, keeping the quotes. `cit` replaces all HTML inside the selected tag, including nested elements. On a text row, `cit` targets its enclosing element.
- `Ctrl-w h/j/k/l` moves focus between adjacent panes. `Ctrl-w w` or `Tab` switches between the DOM and Styles.
- `V`: visual selection; move with `j`/`k`/counts, `y` copies the rows, `Esc` cancels
- `yy`: copy, `dd`: delete (storage items, CSS declarations), `cc`: change (HTML elements, CSS declarations)
- In Elements, `cc` (or `:edit`) opens the selected element's full outer HTML in the [Neovim bridge](#neovim-bridge). Use Vim motions and edits, then `:w` to update the live page or `:q!` to discard. If the page changed the element meanwhile, reopen it to edit the latest HTML. `Enter` still expands or collapses the tree.
- `.`: repeat the last change (`Ctrl-a`/`Ctrl-x`, `t`, `x`, `dd`)

### Logs / Network filter

- `F`: filter logs or network requests by substring (like Chrome DevTools)
- `Esc` / `Enter`: close search
- `Ctrl+U`: clear query

**Filter behavior**: Similar to Chrome DevTools, the filter matches against:
- **Logs**: log level (console.log, console.error, etc.), message text, and object previews
- **Network**: URL, HTTP method, and status code

### Logs / Network navigation

- `j/k` or `↑/↓`: move selection
- `PgUp/PgDn`: page up/down; `Ctrl+U/Ctrl+D`: half-page up/down
- `yy`: copy selected line to clipboard
- `z` or `h`/`l`: expand/collapse selected node (expand Response Body to view formatted JSON)
- `Z`: collapse the current region (closest expanded parent)
- `f`: follow tail (manually enable auto-scroll to latest entries)
- `:clear`: clear logs

**Note**: New network requests are added to the list without automatically moving the cursor. Press `f` to enable auto-follow if you want to track new requests automatically.

### Eval (run JavaScript in the attached page)

- `:`: open input
- `Enter`: run
- `Esc`: cancel
- `Tab`: complete a page property (`document.ti` → `document.title`)
- `↑` / `↓`: history, kept across restarts in `$XDG_STATE_HOME/webdevtools/history.jsonl`
- An unfinished block (`for (…) {`) keeps the line open; Enter adds lines until the brackets close
- `$req`, `$res` and `$json` are the request, response and parsed JSON body selected in Network

### Quit

- `q` / `Esc` / `Ctrl+C`
