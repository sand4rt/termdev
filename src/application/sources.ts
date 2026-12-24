import { createSignal } from "solid-js";
import type { Client } from "chrome-remote-interface";
import { formatRemoteObject, formatTime } from "../format.ts";
import { infoNode, keyValueNode, preview, valueLines, type AppNode } from "./tree.ts";

const PAGE_SIZE = 100;

const BACKGROUND_SERVICES = [
  ["backgroundFetch", "Background fetch"],
  ["backgroundSync", "Background sync"],
  ["notifications", "Notifications"],
  ["paymentHandler", "Payment handler"],
  ["periodicBackgroundSync", "Periodic background sync"],
  ["pushMessaging", "Push messaging"],
] as const;
type BackgroundService = (typeof BACKGROUND_SERVICES)[number][0];

export const SECTION_TITLES = new Set([
  "Manifest", "Service workers", "Storage", "Local storage", "Session storage", "Extension storage",
  "IndexedDB", "Cookies", "Private state tokens", "Interest groups", "Shared storage", "Cache storage",
  "Storage buckets", "Back/forward cache", "Bounce tracking mitigations", "Speculative loads",
  "Reporting API", ...BACKGROUND_SERVICES.map(([, t]) => t),
]);

export const DEFAULT_EXPANDED = [
  "application",
  "storage",
  "background",
  "frames",
  "storage/local",
  "storage/session",
  "storage/cookies",
];

function formatBytes(n: number): string {
  if (!Number.isFinite(n)) return String(n);
  const units = ["B", "kB", "MB", "GB", "TB"];
  let i = 0;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i++;
  }
  return `${n.toFixed(i ? 1 : 0)} ${units[i]}`;
}

function json(v: unknown): string {
  return typeof v === "string" ? v : JSON.stringify(v);
}

/** Rows for every property of an object, expanding nested values as JSON. */
function objectNodes(parentId: string, obj: Record<string, unknown>): AppNode[] {
  return Object.entries(obj)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => keyValueNode(parentId, k, json(v)));
}

function leaf(parentId: string, key: string, label: string, copy?: string): AppNode {
  return { id: `${parentId}/${key}`, label, copy: copy ?? label };
}

/** CDP IndexedDB.Key for a primary key RemoteObject (number, string or date). */
function idbKey(obj: any): object | null {
  const v = obj?.value;
  if (typeof v === "number") return { type: "number", number: v };
  if (typeof v === "string") return { type: "string", string: v };
  if (obj?.subtype === "date") return { type: "date", date: Date.parse(obj.description) };
  return null;
}

type Registration = { scopeURL: string; deleted: boolean };
type Version = { registrationId: string; scriptURL: string; status: string; runningStatus: string; versionId: string };

