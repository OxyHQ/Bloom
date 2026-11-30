//! Bloom IR (ADR 0004, Bloom Updates): the VM bench's screen code compiles to one module with
//! nothing uncovered, every function in it.

use std::path::Path;

#[test]
fn the_bench_compiles_to_one_module() {
    let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/jvm/vm-bench");
    let program = bloom_native::load(&dir)
        .unwrap_or_else(|p| panic!("{}", p.iter().map(|p| p.message.clone()).collect::<Vec<_>>().join("\n")));
    let bytes = bloom_native::ir::compile(&program)
        .unwrap_or_else(|p| panic!("{}", p.iter().map(|p| p.message.clone()).collect::<Vec<_>>().join("\n")));
    assert_eq!(&bytes[..4], b"BLIR");
    // The screen's code is a few kilobytes: what a patch to it would carry.
    assert!(bytes.len() < 8 * 1024, "{} bytes", bytes.len());
    for name in ["toggles", "Prefs$setting", "Post$age", "FeedPage$$decode", "decodeMany"] {
        assert!(bytes.windows(name.len()).any(|w| w == name.as_bytes()), "{name}");
    }
}
