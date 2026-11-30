//! The DOM backend (ADR 0004's web prototype) on the bench's Settings → Notifications screen:
//! it emits with no construct left uncovered, views are functions over signals with their state
//! reads bound as getters, static modifiers are classes, and nothing reaches React.

use std::path::Path;

fn settings() -> String {
    let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../examples/NativeBench");
    let program = bloom_native::load_modules(&dir, &[], Some(&["Settings".to_string()]))
        .unwrap_or_else(|p| panic!("{}", p.iter().map(|p| p.message.clone()).collect::<Vec<_>>().join("\n")));
    let emitted = bloom_native::emit(&program, bloom_native::Target::Dom)
        .unwrap_or_else(|p| panic!("{}", p.iter().map(|p| p.message.clone()).collect::<Vec<_>>().join("\n")));
    emitted.iter().map(|f| f.text.clone()).collect()
}

#[test]
fn the_screen_emits_with_nothing_uncovered() {
    let js = settings();
    assert!(js.contains("export function NotificationSettings("), "{js}");
    assert!(!js.contains("from \"react") && !js.contains("react-native"), "{js}");
}

#[test]
fn state_is_signals_read_as_getters_where_the_view_places_them() {
    let js = settings();
    assert!(js.contains("const [prefs, setPrefs] = signal(Prefs$init({  }));"), "{js}");
    // The switch's value is bound: a write to `prefs` updates that switch alone.
    assert!(js.contains("Toggle({ get: () => Prefs$isOn(prefs(), key), set: (on) => {"), "{js}");
    // A branch keyed by the state, drawn again only when it changes.
    assert!(js.contains("when(() => state(), (k) => {"), "{js}");
    assert!(js.contains("when(() => !!(isSaving()), (on) => on ? ["), "{js}");
    // A handler reads the value now and writes through the setter.
    assert!(js.contains("setOpened(opened() + 1);"), "{js}");
}

#[test]
fn effects_and_tokens() {
    let js = settings();
    assert!(
        js.contains(
            "task(async ($signal) => {\n    setPrefs(await loadPrefs());\n    if ($signal.aborted) return;"
        ),
        "{js}"
    );
    assert!(js.contains("onChange(() => prefs(), Prefs$$eq, (old, new_) => {"), "{js}");
    // Static modifiers are classes from the tokens, chosen at compile time.
    assert!(js.contains("Text(\"Card glass\", \"p-md bl-glass r-lg\")"), "{js}");
    assert!(js.contains("\"px-lg\")"), "{js}");
}
