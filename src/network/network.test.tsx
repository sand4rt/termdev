import { expect, test } from "bun:test";
import { chmod, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { html, openPage, serveSite, startTui } from "../testing/harness.tsx";

test("narrow the request list to failed POSTs and clear the filter without losing requests", async () => {
  await using site = serveSite({
    "/": html("Filter requests"),
    "/api/invalid": () => new Response("invalid", { status: 422 }),
    "/api/ok": () => new Response("ok"),
    "/api/missing": () => new Response("missing", { status: 404 }),
  });
  await using page = await openPage(site.url("/"));
  await using tui = await startTui("Filter requests");
  await tui.see("[attached] Filter requests");
  tui.press(" ");
  tui.press("n");
  await page.evaluate(`Promise.all([fetch('/api/invalid',{method:'POST'}),fetch('/api/ok',{method:'POST'}),fetch('/api/missing')]).then(() => true)`);
  await tui.see("/api/invalid 422");
  await tui.see("/api/ok 200");
  await tui.see("/api/missing 404");
  await tui.eval("filter /api/missing");
  await tui.selected("/api/missing");
  await tui.eval("filter method:post type:fetch status:>=400 /api");
  await tui.notSee("/api/ok");
  await tui.notSee("/api/missing");
  await tui.selected("/api/invalid");
  tui.press("z");
  await tui.see("Response: 422");
  await tui.eval("filter");
  await tui.see("/api/ok 200");
  await tui.see("/api/missing 404");
});

test("copy the selected request as cURL with an apostrophe in the body", async () => {
  await using site = serveSite({ "/": html("Copy request"), "/notes": () => new Response("saved") });
  await using page = await openPage(site.url("/"));
  await using tui = await startTui("Copy request");
  await tui.see("[attached] Copy request");
  await page.evaluate(`fetch('/notes', {method:'POST', body:"it's ready"}).then(r=>r.text())`);
  tui.press(" ");
  tui.press("n");
  await tui.selected("/notes 200");

  // Capture what would be pasted without overwriting the developer's clipboard.
  const dir = await mkdtemp(join(tmpdir(), "webdevtools-copy-"));
  const path = process.env.PATH;
  try {
    const tool = join(dir, process.platform === "darwin" ? "pbcopy" : "wl-copy");
    await Bun.write(tool, `#!/bin/sh\ncd "\${0%/*}" || exit 1\ncat > draft && mv draft clipboard\n`);
    await chmod(tool, 0o700);
    process.env.PATH = `${dir}:${path}`;
    await tui.eval("curl");
    const clipboard = Bun.file(join(dir, "clipboard"));
    const deadline = Date.now() + 3000;
    while (!(await clipboard.exists()) && Date.now() < deadline) await Bun.sleep(10);
    const pasted = await Bun.file(join(dir, "clipboard")).text();
    expect(pasted).toContain(site.url("/notes"));
    expect(pasted).toContain("POST");
    expect(pasted).toContain("'it'\\''s ready'");
  } finally {
    process.env.PATH = path;
    await rm(dir, { recursive: true, force: true });
  }
});

test("reads why a request failed", async () => {
  await using site = serveSite({
    "/checkout": html(
      "Checkout",
      `<button id="submit">Submit</button>
       <script>
         submit.onclick = () =>
           fetch("/api/checkout", { method: "POST", body: JSON.stringify({ email: "" }) });
       </script>`,
    ),
    "/api/checkout": () =>
      Response.json({ error: "email must not be empty" }, { status: 422 }),
  });
  await using page = await openPage(site.url("/checkout"));
  await using tui = await startTui("Checkout");
  await tui.see("[attached] Checkout");

  await page.click("#submit");
  tui.press(" ");
  tui.press("n");
  await tui.see("/api/checkout");

  tui.press("F");
  await tui.type("api/checkout");
  tui.enter();

  await tui.highlight("/api/checkout");
  tui.press("z");
  await tui.see("bytes:");
  await tui.highlight("Response: 422");
  tui.press("z");
  await tui.highlight("Response Body");
  tui.press("z");
  await tui.see("email must not be empty");

  // The target list refreshes in the background; that must not yank the user away.
  await Bun.sleep(600);
  await tui.see("email must not be empty");
});