/** Live state collected from CDP events plus lazy loaders for every Application section. */
export function createApplicationSources(
  getClient: () => Client | null,
  /** Called when cached lazy data for a node is stale. */
  invalidate: (id?: string) => void,
) {
  const [registrations, setRegistrations] = createSignal(new Map<string, Registration>());
  const [versions, setVersions] = createSignal(new Map<string, Version>());
  const [swErrors, setSwErrors] = createSignal<string[]>([]);
  const [bgEvents, setBgEvents] = createSignal<Record<string, any[]>>({});
  const [recording, setRecording] = createSignal<Record<string, boolean>>({});
  const [bfcache, setBfcache] = createSignal<any[]>([]);
  const [ruleSets, setRuleSets] = createSignal(new Map<string, any>());
  const [attempts, setAttempts] = createSignal(new Map<string, any>());
  const [reports, setReports] = createSignal(new Map<string, any>());
  const [endpoints, setEndpoints] = createSignal(new Map<string, any[]>());
  const [interestGroups, setInterestGroups] = createSignal<any[]>([]);
  const [buckets, setBuckets] = createSignal(new Map<string, any>());
  const [sharedOrigins, setSharedOrigins] = createSignal(new Set<string>());
  const [pageOrigin, setPageOrigin] = createSignal("");

  const cdp = (): any => {
    const c = getClient();
    if (!c) throw new Error("not attached");
    return c;
  };
  const send = (method: string, params: object = {}): Promise<any> => cdp().send(method, params);
  const sendQuiet = (method: string, params: object = {}) => send(method, params).catch(() => undefined);

  const mapSet = <K, V>(set: (fn: (m: Map<K, V>) => Map<K, V>) => void, k: K, v: V | null) =>
    set((prev) => {
      const next = new Map(prev);
      if (v == null) next.delete(k);
      else next.set(k, v);
      return next;
    });

  const getOrigin = async (): Promise<string> => {
    const res = await send("Runtime.evaluate", { expression: "location.origin", returnByValue: true });
    const origin = String(res?.result?.value ?? "");
    if (!origin || origin === "null") throw new Error("page has no origin");
    setPageOrigin(origin);
    return origin;
  };

  const getStorageKey = async (): Promise<string> => {
    try {
      const tree = await send("Page.getFrameTree");
      const res = await send("Storage.getStorageKeyForFrame", { frameId: tree.frameTree.frame.id });
      return String(res.storageKey);
    } catch {
      return `${await getOrigin()}/`;
    }
  };

  const reset = () => {
    setRegistrations(new Map());
    setVersions(new Map());
    setSwErrors([]);
    setBgEvents({});
    setRecording({});
    setBfcache([]);
    setRuleSets(new Map());
    setAttempts(new Map());
    setReports(new Map());
    setEndpoints(new Map());
    setInterestGroups([]);
    setBuckets(new Map());
    setSharedOrigins(new Set<string>());
    setPageOrigin("");
  };

  /** Subscribes to live events and enables the domains that need it. Missing domains are ignored. */
  const wire = (client: Client) => {
    const c = client as any;
    const onEv = (name: string, fn: (p: any) => void) => c.on?.(name, fn);

    for (const ev of ["domStorageItemAdded", "domStorageItemRemoved", "domStorageItemUpdated", "domStorageItemsCleared"]) {
      onEv(`DOMStorage.${ev}`, (p) => invalidate(p.storageId?.isLocalStorage ? "storage/local" : "storage/session"));
    }
    onEv("Storage.cacheStorageContentUpdated", () => invalidate("storage/cache"));
    onEv("Storage.cacheStorageListUpdated", () => invalidate("storage/cache"));
    onEv("Storage.indexedDBContentUpdated", () => invalidate("storage/idb"));
    onEv("Storage.indexedDBListUpdated", () => invalidate("storage/idb"));
    onEv("Page.frameNavigated", (p) => {
      if (!p.frame?.parentId) {
        setPageOrigin(p.frame?.securityOrigin ?? "");
        invalidate();
      }
    });
    // Scripts run after the navigation commits, so refresh again once the page has loaded.
    onEv("Page.domContentEventFired", () => invalidate());
    onEv("Page.loadEventFired", () => invalidate());
    onEv("Network.responseReceivedExtraInfo", (p) => {
      const headers = Object.keys(p.headers ?? {}).map((h) => h.toLowerCase());
      if (headers.includes("set-cookie")) invalidate("storage/cookies");
    });
    onEv("ServiceWorker.workerRegistrationUpdated", (p) => {
      for (const r of p.registrations ?? [])
        mapSet(setRegistrations, String(r.registrationId), r.isDeleted ? null : { scopeURL: r.scopeURL, deleted: false });
    });
    onEv("ServiceWorker.workerVersionUpdated", (p) => {
      for (const v of p.versions ?? [])
        mapSet(setVersions, String(v.versionId), v.status === "redundant" ? null : { ...v, registrationId: String(v.registrationId) });
    });
    onEv("ServiceWorker.workerErrorReported", (p) => {
      const e = p.errorMessage ?? {};
      setSwErrors((prev) => [...prev, `${e.errorMessage} (${e.sourceURL}:${e.lineNumber})`]);
    });
    onEv("BackgroundService.backgroundServiceEventReceived", (p) => {
      const ev = p.backgroundServiceEvent;
      setBgEvents((prev) => ({ ...prev, [ev.service]: [...(prev[ev.service] ?? []), ev] }));
    });
    onEv("BackgroundService.recordingStateChanged", (p) =>
      setRecording((prev) => ({ ...prev, [p.service]: !!p.isRecording })),
    );
    onEv("Page.backForwardCacheNotUsed", (p) => setBfcache((prev) => [...prev, { ...p, time: Date.now() }]));
    onEv("Preload.ruleSetUpdated", (p) => mapSet(setRuleSets, String(p.ruleSet.id), p.ruleSet));
    onEv("Preload.ruleSetRemoved", (p) => mapSet(setRuleSets, String(p.id), null));
    const onAttempt = (kind: string) => (p: any) =>
      mapSet(setAttempts, `${kind} ${p.key?.url}`, { kind, url: p.key?.url, status: p.status, detail: p.prefetchStatus ?? p.prerenderStatus });
    onEv("Preload.prefetchStatusUpdated", onAttempt("prefetch"));
    onEv("Preload.prerenderStatusUpdated", onAttempt("prerender"));
    onEv("Network.reportingApiReportAdded", (p) => mapSet(setReports, String(p.report.id), p.report));
    onEv("Network.reportingApiReportUpdated", (p) => mapSet(setReports, String(p.report.id), p.report));
    onEv("Network.reportingApiEndpointsChangedForOrigin", (p) => mapSet(setEndpoints, String(p.origin), p.endpoints ?? []));
    onEv("Storage.interestGroupAccessed", (p) => setInterestGroups((prev) => [...prev, p]));
    onEv("Storage.storageBucketCreatedOrUpdated", (p) => mapSet(setBuckets, String(p.bucketInfo.id), p.bucketInfo));
    onEv("Storage.storageBucketDeleted", (p) => mapSet(setBuckets, String(p.bucketId), null));
    onEv("Storage.sharedStorageAccessed", (p) =>
      setSharedOrigins((prev) => (prev.has(p.ownerOrigin) ? prev : new Set([...prev, p.ownerOrigin]))),
    );

    const s = (m: string, p: object = {}) => c.send(m, p).catch(() => undefined);
    void s("Page.enable");
    void s("ServiceWorker.enable");
    void s("Preload.enable");
    void s("Network.enableReportingApi", { enable: true });
    void s("Storage.setInterestGroupTracking", { enable: true });
    void s("Storage.setSharedStorageTracking", { enable: true });
    for (const [service] of BACKGROUND_SERVICES) void s("BackgroundService.startObserving", { service });
    void (async () => {
      try {
        const storageKey = await getStorageKey();
        await s("Storage.setStorageBucketTracking", { storageKey, enable: true });
        const origin = await getOrigin();
        await s("Storage.trackCacheStorageForOrigin", { origin });
        await s("Storage.trackIndexedDBForOrigin", { origin });
      } catch {
        // no origin
      }
    })();
  };

  // ---- Application ----

  const manifest: AppNode = {
    id: "application/manifest",
    label: "Manifest",
    kind: "section",
    load: async () => {
      const id = "application/manifest";
      const res = await send("Page.getAppManifest");
      const out: AppNode[] = [];
      if (!res?.url) {
        // Some browsers (e.g. headless Chromium) never fetch the manifest; read the <link> ourselves.
        const linked = await send("Runtime.evaluate", {
          expression: `(async () => {
            const href = document.querySelector('link[rel="manifest"]')?.href;
            if (!href) return null;
            const r = await fetch(href, { credentials: "include" });
            return { url: href, data: await r.text() };
          })()`,
          awaitPromise: true,
          returnByValue: true,
        }).catch(() => undefined);
        const v = linked?.result?.value;
        if (!v) return [infoNode(id, "no manifest detected")];
        res.url = v.url;
        res.data = v.data;
      }
      out.push(leaf(id, "url", `url = ${res.url}`, res.url));
      for (const [n, e] of (res.errors ?? []).entries())
        out.push(leaf(id, `error${n}`, `error: ${e.message} (${e.line}:${e.column})`));
      const inst = await sendQuiet("Page.getInstallabilityErrors");
      for (const [n, e] of (inst?.installabilityErrors ?? []).entries())
        out.push(leaf(id, `install${n}`, `installability: ${e.errorId}`));
      if (res.data) {
        try {
          out.push(...objectNodes(id, JSON.parse(res.data)));
        } catch {
          out.push(...valueLines(id, res.data));
        }
      }
      return out;
    },
  };

  const serviceWorkers = (): AppNode => {
    const id = "application/sw";
    const own = pageOrigin();
    // Service worker events are browser-wide; only show this page's origin like DevTools does.
    const regs = [...registrations()].filter(([, r]) => !own || r.scopeURL.startsWith(own));
    const vers = [...versions().values()];
    const children: AppNode[] = regs.map(([regId, r]) => {
      const rid = `${id}/${regId}`;
      return {
        id: rid,
        label: r.scopeURL,
        copy: r.scopeURL,
        remove: () => send("ServiceWorker.unregister", { scopeURL: r.scopeURL }),
        children: vers
          .filter((v) => v.registrationId === regId)
          .map((v) => leaf(rid, v.versionId, `#${v.versionId} ${v.status} (${v.runningStatus})  ${v.scriptURL}`, v.scriptURL)),
      };
    });
    for (const [n, e] of swErrors().entries()) children.push(leaf(id, `err${n}`, `error: ${e}`));
    return {
      id,
      label: "Service workers",
      kind: "section",
      children: children.length ? children : [infoNode(id, "no service workers")],
    };
  };

  const storageUsage: AppNode = {
    id: "application/storage",
    label: "Storage",
    kind: "section",
    load: async () => {
      const id = "application/storage";
      const origin = await getOrigin();
      const res = await send("Storage.getUsageAndQuota", { origin });
      const out: AppNode[] = [
        leaf(id, "origin", `origin = ${origin}`, origin),
        leaf(id, "usage", `usage = ${formatBytes(res.usage)} of ${formatBytes(res.quota)}`),
      ];
      if (res.overrideActive) out.push(infoNode(id, "quota override active"));
      for (const b of res.usageBreakdown ?? []) {
        if (b.usage > 0) out.push(leaf(id, b.storageType, `${b.storageType} = ${formatBytes(b.usage)}`));
      }
      out.push({
        id: `${id}/clear`,
        label: "» clear site data (Enter)",
        activate: async () => {
          await send("Storage.clearDataForOrigin", { origin, storageTypes: "all" });
          return `cleared site data for ${origin}`;
        },
      });
      return out;
    },
  };

  // ---- Storage ----

  const domStorage = (isLocal: boolean): AppNode => {
    const id = isLocal ? "storage/local" : "storage/session";
    return {
      id,
      label: isLocal ? "Local storage" : "Session storage",
      kind: "section",
      load: async () => {
        const origin = await getOrigin();
        const storageId = { securityOrigin: origin, isLocalStorage: isLocal };
        const res = await send("DOMStorage.getDOMStorageItems", { storageId });
        return ((res?.entries ?? []) as [string, string][])
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([key, value]) =>
            keyValueNode(id, key, value, {
              remove: () => send("DOMStorage.removeDOMStorageItem", { storageId, key }),
              update:value=>send('DOMStorage.setDOMStorageItem',{storageId,key,value}),
            }),
          );
      },
    };
  };

  const extensionStorage: AppNode = {
    id: "storage/extension",
    label: "Extension storage",
    kind: "section",
    load: async () => {
      const id = "storage/extension";
      const origin = await getOrigin().catch(() => "");
      const m = /^chrome-extension:\/\/([^/]+)/.exec(origin);
      if (!m) return [infoNode(id, "only available when attached to an extension page")];
      const extId = m[1]!;
      return ["local", "sync", "session", "managed"].map((area) => {
        const aid = `${id}/${area}`;
        return {
          id: aid,
          label: area,
          load: async () => {
            const res = await send("Extensions.getStorageItems", { id: extId, storageArea: area });
            return Object.entries(res?.data ?? {}).map(([k, v]) =>
              keyValueNode(aid, k, json(v), {
                remove: () => send("Extensions.removeStorageItems", { id: extId, storageArea: area, keys: [k] }),
              }),
            );
          },
        };
      });
    },
  };

  /** Writes a record with the page's own IndexedDB API, so keyPaths and indexes apply as usual. */
  const idbPut = async (databaseName: string, storeName: string, text: string, key?: unknown) => {
    let value: unknown = text;
    try {
      value = JSON.parse(text);
    } catch {
      /* Stored as a string. */
    }
    const res = await send("Runtime.evaluate", {
      expression: `new Promise((ok, fail) => {
        const open = indexedDB.open(${JSON.stringify(databaseName)});
        open.onerror = () => fail(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction(${JSON.stringify(storeName)}, "readwrite");
          const store = tx.objectStore(${JSON.stringify(storeName)});
          const value = ${JSON.stringify(value)}, key = ${JSON.stringify(key ?? null)};
          store.keyPath == null && key != null ? store.put(value, key) : store.put(value);
          tx.oncomplete = () => (open.result.close(), ok(true));
          tx.onerror = () => (open.result.close(), fail(tx.error));
        };
      })`,
      awaitPromise: true,
    });
    if (res?.exceptionDetails) throw new Error(res.exceptionDetails.exception?.description ?? "IndexedDB write failed");
    invalidate(`storage/idb/${databaseName}/${storeName}`);
  };

  const indexedDb: AppNode = {
    id: "storage/idb",
    label: "IndexedDB",
    kind: "section",
    load: async () => {
      const id = "storage/idb";
      const securityOrigin = await getOrigin();
      const { databaseNames = [] } = await send("IndexedDB.requestDatabaseNames", { securityOrigin });
      return (databaseNames as string[]).map((databaseName) => {
        const did = `${id}/${databaseName}`;
        return {
          id: did,
          label: databaseName,
          copy: databaseName,
          remove: () => send("IndexedDB.deleteDatabase", { securityOrigin, databaseName }),
          load: async () => {
            const { databaseWithObjectStores: db } = await send("IndexedDB.requestDatabase", { securityOrigin, databaseName });
            const out: AppNode[] = [leaf(did, "version", `version = ${db.version}`)];
            for (const store of db.objectStores ?? []) {
              const sid = `${did}/${store.name}`;
              out.push({
                id: sid,
                label: `${store.name}  (keyPath: ${json(store.keyPath?.string ?? store.keyPath?.array ?? "")}${store.autoIncrement ? ", autoIncrement" : ""})`,
                copy: store.name,
                remove: () => send("IndexedDB.clearObjectStore", { securityOrigin, databaseName, objectStoreName: store.name }),
                add: (value) => idbPut(databaseName, store.name, value),
                load: async () => {
                  const res = await send("IndexedDB.requestData", {
                    securityOrigin, databaseName, objectStoreName: store.name, skipCount: 0, pageSize: PAGE_SIZE,
                  });
                  const rows = (res.objectStoreDataEntries ?? []).map((e: any, n: number) => {
                    const key = formatRemoteObject(e.primaryKey ?? e.key);
                    const value = formatRemoteObject(e.value);
                    return {
                      ...keyValueNode(sid, `${n}:${key}`, value, {
                        update: (text) => idbPut(databaseName, store.name, text, e.primaryKey?.value),
                        remove: async () => {
                          const k = idbKey(e.primaryKey);
                          if (!k) throw new Error("unsupported key type");
                          await send("IndexedDB.deleteObjectStoreEntries", {
                            securityOrigin, databaseName, objectStoreName: store.name,
                            keyRange: { lower: k, upper: k, lowerOpen: false, upperOpen: false },
                          });
                        },
                      }),
                      label: `${key} = ${preview(value)}`,
                    };
                  });
                  if (res.hasMore) rows.push(infoNode(sid, `showing first ${PAGE_SIZE}`));
                  return rows;
                },
              });
            }
            return out;
          },
        };
      });
    },
  };

  const MASK = "••••••";
  let revealCookies = false;
  const toggleCookieValues = () => {
    revealCookies = !revealCookies;
    invalidate("storage/cookies");
    return revealCookies;
  };

  const cookies: AppNode = {
    id: "storage/cookies",
    label: "Cookies",
    kind: "section",
    load: async () => {
      const id = "storage/cookies";
      const res = await send("Network.getCookies");
      return ((res?.cookies ?? []) as any[])
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((c) => {
          const meta = [
            `domain=${c.domain}`,
            `path=${c.path}`,
            c.session || c.expires < 0 ? "session" : `expires=${new Date(c.expires * 1000).toISOString()}`,
            `size=${c.size}`,
            c.httpOnly && "HttpOnly",
            c.secure && "Secure",
            c.sameSite && `SameSite=${c.sameSite}`,
            c.partitionKey && `partitioned`,
          ].filter(Boolean).join("; ");
          const value = String(c.value ?? "");
          // Values are secrets more often than not; `:reveal` shows them, `y` always copies the real one.
          const shown = revealCookies ? value : MASK;
          const node = keyValueNode(id, `${c.name}@${c.domain}${c.path}`, shown, {
            extra: [`(${meta})`],
            remove: () => send("Network.deleteCookies", { name: c.name, domain: c.domain, path: c.path }),
            update: async (next) => {
              const { name, domain, path, secure, httpOnly, sameSite, expires, session } = c;
              await send("Network.setCookie", {
                name, value: next, domain, path, secure, httpOnly, sameSite,
                ...(session || expires < 0 ? {} : { expires }),
              });
              invalidate(id);
            },
          });
          return { ...node, copy: value, label: `${c.name} = ${preview(shown)}` };
        });
    },
  };

  const trustTokens: AppNode = {
    id: "storage/tokens",
    label: "Private state tokens",
    kind: "section",
    load: async () => {
      const id = "storage/tokens";
      const res = await send("Storage.getTrustTokens");
      return (res?.tokens ?? []).map((t: any) => ({
        ...leaf(id, t.issuerOrigin, `${t.issuerOrigin} = ${t.count} token(s)`),
        remove: () => send("Storage.clearTrustTokens", { issuerOrigin: t.issuerOrigin }),
      }));
    },
  };

  const interestGroupsNode = (): AppNode => {
    const id = "storage/interest";
    const events = interestGroups();
    return {
      id,
      label: "Interest groups",
      kind: "section",
      children: events.length
        ? events.map((e, n) => ({
            id: `${id}/${n}`,
            label: `${formatTime((e.accessTime ?? 0) * 1000)} ${e.type} ${e.ownerOrigin} ${e.name ?? ""}`,
            children: objectNodes(`${id}/${n}`, e),
          }))
        : [infoNode(id, "no interest group events recorded yet")],
    };
  };

  const sharedStorage = (): AppNode => {
    const id = "storage/shared";
    return {
      id,
      label: "Shared storage",
      kind: "section",
      load: async () => {
        const origins = new Set(sharedOrigins());
        const own = await getOrigin().catch(() => "");
        if (own) origins.add(own);
        return [...origins].map((ownerOrigin) => {
          const oid = `${id}/${ownerOrigin}`;
          return {
            id: oid,
            label: ownerOrigin,
            remove: () => send("Storage.clearSharedStorageEntries", { ownerOrigin }),
            load: async () => {
              const meta = await sendQuiet("Storage.getSharedStorageMetadata", { ownerOrigin });
              const res = await send("Storage.getSharedStorageEntries", { ownerOrigin });
              const out: AppNode[] = meta?.metadata ? [{ id: `${oid}\0meta`, label: "metadata", children: objectNodes(`${oid}\0meta`, meta.metadata) }] : [];
              for (const e of res?.entries ?? [])
                out.push(keyValueNode(oid, e.key, e.value, { remove: () => send("Storage.deleteSharedStorageEntry", { ownerOrigin, key: e.key }) }));
              return out;
            },
          };
        });
      },
    };
  };

  const cacheStorage: AppNode = {
    id: "storage/cache",
    label: "Cache storage",
    kind: "section",
    load: async () => {
      const id = "storage/cache";
      const securityOrigin = await getOrigin();
      const { caches = [] } = await send("CacheStorage.requestCacheNames", { securityOrigin });
      return caches.map((cache: any) => {
        const cid = `${id}/${cache.cacheName}`;
        return {
          id: cid,
          label: cache.cacheName,
          copy: cache.cacheName,
          remove: () => send("CacheStorage.deleteCache", { cacheId: cache.cacheId }),
          load: async () => {
            const res = await send("CacheStorage.requestEntries", { cacheId: cache.cacheId, skipCount: 0, pageSize: PAGE_SIZE });
            const rows: AppNode[] = (res.cacheDataEntries ?? []).map((e: any) => {
              const eid = `${cid}/${e.requestMethod} ${e.requestURL}`;
              return {
                id: eid,
                label: `${e.responseStatus} ${e.requestMethod} ${e.requestURL}`,
                copy: e.requestURL,
                remove: () => send("CacheStorage.deleteEntry", { cacheId: cache.cacheId, request: e.requestURL }),
                children: [
                  leaf(eid, "type", `type = ${e.responseType}`),
                  leaf(eid, "time", `cached = ${new Date(e.responseTime * 1000).toISOString()}`),
                  ...(e.responseHeaders ?? []).map((h: any) => leaf(eid, `h:${h.name}`, `${h.name} = ${h.value}`, h.value)),
                ],
              };
            });
            if (res.returnCount > rows.length) rows.push(infoNode(cid, `showing ${rows.length} of ${res.returnCount}`));
            return rows;
          },
        };
      });
    },
  };

  const storageBuckets = (): AppNode => {
    const id = "storage/buckets";
    const list = [...buckets().values()];
    return {
      id,
      label: "Storage buckets",
      kind: "section",
      children: list.length
        ? list.map((b) => {
            const bid = `${id}/${b.id}`;
            return {
              id: bid,
              label: b.bucket?.name ?? "default",
              children: objectNodes(bid, {
                storageKey: b.bucket?.storageKey,
                quota: formatBytes(b.quota),
                persistent: b.persistent,
                durability: b.durability,
                expiration: b.expiration ? new Date(b.expiration * 1000).toISOString() : "none",
              }),
              remove: b.bucket?.name
                ? () => send("Storage.deleteStorageBucket", { bucket: b.bucket })
                : undefined,
            };
          })
        : [infoNode(id, "no storage buckets")],
    };
  };

  // ---- Background services ----

  const backForwardCache = (): AppNode => {
    const id = "background/bfcache";
    const entries = bfcache();
    return {
      id,
      label: "Back/forward cache",
      kind: "section",
      children: entries.length
        ? entries.map((e, n) => {
            const eid = `${id}/${n}`;
            const reasons = (e.notRestoredExplanations ?? []) as any[];
            return {
              id: eid,
              label: `${formatTime(e.time)} not restored (${reasons.length} reason(s))`,
              children: reasons.map((r, i) => leaf(eid, String(i), `${r.type}: ${r.reason}${r.context ? ` (${r.context})` : ""}`)),
            };
          })
        : [infoNode(id, "navigate away and back; pages that could not be restored show up here")],
    };
  };

  const backgroundService = (service: BackgroundService, title: string): AppNode => {
    const id = `background/${service}`;
    const events = bgEvents()[service] ?? [];
    const isRecording = !!recording()[service];
    const toggle: AppNode = {
      id: `${id}/record`,
      label: `» ${isRecording ? "stop" : "start"} recording (Enter)`,
      activate: async () => {
        await send("BackgroundService.setRecording", { shouldRecord: !isRecording, service });
        return `${title}: recording ${isRecording ? "stopped" : "started"}`;
      },
    };
    return {
      id,
      label: title,
      kind: "section",
      remove: async () => {
        await send("BackgroundService.clearEvents", { service });
        setBgEvents((prev) => ({ ...prev, [service]: [] }));
      },
      children: [
        toggle,
        ...events.map((e, n) => {
          const eid = `${id}/${n}`;
          return {
            id: eid,
            label: `${formatTime(e.timestamp * 1000)} ${e.eventName}  ${e.origin}`,
            children: [
              leaf(eid, "instance", `instanceId = ${e.instanceId}`),
              leaf(eid, "sw", `serviceWorkerRegistrationId = ${e.serviceWorkerRegistrationId}`),
              ...(e.eventMetadata ?? []).map((m: any) => leaf(eid, `m:${m.key}`, `${m.key} = ${m.value}`, m.value)),
            ],
          };
        }),
      ],
    };
  };

  const bounceTracking: AppNode = {
    id: "background/bounce",
    label: "Bounce tracking mitigations",
    kind: "section",
    children: [
      {
        id: "background/bounce/run",
        label: "» force run (Enter)",
        activate: async () => {
          const res = await send("Storage.runBounceTrackingMitigations");
          const sites = (res?.deletedSites ?? []) as string[];
          return sites.length ? `bounce tracking: deleted state for ${sites.join(", ")}` : "bounce tracking: no sites affected";
        },
      },
    ],
  };

  const speculativeLoads = (): AppNode => {
    const id = "background/preload";
    const rules = [...ruleSets().values()];
    const tries = [...attempts().values()];
    return {
      id,
      label: "Speculative loads",
      kind: "section",
      children: [
        {
          id: `${id}/rules`,
          label: `Rules (${rules.length})`,
          children: rules.map((r) => {
            const rid = `${id}/rules/${r.id}`;
            return {
              id: rid,
              label: r.url ?? (r.backendNodeId ? `<script> #${r.backendNodeId}` : r.id),
              copy: r.sourceText,
              children: [...valueLines(rid, r.sourceText ?? ""), ...(r.errorMessage ? [leaf(rid, "err", `error: ${r.errorMessage}`)] : [])],
            };
          }),
        },
        {
          id: `${id}/attempts`,
          label: `Speculations (${tries.length})`,
          children: tries.map((a) =>
            leaf(`${id}/attempts`, `${a.kind} ${a.url}`, `${a.kind} ${a.status}${a.detail ? ` (${a.detail})` : ""}  ${a.url}`, a.url),
          ),
        },
      ],
    };
  };

  const reportingApi = (): AppNode => {
    const id = "background/reporting";
    const reps = [...reports().values()];
    const eps = [...endpoints()];
    return {
      id,
      label: "Reporting API",
      kind: "section",
      children: [
        {
          id: `${id}/reports`,
          label: `Reports (${reps.length})`,
          children: reps.map((r) => {
            const rid = `${id}/reports/${r.id}`;
            return {
              id: rid,
              label: `${r.status} ${r.type} → ${r.destination}  ${r.initiatorUrl}`,
              copy: json(r.body),
              children: objectNodes(rid, r),
            };
          }),
        },
        {
          id: `${id}/endpoints`,
          label: `Endpoints (${eps.reduce((n, [, e]) => n + e.length, 0)})`,
          children: eps.flatMap(([origin, list]) =>
            list.map((e: any) => leaf(`${id}/endpoints`, `${origin} ${e.groupName}`, `${origin} ${e.groupName} = ${e.url}`, e.url)),
          ),
        },
      ],
    };
  };

  // ---- Frames ----

  const frameNode = (parentId: string, tree: any): AppNode => {
    const f = tree.frame;
    const id = `${parentId}/${f.id}`;
    const byType = new Map<string, any[]>();
    for (const r of tree.resources ?? []) byType.set(r.type, [...(byType.get(r.type) ?? []), r]);
    return {
      id,
      label: f.parentId ? f.name || new URL(f.url, "http://x").pathname || f.id : "top",
      copy: f.url,
      children: [
        leaf(id, "url", `url = ${f.url}`, f.url),
        leaf(id, "origin", `origin = ${f.securityOrigin}`, f.securityOrigin),
        leaf(id, "mime", `mimeType = ${f.mimeType}`),
        ...(f.secureContextType ? [leaf(id, "secure", `secureContext = ${f.secureContextType}`)] : []),
        ...(f.crossOriginIsolatedContextType ? [leaf(id, "coi", `crossOriginIsolated = ${f.crossOriginIsolatedContextType}`)] : []),
        ...[...byType].map(([type, list]) => ({
          id: `${id}\0res:${type}`,
          label: `${type} (${list.length})`,
          children: list.map((r: any) => leaf(`${id}\0res:${type}`, r.url, r.url)),
        })),
        ...(tree.childFrames ?? []).map((c: any) => frameNode(id, c)),
      ],
    };
  };

  const frames: AppNode = {
    id: "frames",
    label: "Frames",
    kind: "group",
    load: async () => {
      const { frameTree } = await send("Page.getResourceTree");
      return [frameNode("frames", frameTree)];
    },
  };

  /** Root nodes; reactive on the live event stores. */
  const roots = (): AppNode[] => [
    { id: "application", label: "Application", kind: "group", children: [manifest, serviceWorkers(), storageUsage] },
    {
      id: "storage",
      label: "Storage",
      kind: "group",
      children: [
        domStorage(true),
        domStorage(false),
        extensionStorage,
        indexedDb,
        cookies,
        trustTokens,
        interestGroupsNode(),
        sharedStorage(),
        cacheStorage,
        storageBuckets(),
      ],
    },
    {
      id: "background",
      label: "Background services",
      kind: "group",
      children: [
        backForwardCache(),
        ...BACKGROUND_SERVICES.slice(0, 2).map(([s, t]) => backgroundService(s, t)),
        bounceTracking,
        ...BACKGROUND_SERVICES.slice(2, 5).map(([s, t]) => backgroundService(s, t)),
        speculativeLoads(),
        backgroundService("pushMessaging", "Push messaging"),
        reportingApi(),
      ],
    },
    frames,
  ];

  return { wire, reset, roots, toggleCookieValues };
}
