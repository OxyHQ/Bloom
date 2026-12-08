//! A function's declaration (`.d.ts`, what `bloom build --lib` ships): a parameter with a default is
//! optional (`a?: string`) only when no required parameter follows it. Before one (`init(apiURL: String =
//! URL, clock: …)`, std's `HTTPClient.stream`), TypeScript refuses `a?: string, b: number` ("A required
//! parameter cannot follow an optional parameter"), so it takes `undefined` for its default, as tsc
//! declares `(a = x, b)`.

use bloom_lang::{Options, compile};

#[test]
fn a_default_before_a_required_parameter_takes_undefined() {
    let source = "public func open(_ url: String = \"https://oxy.so\", _ clock: () -> Double) -> String {\n  url\n}\n\npublic func greet(_ name: String, _ greeting: String = \"hi\") -> String {\n  greeting + name\n}\n";
    let out = compile(source, "Lib.bloom", &Options::default());
    assert!(
        out.diagnostics.is_empty(),
        "{:?}",
        out.diagnostics.iter().map(|d| &d.rendered).collect::<Vec<_>>()
    );
    let dts = out.dts.unwrap_or_default();
    assert!(dts.contains("open(url: string | undefined, clock: () => number): string"), "{dts}");
    assert!(dts.contains("greet(name: string, greeting?: string): string"), "{dts}");
}
