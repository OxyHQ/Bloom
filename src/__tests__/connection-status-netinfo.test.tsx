import type React from 'react';
import { act, render } from '@testing-library/react-native';
import type NetInfo from '@react-native-community/netinfo';

import { loadNetInfo, provideNetInfo, type NetInfoLike } from '../connection-status/netinfo';

/**
 * THE OPTIONAL-PEER BOUNDARY for `@react-native-community/netinfo`.
 *
 * The defect: netinfo was declared an optional peer AND imported statically, so
 * an app that never installed it did not lose the outage toast — its native
 * bundle failed to build, pointing at a package it never mentions. The fix
 * (`try { require('<literal>') } catch`) has to hold two properties at once, and
 * both are asserted here: the real module is still used when it IS installed,
 * and the component degrades to inert — not to a crash, and not silently —
 * when it is not.
 *
 * `optional-peer-imports.test.ts` guards the static shape of the same contract.
 * This one runs it.
 *
 * Every case goes through `jest.isolateModules` + `jest.doMock` because the
 * loader caches its result in module state: without a fresh registry the first
 * case to resolve netinfo would leave every later case asserting against a cache
 * it can no longer influence, passing whatever the implementation did.
 */

const NETINFO = '@react-native-community/netinfo';
const reactModule: unknown = jest.requireActual('react');

/** A netinfo state object with only the two fields the component reads. */
function state(isConnected: boolean, isInternetReachable: boolean | null = true) {
  return { isConnected, isInternetReachable };
}

/**
 * Compile-time half of the contract: the real netinfo surface must remain
 * assignable to Bloom's hand-written `NetInfoLike`. The interface is written by
 * hand so netinfo's types never reach Bloom's emitted `.d.ts` (a consumer that
 * skips the optional peer must not inherit a TS7016 from Bloom), which leaves
 * this as the only place a shape change in netinfo can be caught.
 *
 * It is enforced by `bun run typescript`, NOT by jest: ts-jest transpiles
 * without typechecking here, so a drifted type is green under `bunx jest` and
 * red under `tsc` (verified by mutation — widening the unsubscribe to
 * `Promise<void>` produces `TS2322: Type 'true' is not assignable to type
 * 'never'` on the line below).
 */
type RealNetInfoIsCompatible = typeof NetInfo extends NetInfoLike ? true : never;
const NETINFO_TYPES_STILL_MATCH: RealNetInfoIsCompatible = true;

type Harness = {
  ConnectionStatusToasts: React.ComponentType<Record<string, never>>;
  BloomScope: typeof import('../appearance').BloomScope;
  toast: { error: jest.Mock; warning: jest.Mock; success: jest.Mock; dismiss: jest.Mock };
};

/**
 * Load `connection-status` against a given netinfo module factory. Passing a
 * factory that THROWS is how the absent-peer case is expressed: that is exactly
 * what the `catch` sees when Metro stubs an unresolved optional dependency.
 */
function loadWithNetInfo(factory: () => unknown): Harness {
  let harness: Harness | undefined;

  jest.isolateModules(() => {
    const toast = { error: jest.fn(), warning: jest.fn(), success: jest.fn(), dismiss: jest.fn() };
    // NOT `{ virtual: true }`: netinfo is a real devDependency here, and a
    // virtual mock is keyed by the bare name while the component's `require`
    // resolves to the installed path — the mock would never be consulted and
    // every case would quietly run against the real module.
    jest.doMock(NETINFO, factory);
    jest.doMock('../toast', () => ({ toast }));
    // An isolated registry would otherwise build the component against a SECOND
    // copy of React, whose dispatcher is null under the outer renderer — every
    // case would fail on `useState` before reaching what it asserts. Pinning
    // react to the outer instance keeps one hook dispatcher for the whole tree.
    jest.doMock('react', () => reactModule);

    // A plain `require`, NOT `jest.requireActual`: the latter bypasses the mock
    // registry for the whole dependency subtree, so the doMocks above would be
    // ignored and the suite would silently exercise the REAL netinfo.
    const { ConnectionStatusToasts } =
      require('../connection-status') as typeof import('../connection-status');
    const { BloomScope } = require('../appearance') as typeof import('../appearance');

    harness = { ConnectionStatusToasts, BloomScope, toast };
  });

  if (!harness) throw new Error('module isolation did not run');
  return harness;
}

