// The parts around a message bar: `ComposerBanner` (a reply, an edit, a forward or a note above it),
// `ComposerAttachments` (the files waiting to be sent, each removable) and `SuggestionList` (mentions,
// commands or emoji under what is being typed), in the page's own colours. A `ChatComposer`'s `banner`,
// `attachments` and `suggestions` options stack them over the bar (`ChatComposerStack`).
package so.oxy.bloom.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp

/** What a banner above the bar is: its default glyph and wording come from it. */
enum class BannerKind(val glyph: IconData) {
  reply(Icons.reply),
  edit(Icons.edit),
  forward(Icons.arrowRightUp),
  note(Icons.information),
}

/** What a [SuggestionList] lists: the leading slot differs, the rows do not. */
enum class SuggestionKind { mention, command, emoji }

/** A file waiting to be sent: its name, a caption (a size, a duration) and the upload's progress, 0 to 100. */
class ComposerAttachment(val id: String, val name: String, val caption: String? = null, val progress: Long? = null)

/** One suggestion: its name, the handle or hint beside it, a second line, the emoji it is, and its section. */
class ComposerSuggestion(
  val id: String,
  val label: String,
  val handle: String? = null,
  val description: String? = null,
  val emoji: String? = null,
  val group: String? = null,
  val disabled: Boolean = false,
  // A mention's picture (a URL or an Oxy file id): drawn in its mark, the initial on a muted disc without one.
  val avatar: String? = null,
)

/**
 * `ComposerBanner("reply", "Ada")`: what the message being written answers or changes: an accent bar, the
 * kind's glyph, the [title] and a one-line [preview], and a close button named [closeLabel] when
 * [onClose] is given.
 */
@Composable @androidx.compose.ui.UiComposable
fun ComposerBanner(
  kind: BannerKind,
  title: String,
  preview: String? = null,
  tint: Color? = null,
  onClose: (() -> Unit)? = null,
  closeLabel: String = so.oxy.bloom.std.BloomWords.close,
  modifier: Modifier = Modifier,
) {
  val accent = tint ?: Colors.accent
  Row(
    modifier.fillMaxWidth().height(IntrinsicSize.Min).clip(RoundedCornerShape(12.dp)).background(Colors.mutedFill),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    Box(Modifier.width(3.dp).fillMaxHeight().background(accent))
    Icon(kind.glyph, IconSize.sm, accent, modifier = Modifier.padding(start = 10.dp))
    Column(Modifier.weight(1f).padding(horizontal = 10.dp, vertical = 8.dp)) {
      Text(title, font = Font.caption1Semibold, foreground = accent, lines = 1)
      if (preview != null) Text(preview, font = Font.caption1, foreground = Colors.muted, lines = 1)
    }
    if (onClose != null) {
      Box(
        Modifier.padding(end = 6.dp).size(32.dp).clip(CircleShape).clickable(role = Role.Button) { onClose() }
          .semantics { contentDescription = closeLabel },
        contentAlignment = Alignment.Center,
      ) { Icon(Icons.close, IconSize.sm, Colors.muted) }
    }
  }
}

