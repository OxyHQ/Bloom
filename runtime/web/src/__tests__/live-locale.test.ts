/** @jest-environment jsdom */
// A change of language redraws every localized string and formatted date where it is, in one flush, with nothing mounted again:
// the standard library's `localize`, `preferredLocale` and formats read the DOM runtime's locale signal (`locale.ts`), as the web
// build wires it (`stdlib/Bloom/locale-signal.web.ts`).
import { $r, $signal, mount, TextField, Text, VStack } from '../index';

jest.mock('../../../../stdlib/Bloom/text', () => jest.requireActual('../../text/text'), {
  virtual: true,
});
jest.mock('../../../../stdlib/Bloom/locale-signal', () => {
  const { localeChanged, localeRead } = jest.requireActual('../locale');
  const { provideCatalogLookup } = jest.requireActual('../bloom-words');
  return { localeChanged, trackLocale: localeRead, provideCatalogLookup };
});

// eslint-disable-next-line @typescript-eslint/no-require-imports
const std =
  require('../../../../stdlib/Bloom/runtime') as typeof import('../../../../stdlib/Bloom/runtime');

const flush = () => new Promise<void>((resolve) => queueMicrotask(resolve));

test('a change of language redraws strings, helpers’ strings and dates in place, in one flush', async () => {
  std.registerCatalog('en', {
    'feed.title': 'Home',
    'feed.count': { one: '{count} post', other: '{count} posts' },
  });
  std.registerCatalog('es', {
    'feed.title': 'Inicio',
    'feed.count': { one: '{count} publicación', other: '{count} publicaciones' },
  });
  std.registerCatalog('ar', { 'feed.title': 'الرئيسية' });
  std.setPreferredLocale('en');
  // A helper outside any view: it reads no state, so only the locale makes it draw again.
  const title = () => std.localize('feed.title', {}, undefined);
  const day = Date.UTC(2026, 10, 26, 12);
  const root = document.body.appendChild(document.createElement('div'));
  const [draft, setDraft] = $signal('typed');
  const dispose = mount(
    () =>
      VStack(
        Text($r(() => title())),
        Text($r(() => std.localize('feed.count', {}, 3))),
        Text($r(() => std.formatDate(day, '', 'long', 'omitted', 'UTC'))),
        TextField([draft, setDraft], 'Draft'),
      ),
    root,
  );
  try {
    const [heading, count, date] = [...root.querySelectorAll('.bl-text')] as HTMLElement[];
    const input = root.querySelector('input')!;
    expect(heading!.textContent).toBe('Home');
    expect(count!.textContent).toBe('3 posts');
    expect(date!.textContent).toBe('November 26, 2026');
    expect(document.documentElement.lang).toBe('en');

    std.setPreferredLocale('es');
    await flush();
    expect(heading!.textContent).toBe('Inicio');
    expect(count!.textContent).toBe('3 publicaciones');
    expect(date!.textContent).toBe('26 de noviembre de 2026');
    // Nothing was mounted again: the same nodes, and what the reader typed is still there.
    expect(root.querySelectorAll('.bl-text')[0]).toBe(heading);
    expect(root.querySelector('input')).toBe(input);
    expect(input.value).toBe('typed');
    expect(document.documentElement.lang).toBe('es');
    expect(document.documentElement.dir).toBe('ltr');

    std.setPreferredLocale('ar');
    await flush();
    expect(heading!.textContent).toBe('الرئيسية');
    expect(document.documentElement.dir).toBe('rtl');
  } finally {
    dispose();
    root.remove();
    std.setPreferredLocale('');
  }
});

test('a preferred locale whose catalog is not loaded changes once it arrives, never through the fallback’s words', async () => {
  std.registerCatalogSources({ en: 'locales/en.json', fr: 'locales/fr.json' });
  let arrive: (catalog: unknown) => void = () => {};
  const fetched: string[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = ((url: string) => {
    fetched.push(String(url));
    return new Promise((resolve) => {
      arrive = (catalog) => resolve({ ok: true, json: () => Promise.resolve(catalog) } as Response);
    });
  }) as typeof fetch;
  std.setPreferredLocale('en');
  const root = document.body.appendChild(document.createElement('div'));
  const dispose = mount(() => Text($r(() => std.localize('feed.title', {}, undefined))), root);
  try {
    expect(root.textContent).toBe('Home');
    std.setPreferredLocale('fr');
    await flush();
    // Still the language it was, whole, while French loads.
    expect(fetched).toEqual(['/locales/fr.json']);
    expect(root.textContent).toBe('Home');
    expect(std.preferredLocale()).toBe('en');
    arrive({ 'feed.title': 'Accueil' });
    for (let i = 0; i < 5; i++) await flush();
    expect(std.preferredLocale()).toBe('fr');
    expect(root.textContent).toBe('Accueil');
  } finally {
    dispose();
    root.remove();
    globalThis.fetch = realFetch;
  }
});
