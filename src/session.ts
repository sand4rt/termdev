import CDPImport from "chrome-remote-interface";
import type { Client } from "chrome-remote-interface";
import { onCleanup } from "solid-js";

import type { CdpTarget } from "./browser-tabs/tabs.ts";

const CDP: any = (CDPImport as any)?.default ?? (CDPImport as any);

export type TransportOptions = {
  host: string;
  port: number;
};

/** Called right after a client connects, so each feature can subscribe to its CDP events. */
export type Wire = (client: Client, target: CdpTarget) => void;

export type Session = {
  getClient: () => Client | null;
  attach: (target: CdpTarget, opts: TransportOptions) => Promise<boolean>;
  detach: () => Promise<void>;
  ping: () => void;
};

export function useSession(handlers: {
  wire: Wire;
  onError: (text: string) => void;
  onDisconnect: () => void;
}): Session {
  let client: Client | null = null;

  const detach = async () => {
    const c = client;
    client = null;
    try {
      await c?.close();
    } catch {
      // ignore
    }
  };

  const attach = async (target: CdpTarget, opts: TransportOptions): Promise<boolean> => {
    await detach();

    let c: Client;
    try {
      const targetOpt = target.webSocketDebuggerUrl ?? target.id;
      c = (await CDP({ host: opts.host, port: opts.port, target: targetOpt })) as Client;
    } catch (err) {
      handlers.onError(String(err));
      return false;
    }

    client = c;

    const anyClient = c as any;
    if (typeof anyClient.on === "function") {
      anyClient.on("disconnect", () => handlers.onDisconnect());
    }

    const { Runtime, Log, Network, Console, DOM, Overlay, CSS, DOMStorage, Page } = anyClient;
    try {
      await Promise.all([
        Runtime?.enable?.(),
        Console?.enable?.(),
        Log?.enable?.(),
        Network?.enable?.(),
        DOM?.enable?.(),
        DOMStorage?.enable?.(),
        // Main-frame navigations end a document's lifetime for plugins.
        Page?.enable?.(),
      ]);
      // Overlay and CSS require DOM to be enabled first.
      await Promise.all([Overlay?.enable?.(), CSS?.enable?.()]);
    } catch (err) {
      handlers.onError(`[enable] ${String(err)}`);
    }

    handlers.wire(c, target);

    try {
      await Runtime?.evaluate?.({
        expression: `console.log("[webdevtools] attached", new Date().toISOString())`,
      });
    } catch {
      // ignore
    }

    return true;
  };

  const ping = () => {
    (client as any)?.Runtime?.evaluate?.({
      expression: `console.log("[webdevtools] ping", new Date().toISOString())`,
    });
  };

  onCleanup(() => {
    void detach();
  });

  return { getClient: () => client, attach, detach, ping };
}
