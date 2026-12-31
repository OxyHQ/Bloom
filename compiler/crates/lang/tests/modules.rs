//! Directory modules and `Package.bloom` (ADR 0002, sections 1 and 2): a
//! package written to a temporary directory, compiled file by file.

use std::path::{Path, PathBuf};

use bloom_lang::{Options, compile};

/// A package at a fresh directory: `files` are (path, text) under it.
fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("modules").join(name);
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in files {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    root
}

fn build(root: &Path, file: &str, options: &Options) -> bloom_lang::Output {
    let path = root.join(file);
    let source = std::fs::read_to_string(&path).unwrap();
    compile(&source, &path.to_string_lossy(), options)
}

fn codes(output: &bloom_lang::Output) -> Vec<&'static str> {
    output.diagnostics.iter().map(|d| d.code).collect()
}

const MANIFEST: &str = r#"let package = Package(
  name: "Demo",
  targets: [
    .app("Demo", dependencies: ["Feed", "Sentry"]),
    .module("Feed"),
    .bindings("Sentry", npm: "@sentry/react-native@6.2.0"),
  ]
)
"#;

const ROW: &str = "pub view Row(title: String) {\n  body {\n    Text(title)\n  }\n}\n";

#[test]
fn a_module_sees_its_other_files() {
    let root = package(
        "siblings",
        &[
            ("Package.bloom", MANIFEST),
            ("Sources/Feed/Row.bloom", ROW),
            (
                "Sources/Feed/Rows.bloom",
                "pub view Rows {\n  body {\n    VStack {\n      Row(title: \"One\")\n    }\n  }\n}\n",
            ),
        ],
    );
    let out = build(&root, "Sources/Feed/Rows.bloom", &Options::default());
    assert!(out.diagnostics.is_empty(), "{:?}", out.diagnostics);
    assert!(out.code.contains("import { Row } from \"./Row.bloom\";"), "{}", out.code);
    // The other file is a dependency: an edit there recompiles this one.
    assert!(out.dependencies.iter().any(|d| d.ends_with("Sources/Feed/Row.bloom")), "{:?}", out.dependencies);
    assert!(out.dependencies.iter().any(|d| d.ends_with("Package.bloom")));
}

/// An `EnvironmentKey` another file of the module declares is in scope for `@Environment(\.key)`:
/// the key path's name is the module's, imported as any name the file uses (lang-native-host-1:
/// Mention's `feedMode`, B0202 "no environment value `\.feedMode` in scope").
#[test]
fn an_environment_key_of_another_file_is_in_scope() {
    let root = package(
        "environment-key",
        &[
            ("Package.bloom", MANIFEST),
            (
                "Sources/Feed/FeedSource.bloom",
                "public enum FeedMode { case api, fixture }\n\npublic let feedMode = EnvironmentKey(\"feedMode\", default: FeedMode.api)\n",
            ),
            (
                "Sources/Feed/Screen.bloom",
                "public struct Screen: View {\n  @Environment(\\.feedMode) private var mode\n\n  var body: some View {\n    Text(mode == .api ? \"api\" : \"fixture\")\n  }\n}\n",
            ),
        ],
    );
    let out = build(&root, "Sources/Feed/Screen.bloom", &Options::default());
    assert!(out.diagnostics.is_empty(), "{:?}", out.diagnostics);
    assert!(out.code.contains("feedMode } from \"./FeedSource.bloom\""), "{}", out.code);
}

#[test]
fn an_imported_environment_key_keeps_the_type_of_its_private_default() {
    let root = package(
        "environment-private-default",
        &[
            ("Package.bloom", MANIFEST),
            (
                "Sources/Feed/Rows.bloom",
                r#"@Observable
public final class SwipeRows {
  public private(set) var viewportWidth = 0.0
  public func measureViewport(_ width: Double) { viewportWidth = width }
  public init() {}
}

private let noRows: SwipeRows? = none
public let revealedRow = EnvironmentKey("revealedRow", default: noRows)
"#,
            ),
            (
                "Sources/Demo/App.bloom",
                r#"import Feed

public struct ThreadList: View {
  @Environment(\.revealedRow) private var swipes
  public var body: some View {
    Text("Rows")
      .onLayout { e in swipes?.measureViewport(e.nativeEvent.layout.width) }
      .onAppear { if let swipes { swipes.measureViewport(0.0) } }
  }
}
"#,
            ),
        ],
    );
    let provider = build(&root, "Sources/Feed/Rows.bloom", &Options::default());
    assert!(provider.diagnostics.is_empty(), "{:?}", provider.diagnostics);
    let dts = provider.dts.unwrap();
    assert!(dts.contains("EnvironmentKey<SwipeRows | undefined>"), "{dts}");
    for dev in [false, true] {
        let out = build(&root, "Sources/Demo/App.bloom", &Options { dev, ..Options::default() });
        assert!(out.diagnostics.is_empty(), "{:?}", out.diagnostics);
        assert!(out.code.contains("import { revealedRow, SwipeRows$measureViewport }"), "{}", out.code);
        assert_eq!(out.code.matches("SwipeRows$measureViewport(").count(), 2, "{}", out.code);
        assert!(out.code.contains("== null ? undefined : SwipeRows$measureViewport("), "{}", out.code);
        assert_eq!(out.code.matches(" = swipes();").count(), 2, "{}", out.code);
    }

    let reader = compile(
        "import { noRows } from \"./Sources/Feed/Rows.bloom\"\n",
        &root.join("Read.bloom").to_string_lossy(),
        &Options::default(),
    );
    assert!(codes(&reader).contains(&"B0603"), "{:?}", reader.diagnostics);
}

