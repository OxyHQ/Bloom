//! The kotlin-compose backend on the bench package (`examples/NativeBench`): it checks, emits
//! with no construct left uncovered, and the Kotlin keeps the shapes ADR 0003 describes.

use std::path::Path;

fn bench() -> bloom_native::Program {
    let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../examples/NativeBench");
    match bloom_native::load(&dir) {
        Ok(program) => program,
        Err(problems) => {
            panic!("{}", problems.iter().map(|p| p.message.clone()).collect::<Vec<_>>().join("\n"))
        }
    }
}

fn kotlin() -> String {
    let program = bench();
    let emitted = match bloom_native::emit(&program, bloom_native::Target::KotlinCompose) {
        Ok(files) => files,
        Err(problems) => {
            panic!("{}", problems.iter().map(|p| p.message.clone()).collect::<Vec<_>>().join("\n"))
        }
    };
    emitted.iter().map(|f| format!("// {}\n{}", f.path.display(), f.text)).collect()
}

#[test]
fn the_bench_emits_every_file() {
    let program = bench();
    let files: usize = program.modules.iter().map(|m| m.files.len()).sum();
    let emitted = bloom_native::emit(&program, bloom_native::Target::KotlinCompose).unwrap_or_default();
    assert_eq!(emitted.len(), files);
}

#[test]
fn values_are_data_classes_and_enums() {
    let kt = kotlin();
    assert!(kt.contains("data class Post(\n  override val id: String,"), "{kt}");
    assert!(kt.contains(
        "enum class PrefKey {\n  pushEnabled, likes, boosts, follows, mentions, replies, quotes\n}"
    ));
    assert!(kt.contains("sealed interface PostKind {\n  data object Text : PostKind\n  data class Image(val url: String, val aspect: Double) : PostKind"));
    // A type the program declares takes its extensions' members inside its class.
    assert!(kt.contains("  fun setting(key: PrefKey, on: Boolean): Prefs {"));
    assert!(kt.contains("  val age: String\n    get() {"));
}

#[test]
fn views_are_composables_with_state_and_effects() {
    let kt = kotlin();
    assert!(kt.contains(
        "@Composable\nfun PostRow(post: Post, onLike: (Post) -> Unit, modifier: Modifier = Modifier) {"
    ));
    assert!(kt.contains("var prefs by remember { mutableStateOf(Prefs()) }"));
    assert!(kt.contains("val scope = rememberCoroutineScope()"));
    assert!(kt.contains("suspend fun save(key: PrefKey, on: Boolean) {"));
    assert!(kt.contains("OnChange(prefs) { old, new ->"));
    assert!(kt.contains("when (val s1 = post.kind) {"));
    assert!(kt.contains("is PostKind.Image -> {\n          val url = s1.url"));
}

#[test]
fn modifiers_wrap_outward_as_compose_runs_inward() {
    let kt = kotlin();
    // `.padding(.horizontal, .lg).padding(.vertical, .sm)`: the last written is outermost.
    assert!(kt.contains("modifier = modifier.bloomPadding(Edge.vertical, Space.sm).bloomPadding(Edge.horizontal, Space.lg)"), "{kt}");
}

#[test]
fn the_android_project_is_written() {
    let program = bench();
    let dir = std::env::temp_dir().join(format!("bloom-native-test-{}", std::process::id()));
    bloom_native::android::write_project(&dir, &program, "so.bloom.test").expect("project");
    for file in [
        "settings.gradle.kts",
        "app/build.gradle.kts",
        "app/src/main/AndroidManifest.xml",
        "app/src/main/kotlin/so/bloom/test/MainActivity.kt",
        "app/src/main/kotlin/so/oxy/bloom/ui/Views.kt",
        "app/src/main/kotlin/so/oxy/bloom/std/Platform.kt",
    ] {
        assert!(dir.join(file).is_file(), "{file}");
    }
    let manifest = std::fs::read_to_string(dir.join("app/src/main/AndroidManifest.xml")).unwrap_or_default();
    // `BloomPlatform.context` is set as the app starts, for an app's `extern native` objects.
    assert!(
        manifest.contains("android:name=\"so.oxy.bloom.std.BloomPlatformInit\"")
            && manifest.contains("android:authorities=\"${applicationId}.bloom-platform\"")
            && manifest.contains("android:exported=\"false\""),
        "{manifest}"
    );
    // aapt refuses `--` inside an XML comment.
    assert!(!manifest.split("<!--").skip(1).any(|c| c.split("-->").next().unwrap_or("").contains("--")));
    let _ = std::fs::remove_dir_all(&dir);
}

