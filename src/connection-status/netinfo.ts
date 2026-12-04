/**
 * Metro loads the linked native module synchronously. The guarded literal require
 * also supports running a JS update on an older binary while its native update rolls out.
 */

/**
 * Declared locally rather than taken from the ambient `NodeRequire`, which
 * returns `any`: `unknown` forces the module handle to be narrowed below instead
 * of leaking an untyped value into the caller.
 */
declare const require: (moduleName: string) => unknown;

/** The slice of netinfo's state Bloom reads (`useNetworkStatus`). */
export interface NetInfoStateLike {
  isConnected: boolean | null;
  isInternetReachable: boolean | null | undefined;
  /** `wifi`, `cellular`, `ethernet`, `unknown`, … — `cellular` is metered. */
  type?: string;
  /** netinfo's per-type details; only `isConnectionExpensive` is read. */
  details?: { isConnectionExpensive?: boolean } | null;
}

/** The network source used by the shared store and injectable native hosts. */
export interface NetInfoLike {
  addEventListener: (listener: (state: NetInfoStateLike) => void) => () => void;
}

/** `undefined` until the first load attempt, then the module or `null`. */
let netInfoModule: NetInfoLike | null | undefined;
/** Handed in by a consumer, which is the only thing that works in an ESM bundle. */
let providedModule: NetInfoLike | null = null;
/** Why the load failed, quoted verbatim in the dev warning. */
let unavailableReason = '';
let hasWarned = false;

/** Supply the native source in bundlers without CommonJS. Browsers use network events. */
export function provideNetInfo(module: NetInfoLike | null): void {
  providedModule = module;
  netInfoModule = undefined;
  hasWarned = false;
}

/** The netinfo module, or `null` when the native module is unavailable. */
export function loadNetInfo(): NetInfoLike | null {
  if (providedModule !== null) return providedModule;
  if (netInfoModule !== undefined) return netInfoModule;
  netInfoModule = null;

  if (typeof require === 'undefined') {
    unavailableReason = 'this bundle has no CommonJS `require`';
    return netInfoModule;
  }

  try {
    // netinfo exposes `addEventListener` both as a named export and on its
    // default export; which one comes back depends on whether the bundler
    // resolved the CommonJS build or the ESM/source entry.
    const loaded = require('@react-native-community/netinfo') as
      | (Partial<NetInfoLike> & { default?: Partial<NetInfoLike> })
      | null
      | undefined;
    const resolved = typeof loaded?.addEventListener === 'function' ? loaded : loaded?.default;

    if (typeof resolved?.addEventListener === 'function') {
      netInfoModule = resolved as NetInfoLike;
    } else {
      unavailableReason = 'the module resolved without an `addEventListener` export';
    }
  } catch (error) {
    unavailableReason = error instanceof Error ? error.message : String(error);
  }

  return netInfoModule;
}

/**
 * One warning per module lifetime, and none in production — the same mechanism
 * as `toast/use-single-outlet-guard.ts`. Metro and Vite/Rolldown both fold the
 * `NODE_ENV` check statically, so a production bundle keeps neither the branch
 * nor the message.
 */
export function warnNetInfoUnavailable(): void {
  if (process.env.NODE_ENV === 'production' || hasWarned) return;
  hasWarned = true;
  console.warn(
    '[Bloom] Network status is unavailable. Rebuild the native app to link ' +
      '`@react-native-community/netinfo`, or supply the module through provideNetInfo. ' +
      `Reason: ${unavailableReason}`,
  );
}
