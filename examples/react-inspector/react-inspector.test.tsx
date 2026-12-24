import { test } from "bun:test";
import { join } from "node:path";
import { html, openPage, serveSite, startTui } from "../../src/testing/harness.tsx";

const PLUGIN = join(import.meta.dir, "plugin.ts");

async function buildFixture() {
  const out = await Bun.build({
    entrypoints: [join(import.meta.dir, "fixture/app.js")],
    target: "browser",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  if (!out.success) throw new Error(out.logs.join("\n"));
  return out.outputs[0]!.text();
}

test("inspects React components, follows updates and drops them on navigation", async () => {
  const js = await buildFixture();
  await using site = serveSite({
    "/": html("React Shop", `<div id="root"></div><script src="/app.js"></script>`),
    "/app.js": () => new Response(js, { headers: { "content-type": "text/javascript" } }),
    "/plain": html("Plain Page", "<p>no react here</p>"),
  });
  await using page = await openPage(site.url("/"));
  await using tui = await startTui("React Shop", { plugins: [PLUGIN] });
  await tui.see("[attached] React Shop");

  // Attached after React started: a snapshot, and an explicit way to get live updates.
  tui.press(" ");
  tui.press("r");
  await tui.see("<Cart>");
  await tui.see("Snapshot only");
  tui.press("R");
  await tui.notSee("Snapshot only");
  await tui.see("⚛ live");
  await tui.see("<Cart>");

  await tui.highlight("<Cart>");
  await tui.see("items: 1");

  // Updates arrive while another panel is visible.
  tui.press(" ");
  tui.press("n");
  await tui.notSee("items: 1");
  await page.click("#add");
  await page.click("#add");
  tui.press(" ");
  tui.press("r");
  await tui.see("items: 3");

  // A new document must not show the old tree or its props.
  await page.goto(site.url("/plain"));
  await tui.see("No React detected on this page");
  await tui.notSee("<Cart>");
  await tui.notSee("items: 3");

  // Detaching clears everything bound to the target.
  await page.goto(site.url("/"));
  await tui.see("<Cart>");
  await tui.eval("detach");
  await tui.see("Attach to a page to inspect its React components");
  await tui.notSee("<Cart>");
});
