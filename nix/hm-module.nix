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
    );
  };
}
