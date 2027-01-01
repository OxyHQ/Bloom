import { Platform } from 'react-native';
import { APP_COLOR_NAMES, type AppColorName } from './color-presets';
import type { ThemeMode } from './types';

const VALID_PRESETS = new Set<string>(APP_COLOR_NAMES);
const VALID_MODES = new Set<string>(['light', 'dark', 'system', 'adaptive']);

/**
 * Storage adapter for persisting Bloom theme state.
 *
 * Methods may be synchronous or asynchronous. The provider awaits both, so
 * `AsyncStorage`-compatible adapters on native and `localStorage`-backed
 * adapters on web both work without consumer-side branching.
 *
 * On web, a synchronous adapter lets Bloom hydrate before the first paint —
 * preventing a flash of the default palette. On native, the provider can
 * gate `children` rendering until hydration completes (see
 * `awaitHydration` on `BloomThemeProvider`).
 */
export interface BloomThemeStorage {
  getItem(key: string): string | null | Promise<string | null>;
  setItem(key: string, value: string): void | Promise<void>;
  removeItem?(key: string): void | Promise<void>;
}

export interface PersistedThemeState {
  mode?: ThemeMode;
  colorPreset?: AppColorName;
}

const isValidMode = (value: unknown): value is ThemeMode =>
  typeof value === 'string' && VALID_MODES.has(value);

const isValidPreset = (value: unknown): value is AppColorName =>
  typeof value === 'string' && VALID_PRESETS.has(value);

function parsePersistedTheme(raw: unknown): PersistedThemeState | null {
  if (typeof raw !== 'string') return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }

  if (!parsed || typeof parsed !== 'object') return null;
  const obj = parsed as { mode?: unknown; colorPreset?: unknown };

  const mode = isValidMode(obj.mode) ? obj.mode : undefined;
  const colorPreset = isValidPreset(obj.colorPreset) ? obj.colorPreset : undefined;

  if (!mode && !colorPreset) return null;
  return { mode, colorPreset };
}

export type SyncReadResult =
  | { kind: 'sync'; state: PersistedThemeState | null }
  | {
      kind: 'async';
      persistKey: string;
      storage: BloomThemeStorage;
      pending: Promise<PersistedThemeState | null>;
    }
  | { kind: 'none' };

const isThenable = (value: unknown): value is Promise<unknown> =>
  !!value && typeof (value as { then?: unknown }).then === 'function';

/**
 * Read persisted state during the first render. Returns a discriminated union
 * so the provider can tell apart:
 *   - `none`: persistence not configured.
 *   - `sync`: adapter returned a value synchronously (web `localStorage`).
 *     Provider can render immediately with the resolved state.
 *   - `async`: the provider can await the same read during hydration.
 */
export function readPersistedThemeSync(
  persistKey: string | undefined,
  storage: BloomThemeStorage | undefined,
): SyncReadResult {
  if (!persistKey || !storage) return { kind: 'none' };

  let raw: string | null | Promise<string | null>;
  try {
    raw = storage.getItem(persistKey);
  } catch {
    return { kind: 'sync', state: null };
  }

  if (isThenable(raw)) {
    // Observe rejection now, even if React discards this render before its
    // hydration effect runs. An unreadable preference uses the defaults.
    return {
      kind: 'async',
      persistKey,
      storage,
      pending: Promise.resolve(raw).then(parsePersistedTheme, () => null),
    };
  }
  return { kind: 'sync', state: parsePersistedTheme(raw) };
}

export async function readPersistedTheme(
  persistKey: string | undefined,
  storage: BloomThemeStorage | undefined,
  firstRead?: SyncReadResult,
): Promise<PersistedThemeState | null> {
  if (!persistKey || !storage) return null;
  if (
    firstRead?.kind === 'async' &&
    firstRead.persistKey === persistKey &&
    firstRead.storage === storage
  )
    return firstRead.pending;

  try {
    const raw = await storage.getItem(persistKey);
    return parsePersistedTheme(raw);
  } catch {
    return null;
  }
}

