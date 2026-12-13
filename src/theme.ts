import { loadUiConfig } from "./config.ts";
import { resolveKeybinds } from "./keybinds.ts";

// User overrides from config.json (icons, colors, limits, ...)
const ui = loadUiConfig();

export const KEYBINDS = resolveKeybinds(ui.keybinds);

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
  code: "\ueac4", // nf-cod-code
  database: "\ueace", // nf-cod-database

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

// Per-site icons matched against a target's URL; they take precedence over TARGET_ICONS.
export const SITE_ICONS = ui.siteIcons;

// Named colors (github_dark_dimmed, matching nvim)
const DEFAULT_COLORS = {
  black: "#22272e",
  red: "#f47067",
  green: "#8ddb8c",
  yellow: "#c69026",
  blue: "#6cb6ff",
  magenta: "#dcbdfb",
  cyan: "#96d0ff",
  white: "#adbac7",
  gray: "#768390",
  greenBright: "#b4f1b4",
  yellowBright: "#daaa3f",
  cyanBright: "#cae8ff",
  magentaBright: "#eedcff",
  cursorLine: "#242a2f",
  border: "#2d333a",
  // Elements (HTML) syntax highlighting
  htmlTag: "#8ddb8c",
  htmlAttr: "#6cb6ff",
  htmlValue: "#96d0ff",
  htmlPunct: "#adbac7",
  htmlText: "#adbac7",
  htmlComment: "#768390",
  htmlKeyword: "#f47067",
  // Elements CSS (<style> contents and style="" attributes)
  cssSelector: "#8ddb8c",
  cssClass: "#6cb6ff",
  cssProperty: "#6cb6ff",
  cssValue: "#6cb6ff",
  cssUnit: "#f47067",
  cssAtRule: "#f47067",
  cssString: "#96d0ff",
  cssFunction: "#dcbdfb",
  cssComment: "#768390",
  cssPunct: "#adbac7",
} as const;

export const COLORS = { ...DEFAULT_COLORS, ...ui.colors } as Record<keyof typeof DEFAULT_COLORS, string>;

// Color palettes
export const HEADER_GRADIENT_COLORS: readonly string[] = ui.headerGradient ?? [
  "#00D9FF",
  "#00FF94",
  "#FFE600",
];
