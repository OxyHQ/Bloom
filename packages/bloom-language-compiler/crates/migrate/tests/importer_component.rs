//! A TS component drawing a migrated view draws it through a component of its module's own
//! (`<PostCorrectionNoticeView … />`), never an inline
//! `toElement(PostCorrectionNotice({ … }))`: the React Compiler
//! reads that call as one that may mutate what it is given and skips a component whose manual
//! memo reads the same value. `test/react-compiler.test.cjs` compiles this golden with the React
//! Compiler; `BLOOM_BLESS=1` rewrites it.

use std::path::Path;

fn fixture(name: &str) -> std::path::PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/importer_component").join(name)
}

fn check(input: &str, golden: &str) {
    let source = std::fs::read_to_string(fixture(input)).unwrap();
    let out = bloom_migrate::draw_views_as_nodes(&source, input, &["PostCorrectionNotice".to_string()])
        .expect("the view is drawn");
    if std::env::var_os("BLOOM_BLESS").is_some() {
        std::fs::write(fixture(golden), &out).unwrap();
    }
    let expected = std::fs::read_to_string(fixture(golden)).unwrap();
    assert_eq!(out, expected);
    assert!(!out.contains("toElement(PostCorrectionNotice({"), "{out}");
    assert!(out.contains("<PostCorrectionNoticeView count={corrections.count} key={post.id} />"), "{out}");
    assert!(out.contains("import { toElement } from '@oxy.so/bloom-language/core';"), "{out}");
}

#[test]
fn a_migrated_view_is_drawn_through_a_module_component() {
    check("PostItem.tsx", "PostItem.out.tsx");
}

/// An inline call an earlier `--write` left is drawn the same way.
#[test]
fn an_inline_call_left_by_an_earlier_write_is_redrawn() {
    check("PostItemInline.tsx", "PostItemInline.out.tsx");
}

/// A view bound in a function (a test's `jest.requireActual`) is still called where it is.
#[test]
fn a_view_bound_in_a_function_is_called_where_it_is() {
    let source =
        "export function T() {\n  const { PostActions } = load();\n  return <PostActions a={1} />;\n}\n";
    let out = bloom_migrate::draw_views_as_nodes(source, "t.tsx", &["PostActions".to_string()]).unwrap();
    assert!(out.contains("toElement(PostActions({ a: 1 }))"), "{out}");
    assert!(!out.contains("PostActionsView"), "{out}");
}
