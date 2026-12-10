//! Bloom IR: its encoding round-trips, its verifier, its lowering over the corpora, the spec's
//! opcode reference, and the ABI record.

mod common;

use bloom_ir::abi::Abi;
use bloom_ir::binary::{decode, encode};
use bloom_ir::builder::{Builder, FnBuilder};
use bloom_ir::ir::*;
use bloom_ir::lower;
use bloom_ir::verify::verify;

#[test]
fn every_unit_of_the_corpora_lowers_verifies_and_round_trips() {
    for rel in common::CORPORA {
        let dir = common::copy(rel);
        let program = common::load(&dir);
        let lowered = lower::lower(&program);
        assert!(!lowered.units.is_empty(), "{rel}");
        for u in &lowered.units {
            let m = match &u.ir {
                Ok(m) => m,
                Err(problems) => panic!("{rel}: `{}` does not lower: {problems:?}", u.symbol),
            };
            assert_eq!(verify(m), Vec::new(), "{rel}: {}", u.symbol);
            let bytes = encode(m);
            let back = decode(&bytes).unwrap_or_else(|e| panic!("{rel}: {}: {e}", u.symbol));
            assert_eq!(&back, m, "{rel}: {}", u.symbol);
            assert_eq!(encode(&back), bytes, "{rel}: {} re-encodes differently", u.symbol);
            // The body hash is the encoding's, without its line tables.
            assert_eq!(u.body, lower::body_hash(m));
        }
        // A patch's modules: the units merged by module, each verified and round-tripped.
        let all: Vec<&lower::Unit> = lowered.units.iter().collect();
        for (name, m) in lower::merge(&all) {
            assert_eq!(verify(&m), Vec::new(), "{rel}: module {name}");
            assert_eq!(decode(&encode(&m)).unwrap(), m, "{rel}: module {name}");
            let text = bloom_ir::text::disassemble(&m);
            assert!(text.starts_with("; Bloom IR 1.1\nmodule "), "{text}");
        }
    }
}

#[test]
fn lowering_is_deterministic() {
    let a = lower::lower(&common::load(&common::copy("../examples/MentionPort")));
    let b = lower::lower(&common::load(&common::copy("../examples/MentionPort")));
    let bodies =
        |l: &lower::Lowered| l.units.iter().map(|u| (u.symbol.clone(), u.body.clone())).collect::<Vec<_>>();
    assert_eq!(bodies(&a), bodies(&b));
}

#[test]
fn a_switch_over_plain_cases_is_a_jump_table() {
    let lowered = lower::lower(&common::load(&common::copy("crates/ir/tests/fixtures/VMBench")));
    let m = lowered.unit("Screen.Prefs$isOn").unwrap().ir.as_ref().unwrap();
    let text = bloom_ir::text::disassemble(m);
    assert!(text.contains("CASE %4, %3, :Screen.PrefKey"), "{text}");
    assert!(text.contains("SWITCH %4, L24, [L3 L6 L9 L12 L15 L18 L21]"), "{text}");
    assert_eq!(text.matches("CASE").count(), 1, "{text}");
}

#[test]
fn a_var_a_closure_shares_lives_in_a_cell() {
    let lowered = lower::lower(&common::load(&common::copy("crates/ir/tests/fixtures/Shop")));
    let m = lowered.unit("Shop.CartView$body").unwrap().ir.as_ref().unwrap();
    let text = bloom_ir::text::disassemble(m);
    // `offset = nudge(offset)` in the swipe's closure writes the view's state through its frame.
    assert!(text.contains("STATE_SET"), "{text}");
    assert!(text.contains("@ui.mod.swipe(_:_:)"), "{text}");
    assert!(text.contains("@ui.node.Text(_:)"), "{text}");
}

#[test]
fn the_heat_of_rows_and_frames_reaches_what_they_call() {
    let dir = common::copy("crates/ir/tests/fixtures/Shop");
    let program = common::load(&dir);
    let lowered = lower::lower(&program);
    let abi = bloom_ir::abi::record(&program, &lowered);
    let heat = |s: &str| abi.functions[s].heat;
    assert_eq!(heat("Shop.CartView$body"), lower::Heat::Render);
    assert_eq!(heat("Shop.total"), lower::Heat::Render);
    assert_eq!(heat("Shop.label"), lower::Heat::Row);
    assert_eq!(heat("Shop.nudge"), lower::Heat::Frame);
    assert_eq!(heat("Shop.discount"), lower::Heat::Cold);
}

