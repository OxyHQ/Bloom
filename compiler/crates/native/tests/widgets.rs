//! Home-screen widgets on Android (docs/home-screen-widgets.mdx): `bloom.json`'s `app.widgets` and the package's
//! `widgets/` module become Glance widgets. The widget module's views are emitted against the Glance subset of the
//! runtime, the declaration becomes the glue (groups, workers, widgets, receivers), the manifest's providers, their
//! `appwidget-provider` XML and the picker's strings; a view outside the subset, or a declaration without its view or
//! data function, is a diagnostic. `BLESS=1 cargo test -p bloom_native --test widgets` rewrites the goldens.

use std::path::{Path, PathBuf};

const MANIFEST: &str = r#"{
  "name": "Shop",
  "app": {
    "id": "so.example.shop",
    "platforms": { "android": 26 },
    "widgets": [
      { "name": "Deals", "view": "DealsWidget", "data": "dealsData", "label": "widgets.deals", "description": "widgets.dealsAbout", "cells": [4, 2], "maxResize": [320, 320] },
      { "name": "DealCard", "view": "DealCardWidget", "data": "dealsData", "label": "widgets.card", "refresh": 15, "rotate": 30, "colorPreset": "forest-fire", "dynamicColors": false },
    ],
  },
}
"#;

const APP: &str = "public struct Home: View {\n  var body: some View { Text(\"Shop\") }\n}\n";

const WIDGETS: &str = r#"public struct Deal: Codable, Equatable {
  public let title: String
  public let url: String
}

public struct DealsEntry: Codable, Equatable {
  public let deals: [Deal]
}

public func dealsData() async throws -> DealsEntry {
  DealsEntry(deals: [Deal(title: "Lamp", url: "https://shop.example/d/1")])
}

public struct DealsWidget: View {
  let entry: DealsEntry?
  let width: Double
  let height: Double

  var body: some View {
    let compact = width < 180
    VStack {
      Text(String(localized: "widgets.deals", defaultValue: "Deals")).font("16").weight(.medium).foreground(.primary)
      for deal in entry?.deals ?? [] {
        HStack {
          Image("brand").frame(width: .xl, height: .xl).foreground(.primary)
          Text(deal.title).font(compact ? "14" : "16").lines(1).grow()
        }.spacing(.sm).align(.center).frame(height: "48").link(deal.url).label(deal.title)
      }
    }.spacing(.xs).padding(.md).frame(width: .full, height: .full).background(.background)
  }
}

public struct DealCardWidget: View {
  let entry: DealsEntry?
  let tick: Int

  var body: some View {
    let deals = entry?.deals ?? []
    ZStack {
      if deals.isEmpty {
        Button("Open the shop").link("https://shop.example/")
      } else {
        Text(deals[tick % deals.count].title).font(.xl).weight(.bold).foreground(.primaryText)
      }
    }.alignment(.topLeading).padding(.lg).frame(width: .full, height: .full).background(.primarySubtle).corner(.lg)
  }
}
"#;

