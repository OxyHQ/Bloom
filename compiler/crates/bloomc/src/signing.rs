//! Signing an Android release: the upload key (`$BLOOM_ANDROID_KEYSTORE`, else one per app under
//! `~/.bloom/keystores/`, created on first use) and the store release (`bloom build android
//! --store`: the app bundle and one APK per ABI, checked against `$BLOOM_ANDROID_CERT_SHA256`).

use std::path::{Path, PathBuf};
use std::process::Command;

use crate::platform::{application_id, shown_rel};
use crate::project::Package;

fn keystores() -> PathBuf {
    std::env::var_os("BLOOM_KEYSTORES").map(PathBuf::from).unwrap_or_else(|| {
        PathBuf::from(std::env::var_os("HOME").unwrap_or_default()).join(".bloom/keystores")
    })
}

fn keytool(store: &Path, alias: &str, password: &str, dname: &str) -> Result<(), String> {
    std::fs::create_dir_all(store.parent().unwrap_or(Path::new("."))).map_err(|e| e.to_string())?;
    let status = Command::new("keytool")
        .args(["-genkeypair", "-noprompt", "-keystore"])
        .arg(store)
        .args([
            "-storetype",
            "PKCS12",
            "-alias",
            alias,
            "-keyalg",
            "RSA",
            "-keysize",
            "2048",
            "-validity",
            "10000",
        ])
        .env("BLOOM_KEYTOOL_SECRET", password)
        .args([
            "-storepass:env",
            "BLOOM_KEYTOOL_SECRET",
            "-keypass:env",
            "BLOOM_KEYTOOL_SECRET",
            "-dname",
            dname,
        ])
        .status()
        .map_err(|e| format!("keytool: {e}"))?;
    if status.success() { Ok(()) } else { Err(format!("keytool failed ({status})")) }
}

pub(crate) struct ReleaseKey {
    pub store: PathBuf,
    pub alias: String,
    pub password_file: Option<PathBuf>,
}

// Serialize provisioning across simultaneous builds. If keytool fails, the same protected
// password can be reused on the next attempt without ever replacing an existing signing key.
fn provision_key(store: &Path, alias: &str, dname: &str) -> Result<Option<PathBuf>, String> {
    use std::io::Write as _;
    let dir = store.parent().ok_or("the keystore needs a directory")?;
    std::fs::create_dir_all(dir).map_err(|e| format!("{}: {e}", dir.display()))?;
    let secret = store.with_extension("password");
    let lock = std::fs::OpenOptions::new()
        .read(true)
        .write(true)
        .create(true)
        .truncate(false)
        .open(store.with_extension("lock"))
        .map_err(|e| format!("keystore lock: {e}"))?;
    lock.lock().map_err(|e| format!("keystore lock: {e}"))?;
    if !store.exists() {
        let password = if secret.is_file() {
            std::fs::read_to_string(&secret).map_err(|e| format!("{}: {e}", secret.display()))?
        } else {
            let mut bytes = [0u8; 24];
            getrandom::fill(&mut bytes).map_err(|e| format!("cannot generate a keystore password: {e}"))?;
            let password: String = bytes.iter().map(|b| format!("{b:02x}")).collect();
            let mut options = std::fs::OpenOptions::new();
            options.write(true).create_new(true);
            #[cfg(unix)]
            {
                use std::os::unix::fs::OpenOptionsExt;
                options.mode(0o600);
            }
            options
                .open(&secret)
                .and_then(|mut f| f.write_all(password.as_bytes()))
                .map_err(|e| format!("{}: {e}", secret.display()))?;
            password
        };
        keytool(store, alias, password.trim(), dname)?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            std::fs::set_permissions(store, std::fs::Permissions::from_mode(0o600))
                .map_err(|e| format!("{}: {e}", store.display()))?;
        }
    }
    if !secret.exists() {
        return Ok(None);
    }
    std::fs::canonicalize(&secret).map(Some).map_err(|e| format!("{}: {e}", secret.display()))
}

