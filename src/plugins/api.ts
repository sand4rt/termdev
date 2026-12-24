import type { JSX } from "@opentui/solid";
import type { KeyEvent } from "@opentui/core";
import type { Accessor } from "solid-js";
import type { Client } from "chrome-remote-interface";

import type { CdpTarget } from "../browser-tabs/tabs.ts";

/** Bumped on breaking changes to this file. Plugins declare the version they were written against. */
export const PLUGIN_API_VERSION = 1;

export type Plugin = {
  /** Unique, stable id; panel and sidebar ids are namespaced with it ("react" -> "react.components"). */
  id: string;
  apiVersion: number;
  activate: (host: PluginHost) => void | Promise<void>;
};

export function definePlugin(plugin: Plugin): Plugin {
  return plugin;
}

export type Disposable = { dispose: () => void };

/** Returns true when the key was handled, so the host stops looking for other bindings. */
export type KeyHandler = (key: KeyEvent, input: string) => boolean;

export type PluginHost = {
  readonly pluginId: string;
  panels: PanelRegistry;
  sidebar: SidebarRegistry;
  dialogs: DialogService;
  status: StatusService;
  /** Runs `fn` for each attached target. Work belongs to the target, not to whichever panel is visible. */
  onTarget: (fn: (target: TargetSession) => void | Promise<void>) => Disposable;
  /** Appends a line to the Logs panel. */
  log: (text: string) => void;
  copy: (text: string, what?: string) => void;
};

// ---------------------------------------------------------------- panels

export type ViewProps = {
  /** Rows available to the view (the host reserves the tab strip and footer). */
  height: number;
  columns: number;
  focused: boolean;
  /** Ask the host to focus this view, e.g. after a mouse click. */
  requestFocus: () => void;
};

export type PanelOptions = {
  /** Location of the selection (zero-based browser coordinates). */
  sourceLocation?: () => import('../editor.ts').Frame | undefined;
  commands?: Record<string, (argument: string) => unknown>;
  /** DOM node id (in this session) of the selected element, for DOM breakpoints. */
  domNode?: () => number | undefined;
  /** Globals (like `$req`) to define in the page before running a console expression that uses them. */
  evalContext?: () => Promise<Record<string, unknown>>;
  /** Searchable items. Selecting an item should reveal it in this panel. */
  items?: () => { label: string; select: () => void }[];
  itemIndex?: Accessor<number>;
  /** Local id; registered as `${pluginId}.${id}`. */
  id: string;
  title: string;
  icon?: string;
  color?: string;
  /** Single-character shortcut that selects the panel. Ignored if it is already taken. */
  key?: string;
  view: (props: ViewProps) => JSX.Element;
  /** Keys while the panel is visible and focused. */
  onKey?: KeyHandler;
  /** True while the panel owns all keys (e.g. a search input is open). */
  capturesInput?: Accessor<boolean>;
  /** Replaces the key hints in the footer while it returns an element (e.g. a search input). */
  footer?: () => JSX.Element | undefined | null | false;
  /** Short key hints shown in the footer, like `["z expand", "R reload"]`. */
  hints?: string[] | Accessor<string[]>;
  /** Scroll range shown next to the tab strip. */
  range?: Accessor<{ start: number; end: number; total: number; follow: boolean | null } | null>;
};

export type PanelHandle = Disposable & {
  id: string;
  /** True while this panel is the selected tab (even if focus is on the sidebar). */
  visible: Accessor<boolean>;
  /** True while this panel is selected and has keyboard focus. */
  focused: Accessor<boolean>;
  show: () => void;
};

export type TreeNode = {
  id: string;
  parentId?: string | null;
  label: string;
  color?: string;
  dim?: boolean;
};

export type TreePanelOptions = Omit<PanelOptions, "view" | "onKey" | "footer" | "range" | "capturesInput"> & {
  emptyText?: string;
  onKey?: KeyHandler;
};

export type TreePanelHandle = PanelHandle & {
  setNodes: (nodes: TreeNode[]) => void;
  /** Lines shown in the detail pane; `null` hides it. */
  setDetails: (lines: string[] | null) => void;
  /** Overrides the empty text, e.g. "No React detected". `null` restores it. */
  setMessage: (text: string | null) => void;
  selected: Accessor<string | null>;
  onSelect: (fn: (id: string | null) => void, opts?: { signal?: AbortSignal }) => Disposable;
  clear: () => void;
};

export type PanelRegistry = {
  register: (opts: PanelOptions) => PanelHandle;
  tree: (opts: TreePanelOptions) => TreePanelHandle;
};

// ---------------------------------------------------------------- sidebar, status, dialogs

export type SidebarOptions = {
  id: string;
  title: string;
  view: (props: ViewProps) => JSX.Element;
  onKey?: KeyHandler;
};

export type SidebarRegistry = {
  /** Adds a selectable sidebar view. Targets stays the default and is always reachable. */
  register: (opts: SidebarOptions) => Disposable & { id: string; show: () => void };
};

export type StatusService = {
  /** Sets this plugin's footer status item; `null` removes it. */
  set: (text: string | null) => void;
};

export type DialogAction = { key: string; label: string; value: string };

export type DialogOptions = {
  title: string;
  lines?: string[];
  actions?: DialogAction[];
};

export type DialogService = {
  /** Resolves with the chosen action's value, or `null` when dismissed with Escape. */
  open: (opts: DialogOptions) => Promise<string | null> & { close: () => void };
};

// ---------------------------------------------------------------- targets and page agents

export type TargetSession = {
  info: CdpTarget;
  /** Raw CDP client. Prefer `on`/`send`, which are cleaned up with the target. */
  client: Client;
  /** Aborted when the user detaches, switches targets, or the connection drops. */
  signal: AbortSignal;
  send: <T = any>(method: string, params?: Record<string, unknown>) => Promise<T>;
  on: (event: string, handler: (params: any) => void) => Disposable;
  /** Runs for every new main-frame document (navigation or reload), with a signal for that document. */
  onDocument: (fn: (doc: { signal: AbortSignal }) => void) => Disposable;
  reload: () => Promise<void>;
  connectAgent: (agent: AgentSource, opts?: AgentOptions) => Promise<AgentChannel>;
};

/**
 * Runs inside the page. Must be self-contained: it is serialized with `toString()`.
 * `api.early` is true when it ran before the page's own scripts.
 */
export type AgentSource = string | ((api: AgentApi) => void);

export type AgentApi = {
  early: boolean;
  emit: (event: string, data?: unknown) => void;
  handle: (method: string, fn: (params: any) => unknown) => void;
};

export type AgentOptions = {
  /** "document-start" also installs the agent before the page's scripts on later navigations. */
  start?: "document-start" | "now";
};

export type AgentChannel = Disposable & {
  on: (event: string, fn: (data: any, meta: { early: boolean }) => void) => Disposable;
  /** Rejects if the document changes before the agent replies. */
  request: <T = unknown>(method: string, params?: unknown) => Promise<T>;
};
