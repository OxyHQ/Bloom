//! The standard library (`stdlib/Bloom/`, ADR 0002 section 3): every file compiles, and
//! a package's files use it without importing it.

use std::path::{Path, PathBuf};

use bloom_lang::{Options, compile, stdlib};

const MANIFEST: &str = r#"let package = Package(
  name: "App",
  targets: [
    .app("App", dependencies: ["Model"]),
    .module("Model"),
  ]
)
"#;

fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("stdlib").join(name);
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

#[test]
fn every_standard_library_file_compiles() {
    let root = package("compiles", &[]);
    let mut failures = Vec::new();
    for path in stdlib::ensure(&root) {
        let source = std::fs::read_to_string(&path).unwrap();
        let out = compile(&source, &path.to_string_lossy(), &Options::default());
        if !out.diagnostics.is_empty() {
            failures.push(format!("{}:\n{}", path.display(), rendered(&out)));
        }
        // Beside its source, for `tests/tsc/check-stdlib.sh` and for reading.
        let _ = std::fs::write(path.with_extension("ts"), &out.code);
    }
    assert!(failures.is_empty(), "{}", failures.join("\n\n"));
    // What `tests/tsc/check-stdlib.sh` and `check-exit.sh` type-check: `<CARGO_TARGET_TMPDIR>/stdlib-emitted`.
    bloom_test_dir::publish(env!("CARGO_TARGET_TMPDIR"), "stdlib-emitted", &root.join(".bloom/std/Bloom"));
}

/// An actor's stored `var` read from outside it is awaited, as Swift's isolation has it: the
/// read is queued after the actor's calls made before it. A `let` is read in place.
const ACTOR_READS: &str = r#"// An actor's stored `var` read from outside it is awaited (Swift's isolation): the read is
// queued after the actor's calls made before it. A `let` is read in place.
public actor Counter {
  public var count = 0
  public let name: String

  public init(name: String) {
    self.name = name
  }

  public func increment() -> Int {
    count += 1
    return count
  }
}

public func report(_ counter: Counter) async -> String {
  _ = await counter.increment()
  let now = await counter.count
  return "\(counter.name): \(now)"
}
"#;

#[test]
fn an_actors_var_is_read_from_outside_with_await() {
    let root = package("actor-reads", &[("Sources/Model/Counter.bloom", ACTOR_READS)]);
    let path = root.join("Sources/Model/Counter.bloom");
    let out = compile(ACTOR_READS, &path.to_string_lossy(), &Options::default());
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    assert!(out.code.contains("await (Promise.resolve().then(() => counter.count))"), "{}", out.code);
    assert!(out.code.contains("${counter.name}"), "{}", out.code);
    let golden = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/stdlib/actor-reads.ts.snap");
    if std::env::var_os("BLOOM_BLESS").is_some() {
        std::fs::write(&golden, &out.code).unwrap();
    }
    assert_eq!(std::fs::read_to_string(&golden).unwrap_or_default(), out.code);
}

/// The value imports of a module's code: `import { a } from "x"`, `import * as m from "x"`,
/// `import "x"` (a type-only `import type` is erased).
fn value_imports(code: &str) -> Vec<String> {
    code.lines()
        .filter(|l| l.starts_with("import ") && !l.starts_with("import type "))
        .filter_map(|l| {
            let quote = if l.contains('"') { '"' } else { '\'' };
            let end = l.rfind(quote)?;
            let start = l[..end].rfind(quote)?;
            Some(l[start + 1..end].to_string())
        })
        .collect()
}

/// A library that draws no view reaches no React, React Native or Expo module: the standard
/// library's modules a server uses (strings, collections, time, URL, JSON, HTTP, concurrency,
/// regular expressions, logging, localized strings) and the TS files they import, followed
/// to the end. `@oxy.so/core` runs on Node with none installed (ADR 0004).
#[test]
fn the_standard_librarys_view_free_modules_reach_no_react_or_expo() {
    let root = package("pure", &[]);
    let files = stdlib::ensure(&root);
    let dir = files[0].parent().unwrap().to_path_buf();
    let emitted = |name: &str| -> String {
        let path = dir.join(name);
        let source = std::fs::read_to_string(&path).unwrap();
        if name.ends_with(".bloom") {
            let out = compile(&source, &path.to_string_lossy(), &Options::default());
            assert!(out.diagnostics.is_empty(), "{name}: {}", rendered(&out));
            out.code
        } else {
            source
        }
    };
    let pure = [
        "Core.bloom",
        "Math.bloom",
        "Time.bloom",
        "URL.bloom",
        "JSON.bloom",
        "HTTP.bloom",
        "Concurrency.bloom",
        "Regex.bloom",
        "Logger.bloom",
        "Localization.bloom",
    ];
    let mut queue: Vec<(String, String)> = pure.iter().map(|n| (n.to_string(), n.to_string())).collect();
    let mut seen = std::collections::BTreeSet::new();
    let mut offenders = Vec::new();
    while let Some((name, path)) = queue.pop() {
        if !seen.insert(name.clone()) {
            continue;
        }
        for specifier in value_imports(&emitted(&name)) {
            // The language's strings (`/text`): its own entry, which loads no UI (checked below).
            if specifier == "@oxy.so/bloom-language/text" {
                continue;
            }
            let Some(local) = specifier.strip_prefix("./") else {
                // A package: none may be React's, React Native's, Expo's or the UI language's.
                let ui = ["react", "react-native", "@oxy.so/bloom-language", "@oxy.so/bloom"]
                    .iter()
                    .any(|p| specifier == *p || specifier.starts_with(&format!("{p}/")))
                    || specifier.starts_with("expo");
                if ui {
                    offenders.push(format!("{path} imports {specifier}"));
                }
                continue;
            };
            let file = if local.ends_with(".bloom") || local.ends_with(".ts") {
                local.to_string()
            } else {
                format!("{local}.ts")
            };
            queue.push((file.clone(), format!("{path} → {file}")));
        }
    }
    assert!(seen.contains("runtime.ts"), "{seen:?}");
    // The runtime's text helpers (`runtime/web/text`) import nothing but their own break table.
    let language = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/web/text");
    for file in ["text.ts"] {
        let text = std::fs::read_to_string(language.join(file)).unwrap();
        for line in text.lines().filter(|l| l.starts_with("import ") || l.starts_with("} from ")) {
            let relative = line.contains("from '.") || line.contains("from \".");
            assert!(relative, "{file} imports a package: {line}");
        }
    }
    assert!(offenders.is_empty(), "a view-free module reaches the UI:\n{}", offenders.join("\n"));
}

/// A type's own member named as a standard library function (`exp`, `log`) is `self.exp` in its
/// methods: the file imports no `Math.bloom` for it, whose functions it never calls (G6).
#[test]
fn a_member_named_as_a_std_function_imports_nothing() {
    let source = "public struct TokenClaims: Codable, Equatable {\n  public let exp: Double\n  public var log: [String] = []\n  public func expired(at now: Double) -> Bool { exp < now }\n  public mutating func note(_ line: String) { log.append(line) }\n}\n";
    let root = package("member-names", &[("Sources/Model/TokenClaims.bloom", source)]);
    let path = root.join("Sources/Model/TokenClaims.bloom");
    let out = compile(source, &path.to_string_lossy(), &Options::default());
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    let dts = out.dts.unwrap_or_default();
    for text in [&out.code, &dts] {
        assert!(!text.contains("Math.bloom"), "{text}");
    }
}

