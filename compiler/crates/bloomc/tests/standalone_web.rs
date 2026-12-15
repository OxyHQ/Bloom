//! A new app's normal build must run in an empty directory without installing a host.
use std::fs;
use std::path::Path;
use std::process::{Command, Output};

fn bloom(dir: &Path, args: &[&str]) -> Output {
    Command::new(env!("CARGO_BIN_EXE_bloom")).current_dir(dir).args(args).output().unwrap()
}

/// A new app written with the hand-written routes instead of file routes (ADR 0010): no `routes:`, no `app/` folder.
fn hand_written_routes(app: &Path, name: &str) {
    let manifest = fs::read_to_string(app.join("Package.bloom")).unwrap().replace(", routes: \"app\"", "");
    fs::write(app.join("Package.bloom"), manifest).unwrap();
    fs::remove_dir_all(app.join(format!("Sources/{name}/app"))).unwrap();
}

#[test]
fn standalone_app_builds_a_dom_entry_point_without_installing_a_host() {
    let dir = std::env::temp_dir().join(format!("bloom-default-web-{}", std::process::id()));
    fs::create_dir_all(&dir).unwrap();
    let app = dir.join("OxyStarter");
    if app.exists() {
        fs::remove_dir_all(&app).unwrap();
    }
    let new = bloom(&dir, &["new", "OxyStarter", "--template", "package-app"]);
    assert!(new.status.success(), "{}", String::from_utf8_lossy(&new.stderr));
    let build = bloom(&app, &["build", "web"]);
    assert!(build.status.success(), "{}", String::from_utf8_lossy(&build.stderr));
    let dist = app.join(".bloom/dist/web");
    assert!(fs::read_to_string(dist.join("index.html")).unwrap().contains("entry.js"));
    // The app's screen, in the entry or (a route's) in a chunk of its own.
    let js: String = fs::read_dir(&dist)
        .unwrap()
        .flatten()
        .filter(|e| e.path().extension().is_some_and(|x| x == "js"))
        .map(|e| fs::read_to_string(e.path()).unwrap())
        .collect();
    assert!(js.contains("OxyStarter"));
    for path in ["node_modules", "package.json", ".bloom/build/package.json", ".bloom/build/node_modules"] {
        assert!(!app.join(path).exists(), "{path} leaked into the standalone build");
    }
    let invalid = bloom(&app, &["build", "web", "--renderer", "react"]);
    assert!(!invalid.status.success());
    assert!(String::from_utf8_lossy(&invalid.stderr).contains("only renderer"));
    fs::remove_dir_all(dir).unwrap();
}