pub(crate) fn release_key(package: &Package) -> Result<ReleaseKey, String> {
    if let Some(store) = std::env::var_os("BLOOM_ANDROID_KEYSTORE") {
        std::env::var("BLOOM_ANDROID_KEYSTORE_PASSWORD")
            .map_err(|_| "BLOOM_ANDROID_KEYSTORE needs BLOOM_ANDROID_KEYSTORE_PASSWORD")?;
        let store = std::fs::canonicalize(&store).map_err(|e| format!("BLOOM_ANDROID_KEYSTORE: {e}"))?;
        return Ok(ReleaseKey {
            store,
            password_file: None,
            alias: std::env::var("BLOOM_ANDROID_KEY_ALIAS").unwrap_or_else(|_| "upload".into()),
        });
    }
    let dir = keystores();
    let id = application_id(package);
    let store = dir.join(format!("{id}.keystore"));
    let created = !store.exists();
    let secret = provision_key(
        &store,
        "upload",
        &format!(
            "CN={},O=Bloom",
            package.manifest.app.display_name.as_deref().unwrap_or(&package.manifest.name)
        ),
    )?
    .ok_or_else(|| format!("{}: the release key's password is missing", store.display()))?;
    if created {
        println!("bloom: created the release key {} (keep it: updates are signed with it)", store.display());
    }
    // A relative BLOOM_KEYSTORES resolves against the CLI's working directory.
    // Gradle runs inside the generated project, so it needs the absolute paths.
    Ok(ReleaseKey {
        store: std::fs::canonicalize(&store).map_err(|e| format!("{}: {e}", store.display()))?,
        password_file: Some(secret),
        alias: "upload".into(),
    })
}

/// The ABIs a store release carries unless `$BLOOM_ANDROID_ABIS` names others: all four of Android's.
const STORE_ABIS: &str = "armeabi-v7a,arm64-v8a,x86,x86_64";

/// The ABI every other build carries when neither `$BLOOM_ANDROID_ABIS` nor a device names one: every phone's since 2019
/// (Google Play has asked for it since then).
const TRY_ABI: &str = "arm64-v8a";

/// `configured` (`$BLOOM_ANDROID_ABIS`, comma-separated) as a list, each one of Android's four, once.
fn parse_abis(configured: &str) -> Result<Vec<String>, String> {
    let mut abis: Vec<String> = Vec::new();
    for abi in configured.split(',').map(str::trim) {
        if !STORE_ABIS.split(',').any(|known| known == abi) {
            return Err(format!("unknown Android ABI `{abi}`; choose from {STORE_ABIS}"));
        }
        if !abis.iter().any(|seen| seen == abi) {
            abis.push(abi.to_string());
        }
    }
    Ok(abis)
}

/// The ABIs a build that is not a store release carries (`bloom build android`, `--release`, `bloom run android`, `bloom dev
/// android`): `configured` (`$BLOOM_ANDROID_ABIS`) when set; else, for a build installed on a device, the first of the device's
/// own (`ro.product.cpu.abilist`, its preferred first) that Android apps are built for; else [TRY_ABI]. Every ABI's native
/// libraries are in an APK built for all of them, and a live audio room's WebRTC is 7 to 17 MB of them in each (Mention's APK
/// was 67 MB with all four, 27 MB with one).
pub(crate) fn build_abis(configured: Option<&str>, device: Option<&str>) -> Result<String, String> {
    if let Some(configured) = configured.filter(|c| !c.trim().is_empty()) {
        return Ok(parse_abis(configured)?.join(","));
    }
    let listed = device.into_iter().flat_map(|list| list.split(',')).map(str::trim);
    let own = listed.into_iter().find(|abi| STORE_ABIS.split(',').any(|known| known == *abi));
    Ok(own.unwrap_or(TRY_ABI).to_string())
}

pub(crate) fn store_release(
    package: &Package,
    android: &Path,
    mut build: impl FnMut(&str, &str, &str) -> Result<(), String>,
) -> Result<PathBuf, String> {
    let configured = std::env::var("BLOOM_ANDROID_ABIS").unwrap_or_else(|_| STORE_ABIS.into());
    let abis = parse_abis(&configured)?;
    let abis: Vec<&str> = abis.iter().map(String::as_str).collect();
    let arch = abis.join(",");
    build("bundleRelease", &arch, "-PbloomAbiSplits=false")?;
    build("assembleRelease", &arch, "-PbloomAbiSplits=true")?;
    let dist = package.dot().join("dist/android");
    let expected = std::env::var("BLOOM_ANDROID_CERT_SHA256").ok();
    let (aab, apks) = publish_release(
        &android.join("app/build/outputs"),
        &dist,
        &package.manifest.name,
        &abis,
        expected.as_deref(),
        signing_certificate,
    )?;
    println!("bloom: store release in {} (the AAB and {} APKs)", shown_rel(package, &dist), apks.len());
    Ok(aab)
}

