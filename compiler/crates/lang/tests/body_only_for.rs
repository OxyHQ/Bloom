//! Mention's G7: a `body` that is only a `for` has no fragment form. The error names the loop
//! and the container (`Group`, which draws no box of its own), not "this body draws nothing".

use bloom_lang::{Options, compile};

fn run(source: &str) -> bloom_lang::Output {
    compile(source, "Rows.bloom", &Options::default())
}

#[test]
fn a_body_that_is_only_a_for_points_at_group() {
    let out = run(
        "public struct Rows: View {\n  let xs: [String]\n  var body: some View {\n    for x in xs {\n      Text(x)\n    }\n  }\n}\n",
    );
    let [d] = out.diagnostics.as_slice() else { panic!("{:#?}", out.diagnostics) };
    assert_eq!(d.code, "B0504");
    assert!(d.message.contains("`for`"), "{d:#?}");
    assert!(d.help.as_deref().is_some_and(|h| h.contains("Group { for")), "{d:#?}");
    assert_eq!((d.line, d.column), (4, 5), "the loop, not the braces: {d:#?}");
}

#[test]
fn group_around_the_for_is_the_fix() {
    let out = run(
        "public struct Rows: View {\n  let xs: [String]\n  var body: some View {\n    Group {\n      for x in xs {\n        Text(x)\n      }\n    }\n  }\n}\n",
    );
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
}

#[test]
fn an_empty_body_keeps_its_own_message() {
    let out = run("public struct Rows: View {\n  var body: some View {\n  }\n}\n");
    let [d] = out.diagnostics.as_slice() else { panic!("{:#?}", out.diagnostics) };
    assert_eq!(d.code, "B0504");
    assert_eq!(d.message, "this body draws nothing");
}
