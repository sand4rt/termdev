export type GradientChunk = { text: string; color: string };

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.replace(/./g, "$&$&") : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex([r, g, b]: [number, number, number]): string {
  return `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
}

function colorAt(stops: [number, number, number][], t: number): string {
  if (stops.length === 1) return rgbToHex(stops[0]!);
  const scaled = t * (stops.length - 1);
  const i = Math.min(Math.floor(scaled), stops.length - 2);
  const f = scaled - i;
  const a = stops[i]!;
  const b = stops[i + 1]!;
  return rgbToHex([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]);
}

/** Splits text into per-character chunks colored along a linear gradient. */
export function gradientChunks(text: string, colors: readonly string[]): GradientChunk[] {
  const chars = Array.from(text);
  const stops = colors.map(hexToRgb);
  if (!stops.length) return [{ text, color: "#ffffff" }];
  return chars.map((ch, i) => ({
    text: ch,
    color: colorAt(stops, chars.length > 1 ? i / (chars.length - 1) : 0),
  }));
}
