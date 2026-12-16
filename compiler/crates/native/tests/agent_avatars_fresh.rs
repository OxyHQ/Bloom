//! The characters' frames (`runtime/avatars/*.bav`, the Kotlin presets table and the DOM runtime's chunks) are what
//! `runtime/web/scripts/avatars/bake.ts` bakes with the runtime's own avatar engine
//! (`runtime/web/src/agent-avatar-engine`, over `assets/avatar-vectors`): a change to a preset or a part
//! without regenerating fails here, as does the DOM's catalogue of the assets (`runtime/web/src/agent-avatar-catalog`, what
//! `runtime/web/scripts/avatars/catalog.ts` writes: a character built from parts is drawn live from it; the same script writes
//! Kotlin's, `runtime/assets/avatar-parts/catalog.bac`), and the DOM engine's frames the Kotlin engine is tested against
//! (`tests/android/avatar-live-reference.bin`, `runtime/web/scripts/avatars/live-reference.ts`). Needs bun (skipped without it).

use std::path::Path;
use std::process::Command;

#[test]
fn the_frames_are_what_the_generator_writes() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).ancestors().nth(3).expect("the repository");
    let script = root.join("runtime/web/scripts/avatars/bake.ts");
    let Ok(out) = Command::new("bun").arg(&script).arg("--check").current_dir(root).output() else {
        eprintln!("skipped: no bun");
        return;
    };
    assert!(
        out.status.success(),
        "the baked avatar frames are stale: run `bun runtime/web/scripts/avatars/bake.ts` and commit them.\n{}{}",
        String::from_utf8_lossy(&out.stdout),
        String::from_utf8_lossy(&out.stderr)
    );
}

#[test]
fn the_dom_catalogue_is_what_the_generator_writes() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).ancestors().nth(3).expect("the repository");
    let script = root.join("runtime/web/scripts/avatars/catalog.ts");
    let Ok(out) = Command::new("bun").arg(&script).arg("--check").current_dir(root).output() else {
        eprintln!("skipped: no bun");
        return;
    };
    assert!(
        out.status.success(),
        "the DOM avatar catalogue is stale: run `bun runtime/web/scripts/avatars/catalog.ts` and commit it.\n{}{}",
        String::from_utf8_lossy(&out.stdout),
        String::from_utf8_lossy(&out.stderr)
    );
}

#[test]
fn the_kotlin_engines_reference_frames_are_what_the_generator_writes() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).ancestors().nth(3).expect("the repository");
    let script = root.join("runtime/web/scripts/avatars/live-reference.ts");
    let Ok(out) = Command::new("bun").arg(&script).arg("--check").current_dir(root).output() else {
        eprintln!("skipped: no bun");
        return;
    };
    assert!(
        out.status.success(),
        "the live engine's reference frames are stale: run `bun runtime/web/scripts/avatars/live-reference.ts` and commit them.\n{}{}",
        String::from_utf8_lossy(&out.stdout),
        String::from_utf8_lossy(&out.stderr)
    );
}