/// A computed property is a function in JS. Losing the environment value's type at the
/// module boundary would read a field that the value never stores.
#[test]
fn an_imported_environment_key_infers_a_private_constructed_default() {
    let root = package(
        "environment-constructor-default",
        &[
            ("Package.bloom", MANIFEST),
            (
                "Sources/Feed/Size.bloom",
                r#"public struct PanelSize {
  public let width: Double
  public var side: Bool { width >= 600.0 }
  public var panelWidth: Double { side ? 320.0 : width }
}
private let emptySize = PanelSize(width: 0.0)
public let panelSize = EnvironmentKey("panelSize", default: emptySize)
"#,
            ),
            (
                "Sources/Demo/App.bloom",
                r#"import Feed

public struct Panel: View {
  @Environment(\.panelSize) private var layout
  public var body: some View {
    Text(layout.side ? "side" : "bottom").frame(width: layout.panelWidth)
  }
}
"#,
            ),
        ],
    );
    let provider = root.join("Sources/Feed/Size.bloom");
    let interface = bloom_lang::interface(
        &std::fs::read_to_string(&provider).unwrap(),
        &provider.to_string_lossy(),
        &Options::default(),
    );
    assert!(interface.contains("EnvironmentKey<PanelSize>"), "{interface}");
    assert!(!interface.contains("emptySize"), "{interface}");
    for dev in [false, true] {
        let options = Options { dev, platform: Some(bloom_lang::Platform::Web), ..Options::default() };
        let out = build(&root, "Sources/Demo/App.bloom", &options);
        assert!(out.diagnostics.is_empty(), "{:?}", out.diagnostics);
        assert!(out.code.contains("PanelSize$side(layout())"), "{}", out.code);
        assert!(out.code.contains("PanelSize$panelWidth(layout())"), "{}", out.code);
    }
}

#[test]
fn the_interface_tracks_the_type_of_an_optional_environment_key() {
    let key = "public let current = EnvironmentKey(\"current\", default: fallback)\n";
    let show = |ty: &str| {
        let source = format!("{key}private let fallback: {ty}? = none\n");
        bloom_lang::interface(&source, "Keys.bloom", &Options::default())
    };
    let a = show("String");
    let b = show("Bool");
    assert!(!a.contains("fallback"), "{a}");
    assert_ne!(a, b);
}

/// A struct another module declares, built without a field whose default is no literal (a struct
/// value, `WarningLabels()`): the field takes its default, which the declaring file exports as a
/// function (`FeedPost$$default$warningLabels`) since only it can evaluate it (lang-native-host-1:
/// Mention's `FeedPost.warningLabels`, B0206 "missing argument").
#[test]
fn a_struct_valued_default_of_another_module_is_taken() {
    let root = package(
        "struct-default",
        &[
            ("Package.bloom", MANIFEST),
            (
                "Sources/Feed/FeedData.bloom",
                "public struct WarningLabels {\n  public var show: String = \"Show\"\n  public var hide: String = \"Hide\"\n}\n\npublic struct FeedPost {\n  public var id: String\n  public var warningLabels: WarningLabels = WarningLabels()\n  public var tags: [String] = [\"a\"]\n}\n",
            ),
            ("Sources/Feed/Rows.bloom", "func sibling() -> FeedPost {\n  FeedPost(id: \"s\")\n}\n"),
            (
                "Sources/Demo/App.bloom",
                "import Feed\n\nfunc made() -> FeedPost {\n  FeedPost(id: \"1\")\n}\n\nfunc given() -> FeedPost {\n  FeedPost(id: \"2\", warningLabels: WarningLabels(show: \"S\"))\n}\n",
            ),
        ],
    );
    let data = build(&root, "Sources/Feed/FeedData.bloom", &Options::default());
    assert!(data.diagnostics.is_empty(), "{:?}", data.diagnostics);
    assert!(data.code.contains("export function FeedPost$$default$warningLabels()"), "{}", data.code);
    assert!(data.code.contains("export function FeedPost$$default$tags()"), "{}", data.code);
    // A literal default is written where the struct is built: no function for it.
    assert!(!data.code.contains("WarningLabels$$default$"), "{}", data.code);
    let app = build(&root, "Sources/Demo/App.bloom", &Options::default());
    assert!(app.diagnostics.is_empty(), "{:?}", app.diagnostics);
    assert!(app.code.contains("warningLabels: FeedPost$$default$warningLabels()"), "{}", app.code);
    assert!(app.code.contains("FeedPost$$default$warningLabels } from"), "{}", app.code);
    let rows = build(&root, "Sources/Feed/Rows.bloom", &Options::default());
    assert!(rows.diagnostics.is_empty(), "{:?}", rows.diagnostics);
    assert!(rows.code.contains("warningLabels: FeedPost$$default$warningLabels()"), "{}", rows.code);
}

/// An empty `[]` default of a `Set` field (`[:]` of a dictionary) is no literal another module can write where it builds the struct:
/// it is the declaring file's `new Set(…)`, so a struct built in another module got a bare array, and `hidden.has(id)` threw
/// `hidden.has is not a function` (Inbosh's `ListExtras.hidden`, built with only its other fields).
#[test]
fn an_empty_set_default_of_another_module_is_a_set() {
    let root = package(
        "set-default",
        &[
            ("Package.bloom", MANIFEST),
            (
                "Sources/Feed/Extras.bloom",
                "public struct Extras {\n  public var names: [String] = []\n  public var hidden: Set<String> = []\n  public var counts: [Int: Int] = [:]\n}\n",
            ),
            (
                "Sources/Demo/App.bloom",
                "import Feed\n\nfunc made() -> Extras {\n  Extras(names: [\"a\"])\n}\n",
            ),
        ],
    );
    let data = build(&root, "Sources/Feed/Extras.bloom", &Options::default());
    assert!(data.diagnostics.is_empty(), "{:?}", data.diagnostics);
    assert!(data.code.contains("export function Extras$$default$hidden()"), "{}", data.code);
    assert!(data.code.contains("export function Extras$$default$counts()"), "{}", data.code);
    // An empty list of a list field stays a literal.
    assert!(!data.code.contains("Extras$$default$names"), "{}", data.code);
    let app = build(&root, "Sources/Demo/App.bloom", &Options::default());
    assert!(app.diagnostics.is_empty(), "{:?}", app.diagnostics);
    assert!(app.code.contains("hidden: Extras$$default$hidden()"), "{}", app.code);
    assert!(app.code.contains("counts: Extras$$default$counts()"), "{}", app.code);
    assert!(!app.code.contains("hidden: []"), "{}", app.code);
}

