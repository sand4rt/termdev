#!/usr/bin/env bun
// @bun

// src/cli.ts
var HELP_TEXT = `termdev (Bun + TS)

Usage:
  termdev [options]

  # or inside this repo:
  bun run termdev -- [options]

Options:
  --host <host>         Chrome remote debugging host (default: 127.0.0.1)
  --port <port>         Chrome remote debugging port (default: 9222)
  --target <query>      Auto-attach to first target whose title/url matches query
  --network             Also show basic Network events
  --poll <ms>           Auto refresh targets every N ms (default: 2000, 0 disables)
  --help, -h            Show help

Chrome launch example:
  # macOS
  open -na "Google Chrome" --args --remote-debugging-port=9222 --user-data-dir=/tmp/chrome-cdp

  # Linux/Windows (conceptually)
  chrome --remote-debugging-port=9222 --user-data-dir=/tmp/chrome-cdp
`;
function parseCli(argv) {
  const opts = {
    host: "127.0.0.1",
    port: 9222,
    network: false,
    pollMs: 2000,
    help: false
  };
  const args = [...argv];
  while (args.length > 0) {
    const cur = args.shift();
    if (!cur)
      break;
    if (cur === "--help" || cur === "-h") {
      opts.help = true;
      continue;
    }
    if (cur === "--network") {
      opts.network = true;
      continue;
    }
    if (cur === "--no-network") {
      opts.network = false;
      continue;
    }
    if (cur === "--poll") {
      const v = args.shift();
      if (!v)
        throw new Error("--poll requires a value");
      const ms = Number(v);
      if (!Number.isFinite(ms) || ms < 0)
        throw new Error(`Invalid --poll: ${v}`);
      opts.pollMs = ms;
      continue;
    }
    if (cur === "--no-poll") {
      opts.pollMs = 0;
      continue;
    }
    if (cur === "--host") {
      const v = args.shift();
      if (!v)
        throw new Error("--host requires a value");
      opts.host = v;
      continue;
    }
    if (cur === "--port") {
      const v = args.shift();
      if (!v)
        throw new Error("--port requires a value");
      const p = Number(v);
      if (!Number.isFinite(p) || p <= 0)
        throw new Error(`Invalid --port: ${v}`);
      opts.port = p;
      continue;
    }
    if (cur === "--target") {
      const v = args.shift();
      if (!v)
        throw new Error("--target requires a value");
      opts.targetQuery = v;
      continue;
    }
    throw new Error(`Unknown argument: ${cur}`);
  }
  return opts;
}

// node_modules/@opentui/solid/index.bun.js
import { CliRenderer, createCliRenderer, engine } from "@opentui/core";
import { createTestRenderer } from "@opentui/core/testing";
import {
  ASCIIFontRenderable,
  BoxRenderable,
  CodeRenderable,
  DiffRenderable,
  ImageRenderable,
  InputRenderable,
  LineNumberRenderable,
  MarkdownRenderable,
  ScrollBoxRenderable,
  SelectRenderable,
  TabSelectRenderable,
  TextareaRenderable,
  TextAttributes,
  TextNodeRenderable,
  TextRenderable,
  VideoRenderable
} from "@opentui/core";
import {
  getTimelineEngine,
  Timeline
} from "@opentui/core";

// node_modules/solid-js/dist/server.js
var sharedConfig = {
  context: undefined,
  registry: undefined,
  effects: undefined,
  done: false,
  getContextId() {
    return getContextId(this.context.count);
  },
  getNextContextId() {
    return getContextId(this.context.count++);
  }
};
function getContextId(count) {
  const num = String(count), len = num.length - 1;
  return sharedConfig.context.id + (len ? String.fromCharCode(96 + len) : "") + num;
}
function setHydrateContext(context) {
  sharedConfig.context = context;
}
function nextHydrateContext() {
  return {
    ...sharedConfig.context,
    id: sharedConfig.getNextContextId(),
    count: 0
  };
}
var IS_DEV = false;
var equalFn = (a, b) => a === b;
var $PROXY = Symbol("solid-proxy");
var SUPPORTS_PROXY = typeof Proxy === "function";
var $TRACK = Symbol("solid-track");
var $DEVCOMP = Symbol("solid-dev-component");
var signalOptions = {
  equals: equalFn
};
var ERROR = null;
var runEffects = runQueue;
var STALE = 1;
var PENDING = 2;
var UNOWNED = {
  owned: null,
  cleanups: null,
  context: null,
  owner: null
};
var Owner = null;
var Transition = null;
var Scheduler = null;
var ExternalSourceConfig = null;
var Listener = null;
var Updates = null;
var Effects = null;
var ExecCount = 0;
function createRoot(fn, detachedOwner) {
  const listener = Listener, owner = Owner, unowned = fn.length === 0, current = detachedOwner === undefined ? owner : detachedOwner, root = unowned ? UNOWNED : {
    owned: null,
    cleanups: null,
    context: current ? current.context : null,
    owner: current
  }, updateFn = unowned ? fn : () => fn(createDisposer(root));
  Owner = root;
  Listener = null;
  try {
    return runUpdates(updateFn, true);
  } finally {
    Listener = listener;
    Owner = owner;
  }
}
function createDisposer(root) {
  return () => untrack(() => cleanNode(root));
}
function createSignal(value, options) {
  options = options ? Object.assign({}, signalOptions, options) : signalOptions;
  const s = {
    value,
    observers: null,
    observerSlots: null,
    comparator: options.equals || undefined
  };
  const setter = (value) => {
    if (typeof value === "function") {
      if (Transition && Transition.running && Transition.sources.has(s))
        value = value(s.tValue);
      else
        value = value(s.value);
    }
    return writeSignal(s, value);
  };
  return [readSignal.bind(s), setter];
}
function createRenderEffect(fn, value, options) {
  const c = createComputation(fn, value, false, STALE);
  if (Scheduler && Transition && Transition.running)
    Updates.push(c);
  else
    updateComputation(c);
}
function createEffect(fn, value, options) {
  runEffects = runUserEffects;
  const c = createComputation(fn, value, false, STALE), s = SuspenseContext && useContext(SuspenseContext);
  if (s)
    c.suspense = s;
  if (!options || !options.render)
    c.user = true;
  Effects ? Effects.push(c) : updateComputation(c);
}
function createMemo(fn, value, options) {
  options = options ? Object.assign({}, signalOptions, options) : signalOptions;
  const c = createComputation(fn, value, true, 0);
  c.observers = null;
  c.observerSlots = null;
  c.comparator = options.equals || undefined;
  if (Scheduler && Transition && Transition.running) {
    c.tState = STALE;
    Updates.push(c);
  } else
    updateComputation(c);
  return readSignal.bind(c);
}
function untrack(fn) {
  if (!ExternalSourceConfig && Listener === null)
    return fn();
  const listener = Listener;
  Listener = null;
  try {
    if (ExternalSourceConfig)
      return ExternalSourceConfig.untrack(fn);
    return fn();
  } finally {
    Listener = listener;
  }
}
function on(deps, fn, options) {
  const isArray = Array.isArray(deps);
  let prevInput;
  let defer = options && options.defer;
  return (prevValue) => {
    let input;
    if (isArray) {
      input = Array(deps.length);
      for (let i = 0;i < deps.length; i++)
        input[i] = deps[i]();
    } else
      input = deps();
    if (defer) {
      defer = false;
      return prevValue;
    }
    const result = untrack(() => fn(input, prevInput, prevValue));
    prevInput = input;
    return result;
  };
}
function onMount(fn) {
  createEffect(() => untrack(fn));
}
function onCleanup(fn) {
  if (Owner === null)
    ;
  else if (Owner.cleanups === null)
    Owner.cleanups = [fn];
  else
    Owner.cleanups.push(fn);
  return fn;
}
function startTransition(fn) {
  if (Transition && Transition.running) {
    fn();
    return Transition.done;
  }
  const l = Listener;
  const o = Owner;
  return Promise.resolve().then(() => {
    Listener = l;
    Owner = o;
    let t;
    if (Scheduler || SuspenseContext) {
      t = Transition || (Transition = {
        sources: new Set,
        effects: [],
        promises: new Set,
        disposed: new Set,
        queue: new Set,
        running: true
      });
      t.done || (t.done = new Promise((res) => t.resolve = res));
      t.running = true;
    }
    runUpdates(fn, false);
    Listener = Owner = null;
    return t ? t.done : undefined;
  });
}
var [transPending, setTransPending] = /* @__PURE__ */ createSignal(false);
function createContext(defaultValue, options) {
  const id = Symbol("context");
  return {
    id,
    Provider: createProvider(id),
    defaultValue
  };
}
function useContext(context) {
  let value;
  return Owner && Owner.context && (value = Owner.context[context.id]) !== undefined ? value : context.defaultValue;
}
function children(fn) {
  const children = createMemo(fn);
  const memo = createMemo(() => resolveChildren(children()));
  memo.toArray = () => {
    const c = memo();
    return Array.isArray(c) ? c : c != null ? [c] : [];
  };
  return memo;
}
var SuspenseContext;
function repairObserverSlots(source) {
  source.observerSlots = source.observers.map((observer, slot) => {
    const sources = observer.sources;
    if (!sources)
      return -1;
    for (let i = sources.length - 1;i >= 0; i--) {
      if (sources[i] === source && observer.sourceSlots && observer.sourceSlots[i] === slot)
        return i;
    }
    return sources.lastIndexOf(source);
  });
}
function readSignal() {
  const runningTransition = Transition && Transition.running;
  if (this.sources && (runningTransition ? this.tState : this.state)) {
    if ((runningTransition ? this.tState : this.state) === STALE)
      updateComputation(this);
    else {
      const updates = Updates;
      Updates = null;
      runUpdates(() => lookUpstream(this), false);
      Updates = updates;
    }
  }
  if (Listener) {
    const observers = this.observers;
    if (!observers || observers[observers.length - 1] !== Listener) {
      const sSlot = observers ? observers.length : 0;
      if (!Listener.sources) {
        const sources = [this];
        const sourceSlots = [sSlot];
        Listener.sources = sources;
        Listener.sourceSlots = sourceSlots;
      } else {
        Listener.sources.push(this);
        Listener.sourceSlots.push(sSlot);
      }
      if (!observers) {
        const newObservers = [Listener];
        const newObserverSlots = [Listener.sources.length - 1];
        this.observers = newObservers;
        this.observerSlots = newObserverSlots;
      } else {
        if (!this.observerSlots || this.observerSlots.length !== observers.length)
          repairObserverSlots(this);
        observers.push(Listener);
        this.observerSlots.push(Listener.sources.length - 1);
      }
    }
  }
  if (runningTransition && Transition.sources.has(this))
    return this.tValue;
  return this.value;
}
function writeSignal(node, value, isComp) {
  let current = Transition && Transition.running && Transition.sources.has(node) ? node.tValue : node.value;
  if (!node.comparator || !node.comparator(current, value)) {
    if (Transition) {
      const TransitionRunning = Transition.running;
      if (TransitionRunning || !isComp && Transition.sources.has(node)) {
        Transition.sources.add(node);
        node.tValue = value;
      }
      if (!TransitionRunning)
        node.value = value;
    } else
      node.value = value;
    if (node.observers && node.observers.length) {
      runUpdates(() => {
        for (let i = 0;i < node.observers.length; i += 1) {
          const o = node.observers[i];
          const TransitionRunning = Transition && Transition.running;
          if (TransitionRunning && Transition.disposed.has(o))
            continue;
          if (TransitionRunning ? !o.tState : !o.state) {
            if (o.pure)
              Updates.push(o);
            else
              Effects.push(o);
            if (o.observers)
              markDownstream(o);
          }
          if (!TransitionRunning)
            o.state = STALE;
          else
            o.tState = STALE;
        }
        if (Updates.length > 1e6) {
          Updates = [];
          if (IS_DEV)
            ;
          throw new Error;
        }
      }, false);
    }
  }
  return value;
}
function updateComputation(node) {
  if (!node.fn)
    return;
  cleanNode(node, true);
  const time = ExecCount;
  runComputation(node, Transition && Transition.running && Transition.sources.has(node) ? node.tValue : node.value, time);
  if (Transition && !Transition.running && Transition.sources.has(node)) {
    queueMicrotask(() => {
      runUpdates(() => {
        Transition && (Transition.running = true);
        Listener = Owner = node;
        runComputation(node, node.tValue, time);
        Listener = Owner = null;
      }, false);
    });
  }
}
function runComputation(node, value, time) {
  let nextValue;
  const owner = Owner, listener = Listener;
  Listener = Owner = node;
  try {
    nextValue = node.fn(value);
  } catch (err) {
    if (node.pure) {
      if (Transition && Transition.running) {
        node.tState = STALE;
        node.tOwned && node.tOwned.forEach((n) => cleanNode(n));
        node.tOwned = undefined;
      } else {
        node.state = STALE;
        node.owned && node.owned.forEach((n) => cleanNode(n));
        node.owned = null;
      }
    }
    node.updatedAt = time + 1;
    return handleError(err);
  } finally {
    Listener = listener;
    Owner = owner;
  }
  if (!node.updatedAt || node.updatedAt <= time) {
    if (node.updatedAt != null && "observers" in node) {
      writeSignal(node, nextValue, true);
    } else if (Transition && Transition.running && node.pure) {
      if (!Transition.sources.has(node))
        node.value = nextValue;
      Transition.sources.add(node);
      node.tValue = nextValue;
    } else
      node.value = nextValue;
    node.updatedAt = time;
  }
}
function createComputation(fn, init, pure, state = STALE, options) {
  const c = {
    fn,
    state,
    updatedAt: null,
    owned: null,
    sources: null,
    sourceSlots: null,
    cleanups: null,
    value: init,
    owner: Owner,
    context: Owner ? Owner.context : null,
    pure
  };
  if (Transition && Transition.running) {
    c.state = 0;
    c.tState = state;
  }
  if (Owner === null)
    ;
  else if (Owner !== UNOWNED) {
    if (Transition && Transition.running && Owner.pure) {
      if (!Owner.tOwned)
        Owner.tOwned = [c];
      else
        Owner.tOwned.push(c);
    } else {
      if (!Owner.owned)
        Owner.owned = [c];
      else
        Owner.owned.push(c);
    }
  }
  if (ExternalSourceConfig && c.fn) {
    const sourceFn = c.fn;
    const [track, trigger] = createSignal(undefined, {
      equals: false
    });
    const ordinary = ExternalSourceConfig.factory(sourceFn, trigger);
    onCleanup(() => ordinary.dispose());
    let inTransition;
    let trackedOrdinary = false;
    const triggerInTransition = () => startTransition(trigger).then(() => {
      if (inTransition) {
        inTransition.dispose();
        inTransition = undefined;
        if (!trackedOrdinary)
          trigger();
      }
    });
    c.fn = (x) => {
      track();
      if (Transition && Transition.running) {
        if (!inTransition)
          inTransition = ExternalSourceConfig.factory(sourceFn, triggerInTransition);
        return inTransition.track(x);
      }
      trackedOrdinary = true;
      return ordinary.track(x);
    };
  }
  return c;
}
function runTop(node) {
  const runningTransition = Transition && Transition.running;
  if ((runningTransition ? node.tState : node.state) === 0)
    return;
  if ((runningTransition ? node.tState : node.state) === PENDING)
    return lookUpstream(node);
  if (node.suspense && untrack(node.suspense.inFallback))
    return node.suspense.effects.push(node);
  const ancestors = [node];
  while ((node = node.owner) && (!node.updatedAt || node.updatedAt < ExecCount)) {
    if (runningTransition && Transition.disposed.has(node))
      return;
    if (runningTransition ? node.tState : node.state)
      ancestors.push(node);
  }
  for (let i = ancestors.length - 1;i >= 0; i--) {
    node = ancestors[i];
    if (runningTransition) {
      let top = node, prev = ancestors[i + 1];
      while ((top = top.owner) && top !== prev) {
        if (Transition.disposed.has(top))
          return;
      }
    }
    if ((runningTransition ? node.tState : node.state) === STALE) {
      updateComputation(node);
    } else if ((runningTransition ? node.tState : node.state) === PENDING) {
      const updates = Updates;
      Updates = null;
      runUpdates(() => lookUpstream(node, ancestors[0]), false);
      Updates = updates;
    }
  }
}
function runUpdates(fn, init) {
  if (Updates)
    return fn();
  let wait = false;
  if (!init)
    Updates = [];
  if (Effects)
    wait = true;
  else
    Effects = [];
  ExecCount++;
  try {
    const res = fn();
    completeUpdates(wait);
    return res;
  } catch (err) {
    if (!wait)
      Effects = null;
    Updates = null;
    handleError(err);
  }
}
function completeUpdates(wait) {
  if (Updates) {
    if (Scheduler && Transition && Transition.running)
      scheduleQueue(Updates);
    else
      runQueue(Updates);
    Updates = null;
  }
  if (wait)
    return;
  let res;
  if (Transition) {
    if (!Transition.promises.size && !Transition.queue.size) {
      const sources = Transition.sources;
      const disposed = Transition.disposed;
      Effects.push.apply(Effects, Transition.effects);
      res = Transition.resolve;
      for (const e of Effects) {
        "tState" in e && (e.state = e.tState);
        delete e.tState;
      }
      Transition = null;
      runUpdates(() => {
        for (const d of disposed)
          cleanNode(d);
        for (const v of sources) {
          v.value = v.tValue;
          if (v.owned) {
            for (let i = 0, len = v.owned.length;i < len; i++)
              cleanNode(v.owned[i]);
          }
          if (v.tOwned)
            v.owned = v.tOwned;
          delete v.tValue;
          delete v.tOwned;
          v.tState = 0;
        }
        setTransPending(false);
      }, false);
    } else if (Transition.running) {
      Transition.running = false;
      Transition.effects.push.apply(Transition.effects, Effects);
      Effects = null;
      setTransPending(true);
      return;
    }
  }
  const e = Effects;
  Effects = null;
  if (e.length)
    runUpdates(() => runEffects(e), false);
  if (res)
    res();
}
function runQueue(queue) {
  for (let i = 0;i < queue.length; i++)
    runTop(queue[i]);
}
function scheduleQueue(queue) {
  for (let i = 0;i < queue.length; i++) {
    const item = queue[i];
    const tasks = Transition.queue;
    if (!tasks.has(item)) {
      tasks.add(item);
      Scheduler(() => {
        tasks.delete(item);
        runUpdates(() => {
          Transition.running = true;
          runTop(item);
        }, false);
        Transition && (Transition.running = false);
      });
    }
  }
}
function runUserEffects(queue) {
  let i, userLength = 0;
  for (i = 0;i < queue.length; i++) {
    const e = queue[i];
    if (!e.user)
      runTop(e);
    else
      queue[userLength++] = e;
  }
  if (sharedConfig.context) {
    if (sharedConfig.count) {
      sharedConfig.effects || (sharedConfig.effects = []);
      sharedConfig.effects.push(...queue.slice(0, userLength));
      return;
    }
    setHydrateContext();
  }
  if (sharedConfig.effects && (sharedConfig.done || !sharedConfig.count)) {
    queue = [...sharedConfig.effects, ...queue];
    userLength += sharedConfig.effects.length;
    delete sharedConfig.effects;
  }
  for (i = 0;i < userLength; i++)
    runTop(queue[i]);
}
function lookUpstream(node, ignore) {
  const runningTransition = Transition && Transition.running;
  if (runningTransition)
    node.tState = 0;
  else
    node.state = 0;
  for (let i = 0;i < node.sources.length; i += 1) {
    const source = node.sources[i];
    if (source.sources) {
      const state = runningTransition ? source.tState : source.state;
      if (state === STALE) {
        if (source !== ignore && (!source.updatedAt || source.updatedAt < ExecCount))
          runTop(source);
      } else if (state === PENDING)
        lookUpstream(source, ignore);
    }
  }
}
function markDownstream(node) {
  const runningTransition = Transition && Transition.running;
  for (let i = 0;i < node.observers.length; i += 1) {
    const o = node.observers[i];
    if (runningTransition ? !o.tState : !o.state) {
      if (runningTransition)
        o.tState = PENDING;
      else
        o.state = PENDING;
      if (o.pure)
        Updates.push(o);
      else
        Effects.push(o);
      o.observers && markDownstream(o);
    }
  }
}
function releaseTransitionSource(node) {
  if (Transition && Transition.sources.has(node)) {
    Transition.sources.delete(node);
    delete node.tValue;
  }
}
function cleanNode(node, recompute) {
  let i;
  if (node.sources) {
    while (node.sources.length) {
      const source = node.sources.pop(), index = node.sourceSlots.pop(), obs = source.observers;
      if (obs && obs.length) {
        if (!source.observerSlots || source.observerSlots.length !== obs.length)
          repairObserverSlots(source);
        const n = obs.pop(), s = source.observerSlots.pop();
        if (index < obs.length) {
          n.sourceSlots[s] = index;
          obs[index] = n;
          source.observerSlots[index] = s;
        }
      }
      if (!recompute && (!obs || !obs.length) && Transition)
        releaseTransitionSource(source);
    }
  }
  if (node.tOwned) {
    for (i = node.tOwned.length - 1;i >= 0; i--)
      cleanNode(node.tOwned[i]);
    delete node.tOwned;
  }
  if (Transition && Transition.running && node.pure) {
    reset(node, true);
  } else if (node.owned) {
    for (i = node.owned.length - 1;i >= 0; i--)
      cleanNode(node.owned[i]);
    node.owned = null;
  }
  if (!recompute)
    releaseTransitionSource(node);
  if (node.cleanups) {
    for (i = node.cleanups.length - 1;i >= 0; i--)
      node.cleanups[i]();
    node.cleanups = null;
  }
  if (Transition && Transition.running)
    node.tState = 0;
  else
    node.state = 0;
}
function reset(node, top) {
  if (!top) {
    node.tState = 0;
    Transition.disposed.add(node);
    releaseTransitionSource(node);
  }
  if (node.owned) {
    for (let i = 0;i < node.owned.length; i++)
      reset(node.owned[i]);
  }
}
function castError(err) {
  if (err instanceof Error)
    return err;
  return new Error(typeof err === "string" ? err : "Unknown error", {
    cause: err
  });
}
function runErrors(err, fns, owner) {
  try {
    for (const f of fns)
      f(err);
  } catch (e) {
    handleError(e, owner && owner.owner || null);
  }
}
function handleError(err, owner = Owner) {
  const fns = ERROR && owner && owner.context && owner.context[ERROR];
  const error = castError(err);
  if (!fns)
    throw error;
  if (Effects)
    Effects.push({
      fn() {
        runErrors(error, fns, owner);
      },
      state: STALE
    });
  else
    runErrors(error, fns, owner);
}
function resolveChildren(children) {
  if (typeof children === "function" && !children.length)
    return resolveChildren(children());
  if (Array.isArray(children)) {
    const results = [];
    for (let i = 0;i < children.length; i++) {
      const result = resolveChildren(children[i]);
      if (Array.isArray(result)) {
        if (result.length < 32768)
          results.push.apply(results, result);
        else
          for (let j = 0;j < result.length; j++)
            results.push(result[j]);
      } else {
        results.push(result);
      }
    }
    return results;
  }
  return children;
}
function createProvider(id, options) {
  return function provider(props) {
    let res;
    createRenderEffect(() => res = untrack(() => {
      Owner.context = {
        ...Owner.context,
        [id]: props.value
      };
      return children(() => props.children);
    }), undefined);
    return res;
  };
}
var FALLBACK = Symbol("fallback");
function dispose(d) {
  for (let i = 0;i < d.length; i++)
    d[i]();
}
function mapArray(list, mapFn, options = {}) {
  let items = [], mapped = [], disposers = [], len = 0, indexes = mapFn.length > 1 ? [] : null;
  onCleanup(() => dispose(disposers));
  return () => {
    let newItems = list() || [], newLen = newItems.length, i, j;
    newItems[$TRACK];
    return untrack(() => {
      let newIndices, newIndicesNext, temp, tempdisposers, tempIndexes, start, end, newEnd, item;
      if (newLen === 0) {
        if (len !== 0) {
          dispose(disposers);
          disposers = [];
          items = [];
          mapped = [];
          len = 0;
          indexes && (indexes = []);
        }
        if (options.fallback) {
          items = [FALLBACK];
          mapped[0] = createRoot((disposer) => {
            disposers[0] = disposer;
            return options.fallback();
          });
          len = 1;
        }
      } else if (len === 0) {
        mapped = new Array(newLen);
        for (j = 0;j < newLen; j++) {
          items[j] = newItems[j];
          mapped[j] = createRoot(mapper);
        }
        len = newLen;
      } else {
        temp = new Array(newLen);
        tempdisposers = new Array(newLen);
        indexes && (tempIndexes = new Array(newLen));
        for (start = 0, end = Math.min(len, newLen);start < end && items[start] === newItems[start]; start++)
          ;
        for (end = len - 1, newEnd = newLen - 1;end >= start && newEnd >= start && items[end] === newItems[newEnd]; end--, newEnd--) {
          temp[newEnd] = mapped[end];
          tempdisposers[newEnd] = disposers[end];
          indexes && (tempIndexes[newEnd] = indexes[end]);
        }
        newIndices = new Map;
        newIndicesNext = new Array(newEnd + 1);
        for (j = newEnd;j >= start; j--) {
          item = newItems[j];
          i = newIndices.get(item);
          newIndicesNext[j] = i === undefined ? -1 : i;
          newIndices.set(item, j);
        }
        for (i = start;i <= end; i++) {
          item = items[i];
          j = newIndices.get(item);
          if (j !== undefined && j !== -1) {
            temp[j] = mapped[i];
            tempdisposers[j] = disposers[i];
            indexes && (tempIndexes[j] = indexes[i]);
            j = newIndicesNext[j];
            newIndices.set(item, j);
          } else
            disposers[i]();
        }
        for (j = start;j < newLen; j++) {
          if (j in temp) {
            mapped[j] = temp[j];
            disposers[j] = tempdisposers[j];
            if (indexes) {
              indexes[j] = tempIndexes[j];
              indexes[j](j);
            }
          } else
            mapped[j] = createRoot(mapper);
        }
        mapped = mapped.slice(0, len = newLen);
        items = newItems.slice(0);
      }
      return mapped;
    });
    function mapper(disposer) {
      disposers[j] = disposer;
      if (indexes) {
        const [s, set] = createSignal(j);
        indexes[j] = set;
        return mapFn(newItems[j], s);
      }
      return mapFn(newItems[j]);
    }
  };
}
var hydrationEnabled = false;
function createComponent(Comp, props) {
  if (hydrationEnabled) {
    if (sharedConfig.context) {
      const c = sharedConfig.context;
      setHydrateContext(nextHydrateContext());
      const r = untrack(() => Comp(props || {}));
      setHydrateContext(c);
      return r;
    }
  }
  return untrack(() => Comp(props || {}));
}
function trueFn() {
  return true;
}
var propTraps = {
  get(_, property, receiver) {
    if (property === $PROXY)
      return receiver;
    return _.get(property);
  },
  has(_, property) {
    if (property === $PROXY)
      return true;
    return _.has(property);
  },
  set: trueFn,
  deleteProperty: trueFn,
  getOwnPropertyDescriptor(_, property) {
    return {
      configurable: true,
      enumerable: true,
      get() {
        return _.get(property);
      },
      set: trueFn,
      deleteProperty: trueFn
    };
  },
  ownKeys(_) {
    return _.keys();
  }
};
function resolveSource(s) {
  return !(s = typeof s === "function" ? s() : s) ? {} : s;
}
function resolveSources() {
  for (let i = 0, length = this.length;i < length; ++i) {
    const v = this[i]();
    if (v !== undefined)
      return v;
  }
}
function mergeProps(...sources) {
  let proxy = false;
  for (let i = 0;i < sources.length; i++) {
    const s = sources[i];
    proxy = proxy || !!s && $PROXY in s;
    sources[i] = typeof s === "function" ? (proxy = true, createMemo(s)) : s;
  }
  if (SUPPORTS_PROXY && proxy) {
    return new Proxy({
      get(property) {
        for (let i = sources.length - 1;i >= 0; i--) {
          const v = resolveSource(sources[i])[property];
          if (v !== undefined)
            return v;
        }
      },
      has(property) {
        for (let i = sources.length - 1;i >= 0; i--) {
          if (property in resolveSource(sources[i]))
            return true;
        }
        return false;
      },
      keys() {
        const keys = [];
        for (let i = 0;i < sources.length; i++)
          keys.push(...Object.keys(resolveSource(sources[i])));
        return [...new Set(keys)];
      }
    }, propTraps);
  }
  const sourcesMap = {};
  const defined = Object.create(null);
  for (let i = sources.length - 1;i >= 0; i--) {
    const source = sources[i];
    if (!source)
      continue;
    const sourceKeys = Object.getOwnPropertyNames(source);
    for (let i = sourceKeys.length - 1;i >= 0; i--) {
      const key = sourceKeys[i];
      if (key === "__proto__" || key === "constructor")
        continue;
      const desc = Object.getOwnPropertyDescriptor(source, key);
      if (!defined[key]) {
        defined[key] = desc.get ? {
          enumerable: true,
          configurable: true,
          get: resolveSources.bind(sourcesMap[key] = [desc.get.bind(source)])
        } : desc.value !== undefined ? desc : undefined;
      } else {
        const sources = sourcesMap[key];
        if (sources) {
          if (desc.get)
            sources.push(desc.get.bind(source));
          else if (desc.value !== undefined)
            sources.push(() => desc.value);
        }
      }
    }
  }
  const target = {};
  const definedKeys = Object.keys(defined);
  for (let i = definedKeys.length - 1;i >= 0; i--) {
    const key = definedKeys[i], desc = defined[key];
    if (desc && desc.get)
      Object.defineProperty(target, key, desc);
    else
      target[key] = desc ? desc.value : undefined;
  }
  return target;
}
var narrowedError = (name) => `Stale read from <${name}>.`;
function For(props) {
  const fallback = "fallback" in props && {
    fallback: () => props.fallback
  };
  return createMemo(mapArray(() => props.each, props.children, fallback || undefined));
}
function Show(props) {
  const keyed = props.keyed;
  const conditionValue = createMemo(() => props.when, undefined, undefined);
  const condition = keyed ? conditionValue : createMemo(conditionValue, undefined, {
    equals: (a, b) => !a === !b
  });
  return createMemo(() => {
    const c = condition();
    if (c) {
      const child = props.children;
      const fn = typeof child === "function" && child.length > 0;
      return fn ? untrack(() => child(keyed ? c : () => {
        if (!untrack(condition))
          throw narrowedError("Show");
        return conditionValue();
      })) : child;
    }
    return props.fallback;
  }, undefined, undefined);
}
function Switch(props) {
  const chs = children(() => props.children);
  const switchFunc = createMemo(() => {
    const ch = chs();
    const mps = Array.isArray(ch) ? ch : [ch];
    let func = () => {
      return;
    };
    for (let i = 0;i < mps.length; i++) {
      const index = i;
      const mp = mps[i];
      const prevFunc = func;
      const conditionValue = createMemo(() => prevFunc() ? undefined : mp.when, undefined, undefined);
      const condition = mp.keyed ? conditionValue : createMemo(conditionValue, undefined, {
        equals: (a, b) => !a === !b
      });
      func = () => prevFunc() || (condition() ? [index, conditionValue, mp] : undefined);
    }
    return func;
  });
  return createMemo(() => {
    const sel = switchFunc()();
    if (!sel)
      return props.fallback;
    const [index, conditionValue, mp] = sel;
    const child = mp.children;
    const fn = typeof child === "function" && child.length > 0;
    return fn ? untrack(() => child(mp.keyed ? conditionValue() : () => {
      if (untrack(switchFunc)()?.[0] !== index)
        throw narrowedError("Match");
      return conditionValue();
    })) : child;
  }, undefined, undefined);
}
function Match(props) {
  return props;
}

