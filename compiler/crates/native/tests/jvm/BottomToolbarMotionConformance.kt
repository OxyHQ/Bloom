// The bottom toolbar's modes on Kotlin (runtime/android/so/oxy/bloom/ui/BottomToolbarMotion.kt) against the toolbar contract's §10: which
// mode the screen in front gets, the reply composer's parts and Back, the pill's growth and corners, the companion's room, where the
// toolbar stands and the inset it publishes, and the faces' crossfade. Run by scripts/bottom-toolbar-motion-conformance.sh.
import so.oxy.bloom.ui.BottomToolbarKind
import so.oxy.bloom.ui.IslandFace
import so.oxy.bloom.ui.companionRoom
import so.oxy.bloom.ui.face
import so.oxy.bloom.ui.faceIn
import so.oxy.bloom.ui.faceOut
import so.oxy.bloom.ui.hiddenSlide
import so.oxy.bloom.ui.islandFolded
import so.oxy.bloom.ui.pillCorner
import so.oxy.bloom.ui.pillHeight
import so.oxy.bloom.ui.pillWidth
import so.oxy.bloom.ui.replyBackDropsFocus
import so.oxy.bloom.ui.replyParts
import so.oxy.bloom.ui.resolveBottomToolbarKind
import so.oxy.bloom.ui.restingToolbarInset
import so.oxy.bloom.ui.toolbarFoot
import so.oxy.bloom.ui.toolbarInset
import kotlin.math.abs

