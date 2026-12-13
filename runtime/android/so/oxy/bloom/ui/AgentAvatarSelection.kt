// `AgentAvatarSelection({ preset: "purple_heart", color: "pink" }, $selected, "Select Mira")`: the character that is also
// a checkbox, as Codex's sidebar draws a row's portrait while it is being selected (Bloom's `AgentAvatarSelection` inside
// a `Checkbox`, swapped for the portrait in `list/ListItemBase.tsx`): the character, alive, at rest; its silhouette,
// grey, once the list is selecting, the avatar is hovered (a pointer, with `revealOnHover`) or it is selected; and on, the
// silhouette in `primary` with a tick. The swap is instant, as Bloom's is. One accessibility node, a checkbox named
// by the label, whether or not its mark is showing (assistive technology can always select it); a press toggles it
// only when the mark is showing, and otherwise goes on to whatever is under the avatar (the row opens).
package so.oxy.bloom.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.hoverable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsHoveredAsState
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.toggleable
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Fill
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.toggleableState
import androidx.compose.ui.state.ToggleableState
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import so.oxy.bloom.std.Binding

/** Remix's `RiCheckLine`, on its 24 x 24 grid: the mark of a selected avatar. */
private const val TickPath = "M10 15.172l9.192-9.193 1.415 1.414L10 18l-6.364-6.364 1.414-1.414z"

/**
 * `AgentAvatarSelection`: [preset]'s character in a [size] box (36 by default) that is a checkbox over [selected], named
 * [label]. [selecting] is the list's mode (every avatar shows its mark); [revealOnHover] shows it under a pointer;
 * [onToggle] runs with the new state after [selected] is set. [color], [bodyColor] and [accessory] are the character's, as `AgentAvatar` takes them.
 */
@Composable @androidx.compose.ui.UiComposable
fun AgentAvatarSelection(
  preset: String,
  selected: Binding<Boolean>,
  label: String? = null,
  size: AvatarSize? = null,
  color: String? = null,
  bodyColor: String? = null,
  accessory: String? = null,
  accountColor: String? = null,
  selecting: Boolean = false,
  revealOnHover: Boolean = false,
  onToggle: ((Boolean) -> Unit)? = null,
  modifier: Modifier = Modifier,
) = AgentAvatarSelection(
  preset, selected, label, size?.dp ?: 36.dp, color, bodyColor, accessory, accountColor, selecting, revealOnHover, onToggle, modifier,
)

@Composable @androidx.compose.ui.UiComposable
fun AgentAvatarSelection(
  preset: String,
  selected: Binding<Boolean>,
  label: String? = null,
  size: Dp,
  color: String? = null,
  bodyColor: String? = null,
  accessory: String? = null,
  accountColor: String? = null,
  selecting: Boolean = false,
  revealOnHover: Boolean = false,
  onToggle: ((Boolean) -> Unit)? = null,
  modifier: Modifier = Modifier,
) {
  val on = selected.get()
  val source = remember { MutableInteractionSource() }
  val hovered = if (revealOnHover) source.collectIsHoveredAsState().value else false
  val revealed = on || selecting || hovered
  val toggle: (Boolean) -> Unit = { next ->
    selected.set(next)
    onToggle?.invoke(next)
  }
  val state = if (on) ToggleableState.On else ToggleableState.Off
  val press = if (revealed) Modifier.toggleable(value = on, role = Role.Checkbox, onValueChange = toggle) else Modifier
  Box(
    modifier
      .size(size)
      .hoverable(source)
      .then(press)
      .clearAndSetSemantics {
        role = Role.Checkbox
        toggleableState = state
        if (label != null) contentDescription = label
        onClick { toggle(!on); true }
      },
  ) {
    if (!revealed) {
      AgentAvatar(preset, size, color = color, bodyColor = bodyColor, accessory = accessory, accountColor = accountColor)
      return@Box
    }
    val context = LocalContext.current
    var still by remember(preset) { androidx.compose.runtime.mutableStateOf(AgentAvatarFiles.peekStill(preset)) }
    if (still == null && !AgentAvatarFiles.isMissing(preset)) {
      androidx.compose.runtime.LaunchedEffect(preset) {
        still = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) { AgentAvatarFiles.loadStill(context.applicationContext, preset) }
      }
    }
    val file = still
    val own = AvatarAccessories.indexOf(AgentAvatarPresets.accessory[preset] ?: "none")
    val worn = accessory?.let { AvatarAccessories.indexOf(it) }?.takeIf { it >= 0 } ?: own
    val frame = file?.let { it.stills[worn] ?: it.stills[own] }
    val fill = if (on) Colors.primary else Colors.muted
    val tick = Colors.onPrimary
    Canvas(Modifier.size(size)) {
      // Clippo's wire has no body to fill: its mark is a disc, as Bloom's is.
      if (preset == "clippo" || frame == null || file == null) {
        drawCircle(fill, radius = this.size.minDimension / 2f, style = Fill)
      } else {
        drawAvatarSilhouette(frame, file, fill)
      }
      if (on) {
        val side = this.size.minDimension * 0.6f
        val unit = side / 24f
        val offset = (this.size.minDimension - side) / 2f
        translate(offset, offset) {
          scale(unit, unit, pivot = Offset.Zero) {
            drawPath(tickPath, tick, 1f, Fill)
          }
        }
      }
    }
  }
}

private val tickPath by lazy { PathParser().parsePathString(TickPath).toPath() }
