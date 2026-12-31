// `Image` and `Avatar`: pictures from a URL (or a `data:` URL), as today's Bloom draws them on
// iOS (expo-image: memory and disk caches, `cover` by default, no transition unless
// `.crossFade`, no placeholder colour; an avatar's disc is `backgroundTertiary` while it loads).
//
// The pipeline is BloomUI's own (~150 lines, no dependency): bytes from URLSession through a
// disk cache, decoded by ImageIO straight to the drawn pixel size (a 480 px photo drawn at
// 120 pt is decoded at 360 px on a 3x screen, never at full size), kept in a memory cache by
// URL and size. Work is shared per key, so a row that leaves before its picture arrives
// cancels its wait, never another row's decode. A failure is retried after 2 s and 8 s; a
// 404 is not (Avatar.tsx).
#if canImport(SwiftUI)
import SwiftUI
#if canImport(UIKit)
import UIKit
import ImageIO
#endif

/// How a picture fills its frame (`contentFit`).
extension Tokens.ContentFit {
  var mode: SwiftUI.ContentMode {
    switch self {
    case .contain, .scaleDown, .none: .fit
    case .cover, .fill: .fill
    }
  }
}

/// Local thumbnails use a resource name and the gallery may use its
/// web path. Both resolve to the same bundle URL and decoded cache key.
/// Do not reinterpret URLs, arbitrary paths or resources of other types.
enum PackedImage {
  static let extensions = ["png", "webp", "jpg", "jpeg", "gif", "heic"]

  static func url(_ source: String, in bundle: Bundle = .main) -> URL? {
    guard !source.isEmpty, !source.contains(":") else { return nil }
    let relative = source.hasPrefix("/") ? source.dropFirst() : source[...]
    if relative.hasPrefix("resources/") {
      let filename = relative.dropFirst("resources/".count)
      guard !filename.contains("/"), let dot = filename.lastIndex(of: "."), dot != filename.startIndex else { return nil }
      let ext = String(filename[filename.index(after: dot)...])
      guard extensions.contains(ext.lowercased()) else { return nil }
      return bundle.url(forResource: String(filename[..<dot]), withExtension: ext)
    }
    guard !source.contains("/") else { return nil }
    for ext in extensions {
      if let url = bundle.url(forResource: source, withExtension: ext) { return url }
    }
    return nil
  }
}

#if canImport(UIKit)
/// Decoded pictures by URL and pixel size, and the bytes on disk.
actor ImagePipeline {
  static let shared = ImagePipeline()

  private let memory = NSCache<NSString, UIImage>()
  private var inflight: [String: Task<UIImage?, Never>] = [:]
  private let disk: URL = {
    let base = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
    let dir = base.appendingPathComponent("BloomImages", isDirectory: true)
    try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    return dir
  }()
  private let session: URLSession = {
    let config = URLSessionConfiguration.default
    config.httpMaximumConnectionsPerHost = 5
    config.requestCachePolicy = .returnCacheDataElseLoad
    return URLSession(configuration: config)
  }()

  init() {
    memory.totalCostLimit = 64 * 1024 * 1024
  }

  /// The picture at `source`, decoded for `pixels` on its longest side (0: as stored).
  func image(_ source: String, pixels: Int) async -> UIImage? {
    let source = PackedImage.url(source)?.absoluteString ?? source
    let key = "\(pixels)@\(source)"
    if let hit = memory.object(forKey: key as NSString) { return hit }
    if let running = inflight[key] { return await running.value }
    let work = Task<UIImage?, Never> { [session, disk] in
      guard let data = await Self.bytes(source, session: session, disk: disk) else { return nil }
      return Self.decode(data, pixels: pixels)
    }
    inflight[key] = work
    let image = await work.value
    inflight[key] = nil
    if let image {
      let cost = Int(image.size.width * image.size.height * image.scale * image.scale * 4)
      memory.setObject(image, forKey: key as NSString, cost: cost)
    }
    return image
  }

  static func bytes(_ source: String, session: URLSession, disk: URL) async -> Data? {
    if source.hasPrefix("data:"), let delimiter = source.range(of: ",") {
      let header = source[..<delimiter.lowerBound]
      let payload = String(source[delimiter.upperBound...])
      return header.hasSuffix(";base64") ? Data(base64Encoded: payload) : payload.removingPercentEncoding.map { Data($0.utf8) }
    }
    guard let url = URL(string: source) else { return nil }
    // A packed image: read from the bundle, never cached again.
    if url.isFileURL { return try? Data(contentsOf: url) }
    let file = disk.appendingPathComponent(stableKey(source))
    if let cached = try? Data(contentsOf: file) { return cached }
    for delay in [0.0, 2.0, 8.0] {
      if delay > 0 { try? await Task.sleep(for: .seconds(delay)) }
      guard let (data, response) = try? await session.data(from: url) else { continue }
      let status = (response as? HTTPURLResponse)?.statusCode ?? 200
      if status == 404 { return nil }
      if (200..<300).contains(status) {
        try? data.write(to: file, options: .atomic)
        return data
      }
    }
    return nil
  }

  /// Decoded at `pixels` on the longest side, through ImageIO's thumbnailer (never the full
  /// bitmap first).
  static func decode(_ data: Data, pixels: Int) -> UIImage? {
    guard let source = CGImageSourceCreateWithData(data as CFData, nil) else { return nil }
    var options: [CFString: Any] = [
      kCGImageSourceCreateThumbnailFromImageAlways: true,
      kCGImageSourceCreateThumbnailWithTransform: true,
      kCGImageSourceShouldCacheImmediately: true,
    ]
    if pixels > 0 { options[kCGImageSourceThumbnailMaxPixelSize] = pixels }
    guard let cg = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else { return nil }
    return UIImage(cgImage: cg)
  }
}
#endif

