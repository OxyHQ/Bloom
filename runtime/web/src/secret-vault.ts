// `SecretVault.bloom`'s store on the web (the standard library's `secret-vault.ts` re-exports it), and in Bun or Node for
// `bloom test`. A module that runs in a worker (`@worker extern module`, `worker-module.ts`) imports it as
// `@oxy.so/bloom-language/dom/secret-vault`: a worker has IndexedDB and WebCrypto too, so a value it opens there (a database's
// storage key) is only ever in the worker's memory, never the page's. In `bloom test` (no IndexedDB) a worker's records are the
// test's, asked for across (`worker-module.ts`).
//
// Each vault has one AES-256-GCM `CryptoKey`, generated with `extractable: false` and kept by structured clone, never
// exported: its bytes never reach script or disk in the clear. It seals each value with a fresh 12-byte IV and additional
// data that binds the vault's name and the key's (a sealed value moved to another key does not open). The browser keeps the
// keys and the sealed values in IndexedDB (database `bloom.secret-vault`); nothing goes to `localStorage` or
// `sessionStorage`. Where there is no IndexedDB (Bun, Node, a test) they are kept in memory (`MemorySealedRecords`), whose
// records a test can read to see that only sealed bytes would reach a disk. Without WebCrypto (a page over plain `http`)
// every call answers `UNAVAILABLE`.
//
// This stops export and reading the browser's files from disk; it does not stop a malicious script of the same origin,
// which can call the vault as the app does.

/** The status codes `SecretVault.bloom` reads (`vaultFailure`). */
export const OK = 0;
export const ABSENT = 1;
export const UNAVAILABLE = 2;
export const UNREADABLE = 3;
export const FAILED = 4;

/** What reaches the store for one value: its IV and the AES-GCM ciphertext with its tag. Never the plaintext. */
export interface SealedRecord {
  /** The format: 1 is AES-256-GCM, a 12-byte IV, a 128-bit tag, `additionalData(vault, key)`. */
  readonly v: 1;
  readonly iv: Uint8Array<ArrayBuffer>;
  readonly data: Uint8Array<ArrayBuffer>;
}

/**
 * Where the wrapping keys and the sealed values are kept: IndexedDB in a browser, memory elsewhere. A key is only ever
 * stored as the `CryptoKey` object itself (structured clone keeps it non-extractable).
 */
export interface SealedRecords {
  /** The vault's wrapping key, or `undefined`. */
  wrappingKey(vault: string): Promise<CryptoKey | undefined>;
  /** Keeps `key` as the vault's wrapping key unless one is kept already, atomically: the one kept after the call. */
  keepWrappingKey(vault: string, key: CryptoKey): Promise<CryptoKey>;
  get(vault: string, name: string): Promise<SealedRecord | undefined>;
  put(vault: string, name: string, record: SealedRecord): Promise<void>;
  delete(vault: string, name: string): Promise<void>;
  /** The vault's keys, in order. */
  keys(vault: string): Promise<string[]>;
  /** Removes the vault's values and its wrapping key. */
  wipe(vault: string): Promise<void>;
  /** The `IsolatedKey` named `name` (`isolated-key.ts`), or `undefined`. Never a vault's wrapping key. */
  isolatedKey(name: string): Promise<CryptoKey | undefined>;
  /** Keeps `key` as the `IsolatedKey` `name` unless one is kept already, atomically: the one kept after the call. */
  keepIsolatedKey(name: string, key: CryptoKey): Promise<CryptoKey>;
  /** Removes the `IsolatedKey` `name`: what it sealed can never be opened again. */
  dropIsolatedKey(name: string): Promise<void>;
}

/** The records in memory: Bun, Node and tests. `vaults` and `wrappingKeys` are what a disk would hold. */
export class MemorySealedRecords implements SealedRecords {
  readonly vaults = new Map<string, Map<string, SealedRecord>>();
  readonly wrappingKeys = new Map<string, CryptoKey>();
  readonly isolatedKeys = new Map<string, CryptoKey>();

