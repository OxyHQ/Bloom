//! A newly scaffolded package runs its tests without installing a JavaScript host.
use std::{
    fs,
    path::Path,
    process::{Command, Output},
};

fn bloom(dir: &Path, args: &[&str]) -> Output {
    Command::new(env!("CARGO_BIN_EXE_bloom")).args(args).current_dir(dir).output().unwrap()
}

fn log(output: &Output) -> String {
    format!("{}{}", String::from_utf8_lossy(&output.stdout), String::from_utf8_lossy(&output.stderr))
}

#[test]
fn scaffold_runs_filtered_tests_and_reports_failures_without_installing_a_host() {
    if Command::new("bun").arg("--version").output().is_err() {
        eprintln!("Bun is unavailable; skipping the standalone runner integration");
        return;
    }
    let root = std::env::temp_dir().join(format!("bloom-standalone-tests-{}", std::process::id()));
    fs::create_dir_all(&root).unwrap();
    let new = bloom(&root, &["new", "Notes", "--template", "package-app"]);
    assert!(new.status.success(), "{}", log(&new));
    let app = root.join("Notes");
    let original = bloom(&app, &["test"]);
    assert!(original.status.success() && log(&original).contains("1 pass"), "{}", log(&original));

    let tests = app.join("Tests/NotesKitTests/MoreTests.bloom");
    fs::write(&tests, "import NotesKit\n\ntest(\"a failing assertion\") {\n  #expect(greeting(name: \"Ada\") == \"Bye\")\n}\n").unwrap();
    let filtered = bloom(&app, &["test", "greet"]);
    assert!(filtered.status.success() && log(&filtered).contains("1 pass"), "{}", log(&filtered));

    let failing = bloom(&app, &["test"]);
    let report = log(&failing);
    assert!(
        !failing.status.success()
            && report.contains("Hello, Ada!")
            && report.contains("Bye")
            && report.contains("1 fail"),
        "{report}"
    );
    assert!(!app.join("node_modules").exists());
    assert!(!app.join(".bloom/build").exists());
    fs::remove_dir_all(&root).unwrap();
}

/// A module that draws an avatar (the DOM runtime's `agent-avatar` modules, and the generated tables they import) loads in `bloom test`
/// and builds with `--renderer dom`: the runtime the CLI embeds holds every module the runtime imports (`agent-avatar-account-colors.generated`
/// was missing, and every package that draws an `AgentAvatar` failed with `Cannot find module`).
#[test]
fn a_package_that_draws_an_agent_avatar_tests_and_builds_for_the_dom() {
    if Command::new("bun").arg("--version").output().is_err() {
        eprintln!("Bun is unavailable; skipping the standalone runner integration");
        return;
    }
    let root = std::env::temp_dir().join(format!("bloom-standalone-avatars-{}", std::process::id()));
    let _ = fs::remove_dir_all(&root);
    for dir in ["Sources/Faces", "Sources/FacesCore", "Tests/FacesTests"] {
        fs::create_dir_all(root.join(dir)).unwrap();
    }
    fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Faces\",\n  platforms: [.web],\n  targets: [\n    .app(\"Faces\", dependencies: [\"FacesCore\"]),\n    .module(\"FacesCore\"),\n    .tests(\"FacesTests\", dependencies: [\"FacesCore\"]),\n  ]\n)\n",
    )
    .unwrap();
    fs::write(
        root.join("Sources/FacesCore/Gemie.bloom"),
        "public struct Gemie {\n  public var id: String\n  public var name: String\n  public var preset: String\n  public var accountColor: String? = none\n}\n\npublic func tint(_ gemie: Gemie) -> String { gemie.accountColor ?? \"none\" }\n\npublic struct Mark: View {\n  public let who: Gemie\n  public var body: some View {\n    AgentAvatar({ preset: who.preset, accountColor: who.accountColor })\n  }\n}\n",
    )
    .unwrap();
    fs::write(
        root.join("Sources/Faces/App.bloom"),
        "import FacesCore\n\npublic struct App: View {\n  public var body: some View {\n    VStack {\n      AgentAvatar({ preset: \"blue_beret\", accountColor: \"violet\" })\n      AvatarGroup([Gemie(id: \"a\", name: \"Pepe\", preset: \"blue_beret\", accountColor: \"sky\")]).layout(.conversation).size(.lg)\n    }\n  }\n}\n",
    )
    .unwrap();
    fs::write(
        root.join("Tests/FacesTests/FacesTests.bloom"),
        "import FacesCore\n\ntest(\"the account colour is the gemie's paint\") {\n  #expect(tint(Gemie(id: \"a\", name: \"Pepe\", preset: \"blue_beret\", accountColor: \"sky\")) == \"sky\")\n}\n",
    )
    .unwrap();
    let tested = bloom(&root, &["test"]);
    assert!(tested.status.success() && log(&tested).contains("1 pass"), "{}", log(&tested));
    let built = bloom(&root, &["build", "web", "--renderer", "dom"]);
    assert!(built.status.success(), "{}", log(&built));
    fs::remove_dir_all(&root).unwrap();
}

