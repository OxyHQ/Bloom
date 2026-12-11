---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A screen's claim on the document's head ranks over the app's around the screens on the DOM, whichever was made first: `.documentMeta("robots", "noindex")` on an app's `NavigationStack` is every page's robots but those whose screen says its own. Before, the stack built its first screen before the layout's modifier ran, so the layout's claim was the newest and hid the home screen's `index,follow`.
