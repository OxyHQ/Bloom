//! `{ (ok: Bool, s: String) in … }` (Swift's parameter list, typed) is a closure of two
//! parameters, not one tuple whose items it names: passed to an optional function type
//! (`Mutation(onSuccess:)`, `useCallback`) it was B0201 "takes a tuple of 2" (backlog 3, 12-02).
//! Untyped `{ (a, b) in … }` stays a tuple's names, and a typed list still takes apart a function's
//! one tuple. (Its own file, not `dom.rs`: appends to one shared file made PRs conflict.)

use bloom_lang::{Options, compile};

fn ts(source: &str) -> String {
    let out = compile(source, "a.bloom", &Options::default());
    let errors: Vec<&str> = out.diagnostics.iter().map(|d| d.rendered.as_str()).collect();
    assert!(errors.is_empty(), "{}", errors.join("\n"));
    out.code
}

#[test]
fn typed_parameters_in_parentheses_are_a_parameter_list() {
    let out = ts(r#"func run(onDone: ((Bool, String) -> Void)?) {
  onDone?(true, "x")
}

func go() -> Int {
  var n = 0
  run(onDone: { (_: Bool, _: String) in n += 1 })
  run(onDone: { (ok: Bool, s: String) in n += s.count })
  return n
}
"#);
    assert!(out.contains("run((_: boolean, _1: string) => {"), "{out}");
    assert!(out.contains("run((ok: boolean, s: string) => {"), "{out}");
}

#[test]
fn a_typed_list_still_takes_apart_one_tuple() {
    let out = ts(r#"func pairs(_ f: ((Int, String)) -> Int) -> Int { f((1, "a")) }

func go() -> Int {
  let a = pairs { (i, s) in i + s.count }
  let b = pairs { (i: Int, s: String) in i + s.count }
  return a + b
}
"#);
    assert!(out.contains("const a = pairs(([i, s]: readonly [number, string]) =>"), "{out}");
    assert!(out.contains("const b = pairs(([i, s]: readonly [number, string]) =>"), "{out}");
}