/// The member hides the standard library's function only where it is `self`'s: a free function
/// of the same file calling `exp(x)` beside `TokenClaims.exp` still imports `Math.bloom`'s
/// (Devin on #1180).
#[test]
fn a_member_named_as_a_std_function_hides_it_only_in_its_type() {
    let source = "public struct TokenClaims {\n  public let exp: Double\n  public func expired(at now: Double) -> Bool { exp < now }\n}\n\npublic func growth(_ x: Double) -> Double { exp(x) }\n";
    let root = package("member-names-outside", &[("Sources/Model/TokenClaims.bloom", source)]);
    let path = root.join("Sources/Model/TokenClaims.bloom");
    let out = compile(source, &path.to_string_lossy(), &Options::default());
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    assert!(out.code.contains("Math.bloom"), "{}", out.code);
    assert!(out.code.contains("self.exp < now"), "{}", out.code);
}

#[test]
fn a_package_file_uses_the_standard_library_without_importing_it() {
    let root = package(
        "implicit",
        &[(
            "Sources/Model/Names.bloom",
            "public func initials(_ name: String) -> String {\n  let words = name.components(separatedBy: \" \").filter { !$0.isBlank }\n  let at = words.firstIndex(where: { $0.hasPrefix(\"@\") }) ?? -1\n  return \"\\(at) \" + words.map { $0.prefix(1) }.joined(\"\")\n}\n",
        )],
    );
    let out = compile(
        &std::fs::read_to_string(root.join("Sources/Model/Names.bloom")).unwrap(),
        &root.join("Sources/Model/Names.bloom").to_string_lossy(),
        &Options::default(),
    );
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    assert!(
        out.code
            .contains("import { String$isBlank, String$prefix } from \"../../.bloom/std/Bloom/Core.bloom\";"),
        "{}",
        out.code
    );
}

/// `Double.infinity` and `Double.nan`: JS's `Infinity` and `NaN`, without a "js" import.
#[test]
fn infinity_and_nan_are_doubles() {
    let source = "public func limit(_ detail: Bool) -> Double { detail ? Double.infinity : 280 }\npublic func unknown() -> Double { Double.nan }\n";
    let root = package("infinity", &[("Sources/Model/Limits.bloom", source)]);
    let path = root.join("Sources/Model/Limits.bloom");
    let out = compile(source, &path.to_string_lossy(), &Options::default());
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    assert!(out.code.contains("detail ? Double$$infinity : 280"), "{}", out.code);
    assert!(out.code.contains("return Double$$nan;"), "{}", out.code);
}

#[test]
fn a_package_name_shadows_the_standard_library() {
    let root = package(
        "shadow",
        &[(
            "Sources/Model/Own.bloom",
            "public func stride(from: Int, to: Int, by: Int) -> [Int] { [from, to, by] }\n\npublic func use() -> [Int] { stride(from: 0, to: 1, by: 1) }\n",
        )],
    );
    let path = root.join("Sources/Model/Own.bloom");
    let out = compile(&std::fs::read_to_string(&path).unwrap(), &path.to_string_lossy(), &Options::default());
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    assert!(!out.code.contains(".bloom/std"), "{}", out.code);
}

const POST: &str = r#"public struct User: Codable, Equatable {
  public let name: String
  public let isVerified: Bool
}

public enum Visibility: Codable {
  case everyone
  case followers
}

public struct Post: Codable, Equatable {
  public let id: String
  public let author: User
  @CodingKey("created_at") public let createdAt: Date
  public var likes: Int = 0
  public let tags: [String]
  public let replyTo: String?
  public let visibility: Visibility
  public let counts: [String: Int]
}

public func read(_ text: String) throws -> [Post] {
  try JSON.decode(Array.codec(Post.self), from: text)
}

public func write(_ post: Post) -> String { JSON.encode(Post.self, post) }
"#;

#[test]
fn codable_is_derived_at_compile_time() {
    let root = package("codable", &[("Sources/Model/Post.bloom", POST)]);
    let path = root.join("Sources/Model/Post.bloom");
    let out = compile(POST, &path.to_string_lossy(), &Options::default());
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    let golden = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/stdlib/codable.ts.snap");
    if std::env::var_os("BLOOM_BLESS").is_some() {
        std::fs::create_dir_all(golden.parent().unwrap()).unwrap();
        std::fs::write(&golden, &out.code).unwrap();
    }
    assert_eq!(std::fs::read_to_string(&golden).unwrap_or_default(), out.code);
}

const STRING_ENUM: &str = r#"public enum FeedCategory: String, Codable, CaseIterable {
  case PUBLIC = "public"
  case followers
}

public struct Feed: Codable {
  public let category: FeedCategory
}
"#;

#[test]
fn a_string_enum_is_a_value_of_its_name_and_its_cases_a_tuple() {
    // Ruling 10 and 5 (shared types): beside its Codable codec, a String-raw enum is the const
    // object of its name and its `allCases` the `as const` tuple of its raw values, on React's TS
    // and on the DOM's alike.
    let root = package("string-enum", &[("Sources/Model/Feed.bloom", STRING_ENUM)]);
    let path = root.join("Sources/Model/Feed.bloom");
    let dom = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    for (options, name) in [(Options::default(), "string-enum.ts.snap"), (dom, "string-enum.dom.ts.snap")] {
        let out = compile(STRING_ENUM, &path.to_string_lossy(), &options);
        assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
        let golden = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/stdlib").join(name);
        if std::env::var_os("BLOOM_BLESS").is_some() {
            std::fs::write(&golden, &out.code).unwrap();
        }
        assert_eq!(std::fs::read_to_string(&golden).unwrap_or_default(), out.code, "{name}");
    }
}

#[test]
fn a_caught_error_casts_to_an_http_error() {
    // R6: `catch let err` is an `Error`; `catch let err as HTTPError` tests it (through
    // `HTTPError.cast`), and so does `err as? HTTPError`, whose `response` is the reply's.
    const STATUS: &str = r#"public func status(_ api: HTTPClient) async -> String {
  do {
    try await api.perform(.delete, "posts/1")
    return "ok"
  } catch let error as HTTPError {
    return "\(error.response.status) \(error.body)"
  } catch {
    if let http = error as? HTTPError { return http.message }
    return "offline"
  }
}

