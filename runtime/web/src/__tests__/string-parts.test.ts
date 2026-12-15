/** @jest-environment jsdom */
// A web build's strings, split by the chunks that show them (`bloom build web`, the compiler's `dom/strings.rs`): the first load registers
// the strings its first screen can show, and every other chunk waits for its own before it runs (`await globalThis.__bloomStrings?.(…)`,
// the standard library's `loadStrings`), so a view never draws a key; a language chosen later brings the strings of every chunk shown.
import { $lazyView, loadViews } from '../route-views';
import { mount, Text } from '../index';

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

const files: Record<string, unknown> = {
  '/locales/en.1.json': { 'feed.title': 'Home' },
  '/locales/es.1.json': { 'feed.title': 'Inicio' },
  '/locales/p1/en/abc.json': { 'post.reply': 'Reply' },
  '/locales/p1/es/abc.json': { 'post.reply': 'Responder' },
};
const asked: string[] = [];

beforeAll(() => {
  (globalThis as { fetch?: unknown }).fetch = (url: string) => {
    asked.push(url);
    const body = files[url];
    return Promise.resolve({
      ok: body !== undefined,
      status: body === undefined ? 404 : 200,
      json: () => Promise.resolve(body),
    });
  };
  std.registerCatalogSources({ en: 'locales/en.1.json', es: 'locales/es.1.json' });
  std.registerCatalog('en', files['/locales/en.1.json']);
  std.registerStringParts({ d: 'locales/p1', c: ['abc'] });
  std.setPreferredLocale('en');
});

test("a chunk's view draws once its strings are in, never its key", async () => {
  // What a chunk of the build runs first, then its view.
  const Post = $lazyView('StringsPost', async () => {
    await (globalThis as { __bloomStrings?: (chunk: string) => Promise<void> }).__bloomStrings?.(
      'abc',
    );
    return { StringsPost: () => Text(std.localize('post.reply', {}, undefined)) };
  });
  // A chunk with no strings of its own asks for nothing.
  await (globalThis as { __bloomStrings?: (chunk: string) => Promise<void> }).__bloomStrings?.(
    'none',
  );
  expect(asked).toEqual([]);
  await loadViews(['StringsPost']);
  const root = document.body.appendChild(document.createElement('div'));
  mount(() => Post({}), root);
  expect(root.textContent).toBe('Reply');
  expect(asked).toEqual(['/locales/p1/en/abc.json']);
  // The first load's strings stay beside a chunk's.
  expect(std.localize('feed.title', {}, undefined)).toBe('Home');
});

test('a language chosen later brings the strings of every chunk shown, then changes in one go', async () => {
  std.setPreferredLocale('es');
  // Not applied until both the language's first strings and the shown chunk's are in.
  expect(std.localize('post.reply', {}, undefined)).toBe('Reply');
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setTimeout(resolve, 0));
  expect(asked).toContain('/locales/es.1.json');
  expect(asked).toContain('/locales/p1/es/abc.json');
  expect(std.localize('post.reply', {}, undefined)).toBe('Responder');
  expect(std.localize('feed.title', {}, undefined)).toBe('Inicio');
});

test("a chunk shown while a language's strings are on their way has that language's strings when it is applied", async () => {
  // A third language whose strings of a chunk already shown are slow; a chunk shown in the meantime reads the language then shown.
  files['/locales/ca.1.json'] = { 'feed.title': 'Inici' };
  files['/locales/p1/ca/late.json'] = { 'late.word': 'Tard' };
  files['/locales/p1/ca/abc.json'] = { 'post.reply': 'Respon' };
  files['/locales/p1/es/late.json'] = { 'late.word': 'Tarde' };
  std.registerCatalogSources({
    en: 'locales/en.1.json',
    es: 'locales/es.1.json',
    ca: 'locales/ca.1.json',
  });
  std.registerStringParts({ d: 'locales/p1', c: ['abc', 'late'] });
  let release: (() => void) | undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const fetchNow = (globalThis as { fetch: (url: string) => Promise<unknown> }).fetch;
  (globalThis as { fetch?: unknown }).fetch = (url: string) =>
    url === '/locales/p1/ca/abc.json' ? gate.then(() => fetchNow(url)) : fetchNow(url);
  std.setPreferredLocale('ca');
  // The chunk is shown after the catalog came and the parts of the chunks shown then were asked for, while one is still held back: it
  // reads the language shown now (`es`).
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setTimeout(resolve, 0));
  await (globalThis as { __bloomStrings?: (chunk: string) => Promise<void> }).__bloomStrings?.(
    'late',
  );
  expect(std.localize('late.word', {}, undefined)).toBe('Tarde');
  release?.();
  for (let i = 0; i < 10; i++) await new Promise((resolve) => setTimeout(resolve, 0));
  // Applied: Catalan's strings of every chunk shown, the late one included.
  expect(asked).toContain('/locales/p1/ca/late.json');
  expect(std.localize('late.word', {}, undefined)).toBe('Tard');
  expect(std.localize('feed.title', {}, undefined)).toBe('Inici');
  (globalThis as { fetch?: unknown }).fetch = fetchNow;
});
