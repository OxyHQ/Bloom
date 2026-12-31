package so.oxy.bloom.ui

import android.animation.ValueAnimator
import android.util.Log
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animate
import androidx.compose.animation.core.calculateTargetValue
import androidx.compose.animation.core.spring
import androidx.compose.animation.splineBasedDecay
import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.clickable
import androidx.compose.foundation.focusGroup
import androidx.compose.foundation.gestures.FlingBehavior
import androidx.compose.foundation.gestures.ScrollScope
import androidx.compose.foundation.gestures.ScrollableDefaults
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.foundation.MutatePriority
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Density
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading as markHeading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.zIndex
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.launch
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.roundToInt

/** `adb shell setprop log.tag.BloomDeck VERBOSE` logs every frame's scroll and progress and every release's decision (the device test reads them). */
private const val PROBE = "BloomDeck"

/** The deck's own numbers, Bloom's `SuggestionStack.tsx` (dp). */
private object Deck {
  const val GAP = 16f
  const val HEADING_GAP = 24f
  const val PLATE_OFFSET = 6f
  const val MIN_COVER = 72f
  const val RADIUS = 24f
  const val ESTIMATED_CARD_HEIGHT = 296f
}

/**
 * `SuggestionStack(cards, { greeting:, subtitle:, onSelect:, heading:, summary:, detail: })`: Bloom's welcome deck. A greeting over a stack of
 * cards of which only the first two edges show; the first scroll unfolds them as the page moves, then the page scrolls
 * through the open cards. One progress (0 folded, 1 open, from the scroll offset) drives the stack's fan, the cards' width,
 * and the cover and detail of each card (their alphas add up to one, so a card never loses its text); the greeting leaves
 * with the page. The opening between the ends (0 and `stop`) is magnetic whatever the way it is left: a release (or a gesture
 * that is cancelled or interrupted) decides its end from the position and the velocity and glides there in one animation,
 * and never rests between; past `stop` the page scrolls freely. The layout never changes during a gesture. A press on the
 * cover opens it (the only card is selected at once), each open card has its action, [onSelect] hears the card's id,
 * and [onReadingChange] hears whether the first card has scrolled away; each new [foldRequest] folds it back to its top. A covered card is out of the touch and
 * the accessibility tree; the opened deck moves the focus to the first action. Reduced motion steps the opening. The app's own parts replace the
 * defaults: [heading] the greeting, [summary] a card's cover, [detail] an open card (with its action to call, which
 * selects it); the folded deck is centred between the bar and the footer while the keyboard is up.
 */
