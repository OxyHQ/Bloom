# The web build's head and site files (`bloom build web --renderer dom`)

A browser, a link preview and an install prompt read the page before the app runs. They get all of it from `Package.bloom` and the package's `public/` folder; there is no `index.html` to keep by hand.

## What the Codex era had (the oracle)

The old Gemies web build had a `theme-color`, a `manifest.json`, a `sw.js` and its icons in `dist/`. The first DOM build wrote one fixed `index.html` (only the package's name as `<title>`), so `/manifest.json`, `/sw.js` and `/favicon.ico` came back as the page itself and a phone's address bar stayed the browser's own colour.

## `App(…)` fields

| Field | Becomes | If missing |
| --- | --- | --- |
| `displayName:` | `<title>`, manifest `name` and `short_name`, `og:title`, `og:site_name` | the package's name |
| `description:` | `description`, `og:description`, `twitter:description`, manifest `description` | not written |
| `lang:` | `<html lang>`, manifest `lang` (a BCP 47 tag: `"es"`, `"pt-BR"`) | `"en"` |
| `themeColor:` | `<meta name="theme-color" media="(prefers-color-scheme: light)">`, manifest `theme_color` (`#RRGGBB`) | the theme's page background (read from the stylesheet's own `--background`, so it never drifts from what the page paints) |
| `themeColorDark:` | the same under a dark scheme | `themeColor:` where given, else the theme's dark page background |
| `colorPreset:` | the app's own colour (`.blue`, `.forestFire`): the preset its root view names with `.colorPreset`, said where the page can paint it before the app runs | none; the stylesheet's default theme. With it the page's `theme-color` (by default), the manifest's colours and what the page paints on a browser's first visit (its background and text in each scheme, as the runtime saves them) are the preset's; the Android splash is its page background in the light and the night resources (`splash:` wins) |
| `splash:` | manifest `background_color` | the light theme colour |
| `url:` | `canonical`, `og:url`, and an absolute `og:image` and `twitter:image` (`"https://gemies.ai"`) | not written: a card image must be absolute, so an app that does not say where it is served has none |
| `icon:` | see below | no icon, no icon links |

A wrong value (a colour that is not `#RRGGBB`, a `lang:` that is not a tag, a `url:` that is not `https`) is a `B0811` diagnostic, not a head with a broken tag.

## Icons

- `icon:` a square PNG: written as `icon.png`, listed in the manifest with its size (read from the PNG's header), linked as `rel="icon"` and `rel="apple-touch-icon"`, and wrapped as `favicon.ico` (an ICO container holding the PNG as it is, which every browser reads) when it is 256 px or less. A PNG that is not square is an error naming the file.
- `icon:` an icon pack's directory: its `web/` folder is copied as it is (a `favicon.ico` there is the favicon), and each square `web/*.png` is a manifest icon.
- The page asks for `/favicon.ico` whatever it links: an app whose icon is larger than 256 px has the linked PNG, and `public/favicon.ico` can add the file.

## `manifest.webmanifest`

`name`, `short_name`, `description`, `lang`, `start_url`, `scope` and `id` (the `--base`), `display: standalone`, `background_color`, `theme_color` and `icons`. Served as `application/manifest+json`.

## `public/`

A `public/` folder at the package's root is copied into the build as it is, folders included (`robots.txt`, `.well-known/assetlinks.json`, `sw.js`). A file of it wins over a generated one with the same name (a `public/manifest.webmanifest`, a `public/favicon.ico`). It may not hold a name the build writes for the page itself (`index.html`, `bloom.css`, `entry.js`, `resources/`, `fonts/`): that is an error naming the file.

## Service worker: none, unless the app asks

The build never writes or registers a service worker. An app that wants one puts `sw.js` in `public/` and registers it itself. The test server therefore answers `/sw.js` with a 404 when there is none.

## The test server (`bloom run web`)

Every file of the build is a route by its path (folders included, a `.well-known/` too). An address with a file extension that no file answers (`/sw.js`, `/favicon.ico`, `/manifest.json`, `/x.png`) is a real `404` with `text/plain`, never the page; any other address (`/agents/p2`) is a route of the app and gets the page.

## The title of each route (proposal)

The `<title>` is the app's name on every route, as the Codex era's was. The language already has `.title(…)`, but it is a node's own (a dialog's, a toolbar's), so it is not a document title and nothing here reads it. The proposal: a screen's top toolbar title is the route's title, so the DOM navigator sets `document.title` to `"<toolbar title> · <app name>"` when a screen comes to the front, and a screen with no toolbar keeps the app's name. It needs no new modifier and Kotlin has nothing to do. It is not built here: it reads text from a node that may be a view (`.title { Avatar(…) }`), so the rule for which text counts needs the owner's decision first.

## Where it is

`crates/bloomc/src/site.rs` (the head, the manifest, the icons, `public/`), `crates/bloomc/src/dom.rs` (the build), `crates/bloomc/src/dom/serve.js` (the test server), `crates/lang/src/package.rs` (the `App(…)` fields). Tests: `crates/bloomc/tests/web_site.rs` builds real packages and starts the server.
