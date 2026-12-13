// `AgentAvatar({ preset: "blue_beret", accountColor: "violet" }, { reactionKey: n })`: a gemie's animated portrait, and
// `AvatarGroup(faces)`: Bloom's facepile, as Kotlin draws them (AgentAvatar.kt, AvatarBav.kt, AvatarGroup.kt).
//
// The character is drawn from the frames Bloom's own renderer bakes for its presets (BAV1, `runtime/web/scripts/avatars/bake.ts`):
// each frame of an idle, reaction or work clip on a 30 fps grid is the outlines and clips of its paths, so a character is animated
// by drawing frame N. (BloomUI's `VectorPortrait.swift` reads React Native's JSON portraits, another format: not these files.) The
// files are the app's resources (`bloom/avatars/<preset>.still.bav` and `.loops.bav`, or `BloomAvatarFiles.searchDirectories`).
//
// It idles (a gesture, a blink); a change of `reactionKey` plays its reaction, of `workingKey` its work at the computer, of
// `idleKey` brings it back to rest, of `entranceKey` fades it in. `.portrait()` and `.paused()` are the still, as are Reduce Motion,
// an accessory the preset is not authored with, and the app out of the foreground. A moving avatar is woken only when its pose
// changes (a `TimelineView` whose schedule is the clip's own changes of frame), so a character that holds a pose costs nothing.
#if canImport(SwiftUI)
import SwiftUI
import Bloom
import Foundation
import BloomTheme

// MARK: - Reading an app's own items by their fields' names

/// `value`'s field `name` (an optional unwrapped), read by reflection: how a node takes the app's own struct (`GemieFace`,
/// `WelcomeSuggestion`) without a protocol of its own, as Kotlin's emitter reads the same fields by name.
func bloomReflectedField(_ value: Any, _ name: String) -> Any? {
  for child in Mirror(reflecting: value).children where child.label == name {
    return bloomUnwrapped(child.value)
  }
  return nil
}

private func bloomUnwrapped(_ value: Any) -> Any? {
  let mirror = Mirror(reflecting: value)
  guard mirror.displayStyle == .optional else { return value }
  guard let inner = mirror.children.first?.value else { return nil }
  return bloomUnwrapped(inner)
}

/// A text field of an app's item (`nil` when absent, not text, or none).
func bloomReflectedString(_ value: Any, _ name: String) -> String? {
  switch bloomReflectedField(value, name) {
  case let s as String: s
  case let s as Substring: String(s)
  default: nil
  }
}

/// A number field of an app's item.
func bloomReflectedDouble(_ value: Any, _ name: String) -> Double? {
  switch bloomReflectedField(value, name) {
  case let d as Double: d
  case let i as Int: Double(i)
  case let f as Float: Double(f)
  case let c as CGFloat: Double(c)
  default: nil
  }
}

// MARK: - BAV1

/// A path's paint, written once for the file.
struct BloomBavSlot: Sendable {
  /// 0 a fixed fill, 1 the body's colour, 2 an eye's ink (which follows the body's contrast).
  let paint: Int
  let fill: UInt32
  let fillOpacity: Double
  /// An eye whose style has a dark base and light glints: it takes an outline when the body is dark.
  let glint: Bool
  /// 0 none, 1 the path's own fill, 2 a fixed colour (`stroke`).
  let strokeKind: Int
  let stroke: UInt32
  let strokeWidth: Double
}

/// One path of a stored frame, its shapes made once when the file is read.
struct BloomBavEntry: Sendable {
  let slot: Int
  let outline: Path
  let clip: Path?
  /// 0…255.
  let opacity: Int
}

/// A stored frame: its paths bottom first, and their union (the silhouette a halo and a selection mark are drawn from).
struct BloomBavFrame: Sendable {
  /// Which file's slots the entries name (a still's or a loops file's).
  let file: Int
  let entries: [BloomBavEntry]
  let silhouette: Path
}

/// A clip's frames on its grid: each grid slot names the stored frame it shows.
struct BloomBavClip: Sendable {
  let duration: Double
  let count: Int
  let frames: [BloomBavFrame]
  let grid: [Int]
  /// For each grid slot, the next slot (up to `count`) that shows another stored frame: a held pose wakes the clock once.
  let change: [Int]

  init(duration: Double, count: Int, frames: [BloomBavFrame], grid: [Int]) {
    self.duration = duration
    self.count = count
    self.frames = frames
    self.grid = grid
    var change = [Int](repeating: count, count: count)
    var g = count - 1
    while g >= 0 {
      change[g] = g + 1 >= count ? count : (grid[g + 1] != grid[g] ? g + 1 : change[g + 1])
      g -= 1
    }
    self.change = change
  }
}

/// A BAV1 file: a still file's frame for each accessory, or a loops file's idle, reaction and work clips.
final class BloomBavFile: @unchecked Sendable {
  /// The body colour the preset is drawn in when the app names none (`0xRRGGBB`).
  let body: UInt32
  let slots: [BloomBavSlot]
  /// The idle, reaction and work clips (0, 1, 2) of a loops file.
  fileprivate(set) var clips: [BloomBavClip?] = [nil, nil, nil]
  /// The still of each accessory (its index in `BloomAvatarAccessories`), of a still file.
  fileprivate(set) var stills: [Int: BloomBavFrame] = [:]
  let token: Int

  fileprivate init(body: UInt32, slots: [BloomBavSlot], token: Int) {
    self.body = body
    self.slots = slots
    self.token = token
  }

  /// Points are stored in sixteenths of a unit of the 320 canvas.
  static let quantum: CGFloat = 16

  struct Malformed: Error {}

  struct Reader {
    let bytes: [UInt8]
    var at: Int

    mutating func u8() throws -> Int {
      guard at < bytes.count else { throw Malformed() }
      defer { at += 1 }
      return Int(bytes[at])
    }

    mutating func varint() throws -> Int {
      var result = 0
      var shift = 0
      while true {
        let b = try u8()
        result |= (b & 0x7f) << shift
        if b < 0x80 { return result }
        shift += 7
        if shift > 35 { throw Malformed() }
      }
    }

    mutating func zigzag() throws -> Int {
      let n = try varint()
      return (n >> 1) ^ -(n & 1)
    }

    mutating func rgb() throws -> UInt32 {
      UInt32(try u8() << 16 | u8() << 8 | u8())
    }

    mutating func f32() throws -> Double {
      let bits = UInt32(try u8()) | UInt32(try u8()) << 8 | UInt32(try u8()) << 16 | UInt32(try u8()) << 24
      return Double(Float(bitPattern: bits))
    }
  }

  private static let tokens = BloomAvatarLock()
  nonisolated(unsafe) private static var nextToken = 1