public func code(_ error: Error) -> Int { (error as? HTTPError)?.response.status ?? 0 }
"#;
    let root = package("http-cast", &[("Sources/Model/Status.bloom", STATUS)]);
    let path = root.join("Sources/Model/Status.bloom");
    let out = compile(STATUS, &path.to_string_lossy(), &Options::default());
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    for line in [
        "import { type HTTPClient, type HTTPError, HTTPClient$perform, HTTPError$$cast } from \"../../.bloom/std/Bloom/HTTP.bloom\";",
        "if (HTTPError$$cast($error) !== undefined) {\nconst error = HTTPError$$cast($error)!;",
        "const $t0 = HTTPError$$cast(error);",
        "(HTTPError$$cast(error))?.response.status ?? 0",
    ] {
        assert!(out.code.contains(line), "{line}\n{}", out.code);
    }
    // A type that does not say how is B0213, and an `Error` has no `response` of its own.
    const WRONG: &str = r#"public func wrong(_ error: Error) -> Int {
  let n = error as? Int
  error.response.status
}
"#;
    let root = package("http-cast-wrong", &[("Sources/Model/Wrong.bloom", WRONG)]);
    let path = root.join("Sources/Model/Wrong.bloom");
    let out = compile(WRONG, &path.to_string_lossy(), &Options::default());
    let codes: Vec<&str> = out.diagnostics.iter().map(|d| d.code).collect();
    assert_eq!(codes, ["B0213", "B0205"], "{}", rendered(&out));
}

#[test]
fn a_private_codable_struct_is_read_above_its_declaration() {
    // Swift reads a file's declarations in any order: `ServerErrorBody.self` above the private
    // struct is its derived codec (lang-mention-11's codable-order).
    const ORDER: &str = r#"public func serverError(_ error: Error) -> String? {
  let body = try? (error as? HTTPError)?.response.decode(ServerErrorBody.self)
  return body?.error
}

private struct ServerErrorBody: Codable {
  var error: String? = none
}
"#;
    let root = package("codable-order", &[("Sources/Model/Order.bloom", ORDER)]);
    let path = root.join("Sources/Model/Order.bloom");
    let out = compile(ORDER, &path.to_string_lossy(), &Options::default());
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    assert!(out.code.contains("ServerErrorBody$$self"), "{}", out.code);
}

#[test]
fn a_plural_count_is_a_double() {
    // M4: a TS number is a `Double`, and CLDR plural rules take decimals, so `count:` does;
    // an `Int` widens to it.
    let source = "public func label(_ n: Double, _ xs: [String]) -> String {\n  String(localized: \"feed.count\", count: n) + String(localized: \"feed.count\", count: xs.count)\n}\n";
    let en = r#"{ "feed.count": { "one": "{count} post", "other": "{count} posts" } }"#;
    let root = package(
        "i18n-double",
        &[("Resources/Localizable/en.json", en), ("Sources/Model/Label.bloom", source)],
    );
    let path = root.join("Sources/Model/Label.bloom");
    let out = compile(source, &path.to_string_lossy(), &Options::default());
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    // A package's own key is looked up under its name first (`App::`, i18n::TABLE_SEPARATOR).
    assert!(out.code.contains("String$$localized(\"App::feed.count\", undefined, n)"), "{}", out.code);
}

/// A localized string inside an interpolation (`"\(String(localized: "k")) \(name)"`, what migrate
/// writes for i18next's `` `${t('k')} ${name}` ``) lowers and is checked as one outside it.
#[test]
fn a_localized_string_in_an_interpolation() {
    let source = "public func label(_ name: String) -> String {\n  \"\\(String(localized: \"common.remove\")) \\(name)\"\n}\n\npublic func missing() -> String {\n  \"\\(String(localized: \"common.nope\"))\"\n}\n";
    let en = r#"{ "common.remove": "Remove" }"#;
    let root = package(
        "i18n-interp",
        &[("Resources/Localizable/en.json", en), ("Sources/Model/Label.bloom", source)],
    );
    let path = root.join("Sources/Model/Label.bloom");
    let out = compile(source, &path.to_string_lossy(), &Options::default());
    let codes: Vec<&str> = out.diagnostics.iter().map(|d| d.code).collect();
    assert_eq!(codes, ["B0840"], "{}", rendered(&out));
    let fixed = source.replace("common.nope", "common.remove");
    let out = compile(&fixed, &path.to_string_lossy(), &Options::default());
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    assert!(out.code.contains("String$$localized(\"App::common.remove\")"), "{}", out.code);
}

/// Swift's `String(localized:defaultValue:)` (i18next's `defaultValue`): a key no catalog has
/// shows the default, so its absence warns (B0843) rather than fails; a known key is checked as
/// any is.
#[test]
fn a_localized_string_with_a_default_value() {
    let source = "public func tab() -> String {\n  String(localized: \"compose.scheduled.tab\", defaultValue: \"Scheduled\") + String(localized: \"feed.title\", defaultValue: \"Home\")\n}\n";
    let en = r#"{ "feed.title": "Home" }"#;
    let root = package(
        "i18n-default",
        &[("Resources/Localizable/en.json", en), ("Sources/Model/Tab.bloom", source)],
    );
    let path = root.join("Sources/Model/Tab.bloom");
    let out = compile(source, &path.to_string_lossy(), &Options::default());
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    let warnings: Vec<&str> = out.warnings.iter().map(|d| d.code).collect();
    assert_eq!(warnings, ["B0843"]);
    assert!(
        out.code.contains(
            "String$$localized(\"App::compose.scheduled.tab\", undefined, undefined, undefined, \"Scheduled\")"
        ),
        "{}",
        out.code
    );
}

