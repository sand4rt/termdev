import { expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { highlightCss, highlightCssTextLine, type CssColors } from "./css.ts";
import { highlightDomLine, highlightElementsLine, type HtmlColors } from "./dom.ts";

const C: CssColors = {
  selector: "sel",
  class: "cls",
  property: "prop",
  value: "val",
  unit: "unit",
  atRule: "at",
  string: "str",
  function: "fn",
  comment: "com",
  punct: "p",
};

const H: HtmlColors = { tag: "T", attr: "A", value: "V", punct: "P", text: "X", comment: "C", keyword: "K" };

/** Non-whitespace tokens as [text, color] pairs. */
const tokens = (text: string, declarations = false) =>
  highlightCss(text, declarations, C)
    .filter((s) => s.text.trim())
    .map((s) => [s.text, s.color]);

test("highlights selectors, properties and values", () => {
  expect(tokens("div > .a, #b:hover { color: red; margin: 0 1.5rem; }")).toEqual([
    ["div", "sel"],
    [">", "p"],
    [".a", "cls"],
    [",", "p"],
    ["#b:hover", "cls"],
    ["{", "p"],
    ["color", "prop"],
    [":", "p"],
    ["red", "val"],
    [";", "p"],
    ["margin", "prop"],
    [":", "p"],
    ["0", "val"],
    ["1.5", "val"],
    ["rem", "unit"],
    [";", "p"],
    ["}", "p"],
  ]);
});

test("highlights hex colors, functions, strings, !important and comments", () => {
  expect(tokens('a { color: #fff !important; background: url("x.png") } /* note */')).toEqual([
    ["a", "sel"],
    ["{", "p"],
    ["color", "prop"],
    [":", "p"],
    ["#fff", "val"],
    ["!important", "at"],
    [";", "p"],
    ["background", "prop"],
    [":", "p"],
    ["url", "fn"],
    ["(", "p"],
    ['"x.png"', "str"],
    [")", "p"],
    ["}", "p"],
    ["/* note */", "com"],
  ]);
});

test("tells nested pseudo-class selectors apart from properties inside @media", () => {
  expect(tokens("@media (max-width: 600px) { a:hover { top: 0 } }")).toEqual([
    ["@media", "at"],
    ["(", "p"],
    ["max-width", "prop"],
    [":", "p"],
    ["600", "val"],
    ["px", "unit"],
    [")", "p"],
    ["{", "p"],
    ["a", "sel"],
    [":hover", "cls"],
    ["{", "p"],
    ["top", "prop"],
    [":", "p"],
    ["0", "val"],
    ["}", "p"],
    ["}", "p"],
  ]);
});

test("declaration mode treats the text as a style attribute", () => {
  expect(tokens("color: red; width: 10px", true)).toEqual([
    ["color", "prop"],
    [":", "p"],
    ["red", "val"],
    [";", "p"],
    ["width", "prop"],
    [":", "p"],
    ["10", "val"],
    ["px", "unit"],
  ]);
});

test("css tokens always reassemble the original text", () => {
  for (const text of [
    "a{color:red}",
    "@import url(x.css); :root { --gap: 4px }",
    'p::after { content: "a; b {" }',
    "/* unterminated",
    "a { color: red",
    "}}} {{ ;; ::",
    "x { width: calc(100% - 2*var(--gap)) }…",
  ]) {
    expect(highlightCss(text, false, C).map((s) => s.text).join("")).toBe(text);
  }
});

test("highlights <style> text lines inside their quotes", () => {
  const segs = highlightCssTextLine('"a { top: 0 }"', C);
  expect(segs[0]).toEqual({ text: '"', color: "p" });
  expect(segs[segs.length - 1]).toEqual({ text: '"', color: "p" });
  expect(segs.map((s) => s.text).join("")).toBe('"a { top: 0 }"');
});

test("highlights CSS inside style attributes", () => {
  const segs = highlightDomLine('<p style="color: red" id="x">', H, C).map((s) => [s.text, s.color]);
  expect(segs).toContainEqual(["color", "prop"]);
  expect(segs).toContainEqual(["red", "val"]);
  expect(segs).toContainEqual(['"x"', "V"]);
  expect(segs.map((s) => s[0]).join("")).toBe('<p style="color: red" id="x">');
});

test("picks CSS highlighting only for lines marked as css", () => {
  const line = { nodeId: "1", parentId: null, indent: 0, expandable: false, expanded: false };
  const text = '"a { top: 0 }"';
  const css = highlightElementsLine(text, { ...line, text, lang: "css" });
  const html = highlightElementsLine(text, { ...line, text });
  expect(css.length).toBeGreaterThan(1);
  expect(html).toHaveLength(1);
});

test("css colors default to GitHub Dark Dimmed and can be overridden", async () => {
  const load = async (config: unknown): Promise<CssColors> => {
    const path = join(mkdtempSync(join(tmpdir(), "webdevtools-")), "config.json");
    writeFileSync(path, JSON.stringify(config));
    const proc = Bun.spawn(
      ["bun", "-e", 'import { CSS_COLORS } from "./src/elements/css.ts"; console.log(JSON.stringify(CSS_COLORS))'],
      { env: { ...process.env, WEBDEVTOOLS_CONFIG: path }, stdout: "pipe" },
    );
    return JSON.parse(await new Response(proc.stdout).text());
  };
  expect(await load({})).toEqual({
    selector: "#8ddb8c",
    class: "#6cb6ff",
    property: "#6cb6ff",
    value: "#6cb6ff",
    unit: "#f47067",
    atRule: "#f47067",
    string: "#96d0ff",
    function: "#dcbdfb",
    comment: "#768390",
    punct: "#adbac7",
  });
  const custom = await load({ colors: { cssProperty: "#ff0000" } });
  expect(custom.property).toBe("#ff0000");
  expect(custom.value).toBe("#6cb6ff");
});
