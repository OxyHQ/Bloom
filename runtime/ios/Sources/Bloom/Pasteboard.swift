// Bloom (I/O): `Pasteboard.bloom` on iOS, the system pasteboard as text.
//
//     await Pasteboard.general.setString(profileLink)
//     if let text = await Pasteboard.general.string() { draft = text }
//
// UIKit's `UIPasteboard.general` on iOS (reading its text may show the system's paste prompt; `hasStrings` never does), AppKit's
// `NSPasteboard.general` on macOS, both used on the main actor, and a pasteboard in memory where neither exists (Linux, a server).
import Foundation

#if canImport(UIKit)
import UIKit
#elseif canImport(AppKit)
import AppKit
#endif

/// The system's pasteboard, written and read as text.
public final class Pasteboard: @unchecked Sendable {
  /// The general pasteboard, the one copy and paste share.
  public static let general = Pasteboard()

  /// The text of a platform without a system pasteboard.
  private let memory = Locked<String?>(nil)

  init() {}

  /// Puts `text` on the pasteboard, as Copy does.
  public func setString(_ text: String) async {
    #if canImport(UIKit) && !os(watchOS)
    await MainActor.run { UIPasteboard.general.string = text }
    #elseif canImport(AppKit)
    await MainActor.run {
      let board = NSPasteboard.general
      board.clearContents()
      board.setString(text, forType: .string)
    }
    #else
    memory.withLock { $0 = text }
    #endif
  }

  /// The text on the pasteboard, or `none` when it holds none (or the person refused to paste it).
  public func string() async -> String? {
    #if canImport(UIKit) && !os(watchOS)
    return await MainActor.run { UIPasteboard.general.hasStrings ? UIPasteboard.general.string : nil }
    #elseif canImport(AppKit)
    return await MainActor.run { NSPasteboard.general.string(forType: .string) }
    #else
    return memory.withLock { $0 }
    #endif
  }

  /// Whether the pasteboard holds text, without reading it.
  public func hasStrings() async -> Bool {
    #if canImport(UIKit) && !os(watchOS)
    return await MainActor.run { UIPasteboard.general.hasStrings }
    #elseif canImport(AppKit)
    return await MainActor.run { NSPasteboard.general.availableType(from: [.string]) != nil }
    #else
    return memory.withLock { $0 != nil }
    #endif
  }

  /// During a port only (a React Native app's own clipboard): a native build has the system's, so it is not used.
  public static func install(_ clipboard: JSONValue) { _ = clipboard }
}
