//! `bloom.json` (ADR 0012): a package laid out by convention. The manifest holds the app and the external dependencies;
//! the modules are the folders, their dependencies the files' imports, the routes `app/`, the tests `*.test.bloom` beside
//! the code, and every mistake of the layout is a diagnostic that names the folders or files.

use std::path::{Path, PathBuf};

use bloom_lang::modules::PackageGraph;
use bloom_lang::package::{self, TargetKind};
use bloom_lang::{Options, compile};

fn package_at(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("bloom_json").join(name);
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in files {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    root
}

fn read(root: &Path) -> Result<package::Manifest, Vec<bloom_lang::Diagnostic>> {
    let path = package::manifest_in(root).unwrap();
    let source = std::fs::read_to_string(&path).unwrap();
    package::parse_package(&source, &path.to_string_lossy(), root)
}

fn errors(root: &Path) -> Vec<bloom_lang::Diagnostic> {
    read(root).err().unwrap_or_default()
}

fn deps(manifest: &package::Manifest, name: &str) -> Vec<String> {
    let target =
        manifest.targets.iter().find(|t| t.name == name).unwrap_or_else(|| panic!("no target {name}"));
    target.dependencies.iter().map(|(d, _)| d.clone()).collect()
}

const MANIFEST: &str = r#"{
  // The app and nothing the folders say.
  "$schema": "https://unpkg.com/@oxy.so/bloom-language-compiler/schema/bloom.schema.json",
  "name": "Shop",
  "app": {
    "id": "so.example.shop",
    "version": "1.2.0",
    "build": 12,
    "schemes": ["shop"],
    "permissions": ["camera", "android.permission.VIBRATE"],
    "queries": [{ "provider": "so.oxy.commons.identity" }, { "scheme": "allo" }],
    "platforms": { "android": 28, "web": true },
  },
  "dependencies": { "Bloom": "24.5.0" },
}
"#;

const POST: &str = "public struct Post {\n  public let title: String\n}\n";
const FEED: &str =
    "import Posts\n\npublic func first(_ posts: [Post]) -> String {\n  posts.first?.title ?? \"\"\n}\n";
const SESSION: &str = "public func signedIn() -> Bool { false }\n";
const HOME: &str = "import Feed\nimport Posts\n\nstruct HomeScreen: View {\n  var body: some View { Text(first([Post(title: \"a\")])) }\n}\n";
const POST_SCREEN: &str =
    "struct PostScreen: View {\n  let id: String\n  var body: some View { Text(id) }\n}\n";
const LINK: &str = "import Routes\n\npublic func postRoute(_ id: String) -> Route { Route.post(id: id) }\n";
const FEED_TEST: &str =
    "import Feed\nimport Posts\n\ntest(\"first\") {\n  #expect(first([Post(title: \"a\")]) == \"a\")\n}\n";

fn shop(name: &str, extra: &[(&str, &str)]) -> PathBuf {
    let mut files = vec![
        ("bloom.json", MANIFEST),
        ("app/index.bloom", HOME),
        ("app/p/[id].bloom", POST_SCREEN),
        ("components/feed/First.bloom", FEED),
        ("components/feed/First.test.bloom", FEED_TEST),
        ("lib/Posts/Post.bloom", POST),
        ("lib/Links/Links.bloom", LINK),
        ("state/Session.bloom", SESSION),
        ("assets/fonts/Inter.ttf", ""),
        ("assets/images/pepe.png", ""),
    ];
    files.extend_from_slice(extra);
    package_at(name, &files)
}

#[test]
fn the_folders_are_the_modules_and_the_imports_their_dependencies() {
    let root = shop("layout", &[]);
    let manifest =
        read(&root).unwrap_or_else(|e| panic!("{:?}", e.iter().map(|d| &d.rendered).collect::<Vec<_>>()));
    assert!(manifest.layout);
    assert_eq!(manifest.name, "Shop");
    let names: Vec<(&str, String)> =
        manifest.targets.iter().map(|t| (t.name.as_str(), t.dir().to_string_lossy().into_owned())).collect();
    assert_eq!(
        names,
        [
            ("Shop", ".".to_string()),
            ("Routes", ".bloom/routes/Routes".into()),
            ("Feed", "components/feed".into()),
            ("Links", "lib/Links".into()),
            ("Posts", "lib/Posts".into()),
            ("State", "state".into()),
            ("FeedTests", "components/feed".into()),
        ]
    );
    // The app holds `app/` (its routes) and depends on what its files import, and on `Routes`.
    let app = &manifest.targets[0];
    assert_eq!(app.kind, TargetKind::App);
    assert_eq!(app.routes.as_deref(), Some("app"));
    assert_eq!(deps(&manifest, "Shop"), ["Feed", "Posts", "Routes"]);
    assert_eq!(deps(&manifest, "Feed"), ["Posts"]);
    assert_eq!(deps(&manifest, "Links"), ["Routes"]);
    assert!(deps(&manifest, "State").is_empty());
    assert_eq!(deps(&manifest, "FeedTests"), ["Feed", "Posts"]);
    // The app's identity is bloom.json's, read by the manifest's own reader.
    assert_eq!(manifest.app.id.as_deref(), Some("so.example.shop"));
    assert_eq!(manifest.app.build, Some(12));
    assert_eq!(manifest.app.permissions.len(), 2);
    assert_eq!(
        manifest.app.queries,
        [package::Query::Provider("so.oxy.commons.identity".into()), package::Query::Scheme("allo".into())]
    );
    assert_eq!(manifest.platforms, [package::Platform::Android(28), package::Platform::Web]);
    // `assets/` is packed.
    assert_eq!(manifest.app.fonts, ["assets/fonts/Inter.ttf"]);
    assert_eq!(manifest.app.resources, ["assets/images/pepe.png"]);
}

#[test]
fn a_test_file_is_its_modules_test_target_and_the_module_leaves_it_out() {
    let root = shop("tests", &[]);
    let loaded = bloom_lang::modules::load(&root);
    let graph: &PackageGraph = loaded.as_ref().as_ref().unwrap();
    let feed = graph.target("Feed").unwrap();
    let tests = graph.target("FeedTests").unwrap();
    let names = |i: usize| -> Vec<String> {
        graph.files(i).iter().map(|f| f.file_name().unwrap().to_string_lossy().into_owned()).collect()
    };
    assert_eq!(names(feed), ["First.bloom"]);
    assert_eq!(names(tests), ["First.test.bloom"]);
    assert_eq!(graph.target_of(&root.join("components/feed/First.test.bloom")), Some(tests));
    assert_eq!(graph.target_of(&root.join("components/feed/First.bloom")), Some(feed));
    // The app at the package's root keeps none of the modules' files.
    let app = graph.target("Shop").unwrap();
    let app_files = names(app);
    assert!(app_files.contains(&"index.bloom".to_string()), "{app_files:?}");
    assert!(app_files.contains(&"RouteScreen.bloom".to_string()), "{app_files:?}");
    assert!(!app_files.contains(&"First.bloom".to_string()), "{app_files:?}");
}