/// A module of one function over `registers`, its `code`.
fn module(registers: &[Kind], params: u16, flags: u16, code: Vec<Instr>) -> Module {
    let mut b = Builder::new("Test");
    let f = b.declare("Test.f", flags, params, 0);
    b.define(f, FnBuilder { registers: registers.to_vec(), code, handlers: Vec::new(), lines: Vec::new() });
    b.finish()
}

fn i(op: u8, args: &[u32]) -> Instr {
    Instr::new(op, args)
}

#[test]
fn the_verifier_refuses_what_a_vm_must_not_run() {
    use Kind::*;
    let ok = module(&[I, I, I], 2, 0, vec![i(op::ADD_I, &[2, 0, 1]), i(op::RET, &[2])]);
    assert_eq!(verify(&ok), Vec::new());
    let cases: Vec<(Module, &str)> = vec![
        (module(&[I, F, I], 2, 0, vec![i(op::ADD_I, &[2, 0, 1]), i(op::RET, &[2])]), "of kind f, not i"),
        (module(&[I], 1, 0, vec![i(op::RET, &[3])]), "names register 3"),
        (module(&[I, I], 1, 0, vec![i(op::MOV, &[1, 0])]), "falls off its end"),
        (module(&[I], 1, 0, vec![i(op::JMP, &[7])]), "a jump to 7"),
        (
            module(&[R, I], 1, 0, vec![i(op::MOV, &[0, 1]), i(op::RET_UNIT, &[])]),
            "from a i into a r register",
        ),
        (
            module(&[R, R], 1, 0, vec![i(op::AWAIT, &[1, 0]), i(op::RET, &[1])]),
            "AWAIT outside an async function",
        ),
        (
            module(&[R, R], 1, 0, vec![i(op::NODE, &[VOID, 1, 0, 0, 0, 0]), i(op::RET_UNIT, &[])]),
            "import 0 of 0",
        ),
        (module(&[R], 1, 0, vec![i(op::CALL, &[VOID, 0, 0, 0]), i(op::RET_UNIT, &[])]), "import 0 of 0"),
        (module(&[I], 1, 0, vec![i(op::RET, &[0]), i(op::NOP, &[])]), "falls off its end"),
    ];
    for (m, want) in cases {
        let errors = verify(&m);
        assert!(errors.iter().any(|e| e.message.contains(want)), "want `{want}`, got {errors:?}");
    }
    // A closure gives its function's captures exactly.
    let mut b = Builder::new("Test");
    let inner = b.declare("Test.f$c1", flags::LOCAL, 0, 2);
    b.define(
        inner,
        FnBuilder {
            registers: vec![Kind::R, Kind::R],
            code: vec![i(op::RET_UNIT, &[])],
            ..Default::default()
        },
    );
    let outer = b.declare("Test.f", 0, 1, 0);
    b.define(
        outer,
        FnBuilder {
            registers: vec![Kind::R, Kind::R],
            code: vec![i(op::CLOSURE, &[1, inner, 0, 1]), i(op::RET, &[1])],
            ..Default::default()
        },
    );
    let errors = verify(&b.finish());
    assert!(errors.iter().any(|e| e.message.contains("1 values for a function of 2 captures")), "{errors:?}");
}

