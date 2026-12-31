#if canImport(SwiftUI)
import SwiftUI

/// The same shortcut grammar as the DOM's chord.ts. Keep arbitrary hints (including already drawn glyphs) verbatim.
enum BloomKeyCaps {
  private static let names = [
    "enter": "↩", "return": "↩", "escape": "⎋", "esc": "⎋", "tab": "⇥", "backspace": "⌫", "delete": "⌦",
    "home": "↖", "end": "↘", "pageup": "⇞", "pagedown": "⇟", "insert": "Insert", "space": "Space", " ": "Space",
    "plus": "+", "arrowup": "↑", "up": "↑", "arrowdown": "↓", "down": "↓",
    "arrowleft": "←", "left": "←", "arrowright": "→", "right": "→",
  ]

  private static func chord(_ step: Substring) -> String? {
    var rest = step.lowercased()[...]
    var modifiers: Set<String> = []
    while rest.count > 1, let plus = rest.firstIndex(of: "+") {
      let name = String(rest[..<plus])
      guard ["mod", "ctrl", "alt", "shift", "meta"].contains(name) else { return nil }
      modifiers.insert(name == "mod" ? "meta" : name)
      rest = rest[rest.index(after: plus)...]
    }
    let key: String
    if let label = names[String(rest)] {
      key = label
    } else if rest.count == 1 {
      key = rest.uppercased()
    } else if rest.first == "f", let number = Int(rest.dropFirst()), (1...24).contains(number), rest == "f\(number)" {
      key = rest.uppercased()
    } else {
      return nil
    }
    let symbols = [("ctrl", "⌃"), ("alt", "⌥"), ("shift", "⇧"), ("meta", "⌘")]
    return symbols.compactMap { modifiers.contains($0.0) ? $0.1 : nil }.joined() + key
  }

  static func labels(_ text: String) -> [String] {
    let steps = text == " " ? [text[...]] : text.split(whereSeparator: \.isWhitespace)
    let caps = steps.compactMap(chord)
    return !caps.isEmpty && caps.count == steps.count ? caps : [text]
  }
}

/// A key cap for each step of a shortcut, in Apple's modifier order.
public struct Kbd: View {
  private let caps: [String]
  private var size: Tokens.KbdSize = .md
  @Environment(\.bloomPalette) private var palette

  public init(_ keys: String) { caps = BloomKeyCaps.labels(keys) }
  public func size(_ value: Tokens.KbdSize) -> Self { var k = self; k.size = value; return k }

  public var body: some View {
    let small = size == .sm
    SwiftUI.HStack(spacing: 4) {
      ForEach(caps.indices, id: \.self) { index in
        if index > 0 { Text("then").bloomFont(12).bloomLeading(16) }
        Text(caps[index]).bloomFont(small ? 11 : 12).bloomLeading(small ? 15 : 16).bloomWeight(.semibold)
          .padding(.horizontal, 4).padding(.vertical, small ? 1 : 2)
          .background(palette.color(.popover), in: SwiftUI.Capsule())
      }
    }
    .bloomForeground(BloomColor(.muted))
    .accessibilityElement(children: .combine)
  }
}
#endif
