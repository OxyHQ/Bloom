// `AgentAvatar({ preset: "blue_beret" })`: Bloom's agent avatar as the still portrait of its preset
// (`AgentPortraits.generated.kt`, which `scripts/generate-agent-portraits.mjs` writes from Bloom's own
// renderer), drawn as paths on a canvas. The portrait is the preset's own look (what `.portrait()` asks
// for on every platform): no live animation, no repaint of a part.
package so.oxy.bloom.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathFillType
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/** One filled path of a portrait: its fill, its opacity, its rule and the path it is clipped to. */
internal class AgentLayer(val d: String, val fill: Int, val opacity: Float, val evenOdd: Boolean, val clip: String?)

/** A preset's portrait: the crop it is drawn in (x, y, width, height) and its layers, bottom first. */
internal class AgentPortrait(val box: FloatArray, val layers: List<AgentLayer>)

private fun path(d: String, evenOdd: Boolean): Path =
  PathParser().parsePathString(d).toPath().also { if (evenOdd) it.fillType = PathFillType.EvenOdd }

/**
 * A preset's portrait, [size] a side (Bloom's 64 when none), named [label]. A preset the runtime has no
 * portrait for draws nothing (its box is still there).
 */
@Composable
fun AgentAvatar(
  preset: String,
  size: AvatarSize? = null,
  label: String? = null,
  modifier: Modifier = Modifier,
) = AgentAvatar(preset, size?.dp ?: 64.dp, label, modifier)

@Composable
fun AgentAvatar(preset: String, size: Dp, label: String? = null, modifier: Modifier = Modifier) {
  val portrait = AgentPortraits.byName[preset]
  val drawn = remember(preset) {
    portrait?.layers?.map { Triple(path(it.d, it.evenOdd), it, it.clip?.let { clip -> path(clip, false) }) }.orEmpty()
  }
  val named = if (label == null) Modifier else Modifier.semantics { contentDescription = label }
  Canvas(modifier.size(size).then(named)) {
    if (portrait == null) return@Canvas
    val (x, y, width) = portrait.box
    scale(this.size.width / width, this.size.width / width, pivot = Offset.Zero) {
      translate(-x, -y) {
        for ((shape, layer, clip) in drawn) {
          val paint = Color(layer.fill).copy(alpha = layer.opacity)
          if (clip != null) clipPath(clip) { drawPath(shape, paint) } else drawPath(shape, paint)
        }
      }
    }
  }
}