  /// The header: magic, body colour, slots, and where each shape's bytes are.
  private static func header(_ bytes: [UInt8]) throws -> (file: BloomBavFile, shapes: [Int], frames: Int) {
    guard bytes.count > 4, bytes[0] == UInt8(ascii: "B"), bytes[3] == UInt8(ascii: "1") else { throw Malformed() }
    var r = Reader(bytes: bytes, at: 4)
    let body = try r.rgb()
    var slots: [BloomBavSlot] = []
    let slotCount = try r.varint()
    for _ in 0..<slotCount {
      let flags = try r.u8()
      let fill = try r.rgb()
      let fillOpacity = Double(try r.u8()) / 255
      let kind = flags & 8 != 0 ? 1 : (flags & 16 != 0 ? 2 : 0)
      let stroke = kind == 2 ? try r.rgb() : 0
      let width = kind != 0 ? Double(try r.u8()) / 10 : 0
      slots.append(BloomBavSlot(paint: flags & 3, fill: fill, fillOpacity: fillOpacity, glint: flags & 4 != 0,
                                strokeKind: kind, stroke: stroke, strokeWidth: width))
    }
    let shapeCount = try r.varint()
    var offsets: [Int] = []
    offsets.reserveCapacity(shapeCount)
    for _ in 0..<shapeCount {
      let length = try r.varint()
      offsets.append(r.at)
      r.at += length
    }
    guard r.at <= bytes.count else { throw Malformed() }
    let token = tokens.locked { () -> Int in
      defer { nextToken += 1 }
      return nextToken
    }
    return (BloomBavFile(body: body, slots: slots, token: token), offsets, r.at)
  }

  /// The shapes of one file, each made once and shared by every frame that draws it.
  private struct Shapes {
    let bytes: [UInt8]
    let offsets: [Int]
    var outlines: [Int: Path] = [:]
    var clips: [Int: Path] = [:]

    /// Shape `index` (1 based; 0 is empty), after the frame-sized rectangle a clip subtracts from.
    func make(_ index: Int, clipRect: Bool) throws -> Path {
      let path = CGMutablePath()
      if clipRect {
        path.addRect(CGRect(x: -2, y: -2, width: 324, height: 324))
      }
      guard index > 0 else { return Path(path) }
      guard index - 1 < offsets.count else { throw Malformed() }
      var r = Reader(bytes: bytes, at: offsets[index - 1])
      let subpaths = try r.varint()
      for _ in 0..<subpaths {
        let count = try r.varint()
        var x = 0
        var y = 0
        for i in 0..<count {
          x += try r.zigzag()
          y += try r.zigzag()
          let point = CGPoint(x: CGFloat(x) / quantum, y: CGFloat(y) / quantum)
          if i == 0 { path.move(to: point) } else { path.addLine(to: point) }
        }
        path.closeSubpath()
      }
      return Path(path)
    }

    mutating func outline(_ d: Int) throws -> Path {
      if let kept = outlines[d] { return kept }
      let made = try make(d, clipRect: false)
      outlines[d] = made
      return made
    }

    /// The frame-sized rectangle with what hides the path wound the other way: a clip takes it away.
    mutating func clip(_ c: Int) throws -> Path {
      if let kept = clips[c] { return kept }
      let made = try make(c, clipRect: true)
      clips[c] = made
      return made
    }
  }

  private static func frame(_ r: inout Reader, _ shapes: inout Shapes, file: BloomBavFile) throws -> BloomBavFrame {
    let n = try r.varint()
    var entries: [BloomBavEntry] = []
    entries.reserveCapacity(n)
    let union = CGMutablePath()
    for _ in 0..<n {
      let slot = try r.varint()
      let outline = try r.varint()
      let clip = try r.varint()
      let opacity = try r.u8()
      guard slot < file.slots.count else { throw Malformed() }
      let path = try shapes.outline(outline)
      union.addPath(path.cgPath)
      entries.append(BloomBavEntry(slot: slot, outline: path, clip: clip == 0 ? nil : try shapes.clip(clip), opacity: opacity))
    }
    return BloomBavFrame(file: file.token, entries: entries, silhouette: Path(union))
  }

  /// The clips of a `*.loops.bav` file.
  static func parseLoops(_ data: Data) -> BloomBavFile? {
    let bytes = [UInt8](data)
    guard let (file, offsets, start) = try? header(bytes) else { return nil }
    var shapes = Shapes(bytes: bytes, offsets: offsets)
    var r = Reader(bytes: bytes, at: start)
    do {
      let count = try r.varint()
      for _ in 0..<count {
        let id = try r.u8()
        let duration = try r.f32()
        let gridCount = try r.varint()
        let stored = try r.varint()
        var frames: [BloomBavFrame] = []
        var grid = [Int](repeating: 0, count: gridCount)
        var g = 0
        for _ in 0..<stored {
          let repeats = try r.varint()
          frames.append(try frame(&r, &shapes, file: file))
          for _ in 0..<repeats where g < gridCount {
            grid[g] = frames.count - 1
            g += 1
          }
        }
        guard id < 3, gridCount > 0, !frames.isEmpty, duration > 0 else { continue }
        file.clips[id] = BloomBavClip(duration: duration, count: gridCount, frames: frames, grid: grid)
      }
    } catch {
      return nil
    }
    return file
  }

  /// The stills of a `*.still.bav` file, by the accessory's index.
  static func parseStill(_ data: Data) -> BloomBavFile? {
    let bytes = [UInt8](data)
    guard let (file, offsets, start) = try? header(bytes) else { return nil }
    var shapes = Shapes(bytes: bytes, offsets: offsets)
    var r = Reader(bytes: bytes, at: start)
    do {
      let count = try r.varint()
      for _ in 0..<count {
        let accessory = try r.varint()
        file.stills[accessory] = try frame(&r, &shapes, file: file)
      }
    } catch {
      return nil
    }
    return file
  }
}

/// A lock around a little shared state.
final class BloomAvatarLock: @unchecked Sendable {
  private let lock = NSLock()
  func locked<T>(_ body: () throws -> T) rethrows -> T {
    lock.lock()
    defer { lock.unlock() }
    return try body()
  }
}

/// The accessories in the order the baker indexes them (Bloom's `AVATAR_ACCESSORIES` without the retired `orb`).
let BloomAvatarAccessories = ["none", "headphones", "bow", "beanie", "hat", "beret", "three_lobe", "crown", "felipe_beret"]

/// The characters' files, read and decoded once, off the main thread, and kept.
public enum BloomAvatarFiles {
  /// Folders searched for `<preset>.still.bav` and `<preset>.loops.bav` before the app bundle's `bloom/avatars`.
  nonisolated(unsafe) public static var searchDirectories: [URL] = []

  private final class Store: @unchecked Sendable {
    let lock = BloomAvatarLock()
    var stills: [String: BloomBavFile] = [:]
    var loops: [String: BloomBavFile] = [:]
    var missing: Set<String> = []
  }
  private static let store = Store()

  static func url(_ name: String) -> URL? {
    let fm = FileManager.default
    for dir in searchDirectories {
      let url = dir.appendingPathComponent(name)
      if fm.fileExists(atPath: url.path) { return url }
    }
    let base = (name as NSString).deletingPathExtension
    for sub in ["bloom/avatars", "avatars", "bloom", nil] as [String?] {
      if let url = Bundle.main.url(forResource: base, withExtension: "bav", subdirectory: sub) { return url }
    }
    return nil
  }

  static func peekStill(_ preset: String) -> BloomBavFile? { store.lock.locked { store.stills[preset] } }
  static func peekLoops(_ preset: String) -> BloomBavFile? { store.lock.locked { store.loops[preset] } }
  static func isMissing(_ preset: String) -> Bool { store.lock.locked { store.missing.contains(preset) } }

  /// Reads the preset's still (the portrait and each accessory's): call it off the main thread.
  static func loadStill(_ preset: String) -> BloomBavFile? {
    if let kept = peekStill(preset) { return kept }
    let file = url("\(preset).still.bav").flatMap { try? Data(contentsOf: $0) }.flatMap(BloomBavFile.parseStill)
    store.lock.locked {
      if let file { store.stills[preset] = file } else { store.missing.insert(preset) }
    }
    return file
  }

