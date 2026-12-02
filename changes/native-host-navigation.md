---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The native host's navigation on Kotlin + Compose (ADR 0004, N-P2): `NavigationStack(root:tabs:sheets:)`
  is the runtime's own stack (`Navigation.kt`). `push` slides a screen in (a `sheets:` route rises as a
  sheet), `dismiss()` and Android's Back (predictive on 14+) take it away, `replace` swaps the screen
  in front, and a tab's route selects its tab. A screen under another keeps its state and is neither
  measured nor drawn. A `Routable` enum carries its cases' paths (`/post/42`) for `href`.
- `BloomHttp.intercept`: an app host answers a request before the network (a bench's fixture, a test's
  server).
