package so.oxy.bloom.ui

// The tab pager's gesture rules, with no Compose in them, so the JVM holds them (scripts/pager-gestures-conformance.sh,
// tests/jvm/PagerGesturesConformance.kt): who a horizontal swipe over a page belongs to, when a settle ticks, where the bar's plate
// stands while the pages move, and which tab a route is another address of.

/**
 * Who a horizontal swipe over a tab page belongs to, decided by its first move and kept until the finger lifts and its fling ends:
 * a scroller inside the page (a carousel, a strip of chips, a profile's tab strip) that moved first keeps the whole gesture, its
 * leftover at its end and its fling's included, so the tabs never change in the middle of it; a swipe the page's scrollers cannot
 * take at all (one already at its end that way) is the pager's from the start. Android's ViewPager2 decides the same at the touch
 * (`canScrollHorizontally` of the child under the finger); Compose's pager alone takes the leftover mid-gesture and a carousel's
 * fling at its end flung the tabs to the next page.
 */
internal class PageGestureOwner {
  enum class Owner { None, Inner, Pager }

  var owner: Owner = Owner.None
    private set

  /** A finger down: the next gesture decides again. */
  fun down() {
    owner = Owner.None
  }

  /** After the page's scrollers took [consumedX] of a horizontal move: how much of [availableX] the pager must not get. */
  fun afterScroll(consumedX: Float, availableX: Float): Float {
    if (owner == Owner.None) {
      owner = when {
        consumedX != 0f -> Owner.Inner
        availableX != 0f -> Owner.Pager
        else -> Owner.None
      }
    }
    return if (owner == Owner.Inner) availableX else 0f
  }

  /** A fling's horizontal velocity the page's scrollers left: what of it the pager must not get. */
  fun afterFling(availableX: Float): Float = if (owner == Owner.Inner) availableX else 0f
}

internal object PagerTaps {
  /**
   * Whether a finger's lift must not reach the pages as a tap: the pager started a drag of its own since the finger went down
   * ([dragsAtDown] then, [dragsNow] at the lift). A swipe right on a video post opened the camera and also pressed the post (Clips
   * opened under the camera), as Android's views get ACTION_CANCEL once their parent intercepts; the lift is consumed before the pages
   * see it, so no press of theirs runs after a drag.
   */
  fun swallowsLift(dragsAtDown: Int, dragsNow: Int): Boolean = dragsNow > dragsAtDown
}

internal object PagerSettle {
  /** Whether a settle is felt (the selection's tick): a finger moved the pages and they came to rest on another page. */
  fun ticks(before: Int, after: Int, dragged: Boolean): Boolean = dragged && before != after
}

internal object BarPlate {
  /**
   * Where the bar's plate stands while the pages move: [position] is the pager's page plus its offset, [lead] the leading pages
   * before the tabs', [barIndexOfTab] the bar's index of the pageable tab at an index (a tab with an action of its own is in the bar but
   * is no page). Between two pages it is between their bar items, as far along as the next page has come; over a leading page, the first tab's.
   */
  fun at(position: Float, lead: Int, tabs: Int, barIndexOfTab: (Int) -> Int): Float {
    if (tabs <= 0) return 0f
    val at = (position - lead).coerceIn(0f, (tabs - 1).toFloat())
    val lower = kotlin.math.floor(at).toInt()
    val upper = kotlin.math.ceil(at).toInt()
    val a = barIndexOfTab(lower).toFloat()
    val b = barIndexOfTab(upper).toFloat()
    return a + (b - a) * (at - lower)
  }
}

internal object TabAddresses {
  /**
   * The tab [route] is another address of: the tab whose route is the same case with other values (Clips' `/clips` and a reel's
   * `/clips/<postId>`), -1 for none. A case without values (an enum's) is only ever its own address.
   */
  fun tabOf(tabRoutes: List<Any?>, route: Any): Int = tabRoutes.indexOfFirst {
    it != null && it != route && it !is Enum<*> && route !is Enum<*> && it.javaClass == route.javaClass
  }
}
