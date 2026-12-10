// `.keyboardShortcut("k", .command)`: a key of a hardware keyboard (an iPad's, a Mac's) that presses the view, as on the DOM and
// Android. SwiftUI binds a key to a button only, so the view carries an invisible button with the key that runs its press (the
// trailing action, else the Button's own); `.textFields` and `.global` say nothing more here (a SwiftUI shortcut reaches the window
// whatever has the focus), `.scoped` is the compiler's to refuse.
#if canImport(SwiftUI)
import SwiftUI

extension Tokens.ShortcutFlag {
  var eventModifier: EventModifiers? {
    switch self {
    case .command: .command
    case .control: .control
    case .option: .option
    case .shift: .shift
    default: nil
    }
  }
}

/// A key's SwiftUI equivalent (`"/"`, `"j"`, `"enter"`, `"escape"`, an arrow).
func bloomKeyEquivalent(_ key: String) -> KeyEquivalent? {
  switch key.lowercased() {
  case "enter", "return": .return
  case "escape", "esc": .escape
  case "tab": .tab
  case "space": .space
  case "delete", "backspace": .delete
  case "arrowup", "up": .upArrow
  case "arrowdown", "down": .downArrow
  case "arrowleft", "left": .leftArrow
  case "arrowright", "right": .rightArrow
  default: key.count == 1 ? KeyEquivalent(Character(key.lowercased())) : nil
  }
}

struct BloomKeyboardShortcut: ViewModifier {
  let key: String
  let flags: [Tokens.ShortcutFlag]
  let action: (@MainActor () -> Void)?

  func body(content: Content) -> some View {
    content.background {
      if let action, let equivalent = bloomKeyEquivalent(key) {
        SwiftUI.Button(action: { action() }) { SwiftUI.EmptyView() }
          .keyboardShortcut(equivalent, modifiers: EventModifiers(flags.compactMap(\.eventModifier)))
          .opacity(0)
          .frame(width: 0, height: 0)
          .accessibilityHidden(true)
      }
    }
  }
}

extension View {
  /// `.keyboardShortcut("j") { next() }`: the key (with its modifier flags) runs `action`.
  public func bloomKeyboardShortcut(
    _ key: String, _ flags: Tokens.ShortcutFlag..., action: (@MainActor () -> Void)? = nil
  ) -> some View {
    modifier(BloomKeyboardShortcut(key: key, flags: flags, action: action))
  }
}

extension Button {
  /// `Button("Count") { … }.keyboardShortcut("/", .command)`: the key presses the Button.
  public func bloomKeyboardShortcut(
    _ key: String, _ flags: Tokens.ShortcutFlag..., action: (@MainActor () -> Void)? = nil
  ) -> some View {
    modifier(BloomKeyboardShortcut(key: key, flags: flags, action: action ?? self.action))
  }
}
#endif
