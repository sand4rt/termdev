import type { Client } from "chrome-remote-interface";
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
