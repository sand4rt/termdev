import type { Client } from "chrome-remote-interface";
import { COLORS } from "../theme.ts";
import type { Segment } from "../Rows.tsx";
import { CSS_COLORS, highlightCss, type CssColors } from "./css.ts";

/** Subset of CDP CSS types that we use. */
type SourceRange = { startLine: number; startColumn: number; endLine: number; endColumn: number };
type CssProperty = {
  name: string;
  value: string;
  important?: boolean;
  disabled?: boolean;
  parsedOk?: boolean;
  implicit?: boolean;
  text?: string;
  range?: SourceRange;
};
type CssStyle = { styleSheetId?: string; range?: SourceRange; cssProperties: CssProperty[] };
type CssRule = { selectorList: { text: string }; origin: string; style: CssStyle; media?: { text: string }[] };
type RuleMatch = { rule: CssRule };

export type MatchedStyles = {
  inlineStyle?: CssStyle;
  attributesStyle?: CssStyle;
  matchedCSSRules?: RuleMatch[];
  inherited?: { inlineStyle?: CssStyle; matchedCSSRules: RuleMatch[] }[];
};

export type Declaration = { name: string; value: string; important: boolean; disabled: boolean; valid: boolean };

/** One `selector { ... }` section. Editable blocks can be written back with `CSS.setStyleTexts`. */
export type StyleBlock = {
  header: Segment[];
  declarations: Declaration[];
  /** Indexes into `declarations` that are shown (inherited blocks only show inheritable properties). */
  shown: number[];
  styleSheetId?: string;
  range?: SourceRange;
};

export type StyleLine = {
  segments: Segment[];
  /** Index into `StylePane.blocks` for header, declaration and closing lines. */
  block?: number;
  /** Index into the block's `declarations`; unset for header and closing lines. */
  decl?: number;
};

export type StylePane = { blocks: StyleBlock[]; lines: StyleLine[] };

const INHERITABLE = new Set([
  "color", "cursor", "direction", "font", "font-family", "font-size", "font-style", "font-variant", "font-weight",
  "letter-spacing", "line-height", "list-style", "list-style-type", "list-style-position", "quotes", "text-align",
  "text-indent", "text-transform", "text-shadow", "visibility", "white-space", "word-spacing", "word-break",
  "overflow-wrap", "-webkit-font-smoothing", "caret-color", "tab-size", "hyphens",
]);

const isInheritable = (name: string) => name.startsWith("--") || INHERITABLE.has(name);

export const isEditable = (b: StyleBlock) => b.styleSheetId != null && b.range != null;

function toBlock(header: Segment[], style: CssStyle | undefined, inheritedOnly: boolean): StyleBlock {
  const editable = style?.styleSheetId != null && style.range != null;
  // In editable styles, properties with a source range are the authored ones; the rest are expanded longhands.
  const declarations = (style?.cssProperties ?? [])
    .filter((p) => (editable ? p.range != null : !p.implicit && p.value !== ""))
    .map((p) => ({
      name: p.name,
      value: p.value.replace(/\s*!\s*important\s*$/i, ""),
      important: !!p.important || /!\s*important\s*$/i.test(p.value),
      disabled: !!p.disabled,
      valid: p.parsedOk !== false,
    }));
  const shown = declarations.flatMap((d, i) => (!inheritedOnly || isInheritable(d.name) ? [i] : []));
  return { header, declarations, shown, styleSheetId: editable ? style!.styleSheetId : undefined, range: editable ? style!.range : undefined };
}

function ruleHeader(rule: CssRule, C: CssColors): Segment[] {
  const segs: Segment[] = [];
  for (const m of rule.media ?? []) segs.push({ text: "@media", color: C.atRule }, ...highlightCss(` ${m.text} `, false, C));
  segs.push(...highlightCss(rule.selectorList.text, false, C));
  return segs;
}

export function declarationText(d: Declaration): string {
  return `${d.name}: ${d.value}${d.important ? " !important" : ""};`;
}

/** The `style` text written back to the browser; disabled declarations are kept as comments, like Chrome. */
export function styleText(decls: Declaration[]): string {
  return decls.map((d) => (d.disabled ? `/* ${declarationText(d)} */` : declarationText(d))).join(" ");
}

/** Parses `name: value [!important]`. Returns null for anything that is not a single declaration. */
export function parseDeclaration(text: string): Declaration | null {
  const m = text.trim().replace(/;\s*$/, "").match(/^(-{0,2}[A-Za-z_][\w-]*)\s*:\s*([\s\S]*?)\s*(!\s*important)?$/i);
  if (!m || !m[2]) return null;
  return { name: m[1]!, value: m[2], important: !!m[3], disabled: false, valid: true };
}

/** Replaces declaration `index` (or appends when index is past the end); empty text deletes it. */
export function editDeclaration(decls: Declaration[], index: number, text: string): Declaration[] | null {
  if (!text.trim()) return decls.filter((_, i) => i !== index);
  const parsed = parseDeclaration(text);
  if (!parsed) return null;
  const next = [...decls];
  next.splice(index, index < decls.length ? 1 : 0, parsed);
  return next;
}

export function toggleDeclaration(decls: Declaration[], index: number): Declaration[] {
  return decls.map((d, i) => (i === index ? { ...d, disabled: !d.disabled } : d));
}

