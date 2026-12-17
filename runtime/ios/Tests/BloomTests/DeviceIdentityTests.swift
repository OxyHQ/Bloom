// Device.bloom on iOS: `Device.current` is read once, says no browser, and its names are the same as Android's and the web's.
import Foundation
import Testing
@testable import Bloom

@Suite struct DeviceIdentityTests {
  @Test func currentIsReadOnceAndHasNoBrowser() {
    let device = Device.current
    #expect(device == Device.current)
    #expect(device.platform == .ios)
    #expect(device.browser == nil)
    #expect(device.osVersion?.isEmpty == false)
    #if canImport(UIKit)
    #expect([OperatingSystem.ios, .ipados].contains(device.os))
    #expect(device.model?.isEmpty == false)
    #else
    #expect(device.os == .macos)
    #endif
  }

  @Test func rawValuesAndNamesMatchTheStandardLibrary() {
    #expect(OperatingSystem.allCases.map(\.rawValue) == ["android", "ios", "ipados", "macos", "windows", "linux", "chromeos", "other"])
    #expect(OperatingSystem.ipados.displayName == "iPadOS")
    #expect(OperatingSystem.other.displayName == "Unknown")
    #expect(BrowserFamily.allCases.map(\.rawValue) == ["chrome", "edge", "firefox", "safari", "samsungInternet", "opera", "other"])
    #expect(BrowserFamily.samsungInternet.displayName == "Samsung Internet")
    #expect(BrowserFamily.other.displayName == "Browser")
    #expect(DevicePlatform(rawValue: "web") == .web)
  }
}
