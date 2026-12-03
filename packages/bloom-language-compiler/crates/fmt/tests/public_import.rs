//! `public import { X, Y as Z } from "./M"` (a re-export) prints as written, inside `#if` too.

#[test]
fn a_public_import_prints_as_written() {
    let source =
        "public import { Post, makePost as build } from \"./Model\"\nimport { Row } from \"./Row\"\n";
    let out = bloom_fmt::format(source, "Api.bloom").expect("formats");
    assert_eq!(out, source);
}

#[test]
fn a_platform_shim_of_public_imports_prints_as_written() {
    let source = "#if os(web)\npublic import { default } from \"./Feed.web\"\n#else\npublic import { default } from \"./Feed.native\"\n#endif\n";
    let out = bloom_fmt::format(source, "Feed.bloom").expect("formats");
    assert_eq!(out, source);
}
