import { HELP_TEXT, parseCli } from "./cli/cli.ts";
import { loadConfig } from "./config.ts";
import { runTui } from "./App.tsx";

export async function run(argv: string[]): Promise<void> {
  let opts: ReturnType<typeof parseCli>;
  try {
    opts = parseCli(argv, loadConfig());
  } catch (err) {
    console.error(String(err));
    console.log(HELP_TEXT);
    return;
  }

  if (opts.help) {
    console.log(HELP_TEXT);
    return;
  }

  await runTui(opts);
}
