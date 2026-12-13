---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- iOS draws `Collapsible(open) { … }` as the web and Android do: it opens and shuts by its height (its content's height times how
  far it is open, a `Layout`), so what is under it follows in flow, while its content fades over the same timing (the kit's 300 ms
  ease-in-out, or `.revealMotion`); shut it takes no room and VoiceOver and touches skip it; `.revealsOnAppear()` and
  `.keepsMounted(false)` as elsewhere. Under Reduce Motion it opens and shuts at once.
