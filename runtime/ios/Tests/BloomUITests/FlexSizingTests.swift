#if canImport(SwiftUI)
import SwiftUI
import Testing
@testable import BloomUI

@Suite @MainActor struct FlexSizingTests {
  #if os(macOS)
  @Test func onLayoutMeasuresTheRootCanvasBeforeItHasContent() async throws {
    var size: CGSize?
    let canvas = BloomUI.ZStack {
      SwiftUI.Color.clear.frame(height: 0)
    }
    .bloomFrame(width: .full, height: .full)
    .bloomClipped()
    .bloomOnLayout { size = CGSize(width: $0.width, height: $0.height) }
    let host = NSHostingView(rootView: canvas)
    for target in [CGSize(width: 402, height: 874), CGSize(width: 874, height: 402)] {
      host.frame = CGRect(origin: .zero, size: target)
      for _ in 0..<30 {
        host.layoutSubtreeIfNeeded()
        if size == target { break }
        try await Task.sleep(for: .milliseconds(10))
      }
      #expect(size == target)
    }
  }

  @Test func onLayoutTracksTheNearestStackWhenOnlyAPrecedingRowChanges() async throws {
    final class Frames: ObservableObject {
      @Published var first: CGFloat = 40
      var row: BloomLayoutEvent?
      var icon: BloomLayoutEvent?
    }
    struct Rows: View {
      @ObservedObject var frames: Frames
      var body: some View {
        BloomUI.VStack(alignment: .leading, spacing: 4) {
          SwiftUI.Color.clear.frame(width: 240, height: frames.first)
          BloomUI.HStack(alignment: .top, spacing: 8) {
            SwiftUI.Color.clear.frame(width: 32, height: 40)
            SwiftUI.Color.red.frame(width: 24, height: 24).bloomOnLayout { frames.icon = $0 }
          }
          .bloomOnLayout { frames.row = $0 }
        }
        .padding(22)
      }
    }
    let frames = Frames()
    let host = NSHostingView(rootView: Rows(frames: frames))
    host.frame = CGRect(x: 0, y: 0, width: 320, height: 280)
    for height: CGFloat in [40, 60] {
      frames.first = height
      let expectedY = Double(height) + 4
      for _ in 0..<30 {
        host.layoutSubtreeIfNeeded()
        if frames.row?.y == expectedY && frames.icon != nil { break }
        try await Task.sleep(for: .milliseconds(10))
      }
      let row = try #require(frames.row)
      let icon = try #require(frames.icon)
      #expect(row.y == expectedY)
      #expect(row.height == 40)
      #expect(icon.x == 40 && icon.y == 0)
      #expect(icon.width == 24)
    }
  }
  #endif

  @Test func aFullWidthButtonKeepsItsMeasuredHeightOnThePressTarget() {
    let action = BloomUI.Button("Compose").bloomFrame(width: .full, height: 50.0)
    #expect(action.content.spansWidth)
    #expect(action.content.fixedHeight == 50)
    #expect(action.width == .full)
  }

