//! The patch compiler: what a change patches, what it refuses, what it flags, and its package.
//! Each test records the Shop fixture's ABI as its store build, changes one thing, and compiles.

mod common;

use std::path::Path;

use bloom_ir::abi::{self, Abi};
use bloom_ir::lower::{self, Heat};
use bloom_ir::package;
use bloom_ir::patch::{self, Apply, Change, Patch};

const SHOP: &str = "crates/ir/tests/fixtures/Shop";

fn record(dir: &Path) -> Abi {
    let program = common::load(dir);
    abi::record(&program, &lower::lower(&program))
}

fn compile(store: &Abi, dir: &Path, cold_start: bool) -> Patch {
    let program = common::load(dir);
    let lowered = lower::lower(&program);
    let now = abi::record(&program, &lowered);
    patch::compile(store, &program, &lowered, &now, &patch::Options { cold_start })
}

/// The store build's record, and a copy of the app to change.
fn store_and_copy() -> (Abi, std::path::PathBuf) {
    let store = record(&common::copy(SHOP));
    (store, common::copy(SHOP))
}

fn codes(p: &Patch) -> Vec<&'static str> {
    p.refusals.iter().map(|r| r.code()).collect()
}

#[test]
fn nothing_changed_is_no_patch() {
    let (store, dir) = store_and_copy();
    let p = compile(&store, &dir, false);
    assert!(p.ok(), "{}", p.report());
    assert!(p.functions.is_empty());
    assert!(p.report().contains("no patch"));
}

#[test]
fn a_changed_body_patches_that_function_alone() {
    let (store, dir) = store_and_copy();
    common::edit(&dir, "Sources/Shop/Cart.bloom", "cents - cents / 10", "cents - cents / 5");
    let p = compile(&store, &dir, false);
    assert!(p.ok(), "{}", p.report());
    assert_eq!(p.functions.keys().collect::<Vec<_>>(), ["Shop.discount"]);
    assert_eq!(p.functions["Shop.discount"], (Change::Body, Heat::Cold));
    assert_eq!(p.apply, Apply::SafePoint);
    assert_eq!(p.store_build, store.id);
    let m = &p.modules["Shop"];
    assert_eq!(m.functions.len(), 1);
    assert!(store.check_module(m, &Default::default()).is_empty());
    // A comment or a reformat changes no IR: no patch.
    let (store, dir) = store_and_copy();
    common::edit(
        &dir,
        "Sources/Shop/Cart.bloom",
        "public func discount",
        "// Cheaper when large.\npublic   func discount",
    );
    assert!(compile(&store, &dir, false).functions.is_empty());
}

#[test]
fn a_new_function_and_a_changed_signature_take_their_callers() {
    let (store, dir) = store_and_copy();
    common::edit(
        &dir,
        "Sources/Shop/Cart.bloom",
        "public func label(_ item: Item) -> String {\n  \"\\(item.name) × \\(item.quantity)\"",
        "public func label(_ item: Item, short: Bool = false) -> String {\n  short ? item.name : \"\\(item.name) × \\(item.quantity)\"",
    );
    common::edit(
        &dir,
        "Sources/Shop/Cart.bloom",
        "public let freeShippingFrom",
        "public func shipping(_ cents: Int) -> Int {\n  cents >= 5000 ? 0 : 499\n}\n\npublic let freeShippingFrom",
    );
    let p = compile(&store, &dir, false);
    assert_eq!(p.functions["Shop.label"].0, Change::Signature);
    assert_eq!(p.functions["Shop.shipping"].0, Change::New);
    // `CartView`'s body calls `label` the new way (its import's signature changed): it comes along,
    // and its `List` and `.swipe` are more than the store build's VM draws yet (P043).
    assert!(matches!(p.functions["Shop.CartView$body"].0, Change::Caller | Change::Body));
    assert_eq!(codes(&p), ["P043"], "{}", p.report());
}

#[test]
fn per_frame_and_per_row_functions_are_flagged() {
    let (store, dir) = store_and_copy();
    common::edit(&dir, "Sources/Shop/CartView.bloom", "x + 1.0", "x + 2.0");
    common::edit(
        &dir,
        "Sources/Shop/Cart.bloom",
        "\"\\(item.name) × \\(item.quantity)\"",
        "\"\\(item.quantity) × \\(item.name)\"",
    );
    let p = compile(&store, &dir, false);
    assert!(p.ok(), "{}", p.report());
    assert_eq!(p.hot(), [("Shop.label", Heat::Row), ("Shop.nudge", Heat::Frame)]);
    let report = p.report();
    assert!(
        report.contains("warning: `Shop.nudge` runs every frame of a gesture, scroll or animation"),
        "{report}"
    );
    assert!(report.contains("warning: `Shop.label` runs for each list row"), "{report}");
}

