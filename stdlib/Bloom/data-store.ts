// `Data.bloom`'s durable store on Android and iOS: SQLite (`bloom-data.db`), through Bloom's native
// storage module in a `bloom build`, or expo-sqlite with `--with-expo`. A file of its own, imported by
// `models.ts` alone, so that the web's (`data-store.web.ts`) requires none of it: a web bundle that
// carried it took expo-sqlite and its devtools hook into the boot chunk (+16.8 KiB on Mention).

import { type Persister, Store } from '@oxy.so/bloom-data';

import { nativeDatabase, type SqlBridge } from './data-sql';

declare const require: (id: string) => unknown;

type SQLiteModule = { openDatabaseSync(name: string): unknown };
type SQLitePersisterModule = {
  sqlitePersister(
    open: () => unknown,
    remove?: () => Promise<void>,
    options?: { json?: boolean },
  ): Persister;
};
/** Bloom's native storage module, when this build links it (a `bloom build` without `--with-expo`). */
function sqlBridge(): SqlBridge | undefined {
  try {
    const bridge = require('./NativeBloomStorageBridge') as SqlBridge;
    return bridge.isAvailable() ? bridge : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The app's durable store, or `undefined` (the store stays in memory) when no SQLite is linked.
 */
export function openNativeStore(): Store | undefined {
  try {
    const { sqlitePersister } = require('@oxy.so/bloom-data/sqlite') as SQLitePersisterModule;
    const bridge = sqlBridge();
    if (bridge) {
      // Android's own SQLite has no JSON functions before API 34.
      const database = nativeDatabase(bridge, 'bloom-data.db');
      return new Store({
        persister: sqlitePersister(
          () => database,
          () => database.deleteAsync(),
          { json: false },
        ),
      });
    }
    const sqlite = require('expo-sqlite') as SQLiteModule;
    return new Store({
      persister: sqlitePersister(() => sqlite.openDatabaseSync('bloom-data.db')),
    });
  } catch (error) {
    console.warn(`Bloom: @Model records are kept in memory only (${String(error)})`);
    return undefined;
  }
}