/** Formats CDP matched styles like the Chrome DevTools Styles pane (most specific first). */
export function buildStylePane(m: MatchedStyles, ancestorLabels: string[] = [], C: CssColors = CSS_COLORS): StylePane {
  const blocks: StyleBlock[] = [];
  const lines: StyleLine[] = [];
  const blank = () => lines.length && lines.push({ segments: [] });

  const add = (block: StyleBlock, extra: Segment[] = []) => {
    const b = blocks.push(block) - 1;
    const prev = lines.at(-1);
    // Sections directly under an "Inherited from" label stay attached to it.
    if (!(prev && prev.block == null && prev.segments.length)) blank();
    lines.push({ block: b, segments: [...block.header, { text: " {", color: C.punct }, ...extra] });
    for (const i of block.shown) {
      const d = block.declarations[i]!;
      const text = declarationText(d);
      const segs = d.disabled || !d.valid ? [{ text, color: C.comment }] : highlightCss(text, true, C);
      lines.push({ block: b, decl: i, segments: [{ text: "  " }, ...segs] });
    }
    lines.push({ block: b, segments: [{ text: "}", color: C.punct }] });
  };
  const addRule = (rule: CssRule, inheritedOnly: boolean) => {
    const block = toBlock(ruleHeader(rule, C), rule.style, inheritedOnly);
    if (inheritedOnly && !block.shown.length) return;
    add(block, rule.origin === "user-agent" ? [{ text: "  user agent stylesheet", color: COLORS.gray }] : []);
  };

  add(toBlock([{ text: "element.style", color: C.selector }], m.inlineStyle ?? { cssProperties: [] }, false));
  for (const { rule } of [...(m.matchedCSSRules ?? [])].reverse()) addRule(rule, false);
  const attrs = toBlock([{ text: "attributes style", color: COLORS.gray }], m.attributesStyle, false);
  if (attrs.shown.length) add(attrs);

  (m.inherited ?? []).forEach((entry, i) => {
    const inline = toBlock([{ text: "style attribute", color: C.selector }], entry.inlineStyle, true);
    const rules = entry.matchedCSSRules.filter(({ rule }) => toBlock([], rule.style, true).shown.length);
    if (!inline.shown.length && !rules.length) return;
    const label = ancestorLabels[i];
    blank();
    lines.push({
      segments: [
        { text: "Inherited from ", color: COLORS.gray },
        ...(label ? highlightCss(label, false, C) : [{ text: `ancestor ${i + 1}`, color: COLORS.gray }]),
      ],
    });
    if (inline.shown.length) add(inline);
    for (const { rule } of [...rules].reverse()) addRule(rule, true);
  });
  return { blocks, lines };
}

function cssApi(client: Client | null) {
  const CSS = (client as any)?.CSS;
  if (!CSS) throw new Error("CSS domain is not available (not attached?)");
  return CSS;
}

export async function getMatchedStyles(client: Client | null, nodeId: number): Promise<MatchedStyles> {
  return (await cssApi(client).getMatchedStylesForNode({ nodeId })) as MatchedStyles;
}

export async function setStyleText(client: Client | null, block: StyleBlock, decls: Declaration[]): Promise<void> {
  if (!isEditable(block)) throw new Error("this style is read-only");
  await cssApi(client).setStyleTexts({
    edits: [{ styleSheetId: block.styleSheetId, range: block.range, text: styleText(decls) }],
  });
}

type Quad = number[];
export type BoxModel = { content: Quad; padding: Quad; border: Quad; margin: Quad };

/** Margin, border, padding and content size drawn as nested boxes, like the Chrome box model diagram. */
export function boxModelLines(model: BoxModel, computed: Record<string, string>, C: CssColors = CSS_COLORS): StyleLine[] {
  const sides = (name: string, suffix = "") => {
    const values = ["top", "right", "bottom", "left"].map((side) =>
      String(Math.round(parseFloat(computed[`${name}-${side}${suffix}`] ?? "0") || 0)),
    );
    return values.every((v) => v === values[0]) ? values[0]! : values.join(" ");
  };
  const size = `${Math.round(model.content[2]! - model.content[0]!)} × ${Math.round(model.content[5]! - model.content[1]!)}`;
  const layers = [
    { label: `margin ${sides("margin")}`, color: C.selector },
    { label: `border ${sides("border", "-width")}`, color: C.property },
    { label: `padding ${sides("padding")}`, color: C.value },
  ];
  const width = Math.max(26, size.length + 4 + layers.length * 4);
  const out: StyleLine[] = [{ segments: [{ text: "" }] }];
  const frame = (depth: number, left: string, fill: string, right: string, label = "") => {
    const inner = width - depth * 4;
    const prefix = "│ ".repeat(depth),
      suffix = " │".repeat(depth);
    const body = label ? ` ${label} `.padEnd(inner - 2, fill) : fill.repeat(inner - 2);
    return `${prefix}${left}${body}${right}${suffix}`;
  };
  layers.forEach((layer, depth) =>
    out.push({ segments: [{ text: frame(depth, "┌", "─", "┐", layer.label), color: layer.color }] }),
  );
  const inner = width - layers.length * 4 - 2;
  const pad = Math.floor((inner - size.length) / 2);
  out.push({
    segments: [
      {
        text: `${"│ ".repeat(layers.length)}│${" ".repeat(pad)}${size}${" ".repeat(inner - pad - size.length)}│${" │".repeat(layers.length)}`,
      },
    ],
  });
  for (let depth = layers.length - 1; depth >= 0; depth--)
    out.push({ segments: [{ text: frame(depth, "└", "─", "┘"), color: layers[depth]!.color }] });
  return out;
}
