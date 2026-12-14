// The standard library's stores (`Storage.bloom`'s `extern module "./stores"`): where a store's
// strings live, the web's `localStorage`, memory, or on Android and iOS the native modules.
// Apart from `runtime.ts`, so a library that keeps no store never reaches them. Not
// `storage.ts`: a case-blind file system (macOS, Windows) reads that as `Storage.ts`.

// The native store modules: none on the web (`native-storage.ts`), where the values live in `localStorage`.
import { nativeStorageModule } from './native-storage';

// ---- storage ------------------------------------------------------------------

/** Where a store's strings live: `kv` (`KeyValueStore`), `secure` (`SecureStore`), `file` (`FileStore`), `raw` (`RawLocalStorage`). */
export type StorageBackend = {
  get(name: string, key: string): string | undefined;
  set(name: string, key: string, value: string | undefined): void;
  keys(name: string): readonly string[];
};

/** The backends that are a `localStorage` of the page, by the storage they keep their keys in and their prefix there. */
const webBacked = new WeakMap<StorageBackend, { storage: Storage; prefix: string }>();

function webStorage(prefix: string): StorageBackend | undefined {
  const ls = (globalThis as { localStorage?: Storage }).localStorage;
  if (!ls) return undefined;
  const full = (name: string, key: string) => `${prefix}:${name}:${key}`;
  const made: StorageBackend = {
    get: (name, key) => ls.getItem(full(name, key)) ?? undefined,
    set: (name, key, value) =>
      value === undefined ? ls.removeItem(full(name, key)) : ls.setItem(full(name, key), value),
    keys: (name) => {
      const start = `${prefix}:${name}:`;
      const out: string[] = [];
      for (let i = 0; i < ls.length; i++) {
        const k = ls.key(i);
        if (k?.startsWith(start)) out.push(k.slice(start.length));
      }
      return out;
    },
  };
  webBacked.set(made, { storage: ls, prefix });
  return made;
}

/**
 * `session` (`SessionStore`): the tab's `sessionStorage`, under `bloom.session:<name>:<key>`. Reaching it can throw (a
 * sandboxed frame's `SecurityError`), and so can a write (the quota): then the value stays in memory for the page's life.
 */
function sessionWebStorage(): StorageBackend | undefined {
  let ss: Storage | undefined;
  try {
    ss = (globalThis as { sessionStorage?: Storage }).sessionStorage;
  } catch {
    return undefined;
  }
  if (!ss) return undefined;
  const store = ss;
  const full = (name: string, key: string) => `bloom.session:${name}:${key}`;
  const kept = memoryStorage();
  const missing = new Set<string>();
  return {
    get: (name, key) => {
      const at = full(name, key);
      if (missing.has(at)) return kept.get(name, key);
      try {
        return store.getItem(at) ?? undefined;
      } catch {
        return kept.get(name, key);
      }
    },
    set: (name, key, value) => {
      const at = full(name, key);
      try {
        if (value === undefined) store.removeItem(at);
        else store.setItem(at, value);
        missing.delete(at);
        kept.set(name, key, undefined);
      } catch {
        missing.add(at);
        kept.set(name, key, value);
      }
    },
    keys: (name) => {
      const start = `bloom.session:${name}:`;
      const out = new Set<string>(kept.keys(name));
      try {
        for (let i = 0; i < store.length; i++) {
          const k = store.key(i);
          if (k?.startsWith(start)) out.add(k.slice(start.length));
        }
      } catch {}
      return [...out];
    },
  };
}

function memoryStorage(): StorageBackend {
  const data = new Map<string, Map<string, string>>();
  const of = (name: string) => {
    let m = data.get(name);
    if (!m) {
      m = new Map();
      data.set(name, m);
    }
    return m;
  };
  return {
    get: (name, key) => of(name).get(key),
    set: (name, key, value) =>
      value === undefined ? of(name).delete(key) : of(name).set(key, value),
    keys: (name) => [...of(name).keys()],
  };
}

// ---- native store backends ---------------------------------------------------
//
// On Android and iOS the stores persist through Bloom's native module, `BloomStorage`
// (`Storage.bloom`'s `extern native` interface, reached through its generated bridge):
// `kv` in SQLite, `secure` in the keystore/keychain, `file` in the app's files. A build
// with `--with-expo` has no Bloom native modules; there they persist through the Expo
// modules that build lists (below), which this file alone names and the generated build
// resolves to nothing on the web. Every call is synchronous, as the stores' interface is.

declare const require: (id: string) => unknown;

type SQLiteDatabase = {
  execSync(source: string): void;
  runSync(source: string, params: readonly (string | null)[]): unknown;
  getFirstSync<T>(source: string, params: readonly string[]): T | null;
  getAllSync<T>(source: string, params: readonly string[]): T[];
};
type SecureStoreModule = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  deleteItemAsync(key: string): Promise<void>;
};
type FsEntry = { exists: boolean; name: string; uri: string };
type FsFile = FsEntry & {
  textSync(): string;
  writeSync(text: string): void;
  create(options?: { intermediates?: boolean; overwrite?: boolean }): void;
  delete(): void;
};
type FsDirectory = FsEntry & {
  list(): FsEntry[];
  create(options?: { intermediates?: boolean; idempotent?: boolean }): void;
};
type FileSystemModule = {
  File: new (...parts: (string | FsDirectory)[]) => FsFile;
  Directory: new (...parts: (string | FsDirectory)[]) => FsDirectory;
  Paths: { document: FsDirectory };
};