fn package(tag: &str, widgets: &str, manifest: &str) -> PathBuf {
    let root = std::env::temp_dir().join(format!("bloom-native-widgets-{tag}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in [
        ("bloom.json", manifest),
        ("app/index.bloom", APP),
        ("widgets/Deals.bloom", widgets),
        (
            "locales/en.json",
            r#"{ "widgets": { "deals": "Deals", "dealsAbout": "Today's deals", "card": "Deal of the day" } }"#,
        ),
        ("locales/es.json", r#"{ "widgets": { "deals": "Ofertas", "card": "Oferta del día" } }"#),
    ] {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    root
}

fn golden(name: &str, text: &str) {
    let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/widgets").join(name);
    if std::env::var_os("BLESS").is_some() {
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(&path, text).unwrap();
        return;
    }
    let want = std::fs::read_to_string(&path)
        .unwrap_or_else(|_| panic!("no golden {} (BLESS=1 to write it)", path.display()));
    assert_eq!(text, want, "{name} differs from its golden (BLESS=1 to accept)");
}

#[test]
fn widgets_become_glance_widgets_with_their_providers() {
    let root = package("project", WIDGETS, MANIFEST);
    let program = bloom_native::load_modules_for_target(
        &root,
        &["JSON"],
        Some(&["Shop".to_string()]),
        bloom_native::Target::KotlinCompose,
    )
    .unwrap_or_else(|p| panic!("{}", p.iter().map(|p| p.message.clone()).collect::<Vec<_>>().join("\n")));
    // The widget module is compiled though the app imports nothing of it.
    assert!(program.modules.iter().any(|m| m.name == "Widgets"));
    let files = bloom_native::emit(&program, bloom_native::Target::KotlinCompose)
        .unwrap_or_else(|p| panic!("{}", p[0].message));
    let view = files
        .iter()
        .find(|f| f.path.ends_with("bloom/shop/widgets/Deals.kt"))
        .expect("the widget module's Kotlin");
    golden("Deals.kt", &view.text);
    // A widget's views draw with Glance's applier: none names Compose UI's (`@UiComposable`), which every other view does.
    assert!(view.text.contains("@Composable\n") && !view.text.contains("UiComposable"), "{}", view.text);
    let out = root.join("out");
    bloom_native::android::write_app_project(&out, &program, "so.example.shop", 26).expect("project");
    let read = |path: &str| std::fs::read_to_string(out.join(path)).unwrap_or_else(|e| panic!("{path}: {e}"));
    golden("BloomAppWidgets.kt", &read("app/src/main/kotlin/so/example/shop/widgets/BloomAppWidgets.kt"));
    golden("bloom_widget_deals.xml", &read("app/src/main/res/xml/bloom_widget_deals.xml"));
    golden("bloom_widget_deal_card.xml", &read("app/src/main/res/xml/bloom_widget_deal_card.xml"));
    golden("values-bloom_widgets.xml", &read("app/src/main/res/values/bloom_widgets.xml"));
    golden("values-es-bloom_widgets.xml", &read("app/src/main/res/values-es/bloom_widgets.xml"));
    let manifest = read("app/src/main/AndroidManifest.xml");
    for receiver in
        ["so.example.shop.widgets.DealsWidgetReceiver", "so.example.shop.widgets.DealCardWidgetReceiver"]
    {
        assert!(manifest.contains(&format!("<receiver android:name=\"{receiver}\" android:enabled=\"@bool/glance_appwidget_available\" android:exported=\"false\"")), "{manifest}");
    }
    let gradle = read("app/build.gradle.kts");
    assert!(
        gradle.contains("androidx.glance:glance-appwidget:")
            && gradle.contains("androidx.work:work-runtime:"),
        "{gradle}"
    );
    // The runtime's widget subset is written with them.
    assert!(out.join("app/src/main/kotlin/so/oxy/bloom/widget/WidgetViews.kt").is_file());
    assert!(out.join("app/src/main/kotlin/so/oxy/bloom/widget/Widgets.kt").is_file());
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn an_app_without_widgets_writes_none() {
    // Without `widgets` the folder is an ordinary module, and nothing of Glance is written.
    let plain = r#"{ "name": "Shop", "app": { "id": "so.example.shop", "platforms": { "android": 26 } } }"#;
    let root = package("none", WIDGETS, plain);
    let program = bloom_native::load_modules_for_target(
        &root,
        &["JSON"],
        Some(&["Shop".to_string()]),
        bloom_native::Target::KotlinCompose,
    )
    .unwrap_or_else(|p| panic!("{}", p[0].message));
    let out = root.join("out");
    bloom_native::android::write_app_project(&out, &program, "so.example.shop", 26).expect("project");
    let manifest = std::fs::read_to_string(out.join("app/src/main/AndroidManifest.xml")).unwrap();
    assert!(!manifest.contains("<receiver"), "{manifest}");
    assert!(!out.join("app/src/main/kotlin/so/oxy/bloom/widget").exists());
    assert!(!std::fs::read_to_string(out.join("app/build.gradle.kts")).unwrap().contains("glance"));
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn a_widget_outside_the_subset_or_without_its_data_is_a_diagnostic() {
    let bad = WIDGETS
        .replace(
            "public func dealsData() async throws -> DealsEntry {",
            "public func otherData() async throws -> DealsEntry {",
        )
        .replace("          Image(\"brand\")", "          Spacer()\n          Image(\"brand\")");
    let root = package("bad", &bad, MANIFEST);
    let problems = match bloom_native::load_modules_for_target(
        &root,
        &["JSON"],
        Some(&["Shop".to_string()]),
        bloom_native::Target::KotlinCompose,
    ) {
        Ok(_) => panic!("a widget outside the subset compiled"),
        Err(problems) => problems.into_iter().map(|p| p.message).collect::<Vec<_>>().join("\n"),
    };
    assert!(
        problems.contains("B0860") && problems.contains("`Spacer` is not drawn on a home-screen widget"),
        "{problems}"
    );
    assert!(
        problems.contains("B0863: the widget `Deals` reads `dealsData`, which `widgets/` does not declare"),
        "{problems}"
    );
    let _ = std::fs::remove_dir_all(&root);
}

/// A rotation (`rotate:`) costs nothing while nobody sees it: with the screen off a step neither steps nor draws and parks a period away,
/// and the step appends its successor instead of replacing the chain (which cancelled the running step itself). Mention's following
/// widget cancelled and re-queued its step every 30 s, the screen off, and kept a Glance session alive with it.
#[test]
fn a_rotation_parks_with_the_screen_off_and_never_cancels_itself() {
    let path = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../../runtime/android/so/oxy/bloom/widget/Widgets.kt");
    let runtime = std::fs::read_to_string(&path).expect("Widgets.kt");
    let step = runtime.split("abstract class BloomWidgetAdvanceWorker").nth(1).expect("the advance worker");
    let step = step.split("\n}\n").next().unwrap();
    let parked = step.find("isInteractive != true").expect("the step asks whether the screen is on");
    let parks =
        step.find("delaySeconds = PARKED_ROTATION_SECONDS").expect("a step with the screen off parks");
    let draws = step.find("group.redraw(context)").expect("a step draws");
    assert!(parked < parks && parks < draws, "the screen off returns before the step draws:\n{step}");
    assert!(
        runtime.contains("PeriodicWorkRequest.MIN_PERIODIC_INTERVAL_MILLIS"),
        "a parked rotation waits WorkManager's least period"
    );
    assert!(
        runtime.contains("if (next) ExistingWorkPolicy.APPEND_OR_REPLACE else ExistingWorkPolicy.KEEP"),
        "the step appends its successor; every other caller keeps the chain"
    );
    assert!(!runtime.contains("ExistingWorkPolicy.REPLACE else"), "the step replaces (cancels) itself again");
}

#[test]
fn a_migrated_widget_uses_the_published_receiver_in_the_manifest_and_refresh_group() {
    let custom = MANIFEST.replace(
        r#""name": "Deals""#,
        r#""name": "Deals", "androidReceiver": "org.old.when.saved.DealsProvider""#,
    );
    let root = package("preserve-receiver", WIDGETS, &custom);
    let mut program = bloom_native::load_modules_for_target(
        &root,
        &["JSON"],
        Some(&["Shop".to_string()]),
        bloom_native::Target::KotlinCompose,
    )
    .unwrap_or_else(|p| panic!("{}", p[0].message));
    let out = root.join("out");
    let widgets = out.join("app/src/main/kotlin/so/example/shop/widgets");
    bloom_native::android::write_app_project(&out, &program, "so.example.shop", 26).expect("project");
    let manifest = std::fs::read_to_string(out.join("app/src/main/AndroidManifest.xml")).unwrap();
    assert_eq!(manifest.matches("<receiver ").count(), 2);
    assert!(manifest.contains(r#"<receiver android:name="org.old.when.saved.DealsProvider" android:enabled="@bool/glance_appwidget_available" android:exported="false""#), "{manifest}");
    assert!(manifest.contains("so.example.shop.widgets.DealCardWidgetReceiver"));
    assert!(!manifest.contains("so.example.shop.widgets.DealsWidgetReceiver"));
    let glue = std::fs::read_to_string(widgets.join("BloomAppWidgets.kt")).unwrap();
    assert!(glue.contains("org.old.`when`.saved.DealsProvider::class.java"), "{glue}");
    assert!(glue.contains("DealCardWidgetReceiver::class.java"), "{glue}");
    assert!(!glue.contains("class DealsWidgetReceiver"), "{glue}");
    let file = widgets.join("BloomReceiverDeals.kt");
    let receiver = std::fs::read_to_string(&file).unwrap();
    assert!(receiver.contains("package org.old.`when`.saved"), "{receiver}");
    assert!(receiver.contains("class DealsProvider : "), "{receiver}");
    assert!(receiver.contains("get() = so.example.shop.widgets.DealsWidget()"), "{receiver}");
    assert!(receiver.contains("get() = so.example.shop.widgets.DealsDataGroup"), "{receiver}");

    // A rebuild must remove the old class when migrating back to default generation.
    program.app.widgets[0].android_receiver = None;
    bloom_native::android::write_app_project(&out, &program, "so.example.shop", 26).expect("rebuild");
    assert!(!file.exists());
    let rebuilt = std::fs::read_to_string(widgets.join("BloomAppWidgets.kt")).unwrap();
    golden("BloomAppWidgets.kt", &rebuilt);

    // Explicitly choosing another widget's default receiver is a collision too.
    program.app.widgets[0].android_receiver = Some("so.example.shop.widgets.DealCardWidgetReceiver".into());
    let error = bloom_native::android::write_app_project(&out, &program, "so.example.shop", 26).unwrap_err();
    assert!(error.contains("two widgets use Android receiver"), "{error}");
    let _ = std::fs::remove_dir_all(&root);
}
