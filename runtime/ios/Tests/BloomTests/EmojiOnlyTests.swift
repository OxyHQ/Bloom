import Foundation
import Testing
@testable import Bloom

/// `String.onlyEmojiCount(max:)` (EmojiOnly.swift) against the corpus every platform reads (`compiler/conformance/emoji-only/cases.txt`).
@Suite struct EmojiOnlyTests {
  static let corpus = URL(fileURLWithPath: #filePath)
    .deletingLastPathComponent().appendingPathComponent("../../../../compiler/conformance/emoji-only/cases.txt").standardized

  @Test func corpus() throws {
    let lines = try String(contentsOf: Self.corpus, encoding: .utf8)
      .split(separator: "\n", omittingEmptySubsequences: true)
      .filter { !$0.hasPrefix("#") && !$0.allSatisfy(\.isWhitespace) }
    #expect(lines.count > 80)
    for line in lines {
      let parts = line.split(separator: "|", omittingEmptySubsequences: false).map { $0.trimmingCharacters(in: .whitespaces) }
      var text = String.UnicodeScalarView()
      for hex in parts[2].split(separator: " ") { text.append(Unicode.Scalar(UInt32(hex, radix: 16)!)!) }
      #expect(String(text).onlyEmojiCount(max: Int(parts[0])!) == Int(parts[1])!, "\(parts[3])")
    }
  }
}
