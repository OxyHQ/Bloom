// `ImageMessage`: the photos of a message (`src/message-media/ImageMessage.tsx` and `MediaAlbum.tsx`). One source is a photo
// fitted into 260 by 320 at its aspect ratio; several are the packed grid of an album, two to ten cells, the last of them "+N" when
// more were sent. A source is whatever `Image` takes: an `http(s)` or `data:` URL, a `file:` or `content:` URL, a packed image's name,
// or an id the app's resolver knows. The geometry is `shared.ts`'s (`fitMedia`, `albumRows`, `albumLayout`), in dp for its px.
package so.oxy.bloom.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/**
 * `.mediaFit(…)` of a [MessageBubble]: whether its media runs to the bubble's edge ([bleed], the bubble clipping it to its own radius),
 * keeps the bubble's padding ([inset], the photo's corners concentric with the bubble's), or has no bubble at all when it is the
 * whole message ([bare], a sticker). React Native's default is `bleed`; here it stays `inset`, which is what a view as the
 * bubble's content always was.
 */
enum class MessageMediaFit { bleed, inset, bare }

/** The corner radius an [ImageMessage] draws, set by the bubble it is in: its own radius less its padding, or none when the bubble clips. */
internal val LocalMediaRadius = staticCompositionLocalOf<Dp?> { null }

/** `MESSAGE_MEDIA_WIDTH`, `MESSAGE_MEDIA_RADIUS`, `ALBUM_GAP`, `MAX_ALBUM_TILES` and `FRAME_RATIO` of `message-media/shared.ts`. */
internal object MessageMedia {
  const val WIDTH = 260
  const val RADIUS = 16
  const val GAP = 2
  const val MAX_TILES = 10
  const val SINGLE_ASPECT = 1.4f
  const val SINGLE_MAX_HEIGHT = 320
  val frameRatio = mapOf(1 to 0.5, 2 to 0.75, 3 to 0.94)
}

internal class MediaSize(val width: Int, val height: Int)

/** A photo scaled into `maxWidth` by `maxHeight` keeping `aspectRatio` (width over height), both whole (`fitMedia`). */
internal fun fitMedia(aspectRatio: Float, maxWidth: Int, maxHeight: Int): MediaSize {
  val ratio = if (aspectRatio.isFinite() && aspectRatio > 0f) aspectRatio else 1f
  var width = maxWidth
  var height = Math.round(width / ratio)
  if (height > maxHeight) {
    height = maxHeight
    width = Math.round(height * ratio)
  }
  return MediaSize(maxOf(1, width), maxOf(1, height))
}

/** `count` tiles in rows: one row to 2, two to 6, three beyond, the extra tiles in the last rows (`albumRows`). */
internal fun albumRows(count: Int): List<Int> {
  if (count <= 1) return if (count == 1) listOf(1) else emptyList()
  val rows = if (count <= 2) 1 else if (count <= 6) 2 else 3
  val base = count / rows
  val remainder = count - base * rows
  return List(rows) { i -> base + if (i >= rows - remainder) 1 else 0 }
}

internal class AlbumCell(
  val index: Int, val left: Int, val top: Int, val width: Int, val height: Int,
  val topLeft: Int, val topRight: Int, val bottomLeft: Int, val bottomRight: Int,
)

internal class AlbumLayout(val cells: List<AlbumCell>, val width: Int, val height: Int, val rows: List<Int>, val overflow: Int)

/** `total` split into `parts` whole numbers that add up to it. */
private fun split(total: Int, parts: Int): List<Int> {
  val base = total / parts
  val remainder = total - base * parts
  return List(parts) { i -> base + if (i < remainder) 1 else 0 }
}

/** The album's cells as rectangles that add up to the frame exactly; only the group's four outer corners are round (`albumLayout`). */
internal fun albumLayout(count: Int, width: Int, gap: Int = MessageMedia.GAP, radius: Int = MessageMedia.RADIUS, maxTiles: Int = MessageMedia.MAX_TILES): AlbumLayout {
  val visible = minOf(maxOf(0, count), maxOf(1, maxTiles))
  val overflow = maxOf(0, count - visible)
  val rows = albumRows(visible)
  if (rows.isEmpty()) return AlbumLayout(emptyList(), width, 0, rows, overflow)
  val height = Math.round(width * (MessageMedia.frameRatio[rows.size] ?: 1.0)).toInt()
  val rowHeights = split(height - gap * (rows.size - 1), rows.size)
  val cells = ArrayList<AlbumCell>()
  var index = 0
  var top = 0
  rows.forEachIndexed { row, columns ->
    val widths = split(width - gap * (columns - 1), columns)
    var left = 0
    for (column in 0 until columns) {
      cells.add(
        AlbumCell(
          index, left, top, widths[column], rowHeights[row],
          topLeft = if (row == 0 && column == 0) radius else 0,
          topRight = if (row == 0 && column == columns - 1) radius else 0,
          bottomLeft = if (row == rows.size - 1 && column == 0) radius else 0,
          bottomRight = if (row == rows.size - 1 && column == columns - 1) radius else 0,
        ),
      )
      left += widths[column] + gap
      index++
    }
    top += rowHeights[row] + gap
  }
  return AlbumLayout(cells, width, height, rows, overflow)
}

