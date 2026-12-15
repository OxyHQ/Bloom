// The bottom toolbar's modes as numbers and rules (the toolbar contract §10): which mode a screen in front gets, what the island draws
// for it, its box, the companion button's room, the reply composer's parts, where the toolbar stands above the window's foot and the
// inset it publishes. No Compose here, so the JVM conformance (tests/jvm/BottomToolbarMotionConformance.kt, run by
// scripts/bottom-toolbar-motion-conformance.sh) holds it without a device; `BottomToolbar.kt` and `Chrome.kt`'s FloatingBottomBar draw it.
package so.oxy.bloom.ui

/** The standard library's `BottomToolbarKind`: what a screen asks of the app's bottom toolbar. */
enum class BottomToolbarKind { tabs, hidden, docked, search, reply }

/** What the island draws: the tabs (`.tabs` and `.docked`), a search field or a reply composer. `.hidden` draws none of its own. */
enum class IslandFace { tabs, search, reply }

/** The island's face for a kind; none for `.hidden`, which keeps the face it leaves with while it slides away. */
fun BottomToolbarKind.face(): IslandFace? = when (this) {
  BottomToolbarKind.tabs, BottomToolbarKind.docked -> IslandFace.tabs
  BottomToolbarKind.search -> IslandFace.search
  BottomToolbarKind.reply -> IslandFace.reply
  BottomToolbarKind.hidden -> null
}

/** The modes' numbers, in dp and milliseconds (the contract's §10, measured on Threads' reply composer). */
object BottomToolbarMetrics {
  /** A field's pill (search, the reply at rest): 48 high, fully round. */
  const val PILL = 48f
  /** The pill's sides: 8 in from the window's. */
  const val PILL_INSET = 8f
  /** At rest the pill stands 22 above the gesture area. */
  const val PILL_LIFT = 22f
  /** Focused it rides 12 above the keyboard. */
  const val KEYBOARD_GAP = 12f
  /** The reader's avatar at the reply's start: 24 across, 12 in from the pill's start. */
  const val AVATAR = 24f
  const val AVATAR_INSET = 12f
  /** The words' room above and below them in the pill: one line stands in the 48 pill, four lines make it 92. */
  const val TEXT_PAD = 12f
  const val LINE = 17f
  const val MAX_LINES = 4
  const val MAX_PILL = TEXT_PAD * 2 + LINE * MAX_LINES
  /** The pill's corners once it is more than one line. */
  const val MULTILINE_CORNER = 24f
  /** The companion button of a field (Send, close): a 48 circle, 8 from the island. */
  const val COMPANION = 48f
  const val COMPANION_GAP = 8f
  /** The bar's motion (250 ms on `cubic-bezier(0.2, 0.8, 0.2, 1)`) and the content's crossfade inside it. */
  const val MOTION_MS = 250
  const val FADE_OUT_MS = 120
  const val FADE_IN_MS = 180
  const val FADE_IN_DELAY_MS = 70
}

/**
 * The mode the toolbar takes for the screen in front. [declared]: the screen's `.bottomToolbar(mode)` kind (none when it says nothing:
 * `.tabs`, a pushed screen's as a tab's page's, so a post's detail or a profile keeps the tabs; a full-screen route says `.hidden`);
 * [ownBar]: it draws a bar of its own (`.bottomToolbar(view)`), which takes the tabs' place unless [ownBarKeepsTabs] (`{ tabs: true }`);
 * [sheet]: a sheet of the stack is in front; [presentations]: full-screen presentations up (a cover, the media viewer, a full-screen sheet
 * or video), which hide the toolbar; [searchClosed]: the search's close was pressed, so a `.search` falls back to the tabs.
 */
fun resolveBottomToolbarKind(
  declared: BottomToolbarKind?,
  ownBar: Boolean,
  ownBarKeepsTabs: Boolean,
  sheet: Boolean,
  presentations: Int,
  searchClosed: Boolean,
): BottomToolbarKind = when {
  presentations > 0 || sheet -> BottomToolbarKind.hidden
  ownBar && !ownBarKeepsTabs -> BottomToolbarKind.hidden
  declared == BottomToolbarKind.search && searchClosed -> BottomToolbarKind.tabs
  else -> declared ?: BottomToolbarKind.tabs
}

/**
 * Whether the island is folded: the page scrolled down ([folded]) folds the tabs' face in `.tabs` alone. `.docked` keeps the tabs open while
 * its screen is in front (the page is the room above the resting bar and never changes size); the bare bar never folds; a field is open.
 * While the toolbar hides it keeps the fold of the face it leaves with.
 */
fun islandFolded(folded: Boolean, bare: Boolean, face: IslandFace, kind: BottomToolbarKind): Boolean =
  folded && !bare && face == IslandFace.tabs && kind != BottomToolbarKind.docked

/** The reply composer's parts as its state asks: the avatar, the actions, Expand (↗) and Send in the companion slot. */
class ReplyParts(val avatar: Boolean, val actions: Boolean, val expand: Boolean, val send: Boolean)

