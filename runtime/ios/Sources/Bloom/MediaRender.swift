// Bloom (media): `stdlib/Bloom/MediaRender.bloom` on Swift. The colour matrices, where media stands and what a render made are
// plain data, as there; the views that record, filter and place what the app draws are BloomUI's (`Nodes/MediaRender.swift`).
//
// On iOS the files are not made yet: `probe`, `compose`, `boomerang`, `join` and `transcode` answer none, as the web's `boomerang` and `join` do,
// so an editor keeps the media it has (a story shares its picture unbaked). A render's `onProgress` is heard on its caller's actor, as
// every progress of the runtime is (`HTTPClient.putRange`, `Documents.fetch`): a function of the app's that is no actor's hands its
// own closure on with nothing sent.
import Foundation

/// A colour matrix: four rows (red, green, blue, alpha out) of five numbers (the red, green, blue and alpha in, and an offset from 0
/// to 1), as Android's `ColorMatrix` and SVG's `feColorMatrix` read them.
public struct ColorMatrix: Equatable, Hashable, Sendable {
  /// The twenty numbers, row by row.
  public let values: [Double]

  public init(values: [Double]) { self.values = values }

  /// Colours as they are.
  public static let identity = ColorMatrix(values: [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0])

  /// Colours `amount` times as vivid (0 is grey, 1 as they are).
  public static func saturation(_ amount: Double) -> ColorMatrix {
    let r = 0.2126 * (1 - amount)
    let g = 0.7152 * (1 - amount)
    let b = 0.0722 * (1 - amount)
    return ColorMatrix(values: [r + amount, g, b, 0, 0, r, g + amount, b, 0, 0, r, g, b + amount, 0, 0, 0, 0, 0, 1, 0])
  }

  /// Every channel `amount` lighter (-1 to 1).
  public static func brightness(_ amount: Double) -> ColorMatrix {
    ColorMatrix(values: [1, 0, 0, 0, amount, 0, 1, 0, 0, amount, 0, 0, 1, 0, amount, 0, 0, 0, 1, 0])
  }

  /// The contrast `amount` times (1 as it is), about the middle grey.
  public static func contrast(_ amount: Double) -> ColorMatrix {
    let shift = 0.5 * (1 - amount)
    return ColorMatrix(values: [amount, 0, 0, 0, shift, 0, amount, 0, 0, shift, 0, 0, amount, 0, shift, 0, 0, 0, 1, 0])
  }

  /// Each channel scaled and lifted: `red`, `green`, `blue` times, plus `lift` (a fade lifts the blacks).
  public static func channels(red: Double = 1, green: Double = 1, blue: Double = 1, lift: Double = 0) -> ColorMatrix {
    ColorMatrix(values: [red, 0, 0, 0, lift, 0, green, 0, 0, lift, 0, 0, blue, 0, lift, 0, 0, 0, 1, 0])
  }

  /// Warmer (more red, less blue) by `amount` (-1 cooler to 1 warmer).
  public static func warmth(_ amount: Double) -> ColorMatrix {
    channels(red: 1 + 0.12 * amount, green: 1 + 0.02 * amount, blue: 1 - 0.12 * amount)
  }

  /// Sepia, `amount` of it (0 none, 1 all).
  public static func sepia(_ amount: Double) -> ColorMatrix {
    ColorMatrix(values: [0.393, 0.769, 0.189, 0, 0, 0.349, 0.686, 0.168, 0, 0, 0.272, 0.534, 0.131, 0, 0, 0, 0, 0, 1, 0]).mixed(amount)
  }

  /// This matrix, then `next` over what it gave.
  public func then(_ next: ColorMatrix) -> ColorMatrix {
    let a = values
    let b = next.values
    var out: [Double] = []
    for row in 0..<4 {
      for column in 0..<5 {
        var sum = 0.0
        for k in 0..<4 { sum += b[row * 5 + k] * a[k * 5 + column] }
        if column == 4 { sum += b[row * 5 + 4] }
        out.append(sum)
      }
    }
    return ColorMatrix(values: out)
  }

  /// This matrix at `amount` of its strength (0 is the identity, 1 the matrix itself).
  public func mixed(_ amount: Double) -> ColorMatrix {
    let base = ColorMatrix.identity.values
    return ColorMatrix(values: (0..<20).map { base[$0] + (values[$0] - base[$0]) * amount })
  }

