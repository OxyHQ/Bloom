//! `Bloom.Illustration` on the Kotlin backend: the std's tree is plain Kotlin (an enum, data
//! classes, sealed interfaces) and a generated illustration's art one top-level `val`, built once.
//! The drawing (`illustrationCanvas`, a Compose Canvas) is the runtime's.

mod scratch;

/// A generated illustration's art (`bloom gen illustrations`), as committed in the test package.
const BADGE: &str =
    include_str!("../../../test/packages/illustrations/Sources/Art/BadgeMarkIllustrationArt.bloom");

#[test]
fn an_illustration_is_kotlin_data_and_one_top_level_value() {
    let root = std::env::temp_dir().join(format!("bloom-native-illustration-{}", std::process::id()));
    let module = root.join("Sources/Art");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Art\",\n  platforms: [.android(26)],\n  targets: [.module(\"Art\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("BadgeMarkIllustrationArt.bloom"), BADGE).expect("source");
    let app =
        bloom_native::load_with_std(&root, &["Illustration"]).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let file = |name: &str| {
        files
            .iter()
            .find(|f| f.path.ends_with(name))
            .unwrap_or_else(|| panic!("no {name} in {:?}", files.iter().map(|f| &f.path).collect::<Vec<_>>()))
            .text
            .clone()
    };
    let std = file("so/oxy/bloom/std/Illustration.kt");
    for expected in [
        "enum class IllustrationRole {\n  surface, vivid, secondary, primary\n}",
        "sealed interface IllustrationPaint {",
        "data class Linear(val x1: Double, val y1: Double, val x2: Double, val y2: Double, val stops: List<IllustrationStop>) : IllustrationPaint",
        "sealed interface IllustrationNode {\n  data class Path(val _0: IllustrationPath) : IllustrationNode\n  data class Group(val _0: IllustrationGroup) : IllustrationNode\n}",
        "@Composable fun IllustrationView(art: Illustration, size: Double, height: Double? = null) {\n  illustrationCanvas(art, size, height ?: size)\n}",
        "fun illustrationHeight(art: Illustration, width: Double): Double {",
    ] {
        assert!(std.contains(expected), "{expected}\n{std}");
    }
    let art = file("BadgeMarkIllustrationArt.kt");
    assert!(art.contains("\nprivate val art = Illustration(384.0, 330.0, listOf("), "{art}");
    assert!(art.contains("IllustrationColor(\"#aabbcc\", IllustrationRole.vivid, 40L)"), "{art}");
    assert!(art.contains("fun BadgeMarkIllustrationArt(size: Double, modifier: Modifier = Modifier) {\n  IllustrationView(art, size)\n}"), "{art}");
}

/// The test package's generated art (`test/packages/illustrations`, a badge with strokes and
/// transforms, a feed with clips and gradients) as Kotlin, one golden per file
/// (`tests/golden/illustration_<name>.kt`, `BLESS=1` rewrites them). `scripts/compile-goldens.sh`
/// compiles them with the std's `Illustration` and the runtime's `illustrationCanvas`, so a tree
/// the runtime cannot draw fails there.
#[test]
fn the_test_packages_art_matches_its_goldens() {
    let package = scratch::fixture("../../../test/packages/illustrations");
    let app = bloom_native::load_with_std(&package, &["Illustration"])
        .unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let golden = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/golden");
    let bless = std::env::var_os("BLESS").is_some();
    let mut seen = 0;
    for (name, case) in [
        ("BadgeMarkIllustration.kt", "illustration_badge_mark"),
        ("BadgeMarkIllustrationArt.kt", "illustration_badge_mark_art"),
        ("FeedIllustration.kt", "illustration_feed"),
        ("FeedIllustrationArt.kt", "illustration_feed_art"),
    ] {
        let file = files.iter().find(|f| f.path.ends_with(name)).unwrap_or_else(|| panic!("no {name}"));
        let path = golden.join(format!("{case}.kt"));
        if bless {
            std::fs::write(&path, &file.text).expect("bless");
        } else {
            let expected = std::fs::read_to_string(&path).unwrap_or_default();
            assert!(file.text == expected, "{} differs (BLESS=1 to accept):\n{}", path.display(), file.text);
        }
        seen += 1;
    }
    assert_eq!(seen, 4);
}