  /// Reads the preset's clips (about 1 MiB) and makes every path of them: call it off the main thread.
  static func loadLoops(_ preset: String) -> BloomBavFile? {
    if let kept = peekLoops(preset) { return kept }
    let file = url("\(preset).loops.bav").flatMap { try? Data(contentsOf: $0) }.flatMap(BloomBavFile.parseLoops)
    if let file { store.lock.locked { store.loops[preset] = file } }
    return file
  }
}

// MARK: - Presets and paint

/// Generated by `runtime/web/scripts/avatars/bake.ts` for Kotlin (`AgentAvatarPresets.generated.kt`): the same tables.
enum BloomAgentAvatarPresets {
  /// The presets the app packs frames for, with the accessory each is authored with (it is the one that animates).
  static let accessory: [String: String] = ["blue_beret": "felipe_beret", "alfred": "bow", "purple_heart": "none", "lime_frog": "bow", "coral_monocle": "none", "gus": "none", "blue_spectacles": "three_lobe", "lime_headphones": "headphones", "clippo": "none"]
  /// Each preset's look (shape, eyes, eyewear), in the generator's order.
  static let looks: [(String, [String])] = [("blue_beret", ["six_lobed_flower", "oval", "none"]), ("alfred", ["rounded_triangle", "sleepy_lids", "tall_oval_frames"]), ("purple_heart", ["heart", "oval", "round_sunglasses"]), ("lime_frog", ["rounded_head_two_ears", "todd", "none"]), ("coral_monocle", ["twelve_scalloped_rosette", "double_highlights", "monocle"]), ("gus", ["rounded_diamond", "oval", "classic_sunglasses"]), ("blue_spectacles", ["rounded_cube", "crescent_inset", "tall_oval_frames"]), ("lime_headphones", ["circle_two_ears", "swept_lids", "none"]), ("clippo", ["clippo", "clippo", "none"])]
  /// Named body colours (`color:`).
  static let colors: [String: UInt32] = ["pink": 0xFA70AB, "orchid": 0xDD6ADC, "violet": 0xA25BFF, "blue": 0x4778FF, "cyan": 0x00B1FF, "teal": 0x04BB9F, "lime": 0xB6D80B, "yellow": 0xFFCC38, "coral": 0xFF8066]
  /// An account's colour (a Bloom colour preset's key, or `amber`): the preset's identity seed.
  static let accountColors: [String: UInt32] = ["acid-canopy": 0x5C7F00, "amber": 0xFFD400, "amethyst-current": 0x6D1DB8, "arctic-signal": 0x0089A8, "azure": 0x006A94, "blue": 0x1D9BF0, "bronze-neon": 0x875000, "brown": 0x813519, "charcoal-lime": 0x303A35, "cherry": 0xB00038, "chocolate": 0x7A2A00, "clay-current": 0x9A3F1D, "cobalt": 0x154FD7, "copper-field": 0xA94D12, "crimson-spark": 0xB70D36, "electric-tide": 0x005BE7, "ember": 0xB52F0C, "faircoin": 0x9FFB50, "flamenco-sun": 0xD51F2D, "forest-fire": 0x075C35, "garnet-acid": 0x7D1538, "gemies": 0x1DFC00, "graphite": 0x272B28, "gray": 0x607D8B, "green": 0x10B981, "grove": 0x087A3E, "indigo-ember": 0x4130A8, "ink-orange": 0x202F44, "jade": 0x007A4B, "lagoon": 0x00706D, "lavender": 0x5C3DB5, "malachite-rush": 0x008A55, "merlot": 0xA5003C, "midnight-citrus": 0x29267D, "mint": 0x14B8A6, "mono": 0x000000, "moss-voltage": 0x556B0B, "navy": 0x0B2C72, "olive": 0x5F6400, "orange": 0xFF7A00, "orchid-flare": 0xA70086, "oxy": 0xC46EDE, "pacific-flare": 0x006487, "paprika-current": 0xA83216, "peach": 0xFFB28D, "persimmon-wave": 0xC83A12, "pewter-current": 0x47515B, "pine": 0x135C2D, "pink": 0xF91880, "plum": 0x8D075F, "pumpkin": 0xFF9800, "purple": 0xB866FF, "raspberry-gold": 0xB00063, "red": 0xEF4444, "reef-pulse": 0x007D8A, "rose": 0xFCAFFE, "ruby-current": 0xA90032, "saffron-depth": 0xA86400, "sky": 0x03A9F4, "solar-flux": 0xD95800, "teal": 0x005C67, "ultramarine-gold": 0x273BC6, "umber-signal": 0x693916, "violet": 0x7227C4, "viridian-orbit": 0x006B57, "yellow": 0xFFD400]

  /// The packed preset a character draws (`avatarPresetOf`): `preset` as it is, or the preset whose look its parts are, each part the
  /// preset's own where left out. A look no preset has, and eyes spaced their own way, have no frames (the web draws them live): nil.
  static func presetOf(_ preset: String?, shape: String?, eyes: String?, eyewear: String?, eyeSpacing: Double?) -> String? {
    if eyeSpacing != nil { return nil }
    if shape == nil && eyes == nil && eyewear == nil { return preset }
    let own = preset.flatMap { p in looks.first { $0.0 == p }?.1 }
    let look = [shape ?? own?[0], eyes ?? own?[1], eyewear ?? own?[2] ?? "none"]
    return looks.first { entry in entry.1.map(Optional.some) == look }?.0
  }

  static func hex(_ text: String) -> UInt32? {
    let t = text.trimmingCharacters(in: .whitespacesAndNewlines)
    guard t.hasPrefix("#") else { return nil }
    let digits = t.dropFirst()
    guard digits.allSatisfy(\.isHexDigit) else { return nil }
    if digits.count == 6 { return UInt32(digits, radix: 16) }
    if digits.count == 3 { return UInt32(digits.map { "\($0)\($0)" }.joined(), radix: 16) }
    return nil
  }

  private static let skinLock = BloomAvatarLock()
  nonisolated(unsafe) private static var skinCache: [UInt32: UInt32] = [:]

  /// `normalizeAvatarSkinColor`: a body paint keeps its RGB unless it is darker than L* 45, which it is lifted to.
  static func skin(_ rgb: UInt32) -> UInt32 {
    if let kept = skinLock.locked({ skinCache[rgb] }) { return kept }
    let argb = 0xFF00_0000 | rgb
    var out = rgb
    let c = Hct.fromInt(argb)
    if c.tone < 45 {
      var target = 45.2
      var lifted = Hct.from(c.hue, c.chroma, target)
      while lifted.tone < 45, target < 100 {
        target += 0.2
        lifted = Hct.from(c.hue, c.chroma, target)
      }
      out = lifted.toInt() & 0xFF_FFFF
    }
    skinLock.locked { skinCache[rgb] = out }
    return out
  }

