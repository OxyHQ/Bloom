// `Markdown(source)`: Bloom's `Markdown` as Android draws it (runtime/android/so/oxy/bloom/ui/Markdown.kt and
// MarkdownParser.kt): blocks in the page's own colours (headings, paragraphs, lists, quotes, rules and code blocks), its spans
// as the runs of one text (strong, emphasis, strike, code, links). A link opens outside the app unless `.onLinkPress` says what
// it does; `.streaming()` draws a text still arriving as it will close (a code fence to the end of the text, a `**` to the end
// of its line).
#if canImport(SwiftUI)
import SwiftUI
import Foundation

// ---- the parser (MarkdownParser.kt), no UI in it ------------------------------------------------

/// A span of a Markdown text.
enum MarkdownInline: Equatable, Sendable {
  case plain(String)
  case strong([MarkdownInline])
  case emphasis([MarkdownInline])
  case strike([MarkdownInline])
  case code(String)
  case link([MarkdownInline], url: String)
  case lineBreak
}

/// A block of a Markdown text.
enum MarkdownBlock: Equatable, Sendable {
  case heading(level: Int, inlines: [MarkdownInline])
  case paragraph([MarkdownInline])
  case codeBlock(code: String, language: String?)
  case items(ordered: Bool, start: Int, items: [[MarkdownBlock]])
  case quote([MarkdownBlock])
  case rule
}

/// A line pattern matched against a whole line, its groups ("" for a group that took no part, as Kotlin's `groupValues`).
private struct MarkdownLinePattern: @unchecked Sendable {
  let regex: NSRegularExpression
  init(_ pattern: String) { regex = try! NSRegularExpression(pattern: pattern) }

  func groups(_ line: String) -> [String]? {
    let ns = line as NSString
    guard let m = regex.firstMatch(in: line, range: NSRange(location: 0, length: ns.length)),
      m.range.location == 0, m.range.length == ns.length
    else { return nil }
    return (0..<m.numberOfRanges).map { index in
      let r = m.range(at: index)
      return r.location == NSNotFound ? "" : ns.substring(with: r)
    }
  }

  func matches(_ line: String) -> Bool { groups(line) != nil }
}

