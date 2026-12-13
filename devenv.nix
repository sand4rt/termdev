{ pkgs, ... }:

let
  launch = ''
    cd "$DEVENV_ROOT"
    term="''${TERMINAL:-x-terminal-emulator}"
    if ! command -v "$term" >/dev/null 2>&1; then
      echo "No terminal found: set \$TERMINAL (e.g. kitty, alacritty, foot)" >&2
      exit 1
    fi
    extra=()
    [ "$(basename "$term")" = ghostty ] && extra+=(--gtk-single-instance=false)
    setsid "$term" "''${extra[@]}" -e ${pkgs.bun}/bin/bun "$@" >/dev/null 2>&1 &
  '';
in
{
  packages = [ pkgs.bun ];

  languages.typescript.enable = true;

  scripts = {
    dev.exec = ''
      set -- --watch ./index.ts "$@"
      ${launch}
    '';
    start.exec = ''
      set -- ./index.ts "$@"
      ${launch}
    '';
    build.exec = "bun run build.ts";
    test.exec = "bun test \"$@\"";
    typecheck.exec = "bunx tsc --noEmit";
  };

  tasks = {
    "webdevtools:start".exec = "start";
    "webdevtools:dev".exec = "dev";
    "webdevtools:build".exec = "build";
    "webdevtools:test".exec = "test";
    "webdevtools:typecheck".exec = "typecheck";
  };

  enterShell = ''
    bun install --frozen-lockfile >&2
    # devenv 2.x no longer sets DEVENV_TASKS, but overseer.nvim still reads it
    export DEVENV_TASKS="$(${pkgs.jq}/bin/jq -c '[.[] | select(.name | startswith("webdevtools:"))]' "$DEVENV_TASK_FILE")"
  '';
}
