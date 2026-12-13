import { expect, test } from "bun:test";
import { html, openPage, serveSite, startTui } from "../testing/harness.tsx";

// Page titles show up in the browser-tab sidebar, so keep them distinct from Application row labels.

async function eventually<T>(read: () => Promise<T>, ok: (v: T) => boolean, timeoutMs = 5_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let value = await read();
  while (!ok(value) && Date.now() < deadline) {
    await Bun.sleep(50);
    value = await read();
  }
  return value;
}

test("shows the Application sidebar sections", async () => {
  await using site = serveSite({ "/": html("sections-test") });
  await using _page = await openPage(site.url("/"));
  await using tui = await startTui("sections-test");
  await tui.see("[attached] sections-test");

  tui.press("a");
  for (const section of [
    "Manifest",
    "Service workers",
    "Local storage",
    "Session storage",
    "Extension storage",
    "IndexedDB",
    "Cookies",
    "Private state tokens",
    "Interest groups",
    "Shared storage",
    "Cache storage",
    "Storage buckets",
    "Back/forward cache",
    "Background fetch",
    "Background sync",
    "Bounce tracking mitigations",
    "Notifications",
    "Payment handler",
    "Periodic background sync",
    "Speculative loads",
    "Push messaging",
    "Reporting API",
  ]) {
    await tui.see(section);
  }
}, 20_000);

test("reads a JSON value from local storage", async () => {
  await using site = serveSite({
    "/": html("prefs-test", `<script>localStorage.setItem("prefs", JSON.stringify({ theme: "dark" }))</script>`),
  });
  await using _page = await openPage(site.url("/"));
  await using tui = await startTui("prefs-test");
  await tui.see("[attached] prefs-test");

  tui.press("a");
  await tui.highlight("Local storage");
  tui.press("z");
  await tui.see('prefs = {"theme":"dark"}');
  await tui.highlight('prefs = {"theme":"dark"}');
  tui.press("z");
  await tui.see('"theme": "dark"');
}, 20_000);

test("picks up local storage changes while open", async () => {
  await using site = serveSite({ "/": html("live-test") });
  await using page = await openPage(site.url("/"));
  await using tui = await startTui("live-test");
  await tui.see("[attached] live-test");

  tui.press("a");
  await tui.highlight("Local storage");
  tui.press("z");
  await tui.see("(empty)");

  await page.evaluate(`localStorage.setItem("cart", "3 items")`);
  await tui.see("cart = 3 items");
}, 20_000);

test("deletes a session storage item", async () => {
  await using site = serveSite({
    "/": html("session-test", `<script>sessionStorage.setItem("draft", "hello")</script>`),
  });
  await using page = await openPage(site.url("/"));
  await using tui = await startTui("session-test");
  await tui.see("[attached] session-test");

  tui.press("a");
  await tui.highlight("Session storage");
  tui.press("z");
  await tui.see("draft = hello");
  await tui.highlight("draft = hello");
  tui.press("x");
  await tui.notSee("draft = hello");
  expect(await page.evaluate(`sessionStorage.getItem("draft")`)).toBeNull();
}, 20_000);

test("inspects and deletes a cookie", async () => {
  // Cookies are shared by every localhost port, so use a name unique to this test.
  await using site = serveSite({ "/": html("cookie-test", `<script>document.cookie = "e2e_sid=abc123"</script>`) });
  await using page = await openPage(site.url("/"));
  await using tui = await startTui("cookie-test");
  await tui.see("[attached] cookie-test");

  tui.press("a");
  await tui.highlight("Cookies");
  tui.press("z");
  await tui.see("e2e_sid = abc123");
  await tui.highlight("e2e_sid = abc123");
  tui.press("z");
  await tui.see("domain=localhost; path=/; session");

  tui.press("x");
  await tui.notSee("e2e_sid = abc123");
  expect(await page.evaluate<string>("document.cookie")).not.toContain("e2e_sid");
}, 20_000);

