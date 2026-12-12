// The chat's own nodes: `MessageBubble` (a message from one side of the transcript) and `TypingBubble`
// (someone is typing), in the page's own colours. A string is the bubble's text, in which a web address
// is a link; a view is its rich content.
package so.oxy.bloom.ui

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.keyframes
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp

/** The side of the transcript a message sits on. */
enum class MessageTone { incoming, outgoing }

/** Where a bubble sits in its sender's run: the cut corner is the last one's, which the tail would hang from. */
enum class MessagePosition { single, first, middle, last }

private val web = Regex("""https?://[^\s<>"')\]]+[^\s<>"')\].,;:!?]""")

/** `text` as runs, each web address a link. */
internal fun linked(text: String, open: (String) -> Unit): List<TextRun> {
  val out = mutableListOf<TextRun>()
  var at = 0
  for (match in web.findAll(text)) {
    if (match.range.first > at) out.add(TextRun(text.substring(at, match.range.first)))
    val url = match.value
    out.add(TextRun(url, underline = true, onPress = { open(url) }))
    at = match.range.last + 1
  }
  if (at < text.length) out.add(TextRun(text.substring(at)))
  return out
}

/** The corner of a bubble that is not the one the tail would hang from (`BUBBLE_RADIUS`), and the cut one. */
private val BubbleBig = 18.dp
private val BubbleCut = 4.dp
private val BubblePadX = 12.dp
private val BubblePadY = 8.dp

/**
 * A bubble: the text and the content in its padding ([MessageMediaFit.inset], the content's photos concentric with the corners), or the
 * content first and bled to the edge, the bubble clipping it to its radius, with the text under it in the padding
 * ([MessageMediaFit.bleed]); with [bare] the content has no bubble.
 */
@Composable @androidx.compose.ui.UiComposable
private fun Bubble(
  direction: MessageTone,
  position: MessagePosition,
  modifier: Modifier,
  fit: MessageMediaFit,
  text: (@Composable () -> Unit)?,
  content: (@Composable () -> Unit)?,
) {
  val outgoing = direction == MessageTone.outgoing
  val fill = if (outgoing) Colors.primary else Colors.mutedFill
  val ink = if (outgoing) Colors.onPrimary else Colors.foreground
  val tailed = position == MessagePosition.single || position == MessagePosition.last
  val shape = RoundedCornerShape(
    topStart = BubbleBig,
    topEnd = BubbleBig,
    bottomStart = if (tailed && !outgoing) BubbleCut else BubbleBig,
    bottomEnd = if (tailed && outgoing) BubbleCut else BubbleBig,
  )
  // `bare` holds for content alone: with text beside it the text needs its surface, so the content bleeds.
  val bare = fit == MessageMediaFit.bare && text == null
  val bleed = fit == MessageMediaFit.bleed || (fit == MessageMediaFit.bare && text != null)
  // The bubble takes four fifths of the row at most: a layout modifier, not a subcomposition per message.
  Row(modifier.fillMaxWidth(), horizontalArrangement = if (outgoing) Arrangement.End else Arrangement.Start) {
    if (bare) {
      Box(Modifier.widthFraction(0.8f)) { CompositionLocalProvider(LocalForeground provides ink) { content?.invoke() } }
    } else if (bleed) {
      Column(Modifier.widthFraction(0.8f).clip(shape).background(fill)) {
        // The bubble clips the media: its own corners are square.
        CompositionLocalProvider(LocalMediaRadius provides 0.dp, LocalForeground provides ink) { content?.invoke() }
        if (text != null) {
          Box(Modifier.padding(horizontal = BubblePadX, vertical = BubblePadY)) { CompositionLocalProvider(LocalForeground provides ink) { text() } }
        }
      }
    } else {
      Column(
        Modifier.widthFraction(0.8f).clip(shape).background(fill).padding(horizontal = BubblePadX, vertical = BubblePadY),
        verticalArrangement = Arrangement.spacedBy(2.dp),
      ) {
        // Inside the padding, the photo's corner is the bubble's less the nearest edge: concentric with it.
        CompositionLocalProvider(LocalMediaRadius provides concentric(BubbleBig, minOf(BubblePadX, BubblePadY)), LocalForeground provides ink) {
          text?.invoke()
          content?.invoke()
        }
      }
    }
  }
}