/** The app runs on React Native (Android, iOS), not in a browser or Node. */
function onNative(): boolean {
  return (globalThis as { navigator?: { product?: string } }).navigator?.product === 'ReactNative';
}

/** `kv`: one SQLite table, `(name, key) → value`. */
export function sqliteStorage(db: SQLiteDatabase): StorageBackend {
  db.execSync(
    'CREATE TABLE IF NOT EXISTS bloom_kv (name TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY (name, key))',
  );
  return {
    get: (name, key) =>
      db.getFirstSync<{ value: string }>('SELECT value FROM bloom_kv WHERE name = ? AND key = ?', [
        name,
        key,
      ])?.value ?? undefined,
    set: (name, key, value) => {
      if (value === undefined)
        db.runSync('DELETE FROM bloom_kv WHERE name = ? AND key = ?', [name, key]);
      else
        db.runSync('INSERT OR REPLACE INTO bloom_kv (name, key, value) VALUES (?, ?, ?)', [
          name,
          key,
          value,
        ]);
    },
    keys: (name) =>
      db
        .getAllSync<{ key: string }>('SELECT key FROM bloom_kv WHERE name = ? ORDER BY key', [name])
        .map((r) => r.key),
  };
}

/** A name or key as the keystore accepts it (`[A-Za-z0-9._-]`): its UTF-8 bytes in hex. */
function hex(s: string): string {
  let out = '';
  for (const byte of new TextEncoder().encode(s)) out += byte.toString(16).padStart(2, '0');
  return out;
}

/**
 * `secure`: each secret under `bloom.<name>.<key>` (hex), and each store's key list under
 * `bloom.<name>`. The keystore can only delete asynchronously, so a key leaves the list
 * first (synchronously): a removed secret is gone at once, and across a restart.
 */
export function secureStorage(store: SecureStoreModule): StorageBackend {
  const lists = new Map<string, string[]>();
  const listOf = (name: string): string[] => {
    let list = lists.get(name);
    if (!list) {
      const text = store.getItem(`bloom.${hex(name)}`);
      try {
        list = text ? (JSON.parse(text) as string[]) : [];
      } catch {
        list = [];
      }
      lists.set(name, list);
    }
    return list;
  };
  const saveList = (name: string, list: string[]) => {
    lists.set(name, list);
    store.setItem(`bloom.${hex(name)}`, JSON.stringify(list));
  };
  const slot = (name: string, key: string) => `bloom.${hex(name)}.${hex(key)}`;
  // A slot's delete still pending, and the value set over it since: a secret removed and set
  // again at once is written again once the delete lands (which would erase it), and read from
  // here until then.
  const deleting = new Map<string, Promise<void>>();
  const replaced = new Map<string, string>();
  return {
    get: (name, key) => {
      if (!listOf(name).includes(key)) return undefined;
      const at = slot(name, key);
      return replaced.get(at) ?? store.getItem(at) ?? undefined;
    },
    set: (name, key, value) => {
      const list = listOf(name);
      const at = slot(name, key);
      if (value === undefined) {
        if (!list.includes(key)) return;
        saveList(
          name,
          list.filter((k) => k !== key),
        );
        replaced.delete(at);
        const done: Promise<void> = store
          .deleteItemAsync(at)
          .catch(() => {})
          .then(() => {
            if (deleting.get(at) !== done) return;
            deleting.delete(at);
            const again = replaced.get(at);
            replaced.delete(at);
            if (again !== undefined) store.setItem(at, again);
          });
        deleting.set(at, done);
        return;
      }
      store.setItem(at, value);
      if (deleting.has(at)) replaced.set(at, value);
      if (!list.includes(key)) saveList(name, [...list, key]);
    },
    keys: (name) => [...listOf(name)],
  };
}

/** `file`: each store a directory of the app's documents, each path one file (its name percent-encoded). */
export function fileStorage(fs: FileSystemModule): StorageBackend {
  const dirOf = (name: string) =>
    new fs.Directory(fs.Paths.document, 'bloom', encodeURIComponent(name));
  const fileOf = (name: string, path: string) => new fs.File(dirOf(name), encodeURIComponent(path));
  return {
    get: (name, path) => {
      const file = fileOf(name, path);
      return file.exists ? file.textSync() : undefined;
    },
    set: (name, path, value) => {
      const file = fileOf(name, path);
      if (value === undefined) {
        if (file.exists) file.delete();
        return;
      }
      if (!file.exists) file.create({ intermediates: true });
      file.writeSync(value);
    },
    keys: (name) => {
      const dir = dirOf(name);
      return dir.exists ? dir.list().map((entry) => decodeURIComponent(entry.name)) : [];
    },
  };
}

