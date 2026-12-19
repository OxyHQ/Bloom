//! `ActivityHeatmap(days)` on the Kotlin backend: the runtime's `ActivityHeatmap` (`ActivityHeatmap.kt`), as the DOM's
//! `activity-heatmap.ts` draws it: the app's days as the runtime's, its length, end, first weekday, cell and gap, its thresholds and
//! colours, its words and what pressing a day does. Before, Compose had no `ActivityHeatmap` and an app that drew one (Gemies' agent
//! page) stopped at "the `ActivityHeatmap` node is not supported by this backend yet".

#[test]
fn an_activity_heatmap_is_the_runtimes_with_its_options() {
    let root = std::env::temp_dir().join(format!("bloom-native-heatmap-{}", std::process::id()));
    let module = root.join("Sources/Heat");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Heat\",\n  platforms: [.android(26)],\n  targets: [.module(\"Heat\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Heat.bloom"),
        "public struct ActivityDay {\n  public let date: String\n  public let count: Int\n}\n\n\
         public struct Heat: View {\n  let activity: [ActivityDay]\n  @State var picked: String = \"\"\n\
         \x20 let scale: [Color] = [.info, .warning, .error]\n\
         \x20 var body: some View {\n    VStack {\n\
         \x20     ActivityHeatmap(activity).days(119).endDate(\"2026-12-06\").cellSize(\"11\").spacing(\"3\").weekStart(1)\n\
         \x20       .levels([2, 5]).colorScale(scale).emptyTint(.muted)\n\
         \x20       .labels({ months: [\"Ene\"], weekdays: [\"D\"] })\n\
         \x20       .onPressDay { day in picked = day.date }\n\
         \x20     ActivityHeatmap(activity)\n\
         \x20     ActivityHeatmap(activity.map { ActivityHeatmapDay(date: $0.date, count: $0.count) }).onPressDay { day in picked = \"\\(day.count)\" }\n    }\n  }\n}\n",
    )
    .expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    let heat = text.lines().filter(|l| l.contains("ActivityHeatmap")).collect::<Vec<_>>().join("\n");
    assert!(
        heat.contains("data = activity.map { so.oxy.bloom.ui.HeatmapDay(date = it.date, count = it.count) }"),
        "{heat}"
    );
    assert!(text.contains("days = 119L"), "{text}");
    assert!(text.contains("endDate = \"2026-12-06\""), "{text}");
    assert!(text.contains("cellSize = androidx.compose.ui.unit.Dp(11.0f)"), "{text}");
    assert!(text.contains("spacing = androidx.compose.ui.unit.Dp(3.0f)"), "{text}");
    assert!(text.contains("levels = listOf<Number>(2L, 5L)"), "{text}");
    assert!(text.contains("colorScale = scale"), "{text}");
    assert!(text.contains("emptyTint = Colors.muted"), "{text}");
    assert!(
        text.contains("labels = ActivityHeatmapLabels(months = listOf(\"Ene\"), weekdays = listOf(\"D\"))"),
        "{text}"
    );
    // The day pressed is the standard library's `ActivityHeatmapDay`, made from the runtime's. The closure is bound to a typed value
    // before it is called: an untyped `({ day -> … }).invoke(…)` has no type for `day`, and kotlinc refuses it (examples/Demo's
    // NotificationActivity is compiled by compile-apps.sh).
    assert!(
        text.contains(
            "onPressDay = { d__: so.oxy.bloom.ui.HeatmapDay -> val pressed__: (so.oxy.bloom.std.ActivityHeatmapDay) -> Unit = { day -> "
        ) && text.contains("pressed__(so.oxy.bloom.std.ActivityHeatmapDay(date = d__.date, count = d__.count))"),
        "{text}"
    );
    assert!(text.contains("weekStart = 1L"), "{text}");
}
