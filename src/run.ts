import { tmpdir } from "node:os";
import { join } from "node:path";
import { rm } from "node:fs/promises";
import { rmSync } from "node:fs";

/**
 * Lets Neovim's `:WebDevToolsRun` send code to this webdevtools: one JSON line `{ code }` in,
 * one JSON line `{ result }` out, over `$XDG_RUNTIME_DIR/webdevtools.<pid>.sock`.
 */
export function listenForCode(run: (code: string) => Promise<string>) {
  const path = join(process.env.XDG_RUNTIME_DIR || tmpdir(), `webdevtools.${process.pid}.sock`);
  rmSync(path, { force: true });
  let buffered = "";
  const server = Bun.listen<undefined>({
    unix: path,
    socket: {
      async data(socket, chunk) {
        buffered += chunk.toString();
        const end = buffered.indexOf("\n");
        if (end < 0) return;
        const line = buffered.slice(0, end);
        buffered = "";
        let result: string;
        try {
          result = await run(String(JSON.parse(line).code ?? ""));
        } catch (err) {
          result = String(err);
        }
        socket.end(JSON.stringify({ result }) + "\n");
      },
    },
  });
  return () => {
    server.stop(true);
    void rm(path, { force: true });
  };
}