  async wrappingKey(vault: string): Promise<CryptoKey | undefined> {
    return this.wrappingKeys.get(vault);
  }

  async keepWrappingKey(vault: string, key: CryptoKey): Promise<CryptoKey> {
    const kept = this.wrappingKeys.get(vault);
    if (kept) return kept;
    this.wrappingKeys.set(vault, key);
    return key;
  }

  async get(vault: string, name: string): Promise<SealedRecord | undefined> {
    return this.vaults.get(vault)?.get(name);
  }

  async put(vault: string, name: string, record: SealedRecord): Promise<void> {
    let values = this.vaults.get(vault);
    if (!values) {
      values = new Map();
      this.vaults.set(vault, values);
    }
    values.set(name, record);
  }

  async delete(vault: string, name: string): Promise<void> {
    this.vaults.get(vault)?.delete(name);
  }

  async keys(vault: string): Promise<string[]> {
    return [...(this.vaults.get(vault)?.keys() ?? [])].sort();
  }

  async wipe(vault: string): Promise<void> {
    this.vaults.delete(vault);
    this.wrappingKeys.delete(vault);
  }

  async isolatedKey(name: string): Promise<CryptoKey | undefined> {
    return this.isolatedKeys.get(name);
  }

  async keepIsolatedKey(name: string, key: CryptoKey): Promise<CryptoKey> {
    const kept = this.isolatedKeys.get(name);
    if (kept) return kept;
    this.isolatedKeys.set(name, key);
    return key;
  }

  async dropIsolatedKey(name: string): Promise<void> {
    this.isolatedKeys.delete(name);
  }
}

const DATABASE = 'bloom.secret-vault';
const KEYS = 'keys';
const VALUES = 'values';

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
    tx.onerror = () => reject(tx.error);
  });
}

/**
 * The records in IndexedDB: the store `keys` holds each vault's `CryptoKey` under the vault's name and each `IsolatedKey`
 * under `['isolated-key', name]` (an array key, never equal to a vault's name), the store `values` each sealed value under
 * `[vault, key]`.
 */
export class IndexedDBSealedRecords implements SealedRecords {
  private opened: Promise<IDBDatabase> | undefined;

  private readonly factory: IDBFactory;

  constructor(factory: IDBFactory) {
    this.factory = factory;
  }

  private db(): Promise<IDBDatabase> {
    if (!this.opened) {
      const open = this.factory.open(DATABASE, 1);
      open.onupgradeneeded = () => {
        const db = open.result;
        if (!db.objectStoreNames.contains(KEYS)) db.createObjectStore(KEYS);
        if (!db.objectStoreNames.contains(VALUES)) db.createObjectStore(VALUES);
      };
      this.opened = request(open).then((db) => {
        // Another tab upgrading the database: close, the next call opens it again.
        db.onversionchange = () => {
          db.close();
          this.opened = undefined;
        };
        return db;
      });
      this.opened.catch(() => {
        this.opened = undefined;
      });
    }
    return this.opened;
  }

  /** Every `[vault, key]` of `vault`: arrays sort after strings, so `[vault, []]` is above each of its string keys. */
  private static range(vault: string): IDBKeyRange {
    return IDBKeyRange.bound([vault], [vault, []]);
  }

  async wrappingKey(vault: string): Promise<CryptoKey | undefined> {
    const db = await this.db();
    return (await request(db.transaction(KEYS, 'readonly').objectStore(KEYS).get(vault))) as
      | CryptoKey
      | undefined;
  }

  async keepWrappingKey(vault: string, key: CryptoKey): Promise<CryptoKey> {
    const db = await this.db();
    const tx = db.transaction(KEYS, 'readwrite');
    const store = tx.objectStore(KEYS);
    const kept = (await request(store.get(vault))) as CryptoKey | undefined;
    if (!kept) store.add(key, vault);
    await done(tx);
    return kept ?? key;
  }

  async get(vault: string, name: string): Promise<SealedRecord | undefined> {
    const db = await this.db();
    return (await request(
      db.transaction(VALUES, 'readonly').objectStore(VALUES).get([vault, name]),
    )) as SealedRecord | undefined;
  }

