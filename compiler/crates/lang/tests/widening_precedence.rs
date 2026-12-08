use bloom_lang::{Options, compile};

#[test]
fn erased_numeric_initializers_keep_their_operand_grouped() {
    let result = compile(
        "public func gapWidth(_ gap: Double, _ count: Int) -> Double { gap * Double(count - 1) }\n\
         public func subtractSum(_ x: Double, _ a: Int, _ b: Int) -> Double { x - Float(a + b) }",
        "Geometry.bloom",
        &Options::default(),
    );
    assert!(result.diagnostics.is_empty(), "{:?}", result.diagnostics);
    assert!(result.code.contains("return gap * (count - 1);"), "{}", result.code);
    assert!(result.code.contains("return x - (a + b);"), "{}", result.code);
}