/**
 * `ImageMessage("file:///…/photo.jpg")`, `ImageMessage(urls)`, `ImageMessage(url, 0.75)`: the photos of a message. One source is a
 * photo of [aspectRatio] (width over height, 1.4 when the picture's own is not known) fitted into [maxWidth] by [maxHeight]; two or more
 * are an album of [maxWidth] at most, ten cells and a "+N" on the last one when there are more. The corners are the bubble's
 * ([LocalMediaRadius]): concentric with it, or none where the bubble clips them; on its own, 16 dp.
 */
@Composable @androidx.compose.ui.UiComposable
fun ImageMessage(
  sources: List<String>,
  aspectRatio: Float = MessageMedia.SINGLE_ASPECT,
  maxWidth: Dp = MessageMedia.WIDTH.dp,
  maxHeight: Dp = MessageMedia.SINGLE_MAX_HEIGHT.dp,
  label: String? = null,
  modifier: Modifier = Modifier,
) {
  if (sources.isEmpty()) return
  val radius = (LocalMediaRadius.current ?: MessageMedia.RADIUS.dp).value.toInt()
  val single = sources.size == 1
  // Which cells there are, and which corners are round, depend on the count and the radius alone: known while composing. Their sizes depend
  // on the width the message is given, which one layout pass reads from its constraints (a `BoxWithConstraints` would start a subcomposition
  // for it, one per message with photos).
  val structure = if (single) null else albumLayout(sources.size, 100, radius = radius)
  val semantic = if (single) modifier else modifier.semantics { contentDescription = label ?: so.oxy.bloom.std.BloomWords.albumOfPhotos(sources.size) }
  androidx.compose.ui.layout.Layout(
    content = {
      if (single) {
        Box(
          Modifier
            .semantics { contentDescription = label ?: so.oxy.bloom.std.BloomWords.photo; role = Role.Image }
            .clip(RoundedCornerShape(radius.dp))
            .background(Colors.mutedFill),
        ) {
          Image(sources[0], contentFit = ContentFit.cover, modifier = Modifier.fillMaxSize())
        }
      } else {
        for (cell in structure!!.cells) {
          val last = cell.index == structure.cells.size - 1
          Box(
            Modifier
              .semantics { contentDescription = so.oxy.bloom.std.BloomWords.photoOfCount(cell.index + 1, sources.size); role = Role.Image }
              .clip(RoundedCornerShape(cell.topLeft.dp, cell.topRight.dp, cell.bottomRight.dp, cell.bottomLeft.dp))
              .background(Colors.mutedFill),
          ) {
            Image(sources[cell.index], contentFit = ContentFit.cover, modifier = Modifier.fillMaxSize())
            if (last && structure.overflow > 0) {
              Box(Modifier.fillMaxSize().background(Color.Black.copy(alpha = 0.5f)), contentAlignment = Alignment.Center) {
                Text("+${structure.overflow}", font = Font.title2Semibold, foreground = Color.White)
              }
            }
          }
        }
      }
    },
    modifier = semantic,
  ) { measurables, constraints ->
    val unit = density
    val room = minOf(maxWidth.value, if (constraints.hasBoundedWidth) constraints.maxWidth / unit else maxWidth.value).toInt()
    if (single) {
      val fit = fitMedia(aspectRatio, room, maxHeight.value.toInt())
      val w = fit.width.dp.roundToPx()
      val h = fit.height.dp.roundToPx()
      val photo = measurables[0].measure(androidx.compose.ui.unit.Constraints.fixed(w, h))
      layout(w, h) { photo.place(0, 0) }
    } else {
      val album = albumLayout(sources.size, room, radius = radius)
      val cells = album.cells.mapIndexed { i, cell ->
        measurables[i].measure(androidx.compose.ui.unit.Constraints.fixed(cell.width.dp.roundToPx(), cell.height.dp.roundToPx()))
      }
      layout(album.width.dp.roundToPx(), album.height.dp.roundToPx()) {
        album.cells.forEachIndexed { i, cell -> cells[i].place(cell.left.dp.roundToPx(), cell.top.dp.roundToPx()) }
      }
    }
  }
}

/** `ImageMessage(url)`: one photo. */
@Composable @androidx.compose.ui.UiComposable
fun ImageMessage(
  source: String,
  aspectRatio: Float = MessageMedia.SINGLE_ASPECT,
  label: String? = null,
  modifier: Modifier = Modifier,
) = ImageMessage(listOf(source), aspectRatio = aspectRatio, label = label, modifier = modifier)
