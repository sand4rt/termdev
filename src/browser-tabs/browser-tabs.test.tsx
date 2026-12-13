import { expect, test } from "bun:test";
import { html, openPage, serveSite, startTui } from "../testing/harness.tsx";

test("inspects the tab the user picks", async () => {
  await using site = serveSite({
    "/orders": html("Orders dashboard"),
    "/settings": html("Account settings"),
  });
  await using _orders = await openPage(site.url("/orders"));
  await using _settings = await openPage(site.url("/settings"));
  await using tui = await startTui();

  await tui.see("Account settings");
  await tui.highlight("Account settings");
  tui.enter();
  await tui.see("[attached] Account settings");

  await tui.eval("document.title");
  await tui.see("eval =>");
  expect(tui.screen()).toMatch(/eval =>.*Account settings/);
});
