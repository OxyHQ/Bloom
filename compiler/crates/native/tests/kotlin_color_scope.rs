//! `.colorPreset(…)`, `.seed(…)` and `.colorScope(…)` on the Kotlin backend: a view drawn in a
//! colour recipe and a scheme of its own (`ColorScope`), the app's root also setting the
//! system bars, and the runtime holding the tokens the emitted code names.

use std::path::PathBuf;

fn package(tag: &str, source: &str) -> PathBuf {
    let root = std::env::temp_dir().join(format!("bloom-native-scope-{tag}-{}", std::process::id()));
    let module = root.join("Sources/Theme");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Theme\",\n  platforms: [.android(26)],\n  targets: [.module(\"Theme\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Theme.bloom"), source).expect("source");
    root
}

fn emit(tag: &str, source: &str) -> String {
    let root = package(tag, source);
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    files.iter().map(|f| f.text.clone()).collect()
}

/// The app declares its theme in `.bloom`: the person's accent and appearance are values of the
/// app (read from its storage), a literal is the token. The app's root view is the scope that
/// drives the system bars; a view inside has its own scope and does not.
#[test]
fn the_apps_theme_is_a_scope_around_its_root_view() {
    let source = "public struct Appearance {\n  public var accent: ColorPreset\n  public var scheme: ColorScopeMode?\n}\n\n\
        public struct App: View {\n  let appearance = Appearance(accent: .gemies, scheme: nil)\n  public var body: some View {\n    VStack {\n      Text(\"Reel\").colorScope(.dark)\n    }\n    .colorPreset(appearance.accent)\n    .colorScope(appearance.scheme)\n    .seed(\"#336699\")\n  }\n}\n";
    let text = emit("root", source);
    assert!(
        text.contains(
            "ColorScope(preset = appearance.accent, scope = appearance.scheme, seed = \"#336699\", systemBars = true) {"
        ),
        "{text}"
    );
    assert!(text.contains("ColorScope(scope = ColorScopeMode.dark) {\n"), "{text}");
    assert_eq!(text.matches("systemBars = true").count(), 1, "{text}");
    assert!(text.contains("val accent: ColorPreset"), "{text}");
    assert!(!text.contains("colorPreset = ") && !text.contains("colorScope = "), "{text}");
}

#[test]
fn a_literal_preset_is_the_runtimes_enum() {
    let source = "public struct Card: View {\n  public var body: some View {\n    Text(\"x\").colorPreset(.forestFire)\n  }\n}\n";
    let text = emit("literal", source);
    assert!(text.contains("ColorScope(preset = ColorPreset.forestFire) {"), "{text}");
    assert!(!text.contains("systemBars"), "a view that is not the app's root leaves the bars: {text}");
}

/// A screen's colour cascades from the app's root, as on the web: a view with screen chrome and a colour of its own (a profile's) is the screen's
/// claim (`claim = true`), which the root scope lays over the app's colour while the screen is in front; a view with a colour and no chrome
/// (a card) colours itself alone.
#[test]
fn a_screens_colour_is_claimed_by_the_apps_root_scope() {
    let source = "public struct Profile: View {\n  public var body: some View {\n    VStack {\n      Text(\"card\").colorPreset(.rose)\n    }\n    .title(\"Profile\")\n    .colorPreset(.forestFire)\n  }\n}\n";
    let text = emit("claim", source);
    assert!(text.contains("ColorScope(preset = ColorPreset.forestFire, claim = true) {"), "{text}");
    assert!(text.contains("ColorScope(preset = ColorPreset.rose) {"), "a card claims nothing: {text}");
    assert_eq!(text.matches("claim = true").count(), 1, "{text}");
    let tokens = kotlin("Tokens.kt");
    for needed in [
        "claim: Boolean = false,",
        "if (claim) ClaimColour(",
        "val claims = if (systemBars) remember { ColourClaims() } else null",
        "LocalRouteInFront.current &&",
        "LocalDeckPanelId.current == null &&",
        "!LocalSheetContent.current",
    ] {
        assert!(tokens.contains(needed), "Tokens.kt lacks `{needed}`");
    }
}