/// A local named as another file's export (`let total` beside the sibling's `func total`) is the
/// local: the sibling's name is not imported for it (it was, unused, and could collide).
#[test]
fn a_local_named_as_a_siblings_export_imports_nothing() {
    let root = package(
        "shadowed-sibling",
        &[
            ("Package.bloom", MANIFEST),
            ("Sources/Feed/Sums.bloom", "public func total(_ xs: [Int]) -> Int { xs.reduce(0, +) }\n"),
            (
                "Sources/Feed/Count.bloom",
                "public func count(_ xs: [Int]) -> Int {\n  var total = 0\n  for x in xs { total += x }\n  return total\n}\n\npublic func both(_ xs: [Int]) -> Int { total(xs) }\n",
            ),
            (
                "Sources/Feed/Only.bloom",
                "public func only(_ xs: [Int]) -> Int {\n  let total = xs.count\n  return total\n}\n",
            ),
        ],
    );
    // Used as the sibling's too: imported.
    let out = build(&root, "Sources/Feed/Count.bloom", &Options::default());
    assert!(out.diagnostics.is_empty(), "{:?}", out.diagnostics);
    assert!(out.code.contains("import { total } from \"./Sums.bloom\";"), "{}", out.code);
    // Only the local: nothing imported.
    let out = build(&root, "Sources/Feed/Only.bloom", &Options::default());
    assert!(out.diagnostics.is_empty(), "{:?}", out.diagnostics);
    assert!(!out.code.contains("Sums.bloom"), "{}", out.code);
}

/// A TS-style import of a file of the module's own (`@/Feed/Card`, kept by the codemod from
/// before `Card.tsx` was Bloom): dropped with a warning, so it never hides the sibling's
/// declarations behind a TS import (Mention's lists, marketplace).
#[test]
fn a_path_import_of_an_own_file_is_dropped() {
    let root = package(
        "own-path",
        &[
            ("Package.bloom", MANIFEST),
            (
                "Sources/Feed/Card.bloom",
                "public struct CardData {\n  let id: String\n}\n\npublic func cardTitle(_ d: CardData) -> String { d.id }\n",
            ),
            (
                "Sources/Feed/Use.bloom",
                "import { type CardData } from \"@/Feed/Card\"\n\nfunc make(_ id: String) -> CardData { CardData(id: id) }\n",
            ),
        ],
    );
    let mut options = Options { allow_ts_imports: true, root: Some(root.clone()), ..Options::default() };
    options.paths.insert("@/*".into(), vec!["Sources/*".into()]);
    let out = build(&root, "Sources/Feed/Use.bloom", &options);
    assert!(out.diagnostics.is_empty(), "{:?}", out.diagnostics);
    assert_eq!(out.warnings.iter().map(|d| d.code).collect::<Vec<_>>(), ["B0901"], "{:?}", out.warnings);
    assert!(out.code.contains("from \"./Card.bloom\""), "{}", out.code);
    // A renaming import is the only way to rename, so the renamed names are kept, imported from
    // the `.bloom` file itself; the others are in scope already (Mention's lists:
    // `ListCard as ListCardComponent, type ListCardData`).
    std::fs::write(
        root.join("Sources/Feed/Use.bloom"),
        "import { cardTitle as title, type CardData } from \"@/Feed/Card\"\n\nfunc make(_ id: String) -> String { title(CardData(id: id)) }\n",
    )
    .unwrap();
    let out = build(&root, "Sources/Feed/Use.bloom", &options);
    assert!(out.diagnostics.is_empty(), "{:?}", out.diagnostics);
    assert!(!out.warnings.iter().any(|d| d.code == "B0602"), "{:?}", out.warnings);
    assert!(out.code.contains("cardTitle as title"), "{}", out.code);
    assert!(out.code.contains("from \"./Card.bloom\""), "{}", out.code);
}

/// A `@jsOptions` function of another file of the module is called with one object there too.
#[test]
fn a_js_options_function_is_called_with_an_object_from_a_sibling() {
    let root = package(
        "js-options",
        &[
            ("Package.bloom", MANIFEST),
            (
                "Sources/Feed/Scroll.bloom",
                "@jsOptions\npublic func shouldScroll(tab: String, isWeb: Bool = false) -> Bool { !isWeb && tab == \"a\" }\n",
            ),
            ("Sources/Feed/Use.bloom", "func use() -> Bool { shouldScroll(tab: \"a\") }\n"),
        ],
    );
    let out = build(&root, "Sources/Feed/Use.bloom", &Options::default());
    assert!(out.diagnostics.is_empty(), "{:?}", out.diagnostics);
    assert!(out.code.contains("shouldScroll({ tab: \"a\" })"), "{}", out.code);
}

/// An enum declared `Comparable` in one file is ordered by its cases in the module's other files
/// too: `sorted()`, `max()` and `<` of it there (they reported "`Priority` is not `Comparable`").
#[test]
fn a_comparable_enum_is_comparable_in_a_sibling() {
    let root = package(
        "comparable-sibling",
        &[
            ("Package.bloom", MANIFEST),
            (
                "Sources/Feed/Priority.bloom",
                "public enum Priority: Comparable {\n  case low\n  case high\n}\n",
            ),
            (
                "Sources/Feed/Use.bloom",
                "func order(_ xs: [Priority]) -> [Priority] { xs.sorted() }\nfunc top(_ xs: [Priority]) -> Priority? { xs.max() }\nfunc less(_ a: Priority, _ b: Priority) -> Bool { a < b }\n",
            ),
        ],
    );
    let out = build(&root, "Sources/Feed/Use.bloom", &Options::default());
    assert!(out.diagnostics.is_empty(), "{:?}", out.diagnostics);
}

/// A half-open range of a sibling's `Comparable` enum is empty by the cases' order, not by their
/// values' JS order (`"high" <= "low"`).
#[test]
fn a_comparable_enum_range_is_empty_by_case_order() {
    let root = package(
        "comparable-range",
        &[
            ("Package.bloom", MANIFEST),
            (
                "Sources/Feed/Priority.bloom",
                "public enum Priority: Comparable {\n  case low\n  case high\n}\n",
            ),
            ("Sources/Feed/Use.bloom", "func vacant() -> Bool { (Priority.low..<Priority.high).isEmpty }\n"),
        ],
    );
    let out = build(&root, "Sources/Feed/Use.bloom", &Options::default());
    assert!(out.diagnostics.is_empty(), "{:?}", out.diagnostics);
    assert!(out.code.contains("(!([\"low\", \"high\"].indexOf("), "{}", out.code);
    assert!(!out.code.contains("<= "), "{}", out.code);
}

