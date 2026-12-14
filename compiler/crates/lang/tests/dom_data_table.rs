//! BloomUI's `DataTable` (`ui/Sources/DataTable`): a view generic over its rows (`DataTable<Row>`) drawn on the DOM with no B0960, as a
//! generic TS function (JS erases the parameter): its props and its body name `Row`, and a closure hoisted out of it declares it too. Its
//! table is Bloom's `Table` (the inset style through `.style`), its footer Bloom's `Pagination`, all in flow: no offset, margin, absolute
//! box or stacking order. A generic view whose parameter conforms to a protocol is still B0960 (its witnesses are not passed yet).

use std::path::PathBuf;

use bloom_lang::{Options, compile};

const MODULE: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../../ui/Sources/DataTable");

/// The DataTable module as BloomUI declares it, copied into a package of its own (one for each file: the tests run side by side).
fn package(file: &str) -> PathBuf {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("dom-data-table").join(file);
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/DataTable");
    std::fs::create_dir_all(&module).unwrap();
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Bench\",\n  platforms: [.web],\n  targets: [\n    .module(\"DataTable\"),\n  ]\n)\n",
    )
    .unwrap();
    for file in std::fs::read_dir(MODULE).unwrap() {
        let file = file.unwrap().path();
        std::fs::copy(&file, module.join(file.file_name().unwrap())).unwrap();
    }
    root
}

/// One file of the module compiled for the web, on a thread with a main thread's stack (the checker recurses deep on a long file).
fn compiled(file: &str) -> bloom_lang::Output {
    let path = package(file).join("Sources/DataTable").join(file);
    let source = std::fs::read_to_string(&path).unwrap();
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    std::thread::Builder::new()
        .stack_size(16 * 1024 * 1024)
        .spawn(move || compile(&source, &path.to_string_lossy(), &options))
        .unwrap()
        .join()
        .unwrap()
}

#[test]
fn the_data_table_is_a_generic_view_on_the_dom() {
    let out = compiled("DataTable.bloom");
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("export interface DataTableProps<Row> {"), "{}", out.code);
    assert!(out.code.contains("export function DataTable<Row>(props: DataTableProps<Row>)"), "{}", out.code);
    assert!(out.code.contains("readonly rows: readonly Row[];"), "{}", out.code);
    // Bloom's table, inset or not, and its least width; the footer's pagination.
    assert!(out.code.contains("m$style(Table("), "{}", out.code);
    assert!(out.code.contains("m$minWidth(m$style(Table("), "{}", out.code);
    assert!(out.code.contains("Pagination({"), "{}", out.code);
    for out_of_flow in ["m$offset", "m$position", "m$zIndex", "m$margin"] {
        assert!(!out.code.contains(out_of_flow), "{out_of_flow}: {}", out.code);
    }
}

#[test]
fn the_pagination_and_the_row_actions_draw_with_bloom_s_buttons_and_menu() {
    let pages = compiled("Pagination.bloom");
    assert!(pages.diagnostics.is_empty(), "{:#?}", pages.diagnostics);
    assert!(pages.code.contains("m$justify("), "{}", pages.code);
    assert!(!pages.code.contains("Spacer("), "{}", pages.code);
    let actions = compiled("RowActions.bloom");
    assert!(actions.diagnostics.is_empty(), "{:#?}", actions.diagnostics);
    assert!(actions.code.contains("Menu("), "{}", actions.code);
    assert!(actions.code.contains("m$help("), "{}", actions.code);
    assert!(actions.code.contains("m$menuWidth("), "{}", actions.code);
}

#[test]
fn a_generic_view_whose_parameter_conforms_to_a_protocol_is_not_drawn_yet() {
    let source = "public protocol Named {\n  var name: String { get }\n}\n\npublic struct Names<Item: Named>: View {\n  let items: [Item]\n\n  public var body: some View {\n    VStack(alignment: .leading, spacing: .none) { Text(\"\\(items.count)\") }\n  }\n}\n";
    let root =
        bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("dom-data-table").join("constrained");
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(root.join("Sources/Names")).unwrap();
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Bench\",\n  platforms: [.web],\n  targets: [.module(\"Names\")]\n)\n",
    )
    .unwrap();
    let path = root.join("Sources/Names/Names.bloom");
    std::fs::write(&path, source).unwrap();
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    let out = compile(source, &path.to_string_lossy(), &options);
    assert!(out.diagnostics.iter().any(|d| d.code == "B0960"), "{:#?}", out.diagnostics);
}