/// A file name for `source` that is the same in every launch (Swift's `hashValue` is seeded
/// per process): FNV-1a, 64 bits.
func stableKey(_ source: String) -> String {
  var hash: UInt64 = 0xcbf2_9ce4_8422_2325
  for byte in source.utf8 {
    hash ^= UInt64(byte)
    hash = hash &* 0x100_0000_01b3
  }
  return String(hash, radix: 36)
}

/// The loaded picture, drawn in whatever frame its parent gives it (an unsized `Image` is
/// 0 × 0, as in React Native: `.frame` and `.aspectRatio` size it).
struct RemotePicture: View {
  /// The pixels the picture is decoded at: its longer side at the screen's scale; none while it is measured with endless room (a
  /// stack asking how far a full-width child would go).
  static func pixels(_ size: CGSize, _ scale: CGFloat) -> Int {
    let side = max(size.width, size.height) * scale
    return side.isFinite && side > 0 ? Int(min(side, 16384)) : 0
  }

  let source: String
  let fit: Tokens.ContentFit
  let placeholder: Tokens.Color?
  var onError: ((String) -> Void)? = nil
  var onLoad: (() -> Void)? = nil
  @Environment(\.displayScale) private var scale
  @Environment(\.bloomPalette) private var palette
  #if canImport(UIKit)
  @State private var image: UIImage? = nil
  #endif

  var body: some View {
    GeometryReader { geo in
      ZStackFill {
        if let placeholder { Rectangle().fill(palette.color(BloomColor(placeholder))) }
        #if canImport(UIKit)
        if let image {
          SwiftUI.Image(uiImage: image).resizable().aspectRatio(contentMode: fit.mode)
            .frame(width: geo.size.width, height: geo.size.height).clipped()
        }
        #endif
      }
      #if canImport(UIKit)
      .task(id: "\(source)#\(Self.pixels(geo.size, scale))") {
        let pixels = Self.pixels(geo.size, scale)
        guard pixels > 0 else { return }
        let decoded = await ImagePipeline.shared.image(source, pixels: pixels)
        guard !Task.isCancelled else { return }
        image = decoded
        if image == nil { onError?("The picture could not be loaded") } else { onLoad?() }
      }
      #endif
    }
  }
}

/// A ZStack that fills its frame (the picture's layers).
struct ZStackFill<Content: View>: View {
  let content: Content
  init(@ViewBuilder content: () -> Content) { self.content = content() }
  var body: some View {
    SwiftUI.ZStack(alignment: .topLeading) { content }
  }
}

public struct Image: View {
  let source: String
  let alt: String?
  var fit: Tokens.ContentFit = .cover
  var ratio: Double? = nil
  var failed: ((String) -> Void)? = nil
  var loaded: (() -> Void)? = nil

  public init(_ source: String, _ alt: String? = nil) {
    self.source = source
    self.alt = alt
  }