/// A same-named private enum another file declares (read first) never lends its cases to the
/// public `Comparable` one: sorting it is refused rather than ordered by the wrong cases.
#[test]
fn a_private_enum_of_the_same_name_lends_no_order() {
    let root = package(
        "comparable-private",
        &[
            ("Package.bloom", MANIFEST),
            (
                "Sources/Feed/AHelpers.bloom",
                "private enum Priority {\n  case normal\n}\n\npublic func helper() -> Int { 1 }\n",
            ),
            (
                "Sources/Feed/ZPriority.bloom",
                "public enum Priority: Comparable {\n  case low\n  case high\n}\n",
            ),
            (
                "Sources/Feed/Use.bloom",
                "func order(_ xs: [Priority]) -> [Priority] {\n  let _ = helper()\n  return xs.sorted()\n}\n",
            ),
        ],
    );
    let out = build(&root, "Sources/Feed/Use.bloom", &Options::default());
    assert!(!out.code.contains("[\"normal\"]"), "{}", out.code);
}

/// The module's interface (what siblings' cache keys hash) says an enum is `Comparable`, so
/// dropping the conformance rechecks the files that sort it.
#[test]
fn the_interface_names_an_enums_comparable() {
    let path = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR"))
        .join("modules")
        .join("interface")
        .join("Priority.bloom");
    let with = bloom_lang::interface(
        "public enum Priority: Comparable {\n  case low\n}\n",
        &path.to_string_lossy(),
        &Options::default(),
    );
    let without = bloom_lang::interface(
        "public enum Priority {\n  case low\n}\n",
        &path.to_string_lossy(),
        &Options::default(),
    );
    assert_ne!(with, without);
}

/// The interface says a type is declared `Error`, so dropping the conformance rechecks the files
/// that pass it where an `Error` is taken (Devin on #1159).
#[test]
fn the_interface_names_an_error_conformance() {
    let path = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR"))
        .join("modules")
        .join("interface")
        .join("AppError.bloom");
    let with = bloom_lang::interface(
        "public struct AppError: Error {\n  public let message: String\n}\n",
        &path.to_string_lossy(),
        &Options::default(),
    );
    let without = bloom_lang::interface(
        "public struct AppError {\n  public let message: String\n}\n",
        &path.to_string_lossy(),
        &Options::default(),
    );
    assert_ne!(with, without);
    assert!(with.contains(": Error"), "{with}");
}

/// Two files of a module naming each other's types (an import cycle: `Pair`'s fields are a
/// `ColorRole`, and `ColorRole`'s file builds a `Pair`), the enum named as the language's token
/// set is (`ColorRole`): a third file sees one `ColorRole` whatever order they are read in.
/// The type is never the token set, and never two (theme engine, #1087's B0201 "expected
/// `ColorRole`, found `ColorRole`").
#[test]
fn an_import_cycle_keeps_a_type_one_type() {
    let root = package(
        "cycle",
        &[
            ("Package.bloom", MANIFEST),
            (
                "Sources/Feed/Contrast.bloom",
                "public struct Pair: Equatable {\n  public let roleA: ColorRole\n  public let roleB: ColorRole\n}\n",
            ),
            (
                "Sources/Feed/ColorRoles.bloom",
                "public enum ColorRole {\n  case primary\n  case onPrimary\n}\n\npublic func pairOf(_ role: ColorRole) -> Pair { Pair(roleA: role, roleB: ColorRole.onPrimary) }\n",
            ),
            (
                "Sources/Feed/ColorRole.bloom",
                "public func nearer(_ role: ColorRole) -> Bool {\n  let pair = pairOf(role)\n  return role == pair.roleA && pair.roleB == ColorRole.onPrimary\n}\n",
            ),
        ],
    );
    for file in ["ColorRole", "ColorRoles", "Contrast"] {
        let out = build(&root, &format!("Sources/Feed/{file}.bloom"), &Options::default());
        assert!(out.diagnostics.is_empty(), "{file}: {:?}", out.diagnostics);
    }
}

#[test]
fn app_modules_import_no_paths() {
    let root = package(
        "paths",
        &[
            ("Package.bloom", MANIFEST),
            ("Sources/Feed/Row.bloom", "import { useState } from \"react\"\n"),
            ("Bindings/Sentry/Sentry.bloom", "import { captureException } from \"@sentry/react-native\"\n"),
        ],
    );
    let out = build(&root, "Sources/Feed/Row.bloom", &Options::default());
    assert_eq!(codes(&out), ["B0806"]);
    let message = &out.diagnostics[0];
    assert!(message.help.as_deref().unwrap_or_default().contains("bloom bind react"), "{message:?}");
    // The migration mode keeps them, and a binding module is where they belong.
    let migrating = Options { allow_ts_imports: true, ..Options::default() };
    assert!(!codes(&build(&root, "Sources/Feed/Row.bloom", &migrating)).contains(&"B0806"));
    assert!(!codes(&build(&root, "Bindings/Sentry/Sentry.bloom", &Options::default())).contains(&"B0806"));
}

#[test]
fn a_file_outside_a_package_is_a_0x_file() {
    let root = package("loose", &[("lib/Row.bloom", "import { useState } from \"react\"\n")]);
    assert!(!codes(&build(&root, "lib/Row.bloom", &Options::default())).contains(&"B0806"));
}

#[test]
fn a_broken_manifest_is_reported_once() {
    let root = package(
        "broken",
        &[("Package.bloom", "let package = Package(name: \"Demo\")\n"), ("Sources/Demo/App.bloom", ROW)],
    );
    let out = build(&root, "Sources/Demo/App.bloom", &Options::default());
    assert_eq!(codes(&out), ["B0810"], "{:?}", out.diagnostics);
}

#[test]
fn two_files_of_a_module_share_one_namespace() {
    let root = package(
        "duplicate",
        &[("Package.bloom", MANIFEST), ("Sources/Feed/Row.bloom", ROW), ("Sources/Feed/Other.bloom", ROW)],
    );
    let out = build(&root, "Sources/Feed/Other.bloom", &Options::default());
    assert_eq!(codes(&out), ["B0807"], "{:?}", out.diagnostics);
    assert!(out.diagnostics[0].message.contains("Sources/Feed/Row.bloom"));
}