/**
 * At rest the avatar, the placeholder, the actions and Expand; focused the avatar goes (the words start at the inner edge); with words the
 * actions go, Expand stays and Send comes (only when the screen says what a send does).
 */
fun replyParts(focused: Boolean, hasWords: Boolean, hasAvatar: Boolean, hasActions: Boolean, hasExpand: Boolean, canSend: Boolean): ReplyParts =
  ReplyParts(
    avatar = hasAvatar && !focused && !hasWords,
    actions = hasActions && !hasWords,
    expand = hasExpand,
    send = hasWords && canSend,
  )

/** Back on a focused reply with no words closes the keyboard and puts the pill back at rest: the field gives its focus up. */
fun replyBackDropsFocus(focused: Boolean, hasWords: Boolean): Boolean = focused && !hasWords

/** The pill's height for the words' height in it: 48 for one line, growing upward to four lines (92), then the words scroll. */
fun pillHeight(text: Float): Float =
  (text + BottomToolbarMetrics.TEXT_PAD * 2).coerceIn(BottomToolbarMetrics.PILL, BottomToolbarMetrics.MAX_PILL)

/** The pill's corners: fully round on one line, 24 once it holds more. */
fun pillCorner(height: Float): Float =
  if (height > BottomToolbarMetrics.PILL + 0.5f) BottomToolbarMetrics.MULTILINE_CORNER else height / 2f

/**
 * The companion slot's room beside the island (the button and its gap): the tabs' (the app's search or FAB, [tabsRoom], folding with the
 * bar); close beside search; Send beside a reply only while [send].
 */
fun companionRoom(face: IslandFace, send: Boolean, tabsRoom: Float): Float = when (face) {
  IslandFace.tabs -> tabsRoom
  IslandFace.search -> BottomToolbarMetrics.COMPANION + BottomToolbarMetrics.COMPANION_GAP
  IslandFace.reply -> if (send) BottomToolbarMetrics.COMPANION + BottomToolbarMetrics.COMPANION_GAP else 0f
}

/** A field's island width in a [row] (the bar's width): 8 in from each side, less the companion's room. */
fun pillWidth(row: Float, companion: Float): Float = (row - BottomToolbarMetrics.PILL_INSET * 2 - companion).coerceAtLeast(0f)

/**
 * Where the toolbar's foot stands above the window's foot: the tabs on [tabsGap] (the gesture area, never less than the edge gap); a
 * field 22 above the gesture area ([navigation]) at rest, and once focused 12 above the keyboard ([keyboard]) while that is higher.
 */
fun toolbarFoot(face: IslandFace, focused: Boolean, navigation: Float, keyboard: Float, tabsGap: Float): Float = when (face) {
  IslandFace.tabs -> tabsGap
  else -> {
    val rest = navigation + BottomToolbarMetrics.PILL_LIFT
    if (focused && keyboard > 0f) maxOf(rest, keyboard + BottomToolbarMetrics.KEYBOARD_GAP) else rest
  }
}

/**
 * The inset the toolbar publishes (`LocalBottomToolbarInset`): its foot at rest (never the keyboard's: a focused field floats over the
 * page, which does not reflow), its height and the accessory's room above it, less how far it has slid away ([hidden] 0 to 1).
 */
fun toolbarInset(restFoot: Float, height: Float, accessory: Float, hidden: Float): Float =
  ((restFoot + height + accessory) * (1f - hidden.coerceIn(0f, 1f))).coerceAtLeast(0f)

/** How far the toolbar has slid below its place as it hides ([hidden] 0 to 1): its whole reach above the window's foot. */
fun hiddenSlide(foot: Float, height: Float, accessory: Float, hidden: Float): Float = (foot + height + accessory) * hidden.coerceIn(0f, 1f)

/** The leaving face's opacity [elapsed] ms into the morph: out over 120 ms. */
fun faceOut(elapsed: Float): Float = 1f - (elapsed / BottomToolbarMetrics.FADE_OUT_MS).coerceIn(0f, 1f)

/** The coming face's opacity [elapsed] ms into the morph: in over 180 ms after 70. */
fun faceIn(elapsed: Float): Float =
  ((elapsed - BottomToolbarMetrics.FADE_IN_DELAY_MS) / BottomToolbarMetrics.FADE_IN_MS).coerceIn(0f, 1f)

/**
 * The inset the toolbar will rest at for [kind], in px, before it has drawn it (its first frame): none hidden or with nothing to draw
 * ([empty]: no tab and no companion), the tabs' footprint ([tabsFootprint]: their gap above the window's foot and their height), or a field's
 * pill ([pill]) 22 ([lift]) above the gesture area ([navigation]).
 */
fun restingToolbarInset(kind: BottomToolbarKind, tabsFootprint: Int, navigation: Int, pill: Int, lift: Int, empty: Boolean, replyGap: Int = 0): Int = when (kind.face()) {
  null -> 0
  IslandFace.tabs -> if (empty) 0 else tabsFootprint
  IslandFace.reply -> if (!empty && replyGap > 0) tabsFootprint + replyGap + pill else navigation + lift + pill
  IslandFace.search -> navigation + lift + pill
}
