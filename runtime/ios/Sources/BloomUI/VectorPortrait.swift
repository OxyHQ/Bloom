#if canImport(SwiftUI)
import SwiftUI
import Foundation

/// One outline as the avatar renderer writes it: absolute M, L, H, V and Z commands.
public enum BloomAvatarPathData {
  public static func parse(_ d: String) -> CGPath? {
    let path = CGMutablePath()
    let chars = Array(d.utf8)
    var i = 0
    var x: CGFloat = 0, y: CGFloat = 0
    func number() -> CGFloat? {
      while i < chars.count, chars[i] == 32 || chars[i] == 44 { i += 1 }
      let start = i
      if i < chars.count, chars[i] == 45 || chars[i] == 43 { i += 1 }
      while i < chars.count, (48...57).contains(chars[i]) || chars[i] == 46 { i += 1 }
      if i < chars.count, chars[i] == 101 || chars[i] == 69 {
        i += 1
        if i < chars.count, chars[i] == 43 || chars[i] == 45 { i += 1 }
        let exponent = i
        while i < chars.count, (48...57).contains(chars[i]) { i += 1 }
        guard i > exponent else { return nil }
      }
      guard i > start, let value = Double(String(decoding: chars[start..<i], as: UTF8.self)), value.isFinite else { return nil }
      return CGFloat(value)
    }
    while i < chars.count {
      let command = chars[i]
      i += 1
      switch command {
      case 32, 44: continue
      case 77: // M
        guard let px = number(), let py = number() else { return nil }
        path.move(to: CGPoint(x: px, y: py)); x = px; y = py
      case 76: // L
        guard let px = number(), let py = number() else { return nil }
        path.addLine(to: CGPoint(x: px, y: py)); x = px; y = py
      case 72: // H
        guard let px = number() else { return nil }
        path.addLine(to: CGPoint(x: px, y: y)); x = px
      case 86: // V
        guard let py = number() else { return nil }
        path.addLine(to: CGPoint(x: x, y: py)); y = py
      case 90, 122: // Z
        path.closeSubpath()
        x = path.currentPoint.x; y = path.currentPoint.y
      default: return nil
      }
    }
    return path
  }
}


/// A prepared rest frame or loop in the format of Bloom's native avatar surface.
/// Decoding validates every frame before it can replace a visible portrait.
public struct BloomVectorPortrait: Decodable, Sendable {
  struct Track: Sendable {
    let paths: [Path]
    let clips: [Path]?
    let fill: SwiftUI.Color, stroke: SwiftUI.Color?
    let opacity: [Double], fillOpacity: Double, strokeWidth: Double
  }

  private struct Outline: Decodable {
    let d: Frames<String>, clip: Frames<String>?, fill: Int64, opacity: Frames<Double>
    let fillOpacity: Double, stroke: Int64?, strokeWidth: Double?
  }
  private enum Frames<Value: Decodable>: Decodable {
    case one(Value), many([Value])
    init(from decoder: Decoder) throws {
      let container = try decoder.singleValueContainer()
      if let value = try? container.decode(Value.self) { self = .one(value) }
      else { self = try .many(container.decode([Value].self)) }
    }
    var values: [Value] { switch self { case .one(let value): [value]; case .many(let values): values } }
  }
  private enum Keys: String, CodingKey { case duration, length, viewBox, paths, opacity }
  let tracks: [Track]
  let box: CGRect
  let alpha: Double
  public let duration: Double, length: Int