/// An application ID with a Java reserved word (`org.mention.app.native`, the native host's) keeps
/// its ID; its code's package and `R` take the word with a `_`.
#[test]
fn a_reserved_word_in_the_application_id_is_kept_out_of_the_namespace() {
    assert_eq!(bloom_native::android::namespace_of("org.mention.app.native"), "org.mention.app.native_");
    assert_eq!(bloom_native::android::namespace_of("so.bloom.test"), "so.bloom.test");
    let program = bench();
    let dir = std::env::temp_dir().join(format!("bloom-native-ns-{}", std::process::id()));
    bloom_native::android::write_project(&dir, &program, "org.mention.app.native").expect("project");
    let gradle = std::fs::read_to_string(dir.join("app/build.gradle.kts")).unwrap_or_default();
    let activity =
        std::fs::read_to_string(dir.join("app/src/main/kotlin/org/mention/app/native_/MainActivity.kt"))
            .unwrap_or_default();
    let _ = std::fs::remove_dir_all(&dir);
    assert!(gradle.contains("namespace = \"org.mention.app.native_\""), "{gradle}");
    assert!(gradle.contains("applicationId = \"org.mention.app.native\""), "{gradle}");
    assert!(
        activity.starts_with("// Generated") && activity.contains("package org.mention.app.native_\n"),
        "{activity}"
    );
}

/// A program that compiles the standard library's HTTP (`--std JSON,Core,HTTP`) gets its externs in
/// the project and in `--runtime` (the standard library is one module, `Bloom`, of many files).
#[test]
fn the_http_externs_come_with_the_http_module() {
    let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../examples/NativeBench");
    let with = bloom_native::load_modules(&dir, &["JSON", "Core", "HTTP"], None)
        .unwrap_or_else(|p| panic!("{}", p[0].message));
    let without = bloom_native::load_modules(&dir, &["JSON", "Core"], None)
        .unwrap_or_else(|p| panic!("{}", p[0].message));
    let has = |p: &bloom_native::Program| {
        bloom_native::android::runtime_sources(p)
            .iter()
            .any(|f| f.path.to_string_lossy().ends_with("so/oxy/bloom/std/HttpExterns.kt"))
    };
    assert!(has(&with));
    assert!(!has(&without));
}

/// The app's navigation on Compose (ADR 0004's native host): the stack, its routes' paths
/// (`Routable`), and `push` / `dismiss` as the runtime's functions.
#[test]
fn navigation_is_the_runtimes_stack_over_routable_routes() {
    let root = std::env::temp_dir().join(format!("bloom-native-nav-{}", std::process::id()));
    let module = root.join("Sources/Nav");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Nav\",\n  platforms: [.android(26)],\n  targets: [.module(\"Nav\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("App.bloom"),
        "public enum Route: Routable {\n  case home\n  case post(id: String)\n  case settings\n}\n\n\
         public struct App: View {\n  var body: some View {\n    NavigationStack(root: Route.home, sheets: [Route.settings]) { route in\n      switch route {\n      case .home: Button(\"Open\") { push(Route.post(id: \"42\")) }\n      case .post(let id): Button(\"Back \\(id)\") { dismiss() }\n      case .settings: Text(\"Settings\")\n      }\n    }\n  }\n}\n",
    )
    .expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let kt: String = files.iter().map(|f| f.text.clone()).collect();
    for want in [
        "sealed interface Route : Routable {",
        "data object Home : Route { override val routeSegments: List<String> get() = listOf(\"home\") }",
        "data class Post(val id: String) : Route { override val routeSegments: List<String> get() = listOf(\"post\", id.toString()) }",
        "NavigationStack<Route>(root = Route.Home, sheets = listOf(Route.Settings), modifier = modifier) { route ->",
        "push(Route.Post(id = \"42\"))",
        "dismiss()",
    ] {
        assert!(kt.contains(want), "{want}\n{kt}");
    }
}

