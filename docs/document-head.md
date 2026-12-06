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

## Per backend

| Backend | Draws |
| --- | --- |
| DOM | all five (`src/dom/document-head.ts`) |
| Android | `.documentTitle` sets the activity's title while the view is composed and puts back the one it had (`BloomDocumentTitle`): the window's title, which TalkBack reads when a window changes. The others draw nothing: Android has no document |
| SwiftUI | none: the modifiers are dropped (SwiftUI has no document) |
| React (the legacy renderer) | none |

## What is not here

- **The server's copy.** A crawler that runs no script sees the static head; the prerender that hands the dynamic head to a crawler (`seo-server-handoff`) reads these claims in a later change. Social cards (Open Graph) are read by crawlers that run no script too, so the card's source is the prerender, not these modifiers.
- **Titles in several languages and `dir`.** The words an app puts in a title are its own; `.documentLanguage` sets `lang` only.
- **A per-colour-scheme `theme-color`**: the static head writes one for each scheme; `.documentMeta("theme-color", …)` sets one tag.

## Tests

- `src/dom/__tests__/document-head.test.ts` (jsdom): the newest claim, a claim let go, the head as it was, the tags a claim makes and the ones it changes, Open Graph's `property`, the language, structured data, a value that reads state, a branch that ends.
- `crates/lang/tests/dom_document_head.rs`: what the DOM emits. `crates/native/tests/golden/document_head.{bloom,kt}` and `golden-swift/document_head`: Android's title and what it and SwiftUI leave out.
- Not run in a browser or on a device: the DOM runtime is driven in jsdom, and the Kotlin is the compiler's output (no emulator was run).
