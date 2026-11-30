//! The Bloom VM's generated files are equal to what the compiler generates (ADR 0004 D4).
//! `BLOOM_VM_WRITE=1 cargo test -p bloom_native --test vm` rewrites them.

use std::path::PathBuf;

fn check(rel: &str, want: String) {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join(rel);
    if std::env::var_os("BLOOM_VM_WRITE").is_some() {
        std::fs::write(&path, &want).unwrap();
        return;
    }
    let have = std::fs::read_to_string(&path).unwrap_or_default();
    assert!(have == want, "{rel} is stale: run BLOOM_VM_WRITE=1 cargo test -p bloom_native --test vm");
}

#[test]
fn the_opcode_table_is_the_irs() {
    check("runtime/vm/so/oxy/bloom/vm/Ops.generated.kt", bloom_native::vm::ops_kotlin());
}

#[test]
fn a_patchable_project_carries_the_whole_vm() {
    let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("runtime/vm/so/oxy/bloom/vm");
    let mut have: Vec<String> = std::fs::read_dir(&dir)
        .unwrap()
        .filter_map(|e| e.ok())
        .map(|e| e.file_name().to_string_lossy().into_owned())
        .filter(|n| n.ends_with(".kt"))
        .map(|n| format!("so/oxy/bloom/vm/{n}"))
        .collect();
    have.sort();
    let mut listed: Vec<String> =
        bloom_native::android::vm_runtime_files().iter().map(|s| s.to_string()).collect();
    listed.sort();
    assert_eq!(have, listed, "android.rs's VM_RUNTIME must list every file of runtime/vm");
}
