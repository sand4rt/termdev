import { expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { fitSegments } from "../Rows.tsx";
import { highlightDomLine, type HtmlColors } from "./dom.ts";

const C: HtmlColors = {
  tag: "T",
  attr: "A",
  value: "V",
  punct: "P",
  text: "X",
  comment: "C",
  keyword: "K",
};

const tokens = (line: string) => highlightDomLine(line, C).map((s) => [s.text, s.color]);
const joined = (line: string) => highlightDomLine(line, C).map((s) => s.text).join("");

test("highlights tags, attributes and values", () => {
  expect(tokens('<div class="a b" hidden>…</div>')).toEqual([
    ["<", "P"],
    ["div", "T"],
    [" ", undefined],
    ["class", "A"],
    ["=", "P"],
    ['"a b"', "V"],
    [" ", undefined],
    ["hidden", "A"],
    [">", "P"],
    ["…", "C"],
    ["</", "P"],
    ["div", "T"],
    [">", "P"],
  ]);
});

test("highlights comments, doctype, text and placeholders", () => {
  expect(tokens("<!-- hi -->")).toEqual([["<!-- hi -->", "C"]]);
  expect(tokens("<!DOCTYPE html>")).toEqual([
    ["<!", "P"],
    ["DOCTYPE", "K"],
    [" html", "A"],
    [">", "P"],
  ]);
  expect(tokens('"hello"')).toEqual([['"hello"', "X"]]);
  expect(tokens("(loading…)")).toEqual([["(loading…)", "C"]]);
});

test("tokens always reassemble the original line", () => {
  for (const line of [
    '<a href="https://x.dev/?q=1&b=2" data-x="a=b">',
    "<svg:path d=\"M0 0\"></svg:path>",
    '<input value="">',
    "<p>…</p>",
    "</body>",
    "<weird <<",
  ]) {
    expect(joined(line)).toBe(line);
  }
});

test("fitSegments truncates across segments and pads the selected row", () => {
  const segs = [{ text: "<" }, { text: "div", color: "T" }, { text: ">" }];
  expect(fitSegments(segs, 10, false)).toEqual(segs);
  expect(fitSegments(segs, 3, false)).toEqual([{ text: "<" }, { text: "d", color: "T" }, { text: "…" }]);
  const padded = fitSegments(segs, 8, true);
  expect(padded.map((s) => s.text).join("")).toBe("<div>   ");
});

async function htmlColorsWith(config: unknown): Promise<HtmlColors> {
  const path = join(mkdtempSync(join(tmpdir(), "webdevtools-")), "config.json");
  writeFileSync(path, JSON.stringify(config));
  const proc = Bun.spawn(
    ["bun", "-e", 'import { HTML_COLORS } from "./src/elements/dom.ts"; console.log(JSON.stringify(HTML_COLORS))'],
    { env: { ...process.env, WEBDEVTOOLS_CONFIG: path }, stdout: "pipe" },
  );
  return JSON.parse(await new Response(proc.stdout).text());
}

test("defaults to GitHub Dark Dimmed colors", async () => {
  expect(await htmlColorsWith({})).toEqual({
    tag: "#8ddb8c",
    attr: "#6cb6ff",
    value: "#96d0ff",
    punct: "#adbac7",
    text: "#adbac7",
    comment: "#768390",
    keyword: "#f47067",
  });
});

test("html colors can be overridden from config.json", async () => {
  const colors = await htmlColorsWith({ colors: { htmlTag: "#ff0000", htmlComment: "#00ff00" } });
  expect(colors.tag).toBe("#ff0000");
  expect(colors.comment).toBe("#00ff00");
  expect(colors.attr).toBe("#6cb6ff");
});
