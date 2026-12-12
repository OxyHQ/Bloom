// Bloom (core): Core.bloom's `String.onlyEmojiCount(max:)`, how many emoji a text is when it is nothing else, whitespace aside, and at
// most `max`; 0 otherwise. The TypeScript runtime's rules (runtime/web/text/emoji.ts, which states them), line for line, over the same
// table (EmojiTable.generated.swift), ported from Android's `EmojiOnly.kt`; EmojiOnlyTests holds it to the corpus every platform reads
// (compiler/conformance/emoji-only/cases.txt).
import Foundation

extension String {
  /// How many emoji the string is when it is nothing else, whitespace aside, and at most `max`; 0 otherwise (jumbo emoji).
  public func onlyEmojiCount(max: Int) -> Int { bloomEmojiOnlyCount(self, max) }
}

/// The table's ranges as absolute starts, ends (exclusive) and kinds (1 text by default, 2 emoji by default), read once.
private let bloomEmojiTable: (starts: [UInt32], ends: [UInt32], kinds: [UInt8]) = {
  var starts: [UInt32] = []
  var ends: [UInt32] = []
  var kinds: [UInt8] = []
  var at: Int32 = 0
  var i = 0
  while i + 1 < bloomEmojiRanges.count {
    let length = bloomEmojiRanges[i + 1]
    at += bloomEmojiRanges[i]
    starts.append(UInt32(at))
    at += abs(length)
    ends.append(UInt32(at))
    kinds.append(length > 0 ? 2 : 1)
    i += 2
  }
  return (starts, ends, kinds)
}()

/// 0: no emoji, 1: an emoji that is text by default, 2: one that is an emoji by default.
private func bloomEmojiKind(_ cp: UInt32) -> Int {
  if cp < 0x80 { return cp == 0x23 || cp == 0x2A || (0x30...0x39).contains(cp) ? 1 : 0 }
  let table = bloomEmojiTable
  var lo = 0
  var hi = table.starts.count - 1
  while lo <= hi {
    let mid = (lo + hi) >> 1
    if cp < table.starts[mid] {
      hi = mid - 1
    } else if cp >= table.ends[mid] {
      lo = mid + 1
    } else {
      return Int(table.kinds[mid])
    }
  }
  return 0
}

/// UTF-16 units allowed per emoji before a text is not read at all (the longest emoji is 15).
private let bloomUnitsPerEmoji = 24

func bloomEmojiOnlyCount(_ s: String, _ max: Int) -> Int {
  if max <= 0 || s.isEmpty || s.utf16.count > max * bloomUnitsPerEmoji { return 0 }
  var count = 0
  var open = false
  var shown = false
  var pictographic = false
  var keycap = false
  var indicator = false
  var joining = false
  for scalar in s.unicodeScalars {
    let cp = scalar.value
    if bloomIsJSSpace(cp) {
      if open && !shown { return 0 }
      open = false
      joining = false
      continue
    }
    if cp == 0xFE0E { return 0 }
    let tone = (0x1F3FB...0x1F3FF).contains(cp)
    let regional = (0x1F1E6...0x1F1FF).contains(cp)
    if cp == 0x200D || cp == 0xFE0F || cp == 0x20E3 || (0xE0020...0xE007F).contains(cp) || (tone && open) {
      if !open || (cp == 0x20E3 && !keycap) || (tone && !pictographic) { return 0 }
      if cp == 0x20E3 || tone || (cp == 0xFE0F && pictographic) { shown = true }
      joining = cp == 0x200D && pictographic
      continue
    }
    if regional && open && indicator {
      indicator = false
      shown = true
      continue
    }
    let kind = bloomEmojiKind(cp)
    if kind == 0 { return 0 }
    let base = cp < 0x80
    if joining && !regional && !base {
      joining = false
      shown = true
      continue
    }
    if open && !shown { return 0 }
    count += 1
    if count > max { return 0 }
    open = true
    shown = kind == 2 && !regional
    pictographic = !regional && !base && !tone
    keycap = base
    indicator = regional
    joining = false
  }
  return open && !shown ? 0 : count
}
