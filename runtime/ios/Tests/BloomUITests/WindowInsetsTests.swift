#if canImport(SwiftUI)
import SwiftUI
import Testing
@testable import BloomUI

@Suite @MainActor struct WindowInsetsTests {
  @Test func contentFollowsItsOwnWindowUntilTheScreenOverridesIt() {
    var window = EnvironmentValues()
    #expect(window.safeAreaInsets == EdgeInsets())
    window.safeAreaInsets = EdgeInsets(top: 62, leading: 0, bottom: 34, trailing: 0)
    #expect(window.contentInsets == window.safeAreaInsets)
    var screen = window
    screen.contentInsets = EdgeInsets()
    window.safeAreaInsets = EdgeInsets(top: 0, leading: 62, bottom: 20, trailing: 62)
    #expect(window.contentInsets == window.safeAreaInsets)
    #expect(screen.contentInsets == EdgeInsets())
    #expect(screen.safeAreaInsets.top == 62)
  }
}

#if canImport(AppKit)
import AppKit

@MainActor private final class PanelState: ObservableObject {
  @Published var reading = false
  var visible: Bool?
  var insets: EdgeInsets?
}

private struct PanelProbe: View {
  @ObservedObject var state: PanelState
  @Environment(\.safeAreaInsets) private var safe

  var body: some View {
    SwiftUI.Group {
      if state.reading {
        SwiftUI.Color.blue.onAppear { state.visible = true }
      } else {
        SwiftUI.Color.orange
          .bloomTopToolbar(TopToolbar("Messages").inPage().bloomNavigationBarBackButtonHidden())
          .onAppear { state.visible = false }
      }
    }
    .environment(\.bloomPanelRow, true)
    .onChange(of: safe, initial: true) { _, value in state.insets = value }
  }
}

extension WindowInsetsTests {
  @Test func aPanelCanChangeContentWhileTheSceneInsetsChange() async throws {
    _ = NSApplication.shared
    let state = PanelState()
    let host = NSHostingView(rootView: BloomThemeProvider { PanelProbe(state: state) })
    let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 390, height: 720),
      styleMask: [.borderless], backing: .buffered, defer: false)
    window.isReleasedWhenClosed = false
    window.contentView = host
    defer { window.close() }

    func show(reading: Bool, top: CGFloat, left: CGFloat) async throws {
      host.additionalSafeAreaInsets = NSEdgeInsets(top: top, left: left, bottom: 0, right: 0)
      state.reading = reading
      let expected = EdgeInsets(top: top, leading: left, bottom: 0, trailing: 0)
      for _ in 0..<50 {
        host.layoutSubtreeIfNeeded()
        if state.visible == reading && state.insets == expected { return }
        try await Task.sleep(for: .milliseconds(20))
      }
      #expect(state.visible == reading)
      #expect(state.insets == expected)
    }
    try await show(reading: false, top: 62, left: 0)
    try await show(reading: true, top: 0, left: 62)
    try await show(reading: false, top: 0, left: 0)
  }
}
#endif
#endif
