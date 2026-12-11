//! Alia's light (`.aliaLight()`): the Kotlin runtime and the DOM runtime draw one light, so they hold one table, and the
//! Kotlin one keeps the promises the light makes (it rests with the system's animations, it needs Android 13, it is
//! drawn in the draw phase).

use std::path::PathBuf;

fn read(relative: &str) -> String {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join(relative);
    std::fs::read_to_string(&path).unwrap_or_else(|e| panic!("{}: {e}", path.display()))
}

fn kotlin() -> String {
    read("../../../runtime/android/so/oxy/bloom/ui/AliaLight.kt")
}

fn typescript() -> String {
    read("../../../runtime/web/src/alia-light.ts")
}

/// The numbers on the lines after the one that has `anchor`, up to the line that closes the list.
fn numbers(text: &str, anchor: &str) -> Vec<f64> {
    let mut out = Vec::new();
    for line in text.lines().skip_while(|l| !l.contains(anchor)).skip(1) {
        if line.starts_with(')') || line.starts_with(']') {
            break;
        }
        // `-0.5f to 0f,` and `[-0.5, 0],`: a number is digits, a point and a leading minus; anything else ends one.
        let mut number = String::new();
        for c in line.chars().chain(std::iter::once(' ')) {
            if c.is_ascii_digit() || c == '.' || (c == '-' && number.is_empty()) {
                number.push(c);
            } else {
                if let Ok(n) = number.parse::<f64>() {
                    out.push(n);
                }
                number.clear();
            }
        }
    }
    out
}

/// One wavelength of the spectrum: its offset, its two colours and its strength.
type Wavelength = (f64, String, String, f64);

/// Each wavelength of the spectrum, in the order the two files write them.
fn wavelengths(kotlin: &str, typescript: &str) -> (Vec<Wavelength>, Vec<Wavelength>) {
    let k = kotlin
        .lines()
        .filter_map(|l| {
            l.trim().strip_prefix("Wavelength(").map(|r| r.trim_end_matches([')', ',']).to_string())
        })
        .map(|l| {
            let parts: Vec<&str> = l.split(',').map(str::trim).collect();
            (
                parts[0].trim_end_matches('f').parse::<f64>().unwrap(),
                parts[1].trim_start_matches("0x").to_lowercase(),
                parts[2].trim_start_matches("0x").to_lowercase(),
                parts[3].trim_end_matches('f').parse::<f64>().unwrap(),
            )
        })
        .collect();
    let t = typescript
        .lines()
        .filter(|l| l.trim().starts_with("{ offset:"))
        .map(|l| {
            let field = |name: &str| -> String {
                let at = l.find(&format!("{name}:")).unwrap() + name.len() + 1;
                l[at..]
                    .trim_start()
                    .split([',', ' ', '}'])
                    .next()
                    .unwrap()
                    .trim_matches('\'')
                    .trim_start_matches('#')
                    .to_lowercase()
            };
            (
                field("offset").parse::<f64>().unwrap(),
                field("dark"),
                field("light"),
                field("opacity").parse::<f64>().unwrap(),
            )
        })
        .collect();
    (k, t)
}

