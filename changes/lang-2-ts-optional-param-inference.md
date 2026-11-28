---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A TS hook's inferred result keeps an optional parameter's `undefined`. In `useM18(onPress?: () => void, href?: string)`, `onPress ?? (href ? f : undefined)` is now `(() -> Unit)?`, not `() -> Unit`. A guard on it (`press ? "link" : none`) checks again instead of B0201. Mention: SuggestedProfileCard (useResolvedProfileIdentity).
