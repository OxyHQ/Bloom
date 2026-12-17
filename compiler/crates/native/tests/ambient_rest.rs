//! The ambient field (`AmbientField`) draws no frame at rest, on Android and on the DOM: it drifts for a while after it
//! appears and after a touch, then keeps its place. Both runtimes wake it for the same time.

use std::path::PathBuf;

fn read(relative: &str) -> String {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join(relative);
    std::fs::read_to_string(&path).unwrap_or_else(|e| panic!("{}: {e}", path.display()))
}

/// The digits of the constant `name` on its line (`const val AwakeMillis = 4400L`, `const AMBIENT_AWAKE_MS = 4400;`).
fn constant(text: &str, name: &str) -> u64 {
    let line = text
        .lines()
        .find(|l| l.contains(&format!(" {name} =")))
        .unwrap_or_else(|| panic!("no constant {name}"));
    let value: String = line.split('=').nth(1).unwrap().chars().filter(char::is_ascii_digit).collect();
    value.parse().unwrap()
}

#[test]
fn the_field_rests_once_its_wake_ends() {
    let kotlin = read("../../../runtime/android/so/oxy/bloom/ui/AmbientField.kt");
    let dom = read("../../../runtime/web/src/app-nodes.ts");
    let css = read("../../../runtime/web/src/nodes.css");
    assert_eq!(constant(&kotlin, "AwakeMillis"), constant(&dom, "AMBIENT_AWAKE_MS"));
    // Android: the drift's clock stops once a wake has run (a voice state keeps it going), and only the screen in front drifts.
    assert!(kotlin.contains("if (!endless && passed >= AwakeMillis) break"));
    assert!(kotlin.contains("LocalRouteInFront.current"));
    assert!(!kotlin.contains("LaunchedEffect(Unit) {\n      val begun"));
    // The DOM: the drift is paused unless the field is awake, or a voice is heard (`data-live`, as Android's `endless`).
    assert!(css.contains("animation-play-state: running, paused;"));
    assert!(
        css.contains(".bl-ambient[data-awake] .bl-ambient-blob,\n.bl-ambient[data-live] .bl-ambient-blob {")
    );
    assert!(kotlin.contains("val endless = state != AmbientState.idle || live"));
}
