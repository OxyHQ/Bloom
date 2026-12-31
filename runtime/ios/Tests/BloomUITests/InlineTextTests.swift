#if canImport(SwiftUI)
import SwiftUI
import Testing
@testable import BloomUI
#if canImport(AppKit)
import AppKit
#endif

@MainActor @Suite struct InlineTextTests {
  /// The emitted LinkifiedText map has a plain branch and two styled branches. They must all remain Text.
  @Test func labelledRunsPreserveTheirTypeInkAndOwnPress() throws {
    let content = ["Before ", "Ada", " and ", "Ada"]
    var events: [Int] = []
    let parts = content.enumerated().map { i, words in
      i.isMultiple(of: 2) ? BloomUI.Text(words) : (i == 1 ?
        BloomUI.Text(words).bloomForeground(.white).bloomWeight(.semibold).bloomLabel("First").bloomOnPress { events.append(i) } :
        BloomUI.Text(words).bloomForeground(.primary).bloomLabel("Second").bloomOnPress { events.append(i) })
    }
    let paragraph = BloomUI.Text(parts).lines(2).bloomFont(15).bloomLeading(20)
    let runs = paragraph.textRuns
    #expect(paragraph.inlineViews == nil)
    #expect(paragraph.maxLines == 2)
    #expect(runs.map(\.content) == content)
    #expect(runs.map(\.spoken) == [nil, "First", nil, "Second"])
    #expect(runs[0].action == nil && runs[2].action == nil)
    #expect(runs[1].ink.weight == .semibold)
    #expect(runs[3].ink.foreground == BloomColor(.primary))
    #expect(runs == paragraph.textRuns)
    let first = try #require(runs[1].action)
    let second = try #require(runs[3].action)
    let target = try #require(first.target)
    #expect(target != second.target)
    #expect(!target.absoluteString.contains("Ada"))
    second.run()
    first.run()
    #expect(events == [3, 1])
  }

  @Test func plainTextStaysPlainAndNestedRunsKeepTheirAction() {
    let plain = BloomUI.Text("Read ", "this")
    #expect(plain.textRuns.allSatisfy { $0.action == nil && $0.spoken == nil })
    let run = BloomUI.Text("5:30").bloomLabel("Jump to five minutes thirty seconds").bloomOnPress {}
    let nested = BloomUI.Text(plain, BloomUI.Text(" at ", run)).textRuns
    #expect(nested.last?.action == run.textRuns.first?.action)
    #expect(nested.last?.spoken == "Jump to five minutes thirty seconds")
    #expect(BloomUI.Text("Same").bloomOnPress {}.textRuns != BloomUI.Text("Same").bloomOnPress {}.textRuns)
  }

  @Test func labelledTextStillWrapsAndTruncatesAsOneParagraph() throws {
    let run = BloomUI.Text("Straße").bloomForeground(.primary).textCase(.uppercase)
    func render(_ part: BloomUI.Text, width: CGFloat, lines: Int) throws -> CGImage {
      let line = BloomUI.Text("A long line before ", part, " and a long line after it.")
        .bloomFont(16).bloomLeading(22).lines(lines)
      // Compositing onto the page can round antialiased edges a channel step apart.
      // Compare the ink and its coverage directly, including every RGBA byte.
      let view = BloomThemeProvider(scheme: .light, fillsBackground: false) { line.frame(width: width) }
      return try #require(ImageRenderer(content: view).cgImage)
    }
    func compare(width: CGFloat, lines: Int) throws -> Int {
      let plain = try render(run, width: width, lines: lines)
      let interactive = try render(run.bloomLabel("Street").bloomOnPress {}, width: width, lines: lines)
      #expect(plain.width == interactive.width)
      #expect(plain.height == interactive.height)
      let before = try #require(plain.dataProvider?.data) as Data
      let after = try #require(interactive.dataProvider?.data) as Data
      #expect(before == after)
      return plain.height
    }
    let one = try compare(width: 132, lines: 1)
    let two = try compare(width: 132, lines: 2)
    let wrapped = try compare(width: 132, lines: 0)
    let wider = try compare(width: 220, lines: 0)
    // SwiftUI may count a clipped word in the linked paragraph's width and shift both lines.
    for width in [154.0, 158.0, 160.0, 184.0, 187.0, 190.0] {
      _ = try compare(width: width, lines: 2)
    }
    #expect(one < two)
    #expect(two < wrapped)
    #expect(wider < wrapped)
  }