/// A catalog rewritten without its modified time changing (two writes within one tick of
/// the kernel's coarse file clock, as on Seldon's CI VMs) is read again: the catalogs are
/// cached on their content, never on their modified time.
#[test]
fn a_catalog_rewritten_with_the_same_modified_time_is_read_again() {
    let source = "public func label() -> String {\n  String(localized: \"feed.bbbb\")\n}\n";
    let root = package(
        "i18n-rewritten",
        &[
            ("Resources/Localizable/en.json", r#"{ "feed.aaaa": "A" }"#),
            ("Sources/Model/Label.bloom", source),
        ],
    );
    let catalog = root.join("Resources/Localizable/en.json");
    let path = root.join("Sources/Model/Label.bloom");
    let before = compile(source, &path.to_string_lossy(), &Options::default());
    let codes: Vec<&str> = before.diagnostics.iter().map(|d| d.code).collect();
    assert_eq!(codes, ["B0840"], "feed.bbbb is not in the catalog yet: {}", rendered(&before));

    // The same length and the same modified time: only the content says it changed.
    let modified = std::fs::metadata(&catalog).unwrap().modified().unwrap();
    std::fs::write(&catalog, r#"{ "feed.bbbb": "B" }"#).unwrap();
    std::fs::File::options().write(true).open(&catalog).unwrap().set_modified(modified).unwrap();
    assert_eq!(std::fs::metadata(&catalog).unwrap().modified().unwrap(), modified);

    let after = compile(source, &path.to_string_lossy(), &Options::default());
    assert!(after.diagnostics.is_empty(), "the rewritten catalog is read: {}", rendered(&after));
}

#[test]
fn the_reference_is_generated_from_the_sources() {
    let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../docs/bloom-stdlib.mdx");
    let reference = stdlib::reference();
    if std::env::var_os("BLOOM_BLESS").is_some() {
        std::fs::write(&path, &reference).unwrap();
    }
    assert!(
        std::fs::read_to_string(&path).unwrap_or_default() == reference,
        "docs/bloom-stdlib.mdx is stale: run BLOOM_BLESS=1 cargo test -p bloom_lang --test lang stdlib::the_reference_is_generated_from_the_sources"
    );
}

#[test]
fn a_model_without_a_string_key_is_reported() {
    for (source, expected) in [
        ("@Model public struct A: Codable {\n  public let name: String\n}\n", "has no key"),
        ("@Model public struct B: Codable {\n  public let id: Int\n}\n", "not a `String`"),
    ] {
        let root = package("model-key", &[("Sources/Model/A.bloom", source)]);
        let path = root.join("Sources/Model/A.bloom");
        let out = compile(source, &path.to_string_lossy(), &Options::default());
        assert!(
            out.diagnostics.iter().any(|d| d.code == "B0831" && d.message.contains(expected)),
            "{}",
            rendered(&out)
        );
    }
}

const ASYNC_LET: &str = r#"public func profile(_ id: String) async throws -> String {
  try await sleep(for: Duration.milliseconds(1.0))
  return "profile \(id)"
}

public func count(_ id: String) async -> Int {
  id.count
}

/// Both calls start at once; the result waits for the two.
public func header(_ id: String) async throws -> String {
  async let name = profile(id)
  async let posts = count(id)
  let (n, p) = try await (name, posts)
  return "\(n): \(p)"
}

public func one(_ id: String) async -> Int {
  async let posts = count(id)
  return await posts
}
"#;

/// `async let`: each call starts where it is declared, and `await` reads it (a tuple of
/// them, together); errors surface at the `try await`.
#[test]
fn async_let_starts_now_and_is_read_with_await() {
    let root = package("async-let", &[("Sources/Model/Header.bloom", ASYNC_LET)]);
    let path = root.join("Sources/Model/Header.bloom");
    let out = compile(ASYNC_LET, &path.to_string_lossy(), &Options::default());
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    assert!(out.code.contains("const name = profile(id);\nname.catch(() => {});"), "{}", out.code);
    assert!(out.code.contains("(await Promise.all([name, posts]))"), "{}", out.code);
    let golden = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/stdlib/async-let.ts.snap");
    if std::env::var_os("BLOOM_BLESS").is_some() {
        std::fs::write(&golden, &out.code).unwrap();
    }
    assert_eq!(std::fs::read_to_string(&golden).unwrap_or_default(), out.code);
}

#[test]
fn an_async_let_is_awaited_with_try_once_in_its_scope() {
    let head = "public func profile(_ id: String) async throws -> String { id }\n\n";
    for (body, expected) in [
        (
            "public func a() async throws -> String {\n  async let p = profile(\"x\")\n  return \"\"\n}\n",
            "is never awaited",
        ),
        (
            "public func b() async throws -> String {\n  async let p = profile(\"x\")\n  return await p\n}\n",
            "not awaited with `try`",
        ),
        (
            "public func c() async throws -> String {\n  async let p = profile(\"x\")\n  let q = p\n  return try await p\n}\n",
            "read it with `await p`",
        ),
        (
            "public func d() throws -> String {\n  async let p = profile(\"x\")\n  return \"\"\n}\n",
            "only allowed in an async function",
        ),
    ] {
        let source = format!("{head}{body}");
        let root = package("async-let-errors", &[("Sources/Model/A.bloom", &source)]);
        let path = root.join("Sources/Model/A.bloom");
        let out = compile(&source, &path.to_string_lossy(), &Options::default());
        assert!(
            out.diagnostics.iter().any(|d| d.message.contains(expected)),
            "{expected}:\n{}",
            rendered(&out)
        );
    }
}

const ACTOR: &str = r#"public actor Counter {
  public var count: Int = 0

  public func increment() -> Int {
    count += 1
    return count
  }

  public func add(_ n: Int) async throws -> Int {
    try await sleep(for: Duration.milliseconds(1.0))
    count += n
    return increment()
  }
}

public func tick(_ counter: Counter) async throws -> Int {
  let a = await counter.increment()
  let b = try await counter.add(2)
  return a + b
}
"#;

/// `actor`: a class whose methods run one at a time through its queue, awaited from
/// outside; its own members call one another directly.
#[test]
fn an_actor_serialises_its_methods() {
    let root = package("actor", &[("Sources/Model/Counter.bloom", ACTOR)]);
    let path = root.join("Sources/Model/Counter.bloom");
    let out = compile(ACTOR, &path.to_string_lossy(), &Options::default());
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    assert!(out.code.contains("actorIsolated(self, "), "{}", out.code);
    assert!(out.code.contains("Counter$increment$isolated(self)"), "{}", out.code);
    let golden = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/stdlib/actor.ts.snap");
    if std::env::var_os("BLOOM_BLESS").is_some() {
        std::fs::write(&golden, &out.code).unwrap();
    }
    assert_eq!(std::fs::read_to_string(&golden).unwrap_or_default(), out.code);
    // From outside, a call is awaited.
    let sync = format!("{ACTOR}\npublic func now(_ counter: Counter) -> Int {{ counter.increment() }}\n");
    let out = compile(&sync, &path.to_string_lossy(), &Options::default());
    assert!(!out.diagnostics.is_empty(), "a call without await compiles:\n{}", out.code);
}

/// Swift's FormatStyle over Intl: `0...3` is a `ClosedRange` where one is expected, and
/// `.dateTime.month(.abbreviated).day()` an implicit member chain from `DateFormat.dateTime`.
const FORMATS: &str = r#"public func amounts(_ x: Float, _ n: Int) -> [String] {
  [
    x.formatted(fractionDigits: 0...3),
    x.formatted(currency: "EUR", locale: "es"),
    x.formatted(fractionDigits: 2),
    n.formatted(currency: "JPY", locale: "ja"),
  ]
}

public func days(_ d: Date) -> [String] {
  [
    d.formatted(.dateTime.month(.abbreviated).day(), locale: "en", timeZone: "UTC"),
    d.formatted(date: .abbreviated, time: .shortened),
    d.formatted(.relative),
    d.formatted(.relativeTime(presentation: .numeric, unitsStyle: .abbreviated)),
  ]
}
"#;

#[test]
fn format_styles_compile_to_intl() {
    let root = package("formats", &[("Sources/Model/Formats.bloom", FORMATS)]);
    let path = root.join("Sources/Model/Formats.bloom");
    let out = compile(FORMATS, &path.to_string_lossy(), &Options::default());
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    let golden = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/stdlib/format-style.ts.snap");
    if std::env::var_os("BLOOM_BLESS").is_some() {
        std::fs::write(&golden, &out.code).unwrap();
    }
    assert_eq!(std::fs::read_to_string(&golden).unwrap_or_default(), out.code);
}

/// `Date` is the standard library's, a JS `Date` at runtime: Swift's initializers by their labels,
/// `try? Date(_:strategy:)`, its members and operators. A `"js"` import of `Date` does not shadow it.
const DATES: &str = r#"import { Date } from "js"

public func dates(_ text: String, _ s: Double) -> [Date?] {
  let a = Date(timeIntervalSince1970: s)
  let b = Date(millisecondsSince1970: s * 1000.0)
  let c = try? Date(text, strategy: .iso8601)
  return [a, b, c, Date(), a + 60.0, a.addingTimeInterval(-1.0)]
}

