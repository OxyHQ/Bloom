#if canImport(SwiftUI)
import SwiftUI
import Testing
import Bloom
@testable import BloomUI

@MainActor @Suite struct ListsGridTests {
  // ResponsiveGrid's column count (compiler/crates/native/tests/jvm/GridColumnsConformance.kt's cases).
  @Test func gridColumnsMatchResponsiveGrid() {
    let cases: [((Double, Int, Int, Double, Double), Int)] = [
      ((380, 4, 2, 320, 16), 1),
      ((656, 4, 2, 320, 16), 2),
      ((655, 4, 2, 320, 16), 1),
      ((1400, 4, 2, 320, 16), 2),
      ((1400, 4, 6, 320, 16), 4),
      ((1400, 1, 6, 320, 16), 1),
      ((0, 4, 2, 320, 16), 1),
      ((500, 3, 3, 32, 8), 3),
      ((100, 3, 3, 32, 8), 2),
      ((700, 4, 2, 0, 16), 2),
      ((700, 0, 2, 320, 16), 1),
      ((700, 4, 0, 320, 16), 1),
    ]
    for (c, want) in cases {
      #expect(bloomGridColumns(width: c.0, count: c.1, maxColumns: c.2, minCellWidth: c.3, spacing: c.4) == want)
    }
    // `.fixedColumns(3)`: three tracks whatever the width and the cells.
    for count in [0, 1, 2, 7] {
      #expect(bloomGridColumns(width: 244, count: count, maxColumns: 2, minCellWidth: 320, spacing: 4, fixedColumns: 3) == 3)
    }
  }

  @Test func gridCellsAndPoints() {
    #expect(bloomGridCellWidth(width: 248, columns: 3, spacing: 4) == 80)
    #expect(bloomGridCellWidth(width: 300, columns: 1, spacing: 16) == 300)
    #expect(bloomGridPoints("320") == 320)
    #expect(bloomGridPoints("240px") == 240)
    #expect(bloomGridPoints("wide") == 320)
  }

  @Test func sortableRowMovesAndNearest() {
    #expect(bloomMoveItem(["a", "b", "c"], from: 0, to: 2) == ["b", "c", "a"])
    #expect(bloomMoveItem(["a", "b", "c"], from: 2, to: -4) == ["c", "a", "b"])
    #expect(bloomMoveItem(["a", "b", "c"], from: 5, to: 0) == ["a", "b", "c"])
    let rects = [CGRect(x: 0, y: 0, width: 40, height: 20), CGRect(x: 48, y: 0, width: 40, height: 20), CGRect(x: 0, y: 28, width: 40, height: 20)]
    #expect(bloomNearestChipIndex(rects, CGPoint(x: 70, y: 5)) == 1)
    #expect(bloomNearestChipIndex(rects, CGPoint(x: 10, y: 40)) == 2)
    #expect(bloomNearestChipIndex([], .zero) == 0)
  }

  @Test func sortableRowWrapsLinesCentred() {
    // Three chips of 40 in 100: two on the first line (8 apart), the third below, each line centred on its tallest.
    let sizes = [CGSize(width: 40, height: 20), CGSize(width: 40, height: 30), CGSize(width: 40, height: 20)]
    let placement = BloomSortableFlowLayout.place(sizes, width: 100, gap: 8)
    #expect(placement.origins == [CGPoint(x: 0, y: 5), CGPoint(x: 48, y: 0), CGPoint(x: 0, y: 38)])
    #expect(placement.size == CGSize(width: 100, height: 58))
  }

  @Test func sortableRowStateCommitsReorders() {
    let state = BloomSortableRowState()
    var orders: [[String]] = []
    state.onReorder = { orders.append($0) }
    state.keys = ["a", "b", "c"]
    state.moveBy("a", 1)
    state.moveBy("a", -1)
    state.disabled = true
    state.moveBy("b", 1)
    #expect(orders == [["b", "a", "c"]])
  }

  @Test func listHelpers() {
    #expect(bloomEndLookahead(threshold: 0.5, viewport: 800, rowSize: nil) == 5)
    #expect(bloomEndLookahead(threshold: 2, viewport: 800, rowSize: 100) == 16)
    #expect(bloomEndLookahead(threshold: 0.5, viewport: 0, rowSize: 96) == 0)
    let parts = bloomStickySegments(count: 6, sticky: [3, 1, 1, 9])
    #expect(parts.lead == 0..<1)
    #expect(parts.sections == [.init(head: 1, rows: 2..<3), .init(head: 3, rows: 4..<6)])
    #expect(bloomStickySegments(count: 3, sticky: []).lead == 0..<3)
  }