#[test]
fn a_new_permission_scheme_or_native_module_is_refused() {
    let (store, dir) = store_and_copy();
    common::edit(
        &dir,
        "Package.bloom",
        "  targets: [",
        "  app: App(schemes: [\"shop\", \"cart\"], permissions: [.camera]),\n  targets: [",
    );
    let p = compile(&store, &dir, false);
    let text = p.report();
    assert!(
        text.contains("P020: the permission `android.permission.CAMERA` is not in the store build"),
        "{text}"
    );
    assert!(text.contains("P020: the URL scheme `cart`"), "{text}");
}

#[test]
fn a_new_native_or_a_changed_native_signature_is_refused() {
    let (store, dir) = store_and_copy();
    common::edit(
        &dir,
        "Native/Haptics/Haptics.bloom",
        "func tap(_ strength: Int)",
        "func tap(_ strength: Int, long: Bool)",
    );
    common::edit(
        &dir,
        "Native/Haptics/Haptics.bloom",
        "}\n",
        "  @extern(\"buzz\") public func buzz() async throws -> Bool\n}\n",
    );
    common::edit(&dir, "Sources/Shop/Feedback.bloom", "try? await tap(1)", "try? await tap(1, long: true)");
    let p = compile(&store, &dir, false);
    let text = p.report();
    assert!(codes(&p).contains(&"P011"), "{text}");
    assert!(text.contains("the native `native.Haptics.tap` changed its signature"), "{text}");
    assert!(
        text.contains(
            "P010: the package's `extern native` declarations calls the native `native.Haptics.buzz`"
        ) || text.contains("`native.Haptics.buzz`"),
        "{text}"
    );
}

#[test]
fn a_standard_library_member_the_store_build_never_called_is_refused() {
    let (store, dir) = store_and_copy();
    common::edit(
        &dir,
        "Sources/Shop/Cart.bloom",
        "\"\\(item.name) × \\(item.quantity)\"",
        "\"\\(item.name.uppercased()) × \\(item.quantity)\"",
    );
    let p = compile(&store, &dir, false);
    assert_eq!(codes(&p), ["P010"], "{}", p.report());
    assert!(p.report().contains("`Shop.label` calls the native `std.String.uppercased()`"), "{}", p.report());
}

/// Appends `text` to the package's file `rel`.
fn append(dir: &Path, rel: &str, text: &str) {
    let path = dir.join(rel);
    let mut s = std::fs::read_to_string(&path).unwrap();
    s.push_str(text);
    std::fs::write(&path, s).unwrap();
}

#[test]
fn a_std_native_at_a_signature_the_store_build_never_called_is_refused() {
    // The store build calls `sorted()` and `last` on `[Int]` and `[String]` (through
    // `greatest<T>`): its VM binds them through one Bloom wrapper per signature, and on `[Double]`
    // it would find none.
    let (store, dir) = store_and_copy();
    assert_eq!(
        store.natives["std.Array.sorted()"].typed.iter().collect::<Vec<_>>(),
        ["([Int]) -> [Int]", "([String]) -> [String]"]
    );
    append(
        &dir,
        "Sources/Shop/Shapes.bloom",
        "\npublic func topPrice() -> Double? { [2.5, 1.0].sorted().last }\n",
    );
    let p = compile(&store, &dir, false);
    assert_eq!(codes(&p), ["P012", "P012"], "{}", p.report());
    assert!(
        p.report().contains(
            "P012: `Shop.topPrice` calls the native `std.Array.sorted()` as `([Double]) -> [Double]`, and the store build only calls it as `([Int]) -> [Int]`, `([String]) -> [String]`"
        ),
        "{}",
        p.report()
    );
    assert!(p.report().contains("`std.Array.last` as `([Double]) -> Double?`"), "{}", p.report());
    // At a signature the store build calls, it patches.
    let (store, dir) = store_and_copy();
    append(&dir, "Sources/Shop/Shapes.bloom", "\npublic func topCount() -> Int? { [3, 4].sorted().last }\n");
    let p = compile(&store, &dir, false);
    assert!(p.ok(), "{}", p.report());
    assert_eq!(p.functions["Shop.topCount"].0, Change::New);
}

