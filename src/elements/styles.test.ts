import { expect, test } from "bun:test";
import type { CssColors } from "./css.ts";
import { paneListRows, sidePaneLayout } from "./Elements.tsx";
import {
  buildStylePane,
  editDeclaration,
  parseDeclaration,
  styleText,
  toggleDeclaration,
  type Declaration,
  type MatchedStyles,
} from "./styles.ts";

const C: CssColors = {
  selector: "S",
  class: "CL",
  property: "P",
  value: "V",
  unit: "U",
  atRule: "AT",
  string: "STR",
  function: "F",
  comment: "CM",
  punct: "PU",
};

const range = { startLine: 0, startColumn: 0, endLine: 0, endColumn: 10 };
const prop = (name: string, value: string, extra: object = {}) => ({ name, value, range, ...extra });
const decl = (name: string, value: string, extra: Partial<Declaration> = {}): Declaration => ({
  name,
  value,
  important: false,
  disabled: false,
  valid: true,
  ...extra,
});

const MATCHED: MatchedStyles = {
  inlineStyle: { styleSheetId: "inline", range, cssProperties: [prop("color", "red")] },
  matchedCSSRules: [
    {
      rule: {
        selectorList: { text: "div" },
        origin: "user-agent",
        style: { cssProperties: [{ name: "display", value: "block" }, { name: "margin", value: "", implicit: true }] },
      },
    },
    {
      rule: {
        selectorList: { text: ".card" },
        origin: "regular",
        media: [{ text: "(min-width: 600px)" }],
        style: {
          styleSheetId: "sheet",
          range,
          cssProperties: [
            prop("padding", "4px"),
            prop("margin", "0", { disabled: true }),
            // Longhand expanded from `padding`: no source range, not authored.
            { name: "padding-top", value: "4px" },
          ],
        },
      },
    },
  ],
  inherited: [
    {
      matchedCSSRules: [
        {
          rule: {
            selectorList: { text: "body" },
            origin: "regular",
            style: { styleSheetId: "sheet", range, cssProperties: [prop("font-size", "14px"), prop("width", "10px")] },
          },
        },
      ],
    },
  ],
};

const text = (segs: { text: string }[]) => segs.map((s) => s.text).join("");

test("lists rules most specific first with inherited sections, like Chrome", () => {
  const pane = buildStylePane(MATCHED, ["body.dark"], C);
  expect(pane.lines.map((l) => text(l.segments))).toEqual([
    "element.style {",
    "  color: red;",
    "}",
    "",
    "@media (min-width: 600px) .card {",
    "  padding: 4px;",
    "  margin: 0;",
    "}",
    "",
    "div {  user agent stylesheet",
    "  display: block;",
    "}",
    "",
    "Inherited from body.dark",
    "body {",
    "  font-size: 14px;",
    "}",
  ]);
});

test("highlights declarations and greys out disabled ones", () => {
  const pane = buildStylePane(MATCHED, [], C);
  const line = (t: string) => pane.lines.find((l) => text(l.segments) === t)!.segments.filter((s) => s.text.trim());
  expect(line("  padding: 4px;").map((s) => [s.text, s.color])).toEqual([
    ["padding", "P"],
    [":", "PU"],
    ["4", "V"],
    ["px", "U"],
    [";", "PU"],
  ]);
  expect(line("  margin: 0;").map((s) => s.color)).toEqual(["CM"]);
  const header = pane.lines.find((l) => text(l.segments).includes(".card"))!.segments;
  expect(header.find((s) => s.text === "@media")?.color).toBe("AT");
  expect(header.find((s) => s.text === ".card")?.color).toBe("CL");
});

test("declaration lines point at editable blocks; user agent rules are read-only", () => {
  const pane = buildStylePane(MATCHED, [], C);
  const card = pane.blocks.find((b) => text(b.header).includes(".card"))!;
  expect(card.styleSheetId).toBe("sheet");
  expect(card.declarations.map((d) => d.name)).toEqual(["padding", "margin"]);
  const ua = pane.blocks.find((b) => text(b.header) === "div")!;
  expect(ua.styleSheetId).toBeUndefined();
  // Inherited blocks keep hidden declarations so edits don't drop them.
  const body = pane.blocks.find((b) => text(b.header) === "body")!;
  expect(body.declarations.map((d) => d.name)).toEqual(["font-size", "width"]);
  expect(body.shown).toEqual([0]);
  const line = pane.lines.find((l) => text(l.segments) === "  font-size: 14px;")!;
  expect(pane.blocks[line.block!]).toBe(body);
  expect(line.decl).toBe(0);
});

test("parses declarations", () => {
  expect(parseDeclaration("color: red")).toEqual(decl("color", "red"));
  expect(parseDeclaration(" --gap :  4px 8px; ")).toEqual(decl("--gap", "4px 8px"));
  expect(parseDeclaration("color: red !important")).toEqual(decl("color", "red", { important: true }));
  expect(parseDeclaration("color")).toBeNull();
  expect(parseDeclaration("color:")).toBeNull();
  expect(parseDeclaration("a b: c")).toBeNull();
});

test("edits, adds, deletes and toggles declarations", () => {
  const decls = [decl("color", "red"), decl("margin", "0")];
  expect(editDeclaration(decls, 0, "color: blue")).toEqual([decl("color", "blue"), decl("margin", "0")]);
  expect(editDeclaration(decls, 2, "gap: 1px")).toEqual([...decls, decl("gap", "1px")]);
  expect(editDeclaration(decls, 0, "  ")).toEqual([decl("margin", "0")]);
  expect(editDeclaration(decls, 0, "nonsense")).toBeNull();
  expect(toggleDeclaration(decls, 1)).toEqual([decl("color", "red"), decl("margin", "0", { disabled: true })]);
});

test("writes style text with disabled declarations as comments", () => {
  expect(styleText([decl("color", "red", { important: true }), decl("margin", "0", { disabled: true })])).toBe(
    "color: red !important; /* margin: 0; */",
  );
});

test("side pane docks right on wide screens and at the bottom on narrow ones", () => {
  const wide = sidePaneLayout(30, 160);
  expect(wide.dock).toBe("right");
  expect(wide.treeColumns + wide.paneColumns).toBe(160);
  expect(wide.treeRows).toBe(30);
  expect(paneListRows(wide)).toBe(29);

  const narrow = sidePaneLayout(30, 80);
  expect(narrow.dock).toBe("bottom");
  expect(narrow.treeColumns).toBe(80);
  expect(narrow.treeRows + narrow.paneRows).toBe(30);
  expect(narrow.treeRows).toBeGreaterThanOrEqual(3);
  expect(paneListRows(narrow)).toBe(narrow.paneRows - 2);
});