/// Deep links: the manifest's filters for the app's scheme and, verified, its `links:` hosts, and
/// each `Routable` enum's way back from a path to a route.
#[test]
fn a_deep_link_opens_the_route_its_path_names() {
    let root = std::env::temp_dir().join(format!("bloom-native-links-{}", std::process::id()));
    let module = root.join("Sources/Links");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Mention\",\n  platforms: [.android(26)],\n  app: App(id: \"org.mention.app\", schemes: [\"mention\"], links: [\"mention.org\", \"www.mention.org\"]),\n  targets: [.module(\"Links\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("App.bloom"),
        "public enum Route: Routable {\n  case home\n  case post(id: String)\n  case page(n: Int)\n  case pick(of: [String])\n  case trendGraph\n  case search(query: String?)\n  case liveRoom(id: String, tab: String?)\n}\n\n\
         public enum Tabbed: Routable {\n  case feed\n  case videos\n}\n\n\
         public struct App: View {\n  var body: some View {\n    NavigationStack(root: Route.home) { route in\n      Text(\"Hi\")\n    }\n  }\n}\n",
    )
    .expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let dir = root.join("project");
    bloom_native::android::write_project(&dir, &program, "org.mention.app.dev").expect("project");
    let manifest = std::fs::read_to_string(dir.join("app/src/main/AndroidManifest.xml")).unwrap_or_default();
    let activity =
        std::fs::read_to_string(dir.join("app/src/main/kotlin/org/mention/app/dev/MainActivity.kt"))
            .unwrap_or_default();
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let kt: String = files.iter().map(|f| f.text.clone()).collect();
    for want in [
        "override val routeTable: RouteTable? get() = Companion",
        "if (segments.size == 1 && segments[0] == \"home\") {\n        return Home\n",
        "if (segments.size == 2 && segments[0] == \"post\") {\n        val v0 = segments[1]\n        return Post(v0)\n",
        "val v0 = segments[1].toLongOrNull() ?: return null\n        return Page(v0)",
        "if (segments.size == 1) entries.firstOrNull { routeSegment(it.name) == segments[0] } else null",
        // The one list both route tables hold to (bloomc's navigation tests, routing.ts's): a
        // case's segment is its kebab name, and an Optional last value may be left off.
        "data object TrendGraph : Route { override val routeSegments: List<String> get() = listOf(\"trend-graph\") }",
        "if (segments.size == 1 && segments[0] == \"trend-graph\") {\n        return TrendGraph\n",
        "get() = listOf(\"search\") + listOfNotNull(query?.toString())",
        "if ((segments.size == 1 || segments.size == 2) && segments[0] == \"search\") {\n        val v0 = segments.getOrNull(1)\n        return Search(v0)\n",
        "get() = listOf(\"live-room\", id.toString()) + listOfNotNull(tab?.toString())",
        "if ((segments.size == 2 || segments.size == 3) && segments[0] == \"live-room\") {\n        val v0 = segments[1]\n        val v1 = segments.getOrNull(2)\n        return LiveRoom(v0, v1)\n",
    ] {
        assert!(kt.contains(want), "{want}\n{kt}");
    }
    // A list is no path segment: no link opens `.pick`.
    assert!(!kt.contains("segments[0] == \"pick\""), "{kt}");
    assert!(
        manifest.contains("<intent-filter android:autoVerify=\"true\">")
            && manifest.contains("<data android:scheme=\"https\" />")
            && manifest.contains("<data android:host=\"mention.org\" />")
            && manifest.contains("<data android:host=\"www.mention.org\" />")
            && manifest.contains("<data android:scheme=\"mention\" />")
            && manifest.contains("android:name=\"android.intent.category.BROWSABLE\""),
        "{manifest}"
    );
    assert!(
        activity.contains("intent?.data?.let { Navigation.open(it) }")
            && activity.contains("override fun onNewIntent(intent: android.content.Intent)"),
        "{activity}"
    );
}

/// `navigate("/t/[name]", name: term)` on Kotlin is the runtime's action over the stack's routes,
/// and `--std Navigation` brings no second `NavigationStack`: the runtime is it.
#[test]
fn navigate_is_the_runtimes_action_and_the_std_navigation_is_the_runtime() {
    let root = std::env::temp_dir().join(format!("bloom-native-navigate-{}", std::process::id()));
    let module = root.join("Sources/Trends");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Trends\",\n  platforms: [.android(26)],\n  targets: [.module(\"Trends\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Trends.bloom"),
        "public struct Trends: View {\n  let term: String\n  var body: some View {\n    VStack {\n      Button(\"Open\") { navigate(\"/t/[name]\", name: term)() }\n      Button(\"Home\") { navigate(\"/\")() }\n    }\n  }\n}\n",
    )
    .expect("source");
    let program = bloom_native::load_with_std(&root, &["Navigation", "Core"])
        .unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let kt: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(kt.contains("navigate(\"/t/[name]\", mapOf(\"name\" to (term)))()"), "{kt}");
    assert!(kt.contains("navigate(\"/\")()"), "{kt}");
    assert!(!kt.contains("navigationRoot") && !kt.contains("navigationPush"), "{kt}");
}

#[test]
fn swiftui_is_reported_not_built() {
    let program = bench();
    assert!(bloom_native::emit(&program, bloom_native::Target::SwiftUI).is_err());
}

#[test]
fn a_text_of_runs_is_one_annotated_text_and_a_row_shrinks_by_factor() {
    let kt = kotlin();
    assert!(
        kt.contains("Text(buildList<TextRun> { add(TextRun(\"Read \")); add(TextRun(\"this\", color = Colors.primary, weight = "),
        "{kt}"
    );
    assert!(kt.contains("addAll(words.map { w -> (if ("), "{kt}");
    // The bench's name line: the handle gives way before the name, as React Native's flex-shrink.
    assert!(kt.contains(".flexShrink(1f)") && kt.contains(".flexShrink(10f)"), "{kt}");
}

