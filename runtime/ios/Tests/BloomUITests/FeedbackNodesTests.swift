#if canImport(SwiftUI)
import SwiftUI
import Testing
@testable import BloomUI

@MainActor @Suite struct FeedbackNodesTests {
  /// A skeleton fades in on the `fade` motion as it first appears; with Reduce Motion it is there at once.
  @Test func skeletonFadesInOnTheFadeMotion() {
    #expect(SkeletonEntrance.timing.duration == 160)
    #expect(SkeletonEntrance.timing.curve == [0.455, 0.03, 0.515, 0.955])
    #expect(SkeletonEntrance.initialOpacity(reduceMotion: false) == 0)
    #expect(SkeletonEntrance.initialOpacity(reduceMotion: true) == 1)
    #expect(SkeletonEntrance.animation(reduceMotion: true) == nil)
    #expect(SkeletonEntrance.animation(reduceMotion: false) != nil)
  }

  @Test func skeletonShapesAndTextLines() {
    #expect(Skeleton.form("circle") == .circle)
    #expect(Skeleton.form("pill") == .capsule)
    #expect(Skeleton.form("text") == .rounded(4))
    #expect(Skeleton.form("box") == .rounded(8))
    #expect(Skeleton.form("rect") == .rounded(8))
    // No font: body's line (20); a leading of its own wins; a font's own line; a size rung a fifth over its size.
    #expect(Skeleton.lineHeight(BloomInk()) == 20)
    var ink = BloomInk()
    ink.leading = .points(24)
    #expect(Skeleton.lineHeight(ink) == 24)
    ink = BloomInk()
    ink.font = .headline
    #expect(Skeleton.lineHeight(ink) == 22)
    ink.font = .md
    #expect(abs(Skeleton.lineHeight(ink) - 18) < 0.001)
    #expect(SkeletonShimmer.minimum == 0.4 && SkeletonShimmer.halfPeriod * 2 == 1.5)
  }

  @Test func badgeCountsAndMeasures() {
    #expect(Badge(120).max(99).shownText == "99+")
    #expect(Badge(7).max(99).shownText == "7")
    #expect(Badge(7).shownText == "7")
    #expect(Badge("New").shownText == "New")
    #expect(Badge().shownText == nil)
    #expect(Tokens.BadgeSize.md.badgeMetrics == (20, 12, 6))
    #expect(Tokens.BadgeSize.labelMedium.badgeMetrics == (24, 14, 10))
    #expect(Badge("1").style(.subtle).tint(.success).colors.fill == BloomColor(.success, opacity: 0.16))
    #expect(Badge("1").style(.subtle).tint(.success).colors.ink == BloomColor(.successText))
    #expect(Badge("1").colors.ink == BloomColor(.onPrimary))
  }

  @Test func chipIsAButtonConfiguration() {
    #expect(Chip("Swift").buttonStyle == .subtle)
    #expect(Chip("Swift").selected().buttonStyle == .solid)
    #expect(Chip("Swift").style(.inverted).buttonStyle == .outline)
    #expect(Chip("Swift").style(.plain).buttonStyle == .plain)
    #expect(Chip("Swift").toggle(.constant(true)).buttonStyle == .solid)
    #expect(Chip("Swift").toggle(.constant(false)).chosen == false)
    #expect(Tokens.ChipSize.xl.buttonSize == .compact)
    #expect(Tokens.ChipSize.xxl.buttonSize == .regular)
  }

  @Test func cardEdgesCornersAndInnerPadding() {
    let card = Card { EmptyView() }
    #expect(card.edgeWidth(scale: 2) == 0.5)
    #expect(card.style(.outline).edgeWidth(scale: 3) == 1)
    #expect(card.style(.subtle).edgeWidth(scale: 3) == nil)
    #expect(card.style(.plain).outline(.medium).edgeWidth(scale: 3) == 2)
    #expect(card.elevation(.none).edgeWidth(scale: 3) == nil)
    #expect(Tokens.CardRadius.panel.cardPoints == 20)
    #expect(Tokens.CardRadius.md.cardPoints == 12)
    let padded = card.bloomPadding(.horizontal, .md).bloomPadding(.vertical, .sm).bloomPadding(.lg)
    #expect(padded.inset.leading == 28 && padded.inset.trailing == 28)
    #expect(padded.inset.top == 24 && padded.inset.bottom == 24)
  }

  @Test func emptyStateAdmonitionAndIconCircleMeasures() {
    #expect(EmptyState("Nothing").metrics == (24, 32, 12))
    #expect(EmptyState("Nothing").style(.compact).metrics == (16, 16, 8))
    #expect(AdmonitionGeometry.of(.md) == AdmonitionGeometry(padding: 16, rowGap: 12, icon: 20, contentGap: 4, fontSize: 14, lineHeight: 22))
    #expect(AdmonitionGeometry.of(.xl) == AdmonitionGeometry.of(.lg))
    #expect(Tokens.AdmonitionStyle.error.admonitionRoles == (.errorSubtle, .errorText, .error))
    #expect(IconCircle(.shieldCheck).diameter == 64)
    #expect(IconCircle(.shieldCheck).size(.lg).diameter == 52)
    #expect(IconCircle(.shieldCheck).iconSize == .xl)
  }

