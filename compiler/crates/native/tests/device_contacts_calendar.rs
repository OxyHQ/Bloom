//! `DeviceContacts.search` and `DeviceCalendar.events` (the address book and the calendars, read after the person allows it): an
//! Android app that uses one declares its permission (`READ_CONTACTS`, `READ_CALENDAR`) and links its externs and the activity's
//! permission request, and only then; an iOS app that uses one says why in its Info.plist (`NSContactsUsageDescription`,
//! `NSCalendarsFullAccessUsageDescription`). Neither is ever declared by an app that does not read them, and neither module asks
//! for the call log or SMS (Play restricts those to an app that is the phone's or the messages' default handler).

use std::path::PathBuf;

const CONTACTS: &str = "public struct App: View {\n  @State private var names: [String] = []\n  public var body: some View {\n    Text(\"\\(names.count)\").task {\n      do {\n        let found = try await DeviceContacts.search(\"Ana\", limit: 5)\n        names = found.map { c in \"\\(c.name) \\(c.phoneNumbers.count) \\(c.emails.count)\" }\n      } catch let failure as DeviceContactsError {\n        if failure == .denied { await Permissions.openSettings() }\n      } catch {\n        names = []\n      }\n    }\n  }\n}\n";
const CALENDAR: &str = "public struct App: View {\n  @State private var titles: [String] = []\n  public var body: some View {\n    Text(\"\\(titles.count)\").task {\n      do {\n        let week = try await DeviceCalendar.events(from: Date.now, to: Date.now.adding(.days(7)), limit: 20)\n        titles = week.map { e in \"\\(e.title) \\(e.start.iso8601) \\(e.allDay) \\(e.location) \\(e.calendar)\" }\n      } catch let failure as DeviceCalendarError {\n        if failure == .unavailable { titles = [] }\n      } catch {\n        titles = []\n      }\n    }\n  }\n}\n";
const PLAIN: &str = "public struct App: View {\n  public var body: some View {\n    Text(\"x\").task {\n      let answer = await Permissions.request(.camera)\n    }\n  }\n}\n";

struct Android {
    manifest: String,
    activity: String,
    files: Vec<String>,
    kotlin: String,
}

fn package(tag: &str, platform: &str, view: &str) -> PathBuf {
    let root: PathBuf =
        std::env::temp_dir().join(format!("bloom-native-device-data-{tag}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Gemies");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        format!(
            "let package = Package(\n  name: \"Gemies\",\n  platforms: [{platform}],\n  app: App(id: \"ai.gemies.app\"),\n  targets: [.app(\"Gemies\")]\n)\n"
        ),
    )
    .expect("manifest");
    std::fs::write(module.join("App.bloom"), view).expect("source");
    root
}

fn walk(dir: &std::path::Path, out: &mut Vec<PathBuf>) {
    if let Ok(entries) = std::fs::read_dir(dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_dir() { walk(&path, out) } else { out.push(path) }
        }
    }
}

fn android(tag: &str, view: &str, std: &[&str]) -> Android {
    let root = package(tag, ".android(26)", view);
    let program = bloom_native::load_with_std(&root, std).unwrap_or_else(|p| panic!("{}", p[0].message));
    let out = root.join("out");
    bloom_native::android::write_app_project(&out, &program, "ai.gemies.app", 26).expect("project");
    let (emitted, problems) = bloom_native::kotlin::emit_all(&program);
    assert!(problems.is_empty(), "{}", problems[0].render(None));
    let mut paths = Vec::new();
    walk(&out.join("app/src/main/kotlin"), &mut paths);
    let android = Android {
        manifest: std::fs::read_to_string(out.join("app/src/main/AndroidManifest.xml")).expect("manifest"),
        activity: std::fs::read_to_string(out.join("app/src/main/kotlin/ai/gemies/app/MainActivity.kt"))
            .expect("activity"),
        files: paths.iter().map(|p| p.to_string_lossy().into_owned()).collect(),
        kotlin: emitted.iter().map(|f| f.text.as_str()).collect::<Vec<_>>().join("\n"),
    };
    let _ = std::fs::remove_dir_all(&root);
    android
}