  /// The body paint (`avatarCharacterInColor`): the account's colour (a preset key or a hex), else a hex `bodyColor` (both lifted to
  /// the skin floor), else a named `color` (the character's own swatches, or a hex), else the preset's own.
  static func bodyPaint(_ file: BloomBavFile, color: String?, bodyColor: String?, accountColor: String?) -> UInt32 {
    if let account = accountColor, let rgb = accountColors[account.trimmingCharacters(in: .whitespaces).lowercased()] ?? hex(account) {
      return skin(rgb)
    }
    if let body = bodyColor, let rgb = hex(body) { return skin(rgb) }
    if let named = color {
      if let swatch = colors[named] { return swatch }
      if let rgb = hex(named) { return skin(rgb) }
    }
    return file.body
  }

  private static func channel(_ v: UInt32) -> Double {
    let c = Double(v) / 255
    return c <= 0.03928 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4)
  }

  static func luminance(_ rgb: UInt32) -> Double {
    0.2126 * channel(rgb >> 16 & 0xff) + 0.7152 * channel(rgb >> 8 & 0xff) + 0.0722 * channel(rgb & 0xff)
  }

  static func contrast(_ a: UInt32, _ b: UInt32) -> Double {
    let (l1, l2) = (luminance(a), luminance(b))
    return (max(l1, l2) + 0.05) / (min(l1, l2) + 0.05)
  }

  static let eyeLight: UInt32 = 0xF6F7F2

  static func color(_ rgb: UInt32) -> SwiftUI.Color {
    SwiftUI.Color(.sRGB, red: Double(rgb >> 16 & 0xff) / 255, green: Double(rgb >> 8 & 0xff) / 255, blue: Double(rgb & 0xff) / 255)
  }

  /// A slot as it is drawn.
  struct Ink: Sendable {
    let fill: SwiftUI.Color
    let stroke: SwiftUI.Color?
    let strokeWidth: Double
  }

  /// The slots' colours for a body paint (`paintVectorCharacter`): the body's slots take it, and an eye's ink is made readable on
  /// it (light ink on a dark body, an outline round the dark base of a glinting eye).
  static func inks(_ file: BloomBavFile, body: UInt32) -> [Ink] {
    let eyes = Set(file.slots.filter { $0.paint == 2 }.map(\.fill))
    let ink = eyes.count == 1 ? eyes.first : nil
    let lighter = ink.map { contrast($0, body) < 3 && contrast(eyeLight, body) > contrast($0, body) } ?? false
    func strokeOf(_ s: BloomBavSlot, own: UInt32) -> SwiftUI.Color? {
      switch s.strokeKind {
      case 1: color(own)
      case 2: color(s.stroke)
      default: nil
      }
    }
    return file.slots.map { s in
      switch s.paint {
      case 1:
        return Ink(fill: color(body), stroke: strokeOf(s, own: body), strokeWidth: s.strokeWidth)
      case 2:
        let outline = s.glint && contrast(s.fill, body) < 3 && contrast(eyeLight, body) >= 3 && contrast(s.fill, eyeLight) >= 3
        return Ink(fill: color(lighter ? eyeLight : s.fill), stroke: outline ? color(eyeLight) : nil, strokeWidth: 2)
      default:
        return Ink(fill: color(s.fill), stroke: strokeOf(s, own: s.fill), strokeWidth: s.strokeWidth)
      }
    }
  }
}

/// A gap cut round a character's silhouette, `width` wide: painted in `color`, or (without one) cut out of what is behind (the group
/// it is drawn in is one compositing layer: `AvatarGroup` is).
struct BloomAvatarHalo: Sendable, Equatable {
  let width: CGFloat
  let color: SwiftUI.Color?
}

/// The crop every character is drawn through (Bloom's `VECTOR_AVATAR_VIEWBOX`).
enum BloomAvatarCrop {
  static let x: CGFloat = 52
  static let y: CGFloat = 70
  static let side: CGFloat = 216
}

/// The gap round `frame`'s silhouette, `width` wide, filled in `color`.
func bloomDrawAvatarHalo(_ frame: BloomBavFrame, in context: GraphicsContext, size: CGSize, alpha: Double, width: CGFloat,
                         color: SwiftUI.Color) {
  let unit = min(size.width, size.height) / BloomAvatarCrop.side
  guard unit > 0, alpha > 0, width > 0 else { return }
  var cut = context
  cut.opacity = alpha
  cut.scaleBy(x: unit, y: unit)
  cut.translateBy(x: -BloomAvatarCrop.x, y: -BloomAvatarCrop.y)
  cut.fill(frame.silhouette, with: .color(color))
  cut.stroke(frame.silhouette, with: .color(color), style: StrokeStyle(lineWidth: width / unit * 2, lineJoin: .round))
}

/// One frame of a character. A halo with no colour is cut out of what is drawn behind the avatar in its compositing group (the
/// silhouette and its gap drawn `destinationOut` under the character), which is how a group's faces show through the gap.
struct BloomAvatarFrameView: View {
  let frame: BloomBavFrame
  let file: BloomBavFile
  let inks: [BloomAgentAvatarPresets.Ink]
  let alpha: Double
  let halo: BloomAvatarHalo?

  var body: some View {
    let frame = frame, file = file, inks = inks, alpha = alpha
    let painted = halo?.color == nil ? nil : halo
    SwiftUI.ZStack {
      if let halo, halo.color == nil, halo.width > 0 {
        Canvas { ctx, size in
          bloomDrawAvatarHalo(frame, in: ctx, size: size, alpha: alpha, width: halo.width, color: .black)
        }
        .blendMode(.destinationOut)
      }
      Canvas { ctx, size in
        bloomDrawAvatarFrame(frame, file: file, inks: inks, in: ctx, size: size, alpha: alpha, halo: painted)
      }
    }
  }
}

/// Draws `frame` through the avatar crop into a `size` square.
func bloomDrawAvatarFrame(_ frame: BloomBavFrame, file: BloomBavFile, inks: [BloomAgentAvatarPresets.Ink],
                          in context: GraphicsContext, size: CGSize, alpha: Double, halo: BloomAvatarHalo?) {
  let unit = min(size.width, size.height) / BloomAvatarCrop.side
  guard unit > 0, alpha > 0 else { return }
  var layer = context
  layer.scaleBy(x: unit, y: unit)
  layer.translateBy(x: -BloomAvatarCrop.x, y: -BloomAvatarCrop.y)
  if let halo, halo.width > 0 {
    // A painted gap is drawn here; a gap cut out of what is behind is its own view (`BloomAvatarFrameView`).
    bloomDrawAvatarHalo(frame, in: context, size: size, alpha: alpha, width: halo.width, color: halo.color ?? .black)
  }
  for entry in frame.entries {
    guard entry.slot < file.slots.count, entry.slot < inks.count else { continue }
    let slot = file.slots[entry.slot]
    let ink = inks[entry.slot]
    let opacity = Double(entry.opacity) / 255 * alpha
    if opacity <= 0 { continue }
    var paint = layer
    if let clip = entry.clip { paint.clip(to: clip) }
    let fill = slot.fillOpacity * opacity
    if fill > 0 { paint.fill(entry.outline, with: .color(ink.fill.opacity(fill))) }
    if let stroke = ink.stroke, ink.strokeWidth > 0 {
      paint.stroke(entry.outline, with: .color(stroke.opacity(opacity)),
                   style: StrokeStyle(lineWidth: ink.strokeWidth, lineCap: .butt, lineJoin: .miter))
    }
  }
}

// MARK: - Playback

/// The clock of one avatar: which clip plays, from when. A frame is a function of this and the time, so the draw and the
/// schedule of its wakes read the same numbers.
struct BloomAvatarPlayback: Sendable, Equatable {
  static let idle = 0
  static let reaction = 1
  static let work = 2
  static let entranceSeconds = 0.25