#[test]
fn alia_light_tables_match() {
    let (kotlin, typescript) = (kotlin(), typescript());
    let (k, t) = wavelengths(&kotlin, &typescript);
    assert_eq!(k.len(), 9, "the Kotlin spectrum has nine wavelengths: {k:?}");
    assert_eq!(k, t, "the spectrum is the same on both backends");
    let k = numbers(&kotlin, "private val SpectrumFalloff");
    let t = numbers(&typescript, "export const SPECTRUM_FALLOFF");
    assert_eq!(k.len(), 32, "the falloff is 16 pairs: {k:?}");
    assert_eq!(k, t, "the falloff is the same on both backends");
    let swift = read("../../../runtime/ios/Sources/BloomUI/Material/AliaLight.swift");
    let block = &swift[swift.find("static let falloff").expect("the Swift falloff")..];
    let block = &block[block.find("= [").expect("its table") + 3..block.find("\n  ]").expect("its end")];
    assert_eq!(numbers(&format!("falloff\n{block}\n]"), "falloff"), k, "the falloff is the same on SwiftUI");
    for (name, swift_name) in [
        ("the orbit", "orbitMillis = 4400.0"),
        ("the resting frame", "restMillis = 82.0 * 50.0"),
        ("the unit's cap", "unitCap = 44.0"),
        ("the reach", "* 0.58"),
    ] {
        assert!(swift.contains(swift_name), "{name} in AliaLight.swift");
    }
    for (name, kotlin_name, typescript_name) in [
        ("the orbit", "OrbitMillis = 4400L", "SPECTRUM_ORBIT_MS = 4400"),
        ("the resting frame", "RestMillis = 82L * 50L", "SPECTRUM_REST_FRAME = 82"),
        ("the unit's cap", "UnitCap = 44.dp", "UNIT_CAP = 44"),
        ("the reach", "Reach = 0.58f", "REACH = 0.58"),
    ] {
        assert!(kotlin.contains(kotlin_name), "{name} in AliaLight.kt");
        assert!(typescript.contains(typescript_name), "{name} in alia-light.ts");
    }
}

#[test]
fn the_light_rests_with_the_systems_animations_and_needs_the_shader_language() {
    let kotlin = kotlin();
    assert!(
        kotlin.contains("ValueAnimator.areAnimatorsEnabled()"),
        "the light asks whether animations are on"
    );
    assert!(
        kotlin.contains("Build.VERSION_CODES.TIRAMISU"),
        "AGSL needs Android 13: below it the view is as it was"
    );
    assert!(
        kotlin.contains("elapsed = RestMillis") || kotlin.contains("mutableLongStateOf(RestMillis)"),
        "it starts at the resting frame"
    );
    assert!(kotlin.contains("drawWithContent"), "the clock is read in the draw phase");
}

#[test]
fn the_orbit_eases_from_a_slow_start_to_a_quick_middle() {
    // The speed of `turn - 0.32 / tau * sin(tau * t)` is `1 - 0.32 * cos(tau * t)`: 0.68 at the start, 1.32 half a lap on.
    let speed = |t: f64| 1.0 - 0.32 * (std::f64::consts::TAU * t).cos();
    assert!((speed(0.0) - 0.68).abs() < 1e-9 && (speed(0.5) - 1.32).abs() < 1e-9);
    let kotlin = kotlin();
    assert!(kotlin.contains("t - 0.32f / tau * sin(tau * t)"), "the Kotlin orbit is that curve");
    assert!(typescript().contains("turn - (0.32 / TAU) * Math.sin(TAU * turn)"), "and so is the DOM's");
}

fn emit_for(target: bloom_native::Target, source: &str) -> Result<String, Vec<String>> {
    // One package per call: the tests run side by side, and two of them emitting for one target must not share a tree.
    static CALLS: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
    let call = CALLS.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    let root = std::env::temp_dir()
        .join(format!("bloom-native-alia-light-{target:?}-{}-{call}", std::process::id()));
    let module = root.join("Sources/Lit");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Lit\",\n  platforms: [.android(26), .iOS(17)],\n  targets: [.module(\"Lit\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Lit.bloom"), source).expect("source");
    let app = bloom_native::load_modules_for_target(&root, &[], None, target)
        .map_err(|p| p.iter().map(|p| p.message.clone()).collect::<Vec<_>>())?;
    let files =
        bloom_native::emit(&app, target).map_err(|p| p.iter().map(|p| p.message.clone()).collect::<Vec<_>>());
    let _ = std::fs::remove_dir_all(&root);
    Ok(files?.iter().map(|f| f.text.clone()).collect())
}

