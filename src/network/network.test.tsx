import { test } from "bun:test";
import { html, openPage, serveSite, startTui } from "../testing/harness.tsx";

test("reads why a request failed", async () => {
  await using site = serveSite({
    "/checkout": html(
      "Checkout",
      `<button id="submit">Submit</button>
       <script>
         submit.onclick = () =>
           fetch("/api/checkout", { method: "POST", body: JSON.stringify({ email: "" }) });
       </script>`,
    ),
    "/api/checkout": () =>
      Response.json({ error: "email must not be empty" }, { status: 422 }),
  });
  await using page = await openPage(site.url("/checkout"));
  await using tui = await startTui("Checkout");
  await tui.see("[attached] Checkout");

  await page.click("#submit");
  tui.press("n");
  await tui.see("/api/checkout");

  tui.press("/");
  await tui.type("api/checkout");
  tui.enter();

  await tui.highlight("/api/checkout");
  tui.press("z");
  await tui.see("bytes:");
  await tui.highlight("Response: 422");
  tui.press("z");
  await tui.highlight("Response Body");
  tui.press("z");
  await tui.see("email must not be empty");

  // The target list refreshes in the background; that must not yank the user away.
  await Bun.sleep(600);
  await tui.see("email must not be empty");
});
