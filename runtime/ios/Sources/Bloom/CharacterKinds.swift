// Bloom (core): Core.bloom's `isLetter`, `isNumber`, `isWhitespace`, `isUppercase`, `isLowercase` and `isPunctuation` on a
// `String` (Bloom's `Character` is a `String`), ported from Android's `CharacterKinds.kt` (`isOne`): a string whose first scalar
// has the property, followed only by marks (`\p{L}\p{M}*`, …); JS's `\s` spelt out; punctuation and whitespace are one scalar.
import Foundation

extension String {
  /// Whether it is one letter, of any script (`\p{L}\p{M}*`).
  public var isLetter: Bool { bloomIsOne(self, .letter) }

  /// Whether it is one digit or other number character (`\p{N}\p{M}*`).
  public var isNumber: Bool { bloomIsOne(self, .number) }

  /// Whether it is whitespace (JS's `\s`): a space, a tab, a line break.
  public var isWhitespace: Bool { bloomIsOne(self, .whitespace) }

  /// Whether it is an uppercase letter (`\p{Lu}\p{M}*`).
  public var isUppercase: Bool { bloomIsOne(self, .uppercase) }

  /// Whether it is a lowercase letter (`\p{Ll}\p{M}*`).
  public var isLowercase: Bool { bloomIsOne(self, .lowercase) }

  /// Whether it is punctuation (`\p{P}`, one scalar).
  public var isPunctuation: Bool { bloomIsOne(self, .punctuation) }
}

enum BloomCharacterKind {
  case letter, number, whitespace, uppercase, lowercase, punctuation
}

/// Whether `s` is one character of `kind`, as Android's `isOne` reads it.
func bloomIsOne(_ s: String, _ kind: BloomCharacterKind) -> Bool {
  let scalars = Array(s.unicodeScalars)
  guard let first = scalars.first else { return false }
  let category = first.properties.generalCategory
  let rest = scalars.dropFirst()
  let marks = rest.allSatisfy { scalar in
    switch scalar.properties.generalCategory {
    case .nonspacingMark, .spacingMark, .enclosingMark: return true
    default: return false
    }
  }
  switch kind {
  case .letter:
    switch category {
    case .uppercaseLetter, .lowercaseLetter, .titlecaseLetter, .modifierLetter, .otherLetter: return marks
    default: return false
    }
  case .number:
    switch category {
    case .decimalNumber, .letterNumber, .otherNumber: return marks
    default: return false
    }
  case .uppercase:
    return category == .uppercaseLetter && marks
  case .lowercase:
    return category == .lowercaseLetter && marks
  case .whitespace:
    return rest.isEmpty && bloomIsJSSpace(first.value)
  case .punctuation:
    guard rest.isEmpty else { return false }
    switch category {
    case .connectorPunctuation, .dashPunctuation, .openPunctuation, .closePunctuation, .initialPunctuation, .finalPunctuation,
      .otherPunctuation:
      return true
    default: return false
    }
  }
}

/// JS's `\s`: the whitespace and line terminators ECMAScript names.
func bloomIsJSSpace(_ cp: UInt32) -> Bool {
  switch cp {
  case 0x09, 0x0A, 0x0B, 0x0C, 0x0D, 0x20, 0xA0, 0x1680, 0x2028, 0x2029, 0x202F, 0x205F, 0x3000, 0xFEFF: return true
  default: return (0x2000...0x200A).contains(cp)
  }
}
