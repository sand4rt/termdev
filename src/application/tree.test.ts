import { test, expect } from "bun:test";
import { formatStorageValue, keyValueNode } from "./tree.ts";

test("formatStorageValue pretty-prints JSON only", () => {
  expect(formatStorageValue('{"a":1}')).toEqual(["{", '  "a": 1', "}"]);
  expect(formatStorageValue("plain")).toEqual(["plain"]);
  expect(formatStorageValue("{broken")).toEqual(["{broken"]);
});

test("keyValueNode only expands values that need more room", () => {
  expect(keyValueNode("s", "k", "short").children).toBeUndefined();
  expect(keyValueNode("s", "k", '{"a":1}').children?.map((c) => c.label)).toEqual(["{", '  "a": 1', "}"]);
  expect(keyValueNode("s", "k", "v", { extra: ["(meta)"] }).children).toHaveLength(2);
  expect(keyValueNode("s", "k", "v").label).toBe("k = v");
});