// node_modules/@opentui/solid/index.bun.js
import { Renderable as Renderable2 } from "@opentui/core";
import {
  createTextAttributes,
  ImageRenderable as ImageRenderable2,
  isRenderable,
  isTextNodeRenderable,
  Renderable,
  RootTextNodeRenderable,
  setRenderableProp,
  TextNodeRenderable as TextNodeRenderable2,
  TextRenderable as TextRenderable2,
  TextTableRenderable
} from "@opentui/core";

// node_modules/entities/dist/esm/decode-codepoint.js
var _a;
var decodeMap = new Map([
  [0, 65533],
  [128, 8364],
  [130, 8218],
  [131, 402],
  [132, 8222],
  [133, 8230],
  [134, 8224],
  [135, 8225],
  [136, 710],
  [137, 8240],
  [138, 352],
  [139, 8249],
  [140, 338],
  [142, 381],
  [145, 8216],
  [146, 8217],
  [147, 8220],
  [148, 8221],
  [149, 8226],
  [150, 8211],
  [151, 8212],
  [152, 732],
  [153, 8482],
  [154, 353],
  [155, 8250],
  [156, 339],
  [158, 382],
  [159, 376]
]);
var fromCodePoint = (_a = String.fromCodePoint) !== null && _a !== undefined ? _a : (codePoint) => {
  let output = "";
  if (codePoint > 65535) {
    codePoint -= 65536;
    output += String.fromCharCode(codePoint >>> 10 & 1023 | 55296);
    codePoint = 56320 | codePoint & 1023;
  }
  output += String.fromCharCode(codePoint);
  return output;
};
function replaceCodePoint(codePoint) {
  var _a;
  if (codePoint >= 55296 && codePoint <= 57343 || codePoint > 1114111) {
    return 65533;
  }
  return (_a = decodeMap.get(codePoint)) !== null && _a !== undefined ? _a : codePoint;
}

// node_modules/entities/dist/esm/internal/decode-shared.js
function decodeBase64(input) {
  const binary = typeof atob === "function" ? atob(input) : typeof Buffer.from === "function" ? Buffer.from(input, "base64").toString("binary") : new Buffer(input, "base64").toString("binary");
  const evenLength = binary.length & ~1;
  const out = new Uint16Array(evenLength / 2);
  for (let index = 0, outIndex = 0;index < evenLength; index += 2) {
    const lo = binary.charCodeAt(index);
    const hi = binary.charCodeAt(index + 1);
    out[outIndex++] = lo | hi << 8;
  }
  return out;
}

// node_modules/entities/dist/esm/generated/decode-data-html.js
var htmlDecodeTree = /* @__PURE__ */ decodeBase64("QR08ALkAAgH6AYsDNQR2BO0EPgXZBQEGLAbdBxMISQrvCmQLfQurDKQNLw4fD4YPpA+6D/IPAAAAAAAAAAAAAAAAKhBMEY8TmxUWF2EYLBkxGuAa3RsJHDscWR8YIC8jSCSIJcMl6ie3Ku8rEC0CLjoupS7kLgAIRU1hYmNmZ2xtbm9wcnN0dVQAWgBeAGUAaQBzAHcAfgCBAIQAhwCSAJoAoACsALMAbABpAGcAO4DGAMZAUAA7gCYAJkBjAHUAdABlADuAwQDBQHIiZXZlAAJhAAFpeW0AcgByAGMAO4DCAMJAEGRyAADgNdgE3XIAYQB2AGUAO4DAAMBA8CFoYZFj4SFjcgBhZAAAoFMqAAFncIsAjgBvAG4ABGFmAADgNdg43fAlbHlGdW5jdGlvbgCgYSBpAG4AZwA7gMUAxUAAAWNzpACoAHIAAOA12Jzc6SFnbgCgVCJpAGwAZABlADuAwwDDQG0AbAA7gMQAxEAABGFjZWZvcnN1xQDYANoA7QDxAPYA+QD8AAABY3LJAM8AayNzbGFzaAAAoBYidgHTANUAAKDnKmUAZAAAoAYjeQARZIABY3J0AOAA5QDrAGEidXNlAACgNSLuI291bGxpcwCgLCFhAJJjcgAA4DXYBd1wAGYAAOA12Dnd5SF2ZdhiYwDyAOoAbSJwZXEAAKBOIgAHSE9hY2RlZmhpbG9yc3UXARoBHwE6AVIBVQFiAWQBZgGCAakB6QHtAfIBYwB5ACdkUABZADuAqQCpQIABY3B5ACUBKAE1AfUhdGUGYWmg0iJ0KGFsRGlmZmVyZW50aWFsRAAAoEUhbCJleXMAAKAtIQACYWVpb0EBRAFKAU0B8iFvbgxhZABpAGwAO4DHAMdAcgBjAAhhbiJpbnQAAKAwIm8AdAAKYQABZG5ZAV0BaSJsbGEAuGB0I2VyRG90ALdg8gA5AWkAp2NyImNsZQAAAkRNUFRwAXQBeQF9AW8AdAAAoJkiaSJudXMAAKCWIuwhdXMAoJUiaSJtZXMAAKCXIm8AAAFjc4cBlAFrKndpc2VDb250b3VySW50ZWdyYWwAAKAyImUjQ3VybHkAAAFEUZwBpAFvJXVibGVRdW90ZQAAoB0gdSJvdGUAAKAZIAACbG5wdbABtgHNAdgBbwBuAGWgNyIAoHQqgAFnaXQAvAHBAcUB8iJ1ZW50AKBhIm4AdAAAoC8i7yV1ckludGVncmFsAKAuIgABZnLRAdMBAKACIe8iZHVjdACgECJuLnRlckNsb2Nrd2lzZUNvbnRvdXJJbnRlZ3JhbAAAoDMi7yFzcwCgLypjAHIAAOA12J7ccABDoNMiYQBwAACgTSKABURKU1phY2VmaW9zAAsCEgIVAhgCGwIsAjQCOQI9AnMCfwNvoEUh9CJyYWhkAKARKWMAeQACZGMAeQAFZGMAeQAPZIABZ3JzACECJQIoAuchZXIAoCEgcgAAoKEhaAB2AACg5CoAAWF5MAIzAvIhb24OYRRkbAB0oAciYQCUY3IAAOA12AfdAAFhZkECawIAAWNtRQJnAvIjaXRpY2FsAAJBREdUUAJUAl8CYwJjInV0ZQC0YG8AdAFZAloC2WJiJGxlQWN1dGUA3WJyImF2ZQBgYGkibGRlANxi7yFuZACgxCJmJWVyZW50aWFsRAAAoEYhcAR9AgAAAAAAAIECjgIAABoDZgAA4DXYO91EoagAhQKJAm8AdAAAoNwgcSJ1YWwAAKBQIuIhbGUAA0NETFJVVpkCqAK1Au8C/wIRA28AbgB0AG8AdQByAEkAbgB0AGUAZwByAGEA7ADEAW8AdAKvAgAAAACwAqhgbiNBcnJvdwAAoNMhAAFlb7kC0AJmAHQAgAFBUlQAwQLGAs0CciJyb3cAAKDQIekkZ2h0QXJyb3cAoNQhZQDlACsCbgBnAAABTFLWAugC5SFmdAABQVLcAuECciJyb3cAAKD4J+kkZ2h0QXJyb3cAoPon6SRnaHRBcnJvdwCg+SdpImdodAAAAUFU9gL7AnIicm93AACg0iFlAGUAAKCoInAAQQIGAwAAAAALA3Iicm93AACg0SFvJHduQXJyb3cAAKDVIWUlcnRpY2FsQmFyAACgJSJuAAADQUJMUlRhJAM2AzoDWgNxA3oDciJyb3cAAKGTIUJVLAMwA2EAcgAAoBMpcCNBcnJvdwAAoPUhciJldmUAEWPlIWZ00gJDAwAASwMAAFIDaSVnaHRWZWN0b3IAAKBQKWUkZVZlY3RvcgAAoF4p5SJjdG9yQqC9IWEAcgAAoFYpaSJnaHQA1AFiAwAAaQNlJGVWZWN0b3IAAKBfKeUiY3RvckKgwSFhAHIAAKBXKWUAZQBBoKQiciJyb3cAAKCnIXIAcgBvAPcAtAIAAWN0gwOHA3IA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YwAAoN8i4SFycnCgtiEAoD0pgKIqImJjZG9zACsVMBU6FT4VQRVyImNhcAAAoEgqAAFhdTQVNxVwAACgRipwAACgSipvAHQAAKCNInIAAKBFKgDgKiIA/gACYWxydksVURVuFXMVcgByAG2gtyEAoDwpeQCAAWV2dwBYFWUVaRVxAHACXxUAAAAAYxVyAGUA4wAXFXUA4wAZFWUAZQAAoM4iZSJkZ2UAAKDPImUAbgA7gKQApEBlI2Fycm93AAABbHJ7FX8V5SFmdACgtiFpImdodAAAoLchZQDkAG0VAAFjaYsVkRVvAG4AaQBuAPQAkwFuAHQAAKAxImwiY3R5AACgLSOACUFIYWJjZGVmaGlqbG9yc3R1d3oAuBW7Fb8V1RXgFegV+RUKFhUWHxZUFlcWZRbFFtsW7xb7FgUXChdyAPIAtAJhAHIAAKBlKQACZ2xyc8YVyhXOFdAV5yFlcgCgICDlIXRoAKA4IfIA9QxoAHagECAAoKMiawHZFd4VYSJyb3cAAKAPKWEA4wBfAgABYXnkFecV8iFvbg9hNGQAoUYhYW/tFfQVAAFnciEC8RVyAACgyiF0InNlcQAAoHcqgAFnbG0A/xUCFgUWO4CwALBAdABhALRjcCJ0eXYAAKCxKQABaXIOFhIW8yFodACgfykA4DXYId1hAHIAAAFschsWHRYAoMMhAKDCIYACYWVnc3YAKBauAjYWOhY+Fm0AAKHEIm9zLhY0Fm4AZABzoMQi9SFpdACgZiZhIm1tYQDdY2kAbgAAoPIiAKH3AGlvQxZRFmQAZQAAgfcAO29KFksW90BuI3RpbWVzAACgxyJuAPgAUBZjAHkAUmRjAG8CXhYAAAAAYhZyAG4AAKAeI28AcAAAoA0jgAJscHR1dwBuFnEWdRaSFp4W7CFhciRgZgAA4DXYVd0AotkCZW1wc30WhBaJFo0WcQBkoFAibwB0AACgUSJpIm51cwAAoDgi7CF1cwCgFCLxInVhcmUAoKEiYgBsAGUAYgBhAHIAdwBlAGQAZwDlANcAbgCAAWFkaAClFqoWtBZyAHIAbwD3APUMbwB3AG4AYQByAHIAbwB3APMA8xVhI3Jwb29uAAABbHK8FsAWZQBmAPQAHBZpAGcAaAD0AB4WYgHJFs8WawBhAHIAbwD3AJILbwLUFgAAAADYFnIAbgAAoB8jbwBwAACgDCOAAWNvdADhFukW7BYAAXJ55RboFgDgNdi53FVkbAAAoPYp8iFvaxFhAAFkcvMW9xZvAHQAAKDxImkA5qC/JVsSAAFhaP8WAhdyAPIANQNhAPIA1wvhIm5nbGUAoKYpAAFjaQ4XEBd5AF9k5yJyYXJyAKD/JwAJRGFjZGVmZ2xtbm9wcXJzdHV4MRc4F0YXWxcyBF4XaRd5F40XrBe0F78X2RcVGCEYLRg1GEAYAAFEbzUXgRZvAPQA+BUAAWNzPBdCF3UAdABlADuA6QDpQPQhZXIAoG4qAAJhaW95TRdQF1YXWhfyIW9uG2FyAGOgViI7gOoA6kDsIW9uAKBVIk1kbwB0ABdhAAFEcmIXZhdvAHQAAKBSIgDgNdgi3XKhmipuF3QXYQB2AGUAO4DoAOhAZKCWKm8AdAAAoJgqgKGZKmlscwCAF4UXhxfuInRlcnMAoOcjAKATIWSglSpvAHQAAKCXKoABYXBzAJMXlheiF2MAcgATYXQAeQBzogUinxcAAAAAoRdlAHQAAKAFInAAMaADIDMBqRerFwCgBCAAoAUgAAFnc7AXsRdLYXAAAKACIAABZ3C4F7sXbwBuABlhZgAA4DXYVt2AAWFscwDFF8sXzxdyAHOg1SJsAACg4yl1AHMAAKBxKmkAAKG1A2x21RfYF28AbgC1Y/VjAAJjc3V24BfoF/0XEBgAAWlv5BdWF3IAYwAAoFYiaQLuFwAAAADwF+0ADQThIW50AAFnbPUX+Rd0AHIAAKCWKuUhc3MAoJUqgAFhZWkAAxgGGAoYbABzAD1gcwB0AACgXyJ2AESgYSJEAACgeCrwImFyc2wAoOUpAAFEYRkYHRhvAHQAAKBTInIAcgAAoHEpgAFjZGkAJxgqGO0XcgAAoC8hbwD0AIwCAAFhaDEYMhi3YzuA8ADwQAABbXI5GD0YbAA7gOsA60BvAACgrCCAAWNpcABGGEgYSxhsACFgcwD0ACwEAAFlb08YVxhjAHQAYQB0AGkAbwDuABoEbgBlAG4AdABpAGEAbADlADME4Ql1GAAAgRgAAIMYiBgAAAAAoRilGAAAqhgAALsYvhjRGAAA1xgnGWwAbABpAG4AZwBkAG8AdABzAGUA8QBlF3kARGRtImFsZQAAoEAmgAFpbHIAjRiRGJ0Y7CFpZwCgA/tpApcYAAAAAJoYZwAAoAD7aQBnAACgBPsA4DXYI93sIWlnAKAB++whaWcA4GYAagCAAWFsdACvGLIYthh0AACgbSZpAGcAAKAC+24AcwAAoLElbwBmAJJh8AHCGAAAxhhmAADgNdhX3QABYWvJGMwYbADsAGsEdqDUIgCg2SphI3J0aW50AACgDSoAAWFv2hgiGQABY3PeGB8ZsQPnGP0YBRkSGRUZAAAdGbID7xjyGPQY9xj5GAAA+xg7gL0AvUAAoFMhO4C8ALxAAKBVIQCgWSEAoFshswEBGQAAAxkAoFQhAKBWIbQCCxkOGQAAAAAQGTuAvgC+QACgVyEAoFwhNQAAoFghtgEZGQAAGxkAoFohAKBdITgAAKBeIWwAAKBEIHcAbgAAoCIjYwByAADgNdi73IAIRWFiY2RlZmdpamxub3JzdHYARhlKGVoZXhlmGWkZkhmWGZkZnRmgGa0ZxhnLGc8Z4BkjGmygZyIAoIwqgAFjbXAAUBlTGVgZ9SF0ZfVhbQBhAOSgswM6FgCghipyImV2ZQAfYQABaXliGWUZcgBjAB1hM2RvAHQAIWGAoWUibHFzAMYEcBl6GfGhZSLOBAAAdhlsAGEAbgD0AN8EgKF+KmNkbACBGYQZjBljAACgqSpvAHQAb6CAKmyggioAoIQqZeDbIgD+cwAAoJQqcgAA4DXYJN3noGsirATtIWVsAKA3IWMAeQBTZIChdyJFYWoApxmpGasZAKCSKgCgpSoAoKQqAAJFYWVztBm2Gb0ZwhkAoGkicABwoIoq8iFveACgiipxoIgq8aCIKrUZaQBtAACg5yJwAGYAAOA12FjdYQB2AOUAYwIAAWNp0xnWGXIAAKAKIW0AAKFzImVs3BneGQCgjioAoJAqAIM+ADtjZGxxco0E6xn0GfgZ/BkBGgABY2nvGfEZAKCnKnIAAKB6Km8AdAAAoNci0CFhcgCglSl1ImVzdAAAoHwqgAJhZGVscwAKGvQZFhrVBCAa8AEPGgAAFBpwAHIAbwD4AFkZcgAAoHgpcQAAAWxxxAQbGmwAZQBzAPMASRlpAO0A5AQAAWVuJxouGnIjdG5lcXEAAOBpIgD+xQAsGgAFQWFiY2Vma29zeUAaQxpmGmoabRqDGocalhrCGtMacgDyAMwCAAJpbG1yShpOGlAaVBpyAHMA8ABxD2YAvWBpAGwA9AASBQABZHJYGlsaYwB5AEpkAKGUIWN3YBpkGmkAcgAAoEgpAKCtIWEAcgAAoA8h6SFyYyVhgAFhbHIAcxp7Gn8a8iF0c3WgZSZpAHQAAKBlJuwhaXAAoCYg4yFvbgCguSJyAADgNdgl3XMAAAFld4wakRphInJvdwAAoCUpYSJyb3cAAKAmKYACYW1vcHIAnxqjGqcauhq+GnIAcgAAoP8h9CFodACgOyJrAAABbHKsGrMaZSRmdGFycm93AACgqSHpJGdodGFycm93AKCqIWYAAOA12Fnd4iFhcgCgFSCAAWNsdADIGswa0BpyAADgNdi93GEAcwDoAGka8iFvaydhAAFicNca2xr1IWxsAKBDIOghZW4AoBAg4Qr2GgAA/RoAAAgbExsaGwAAIRs7GwAAAAA+G2IbmRuVG6sbAACyG80b0htjAHUAdABlADuA7QDtQAChYyBpeQEbBhtyAGMAO4DuAO5AOGQAAWN4CxsNG3kANWRjAGwAO4ChAKFAAAFmcssCFhsA4DXYJt1yAGEAdgBlADuA7ADsQIChSCFpbm8AJxsyGzYbAAFpbisbLxtuAHQAAKAMKnQAAKAtIuYhaW4AoNwpdABhAACgKSHsIWlnM2GAAWFvcABDG1sbXhuAAWNndABJG0sbWRtyACthgAFlbHAAcQVRG1UbaQBuAOUAyAVhAHIA9AByBWgAMWFmAACgtyJlAGQAtWEAoggiY2ZvdGkbbRt1G3kb4SFyZQCgBSFpAG4AdKAeImkAZQAAoN0pZABvAPQAWxsAoisiY2VscIEbhRuPG5QbYQBsAACguiIAAWdyiRuNG2UAcgDzACMQ4wCCG2EicmhrAACgFyryIW9kAKA8KgACY2dwdJ8boRukG6gbeQBRZG8AbgAvYWYAAOA12FrdYQC5Y3UAZQBzAHQAO4C/AL9AAAFjabUbuRtyAADgNdi+3G4AAKIIIkVkc3bCG8QbyBvQAwCg+SJvAHQAAKD1Inag9CIAoPMiaaBiIOwhZGUpYesB1hsAANkbYwB5AFZkbAA7gO8A70AAA2NmbW9zdeYb7hvyG/Ub+hsFHAABaXnqG+0bcgBjADVhOWRyAADgNdgn3eEhdGg3YnAAZgAA4DXYW93jAf8bAAADHHIAAOA12L/c8iFjeVhk6yFjeVRkAARhY2ZnaGpvcxUcGhwiHCYcKhwtHDAcNRzwIXBhdqC6A/BjAAFleR4cIRzkIWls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ZmdobG1vcHJzdHV3CiwNLBEsHSwnLDEsQCxLLFIsYix6LIQsjyzLLOgs7Sz/LAotcgDyAAkDYQByAACgYykAAWNyFSwbLHUAdABlADuA+gD6QPIACQ1yAOMBIywAACUseQBeZHYAZQBtYQABaXkrLDAscgBjADuA+wD7QENkgAFhYmgANyw6LD0scgDyANEO7CFhY3FhYQDyAOAOAAFpckQsSCzzIWh0AKB+KQDgNdgy3XIAYQB2AGUAO4D5APlAYQFWLF8scgAAAWxyWixcLACgvyEAoL4hbABrAACggCUAAWN0Zix2LG8CbCwAAAAAcyxyAG4AZaAcI3IAAKAcI28AcAAAoA8jcgBpAACg+CUAAWFsfiyBLGMAcgBrYTuAqACoQAABZ3CILIssbwBuAHNhZgAA4DXYZt0AA2FkaGxzdZksniynLLgsuyzFLHIAcgBvAPcACQ1vAHcAbgBhAHIAcgBvAPcA2A5hI3Jwb29uAAABbHKvLLMsZQBmAPQAWyxpAGcAaAD0AF0sdQDzAKYOaQAAocUDaGzBLMIs0mNvAG4AxWPwI2Fycm93cwCgyCGAAWNpdADRLOEs5CxvAtcsAAAAAN4scgBuAGWgHSNyAACgHSNvAHAAAKAOI24AZwBvYXIAaQAAoPklYwByAADgNdjK3IABZGlyAPMs9yz6LG8AdAAAoPAi7CFkZWlhaQBmoLUlAKC0JQABYW0DLQYtcgDyAMosbAA7gPwA/EDhIm5nbGUAoKcpgAdBQkRhY2RlZmxub3Byc3oAJy0qLTAtNC2bLZ0toS2/LcMtxy3TLdgt3C3gLfwtcgDyABADYQByAHag6CoAoOkqYQBzAOgA/gIAAW5yOC08LechcnQAoJwpgANla25wcnN0AJkpSC1NLVQtXi1iLYItYQBwAHAA4QAaHG8AdABoAGkAbgDnAKEXgAFoaXIAoSmzJFotbwBwAPQAdCVooJUh7wD4JgABaXVmLWotZwBtAOEAuygAAWJwbi14LXMjZXRuZXEAceCKIgD+AODLKgD+cyNldG5lcQBx4IsiAP4A4MwqAP4AAWhyhi2KLWUAdADhABIraSNhbmdsZQAAAWxyki2WLeUhZnQAoLIiaSJnaHQAAKCzInkAMmThIXNoAKCiIoABZWxyAKcttC24LWKiKCKuLQAAAACyLWEAcgAAoLsicQAAoFoi7CFpcACg7iIAAWJ0vC1eD2EA8gBfD3IAAOA12DPddAByAOkAlS1zAHUAAAFicM0t0C0A4IIi0iAA4IMi0iBwAGYAAOA12GfdcgBvAPAAWQt0AHIA6QCaLQABY3XkLegtcgAA4DXYy9wAAWJw7C30LW4AAAFFZXUt8S0A4IoiAP5uAAABRWV/LfktAOCLIgD+6SJnemFnAKCaKYADY2Vmb3BycwANLhAuJS4pLiMuLi40LukhcmN1YQABZGkULiEuAAFiZxguHC5hAHIAAKBfKmUAcaAnIgCgWSLlIXJwAKAYIXIAAOA12DTdcABmAADgNdho3WWgQCJhAHQA6ABqD2MAcgAA4DXYzNzjCuQRUC4AAFQuAABYLmIuAAAAAGMubS5wLnQuAAAAAIguki4AAJouJxIqEnQAcgDpAB0ScgAA4DXYNd0AAUFhWy5eLnIA8gDnAnIA8gCTB75jAAFBYWYuaS5yAPIA4AJyAPIAjAdhAPAAeh5pAHMAAKD7IoABZHB0APgReS6DLgABZmx9LoAuAOA12GnddQDzAP8RaQBtAOUABBIAAUFhiy6OLnIA8gDuAnIA8gCaBwABY3GVLgoScgAA4DXYzdwAAXB0nS6hLmwAdQDzACUScgDpACASAARhY2VmaW9zdbEuvC7ELsguzC7PLtQu2S5jAAABdXm2LrsudABlADuA/QD9QE9kAAFpecAuwy5yAGMAd2FLZG4AO4ClAKVAcgAA4DXYNt1jAHkAV2RwAGYAAOA12GrdYwByAADgNdjO3AABY23dLt8ueQBOZGwAO4D/AP9AAAVhY2RlZmhpb3N38y73Lv8uAi8MLxAvEy8YLx0vIi9jInV0ZQB6YQABYXn7Lv4u8iFvbn5hN2RvAHQAfGEAAWV0Bi8KL3QAcgDmAB8QYQC2Y3IAAOA12DfdYwB5ADZk5yJyYXJyAKDdIXAAZgAA4DXYa91jAHIAAOA12M/cAAFqbiYvKC8AoA0gagAAoAwg");