  public var body: some View {
    Group {
      if let ratio {
        BloomAspectRatioLayout(ratio: ratio) { RemotePicture(source: source, fit: fit, placeholder: nil, onError: failed, onLoad: loaded) }
      } else {
        BloomZeroSizeLayout { RemotePicture(source: source, fit: fit, placeholder: nil, onError: failed, onLoad: loaded) }
      }
    }
    .accessibilityLabel(alt ?? "")
    .accessibilityAddTraits(.isImage)
    .accessibilityHidden(alt == nil)
  }

  public func contentFit(_ fit: Tokens.ContentFit) -> Image { var i = self; i.fit = fit; return i }
  /// `.onError { message in … }`: the picture could not be loaded (a dead link, no network).
  public func onError(_ run: @escaping (String) -> Void) -> Image { var i = self; i.failed = run; return i }
  /// `.onLoad { … }`: the picture is drawn.
  public func onLoad(_ run: @escaping () -> Void) -> Image { var i = self; i.loaded = run; return i }
  /// `.aspectRatio(4.0 / 3.0)`: the picture's height is its width over the ratio.
  public func bloomAspectRatio(_ ratio: Double) -> Image { var i = self; i.ratio = ratio; return i }
}

/// Takes the size it is proposed, and 0 where it is not (React Native's unsized view).
public struct BloomZeroSizeLayout: Layout {
  public init() {}
  public func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    let w = proposal.width.flatMap { $0.isFinite ? $0 : nil } ?? 0
    let h = proposal.height.flatMap { $0.isFinite ? $0 : nil } ?? 0
    return CGSize(width: w, height: h)
  }
  public func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
    for child in subviews {
      child.place(at: CGPoint(x: bounds.minX, y: bounds.minY), anchor: .topLeading, proposal: ProposedViewSize(bounds.size))
    }
  }
}

/// A person's picture in a disc: sizes xs 20 … xl 40 (40 by default) or any diameter past them (`.size(64)`, the kit's), `backgroundTertiary`
/// behind while it loads.
public struct Avatar: View {
  let source: String?
  let name: String?
  var diameter = Double(Scale.avatarDefaultSize.value)
  let initials: String?
  var initialsBackground, initialsForeground: BloomColor?
  /// `.shape(.heart)`: one of Bloom's silhouettes (`Shapes.swift`), the circle by default; the picture and the initials are cut to it.
  var shape = "circle"
  /// `.live()`: the live ring, and the LIVE pill unless `.liveBadge(false)` (`AvatarLivePill`).
  var isLive = false
  var showsLiveBadge = true
  @Environment(\.bloomPalette) private var palette

  public init(_ source: String?, _ name: String? = nil, initials: String? = nil,
              initialsBackground: BloomColor? = nil, initialsForeground: BloomColor? = nil) {
    self.source = source
    self.name = name
    self.initials = initials
    self.initialsBackground = initialsBackground
    self.initialsForeground = initialsForeground
  }

  public var body: some View {
    let d = CGFloat(diameter)
    Group {
      // One rule on every platform (the DOM's and Compose's `Avatar` too): the picture; else the initials disc; else Bloom's person
      // glyph in the muted disc.
      if let source, !source.isEmpty {
        RemotePicture(source: source, fit: .cover, placeholder: .popover)
      } else if !fallbackText.isEmpty {
        Initials(text: fallbackText, diameter: d, background: initialsBackground, foreground: initialsForeground)
      } else {
        PersonGlyph(diameter: d)
      }
    }
    .frame(width: d, height: d)
    // Live-streaming, as the DOM's `.bl-avatar-live` and Compose's `AvatarLive` draw it: a ring in the error colour inside the disc's
    // edge, 2 wide (1 on a disc of 16 or less), cut to its silhouette; past 16 across, the LIVE pill on its foot, hanging 5 below it.
    .overlay { if isLive { Silhouette(shape).stroke(palette.color(.error), lineWidth: (d > 16 ? 2 : 1) * 2) } }
    .clipShape(Silhouette(shape))
    .overlay(alignment: .bottom) { if isLive && showsLiveBadge && d > 16 { AvatarLivePill(large: d > 32).offset(y: 5) } }
    .accessibilityLabel(name ?? "")
  }