  var clip = BloomAvatarPlayback.idle
  var start: Double = 0
  var cycles = 1
  var entranceStart: Double?

  mutating func play(_ next: Int, at now: Double, repeats: Int = 1) {
    clip = next
    start = now
    cycles = max(1, repeats)
  }

  mutating func enter(at now: Double) {
    entranceStart = now
    play(Self.idle, at: now)
  }

  /// How far the character has faded in: 1 once it has, and with no entrance asked.
  func entrance(at now: Double) -> Double {
    guard let entranceStart else { return 1 }
    return min(1, max(0, (now - entranceStart) / Self.entranceSeconds))
  }

  /// The stored frame at `now`, and when the next one is due. A clip that ends hands over to idle (or loops work) at its end, so the
  /// answer is the same whenever it is asked (Kotlin's clock restarts idle at the sample that sees the end: a frame's difference).
  func sample(_ clips: [BloomBavClip?], at now: Double) -> (frame: BloomBavFrame, next: Double)? {
    var clip = self.clip
    var start = self.start
    var cycles = self.cycles
    guard var current = (clips.indices.contains(clip) ? clips[clip] : nil) ?? clips[Self.idle] else { return nil }
    if clips[clip] == nil { clip = Self.idle }
    var elapsed = now - start
    if clip != Self.idle {
      while elapsed >= current.duration {
        cycles -= 1
        start += current.duration
        if clip == Self.work, cycles > 0, let work = clips[Self.work] {
          current = work
        } else {
          clip = Self.idle
          cycles = 1
          guard let idle = clips[Self.idle] else { return nil }
          current = idle
        }
        elapsed = now - start
      }
    }
    var seconds = clip == Self.idle ? elapsed.truncatingRemainder(dividingBy: current.duration) : min(elapsed, current.duration)
    if seconds < 0 { seconds += current.duration }
    let slot = max(0, min(current.count - 1, Int(seconds / current.duration * Double(current.count))))
    let cycleStart = now - seconds
    let next = max(now + 0.001, cycleStart + Double(current.change[slot]) * (current.duration / Double(current.count)))
    let index = current.grid[slot]
    guard current.frames.indices.contains(index) else { return nil }
    return (current.frames[index], next)
  }
}

/// The moments a moving avatar's picture changes: each change of pose, and every frame while it fades in.
struct BloomAvatarPoseSchedule: TimelineSchedule, Sendable {
  let playback: BloomAvatarPlayback
  let clips: [BloomBavClip?]

  func entries(from startDate: Date, mode: TimelineScheduleMode) -> AnyIterator<Date> {
    var at = startDate.timeIntervalSinceReferenceDate
    var first = true
    let playback = playback
    let clips = clips
    return AnyIterator {
      if first {
        first = false
        return Date(timeIntervalSinceReferenceDate: at)
      }
      if playback.entrance(at: at) < 1 {
        at += 1.0 / 60
      } else if let next = playback.sample(clips, at: at)?.next {
        at = next
      } else {
        return nil
      }
      return Date(timeIntervalSinceReferenceDate: at)
    }
  }
}

// MARK: - AgentAvatar

/// `AgentAvatar`'s character (its first record): a preset, or the parts whose look is a preset's, and its paint and accessory.
public struct AgentAvatarCharacter: BloomOptions, Sendable, Equatable {
  public var preset: String?
  public var shape: String?
  public var eyes: String?
  public var eyewear: String?
  public var accessory: String?
  public var eyeSpacing: Double?
  /// What `User.color` holds (a Bloom colour preset's key or a hex): the gemie's paint, over `color` and `bodyColor`.
  public var accountColor: String?
  /// A named body colour (`"violet"`) or a hex.
  public var color: String?
  /// A `#rrggbb` body colour.
  public var bodyColor: String?
  public init() {}
}

/// `AgentAvatar`'s second record: what plays when a key changes.
public struct AgentAvatarOptions: BloomOptions, Sendable, Equatable {
  public var reactionKey: Int?
  public var workingKey: Int?
  public var idleKey: Int?
  public var entranceKey: Int?
  public var workingCycles: Int = 1
  public init() {}
}

/// Takes a fixed side, or the smaller side it is offered (64, Bloom's default, when it is offered none).
struct BloomAvatarSquareLayout: Layout {
  let fixed: CGFloat?

  static func side(fixed: CGFloat?, proposal: ProposedViewSize) -> CGFloat {
    if let fixed { return max(0, fixed) }
    let sides = [proposal.width, proposal.height].compactMap { $0 }.filter { $0.isFinite }
    return sides.min() ?? 64
  }

  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    let side = Self.side(fixed: fixed, proposal: proposal)
    return CGSize(width: side, height: side)
  }

  func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
    let side = min(bounds.width, bounds.height)
    for child in subviews {
      child.place(at: CGPoint(x: bounds.midX, y: bounds.midY), anchor: .center, proposal: ProposedViewSize(width: side, height: side))
    }
  }
}

/// `AgentAvatar(character, options)`: a gemie's portrait, alive. `.size` sets its side (otherwise it takes the smaller side of its
/// frame, 64 with none); `.portrait()` and `.paused()` hold it still; `.interactive()` makes a tap play its reaction (the tap goes on to
/// what is under it). A preset the app does not pack, and a look none has, draw nothing (the box is still there). There are no frames of
/// a `.mood` yet (as on Kotlin): the character is drawn as it is.
public struct AgentAvatar: View {
  let character: AgentAvatarCharacter
  let options: AgentAvatarOptions
  var side: CGFloat?
  var isPortrait = false
  var isPaused = false
  var isInteractive = false
  var mood: Tokens.AgentMood?
  var label: String?
  var halo: BloomAvatarHalo?

  public init(_ character: AgentAvatarCharacter = AgentAvatarCharacter(), _ options: AgentAvatarOptions = AgentAvatarOptions()) {
    self.character = character
    self.options = options
  }

  public var body: some View {
    let drawn = BloomAgentAvatarPresets.presetOf(character.preset, shape: character.shape, eyes: character.eyes,
                                                 eyewear: character.eyewear, eyeSpacing: character.eyeSpacing)
    let square = BloomAvatarSquareLayout(fixed: side) {
      if let drawn {
        BloomPresetAvatar(preset: drawn, character: character, options: options, portrait: isPortrait, paused: isPaused,
                          interactive: isInteractive, halo: halo)
      } else {
        SwiftUI.Color.clear
      }
    }
    if let label {
      square.accessibilityElement(children: .ignore).accessibilityLabel(label).accessibilityAddTraits(.isImage)
    } else {
      square.accessibilityHidden(true)
    }
  }

  public func size(_ size: Tokens.AvatarSize) -> Self { self.size(size.value) }
  public func size(_ points: Double) -> Self { var a = self; a.side = points.isFinite ? CGFloat(max(0, points)) : nil; return a }
  public func mood(_ mood: Tokens.AgentMood) -> Self { var a = self; a.mood = mood; return a }
  public func paused(_ value: Bool = true) -> Self { var a = self; a.isPaused = value; return a }
  public func interactive(_ value: Bool = true) -> Self { var a = self; a.isInteractive = value; return a }
  public func portrait(_ value: Bool = true) -> Self { var a = self; a.isPortrait = value; return a }
  /// Its name for assistive technology (without one it is decoration).
  public func bloomLabel(_ text: String) -> Self { var a = self; a.label = text; return a }
  func halo(_ halo: BloomAvatarHalo?) -> Self { var a = self; a.halo = halo; return a }
}