// node_modules/entities/dist/esm/internal/bin-trie-flags.js
var BinTrieFlags;
(function(BinTrieFlags) {
  BinTrieFlags[BinTrieFlags["VALUE_LENGTH"] = 49152] = "VALUE_LENGTH";
  BinTrieFlags[BinTrieFlags["FLAG13"] = 8192] = "FLAG13";
  BinTrieFlags[BinTrieFlags["BRANCH_LENGTH"] = 8064] = "BRANCH_LENGTH";
  BinTrieFlags[BinTrieFlags["JUMP_TABLE"] = 127] = "JUMP_TABLE";
})(BinTrieFlags || (BinTrieFlags = {}));

// node_modules/entities/dist/esm/decode.js
var CharCodes;
(function(CharCodes) {
  CharCodes[CharCodes["NUM"] = 35] = "NUM";
  CharCodes[CharCodes["SEMI"] = 59] = "SEMI";
  CharCodes[CharCodes["EQUALS"] = 61] = "EQUALS";
  CharCodes[CharCodes["ZERO"] = 48] = "ZERO";
  CharCodes[CharCodes["NINE"] = 57] = "NINE";
  CharCodes[CharCodes["LOWER_A"] = 97] = "LOWER_A";
  CharCodes[CharCodes["LOWER_F"] = 102] = "LOWER_F";
  CharCodes[CharCodes["LOWER_X"] = 120] = "LOWER_X";
  CharCodes[CharCodes["LOWER_Z"] = 122] = "LOWER_Z";
  CharCodes[CharCodes["UPPER_A"] = 65] = "UPPER_A";
  CharCodes[CharCodes["UPPER_F"] = 70] = "UPPER_F";
  CharCodes[CharCodes["UPPER_Z"] = 90] = "UPPER_Z";
})(CharCodes || (CharCodes = {}));
var TO_LOWER_BIT = 32;
function isNumber(code) {
  return code >= CharCodes.ZERO && code <= CharCodes.NINE;
}
function isHexadecimalCharacter(code) {
  return code >= CharCodes.UPPER_A && code <= CharCodes.UPPER_F || code >= CharCodes.LOWER_A && code <= CharCodes.LOWER_F;
}
function isAsciiAlphaNumeric(code) {
  return code >= CharCodes.UPPER_A && code <= CharCodes.UPPER_Z || code >= CharCodes.LOWER_A && code <= CharCodes.LOWER_Z || isNumber(code);
}
function isEntityInAttributeInvalidEnd(code) {
  return code === CharCodes.EQUALS || isAsciiAlphaNumeric(code);
}
var EntityDecoderState;
(function(EntityDecoderState) {
  EntityDecoderState[EntityDecoderState["EntityStart"] = 0] = "EntityStart";
  EntityDecoderState[EntityDecoderState["NumericStart"] = 1] = "NumericStart";
  EntityDecoderState[EntityDecoderState["NumericDecimal"] = 2] = "NumericDecimal";
  EntityDecoderState[EntityDecoderState["NumericHex"] = 3] = "NumericHex";
  EntityDecoderState[EntityDecoderState["NamedEntity"] = 4] = "NamedEntity";
})(EntityDecoderState || (EntityDecoderState = {}));
var DecodingMode;
(function(DecodingMode) {
  DecodingMode[DecodingMode["Legacy"] = 0] = "Legacy";
  DecodingMode[DecodingMode["Strict"] = 1] = "Strict";
  DecodingMode[DecodingMode["Attribute"] = 2] = "Attribute";
})(DecodingMode || (DecodingMode = {}));

class EntityDecoder {
  constructor(decodeTree, emitCodePoint, errors) {
    this.decodeTree = decodeTree;
    this.emitCodePoint = emitCodePoint;
    this.errors = errors;
    this.state = EntityDecoderState.EntityStart;
    this.consumed = 1;
    this.result = 0;
    this.treeIndex = 0;
    this.excess = 1;
    this.decodeMode = DecodingMode.Strict;
    this.runConsumed = 0;
  }
  startEntity(decodeMode) {
    this.decodeMode = decodeMode;
    this.state = EntityDecoderState.EntityStart;
    this.result = 0;
    this.treeIndex = 0;
    this.excess = 1;
    this.consumed = 1;
    this.runConsumed = 0;
  }
  write(input, offset) {
    switch (this.state) {
      case EntityDecoderState.EntityStart: {
        if (input.charCodeAt(offset) === CharCodes.NUM) {
          this.state = EntityDecoderState.NumericStart;
          this.consumed += 1;
          return this.stateNumericStart(input, offset + 1);
        }
        this.state = EntityDecoderState.NamedEntity;
        return this.stateNamedEntity(input, offset);
      }
      case EntityDecoderState.NumericStart: {
        return this.stateNumericStart(input, offset);
      }
      case EntityDecoderState.NumericDecimal: {
        return this.stateNumericDecimal(input, offset);
      }
      case EntityDecoderState.NumericHex: {
        return this.stateNumericHex(input, offset);
      }
      case EntityDecoderState.NamedEntity: {
        return this.stateNamedEntity(input, offset);
      }
    }
  }
  stateNumericStart(input, offset) {
    if (offset >= input.length) {
      return -1;
    }
    if ((input.charCodeAt(offset) | TO_LOWER_BIT) === CharCodes.LOWER_X) {
      this.state = EntityDecoderState.NumericHex;
      this.consumed += 1;
      return this.stateNumericHex(input, offset + 1);
    }
    this.state = EntityDecoderState.NumericDecimal;
    return this.stateNumericDecimal(input, offset);
  }
  stateNumericHex(input, offset) {
    while (offset < input.length) {
      const char = input.charCodeAt(offset);
      if (isNumber(char) || isHexadecimalCharacter(char)) {
        const digit = char <= CharCodes.NINE ? char - CharCodes.ZERO : (char | TO_LOWER_BIT) - CharCodes.LOWER_A + 10;
        this.result = this.result * 16 + digit;
        this.consumed++;
        offset++;
      } else {
        return this.emitNumericEntity(char, 3);
      }
    }
    return -1;
  }
  stateNumericDecimal(input, offset) {
    while (offset < input.length) {
      const char = input.charCodeAt(offset);
      if (isNumber(char)) {
        this.result = this.result * 10 + (char - CharCodes.ZERO);
        this.consumed++;
        offset++;
      } else {
        return this.emitNumericEntity(char, 2);
      }
    }
    return -1;
  }
  emitNumericEntity(lastCp, expectedLength) {
    var _a;
    if (this.consumed <= expectedLength) {
      (_a = this.errors) === null || _a === undefined || _a.absenceOfDigitsInNumericCharacterReference(this.consumed);
      return 0;
    }
    if (lastCp === CharCodes.SEMI) {
      this.consumed += 1;
    } else if (this.decodeMode === DecodingMode.Strict) {
      return 0;
    }
    this.emitCodePoint(replaceCodePoint(this.result), this.consumed);
    if (this.errors) {
      if (lastCp !== CharCodes.SEMI) {
        this.errors.missingSemicolonAfterCharacterReference();
      }
      this.errors.validateNumericCharacterReference(this.result);
    }
    return this.consumed;
  }
  stateNamedEntity(input, offset) {
    const { decodeTree } = this;
    let current = decodeTree[this.treeIndex];
    let valueLength = (current & BinTrieFlags.VALUE_LENGTH) >> 14;
    while (offset < input.length) {
      if (valueLength === 0 && (current & BinTrieFlags.FLAG13) !== 0) {
        const runLength = (current & BinTrieFlags.BRANCH_LENGTH) >> 7;
        if (this.runConsumed === 0) {
          const firstChar = current & BinTrieFlags.JUMP_TABLE;
          if (input.charCodeAt(offset) !== firstChar) {
            return this.result === 0 ? 0 : this.emitNotTerminatedNamedEntity();
          }
          offset++;
          this.excess++;
          this.runConsumed++;
        }
        while (this.runConsumed < runLength) {
          if (offset >= input.length) {
            return -1;
          }
          const charIndexInPacked = this.runConsumed - 1;
          const packedWord = decodeTree[this.treeIndex + 1 + (charIndexInPacked >> 1)];
          const expectedChar = charIndexInPacked % 2 === 0 ? packedWord & 255 : packedWord >> 8 & 255;
          if (input.charCodeAt(offset) !== expectedChar) {
            this.runConsumed = 0;
            return this.result === 0 ? 0 : this.emitNotTerminatedNamedEntity();
          }
          offset++;
          this.excess++;
          this.runConsumed++;
        }
        this.runConsumed = 0;
        this.treeIndex += 1 + (runLength >> 1);
        current = decodeTree[this.treeIndex];
        valueLength = (current & BinTrieFlags.VALUE_LENGTH) >> 14;
      }
      if (offset >= input.length)
        break;
      const char = input.charCodeAt(offset);
      if (char === CharCodes.SEMI && valueLength !== 0 && (current & BinTrieFlags.FLAG13) !== 0) {
        return this.emitNamedEntityData(this.treeIndex, valueLength, this.consumed + this.excess);
      }
      this.treeIndex = determineBranch(decodeTree, current, this.treeIndex + Math.max(1, valueLength), char);
      if (this.treeIndex < 0) {
        return this.result === 0 || this.decodeMode === DecodingMode.Attribute && (valueLength === 0 || isEntityInAttributeInvalidEnd(char)) ? 0 : this.emitNotTerminatedNamedEntity();
      }
      current = decodeTree[this.treeIndex];
      valueLength = (current & BinTrieFlags.VALUE_LENGTH) >> 14;
      if (valueLength !== 0) {
        if (char === CharCodes.SEMI) {
          return this.emitNamedEntityData(this.treeIndex, valueLength, this.consumed + this.excess);
        }
        if (this.decodeMode !== DecodingMode.Strict && (current & BinTrieFlags.FLAG13) === 0) {
          this.result = this.treeIndex;
          this.consumed += this.excess;
          this.excess = 0;
        }
      }
      offset++;
      this.excess++;
    }
    return -1;
  }
  emitNotTerminatedNamedEntity() {
    var _a;
    const { result, decodeTree } = this;
    const valueLength = (decodeTree[result] & BinTrieFlags.VALUE_LENGTH) >> 14;
    this.emitNamedEntityData(result, valueLength, this.consumed);
    (_a = this.errors) === null || _a === undefined || _a.missingSemicolonAfterCharacterReference();
    return this.consumed;
  }
  emitNamedEntityData(result, valueLength, consumed) {
    const { decodeTree } = this;
    this.emitCodePoint(valueLength === 1 ? decodeTree[result] & ~(BinTrieFlags.VALUE_LENGTH | BinTrieFlags.FLAG13) : decodeTree[result + 1], consumed);
    if (valueLength === 3) {
      this.emitCodePoint(decodeTree[result + 2], consumed);
    }
    return consumed;
  }
  end() {
    var _a;
    switch (this.state) {
      case EntityDecoderState.NamedEntity: {
        return this.result !== 0 && (this.decodeMode !== DecodingMode.Attribute || this.result === this.treeIndex) ? this.emitNotTerminatedNamedEntity() : 0;
      }
      case EntityDecoderState.NumericDecimal: {
        return this.emitNumericEntity(0, 2);
      }
      case EntityDecoderState.NumericHex: {
        return this.emitNumericEntity(0, 3);
      }
      case EntityDecoderState.NumericStart: {
        (_a = this.errors) === null || _a === undefined || _a.absenceOfDigitsInNumericCharacterReference(this.consumed);
        return 0;
      }
      case EntityDecoderState.EntityStart: {
        return 0;
      }
    }
  }
}
function getDecoder(decodeTree) {
  let returnValue = "";
  const decoder = new EntityDecoder(decodeTree, (data) => returnValue += fromCodePoint(data));
  return function decodeWithTrie(input, decodeMode) {
    let lastIndex = 0;
    let offset = 0;
    while ((offset = input.indexOf("&", offset)) >= 0) {
      returnValue += input.slice(lastIndex, offset);
      decoder.startEntity(decodeMode);
      const length = decoder.write(input, offset + 1);
      if (length < 0) {
        lastIndex = offset + decoder.end();
        break;
      }
      lastIndex = offset + length;
      offset = length === 0 ? lastIndex + 1 : lastIndex;
    }
    const result = returnValue + input.slice(lastIndex);
    returnValue = "";
    return result;
  };
}
function determineBranch(decodeTree, current, nodeIndex, char) {
  const branchCount = (current & BinTrieFlags.BRANCH_LENGTH) >> 7;
  const jumpOffset = current & BinTrieFlags.JUMP_TABLE;
  if (branchCount === 0) {
    return jumpOffset !== 0 && char === jumpOffset ? nodeIndex : -1;
  }
  if (jumpOffset) {
    const value = char - jumpOffset;
    return value < 0 || value >= branchCount ? -1 : decodeTree[nodeIndex + value] - 1;
  }
  const packedKeySlots = branchCount + 1 >> 1;
  let lo = 0;
  let hi = branchCount - 1;
  while (lo <= hi) {
    const mid = lo + hi >>> 1;
    const slot = mid >> 1;
    const packed = decodeTree[nodeIndex + slot];
    const midKey = packed >> (mid & 1) * 8 & 255;
    if (midKey < char) {
      lo = mid + 1;
    } else if (midKey > char) {
      hi = mid - 1;
    } else {
      return decodeTree[nodeIndex + packedKeySlots + mid];
    }
  }
  return -1;
}
var htmlDecoder = /* @__PURE__ */ getDecoder(htmlDecodeTree);
function decodeHTMLStrict(htmlString) {
  return htmlDecoder(htmlString, DecodingMode.Strict);
}
// node_modules/entities/dist/esm/index.js
var EntityLevel;
(function(EntityLevel) {
  EntityLevel[EntityLevel["XML"] = 0] = "XML";
  EntityLevel[EntityLevel["HTML"] = 1] = "HTML";
})(EntityLevel || (EntityLevel = {}));
var EncodingMode;
(function(EncodingMode) {
  EncodingMode[EncodingMode["UTF8"] = 0] = "UTF8";
  EncodingMode[EncodingMode["ASCII"] = 1] = "ASCII";
  EncodingMode[EncodingMode["Extensive"] = 2] = "Extensive";
  EncodingMode[EncodingMode["Attribute"] = 3] = "Attribute";
  EncodingMode[EncodingMode["Text"] = 4] = "Text";
})(EncodingMode || (EncodingMode = {}));

