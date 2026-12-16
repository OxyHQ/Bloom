/**
 * @jest-environment node
 *
 * The web sides of the standard library's sign-in primitives, over stand-ins for the browser's
 * globals: `RawLocalStorage` reads and writes `localStorage` under the exact key (and keeps a value in
 * memory when a write throws), the stores' own keys keep their namespace; `PopupWindow` opens a centred
 * window, hears only its own window's messages, reports `closed` after the messages it posted, and
 * stops at a cancellation; `Browser.openAuthSession` answers the address its popup comes back to (read from the popup, or handed
 * over by the popup's own app) and none when it closes; `Browser.origin` is the page's `location.origin`; `AppLifecycle` follows `visibilitychange`; `SecureRandom` draws from
 * `crypto.getRandomValues`.
 */
import { appIsForeground, observeAppForeground } from '../../stdlib/Bloom/app-lifecycle';
import {
  authSessionOpen,
  browserOpen,
  pageClearFragment,
  pageFragment,
  pageOrigin,
  pageRemembersSignedIn,
  pageInterfaceLanguage,
  pageRemoveServedFrame,
  pageServedLanguage,
  pageSignedIn,
  popupClose,
  popupIsClosed,
  popupNavigate,
  popupNext,
  popupOpen,
} from '../../stdlib/Bloom/browser-window';
import { secureRandomBytes } from '../../stdlib/Bloom/secure-random';

type Listener = (event: { origin: string; source: unknown; data: unknown }) => void;

function fakeLocalStorage(throwOnWrite = false) {
  const data = new Map<string, string>();
  return {
    data,
    get length() {
      return data.size;
    },
    key: (i: number) => [...data.keys()][i] ?? null,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (throwOnWrite) throw new Error('QuotaExceededError');
      data.set(k, v);
    },
    removeItem: (k: string) => {
      data.delete(k);
    },
  };
}

describe('RawLocalStorage on the web', () => {
  afterEach(() => {
    delete (globalThis as { localStorage?: unknown }).localStorage;
    jest.resetModules();
  });

  it('reads and writes the exact key, beside the namespaced stores', () => {
    const ls = fakeLocalStorage();
    (globalThis as { localStorage?: unknown }).localStorage = ls;
    ls.data.set('oxy.auth.v1', '{"sessionId":"s"}');
    jest.isolateModules(() => {
      const stores =
        require('../../stdlib/Bloom/stores') as typeof import('../../stdlib/Bloom/stores');
      expect(stores.storageGet('raw', 'bloom.raw', 'oxy.auth.v1')).toBe('{"sessionId":"s"}');
      stores.storageSet('raw', 'bloom.raw', 'oxy.auth.token.v1', '{"accessToken":"t"}');
      expect(ls.data.get('oxy.auth.token.v1')).toBe('{"accessToken":"t"}');
      stores.storageSet('raw', 'bloom.raw', 'oxy.auth.v1', undefined);
      expect(ls.data.has('oxy.auth.v1')).toBe(false);
      // A SecureStore's key keeps its namespace.
      stores.storageSet('secure', 'oxy.auth.v1', 'state', 'x');
      expect(ls.data.get('bloom.secure:oxy.auth.v1:state')).toBe('x');
      expect(stores.storageGet('raw', 'bloom.raw', 'state')).toBeUndefined();
    });
  });

  it('keeps a value in memory when the browser refuses the write', () => {
    (globalThis as { localStorage?: unknown }).localStorage = fakeLocalStorage(true);
    jest.isolateModules(() => {
      const stores =
        require('../../stdlib/Bloom/stores') as typeof import('../../stdlib/Bloom/stores');
      stores.storageSet('raw', 'bloom.raw', 'k', 'v');
      expect(stores.storageGet('raw', 'bloom.raw', 'k')).toBe('v');
    });
  });

  it('is the key-value store under its name where there is no localStorage', () => {
    jest.isolateModules(() => {
      const stores =
        require('../../stdlib/Bloom/stores') as typeof import('../../stdlib/Bloom/stores');
      stores.storageSet('raw', 'bloom.raw', 'k', 'v');
      expect(stores.storageGet('kv', 'bloom.raw', 'k')).toBe('v');
    });
  });
});

