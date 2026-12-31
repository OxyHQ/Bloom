// The states of the pill composer beyond its field (the measures are read from the owner's captures of ChatGPT's composer, at 574
// px for a 393 pt screen, a factor of 1.46): the files waiting to be sent as a row of tiles inside the card, the suggestions
// over it, and the recording row that replaces the field and the action. A `Composer`'s `attachments`, `suggestions` and
// `recording` options draw them (`PortableComposer`'s `above`, `outside` and `recording` slots).
package so.oxy.bloom.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** An item with its place handed to the app's handler (`{ hint, index in … }`), whose parameters are typed by it. */
inline fun <T> T.selectedAt(index: Long, handler: (T, Long) -> Unit) = handler(this, index)

/** A file waiting to be sent, as the card's tile row draws it: its name, its kind, and the picture of an image. */
class ComposerTile(val id: String, val name: String, val kind: String = "file", val src: String? = null)

/**
 * The tile row inside the card, over the field: an image tile is the picture, 126 high, its corner 16, with a round remove
 * button in its top corner (25 across, the page's ink on a dark veil); a file is its glyph and name on a chip. The row scrolls
 * sideways. A press on a tile's remove calls [onRemove] with its id.
 */
@Composable @androidx.compose.ui.UiComposable
fun ComposerTiles(
  tiles: List<ComposerTile>,
  onRemove: ((String) -> Unit)? = null,
  removeLabel: String = so.oxy.bloom.std.BloomWords.remove,
  modifier: Modifier = Modifier,
) {
  if (tiles.isEmpty()) return
  Row(
    modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(start = 5.dp, end = 5.dp, top = 5.dp, bottom = 12.dp),
    horizontalArrangement = Arrangement.spacedBy(8.dp),
  ) {
    for (tile in tiles) {
      val picture = tile.src?.takeIf { it.isNotEmpty() }
      Box(Modifier.semantics { contentDescription = tile.name }) {
        if (picture != null) {
          BloomImage(
            resolveImageSource(picture), ContentFit.cover,
            Modifier.height(126.dp).width(156.dp).clip(RoundedCornerShape(16.dp)), benchMark = false,
          )
        } else {
          Row(
            Modifier.height(56.dp).clip(RoundedCornerShape(16.dp)).background(Colors.mutedFill).padding(start = 14.dp, end = 44.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
          ) {
            Icon(Icons.fileText, IconSize.sm, Colors.muted)
            Text(tile.name, font = Font.bodyMedium, lines = 1)
          }
        }
        if (onRemove != null) {
          Box(
            Modifier.align(Alignment.TopEnd).padding(5.dp).size(25.dp).clip(CircleShape).background(Color.Black.copy(alpha = 0.62f))
              .clickable(role = Role.Button) { onRemove(tile.id) }
              .semantics { contentDescription = "$removeLabel ${tile.name}" },
            contentAlignment = Alignment.Center,
          ) { Icon(Icons.close, IconSize.xs, Color.White) }
        }
      }
    }
  }
}

/**
 * The suggestions over the card: no panel, a row of 50 each, its emoji (or glyph) in a column of 27 and its text in the muted
 * ink from 63 in, 18 high. A press calls [onSelect] with the row's id.
 */
@Composable @androidx.compose.ui.UiComposable
fun ComposerSuggestionRows(
  suggestions: List<ComposerSuggestion>,
  onSelect: ((String) -> Unit)? = null,
  modifier: Modifier = Modifier,
) {
  if (suggestions.isEmpty()) return
  val adaptive = adaptiveTouch
  val gap = 10.dp
  val frame = modifier.fillMaxWidth().padding(bottom = gap)
  if (!adaptive) {
    Column(frame) {
      for (item in suggestions) ComposerSuggestionButton(item, onSelect, Modifier.fillMaxWidth(), adaptive, false)
    }
    return
  }
  // Measure the actual panel after the host has made room for the keyboard.
  // The glass is stationary. Only the actions within it scroll horizontally.
  BoxWithConstraints(frame.bloomGlass(corner = 22.dp).clip(RoundedCornerShape(22.dp))) {
    val compact = constraints.hasBoundedWidth && maxHeight + gap <= 420.dp && suggestions.size > 1
    if (compact) {
      val width = maxOf(maxWidth / suggestions.size, minOf(maxWidth * 0.87f, 200.dp))
      Row(Modifier.horizontalScroll(rememberScrollState())) {
        for (item in suggestions) ComposerSuggestionButton(item, onSelect, Modifier.width(width), adaptive, true)
      }
    } else {
      Column {
        for (item in suggestions) ComposerSuggestionButton(item, onSelect, Modifier.fillMaxWidth(), adaptive, false)
      }
    }
  }
}

@Composable @androidx.compose.ui.UiComposable
private fun ComposerSuggestionButton(
  item: ComposerSuggestion,
  onSelect: ((String) -> Unit)?,
  modifier: Modifier,
  adaptive: Boolean,
  compact: Boolean,
) {
  Row(
    modifier.heightIn(min = if (adaptive) 48.dp else 50.dp)
      .clickable(enabled = !item.disabled && onSelect != null, role = Role.Button) { onSelect?.invoke(item.id) }
      .padding(start = if (compact) 14.dp else if (adaptive) 18.dp else 27.dp, end = if (compact) 14.dp else 16.dp, top = 8.dp, bottom = 8.dp),
    verticalAlignment = Alignment.CenterVertically,
    horizontalArrangement = Arrangement.spacedBy(if (compact) 8.dp else 16.dp),
  ) {
    Box(Modifier.width(20.dp), contentAlignment = Alignment.Center) {
      if (adaptive && item.emoji.isNullOrEmpty()) Icon(Icons.arrowRightUp, IconSize.sm, Colors.muted)
      else Text(item.emoji ?: "", font = Font.title3)
    }
    Text(item.label, font = Font.body, foreground = if (adaptive) Colors.foreground else Colors.muted,
      lines = if (adaptive) 2 else 1, modifier = Modifier.weight(1f))
  }
}

/**
 * The recording row, in the card in place of the field and the action: a round cancel (34), the wave, a stop (the square on a
 * disc of 34) and the send (34, the accent's). The wave is the recent [levels], 0 to 1, the newest last, one mark each 6 apart
 * from the right: no voice (a level of 0) is a dot of 3.5, a voice a bar 2 wide, 4 high and up to 30 with the level.
 */
@Composable @androidx.compose.ui.UiComposable
fun ComposerRecordingRow(
  levels: List<Double>,
  onCancel: (() -> Unit)? = null,
  onStop: (() -> Unit)? = null,
  onSend: (() -> Unit)? = null,
  cancelLabel: String = "Cancel recording",
  stopLabel: String = "Stop recording",
  sendLabel: String = "Send recording",
  modifier: Modifier = Modifier,
) {
  Row(
    modifier.fillMaxWidth().height(44.dp).padding(horizontal = 2.dp),
    verticalAlignment = Alignment.CenterVertically,
    horizontalArrangement = Arrangement.spacedBy(10.dp),
  ) {
    Button(
      content = { Icon(Icons.close, IconSize.sm) }, onPress = { onCancel?.invoke() }, style = ButtonStyle.glass,
      shape = ButtonShape.circle, label = cancelLabel, iconOnly = true, modifier = Modifier.size(34.dp),
    )
    val ink = Colors.foreground
    Canvas(Modifier.weight(1f).height(34.dp).semantics { contentDescription = "" }) {
      val pitch = 6.dp.toPx()
      val count = (size.width / pitch).toInt().coerceAtLeast(1)
      val recent = levels.takeLast(count)
      val first = count - recent.size
      for (slot in 0 until count) {
        val level = if (slot < first) 0.0 else recent[slot - first].coerceIn(0.0, 1.0)
        val x = slot * pitch + pitch / 2f
        if (level < 0.02) {
          drawCircle(ink.copy(alpha = 0.45f), radius = 1.75.dp.toPx(), center = Offset(x, size.height / 2f))
        } else {
          val bar = (4.dp.toPx() + (level * 26.dp.toPx()).toFloat())
          drawRoundRect(
            ink.copy(alpha = 0.78f), topLeft = Offset(x - 1.dp.toPx(), (size.height - bar) / 2f), size = Size(2.dp.toPx(), bar),
            cornerRadius = CornerRadius(1.dp.toPx()),
          )
        }
      }
    }
    Button(
      content = { Box(Modifier.size(14.dp).clip(RoundedCornerShape(3.dp)).background(Colors.foreground)) }, onPress = { onStop?.invoke() },
      style = ButtonStyle.glass, shape = ButtonShape.circle, label = stopLabel, modifier = Modifier.size(34.dp),
    )
    Button(
      content = { Icon(Icons.arrowUp, IconSize.sm) }, onPress = { onSend?.invoke() }, style = ButtonStyle.glass, shape = ButtonShape.circle,
      label = sendLabel, iconOnly = true, modifier = Modifier.size(34.dp),
    )
  }
}
