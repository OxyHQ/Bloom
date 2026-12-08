// Bloom's tuples past three (Swift's `(a, b, c, d)`): Kotlin's own stop at `Triple`. Their
// components keep `Pair`'s and `Triple`'s names, so `t.3` is `t.fourth`, and a data class
// destructures (`val (a, b, c, d) = t`) as theirs do.
package so.oxy.bloom.std

data class Tuple4<A, B, C, D>(val first: A, val second: B, val third: C, val fourth: D)

data class Tuple5<A, B, C, D, E>(val first: A, val second: B, val third: C, val fourth: D, val fifth: E)

data class Tuple6<A, B, C, D, E, F>(
  val first: A,
  val second: B,
  val third: C,
  val fourth: D,
  val fifth: E,
  val sixth: F,
)

data class Tuple7<A, B, C, D, E, F, G>(
  val first: A,
  val second: B,
  val third: C,
  val fourth: D,
  val fifth: E,
  val sixth: F,
  val seventh: G,
)

data class Tuple8<A, B, C, D, E, F, G, H>(
  val first: A,
  val second: B,
  val third: C,
  val fourth: D,
  val fifth: E,
  val sixth: F,
  val seventh: G,
  val eighth: H,
)
