// The web's: `@Model` records stay in memory (an app opens its own persisted store), so a web bundle
// carries none of expo-sqlite, its devtools hook or the SQLite persister (`data-store.ts`).
import type { Store } from '@oxy.so/bloom-data';

export function openNativeStore(): Store | undefined {
  return undefined;
}