/// The screen's chrome (`.title`, `.header`, `.toolbar`) is the host's in an island, so an island's
/// view ignores it; in a module of the native host (ADR 0004) it is the runtime's `ScreenChrome`
/// with Bloom's floating `PageHeader`, and `.header(false)` draws none.
#[test]
fn screen_modifiers_are_ignored_in_an_island_and_drawn_by_the_native_host() {
    let root = std::env::temp_dir().join(format!("bloom-native-screen-{}", std::process::id()));
    let module = root.join("Sources/FeedIsland");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Screens\",\n  platforms: [.android(26)],\n  targets: [.module(\"FeedIsland\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("FeedIsland.bloom"),
        "public struct FeedIsland: View {\n  var body: some View {\n    Text(\"Feed\").title(\"Feed\").toolbar { Button(Icon(.search)).label(\"Search\").onPress { } }\n  }\n}\npublic struct Bare: View {\n  var body: some View {\n    Text(\"Bare\").header(false)\n  }\n}\n",
    )
    .expect("source");
    let only = vec!["FeedIsland".to_string()];
    let island =
        bloom_native::load_modules(&root, &[], Some(&only)).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&island);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(!text.contains("ScreenChrome") && !text.contains("PageHeader"), "{text}");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(
        text.contains("ScreenChrome(header = {") && text.contains("PageHeader(title = \"Feed\", toolbar = {"),
        "{text}"
    );
    assert!(text.contains("Button({") && text.contains("label = \"Search\""), "{text}");
    assert!(text.contains("ScreenChrome(header = null)"), "{text}");
}

/// A view's own colours (`.colorPreset`, `.seed`; Bloom `Screen`'s) are the runtime's
/// `BloomColorScope` around it and, on a screen, around its chrome too: a profile's colour
/// reaches its header and the surface behind it, not only its content.
#[test]
fn color_preset_and_seed_scope_the_view_and_its_screen_chrome() {
    let root = std::env::temp_dir().join(format!("bloom-native-colors-{}", std::process::id()));
    let module = root.join("Sources/Profiles");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Profiles\",\n  platforms: [.android(26)],\n  targets: [.module(\"Profiles\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Profiles.bloom"),
        "public struct Profile: View {\n  let color: String\n  var body: some View {\n    Text(\"P\").title(\"P\").seed(color)\n  }\n}\npublic struct Preset: View {\n  let warm: Bool\n  var body: some View {\n    VStack {\n      Text(\"R\").colorPreset(.forestFire)\n      Text(\"W\").colorPreset(warm ? .rose : .teal)\n    }\n  }\n}\n",
    )
    .expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    let scope = text.find("BloomColorScope(seed = color) {").unwrap_or_else(|| panic!("{text}"));
    let chrome = text.find("ScreenChrome(header = {").unwrap_or_else(|| panic!("{text}"));
    assert!(scope < chrome, "the seed's scope holds the screen's chrome: {text}");
    assert!(text.contains("BloomColorScope(colorPreset = \"forest-fire\") {"), "{text}");
    assert!(text.contains("BloomColorScope(colorPreset = (if (warm) \"rose\" else \"teal\")) {"), "{text}");
}

/// An app target at the package's root (`.app("Mention", path: ".")`, the React Native app's own)
/// builds natively from the manifest's targets: its files in subdirectories too (each its own
/// Kotlin file name), its module dependency, and without its `nativeExclude:` files, which the
/// React Native build still compiles (lang-native-host-2: Mention's RN-free Android app).
#[test]
fn an_app_target_builds_natively_without_its_native_excludes() {
    let root = std::env::temp_dir().join(format!("bloom-native-app-target-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in [
        (
            "Package.bloom",
            "let package = Package(\n  name: \"Mention\",\n  platforms: [.android(26)],\n  targets: [\n    .app(\"Mention\", path: \".\", dependencies: [\"FeedIsland\"], nativeExclude: [\"components/Batches\", \"app/web-only.bloom\"]),\n    .module(\"FeedIsland\", path: \"Sources/FeedIsland\"),\n  ]\n)\n",
        ),
        ("Sources/FeedIsland/Feed.bloom", "public func feedTitle() -> String {\n  \"Feed\"\n}\n"),
        (
            "app/index.bloom",
            "import FeedIsland\n\npublic func home() -> String {\n  feedTitle() + helper()\n}\n",
        ),
        ("app/(tabs)/index.bloom", "public func tabs() -> String {\n  \"tabs\"\n}\n"),
        ("lib/helper.bloom", "func helper() -> String {\n  \"!\"\n}\n"),
        // Not Kotlin-ready: left out of the native build.
        ("components/Batches/Rn.bloom", "public func rn() -> String {\n  undeclaredName()\n}\n"),
        ("app/web-only.bloom", "public func web() -> String {\n  alsoUndeclared\n}\n"),
    ] {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().expect("dir")).expect("package");
        std::fs::write(path, text).expect("source");
    }
    let program = bloom_native::load(&root)
        .unwrap_or_else(|p| panic!("{:?}", p.iter().map(|p| &p.message).collect::<Vec<_>>()));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let mut names: Vec<String> = files.iter().map(|f| f.path.to_string_lossy().into_owned()).collect();
    names.sort();
    assert_eq!(
        names,
        [
            "bloom/mention/feedisland/Feed.kt",
            "bloom/mention/mention/app_index.kt",
            "bloom/mention/mention/app_tabs_index.kt",
            "bloom/mention/mention/lib_helper.kt",
        ],
        "{names:?}"
    );
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(text.contains("return feedTitle() + helper()"), "{text}");
}

