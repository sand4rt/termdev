import { test } from "bun:test";
import { html, openPage, serveSite, startTui } from "../testing/harness.tsx";

test("inspect a nested button by selector and focus it in the browser", async () => {
  await using site = serveSite({
    "/": html("Nested controls", '<main><section><button id="save">Save</button></section></main>'),
  });
  await using page = await openPage(site.url("/"));
  await using tui = await startTui("Nested controls");
  await tui.see("[attached] Nested controls");
  tui.press(" ");
  tui.press("e");
  await tui.see("<body");
  await tui.eval("inspect #save");
  await tui.selected('id="save"');
  await tui.eval("focus");
  await page.waitForSelector("#save:focus");
});
