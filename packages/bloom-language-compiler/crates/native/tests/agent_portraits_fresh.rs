//! The still portraits of the agent presets (`runtime/android/so/oxy/bloom/ui/AgentPortraits.generated.kt`) are what
//! `scripts/generate-agent-portraits.mjs` writes from Bloom's own renderer (`src/agent-avatar`): a change to a
//! preset or a part without regenerating fails here. Needs bun (skipped without it).

use std::path::Path;
use std::process::Command;

#[test]
fn the_portraits_are_what_the_generator_writes() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).ancestors().nth(4).expect("the repository");
    let script = root.join("scripts/generate-agent-portraits.mjs");
    let Ok(out) = Command::new("bun").arg(&script).arg("--check").current_dir(root).output() else {
        eprintln!("skipped: no bun");
        return;
    };
    assert!(
        out.status.success(),
        "AgentPortraits.generated.kt is stale: run `bun scripts/generate-agent-portraits.mjs` and commit it.\n{}{}",
        String::from_utf8_lossy(&out.stdout),
        String::from_utf8_lossy(&out.stderr)
    );
}
