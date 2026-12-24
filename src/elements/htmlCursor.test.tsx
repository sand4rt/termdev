import { expect, test } from "bun:test";
import { html, openPage, serveSite, startTui } from "../testing/harness.tsx";

test("cw changes only the suffix at the cursor; ciw changes the whole word", async () => {
  await using site = serveSite({ "/": html("Midword", '<div class="sunrise card"></div>') });
  await using page = await openPage(site.url("/"));
  await using tui = await startTui("Midword");
  await tui.see("[attached] Midword");
  await tui.type(" e");
  await tui.highlight('class="sunrise card"');
  await tui.type("04w3lcwset");
  tui.escape();
  await tui.selected('class="sunset card"');
  await tui.type("hhciwmoon");
  tui.escape();
  await tui.selected('class="moon card"');
  expect(await page.evaluate<string>(`document.querySelector('div').className`)).toBe("moon card");
});

test("ciq changes just the quoted value under the cursor, including spaces", async () => {
  await using site = serveSite({ "/": html("Quotes", '<div id="keep" title="two words">Text</div>') });
  await using page = await openPage(site.url("/"));
  await using tui = await startTui("Quotes");
  await tui.see("[attached] Quotes");
  await tui.type(" e");
  await tui.highlight('title="two words"');
  await tui.type("08wlciqnew title");
  await tui.selected('id="keep" title="new title"');
  tui.escape();
  await tui.notSee("-- INSERT --");
  expect(await page.evaluate<string>(`document.querySelector('#keep').title`)).toBe("new title");
});

test("cit replaces the enclosing tag's contents from a text row and keeps the element", async () => {
  await using site = serveSite({ "/": html("Inside tag", '<p id="keep">Hello <b>world</b></p><p>Next</p>') });
  await using page = await openPage(site.url("/"));
  await using tui = await startTui("Inside tag");
  await tui.see("[attached] Inside tag");
  await tui.type(" e");
  await tui.highlight('id="keep"');
  tui.enter();
  await tui.see('"Hello"');
  await tui.type("jwlcit<em>Hi</em>");
  await tui.see("-- INSERT --");
  tui.escape();
  await page.waitForSelector("#keep > em");
  await tui.selected('id="keep"');
  expect(await page.evaluate<string>(`document.body.innerHTML`)).toBe('<p id="keep"><em>Hi</em></p><p>Next</p>');
});

test("cit on a collapsed tag does not overwrite changes made by the page", async () => {
  await using site = serveSite({ "/": html("Live tag", '<div id="live">Before</div>') });
  await using page = await openPage(site.url("/"));
  await using tui = await startTui("Live tag");
  await tui.see("[attached] Live tag");
  await tui.type(" e");
  await tui.highlight('id="live"');
  await tui.type("citDraft");
  await tui.selected('<div id="live">Draft</div>');
  await page.evaluate(`document.querySelector('#live').textContent = 'Live'`);
  tui.escape();
  await tui.see("Element changed while editing");
  expect(await page.evaluate<string>(`document.querySelector('#live').textContent`)).toBe("Live");
});

test("word motions and cw change one attribute word inline, Esc applies it", async () => {
  await using site = serveSite({ "/": html("Words", '<div class="old card">Hello</div>') });
  await using page = await openPage(site.url("/"));
  await using tui = await startTui("Words");
  await tui.see("[attached] Words");
  await tui.type(" e");
  await tui.highlight('class="old card"');
  await tui.type("04weblhcwnew");
  await tui.see("-- INSERT --");
  await tui.selected('class="new card"');
  expect(await page.evaluate<string>(`document.querySelector('div').className`)).toBe("old card");
  tui.escape();
  await page.waitForSelector("div.new.card");
  await tui.notSee("-- INSERT --");
  await tui.type("wcwdiscard");
  tui.press("u", { ctrl: true });
  await tui.selected('class="new card"');
  expect(await page.evaluate<string>(`document.querySelector('div').className`)).toBe("new card");
});

test("cw edits real text without losing hidden whitespace or siblings", async () => {
  await using site = serveSite({ "/": html("Text words", '<p id="intro">   Hello   world!  <em>Next</em></p>') });
  await using page = await openPage(site.url("/"));
  await using tui = await startTui("Text words");
  await tui.see("[attached] Text words");
  await tui.type(" e");
  await tui.highlight('id="intro"');
  tui.enter();
  await tui.see('"Hello world!"');
  await tui.type("j$2bcwVim");
  tui.enter();
  await tui.selected('"Hello Vim!"');
  expect(await page.evaluate<string>(`document.querySelector('p').innerHTML`)).toBe("   Hello   Vim!  <em>Next</em>");
});

test("Ctrl-w moves between the DOM and Styles; cw renames the tag and follows it", async () => {
  await using site = serveSite({ "/": html("Panes", '<div style="color: red">Hello</div>') });
  await using page = await openPage(site.url("/"));
  await using tui = await startTui("Panes", { sidebar: false });
  await tui.see("[attached] Panes");
  await tui.type(" e");
  await tui.highlight('style="color: red"');
  tui.press("w", { ctrl: true });
  tui.press("l");
  await tui.highlight("color: red;");
  tui.press("w", { ctrl: true });
  tui.press("h");
  await tui.selected('style="color: red"');
  await tui.type("0wcwsection");
  tui.escape();
  await tui.selected("<section");
  expect(await page.evaluate<string>(`document.querySelector('section').textContent`)).toBe("Hello");
});
