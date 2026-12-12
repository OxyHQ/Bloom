// `Markdown(source)`: Bloom's `Markdown` as blocks drawn in the page's own colours (headings,
// paragraphs, lists, quotes, rules and code blocks), its spans as the runs of a `Text` (strong, emphasis,
// strike, code, links). The parser is `MarkdownParser.kt`. A link opens outside the app unless
// `.onLinkPress` says what it does; `.streaming()` draws a text still arriving as it will close.
package so.oxy.bloom.ui

import androidx.compose.foundation.background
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
  }
}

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