/// The rest of the recipe: the accents a brand pins, the engine's variant and its contrast level are the scope's own parameters, and the runtime's
/// `ColorScope`, `ColorVariant` and `seedPaletteColors` take them.
#[test]
fn a_recipe_pins_accents_a_variant_and_a_contrast() {
    let source = "public struct Card: View {\n  public var body: some View {\n    Text(\"x\").seed(\"#1d9bf0\").secondarySeed(\"#ffb300\").tertiarySeed(\"#00a88f\").colorVariant(.expressive).contrast(0.5)\n  }\n}\n";
    let text = emit("recipe", source);
    assert!(
        text.contains(
            "ColorScope(seed = \"#1d9bf0\", secondarySeed = \"#ffb300\", tertiarySeed = \"#00a88f\", variant = ColorVariant.expressive, contrast = (0.5)?.toDouble()) {"
        ),
        "{text}"
    );
    let tokens = kotlin("Tokens.kt");
    for needed in [
        "enum class ColorVariant { vivid, vibrant, expressive, tonalSpot, neutral, monochrome }",
        "secondarySeed: String? = null,",
        "variant: ColorVariant? = null,",
        "contrast: Double? = null,",
        "contrastLevel = contrastLevel,",
    ] {
        assert!(tokens.contains(needed), "Tokens.kt lacks `{needed}`");
    }
}

/// A picture's colour (`.imageSeed(url)`): the scope's own parameter, which the runtime's `ColorScope` reads (the picture through the image
/// pipeline, its seed by the engine's quantizer and score) and gives as the seed, once the picture is read.
#[test]
fn a_picture_is_a_seed() {
    let source = "public struct Card: View {\n  public var body: some View {\n    Text(\"x\").imageSeed(\"https://cloud.oxy.so/banner.webp\").colorScope(.dark)\n  }\n}\n";
    let text = emit("picture", source);
    assert!(text.contains("imageSeed = \"https://cloud.oxy.so/banner.webp\""), "{text}");
    let tokens = kotlin("Tokens.kt");
    for needed in [
        "imageSeed: String? = null,",
        "val ownSeed = seed ?: pictured",
        "fun seedHexFromImagePixels(pixels: List<Long>): String {",
        "ImagePipeline.load(context, url, IMAGE_SEED_SAMPLE, IMAGE_SEED_SAMPLE)",
    ] {
        assert!(tokens.contains(needed), "Tokens.kt lacks `{needed}`");
    }
}

/// The page colour, `.screenBackground(.page)`: the runtime's `Colors.page` (the theme's background in the light scheme, its card in the dark one,
/// the background again on a TV), one rule for every app.
#[test]
fn the_page_colour_is_the_runtimes_page_fill() {
    let source = "public struct Card: View {\n  public var body: some View {\n    Text(\"x\").screenBackground(.page)\n  }\n}\n";
    let text = emit("page", source);
    assert!(text.contains("Colors.page"), "{text}");
    let theme = kotlin("BloomTheme.generated.kt");
    assert!(
        theme.contains("val page: Color @Composable @ReadOnlyComposable get() = bloomPageFill()"),
        "BloomTheme.generated.kt"
    );
    let tokens = kotlin("Tokens.kt");
    assert!(tokens.contains("fun bloomPageFill(): Color"), "Tokens.kt");
    assert!(
        tokens.contains("if (LocalDark.current && !LocalTv.current) Colors.card else Colors.background"),
        "Tokens.kt"
    );
}

/// The person's appearance (`Appearance` of the standard library): the app's root takes its `scheme`, and the store is Bloom's `KeyValueStore`, so Android keeps it as
/// every other choice of the app.
#[test]
fn the_apps_root_takes_the_persons_appearance() {
    let source = "public struct App: View {\n  private let appearance = Appearance.shared\n  public var body: some View {\n    Text(\"x\").colorScope(appearance.scheme)\n  }\n}\n";
    let text = emit("appearance", source);
    assert!(text.contains("ColorScope(scope = appearance.scheme, systemBars = true) {"), "{text}");
}

