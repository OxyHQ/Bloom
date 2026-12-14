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
    assert!(tested.status.success() && report.contains(" 0 fail") && report.contains("9 pass"), "{report}");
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
