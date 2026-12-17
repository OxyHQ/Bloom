// `IsolatedKey.bloom`'s store on the web (the standard library's `isolated-key.ts` re-exports it), and what a module that runs in a
// worker (`@worker extern module`, `worker-module.ts`) imports as `@oxy.so/bloom-language/dom/isolated-key` to seal what it holds
// (a wasm engine's state) without it ever reaching the page.
//
// An `IsolatedKey` is one AES-256-GCM `CryptoKey`, generated (or imported) with `extractable: false` and kept in IndexedDB as the
// `CryptoKey` object itself (structured clone keeps it non-extractable): its bytes never reach script, the page or the disk in the
// clear, and `crypto.subtle.exportKey` refuses it. It is kept beside the `SecretVault` wrapping keys (database
// `bloom.secret-vault`, store `keys`, under `['isolated-key', name]`), through the same records (`secret-vault.ts`): in memory where
// there is no IndexedDB, and in a `bloom test` worker the test's own, asked for across.
//
// A sealed value is `[1, IV (12 bytes), ciphertext and its 16-byte tag]`, with a fresh IV each time and additional data that binds
// the key's name and the caller's context: a value moved to another key or context, or altered, does not open (`wrongKey`).
//
// Two layers: the status-code calls the standard library's Bloom binding makes (`isolatedKeySeal` … answer `[code, bytes…]`, as
// `SecretVault`'s do), and the typed calls a worker's module makes (`sealWithIsolatedKey` …), which take and give `Uint8Array`s and
// throw an `IsolatedKeyError` case by its name (`'wrongKey'`), which crosses the worker as itself so the page's
// `catch IsolatedKeyError.wrongKey` matches it.
//
// Like a vault, this stops export and reading the browser's files from disk; it does not stop a malicious script of the same
// origin, which can open IndexedDB and use the key (never read it) as the app does.

import { askPersistence, failureOf, secretVaultRecords } from './secret-vault';

/** The status codes `IsolatedKey.bloom` reads (`isolatedKeyFailure`). */
export const OK = 0;
export const ABSENT = 1;
export const UNAVAILABLE = 2;
export const WRONG_KEY = 3;
export const FAILED = 4;
export const EXISTS = 5;
export const INVALID_VALUE = 6;

/** `IsolatedKeyError`'s cases as a worker's module throws them: a fieldless Bloom enum's value is its case's name. */
export type IsolatedKeyFailure =
  'unavailable' | 'absent' | 'wrongKey' | 'exists' | 'invalidValue' | 'failed';

const FAILURES: Record<number, IsolatedKeyFailure> = {
  [ABSENT]: 'absent',
  [UNAVAILABLE]: 'unavailable',
  [WRONG_KEY]: 'wrongKey',
  [FAILED]: 'failed',
  [EXISTS]: 'exists',
  [INVALID_VALUE]: 'invalidValue',
};

/** A failure's code, thrown inside this module and answered as a code or a case. */
class Failure {
  readonly code: number;
  constructor(code: number) {
    this.code = code;
  }
}

const VERSION = 1;
const IV_BYTES = 12;
const TAG_BYTES = 16;
/** The size of an imported key's bytes: AES-256. */
const KEY_BYTES = 32;

function subtle(): SubtleCrypto {
  const crypto = (globalThis as { crypto?: Crypto }).crypto?.subtle;
  if (!crypto) throw new Failure(UNAVAILABLE);
  return crypto;
}

/** What binds a sealed value to its key and context, unambiguous for any names. */
export function isolatedKeyAdditionalData(name: string, context: string): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(JSON.stringify(['bloom.isolated-key.v1', name, context]));
}

/** The kept key `name`, or `ABSENT`. */
async function keyOf(name: string): Promise<CryptoKey> {
  const key = await secretVaultRecords().isolatedKey(name);
  if (!key) throw new Failure(ABSENT);
  return key;
}

