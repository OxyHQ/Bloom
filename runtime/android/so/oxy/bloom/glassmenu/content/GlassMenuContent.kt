package so.oxy.bloom.glassmenu.content

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Typeface
import android.text.TextPaint
import android.text.TextUtils
import android.view.View
import androidx.core.graphics.PathParser
import so.oxy.bloom.glassmenu.records.GlassMenuItem
import so.oxy.bloom.glassmenu.render.GlassTokens
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.min

private object Metrics {
  const val MinimumWidth = 250f
  const val ContentInsetY = 10f
  const val PlateInsetX = 8f
  const val RowHeight = 42f
  const val SubtitleExtra = 16f
  const val SeparatorBlock = 21f
  const val SeparatorInset = 24f
  const val HeadingHeight = 30f
  const val CheckCenter = 28f
  const val LeadingWithCheck = 44f
  const val IconCenterWithCheck = 55f
  const val TextAfterIconWithCheck = 80f
  const val LeadingPlain = 28f
  const val IconCenterPlain = 40f
  const val TextAfterIconPlain = 64f
  const val TrailingInset = 24f
  const val TitleSize = 17f
  const val SubtitleSize = 13f
  const val IconSize = 19.5f
  // Action row (the top row of icon actions): row height, icon size and title size, as the web layout.
  const val ActionRowHeight = 64f
  const val ActionIconSize = 22f
  const val ActionTitleSize = 12f
  const val ActionIconTop = 10f
  const val ActionTitleBottom = 10f
}
internal class GlassMenuContent(
  private val context: Context,
  private val density: Float,
  private val iconView: (Int) -> View?,
) {
  /** A row's title size and height, in dp: the host's ([so.oxy.bloom.glassmenu.records.GlassMenuLook]), set before the items. */
  var titleSize = Metrics.TitleSize
  var rowHeight = Metrics.RowHeight
  var iconWell = 0f
  var separatorBlock = Metrics.SeparatorBlock
  var headingHeight = Metrics.HeadingHeight
  private val titlePaint = TextPaint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG)
  private val subtitlePaint = TextPaint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG)
  private val strokePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    style = Paint.Style.STROKE
    strokeCap = Paint.Cap.ROUND
    strokeJoin = Paint.Join.ROUND
  }
  private val fillPaint = Paint(Paint.ANTI_ALIAS_FLAG)
  private val actionPaint = TextPaint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG).apply {
    textAlign = Paint.Align.CENTER
  }
  private val iconMatrix = Matrix()
  private val iconPath = Path()
  private var reservesCheck = false

  var rows: List<GlassRow> = emptyList()
    private set
  var width = 0f
    private set
  var height = 0f
    private set
  var dark = true
  // The theme's row ink (null channels keep the built-in colours).
  var ink: so.oxy.bloom.glassmenu.records.GlassMenuConfigRecord? = null
  // Alpha of the whole content: the submenu navigation fades the level in (RowsRevealSpring).
  var contentAlpha = 1f

  // Forces the check column (the parent menu's), so the header row is laid out exactly as the row it came from.
  var forceCheckColumn: Boolean? = null
  val reservesCheckColumn: Boolean get() = reservesCheck

  // `back`: the submenu being shown (its header row returns to the parent panel), null at the root.
  fun setItems(items: List<GlassMenuItem>, requestedWidth: Float?, maximumWidth: Float, fontFamily: String?, back: GlassMenuItem? = null) {
    val typeface = resolveTypeface(fontFamily)
    val fontScale = min(context.resources.configuration.fontScale, 1.35f)
    titlePaint.typeface = typeface
    subtitlePaint.typeface = typeface
    titlePaint.textSize = titleSize * density * fontScale * FontFit
    subtitlePaint.textSize = Metrics.SubtitleSize * density * fontScale * FontFit
    titlePaint.letterSpacing = TitleTracking
    subtitlePaint.letterSpacing = 0f
    reservesCheck = forceCheckColumn ?: items.any { it.checked != null }
    val flat = ArrayList<GlassRow>()
    if (back != null) flat.add(GlassRow(back, 0, back = true))
    items.forEach { item ->
      val cells = item.actions
      if (cells != null) {
        cells.forEachIndexed { column, action ->
          flat.add(GlassRow(action, flat.size).apply {
            this.column = column
            columns = cells.size
          })
        }
      } else {
        flat.add(GlassRow(item, flat.size))
      }
    }
    val built: List<GlassRow> = flat
    actionPaint.typeface = typeface
    actionPaint.textSize = Metrics.ActionTitleSize * density * fontScale * FontFit

    var widest = Metrics.MinimumWidth * density
    for (row in built) {
      if (row.isSeparator || row.isAction) continue
      val paint = titlePaint
      val text = paint.measureText(row.item.title)
      val reserve = if (row.submenu || row.back) CHEVRON_RESERVE else 0f
      val needed = rowLeading(row) * density + text + (Metrics.TrailingInset + reserve) * density
      widest = max(widest, needed)
    }
    width = min(requestedWidth?.times(density) ?: ceil(widest), maximumWidth)

    var y = Metrics.ContentInsetY * density
    val rowScale = max(fontScale, 1f)
    var actionTop = y
    for (row in built) {
      if (row.isAction) {
        // The cells of one action row share its band; the band advances after the last cell.
        if (row.column == 0) actionTop = y
        val inset = Metrics.PlateInsetX * density
        val cellWidth = (width - 2 * inset) / row.columns
        val height = Metrics.ActionRowHeight * density
        row.rect.set(inset + row.column * cellWidth, actionTop, inset + (row.column + 1) * cellWidth, actionTop + height)
        if (row.column == row.columns - 1) y += height
        row.title = TextUtils.ellipsize(row.item.title, actionPaint, cellWidth - 8f * density, TextUtils.TruncateAt.END)
        continue
      }
      val rowHeight = when {
        row.isSeparator -> separatorBlock
        row.isHeading -> headingHeight * rowScale
        row.item.subtitle != null -> (rowHeight + Metrics.SubtitleExtra) * rowScale
        else -> rowHeight * rowScale
      } * density
      row.rect.set(Metrics.PlateInsetX * density, y, width - Metrics.PlateInsetX * density, y + rowHeight)
      y += rowHeight
      if (!row.isSeparator) {
        val available = width - rowLeading(row) * density - (Metrics.TrailingInset + (if (row.submenu || row.back) CHEVRON_RESERVE else 0f)) * density
        row.title = TextUtils.ellipsize(row.item.title, titlePaint, available, TextUtils.TruncateAt.END)
        row.subtitle = row.item.subtitle?.let { TextUtils.ellipsize(it, subtitlePaint, available, TextUtils.TruncateAt.END) }
      }
    }
    height = y + Metrics.ContentInsetY * density
    rows = built
  }

  private fun leading(item: GlassMenuItem): Float = when {
    item.heading -> if (reservesCheck) Metrics.LeadingWithCheck else Metrics.LeadingPlain
    !hasIcon(item) -> if (reservesCheck) Metrics.LeadingWithCheck else Metrics.LeadingPlain
    iconWell > 0f -> iconCenter() + iconWell / 2f + 12f
    reservesCheck -> Metrics.TextAfterIconWithCheck
    else -> Metrics.TextAfterIconPlain
  }

  private fun iconCenter(): Float = when {
    !reservesCheck -> Metrics.IconCenterPlain
    iconWell > 0f -> Metrics.LeadingWithCheck + iconWell / 2f
    else -> Metrics.IconCenterWithCheck
  }

  private fun hasIcon(item: GlassMenuItem) = item.icon != null || item.iconPath != null || item.iconSlot != null

  private fun resolveTypeface(family: String?): Typeface {
    if (family != null) {
      return GlassHostHooks.typeface(context, family) ?: Typeface.DEFAULT
    }
    return runCatching { Typeface.createFromAsset(context.assets, "fonts/Inter-Regular.ttf") }
      .getOrDefault(Typeface.DEFAULT)
  }

  fun rowAt(x: Float, y: Float): GlassRow? =
    rows.firstOrNull {
      it.selectable && y >= it.rect.top && y < it.rect.bottom &&
        // An action cell is hit within its column; every other row spans the layout width.
        (if (it.isAction) x >= it.rect.left && x <= it.rect.right else x >= 0f && x <= width)
    }

  fun nearestRow(x: Float, y: Float, slack: Float): GlassRow? {
    if (x < -slack || x > width + slack || y < -slack || y > height + slack) return null
    var best: GlassRow? = null
    var distance = Float.MAX_VALUE
    for (row in rows) {
      if (!row.selectable) continue
      var gap = when {
        y < row.rect.top -> row.rect.top - y
        y > row.rect.bottom -> y - row.rect.bottom
        else -> 0f
      }
      if (row.isAction) gap += when {
        x < row.rect.left -> row.rect.left - x
        x > row.rect.right -> x - row.rect.right
        else -> 0f
      }
      if (gap < distance) {
        distance = gap
        best = row
      }
    }
    return best
  }

  /**
   * The highlighted row: a layer of the menu's ink over the glass at [GlassTokens.StatePressed] (a finger on the row, a scrub), never an
   * opaque fill, its corners concentric inside the panel ([panelRadius] less the plate's inset, at most a pill's).
   */
  fun drawPlate(canvas: Canvas, plate: RectF, alpha: Float, strength: Float, panelRadius: Float) {
    if (alpha <= .001f) return
    val ink = ink?.textColor?.toArgb() ?: if (dark) Color.rgb(245, 245, 245) else Color.rgb(0, 0, 0)
    val opacity = (GlassTokens.StatePressed * alpha * strength).coerceIn(0f, 1f)
    fillPaint.shader = null
    fillPaint.color = Color.argb((opacity * 255f).toInt(), Color.red(ink), Color.green(ink), Color.blue(ink))
    val radius = min(plate.height() / 2f, max(0f, panelRadius - Metrics.PlateInsetX * density))
    canvas.drawRoundRect(plate, radius, radius, fillPaint)
  }

  // All rows, with the rows matching `skip` left out (the submenu's header is drawn by the submenu panel).
  fun draw(canvas: Canvas, scroll: Float, skip: ((GlassRow) -> Boolean)? = null) {
    canvas.save()
    canvas.translate(0f, -scroll)
    for (row in rows) {
      if (skip?.invoke(row) == true) continue
      drawRow(canvas, row, 0f)
    }
    canvas.restore()
  }

  // One row: its separator, text, icon, check and chevron. The same draw for every row, so a row that moves
  // (the submenu header) is drawn by the same code wherever it is. `chevronRotation` turns the trailing chevron
  // around its own centre.
  fun drawRow(canvas: Canvas, row: GlassRow, chevronRotation: Float) {
    val foreground = ink?.textColor?.toArgb() ?: if (dark) Color.argb(245, 255, 255, 255) else Color.argb(235, 0, 0, 0)
    val muted = ink?.mutedColor?.toArgb() ?: if (dark) Color.argb(153, 235, 235, 245) else Color.argb(153, 60, 60, 67)
    val destructive = ink?.destructiveColor?.toArgb() ?: if (dark) Color.rgb(255, 82, 84) else Color.rgb(220, 30, 48)
    if (row.isSeparator) {
      fillPaint.color = ink?.separatorColor?.toArgb() ?: if (dark) Color.argb(17, 255, 255, 255) else Color.argb(26, 0, 0, 0)
      val y = row.rect.centerY()
      val half = density / 2f
      canvas.drawRect(Metrics.SeparatorInset * density, y - half, width - Metrics.SeparatorInset * density, y + half, fillPaint)
      return
    }
    val alpha = if (row.item.disabled) .38f else 1f
    val base = if (row.item.destructive) destructive else foreground
    val color = withAlpha(base, alpha)
    if (row.isAction) {
      // One cell: the icon above the title, centred in the cell's column.
      val cx = row.rect.centerX()
      drawIcon(canvas, row.item.icon, row.item.iconPath, cx, row.rect.top + (Metrics.ActionIconTop + Metrics.ActionIconSize / 2f) * density, Metrics.ActionIconSize, color, 1.45f)
      actionPaint.color = color
      canvas.drawText(row.title, 0, row.title.length, cx, row.rect.bottom - Metrics.ActionTitleBottom * density, actionPaint)
      return
    }
    val left = rowLeading(row) * density
    if (row.isHeading) {
      subtitlePaint.color = muted
      val baseline = row.rect.bottom - 8f * density
      canvas.drawText(row.title, 0, row.title.length, left, baseline, subtitlePaint)
      return
    }
    val centerY = row.rect.centerY()
    if (row.item.checked == true) {
      drawIcon(canvas, "check", null, Metrics.CheckCenter * density, centerY, 13.5f, color, 1.9f)
    }
    if (hasIcon(row.item)) {
      val center = iconCenter() * density
      if (iconWell > 0f) {
        fillPaint.color = withAlpha(base, .08f * alpha)
        canvas.drawCircle(center, centerY, iconWell * density / 2f, fillPaint)
      }
      val slot = row.item.iconSlot
      if (slot != null) {
        drawIconView(canvas, slot, center, centerY, alpha)
      } else {
        drawIcon(canvas, row.item.icon, row.item.iconPath, center, centerY, if (iconWell > 0f) 22f else Metrics.IconSize, color, 1.45f)
      }
    }
    if (row.submenu || row.back) {
      drawIcon(canvas, "chevron", null, width - (Metrics.TrailingInset + 3f) * density, centerY, 18f, color, 1.6f, chevronRotation)
    }
    titlePaint.color = color
    val metrics = titlePaint.fontMetrics
    val subtitle = row.subtitle
    if (subtitle == null) {
      val baseline = centerY - (metrics.ascent + metrics.descent) / 2f
      canvas.drawText(row.title, 0, row.title.length, left, baseline, titlePaint)
    } else {
      canvas.drawText(row.title, 0, row.title.length, left, centerY - 2f * density, titlePaint)
      subtitlePaint.color = withAlpha(muted, alpha)
      canvas.drawText(subtitle, 0, subtitle.length, left, centerY + 16f * density, subtitlePaint)
    }
  }

  // The header row's title starts after its chevron column.
  private fun rowLeading(row: GlassRow): Float = leading(row.item)

  private fun withAlpha(color: Int, alpha: Float): Int =
    Color.argb((Color.alpha(color) * alpha * contentAlpha).toInt(), Color.red(color), Color.green(color), Color.blue(color))

  private fun drawIconView(canvas: Canvas, slot: Int, centerX: Float, centerY: Float, alpha: Float) {
    val view = iconView(slot) ?: return
    if (view.width == 0 || view.height == 0) return
    val save = if (alpha < 1f) {
      canvas.saveLayerAlpha(
        centerX - view.width / 2f, centerY - view.height / 2f,
        centerX + view.width / 2f, centerY + view.height / 2f, (alpha * 255f).toInt(),
      )
    } else canvas.save()
    canvas.translate(centerX - view.width / 2f, centerY - view.height / 2f)
    view.draw(canvas)
    canvas.restoreToCount(save)
  }

  private fun drawIcon(
    canvas: Canvas, name: String?, customPath: String?, centerX: Float, centerY: Float,
    size: Float, color: Int, weight: Float, rotation: Float = 0f,
  ) {
    val pixels = size * density
    val scale = pixels / 24f
    iconMatrix.setScale(scale, scale)
    iconMatrix.postTranslate(centerX - pixels / 2f, centerY - pixels / 2f)
    if (rotation != 0f) iconMatrix.postRotate(rotation, centerX, centerY)
    iconPath.reset()
    if (customPath != null) {
      val parsed = runCatching { PathParser.createPathFromPathData(customPath) }.getOrNull() ?: return
      parsed.transform(iconMatrix, iconPath)
      fillPaint.color = color
      canvas.drawPath(iconPath, fillPaint)
      return
    }
    val shape = GlassIcons.path(name ?: return) ?: return
    shape.transform(iconMatrix, iconPath)
    strokePaint.color = color
    strokePaint.strokeWidth = weight * density
    canvas.drawPath(iconPath, strokePaint)
  }

  private companion object {
    // Chevron column reserved at the trailing edge of a submenu row (dp).
    const val CHEVRON_RESERVE = 24f
    const val FontFit = .978f
    const val TitleTracking = -.012f
  }
}