/// A module file that exists only as platform alternatives (`Where.web.bloom`, `Where.native.bloom`) is imported by its
/// base name (`./Where`): `bloom test` finds the web's (it looked for `Where.ts` and failed with `Cannot find module`).
#[test]
fn a_file_that_is_only_platform_alternatives_runs_in_bloom_test() {
    if Command::new("bun").arg("--version").output().is_err() {
        eprintln!("Bun is unavailable; skipping the standalone runner integration");
        return;
    }
    let root = std::env::temp_dir().join(format!("bloom-standalone-alternatives-{}", std::process::id()));
    let _ = fs::remove_dir_all(&root);
    for dir in ["Sources/Kit", "Tests/KitTests"] {
        fs::create_dir_all(root.join(dir)).unwrap();
    }
    fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Kit\",\n  platforms: [.android(26), .web],\n  targets: [\n    .module(\"Kit\"),\n    .tests(\"KitTests\", dependencies: [\"Kit\"]),\n  ]\n)\n",
    )
    .unwrap();
    fs::write(root.join("Sources/Kit/Where.web.bloom"), "public func place() -> String { \"web\" }\n")
        .unwrap();
    fs::write(root.join("Sources/Kit/Where.native.bloom"), "public func place() -> String { \"native\" }\n")
        .unwrap();
    fs::write(root.join("Sources/Kit/Hello.bloom"), "public func hello() -> String { \"hi \\(place())\" }\n")
        .unwrap();
    fs::write(
        root.join("Tests/KitTests/KitTests.bloom"),
        "import Kit\n\ntest(\"the web's alternative\") {\n  #expect(hello() == \"hi web\")\n}\n",
    )
    .unwrap();
    let tested = bloom(&root, &["test"]);
    assert!(tested.status.success() && log(&tested).contains("1 pass"), "{}", log(&tested));
    fs::remove_dir_all(&root).unwrap();
}

/// A module file written only for the native platforms (`NativeHost.native.bloom`, no `NativeHost.bloom` or `.web.bloom`) is
/// not part of the web's graph: `bloom test` passes instead of reading a `NativeHost.bloom` that is not there (oxy's
/// OxyNativeHost.native.bloom stopped every Mention and Gemies push with "No such file or directory").
#[test]
fn a_file_written_only_for_native_is_left_out_of_bloom_test() {
    if Command::new("bun").arg("--version").output().is_err() {
        eprintln!("Bun is unavailable; skipping the standalone runner integration");
        return;
    }
    let root = std::env::temp_dir().join(format!("bloom-standalone-native-only-{}", std::process::id()));
    let _ = fs::remove_dir_all(&root);
    for dir in ["Sources/Kit", "Tests/KitTests"] {
        fs::create_dir_all(root.join(dir)).unwrap();
    }
    fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Kit\",\n  platforms: [.android(26), .web],\n  targets: [\n    .module(\"Kit\"),\n    .tests(\"KitTests\", dependencies: [\"Kit\"]),\n  ]\n)\n",
    )
    .unwrap();
    fs::write(
        root.join("Sources/Kit/NativeHost.native.bloom"),
        "public func host() -> String { \"native\" }\n",
    )
    .unwrap();
    fs::write(root.join("Sources/Kit/Backend.native.bloom"), "public func backend() -> String { host() }\n")
        .unwrap();
    fs::write(root.join("Sources/Kit/Backend.bloom"), "public func backend() -> String { \"web\" }\n")
        .unwrap();
    fs::write(
        root.join("Tests/KitTests/KitTests.bloom"),
        "import Kit\n\ntest(\"the web's backend\") {\n  #expect(backend() == \"web\")\n}\n",
    )
    .unwrap();
    let tested = bloom(&root, &["test"]);
    assert!(tested.status.success() && log(&tested).contains("1 pass"), "{}", log(&tested));
    fs::remove_dir_all(&root).unwrap();
}

/// The standard library's secure random, raw `localStorage`, `withTimeout`, `AppLifecycle`, `Browser` and `QRCode` run in
/// `bloom test` (Bun: `crypto.getRandomValues`, memory for the raw store, no document and no window).
#[test]
fn the_sign_in_primitives_of_the_standard_library_run_in_bloom_test() {
    if Command::new("bun").arg("--version").output().is_err() {
        eprintln!("Bun is unavailable; skipping the standalone runner integration");
        return;
    }
    let root = std::env::temp_dir().join(format!("bloom-standalone-primitives-{}", std::process::id()));
    let _ = fs::remove_dir_all(&root);
    let fixture = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/primitives-package");
    for file in ["Package.bloom", "Sources/Kit/Kit.bloom", "Tests/KitTests/KitTests.bloom"] {
        let to = root.join(file);
        fs::create_dir_all(to.parent().unwrap()).unwrap();
        fs::copy(fixture.join(file), &to).unwrap();
    }
    let tested = bloom(&root, &["test"]);
    let report = log(&tested);
    assert!(tested.status.success() && report.contains(" 0 fail"), "{report}");
    fs::remove_dir_all(&root).unwrap();
}

