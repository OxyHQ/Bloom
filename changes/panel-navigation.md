---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Navigation by panel: `NavigationPanel(id:, active:, source:, state:, onChange:, openPanel:) { NavigationStack … }` gives each panel a navigator of its own (stack, Back, Forward, `go(_:)`, scroll places) on the DOM and Android, with a serializable history (`NavigationHistory`, entries of `key` and `path`) a host can save and hand back, `goForward()`, `go(_:)`, `canGoForward()`, `navigationHistory()` and `openInNewPanel(route)`, and `NavigationLink(route, newPanel: true)` (a ⌘/Ctrl-click opens a new panel when the host gives `openPanel`). On the DOM the address bar is the active panel's alone and gets the browser's Back and Forward; on Android the system's Back goes to the active panel. A screen fades in per stack, a link to the screen in front is `aria-current`, and the stack announces the new screen. A page of one stack is unchanged, and now has Forward. [docs/panel-navigation.md](../docs/panel-navigation.md).
