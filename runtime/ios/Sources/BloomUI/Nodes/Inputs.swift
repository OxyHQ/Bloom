// `SecureField`, `InputOtp`, `PhoneInput` and `DatePicker`: Bloom's text inputs beyond the plain `TextField`, ported from the Kotlin
// runtime (Inputs.kt, PhoneInput.kt, DatePicker.kt) on the field look `TextField` draws (the input fill, 12 round or a capsule,
// 12 in, at least 36 tall, body text).
#if canImport(SwiftUI)
import SwiftUI
import Bloom
#if canImport(UIKit)
import UIKit
#endif

// ---- shared field look --------------------------------------------------------------------

/// The field shell's numbers (`TextField.swift`, `TEXT_FIELD_GEOMETRY`).
enum BloomInputMetrics {
  static let paddingX = 12.0
  static let radius = 12.0

  @MainActor static func height(_ size: Tokens.ControlSize, adaptive: Bool) -> CGFloat {
    // A field at the default size uses the md control, while button groups
    // promote md to the regular touch size.
    let button = size == .md ? Tokens.ButtonSize.md : BloomButtonGroupMetrics.buttonSize(size)
    let height = Button<EmptyView>.metrics(for: button).height
    #if canImport(UIKit)
    if adaptive { return max(height, Button<EmptyView>.metrics(for: .regular).height) }
    #endif
    return height
  }
}

/// The shell every text input here sits in: the input fill (the error's subtle fill when invalid), a capsule for `.shape(.pill)`,
/// else 12 round; a disabled one fades to half and takes no input.
struct BloomFieldShell: ViewModifier {
  let shape: Tokens.FieldShape
  let invalid: Bool
  let disabled: Bool
  let size: Tokens.ControlSize?
  @Environment(\.bloomPalette) private var palette
  @Environment(\.bloomControlSize) private var inheritedSize
  @Environment(\.adaptiveControls) private var adaptive
  @Environment(\.bloomFieldError) private var fieldError

  func body(content: Content) -> some View {
    content
      .padding(.horizontal, CGFloat(BloomInputMetrics.paddingX))
      .frame(minHeight: BloomInputMetrics.height(size ?? inheritedSize, adaptive: adaptive))
      .background(
        palette.color(BloomColor(invalid || fieldError != nil ? .errorSubtle : .input)),
        in: shape == .pill ? AnyShape(Capsule()) : AnyShape(RoundedRectangle(cornerRadius: CGFloat(BloomInputMetrics.radius), style: .circular))
      )
      .opacity(disabled ? 0.5 : 1)
      .disabled(disabled)
  }
}

/// A text the field may hold: `maxLength` characters at most.
enum BloomInputText {
  static func limited(_ text: String, to maxLength: Int?) -> String {
    guard let maxLength, maxLength >= 0 else { return text }
    return String(text.prefix(maxLength))
  }
}

#if canImport(UIKit)
/// `.contentType(…)` as UIKit's autofill hint.
private func bloomTextContentType(_ type: Tokens.ContentType?) -> UITextContentType? {
  switch type {
  case .none, .some(.off): nil
  case .email: .emailAddress
  case .username: .username
  case .password, .currentPassword: .password
  case .newPassword: .newPassword
  case .oneTimeCode: .oneTimeCode
  case .name: .name
  case .givenName: .givenName
  case .familyName: .familyName
  case .tel: .telephoneNumber
  case .postalCode: .postalCode
  case .streetAddress: .fullStreetAddress
  case .url: .URL
  }
}
#endif

func bloomSubmitLabel(_ label: Tokens.SubmitLabel?) -> SubmitLabel {
  switch label {
  case .go: .go
  case .next: .next
  case .search: .search
  case .send: .send
  default: .done
  }
}

// ---- SecureField --------------------------------------------------------------------------

/// `SecureField($text, "Password")`: a `TextField` whose text is hidden, on the same shell; `.revealable()` adds the eye that shows it.
public struct SecureField: View {
  @Binding var text: String
  let placeholder: String
  private var prompt: String?
  private var fieldShape: Tokens.FieldShape = .rounded
  private var fieldSize: Tokens.ControlSize?
  private var floating = false
  private var canReveal = false
  private var isDisabled = false
  private var isInvalid = false
  private var capitalization: Tokens.Autocapitalize?
  private var correction: Bool?
  private var content: Tokens.ContentType?
  private var submit: Tokens.SubmitLabel?
  private var onSubmitAction: (@MainActor () -> Void)?
  private var focusOnAppear = false
  private var limit: Int?
  /// `.font(…)`, `.textAlign(…)`: the words typed, as `TextField`'s.
  private var type = BloomInk()
  private var alignment: Tokens.TextAlign?
  @State private var revealed = false
  @FocusState private var focused: Bool
  @Environment(\.bloomPalette) private var palette

  public init(_ text: Binding<String>, _ placeholder: String = "") {
    self._text = text
    self.placeholder = placeholder
  }

  public var body: some View {
    let limit = self.limit
    let bound = Binding(get: { text }, set: { text = BloomInputText.limited($0, to: limit) })
    let label = prompt ?? placeholder
    let shown = floating ? SwiftUI.Text(verbatim: "") : nil
    SwiftUI.HStack(spacing: 8) {
      Group {
        if revealed {
          SwiftUI.TextField(label, text: bound, prompt: shown)
        } else {
          SwiftUI.SecureField(label, text: bound, prompt: shown)
        }
      }
      .font(type.fieldStyle.font)
      .multilineTextAlignment(alignment?.lines ?? .leading)
      .foregroundStyle(palette.color(.foreground))
      .focused($focused)
      .submitLabel(bloomSubmitLabel(submit))
      .onSubmit { onSubmitAction?() }
      .modifier(BloomSecureTraits(capitalization: capitalization, correction: correction, content: content))
      .modifier(FloatingFieldLabel(label: label, on: floating, floated: focused || !text.isEmpty))
      if canReveal {
        Button(Icon(revealed ? .eyeOff : .eye))
          .style(.plain)
          .tint(.neutral)
          .size(.compact)
          .iconOnly()
          .bloomLabel(String.common(revealed ? .hidePassword : .showPassword))
          .bloomOnPress { revealed.toggle() }
      }
    }
    .modifier(BloomFieldShell(shape: fieldShape, invalid: isInvalid, disabled: isDisabled, size: fieldSize))
    .onAppear { if focusOnAppear { focused = true } }
  }