#[test]
fn a_top_level_folders_loose_files_are_its_module_beside_the_roots_own() {
    // The package's root (`.`, the library module `Kit`) has loose files, and so has the top-level
    // folder `conformance/`: its files are the module `Conformance`, never the root's.
    let root = package_at(
        "root-and-folder",
        &[
            ("bloom.json", "{ \"name\": \"Kit\" }\n"),
            ("Kit.bloom", SESSION),
            ("conformance/Run.bloom", "import Kit\n\npublic func run() -> Bool { signedIn() }\n"),
            ("conformance/Run.test.bloom", "import Conformance\n\ntest(\"run\") {\n  #expect(!run())\n}\n"),
            ("state/Session.bloom", "public func other() -> Bool { true }\n"),
        ],
    );
    let loaded = bloom_lang::modules::load(&root);
    let graph: &PackageGraph = loaded
        .as_ref()
        .as_ref()
        .unwrap_or_else(|e| panic!("{:?}", e.iter().map(|d| &d.rendered).collect::<Vec<_>>()));
    let names = |i: usize| -> Vec<String> {
        graph.files(i).iter().map(|f| f.file_name().unwrap().to_string_lossy().into_owned()).collect()
    };
    let kit = graph.target("Kit").unwrap();
    let conformance = graph.target("Conformance").unwrap();
    let tests = graph.target("ConformanceTests").unwrap();
    let state = graph.target("State").unwrap();
    assert_eq!(names(kit), ["Kit.bloom"]);
    assert_eq!(names(conformance), ["Run.bloom"]);
    assert_eq!(graph.target_of(&root.join("Kit.bloom")), Some(kit));
    assert_eq!(graph.target_of(&root.join("conformance/Run.bloom")), Some(conformance));
    assert_eq!(graph.target_of(&root.join("conformance/Run.test.bloom")), Some(tests));
    assert_eq!(graph.target_of(&root.join("state/Session.bloom")), Some(state));
    assert_eq!(deps(&graph.manifest, "Conformance"), ["Kit"]);
    // It compiles as its folder's module: `signedIn` is `Kit`'s, reached through its import.
    let run = root.join("conformance/Run.bloom");
    let source = std::fs::read_to_string(&run).unwrap();
    let out = compile(&source, &run.to_string_lossy(), &Options::default());
    assert!(
        out.diagnostics.is_empty(),
        "{:?}",
        out.diagnostics.iter().map(|d| &d.rendered).collect::<Vec<_>>()
    );
    // And the app's case: `state/` beside an app at the root is `State`'s.
    let root = shop("app-and-folder", &[("Extra.bloom", "func extra() -> Int { 1 }\n")]);
    let loaded = bloom_lang::modules::load(&root);
    let graph: &PackageGraph = loaded.as_ref().as_ref().unwrap();
    assert_eq!(graph.target_of(&root.join("state/Session.bloom")), graph.target("State"));
    assert_eq!(graph.target_of(&root.join("Extra.bloom")), graph.target("Shop"));
}

#[test]
fn a_library_says_its_platforms_without_becoming_an_app() {
    let root = package_at(
        "library-platforms",
        &[
            ("bloom.json", "{ \"name\": \"Kit\", \"platforms\": { \"android\": 26, \"web\": true } }\n"),
            ("lib/Session/Session.bloom", SESSION),
        ],
    );
    let manifest =
        read(&root).unwrap_or_else(|e| panic!("{:?}", e.iter().map(|d| &d.rendered).collect::<Vec<_>>()));
    assert_eq!(manifest.platforms, [package::Platform::Android(26), package::Platform::Web]);
    assert!(manifest.builds_for("android") && manifest.builds_for("web") && !manifest.builds_for("ios"));
    assert_eq!(manifest.platform_names(), "android, web");
    assert!(manifest.targets.iter().all(|t| t.kind != TargetKind::App), "{:?}", manifest.targets);
    // The list form too.
    let root = package_at(
        "library-platforms-list",
        &[("bloom.json", "{ \"name\": \"Kit\", \"platforms\": [\"web\"] }\n"), ("Kit.bloom", SESSION)],
    );
    assert_eq!(read(&root).unwrap().platforms, [package::Platform::Web]);
    // Said at the top and in `app`: once.
    let text = "{\n  \"name\": \"Shop\",\n  \"platforms\": [\"web\"],\n  \"app\": { \"platforms\": [\"android\"] }\n}\n";
    let root = package_at("platforms-twice", &[("bloom.json", text)]);
    let found = errors(&root);
    let twice =
        found.iter().find(|d| d.message.contains("said twice")).unwrap_or_else(|| panic!("{found:?}"));
    assert_eq!(twice.line, 4, "{}", twice.rendered);
    // A platform no manifest knows, at its place in bloom.json.
    let root = package_at(
        "platforms-unknown",
        &[("bloom.json", "{\n  \"name\": \"Kit\",\n  \"platforms\": [\"windows\"]\n}\n")],
    );
    let found = errors(&root);
    assert!(found.iter().any(|d| d.line == 3), "{found:?}");
}

#[test]
fn a_module_is_marked_a_native_island_by_name() {
    let text = "{\n  \"name\": \"Shop\",\n  \"app\": {},\n  \"modules\": { \"Posts\": { \"native\": \"island\" } }\n}\n";
    let root = shop("island", &[("bloom.json", text)]);
    let manifest =
        read(&root).unwrap_or_else(|e| panic!("{:?}", e.iter().map(|d| &d.rendered).collect::<Vec<_>>()));
    let islands: Vec<&str> = manifest.targets.iter().filter(|t| t.island).map(|t| t.name.as_str()).collect();
    assert_eq!(islands, ["Posts"]);
    // A module no folder gives, with the closest one.
    let text = text.replace("\"Posts\"", "\"Post\"");
    let root = shop("island-unknown", &[("bloom.json", &text)]);
    let found = errors(&root);
    let unknown = found.iter().find(|d| d.code == "B0816").unwrap_or_else(|| panic!("{found:?}"));
    assert!(unknown.help.as_deref().unwrap_or("").contains("Posts"), "{unknown:?}");
    assert_eq!(unknown.line, 4, "{}", unknown.rendered);
    // Another value, and a key a module does not take.
    let text =
        "{ \"name\": \"Shop\", \"modules\": { \"Posts\": { \"native\": \"compose\", \"path\": \"x\" } } }\n";
    let root = shop("island-bad", &[("bloom.json", text)]);
    let found = errors(&root);
    assert!(found.iter().any(|d| d.message.contains("\"island\"")), "{found:?}");
    assert!(found.iter().any(|d| d.message.contains("has no key \"path\"")), "{found:?}");
}

