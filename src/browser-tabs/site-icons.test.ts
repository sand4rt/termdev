import { expect, test } from "bun:test";
import { parseUiConfig } from "../config.ts";
import { matchSiteIcon } from "./site-icons.ts";

const { siteIcons } = parseUiConfig({
  siteIcons: [
    { domains: ["*"], glyph: "W", priority: 0 },
    { domains: ["*.github.io"], glyph: "P", priority: 1 },
    { domains: ["GitHub.com"], glyph: "G", color: "#ffffff", priority: 2 },
  ],
});

test("picks the matching site icon for a tab's URL", () => {
  expect(matchSiteIcon(siteIcons, "https://github.com/user/repo")?.glyph).toBe("G");
  expect(matchSiteIcon(siteIcons, "https://me.github.io/blog")?.glyph).toBe("P");
  expect(matchSiteIcon(siteIcons, "https://example.com")?.glyph).toBe("W");
  expect(matchSiteIcon(siteIcons, "about:blank")?.glyph).toBe("W");
});

test("prefers the more specific domain when priorities tie", () => {
  const icons = parseUiConfig({
    siteIcons: [
      { domains: ["*.example.com"], glyph: "A" },
      { domains: ["docs.example.com"], glyph: "B" },
    ],
  }).siteIcons;
  expect(matchSiteIcon(icons, "https://docs.example.com/x")?.glyph).toBe("B");
  expect(matchSiteIcon(icons, "https://example.com")?.glyph).toBe("A");
  expect(matchSiteIcon(icons, "https://other.dev")).toBeUndefined();
});

test("rejects malformed site icons", () => {
  expect(() => parseUiConfig({ siteIcons: [{ domains: [], glyph: "x" }] })).toThrow("domains");
  expect(() => parseUiConfig({ siteIcons: {} })).toThrow("must be an array");
});
