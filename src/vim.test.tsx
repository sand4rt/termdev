import { expect, test } from "bun:test";
import { clipboard, html, openPage, serveSite, startTui } from "./testing/harness.tsx";

const styled = '<style>.card{margin:8px}</style><div class="card"></div>';

test("switch panels with gt, gT and Space plus the panel letter", async () => {
  await using site = serveSite({ "/": html("Tabs"), "/orders": () => Response.json([]) });
  await using page = await openPage(site.url("/"));
  await using tui = await startTui("Tabs");
  await tui.see("[attached] Tabs");
  await page.evaluate(`console.log('page ready'); fetch('/orders')`);
  await tui.selected("page ready");

  await tui.type("gt");
  await tui.selected("/orders");
  await tui.type("gT");
  await tui.selected("page ready");
  await tui.type(" n");
  await tui.selected("/orders");
  await tui.type(" l");
  await tui.selected("page ready");
  // Plain letters no longer switch panels.
  await tui.type("n");
  await tui.selected("page ready");
});

test("/ jumps to a match without hiding the rest, n and N move between matches", async () => {
  await using site = serveSite({ "/": html("Search") });
  await using page = await openPage(site.url("/"));
  await using tui = await startTui("Search");
  await tui.see("[attached] Search");
  await page.evaluate(`['apple 1', 'pear', 'apple 2', 'apple 3'].forEach((m) => console.log(m))`);
  await tui.selected("apple 3");

  tui.press("/");
  await tui.type("apple");
  tui.enter();
  await tui.selected("apple 1");
  await tui.see("pear");
  await tui.type("n");
  await tui.selected("apple 2");
  await tui.type("N");
  await tui.selected("apple 1");
  await tui.type("N");
  await tui.selected("apple 3");
});

test("l expands and h collapses the selected value", async () => {
  await using site = serveSite({ "/": html("Tree") });
  await using page = await openPage(site.url("/"));
  await using tui = await startTui("Tree");
  await tui.see("[attached] Tree");
  await page.evaluate(`console.log('user', { name: 'Ada Lovelace' })`);
  await tui.selected("user");

  // The row count next to the tabs shows the arguments appearing and disappearing.
  await tui.see("(1-3/3)");
  await tui.type("l");
  await tui.see("(1-5/5)");
  await tui.type("l");
  await tui.see("(1-5/5)");
  await tui.type("h");
  await tui.see("(1-3/3)");
});

test("V selects several logs and y copies them", async () => {
  await using site = serveSite({ "/": html("Visual") });
  await using page = await openPage(site.url("/"));
  await using copied = await clipboard();
  await using tui = await startTui("Visual");
  await tui.see("[attached] Visual");
  await page.evaluate(`for (let i = 1; i <= 4; i++) console.log('step ' + i)`);
  await tui.selected("step 4");

  await tui.type("k");
  await tui.type("V");
  await tui.see("VISUAL");
  await tui.type("2k");
  await tui.selected("step 1");
  await tui.type("y");
  await tui.notSee("VISUAL");

  const text = await copied.pasted();
  expect(text).toContain("step 1");
  expect(text).toContain("step 3");
  expect(text).not.toContain("step 4");
});

test("yy copies and dd deletes the selected storage item", async () => {
  await using site = serveSite({
    "/": html("Operators", `<script>localStorage.setItem("theme", "dark"); localStorage.setItem("lang", "en")</script>`),
  });
  await using page = await openPage(site.url("/"));
  await using copied = await clipboard();
  await using tui = await startTui("Operators");
  await tui.see("[attached] Operators");
  await tui.type(" a");
  await tui.highlight("theme = dark");

  await tui.type("yy");
  expect(await copied.pasted()).toContain("dark");
  await tui.type("dd");
  await tui.notSee("theme = dark");
  await tui.see("lang = en");
  expect(await page.evaluate(`localStorage.getItem("theme")`)).toBeNull();
}, 20_000);

test("cc changes the selected CSS declaration and . repeats an increment", async () => {
  await using site = serveSite({ "/": html("Change CSS", styled) });
  await using page = await openPage(site.url("/"));
  await using tui = await startTui("Change CSS");
  await tui.see("[attached] Change CSS");
  await tui.type(" e");
  await tui.highlight('class="card"');
  tui.press("\t");
  await tui.highlight("margin: 8px;");

  tui.press("a", { ctrl: true });
  await tui.see("margin: 9px;");
  await tui.type(".");
  await tui.see("margin: 10px;");
  await tui.type(".");
  await tui.see("margin: 11px;");

  await tui.type("cc");
  tui.press("u", { ctrl: true });
  await tui.type("margin: 2px");
  tui.enter();
  await tui.see("margin: 2px;");
  expect(await page.evaluate<string>(`getComputedStyle(document.querySelector(".card")).marginTop`)).toBe("2px");
});

test("a key popup lists what can follow Space and g", async () => {
  await using site = serveSite({ "/": html("Popup") });
  await using _page = await openPage(site.url("/"));
  await using tui = await startTui("Popup");
  await tui.see("[attached] Popup");

  tui.press(" ");
  await tui.see("breakpoint");
  await tui.see("Network");
  tui.escape();
  await tui.notSee("breakpoint");
  tui.press("g");
  await tui.see("next tab");
  await tui.see("source");
  tui.escape();
  await tui.notSee("next tab");
});
