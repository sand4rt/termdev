self:
{
  config,
  lib,
  pkgs,
  ...
}:

let
  cfg = config.programs.webdevtools;
  json = pkgs.formats.json { };
in
{
  options.programs.webdevtools = {
    enable = lib.mkEnableOption "webdevtools, a terminal UI for the Chrome DevTools Protocol";

    package = lib.mkOption {
      type = lib.types.package;
      default = self.packages.${pkgs.stdenv.hostPlatform.system}.default;
      defaultText = lib.literalExpression "webdevtools.packages.\${system}.default";
      description = "The webdevtools package to install.";
    };

    host = lib.mkOption {
      type = lib.types.str;
      default = "127.0.0.1";
      description = "Chrome remote debugging host.";
    };

    port = lib.mkOption {
      type = lib.types.port;
      default = 9222;
      description = "Chrome remote debugging port.";
    };

    target = lib.mkOption {
      type = lib.types.nullOr lib.types.str;
      default = null;
      example = "localhost:3000";
      description = "Auto-attach to the first target whose title/url contains this string (or a numeric index).";
    };

    network = lib.mkOption {
      type = lib.types.bool;
      default = false;
      description = "Also show extra Network/WebSocket events in the logs.";
    };

    poll = lib.mkOption {
      type = lib.types.ints.unsigned;
      default = 2000;
      description = "Refresh the target list every N milliseconds (0 disables).";
    };

    plugins = lib.mkOption {
      type = lib.types.listOf lib.types.str;
      default = [ ];
      example = [ "~/src/webdevtools-react/plugin.ts" ];
      description = "Plugin module paths to load. Relative paths are resolved against the config file's directory.";
    };

    icons = lib.mkOption {
      type = lib.types.attrsOf lib.types.str;
      default = { };
      example = lib.literalExpression ''{ logo = ">"; connected = "●"; disconnected = "○"; }'';
      description = ''
        Override UI icons (Nerd Font glyphs by default). Keys: logo, connected, disconnected,
        bullet, expand, collapse, star, page, file, gear, window, mobile, worker, link, plug,
        search, zap, list, network, code, check, error, warning, info.
      '';
    };

    targetIcons = lib.mkOption {
      type = lib.types.attrsOf lib.types.str;
      default = { };
      example = lib.literalExpression ''{ page = "P"; service_worker = "S"; }'';
      description = ''
        Override icons per CDP target type. Keys: page, background_page, service_worker,
        iframe, webview, worker, shared_worker, other.
      '';
    };

    siteIcons = lib.mkOption {
      type = lib.types.listOf (
        lib.types.submodule {
          options = {
            domains = lib.mkOption {
              type = lib.types.nonEmptyListOf lib.types.str;
              example = [
                "github.com"
                "*.github.io"
              ];
              description = "Exact hosts, `*.suffix` (the suffix and its subdomains), or `*` (any URL).";
            };
            glyph = lib.mkOption {
              type = lib.types.str;
              description = "Icon shown for matching targets.";
            };
            color = lib.mkOption {
              type = lib.types.nullOr lib.types.str;
              default = null;
              description = "Icon color (`#rrggbb`). `null` uses the row color.";
            };
            priority = lib.mkOption {
              type = lib.types.int;
              default = 0;
              description = "Higher wins when several entries match; ties go to the most specific domain.";
            };
          };
        }
      );
      default = [ ];
      example = lib.literalExpression ''[ { domains = [ "github.com" ]; glyph = ""; color = "#e6edf3"; } ]'';
      description = ''
        Per-site icons for page, iframe and webview targets, matched against the target URL's host.
        Same shape as Glyphbook's `icons.websites`. Unmatched targets fall back to `targetIcons`.
      '';
    };

    colors = lib.mkOption {
      type = lib.types.attrsOf lib.types.str;
      default = { };
      example = lib.literalExpression ''{ green = "#a6e3a1"; gray = "#6c7086"; }'';
      description = ''
        Override named colors. Keys: black, red, green, yellow, blue, magenta, cyan, white,
        gray, greenBright, yellowBright, cyanBright, magentaBright, cursorLine (selected row background), border (sidebar separator),
        htmlTag, htmlAttr, htmlValue, htmlPunct, htmlText, htmlComment, htmlKeyword (Elements HTML highlighting),
        cssSelector, cssClass, cssProperty, cssValue, cssUnit, cssAtRule, cssString, cssFunction, cssComment, cssPunct (Elements CSS highlighting).
      '';
    };

    headerGradient = lib.mkOption {
      type = lib.types.nullOr (lib.types.nonEmptyListOf lib.types.str);
      default = null;
      example = [
        "#89b4fa"
        "#cba6f7"
      ];
      description = "Colors of the header title gradient. `null` keeps the default.";
    };

    limits = lib.mkOption {
      type = lib.types.submodule {
        options = lib.genAttrs [ "logMaxLines" "netMaxItems" "propertyLimit" "headerLimit" "bodyLineLimit" ] (
          name:
          lib.mkOption {
            type = lib.types.nullOr lib.types.ints.positive;
            default = null;
            description = "Override the `${name}` limit. `null` keeps the default.";
          }
        );
      };
      default = { };
      description = ''
        Data limits: logMaxLines (5000), netMaxItems (1500), propertyLimit (80),
        headerLimit (120), bodyLineLimit (300).
      '';
    };

    keybinds = lib.mkOption {
      type = lib.types.submodule {
        options = {
          leader = lib.mkOption {
            type = lib.types.nullOr lib.types.str;
            default = null;
            example = "ctrl+x";
            description = "Leader key (default `space`). `null` keeps the default.";
          };
          toggleSidebar = lib.mkOption {
            type = lib.types.nullOr lib.types.str;
            default = null;
            example = "ctrl+b";
            description = "Toggle the targets sidebar (default `<leader>e`). `null` keeps the default.";
          };
          cycleSidebar = lib.mkOption {
            type = lib.types.nullOr lib.types.str;
            default = null;
            example = "ctrl+s";
            description = "Switch to the next sidebar view, e.g. one added by a plugin (default `<leader>s`). `null` keeps the default.";
          };
          focusLeft = lib.mkOption {
            type = lib.types.nullOr lib.types.str;
            default = null;
            example = "alt+h";
            description = "Focus the sidebar (default `ctrl+h`). `null` keeps the default.";
          };
          focusRight = lib.mkOption {
            type = lib.types.nullOr lib.types.str;
            default = null;
            example = "alt+l";
            description = "Focus the main panel (default `ctrl+l`). `null` keeps the default.";
          };
        };
      };
      default = { };
      description = "Keybindings. Keys look like `e`, `ctrl+x`, `alt+e`, `space`, or `<leader>e`.";
    };
  };

  config = lib.mkIf cfg.enable {
    home.packages = [ cfg.package ];

    xdg.configFile."webdevtools/config.json".source = json.generate "webdevtools-config.json" (
      {
        inherit (cfg)
          host
          port
          network
          poll
          ;
      }
      // lib.optionalAttrs (cfg.target != null) { inherit (cfg) target; }
      // lib.optionalAttrs (cfg.plugins != [ ]) { inherit (cfg) plugins; }
      // lib.optionalAttrs (cfg.icons != { }) { inherit (cfg) icons; }
      // lib.optionalAttrs (cfg.targetIcons != { }) { inherit (cfg) targetIcons; }
      // lib.optionalAttrs (cfg.siteIcons != [ ]) {
        siteIcons = map (i: lib.filterAttrs (_: v: v != null) i) cfg.siteIcons;
      }
      // lib.optionalAttrs (cfg.colors != { }) { inherit (cfg) colors; }
      // lib.optionalAttrs (cfg.headerGradient != null) { inherit (cfg) headerGradient; }
      // (
        let
          limits = lib.filterAttrs (_: v: v != null) cfg.limits;
        in
        lib.optionalAttrs (limits != { }) { inherit limits; }
      )
      // (
        let
          keybinds = lib.filterAttrs (_: v: v != null) cfg.keybinds;
        in
        lib.optionalAttrs (keybinds != { }) { inherit keybinds; }
      )
    );
  };
}
