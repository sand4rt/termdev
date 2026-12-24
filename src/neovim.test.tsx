import { expect, test } from "bun:test";
import { html, openPage, serveSite, startTui } from "./testing/harness.tsx";
import { desktop } from "./testing/neovim.ts";

const script = (body: string) => () => new Response(body, { headers: { "content-type": "text/javascript" } });

test("cc edits the selected element in Neovim and keeps its replacement selected", async () => {
  await using site = serveSite({
    "/": html("Edit HTML", '<main><button id="buy">Buy</button><span>Other</span></main>'),
  });
  await using machine = await desktop();
  const editor = await machine.openNeovim("shop", { "index.html": "" });
  await using page = await openPage(site.url("/"));
  await using tui = await startTui("Edit HTML");
  await tui.see("[attached] Edit HTML");
  await tui.type(" e");
  await tui.eval("inspect #buy");
  await tui.selected('id="buy"');
  await tui.type("cc");
  expect(await editor.shows("draft.html:1")).toBe("draft.html:1");
  editor.command("%s/button/strong/g");
  editor.command("write");
  await tui.selected('<strong id="buy"');
  expect(await page.evaluate<string>(`document.querySelector('main').innerHTML`)).toBe(
    '<strong id="buy">Buy</strong><span>Other</span>',
  );
}, 20_000);

test("quitting an HTML draft discards changes and Enter still expands the element", async () => {
  await using site = serveSite({ "/": html("Cancel HTML", '<div id="card">Original</div>') });
  await using machine = await desktop();
  const editor = await machine.openNeovim("shop", { "index.html": "" });
  await using page = await openPage(site.url("/"));
  await using tui = await startTui("Cancel HTML");
  await tui.see("[attached] Cancel HTML");
  await tui.type(" e");
  await tui.highlight('id="card"');
  await tui.type("cc");
  expect(await editor.shows("draft.html:1")).toBe("draft.html:1");
  editor.write("<div>Discard me</div>");
  editor.command("quit!");
  await tui.see("HTML edit cancelled");
  tui.enter();
  await tui.see('"Original"');
  expect(await page.evaluate<string>(`document.querySelector('#card').textContent`)).toBe("Original");
}, 20_000);

test("saving a stale HTML draft preserves changes made by the page", async () => {
  await using site = serveSite({ "/": html("Live HTML", '<div id="counter">1</div>') });
  await using machine = await desktop();
  const editor = await machine.openNeovim("shop", { "index.html": "" });
  await using page = await openPage(site.url("/"));
  await using tui = await startTui("Live HTML");
  await tui.see("[attached] Live HTML");
  await tui.type(" e");
  await tui.highlight('id="counter"');
  await tui.type("cc");
  expect(await editor.shows("draft.html:1")).toBe("draft.html:1");
  await page.evaluate(`document.querySelector('#counter').textContent = '2'`);
  editor.write('<div id="counter">3</div>');
  editor.command("write");
  await tui.see("Element changed while editing");
  expect(await page.evaluate<string>(`document.querySelector('#counter').textContent`)).toBe("2");
}, 20_000);

test("gd jumps to the failing line in the Neovim already open on that project", async () => {
  const source = "document.querySelector('button').onclick = () => {\n  console.error('card declined');\n};\n";
  await using site = serveSite({
    "/": html("Pay page", '<button>Pay</button><script type="module" src="/src/pay.js"></script>'),
    "/src/pay.js": script(source),
  });
  await using machine = await desktop();
  const other = await machine.openNeovim("blog", { "src/post.js": "// unrelated\n" });
  const shop = await machine.openNeovim("shop", { "src/pay.js": source });
  await using page = await openPage(site.url("/"));
  await using tui = await startTui("Pay page");
  await tui.see("[attached] Pay page");
  await page.click("button");
  await tui.selected("card declined");

  await tui.type("gd");

  expect(await shop.shows("pay.js:2")).toBe("pay.js:2");
  expect(other.cursor()).toBe(":1");
}, 20_000);

test("gd follows a dev server's inline source map to the TypeScript line", async () => {
  // As served by Vite and friends: the types are gone, so the error moved from line 6 to line 2.
  const original =
    "type Cart = {\n  total: number;\n};\n\nconst cart: Cart = { total: 0 };\ndocument.querySelector('button')!.onclick = () => console.error('empty cart', cart.total);\n";
  const served =
    "const cart = { total: 0 };\ndocument.querySelector('button').onclick = () => console.error('empty cart', cart.total);\n";
  const map = { version: 3, sources: ["cart.ts"], names: [], mappings: "AAIA;AACA" };
  const inline = `//# sourceMappingURL=data:application/json;base64,${Buffer.from(JSON.stringify(map)).toString("base64")}\n`;
  await using site = serveSite({
    "/": html("Cart page", '<button>Buy</button><script type="module" src="/src/cart.ts"></script>'),
    "/src/cart.ts": script(served + inline),
  });
  await using machine = await desktop();
  const editor = await machine.openNeovim("shop", { "src/cart.ts": original });
  await using page = await openPage(site.url("/"));
  await using tui = await startTui("Cart page");
  await tui.see("[attached] Cart page");
  await page.click("button");
  await tui.selected("empty cart");

  await tui.type("gd");

  expect(await editor.shows("cart.ts:6")).toBe("cart.ts:6");
}, 20_000);

test("run the selected lines from Neovim in the attached page", async () => {
  await using site = serveSite({ "/": html("Scratch page") });
  await using machine = await desktop();
  const editor = await machine.openNeovim("shop", { "notes.js": "" });
  await using page = await openPage(site.url("/"));
  await using tui = await startTui("Scratch page");
  await tui.see("[attached] Scratch page");

  editor.command("edit notes.js");
  editor.write("document.title = 'from nvim';\nconsole.log('ran', 6 * 7);\nthrow Error('not selected');");
  editor.command("1,2WebDevToolsRun");

  await tui.see("ran 42");
  expect(await page.title()).toBe("from nvim");
  await tui.notSee("not selected");
  const deadline = Date.now() + 3000;
  while (!editor.message().includes("undefined") && Date.now() < deadline) await Bun.sleep(20);
  expect(editor.message()).toContain("undefined");
}, 20_000);

test("gd on a CSS rule opens its stylesheet at that rule", async () => {
  const css = "body {\n  margin: 0;\n}\n\n.card {\n  padding: 4px;\n}\n";
  await using site = serveSite({
    "/": html("Styled page", '<link rel="stylesheet" href="/src/app.css"><div class="card">hi</div>'),
    "/src/app.css": () => new Response(css, { headers: { "content-type": "text/css" } }),
  });
  await using machine = await desktop();
  const editor = await machine.openNeovim("shop", { "src/app.css": css });
  await using _page = await openPage(site.url("/"));
  await using tui = await startTui("Styled page");
  await tui.see("[attached] Styled page");
  await tui.type(" e");
  await tui.highlight('class="card"');
  tui.press("\t");
  await tui.highlight("padding: 4px;");

  await tui.type("gd");

  expect(await editor.shows("app.css:5")).toBe("app.css:5");
}, 20_000);
