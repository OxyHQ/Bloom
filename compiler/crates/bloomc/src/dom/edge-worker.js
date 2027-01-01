// The Worker of a Bloom web app (ADR 0013, docs/adr/0013-edge-documents.md), written by `bloom build web` into
// `.bloom/dist/web-worker/index.js` with the app's settings (bloom.json's `web`) and its routes. The app keeps its own
// `wrangler.toml` (its name, its custom domain) and points it here:
//
//   main = ".bloom/dist/web-worker/index.js"
//   [assets]
//   binding = "ASSETS"
//   directory = ".bloom/dist/web"
//   run_worker_first = true
//   not_found_handling = "none"
//
// A host of `web.hostRedirects` (`www.gemies.ai`) is answered, whatever the method and the address, with a permanent redirect to
// the same path and query on the host it names (`https://gemies.ai/…`): 301 for a GET or a HEAD, 308 (the method and body kept)
// for any other. Nothing else is asked.
//
// What it answers, in order, for a GET or a HEAD:
//
// 1. An address that moved (`web.redirects`): 301 to where it is now, the query kept.
// 2. A page of its own (`web.pages`, an address the app's routes never have, a sign-in bridge): its HTML as the build bundled
//    it, 200, `no-cache`, never the app's page and never asked of the document origin; its scripts are files of the build.
// 3. A file of the build: served as it is; a hashed chunk (`/chunk-<hash>.js`) for a year. A hashed name the build does
//    not have, or an HTML page under one, is a chunk of another release (an old tab asking for the last release's): 404,
//    never cached, and never the page, even where a route like `/:handle` would answer the address. A file the build does
//    not have whose name has a dot (`/logo.png`, `/sw.js`), asked for by anything but a navigation (an `Accept` without
//    `text/html`: an image, a script, a fetch), is a 404 too, never cached, unless a route of the app answers that address
//    (`/@ana@mastodon.social` is a profile) or the app has a document origin, which says what the address is (robots.txt, a
//    sitemap, its own 404): a script tag or an image never gets the page. A navigation to such an address
//    no route has gets the page with its 404, the app's own not-found screen, as `bloom dev web` does.
//    The headers `web.headers` gives an address (file-route syntax: `/sdk/voice-worklets/[...rest]` → CORS and a year's cache)
//    are added to each file of the build served there with a 2xx or a 304, every matching route's, a more specific
//    route's value of a header over a less specific one's; never to a page, whose headers are the Worker's.
// 4. Every other address is a page: the build's own `index.html` (asked for as `/`, so `/@pepe` never reaches the asset
//    server, which would answer `/%40pepe`), its status from the app's routes (404 for an address no route has; the
//    not-found route counts for none, and an address of `web.notFound` is none though a route draws it: 404, `noindex`); a page
//    at an address of `web.noindex` (`/[...rest]`: every page but `/`) is kept out of search results, `noindex, follow`, where the
//    Worker writes the page's headers (a document origin's answer says its own). With a document origin (`web.documents`), the origin is asked for the page's
//    document (`X-Bloom-Document: parts`) and its answer decides:
//    - `application/vnd.bloom.document+json`: `{ document: "page" | "app", head, body, noscript, lang, interfaceLang }`, merged into the
//      page (its `lang` on `<html>`, marked `data-bloom-lang="server"`, the content's language the runtime keeps over
//      the app's own until the first navigation). "page" is the origin's own page and its status is the page's (a 404, a 410, a 503); "app" is a route of the
//      app the origin has no page for, its status the routes'. Its head goes before `</head>` and takes the place of the
//      build's description, robots, Open Graph, Twitter, canonical and structured data; its `<title>` replaces the build's
//      (the app's own title travels in the entry, `__bloomApp.title`). Its `X-Robots-Tag` and `Retry-After` are the page's; the page itself is
//      `no-cache` (`no-store` when the origin says so), its shared lifetime the edge's copy of the parts (below). Its `body`
//      is the origin's first frame for crawlers and readers without JavaScript: the page puts it in
//      `<div data-bloom-origin-frame>`, hidden from every browser that runs scripts (and shown by `<noscript>` to one that
//      runs none), whatever the parts or the origin's own style say: a reader sees the app itself, never a server's page
//      of it (the owner's rule, 2026-12-12).
//    - a redirect or a 304: relayed, a `Location` on the origin's host moved to the request's (a `beta.` host stays there);
//    - HTML (an origin that does not speak this yet) or an API's JSON to a browser: the page with the routes' status, when
//      the origin answered it as a success or a 404/410; any other status (a 429 of a limiter, a 401, a 403 challenge) is
//      the origin failing, below: a crawler must never read an empty app as the page;
//    - the origin down, slow (5 s) or failing: the page, 503, `Retry-After` (the origin's, else 30), `noindex`, never
//      cached; the edge's copy of the page instead while it is within the origin's `stale-if-error`;
//    - anything else (robots.txt, a sitemap, ActivityPub, oEmbed…): relayed as it is.
//    A page the origin says may be cached at the edge (`public, s-maxage`) is kept under the address it was asked at
//    (`https://<the host this Worker answers><path>`), never under another host's: the edge's cache is the zone's, shared
//    with the zone's own cache rules and with every other Worker in it, so a beta that kept `https://mention.org/p/1`
//    would put its parts where `mention.org` reads its pages. On the documents host (production) that address is the
//    public one, so purging it purges the page; another host (a `beta.`) keeps its copy at most `OTHER_HOST_SECONDS`,
//    as nothing purges it. It is served stale within `stale-while-revalidate` while it is asked for again, and past that
//    within `stale-if-error` only when the origin fails (a deploy, a limiter): the reader and the crawler get the last
//    page, not a 503.
//
// A page asks for its screen's chunks with its entry: the build's `index.html` names the root route's
// (`<link rel="modulepreload" data-bloom-route>`), and the page of another address names that route's in their place
// (`routeChunks`, the bundler's lists), so no screen's code waits for the entry that imports it.
//
// Every other method goes to the origin as it came (the build has no write surface), or to the assets without one.
//
// Who is asking (Bloom ADR 0013, "Edge identity"): the origin sees the Worker's address, not the reader's. With the Worker
// secret `BLOOM_EDGE_KEY` set, every request to the origin carries `X-Bloom-Edge-Key` (the secret, which the origin compares
// with its own copy), `X-Bloom-Client-IP` (the reader's `CF-Connecting-IP`) and `X-Bloom-Verified-Bot` (`1` when the edge
// verified the reader as a search engine or an unfurler: the zone's header named by the Worker variable
// `BLOOM_EDGE_BOT_HEADER`, set by a transform rule on `cf.client.bot`, or `request.cf.verifiedBotCategory`) and
// `X-Bloom-Client-Country` (the reader's country, `request.cf.country`, two letters as Cloudflare says them, `XX` and `T1`
// included; none when Cloudflare gives none). A reader's own `X-Bloom-*` headers never reach the origin. Without the secret
// none is sent.
//
// A page served with its document says where it came from in `X-Bloom-Edge-Cache`: `hit` (the edge's copy), `stale` (the
// edge's copy while it is asked for again), `error` (the edge's copy while the origin fails), `miss` (the origin, then
// kept), `bypass` (the origin, not kept).
// A `beta.` host is `noindex, nofollow` on every answer: the beta is for people who were given the address.
//
// Security headers (`web.security`): when the app writes it, every answer carries `X-Content-Type-Options: nosniff`,
// `X-Frame-Options: DENY`, HSTS (a year, subdomains, preload) and a `Referrer-Policy`, and every page a Content Security
// Policy: the page's own origin, the sources `web.security` lists per directive, and its scripts by hash: the SHA-256 of
// each inline script of the build's own `index.html` (the theme's prepaint, the boot guard, the strings' catalog), read
// once per isolate. A script the document origin merges into the head is never hashed, so it never runs. Styles keep
// `'unsafe-inline'` (the runtime writes `<style>` elements). `sensitive` (an identity provider) adds no referrer, no form
// posts, every powerful feature off (`Permissions-Policy`, WebAuthn included) and `Cross-Origin-Resource-Policy:
// same-origin`. No `Cross-Origin-Opener-Policy` is sent: a sign-in popup answers the page that opened it through
// `window.opener`, which that header severs. `webAssembly` adds `'wasm-unsafe-eval'` to `script-src` (WebAssembly compiles,
// JavaScript's `eval` still never runs); `trustedTypes` requires Trusted Types for scripts and lets only the runtime's own
// policy be made (`bloom-structured-data`, JSON-LD); an address of `embeds` (file-route syntax, `/embed/[id]`) is a page other
// sites may frame: `frame-ancestors *` and no `X-Frame-Options`, every other page unframable. A sensitive page is also
// `base-uri 'none'` (served without the build's `<base>`, which nothing of the build needs) and `Cache-Control: no-transform`
// (no edge or proxy rewrites it: nothing is injected, the zone's analytics beacon included). `routes` (file-route syntax,
// `/login`, `/devices/[id]`) changes all this at some addresses: the most specific route that matches the address (the most
// fixed segments, then the most one-segment values) over the app's settings, a flag it writes replacing the app's and its
// sources added to the app's, or its pages' only ones beside their own when it does not take the app's (`appSources`: a route
// that makes its pages sensitive in an app that is not takes none of the app's unless it says so); its pages' policy and
// headers are that, every other address the app's. A page of its own
// (`web.pages`) takes the settings of its address too, its scripts hashed from its own HTML, never the app's page's.

