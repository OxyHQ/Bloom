# ADR 0013: A page per address at the edge, from the app's document origin

- **Status:** accepted 2026-12-10. Built (2026-12-17 also `web.hostRedirects`, `web.headers`, a missing file never the page): bloom.json's `web`, the Worker `bloom build web` writes, the DOM runtime's handoff of the server's head;
  2026-12-11 the first load (each address's chunks, the stylesheet off the paint's path); 2026-12-12 an origin's first frame never shown to a reader,
  `web.security.routes` (a policy per route), `web.pages` (pages of their own).
  Not built: server rendering of Bloom screens, a `head(params)` of a route written in Bloom (below, Later).
- **Resumen (es):** [0013-resumen-es.md](0013-resumen-es.md).
- **Builds on:** [ADR 0004](0004-leaving-react.md) (the DOM renderer), [ADR 0010](0010-file-routes.md) (file routes), [ADR 0012](0012-bloom-json-and-folder-modules.md)
  (bloom.json), [the document's head](../document-head.md).

## Why

`bloom build web` writes a static page: one `index.html`, the same for every address. Each app then put a hand-written Cloudflare Worker in front
of it (Mention's and Gemies' `deploy/web/worker.js`, near copies) that added cache headers and `noindex` on a beta. A crawler asking for
`/p/<id>` got that one page: the app's title, no description, no canonical, no structured data, a `200` for an address no route has, and no
robots.txt or sitemap. What ranks Mention on `main` today (prerendered posts and profiles with their JSON-LD, `noindex` for thin, sensitive and
opted-out pages, canonicals, real 404s and 410s, sitemaps, robots.txt, permanent redirects) is rendered by Mention's backend, which wraps the old
app's shell. Moving the web to the Bloom page would have lost all of it.

What decides those answers is data the app does not have and must not: whether a post's raw safety signals or its author's opt-out keep it out
of search engines, whether a remote actor allows indexing, whether a page is thin. Mention's backend reads them on the request path and its
public API does not expose them. A page cannot be decided at the edge from the app's API clients alone.

## Decision

**Every Bloom web app gets a generated Worker; an app with a server that knows its pages names it as its document origin, and the Worker merges
that origin's document of each address into the build's own page.**

### bloom.json's `web`

```jsonc
"web": {
  // The document origin (optional): asked for every address that is no file of the build.
  "documents": { "origin": "https://api.mention.org", "host": "mention.org" },
  // Addresses that moved (optional): 301, the query kept; written as the file routes are.
  "redirects": { "/videos": "/watch", "/post/[id]": "/p/[id]" },
  // Hosts that only send people to another (optional): 301 (308 for a method other than GET and HEAD), the path and query kept.
  "hostRedirects": { "www.gemies.ai": "gemies.ai" },
  // Response headers for the build's files at some addresses (optional), written as the file routes are; in place of `_headers`.
  "headers": { "/sdk/voice-worklets/[...rest]": { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=31536000, immutable" } },
  // Addresses a route draws that are still no page (optional): 404 with `noindex`, the body the app (`/clips` sends on to a clip).
  "notFound": ["/clips", "/clips/[postId]/[mediaIndex]"],
  // Security headers (optional): the sources each directive adds to the page's own; `sensitive` for an identity provider;
  // `routes` what the pages at some addresses change of it (the sign-in pages of an app with a normal policy).
  "security": {
    "sensitive": false, "connect": ["https://api.oxy.so", "wss://api.oxy.so"], "images": ["https://cloud.oxy.so"],
    "routes": { "/login": { "sensitive": true }, "/authorize": { "sensitive": true, "connect": ["https://auth.example.com"] } }
  },
  // Pages of their own (optional): an address answered by an HTML file of the package, not the app (a sign-in bridge).
  "pages": { "/bridge": "web/bridge.html" }
}
```

`host` is the host whose pages the origin is asked for (`X-Forwarded-Host`); a `beta.` host asks for the apex's pages,
so a beta shows production's documents (its canonicals name production) and stays `noindex`. `bloom check` names a mistake in it (B0811).

`security` (added 2026-12-11 for oxy's console, accounts and auth, which had these headers from Cloudflare Pages' `_headers`): every answer
carries `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, HSTS (a year, subdomains, preload) and a `Referrer-Policy`
(`strict-origin-when-cross-origin`); every page a Content Security Policy: `default-src 'self'`, `base-uri 'self'` (the build writes its own
`<base>`; `'none'` on a sensitive page, below), `form-action 'self'`, `frame-ancestors 'none'`, `object-src 'none'`, `script-src 'self'` and the SHA-256 of each inline script of the
build's own `index.html` (the theme's prepaint, the boot guard, the strings' catalog: read once per isolate), `script-src-attr 'none'`, `style-src
'self' 'unsafe-inline'` (the runtime writes `<style>` elements), `img-src`/`font-src` `'self' data:`, `media-src`/`connect-src` `'self'`, each
widened by the sources listed (`connect`, `images`, `media`, `fonts`, `scripts`, `frames`, `workers`; origins or bare schemes, never a keyword), and
`upgrade-insecure-requests`. A script the document origin merges into the head is never hashed, so it never runs. `sensitive` adds `no-referrer`,
`form-action 'none'`, a `Permissions-Policy` with every powerful feature off (WebAuthn included), `Cross-Origin-Resource-Policy: same-origin`,
`base-uri 'none'` and `Cache-Control: no-transform` on its pages (added 2026-12-13, the holder policy `auth.oxy.so` had: no edge feature or proxy
rewrites the page, so nothing is injected into it, the zone's analytics beacon included). A sensitive page is served without the build's `<base>`,
which `base-uri 'none'` would refuse: nothing of the build's needs it, since the page's head names every file under the app's base (`--base`:
its entry, its chunks, the routes' chunk file) and resolves the strings' catalogs against that base, and the runtime resolves its own relative
addresses (a route's chunks, a picture the app packs, an `Image("assets/logo.png")`) against the app's base, never the document's `<base>`.
No `Cross-Origin-Opener-Policy` is sent: a sign-in popup answers its opener through `window.opener`. When the build's page cannot be read the
answer is a 503, never a page without its policy. `webAssembly: true` adds `'wasm-unsafe-eval'` to `script-src` (a page that compiles an
engine shipped as wasm, Mention's chats: WebAssembly runs, JavaScript's `eval` never does); `trustedTypes: true` adds `require-trusted-types-for
'script'` and `trusted-types bloom-structured-data` (the runtime writes no markup from strings and makes one policy, for JSON-LD, which passes only
JSON); `embeds` lists addresses other sites may frame (`/embed/[id]`, file-route syntax): their pages say `frame-ancestors *` and send no
`X-Frame-Options`, and every other page stays unframable.

`security.routes` (added 2026-12-12 for oxy's accounts app, which takes in the sign-in pages of `auth.oxy.so` and otherwise keeps a normal policy)
is one policy per route, in the same mechanism: an address in file-route syntax (`/login`, `/mcp/link`, `/devices/[id]`, `/docs/[...rest]`) to
what its pages change of the app's `security`: `sensitive`, `webAssembly` and `trustedTypes` replace the app's, and its sources (`connect`, `images`,
…) are added to the app's, directive by directive. Never `embeds` or another `routes`. `appSources` (added 2026-12-13) says whether the app's
sources apply there too: `false` makes the route's own sources its pages' only ones beside the page's own (a route states exactly what it reaches);
unwritten it is `true`, except for a route that makes its pages sensitive in an app that is not, which takes none of the app's (accounts' sign-in
pages never reach its analytics beacon, `gemies.ai` or another third party the app names elsewhere) unless it says `"appSources": true`. It is the
one mechanism: no list of sources to remove, a route names what it keeps. The Worker takes the most specific route that matches the
address (the most fixed segments, then the most one-segment values: `/devices/[id]` before `/devices/[...rest]`, a trailing slash the same address;
the written order among equals) for the page's policy and headers, and the app's settings everywhere else; the page's scripts' hashes are the
same for every route (the build's page, read once). `bloom check` names a mistake in a route (B0811): an address that does not start with `/` or
is no file route, one written twice, a key a route does not take, a flag that is not a boolean, a source that is a keyword.

### Hosts that redirect, missing files and headers by address (added 2026-12-17)

Added for gemies.ai, whose Expo Worker did these by hand, so an app drops its own Worker and `_headers` file:

- **`web.hostRedirects`** (`{ "www.gemies.ai": "gemies.ai" }`): a host the Worker answers (a custom domain of its `wrangler.toml`) that
  only sends people to the app's one origin, the one Oxy's registry and the API's CORS list admit. Every request on it, any address, is a
  301 to `https://<the host it names><path><query>` (308 for a method other than GET and HEAD, which keeps the method and the body), before
  anything else is asked; under `web.security` it carries the security headers (HSTS on `www`). `bloom check` names a host that is not a
  lowercase name (a scheme, a port, a path), one that sends to itself, and a chain (B0811). `bloom dev web` serves `localhost` only.
- **A file the build does not have is no page.** An address whose last segment has a dot (`/apple-touch-icon.png`, `/sw.js`), that no
  file of the build is and no route of the app answers, asked for by anything but a navigation (an `Accept` without `text/html`: an
  image, a script, a fetch), is a plain 404, never cached: before, a one-page app (or a route like `/:handle`) answered a script tag with
  the page and a 200. A navigation to it still gets the app's page with its 404 (the app's own not-found screen), and an address a route
  answers stays a page whoever asks (`/@ana@mastodon.social`, an unfurler's `*/*`). With a document origin the origin says what the
  address is (its robots.txt, sitemaps, its own 404). `bloom dev web` already answered a file the page asks for this way.
- **A literal prefix in a route** already makes the rest a real 404: `app/@[handle]/index.bloom` is `/@:handle`, so `/@pepe` and
  `/%40pepe` are the gemie's page and `/pepe` is a 404 unless another route claims it (ADR 0010's `@[handle].bloom`).
