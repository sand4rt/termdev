import { build } from "bun";
import solidPlugin from "@opentui/solid/bun-plugin";
import { writeFile, chmod, readFile } from "fs/promises";

// OpenTUI relies on Bun's FFI, so the executable targets Bun.
// Solid JSX is compiled ahead of time by the plugin, so no preload is needed at runtime.
const binResult = await build({
  entrypoints: ["./bin/webdevtools.ts"],
  outdir: "./bin",
  target: "bun",
  format: "esm",
  minify: false,
  sourcemap: "external",
  plugins: [solidPlugin],
  // Keep dependencies external - they will be resolved at runtime.
  // solid-js is bundled so the plugin can pin its client (reactive) build.
  external: ["chrome-remote-interface", "@opentui/core"],
});

if (!binResult.success) {
  console.error("Build failed:");
  for (const log of binResult.logs) {
    console.error(log);
  }
  process.exit(1);
}

const outputFile = binResult.outputs.find((o) => o.kind === "entry-point")?.path;
if (outputFile) {
  let content = await readFile(outputFile, "utf-8");
  const shebang = "#!/usr/bin/env bun";
  if (content.startsWith("#!")) {
    const lines = content.split("\n");
    lines[0] = shebang;
    content = lines.join("\n");
  } else {
    content = `${shebang}\n${content}`;
  }
  await writeFile(outputFile, content);
  await chmod(outputFile, 0o755);
}

console.log("Build completed successfully!");
console.log("Output files:");
for (const output of binResult.outputs) {
  console.log(`  - ${output.path}`);
}