/** Runs `work`, answering what it throws as a `Failure` (a browser refusing IndexedDB is `UNAVAILABLE`). */
async function guarded<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof Failure) throw error;
    throw new Failure(failureOf(error));
  }
}

async function has(name: string): Promise<boolean> {
  return guarded(async () => {
    subtle();
    return (await secretVaultRecords().isolatedKey(name)) !== undefined;
  });
}

async function create(name: string): Promise<void> {
  await guarded(async () => {
    const crypto = subtle();
    if (await secretVaultRecords().isolatedKey(name)) return;
    askPersistence();
    const made = (await crypto.generateKey({ name: 'AES-GCM', length: 256 }, false, [
      'encrypt',
      'decrypt',
    ])) as CryptoKey;
    // Another tab or worker may have made one meanwhile: the one kept wins.
    await secretVaultRecords().keepIsolatedKey(name, made);
  });
}

async function importKey(name: string, bytes: Uint8Array<ArrayBuffer>): Promise<void> {
  await guarded(async () => {
    const crypto = subtle();
    if (bytes.length !== KEY_BYTES) throw new Failure(INVALID_VALUE);
    if (await secretVaultRecords().isolatedKey(name)) throw new Failure(EXISTS);
    askPersistence();
    const imported = await crypto.importKey('raw', bytes, { name: 'AES-GCM' }, false, [
      'encrypt',
      'decrypt',
    ]);
    const kept = await secretVaultRecords().keepIsolatedKey(name, imported);
    if (kept !== imported) throw new Failure(EXISTS);
  });
}

async function seal(
  name: string,
  plain: Uint8Array<ArrayBuffer>,
  context: string,
): Promise<Uint8Array<ArrayBuffer>> {
  return guarded(async () => {
    const crypto = subtle();
    const key = await keyOf(name);
    const iv = (globalThis as { crypto: Crypto }).crypto.getRandomValues(new Uint8Array(IV_BYTES));
    const data = new Uint8Array(
      await crypto.encrypt(
        {
          name: 'AES-GCM',
          iv,
          additionalData: isolatedKeyAdditionalData(name, context),
          tagLength: 128,
        },
        key,
        plain,
      ),
    );
    const out = new Uint8Array(1 + IV_BYTES + data.length);
    out[0] = VERSION;
    out.set(iv, 1);
    out.set(data, 1 + IV_BYTES);
    return out;
  });
}

async function open(
  name: string,
  sealed: Uint8Array<ArrayBuffer>,
  context: string,
): Promise<Uint8Array<ArrayBuffer>> {
  return guarded(async () => {
    const crypto = subtle();
    const key = await keyOf(name);
    if (sealed.length < 1 + IV_BYTES + TAG_BYTES || sealed[0] !== VERSION)
      throw new Failure(WRONG_KEY);
    try {
      return new Uint8Array(
        await crypto.decrypt(
          {
            name: 'AES-GCM',
            iv: sealed.slice(1, 1 + IV_BYTES),
            additionalData: isolatedKeyAdditionalData(name, context),
            tagLength: 128,
          },
          key,
          sealed.slice(1 + IV_BYTES),
        ),
      );
    } catch {
      // The tag does not match: another key or context sealed it, or it was altered.
      throw new Failure(WRONG_KEY);
    }
  });
}

async function remove(name: string): Promise<void> {
  await guarded(async () => {
    subtle();
    await secretVaultRecords().dropIsolatedKey(name);
  });
}

/** The case a failure is (what a worker's module throws). */
function caseOf(error: unknown): IsolatedKeyFailure {
  return FAILURES[error instanceof Failure ? error.code : FAILED] ?? 'failed';
}

/** The code a failure is (what the standard library's binding answers). */
function codeOf(error: unknown): number {
  return error instanceof Failure ? error.code : FAILED;
}

