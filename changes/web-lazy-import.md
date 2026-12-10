---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The DOM draws `import lazy { X } from "./X"`, `Deferred { X(…) } placeholder: { … }` and `preload(X)`: the view's module is imported when it is first drawn or preloaded (`$lazy`), so the bundler puts it in a chunk of its own, and `Deferred` shows its placeholder until each lazy view in it has loaded (`$deferred`), its content in the same frame once they have. A sheet, a dialog or a settings page leaves the page's entry. `Deferred(after:)` is still refused on the DOM (B0960).
