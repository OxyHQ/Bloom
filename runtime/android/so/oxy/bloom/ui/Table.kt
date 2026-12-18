// `Table(TableHeader(TableColumn(…)…), TableBody { TableRow(TableCell(…)…) })` on Android, as the DOM's `table.ts` draws it (the kit's
// `table/Table.tsx`):
//
//                     md          sm
//   cell inset        10 / 12     6 / 10      (vertical / horizontal)
//   text              14/20 500   13/18 500
//   body row          40          30          (+1 hairline between rows)
//   header row        40 (+2)     30 (+2)     (hairline above and below, on the muted fill; 44 / 36 with the 24 sort chevron)
//
// No corner and no outer border: the table sits in a surface that owns them. The columns are one set of tracks every row lays its cells
// on, so a cell lines up with its column however its rows are built: each `TableColumn` is a track (a fixed `.width`, `.fit` its widest
// cell, else its `.share` of what is left, at least its `.minWidth`), CSS grid's `fr` arithmetic. A column's `.alignment` reaches the
// cells under it, a cell's own wins. `.minWidth` on the table keeps it at least that wide: a narrower frame scrolls it sideways. A row
// with `.onPress` takes the muted fill while pressed, a `.selected(true)` one always; an empty body shows its `.emptyState` in a 160 band.
// A width is a token or points (`.width(130)`, a `Double` the app computes). Everything is laid out in its first frame: the columns are
// read as the header composes, and the tracks are the table's measure.
//
// `style = TableStyle.inset` is the dashboard's flex-row table (the DOM's `.bl-table-inset`): its rows are inset by a 12 leading gutter
// (the first track is 12 wider, so every column keeps its width) that the first column is flush against, the header's fill and hairlines
// still run edge to edge, a row's hairline starts after the gutter, a selected row takes no fill, a sorted column's label reads in the
// foreground, and the empty state is a 40 band in place of the 160 one.
package so.oxy.bloom.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.layout.IntrinsicMeasurable
import androidx.compose.ui.layout.IntrinsicMeasureScope
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.Measurable
import androidx.compose.ui.layout.MeasurePolicy
import androidx.compose.ui.layout.MeasureResult
import androidx.compose.ui.layout.MeasureScope
import androidx.compose.ui.layout.layout
import androidx.compose.ui.layout.layoutId
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.Canvas
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.vector.toPath

/** A sortable column's order (`.sort(.descending)`): the chevron down, turned up, or kept unseen. */
enum class TableSort { ascending, descending, none }

/** A column's alignment across (`.align(.end)`, a `TableAlign` a `.bloom` struct holds): the horizontal alignment's start, centre or end. */
typealias TableAlign = HAlign

/** A table's look (`.style(.inset)`): its own, or the dashboard's flex-row table behind a leading gutter. */
enum class TableStyle { table, inset }

/** The inset style's leading gutter. */
private val INSET_GUTTER = 12.dp

/** A table width as a `Dp`: a token's, or points (a number the app computes); `null` for none (and `fit`, which is no length). */
private fun tableDp(value: Any?): Dp? = when (value) {
  is Dp -> value.takeIf { it != Dp.Unspecified && it != Dp.Infinity }
  is Number -> value.toFloat().dp
  else -> null
}

/**
 * A column's (or a cell's own) layout: its width (a `Dp`, or `Length.fit`), its share of what is left, its least width, its alignment,
 * and the table width it drops out under (`.hiddenBelow`).
 */
internal class TableTrack(
  val width: Any?,
  val share: Number?,
  val minWidth: Any?,
  val alignment: HAlign?,
  val hiddenBelow: Any? = null,
)

/** What a cell carries to its row: its own layout. */
private class TableCellSlot(val track: TableTrack)

/** What a table's rows read: its density, its columns (as its header composed them) and the tracks its measure made of them. */
internal class TableModel {
  var dense = false
  var inset = false
  var columns: List<TableTrack> = emptyList()
  /** Each column's track in px, from the table's last measure, and where each starts. */
  var tracks = IntArray(0)
  var starts = IntArray(0)
  /** Each column dropped out at the table's last measure (`.hiddenBelow`): no track, and its cells neither measured nor drawn. */
  var hidden = BooleanArray(0)
  /** Each `fit` column's widest cell, while the table's intrinsic pass collects it (`collecting`). */
  var fit = IntArray(0)
  var collecting = false
}

internal val LocalTable = staticCompositionLocalOf<TableModel?> { null }