#[test]
fn a_generic_function_s_natives_are_checked_at_the_types_the_patch_calls_it_with() {
    // An unchanged generic function stays AOT: a patched caller may call it with a new type.
    let (store, dir) = store_and_copy();
    append(
        &dir,
        "Sources/Shop/Shapes.bloom",
        "\npublic func topPrice() -> Double? { greatest([2.5, 1.0]) }\n",
    );
    let p = compile(&store, &dir, false);
    assert!(p.ok(), "{}", p.report());
    assert_eq!(p.functions.keys().collect::<Vec<_>>(), ["Shop.topPrice"]);
    // A patched generic function runs on the VM, at its callers' types: the store build's are fine…
    let (store, dir) = store_and_copy();
    common::edit(
        &dir,
        "Sources/Shop/Shapes.bloom",
        "{ xs.sorted().last }",
        "{ xs.sorted().last ?? xs.last }",
    );
    let p = compile(&store, &dir, false);
    assert!(p.ok(), "{}", p.report());
    assert_eq!(p.functions["Shop.greatest"].0, Change::Body);
    // …and a new one is refused.
    let (store, dir) = store_and_copy();
    common::edit(
        &dir,
        "Sources/Shop/Shapes.bloom",
        "{ xs.sorted().last }",
        "{ xs.sorted().last ?? xs.last }",
    );
    append(
        &dir,
        "Sources/Shop/Shapes.bloom",
        "\npublic func topPrice() -> Double? { greatest([2.5, 1.0]) }\n",
    );
    let p = compile(&store, &dir, false);
    assert!(p.refusals.iter().all(|r| r.code() == "P012"), "{}", p.report());
    assert!(
        p.report()
            .contains("`Shop.greatest` calls the native `std.Array.sorted()` as `([Double]) -> [Double]`"),
        "{}",
        p.report()
    );
    assert!(!p.report().contains("`Shop.topPrice` calls"), "{}", p.report());
}

#[test]
fn a_std_native_its_vm_binds_by_hand_takes_any_signature() {
    // `WritableKeyPath.init` is one of the Kotlin VM's hand-written adapters, over erased values.
    let (store, dir) = store_and_copy();
    let native = "std.WritableKeyPath.init(path:get:set:)";
    assert!(abi::vm_any_signature("android", native));
    assert!(!abi::vm_any_signature("ios", native));
    assert!(!abi::vm_any_signature("android", "std.Array.sorted()"));
    append(
        &dir,
        "Sources/Shop/Shapes.bloom",
        "\npublic struct Note {\n  public var text: String\n}\n\npublic func notePath() -> WritableKeyPath<Note, String> {\n  \\.text\n}\n",
    );
    let program = common::load(&dir);
    let lowered = lower::lower(&program);
    let sigs = &lowered.unit("Shop.notePath").unwrap().typed[native];
    assert!(sigs.iter().all(|s| !store.natives[native].typed.contains(s)), "{sigs:?}");
    let p = compile(&store, &dir, false);
    assert!(p.ok(), "{}", p.report());
}

#[test]
fn a_model_s_stored_fields_change_only_at_a_cold_start() {
    let (store, dir) = store_and_copy();
    common::edit(
        &dir,
        "Sources/Shop/Cart.bloom",
        "  public var quantity: Int = 1\n",
        "  public var quantity: Int = 1\n  public var giftWrap: Bool = false\n",
    );
    let p = compile(&store, &dir, false);
    assert_eq!(codes(&p), ["P030"], "{}", p.report());
    assert!(p.report().contains("pass --cold-start"));
    let p = compile(&store, &dir, true);
    assert!(p.ok(), "{}", p.report());
    assert_eq!(p.apply, Apply::ColdStart);
    // Every function reading `Item`'s fields is IR at that cold start (one that only passes items
    // along, `Cart.add`, stays AOT), and the module defines the new layout.
    assert!(!p.functions.contains_key("Shop.Cart$add"));
    for f in ["Shop.total", "Shop.label"] {
        assert!(p.functions.contains_key(f), "{f}: {:?}", p.functions.keys());
    }
    let m = &p.modules["Shop"];
    let item = m.types.iter().find(|t| m.string(t.symbol) == "Shop.Item").unwrap();
    let def = item.def.as_ref().expect("the new layout, defined");
    assert_eq!(
        def.fields.iter().map(|(n, _)| m.string(*n)).collect::<Vec<_>>(),
        ["id", "name", "price", "quantity", "giftWrap"]
    );
}

