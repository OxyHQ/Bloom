// `Markdown(source)`: Bloom's `Markdown` as blocks drawn in the page's own colours (headings,
// paragraphs, lists, quotes, rules, code blocks and tables), its spans as the runs of a `Text` (strong, emphasis,
// strike, code, links). The parser is `MarkdownParser.kt`. A link opens outside the app unless
// `.onLinkPress` says what it does; `.streaming()` draws a text still arriving as it will close.
package so.oxy.bloom.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** The ramp a `Markdown` is set in: `.size(.sm)`, `.md` (default) or `.lg`. */
enum class MarkdownSize(val body: TextStyle, val code: Float) {
  sm(Font.caption1, 11f),
  md(Font.body, 13f),
  lg(Font.headline, 14f),
}

/** The runs of [inlines] under [style]: what a `Text` draws, a link by [open]. */
private fun runs(
  inlines: List<MdInline>,
  link: Color,
  codeFill: Color,
  open: (String) -> Unit,
  strong: Boolean = false,
  italic: Boolean = false,
  strike: Boolean = false,
  url: String? = null,
): List<TextRun> = inlines.flatMap { inline ->
  when (inline) {
    is MdInline.Plain -> listOf(
      TextRun(
        inline.text,
        color = if (url != null) link else null,
        weight = if (strong) FontWeight.SemiBold else null,
        underline = url != null,
        italic = italic,
        strike = strike,
        onPress = url?.let { target -> { open(target) } },
      ),
    )
    is MdInline.Code -> listOf(TextRun(inline.text, monospace = true, background = codeFill, color = if (url != null) link else null, onPress = url?.let { target -> { open(target) } }))
    is MdInline.Break -> listOf(TextRun("\n"))
    is MdInline.Strong -> runs(inline.children, link, codeFill, open, true, italic, strike, url)
    is MdInline.Emphasis -> runs(inline.children, link, codeFill, open, strong, true, strike, url)
    is MdInline.Strike -> runs(inline.children, link, codeFill, open, strong, italic, true, url)
    is MdInline.Link -> runs(inline.children, link, codeFill, open, strong, italic, strike, inline.url)
  }
}

@Composable @androidx.compose.ui.UiComposable
fun Markdown(
  source: String,
  streaming: Boolean = false,
  size: MarkdownSize = MarkdownSize.md,
  onLinkPress: ((String) -> Unit)? = null,
  modifier: Modifier = Modifier,
) {
  val blocks = remember(source, streaming) { parseMarkdown(source, streaming) }
  val uri = androidx.compose.ui.platform.LocalUriHandler.current
  val open: (String) -> Unit = onLinkPress ?: { url -> runCatching { uri.openUri(url) }; Unit }
  Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
    for (block in blocks) MarkdownBlock(block, size, open, Colors.foreground)
  }
}

@Composable @androidx.compose.ui.UiComposable
private fun MarkdownBlock(block: MdBlock, size: MarkdownSize, open: (String) -> Unit, ink: Color) {
  val link = Colors.primaryText
  val codeFill = Colors.mutedFill
  when (block) {
    is MdBlock.Paragraph -> Text(runs(block.inlines, link, codeFill, open), font = size.body, foreground = ink)
    is MdBlock.Heading -> {
      val font = when (block.level) {
        1 -> Font.title3Semibold
        2 -> Font.headlineSemibold
        else -> Font.headlineMedium
      }
      Text(runs(block.inlines, link, codeFill, open), font = font, foreground = ink, modifier = Modifier.padding(top = 4.dp))
    }
    is MdBlock.CodeBlock -> Column(
      Modifier.fillMaxWidth().clip(RoundedCornerShape(8.dp)).background(Colors.mutedFill).padding(12.dp),
      verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
      if (block.language != null) Text(block.language, font = Font.caption1, foreground = Colors.muted)
      Box(Modifier.horizontalScroll(rememberScrollState())) {
        Text(
          listOf(TextRun(block.code, monospace = true)),
          font = TextStyle(fontSize = size.code.sp, lineHeight = (size.code + 6).sp),
          foreground = ink,
        )
      }
    }
    is MdBlock.Items -> Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
      block.items.forEachIndexed { index, item ->
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
          Text(
            if (block.ordered) "${block.start + index}." else "•",
            font = size.body,
            foreground = Colors.muted,
            monospacedDigit = true,
            modifier = Modifier.width(if (block.ordered) 24.dp else 12.dp),
          )
          Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            for (inner in item) MarkdownBlock(inner, size, open, ink)
          }
        }
      }
    }
    is MdBlock.Quote -> Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
      Box(Modifier.width(3.dp).fillMaxHeight().clip(RoundedCornerShape(2.dp)).background(Colors.border))
      Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        for (inner in block.blocks) MarkdownBlock(inner, size, open, Colors.muted)
      }
    }
    MdBlock.Rule -> Box(Modifier.fillMaxWidth().height(1.dp).background(Colors.border))
    is MdBlock.Table -> MarkdownTable(block, size, open, ink, link, codeFill)
  }
}

