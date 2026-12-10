// Markdown as blocks and spans (the CommonMark a chat's text uses), with no UI in it: `Markdown`
// draws these, and a JVM program checks them (`tests/jvm/markdown`). A text still arriving
// (`streaming`) closes what it left open as it will close: a code fence to the end of the text, a
// `**` to the end of its line.
package so.oxy.bloom.ui

sealed interface MdInline {
  data class Plain(val text: String) : MdInline
  data class Strong(val children: List<MdInline>) : MdInline
  data class Emphasis(val children: List<MdInline>) : MdInline
  data class Strike(val children: List<MdInline>) : MdInline
  data class Code(val text: String) : MdInline
  data class Link(val children: List<MdInline>, val url: String) : MdInline
  data object Break : MdInline
}

sealed interface MdBlock {
  data class Heading(val level: Int, val inlines: List<MdInline>) : MdBlock
  data class Paragraph(val inlines: List<MdInline>) : MdBlock
  data class CodeBlock(val code: String, val language: String?) : MdBlock
  data class Items(val ordered: Boolean, val start: Int, val items: List<List<MdBlock>>) : MdBlock
  data class Quote(val blocks: List<MdBlock>) : MdBlock
  data object Rule : MdBlock
}

private val fence = Regex("^ {0,3}(`{3,}|~{3,})\\s*([^`\\s]*)[^`]*$")
private val heading = Regex("^ {0,3}(#{1,6})(?:\\s+(.*?))?(?:\\s+#+)?\\s*$")
private val rule = Regex("^ {0,3}([-*_])(?:\\s*\\1){2,}\\s*$")
private val marker = Regex("^( {0,3})([-*+]|\\d{1,9}[.)])(\\s+)(.*)$")

private fun startsBlock(line: String): Boolean =
  fence.matches(line) || heading.matches(line) || rule.matches(line) || line.trimStart().startsWith(">") || marker.matches(line)

fun parseMarkdown(source: String, streaming: Boolean = false): List<MdBlock> =
  blocks(source.replace("\r\n", "\n").split("\n"), streaming)

private fun blocks(lines: List<String>, streaming: Boolean): List<MdBlock> {
  val out = mutableListOf<MdBlock>()
  var i = 0
  while (i < lines.size) {
    val line = lines[i]
    if (line.isBlank()) { i++; continue }
    fence.matchEntire(line)?.let { open ->
      val ticks = open.groupValues[1]
      val code = mutableListOf<String>()
      i++
      while (i < lines.size && !(lines[i].trim().startsWith(ticks) && lines[i].trim().all { it == ticks[0] })) { code.add(lines[i]); i++ }
      i++ // the closing fence (an unclosed one ends with the text)
      out.add(MdBlock.CodeBlock(code.joinToString("\n"), open.groupValues[2].ifEmpty { null }))
      continue
    }
    heading.matchEntire(line)?.let { h ->
      out.add(MdBlock.Heading(h.groupValues[1].length, inlines(h.groupValues[2], streaming)))
      i++
      continue
    }
    if (rule.matches(line)) { out.add(MdBlock.Rule); i++; continue }
    if (line.trimStart().startsWith(">")) {
      val quoted = mutableListOf<String>()
      while (i < lines.size && lines[i].trimStart().startsWith(">")) {
        quoted.add(lines[i].trimStart().removePrefix(">").removePrefix(" "))
        i++
      }
      out.add(MdBlock.Quote(blocks(quoted, streaming)))
      continue
    }
    marker.matchEntire(line)?.let { first ->
      val ordered = first.groupValues[2][0].isDigit()
      val start = if (ordered) first.groupValues[2].dropLast(1).toInt() else 1
      val items = mutableListOf<List<MdBlock>>()
      while (i < lines.size) {
        val m = marker.matchEntire(lines[i]) ?: break
        if (m.groupValues[2][0].isDigit() != ordered) break
        // The item's own lines: its first, then what is indented under it or lazily continues it.
        val width = m.groupValues[1].length + m.groupValues[2].length + m.groupValues[3].length
        val body = mutableListOf(m.groupValues[4])
        i++
        while (i < lines.size) {
          val next = lines[i]
          if (next.isBlank()) {
            // A blank line stays in the item only when what follows is indented under it.
            val after = lines.drop(i + 1).firstOrNull { it.isNotBlank() }
            if (after != null && after.length - after.trimStart().length >= width) { body.add(""); i++; continue }
            break
          }
          val indent = next.length - next.trimStart().length
          if (indent >= width) body.add(next.drop(width.coerceAtMost(indent)))
          else if (indent >= 2 && marker.matches(next)) body.add(next.trimStart())
          else if (!startsBlock(next) && body.last().isNotBlank()) body.add(next)
          else break
          i++
        }
        items.add(blocks(body, streaming))
        // Blank lines between items of one list.
        while (i < lines.size && lines[i].isBlank() && lines.drop(i + 1).firstOrNull { it.isNotBlank() }?.let { marker.matches(it) } == true) i++
      }
      out.add(MdBlock.Items(ordered, start, items))
      continue
    }
    val paragraph = mutableListOf<String>()
    while (i < lines.size && lines[i].isNotBlank() && (paragraph.isEmpty() || !startsBlock(lines[i]))) { paragraph.add(lines[i]); i++ }
    out.add(MdBlock.Paragraph(inlines(paragraph.joinToString("\n") { it.trim() }, streaming, paragraph)))
  }
  return out
}

