// `SecureRandom.bloom`'s generator (`extern module "./secure-random"`): the platform's
// `crypto.getRandomValues`, which the web, Bun, Node 19+ and React Native with a crypto polyfill
// have. No fallback to `Math.random`: a secret drawn from it could be guessed.

type Crypto = { getRandomValues<T extends ArrayBufferView>(array: T): T };

/** At most this many bytes per `getRandomValues` call (the Web Crypto quota). */
const QUOTA = 65536;

/** `count` bytes (0 to 255) from the platform's secure generator. */
export function secureRandomBytes(count: number): number[] {
  const crypto = (globalThis as { crypto?: Crypto }).crypto;
  if (!crypto || typeof crypto.getRandomValues !== 'function') {
    throw new Error('SecureRandom: this platform has no crypto.getRandomValues');
  }
  const out: number[] = [];
  for (let left = Math.max(0, Math.floor(count)); left > 0; left -= QUOTA) {
    const chunk = crypto.getRandomValues(new Uint8Array(Math.min(left, QUOTA)));
    for (const byte of chunk) out.push(byte);
  }
  return out;
}