/// A `private` declaration is its file's only, as TS's file scope is: it shadows a sibling's
/// public name inside its own file, the sibling keeps its own, and a third file reads the
/// public one. Two internal or public declarations of one name stay B0807.
#[test]
fn a_private_declaration_shadows_a_sibling_in_its_own_file() {
    let public = "public struct PostActions: View {\n  let count: Int\n  var body: some View { Text(\"\\(count)\") }\n}\n";
    let local = "private struct PostActions: View {\n  let label: String\n  var body: some View { Text(label) }\n}\n\npublic struct PostItem: View {\n  var body: some View { PostActions(label: \"row\") }\n}\n";
    let third = "public struct Detail: View {\n  var body: some View { PostActions(count: 2) }\n}\n";
    let root = package(
        "private-shadow",
        &[
            ("Package.bloom", MANIFEST),
            ("Sources/Feed/PostActions.bloom", public),
            ("Sources/Feed/PostItem.bloom", local),
            ("Sources/Feed/Detail.bloom", third),
        ],
    );
    let item = build(&root, "Sources/Feed/PostItem.bloom", &Options::default());
    assert!(item.diagnostics.is_empty(), "{:?}", item.diagnostics);
    assert!(!item.code.contains("./PostActions.bloom"), "{}", item.code);
    assert!(item.code.contains("PostActions({ label: \"row\" })"), "{}", item.code);
    for file in ["Sources/Feed/PostActions.bloom", "Sources/Feed/Detail.bloom"] {
        let out = build(&root, file, &Options::default());
        assert!(out.diagnostics.is_empty(), "{file}: {:?}", out.diagnostics);
    }
    let detail = build(&root, "Sources/Feed/Detail.bloom", &Options::default());
    assert!(detail.code.contains("import { PostActions } from \"./PostActions.bloom\";"), "{}", detail.code);
    // An internal one beside the public one is still two declarations of the module's name.
    let internal = local.replace("private struct", "struct");
    let root = package(
        "internal-twice",
        &[
            ("Package.bloom", MANIFEST),
            ("Sources/Feed/PostActions.bloom", public),
            ("Sources/Feed/PostItem.bloom", &internal),
        ],
    );
    assert_eq!(codes(&build(&root, "Sources/Feed/PostItem.bloom", &Options::default())), ["B0807"]);
}

const INTERNAL_ROW: &str = "view Line(title: String) {\n  body {\n    Text(title)\n  }\n}\n";
const USES_ROW: &str =
    "public view Lines {\n  body {\n    VStack {\n      Line(title: \"One\")\n    }\n  }\n}\n";

#[test]
fn platform_files_are_alternatives_not_siblings() {
    let list = |text: &str| {
        format!(
            "public struct NotificationsList: View {{\n  let count: Int\n  var body: some View {{ Text(\"{text}\") }}\n}}\nprivate func helper() -> Int {{ 1 }}\n"
        )
    };
    let root = package(
        "platforms",
        &[
            ("Package.bloom", MANIFEST),
            ("Sources/Feed/NotificationsList.native.bloom", &list("native")),
            ("Sources/Feed/NotificationsList.web.bloom", &list("web")),
            (
                "Sources/Feed/Inbox.bloom",
                "public struct Inbox: View {\n  var body: some View { NotificationsList(count: 3) }\n}\n",
            ),
        ],
    );
    // One is compiled per platform (Metro's `.native`/`.web`), so they declare the same names.
    for file in ["Sources/Feed/NotificationsList.native.bloom", "Sources/Feed/NotificationsList.web.bloom"] {
        let out = build(&root, file, &Options::default());
        assert!(out.diagnostics.is_empty(), "{file}: {:?}", out.diagnostics);
    }
    // The module's other files import it by its base name, and Metro picks the platform's.
    let out = build(&root, "Sources/Feed/Inbox.bloom", &Options::default());
    assert!(out.diagnostics.is_empty(), "{:?}", out.diagnostics);
    assert!(out.code.contains("import { NotificationsList } from \"./NotificationsList\";"), "{}", out.code);
}

fn app(imports: &str) -> String {
    format!("{imports}\n\npublic view Home {{\n  body {{\n    Lines()\n  }}\n}}\n")
}

#[test]
fn imports_name_modules_and_see_their_public_items() {
    let root = package(
        "imports",
        &[
            ("Package.bloom", MANIFEST),
            ("Sources/Feed/Line.bloom", INTERNAL_ROW),
            ("Sources/Feed/Rows.bloom", USES_ROW),
            ("Sources/Demo/Home.bloom", &app("import Bloom\nimport Demo.Feed")),
        ],
    );
    let out = build(&root, "Sources/Demo/Home.bloom", &Options::default());
    assert!(out.diagnostics.is_empty(), "{:?}", out.diagnostics);
    assert!(out.code.contains("import { Lines } from \"../Feed/Rows.bloom\";"), "{}", out.code);

    // Not imported: the checker's "cannot find" says which import it needs.
    std::fs::write(root.join("Sources/Demo/Home.bloom"), app("import Bloom")).unwrap();
    let out = build(&root, "Sources/Demo/Home.bloom", &Options::default());
    let missing = out.diagnostics.iter().find(|d| d.code == "B0202").expect("cannot find `Lines`");
    assert_eq!(missing.help.as_deref(), Some("`Lines` is in module `Feed`: add `import Feed`"));

    // An internal item of another module.
    std::fs::write(
        root.join("Sources/Demo/Home.bloom"),
        "import Feed\n\npublic view Home {\n  body {\n    Line(title: \"x\")\n  }\n}\n",
    )
    .unwrap();
    let out = build(&root, "Sources/Demo/Home.bloom", &Options::default());
    assert_eq!(codes(&out), ["B0803"], "{:?}", out.diagnostics);
    assert_eq!(out.diagnostics[0].message, "`Line` is internal to module `Feed`");
}

#[test]
fn an_import_is_a_declared_dependency() {
    let manifest = MANIFEST.replace(".module(\"Feed\")", ".module(\"Feed\"),\n    .module(\"Posts\")");
    let root = package(
        "undeclared",
        &[
            ("Package.bloom", &manifest),
            ("Sources/Posts/Post.bloom", "public view Post {\n  body {\n    Text(\"p\")\n  }\n}\n"),
            ("Sources/Feed/Rows.bloom", "import Posts\nimport Feeds\nimport BloomRouter\nimport Feed\n"),
        ],
    );
    let out = build(&root, "Sources/Feed/Rows.bloom", &Options::default());
    let found: Vec<(&str, String)> =
        out.diagnostics.iter().map(|d| (d.code, d.help.clone().unwrap_or_default())).collect();
    assert_eq!(
        found[0],
        ("B0802", "add \"Posts\" to `.module(\"Feed\", dependencies: […])` in Package.bloom".into())
    );
    assert_eq!(found[1], ("B0801", "did you mean `Feed`?".into()));
    assert_eq!(found[2], ("B0802", "run `bloom add BloomRouter`".into()));
    assert_eq!(found[3].0, "B0801", "its own module: {found:?}");
}