@Composable @androidx.compose.ui.UiComposable
fun <T> SuggestionStack(
  items: List<T>,
  itemId: (T) -> String,
  itemIcon: (T) -> String,
  itemTitle: (T) -> String,
  itemBody: (T) -> String,
  itemAction: (T) -> String,
  greeting: String,
  subtitle: String? = null,
  onSelect: (String) -> Unit,
  onReadingChange: ((Boolean) -> Unit)? = null,
  // Each new value folds the deck back to its top (the reading's close): a request, not a state.
  foldRequest: Long = 0L,
  heading: (@Composable () -> Unit)? = null,
  summary: (@Composable (T) -> Unit)? = null,
  detail: (@Composable (T, () -> Unit) -> Unit)? = null,
  modifier: Modifier = Modifier,
  // `.restorationKey("deck")`: the deck's scroll is kept under this key, so it comes back open or folded as it was left.
  restorationKey: String? = null,
) {
  RecomposeProbe.hit("SuggestionStack")
  val density = LocalDensity.current.density
  val reduced = !ValueAnimator.areAnimatorsEnabled()
  val scope = rememberCoroutineScope()
  val scroll = rememberSaveable(key = restorationKey, saver = ScrollState.Saver) { ScrollState(0) }
  val select by rememberUpdatedState(onSelect)
  val reading by rememberUpdatedState(onReadingChange)
  var viewport by remember { mutableStateOf(0f) }
  var headingHeight by remember { mutableStateOf(70f) }
  var cover by remember { mutableStateOf(Deck.MIN_COVER) }
  val heights = remember { mutableStateMapOf<String, Float>() }
  val probe = remember { Log.isLoggable(PROBE, Log.VERBOSE) }
  var focusAction by remember { mutableStateOf(false) }
  var requested by remember { mutableStateOf(false) }
  val firstAction = remember { FocusRequester() }

  val clearance = LocalChromeInsets.current.top.value + 16f
  // Reserve the measured cover and both visible edges before placing the greeting.
  // As space runs out, tighten the heading gap first, then its top inset.
  val fit = adaptiveTouch && items.isNotEmpty()
  val room = viewport - headingHeight - cover - 2 * Deck.PLATE_OFFSET
  val gap = if (fit) (room - 16f).coerceIn(8f, Deck.HEADING_GAP) else Deck.HEADING_GAP
  val top = maxOf(if (fit) 6f else 16f, minOf((viewport * 0.39f).roundToInt().toFloat(), room - gap))
  val fade = if (fit) (top - (clearance - 16f)).coerceIn(1f, 24f) else 24f
  val firstId = items.firstOrNull()?.let(itemId)
  val coverTop = top + headingHeight + gap
  val motion = stackMotion(coverTop, clearance, heights[firstId ?: ""] ?: Deck.ESTIMATED_CARD_HEIGHT, cover)
  val offset by remember { derivedStateOf { maxOf(0f, scroll.value / density) } }
  val progress = remember(motion.unfold, reduced) { derivedStateOf { unfoldAt(minOf(motion.stop, offset), motion.unfold, reduced) } }
  val phase by remember(motion.stop) { derivedStateOf { deckPhase(minOf(motion.stop, offset), motion.stop, progress.value) } }
  val open = phase >= 2

  LaunchedEffect(phase) {
    if (phase == 0) {
      focusAction = false
      requested = false
    } else if (phase == 3 && requested) {
      requested = false
      focusAction = true
    }
  }
  LaunchedEffect(focusAction) {
    if (focusAction) runCatching { firstAction.requestFocus() }
  }
  // The first card's leading edge has scrolled out of the viewport.
  LaunchedEffect(coverTop, items.isNotEmpty()) {
    if (!items.isNotEmpty()) return@LaunchedEffect
    var last = false
    snapshotFlow { offset > coverTop }.collect { past ->
      if (past != last) {
        last = past
        reading?.invoke(past)
      }
    }
  }
  DisposableEffect(Unit) { onDispose { reading?.invoke(false) } }
  if (probe) LaunchedEffect(motion.stop, motion.unfold) { Log.i(PROBE, "motion stop=${motion.stop} unfold=${motion.unfold}") }
  val stopPx by rememberUpdatedState((motion.stop * density).roundToInt().toFloat())
  val free = ScrollableDefaults.flingBehavior()
  val fling = remember(scroll, density, reduced, free) { DeckFling(scroll, { stopPx }, density, reduced, probe, free) }
  // A gesture that ended some other way (cancelled, interrupted by the system or by another animation) can leave the opening
  // between its ends: once the page is still, it glides to the end it is nearer to. A fling does not leave it there.
  LaunchedEffect(items.isNotEmpty(), reduced) {
    if (items.isEmpty()) return@LaunchedEffect
    snapshotFlow { scroll.isScrollInProgress }.collectLatest { moving ->
      if (moving) return@collectLatest
      delay(60)
      val at = scroll.value.toFloat()
      if (at > 1f && at < stopPx - 1f) {
        if (probe) Log.i(PROBE, "settle at=${at / density} stop=${stopPx / density}")
        scroll.scroll(MutatePriority.Default) {
          glide(at, if (snapTarget(at / density, 0f, stopPx / density) > 0f) stopPx else 0f, 0f, reduced)
        }
      }
    }
  }
  val activate: () -> Unit = {
    if (items.size == 1 && firstId != null) {
      select(firstId)
    } else {
      requested = true
      scope.launch {
        scroll.scroll(MutatePriority.UserInput) { glide(scroll.value.toFloat(), stopPx, 0f, reduced) }
      }
    }
  }

  // `foldRequest`: a new value glides the page back to its top, as the cover's press glides it open.
  var folds by remember { mutableStateOf(foldRequest) }
  LaunchedEffect(foldRequest) {
    if (foldRequest != folds) {
      folds = foldRequest
      scroll.scroll(MutatePriority.UserInput) { glide(scroll.value.toFloat(), 0f, 0f, reduced) }
    }
  }

  val animatedCount = minOf(items.size, maxOf(3, ceil(viewport / cover).toInt() + 1))
  Box(
    modifier
      .onSizeChanged { viewport = it.height / density }
      .verticalScroll(scroll, enabled = items.isNotEmpty(), flingBehavior = fling),
  ) {
    Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.TopCenter) {
      Column(
        Modifier
          .widthIn(max = 620.dp).fillMaxWidth()
          .heightIn(min = (if (items.isNotEmpty()) viewport + motion.stop else viewport).dp)
          .padding(start = 16.dp, end = 16.dp, top = top.dp, bottom = 20.dp),
      ) {
        // The deck sits where the keyboard leaves room for it: the folded deck is centred between the bar and the footer.
        val imeBar = WindowInsets.ime
        val navigation = WindowInsets.navigationBars
        val chromeInsets = LocalChromeInsets.current
        val deckHeight = headingHeight + (if (items.isNotEmpty()) gap + cover + 2 * Deck.PLATE_OFFSET else 0f)
        var imeTallest by remember { mutableStateOf(1f) }
        Column(
          Modifier.graphicsLayer {
            val covered = imeBar.getBottom(this).toFloat() / density
            if (covered > imeTallest) imeTallest = covered
            // The foot as of the draw: a bottom toolbar that moves does not recompose the deck.
            val footer = chromeInsets.footPx(this).toFloat() / density
            translationY = keyboardDeckOffset(
              top, viewport, if (fit) minOf(top, clearance) else clearance, footer, deckHeight, navigation.getBottom(this).toFloat() / density,
              covered, (covered / imeTallest).coerceIn(0f, 1f), progress.value,
            ) * density
          },
        ) {
        // The heading follows the same scroll from the first point and is gone by the time the cards are under the bar.
        Column(
          Modifier
            .fillMaxWidth()
            .padding(bottom = gap.dp)
            .onSizeChanged { headingHeight = ceil(it.height / density) }
            .graphicsLayer {
              alpha = ((top - offset - (clearance - 16f)) / fade).coerceIn(0f, 1f)
              if (probe) Log.v(PROBE, "frame at=$offset t=${progress.value}")
            },
          horizontalAlignment = Alignment.CenterHorizontally,
          verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
          if (heading != null) {
            heading()
          } else {
            Text(greeting, font = Font.title2Regular, textAlign = TextAlignment.center, modifier = Modifier.semantics { markHeading() })
            if (subtitle != null) Text(subtitle, font = Font.title2Regular, foreground = Colors.muted, textAlign = TextAlignment.center)
          }
        }
        Column(verticalArrangement = Arrangement.spacedBy(Deck.GAP.dp)) {
          var leading = 0f
          for ((index, item) in items.take(animatedCount).withIndex()) {
            val id = itemId(item)
            val height = heights[id] ?: maxOf(Deck.ESTIMATED_CARD_HEIGHT, cover)
            val plateOffset = leading
            leading += height + Deck.GAP
            Plate(
              id = id, icon = itemIcon(item), title = itemTitle(item), body = itemBody(item), action = itemAction(item),
              summary = summary?.let { custom -> @Composable { custom(item) } },
              detail = detail?.let { custom -> @Composable { select: () -> Unit -> custom(item, select) } },
              index = index, zIndex = (animatedCount - index).toFloat(), open = open, height = height, cover = cover,
              offset = plateOffset, progress = { progress.value }, density = density,
              onHeight = { h -> if (h > 0f && heights[id] != h) heights[id] = h },
              onCoverHeight = { h -> if (h > 0f) cover = h },
              onSelect = select, onCover = activate, canExpand = items.size > 1,
              firstAction = if (index == 0) firstAction else null,
            )
          }
          if (items.size > animatedCount) {
            val tail = leading
            Column(
              Modifier
                .graphicsLayer {
                  val t = progress.value
                  alpha = t
                  translationY = if (t == 1f) 0f else -(tail - 2 * Deck.PLATE_OFFSET) * (1 - t) * density
                }
                .covered(!open),
              verticalArrangement = Arrangement.spacedBy(Deck.GAP.dp),
            ) {
              for (item in items.drop(animatedCount)) {
                val id = itemId(item)
                DeckCard(
                  open, itemIcon(item), itemTitle(item), itemBody(item), itemAction(item),
                  detail?.let { custom -> @Composable { select: () -> Unit -> custom(item, select) } },
                ) { select(id) }
              }
            }
          }
        }
        }
      }
    }
  }
}

