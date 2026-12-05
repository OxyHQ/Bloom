---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `bloom dev web [--port N] [--view Module/View] [--editor …]` (ADR 0006): the page in development. Every
  module is served from memory as an ES module (no bundle), and a save compiles only the file that changed (and
  the files that import it, when what they see of it, its interface, changed), tells the open page by
  server-sent events and swaps the changed views in place: their `@State`, scroll and focus are kept, a
  compiler error shows over the last good page with `file:line:column` and closes on the next save that
  compiles, and what cannot be applied in place (the entry, `Package.bloom`, a resource, a font, a string
  catalog) reloads the page back at its route, scroll and typed text. The production build is untouched
  (the same bytes as before, checked on two apps) and holds none of it.
- The inspector (`Alt+Shift+I`, Alt+click): every drawn node carries `data-bloom-src="file:line:column"` and
  `data-bloom-view`; hover shows the view, its origin, size, padding and margin, click opens the file in the
  editor (`--editor vscode|cursor|zed|idea|<URL template>`, `$BLOOM_EDITOR`), Shift+click copies its path, and a
  panel lists the view tree with each view's state, props and environment. The origins come from the new
  `bloom_lang::Options::devtools`, which only `bloom dev web` sets.
- `bloom dev android [--device <serial>]`: `bloom run android` as a loop. It builds, installs and starts the app
  on the running emulator, and again on every save of a source, resource or the manifest, coming back at the
  screens it was at (a debug-only content provider records the route stack; a release build has none of it).
