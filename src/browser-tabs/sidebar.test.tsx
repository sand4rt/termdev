import { test } from "bun:test";
import { html, openPage, serveSite, startTui } from "../testing/harness.tsx";

test("can start with the sidebar hidden", async () => {
  await using site = serveSite({
    "/inspected": html("Inspected page"),
    "/other": html("Unrelated tab"),
  });
  await using _inspected = await openPage(site.url("/inspected"));
  await using _other = await openPage(site.url("/other"));
  await using tui = await startTui("Inspected page", { sidebar: false });

  await tui.see("[attached] Inspected page");
  await tui.notSee("Unrelated tab");

  tui.press(" ");
  tui.press("t");
  await tui.see("Unrelated tab");
});

test("opening a tab closes the sidebar", async () => {
  await using site = serveSite({
    "/first": html("First tab"),
    "/second": html("Second tab"),
  });
  await using _first = await openPage(site.url("/first"));
  await using _second = await openPage(site.url("/second"));
  await using tui = await startTui();

  await tui.see("First tab");
  await tui.see("Second tab");
  await tui.highlight("Second tab");
  tui.enter();
  await tui.see("[attached] Second tab");
  await tui.notSee("First tab");
});