#[test]
fn routes_are_a_module_every_module_imports_and_the_app_gets_its_root_view() {
    let root = shop("routes", &[]);
    let loaded = bloom_lang::modules::load(&root);
    assert!(loaded.as_ref().is_ok());
    let routes = std::fs::read_to_string(root.join(bloom_lang::layout::ROUTE_FILE)).unwrap();
    assert!(routes.contains("public enum Route: Routable"), "{routes}");
    assert!(routes.contains("@route(\"/p/:id\")\n  case post(id: String)"), "{routes}");
    let screen = std::fs::read_to_string(root.join(bloom_lang::layout::SCREEN_FILE)).unwrap();
    assert!(screen.contains("import Routes"), "{screen}");
    assert!(screen.contains("public struct App: View"), "{screen}");
    assert!(screen.contains("NavigationStack(root: Route.home)"), "{screen}");
    // A module that navigates imports `Routes` and compiles.
    let link = root.join("lib/Links/Links.bloom");
    let out = compile(LINK, &link.to_string_lossy(), &Options::default());
    assert!(
        out.diagnostics.is_empty(),
        "{:?}",
        out.diagnostics.iter().map(|d| &d.rendered).collect::<Vec<_>>()
    );
}

#[test]
fn a_top_layout_without_content_is_the_apps_root_view() {
    let layout = "import Routes\n\nstruct Shell: View {\n  var body: some View {\n    NavigationStack(root: Route.home) { route in RouteScreen(route: route) }\n  }\n}\n";
    let root = shop("root-layout", &[("app/_layout.bloom", layout)]);
    assert!(bloom_lang::modules::load(&root).as_ref().is_ok());
    let screen = std::fs::read_to_string(root.join(bloom_lang::layout::SCREEN_FILE)).unwrap();
    assert!(
        screen.contains("public struct App: View {\n  public var body: some View {\n    Shell()\n"),
        "{screen}"
    );
    // Not drawn around each screen: it draws the stack.
    assert!(screen.contains("case .home:\n      HomeScreen()"), "{screen}");
}

#[test]
fn an_optional_last_segment_is_one_route() {
    let profile = "struct ProfileScreen: View {\n  let username: String\n  let tab: String?\n  var body: some View { Text(username) }\n}\n";
    let root = shop("optional", &[("app/@[username]/[[tab]].bloom", profile)]);
    assert!(bloom_lang::modules::load(&root).as_ref().is_ok());
    let routes = std::fs::read_to_string(root.join(bloom_lang::layout::ROUTE_FILE)).unwrap();
    assert!(
        routes.contains("@route(\"/@:username/:tab\")\n  case profile(username: String, tab: String?)"),
        "{routes}"
    );
    let required = profile.replace("String?", "String");
    let root = shop("optional-required", &[("app/@[username]/[[tab]].bloom", &required)]);
    let parts = bloom_lang::file_routes::generate_parts(&root.join("app"), "app", true).unwrap_err();
    assert_eq!(parts[0].code, "B0852", "{parts:?}");
}

#[test]
fn imports_that_go_round_are_a_cycle_naming_the_files() {
    let posts = "import Feed\n\npublic struct Post {\n  public let title: String\n}\n";
    let root = shop("cycle", &[("lib/Posts/Post.bloom", posts)]);
    let found = errors(&root);
    let cycle = found.iter().find(|d| d.code == "B0805").unwrap_or_else(|| panic!("{found:?}"));
    assert!(cycle.message.contains("Feed → Posts → Feed"), "{}", cycle.message);
    assert!(cycle.rendered.contains("components/feed/First.bloom"), "{}", cycle.rendered);
    assert!(cycle.rendered.contains("lib/Posts/Post.bloom"), "{}", cycle.rendered);
}

#[test]
fn two_folders_with_one_module_name_are_an_error() {
    let root = shop("twice", &[("lib/feed/Other.bloom", SESSION)]);
    let found = errors(&root);
    let twice = found.iter().find(|d| d.code == "B0813").unwrap_or_else(|| panic!("{found:?}"));
    assert!(
        twice.message.contains("components/feed/") && twice.message.contains("lib/feed/"),
        "{}",
        twice.message
    );
}

#[test]
fn a_package_with_two_manifests_is_an_error() {
    let root = shop(
        "both",
        &[("Package.bloom", "let package = Package(name: \"Shop\", targets: [.app(\"Shop\")])\n")],
    );
    let found = errors(&root);
    assert_eq!(found.first().map(|d| d.code), Some("B0817"), "{found:?}");
    let path = root.join("Package.bloom");
    let source = std::fs::read_to_string(&path).unwrap();
    let other = package::parse_package(&source, &path.to_string_lossy(), &root).unwrap_err();
    assert_eq!(other[0].code, "B0817");
}

#[test]
fn the_manifests_mistakes_point_into_bloom_json() {
    // A key no manifest has, with the closest one.
    let root = package_at("unknown-key", &[("bloom.json", "{ \"name\": \"Shop\", \"dependecies\": {} }\n")]);
    let found = errors(&root);
    assert_eq!(found[0].code, "B0811");
    assert!(found[0].help.as_deref().unwrap_or("").contains("dependencies"), "{:?}", found[0]);
    // A syntax error.
    let root = package_at("syntax", &[("bloom.json", "{ \"name\": \"Shop\" \"app\": {} }\n")]);
    assert_eq!(errors(&root)[0].code, "B0810");
    // A value the evaluator refuses, shown at its place in bloom.json.
    let text = "{\n  \"name\": \"Shop\",\n  \"app\": { \"schemes\": [\"Not A Scheme\"] }\n}\n";
    let root = package_at("bad-scheme", &[("bloom.json", text), ("app/index.bloom", HOME)]);
    let found = errors(&root);
    let scheme = found
        .iter()
        .find(|d| d.message.contains("is not a URL scheme"))
        .unwrap_or_else(|| panic!("{found:?}"));
    assert_eq!(scheme.line, 3, "{}", scheme.rendered);
    assert!(scheme.rendered.contains("bloom.json"), "{}", scheme.rendered);
    // No name.
    let root = package_at("no-name", &[("bloom.json", "{}\n")]);
    assert_eq!(errors(&root)[0].code, "B0812");
}