#[test]
fn a_view_s_states_or_a_constant_change_only_at_a_cold_start() {
    let (store, dir) = store_and_copy();
    common::edit(
        &dir,
        "Sources/Shop/CartView.bloom",
        "  @State private var offset = 0.0\n",
        "  @State private var offset = 0.0\n  @State private var expanded = false\n",
    );
    common::edit(&dir, "Sources/Shop/Cart.bloom", "freeShippingFrom = 5000", "freeShippingFrom = 4000");
    let p = compile(&store, &dir, false);
    assert_eq!(codes(&p), ["P031", "P032"], "{}", p.report());
    // At a cold start both apply: the view's body comes along to host the new states (and is more
    // than the store build's VM draws yet: P043).
    let p = compile(&store, &dir, true);
    assert_eq!(codes(&p), ["P043"], "{}", p.report());
    assert_eq!(p.functions["Shop.CartView$body"].0, Change::Layout);
    assert!(p.functions.contains_key("Shop.freeShippingFrom$init"));
}

#[test]
fn a_view_body_the_store_build_s_vm_cannot_draw_is_refused() {
    // `CartView` draws a `List` and a `.swipe`: the Kotlin VM's driver performs neither yet.
    let (store, dir) = store_and_copy();
    common::edit(&dir, "Sources/Shop/CartView.bloom", "VStack(spacing: .sm)", "VStack(spacing: .md)");
    let p = compile(&store, &dir, false);
    assert_eq!(p.functions["Shop.CartView$body"].0, Change::Body);
    assert_eq!(codes(&p), ["P043"], "{}", p.report());
    let r = p.report();
    assert!(
        r.contains("P043: `Shop.CartView$body` draws what the store build's Bloom VM cannot draw yet ("),
        "{r}"
    );
    assert!(r.contains("the node `ui.node.List"), "{r}");
    assert!(r.contains("the modifier `ui.mod.swipe"), "{r}");
    // A body of what the driver draws patches.
    let (store, dir) = store_and_copy();
    let path = dir.join("Sources/Shop/CartView.bloom");
    let mut text = std::fs::read_to_string(&path).unwrap();
    text.push_str("\npublic struct Badge: View {\n  let text: String\n\n  var body: some View {\n    VStack {\n      Text(text)\n        .padding(.sm)\n    }\n  }\n}\n");
    std::fs::write(&path, text).unwrap();
    let p = compile(&store, &dir, false);
    assert_eq!(p.functions["Shop.Badge$body"].0, Change::New);
    assert!(p.ok(), "{}", p.report());
    // The same body on a platform whose VM draws nothing yet is refused.
    let program = common::load(&dir);
    let lowered = lower::lower(&program);
    let m = lowered.unit("Shop.Badge$body").unwrap().ir.as_ref().unwrap();
    assert!(abi::vm_cannot_draw("android", m).is_empty());
    let mut ios = abi::vm_cannot_draw("ios", m);
    ios.sort();
    assert_eq!(
        ios,
        ["the modifier `ui.mod.padding(_:)`", "the node `ui.node.Text(_:)`", "the node `ui.node.VStack(_:)`"]
    );
}

#[test]
fn code_the_ir_does_not_cover_is_refused_with_why() {
    let (store, dir) = store_and_copy();
    common::edit(
        &dir,
        "Sources/Shop/Cart.bloom",
        "sum += item.price * item.quantity",
        "sum += item[keyPath: \\Item.price] * item.quantity",
    );
    let p = compile(&store, &dir, false);
    assert_eq!(codes(&p), ["P040"], "{}", p.report());
    assert!(p.report().contains("Bloom IR does not cover key paths yet"), "{}", p.report());
}

#[test]
fn another_app_platform_or_compiler_is_refused() {
    let (mut store, dir) = store_and_copy();
    store.app = "so.oxy.other".into();
    store.compiler = "bloomc 0.1.0 ir 1.0".into();
    store.ir = (2, 0);
    store.seal();
    let p = compile(&store, &dir, false);
    let text = p.report();
    assert_eq!(codes(&p), ["P001", "P001", "P001"], "{text}");
    assert!(text.contains("`so.oxy.other`'s"));
    assert!(text.contains("a patch is compiled by its store build's compiler"));
    assert!(text.contains("Bloom IR 2.0"));
}