  public func placeholder(_ value: String) -> Self { var f = self; f.prompt = value; return f }
  public func bloomFont(_ value: Tokens.Font) -> Self { var f = self; f.type.setFont(value); return f }
  public func bloomFont(_ points: Double) -> Self { var f = self; f.type.pointSize = points; return f }
  public func textAlign(_ value: Tokens.TextAlign) -> Self { var f = self; f.alignment = value; return f }
  public func shape(_ value: Tokens.FieldShape) -> Self { var f = self; f.fieldShape = value; return f }
  public func floatingLabel(_ value: Bool = true) -> Self { var f = self; f.floating = value; return f }
  public func revealable(_ value: Bool = true) -> Self { var f = self; f.canReveal = value; return f }
  public func bloomDisabled(_ value: Bool = true) -> Self { var f = self; f.isDisabled = value; return f }
  public func invalid(_ value: Bool = true) -> Self { var f = self; f.isInvalid = value; return f }
  public func autocapitalize(_ value: Tokens.Autocapitalize) -> Self { var f = self; f.capitalization = value; return f }
  public func autocorrect(_ value: Bool) -> Self { var f = self; f.correction = value; return f }
  public func contentType(_ value: Tokens.ContentType) -> Self { var f = self; f.content = value; return f }
  public func submitLabel(_ value: Tokens.SubmitLabel) -> Self { var f = self; f.submit = value; return f }
  public func onSubmit(_ action: @escaping @MainActor () -> Void) -> Self { var f = self; f.onSubmitAction = action; return f }
  public func autoFocus(_ value: Bool = true) -> Self { var f = self; f.focusOnAppear = value; return f }
  public func maxLength(_ value: Int) -> Self { var f = self; f.limit = value; return f }
  public func maxLength(_ value: Double) -> Self { maxLength(Int(value)) }
  public func size(_ value: Tokens.ControlSize) -> Self { var f = self; f.fieldSize = value; return f }
}

/// The keyboard's capitalisation, its suggestions and the autofill hint.
struct BloomSecureTraits: ViewModifier {
  let capitalization: Tokens.Autocapitalize?
  let correction: Bool?
  let content: Tokens.ContentType?

  func body(content view: Content) -> some View {
    #if os(iOS)
    let capitalized: TextInputAutocapitalization? = switch capitalization {
    case .some(.none): .never
    case .sentences: .sentences
    case .words: .words
    case .characters: .characters
    case nil: nil
    }
    view
      .textInputAutocapitalization(capitalized)
      .autocorrectionDisabled(correction.map { !$0 } ?? false)
      .textContentType(bloomTextContentType(content))
    #else
    view.autocorrectionDisabled(correction.map { !$0 } ?? false)
    #endif
  }
}

// ---- InputOtp -----------------------------------------------------------------------------

/// The one-time code's numbers and its cleaning (`cleanOtp`).
public enum BloomOtp {
  public static let box = 48.0
  public static let gap = 8.0
  /// Between two groups of `.groupSize()`: the row's 8 and 12 more.
  public static let groupGap = 20.0

  /// The characters kept: digits, or letters and digits upper-cased; `length` of them at most.
  public static func clean(_ raw: String, characters: Tokens.OtpCharacters, length: Int) -> String {
    let kept: String
    if characters == .alphanumeric {
      kept = String(raw.filter { $0.isASCII && ($0.isLetter || $0.isNumber) }).uppercased()
    } else {
      kept = String(raw.filter { $0.isASCII && $0.isNumber })
    }
    return String(kept.prefix(max(length, 1)))
  }

  /// The space before box `index`.
  public static func gapBefore(_ index: Int, groupSize: Int?) -> Double {
    if index == 0 { return 0 }
    if let groupSize, groupSize > 0, index % groupSize == 0 { return groupGap }
    return gap
  }
}

/// `InputOtp($code)`: `length` boxes of 48 with 8 between them (20 between groups of `.groupSize()`), each the surface with a 1 pt
/// outline (the error's on its subtle fill when invalid) and the primary ring around the box being typed into, the characters in the
/// mono face at `title-3` medium. It is one platform input under the boxes, so a paste and the SMS code autofill fill every box at once;
/// `.onComplete` runs when the last box is filled.
public struct InputOtp: View {
  @Binding var code: String
  private var length = 6
  private var characters: Tokens.OtpCharacters = .numeric
  private var complete: (@MainActor (String) -> Void)?
  private var isInvalid = false
  private var isDisabled = false
  private var groupSize: Int?
  private var focusOnAppear = false
  @FocusState private var focused: Bool
  @Environment(\.bloomPalette) private var palette

  public init(_ code: Binding<String>) { self._code = code }