const SENTRY: &str = r#"// The binding module of a JS package.
extern module "fake-sentry" {
  @extern("init") public func initialize(_ dsn: String)
  @extern("captureException") public func capture(_ message: String) -> String
  public let SDK_VERSION: String
}
"#;

const FAKE_SENTRY: &str = "export declare function init(dsn: string): void;\nexport declare function captureException(message: string): string;\nexport declare const SDK_VERSION: string;\n";

#[test]
fn a_binding_module_lowers_its_extern_module() {
    let root = package(
        "bindings",
        &[
            ("Package.bloom", MANIFEST),
            ("Bindings/Sentry/Sentry.bloom", SENTRY),
            ("node_modules/fake-sentry/index.d.ts", FAKE_SENTRY),
            (
                "node_modules/fake-sentry/package.json",
                "{ \"name\": \"fake-sentry\", \"types\": \"index.d.ts\" }",
            ),
            (
                "Sources/Demo/Report.bloom",
                "import Sentry\n\npublic func report(_ message: String) -> String {\n  initialize(\"dsn\")\n  return capture(\"\\(SDK_VERSION): \\(message)\")\n}\n",
            ),
        ],
    );
    let out = build(&root, "Bindings/Sentry/Sentry.bloom", &Options::default());
    assert!(out.diagnostics.is_empty(), "{:?}", out.diagnostics);
    assert!(
        out.code.contains("import { SDK_VERSION as __extern0$SDK_VERSION, captureException as __extern0$captureException, init as __extern0$init } from \"fake-sentry\";"),
        "{}",
        out.code
    );
    assert!(out.code.contains("export function initialize("), "{}", out.code);
    let app = build(&root, "Sources/Demo/Report.bloom", &Options::default());
    assert!(app.diagnostics.is_empty(), "{:?}", app.diagnostics);
    assert!(app.code.contains("from \"../../Bindings/Sentry/Sentry.bloom\""), "{}", app.code);
    assert!(!app.code.contains("fake-sentry"), "the app never names the JS package: {}", app.code);
}

#[test]
fn an_extern_function_has_no_body() {
    let root = package(
        "extern-body",
        &[
            ("Package.bloom", MANIFEST),
            (
                "Bindings/Sentry/Sentry.bloom",
                "extern module \"fake-sentry\" {\n  public func start() { print(\"x\") }\n  public async func flush()\n}\n",
            ),
        ],
    );
    let out = build(&root, "Bindings/Sentry/Sentry.bloom", &Options::default());
    assert!(codes(&out).starts_with(&["B0820", "B0821"]), "{:?}", out.diagnostics);
}

#[test]
fn bind_writes_a_binding_module_that_checks() {
    let dts = "export interface Options { dsn: string; tracesSampleRate?: number }\nexport declare function init(options: Options): void;\nexport declare function flush(timeout: number): Promise<boolean>;\nexport declare const SDK_VERSION: string;\n";
    let root = package(
        "bindgen",
        &[
            ("Package.bloom", MANIFEST),
            ("node_modules/fake-sentry/index.d.ts", dts),
            (
                "node_modules/fake-sentry/package.json",
                "{ \"name\": \"fake-sentry\", \"types\": \"index.d.ts\" }",
            ),
        ],
    );
    let from = root.join("Bindings/Sentry/Sentry.bloom");
    let binding = bloom_lang::bindgen::generate("fake-sentry", "6.2.0", &from, &Options::default()).unwrap();
    let text = &binding.text;
    assert!(text.contains("extern module \"fake-sentry\" {"), "{text}");
    assert!(text.contains("  public func init(_ options: Options)\n"), "{text}");
    assert!(text.contains("  public func flush(_ timeout: Double) async throws -> Bool\n"), "{text}");
    assert!(text.contains("  public let SDK_VERSION: String\n"), "{text}");
    assert!(
        text.contains("  public struct Options {\n    public var dsn: String\n    public var tracesSampleRate: Double?\n  }"),
        "{text}"
    );
    std::fs::create_dir_all(from.parent().unwrap()).unwrap();
    // `async throws` checks once `throws` functions take `try` (the surface's work).
    let checkable: String =
        text.lines().filter(|l| !l.contains("async throws")).map(|l| format!("{l}\n")).collect();
    std::fs::write(&from, checkable).unwrap();
    let out = build(&root, "Bindings/Sentry/Sentry.bloom", &Options::default());
    assert!(out.diagnostics.is_empty(), "{text}\n{:?}", out.diagnostics);
}

#[test]
fn tests_lower_onto_the_runtime() {
    let manifest = MANIFEST.replace(
        ".module(\"Feed\")",
        ".module(\"Feed\"),\n    .tests(\"FeedTests\", dependencies: [\"Feed\"])",
    );
    let root = package(
        "tests",
        &[
            ("Package.bloom", &manifest),
            ("Sources/Feed/Count.bloom", "public func double(_ n: Int) -> Int {\n  n * 2\n}\n"),
            (
                "Tests/FeedTests/CountTests.bloom",
                "import Feed\n\ntest(\"doubles\") {\n  let n = double(2)\n  #expect(n == 4)\n  #expect(n > 3)\n}\n",
            ),
            ("Sources/Feed/Stray.bloom", "test(\"misplaced\") {\n  #expect(true)\n}\n"),
        ],
    );
    let out = build(&root, "Tests/FeedTests/CountTests.bloom", &Options::default());
    assert!(
        out.diagnostics.is_empty() && out.warnings.is_empty(),
        "{:?} {:?}",
        out.diagnostics,
        out.warnings
    );
    let code = &out.code;
    assert!(code.contains("import * as __testing from \"bloom:testing\";"), "{code}");
    assert!(code.contains("__testing.expectEqual(n, 4, \"n == 4\")"), "{code}");
    assert!(code.contains("__testing.expect(n > 3, \"n > 3\")"), "{code}");
    assert!(code.contains("__testing.test(\"doubles\", __test0)"), "{code}");
    let stray = build(&root, "Sources/Feed/Stray.bloom", &Options::default());
    assert_eq!(codes(&stray), ["B0823"]);
}

#[test]
fn foreign_types_stay_in_binding_modules() {
    let root = package(
        "foreign",
        &[
            ("Package.bloom", MANIFEST),
            ("Sources/Feed/Raw.bloom", "public func raw(_ x: Foreign<\"unknown\">) -> Int {\n  1\n}\n"),
            ("Bindings/Sentry/Raw.bloom", "public func raw(_ x: Foreign<\"unknown\">) -> Int {\n  1\n}\n"),
        ],
    );
    assert_eq!(codes(&build(&root, "Sources/Feed/Raw.bloom", &Options::default())), ["B0822"]);
    assert!(build(&root, "Bindings/Sentry/Raw.bloom", &Options::default()).diagnostics.is_empty());
}

