// Where the pull-to-refresh disc sits, with no Compose, so the JVM holds it to its cases
// (tests/jvm/RefreshPlacementConformance.kt).

package so.oxy.bloom.ui

import kotlin.math.roundToInt

/**
 * The disc's top in px, in its list's box: it comes down from `inset`, the line under the screen's top room (the status bar and
 * the floating top toolbar, [ChromeInsets.top], the room the list keeps its first row clear of), by the pull, so at rest it is
 * as far below the toolbar as Android's `progressViewOffset` puts it below the list's top.
 */
internal fun refreshDiscTop(inset: Float, pull: Float, disc: Float): Int = (inset + pull - disc).roundToInt()

/** Of a disc whose top is at `top`, the px above `inset`: clipped, so the disc is never drawn under the top toolbar's glass. */
internal fun refreshDiscHidden(inset: Float, top: Int, disc: Float): Float = (inset - top).coerceIn(0f, disc)