  public var body: some View {
    let n = max(length, 1)
    let value = BloomOtp.clean(code, characters: characters, length: n)
    let active = min(value.count, n - 1)
    let chars = Array(value)
    let shape = RoundedRectangle(cornerRadius: CGFloat(BloomInputMetrics.radius), style: .circular)
    let ink = BloomColor(isDisabled ? .textTertiary : isInvalid ? .errorText : .foreground)
    let (characters, complete) = (self.characters, self.complete)
    let input = Binding(get: { value }, set: { next in
      let cleaned = BloomOtp.clean(next, characters: characters, length: n)
      guard cleaned != value else { return }
      code = cleaned
      if cleaned.count == n { complete?(cleaned) }
    })
    SwiftUI.HStack(spacing: 0) {
      ForEach(0..<n, id: \.self) { i in
        let gap = BloomOtp.gapBefore(i, groupSize: groupSize)
        if gap > 0 { SwiftUI.Color.clear.frame(width: CGFloat(gap), height: 1) }
        let ringed = focused && !isDisabled && i == active
        Text(i < chars.count ? String(chars[i]) : "")
          .bloomFont(.title3)
          .bloomWeight(.medium)
          .bloomForeground(ink)
          .monospacedDigit()
          .frame(maxWidth: CGFloat(BloomOtp.box), minHeight: CGFloat(BloomOtp.box), maxHeight: CGFloat(BloomOtp.box))
          .background(palette.color(BloomColor(isInvalid ? .errorSubtle : .surface)), in: shape)
          .overlay { shape.strokeBorder(palette.color(BloomColor(isInvalid ? .errorText : .input)), lineWidth: 1) }
          .overlay { if ringed { shape.inset(by: -2).strokeBorder(palette.color(BloomColor(.primary)), lineWidth: 2) } }
      }
    }
    .background {
      // The platform's input, invisible under the boxes: it holds the caret, the keyboard and the autofill.
      SwiftUI.TextField("", text: input)
        .focused($focused)
        .opacity(0.02)
        .modifier(BloomOtpKeyboard(characters: characters))
        .accessibilityLabel("One-time code")
    }
    .contentShape(Rectangle())
    .onTapGesture { if !isDisabled { focused = true } }
    .disabled(isDisabled)
    .onAppear { if focusOnAppear { focused = true } }
  }

  public func length(_ value: Int) -> Self { var o = self; o.length = value; return o }
  public func characters(_ value: Tokens.OtpCharacters) -> Self { var o = self; o.characters = value; return o }
  public func onComplete(_ action: @escaping @MainActor (String) -> Void) -> Self { var o = self; o.complete = action; return o }
  public func invalid(_ value: Bool = true) -> Self { var o = self; o.isInvalid = value; return o }
  public func bloomDisabled(_ value: Bool = true) -> Self { var o = self; o.isDisabled = value; return o }
  public func groupSize(_ value: Int) -> Self { var o = self; o.groupSize = value; return o }
  public func autoFocus(_ value: Bool = true) -> Self { var o = self; o.focusOnAppear = value; return o }
}

private struct BloomOtpKeyboard: ViewModifier {
  let characters: Tokens.OtpCharacters
  func body(content: Content) -> some View {
    #if os(iOS)
    content
      .keyboardType(characters == .alphanumeric ? .asciiCapable : .numberPad)
      .textInputAutocapitalization(characters == .alphanumeric ? .characters : .never)
      .autocorrectionDisabled(true)
      .textContentType(.oneTimeCode)
    #else
    content.autocorrectionDisabled(true)
    #endif
  }
}

// ---- PhoneInput ---------------------------------------------------------------------------

/// A country of the phone field's list: ISO 3166-1 alpha-2 (`US`), its English name, its first calling code without `+` (`1`).
public struct PhoneCountry: Sendable, Hashable, BloomOptions {
  public var iso2: String = ""
  public var name: String = ""
  public var dial: String = ""
  public init() {}
  public init(iso2: String, name: String, dial: String) { self.iso2 = iso2; self.name = name; self.dial = dial }

  /// The country's flag as its regional-indicator pair (`🇺🇸`); none for a code that is not two letters.
  public var flag: String {
    let letters = iso2.uppercased().unicodeScalars
    guard letters.count == 2, letters.allSatisfy({ $0.value >= 65 && $0.value <= 90 }) else { return "" }
    return String(String.UnicodeScalarView(letters.compactMap { Unicode.Scalar(0x1F1E6 + $0.value - 65) }))
  }

  /// Every country the field offers (the web runtime's `COUNTRIES_JSON`, `country-data.ts`), by English name.
  public static let all: [PhoneCountry] = {
    guard let rows = try? JSONDecoder().decode([[String]].self, from: Data(bloomPhoneCountriesJSON.utf8)) else { return [] }
    return rows.compactMap { $0.count == 3 ? PhoneCountry(iso2: $0[0], name: $0[1], dial: $0[2]) : nil }
  }()
}

/// `.labels({ phoneNumber:, countryCode:, required: })`: the field's names in the app's own words.
public struct PhoneInputLabels: Sendable, BloomOptions {
  public var phoneNumber: String?
  public var countryCode: String?
  public var required: String?
  public init() {}
}

/// `PhoneInput($number, "Phone")`: the title above (the error's asterisk with `.required()`, a 16 info glyph with `.showsInfo()`,
/// 2 apart, 4 above the field), the number in the text field's shell (the phone keyboard and autofill) with the country select in
/// its leading slot, and `.description()` 4 under it (the error's when invalid). The select is the flag and `+dial` 8 apart, 6 before
/// the chevron, on the surface fill with the border, 8 round; it opens the list in Bloom's sheet, each row the flag, the name and the
/// calling code, the chosen one on the muted fill. The binding holds the number without the calling code; `.country($iso)` the ISO
/// code (`US` until one is chosen).
public struct PhoneInput: View {
  @Binding var number: String
  let title: String?
  private var country: Binding<String>?
  private var countries: [PhoneCountry]?
  private var prompt: String?
  private var detail: String?
  private var isRequired = false
  private var info = false
  private var isInvalid = false
  private var isDisabled = false
  private var trailing: Glyph?
  private var fieldSize: Tokens.ControlSize?
  private var words = PhoneInputLabels()
  @State private var ownCountry = "US"
  @State private var choosing = false
  @Environment(\.bloomPalette) private var palette

  public init(_ number: Binding<String>, _ title: String? = nil) {
    self._number = number
    self.title = title
  }

