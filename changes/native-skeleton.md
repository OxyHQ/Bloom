---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Kotlin: `Skeleton(shape)` and `SkeletonGroup { }` are drawn as Bloom's React Native `Skeleton`
  and `Skeleton.Region`. A shape takes its frame as its size, a box its corner (8 without one), and
  a text line its font and leading (14 without either), as the TypeScript runtime's `drawSkeleton`
  reads them; nothing else of its chain is drawn. It fills with the theme's muted fill and shimmers
  from opacity 1 to 0.4 and back in 1.5 s on `Animated.timing`'s default easing, held still when
  Android's transition animation scale is 0 (React Native's reduced motion). A group drives its
  shapes on one animation and is announced once, by its `.label()` or Bloom's "Loading" in the
  app's language, its children hidden from assistive technology.