/** The columns of the header being composed: a `TableColumn` registers its layout here, in order. */
private class TableColumnCollector {
  val columns = ArrayList<TableTrack>()
}

private val LocalTableColumns = staticCompositionLocalOf<TableColumnCollector?> { null }

/** The header's composing pass: new on every pass, so a column whose arguments are unchanged registers again (`LocalMenuPass`'s rule). */
private val LocalTableColumnPass = compositionLocalOf { 0 }

/** Whether a cell is the header's (one line, the quiet ink) or a body row's. */
private val LocalTableHeaderCell = staticCompositionLocalOf { false }

private fun isFit(width: Any?): Boolean = width === LengthFit

/**
 * The tracks of [columns] in [width] px: CSS grid's sizing of `<width> | max-content | minmax(<min>, <share>fr)`. [gutter] px widen the
 * first track (the inset style's leading gutter): a fixed width and a least width by it, a `fit` one with it (its widest cell's).
 */
private fun tracksOf(
  columns: List<TableTrack>,
  width: Int,
  fit: IntArray,
  gutter: Int = 0,
  hidden: BooleanArray = BooleanArray(0),
  px: (Dp) -> Int,
): IntArray {
  val tracks = IntArray(columns.size)
  var left = width
  val flexible = ArrayList<Int>()
  val least = { i: Int -> px(tableDp(columns[i].minWidth) ?: 0.dp) + if (i == 0) gutter else 0 }
  columns.forEachIndexed { i, c ->
    val w = c.width
    val fixed = tableDp(w)
    when {
      // A column that dropped out gives its room to the others.
      hidden.getOrElse(i) { false } -> tracks[i] = 0
      isFit(w) -> tracks[i] = fit.getOrElse(i) { 0 } + if (i == 0) gutter else 0
      fixed != null -> tracks[i] = px(fixed) + if (i == 0) gutter else 0
      else -> flexible.add(i)
    }
    if (i !in flexible) left -= tracks[i]
  }
  // `fr`: each flexible track its share of what is left, a track whose least width is more than its share frozen at it, until none is.
  var open = flexible.toMutableList()
  while (open.isNotEmpty()) {
    val shares = open.sumOf { (columns[it].share ?: 1).toDouble().coerceAtLeast(0.0) }
    val unit = if (shares > 0) left.coerceAtLeast(0) / shares else 0.0
    val frozen = open.filter { (columns[it].share ?: 1).toDouble() * unit < least(it) }
    if (frozen.isEmpty()) {
      var given = 0
      open.forEachIndexed { at, i ->
        // The last flexible track takes the rounding's remainder, so the tracks fill the width exactly.
        tracks[i] = if (at == open.size - 1) (left - given).coerceAtLeast(0)
        else ((columns[i].share ?: 1).toDouble() * unit).toInt()
        given += tracks[i]
      }
      break
    }
    for (i in frozen) {
      tracks[i] = least(i)
      left -= tracks[i]
    }
    open = open.filter { it !in frozen }.toMutableList()
  }
  return tracks
}

/**
 * `Table(TableHeader(…), TableBody(…))`: `size` is the denser rows (`.sm`), `minWidth` its narrowest width (a token or points; a narrower
 * frame scrolls it sideways, as the kit's horizontal `ScrollArea` did), `style` its look (`TableStyle.inset`).
 */
