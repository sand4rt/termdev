import { SourceMap } from "node:module";
import { realpath, stat, mkdtemp, rm, watch } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve, dirname, sep } from "node:path";

export type Frame = { url: string; lineNumber?: number; columnNumber?: number };

/** One-shot editor buffer. The editor signals save/cancel after writing the full file. */
export async function edit(text: string, extension: string, signal: AbortSignal) {
  const dir = await mkdtemp(resolve(tmpdir(), "webdevtools-"));
  const path = resolve(dir, `draft.${extension}`);
  const events = watch(dir, { signal })[Symbol.asyncIterator]();
  try {
    await Bun.write(path, text);
    await editor("edit", { path });
    while (!signal.aborted) {
      const { done, value: event } = await events.next();
      if (done) return;
      if (event.filename === "cancel") return;
      if (event.filename === "save") return await Bun.file(path).text();
    }
  } finally {
    await events.return?.();
    await rm(dir, { recursive: true, force: true });
  }
}

export async function editor(action: string, data: unknown) {
  const server = process.env.WEBDEVTOOLS_NVIM || process.env.NVIM;
  if (!server) throw Error("Launch with :WebDevTools in Neovim or set WEBDEVTOOLS_NVIM");
  const payload = Buffer.from(JSON.stringify({ action, data })).toString("base64");
  if (payload.length > 120000) throw Error("Editor payload too large");
  const proc = Bun.spawn(
    ["nvim", "--server", server, "--remote-expr", `luaeval("WebDevToolsReceive(_A)", '${payload}')`],
    { stdout: "pipe", stderr: "pipe" },
  );
  const [out, err, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  if (code || out.trim() !== "ok") throw Error(err || out || "Editor bridge unavailable");
}

export async function source(frame?: Frame, text = "") {
  if (!frame?.url) throw Error("No source location");
  const root = await realpath(process.env.WEBDEVTOOLS_ROOT || process.cwd());
  const local = async (path: string) => {
    const file = await realpath(path);
    if (!file.startsWith(root + sep) || !(await stat(file)).isFile()) throw Error("Source outside project");
    return file;
  };
  const url = new URL(frame.url, "http://localhost");
  const path = decodeURIComponent(url.pathname).replace(/^\/@fs\//, "/");
  const filename = await local(path.startsWith(root + sep) ? path : resolve(root, "." + path));
  const line = frame.lineNumber ?? 0,
    column = frame.columnNumber ?? 0;
  try {
    const map = await local(filename + ".map");
    const entry = new SourceMap(await Bun.file(map).json()).findEntry(line, column);
    if ("originalSource" in entry && entry.generatedLine === line) {
      const original = await local(resolve(dirname(map), entry.originalSource));
      return { filename: original, lnum: entry.originalLine + 1, col: entry.originalColumn + 1, text };
    }
  } catch {
    /* Development servers often serve the original file directly. */
  }
  return { filename, lnum: line + 1, col: column + 1, text };
}
