# The web build's head and site files (`bloom build web --renderer dom`)

A browser, a link preview and an install prompt read the page before the app runs. They get all of it from `Package.bloom` and the package's `public/` folder; there is no `index.html` to keep by hand.

## What the Codex era had (the oracle)

The old Gemies web build had a `theme-color`, a `manifest.json`, a `sw.js` and its icons in `dist/`. The first DOM build wrote one fixed `index.html` (only the package's name as `<title>`), so `/manifest.json`, `/sw.js` and `/favicon.ico` came back as the page itself and a phone's address bar stayed the browser's own colour.

## `App(…)` fields

| Field | Becomes | If missing |
| --- | --- | --- |
| `displayName:` | manifest `name` and `short_name`, `og:site_name`, `application-name`, `apple-mobile-web-app-title` (what a home screen labels the app) | the package's name |
| `siteName:` | the short name the site goes by where `displayName:` is the app's full name (`"Inbosh"` beside `"Inbosh by Oxy"`): `og:site_name`, `apple-mobile-web-app-title` and the manifest's `short_name`; `application-name` and the manifest's `name` stay `displayName:` | `displayName:` |
| `title:` | `<title>`, `og:title`, `twitter:title` (`"Mention: a social network connected to the Fediverse"`) | `displayName:` |
| `description:` | `description`, `og:description`, `twitter:description`, manifest `description` | not written |
| `lang:` | `<html lang>`, manifest `lang` (a BCP 47 tag: `"es"`, `"pt-BR"`) | `"en"` |
| `themeColor:` | `<meta name="theme-color" media="(prefers-color-scheme: light)">`, manifest `theme_color` (`#RRGGBB`) | the theme's page background (read from the stylesheet's own `--background`, so it never drifts from what the page paints) |
| `themeColorDark:` | the same under a dark scheme | `themeColor:` where given, else the theme's dark page background |
| `colorPreset:` | the app's own colour (`.blue`, `.forestFire`): the preset its root view names with `.colorPreset`, said where the page can paint it before the app runs | none; the stylesheet's default theme. With it the page's `theme-color` (by default), the manifest's colours and what the page paints on a browser's first visit (its background and text in each scheme, as the runtime saves them) are the preset's; the Android splash is its page background in the light and the night resources (`splash:` wins) |
| `splash:` | manifest `background_color` | the light theme colour |
| `url:` | `canonical`, `og:url`, and an absolute `og:image` and `twitter:image` (`"https://gemies.ai"`): the site's origin | not written: a card image must be absolute, so an app that does not say where it is served has none |
| `socialImage:` | the link preview's picture: a `.png` or `.jpg` of the package, copied as it is under its own file name, with `og:image:width`, `height` and `type` read from its header, and `twitter:card` `summary_large_image` | the icon at 512 pixels, as a small card (`summary`) |
| `socialImageAlt:` | `og:image:alt`, `twitter:image:alt` | not written |
| `icon:` | see below | no icon, no icon links |
| `adaptiveIcon:` | with a `background:` (a colour or a PNG), the maskable icon (see below) | no maskable icon |

```swift
app: App(
  displayName: "Gemies",
  description: "Create your Gemies. Let them work together.",
  themeColor: "#004403",
  url: "https://gemies.ai",
  icon: "assets/icon-1024.png",
  adaptiveIcon: AdaptiveIcon(foreground: "assets/adaptive-icon-foreground.png", background: "#004403"),
  socialImage: "assets/og-image.jpg",
  socialImageAlt: "Two people arrange a pink clover, a green frog and a silver paperclip.",
)
```

A wrong value (a colour that is not `#RRGGBB`, a `lang:` that is not a tag, a `url:` that is not `https`) is a `B0811` diagnostic, not a head with a broken tag.

## Icons