/// The standard library's commerce pieces run in `bloom test`: `BigInt`'s exact arithmetic, rounding, decimal text, locale
/// formatting and coding as a string of digits; `seedColor`; `SessionStore` (memory off a browser); `EmbeddingPage` off a frame; `OpenerPage` off a popup;
/// `SocketIOClient`'s frames.
#[test]
fn the_commerce_pieces_of_the_standard_library_run_in_bloom_test() {
    if Command::new("bun").arg("--version").output().is_err() {
        eprintln!("Bun is unavailable; skipping the standalone runner integration");
        return;
    }
    let root = std::env::temp_dir().join(format!("bloom-standalone-commerce-{}", std::process::id()));
    let _ = fs::remove_dir_all(&root);
    let fixture = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/commerce-package");
    for file in ["Package.bloom", "Sources/Kit/Kit.bloom", "Tests/KitTests/KitTests.bloom"] {
        let to = root.join(file);
        fs::create_dir_all(to.parent().unwrap()).unwrap();
        fs::copy(fixture.join(file), &to).unwrap();
    }
    let tested = bloom(&root, &["test"]);
    let report = log(&tested);
    assert!(tested.status.success() && report.contains(" 0 fail"), "{report}");
    fs::remove_dir_all(&root).unwrap();
}

/// `#expect(a == b)` holds `none` as the language does: a struct built without a defaulted optional field equals one built with
/// `none` there (the DOM's object has no key for the one, `undefined` for the other, which the deep equal told apart), and a failure
/// still shows both sides.
#[test]
fn expect_holds_none_as_the_language_does() {
    if Command::new("bun").arg("--version").output().is_err() {
        eprintln!("Bun is unavailable; skipping the standalone runner integration");
        return;
    }
    let root = std::env::temp_dir().join(format!("bloom-standalone-equal-{}", std::process::id()));
    let _ = fs::remove_dir_all(&root);
    let files = [
        (
            "Package.bloom",
            "let package = Package(\n  name: \"Pins\",\n  platforms: [.web],\n  targets: [.module(\"Pins\"), .tests(\"PinsTests\", dependencies: [\"Pins\"])]\n)\n",
        ),
        (
            "Sources/Pins/Pins.bloom",
            "public enum Shade: Equatable {\n  case light\n  case dark\n}\n\npublic struct Pin: Equatable {\n  public let id: String\n  public var label: String? = none\n  public var shade: Shade? = none\n}\n\npublic func pins() -> [Pin] { [Pin(id: \"a\")] }\n\npublic func pin(_ label: String?) -> Pin { Pin(id: \"a\", label: label) }\n",
        ),
        (
            "Tests/PinsTests/PinsTests.bloom",
            "import Pins\n\ntest(\"an absent optional is none\") {\n  #expect(Pin(id: \"a\") == Pin(id: \"a\", label: none))\n  #expect(pins() == [Pin(id: \"a\", label: none, shade: none)])\n  #expect(Pin(id: \"a\").shade == none)\n  #expect(pin(none) == Pin(id: \"a\"))\n  #expect([pin(none)] == [Pin(id: \"a\")])\n  #expect(Pin(id: \"a\", shade: .dark).shade == Shade.dark)\n}\n",
        ),
    ];
    for (file, text) in files {
        let to = root.join(file);
        fs::create_dir_all(to.parent().unwrap()).unwrap();
        fs::write(&to, text).unwrap();
    }
    let tested = bloom(&root, &["test"]);
    let report = log(&tested);
    assert!(tested.status.success() && report.contains("1 pass") && report.contains(" 0 fail"), "{report}");
    fs::write(
        root.join("Tests/PinsTests/Unequal.bloom"),
        "import Pins\n\ntest(\"a failure shows both sides\") {\n  #expect(Pin(id: \"a\", shade: .light).shade == Shade.dark)\n}\n",
    )
    .unwrap();
    let failing = bloom(&root, &["test"]);
    let report = log(&failing);
    assert!(!failing.status.success() && report.contains("1 fail"), "{report}");
    assert!(report.contains("light") && report.contains("dark"), "{report}");
    fs::remove_dir_all(&root).unwrap();
}

/// The standard library's map clustering runs in `bloom test`: `MapClustering.items` groups the markers within its radius at a zoom,
/// keeps the selected marker apart and last, draws every marker past `maxZoom`, and `GeoBounds.around` boxes coordinates.
#[test]
fn the_map_clustering_of_the_standard_library_runs_in_bloom_test() {
    if Command::new("bun").arg("--version").output().is_err() {
        eprintln!("Bun is unavailable; skipping the standalone runner integration");
        return;
    }
    let root = std::env::temp_dir().join(format!("bloom-standalone-map-{}", std::process::id()));
    let _ = fs::remove_dir_all(&root);
    let fixture = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/map-package");
    for file in ["Package.bloom", "Sources/Places/Places.bloom", "Tests/PlacesTests/PlacesTests.bloom"] {
        let to = root.join(file);
        fs::create_dir_all(to.parent().unwrap()).unwrap();
        fs::copy(fixture.join(file), &to).unwrap();
    }
    let tested = bloom(&root, &["test"]);
    let report = log(&tested);
    assert!(tested.status.success() && report.contains(" 0 fail"), "{report}");
    fs::remove_dir_all(&root).unwrap();
}