export async function writePersistedTheme(
  persistKey: string | undefined,
  storage: BloomThemeStorage | undefined,
  state: PersistedThemeState,
): Promise<void> {
  if (!persistKey || !storage) return;

  const payload: PersistedThemeState = {};
  if (state.mode !== undefined) payload.mode = state.mode;
  if (state.colorPreset !== undefined) payload.colorPreset = state.colorPreset;

  try {
    await storage.setItem(persistKey, JSON.stringify(payload));
  } catch {
    // Persistence is best-effort: ignore quota and privacy-mode errors.
  }
}

export async function removePersistedTheme(
  persistKey: string | undefined,
  storage: BloomThemeStorage | undefined,
): Promise<void> {
  if (!persistKey || !storage) return;

  try {
    if (typeof storage.removeItem === 'function') {
      await storage.removeItem(persistKey);
      return;
    }
    await storage.setItem(persistKey, '');
  } catch {
    // Best-effort cleanup.
  }
}

/**
 * `localStorage`-backed storage adapter. Only defined on web; on native the
 * export is `undefined` so consumers pass an `AsyncStorage` adapter explicitly.
 */
export const webLocalStorage: BloomThemeStorage | undefined = (() => {
  if (Platform.OS !== 'web') return undefined;
  if (typeof globalThis === 'undefined') return undefined;
  if (!('localStorage' in globalThis)) return undefined;

  // READING the property can throw, not just using it: a document in an iframe
  // sandboxed without `allow-same-origin` has an opaque origin, and its
  // `localStorage` getter raises a SecurityError. This runs at module load, so
  // a throw here takes down every consumer that imports the theme — the
  // sandboxed page then has no storage, like native without an adapter.
  let ls: Storage;
  try {
    ls = (globalThis as { localStorage: Storage }).localStorage;
    // A host may expose the property but return no storage for this origin.
    if (!ls) return undefined;
  } catch {
    return undefined;
  }

  return {
    getItem: (key) => {
      try {
        return ls.getItem(key);
      } catch {
        return null;
      }
    },
    setItem: (key, value) => {
      try {
        ls.setItem(key, value);
      } catch {
        // Swallow quota / privacy-mode errors.
      }
    },
    removeItem: (key) => {
      try {
        ls.removeItem(key);
      } catch {
        // Swallow privacy-mode errors.
      }
    },
  };
})();

export interface BloomThemeStorageConfig {
  /** `BloomProvider`'s `persistKey`: where `{ mode, colorPreset }` is stored. */
  persistKey: string;
  /** `BloomProvider`'s `storage`: `localStorage` on web, `adapter` on native. */
  storage: BloomThemeStorage | undefined;
}

/**
 * The `persistKey` + `storage` pair `BloomProvider` needs, in one place per app:
 *
 * ```ts
 * export const BLOOM_THEME = createBloomThemeStorage('noted.bloom.theme', AsyncStorage);
 * <BloomProvider {...BLOOM_THEME} />
 * ```
 *
 * On web the storage is {@link webLocalStorage}, synchronous, so Bloom hydrates
 * before the first paint. When the browser blocks storage, the choice stays
 * in memory. The `adapter` argument is for native. To use a custom store on
 * web, pass it directly as `BloomProvider`'s `storage`.
 *
 * The key must be the APP's own: two apps (or two surfaces) that share a
 * `localStorage` origin or a native storage group and one key overwrite each
 * other's theme, so use `<app>.bloom.theme` and never copy another app's.
 */
export function createBloomThemeStorage(
  persistKey: string,
  adapter?: BloomThemeStorage,
): BloomThemeStorageConfig {
  if (typeof persistKey !== 'string' || persistKey.trim() === '') {
    throw new Error('createBloomThemeStorage: persistKey must be a non-empty string');
  }
  return {
    persistKey,
    storage: Platform.OS === 'web' ? webLocalStorage : adapter,
  };
}