fn plist(tag: &str, view: &str, std: &[&str]) -> String {
    let root = package(tag, ".iOS(17)", view);
    let program = bloom_native::load_modules_for_target(&root, std, None, bloom_native::Target::SwiftUI)
        .unwrap_or_else(|p| panic!("{}", p[0].message));
    let (emitted, _) = bloom_native::swift::emit_all(&program);
    let app = root.join("app");
    bloom_native::swift::project::write_app_project(&app, &program, &emitted, "ai.gemies.app", 17)
        .expect("app");
    let text = std::fs::read_to_string(app.join("App/Info.plist")).expect("Info.plist");
    let _ = std::fs::remove_dir_all(&root);
    text
}

#[test]
fn an_android_app_that_reads_contacts_declares_read_contacts_and_links_its_externs() {
    let p = android("contacts", CONTACTS, &["DeviceContacts"]);
    assert_eq!(p.manifest.matches("android.permission.READ_CONTACTS").count(), 1, "{}", p.manifest);
    assert!(!p.manifest.contains("READ_CALENDAR"), "{}", p.manifest);
    assert!(p.activity.contains("so.oxy.bloom.std.BloomResults.register(this)"), "{}", p.activity);
    for file in ["std/DeviceContactsExterns.kt", "std/PermissionsExterns.kt"] {
        assert!(p.files.iter().any(|f| f.ends_with(file)), "{file} in {:?}", p.files);
    }
    assert!(p.kotlin.contains("contactsSearch("), "{}", p.kotlin);
}

#[test]
fn an_android_app_that_reads_calendars_declares_read_calendar_and_links_its_externs() {
    let p = android("calendar", CALENDAR, &["DeviceCalendar"]);
    assert_eq!(p.manifest.matches("android.permission.READ_CALENDAR").count(), 1, "{}", p.manifest);
    assert!(!p.manifest.contains("READ_CONTACTS"), "{}", p.manifest);
    assert!(p.activity.contains("so.oxy.bloom.std.BloomResults.register(this)"), "{}", p.activity);
    for file in ["std/DeviceCalendarExterns.kt", "std/PermissionsExterns.kt"] {
        assert!(p.files.iter().any(|f| f.ends_with(file)), "{file} in {:?}", p.files);
    }
    assert!(p.kotlin.contains("calendarEvents("), "{}", p.kotlin);
}

#[test]
fn an_android_app_that_reads_neither_declares_neither_nor_any_restricted_permission() {
    let p = android("plain", PLAIN, &["Permissions"]);
    for name in ["READ_CONTACTS", "READ_CALENDAR", "READ_CALL_LOG", "READ_SMS"] {
        assert!(!p.manifest.contains(name), "{name}\n{}", p.manifest);
    }
    assert!(
        !p.files.iter().any(|f| f.contains("DeviceContacts") || f.contains("DeviceCalendar")),
        "{:?}",
        p.files
    );
    for (tag, view, std) in [("c", CONTACTS, "DeviceContacts"), ("e", CALENDAR, "DeviceCalendar")] {
        let p = android(&format!("restricted-{tag}"), view, &[std]);
        for name in ["READ_CALL_LOG", "READ_SMS"] {
            assert!(!p.manifest.contains(name), "{name}\n{}", p.manifest);
        }
    }
}

#[test]
fn an_ios_app_that_reads_contacts_or_calendars_says_why() {
    let contacts = plist("ios-contacts", CONTACTS, &["DeviceContacts"]);
    assert!(contacts.contains("<key>NSContactsUsageDescription</key>"), "{contacts}");
    assert!(!contacts.contains("NSCalendars"), "{contacts}");
    let calendar = plist("ios-calendar", CALENDAR, &["DeviceCalendar"]);
    assert!(calendar.contains("<key>NSCalendarsFullAccessUsageDescription</key>"), "{calendar}");
    assert!(!calendar.contains("NSContactsUsageDescription"), "{calendar}");
    let plain = plist("ios-plain", PLAIN, &["Permissions"]);
    assert!(!plain.contains("NSContacts") && !plain.contains("NSCalendars"), "{plain}");
}
