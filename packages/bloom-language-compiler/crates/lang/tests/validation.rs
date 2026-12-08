//! `Validatable` (ADR 0007): constraints declared as attributes on a struct's fields, derived at
//! compile time as plain Bloom. The runtime test is `test/validation.test.ts` (the DOM's and TS's
//! emit, run); the Kotlin and Swift emits are the goldens `validation.kt` and `validation.swift`.

use std::path::{Path, PathBuf};

use bloom_lang::{Options, compile};

const MANIFEST: &str = r#"let package = Package(
  name: "App",
  targets: [
    .app("App", dependencies: ["Model"]),
    .module("Model"),
  ]
)
"#;

fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = Path::new(env!("CARGO_TARGET_TMPDIR")).join("validation").join(name);
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in [("Package.bloom", MANIFEST)].iter().chain(files) {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    root
}

fn rendered(output: &bloom_lang::Output) -> String {
    output.diagnostics.iter().map(|d| d.rendered.as_str()).collect::<Vec<_>>().join("\n")
}

/// format-app's program, which the runtime test runs.
const SIGNUP: &str = include_str!("../../../test/packages/format-app/Sources/App/Validation.bloom");

#[test]
fn the_checks_and_the_decode_are_derived_beside_the_type() {
    let root = package("signup", &[("Sources/Model/Validation.bloom", SIGNUP)]);
    let path = root.join("Sources/Model/Validation.bloom");
    let dom = Options {
        renderer: bloom_lang::Renderer::Dom,
        platform: Some(bloom_lang::Platform::Web),
        ..Options::default()
    };
    for (options, name) in [(Options::default(), "validation.ts.snap"), (dom, "validation.dom.ts.snap")] {
        let out = compile(SIGNUP, &path.to_string_lossy(), &options);
        assert!(out.diagnostics.is_empty() && out.warnings.is_empty(), "{}", rendered(&out));
        let golden = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/stdlib").join(name);
        if std::env::var_os("BLOOM_BLESS").is_some() {
            std::fs::write(&golden, &out.code).unwrap();
        }
        assert_eq!(std::fs::read_to_string(&golden).unwrap_or_default(), out.code, "{name}");
    }
}

/// `source` compiled as a module's only file: its diagnostics.
fn diagnostics(tag: &str, source: &str) -> bloom_lang::Output {
    let root = package(tag, &[("Sources/Model/V.bloom", source)]);
    let path = root.join("Sources/Model/V.bloom");
    compile(source, &path.to_string_lossy(), &Options::default())
}