- **`web.headers`**: response headers by address, in file-route syntax (`/sdk/voice-worklets/[...rest]`), for the build's files
  (`public/` and its own): each file served at a matching address with a 2xx or a 304 gets every matching address's headers, a more
  specific address's value of a header over a less specific one's (the most fixed segments, then the most one-segment values; the
  written order among equals). A 404 gets none (a worklet a deploy does not have is never kept a year), and a page never does: its
  headers are the Worker's (its cache, its policy, its robots). `bloom dev web` adds the same headers to the same files
  (`WebSettings::headers_at`). `bloom check` refuses a header the server writes (`Content-Type`, `Content-Length`, `Content-Encoding`,
  `Transfer-Encoding`, `Location`, `Set-Cookie`) or `web.security` decides (its policy, framing, sniffing, referrer, HSTS, permissions,
  resource policy), a name that is no token and a value that is not one line of printable ASCII (B0811).

### Indexing app pages (`web.noindex`)

A list of addresses in file-route syntax, such as `["/saved", "/saved/[...rest]"]`, gives the app's pages
there `X-Robots-Tag: noindex, follow`. To ask crawlers to avoid following their links as well, use
`"noindex": { "paths": ["/saved", "/saved/[...rest]"], "follow": false }`. The Worker then sends
`noindex, nofollow` for those paths and app 404s. `follow` defaults to true. A document origin owns the
headers for its pages. Files and redirects keep their own headers. Crawlers may ignore these preferences.
Require authorization for private data on the server.

