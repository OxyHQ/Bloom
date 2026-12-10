/** @jest-environment jsdom */
// The document's head claimed by the views drawn (`document-head.ts`): the newest claim shows, a claim let go shows the one under it or the head as it
// was, the tags a claim makes are its own, and a value that reads state is followed.

import { headClaims } from '../document-head';
import { keepAlive } from '../navigator';
import {
  $r,
  $signal,
  $switch,
  m$documentLanguage,
  m$documentLink,
  m$documentMeta,
  m$documentStructuredData,
  m$documentTitle,
  mount,
  Text,
  VStack,
} from '../index';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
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

const meta = (selector: string) => document.head.querySelector(selector);

beforeEach(() => {
  document.head.innerHTML =
    '<title>Mention</title><meta name="description" content="A network"><link rel="canonical" href="https://mention.earth/">';
  document.title = 'Mention';
  document.documentElement.setAttribute('lang', 'en');
});
afterEach(() => {
  for (const dispose of disposers.splice(0)) dispose();
  for (const host of hosts.splice(0)) host.remove();
});

describe('the title', () => {
  it('is the view’s while it is drawn, and the head’s own when it goes away', () => {
    const dispose = draw(() => m$documentTitle(Text('x'), 'Pepe (@pepe) · Mention'));
    expect(document.title).toBe('Pepe (@pepe) · Mention');
    dispose();
    expect(document.title).toBe('Mention');
    expect(headClaims()).toBe(0);
  });

  it('follows what it reads', async () => {
    const [name, setName] = $signal('Loading');
    draw(() =>
      m$documentTitle(
        Text('x'),
        $r(() => `${name()} · Mention`),
      ),
    );
    expect(document.title).toBe('Loading · Mention');
    setName('Pepe');
    await settle();
    expect(document.title).toBe('Pepe · Mention');
  });

  it('is the newest claim’s, and the one under it comes back when it goes', () => {
    draw(() => m$documentTitle(Text('screen'), 'Home'));
    const top = draw(() => m$documentTitle(Text('panel'), 'Profile'));
    expect(document.title).toBe('Profile');
    top();
    expect(document.title).toBe('Home');
  });

  it('claims nothing for none: the value under it shows', () => {
    draw(() => m$documentTitle(Text('screen'), 'Home'));
    draw(() => m$documentTitle(Text('panel'), undefined));
    expect(document.title).toBe('Home');
  });

  it('goes with a branch that ends, as a screen that is replaced', async () => {
    const [on, setOn] = $signal(0);
    draw(() =>
      VStack(
        $switch(
          () => on(),
          [() => m$documentTitle(Text('a'), 'Explore'), () => m$documentTitle(Text('b'), 'Search')],
        ),
      ),
    );
    expect(document.title).toBe('Explore');
    setOn(1);
    await settle();
    expect(document.title).toBe('Search');
  });
});

describe('a tag of the head', () => {
  it('changes the one the head had, and puts it back', () => {
    const dispose = draw(() => m$documentMeta(Text('x'), 'description', 'Pepe on Mention'));
    expect(meta('meta[name="description"]')?.getAttribute('content')).toBe('Pepe on Mention');
    expect(document.head.querySelectorAll('meta[name="description"]')).toHaveLength(1);
    dispose();
    expect(meta('meta[name="description"]')?.getAttribute('content')).toBe('A network');
  });

  it('makes the one it did not have, with its own mark, and removes it with the last claim', () => {
    const first = draw(() => m$documentMeta(Text('x'), 'robots', 'noindex'));
    const second = draw(() => m$documentMeta(Text('y'), 'robots', 'nofollow'));
    const robots = meta('meta[name="robots"]');
    expect(robots?.getAttribute('content')).toBe('nofollow');
    expect(robots?.hasAttribute('data-bloom-head')).toBe(true);
    second();
    expect(meta('meta[name="robots"]')?.getAttribute('content')).toBe('noindex');
    first();
    expect(meta('meta[name="robots"]')).toBeNull();
  });

  it('is `property` for Open Graph and `name` for the rest', () => {
    draw(() =>
      m$documentMeta(m$documentMeta(Text('x'), 'og:title', 'Pepe'), 'twitter:card', 'summary'),
    );
    expect(meta('meta[property="og:title"]')?.getAttribute('content')).toBe('Pepe');
    expect(meta('meta[name="twitter:card"]')?.getAttribute('content')).toBe('summary');
    expect(meta('meta[name="og:title"]')).toBeNull();
  });

  it('is a link, the canonical one the head had changed and put back', () => {
    const dispose = draw(() =>
      m$documentLink(Text('x'), 'canonical', 'https://mention.earth/@pepe'),
    );
    expect(meta('link[rel="canonical"]')?.getAttribute('href')).toBe('https://mention.earth/@pepe');
    dispose();
    expect(meta('link[rel="canonical"]')?.getAttribute('href')).toBe('https://mention.earth/');
  });

  it('removes the attribute the head never had when the claim goes, and keeps the tag', () => {
    document.head.insertAdjacentHTML('beforeend', '<meta name="robots">');
    const dispose = draw(() => m$documentMeta(Text('x'), 'robots', 'noindex'));
    expect(meta('meta[name="robots"]')?.getAttribute('content')).toBe('noindex');
    dispose();
    expect(meta('meta[name="robots"]')?.hasAttribute('content')).toBe(false);
  });
});

