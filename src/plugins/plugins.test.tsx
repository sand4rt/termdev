import { test } from "bun:test";
import { join } from "node:path";
import { html, openPage, serveSite, startTui } from "../testing/harness.tsx";
import { definePlugin } from "./api.ts";

const HELLO = join(import.meta.dir, "../../examples/hello/plugin.tsx");

test("loads a plugin from a file and switches between its panel and the built-ins", async () => {
  await using site = serveSite({ "/": html("Plugin Page") });
  await using _page = await openPage(site.url("/"));
  await using tui = await startTui("Plugin Page", { plugins: [HELLO] });
  await tui.see("[attached] Plugin Page");
  await tui.see("Hello");

  tui.press(" ");
  tui.press("h");
  await tui.see("Hello from a plugin: 0");
  tui.press("+");
  await tui.see("Hello from a plugin: 1");
  await tui.see("hello x1");

  // Built-in shortcuts and tab cycling still work around it.
  tui.press(" ");
  tui.press("l");
  await tui.see("[attached] Plugin Page");
  tui.press("[");
  await tui.see("Hello from a plugin: 1");
  tui.press("]");
  await tui.see("[attached] Plugin Page");
});

test("a broken plugin is reported without taking down the others", async () => {
  await using site = serveSite({ "/": html("Broken Plugin Page") });
  await using _page = await openPage(site.url("/"));
  const throws = definePlugin({
    id: "throws",
    apiVersion: 1,
    activate() {
      throw new Error("boom");
    },
  });
  const tooNew = { id: "future", apiVersion: 99, activate() {} };
  await using tui = await startTui("Broken Plugin Page", {
    plugins: ["/nonexistent/plugin.tsx", throws, tooNew, HELLO],
  });
  await tui.see("[attached] Broken Plugin Page");
  await tui.see("failed to load /nonexistent/plugin.tsx");
  await tui.see("[plugin:throws] activate: boom");
  await tui.see("written for plugin API 99");

  tui.press(" ");
  tui.press("h");
  await tui.see("Hello from a plugin: 0");
});

test("a plugin dialog owns the keyboard and hands focus back on Escape", async () => {
  await using site = serveSite({ "/": html("Dialog Page") });
  await using _page = await openPage(site.url("/"));
  await using tui = await startTui("Dialog Page", { plugins: [HELLO] });
  await tui.see("[attached] Dialog Page");

  tui.press(" ");
  tui.press("h");
  await tui.see("(focused)");
  tui.press("o");
  await tui.see("Do you like plugins?");

  // Neither panel shortcuts nor quit get through while it is open.
  tui.press("l");
  tui.press("q");
  await tui.see("Do you like plugins?");
  await tui.see("Hello from a plugin: 0");

  tui.press("\x1b");
  await tui.notSee("Do you like plugins?");
  tui.press("+");
  await tui.see("Hello from a plugin: 1");

  tui.press("o");
  await tui.see("Do you like plugins?");
  tui.press("y");
  await tui.notSee("Do you like plugins?");
  tui.press(" ");
  tui.press("l");
  await tui.see("[hello] dialog answer: yes");
  await tui.see("[hello] dialog answer: dismissed");
});

test("plugin sidebar views can be opened and Targets stays reachable", async () => {
  await using site = serveSite({ "/": html("Sidebar Plugin Page") });
  await using _page = await openPage(site.url("/"));
  await using tui = await startTui("Sidebar Plugin Page", { plugins: [HELLO] });
  await tui.see("[attached] Sidebar Plugin Page");
  await tui.see("Hello");

  tui.press(" ");
  tui.press("s");
  await tui.see("Notes from the hello plugin");

  tui.press("q");
  await tui.notSee("Notes from the hello plugin");
  await tui.see("Sidebar Plugin Page");

  tui.press(" ");
  tui.press("s");
  await tui.see("Notes from the hello plugin");
  tui.press(" ");
  tui.press("s");
  await tui.notSee("Notes from the hello plugin");
});
