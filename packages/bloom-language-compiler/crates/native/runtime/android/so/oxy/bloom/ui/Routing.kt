// The route table's pure half (Bloom ADR 0004's native host): `Routable`, a case's kebab segment,
// the ranking of templates that match a path, and `RouteTable`. No Compose here, so the JVM
// programs (tests/jvm/routes) run the generated tables against it as the app does.
package so.oxy.bloom.ui

/**
 * An enum of the app's screens (`Routable`): the path of each case, as the router's table writes
 * it (`case post(id: String)` is `["post", "42"]`, `/post/42`). The backend writes it for every
 * enum that conforms.
 */
interface Routable {
  val routeSegments: List<String>

  /** Its enum's table, the way back from a path to a route (a deep link). */
  val routeTable: RouteTable? get() = null
}

/**
 * A case's path segment: its name in kebab-case, a run of capitals one word (`trendGraph` is
 * `trend-graph`, `openURL` is `open-url`), as bloomc's `route_path::kebab` spells it.
 */
fun routeSegment(name: String): String =
  buildString {
    for ((i, c) in name.withIndex()) {
      if (c.isUpperCase() && i > 0) {
        val prev = name[i - 1]
        val nextLower = i + 1 < name.length && name[i + 1].isLowerCase()
        if (prev.isLowerCase() || prev.isDigit() || (prev.isUpperCase() && nextLower)) append('-')
      }
      append(c.lowercaseChar())
    }
  }

/**
 * Whether a route's template rank `a` outranks `b` (both match the path, so they are as long): the
 * first segment where they differ decides, literal 3 over enumerated 2 over a value with a prefix or
 * suffix 1 over a free value 0 (`routing.ts`'s `outranks`).
 */
fun routeOutranks(a: IntArray, b: IntArray): Boolean {
  for (i in a.indices) {
    val other = b.getOrElse(i) { 0 }
    if (a[i] != other) return a[i] > other
  }
  return false
}

/** A `Routable` enum's table: the route a path's segments name (`["post", "42"]`), or null. */
fun interface RouteTable {
  fun route(segments: List<String>): Any?
}
