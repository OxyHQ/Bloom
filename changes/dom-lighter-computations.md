---
package: '@oxy.so/bloom-language'
bump: patch
section: Performance
---

- The DOM runtime's computations allocate half as much and run faster: what a computation owns and its cleanups are made only when
  it has any (most bindings have neither), the signals it read are an array instead of a set, a run no longer copies them, and a
  write schedules its observers without copying them first. Measured in Bun: 50 000 bindings are made 3x faster in half the memory
  (639 to 319 bytes each), a round of writes reaching them runs 2.6x faster and re-running owners that rebuild their children 5x faster.
- A binding that read no signal and made nothing (a constant: `$r(() => props.title)` of a plain prop) is no longer kept by its owner:
  it never runs again and has nothing to dispose. 100 000 of them took 458 bytes each and now take 63, and disposing them costs nothing.
