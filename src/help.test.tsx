import { test } from "bun:test";
import { html, openPage, serveSite, startTui } from "./testing/harness.tsx";

test("opens and closes the key help with ?", async () => {
  await using site = serveSite({ "/": html("Help Page") });
  await using page = await openPage(site.url("/"));
  await using tui = await startTui("Help Page");
  await tui.see("[attached] Help Page");
  await tui.notSee("? help");
  await tui.notSee("toggle sidebar");

  tui.press("?");
  await tui.see("toggle sidebar");
  await tui.see("? / esc to close");

  // Keys don't leak through to the panels while the dialog is open.
  tui.press("n");
  tui.press("?");
  await tui.notSee("toggle sidebar");
  await tui.see("[attached] Help Page");

  tui.press("?");
  await tui.see("toggle sidebar");
  tui.escape();
  await tui.notSee("toggle sidebar");
  await tui.see("[attached] Help Page");
});

test("? types into the filter instead of opening help", async () => {
  await using site = serveSite({ "/": html("Filter Page") });
  await using page = await openPage(site.url("/"));
  await using tui = await startTui("Filter Page");
  await tui.see("[attached] Filter Page");

  tui.press("F");
  await tui.type("a?");
  await tui.see("a?");
  await tui.notSee("toggle sidebar");
});