/// Copies Gradle's release outputs into `dist`: `<name>.aab` and `<name>-<abi>.apk` for each
/// of `abis`. Each is checked against the `expected` certificate first, so a release signed
/// with the wrong key fails with the last good release still in place; the APKs of ABIs no
/// longer built leave with it.
fn publish_release(
    outputs: &Path,
    dist: &Path,
    name: &str,
    abis: &[&str],
    expected: Option<&str>,
    certificate: impl Fn(&Path) -> Result<String, String>,
) -> Result<(PathBuf, Vec<PathBuf>), String> {
    let mut artifacts =
        vec![(outputs.join("bundle/release/app-release.aab"), dist.join(format!("{name}.aab")))];
    for abi in abis {
        artifacts.push((
            outputs.join(format!("apk/release/app-{abi}-release.apk")),
            dist.join(format!("{name}-{abi}.apk")),
        ));
    }
    for (from, _) in &artifacts {
        if !from.is_file() {
            return Err(format!("{}: Gradle did not write it", from.display()));
        }
    }
    let mut signed_by = expected.map(hex_digest);
    for (from, _) in &artifacts {
        let found = certificate(from)?;
        if let Some(digest) = &signed_by {
            if found != *digest {
                let source = if expected.is_some() { "$BLOOM_ANDROID_CERT_SHA256" } else { "the bundle" };
                return Err(format!(
                    "{}: signing certificate does not match {source}; {} is left as it was",
                    from.display(),
                    dist.display()
                ));
            }
        } else {
            signed_by = Some(found);
        }
    }
    if signed_by.is_some() {
        println!("bloom: verified the signing certificate on every artifact");
    }
    std::fs::create_dir_all(dist).map_err(|e| e.to_string())?;
    for (from, to) in &artifacts {
        std::fs::copy(from, to).map_err(|e| format!("{}: {e}", from.display()))?;
    }
    // The dropped ABIs' APKs leave once the new release is complete.
    let kept: Vec<&PathBuf> = artifacts.iter().map(|(_, to)| to).collect();
    let prefix = format!("{name}-");
    for entry in std::fs::read_dir(dist).map_err(|e| e.to_string())?.flatten() {
        let path = entry.path();
        let file = entry.file_name().to_string_lossy().into_owned();
        if file.starts_with(&prefix) && file.ends_with(".apk") && !kept.contains(&&path) {
            std::fs::remove_file(&path).map_err(|e| format!("{}: {e}", path.display()))?;
        }
    }
    let mut copied = artifacts.into_iter().map(|(_, to)| to);
    let aab = copied.next().expect("the bundle is first");
    Ok((aab, copied.collect()))
}

/// A SHA-256 digest as lowercase hex, without separators (`AB:CD…` or `abcd…`).
fn hex_digest(text: &str) -> String {
    text.chars().filter(char::is_ascii_hexdigit).map(|c| c.to_ascii_lowercase()).collect()
}

/// The SHA-256 of the certificate `artifact` is signed with: `keytool` reads an app bundle's
/// JAR signature, `apksigner` an APK's (whose v2/v3 signature keytool cannot read).
fn signing_certificate(artifact: &Path) -> Result<String, String> {
    let path = artifact.to_string_lossy();
    let aab = artifact.extension().is_some_and(|e| e == "aab");
    let output = if aab {
        Command::new("keytool").args(["-printcert", "-jarfile", &path]).output()
    } else {
        Command::new(apksigner()).args(["verify", "--print-certs", &path]).output()
    }
    .map_err(|e| format!("reading the signature of {path}: {e}"))?;
    let text = String::from_utf8_lossy(&output.stdout);
    let digest = text.lines().find_map(|line| {
        let line = line.trim();
        if aab {
            line.strip_prefix("SHA256:")
        } else {
            line.split_once("certificate SHA-256 digest:").map(|(_, d)| d)
        }
    });
    match digest {
        Some(d) if output.status.success() => Ok(hex_digest(d)),
        _ => Err(format!("{path} is not signed (or its signature cannot be read)")),
    }
}

