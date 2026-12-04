---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Changed
---

- Kotlin: where a scrolling tab strip scrolls to show its chosen tab is `tabRevealOffset`
  (`TabsReveal.kt`, no Compose), held on the JVM to Bloom's Tabs `revealTrigger` (centred, clamped
  at 0 and at the scroll's end) by `scripts/tabs-reveal-conformance.sh`, which the JVM programs run.