/**
 * The opening's release: a fling that ends inside the opening (or starts there) glides to 0 or `stop` in one spring that
 * carries the finger's velocity on, never beyond its end; a fling inside the open deck is the page's own. Whatever happens
 * after, the page is at rest on an end, so nothing runs a second time.
 */
private class DeckFling(
  private val scroll: ScrollState,
  private val stop: () -> Float,
  private val density: Float,
  private val reduced: Boolean,
  private val probe: Boolean,
  private val free: FlingBehavior,
) : FlingBehavior {
  private val decay = splineBasedDecay<Float>(Density(density))

  override suspend fun ScrollScope.performFling(initialVelocity: Float): Float {
    val end = stop()
    val at = scroll.value.toFloat()
    val landing = at + decay.calculateTargetValue(0f, initialVelocity)
    if (end <= 0f || flingIsFree(at / density, landing / density, end / density)) {
      if (probe) Log.i(PROBE, "fling free v=${initialVelocity / density} at=${at / density}")
      return with(free) { performFling(initialVelocity) }
    }
    val target = if (snapTarget(at / density, initialVelocity / density, end / density) > 0f) end else 0f
    if (probe) Log.i(PROBE, "fling snap v=${initialVelocity / density} at=${at / density} landing=${landing / density} to=${target / density}")
    glide(at, target, initialVelocity, reduced)
    return 0f
  }
}