// node_modules/@opentui/solid/index.bun.js
import { BaseRenderable, isTextNodeRenderable as isTextNodeRenderable2, Renderable as Renderable3, TextNodeRenderable as TextNodeRenderable3, TextRenderable as TextRenderable3 } from "@opentui/core";
import {
  BoxRenderable as BoxRenderable2
} from "@opentui/core";
import { TimeToFirstDrawRenderable } from "@opentui/core";
import { createSlotRegistry } from "@opentui/core";
import { isRenderable as isRenderable2, isTextNodeRenderable as isTextNodeRenderable3 } from "@opentui/core";
class SpanRenderable extends TextNodeRenderable {
  _ctx;
  constructor(_ctx, options) {
    super(options);
    this._ctx = _ctx;
  }
}
class TextModifierRenderable extends SpanRenderable {
  constructor(options, modifier) {
    super(null, options);
    if (modifier === "b" || modifier === "strong") {
      this.attributes = (this.attributes || 0) | TextAttributes.BOLD;
    } else if (modifier === "i" || modifier === "em") {
      this.attributes = (this.attributes || 0) | TextAttributes.ITALIC;
    } else if (modifier === "u") {
      this.attributes = (this.attributes || 0) | TextAttributes.UNDERLINE;
    }
  }
}

class BoldSpanRenderable extends TextModifierRenderable {
  constructor(options) {
    super(options, "b");
  }
}

class ItalicSpanRenderable extends TextModifierRenderable {
  constructor(options) {
    super(options, "i");
  }
}

class UnderlineSpanRenderable extends TextModifierRenderable {
  constructor(options) {
    super(options, "u");
  }
}

class LineBreakRenderable extends SpanRenderable {
  constructor(_ctx, options) {
    super(null, options);
    this.add();
  }
  add() {
    return super.add(`
`);
  }
}

class LinkRenderable extends SpanRenderable {
  constructor(_ctx, options) {
    const linkOptions = {
      ...options,
      link: { url: options.href }
    };
    super(null, linkOptions);
  }
}
var baseComponents = {
  box: BoxRenderable,
  text: TextRenderable,
  input: InputRenderable,
  select: SelectRenderable,
  textarea: TextareaRenderable,
  ascii_font: ASCIIFontRenderable,
  tab_select: TabSelectRenderable,
  scrollbox: ScrollBoxRenderable,
  code: CodeRenderable,
  diff: DiffRenderable,
  line_number: LineNumberRenderable,
  markdown: MarkdownRenderable,
  image: ImageRenderable,
  video: VideoRenderable,
  span: SpanRenderable,
  strong: BoldSpanRenderable,
  b: BoldSpanRenderable,
  em: ItalicSpanRenderable,
  i: ItalicSpanRenderable,
  u: UnderlineSpanRenderable,
  br: LineBreakRenderable,
  a: LinkRenderable
};
var componentCatalogue = { ...baseComponents };
function extend(objects) {
  Object.assign(componentCatalogue, objects);
}
function getComponentCatalogue() {
  return componentCatalogue;
}
var RendererContext = createContext();
var useRenderer = () => {
  const renderer = useContext(RendererContext);
  if (!renderer) {
    throw new Error("No renderer found");
  }
  return renderer;
};
var onResize = (callback) => {
  const renderer = useRenderer();
  onMount(() => {
    renderer.on("resize", callback);
  });
  onCleanup(() => {
    renderer.off("resize", callback);
  });
};
var useTerminalDimensions = () => {
  const renderer = useRenderer();
  const [terminalDimensions, setTerminalDimensions] = createSignal({ width: renderer.width, height: renderer.height });
  const callback = (width, height) => {
    setTerminalDimensions({ width, height });
  };
  onResize(callback);
  return terminalDimensions;
};
var useKeyboard = (callback, options) => {
  const renderer = useRenderer();
  const keyHandler = renderer.keyInput;
  onMount(() => {
    keyHandler.on("keypress", callback);
    if (options?.release) {
      keyHandler.on("keyrelease", callback);
    }
  });
  onCleanup(() => {
    keyHandler.off("keypress", callback);
    if (options?.release) {
      keyHandler.off("keyrelease", callback);
    }
  });
};
var memo = (fn) => createMemo(() => fn());
function createRenderer({
  createElement,
  createTextNode,
  createDynamicTextNode,
  createSlotNode,
  isTextNode,
  replaceText,
  insertNode,
  removeNode,
  setProperty,
  getParentNode,
  getFirstChild,
  getNextSibling
}) {
  function insert(parent, accessor, marker, initial) {
    if (marker !== undefined && !initial)
      initial = [];
    if (typeof accessor !== "function")
      return insertExpression(parent, accessor, initial, marker);
    createRenderEffect((current) => insertExpression(parent, accessor(), current, marker), initial);
  }
  function insertExpression(parent, value, current, marker, unwrapArray) {
    while (typeof current === "function")
      current = current();
    if (value === current)
      return current;
    const t = typeof value, multi = marker !== undefined;
    if (t === "string" || t === "number") {
      if (t === "number")
        value = value.toString();
      if (multi) {
        let node = current[0];
        if (node && isTextNode(node)) {
          replaceText(node, value);
        } else
          node = createDynamicTextNode(value);
        current = cleanChildren(parent, current, marker, node);
      } else {
        if (current !== "" && typeof current === "string") {
          replaceText(getFirstChild(parent), current = value);
        } else {
          cleanChildren(parent, current, marker, createDynamicTextNode(value));
          current = value;
        }
      }
    } else if (value == null || t === "boolean") {
      current = cleanChildren(parent, current, marker);
    } else if (t === "function") {
      createRenderEffect(() => {
        let v = value();
        while (typeof v === "function")
          v = v();
        current = insertExpression(parent, v, current, marker);
      });
      return () => current;
    } else if (Array.isArray(value)) {
      const array = [];
      if (normalizeIncomingArray(array, value, unwrapArray)) {
        createRenderEffect(() => current = insertExpression(parent, array, current, marker, true));
        return () => current;
      }
      if (array.length === 0) {
        const replacement = cleanChildren(parent, current, marker);
        if (multi)
          return current = replacement;
      } else {
        if (Array.isArray(current)) {
          if (current.length === 0) {
            appendNodes(parent, array, marker);
          } else
            reconcileArrays(parent, current, array);
        } else if (current == null || !getFirstChild(parent)) {
          appendNodes(parent, array);
        } else {
          reconcileArrays(parent, multi && current || [getFirstChild(parent)], array);
        }
      }
      current = array;
    } else {
      if (Array.isArray(current)) {
        if (multi)
          return current = cleanChildren(parent, current, marker, value);
        cleanChildren(parent, current, null, value);
      } else if (current == null || !getFirstChild(parent)) {
        insertNode(parent, value);
      } else
        replaceNode(parent, value, getFirstChild(parent));
      current = value;
    }
    return current;
  }
  function normalizeIncomingArray(normalized, array, unwrap) {
    let dynamic = false;
    for (let i = 0, len = array.length;i < len; i++) {
      let item = array[i], t;
      if (item == null || item === true || item === false)
        ;
      else if (Array.isArray(item)) {
        dynamic = normalizeIncomingArray(normalized, item) || dynamic;
      } else if ((t = typeof item) === "string" || t === "number") {
        normalized.push(createDynamicTextNode(item));
      } else if (t === "function") {
        if (unwrap) {
          while (typeof item === "function")
            item = item();
          dynamic = normalizeIncomingArray(normalized, Array.isArray(item) ? item : [item]) || dynamic;
        } else {
          normalized.push(item);
          dynamic = true;
        }
      } else
        normalized.push(item);
    }
    return dynamic;
  }
  function reconcileArrays(parentNode, a, b) {
    let bLength = b.length, aEnd = a.length, bEnd = bLength, aStart = 0, bStart = 0, after = getNextSibling(a[aEnd - 1]), map = null;
    while (aStart < aEnd || bStart < bEnd) {
      if (a[aStart] === b[bStart]) {
        aStart++;
        bStart++;
        continue;
      }
      while (a[aEnd - 1] === b[bEnd - 1]) {
        aEnd--;
        bEnd--;
      }
      if (aEnd === aStart) {
        const node = bEnd < bLength ? bStart ? getNextSibling(b[bStart - 1]) : b[bEnd - bStart] : after;
        while (bStart < bEnd)
          insertNode(parentNode, b[bStart++], node);
      } else if (bEnd === bStart) {
        while (aStart < aEnd) {
          if (!map || !map.has(a[aStart]))
            removeNode(parentNode, a[aStart]);
          aStart++;
        }
      } else if (a[aStart] === b[bEnd - 1] && b[bStart] === a[aEnd - 1]) {
        const node = getNextSibling(a[--aEnd]);
        insertNode(parentNode, b[bStart++], getNextSibling(a[aStart++]));
        insertNode(parentNode, b[--bEnd], node);
        a[aEnd] = b[bEnd];
      } else {
        if (!map) {
          map = new Map;
          let i = bStart;
          while (i < bEnd)
            map.set(b[i], i++);
        }
        const index = map.get(a[aStart]);
        if (index != null) {
          if (bStart < index && index < bEnd) {
            let i = aStart, sequence = 1, t;
            while (++i < aEnd && i < bEnd) {
              if ((t = map.get(a[i])) == null || t !== index + sequence)
                break;
              sequence++;
            }
            if (sequence > index - bStart) {
              const node = a[aStart];
              while (bStart < index)
                insertNode(parentNode, b[bStart++], node);
            } else
              replaceNode(parentNode, b[bStart++], a[aStart++]);
          } else
            aStart++;
        } else
          removeNode(parentNode, a[aStart++]);
      }
    }
  }
  function cleanChildren(parent, current, marker, replacement) {
    if (marker === undefined) {
      let removed;
      while (removed = getFirstChild(parent))
        removeNode(parent, removed);
      replacement && insertNode(parent, replacement);
      return replacement ?? "";
    }
    const node = replacement || createSlotNode();
    if (current.length) {
      let inserted = false;
      for (let i = current.length - 1;i >= 0; i--) {
        const el = current[i];
        if (node !== el) {
          const isParent = getParentNode(el) === parent;
          if (!inserted && !i)
            isParent ? replaceNode(parent, node, el) : insertNode(parent, node, marker);
          else
            isParent && removeNode(parent, el);
        } else
          inserted = true;
      }
    } else
      insertNode(parent, node, marker);
    return [node];
  }
  function appendNodes(parent, array, marker) {
    for (let i = 0, len = array.length;i < len; i++)
      insertNode(parent, array[i], marker);
  }
  function replaceNode(parent, newNode, oldNode) {
    insertNode(parent, newNode, oldNode);
    removeNode(parent, oldNode);
  }
  function spreadExpression(node, props, prevProps = {}, skipChildren) {
    props || (props = {});
    if (!skipChildren) {
      createRenderEffect(() => prevProps.children = insertExpression(node, props.children, prevProps.children));
    }
    createRenderEffect(() => props.ref && props.ref(node));
    createRenderEffect(() => {
      for (const prop in props) {
        if (prop === "children" || prop === "ref")
          continue;
        const value = props[prop];
        if (value === prevProps[prop])
          continue;
        setProperty(node, prop, value, prevProps[prop]);
        prevProps[prop] = value;
      }
    });
    return prevProps;
  }
  return {
    render(code, element) {
      let disposer;
      createRoot((dispose) => {
        disposer = dispose;
        insert(element, code());
      });
      return disposer;
    },
    insert,
    spread(node, accessor, skipChildren) {
      if (typeof accessor === "function") {
        createRenderEffect((current) => spreadExpression(node, accessor(), current, skipChildren));
      } else
        spreadExpression(node, accessor, undefined, skipChildren);
    },
    createElement,
    createTextNode,
    insertNode,
    setProp(node, name, value, prev) {
      setProperty(node, name, value, prev);
      return value;
    },
    mergeProps,
    effect: createRenderEffect,
    memo,
    createComponent,
    use(fn, element, arg) {
      return untrack(() => fn(element, arg));
    }
  };
}
function createRenderer2(options) {
  const renderer = createRenderer(options);
  renderer.mergeProps = mergeProps;
  return renderer;
}
var idCounter = new Map;
function getNextId(elementType) {
  if (!idCounter.has(elementType)) {
    idCounter.set(elementType, 0);
  }
  const value = idCounter.get(elementType) + 1;
  idCounter.set(elementType, value);
  return `${elementType}-${value}`;
}
var log = (...args) => {
  if (process.env.DEBUG) {
    console.log("[Reconciler]", ...args);
  }
};

class TextNode extends TextNodeRenderable2 {
  static fromString(text, options = {}) {
    const node = new TextNode(options);
    node.add(text);
    return node;
  }
}
var RenderableContext = createContext();
var logId = (node) => {
  if (!node)
    return;
  return node.id;
};
var getNodeChildren = (node) => {
  let children;
  if (node instanceof TextRenderable2) {
    children = node.getTextChildren();
  } else {
    children = node.getChildren();
  }
  return children;
};
function _insertNode(parent, node, anchor) {
  log("Inserting node:", logId(node), "into parent:", logId(parent), "with anchor:", logId(anchor), node instanceof TextNode);
  const slot = node instanceof SlotRenderable ? node : undefined;
  if (slot) {
    slot.parent = parent;
    node = slot.getSlotChild(parent);
  }
  if (anchor && anchor instanceof SlotRenderable) {
    anchor = anchor.getSlotChildForRemoval(parent);
  }
  if (isTextNodeRenderable(node)) {
    if (!(parent instanceof TextRenderable2) && !isTextNodeRenderable(parent)) {
      throw new Error(`Orphan text error: "${node.toChunks().map((c) => c.text).join("")}" must have a <text> as a parent: ${parent.id} above ${node.id}`);
    }
  }
  if (!isRenderable(parent)) {
    console.error("[INSERT]", "Tried to mount a non base renderable");
    throw new Error("Tried to mount a non base renderable");
  }
  let anchorIndex;
  if (anchor) {
    const children = getNodeChildren(parent);
    anchorIndex = children.indexOf(anchor);
    if (anchorIndex === -1) {
      log("[INSERT]", "Could not find anchor", logId(parent), logId(anchor), "[children]", ...children.map((c) => c.id));
    }
  }
  parent.add(node, anchorIndex);
  if (slot && !node.parent)
    node.destroy();
}
function _removeNode(parent, node) {
  log("Removing node:", logId(node), "from parent:", logId(parent));
  let slotParent;
  if (node instanceof SlotRenderable) {
    slotParent = node;
    const slotChild = slotParent.getSlotChildForRemoval(parent);
    if (!slotChild) {
      if (slotParent.parent === parent) {
        slotParent.parent = null;
      }
      return;
    }
    node = slotChild;
  }
  parent.remove(node);
  slotParent?.didRemoveSlotChild(parent, node);
  process.nextTick(() => {
    if (isRenderable(node) && !node.parent) {
      node.destroyRecursively();
      return;
    }
  });
}
function _createTextNode(value, decodeEntities) {
  log("Creating text node:", value);
  const id = getNextId("text-node");
  if (typeof value === "number") {
    value = value.toString();
  }
  return TextNode.fromString(decodeEntities ? decodeHTMLStrict(value) : value, { id });
}
function createSlotNode() {
  const id = getNextId("slot-node");
  log("Creating slot node", id);
  return new SlotRenderable(id);
}
function _getParentNode(childNode) {
  log("Getting parent of node:", logId(childNode));
  let parent = childNode.parent ?? undefined;
  if (parent instanceof RootTextNodeRenderable) {
    parent = parent.textParent ?? undefined;
  }
  return parent;
}
var {
  render: renderRoot,
  effect,
  memo: memo2,
  createComponent: createComponent2,
  createElement,
  createTextNode,
  insertNode,
  insert,
  spread,
  setProp,
  mergeProps: mergeProps3,
  use
} = createRenderer2({
  createElement(tagName) {
    log("Creating element:", tagName);
    const id = getNextId(tagName);
    const solidRenderer = useContext(RenderableContext)?.() ?? useContext(RendererContext);
    if (!solidRenderer) {
      throw new Error("No renderer found");
    }
    const elements = getComponentCatalogue();
    if (!elements[tagName]) {
      throw new Error(`[Reconciler] Unknown component type: ${tagName}`);
    }
    const element = new elements[tagName](solidRenderer, { id });
    if (element instanceof ImageRenderable2) {
      onCleanup(() => {
        element.source = undefined;
      });
    }
    log("Element created with id:", id);
    return element;
  },
  createTextNode: (value) => _createTextNode(value, true),
  createDynamicTextNode: (value) => _createTextNode(value, false),
  createSlotNode,
  replaceText(textNode, value) {
    log("Replacing text:", value, "in node:", logId(textNode));
    if (!(textNode instanceof TextNode))
      return;
    textNode.replace(value, 0);
  },
  setProperty(node, name, value, prev) {
    if (name.startsWith("on:")) {
      const eventName = name.slice(3);
      if (prev)
        node.off(eventName, prev);
      if (value)
        node.on(eventName, value);
      return;
    }
    if (isTextNodeRenderable(node)) {
      if (name === "href") {
        node.link = { url: value };
        return;
      }
      if (name === "style") {
        node.attributes = node.attributes & ~createTextAttributes(prev) | createTextAttributes(value);
        node.fg = value?.fg;
        node.bg = value?.bg;
        return;
      }
      return;
    }
    switch (name) {
      case "id":
        log("Id mapped", node.id, "=", value);
        node[name] = value;
        break;
      case "text":
      case "content": {
        if (name === "content" && node instanceof TextTableRenderable) {
          node.content = value;
          break;
        }
        const textValue = typeof value === "string" ? value : Array.isArray(value) ? value.join("") : `${value ?? ""}`;
        node[name] = textValue;
        break;
      }
      default:
        setRenderableProp(node, name, value, prev);
    }
  },
  isTextNode(node) {
    return node instanceof TextNode;
  },
  insertNode: _insertNode,
  removeNode: _removeNode,
  getParentNode: _getParentNode,
  getFirstChild(node) {
    log("Getting first child of node:", logId(node));
    const firstChild = getNodeChildren(node)[0];
    if (!firstChild) {
      log("No first child found for node:", logId(node));
      return;
    }
    log("First child found:", logId(firstChild), "for node:", logId(node));
    return firstChild;
  },
  getNextSibling(node) {
    log("Getting next sibling of node:", logId(node));
    const parent = _getParentNode(node);
    if (!parent) {
      log("No parent found for node:", logId(node));
      return;
    }
    if (node instanceof SlotRenderable) {
      const layoutSlotNode = node.getSlotChildForRemoval(parent);
      if (layoutSlotNode) {
        node = layoutSlotNode;
      }
    }
    const siblings = getNodeChildren(parent);
    const index = siblings.indexOf(node);
    if (index === -1 || index === siblings.length - 1) {
      log("No next sibling found for node:", logId(node));
      return;
    }
    const nextSibling = siblings[index + 1];
    if (!nextSibling) {
      log("Next sibling is null for node:", logId(node));
      return;
    }
    log("Next sibling found:", logId(nextSibling), "for node:", logId(node));
    return nextSibling;
  }
});
function _render(code, root) {
  return renderRoot(() => RenderableContext.Provider({
    value: root instanceof Renderable ? () => root.ctx : undefined,
    get children() {
      return code();
    }
  }), root);
}
class SlotBaseRenderable extends BaseRenderable {
  constructor(id) {
    super({
      id
    });
  }
  add(obj, index) {
    throw new Error("Can't add children on an Slot renderable");
  }
  getChildren() {
    return [];
  }
  remove(child) {}
  insertBefore(obj, anchor) {
    throw new Error("Can't add children on an Slot renderable");
  }
  getRenderable(id) {
    return;
  }
  getChildrenCount() {
    return 0;
  }
  requestRender() {}
  findDescendantById(id) {
    return;
  }
}

class TextSlotRenderable extends TextNodeRenderable3 {
  slotParent;
  destroyed = false;
  constructor(id, parent) {
    super({ id });
    this._visible = false;
    this.slotParent = parent;
  }
  detachFromSlot() {
    this.slotParent = undefined;
  }
  disposeWithoutSlotCascade() {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;
    this.detachFromSlot();
  }
  destroy() {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;
    const slotParent = this.slotParent;
    this.slotParent = undefined;
    this.parent?.remove(this);
    slotParent?.didDestroySlotChild(this);
    super.destroy();
  }
  destroyRecursively() {
    this.destroy();
  }
}

class LayoutSlotRenderable extends Renderable3 {
  slotParent;
  constructor(id, parent, layoutParent) {
    super(layoutParent.ctx, { id, visible: false });
    this.slotParent = parent;
  }
  isCompatibleWith(layoutParent) {
    return layoutParent instanceof Renderable3 && layoutParent.ctx.nativeScene === this.ctx.nativeScene;
  }
  disposeWithoutSlotCascade() {
    this.slotParent = undefined;
    this.destroy();
  }
  destroySelf() {
    const slotParent = this.slotParent;
    this.slotParent = undefined;
    slotParent?.didDestroySlotChild(this);
  }
}