@Composable @androidx.compose.ui.UiComposable
fun Table(
  vararg children: @Composable () -> Unit,
  size: ControlSize = ControlSize.md,
  minWidth: Any? = null,
  style: TableStyle = TableStyle.table,
  modifier: Modifier = Modifier,
  content: (@Composable () -> Unit)? = null,
) {
  val model = remember { TableModel() }
  model.dense = size == ControlSize.xs || size == ControlSize.sm
  model.inset = style == TableStyle.inset
  val least = tableDp(minWidth)
  // The frame's width, read before the scroll gives the table all the width it wants.
  val viewport = remember { intArrayOf(0) }
  val frame = if (least != null) {
    Modifier
      .layout { measurable, constraints ->
        viewport[0] = if (constraints.hasBoundedWidth) constraints.maxWidth else 0
        val placeable = measurable.measure(constraints)
        layout(placeable.width, placeable.height) { placeable.place(0, 0) }
      }
      .horizontalScroll(rememberScrollState())
  } else Modifier
  CompositionLocalProvider(LocalTable provides model) {
    Layout(
      content = {
        for (child in children) child()
        content?.invoke()
      },
      modifier = modifier.fillMaxWidth().then(frame),
    ) { measurables, constraints ->
      val width = when {
        least != null -> maxOf(viewport[0], least.roundToPx())
        constraints.hasBoundedWidth -> constraints.maxWidth
        else -> measurables.maxOfOrNull { it.maxIntrinsicWidth(Constraints.Infinity) } ?: 0
      }
      // A `fit` column is as wide as its widest cell: the rows say so as they are asked their widths.
      if (model.columns.any { isFit(it.width) }) {
        model.fit = IntArray(model.columns.size)
        model.collecting = true
        for (m in measurables) m.maxIntrinsicWidth(Constraints.Infinity)
        model.collecting = false
      }
      val gutter = if (model.inset) INSET_GUTTER.roundToPx() else 0
      // `.hiddenBelow(w)`: a column drops out while the table's own width (its frame's, when it scrolls) is under `w`, as the DOM's
      // container query asks of the table, never of the window.
      val own = if (least != null) viewport[0] else width
      model.hidden = BooleanArray(model.columns.size) { i ->
        val below = tableDp(model.columns[i].hiddenBelow)
        below != null && own < below.roundToPx()
      }
      model.tracks = tracksOf(model.columns, width, model.fit, gutter, model.hidden) { it.roundToPx() }
      model.starts = IntArray(model.tracks.size).also { s -> for (i in 1 until s.size) s[i] = s[i - 1] + model.tracks[i - 1] }
      val placeables = measurables.map { it.measure(Constraints(minWidth = width, maxWidth = width)) }
      val height = placeables.sumOf { it.height }
      layout(width, height) {
        var y = 0
        for (p in placeables) {
          p.place(0, y)
          y += p.height
        }
      }
    }
  }
}

/**
 * One row's cells on the table's tracks, centred across the row, each where its alignment puts it in its track. Asked its width while
 * the table collects its `fit` columns, it says each one's widest cell.
 */
private class TableRowPolicy(val model: TableModel?) : MeasurePolicy {
  private fun tracks(measurables: List<Measurable>, width: Int, density: MeasureScope): Pair<IntArray, IntArray> {
    val model = model
    if (model != null && model.columns.isNotEmpty() && model.tracks.size == model.columns.size) return model.tracks to model.starts
    // No header: the row's own cells are the columns.
    val own = measurables.map { (it.layoutId as? TableCellSlot)?.track ?: TableTrack(null, null, null, null) }
    val tracks = tracksOf(own, width, IntArray(own.size)) { with(density) { it.roundToPx() } }
    val starts = IntArray(tracks.size).also { s -> for (i in 1 until s.size) s[i] = s[i - 1] + tracks[i - 1] }
    return tracks to starts
  }

  override fun MeasureScope.measure(measurables: List<Measurable>, constraints: Constraints): MeasureResult {
    val width = if (constraints.hasBoundedWidth) constraints.maxWidth else constraints.minWidth
    val (tracks, starts) = tracks(measurables, width, this)
    // The inset style: the first track holds the gutter, and the first cell's box reaches back over its own inset, so its content is
    // flush against the gutter (from `lead` across `reach`).
    val inset = if (model?.inset == true) (if (model.dense) 10.dp else 12.dp).roundToPx() else null
    val gutter = INSET_GUTTER.roundToPx()
    val lead = { i: Int -> starts.getOrElse(i) { 0 } + if (i == 0 && inset != null) gutter - inset else 0 }
    val reach = { i: Int -> tracks.getOrElse(i) { 0 } - if (i == 0 && inset != null) gutter - inset * 2 else 0 }
    // A column that dropped out: its cell takes no room and is not placed (not drawn, not read by TalkBack).
    val gone = { i: Int -> model?.hidden?.getOrElse(i) { false } == true }
    val placeables = measurables.mapIndexed { i, m ->
      if (gone(i)) m.measure(Constraints.fixed(0, 0))
      else m.measure(Constraints(minWidth = 0, maxWidth = reach(i).coerceAtLeast(0)))
    }
    val height = maxOf(placeables.filterIndexed { i, _ -> !gone(i) }.maxOfOrNull { it.height } ?: 0, constraints.minHeight)
    return layout(width, height) {
      placeables.forEachIndexed { i, p ->
        if (gone(i)) return@forEachIndexed
        val track = reach(i)
        val own = (measurables[i].layoutId as? TableCellSlot)?.track?.alignment
        val alignment = own ?: model?.columns?.getOrNull(i)?.alignment
        val dx = when (alignment) {
          HAlign.center -> (track - p.width) / 2
          HAlign.end, HAlign.trailing -> track - p.width
          else -> 0
        }
        p.placeRelative(lead(i) + dx.coerceAtLeast(0), (height - p.height) / 2)
      }
    }
  }