/// A packed preset's character, alive.
private struct BloomPresetAvatar: View {
  let preset: String
  let character: AgentAvatarCharacter
  let options: AgentAvatarOptions
  let portrait: Bool
  let paused: Bool
  let interactive: Bool
  let halo: BloomAvatarHalo?

  @State private var still: BloomBavFile?
  @State private var loops: BloomBavFile?
  @State private var playback = BloomAvatarPlayback()
  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  @Environment(\.scenePhase) private var scenePhase

  init(preset: String, character: AgentAvatarCharacter, options: AgentAvatarOptions, portrait: Bool, paused: Bool,
       interactive: Bool, halo: BloomAvatarHalo?) {
    self.preset = preset
    self.character = character
    self.options = options
    self.portrait = portrait
    self.paused = paused
    self.interactive = interactive
    self.halo = halo
    _still = State(initialValue: BloomAvatarFiles.peekStill(preset))
    _loops = State(initialValue: BloomAvatarFiles.peekLoops(preset))
  }

  private var ownAccessory: Int { BloomAvatarAccessories.firstIndex(of: BloomAgentAvatarPresets.accessory[preset] ?? "none") ?? 0 }
  private var wornAccessory: Int { character.accessory.flatMap { BloomAvatarAccessories.firstIndex(of: $0) } ?? ownAccessory }
  /// It may move: not held still, the system's motion on, its own accessory (the one its clips are baked with).
  private var animatable: Bool { !portrait && !paused && wornAccessory == ownAccessory && !reduceMotion }
  private var running: Bool { animatable && scenePhase == .active && loops?.clips[BloomAvatarPlayback.idle] != nil }

  var body: some View {
    content
      .task(id: "\(preset)#\(animatable)") {
        let name = preset
        if still == nil, !BloomAvatarFiles.isMissing(name) {
          still = await Task.detached(priority: .utility) { BloomAvatarFiles.loadStill(name) }.value
        }
        if animatable, loops == nil {
          loops = await Task.detached(priority: .utility) { BloomAvatarFiles.loadLoops(name) }.value
        }
      }
      // The keys play when they change, not when the avatar first appears.
      .onChange(of: options.reactionKey) { _, key in if key != nil, running { playback.play(BloomAvatarPlayback.reaction, at: now) } }
      .onChange(of: options.workingKey) { _, key in
        if key != nil, running { playback.play(BloomAvatarPlayback.work, at: now, repeats: options.workingCycles) }
      }
      .onChange(of: options.idleKey) { _, key in if key != nil, running { playback.play(BloomAvatarPlayback.idle, at: now) } }
      .onChange(of: options.entranceKey) { _, key in if key != nil, running { playback.enter(at: now) } }
      .simultaneousGesture(TapGesture().onEnded {
        if interactive, running { playback.play(BloomAvatarPlayback.reaction, at: now) }
      }, including: interactive ? .all : .subviews)
  }

  private var now: Double { Date().timeIntervalSinceReferenceDate }

  @ViewBuilder private var content: some View {
    if let file = still {
      let body = BloomAgentAvatarPresets.bodyPaint(file, color: character.color, bodyColor: character.bodyColor,
                                                   accountColor: character.accountColor)
      let frozen = file.stills[wornAccessory] ?? file.stills[ownAccessory]
      if running, let loops {
        let loopInks = BloomAgentAvatarPresets.inks(loops, body: body)
        let clips = loops.clips
        let playback = playback
        let halo = halo
        TimelineView(BloomAvatarPoseSchedule(playback: playback, clips: clips)) { context in
          let t = context.date.timeIntervalSinceReferenceDate
          let alpha = playback.entrance(at: t)
          if let frame = playback.sample(clips, at: t)?.frame {
            BloomAvatarFrameView(frame: frame, file: loops, inks: loopInks, alpha: alpha, halo: halo)
          }
        }
      } else if let frozen {
        let inks = BloomAgentAvatarPresets.inks(file, body: body)
        let halo = halo
        BloomAvatarFrameView(frame: frozen, file: file, inks: inks, alpha: 1, halo: halo)
      } else {
        SwiftUI.Color.clear
      }
    } else {
      SwiftUI.Color.clear
    }
  }
}

// MARK: - AvatarGroup

/// A member of an `AvatarGroup`, read from the app's item by its fields' names (`FeedCardFace(id:, uri:)`, `GemieFace`): its picture,
/// its names and initials, or a character (`preset`, or the parts whose look is a preset's) in its paint and accessory.
struct BloomAvatarGroupFace: Sendable, Equatable {
  var id: String?
  var uri: String?
  var name: String?
  var displayName: String?
  var username: String?
  var initials: String?
  var character = AgentAvatarCharacter()

  /// A character (a gemie), drawn as `AgentAvatar` draws it.
  var isCharacter: Bool { character.preset != nil || character.shape != nil }

  init(id: String? = nil, uri: String? = nil, name: String? = nil, preset: String? = nil) {
    self.id = id
    self.uri = uri
    self.name = name
    character.preset = preset
  }

  init(reading item: Any) {
    id = bloomReflectedString(item, "id")
    uri = bloomReflectedString(item, "uri")
    name = bloomReflectedString(item, "name")
    displayName = bloomReflectedString(item, "displayName")
    username = bloomReflectedString(item, "username")
    initials = bloomReflectedString(item, "initials")
    character.preset = bloomReflectedString(item, "preset")
    character.shape = bloomReflectedString(item, "shape")
    character.eyes = bloomReflectedString(item, "eyes")
    character.eyewear = bloomReflectedString(item, "eyewear")
    character.accessory = bloomReflectedString(item, "accessory")
    character.eyeSpacing = bloomReflectedDouble(item, "eyeSpacing")
    character.accountColor = bloomReflectedString(item, "accountColor")
    character.color = bloomReflectedString(item, "color")
    character.bodyColor = bloomReflectedString(item, "bodyColor")
  }

  /// The first non-blank of its names, trimmed.
  var label: String? {
    for value in [displayName, name, username] {
      if let t = value?.trimmingCharacters(in: .whitespacesAndNewlines), !t.isEmpty { return t }
    }
    return nil
  }
}

/// One bubble of a conversation's identity, as fractions of the group's side.
struct BloomAvatarBubble: Sendable, Equatable {
  let cx: Double
  let cy: Double
  let d: Double
}

enum BloomAvatarGroupGeometry {
  /// `computeConversationLayout`: `count` faces in a `size` box with `ring` between them: one fills it, two on the diagonal (62 %),
  /// three in a triangle (55 %), four in a square (48 %); the diameter is that share plus both rings, never more than the box.
  static func conversation(_ count: Int, size: Double, ring: Double) -> [BloomAvatarBubble] {
    if count <= 0 { return [] }
    if count == 1 { return [BloomAvatarBubble(cx: 0.5, cy: 0.5, d: 1)] }
    let positions: [(Double, Double)] = switch count {
    case 2: [(0, 0), (1, 1)]
    case 3: [(0.5, 0), (0, 1), (1, 1)]
    default: [(0, 0), (1, 0), (0, 1), (1, 1)]
    }
    let ratio = count == 2 ? 0.62 : (count == 3 ? 0.55 : 0.48)
    // JS's Math.round: halves go up.
    func round(_ v: Double) -> Double { (v + 0.5).rounded(.down) }
    let diameter = min(size, round(size * ratio) + ring * 2)
    let free = max(0, size - diameter)
    return positions.map { x, y in
      BloomAvatarBubble(cx: (round(free * x) + diameter / 2) / size, cy: (round(free * y) + diameter / 2) / size, d: diameter / size)
    }
  }