describe('PopupWindow on the web', () => {
  let listeners: Listener[];
  let opened: { closed: boolean; close: () => void; location: { href: string } };
  let calls: unknown[][];

  beforeEach(() => {
    jest.useFakeTimers();
    listeners = [];
    calls = [];
    opened = {
      closed: false,
      close: () => {
        opened.closed = true;
      },
      location: { href: '' },
    };
    (globalThis as { window?: unknown }).window = {
      screenX: 100,
      screenY: 50,
      outerWidth: 1000,
      outerHeight: 800,
      open: (...args: unknown[]) => {
        calls.push(args);
        return args[0] === '' ? opened : null;
      },
      addEventListener: (_: string, l: Listener) => listeners.push(l),
      removeEventListener: (_: string, l: Listener) => {
        listeners = listeners.filter((x) => x !== l);
      },
    };
  });
  afterEach(() => {
    jest.useRealTimers();
    delete (globalThis as { window?: unknown }).window;
  });

  const post = (source: unknown, origin: string, data: unknown) => {
    for (const l of listeners) l({ origin, source, data });
  };

  it('opens an empty window centred over the page, then navigates it', () => {
    const id = popupOpen('oxy-bridge', 1, 1);
    expect(id).toBeGreaterThan(0);
    expect(calls[0]).toEqual([
      '',
      'oxy-bridge',
      'popup=yes,width=1,height=1,left=600,top=450,menubar=no,toolbar=no,location=no,status=no',
    ]);
    expect(popupNavigate(id, 'https://auth.oxy.so/bridge?x=1')).toBe(true);
    expect(opened.location.href).toBe('https://auth.oxy.so/bridge?x=1');
    popupClose(id);
    expect(popupIsClosed(id)).toBe(true);
    expect(popupNavigate(id, 'https://a.b')).toBe(false);
  });

  it('hears only its own window, in order, then closed after the grace', async () => {
    const id = popupOpen('oxy-bridge', 1, 1);
    post({ other: true }, 'https://auth.oxy.so', { type: 'noise' });
    post(opened, 'https://auth.oxy.so', { type: 'oxy:bridge:code', code: 'c1', state: 's' });
    post(opened, 'https://evil.example', { type: 'x' });
    await expect(popupNext(id, undefined).then(JSON.parse)).resolves.toEqual({
      kind: 'message',
      origin: 'https://auth.oxy.so',
      data: { type: 'oxy:bridge:code', code: 'c1', state: 's' },
    });
    await expect(popupNext(id, undefined).then(JSON.parse)).resolves.toEqual({
      kind: 'message',
      origin: 'https://evil.example',
      data: { type: 'x' },
    });
    // It posts and closes: the message posted during the grace still comes first.
    const next = popupNext(id, undefined);
    opened.closed = true;
    jest.advanceTimersByTime(250);
    post(opened, 'https://auth.oxy.so', { last: true });
    await expect(next.then(JSON.parse)).resolves.toMatchObject({
      kind: 'message',
      data: { last: true },
    });
    const closed = popupNext(id, undefined);
    jest.advanceTimersByTime(600);
    await expect(closed.then(JSON.parse)).resolves.toEqual({ kind: 'closed' });
    expect(listeners).toHaveLength(0);
  });

  it('stops at a cancellation', async () => {
    const id = popupOpen('w', 10, 10);
    const controller = new AbortController();
    const next = popupNext(id, controller.signal);
    controller.abort();
    await expect(next).rejects.toMatchObject({ name: 'CancellationError' });
  });

  it('is -1 when the browser blocks it, and a URL opens in a new tab with no opener', () => {
    (globalThis as { window?: { open: unknown } }).window = {
      open: (...args: unknown[]) => {
        calls.push(args);
        return null;
      },
    };
    expect(popupOpen('w', 10, 10)).toBe(-1);
    expect(browserOpen('https://oxy.so/help')).toBe(true);
    expect(calls.at(-1)).toEqual(['https://oxy.so/help', '_blank', 'noopener,noreferrer']);
  });

  it('opens nothing off the web', () => {
    delete (globalThis as { window?: unknown }).window;
    expect(popupOpen('w', 10, 10)).toBe(-1);
    expect(browserOpen('https://oxy.so')).toBe(false);
  });
});

