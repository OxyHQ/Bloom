//! `await field?.save() ?? false`: Swift's `await` covers the whole expression, so the optional
//! chain's async call is awaited where it is and its value is `Bool?` (native-land-19 on a view
//! handle's async method; it was B0201 "expected `async Bool?`, found `Bool`").

use bloom_lang::{Options, compile};

const SOURCE: &str = "public struct H {\n  let save: () async -> Bool\n}\n\
public func viaField(_ h: H?) async -> Bool {\n  return await h?.save() ?? false\n}\n\
public func load() async -> Bool? { true }\n\
public func viaFunc() async -> Bool {\n  return await load() ?? false\n}\n";

#[test]
fn an_optional_chains_async_call_is_awaited_under_a_covering_await() {
    let out = compile(SOURCE, "A.bloom", &Options::default());
    let errors: Vec<&str> = out.diagnostics.iter().map(|d| d.rendered.as_str()).collect();
    assert!(errors.is_empty(), "{}", errors.join("\n"));
    assert!(out.code.contains("return (await h?.save()) ?? false;"), "{}", out.code);
    assert!(out.code.contains("return (await load()) ?? false;"), "{}", out.code);
}

#[test]
fn an_optional_async_value_still_needs_its_await() {
    let source = "public struct H {\n  let save: () async -> Bool\n}\n\
public func noAwait(_ h: H?) async -> Bool {\n  return h?.save() ?? false\n}\n";
    let out = compile(source, "A.bloom", &Options::default());
    assert!(!out.diagnostics.is_empty(), "an unawaited async call is still an error:\n{}", out.code);
}
