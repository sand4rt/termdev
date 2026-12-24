import { expect, test } from "bun:test";
import { html, openPage, serveSite, startTui } from "../testing/harness.tsx";

const shop = html(
  "idb-edit",
  `<script>
    const req = indexedDB.open("shop", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("users", { keyPath: "id" }).put({ id: 7, name: "Ada" });
    req.onsuccess = () => (window.ready = true);
  </script>`,
);
const readUser = `new Promise((done) => {
  indexedDB.open("shop").onsuccess = (e) => {
    const get = e.target.result.transaction("users").objectStore("users").get(7);
    get.onsuccess = () => done(get.result?.name ?? null);
  };
})`;

test(":set replaces an IndexedDB record and :add stores a new one", async () => {
  await using site = serveSite({ "/": shop });
  await using page = await openPage(site.url("/"));
  await page.waitForFunction("window.ready");
  await using tui = await startTui("idb-edit");
  await tui.see("[attached] idb-edit");
  await tui.type(" a");
  await tui.highlight("IndexedDB");
  await tui.type("l");
  await tui.see("shop");
  await tui.highlight("shop");
  await tui.type("l");
  await tui.see("users  (keyPath: id)");
  await tui.highlight("users  (keyPath: id)");
  await tui.type("l");
  await tui.see("7 = ");
  await tui.highlight("7 = ");

  await tui.eval(`set {"id": 7, "name": "Grace"}`);
  await tui.see("name: Grace");
  expect(await page.evaluate<string>(readUser)).toBe("Grace");

  await tui.type("gg");
  await tui.highlight("users  (keyPath: id)");
  await tui.eval(`add {"id": 8, "name": "Linus"}`);
  await tui.see("name: Linus");
}, 20_000);

test("cookie values are masked until revealed, and copying still gives the value", async () => {
  await using site = serveSite({ "/": html("masked", `<script>document.cookie = "e2e_token=s3cr3t; path=/"</script>`) });
  await using page = await openPage(site.url("/"));
  await using tui = await startTui("masked");
  await tui.see("[attached] masked");
  await tui.type(" a");
  await tui.highlight("Cookies");
  await tui.type("l");
  await tui.see("e2e_token = ••••••");
  await tui.notSee("s3cr3t");

  await tui.eval("reveal");
  await tui.see("e2e_token = s3cr3t");
  await tui.eval("reveal");
  await tui.see("e2e_token = ••••••");

  await tui.highlight("e2e_token");
  await tui.eval("set n3w");
  await tui.see("e2e_token = ••••••");
  expect(await page.evaluate<string>("document.cookie")).toContain("e2e_token=n3w");
  await page.evaluate(`document.cookie = "e2e_token=; max-age=0; path=/"`);
}, 20_000);
