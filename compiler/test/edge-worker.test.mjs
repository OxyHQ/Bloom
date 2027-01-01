// The Worker of a Bloom web app (crates/bloomc/src/dom/edge-worker.js, ADR 0013), driven with a fake asset server, a fake document
// origin and a fake edge cache: what each address is answered with, its status and its head.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterEach, test } from 'node:test';

const source = readFileSync(
  new URL('../crates/bloomc/src/dom/edge-worker.js', import.meta.url),
  'utf8',
);
const { createWorker } = await import(`data:text/javascript,${encodeURIComponent(source)}`);

const SHELL =
  '<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><title>Mention</title>' +
  '<meta name="description" content="The app"><meta name="theme-color" content="#fff">' +
  '<meta property="og:title" content="Mention"><meta name="twitter:card" content="summary">' +
  '<link rel="canonical" href="https://mention.org/"><link rel="manifest" href="/manifest.webmanifest">' +
  '<script>document.querySelectorAll("meta[name=theme-color]")</script></head>' +
  '<body><noscript>Turn on JavaScript.</noscript><div id="root"></div><script src="/entry.js"></script></body></html>';

const ROUTES = [
  '/',
  '/p/:id',
  '/@:username',
  '/@:username/media',
  '/search/:query?',
  '/watch/:id/:mediaIndex?',
];
const DOCUMENTS = { origin: 'https://api.mention.org', host: 'mention.org' };

/** The build's files; every address asked of it is recorded. */
function assets(files = {}) {
  const asked = [];
  const all = {
    '/': [SHELL, 'text/html'],
    '/entry.js': ['x()', 'text/javascript'],
    '/chunk-abc123.js': ['y()', 'text/javascript'],
    ...files,
  };
  return {
    asked,
    ASSETS: {
      async fetch(request) {
        const { pathname } = new URL(request.url);
        asked.push(pathname);
        const file = all[pathname];
        if (!file) return new Response('', { status: 404 });
        return new Response(file[0], { headers: { 'content-type': file[1] } });
      },
    },
  };
}

/** The origin: `answer(url, init)` gives each answer; every request is recorded. */
function origin(answer) {
  const asked = [];
  globalThis.fetch = async (url, init) => {
    asked.push({ url: String(url), headers: new Headers(init?.headers), method: init?.method });
    return answer(String(url), init);
  };
  return asked;
}

function parts(body, { status = 200, headers = {} } = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/vnd.bloom.document+json', ...headers },
  });
}

function get(path, { host = 'mention.org', method = 'GET', accept = 'text/html' } = {}) {
  return new Request(`https://${host}${path}`, {
    method,
    headers: { accept, 'cf-connecting-ip': '203.0.113.9' },
  });
}

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
  delete globalThis.caches;
});

const POST_HEAD =
  '<title data-mention-seo="true" data-bloom-head="server">Nate on Mention: "Hello"</title>' +
  '<meta data-bloom-head="server" name="description" content="Hello world">' +
  '<meta data-bloom-head="server" name="robots" content="index,follow">' +
  '<link data-bloom-head="server" rel="canonical" href="https://mention.org/p/1">' +
  '<script data-bloom-head="server" type="application/ld+json">{"@type":"SocialMediaPosting"}</script>';

test("a page is the build's page with the origin's head, body and noscript in it", async () => {
  const files = assets();
  const asked = origin(() =>
    parts(
      {
        document: 'page',
        head: POST_HEAD,
        body: '<div id="mention-prerender">Hello</div>',
        noscript: 'Hello world',
        lang: 'es',
      },
      {
        headers: {
          'cache-control': 'public, max-age=60, s-maxage=300',
          vary: 'Accept, X-Bloom-Document',
          'content-security-policy': "default-src 'none'",
          'set-cookie': 'a=b',
        },
      },
    ),
  );
  const response = await createWorker({ documents: DOCUMENTS, routes: ROUTES }).fetch(
    get('/p/1?x=1'),
    files,
  );
  assert.equal(response.status, 200);
  const html = await response.text();
  // The origin was asked for this page's parts, as the public host's.
  assert.equal(asked[0].url, 'https://api.mention.org/p/1?x=1');
  assert.equal(asked[0].headers.get('x-bloom-document'), 'parts');
  assert.equal(asked[0].headers.get('x-forwarded-host'), 'mention.org');
  assert.equal(asked[0].headers.get('x-forwarded-for'), '203.0.113.9');
  // Its head replaces the build's own title, description, robots, Open Graph, Twitter, canonical; the title is the server's
  // alone (the app's own is in the entry, `__bloomApp.title`), with no mark of the build's.
  assert.match(
    html,
    /<title data-mention-seo="true" data-bloom-head="server">Nate on Mention: "Hello"<\/title>/,
  );
  assert.doesNotMatch(html, /data-bloom-static-title/);
  assert.equal(html.match(/<title/g).length, 1);
  assert.doesNotMatch(html, /content="The app"/);
  assert.doesNotMatch(html, /og:title/);
  assert.doesNotMatch(html, /twitter:card/);
  assert.doesNotMatch(html, /href="https:\/\/mention.org\/"/);
  assert.match(
    html,
    /<link data-bloom-head="server" rel="canonical" href="https:\/\/mention.org\/p\/1">/,
  );
  assert.match(html, /SocialMediaPosting"}<\/script><style>\[data-bloom-origin-frame\]/);
  // What the build's head has for itself stays.
  assert.match(html, /name="theme-color"/);
  assert.match(html, /rel="manifest"/);
  // The content's language, marked as the server's so the runtime keeps it over the app's locale at this address.
  assert.match(html, /<html data-bloom-lang="server" lang="es">/);
  assert.match(
    html,
    /<body><div data-bloom-origin-frame><div id="mention-prerender">Hello<\/div><\/div><noscript>Hello world<\/noscript><div id="root">/,
  );
  // The page names this release's chunks: the browser revalidates it; the origin's lifetime is the edge's.
  assert.equal(response.headers.get('cache-control'), 'no-cache');
  assert.equal(response.headers.get('vary'), 'Accept-Encoding, Accept');
  assert.equal(response.headers.get('content-type'), 'text/html; charset=utf-8');
  assert.equal(response.headers.get('content-security-policy'), null);
  assert.equal(response.headers.get('set-cookie'), null);
});

test('an interface language the origin asked for is marked on the root, and a content language alone is not one', async () => {
  const files = assets();
  origin((url) =>
    url.includes('hl=ca')
      ? parts({ document: 'page', head: POST_HEAD, lang: 'es', interfaceLang: 'ca' })
      : parts({ document: 'page', head: POST_HEAD, lang: 'es' }),
  );
  const worker = createWorker({ documents: DOCUMENTS, routes: ROUTES });
  // `?hl=ca` on a page whose content is Spanish: the interface is Catalan, the content stays Spanish.
  const asked = await (await worker.fetch(get('/p/1?hl=ca'), files)).text();
  assert.match(asked, /<html data-bloom-ui-lang="ca" data-bloom-lang="server" lang="es">/);
  // A Spanish post's page with no such choice is not a reason for a Spanish interface.
  const plain = await (await worker.fetch(get('/p/1'), files)).text();
  assert.match(plain, /<html data-bloom-lang="server" lang="es">/);
  assert.doesNotMatch(plain, /data-bloom-ui-lang/);
  // Only a well-formed tag is written.
  origin(() => parts({ document: 'page', head: POST_HEAD, interfaceLang: 'ca"><script>' }));
  const bad = await (await worker.fetch(get('/p/2'), files)).text();
  assert.doesNotMatch(bad, /data-bloom-ui-lang/);
});

test("the origin's own page keeps its status and robots: a post that is gone is a 404, a thin one noindex", async () => {
  origin((url) =>
    url.endsWith('/p/gone')
      ? parts(
          { document: 'page', head: '<title>Not found</title>' },
          { status: 404, headers: { 'x-robots-tag': 'noindex' } },
        )
      : parts(
          {
            document: 'page',
            head: '<meta data-bloom-head="server" name="robots" content="noindex,follow">',
          },
          { headers: { 'x-robots-tag': 'noindex, follow' } },
        ),
  );
  const worker = createWorker({ documents: DOCUMENTS, routes: ROUTES });
  const gone = await worker.fetch(get('/p/gone'), assets());
  assert.equal(gone.status, 404);
  assert.equal(gone.headers.get('x-robots-tag'), 'noindex');
  const thin = await worker.fetch(get('/p/thin'), assets());
  assert.equal(thin.status, 200);
  assert.equal(thin.headers.get('x-robots-tag'), 'noindex, follow');
  assert.match(await thin.text(), /content="noindex,follow"/);
});

test("a route of the app the origin has no page for takes the routes' status", async () => {
  origin(() => parts({ document: 'app' }, { headers: { 'x-robots-tag': 'noindex' } }));
  const worker = createWorker({ documents: DOCUMENTS, routes: ROUTES });
  const settings = await worker.fetch(get('/search'), assets());
  assert.equal(settings.status, 200);
  assert.equal(settings.headers.get('x-robots-tag'), 'noindex');
  assert.match(await settings.text(), /<title>Mention<\/title>/);
  const nowhere = await worker.fetch(get('/no/such/page'), assets());
  assert.equal(nowhere.status, 404);
  assert.equal(nowhere.headers.get('x-robots-tag'), 'noindex');
  // An Optional value's segment may be there or not; a decoded `%40` is a profile's `@`.
  assert.equal((await worker.fetch(get('/watch/abc'), assets())).status, 200);
  assert.equal((await worker.fetch(get('/watch/abc/2'), assets())).status, 200);
  assert.equal((await worker.fetch(get('/%40nate/media'), assets())).status, 200);
  assert.equal((await worker.fetch(get('/@nate/zzz'), assets())).status, 404);
});

test('an address that moved is a 301 with its query, before anything else is asked', async () => {
  const asked = origin(() => parts({ document: 'app' }));
  const files = assets();
  const worker = createWorker({
    documents: DOCUMENTS,
    routes: ROUTES,
    redirects: [
      ['/post/[id]', '/p/[id]'],
      ['/videos', '/watch'],
      ['/docs/[...rest]', 'https://docs.example/[rest]'],
    ],
  });
  const post = await worker.fetch(get('/post/42?utm=1'), files);
  assert.equal(post.status, 301);
  assert.equal(post.headers.get('location'), '/p/42?utm=1');
  assert.equal(post.headers.get('cache-control'), 'public, max-age=3600');
  assert.equal((await worker.fetch(get('/videos'), files)).headers.get('location'), '/watch');
  assert.equal(
    (await worker.fetch(get('/docs/a/b'), files)).headers.get('location'),
    'https://docs.example/a/b',
  );
  assert.equal(asked.length, 0);
  assert.deepEqual(files.asked, []);
});

test("the origin's redirect is relayed, on the request's own host", async () => {
  origin((url) =>
    url.includes('notifications')
      ? new Response(null, {
          status: 301,
          headers: { location: '/activity', 'cache-control': 'public, max-age=3600' },
        })
      : new Response(null, { status: 302, headers: { location: 'https://mention.org/@nate' } }),
  );
  const worker = createWorker({ documents: DOCUMENTS, routes: ROUTES });
  const moved = await worker.fetch(get('/notifications', { host: 'beta.mention.org' }), assets());
  assert.equal(moved.status, 301);
  assert.equal(moved.headers.get('location'), 'https://beta.mention.org/activity');
  const apex = await worker.fetch(get('/%40nate'), assets());
  assert.equal(apex.headers.get('location'), 'https://mention.org/@nate');
});

test('an origin that answers HTML (before it speaks parts) leaves the page as the build has it', async () => {
  origin(
    () =>
      new Response('<html><body>the old app</body></html>', {
        headers: { 'content-type': 'text/html' },
      }),
  );
  const worker = createWorker({ documents: DOCUMENTS, routes: ROUTES });
  const response = await worker.fetch(get('/p/1'), assets());
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.doesNotMatch(html, /the old app/);
  assert.match(html, /<title>Mention<\/title>/);
  // An API's JSON to a browser is not a page either.
  origin(
    () =>
      new Response('{"error":"not found"}', {
        status: 404,
        headers: { 'content-type': 'application/json' },
      }),
  );
  const json = await worker.fetch(get('/p/1'), assets());
  assert.equal(json.status, 200);
  assert.match(await json.text(), /<div id="root">/);
});

test('an origin that is down is a 503 page that says so to search engines', async () => {
  origin(() => {
    throw new Error('connection refused');
  });
  const response = await createWorker({ documents: DOCUMENTS, routes: ROUTES }).fetch(
    get('/p/1'),
    assets(),
  );
  assert.equal(response.status, 503);
  assert.equal(response.headers.get('retry-after'), '30');
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('x-robots-tag'), 'noindex');
  assert.match(await response.text(), /<div id="root">/);
});