fun main() {
  var failed = 0
  var total = 0
  fun check(what: String, ok: Boolean) {
    total++
    if (!ok) {
      failed++
      println("bottom-toolbar-motion-conformance: $what")
    }
  }
  fun same(what: String, got: Float, want: Float) = check("$what: got $got, want $want", abs(got - want) < 0.001f)
  fun <T> same(what: String, got: T, want: T) = check("$what: got $got, want $want", got == want)

  // The mode in front: declared (none on a tab's page or a pushed screen alike: the tabs), sheets, full-screen presentations, a screen's own
  // bar, a closed search.
  val tabs = BottomToolbarKind.tabs
  val hidden = BottomToolbarKind.hidden
  fun resolve(declared: BottomToolbarKind? = null, ownBar: Boolean = false, keepsTabs: Boolean = false,
              sheet: Boolean = false, presentations: Int = 0, searchClosed: Boolean = false) =
    resolveBottomToolbarKind(declared, ownBar, keepsTabs, sheet, presentations, searchClosed)
  same("a screen that says nothing (a tab's page, a post's detail pushed over it)", resolve(), tabs)
  same("a full-screen route", resolve(hidden), hidden)
  same("a screen that asks for a reply", resolve(BottomToolbarKind.reply), BottomToolbarKind.reply)
  same("a reel", resolve(BottomToolbarKind.docked), BottomToolbarKind.docked)
  same("a screen's own bar takes the docked tabs' place", resolve(BottomToolbarKind.docked, ownBar = true), hidden)
  same("a full-screen presentation over a reply", resolve(BottomToolbarKind.reply, presentations = 1), hidden)
  same("a sheet of the stack in front", resolve(BottomToolbarKind.tabs, sheet = true), hidden)
  same("a sheet of the stack that says nothing", resolve(sheet = true), hidden)
  same("a screen's own bar takes the tabs' place", resolve(ownBar = true), hidden)
  same("a screen's own bar over the tabs", resolve(ownBar = true, keepsTabs = true), tabs)
  same("a closed search", resolve(BottomToolbarKind.search, searchClosed = true), tabs)
  same("an open search", resolve(BottomToolbarKind.search), BottomToolbarKind.search)

  // The faces: `.docked` is the tabs' island, `.hidden` has none of its own.
  same("docked's face", BottomToolbarKind.docked.face(), IslandFace.tabs)

  // The fold: the page scrolled down folds the tabs in `.tabs` alone; docked they stay open, so the page above them never changes size.
  same("tabs fold", islandFolded(folded = true, bare = false, face = IslandFace.tabs, kind = tabs), true)
  same("docked tabs never fold", islandFolded(folded = true, bare = false, face = IslandFace.tabs, kind = BottomToolbarKind.docked), false)
  same("the bare bar never folds", islandFolded(folded = true, bare = true, face = IslandFace.tabs, kind = tabs), false)
  same("a field is open", islandFolded(folded = true, bare = false, face = IslandFace.reply, kind = BottomToolbarKind.reply), false)
  same("hiding keeps the fold it leaves with", islandFolded(folded = true, bare = false, face = IslandFace.tabs, kind = hidden), true)
  same("hidden's face", BottomToolbarKind.hidden.face(), null)

  // The reply's parts (focused, words, avatar, actions, expand, send).
  val rest = replyParts(focused = false, hasWords = false, hasAvatar = true, hasActions = true, hasExpand = true, canSend = true)
  check("at rest: the avatar, the actions and Expand, no Send", rest.avatar && rest.actions && rest.expand && !rest.send)
  val focused = replyParts(focused = true, hasWords = false, hasAvatar = true, hasActions = true, hasExpand = true, canSend = true)
  check("focused: the avatar goes, the actions stay, no Send", !focused.avatar && focused.actions && !focused.send)
  val words = replyParts(focused = true, hasWords = true, hasAvatar = true, hasActions = true, hasExpand = true, canSend = true)
  check("with words: the actions go, Expand stays, Send comes", !words.actions && words.expand && words.send)
  val mute = replyParts(focused = true, hasWords = true, hasAvatar = false, hasActions = false, hasExpand = false, canSend = false)
  check("no submit: no Send", !mute.send)
  check("Back with no words drops the focus", replyBackDropsFocus(focused = true, hasWords = false))
  check("Back with words keeps it", !replyBackDropsFocus(focused = true, hasWords = true))
  check("Back at rest does nothing", !replyBackDropsFocus(focused = false, hasWords = false))

  // The pill: 48 for one line (17), up to 92 for four, no taller; round on one line, 24 past it.
  same("one line", pillHeight(17f), 48f)
  same("two lines", pillHeight(34f), 58f)
  same("four lines", pillHeight(68f), 92f)
  same("five lines scroll", pillHeight(85f), 92f)
  same("empty", pillHeight(0f), 48f)
  same("one line's corner", pillCorner(48f), 24f)
  same("two lines' corner", pillCorner(58f), 24f)
  same("four lines' corner", pillCorner(92f), 24f)

  // The companion's room and the pill's width in a 412 row.
  same("tabs keep their companion's room", companionRoom(IslandFace.tabs, send = false, tabsRoom = 72f), 72f)
  same("search's close", companionRoom(IslandFace.search, send = false, tabsRoom = 72f), 56f)
  same("a reply with no words", companionRoom(IslandFace.reply, send = false, tabsRoom = 72f), 0f)
  same("a reply with words", companionRoom(IslandFace.reply, send = true, tabsRoom = 72f), 56f)
  same("the pill at rest", pillWidth(412f, 0f), 396f)
  same("the pill giving Send its room", pillWidth(412f, 56f), 340f)

  // Where it stands (gesture area 24, tabs' gap 24, keyboard 300): the tabs on their gap, a field 22 above the gesture area, a focused
  // field 12 above the keyboard (never lower than at rest).
  same("tabs' foot", toolbarFoot(IslandFace.tabs, focused = false, navigation = 24f, keyboard = 300f, tabsGap = 24f), 24f)
  same("a reply at rest", toolbarFoot(IslandFace.reply, focused = false, navigation = 24f, keyboard = 0f, tabsGap = 24f), 46f)
  same("a reply focused", toolbarFoot(IslandFace.reply, focused = true, navigation = 24f, keyboard = 300f, tabsGap = 24f), 312f)
  same("a reply focused as the keyboard starts", toolbarFoot(IslandFace.reply, focused = true, navigation = 24f, keyboard = 10f, tabsGap = 24f), 46f)
  same("a search focused", toolbarFoot(IslandFace.search, focused = true, navigation = 24f, keyboard = 300f, tabsGap = 24f), 312f)

  // The inset: the resting foot, the height, the accessory, less the slide away.
  same("tabs open", toolbarInset(restFoot = 24f, height = 62f, accessory = 0f, hidden = 0f), 86f)
  same("tabs folded", toolbarInset(restFoot = 24f, height = 44f, accessory = 0f, hidden = 0f), 68f)
  same("with a mini player", toolbarInset(restFoot = 24f, height = 62f, accessory = 60f, hidden = 0f), 146f)
  same("half hidden", toolbarInset(restFoot = 24f, height = 62f, accessory = 0f, hidden = 0.5f), 43f)
  same("hidden", toolbarInset(restFoot = 24f, height = 62f, accessory = 60f, hidden = 1f), 0f)
  same("the slide hidden", hiddenSlide(foot = 24f, height = 62f, accessory = 0f, hidden = 1f), 86f)
  same("the slide at rest", hiddenSlide(foot = 24f, height = 62f, accessory = 0f, hidden = 0f), 0f)
  same("resting tabs", restingToolbarInset(tabs, tabsFootprint = 86, navigation = 24, pill = 48, lift = 22, empty = false), 86)
  same("resting reply", restingToolbarInset(BottomToolbarKind.reply, tabsFootprint = 86, navigation = 24, pill = 48, lift = 22, empty = false), 94)
  same("reply and navigation share one inset", restingToolbarInset(BottomToolbarKind.reply, 86, 24, 48, 22, false, 8), 142)
  same("a panel has no navigation to add", restingToolbarInset(BottomToolbarKind.reply, 0, 24, 48, 22, true, 8), 94)
  same("resting hidden", restingToolbarInset(hidden, tabsFootprint = 86, navigation = 24, pill = 48, lift = 22, empty = false), 0)
  same("resting with nothing to draw", restingToolbarInset(tabs, tabsFootprint = 86, navigation = 24, pill = 48, lift = 22, empty = true), 0)

  // The crossfade: out over 120 ms, in over 180 after 70.
  same("out at 0", faceOut(0f), 1f)
  same("out at 60", faceOut(60f), 0.5f)
  same("out at 120", faceOut(120f), 0f)
  same("in at 70", faceIn(70f), 0f)
  same("in at 160", faceIn(160f), 0.5f)
  same("in at 250", faceIn(250f), 1f)

  if (failed > 0) {
    println("bottom-toolbar-motion-conformance: $failed of $total checks failed")
    kotlin.system.exitProcess(1)
  }
  println("bottom-toolbar-motion-conformance: $total checks pass")
}
