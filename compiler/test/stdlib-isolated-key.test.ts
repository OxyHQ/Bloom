/**
 * @jest-environment node
 *
 * `IsolatedKey`'s web store (`runtime/web/src/isolated-key.ts`, which `stdlib/Bloom/isolated-key.ts` re-exports) with the platform's
 * real WebCrypto over the in-memory records (the layer IndexedDB holds in a browser): the key is a non-extractable `CryptoKey` kept
 * as the object (`exportKey` refuses it, imported or made), a structured clone of it (what IndexedDB keeps across a reload) still
 * opens what it sealed and is still non-extractable, a value opens only under its key and context, the typed calls a worker's
 * module makes throw `IsolatedKeyError`'s cases by name, and without WebCrypto every call is unavailable.
 */
import {
  ABSENT,
  createIsolatedKey,
  deleteIsolatedKey,
  EXISTS,
  hasIsolatedKey,
  importIsolatedKey,
  INVALID_VALUE,
  isolatedKeyCreate,
  isolatedKeyDelete,
  isolatedKeyImport,
  isolatedKeyOpen,
  isolatedKeySeal,
  isolatedKeyState,
  OK,
  openWithIsolatedKey,
  sealWithIsolatedKey,
  UNAVAILABLE,
  WRONG_KEY,
} from '../../runtime/web/src/isolated-key';
import {
  installSecretVaultRecords,
  MemorySealedRecords,
  secretVaultPut,
  secretVaultWipe,
} from '../../runtime/web/src/secret-vault';

/** The global `name` replaced by `value` while `run` runs. */
async function withGlobal<T>(name: string, value: unknown, run: () => Promise<T>): Promise<T> {
  const before = Object.getOwnPropertyDescriptor(globalThis, name);
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  try {
    return await run();
  } finally {
    if (before) Object.defineProperty(globalThis, name, before);
    else delete (globalThis as Record<string, unknown>)[name];
  }
}

/** What `promise` rejected with. */
async function rejection(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('it did not reject');
}

const STATE = [0x73, 0x74, 0x61, 0x74, 0x65, 0x00, 0xff, 0x10];

