// Bloom's `EmptyState` for the kotlin-compose backend (ADR 0003), drawn as Bloom's React Native
// `EmptyState` (`src/empty-state/EmptyState.tsx`) draws it on Android: its two rungs
// (`EMPTY_STATE_GEOMETRY`), its paint read off the surface it sits on (`resolveEmptyStatePaint`).
@file:Suppress("EnumEntryName")

package so.oxy.bloom.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/** `.media()` of an empty state (spec `emptyStateMedia`): the bare glyph, or `IconCircle`'s disc. */
enum class EmptyStateMedia { glyph, circle }

/** `.style()` of an empty state (spec `emptyStateStyle`): the screen rung, or the panel rung. */
enum class EmptyStateStyle { comfortable, compact }

/**
 * An empty state's action or suggestion, read from a `Button(…)`: its label (also its name), the
 * glyph before it, its press, whether it is disabled or loading, the name assistive technology reads
 * instead of the label, and its `.id()` (a suggestion's key).
 */
class EmptyStateAction(
  val label: String,
  val onPress: (() -> Unit)? = null,
  val icon: IconData? = null,
  val disabled: Boolean = false,
  val loading: Boolean = false,
  val accessibilityLabel: String? = null,
  val id: Any? = null,
)

/**
 * `.padding(…)` written on a node that pads itself (an `EmptyState`), before any background, border
 * or frame: the node's own padding, edge by edge, as React Native's `style` replaces the component's
 * own (`EmptyState(…).padding(.vertical, 36)` is 36 above and below, not 48 + 36). A side it does not
 * name is `null`: the node's own there. Read with the overloads `Modifier.bloomPadding` takes.
 */
class OwnPadding private constructor(val start: Dp?, val top: Dp?, val end: Dp?, val bottom: Dp?) {
  constructor() : this(null, null, null, null)

  fun padding(edge: Edge, value: Dp): OwnPadding = when (edge) {
    Edge.all -> OwnPadding(value, value, value, value)
    Edge.horizontal -> OwnPadding(value, top, value, bottom)
    Edge.vertical -> OwnPadding(start, value, end, value)
    Edge.top -> OwnPadding(start, value, end, bottom)
    Edge.bottom -> OwnPadding(start, top, end, value)
    Edge.leading -> OwnPadding(value, top, end, bottom)
    Edge.trailing -> OwnPadding(start, top, value, bottom)
  }

  fun padding(value: Dp): OwnPadding = padding(Edge.all, value)

  fun padding(edge: Edge, value: Double): OwnPadding = padding(edge, value.dp)

  fun padding(value: Double): OwnPadding = padding(value.dp)

  fun padding(edge: Edge, value: Long): OwnPadding = padding(edge, value.toInt().dp)

  fun padding(value: Long): OwnPadding = padding(value.toInt().dp)
}

/** One rung of `EMPTY_STATE_GEOMETRY` (`src/empty-state/constants.ts`). */
private class EmptyStateGeometry(
  val glyph: Dp,
  /** `IconCircle`'s disc (`lg` 52, `xl` 64) and its glyph (`iconSide`: 24, 28). */
  val circle: Dp,
  val circleGlyph: Dp,
  val paddingVertical: Dp,
  val gap: Dp,
  val textGap: Dp,
  val maxWidth: Dp,
  val title: TextStyle,
  val description: TextStyle,
)

private val COMFORTABLE = EmptyStateGeometry(
  32.dp, 64.dp, 28.dp, 48.dp, 16.dp, 6.dp, 360.dp, Font.headlineSemibold, Font.bodyRegular,
)
private val COMPACT = EmptyStateGeometry(
  24.dp, 52.dp, 24.dp, 24.dp, 12.dp, 4.dp, 280.dp, Font.bodyMedium, Font.body2Regular,
)

/** Between the actions, and between the suggestions, in both directions (`EMPTY_STATE_ACTION_GAP`). */
private val ACTION_GAP = 8.dp

