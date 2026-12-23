import type { AgentApi } from "webdevtools/plugin";

/**
 * Runs inside the inspected page. It is serialized with toString(), so it must not use imports
 * or anything outside its own body.
 */
export function reactAgent(api: AgentApi) {
  // Page globals; this file is type-checked without the DOM lib.
  const w = globalThis as any;
  const document = w.document;
  const roots = new Set<any>();
  const ids = new WeakMap<object, string>();
  const fibers = new Map<string, any>();
  let nextId = 1;
  let timer: unknown = null;

  // Installing the hook before React loads is what makes live updates possible.
  let hook = w.__REACT_DEVTOOLS_GLOBAL_HOOK__;
  if (!hook && api.early) {
    let rendererId = 0;
    hook = w.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
      renderers: new Map(),
      supportsFiber: true,
      isDisabled: false,
      inject(renderer: unknown) {
        const id = ++rendererId;
        this.renderers.set(id, renderer);
        return id;
      },
      onCommitFiberRoot() {},
      onCommitFiberUnmount() {},
      onPostCommitFiberRoot() {},
      checkDCE() {},
    };
  }
  const live = Boolean(hook);

  const nameOf = (f: any): string | null => {
    const t = f.type;
    if (!t) return null;
    const fnName = (x: any) => x?.displayName || x?.name || null;
    switch (f.tag) {
      case 0: // function
      case 1: // class
      case 15: // simple memo
        return fnName(t) || "Anonymous";
      case 11: // forwardRef
        return t.displayName || `ForwardRef(${fnName(t.render) ?? ""})`;
      case 14: // memo
        return t.displayName || `Memo(${fnName(t.type) ?? ""})`;
    }
    return null;
  };

  const idOf = (f: any) => {
    let id = ids.get(f) ?? (f.alternate ? ids.get(f.alternate) : undefined);
    if (!id) id = `c${nextId++}`;
    ids.set(f, id);
    if (f.alternate) ids.set(f.alternate, id);
    return id;
  };

  const findMountedRoots = () => {
    for (const el of Array.from(document.querySelectorAll("*")) as any[]) {
      for (const k of Object.keys(el)) {
        if (k.startsWith("__reactContainer$") && el[k]?.stateNode) roots.add(el[k].stateNode);
      }
      if (el._reactRootContainer?._internalRoot) roots.add(el._reactRootContainer._internalRoot);
    }
  };

  const snapshot = () => {
    fibers.clear();
    const nodes: { id: string; parentId: string | null; label: string }[] = [];
    const walk = (f: any, parentId: string | null) => {
      for (; f; f = f.sibling) {
        const name = nameOf(f);
        let pid = parentId;
        if (name) {
          const id = idOf(f);
          fibers.set(id, f);
          nodes.push({ id, parentId, label: `<${name}>${f.key != null ? ` key=${f.key}` : ""}` });
          pid = id;
        }
        walk(f.child, pid);
      }
    };
    for (const root of roots) {
      if (!root.current?.child) roots.delete(root);
      else walk(root.current.child, null);
    }
    const injected = roots.size > 0 || (hook?.renderers?.size ?? 0) > 0;
    return { nodes, live, react: roots.size > 0, injected };
  };

  const emitSoon = () => {
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      api.emit("components", snapshot());
    }, 30);
  };

  if (hook) {
    const prev = hook.onCommitFiberRoot;
    hook.onCommitFiberRoot = function (this: unknown, id: number, root: any, ...rest: unknown[]) {
      roots.add(root);
      emitSoon();
      return prev?.call(this, id, root, ...rest);
    };
  }

  const preview = (v: any, depth = 0): string => {
    if (v === null || v === undefined) return String(v);
    if (typeof v === "string") return JSON.stringify(v.length > 60 ? `${v.slice(0, 60)}…` : v);
    if (typeof v === "number" || typeof v === "boolean" || typeof v === "bigint") return String(v);
    if (typeof v === "function") return `ƒ ${v.name || "anonymous"}()`;
    if (typeof v === "symbol") return v.toString();
    if (v.$$typeof) return `<${typeof v.type === "string" ? v.type : v.type?.displayName || v.type?.name || "?"} />`;
    if (Array.isArray(v)) return depth > 0 ? `Array(${v.length})` : `[${v.slice(0, 5).map((x) => preview(x, 1)).join(", ")}${v.length > 5 ? ", …" : ""}]`;
    if (depth > 0) return "{…}";
    const keys = Object.keys(v);
    return `{${keys.slice(0, 5).map((k) => `${k}: ${preview(v[k], 1)}`).join(", ")}${keys.length > 5 ? ", …" : ""}}`;
  };

  api.handle("inspect", ({ id }: { id: string }) => {
    const f = fibers.get(id);
    if (!f) return null;
    const props = f.memoizedProps ?? {};
    return {
      name: nameOf(f),
      key: f.key,
      source: f._debugSource?.fileName ? {
        url: f._debugSource.fileName,
        lineNumber: Math.max(0, (f._debugSource.lineNumber ?? 1) - 1),
        columnNumber: Math.max(0, (f._debugSource.columnNumber ?? 1) - 1),
      } : undefined,
      props: Object.keys(props)
        .filter((k) => k !== "children")
        .map((k) => [k, preview(props[k])]),
    };
  });

  findMountedRoots();
  api.emit("components", snapshot());
  // React may mount after this script runs (document-start, or a still-loading page).
  if (document.readyState !== "complete") {
    w.addEventListener("load", () => {
      findMountedRoots();
      api.emit("components", snapshot());
    });
  }
}
