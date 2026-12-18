//! `TableColumn(…).hiddenBelow(w)` on the Kotlin backend: the runtime's `TableColumn(hiddenBelow =)` (`Table.kt`), whose table drops
//! the column, and its cells, while its own measured width is under `w`, as the DOM's container query does.

#[test]
fn a_column_takes_the_width_it_drops_out_under() {
    let root = std::env::temp_dir().join(format!("bloom-native-table-hidden-{}", std::process::id()));
    let module = root.join("Sources/Files");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Files\",\n  platforms: [.android(26)],\n  targets: [.module(\"Files\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Files.bloom"),
        "public struct Files: View {\n  let below: Double\n  var body: some View {\n    Table(\n      TableHeader {\n        TableColumn(\"Name\").share(2)\n        TableColumn(\"Uploaded\").width(\"160\").hiddenBelow(\"480\")\n        TableColumn(\"Size\").width(\"96\").hiddenBelow(below)\n      },\n      TableBody {\n        TableRow {\n          TableCell(\"a.pdf\")\n          TableCell(\"Dec 18\")\n          TableCell(\"2 MB\")\n        }\n      },\n    )\n  }\n}\n",
    )
    .expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    let columns: Vec<&str> = text.lines().filter(|l| l.contains("TableColumn(")).collect();
    assert_eq!(columns.iter().filter(|l| l.contains("hiddenBelow = ")).count(), 2, "{text}");
    assert!(columns.iter().any(|l| l.contains("hiddenBelow = below")), "{text}");
}
