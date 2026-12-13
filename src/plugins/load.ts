import { isAbsolute, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import * as publicApi from "./public.ts";
import { PLUGIN_API_VERSION, type Plugin } from "./api.ts";

/** A configured plugin: a module path, or an in-process definition (built-ins, tests). */
export type PluginSpec = string | Plugin;

let runtimeReady: Promise<void> | undefined;

/**
 * Lets plugin files written in Solid JSX import "solid-js", "@opentui/*" and "webdevtools/plugin"
 * and get the host's own instances, so their views share the host's renderer and reactivity.
 */
function ensureRuntime(): Promise<void> {
  return (runtimeReady ??= import("@opentui/solid/runtime-plugin-support/configure").then((m) => {
    m.ensureRuntimePluginSupport({ additional: { "webdevtools/plugin": publicApi } });
  }));
}

export function resolvePluginPath(spec: string, baseDir: string): string {
  if (spec.startsWith("~/")) spec = `${process.env.HOME ?? ""}${spec.slice(1)}`;
  return isAbsolute(spec) ? spec : resolve(baseDir, spec);
}

export function validatePlugin(raw: unknown, source: string): Plugin {
  const p = raw as Partial<Plugin> | undefined;
  if (!p || typeof p !== "object") throw new Error(`${source} has no default export`);
  if (typeof p.id !== "string" || !/^[a-z0-9][a-z0-9_-]*$/i.test(p.id)) {
    throw new Error(`${source}: plugin id must be a simple name like "react"`);
  }
  if (p.apiVersion !== PLUGIN_API_VERSION) {
    throw new Error(`${p.id}: written for plugin API ${p.apiVersion}, this webdevtools provides ${PLUGIN_API_VERSION}`);
  }
  if (typeof p.activate !== "function") throw new Error(`${p.id}: activate must be a function`);
  return p as Plugin;
}

export async function loadPlugin(spec: PluginSpec): Promise<Plugin> {
  if (typeof spec !== "string") return validatePlugin(spec, "plugin");
  await ensureRuntime();
  const mod = await import(pathToFileURL(spec).href);
  return validatePlugin(mod.default ?? mod.plugin, spec);
}