describe('the language', () => {
  it('is the page’s while the view is drawn', () => {
    const dispose = draw(() => m$documentLanguage(Text('x'), 'es'));
    expect(document.documentElement.getAttribute('lang')).toBe('es');
    dispose();
    expect(document.documentElement.getAttribute('lang')).toBe('en');
  });
});

describe('structured data', () => {
  it('is a script of its own for each claim, in the head while its view is', () => {
    const person = draw(() => m$documentStructuredData(Text('x'), '{"@type":"Person"}'));
    draw(() => m$documentStructuredData(Text('y'), '{"@type":"BreadcrumbList"}'));
    const scripts = () => [...document.head.querySelectorAll('script[type="application/ld+json"]')];
    expect(scripts().map((script) => script.textContent)).toEqual([
      '{"@type":"Person"}',
      '{"@type":"BreadcrumbList"}',
    ]);
    person();
    expect(scripts().map((script) => script.textContent)).toEqual(['{"@type":"BreadcrumbList"}']);
  });

  it('follows what it reads, and none takes it out', async () => {
    const [json, setJson] = $signal<string | undefined>('{"a":1}');
    draw(() =>
      m$documentStructuredData(
        Text('x'),
        $r(() => json()),
      ),
    );
    expect(document.head.querySelector('script[type="application/ld+json"]')?.textContent).toBe(
      '{"a":1}',
    );
    setJson(undefined);
    await settle();
    expect(document.head.querySelector('script[type="application/ld+json"]')).toBeNull();
  });
});

describe('a covered screen', () => {
  it('claims nothing while it is covered, and claims again in front', async () => {
    const page = document.createElement('div');
    document.body.appendChild(page);
    hosts.push(page);
    // A profile, then a post pushed over it: the stack keeps the profile alive and covered (`keepAlive`).
    const profile = keepAlive(page, 'screen', null, () =>
      m$documentStructuredData(
        m$documentLink(
          m$documentMeta(
            m$documentTitle(Text('profile'), 'Pepe (@pepe) on Mention'),
            'description',
            'His bio',
          ),
          'canonical',
          'https://mention.org/@pepe',
        ),
        '{"@type":"ProfilePage"}',
      ),
    );
    disposers.push(() => profile.dispose());
    expect(meta('link[rel=canonical]')?.getAttribute('href')).toBe('https://mention.org/@pepe');
    profile.cover();
    await settle();
    const post = keepAlive(page, 'screen', null, () =>
      m$documentMeta(
        m$documentTitle(Text('post'), 'Pepe on Mention'),
        'robots',
        'noindex,nofollow',
      ),
    );
    disposers.push(() => post.dispose());
    // The post's head alone: the profile's canonical, description and structured data are not the post's.
    expect(document.title).toBe('Pepe on Mention');
    expect(meta('meta[name=robots]')?.getAttribute('content')).toBe('noindex,nofollow');
    expect(meta('link[rel=canonical]')?.getAttribute('href')).toBe('https://mention.earth/');
    expect(meta('meta[name=description]')?.getAttribute('content')).toBe('A network');
    expect(document.head.querySelector('script[type="application/ld+json"]')).toBeNull();
    // Back: the post goes, the profile is in front and claims again.
    post.dispose();
    profile.uncover();
    await settle();
    expect(document.title).toBe('Pepe (@pepe) on Mention');
    expect(meta('link[rel=canonical]')?.getAttribute('href')).toBe('https://mention.org/@pepe');
    expect(meta('meta[name=description]')?.getAttribute('content')).toBe('His bio');
    expect(meta('meta[name=robots]')).toBeNull();
    expect(document.head.querySelector('script[type="application/ld+json"]')?.textContent).toBe(
      '{"@type":"ProfilePage"}',
    );
  });
});

describe('the app around its screens', () => {
  it('says what a page says unless its screen says otherwise, whichever claimed first', async () => {
    const page = document.createElement('div');
    document.body.appendChild(page);
    hosts.push(page);
    // A stack builds its first screen (Home, which says `index,follow`) before the layout's modifier on the stack claims `noindex`.
    const home = keepAlive(page, 'screen', null, () =>
      m$documentMeta(
        m$documentTitle(Text('home'), 'Mention: a social network'),
        'robots',
        'index,follow',
      ),
    );
    disposers.push(() => home.dispose());
    draw(() => m$documentMeta(Text('layout'), 'robots', 'noindex'));
    expect(meta('meta[name=robots]')?.getAttribute('content')).toBe('index,follow');
    // A screen that says no robots of its own: the app's `noindex`.
    home.cover();
    const lists = keepAlive(page, 'screen', null, () =>
      m$documentTitle(Text('lists'), 'Lists - Mention'),
    );
    disposers.push(() => lists.dispose());
    await settle();
    expect(document.title).toBe('Lists - Mention');
    expect(meta('meta[name=robots]')?.getAttribute('content')).toBe('noindex');
    // Back to Home: its own robots again.
    lists.dispose();
    home.uncover();
    await settle();
    expect(meta('meta[name=robots]')?.getAttribute('content')).toBe('index,follow');
    expect(document.title).toBe('Mention: a social network');
  });
});