  public var body: some View {
    let list = countries ?? PhoneCountry.all
    let iso = BloomPhone.normalized(country?.wrappedValue ?? ownCountry)
    let current = list.first { $0.iso2 == iso }
    let countryName = words.countryCode ?? "Country code"
    SwiftUI.VStack(alignment: .leading, spacing: 4) {
      if let title, !title.isEmpty {
        SwiftUI.HStack(spacing: 2) {
          Text(title).bloomFont(.body).bloomWeight(.medium).bloomForeground(BloomColor(.foreground))
          if isRequired {
            Text("*").bloomFont(.body).bloomWeight(.medium).bloomForeground(BloomColor(.errorText))
              .accessibilityLabel(words.required ?? "required")
          }
          if info { Icon(.informationFill).size(.sm).bloomForeground(BloomColor(.muted)).accessibilityHidden(true) }
        }
      }
      SwiftUI.HStack(spacing: 8) {
        SwiftUI.HStack(spacing: 6) {
          SwiftUI.HStack(spacing: 8) {
            if let current {
              SwiftUI.Text(verbatim: current.flag).font(.system(size: 12))
              Text("+\(current.dial)").bloomFont(.body).bloomWeight(.medium).bloomForeground(BloomColor(.muted))
            }
          }
          Icon(.arrowDownS).size(18).bloomForeground(BloomColor(.muted))
        }
        .padding(.horizontal, 6)
        .padding(.vertical, 4)
        .background(palette.color(BloomColor(.surfaceFill)), in: RoundedRectangle(cornerRadius: 8))
        .overlay { RoundedRectangle(cornerRadius: 8).strokeBorder(palette.color(BloomColor(.border)), lineWidth: 1) }
        .bloomOnPress { if !isDisabled { choosing = true } }
        .accessibilityLabel(countryName)
        SwiftUI.TextField(title?.isEmpty == false ? title! : (words.phoneNumber ?? "Phone number"), text: $number, prompt: prompt.map { SwiftUI.Text(verbatim: $0) } ?? SwiftUI.Text(verbatim: ""))
          .font(BloomTextStyle.step(.body).font)
          .foregroundStyle(palette.color(.foreground))
          .modifier(BloomPhoneKeyboard())
        if let trailing { Icon(trailing).size(.md).bloomForeground(BloomColor(.muted)) }
      }
      .modifier(BloomFieldShell(shape: .rounded, invalid: isInvalid, disabled: isDisabled, size: fieldSize))
      if let detail, !detail.isEmpty {
        Text(detail)
          .bloomFont(.caption1)
          .bloomWeight(.medium)
          .bloomForeground(BloomColor(isInvalid ? .errorText : .textTertiary))
          .padding(.top, 1)
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .bloomDetachedSheet(isPresented: $choosing, label: countryName) {
      SwiftUI.ScrollView {
        SwiftUI.LazyVStack(spacing: 2) {
          ForEach(list, id: \.iso2) { c in
            BloomPhoneCountryRow(country: c, chosen: c.iso2 == iso) {
              if let country { country.wrappedValue = c.iso2 } else { ownCountry = c.iso2 }
              choosing = false
            }
          }
        }
      }
      .frame(maxHeight: 480)
    }
  }

  public func country(_ binding: Binding<String>) -> Self { var p = self; p.country = binding; return p }
  public func countries(_ list: [PhoneCountry]) -> Self { var p = self; p.countries = list; return p }
  public func placeholder(_ text: String) -> Self { var p = self; p.prompt = text; return p }
  public func description(_ text: String) -> Self { var p = self; p.detail = text; return p }
  public func required(_ value: Bool = true) -> Self { var p = self; p.isRequired = value; return p }
  public func showsInfo(_ value: Bool = true) -> Self { var p = self; p.info = value; return p }
  public func invalid(_ value: Bool = true) -> Self { var p = self; p.isInvalid = value; return p }
  public func bloomDisabled(_ value: Bool = true) -> Self { var p = self; p.isDisabled = value; return p }
  public func trailingIcon(_ glyph: Glyph) -> Self { var p = self; p.trailing = glyph; return p }
  public func labels(_ value: PhoneInputLabels) -> Self { var p = self; p.words = value; return p }
  public func size(_ value: Tokens.ControlSize) -> Self { var f = self; f.fieldSize = value; return f }
}

/// The phone field's pure parts.
public enum BloomPhone {
  /// The chosen code as the list keys it: upper-cased, `US` when empty.
  public static func normalized(_ iso: String) -> String {
    let code = iso.trimmingCharacters(in: .whitespaces).uppercased()
    return code.isEmpty ? "US" : code
  }
}

/// One row of the country list: 44 tall, 8 by 4 in, 10 round, the flag, the name and `+dial`; the chosen one on the muted fill.
private struct BloomPhoneCountryRow: View {
  let country: PhoneCountry
  let chosen: Bool
  let choose: @MainActor () -> Void
  @Environment(\.bloomPalette) private var palette

  var body: some View {
    SwiftUI.HStack(spacing: 8) {
      SwiftUI.Text(verbatim: country.flag).font(.system(size: 12))
      Text(country.name).lines(1).bloomFont(.body).bloomForeground(BloomColor(.foreground))
        .frame(maxWidth: .infinity, alignment: .leading)
      Text("+\(country.dial)").bloomFont(.body).bloomWeight(.medium).bloomForeground(BloomColor(.muted))
    }
    .padding(.horizontal, 8)
    .padding(.vertical, 4)
    .frame(minHeight: 44)
    .background { if chosen { RoundedRectangle(cornerRadius: 10).fill(palette.color(BloomColor(.mutedFill))) } }
    .contentShape(Rectangle())
    .bloomOnPress(choose)
    .accessibilityElement(children: .combine)
    .accessibilityAddTraits(chosen ? [.isSelected] : [])
  }
}

private struct BloomPhoneKeyboard: ViewModifier {
  func body(content: Content) -> some View {
    #if os(iOS)
    content.keyboardType(.phonePad).textContentType(.telephoneNumber)
    #else
    content
    #endif
  }
}

// ---- DatePicker ---------------------------------------------------------------------------

/// `.labels({ … })`: the footer's and the month chevrons' words in the app's own.
public struct DatePickerLabels: Sendable, BloomOptions {
  public var cancel: String?
  public var apply: String?
  public var previousMonth: String?
  public var nextMonth: String?
  public init() {}
}

/// The picker's words in one Bloom language (`DATE_PICKER_MESSAGES`), and its date maths (`calendar-grid.ts`).
public enum BloomDatePicker {
  public struct Messages: Sendable, Equatable {
    public let cancel, apply, previousMonth, nextMonth, placeholder, label: String
  }

  static let messages: [String: Messages] = [
    "en": Messages(cancel: "Cancel", apply: "Apply", previousMonth: "Previous month", nextMonth: "Next month", placeholder: "Select date", label: "Date"),
    "ar": Messages(cancel: "إلغاء", apply: "تطبيق", previousMonth: "الشهر السابق", nextMonth: "الشهر التالي", placeholder: "اختر تاريخًا", label: "التاريخ"),
    "bn": Messages(cancel: "বাতিল", apply: "প্রয়োগ করুন", previousMonth: "আগের মাস", nextMonth: "পরের মাস", placeholder: "তারিখ বেছে নিন", label: "তারিখ"),
    "ca": Messages(cancel: "Cancel·la", apply: "Aplica", previousMonth: "Mes anterior", nextMonth: "Mes següent", placeholder: "Selecciona una data", label: "Data"),
    "de": Messages(cancel: "Abbrechen", apply: "Übernehmen", previousMonth: "Vorheriger Monat", nextMonth: "Nächster Monat", placeholder: "Datum auswählen", label: "Datum"),
    "es": Messages(cancel: "Cancelar", apply: "Aplicar", previousMonth: "Mes anterior", nextMonth: "Mes siguiente", placeholder: "Seleccionar fecha", label: "Fecha"),
    "fr": Messages(cancel: "Annuler", apply: "Appliquer", previousMonth: "Mois précédent", nextMonth: "Mois suivant", placeholder: "Sélectionner une date", label: "Date"),
    "hi": Messages(cancel: "रद्द करें", apply: "लागू करें", previousMonth: "पिछला महीना", nextMonth: "अगला महीना", placeholder: "तारीख़ चुनें", label: "तारीख़"),
    "id": Messages(cancel: "Batal", apply: "Terapkan", previousMonth: "Bulan sebelumnya", nextMonth: "Bulan berikutnya", placeholder: "Pilih tanggal", label: "Tanggal"),
    "it": Messages(cancel: "Annulla", apply: "Applica", previousMonth: "Mese precedente", nextMonth: "Mese successivo", placeholder: "Seleziona una data", label: "Data"),
    "ja": Messages(cancel: "キャンセル", apply: "適用", previousMonth: "前の月", nextMonth: "次の月", placeholder: "日付を選択", label: "日付"),
    "pt": Messages(cancel: "Cancelar", apply: "Aplicar", previousMonth: "Mês anterior", nextMonth: "Próximo mês", placeholder: "Selecionar data", label: "Data"),
    "ru": Messages(cancel: "Отмена", apply: "Применить", previousMonth: "Предыдущий месяц", nextMonth: "Следующий месяц", placeholder: "Выберите дату", label: "Дата"),
    "tr": Messages(cancel: "İptal", apply: "Uygula", previousMonth: "Önceki ay", nextMonth: "Sonraki ay", placeholder: "Tarih seçin", label: "Tarih"),
    "zh": Messages(cancel: "取消", apply: "应用", previousMonth: "上个月", nextMonth: "下个月", placeholder: "选择日期", label: "日期"),
  ]

  /// A locale's words, by its language subtag; English otherwise.
  public static func messages(for locale: String) -> Messages {
    let language = locale.split(whereSeparator: { $0 == "-" || $0 == "_" }).first.map { $0.lowercased() } ?? ""
    return messages[language] ?? messages["en"]!
  }

  static var calendar: Calendar {
    var c = Calendar(identifier: .gregorian)
    c.timeZone = .current
    return c
  }

  /// `buildMonthGrid`: week rows of seven, as many as the month needs; `nil` outside it. `weekStart` 0 is Sunday.
  public static func monthGrid(_ month: Date, weekStart: Int) -> [[Date?]] {
    let cal = calendar
    guard let first = cal.date(from: cal.dateComponents([.year, .month], from: month)),
          let days = cal.range(of: .day, in: .month, for: first)?.count else { return [] }
    let weekday = cal.component(.weekday, from: first) - 1
    let leading = (weekday - weekStart + 7) % 7
    let rows = (leading + days + 6) / 7
    return (0..<rows).map { row in
      (0..<7).map { column in
        let index = row * 7 + column - leading
        return index >= 0 && index < days ? cal.date(byAdding: .day, value: index, to: first) : nil
      }
    }
  }

  /// `formatChipDate`: `DD/MM/YYYY`.
  public static func chip(_ day: Date) -> String {
    let c = calendar.dateComponents([.year, .month, .day], from: day)
    return String(format: "%02d/%02d/%d", c.day ?? 0, c.month ?? 0, c.year ?? 0)
  }

  /// `isDateDisabled`: before `min`'s day, after `max`'s, or rejected by `unavailable`.
  public static func isDisabled(_ day: Date, min: Date?, max: Date?, unavailable: ((Date) -> Bool)?) -> Bool {
    let cal = calendar
    let start = cal.startOfDay(for: day)
    if let min, start < cal.startOfDay(for: min) { return true }
    if let max, start > cal.startOfDay(for: max) { return true }
    return unavailable?(start) ?? false
  }

  static func format(_ day: Date, locale: String, _ template: String) -> String {
    let f = DateFormatter()
    f.calendar = calendar
    f.locale = Locale(identifier: locale.isEmpty ? Locale.current.identifier : locale)
    f.setLocalizedDateFormatFromTemplate(template)
    return f.string(from: day)
  }
}

/// `DatePicker($day)`: a trigger (the card's pill, 38 tall, a 20 calendar glyph and the day, `Sep 16, 2026`, or the placeholder) that
/// opens one month in Bloom's sheet and a footer: the pending day as `DD/MM/YYYY`, then Cancel and Apply (Bloom Buttons). The choice
/// is pending until Apply: pressing a day only moves it, Cancel (or dismissing the sheet) drops it, and every open starts again from
/// the bound day. `.bounds(min, max)` and `.unavailable { … }` decide which days can be chosen; `.presented($open)` is the sheet's
/// open state, both ways.
public struct DatePicker: View {
  @Binding var selection: Date?
  private var minDate: Date?
  private var maxDate: Date?
  private var unavailable: ((Date) -> Bool)?
  private var weekStart = 0
  private var localeTag: String?
  private var prompt: String?
  private var isDisabled = false
  private var presented: Binding<Bool>?
  private var words = DatePickerLabels()
  @State private var ownOpen = false
  @State private var pending: Date?
  @State private var month = Date()
  @Environment(\.bloomPalette) private var palette

  public init(_ selection: Binding<Date?>) { self._selection = selection }

  public init(_ selection: Binding<Date>) {
    self._selection = Binding(get: { selection.wrappedValue }, set: { if let next = $0 { selection.wrappedValue = next } })
  }

  public var body: some View {
    let tag = localeTag ?? BloomLocale.current.identifier
    let messages = BloomDatePicker.messages(for: tag)
    let open = presented ?? $ownOpen
    let text = selection.map { BloomDatePicker.format($0, locale: tag, "yMMMd") } ?? (prompt ?? messages.placeholder)
    let fg = BloomColor(isDisabled ? .textTertiary : .foreground)
    SwiftUI.HStack(spacing: 2) {
      Icon(.calendar).size(.md).bloomForeground(fg)
      Text(text).lines(1).bloomFont(.body).bloomWeight(.medium).bloomForeground(fg).padding(.horizontal, 4)
    }
    .padding(.horizontal, 8)
    .frame(height: 38)
    .background(palette.color(BloomColor(isDisabled ? .surface : .card)), in: Capsule())
    .bloomPress(.flat, in: Capsule()) { if !isDisabled { open.wrappedValue = true } }
    .disabled(isDisabled)
    .accessibilityLabel("\(messages.label), \(text)")
    .onChange(of: open.wrappedValue) { _, isOpen in
      if isOpen {
        pending = selection
        month = selection ?? Date()
      }
    }
    .bloomDetachedSheet(isPresented: Binding(get: { open.wrappedValue && !isDisabled }, set: { open.wrappedValue = $0 }), maxWidth: 360, label: messages.label) {
      SwiftUI.VStack(spacing: 12) {
        BloomMonthPanel(
          month: $month, selected: pending, onPick: { pending = $0 }, minDate: minDate, maxDate: maxDate,
          unavailable: unavailable, weekStart: min(max(weekStart, 0), 6), locale: tag,
          previousLabel: words.previousMonth ?? messages.previousMonth, nextLabel: words.nextMonth ?? messages.nextMonth
        )
        SwiftUI.HStack(spacing: 10) {
          if let pending {
            Text(BloomDatePicker.chip(pending)).bloomFont(.body).bloomWeight(.medium)
              .padding(.horizontal, 10).frame(height: 36)
              .overlay { Capsule().strokeBorder(palette.color(BloomColor(.border)), lineWidth: 1) }
              .accessibilityLabel(messages.label)
          }
          SwiftUI.Spacer(minLength: 0)
          Button(words.cancel ?? messages.cancel).style(.subtle).tint(.neutral).size(.md)
            .bloomOnPress { pending = selection; open.wrappedValue = false }
          Button(words.apply ?? messages.apply).style(.solid).tint(.accent).size(.md)
            .bloomDisabled(pending == nil)
            .bloomOnPress { selection = pending; open.wrappedValue = false }
        }
        .padding(.horizontal, 16)
      }
    }
  }

  public func bounds(_ min: Date?, _ max: Date? = nil) -> Self { var d = self; d.minDate = min; d.maxDate = max; return d }
  public func unavailable(_ rule: @escaping (Date) -> Bool) -> Self { var d = self; d.unavailable = rule; return d }
  public func weekStart(_ value: Int) -> Self { var d = self; d.weekStart = value; return d }
  public func locale(_ value: String) -> Self { var d = self; d.localeTag = value; return d }
  public func placeholder(_ value: String) -> Self { var d = self; d.prompt = value; return d }
  public func bloomDisabled(_ value: Bool = true) -> Self { var d = self; d.isDisabled = value; return d }
  public func presented(_ binding: Binding<Bool>) -> Self { var d = self; d.presented = binding; return d }
  public func labels(_ value: DatePickerLabels) -> Self { var d = self; d.words = value; return d }
}

/// One month (`CalendarMonth`): the card (16 round, 15 in), the header (the chevrons either side of the centred 14/20 title), then 20
/// below, the weekday row (24 tall, two letters in the secondary text) and the days, 32 square, 8 round, 12 apart. The chosen day is on
/// the primary's subtle fill; a day out of bounds or unavailable is in the tertiary text and takes no press.
private struct BloomMonthPanel: View {
  @Binding var month: Date
  let selected: Date?
  let onPick: (Date) -> Void
  let minDate: Date?
  let maxDate: Date?
  let unavailable: ((Date) -> Bool)?
  let weekStart: Int
  let locale: String
  let previousLabel: String
  let nextLabel: String
  @Environment(\.bloomPalette) private var palette

  var body: some View {
    let cal = BloomDatePicker.calendar
    let grid = BloomDatePicker.monthGrid(month, weekStart: weekStart)
    let first = cal.date(from: cal.dateComponents([.year, .month], from: month)) ?? month
    let previous = cal.date(byAdding: .month, value: -1, to: first) ?? first
    let next = cal.date(byAdding: .month, value: 1, to: first) ?? first
    let previousEnd = cal.date(byAdding: .day, value: -1, to: first) ?? first
    let previousOff = minDate.map { cal.startOfDay(for: previousEnd) < cal.startOfDay(for: $0) } ?? false
    let nextOff = maxDate.map { next > cal.startOfDay(for: $0) } ?? false
    SwiftUI.VStack(spacing: 20) {
      SwiftUI.HStack {
        chevron(.arrowLeftS, previousLabel, off: previousOff) { month = previous }
        Text(BloomDatePicker.format(first, locale: locale, "yMMMM")).bloomFont(14).bloomLeading(20).bloomWeight(.medium)
          .frame(maxWidth: .infinity)
        chevron(.arrowRightS, nextLabel, off: nextOff) { month = next }
      }
      SwiftUI.VStack(spacing: 12) {
        SwiftUI.HStack(spacing: 12) {
          ForEach(0..<7, id: \.self) { column in
            let day = cal.date(byAdding: .day, value: (weekStart + column) % 7, to: Date(timeIntervalSince1970: 1_672_574_400)) ?? Date()
            Text(String(BloomDatePicker.format(day, locale: locale, "EEE").prefix(2)))
              .bloomFont(.caption1).bloomForeground(BloomColor(.muted))
              .frame(width: 32, height: 24)
          }
        }
        ForEach(grid.indices, id: \.self) { row in
          SwiftUI.HStack(spacing: 12) {
            ForEach(0..<7, id: \.self) { column in
              if let day = grid[row][column] { dayCell(day, cal: cal) } else { SwiftUI.Color.clear.frame(width: 32, height: 32) }
            }
          }
        }
      }
    }
    .padding(15)
    .background(palette.color(BloomColor(.card)), in: RoundedRectangle(cornerRadius: 16))
  }

  private func chevron(_ glyph: Glyph, _ label: String, off: Bool, _ go: @escaping @MainActor () -> Void) -> some View {
    Button(Icon(glyph).size(16)).style(.plain).tint(.neutral).size(.compact).iconOnly()
      .bloomDisabled(off).bloomLabel(label).bloomOnPress(go)
  }

  private func dayCell(_ day: Date, cal: Calendar) -> some View {
    let off = BloomDatePicker.isDisabled(day, min: minDate, max: maxDate, unavailable: unavailable)
    let chosen = selected.map { cal.isDate($0, inSameDayAs: day) } ?? false
    return Text("\(cal.component(.day, from: day))")
      .bloomFont(.body)
      .bloomWeight(chosen ? .medium : .regular)
      .bloomForeground(BloomColor(off ? .textTertiary : chosen ? .primaryText : .foreground))
      .frame(width: 32, height: 32)
      .background { if chosen { RoundedRectangle(cornerRadius: 8).fill(palette.color(BloomColor(.primarySubtle))) } }
      .bloomPress(.flat, in: RoundedRectangle(cornerRadius: 8)) { if !off { onPick(day) } }
      .disabled(off)
      .accessibilityLabel(BloomDatePicker.format(day, locale: locale, "EEEEyMMMMd"))
      .accessibilityAddTraits(chosen ? [.isSelected] : [])
  }
}

/// `COUNTRIES_JSON` of the web runtime (runtime/web/src/country-data.ts; MIT, see country-data.LICENSE.md): `[iso2, name, dial]`.
let bloomPhoneCountriesJSON = #"""
[["AF","Afghanistan","93"],["AX","Aland","358"],["AL","Albania","355"],["DZ","Algeria","213"],["AS","American Samoa","1684"],["AD","Andorra","376"],["AO","Angola","244"],["AI","Anguilla","1264"],["AQ","Antarctica","672"],["AG","Antigua and Barbuda","1268"],["AR","Argentina","54"],["AM","Armenia","374"],["AW","Aruba","297"],["AC","Ascension Island","247"],["AU","Australia","61"],["AT","Austria","43"],["AZ","Azerbaijan","994"],["BS","Bahamas","1242"],["BH","Bahrain","973"],["BD","Bangladesh","880"],["BB","Barbados","1246"],["BY","Belarus","375"],["BE","Belgium","32"],["BZ","Belize","501"],["BJ","Benin","229"],["BM","Bermuda","1441"],["BT","Bhutan","975"],["BO","Bolivia","591"],["BQ","Bonaire","5997"],["BA","Bosnia and Herzegovina","387"],["BW","Botswana","267"],["BV","Bouvet Island","47"],["BR","Brazil","55"],["IO","British Indian Ocean Territory","246"],["VG","British Virgin Islands","1284"],["BN","Brunei","673"],["BG","Bulgaria","359"],["BF","Burkina Faso","226"],["BI","Burundi","257"],["CV","Cabo Verde","238"],["KH","Cambodia","855"],["CM","Cameroon","237"],["CA","Canada","1"],["KY","Cayman Islands","1345"],["CF","Central African Republic","236"],["TD","Chad","235"],["CL","Chile","56"],["CN","China","86"],["CX","Christmas Island","61"],["CC","Cocos (Keeling) Islands","61"],["CO","Colombia","57"],["KM","Comoros","269"],["CK","Cook Islands","682"],["CR","Costa Rica","506"],["HR","Croatia","385"],["CU","Cuba","53"],["CW","Curacao","5999"],["CY","Cyprus","357"],["CZ","Czechia","420"],["CD","Democratic Republic of the Congo","243"],["DK","Denmark","45"],["DJ","Djibouti","253"],["DM","Dominica","1767"],["DO","Dominican Republic","1809"],["TL","East Timor","670"],["EC","Ecuador","593"],["EG","Egypt","20"],["SV","El Salvador","503"],["GQ","Equatorial Guinea","240"],["ER","Eritrea","291"],["EE","Estonia","372"],["SZ","Eswatini","268"],["ET","Ethiopia","251"],["FK","Falkland Islands","500"],["FO","Faroe Islands","298"],["FJ","Fiji","679"],["FI","Finland","358"],["FR","France","33"],["GF","French Guiana","594"],["PF","French Polynesia","689"],["TF","French Southern Territories","262"],["GA","Gabon","241"],["GM","Gambia","220"],["GE","Georgia","995"],["DE","Germany","49"],["GH","Ghana","233"],["GI","Gibraltar","350"],["GR","Greece","30"],["GL","Greenland","299"],["GD","Grenada","1473"],["GP","Guadeloupe","590"],["GU","Guam","1671"],["GT","Guatemala","502"],["GG","Guernsey","44"],["GN","Guinea","224"],["GW","Guinea-Bissau","245"],["GY","Guyana","592"],["HT","Haiti","509"],["HM","Heard Island and McDonald Islands","61"],["HN","Honduras","504"],["HK","Hong Kong","852"],["HU","Hungary","36"],["IS","Iceland","354"],["IN","India","91"],["ID","Indonesia","62"],["IR","Iran","98"],["IQ","Iraq","964"],["IE","Ireland","353"],["IM","Isle of Man","44"],["IL","Israel","972"],["IT","Italy","39"],["CI","Ivory Coast","225"],["JM","Jamaica","1876"],["JP","Japan","81"],["JE","Jersey","44"],["JO","Jordan","962"],["KZ","Kazakhstan","7"],["KE","Kenya","254"],["KI","Kiribati","686"],["XK","Kosovo","377"],["KW","Kuwait","965"],["KG","Kyrgyzstan","996"],["LA","Laos","856"],["LV","Latvia","371"],["LB","Lebanon","961"],["LS","Lesotho","266"],["LR","Liberia","231"],["LY","Libya","218"],["LI","Liechtenstein","423"],["LT","Lithuania","370"],["LU","Luxembourg","352"],["MO","Macao","853"],["MG","Madagascar","261"],["MW","Malawi","265"],["MY","Malaysia","60"],["MV","Maldives","960"],["ML","Mali","223"],["MT","Malta","356"],["MH","Marshall Islands","692"],["MQ","Martinique","596"],["MR","Mauritania","222"],["MU","Mauritius","230"],["YT","Mayotte","262"],["MX","Mexico","52"],["FM","Micronesia","691"],["MD","Moldova","373"],["MC","Monaco","377"],["MN","Mongolia","976"],["ME","Montenegro","382"],["MS","Montserrat","1664"],["MA","Morocco","212"],["MZ","Mozambique","258"],["MM","Myanmar","95"],["NA","Namibia","264"],["NR","Nauru","674"],["NP","Nepal","977"],["NL","Netherlands","31"],["NC","New Caledonia","687"],["NZ","New Zealand","64"],["NI","Nicaragua","505"],["NE","Niger","227"],["NG","Nigeria","234"],["NU","Niue","683"],["NF","Norfolk Island","672"],["KP","North Korea","850"],["MK","North Macedonia","389"],["MP","Northern Mariana Islands","1670"],["NO","Norway","47"],["OM","Oman","968"],["PK","Pakistan","92"],["PW","Palau","680"],["PS","Palestine","970"],["PA","Panama","507"],["PG","Papua New Guinea","675"],["PY","Paraguay","595"],["PE","Peru","51"],["PH","Philippines","63"],["PN","Pitcairn Islands","64"],["PL","Poland","48"],["PT","Portugal","351"],["PR","Puerto Rico","1787"],["QA","Qatar","974"],["CG","Republic of the Congo","242"],["RE","Reunion","262"],["RO","Romania","40"],["RU","Russia","7"],["RW","Rwanda","250"],["BL","Saint Barthelemy","590"],["SH","Saint Helena","290"],["KN","Saint Kitts and Nevis","1869"],["LC","Saint Lucia","1758"],["MF","Saint Martin","590"],["PM","Saint Pierre and Miquelon","508"],["VC","Saint Vincent and the Grenadines","1784"],["WS","Samoa","685"],["SM","San Marino","378"],["ST","Sao Tome and Principe","239"],["SA","Saudi Arabia","966"],["SN","Senegal","221"],["RS","Serbia","381"],["SC","Seychelles","248"],["SL","Sierra Leone","232"],["SG","Singapore","65"],["SX","Sint Maarten","1721"],["SK","Slovakia","421"],["SI","Slovenia","386"],["SB","Solomon Islands","677"],["SO","Somalia","252"],["ZA","South Africa","27"],["GS","South Georgia and the South Sandwich Islands","500"],["KR","South Korea","82"],["SS","South Sudan","211"],["ES","Spain","34"],["LK","Sri Lanka","94"],["SD","Sudan","249"],["SR","Suriname","597"],["SJ","Svalbard and Jan Mayen","4779"],["SE","Sweden","46"],["CH","Switzerland","41"],["SY","Syria","963"],["TW","Taiwan","886"],["TJ","Tajikistan","992"],["TZ","Tanzania","255"],["TH","Thailand","66"],["TG","Togo","228"],["TK","Tokelau","690"],["TO","Tonga","676"],["TT","Trinidad and Tobago","1868"],["TA","Tristan da Cunha","290"],["TN","Tunisia","216"],["TR","Türkiye","90"],["TM","Turkmenistan","993"],["TC","Turks and Caicos Islands","1649"],["TV","Tuvalu","688"],["UM","U.S. Minor Outlying Islands","1"],["VI","U.S. Virgin Islands","1340"],["UG","Uganda","256"],["UA","Ukraine","380"],["AE","United Arab Emirates","971"],["GB","United Kingdom","44"],["US","United States","1"],["UY","Uruguay","598"],["UZ","Uzbekistan","998"],["VU","Vanuatu","678"],["VA","Vatican City","379"],["VE","Venezuela","58"],["VN","Vietnam","84"],["WF","Wallis and Futuna","681"],["EH","Western Sahara","212"],["YE","Yemen","967"],["ZM","Zambia","260"],["ZW","Zimbabwe","263"]]
"""#
#endif