describe('IsolatedKey on the web', () => {
  let records: MemorySealedRecords;

  beforeEach(() => {
    records = new MemorySealedRecords();
    installSecretVaultRecords(records);
  });

  afterAll(() => installSecretVaultRecords(undefined));

  it('keeps a non-extractable CryptoKey that exportKey refuses', async () => {
    expect(await isolatedKeyState('allo.state')).toBe(ABSENT);
    expect(await isolatedKeyCreate('allo.state')).toBe(OK);
    expect(await isolatedKeyState('allo.state')).toBe(OK);
    const key = records.isolatedKeys.get('allo.state');
    expect(key).toBeInstanceOf(CryptoKey);
    expect(key?.extractable).toBe(false);
    expect(key?.algorithm).toMatchObject({ name: 'AES-GCM', length: 256 });
    await expect(crypto.subtle.exportKey('raw', key!)).rejects.toThrow();
    await expect(crypto.subtle.exportKey('jwk', key!)).rejects.toThrow();
    // A second create keeps the key that is there.
    expect(await isolatedKeyCreate('allo.state')).toBe(OK);
    expect(records.isolatedKeys.get('allo.state')).toBe(key);
    // Kept apart from the vaults: a vault of the same name and its wipe never touch it.
    expect(await secretVaultPut('allo.state', 'x', [1], 'thisDeviceOnly')).toBe(OK);
    expect(await secretVaultWipe('allo.state')).toBe(OK);
    expect(records.isolatedKeys.get('allo.state')).toBe(key);
  });

  it('opens what it sealed only under its key and context', async () => {
    expect(await isolatedKeyCreate('a')).toBe(OK);
    expect(await isolatedKeyCreate('b')).toBe(OK);
    const answer = await isolatedKeySeal('a', STATE, 'state');
    expect(answer[0]).toBe(OK);
    const sealed = answer.slice(1);
    expect(sealed[0]).toBe(1);
    expect(sealed).toHaveLength(1 + 12 + STATE.length + 16);
    expect(await isolatedKeyOpen('a', sealed, 'state')).toEqual([OK, ...STATE]);
    // A fresh IV each time.
    expect((await isolatedKeySeal('a', STATE, 'state')).slice(1)).not.toEqual(sealed);
    expect(await isolatedKeyOpen('a', sealed, 'other')).toEqual([WRONG_KEY]);
    expect(await isolatedKeyOpen('b', sealed, 'state')).toEqual([WRONG_KEY]);
    const altered = [...sealed];
    altered[20] ^= 1;
    expect(await isolatedKeyOpen('a', altered, 'state')).toEqual([WRONG_KEY]);
    expect(await isolatedKeyOpen('a', [1, 2, 3], 'state')).toEqual([WRONG_KEY]);
    expect(await isolatedKeySeal('missing', STATE, 'state')).toEqual([ABSENT]);
    expect(await isolatedKeyDelete('a')).toBe(OK);
    expect(await isolatedKeyOpen('a', sealed, 'state')).toEqual([ABSENT]);
    expect(await isolatedKeyDelete('a')).toBe(OK);
  });

  it('survives a reload: the key kept by structured clone still opens what it sealed and stays non-extractable', async () => {
    await createIsolatedKey('allo.state');
    const sealed = await sealWithIsolatedKey('allo.state', new Uint8Array(STATE), 'state');
    // A reload: the page's memory is gone and IndexedDB gives back a structured clone of the key it kept.
    const reloaded = new MemorySealedRecords();
    const kept = structuredClone(records.isolatedKeys.get('allo.state')!);
    reloaded.isolatedKeys.set('allo.state', kept);
    installSecretVaultRecords(reloaded);
    expect(kept.extractable).toBe(false);
    await expect(crypto.subtle.exportKey('raw', kept)).rejects.toThrow();
    expect([...(await openWithIsolatedKey('allo.state', sealed, 'state'))]).toEqual(STATE);
  });

  it('imports 32 bytes as a non-extractable key, never over one that is kept', async () => {
    const raw = Array.from({ length: 32 }, (_, i) => i);
    expect(await isolatedKeyImport('moved', raw)).toBe(OK);
    expect(records.isolatedKeys.get('moved')?.extractable).toBe(false);
    await expect(
      crypto.subtle.exportKey('raw', records.isolatedKeys.get('moved')!),
    ).rejects.toThrow();
    expect(await isolatedKeyImport('moved', raw)).toBe(EXISTS);
    expect(await isolatedKeyImport('short', [1, 2, 3])).toBe(INVALID_VALUE);
    // The imported key is the one the bytes were: a value sealed under them with WebCrypto opens.
    const plain = await crypto.subtle.importKey('raw', new Uint8Array(raw), 'AES-GCM', false, [
      'encrypt',
    ]);
    const iv = new Uint8Array(12);
    const data = new Uint8Array(
      await crypto.subtle.encrypt(
        {
          name: 'AES-GCM',
          iv,
          additionalData: new TextEncoder().encode(
            JSON.stringify(['bloom.isolated-key.v1', 'moved', 'c']),
          ),
        },
        plain,
        new Uint8Array([9, 8, 7]),
      ),
    );
    expect(await isolatedKeyOpen('moved', [1, ...iv, ...data], 'c')).toEqual([OK, 9, 8, 7]);
  });

  it("throws IsolatedKeyError's cases by name from the typed calls a worker's module makes", async () => {
    expect(await hasIsolatedKey('k')).toBe(false);
    expect(await rejection(sealWithIsolatedKey('k', new Uint8Array([1]), 'c'))).toBe('absent');
    await createIsolatedKey('k');
    expect(await hasIsolatedKey('k')).toBe(true);
    const sealed = await sealWithIsolatedKey('k', new Uint8Array([1, 2]), 'c');
    expect(await rejection(openWithIsolatedKey('k', sealed, 'd'))).toBe('wrongKey');
    expect(await rejection(importIsolatedKey('k', new Uint8Array(32)))).toBe('exists');
    expect(await rejection(importIsolatedKey('n', new Uint8Array(3)))).toBe('invalidValue');
    await deleteIsolatedKey('k');
    expect(await rejection(openWithIsolatedKey('k', sealed, 'c'))).toBe('absent');
  });

  it('is unavailable without WebCrypto', async () => {
    await withGlobal('crypto', undefined, async () => {
      expect(await isolatedKeyCreate('k')).toBe(UNAVAILABLE);
      expect(await isolatedKeyState('k')).toBe(UNAVAILABLE);
      expect(await isolatedKeySeal('k', [1], 'c')).toEqual([UNAVAILABLE]);
      expect(await rejection(createIsolatedKey('k'))).toBe('unavailable');
    });
  });
});
