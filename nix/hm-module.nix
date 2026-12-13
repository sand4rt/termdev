self:
{
  config,
  lib,
  pkgs,
  ...
}:

let
  cfg = config.programs.termdev;
  json = pkgs.formats.json { };
in
{
  options.programs.termdev = {
    enable = lib.mkEnableOption "termdev, a terminal UI for the Chrome DevTools Protocol";

    package = lib.mkOption {
      type = lib.types.package;
      default = self.packages.${pkgs.stdenv.hostPlatform.system}.default;
      defaultText = lib.literalExpression "termdev.packages.\${system}.default";
      description = "The termdev package to install.";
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

    colors = lib.mkOption {
      type = lib.types.attrsOf lib.types.str;
      default = { };
      example = lib.literalExpression ''{ green = "#a6e3a1"; gray = "#6c7086"; }'';
      description = ''
        Override named colors. Keys: black, red, green, yellow, blue, magenta, cyan, white,
        gray, greenBright, yellowBright, cyanBright, magentaBright.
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
  };

  config = lib.mkIf cfg.enable {
    home.packages = [ cfg.package ];

    xdg.configFile."termdev/config.json".source = json.generate "termdev-config.json" (
      {
        inherit (cfg)
          host
          port
          network
          poll
          ;
      }
      // lib.optionalAttrs (cfg.target != null) { inherit (cfg) target; }
      // lib.optionalAttrs (cfg.icons != { }) { inherit (cfg) icons; }
      // lib.optionalAttrs (cfg.targetIcons != { }) { inherit (cfg) targetIcons; }
      // lib.optionalAttrs (cfg.colors != { }) { inherit (cfg) colors; }
      // lib.optionalAttrs (cfg.headerGradient != null) { inherit (cfg) headerGradient; }
      // (
        let
          limits = lib.filterAttrs (_: v: v != null) cfg.limits;
        in
        lib.optionalAttrs (limits != { }) { inherit limits; }
      )
    );
  };
}