class SlotRenderable extends SlotBaseRenderable {
  destroyed = false;
  layoutNodesByParent = new Map;
  textNodesByParent = new Map;
  layoutNodeCount = 0;
  textNodeCount = 0;
  constructor(id) {
    super(id);
    this._visible = false;
  }
  get layoutNode() {
    return this.getCurrentSlotChild(this.layoutNodesByParent);
  }
  get textNode() {
    return this.getCurrentSlotChild(this.textNodesByParent);
  }
  isTextSlotParent(parent) {
    return isTextNodeRenderable2(parent) || parent instanceof TextRenderable3;
  }
  getCurrentSlotChild(nodesByParent) {
    for (const node of nodesByParent.values()) {
      if (node.parent) {
        return node;
      }
    }
    return nodesByParent.values().next().value;
  }
  getTextNodeForParent(parent) {
    const mappedNode = this.textNodesByParent.get(parent);
    if (mappedNode) {
      return mappedNode;
    }
    for (const [mappedParent, textNode] of this.textNodesByParent) {
      if (textNode.parent !== parent) {
        continue;
      }
      this.textNodesByParent.delete(mappedParent);
      this.textNodesByParent.set(parent, textNode);
      return textNode;
    }
  }
  getLayoutNodeForParent(parent) {
    const mappedNode = this.layoutNodesByParent.get(parent);
    if (mappedNode) {
      return mappedNode;
    }
    for (const [mappedParent, layoutNode] of this.layoutNodesByParent) {
      if (layoutNode.parent !== parent) {
        continue;
      }
      this.layoutNodesByParent.delete(mappedParent);
      this.layoutNodesByParent.set(parent, layoutNode);
      return layoutNode;
    }
  }
  takeReusableTextNode(parent) {
    for (const [mappedParent, textNode] of this.textNodesByParent) {
      if (textNode.parent) {
        continue;
      }
      this.textNodesByParent.delete(mappedParent);
      this.textNodesByParent.set(parent, textNode);
      return textNode;
    }
  }
  takeReusableLayoutNode(parent) {
    for (const [mappedParent, layoutNode] of this.layoutNodesByParent) {
      if (layoutNode.parent) {
        continue;
      }
      if (!layoutNode.isCompatibleWith(parent)) {
        continue;
      }
      this.layoutNodesByParent.delete(mappedParent);
      this.layoutNodesByParent.set(parent, layoutNode);
      return layoutNode;
    }
  }
  disposeDetachedTextNodes() {
    for (const [parent, textNode] of this.textNodesByParent) {
      if (textNode.parent) {
        continue;
      }
      this.textNodesByParent.delete(parent);
      textNode.disposeWithoutSlotCascade();
    }
  }
  disposeDetachedIncompatibleLayoutNodes(parent) {
    for (const [mappedParent, layoutNode] of this.layoutNodesByParent) {
      if (layoutNode.parent || !this.isTextSlotParent(parent) && layoutNode.isCompatibleWith(parent)) {
        continue;
      }
      this.layoutNodesByParent.delete(mappedParent);
      layoutNode.disposeWithoutSlotCascade();
    }
  }
  getAttachedSlotParent(excludedNode) {
    for (const textNode of this.textNodesByParent.values()) {
      if (textNode !== excludedNode && textNode.parent) {
        return textNode.parent;
      }
    }
    for (const layoutNode of this.layoutNodesByParent.values()) {
      if (layoutNode !== excludedNode && layoutNode.parent) {
        return layoutNode.parent;
      }
    }
    return null;
  }
  hasOtherAttachedSlotChildren(excludedNode) {
    return this.getAttachedSlotParent(excludedNode) !== null;
  }
  getSlotChild(parent) {
    if (this.isTextSlotParent(parent)) {
      const existingTextNode = this.getTextNodeForParent(parent);
      if (existingTextNode) {
        return existingTextNode;
      }
      const reusableTextNode = this.takeReusableTextNode(parent);
      if (reusableTextNode) {
        return reusableTextNode;
      }
      this.disposeDetachedIncompatibleLayoutNodes(parent);
      const textNode = new TextSlotRenderable(`slot-text-${this.id}-${++this.textNodeCount}`, this);
      this.textNodesByParent.set(parent, textNode);
      return textNode;
    }
    const existingLayoutNode = this.getLayoutNodeForParent(parent);
    if (existingLayoutNode) {
      return existingLayoutNode;
    }
    const reusableLayoutNode = this.takeReusableLayoutNode(parent);
    if (reusableLayoutNode) {
      return reusableLayoutNode;
    }
    this.disposeDetachedTextNodes();
    this.disposeDetachedIncompatibleLayoutNodes(parent);
    const id = `slot-layout-${this.id}-${++this.layoutNodeCount}`;
    if (!(parent instanceof Renderable3))
      throw new Error("Layout slots require a renderable parent");
    const layoutNode = new LayoutSlotRenderable(id, this, parent);
    this.layoutNodesByParent.set(parent, layoutNode);
    return layoutNode;
  }
  getSlotChildForRemoval(parent) {
    if (this.isTextSlotParent(parent)) {
      return this.getTextNodeForParent(parent);
    }
    return this.getLayoutNodeForParent(parent);
  }
  didRemoveSlotChild(parent, child) {
    const hasOtherAttachedSlotChildren = this.hasOtherAttachedSlotChildren(child);
    if (this.parent === parent) {
      this.parent = this.getAttachedSlotParent(child);
    }
    if (hasOtherAttachedSlotChildren && child instanceof TextSlotRenderable && this.getTextNodeForParent(parent) === child) {
      this.textNodesByParent.delete(parent);
      child.disposeWithoutSlotCascade();
    }
    if (hasOtherAttachedSlotChildren && child instanceof LayoutSlotRenderable && this.getLayoutNodeForParent(parent) === child) {
      this.layoutNodesByParent.delete(parent);
      child.disposeWithoutSlotCascade();
    }
  }
  didDestroySlotChild(child) {
    const nodesByParent = child instanceof TextSlotRenderable ? this.textNodesByParent : this.layoutNodesByParent;
    for (const [parent, node] of nodesByParent) {
      if (node !== child)
        continue;
      nodesByParent.delete(parent);
      if (this.parent === parent)
        this.parent = this.getAttachedSlotParent();
    }
  }
  destroy() {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;
    this.parent = null;
    const nodes = new Set([...this.layoutNodesByParent.values(), ...this.textNodesByParent.values()]);
    this.layoutNodesByParent.clear();
    this.textNodesByParent.clear();
    let failure;
    for (const node of nodes) {
      try {
        node.destroy();
      } catch (error) {
        failure ??= { error };
      }
    }
    if (failure)
      throw failure.error;
  }
}
extend({
  time_to_first_draw: TimeToFirstDrawRenderable
});
var SlotParent = createContext();
var mountSolidRoot = (renderer, node) => {
  if (renderer.isDestroyed)
    return;
  engine.attach(renderer);
  let dispose;
  let disposeRequested = false;
  let disposed = false;
  let mounting = true;
  let destroyRequested = false;
  const originalDestroy = renderer.destroy.bind(renderer);
  const runDispose = () => {
    if (disposed) {
      return;
    }
    if (!dispose) {
      disposeRequested = true;
      return;
    }
    disposed = true;
    dispose();
  };
  renderer.once("destroy", runDispose);
  renderer.destroy = () => {
    if (mounting) {
      destroyRequested = true;
      return;
    }
    originalDestroy();
  };
  try {
    dispose = _render(() => createComponent2(RendererContext.Provider, {
      get value() {
        return renderer;
      },
      get children() {
        return createComponent2(node, {});
      }
    }), renderer.root);
  } finally {
    mounting = false;
    renderer.destroy = originalDestroy;
  }
  if (disposeRequested) {
    runDispose();
  }
  if (destroyRequested) {
    originalDestroy();
  }
};
var render = async (node, rendererOrConfig = {}) => {
  const renderer = rendererOrConfig instanceof CliRenderer ? rendererOrConfig : await createCliRenderer({
    ...rendererOrConfig,
    onDestroy: () => {
      rendererOrConfig.onDestroy?.();
    }
  });
  mountSolidRoot(renderer, node);
};

// src/tui.tsx
import { createCliRenderer as createCliRenderer2 } from "@opentui/core";

// src/format.ts
import { inspect } from "util";
function toDateFromCdpTimestamp(ts) {
  if (!Number.isFinite(ts))
    return new Date(0);
  const ms = ts > 1000000000000 ? ts : ts * 1000;
  return new Date(ms);
}
function formatTime(ts) {
  const d = toDateFromCdpTimestamp(ts);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  const ss = String(d.getSeconds()).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}
function formatRemoteObject(obj) {
  if (!obj || typeof obj !== "object")
    return String(obj);
  if (typeof obj.unserializableValue === "string")
    return obj.unserializableValue;
  if ("value" in obj) {
    const v = obj.value;
    if (typeof v === "string")
      return v;
    return inspect(v, {
      depth: 4,
      maxArrayLength: 50,
      breakLength: 120,
      colors: false,
      compact: true
    });
  }
  const className = typeof obj.className === "string" ? obj.className : undefined;
  const description = typeof obj.description === "string" ? obj.description : undefined;
  const preview = obj.preview;
  if (preview && typeof preview === "object") {
    const head = className ?? description ?? (typeof preview.description === "string" ? preview.description : undefined) ?? "Object";
    const body = formatObjectPreview(preview);
    return body ? `${head} ${body}` : head;
  }
  if (className)
    return `#<${className}>`;
  if (description) {
    const m = description.match(/^\[object\s+(.+?)\]$/);
    if (m?.[1])
      return `#<${m[1]}>`;
    return description;
  }
  if (typeof obj.type === "string")
    return `[${obj.type}]`;
  return inspect(obj, { depth: 2, colors: false });
}
function formatObjectPreview(preview) {
  const subtype = typeof preview.subtype === "string" ? preview.subtype : undefined;
  const overflow = Boolean(preview.overflow);
  const props = Array.isArray(preview.properties) ? preview.properties : [];
  const entries = Array.isArray(preview.entries) ? preview.entries : [];
  if (subtype === "array") {
    const items = props.filter((p) => typeof p?.name === "string" && /^\d+$/.test(p.name)).sort((a, b) => Number(a.name) - Number(b.name)).slice(0, 10).map((p) => formatPreviewValue(p));
    const tail = overflow ? ", \u2026" : "";
    return `[${items.join(", ")}${tail}]`;
  }
  if (subtype === "map") {
    const pairs = entries.slice(0, 8).map((e) => {
      const k = e?.key ? formatPreviewValue(e.key) : "?";
      const v = e?.value ? formatPreviewValue(e.value) : "?";
      return `${k} => ${v}`;
    });
    const tail = overflow ? ", \u2026" : "";
    return `{${pairs.join(", ")}${tail}}`;
  }
  if (subtype === "set") {
    const items = entries.slice(0, 8).map((e) => e?.value ? formatPreviewValue(e.value) : "?");
    const tail = overflow ? ", \u2026" : "";
    return `{${items.join(", ")}${tail}}`;
  }
  const pairs = props.slice(0, 12).map((p) => {
    const name = typeof p?.name === "string" ? p.name : "?";
    return `${name}: ${formatPreviewValue(p)}`;
  });
  const tail = overflow ? ", \u2026" : "";
  return `{${pairs.join(", ")}${tail}}`;
}
function formatPreviewValue(p) {
  if (p && typeof p === "object") {
    if (typeof p.value === "string")
      return p.value;
    if (typeof p.description === "string")
      return p.description;
    if (typeof p.type === "string") {
      if (p.type === "function")
        return "\u0192";
      if (p.type === "undefined")
        return "undefined";
      if (p.type === "object")
        return p.subtype ? String(p.subtype) : "Object";
      return p.type;
    }
  }
  return String(p);
}

// src/cdp.ts
import CDPImport from "chrome-remote-interface";
var CDP = CDPImport?.default ?? CDPImport;
async function listTargets(opts) {
  const targets = await CDP.List({ host: opts.host, port: opts.port });
  return targets ?? [];
}
async function connectToTarget(target, opts) {
  const targetOpt = target.webSocketDebuggerUrl ?? target.id;
  return await CDP({ host: opts.host, port: opts.port, target: targetOpt });
}
async function safeCloseClient(client) {
  if (!client)
    return;
  try {
    await client.close();
  } catch {}
}

// src/targets.ts
function pickTargetByQuery(targets, query) {
  const q = query.trim();
  if (!q)
    return { index: -1 };
  const asIndex = Number(q);
  if (Number.isInteger(asIndex) && asIndex >= 0 && asIndex < targets.length) {
    return { target: targets[asIndex], index: asIndex };
  }
  const qLower = q.toLowerCase();
  const idx = targets.findIndex((t) => {
    const title = (t.title ?? "").toLowerCase();
    const url = (t.url ?? "").toLowerCase();
    return title.includes(qLower) || url.includes(qLower);
  });
  return { target: idx >= 0 ? targets[idx] : undefined, index: idx };
}

// src/utils/tree.ts
function splitLines(s) {
  return String(s).split(`
`);
}
function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}
function truncate(s, max) {
  if (max <= 0)
    return "";
  if (s.length <= max)
    return s;
  if (max === 1)
    return "\u2026";
  return `${s.slice(0, max - 1)}\u2026`;
}
function isObjectExpandable(obj) {
  return Boolean(obj && typeof obj === "object" && typeof obj.objectId === "string" && obj.objectId.length > 0);
}
function flattenLogTree(nodes, parentId = null, indent = 0) {
  const out = [];
  for (const n of nodes) {
    const expandable = n.kind === "entry" ? Array.isArray(n.args) && n.args.length > 0 || Array.isArray(n.children) && n.children.length > 0 || Boolean(n.loading) : n.kind === "arg" ? isObjectExpandable(n.object) : n.kind === "prop" ? isObjectExpandable(n.value) : false;
    const expanded = Boolean(n.expanded);
    const text = (() => {
      if (n.kind === "text")
        return n.text ?? "";
      if (n.kind === "meta")
        return n.text ?? "";
      if (n.kind === "entry") {
        const label = n.label ?? "";
        const args = Array.isArray(n.args) ? n.args : [];
        const preview = args.map(formatRemoteObject).join(" ");
        return preview ? `${label} ${preview}` : label;
      }
      if (n.kind === "arg") {
        const obj = n.object;
        return obj ? formatRemoteObject(obj) : "";
      }
      if (n.kind === "prop") {
        const name = n.name ?? "?";
        const v = n.value;
        return `${name}: ${v ? formatRemoteObject(v) : "undefined"}`;
      }
      return n.text ?? "";
    })();
    out.push({ nodeId: n.id, parentId, indent, text, expandable, expanded });
    if (expanded && Array.isArray(n.children) && n.children.length > 0) {
      out.push(...flattenLogTree(n.children, n.id, indent + 1));
    }
  }
  return out;
}
function updateNodeById(nodes, id, updater) {
  let changed = false;
  const next = nodes.map((n) => {
    if (n.id === id) {
      changed = true;
      return updater(n);
    }
    if (n.children && n.children.length > 0) {
      const updatedChildren = updateNodeById(n.children, id, updater);
      if (updatedChildren !== n.children) {
        changed = true;
        return { ...n, children: updatedChildren };
      }
    }
    return n;
  });
  return changed ? next : nodes;
}
function findNodeById(nodes, id) {
  for (const n of nodes) {
    if (n.id === id)
      return n;
    if (n.children) {
      const found = findNodeById(n.children, id);
      if (found)
        return found;
    }
  }
  return;
}
function serializeNodeDeep(node, indent = 0) {
  const pad = "  ".repeat(indent);
  const line = (() => {
    if (node.kind === "text" || node.kind === "meta")
      return `${pad}${node.text ?? ""}`.trimEnd();
    if (node.kind === "entry") {
      const label = node.label ?? "";
      const args = Array.isArray(node.args) ? node.args : [];
      const preview = args.map(formatRemoteObject).join(" ");
      return `${pad}${preview ? `${label} ${preview}`.trimEnd() : label}`.trimEnd();
    }
    if (node.kind === "arg") {
      return `${pad}${node.object ? formatRemoteObject(node.object) : ""}`.trimEnd();
    }
    if (node.kind === "prop") {
      const name = node.name ?? "?";
      return `${pad}${name}: ${node.value ? formatRemoteObject(node.value) : "undefined"}`.trimEnd();
    }
    return `${pad}${node.text ?? ""}`.trimEnd();
  })();
  const out = [line];
  const children = Array.isArray(node.children) ? node.children : [];
  for (const c of children)
    out.push(...serializeNodeDeep(c, indent + 1));
  return out;
}
function serializeBodyOnly(node) {
  if (node.kind === "meta") {
    return [];
  }
  if (node.kind === "text") {
    return [node.text ?? ""];
  }
  if (node.kind === "entry" && node.net?.role === "body") {
    const children = Array.isArray(node.children) ? node.children : [];
    const out = [];
    for (const c of children) {
      out.push(...serializeBodyOnly(c));
    }
    return out;
  }
  const children = Array.isArray(node.children) ? node.children : [];
  const out = [];
  for (const c of children) {
    out.push(...serializeBodyOnly(c));
  }
  return out;
}
function tryPrettifyJson(body) {
  const trimmed = body.trim();
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) {
    return { formatted: body, isJson: false };
  }
  try {
    const parsed = JSON.parse(trimmed);
    const pretty = JSON.stringify(parsed, null, 2);
    return { formatted: pretty, isJson: true };
  } catch {
    return { formatted: body, isJson: false };
  }
}
function formatResponseBody(body, base64Encoded) {
  if (base64Encoded) {
    const preview = body.length > 100 ? body.slice(0, 100) + "..." : body;
    return { lines: [preview], typeHint: "(base64 encoded)" };
  }
  const { formatted, isJson } = tryPrettifyJson(body);
  const lines = splitLines(formatted);
  const typeHint = isJson ? "(json, formatted)" : "(text)";
  return { lines, typeHint };
}

// src/hooks/useTargets.ts
function useTargets(initialHost, port, pollMs, targetQuery, onHint) {
  const [host, setHost] = createSignal(initialHost);
  const [targets, setTargets] = createSignal([]);
  const [selectedIndex, setSelectedIndex] = createSignal(0);
  const [attachedIndex, setAttachedIndex] = createSignal(null);
  const [status, setStatus] = createSignal(`connecting to ${initialHost}:${port}...`);
  let lastFetchError = null;
  let hasShownConnectHelp = false;
  const refreshTargets = async (preferIndex) => {
    const h = host();
    setStatus(`fetching targets from ${h}:${port} ...`);
    const prevSelectedId = targets()[selectedIndex()]?.id ?? null;
    const prevAttachedIndex = attachedIndex();
    const prevAttachedId = prevAttachedIndex == null ? null : targets()[prevAttachedIndex]?.id ?? null;
    try {
      const t = await listTargets({ host: h, port });
      setTargets(t);
      const selectedById = prevSelectedId != null ? t.findIndex((x) => x.id === prevSelectedId) : -1;
      const attachedById = prevAttachedId != null ? t.findIndex((x) => x.id === prevAttachedId) : -1;
      const idxRaw = selectedById >= 0 ? selectedById : typeof preferIndex === "number" ? preferIndex : selectedIndex();
      setSelectedIndex(clamp(idxRaw, 0, Math.max(0, t.length - 1)));
      setAttachedIndex(attachedById >= 0 ? attachedById : null);
      lastFetchError = null;
      setStatus(`targets: ${t.length}  |  ${h}:${port}`);
      return;
    } catch (err) {
      const firstErr = String(err);
      if (h === "localhost") {
        try {
          const t = await listTargets({ host: "127.0.0.1", port });
          setHost("127.0.0.1");
          setTargets(t);
          setSelectedIndex(clamp(typeof preferIndex === "number" ? preferIndex : selectedIndex(), 0, Math.max(0, t.length - 1)));
          onHint("[hint] localhost failed; switched host to 127.0.0.1");
          setStatus(`targets: ${t.length}  |  127.0.0.1:${port}`);
          return;
        } catch {}
      }
      if (lastFetchError !== firstErr) {
        onHint(firstErr);
        lastFetchError = firstErr;
      }
      setTargets([]);
      setStatus(`failed to fetch targets from ${h}:${port}`);
      if (!hasShownConnectHelp) {
        hasShownConnectHelp = true;
        onHint([
          "[hint] Start Chrome with remote debugging enabled:",
          '  open -na "Google Chrome" --args --remote-debugging-port=9222 --user-data-dir=/tmp/chrome-cdp',
          "[hint] Verify endpoint:",
          `  curl http://${h}:${port}/json/list`
        ].join(`
`));
      }
    }
  };
  const getAutoAttachTarget = () => {
    const t = targets();
    if (!targetQuery || !t.length)
      return null;
    const picked = pickTargetByQuery(t, targetQuery);
    if (picked.target && picked.index >= 0) {
      return { target: picked.target, index: picked.index };
    }
    return null;
  };
  onMount(() => {
    refreshTargets();
    if (pollMs > 0) {
      const id = setInterval(() => void refreshTargets(), pollMs);
      onCleanup(() => clearInterval(id));
    }
  });
  createEffect(on(() => targets().length, (len) => setSelectedIndex((i) => clamp(i, 0, Math.max(0, len - 1)))));
  return {
    targets,
    selectedIndex,
    setSelectedIndex,
    attachedIndex,
    setAttachedIndex,
    status,
    setStatus,
    host,
    refreshTargets,
    getAutoAttachTarget
  };
}

// src/hooks/useCdpClient.ts
function useCdpClient(callbacks, opts) {
  let client = null;
  const detach = async () => {
    const c = client;
    client = null;
    await safeCloseClient(c);
  };
  const attach = async (target, host, port) => {
    await detach();
    let c;
    try {
      c = await connectToTarget(target, { host, port });
    } catch (err) {
      callbacks.onTextLog(String(err));
      return false;
    }
    client = c;
    const anyClient = c;
    if (typeof anyClient.on === "function") {
      anyClient.on("disconnect", () => {
        callbacks.onDisconnect();
      });
    }
    const { Runtime, Log, Network, Console } = anyClient;
    try {
      await Promise.all([
        Runtime?.enable?.(),
        Console?.enable?.(),
        Log?.enable?.(),
        Network?.enable?.()
      ]);
    } catch (err) {
      callbacks.onTextLog(`[enable] ${String(err)}`);
    }
    Runtime?.consoleAPICalled?.((p) => {
      const type = String(p?.type ?? "log");
      const args = Array.isArray(p?.args) ? p.args : [];
      callbacks.onLog(`console.${type}`, args, p?.timestamp);
    });
    Runtime?.exceptionThrown?.((p) => {
      const details = p?.exceptionDetails;
      const text = details?.text ? String(details.text) : "exception";
      const args = details?.exception ? [details.exception] : [];
      callbacks.onLog(`exception ${text}`.trimEnd(), args, p?.timestamp);
    });
    Console?.messageAdded?.((p) => {
      const msg = p?.message ?? p;
      const source = typeof msg?.source === "string" ? String(msg.source) : "";
      if (source === "console-api")
        return;
      const level = String(msg?.level ?? "log");
      const text = String(msg?.text ?? "");
      const params = Array.isArray(msg?.parameters) ? msg.parameters : [];
      callbacks.onLog(`console.${level} ${text}`.trimEnd(), params, msg?.timestamp);
    });
    Log?.entryAdded?.((p) => {
      const entry = p?.entry ?? p;
      const level = String(entry?.level ?? "info");
      const text = String(entry?.text ?? "");
      const url = entry?.url ? ` (${entry.url})` : "";
      callbacks.onTextLog(`log.${level} ${text}${url}`.trimEnd());
    });
    Network?.requestWillBeSent?.((p) => {
      const rid = String(p?.requestId ?? "");
      if (!rid)
        return;
      const req = p?.request;
      callbacks.onNetworkRequest(rid, {
        startTimestamp: p?.timestamp,
        method: String(req?.method ?? ""),
        url: String(req?.url ?? ""),
        requestHeaders: req?.headers ?? {},
        postData: typeof req?.postData === "string" ? req.postData : undefined,
        initiator: p?.initiator?.url ? String(p.initiator.url) : undefined,
        type: p?.type ? String(p.type) : undefined
      });
    });
    Network?.responseReceived?.((p) => {
      const rid = String(p?.requestId ?? "");
      if (!rid)
        return;
      const res = p?.response;
      callbacks.onNetworkResponse(rid, {
        status: typeof res?.status === "number" ? res.status : undefined,
        statusText: typeof res?.statusText === "string" ? res.statusText : undefined,
        mimeType: typeof res?.mimeType === "string" ? res.mimeType : undefined,
        protocol: typeof res?.protocol === "string" ? res.protocol : undefined,
        remoteIPAddress: typeof res?.remoteIPAddress === "string" ? res.remoteIPAddress : undefined,
        remotePort: typeof res?.remotePort === "number" ? res.remotePort : undefined,
        fromDiskCache: Boolean(res?.fromDiskCache),
        fromServiceWorker: Boolean(res?.fromServiceWorker),
        responseHeaders: res?.headers ?? {}
      });
    });
    Network?.loadingFinished?.((p) => {
      const rid = String(p?.requestId ?? "");
      if (!rid)
        return;
      callbacks.onNetworkFinished(rid, {
        endTimestamp: p?.timestamp,
        encodedDataLength: typeof p?.encodedDataLength === "number" ? p.encodedDataLength : undefined
      });
    });
    Network?.loadingFailed?.((p) => {
      const rid = String(p?.requestId ?? "");
      if (!rid)
        return;
      callbacks.onNetworkFailed(rid, {
        endTimestamp: p?.timestamp,
        errorText: typeof p?.errorText === "string" ? p.errorText : "failed",
        canceled: Boolean(p?.canceled)
      });
    });
    if (opts.network) {
      Network?.webSocketFrameSent?.((p) => {
        const payload = String(p?.response?.payloadData ?? "");
        const truncated = payload.length > 200 ? payload.slice(0, 200) + "\u2026" : payload;
        callbacks.onTextLog(`ws.sent ${truncated}`.trimEnd());
      });
      Network?.webSocketFrameReceived?.((p) => {
        const payload = String(p?.response?.payloadData ?? "");
        const truncated = payload.length > 200 ? payload.slice(0, 200) + "\u2026" : payload;
        callbacks.onTextLog(`ws.recv ${truncated}`.trimEnd());
      });
    }
    try {
      await Runtime?.evaluate?.({
        expression: `console.log("[termdev] attached", new Date().toISOString())`
      });
    } catch {}
    return true;
  };
  const evaluate = async (expression) => {
    const c = client;
    const Runtime = c?.Runtime;
    if (!Runtime?.evaluate)
      return null;
    try {
      return await Runtime.evaluate({
        expression,
        awaitPromise: true,
        returnByValue: false
      });
    } catch {
      return null;
    }
  };
  const getProperties = async (objectId) => {
    const c = client;
    const Runtime = c?.Runtime;
    if (!Runtime?.getProperties) {
      throw new Error("Runtime.getProperties is not available (not attached?)");
    }
    const res = await Runtime.getProperties({
      objectId,
      ownProperties: true,
      accessorPropertiesOnly: false,
      generatePreview: true
    });
    const list = Array.isArray(res?.result) ? res.result : [];
    const items = list.filter((p) => p && typeof p.name === "string" && p.value).map((p) => ({
      name: String(p.name),
      value: p.value,
      enumerable: Boolean(p.enumerable)
    }));
    items.sort((a, b) => Number(b.enumerable) - Number(a.enumerable) || a.name.localeCompare(b.name));
    const LIMIT = 80;
    const sliced = items.slice(0, LIMIT);
    let nodeCounter = 0;
    const newNodeId = () => `prop_${++nodeCounter}_${Date.now()}`;
    const children = sliced.map((it) => ({
      id: newNodeId(),
      kind: "prop",
      name: it.name,
      value: it.value,
      expanded: false
    }));
    if (items.length > LIMIT) {
      children.push({
        id: newNodeId(),
        kind: "meta",
        text: `\u2026 (${items.length - LIMIT} more properties)`
      });
    }
    return children;
  };
  const getResponseBody = async (requestId) => {
    const c = client;
    const Network = c?.Network;
    if (!Network?.getResponseBody) {
      throw new Error("Network.getResponseBody is not available (not attached?)");
    }
    const res = await Network.getResponseBody({ requestId });
    return {
      body: String(res?.body ?? ""),
      base64Encoded: Boolean(res?.base64Encoded)
    };
  };
  const ping = () => {
    const c = client;
    c?.Runtime?.evaluate?.({
      expression: `console.log("[termdev] ping", new Date().toISOString())`
    });
  };
  onCleanup(() => {
    detach();
  });
  return {
    getClient: () => client,
    attach,
    detach,
    evaluate,
    getProperties,
    getResponseBody,
    ping
  };
}

