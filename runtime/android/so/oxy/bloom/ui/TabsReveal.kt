// Where a scrolling tab strip scrolls to show its chosen tab, with no Compose, so the JVM holds it to
// Tabs.tsx's cases (tests/jvm/TabsRevealConformance.kt).

package so.oxy.bloom.ui

import kotlin.math.roundToInt

/**
 * The strip's scroll offset that shows the chosen tab (Tabs.tsx's `revealTrigger`): the tab at `x`,
 * `w` wide, centred in a `viewport` wide room, clamped at 0 and at the scroll's end `max`.
 */
internal fun tabRevealOffset(x: Float, w: Float, viewport: Int, max: Int): Int =
  (x + w / 2f - viewport / 2f).roundToInt().coerceIn(0, maxOf(0, max))