/** The files waiting to be sent, a tile each (its name and caption, a bar while it uploads) and a remove button. */
@Composable @androidx.compose.ui.UiComposable
fun ComposerAttachments(
  attachments: List<ComposerAttachment>,
  onRemove: ((String) -> Unit)? = null,
  removeLabel: String = so.oxy.bloom.std.BloomWords.remove,
  modifier: Modifier = Modifier,
) {
  if (attachments.isEmpty()) return
  Row(
    modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
    horizontalArrangement = Arrangement.spacedBy(8.dp),
  ) {
    for (item in attachments) {
      Row(
        Modifier.clip(RoundedCornerShape(12.dp)).background(Colors.mutedFill).padding(start = 12.dp, top = 6.dp, bottom = 6.dp, end = 4.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically,
      ) {
        Icon(Icons.group, IconSize.sm, Colors.muted)
        Column(Modifier.widthIn(max = 160.dp)) {
          Text(item.name, font = Font.caption1Medium, lines = 1)
          val line = item.progress?.let { "$it%" } ?: item.caption
          if (line != null) Text(line, font = Font.caption2, foreground = Colors.muted, lines = 1)
        }
        if (onRemove != null) {
          Box(
            Modifier.size(28.dp).clip(CircleShape).clickable(role = Role.Button) { onRemove(item.id) }
              .semantics { contentDescription = "$removeLabel ${item.name}" },
            contentAlignment = Alignment.Center,
          ) { Icon(Icons.close, IconSize.xs, Colors.muted) }
        }
      }
    }
  }
}

/**
 * `SuggestionList(.mention, people)`: the rows under what is being typed, a section heading where [group]
 * changes, the [activeIndex] row marked, a row's press [onSelect]ing its id. A list with no rows draws nothing.
 */
@Composable @androidx.compose.ui.UiComposable
fun SuggestionList(
  kind: SuggestionKind,
  suggestions: List<ComposerSuggestion>,
  onSelect: ((String) -> Unit)? = null,
  activeIndex: Long = -1,
  // With no rows: "Searching…" while [loading], "No results" once done when [showEmpty] ([loadingLabel] and [emptyLabel] name them
  // in the app's language); otherwise a list with no rows draws nothing, as the DOM's.
  loading: Boolean = false,
  showEmpty: Boolean = false,
  loadingLabel: String? = null,
  emptyLabel: String? = null,
  // The list at its tallest, in points (the DOM's 232 by default); past it the rows scroll.
  maxHeight: Double = 232.0,
  // What the list is named to assistive technology (the DOM's listbox `aria-label`).
  label: String? = null,
  // The arrows' highlighted row: a hardware keyboard's; a touch list has none to report, so it is taken and never called.
  @Suppress("UNUSED_PARAMETER") onActiveIndexChange: ((Long) -> Unit)? = null,
  modifier: Modifier = Modifier,
) {
  val status = when {
    suggestions.isNotEmpty() -> null
    loading -> loadingLabel ?: "Searching…"
    showEmpty -> emptyLabel ?: "No results"
    else -> return
  }
  Column(
    modifier.fillMaxWidth().heightIn(max = maxHeight.dp).clip(RoundedCornerShape(16.dp)).background(Colors.card)
      .then(if (label != null) Modifier.semantics { contentDescription = label } else Modifier)
      .verticalScroll(rememberScrollState()).padding(vertical = 4.dp),
  ) {
    if (status != null) {
      Text(status, font = Font.body, foreground = Colors.muted, modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite }.padding(horizontal = 12.dp, vertical = 8.dp))
    }
    var section: String? = null
    suggestions.forEachIndexed { index, item ->
      if (item.group != null && item.group != section) {
        section = item.group
        Text(item.group, font = Font.caption1Medium, foreground = Colors.muted, modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp))
      }
      val marked = index.toLong() == activeIndex
      Row(
        Modifier.fillMaxWidth()
          .background(if (marked) Colors.mutedFill else Color.Transparent)
          .clickable(enabled = !item.disabled, role = Role.Button) { onSelect?.invoke(item.id) }
          .padding(horizontal = 12.dp, vertical = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalAlignment = Alignment.CenterVertically,
      ) {
        when (kind) {
          SuggestionKind.emoji -> Text(item.emoji ?: "", font = Font.title3)
          SuggestionKind.command -> Box(Modifier.size(28.dp).clip(CircleShape).background(Colors.mutedFill), contentAlignment = Alignment.Center) {
            Text("/", font = Font.caption1Semibold, foreground = Colors.muted)
          }
          SuggestionKind.mention -> if (!item.avatar.isNullOrEmpty()) {
            Avatar(item.avatar, 28.dp, name = item.label)
          } else {
            Box(Modifier.size(28.dp).clip(CircleShape).background(Colors.mutedFill), contentAlignment = Alignment.Center) {
              Text(item.label.take(1).uppercase(), font = Font.caption1Semibold, foreground = Colors.muted)
            }
          }
        }
        Column(Modifier.weight(1f)) {
          Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(item.label, font = Font.bodyMedium, weight = FontWeight.Medium, lines = 1)
            if (item.handle != null) Text(item.handle, font = Font.body, foreground = Colors.muted, lines = 1)
          }
          if (item.description != null) Text(item.description, font = Font.caption1, foreground = Colors.muted, lines = 1)
        }
      }
    }
  }
}

/** A `ChatComposer`'s stack: suggestions, a banner, the attachments, then the bar, a space between. */
@Composable @androidx.compose.ui.UiComposable
fun ChatComposerStack(
  suggestions: (@Composable () -> Unit)? = null,
  banner: (@Composable () -> Unit)? = null,
  attachments: (@Composable () -> Unit)? = null,
  modifier: Modifier = Modifier,
  bar: @Composable () -> Unit,
) {
  Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
    suggestions?.invoke()
    banner?.invoke()
    attachments?.invoke()
    bar()
  }
}