// src/utils/constants.ts
var HEADER_HEIGHT = 1;
var FOOTER_HEIGHT = 1;
var MIN_ROWS = 12;
var TARGET_LINES_PER_ITEM = 2;
var LOG_MAX_LINES = 5000;
var NET_MAX_ITEMS = 1500;
var HEADER_LIMIT = 120;
var BODY_LINE_LIMIT = 300;
var ICONS = {
  logo: "\uEB8E",
  connected: "\uEA71",
  disconnected: "\uEA72",
  bullet: "\uEAB6",
  expand: "\uEAB4",
  collapse: "\uEAB6",
  star: "\uEB59",
  page: "\uEB01",
  file: "\uEAF4",
  gear: "\uEB51",
  window: "\uEB14",
  mobile: "\uEA8A",
  worker: "\uEB36",
  link: "\uEB15",
  plug: "\uEB39",
  search: "\uEA6D",
  zap: "\uEB6C",
  list: "\uEB85",
  network: "\uF484",
  check: "\uEAB2",
  error: "\uEAE2",
  warning: "\uEA6C",
  info: "\uEA74"
};
var TARGET_ICONS = {
  page: ICONS.page,
  background_page: ICONS.file,
  service_worker: ICONS.gear,
  iframe: ICONS.window,
  webview: ICONS.mobile,
  worker: ICONS.worker,
  shared_worker: ICONS.link,
  other: ICONS.plug
};
var COLORS = {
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
  magentaBright: "#f0abfc"
};
var HEADER_GRADIENT_COLORS = ["#00D9FF", "#00FF94", "#FFE600"];

// src/hooks/useLogTree.ts
function useLogTree(visibleLogLines) {
  const [logTree, setLogTree] = createSignal([]);
  const [followTail, setFollowTail] = createSignal(true);
  const [logScrollTop, setLogScrollTop] = createSignal(0);
  const [selectedLogNodeId, setSelectedLogNodeId] = createSignal(null);
  const [logSearchOpen, setLogSearchOpen] = createSignal(false);
  const [logSearchQuery, setLogSearchQuery] = createSignal("");
  let nextNodeId = 0;
  let isExpanding = false;
  const newNodeId = () => `n${++nextNodeId}`;
  const filteredLogTree = createMemo(() => {
    const tree = logTree();
    const q = logSearchQuery().trim().toLowerCase();
    if (!q)
      return tree;
    return tree.filter((n) => {
      const hay = `${n.label ?? ""} ${n.text ?? ""}`.toLowerCase();
      if (n.kind === "entry" && Array.isArray(n.args)) {
        const argsPreview = n.args.map(formatRemoteObject).join(" ").toLowerCase();
        if (argsPreview.includes(q))
          return true;
      }
      return hay.includes(q);
    });
  });
  const flatLogs = createMemo(() => flattenLogTree(filteredLogTree()));
  const selectedLogIndex = createMemo(() => {
    const flat = flatLogs();
    if (!flat.length)
      return -1;
    const sel = selectedLogNodeId();
    if (!sel)
      return flat.length - 1;
    const idx = flat.findIndex((l) => l.nodeId === sel);
    return idx >= 0 ? idx : flat.length - 1;
  });
  createEffect(on([() => flatLogs().length, followTail, visibleLogLines, selectedLogNodeId], ([len, follow, visible, selected]) => {
    const flat = flatLogs();
    if (!len) {
      setSelectedLogNodeId(null);
      setLogScrollTop(0);
      return;
    }
    if (!selected) {
      setSelectedLogNodeId(flat[len - 1]?.nodeId ?? null);
    }
    if (follow) {
      setSelectedLogNodeId(flat[len - 1]?.nodeId ?? null);
      setLogScrollTop(Math.max(0, len - visible));
      return;
    }
    setLogScrollTop((top) => clamp(top, 0, Math.max(0, len - visible)));
  }));
  createEffect(on(logSearchQuery, (q) => {
    if (q.trim())
      setFollowTail(false);
  }));
  const pushNodes = (nodes) => {
    setLogTree((prev) => {
      const next = prev.concat(nodes);
      if (next.length > LOG_MAX_LINES)
        return next.slice(next.length - LOG_MAX_LINES);
      return next;
    });
  };
  const appendTextLog = (line) => {
    pushNodes(splitLines(line).map((t) => ({
      id: newNodeId(),
      kind: "text",
      text: t
    })));
  };
  const appendEntryLog = (label, args = [], timestamp) => {
    pushNodes([
      {
        id: newNodeId(),
        kind: "entry",
        label,
        args,
        timestamp,
        expanded: false
      }
    ]);
  };
  const clearLogs = () => {
    setLogTree([]);
    setSelectedLogNodeId(null);
    setLogScrollTop(0);
    setFollowTail(true);
  };
  const ensureEntryChildren = (node) => {
    if (node.kind !== "entry")
      return node;
    if (node.children && node.children.length > 0)
      return node;
    const args = Array.isArray(node.args) ? node.args : [];
    const children = args.map((obj, i) => ({
      id: `${node.id}:arg:${i}`,
      kind: "arg",
      object: obj,
      expanded: false
    }));
    return { ...node, children };
  };
  const loadingNode = () => ({
    id: newNodeId(),
    kind: "meta",
    text: "(loading properties...)"
  });
  const loadProperties = async (nodeId, objectId, getProperties) => {
    isExpanding = true;
    try {
      const children = await getProperties(objectId);
      setLogTree((prev) => updateNodeById(prev, nodeId, (n) => ({ ...n, loading: false, children })));
    } catch (err) {
      setLogTree((prev) => updateNodeById(prev, nodeId, (n) => ({
        ...n,
        loading: false,
        children: [
          { id: newNodeId(), kind: "meta", text: `[props] ! ${String(err)}` }
        ]
      })));
    } finally {
      isExpanding = false;
    }
  };
  const toggleExpandSelected = async (getProperties) => {
    if (isExpanding)
      return;
    const flat = flatLogs();
    if (!flat.length)
      return;
    const nodeId = selectedLogNodeId() ?? flat[flat.length - 1]?.nodeId;
    if (!nodeId)
      return;
    const node = findNodeById(logTree(), nodeId);
    if (!node)
      return;
    const expandable = node.kind === "entry" ? Array.isArray(node.args) && node.args.length > 0 : node.kind === "arg" ? isObjectExpandable(node.object) : node.kind === "prop" ? isObjectExpandable(node.value) : false;
    if (!expandable)
      return;
    const nextExpanded = !node.expanded;
    if (node.kind === "entry") {
      const args = Array.isArray(node.args) ? node.args : [];
      const firstArg = args[0];
      const autoExpandArg0 = nextExpanded && args.length === 1 && isObjectExpandable(firstArg);
      const arg0Id = `${nodeId}:arg:0`;
      setLogTree((prev) => updateNodeById(prev, nodeId, (n) => {
        const ensured = ensureEntryChildren(n);
        if (!autoExpandArg0)
          return { ...ensured, expanded: nextExpanded };
        const children = Array.isArray(ensured.children) ? ensured.children : [];
        const first = children[0];
        const rest = children.slice(1);
        const updatedFirst = first ? { ...first, expanded: true, loading: true, children: [loadingNode()] } : first;
        return {
          ...ensured,
          expanded: nextExpanded,
          children: updatedFirst ? [updatedFirst, ...rest] : children
        };
      }));
      if (autoExpandArg0 && firstArg?.objectId) {
        await loadProperties(arg0Id, firstArg.objectId, getProperties);
      }
      return;
    }
    setLogTree((prev) => updateNodeById(prev, nodeId, (n) => ({ ...n, expanded: nextExpanded })));
    if (!nextExpanded)
      return;
    const obj = node.kind === "arg" ? node.object : node.value;
    if (!isObjectExpandable(obj))
      return;
    if (Array.isArray(node.children) && node.children.length > 0 && !node.loading)
      return;
    setLogTree((prev) => updateNodeById(prev, nodeId, (n) => ({
      ...n,
      loading: true,
      children: [loadingNode()]
    })));
    await loadProperties(nodeId, obj.objectId, getProperties);
  };
  const collapseSelectedRegion = () => {
    const flat = flatLogs();
    const tree = logTree();
    if (!flat.length)
      return;
    const currentId = selectedLogNodeId() ?? flat[flat.length - 1]?.nodeId;
    if (!currentId)
      return;
    const current = findNodeById(tree, currentId);
    if (current?.expanded) {
      setLogTree((prev) => updateNodeById(prev, currentId, (n) => ({ ...n, expanded: false })));
      return;
    }
    const flatIndex = flat.findIndex((l) => l.nodeId === currentId);
    if (flatIndex < 0)
      return;
    let parentId = flat[flatIndex]?.parentId ?? null;
    while (parentId) {
      const parentNode = findNodeById(tree, parentId);
      if (parentNode?.expanded) {
        const pid = parentId;
        setSelectedLogNodeId(pid);
        setLogTree((prev) => updateNodeById(prev, pid, (n) => ({ ...n, expanded: false })));
        return;
      }
      const parentFlatIndex = flat.findIndex((l) => l.nodeId === parentId);
      parentId = parentFlatIndex >= 0 ? flat[parentFlatIndex].parentId : null;
    }
  };
  return {
    logTree,
    flatLogs,
    selectedLogNodeId,
    setSelectedLogNodeId,
    followTail,
    setFollowTail,
    logScrollTop,
    setLogScrollTop,
    selectedLogIndex,
    logSearchQuery,
    setLogSearchQuery,
    logSearchOpen,
    setLogSearchOpen,
    appendTextLog,
    appendEntryLog,
    clearLogs,
    toggleExpandSelected,
    collapseSelectedRegion,
    newNodeId
  };
}

// src/hooks/useNetTree.ts
function useNetTree(visibleLogLines) {
  const [netTree, setNetTree] = createSignal([]);
  const [followNetTail, setFollowNetTail] = createSignal(true);
  const [netScrollTop, setNetScrollTop] = createSignal(0);
  const [selectedNetNodeId, setSelectedNetNodeId] = createSignal(null);
  const [netSearchOpen, setNetSearchOpen] = createSignal(false);
  const [netSearchQuery, setNetSearchQuery] = createSignal("");
  const netById = new Map;
  let isExpanding = false;
  let nextNodeId = 0;
  const newNodeId = () => `net_n${++nextNodeId}`;
  const filteredNetTree = createMemo(() => {
    const tree = netTree();
    const q = netSearchQuery().trim().toLowerCase();
    if (!q)
      return tree;
    return tree.filter((n) => {
      const hay = `${n.label ?? ""} ${n.text ?? ""}`.toLowerCase();
      return hay.includes(q);
    });
  });
  const flatNet = createMemo(() => flattenLogTree(filteredNetTree()));
  const selectedNetIndex = createMemo(() => {
    const flat = flatNet();
    if (!flat.length)
      return -1;
    const sel = selectedNetNodeId();
    if (!sel)
      return flat.length - 1;
    const idx = flat.findIndex((l) => l.nodeId === sel);
    return idx >= 0 ? idx : flat.length - 1;
  });
  createEffect(on([() => flatNet().length, followNetTail, visibleLogLines, selectedNetNodeId], ([len, follow, visible, selected]) => {
    const flat = flatNet();
    if (!len) {
      setSelectedNetNodeId(null);
      setNetScrollTop(0);
      return;
    }
    if (!selected) {
      setSelectedNetNodeId(flat[len - 1]?.nodeId ?? null);
    }
    if (follow) {
      setSelectedNetNodeId(flat[len - 1]?.nodeId ?? null);
      setNetScrollTop(Math.max(0, len - visible));
      return;
    }
    setNetScrollTop((top) => clamp(top, 0, Math.max(0, len - visible)));
  }));
  createEffect(on(netSearchQuery, (q) => {
    if (q.trim())
      setFollowNetTail(false);
  }));
  const upsertNet = (rid, patch) => {
    const prev = netById.get(rid) ?? { requestId: rid };
    netById.set(rid, { ...prev, ...patch });
  };
  const getNetRecord = (rid) => netById.get(rid);
  const getNetLabel = (rid) => {
    const r = netById.get(rid);
    const time = formatTime(r?.startTimestamp ?? Date.now());
    const method = r?.method ?? "";
    const url = r?.url ?? "";
    const status = typeof r?.status === "number" ? r.status : undefined;
    const tail = r?.errorText ? ` \u2716 ${r.errorText}` : status != null ? ` ${status}` : "";
    return `[${time}] ${method} ${url}${tail}`.trimEnd();
  };
  const buildHeadersChildren = (headers) => {
    const entries = Object.entries(headers ?? {});
    entries.sort((a, b) => a[0].localeCompare(b[0]));
    const sliced = entries.slice(0, HEADER_LIMIT);
    const children = sliced.map(([k, v]) => ({
      id: newNodeId(),
      kind: "text",
      text: `${k}: ${v}`
    }));
    if (entries.length > HEADER_LIMIT) {
      children.push({
        id: newNodeId(),
        kind: "meta",
        text: `\u2026 (${entries.length - HEADER_LIMIT} more headers)`
      });
    }
    if (children.length === 0)
      children.push({ id: newNodeId(), kind: "meta", text: "(no headers)" });
    return children;
  };
  const textNode = (text) => ({
    id: newNodeId(),
    kind: "text",
    text
  });
  const buildNetChildren = (rid) => {
    const r = netById.get(rid);
    const meta = [];
    if (r?.type)
      meta.push(textNode(`type: ${r.type}`));
    if (r?.initiator)
      meta.push(textNode(`initiator: ${r.initiator}`));
    if (typeof r?.encodedDataLength === "number")
      meta.push(textNode(`bytes: ${r.encodedDataLength}`));
    const reqHeadersNode = {
      id: `net:${rid}:reqHeaders`,
      kind: "entry",
      label: `Request Headers (${Object.keys(r?.requestHeaders ?? {}).length})`,
      expanded: false,
      children: buildHeadersChildren(r?.requestHeaders),
      net: { requestId: rid, role: "headers", which: "request" }
    };
    const resLineParts = [];
    if (typeof r?.status === "number")
      resLineParts.push(String(r.status));
    if (r?.statusText)
      resLineParts.push(r.statusText);
    if (r?.mimeType)
      resLineParts.push(r.mimeType);
    const resMeta = [];
    if (r?.protocol)
      resMeta.push(textNode(`protocol: ${r.protocol}`));
    if (r?.remoteIPAddress) {
      const port = typeof r.remotePort === "number" ? `:${r.remotePort}` : "";
      resMeta.push(textNode(`remote: ${r.remoteIPAddress}${port}`));
    }
    if (r?.fromDiskCache)
      resMeta.push(textNode(`fromDiskCache: true`));
    if (r?.fromServiceWorker)
      resMeta.push(textNode(`fromServiceWorker: true`));
    const resHeadersNode = {
      id: `net:${rid}:resHeaders`,
      kind: "entry",
      label: `Response Headers (${Object.keys(r?.responseHeaders ?? {}).length})`,
      expanded: false,
      children: buildHeadersChildren(r?.responseHeaders),
      net: { requestId: rid, role: "headers", which: "response" }
    };
    const bodyNode = {
      id: `net:${rid}:body`,
      kind: "entry",
      label: "Response Body",
      expanded: false,
      children: [{ id: newNodeId(), kind: "meta", text: "(press z to load)" }],
      net: { requestId: rid, role: "body" }
    };
    const responseNode = {
      id: `net:${rid}:response`,
      kind: "entry",
      label: `Response${resLineParts.length ? `: ${resLineParts.join(" ")}` : ""}`,
      expanded: false,
      children: [resHeadersNode, ...resMeta, bodyNode],
      net: { requestId: rid, role: "response" }
    };
    const reqMeta = [];
    if (r?.postData) {
      reqMeta.push({
        id: `net:${rid}:reqBody`,
        kind: "entry",
        label: "Request Body",
        expanded: false,
        children: [{ id: newNodeId(), kind: "meta", text: "(press z to view)" }],
        net: { requestId: rid, role: "body", which: "request" }
      });
    }
    return [...meta, reqHeadersNode, ...reqMeta, responseNode];
  };
  const buildBodyChildren = (body, base64Encoded) => {
    const { lines, typeHint } = formatResponseBody(body, base64Encoded);
    const children = [
      { id: newNodeId(), kind: "meta", text: typeHint },
      ...lines.slice(0, BODY_LINE_LIMIT).map(textNode)
    ];
    if (lines.length > BODY_LINE_LIMIT) {
      children.push({
        id: newNodeId(),
        kind: "meta",
        text: `\u2026 (${lines.length - BODY_LINE_LIMIT} more lines)`
      });
    }
    return children;
  };
  const ensureNetRequestNode = (rid) => {
    setNetTree((prev) => {
      const id = `net:${rid}`;
      if (findNodeById(prev, id)) {
        return updateNodeById(prev, id, (n) => ({ ...n, label: getNetLabel(rid) }));
      }
      const next = prev.concat([
        {
          id,
          kind: "entry",
          label: getNetLabel(rid),
          expanded: false,
          net: { requestId: rid, role: "request" }
        }
      ]);
      return next.length > NET_MAX_ITEMS ? next.slice(next.length - NET_MAX_ITEMS) : next;
    });
  };
  const updateNetNodeLabel = (rid) => {
    const id = `net:${rid}`;
    setNetTree((prev) => updateNodeById(prev, id, (n) => {
      const children = Array.isArray(n.children) && n.children.length > 0 ? buildNetChildren(rid) : n.children;
      return { ...n, label: getNetLabel(rid), children };
    }));
  };
  const clearNetwork = () => {
    setNetTree([]);
    netById.clear();
    setSelectedNetNodeId(null);
    setNetScrollTop(0);
    setFollowNetTail(true);
    setNetSearchQuery("");
  };
  const setNodeExpanded = (nodeId, expanded) => setNetTree((prev) => updateNodeById(prev, nodeId, (n) => ({ ...n, expanded })));
  const setNodeChildren = (nodeId, children) => setNetTree((prev) => updateNodeById(prev, nodeId, (n) => ({ ...n, loading: false, children })));
  const toggleNetExpandSelected = async (getResponseBody) => {
    if (isExpanding)
      return;
    const flat = flatNet();
    if (!flat.length)
      return;
    const nodeId = selectedNetNodeId() ?? flat[flat.length - 1]?.nodeId;
    if (!nodeId)
      return;
    const node = findNodeById(netTree(), nodeId);
    if (!node)
      return;
    const hasChildren = Array.isArray(node.children) && node.children.length > 0;
    const expandable = node.kind === "entry" ? hasChildren || Boolean(node.net) : false;
    if (!expandable)
      return;
    const nextExpanded = !node.expanded;
    if (node.net?.role === "request") {
      const rid = node.net.requestId;
      setNetTree((prev) => updateNodeById(prev, nodeId, (n) => {
        const already = Array.isArray(n.children) && n.children.length > 0;
        const children = already ? n.children : buildNetChildren(rid);
        return { ...n, expanded: nextExpanded, children };
      }));
      return;
    }
    if (node.net?.role === "body" && node.net?.which === "request") {
      setNodeExpanded(nodeId, nextExpanded);
      if (!nextExpanded)
        return;
      const record = netById.get(node.net.requestId);
      if (record?.postData) {
        setNodeChildren(nodeId, buildBodyChildren(record.postData, false));
      }
      return;
    }
    if (node.net?.role === "body") {
      const rid = node.net.requestId;
      setNodeExpanded(nodeId, nextExpanded);
      if (!nextExpanded)
        return;
      const record = netById.get(rid);
      if (record?.responseBody) {
        const rb = record.responseBody;
        setNodeChildren(nodeId, buildBodyChildren(rb.body, rb.base64Encoded));
        return;
      }
      isExpanding = true;
      setNetTree((prev) => updateNodeById(prev, nodeId, (n) => ({
        ...n,
        loading: true,
        children: [
          { id: newNodeId(), kind: "meta", text: "(loading response body...)" }
        ]
      })));
      try {
        const body = await getResponseBody(rid);
        upsertNet(rid, { responseBody: body });
        setNodeChildren(nodeId, buildBodyChildren(body.body, body.base64Encoded));
      } catch (err) {
        setNodeChildren(nodeId, [
          { id: newNodeId(), kind: "meta", text: `[body] ! ${String(err)}` }
        ]);
      } finally {
        isExpanding = false;
      }
      return;
    }
    setNodeExpanded(nodeId, nextExpanded);
  };
  const collapseNetSelectedRegion = () => {
    const flat = flatNet();
    const tree = netTree();
    if (!flat.length)
      return;
    const currentId = selectedNetNodeId() ?? flat[flat.length - 1]?.nodeId;
    if (!currentId)
      return;
    const current = findNodeById(tree, currentId);
    if (current?.expanded) {
      setNodeExpanded(currentId, false);
      return;
    }
    const flatIndex = flat.findIndex((l) => l.nodeId === currentId);
    if (flatIndex < 0)
      return;
    let parentId = flat[flatIndex]?.parentId ?? null;
    while (parentId) {
      const parentNode = findNodeById(tree, parentId);
      if (parentNode?.expanded) {
        setSelectedNetNodeId(parentId);
        setNodeExpanded(parentId, false);
        return;
      }
      const parentFlatIndex = flat.findIndex((l) => l.nodeId === parentId);
      parentId = parentFlatIndex >= 0 ? flat[parentFlatIndex].parentId : null;
    }
  };
  return {
    netTree,
    flatNet,
    selectedNetNodeId,
    setSelectedNetNodeId,
    followNetTail,
    setFollowNetTail,
    netScrollTop,
    setNetScrollTop,
    selectedNetIndex,
    netSearchQuery,
    setNetSearchQuery,
    netSearchOpen,
    setNetSearchOpen,
    clearNetwork,
    upsertNet,
    ensureNetRequestNode,
    updateNetNodeLabel,
    toggleNetExpandSelected,
    collapseNetSelectedRegion,
    getNetRecord
  };
}