test("an origin that refuses the page (a limiter's 429, a 401, a challenge) is a 503 never kept, not an empty 200", async () => {
  const store = new Map();
  globalThis.caches = {
    default: {
      async match(request) {
        return store.get(request.url)?.clone();
      },
      async put(request, response) {
        store.set(request.url, response);
      },
      async delete(request) {
        return store.delete(request.url);
      },
    },
  };
  const worker = createWorker({ documents: DOCUMENTS, routes: ROUTES });
  const refusals = [
    // express-rate-limit's answer: its message as HTML, with the window's Retry-After.
    [
      429,
      'text/html; charset=utf-8',
      'Too many public page requests.',
      { 'retry-after': '60' },
      '60',
    ],
    [401, 'application/json', '{"error":"MISSING_TOKEN"}', {}, '30'],
    [403, 'text/html', '<title>Just a moment...</title>', { 'cf-mitigated': 'challenge' }, '30'],
    [
      400,
      'application/json',
      '{"error":"bad"}',
      { 'retry-after': 'Wed, 21 Oct 2026 07:28:00 GMT' },
      '30',
    ],
  ];
  for (const [status, type, body, headers, retry] of refusals) {
    origin(() => new Response(body, { status, headers: { 'content-type': type, ...headers } }));
    const response = await worker.fetch(get('/p/1'), assets());
    assert.equal(response.status, 503, `${status} ${type}`);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.get('retry-after'), retry);
    assert.equal(response.headers.get('x-robots-tag'), 'noindex');
    const html = await response.text();
    assert.doesNotMatch(html, /Just a moment|Too many|MISSING_TOKEN/);
    assert.match(html, /<div id="root">/);
  }
  // A document that does not parse is the origin failing too.
  origin(
    () =>
      new Response('{"document":', {
        headers: { 'content-type': 'application/vnd.bloom.document+json' },
      }),
  );
  assert.equal((await worker.fetch(get('/p/1'), assets())).status, 503);
  assert.equal(store.size, 0);
});

test('a kept page outlives its lifetime within stale-if-error, served only while the origin fails', async () => {
  const store = new Map();
  globalThis.caches = {
    default: {
      async match(request) {
        return store.get(request.url)?.clone();
      },
      async put(request, response) {
        store.set(request.url, response);
      },
      async delete(request) {
        return store.delete(request.url);
      },
    },
  };
  let down = false;
  let served = 0;
  origin(() => {
    if (down)
      return new Response('busy', { status: 429, headers: { 'content-type': 'text/html' } });
    served += 1;
    return parts(
      { document: 'page', head: `<title>v${served}</title>` },
      {
        headers: {
          'cache-control': 'public, s-maxage=300, stale-while-revalidate=60, stale-if-error=86400',
        },
      },
    );
  });
  const worker = createWorker({ documents: DOCUMENTS, routes: ROUTES });
  await worker.fetch(get('/p/1'), assets());
  const age = (seconds) => {
    const kept = store.get('https://mention.org/p/1');
    const headers = new Headers(kept.headers);
    headers.set('x-bloom-stored-at', String(Date.now() - seconds * 1000));
    store.set('https://mention.org/p/1', new Response(kept.body, { headers }));
  };
  assert.match(store.get('https://mention.org/p/1').headers.get('cache-control'), /max-age=86760/);
  // Past s-maxage and stale-while-revalidate, the origin refusing: the kept page, said so, with its own status.
  age(1000);
  down = true;
  const kept = await worker.fetch(get('/p/1'), assets());
  assert.equal(kept.status, 200);
  assert.equal(kept.headers.get('x-bloom-edge-cache'), 'error');
  assert.match(await kept.text(), /<title[^>]*>v1</);
  // The origin back: its answer, kept again.
  down = false;
  const back = await worker.fetch(get('/p/1'), assets());
  assert.equal(back.headers.get('x-bloom-edge-cache'), 'miss');
  assert.match(await back.text(), /<title[^>]*>v2</);
  // Past stale-if-error too: nothing kept is served, the origin's failure is a 503.
  age(90_000);
  down = true;
  assert.equal((await worker.fetch(get('/p/1'), assets())).status, 503);
});