public func reads(_ a: Date, _ b: Date) -> Bool {
  a.timeIntervalSince1970 > 0.0 && a < b && a.timeIntervalSince(b) < 0.0 && a != b
}
"#;

#[test]
fn date_is_the_standard_librarys_over_a_js_date() {
    let root = package("dates", &[("Sources/Model/Dates.bloom", DATES)]);
    let path = root.join("Sources/Model/Dates.bloom");
    // A migrating file's `"js"` import (`--allow-ts-imports`).
    let out =
        compile(DATES, &path.to_string_lossy(), &Options { allow_ts_imports: true, ..Options::default() });
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    let golden = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/stdlib/date.ts.snap");
    if std::env::var_os("BLOOM_BLESS").is_some() {
        std::fs::write(&golden, &out.code).unwrap();
    }
    assert_eq!(std::fs::read_to_string(&golden).unwrap_or_default(), out.code);
}

/// `p?.twice(2)`, `d?.timeIntervalSince(x)`, `a?.b()?.c()`, `p?.xs[0]`: a method lowered to a
/// function of its receiver runs only when the receiver is not `none`, and `x ?? .nan` reads
/// `.nan` from the left side's type. The runtime test is `test/optional-calls.test.ts`.
const OPTIONAL_CALLS: &str =
    include_str!("../../../test/packages/format-app/Sources/App/OptionalCalls.bloom");

#[test]
fn an_optional_call_guards_its_receiver() {
    let root = package("optional-calls", &[("Sources/Model/OptionalCalls.bloom", OPTIONAL_CALLS)]);
    let path = root.join("Sources/Model/OptionalCalls.bloom");
    for (dev, name) in [(false, "optional-calls"), (true, "optional-calls.dev")] {
        let out = compile(OPTIONAL_CALLS, &path.to_string_lossy(), &Options { dev, ..Options::default() });
        assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
        let golden =
            Path::new(env!("CARGO_MANIFEST_DIR")).join(format!("tests/fixtures/stdlib/{name}.ts.snap"));
        if std::env::var_os("BLOOM_BLESS").is_some() {
            std::fs::write(&golden, &out.code).unwrap();
        }
        assert_eq!(std::fs::read_to_string(&golden).unwrap_or_default(), out.code);
    }
}

/// A struct's `static let` is the type's, never a field nor a Codable key (lang-native-android-2).
/// The runtime round trip is `test/static-members.test.ts`.
const STATIC_MEMBERS: &str =
    include_str!("../../../test/packages/format-app/Sources/App/StaticMembers.bloom");

#[test]
fn a_static_let_is_not_a_field() {
    let root = package("static-members", &[("Sources/Model/StaticMembers.bloom", STATIC_MEMBERS)]);
    let path = root.join("Sources/Model/StaticMembers.bloom");
    let out = compile(STATIC_MEMBERS, &path.to_string_lossy(), &Options::default());
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    assert!(!out.code.contains("\"empty\""), "{}", out.code);
    let golden = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/stdlib/static-members.ts.snap");
    if std::env::var_os("BLOOM_BLESS").is_some() {
        std::fs::write(&golden, &out.code).unwrap();
    }
    assert_eq!(std::fs::read_to_string(&golden).unwrap_or_default(), out.code);
}

/// `UniqueID()` is a `@State`'s initial value only (B0420), and that state is never set (B0403).
#[test]
fn unique_id_is_only_a_states_initial_value() {
    let source = "public func stray() -> UniqueID { UniqueID() }\n\
public struct Field: View {\n  @State private var id = UniqueID()\n  var body: some View {\n    Button(Text(id.string)).onPress { id = UniqueID(string: \"x\") }\n  }\n}\n\
public func useLate(_ on: Bool) -> Int {\n  let k = UniqueID()\n  return 0\n}\n";
    let root = package("unique-id-errors", &[("Sources/Model/Field.bloom", source)]);
    let path = root.join("Sources/Model/Field.bloom");
    let out = compile(source, &path.to_string_lossy(), &Options::default());
    let text = rendered(&out);
    assert_eq!(out.diagnostics.iter().filter(|d| d.code == "B0420").count(), 2, "{text}");
    assert_eq!(out.diagnostics.iter().filter(|d| d.code == "B0403").count(), 1, "{text}");
    assert_eq!(out.diagnostics.len(), 3, "{text}");
    assert!(text.contains("the view's identity for its life"), "{text}");
}

/// `JSError`, `error.jsValue` with lenient `JSONValue` reads, and `===` (mention11
/// http-error-shape). The runtime test is `test/errors-identity.test.ts`.
const ERRORS_IDENTITY: &str =
    include_str!("../../../test/packages/format-app/Sources/App/ErrorsIdentity.bloom");

#[test]
fn errors_read_leniently_and_objects_compare_by_identity() {
    let root = package("errors-identity", &[("Sources/Model/ErrorsIdentity.bloom", ERRORS_IDENTITY)]);
    let path = root.join("Sources/Model/ErrorsIdentity.bloom");
    let out = compile(ERRORS_IDENTITY, &path.to_string_lossy(), &Options::default());
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    let golden = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/stdlib/errors-identity.ts.snap");
    if std::env::var_os("BLOOM_BLESS").is_some() {
        std::fs::write(&golden, &out.code).unwrap();
    }
    assert_eq!(std::fs::read_to_string(&golden).unwrap_or_default(), out.code);
}

/// `x as? JSError` on a TS value: the cast takes it as an `Error` (mention15 foreign-as-jserror).
/// The runtime test is `test/foreign-errors.test.ts`.
const FOREIGN_ERRORS: &str =
    include_str!("../../../test/packages/format-app/Sources/App/ForeignErrors.bloom");

#[test]
fn a_ts_value_casts_to_a_js_error() {
    let root = package("foreign-errors", &[("Sources/Model/ForeignErrors.bloom", FOREIGN_ERRORS)]);
    let path = root.join("Sources/Model/ForeignErrors.bloom");
    let out = compile(FOREIGN_ERRORS, &path.to_string_lossy(), &Options::default());
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    assert!(out.code.contains("(error as unknown as Error)"), "{}", out.code);
    let golden = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/stdlib/foreign-errors.ts.snap");
    if std::env::var_os("BLOOM_BLESS").is_some() {
        std::fs::write(&golden, &out.code).unwrap();
    }
    assert_eq!(std::fs::read_to_string(&golden).unwrap_or_default(), out.code);
}

/// Swift's `prefix`/`suffix`/`dropFirst`/`dropLast` on lists and strings. The runtime test is
/// `test/slices.test.ts`.
const SLICES: &str = include_str!("../../../test/packages/format-app/Sources/App/Slices.bloom");