/// Swift's nested types across files and modules: `Clock.Cycle` from another module, `Cycle`
/// unqualified in another file's `extension Clock`, and the standard library's
/// `Locale.HourCycle` beside its deprecated old name.
#[test]
fn a_nested_type_is_named_by_its_path_across_files_and_self_is_implicit() {
    let root = package(
        "nested",
        &[
            ("Package.bloom", MANIFEST),
            (
                "Sources/Feed/Clock.bloom",
                "public struct Clock {\n  public let cycle: Cycle\n\n  public enum Cycle {\n    case twelve\n    case twentyFour\n  }\n}\n",
            ),
            (
                "Sources/Feed/More.bloom",
                "extension Clock {\n  public func isTwelve() -> Bool { cycle == Cycle.twelve }\n\n  public func flipped() -> Clock { Clock.of(isTwelve() ? .twentyFour : .twelve) }\n\n  public static func of(_ cycle: Cycle) -> Clock { Clock(cycle: cycle) }\n}\n",
            ),
            (
                "Sources/Feed/Label.bloom",
                "extension Clock {\n  public func label() -> String { isTwelve() && cycle == .twelve ? \"12h\" : \"24h\" }\n}\n",
            ),
            (
                "Sources/Demo/App.bloom",
                "import Feed\n\npublic func make() -> Clock.Cycle { Clock.Cycle.twelve }\n\npublic func twelve() -> Bool { Clock.of(.twelve).isTwelve() }\n\npublic func locale() -> Locale {\n  let cycle: Locale.HourCycle = Locale.HourCycle.zeroToTwentyThree\n  let old: HourCycle = .oneToTwelve\n  return Locale(identifier: \"en\", hourCycle: cycle == old ? cycle : .oneToTwelve)\n}\n",
            ),
        ],
    );
    let more = build(&root, "Sources/Feed/More.bloom", &Options::default());
    assert!(more.diagnostics.is_empty(), "{:?}", more.diagnostics);
    assert!(more.code.contains("export function Clock$$of(cycle: Clock$Cycle): Clock"), "{}", more.code);
    // Implicit `self` in an extension of a type another file declares and extends.
    let label = build(&root, "Sources/Feed/Label.bloom", &Options::default());
    assert!(label.diagnostics.is_empty(), "{:?}", label.diagnostics);
    assert!(label.code.contains("Clock$isTwelve(self) && (self.cycle === (\"twelve\"))"), "{}", label.code);
    let app = build(&root, "Sources/Demo/App.bloom", &Options::default());
    assert!(app.diagnostics.is_empty(), "{:?}", app.diagnostics);
    assert!(app.code.contains("export function make(): Clock$Cycle"), "{}", app.code);
    assert!(app.code.contains("Clock$isTwelve(Clock$$of(\"twelve\"))"), "{}", app.code);
    let [old] = app.warnings.as_slice() else { panic!("one warning: {:?}", app.warnings) };
    assert_eq!(old.code, "B0951");
    assert_eq!(old.fix.as_ref().map(|(_, text)| text.as_str()), Some("Locale.HourCycle"));
}

/// `@available(*, deprecated)` on a struct's stored property (the standard library's `PushToken.value`): each read of it outside the
/// struct, in another module or another file, is B0951 with its message; the struct's own computed property that reads it, and the
/// memberwise initializer's label, are not.
#[test]
fn a_deprecated_stored_property_warns_where_it_is_read() {
    let root = package(
        "deprecated-field",
        &[
            ("Package.bloom", MANIFEST),
            (
                "Sources/Feed/Token.bloom",
                "public struct Token {\n  @available(*, deprecated, message: \"read `address`\")\n  public let value: String\n  public let kind: String\n\n  public var address: String { \"\\(kind):\\(value)\" }\n}\n",
            ),
            ("Sources/Feed/Old.bloom", "public func oldValue(_ token: Token) -> String { token.value }\n"),
            (
                "Sources/Demo/App.bloom",
                "import Feed\n\npublic func read() -> String {\n  let token = Token(value: \"t\", kind: \"fcm\")\n  return token.address + token.value + token.kind\n}\n",
            ),
        ],
    );
    let own = build(&root, "Sources/Feed/Token.bloom", &Options::default());
    assert!(
        own.diagnostics.is_empty() && own.warnings.is_empty(),
        "{:?} {:?}",
        own.diagnostics,
        own.warnings
    );
    for file in ["Sources/Feed/Old.bloom", "Sources/Demo/App.bloom"] {
        let output = build(&root, file, &Options::default());
        assert!(output.diagnostics.is_empty(), "{file}: {:?}", output.diagnostics);
        let [warning] = output.warnings.as_slice() else {
            panic!("{file}: one warning: {:?}", output.warnings)
        };
        assert_eq!(warning.code, "B0951");
        assert_eq!(warning.message, "`value` is deprecated: read `address`");
    }
}

/// A protocol extension across files and modules: the protocol in one file, its extension in
/// another, the conformer in a third, used from another module (`post.shout()` is
/// `Titled$shout(post, Post$$Titled)`, both imported).
#[test]
fn a_protocol_extension_is_every_conformers_across_modules() {
    let root = package(
        "protocol-extensions",
        &[
            ("Package.bloom", MANIFEST),
            ("Sources/Feed/Titled.bloom", "public protocol Titled {\n  var title: String { get }\n}\n"),
            (
                "Sources/Feed/Shout.bloom",
                "extension Titled {\n  public func shout() -> String { title + \"!\" }\n}\n",
            ),
            ("Sources/Feed/Post.bloom", "public struct Post: Titled {\n  public let title: String\n}\n"),
            (
                "Sources/Demo/App.bloom",
                "import Feed\n\npublic func loud(_ post: Post) -> String { post.shout() }\n",
            ),
        ],
    );
    let shout = build(&root, "Sources/Feed/Shout.bloom", &Options::default());
    assert!(shout.diagnostics.is_empty(), "{:?}", shout.diagnostics);
    assert!(
        shout.code.contains("export function Titled$shout<Self>(self: Self, $w_Self_Titled"),
        "{}",
        shout.code
    );
    let app = build(&root, "Sources/Demo/App.bloom", &Options::default());
    assert!(app.diagnostics.is_empty(), "{:?}", app.diagnostics);
    assert!(app.code.contains("Titled$shout(post, Post$$Titled)"), "{}", app.code);
    assert!(app.code.contains("Post$$Titled } from"), "{}", app.code);
}

