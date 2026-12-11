# The document's head, set by the view (`.documentTitle`, `.documentMeta`, …)

A web page has a head the person never sees and every share, search result, tab and screen reader reads: its title, its description, its canonical address, its Open Graph card, its language, its structured data. `bloom build web` writes the **static** head from `App(...)` (the title, description, language, theme colour, manifest and icons: the page every route starts as). These modifiers set the **dynamic** one: what a screen says of itself while it is drawn.

```swift
public struct ProfileScreen: View {
  let profile: Profile
  public var body: some View {
    ProfileContent(profile)
      .documentTitle("\(profile.name) (@\(profile.handle)) · Mention")
      .documentMeta("description", profile.bio)
      .documentMeta("og:title", profile.name)
      .documentMeta("og:image", profile.avatarURL)
      .documentLink("canonical", "https://mention.earth/@\(profile.handle)")
      .documentLanguage(profile.language)
      .documentStructuredData(profile.personJSON)
  }
}
```

| Modifier | The head |
| --- | --- |
| `.documentTitle(title)` | `document.title` |
| `.documentMeta(name, content)` | `<meta name content>`; Open Graph's names (`og:`, `article:`, `profile:`, `book:`, `music:`, `video:`, `fb:`) are the `property` attribute, as the format says. `theme-color`, `robots`, `twitter:card`… are plain names |
| `.documentLink(rel, href)` | `<link rel href>`: `canonical`, `alternate`, `manifest`, `icon`… |
| `.documentLanguage(code)` | `lang` of the root element |
| `.documentStructuredData(json)` | `<script type="application/ld+json">`, the JSON a string the app made |