private let markdownFence = MarkdownLinePattern(#"^ {0,3}(`{3,}|~{3,})\s*([^`\s]*)[^`]*$"#)
private let markdownHeading = MarkdownLinePattern(#"^ {0,3}(#{1,6})(?:\s+(.*?))?(?:\s+#+)?\s*$"#)
private let markdownRule = MarkdownLinePattern(#"^ {0,3}([-*_])(?:\s*\1){2,}\s*$"#)
private let markdownMarker = MarkdownLinePattern(#"^( {0,3})([-*+]|\d{1,9}[.)])(\s+)(.*)$"#)

extension String {
  fileprivate var mdBlank: Bool { allSatisfy(\.isWhitespace) }
  fileprivate var mdTrimStart: String { String(drop(while: \.isWhitespace)) }
  fileprivate var mdTrimEnd: String {
    var s = Substring(self)
    while let last = s.last, last.isWhitespace { s = s.dropLast() }
    return String(s)
  }
  fileprivate var mdTrim: String { mdTrimStart.mdTrimEnd }
  fileprivate var mdIndent: Int { prefix(while: \.isWhitespace).count }
  fileprivate func mdRemovePrefix(_ p: String) -> String { hasPrefix(p) ? String(dropFirst(p.count)) : self }
  fileprivate func mdRemoveSuffix(_ p: String) -> String { hasSuffix(p) ? String(dropLast(p.count)) : self }
}

private func markdownStartsBlock(_ line: String) -> Bool {
  markdownFence.matches(line) || markdownHeading.matches(line) || markdownRule.matches(line) || line.mdTrimStart.hasPrefix(">")
    || markdownMarker.matches(line)
}

/// The blocks of a Markdown text (`parseMarkdown`).
func parseMarkdownBlocks(_ source: String, streaming: Bool = false) -> [MarkdownBlock] {
  markdownBlocks(source.replacingOccurrences(of: "\r\n", with: "\n").components(separatedBy: "\n"), streaming)
}

/// The spans of one text (`parseInlines`).
func parseMarkdownInlines(_ source: String, streaming: Bool = false) -> [MarkdownInline] {
  markdownInlines(source, streaming)
}

private func markdownBlocks(_ lines: [String], _ streaming: Bool) -> [MarkdownBlock] {
  var out: [MarkdownBlock] = []
  var i = 0
  func firstNonBlank(after index: Int) -> String? {
    var j = index + 1
    while j < lines.count {
      if !lines[j].mdBlank { return lines[j] }
      j += 1
    }
    return nil
  }
  while i < lines.count {
    let line = lines[i]
    if line.mdBlank { i += 1; continue }
    if let open = markdownFence.groups(line) {
      let ticks = open[1]
      let tick = ticks.first!
      var code: [String] = []
      i += 1
      while i < lines.count {
        let t = lines[i].mdTrim
        if t.hasPrefix(ticks) && t.allSatisfy({ $0 == tick }) { break }
        code.append(lines[i])
        i += 1
      }
      i += 1  // the closing fence (an unclosed one ends with the text)
      out.append(.codeBlock(code: code.joined(separator: "\n"), language: open[2].isEmpty ? nil : open[2]))
      continue
    }
    if let h = markdownHeading.groups(line) {
      out.append(.heading(level: h[1].count, inlines: markdownInlines(h[2], streaming)))
      i += 1
      continue
    }
    if markdownRule.matches(line) { out.append(.rule); i += 1; continue }
    if line.mdTrimStart.hasPrefix(">") {
      var quoted: [String] = []
      while i < lines.count && lines[i].mdTrimStart.hasPrefix(">") {
        quoted.append(lines[i].mdTrimStart.mdRemovePrefix(">").mdRemovePrefix(" "))
        i += 1
      }
      out.append(.quote(markdownBlocks(quoted, streaming)))
      continue
    }
    if let first = markdownMarker.groups(line) {
      let ordered = first[2].first!.isNumber
      let start = ordered ? Int(first[2].dropLast()) ?? 1 : 1
      var items: [[MarkdownBlock]] = []
      while i < lines.count {
        guard let m = markdownMarker.groups(lines[i]) else { break }
        if m[2].first!.isNumber != ordered { break }
        // The item's own lines: its first, then what is indented under it or lazily continues it.
        let width = m[1].count + m[2].count + m[3].count
        var body = [m[4]]
        i += 1
        while i < lines.count {
          let next = lines[i]
          if next.mdBlank {
            // A blank line stays in the item only when what follows is indented under it.
            if let after = firstNonBlank(after: i), after.mdIndent >= width { body.append(""); i += 1; continue }
            break
          }
          let indent = next.mdIndent
          if indent >= width {
            body.append(String(next.dropFirst(min(width, indent))))
          } else if indent >= 2 && markdownMarker.matches(next) {
            body.append(next.mdTrimStart)
          } else if !markdownStartsBlock(next) && !(body.last ?? "").mdBlank {
            body.append(next)
          } else {
            break
          }
          i += 1
        }
        items.append(markdownBlocks(body, streaming))
        // Blank lines between items of one list.
        while i < lines.count && lines[i].mdBlank, let after = firstNonBlank(after: i), markdownMarker.matches(after) { i += 1 }
      }
      out.append(.items(ordered: ordered, start: start, items: items))
      continue
    }
    var paragraph: [String] = []
    while i < lines.count && !lines[i].mdBlank && (paragraph.isEmpty || !markdownStartsBlock(lines[i])) {
      paragraph.append(lines[i])
      i += 1
    }
    out.append(.paragraph(markdownInlines(paragraph.map(\.mdTrim).joined(separator: "\n"), streaming, hardBreaks: paragraph)))
  }
  return out
}

private func markdownInlines(_ text: String, _ streaming: Bool, hardBreaks: [String] = []) -> [MarkdownInline] {
  // A paragraph's line that ends in two spaces or a backslash breaks the line; any other newline is a space.
  let marked: String
  if hardBreaks.count > 1 {
    marked = hardBreaks.enumerated().map { index, line in
      if index == hardBreaks.count - 1 { return line.mdTrim }
      if line.hasSuffix("  ") || line.hasSuffix("\\") { return line.mdTrimEnd.mdRemoveSuffix("\\") + "\u{0}" }
      return line.mdTrim + " "
    }.joined()
  } else {
    marked = text
  }
  return markdownSpans(Array(marked), streaming)
}

private let markdownEscapable: Set<Character> = Set("\\`*_{}[]()#+-.!~>|")

private func mdStarts(_ s: [Character], _ mark: [Character], at i: Int) -> Bool {
  guard i >= 0, i + mark.count <= s.count else { return false }
  for k in 0..<mark.count where s[i + k] != mark[k] { return false }
  return true
}

private func mdIndex(_ s: [Character], of mark: [Character], from: Int) -> Int {
  var i = max(0, from)
  while i + mark.count <= s.count {
    if mdStarts(s, mark, at: i) { return i }
    i += 1
  }
  return -1
}

private func mdText(_ s: [Character], _ from: Int, _ to: Int) -> String { from < to ? String(s[from..<to]) : "" }

private func markdownSpans(_ s: [Character], _ streaming: Bool) -> [MarkdownInline] {
  var out: [MarkdownInline] = []
  var plain = ""
  func flush() {
    if !plain.isEmpty { out.append(.plain(plain)); plain = "" }
  }
  let n = s.count
  var i = 0
  while i < n {
    let c = s[i]
    if c == "\u{0}" {
      flush(); out.append(.lineBreak); i += 1
    } else if c == "\\" && i + 1 < n && markdownEscapable.contains(s[i + 1]) {
      plain.append(s[i + 1]); i += 2
    } else if c == "`" {
      var ticks = 1
      while i + ticks < n && s[i + ticks] == "`" { ticks += 1 }
      let fence = [Character](repeating: "`", count: ticks)
      let close = mdIndex(s, of: fence, from: i + ticks)
      if close < 0 && !streaming {
        plain.append(String(fence)); i += ticks
      } else {
        flush()
        let end = close < 0 ? n : close
        let inner = mdText(s, i + ticks, end)
        let trimmed = inner.mdTrim
        out.append(.code(trimmed.isEmpty ? inner : trimmed))
        i = close < 0 ? n : close + ticks
      }
    } else if (c == "*" || c == "_") && mdStarts(s, [c, c], at: i) {
      let close = markdownClosing(s, [c, c], i + 2)
      if close < 0 && !streaming {
        plain.append(c); plain.append(c); i += 2
      } else {
        flush()
        let end = close < 0 ? n : close
        out.append(.strong(markdownSpans(Array(s[(i + 2)..<max(i + 2, end)]), streaming)))
        i = close < 0 ? n : close + 2
      }
    } else if (c == "*" || c == "_") && markdownWordEdge(s, i, c) {
      let close = markdownClosing(s, [c], i + 1)
      if close < 0 && !streaming {
        plain.append(c); i += 1
      } else {
        flush()
        let end = close < 0 ? n : close
        out.append(.emphasis(markdownSpans(Array(s[(i + 1)..<max(i + 1, end)]), streaming)))
        i = close < 0 ? n : close + 1
      }
    } else if c == "~" && mdStarts(s, ["~", "~"], at: i) {
      let close = markdownClosing(s, ["~", "~"], i + 2)
      if close < 0 && !streaming {
        plain.append("~~"); i += 2
      } else {
        flush()
        let end = close < 0 ? n : close
        out.append(.strike(markdownSpans(Array(s[(i + 2)..<max(i + 2, end)]), streaming)))
        i = close < 0 ? n : close + 2
      }
    } else if c == "[" {
      let label = mdIndex(s, of: ["]"], from: i + 1)
      if label > 0 && mdStarts(s, ["]", "("], at: label) {
        let end = mdIndex(s, of: [")"], from: label + 2)
        if end > 0 {
          flush()
          let target = mdText(s, label + 2, end).mdTrim
          let url = target.split(separator: " ", maxSplits: 1, omittingEmptySubsequences: false).first.map(String.init) ?? ""
          out.append(.link(markdownSpans(Array(s[(i + 1)..<label]), streaming), url: url))
          i = end + 1
          continue
        }
        // An unfinished link (`[text](ht`): its label as the text it will be.
        if streaming {
          flush()
          out.append(contentsOf: markdownSpans(Array(s[(i + 1)..<label]), streaming))
          i = n
          continue
        }
      }
      plain.append(c); i += 1
    } else if c == "<" && (mdStarts(s, Array("<http://"), at: i) || mdStarts(s, Array("<https://"), at: i))
      && mdIndex(s, of: [">"], from: i) > 0
    {
      let end = mdIndex(s, of: [">"], from: i)
      flush()
      let url = mdText(s, i + 1, end)
      out.append(.link([.plain(url)], url: url))
      i = end + 1
    } else {
      plain.append(c); i += 1
    }
  }
  flush()
  return out
}

/// Where `mark` closes, after `from`: not escaped, and not the start of a longer run of its character.
private func markdownClosing(_ s: [Character], _ mark: [Character], _ from: Int) -> Int {
  var i = from
  while i < s.count {
    if s[i] == "\\" { i += 2; continue }
    if mdStarts(s, mark, at: i) && i > from && !s[i - 1].isWhitespace
      && (mark.count > 1 || i + 1 >= s.count || s[i + 1] != mark[0])
    {
      return i
    }
    i += 1
  }
  return -1
}

/// Whether a single `*` or `_` at `i` can open emphasis: text follows it, and an `_` is not inside a word.
private func markdownWordEdge(_ s: [Character], _ i: Int, _ c: Character) -> Bool {
  guard i + 1 < s.count else { return false }
  let next = s[i + 1]
  if next.isWhitespace || next == c { return false }
  if c == "_" && i > 0 && (s[i - 1].isLetter || s[i - 1].isNumber) { return false }
  return true
}

// ---- the view (Markdown.kt) -----------------------------------------------------------------------

extension Tokens.MarkdownSize {
  /// The ramp step its text is set in and its code block's size (`MarkdownSize`): `sm` caption-1 / 11, `md` body / 13,
  /// `lg` headline / 14.
  var markdownRamp: (body: Tokens.Font, code: Double) {
    switch self {
    case .sm: (.caption1, 11)
    case .md: (.body, 13)
    case .lg: (.headline, 14)
    }
  }
}

/// What a block's runs are painted with.
private struct MarkdownPaint {
  let font: Tokens.Font
  let weight: Int?
  let ink: SwiftUI.Color
  let link: SwiftUI.Color
  let codeFill: SwiftUI.Color
}

/// The runs of `inlines` as one attributed text (Markdown.kt's `runs`): strong semibold, emphasis italic, strike struck, code
/// monospaced on the muted fill, a link in the link colour, underlined.
private func markdownAttributed(
  _ inlines: [MarkdownInline], _ paint: MarkdownPaint, strong: Bool = false, italic: Bool = false, strike: Bool = false,
  url: String? = nil
) -> AttributedString {
  var out = AttributedString()
  for inline in inlines {
    switch inline {
    case .plain(let text):
      var run = AttributedString(text)
      let style = BloomTextStyle.step(paint.font, weight: strong ? 600 : paint.weight)
      run.font = italic ? style.font.italic() : style.font
      run.foregroundColor = url != nil ? paint.link : paint.ink
      if strike { run.strikethroughStyle = SwiftUI.Text.LineStyle.single }
      if let url {
        run.underlineStyle = SwiftUI.Text.LineStyle.single
        if let target = URL(string: url) { run.link = target }
      }
      out += run
    case .code(let text):
      var run = AttributedString(text)
      let style = BloomTextStyle.step(paint.font, weight: paint.weight)
      run.font = SwiftUI.Font.system(size: style.size, design: .monospaced)
      run.backgroundColor = paint.codeFill
      run.foregroundColor = url != nil ? paint.link : paint.ink
      if let url, let target = URL(string: url) { run.link = target }
      out += run
    case .lineBreak:
      out += AttributedString("\n")
    case .strong(let children):
      out += markdownAttributed(children, paint, strong: true, italic: italic, strike: strike, url: url)
    case .emphasis(let children):
      out += markdownAttributed(children, paint, strong: strong, italic: true, strike: strike, url: url)
    case .strike(let children):
      out += markdownAttributed(children, paint, strong: strong, italic: italic, strike: true, url: url)
    case .link(let children, let target):
      out += markdownAttributed(children, paint, strong: strong, italic: italic, strike: strike, url: target)
    }
  }
  return out
}

/// One text of runs, its line laid out as a `Text` lays it out (the step's line height split above and below).
private struct MarkdownRuns: View {
  let inlines: [MarkdownInline]
  let font: Tokens.Font
  let weight: Int?
  let ink: BloomColor
  @Environment(\.bloomPalette) private var palette

  var body: some View {
    let style = BloomTextStyle.step(font, weight: weight)
    let link = palette.color(BloomColor(.primaryText))
    let paint = MarkdownPaint(
      font: font, weight: weight, ink: palette.color(ink), link: link, codeFill: palette.color(BloomColor(.mutedFill)))
    SwiftUI.Text(markdownAttributed(inlines, paint))
      .lineSpacing(CGFloat(style.leading.between))
      .padding(.vertical, CGFloat(style.leading.around))
      .tint(link)
      .fixedSize(horizontal: false, vertical: true)
  }
}

private struct MarkdownBlockView: View {
  let block: MarkdownBlock
  let size: Tokens.MarkdownSize
  let ink: BloomColor
  @Environment(\.bloomPalette) private var palette

  var body: some View {
    let ramp = size.markdownRamp
    switch block {
    case .paragraph(let inlines):
      MarkdownRuns(inlines: inlines, font: ramp.body, weight: nil, ink: ink)
    case .heading(let level, let inlines):
      // title-3 semibold, headline semibold, then headline medium.
      MarkdownRuns(inlines: inlines, font: level == 1 ? .title3 : .headline, weight: level <= 2 ? 600 : 500, ink: ink)
        .padding(.top, 4)
    case .codeBlock(let code, let language):
      SwiftUI.VStack(alignment: .leading, spacing: 6) {
        if let language { Text(language).bloomFont(.caption1).bloomForeground(BloomColor(.muted)) }
        SwiftUI.ScrollView(.horizontal, showsIndicators: false) {
          let line = BloomTextStyle(family: "Inter", size: ramp.code, lineHeight: ramp.code + 6, tracking: 0, weight: 400).leading
          SwiftUI.Text(verbatim: code)
            .font(.system(size: ramp.code, design: .monospaced))
            .foregroundColor(palette.color(ink))
            .lineSpacing(CGFloat(line.between))
            .padding(.vertical, CGFloat(line.around))
            .fixedSize(horizontal: true, vertical: true)
        }
      }
      .padding(12)
      .frame(maxWidth: .infinity, alignment: .leading)
      .background(palette.color(BloomColor(.mutedFill)))
      .clipShape(RoundedRectangle(cornerRadius: 8, style: .circular))
    case .items(let ordered, let start, let items):
      SwiftUI.VStack(alignment: .leading, spacing: 4) {
        ForEach(Array(items.enumerated()), id: \.offset) { index, item in
          SwiftUI.HStack(alignment: .top, spacing: 8) {
            Text(ordered ? "\(start + index)." : "•")
              .bloomFont(ramp.body)
              .bloomForeground(BloomColor(.muted))
              .monospacedDigit()
              .frame(width: ordered ? 24 : 12, alignment: .leading)
            SwiftUI.VStack(alignment: .leading, spacing: 4) {
              ForEach(Array(item.enumerated()), id: \.offset) { _, inner in
                MarkdownBlockView(block: inner, size: size, ink: ink)
              }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
          }
        }
      }
    case .quote(let blocks):
      SwiftUI.HStack(alignment: .top, spacing: 10) {
        RoundedRectangle(cornerRadius: 2, style: .circular)
          .fill(palette.color(BloomColor(.border)))
          .frame(width: 3)
          .frame(maxHeight: .infinity)
        SwiftUI.VStack(alignment: .leading, spacing: 6) {
          ForEach(Array(blocks.enumerated()), id: \.offset) { _, inner in
            MarkdownBlockView(block: inner, size: size, ink: BloomColor(.muted))
          }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
      }
      .fixedSize(horizontal: false, vertical: true)
    case .rule:
      Rectangle().fill(palette.color(BloomColor(.border))).frame(height: 1).frame(maxWidth: .infinity)
    }
  }
}

/// `Markdown(source)`: the blocks of `source`, 8 apart, across their column, in the foreground; `.size(.sm)`, `.md` (default)
/// or `.lg` sets the ramp, `.streaming()` closes what a text still arriving left open, `.onLinkPress { url in … }` says what a
/// link does (else it opens outside the app).
public struct Markdown: View {
  let source: String
  var isStreaming = false
  var side: Tokens.MarkdownSize = .md
  var linkHandler: (@MainActor (String) -> Void)?

  public init(_ source: String) { self.source = source }

  var blocks: [MarkdownBlock] { parseMarkdownBlocks(source, streaming: isStreaming) }

  public var body: some View {
    let column = SwiftUI.VStack(alignment: .leading, spacing: 8) {
      ForEach(Array(blocks.enumerated()), id: \.offset) { _, block in
        MarkdownBlockView(block: block, size: side, ink: BloomColor(.foreground))
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    if let linkHandler {
      column.environment(\.openURL, OpenURLAction { url in
        MainActor.assumeIsolated { linkHandler(url.absoluteString) }
        return .handled
      })
    } else {
      column
    }
  }

  public func streaming(_ value: Bool = true) -> Self { var m = self; m.isStreaming = value; return m }
  public func size(_ value: Tokens.MarkdownSize) -> Self { var m = self; m.side = value; return m }
  public func onLinkPress(_ action: @escaping @MainActor (String) -> Void) -> Self { var m = self; m.linkHandler = action; return m }
}
#endif
