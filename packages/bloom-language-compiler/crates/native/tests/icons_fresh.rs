//! The runtime's glyph set (`runtime/android/so/oxy/bloom/ui/Icons.kt`) is what
//! `scripts/icons.py` writes from `scripts/glyphs/` (one file per glyph) and Bloom's icon
//! sources: a glyph file added without regenerating, or a hand edit of Icons.kt, fails here.

use std::path::Path;
use std::process::Command;

#[test]
fn icons_kt_is_what_icons_py_writes() {
    let script = Path::new(env!("CARGO_MANIFEST_DIR")).join("scripts/icons.py");
    let out = Command::new("python3").arg(&script).arg("--check").output().unwrap_or_else(|e| {
        panic!("python3 runs {} (it is needed to check Icons.kt): {e}", script.display())
    });
    assert!(
        out.status.success(),
        "Icons.kt is stale: run `python3 crates/native/scripts/icons.py` and commit it.\n{}{}",
        String::from_utf8_lossy(&out.stdout),
        String::from_utf8_lossy(&out.stderr)
    );
}