Any view takes them (the screen's root is the usual one); a `Group` takes them too.

## The rules

- **A view holds its claims while it is drawn.** When it goes away (its screen is replaced, its branch ends, its list row leaves) the claim is let go and the page shows what it had before: the claim under it, else the head as it was when the first claim was made, which is the static head `App(...)` wrote. Nothing is removed by hand, and a page that never claims anything carries none of the code.
- **The newest claim wins.** Two views that claim the same thing (a screen over a screen, a panel beside a panel) show the one drawn last; letting it go shows the one under it.
- **A value may read state**: `.documentTitle("\(name) · Mention")` follows `name` as it loads. `none` claims nothing, so a screen that has no description yet leaves the one under it.
- **The tags are the view's own.** A meta or link the static head has is changed and put back (an attribute it never had is taken off again); one it has not is made with a `data-bloom-head` mark and removed with its last claim.
- **Structured data is one script for each claim**, in the head while its view is drawn: a view may make several (a person, a breadcrumb), and a screen over another adds to it rather than replacing it.
- **No document, nothing happens** (a render with none, a server).

## The server's head of the first address

A page served through a document origin ([ADR 0013](adr/0013-edge-documents.md)) arrives with the head the server wrote for its address, each tag marked `data-bloom-head="server"`; the page's one `<title>` is the server's, and the app's own title is in the build's entry (`__bloomApp.title`, `App(title:)`). The server knows what the app does not (whether the page may be indexed, its canonical), so:

- **At that address the server's head is the page's.** A claim of something a server tag says (a `meta` of the same name or property, a `link` of the same rel, structured data while the server's is there, a title claimed by the app around the screens) is held, not shown. A claim of anything else shows at once.
- **A screen's title is over the server's.** The app and the server write a page's title by the same rule, so the screen in front says it from the first frame and the title follows it as the page changes; while no screen says one, the server's stays.
- **At another address it goes.** When a navigator writes another address, or the browser goes Back, every server tag is removed; the title is the newest claim's, else the app's own; the held claims show (`src/server-head.ts`, watched from the first navigator, so a page whose views claim nothing still lets them go). The address is compared as the router reads it: decoded, without a trailing slash.

 (`theme-color`, `color-scheme`)

The colour of the browser around the page (Chrome Android's address and status bar, Safari's tab bar, an installed app's title bar) is Bloom's, for every app, with nothing in the app (`src/dom/browser-chrome.ts`). It is the colour behind that chrome:

| When | `theme-color` |
| --- | --- |
| Always (the base) | The page's background in each scheme: the app's own colour (`.colorPreset`, `.seed` on the app's root view, a person's preset such as Mention's), or a screen's claim of one (a profile's colour), else the static head's. Live: a preset, a seed or a claim that changes rewrites it |
| A screen over media | `#000000` while a top toolbar `.tone(.onImage)` is over a video of its screen (`data-over-media`), in front, at the window's top and across at least half of it: a reel, a video's page before the player is scrolled past (Mention's Clips and watch page). A toolbar of a panel or of a dialog is not the window's top |
| A screen that says its own | `.documentMeta("theme-color", colour)`: the view's colour while it is drawn, over the page's and over media; it is a claim like every other of this page |
| A dialog or a sheet is open | The colour under it seen through the backdrop (`dialog.css`'s dim, `rgba(25, 25, 25, 0.624)` then black at 0.28), as Material and YouTube dim the status bar with the scrim. One that is closing has given it up |

- **Both schemes from the first paint.** `bloom build web` (and `bloom dev web`) writes two tags, `media="(prefers-color-scheme: light)"` and `media="(prefers-color-scheme: dark)"`, from `App(themeColor:, themeColorDark:)`, else `App(colorPreset:)`'s page background, else the theme's; the browser picks one as the system's scheme changes, with no script. The head's script that paints the saved colour before the app (`#bloom-prepaint`) writes the saved page background into both tags too, so a person's own preset never flashes the build's colour in the address bar.
- **The runtime keeps those two tags** and rewrites their content; a tag without `media` (an older runtime's, an app's own) is removed once Bloom writes, so no first tag outranks them. An app that chooses a scheme (`.colorScope(.dark)` on its root view) has the chosen scheme's colour in both.
- **`color-scheme`.** The static head says `<meta name="color-scheme" content="light dark">`; with a scheme chosen it is that scheme (and the root's CSS `color-scheme` is too), so form controls, scrollbars and the browser's overscroll match.
- **The manifest** (`manifest.webmanifest`) has `theme_color` (the light one) and `background_color` (`App(splash:)`, else the light theme colour).
- **An app that names no colour and draws none of the cases above keeps the static head untouched.**

## Per backend

| Backend | Draws |
| --- | --- |
| DOM | all five (`src/dom/document-head.ts`) |
| Android | `.documentTitle` sets the activity's title while the view is composed and puts back the one it had (`BloomDocumentTitle`): the window's title, which TalkBack reads when a window changes. The others draw nothing: Android has no document |
| SwiftUI | none: the modifiers are dropped (SwiftUI has no document) |
| React (the legacy renderer) | none |

## What is not here

- **A server's copy of these claims.** The modifiers run in the browser. What a crawler that runs no script reads (the head, the Open Graph card, the structured data, the status) is the app's document origin's, merged into the page by the Worker `bloom build web` writes ([ADR 0013](adr/0013-edge-documents.md)); the claims are not rendered on the server.
- **Titles in several languages and `dir`.** The words an app puts in a title are its own; `.documentLanguage` sets `lang` only.
- **A per-scheme colour of a screen's own**: `.documentMeta("theme-color", c)` is one colour in both schemes.

## Tests

- `src/dom/__tests__/browser-chrome.test.ts` (jsdom): the static head kept, the page's colour per scheme and as the preset changes, a chosen scheme, a toolbar over a video, `.documentMeta("theme-color")`, a dialog's backdrop and `dialog.css`'s dim. `bloomc`'s `site.rs` and `dom.rs` tests: the two tags, `color-scheme` and the prepaint's rewrite.
- `src/__tests__/server-head.test.ts` (jsdom): the server's head held at its address and let go at the next, the app's own title, structured data, Back, a page with none.
- `src/dom/__tests__/document-head.test.ts` (jsdom): the newest claim, a claim let go, the head as it was, the tags a claim makes and the ones it changes, Open Graph's `property`, the language, structured data, a value that reads state, a branch that ends.
- `crates/lang/tests/dom_document_head.rs`: what the DOM emits. `crates/native/tests/golden/document_head.{bloom,kt}` and `golden-swift/document_head`: Android's title and what it and SwiftUI leave out.
- Not run in a browser or on a device: the DOM runtime is driven in jsdom, and the Kotlin is the compiler's output (no emulator was run).