// src/hooks/useClipboard.ts
function useClipboard() {
  const copyToClipboard = async (text) => {
    const trimmed = text.replace(/\s+$/g, "") + `
`;
    try {
      const { spawn } = await import("child_process");
      const runClipboard = (args) => {
        return new Promise((resolve) => {
          const cmd = args[0];
          if (!cmd) {
            resolve(false);
            return;
          }
          const proc = spawn(cmd, args.slice(1), {
            stdio: ["pipe", "ignore", "ignore"]
          });
          if (proc.stdin) {
            proc.stdin.write(trimmed);
            proc.stdin.end();
          }
          proc.on("close", (code) => {
            resolve(code === 0);
          });
          proc.on("error", () => {
            resolve(false);
          });
        });
      };
      if (process.platform === "darwin") {
        const result = await runClipboard(["pbcopy"]);
        if (result)
          return true;
      }
      const wlResult = await runClipboard(["wl-copy"]);
      if (wlResult)
        return true;
      const xclipResult = await runClipboard([
        "xclip",
        "-selection",
        "clipboard"
      ]);
      if (xclipResult)
        return true;
    } catch {}
    return false;
  };
  return { copyToClipboard };
}

// src/components/Header.tsx
import { TextAttributes as TextAttributes2 } from "@opentui/core";