  override fun IntrinsicMeasureScope.maxIntrinsicWidth(measurables: List<IntrinsicMeasurable>, height: Int): Int {
    val model = model
    var sum = 0
    measurables.forEachIndexed { i, m ->
      val w = m.maxIntrinsicWidth(height)
      sum += w
      if (model != null && model.collecting && isFit(model.columns.getOrNull(i)?.width) && i < model.fit.size) {
        model.fit[i] = maxOf(model.fit[i], w)
      }
    }
    return sum
  }

  override fun IntrinsicMeasureScope.minIntrinsicWidth(measurables: List<IntrinsicMeasurable>, height: Int): Int =
    measurables.sumOf { it.minIntrinsicWidth(height) }

  override fun IntrinsicMeasureScope.minIntrinsicHeight(measurables: List<IntrinsicMeasurable>, width: Int): Int =
    measurables.maxOfOrNull { it.minIntrinsicHeight(Constraints.Infinity) } ?: 0

  override fun IntrinsicMeasureScope.maxIntrinsicHeight(measurables: List<IntrinsicMeasurable>, width: Int): Int =
    measurables.maxOfOrNull { it.maxIntrinsicHeight(Constraints.Infinity) } ?: 0
}

/** `TableHeader(TableColumn(…)…)`: the header row, on the muted fill between two hairlines; its columns are the table's. */
@Composable @androidx.compose.ui.UiComposable
fun TableHeader(
  vararg columns: @Composable () -> Unit,
  modifier: Modifier = Modifier,
  content: (@Composable () -> Unit)? = null,
) {
  val model = LocalTable.current
  val collector = TableColumnCollector()
  val passes = remember { intArrayOf(0) }
  val fill = Colors.mutedFill
  val hairline = Colors.border
  CompositionLocalProvider(
    LocalTableColumns provides collector,
    LocalTableColumnPass provides ++passes[0],
    LocalTableHeaderCell provides true,
  ) {
    Layout(
      content = {
        for (column in columns) column()
        content?.invoke()
      },
      modifier = modifier
        .fillMaxWidth()
        .drawBehind {
          val line = 1.dp.toPx()
          drawRect(fill)
          drawRect(hairline, Offset.Zero, Size(size.width, line))
          drawRect(hairline, Offset(0f, size.height - line), Size(size.width, line))
        }
        .padding(vertical = 1.dp),
      measurePolicy = remember(model) { TableRowPolicy(model) },
    )
  }
  // The columns as this pass composed them: the table's measure, which follows, makes its tracks of them.
  model?.columns = collector.columns.toList()
}

/** The quiet chevron of a sortable column (24, `SORT_PATH`). */
private val SORT_PATH = PathParser()
  .parsePathString(
    "M12.7071 15.2929C12.3166 15.6834 11.6834 15.6834 11.2929 15.2929L7.70711 11.7071C7.07714 11.0771 7.52331 10 8.41421 10H15.5858C16.4767 10 16.9229 11.0771 16.2929 11.7071L12.7071 15.2929Z",
  )
  .toPath()

@Composable @androidx.compose.ui.UiComposable
private fun SortChevron(sort: TableSort) {
  val ink = Colors.muted
  Canvas(
    Modifier
      .size(24.dp)
      .rotate(if (sort == TableSort.ascending) 180f else 0f)
      .alpha(if (sort == TableSort.none) 0f else 1f),
  ) {
    scale(size.width / 24f, size.height / 24f, pivot = Offset.Zero) { drawPath(SORT_PATH, ink) }
  }
}

/** The inset every cell keeps: 10 / 12 (md), 6 / 10 (sm). */
@Composable @androidx.compose.ui.UiComposable
private fun cellInset(): Modifier {
  val dense = LocalTable.current?.dense == true
  return if (dense) Modifier.padding(horizontal = 10.dp, vertical = 6.dp) else Modifier.padding(horizontal = 12.dp, vertical = 10.dp)
}

/** A header's label that reads in the foreground (the inset style's sorted column). */
private val LocalTableHeaderLoud = staticCompositionLocalOf { false }

