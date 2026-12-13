import { expect, test } from "bun:test";
import { parseCli } from "./cli.ts";

test("shows the sidebar by default", () => {
  expect(parseCli([]).sidebar).toBe(true);
});

test("--no-sidebar hides the sidebar", () => {
  expect(parseCli(["--no-sidebar", "--target", "x"]).sidebar).toBe(false);
});
