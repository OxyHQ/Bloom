# ADR 0007: Validation, in the language

- **Status:** accepted, built (2026-12-06). Spanish summary: [0007-resumen-es.md](0007-resumen-es.md).
- **Builds on:** [ADR 0002](0002-swift-grade-language-and-toolchain.md) (section 3: `Codable` derived
  at compile time, no reflection) and [ADR 0003](0003-native-backends.md) (one language, three
  backends, of which two are built).
- **Question:** what is Bloom's Zod? A way to say what a value must satisfy (a length, a range, a
  pattern, a rule of your own), check a value that did not come from JSON (a form's model), and
  decode JSON that says every problem it has, each with its path, instead of the first one. In the
  language and its standard library: no package, no dependency, no reflection, and one source of
  truth for the types.

## What there was (checked on `origin/main` 82f7a4d28, 2026-12-06)

| Piece | What it did |
|---|---|
| `Codable`, `Decodable`, `Encodable` | Derived at compile time as Bloom AST (`crates/lang/src/codable.rs`), so DOM, Kotlin and Swift get one implementation. A field decodes through its type's `T.decode(_ value: JSONValue, _ at: String) throws`; `@CodingKey`, defaults, `@unknownCase`, `@rest`. |
| A decode error | `DecodingError { at, expected, found, message }`, thrown at the **first** field that is wrong, naming `Type.field`, not where in the JSON the value is. |
| `Regex`, `URL`, `String.localized` | The standard library's, in Bloom over small per-backend externs. |
| Constraints | None: no way to say `age >= 18`. A value that decoded was only known to have the right types. |
| Values not from JSON | Nothing: a form's model had no checks beyond what its author wrote by hand. |

## Decision

**A `Validatable` conformance, derived like `Codable`, with the constraints as attributes on the
field they limit.** The attribute style is the language's own (`@CodingKey("created_at")` is the
model); the derivation is `crates/lang/src/validate.rs`, written in the same way as `codable.rs`
(Bloom AST, anchored spans), and everything it calls is `stdlib/Bloom/Validation.bloom`, written in
Bloom. No backend has a line of its own for it.

```swift
public struct Signup: Codable, Validatable {
  @MinLength(2) @MaxLength(40) public let name: String
  @Email public let email: String
  @Min(18) public let age: Int
  @Pattern("^[a-z0-9_]+$") public let handle: String
  @Refine(isStrong, "Too weak", code: "weak") public let password: String
  @MinCount(1) public let interests: [String]
  @Valid public let address: Address?
}

Signup.validate(draft)                              // [ValidationIssue]
try JSON.decode(Signup.self, from: text)            // throws ValidationError: every issue
```

The decisions, and why:

1. **Eleven attributes, orthogonal.** `@Min`/`@Max` (numbers), `@MinLength`/`@MaxLength` (strings),
   `@MinCount`/`@MaxCount` (lists and dictionaries), `@Pattern`, `@Email`, `@Url`, `@Refine` and
   `@Valid`. Each applies to one kind of field and says so when it is put on another (B0834). Size is
   three words (`Min`, `Length`, `Count`) rather than one overloaded `@Min`, because what a bound
   bounds is then readable at the field and a wrong one is a compile error rather than a different
   check. Every one takes a trailing `message:`, so a message is never a seventh attribute.
2. **Custom rules are `@Refine(function, "message", code: "…")`**, the function named, never written
   in the attribute: the derived code calls it, so a function of the wrong type is an ordinary type
   error, reported at the attribute. On the struct it takes `path:` for a rule across fields
   (`passwordsMatch`). A rule for what is *inside* a list or dictionary (Zod's
   `z.array(z.string().email())`) is a `@Transparent` newtype that carries its own attribute
   (`struct Email { @Email let raw: String }`) and `@Valid` on the field that holds it: the rule is
   written once and reused, as a Zod schema is, and there is no second syntax for nesting.
3. **`@Valid` is explicit.** The derivation runs per file, before checking, so it cannot know whether
   a field's type is a `Validatable` struct or an enum from another module. Guessing would make
   either a silent skip or a missing-name error. So the field says it (`@Valid`), a field of a
   `Validatable` type without it is a warning (B0838) and `@Valid` on a type that is not one an error
   (B0839): both are decided by the checker, which does know.
4. **Every issue, each with a path.** `ValidationIssue { path, code, message }`. A `ValidationReport`
   (a class, one per validation) collects them; the derived `T.validateInto(value, report)` walks the
   fields, `T.validate(value)` is it with a fresh report. `path` is the field's JSON key
   (`@CodingKey` honoured, so a form and a server error agree), `address.street`, `tags[2]`,
   `labels.home.label`.
5. **A decode that validates is `T.decode`.** For a type that is `Decodable` and `Validatable`, the
   derived `decode` is no longer `codable.rs`'s but `decodeValidating(value, T.decodeInto)`:
   `T.decodeInto(json, report) -> T?` reads *each* field, records what is wrong and goes on,
   applying a field's constraints to what it read, so a wrong type in one field and a short string in
   another come back together. `JSON.decode`, `HTTPClient` and every `Codec` therefore validate with
   no new call. It throws one `ValidationError { issues, message }`. The alternative, a second
   method `decodeValidated`, would leave the unvalidated one the easy one to call.