/** A string in the table's type: one line in the quiet ink in the header, wrapped in the foreground in a row. */
@Composable @androidx.compose.ui.UiComposable
private fun TableText(text: String) {
  val dense = LocalTable.current?.dense == true
  val header = LocalTableHeaderCell.current
  val quiet = header && !LocalTableHeaderLoud.current
  val type = if (dense) Font.body2Medium else Font.bodyMedium
  BasicText(
    text,
    style = rampStyle(type, if (quiet) Colors.muted else Colors.foreground),
    maxLines = if (header) 1 else Int.MAX_VALUE,
    overflow = if (header) TextOverflow.Ellipsis else TextOverflow.Clip,
  )
}

/** A view in a cell, in the cell's ink. */
@Composable @androidx.compose.ui.UiComposable
private fun TableView(content: @Composable () -> Unit) {
  val quiet = LocalTableHeaderCell.current && !LocalTableHeaderLoud.current
  CompositionLocalProvider(LocalForeground provides if (quiet) Colors.muted else Colors.foreground) { content() }
}

/**
 * `TableColumn(label)`: a column's header and its layout (`width`, `share`, `minWidth`, `alignment`), which the cells under it take.
 * `sort` with `onSort` makes the label a button with the sort chevron (down when descending, turned up when ascending, kept but unseen
 * for `none`, so the header never shifts), told to TalkBack; `prefix` sits before it, outside the button (a select-all checkbox).
 */
@Composable @androidx.compose.ui.UiComposable
fun TableColumn(
  label: @Composable () -> Unit,
  width: Any? = null,
  share: Number? = null,
  minWidth: Any? = null,
  alignment: HAlign? = null,
  sort: TableSort? = null,
  onSort: (() -> Unit)? = null,
  prefix: (@Composable () -> Unit)? = null,
  modifier: Modifier = Modifier,
  // `.hiddenBelow(w)`: the table width under which the column and its cells drop out.
  hiddenBelow: Any? = null,
) {
  val track = TableTrack(width, share, minWidth, alignment, hiddenBelow)
  LocalTableColumnPass.current
  LocalTableColumns.current?.columns?.add(track)
  Row(
    modifier.layoutId(TableCellSlot(track)).then(cellInset()),
    horizontalArrangement = Arrangement.spacedBy(8.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    if (prefix != null) prefix()
    if (sort != null) {
      Row(
        Modifier
          .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null, role = Role.Button) {
            onSort?.invoke()
          }
          .semantics { if (sort != TableSort.none) stateDescription = sort.name },
        horizontalArrangement = Arrangement.spacedBy(2.dp),
        verticalAlignment = Alignment.CenterVertically,
      ) {
        // The inset style: a sorted column's label reads in the foreground.
        val loud = LocalTable.current?.inset == true && sort != TableSort.none
        CompositionLocalProvider(LocalTableHeaderLoud provides loud) { TableView(label) }
        SortChevron(sort)
      }
    } else {
      TableView(label)
    }
  }
}

@Composable @androidx.compose.ui.UiComposable
fun TableColumn(
  label: String,
  width: Any? = null,
  share: Number? = null,
  minWidth: Any? = null,
  alignment: HAlign? = null,
  sort: TableSort? = null,
  onSort: (() -> Unit)? = null,
  prefix: (@Composable () -> Unit)? = null,
  modifier: Modifier = Modifier,
  hiddenBelow: Any? = null,
) = TableColumn({ TableText(label) }, width, share, minWidth, alignment, sort, onSort, prefix, modifier, hiddenBelow)

/**
 * `TableBody { TableRow(…)… }`: the rows, a hairline between each (none under the last: what follows the table owns that edge); while
 * it has none, its `emptyState` (a view, or a string in the quiet ink) fills a 160 band.
 */
