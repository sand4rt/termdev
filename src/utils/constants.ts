import { loadUiConfig } from "../config.ts";

// User overrides from config.json (icons, colors, limits, ...)
const ui = loadUiConfig();

// Layout constants
export const HEADER_HEIGHT = 1;
export const FOOTER_HEIGHT = 1;
export const MIN_ROWS = 12;
export const TARGET_LINES_PER_ITEM = 2;

// Data limits
export const LOG_MAX_LINES = ui.limits.logMaxLines ?? 5000;
export const NET_MAX_ITEMS = ui.limits.netMaxItems ?? 1500;
export const PROPERTY_LIMIT = ui.limits.propertyLimit ?? 80;
export const HEADER_LIMIT = ui.limits.headerLimit ?? 120;
export const BODY_LINE_LIMIT = ui.limits.bodyLineLimit ?? 300;

// Nerd Font Icons (requires a Nerd Font patched terminal font)
const DEFAULT_ICONS = {
  // UI Elements
  logo: "\ueb8e", // nf-cod-terminal
  connected: "\uea71", // nf-cod-circle_filled
  disconnected: "\uea72", // nf-cod-circle_outline
  bullet: "\ueab6", // nf-cod-chevron_right
  expand: "\ueab4", // nf-cod-chevron_down
  collapse: "\ueab6", // nf-cod-chevron_right
  star: "\ueb59", // nf-cod-star_full

  // Targets
  page: "\ueb01", // nf-cod-globe
  file: "\ueaf4", // nf-cod-file
  gear: "\ueb51", // nf-cod-settings_gear (gear)
  window: "\ueb14", // nf-cod-window
  mobile: "\uea8a", // nf-cod-device_mobile
  worker: "\ueb36", // nf-cod-person
  link: "\ueb15", // nf-cod-link
  plug: "\ueb39", // nf-cod-plug

  // Actions
  search: "\uea6d", // nf-cod-search
  zap: "\ueb6c", // nf-cod-zap
  list: "\ueb85", // nf-cod-list_flat
  network: "\uf484", // nf-md-web

  // Status
  check: "\ueab2", // nf-cod-check
  error: "\ueae2", // nf-cod-error
  warning: "\uea6c", // nf-cod-warning
  info: "\uea74", // nf-cod-info
} as const;

export const ICONS = { ...DEFAULT_ICONS, ...ui.icons } as Record<keyof typeof DEFAULT_ICONS, string>;

// Target type icons mapping
export const TARGET_ICONS: Record<string, string> = {
  page: ICONS.page,
  background_page: ICONS.file,
  service_worker: ICONS.gear,
  iframe: ICONS.window,
  webview: ICONS.mobile,
  worker: ICONS.worker,
  shared_worker: ICONS.link,
  other: ICONS.plug,
  ...ui.targetIcons,
};

// Terminal-like named colors
const DEFAULT_COLORS = {
  black: "#000000",
  red: "#ef4444",
  green: "#22c55e",
  yellow: "#eab308",
  blue: "#3b82f6",
  magenta: "#d946ef",
  cyan: "#06b6d4",
  white: "#e5e5e5",
  gray: "#808080",
  greenBright: "#4ade80",
  yellowBright: "#fde047",
  cyanBright: "#67e8f9",
  magentaBright: "#f0abfc",
} as const;

export const COLORS = { ...DEFAULT_COLORS, ...ui.colors } as Record<keyof typeof DEFAULT_COLORS, string>;

// Color palettes
export const HEADER_GRADIENT_COLORS: readonly string[] = ui.headerGradient ?? ["#00D9FF", "#00FF94", "#FFE600"];