/// The standard library's `HTML` runs in `bloom test`: markup read as a browser reads it for display, and made safe to draw (scripts,
/// handlers and active elements gone, links only http(s), mailto and tel, every remote picture through the proxy, stylesheets that could
/// run or load something unrouted dropped), held to XSS and tracking vectors.
#[test]
fn the_html_sanitizer_of_the_standard_library_runs_in_bloom_test() {
    if Command::new("bun").arg("--version").output().is_err() {
        eprintln!("Bun is unavailable; skipping the standalone runner integration");
        return;
    }
    let root = std::env::temp_dir().join(format!("bloom-standalone-html-{}", std::process::id()));
    let _ = fs::remove_dir_all(&root);
    let fixture = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/html-package");
    for file in ["Package.bloom", "Sources/Kit/Kit.bloom", "Tests/KitTests/KitTests.bloom"] {
        let to = root.join(file);
        fs::create_dir_all(to.parent().unwrap()).unwrap();
        fs::copy(fixture.join(file), &to).unwrap();
    }
    let tested = bloom(&root, &["test"]);
    let report = log(&tested);
    assert!(tested.status.success() && report.contains(" 0 fail"), "{report}");
    fs::remove_dir_all(&root).unwrap();
}

/// The standard library's file and picture pieces run in `bloom test` (Bun's Blob and `fetch`, the web's sidecars): `BlurHash` gives
/// the reference encoder's hashes and the reference decoder's pixels and draws a BMP `data:` URL; `FileWriter` writes a file a slice at a
/// time that `FileBytes` reads back a slice at a time, fetches into a file of the app's and releases.
#[test]
fn the_file_and_picture_pieces_of_the_standard_library_run_in_bloom_test() {
    if Command::new("bun").arg("--version").output().is_err() {
        eprintln!("Bun is unavailable; skipping the standalone runner integration");
        return;
    }
    let root = std::env::temp_dir().join(format!("bloom-standalone-media-{}", std::process::id()));
    let _ = fs::remove_dir_all(&root);
    let fixture = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/media-package");
    for file in ["Package.bloom", "Sources/Kit/Kit.bloom", "Tests/KitTests/KitTests.bloom"] {
        let to = root.join(file);
        fs::create_dir_all(to.parent().unwrap()).unwrap();
        fs::copy(fixture.join(file), &to).unwrap();
    }
    let tested = bloom(&root, &["test"]);
    let report = log(&tested);
    assert!(tested.status.success() && report.contains(" 0 fail") && report.contains("11 pass"), "{report}");
    fs::remove_dir_all(&root).unwrap();
}

/// The standard library's realtime pieces run in `bloom test` against a server the test plays (its own `SocketIOTransport`):
/// namespaces multiplexed over one connection with a fresh `auth` each, events by namespace, listeners and rooms that stop, a room
/// joined once for its views and again after a drop, its settle and its limit, emits that wait, acks, a refused namespace asked
/// again, a pause and a resume, the shared client; `LiveCounters`, `LiveList` and `LivePresence`.
#[test]
fn the_realtime_pieces_of_the_standard_library_run_in_bloom_test() {
    if Command::new("bun").arg("--version").output().is_err() {
        eprintln!("Bun is unavailable; skipping the standalone runner integration");
        return;
    }
    let root = std::env::temp_dir().join(format!("bloom-standalone-realtime-{}", std::process::id()));
    let _ = fs::remove_dir_all(&root);
    let fixture = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/realtime-package");
    for file in ["Package.bloom", "Sources/Wire/Wire.bloom", "Tests/WireTests/WireTests.bloom"] {
        let to = root.join(file);
        fs::create_dir_all(to.parent().unwrap()).unwrap();
        fs::copy(fixture.join(file), &to).unwrap();
    }
    let tested = bloom(&root, &["test"]);
    let report = log(&tested);
    assert!(tested.status.success() && report.contains(" 0 fail"), "{report}");
    fs::remove_dir_all(&root).unwrap();
}

/// The standard library's `AccountScope` runs in `bloom test`: a store per account, kept while another is in front and found again,
/// one made anew for each account in front, a limit of accounts, a sign-out that forgets an account or all but some, a cold boot drawn
/// for the account last in front, a store persisted per account, and a scoped client that sends nothing once its account left.
#[test]
fn the_account_scope_of_the_standard_library_runs_in_bloom_test() {
    if Command::new("bun").arg("--version").output().is_err() {
        eprintln!("Bun is unavailable; skipping the standalone runner integration");
        return;
    }
    let root = std::env::temp_dir().join(format!("bloom-standalone-account-scope-{}", std::process::id()));
    let _ = fs::remove_dir_all(&root);
    let fixture = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/account-scope-package");
    for file in ["Package.bloom", "Sources/Scope/Scope.bloom", "Tests/ScopeTests/ScopeTests.bloom"] {
        let to = root.join(file);
        fs::create_dir_all(to.parent().unwrap()).unwrap();
        fs::copy(fixture.join(file), &to).unwrap();
    }
    let tested = bloom(&root, &["test"]);
    let report = log(&tested);
    assert!(tested.status.success() && report.contains(" 0 fail"), "{report}");
    fs::remove_dir_all(&root).unwrap();
}