6. **Codes are stable, messages are keys.** `code` is for branching (`required`, `invalid_type`,
   `min`, `max`, `min_length`, …, `refine` or the refinement's own). `message` goes through
   `String.localized`: the built-in ones are the keys `validation.<code>` with their English text as
   the default (`{min}` and `{max}` filled in), so an app's `Resources/Localizable/*.json` translates
   them; a `message:` or refinement text is itself a key whose own text is its default. No new
   mechanism.
7. **Success allocates nothing but the report.** A field's rules are calls on the report with the
   field's key as an argument; a path is joined only when something nested is entered
   (`enter`/`leave`) and when an issue is recorded. A decode reads through `decoded`/`parsedRequired`,
   whose success path is the decode itself. (`Double(v)` widening an `Int` field for `@Min` is free
   on TS and one primitive conversion on Kotlin and Swift.)
8. **`@Pattern` is checked at compile time.** A literal is syntax-checked with the Regex rules
   (JS's): balanced groups and classes, nothing to repeat, ranges and counts in order, no dangling
   escape (B0835). It is not run: the compiler has no regex engine, and the three backends'
   engines are the ones that decide a match.

## What it is not (compared with Zod)

- **Not a schema value.** Zod's `z.object({...})` is a runtime value you can build, compose,
  `.extend`, `.pick`, `.partial`, `.transform` and pass around. A `Validatable` type is a *type*:
  its rules are fixed where it is declared. There is no `z.infer` because there is nothing to infer
  from: the struct is the schema.
- **No transforms, preprocessing or coercion** (`z.coerce.number()`, `.trim()`, `.default()` as a
  step). A field's default is the struct's own default; a trim is written where the value is made.
- **No unions or discriminated unions as validation constructs.** An enum decodes as `Codable`
  always did; its payloads' fields are checked when they are `@Valid` structs.
- **No `.refine` on a list's elements or a dictionary's values without a newtype** (decision 2).
- **No exclusive bounds, `multipleOf`, `int` vs `float` refinements, dates' ranges, string
  `startsWith`/`endsWith`/`uuid`/`cuid`/`ip`/`datetime` and so on.** `@Refine` and `@Pattern` cover
  them; each can become an attribute without a design change.
- **No async refinements.** A rule is a synchronous function; a uniqueness check against a server is
  the caller's.
- **Type-mismatch messages are English** (the decoder's own: "expected an integer, found a string").
  The codes are stable and every other message is localizable, but `expected`/`found` are not
  catalogued: a decoder reports through `DecodingError`, and a struct error cannot be told from
  another at run time on the TS backend (`catch let e as StructError` is a catch-all there today:
  no `cast`), so the structured fields are not read back.
- **Issues of a plain nested type read in one piece.** A field of a `Validatable` type without
  `@Valid` still validates on decode (the nested `decode` throws its error) but reports as one issue
  at the field, with the nested errors' text. `@Valid` is what gives each its own path, and the
  warning (B0838) asks for it.
- **`@rest` and `Validatable` do not mix on a decoded type** (B0836): a field-by-field read has no
  place for the other keys.
- **Not on enums, tuples or generic structs.** (B0836 for a generic struct.)
- **A pattern's match is the engine's:** JS's on the web, Java's and Foundation's native. Patterns
  that mean different things there are the author's to avoid; the compile-time check is the common
  syntax.

## What was built

- `crates/lang/src/validate.rs`: the derivation, the attribute reading with its diagnostics (B0834
  to B0837) and the pattern's syntax check; `codable.rs` hands a `Validatable` struct to it and
  leaves `decode` to it; `check.rs`'s `validatable_rules` is B0838 and B0839; `extensions.rs` reserves
  the attribute names.
- `stdlib/Bloom/Validation.bloom`: `Validatable`, `ValidationIssue`, `ValidationError`,
  `ValidationReport` and the parsers (`plainParser`, `listParser`, `mapParser`); `JSON.bloom` gained
  the small lenient reads it needs (`jsonIsObject`, `jsonIsAbsent`, `jsonMemberOf`, …).
- The Kotlin backend emits the derived functions (`kotlin.rs`'s derived members) and links
  `Validation` and what it reads (`android.rs`, `lib.rs`'s std dependencies). The Swift backend does
  **not** cover it yet: its standard library is Swift written by hand (and `Codable` is Swift's own),
  not Bloom it compiles, so the same one source would have to be written a second time. A struct that
  declares `Validatable` is reported there ("swiftui: `Validatable` (ADR 0007) is not supported by this
  backend yet") and emitted without the protocol, rather than as Swift that does not compile.
- Tests: `crates/lang/tests/validation.rs` (snapshots for TS and the DOM, every diagnostic),
  `test/validation.test.ts` (runs the DOM/TS output: paths, codes, every issue at once,
  localization), the golden `validation.kt`, `android_std_modules.rs` (the Kotlin app links the module),
  `swift_validatable.rs` (the Swift report) and the guide's examples (`guide.rs`).