/** WCAG's bars (`AA_TEXT_STRONG`, `AA_GRAPHICAL`): the description's and the glyph's. */
private const val AA_TEXT_STRONG = 7.0
private const val AA_GRAPHICAL = 3.0

/**
 * `EmptyState("No relations yet") { … }`: nothing to show, said once (`src/empty-state/EmptyState.tsx`).
 * A column, centred, 48 above and below with 16 between its parts (the `compact` style: 24 and 12;
 * `.padding` written on it sets its own padding instead, [OwnPadding]):
 *
 * - the mark: `.illustration(v)` drawn as it is, else `.icon(g)`, bare in the graphical rung (the
 *   theme's text over the surface at 3:1, `textGraphical`) or, with `.media(.circle)`, on
 *   `IconCircle`'s tinted disc (the brand's subtle fill, the glyph in the brand);
 * - the title (`headline-semibold`, the theme's text, a heading) and `.description()` (`body-regular`,
 *   the text over the surface at 7:1), centred, no wider than 360 (280);
 * - `.suggestions(Button(…), …)`: outlined neutral chips, centred and wrapping;
 * - its content, the full width;
 * - `.action(Button(…))` and `.secondaryAction(Button(…))`: the solid brand button and the outlined
 *   neutral one, centred and wrapping;
 * - `.caption(v)`, centred under them.
 *
 * The whole block is one named group: its title and description, unless `.label()` names it.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun EmptyState(
  title: String? = null,
  icon: IconData? = null,
  description: String? = null,
  media: EmptyStateMedia = EmptyStateMedia.glyph,
  style: EmptyStateStyle = EmptyStateStyle.comfortable,
  action: EmptyStateAction? = null,
  secondaryAction: EmptyStateAction? = null,
  illustration: (@Composable () -> Unit)? = null,
  suggestions: List<EmptyStateAction>? = null,
  suggestionsLabel: String? = null,
  caption: (@Composable () -> Unit)? = null,
  label: String? = null,
  ownPadding: OwnPadding? = null,
  modifier: Modifier = Modifier,
  content: (@Composable () -> Unit)? = null,
) {
  val compact = style == EmptyStateStyle.compact
  val g = if (compact) COMPACT else COMFORTABLE
  // The paint is read off the surface the block sits on (`surfaceTextOn`), never a ramp stop.
  val surface = Colors.surfaceFill
  val text = Colors.foreground
  val (secondary, graphical) = remember(surface, text) {
    val s = Rgba.of(surface)
    val t = Rgba.of(text)
    quietText(s, t, AA_TEXT_STRONG).color to quietText(s, t, AA_GRAPHICAL).color
  }
  val name = label ?: listOfNotNull(title, description).filter { it.isNotEmpty() }.joinToString(". ").ifEmpty { null }
  Column(
    modifier
      .fillMaxWidth()
      .semantics { if (name != null) contentDescription = name }
      // Its own padding (`.padding` written on it replaces it, a side at a time), on React
      // Native's pixel grid as any written padding is.
      .gridPadding(
        ownPadding?.start ?: 0.dp,
        ownPadding?.top ?: g.paddingVertical,
        ownPadding?.end ?: 0.dp,
        ownPadding?.bottom ?: g.paddingVertical,
      ),
    verticalArrangement = Arrangement.spacedBy(g.gap, Alignment.CenterVertically),
    horizontalAlignment = Alignment.CenterHorizontally,
  ) {
    when {
      illustration != null -> Box(contentAlignment = Alignment.Center) { illustration() }
      icon != null && media == EmptyStateMedia.circle -> Box(
        Modifier.size(g.circle).clip(CircleShape).background(BloomTheme.palette.primarySubtle),
        contentAlignment = Alignment.Center,
      ) {
        Icon(icon, IconSize.lg, Colors.primary, Modifier.size(g.circleGlyph))
      }
      // Hidden from assistive technology: the glyph repeats what the title says.
      icon != null -> Box(Modifier.clearAndSetSemantics {}, contentAlignment = Alignment.Center) {
        Icon(icon, IconSize._2xl, graphical, Modifier.size(g.glyph))
      }
    }
    if (title != null || description != null) {
      Column(
        Modifier.widthIn(max = g.maxWidth),
        verticalArrangement = Arrangement.spacedBy(g.textGap),
        horizontalAlignment = Alignment.CenterHorizontally,
      ) {
        if (title != null) {
          Text(title, font = g.title, foreground = text, textAlign = TextAlignment.center, modifier = Modifier.semantics { heading() })
        }
        if (description != null) {
          Text(description, font = g.description, foreground = secondary, textAlign = TextAlignment.center)
        }
      }
    }
    if (!suggestions.isNullOrEmpty()) {
      FlowRow(
        Modifier.semantics { contentDescription = suggestionsLabel ?: "Suggestions" },
        horizontalArrangement = Arrangement.spacedBy(ACTION_GAP, Alignment.CenterHorizontally),
        verticalArrangement = Arrangement.spacedBy(ACTION_GAP),
        itemVerticalAlignment = Alignment.CenterVertically,
      ) {
        for (suggestion in suggestions) {
          key(suggestion.id ?: suggestion.label) {
            Chip(
              text = suggestion.label,
              leadingIcon = suggestion.icon,
              style = ChipStyle.outline,
              tint = Tone.neutral,
              size = if (compact) ChipSize.sm else ChipSize.md,
              onPress = suggestion.onPress ?: {},
            )
          }
        }
      }
    }
    if (content != null) {
      Box(Modifier.fillMaxWidth()) { content() }
    }
    if (action != null || secondaryAction != null) {
      FlowRow(
        horizontalArrangement = Arrangement.spacedBy(ACTION_GAP, Alignment.CenterHorizontally),
        verticalArrangement = Arrangement.spacedBy(ACTION_GAP),
        itemVerticalAlignment = Alignment.CenterVertically,
      ) {
        if (action != null) EmptyStateButton(action, primary = true, compact = compact)
        if (secondaryAction != null) EmptyStateButton(secondaryAction, primary = false, compact = compact)
      }
    }
    if (caption != null) {
      Box(contentAlignment = Alignment.Center) { caption() }
    }
  }
}

/**
 * An empty state's action as Bloom's `Button`: the primary solid in the brand, the secondary
 * outlined and neutral; `sm` in the compact style, else `md`. A loading one keeps its width under
 * the spinner and ignores presses; a disabled one is dimmed and takes none.
 */
@Composable
private fun EmptyStateButton(action: EmptyStateAction, primary: Boolean, compact: Boolean) {
  val inert = action.disabled || action.loading
  Button(
    content = {
      Box(contentAlignment = Alignment.Center) {
        Row(
          Modifier.alpha(if (action.loading) 0f else 1f),
          horizontalArrangement = Arrangement.spacedBy(2.dp),
          verticalAlignment = Alignment.CenterVertically,
        ) {
          if (action.icon != null) Icon(action.icon, IconSize.md, currentForeground, Modifier.size(if (compact) 18.dp else 20.dp))
          Text(action.label, font = Font.bodyMedium, lines = 1L)
        }
        if (action.loading) ProgressView(ControlSize.sm)
      }
    },
    onPress = { if (!inert) action.onPress?.invoke() },
    size = if (compact) ControlSize.sm else ControlSize.md,
    style = if (primary) ButtonStyle.solid else ButtonStyle.outline,
    tint = if (primary) Tone.accent else Tone.neutral,
    modifier = Modifier
      .bloomDisabled(action.disabled)
      .semantics(mergeDescendants = true) { contentDescription = action.accessibilityLabel ?: action.label },
  )
}
