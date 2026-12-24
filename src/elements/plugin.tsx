import { createEffect, createMemo, createSignal, on, type Accessor } from "solid-js";
import type { Client } from "chrome-remote-interface";

import { ICONS, COLORS } from "../theme.ts";
import { edit } from "../editor.ts";
import { definePlugin } from "../plugins/api.ts";
import { keepSelectionVisible } from "../plugins/keepSelectionVisible.ts";
import { ElementsPanel, handleElementsKey, paneListRows, sidePaneLayout } from "./Elements.tsx";
import { StyleEditInput, createStyles, type SideTab } from "./StylesPane.tsx";
import { boxModelLines, buildStylePane, getMatchedStyles, setStyleText, type BoxModel } from "./styles.ts";
import { useDomTree, parseDomLineId } from "./dom.ts";
import { nodeAtLocation } from "./inspect.ts";
import { createHtmlCursor } from "./htmlCursor.ts";
import { wireDom, getDocument, requestChildNodes, getOuterHTML, highlightNode, hideHighlight } from "./events.ts";

export function createElementsPlugin(deps: {
  page: Accessor<number>;
  setStatus: (s: string) => void;
  inspect?: { x: number; y: number };
}) {
  return definePlugin({
    id: "elements",
    apiVersion: 1,
    activate(host) {
      const dom = useDomTree(deps.page);
      let documentSignal: AbortSignal | undefined;
      const [client, setClient] = createSignal<Client | null>(null);
      const html = createHtmlCursor(dom, client, deps.setStatus);
      const [hoveredLineId, setHoveredLineId] = createSignal<string | null>(null);
      const [size, setSize] = createSignal({ height: deps.page(), columns: 80 });
      const layout = createMemo(() => sidePaneLayout(size().height, size().columns));
      const treeRows = () => layout().treeRows;
      const [paneFocused, setPaneFocused] = createSignal(false);
      const [tab] = createSignal<SideTab>("styles");

      const boxModel = async (c: Client, nodeId: number) => {
        try {
          const [{ model }, { computedStyle }] = await Promise.all([
            c.DOM.getBoxModel({ nodeId }),
            c.CSS.getComputedStyleForNode({ nodeId }),
          ]);
          return boxModelLines(model as BoxModel, Object.fromEntries(computedStyle.map((p) => [p.name, p.value])));
        } catch {
          return undefined; // Not rendered (display: none and friends).
        }
      };
      /** Stylesheet URLs by id, for jumping from a rule to its file. */
      const sheets = new Map<string, string>();

      let stylesSeq = 0;
      const refreshStyles = async (keepCursor = false) => {
        const seq = ++stylesSeq;
        const c = client();
        const id = parseDomLineId(dom.selectedDomNodeId());
        if (!c || id == null || !dom.isElement(id)) return styles.clear("(select an element)");
        try {
          const [matched, box] = await Promise.all([getMatchedStyles(c, id), boxModel(c, id)]);
          if (seq !== stylesSeq) return;
          const pane = buildStylePane(matched, dom.ancestorLabels(id));
          styles.setPane(box ? { ...pane, lines: [...pane.lines, ...box] } : pane, { keepCursor });
        } catch (err) {
          if (seq === stylesSeq) styles.clear(`(styles unavailable: ${String(err)})`);
        }
      };
      const styles = createStyles({
        write: async (block, decls) => {
          await setStyleText(client(), block, decls);
          await refreshStyles(true);
        },
        copy: host.copy,
        setStatus: deps.setStatus,
      });

      const api = {
        getDocument: () => getDocument(client()),
        requestChildNodes: (nodeId: number) => requestChildNodes(client(), nodeId),
      };
      const reload = async () => {
        const c = client();
        try {
          await dom.loadDocument(api);
        } catch (err) {
          if (c === client()) host.log(`[dom] ! ${String(err)}`);
        }
      };

      // --inspect selects the element at that point once, on the first attached target.
      let pendingInspect = deps.inspect;
      const inspectInitial = async (c: Client) => {
        const at = pendingInspect;
        if (!at || c !== client()) return;
        pendingInspect = undefined;
        try {
          const id = await nodeAtLocation(c, at.x, at.y);
          if (id == null || !dom.revealDomNode(id)) deps.setStatus(`no element at ${at.x},${at.y}`);
        } catch (err) {
          host.log(`[dom] inspect ! ${String(err)}`);
        }
      };

      const selected = () => {
        const c = client(),
          nodeId = parseDomLineId(dom.selectedDomNodeId());
        if (!c || !nodeId || !dom.isElement(nodeId)) throw Error("Select an element");
        return { c, nodeId };
      };
      const editHtml = async () => {
        const { c, nodeId } = selected();
        const signal = documentSignal;
        if (!signal) throw Error("No document");
        const original = await getOuterHTML(c, nodeId);
        if (signal.aborted) return;
        const result = await edit(original, "html", signal);
        if (signal.aborted) return;
        if (result == null) return deps.setStatus("HTML edit cancelled");
        if (result === original) return deps.setStatus("HTML unchanged");
        if (await getOuterHTML(c, nodeId) !== original) throw Error("Element changed while editing");
        if (signal.aborted) return;

        // Changing the tag can replace the node. Follow its position unless the user moved on.
        const selection = dom.selectedDomNodeId();
        const index = dom.flatDom().findIndex((line) => parseDomLineId(line.nodeId) === nodeId);
        await c.DOM.setOuterHTML({ nodeId, outerHTML: result });
        if (signal.aborted) return;
        if (parseDomLineId(selection) === nodeId && dom.selectedDomNodeId() === selection && !dom.hasDomNode(nodeId)) {
          dom.setSelectedDomNodeId(dom.flatDom()[index]?.nodeId ?? null);
        }
        deps.setStatus("HTML updated");
      };
      const panel = host.panels.register({
        id: "main",
        title: "Elements",
        icon: ICONS.code,
        color: COLORS.cyanBright,
        key: "e",
        itemIndex: dom.selectedDomIndex,
        domNode: () => parseDomLineId(dom.selectedDomNodeId()) ?? undefined,
        sourceLocation: () => {
          const line = styles.pane().lines[styles.cursor()];
          const block = paneFocused() && line?.block != null ? styles.pane().blocks[line.block] : undefined;
          const url = block?.styleSheetId && sheets.get(block.styleSheetId);
          if (!url || !block?.range) return;
          return { url, lineNumber: block.range.startLine, columnNumber: block.range.startColumn };
        },
        items: () =>
          dom.flatDom().map((line) => ({
            label: line.text,
            select: () => {
              setPaneFocused(false);
              dom.setSelectedDomNodeId(line.nodeId);
            },
          })),
        commands: {
          edit: editHtml,
          class: async (arg) => {
            const [action, ...names] = arg.trim().split(/\s+/);
            if (!["add", "remove", "toggle"].includes(action!) || !names.length)
              throw Error("Use class add|remove|toggle name...");
            const { c, nodeId } = selected();
            const { object } = await c.DOM.resolveNode({ nodeId });
            try {
              await c.Runtime.callFunctionOn({
                objectId: object.objectId!,
                functionDeclaration: `function (names) { for (const name of names) this.classList.${action}(name); }`,
                arguments: [{ value: names }],
              });
            } finally {
              await c.Runtime.releaseObject({ objectId: object.objectId! });
            }
            await refreshStyles(true);
          },
          changes: () => {
            host.log(styles.changes() || "No changes for this element");
          },
          inspect: async (selector) => {
            const c = client();
            if (!c) throw Error("Attach first");
            const root = dom.rootId();
            if (!root) throw Error("Wait for the document");
            const { nodeId } = await c.DOM.querySelector({ nodeId: root, selector });
            if (!nodeId || !dom.revealDomNode(nodeId)) throw Error("Element not found");
            setPaneFocused(false);
          },
          scroll: () => {
            const { c, nodeId } = selected();
            return c.DOM.scrollIntoViewIfNeeded({ nodeId });
          },
          listeners: async () => {
            const { c, nodeId } = selected();
            const { object } = await c.DOM.resolveNode({ nodeId });
            const objectId = object.objectId;
            if (!objectId) throw Error("No element object");
            try {
              const { listeners } = await c.DOMDebugger.getEventListeners({ objectId });
              host.log(
                listeners
                  .map(
                    (l) =>
                      `${l.type} ${l.useCapture ? "capture" : "bubble"} ${l.passive ? "passive" : ""} script ${l.scriptId}:${l.lineNumber + 1}`,
                  )
                  .join("\n") || "No listeners",
              );
            } finally {
              await c.Runtime.releaseObject({ objectId });
            }
          },
          accessibility: async () => {
            const { c, nodeId } = selected();
            const { nodes } = await c.Accessibility.getPartialAXTree({ nodeId, fetchRelatives: false });
            host.log(
              nodes
                .map((n) => `${n.role?.value ?? "unknown"} ${n.name?.value ?? ""} ${n.ignored ? "ignored" : ""}`)
                .join("\n") || "No accessibility node",
            );
          },
          focus: () => {
            const { c, nodeId } = selected();
            return c.DOM.focus({ nodeId });
          },
          force: async (value) => {
            const { c, nodeId } = selected();
            await c.CSS.forcePseudoState({
              nodeId,
              forcedPseudoClasses: value === "reset" ? [] : value.split(/\s+/).map((v) => v.replace(/^:/, "")),
            });
            await refreshStyles(true);
          },
          computed: async (filter) => {
            const { c, nodeId } = selected();
            const { computedStyle } = await c.CSS.getComputedStyleForNode({ nodeId });
            host.log(
              computedStyle
                .filter((p) => p.name.includes(filter))
                .map((p) => `${p.name}: ${p.value}`)
                .join("\n"),
            );
          },
          box: async () => {
            const { c, nodeId } = selected();
            const { model } = await c.DOM.getBoxModel({ nodeId });
            host.log(
              ["content", "padding", "border", "margin"]
                .map((k) => {
                  const q = model[k as "content" | "padding" | "border" | "margin"];
                  return `${k}: ${Math.round(q[2]! - q[0]!)} × ${Math.round(q[5]! - q[1]!)}`;
                })
                .join("\n"),
            );
          },
        },
        hints: () =>
          paneFocused()
            ? ["tab tree", "enter edit", "i insert", "t toggle", "x delete", "y copy rule"]
            : ["hjkl move", "w/b/e word", "cw change word", "ciw/ciq/cit inside word/quotes/tag", "cc edit html", "z expand", "tab styles"],
        capturesInput: () => html.editing() || styles.editing(),
        footer: () => html.editing() ? <text fg={COLORS.cyanBright}>-- INSERT --  Esc apply · Ctrl-u cancel</text>
          : styles.editing() && <StyleEditInput styles={styles} />,
        range: () => ({
          start: Math.min(dom.domScrollTop(), Math.max(0, dom.flatDom().length - 1)),
          end: Math.min(dom.flatDom().length, dom.domScrollTop() + treeRows()),
          total: dom.flatDom().length,
          follow: null,
        }),
        view: (props) => {
          createEffect(() => setSize({ height: props.height, columns: props.columns }));
          return (
            <ElementsPanel
              cursor={html.cursor()}
              dom={dom}
              styles={styles}
              tab={tab()}
              paneFocused={paneFocused()}
              focused={props.focused}
              height={props.height}
              columns={props.columns}
              onHoverLine={setHoveredLineId}
              onClickLine={(id) => {
                html.reset();
                props.requestFocus();
                setPaneFocused(false);
                dom.setSelectedDomNodeId(id);
              }}
              onClickStyleLine={(line) => {
                html.reset();
                props.requestFocus();
                setPaneFocused(true);
                styles.setCursor(line);
              }}
            />
          );
        },
        onKey: (key, input) => {
          if (html.editing()) return html.onKey(key, input);
          if (input.startsWith("<C-w>")) {
            const right = layout().dock === "right";
            const direction = input.slice(-1);
            if (direction === "w") setPaneFocused((f) => !f);
            else if (direction === (right ? "l" : "j")) setPaneFocused(true);
            else if (direction === (right ? "h" : "k") && paneFocused()) setPaneFocused(false);
            else return false;
            return true;
          }
          if (!paneFocused() && html.onKey(key, input)) return true;
          if (!paneFocused() && input === "cc") {
            void editHtml().catch((err) => deps.setStatus(String(err)));
            return true;
          }
          if (!styles.editing() && (key.name === "tab" || input === "\t")) {
            setPaneFocused((f) => !f);
            return true;
          }
          if (paneFocused()) {
            const wasEditing = styles.editing();
            const handled = styles.onKey(key, input);
            // Don't let the key that opened the editor be typed into it.
            if (!wasEditing && styles.editing()) key.preventDefault();
            return handled;
          }
          return handleElementsKey(key, input, {
            dom,
            page: treeRows(),
            api,
            getOuterHTML: (id) => getOuterHTML(client(), id),
            copy: host.copy,
            reload: () => void reload(),
            clearHover: () => setHoveredLineId(null),
            setStatus: deps.setStatus,
          });
        },
      });

      keepSelectionVisible(panel, () => dom.flatDom().length, dom.selectedDomIndex, treeRows, dom.setDomScrollTop);
      createEffect(() => styles.setRows(paneListRows(layout())));

      // Styles follow the selected element while the panel is on screen.
      createEffect(
        on([() => parseDomLineId(dom.selectedDomNodeId()), client, panel.visible], ([, , visible]) => {
          if (visible) void refreshStyles();
        }),
      );

      // Highlight the hovered element (or the keyboard selection) in the browser.
      const highlightTarget = createMemo(() => {
        if (!client() || !panel.visible()) return null;
        dom.flatDom(); // re-evaluate when the tree changes (node may have been removed)
        const id =
          parseDomLineId(hoveredLineId()) ?? (panel.focused() ? parseDomLineId(dom.selectedDomNodeId()) : null);
        return id != null && dom.hasDomNode(id) ? id : null;
      });

      let highlighted: number | null = null;
      createEffect(
        on(highlightTarget, (id) => {
          if (id === highlighted) return;
          highlighted = id;
          const p = id != null ? highlightNode(client(), id) : hideHighlight(client());
          p.catch(() => {
            highlighted = null;
          });
        }),
      );

      host.onTarget((target) => {
        sheets.clear();
        target.on("CSS.styleSheetAdded", ({ header }) => {
          if (header.sourceURL) sheets.set(header.styleSheetId, header.sourceURL);
        });
        // Re-enabling replays styleSheetAdded for the sheets loaded before we listened.
        void target
          .send("CSS.disable")
          .then(() => target.send("CSS.enable"))
          .catch(() => {});
        target.onDocument((doc) => {
          html.reset();
          documentSignal = doc.signal;
        });
        dom.resetDom();
        highlighted = null;
        setClient(target.client);
        target.signal.addEventListener(
          "abort",
          () => {
            void hideHighlight(target.client).catch(() => {});
            setClient(null);
            html.reset();
            setHoveredLineId(null);
            dom.resetDom();
          },
          { once: true },
        );
        wireDom(target.client, (ev) => {
          if (target.signal.aborted) return;
          if (ev.type === "documentUpdated") return void reload();
          dom.handleDomEvent(ev);
        });
        void reload().then(() => inspectInitial(target.client));
      });
    },
  });
}
