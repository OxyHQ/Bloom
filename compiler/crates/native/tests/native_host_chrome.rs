//! The native host's emitter (ADR 0004) on Kotlin: the application ID's namespace, the HTTP
//! externs, the app's navigation, menus and own screens. Moved out of `emit.rs` (lane rule: new
//! tests in their own file).

use std::path::Path;

fn bench() -> bloom_native::Program {
    let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../examples/NativeBench");
    match bloom_native::load(&dir) {
        Ok(program) => program,
        Err(problems) => {
            panic!("{}", problems.iter().map(|p| p.message.clone()).collect::<Vec<_>>().join("\n"))
        }
    }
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
    let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../examples/NativeBench");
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
        "data class Post(val id: String) : Route { override val routeSegments: List<String> get() = listOf(\"post\", \"${id}\") }",
        "NavigationStack<Route>(root = Route.Home, sheets = listOf(Route.Settings), modifier = modifier) { route ->",
        "push(Route.Post(id = \"42\"))",
        "dismiss()",
    ] {
        assert!(kt.contains(want), "{want}\n{kt}");
    }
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
        text.contains("ScreenChrome(topToolbar = null, ownScreen = true, background = Colors.black)"),
        "{text}"
    );
    assert!(
        text.contains("TopToolbar(title = \"Feed\")") && text.contains(", background = Colors.card)"),
        "{text}"
    );
}
