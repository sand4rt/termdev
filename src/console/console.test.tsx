import { test } from "bun:test";
import { html, openPage, serveSite, startTui } from "../testing/harness.tsx";

test("finds a console error by filtering logs", async () => {
  await using site = serveSite({
    "/checkout": html(
      "Checkout",
      `<button id="pay">Pay</button>
       <script>
         pay.onclick = () => {
           console.log("cart rendered with 3 items");
           console.error("payment declined: card expired");
         };
       </script>`,
    ),
  });
  await using page = await openPage(site.url("/checkout"));
  await using tui = await startTui("Checkout");
  await tui.see("[attached] Checkout");

  await page.click("#pay");
  await tui.see("payment declined: card expired");
  await tui.see("cart rendered with 3 items");

  tui.press("/");
  await tui.type("declined");
  await tui.notSee("cart rendered with 3 items");
  await tui.see("payment declined: card expired");
});