/// The standard library's `HapticsPreference` runs in `bloom test`: true until the person chooses, the choice kept in its store and
/// read again by the next launch's preference, applied to `Haptics.isEnabled` at once, `reset()` forgetting it; and
/// `Haptics.setEnabled`, the moment's switch, keeps nothing; and a test, as the web, has no haptics (`Haptics.isAvailable`).
#[test]
fn the_haptics_preference_of_the_standard_library_runs_in_bloom_test() {
    if Command::new("bun").arg("--version").output().is_err() {
        eprintln!("Bun is unavailable; skipping the standalone runner integration");
        return;
    }
    let root = std::env::temp_dir().join(format!("bloom-standalone-haptics-{}", std::process::id()));
    let _ = fs::remove_dir_all(&root);
    let files: &[(&str, &str)] = &[
        (
            "Package.bloom",
            "let package = Package(\n  name: \"Prefs\",\n  platforms: [.web],\n  targets: [\n    .module(\"Prefs\"),\n    .tests(\"PrefsTests\", dependencies: [\"Prefs\"]),\n  ]\n)\n",
        ),
        (
            "Sources/Prefs/Prefs.bloom",
            "public func preferenceStore() -> KeyValueStore { KeyValueStore(name: \"prefs.haptics\") }\n",
        ),
        (
            "Tests/PrefsTests/PrefsTests.bloom",
            r#"import Prefs

test("presses vibrate until the person chooses") {
  preferenceStore().clear()
  #expect(HapticsPreference(store: preferenceStore()).enabled)
}

test("the choice is kept, applied at once and read again by the next launch") {
  preferenceStore().clear()
  let preference = HapticsPreference(store: preferenceStore())
  preference.setEnabled(false)
  #expect(!preference.enabled)
  #expect(!Haptics.isEnabled)
  #expect(!HapticsPreference(store: preferenceStore()).enabled)
  preference.reset()
  #expect(preference.enabled)
  #expect(Haptics.isEnabled)
  #expect(HapticsPreference(store: preferenceStore()).enabled)
}

test("a test, as the web, has no haptics to offer") {
  #expect(!Haptics.isAvailable)
}

test("the moment's switch keeps nothing") {
  Haptics.setEnabled(false)
  #expect(!Haptics.isEnabled)
  #expect(HapticsPreference.shared.enabled)
  Haptics.setEnabled(true)
}
"#,
        ),
    ];
    for (file, text) in files {
        let to = root.join(file);
        fs::create_dir_all(to.parent().unwrap()).unwrap();
        fs::write(&to, text).unwrap();
    }
    let tested = bloom(&root, &["test"]);
    let report = log(&tested);
    assert!(tested.status.success() && report.contains("4 pass") && report.contains(" 0 fail"), "{report}");
    fs::remove_dir_all(&root).unwrap();
}

/// The standard library's `Locale.localizedString(forCurrencyCode:)` runs in `bloom test`: a currency named in the locale's language
/// (`Intl.DisplayNames` on the web), whatever the code's case, and none for a code that names no currency or is not a code.
#[test]
fn a_currency_is_named_in_the_locales_language_in_bloom_test() {
    if Command::new("bun").arg("--version").output().is_err() {
        eprintln!("Bun is unavailable; skipping the standalone runner integration");
        return;
    }
    let root = std::env::temp_dir().join(format!("bloom-standalone-currency-{}", std::process::id()));
    let _ = fs::remove_dir_all(&root);
    let files: &[(&str, &str)] = &[
        (
            "Package.bloom",
            "let package = Package(\n  name: \"Money\",\n  platforms: [.web],\n  targets: [\n    .module(\"Money\"),\n    .tests(\"MoneyTests\", dependencies: [\"Money\"]),\n  ]\n)\n",
        ),
        (
            "Sources/Money/Money.bloom",
            "public func currencyLabel(_ code: String, in locale: String) -> String {\n  Locale(identifier: locale).localizedString(forCurrencyCode: code) ?? code\n}\n",
        ),
        (
            "Tests/MoneyTests/MoneyTests.bloom",
            r#"import Money

test("a currency is named in the locale's language") {
  #expect(Locale(identifier: "en").localizedString(forCurrencyCode: "EUR") == "Euro")
  #expect(Locale(identifier: "es").localizedString(forCurrencyCode: "usd") == "dólar estadounidense")
}

test("a code that names no currency is none, and the caller shows the code") {
  #expect(Locale(identifier: "en").localizedString(forCurrencyCode: "QQQ") == none)
  #expect(Locale(identifier: "en").localizedString(forCurrencyCode: "Euro") == none)
  #expect(Locale(identifier: "en").localizedString(forCurrencyCode: "") == none)
  #expect(currencyLabel("QQQ", in: "en") == "QQQ")
}
"#,
        ),
    ];
    for (file, text) in files {
        let to = root.join(file);
        fs::create_dir_all(to.parent().unwrap()).unwrap();
        fs::write(&to, text).unwrap();
    }
    let tested = bloom(&root, &["test"]);
    let report = log(&tested);
    assert!(tested.status.success() && report.contains("2 pass") && report.contains(" 0 fail"), "{report}");
    fs::remove_dir_all(&root).unwrap();
}