/// SwiftUI draws the light too (`AliaLight.swift`, BloomUI's `bloomAliaLight`), with its corner and its pause.
#[test]
fn swiftui_draws_it_with_its_corner_and_its_pause() {
    let source = "public struct Lit: View {\n  let busy: Bool\n  public var body: some View {\n    Text(\"Ask\").aliaLight(.xl, busy)\n  }\n}\n";
    let text = emit_for(bloom_native::Target::SwiftUI, source).expect("the Swift backend draws it");
    assert!(text.contains(".bloomAliaLight(.xl, busy)"), "{text}");
    let swift = read("../../../runtime/ios/Sources/BloomUI/Material/AliaLight.swift");
    assert!(
        swift
            .contains("public func bloomAliaLight(_ corner: Tokens.Corner? = .full, _ paused: Bool = false)"),
        "the runtime's modifier"
    );
}

#[test]
fn kotlin_draws_it_with_its_corner_and_its_pause() {
    let source = "public struct Lit: View {\n  let busy: Bool\n  public var body: some View {\n    Text(\"Ask\").aliaLight(.xl, busy)\n  }\n}\n";
    let text = emit_for(bloom_native::Target::KotlinCompose, source).expect("the Kotlin backend draws it");
    assert!(text.contains(".bloomAliaLight(Corner.xl, busy)"), "{text}");
}

/// The light rests at rest: it moves for one lap when it appears and when the person comes to it (a touch, a hover), then keeps its
/// place and draws no frame, the DOM's `GLASS_AWAKE_MS` (`glass.ts`). An endless loop would cost the window a frame 30 times a
/// second for as long as the screen is in front.
#[test]
fn the_light_moves_one_lap_on_a_wake_then_rests() {
    let kotlin = read("../../../runtime/android/so/oxy/bloom/ui/AliaLight.kt");
    assert!(kotlin.contains("private const val AwakeMillis = OrbitMillis"), "one lap awake");
    assert!(kotlin.contains("LaunchedEffect(wakes)"), "each wake moves it again");
    assert!(kotlin.contains("if (passed >= AwakeMillis) break"), "it stops after the lap");
    assert!(
        kotlin.contains("event.type == PointerEventType.Press || event.type == PointerEventType.Enter"),
        "a touch or a hover wakes it"
    );
    let web = read("../../../runtime/web/src/glass.ts");
    assert!(web.contains("export const GLASS_AWAKE_MS = 4400;"), "the DOM's lap is the orbit's 4400 ms");
}

/// `.aliaVoice(…)` compiles on both native backends: what they emit (`bloomAliaVoice`, its speaker `none` or a branch of it) is a
/// modifier their runtimes define, so an app that lights a button's voice on the web builds for Android and iOS too.
#[test]
fn the_voice_light_is_a_modifier_both_native_runtimes_define() {
    let source = "public struct Lit: View {\n  let voice: Bool\n  public var body: some View {\n    Button(\"Ask\").onPress { }.aliaVoice(-1.0, true, voice ? \"alia\" : none)\n  }\n}\n";
    let kotlin = emit_for(bloom_native::Target::KotlinCompose, source).expect("the Kotlin backend takes it");
    assert!(kotlin.contains(".bloomAliaVoice(-1.0, true, (if (voice)"), "{kotlin}");
    let swift = emit_for(bloom_native::Target::SwiftUI, source).expect("the SwiftUI backend takes it");
    assert!(swift.contains(".bloomAliaVoice(-1.0, true, voice ? \"alia\" : nil)"), "{swift}");
    assert!(
        read("../../../runtime/android/so/oxy/bloom/ui/AliaLight.kt").contains(
            "fun Modifier.bloomAliaVoice(level: Double = -1.0, speaking: Boolean = true, speaker: String? = \"alia\")"
        )
    );
    assert!(read("../../../runtime/ios/Sources/BloomUI/Material/AliaLight.swift").contains(
        "public func bloomAliaVoice(_ level: Double = -1, _ speaking: Bool = true, _ speaker: String? = \"alia\")"
    ));
}
