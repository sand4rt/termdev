import { expect, test } from "bun:test";
import { html, openPage, serveSite, startTui } from "../testing/harness.tsx";

type Page = Awaited<ReturnType<typeof openPage>>;
const cardStyle = (page: Page, prop: string) =>
  page.evaluate<string>(`getComputedStyle(document.querySelector(".card")).${prop}`);

test("adjust a margin, undo and redo it on the rendered page", async () => {
  await using site = serveSite({ "/": html("Numeric CSS", '<style>.card{margin:8px}</style><div class="card"></div>') });
  await using page = await openPage(site.url("/"));
  await using tui = await startTui("Numeric CSS");
  await tui.see("[attached] Numeric CSS");
  tui.press(" ");
  tui.press("e");
  await tui.highlight('class="card"');
  await tui.see("margin: 8px;");
  tui.press("\t");
  await tui.highlight("margin: 8px;");
  tui.press("a", { ctrl: true });
  await tui.see("margin: 9px;");
  expect(await cardStyle(page, "marginTop")).toBe("9px");
  tui.press("u");
  await tui.see("margin: 8px;");
  expect(await cardStyle(page, "marginTop")).toBe("8px");
  tui.press("r", { ctrl: true });
  await tui.see("margin: 9px;");
  expect(await cardStyle(page, "marginTop")).toBe("9px");
});

test("shows and edits the styles of the selected element", async () => {
  await using site = serveSite({
    "/": html(
      "Styles Page",
      `<style>.card { padding: 4px; }</style><div class="card" style="color: red">hi</div>`,
    ),
  });
  await using page = await openPage(site.url("/"));
  await using tui = await startTui("Styles Page");
  await tui.see("[attached] Styles Page");

  tui.press(" ");
  tui.press("e");
  await tui.see("Styles");
  await tui.highlight('class="card"');
  await tui.see(".card {");
  await tui.see("padding: 4px;");
  await tui.see("user agent stylesheet");

  // Edit an inline declaration.
  tui.press("\t");
  await tui.highlight("color: red;");
  tui.enter();
  tui.press("u", { ctrl: true });
  await tui.type("color: blue");
  tui.enter();
  await tui.see("color: blue;");
  expect(await cardStyle(page, "color")).toBe("rgb(0, 0, 255)");

  // Toggle it off: kept as a comment, like Chrome.
  tui.press("t");
  await tui.see('style="/* color: blue; */"');
  expect(await cardStyle(page, "color")).toBe("rgb(0, 0, 0)");

  // Add a declaration to a stylesheet rule.
  await tui.highlight("padding: 4px;");
  tui.press("i");
  await tui.type("margin: 7px");
  tui.enter();
  await tui.see("margin: 7px;");
  expect(tui.screen()).toContain("margin: 7px;");
  expect(await cardStyle(page, "marginTop")).toBe("7px");

  // Delete it again.
  await tui.highlight("margin: 7px;");
  tui.press("x");
  await tui.notSee("margin: 7px;");
});
