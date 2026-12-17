---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- The Kotlin backend compiles Orbit's Android app (OxyHQ/Peable#370), whose Kotlin failed with 536 errors:
  - a view's task scope is `bloomScope` (`val bloomScope = rememberBloomScope()`), so a view property named `scope` stays the
    property in a task, an awaiting handler and a press (302 errors);
  - an enum name two modules declare with different cases (oxy's and Orbit's `LinkFormResult`) is the one the file's checker
    resolved, in patterns and constructions, not whichever module was read last;
  - a name one imported module declares `public` and another imported module keeps to itself is imported by its name, so the
    two star imports are not ambiguous to kotlinc;
  - an `inout` of an alias of a dictionary or array holds the mutable collection, as the `var` passed to it;
  - a corner whose radius is a call with commas (`.corner(cornerOf(min(radius, 18.0)))`) is drawn whole;
  - a text's font chosen by a condition (`.font(mono ? "mono" : "body-2")`) is each branch's whole style;
  - the BigInt module's externs read Kotlin's `Regex`, not the language's, when an app loads both.