describe('Browser.openAuthSession on the web', () => {
  type Page = { closed: boolean; close: () => void; location: { href: string } };
  let popup: Page;
  let page: Record<string, unknown>;
  let calls: unknown[][];

  beforeEach(() => {
    jest.useFakeTimers();
    calls = [];
    popup = {
      closed: false,
      close: () => {
        popup.closed = true;
      },
      location: { href: 'https://provider.example/authorize' },
    };
    page = {
      screenX: 0,
      screenY: 0,
      outerWidth: 1500,
      outerHeight: 1080,
      open: (...args: unknown[]) => {
        calls.push(args);
        return popup;
      },
    };
    (globalThis as { window?: unknown }).window = page;
    (globalThis as { location?: unknown }).location = {
      href: 'https://gemies.ai/settings/connected',
      origin: 'https://gemies.ai',
    };
  });
  afterEach(() => {
    jest.useRealTimers();
    delete (globalThis as { window?: unknown }).window;
    delete (globalThis as { location?: unknown }).location;
  });

  it('opens the provider in a popup and answers the address it comes back to, closing it', async () => {
    const back = authSessionOpen(
      'https://provider.example/authorize?x=1',
      '/settings/connected',
      undefined,
    );
    expect(calls[0]).toEqual([
      'https://provider.example/authorize?x=1',
      'bloom-auth-session',
      'popup=yes,width=500,height=680,left=500,top=200',
    ]);
    // The provider's own page cannot be read (another origin): nothing yet.
    Object.defineProperty(popup, 'location', {
      configurable: true,
      get: () => {
        throw new Error('cross-origin');
      },
    });
    jest.advanceTimersByTime(300);
    // Back at another address of this origin: not the session's.
    Object.defineProperty(popup, 'location', {
      configurable: true,
      value: { href: 'https://gemies.ai/connectors?code=1' },
    });
    jest.advanceTimersByTime(100);
    expect(popup.closed).toBe(false);
    Object.defineProperty(popup, 'location', {
      configurable: true,
      value: { href: 'https://gemies.ai/settings/connected/?code=c1&state=s1' },
    });
    jest.advanceTimersByTime(100);
    await expect(back).resolves.toBe('https://gemies.ai/settings/connected/?code=c1&state=s1');
    expect(popup.closed).toBe(true);
    expect(page.__bloomAuthSession).toBeUndefined();
  });

  it("is handed the address by the popup's own app as it starts", async () => {
    const back = authSessionOpen(
      'https://provider.example/a',
      'https://gemies.ai/settings/connected',
      undefined,
    );
    const take = page.__bloomAuthSession as (href: unknown) => boolean;
    expect(take('https://evil.example/settings/connected?code=x')).toBe(false);
    expect(take('https://gemies.ai/settings/connected?code=c2')).toBe(true);
    await expect(back).resolves.toBe('https://gemies.ai/settings/connected?code=c2');
    expect(take('https://gemies.ai/settings/connected?code=c3')).toBe(false);
  });

  it('is none when the popup closes first, or the browser blocks it', async () => {
    const back = authSessionOpen('https://provider.example/a', '/settings/connected', undefined);
    popup.closed = true;
    jest.advanceTimersByTime(100);
    await expect(back).resolves.toBeUndefined();
    page.open = () => null;
    await expect(
      authSessionOpen('https://provider.example/a', '/x', undefined),
    ).resolves.toBeUndefined();
    delete (globalThis as { window?: unknown }).window;
    await expect(
      authSessionOpen('https://provider.example/a', '/x', undefined),
    ).resolves.toBeUndefined();
  });

  it('stops at a cancellation and closes the popup', async () => {
    const controller = new AbortController();
    const back = authSessionOpen(
      'https://provider.example/a',
      '/settings/connected',
      controller.signal,
    );
    controller.abort();
    await expect(back).rejects.toMatchObject({ name: 'CancellationError' });
    expect(popup.closed).toBe(true);
    expect(page.__bloomAuthSession).toBeUndefined();
  });
});

describe('Browser.origin', () => {
  afterEach(() => {
    delete (globalThis as { location?: unknown }).location;
  });

  it("is the page's origin on the web", () => {
    (globalThis as { location?: unknown }).location = {
      origin: 'https://gemies.ai',
      href: 'https://gemies.ai/c/1?x=2',
    };
    expect(pageOrigin()).toBe('https://gemies.ai');
    (globalThis as { location?: unknown }).location = { origin: 'http://localhost:8081' };
    expect(pageOrigin()).toBe('http://localhost:8081');
  });

  it('is none for an opaque origin and off the web', () => {
    (globalThis as { location?: unknown }).location = { origin: 'null' };
    expect(pageOrigin()).toBeUndefined();
    delete (globalThis as { location?: unknown }).location;
    expect(pageOrigin()).toBeUndefined();
  });
});

describe('Browser.fragment', () => {
  afterEach(() => {
    delete (globalThis as { location?: unknown }).location;
  });

  it("is the page's fragment without its #", () => {
    (globalThis as { location?: unknown }).location = { hash: '#cs=cs_test_secret' };
    expect(pageFragment()).toBe('cs=cs_test_secret');
  });

  it('is none for an empty fragment and off the web', () => {
    (globalThis as { location?: unknown }).location = { hash: '' };
    expect(pageFragment()).toBeUndefined();
    (globalThis as { location?: unknown }).location = { hash: '#' };
    expect(pageFragment()).toBeUndefined();
    delete (globalThis as { location?: unknown }).location;
    expect(pageFragment()).toBeUndefined();
  });
});