### Public content known at build time (`web.staticDocuments`)

A site can publish a readable home page and structured data even when it has no document origin.
Use `web.staticDocuments` for content that is public and the same for every visitor.

```json
{ "web": { "staticDocuments": { "/": "web/home.json" } } }
```

In `web/home.json`, include any combination of `body`, `noscript` and `structuredData`. An optional
`lang` names the content language. The reader's interface language still follows the app.

```json
{
  "lang": "en",
  "body": "<article><h1>Community gardens</h1><p>Find gardens in your area.</p></article>",
  "noscript": "<a href='/about'>Learn more</a>",
  "structuredData": { "@context": "https://schema.org", "@type": "WebSite", "name": "Community gardens" }
}
```

`bloom check` checks the addresses and filenames. `bloom build web` reads the named JSON files within
the package, outside `public/`, checks their fields and embeds them in the Worker. Where the app has a route
table, each address must be a fixed route in it. A dynamic pattern, a `web.pages` address or combining
`staticDocuments` with `web.documents` is an error. Rebuild when a source changes. The Worker serves the
content on GET and HEAD requests, matching the path alone. `bloom dev web` serves the app directly.

The Worker keeps the app's title, canonical, sharing tags, security policy, redirects and `noindex` rules.
A 404 gets no static content. The `body` uses the document origin's first-frame treatment, hidden in
browsers running JavaScript. `noscript` replaces the build's fallback. Both are trusted public HTML.
Escape text inserted into that HTML and keep private or session data out of the files. `structuredData`
accepts an object or a nonempty array of objects. The Worker escapes it into a JSON-LD script that the
runtime releases when leaving this address. There is no request to a server for these parts and no copy in
the document cache.

