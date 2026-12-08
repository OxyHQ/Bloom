---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `bloom dev web`'s page, in an editor's preview frame, loads a bridge (`/@dev/preview.ts`) the editor speaks with by
  `postMessage`: it sets the colour scheme and the locale, outlines the nodes a line of a file drew, mounts one view of
  a file by itself, toggles the inspector, and reports the page's address. The inspector's open-in-editor (its click
  and Alt+click) asks that editor to reveal the line instead of opening an editor URL. Outside a frame nothing changes.
- The VS Code extension's **Bloom: Open Preview** frames the page as a phone, a tablet or a desktop window, in light or
  dark and a locale of the package, follows the active file (a route's screen, or a view drawn by itself), hot-reloads
  on save, reveals the line a node was drawn by on Alt+click, and outlines what the cursor's line drew.