#[test]
fn lists_and_strings_slice_as_swift_does() {
    let root = package("slices", &[("Sources/Model/Slices.bloom", SLICES)]);
    let path = root.join("Sources/Model/Slices.bloom");
    let out = compile(SLICES, &path.to_string_lossy(), &Options::default());
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    let golden = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/stdlib/slices.ts.snap");
    if std::env::var_os("BLOOM_BLESS").is_some() {
        std::fs::write(&golden, &out.code).unwrap();
    }
    assert_eq!(std::fs::read_to_string(&golden).unwrap_or_default(), out.code);
}

/// `sorted()`, `min()`, `max()` for `Comparable` elements. The runtime test is
/// `test/natural-order.test.ts`.
const NATURAL_ORDER: &str = include_str!("../../../test/packages/format-app/Sources/App/NaturalOrder.bloom");

#[test]
fn comparable_elements_order_naturally() {
    let root = package("natural-order", &[("Sources/Model/NaturalOrder.bloom", NATURAL_ORDER)]);
    let path = root.join("Sources/Model/NaturalOrder.bloom");
    let out = compile(NATURAL_ORDER, &path.to_string_lossy(), &Options::default());
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    let golden = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/stdlib/natural-order.ts.snap");
    if std::env::var_os("BLOOM_BLESS").is_some() {
        std::fs::write(&golden, &out.code).unwrap();
    }
    assert_eq!(std::fs::read_to_string(&golden).unwrap_or_default(), out.code);
}

#[test]
fn an_uninferred_generics_items_are_ts_typed_unnamed() {
    // lang-render-1 (TanStack's `setQueryData` without its `<Labeler[]>`): the items of
    // `current ?? []` were typed `NonNullable<>[number]`, which Babel rejects.
    let writer = "export type Updater<I, O> = O | ((input: I) => O);\nexport interface Writer { set<T>(key: string, updater: Updater<T | undefined, T | undefined>): void; }\nexport declare const writer: Writer;\n";
    let source = "import { writer } from \"./writer\"\n\npublic func bump(id: String) {\n  writer.set(\"k\", { current in (current ?? []).map { l in l.id == id ? l : l } })\n}\n";
    let root = package(
        "uninferred-items",
        &[("Sources/Model/writer.ts", writer), ("Sources/Model/Bump.bloom", source)],
    );
    let path = root.join("Sources/Model/Bump.bloom");
    let options = Options { allow_ts_imports: true, ..Options::default() };
    let out = compile(source, &path.to_string_lossy(), &options);
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    assert!(!out.code.contains("NonNullable<>"), "{}", out.code);
    assert!(out.code.contains(".map((l) =>"), "{}", out.code);
}

const CALLBACKS: &str = r#"import { save } from "./api"

struct Action {
  let label: String
  let onPress: () -> Unit
}

func remove() async throws { try await save("id") }

// A `try` in a task is the task's: `fire` does not throw (Swift's `Task { try await … }`).
func run() {
  let fire = { task { try await save("id") } }
  fire()
}

// An `async throws` function fits a `() -> Unit` callback as its closure does.
func actions() -> [Action] {
  [
    Action(label: "closure", onPress: { try await remove() }),
    Action(label: "ref", onPress: remove),
  ]
}
"#;

#[test]
fn a_tasks_try_and_a_throwing_callback_reference_fit_unit_callbacks() {
    // lang-mention-20/21: `let fire = { task { try await … } }` made `fire` throwing (B0223 at
    // `fire()`), and `onPress: remove` was B0201 where `{ try await remove() }` was accepted.
    let api = "export declare function save(id: string): Promise<void>;\n";
    let root =
        package("task-throws", &[("Sources/Model/api.ts", api), ("Sources/Model/Actions.bloom", CALLBACKS)]);
    let path = root.join("Sources/Model/Actions.bloom");
    let options = Options { allow_ts_imports: true, ..Options::default() };
    let out = compile(CALLBACKS, &path.to_string_lossy(), &options);
    assert!(out.diagnostics.iter().all(|d| d.code != "B0223" && d.code != "B0201"), "{}", rendered(&out));
}

/// A JS-named conversion in an optional chain (`b?.s.toInt()`) is mapped over the chain by its
/// fix-it (`(b?.s).flatMap { Int($0) }`), and the fixed file checks.
#[test]
fn an_optional_chains_js_conversion_is_mapped_over_it() {
    let source = "public struct Box {\n  public let s: String\n  public let n: Int\n}\npublic func a(_ b: Box?) -> Int? { b?.s.toInt() }\npublic func f(_ b: Box?) -> Double? { b?.n.toFloat() }\npublic func g(_ s: String?) -> Int? { s?.toInt() }\n";
    let root = package("chained-js-names", &[("Sources/Model/Box.bloom", source)]);
    let path = root.join("Sources/Model/Box.bloom");
    let out = compile(source, &path.to_string_lossy(), &Options::default());
    let fixes: Vec<String> =
        out.warnings.iter().filter_map(|w| w.fix.clone()).map(|(_, text)| text).collect();
    assert_eq!(
        fixes,
        ["(b?.s).flatMap { Int($0) }", "(b?.n).map { Double($0) }", "s.flatMap { Int($0) }"],
        "{}",
        rendered(&out)
    );
    let fixed = "public struct Box {\n  public let s: String\n  public let n: Int\n}\npublic func a(_ b: Box?) -> Int? { (b?.s).flatMap { Int($0) } }\npublic func f(_ b: Box?) -> Double? { (b?.n).map { Double($0) } }\npublic func g(_ s: String?) -> Int? { s.flatMap { Int($0) } }\n";
    std::fs::write(&path, fixed).unwrap();
    let out = compile(fixed, &path.to_string_lossy(), &Options::default());
    assert!(out.diagnostics.is_empty() && out.warnings.is_empty(), "{}", rendered(&out));
}

#[test]
fn the_native_store_modules_are_a_file_of_their_own_that_requires_nothing() {
    // lang-runtime-split-1: `runtime.ts` required expo-sqlite, expo-secure-store and
    // expo-file-system itself, so a web bundle carried them (71 KB). They were `native-storage.ts`'s;
    // with the React Native build gone it requires none (the web keeps values in `localStorage`, Android
    // in the Kotlin runtime), and no platform fork is left for a build to pick.
    let root = package("native-storage", &[]);
    stdlib::ensure(&root);
    let dir = root.join(".bloom/std/Bloom");
    let native = std::fs::read_to_string(dir.join("native-storage.ts")).unwrap();
    let runtime = std::fs::read_to_string(dir.join("runtime.ts")).unwrap();
    let storage = std::fs::read_to_string(dir.join("stores.ts")).unwrap();
    assert!(!native.contains("require("), "{native}");
    assert!(!dir.join("native-storage.web.ts").exists());
    // The stores' file reaches it, and the pure runtime does not (no store, no native module).
    assert!(storage.contains("from './native-storage'"), "{storage}");
    assert!(!runtime.contains("native-storage"), "{runtime}");
    assert!(!runtime.contains("require('expo-"), "{runtime}");
}