### Pages of their own (`web.pages`)

Added 2026-12-12 for oxy's `/bridge` (until then `auth.oxy.so/bridge`, `bridge.html` and its module): a page with no UI that a popup opens
from an app's first sign-in press, runs, posts one message to its opener and closes. It must not load the app: booting the whole app there
would never answer. `web.pages` maps a fixed address (`/bridge`, `/mcp/link`; never a value, never `/`) to an HTML file of the package
(`web/bridge.html`: a path from the package's root, never in `public/`, which is copied as it is and would serve the unbundled file at a second
address). `bloom build web` bundles every page with Bun's HTML bundler: the file's module scripts with what they import (the package's own
TypeScript, its npm dependencies) and its stylesheets become hashed files of the build (`chunk-<hash>.js`, kept a year at the edge, under the
build's base); the page's HTML is not written among the build's files: the Worker holds it, and answers the address (a trailing slash the
same; after `web.redirects`, before the build's files) with it, `200`, `no-cache`, never asked of the document origin. Under `web.security`
the page takes the settings of its address (`security.routes`: `"/bridge": { "sensitive": true }`), its policy's `script-src` its own inline
scripts' hashes and `'self'` (its module), never the app's page's. A page at an address a route of the app has fails the build: the app's
route table never claims a page's address. Only the Worker serves them: `bloom dev web` does not, and an app opens one with a whole
navigation (a popup, `Browser.open`), never its navigator.

### The Worker

`bloom build web` writes `.bloom/dist/web-worker/index.js` (the logic: `compiler/crates/bloomc/src/dom/edge-worker.js`, with the app's `web` and
its routes written in), beside the assets and never among them. The app keeps its `wrangler.toml`, which is its deployment (its Worker's name, its
custom domain) and points at it:

```toml
main = ".bloom/dist/web-worker/index.js"
[assets]
binding = "ASSETS"
directory = ".bloom/dist/web"
run_worker_first = true
not_found_handling = "none"
```

For a GET or a HEAD it answers, in order: a redirect of `web.redirects`; a file of the build (a hashed chunk for a year; HTML under a hashed name is
a 404 never cached); else **a page**: the build's `index.html` (asked for as `/`: `/@pepe` never reaches the asset server, which answers
`/%40pepe`), its status from the app's routes, a 404 with `noindex` for an address no route has (the not-found route counts for none) or one of
`web.notFound` (a route draws it, but it is no page: Mention's bare `/clips`, as on the Expo app's backend). A page at an
address of `web.noindex` (Inbosh's `/[...rest]`: every page but its public home page) answers `X-Robots-Tag: noindex, follow`, as the
Expo app's Worker did; with a document origin, the origin's answer says the page's robots instead. The routes
are the file routes' `Route` enum (or a hand-written `Routable` one) at build time, an Optional value's segment optional.

With a document origin, the origin is asked for the page (`GET <origin><path>`, `X-Bloom-Document: parts`, the request's `Accept`,
`Accept-Language`, `User-Agent`, its client address as `X-Forwarded-For`), and its answer decides:

| The origin answers | The Worker |
| --- | --- |
| `application/vnd.bloom.document+json`: `{ document: "page" \| "app", head, body, noscript, lang, interfaceLang }` | Merges it into the page. `"page"` is the origin's page: its status is the page's (a 404, a 410, a 503). `"app"` is a route of the app the origin has no page for: the routes' status. `head` goes before `</head>` and takes the place of the build's description, robots, Open Graph, Twitter, canonical and structured data; its `<title>` replaces the build's (the app's own title is in the entry, `__bloomApp.title`; a screen's title shows over the server's, `docs/document-head.md`). `body` is the body's first child (the origin's first frame), `noscript` the page's `<noscript>`, `lang` the root's (marked `data-bloom-lang="server"`: the content's language, which the runtime keeps over the app's locale until the page leaves that address). `interfaceLang` is a different thing: the language the reader asked the interface for (an explicit choice such as `?hl=es`), marked `data-bloom-ui-lang` on the root before the page's head runs. The head asks for that language's strings first and the runtime starts with it as `Locale.current`; `Browser.interfaceLanguage` reads it. A content's `lang` is never one: a Spanish post's page is not a reason for a Spanish interface. Its `X-Robots-Tag` and `Retry-After` are the page's; the page is `no-cache` (it names this release's chunks, which the next deploy removes; `no-store` when the origin says so) and the origin's shared lifetime is the edge's copy of the parts; never its CSP or cookies |
| A redirect, a 304 | Relays it; a `Location` on the origin's or the documents host is moved to the request's (a beta stays on beta) |
| HTML, or an API's JSON to a browser, as a 2xx, a 404 or a 410 | The page as the build has it, the routes' status: an origin that does not speak this yet (Mention's production before its backend did) changes nothing |
| Nothing in 5 s, a network error, a 5xx, a document that does not parse, or HTML or JSON with any other status (a limiter's 429, a 401, a challenge's 403) | The page, `503`, `Retry-After` (the origin's seconds, else 30), `noindex`, never cached: a person still gets the app; a crawler is told to come back, not that the page is empty. A kept copy of the page within the origin's `stale-if-error` is served instead (`X-Bloom-Edge-Cache: error`). Before 2026-12-11 a 4xx was the build's page with a 200: Mention's limiter answered its HTML 429 while a backend release rotated the edge key, and Google read 120 posts and 40 hashtags as empty pages (13:15–13:28 Madrid) |
| Anything else: robots.txt, a sitemap, ActivityPub, oEmbed | Relays it as it is |

The origin marks the head tags that describe the address `data-bloom-head="server"`. Every other method goes to the origin as it came (the build
has no write surface: an ActivityPub inbox, say). A page whose origin answer says `public, s-maxage` is kept in the edge cache under the
address it was asked at, on the host the Worker answers (`https://<request host><path>`), served stale within `stale-while-revalidate` while
it is asked for again (an answer to that ask the origin no longer lets the edge keep drops the kept copy, so the next reader gets the origin's page), and past that within `stale-if-error` only while the origin fails; a 404 or 410 for 60 s; never for a request with a cookie or an `Authorization`. Never under the documents host when the
Worker answers another: the zone's cache is one, shared with the zone's cache rules and every Worker in it, so a beta that kept
`https://mention.org/p/<id>` put its parts where production reads its pages (2026-12-10). On the documents host the key is the public address,
and a purge of it (Mention's post purge names `https://mention.org/p/<id>`) purges it; another host (a `beta.`), which no purge reaches, keeps
its copy 60 s at most, fresh and stale together. A `beta.`
host answers `noindex, nofollow` on everything. A page served with its document says where it came from in `X-Bloom-Edge-Cache`: `hit`,
`stale` (kept, being asked for again), `error` (kept, the origin failing), `miss` (the origin's, now kept) or `bypass` (the origin's, not kept).

**Confirming that a purge reaches the edge's copy.** On the documents host the copy is a Cache API entry under the public URL, and Cloudflare's purge by URL
evicts Cache API entries of that zone (the Worker and the address are both in it: `beta.mention.org` and `mention.org` are the
`mention.org` zone). To confirm it on a deploy, with a page whose origin answer is `public, s-maxage` (a post, a profile):

1. Ask twice for the same address with a plain browser request: the second answer is `X-Bloom-Edge-Cache: hit` (the copy is per data
   centre, so ask from the same place).
2. Purge `https://<documents.host><path>` (the key; a beta's own copy is `https://<beta host><path>`, gone within 60 s): the dashboard's Custom Purge, or
   `POST /zones/<zone>/purge_cache {"files": ["https://mention.org/p/<id>"]}` with a token that may purge that zone (Mention's
   post purge, `postPageEdgePurge.ts`, names this URL already).
3. Ask again: `X-Bloom-Edge-Cache: miss`, and the page is the origin's current one.

Without the purge, step 3 stays `hit` until `s-maxage` (then `stale` while it is asked for again).

**Edge identity.** Every origin request comes from Cloudflare's address, so an origin that limits by address or trusts the zone's
verified-bot header would see the Worker, not the reader. With the Worker secret `BLOOM_EDGE_KEY`, each request to the origin carries
`X-Bloom-Edge-Key` (the secret), `X-Bloom-Client-IP` (the reader's `CF-Connecting-IP`), `X-Bloom-Verified-Bot` (`1` when the edge
verified the reader as a known bot: the zone's own header named by the Worker variable `BLOOM_EDGE_BOT_HEADER`, else
`request.cf.verifiedBotCategory`) and `X-Bloom-Client-Country` (the reader's country, `request.cf.country`, two letters as Cloudflare says
them, `XX` (unknown) and `T1` (Tor) included, and none when the request carries none); a reader's own `X-Bloom-*` headers are dropped first.
The origin sees the Worker's own `CF-IPCountry`, the country where the Worker ran, so the reader's country needs this header. The origin
trusts all of them only when the key matches its own copy (Mention: `BLOOM_EDGE_KEY`, docs/seo.md "Edge identity"). Without the secret
nothing is sent and nothing changes.

Without a document origin (Gemies today) the Worker is the hand-written ones' behaviour plus real 404s from the routes.

### The head after the first page (the runtime)

The server's head is authoritative on the address it was asked for: it knows what the app's data does not. So while the page is at that address,
a view's `.documentTitle`, `.documentMeta`, `.documentLink` or `.documentStructuredData` of something a server tag says is held, not shown; so is the app's locale and a view's `.documentLanguage` while the root carries the server's `lang` (`data-bloom-lang="server"`). When the
page goes to another address (a navigator writes one, the browser goes Back) the server's tags go, the title is the newest claim's or the app's own,
and the held claims show (`runtime/web/src/server-head.ts`, watched from the first navigator, so a page whose views claim nothing still lets them go).

### The first load (2026-12-11)

Measured on mention.org (a Pixel's Chrome, CPU ×4, 1.6 Mbps, 150 ms): the first screen painted after 7–8 s and its largest paint came
at 13–19 s. The entry's code (one chunk, ~520 KB compressed) arrived at 6.4 s sharing the link with two cuts of the title face; a
pushed screen's chunks were asked for only once the entry ran; and at the first idle moment the page asked for every other screen
(~200 chunks), which took the bandwidth of the first screen's pictures. So:

- **Each address asks for its own chunks with the entry.** The build's page names the chunks the entry imports and the root route's
  (`<link rel="modulepreload" data-bloom-route>`); the Worker puts the chunks of the route at another address in their place
  (`routeChunks`, the bundler's lists by route, the route with the most fixed segments first). The entry waits only for the screen in
  front: the stack builds the root under a pushed screen when Back uncovers it.
- **Other screens come before they are opened, never during the first load.** A link pointed at, pressed or focused asks for its
  route at once; once the page has loaded and its first screen has settled (the pictures in the window in, and no file come in for a
  second: a screen's data is often several answers one after another), the tab bar's, the stack's and the page's links'
  routes are asked for, then the `import lazy` views. Each route is asked for with every chunk it imports
  (`route-chunks.<hash>.json`, named in the head), so none waits for the file that imports it. Saving data keeps only the first.
- **A screen is opened once its code is there.** A change of screen whose screen's views have not loaded keeps the screen in front
  (the stack `aria-busy`) until they have, at most 4 s, so the screen is drawn whole from its first frame. Drawn before its code
  came, it was an empty box filled in a moment later, its toolbars and content jumping in under the transition: the first visit of
  every screen after each load of mention.org (2026-12-14). A stalled link past the wait opens the screen, which draws itself in place.
- **The page paints before its stylesheet.** Its colours, fonts and the roots' rules are in the head (`bloom-first-paint`); the
  stylesheet is asked for without holding the paint (`rel="preload"`), and the entry turns it on and draws once it has loaded. The
  display face's cuts are asked for behind the code (`fetchpriority="low"`).
- **A reader sees the app itself, never the server's page of it** (the owner's rule, 2026-12-12). For one day an origin could name
  its `body` for readers (`firstFrame`) and the page showed it over the app until the app drew the same screen: on mention.org the
  owner saw a simplified, SEO version of Mention before the app, which breaks the experience. Withdrawn: the Worker asks for no
  frame to show, puts the origin's `body` in `<div data-bloom-origin-frame>` and hides it from every browser that runs scripts
  (a `<noscript>` style shows it to one that runs none), whatever the parts or the origin's own style say. The only first paint a
  reader gets is the app's own. A screen may draw what the frame says, in the app (Mention's signed-out Home, 2026-12-14): `Browser.servedLanguage`
  is the language the frame was written in, `Browser.remembersSignedIn` holds it back for a returning reader while the session
  is read, and `Browser.removeServedFrame()` takes the hidden copy out, so the page holds its words once.
- **The strings come with the chunks that show them.** A key is a literal of the compiled code, so the build reads each chunk's literals and
  the pieces of the keys it builds (`dom/strings.rs`): the first load's file per locale has the keys the shell names or builds and every
  key no chunk names (never a missing string); each other chunk has a part per locale, which it waits for before it runs (`await
  globalThis.__bloomStrings?.(…)`, written into every chunk but the shell's so a chunk's bytes never depend on the catalog). The head
  asks for the parts of the route's chunks with the page, a route asked for early brings its strings, and a language chosen later loads
  those of every chunk shown first. Mention's `en` on a first load: 327 KB (83 KB compressed) → 110–122 KB (30–34 KB).
- **A chunk never reads a name it does not declare.** A minified chunk keeps a name only where no scope declares it, so a compiler
  temp (`$t1`) that survives fails the build (#1769 shipped one); `file_routes_web.rs` loads every chunk of a routed build alone in
  a fresh page.

## Why not

- **Server rendering of Bloom screens now.** The DOM renderer builds nodes imperatively; it has no string renderer and no hydration that adopts
  existing nodes. The origin's `body` is the origin's own first frame, for crawlers and readers without JavaScript:
  never shown to a reader (above). Rendering a screen on the server is its own decision, after the renderer can hydrate, and only
  as the app's own frame, identical to what the app then paints.
- **A `head(params)` of a route written in Bloom, run by the Worker.** Mention's would only ask its backend: the verdicts (thin, sensitive, opted out,
  a remote actor's choice) cannot be made from the public API. When an app without such a server needs per-route heads, a Bloom `head` compiled into
  the Worker can answer where the origin does not; the contract stays the same (`head`, status).
- **The backend in front, wrapping the Bloom shell, as `main` wraps the old one.** It works and needs no Worker logic, but it keeps the app's own
  release (its shell, its hashed chunks) behind a copy the backend fetches and caches (the stale-shell failures `webShellDocument.ts` records), puts
  every asset through the API's servers, and gives every other Bloom app nothing. Here the page and its chunks are one release, served by one
  Worker, and the origin only says what it knows.
- **Copying the backend's rules into the Worker.** They read the database, Oxy and Redis; a second copy would drift from the sitemaps that use them.

## Later

- Server rendering of the indexable screens once the DOM renderer can hydrate (a post, a profile, a watch page, a clip).
- A Bloom `head(params)` for apps without a document origin.
- Before Mention's apex moves to its Worker: the backend reads the client address the Worker forwards for its rate limits, and the edge's
  verified-crawler signal is forwarded too.

## Tests

- `compiler/test/edge-worker.test.mjs`: `web.hostRedirects` (any address and method, nothing asked), a `/@:handle` route and `/pepe`, a missing
  file to an image, a script or a fetch (a navigation, a route's dotted address and a document origin kept), `web.headers` (the most specific
  last, never a 404 or a page). `crates/bloomc/tests/dev_web.rs`: `bloom dev web` adds `web.headers` to the same files. `crates/lang`
  `layout::web_tests`: both settings and their mistakes, `headers_at`.
- `compiler/test/edge-worker.test.mjs` (node): the merge, the statuses (the origin's 404, the routes' 404, a 503), redirects, an origin's redirect on
  a beta, an origin that answers HTML, relayed robots.txt, sitemaps and ActivityPub, `/@` never asked of the assets, chunks, a beta, a HEAD, the edge
  cache fresh and stale, other methods.
- `compiler/crates/bloomc/tests/edge_worker.rs`: `bloom build web` writes the Worker with `web` and the routes (no not-found, an Optional segment),
  and a bad redirect fails the build. `crates/lang` `layout::web_tests`: the settings and their errors (`web.security.routes` included).
- `compiler/crates/bloomc/tests/edge_worker.rs`: a page of `web.pages` bundled (its script hashed, with what it imports and none of the app),
  its HTML the Worker's and no file of the build, a page at a route's address a failed build. `edge-worker.test.mjs`: the page at its address
  with its own scripts' hashes and its address's settings, never the app or the origin, without `web.security` no policy.
- `compiler/test/edge-worker.test.mjs`: `web.security` (the policy, `sensitive`, `webAssembly`, `trustedTypes`, `embeds`, a page never without its
  policy) and its `routes` (a sensitive route in an app with a normal policy, sources added, the most specific route, a catch-all, a sensitive
  route with only its own sources, `appSources`, `base-uri 'none'` with no `<base>`, `no-transform`).
- `compiler/test/edge-worker.test.mjs` also: each address's chunks in the root route's place, the route with the most fixed segments, a first
  frame never shown to a reader. `compiler/crates/bloomc/tests/file_routes_web.rs`: the routes' chunks in the page, the Worker and the build's
  file, and every chunk of a routed build loaded alone in jsdom. `runtime/web/src/__tests__/route-views.test.ts`: the screen in front alone
  before the mount, a link pointed at at once, the rest once the page has loaded. `page-boot.test.ts`: the stylesheet turned on.
- `runtime/web/src/__tests__/server-head.test.ts` (jsdom): claims held at the first address, let go at the next, the app's own title, structured data,
  Back, an address the router writes decoded or with a trailing slash, a page with no server head.
