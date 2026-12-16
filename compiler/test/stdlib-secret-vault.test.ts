/**
 * @jest-environment node
 *
 * `SecretVault`'s web store (`runtime/web/src/secret-vault.ts`, which `stdlib/Bloom/secret-vault.ts` re-exports) with the platform's real WebCrypto over the in-memory records (the
 * layer IndexedDB holds in a browser): what reaches the records is only ever sealed (a fresh 12-byte IV, AES-GCM ciphertext and
 * tag, never the plaintext), the wrapping key is a non-extractable `CryptoKey` kept as the object, a sealed value moved to another
 * key or altered does not open, `wipe` drops the wrapping key with the values, two first writes make one key, persistence is asked
 * once, nothing touches `localStorage` or `sessionStorage`, and without WebCrypto every call is unavailable.
 */
import {
  ABSENT,
  additionalData,
  FAILED,
  installSecretVaultRecords,
  MemorySealedRecords,
  OK,
  secretVaultDelete,
  secretVaultGet,
  secretVaultKeys,
  secretVaultPut,
  secretVaultWipe,
  UNAVAILABLE,
  UNREADABLE,
} from '../../runtime/web/src/secret-vault';

/** Whether `needle` appears anywhere in `hay`. */
function contains(hay: Uint8Array, needle: readonly number[]): boolean {
  outer: for (let i = 0; i + needle.length <= hay.length; i++) {
    for (let j = 0; j < needle.length; j++) if (hay[i + j] !== needle[j]) continue outer;
    return true;
  }
  return false;
}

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

const SECRET = [
  0x53, 0x45, 0x43, 0x52, 0x45, 0x54, 0x2d, 0x6b, 0x65, 0x79, 0x2d, 0x30, 0x31, 0xff, 0x00, 0x7f,
];

