import { mkdir, mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

const BRIDGE = resolve(import.meta.dir, "../../nvim/webdevtools.lua");
const EDITOR_ENV = ["XDG_RUNTIME_DIR", "NVIM", "WEBDEVTOOLS_NVIM", "WEBDEVTOOLS_ROOT"] as const;

/**
 * Fixture: a developer's desktop with Neovim instances running, and webdevtools started outside of them
 * (as from a qutebrowser binding), so it has to find the right editor by itself.
 */
export async function desktop() {
  const dir = await realpath(await mkdtemp(join(tmpdir(), "wdt-nvim-")));
  const saved = EDITOR_ENV.map((name) => [name, process.env[name]] as const);
  for (const name of EDITOR_ENV) delete process.env[name];
  process.env.XDG_RUNTIME_DIR = dir;
  const editors: ReturnType<typeof Bun.spawn>[] = [];

  return {
    async openNeovim(project: string, files: Record<string, string>) {
      const root = join(dir, project);
      for (const [name, content] of Object.entries(files)) {
        await mkdir(dirname(join(root, name)), { recursive: true });
        await Bun.write(join(root, name), content);
      }
      const socket = join(dir, `nvim.${editors.length + 1}.0`);
      const proc = Bun.spawn(
        ["nvim", "--headless", "-u", "NONE", "-i", "NONE", "--listen", socket, `+luafile ${BRIDGE}`],
        {
          cwd: root,
        env: { ...process.env },
          stdout: "ignore",
          stderr: "ignore",
        },
      );
      editors.push(proc);
      const ask = (expression: string) =>
        Bun.spawnSync(["nvim", "--server", socket, "--remote-expr", expression]).stdout.toString().trim();
      while (ask("exists(':DebugAttach')") !== "2") await Bun.sleep(20);
      return {
        /** What the developer is looking at, as "file:line". */
        /** Runs an Ex command, as if typed after `:`. */
        command: (cmd: string) => ask(`execute(${JSON.stringify(cmd)})`),
        /** Replaces the current buffer's text. */
        write: (text: string) => ask(`setline(1, ${JSON.stringify(text.split("\n"))})`),
        /** The last message Neovim showed. */
        message: () => ask("trim(execute('1messages'))"),
        cursor: () => ask(`expand('%:t') . ':' . line('.')`),
        async shows(position: string) {
          const deadline = Date.now() + 5000;
          while (this.cursor() !== position && Date.now() < deadline) await Bun.sleep(20);
          return this.cursor();
        },
      };
    },
    async [Symbol.asyncDispose]() {
      for (const proc of editors) proc.kill();
      await Promise.all(editors.map((proc) => proc.exited));
      for (const [name, value] of saved) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
      await rm(dir, { recursive: true, force: true });
    },
  };
}
