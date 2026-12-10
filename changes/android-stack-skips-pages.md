---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- Android: a `NavigationStack` hands its tab pages and pushed screens the same drawing and saved-state functions across its recompositions (a push, a tab chosen, the app's root drawn again), so the pages skip: a new lambda at each recomposition drew every kept page again, 40 ms a push on Mention (Home's feed, Clips and the profile recomposed for a change none of them read).
