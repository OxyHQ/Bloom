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
    assert!(kt.contains("val scope = rememberBloomScope()"));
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

/// A cross-language event is delivered asynchronously; it cannot produce a return value for SwiftUI.
#[test]
fn swift_islands_report_value_returning_event_props() {
    let root = std::env::temp_dir().join(format!("bloom-swift-event-result-{}", std::process::id()));
    let module = root.join("Sources/ValueCallback");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        r#"let package = Package(name: "Test", platforms: [.iOS(17)], targets: [.module("ValueCallback", native: .island)])"#,
    ).expect("manifest");
    std::fs::write(
        module.join("ValueCallback.bloom"),
        r#"public struct ValueCallback: View {
        let format: (String) -> String
        var body: some View { Text(format("row")) }
    }"#,
    )
    .expect("source");
    let program = bloom_native::load_modules_for_target(
        &root,
        &[],
        Some(&["ValueCallback".into()]),
        bloom_native::Target::SwiftUI,
    )
    .unwrap_or_else(|p| panic!("{}", p[0].message));
    let result = bloom_native::emit(&program, bloom_native::Target::SwiftUI);
    let _ = std::fs::remove_dir_all(root);
    let problems = result.expect_err("a value-returning host event must be diagnosed");
    assert!(problems.iter().any(|p| p.message.contains("an island event with a return value")));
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
    assert!(text.contains("Button({") && text.contains("label = \"Search\", onPress = "), "{text}");
    assert!(text.contains("ScreenChrome(header = null)"), "{text}");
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

/// BloomData's keyed queries on Kotlin (format-app's KeyedQueries.bloom, test/keyed-queries.test.tsx's
/// program): `@Query(key:)`'s fetch, a trailing closure, fills `useKeyedQuery`'s unlabelled first
/// parameter (not the first defaulted one, `enabled`), and `QuerySpec(key:, staleTime:) { … }` names
/// its arguments past the skipped `enabled`, the standard library's `init` read from its own file.
#[test]
fn keyed_queries_call_the_data_layer_by_its_parameters() {
    let root = std::env::temp_dir().join(format!("bloom-native-keyed-{}", std::process::id()));
    let module = root.join("Sources/Probe");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"DataJvm\",\n  platforms: [.android(26)],\n  targets: [.module(\"Probe\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("KeyedQueries.bloom"),
        include_str!("../../../test/packages/format-app/Sources/App/KeyedQueries.bloom"),
    )
    .expect("source");
    let program =
        bloom_native::load_with_std(&root, &["Data"]).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String =
        files.iter().filter(|f| f.path.ends_with("KeyedQueries.kt")).map(|f| f.text.clone()).collect();
    assert!(
        text.contains("useKeyedQuery(key = listOf(\"kfeed\", feedId), staleTime = Duration__seconds(60.0), fetch = { signal -> load(feedId) })"),
        "{text}"
    );
    assert!(
        text.contains("select = { items: List<String> -> items.count }, fetch = { _ -> load(feedId) })"),
        "{text}"
    );
    assert!(
        text.contains("QuerySpec__init_key_enabled_staleTime_gcTime_retry_persists__(listOf(\"kfeed\", id), staleTime = Duration__seconds(60.0), fetch = { signal -> load(id) })"),
        "{text}"
    );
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
    let ios = bloom_native::load_modules_for_target(
        &root,
        &[],
        Some(&["Probe".into()]),
        bloom_native::Target::SwiftUI,
    )
    .unwrap_or_else(|p| panic!("{}", p[0].message));
    assert!(ios.islands.is_empty(), "an ordinary module with view slots cannot be a JSON event bridge");
    let swift = bloom_native::emit(&ios, bloom_native::Target::SwiftUI)
        .unwrap_or_else(|p| panic!("{}", p[0].message));
    let swift = swift.into_iter().map(|f| f.text).collect::<String>();
    assert!(swift.contains("\"iOS\"") && swift.contains("\"elsewhere\""), "{swift}");
    assert!(!swift.contains("@web") && !swift.contains("on Android"), "{swift}");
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
        "so/oxy/bloom/data/Store.kt",
        "so/oxy/bloom/data/Source.kt",
        "so/oxy/bloom/data/Realtime.kt",
        "so/oxy/bloom/std/DataExterns.kt",
    ] {
        assert!(with.iter().any(|p| p == file), "{file} is not written for --std Data");
    }
    assert!(!paths(&[]).iter().any(|p| p.starts_with("so/oxy/bloom/data/")));
}

#[test]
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