function toBytes(values: readonly number[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(values.length);
  values.forEach((value, i) => {
    out[i] = value & 0xff;
  });
  return out;
}

function withCode(bytes: Uint8Array): number[] {
  const out: number[] = [OK];
  for (const byte of bytes) out.push(byte);
  return out;
}

// The typed calls, for a worker's module: `Uint8Array`s in and out, an `IsolatedKeyError` case thrown by its name.

/** Whether the key `name` is kept. */
export async function hasIsolatedKey(name: string): Promise<boolean> {
  try {
    return await has(name);
  } catch (error) {
    throw caseOf(error);
  }
}

/** Makes the key `name` (non-extractable AES-256-GCM) unless it is kept already, which stays. */
export async function createIsolatedKey(name: string): Promise<void> {
  try {
    await create(name);
  } catch (error) {
    throw caseOf(error);
  }
}

/** Keeps `bytes` (32) as the key `name`, non-extractable from then on: `'exists'` when one is kept. The caller zeroes `bytes`. */
export async function importIsolatedKey(
  name: string,
  bytes: Uint8Array<ArrayBuffer>,
): Promise<void> {
  try {
    await importKey(name, bytes);
  } catch (error) {
    throw caseOf(error);
  }
}

/** `plain` sealed under the key `name` for `context`: `'absent'` when there is no key. */
export async function sealWithIsolatedKey(
  name: string,
  plain: Uint8Array<ArrayBuffer>,
  context: string,
): Promise<Uint8Array<ArrayBuffer>> {
  try {
    return await seal(name, plain, context);
  } catch (error) {
    throw caseOf(error);
  }
}

/** What `sealWithIsolatedKey(name, …, context)` sealed: `'wrongKey'` when it does not open under this key and context. */
export async function openWithIsolatedKey(
  name: string,
  sealed: Uint8Array<ArrayBuffer>,
  context: string,
): Promise<Uint8Array<ArrayBuffer>> {
  try {
    return await open(name, sealed, context);
  } catch (error) {
    throw caseOf(error);
  }
}

/** Removes the key `name` (nothing when there is none): what it sealed can never be opened again. */
export async function deleteIsolatedKey(name: string): Promise<void> {
  try {
    await remove(name);
  } catch (error) {
    throw caseOf(error);
  }
}

// The status-code calls, for `stdlib/Bloom/IsolatedKey.bloom`'s binding (and Android's and iOS's alike).

/** `OK` when the key `name` is kept, `ABSENT` when not, else a failure's code. */
export async function isolatedKeyState(name: string): Promise<number> {
  try {
    return (await has(name)) ? OK : ABSENT;
  } catch (error) {
    return codeOf(error);
  }
}

export async function isolatedKeyCreate(name: string): Promise<number> {
  try {
    await create(name);
    return OK;
  } catch (error) {
    return codeOf(error);
  }
}

export async function isolatedKeyImport(name: string, bytes: readonly number[]): Promise<number> {
  const raw = toBytes(bytes);
  try {
    await importKey(name, raw);
    return OK;
  } catch (error) {
    return codeOf(error);
  } finally {
    raw.fill(0);
  }
}

/** `[OK, sealed…]`, or `[code]`. */
export async function isolatedKeySeal(
  name: string,
  bytes: readonly number[],
  context: string,
): Promise<number[]> {
  const plain = toBytes(bytes);
  try {
    return withCode(await seal(name, plain, context));
  } catch (error) {
    return [codeOf(error)];
  } finally {
    plain.fill(0);
  }
}

/** `[OK, plain…]`, or `[code]`. */
export async function isolatedKeyOpen(
  name: string,
  sealed: readonly number[],
  context: string,
): Promise<number[]> {
  try {
    const plain = await open(name, toBytes(sealed), context);
    const out = withCode(plain);
    plain.fill(0);
    return out;
  } catch (error) {
    return [codeOf(error)];
  }
}

export async function isolatedKeyDelete(name: string): Promise<number> {
  try {
    await remove(name);
    return OK;
  } catch (error) {
    return codeOf(error);
  }
}
