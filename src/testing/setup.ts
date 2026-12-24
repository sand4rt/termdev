import { afterAll } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { closeBrowser } from "./harness.tsx";

// Saved command history and other state go to a throwaway folder, not the developer's own.
const state = mkdtempSync(join(tmpdir(), "webdevtools-state-"));
process.env.XDG_STATE_HOME = state;

afterAll(async () => {
  await closeBrowser();
  rmSync(state, { recursive: true, force: true });
});