/// `apksigner` from the newest build tools of `$ANDROID_HOME`, else the one on `PATH`.
fn apksigner() -> PathBuf {
    let sdk = std::env::var_os("ANDROID_HOME").or_else(|| std::env::var_os("ANDROID_SDK_ROOT"));
    let newest = sdk.and_then(|sdk| {
        let mut tools: Vec<PathBuf> = std::fs::read_dir(PathBuf::from(sdk).join("build-tools"))
            .ok()?
            .filter_map(|e| e.ok().map(|e| e.path().join("apksigner")))
            .filter(|p| p.is_file())
            .collect();
        tools.sort();
        tools.pop()
    });
    newest.unwrap_or_else(|| PathBuf::from("apksigner"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_build_that_is_not_a_store_release_carries_one_abi() {
        // Nothing named: arm64-v8a.
        assert_eq!(build_abis(None, None).unwrap(), "arm64-v8a");
        assert_eq!(build_abis(Some(" "), None).unwrap(), "arm64-v8a");
        // For a device: its first ABI an app is built for (a Pixel lists only arm64-v8a; an x86_64 emulator also runs arm64 code).
        assert_eq!(build_abis(None, Some("arm64-v8a")).unwrap(), "arm64-v8a");
        assert_eq!(build_abis(None, Some("x86_64,arm64-v8a")).unwrap(), "x86_64");
        assert_eq!(build_abis(None, Some("arm64-v8a,armeabi-v7a,armeabi")).unwrap(), "arm64-v8a");
        assert_eq!(build_abis(None, Some("armeabi,mips")).unwrap(), "arm64-v8a");
        assert_eq!(build_abis(None, Some("")).unwrap(), "arm64-v8a");
        // `$BLOOM_ANDROID_ABIS` wins, each once, and only Android's four.
        assert_eq!(
            build_abis(Some("x86_64, arm64-v8a,x86_64"), Some("arm64-v8a")).unwrap(),
            "x86_64,arm64-v8a"
        );
        assert!(build_abis(Some("mips"), None).unwrap_err().contains("unknown Android ABI `mips`"));
    }

    #[test]
    fn a_certificate_digest_reads_with_or_without_separators() {
        assert_eq!(hex_digest("B8:AB:37:46"), "b8ab3746");
        assert_eq!(hex_digest(" b8ab3746 "), "b8ab3746");
    }

    /// A store release signed with the wrong key leaves the last good release in place, and
    /// a release with fewer ABIs takes the dropped ABIs' APKs with it.
    #[test]
    fn a_store_release_is_checked_before_it_replaces_the_last() {
        let root = std::env::temp_dir().join(format!("bloom-store-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let (outputs, dist) = (root.join("outputs"), root.join("dist"));
        let put = |path: PathBuf, text: &str| {
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(path, text).unwrap();
        };
        put(outputs.join("bundle/release/app-release.aab"), "new");
        put(outputs.join("apk/release/app-arm64-v8a-release.apk"), "new");
        put(dist.join("Shop.aab"), "good");
        put(dist.join("Shop-arm64-v8a.apk"), "good");
        put(dist.join("Shop-x86_64.apk"), "good");
        put(dist.join("Shop.apk"), "debug");
        let read = |p: &str| std::fs::read_to_string(dist.join(p)).ok();
        let certificate = |cert: &'static str| move |_: &Path| Ok::<_, String>(cert.to_string());

        let error =
            publish_release(&outputs, &dist, "Shop", &["arm64-v8a"], Some("AA:BB"), certificate("ccdd"))
                .unwrap_err();
        assert!(error.contains("signing certificate does not match $BLOOM_ANDROID_CERT_SHA256"));
        assert_eq!(read("Shop.aab").as_deref(), Some("good"));
        assert_eq!(read("Shop-arm64-v8a.apk").as_deref(), Some("good"));
        assert_eq!(read("Shop-x86_64.apk").as_deref(), Some("good"));

        let (aab, apks) =
            publish_release(&outputs, &dist, "Shop", &["arm64-v8a"], Some("AA:BB"), certificate("aabb"))
                .unwrap();
        assert_eq!((aab, apks), (dist.join("Shop.aab"), vec![dist.join("Shop-arm64-v8a.apk")]));
        assert_eq!(read("Shop.aab").as_deref(), Some("new"));
        assert_eq!(read("Shop-arm64-v8a.apk").as_deref(), Some("new"));
        assert_eq!(read("Shop-x86_64.apk"), None);
        assert_eq!(read("Shop.apk").as_deref(), Some("debug"));
        let _ = std::fs::remove_dir_all(&root);
    }
}