/// The standard library's TypeScript on the DOM's path (what `bloom build web` and `bloom test` copy: a file's `.web.ts` fork in its
/// place) imports no React, React DOM, React Native, React Native package or Expo module. Only `routing.ts` names React, behind a
/// `require` the DOM never reaches (every DOM build resolves `./routing` to its navigator) and `bloom test` answers with its stand-in.
#[test]
fn the_standard_librarys_web_path_imports_no_react() {
    let root = package("no-react", &[]);
    stdlib::ensure(&root);
    let dir = root.join(".bloom/std/Bloom");
    let forbidden = [
        "from 'react",
        "from \"react",
        "require('react",
        "require(\"react",
        "from 'expo",
        "from \"expo",
        "require('expo",
        "require(\"expo",
    ];
    let mut seen = 0;
    for (name, text) in stdlib::SOURCES {
        if !name.ends_with(".ts") || name.ends_with(".d.ts") {
            continue;
        }
        // A native fork the web build replaces with its `.web.ts`.
        let (stem, ext) = name.rsplit_once('.').unwrap();
        if !stem.ends_with(".web")
            && stdlib::SOURCES.iter().any(|(other, _)| *other == format!("{stem}.web.{ext}"))
        {
            continue;
        }
        if *name == "routing.ts" {
            continue;
        }
        seen += 1;
        for needle in &forbidden {
            assert!(!text.contains(needle), "{name} imports {needle}…");
        }
    }
    assert!(seen > 20, "{seen} files read");
    assert!(dir.join("locale-hook.ts").exists());
}

#[test]
fn the_data_layer_is_the_standard_librarys_own() {
    // lang-ship-4: `models.ts` required expo-sqlite itself, so a web bundle with a `@Query` view
    // carried it and its devtools hook in the boot chunk (+16.8 KiB on Mention). The data layer is
    // the standard library's own TypeScript (`data/`), written beside `models.ts`: no package, no
    // React, no native store required.
    let root = package("data-layer", &[]);
    stdlib::ensure(&root);
    let dir = root.join(".bloom/std/Bloom");
    let models = std::fs::read_to_string(dir.join("models.ts")).unwrap();
    assert!(models.contains("from './data/query'"), "{models}");
    assert!(!models.contains("require(") && !models.contains("sqlite'"), "{models}");
    for (name, _) in stdlib::SOURCES.iter().filter(|(n, _)| n.starts_with("data/") || *n == "models.ts") {
        let text = std::fs::read_to_string(dir.join(name)).unwrap();
        for gone in ["@oxy.so/bloom-data", "from 'react'", "require("] {
            assert!(!text.contains(gone), "{name} reaches {gone}");
        }
    }
}

/// `nextPage:` gets TanStack Query's `getNextPageParam` arguments (lang-mention-30, Mention's
/// jobs/[id]/applications): the last page, every page, the last page's param and every page's
/// param, so a cursor already read can end the pages. A closure taking only the first two still
/// fits, and so does a function taking all four.
#[test]
fn a_paged_querys_next_page_gets_the_page_params() {
    let source = r#"private struct Page {
  let items: [String]
  var nextCursor: String? = none
}

private func list(_ id: String, _ cursor: String?) async -> Page { Page(items: [id, cursor ?? ""]) }

private func nextUnvisited(_ page: Page, _ pages: [Page], _ last: String?, _ params: [String?]) -> String? {
  guard let next = page.nextCursor, !params.contains(next) else { return none }
  return next
}

public struct Items: View {
  let id: String
  @PagedQuery(key: ["items", id], initialPage: none, nextPage: { lastPage, _, lastParam, pageParams in
    lastPage.nextCursor == lastParam || pageParams.contains(lastPage.nextCursor) ? none : lastPage.nextCursor
  })
  private var itemsQuery = { pageParam, signal in try await list(id, pageParam) }
  @PagedQuery(key: ["named", id], initialPage: none, nextPage: nextUnvisited)
  private var namedQuery: Page = { cursor, signal in try await list(id, cursor) }
  @PagedQuery(key: ["two", id], initialPage: none, nextPage: { lastPage, _ in lastPage.nextCursor })
  private var twoQuery: Page = { cursor, signal in try await list(id, cursor) }

  var body: some View {
    Text("\(itemsQuery.pages.count) \(namedQuery.pages.count) \(twoQuery.pages.count)")
  }
}
"#;
    let root = package("paged_next_params", &[("Sources/App/Items.bloom", source)]);
    let path = root.join("Sources/App/Items.bloom");
    let out = compile(source, &path.to_string_lossy(), &Options::default());
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    assert!(
        out.code.contains("lastParam: string | undefined, pageParams: readonly (string | undefined)[]) =>"),
        "{}",
        out.code
    );
    assert!(out.code.contains("nextUnvisited"), "{}", out.code);
}

/// `QueryCache.shared.configure(…)`: the app's defaults for every key (react-query's
/// `defaultOptions.queries`), a `retryIf:` rule in place of a count.
#[test]
fn the_query_caches_defaults_are_configured_in_bloom() {
    let source = r#"public func startQueries() {
  QueryCache.shared.configure(staleTime: .minutes(5), gcTime: .minutes(30), retry: .count(2), refetchOnFocus: false)
  QueryCache.shared.configure(retryIf: { failures, error in failures < 2 && !error.message.hasPrefix("4") })
}
"#;
    let root = package("query_configure", &[("Sources/App/Start.bloom", source)]);
    let path = root.join("Sources/App/Start.bloom");
    let out = compile(source, &path.to_string_lossy(), &Options::default());
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    assert!(out.code.contains("QueryCache$configure("), "{}", out.code);
}

/// A credential lane's shape on the main actor, and a caller off it.
const MAIN_LEDGER: &str = r#"@MainActor
public final class MainLedger {
  public let name: String = "ledger"
  var count: Int = 0

  public init() {}

  public func bump() {
    self.count += 1
  }

  public func value() -> Int {
    self.count
  }

  public func settle(_ work: () async -> Int) async -> Int {
    let result = await work()
    self.count = result
    return result
  }
}
"#;

const MAIN_LEDGER_CALLER: &str = r#"
public func bumped(_ ledger: MainLedger) async -> String {
  await ledger.bump()
  let total = await ledger.value()
  return "\(ledger.name) \(total)"
}
"#;

/// `@MainActor` adds no TS to a class: TS runs on one thread, the main actor's, so the class (and
/// its `@jsClass` form) is the plain class, byte for byte. A caller off the main actor `await`s
/// it, a suspension point as Swift's hop is.
#[test]
fn a_main_actor_class_is_its_plain_class_on_ts() {
    for attrs in ["", "@jsClass\n"] {
        let isolated = MAIN_LEDGER.replace("@MainActor\n", &format!("@MainActor\n{attrs}"));
        let plain = MAIN_LEDGER.replace("@MainActor\n", attrs);
        let mut codes = Vec::new();
        for (name, source) in [("isolated", &isolated), ("plain", &plain)] {
            let root = package(&format!("main-actor-{name}"), &[("Sources/Model/MainLedger.bloom", source)]);
            let path = root.join("Sources/Model/MainLedger.bloom");
            let out = compile(source, &path.to_string_lossy(), &Options::default());
            assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
            codes.push(out.code);
        }
        assert_eq!(codes[0], codes[1], "`@MainActor {attrs}` changed the class's TS");
    }
    let source = format!("{MAIN_LEDGER}{MAIN_LEDGER_CALLER}");
    let root = package("main-actor", &[("Sources/Model/MainLedger.bloom", &source)]);
    let path = root.join("Sources/Model/MainLedger.bloom");
    let out = compile(&source, &path.to_string_lossy(), &Options::default());
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    assert!(out.code.contains("await (MainLedger$bump(ledger))"), "{}", out.code);
    let golden = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/stdlib/main-actor.ts.snap");
    if std::env::var_os("BLOOM_BLESS").is_some() {
        std::fs::write(&golden, &out.code).unwrap();
    }
    assert_eq!(std::fs::read_to_string(&golden).unwrap_or_default(), out.code);
}

