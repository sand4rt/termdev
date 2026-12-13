import { COLORS } from "../theme.ts";
import type { Segment } from "../Rows.tsx";

export type CssColors = {
  selector: string;
  class: string;
  property: string;
  value: string;
  unit: string;
  atRule: string;
  string: string;
  function: string;
  comment: string;
  punct: string;
};

export const CSS_COLORS: CssColors = {
  selector: COLORS.cssSelector,
  class: COLORS.cssClass,
  property: COLORS.cssProperty,
  value: COLORS.cssValue,
  unit: COLORS.cssUnit,
  atRule: COLORS.cssAtRule,
  string: COLORS.cssString,
  function: COLORS.cssFunction,
  comment: COLORS.cssComment,
  punct: COLORS.cssPunct,
};

// A name followed by `:` is a property unless a `{` comes before the declaration ends (then it's `a:hover {`).
const PROPERTY = /-?[A-Za-z_][\w-]*(?=\s*:(?![^;{}]*\{))/y;
// Inside an at-rule prelude like `@media (max-width: 600px)`, a name followed by `:` is always a feature/property.
const PRELUDE_PROPERTY = /-?[A-Za-z_][\w-]*(?=\s*:)/y;
const COMMENT = /\/\*[\s\S]*?(?:\*\/|$)/y;
const STRING = /"(?:[^"\\]|\\.)*"?|'(?:[^'\\]|\\.)*'?/y;
const AT_RULE = /@[\w-]+/y;
const SPACE = /\s+/y;
const HEX = /#[0-9a-fA-F]{3,8}\b/y;
const NUMBER = /[+-]?(?:\d+\.?\d*|\.\d+)[A-Za-z%]*/y;
const FUNCTION = /-?[A-Za-z_][\w-]*(?=\()/y;
const IMPORTANT = /!\s*important\b/y;
const IDENT = /-?[A-Za-z_][\w-]*/y;
const SEL_CLASS = /(?:\.|#|::?)-?[A-Za-z_][\w-]*|\[[^\]]*\]?/y;

function at(re: RegExp, text: string, i: number): string | null {
  re.lastIndex = i;
  const m = re.exec(text);
  return m && m[0] ? m[0] : null;
}

/**
 * Tokenizes CSS. `declarations` is for `style="..."` attribute values, which hold
 * declarations only (no selectors or braces).
 */
export function highlightCss(text: string, declarations = false, C: CssColors = CSS_COLORS): Segment[] {
  const out: Segment[] = [];
  const push = (t: string, color?: string) => {
    const prev = out[out.length - 1];
    if (prev && prev.color === color) prev.text += t;
    else out.push({ text: t, color });
  };

  let depth = declarations ? 1 : 0;
  let inValue = false;
  let inPrelude = false;
  let i = 0;
  while (i < text.length) {
    const ch = text[i]!;
    let t: string | null;

    if ((t = at(COMMENT, text, i))) push(t, C.comment);
    else if ((t = at(SPACE, text, i))) push(t);
    else if ((t = at(STRING, text, i))) push(t, C.string);
    else if ((t = at(AT_RULE, text, i))) {
      push(t, C.atRule);
      inPrelude = true;
    } else if (ch === "{" || ch === "}") {
      push(ch, C.punct);
      depth = Math.max(0, depth + (ch === "{" ? 1 : -1));
      inValue = inPrelude = false;
      t = ch;
    } else if (ch === ";") {
      push(ch, C.punct);
      inValue = inPrelude = false;
      t = ch;
    } else if (inValue || inPrelude) {
      if (inPrelude && (t = at(PRELUDE_PROPERTY, text, i))) push(t, C.property);
      else if ((t = at(HEX, text, i))) push(t, C.value);
      else if ((t = at(NUMBER, text, i))) {
        const [, num, unit] = t.match(/^([+-]?(?:\d+\.?\d*|\.\d+))([A-Za-z%]+)?$/)!;
        push(num!, C.value);
        if (unit) push(unit, C.unit);
      } else if ((t = at(FUNCTION, text, i))) push(t, C.function);
      else if ((t = at(IMPORTANT, text, i))) push(t, C.atRule);
      else if ((t = at(IDENT, text, i))) push(t, C.value);
      else push((t = ch), C.punct);
    } else if (depth > 0 && (t = at(PROPERTY, text, i))) {
      push(t, C.property);
      SPACE.lastIndex = i + t.length;
      const ws = SPACE.exec(text)?.[0] ?? "";
      if (ws) push(ws);
      push(":", C.punct);
      t += ws + ":";
      inValue = true;
    } else if ((t = at(SEL_CLASS, text, i))) push(t, C.class);
    else if ((t = at(IDENT, text, i))) push(t, C.selector);
    else push((t = ch), /[*>+~,()]/.test(ch) ? C.punct : undefined);

    i += t.length;
  }
  return out;
}

/** Highlights a `"..."` text-node line whose contents are CSS (from a `<style>` element). */
export function highlightCssTextLine(line: string, C: CssColors = CSS_COLORS): Segment[] {
  if (!line.startsWith('"') || line.length < 2 || !line.endsWith('"')) return highlightCss(line, false, C);
  return [{ text: '"', color: C.punct }, ...highlightCss(line.slice(1, -1), false, C), { text: '"', color: C.punct }];
}