  /// The floating line of the screen's chrome stack (ADR 0020) for a sticky row of `pinnedHeight` with its flow place at `pinned` (from the
  /// navigation bar's foot; `nil`: none) and a view of top content of `anchorHeight` at `anchor`.
  private func floatingLine(pinned: Double?, pinnedHeight: Double = 0, anchor: Double? = nil, anchorHeight: Double = 0) -> Double {
    let members = pinned.map { [BloomStackMember(flow: $0, height: pinnedHeight, shown: true)] } ?? []
    let content = anchor.map { [BloomStackMember(flow: $0, height: anchorHeight, shown: true)] } ?? []
    return bloomChromeStackState(
      BloomStackInput(toolbar: .floating, edge: .auto, foot: 80, offset: 0, members: members, content: content)
    ).line
  }

  /// `.floatingContent(v)`: the view hangs from the foot of the first sticky row wherever it is drawn (a profile's strip under its summary,
  /// or held under the navigation bar), never over it and never above the bar's foot; the stack's line on the three platforms.
  @Test func floatingLineHangsUnderThePinnedRow() {
    #expect(floatingLine(pinned: nil) == 0)
    #expect(floatingLine(pinned: 0, pinnedHeight: 48) == 48)
    #expect(floatingLine(pinned: 320, pinnedHeight: 48) == 368)
    // Content gone up under it: the row is held at the foot, the view under it.
    #expect(floatingLine(pinned: -20, pinnedHeight: 48) == 48)
    #expect(floatingLine(pinned: -400, pinnedHeight: 48) == 48)
    for flow in stride(from: -100.0, through: 400.0, by: 7.0) {
      let top = floatingLine(pinned: flow, pinnedHeight: 48)
      #expect(top >= 48)
      #expect(top >= flow + 48)
    }
  }

  /// `.floatingContentAnchor()`: with a composer under the strip (38 high; the composer 80), the view is under the composer while it is
  /// on screen and under the held strip once the composer has gone up under it; the stack's line on the three platforms.
  @Test func floatingLineHangsUnderTheChromeAnchor() {
    #expect(floatingLine(pinned: 120, pinnedHeight: 38, anchor: 158, anchorHeight: 80) == 238)
    #expect(floatingLine(pinned: 0, pinnedHeight: 38, anchor: 60, anchorHeight: 80) == 140)
    #expect(floatingLine(pinned: -20, pinnedHeight: 38, anchor: 60, anchorHeight: 80) == 140)
    #expect(floatingLine(pinned: -80, pinnedHeight: 38, anchor: -20, anchorHeight: 80) == 60)
    #expect(floatingLine(pinned: -120, pinnedHeight: 38, anchor: -60, anchorHeight: 80) == 38)
    #expect(floatingLine(pinned: 0, pinnedHeight: 38) == 38)
    #expect(floatingLine(pinned: nil, anchor: 40, anchorHeight: 80) == 120)
    #expect(floatingLine(pinned: nil, anchor: -100, anchorHeight: 80) == 0)
  }

  /// `.refreshable({ …, onPull })`: the overscroll past the top over 64 points is the progress, 0 to 1; `.trace` cuts a mark into its
  /// outlines at each move; `.traceLoop`'s phase runs 0 to 2 a cycle.
  @Test func pullIndicatorAndTrace() {
    #expect(bloomPullProgress(0) == 0)
    #expect(bloomPullProgress(32) == 0.5)
    #expect(bloomPullProgress(64) == 1)
    #expect(bloomPullProgress(200) == 1)
    #expect(bloomPullProgress(-10) == 0)
    let parts = bloomSubpaths(SVGPath.parse("M1,1 L2,2 Z m3,0 h1 v1 Z"))
    #expect(parts.count == 2)
    #expect(parts[1].first == .move(4, 1))
    #expect(BloomTrace.frame(.rest, 0) == BloomTraceFrame())
    #expect(BloomTrace.frame(.pull(0.1), 0).mark == 0.5)
    #expect(BloomTrace.frame(.pull(0.3), 0).dash?.lowerBound == 0)
    #expect(BloomTrace.frame(.pull(1), 0).dash == nil)
    #expect(BloomTrace.frame(.pull(1), 0).scale == 1.25)
    #expect(BloomTrace.frame(.loop(at: 0, from: 1), 0.25).dash!.lowerBound > BloomTrace.frame(.loop(at: 0, from: 1), 1.25).dash!.lowerBound)
    #expect(BloomTrace.frame(.done(at: 0), 0.65).halo == 1)
    #expect(BloomTrace.frame(.done(at: 0), 1.75).halo == 0)
    #expect(abs(BloomTrace.frame(.pull(1), 0, still: true).mark - 0.28) < 1e-9)
    let icon = SVGIcon("M0,0 L10,0 L10,10 Z", "0 0 10 10").trace(0.5).traceLoop(false).traceStroke("M0,0 L10,10", 2)
    #expect(icon.traced == 0.5)
    #expect(icon.looping == false)
    #expect(icon.strokeWidth == 2)
    let options = BloomRefreshOptions.with { o in o.onRefresh = {}; o.onPull = { _ in } }
    #expect(options.onPull != nil)
  }