/// `NavigationLink(route) { content }` is a link the standard library documents (`Navigation.bloom`'s header and the reference built from it): the
/// documented example is in the library's text, and the program it shows compiles for the DOM, over any route (a library view takes a `Routable`).
#[test]
fn the_navigation_link_example_compiles() {
    let navigation = include_str!("../../../../stdlib/Bloom/Navigation.bloom");
    let example = "NavigationLink(Route.post(id: post.id)) { PostRow(post: post) }";
    assert!(navigation.contains(&format!("//     {example}")), "the documented example moved");
    let program = format!(
        r#"public enum Route: Routable {{
  case feed
  case post(id: String)
  case settings
}}

public struct Post: Identifiable {{
  public let id: String
}}

struct PostRow: View {{
  let post: Post
  var body: some View {{ Text(post.id) }}
}}

struct Row: View {{
  let post: Post
  var body: some View {{
    VStack {{
      {example}
      Button("Settings") {{ push(Route.settings) }}
    }}
  }}
}}

/// A view of a library: it knows no `Route`, the route it links to is its parameter.
public struct Logo: View {{
  public let home: Routable
  public var body: some View {{
    NavigationLink(home) {{ Text("Gemies") }}
  }}
}}

public struct App: View {{
  public var body: some View {{
    NavigationStack(root: Route.feed, sheets: [Route.settings]) {{ route in
      switch route {{
      case .feed: Row(post: Post(id: "a"))
      case .post(let id): Row(post: Post(id: id))
      case .settings: Logo(home: Route.feed)
      }}
    }}
  }}
}}
"#
    );
    let root = package("navigation-link", &[("Sources/Model/Link.bloom", &program)]);
    let path = root.join("Sources/Model/Link.bloom");
    let repo = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../..");
    let options = Options { root: Some(repo), ..Options::default() };
    let out = compile(&program, &path.to_string_lossy(), &options);
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    assert!(out.code.contains("NavigationLink("), "{}", out.code);
    // The DOM draws it too (a view of a library over a `Routable` included): no diagnostic, and the link is the standard library's.
    let dom = Options { root: options.root.clone(), ..Options::default() };
    let out = compile(&program, &path.to_string_lossy(), &dom);
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    assert!(out.code.contains("NavigationLink"), "{}", out.code);
    // And the standard library's own file, over the runtime's `navigationLink`, compiles for the DOM.
    let std_path = stdlib::ensure(&root).into_iter().find(|p| p.ends_with("Navigation.bloom")).unwrap();
    let out = compile(navigation, &std_path.to_string_lossy(), &dom);
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    // Its data is live (`NavigationLink` is a live view function): read where it is handed on.
    assert!(out.code.contains("navigationLink($v(route), content(), $v(newPanel))"), "{}", out.code);
}

/// `NavigationPanel` is documented in the library's text (`Navigation.bloom`): the program of its example compiles for the DOM, a panel's stack and its
/// controlled history included, and the standard library's own file calls the runtime's `navigationPanel`.
#[test]
fn the_navigation_panel_example_compiles() {
    let navigation = include_str!("../../../../stdlib/Bloom/Navigation.bloom");
    assert!(
        navigation.contains("///     NavigationPanel(id: panel.id, active: { deck.active == panel.id }"),
        "the documented example moved"
    );
    let program = r#"public enum Route: Routable {
  case feed
  case post(id: String)
}

public struct Page: View {
  public var body: some View {
    VStack {
      NavigationLink(Route.post(id: "1"), newPanel: true) { Text("Beside") }
      Button("Forward") { goForward() }
      Button("Back 2") { go(-2) }
    }
  }
}

public struct Window: View {
  @State private var active = "a"
  @State private var saved: NavigationHistory? = none
  public var body: some View {
    NavigationPanel(id: "a", active: { active == "a" }, source: "/", state: { saved }, onChange: { h in saved = h }, openPanel: { path in active = path }) {
      NavigationStack(root: Route.feed) { route in Page() }
    }
  }
}
"#;
    let root = package("navigation-panel", &[("Sources/Model/Panel.bloom", program)]);
    let path = root.join("Sources/Model/Panel.bloom");
    let repo = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../..");
    let dom = Options { root: Some(repo), ..Options::default() };
    let out = compile(program, &path.to_string_lossy(), &dom);
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    assert!(out.code.contains("NavigationPanel("), "{}", out.code);
    let std_path = stdlib::ensure(&root).into_iter().find(|p| p.ends_with("Navigation.bloom")).unwrap();
    let out = compile(navigation, &std_path.to_string_lossy(), &dom);
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    assert!(
        out.code.contains(
            "navigationPanel(id, active, source, state, onChange, openPanel, scroll, onScroll, content)"
        ),
        "{}",
        out.code
    );
}

/// `push(route, transition:)`: a navigation chooses how its screen changes. `.automatic` is the default of every `push`, so a bare
/// `push(route)` is as it was; `.sweep(from:)` reaches the runtime's `navigationPush` as the standard library's struct, its edge a case.
#[test]
fn a_navigation_chooses_its_transition() {
    let program = r#"public enum Route: Routable {
  case home
  case paid
}

public struct Pay: View {
  public var body: some View {
    VStack {
      Button("Pay") { push(Route.paid, transition: .sweep(from: .center)) }
      Button("Open") { replace(Route.paid, transition: .sweep()) }
      Button("Plain") { push(Route.paid, transition: .automatic) }
      Button("Home") { push(Route.home) }
    }
  }
}
"#;
    let root = package("navigation-transition", &[("Sources/Model/Pay.bloom", program)]);
    let path = root.join("Sources/Model/Pay.bloom");
    let repo = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../..");
    let options = Options { root: Some(repo), ..Options::default() };
    let out = compile(program, &path.to_string_lossy(), &options);
    assert!(out.diagnostics.is_empty(), "{}", rendered(&out));
    for expected in [
        r#"push("paid", (NavigationTransition$$sweep)("center"))"#,
        r#"replace("paid", (NavigationTransition$$sweep)())"#,
        r#"push("paid", NavigationTransition$$get$automatic())"#,
        r#"push("home")"#,
    ] {
        assert!(out.code.contains(expected), "{expected}\n{}", out.code);
    }
    // An edge the enum has not is no edge.
    let wrong = program.replace(".sweep(from: .center)", ".sweep(from: .sideways)");
    let out = compile(&wrong, &path.to_string_lossy(), &options);
    assert!(!out.diagnostics.is_empty(), "{}", out.code);
}
