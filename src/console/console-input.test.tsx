import { test } from "bun:test";
import { html, openPage, serveSite, startTui } from "../testing/harness.tsx";

test("an unfinished block keeps the command line open until it is closed", async () => {
  await using site = serveSite({ "/": html("Loop") });
  await using _page = await openPage(site.url("/"));
  await using tui = await startTui("Loop");
  await tui.see("[attached] Loop");

  tui.press(":");
  await tui.type("for (const n of [1, 2]) {");
  tui.enter();
  await tui.see("1 more line");
  await tui.type("console.log('row', n * 10)");
  tui.enter();
  await tui.type("}");
  tui.enter();
  await tui.see("row 10");
  await tui.see("row 20");
});

test("Tab completes page properties", async () => {
  await using site = serveSite({ "/": html("Completion title") });
  await using _page = await openPage(site.url("/"));
  await using tui = await startTui("Completion title");
  await tui.see("[attached] Completion title");

  tui.press(":");
  await tui.type("document.tit");
  tui.press("\t");
  await tui.see("document.title");
  tui.enter();
  await tui.see("eval => Completion title");
});

test("command history survives a restart", async () => {
  await using site = serveSite({ "/": html("History") });
  await using _page = await openPage(site.url("/"));
  {
    await using tui = await startTui("History");
    await tui.see("[attached] History");
    await tui.eval("21 * 2");
    await tui.see("42");
  }
  await using tui = await startTui("History");
  await tui.see("[attached] History");
  tui.press(":");
  tui.press("\x1b[A");
  await tui.see("21 * 2");
});

test("$req, $res and $json refer to the request selected in Network", async () => {
  await using site = serveSite({
    "/": html("Account"),
    "/api/me": () => Response.json({ user: { name: "Grace" } }, { headers: { "x-trace": "t-1" } }),
  });
  await using page = await openPage(site.url("/"));
  await using tui = await startTui("Account");
  await tui.see("[attached] Account");
  await tui.type(" n");
  await page.evaluate(`fetch('/api/me', { method: 'POST', body: 'hi' }).then((r) => r.json())`);
  await tui.selected("/api/me 200");
  await tui.type(" l");

  await tui.eval("$json.user.name + ' ' + $req.method + ' ' + $req.body + ' ' + $res.status + ' ' + $res.headers['x-trace']");
  await tui.see("eval => Grace POST hi 200 t-1");
});