/// A second build compiles nothing it compiled before (`.bloom/cache/dom/`) and writes the same page; an edit compiles
/// again what reads the file.
#[test]
fn a_second_dom_build_compiles_only_what_changed() {
    let dir = std::env::temp_dir().join(format!("bloom-dom-cache-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    let new = bloom(&dir, &["new", "Again", "--template", "package-app"]);
    assert!(new.status.success(), "{}", String::from_utf8_lossy(&new.stderr));
    let app = dir.join("Again");
    let first = bloom(&app, &["build", "web"]);
    assert!(first.status.success(), "{}", String::from_utf8_lossy(&first.stderr));
    let entry = fs::read_to_string(app.join(".bloom/dist/web/entry.js")).unwrap();
    let second = bloom(&app, &["build", "web"]);
    let said = String::from_utf8_lossy(&second.stderr).into_owned();
    assert!(second.status.success() && said.contains("bloom: web: compiled 0 of"), "{said}");
    assert_eq!(fs::read_to_string(app.join(".bloom/dist/web/entry.js")).unwrap(), entry);
    let file = app.join("Sources/Again/App.bloom");
    let text = fs::read_to_string(&file).unwrap();
    fs::write(&file, text.replacen("public struct App", "// An edit.\npublic struct App", 1)).unwrap();
    let third = bloom(&app, &["build", "web"]);
    let said = String::from_utf8_lossy(&third.stderr).into_owned();
    assert!(third.status.success() && !said.contains("compiled 0 of"), "{said}");
    fs::remove_dir_all(dir).unwrap();
}

/// An app that keeps its settings, localizes its text and names a web alternative of a file builds for
/// the DOM in an empty directory: no `node_modules` above it, no symlink to the language, no React.
#[test]
fn a_dom_build_resolves_the_text_helpers_the_stores_the_alternatives_and_the_catalogs_by_itself() {
    let dir = std::env::temp_dir().join(format!("bloom-dom-isolated-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    let new = bloom(&dir, &["new", "Notes", "--template", "package-app"]);
    assert!(new.status.success(), "{}", String::from_utf8_lossy(&new.stderr));
    let app = dir.join("Notes");
    fs::remove_dir_all(app.join("Tests")).ok();
    let manifest = fs::read_to_string(app.join("Package.bloom")).unwrap();
    let kept: Vec<&str> = manifest.lines().filter(|l| !l.contains(".tests(")).collect();
    fs::write(app.join("Package.bloom"), kept.join("\n") + "\n").unwrap();
    fs::write(
        app.join("Sources/Notes/App.bloom"),
        "public struct App: View {\n  public var body: some View {\n    VStack {\n      Text(String(localized: \"greeting\"))\n      Text(Settings.theme)\n      Text(Remembered.theme)\n    }\n  }\n}\n",
    )
    .unwrap();
    // A file of the app's with a web alternative (the default one reaches the device's stores), and one
    // with none that keeps its value in the standard library's `KeyValueStore`.
    fs::write(
        app.join("Sources/Notes/Settings.bloom"),
        "public enum Settings {\n  public static var theme: String { KeyValueStore(name: \"native-only\").string(\"theme\") ?? \"native\" }\n}\n",
    )
    .unwrap();
    fs::write(
        app.join("Sources/Notes/Settings.web.bloom"),
        "public enum Settings {\n  public static var theme: String { \"web alternative\" }\n}\n",
    )
    .unwrap();
    fs::write(
        app.join("Sources/Notes/Remembered.bloom"),
        "public enum Remembered {\n  public static var theme: String { KeyValueStore(name: \"settings\").string(\"theme\") ?? \"light\" }\n}\n",
    )
    .unwrap();
    fs::create_dir_all(app.join("Resources/Localizable")).unwrap();
    fs::write(app.join("Resources/Localizable/en.json"), "{\"greeting\": \"Hello from the catalog\"}\n")
        .unwrap();
    let build = bloom(&app, &["build", "web", "--renderer", "dom"]);
    assert!(build.status.success(), "{}", String::from_utf8_lossy(&build.stderr));
    let js = fs::read_to_string(app.join(".bloom/dist/web/entry.js")).unwrap();
    // The catalog is a file of its own the page loads before it draws (not in the entry), the file's web alternative is
    // the file, and the store is `localStorage`.
    let locales: Vec<_> = fs::read_dir(app.join(".bloom/dist/web/locales")).unwrap().flatten().collect();
    assert_eq!(locales.len(), 1, "one catalog file per locale");
    let catalog = fs::read_to_string(locales[0].path()).unwrap();
    assert!(catalog.contains("Hello from the catalog"), "{catalog}");
    let name = locales[0].file_name().to_string_lossy().into_owned();
    assert!(name.starts_with("en.") && name.ends_with(".json"), "{name}");
    assert!(!js.contains("Hello from the catalog"), "the catalog is in the entry");
    // The page's head names it (and the entry reads where it is from the head: the strings are split once the bundle is written).
    let page = fs::read_to_string(app.join(".bloom/dist/web/index.html")).unwrap();
    assert!(page.contains(&format!("locales/{name}")) && page.contains("__bloomCatalog"), "{page}");
    // The interface language the server asked for comes first, before the last choice and the device's.
    assert!(
        page.find("data-bloom-ui-lang").unwrap() < page.find("bloom.locale").unwrap(),
        "the page's head does not ask for the served interface language first"
    );
    assert!(js.contains("__bloomCatalogSources"), "the entry does not read where the strings are");
    assert!(
        js.contains("web alternative") && !js.contains("native-only"),
        "the web alternative was not taken"
    );
    assert!(js.contains("localStorage"), "the stores have no web backend");
    for path in ["node_modules", "package.json"] {
        assert!(!app.join(path).exists(), "{path} leaked into the build");
    }
    // The language's text helpers are the compiler's own copy, beside the runtime.
    assert!(app.join(".bloom/build-dom/.bloom/dom/text/text.ts").is_file());
    fs::remove_dir_all(dir).unwrap();
}

/// `App(version:, build:)` of Package.bloom is what `Bundle.main` reads on the web too: the build's entry
/// hands it to the runtime, so the app keeps no second copy of its version.
#[test]
fn the_dom_build_gives_the_app_its_version_and_build() {
    let dir = std::env::temp_dir().join(format!("bloom-dom-version-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    let new = bloom(&dir, &["new", "Versioned", "--template", "package-app"]);
    assert!(new.status.success(), "{}", String::from_utf8_lossy(&new.stderr));
    let app = dir.join("Versioned");
    fs::remove_dir_all(app.join("Tests")).ok();
    let manifest = fs::read_to_string(app.join("Package.bloom")).unwrap();
    let kept: Vec<&str> = manifest.lines().filter(|l| !l.contains(".tests(")).collect();
    let manifest = kept.join("\n").replace(
        "  targets: [",
        "  app: App(id: \"ai.test.versioned\", version: \"2.3.4\", build: 2304, displayName: \"Versioned\"),\n  targets: [",
    );
    fs::write(app.join("Package.bloom"), manifest + "\n").unwrap();
    fs::write(
        app.join("Sources/Versioned/App.bloom"),
        "public struct App: View {\n  public var body: some View {\n    Text(\"v\\(Bundle.main.version) b\\(Bundle.main.build)\")\n  }\n}\n",
    )
    .unwrap();
    let build = bloom(&app, &["build", "web", "--renderer", "dom"]);
    assert!(build.status.success(), "{}", String::from_utf8_lossy(&build.stderr));
    let js = fs::read_to_string(app.join(".bloom/dist/web/entry.js")).unwrap();
    assert!(js.contains("2.3.4") && js.contains("2304"), "the entry does not hand the runtime the version");
    // The Android manifest holds the same declaration (what `Bundle.main` reads there).
    let android = bloom(&app, &["build", "android", "--generate"]);
    assert!(android.status.success(), "{}", String::from_utf8_lossy(&android.stderr));
    let gradle = fs::read_to_string(app.join(".bloom/native/android/app/build.gradle.kts")).unwrap();
    assert!(gradle.contains("versionCode = 2304") && gradle.contains("versionName = \"2.3.4\""), "{gradle}");
    let kotlin = fs::read_to_string(
        app.join(".bloom/native/android/app/src/main/kotlin/bloom/versioned/versioned/App.kt"),
    )
    .unwrap();
    assert!(kotlin.contains("Bundle__main.version") && kotlin.contains("Bundle__main.build"), "{kotlin}");
    assert!(
        app.join(".bloom/native/android/app/src/main/kotlin/so/oxy/bloom/std/BundleExterns.kt").is_file()
    );
    fs::remove_dir_all(dir).unwrap();
}

/// An app's `NavigationStack` on the DOM: the build gives the entry the route table of its `Routable`
/// enum and bundles the runtime's navigator in place of the standard library's React one.
#[test]
fn the_dom_build_draws_a_navigation_stack_over_the_browsers_history() {
    let dir = std::env::temp_dir().join(format!("bloom-dom-stack-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    let new = bloom(&dir, &["new", "Stacked", "--template", "package-app"]);
    assert!(new.status.success(), "{}", String::from_utf8_lossy(&new.stderr));
    let app = dir.join("Stacked");
    hand_written_routes(&app, "Stacked");
    fs::remove_dir_all(app.join("Tests")).ok();
    let manifest = fs::read_to_string(app.join("Package.bloom")).unwrap();
    let kept: Vec<&str> = manifest.lines().filter(|l| !l.contains(".tests(")).collect();
    fs::write(app.join("Package.bloom"), kept.join("\n") + "\n").unwrap();
    fs::write(
        app.join("Sources/Stacked/App.bloom"),
        "public enum Route: Routable {\n  case home\n  case detail(id: String)\n}\n\npublic struct App: View {\n  public var body: some View {\n    NavigationStack(root: Route.home) { route in\n      switch route {\n      case .home: Home()\n      case let .detail(id): Text(\"detail \\(id)\").title(\"Detail\")\n      }\n    }\n  }\n}\n\nstruct Home: View {\n  var body: some View {\n    Button(\"Open\").onPress { push(Route.detail(id: \"7\")) }.title(\"Home\")\n  }\n}\n",
    )
    .unwrap();
    let build = bloom(&app, &["build", "web", "--renderer", "dom"]);
    assert!(build.status.success(), "{}", String::from_utf8_lossy(&build.stderr));
    let entry = fs::read_to_string(app.join(".bloom/build-dom/entry.ts")).unwrap();
    assert!(
        entry.contains("installRoutes({\"root\":\"home\",\"routes\":{\"detail\":[{\"label\":\"id\",\"type\":\"String\"}],\"home\":[]},\"tabs\":[]}, {})"),
        "{entry}"
    );
    let js = fs::read_to_string(app.join(".bloom/dist/web/entry.js")).unwrap();
    assert!(
        js.contains("bl-navigation-stack") && js.contains("popstate"),
        "the DOM's navigator was not bundled"
    );
    assert!(!js.contains("expo-router"), "the React navigator was bundled");
    fs::remove_dir_all(dir).unwrap();
}

/// A `NavigationStack` with `tabs:` and an `action:` on the DOM: the entry imports the glyphs of the icons they
/// name (outline and filled) and hands the navigator their paths, so the bar draws from Bloom's set.
#[test]
fn the_dom_build_draws_the_tab_bar_with_the_glyphs_of_its_icons() {
    let dir = std::env::temp_dir().join(format!("bloom-dom-tabs-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    let new = bloom(&dir, &["new", "Tabbed", "--template", "package-app"]);
    assert!(new.status.success(), "{}", String::from_utf8_lossy(&new.stderr));
    let app = dir.join("Tabbed");
    hand_written_routes(&app, "Tabbed");
    fs::remove_dir_all(app.join("Tests")).ok();
    let manifest = fs::read_to_string(app.join("Package.bloom")).unwrap();
    let kept: Vec<&str> = manifest.lines().filter(|l| !l.contains(".tests(")).collect();
    fs::write(app.join("Package.bloom"), kept.join("\n") + "\n").unwrap();
    fs::write(
        app.join("Sources/Tabbed/App.bloom"),
        "public enum Route: Routable {\n  case home\n  case search\n  case compose\n}\n\npublic struct App: View {\n  let titleOfHome = \"Home\"\n  public var body: some View {\n    NavigationStack(\n      root: Route.home,\n      tabs: [\n        Tab(route: Route.home, title: titleOfHome, icon: \"home\"),\n        Tab(route: Route.search, title: \"Search\", icon: \"search\"),\n      ],\n      action: FAB(Icon(.add)).label(\"Compose\").onPress { push(Route.compose) },\n    ) { route in\n      switch route {\n      case .home: Text(\"home\").title(\"Home\")\n      case .search: Text(\"search\").title(\"Search\")\n      case .compose: Text(\"compose\").title(\"Compose\")\n      }\n    }\n  }\n}\n",
    )
    .unwrap();
    let build = bloom(&app, &["build", "web", "--renderer", "dom"]);
    assert!(build.status.success(), "{}", String::from_utf8_lossy(&build.stderr));
    let entry = fs::read_to_string(app.join(".bloom/build-dom/entry.ts")).unwrap();
    assert!(
        entry.contains(
            "import { GlyphMetaHomeprism, GlyphMetaHomeprismFill, GlyphRemixSearch, GlyphRemixSearchFill }"
        ),
        "{entry}"
    );
    assert!(
        entry.contains("\"home\": [GlyphMetaHomeprism, GlyphMetaHomeprismFill]")
            && !entry.contains("\"add\": ["),
        "{entry}"
    );
    let js = fs::read_to_string(app.join(".bloom/dist/web/entry.js")).unwrap();
    assert!(js.contains("bl-bottom-bar") && js.contains("bl-navigation-tabs"), "the tab bar was not bundled");
    fs::remove_dir_all(dir).unwrap();
}

/// `BottomBar(tabs)`: a bar handed its tabs as a list (the one declaration an app gives its stack's tabs too) draws each by the glyph the
/// build imports for the icon's name, wherever the `Tab(…)` is written.
#[test]
fn the_dom_build_draws_a_bottom_bar_from_a_list_of_tabs() {
    let dir = std::env::temp_dir().join(format!("bloom-dom-bar-list-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    let new = bloom(&dir, &["new", "Barred", "--template", "package-app"]);
    assert!(new.status.success(), "{}", String::from_utf8_lossy(&new.stderr));
    let app = dir.join("Barred");
    hand_written_routes(&app, "Barred");
    fs::remove_dir_all(app.join("Tests")).ok();
    let manifest = fs::read_to_string(app.join("Package.bloom")).unwrap();
    let kept: Vec<&str> = manifest.lines().filter(|l| !l.contains(".tests(")).collect();
    fs::write(app.join("Package.bloom"), kept.join("\n") + "\n").unwrap();
    fs::write(
        app.join("Sources/Barred/App.bloom"),
        "public enum Route: Routable {\n  case home\n}\n\n/// The bar's destinations, declared once (a stack's tabs elsewhere take the same list).\nfunc barTabs() -> [Tab<String>] {\n  [\n    Tab(route: \"home\", title: \"Home\", icon: \"home\"),\n    Tab(route: \"alerts\", title: \"Alerts\", icon: \"notification3\"),\n  ]\n}\n\npublic struct App: View {\n  @State private var selected = \"home\"\n  public var body: some View {\n    NavigationStack(root: Route.home) { route in\n      BottomBar(barTabs())\n        .selection($selected)\n        .action(FAB(Icon(.quillPen)).label(\"New post\"))\n    }\n  }\n}\n",
    )
    .unwrap();
    let build = bloom(&app, &["build", "web", "--renderer", "dom"]);
    assert!(build.status.success(), "{}", String::from_utf8_lossy(&build.stderr));
    let entry = fs::read_to_string(app.join(".bloom/build-dom/entry.ts")).unwrap();
    assert!(
        entry.contains("\"notification3\": [GlyphMetaThreadsLike, GlyphMetaThreadsLikeFill]"),
        "the glyph of a tab written outside the stack was not imported: {entry}"
    );
    let module = fs::read_dir(app.join(".bloom/build-dom"))
        .unwrap()
        .filter_map(|e| e.ok())
        .flat_map(|e| walk(&e.path()))
        .filter(|p| p.extension().is_some_and(|x| x == "ts"))
        .map(|p| fs::read_to_string(p).unwrap_or_default())
        .find(|text| text.contains("function barTabs()"))
        .unwrap_or_else(|| panic!("no module draws the bar under {}", app.display()));
    assert!(module.contains("...$barTabs(() => barTabs())"), "{module}");
    let js = fs::read_to_string(app.join(".bloom/dist/web/entry.js")).unwrap();
    assert!(js.contains("bl-bottom-bar"), "the bar was not bundled");
    fs::remove_dir_all(dir).unwrap();
}

/// Every file under `path` (itself when it is one).
fn walk(path: &Path) -> Vec<std::path::PathBuf> {
    if path.is_dir() {
        fs::read_dir(path)
            .map(|d| d.filter_map(|e| e.ok()).flat_map(|e| walk(&e.path())).collect())
            .unwrap_or_default()
    } else {
        vec![path.to_path_buf()]
    }
}

/// `.colorPreset`, `.colorScope` and `.seed` on the DOM (they were B0960): the page carries the presets and the
/// seed engine, a preset's token is the name Bloom's colour engine knows it by (`forest-fire`), and a scope is the
/// view's. The palette is solved where the page runs, by Bloom's own engine.
#[test]
fn the_dom_build_draws_a_views_colour_preset_scheme_and_seed() {
    let dir = std::env::temp_dir().join(format!("bloom-dom-theme-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    let new = bloom(&dir, &["new", "Themed", "--template", "package-app"]);
    assert!(new.status.success(), "{}", String::from_utf8_lossy(&new.stderr));
    let app = dir.join("Themed");
    fs::remove_dir_all(app.join("Tests")).ok();
    let manifest = fs::read_to_string(app.join("Package.bloom")).unwrap();
    let kept: Vec<&str> = manifest.lines().filter(|l| !l.contains(".tests(")).collect();
    fs::write(app.join("Package.bloom"), kept.join("\n") + "\n").unwrap();
    fs::write(
        app.join("Sources/Themed/App.bloom"),
        "public struct App: View {\n  public var body: some View {\n    VStack {\n      Text(\"a\")\n      Text(\"b\").colorScope(.dark).seed(\"#ff5500\")\n    }\n    .colorPreset(.forestFire)\n    .colorScope(nil)\n  }\n}\n",
    )
    .unwrap();
    let build = bloom(&app, &["build", "web", "--renderer", "dom"]);
    assert!(build.status.success(), "{}", String::from_utf8_lossy(&build.stderr));
    let module = fs::read_to_string(app.join(".bloom/build-dom/Sources/Themed/App.bloom.ts")).unwrap();
    assert!(module.contains("m$colorPreset(") && module.contains("\"forest-fire\""), "{module}");
    assert!(
        module.contains("m$colorScope(") && module.contains("\"dark\"") && module.contains("undefined"),
        "{module}"
    );
    assert!(module.contains("m$seed(Text(\"b\")") || module.contains("m$seed("), "{module}");
    let js = fs::read_to_string(app.join(".bloom/dist/web/entry.js")).unwrap();
    assert!(
        js.contains("data-bloom-scope-style") && js.contains("forest-fire"),
        "the colour engine was not bundled"
    );
    fs::remove_dir_all(dir).unwrap();
}

/// `App(fonts:)` is the web's as well as Android's: the app's own faces are copied to `fonts/` and declared in the page's
/// stylesheet (the text face always, the display face where the page names it), and an app that packs none declares none
/// where no Bloom install is found.
#[test]
fn the_dom_build_declares_the_fonts_the_app_packs() {
    let dir = std::env::temp_dir().join(format!("bloom-dom-fonts-app-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    let new = bloom(&dir, &["new", "Faces", "--template", "package-app"]);
    assert!(new.status.success(), "{}", String::from_utf8_lossy(&new.stderr));
    let app = dir.join("Faces");
    fs::remove_dir_all(app.join("Tests")).ok();
    let faces = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/assets/fonts");
    fs::create_dir_all(app.join("Resources/Fonts")).unwrap();
    for file in ["InterVariable.ttf", "BlomusModernus-Regular.ttf", "BlomusModernus-Bold.ttf"] {
        fs::copy(faces.join(file), app.join("Resources/Fonts").join(file)).unwrap();
    }
    fs::write(
        app.join("Sources/Faces/App.bloom"),
        "public struct App: View {\n  public var body: some View {\n    VStack {\n      Text(\"Hey, night owl\").font(.display4)\n      Text(\"What's keeping you up?\")\n    }\n  }\n}\n",
    )
    .unwrap();
    let manifest = fs::read_to_string(app.join("Package.bloom")).unwrap();
    let kept: Vec<&str> = manifest.lines().filter(|l| !l.contains(".tests(")).collect();
    let plain = kept.join("\n") + "\n";
    let build = bloom(&app, &["build", "web", "--renderer", "dom"]);
    assert!(build.status.success(), "{}", String::from_utf8_lossy(&build.stderr));
    let css = fs::read_to_string(app.join(".bloom/dist/web/bloom.css")).unwrap();
    // Where nothing packs a face, the text face is Bloom's own (the compiler carries it), and the display face is not
    // declared until a text uses it.
    assert!(
        css.contains("font-family:Inter;src:url(InterVariable.woff2) format('woff2')"),
        "{}",
        &css[..400.min(css.len())]
    );
    let packed = plain.replacen(
        "targets:",
        "app: App(fonts: [\"Resources/Fonts/InterVariable.ttf\", \"Resources/Fonts/BlomusModernus-Regular.ttf\", \"Resources/Fonts/BlomusModernus-Bold.ttf\"]),\n  targets:",
        1,
    );
    assert_ne!(packed, plain, "the manifest has targets: to put the app before");
    fs::write(app.join("Package.bloom"), packed).unwrap();
    let build = bloom(&app, &["build", "web", "--renderer", "dom"]);
    assert!(build.status.success(), "{}", String::from_utf8_lossy(&build.stderr));
    let dist = app.join(".bloom/dist/web");
    let css = fs::read_to_string(dist.join("bloom.css")).unwrap();
    // The packed faces are served as WOFF2.
    assert!(
        css.contains(
            "font-family:Inter;src:url(fonts/InterVariable.woff2) format('woff2');font-weight:100 900"
        ),
        "{}",
        &css[..400.min(css.len())]
    );
    assert!(
        css.contains("font-family:BlomusModernus;src:url(fonts/BlomusModernus-Regular.woff2)"),
        "the display face is declared where the page names it"
    );
    for file in ["InterVariable", "BlomusModernus-Regular", "BlomusModernus-Bold"] {
        let woff2 = fs::read(dist.join("fonts").join(format!("{file}.woff2"))).unwrap();
        let ttf = fs::read(faces.join(format!("{file}.ttf"))).unwrap();
        assert!(woff2.starts_with(b"wOF2") && woff2.len() < ttf.len(), "{file} is in the build as WOFF2");
    }
    fs::remove_dir_all(dir).unwrap();
}

/// The display, chat and list nodes build into a page with no React and no install, and the page carries the
/// rules of the nodes it draws (and not the ones it does not).
#[test]
fn the_dom_build_draws_the_display_and_chat_nodes_and_ships_only_their_rules() {
    let dir = std::env::temp_dir().join(format!("bloom-dom-display-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    let new = bloom(&dir, &["new", "Gallery", "--template", "package-app"]);
    assert!(new.status.success(), "{}", String::from_utf8_lossy(&new.stderr));
    let app = dir.join("Gallery");
    fs::remove_dir_all(app.join("Tests")).ok();
    let manifest = fs::read_to_string(app.join("Package.bloom")).unwrap();
    let kept: Vec<&str> = manifest.lines().filter(|l| !l.contains(".tests(")).collect();
    fs::write(app.join("Package.bloom"), kept.join("\n") + "\n").unwrap();
    fs::write(
        app.join("Sources/Gallery/App.bloom"),
        "public struct App: View {\n  public var body: some View {\n    VStack {\n      Avatar(\"\", { name: \"Nate\" })\n      Badge(\"3\").tint(.success)\n      Chip(\"Swift\")\n      EmptyState(\"Nothing\").icon(.chat3)\n      MessageBubble(\"incoming\", Markdown(\"**hi**\")).groupPosition(.last)\n      TypingBubble()\n    }\n  }\n}\n",
    )
    .unwrap();
    let build = bloom(&app, &["build", "web", "--renderer", "dom", "--release"]);
    assert!(build.status.success(), "{}", String::from_utf8_lossy(&build.stderr));
    let dist = app.join(".bloom/dist/web");
    let js = fs::read_to_string(dist.join("entry.js")).unwrap();
    let css = fs::read_to_string(dist.join("bloom.css")).unwrap();
    for word in ["bl-avatar", "bl-badge", "bl-chip", "bl-empty", "bl-msg", "bl-typing", "bl-md"] {
        assert!(css.contains(word), "the page's stylesheet has no `{word}` rules");
    }
    // (A list's body, `bl-vlist-body`, and a card's frame, `bl-card`, ship with every page: they are rules of the screen's
    // structure, `structure.generated.ts`, which no node gates.)
    for word in ["bl-skeleton", "bl-agent-avatar", "bl-md-codeblock-unused"] {
        assert!(!css.contains(word), "the page carries `{word}` rules of a node it does not draw");
    }
    assert!(!js.contains("react-dom") && !js.contains("react/jsx"), "the bundle names React");
    // The portraits (330 KB of paths) ship only with an `AgentAvatar`.
    assert!(!js.contains("blue_beret"), "the portraits are in a page that draws no AgentAvatar");
    assert!(!app.join("node_modules").exists());
    fs::remove_dir_all(dir).unwrap();
}

/// A package on disk the app depends on is built with it, and its files see the standard library and BloomUI's nodes as the app's own
/// do (`Codable`, `VStack` with its labels), using the app's copy of the library: nothing is written into the
/// dependency.
#[test]
fn a_dom_build_gives_a_dependency_on_disk_the_standard_library_and_the_nodes() {
    let dir = std::env::temp_dir().join(format!("bloom-dom-dependency-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(dir.join("Kit/Sources/KitViews")).unwrap();
    fs::write(
        dir.join("Kit/Package.bloom"),
        "let package = Package(\n  name: \"Kit\",\n  platforms: [.web],\n  targets: [\n    .module(\"KitViews\"),\n  ]\n)\n",
    )
    .unwrap();
    fs::write(
        dir.join("Kit/Sources/KitViews/Tile.bloom"),
        "public struct Row: Codable, Identifiable {\n  public let id: String\n  public let text: String\n}\n\npublic struct Tile: View {\n  let row: Row\n  public var body: some View {\n    VStack(alignment: .leading, spacing: .sm) {\n      Text(row.text)\n    }\n  }\n}\n",
    )
    .unwrap();
    let new = bloom(&dir, &["new", "Shelf", "--template", "package-app"]);
    assert!(new.status.success(), "{}", String::from_utf8_lossy(&new.stderr));
    let app = dir.join("Shelf");
    fs::remove_dir_all(app.join("Tests")).ok();
    let manifest = fs::read_to_string(app.join("Package.bloom")).unwrap();
    let kept: Vec<&str> = manifest.lines().filter(|l| !l.contains(".tests(")).collect();
    let manifest = kept
        .join("\n")
        .replace(
            ".package(\"Bloom\", from: \"3.0.0\"),",
            ".package(\"Bloom\", from: \"3.0.0\"),\n    .package(\"Kit\", path: \"../Kit\"),",
        )
        .replace(
            ".app(\"Shelf\", dependencies: [\"ShelfKit\"], routes: \"app\")",
            ".app(\"Shelf\", dependencies: [\"ShelfKit\", \"Kit\"], routes: \"app\")",
        );
    fs::write(app.join("Package.bloom"), manifest + "\n").unwrap();
    fs::write(
        app.join("Sources/Shelf/App.bloom"),
        "import KitViews\n\npublic struct App: View {\n  public var body: some View {\n    Tile(row: Row(id: \"1\", text: \"on the shelf\"))\n  }\n}\n",
    )
    .unwrap();
    let build = bloom(&app, &["build", "web", "--renderer", "dom"]);
    assert!(
        build.status.success(),
        "{}{}",
        String::from_utf8_lossy(&build.stdout),
        String::from_utf8_lossy(&build.stderr)
    );
    let js = fs::read_to_string(app.join(".bloom/dist/web/entry.js")).unwrap();
    assert!(js.contains("on the shelf"), "the dependency's view is not in the page");
    assert!(!dir.join("Kit/.bloom/std").exists(), "the dependency was given a copy of the standard library");
    fs::remove_dir_all(dir).unwrap();
}