  /// Whether it leaves colours as they are.
  public var isIdentity: Bool { self == ColorMatrix.identity }
}

/// Where a picture or a video stands in the frame `MediaRender.compose` makes: at scale 1 it fits inside the frame whole (`fill`
/// false) or covers it (`fill` true); then it is sized `scale` times and turned `rotation` degrees (clockwise) about its middle, and its
/// middle stands at `x`, `y` (fractions of the frame).
public struct MediaLayout: Equatable, Hashable, Sendable {
  public var x: Double
  public var y: Double
  public var scale: Double
  public var rotation: Double
  public var fill: Bool

  public init(x: Double = 0.5, y: Double = 0.5, scale: Double = 1, rotation: Double = 0, fill: Bool = false) {
    self.x = x
    self.y = y
    self.scale = scale
    self.rotation = rotation
    self.fill = fill
  }
}

/// A picture or a video, as `MediaRender.probe` reads it: its size upright and the colours of its top and its foot.
public struct MediaProbe: Equatable, Hashable, Sendable {
  public let width: Double
  public let height: Double
  /// `#rrggbb`: the average of its top quarter and of its bottom quarter (a ground's gradient behind it).
  public let top: String
  public let bottom: String
  /// A still of it, 320 across at most (a video's first frame).
  public let thumbnail: BloomURL?

  public init(width: Double, height: Double, top: String, bottom: String, thumbnail: BloomURL? = nil) {
    self.width = width
    self.height = height
    self.top = top
    self.bottom = bottom
    self.thumbnail = thumbnail
  }
}

/// A picture or a video `MediaRender` made, as a file the app owns.
public struct RenderedMedia: Equatable, Hashable, Sendable {
  /// A `file:` URL.
  public let url: BloomURL
  public let name: String
  public let size: Int?
  /// `image/jpeg`, `image/png` or `video/mp4`.
  public let mimeType: String
  /// A video's length in seconds (0 for a picture).
  public let duration: Double

  public init(url: BloomURL, name: String, size: Int?, mimeType: String, duration: Double) {
    self.url = url
    self.name = name
    self.size = size
    self.mimeType = mimeType
    self.duration = duration
  }
}

/// One clip `MediaRender.join` plays: its file, the part kept (`start` to `end` seconds; an `end` of 0 runs to its end) and its speed.
public struct MediaClip: Equatable, Hashable, Sendable {
  public let url: BloomURL
  public var start: Double
  public var end: Double
  public var speed: Double

  public init(url: BloomURL, start: Double = 0, end: Double = 0, speed: Double = 1) {
    self.url = url
    self.start = start
    self.end = end
    self.speed = speed
  }
}

/// Pictures and videos made on the device. On iOS none is made yet (see the file's head).
public enum MediaRender {
  /// The size and the top and foot colours of the picture or video at `url`; none where it cannot be read.
  public static func probe(_ url: BloomURL, video: Bool) async -> MediaProbe? { nil }

  /// A frame `width` × `height` pixels: `ground`, the media at `url` placed by `layout` and filtered by `filter`, and `overlay` over it.
  public static func compose(
    _ url: BloomURL?,
    video: Bool,
    width: Double = 1080,
    height: Double = 1920,
    layout: MediaLayout = MediaLayout(),
    ground: [String] = ["#000000"],
    filter: ColorMatrix = .identity,
    overlay: BloomURL? = nil,
    onProgress: @escaping (Double) -> Void = { _ in },
    isolation: isolated (any Actor)? = #isolation
  ) async -> RenderedMedia? { nil }

  /// A boomerang of the video at `url`: its first `seconds` forwards then backwards, `loops` times.
  public static func boomerang(_ url: BloomURL, seconds: Double = 1, loops: Int = 3) async -> RenderedMedia? { nil }

  /// `clips` one after another as one video.
  public static func join(
    _ clips: [MediaClip], onProgress: @escaping (Double) -> Void = { _ in }, isolation: isolated (any Actor)? = #isolation
  ) async -> RenderedMedia? { nil }

  /// The video at `url` encoded again for an upload, its short side at most `maxShortSide`, at about `bitrate` bits a second.
  public static func transcode(
    _ url: BloomURL,
    maxShortSide: Int,
    bitrate: Int,
    onProgress: @escaping (Double) -> Void = { _ in },
    isolation: isolated (any Actor)? = #isolation
  ) async -> RenderedMedia? { nil }
}