#[test]
fn locales_are_the_catalogs() {
    let en = r#"{ "post": { "reply": "Reply to {{name}}" }, "likes_one": "{{count}} like", "likes_other": "{{count}} likes" }"#;
    let root = shop(
        "locales",
        &[("locales/en.json", en), ("locales/es.json", r#"{ "post": { "reply": "Responder" } }"#)],
    );
    let files = bloom_lang::i18n::catalog_files(&root);
    assert_eq!(files.iter().map(|f| f.locale.as_str()).collect::<Vec<_>>(), ["en", "es"]);
    assert_eq!(
        files[0].text,
        "{\n  \"post.reply\": \"Reply to {name}\",\n  \"likes\": { \"one\": \"{count} like\", \"other\": \"{count} likes\" }\n}\n"
    );
    let catalogs = bloom_lang::i18n::catalogs(&root);
    assert!(catalogs.keys["en"].contains("post.reply") && catalogs.keys["en"].contains("likes"));
}

/// A build registers every package's catalogs, not only the app's: the strings of a dependency's
/// screens (an account package's sign-in dialog) reach the app in each locale, merged by key, and the
/// app's own entry wins where both have one. The dependency of a dependency is read too.
#[test]
fn a_build_registers_its_dependencies_catalogs_under_its_own() {
    let core = package_at(
        "catalogs_core",
        &[
            ("bloom.json", "{ \"name\": \"Core\", \"dependencies\": { \"Bloom\": \"24.5.0\" } }\n"),
            ("lib/Core/Core.bloom", SESSION),
            (
                "Resources/Localizable/es.json",
                "{ \"core.retry\": \"Reintentar\", \"account.title\": \"Lejos\" }\n",
            ),
        ],
    );
    let account = package_at(
        "catalogs_account",
        &[
            (
                "bloom.json",
                &format!(
                    "{{ \"name\": \"Account\", \"dependencies\": {{ \"Bloom\": \"24.5.0\", \"Core\": {{ \"path\": {:?} }} }} }}\n",
                    core.display().to_string()
                ),
            ),
            ("lib/Account/Account.bloom", SESSION),
            (
                "Resources/Localizable/en.json",
                "{ \"account.title\": \"Sign in\", \"account.next\": \"Next\" }\n",
            ),
            (
                "Resources/Localizable/es.json",
                "{ \"account.title\": \"Iniciar sesión\", \"account.next\": \"Siguiente\", \"shop.title\": \"Ajeno\" }\n",
            ),
            ("Resources/Localizable/fr.json", "{ \"account.title\": \"Se connecter\" }\n"),
        ],
    );
    let manifest = MANIFEST.replace(
        "\"dependencies\": { \"Bloom\": \"24.5.0\" }",
        &format!(
            "\"dependencies\": {{ \"Bloom\": \"24.5.0\", \"Account\": {{ \"path\": {:?} }} }}",
            account.display().to_string()
        ),
    );
    let root = package_at(
        "catalogs_app",
        &[
            ("bloom.json", &manifest),
            ("app/index.bloom", "struct HomeScreen: View {\n  var body: some View { Text(\"x\") }\n}\n"),
            ("locales/en.json", r#"{ "shop": { "title": "Shop" } }"#),
            ("locales/es.json", r#"{ "shop": { "title": "Tienda" } }"#),
        ],
    );
    let files = bloom_lang::i18n::build_catalog_files(&root);
    let by_locale = |locale: &str| {
        let file =
            files.iter().find(|f| f.locale == locale).unwrap_or_else(|| panic!("no {locale}: {files:?}"));
        bloom_lang::jsonc::parse(&file.text).unwrap_or_else(|e| panic!("{e:?}: {}", file.text))
    };
    // The app's locales, then its packages': Bloom's own words add to them, never a language of their own.
    assert_eq!(files.iter().map(|f| f.locale.as_str()).collect::<Vec<_>>(), ["en", "es", "fr"]);
    let es = by_locale("es");
    let text = |json: &bloom_lang::jsonc::Json, key: &str| {
        json.get(key).and_then(|v| v.as_str()).map(str::to_string)
    };
    // The app's entry wins over the dependency's; the dependency's own keys are added.
    assert_eq!(text(&es, "shop.title").as_deref(), Some("Tienda"));
    assert_eq!(text(&es, "account.next").as_deref(), Some("Siguiente"));
    // The nearer dependency wins over the farther one, and the farther one's keys are added too.
    assert_eq!(text(&es, "account.title").as_deref(), Some("Iniciar sesión"));
    assert_eq!(text(&es, "core.retry").as_deref(), Some("Reintentar"));
    // A package whose entry an earlier package's replaced keeps its own under its name, for its own strings to read; one nothing
    // replaced is not repeated.
    assert_eq!(text(&es, "Account::shop.title").as_deref(), Some("Ajeno"));
    assert_eq!(text(&es, "Core::account.title").as_deref(), Some("Lejos"));
    assert_eq!(text(&es, "Account::account.next"), None);
    assert_eq!(text(&by_locale("en"), "Account::account.title"), None);
    // A locale only a dependency has is registered as it is.
    assert_eq!(text(&by_locale("fr"), "account.title").as_deref(), Some("Se connecter"));
    // The watcher sees every one of those files.
    let paths = bloom_lang::i18n::build_catalog_paths(&root);
    assert_eq!(paths.len(), 2 + 3 + 1, "{paths:?}");
    // Bloom's own words are in every build, under `bloom.`, after everyone's entries.
    assert_eq!(text(&es, "bloom.cancel").as_deref(), Some("Cancelar"));
    assert_eq!(text(&by_locale("fr"), "bloom.close").as_deref(), Some("Fermer"));
    // Without a dependency that has catalogs, the package's own as they are, and Bloom's words.
    let alone = shop("catalogs_alone", &[("locales/en.json", r#"{ "a": "A", "bloom.back": "Go back" }"#)]);
    let files = bloom_lang::i18n::build_catalog_files(&alone);
    let en = bloom_lang::jsonc::parse(&files.iter().find(|f| f.locale == "en").unwrap().text).unwrap();
    assert_eq!(text(&en, "a").as_deref(), Some("A"));
    assert_eq!(text(&en, "bloom.back").as_deref(), Some("Go back"), "an app's entry of a Bloom word wins");
    assert_eq!(text(&en, "Bloom::bloom.back").as_deref(), Some("Back"));
    assert_eq!(text(&en, "bloom.retry").as_deref(), Some("Try again"));
}

#[test]
fn installed_modules_keep_their_own_sibling_types_under_an_app_target() {
    let manifest = MANIFEST.replace(
        r#""Bloom": "24.5.0""#,
        r#""Bloom": "24.5.0", "Kit": { "path": "toolchain/node_modules/kit" }"#,
    );
    let home =
        "import Controls\nstruct HomeScreen: View {\n  var body: some View { Rail(placement: .top) }\n}\n";
    let root = package_at(
        "installed-module",
        &[
            ("bloom.json", &manifest),
            ("app/index.bloom", home),
            (
                "toolchain/node_modules/kit/Package.bloom",
                r#"let package = Package(name: "Kit", targets: [.module("Controls")])"#,
            ),
            (
                "toolchain/node_modules/kit/Sources/Controls/Placement.bloom",
                "public enum RailPlacement { case top }\n",
            ),
            (
                "toolchain/node_modules/kit/Sources/Controls/Rail.bloom",
                "public struct Rail: View {\n  public let placement: RailPlacement\n  public var body: some View { Text(\"Rail\") }\n}\n",
            ),
        ],
    );
    // A project check passes the app's package to every file it reads, including imports.
    let options = Options { package: Some(root.clone()), modules: true, ..Default::default() };
    let out = compile(home, &root.join("app/index.bloom").to_string_lossy(), &options);
    assert!(
        out.diagnostics.is_empty(),
        "{:?}",
        out.diagnostics.iter().map(|d| &d.rendered).collect::<Vec<_>>()
    );
}

/// A `path:` dependency is resolved from the real directory of the package that names it, as Node
/// and Cargo resolve one: a package reached through a symlink (`links/lib -> real/Lib`) finds its
/// own `../Kit` beside where it is, not beside the link, and the same package reached two ways (the
/// app's own `../real/Kit` and the library's `../Kit`) is one package.
#[cfg(unix)]
#[test]
fn a_dependency_through_a_symlink_resolves_its_own_from_where_it_is() {
    let tree = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("bloom_json").join("symlinked");
    let _ = std::fs::remove_dir_all(&tree);
    let write = |path: &str, text: &str| {
        let path = tree.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    };
    write("real/Kit/bloom.json", "{ \"name\": \"Kit\", \"dependencies\": { \"Bloom\": \"24.5.0\" } }\n");
    write("real/Kit/lib/KitCore/KitCore.bloom", "public func kitName() -> String { \"kit\" }\n");
    write(
        "real/Lib/bloom.json",
        "{ \"name\": \"Lib\", \"dependencies\": { \"Bloom\": \"24.5.0\", \"Kit\": { \"path\": \"../Kit\" } } }\n",
    );
    write(
        "real/Lib/lib/LibCore/LibCore.bloom",
        "import KitCore\n\npublic func libName() -> String { kitName() }\n",
    );
    std::fs::create_dir_all(tree.join("links")).unwrap();
    std::os::unix::fs::symlink(tree.join("real/Lib"), tree.join("links/lib")).unwrap();
    let manifest = MANIFEST.replace(
        "\"dependencies\": { \"Bloom\": \"24.5.0\" }",
        "\"dependencies\": { \"Bloom\": \"24.5.0\", \"Lib\": { \"path\": \"../links/lib\" }, \"Kit\": { \"path\": \"../real/Kit\" } }",
    );
    write("app/bloom.json", &manifest);
    write(
        "app/app/index.bloom",
        "import LibCore\n\nstruct HomeScreen: View {\n  var body: some View { Text(libName()) }\n}\n",
    );
    let root = tree.join("app");
    // Read lexically, `links/lib/../Kit` would be `links/Kit`, which is not there.
    assert!(!tree.join("links/Kit").exists());
    let loaded = bloom_lang::modules::load(&root);
    let graph: &PackageGraph = loaded.as_ref().as_ref().unwrap_or_else(|e| panic!("{e:?}"));
    let packages = bloom_lang::modules::dependency_packages(graph).unwrap();
    let real = |p: &str| tree.join(p).canonicalize().unwrap();
    let found: Vec<(&str, PathBuf)> = packages.iter().map(|p| (p.name.as_str(), p.root.clone())).collect();
    assert_eq!(found, [("Lib", real("real/Lib")), ("Kit", real("real/Kit"))]);
    // The library's file checks against its own package, `KitCore` found beside it.
    let lib = real("real/Lib/lib/LibCore/LibCore.bloom");
    let out = compile(&std::fs::read_to_string(&lib).unwrap(), &lib.to_string_lossy(), &Options::default());
    assert!(
        out.diagnostics.is_empty(),
        "{:?}",
        out.diagnostics.iter().map(|d| &d.rendered).collect::<Vec<_>>()
    );
    // And the app's screen reaches the library through the link.
    let home = root.join("app/index.bloom");
    let out = compile(&std::fs::read_to_string(&home).unwrap(), &home.to_string_lossy(), &Options::default());
    assert!(
        out.diagnostics.is_empty(),
        "{:?}",
        out.diagnostics.iter().map(|d| &d.rendered).collect::<Vec<_>>()
    );
}

const WIDGETS_MANIFEST: &str = r#"{
  "name": "Shop",
  "app": {
    "id": "so.example.shop",
    "colorPreset": "blue",
    "widgets": [
      {
        "name": "Deals",
        "view": "DealsWidget",
        "data": "dealsData",
        "label": "widgets.deals.label",
        "description": "widgets.deals.description",
        "cells": [4, 3],
        "minResize": [110, 72],
        "maxResize": [320, 320],
        "refresh": 30,
        "rotate": 30,
        "dynamicColors": false,
      },
      { "name": "Cart", "view": "CartWidget", "data": "cartData", "label": "widgets.cart.label", "resizable": false },
    ],
  },
}
"#;

#[test]
fn widgets_are_read_with_their_sizes_and_policies() {
    let root = package_at(
        "widgets",
        &[
            ("bloom.json", WIDGETS_MANIFEST),
            ("widgets/Deals.bloom", "public func dealsData() async throws -> Int { 1 }\n"),
        ],
    );
    let manifest = read(&root).unwrap_or_else(|e| panic!("{e:?}"));
    let widgets = &manifest.app.widgets;
    assert_eq!(widgets.len(), 2);
    let deals = &widgets[0];
    assert_eq!(
        (deals.name.as_str(), deals.view.as_str(), deals.data.as_str()),
        ("Deals", "DealsWidget", "dealsData")
    );
    assert_eq!(deals.label, "widgets.deals.label");
    assert_eq!(deals.description.as_deref(), Some("widgets.deals.description"));
    assert_eq!(deals.cells(), (4, 3));
    // The cells' size by the launcher grid (70 × n − 30) where the widget names none.
    assert_eq!(deals.min_size(), (250, 180));
    assert_eq!(deals.min_resize, Some((110, 72)));
    assert_eq!(deals.max_resize, Some((320, 320)));
    assert_eq!((deals.refresh_minutes(), deals.rotate), (30, Some(30)));
    assert!(deals.resizable && !deals.dynamic_colors);
    let cart = &widgets[1];
    assert_eq!((cart.cells(), cart.min_size(), cart.refresh_minutes()), ((2, 2), (110, 110), 30));
    assert!(!cart.resizable && cart.dynamic_colors);
    // `widgets/` is a source root like any other: its loose files are the module `Widgets`.
    assert!(manifest.targets.iter().any(|t| t.name == "Widgets" && t.kind == TargetKind::Module));
}

#[test]
fn a_widget_mistake_is_named_in_bloom_json() {
    let root = package_at(
        "widget-mistakes",
        &[(
            "bloom.json",
            r#"{ "name": "Shop", "app": { "widgets": [
  { "name": "deals", "view": "DealsWidget", "data": "DealsData", "label": "k", "cells": [4], "refresh": 5, "colour": 1 },
  { "view": "CartWidget", "data": "cartData", "label": "k" },
] } }"#,
        )],
    );
    let messages: Vec<String> = errors(&root).iter().map(|d| d.message.clone()).collect();
    let has = |text: &str| messages.iter().any(|m| m.contains(text));
    assert!(has("`Widget` has no argument `colour:`"), "{messages:?}");
    assert!(has("`name:` \"deals\" is not a type name"), "{messages:?}");
    assert!(has("`data:` \"DealsData\" is not a function name"), "{messages:?}");
    assert!(has("`cells:` is `[width, height]`"), "{messages:?}");
    assert!(has("`refresh:` is a whole number of minutes, at least 15"), "{messages:?}");
    assert!(has("`Widget` needs `name:`"), "{messages:?}");
}

#[test]
fn ipad_support_is_an_opt_in_boolean() {
    for (app, enabled) in
        [("{}", false), (r#"{"supportsTablet":false}"#, false), (r#"{"supportsTablet":true}"#, true)]
    {
        let source = format!(r#"{{"name":"Atlas","app":{app}}}"#);
        let root = package_at("tablet", &[("bloom.json", &source)]);
        assert_eq!(read(&root).expect("manifest").app.supports_tablet, enabled);
    }
    for value in [r#""true""#, "1"] {
        let source = format!(
            r#"{{ "name": "Atlas", "app": {{
  "supportsTablet": {value} }} }}"#
        );
        let root = package_at("tablet-error", &[("bloom.json", &source)]);
        let found = errors(&root);
        assert_eq!(found.len(), 1, "{found:?}");
        assert_eq!(found[0].code, "B0811");
        assert_eq!(found[0].line, 2);
        assert!(found[0].message.contains("`supportsTablet:` is `true` or `false`"));
    }
}

#[test]
fn the_tv_bundle_is_declared_by_its_banner() {
    let root = package_at(
        "tv",
        &[(
            "bloom.json",
            r#"{ "name": "Watch", "app": { "id": "org.mention.app", "tv": { "banner": "assets/tv-banner.png" } } }"#,
        )],
    );
    let manifest = read(&root).unwrap_or_else(|e| panic!("{e:?}"));
    assert_eq!(manifest.app.tv.map(|tv| tv.banner).as_deref(), Some("assets/tv-banner.png"));
    let root = package_at(
        "tv-routes",
        &[(
            "bloom.json",
            r#"{ "name": "Watch", "app": { "tv": { "banner": "b.png", "routes": ["index", "watch/**", "index"] } } }"#,
        )],
    );
    let manifest = read(&root).unwrap_or_else(|e| panic!("{e:?}"));
    assert_eq!(manifest.app.tv.map(|tv| tv.routes), Some(vec!["index".to_string(), "watch/**".to_string()]));

    let root = package_at(
        "tv-mistakes",
        &[(
            "bloom.json",
            r#"{ "name": "Watch", "app": { "tv": { "banner": "assets/tv-banner.jpg", "routes": ["/watch", "watch/**"], "size": 1 } } }"#,
        )],
    );
    let messages: Vec<String> = errors(&root).iter().map(|d| d.message.clone()).collect();
    let has = |text: &str| messages.iter().any(|m| m.contains(text));
    assert!(has("`banner:` \"assets/tv-banner.jpg\" is not a .png"), "{messages:?}");
    assert!(has("`TV` has no argument `size:`"), "{messages:?}");
    assert!(has("`routes:` \"/watch\" is not a route's file"), "{messages:?}");
    let root = package_at("tv-banner", &[("bloom.json", r#"{ "name": "Watch", "app": { "tv": {} } }"#)]);
    let messages: Vec<String> = errors(&root).iter().map(|d| d.message.clone()).collect();
    assert!(messages.iter().any(|m| m.contains("`TV` needs `banner:`")), "{messages:?}");
}

#[test]
fn the_screensaver_is_declared_by_its_screen() {
    use bloom_lang::package::ScreensaverSettings;
    let root = package_at(
        "screensaver",
        &[
            (
                "bloom.json",
                r#"{ "name": "Watch", "app": { "screensaver": { "screen": "screensaver/index.bloom", "idle": 120, "system": true } } }"#,
            ),
            (
                "screensaver/index.bloom",
                "public struct Screensaver: View {\n  public var body: some View { Text(\"z\") }\n}\n",
            ),
        ],
    );
    let manifest = read(&root).unwrap_or_else(|e| panic!("{e:?}"));
    assert_eq!(
        manifest.app.screensaver,
        Some(ScreensaverSettings {
            screen: "screensaver/index.bloom".into(),
            idle: 120,
            system: true,
            on: ScreensaverSettings::form_factors().iter().map(|f| f.to_string()).collect(),
        })
    );
    // A folder like any other: its loose files are a module.
    assert!(manifest.targets.iter().any(|t| t.name == "Screensaver" && t.kind == TargetKind::Module));
    assert!(bloom_lang::screensaver::problems(&root, &manifest).is_empty());

    // The idle and `system` by default.
    let root = package_at(
        "screensaver-defaults",
        &[(
            "bloom.json",
            r#"{ "name": "Watch", "app": { "screensaver": { "screen": "Screensaver.bloom" } } }"#,
        )],
    );
    let manifest = read(&root).unwrap_or_else(|e| panic!("{e:?}"));
    let settings = manifest.app.screensaver.expect("a screensaver");
    assert_eq!((settings.idle, settings.system), (ScreensaverSettings::DEFAULT_IDLE, false));

    let root = package_at(
        "screensaver-mistakes",
        &[(
            "bloom.json",
            r#"{ "name": "Watch", "app": { "screensaver": { "screen": "../saver.js", "idle": 30, "system": "yes", "delay": 1 } } }"#,
        )],
    );
    let messages: Vec<String> = errors(&root).iter().map(|d| d.message.clone()).collect();
    let has = |text: &str| messages.iter().any(|m| m.contains(text));
    assert!(has("`screen:` \"../saver.js\" is not a .bloom file of the package"), "{messages:?}");
    assert!(has("`idle:` is a whole number of seconds, at least 60"), "{messages:?}");
    assert!(has("`system:` is `true` or `false`"), "{messages:?}");
    assert!(has("`Screensaver` has no argument `delay:`"), "{messages:?}");
    // `on`: the form factors it runs on, each once, in the spec's set; every one by default.
    assert_eq!(ScreensaverSettings::form_factors(), ["tv", "phone", "tablet", "desktop", "web"]);
    let root = package_at(
        "screensaver-on",
        &[(
            "bloom.json",
            r#"{ "name": "Watch", "app": { "screensaver": { "screen": "s.bloom", "on": ["tv", "tv", "web"] } } }"#,
        )],
    );
    let settings = read(&root).unwrap_or_else(|e| panic!("{e:?}")).app.screensaver.expect("a screensaver");
    assert_eq!(settings.on, ["tv", "web"]);
    assert!(settings.runs_on("tv") && !settings.runs_on("phone"));
    assert_eq!(settings.on_of(&["phone", "tablet"]), Vec::<&str>::new());
    let root = package_at(
        "screensaver-on-mistakes",
        &[(
            "bloom.json",
            r#"{ "name": "Watch", "app": { "screensaver": { "screen": "s.bloom", "on": ["tv", "watch"] } } }"#,
        )],
    );
    let found = errors(&root);
    assert!(
        found.iter().any(|d| d.code == "B0871" && d.message.contains("names a form factor")),
        "{found:?}"
    );
    let root = package_at(
        "screensaver-on-empty",
        &[(
            "bloom.json",
            r#"{ "name": "Watch", "app": { "screensaver": { "screen": "s.bloom", "on": [] } } }"#,
        )],
    );
    let found = errors(&root);
    assert!(found.iter().any(|d| d.code == "B0871" && d.message.contains("`on:` is empty")), "{found:?}");
    let root = package_at(
        "screensaver-screen",
        &[("bloom.json", r#"{ "name": "Watch", "app": { "screensaver": {} } }"#)],
    );
    let messages: Vec<String> = errors(&root).iter().map(|d| d.message.clone()).collect();
    assert!(messages.iter().any(|m| m.contains("`Screensaver` needs `screen:`")), "{messages:?}");
}

#[test]
fn a_screensaver_screen_in_the_routes_folder_is_b0870() {
    let root = package_at(
        "screensaver-route",
        &[
            (
                "bloom.json",
                r#"{ "name": "Watch", "app": { "screensaver": { "screen": "app/saver.bloom" } } }"#,
            ),
            (
                "app/index.bloom",
                "public struct Home: View {\n  public var body: some View { Text(\"h\") }\n}\n",
            ),
            (
                "app/saver.bloom",
                "public struct Screensaver: View {\n  public var body: some View { Text(\"z\") }\n}\n",
            ),
        ],
    );
    let manifest = read(&root).unwrap_or_else(|e| panic!("{e:?}"));
    let problems = bloom_lang::screensaver::problems(&root, &manifest);
    assert!(
        problems.iter().any(|p| p.code == "B0870" && p.message.contains("is in the routes folder")),
        "{problems:?}"
    );
}

/// The default idle is the spec's (`spec.screensaver.idle`), which the runtimes' generated `ScreensaverSpec` read.
#[test]
fn the_default_idle_is_the_specs() {
    let spec = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/../../spec/language.json"))
        .expect("spec");
    let at = spec.find("\"screensaver\": {").expect("spec.screensaver");
    let idle = spec[at..].find("\"idle\": ").map(|i| &spec[at + i + 8..]).expect("idle");
    let idle: u32 = idle[..idle.find(|c: char| !c.is_ascii_digit()).unwrap_or(0)].parse().expect("a number");
    assert_eq!(idle, bloom_lang::package::ScreensaverSettings::DEFAULT_IDLE);
}

/// A build packs the pictures of the packages it depends on by `path:` beside its own (a sign-in card's photos in the account
/// package, drawn by every app that shows the card): its own first, then the nearer package's, then the farther one's, and the
/// first of a name is the one `Image("name")` draws.
#[test]
fn a_build_packs_its_dependencies_pictures_after_its_own() {
    let core = package_at(
        "pictures_core",
        &[
            ("bloom.json", "{ \"name\": \"Core\", \"dependencies\": { \"Bloom\": \"24.5.0\" } }\n"),
            ("lib/Core/Core.bloom", SESSION),
            ("assets/badge.png", "core badge"),
            ("assets/slide.jpg", "core slide"),
        ],
    );
    let account = package_at(
        "pictures_account",
        &[
            (
                "bloom.json",
                &format!(
                    "{{ \"name\": \"Account\", \"dependencies\": {{ \"Bloom\": \"24.5.0\", \"Core\": {{ \"path\": {:?} }} }} }}\n",
                    core.display().to_string()
                ),
            ),
            ("lib/Account/Account.bloom", SESSION),
            ("assets/signIn/slide.jpg", "account slide"),
            ("assets/signIn/pepe.png", "account pepe"),
        ],
    );
    let manifest = MANIFEST.replace(
        "\"dependencies\": { \"Bloom\": \"24.5.0\" }",
        &format!(
            "\"dependencies\": {{ \"Bloom\": \"24.5.0\", \"Account\": {{ \"path\": {:?} }} }}",
            account.display().to_string()
        ),
    );
    let root = package_at(
        "pictures_app",
        &[
            ("bloom.json", &manifest),
            ("app/index.bloom", "struct HomeScreen: View {\n  var body: some View { Text(\"x\") }\n}\n"),
            ("assets/images/pepe.png", "app pepe"),
        ],
    );
    let manifest = read(&root).unwrap();
    let pictures = bloom_lang::modules::build_pictures(&root, &manifest.app.resources);
    let read = |p: &PathBuf| std::fs::read_to_string(p).unwrap();
    assert_eq!(
        pictures.iter().map(read).collect::<Vec<_>>(),
        ["app pepe", "account slide", "core badge"],
        "the app's pepe over the account's, the account's slide over the core's: {pictures:?}"
    );
}

#[test]
fn the_build_configuration_is_a_module_with_one_value_per_build() {
    let manifest = MANIFEST.replace(
        "  \"dependencies\"",
        "  \"config\": {\n    \"api\": { \"debug\": \"http://localhost:4140\", \"release\": \"https://api.example.com\" },\n    \"pageSize\": 20,\n  },\n  \"dependencies\"",
    );
    let client = "import BuildConfig\n\npublic func apiAddress() -> String { BuildConfig.api }\npublic func pageSize() -> Int { BuildConfig.pageSize }\n";
    let root = shop("config", &[("bloom.json", &manifest), ("lib/Client/Client.bloom", client)]);
    let loaded = bloom_lang::modules::load(&root);
    assert!(loaded.as_ref().is_ok());
    let manifest =
        read(&root).unwrap_or_else(|e| panic!("{:?}", e.iter().map(|d| &d.rendered).collect::<Vec<_>>()));
    assert!(manifest.targets.iter().any(|t| t.name == "BuildConfig"), "{:?}", manifest.targets);
    assert_eq!(deps(&manifest, "Client"), ["BuildConfig"]);
    let written = std::fs::read_to_string(root.join(bloom_lang::build_config::FILE)).unwrap();
    assert!(
        written.contains("#if DEBUG\n  public static let api: String = \"http://localhost:4140\"\n#else\n  public static let api: String = \"https://api.example.com\"\n#endif\n"),
        "{written}"
    );
    assert!(written.contains("  public static let pageSize: Int = 20\n"), "{written}");
    // A module that reads it compiles in a debug build and in a release build, each with its own value.
    let file = root.join("lib/Client/Client.bloom");
    for (debug, value) in [(true, "http://localhost:4140"), (false, "https://api.example.com")] {
        let out =
            compile(client, &file.to_string_lossy(), &Options { debug: Some(debug), ..Options::default() });
        assert!(
            out.diagnostics.is_empty(),
            "{:?}",
            out.diagnostics.iter().map(|d| &d.rendered).collect::<Vec<_>>()
        );
        let config = compile(
            &written,
            &root.join(bloom_lang::build_config::FILE).to_string_lossy(),
            &Options { debug: Some(debug), ..Options::default() },
        );
        assert!(
            config.diagnostics.is_empty(),
            "{:?}",
            config.diagnostics.iter().map(|d| &d.rendered).collect::<Vec<_>>()
        );
        assert!(config.code.contains(value), "{}", config.code);
        let other = if debug { "https://api.example.com" } else { "http://localhost:4140" };
        assert!(!config.code.contains(other), "{}", config.code);
    }
    // Taken out of bloom.json, the module goes.
    std::fs::write(root.join("bloom.json"), MANIFEST).unwrap();
    let manifest = read(&root).unwrap();
    let _ = bloom_lang::file_routes::sync(&root, &manifest);
    assert!(!root.join(bloom_lang::build_config::FILE).exists());
}

#[test]
fn a_build_configuration_without_a_builds_value_or_in_a_library_is_an_error() {
    let manifest = MANIFEST.replace(
        "  \"dependencies\"",
        "  \"config\": { \"api\": { \"debug\": \"http://localhost:4140\" } },\n  \"dependencies\"",
    );
    let root = shop("config-missing", &[("bloom.json", &manifest)]);
    let found = errors(&root);
    let missing = found.iter().find(|d| d.code == "B0818").unwrap_or_else(|| panic!("{found:?}"));
    assert!(missing.message.contains("no value for a release build"), "{}", missing.message);
    let library = "{ \"name\": \"Kit\", \"config\": { \"api\": \"https://api.example.com\" } }\n";
    let root = package_at("config-library", &[("bloom.json", library), ("lib/Kit.bloom", SESSION)]);
    let found = errors(&root);
    assert!(found.iter().any(|d| d.code == "B0818" && d.message.contains("only an app")), "{found:?}");
}

#[test]
fn an_app_exports_its_components_without_replacing_the_hosts_router() {
    let host = MANIFEST.replace(
        "\"dependencies\": { \"Bloom\": \"24.5.0\" }",
        r#""dependencies": { "Bloom": "24.5.0", "Catalog": { "path": "../Catalog" }, "Library": { "path": "../Library" } }"#,
    );
    let catalog = MANIFEST.replace("Shop", "Catalog");
    let tree = package_at(
        "app_dependency",
        &[
            ("Host/bloom.json", &host),
            ("Host/app/index.bloom", HOME),
            ("Catalog/bloom.json", &catalog),
            ("Catalog/app/index.bloom", HOME),
            ("Catalog/components/Feed/First.bloom", FEED),
            ("Catalog/lib/Posts/Post.bloom", POST),
            (
                "Library/Package.bloom",
                r#"let package = Package(name: "Library", targets: [.module("Routes")])"#,
            ),
            ("Library/Sources/Routes/Session.bloom", SESSION),
        ],
    );
    let loaded = bloom_lang::modules::load(&tree.join("Host"));
    let graph: &PackageGraph = loaded.as_ref().as_ref().unwrap_or_else(|e| panic!("{e:?}"));
    let packages = bloom_lang::modules::dependency_packages(graph).unwrap();
    let exports = |package: &str| {
        packages
            .iter()
            .flat_map(|p| &p.modules)
            .filter(|m| m.package == package)
            .map(|m| m.name.as_str())
            .collect::<Vec<_>>()
    };
    assert!(exports("Catalog").contains(&"Feed"));
    assert!(!exports("Catalog").contains(&"Routes"));
    assert_eq!(exports("Library"), ["Routes"]);
    assert!(graph.manifest.targets.iter().any(|target| target.name == "Routes"));
}

#[test]
fn widget_android_receiver_is_optional_and_must_be_a_unique_fully_qualified_class() {
    let source = |receiver: &str| {
        format!(
            r#"{{
      "name":"Shop","app":{{"widgets":[
        {{"name":"Deals","view":"DealsWidget","data":"dealsData","label":"deals","androidReceiver":{receiver}}},
        {{"name":"Cart","view":"CartWidget","data":"cartData","label":"cart","androidReceiver":"org.legacy.CartReceiver"}},
        {{"name":"Prices","view":"PricesWidget","data":"dealsData","label":"prices"}}
      ]}}
    }}"#
        )
    };
    let valid = source(r#""org.legacy.when.DealsReceiver""#);
    let root = package_at(
        "widget-class",
        &[
            ("bloom.json", &valid),
            ("app/index.bloom", "struct Home: View { var body: some View { Text(\"Shop\") } }"),
        ],
    );
    let widgets = read(&root).expect("a full name").app.widgets;
    assert_eq!(widgets[0].android_receiver.as_deref(), Some("org.legacy.when.DealsReceiver"));
    assert!(widgets[2].android_receiver.is_none());
    for name in [
        r#""Receiver""#,
        r#"".Receiver""#,
        r#""a..Receiver""#,
        r#""org.legacy.0Deals""#,
        r#""a.R\" injected=\"true""#,
        r#""a.\u0060Rx""#,
        r#""a.bad/Receiver""#,
        r#""org.legacy.CartReceiver""#,
        "42",
    ] {
        let invalid = source(name);
        let root = package_at("widget-class-mistake", &[("bloom.json", &invalid)]);
        let diagnostics = errors(&root);
        assert!(
            diagnostics.iter().any(|d| d.code == "B0811"
                && (d.message.contains("androidReceiver")
                    || d.message.contains("two widgets use Android receiver"))),
            "{name}: {diagnostics:?}"
        );
    }
}