  public init(from decoder: Decoder) throws {
    let container = try decoder.container(keyedBy: Keys.self)
    let box = try container.decode([Double].self, forKey: .viewBox)
    duration = try container.decodeIfPresent(Double.self, forKey: .duration) ?? 0
    length = try container.decodeIfPresent(Int.self, forKey: .length) ?? 1
    alpha = try container.decodeIfPresent(Double.self, forKey: .opacity) ?? 1
    guard box.count == 4, box[2] > 0, box[3] > 0, length > 0, length == 1 || duration > 0 else {
      throw DecodingError.dataCorruptedError(forKey: .viewBox, in: container, debugDescription: "Invalid portrait dimensions")
    }
    self.box = CGRect(x: box[0], y: box[1], width: box[2], height: box[3])
    let count = length
    var cache: [String: Path] = [:]
    func prepare(_ d: String) throws -> Path {
      if let path = cache[d] { return path }
      guard let cgPath = BloomAvatarPathData.parse(d) else {
        throw DecodingError.dataCorruptedError(forKey: .paths, in: container, debugDescription: "Invalid portrait path")
      }
      let path = Path(cgPath)
      cache[d] = path
      return path
    }
    tracks = try container.decode([Outline].self, forKey: .paths).map { outline in
      let paths = try outline.d.values.map(prepare)
      let clips = try outline.clip?.values.map(prepare)
      let opacity = outline.opacity.values
      guard paths.count == count, clips == nil || clips?.count == count, opacity.count == count else {
        throw DecodingError.dataCorruptedError(forKey: .paths, in: container, debugDescription: "Portrait frame count differs")
      }
      return Track(paths: paths, clips: clips, fill: Self.color(outline.fill), stroke: outline.stroke.map(Self.color),
        opacity: opacity, fillOpacity: outline.fillOpacity, strokeWidth: outline.strokeWidth ?? 0)
    }
  }

  // processColor produces ARGB (signed on Android, unsigned on Apple).
  private static func color(_ value: Int64) -> SwiftUI.Color {
    let argb = UInt32(truncatingIfNeeded: value)
    func channel(_ shift: UInt32) -> Double { Double((argb >> shift) & 255) / 255 }
    return SwiftUI.Color(.sRGB, red: channel(16), green: channel(8), blue: channel(0), opacity: channel(24))
  }

  func draw(_ index: Int, in context: GraphicsContext, size: CGSize) {
    let scale = min(size.width / box.width, size.height / box.height)
    let index = min(max(index, 0), length - 1)
    var layer = context
    layer.opacity = alpha
    layer.translateBy(x: (size.width - box.width * scale) / 2, y: (size.height - box.height * scale) / 2)
    layer.scaleBy(x: scale, y: scale)
    layer.translateBy(x: -box.minX, y: -box.minY)
    for track in tracks {
      var paint = layer
      let path = track.paths[index]
      if let clip = track.clips?[index] { paint.clip(to: clip) }
      paint.opacity *= track.opacity[index]
      paint.fill(path, with: .color(track.fill.opacity(track.fillOpacity)))
      if let stroke = track.stroke, track.strokeWidth > 0 {
        paint.stroke(path, with: .color(stroke), style: StrokeStyle(lineWidth: track.strokeWidth))
      }
    }
  }
}

/// Draws the prepared native portrait. The animation clock only runs for a visible active loop.
public struct BloomVectorPortraitView: View {
  let portrait: BloomVectorPortrait
  let epoch: Date
  let animate: Bool
  @Environment(\.scenePhase) private var scenePhase
  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  public init(_ portrait: BloomVectorPortrait, animate: Bool = true, epoch: Date = .distantPast) {
    self.portrait = portrait
    self.animate = animate
    self.epoch = epoch
  }
  public var body: some View {
    if animate, !reduceMotion, scenePhase == .active, portrait.length > 1 {
      let interval = portrait.duration / Double(portrait.length)
      TimelineView(.animation(minimumInterval: interval)) { time in
        let seconds = max(0, time.date.timeIntervalSince(epoch)).truncatingRemainder(dividingBy: portrait.duration)
        canvas(index: Int(seconds / interval))
      }
    } else { canvas(index: 0) }
  }
  private func canvas(index: Int) -> some View {
    Canvas { context, size in portrait.draw(index, in: context, size: size) }.accessibilityHidden(true)
  }
}
#endif
