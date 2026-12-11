/** @jest-environment jsdom */
// The server's head of the first address (`document-head.ts`, ADR 0013): while the page is at the address it was served for, a claim of
// something a `data-bloom-head="server"` tag says is held; at another address the server's tags go, the title is the newest claim's (else
// the app's own, `data-bloom-static-title`) and the held claims show.

import {
  m$documentLanguage,
  m$documentLink,
  m$documentMeta,
  m$documentStructuredData,
  m$documentTitle,
  mount,
  Text,
} from '../index';
import { localeChanged } from '../locale';
import { addressChanged } from '../page-address';
import { resetServerHead } from '../server-head';

const hosts: HTMLElement[] = [];
const disposers: (() => void)[] = [];

function draw(build: () => unknown): () => void {
  const host = document.createElement('div');
  document.body.appendChild(host);
  hosts.push(host);
  const dispose = mount(build as never, host);
  disposers.push(dispose);
  return dispose;
}

const SERVER_HEAD =
  '<title data-bloom-head="server" data-bloom-static-title="Mention">Nate on Mention: "Hello"</title>' +
  '<meta data-bloom-head="server" name="description" content="Hello world">' +
  '<meta data-bloom-head="server" name="robots" content="noindex,nofollow">' +
  '<meta data-bloom-head="server" property="og:title" content="Nate">' +
  '<link data-bloom-head="server" rel="canonical" href="https://mention.org/p/1">' +
  '<script data-bloom-head="server" type="application/ld+json">{"@type":"SocialMediaPosting"}</script>' +
  '<meta name="theme-color" content="#fff">';

function go(path: string): void {
  history.pushState({}, '', path);
  addressChanged();
}

beforeEach(() => {
  history.replaceState({}, '', '/p/1');
  document.head.innerHTML = SERVER_HEAD;
  document.documentElement.setAttribute('lang', 'en');
  document.documentElement.removeAttribute('data-bloom-lang');
  resetServerHead();
});
afterEach(() => {
  for (const dispose of disposers.splice(0)) dispose();
  for (const host of hosts.splice(0)) host.remove();
  history.replaceState({}, '', '/');
});

const content = (selector: string) =>
  document.head.querySelector(selector)?.getAttribute('content') ?? null;

it('is the page’s at the address it was served for, whatever the views claim', () => {
  draw(() =>
    m$documentLink(
      m$documentMeta(
        m$documentMeta(m$documentTitle(Text('x'), 'Post · Mention'), 'robots', 'index,follow'),
        'description',
        'mine',
      ),
      'canonical',
      'https://beta.mention.org/p/1',
    ),
  );
  expect(document.title).toBe('Nate on Mention: "Hello"');
  expect(content('meta[name="robots"]')).toBe('noindex,nofollow');
  expect(content('meta[name="description"]')).toBe('Hello world');
  expect(document.head.querySelectorAll('meta[name="description"]')).toHaveLength(1);
  expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
    'https://mention.org/p/1',
  );
});

it('is the page’s again when the router writes the same address (decoded, a trailing slash)', () => {
  draw(() => m$documentTitle(Text('x'), 'Post · Mention'));
  go('/p/1/');
  history.replaceState({}, '', '/p/%31');
  addressChanged();
  expect(document.title).toBe('Nate on Mention: "Hello"');
});

it('goes at another address: the claims show and what nobody claims is gone', () => {
  draw(() =>
    m$documentMeta(
      m$documentTitle(Text('x'), 'Pepe (@pepe) · Mention'),
      'description',
      'Pepe’s page',
    ),
  );
  go('/@pepe');
  expect(document.title).toBe('Pepe (@pepe) · Mention');
  expect(content('meta[name="description"]')).toBe('Pepe’s page');
  expect(document.head.querySelector('meta[name="robots"]')).toBeNull();
  expect(document.head.querySelector('meta[property="og:title"]')).toBeNull();
  expect(document.head.querySelector('link[rel="canonical"]')).toBeNull();
  expect(document.head.querySelector('script[type="application/ld+json"]')).toBeNull();
  expect(document.head.querySelectorAll('[data-bloom-head="server"]')).toHaveLength(0);
  // The app's own head stays.
  expect(content('meta[name="theme-color"]')).toBe('#fff');
});

