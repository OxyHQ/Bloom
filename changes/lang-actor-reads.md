---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Changed
---

- An actor's state is isolated, as Swift's is.
  - Outside the actor, a stored `var` is read with `await` (`await counter.count`). The read is
    queued after the actor's calls made before it, where it used to read the field at once,
    with no `await` allowed.
  - Writing an actor's `var` from outside is B0404; only its own methods change it.
  - A `let` is still read in place (oxy-core-bloom-1's G7).
