---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- `AppShell`'s footer (the signed-out banner) is a bottom toolbar with the default bottom edge, not `scrollEdge: "none"`: the content that runs under the banner is masked by it in the document, a Deck's first panel and the compact pane, instead of showing through the banner's lower part.