test('robots.txt, a sitemap and ActivityPub are relayed as the origin wrote them', async () => {
  origin((url) => {
    if (url.endsWith('/robots.txt'))
      return new Response('User-agent: *\nAllow: /\n', {
        headers: { 'content-type': 'text/plain', 'cache-control': 'public, max-age=3600' },
      });
    if (url.endsWith('/sitemaps/gone.xml'))
      return new Response('<urlset/>', {
        status: 410,
        headers: { 'content-type': 'application/xml' },
      });
    return new Response('{"type":"Person"}', {
      headers: { 'content-type': 'application/activity+json' },
    });
  });
  const worker = createWorker({ documents: DOCUMENTS, routes: ROUTES });
  const robots = await worker.fetch(get('/robots.txt', { accept: '*/*' }), assets());
  assert.equal(robots.status, 200);
  assert.equal(await robots.text(), 'User-agent: *\nAllow: /\n');
  assert.equal(robots.headers.get('cache-control'), 'public, max-age=3600');
  const gone = await worker.fetch(get('/sitemaps/gone.xml', { accept: '*/*' }), assets());
  assert.equal(gone.status, 410);
  assert.equal(gone.headers.get('content-type'), 'application/xml');
  const actor = await worker.fetch(
    get('/@nate', { accept: 'application/activity+json' }),
    assets(),
  );
  assert.equal(await actor.text(), '{"type":"Person"}');
});

test("a profile's address never reaches the asset server, which would answer /%40", async () => {
  origin(() => parts({ document: 'page', head: '<title>Nate</title>' }));
  const files = assets();
  const response = await createWorker({ documents: DOCUMENTS, routes: ROUTES }).fetch(
    get('/@nate'),
    files,
  );
  assert.equal(response.status, 200);
  assert.deepEqual(files.asked, ['/']);
});

test('files are served as they are; a hashed chunk for a year, and never as the page', async () => {
  const worker = createWorker({ documents: null, routes: ROUTES });
  const chunk = await worker.fetch(get('/chunk-abc123.js', { accept: '*/*' }), assets());
  assert.equal(chunk.headers.get('cache-control'), 'public, max-age=31536000, immutable');
  assert.equal(await chunk.text(), 'y()');
  const old = await worker.fetch(
    get('/chunk-zzz999.js', { accept: '*/*' }),
    assets({ '/chunk-zzz999.js': ['<html>', 'text/html'] }),
  );
  assert.equal(old.status, 404);
  assert.equal(old.headers.get('cache-control'), 'no-store');
  assert.equal(await (await worker.fetch(get('/entry.js'), assets())).text(), 'x()');
});

test('a chunk the build does not have is a 404, even where a route like /:handle answers the address', async () => {
  const worker = createWorker({ documents: null, routes: ['/', '/:handle'] });
  const gone = await worker.fetch(get('/chunk-notthere.js', { accept: '*/*' }), assets());
  assert.equal(gone.status, 404);
  assert.equal(gone.headers.get('cache-control'), 'no-store');
  assert.ok(!(await gone.text()).includes('/entry.js'), 'never the page');
  assert.equal((await worker.fetch(get('/ana'), assets())).status, 200);
});

test('a host of web.hostRedirects is a permanent redirect to the same path and query on its host, and nothing else', async () => {
  const files = assets();
  const asked = origin(() => parts({ document: 'app' }));
  const worker = createWorker({
    documents: DOCUMENTS,
    routes: ROUTES,
    hostRedirects: [['www.gemies.ai', 'gemies.ai']],
  });
  const page = await worker.fetch(get('/@pepe/details?ref=x', { host: 'www.gemies.ai' }), files);
  assert.equal(page.status, 301);
  assert.equal(page.headers.get('location'), 'https://gemies.ai/@pepe/details?ref=x');
  const file = await worker.fetch(
    get('/entry.js', { host: 'www.gemies.ai', accept: '*/*' }),
    files,
  );
  assert.equal(file.status, 301);
  assert.equal(file.headers.get('location'), 'https://gemies.ai/entry.js');
  const post = await worker.fetch(get('/api', { host: 'www.gemies.ai', method: 'POST' }), files);
  assert.equal(post.status, 308, 'any other method keeps its method and body');
  assert.equal(post.headers.get('location'), 'https://gemies.ai/api');
  assert.deepEqual(files.asked, []);
  assert.equal(asked.length, 0);
  // The host it names answers as it always does.
  assert.equal((await worker.fetch(get('/entry.js', { host: 'gemies.ai' }), files)).status, 200);
  // Under web.security the redirect carries the security headers too (HSTS on `www`).
  const secure = await createWorker({
    routes: ROUTES,
    hostRedirects: [['www.gemies.ai', 'gemies.ai']],
    security: { sensitive: false, sources: [], routes: [] },
  }).fetch(get('/', { host: 'www.gemies.ai' }), assets());
  assert.equal(secure.status, 301);
  assert.match(secure.headers.get('strict-transport-security'), /max-age=31536000/);
});

test('a route with a literal prefix (/@:handle) answers /@pepe, and /pepe is a real 404', async () => {
  const worker = createWorker({ documents: null, routes: ['/', '/@:handle', '/@:handle/details'] });
  assert.equal((await worker.fetch(get('/@pepe'), assets())).status, 200);
  assert.equal((await worker.fetch(get('/%40pepe'), assets())).status, 200);
  assert.equal((await worker.fetch(get('/@pepe/details'), assets())).status, 200);
  const bare = await worker.fetch(get('/pepe'), assets());
  assert.equal(bare.status, 404);
  assert.equal(bare.headers.get('x-robots-tag'), 'noindex');
  assert.equal((await worker.fetch(get('/pepe/details'), assets())).status, 404);
});

test('a file the build does not have is a 404 to an image, a script or a fetch, never the page', async () => {
  const worker = createWorker({ documents: null, routes: ['/', '/@:handle', '/p/:id'] });
  for (const accept of ['image/avif,image/webp,*/*', '*/*', 'application/json']) {
    const missing = await worker.fetch(get('/apple-touch-icon.png', { accept }), assets());
    assert.equal(missing.status, 404, accept);
    assert.equal(missing.headers.get('cache-control'), 'no-store');
    assert.equal(await missing.text(), 'Not found');
  }
  assert.equal((await worker.fetch(get('/deep/sw.js', { accept: '*/*' }), assets())).status, 404);
  // A navigation to it is the app's not-found page, with its 404.
  const opened = await worker.fetch(get('/apple-touch-icon.png'), assets());
  assert.equal(opened.status, 404);
  assert.match(await opened.text(), /<div id="root">/);
  // A route that answers a dotted address keeps it a page, whoever asks (an unfurler's `*/*` for a profile).
  assert.equal((await worker.fetch(get('/p/a.b', { accept: '*/*' }), assets())).status, 200);
  // A file the build has is served; an address with no dot is a page.
  assert.equal(
    await (await worker.fetch(get('/entry.js', { accept: '*/*' }), assets())).text(),
    'x()',
  );
  assert.equal((await worker.fetch(get('/p/1', { accept: '*/*' }), assets())).status, 200);
  // An app with no route table is one page at every address, but a missing file is still no page.
  const onePage = createWorker({ routes: null });
  assert.equal(
    (await onePage.fetch(get('/logo.png', { accept: 'image/png' }), assets())).status,
    404,
  );
  assert.equal((await onePage.fetch(get('/anything'), assets())).status, 200);
  // With a document origin the origin says what the address is (robots.txt, a sitemap, its own 404).
  const asked = origin(
    () => new Response('User-agent: *', { headers: { 'content-type': 'text/plain' } }),
  );
  const robots = await createWorker({ documents: DOCUMENTS, routes: ROUTES }).fetch(
    get('/robots.txt', { accept: '*/*' }),
    assets(),
  );
  assert.equal(await robots.text(), 'User-agent: *');
  assert.equal(asked.length, 1);
});

test('web.headers adds its headers to the files at its addresses, the most specific route last, never to a page', async () => {
  const worklet = '/sdk/voice-worklets/0123456789abcdef.js';
  const files = () =>
    assets({
      [worklet]: ['registerProcessor()', 'text/javascript'],
      '/sdk/readme.txt': ['hi', 'text/plain'],
    });
  const worker = createWorker({
    documents: null,
    routes: ['/', '/sdk/:page'],
    headers: [
      ['/sdk/voice-worklets/[...rest]', [['Cache-Control', 'public, max-age=31536000, immutable']]],
      [
        '/sdk/[...rest]',
        [
          ['Access-Control-Allow-Origin', '*'],
          ['Cache-Control', 'no-cache'],
        ],
      ],
    ],
  });
  const served = await worker.fetch(get(worklet, { accept: '*/*' }), files());
  assert.equal(served.status, 200);
  assert.equal(served.headers.get('access-control-allow-origin'), '*');
  assert.equal(served.headers.get('cache-control'), 'public, max-age=31536000, immutable');
  assert.equal(await served.text(), 'registerProcessor()');
  const readme = await worker.fetch(get('/sdk/readme.txt', { accept: '*/*' }), files());
  assert.equal(readme.headers.get('access-control-allow-origin'), '*');
  assert.equal(readme.headers.get('cache-control'), 'no-cache');
  // A worklet this deploy does not have is a 404 no one keeps a year.
  const gone = await worker.fetch(
    get('/sdk/voice-worklets/ffffffffffffffff.js', { accept: '*/*' }),
    files(),
  );
  assert.equal(gone.status, 404);
  assert.equal(gone.headers.get('cache-control'), 'no-store');
  assert.equal(gone.headers.get('access-control-allow-origin'), null);
  // A page at a matching address keeps the Worker's own headers.
  const page = await worker.fetch(get('/sdk/intro'), files());
  assert.equal(page.status, 200);
  assert.equal(page.headers.get('cache-control'), 'no-cache');
  assert.equal(page.headers.get('access-control-allow-origin'), null);
  // A file at no address of web.headers is as it was.
  assert.equal(
    (await worker.fetch(get('/entry.js', { accept: '*/*' }), files())).headers.get(
      'access-control-allow-origin',
    ),
    null,
  );
});

