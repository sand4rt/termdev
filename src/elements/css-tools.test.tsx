import { expect, test } from "bun:test";
import { html, openPage, serveSite, startTui } from "../testing/harness.tsx";

type Page = Awaited<ReturnType<typeof openPage>>;
const card = (page: Page, expression: string) =>
  page.evaluate<string>(`(() => { const card = document.querySelector(".card"); return ${expression}; })()`);

test(":class adds, removes and toggles classes on the selected element", async () => {
  await using site = serveSite({ "/": html("Classes", '<div class="card">Card</div>') });
  await using page = await openPage(site.url("/"));
  await using tui = await startTui("Classes");
  await tui.see("[attached] Classes");
  await tui.type(" e");
  await tui.highlight('class="card"');

  await tui.eval("class add active");
  await tui.see('class="card active"');
  expect(await page.evaluate<string>("document.querySelector('div').className")).toBe("card active");
  await tui.eval("class remove card");
  await tui.see('class="active"');
  await tui.eval("class toggle active");
  await tui.notSee('class="active"');
  expect(await page.evaluate<string>("document.querySelector('div').className")).toBe("");
});

test("the Styles pane draws the selected element's box model", async () => {
  await using site = serveSite({
    "/": html(
      "Box",
      `<style>.card{width:100px;height:20px;margin:8px;padding:4px;border:2px solid}</style><div class="card"></div>`,
    ),
  });
  await using _page = await openPage(site.url("/"));
  await using tui = await startTui("Box");
  await tui.see("[attached] Box");
  await tui.type(" e");
  await tui.highlight('class="card"');

  await tui.see("margin 8");
  await tui.see("border 2");
  await tui.see("padding 4");
  await tui.see("100 × 20");
});

test("the page previews a declaration while typing and Escape puts it back", async () => {
  await using site = serveSite({ "/": html("Preview", '<div class="card" style="color: red">hi</div>') });
  await using page = await openPage(site.url("/"));
  await using tui = await startTui("Preview");
  await tui.see("[attached] Preview");
  await tui.type(" e");
  await tui.highlight('class="card"');
  tui.press("\t");
  await tui.highlight("color: red;");

  tui.enter();
  tui.press("u", { ctrl: true });
  await tui.type("color: blue");
  const deadline = Date.now() + 3000;
  while ((await card(page, "getComputedStyle(card).color")) !== "rgb(0, 0, 255)" && Date.now() < deadline)
    await Bun.sleep(20);
  expect(await card(page, "getComputedStyle(card).color")).toBe("rgb(0, 0, 255)");

  tui.escape();
  await tui.see("color: red;");
  expect(await card(page, "getComputedStyle(card).color")).toBe("rgb(255, 0, 0)");
  // The preview is not an undoable change.
  tui.press("u");
  await tui.see("color: red;");
});