  @Test func buttonGroupMetrics() {
    #expect(BloomButtonGroupMetrics.buttonSize(.md) == .regular)
    #expect(BloomButtonGroupMetrics.height(.md) == 44)
    #expect(BloomButtonGroupMetrics.separatedGap == 8)
    #expect(BloomButtonGroupMetrics.height(.sm) == 32)
    #expect(BloomButtonGroupMetrics.dividerOpacity(dark: false) == 0.14)
  }

  @Test func aGroupOwnsTheHeightOfIconAndLabelSegments() {
    #expect(BloomButtonGroupMetrics.resolvedSize(.md, grouped: true, explicit: .compact) == .regular)
    #expect(BloomButtonGroupMetrics.resolvedSize(.lg, grouped: true, explicit: nil) == .lg)
    #expect(BloomButtonGroupMetrics.resolvedSize(.lg, grouped: true, explicit: .compact) == .lg)
    #expect(BloomButtonGroupMetrics.resolvedSize(.lg, grouped: false, explicit: .compact) == .compact)
    #expect(BloomButtonGroupMetrics.resolvedSize(.sm, grouped: false, explicit: nil) == .sm)
  }

  /// The apps' call shapes compile (Gemies' SidebarViews, CatalogueScreen, ChatThread, Notifications, ProfileLinksEditor).
  @Test func callShapesCompile() {
    struct Line: Identifiable { let id: String }
    let grid = BloomUI.Grid { BloomUI.Text("a"); BloomUI.Text("b") }.columns(2).minCellWidth("320").spacing(.none)
    let fixed = BloomUI.Grid(BloomUI.Text("a")).fixedColumns(3).minCellWidth(90.0).spacing(.xs).stretchItems().flow(.columns)
    let group = ButtonGroup { BloomUI.Button(Icon(.close)).bloomLabel("Close") }.axis(.vertical).size(.lg).dividers(false).separated()
    let row = SortableChipRow {
      ForEach(["a", "b"], id: \.self) { key in SortableChip(key, key, Chip(BloomUI.Text(key))) }
    }
    .onReorder { _ in }
    .trailing(Group { BloomUI.Button("Add") })
    .bloomDisabled(false)
    let list = VirtualList([Line(id: "a")], { entry in
      let line = entry.item
      BloomUI.Text(line.id)
    })
    .headerContent(BloomUI.Text("head"))
    .footerContent(BloomUI.Text("foot"))
    .emptyState(BloomUI.Text("none"))
    .contentMaxWidth(664)
    .scrollPosition(id: .constant(nil))
    .refreshable(.with { o1 in o1.refreshing = false; o1.onRefresh = {} })
    .onEndReached({}, 2)
    .itemKey { item, _ in item.id }
    .itemType { _, _ in "row" }
    .stickyIndices(nil)
    .estimatedItemSize(96)
    .headerFitsContent()
    .keyboardNavigation(.rows)
    let pages = VirtualList([Line(id: "a")]) { entry in BloomUI.Text(entry.item.id) }.scrollTargetBehavior(.paging)
    let scroll = BloomUI.ScrollView { BloomUI.Text("a") }
      .contentGrows()
      .keyboardTaps(.handled)
      .refreshable(.with { o1 in o1.onRefresh = {} })
      .onEndReached(nil, 0.5)
    let toolbar = TopToolbar("Title")
      .titleAlign(.center)
      .titleReveal(.always)
      .titleLayout(.stacked)
      .titleAppearance(.capsule)
      .bloomSubtitle(nil)
      .titleVisual { BloomUI.Text("v") }
      .titleAction("Details") {}
      .bloomOnBack(nil)
      .bloomBackLabel("Back")
      .bloomNavigationBarBackButtonHidden(false)
      .tone(.onImage)
      .inPage()
    #expect(toolbar.drawsIdentity)
    #expect(!TopToolbar("").titleWeight(.semibold).tone(.onImage).drawsIdentity)
    #expect(TopToolbar("Golden Gate").titleWeight(.semibold).drawsIdentity)
    #expect(TopToolbar("").titleVisual { BloomUI.Text("v") }.drawsIdentity)
    #expect(!TopToolbar("Plain").titleAlign(.center).drawsIdentity)
    let text = BloomUI.Text("t").selectable().underline().italic().link("https://oxy.so")
    let menu = BloomPlatformMenu(BloomUI.Button("More")) { BloomMenuItem("One") }.menuStyle(.dropdown)
    _ = (grid, fixed, group, row, list, pages, scroll, text, menu)
  }
}
#endif
