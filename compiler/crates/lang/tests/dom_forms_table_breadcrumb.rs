//! `Field`, `Label`, `Picker`, `RadioGroup`, `Table`, `Breadcrumb` and `Fill` on the web: the DOM runtime draws them (`forms.ts`,
//! `table.ts`, `breadcrumb.ts`, `fill.ts`), so a web build lowers each to its runtime node, its own modifiers included, and refuses
//! none (B0960). A breadcrumb item's `.link` is its own (an anchor inside it), a list row's wraps it in one.

use std::path::PathBuf;

use bloom_lang::{Options, compile};

fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root =
        bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("dom_forms_table_breadcrumb").join(name);
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in files {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    root
}

const MANIFEST: &str = r#"let package = Package(
  name: "Bench",
  platforms: [.web],
  targets: [
    .module("Forms"),
  ]
)
"#;

fn build(name: &str, source: &str) -> bloom_lang::Output {
    let root = package(name, &[("Package.bloom", MANIFEST), ("Sources/Forms/Form.bloom", source)]);
    let path = root.join("Sources/Forms/Form.bloom");
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    compile(source, &path.to_string_lossy(), &options)
}

#[test]
fn a_form_draws_its_field_picker_and_radio_group() {
    let source = r#"public enum Method: String { case card, faircoin }

public struct Form: View {
  @State private var email = ""
  @State private var country: String? = none
  @State private var method: Method = .card
  @State private var open = false
  let problem: String?

  var body: some View {
    VStack {
      Field("Email", TextField($email, "Email")).description("For the receipt").error(problem).required()
      Field("Country", Picker($country, Option("es", "Spain"), Option("fr", "France").disabled()).placeholder("Choose").size(.sm).presented($open))
      Field("Pay with", RadioGroup($method, Option(Method.card, "Card").description("Visa, Mastercard"), Option(Method.faircoin, "FairCoin")).style(.card)).multiple()
      Label("Notes").size(.xs).required()
      ZStack { Fill { Text("behind") } }
    }
  }
}
"#;
    let out = build("form", source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    for node in [
        "Field(",
        "Picker(",
        "RadioGroup(",
        "Label(",
        "Fill(",
        "m$error(",
        "m$multiple(",
        "m$placeholder(",
        "m$presented(",
    ] {
        assert!(out.code.contains(node), "{node}: {}", out.code);
    }
}

#[test]
fn a_table_draws_its_columns_rows_and_sort() {
    let source = r#"public struct Row: Equatable { public let id: String; public let amount: String }

public struct Payments: View {
  let rows: [Row]
  @State private var ascending = false

  var body: some View {
    Table(
      TableHeader(
        TableColumn("Amount").width("120").align(.end).sort(ascending ? .ascending : .descending) { ascending = !ascending },
        TableColumn("Description").share(2).minWidth("160"),
        TableColumn("Status").width(.fit),
      ),
      TableBody {
        for row in rows {
          TableRow(TableCell(row.amount), TableCell(row.id), TableCell(Text("ok"))).selected(false).id(row.id)
        }
      }
      .emptyState("No payments"),
    )
    .size(.sm)
    .minWidth("640")
  }
}
"#;
    let out = build("table", source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    for node in [
        "Table(",
        "TableHeader(",
        "TableColumn(",
        "TableBody(",
        "TableRow(",
        "TableCell(",
        "m$sort(",
        "m$width(",
        "m$share(",
        "m$minWidth(",
    ] {
        assert!(out.code.contains(node), "{node}: {}", out.code);
    }
}

#[test]
fn a_breadcrumb_item_takes_its_link_and_a_list_row_is_wrapped_in_one() {
    let source = r#"public struct Trail: View {
  var body: some View {
    VStack {
      Breadcrumb(
        BreadcrumbItem("Payments").link("/payments").onPress { },
        BreadcrumbItem("pi_1").active(true),
      )
      .collapses()
      .separatorView(Text("/"))
      ListItem("A payment").link("/payments/pi_1")
    }
  }
}
"#;
    let out = build("breadcrumb", source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    for node in ["Breadcrumb(", "BreadcrumbItem(", "m$collapses(", "m$separatorView(", "m$link(ListItem("] {
        assert!(out.code.contains(node), "{node}: {}", out.code);
    }
    assert!(out.code.contains("m$link(BreadcrumbItem(") || out.code.contains("m$link(m$"), "{}", out.code);
}

#[test]
fn a_breadcrumb_item_takes_its_hover_menu_of_rows() {
    let source = r#"public struct Trail: View {
  var body: some View {
    Breadcrumb(
      BreadcrumbItem("Payments").link("/payments").hoverMenu {
        Item("Payouts").onPress { }
        Item("Balances").onPress { }
      },
      BreadcrumbItem("pi_1").active(true),
    )
  }
}
"#;
    let out = build("hover_menu", source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("m$hoverMenu("), "{}", out.code);
    eprintln!("{}", out.code);
}