/** The spans of one text (`InlineMarkdown`'s source). */
fun parseInlines(source: String, streaming: Boolean = false): List<MdInline> = inlines(source, streaming)

private fun inlines(text: String, streaming: Boolean, hardBreaks: List<String> = emptyList()): List<MdInline> {
  // A paragraph's line that ends in two spaces or a backslash breaks the line; any other newline is a space.
  val marked = if (hardBreaks.size > 1) {
    hardBreaks.mapIndexed { index, line ->
      when {
        index == hardBreaks.lastIndex -> line.trim()
        line.endsWith("  ") || line.endsWith("\\") -> line.trimEnd().removeSuffix("\\") + "\u0000"
        else -> line.trim() + " "
      }
    }.joinToString("")
  } else text
  return spans(marked, streaming)
}

private fun spans(s: String, streaming: Boolean): List<MdInline> {
  val out = mutableListOf<MdInline>()
  val plain = StringBuilder()
  fun flush() { if (plain.isNotEmpty()) { out.add(MdInline.Plain(plain.toString())); plain.clear() } }
  var i = 0
  while (i < s.length) {
    val c = s[i]
    when {
      c == '\u0000' -> { flush(); out.add(MdInline.Break); i++ }
      c == '\\' && i + 1 < s.length && s[i + 1] in "\\`*_{}[]()#+-.!~>|" -> { plain.append(s[i + 1]); i += 2 }
      c == '`' -> {
        var ticks = 1
        while (i + ticks < s.length && s[i + ticks] == '`') ticks++
        val fence = "`".repeat(ticks)
        val close = s.indexOf(fence, i + ticks)
        if (close < 0 && !streaming) { plain.append(fence); i += ticks }
        else {
          flush()
          val end = if (close < 0) s.length else close
          out.add(MdInline.Code(s.substring(i + ticks, end).trim().ifEmpty { s.substring(i + ticks, end) }))
          i = if (close < 0) s.length else close + ticks
        }
      }
      (c == '*' || c == '_') && s.startsWith("$c$c", i) -> {
        val close = closing(s, "$c$c", i + 2)
        if (close < 0 && !streaming) { plain.append("$c$c"); i += 2 }
        else { flush(); val end = if (close < 0) s.length else close; out.add(MdInline.Strong(spans(s.substring(i + 2, end), streaming))); i = if (close < 0) s.length else close + 2 }
      }
      (c == '*' || c == '_') && wordEdge(s, i, c) -> {
        val close = closing(s, c.toString(), i + 1)
        if (close < 0 && !streaming) { plain.append(c); i++ }
        else { flush(); val end = if (close < 0) s.length else close; out.add(MdInline.Emphasis(spans(s.substring(i + 1, end), streaming))); i = if (close < 0) s.length else close + 1 }
      }
      c == '~' && s.startsWith("~~", i) -> {
        val close = closing(s, "~~", i + 2)
        if (close < 0 && !streaming) { plain.append("~~"); i += 2 }
        else { flush(); val end = if (close < 0) s.length else close; out.add(MdInline.Strike(spans(s.substring(i + 2, end), streaming))); i = if (close < 0) s.length else close + 2 }
      }
      c == '[' -> {
        val label = s.indexOf(']', i + 1)
        if (label > 0 && s.startsWith("](", label)) {
          val end = s.indexOf(')', label + 2)
          if (end > 0) {
            flush()
            out.add(MdInline.Link(spans(s.substring(i + 1, label), streaming), s.substring(label + 2, end).trim().substringBefore(' ')))
            i = end + 1
            continue
          }
        }
        // An unfinished link (`[text](ht`): its label as the text it will be.
        if (streaming && label > 0 && s.startsWith("](", label)) { flush(); out.addAll(spans(s.substring(i + 1, label), streaming)); i = s.length; continue }
        plain.append(c); i++
      }
      c == '<' && (s.startsWith("<http://", i) || s.startsWith("<https://", i)) && s.indexOf('>', i) > 0 -> {
        val end = s.indexOf('>', i)
        flush(); val url = s.substring(i + 1, end); out.add(MdInline.Link(listOf(MdInline.Plain(url)), url)); i = end + 1
      }
      else -> { plain.append(c); i++ }
    }
  }
  flush()
  return out
}

/** Where `mark` closes, after [from]: not escaped, and not the start of a longer run of its character. */
private fun closing(s: String, mark: String, from: Int): Int {
  var i = from
  while (i < s.length) {
    if (s[i] == '\\') { i += 2; continue }
    if (s.startsWith(mark, i) && i > from && !s[i - 1].isWhitespace() && (mark.length > 1 || s.getOrNull(i + 1) != mark[0])) return i
    i++
  }
  return -1
}

/** Whether a single `*` or `_` at [i] can open emphasis: text follows it, and an `_` is not inside a word. */
private fun wordEdge(s: String, i: Int, c: Char): Boolean {
  val next = s.getOrNull(i + 1) ?: return false
  if (next.isWhitespace() || next == c) return false
  if (c == '_' && i > 0 && s[i - 1].isLetterOrDigit()) return false
  return true
}
