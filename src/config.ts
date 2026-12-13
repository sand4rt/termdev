import { existsSync, readFileSync } from "fs";
import { homedir } from "os";
import { join } from "path";

import type { CliOptions } from "./cli.ts";

export type FileConfig = Partial<Pick<CliOptions, "host" | "port" | "targetQuery" | "network" | "pollMs">>;

export function configPath(env: Record<string, string | undefined> = process.env): string {
  if (env.TERMDEV_CONFIG) return env.TERMDEV_CONFIG;
  const base = env.XDG_CONFIG_HOME || join(homedir(), ".config");
  return join(base, "termdev", "config.json");
}

export function parseConfig(raw: unknown): FileConfig {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new Error("config must be a JSON object");
  }
  const obj = raw as Record<string, unknown>;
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

export function loadConfig(path = configPath()): FileConfig {
  if (!existsSync(path)) return {};
  try {
    return parseConfig(JSON.parse(readFileSync(path, "utf-8")));
  } catch (err) {
    throw new Error(`Invalid config ${path}: ${err instanceof Error ? err.message : String(err)}`);
  }
}
