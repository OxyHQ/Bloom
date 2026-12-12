// The AI chat's turns (`src/ai-chat/AiChatMessages.tsx`): what the person wrote on a neutral surface, the
// agent's reply as plain blocks, and the lines they are made of. They are not the messenger's bubbles
// (`MessageBubble` is the primary colour with a tail): the question sits on the next surface up from the
// page, pushed right with a 6 dp bleed past the column and hugging its text up to half the column.
package so.oxy.bloom.ui

import androidx.compose.foundation.border
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay

/** `AiChatMessageLine.tint`: a reply's own line (`primary`) or the interface talking, a status or a step (`secondary`). */
enum class AiChatLineTone { primary, secondary }

/** `.cardRadius` of the family (`rounded-2xl`): the bubble's corner. */
private val BubbleCorner = 16.dp

/** Each block of a reply starts this long after the one before it (`STAGGER_MS`). */
private const val StaggerMillis = 180

/** `MESSAGE_VARIANTS`' own fade, `easeOut`. */
private val FadeEase = CubicBezierEasing(0f, 0f, 0.58f, 1f)

/** `LINE_VARIANTS`' rise, `cubic-bezier(0.25, 0.1, 0.25, 1)`. */
private val LineEase = CubicBezierEasing(0.25f, 0.1f, 0.25f, 1f)

/**
 * The slots of a turn's blocks: each line takes the next one as it first composes, and starts
 * [StaggerMillis] after the one before it. A turn that is not [animate]d mounts settled.
 */
private class RevealSlots(val animate: Boolean) {
  var next = 0
}

private val LocalReveal = staticCompositionLocalOf { RevealSlots(animate = false) }

/** A container fading in over 400 ms (the turn's own opacity). */
@Composable @androidx.compose.ui.UiComposable
private fun RevealFade(animate: Boolean, modifier: Modifier, content: @Composable () -> Unit) {
  val progress = remember { Animatable(if (animate) 0f else 1f) }
  LaunchedEffect(Unit) { if (animate) progress.animateTo(1f, tween(400, easing = FadeEase)) }
  Box(modifier.graphicsLayer { alpha = progress.value }) { content() }
}

/** One block of a turn rising 6 dp into place from its slot's delay, over 500 ms. */
@Composable @androidx.compose.ui.UiComposable
private fun RevealLine(modifier: Modifier, content: @Composable () -> Unit) {
  val reveal = LocalReveal.current
  val slot = remember { reveal.next++ }
  val progress = remember { Animatable(if (reveal.animate) 0f else 1f) }
  LaunchedEffect(Unit) {
    if (reveal.animate) {
      delay((slot * StaggerMillis).toLong())
      progress.animateTo(1f, tween(500, easing = LineEase))
    }
  }
  val rise = with(androidx.compose.ui.platform.LocalDensity.current) { 6.dp.toPx() }
  Box(modifier.graphicsLayer {
    alpha = progress.value
    translationY = rise * (1f - progress.value)
  }) { content() }
}

/** `AiChatMessageLine("…")`, `AiChatMessageLine(Image(…))`: a paragraph of the turn, or any view as a block of it. */
@Composable @androidx.compose.ui.UiComposable
fun AiChatMessageLine(
  text: String? = null,
  tone: AiChatLineTone = AiChatLineTone.primary,
  selectable: Boolean = true,
  modifier: Modifier = Modifier,
  content: (@Composable () -> Unit)? = null,
) {
  RevealLine(modifier.fillMaxWidth()) {
    if (text != null) {
      val paragraph: @Composable () -> Unit = {
        Text(text, font = Font.bodyRegular, foreground = if (tone == AiChatLineTone.secondary) Colors.muted else Colors.foreground)
      }
      if (selectable) SelectionContainer { paragraph() } else paragraph()
    }
    content?.invoke()
  }
}

/**
 * `AiChatUserMessage(AiChatMessageLine("…"))`: what the person wrote, on the surface one step above the
 * page (the question's own fill, a 1 dp card shadow) and 16 dp round, 12 by 11 dp inside. It is pushed to
 * the end with a 6 dp bleed past the column and takes half the column plus the bleed at most. [actions]
 * are the buttons under it, 8 dp below and at the end, 6 dp apart. With [animate] the turn fades in over
 * 400 ms while its lines rise 180 ms apart.
 */
@Composable @androidx.compose.ui.UiComposable
fun AiChatUserMessage(
  animate: Boolean = true,
  actions: (@Composable () -> Unit)? = null,
  modifier: Modifier = Modifier,
  content: @Composable () -> Unit,
) {
  val fill = surfaceFillOn(LocalBacking.current ?: Colors.surface)
  val shape = RoundedCornerShape(BubbleCorner)
  // Half the column and a little over (the offset's 6): a layout modifier, not a subcomposition per message.
  Column(modifier.fillMaxWidth(), horizontalAlignment = Alignment.End) {
    RevealFade(animate, Modifier.offset(x = 6.dp).widthFraction(0.5f, extra = 6.dp)) {
      Box(
        Modifier
          .background(fill, shape)
          .border(Dp.Hairline, Colors.border, shape)
          .padding(horizontal = 12.dp, vertical = 11.dp),
      ) {
        CompositionLocalProvider(LocalReveal provides remember(animate) { RevealSlots(animate) }) {
          Column { content() }
        }
      }
    }
    if (actions != null) {
      RevealFade(animate, Modifier.padding(top = 8.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) { actions() }
      }
    }
  }
}

/**
 * `AiChatAssistantMessage(AiChatMessageLine("…"))`: the agent's reply, the full width and its blocks 8 dp
 * apart, in the page's own text (no surface). [feedback] is the row under it (the app's like, dislike and
 * copy), at the start; it rises as the last block. With [animate] the reply fades in over 400 ms while its
 * blocks rise 180 ms apart.
 */
@Composable @androidx.compose.ui.UiComposable
fun AiChatAssistantMessage(
  animate: Boolean = true,
  feedback: (@Composable () -> Unit)? = null,
  modifier: Modifier = Modifier,
  content: @Composable () -> Unit,
) {
  RevealFade(animate, modifier.fillMaxWidth()) {
    CompositionLocalProvider(LocalReveal provides remember(animate) { RevealSlots(animate) }) {
      Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        content()
        if (feedback != null) {
          RevealLine(Modifier.fillMaxWidth()) { feedback() }
        }
      }
    }
  }
}
