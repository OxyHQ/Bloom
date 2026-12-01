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

/// The screen's chrome (`.title`, `.header`) is the host's on the island target, so an island's view
/// ignores it; on any other target it is reported until the fully native host (ADR 0004) draws it.
#[test]
fn screen_modifiers_are_ignored_only_on_the_island_target() {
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
        "public struct FeedIsland: View {\n  var body: some View {\n    Text(\"Feed\").title(\"Feed\").header(false)\n  }\n}\n",
    )
    .expect("source");
    let only = vec!["FeedIsland".to_string()];
    let island =
        bloom_native::load_modules(&root, &[], Some(&only)).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&island);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(!text.contains("title") && !text.contains("header"), "{text}");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (_, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    let messages: Vec<&str> = problems.iter().map(|p| p.message.as_str()).collect();
    assert_eq!(messages.len(), 2, "{messages:?}");
    assert!(
        messages.iter().all(|m| m.contains("the screen's chrome") && m.contains("ADR 0004")),
        "{messages:?}"
    );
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

/// An app's native module on Kotlin needs its object (`Native/<Name>/compose/`) only where a module
/// imports it: a `.native` target only the React Native app calls is left out of the native build.
#[test]
fn a_native_module_is_built_where_it_is_imported_and_needs_its_object() {
    let root = std::env::temp_dir().join(format!("bloom-native-modules-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let write = |path: &str, text: &str| {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().expect("dir")).expect("package");
        std::fs::write(path, text).expect("source");
    };
    write(
        "Package.bloom",
        "let package = Package(\n  name: \"Natives\",\n  platforms: [.android(26)],\n  targets: [.module(\"Probe\", dependencies: [\"Haptics\"]), .native(\"Haptics\"), .native(\"RnOnly\")]\n)\n",
    );
    write(
        "Native/Haptics/Haptics.bloom",
        "extern native \"Haptics\" {\n  public func impact(_ style: String)\n}\n",
    );
    write("Native/RnOnly/RnOnly.bloom", "extern native \"RnOnly\" {\n  public func ping()\n}\n");
    write("Sources/Probe/Probe.bloom", "import Haptics\n\npublic func tap() {\n  impact(\"light\")\n}\n");
    let missing = bloom_native::load(&root).err().expect("no object");
    assert_eq!(missing.len(), 1, "{:?}", missing.iter().map(|p| &p.message).collect::<Vec<_>>());
    assert!(missing[0].message.contains("write `object Haptics : HapticsSpec`"), "{}", missing[0].message);
    write(
        "Native/Haptics/compose/Haptics.kt",
        "package bloom.natives.haptics\n\nobject Haptics : HapticsSpec {\n  override fun impact(style: String) {}\n}\n",
    );
    write(
        "Native/Haptics/compose/support/Feedback.kt",
        "package bloom.natives.haptics\n\ninternal fun pulse() {}\n",
    );
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    // The object (and what it uses) is part of the emitted sources, beside the code calling it.
    let natives = bloom_native::android::native_sources(&program).expect("natives");
    let _ = std::fs::remove_dir_all(&root);
    let names: Vec<&str> = program.modules.iter().map(|m| m.name.as_str()).collect();
    assert_eq!(names, ["Haptics", "Probe"]);
    assert_eq!(program.natives.len(), 1);
    assert!(program.natives[0].1.ends_with("Native/Haptics"), "{:?}", program.natives);
    let paths: Vec<String> = natives.iter().map(|f| f.path.display().to_string()).collect();
    assert_eq!(paths, ["natives/Haptics/Haptics.kt", "natives/Haptics/support/Feedback.kt"]);
    assert!(natives[0].text.contains("object Haptics : HapticsSpec"));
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
