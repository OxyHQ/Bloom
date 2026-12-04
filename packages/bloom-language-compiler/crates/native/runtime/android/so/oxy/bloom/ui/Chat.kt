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
import androidx.compose.foundation.layout.BoxWithConstraints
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
import androidx.compose.ui.draw.alpha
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

@Composable
private fun Bubble(direction: MessageTone, position: MessagePosition, modifier: Modifier, content: @Composable () -> Unit) {
  val outgoing = direction == MessageTone.outgoing
  val fill = if (outgoing) Colors.primary else Colors.mutedFill
  val ink = if (outgoing) Colors.onPrimary else Colors.foreground
  val big = 18.dp
  val cut = 4.dp
  val tailed = position == MessagePosition.single || position == MessagePosition.last
  val shape = RoundedCornerShape(
    topStart = big,
    topEnd = big,
    bottomStart = if (tailed && !outgoing) cut else big,
    bottomEnd = if (tailed && outgoing) cut else big,
  )
  BoxWithConstraints(modifier.fillMaxWidth()) {
    val limit = maxWidth * 0.8f
    Row(Modifier.fillMaxWidth(), horizontalArrangement = if (outgoing) Arrangement.End else Arrangement.Start) {
      Box(
        Modifier.widthIn(max = limit).clip(shape).background(fill).padding(horizontal = 12.dp, vertical = 8.dp),
      ) {
        CompositionLocalProvider(LocalForeground provides ink) { content() }
      }
    }
  }
}

/**
 * `MessageBubble(.incoming, "hello")`, `MessageBubble(.outgoing, Image(…))`: a message from one side, in a
 * bubble that takes four fifths of the width at most. A string is its text (a web address in it a link);
 * a view is its content.
 */
@Composable
fun MessageBubble(
  direction: MessageTone,
  text: String? = null,
  groupPosition: MessagePosition = MessagePosition.single,
  modifier: Modifier = Modifier,
  content: (@Composable () -> Unit)? = null,
) {
  val uri = androidx.compose.ui.platform.LocalUriHandler.current
  val open: (String) -> Unit = { url -> runCatching { uri.openUri(url) }; Unit }
  Bubble(direction, groupPosition, modifier) {
    if (text != null) Text(linked(text, open), font = Font.body)
    content?.invoke()
  }
}

/** `TypingBubble()`: someone is typing, three dots rising one after the other; announced as [label]. */
@Composable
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
      Box(Modifier.size(8.dp).alpha(level.value).clip(CircleShape).background(Colors.muted))
    }
  }
}

/**
 * `ChatEmptyState({ title, description, illustration, notice, action })`: what a conversation with
 * nothing in it shows, an [EmptyState] with the notice's pill as its content and the action under it.
 * The notice has no default: a claim about an app's transport is the app's to make. The title
 * defaults to "No messages yet".
 */
@Composable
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