/** One spring from `from` to `to` (px), critically damped, carrying `velocity` (px/s, positive scrolls on) and never leaving that range. */
private suspend fun ScrollScope.glide(from: Float, to: Float, velocity: Float, reduced: Boolean) {
  if (abs(to - from) < 0.5f) return
  if (reduced) {
    scrollBy(to - from)
    return
  }
  val low = minOf(from, to)
  val high = maxOf(from, to)
  var last = from
  animate(from, to, velocity, spring(dampingRatio = 1f, stiffness = Spring.StiffnessMediumLow)) { value, _ ->
    val next = value.coerceIn(low, high)
    scrollBy(next - last)
    last = next
  }
  scrollBy(to - last)
}

/**
 * A card kept out of the accessibility tree while it is covered. Its touches are not taken: the page scrolls through it
 * (a covered card's action has no press, [CardContent]), as React Native's `pointerEvents: none` lets it.
 */
private fun Modifier.covered(covered: Boolean): Modifier = if (!covered) this else this.clearAndSetSemantics {}

/**
 * One animated card. Two fixed rounded bounds meet to show the material at its true corner: the plate's outer box is
 * the card's full height and clips to the corner, the card inside slides up by what the cover leaves and its content slides
 * back down, so nothing scales but the plates' widths (the third edge is the second's).
 */
@Composable @androidx.compose.ui.UiComposable
private fun Plate(
  id: String,
  icon: String,
  title: String,
  body: String,
  action: String,
  summary: (@Composable () -> Unit)?,
  detail: (@Composable (() -> Unit) -> Unit)?,
  index: Int,
  zIndex: Float,
  open: Boolean,
  height: Float,
  cover: Float,
  offset: Float,
  progress: () -> Float,
  density: Float,
  onHeight: (Float) -> Unit,
  onCoverHeight: (Float) -> Unit,
  onSelect: (String) -> Unit,
  onCover: () -> Unit,
  canExpand: Boolean,
  firstAction: FocusRequester?,
) {
  val depth = minOf(index, 2)
  val coverShown = index == 0
  Box(
    Modifier
      .zIndex(zIndex)
      .graphicsLayer {
        val t = progress()
        alpha = if (index > 2 && t == 0f) 0f else 1f
        if (t != 1f) {
          translationY = (restingTop(index, Deck.PLATE_OFFSET) - offset) * (1 - t) * density
          scaleX = 1f - depth * 0.035f * (1 - t)
        }
      }
      .clip(RoundedCornerShape(Deck.RADIUS.dp))
      .then(if (index == 0 || open) Modifier else Modifier.covered(true)),
  ) {
    Box(
      Modifier.graphicsLayer {
        val t = progress()
        if (t != 1f) translationY = -(height - cover) * (1 - t) * density
      },
    ) {
      // The card clips what it holds to its own bounds: the detail slides down inside it as the card slides up, so what lies
      // below the card's lower edge is cut off there and never paints over the card beneath.
      Card(style = CardStyle.solid, radius = Deck.RADIUS.dp, elevation = CardElevation.none, clipped = true,
        modifier = Modifier.onSizeChanged { onHeight(ceil(it.height / density)) }) {
        // What lies under the card in front is not drawn (its fill is translucent). The card is `(height - cover) * (1 - t)` above the
        // plate's top, so the plate's line sits that far down the card's own space.
        Box(
          Modifier.drawWithContent {
            val t = progress()
            val above = coveredTop(index, t, cover, Deck.GAP, Deck.PLATE_OFFSET)
            if (above <= 0f) {
              drawContent()
            } else {
              clipRect(top = (above + (height - cover) * (1 - t)) * density) { this@drawWithContent.drawContent() }
            }
          },
        ) {
          Box(
            Modifier.graphicsLayer {
              val t = progress()
              alpha = detailAt(t)
              if (t != 1f) translationY = (height - cover) * (1 - t) * density
            },
          ) {
            CardContent(open, icon, title, body, action, firstAction, detail) { onSelect(id) }
          }
        }
      }
    }
    if (!open) {
      Box(
        Modifier
          .align(Alignment.TopStart).fillMaxWidth()
          .graphicsLayer { alpha = 1f - detailAt(progress()) }
          .drawWithContent {
            val above = coveredTop(index, progress(), cover, Deck.GAP, Deck.PLATE_OFFSET)
            if (above <= 0f) drawContent() else clipRect(top = above * density) { this@drawWithContent.drawContent() }
          }
          .then(
            if (coverShown) Modifier
              .onSizeChanged { onCoverHeight(ceil(it.height / density)) }
              .clickable(role = Role.Button, onClick = onCover)
              .semantics {
                contentDescription = listOf(title, body).filter { it.isNotEmpty() }.joinToString(". ")
                if (canExpand) stateDescription = "collapsed"
              }
            else Modifier.clearAndSetSemantics {},
          ),
      ) { Cover(icon, title, body, summary) }
    }
  }
}

