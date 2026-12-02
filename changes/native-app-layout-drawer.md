---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The Kotlin native host draws `AppLayout { … }` as Bloom's `AppShell` on a phone. Its
  `.destinations(Destination(name, href)…)` are the bar's tabs (`.bar()`) and the drawer's rows (a
  label and an icon, unless `.sidebar(false)`; `.sidebarAfter` moves one). A `NavigationStack` inside
  it with no `tabs:` takes its bar from them, and `.primaryAction(icon, label, destination)` is its
  FAB; each href opens its route through the stack's route table. A destination's `.icon` may be a
  view (the reader's avatar).
- `.drawer(.reveal)` is Bloom's reveal drawer: the page moves aside 284 over 325 ms
  (`cubic-bezier(0.42, 0, 0.58, 1)`), the 260 rail fades in and grows from 94%, and a veil covers
  the page (black at 10% light, white at 5% dark). It closes on the veil, its ✕, a row, or Back.
- `.navigationSidebar(Sidebar()…)` is the drawer's look: `.logo({ icon:, onPress:, accessibilityLabel: })`
  in its header row beside the ✕, `.contentAlignment(.center)` centring the rows, and
  `.footer { collapsed in … }` at its foot. A `Sidebar` held in a `let` is one too. Rows are `md`'s:
  a 40 pill, a 22 glyph and a `headline-medium` label in the secondary text, selected on the primary
  fill.
- `@Environment(\.sidebar)` on Kotlin is the shell's sidebar (`isAvailable`, `isOpen`, `toggle()`,
  `open()`, `close()`).
- `FAB { Icon(…); Text(…) }` on Kotlin: Bloom's `Fab` by size (50 at `md`), its shape
  (`.circle`, `.rounded`, `.squircle`), `.collapsed()`, and `.background`/`.foregroundStyle` as its
  own fill and label colour (a flat FAB in the app's colours).
- The glyphs of Mention's drawer join the Kotlin icon table: `.close`, `.searchFill`, `.film`,
  `.broadcast`, `.megaphoneFill`, `.bookmarkLine`, `.hashtag`, `.listUnordered`, `.loginBox`,
  `.settings3` and `.settings3Fill`.