  @Test func actionsKeepTheParagraphsIntrinsicSize() throws {
    let name = BloomUI.Text("Ada").bloomWeight(.semibold)
    let active = name.bloomLabel("Open profile").bloomOnPress {}
    for alignment in [BloomTextAlignment.start, .center, .end] {
      for direction in [LayoutDirection.leftToRight, .rightToLeft] {
        func size(_ part: BloomUI.Text, width: CGFloat) throws -> CGSize {
          let line = BloomUI.Text("A short note to ", part, " about the next meeting.")
            .bloomFont(16).bloomLeading(22).textAlign(alignment).lines(2)
          let renderer = ImageRenderer(content: line.environment(\.layoutDirection, direction))
          renderer.proposedSize = ProposedViewSize(width: width, height: nil)
          let image = try #require(renderer.cgImage)
          return CGSize(width: image.width, height: image.height)
        }
        for width in [110.0, 132.0, 158.0, 187.0, 220.0] {
          #expect(try size(active, width: width) == size(name, width: width))
        }
      }
    }
  }

  #if canImport(AppKit)
  @Test func wrappedLinkReceivesPressOnlyOnItsVisibleLine() throws {
    var events: [String] = []
    let part = BloomUI.Text("Straße").textCase(.uppercase).bloomLabel("Street").bloomOnPress { events.append("open") }
    let line = BloomUI.Text("A long line before ", part, " and a long line after it.")
      .bloomFont(16).bloomLeading(22).lines(2)
    let window = makeWindow(line, width: 158) { events.append($0.absoluteString) }
    defer { window.close() }
    try click(window, x: 40, y: 40)
    #expect(events.isEmpty)
    try click(window, x: 40, y: 20)
    #expect(events == ["open"])
  }

  @Test func twoIdenticalLabelsInOneLineDispatchIndependently() throws {
    _ = NSApplication.shared
    var events: [String] = []
    let line = BloomUI.Text(
      BloomUI.Text("Anna").bloomLabel("First person").bloomOnPress { events.append("first") },
      " and ",
      BloomUI.Text("Anna").bloomLabel("Second person").bloomOnPress { events.append("second") }
    ).bloomFont(20).bloomLeading(26).lines(1)
    let window = makeWindow(line) { url in events.append(url.absoluteString) }
    defer { window.close() }
    try click(window, x: 200)
    #expect(events.isEmpty)
    try click(window, x: 150)
    try click(window, x: 250)
    #expect(events == ["first", "second"])
  }

  @Test func anUnlabelledChildGetsOnlyItsOwnRange() throws {
    var events: [String] = []
    let child = BloomUI.Text("Anna").bloomOnPress { events.append("child") }
    let line = BloomUI.Text("Anna and ", child).bloomFont(20)
    let window = makeWindow(line) { events.append($0.absoluteString) }
    defer { window.close() }
    try click(window, x: 150)
    try click(window, x: 250)
    #expect(events == ["child"])
  }

  @Test func theExplicitParagraphPressStillOwnsTheText() throws {
    var events: [String] = []
    let child = BloomUI.Text("Open").bloomLabel("Child").bloomOnPress { events.append("child") }
    let line = BloomUI.Text([child]).bloomOnPress { events.append("parent") }
    let window = makeWindow(line) { events.append($0.absoluteString) }
    defer { window.close() }
    try click(window, x: 200)
    #expect(events == ["parent"])
  }

  @Test func aWholeLinkStillUsesItsInheritedOpener() throws {
    var events: [String] = []
    let child = BloomUI.Text("Open").bloomOnPress { events.append("child") }
    let window = makeWindow(BloomUI.Text([child]).link("local-test:page")) { events.append($0.absoluteString) }
    defer { window.close() }
    try click(window, x: 200)
    #expect(events == ["local-test:page"])
  }

  private func makeWindow(_ line: BloomUI.Text, width: CGFloat = 400, open: @escaping @MainActor (URL) -> Void) -> NSWindow {
    _ = NSApplication.shared
    let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: width, height: 60),
      styleMask: [.borderless], backing: .buffered, defer: false)
    window.isReleasedWhenClosed = false
    let view = BloomThemeProvider(scheme: .light) { line.frame(width: width, height: 60) }
      .environment(\.openURL, OpenURLAction { url in open(url); return .handled })
    window.contentView = NSHostingView(rootView: view)
    window.orderBack(nil)
    RunLoop.main.run(until: Date().addingTimeInterval(0.15))
    return window
  }

  private func click(_ window: NSWindow, x: CGFloat, y: CGFloat = 30) throws {
    for type in [NSEvent.EventType.leftMouseDown, .leftMouseUp] {
      let event = try #require(NSEvent.mouseEvent(with: type, location: CGPoint(x: x, y: y), modifierFlags: [],
        timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber,
        context: nil, eventNumber: 0, clickCount: 1, pressure: type == .leftMouseUp ? 0 : 1))
      window.sendEvent(event)
      RunLoop.main.run(until: Date().addingTimeInterval(0.05))
    }
  }
  #endif
}
#endif
