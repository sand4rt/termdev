import type { KeyEvent } from "@opentui/core";

export type KeyCombo = { key: string; ctrl: boolean; meta: boolean; shift: boolean };
export type Binding = { leader: boolean; combo: KeyCombo };

const LEADER_PREFIX = "<leader>";

/** Parses "space", "ctrl+x", "alt+e", "E" into a key combo. */
export function parseCombo(spec: string): KeyCombo {
  const parts = spec.split("+").map((p) => p.trim());
  const combo: KeyCombo = { key: "", ctrl: false, meta: false, shift: false };
  for (const [i, raw] of parts.entries()) {
    const p = raw.toLowerCase();
    if (i < parts.length - 1) {
      if (p === "ctrl" || p === "control") combo.ctrl = true;
      else if (p === "alt" || p === "meta" || p === "option") combo.meta = true;
      else if (p === "shift") combo.shift = true;
      else throw new Error(`unknown modifier "${raw}" in "${spec}"`);
    } else {
      if (!raw) throw new Error(`missing key in "${spec}"`);
      // A single uppercase letter implies shift ("E" == "shift+e").
      if (raw.length === 1 && raw !== p) combo.shift = true;
      combo.key = p === " " ? "space" : p;
    }
  }
  return combo;
}

/** Parses "<leader>e" or a plain combo like "ctrl+b". */
export function parseBinding(spec: string): Binding {
  if (spec.toLowerCase().startsWith(LEADER_PREFIX)) {
    return { leader: true, combo: parseCombo(spec.slice(LEADER_PREFIX.length)) };
  }
  return { leader: false, combo: parseCombo(spec) };
}

export function matchCombo(combo: KeyCombo, key: KeyEvent): boolean {
  // Legacy terminals send ctrl+h as "\b", which parses as backspace.
  if (key.sequence === "\b") return combo.key === "h" && combo.ctrl && !combo.meta && !combo.shift;
  return (
    key.name.toLowerCase() === combo.key &&
    !!key.ctrl === combo.ctrl &&
    !!key.meta === combo.meta &&
    !!key.shift === combo.shift
  );
}

export const DEFAULT_KEYBINDS = {
  leader: "space",
  toggleSidebar: "<leader>t",
  cycleSidebar: "<leader>s",
  focusLeft: "ctrl+h",
  focusRight: "ctrl+l",
};

export type KeybindName = keyof typeof DEFAULT_KEYBINDS;
export type KeybindAction = Exclude<KeybindName, "leader">;
export const KEYBIND_NAMES = Object.keys(DEFAULT_KEYBINDS) as KeybindName[];

export function resolveKeybinds(overrides: Partial<Record<KeybindName, string>>) {
  const raw = { ...DEFAULT_KEYBINDS, ...overrides };
  const binds: Record<KeybindAction, Binding> = {
    toggleSidebar: parseBinding(raw.toggleSidebar),
    cycleSidebar: parseBinding(raw.cycleSidebar),
    focusLeft: parseBinding(raw.focusLeft),
    focusRight: parseBinding(raw.focusRight),
  };
  return { leader: parseCombo(raw.leader), binds };
}