#[test]
fn the_decoder_refuses_what_is_not_a_module() {
    let mut b = Builder::new("Test");
    let k = b.int(1 << 40);
    let f = b.declare("Test.f", 0, 0, 0);
    b.define(
        f,
        FnBuilder {
            registers: vec![Kind::I, Kind::B],
            code: vec![
                i(op::CONST, &[0, k]),
                i(op::BOOL, &[1, 1]),
                i(op::JT, &[1, 4]),
                i(op::INT, &[0, 3]),
                i(op::RET, &[0]),
            ],
            handlers: Vec::new(),
            lines: vec![(0, 3), (3, 4)],
        },
    );
    let m = b.finish();
    let bytes = encode(&m);
    assert_eq!(decode(&bytes).unwrap(), m);
    let err = |b: &[u8]| decode(b).unwrap_err().0;
    for cut in [1, 5, bytes.len() / 2, bytes.len() - 4] {
        let e = err(&bytes[..bytes.len() - cut]);
        assert!(e.contains("truncated") || e.contains("past the end"), "{e}");
    }
    let mut bad = bytes.clone();
    bad[0] = b'X';
    assert!(err(&bad).contains("magic"));
    let mut newer = bytes.clone();
    newer[4] = 2;
    assert!(err(&newer).contains("version 2."), "{}", err(&newer));
    let mut extra = bytes.clone();
    extra.push(0);
    assert!(err(&extra).contains("after the module"));
    // A jump into the middle of an instruction: JT's label is the third instruction's offset + 1.
    let at = bloom_ir::binary::offsets(&m.functions[0].code);
    let mut jt_bytes = vec![op::JT, 1, 0];
    jt_bytes.extend_from_slice(&at[4].to_le_bytes());
    let jt = bytes.windows(jt_bytes.len()).position(|w| w == jt_bytes.as_slice()).expect("the JT");
    let mut mid = bytes.clone();
    mid[jt + 3..jt + 7].copy_from_slice(&(at[4] + 1).to_le_bytes());
    assert!(err(&mid).contains("not an instruction"), "{}", err(&mid));
    let mut opcode = bytes.clone();
    opcode[jt] = 0xEE;
    assert!(err(&opcode).contains("opcode 0xEE"));
}

#[test]
fn the_spec_lists_the_instruction_set_as_the_table_has_it() {
    let doc = std::fs::read_to_string(common::compiler_dir().join("../docs/bloom-ir.mdx")).unwrap();
    let start = "{/* opcodes:start (generated by `cargo test -p bloom_ir`: BLOOM_IR_WRITE_DOCS=1) */}";
    let end = "{/* opcodes:end */}";
    let (a, rest) = doc.split_once(start).expect("the spec's opcode markers");
    let (table, b) = rest.split_once(end).expect("the spec's end marker");
    let want = format!("\n{}\n", bloom_ir::ir::opcode_reference().trim());
    if table != want {
        if std::env::var_os("BLOOM_IR_WRITE_DOCS").is_some() {
            let path = common::compiler_dir().join("../docs/bloom-ir.mdx");
            std::fs::write(path, format!("{a}{start}{want}{end}{b}")).unwrap();
        } else {
            panic!(
                "docs/bloom-ir.mdx's opcode reference is not the table's: run BLOOM_IR_WRITE_DOCS=1 cargo test -p bloom_ir"
            );
        }
    }
}

#[test]
fn the_abi_record_round_trips_is_deterministic_and_refuses_an_edit() {
    let dir = common::copy("crates/ir/tests/fixtures/Shop");
    let program = common::load(&dir);
    let lowered = lower::lower(&program);
    let abi = bloom_ir::abi::record(&program, &lowered);
    let text = abi.pretty();
    let back = Abi::parse(&text).unwrap();
    assert_eq!(back, abi);
    assert_eq!(back.pretty(), text);
    let again = bloom_ir::abi::record(&program, &lower::lower(&program));
    assert_eq!(again.id, abi.id);
    assert_eq!(abi.id.len(), 64);
    // What the device has: functions, views, types, natives, capabilities.
    assert!(abi.functions.contains_key("Shop.total"));
    assert!(abi.views["Shop.CartView"].states.iter().any(|s| s.starts_with("@state offset")));
    assert!(abi.types["Shop.Item"].layout.starts_with("struct Item { let id: String"));
    assert_eq!(abi.natives["native.Haptics.tap"].sig, "func(_ strength: Int) async throws -> Bool");
    assert!(abi.natives.contains_key("ui.node.VStack"));
    assert!(abi.capabilities.native_modules.contains("Haptics"));
    // An edited record is refused: its id is its content's hash.
    let edited = text.replace("\"Shop.total\"", "\"Shop.totally\"");
    assert!(Abi::parse(&edited).unwrap_err().contains("was edited"));
    assert!(Abi::parse("{\"format\":\"other\"}").unwrap_err().contains("not a Bloom ABI record"));
}

