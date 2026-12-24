import { test } from "bun:test";
import { html, openPage, serveSite, startTui } from "./testing/harness.tsx";

test("ctrl+h and ctrl+l move focus between the sidebar and the main panel", async () => {
  await using site = serveSite({
    "/orders": html("Focus orders"),
    "/settings": html("Focus settings"),
  });
  await using _orders = await openPage(site.url("/orders"));
  await using _settings = await openPage(site.url("/settings"));
  await using tui = await startTui();

  await tui.see("Focus settings");
  await tui.highlight("Focus settings");
  tui.enter();
  await tui.see("[attached] Focus settings");

  // Attaching closes the sidebar; reopen it and pick another target.
  tui.press(" ");
  tui.press("t");
  await tui.highlight("Focus orders");
  tui.enter();
  await tui.see("[attached] Focus orders");

  tui.press(" ");
  tui.press("t");
  tui.press("l", { ctrl: true });
  tui.press("F");
  await tui.type("focusprobe");
  await tui.see("focusprobe");
});

test("tab no longer switches focus", async () => {
  await using site = serveSite({ "/": html("Tab Page") });
  await using _page = await openPage(site.url("/"));
  await using tui = await startTui("Tab Page");
  await tui.see("[attached] Tab Page");

  tui.press("\t");
  tui.press("F");
  await tui.type("stillmain");
  await tui.see("stillmain");
});