/// A struct another module declares, built without a field whose default is a struct value
/// (`FeedPost.warningLabels = WarningLabels()`): the data class's own default (lang-native-host-1,
/// Mention #2290's B0206).
#[test]
fn a_struct_valued_default_of_another_module_is_taken() {
    let root = std::env::temp_dir().join(format!("bloom-native-struct-default-{}", std::process::id()));
    for (path, text) in [
        (
            "Package.bloom",
            "let package = Package(\n  name: \"Defaults\",\n  platforms: [.android(26)],\n  targets: [.module(\"Feed\"), .module(\"Rows\", dependencies: [\"Feed\"])]\n)\n",
        ),
        (
            "Sources/Feed/FeedData.bloom",
            "public struct WarningLabels {\n  public var show: String = \"Show\"\n}\n\npublic struct FeedPost {\n  public var id: String\n  public var warningLabels: WarningLabels = WarningLabels()\n}\n",
        ),
        (
            "Sources/Rows/Rows.bloom",
            "import Feed\n\npublic func made() -> FeedPost {\n  FeedPost(id: \"1\")\n}\n",
        ),
    ] {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().expect("dir")).expect("package");
        std::fs::write(path, text).expect("source");
    }
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(text.contains("val warningLabels: WarningLabels = WarningLabels()"), "{text}");
    assert!(text.contains("return FeedPost(\"1\")"), "{text}");
}

/// A file imports the Kotlin packages of the modules it imports, not every module's: two modules
/// that each declare `renderURL` (Mention's FeedIsland and MentionPost) never meet in a file that
/// imports only one of them, where Kotlin's star imports made the call ambiguous.
#[test]
fn a_file_imports_only_the_modules_it_imports() {
    let root = std::env::temp_dir().join(format!("bloom-native-file-imports-{}", std::process::id()));
    for (path, text) in [
        (
            "Package.bloom",
            "let package = Package(\n  name: \"Imports\",\n  platforms: [.android(26)],\n  targets: [.module(\"Feed\"), .module(\"Post\"), .module(\"Host\", dependencies: [\"Feed\", \"Post\"])]\n)\n",
        ),
        (
            "Sources/Feed/Feed.bloom",
            "public func renderURL(_ ref: String) -> String {\n  \"feed/\\(ref)\"\n}\n",
        ),
        (
            "Sources/Post/Post.bloom",
            "public func renderURL(_ ref: String) -> String {\n  \"post/\\(ref)\"\n}\n",
        ),
        (
            "Sources/Host/Rows.bloom",
            "import Feed\n\npublic func avatar() -> String {\n  renderURL(\"a\")\n}\n",
        ),
        (
            "Sources/Host/Items.bloom",
            "import Post\n\npublic func picture() -> String {\n  renderURL(\"b\")\n}\n",
        ),
    ] {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().expect("dir")).expect("package");
        std::fs::write(path, text).expect("source");
    }
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let file = |stem: &str| {
        files
            .iter()
            .find(|f| f.path.file_stem().is_some_and(|s| s == stem))
            .map(|f| f.text.clone())
            .unwrap_or_else(|| panic!("no {stem}.kt"))
    };
    let rows = file("Rows");
    assert!(rows.contains("import bloom.imports.feed.*"), "{rows}");
    assert!(!rows.contains("import bloom.imports.post.*"), "{rows}");
    let items = file("Items");
    assert!(items.contains("import bloom.imports.post.*"), "{items}");
    assert!(!items.contains("import bloom.imports.feed.*"), "{items}");
}

/// The kotlin-compose build is Android's (#1152's compile conditions): `#if os(Android)` keeps its
/// branch, and `os(web)`'s and `os(iOS)`'s are dropped, a web-only import with them.
#[test]
fn the_build_is_android_for_compile_conditions() {
    let root = std::env::temp_dir().join(format!("bloom-native-conditions-{}", std::process::id()));
    let module = root.join("Sources/Probe");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Conditions\",\n  platforms: [.android(26)],\n  targets: [.module(\"Probe\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Probe.bloom"),
        "#if os(web)\nimport { webOnly } from \"./web-only\"\npublic func platformName() -> String { \"web\" }\n#elseif os(iOS)\npublic func platformName() -> String { \"iOS\" }\n#else\npublic func platformName() -> String { \"Android\" }\n#endif\n\npublic func shown() -> String {\n  #if os(Android)\n  return \"on Android\"\n  #else\n  return \"elsewhere\"\n  #endif\n}\n",
    )
    .expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(text.contains("\"Android\"") && text.contains("\"on Android\""), "{text}");
    assert!(!text.contains("\"web\"") && !text.contains("\"iOS\"") && !text.contains("elsewhere"), "{text}");
}

