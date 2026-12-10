// The tab pager's gesture rules on Kotlin (runtime/android/so/oxy/bloom/ui/PagerGestures.kt): a swipe a page's scroller started is
// that scroller's to its end (its leftover and its fling never page the tabs), a swipe no scroller can take is the pager's, a settle
// a finger made ticks, the bar's plate follows the pages between their items, and a route is another address of a tab only when it
// is the same case with other values. Run by scripts/pager-gestures-conformance.sh.
import so.oxy.bloom.ui.BarPlate
import so.oxy.bloom.ui.PageGestureOwner
import so.oxy.bloom.ui.PagerSettle
import so.oxy.bloom.ui.PagerTaps
import so.oxy.bloom.ui.TabAddresses

sealed interface Route {
  data object Home : Route
  data class Clips(val postId: String?) : Route
  data class Profile(val username: String) : Route
  data class Post(val id: String) : Route
}

enum class Plain { home, settings }

var failed = 0
var cases = 0

fun check(what: String, got: Any?, want: Any?) {
  cases++
  if (got != want) {
    failed++
    println("pager-gestures-conformance: $what: got $got, want $want")
  }
}

fun main() {
  // A carousel moved first, then reached its end: the rest of the swipe and the fling stay with it.
  val owner = PageGestureOwner()
  owner.down()
  check("carousel's first move", owner.afterScroll(consumedX = -12f, availableX = 0f), 0f)
  check("carousel's owner", owner.owner, PageGestureOwner.Owner.Inner)
  check("carousel reaching its end mid-move", owner.afterScroll(consumedX = -4f, availableX = -8f), -8f)
  check("carousel at its end, finger still moving", owner.afterScroll(consumedX = 0f, availableX = -20f), -20f)
  check("carousel's fling at its end", owner.afterFling(-2400f), -2400f)
  // The next finger down decides again: a carousel already at its end that way gives the swipe to the pager from its first move.
  owner.down()
  check("fresh gesture", owner.owner, PageGestureOwner.Owner.None)
  check("carousel at its end from the start", owner.afterScroll(consumedX = 0f, availableX = -14f), 0f)
  check("pager's owner", owner.owner, PageGestureOwner.Owner.Pager)
  check("back the other way, still the pager's", owner.afterScroll(consumedX = 6f, availableX = 2f), 0f)
  check("pager's fling", owner.afterFling(-1800f), 0f)
  // A vertical scroll (no horizontal delta) decides nothing and holds nothing back.
  owner.down()
  check("vertical move", owner.afterScroll(consumedX = 0f, availableX = 0f), 0f)
  check("vertical owner", owner.owner, PageGestureOwner.Owner.None)
  check("vertical fling", owner.afterFling(0f), 0f)
  // A tap: nothing moved.
  owner.down()
  check("a tap's fling", owner.afterFling(0f), 0f)

  // A lift after the pager dragged is no tap; a tap (no drag since the down) still is.
  check("a swipe that moved the pages", PagerTaps.swallowsLift(dragsAtDown = 3, dragsNow = 4), true)
  check("a tap", PagerTaps.swallowsLift(dragsAtDown = 3, dragsNow = 3), false)

  // A settle is felt when a finger moved the pages to another page; a press's or the app's slide is not, nor a swipe back to the same page.
  check("swiped to the next page", PagerSettle.ticks(1, 2, dragged = true), true)
  check("swiped and back", PagerSettle.ticks(1, 1, dragged = true), false)
  check("a press slid there", PagerSettle.ticks(1, 3, dragged = false), false)

  // The bar: Home, Clips, Notifications, Profile (an action, no page); a leading page before Home. Pageable tab i is bar item i.
  val bar = { i: Int -> i }
  check("on Home", BarPlate.at(1f, lead = 1, tabs = 3, barIndexOfTab = bar), 0f)
  check("half way to Clips", BarPlate.at(1.5f, lead = 1, tabs = 3, barIndexOfTab = bar), 0.5f)
  check("over the leading page", BarPlate.at(0.4f, lead = 1, tabs = 3, barIndexOfTab = bar), 0f)
  check("past the last page", BarPlate.at(3.5f, lead = 1, tabs = 3, barIndexOfTab = bar), 2f)
  // A tab between pages that is no page (bar item 1 is an action): the plate goes from item 0 to item 2.
  val gap = { i: Int -> if (i == 0) 0 else i + 1 }
  check("across an action's item", BarPlate.at(0.5f, lead = 0, tabs = 3, barIndexOfTab = gap), 1f)
  check("no tabs", BarPlate.at(0f, lead = 0, tabs = 0, barIndexOfTab = bar), 0f)

  // Another address of a tab: the same case with other values, never another case, never the tab's own address, never an enum's case.
  val tabs = listOf<Any?>(Route.Home, Route.Clips(null), Route.Profile("me"))
  check("a reel's address", TabAddresses.tabOf(tabs, Route.Clips("42")), 1)
  check("Clips' own address", TabAddresses.tabOf(tabs, Route.Clips(null)), -1)
  check("another person's profile", TabAddresses.tabOf(tabs, Route.Profile("other")), 2)
  check("a post", TabAddresses.tabOf(tabs, Route.Post("7")), -1)
  check("Home", TabAddresses.tabOf(tabs, Route.Home), -1)
  check("an enum's other case", TabAddresses.tabOf(listOf<Any?>(Plain.home), Plain.settings), -1)

  if (failed > 0) {
    println("pager-gestures-conformance: $failed of $cases cases differ")
    kotlin.system.exitProcess(1)
  }
  println("pager-gestures-conformance: $cases cases hold")
}
