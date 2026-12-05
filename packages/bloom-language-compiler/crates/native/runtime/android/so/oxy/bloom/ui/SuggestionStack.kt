package so.oxy.bloom.ui

import android.animation.ValueAnimator
import androidx.compose.animation.core.tween
import androidx.compose.foundation.clickable
import androidx.compose.foundation.focusGroup
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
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
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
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
import kotlinx.coroutines.launch
import kotlin.math.ceil
import kotlin.math.roundToInt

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
 * cards of which only the first two edges show; the first scroll unfolds them as the page moves (the opening is
 * snapped to its two ends until the deck is open), then the page scrolls through the open cards. A press on the
 * cover opens it (the only card is selected at once), each open card has its action, [onSelect] hears the card's id,
 * and [onReadingChange] hears whether the first card has scrolled away. A covered card is out of the touch and
 * the accessibility tree; the opened deck moves the focus to the first action. Reduced motion steps the opening. The app's own parts replace the
 * defaults: [heading] the greeting, [summary] a card's cover, [detail] an open card (with its action to call, which
 * selects it); the folded deck is centred between the bar and the footer while the keyboard is up.
 */
@Composable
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
  heading: (@Composable () -> Unit)? = null,
  summary: (@Composable (T) -> Unit)? = null,
  detail: (@Composable (T, () -> Unit) -> Unit)? = null,
  modifier: Modifier = Modifier,
) {
  val density = LocalDensity.current.density
  val reduced = !ValueAnimator.areAnimatorsEnabled()
  val scope = rememberCoroutineScope()
  val scroll = rememberScrollState()
  val select by rememberUpdatedState(onSelect)
  val reading by rememberUpdatedState(onReadingChange)
  var viewport by remember { mutableStateOf(0f) }
  var headingHeight by remember { mutableStateOf(70f) }
  var cover by remember { mutableStateOf(Deck.MIN_COVER) }
  val heights = remember { mutableStateMapOf<String, Float>() }
  var browsing by remember { mutableStateOf(false) }
  var focusAction by remember { mutableStateOf(false) }
  var requested by remember { mutableStateOf(false) }
  val firstAction = remember { FocusRequester() }

  val clearance = LocalChromeInsets.current.top.value + 16f
  val top = maxOf(
    16f,
    minOf((viewport * 0.39f).roundToInt().toFloat(), viewport - headingHeight - Deck.HEADING_GAP - cover - 2 * Deck.PLATE_OFFSET),
  )
  val firstId = items.firstOrNull()?.let(itemId)
  val coverTop = top + headingHeight + Deck.HEADING_GAP
  val motion = stackMotion(coverTop, clearance, heights[firstId ?: ""] ?: Deck.ESTIMATED_CARD_HEIGHT, cover)
  val offset by remember { derivedStateOf { maxOf(0f, scroll.value / density) } }
  val progress = remember(motion.unfold, reduced) { derivedStateOf { unfoldAt(minOf(motion.stop, offset), motion.unfold, reduced) } }
  val phase by remember(motion.stop) { derivedStateOf { deckPhase(minOf(motion.stop, offset), motion.stop, progress.value) } }
  val open = phase >= 2

  LaunchedEffect(phase) {
    if (phase == 0) {
      browsing = false
      focusAction = false
      requested = false
    } else if (phase == 3 && requested) {
      requested = false
      browsing = true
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
  // Until the deck is open the scroll rests on its two ends, as RN's `snapToOffsets` does.
  LaunchedEffect(browsing, items.size, motion.stop) {
    if (items.size < 2) return@LaunchedEffect
    snapshotFlow { scroll.isScrollInProgress }.collect { moving ->
      if (!moving && !browsing) {
        val at = scroll.value / density
        if (at > 0f && at < motion.stop) {
          val target = if (at * 2 >= motion.stop) motion.stop else 0f
          if (reduced) scroll.scrollTo((target * density).roundToInt()) else scroll.animateScrollTo((target * density).roundToInt(), tween(220))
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
        val to = (motion.stop * density).roundToInt()
        if (reduced) scroll.scrollTo(to) else scroll.animateScrollTo(to, tween(320))
      }
    }
  }

  val animatedCount = minOf(items.size, maxOf(3, ceil(viewport / cover).toInt() + 1))
  val fixed = viewport > 0f && items.size > 1 && !browsing
  Box(
    modifier
      .onSizeChanged { viewport = it.height / density }
      .pointerInput(open) {
        // A touch on the open deck frees the scroll: the page then runs through all the cards.
        awaitEachGesture {
          awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
          if (open) browsing = true
        }
      }
      .verticalScroll(scroll, enabled = items.isNotEmpty()),
  ) {
    Box(
      Modifier.fillMaxWidth().then(if (fixed) Modifier.height((viewport + motion.stop).dp).clipToBounds() else Modifier),
      contentAlignment = Alignment.TopCenter,
    ) {
      Column(
        Modifier
          .widthIn(max = 620.dp).fillMaxWidth()
          .heightIn(min = (if (items.isNotEmpty()) viewport + motion.stop else viewport).dp)
          .padding(start = 16.dp, end = 16.dp, top = top.dp, bottom = 20.dp),
      ) {
        // The deck sits where the keyboard leaves room for it: the folded deck is centred between the bar and the footer.
        val imeBar = WindowInsets.ime
        val navigation = WindowInsets.navigationBars
        val footer = LocalChromeInsets.current.bottom.value
        val deckHeight = headingHeight + (if (items.isNotEmpty()) Deck.HEADING_GAP + cover + 2 * Deck.PLATE_OFFSET else 0f)
        var imeTallest by remember { mutableStateOf(1f) }
        Column(
          Modifier.graphicsLayer {
            val covered = imeBar.getBottom(this).toFloat() / density
            if (covered > imeTallest) imeTallest = covered
            translationY = keyboardDeckOffset(
              top, viewport, clearance, footer, deckHeight, navigation.getBottom(this).toFloat() / density,
              covered, (covered / imeTallest).coerceIn(0f, 1f), progress.value,
            ) * density
          },
        ) {
        // The heading follows the same scroll from the first point and is gone by the time the cards are under the bar.
        Column(
          Modifier
            .fillMaxWidth()
            .padding(bottom = Deck.HEADING_GAP.dp)
            .onSizeChanged { headingHeight = ceil(it.height / density) }
            .graphicsLayer { alpha = ((top - offset - (clearance - 16f)) / 24f).coerceIn(0f, 1f) },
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
 * A card kept out of the accessibility tree while it is covered. Its touches are not taken: the page scrolls through it
 * (a covered card's action has no press, [CardContent]), as React Native's `pointerEvents: none` lets it.
 */
private fun Modifier.covered(covered: Boolean): Modifier = if (!covered) this else this.clearAndSetSemantics {}

/**
 * One animated card. Two fixed rounded bounds meet to show the material at its true corner: the plate's outer box is
 * the card's full height and clips to the corner, the card inside slides up by what the cover leaves and its content slides
 * back down, so nothing scales but the plates' widths (the third edge is the second's).
 */
@Composable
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
      Card(style = CardStyle.solid, radius = Deck.RADIUS.dp, elevation = CardElevation.none,
        modifier = Modifier.onSizeChanged { onHeight(ceil(it.height / density)) }) {
        Box(
          Modifier.graphicsLayer {
            val t = progress()
            alpha = ((t - 0.42f) / 0.53f).coerceIn(0f, 1f)
            if (t != 1f) translationY = (height - cover) * (1 - t) * density
          },
        ) {
          CardContent(open, icon, title, body, action, firstAction, detail) { onSelect(id) }
        }
      }
    }
    if (!open) {
      Box(
        Modifier
          .align(Alignment.TopStart).fillMaxWidth()
          .graphicsLayer { alpha = ((0.5f - progress()) / 0.46f).coerceIn(0f, 1f) }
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
@Composable
private fun DeckCard(
  open: Boolean, icon: String, title: String, body: String, action: String,
  detail: (@Composable (() -> Unit) -> Unit)?, select: () -> Unit,
) {
  Card(style = CardStyle.solid, radius = Deck.RADIUS.dp, elevation = CardElevation.none) {
    CardContent(open, icon, title, body, action, null, detail, select)
  }
}

/** The front of a covered card: its glyph, and its title and body on one line each. */
@Composable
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
@Composable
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
        action, onPress = if (open) select else null, size = ControlSize.lg, style = ButtonStyle.outline, tint = Tone.neutral,
        modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
      )
    }
  }
}

/** A card's glyph: decoration, out of the accessibility tree. */
@Composable
private fun Ornament(icon: String) {
  if (icon.isEmpty()) return
  Box(Modifier.clearAndSetSemantics {}) { Text(icon, font = Font.caption1Regular, textAlign = TextAlignment.center) }
}