describe('Browser.clearFragment', () => {
  afterEach(() => {
    delete (globalThis as { location?: unknown }).location;
    delete (globalThis as { history?: unknown }).history;
  });

  function page(href: string) {
    const url = new URL(href);
    const calls: [unknown, string, string][] = [];
    const state = { bloomNav: { seq: 2, owner: 'page' } };
    (globalThis as { location?: unknown }).location = {
      href,
      pathname: url.pathname,
      search: url.search,
      hash: url.hash,
    };
    (globalThis as { history?: unknown }).history = {
      state,
      replaceState: (...args: [unknown, string, string]) => calls.push(args),
      pushState: () => {
        throw new Error('no entry is added');
      },
    };
    return { calls, state };
  }

  it('replaces the address with its path and query, the entry and its state kept', () => {
    const { calls, state } = page(
      'https://accounts.example.com/authorize?client_id=a&x=1#t=one-use',
    );
    pageClearFragment();
    expect(calls).toEqual([[state, '', '/authorize?client_id=a&x=1']]);
  });

  it('drops a bare # too', () => {
    const { calls } = page('https://accounts.example.com/login#');
    pageClearFragment();
    expect(calls.map((call) => call[2])).toEqual(['/login']);
  });

  it('does nothing without a fragment, off the web, or when the browser refuses', () => {
    const { calls } = page('https://accounts.example.com/login?next=%2F');
    pageClearFragment();
    expect(calls).toEqual([]);
    (globalThis as { history?: unknown }).history = {
      state: null,
      replaceState: () => {
        throw new Error('SecurityError');
      },
    };
    (globalThis as { location?: unknown }).location = {
      href: 'https://a.example/#x',
      pathname: '/',
      search: '',
    };
    expect(() => pageClearFragment()).not.toThrow();
    delete (globalThis as { location?: unknown }).location;
    delete (globalThis as { history?: unknown }).history;
    expect(() => pageClearFragment()).not.toThrow();
  });
});

describe('AppLifecycle on the web', () => {
  afterEach(() => {
    delete (globalThis as { document?: unknown }).document;
  });

  it('follows the page visibility, from now on, until stopped', () => {
    let listener: (() => void) | undefined;
    const doc = {
      visibilityState: 'visible',
      addEventListener: (_: string, l: () => void) => {
        listener = l;
      },
      removeEventListener: () => {
        listener = undefined;
      },
    };
    (globalThis as { document?: unknown }).document = doc;
    const seen: boolean[] = [];
    const stop = observeAppForeground((front) => seen.push(front));
    expect(appIsForeground()).toBe(true);
    doc.visibilityState = 'hidden';
    listener?.();
    listener?.();
    doc.visibilityState = 'visible';
    listener?.();
    expect(seen).toEqual([false, true]);
    stop();
    expect(listener).toBeUndefined();
  });

  it('is always in front with no document', () => {
    expect(appIsForeground()).toBe(true);
    expect(typeof observeAppForeground(() => {})).toBe('function');
  });
});

describe('SecureRandom', () => {
  it('draws bytes from crypto.getRandomValues, past its quota', () => {
    const bytes = secureRandomBytes(70000);
    expect(bytes).toHaveLength(70000);
    expect(bytes.every((b) => Number.isInteger(b) && b >= 0 && b <= 255)).toBe(true);
    expect(new Set(bytes.slice(0, 64)).size).toBeGreaterThan(16);
  });

  it('refuses a platform without a secure generator', () => {
    const saved = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
    Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true });
    try {
      expect(() => secureRandomBytes(4)).toThrow('crypto.getRandomValues');
    } finally {
      if (saved) Object.defineProperty(globalThis, 'crypto', saved);
    }
  });
});

describe("Browser's reads of a served page on the web", () => {
  afterEach(() => {
    delete (globalThis as { localStorage?: unknown }).localStorage;
    delete (globalThis as { document?: unknown }).document;
  });

  it("reads the remembered sign-in and the server's language, and takes its frame out", () => {
    const attributes = new Map<string, string>([['lang', 'es']]);
    const remove = jest.fn();
    Object.assign(globalThis, {
      localStorage: fakeLocalStorage(),
      document: {
        documentElement: {
          getAttribute: (name: string) => attributes.get(name) ?? null,
          setAttribute: (name: string, value: string) => attributes.set(name, value),
          removeAttribute: (name: string) => attributes.delete(name),
        },
        querySelector: () => ({ remove }),
      },
    });

    expect(pageRemembersSignedIn()).toBe(false);
    pageSignedIn(true);
    expect(pageRemembersSignedIn()).toBe(true);

    // A `lang` the server did not mark is the app's own.
    expect(pageServedLanguage()).toBeUndefined();
    attributes.set('data-bloom-lang', 'server');
    expect(pageServedLanguage()).toBe('es');

    // The interface language the server asked for is its own mark, never the content's `lang`.
    expect(pageInterfaceLanguage()).toBeUndefined();
    attributes.set('data-bloom-ui-lang', 'ca');
    expect(pageInterfaceLanguage()).toBe('ca');
    expect(pageServedLanguage()).toBe('es');

    pageRemoveServedFrame();
    expect(remove).toHaveBeenCalledTimes(1);
  });
});