/// One misuse per case: the code it is reported under and what the message says.
#[test]
fn a_constraint_on_the_wrong_field_or_with_the_wrong_arguments_is_reported() {
    let cases: &[(&str, &str, &str)] = &[
        (
            "struct S: Validatable {\n  @Min(1) let name: String\n}\n",
            "B0834",
            "`@Min` is for an `Int` or `Double` field",
        ),
        (
            "struct S: Validatable {\n  @Max(1) let flag: Bool\n}\n",
            "B0834",
            "`@Max` is for an `Int` or `Double` field",
        ),
        (
            "struct S: Validatable {\n  @MinLength(1) let age: Int\n}\n",
            "B0834",
            "`@MinLength` is for a `String` field",
        ),
        (
            "struct S: Validatable {\n  @Email let tags: [String]\n}\n",
            "B0834",
            "`@Email` is for a `String` field",
        ),
        ("struct S: Validatable {\n  @Url let age: Int?\n}\n", "B0834", "`@Url` is for a `String` field"),
        (
            "struct S: Validatable {\n  @Pattern(\"a\") let n: Double\n}\n",
            "B0834",
            "`@Pattern` is for a `String` field",
        ),
        (
            "struct S: Validatable {\n  @MinCount(1) let name: String\n}\n",
            "B0834",
            "`@MinCount` is for a list or a `[String: T]` dictionary",
        ),
        (
            "struct S: Validatable {\n  @Valid let name: String\n}\n",
            "B0834",
            "`@Valid` is for a `Validatable` struct",
        ),
        (
            "struct S: Validatable {\n  @Valid let pair: (Int, Int)\n}\n",
            "B0834",
            "`@Valid` is for a `Validatable` struct",
        ),
        (
            "struct S: Validatable {\n  @Pattern(\"(a\") let name: String\n}\n",
            "B0835",
            "`@Pattern` is not a valid regular expression: a `(` has no closing `)`",
        ),
        ("struct S: Validatable {\n  @Pattern(\"*a\") let name: String\n}\n", "B0835", "nothing to repeat"),
        ("struct S: Validatable {\n  @Pattern(\"[z-a]\") let name: String\n}\n", "B0835", "out of order"),
        (
            "struct S: Validatable {\n  @Pattern(\"a\\(b)\") let name: String\n}\n",
            "B0835",
            "`@Pattern` takes a string literal, with no interpolation",
        ),
        (
            "let limit = 3\nstruct S: Validatable {\n  @Min(limit) let age: Int\n}\n",
            "B0835",
            "`@Min` takes a number literal",
        ),
        (
            "struct S: Validatable {\n  @MinLength(-1) let name: String\n}\n",
            "B0835",
            "`@MinLength` takes a whole number literal, zero or more",
        ),
        (
            "struct S: Validatable {\n  @MinLength(1.5) let name: String\n}\n",
            "B0835",
            "`@MinLength` takes a whole number literal",
        ),
        ("struct S: Validatable {\n  @Min let age: Int\n}\n", "B0835", "`@Min` takes one literal"),
        (
            "struct S: Validatable {\n  @Email(1) let name: String\n}\n",
            "B0835",
            "`@Email` takes no arguments",
        ),
        (
            "struct S: Validatable {\n  @Min(5) @Max(2) let age: Int\n}\n",
            "B0835",
            "`@Min` is above its `@Max` on `age`",
        ),
        (
            "struct S: Validatable {\n  @MinCount(5) @MaxCount(2) let xs: [Int]\n}\n",
            "B0835",
            "`@MinCount` is above its `@MaxCount` on `xs`",
        ),
        (
            "struct S: Validatable {\n  @Min(1) @Min(2) let age: Int\n}\n",
            "B0835",
            "`@Min` is written twice on `age`",
        ),
        (
            "struct S: Validatable {\n  @Min(1, message: 3) let age: Int\n}\n",
            "B0835",
            "takes its `message:` as a string literal",
        ),
        (
            "func ok(_ s: String) -> Bool { true }\nstruct S: Validatable {\n  @Refine(ok) let name: String\n}\n",
            "B0835",
            "`@Refine` takes a function and a message",
        ),
        (
            "struct S: Validatable {\n  @Refine({ $0.count > 1 }, \"Short\") let name: String\n}\n",
            "B0835",
            "`@Refine` takes a function by name",
        ),
        (
            "func ok(_ s: String) -> Bool { true }\nstruct S: Validatable {\n  @Refine(ok, \"No\", path: \"x\") let name: String\n}\n",
            "B0835",
            "takes `path:` on a struct",
        ),
        (
            "struct S: Validatable {\n  @Email let name: String\n}\nstruct T {\n  @Email let name: String\n}\n",
            "B0837",
            "`@Email` is read only on a `Validatable` type; `T` is not one",
        ),
        (
            "struct S<T>: Validatable {\n  let value: T\n}\n",
            "B0836",
            "`S` cannot derive `Validatable`: it is generic",
        ),
        (
            "struct S: Codable, Validatable {\n  let a: String\n  @rest let extra: [String: JSONValue] = [:]\n}\n",
            "B0836",
            "a `@rest` field takes the other keys",
        ),
    ];
    for (index, (source, code, expected)) in cases.iter().enumerate() {
        let out = diagnostics(&format!("misuse-{index}"), source);
        assert!(
            out.diagnostics.iter().any(|d| d.code == *code && d.message.contains(expected)),
            "{source}\nwanted {code}: {expected}\n{}",
            rendered(&out)
        );
    }
}

/// A function whose type does not fit is reported at the attribute that names it.
#[test]
fn a_refinement_of_the_wrong_type_is_reported_where_it_is_written() {
    let source = "func ok(_ n: Int) -> Bool { n > 0 }\nstruct S: Validatable {\n  @Refine(ok, \"No\") let name: String\n}\n";
    let out = diagnostics("refine-type", source);
    let error = out
        .diagnostics
        .iter()
        .find(|d| d.code.starts_with("B02"))
        .unwrap_or_else(|| panic!("{}", rendered(&out)));
    assert_eq!(error.line, 3, "{}", rendered(&out));
}

/// What holds compiles clean, with each constraint and each field shape.
#[test]
fn every_constraint_on_every_field_shape_compiles() {
    let source = r#"public struct Tag: Codable, Validatable {
  @MinLength(1) public let label: String
}

func isOdd(_ n: Int) -> Bool { n % 2 == 1 }
func sameName(_ s: S) -> Bool { s.name == s.other }

