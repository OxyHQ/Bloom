//! A `Layout` that reads its URL's params, hosts `Slot()` in a TS frame and, for some params, draws
//! a view whose body is `if let target = f(…) { Redirect(href: target) }` of a TS `Href | null`.
//! On the web that redirect is drawn only when there is a target.
//!
//! Found in Mention (#2334's `[username]/_layout.bloom`, browser gate run 47212720241): compiler
//! 1.22.0 emitted the `if let` as `true ? <Redirect href={…}/> : null`, so every federated profile
//! (`@user@host`, the branch that draws the redirect) redirected to `null` and never rendered; the
//! title stayed "Mention" and 8 profile tests timed out. Local profiles, which skip that branch,
//! rendered. #1593 made `if let` of a TS value test it for `null`; this pins the layout's shape.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use bloom_lang::{Options, Platform, compile};

const ROUTER: &str = "export type Href = string | { pathname: string; params?: Record<string, string> };
export declare function Redirect(props: { href: Href }): null;
export declare function Slot(): null;
export declare function useLocalSearchParams<T>(): Partial<T>;
";

const PROFILE: &str = "import type { Href } from '../lib/router';
export interface ProfileAccount { handle: string; profileData?: { movedTo?: { handle: string } } }
export declare function useProfileAccount(routed: string): ProfileAccount;
export declare function movedProfileHref(routed: string, current: string, move: { handle: string } | undefined): Href | null;
export declare function isFederated(routed: string): boolean;
export default function ProfileChromeFrame(props: { children?: unknown }): null;
";

const LAYOUT: &str = "import { default as ProfileChromeFrame } from \"@/components/profile\"
import { isFederated, movedProfileHref, useProfileAccount } from \"@/components/profile\"
import { Redirect, useLocalSearchParams, Slot } from \"@/lib/router\"

public struct UsernameLayout: Layout {
  let { username }: { username: String? } = useLocalSearchParams()

  var body: some View {
    if username == none || !username.hasPrefix(\"@\") {
      Text(\"Not found\")
    } else {
      if isFederated(username) { ProfileMoveRedirect(username: username) }
      ProfileChromeFrame() { Slot() }
    }
  }
}

private struct ProfileMoveRedirect: View {
  let username: String
  let account = useProfileAccount(username)

  var body: some View {
    if let target = movedProfileHref(username, account.handle, account.profileData?.movedTo) {
      Redirect(href: target)
    }
  }
}
";

fn package(name: &str) -> PathBuf {
    let root = Path::new(env!("CARGO_TARGET_TMPDIR")).join("layout-redirect-web").join(name);
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in [
        ("lib/router.ts", ROUTER),
        ("components/profile.ts", PROFILE),
        ("app/[username]/_layout.bloom", LAYOUT),
    ] {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    root
}

fn build(name: &str) -> String {
    let root = package(name);
    let options = Options {
        allow_ts_imports: true,
        root: Some(root.clone()),
        paths: BTreeMap::from([("@/*".to_string(), vec!["./*".to_string()])]),
        platform: Some(Platform::Web),
        ..Options::default()
    };
    let path = root.join("app/[username]/_layout.bloom");
    let out = compile(LAYOUT, &path.to_string_lossy(), &options);
    let rendered: Vec<&str> = out.diagnostics.iter().map(|d| d.rendered.as_str()).collect();
    assert!(out.diagnostics.is_empty(), "{}", rendered.join("\n"));
    out.code
}

#[test]
fn a_layouts_redirect_of_a_ts_href_or_null_is_drawn_only_with_a_target() {
    let code = build("react");
    // The layout is the route's default export, its params read in its body, the frame hosting
    // the router's `Slot`.
    assert!(code.contains("export default layout(function UsernameLayout("), "{code}");
    assert!(code.contains("useLocalSearchParams()"), "{code}");
    assert!(code.contains("$jsx(ProfileChromeFrame, { children: "), "{code}");
    // The redirect: tested for null, never drawn unconditionally.
    let call = code.find("movedProfileHref(").expect("the redirect's target");
    assert!(code[call..].contains(" != null) ? Embed($jsx(Redirect, { href: "), "{code}");
    assert!(!code.contains("(true) ?") && !code.contains("true ? Embed"), "{code}");
}