#[test]
fn the_android_project_takes_the_apps_name_version_and_launcher_icon() {
    let root = std::env::temp_dir().join(format!("bloom-native-icon-{}", std::process::id()));
    let module = root.join("Sources/App");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::create_dir_all(root.join("assets")).expect("assets");
    // Real PNGs: Bloom scales each to the densities' sizes.
    for name in ["icon.png", "fg.png", "mono.png"] {
        let mut png = Vec::new();
        {
            let mut encoder = png::Encoder::new(&mut png, 64, 64);
            encoder.set_color(png::ColorType::Rgba);
            encoder.set_depth(png::BitDepth::Eight);
            let mut writer = encoder.write_header().expect("header");
            writer.write_image_data(&vec![200u8; 64 * 64 * 4]).expect("pixels");
        }
        std::fs::write(root.join("assets").join(name), png).expect("image");
    }
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Mention\",\n  platforms: [.android(26)],\n  app: App(id: \"org.mention.app\", version: \"3.0.0\", build: 3000000, displayName: \"Mention\", icon: \"assets/icon.png\", adaptiveIcon: AdaptiveIcon(foreground: \"assets/fg.png\", background: \"#0B0B0F\", monochrome: \"assets/mono.png\")),\n  targets: [.module(\"App\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("App.bloom"),
        "public struct App: View {\n  var body: some View {\n    Text(\"Hi\")\n  }\n}\n",
    )
    .expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let dir = root.join("project");
    bloom_native::android::write_project(&dir, &program, "org.mention.app.dev").expect("project");
    let read = |p: &str| std::fs::read_to_string(dir.join(p)).unwrap_or_default();
    let manifest = read("app/src/main/AndroidManifest.xml");
    let gradle = read("app/build.gradle.kts");
    let strings = read("app/src/main/res/values/strings.xml");
    let res = dir.join("app/src/main/res");
    let size = |p: &str| {
        let bytes = std::fs::read(res.join(p)).unwrap_or_default();
        if bytes.len() < 24 { 0 } else { u32::from_be_bytes([bytes[16], bytes[17], bytes[18], bytes[19]]) }
    };
    let sizes = (size("mipmap-mdpi/ic_launcher.png"), size("mipmap-xxxhdpi/ic_launcher_foreground.png"));
    let present: Vec<bool> = [
        "mipmap-xxxhdpi/ic_launcher.png",
        "mipmap-hdpi/ic_launcher_round.png",
        "mipmap-xxxhdpi/ic_launcher_foreground.png",
        "mipmap-mdpi/ic_launcher_monochrome.png",
        "mipmap-anydpi-v26/ic_launcher.xml",
        "mipmap-anydpi-v26/ic_launcher_round.xml",
        "values/ic_launcher_background.xml",
    ]
    .iter()
    .map(|p| res.join(p).is_file())
    .collect();
    let _ = std::fs::remove_dir_all(&root);
    assert!(
        manifest.contains("android:icon=\"@mipmap/ic_launcher\"")
            && manifest.contains("android:roundIcon=\"@mipmap/ic_launcher_round\""),
        "{manifest}"
    );
    assert!(
        gradle.contains("versionCode = 3000000") && gradle.contains("versionName = \"3.0.0\""),
        "{gradle}"
    );
    assert!(gradle.contains("applicationId = \"org.mention.app.dev\""), "{gradle}");
    assert!(strings.contains(">Mention<"), "{strings}");
    assert!(present.iter().all(|p| *p), "{present:?}");
    assert_eq!(sizes, (48, 432));
}

#[test]
fn a_program_of_the_data_module_is_written_its_runtime() {
    // The standard library is one module, `Bloom`: `--std Data` is its Data.bloom, and the data
    // layer's Kotlin (`so.oxy.bloom.data`, `DataExterns.kt`) is written beside a program that has it.
    let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../examples/NativeBench");
    let paths = |std: &[&str]| -> Vec<String> {
        let program =
            bloom_native::load_modules(&dir, std, None).unwrap_or_else(|p| panic!("{}", p[0].message));
        bloom_native::android::runtime_sources(&program)
            .into_iter()
            .map(|f| f.path.display().to_string())
            .collect()
    };
    let with = paths(&["Data"]);
    for file in [
        "so/oxy/bloom/data/Environment.kt",
        "so/oxy/bloom/data/Query.kt",
        "so/oxy/bloom/data/QueryObserver.kt",
        "so/oxy/bloom/std/DataExterns.kt",
    ] {
        assert!(with.iter().any(|p| p == file), "{file} is not written for --std Data");
    }
    assert!(!paths(&[]).iter().any(|p| p.starts_with("so/oxy/bloom/data/")));
}