@Composable @androidx.compose.ui.UiComposable
fun TableBody(
  vararg rows: @Composable () -> Unit,
  emptyState: (@Composable () -> Unit)? = null,
  emptyStateText: String? = null,
  modifier: Modifier = Modifier,
  content: (@Composable () -> Unit)? = null,
) {
  val hairline = Colors.border
  val marks = remember { ArrayList<Float>() }
  val inset = LocalTable.current?.inset == true
  val empty: (@Composable () -> Unit)? = emptyState ?: emptyStateText?.let { text ->
    { BasicText(text, style = rampStyle(Font.bodyMedium, Colors.muted)) }
  }
  // The empty band: 160 high, or the inset style's 40 above and below the state (12 at its sides).
  val band = if (inset) Modifier.padding(horizontal = 12.dp, vertical = 40.dp) else Modifier.height(160.dp)
  Layout(
    content = {
      if (empty != null) {
        Box(Modifier.layoutId(TableEmpty).fillMaxWidth().then(band), contentAlignment = Alignment.Center) {
          CompositionLocalProvider(LocalForeground provides Colors.muted) { empty() }
        }
      }
      for (row in rows) row()
      content?.invoke()
    },
    modifier = modifier.fillMaxWidth().drawBehind {
      // The inset style's hairlines start after the gutter.
      val from = if (inset) INSET_GUTTER.toPx() else 0f
      for (y in marks) drawRect(hairline, Offset(from, y), Size(size.width - from, 1.dp.toPx()))
    },
  ) { measurables, constraints ->
    val band = measurables.firstOrNull { it.layoutId === TableEmpty }
    val lines = measurables.filter { it.layoutId !== TableEmpty }
    // Its rows are its width; in an intrinsic query (no width) the widest row's.
    val width = constraints.fillWidth(measurables.maxOfOrNull { it.maxIntrinsicWidth(Constraints.Infinity) } ?: 0)
    val loose = Constraints(minWidth = width, maxWidth = width)
    marks.clear()
    if (lines.isEmpty()) {
      val p = band?.measure(loose)
      return@Layout layout(width, p?.height ?: 0) { p?.place(0, 0) }
    }
    val line = 1.dp.roundToPx()
    val placeables = lines.map { it.measure(loose) }
    var y = 0
    val ys = IntArray(placeables.size)
    placeables.forEachIndexed { i, p ->
      if (i > 0) {
        marks.add(y.toFloat())
        y += line
      }
      ys[i] = y
      y += p.height
    }
    layout(width, y) { placeables.forEachIndexed { i, p -> p.place(0, ys[i]) } }
  }
}

/** The empty band's slot in a body's layout. */
private object TableEmpty

/**
 * `TableRow(TableCell(…)…)`: one row on the table's columns. `selected` paints it on the muted fill (and tells TalkBack either way);
 * `onPress` makes it a press that takes the same fill while held (it opens its object).
 */
@Composable @androidx.compose.ui.UiComposable
fun TableRow(
  vararg cells: @Composable () -> Unit,
  selected: Boolean? = null,
  onPress: (() -> Unit)? = null,
  modifier: Modifier = Modifier,
  content: (@Composable () -> Unit)? = null,
) {
  val model = LocalTable.current
  val source = remember { MutableInteractionSource() }
  val pressed by source.collectIsPressedAsState()
  // The inset style paints no selection (a press still takes the fill).
  val chosen = selected == true && model?.inset != true
  val fill = if (chosen || (onPress != null && pressed)) Colors.mutedFill else Color.Transparent
  Layout(
    content = {
      for (cell in cells) cell()
      content?.invoke()
    },
    modifier = modifier
      .fillMaxWidth()
      .background(fill)
      .then(if (onPress != null) Modifier.clickable(interactionSource = source, indication = null, role = Role.Button) { onPress() } else Modifier)
      .then(if (selected != null) Modifier.semantics { this.selected = selected } else Modifier),
    measurePolicy = remember(model) { TableRowPolicy(model) },
  )
}

/** `TableCell(content)`: a string in the table's body type, or a view; it lines up with its column (its own layout wins). */
@Composable @androidx.compose.ui.UiComposable
fun TableCell(
  content: @Composable () -> Unit,
  width: Any? = null,
  share: Number? = null,
  minWidth: Any? = null,
  alignment: HAlign? = null,
  modifier: Modifier = Modifier,
) {
  Box(modifier.layoutId(TableCellSlot(TableTrack(width, share, minWidth, alignment))).then(cellInset()), contentAlignment = Alignment.CenterStart) {
    TableView(content)
  }
}

@Composable @androidx.compose.ui.UiComposable
fun TableCell(
  text: String,
  width: Any? = null,
  share: Number? = null,
  minWidth: Any? = null,
  alignment: HAlign? = null,
  modifier: Modifier = Modifier,
) = TableCell({ TableText(text) }, width, share, minWidth, alignment, modifier)

@Composable @androidx.compose.ui.UiComposable
fun TableCell(
  value: Number,
  width: Any? = null,
  share: Number? = null,
  minWidth: Any? = null,
  alignment: HAlign? = null,
  modifier: Modifier = Modifier,
) = TableCell(value.toString(), width, share, minWidth, alignment, modifier)