describe('SecretVault on the web', () => {
  let records: MemorySealedRecords;

  beforeEach(() => {
    records = new MemorySealedRecords();
    installSecretVaultRecords(records);
  });

  afterAll(() => installSecretVaultRecords(undefined));

  it('runs over the platform WebCrypto here', () => {
    expect(typeof globalThis.crypto?.subtle?.encrypt).toBe('function');
  });

  it('keeps bytes by key and vault, and only sealed bytes reach the records', async () => {
    expect(await secretVaultPut('allo.a', 'instance-signing', SECRET, 'thisDeviceOnly')).toBe(OK);
    expect(await secretVaultPut('allo.a', 'storage', [1, 2, 3], 'thisDeviceOnly')).toBe(OK);
    expect(await secretVaultPut('allo.b', 'instance-signing', [9], 'thisDeviceOnly')).toBe(OK);
    expect(await secretVaultGet('allo.a', 'instance-signing')).toEqual([OK, ...SECRET]);
    expect(await secretVaultGet('allo.b', 'instance-signing')).toEqual([OK, 9]);
    expect(await secretVaultGet('allo.a', 'missing')).toEqual([ABSENT]);
    expect(await secretVaultKeys('allo.a')).toEqual([String(OK), 'instance-signing', 'storage']);

    const sealed = records.vaults.get('allo.a')?.get('instance-signing');
    expect(sealed?.v).toBe(1);
    expect(sealed?.iv).toHaveLength(12);
    // The ciphertext and its 16-byte tag, never the plaintext.
    expect(sealed?.data).toHaveLength(SECRET.length + 16);
    expect(contains(sealed!.data, SECRET.slice(0, 8))).toBe(false);
    expect(contains(sealed!.data, SECRET.slice(8))).toBe(false);
    for (const record of records.vaults.get('allo.a')!.values()) {
      expect(Object.keys(record).sort()).toEqual(['data', 'iv', 'v']);
    }
  });

  it('wraps with a non-extractable AES-256-GCM key kept as the CryptoKey itself, one per vault', async () => {
    await secretVaultPut('allo.a', 'k', [1], 'thisDeviceOnly');
    await secretVaultPut('allo.b', 'k', [1], 'thisDeviceOnly');
    const key = records.wrappingKeys.get('allo.a')!;
    expect(key.extractable).toBe(false);
    expect(key.algorithm).toMatchObject({ name: 'AES-GCM', length: 256 });
    expect([...key.usages].sort()).toEqual(['decrypt', 'encrypt']);
    await expect(globalThis.crypto.subtle.exportKey('raw', key)).rejects.toThrow();
    expect(records.wrappingKeys.get('allo.b')).not.toBe(key);
  });

  it('draws a fresh IV for every write', async () => {
    await secretVaultPut('v', 'k', SECRET, 'thisDeviceOnly');
    const first = records.vaults.get('v')!.get('k')!;
    await secretVaultPut('v', 'k', SECRET, 'thisDeviceOnly');
    const second = records.vaults.get('v')!.get('k')!;
    expect(Buffer.from(first.iv).equals(Buffer.from(second.iv))).toBe(false);
    expect(Buffer.from(first.data).equals(Buffer.from(second.data))).toBe(false);
  });

  it('binds a sealed value to its vault and key: moved or altered, it does not open', async () => {
    await secretVaultPut('v', 'a', SECRET, 'thisDeviceOnly');
    const sealed = records.vaults.get('v')!.get('a')!;
    await records.put('v', 'b', sealed);
    expect(await secretVaultGet('v', 'b')).toEqual([UNREADABLE]);
    const altered = new Uint8Array(sealed.data);
    altered[0] = altered[0]! ^ 1;
    await records.put('v', 'a', { v: 1, iv: sealed.iv, data: altered });
    expect(await secretVaultGet('v', 'a')).toEqual([UNREADABLE]);
    expect(additionalData('v', 'a')).not.toEqual(additionalData('v', 'b'));
    // Names that would run together if they were only concatenated stay apart.
    expect(additionalData('ab', 'c')).not.toEqual(additionalData('a', 'bc'));
  });

  it('deletes one key, and wipes every key with its wrapping key', async () => {
    await secretVaultPut('v', 'a', [1], 'thisDeviceOnly');
    await secretVaultPut('v', 'b', [2], 'thisDeviceOnly');
    await secretVaultPut('w', 'a', [3], 'thisDeviceOnly');
    expect(await secretVaultDelete('v', 'a')).toBe(OK);
    expect(await secretVaultDelete('v', 'a')).toBe(OK);
    expect(await secretVaultGet('v', 'a')).toEqual([ABSENT]);
    const stale = records.vaults.get('v')!.get('b')!;
    const before = records.wrappingKeys.get('v');
    expect(await secretVaultWipe('v')).toBe(OK);
    expect(await secretVaultKeys('v')).toEqual([String(OK)]);
    expect(records.wrappingKeys.has('v')).toBe(false);
    expect(await secretVaultGet('w', 'a')).toEqual([OK, 3]);
    // A copy of a value sealed before the wipe never opens again: its key is gone, and the next write makes another.
    await records.put('v', 'b', stale);
    expect(await secretVaultGet('v', 'b')).toEqual([UNREADABLE]);
    await secretVaultPut('v', 'c', [4], 'thisDeviceOnly');
    expect(records.wrappingKeys.get('v')).not.toBe(before);
    expect(await secretVaultGet('v', 'b')).toEqual([UNREADABLE]);
    expect(await secretVaultGet('v', 'c')).toEqual([OK, 4]);
  });

  it("reads the wrapping key on every call, so another tab's wipe is seen", async () => {
    await secretVaultPut('v', 'a', [1], 'thisDeviceOnly');
    // Another tab wipes the vault in the same IndexedDB.
    await records.wipe('v');
    expect(await secretVaultPut('v', 'b', [2], 'thisDeviceOnly')).toBe(OK);
    expect(await secretVaultGet('v', 'b')).toEqual([OK, 2]);
    expect(await secretVaultGet('v', 'a')).toEqual([ABSENT]);
  });

  it('makes one wrapping key for two first writes at once', async () => {
    const keep = jest.spyOn(records, 'keepWrappingKey');
    const codes = await Promise.all([
      secretVaultPut('v', 'a', [1], 'thisDeviceOnly'),
      secretVaultPut('v', 'b', [2], 'thisDeviceOnly'),
    ]);
    expect(codes).toEqual([OK, OK]);
    expect(keep).toHaveBeenCalledTimes(1);
    expect(await secretVaultGet('v', 'a')).toEqual([OK, 1]);
    expect(await secretVaultGet('v', 'b')).toEqual([OK, 2]);
  });

  it('asks for persistent storage once, on the first write', async () => {
    const persist = jest.fn(async () => true);
    await withGlobal('navigator', { storage: { persist } }, async () => {
      await secretVaultGet('v', 'a');
      expect(persist).not.toHaveBeenCalled();
      await secretVaultPut('v', 'a', [1], 'thisDeviceOnly');
      await secretVaultPut('v', 'b', [1], 'thisDeviceOnly');
      expect(persist).toHaveBeenCalledTimes(1);
    });
  });

  it('never touches localStorage or sessionStorage', async () => {
    const storage = () => ({
      getItem: jest.fn(),
      setItem: jest.fn(),
      removeItem: jest.fn(),
      key: jest.fn(),
      clear: jest.fn(),
    });
    const local = storage();
    const session = storage();
    await withGlobal('localStorage', local, () =>
      withGlobal('sessionStorage', session, async () => {
        expect(await secretVaultPut('v', 'a', SECRET, 'thisDeviceOnly')).toBe(OK);
        expect(await secretVaultGet('v', 'a')).toEqual([OK, ...SECRET]);
        expect(await secretVaultKeys('v')).toEqual([String(OK), 'a']);
        expect(await secretVaultDelete('v', 'a')).toBe(OK);
        expect(await secretVaultWipe('v')).toBe(OK);
      }),
    );
    for (const used of [local, session]) {
      for (const call of Object.values(used)) expect(call).not.toHaveBeenCalled();
    }
  });

  it('answers failed when the records refuse the write, and unavailable without WebCrypto', async () => {
    jest.spyOn(records, 'put').mockRejectedValueOnce(new Error('QuotaExceededError'));
    expect(await secretVaultPut('v', 'a', [1], 'thisDeviceOnly')).toBe(FAILED);
    await withGlobal('crypto', undefined, async () => {
      expect(await secretVaultPut('v', 'a', [1], 'thisDeviceOnly')).toBe(UNAVAILABLE);
      expect(await secretVaultGet('v', 'a')).toEqual([UNAVAILABLE]);
      expect(await secretVaultDelete('v', 'a')).toBe(UNAVAILABLE);
      expect(await secretVaultWipe('v')).toBe(UNAVAILABLE);
      expect(await secretVaultKeys('v')).toEqual([String(UNAVAILABLE)]);
    });
  });
});
