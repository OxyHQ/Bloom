// Bloom's settings family for the kotlin-compose backend (ADR 0003), drawn as Bloom's React Native
// components draw it (`src/settings-modal/SettingsRows.tsx`), in the settings palette's roles
// (`src/settings-modal/palette.ts`: `textSecondary` is the language's `muted`, `textTertiary` its
// `textTertiary`).
package so.oxy.bloom.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/**
 * `SettingsSection(label) { … }`: a labelled block, Bloom's `SettingsSection`. The heading (the
 * label in `body-2-medium`, the secondary text; `.description` under it, 2 apart, in
 * `body-2-regular`, the tertiary text; both `inset` from the sides, 12 by default) sits 8 above
 * the rows, which are 8 apart. `.trailing { … }` is an action at the header's end, bottom-aligned
 * with the heading, 12 from it. An empty label or description draws nothing, as React's falsy one.
 */
@Composable
fun SettingsSection(
  label: String? = null,
  description: String? = null,
  trailing: (@Composable () -> Unit)? = null,
  inset: Dp = 12.dp,
  modifier: Modifier = Modifier,
  content: @Composable () -> Unit,
) {
  val title = label?.takeIf { it.isNotEmpty() }
  val note = description?.takeIf { it.isNotEmpty() }
  Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
    val heading: (@Composable () -> Unit)? = if (title != null || note != null) {
      {
        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
          if (title != null) {
            BasicText(
              title,
              Modifier.padding(horizontal = inset),
              style = Font.body2.copy(color = Colors.muted, fontWeight = FontWeight.Medium),
            )
          }
          if (note != null) {
            BasicText(note, Modifier.padding(horizontal = inset), style = Font.body2.copy(color = Colors.textTertiary))
          }
        }
      }
    } else null
    if (trailing != null) {
      Row(
        Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.Bottom,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
      ) {
        // `justify-content: space-between`: the heading shrinks, the action keeps its width at the end.
        Box(Modifier.weight(1f)) { heading?.invoke() }
        trailing()
      }
    } else {
      heading?.invoke()
    }
    content()
  }
}

/**
 * `SettingsValue(text)`: a stored value shown in a settings row, Bloom's `SettingsValueField`: a
 * grey field 202 wide and 32 tall (radius 10, 6 from its sides), the value in `body-regular` on one
 * line, 4 after an optional 20 glyph (`.icon`, the secondary text). `.muted()` draws the value in
 * the secondary text. A read-only value, not an input.
 */
@Composable
fun SettingsValue(
  text: String,
  icon: IconData? = null,
  muted: Boolean = false,
  modifier: Modifier = Modifier,
) {
  Row(
    modifier
      .width(202.dp)
      .height(32.dp)
      .clip(RoundedCornerShape(10.dp))
      .background(Colors.popover)
      .padding(horizontal = 6.dp),
    verticalAlignment = Alignment.CenterVertically,
    horizontalArrangement = Arrangement.spacedBy(2.dp),
  ) {
    if (icon != null) Icon(icon, IconSize.md, Colors.muted)
    BasicText(
      text,
      Modifier.weight(1f, fill = false).padding(start = 4.dp),
      style = textStyleOf(Font.bodyRegular, androidx.compose.ui.unit.TextUnit.Unspecified)
        .copy(color = if (muted) Colors.muted else Colors.foreground, fontFamily = BloomFonts.sans()),
      maxLines = 1,
      overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis,
    )
  }
}
