import SwiftUI
import UIKit
import XCTest
import Network
@testable import ConnectionCheckAppHost
import Bloom
import BloomUI

@MainActor final class ConnectionTests: XCTestCase {
  func testTheSystemDeliversAnOfflinePathToTheAppMonitor() async throws {
    let monitor = NWPathMonitor(prohibitedInterfaceTypes: [.wifi, .cellular, .wiredEthernet, .loopback, .other])
    let connection = BloomAppConnection(monitor: monitor)
    let clock = ContinuousClock()
    let deadline = clock.now.advanced(by: .seconds(8))
    while connection.notice == nil && clock.now < deadline {
      try await Task.sleep(for: .milliseconds(20))
    }
    XCTAssertEqual(connection.notice, .offline)
  }

  func testStartupRecoveryAndAnotherOutage() async throws {
    let connection = BloomAppConnection(monitor: nil, restoredDuration: .milliseconds(60))
    XCTAssertNil(connection.notice)
    connection.receive(.satisfied)
    connection.receive(.requiresConnection)
    XCTAssertNil(connection.notice)
    connection.receive(.unsatisfied)
    XCTAssertEqual(connection.notice, .offline)
    connection.receive(.satisfied)
    XCTAssertEqual(connection.notice, .restored)
    connection.receive(.unsatisfied)
    try await Task.sleep(for: .milliseconds(150))
    XCTAssertEqual(connection.notice, .offline)
    connection.receive(.satisfied)
    try await Task.sleep(for: .milliseconds(150))
    XCTAssertNil(connection.notice)
    XCTAssertEqual(BloomConnectionMessages.text(.offline, locale: "es-MX"), "Sin conexión a internet")
    XCTAssertEqual(BloomConnectionMessages.text(.restored, locale: "ja-JP"), "オンラインに戻りました")
    XCTAssertEqual(BloomConnectionMessages.text(.offline, locale: "xx"), "No internet connection")
  }

  func testTheNoticeConsumesOnlyItsOwnHeightAndKeepsThePageMounted() async throws {
    let scene = try XCTUnwrap(UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first)
    let window = UIWindow(windowScene: scene)
    let connection = BloomAppConnection(monitor: nil, restoredDuration: .milliseconds(700))
    let controller = UIHostingController(rootView:
      BloomThemeProvider {
        BloomConnectionFrame(connection: connection) {
          PageProbe().frame(maxWidth: .infinity, maxHeight: .infinity)
        }
      })
    window.rootViewController = controller
    let previous = scene.windows.first(where: \.isKeyWindow)
    window.makeKeyAndVisible()
    defer {
      window.isHidden = true
      previous?.makeKey()
    }
    func settle() async throws {
      controller.view.setNeedsLayout()
      controller.view.layoutIfNeeded()
      try await Task.sleep(for: .milliseconds(80))
      controller.view.layoutIfNeeded()
    }
    try await settle()
    let page = try XCTUnwrap(findProbe(controller.view))
    let initialY = page.convert(.zero, to: window).y
    let safeTop = window.safeAreaInsets.top
    XCTAssertGreaterThan(safeTop, 0)
    XCTAssertGreaterThan(page.bounds.height, 0)
    XCTAssertEqual(initialY, safeTop, accuracy: 1)
    connection.receive(.unsatisfied)
    try await settle()
    XCTAssertIdentical(findProbe(controller.view), page)
    let offlineY = page.convert(.zero, to: window).y
    let label = UIHostingController(rootView:
      BloomThemeProvider {
        BloomUI.Text(BloomConnectionMessages.text(.offline, locale: BloomLocale.current.identifier))
          .bloomFont(.caption1).bloomWeight(.medium)
          .padding(.vertical, 4)
      })
    let reference = label.sizeThatFits(in: CGSize(width: window.bounds.width, height: 1024)).height
    XCTAssertGreaterThan(reference, 12)
    XCTAssertEqual(offlineY - initialY, reference, accuracy: 1)
    connection.receive(.satisfied)
    try await settle()
    XCTAssertEqual(page.convert(.zero, to: window).y, offlineY, accuracy: 1)
    try await Task.sleep(for: .milliseconds(850))
    try await settle()
    XCTAssertIdentical(findProbe(controller.view), page)
    XCTAssertEqual(page.convert(.zero, to: window).y, initialY, accuracy: 1)
    XCTAssertGreaterThan(page.bounds.height, 0)
  }

  private func findProbe(_ view: UIView) -> UIView? {
    if view.accessibilityIdentifier == "connection-page-probe" { return view }
    return view.subviews.lazy.compactMap { self.findProbe($0) }.first
  }
}

private struct PageProbe: UIViewRepresentable {
  func makeUIView(context: Context) -> UIView {
    let view = UIView()
    view.accessibilityIdentifier = "connection-page-probe"
    return view
  }
  func updateUIView(_ uiView: UIView, context: Context) {}
}
