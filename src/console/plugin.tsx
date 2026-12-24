import type { Accessor } from "solid-js";

import { formatTime } from "../format.ts";
import { ICONS, COLORS } from "../theme.ts";
import { definePlugin } from "../plugins/api.ts";
import { keepSelectionVisible } from "../plugins/keepSelectionVisible.ts";
import type { UseLogTreeResult } from "./logs.ts";
import { ConsolePanel, handleConsoleKey } from "./Console.tsx";
import { SearchInput } from "../Rows.tsx";
import { getProperties, wireConsole } from "./events.ts";
import { editor, source, edit } from "../editor.ts";
import { runEval } from "./eval.ts";
import { selectedRoot } from "../tree.ts";

export function createConsolePlugin(deps: {
  logs: UseLogTreeResult;
  page: Accessor<number>;
  setStatus: (s: string) => void;
}) {
  const { logs } = deps;
  return definePlugin({
    id: "logs",
    apiVersion: 1,
    activate(host) {
      let documentSignal: AbortSignal | undefined;
      const panel = host.panels.register({
        id: "main",
        title: "Logs",
        icon: ICONS.list,
        color: COLORS.yellowBright,
        key: "l",
        itemIndex: logs.selectedLogIndex,
        sourceLocation: () => selectedRoot(logs.flatLogs(), logs.selectedLogIndex(), logs.logTree())?.frame,
        items: () =>
          logs.flatLogs().map((line) => ({
            label: line.text,
            select: () => {
              logs.setFollowTail(false);
              logs.setSelectedLogNodeId(line.nodeId);
            },
          })),
        commands: {
          scratch: async (expr) => {
            const signal = documentSignal;
            if (!signal) throw Error("No document");
            const result = await edit(expr, "js", signal);
            if (result && !signal.aborted) await runEval(client, result, logs);
          },
          filter: logs.setLogSearchQuery,
          quickfix: async () => {
            const errors = logs
              .logTree()
              .filter((n) => n.frame && /exception|console\.error/.test(n.label ?? ""))
              .slice(-100);
            const items = await Promise.all(
              errors.map((n) =>
                source(n.frame, String(n.args?.[0]?.description ?? n.args?.[0]?.value ?? n.label).split("\n")[0]).catch(
                  () => null,
                ),
              ),
            );
            const found = items.filter((n) => n !== null);
            const server = found[0]?.server;
            await editor(
              "quickfix",
              found.filter((n) => n.server === server).map((n) => n.item),
              server,
            );
          },
        },
        hints: ["j/k select", "z expand", "/ filter", "c clear", "f follow"],
        capturesInput: logs.logSearchOpen,
        range: () => ({
          start: Math.min(logs.logScrollTop(), Math.max(0, logs.flatLogs().length - 1)),
          end: Math.min(logs.flatLogs().length, logs.logScrollTop() + deps.page()),
          total: logs.flatLogs().length,
          follow: logs.followTail(),
        }),
        footer: () =>
          logs.logSearchOpen() && <SearchInput value={logs.logSearchQuery()} onInput={logs.setLogSearchQuery} />,
        view: (props) => (
          <ConsolePanel
            logs={logs}
            focused={props.focused}
            visible={props.height}
            columns={props.columns}
            onHoverLine={() => {}}
            onClickLine={(id) => {
              props.requestFocus();
              logs.setFollowTail(false);
              logs.setSelectedLogNodeId(id);
            }}
          />
        ),
        onKey: (key, input) =>
          handleConsoleKey(key, input, {
            logs,
            page: deps.page(),
            getProperties: (id) => getProperties(client, id),
            copy: host.copy,
            setStatus: deps.setStatus,
          }),
      });

      keepSelectionVisible(panel, () => logs.flatLogs().length, logs.selectedLogIndex, deps.page, logs.setLogScrollTop);

      let client: Parameters<typeof getProperties>[0] = null;
      host.onTarget((target) => {
        target.onDocument((doc) => {
          documentSignal = doc.signal;
        });
        client = target.client;
        target.signal.addEventListener("abort", () => (client = null), { once: true });
        wireConsole(target.client, {
          onLog: (label, args, timestamp, frame) => {
            if (target.signal.aborted) return;
            const time = formatTime(timestamp ?? Date.now());
            logs.appendEntryLog(`[${time}] ${label}`, args, timestamp, frame);
          },
          onTextLog: (text) => {
            if (!target.signal.aborted) host.log(text);
          },
        });
      });
    },
  });
}
