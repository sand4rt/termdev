{
  lib,
  stdenvNoCC,
  bun,
  makeWrapper,
}:

let
  src = lib.fileset.toSource {
    root = ../.;
    fileset = lib.fileset.unions [
      ../package.json
      ../bun.lock
      ../bunfig.toml
      ../tsconfig.json
      ../build.ts
      ../index.ts
      ../bin/webdevtools.ts
      ../src
    ];
  };

  # OpenTUI ships platform-specific native packages, so the hash differs per system.
  nodeModulesHashes = {
    aarch64-linux = "sha256-/EbWNVinBt984/F4W+4SMmP1xSlJnIPnUQ/RfJr3yjo=";
    x86_64-linux = lib.fakeHash;
    aarch64-darwin = lib.fakeHash;
    x86_64-darwin = lib.fakeHash;
  };

  node_modules = stdenvNoCC.mkDerivation {
    pname = "webdevtools-node_modules";
    version = (lib.importJSON ../package.json).version;
    inherit src;
    nativeBuildInputs = [ bun ];
    dontConfigure = true;
    buildPhase = ''
      export HOME=$TMPDIR
      bun install --frozen-lockfile --no-progress --ignore-scripts
    '';
    installPhase = ''
      mkdir -p $out
      cp -R node_modules $out/
    '';
    dontFixup = true;
    outputHashMode = "recursive";
    outputHashAlgo = "sha256";
    outputHash = nodeModulesHashes.${stdenvNoCC.hostPlatform.system} or lib.fakeHash;
  };
in
stdenvNoCC.mkDerivation {
  pname = "webdevtools";
  inherit (node_modules) version;
  inherit src;

  nativeBuildInputs = [
    bun
    makeWrapper
  ];

  buildPhase = ''
    runHook preBuild
    export HOME=$TMPDIR
    cp -R ${node_modules}/node_modules .
    chmod -R u+w node_modules
    bun run build.ts
    runHook postBuild
  '';

  installPhase = ''
    runHook preInstall
    mkdir -p $out/lib/webdevtools $out/bin
    cp bin/webdevtools.js package.json $out/lib/webdevtools/
    cp -R node_modules $out/lib/webdevtools/
    makeWrapper ${lib.getExe bun} $out/bin/webdevtools \
      --add-flags $out/lib/webdevtools/webdevtools.js
    runHook postInstall
  '';

  meta = {
    description = "Terminal DevTools for Chrome DevTools Protocol (CDP)";
    homepage = "https://github.com/taotao7/termdev";
    license = lib.licenses.mit;
    mainProgram = "webdevtools";
    platforms = lib.attrNames nodeModulesHashes;
  };
}