#[test]
fn a_menus_rows_take_their_options_and_press_as_parameters() {
    let root = std::env::temp_dir().join(format!("bloom-native-menu-{}", std::process::id()));
    let module = root.join("Sources/Menus");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Menus\",\n  platforms: [.android(26)],\n  targets: [.module(\"Menus\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Menus.bloom"),
        "let linkGlyph: Glyph = .link\n\
         public struct Menus: View {\n\
         \x20 @State private var sort: String = \"best\"\n\
         \x20 @State private var open: Bool = false\n\
         \x20 @State private var last: String = \"\"\n\
         \x20 var body: some View {\n\
         \x20   Menu(Icon(.moreFill).label(\"More\")) {\n\
         \x20     Item(\"Copy link\").icon(linkGlyph).onPress { last = \"copy\" }\n\
         \x20     Item(\"Archived\").disabled().onPress { last = \"archived\" }\n\
         \x20     Divider()\n\
         \x20     Section {\n\
         \x20       Item(\"Best\").tag(\"best\")\n\
         \x20     }\n\
         \x20     .title(\"Sort by\")\n\
         \x20     .selection($sort)\n\
         \x20     Item(\"Delete\").iconSize(.lg).iconForeground(.error).destructive().keepOpen().onPress { last = \"delete\" }\n\
         \x20   }\n\
         \x20   .menuStyle(.dropdown)\n\
         \x20   .presented($open)\n\
         \x20 }\n\
         }\n",
    )
    .expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    // A row's press is its own (it chooses the row and closes the menu), never a modifier's tap.
    assert!(text.contains("Item(\"Copy link\", icon = linkGlyph, onPress = {"), "{text}");
    assert!(text.contains("Item(\"Archived\", disabled = true, onPress = {"), "{text}");
    assert!(!text.contains("bloomOnPress") && !text.contains("bloomDisabled"), "{text}");
    assert!(
        text.contains("iconSize = IconSize.lg") && text.contains("iconForeground = Colors.error"),
        "{text}"
    );
    assert!(text.contains("destructive = true, keepOpen = true"), "{text}");
    assert!(text.contains("Section(title = \"Sort by\", selection = MenuSelection("), "{text}");
    assert!(text.contains("menuStyle = MenuStyle.dropdown, presented = Binding("), "{text}");
    assert!(text.contains("Icon(Icons.moreFill, label = \"More\")"), "{text}");
}

#[test]
fn an_own_screen_runs_under_the_status_bar_on_its_own_background() {
    let root = std::env::temp_dir().join(format!("bloom-native-own-{}", std::process::id()));
    let module = root.join("Sources/Reels");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Reels\",\n  platforms: [.android(26)],\n  targets: [.module(\"Reels\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Reels.bloom"),
        "public struct Reels: View {\n  var body: some View {\n    Text(\"Reel\").ownScreen().screenBackground(.black)\n  }\n}\npublic struct Kept: View {\n  var body: some View {\n    Text(\"Feed\").title(\"Feed\").screenBackground(.card)\n  }\n}\n",
    )
    .expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(
        text.contains("ScreenChrome(header = null, ownScreen = true, background = Colors.black)"),
        "{text}"
    );
    assert!(
        text.contains("PageHeader(title = \"Feed\")") && text.contains(", background = Colors.card)"),
        "{text}"
    );
}

#[test]
fn a_screens_back_label_names_its_back_button_and_an_in_page_header_is_the_native_one() {
    let root = std::env::temp_dir().join(format!("bloom-native-back-label-{}", std::process::id()));
    let module = root.join("Sources/Back");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Back\",\n  platforms: [.android(26)],\n  targets: [.module(\"Back\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Back.bloom"),
        "public struct Search: View {\n\
         \x20 var body: some View {\n\
         \x20   Text(\"Results\")\n\
         \x20     .title(\"Search\")\n\
         \x20     .backLabel(\"Back\")\n\
         \x20 }\n\
         }\n\
         public struct Explore: View {\n\
         \x20 var body: some View {\n\
         \x20   Text(\"Trends\")\n\
         \x20     .header(Header(\"Explore\").presentation(.floating).backLabel(\"Atrás\").inPage())\n\
         \x20 }\n\
         }\n",
    )
    .expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(text.contains("PageHeader(title = \"Search\", backLabel = \"Back\")"), "{text}");
    assert!(text.contains("PageHeader(title = \"Explore\", backLabel = \"Atrás\")"), "{text}");
}

