//! A module ported by hand: its `.bloom` beside the TS it replaces (`bloom migrate --write` adopts it).

use bloom_migrate::{Status, adopt};

/// A hand port that compiles is migrated, with the declarations its TS importers read.
#[test]
fn a_hand_port_that_compiles_is_migrated_with_its_declarations() {
    let bloom = "public struct Notice: View {\n  var title: String? = none\n\n  var body: some View {\n    Text(title ?? \"\")\n  }\n}\n";
    let m = adopt(
        bloom,
        "components/Notice.tsx",
        &bloom_lang::Options { allow_ts_imports: true, ..Default::default() },
    );
    assert_eq!(m.status, Status::Migrated, "{:?}", m.reasons);
    assert_eq!(m.bloom.as_deref(), Some(bloom));
    assert!(m.dts.as_deref().unwrap_or_default().contains("export declare const Notice"), "{:?}", m.dts);
}

/// A hand port that does not compile is refused with the compiler's errors, the TS left in place.
#[test]
fn a_hand_port_that_does_not_compile_is_refused() {
    let bloom = "public struct Notice: View {\n  var body: some View {\n    Text(missing)\n  }\n}\n";
    let m = adopt(
        bloom,
        "components/Notice.tsx",
        &bloom_lang::Options { allow_ts_imports: true, ..Default::default() },
    );
    assert_eq!(m.status, Status::Refused);
    assert!(m.reasons.iter().all(|r| r.code.starts_with("hand-port:bloomc:")), "{:?}", m.reasons);
    assert!(m.dts.is_none());
}
