# termdev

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
npm install -g @taotao7/termdev

# or develop locally
bun install
```

### Nix / Home Manager

```nix
# flake.nix
inputs.termdev.url = "github:taotao7/termdev";

# home-manager config
imports = [ inputs.termdev.homeManagerModules.default ];

programs.termdev = {
  enable = true;
  host = "127.0.0.1";
  port = 9222;
  target = "localhost:3000"; # optional auto-attach
  network = false;
  poll = 2000;               # ms, 0 disables
};
```

This writes `~/.config/termdev/config.json`. You can also run it directly with `nix run github:taotao7/termdev`.

## Config file

termdev reads defaults from `$XDG_CONFIG_HOME/termdev/config.json` (you can set a different path with `$TERMDEV_CONFIG`). CLI flags override it.

```json
{ "host": "127.0.0.1", "port": 9222, "target": "example.com", "network": false, "poll": 2000 }
```

The look and data limits can be overridden too (every key is optional):

```json
{
  "icons": { "logo": ">", "connected": "●", "disconnected": "○" },
  "targetIcons": { "page": "P", "service_worker": "S" },
  "colors": { "green": "#a6e3a1", "gray": "#6c7086" },
  "headerGradient": ["#89b4fa", "#cba6f7"],
  "limits": { "logMaxLines": 5000, "netMaxItems": 1500, "propertyLimit": 80, "headerLimit": 120, "bodyLineLimit": 300 }
}
```

Icon and color names are listed in `src/utils/constants.ts`. In Home Manager they are `programs.termdev.icons`, `targetIcons`, `colors`, `headerGradient` and `limits.*`.

## Build

This project uses Bun's bundler (with the OpenTUI Solid plugin) to create a single executable file:

```bash
bun run build
```

The bundled file is output to `bin/termdev.js`. OpenTUI uses Bun's FFI, so **Bun (>= 1.2) is required at runtime**, also for the globally installed CLI.

## Run

```bash
# After installation (uses bundled file)
termdev

# or inside this repo (development mode):
bun run termdev        # runs source directly (Solid JSX via bunfig.toml preload)
bun run dev            # watch mode

# Run the bundled file directly:
bun bin/termdev.js
```

Common options:

```bash
# auto attach by title/url substring (or numeric index)
termdev --target "example.com"

# change port
termdev --port 9333

# auto refresh targets every N ms (0 disables)
termdev --poll 1000

# include extra websocket frame logs
termdev --network
```

## UI controls

### Focus

- `Tab`: toggle focus between **Targets** (left) and **Right panel** (Logs/Network)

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
