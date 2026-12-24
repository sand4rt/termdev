import type { Client } from "chrome-remote-interface";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import type { RemoteObject } from "../tree.ts";

export type EvalResult = {
  result?: RemoteObject;
  exceptionDetails?: { text?: string; exception?: RemoteObject };
};

export async function evaluate(client: Client | null, expression: string): Promise<EvalResult | null> {
  const Runtime = (client as any)?.Runtime;
  if (!Runtime?.evaluate) return null;

  try {
    return await Runtime.evaluate({
      expression,
      awaitPromise: true,
      includeCommandLineAPI:true,
      returnByValue: false,
    });
  } catch {
    return null;
  }
}

/** Runs an expression and appends the input and result to the logs. */
export async function runEval(
  client: Client | null,
  expression: string,
  logs: {
    appendTextLog: (line: string) => void;
    appendEntryLog: (label: string, args?: RemoteObject[], timestamp?: number) => void;
  },
): Promise<string> {
  const expr = expression.trim();
  if (!expr) return "";

  logs.appendTextLog(`[eval] ${expr}`);

  const result = await evaluate(client, expr);
  if (!result) {
    logs.appendTextLog("[eval] ! not attached (select a target and press Enter)");
    return "not attached";
  }

  if (result.exceptionDetails) {
    const text = String(result.exceptionDetails.text ?? "exception");
    logs.appendTextLog(`[eval] ! ${text}`);
    if (result.exceptionDetails.exception) {
      logs.appendEntryLog(`eval!`, [result.exceptionDetails.exception], Date.now());
    }
    return result.exceptionDetails.exception?.description ?? text;
  }

  if (!result.result) return "";
  logs.appendEntryLog(`eval =>`, [result.result], Date.now());
  const { description, value, type } = result.result as { description?: string; value?: unknown; type?: string };
  return description ?? (value !== undefined ? JSON.stringify(value) : String(type));
}

/** Whether brackets are still open, ignoring strings and comments, so Enter should continue the block. */
export function unbalanced(code: string): boolean {
  let depth = 0;
  const stripped = code.replace(/\/\/.*$|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`/gm, "");
  for (const char of stripped) {
    if ("([{".includes(char)) depth++;
    else if (")]}".includes(char)) depth--;
  }
  return depth > 0;
}

/** Own and inherited property names of a page value, without running code with side effects. */
export async function propertyNames(client: Client | null, expression: string): Promise<string[]> {
  const result = await (client as any)?.Runtime?.evaluate({
    expression: `(() => { const names = new Set(); for (let o = (${expression}); o != null; o = Object.getPrototypeOf(o)) for (const n of Object.getOwnPropertyNames(o)) names.add(n); return [...names]; })()`,
    returnByValue: true,
    throwOnSideEffect: true,
  }).catch(() => null);
  return Array.isArray(result?.result?.value) ? result.result.value : [];
}

const historyFile = () =>
  join(process.env.XDG_STATE_HOME || join(homedir(), ".local", "state"), "webdevtools", "history.jsonl");

export function loadHistory(): string[] {
  try {
    return readFileSync(historyFile(), "utf8").split("\n").filter(Boolean).map((line) => String(JSON.parse(line)));
  } catch {
    return [];
  }
}

export function saveHistory(history: string[]) {
  try {
    mkdirSync(dirname(historyFile()), { recursive: true });
    writeFileSync(historyFile(), history.map((h) => JSON.stringify(h)).join("\n") + "\n");
  } catch {
    /* History is a convenience. */
  }
}