@Refine(sameName, "Names differ", path: "other")
@Refine(sameName, "Names differ again", code: "differ")
public struct S: Codable, Validatable {
  @MinLength(1) @MaxLength(9, message: "validation.name.long") public let name: String
  public let other: String
  @Min(0) @Max(10) @Refine(isOdd, "Odd only") public let level: Int
  @Min(-1.5) @Max(1.5) public let ratio: Float
  @Min(0) public let optionalLevel: Int?
  @Pattern("^[a-z]+$") @Email @Url public let text: String?
  @MinCount(1) @MaxCount(2) public let names: [String]
  @MaxCount(3) public let byName: [String: Int]
  @Valid public let tag: Tag
  @Valid public let maybeTag: Tag?
  @Valid public let tags: [Tag]
  @Valid public let maybeTags: [Tag]?
  @Valid public let tagsByName: [String: Tag]
  public var count: Int = 0
  public let paid = false
}

public struct Form: Validatable {
  @MinLength(3) public var title: String
  @Valid public var tag: Tag?
}
"#;
    let out = diagnostics("shapes", source);
    assert!(out.diagnostics.is_empty() && out.warnings.is_empty(), "{}", rendered(&out));
    assert!(out.code.contains("S$$validateInto") || out.code.contains("S$$validate"), "{}", out.code);
}

/// A `@Transparent` newtype carries a rule of its own, wherever it is a field.
#[test]
fn a_transparent_newtype_carries_its_rule() {
    let source = r#"@Transparent
public struct Handle: Codable, Validatable {
  @Pattern("^[a-z]+$") public let raw: String
}

public struct Profile: Codable, Validatable {
  @Valid public let handle: Handle
  @Valid public let others: [Handle]
}
"#;
    let out = diagnostics("transparent", source);
    assert!(out.diagnostics.is_empty() && out.warnings.is_empty(), "{}", rendered(&out));
}

/// A module of a `Validatable` `Tag`, a plain struct and an enum, and `user` as its `Post`: what
/// `Post` compiles to.
fn post(tag: &str, user: &str) -> bloom_lang::Output {
    let model = "public struct Tag: Codable, Validatable {\n  @MinLength(1) public let label: String\n}\npublic struct Plain: Codable {\n  public let label: String\n}\npublic enum Kind: String, Codable {\n  case a\n}\n";
    let root = package(tag, &[("Sources/Model/Tag.bloom", model), ("Sources/Model/Post.bloom", user)]);
    let path = root.join("Sources/Model/Post.bloom");
    compile(user, &path.to_string_lossy(), &Options::default())
}

/// A field of a `Validatable` type, here and in another file of the module, is `@Valid`: else its
/// constraints would never run.
#[test]
fn a_validatable_field_that_is_not_valid_is_warned() {
    let out = post(
        "unmarked",
        "public struct Post: Codable, Validatable {\n  public let tag: Tag\n  public let kind: Kind\n  public let others: [Tag]\n  public let plain: Plain\n}\n",
    );
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    let warned = |text: &str| out.warnings.iter().any(|d| d.code == "B0838" && d.message.contains(text));
    assert!(warned("`tag` holds a `Validatable` `Tag` and nothing checks it"), "{:?}", out.warnings);
    assert!(warned("`others` holds a `Validatable` `Tag`"), "{:?}", out.warnings);
    // An enum or a plain struct is no `Validatable` type: nothing to say.
    assert_eq!(out.warnings.len(), 2, "{:?}", out.warnings);
}

/// `@Valid` on a type that is not `Validatable` has nothing to check.
#[test]
fn valid_on_a_type_that_is_not_validatable_is_reported() {
    let out =
        post("plain", "public struct Post: Codable, Validatable {\n  @Valid public let plain: Plain\n}\n");
    assert!(
        out.diagnostics.iter().any(|d| d.code == "B0839"
            && d.message.contains("`@Valid` checks a `Validatable` type; `Plain` is not one")),
        "{}",
        rendered(&out)
    );
}

/// Marked, and marked on every shape, nothing is left to say.
#[test]
fn a_valid_field_is_not_warned() {
    let out = post(
        "marked",
        "public struct Post: Codable, Validatable {\n  @Valid public let tag: Tag\n  @Valid public let others: [Tag]\n  @Valid public let maybe: Tag?\n}\n",
    );
    assert!(out.diagnostics.is_empty() && out.warnings.is_empty(), "{}", rendered(&out));
}
