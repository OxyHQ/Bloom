//! The property wrappers the backend lowers on the parser's tree (`backend::lower_wrappers`) are
//! the nodes the checker typed: the same expression ids, so a lowering step added on the
//! checker's side before them, which would shift its ids, fails here rather than mistyping the
//! emitted Kotlin.

use std::collections::BTreeSet;

/// The ids of `tree` at or past `from` (the lowering's own; the parser's are below it).
fn lowered_ids(tree: &bloom_lang::Ast, from: u32) -> BTreeSet<u32> {
    let text = format!("{tree:?}");
    text.match_indices("ExprId(")
        .filter_map(|(at, m)| {
            let rest = &text[at + m.len()..];
            rest[..rest.find(')')?].parse::<u32>().ok()
        })
        .filter(|id| *id >= from)
        .collect()
}

#[test]
fn wrapper_ids_are_the_checkers() {
    let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../lang/tests/fixtures/emit/property_wrappers.bloom");
    let source = std::fs::read_to_string(path).expect("fixture");
    let checked = bloom_lang::backend::checked(&source, "property_wrappers.bloom", &Default::default());
    assert!(
        checked.diagnostics.is_empty(),
        "{:?}",
        checked.diagnostics.iter().map(|d| &d.rendered).collect::<Vec<_>>()
    );
    let (mut ast, _, _) = bloom_lang::parse(&source, "property_wrappers.bloom");
    bloom_lang::backend::lower_wrappers(&mut ast);
    // `wrapped_members` counts from u32::MAX / 8 * 7 and `wrapped_locals` from u32::MAX / 16 * 15.
    let ours = lowered_ids(&ast, u32::MAX / 8 * 7);
    assert!(!ours.is_empty(), "the fixture has wrappers");
    let theirs = lowered_ids(&checked.lowered, u32::MAX / 8 * 7);
    let missing: Vec<&u32> = ours.difference(&theirs).collect();
    assert!(missing.is_empty(), "wrapper ids the checker's tree does not have: {missing:?}");
    let untyped: Vec<&u32> = ours
        .iter()
        .filter(|id| !checked.result.types.contains_key(&bloom_lang::backend::ExprId(**id)))
        .filter(|id| !checked.result.calls.contains_key(&bloom_lang::backend::ExprId(**id)))
        .collect();
    assert!(untyped.len() < ours.len(), "none of the wrapper nodes is typed: {untyped:?}");
}