  var fallbackText: String {
    if let letters = initials?.trimmingCharacters(in: .whitespacesAndNewlines), !letters.isEmpty { return letters }
    return name?.trimmingCharacters(in: .whitespacesAndNewlines).first.map { String($0).uppercased() } ?? ""
  }

  public func shape(_ name: Tokens.ShapeName) -> Avatar { shape(name.rawValue) }
  /// A silhouette by the name the spec spells (`"4-sided-cookie"`, which no Swift case names).
  public func shape(_ name: String) -> Avatar { var avatar = self; avatar.shape = name; return avatar }
  /// `.tint(.blue)`: the initials disc's fill and letter, as the DOM's `bl-avatar-<tint>` paints them: the neutral one the foreground mixed into
  /// the background (14 % for the fill, 60 % for the letter), the others their role's subtle fill and its text.
  public func tint(_ value: Tokens.AvatarColor) -> Avatar {
    var avatar = self
    switch value {
    case .neutral:
      avatar.initialsBackground = BloomColor(mix: BloomColor(.background), with: BloomColor(.foreground), by: 0.14)
      avatar.initialsForeground = BloomColor(mix: BloomColor(.background), with: BloomColor(.foreground), by: 0.6)
    case .blue:
      avatar.initialsBackground = BloomColor(.primarySubtle)
      avatar.initialsForeground = BloomColor(.primaryText)
    case .lime:
      avatar.initialsBackground = BloomColor(.successSubtle)
      avatar.initialsForeground = BloomColor(.successText)
    case .pink:
      avatar.initialsBackground = BloomColor(.errorSubtle)
      avatar.initialsForeground = BloomColor(.errorText)
    }
    return avatar
  }
  public func live(_ value: Bool? = true) -> Avatar { var avatar = self; avatar.isLive = value == true; return avatar }
  public func liveBadge(_ value: Bool = true) -> Avatar { var avatar = self; avatar.showsLiveBadge = value; return avatar }
  public func size(_ size: Tokens.AvatarSize) -> Avatar { self.size(Double(size.value)) }
  /// `.size(64)`, `.size(logo)` of an `Int`: a diameter past the rungs, in points.
  public func size(_ points: Int) -> Avatar { size(Double(points)) }
  public func size(_ points: Double) -> Avatar {
    var avatar = self
    if points.isFinite { avatar.diameter = max(0, points) }
    return avatar
  }
}

/// An avatar with no picture and no name: Bloom's person glyph (`GlyphPerson`, `.user`), 0.6 of the disc, in the muted ink on the
/// popover fill (the DOM's `.bl-avatar-empty`, Compose's `Avatar`).
struct PersonGlyph: View {
  /// The glyph's side as a share of the disc, the same on every platform.
  static let share: CGFloat = 0.6
  let diameter: CGFloat
  @Environment(\.bloomPalette) private var palette

  var body: some View {
    SwiftUI.ZStack {
      // The whole box: the avatar cuts it to its silhouette.
      Rectangle().fill(palette.color(.popover))
      GlyphShape(.user)
        .fill(palette.color(.muted), style: FillStyle(eoFill: false))
        .frame(width: diameter * PersonGlyph.share, height: diameter * PersonGlyph.share)
    }
  }
}

struct Initials: View {
  let text: String
  let diameter: CGFloat
  let background, foreground: BloomColor?
  @Environment(\.bloomPalette) private var palette

  /// The letter's size for a diameter (the kit's `avatarInitialsType`, as the DOM and Compose draw it): 10 to 20, 12 to 24, 16 to 32, 18 to 40,
  /// and past the rungs 0.45 of the disc (29 on a 64 logo).
  static func letterSize(_ diameter: CGFloat) -> CGFloat {
    diameter <= 20 ? 10 : diameter <= 24 ? 12 : diameter <= 32 ? 16 : diameter <= 40 ? 18 : (diameter * 0.45).rounded()
  }

  var body: some View {
    SwiftUI.ZStack {
      // The whole box: the avatar cuts it to its silhouette.
      Rectangle().fill(background.map { palette.color($0) } ?? palette.color(.popover))
      SwiftUI.Text(verbatim: text)
        .font(.custom(BloomTextStyle.interPostScriptName, fixedSize: Initials.letterSize(diameter)).weight(.semibold))
        .foregroundStyle(foreground.map { palette.color($0) } ?? palette.color(.muted))
    }
  }
}
#endif
