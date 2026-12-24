import { expect, test } from "bun:test";
import { html, openPage, serveSite, startTui } from "./testing/harness.tsx";

const script = (body: string) => () => new Response(body, { headers: { "content-type": "text/javascript" } });

test(":break click pauses before the click handler runs and :continue lets it finish", async () => {
  await using site = serveSite({
    "/": html("Pay", '<button>Pay</button><script src="/pay.js"></script>'),
    "/pay.js": script("document.querySelector('button').onclick = () => {\n  document.title = 'paid';\n};\n"),
  });
  await using page = await openPage(site.url("/"));
  await using tui = await startTui("Pay");
  await tui.see("[attached] Pay");

  await tui.eval("break click");
  await tui.see("Break on click");
  const clicked = page.click("button");
  await tui.see("Paused on click");
  await tui.see("pay.js:2");

  await tui.eval("continue");
  await clicked;
  expect(await page.title()).toBe("paid");
  await tui.eval("unbreak");
  await page.click("button");
  expect(await page.title()).toBe("paid");
});

test(":break fetch pauses on a matching request only", async () => {
  await using site = serveSite({
    "/": html(
      "Orders",
      `<button id="other">Other</button><button id="pay">Pay</button>
       <script>
         other.onclick = () => fetch('/api/stock');
         pay.onclick = () => fetch('/api/pay');
       </script>`,
    ),
    "/api/stock": () => Response.json({}),
    "/api/pay": () => Response.json({}),
  });
  await using page = await openPage(site.url("/"));
  await using tui = await startTui("Orders");
  await tui.see("[attached] Orders");

  await tui.eval("break fetch /api/pay");
  await page.click("#other");
  const paid = page.click("#pay");
  await tui.see("Paused on fetch");
  await tui.see("/api/pay");
  await tui.notSee("/api/stock");
  await tui.eval("continue");
  await paid;
});

test(":break dom pauses when the selected element changes", async () => {
  await using site = serveSite({
    "/": html(
      "Cart",
      `<ul id="cart"></ul><button>Add</button>
       <script>document.querySelector('button').onclick = () => cart.append(document.createElement('li'));</script>`,
    ),
  });
  await using page = await openPage(site.url("/"));
  await using tui = await startTui("Cart");
  await tui.see("[attached] Cart");
  await tui.type(" e");
  await tui.highlight('id="cart"');

  await tui.eval("break dom");
  await tui.see("Break on DOM change");
  const added = page.click("button");
  await tui.see("Paused on DOM change");
  await tui.eval("continue");
  await added;
});