/// No test loads an installed React or React Native: a module whose TypeScript imports a package from `node_modules` that imports
/// them (a theme that names React Native's `Platform`) gets the page's stand-in, past the build's own aliases. Here the installed
/// packages throw as they load, so a run that reached one fails before its first test (Mention's did, through `@oxy.so/bloom/theme`).
#[test]
fn a_test_never_loads_an_installed_react_or_react_native() {
    if Command::new("bun").arg("--version").output().is_err() {
        eprintln!("Bun is unavailable; skipping the standalone runner integration");
        return;
    }
    let root = std::env::temp_dir().join(format!("bloom-standalone-no-react-{}", std::process::id()));
    let _ = fs::remove_dir_all(&root);
    let files: &[(&str, &str)] = &[
        (
            "Package.bloom",
            "let package = Package(\n  name: \"Guard\",\n  platforms: [.web],\n  targets: [\n    .bindings(\"Theme\", npm: \"theme-package@1.0.0\"),\n    .module(\"Guard\", dependencies: [\"Theme\"]),\n    .tests(\"GuardTests\", dependencies: [\"Guard\"]),\n  ]\n)\n",
        ),
        (
            "Bindings/Theme/Theme.bloom",
            "extern module \"theme-package\" {\n  public func platformName() -> String\n}\n",
        ),
        (
            "Sources/Guard/Guard.bloom",
            "import Theme\n\npublic func platform() -> String { platformName() }\n",
        ),
        (
            "Tests/GuardTests/GuardTests.bloom",
            "import Guard\n\ntest(\"the stand-in answers\") {\n  #expect(platform() == \"web\")\n}\n",
        ),
        (
            "node_modules/theme-package/package.json",
            "{ \"name\": \"theme-package\", \"version\": \"1.0.0\", \"type\": \"module\", \"main\": \"index.js\" }\n",
        ),
        (
            "node_modules/theme-package/index.js",
            "import { Platform } from 'react-native';\nimport { useState } from 'react';\nimport { jsx } from 'react/jsx-runtime';\nexport function platformName() {\n  return typeof useState === 'function' && typeof jsx === 'function' ? Platform.OS : 'missing';\n}\n",
        ),
    ];
    for (file, text) in files {
        let to = root.join(file);
        fs::create_dir_all(to.parent().unwrap()).unwrap();
        fs::write(&to, text).unwrap();
    }
    for name in ["react", "react-native"] {
        let dir = root.join("node_modules").join(name);
        fs::create_dir_all(dir.join("jsx-runtime")).unwrap();
        let throws = format!("throw new Error('an installed {name} was loaded');\n");
        fs::write(dir.join("package.json"), format!("{{ \"name\": \"{name}\", \"main\": \"index.js\" }}\n"))
            .unwrap();
        fs::write(dir.join("index.js"), &throws).unwrap();
        fs::write(dir.join("jsx-runtime.js"), &throws).unwrap();
    }
    let tested = bloom(&root, &["test"]);
    let report = log(&tested);
    assert!(tested.status.success() && report.contains("1 pass"), "{report}");
    assert!(!report.contains("was loaded"), "{report}");
    fs::remove_dir_all(&root).unwrap();
}

/// A test reads the strings the web page shows: the package's catalogs (`Resources/Localizable`) are registered before its tests
/// run, as the page registers them, so `String(localized:)` of a key they hold is its text, a key named at run time too (oxy's
/// account screens asserted "Terms of Service" and read `legal.termsOfService.title`).
#[test]
fn a_test_reads_the_strings_of_the_package_catalogs() {
    if Command::new("bun").arg("--version").output().is_err() {
        eprintln!("Bun is unavailable; skipping the standalone runner integration");
        return;
    }
    let root = std::env::temp_dir().join(format!("bloom-standalone-catalogs-{}", std::process::id()));
    let _ = fs::remove_dir_all(&root);
    let files: &[(&str, &str)] = &[
        (
            "Package.bloom",
            "let package = Package(\n  name: \"Words\",\n  platforms: [.web],\n  targets: [\n    .module(\"Words\"),\n    .tests(\"WordsTests\", dependencies: [\"Words\"]),\n  ]\n)\n",
        ),
        (
            "Resources/Localizable/en.json",
            "{\n  \"legal.terms.title\": \"Terms of Service\",\n  \"follow.hint\": \"Follows {count} account\"\n}\n",
        ),
        (
            "Resources/Localizable/es.json",
            "{\n  \"legal.terms.title\": \"Términos del servicio\",\n  \"follow.hint\": \"Sigue a {count} cuenta\"\n}\n",
        ),
        (
            "Sources/Words/Words.bloom",
            "public func title(_ policy: String) -> String { String(localized: \"legal.\\(policy).title\") }\n\npublic func hint(_ count: Int) -> String { String(localized: \"follow.hint\", args: [\"count\": \"\\(count)\"]) }\n",
        ),
        (
            "Tests/WordsTests/WordsTests.bloom",
            "import Words\n\ntest(\"the catalog's text\") {\n  #expect(title(\"terms\") == \"Terms of Service\")\n  #expect(hint(1) == \"Follows 1 account\")\n}\n",
        ),
    ];
    for (file, text) in files {
        let to = root.join(file);
        fs::create_dir_all(to.parent().unwrap()).unwrap();
        fs::write(&to, text).unwrap();
    }
    let tested = bloom(&root, &["test"]);
    let report = log(&tested);
    assert!(tested.status.success() && report.contains("1 pass"), "{report}");
    fs::remove_dir_all(&root).unwrap();
}

