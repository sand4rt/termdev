import { expect, test } from "bun:test";
import { html, openPage, serveSite, startTui } from "./testing/harness.tsx";

test("preview a narrow layout and restore the original browser size", async () => {
  await using site = serveSite({
    "/": html("Responsive navigation", `<style>@media (max-width: 480px) { nav { display: none } }</style><nav>Products</nav>`),
  });
  await using page = await openPage(site.url("/"));
  await using tui = await startTui("Responsive navigation");
  await tui.see("[attached] Responsive navigation");
  const original = await page.evaluate<number>("innerWidth");
  expect(await page.isVisible("nav")).toBe(true);

  await tui.eval("viewport 390x844");
  await page.waitForSelector("nav", { state: "hidden" });
  expect(await page.evaluate<number[]>("[innerWidth, innerHeight]")).toEqual([390, 844]);

  await tui.eval("viewport reset");
  await page.waitForSelector("nav", { state: "visible" });
  expect(await page.evaluate<number>("innerWidth")).toBe(original);
});
