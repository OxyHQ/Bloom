// `stdlib/Bloom/MediaRender.bloom`'s views on SwiftUI: `SnapshotView` records what its content draws for its `ViewSnapshot`, which
// renders it again at the size asked for (`ImageRenderer`: words and paths drawn sharp at that size, as Compose's `GraphicsLayer`
// replays its display list on Android); `Placed` moves, sizes and turns its content as `MediaRender.compose` places media.
// `Filtered` draws its content as it is on iOS for now: SwiftUI has no colour matrix for a view (Android's layer paint, the web's
// `feColorMatrix`), and its shader effects need a Metal library the runtime does not ship yet.
#if canImport(SwiftUI)
import SwiftUI
import Bloom

/// Records what a `SnapshotView` draws, for `image(width:height:)`. Hold it in a `@State`.
@MainActor public final class ViewSnapshot {
  fileprivate var content: AnyView?
  fileprivate var size: CGSize = .zero

  public nonisolated init() {}

  /// What the view drew last, as a PNG of `width` × `height` pixels (clear where it drew nothing): none before it has drawn.
  public func image(width: Double, height: Double) async -> RenderedMedia? {
    guard let content, size.width > 0, size.height > 0, width > 0, height > 0 else { return nil }
    let renderer = ImageRenderer(content: content.frame(width: size.width, height: size.height))
    renderer.scale = CGFloat(width) / size.width
    renderer.isOpaque = false
    #if canImport(UIKit)
    guard let data = renderer.uiImage?.pngData() else { return nil }
    #else
    guard let cg = renderer.cgImage, let data = NSBitmapImageRep(cgImage: cg).representation(using: .png, properties: [:]) else { return nil }
    #endif
    let name = "snapshot-\(UUID().uuidString).png"
    let file = FileManager.default.temporaryDirectory.appendingPathComponent(name)
    do { try data.write(to: file) } catch { return nil }
    guard let url = BloomURL(string: file.absoluteString) else { return nil }
    return RenderedMedia(url: url, name: name, size: data.count, mimeType: "image/png", duration: 0)
  }

  /// The theme the app's root draws in (`bloomSnapshotHost()`), which a view drawn off screen takes: `ImageRenderer` draws outside the
  /// app's views, so it inherits none of their environment.
  fileprivate static var theme: (recipe: BloomRecipe, palette: BloomPalette)?

  /// `content` drawn off screen, never shown, as a PNG of `width` × `height` pixels (clear where it draws nothing): laid out in a
  /// frame of `width` × `height` points, centred, one pixel a point, in the app's theme. `ImageRenderer` draws it at once (its
  /// pictures as they are when it is asked). None when it cannot be drawn.
  public static func render<Content: View>(_ content: Content, width: Double, height: Double) async -> RenderedMedia? {
    guard width > 0, height > 0 else { return nil }
    let framed = content.frame(width: CGFloat(width), height: CGFloat(height))
    let themed: AnyView = if let theme = Self.theme {
      AnyView(framed.environment(\.bloomRecipe, theme.recipe).environment(\.bloomPalette, theme.palette))
    } else {
      AnyView(framed)
    }
    let renderer = ImageRenderer(content: themed)
    renderer.scale = 1
    renderer.isOpaque = false
    return written(renderer)
  }

  /// What `renderer` draws, written as a PNG file of the app's: none when it draws nothing.
  private static func written(_ renderer: ImageRenderer<AnyView>) -> RenderedMedia? {
    #if canImport(UIKit)
    guard let data = renderer.uiImage?.pngData() else { return nil }
    #else
    guard let cg = renderer.cgImage, let data = NSBitmapImageRep(cgImage: cg).representation(using: .png, properties: [:]) else { return nil }
    #endif
    let name = "snapshot-\(UUID().uuidString).png"
    let file = FileManager.default.temporaryDirectory.appendingPathComponent(name)
    do { try data.write(to: file) } catch { return nil }
    guard let url = BloomURL(string: file.absoluteString) else { return nil }
    return RenderedMedia(url: url, name: name, size: data.count, mimeType: "image/png", duration: 0)
  }
}

/// Keeps the theme the app's root draws in for `ViewSnapshot.render` (the app's entry puts it on its root).
private struct BloomSnapshotHost: ViewModifier {
  @Environment(\.bloomRecipe) private var recipe
  @Environment(\.bloomPalette) private var palette

  func body(content: Content) -> some View {
    // Kept, not state: recording it invalidates nothing.
    let _ = ViewSnapshot.theme = (recipe, palette)
    content
  }
}

extension View {
  /// The app's root: its theme is the one a view drawn off screen takes (`ViewSnapshot.render`).
  public func bloomSnapshotHost() -> some View { modifier(BloomSnapshotHost()) }
}

/// Its content, drawn as it is, and recorded for its `ViewSnapshot`.
public struct SnapshotView<Content: View>: View {
  let snapshot: ViewSnapshot
  let content: Content

  public init(snapshot: ViewSnapshot, @ViewBuilder content: () -> Content) {
    self.snapshot = snapshot
    self.content = content()
  }

  public var body: some View {
    // The content drawn last is the one recorded (the snapshot is no state: recording it invalidates nothing).
    let _ = snapshot.content = AnyView(content)
    content.onGeometryChange(for: CGSize.self) { $0.size } action: { size in snapshot.size = size }
  }
}

/// Its content drawn through a colour matrix (as it is on iOS for now: see the file's head).
public struct Filtered<Content: View>: View {
  let matrix: Bloom.ColorMatrix
  let content: Content

  public init(matrix: Bloom.ColorMatrix, @ViewBuilder content: () -> Content) {
    self.matrix = matrix
    self.content = content()
  }

  public var body: some View { content }
}

/// Its content as big as its frame, then sized `layout.scale` times and turned `layout.rotation` degrees about its middle, its middle
/// moved to `layout.x`, `layout.y` of the frame, as `MediaRender.compose` places media.
public struct Placed<Content: View>: View {
  let layout: MediaLayout
  let content: Content

  public init(layout: MediaLayout, @ViewBuilder content: () -> Content) {
    self.layout = layout
    self.content = content()
  }

  public var body: some View {
    GeometryReader { frame in
      content
        .frame(width: frame.size.width, height: frame.size.height)
        .scaleEffect(CGFloat(layout.scale))
        .rotationEffect(.degrees(layout.rotation))
        .position(x: frame.size.width * CGFloat(layout.x), y: frame.size.height * CGFloat(layout.y))
    }
  }
}
#endif