/// A `@worker extern module` runs in a worker of its own: in `bloom test` its functions answer from a Bun worker (not the test's
/// thread), one worker keeps its state across calls, what it throws arrives as an error, and it opens a `SecretVault` there, the
/// test's own (Bun has no IndexedDB, so the worker's records are the test's); `bloom
/// build web` bundles it on its own as `worker-<hash>.js`, which the page's chunk names, and keeps it out of the page's chunks.
#[test]
fn a_worker_module_runs_in_its_own_worker_in_tests_and_in_the_build() {
    if Command::new("bun").arg("--version").output().is_err() {
        eprintln!("Bun is unavailable; skipping the standalone runner integration");
        return;
    }
    let root = std::env::temp_dir().join(format!("bloom-standalone-worker-{}", std::process::id()));
    let _ = fs::remove_dir_all(&root);
    let files: &[(&str, &str)] = &[
        (
            "Package.bloom",
            "let package = Package(\n  name: \"Pool\",\n  platforms: [.web],\n  targets: [\n    .app(\"Pool\", dependencies: [\"PoolKit\"]),\n    .bindings(\"PoolWeb\", npm: \"pool-web@1.0.0\"),\n    .module(\"PoolKit\", dependencies: [\"PoolWeb\"]),\n    .tests(\"PoolTests\", dependencies: [\"PoolKit\", \"PoolWeb\"]),\n  ]\n)\n",
        ),
        (
            "Bindings/PoolWeb/PoolWeb.bloom",
            "@worker extern module \"./pool\" {\n  public func add(_ a: Int, _ b: Int) async throws -> Int\n  public func thread() async throws -> String\n  public func keep(_ text: String) async throws -> Bool\n  public func kept() async throws -> String\n  public func refuse(_ why: String) async throws -> Bool\n  public func sealed(_ value: [Int]) async throws -> [Int]\n}\n",
        ),
        (
            "Bindings/PoolWeb/pool.ts",
            "import { secretVaultGet, secretVaultPut } from '@oxy.so/bloom-language/dom/secret-vault';\n\
             let held = '';\n\
             export const POOL_MARK = 'pool-module-body';\n\
             export async function add(a: number, b: number): Promise<number> { return a + b; }\n\
             export async function thread(): Promise<string> { return (globalThis as { Bun?: { isMainThread: boolean } }).Bun?.isMainThread === false ? 'worker' : 'page'; }\n\
             export async function keep(text: string): Promise<boolean> { held = text; return true; }\n\
             export async function kept(): Promise<string> { return `${held}|${POOL_MARK}`; }\n\
             export async function refuse(why: string): Promise<boolean> { throw new Error(`refused: ${why}`); }\n\
             export async function sealed(value: number[]): Promise<number[]> {\n\
             \x20 if ((await secretVaultPut('pool', 'key', value, 'thisDeviceOnly')) !== 0) return [];\n\
             \x20 return (await secretVaultGet('pool', 'key')).slice(1);\n\
             }\n",
        ),
        (
            "Sources/PoolKit/PoolKit.bloom",
            "import PoolWeb\n\npublic func sum(_ a: Int, _ b: Int) async throws -> Int { try await add(a, b) }\n",
        ),
        (
            "Sources/Pool/App.bloom",
            "import PoolKit\n\npublic struct App: View {\n  @State var total = 0\n  public var body: some View {\n    Text(\"\\(total)\")\n      .task {\n        total = (try? await sum(1, 2)) ?? 0\n      }\n  }\n}\n",
        ),
        (
            "Tests/PoolTests/PoolTests.bloom",
            "import PoolKit\nimport PoolWeb\n\n\
             test(\"a worker module answers from its worker\") {\n\
             \x20 #expect(try await sum(20, 22) == 42)\n\
             \x20 #expect(try await thread() == \"worker\")\n\
             \x20 #expect(try await keep(\"held\"))\n\
             \x20 #expect(try await kept() == \"held|pool-module-body\")\n\
             \x20 #expect(try await sealed([1, 2, 255]) == [1, 2, 255])\n\
             \x20 var message = \"\"\n\
             \x20 do {\n\
             \x20   let _ = try await refuse(\"no\")\n\
             \x20 } catch {\n\
             \x20   message = error.localizedDescription\n\
             \x20 }\n\
             \x20 #expect(message.contains(\"refused: no\"))\n\
             \x20 let vault = SecretVault(name: \"page\")\n\
             \x20 try await vault.put([7, 8], for: \"k\")\n\
             \x20 #expect(try await vault.get(\"k\") == [7, 8])\n\
             \x20 #expect(try await SecretVault(name: \"pool\").get(\"key\") == [1, 2, 255])\n\
             }\n",
        ),
    ];
    for (file, text) in files {
        let to = root.join(file);
        fs::create_dir_all(to.parent().unwrap()).unwrap();
        fs::write(&to, text).unwrap();
    }
    let tested = bloom(&root, &["test"]);
    assert!(tested.status.success() && log(&tested).contains("1 pass"), "{}", log(&tested));
    // `bloom-worker:./pool` is the build's to make, typed by the block: no warning that its declarations are missing.
    assert!(!log(&tested).contains("B0602"), "{}", log(&tested));
    let built = bloom(&root, &["build", "web", "--renderer", "dom"]);
    assert!(built.status.success(), "{}", log(&built));
    let dist = root.join(".bloom/dist/web");
    let mut workers = Vec::new();
    let mut page = String::new();
    for entry in fs::read_dir(&dist).unwrap().flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        if !name.ends_with(".js") {
            continue;
        }
        let text = fs::read_to_string(entry.path()).unwrap();
        if name.starts_with("worker-") {
            workers.push((name, text));
        } else {
            page.push_str(&text);
        }
    }
    assert_eq!(workers.len(), 1, "one worker script: {workers:?}");
    let (name, script) = &workers[0];
    assert!(script.contains("pool-module-body"), "the worker script holds the module: {script}");
    assert!(page.contains(name.as_str()), "the page's chunk names {name}");
    assert!(!page.contains("pool-module-body"), "the module stays out of the page's chunks");
    fs::remove_dir_all(&root).unwrap();
}