const PARTS = 'application/vnd.bloom.document+json';
const HASHED = /^\/chunk-[a-z0-9]+\.js$/;
const IMMUTABLE = 'public, max-age=31536000, immutable';
const ORIGIN_TIMEOUT_MS = 5000;
/** A 404 or a 410 of the origin is kept this long at the edge. */
const GONE_SECONDS = 60;
/** The longest a host other than the documents host (a beta, which no purge reaches) keeps a page, fresh and stale. */
const OTHER_HOST_SECONDS = 60;
/** What the origin's page says of itself that the page served keeps. */
const RELAYED = ['cache-control', 'x-robots-tag', 'retry-after'];
/** An identity provider's powerful features: every one off, WebAuthn included. */
const SENSITIVE_PERMISSIONS = [
  'publickey-credentials-get=()',
  'publickey-credentials-create=()',
  'camera=()',
  'microphone=()',
  'geolocation=()',
  'payment=()',
  'usb=()',
  'serial=()',
  'hid=()',
  'bluetooth=()',
  'display-capture=()',
].join(', ');

function createWorker(config) {
  const documents = config.documents ?? null;
  // A fixed route's public parts come from the build. No cookies, query, document origin or edge cache.
  const staticDocuments = new Map(config.staticDocuments ?? []);
  const routes = Array.isArray(config.routes) ? config.routes.map(routeMatcher) : null;
  const redirects = (config.redirects ?? []).map(([from, to]) => redirectRule(from, to));
  /** `web.hostRedirects`: each host answered only with a redirect to another. */
  const hostRedirects = new Map(config.hostRedirects ?? []);
  /** `web.headers`: each address's headers, the less specific first (the written order among equals), so a more specific one's win. */
  const fileHeaders = (config.headers ?? [])
    .map(([address, headers], at) => ({
      matches: redirectRule(address, '/'),
      headers,
      rank: specificity(address),
      at,
    }))
    .sort((a, b) => a.rank[0] - b.rank[0] || a.rank[1] - b.rank[1] || a.at - b.at);
  const notFound = (config.notFound ?? []).map((address) => redirectRule(address, '/'));
  /** Pages kept out of search results. The list form keeps following links. */
  const noindex = (config.noindex?.paths ?? config.noindex ?? []).map((address) =>
    redirectRule(address, '/'),
  );
  const nofollow = config.noindex?.follow === false;
  /** `web.pages`: each address answered by an HTML page of its own, and its inline scripts' hashes once they are read. */
  const pages = (config.pages ?? []).map(([address, html]) => ({
    matches: redirectRule(address, '/'),
    html,
    hashes: null,
  }));
  const security = config.security ?? null;
  const embeds = (security?.embeds ?? []).map((address) => redirectRule(address, '/'));
  /** `web.security.routes`, each merged over the app's settings, the most specific first (the written order among equals). */
  const securityRoutes = (security?.routes ?? [])
    .map(([address, route]) => ({
      matches: redirectRule(address, '/'),
      security: routeSecurity(security, route),
      rank: specificity(address),
    }))
    .sort((a, b) => b.rank[0] - a.rank[0] || b.rank[1] - a.rank[1]);
  /** Each route's chunks, the route with the most fixed segments first (`/explore/media` before `/explore/:tab`). */
  const routeChunks = (config.routeChunks ?? [])
    .map(([pattern, chunks]) => ({
      matches: routeMatcher(pattern),
      chunks,
      fixed: fixedSegments(pattern),
    }))
    .sort((a, b) => b.fixed - a.fixed);
  /** The hashes of this release's page's inline scripts, for its Content Security Policy: read once per isolate, again after a failure. */
  let shellHashes = null;

  function shellHashesOf(env, url) {
    shellHashes ??= (async () => {
      const shell = await env.ASSETS.fetch(new Request(new URL('/', url)));
      if (!shell.ok) throw new Error(`the build's page answered ${shell.status}`);
      return inlineScriptHashes(await shell.text());
    })().catch((error) => {
      shellHashes = null;
      throw error;
    });
    return shellHashes;
  }

  /** The page of its own at `pathname` (`web.pages`), or none. */
  function ownPageAt(pathname) {
    return pages.find((page) => page.matches(pathname) !== null) ?? null;
  }

  /** The page `html` as it is served at `pathname`: a sensitive one without its `<base>` (its policy's `base-uri 'none'`). */
  function pageAt(html, pathname) {
    return security && securityAt(pathname).sensitive ? baseless(html) : html;
  }

  /** The security settings of the page at `pathname`: the most specific route of `web.security.routes` that matches it, else the app's. */
  function securityAt(pathname) {
    return securityRoutes.find((route) => route.matches(pathname) !== null)?.security ?? security;
  }

  /** A file of the build as it is served at `pathname`: with the headers `web.headers` gives that address, when it was found. */
  function withFileHeaders(file, pathname) {
    if (fileHeaders.length === 0 || !(file.ok || file.status === 304)) return file;
    const path = decodedPath(pathname);
    const rules = fileHeaders.filter((rule) => rule.matches(path) !== null);
    if (rules.length === 0) return file;
    const served = new Response(file.body, file);
    for (const rule of rules) {
      for (const [name, value] of rule.headers) served.headers.set(name, value);
    }
    return served;
  }

  /**
   * Whether a route of the app answers `pathname`: an app with no route table is one page, which answers every address. An address of
   * `web.notFound` is none, though a route draws it (an address the app sends on, as `/clips` to a clip).
   */
  function routed(pathname) {
    if (notFound.some((rule) => rule(pathname) !== null)) return false;
    if (!routes) return true;
    const path = decodedPath(pathname);
    return routes.some((matches) => matches(path));
  }

  async function answer(request, env, ctx, url) {
    const reading = request.method === 'GET' || request.method === 'HEAD';
    if (!reading)
      return documents
        ? forward(request, url, env)
        : withFileHeaders(await env.ASSETS.fetch(request), url.pathname);

    for (const rule of redirects) {
      const to = rule(url.pathname);
      if (to) return moved(withQuery(to, url.search));
    }
    // It names this release's files, which the next deploy removes: revalidated every time, as the build's own page is.
    const own = ownPageAt(url.pathname);
    if (own) return htmlPage(pageAt(own.html, url.pathname), 200, { 'cache-control': 'no-cache' });

    if (!url.pathname.startsWith('/@')) {
      const asset = await env.ASSETS.fetch(request);
      if (asset.status === 404 && HASHED.test(url.pathname)) {
        return text('Not found', 404, { 'cache-control': 'no-store' });
      }
      // A file the build does not have, asked for by an image, a script or a fetch: no route answers it, so it is no page. With a
      // document origin the origin says what it is (robots.txt, a sitemap, its own 404).
      if (
        asset.status === 404 &&
        !documents &&
        namesFile(url.pathname) &&
        !navigates(request) &&
        !(routes && routed(url.pathname))
      ) {
        return text('Not found', 404, { 'cache-control': 'no-store' });
      }
      if (asset.status !== 404) {
        const html = isHtml(asset);
        if (HASHED.test(url.pathname)) {
          if (html) return text('Not found', 404, { 'cache-control': 'no-store' });
          const served = new Response(asset.body, asset);
          if (asset.status === 200 || asset.status === 304)
            served.headers.set('cache-control', IMMUTABLE);
          return withFileHeaders(served, url.pathname);
        }
        // The build's own page answers `/`: that address is a page like any other, with its document.
        if (!(html && (url.pathname === '/' || url.pathname === '/index.html')))
          return withFileHeaders(asset, url.pathname);
      }
    }
    return page(request, env, ctx, url);
  }

  /** The build's page with the chunks of the route at `pathname` in place of the root route's (none for an address no route has). */
  function withRouteChunks(html, pathname) {
    if (routeChunks.length === 0) return html;
    const path = decodedPath(pathname);
    const chunks = routed(pathname) ? (routeChunks.find((r) => r.matches(path))?.chunks ?? []) : [];
    const links = chunks
      .map((href) => `<link rel="modulepreload" href="${escapeAttribute(href)}" data-bloom-route>`)
      .join('');
    let placed = false;
    const replaced = html.replace(/<link\b[^>]*\bdata-bloom-route\b[^>]*>/gi, () => {
      if (placed) return '';
      placed = true;
      return links;
    });
    return placed ? replaced : beforeHeadClose(html, links);
  }

  async function page(request, env, ctx, url) {
    const shell = pageAt(
      withRouteChunks(
        await (await env.ASSETS.fetch(new Request(new URL('/', url)))).text(),
        url.pathname,
      ),
      url.pathname,
    );
    const status = routed(url.pathname) ? 200 : 404;
    const path = nofollow ? decodedPath(url.pathname) : url.pathname;
    const kept = noindex.some(
      (rule) => rule(path) !== null || (path !== url.pathname && rule(url.pathname) !== null),
    );
    const appHeaders = (code) => {
      const headers = { 'cache-control': 'no-cache' };
      if (code === 404 || kept) {
        headers['x-robots-tag'] = nofollow
          ? 'noindex, nofollow'
          : code === 404
            ? 'noindex'
            : 'noindex, follow';
      }
      return headers;
    };
    if (!documents) {
      const parts =
        status === 200 && staticDocuments.size
          ? staticDocuments.get(decodedPath(url.pathname).replace(/\/$/, '') || '/')
          : null;
      return htmlPage(parts ? staticPage(shell, parts) : shell, status, appHeaders(status));
    }

    const found = await documentOf(request, url, ctx, env);
    if (found.kind === 'relay') return found.response;
    if (found.kind === 'failed') {
      return htmlPage(shell, 503, {
        'cache-control': 'no-store',
        'retry-after': found.retryAfter ?? '30',
        'x-robots-tag': 'noindex',
      });
    }
    if (found.kind === 'shell') return htmlPage(shell, status, appHeaders(status));

    const { parts, headers } = found;
    const own = parts.document === 'page';
    const code = own ? found.status : status;
    // The merged page names this release's chunks, which the next deploy removes: a browser revalidates it every time
    // (`no-cache`), as it does the build's own page, and an origin's `no-store` stays. The origin's shared lifetime
    // (`s-maxage`, `stale-while-revalidate`) is the edge's, kept on the document's parts (`documentOf`), never on the page.
    const control = (headers['cache-control'] ?? '').toLowerCase();
    const served = {
      ...headers,
      'cache-control': /no-store/.test(control) ? 'no-store' : 'no-cache',
    };
    if (!own && code === 404) served['x-robots-tag'] = 'noindex';
    served['x-bloom-edge-cache'] = found.cache ?? 'bypass';
    return htmlPage(merge(shell, parts), code, served, found.vary);
  }

  /** The page's document: the edge's copy while it is fresh (or stale and being asked for again), else the origin's answer. */
  async function documentOf(request, url, ctx, env) {
    const cache = globalThis.caches?.default;
    // The edge keeps the page, so only a request a page answers reads or writes the copy: one whose `Accept` takes HTML
    // (or says nothing, or takes any type). An ActivityPub consumer asking for `/@user` (`application/activity+json`) is the
    // origin's to answer (its redirect to the actor), never the page kept for the readers.
    const cacheable =
      cache &&
      !request.headers.has('authorization') &&
      !request.headers.has('cookie') &&
      takesPage(request);
    const key = new Request(cacheKey(url));
    const ask = async () => {
      const found = classify(await askOrigin(request, url, env), request, url);
      if (cacheable && found.kind === 'parts') {
        const keep = keptFor(keeping(found), url);
        if (keep) {
          await cache.put(key, stored(found, keep));
          found.cache = 'miss';
        } else {
          // The origin no longer lets the edge keep this page (`no-cache`, `private`, a status kept for none): the copy kept
          // before goes, or the next readers would be served it stale until its lifetime ran out, the origin's answer unseen.
          await cache.delete(key);
        }
      }
      return found;
    };
    if (cacheable) {
      const hit = await cache.match(key);
      if (hit) {
        const age = (Date.now() - Number(hit.headers.get('x-bloom-stored-at'))) / 1000;
        const fresh = Number(hit.headers.get('x-bloom-fresh'));
        const stale = Number(hit.headers.get('x-bloom-stale'));
        const error = Number(hit.headers.get('x-bloom-error')) || 0;
        if (age <= fresh + stale) {
          if (age > fresh) ctx?.waitUntil?.(ask().catch(() => undefined));
          return { kind: 'parts', ...(await hit.json()), cache: age > fresh ? 'stale' : 'hit' };
        }
        // Past its lifetime, within `stale-if-error`: the origin's answer, or the kept page when the origin fails.
        if (age <= fresh + stale + error) {
          const found = await ask();
          if (found.kind !== 'failed') return found;
          return { kind: 'parts', ...(await hit.json()), cache: 'error' };
        }
      }
    }
    return ask();
  }

  /** How long the edge keeps a page: `[fresh, stale, error]` seconds (`error`: served only while the origin fails), or none. */
  function keeping(found) {
    if (found.status === 404 || found.status === 410) return [GONE_SECONDS, 0, 0];
    if (found.status !== 200) return null;
    const control = (found.headers['cache-control'] ?? '').toLowerCase();
    const shared = /(?:^|,)\s*s-maxage=(\d+)/.exec(control);
    if (!/(?:^|,)\s*public\b/.test(control) || !shared || /no-store|private/.test(control))
      return null;
    const stale = /(?:^|,)\s*stale-while-revalidate=(\d+)/.exec(control);
    const error = /(?:^|,)\s*stale-if-error=(\d+)/.exec(control);
    return [Number(shared[1]), stale ? Number(stale[1]) : 0, error ? Number(error[1]) : 0];
  }

  /** How long this host keeps it: the documents host as the origin says, any other host at most `OTHER_HOST_SECONDS`. */
  function keptFor(keep, url) {
    if (!keep || !documents.host || url.host === documents.host) return keep;
    const fresh = Math.min(keep[0], OTHER_HOST_SECONDS);
    const stale = Math.min(keep[1], OTHER_HOST_SECONDS - fresh);
    return [fresh, stale, Math.min(keep[2], OTHER_HOST_SECONDS - fresh - stale)];
  }

  function stored(found, [fresh, stale, error]) {
    const { status, headers, vary, parts } = found;
    return new Response(JSON.stringify({ status, headers, vary, parts }), {
      headers: {
        'content-type': 'application/json',
        'cache-control': `public, max-age=${Math.max(1, fresh + stale + error)}`,
        'x-bloom-stored-at': String(Date.now()),
        'x-bloom-fresh': String(fresh),
        'x-bloom-stale': String(stale),
        'x-bloom-error': String(error),
      },
    });
  }

  async function askOrigin(request, url, env) {
    const headers = new Headers({
      'x-bloom-document': 'parts',
      'x-forwarded-host': documents.host ?? url.host,
      'x-forwarded-proto': 'https',
    });
    for (const name of ['accept', 'accept-language', 'user-agent']) {
      const value = request.headers.get(name);
      if (value) headers.set(name, value);
    }
    const client = request.headers.get('cf-connecting-ip');
    if (client) headers.set('x-forwarded-for', client);
    identify(headers, request, env);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ORIGIN_TIMEOUT_MS);
    try {
      const response = await fetch(`${documents.origin}${url.pathname}${url.search}`, {
        method: 'GET',
        headers,
        redirect: 'manual',
        signal: controller.signal,
      });
      // The body is read under the same deadline: a page is never held by an origin that trickles.
      const body = await response.arrayBuffer();
      return { response, body };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  /** What the origin's answer is for the page asked for. */
  function classify(asked, request, url) {
    if (!asked) return { kind: 'failed' };
    const { response, body } = asked;
    const failed = () => ({ kind: 'failed', retryAfter: retryAfterOf(response) });
    const type = (response.headers.get('content-type') ?? '').toLowerCase();
    const location = response.headers.get('location');
    if (response.status >= 300 && response.status < 400 && location) {
      const headers = relayHeaders(response);
      headers.set('location', ourLocation(location, url));
      return { kind: 'relay', response: new Response(null, { status: response.status, headers }) };
    }
    if (response.status === 304)
      return {
        kind: 'relay',
        response: new Response(null, { status: 304, headers: relayHeaders(response) }),
      };
    if (type.startsWith(PARTS)) {
      let parts;
      try {
        parts = JSON.parse(new TextDecoder().decode(body));
      } catch {
        return failed();
      }
      if (!parts || typeof parts !== 'object') return failed();
      const headers = {};
      for (const name of RELAYED) {
        const value = response.headers.get(name);
        if (value) headers[name] = value;
      }
      const vary = (response.headers.get('vary') ?? '')
        .split(',')
        .map((v) => v.trim())
        .filter((v) => v && v.toLowerCase() !== 'x-bloom-document');
      return { kind: 'parts', status: response.status, headers, vary, parts };
    }
    // An answer that is no document is the build's page only when the origin meant it (a success, or an address it has
    // no page for): a limiter's 429, a 401, a challenge's 403 is the origin not answering, never an empty page with a 200.
    const meant =
      (response.status >= 200 && response.status < 300) ||
      response.status === 404 ||
      response.status === 410;
    if (type.startsWith('text/html')) return meant ? { kind: 'shell' } : failed();
    const browser = (request.headers.get('accept') ?? '').toLowerCase().includes('text/html');
    if (browser && /^application\/json\b/.test(type)) return meant ? { kind: 'shell' } : failed();
    if (response.status >= 500) return failed();
    return {
      kind: 'relay',
      response: new Response(body, { status: response.status, headers: relayHeaders(response) }),
    };
  }

  /** A `Location` on the origin's host (or the documents host) is the request's own: a `beta.` host stays on beta. */
  function ourLocation(location, url) {
    const ours = documents.host ?? url.host;
    let resolved;
    try {
      resolved = new URL(location, `https://${ours}`);
    } catch {
      return location;
    }
    const originHost = new URL(documents.origin).host;
    if (resolved.host === ours || resolved.host === originHost) {
      return `${url.origin}${resolved.pathname}${resolved.search}${resolved.hash}`;
    }
    return resolved.toString();
  }

  async function forward(request, url, env) {
    const headers = new Headers(request.headers);
    headers.set('x-forwarded-host', documents.host ?? url.host);
    headers.set('x-forwarded-proto', 'https');
    headers.delete('host');
    identify(headers, request, env);
    const body =
      request.method === 'GET' || request.method === 'HEAD'
        ? undefined
        : await request.arrayBuffer();
    try {
      const response = await fetch(`${documents.origin}${url.pathname}${url.search}`, {
        method: request.method,
        headers,
        body,
        redirect: 'manual',
      });
      const relayed = new Response(response.body, {
        status: response.status,
        headers: relayHeaders(response),
      });
      const location = response.headers.get('location');
      if (location) relayed.headers.set('location', ourLocation(location, url));
      return relayed;
    } catch {
      return text('Service unavailable', 503, { 'retry-after': '30', 'cache-control': 'no-store' });
    }
  }

  return {
    async fetch(request, env, ctx) {
      const url = new URL(request.url);
      const host = hostRedirects.get(url.hostname);
      if (host) {
        const to = `https://${host}${url.pathname}${url.search}`;
        const reading = request.method === 'GET' || request.method === 'HEAD';
        const response = reading
          ? moved(to)
          : new Response(null, { status: 308, headers: { location: to } });
        return finish(security ? secured(response, security, null) : response, request, url);
      }
      if (!security) return finish(await answer(request, env, ctx, url), request, url);
      const here = securityAt(url.pathname);
      // A page of its own allows its own inline scripts, never the app's page's; any other address the app's page's.
      const own =
        request.method === 'GET' || request.method === 'HEAD' ? ownPageAt(url.pathname) : null;
      let hashes;
      try {
        if (own) own.hashes ??= await inlineScriptHashes(own.html);
        hashes = own ? own.hashes : await shellHashesOf(env, url);
      } catch {
        // No policy, no page: one served without its scripts' hashes would not start, and one without a policy is not served.
        return finish(
          secured(
            text('Service unavailable', 503, { 'retry-after': '5', 'cache-control': 'no-store' }),
            here,
            null,
          ),
          request,
          url,
        );
      }
      const embeddable = embeds.some((rule) => rule(url.pathname) !== null);
      return finish(
        secured(
          await answer(request, env, ctx, url),
          here,
          contentSecurityPolicy(here, hashes),
          embeddable,
        ),
        request,
        url,
      );
    },
  };
}

/**
 * The edge cache's key for the page at `url`: the address it was asked at, on the host this Worker answers. Never the
 * documents host's when the Worker answers another (a beta): the zone's cache is shared, and a key on the public host
 * is the public page's own.
 */
function cacheKey(url) {
  return `https://${url.host}${url.pathname}${url.search}`;
}

/** The headers that say who is asking (the header comment's "Who is asking"): the reader's own `X-Bloom-*` go first. */
function identify(headers, request, env) {
  for (const name of [...headers.keys()]) {
    if (name.toLowerCase().startsWith('x-bloom-') && name.toLowerCase() !== 'x-bloom-document')
      headers.delete(name);
  }
  const key = env?.BLOOM_EDGE_KEY;
  if (!key) return;
  headers.set('x-bloom-edge-key', key);
  const client = request.headers.get('cf-connecting-ip');
  if (client) headers.set('x-bloom-client-ip', client);
  headers.set('x-bloom-verified-bot', verifiedBot(request, env) ? '1' : '0');
  const country = clientCountry(request);
  if (country) headers.set('x-bloom-client-country', country);
}

/**
 * The reader's country as Cloudflare places their address (`request.cf.country`, ISO 3166-1 alpha-2, upper case; `XX` is
 * unknown and `T1` Tor, which the origin decides what to make of), or null when the request carries none (a local run).
 * Never the Worker's own location: the request's `cf` describes the reader's connection to this Worker.
 */
function clientCountry(request) {
  const country = request.cf?.country;
  if (typeof country !== 'string') return null;
  const code = country.trim().toUpperCase();
  return /^[A-Z0-9]{2}$/.test(code) ? code : null;
}

/** Whether the edge verified the reader as a known bot: the zone's own header, else Cloudflare's verdict on the request. */
function verifiedBot(request, env) {
  const name = env?.BLOOM_EDGE_BOT_HEADER;
  if (name) {
    const value = (request.headers.get(name) ?? '').trim().toLowerCase();
    if (value === '1' || value === 'true') return true;
  }
  const cf = request.cf ?? {};
  return Boolean(cf.verifiedBotCategory) || cf.botManagement?.verifiedBot === true;
}

/** The origin's `Retry-After` in seconds (1 to 3600), for the 503 a failing origin makes; none for a date or nonsense. */
function retryAfterOf(response) {
  const value = (response.headers.get('retry-after') ?? '').trim();
  if (!/^\d{1,4}$/.test(value)) return undefined;
  const seconds = Number(value);
  return seconds >= 1 && seconds <= 3600 ? String(seconds) : undefined;
}

/** The headers of an answer that is passed on: all but the connection's own. */
function relayHeaders(response) {
  const headers = new Headers(response.headers);
  for (const name of [
    'connection',
    'keep-alive',
    'transfer-encoding',
    'content-length',
    'content-encoding',
  ]) {
    headers.delete(name);
  }
  return headers;
}

/** A document from the build keeps the shell's metadata. A JSON-LD string cannot end its script element. */
function staticPage(shell, parts) {
  let html = merge(shell, parts);
  // Without JavaScript the empty mount has a minimum height of one viewport. Leave that space
  // to the document, including a noscript fallback that follows the mount in the shell.
  if (parts.body || parts.noscript) {
    html = beforeHeadClose(
      html,
      '<noscript><style>#root:empty{display:none!important}</style></noscript>',
    );
  }
  if (!parts.structuredData) return html;
  const data = JSON.stringify(parts.structuredData).replace(/</g, '\\u003c');
  return beforeHeadClose(
    html,
    `<script data-bloom-head="server" type="application/ld+json">${data}</script>`,
  );
}

/** The page with `head`, `body`, `noscript` and `lang` of the origin's document in it. */
function merge(shell, parts) {
  let html = shell;
  const head = typeof parts.head === 'string' ? parts.head : '';
  if (head) {
    html = html
      .replace(/<meta\b[^>]*>/gi, (tag) => (supersededMeta(tag) ? '' : tag))
      .replace(/<link\b[^>]*>/gi, (tag) =>
        /\brel\s*=\s*(["']?)canonical\1[\s/>]/i.test(tag) ? '' : tag,
      );
    // The shell's own structured data gives way to the origin's. Removed until none is left, so a block
    // that removing another one joins together is removed too.
    const structured =
      /<script\b[^>]*\btype\s*=\s*(["'])application\/ld\+json\1[^>]*>[\s\S]*?<\/script>/gi;
    for (let before = ''; before !== html; ) {
      before = html;
      html = html.replace(structured, '');
    }
    let addition = head;
    const title = /<title\b([^>]*)>([\s\S]*?)<\/title>/i.exec(head);
    if (title) {
      addition = head.replace(title[0], '');
      const own = /<title\b[^>]*>[\s\S]*?<\/title>/i.exec(html);
      html = own ? html.replace(own[0], () => title[0]) : beforeHeadClose(html, title[0]);
    }
    html = beforeHeadClose(html, addition);
  }
  if (typeof parts.lang === 'string' && /^[A-Za-z0-9-]{1,35}$/.test(parts.lang)) {
    const lang = parts.lang;
    html = /<html\b[^>]*\blang\s*=/i.test(html)
      ? html.replace(
          /(<html\b[^>]*\blang\s*=\s*)(["'])[^"']*\2/i,
          (_m, lead, quote) => `${lead}${quote}${lang}${quote}`,
        )
      : html.replace(/<html\b/i, `<html lang="${lang}"`);
    // The content's language, the server's like its head: the runtime keeps it over the app's own while the page is at
    // this address (`server-head.ts`), then the app's language is the page's again.
    if (!/<html\b[^>]*\bdata-bloom-lang\s*=/i.test(html))
      html = html.replace(/<html\b/i, '<html data-bloom-lang="server"');
  }
  // The interface language the reader asked the page for (`interfaceLang`: an explicit choice such as `?hl=es`, which is not the
  // content's language): marked on the root before the page's head runs, so the catalog the page starts with, and the locale it
  // draws its first frame in, are that language's. A `lang` alone never is: a Spanish post's page is not a reason for a
  // Spanish interface.
  if (typeof parts.interfaceLang === 'string' && /^[A-Za-z0-9-]{1,35}$/.test(parts.interfaceLang)) {
    const tag = parts.interfaceLang;
    html = /<html\b[^>]*\bdata-bloom-ui-lang\s*=/i.test(html)
      ? html.replace(
          /(<html\b[^>]*\bdata-bloom-ui-lang\s*=\s*)(["'])[^"']*\2/i,
          (_m, lead, quote) => `${lead}${quote}${tag}${quote}`,
        )
      : html.replace(/<html\b/i, `<html data-bloom-ui-lang="${tag}"`);
  }
  const bodyAt = /<body\b[^>]*>/i.exec(html);
  if (typeof parts.noscript === 'string' && parts.noscript) {
    const block = `<noscript>${parts.noscript}</noscript>`;
    const start = bodyAt ? bodyAt.index : 0;
    const rest = html.slice(start);
    const found = /<noscript\b[^>]*>[\s\S]*?<\/noscript>/i.exec(rest);
    html = found
      ? html.slice(0, start) + rest.replace(found[0], () => block)
      : afterBodyOpen(html, block);
  }
  // The origin's first frame is for crawlers and readers without JavaScript: the page hides it from every browser that runs
  // scripts itself (whatever the origin's own style does), and a reader sees the app, never a server's page of it.
  if (typeof parts.body === 'string' && parts.body) {
    html = beforeHeadClose(html, ORIGIN_FRAME_STYLE);
    html = afterBodyOpen(html, `<div data-bloom-origin-frame>${parts.body}</div>`);
  }
  return html;
}

/** Hides the origin's first frame from a browser that runs scripts; a browser that runs none shows it. */
const ORIGIN_FRAME_STYLE =
  '<style>[data-bloom-origin-frame]{display:none!important}</style>' +
  '<noscript><style>[data-bloom-origin-frame]{display:block!important}</style></noscript>';

/** A route pattern's fixed segments (`/explore/media` has two, `/explore/:tab` one). */
function fixedSegments(pattern) {
  return pattern.split('/').filter((segment) => segment && !/^[:*]/.test(segment)).length;
}

function escapeAttribute(text) {
  return String(text).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

/** The build's head tags the origin's head takes the place of. */
function supersededMeta(tag) {
  const named = /\bname\s*=\s*(["'])([^"']*)\1/i.exec(tag)?.[2]?.toLowerCase();
  if (named && (named === 'description' || named === 'robots' || named.startsWith('twitter:')))
    return true;
  const property = /\bproperty\s*=\s*(["'])([^"']*)\1/i.exec(tag)?.[2]?.toLowerCase();
  return Boolean(property?.startsWith('og:'));
}

function beforeHeadClose(html, snippet) {
  if (!snippet) return html;
  return /<\/head>/i.test(html)
    ? html.replace(/<\/head>/i, () => `${snippet}</head>`)
    : snippet + html;
}

function afterBodyOpen(html, snippet) {
  return /<body\b[^>]*>/i.test(html)
    ? html.replace(/<body\b[^>]*>/i, (tag) => `${tag}${snippet}`)
    : html + snippet;
}

function htmlPage(html, status, headers, vary = []) {
  const served = new Headers({ 'content-type': 'text/html; charset=utf-8', ...headers });
  const varies = ['Accept-Encoding', ...vary.filter((v) => v.toLowerCase() !== 'accept-encoding')];
  served.set('vary', varies.join(', '));
  return new Response(html, { status, headers: served });
}

function text(body, status, headers) {
  return new Response(body, {
    status,
    headers: { 'content-type': 'text/plain; charset=utf-8', ...headers },
  });
}

function moved(location) {
  return new Response(null, {
    status: 301,
    headers: { location, 'cache-control': 'public, max-age=3600' },
  });
}

/**
 * The settings of a route of `web.security.routes` over the app's `security`: a flag it writes replaces the app's, its sources are
 * added to the app's directive by directive, or are the only ones beside the page's own when it does not take the app's (`appSources`).
 */
function routeSecurity(security, route) {
  // `appSources` (decided by the build: false for a route that makes its pages sensitive in an app that is not, unless it says so):
  // the app's sources apply here too, or only the route's own and the page's.
  const inherited = route.appSources === false ? [] : (security.sources ?? []);
  const sources = new Map(inherited.map(([directive, list]) => [directive, list]));
  for (const [directive, list] of route.sources ?? []) {
    sources.set(directive, [...new Set([...(sources.get(directive) ?? []), ...list])]);
  }
  return {
    ...security,
    sensitive: route.sensitive ?? security.sensitive,
    webAssembly: route.webAssembly ?? security.webAssembly,
    trustedTypes: route.trustedTypes ?? security.trustedTypes,
    sources: [...sources],
  };
}

/** How specific an address in file-route syntax is: its fixed segments, then its one-segment values (`[id]` before `[...rest]`). */
function specificity(address) {
  const segments = address.split('/').filter(Boolean);
  const values = segments.filter((segment) => segment.startsWith('['));
  return [
    segments.length - values.length,
    values.filter((segment) => !segment.startsWith('[...')).length,
  ];
}

/** The page's Content Security Policy: its own origin, `web.security`'s sources and its inline scripts' `hashes`. */
function contentSecurityPolicy(security, hashes) {
  const directives = {
    'default-src': ["'self'"],
    // The build's page names its own `<base>`; a sensitive page is served without it (`baseless`), and nothing of the build's needs it.
    'base-uri': [security.sensitive ? "'none'" : "'self'"],
    'form-action': [security.sensitive ? "'none'" : "'self'"],
    'frame-ancestors': ["'none'"],
    'object-src': ["'none'"],
    'script-src': ["'self'", ...(security.webAssembly ? ["'wasm-unsafe-eval'"] : []), ...hashes],
    'script-src-attr': ["'none'"],
    'style-src': ["'self'", "'unsafe-inline'"],
    'img-src': ["'self'", 'data:'],
    'font-src': ["'self'", 'data:'],
    'media-src': ["'self'"],
    'connect-src': ["'self'"],
  };
  for (const [directive, sources] of security.sources ?? []) {
    directives[directive] = [...new Set([...(directives[directive] ?? ["'self'"]), ...sources])];
  }
  return [
    ...Object.entries(directives).map(([name, sources]) => `${name} ${sources.join(' ')}`),
    ...(security.trustedTypes
      ? ["require-trusted-types-for 'script'", 'trusted-types bloom-structured-data']
      : []),
    'upgrade-insecure-requests',
  ].join('; ');
}

/** The CSP sources of `html`'s inline scripts (none with a `src`, none of a data type such as JSON-LD): `'sha256-…'` each. */
async function inlineScriptHashes(html) {
  const hashes = new Set();
  for (const [, attributes, body] of html.matchAll(
    /<script\b([^>]*)>([\s\S]*?)<\/script\b[^>]*>/gi,
  )) {
    if (/\bsrc\s*=/i.test(attributes)) continue;
    const type = /\btype\s*=\s*(["']?)([^"'\s>]+)\1/i.exec(attributes)?.[2]?.toLowerCase();
    if (
      type &&
      !['module', 'text/javascript', 'application/javascript', 'importmap'].includes(type)
    )
      continue;
    const digest = new Uint8Array(
      await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body)),
    );
    hashes.add(`'sha256-${btoa(String.fromCharCode(...digest))}'`);
  }
  return [...hashes];
}

/**
 * `response` with `web.security`'s headers: the policy on a page, the rest on every answer. An `embeddable` address (`embeds`) may be
 * framed by any site: its policy's `frame-ancestors` is `*` and it sends no `X-Frame-Options`.
 */
function secured(response, security, csp, embeddable = false) {
  const served = new Response(response.body, response);
  const headers = served.headers;
  if (csp && isHtml(served)) {
    headers.set(
      'content-security-policy',
      embeddable ? csp.replace("frame-ancestors 'none'", 'frame-ancestors *') : csp,
    );
  }
  headers.set('x-content-type-options', 'nosniff');
  if (!embeddable) headers.set('x-frame-options', 'DENY');
  headers.set(
    'referrer-policy',
    security.sensitive ? 'no-referrer' : 'strict-origin-when-cross-origin',
  );
  headers.set('strict-transport-security', 'max-age=31536000; includeSubDomains; preload');
  if (security.sensitive) {
    headers.set('permissions-policy', SENSITIVE_PERMISSIONS);
    headers.set('cross-origin-resource-policy', 'same-origin');
    // No proxy or edge feature rewrites a sensitive page (`no-transform`): nothing is injected into it, the zone's analytics beacon
    // included, which its policy would refuse anyway.
    if (isHtml(served)) {
      const control = headers.get('cache-control');
      if (!control) headers.set('cache-control', 'no-transform');
      else if (!/\bno-transform\b/i.test(control))
        headers.set('cache-control', `${control}, no-transform`);
    }
  }
  return served;
}

/** `html` without its `<base>` element: a sensitive page's policy is `base-uri 'none'`, which would refuse it (and say so in the console). */
function baseless(html) {
  return html.replace(/<base\b[^>]*>/i, '');
}

function isHtml(response) {
  return (response.headers.get('content-type') ?? '').toLowerCase().startsWith('text/html');
}

/** The answer as the request's host says it: `noindex` on a beta, no body for a HEAD. */
function finish(response, request, url) {
  let served = response;
  if (url.hostname.startsWith('beta.')) {
    served = new Response(served.body, served);
    served.headers.set('x-robots-tag', 'noindex, nofollow');
  }
  if (request.method === 'HEAD' && served.body) {
    served = new Response(null, { status: served.status, headers: served.headers });
  }
  return served;
}

/** Whether the last segment of `pathname` names a file: it has a dot (`/logo.png`, `/robots.txt`), as `bloom dev web` reads it. */
function namesFile(pathname) {
  return (pathname.split('/').pop() ?? '').includes('.');
}

// Whether the page can answer `request`: its `Accept` takes HTML or any type, or is absent.
function takesPage(request) {
  const accept = (request.headers.get('accept') ?? '').toLowerCase();
  return accept === '' || accept.includes('text/html') || accept.includes('*/*');
}

/** Whether `request` is a navigation (a browser opening the address, a crawler reading the page): its `Accept` takes HTML. */
function navigates(request) {
  return (request.headers.get('accept') ?? '').toLowerCase().includes('text/html');
}

/** The path with each segment decoded (`%40` is `@`), so a route is matched as the router reads the address. */
function decodedPath(pathname) {
  return pathname
    .split('/')
    .map((segment) => {
      try {
        return decodeURIComponent(segment);
      } catch {
        return segment;
      }
    })
    .join('/');
}

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * A route's address as the navigators write it (`/p/:id`, `/@:username`, `/search/:query?` for an Optional value,
 * `/docs/*rest` for the rest) as a test of a decoded path. A trailing slash is the same address.
 */
function routeMatcher(pattern) {
  if (pattern === '/') return (path) => path === '/' || path === '';
  let source = '^';
  for (const segment of pattern.split('/').filter(Boolean)) {
    if (segment.startsWith('*')) {
      source += '(?:/.+)';
      continue;
    }
    const optional = /^:[A-Za-z0-9_]+\?$/.test(segment);
    const body = (optional ? segment.slice(0, -1) : segment)
      .split(/(:[A-Za-z0-9_]+)/)
      .map((part) => (part.startsWith(':') ? '[^/]+' : escapeRegex(part)))
      .join('');
    source += optional ? `(?:/${body})?` : `/${body}`;
  }
  const test = new RegExp(`${source}/?$`);
  return (path) => test.test(path);
}

/** A redirect of `web.redirects` (`/post/[id]` → `/p/[id]`): the address it sends `pathname` to, or none. */
function redirectRule(from, to) {
  const names = [];
  let source = '^';
  for (const segment of from.split('/').filter(Boolean)) {
    const value = /^\[(\.\.\.)?([A-Za-z0-9_]+)\]$/.exec(segment);
    if (value) {
      names.push(value[2]);
      source += value[1] ? '/(.+)' : '/([^/]+)';
    } else {
      source += `/${escapeRegex(segment)}`;
    }
  }
  if (source === '^') source = '^/?';
  const test = new RegExp(`${source}/?$`);
  return (pathname) => {
    const match = test.exec(pathname);
    if (!match) return null;
    const values = Object.fromEntries(names.map((name, at) => [name, match[at + 1]]));
    return to.replace(/\[(?:\.\.\.)?([A-Za-z0-9_]+)\]/g, (_m, name) => values[name] ?? '');
  };
}

function withQuery(to, search) {
  if (!search) return to;
  return to.includes('?') ? `${to}&${search.slice(1)}` : `${to}${search}`;
}

export { createWorker }; // bloom:test-only