  @Test func aFixedColumnContainingAFullFrameLeavesSpaceForTheReader() throws {
    // ShellPanel fills its own proposed width. ThreadPanels fixes the first
    // panel and grows the second into the remaining room.
    let row = BloomUI.HStack(alignment: .top, spacing: 8) {
      SwiftUI.Color.red.bloomFrame(width: .full, height: .full)
        .bloomFrame(width: 324.0, height: .full).bloomShrink(.never)
      SwiftUI.Color.green.bloomFrame(width: .full, height: .full)
        .bloomFrame(height: .full).bloomGrow().bloomBasis(.none).bloomShrink(.normal)
    }
    for width in [756, 834, 1194] {
      let view = row.frame(width: CGFloat(width), height: 4)
      let image = try #require(ImageRenderer(content: view).cgImage)
      var pixels = [UInt8](repeating: 0, count: image.width * image.height * 4)
      try pixels.withUnsafeMutableBytes { bytes in
        let context = try #require(CGContext(data: bytes.baseAddress, width: image.width, height: image.height,
          bitsPerComponent: 8, bytesPerRow: image.width * 4, space: CGColorSpaceCreateDeviceRGB(),
          bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue))
        context.draw(image, in: CGRect(x: 0, y: 0, width: image.width, height: image.height))
      }
      #expect(pixels[323 * 4] > 100)
      #expect(pixels[327 * 4 + 3] == 0)
      #expect(pixels[332 * 4 + 1] > 100)
      #expect(pixels[(width - 1) * 4 + 1] > 100)
    }
  }

  @Test func aStackChangesItsAxisWithoutChangingItsChildren() throws {
    func size(_ view: some View) throws -> CGSize {
      let image = try #require(ImageRenderer(content: view).cgImage)
      return CGSize(width: image.width, height: image.height)
    }
    let column = BloomUI.VStack(alignment: .center, spacing: 5) {
      SwiftUI.Color.red.frame(width: 20, height: 10)
      SwiftUI.Color.green.frame(width: 30, height: 15)
    }
    let row = BloomUI.HStack(alignment: .center, spacing: 5) {
      SwiftUI.Color.red.frame(width: 20, height: 10)
      SwiftUI.Color.green.frame(width: 30, height: 15)
    }
    let tall = CGSize(width: 30, height: 30)
    let wide = CGSize(width: 55, height: 15)
    #expect(try size(column) == tall)
    #expect(try size(row) == wide)
    for short in [true, false] {
      let stage = column.axis(short ? .horizontal : .vertical).justify(.center)
      #expect(try size(stage) == (short ? wide : tall))
      #expect(try size(stage.wrap()) == (short ? wide : tall))
    }
    #expect(try size(row.axis(.vertical)) == tall)
    #expect(try size(row.axis(.vertical).wrap()) == tall)
    let vertical = row.verticalSpacing(9).axis(.vertical)
    #expect(try size(vertical) == CGSize(width: 30, height: 34))
    // A height of 30 forces two columns: the 9-point vertical gap no longer fits, and the columns stay 5 apart.
    #expect(try size(vertical.wrap().frame(height: 30)) == CGSize(width: 55, height: 30))
    #expect(try size(column.axis(.horizontal).wrap().frame(width: 35)) == CGSize(width: 35, height: 30))
  }

  @Test func anUpperBoundFitsSmallContentAndWrapsLongContent() throws {
    func image(_ text: String) throws -> CGImage {
      try #require(ImageRenderer(content: SwiftUI.Text(verbatim: text).bloomFrame(maxWidth: 100)).cgImage)
    }
    let short = try image("OK")
    let long = try image(Array(repeating: "message", count: 6).joined(separator: " "))
    #expect(short.width < 40)
    #expect(long.width <= 100)
    #expect(long.height > short.height)
  }

  @Test func aFullWidthAspectRatioTakesTheFinalWidthInALeadingColumn() throws {
    for width in [100, 190, 260] {
      let row = BloomUI.VStack(alignment: .leading, spacing: .none) {
        SwiftUI.Color.red.bloomFrame(width: .full).bloomAspectRatio(2)
          .bloomMargin(.top, .sm)
      }.frame(width: CGFloat(width))
      let image = try #require(ImageRenderer(content: row).cgImage)
      #expect(image.width == width)
      #expect(image.height == width / 2 + Int(Tokens.Space.sm.value))
    }
  }

  /// A full-width child widens the leading column around it (SwiftUI's and Compose's rule): the sign-in sheet's
  /// "Continue with Oxy" and its divider span the sheet, not the widest word.
  @Test func aFullWidthChildWidensTheLeadingColumnAroundIt() throws {
    let sheet = BloomUI.VStack(alignment: .leading, spacing: .none) {
      BloomUI.VStack(alignment: .leading, spacing: .none) {
        SwiftUI.Color.red.frame(width: 10, height: 4)
        SwiftUI.Color.green.frame(height: 4).bloomFrame(width: .full)
      }
    }.frame(width: 120)
    let image = try #require(ImageRenderer(content: sheet).cgImage)
    var pixels = [UInt8](repeating: 0, count: image.width * image.height * 4)
    try pixels.withUnsafeMutableBytes { bytes in
      let context = try #require(CGContext(data: bytes.baseAddress, width: image.width, height: image.height,
        bitsPerComponent: 8, bytesPerRow: image.width * 4, space: CGColorSpaceCreateDeviceRGB(),
        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue))
      context.draw(image, in: CGRect(x: 0, y: 0, width: image.width, height: image.height))
    }
    #expect(image.width == 120)
    // The green rule's last column, on the bottom row.
    #expect(pixels[((image.height - 1) * image.width + 119) * 4 + 1] > 100)
  }

  @Test func numericFlexSharesTheRowAfterAnotherModifierSetsShrink() throws {
    let row = BloomUI.HStack(alignment: .center, spacing: .none) {
      SwiftUI.Color.red.frame(height: 4).bloomFlex("1").bloomShrink(.normal)
      SwiftUI.Color.green.frame(height: 4).bloomFlex(.one)
    }.frame(width: 80)
    let image = try #require(ImageRenderer(content: row).cgImage)
    var pixels = [UInt8](repeating: 0, count: image.width * image.height * 4)
    try pixels.withUnsafeMutableBytes { bytes in
      let context = try #require(CGContext(data: bytes.baseAddress, width: image.width, height: image.height,
        bitsPerComponent: 8, bytesPerRow: image.width * 4, space: CGColorSpaceCreateDeviceRGB(),
        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue))
      context.draw(image, in: CGRect(x: 0, y: 0, width: image.width, height: image.height))
    }
    #expect(image.width == 80)
    #expect(pixels[39 * 4] > pixels[39 * 4 + 1])
    #expect(pixels[40 * 4 + 1] > pixels[40 * 4])
  }

  @Test func spacerPushesTheTrailingViewToTheEdge() throws {
    let row = BloomUI.HStack(alignment: .center) {
      SwiftUI.Spacer(minLength: 0).bloomGrow()
      SwiftUI.Color.red.frame(width: 10, height: 4)
    }.frame(width: 100)
    let image = try #require(ImageRenderer(content: row).cgImage)
    var pixels = [UInt8](repeating: 0, count: image.width * image.height * 4)
    let space = CGColorSpaceCreateDeviceRGB()
    try pixels.withUnsafeMutableBytes { data in
      let context = try #require(CGContext(data: data.baseAddress, width: image.width, height: image.height,
        bitsPerComponent: 8, bytesPerRow: image.width*4, space: space,
        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue))
      context.draw(image, in: CGRect(x: 0, y: 0, width: image.width, height: image.height))
    }
    #expect(pixels[3] == 0)
    #expect(pixels[(image.width - 1)*4 + 3] == 255)
  }

  /// `.flex("1").basis("64")` beside `.flex("1")` (oxy's account dialog): the basis is over the flex's 0, so the row's 160 minus 64
  /// is shared equally: 48 and 112.
  @Test func aBasisStartsTheShareFromItsLength() throws {
    let row = BloomUI.HStack(alignment: .center, spacing: .none) {
      SwiftUI.Color.red.frame(height: 4).bloomFlex("1")
      SwiftUI.Color.green.frame(height: 4).bloomFlex("1").bloomBasis("64")
    }.frame(width: 160)
    let image = try #require(ImageRenderer(content: row).cgImage)
    var pixels = [UInt8](repeating: 0, count: image.width * image.height * 4)
    try pixels.withUnsafeMutableBytes { bytes in
      let context = try #require(CGContext(data: bytes.baseAddress, width: image.width, height: image.height,
        bitsPerComponent: 8, bytesPerRow: image.width * 4, space: CGColorSpaceCreateDeviceRGB(),
        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue))
      context.draw(image, in: CGRect(x: 0, y: 0, width: image.width, height: image.height))
    }
    #expect(image.width == 160)
    #expect(pixels[47 * 4] > pixels[47 * 4 + 1])
    #expect(pixels[48 * 4 + 1] > pixels[48 * 4])
  }
}
#endif
