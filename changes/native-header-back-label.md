---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- On Kotlin, `.backLabel(…)` on a screen or on its `Header(…)` names the header's back button for accessibility; it was "Back" whatever the app said. A `Header(…).inPage()` compiles too: the native host's header is always Bloom's own, in the page. Mention's Search and Explore use both.