  /// `computeClusterLayout`'s gap between bubbles, in the first bubble's radius.
  static let clusterGap = 0.12

  /// `computeClusterLayout`: two on a diagonal, a triangle, a 2×2 square, then a deterministic pack of near-equal bubbles (the first
  /// at the centre, the rest seeded on a golden-angle spiral, pulled in and pushed apart a fixed number of times) fitted to the box.
  static func cluster(_ count: Int) -> [BloomAvatarBubble] {
    if count <= 0 { return [] }
    if count == 1 { return [BloomAvatarBubble(cx: 0.5, cy: 0.5, d: 1)] }
    if count == 2 { return [BloomAvatarBubble(cx: 0.35, cy: 0.65, d: 0.64), BloomAvatarBubble(cx: 0.65, cy: 0.35, d: 0.64)] }
    if count == 3 {
      return [BloomAvatarBubble(cx: 0.5, cy: 0.69, d: 0.54), BloomAvatarBubble(cx: 0.285, cy: 0.24, d: 0.4),
              BloomAvatarBubble(cx: 0.715, cy: 0.24, d: 0.4)]
    }
    if count == 4 {
      let spacing = 1 + clusterGap / 2
      let d = 0.5 / (spacing * 2.0.squareRoot() / 2 + 0.5)
      let half = d * spacing / 2
      let lo = Double(Float(0.5 - half))
      let hi = Double(Float(0.5 + half))
      return [(lo, lo), (hi, lo), (lo, hi), (hi, hi)].map { BloomAvatarBubble(cx: $0.0, cy: $0.1, d: Double(Float(d))) }
    }
    let golden = Double.pi * (3 - 5.0.squareRoot())
    var radii = [Double](repeating: 0, count: count)
    var xs = [Double](repeating: 0, count: count)
    var ys = [Double](repeating: 0, count: count)
    for i in 0..<count {
      radii[i] = i == 0 ? 1 : 0.9 + (0.8 - 0.9) * (Double(i - 1) / Double(count - 2))
      xs[i] = i == 0 ? 0 : 1.7 * Double(i).squareRoot() * cos(Double(i) * golden)
      ys[i] = i == 0 ? 0 : 1.7 * Double(i).squareRoot() * sin(Double(i) * golden)
    }
    for pass in 0..<580 {
      if pass < 500 { for i in 1..<count { xs[i] *= 0.95; ys[i] *= 0.95 } }
      for i in 0..<count {
        for j in (i + 1)..<max(i + 1, count) {
          var dx = xs[j] - xs[i]
          var dy = ys[j] - ys[i]
          var dist = hypot(dx, dy)
          let least = radii[i] + radii[j] + clusterGap
          if dist >= least { continue }
          if dist < 1e-6 {
            let a = Double(i + 1) * golden + Double(j)
            dx = cos(a); dy = sin(a); dist = 1
          }
          let push = least - dist
          let share = i == 0 ? 1.0 : 0.5
          if i != 0 { xs[i] -= dx / dist * push * share; ys[i] -= dy / dist * push * share }
          xs[j] += dx / dist * push * share
          ys[j] += dy / dist * push * share
        }
      }
    }
    let indices = 0..<count
    let cx = (indices.map { xs[$0] - radii[$0] }.min()! + indices.map { xs[$0] + radii[$0] }.max()!) / 2
    let cy = (indices.map { ys[$0] - radii[$0] }.min()! + indices.map { ys[$0] + radii[$0] }.max()!) / 2
    let reach = indices.map { hypot(xs[$0] - cx, ys[$0] - cy) + radii[$0] }.max()!
    let scale = reach > 1e-6 ? 0.5 / reach : 0.5
    return indices.map { i in
      BloomAvatarBubble(cx: Double(Float(0.5 + (xs[i] - cx) * scale)), cy: Double(Float(0.5 + (ys[i] - cy) * scale)),
                        d: Double(Float(2 * radii[i] * scale)))
    }
  }

  /// How many faces show, and the `+N`: `layout`'s cap (`max` or its default: 20 in a cluster, 4 in a conversation, 5 otherwise), the
  /// conversation keeping its last bubble for the count; no count when it truncates (a conversation's default).
  static func split(items: Int, layout: Tokens.AvatarLayout, max maxCount: Int?, total: Int?, overflow: Tokens.AvatarOverflow?)
    -> (faces: Int, count: Int) {
    let cluster = layout == .cluster
    let conversation = cluster || layout == .conversation
    let mode = overflow ?? (conversation && !cluster ? .truncate : .count)
    let cap: Int = if cluster { Swift.max(1, maxCount ?? 20) }
      else if conversation { Swift.max(1, Swift.min(4, maxCount ?? 4)) }
      else { maxCount ?? 5 }
    let realTotal = total ?? items
    let hasOverflow = mode != .truncate && realTotal > cap
    let faces = Swift.min(items, conversation && hasOverflow ? Swift.max(0, cap - 1) : Swift.max(0, cap))
    let count = mode == .truncate ? 0 : Swift.max(0, realTotal - faces)
    return (faces, count)
  }

  /// The ring between a conversation's bubbles: none for one, 2 % of the side in a cluster (at least 1), 2 from 40, else 1.5.
  static func ring(bubbles: Int, size: Double, cluster: Bool) -> Double {
    if bubbles == 1 { return 0 }
    if cluster { return Swift.max(1, (size * 0.02).rounded()) }
    return size >= 40 ? 2 : 1.5
  }
}

/// Places a conversation's bubbles in its square.
private struct BloomAvatarBubbleLayout: Layout {
  let bubbles: [BloomAvatarBubble]
  let side: CGFloat

  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    CGSize(width: side, height: side)
  }

  func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
    for (i, child) in subviews.enumerated() where i < bubbles.count {
      let b = bubbles[i]
      let d = b.d * side
      child.place(at: CGPoint(x: bounds.minX + b.cx * side, y: bounds.minY + b.cy * side), anchor: .center,
                  proposal: ProposedViewSize(width: d, height: d))
    }
  }
}

/// A ring `width` wide inside a silhouette: the outline stroked at twice the width and clipped by itself (the web's `shapeRing`).
private struct BloomAvatarRing: View {
  let shape: String
  let width: CGFloat
  let color: SwiftUI.Color

  var body: some View {
    Silhouette(shape).stroke(color, lineWidth: width * 2).clipShape(Silhouette(shape)).allowsHitTesting(false)
  }
}