- `icon:` a square PNG (1024 pixels is the usual; at least 512 is what an installable app needs): scaled, by the code that scales Android's launcher icons (`crates/androidres`, `Raster`), to the whole set, so no tool has to be run by hand:

  | File | Size | Used as |
  | --- | --- | --- |
  | `favicon.ico` | 16, 32 and 48 in one ICO (PNG images) | `<link rel="icon" sizes="any">`; a browser asks for `/favicon.ico` whatever the page links |
  | `icons/icon-32.png`, `icons/icon-192.png` | 32, 192 | `<link rel="icon" type="image/png" sizes>` |
  | `icons/icon-192.png`, `icons/icon-512.png` | 192, 512 | the manifest's `any` icons, which Chrome asks of an installable app |
  | `apple-touch-icon.png` | 180 | `<link rel="apple-touch-icon">` |
  | `icons/maskable-512.png` | 512 | the manifest's `maskable` icon: `adaptiveIcon:`'s foreground over its background (a colour, or a PNG), each showing its middle 76% (66 of 108 dp, the adaptive icon's safe zone, becomes the 80% a maskable icon keeps its mark in) at 512 |

  A size larger than the icon is not written (nothing is enlarged), and a page with a smaller icon lists the sizes it has. Reductions average the pixels they cover (premultiplied alpha, so a transparent edge never darkens); the rare enlargement (a 432-pixel adaptive layer to 512) is bilinear.
- `icon:` an icon pack's directory: its `web/` folder is copied as it is (a `favicon.ico` there is the favicon), and each square `web/*.png` is a manifest icon; the largest is the page's icon and its touch icon. A pack makes no maskable icon.
- A file of `public/` with the same name wins over a generated one (`public/favicon.ico`).

## `manifest.webmanifest`

`name`, `short_name`, `description`, `lang`, `start_url`, `scope` and `id` (the `--base`), `display: standalone`, `background_color`, `theme_color` and `icons` (each with its `purpose`). Served as `application/manifest+json`.

## What the head holds

In this order: `description`, `theme-color` for each colour scheme (a `media` query each), `application-name`, `mobile-web-app-capable` and `apple-mobile-web-app-capable` (the manifest says `display: standalone`), `apple-mobile-web-app-title`, the manifest link, the icon links, `canonical`, and Open Graph and Twitter's basics (`og:type`, `og:site_name`, `og:title`, `og:description`, `og:url`, the card and its image). `crates/bloomc/src/site.rs` has the golden of the whole head.

## Installable?

Chrome's install criteria for a web app are a manifest with `name` or `short_name`, `icons` of 192 and 512 pixels, `start_url` and a `display` of `standalone`, `fullscreen` or `minimal-ui` (and the page served over HTTPS). A service worker is **not** among them: since Chrome 108 on desktop and 112 on Android an app is installable without one, so the build writes one only for Web Push (below). `Page.getInstallabilityErrors` (Chrome DevTools Protocol) reports no errors for a built page; `crates/bloomc/scripts/web-identity-chrome.mjs` asserts it.

## `bloom dev web`

The dev server serves the same files: the head, the manifest, the favicon set and `public/` are those of the build, and a save of the icon, the adaptive layers or the card's picture rebuilds them.

## `public/`

A `public/` folder at the package's root is copied into the build as it is, folders included (`robots.txt`, `.well-known/assetlinks.json`, `sw.js`). A file of it wins over a generated one with the same name (a `public/manifest.webmanifest`, a `public/favicon.ico`). It may not hold a name the build writes for the page itself (`index.html`, `bloom.css`, `entry.js`, `resources/`, `fonts/`): that is an error naming the file.

## Service worker: Bloom's, with Web Push only

Without Web Push the build writes and registers no service worker (an app may still bring its own `public/sw.js` and register it itself), and the test server answers `/sw.js` with a 404.

An app whose `bloom.json` names the Web Push server's VAPID public key in `config` (`"vapidPublicKey": "BN…"`, one per build or the same in both; a P-256 key in base64url, 87 characters) gets Bloom's worker: the build (and `bloom dev web`) writes `sw.js` at the base from `crates/bloomc/src/dom/service-worker.js` with the app's name, icon and key, puts the key and the worker's address in `__bloomApp.webPush`, and the entry registers it before the app mounts (`runtime/web/src/service-worker.ts`, scope the base, `updateViaCache: 'none'`). A `public/sw.js` beside it is an error.

- It shows each push (`notification.title`/`body` and `data`, or a flat `{ title, body, … }`), opens or focuses the app at a tapped one's `data.path` and hands the data to `Notifications.onOpen`, and subscribes again when the browser replaces a subscription (`Notifications.onPushTokenChange`).
- It replaces any earlier worker of the scope cleanly: it takes over at once (`skipWaiting`, `clients.claim`), deletes every cache of the origin, and reloads the pages an earlier worker held caches for. Served at the same `/sw.js` as an earlier app's worker, the browser's own update check installs it even on a visit the earlier worker answered.
- It keeps no cache and answers no request (no `fetch` handler): no app shell is ever served from it, and there is no offline app-shell caching.

## The test server (`bloom run web`)

Every file of the build is a route by its path (folders included, a `.well-known/` too). An address with a file extension that no file answers (`/sw.js`, `/favicon.ico`, `/manifest.json`, `/x.png`) is a real `404` with `text/plain`, never the page; any other address (`/agents/p2`) is a route of the app and gets the page.

## The title of each route (proposal)

The `<title>` is the app's name on every route, as the Codex era's was. The language already has `.title(…)`, but it is a node's own (a dialog's, a toolbar's), so it is not a document title and nothing here reads it. The proposal: a screen's top toolbar title is the route's title, so the DOM navigator sets `document.title` to `"<toolbar title> · <app name>"` when a screen comes to the front, and a screen with no toolbar keeps the app's name. It needs no new modifier and Kotlin has nothing to do. It is not built here: it reads text from a node that may be a view (`.title { Avatar(…) }`), so the rule for which text counts needs the owner's decision first.

## Where it is

`crates/bloomc/src/site.rs` (the head, the manifest, the icons, `public/`), `crates/androidres/src/raster.rs` (the pixels: decode, scale, lay one picture over another, encode), `crates/bloomc/src/dom.rs` (the build), `crates/bloomc/src/devweb.rs` (`bloom dev web`), `crates/bloomc/src/dom/serve.js` (the test server), `crates/lang/src/package.rs` (the `App(…)` fields). Tests: `crates/bloomc/tests/web_site.rs` builds real packages and starts the server, `crates/bloomc/tests/dev_web.rs` the dev server, and `crates/bloomc/scripts/web-identity-chrome.mjs` loads a build in Chrome.
