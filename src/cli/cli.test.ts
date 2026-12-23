import { expect, test } from "bun:test";
import { parseCli } from "./cli.ts";

test("shows the sidebar by default", () => {
  expect(parseCli([]).sidebar).toBe(true);
});

test("--no-sidebar hides the sidebar", () => {
  expect(parseCli(["--no-sidebar", "--target", "x"]).sidebar).toBe(false);
});

test("--panel and --inspect", () => {
  const opts = parseCli(["--panel", "elements", "--inspect", "12.5,40"]);
  expect(opts.panel).toBe("elements");
  expect(opts.inspect).toEqual({ x: 12.5, y: 40 });
  expect(() => parseCli(["--inspect", "nope"])).toThrow();
});