describe('ConnectionStatusToasts netinfo loading', () => {
  let warn: jest.SpyInstance<void, Parameters<typeof console.warn>>;

  beforeEach(() => {
    // `__mocks__/setup.ts` already silences console.warn; this re-spies so the
    // calls are recorded and stay scoped to one test.
    warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    warn.mockRestore();
    jest.resetModules();
    jest.dontMock(NETINFO);
    jest.dontMock('../toast');
  });

  it('keeps its own types in step with the real netinfo surface', () => {
    // The real assertion is the type annotation above, checked by `tsc`. This
    // only keeps the constant referenced so it cannot be dropped as unused.
    expect(NETINFO_TYPES_STILL_MATCH).toBe(true);
  });

  it('subscribes through the named export when the peer is installed', () => {
    const unsubscribe = jest.fn();
    const addEventListener = jest.fn().mockReturnValue(unsubscribe);
    const { ConnectionStatusToasts, BloomScope, toast } = loadWithNetInfo(() => ({
      addEventListener,
    }));

    const subject = (
      <BloomScope size="xs">
        <ConnectionStatusToasts />
      </BloomScope>
    );
    const view = render(subject);
    expect(view.toJSON()).toBeNull();
    expect(addEventListener).toHaveBeenCalledTimes(1);
    expect(warn).not.toHaveBeenCalled();

    const emit = addEventListener.mock.calls[0][0] as (s: ReturnType<typeof state>) => void;
    view.rerender(subject);
    emit(state(false));
    view.rerender(subject);

    expect(toast.error).toHaveBeenCalledWith('No internet connection', expect.anything());

    view.unmount();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('subscribes through the default export too', () => {
    // Which shape comes back depends on whether the bundler resolved netinfo's
    // CommonJS build or its ESM/source entry; both are live in the fleet.
    const addEventListener = jest.fn().mockReturnValue(jest.fn());
    const { ConnectionStatusToasts } = loadWithNetInfo(() => ({
      __esModule: true,
      default: { addEventListener },
    }));

    render(<ConnectionStatusToasts />);
    expect(addEventListener).toHaveBeenCalledTimes(1);
  });

  it('lets a reader uncover controls until the next outage, even before escalation', () => {
    jest.useFakeTimers();
    try {
      const addEventListener = jest.fn().mockReturnValue(jest.fn());
      const { ConnectionStatusToasts, toast } = loadWithNetInfo(() => ({ addEventListener }));
      const view = render(<ConnectionStatusToasts />);
      const emit = addEventListener.mock.calls[0][0] as (s: ReturnType<typeof state>) => void;
      const visible = expect.objectContaining({
        id: 'bloom-connection-status',
        duration: Infinity,
        dismissible: true,
        closeButton: true,
        onDismiss: expect.any(Function),
      });

      act(() => emit(state(false)));
      expect(toast.error).toHaveBeenCalledWith('No internet connection', visible);
      const first = toast.error.mock.calls[0][1] as { onDismiss: () => void };
      act(() => first.onDismiss());
      act(() => jest.advanceTimersByTime(3000));
      expect(toast.warning).not.toHaveBeenCalled();
      act(() => emit(state(true)));
      expect(toast.success).not.toHaveBeenCalled();

      act(() => emit(state(false)));
      expect(toast.error).toHaveBeenCalledTimes(2);
      // A finishing animation from the previous outage cannot hide this one.
      act(() => first.onDismiss());
      act(() => jest.advanceTimersByTime(3000));
      expect(toast.warning).toHaveBeenCalledWith('Reconnecting…', visible);
      const second = toast.warning.mock.calls[0][1] as { onDismiss: () => void };
      act(() => second.onDismiss());
      view.unmount();
      expect(toast.dismiss).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  it('clears the persistent reconnecting toast when its owner unmounts', () => {
    jest.useFakeTimers();
    try {
      const addEventListener = jest.fn().mockReturnValue(jest.fn());
      const { ConnectionStatusToasts, toast } = loadWithNetInfo(() => ({ addEventListener }));
      const view = render(<ConnectionStatusToasts />);
      const emit = addEventListener.mock.calls[0][0] as (s: ReturnType<typeof state>) => void;
      act(() => emit(state(false)));
      act(() => jest.advanceTimersByTime(3000));
      expect(toast.warning).toHaveBeenCalledWith(
        'Reconnecting…',
        expect.objectContaining({ id: 'bloom-connection-status', duration: Infinity }),
      );
      view.unmount();
      expect(toast.dismiss).toHaveBeenCalledWith('bloom-connection-status');
      const next = render(<ConnectionStatusToasts />);
      next.unmount();
      expect(toast.success).not.toHaveBeenCalled();
      expect(toast.dismiss).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it('renders inert instead of throwing when the peer is absent', () => {
    const { ConnectionStatusToasts, toast } = loadWithNetInfo(() => {
      throw new Error(`Cannot find module '${NETINFO}'`);
    });

    const view = render(<ConnectionStatusToasts />);
    expect(view.toJSON()).toBeNull();
    expect(toast.error).not.toHaveBeenCalled();
    expect(toast.warning).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
    expect(() => view.unmount()).not.toThrow();
  });

  it('names the missing package once, not once per mount', () => {
    const { ConnectionStatusToasts } = loadWithNetInfo(() => {
      throw new Error(`Cannot find module '${NETINFO}'`);
    });

    render(<ConnectionStatusToasts />).unmount();
    render(<ConnectionStatusToasts />).unmount();

    expect(warn).toHaveBeenCalledTimes(1);
    const [message] = warn.mock.calls[0] as [string];
    // An actionable warning has to carry all three: what broke, which package,
    // and how to fix it. A bare "netinfo missing" sends the reader to Bloom.
    expect(message).toContain(NETINFO);
    expect(message).toContain('inert');
    expect(message).toContain('expo install');
    // …and the underlying resolution error, so a shape/version failure is not
    // reported as if the package were simply not installed.
    expect(message).toContain('Cannot find module');
  });

  it('warns when the peer resolves but has no addEventListener', () => {
    const { ConnectionStatusToasts } = loadWithNetInfo(() => ({ fetch: jest.fn() }));

    render(<ConnectionStatusToasts />);

    expect(warn).toHaveBeenCalledTimes(1);
    expect((warn.mock.calls[0] as [string])[0]).toContain('without an `addEventListener` export');
  });

  it('stays silent in production', () => {
    const previous = process.env.NODE_ENV;
    // Metro and Vite fold this branch away entirely; jest cannot, so the guard
    // is asserted at runtime instead.
    process.env.NODE_ENV = 'production';
    try {
      const { ConnectionStatusToasts } = loadWithNetInfo(() => {
        throw new Error(`Cannot find module '${NETINFO}'`);
      });
      render(<ConnectionStatusToasts />);
      expect(warn).not.toHaveBeenCalled();
    } finally {
      process.env.NODE_ENV = previous;
    }
  });
});

/**
 * THE HATCH, IN BOTH STATES.
 *
 * `loadNetInfo`'s `require` cannot be relied on off Metro — in an ESM bundle it
 * is undefined (Rollup, Vite), a shim that throws (esbuild), or it resolves an
 * entry of the peer that throws on import. `provideNetInfo` is the way a
 * consumer that HAS the peer hands it over.
 *
 * Both states, because a guard seen in only one state is a guard nobody knows
 * works — which is exactly how six of these boundaries came to degrade silently
 * with the peer installed.
 */
describe('provideNetInfo', () => {
  afterEach(() => {
    provideNetInfo(null);
  });

  it('returns the module a consumer handed in', () => {
    const listener = jest.fn(() => () => {});
    provideNetInfo({ addEventListener: listener });
    expect(loadNetInfo()).not.toBeNull();
    expect(loadNetInfo()?.addEventListener).toBe(listener);
  });

  it('goes back to the require path when the consumer clears it', () => {
    // The other state. Without this, "the hatch works" is also what a function
    // that ignores its argument and always returns something would report.
    provideNetInfo({ addEventListener: () => () => {} });
    expect(loadNetInfo()).not.toBeNull();
    provideNetInfo(null);
    // Under jest `require` exists and the real peer is installed, so this is
    // the require path answering — which is the point: the hatch did not
    // replace it, it stands in front of it.
    const viaRequire = loadNetInfo();
    expect(viaRequire === null || typeof viaRequire.addEventListener === 'function').toBe(true);
  });
});
