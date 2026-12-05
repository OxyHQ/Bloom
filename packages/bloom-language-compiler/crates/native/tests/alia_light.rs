//! Alia's light (`.aliaLight()`) on the Kotlin backend: the promises the runtime makes (it rests with the system's
//! animations, it needs Android 13, it is drawn in the draw phase), what SwiftUI says of it and what Kotlin writes.

use std::path::PathBuf;

fn read(relative: &str) -> String {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join(relative);
    std::fs::read_to_string(&path).unwrap_or_else(|e| panic!("{}: {e}", path.display()))
}

fn kotlin() -> String {
    read("runtime/android/so/oxy/bloom/ui/AliaLight.kt")
}

#[test]
fn the_light_rests_with_the_systems_animations_and_needs_the_shader_language() {
    let kotlin = kotlin();
    assert!(kotlin.contains("ValueAnimator.areAnimatorsEnabled()"), "the light asks whether animations are on");
    assert!(kotlin.contains("Build.VERSION_CODES.TIRAMISU"), "AGSL needs Android 13: below it the view is as it was");
    assert!(kotlin.contains("elapsed = RestMillis") || kotlin.contains("mutableLongStateOf(RestMillis)"), "it starts at the resting frame");
    assert!(kotlin.contains("drawWithContent"), "the clock is read in the draw phase");
}

#[test]
fn the_orbit_eases_from_a_slow_start_to_a_quick_middle() {
    // The speed of `turn - 0.32 / tau * sin(tau * t)` is `1 - 0.32 * cos(tau * t)`: 0.68 at the start, 1.32 half a lap on.
    let speed = |t: f64| 1.0 - 0.32 * (std::f64::consts::TAU * t).cos();
    assert!((speed(0.0) - 0.68).abs() < 1e-9 && (speed(0.5) - 1.32).abs() < 1e-9);
    let kotlin = kotlin();
    assert!(kotlin.contains("t - 0.32f / tau * sin(tau * t)"), "the orbit is that curve");
}

fn emit_for(target: bloom_native::Target, source: &str) -> Result<String, Vec<String>> {
    let root = std::env::temp_dir().join(format!("bloom-native-alia-light-{target:?}-{}", std::process::id()));
    let module = root.join("Sources/Lit");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Lit\",\n  platforms: [.android(26), .iOS(17)],\n  targets: [.module(\"Lit\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Lit.bloom"), source).expect("source");
    let app = bloom_native::load_modules_for_target(&root, &[], None, target).map_err(|p| p.iter().map(|p| p.message.clone()).collect::<Vec<_>>())?;
    let files = bloom_native::emit(&app, target).map_err(|p| p.iter().map(|p| p.message.clone()).collect::<Vec<_>>());
    let _ = std::fs::remove_dir_all(&root);
    Ok(files?.iter().map(|f| f.text.clone()).collect())
}

/// SwiftUI has no light to give the view yet: it says so, instead of writing a modifier BloomUI does not have (which
/// would not compile).
#[test]
fn swiftui_reports_the_light_it_does_not_draw() {
    let source = "public struct Lit: View {\n  public var body: some View {\n    Button(\"Ask Alia\").onPress { }.aliaLight()\n  }\n}\n";
    let out = emit_for(bloom_native::Target::SwiftUI, source);
    let text = match out {
        Ok(text) => text,
        Err(messages) => messages.join("\n"),
    };
    assert!(text.contains("aliaLight") && !text.contains(".bloomAliaLight"), "{text}");
}

#[test]
fn kotlin_draws_it_with_its_corner_and_its_pause() {
    let source = "public struct Lit: View {\n  let busy: Bool\n  public var body: some View {\n    Text(\"Ask\").aliaLight(.xl, busy)\n  }\n}\n";
    let text = emit_for(bloom_native::Target::KotlinCompose, source).expect("the Kotlin backend draws it");
    assert!(text.contains(".bloomAliaLight(Corner.xl, busy)"), "{text}");
}
