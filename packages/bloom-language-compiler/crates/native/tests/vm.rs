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
