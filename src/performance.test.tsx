import { test } from "bun:test";
import { html, openPage, serveSite, startTui } from "./testing/harness.tsx";

const script = (body: string) => () => new Response(body, { headers: { "content-type": "text/javascript" } });

test("Performance shows the page's Web Vitals, including INP after a slow click", async () => {
  await using site = serveSite({
    "/": html(
      "Vitals",
      `<h1 style="font-size:64px">Big headline</h1>
       <button onclick="const end = performance.now() + 300; while (performance.now() < end);">Slow</button>`,
    ),
  });
  await using page = await openPage(site.url("/"));
  await using tui = await startTui("Vitals");
  await tui.see("[attached] Vitals");
  await tui.type(" m");

  await tui.see("LCP");
  await tui.see("FCP");
  await tui.see("TTFB");
  await tui.see("CLS");
  await tui.see("good");
  await page.click("button");
  await tui.see("needs improvement");
});

test(":profile records the CPU and lists the busiest functions", async () => {
  await using site = serveSite({
    "/": html("Profile", '<button>Crunch</button><script src="/crunch.js"></script>'),
    "/crunch.js": script(
      "function crunchNumbers() {\n  const end = performance.now() + 300;\n  let n = 0;\n  while (performance.now() < end) n++;\n  return n;\n}\ndocument.querySelector('button').onclick = crunchNumbers;\n",
    ),
  });
  await using page = await openPage(site.url("/"));
  await using tui = await startTui("Profile");
  await tui.see("[attached] Profile");

  await tui.type(" m");
  await tui.eval("profile");
  await tui.see("Profiling");
  await page.click("button");
  await tui.eval("profile");
  await tui.see("crunchNumbers");
  await tui.see("crunch.js:1");
});

test(":coverage shows how much of each script and stylesheet went unused", async () => {
  await using site = serveSite({
    "/": html("Coverage", '<link rel="stylesheet" href="/site.css"><button class="used">Go</button><script src="/app.js"></script>'),
    "/site.css": () =>
      new Response(".used { color: red }\n.never-used-anywhere { color: blue; margin: 1px; padding: 2px; }\n", {
        headers: { "content-type": "text/css" },
      }),
    "/app.js": script(
      "function onGo() { return 1; }\nfunction neverCalled() {\n  const a = 1;\n  const b = 2;\n  return a + b;\n}\ndocument.querySelector('button').onclick = onGo;\n",
    ),
  });
  await using page = await openPage(site.url("/"));
  await using tui = await startTui("Coverage");
  await tui.see("[attached] Coverage");

  await tui.type(" m");
  await tui.eval("coverage");
  await tui.see("Recording coverage");
  await page.click("button");
  await tui.eval("coverage");
  await tui.see("app.js");
  await tui.see("site.css");
  await tui.see("% unused");
});
