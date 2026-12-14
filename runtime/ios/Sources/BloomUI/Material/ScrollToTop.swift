// The one request that takes a screen's page back to its very top, its header and tabs above the first row included, as the web's
// `Navigator.scrollToTop()` and Android's `TabScrollTargets.toTop()`: the tab pressed again makes it before its reselect (Navigation.swift),
// and the screen's own views make it with `@Environment(\.scrollToTop)` (`\.bloomScrollToTop`). The status bar's tap is the system's own, which
// takes the same scroll view to the same top. Its sibling, `@Environment(\.scrollTo)` (`\.bloomScrollTo`), takes the page's list that holds a
// row to that row (`BloomScrollTargets.toRow`), as the web's `Navigator.scrollTo(id)` and Android's `TabScrollTargets.toRow(id)`.

import SwiftUI

/// What a page scrolls (its lists, `VirtualList`): the page's own list is the first registered that is in sight (a list nested in a row
/// registers after it; a tab kept by `TabContent` and out of sight is not the page's list while another is shown).
@MainActor
public final class BloomScrollTargets {
  /// One list: whether it is at its top, taking it there, and whether it is in sight; the ids of its rows (its `.itemKey`, else an
  /// `Identifiable` item's `id`), and taking it to one of them (animated or not).
  public final class Target {
    let atTop: @MainActor () -> Bool
    let toTop: @MainActor () -> Void
    let toRow: @MainActor (AnyHashable, Bool) -> Void
    var visible = true
    var rows: [AnyHashable] = []
    /// Whether the person asked for less motion (`\.accessibilityReduceMotion`): the list goes to a row at once.
    var reduceMotion = false

    init(atTop: @escaping @MainActor () -> Bool, toTop: @escaping @MainActor () -> Void,
         toRow: @escaping @MainActor (AnyHashable, Bool) -> Void = { _, _ in }) {
      self.atTop = atTop
      self.toTop = toTop
      self.toRow = toRow
    }

    /// The row whose id is `id`: the same id, or one written as `id` (an `Int` id asked for as `"42"`, as the web and Android name rows).
    func row(_ id: String) -> AnyHashable? {
      let asked = AnyHashable(id)
      return rows.first { $0 == asked || "\($0.base)" == id }
    }
  }

  private var targets: [Target] = []

  public init() {}

  func add(_ target: Target) { targets.append(target) }

  func remove(_ target: Target) { targets.removeAll { $0 === target } }

  /// The page's own list: the first registered that is in sight, else the first.
  var main: Target? { targets.first { $0.visible } ?? targets.first }

  /// Whether the page is at its top: true with nothing that scrolls.
  public var atTop: Bool { main?.atTop() ?? true }

  /// The page back at its very top, animated: whether it was away from it (nothing to do at the top).
  @discardableResult public func toTop() -> Bool {
    guard let list = main, !list.atTop() else { return false }
    list.toTop()
    return true
  }

  /// The list that holds the row `id` taken to it, animated: the first in sight that holds it, else any that does. Whether one held it
  /// (none: nothing moves, and nothing is kept for later).
  @discardableResult public func toRow(_ id: String) -> Bool {
    let holding = targets.filter { $0.visible } + targets.filter { !$0.visible }
    for list in holding {
      if let row = list.row(id) {
        list.toRow(row, !list.reduceMotion)
        return true
      }
    }
    return false
  }
}

/// A stack's pages' scroll targets, by tab index, each made the first time it is asked for (a reference the stack keeps, so reading one
/// while the stack draws changes none of its state).
@MainActor
final class BloomScrollPages {
  private var pages: [Int: BloomScrollTargets] = [:]

  func page(_ index: Int) -> BloomScrollTargets {
    if let made = pages[index] { return made }
    let made = BloomScrollTargets()
    pages[index] = made
    return made
  }
}

/// `@Environment(\.scrollToTop)`: `scrollToTop()` takes the screen's page back to its very top; nothing at the top, nor outside a page.
public struct BloomScrollToTopAction {
  let page: BloomScrollTargets?

  /// Whether the page was away from its top (`false`: it was there, nothing moved).
  @MainActor @discardableResult public func callAsFunction() -> Bool { page?.toTop() ?? false }
}

/// `@Environment(\.scrollTo)`: `scrollTo(id)` takes the page's list that holds the row `id` to it; nothing when none does, nor outside a page.
public struct BloomScrollToAction {
  let page: BloomScrollTargets?

  /// Whether a list of the page holds the row (`false`: none does now, nothing moved).
  @MainActor @discardableResult public func callAsFunction(_ id: String) -> Bool { page?.toRow(id) ?? false }
}

private struct BloomScrollTargetsKey: EnvironmentKey {
  static let defaultValue: BloomScrollTargets? = nil
}

private struct BloomInSightKey: EnvironmentKey {
  static let defaultValue = true
}

extension EnvironmentValues {
  /// The page a list is drawn in: what the tab pressed again and `\.scrollToTop` take back to the top.
  public var bloomScrollTargets: BloomScrollTargets? {
    get { self[BloomScrollTargetsKey.self] }
    set { self[BloomScrollTargetsKey.self] = newValue }
  }

  /// Whether the view is in sight: false in a tab `TabContent` keeps out of sight, or a tab's page behind another.
  public var bloomInSight: Bool {
    get { self[BloomInSightKey.self] }
    set { self[BloomInSightKey.self] = newValue }
  }

  /// `@Environment(\.scrollToTop)`.
  public var bloomScrollToTop: BloomScrollToTopAction { BloomScrollToTopAction(page: bloomScrollTargets) }

  /// `@Environment(\.scrollTo)`.
  public var bloomScrollTo: BloomScrollToAction { BloomScrollToAction(page: bloomScrollTargets) }
}

/// A list's part in its page's request: registered while it is drawn, in sight or not as its tab is.
/// Its rows (`rows`, `toRow`) are what `\.scrollTo` finds, kept as the list's rows change.
struct BloomScrollTargetRegistration: ViewModifier {
  let atTop: @MainActor () -> Bool
  let toTop: @MainActor () -> Void
  var rows: [AnyHashable] = []
  var toRow: @MainActor (AnyHashable, Bool) -> Void = { _, _ in }
  @Environment(\.bloomScrollTargets) private var page
  @Environment(\.bloomInSight) private var inSight
  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  @State private var target: BloomScrollTargets.Target?

  func body(content: Content) -> some View {
    content
      .onAppear {
        guard let page, target == nil else { return }
        let made = BloomScrollTargets.Target(atTop: atTop, toTop: toTop, toRow: toRow)
        made.visible = inSight
        made.rows = rows
        made.reduceMotion = reduceMotion
        page.add(made)
        target = made
      }
      .onDisappear {
        if let target { page?.remove(target) }
        target = nil
      }
      .onChange(of: inSight) { _, now in target?.visible = now }
      .onChange(of: rows) { _, now in target?.rows = now }
      .onChange(of: reduceMotion) { _, now in target?.reduceMotion = now }
  }
}