/**
 * `MessageBubble(.incoming, "hello")`, `MessageBubble(.outgoing, Image(…))`,
 * `MessageBubble(.outgoing, ImageMessage(photos), "Look").mediaFit(.bleed)`: a message from one side, in a
 * bubble that takes four fifths of the width at most. A string is its text (a web address in it a link);
 * a view is its content. `.mediaFit` says where the content sits: [MessageMediaFit.inset] (the default) in the
 * bubble's padding after the text, [MessageMediaFit.bleed] above the text and to the bubble's edge, [MessageMediaFit.bare]
 * with no bubble when it is all the message says.
 */
@Composable @androidx.compose.ui.UiComposable
fun MessageBubble(
  direction: MessageTone,
  text: String? = null,
  groupPosition: MessagePosition = MessagePosition.single,
  mediaFit: MessageMediaFit = MessageMediaFit.inset,
  modifier: Modifier = Modifier,
  content: (@Composable () -> Unit)? = null,
) {
  val uri = androidx.compose.ui.platform.LocalUriHandler.current
  val open: (String) -> Unit = { url -> runCatching { uri.openUri(url) }; Unit }
  Bubble(direction, groupPosition, modifier, mediaFit, text?.let { { Text(linked(it, open), font = Font.body) } }, content)
}

/** `TypingBubble()`: someone is typing, three dots rising one after the other; announced as [label]. */
@Composable @androidx.compose.ui.UiComposable
fun TypingBubble(label: String = "Typing", modifier: Modifier = Modifier) {
  val transition = rememberInfiniteTransition(label = "typing")
  val shape = RoundedCornerShape(topStart = 18.dp, topEnd = 18.dp, bottomStart = 4.dp, bottomEnd = 18.dp)
  Row(
    modifier
      .semantics { contentDescription = label }
      .clip(shape)
      .background(Colors.mutedFill)
      .padding(horizontal = 14.dp, vertical = 14.dp),
    horizontalArrangement = Arrangement.spacedBy(4.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    for (dot in 0 until 3) {
      val level = transition.animateFloat(
        initialValue = 0.35f,
        targetValue = 0.35f,
        animationSpec = infiniteRepeatable(
          keyframes {
            durationMillis = 1200
            0.35f at (dot * 150)
            1f at (dot * 150 + 300) using LinearEasing
            0.35f at (dot * 150 + 600) using LinearEasing
          },
          RepeatMode.Restart,
        ),
        label = "typing-dot",
      )
      Box(Modifier.size(8.dp).graphicsLayer { alpha = level.value }.clip(CircleShape).background(Colors.muted))
    }
  }
}

/**
 * `ChatEmptyState({ title, description, illustration, notice, action })`: what a conversation with
 * nothing in it shows, an [EmptyState] with the notice's pill as its content and the action under it.
 * The notice has no default: a claim about an app's transport is the app's to make. The title
 * defaults to "No messages yet".
 */
@Composable @androidx.compose.ui.UiComposable
fun ChatEmptyState(
  title: String = "No messages yet",
  description: String? = null,
  notice: String? = null,
  illustration: (@Composable () -> Unit)? = null,
  action: (@Composable () -> Unit)? = null,
  modifier: Modifier = Modifier,
) {
  EmptyState(
    title = title,
    description = description,
    illustration = illustration,
    action = action,
    modifier = modifier,
    content = if (notice == null) null else {
      {
        Box(
          Modifier
            .widthIn(max = 340.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(Colors.mutedFill)
            .padding(horizontal = 12.dp, vertical = 6.dp),
        ) {
          Text(notice, font = Font.caption1, foreground = Colors.muted)
        }
      }
    },
  )
}