  /// The call shapes the Swift backend emits for Gemies (packages/native's generated Swift), compiled as written.
  @Test func emittedCallShapesCompile() {
    let searching = false
    let wide = true
    var on = false
    let binding = Binding(get: { on }, set: { on = $0 })
    let views: [AnyView] = [
      AnyView(EmptyState("Signed out").icon(.lock).description("Sign in to chat").action(Button("Sign in").bloomOnPress {})),
      AnyView(EmptyState("No gemies").icon(.robot2).description("Try another word")
        .action(searching ? nil : Button("Create").bloomOnPress {}).bloomFrame(width: .full)),
      AnyView(EmptyState("Nothing").illustration(IconCircle(.shieldCheck)).style(.compact).bloomPadding(.horizontal, .xl)),
      AnyView(EmptyState("") { Text("More") }),
      AnyView(SkeletonGroup(Skeleton("text").bloomFrame(width: "xl"), Skeleton("text").bloomFrame(width: wide ? "2xl" : "xl"))
        .bloomPadding(.horizontal, .md)),
      AnyView(SkeletonGroup { Skeleton("box").bloomFrame(width: .full, height: 240.0) }.accessibilityHidden(true)),
      AnyView(SkeletonGroup { Skeleton("circle").bloomFrame(width: "3xl", height: "3xl").bloomCorner(.full) }.bloomLabel("Loading")),
      AnyView(Skeleton("text").bloomFrame(width: .full).bloomPadding(.trailing, "5xl").bloomFont(.md).bloomLeading(20.0)),
      AnyView(Badge("99+").tint(.success).bloomLabel("Unread")),
      AnyView(Badge("Running").size(.sm).style(.subtle).tint(wide ? .success : .warning)),
      AnyView(Chip("All").size(.sm).toggle(Binding(get: { on }, set: { _ in on = true }))),
      AnyView(Chip(Text("12")).style(.subtle).size(.sm).tint(wide ? .accent : .neutral)),
      AnyView(Chip(Icon(.shieldCheck), Text("Trusted")).style(.subtle).tint(.accent)),
      AnyView(Chip("Tag").toggle(binding).onClose {}),
      AnyView(SortableChip("id", "Link", Chip(Text("Link")).size(.md).style(.subtle).bloomDisabled(false).bloomLabel("Edit")
        .bloomOnPress {})),
      AnyView(Admonition(Text("Title").bloomWeight(.medium), Text("Body")).style(.warning).bloomPadding(.vertical, .sm)),
      AnyView(Admonition(Text("Failed")).style(.error)),
      AnyView(Card(VStack(alignment: .leading, spacing: .md) { Text("Q") }.bloomPadding(.lg)).style(.outline)
        .bloomFrame(maxWidth: 600)),
      AnyView(Card(VStack(alignment: .leading, spacing: .sm) { Text("R") }.bloomPadding(.lg)).style(.outline)
        .bloomPadding(.vertical, .sm)),
      AnyView(Markdown("**hi**").size(.md).streaming()),
      AnyView(Markdown("[a](b)").onLinkPress { _ in }),
      AnyView(IconCircle(.shieldCheck)),
    ]
    #expect(views.count == 22)
  }

  @Test func markdownBlocks() {
    let blocks = parseMarkdownBlocks("""
      # Title

      Some **bold** and *soft* `code` [link](https://a.b "t").
      ---
      > quoted
      > more

      3. three
      4. four

      - a
        continued
      - b
      ```swift
      let x = 1
      ```
      """)
    #expect(blocks.count == 7)
    #expect(blocks[0] == .heading(level: 1, inlines: [.plain("Title")]))
    #expect(blocks[1] == .paragraph([
      .plain("Some "), .strong([.plain("bold")]), .plain(" and "), .emphasis([.plain("soft")]), .plain(" "), .code("code"),
      .plain(" "), .link([.plain("link")], url: "https://a.b"), .plain("."),
    ]))
    #expect(blocks[2] == .rule)
    #expect(blocks[3] == .quote([.paragraph([.plain("quoted more")])]))
    #expect(blocks[4] == .items(ordered: true, start: 3, items: [[.paragraph([.plain("three")])], [.paragraph([.plain("four")])]]))
    #expect(blocks[5] == .items(ordered: false, start: 1, items: [[.paragraph([.plain("a continued")])], [.paragraph([.plain("b")])]]))
    #expect(blocks[6] == .codeBlock(code: "let x = 1", language: "swift"))
  }

  @Test func markdownSpansAndStreaming() {
    #expect(parseMarkdownInlines("a **b") == [.plain("a **b")])
    #expect(parseMarkdownInlines("a **b", streaming: true) == [.plain("a "), .strong([.plain("b")])])
    #expect(parseMarkdownInlines("snake_case_name") == [.plain("snake_case_name")])
    #expect(parseMarkdownInlines("\\*x\\*") == [.plain("*x*")])
    #expect(parseMarkdownInlines("~~gone~~") == [.strike([.plain("gone")])])
    #expect(parseMarkdownInlines("<https://x.y>") == [.link([.plain("https://x.y")], url: "https://x.y")])
    #expect(parseMarkdownInlines("see [docs](htt", streaming: true) == [.plain("see "), .plain("docs")])
    #expect(parseMarkdownBlocks("```\nopen", streaming: true) == [.codeBlock(code: "open", language: nil)])
    // Two trailing spaces break the line; any other newline is a space.
    #expect(parseMarkdownBlocks("one  \ntwo\nthree") == [.paragraph([.plain("one"), .lineBreak, .plain("two three")])])
  }
}
#endif
