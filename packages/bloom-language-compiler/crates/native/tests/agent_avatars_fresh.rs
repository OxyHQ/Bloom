//! The characters' frames (`runtime/avatars/*.bav`, the Kotlin presets table and the DOM runtime's chunks) are what
//! `packages/bloom-language/scripts/avatars/bake.ts` bakes with the runtime's own avatar engine
//! (`packages/bloom-language/src/dom/agent-avatar-engine`, over `assets/avatar-vectors`): a change to a preset or a part
//! without regenerating fails here. Needs bun (skipped without it).

use std::path::Path;
use std::process::Command;

#[test]
fn the_frames_are_what_the_generator_writes() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).ancestors().nth(4).expect("the repository");
    let script = root.join("packages/bloom-language/scripts/avatars/bake.ts");
    let Ok(out) = Command::new("bun").arg(&script).arg("--check").current_dir(root).output() else {
        eprintln!("skipped: no bun");
        return;
    };
    assert!(
        out.status.success(),
        "the baked avatar frames are stale: run `bun packages/bloom-language/scripts/avatars/bake.ts` and commit them.\n{}{}",
        String::from_utf8_lossy(&out.stdout),
        String::from_utf8_lossy(&out.stderr)
    );
}
