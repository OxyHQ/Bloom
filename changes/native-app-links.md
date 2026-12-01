---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Deep links on the Kotlin native host.
  - `App(links: ["mention.org", "www.mention.org"])` in Package.bloom lists the web hosts whose
    `https` addresses the app opens.
  - `bloom-native --android-project` writes an `ACTION_VIEW` filter for each of `schemes:`, and one
    verified filter (`autoVerify`, Android App Links) for those hosts.
  - Each `Routable` enum gets the way back from a path to a route (`/p/42` is `.p(id: "42")`).
  - `Navigation.open(uri)` opens that route: at a cold start as the stack starts, and over the
    screen in front while the app runs. The generated activity calls it.