/// A `Foreign<"…">` alias of a TS union whose members name what its file imports (a TS type, a
/// Bloom one): the union, read with those names, so another file's `switch` on its tag narrows
/// it; and the alias's name in that file's TS (the text names what only its own file imports).
/// lang-mention-18's repro (Mention's postMenuActions).
#[test]
fn a_foreign_union_naming_imports_is_that_type_where_it_is_imported() {
    let root = package(
        "foreign-union-imports",
        &[
            ("types.ts", "export interface HydratedPost {\n  id: string;\n  text: string;\n}\n"),
            ("sources.bloom", "public struct PostSourceLink {\n  public let url: String\n}\n"),
            (
                "postMenuActions.bloom",
                "import { type HydratedPost } from \"./types\"\nimport { type PostSourceLink } from \"./sources\"\n\npublic typealias PostMenuSubmenuRows = Foreign<\"{ kind: 'lane'; post: HydratedPost } | { kind: 'sources'; sources: PostSourceLink[] }\">\n",
            ),
            (
                "PostMenu.bloom",
                "import { type PostMenuSubmenuRows } from \"./postMenuActions\"\n\npublic func rowCount(_ rows: PostMenuSubmenuRows) -> Int {\n  switch rows.kind {\n  case \"sources\": return rows.sources.enumerated().count + rows.sources[0].url.count\n  case \"lane\": return rows.post.id.count\n  default: return 0\n  }\n}\n",
            ),
        ],
    );
    let out = build(&root, "PostMenu.bloom", &Options::default());
    assert!(
        out.diagnostics.is_empty(),
        "{:?}",
        out.diagnostics.iter().map(|d| &d.rendered).collect::<Vec<_>>()
    );
    assert!(out.code.contains("rowCount(rows: PostMenuSubmenuRows)"), "{}", out.code);
    assert!(!out.code.contains("HydratedPost"), "{}", out.code);
    let declaring = build(&root, "postMenuActions.bloom", &Options::default());
    assert!(declaring.diagnostics.is_empty());
    assert!(
        declaring.code.contains("export type PostMenuSubmenuRows = ({ kind: 'lane'; post: HydratedPost }"),
        "{}",
        declaring.code
    );
}

#[test]
fn a_bloom_modules_declarations_read_as_the_module_beside_them() {
    // lang-mention-22: through a `paths` alias with TS imports allowed, `@/components/AccountBadge`
    // resolved to `AccountBadge.d.bloom.ts`, a TS function of one props object, so a labelled call
    // checked there and failed in the build, which reads `AccountBadge.bloom`. Both read the module.
    let root = package(
        "declarations-beside",
        &[
            (
                "components/AccountBadge.bloom",
                "public struct AccountBadgeProps {\n  public let isFederated: Bool\n  public let kind: String\n}\n\npublic func AccountBadge(_ props: AccountBadgeProps) -> View? {\n  props.isFederated ? Text(props.kind) : none\n}\n",
            ),
            (
                "components/AccountBadge.d.bloom.ts",
                "import type { Child } from \"@oxy.so/bloom-language\";\nexport interface AccountBadgeProps {\n  readonly isFederated: boolean;\n  readonly kind: string;\n}\nexport declare function AccountBadge(props: AccountBadgeProps): Child | undefined;\n",
            ),
            (
                "components/UserName.bloom",
                "import { AccountBadge } from \"@/components/AccountBadge\"\n\npublic func userName(_ federated: Bool) -> View? {\n  AccountBadge(isFederated: federated, kind: \"x\")\n}\n",
            ),
        ],
    );
    let mut options = Options { allow_ts_imports: true, root: Some(root.clone()), ..Options::default() };
    options.paths.insert("@/*".into(), vec!["*".into()]);
    let out = build(&root, "components/UserName.bloom", &options);
    assert!(codes(&out).contains(&"B0207"), "{:?}", out.diagnostics);
}

#[test]
fn an_added_overload_changes_the_interface_its_importers_see() {
    // #1084 r4727616509: the interface was read from the unlowered file, so adding
    // `describe(name:)` beside `describe(count:)` left it the same and a cached importer kept
    // importing `describe`, where the module now exports `describe$0$count`.
    let one = "public func describe(count: Int) -> String { \"\\(count)\" }\n";
    let two = "public func describe(name: String) -> String { name }\npublic func describe(count: Int) -> String { \"\\(count)\" }\n";
    let options = Options::default();
    let before = bloom_lang::interface(one, "Describe.bloom", &options);
    let after = bloom_lang::interface(two, "Describe.bloom", &options);
    assert_ne!(before, after);
    assert!(after.contains("describe$"), "{after}");
}

/// A module outside the package's directory (`path: "../types/Sources/Types"`, a shared package's
/// sources) reads each of its files once: a file is not its own sibling (B0807 on each
/// declaration), and a sibling's declarations are in scope.
#[test]
fn a_module_outside_the_package_reads_each_file_once() {
    let base = package(
        "outside",
        &[
            (
                "app/Package.bloom",
                "let package = Package(\n  name: \"App\",\n  targets: [\n    .app(\"App\", dependencies: [\"Types\"]),\n    .module(\"Types\", path: \"../types/Sources/Types\"),\n  ]\n)\n",
            ),
            (
                "types/Sources/Types/Post.bloom",
                "public struct Post { public let id: String\n public let author: Author }\n",
            ),
            ("types/Sources/Types/Author.bloom", "public struct Author { public let name: String }\n"),
        ],
    );
    // Checked as the app's package (`bloom check` in `app/`): its graph holds the module.
    let options = Options { package: Some(base.join("app")), ..Options::default() };
    for file in ["Post", "Author"] {
        let out = build(&base, &format!("types/Sources/Types/{file}.bloom"), &options);
        assert!(out.diagnostics.is_empty(), "{file}: {:?}", out.diagnostics);
        // Through the package's own spelling of the path, too.
        let out = build(&base, &format!("app/../types/Sources/Types/{file}.bloom"), &options);
        assert!(out.diagnostics.is_empty(), "{file} (app/..): {:?}", out.diagnostics);
    }
}
