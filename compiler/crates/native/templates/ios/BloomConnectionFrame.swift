import Bloom
import BloomUI
import Foundation
import Network
import SwiftUI
#if canImport(UIKit)
import UIKit
#endif

/// Created once by the generated App and shared by its windows.
@MainActor final class BloomAppConnection: ObservableObject {
  enum Notice: String { case offline, restored }
  @Published private(set) var notice: Notice?
  private let monitor: NWPathMonitor?
  private let restoredDuration: Duration
  private var dismiss: Task<Void, Never>?

  init(monitor: NWPathMonitor? = NWPathMonitor(), restoredDuration: Duration = .milliseconds(2500)) {
    self.monitor = monitor
    self.restoredDuration = restoredDuration
    // Path callbacks arrive in order on the main queue, the same executor as the UI.
    monitor?.pathUpdateHandler = { [weak self] path in
      MainActor.assumeIsolated { self?.receive(path.status) }
    }
    monitor?.start(queue: .main)
  }

  deinit {
    monitor?.cancel()
    dismiss?.cancel()
  }

  func receive(_ status: NWPath.Status) {
    switch status {
    case .unsatisfied:
      guard notice != .offline else { return }
      dismiss?.cancel()
      dismiss = nil
      notice = .offline
    case .satisfied:
      guard notice == .offline else { return }
      notice = .restored
      dismiss = Task { [weak self, restoredDuration] in
        do { try await Task.sleep(for: restoredDuration) } catch { return }
        self?.notice = nil
      }
    case .requiresConnection:
      // An on-demand path can be established; wait for an actual connectivity result.
      break
    @unknown default: break
    }
  }
}

struct BloomConnectionFrame<Content: View>: View {
  @ObservedObject var connection: BloomAppConnection
  @Environment(\.bloomPalette) private var palette
  private let content: Content

  init(connection: BloomAppConnection, @ViewBuilder content: () -> Content) {
    self.connection = connection
    self.content = content()
  }

  var body: some View {
    content.safeAreaInset(edge: .top, spacing: 0) {
      if let notice = connection.notice {
        let message = BloomConnectionMessages.text(notice, locale: BloomLocale.current.identifier)
        BloomUI.Text(verbatim: message)
          .bloomFont(.caption1)
          .bloomWeight(.medium)
          .multilineTextAlignment(.center)
          .padding(.vertical, 4)
          .frame(maxWidth: .infinity)
          .background(palette.color("backgroundSecondary"), ignoresSafeAreaEdges: .top)
          .accessibilityIdentifier("bloom-connection-notice")
          .allowsHitTesting(false)
          #if canImport(UIKit)
          .task(id: message) {
            if UIAccessibility.isVoiceOverRunning {
              UIAccessibility.post(notification: .announcement, argument: message)
            }
          }
          #endif
      } else {
        // Empty optional inset content may accept the full proposal on hosting controllers.
        SwiftUI.Color.clear.frame(height: 0).allowsHitTesting(false).accessibilityHidden(true)
      }
    }
  }
}

enum BloomConnectionMessages {
  private static let catalog: [String: [String: String]] = {
    guard let file = Bundle.main.url(forResource: "bloom-connection-messages", withExtension: "json"),
          let data = try? Data(contentsOf: file),
          let parsed = try? JSONDecoder().decode([String: [String: String]].self, from: data)
    else { return [:] }
    return parsed
  }()

  static func text(_ notice: BloomAppConnection.Notice, locale: String) -> String {
    let language = locale.split(whereSeparator: { $0 == "-" || $0 == "_" }).first?.lowercased() ?? "en"
    return catalog[language]?[notice.rawValue] ?? catalog["en"]?[notice.rawValue]
      ?? (notice == .offline ? "No internet connection" : "Back online")
  }
}