test("browses IndexedDB records", async () => {
  await using site = serveSite({
    "/": html(
      "idb-test",
      `<script>
        const req = indexedDB.open("shop", 2);
        req.onupgradeneeded = () =>
          req.result.createObjectStore("users", { keyPath: "id" }).put({ id: 7, name: "Ada" });
        req.onsuccess = () => (window.ready = true);
      </script>`,
    ),
  });
  await using page = await openPage(site.url("/"));
  await page.waitForFunction("window.ready");
  await using tui = await startTui("idb-test");
  await tui.see("[attached] idb-test");

  tui.press("a");
  await tui.highlight("IndexedDB");
  tui.press("z");
  await tui.see("shop");
  await tui.highlight("shop");
  tui.press("z");
  await tui.see("version = 2");
  await tui.highlight("users  (keyPath: id)");
  tui.press("z");
  await tui.see("7 = Object {id: 7, name: Ada}");
}, 20_000);

test("lists Cache Storage entries", async () => {
  await using site = serveSite({
    "/": html(
      "cache-test",
      `<script>
        caches.open("assets-v1")
          .then((c) => c.put("/app.js", new Response("1", { status: 200 })))
          .then(() => (window.ready = true));
      </script>`,
    ),
  });
  await using page = await openPage(site.url("/"));
  await page.waitForFunction("window.ready");
  await using tui = await startTui("cache-test");
  await tui.see("[attached] cache-test");

  tui.press("a");
  await tui.highlight("Cache storage");
  tui.press("z");
  await tui.see("assets-v1");
  await tui.highlight("assets-v1");
  tui.press("z");
  await tui.see(`200 GET ${site.url("/app.js")}`);
}, 20_000);

test("shows storage usage and clears site data", async () => {
  await using site = serveSite({
    "/": html("usage-test", `<script>localStorage.setItem("big", "x".repeat(5000))</script>`),
  });
  await using page = await openPage(site.url("/"));
  await using tui = await startTui("usage-test");
  await tui.see("[attached] usage-test");

  tui.press("a");
  // "Storage" is both a group and a section; the section is the row after "Service workers".
  await tui.highlight("Service workers");
  tui.press("j");
  tui.press("z");
  await tui.see(`origin = ${new URL(site.url("/")).origin}`);
  await tui.see("usage = ");

  await tui.highlight("» clear site data (Enter)");
  tui.enter();
  expect(await eventually(() => page.evaluate<number>("localStorage.length"), (n) => n === 0)).toBe(0);
}, 20_000);

test("shows the frame tree", async () => {
  await using site = serveSite({
    "/": html("frames-test", `<iframe src="/widget"></iframe>`),
    "/widget": html("widget"),
  });
  await using _page = await openPage(site.url("/"));
  await using tui = await startTui("frames-test");
  await tui.see("[attached] frames-test");

  tui.press("a");
  await tui.see("top");
  await tui.highlight("top");
  tui.press("z");
  await tui.see(`url = ${site.url("/")}`);
  await tui.highlight("/widget");
  tui.press("z");
  await tui.see(`url = ${site.url("/widget")}`);
}, 20_000);

test("reports when there is no manifest", async () => {
  await using site = serveSite({ "/": html("no-pwa-test") });
  await using _page = await openPage(site.url("/"));
  await using tui = await startTui("no-pwa-test");
  await tui.see("[attached] no-pwa-test");

  tui.press("a");
  await tui.highlight("Manifest");
  tui.press("z");
  await tui.see("(no manifest detected)");
}, 20_000);

test("reads the web app manifest", async () => {
  await using site = serveSite({
    "/": html("pwa-test", `<link rel="manifest" href="/app.webmanifest">`),
    "/app.webmanifest": () =>
      Response.json({ name: "Todo App", start_url: "/", display: "standalone" }),
  });
  await using _page = await openPage(site.url("/"));
  await using tui = await startTui("pwa-test");
  await tui.see("[attached] pwa-test");

  tui.press("a");
  await tui.highlight("Manifest");
  tui.press("z");
  await tui.see(`url = ${site.url("/app.webmanifest")}`);
  await tui.see("name = Todo App");
  await tui.see("display = standalone");
}, 20_000);