/// A worker module seals what it holds under an `IsolatedKey` and the page never sees it: in `bloom test` the module makes the key
/// in its worker, seals and opens there (a round trip), the key it reads back is a non-extractable `CryptoKey` (`exportKey`
/// refuses it), a wrong context fails with `IsolatedKeyError.wrongKey` caught by type on the page's side (a thrown Bloom error
/// crosses the worker as itself), and the key outlives the worker: after the worker dies, a new one (with fresh module state) opens
/// what the first sealed, as a reload would.
#[test]
fn an_isolated_key_seals_in_its_worker_and_outlives_it() {
    if Command::new("bun").arg("--version").output().is_err() {
        eprintln!("Bun is unavailable; skipping the standalone runner integration");
        return;
    }
    let root = std::env::temp_dir().join(format!("bloom-standalone-isolated-key-{}", std::process::id()));
    let _ = fs::remove_dir_all(&root);
    let files: &[(&str, &str)] = &[
        (
            "Package.bloom",
            r#"let package = Package(
  name: "Sealer",
  platforms: [.web],
  targets: [
    .bindings("SealerWeb", npm: "sealer-web@1.0.0"),
    .module("Sealer", dependencies: ["SealerWeb"]),
    .tests("SealerTests", dependencies: ["Sealer", "SealerWeb"]),
  ]
)
"#,
        ),
        (
            "Bindings/SealerWeb/SealerWeb.bloom",
            r#"@worker extern module "./sealer" {
  public func makeKey(_ name: String) async throws -> Bool
  public func sealText(_ name: String, _ text: String) async throws -> [Int]
  public func openText(_ name: String, _ sealed: [Int], _ context: String) async throws -> String
  public func exportable(_ name: String) async throws -> Bool
  public func mark(_ text: String) async throws -> String
  public func die() async throws -> Bool
}
"#,
        ),
        (
            "Bindings/SealerWeb/sealer.ts",
            r#"import { createIsolatedKey, openWithIsolatedKey, sealWithIsolatedKey } from '@oxy.so/bloom-language/dom/isolated-key';
import { secretVaultRecords } from '@oxy.so/bloom-language/dom/secret-vault';
let held = '';
export async function makeKey(name: string): Promise<boolean> { await createIsolatedKey(name); return true; }
export async function sealText(name: string, text: string): Promise<number[]> {
  return [...(await sealWithIsolatedKey(name, new TextEncoder().encode(text), 'state'))];
}
export async function openText(name: string, sealed: number[], context: string): Promise<string> {
  return new TextDecoder().decode(await openWithIsolatedKey(name, new Uint8Array(sealed), context));
}
export async function exportable(name: string): Promise<boolean> {
  const key = await secretVaultRecords().isolatedKey(name);
  if (!key || key.extractable) return true;
  try { await crypto.subtle.exportKey('raw', key); return true; } catch { return false; }
}
export async function mark(text: string): Promise<string> { const before = held; held = text; return before; }
export async function die(): Promise<boolean> {
  setTimeout(() => { throw new Error('the worker dies'); }, 0);
  return new Promise(() => {});
}
"#,
        ),
        (
            "Sources/Sealer/Sealer.bloom",
            "import SealerWeb\n\npublic func sealerKey() -> IsolatedKey { IsolatedKey(name: \"sealer.state\") }\n",
        ),
        (
            "Tests/SealerTests/SealerTests.bloom",
            r#"import Sealer
import SealerWeb

test("an isolated key seals in its worker and outlives it") {
  #expect(try await makeKey("sealer.state"))
  let sealed = try await sealText("sealer.state", "the engine's state")
  #expect(try await openText("sealer.state", sealed, "state") == "the engine's state")
  #expect(!(try await exportable("sealer.state")))
  var typed = false
  do {
    let _ = try await openText("sealer.state", sealed, "another context")
  } catch IsolatedKeyError.wrongKey {
    typed = true
  }
  #expect(typed)
  #expect(try await sealerKey().exists())
  #expect(try await mark("first worker") == "")
  var died = false
  do {
    let _ = try await die()
  } catch {
    died = true
  }
  #expect(died)
  #expect(try await mark("second worker") == "")
  #expect(try await openText("sealer.state", sealed, "state") == "the engine's state")
}
"#,
        ),
    ];
    for (file, text) in files {
        let to = root.join(file);
        fs::create_dir_all(to.parent().unwrap()).unwrap();
        fs::write(&to, text).unwrap();
    }
    let tested = bloom(&root, &["test"]);
    assert!(tested.status.success() && log(&tested).contains("1 pass"), "{}", log(&tested));
    fs::remove_dir_all(&root).unwrap();
}
