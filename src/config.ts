import { existsSync, readFileSync } from "fs";
import { homedir } from "os";
import { join } from "path";

import type { CliOptions } from "./cli.ts";

export type FileConfig = Partial<Pick<CliOptions, "host" | "port" | "targetQuery" | "network" | "pollMs">>;

export type UiConfig = {
  icons: Record<string, string>;
  targetIcons: Record<string, string>;
  colors: Record<string, string>;
  headerGradient?: string[];
  limits: Partial<Record<LimitKey, number>>;
};

export const LIMIT_KEYS = ["logMaxLines", "netMaxItems", "propertyLimit", "headerLimit", "bodyLineLimit"] as const;
export type LimitKey = (typeof LIMIT_KEYS)[number];

export function configPath(env: Record<string, string | undefined> = process.env): string {
  if (env.TERMDEV_CONFIG) return env.TERMDEV_CONFIG;
  const base = env.XDG_CONFIG_HOME || join(homedir(), ".config");
  return join(base, "termdev", "config.json");
}

function asObject(raw: unknown, name: string): Record<string, unknown> {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new Error(`${name} must be a JSON object`);
  }
  return raw as Record<string, unknown>;
}

function stringMap(raw: unknown, name: string): Record<string, string> {
  if (raw === undefined) return {};
  const obj = asObject(raw, name);
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v !== "string") throw new Error(`${name}.${k} must be a string`);
  }
  return obj as Record<string, string>;
}

export function parseConfig(raw: unknown): FileConfig {
  const obj = asObject(raw, "config");
  const cfg: FileConfig = {};

  if (obj.host !== undefined) {
    if (typeof obj.host !== "string") throw new Error("config.host must be a string");
    cfg.host = obj.host;
  }
  if (obj.port !== undefined) {
    if (typeof obj.port !== "number" || obj.port <= 0) throw new Error("config.port must be a positive number");
    cfg.port = obj.port;
  }
  if (obj.target !== undefined && obj.target !== null) {
    if (typeof obj.target !== "string") throw new Error("config.target must be a string");
    cfg.targetQuery = obj.target;
  }
  if (obj.network !== undefined) {
    if (typeof obj.network !== "boolean") throw new Error("config.network must be a boolean");
    cfg.network = obj.network;
  }
  if (obj.poll !== undefined) {
    if (typeof obj.poll !== "number" || obj.poll < 0) throw new Error("config.poll must be a non-negative number");
    cfg.pollMs = obj.poll;
  }
  return cfg;
}

export function parseUiConfig(raw: unknown): UiConfig {
  const obj = asObject(raw, "config");
  const ui: UiConfig = {
    icons: stringMap(obj.icons, "icons"),
    targetIcons: stringMap(obj.targetIcons, "targetIcons"),
    colors: stringMap(obj.colors, "colors"),
    limits: {},
  };

  if (obj.headerGradient !== undefined) {
    const g = obj.headerGradient;
    if (!Array.isArray(g) || g.length === 0 || g.some((c) => typeof c !== "string")) {
      throw new Error("headerGradient must be a non-empty array of strings");
    }
    ui.headerGradient = g;
  }

  if (obj.limits !== undefined) {
    const limits = asObject(obj.limits, "limits");
    for (const [k, v] of Object.entries(limits)) {
      if (!(LIMIT_KEYS as readonly string[]).includes(k)) throw new Error(`limits.${k} is not a known limit`);
      if (typeof v !== "number" || !Number.isInteger(v) || v <= 0) {
        throw new Error(`limits.${k} must be a positive integer`);
      }
      ui.limits[k as LimitKey] = v;
    }
  }
  return ui;
}

const rawCache = new Map<string, unknown>();

function readRaw(path: string): unknown {
  if (!rawCache.has(path)) {
    rawCache.set(path, existsSync(path) ? JSON.parse(readFileSync(path, "utf-8")) : {});
  }
  return rawCache.get(path);
}

function withPath<T>(path: string, fn: () => T): T {
  try {
    return fn();
  } catch (err) {
    throw new Error(`Invalid config ${path}: ${err instanceof Error ? err.message : String(err)}`);
  }
}

export function loadConfig(path = configPath()): FileConfig {
  return withPath(path, () => {
    const raw = readRaw(path);
    parseUiConfig(raw);
    return parseConfig(raw);
  });
}

// Used at module load by constants.ts; errors are surfaced by loadConfig() in main instead.
export function loadUiConfig(path = configPath()): UiConfig {
  try {
    return parseUiConfig(readRaw(path));
  } catch {
    return { icons: {}, targetIcons: {}, colors: {}, limits: {} };
  }
}