#[test]
fn a_screens_footer_replaces_the_bar_and_its_header_overlays_the_content() {
    let root = std::env::temp_dir().join(format!("bloom-native-footer-{}", std::process::id()));
    let module = root.join("Sources/Footer");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Footer\",\n  platforms: [.android(26)],\n  targets: [.module(\"Footer\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Footer.bloom"),
        "public struct Home: View {\n\
         \x20 let signedIn: Bool\n\
         \x20 var body: some View {\n\
         \x20   Text(\"Feed\")\n\
         \x20     .footer {\n\
         \x20       Text(\"Sign in\")\n\
         \x20     }\n\
         \x20     .replacesBottomBar(!signedIn)\n\
         \x20 }\n\
         }\n\
         public struct Profile: View {\n\
         \x20 let banner: Bool\n\
         \x20 var body: some View {\n\
         \x20   Text(\"Profile\")\n\
         \x20     .title(\"Nate\")\n\
         \x20     .headerPlacement(banner ? .overlay : .inset)\n\
         \x20 }\n\
         }\n",
    )
    .expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    // A footer alone draws no header; it is the screen's own argument, as is its bar's replacement.
    assert!(text.contains("ScreenChrome(header = null, footer = {"), "{text}");
    assert!(text.contains("replacesBottomBar = !signedIn"), "{text}");
    assert!(
        text.contains("headerPlacement = (if (banner) ChromePlacement.overlay else ChromePlacement.inset)"),
        "{text}"
    );
}

/// A view exported under a node's name (Mention's `public let EmptyState = EmptyStateView`): in its
/// own module's file, the checker's `EmptyState(…)` is the language's node, drawn by the runtime's
/// `EmptyState` with its modifiers; in another file the name is the app's view.
#[test]
fn a_view_alias_under_a_node_name_draws_the_node_where_the_checker_reads_one() {
    let root = std::env::temp_dir().join(format!("bloom-native-alias-node-{}", std::process::id()));
    let module = root.join("Sources/App");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"AliasPkg\",\n  platforms: [.android(26)],\n  targets: [.module(\"App\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("EmptyStateView.bloom"),
        include_str!("../../lang/tests/fixtures/emit/view_alias_node_name.bloom"),
    )
    .expect("source");
    std::fs::write(
        module.join("Other.bloom"),
        "public struct Other: View {\n  var body: some View {\n    EmptyState(title: \"Nothing\")\n  }\n}\n",
    )
    .expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text = |name: &str| -> String {
        files.iter().filter(|f| f.path.ends_with(name)).map(|f| f.text.clone()).collect()
    };
    let own = text("EmptyStateView.kt");
    assert!(
        own.contains("EmptyState(title = title!!, style = EmptyStateStyle.compact, modifier = modifier)"),
        "{own}"
    );
    assert!(!own.contains("EmptyStateView(title!!"), "{own}");
    let other = text("Other.kt");
    assert!(other.contains("EmptyStateView(\"Nothing\""), "{other}");
}

/// An avatar group's cluster layouts, a press on a member and its hover card are not drawn on
/// Kotlin yet, nor members that are not one of the app's structs: each is a problem naming it.
#[test]
fn an_avatar_group_reports_what_it_does_not_draw() {
    let root = std::env::temp_dir().join(format!("bloom-native-avatars-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Faces");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Faces\",\n  platforms: [.android(26)],\n  targets: [.module(\"Faces\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Faces.bloom"),
        "public struct Face {\n  public var id: String\n}\n\npublic struct Faces: View {\n  let faces: [Face]\n  let names: [String]\n  var body: some View {\n    VStack {\n      AvatarGroup(faces).layout(.cluster)\n      AvatarGroup(faces).onPressItem { item, index in print(index) }\n      AvatarGroup(names)\n    }\n  }\n}\n",
    )
    .expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (_, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    let messages: Vec<&str> = problems.iter().map(|p| p.message.as_str()).collect();
    assert_eq!(
        messages,
        [
            "kotlin-compose: AvatarGroup's cluster and conversation layouts is not supported by this backend yet",
            "kotlin-compose: AvatarGroup's `.onPressItem` is not supported by this backend yet",
            "kotlin-compose: AvatarGroup's members other than a list of the app's structs is not supported by this backend yet",
        ],
fn a_program_of_the_storage_module_is_written_bloom_storages_stores() {
    // `--std Storage`: Storage.bloom's externs (`StorageExterns.kt`) over Bloom's own storage
    // module's stores (`BloomStorage`'s Stores.kt and Databases.kt), the files a React Native build
    // keeps the same values in. A program without Storage is written none of them.
    let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../examples/NativeBench");
    let paths = |std: &[&str]| -> Vec<String> {
        let program =
            bloom_native::load_modules(&dir, std, None).unwrap_or_else(|p| panic!("{}", p[0].message));
        bloom_native::android::runtime_sources(&program)
            .into_iter()
            .map(|f| f.path.display().to_string())
            .collect()
    };
    let with = paths(&["Storage"]);
    for file in [
        "so/oxy/bloom/storage/Stores.kt",
        "so/oxy/bloom/storage/Databases.kt",
        "so/oxy/bloom/std/StorageExterns.kt",
    ] {
        assert!(with.iter().any(|p| p == file), "{file} is not written for --std Storage");
    }
    let without = paths(&["JSON", "Core"]);
    assert!(
        !without.iter().any(|p| p.starts_with("so/oxy/bloom/storage/") || p.ends_with("StorageExterns.kt"))
    );
}