/** A card of the rest of the deck (those past the animated ones): its content, when the deck is open. */
@Composable @androidx.compose.ui.UiComposable
private fun DeckCard(
  open: Boolean, icon: String, title: String, body: String, action: String,
  detail: (@Composable (() -> Unit) -> Unit)?, select: () -> Unit,
) {
  Card(style = CardStyle.solid, radius = Deck.RADIUS.dp, elevation = CardElevation.none) {
    CardContent(open, icon, title, body, action, null, detail, select)
  }
}

/** The front of a covered card: its glyph, and its title and body on one line each. */
@Composable @androidx.compose.ui.UiComposable
private fun Cover(icon: String, title: String, body: String, custom: (@Composable () -> Unit)?) {
  Row(
    Modifier.fillMaxWidth().heightIn(min = Deck.MIN_COVER.dp).padding(horizontal = 16.dp, vertical = 10.dp),
    verticalAlignment = Alignment.CenterVertically,
    horizontalArrangement = Arrangement.spacedBy(12.dp),
  ) {
    if (custom != null) {
      custom()
    } else {
      Ornament(icon)
      Column(Modifier.weight(1f)) {
        Text(title, font = Font.title3Semibold, lines = 1)
        Text(body, font = Font.title3Regular, foreground = Colors.muted, lines = 1)
      }
    }
  }
}

/** What an open card holds: the app's own detail, or its title (a heading) and glyph, its body, and the action. */
@Composable @androidx.compose.ui.UiComposable
private fun CardContent(
  open: Boolean, icon: String, title: String, body: String, action: String, focus: FocusRequester?,
  custom: (@Composable (() -> Unit) -> Unit)?, select: () -> Unit,
) {
  // The action of a covered card has no press: the touch goes through to the page.
  val press: () -> Unit = if (open) select else ({})
  Column(Modifier.padding(20.dp).covered(!open).then(if (focus != null) Modifier.focusRequester(focus).focusGroup() else Modifier), verticalArrangement = Arrangement.spacedBy(16.dp)) {
    if (custom != null) {
      custom(press)
    } else {
      Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Text(title, font = Font.title3Semibold, modifier = Modifier.weight(1f).semantics { markHeading() })
        Ornament(icon)
      }
      Text(body, font = Font.title3Regular)
      Button(
        action, onPress = if (open) select else null, size = ButtonSize.lg, style = ButtonStyle.outline, tint = Tone.neutral,
        modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
      )
    }
  }
}

/** A card's glyph: decoration, out of the accessibility tree. */
@Composable @androidx.compose.ui.UiComposable
private fun Ornament(icon: String) {
  if (icon.isEmpty()) return
  Box(Modifier.clearAndSetSemantics {}) { Text(icon, font = Font.caption1Regular, textAlign = TextAlignment.center) }
}