/// `AvatarGroup(items)`: Bloom's facepile (`stack`), the adjacent `row`, a conversation's identity (`conversation`: one face, two on a
/// diagonal, three in a triangle, four in a square, inside `size`) or the bubble `cluster` (up to twenty). In the stack each member is a
/// `size` circle with a 1 pt ring in `ringColor` (the page's background) inside it, each after the first pulled under the one before by a
/// third of the size; the row puts them `spacing` apart (a third by default) with no ring. Past `max` (5) the rest are one `+N` disc,
/// counting `total` when given. A member with a `preset` (or a character's parts) is a character, drawn unclipped with a gap cut round
/// its silhouette that the faces behind show through; `.motion(.never)` holds characters still.
public struct AvatarGroup: View {
  let faces: [BloomAvatarGroupFace]
  var side: Double = 32
  var arrangement: Tokens.AvatarLayout = .stack
  var maxCount: Int?
  var totalCount: Int?
  var gap: Double?
  var overflowMode: Tokens.AvatarOverflow?
  var showsInitials = false
  var ring: BloomColor?
  var motionMode: Tokens.AvatarMotion = .auto
  var silhouette = "circle"
  @Environment(\.bloomPalette) private var palette

  public init<Item>(_ items: [Item]) {
    faces = items.map { BloomAvatarGroupFace(reading: $0) }
  }

  public var body: some View {
    let cluster = arrangement == .cluster
    let conversation = cluster || arrangement == .conversation
    let split = BloomAvatarGroupGeometry.split(items: faces.count, layout: arrangement, max: maxCount, total: totalCount,
                                               overflow: overflowMode)
    let shown = Array(faces.prefix(split.faces))
    let anyCharacter = shown.contains { $0.isCharacter }
    Group {
      if conversation {
        conversationGroup(shown, count: split.count, cluster: cluster, anyCharacter: anyCharacter)
      } else {
        stackGroup(shown, count: split.count, anyCharacter: anyCharacter)
      }
    }
    // A character's gap is cut out of what is behind it: the group is one layer.
    .compositingGroup()
    .fixedSize()
  }

  private var ringFill: SwiftUI.Color { palette.color(ring ?? BloomColor(.background)) }

  @ViewBuilder private func stackGroup(_ shown: [BloomAvatarGroupFace], count: Int, anyCharacter: Bool) -> some View {
    let row = arrangement == .row
    let size = CGFloat(side)
    // A ring in `.transparent` is none: the faces overlap with no gap between them (the DOM's, over a picture).
    let ringWidth: CGFloat = row || ring?.role == .transparent ? 0 : 1
    let third = (size / 3).rounded()
    // Each member after the first moves by this: the stack's overlap with both rings absorbed, or the row's gap.
    let step = row ? CGFloat(gap ?? Double(third)) : -(third + ringWidth * 2)
    let inner = size - ringWidth * 2
    SwiftUI.HStack(spacing: step) {
      ForEach(Array(shown.enumerated()), id: \.offset) { i, face in
        member(face, cell: size, inner: inner, ring: ringWidth)
          .zIndex(row ? 0 : Double(shown.count - i))
      }
      if count > 0 {
        overflowDisc(count, side: size, ring: ringWidth, plain: anyCharacter, digits: Swift.max(10, (size * 0.36).rounded()))
      }
    }
  }

  @ViewBuilder private func conversationGroup(_ shown: [BloomAvatarGroupFace], count: Int, cluster: Bool, anyCharacter: Bool) -> some View {
    let bubbles = shown.count + (count > 0 ? 1 : 0)
    let ringWidth = CGFloat(BloomAvatarGroupGeometry.ring(bubbles: bubbles, size: side, cluster: cluster))
    let layout = cluster ? BloomAvatarGroupGeometry.cluster(bubbles) : BloomAvatarGroupGeometry.conversation(bubbles, size: side, ring: Double(ringWidth))
    let size = CGFloat(side)
    BloomAvatarBubbleLayout(bubbles: layout, side: size) {
      ForEach(Array(shown.enumerated()), id: \.offset) { i, face in
        let d = CGFloat(layout[i].d) * size
        member(face, cell: d, inner: Swift.max(1, d - ringWidth * 2), ring: ringWidth)
          .zIndex(Double(bubbles - i))
      }
      if count > 0 {
        let d = CGFloat(layout[shown.count].d) * size
        overflowDisc(count, side: d, ring: ringWidth, plain: anyCharacter, digits: Swift.max(10, (d * 0.34).rounded()))
          .zIndex(Double(bubbles - shown.count))
      }
    }
  }

  @ViewBuilder private func member(_ face: BloomAvatarGroupFace, cell: CGFloat, inner: CGFloat, ring: CGFloat) -> some View {
    if face.isCharacter {
      AgentAvatar(face.character)
        .size(Double(inner))
        .portrait(motionMode == .never)
        .halo(ring > 0 ? BloomAvatarHalo(width: ring, color: self.ring.map { palette.color($0) }) : nil)
        .frame(width: cell, height: cell)
    } else {
      Avatar(face.uri ?? "", showsInitials ? face.label : nil, initials: face.initials)
        .size(Double(inner))
        .shape(silhouette)
        .frame(width: cell, height: cell)
        .overlay { if ring > 0 { BloomAvatarRing(shape: silhouette, width: ring, color: ringFill) } }
    }
  }

  /// The `+N`: a disc in the muted colour with white digits, or (beside characters, whose silhouettes are not discs) the bare count.
  @ViewBuilder private func overflowDisc(_ count: Int, side: CGFloat, ring: CGFloat, plain: Bool, digits: CGFloat) -> some View {
    SwiftUI.Text(verbatim: "+\(count)")
      .font(.custom(BloomTextStyle.interPostScriptName, fixedSize: digits).weight(plain ? .bold : .semibold))
      .foregroundStyle(plain ? palette.color(BloomColor(.muted)) : SwiftUI.Color.white)
      .lineLimit(1)
      .frame(width: side, height: side)
      .background { if !plain { Silhouette(silhouette).fill(palette.color(BloomColor(.muted))) } }
      .overlay { if !plain && ring > 0 { BloomAvatarRing(shape: silhouette, width: ring, color: ringFill) } }
      .accessibilityElement(children: .ignore)
      .accessibilityLabel("+\(count)")
  }

  public func layout(_ value: Tokens.AvatarLayout) -> Self { var g = self; g.arrangement = value; return g }
  public func motion(_ value: Tokens.AvatarMotion) -> Self { var g = self; g.motionMode = value; return g }
  public func size(_ value: Tokens.AvatarSize) -> Self { size(value.value) }
  public func size(_ points: Double) -> Self { var g = self; if points.isFinite { g.side = Swift.max(0, points) }; return g }
  /// `.size(56)`, `.size(side)` of an `Int`: each avatar's diameter past the rungs, in points.
  public func size(_ points: Int) -> Self { size(Double(points)) }
  public func shape(_ name: Tokens.ShapeName) -> Self { shape(name.rawValue) }
  public func shape(_ name: String) -> Self { var g = self; g.silhouette = name; return g }
  public func max(_ value: Int) -> Self { var g = self; g.maxCount = value; return g }
  public func total(_ value: Int?) -> Self { var g = self; g.totalCount = value; return g }
  public func spacing(_ points: Double) -> Self { var g = self; g.gap = points; return g }
  public func spacing(_ token: Tokens.Space) -> Self { spacing(token.value) }
  public func overflow(_ value: Tokens.AvatarOverflow) -> Self { var g = self; g.overflowMode = value; return g }
  public func initials(_ value: Bool = true) -> Self { var g = self; g.showsInitials = value; return g }
  public func ringColor(_ color: BloomColor) -> Self { var g = self; g.ring = color; return g }
  /// The web's `variant` changes nothing of a group's drawing: kept for the chain.
  public func variant(_ value: String) -> Self { self }
}
#endif
