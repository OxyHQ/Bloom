// The one request that takes a screen's page back to its very top, its header and tabs above the first row included, as the web's
// `Navigator.scrollToTop()` and Android's `TabScrollTargets.toTop()`: the tab pressed again makes it before its reselect (Navigation.swift),
// and the screen's own views make it with `@Environment(\.scrollToTop)` (`\.bloomScrollToTop`). The status bar's tap is the system's own, which
// takes the same scroll view to the same top.

import SwiftUI

/// What a page scrolls (its lists, `VirtualList`): the page's own list is the first registered that is in sight (a list nested in a row
/// registers after it; a tab kept by `TabContent` and out of sight is not the page's list while another is shown).
@MainActor
public final class BloomScrollTargets {
  /// One list: whether it is at its top, taking it there, and whether it is in sight.
  public final class Target {
    let atTop: @MainActor () -> Bool
    let toTop: @MainActor () -> Void
    var visible = true

    init(atTop: @escaping @MainActor () -> Bool, toTop: @escaping @MainActor () -> Void) {
      self.atTop = atTop
      self.toTop = toTop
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
}

/// A list's part in its page's request: registered while it is drawn, in sight or not as its tab is.
struct BloomScrollTargetRegistration: ViewModifier {
  let atTop: @MainActor () -> Bool
  let toTop: @MainActor () -> Void
  @Environment(\.bloomScrollTargets) private var page
  @Environment(\.bloomInSight) private var inSight
  @State private var target: BloomScrollTargets.Target?

  func body(content: Content) -> some View {
    content
      .onAppear {
        guard let page, target == nil else { return }
        let made = BloomScrollTargets.Target(atTop: atTop, toTop: toTop)
        made.visible = inSight
        page.add(made)
        target = made
      }
      .onDisappear {
        if let target { page?.remove(target) }
        target = nil
      }
      .onChange(of: inSight) { _, now in target?.visible = now }
  }
}