  async put(vault: string, name: string, record: SealedRecord): Promise<void> {
    const db = await this.db();
    const tx = db.transaction(VALUES, 'readwrite');
    tx.objectStore(VALUES).put(record, [vault, name]);
    await done(tx);
  }

  async delete(vault: string, name: string): Promise<void> {
    const db = await this.db();
    const tx = db.transaction(VALUES, 'readwrite');
    tx.objectStore(VALUES).delete([vault, name]);
    await done(tx);
  }

  async keys(vault: string): Promise<string[]> {
    const db = await this.db();
    const found = await request(
      db
        .transaction(VALUES, 'readonly')
        .objectStore(VALUES)
        .getAllKeys(IndexedDBSealedRecords.range(vault)),
    );
    return found.map((k) => String((k as unknown[])[1])).sort();
  }

  async wipe(vault: string): Promise<void> {
    const db = await this.db();
    const tx = db.transaction([KEYS, VALUES], 'readwrite');
    tx.objectStore(VALUES).delete(IndexedDBSealedRecords.range(vault));
    tx.objectStore(KEYS).delete(vault);
    await done(tx);
  }

  async isolatedKey(name: string): Promise<CryptoKey | undefined> {
    const db = await this.db();
    return (await request(
      db.transaction(KEYS, 'readonly').objectStore(KEYS).get(['isolated-key', name]),
    )) as CryptoKey | undefined;
  }

  async keepIsolatedKey(name: string, key: CryptoKey): Promise<CryptoKey> {
    const db = await this.db();
    const tx = db.transaction(KEYS, 'readwrite');
    const store = tx.objectStore(KEYS);
    const kept = (await request(store.get(['isolated-key', name]))) as CryptoKey | undefined;
    if (!kept) store.add(key, ['isolated-key', name]);
    await done(tx);
    return kept ?? key;
  }

  async dropIsolatedKey(name: string): Promise<void> {
    const db = await this.db();
    const tx = db.transaction(KEYS, 'readwrite');
    tx.objectStore(KEYS).delete(['isolated-key', name]);
    await done(tx);
  }
}

let installed: SealedRecords | undefined;

/** The records the vaults use: IndexedDB where the platform has it, memory elsewhere (or what a test installed). */
export function secretVaultRecords(): SealedRecords {
  if (!installed) {
    const factory = (globalThis as { indexedDB?: IDBFactory }).indexedDB;
    installed = factory ? new IndexedDBSealedRecords(factory) : new MemorySealedRecords();
  }
  return installed;
}

/** Installs `records` (a test's), or drops the installed ones with `undefined`. Forgets the wraps under way. */
export function installSecretVaultRecords(records: SealedRecords | undefined): void {
  installed = records;
  making.clear();
  persistAsked = false;
}

function subtle(): SubtleCrypto | undefined {
  return (globalThis as { crypto?: Crypto }).crypto?.subtle;
}

/** What binds a sealed value to its place: the format, the vault's name and the key's, unambiguous for any names. Its encoder is made
 * at the call: the DOM runtime's entry re-exports this module, and a page (or a test's jsdom) that never opens a vault needs none. */
export function additionalData(vault: string, name: string): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(JSON.stringify(['bloom.secret-vault.v1', vault, name]));
}

/**
 * The wraps under way by vault, so two first `put`s at once make one key. A key is read from the records on every call, never
 * kept between calls: another tab's `wipe` drops it, and a value sealed afterwards under a remembered key could never be opened.
 */
const making = new Map<string, Promise<CryptoKey>>();

