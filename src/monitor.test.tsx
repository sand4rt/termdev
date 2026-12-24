import { test } from "bun:test";
import { html, openPage, serveSite, startTui } from "./testing/harness.tsx";

test("watch a page value change after a click, then remove the watch", async () => {
  await using site = serveSite({
    "/": html("Empty cart", `<button onclick="document.title='One item'">Add</button>`),
  });
  await using page = await openPage(site.url("/"));
  await using tui = await startTui("Empty cart");
  await tui.see("[attached] Empty cart");
  tui.press(" ");
  tui.press("m");
  await tui.see("JSHeapUsedSize");
  await tui.eval("watch document.title");
  await tui.see('document.title = "Empty cart"');
  await page.click("button");
  await tui.see('document.title = "One item"');
  await tui.eval("unwatch document.title");
  await tui.notSee("document.title =");
  await tui.see("JSHeapUsedSize");
});