/// The app's colour set on the view that is all of `App` (Mention's: `App` is `RootLayout()`, whose body is `MentionRoot(…)`, whose root
/// sets `.colorScope`): that scope is the app's, and the system bars take its scheme, as the web's page takes the colour of the view
/// that is all there is of it. Only `App`'s own root set them, and on a cold start the status bar's icons were the device's on a dark app.
#[test]
fn the_view_that_is_all_of_the_app_sets_the_system_bars() {
    let source = "public struct App: View {\n  public var body: some View {\n    Layout()\n  }\n}\n\n\
        struct Layout: View {\n  var body: some View {\n    Root(title: \"Home\")\n  }\n}\n\n\
        struct Root: View {\n  let title: String\n  private let appearance = Appearance.shared\n  var body: some View {\n    VStack {\n      Text(title)\n      Card()\n    }\n    .colorScope(appearance.scheme)\n  }\n}\n\n\
        struct Card: View {\n  var body: some View {\n    Text(\"card\").colorScope(.dark)\n  }\n}\n";
    let text = emit("chain", source);
    assert!(text.contains("ColorScope(scope = appearance.scheme, systemBars = true) {"), "{text}");
    assert!(
        text.contains("ColorScope(scope = ColorScopeMode.dark) {"),
        "a view inside keeps its scope to itself: {text}"
    );
    assert_eq!(text.matches("systemBars = true").count(), 1, "{text}");
}

fn kotlin(file: &str) -> String {
    let path =
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/ui").join(file);
    std::fs::read_to_string(&path).unwrap_or_else(|e| panic!("{}: {e}", path.display()))
}

/// The name the native backend gives a token (`forest-fire` is `forestFire`, `2xl` is `_2xl`).
fn token_name(token: &str) -> String {
    let mut out = String::new();
    let mut upper = false;
    for c in token.chars() {
        match c {
            '-' => upper = true,
            '.' => out.push('_'),
            c if upper => {
                out.extend(c.to_uppercase());
                upper = false;
            }
            c => out.push(c),
        }
    }
    if out.starts_with(|c: char| c.is_ascii_digit()) { format!("_{out}") } else { out }
}

/// What the emitted code names exists in the runtime: every preset of the spec is a case of
/// `ColorPreset` (generated with the palettes), and the scheme's two are `ColorScopeMode`'s.
#[test]
fn the_runtime_holds_every_preset_and_scheme_of_the_spec() {
    let tokens = |set: &str| -> Vec<&'static str> {
        bloom_language_compiler::spec::TOKEN_SETS
            .iter()
            .find(|(name, _)| *name == set)
            .unwrap_or_else(|| panic!("no token set {set}"))
            .1
            .to_vec()
    };
    let generated = kotlin("BloomTheme.generated.kt");
    let line = generated
        .lines()
        .find(|l| l.starts_with("enum class ColorPreset(val token: String) {"))
        .unwrap_or_else(|| panic!("ColorPreset is not generated"));
    let presets = tokens("colorPreset");
    assert!(presets.contains(&"gemies") && presets.len() > 60, "{presets:?}");
    for token in presets {
        assert!(line.contains(&format!("{}(\"{token}\")", token_name(token))), "{token}: {line}");
    }
    let tokens_kt = kotlin("Tokens.kt");
    assert!(
        tokens_kt
            .contains(&format!("enum class ColorScopeMode {{ {} }}", tokens("colorScopeMode").join(", "))),
        "{tokens_kt}"
    );
}

/// The generated activity gives the app root the system bars, so a scheme the person chose
/// (not the device's) keeps the status and navigation icons readable: no hand-written Kotlin.
#[test]
fn the_activity_lets_the_app_root_set_the_system_bars() {
    let program = {
        let root = package(
            "activity",
            "public struct App: View {\n  public var body: some View { Text(\"x\") }\n}\n",
        );
        let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
        let _ = std::fs::remove_dir_all(&root);
        program
    };
    let dir = std::env::temp_dir().join(format!("bloom-native-scope-bars-{}", std::process::id()));
    bloom_native::android::write_app_project(&dir, &program, "so.bloom.theme", 26).expect("project");
    let activity =
        std::fs::read_to_string(dir.join("app/src/main/kotlin/so/bloom/theme/MainActivity.kt")).unwrap();
    let _ = std::fs::remove_dir_all(&dir);
    assert!(
        activity.contains(
            "CompositionLocalProvider(LocalSystemBars provides this@MainActivity.bloomSystemBars())"
        ),
        "{activity}"
    );
    assert!(activity.contains("BloomThemeProvider {"), "{activity}");
    let runtime = kotlin("Tokens.kt");
    assert!(
        runtime.contains("fun androidx.activity.ComponentActivity.bloomSystemBars(): SystemBars"),
        "{runtime}"
    );
}