/** A table's narrowest column, as the DOM's `.bl-md-cell` (`min-width: 96px`). */
private val TABLE_MIN_COLUMN = 96.dp

/**
 * A GFM table as the DOM draws it (`markdown.ts`, `.bl-md-table`): a 1-wide border round it at an 8 corner, the header row on the
 * surface fill in semibold, a 1 rule above each other row, each cell padded 10 across and 6 down, its spans aligned as its column's
 * delimiter says. The columns share the width the table is given, never narrower than 96 each; wider than its room, the table
 * scrolls sideways inside its own box, so a long row never pushes the reply past the column.
 */
@Composable @androidx.compose.ui.UiComposable
private fun MarkdownTable(block: MdBlock.Table, size: MarkdownSize, open: (String) -> Unit, ink: Color, link: Color, codeFill: Color) {
  val columns = block.header.size.coerceAtLeast(1)
  BoxWithConstraints(Modifier.fillMaxWidth()) {
    // Unbounded (inside a sideways scroll of the app's own), each column takes its narrowest.
    // The border is inside the table's box (`box-sizing: border-box`), so the columns share what is left of the width.
    val column = if (constraints.hasBoundedWidth) maxOf(TABLE_MIN_COLUMN, (maxWidth - 2.dp) / columns) else TABLE_MIN_COLUMN
    val shape = RoundedCornerShape(8.dp)
    Box(Modifier.horizontalScroll(rememberScrollState())) {
      Column(Modifier.width(column * columns + 2.dp).clip(shape).border(1.dp, Colors.border, shape).padding(1.dp)) {
        MarkdownTableRow(block.header, block.align, column, header = true, size, open, ink, link, codeFill)
        for (cells in block.rows) MarkdownTableRow(cells, block.align, column, header = false, size, open, ink, link, codeFill)
      }
    }
  }
}

/** One row of a table: the header's on the surface fill in semibold, any other under a 1 rule. */
@Composable @androidx.compose.ui.UiComposable
private fun MarkdownTableRow(
  cells: List<List<MdInline>>,
  aligns: List<MdAlign?>,
  column: androidx.compose.ui.unit.Dp,
  header: Boolean,
  size: MarkdownSize,
  open: (String) -> Unit,
  ink: Color,
  link: Color,
  codeFill: Color,
) {
  val rule = Colors.border
  Row(if (header) Modifier.fillMaxWidth().background(Colors.surface) else Modifier.fillMaxWidth().drawBehindTopRule(rule).padding(top = 1.dp)) {
    cells.forEachIndexed { index, cell ->
      val align = when (aligns.getOrNull(index)) {
        MdAlign.left -> TextAlignment.left
        MdAlign.center -> TextAlignment.center
        MdAlign.right -> TextAlignment.right
        null -> null
      }
      Text(
        runs(cell, link, codeFill, open),
        font = size.body,
        weight = if (header) FontWeight.SemiBold else null,
        foreground = ink,
        textAlign = align,
        modifier = Modifier.width(column).padding(horizontal = 10.dp, vertical = 6.dp),
      )
    }
  }
}

/** The 1-wide rule above a table's row (the DOM's `border-top`), drawn in the row's own box. */
private fun Modifier.drawBehindTopRule(color: Color): Modifier = this.then(
  Modifier.drawBehind { drawRect(color, size = androidx.compose.ui.geometry.Size(size.width, 1.dp.toPx())) },
)

/**
 * `Text(InlineMarkdown(source))`: the spans of [source] as the runs of the `Text` it is in (strong,
 * emphasis, strike, code, links), a link by [onLinkPress] or outside the app. [streaming] closes what a
 * text still arriving left open.
 */
@Composable @androidx.compose.ui.UiComposable
fun inlineMarkdownRuns(source: String, streaming: Boolean = false, onLinkPress: ((String) -> Unit)? = null): List<TextRun> {
  val uri = androidx.compose.ui.platform.LocalUriHandler.current
  val open: (String) -> Unit = onLinkPress ?: { url -> runCatching { uri.openUri(url) }; Unit }
  val link = Colors.primaryText
  val codeFill = Colors.mutedFill
  return remember(source, streaming, link, codeFill) { runs(parseInlines(source, streaming), link, codeFill, open) }
}