// src/utils/gradient.ts
function hexToRgb(hex) {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.replace(/./g, "$&$&") : h, 16);
  return [n >> 16 & 255, n >> 8 & 255, n & 255];
}
function rgbToHex([r, g, b]) {
  return `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
}
function colorAt(stops, t) {
  if (stops.length === 1)
    return rgbToHex(stops[0]);
  const scaled = t * (stops.length - 1);
  const i = Math.min(Math.floor(scaled), stops.length - 2);
  const f = scaled - i;
  const a = stops[i];
  const b = stops[i + 1];
  return rgbToHex([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]);
}
function gradientChunks(text, colors) {
  const chars = Array.from(text);
  const stops = colors.map(hexToRgb);
  if (!stops.length)
    return [{ text, color: "#ffffff" }];
  return chars.map((ch, i) => ({
    text: ch,
    color: colorAt(stops, chars.length > 1 ? i / (chars.length - 1) : 0)
  }));
}

// src/components/GradientText.tsx
function GradientText(props) {
  return createComponent2(For, {
    get each() {
      return gradientChunks(props.text, props.colors);
    },
    children: (chunk) => (() => {
      var _el$ = createElement("span");
      insert(_el$, () => chunk.text);
      effect((_$p) => setProp(_el$, "style", {
        fg: chunk.color
      }, _$p));
      return _el$;
    })()
  });
}

// src/components/Header.tsx
function Header(props) {
  const statusColor = () => props.connected ? COLORS.green : COLORS.yellow;
  const sep = () => (() => {
    var _el$ = createElement("span");
    insertNode(_el$, createTextNode(` \u2502 `));
    effect((_$p) => setProp(_el$, "style", {
      fg: COLORS.gray
    }, _$p));
    return _el$;
  })();
  return (() => {
    var _el$3 = createElement("box"), _el$4 = createElement("text"), _el$5 = createElement("span"), _el$6 = createElement("span"), _el$7 = createTextNode(`:`), _el$8 = createElement("span"), _el$9 = createTextNode(` `), _el$0 = createElement("span");
    insertNode(_el$3, _el$4);
    setProp(_el$3, "height", 1);
    setProp(_el$3, "flexShrink", 0);
    insertNode(_el$4, _el$5);
    insertNode(_el$4, _el$6);
    insertNode(_el$4, _el$8);
    insertNode(_el$4, _el$0);
    setProp(_el$4, "wrapMode", "none");
    insert(_el$4, createComponent2(GradientText, {
      get text() {
        return `${ICONS.logo} TermDev`;
      },
      colors: HEADER_GRADIENT_COLORS
    }), _el$5);
    insert(_el$4, sep, _el$5);
    insert(_el$5, (() => {
      var _c$ = memo2(() => !!props.connected);
      return () => _c$() ? `${ICONS.connected} connected` : `${ICONS.disconnected} waiting`;
    })());
    insert(_el$4, sep, _el$6);
    insertNode(_el$6, _el$7);
    insert(_el$6, () => props.host, _el$7);
    insert(_el$6, () => props.port, null);
    insert(_el$4, sep, _el$8);
    insertNode(_el$8, _el$9);
    insert(_el$8, () => ICONS.list, _el$9);
    insert(_el$0, () => props.targetsCount);
    insert(_el$4, createComponent2(Show, {
      get when() {
        return props.attachedTitle;
      },
      get children() {
        return [memo2(() => sep()), (() => {
          var _el$1 = createElement("span"), _el$10 = createTextNode(` `);
          insertNode(_el$1, _el$10);
          insert(_el$1, () => ICONS.plug, _el$10);
          insert(_el$1, () => truncate(props.attachedTitle ?? "", Math.max(10, props.columns - 65)), null);
          effect((_$p) => setProp(_el$1, "style", {
            fg: COLORS.green
          }, _$p));
          return _el$1;
        })()];
      }
    }), null);
    effect((_p$) => {
      var _v$ = {
        fg: statusColor()
      }, _v$2 = {
        fg: COLORS.gray
      }, _v$3 = {
        fg: COLORS.cyan
      }, _v$4 = {
        fg: COLORS.cyanBright,
        attributes: TextAttributes2.BOLD
      };
      _v$ !== _p$.e && (_p$.e = setProp(_el$5, "style", _v$, _p$.e));
      _v$2 !== _p$.t && (_p$.t = setProp(_el$6, "style", _v$2, _p$.t));
      _v$3 !== _p$.a && (_p$.a = setProp(_el$8, "style", _v$3, _p$.a));
      _v$4 !== _p$.o && (_p$.o = setProp(_el$0, "style", _v$4, _p$.o));
      return _p$;
    }, {
      e: undefined,
      t: undefined,
      a: undefined,
      o: undefined
    });
    return _el$3;
  })();
}

// src/components/Footer.tsx
import { TextAttributes as TextAttributes3 } from "@opentui/core";
function Footer(props) {
  const key = (k) => (() => {
    var _el$ = createElement("span");
    insert(_el$, k);
    effect((_$p) => setProp(_el$, "style", {
      fg: COLORS.blue,
      attributes: TextAttributes3.BOLD
    }, _$p));
    return _el$;
  })();
  return (() => {
    var _el$2 = createElement("box"), _el$3 = createElement("text"), _el$4 = createTextNode(` `), _el$5 = createElement("span"), _el$6 = createTextNode(` `), _el$7 = createTextNode(` \u2502 `), _el$8 = createTextNode(` focus `), _el$9 = createTextNode(` refresh `), _el$0 = createTextNode(` clear `), _el$1 = createTextNode(` quit `);
    insertNode(_el$2, _el$3);
    setProp(_el$2, "height", 1);
    setProp(_el$2, "flexShrink", 0);
    insertNode(_el$3, _el$4);
    insertNode(_el$3, _el$5);
    insertNode(_el$3, _el$6);
    insertNode(_el$3, _el$7);
    insertNode(_el$3, _el$8);
    insertNode(_el$3, _el$9);
    insertNode(_el$3, _el$0);
    insertNode(_el$3, _el$1);
    setProp(_el$3, "wrapMode", "none");
    insert(_el$5, (() => {
      var _c$ = memo2(() => !!props.connected);
      return () => _c$() ? ICONS.connected : ICONS.disconnected;
    })());
    insert(_el$3, () => truncate(props.status, Math.max(10, props.columns - 60)), _el$7);
    insert(_el$3, () => key("tab"), _el$8);
    insert(_el$3, () => key("r"), _el$9);
    insert(_el$3, () => key("c"), _el$0);
    insert(_el$3, () => key("q"), _el$1);
    effect((_p$) => {
      var _v$ = COLORS.gray, _v$2 = COLORS.black, _v$3 = {
        fg: props.connected ? COLORS.green : COLORS.yellow
      };
      _v$ !== _p$.e && (_p$.e = setProp(_el$2, "backgroundColor", _v$, _p$.e));
      _v$2 !== _p$.t && (_p$.t = setProp(_el$3, "fg", _v$2, _p$.t));
      _v$3 !== _p$.a && (_p$.a = setProp(_el$5, "style", _v$3, _p$.a));
      return _p$;
    }, {
      e: undefined,
      t: undefined,
      a: undefined
    });
    return _el$2;
  })();
}

// src/components/TargetList.tsx
import { TextAttributes as TextAttributes4 } from "@opentui/core";
function getTargetIcon(type) {
  return TARGET_ICONS[type] ?? TARGET_ICONS.other ?? ICONS.plug;
}
function getTargetColor(type, selected, attached) {
  if (attached)
    return COLORS.green;
  if (selected)
    return COLORS.cyan;
  switch (type) {
    case "page":
      return COLORS.white;
    case "service_worker":
      return COLORS.yellow;
    case "background_page":
      return COLORS.magenta;
    case "iframe":
      return COLORS.blue;
    default:
      return;
  }
}
function TargetList(props) {
  const visibleTargetItems = () => Math.max(1, Math.floor((props.panelInnerHeight - 1) / TARGET_LINES_PER_ITEM));
  const targetsViewport = createMemo(() => {
    const top = props.targetScrollTop;
    const slice = props.targets.slice(top, top + visibleTargetItems());
    const maxWidth = Math.max(10, Math.floor(props.columns * 0.33) - 6);
    return slice.map((t, offset) => {
      const idx = top + offset;
      const selected = idx === props.selectedIndex;
      const attached = idx === props.attachedIndex;
      const title = (t.title ?? "").trim() || "(no title)";
      const url = (t.url ?? "").trim();
      const type = (t.type ?? "").trim();
      const icon = getTargetIcon(type);
      const statusIcon = attached ? "\u25CF" : selected ? "\u25E6" : " ";
      const line1 = `${icon} ${statusIcon} ${String(idx).padStart(2, " ")} ${title}`;
      const meta = [type, url].filter(Boolean).join(" \xB7 ");
      const line2 = `      ${meta}`;
      return {
        lines: [truncate(line1, maxWidth), truncate(line2, maxWidth)],
        selected,
        attached,
        color: getTargetColor(type, selected, attached)
      };
    });
  });
  return (() => {
    var _el$ = createElement("box"), _el$2 = createElement("text"), _el$3 = createTextNode(` Targets`), _el$4 = createTextNode(` `), _el$5 = createElement("span");
    insertNode(_el$, _el$2);
    setProp(_el$, "flexDirection", "column");
    setProp(_el$, "width", "33%");
    setProp(_el$, "border", true);
    setProp(_el$, "borderStyle", "rounded");
    setProp(_el$, "paddingX", 1);
    setProp(_el$, "marginRight", 1);
    insertNode(_el$2, _el$3);
    insertNode(_el$2, _el$4);
    insertNode(_el$2, _el$5);
    setProp(_el$2, "wrapMode", "none");
    insert(_el$2, () => ICONS.list, _el$3);
    insert(_el$2, (() => {
      var _c$ = memo2(() => !!props.focused);
      return () => _c$() ? ` ${ICONS.star}` : "";
    })(), _el$4);
    insertNode(_el$5, createTextNode(`(\u2191\u2193 Enter)`));
    insert(_el$, createComponent2(Show, {
      get when() {
        return props.targets.length > 0;
      },
      get fallback() {
        return (() => {
          var _el$1 = createElement("text");
          insertNode(_el$1, createTextNode(`(no targets)
Press r to refresh`));
          effect((_$p) => setProp(_el$1, "fg", COLORS.gray, _$p));
          return _el$1;
        })();
      },
      get children() {
        return [createComponent2(For, {
          get each() {
            return targetsViewport();
          },
          children: (item) => [(() => {
            var _el$11 = createElement("text");
            setProp(_el$11, "wrapMode", "none");
            insert(_el$11, () => item.lines[0]);
            effect((_p$) => {
              var _v$5 = item.color, _v$6 = item.selected ? TextAttributes4.BOLD | TextAttributes4.INVERSE : TextAttributes4.NONE;
              _v$5 !== _p$.e && (_p$.e = setProp(_el$11, "fg", _v$5, _p$.e));
              _v$6 !== _p$.t && (_p$.t = setProp(_el$11, "attributes", _v$6, _p$.t));
              return _p$;
            }, {
              e: undefined,
              t: undefined
            });
            return _el$11;
          })(), (() => {
            var _el$12 = createElement("text");
            setProp(_el$12, "wrapMode", "none");
            insert(_el$12, () => item.lines[1]);
            effect((_p$) => {
              var _v$7 = item.attached ? COLORS.green : undefined, _v$8 = TextAttributes4.DIM;
              _v$7 !== _p$.e && (_p$.e = setProp(_el$12, "fg", _v$7, _p$.e));
              _v$8 !== _p$.t && (_p$.t = setProp(_el$12, "attributes", _v$8, _p$.t));
              return _p$;
            }, {
              e: undefined,
              t: undefined
            });
            return _el$12;
          })()]
        }), createComponent2(Show, {
          get when() {
            return props.targets.length > visibleTargetItems();
          },
          get children() {
            var _el$7 = createElement("text"), _el$8 = createTextNode(` `), _el$9 = createTextNode(`-`), _el$0 = createTextNode(`/`);
            insertNode(_el$7, _el$8);
            insertNode(_el$7, _el$9);
            insertNode(_el$7, _el$0);
            setProp(_el$7, "wrapMode", "none");
            insert(_el$7, () => ICONS.bullet, _el$8);
            insert(_el$7, () => props.targetScrollTop + 1, _el$9);
            insert(_el$7, () => Math.min(props.targetScrollTop + visibleTargetItems(), props.targets.length), _el$0);
            insert(_el$7, () => props.targets.length, null);
            effect((_$p) => setProp(_el$7, "fg", COLORS.gray, _$p));
            return _el$7;
          }
        })];
      }
    }), null);
    effect((_p$) => {
      var _v$ = props.focused ? COLORS.green : COLORS.gray, _v$2 = TextAttributes4.BOLD, _v$3 = props.focused ? COLORS.cyan : undefined, _v$4 = {
        fg: COLORS.gray,
        attributes: TextAttributes4.NONE
      };
      _v$ !== _p$.e && (_p$.e = setProp(_el$, "borderColor", _v$, _p$.e));
      _v$2 !== _p$.t && (_p$.t = setProp(_el$2, "attributes", _v$2, _p$.t));
      _v$3 !== _p$.a && (_p$.a = setProp(_el$2, "fg", _v$3, _p$.a));
      _v$4 !== _p$.o && (_p$.o = setProp(_el$5, "style", _v$4, _p$.o));
      return _p$;
    }, {
      e: undefined,
      t: undefined,
      a: undefined,
      o: undefined
    });
    return _el$;
  })();
}

// src/components/RightPanel.tsx
import { TextAttributes as TextAttributes5 } from "@opentui/core";
function classifyLogLine(line) {
  const l = line.toLowerCase();
  if (l.includes("exception") || l.includes("console.error") || l.includes("log.error"))
    return {
      color: COLORS.red
    };
  if (l.includes("warn") || l.includes("warning") || l.includes("console.warn") || l.includes("log.warning")) {
    return {
      color: COLORS.yellow
    };
  }
  if (l.startsWith("[eval]") || l.startsWith("eval>"))
    return {
      color: COLORS.green
    };
  if (l.includes("[props]"))
    return {
      color: COLORS.cyan
    };
  if (l.includes("net.request"))
    return {
      color: COLORS.cyan,
      dim: true
    };
  if (l.includes("net.response"))
    return {
      color: COLORS.cyan,
      dim: true
    };
  if (l.startsWith("[hint]"))
    return {
      color: COLORS.magenta
    };
  if (l.startsWith("[attached]") || l.startsWith("[transport]"))
    return {
      color: COLORS.green
    };
  const trimmed = line.trimStart();
  if (/^"[^"]+"\s*:/.test(trimmed))
    return {
      color: COLORS.cyan
    };
  if (/^\s*(null|true|false|-?\d+\.?\d*)\s*,?\s*$/.test(trimmed))
    return {
      color: COLORS.yellow
    };
  return {
    dim: false
  };
}
function RightPanel(props) {
  const activeFlat = () => props.rightTab === "logs" ? props.flatLogs : props.flatNet;
  const activeScrollTop = () => props.rightTab === "logs" ? props.logScrollTop : props.netScrollTop;
  const activeSelectedId = () => props.rightTab === "logs" ? props.selectedLogNodeId : props.selectedNetNodeId;
  const activeFollow = () => props.rightTab === "logs" ? props.followTail : props.followNetTail;
  const viewport = createMemo(() => {
    const flat = activeFlat();
    if (!flat.length)
      return {
        start: 0,
        endExclusive: 0,
        lines: []
      };
    const start = clamp(activeScrollTop(), 0, Math.max(0, flat.length - props.visibleLogLines));
    const endExclusive = clamp(start + props.visibleLogLines, 0, flat.length);
    return {
      start,
      endExclusive,
      lines: flat.slice(start, endExclusive)
    };
  });
  const lineWidth = () => Math.max(10, Math.floor(props.columns * 0.67) - 6);
  const tabAttr = (active) => active ? TextAttributes5.BOLD : TextAttributes5.NONE;
  const hintKey = (k) => (() => {
    var _el$ = createElement("span");
    insert(_el$, k);
    effect((_$p) => setProp(_el$, "style", {
      fg: COLORS.yellow
    }, _$p));
    return _el$;
  })();
  return (() => {
    var _el$2 = createElement("box"), _el$3 = createElement("text"), _el$4 = createElement("span"), _el$5 = createTextNode(` Logs`), _el$6 = createElement("span"), _el$8 = createElement("span"), _el$9 = createTextNode(` Network`), _el$0 = createTextNode(`  `), _el$1 = createElement("span"), _el$10 = createTextNode(`(`), _el$11 = createTextNode(`-`), _el$12 = createTextNode(`/`), _el$13 = createTextNode(`)`), _el$14 = createElement("span"), _el$15 = createElement("span"), _el$16 = createElement("box");
    insertNode(_el$2, _el$3);
    insertNode(_el$2, _el$16);
    setProp(_el$2, "flexDirection", "column");
    setProp(_el$2, "flexGrow", 1);
    setProp(_el$2, "border", true);
    setProp(_el$2, "borderStyle", "rounded");
    setProp(_el$2, "paddingX", 1);
    insertNode(_el$3, _el$4);
    insertNode(_el$3, _el$6);
    insertNode(_el$3, _el$8);
    insertNode(_el$3, _el$0);
    insertNode(_el$3, _el$1);
    insertNode(_el$3, _el$14);
    insertNode(_el$3, _el$15);
    setProp(_el$3, "wrapMode", "none");
    insertNode(_el$4, _el$5);
    insert(_el$4, () => ICONS.list, _el$5);
    insertNode(_el$6, createTextNode(` \u2502 `));
    insertNode(_el$8, _el$9);
    insert(_el$8, () => ICONS.network, _el$9);
    insertNode(_el$1, _el$10);
    insertNode(_el$1, _el$11);
    insertNode(_el$1, _el$12);
    insertNode(_el$1, _el$13);
    insert(_el$1, () => viewport().start + 1, _el$11);
    insert(_el$1, () => viewport().endExclusive, _el$12);
    insert(_el$1, () => activeFlat().length, _el$13);
    insert(_el$14, (() => {
      var _c$ = memo2(() => !!activeFollow());
      return () => _c$() ? ` ${ICONS.connected} follow` : ` ${ICONS.disconnected} paused`;
    })());
    insert(_el$15, (() => {
      var _c$2 = memo2(() => !!props.focused);
      return () => _c$2() ? ` ${ICONS.star}` : "";
    })());
    setProp(_el$16, "flexDirection", "column");
    setProp(_el$16, "flexGrow", 1);
    insert(_el$16, createComponent2(For, {
      get each() {
        return viewport().lines;
      },
      children: (line) => {
        const isSelected = () => props.focused && line.nodeId === activeSelectedId();
        const icon = line.expandable ? line.expanded ? ICONS.expand : ICONS.collapse : " ";
        const rendered = `${" ".repeat(line.indent * 2)}${icon} ${line.text}`;
        const style = classifyLogLine(line.text);
        const attributes = () => (isSelected() ? TextAttributes5.INVERSE : 0) | (style.dim || !isSelected() && !props.focused ? TextAttributes5.DIM : 0);
        return (() => {
          var _el$41 = createElement("text");
          setProp(_el$41, "wrapMode", "none");
          insert(_el$41, () => truncate(rendered, lineWidth()));
          effect((_p$) => {
            var _v$22 = style.color, _v$23 = attributes();
            _v$22 !== _p$.e && (_p$.e = setProp(_el$41, "fg", _v$22, _p$.e));
            _v$23 !== _p$.t && (_p$.t = setProp(_el$41, "attributes", _v$23, _p$.t));
            return _p$;
          }, {
            e: undefined,
            t: undefined
          });
          return _el$41;
        })();
      }
    }));
    insert(_el$2, createComponent2(Switch, {
      get fallback() {
        return (() => {
          var _el$42 = createElement("text"), _el$43 = createTextNode(` logs `), _el$44 = createTextNode(` network `), _el$45 = createTextNode(` select `), _el$46 = createTextNode(` expand `), _el$48 = createTextNode(` filter `), _el$49 = createTextNode(` eval`);
          insertNode(_el$42, _el$43);
          insertNode(_el$42, _el$44);
          insertNode(_el$42, _el$45);
          insertNode(_el$42, _el$46);
          insertNode(_el$42, _el$48);
          insertNode(_el$42, _el$49);
          setProp(_el$42, "wrapMode", "none");
          insert(_el$42, () => hintKey("l"), _el$43);
          insert(_el$42, () => hintKey("n"), _el$44);
          insert(_el$42, () => hintKey("j/k"), _el$45);
          insert(_el$42, () => hintKey("z"), _el$46);
          insert(_el$42, () => hintKey("/"), _el$48);
          insert(_el$42, () => hintKey(":"), _el$49);
          effect((_$p) => setProp(_el$42, "attributes", TextAttributes5.DIM, _$p));
          return _el$42;
        })();
      },
      get children() {
        return [createComponent2(Match, {
          get when() {
            return props.evalOpen;
          },
          get children() {
            var _el$17 = createElement("box"), _el$18 = createElement("text"), _el$19 = createTextNode(` js\u203A `), _el$21 = createElement("input"), _el$22 = createElement("text"), _el$23 = createTextNode(` (Enter run, Esc cancel)`);
            insertNode(_el$17, _el$18);
            insertNode(_el$17, _el$21);
            insertNode(_el$17, _el$22);
            setProp(_el$17, "flexDirection", "row");
            setProp(_el$17, "height", 1);
            insertNode(_el$18, _el$19);
            setProp(_el$18, "wrapMode", "none");
            insert(_el$18, () => ICONS.zap, _el$19);
            setProp(_el$21, "flexGrow", 1);
            setProp(_el$21, "focused", true);
            insertNode(_el$22, _el$23);
            setProp(_el$22, "wrapMode", "none");
            effect((_p$) => {
              var _v$ = COLORS.greenBright, _v$2 = TextAttributes5.BOLD, { evalText: _v$3, setEvalText: _v$4 } = props, _v$5 = TextAttributes5.DIM;
              _v$ !== _p$.e && (_p$.e = setProp(_el$18, "fg", _v$, _p$.e));
              _v$2 !== _p$.t && (_p$.t = setProp(_el$18, "attributes", _v$2, _p$.t));
              _v$3 !== _p$.a && (_p$.a = setProp(_el$21, "value", _v$3, _p$.a));
              _v$4 !== _p$.o && (_p$.o = setProp(_el$21, "onInput", _v$4, _p$.o));
              _v$5 !== _p$.i && (_p$.i = setProp(_el$22, "attributes", _v$5, _p$.i));
              return _p$;
            }, {
              e: undefined,
              t: undefined,
              a: undefined,
              o: undefined,
              i: undefined
            });
            return _el$17;
          }
        }), createComponent2(Match, {
          get when() {
            return props.netSearchOpen;
          },
          get children() {
            var _el$25 = createElement("box"), _el$26 = createElement("text"), _el$27 = createTextNode(` / `), _el$29 = createElement("input"), _el$30 = createElement("text"), _el$31 = createTextNode(` (Enter done, Esc close, Ctrl+U clear)`);
            insertNode(_el$25, _el$26);
            insertNode(_el$25, _el$29);
            insertNode(_el$25, _el$30);
            setProp(_el$25, "flexDirection", "row");
            setProp(_el$25, "height", 1);
            insertNode(_el$26, _el$27);
            setProp(_el$26, "wrapMode", "none");
            insert(_el$26, () => ICONS.search, _el$27);
            setProp(_el$29, "flexGrow", 1);
            setProp(_el$29, "focused", true);
            insertNode(_el$30, _el$31);
            setProp(_el$30, "wrapMode", "none");
            effect((_p$) => {
              var _v$6 = COLORS.cyanBright, _v$7 = TextAttributes5.BOLD, { netSearchQuery: _v$8, setNetSearchQuery: _v$9 } = props, _v$0 = TextAttributes5.DIM;
              _v$6 !== _p$.e && (_p$.e = setProp(_el$26, "fg", _v$6, _p$.e));
              _v$7 !== _p$.t && (_p$.t = setProp(_el$26, "attributes", _v$7, _p$.t));
              _v$8 !== _p$.a && (_p$.a = setProp(_el$29, "value", _v$8, _p$.a));
              _v$9 !== _p$.o && (_p$.o = setProp(_el$29, "onInput", _v$9, _p$.o));
              _v$0 !== _p$.i && (_p$.i = setProp(_el$30, "attributes", _v$0, _p$.i));
              return _p$;
            }, {
              e: undefined,
              t: undefined,
              a: undefined,
              o: undefined,
              i: undefined
            });
            return _el$25;
          }
        }), createComponent2(Match, {
          get when() {
            return props.logSearchOpen;
          },
          get children() {
            var _el$33 = createElement("box"), _el$34 = createElement("text"), _el$35 = createTextNode(` / `), _el$37 = createElement("input"), _el$38 = createElement("text"), _el$39 = createTextNode(` (Enter done, Esc close, Ctrl+U clear)`);
            insertNode(_el$33, _el$34);
            insertNode(_el$33, _el$37);
            insertNode(_el$33, _el$38);
            setProp(_el$33, "flexDirection", "row");
            setProp(_el$33, "height", 1);
            insertNode(_el$34, _el$35);
            setProp(_el$34, "wrapMode", "none");
            insert(_el$34, () => ICONS.search, _el$35);
            setProp(_el$37, "flexGrow", 1);
            setProp(_el$37, "focused", true);
            insertNode(_el$38, _el$39);
            setProp(_el$38, "wrapMode", "none");
            effect((_p$) => {
              var _v$1 = COLORS.cyanBright, _v$10 = TextAttributes5.BOLD, { logSearchQuery: _v$11, setLogSearchQuery: _v$12 } = props, _v$13 = TextAttributes5.DIM;
              _v$1 !== _p$.e && (_p$.e = setProp(_el$34, "fg", _v$1, _p$.e));
              _v$10 !== _p$.t && (_p$.t = setProp(_el$34, "attributes", _v$10, _p$.t));
              _v$11 !== _p$.a && (_p$.a = setProp(_el$37, "value", _v$11, _p$.a));
              _v$12 !== _p$.o && (_p$.o = setProp(_el$37, "onInput", _v$12, _p$.o));
              _v$13 !== _p$.i && (_p$.i = setProp(_el$38, "attributes", _v$13, _p$.i));
              return _p$;
            }, {
              e: undefined,
              t: undefined,
              a: undefined,
              o: undefined,
              i: undefined
            });
            return _el$33;
          }
        })];
      }
    }), null);
    effect((_p$) => {
      var _v$14 = props.focused ? COLORS.green : COLORS.gray, _v$15 = TextAttributes5.BOLD, _v$16 = {
        fg: props.rightTab === "logs" ? COLORS.yellowBright : COLORS.gray,
        attributes: tabAttr(props.rightTab === "logs")
      }, _v$17 = {
        fg: COLORS.gray
      }, _v$18 = {
        fg: props.rightTab === "network" ? COLORS.magentaBright : COLORS.gray,
        attributes: tabAttr(props.rightTab === "network")
      }, _v$19 = {
        fg: COLORS.gray
      }, _v$20 = {
        fg: activeFollow() ? COLORS.green : COLORS.yellow
      }, _v$21 = {
        fg: COLORS.greenBright
      };
      _v$14 !== _p$.e && (_p$.e = setProp(_el$2, "borderColor", _v$14, _p$.e));
      _v$15 !== _p$.t && (_p$.t = setProp(_el$3, "attributes", _v$15, _p$.t));
      _v$16 !== _p$.a && (_p$.a = setProp(_el$4, "style", _v$16, _p$.a));
      _v$17 !== _p$.o && (_p$.o = setProp(_el$6, "style", _v$17, _p$.o));
      _v$18 !== _p$.i && (_p$.i = setProp(_el$8, "style", _v$18, _p$.i));
      _v$19 !== _p$.n && (_p$.n = setProp(_el$1, "style", _v$19, _p$.n));
      _v$20 !== _p$.s && (_p$.s = setProp(_el$14, "style", _v$20, _p$.s));
      _v$21 !== _p$.h && (_p$.h = setProp(_el$15, "style", _v$21, _p$.h));
      return _p$;
    }, {
      e: undefined,
      t: undefined,
      a: undefined,
      o: undefined,
      i: undefined,
      n: undefined,
      s: undefined,
      h: undefined
    });
    return _el$2;
  })();
}

// src/tui.tsx
function keyInput(key) {
  if (key.ctrl || key.meta)
    return key.name;
  return key.sequence.length === 1 ? key.sequence : key.name;
}
function App(props) {
  const opts = props.opts;
  const renderer = useRenderer();
  const dimensions = useTerminalDimensions();
  const columns = () => dimensions().width || 100;
  const safeRows = () => Math.max(MIN_ROWS, dimensions().height || 30);
  const [focus, setFocus] = createSignal("targets");
  const [rightTab, setRightTab] = createSignal("logs");
  const [evalOpen, setEvalOpen] = createSignal(false);
  const [evalText, setEvalText] = createSignal("");
  const [targetScrollTop, setTargetScrollTop] = createSignal(0);
  let isAttaching = false;
  const mainHeight = () => Math.max(1, safeRows() - HEADER_HEIGHT - FOOTER_HEIGHT);
  const panelInnerHeight = () => Math.max(3, mainHeight() - 2);
  const visibleLogLines = () => Math.max(3, panelInnerHeight() - 1 - (evalOpen() ? 2 : 1));
  const visibleTargetItems = () => Math.max(1, Math.floor((panelInnerHeight() - 1) / TARGET_LINES_PER_ITEM));
  const {
    flatLogs,
    selectedLogNodeId,
    setSelectedLogNodeId,
    followTail,
    setFollowTail,
    logScrollTop,
    setLogScrollTop,
    selectedLogIndex,
    logSearchQuery,
    setLogSearchQuery,
    logSearchOpen,
    setLogSearchOpen,
    appendTextLog,
    appendEntryLog,
    clearLogs,
    toggleExpandSelected,
    collapseSelectedRegion,
    logTree
  } = useLogTree(visibleLogLines);
  const {
    flatNet,
    selectedNetNodeId,
    setSelectedNetNodeId,
    followNetTail,
    setFollowNetTail,
    netScrollTop,
    setNetScrollTop,
    selectedNetIndex,
    netSearchQuery,
    setNetSearchQuery,
    netSearchOpen,
    setNetSearchOpen,
    clearNetwork,
    upsertNet,
    ensureNetRequestNode,
    updateNetNodeLabel,
    toggleNetExpandSelected,
    collapseNetSelectedRegion,
    netTree
  } = useNetTree(visibleLogLines);
  const {
    copyToClipboard
  } = useClipboard();
  const {
    targets,
    selectedIndex,
    setSelectedIndex,
    attachedIndex,
    setAttachedIndex,
    status,
    setStatus,
    host,
    refreshTargets,
    getAutoAttachTarget
  } = useTargets(opts.host, opts.port, opts.pollMs, opts.targetQuery, appendTextLog);
  const cdpCallbacks = {
    onLog: (label, args, timestamp) => {
      const time = formatTime(timestamp ?? Date.now());
      appendEntryLog(`[${time}] ${label}`, args, timestamp);
    },
    onTextLog: (text) => {
      const time = formatTime(Date.now());
      appendTextLog(`[${time}] ${text}`);
    },
    onNetworkRequest: (rid, patch) => {
      upsertNet(rid, patch);
      ensureNetRequestNode(rid);
    },
    onNetworkResponse: (rid, patch) => {
      upsertNet(rid, patch);
      ensureNetRequestNode(rid);
      updateNetNodeLabel(rid);
    },
    onNetworkFinished: (rid, patch) => {
      upsertNet(rid, patch);
      ensureNetRequestNode(rid);
      updateNetNodeLabel(rid);
    },
    onNetworkFailed: (rid, patch) => {
      upsertNet(rid, patch);
      ensureNetRequestNode(rid);
      updateNetNodeLabel(rid);
    },
    onDisconnect: () => {
      appendTextLog("[transport] disconnected");
      setStatus("disconnected (press r to refresh targets)");
      setAttachedIndex(null);
    }
  };
  const {
    attach,
    detach,
    evaluate,
    getProperties,
    getResponseBody,
    ping
  } = useCdpClient(cdpCallbacks, {
    network: opts.network
  });
  const exit = () => {
    detach().finally(() => renderer.destroy());
  };
  const attachByIndex = async (index) => {
    if (isAttaching)
      return;
    isAttaching = true;
    try {
      const t = targets()[index];
      if (!t) {
        setStatus("invalid selection");
        return;
      }
      const title = (t.title ?? "").trim() || "(no title)";
      setStatus(`attaching: ${title}`);
      const success = await attach(t, host(), opts.port);
      if (!success) {
        setStatus(`attach failed: ${title}`);
        return;
      }
      setAttachedIndex(index);
      appendTextLog(`[attached] ${title}`);
      setStatus(`attached: ${title}  |  ${host()}:${opts.port}`);
      setFocus("right");
      setRightTab("logs");
    } finally {
      isAttaching = false;
    }
  };
  const handleDetach = async () => {
    await detach();
    setAttachedIndex(null);
    setStatus(`detached  |  ${host()}:${opts.port}`);
  };
  const submitEval = async () => {
    const expr = evalText().trim();
    setEvalText("");
    setEvalOpen(false);
    if (!expr)
      return;
    appendTextLog(`[eval] ${expr}`);
    const result = await evaluate(expr);
    if (!result) {
      appendTextLog("[eval] ! not attached (select a target and press Enter)");
      return;
    }
    if (result.exceptionDetails) {
      const text = String(result.exceptionDetails.text ?? "exception");
      appendTextLog(`[eval] ! ${text}`);
      if (result.exceptionDetails.exception) {
        appendEntryLog(`eval!`, [result.exceptionDetails.exception], Date.now());
      }
      return;
    }
    if (result.result) {
      appendEntryLog(`eval =>`, [result.result], Date.now());
    }
  };
  createEffect(on(() => targets().length > 0, (hasTargets) => {
    if (!opts.targetQuery || !hasTargets)
      return;
    const picked = getAutoAttachTarget();
    if (picked) {
      setSelectedIndex(picked.index);
      attachByIndex(picked.index);
    } else {
      appendTextLog(`[auto-attach] no match for: ${opts.targetQuery}`);
    }
  }));
  createEffect(on([selectedIndex, () => targets().length, visibleTargetItems], ([sel, len, visible]) => {
    setTargetScrollTop((top) => {
      const curTop = clamp(top, 0, Math.max(0, len - visible));
      if (sel < curTop)
        return sel;
      if (sel >= curTop + visible)
        return sel - visible + 1;
      return curTop;
    });
  }));
  const keepSelectionVisible = (tab, flatLen, selIdx, setTop) => {
    createEffect(on([focus, rightTab, selIdx, flatLen, visibleLogLines], ([f, t, sel, len, visible]) => {
      if (f !== "right" || t !== tab)
        return;
      if (!len || sel < 0)
        return;
      setTop((top) => {
        let nextTop = clamp(top, 0, Math.max(0, len - visible));
        if (sel < nextTop)
          nextTop = sel;
        if (sel >= nextTop + visible)
          nextTop = sel - visible + 1;
        return nextTop;
      });
    }));
  };
  keepSelectionVisible("logs", () => flatLogs().length, selectedLogIndex, setLogScrollTop);
  keepSelectionVisible("network", () => flatNet().length, selectedNetIndex, setNetScrollTop);
  useKeyboard((key) => {
    const input = keyInput(key);
    if (key.ctrl && input === "c") {
      exit();
      return;
    }
    if (evalOpen()) {
      if (key.name === "escape") {
        setEvalOpen(false);
        setEvalText("");
      } else if (key.name === "return") {
        submitEval();
      }
      return;
    }
    if (netSearchOpen() || logSearchOpen()) {
      const setOpen = netSearchOpen() ? setNetSearchOpen : setLogSearchOpen;
      const setQuery = netSearchOpen() ? setNetSearchQuery : setLogSearchQuery;
      if (key.name === "escape" || key.name === "return") {
        setOpen(false);
      } else if (key.ctrl && input === "u") {
        setQuery("");
      }
      return;
    }
    if (key.name === "tab") {
      setFocus((f) => f === "targets" ? "right" : "targets");
      return;
    }
    if (input === "q" || key.name === "escape") {
      exit();
      return;
    }
    if (input === "r") {
      refreshTargets();
      return;
    }
    if (input === ":") {
      setEvalOpen(true);
      setEvalText("");
      key.preventDefault();
      return;
    }
    const up = key.name === "up" || input === "k";
    const down = key.name === "down" || input === "j";
    if (focus() === "targets") {
      const max = Math.max(0, targets().length - 1);
      if (up) {
        setSelectedIndex((i) => clamp(i - 1, 0, max));
        return;
      }
      if (down) {
        setSelectedIndex((i) => clamp(i + 1, 0, max));
        return;
      }
      if (key.name === "return") {
        attachByIndex(selectedIndex());
        return;
      }
    } else {
      if (input === "l") {
        setRightTab("logs");
        return;
      }
      if (input === "n") {
        setRightTab("network");
        return;
      }
      if (input === "[" || input === "]") {
        setRightTab((t) => t === "logs" ? "network" : "logs");
        return;
      }
      const isLogs = rightTab() === "logs";
      const activeFlat = isLogs ? flatLogs() : flatNet();
      const activeIndex = isLogs ? selectedLogIndex() : selectedNetIndex();
      const setActiveSelected = isLogs ? setSelectedLogNodeId : setSelectedNetNodeId;
      const setActiveFollow = isLogs ? setFollowTail : setFollowNetTail;
      const moveTo = (idx) => {
        const nextIdx = clamp(idx, 0, activeFlat.length - 1);
        setActiveFollow(nextIdx === activeFlat.length - 1 && idx > activeIndex);
        setActiveSelected(activeFlat[nextIdx]?.nodeId ?? null);
      };
      if (up) {
        if (activeFlat.length)
          moveTo(activeIndex - 1);
        return;
      }
      if (down) {
        if (activeFlat.length)
          moveTo(activeIndex + 1);
        return;
      }
      if (key.name === "pageup" || key.ctrl && input === "u") {
        if (activeFlat.length)
          moveTo(activeIndex - visibleLogLines());
        return;
      }
      if (key.name === "pagedown" || key.ctrl && input === "d") {
        if (activeFlat.length)
          moveTo(activeIndex + visibleLogLines());
        return;
      }
      if (input === "z") {
        if (isLogs)
          toggleExpandSelected(getProperties);
        else
          toggleNetExpandSelected(getResponseBody);
        return;
      }
      if (input === "Z") {
        if (isLogs)
          collapseSelectedRegion();
        else
          collapseNetSelectedRegion();
        return;
      }
      if (input === "y") {
        if (!activeFlat.length)
          return;
        const nodeId = (isLogs ? selectedLogNodeId() : selectedNetNodeId()) ?? activeFlat[activeFlat.length - 1]?.nodeId;
        if (!nodeId)
          return;
        const root = findNodeById(isLogs ? logTree() : netTree(), nodeId);
        if (!root)
          return;
        const text = root.net?.role === "body" ? serializeBodyOnly(root).join(`
`) : serializeNodeDeep(root, 0).join(`
`);
        copyToClipboard(text).then((ok) => {
          setStatus(ok ? "copied" : "copy failed (no clipboard tool)");
        });
        return;
      }
      if (input === "/") {
        if (isLogs) {
          setLogSearchOpen(true);
          setFollowTail(false);
        } else {
          setNetSearchOpen(true);
          setFollowNetTail(false);
        }
        key.preventDefault();
        return;
      }
    }
    if (input === "d") {
      handleDetach();
      return;
    }
    if (input === "p") {
      ping();
      return;
    }
    if (input === "c") {
      if (focus() === "right" && rightTab() === "network") {
        clearNetwork();
        setStatus("network cleared");
      } else {
        clearLogs();
        setStatus("logs cleared");
      }
      return;
    }
    if (input === "f") {
      if (focus() === "right" && rightTab() === "network")
        setFollowNetTail(true);
      else
        setFollowTail(true);
      return;
    }
    if (input === "?") {
      appendTextLog("Keys: tab focus | q/esc quit | r refresh | targets: \u2191\u2193/j k + enter attach | right: l logs / n network / [ ] switch | j/k select | z toggle | Z collapse | y copy | / filter | : eval | d detach | p ping | c clear(logs/network) | f follow");
    }
  });
  const attachedTitle = createMemo(() => {
    const idx = attachedIndex();
    if (idx == null)
      return null;
    const t = targets()[idx];
    if (!t)
      return "(attached)";
    return (t.title ?? "").trim() || t.url || "(attached)";
  });
  return (() => {
    var _el$ = createElement("box"), _el$2 = createElement("box");
    insertNode(_el$, _el$2);
    setProp(_el$, "flexDirection", "column");
    setProp(_el$, "width", "100%");
    setProp(_el$, "height", "100%");
    insert(_el$, createComponent2(Header, {
      get host() {
        return host();
      },
      get port() {
        return opts.port;
      },
      get connected() {
        return attachedIndex() !== null;
      },
      get targetsCount() {
        return targets().length;
      },
      get attachedTitle() {
        return attachedTitle();
      },
      get columns() {
        return columns();
      }
    }), _el$2);
    setProp(_el$2, "flexDirection", "row");
    setProp(_el$2, "flexGrow", 1);
    insert(_el$2, createComponent2(TargetList, {
      get targets() {
        return targets();
      },
      get selectedIndex() {
        return selectedIndex();
      },
      get attachedIndex() {
        return attachedIndex();
      },
      get focused() {
        return focus() === "targets";
      },
      get panelInnerHeight() {
        return panelInnerHeight();
      },
      get columns() {
        return columns();
      },
      get targetScrollTop() {
        return targetScrollTop();
      }
    }), null);
    insert(_el$2, createComponent2(RightPanel, {
      get focused() {
        return focus() === "right";
      },
      get rightTab() {
        return rightTab();
      },
      get flatLogs() {
        return flatLogs();
      },
      get flatNet() {
        return flatNet();
      },
      get selectedLogNodeId() {
        return selectedLogNodeId();
      },
      get selectedNetNodeId() {
        return selectedNetNodeId();
      },
      get logScrollTop() {
        return logScrollTop();
      },
      get netScrollTop() {
        return netScrollTop();
      },
      get followTail() {
        return followTail();
      },
      get followNetTail() {
        return followNetTail();
      },
      get visibleLogLines() {
        return visibleLogLines();
      },
      get evalOpen() {
        return evalOpen();
      },
      get evalText() {
        return evalText();
      },
      setEvalText,
      get logSearchOpen() {
        return logSearchOpen();
      },
      get logSearchQuery() {
        return logSearchQuery();
      },
      setLogSearchQuery,
      get netSearchOpen() {
        return netSearchOpen();
      },
      get netSearchQuery() {
        return netSearchQuery();
      },
      setNetSearchQuery,
      get columns() {
        return columns();
      }
    }), null);
    insert(_el$, createComponent2(Footer, {
      get connected() {
        return attachedIndex() !== null;
      },
      get status() {
        return status();
      },
      get columns() {
        return columns();
      }
    }), null);
    effect((_$p) => setProp(_el$2, "height", mainHeight(), _$p));
    return _el$;
  })();
}
async function runTui(opts) {
  const renderer = await createCliRenderer2({
    exitOnCtrlC: false
  });
  const exited = new Promise((resolve) => renderer.once("destroy", () => resolve()));
  await render(() => createComponent2(App, {
    get opts() {
      return {
        host: opts.host,
        port: opts.port,
        network: opts.network,
        pollMs: opts.pollMs,
        targetQuery: opts.targetQuery
      };
    }
  }), renderer);
  await exited;
}

// src/main.ts
async function run(argv) {
  let opts;
  try {
    opts = parseCli(argv);
  } catch (err) {
    console.error(String(err));
    console.log(HELP_TEXT);
    return;
  }
  if (opts.help) {
    console.log(HELP_TEXT);
    return;
  }
  await runTui(opts);
}

// bin/termdev.ts
var argv = typeof Bun !== "undefined" ? Bun.argv : process.argv;
await run(argv.slice(2));

//# debugId=93D67C5D113FF7C864756E2164756E21