it('leaves the app’s own title when no view claims one, and a claim let go later shows it too', () => {
  const dispose = draw(() => m$documentTitle(Text('x'), 'Pepe · Mention'));
  go('/explore');
  expect(document.title).toBe('Pepe · Mention');
  dispose();
  expect(document.title).toBe('Mention');
  expect(document.querySelectorAll('title')).toHaveLength(1);
  expect(document.querySelector('title')?.hasAttribute('data-bloom-static-title')).toBe(false);
});

it('the app’s own title when nothing claims one at the next address', () => {
  go('/explore');
  expect(document.title).toBe('Mention');
});

it('holds a view’s structured data while the server’s is the page’s', () => {
  draw(() => m$documentStructuredData(Text('x'), '{"@type":"ProfilePage"}'));
  const scripts = () =>
    [...document.head.querySelectorAll('script[type="application/ld+json"]')].map(
      (s) => s.textContent,
    );
  expect(scripts()).toEqual(['{"@type":"SocialMediaPosting"}']);
  go('/@nate');
  expect(scripts()).toEqual(['{"@type":"ProfilePage"}']);
});

it('follows the browser’s Back as well', () => {
  draw(() => m$documentTitle(Text('x'), 'Explore · Mention'));
  history.pushState({}, '', '/explore');
  window.dispatchEvent(new PopStateEvent('popstate', { state: {} }));
  expect(document.title).toBe('Explore · Mention');
});

it('claims what the server did not say, from the start', () => {
  draw(() => m$documentMeta(Text('x'), 'og:image', 'https://cdn/x.png'));
  expect(content('meta[property="og:image"]')).toBe('https://cdn/x.png');
});

it('is nothing to a page served with no server head', () => {
  document.head.innerHTML = '<title>Mention</title><meta name="description" content="A network">';
  document.title = 'Mention';
  resetServerHead();
  draw(() => m$documentMeta(m$documentTitle(Text('x'), 'Post · Mention'), 'description', 'mine'));
  expect(document.title).toBe('Post · Mention');
  expect(content('meta[name="description"]')).toBe('mine');
});

it('keeps the server’s content language over the app’s locale at that address, then the app’s is the page’s', () => {
  document.documentElement.setAttribute('lang', 'es');
  document.documentElement.setAttribute('data-bloom-lang', 'server');
  resetServerHead();
  localeChanged('en');
  expect(document.documentElement.getAttribute('lang')).toBe('es');
  go('/explore');
  expect(document.documentElement.getAttribute('lang')).toBe('en');
  expect(document.documentElement.hasAttribute('data-bloom-lang')).toBe(false);
  // The app's locale is the page's language from then on.
  localeChanged('fr');
  expect(document.documentElement.getAttribute('lang')).toBe('fr');
});

it('holds a view’s language claim under the server’s, and shows it once the page has left', () => {
  document.documentElement.setAttribute('lang', 'es');
  document.documentElement.setAttribute('data-bloom-lang', 'server');
  resetServerHead();
  localeChanged('en');
  draw(() => m$documentLanguage(Text('x'), 'de'));
  expect(document.documentElement.getAttribute('lang')).toBe('es');
  go('/explore');
  expect(document.documentElement.getAttribute('lang')).toBe('de');
});

it('a page served with only its content language still lets it go', () => {
  document.head.innerHTML = '<title>Mention</title>';
  document.documentElement.setAttribute('lang', 'pt');
  document.documentElement.setAttribute('data-bloom-lang', 'server');
  resetServerHead();
  localeChanged('en');
  expect(document.documentElement.getAttribute('lang')).toBe('pt');
  go('/explore');
  expect(document.documentElement.getAttribute('lang')).toBe('en');
});