#[test]
fn a_package_round_trips_and_ships_deltas() {
    let (store, dir) = store_and_copy();
    common::edit(&dir, "Sources/Shop/Cart.bloom", "cents - cents / 10", "cents - cents / 5");
    let first = compile(&store, &dir, false);
    let out = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR"))
        .join(format!("bloom-ir-pkg-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&out);
    let one = out.join("1");
    let written =
        package::write(&first, &one, &package::Options { channel: "beta".into(), number: 1, base: None })
            .unwrap();
    let read = package::read(&one).unwrap();
    assert_eq!(read.bytes, written.manifest);
    assert_eq!(read.manifest.canonical().as_bytes(), written.manifest.as_slice());
    assert_eq!(read.manifest.str("storeBuild"), Some(store.id.as_str()));
    assert_eq!(read.manifest.str("apply"), Some("safe-point"));
    assert_eq!(read.manifest.str("channel"), Some("beta"));
    let module = bloom_ir::binary::decode(&read.modules["Shop"]).unwrap();
    assert_eq!(module, first.modules["Shop"]);
    assert!(package::signing_input(&written.manifest).starts_with(b"bloom-patch/v1\n"));
    // The next patch, against the first: a delta, smaller, that makes the same module.
    common::edit(&dir, "Sources/Shop/Cart.bloom", "cents - cents / 5", "cents - cents / 4");
    let second = compile(&store, &dir, false);
    let two = out.join("2");
    let err = package::write(
        &second,
        &two,
        &package::Options { channel: "beta".into(), number: 1, base: Some(one.clone()) },
    );
    assert!(err.err().unwrap().contains("numbered above it"));
    package::write(
        &second,
        &two,
        &package::Options { channel: "beta".into(), number: 2, base: Some(one.clone()) },
    )
    .unwrap();
    let full = package::read(&two).unwrap();
    let m = &full.manifest.arr("modules")[0];
    let delta = m.get("delta").expect("a delta");
    assert!(delta.int("size").unwrap() < m.get("full").unwrap().int("size").unwrap());
    let through = package::read_with_base(&two, &read.modules).unwrap();
    assert_eq!(through, full.modules);
    // A file that is not the one the manifest names is refused.
    let file = two.join(m.get("full").unwrap().str("file").unwrap());
    let mut bytes = std::fs::read(&file).unwrap();
    let last = bytes.len() - 1;
    bytes[last] ^= 1;
    std::fs::write(&file, bytes).unwrap();
    assert!(package::read(&two).err().unwrap().contains("is not the file the manifest names"));
    // A refused patch has no package.
    let (store, dir) = store_and_copy();
    common::edit(&dir, "Package.bloom", "  targets: [", "  app: App(permissions: [.camera]),\n  targets: [");
    let refused = compile(&store, &dir, false);
    assert!(
        package::write(
            &refused,
            &out.join("3"),
            &package::Options { channel: "beta".into(), number: 3, base: None }
        )
        .is_err()
    );
}

const NATIVE_BENCH: &str = "../examples/NativeBench";

#[test]
fn a_loop_while_the_app_starts_stays_aot() {
    // The feed's state initializer calls `fixturePosts(500)`, which makes 500 posts: the Pixel 8a
    // gate measured +5% cold start with `makePost` on the VM.
    let store = record(&common::copy(NATIVE_BENCH));
    for f in ["Feed.makePost", "Feed.handle"] {
        assert_eq!(store.functions[f].heat, Heat::Startup, "{f}");
    }
    // The loop itself is one call at startup.
    assert_eq!(store.functions["Feed.fixturePosts"].heat, Heat::Cold);
    assert_eq!(store.functions["Feed.Post$liked"].heat, Heat::Cold);
    assert_eq!(store.functions["Settings.Prefs$isOn"].heat, Heat::Cold);
    let dir = common::copy(NATIVE_BENCH);
    common::edit(&dir, "Sources/Feed/Fixtures.bloom", "replies: i * 3 % 40", "replies: i * 3 % 41");
    let p = compile(&store, &dir, false);
    assert_eq!(codes(&p), ["P060"], "{}", p.report());
    assert!(p.report().contains("`Feed.makePost` runs in a loop while the app starts"), "{}", p.report());
    // A function the first frames do not loop over patches as before.
    let dir = common::copy(NATIVE_BENCH);
    common::edit(&dir, "Sources/Feed/Post.bloom", "isLiked: on", "isLiked: !(!on)");
    let p = compile(&store, &dir, false);
    assert!(p.ok(), "{}", p.report());
    assert!(p.functions.contains_key("Feed.Post$liked"), "{}", p.report());
}
