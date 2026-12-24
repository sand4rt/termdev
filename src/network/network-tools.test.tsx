import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { html, openPage, serveSite, startTui } from "../testing/harness.tsx";

test("a JSON response opens as a tree that expands one level at a time", async () => {
  await using site = serveSite({
    "/": html("Profile"),
    "/api/me": () => Response.json({ user: { name: "Ada", roles: ["admin", "dev"] }, active: true }),
  });
  await using page = await openPage(site.url("/"));
  await using tui = await startTui("Profile");
  await tui.see("[attached] Profile");
  await tui.type(" n");
  await page.evaluate(`fetch('/api/me').then((r) => r.json())`);
  await tui.selected("/api/me 200");
  await tui.type("l");
  await tui.highlight("Response:");
  await tui.type("l");
  await tui.highlight("Response Body");
  await tui.type("l");

  await tui.see("user: {…} 2 keys");
  await tui.see("active: true");
  await tui.notSee('"Ada"');
  await tui.highlight("user:");
  await tui.type("l");
  await tui.see('name: "Ada"');
  await tui.see("roles: […] 2 items");
  await tui.type("h");
  await tui.notSee('name: "Ada"');
});

test(":diff compares the marked request with the selected one", async () => {
  let version = 0;
  await using site = serveSite({
    "/": html("Cart"),
    "/api/cart": () => Response.json({ items: 2, total: ++version * 10 }, { status: version > 1 ? 500 : 200 }),
  });
  await using page = await openPage(site.url("/"));
  await using tui = await startTui("Cart");
  await tui.see("[attached] Cart");
  await tui.type(" n");
  await page.evaluate(`fetch('/api/cart?try=1').then((r) => r.text()).then(() => fetch('/api/cart?try=2')).then((r) => r.text())`);
  await tui.see("/api/cart?try=2 500");

  await tui.type("gg");
  await tui.highlight("/api/cart?try=1 200");
  await tui.eval("diff");
  await tui.see("Marked");
  await tui.highlight("/api/cart?try=2 500");
  await tui.eval("diff");

  await tui.see("- status 200");
  await tui.see("+ status 500");
  await tui.see('-   "total": 10');
  await tui.see('+   "total": 20');
  await tui.notSee('-   "items": 2');
});

test(":har export saves the requests and :har import brings them back", async () => {
  const dir = await mkdtemp(join(tmpdir(), "webdevtools-har-"));
  const file = join(dir, "session.har");
  try {
    await using site = serveSite({ "/": html("Archive"), "/api/orders": () => Response.json([{ id: 7 }]) });
    await using page = await openPage(site.url("/"));
    await using tui = await startTui("Archive");
    await tui.see("[attached] Archive");
    await tui.type(" n");
    await page.evaluate(`fetch('/api/orders').then((r) => r.json())`);
    await tui.selected("/api/orders 200");

    await tui.eval(`har export ${file}`);
    await tui.see("Saved");
    const har = await Bun.file(file).json();
    const entry = har.log.entries.find((e: { request: { url: string } }) => e.request.url.endsWith("/api/orders"));
    expect(entry.request.method).toBe("GET");
    expect(entry.response.status).toBe(200);
    expect(entry.response.content.text).toContain('"id":7');

    await tui.eval("clear");
    await tui.notSee("/api/orders");
    await tui.eval(`har import ${file}`);
    await tui.highlight("/api/orders 200");
    await tui.type("l");
    await tui.highlight("Response:");
  await tui.type("l");
  await tui.highlight("Response Body");
    await tui.type("l");
    await tui.see("0: {…} 1 key");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("a WebSocket shows up as a request with its messages", async () => {
  await using site = serveSite({ "/": html("Chat") }, { echo: "/socket" });
  await using page = await openPage(site.url("/"));
  await using tui = await startTui("Chat");
  await tui.see("[attached] Chat");
  await tui.type(" n");
  await page.evaluate(`new Promise((done) => {
    const ws = new WebSocket(location.origin.replace('http', 'ws') + '/socket');
    ws.onopen = () => ws.send('hello');
    ws.onmessage = done;
  })`);

  await tui.highlight("/socket 101");
  await tui.type("l");
  await tui.highlight("Messages");
  await tui.type("l");
  await tui.see("↑ hello");
  await tui.see("↓ echo: hello");
});