test('without a document origin a page is the build with the routes status', async () => {
  const worker = createWorker({ documents: null, redirects: [], routes: ROUTES });
  const home = await worker.fetch(get('/'), assets());
  assert.equal(home.status, 200);
  assert.equal(home.headers.get('cache-control'), 'no-cache');
  assert.equal(await home.text(), SHELL);
  const missing = await worker.fetch(get('/nowhere'), assets());
  assert.equal(missing.status, 404);
  assert.equal(missing.headers.get('x-robots-tag'), 'noindex');
  // An app with no route table is one page: every address is it.
  assert.equal(
    (await createWorker({ routes: null }).fetch(get('/anything'), assets())).status,
    200,
  );
});

test('a beta host is noindex on every answer, and a HEAD has no body', async () => {
  const worker = createWorker({ documents: null, routes: ROUTES });
  const beta = await worker.fetch(get('/', { host: 'beta.mention.org' }), assets());
  assert.equal(beta.headers.get('x-robots-tag'), 'noindex, nofollow');
  const chunk = await worker.fetch(get('/chunk-abc123.js', { host: 'beta.mention.org' }), assets());
  assert.equal(chunk.headers.get('x-robots-tag'), 'noindex, nofollow');
  const head = await worker.fetch(get('/', { method: 'HEAD' }), assets());
  assert.equal(head.status, 200);
  assert.equal(head.body, null);
});

test('a page the origin lets the edge keep is answered from the edge, stale while it is asked again', async () => {
  const store = new Map();
  globalThis.caches = {
    default: {
      async match(request) {
        const hit = store.get(request.url);
        return hit ? hit.clone() : undefined;
      },
      async put(request, response) {
        store.set(request.url, response);
      },
      async delete(request) {
        return store.delete(request.url);
      },
    },
  };
  let served = 0;
  origin(() => {
    served += 1;
    return parts(
      { document: 'page', head: `<title>v${served}</title>` },
      {
        headers: {
          'cache-control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=3600',
        },
      },
    );
  });
  const worker = createWorker({ documents: DOCUMENTS, routes: ROUTES });
  const waited = [];
  const ctx = { waitUntil: (promise) => waited.push(promise) };
  assert.match(await (await worker.fetch(get('/p/1'), assets(), ctx)).text(), /<title[^>]*>v1</);
  // Kept under the public address, so a purge of https://mention.org/p/1 purges it.
  assert.deepEqual([...store.keys()], ['https://mention.org/p/1']);
  const second = await worker.fetch(get('/p/1'), assets(), ctx);
  assert.match(await second.text(), /<title[^>]*>v1</);
  assert.equal(second.headers.get('x-bloom-edge-cache'), 'hit');
  assert.equal(served, 1);
  // Past s-maxage, within stale-while-revalidate: the kept page, and the origin asked again behind it.
  const kept = store.get('https://mention.org/p/1');
  const headers = new Headers(kept.headers);
  headers.set('x-bloom-stored-at', String(Date.now() - 400_000));
  store.set('https://mention.org/p/1', new Response(await kept.text(), { headers }));
  const stale = await worker.fetch(get('/p/1'), assets(), ctx);
  assert.match(await stale.text(), /<title[^>]*>v1</);
  assert.equal(stale.headers.get('x-bloom-edge-cache'), 'stale');
  await Promise.all(waited);
  assert.equal(served, 2);
  assert.match(await (await worker.fetch(get('/p/1'), assets(), ctx)).text(), /<title[^>]*>v2</);
  // A signed request is never answered from the edge, nor a page that is not public.
  const signed = new Request('https://mention.org/p/1', {
    headers: { accept: 'text/html', cookie: 's=1' },
  });
  const bypassed = await worker.fetch(signed, assets(), ctx);
  assert.match(await bypassed.text(), /<title[^>]*>v3</);
  assert.equal(bypassed.headers.get('x-bloom-edge-cache'), 'bypass');
  // A purge of the public address (the backend's, by URL) leaves nothing: the next answer is the origin's again.
  store.delete('https://mention.org/p/1');
  const purged = await worker.fetch(get('/p/1'), assets(), ctx);
  assert.match(await purged.text(), /<title[^>]*>v4</);
  assert.equal(purged.headers.get('x-bloom-edge-cache'), 'miss');
});

test("an ActivityPub request for a kept page is the origin's, never the copy kept for readers", async () => {
  const store = new Map();
  globalThis.caches = {
    default: {
      async match(request) {
        const hit = store.get(request.url);
        return hit ? hit.clone() : undefined;
      },
      async put(request, response) {
        store.set(request.url, response);
      },
      async delete(request) {
        return store.delete(request.url);
      },
    },
  };
  origin((_url, init) =>
    new Headers(init?.headers).get('accept')?.includes('application/activity+json')
      ? new Response(null, {
          status: 302,
          headers: { location: 'https://mention.org/ap/users/nate', vary: 'Accept' },
        })
      : parts(
          { document: 'page', head: '<title>Nate</title>' },
          { headers: { 'cache-control': 'public, max-age=60, s-maxage=300' } },
        ),
  );
  const worker = createWorker({ documents: DOCUMENTS, routes: ROUTES });
  const page = await worker.fetch(get('/@nate'), assets(), {});
  assert.match(await page.text(), /<title[^>]*>Nate</);
  assert.deepEqual([...store.keys()], ['https://mention.org/@nate']);
  const actor = await worker.fetch(
    get('/@nate', { accept: 'application/activity+json' }),
    assets(),
    {},
  );
  assert.equal(actor.status, 302);
  assert.equal(actor.headers.get('location'), 'https://mention.org/ap/users/nate');
  // The readers' copy is still there and still answers them.
  const again = await worker.fetch(get('/@nate'), assets(), {});
  assert.equal(again.headers.get('x-bloom-edge-cache'), 'hit');
});

test('a kept page the origin no longer lets the edge keep is dropped once it is asked again', async () => {
  const store = new Map();
  globalThis.caches = {
    default: {
      async match(request) {
        const hit = store.get(request.url);
        return hit ? hit.clone() : undefined;
      },
      async put(request, response) {
        store.set(request.url, response);
      },
      async delete(request) {
        return store.delete(request.url);
      },
    },
  };
  let served = 0;
  origin(() => {
    served += 1;
    // The first answer may be kept; the release after it answers the same address `no-cache`.
    const control = served === 1 ? 'public, s-maxage=300, stale-while-revalidate=3600' : 'no-cache';
    return parts(
      { document: 'page', head: `<title>v${served}</title>` },
      { headers: { 'cache-control': control } },
    );
  });
  const worker = createWorker({ documents: DOCUMENTS, routes: ROUTES });
  const waited = [];
  const ctx = { waitUntil: (promise) => waited.push(promise) };
  await worker.fetch(get('/watch/films'), assets(), ctx);
  const kept = store.get('https://mention.org/watch/films');
  const headers = new Headers(kept.headers);
  headers.set('x-bloom-stored-at', String(Date.now() - 400_000));
  store.set('https://mention.org/watch/films', new Response(await kept.text(), { headers }));
  // Stale: the kept page once more, while the origin is asked again behind it.
  const stale = await worker.fetch(get('/watch/films'), assets(), ctx);
  assert.match(await stale.text(), /<title[^>]*>v1</);
  await Promise.all(waited);
  // The new answer may not be kept, so the old copy is gone and the next reader gets the origin's page.
  assert.equal(store.has('https://mention.org/watch/films'), false);
  const fresh = await worker.fetch(get('/watch/films'), assets(), ctx);
  assert.match(await fresh.text(), /<title[^>]*>v3</);
  assert.equal(fresh.headers.get('x-bloom-edge-cache'), 'bypass');
});

