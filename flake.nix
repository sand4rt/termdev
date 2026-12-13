{
  description = "termdev - Terminal DevTools for Chrome DevTools Protocol (CDP)";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";

  outputs =
    { self, nixpkgs }:
    let
      systems = [
        "x86_64-linux"
        "aarch64-linux"
        "x86_64-darwin"
        "aarch64-darwin"
      ];
      forAllSystems = f: nixpkgs.lib.genAttrs systems (system: f nixpkgs.legacyPackages.${system});
    in
    {
      packages = forAllSystems (pkgs: rec {
        termdev = pkgs.callPackage ./nix/package.nix { };
        default = termdev;
      });

      homeManagerModules = rec {
        termdev = import ./nix/hm-module.nix self;
        default = termdev;
      };
    };
}
