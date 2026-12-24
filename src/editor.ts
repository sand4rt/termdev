import { SourceMap } from "node:module";
import { readdir, realpath, stat, mkdtemp, rm, watch } from "node:fs/promises";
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

type Editor = { server: string; root: string; focused: number };

async function ask(server: string, expression: string) {
  const proc = Bun.spawn(["nvim", "--server", server, "--remote-expr", expression], {
    stdout: "pipe",
    stderr: "pipe",
    timeout: 3000,
  });
  const [out, err, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  if (code) throw Error(err || "Neovim did not answer");
  return out.trim();
}

/** The Neovim that launched us, or else every running one with the bridge loaded, last focused first. */
async function editors(): Promise<Editor[]> {
  const launcher = process.env.WEBDEVTOOLS_NVIM || process.env.NVIM;
  if (launcher) return [{ server: launcher, root: process.env.WEBDEVTOOLS_ROOT || process.cwd(), focused: 0 }];
  const runtime = process.env.XDG_RUNTIME_DIR;
  const entries = runtime ? await readdir(runtime).catch(() => []) : [];
  const sockets = entries.filter((name) => /^nvim\..*\.0$/.test(name));
  const found = await Promise.all(
    sockets.map(async (name) => {
      const server = resolve(runtime!, name);
      try {
        const probe = `luaeval("WebDevToolsReceive and {vim.fn.getcwd(), vim.g.webdevtools_focus or 0} or {}")`;
        const [root, focused] = JSON.parse(await ask(server, `json_encode(${probe})`));
        return root ? { server, root: String(root), focused: Number(focused) } : null;
      } catch {
        return null; // A stale socket, or a Neovim waiting at a prompt.
      }
    }),
  );
  const list = found.filter((editor) => editor !== null).sort((a, b) => b.focused - a.focused);
  if (!list.length) throw Error("No running Neovim found");
  return list;
}

export async function editor(action: string, data: unknown, server?: string) {
  server ??= (await editors())[0]!.server;
  const payload = Buffer.from(JSON.stringify({ action, data })).toString("base64");
  if (payload.length > 120000) throw Error("Editor payload too large");
  const out = await ask(server, `luaeval("WebDevToolsReceive(_A)", '${payload}')`);
  if (out !== "ok") throw Error(out || "Editor bridge unavailable");
}

type SourceMapping = { map: ConstructorParameters<typeof SourceMap>[0]; base: URL };

/** The source map of the script the browser actually ran, inline or next to it. */
async function servedMap(url: URL): Promise<SourceMapping | undefined> {
  if (!/^https?:$/.test(url.protocol)) return;
  try {
    const get = async (from: URL) => {
      const response = await fetch(from, { signal: AbortSignal.timeout(3000) });
      if (!response.ok) throw Error(response.statusText);
      return response.text();
    };
    const reference = [...(await get(url)).matchAll(/^\/\/[#@] sourceMappingURL=(\S+)/gm)].at(-1)?.[1];
    if (!reference) return;
    if (reference.startsWith("data:")) return { map: JSON.parse(await (await fetch(reference)).text()), base: url };
    const location = new URL(reference, url);
    if (location.origin !== url.origin) return;
    return { map: JSON.parse(await get(location)), base: location };
  } catch {
    return; // Not served any more; a map on disk may still exist.
  }
}

/** Finds the project file behind a browser location, and the editor that has that project open. */
export async function source(frame?: Frame, text = "") {
  if (!frame?.url) throw Error("No source location");
  const url = new URL(frame.url, "http://localhost");
  const served = await servedMap(url);
  for (const { server, root } of await editors()) {
    try {
      return { item: await locate(await realpath(root), url, frame, served, text), server };
    } catch {
      /* Another project. */
    }
  }
  throw Error("Source is not part of an open project");
}

async function locate(root: string, url: URL, frame: Frame, served: SourceMapping | undefined, text: string) {
  const local = async (path: string) => {
    const file = await realpath(path);
    if (!file.startsWith(root + sep) || !(await stat(file)).isFile()) throw Error("Source outside project");
    return file;
  };
  const inProject = (url: URL) => {
    const path = decodeURIComponent(url.pathname).replace(/^\/@fs\//, "/");
    return local(path.startsWith(root + sep) ? path : resolve(root, "." + path));
  };
  const line = frame.lineNumber ?? 0,
    column = frame.columnNumber ?? 0;
  const original = async ({ map, base }: SourceMapping, find: (source: string) => Promise<string>) => {
    const entry = new SourceMap(map).findEntry(line, column);
    if (!("originalSource" in entry) || entry.generatedLine !== line) return;
    const path = entry.originalSource.replace(/^webpack:\/\/[^/]*\//, "");
    return { filename: await find(path), lnum: entry.originalLine + 1, col: entry.originalColumn + 1, text };
  };

  if (served) {
    const mapped = await original(served, (path) => inProject(new URL(path, served.base))).catch(() => undefined);
    if (mapped) return mapped;
  }
  const filename = await inProject(url);
  try {
    const file = await local(filename + ".map");
    const mapped = await original({ map: await Bun.file(file).json(), base: url }, (path) =>
      local(resolve(dirname(file), path)),
    );
    if (mapped) return mapped;
  } catch {
    /* Development servers often serve the original file directly. */
  }
  return { filename, lnum: line + 1, col: column + 1, text };
}
