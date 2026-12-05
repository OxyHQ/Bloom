//! The characters' frames (`runtime/avatars/*.bav`, the Kotlin presets table and the DOM runtime's chunks) are what
//! `scripts/generate-agent-avatars.mjs` bakes from Bloom's own renderer (`src/agent-avatar`): a change to a preset or a part
//! without regenerating fails here. Needs bun (skipped without it).

use std::path::Path;
use std::process::Command;

#[test]
fn the_frames_are_what_the_generator_writes() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).ancestors().nth(4).expect("the repository");
    let script = root.join("scripts/generate-agent-avatars.mjs");
    let Ok(out) = Command::new("bun").arg(&script).arg("--check").current_dir(root).output() else {
        eprintln!("skipped: no bun");
        return;
    };
    assert!(
        out.status.success(),
        "the baked avatar frames are stale: run `bun scripts/generate-agent-avatars.mjs` and commit them.\n{}{}",
        String::from_utf8_lossy(&out.stdout),
        String::from_utf8_lossy(&out.stderr)
    );
}
