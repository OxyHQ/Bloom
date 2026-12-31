#if canImport(SwiftUI)
import SwiftUI
import Testing
@testable import BloomUI

@Test func matchedMenuUsesTheComposerCornerInsideTheSafeArea() {
  let layout = SheetMenuLayout(trigger: CGRect(x: 12, y: 720, width: 48, height: 48), width: 288,
    insets: EdgeInsets(top: 54, leading: 0, bottom: 34, trailing: 0))
  let area = layout.available(in: CGSize(width: 390, height: 844))
  #expect(area == CGRect(x: 8, y: 62, width: 374, height: 740))
  #expect(layout.origin(size: CGSize(width: 288, height: 208), within: area) == CGPoint(x: 12, y: 560))
  // Another action or a larger type size raises the top; the corner touching the trigger stays put.
  #expect(layout.origin(size: CGSize(width: 288, height: 272), within: area) == CGPoint(x: 12, y: 496))
}

@Test func matchedMenuFitsAtAnOppositeCornerOrInsideAShortWindow() {
  let layout = SheetMenuLayout(trigger: CGRect(x: 755, y: 0, width: 44, height: 44), width: 288,
    insets: EdgeInsets(top: 0, leading: 55, bottom: 20, trailing: 55))
  let area = layout.available(in: CGSize(width: 800, height: 240))
  #expect(area == CGRect(x: 63, y: 8, width: 674, height: 204))
  #expect(layout.origin(size: CGSize(width: 288, height: 144), within: area) == CGPoint(x: 449, y: 8))
  let small = layout.available(in: CGSize(width: 300, height: 200))
  #expect(small.width < layout.width)
  #expect(layout.origin(size: small.size, within: small) == small.origin)
  #expect(layout.available(in: .zero).size == .zero)
}
#endif

#if canImport(AppKit) && canImport(SwiftUI)
import AppKit

@MainActor private final class MenuState: ObservableObject {
  @Published var menu = false
  @Published var sheet = false
  var rows = CGRect.zero
  var card = CGRect.zero
  var firstFrame: CGRect?
  var mounts = 0
}

private struct MenuFixture: View {
  @Namespace private var scope
  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  @ObservedObject var state: MenuState

  var body: some View {
    BloomPlatformMenu(SwiftUI.Text("Attach").frame(width: 44, height: 44)) {
      SwiftUI.Color.clear.frame(height: 192).background {
        GeometryReader { proxy in
          SwiftUI.Color.clear
            .onAppear { state.rows = proxy.frame(in: .global) }
            .onDisappear { state.rows = .zero }
            .onChange(of: proxy.frame(in: .global)) { _, frame in state.rows = frame }
        }
      }
    }
    .presented($state.menu).menuStyle(.prominent)
    .bloomGlassID("picker", scope)
    .bloomDetachedSheet(isPresented: $state.sheet, radius: 42, detached: false, showDragIndicator: false,
      glassIdentity: .init("picker", in: scope), glassTransition: .matchedGeometry, detents: [.fraction(0.6)],
      bleed: true, scrollable: false, backdrop: .clear) {
        GeometryReader { proxy in
          SwiftUI.Color.clear
            .onAppear {
              state.mounts += 1
              state.card = proxy.frame(in: .global)
              state.firstFrame = reduceMotion ? nil : state.card
            }
            .onDisappear { state.card = .zero }
            .onChange(of: proxy.frame(in: .global)) { _, frame in state.card = frame }
        }
      }
    .padding(12)
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomLeading)
    .bloomSheetHost()
  }
}

@Test @MainActor func menuAndFixedHeightSheetShareTheViewportWithoutMountingEarly() throws {
  _ = NSApplication.shared
  let state = MenuState()
  let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 390, height: 780),
    styleMask: [.borderless], backing: .buffered, defer: false)
  window.isReleasedWhenClosed = false
  let host = NSHostingView(rootView: MenuFixture(state: state))
  window.contentView = host
  window.orderBack(nil)
  defer { window.close() }
  func settle(_ ready: () -> Bool) {
    for _ in 0..<120 {
      host.layoutSubtreeIfNeeded()
      if ready() { return }
      RunLoop.main.run(until: Date().addingTimeInterval(0.015))
    }
  }

  for cycle in 1...2 {
    state.menu = true
    // While the menu grows its first layout can still be the 44-point trigger.
    settle { state.rows.width.rounded() == 272 && state.rows.maxY.rounded() == 760 }
    #expect(state.rows.height.rounded() == 192)
    #expect(state.rows.width.rounded() == 272)
    #expect(state.rows.minX.rounded() == 20)
    #expect(state.rows.maxY.rounded() == 760)
    #expect(state.mounts == cycle - 1)
    let menu = state.rows.insetBy(dx: -8, dy: -8)
    state.menu = false
    state.sheet = true
    settle { state.card.width.rounded() == 390 && state.card.height.rounded() == 468 && state.rows == .zero }
    #expect(state.rows == .zero)
    if let first = state.firstFrame {
      #expect(first.integral == menu.integral)
    }
    #expect(state.card.width.rounded() == 390 && state.card.height.rounded() == 468)
    #expect(state.mounts == cycle)
    state.sheet = false
    settle { state.card == .zero }
    #expect(state.card == .zero)
  }
}
#endif