test('with the edge key the origin is told who is asking; a reader cannot say it for themselves', async () => {
  const asked = origin(() => parts({ document: 'app' }));
  const worker = createWorker({ documents: DOCUMENTS, routes: ROUTES });
  const env = (extra = {}) => ({ ...assets(), ...extra });
  const spoofed = new Request('https://mention.org/p/1', {
    headers: {
      accept: 'text/html',
      'cf-connecting-ip': '203.0.113.9',
      'x-verified-bot': 'true',
      'x-bloom-client-ip': '198.51.100.1',
      'x-bloom-edge-key': 'guess',
    },
  });
  // No key: nothing is said, and the reader's own X-Bloom-* never reach the origin.
  await worker.fetch(spoofed.clone(), env());
  assert.equal(asked[0].headers.get('x-bloom-edge-key'), null);
  assert.equal(asked[0].headers.get('x-bloom-client-ip'), null);
  // With the key: the secret, the reader's address and the zone's verdict on them.
  await worker.fetch(
    spoofed.clone(),
    env({ BLOOM_EDGE_KEY: 'k3y', BLOOM_EDGE_BOT_HEADER: 'x-verified-bot' }),
  );
  assert.equal(asked[1].headers.get('x-bloom-edge-key'), 'k3y');
  assert.equal(asked[1].headers.get('x-bloom-client-ip'), '203.0.113.9');
  assert.equal(asked[1].headers.get('x-bloom-verified-bot'), '1');
  await worker.fetch(get('/p/1'), env({ BLOOM_EDGE_KEY: 'k3y' }));
  assert.equal(asked[2].headers.get('x-bloom-verified-bot'), '0');
  // The reader's country comes from Cloudflare's `cf` of this request, never from what the reader sent.
  const located = (country, headers = {}) => {
    const request = new Request('https://mention.org/p/1', { headers });
    Object.defineProperty(request, 'cf', {
      value: country === undefined ? undefined : { country },
    });
    return request;
  };
  await worker.fetch(
    located('es', { 'x-bloom-client-country': 'US' }),
    env({ BLOOM_EDGE_KEY: 'k3y' }),
  );
  assert.equal(asked.at(-1).headers.get('x-bloom-client-country'), 'ES');
  await worker.fetch(located('XX'), env({ BLOOM_EDGE_KEY: 'k3y' }));
  assert.equal(asked.at(-1).headers.get('x-bloom-client-country'), 'XX');
  // No country from Cloudflare: none is sent, and a reader's own is dropped.
  await worker.fetch(
    located(undefined, { 'x-bloom-client-country': 'US' }),
    env({ BLOOM_EDGE_KEY: 'k3y' }),
  );
  assert.equal(asked.at(-1).headers.get('x-bloom-client-country'), null);
  // Without the key no country is sent either.
  await worker.fetch(located('ES', { 'x-bloom-client-country': 'US' }), env());
  assert.equal(asked.at(-1).headers.get('x-bloom-client-country'), null);
  // Another method too, with the reader's spoofed headers gone.
  const post = new Request('https://mention.org/ap/inbox', {
    method: 'POST',
    body: '{}',
    headers: { 'cf-connecting-ip': '203.0.113.9', 'x-bloom-client-ip': '198.51.100.1' },
  });
  await worker.fetch(post, env({ BLOOM_EDGE_KEY: 'k3y' }));
  assert.equal(asked.at(-1).headers.get('x-bloom-client-ip'), '203.0.113.9');
  assert.equal(asked.at(-1).headers.get('x-bloom-edge-key'), 'k3y');
});

test('other methods go to the origin as they came', async () => {
  const asked = origin(() => new Response('', { status: 202 }));
  const request = new Request('https://mention.org/ap/inbox', {
    method: 'POST',
    body: '{"type":"Follow"}',
    headers: { 'content-type': 'application/activity+json' },
  });
  const response = await createWorker({ documents: DOCUMENTS, routes: ROUTES }).fetch(
    request,
    assets(),
  );
  assert.equal(response.status, 202);
  assert.equal(asked[0].method, 'POST');
  assert.equal(asked[0].headers.get('x-forwarded-host'), 'mention.org');
});

/** A fake edge cache: the zone's one cache, shared by every host and Worker in it. */
function edgeCache() {
  const store = new Map();
  globalThis.caches = {
    default: {
      async match(request) {
        const hit = store.get(request.url);
        return hit ? hit.clone() : undefined;
      },
      async put(request, response) {
        store.set(request.url, response);
      },
      async delete(request) {
        return store.delete(request.url);
      },
    },
  };
  return store;
}

test("a beta keeps its pages under its own host, never the public host's, and briefly", async () => {
  const store = edgeCache();
  let served = 0;
  origin(() => {
    served += 1;
    return parts(
      { document: 'page', head: `<title>v${served}</title>` },
      { headers: { 'cache-control': 'public, s-maxage=300, stale-while-revalidate=3600' } },
    );
  });
  const worker = createWorker({ documents: DOCUMENTS, routes: ROUTES });
  const beta = await worker.fetch(get('/p/1?x=1', { host: 'beta.mention.org' }), assets());
  assert.equal(beta.headers.get('x-bloom-edge-cache'), 'miss');
  // The zone's cache holds nothing under mention.org: production's pages (and its cache rules) never see the beta's.
  assert.deepEqual([...store.keys()], ['https://beta.mention.org/p/1?x=1']);
  // Nothing purges a beta's copy, so it is kept a minute at most, fresh and stale together.
  const kept = store.get('https://beta.mention.org/p/1?x=1');
  assert.equal(kept.headers.get('x-bloom-fresh'), '60');
  assert.equal(kept.headers.get('x-bloom-stale'), '0');
  const again = await worker.fetch(get('/p/1?x=1', { host: 'beta.mention.org' }), assets());
  assert.equal(again.headers.get('x-bloom-edge-cache'), 'hit');
  // Production neither reads the beta's copy nor shares a key with it.
  const production = await worker.fetch(get('/p/1?x=1'), assets());
  assert.equal(production.headers.get('x-bloom-edge-cache'), 'miss');
  assert.match(await production.text(), /<title[^>]*>v2</);
  assert.deepEqual([...store.keys()].sort(), [
    'https://beta.mention.org/p/1?x=1',
    'https://mention.org/p/1?x=1',
  ]);
  // Production keeps what the origin says: its copy is the public address, which the backend's purge reaches.
  assert.equal(store.get('https://mention.org/p/1?x=1').headers.get('x-bloom-fresh'), '300');
  assert.equal(store.get('https://mention.org/p/1?x=1').headers.get('x-bloom-stale'), '3600');
});

test("a beta's gone page is kept under its own host too", async () => {
  const store = edgeCache();
  origin(() => parts({ document: 'page', head: '<title>Gone</title>' }, { status: 410 }));
  const worker = createWorker({ documents: DOCUMENTS, routes: ROUTES });
  const gone = await worker.fetch(get('/p/9', { host: 'beta.mention.org' }), assets());
  assert.equal(gone.status, 410);
  assert.deepEqual([...store.keys()], ['https://beta.mention.org/p/9']);
});

test('an address of web.notFound is a 404 though a route draws it, the body still the app', async () => {
  origin(() => parts({ document: 'app' }, { headers: { 'cache-control': 'no-store' } }));
  const worker = createWorker({
    documents: DOCUMENTS,
    routes: [...ROUTES, '/clips/:postId?/:mediaIndex?'],
    notFound: ['/clips', '/clips/[postId]/[mediaIndex]'],
  });
  const bare = await worker.fetch(get('/clips'), assets());
  assert.equal(bare.status, 404);
  assert.equal(bare.headers.get('x-robots-tag'), 'noindex');
  assert.match(await bare.text(), /\/entry\.js/);
  assert.equal((await worker.fetch(get('/clips/'), assets())).status, 404);
  assert.equal((await worker.fetch(get('/clips/1/0'), assets())).status, 404);
  const clip = await worker.fetch(get('/clips/1'), assets());
  assert.equal(clip.status, 200);
  assert.equal(clip.headers.get('x-robots-tag'), null);
  // Without a document origin too.
  const plain = createWorker({ routes: ['/', '/clips/:postId?'], notFound: ['/clips'] });
  assert.equal((await plain.fetch(get('/clips'), assets())).status, 404);
  assert.equal((await plain.fetch(get('/clips/1'), assets())).status, 200);
});

test('a page at an address of web.noindex is kept out of search results, its links followed', async () => {
  const worker = createWorker({
    routes: ['/', '/:folder', '/conversation/:id'],
    noindex: ['/[...rest]'],
  });
  const home = await worker.fetch(get('/'), assets());
  assert.equal(home.status, 200);
  assert.equal(home.headers.get('x-robots-tag'), null);
  for (const path of ['/sent', '/conversation/1', '/conversation/1/']) {
    const page = await worker.fetch(get(path), assets());
    assert.equal(page.status, 200, path);
    assert.equal(page.headers.get('x-robots-tag'), 'noindex, follow', path);
  }
  // A 404 stays `noindex`; a file of the build is no page.
  assert.equal(
    (await worker.fetch(get('/a/b/c'), assets())).headers.get('x-robots-tag'),
    'noindex',
  );
  const file = await worker.fetch(
    get('/robots.txt'),
    assets({ '/robots.txt': ['User-agent: *', 'text/plain'] }),
  );
  assert.equal(file.headers.get('x-robots-tag'), null);
  // Without the setting, nothing changes.
  const plain = createWorker({ routes: ['/', '/:folder'] });
  assert.equal((await plain.fetch(get('/sent'), assets())).headers.get('x-robots-tag'), null);
});

