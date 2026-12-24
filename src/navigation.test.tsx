import { test } from "bun:test";
import { html, openPage, serveSite, startTui } from "./testing/harness.tsx";

test("find a console error from Network and jump back to the selected request", async () => {
  await using site = serveSite({
    "/": html("Order search"),
    "/orders": () => Response.json([]),
  });
  await using page = await openPage(site.url("/"));
  await using tui = await startTui("Order search");
  await tui.see("[attached] Order search");
  await page.evaluate(`console.error('missing shipping address'); console.log('render complete'); fetch('/orders').then(r => r.json())`);
  await tui.see("render complete");
  tui.press(" ");
  tui.press("n");
  await tui.selected("/orders");
  tui.press(" ");
  tui.press("f");
  await tui.type("mssngshppng");
  await tui.see("missing shipping address");
  tui.enter();
  await tui.selected("missing shipping address");
  tui.press("o", { ctrl: true });
  await tui.selected("/orders");
});

test("return to a marked log after counted movement and a panel switch", async () => {
  await using site = serveSite({ "/": html("Marked logs") });
  await using page = await openPage(site.url("/"));
  await using tui = await startTui("Marked logs");
  await tui.see("[attached] Marked logs");
  await page.evaluate(`for (let i = 1; i <= 5; i++) console.log('step ' + i)`);
  await tui.selected("step 5");
  await tui.type("3k");
  await tui.selected("step 2");
  await tui.type("ma2j");
  await tui.selected("step 4");
  tui.press(" ");
  tui.press("n");
  await tui.notSee("step 4");
  await tui.type("'a");
  await tui.selected("step 2");
});
