---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- New entries, which slice the root without changing it:
  - `@oxy.so/bloom-language/core`: the language without its chrome (views, modifiers, values and
    renderer).
  - One entry per chrome family: `/command`, `/settings-modal`, `/sidebar`, `/rail`,
    `/page-footer` and `/layout` (`Toolbar`, `AutoHideBar`, `ResizeHandle`, `StickySection`).
  - The root re-exports every one of them (`export *`), so it names exactly what it did, and
    hand-written imports, the codemod and the reference keep importing from it. The compiler
    imports each name from its own entry (`module_of`). A compiled view therefore carries only
    the chrome it draws, on native too, where nothing is tree-shaken. Without tree shaking, the
    core is 1406 KiB against the root's 2090; the settings and the sidebar alone cost 663 and
    263 KiB.
  - `verify-bundle.mjs` fails when the core reaches a chrome module, or a Bloom family only the
    chrome draws, or exceeds its budget.