/** The CSP source of an inline script, as a browser computes it. */
async function scriptHash(body) {
  const { createHash } = await import('node:crypto');
  return `'sha256-${createHash('sha256').update(body).digest('base64')}'`;
}

test("web.security: every page carries a policy of its own origin, the listed sources and its scripts' hashes", async () => {
  const worker = createWorker({
    routes: ROUTES,
    security: {
      sensitive: false,
      sources: [
        ['connect-src', ['https://api.oxy.so', 'wss://api.oxy.so']],
        ['img-src', ['https://cloud.oxy.so']],
      ],
    },
  });
  const files = assets();
  const page = await worker.fetch(get('/p/1'), files);
  assert.equal(page.status, 200);
  const csp = page.headers.get('content-security-policy');
  const own = await scriptHash('document.querySelectorAll("meta[name=theme-color]")');
  assert.match(csp, /^default-src 'self'; /);
  assert.ok(csp.includes(`script-src 'self' ${own};`), csp);
  assert.ok(csp.includes("connect-src 'self' https://api.oxy.so wss://api.oxy.so;"), csp);
  assert.ok(csp.includes("img-src 'self' data: https://cloud.oxy.so;"), csp);
  for (const part of [
    "script-src-attr 'none'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "style-src 'self' 'unsafe-inline'",
  ]) {
    assert.ok(csp.includes(part), part);
  }
  assert.doesNotMatch(csp, /unsafe-eval/);
  assert.equal(page.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(page.headers.get('x-frame-options'), 'DENY');
  assert.equal(page.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
  assert.equal(
    page.headers.get('strict-transport-security'),
    'max-age=31536000; includeSubDomains; preload',
  );
  assert.equal(page.headers.get('cross-origin-opener-policy'), null);
  assert.equal(page.headers.get('permissions-policy'), null);
  // A file of the build: the same hardening, no policy (it is no page); the build's page is read once.
  const script = await worker.fetch(get('/entry.js', { accept: '*/*' }), files);
  assert.equal(script.headers.get('content-security-policy'), null);
  assert.equal(script.headers.get('x-content-type-options'), 'nosniff');
  await worker.fetch(get('/'), files);
  // `/p/1` read the page once and `/` twice (the file, then the page), the policy once for all of them.
  assert.equal(files.asked.filter((path) => path === '/').length, 4);
  // A 404 page and a redirect carry them too.
  const missing = await worker.fetch(get('/nowhere'), files);
  assert.equal(missing.status, 404);
  assert.equal(missing.headers.get('content-security-policy'), csp);
});

test('web.security sensitive: no referrer, no form posts, every powerful feature off, files kept to the origin', async () => {
  const worker = createWorker({ routes: ROUTES, security: { sensitive: true, sources: [] } });
  const page = await worker.fetch(get('/'), assets());
  const csp = page.headers.get('content-security-policy');
  assert.ok(csp.includes("form-action 'none'"), csp);
  assert.equal(page.headers.get('referrer-policy'), 'no-referrer');
  assert.match(
    page.headers.get('permissions-policy'),
    /publickey-credentials-get=\(\).*camera=\(\)/,
  );
  assert.equal(page.headers.get('cross-origin-resource-policy'), 'same-origin');
  // The opener must survive: a sign-in popup answers its opener.
  assert.equal(page.headers.get('cross-origin-opener-policy'), null);
});

test('web.security never hashes a script the document origin merges into the page', async () => {
  origin(() =>
    parts({
      document: 'page',
      head: '<script>alert(1)</script><script type="application/ld+json">{}</script>',
    }),
  );
  const worker = createWorker({
    documents: DOCUMENTS,
    routes: ROUTES,
    security: { sensitive: false, sources: [] },
  });
  const page = await worker.fetch(get('/p/1'), assets());
  const html = await page.text();
  assert.match(html, /<script>alert\(1\)<\/script>/);
  const csp = page.headers.get('content-security-policy');
  assert.ok(!csp.includes(await scriptHash('alert(1)')), csp);
  assert.ok(
    csp.includes(await scriptHash('document.querySelectorAll("meta[name=theme-color]")')),
    csp,
  );
});

test('web.security: no page is served without its policy', async () => {
  const worker = createWorker({ routes: ROUTES, security: { sensitive: false, sources: [] } });
  const broken = {
    asked: [],
    ASSETS: { fetch: async () => new Response('', { status: 500 }) },
  };
  const answer = await worker.fetch(get('/p/1'), broken);
  assert.equal(answer.status, 503);
  assert.equal(answer.headers.get('x-content-type-options'), 'nosniff');
  // It is read again on the next request, not kept failed.
  const page = await worker.fetch(get('/p/1'), assets());
  assert.equal(page.status, 200);
  assert.ok(page.headers.get('content-security-policy'));
});

test('web.security reads a script whose end tag carries spaces, as HTML ends it', async () => {
  const shell = SHELL.replace('</script></head>', '</script\n ></head>');
  const worker = createWorker({ routes: ROUTES, security: { sensitive: false, sources: [] } });
  const page = await worker.fetch(get('/p/1'), assets({ '/': [shell, 'text/html'] }));
  const csp = page.headers.get('content-security-policy');
  assert.ok(
    csp.includes(await scriptHash('document.querySelectorAll("meta[name=theme-color]")')),
    csp,
  );
});

test('web.security webAssembly and trustedTypes: the engine compiles, eval never runs, only the runtime makes a policy', async () => {
  const worker = createWorker({
    routes: ROUTES,
    security: { sensitive: false, webAssembly: true, trustedTypes: true, sources: [] },
  });
  const csp = (await worker.fetch(get('/'), assets())).headers.get('content-security-policy');
  assert.match(csp, /script-src 'self' 'wasm-unsafe-eval' 'sha256-/);
  assert.doesNotMatch(csp, /'unsafe-eval'|'unsafe-inline'[^;]*script/);
  assert.match(csp, /require-trusted-types-for 'script'; trusted-types bloom-structured-data/);
  const plain = createWorker({ routes: ROUTES, security: { sensitive: false, sources: [] } });
  const without = (await plain.fetch(get('/'), assets())).headers.get('content-security-policy');
  assert.doesNotMatch(without, /wasm-unsafe-eval|trusted-types/);
});

test('web.security embeds: only those addresses may be framed by other sites', async () => {
  const worker = createWorker({
    routes: [...ROUTES, '/embed/:id'],
    security: { sensitive: false, embeds: ['/embed/[id]'], sources: [] },
  });
  const embed = await worker.fetch(get('/embed/123'), assets());
  assert.equal(embed.status, 200);
  assert.match(embed.headers.get('content-security-policy'), /frame-ancestors \*/);
  assert.equal(embed.headers.get('x-frame-options'), null);
  const page = await worker.fetch(get('/p/1'), assets());
  assert.match(page.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.equal(page.headers.get('x-frame-options'), 'DENY');
});

test('web.security routes: the most specific route that matches an address changes the app settings for its page', async () => {
  const ACCOUNTS = [
    '/',
    '/login',
    '/authorize',
    '/device',
    '/mcp/link',
    '/devices/:id',
    '/settings',
  ];
  const worker = createWorker({
    routes: ACCOUNTS,
    security: {
      sensitive: false,
      sources: [['connect-src', ['https://api.oxy.so']]],
      routes: [
        ['/login', { sensitive: true, sources: [] }],
        [
          '/authorize',
          {
            sensitive: true,
            sources: [
              ['connect-src', ['https://auth.example.com', 'https://api.oxy.so']],
              ['img-src', ['https://cloud.oxy.so']],
            ],
          },
        ],
        ['/devices/[...rest]', { webAssembly: true, sources: [] }],
        ['/devices/[id]', { sensitive: true, sources: [] }],
        ['/[...rest]', { trustedTypes: true, sources: [] }],
      ],
    },
  });
  const files = assets();
  const at = async (path) => {
    const page = await worker.fetch(get(path), files);
    return { page, csp: page.headers.get('content-security-policy') };
  };

  // A sensitive route: its page has the sign-in headers, the app's sources kept.
  const login = await at('/login');
  assert.equal(login.page.status, 200);
  assert.ok(login.csp.includes("form-action 'none'"), login.csp);
  assert.ok(login.csp.includes("connect-src 'self' https://api.oxy.so;"), login.csp);
  assert.equal(login.page.headers.get('referrer-policy'), 'no-referrer');
  assert.match(login.page.headers.get('permissions-policy'), /publickey-credentials-get=\(\)/);
  assert.equal(login.page.headers.get('cross-origin-resource-policy'), 'same-origin');
  assert.equal(login.page.headers.get('cross-origin-opener-policy'), null);
  // A trailing slash is the same address, and the shell's scripts are hashed as on any page.
  const slash = await at('/login/');
  assert.equal(slash.csp, login.csp);
  assert.ok(
    login.csp.includes(await scriptHash('document.querySelectorAll("meta[name=theme-color]")')),
  );

  // A route's sources are added to the app's, each once.
  const authorize = await at('/authorize');
  assert.ok(
    authorize.csp.includes("connect-src 'self' https://api.oxy.so https://auth.example.com;"),
    authorize.csp,
  );
  assert.ok(authorize.csp.includes("img-src 'self' data: https://cloud.oxy.so;"), authorize.csp);
  assert.ok(authorize.csp.includes("form-action 'none'"), authorize.csp);

  // The most specific route: fixed segments first, then a one-segment value before the rest.
  const device = await at('/devices/abc');
  assert.equal(device.page.headers.get('referrer-policy'), 'no-referrer');
  assert.doesNotMatch(device.csp, /wasm-unsafe-eval/);
  const deeper = await at('/devices/abc/keys');
  assert.match(deeper.csp, /'wasm-unsafe-eval'/);
  assert.equal(deeper.page.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');

  // Any other address: the catch-all route over the app's settings; `/` is none of `/[...rest]`.
  const settings = await at('/settings');
  assert.match(settings.csp, /require-trusted-types-for 'script'/);
  assert.ok(settings.csp.includes("form-action 'self'"), settings.csp);
  assert.equal(settings.page.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
  assert.equal(settings.page.headers.get('permissions-policy'), null);
  const home = await at('/');
  assert.doesNotMatch(home.csp, /trusted-types/);
  assert.equal(home.page.headers.get('cross-origin-resource-policy'), null);

  // The build's page is read once for every route's policy.
  assert.equal(files.asked.filter((path) => path === '/').length, 1 + 8);
});

test('web.security routes: a sensitive route takes only its own sources, base-uri none with no <base>, and no-transform', async () => {
  const shell = SHELL.replace('<meta charset="utf-8">', '<meta charset="utf-8"><base href="/">');
  const worker = createWorker({
    routes: ['/', '/login', '/authorize', '/embed/:id', '/settings'],
    security: {
      sensitive: false,
      sources: [
        [
          'connect-src',
          ['https://api.oxy.so', 'https://cloudflareinsights.com', 'https://gemies.ai'],
        ],
        ['script-src', ['https://static.cloudflareinsights.com']],
      ],
      routes: [
        // What the build writes for `{ "sensitive": true, "connect": ["https://api.oxy.so"] }`: a sensitive route of an app that is not
        // takes none of the app's sources.
        [
          '/login',
          {
            appSources: false,
            sensitive: true,
            sources: [['connect-src', ['https://api.oxy.so']]],
          },
        ],
        // `"appSources": true`: a sensitive route that keeps them.
        ['/authorize', { appSources: true, sensitive: true, sources: [] }],
        // `"appSources": false` on a route that is not sensitive: exactly its sources.
        ['/embed/[id]', { appSources: false, sources: [['img-src', ['https://cdn.example.com']]] }],
      ],
    },
  });
  const files = assets({ '/': [shell, 'text/html'] });
  const at = async (path) => {
    const page = await worker.fetch(get(path), files);
    return { page, csp: page.headers.get('content-security-policy'), html: await page.text() };
  };

  const login = await at('/login');
  assert.ok(login.csp.includes("connect-src 'self' https://api.oxy.so;"), login.csp);
  assert.ok(login.csp.includes("script-src 'self' 'sha256-"), login.csp);
  assert.doesNotMatch(login.csp, /cloudflareinsights|gemies\.ai/);
  // `base-uri 'none'`, and the page is served without the build's `<base>` (which the policy would refuse); its scripts' hashes are the build's.
  assert.ok(login.csp.includes("base-uri 'none'"), login.csp);
  assert.doesNotMatch(login.html, /<base\b/);
  assert.ok(
    login.csp.includes(await scriptHash('document.querySelectorAll("meta[name=theme-color]")')),
    login.csp,
  );
  assert.equal(login.page.headers.get('cache-control'), 'no-cache, no-transform');

  const authorize = await at('/authorize');
  assert.ok(
    authorize.csp.includes(
      "connect-src 'self' https://api.oxy.so https://cloudflareinsights.com https://gemies.ai;",
    ),
    authorize.csp,
  );
  assert.ok(authorize.csp.includes("base-uri 'none'"), authorize.csp);

  const embed = await at('/embed/1');
  assert.ok(embed.csp.includes("connect-src 'self';"), embed.csp);
  assert.ok(embed.csp.includes("img-src 'self' data: https://cdn.example.com;"), embed.csp);
  assert.doesNotMatch(embed.csp, /cloudflareinsights/);
  // Not sensitive: its `<base>`, `base-uri 'self'`, the cache as it was.
  assert.ok(embed.csp.includes("base-uri 'self'"), embed.csp);
  assert.match(embed.html, /<base href="\/">/);
  assert.equal(embed.page.headers.get('cache-control'), 'no-cache');

  // Every other address: the app's sources.
  const settings = await at('/settings');
  // Compared source by source, never as a substring of the policy.
  const sources = (csp, name) =>
    csp
      .split('; ')
      .find((directive) => directive.startsWith(`${name} `))
      ?.split(' ')
      .slice(1) ?? [];
  assert.deepEqual(sources(settings.csp, 'connect-src'), [
    "'self'",
    'https://api.oxy.so',
    'https://cloudflareinsights.com',
    'https://gemies.ai',
  ]);
  assert.deepEqual(
    sources(settings.csp, 'script-src').filter((source) => !source.startsWith("'sha256-")),
    ["'self'", 'https://static.cloudflareinsights.com'],
  );
  assert.ok(settings.csp.includes("base-uri 'self'"), settings.csp);
  assert.match(settings.html, /<base href="\/">/);
});

const BRIDGE =
  '<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="robots" content="noindex"><title>Oxy</title>' +
  '<script>window.__bridge = 1;</script>' +
  '<script type="module" crossorigin src="/chunk-bridge1.js"></script></head><body></body></html>';

test('web.pages: an address answered by a page of its own, never the app, under the security settings of its address', async () => {
  origin(() => {
    throw new Error('a page of its own is never asked of the document origin');
  });
  const worker = createWorker({
    documents: DOCUMENTS,
    routes: ['/', '/login', '/settings'],
    pages: [['/bridge', BRIDGE]],
    redirects: [['/old-bridge', '/bridge']],
    security: {
      sensitive: false,
      sources: [['connect-src', ['https://api.oxy.so']]],
      routes: [
        ['/login', { sensitive: true, sources: [] }],
        ['/bridge', { sensitive: true, sources: [] }],
      ],
    },
  });
  const files = assets({ '/chunk-bridge1.js': ['bridge()', 'text/javascript'] });
  const page = await worker.fetch(get('/bridge'), files);
  assert.equal(page.status, 200);
  assert.equal(await page.text(), BRIDGE);
  assert.match(page.headers.get('content-type'), /^text\/html/);
  // A sensitive page: no edge or proxy rewrites it.
  assert.equal(page.headers.get('cache-control'), 'no-cache, no-transform');
  // Its own inline script is allowed, the app's page's are not, and its module is a file of the build ('self').
  const csp = page.headers.get('content-security-policy');
  assert.ok(csp.includes(`script-src 'self' ${await scriptHash('window.__bridge = 1;')};`), csp);
  assert.ok(
    !csp.includes(await scriptHash('document.querySelectorAll("meta[name=theme-color]")')),
    csp,
  );
  // The sensitive settings of its address, the app's sources kept.
  assert.ok(csp.includes("form-action 'none'"), csp);
  assert.ok(csp.includes("connect-src 'self' https://api.oxy.so;"), csp);
  assert.equal(page.headers.get('referrer-policy'), 'no-referrer');
  assert.match(page.headers.get('permissions-policy'), /publickey-credentials-get=\(\)/);
  assert.equal(page.headers.get('cross-origin-opener-policy'), null);
  // Neither the app's page nor the asset server was asked for it.
  assert.deepEqual(files.asked, []);
  // Its script is a file of the build, kept a year; a trailing slash and a HEAD are the same page; a redirect reaches it.
  const script = await worker.fetch(get('/chunk-bridge1.js', { accept: '*/*' }), files);
  assert.equal(await script.text(), 'bridge()');
  assert.equal(script.headers.get('cache-control'), 'public, max-age=31536000, immutable');
  assert.equal((await worker.fetch(get('/bridge/'), files)).status, 200);
  const head = await worker.fetch(get('/bridge', { method: 'HEAD' }), files);
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
  assert.equal((await worker.fetch(get('/old-bridge'), files)).headers.get('location'), '/bridge');
  // Another address is the app, with the app's page's hashes.
  origin(() => new Response('<html></html>', { headers: { 'content-type': 'text/html' } }));
  const app = await worker.fetch(get('/settings'), files);
  assert.match(await app.text(), /<div id="root">/);
  assert.ok(
    app.headers
      .get('content-security-policy')
      .includes(await scriptHash('document.querySelectorAll("meta[name=theme-color]")')),
  );
  assert.equal(app.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
});

test('web.pages without web.security: the page as it is, with no policy', async () => {
  const worker = createWorker({ routes: ['/'], pages: [['/bridge', BRIDGE]] });
  const page = await worker.fetch(get('/bridge'), assets());
  assert.equal(page.status, 200);
  assert.equal(await page.text(), BRIDGE);
  assert.equal(page.headers.get('content-security-policy'), null);
  // Another method is no page: it goes to the assets as it came (there is no origin).
  const posted = await worker.fetch(get('/bridge', { method: 'POST' }), assets());
  assert.equal(posted.status, 404);
});

const ROUTED_SHELL =
  '<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><title>Mention</title>' +
  '<script type="module" src="/entry.js"></script><link rel="modulepreload" href="/chunk-shell1.js">' +
  '<link rel="modulepreload" href="/chunk-home1.js" data-bloom-route><link rel="modulepreload" href="/chunk-home2.js" data-bloom-route>' +
  '</head><body><div id="root"></div></body></html>';
const ROUTE_CHUNKS = [
  ['/', ['/chunk-home1.js', '/chunk-home2.js']],
  ['/p/:id', ['/chunk-post1.js']],
  ['/@:username', ['/chunk-prof1.js', '/chunk-prof2.js']],
  ['/@:username/media', ['/chunk-media1.js']],
];

test("each address's page asks for its own screen's chunks with the entry, in the root route's place", async () => {
  const files = assets({ '/': [ROUTED_SHELL, 'text/html'] });
  const worker = createWorker({ routes: ROUTES, routeChunks: ROUTE_CHUNKS });
  const page = async (path) => (await worker.fetch(get(path), files)).text();
  const post = await page('/p/1');
  // The shell's chunk stays; the root route's give way to the post's, where they were.
  assert.match(
    post,
    /<link rel="modulepreload" href="\/chunk-shell1.js"><link rel="modulepreload" href="\/chunk-post1.js" data-bloom-route><\/head>/,
  );
  assert.doesNotMatch(post, /chunk-home/);
  // The route with more fixed segments wins (`/@:username/media` over `/@:username`).
  const media = await page('/@pepe/media');
  assert.match(media, /chunk-media1.js/);
  assert.doesNotMatch(media, /chunk-prof/);
  assert.match(
    await page('/@pepe'),
    /chunk-prof1.js" data-bloom-route><link rel="modulepreload" href="\/chunk-prof2.js" data-bloom-route>/,
  );
  assert.match(
    await page('/'),
    /chunk-home1.js" data-bloom-route><link rel="modulepreload" href="\/chunk-home2.js" data-bloom-route>/,
  );
  // An address no route has draws no route's screen: none is asked for.
  const missing = await worker.fetch(get('/nothing/here'), files);
  assert.equal(missing.status, 404);
  assert.doesNotMatch(await missing.text(), /data-bloom-route/);
});

test("an origin's first frame is never shown to a reader: hidden from every browser that runs scripts, whatever the parts say", async () => {
  const files = assets();
  const asked = origin(() =>
    parts({
      document: 'page',
      head: POST_HEAD,
      body: '<article>Hello</article>',
      firstFrame: 'public',
    }),
  );
  const html = await (
    await createWorker({ documents: DOCUMENTS, routes: ROUTES }).fetch(get('/p/1'), files)
  ).text();
  // The page never asks for a frame to show.
  assert.equal(asked[0].headers.get('x-bloom-first-frame'), null);
  assert.match(html, /<body><div data-bloom-origin-frame><article>Hello<\/article><\/div>/);
  assert.match(
    html,
    /<style>\[data-bloom-origin-frame\]\{display:none!important\}<\/style><noscript><style>\[data-bloom-origin-frame\]\{display:block!important\}<\/style><\/noscript><\/head>/,
  );
  assert.doesNotMatch(html, /data-bloom-first-frame/);
});

test('a static document adds public content only to its own app route', async () => {
  const name = 'A <place> </script><script>unexpected()</script>';
  const worker = createWorker({
    routes: ['/', '/about', '/other', '/missing'],
    noindex: ['/about'],
    notFound: ['/missing'],
    redirects: [['/before', '/about']],
    staticDocuments: [
      ['/', { body: '<article>Public home</article>', lang: 'es', structuredData: { name } }],
      ['/about', { noscript: '<article>About us</article>', structuredData: [{ name: 'About' }] }],
      ['/missing', { body: 'Must not appear' }],
    ],
  });
  const sessionPage = async (viewer) => {
    const request = get(`/?viewer=${viewer}`);
    request.headers.set('cookie', `viewer=${viewer}`);
    const page = await worker.fetch(request, assets());
    assert.equal(page.status, 200);
    assert.equal(page.headers.get('cache-control'), 'no-cache');
    assert.equal(page.headers.get('set-cookie'), null);
    assert.equal(page.headers.get('x-robots-tag'), null);
    return page.text();
  };
  const page = await sessionPage('one');
  assert.equal(page, await sessionPage('two'));
  assert.doesNotMatch(page, /viewer|<script>unexpected/);
  assert.match(page, /<html data-bloom-lang="server" lang="es">/);
  assert.match(page, /<div data-bloom-origin-frame><article>Public home<\/article><\/div>/);
  assert.match(page, /<title>Mention<\/title>/);
  assert.match(page, /<meta name="description" content="The app">/);
  assert.match(page, /<link rel="canonical" href="https:\/\/mention.org\/">/);
  assert.match(page, /<div id="root"><\/div><script src="\/entry.js"><\/script>/);
  const match =
    /<script data-bloom-head="server" type="application\/ld\+json">(.*?)<\/script>/.exec(page);
  assert.deepEqual(JSON.parse(match[1]), { name });

  const other = await worker.fetch(get('/about/'), assets());
  assert.equal(other.headers.get('x-robots-tag'), 'noindex, follow');
  const about = await other.text();
  assert.match(about, /<noscript><article>About us<\/article><\/noscript>/);
  assert.doesNotMatch(about, /Turn on JavaScript|Public home/);
  assert.match(about, /<noscript><style>#root:empty\{display:none!important\}/);
  assert.match(about, /application\/ld\+json">\[\{"name":"About"\}\]/);
  for (const [path, status] of [
    ['/other', 200],
    ['/missing', 404],
    ['/unknown', 404],
    ['/entry.js', 200],
  ]) {
    const answer = await worker.fetch(get(path), assets());
    assert.equal(answer.status, status);
    assert.doesNotMatch(await answer.text(), /Public home|About us|Must not appear|ld\+json/);
  }
  assert.equal((await worker.fetch(get('/before'), assets())).status, 301);
  const beta = await worker.fetch(get('/', { host: 'beta.mention.org' }), assets());
  assert.equal(beta.headers.get('x-robots-tag'), 'noindex, nofollow');
  assert.equal((await worker.fetch(get('/', { method: 'HEAD' }), assets())).body, null);
});

test('web.noindex can keep a crawler from following links on private pages and app 404s', async () => {
  const routes = ['/', '/saved', '/saved/:id', '/homes/:id'];
  const paths = ['/saved', '/saved/[...rest]'];
  const worker = createWorker({ routes, noindex: { paths, follow: false } });
  for (const path of ['/saved', '/saved/', '/saved/one?tab=2', '/%73aved/two', '/absent']) {
    const response = await worker.fetch(get(path), assets());
    assert.equal(response.status, path === '/absent' ? 404 : 200);
    assert.equal(response.headers.get('x-robots-tag'), 'noindex, nofollow', path);
  }
  for (const path of ['/', '/homes/a', '/entry.js']) {
    assert.equal((await worker.fetch(get(path), assets())).headers.get('x-robots-tag'), null);
  }
  for (const noindex of [paths, { paths }, { paths, follow: true }]) {
    const before = createWorker({ routes, noindex });
    assert.equal(
      (await before.fetch(get('/saved'), assets())).headers.get('x-robots-tag'),
      'noindex, follow',
    );
    assert.equal(
      (await before.fetch(get('/absent'), assets())).headers.get('x-robots-tag'),
      'noindex',
    );
  }
});