/** The native backend of `kind`, or `undefined` off native or when its module is missing. */
function nativeStorage(kind: string): StorageBackend | undefined {
  if (!onNative()) return undefined;
  try {
    const module = nativeStorageModule(kind);
    if (module === undefined) return undefined;
    switch (kind) {
      case 'kv':
        return sqliteStorage(
          (module as { openDatabaseSync(name: string): SQLiteDatabase }).openDatabaseSync(
            'bloom-kv.db',
          ),
        );
      case 'secure':
        return secureStorage(module as SecureStoreModule);
      case 'file':
        return fileStorage(module as FileSystemModule);
    }
  } catch (error) {
    console.warn(`Bloom: the ${kind} store keeps its values in memory only (${String(error)})`);
  }
  return undefined;
}

const backends: Record<string, StorageBackend> = {};

/**
 * Installs the backend of `kind` (a test's, an app's own). By default the web keeps values
 * in `localStorage`, Android and iOS in SQLite, the keystore and the app's documents, and
 * tests in memory.
 */
export function setStorageBackend(kind: string, backend: StorageBackend): void {
  backends[kind] = backend;
}

/**
 * `raw` (`RawLocalStorage`): `localStorage` under each key exactly as given, the store's name
 * ignored, so a key is shared with the origin's other code. Reaching `localStorage` can throw (a
 * sandboxed frame's `SecurityError`), and so can a write (the quota): then the value stays in memory.
 */
function rawWebStorage(): StorageBackend | undefined {
  let ls: Storage | undefined;
  try {
    ls = (globalThis as { localStorage?: Storage }).localStorage;
  } catch {
    return undefined;
  }
  if (!ls) return undefined;
  const store = ls;
  const kept = new Map<string, string | undefined>();
  return {
    get: (_name, key) => {
      if (kept.has(key)) return kept.get(key);
      try {
        return store.getItem(key) ?? undefined;
      } catch {
        return undefined;
      }
    },
    set: (_name, key, value) => {
      try {
        if (value === undefined) store.removeItem(key);
        else store.setItem(key, value);
        kept.delete(key);
      } catch {
        kept.set(key, value);
      }
    },
    keys: () => {
      const out: string[] = [];
      try {
        for (let i = 0; i < store.length; i++) {
          const k = store.key(i);
          if (k !== null) out.push(k);
        }
      } catch {}
      return out;
    },
  };
}

function backend(kind: string): StorageBackend {
  let found = backends[kind];
  if (!found) {
    // Off the web `raw` is the key-value store under the name it is given (`bloom.raw`).
    // `session` is the tab's on the web and memory elsewhere: no native module keeps it.
    found =
      kind === 'raw'
        ? (rawWebStorage() ?? backend('kv'))
        : kind === 'session'
          ? (sessionWebStorage() ?? memoryStorage())
          : (webStorage(`bloom.${kind}`) ?? nativeStorage(kind) ?? memoryStorage());
    backends[kind] = found;
  }
  return found;
}

export function storageGet(kind: string, name: string, key: string): string | undefined {
  return backend(kind).get(name, key);
}

export function storageSet(
  kind: string,
  name: string,
  key: string,
  value: string | undefined,
): void {
  backend(kind).set(name, key, value);
}

/**
 * `KeyValueStore.onExternalChange`: `action` told the value at `key` each time another tab of the origin writes it, from the browser's
 * `storage` event (which a tab never gets for its own writes; a `clear()` elsewhere is told as the value now there). Only a store kept in
 * the page's `localStorage` has other tabs: one in memory or an app's own backend is told nothing. Returns the call that stops it.
 */
export function storageObserve(
  kind: string,
  name: string,
  key: string,
  action: (value: string | undefined) => unknown,
): () => void {
  const web = webBacked.get(backend(kind));
  const target = globalThis as {
    addEventListener?: Window['addEventListener'];
    removeEventListener?: Window['removeEventListener'];
  };
  if (!web || typeof target.addEventListener !== 'function') return () => {};
  const at = `${web.prefix}:${name}:${key}`;
  const listener = (event: StorageEvent) => {
    if (event.storageArea !== null && event.storageArea !== web.storage) return;
    if (event.key === at) void action(event.newValue ?? undefined);
    else if (event.key === null) void action(web.storage.getItem(at) ?? undefined);
  };
  target.addEventListener('storage', listener);
  return () => target.removeEventListener?.('storage', listener);
}

export function storageKeys(kind: string, name: string): readonly string[] {
  return backend(kind).keys(name);
}

const nativeKinds: Record<string, boolean> = {};

/**
 * `kind` is kept by the native module: on Android or iOS, in a build that links it (a
 * `bloom build` without `--with-expo`), and with no backend installed for it
 * (`setStorageBackend`, a test's or an app's own, wins).
 */
export function storageIsNative(kind: string): boolean {
  if (kind in backends || kind === 'session') return false;
  let native = nativeKinds[kind];
  if (native === undefined) {
    native = false;
    if (onNative()) {
      try {
        native = (
          require('./NativeBloomStorageBridge') as { isAvailable(): boolean }
        ).isAvailable();
      } catch {
        native = false;
      }
    }
    nativeKinds[kind] = native;
  }
  return native;
}
