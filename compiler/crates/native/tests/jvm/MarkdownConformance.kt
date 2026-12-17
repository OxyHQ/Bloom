// The Markdown parser (runtime/android/so/oxy/bloom/ui/MarkdownParser.kt) on the JVM: the blocks and
// spans a chat reply is read as, a text still arriving (`streaming`) closed as it will close.
import so.oxy.bloom.ui.MdAlign
import so.oxy.bloom.ui.MdBlock
import so.oxy.bloom.ui.MdInline
import so.oxy.bloom.ui.parseInlines
import so.oxy.bloom.ui.parseMarkdown

private var failed = 0

private fun check(what: String, got: Any?, want: Any?) {
  if (got != want) {
    failed++
    println("markdown: $what is $got, expected $want")
  }
}

private fun plain(text: String) = MdInline.Plain(text)

fun main() {
  // Blocks: a heading, a paragraph with spans, a list, a fenced code block with its language, a quote, a rule.
  val blocks = parseMarkdown(
    "# Title\n\nSome **bold**, *soft* and `code` with [a link](https://oxy.so).\n\n- one\n- two\n  - nested\n\n1. first\n2. second\n\n```swift\nlet x = 1\n\nlet y = 2\n```\n\n> quoted\n> text\n\n---\n",
  )
  check("the block kinds", blocks.map { it::class.simpleName }, listOf("Heading", "Paragraph", "Items", "Items", "CodeBlock", "Quote", "Rule"))
  check("a heading", blocks[0], MdBlock.Heading(1, listOf(plain("Title"))))
  check(
    "a paragraph's spans",
    (blocks[1] as MdBlock.Paragraph).inlines,
    listOf(
      plain("Some "), MdInline.Strong(listOf(plain("bold"))), plain(", "), MdInline.Emphasis(listOf(plain("soft"))), plain(" and "),
      MdInline.Code("code"), plain(" with "), MdInline.Link(listOf(plain("a link")), "https://oxy.so"), plain("."),
    ),
  )
  val bullets = blocks[2] as MdBlock.Items
  check("a bullet list", bullets.ordered to bullets.items.size, false to 2)
  check("a nested list", bullets.items[1].map { it::class.simpleName }, listOf("Paragraph", "Items"))
  val numbers = blocks[3] as MdBlock.Items
  check("an ordered list", Triple(numbers.ordered, numbers.start, numbers.items.size), Triple(true, 1, 2))
  check("a code block keeps its blank line and names its language", blocks[4], MdBlock.CodeBlock("let x = 1\n\nlet y = 2", "swift"))
  check("a quote's blocks", blocks[5], MdBlock.Quote(listOf(MdBlock.Paragraph(listOf(plain("quoted text"))))))
  // Soft breaks are spaces, a trailing backslash or two spaces break the line.
  check("a soft break", (parseMarkdown("one\ntwo")[0] as MdBlock.Paragraph).inlines, listOf(plain("one two")))
  check("a hard break", (parseMarkdown("one\\\ntwo")[0] as MdBlock.Paragraph).inlines, listOf(plain("one"), MdInline.Break, plain("two")))
  // Escapes and what is not a span.
  check("an escape", parseInlines("2 \\* 3 \\* 4"), listOf(plain("2 * 3 * 4")))
  check("snake_case is not emphasis", parseInlines("a snake_case_name"), listOf(plain("a snake_case_name")))
  check("a lone star is text", parseInlines("5 * 3"), listOf(plain("5 * 3")))
  // A text still arriving is drawn as it will close.
  check("an open code fence closes at the end", parseMarkdown("```kotlin\nval a = 1", true)[0], MdBlock.CodeBlock("val a = 1", "kotlin"))
  check("an open strong closes at the end", parseInlines("so **bold and", true), listOf(plain("so "), MdInline.Strong(listOf(plain("bold and")))))
  check("an open code span closes at the end", parseInlines("run `ls -", true), listOf(plain("run "), MdInline.Code("ls -")))
  check("an unfinished link is its text", parseInlines("see [the docs](https://ox", true), listOf(plain("see "), plain("the docs")))
  check("without streaming an open strong is text", parseInlines("so **bold"), listOf(plain("so **bold")))
  // GFM tables, read as the DOM's parser reads them: the header, each column's alignment, rows filled or cut to the header's width,
  // an escaped pipe inside a cell, spans in cells, and a table that interrupts a paragraph and ends at a blank line.
  val table = parseMarkdown(
    "Plans:\n| Plan | Price | Seats |\n|:-----|------:|:-----:|\n| **Pro** | 10 € | 5 |\n| Team \\| Org | 30 €\n| A | B | C | D |\n\nAfter.",
  )
  check("a table interrupts a paragraph", table.map { it::class.simpleName }, listOf("Paragraph", "Table", "Paragraph"))
  val grid = table[1] as MdBlock.Table
  check("a table's alignments", grid.align, listOf(MdAlign.left, MdAlign.right, MdAlign.center))
  check("a table's header", grid.header, listOf(listOf(plain("Plan")), listOf(plain("Price")), listOf(plain("Seats"))))
  check("a cell's spans", grid.rows[0][0], listOf(MdInline.Strong(listOf(plain("Pro")))))
  check("an escaped pipe stays in its cell", grid.rows[1][0], listOf(plain("Team | Org")))
  check("a short row is filled", grid.rows[1].size to grid.rows[1][2], 3 to emptyList<MdInline>())
  check("a long row is cut", grid.rows[2].size, 3)
  check("no alignment is the line's start", (parseMarkdown("a | b\n--- | ---\n1 | 2")[0] as MdBlock.Table).align, listOf(null, null))
  check("a pipe with no delimiter row is a paragraph", parseMarkdown("a | b\nc | d")[0]::class.simpleName, "Paragraph")
  check("a delimiter of another width is no table", parseMarkdown("a | b\n--- | --- | ---")[0]::class.simpleName, "Paragraph")
  check(
    "a table still arriving closes its last row's spans",
    (parseMarkdown("a | b\n--|--\n1 | **bo", true)[0] as MdBlock.Table).rows[0][1],
    listOf(MdInline.Strong(listOf(plain("bo")))),
  )
  println("markdown (Kotlin backend, JVM): $failed failure(s)")
  if (failed > 0) kotlin.system.exitProcess(1)
}