async function wrappingKeyFor(
  crypto: SubtleCrypto,
  vault: string,
  create: boolean,
): Promise<CryptoKey | undefined> {
  const records = secretVaultRecords();
  if (!create) return records.wrappingKey(vault);
  let pending = making.get(vault);
  if (!pending) {
    pending = (async () => {
      const kept = await records.wrappingKey(vault);
      if (kept) return kept;
      const made = (await crypto.generateKey({ name: 'AES-GCM', length: 256 }, false, [
        'encrypt',
        'decrypt',
      ])) as CryptoKey;
      // Another tab may have made one meanwhile: the one kept wins.
      return records.keepWrappingKey(vault, made);
    })().finally(() => making.delete(vault));
    making.set(vault, pending);
  }
  return pending;
}

let persistAsked = false;

/** Asks the browser, once per page, to keep the site's storage under pressure (a vault's key lost is its values lost). */
export function askPersistence(): void {
  if (persistAsked) return;
  persistAsked = true;
  const storage = (globalThis as { navigator?: { storage?: { persist?: () => Promise<boolean> } } })
    .navigator?.storage;
  storage?.persist?.().catch(() => {});
}

function toBytes(values: readonly number[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(values.length);
  values.forEach((value, i) => {
    out[i] = value & 0xff;
  });
  return out;
}

export async function secretVaultPut(
  vault: string,
  name: string,
  bytes: readonly number[],
  _policy: string,
): Promise<number> {
  const crypto = subtle();
  if (!crypto) return UNAVAILABLE;
  try {
    askPersistence();
    const key = await wrappingKeyFor(crypto, vault, true);
    if (!key) return FAILED;
    const iv = (globalThis as { crypto: Crypto }).crypto.getRandomValues(new Uint8Array(12));
    const plain = toBytes(bytes);
    let data: ArrayBuffer;
    try {
      data = await crypto.encrypt(
        { name: 'AES-GCM', iv, additionalData: additionalData(vault, name), tagLength: 128 },
        key,
        plain,
      );
    } finally {
      plain.fill(0);
    }
    await secretVaultRecords().put(vault, name, { v: 1, iv, data: new Uint8Array(data) });
    return OK;
  } catch (error) {
    return failureOf(error);
  }
}

export async function secretVaultGet(vault: string, name: string): Promise<number[]> {
  const crypto = subtle();
  if (!crypto) return [UNAVAILABLE];
  try {
    const record = await secretVaultRecords().get(vault, name);
    if (!record) return [ABSENT];
    const key = await wrappingKeyFor(crypto, vault, false);
    if (!key || record.v !== 1) return [UNREADABLE];
    let plain: ArrayBuffer;
    try {
      plain = await crypto.decrypt(
        {
          name: 'AES-GCM',
          iv: record.iv,
          additionalData: additionalData(vault, name),
          tagLength: 128,
        },
        key,
        record.data,
      );
    } catch {
      // The tag does not match: another key sealed it, or the record was altered.
      return [UNREADABLE];
    }
    const view = new Uint8Array(plain);
    const out: number[] = [OK];
    for (const byte of view) out.push(byte);
    view.fill(0);
    return out;
  } catch (error) {
    return [failureOf(error)];
  }
}

export async function secretVaultDelete(vault: string, name: string): Promise<number> {
  if (!subtle()) return UNAVAILABLE;
  try {
    await secretVaultRecords().delete(vault, name);
    return OK;
  } catch (error) {
    return failureOf(error);
  }
}

export async function secretVaultWipe(vault: string): Promise<number> {
  if (!subtle()) return UNAVAILABLE;
  try {
    await secretVaultRecords().wipe(vault);
    return OK;
  } catch (error) {
    return failureOf(error);
  }
}

export async function secretVaultKeys(vault: string): Promise<string[]> {
  if (!subtle()) return [String(UNAVAILABLE)];
  try {
    return [String(OK), ...(await secretVaultRecords().keys(vault))];
  } catch (error) {
    return [String(failureOf(error))];
  }
}

/** A browser that will not open IndexedDB for the page (a private window of some browsers, a sandboxed frame) is `UNAVAILABLE`. */
export function failureOf(error: unknown): number {
  const name = (error as { name?: string } | null)?.name;
  if (name === 'SecurityError' || name === 'InvalidStateError' || name === 'NotSupportedError')
    return UNAVAILABLE;
  return FAILED;
}