#[test]
fn the_loader_check_names_what_the_store_build_lacks() {
    let dir = common::copy("crates/ir/tests/fixtures/Shop");
    let program = common::load(&dir);
    let lowered = lower::lower(&program);
    let mut abi = bloom_ir::abi::record(&program, &lowered);
    let m = lowered.unit("Shop.CartView$body").unwrap().ir.as_ref().unwrap();
    assert_eq!(abi.check_module(m, &Default::default()), Vec::<String>::new());
    abi.functions.remove("Shop.total");
    abi.types.get_mut("Shop.Cart").unwrap().layout.push_str(" changed");
    let problems = abi.check_module(m, &Default::default());
    assert!(
        problems.iter().any(|p| p.contains("`Shop.total` (fn) is not in the store build")),
        "{problems:?}"
    );
    assert!(problems.iter().any(|p| p.contains("`Shop.Cart` has another layout")), "{problems:?}");
}

/// What lang-vm-android-1's conformance suite found binding this IR over the AOT programs.
#[test]
fn a_builder_returns_unit_after_its_last_child_a_loop_included() {
    let lowered = lower::lower(&common::load(&common::copy("crates/ir/tests/fixtures/Shop")));
    let m = lowered.unit("Shop.CartView$body").unwrap().ir.as_ref().unwrap();
    for f in m.functions.iter().filter(|f| f.has(flags::BUILDER)) {
        let last = f.code.last().unwrap();
        assert_eq!(last.op, op::RET_UNIT, "{}", bloom_ir::text::disassemble(m));
    }
    assert!(!bloom_ir::text::disassemble(m).contains("the end of a function with a result"));
}

#[test]
fn a_struct_given_for_a_record_shape_is_made_into_the_record() {
    let lowered = lower::lower(&common::load(&common::copy("crates/ir/tests/fixtures/Shop")));
    let m = lowered.unit("Shop.uses").unwrap().ir.as_ref().unwrap();
    let text = bloom_ir::text::disassemble(m);
    assert!(text.contains("NEW %6, :std.{ x: Int, y: Int }, (%4..%5)"), "{text}");
    assert!(text.contains("CALL %7, @Shop.extent, (%6..%6)"), "{text}");
}

#[test]
fn a_generic_functions_natives_are_typed_at_its_calls() {
    let lowered = lower::lower(&common::load(&common::copy("crates/ir/tests/fixtures/Shop")));
    let sorted: Vec<&str> = lowered.typed["std.Array.sorted()"].iter().map(String::as_str).collect();
    // `greatest`'s `[T]` at its calls, `greatestOfBoth`'s `U` through it; no `[T]` left.
    assert_eq!(sorted, ["([Int]) -> [Int]", "([String]) -> [String]"]);
    let last: Vec<&str> = lowered.typed["std.Array.last"].iter().map(String::as_str).collect();
    assert_eq!(last, ["([Int]) -> Int?", "([String]) -> String?"]);
}

#[test]
fn a_lazy_var_keeps_its_value_boxed_in_its_optional_field() {
    let lowered = lower::lower(&common::load(&common::copy("crates/ir/tests/fixtures/Shop")));
    let m = lowered.unit("Shop.Tally$total").unwrap().ir.as_ref().unwrap();
    let text = bloom_ir::text::disassemble(m);
    // The `Int` computed on the first read goes into `lazy$total: Int?` as a boxed value.
    let set = text.lines().find(|l| l.contains(" SET ")).expect(&text);
    let boxed = text.lines().find(|l| l.contains(" BOX_I ")).expect(&text);
    let reg = boxed.split_whitespace().nth(2).unwrap().trim_end_matches(',');
    assert!(set.trim_end().ends_with(reg), "{text}");
}

#[test]
fn a_writable_key_path_has_its_setter() {
    let lowered = lower::lower(&common::load(&common::copy("crates/ir/tests/fixtures/Shop")));
    let m = lowered.unit("Shop.pricePath").unwrap().ir.as_ref().unwrap();
    let text = bloom_ir::text::disassemble(m);
    assert!(text.contains("@std.WritableKeyPath.init(path:get:set:)"), "{text}");
    assert!(text.contains("WITH %2, %0, :Shop.Item, 2, %1"), "{text}");
}

#[test]
fn a_hook_member_is_called_in_a_ui_group_of_its_own() {
    let lowered = lower::lower(&common::load(&common::copy("../examples/MentionPort")));
    let m = lowered.unit("Feed.AuthorPosts$body").unwrap().ir.as_ref().unwrap();
    let text = bloom_ir::text::disassemble(m);
    assert!(text.contains("HOOK %11, site 1, @std.useQuery(_:sort:order:)"), "{text}");
    assert!(!text.contains("NATIVE %11, @std.useQuery"), "{text}");
}
