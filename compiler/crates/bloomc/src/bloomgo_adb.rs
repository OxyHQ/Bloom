//! `a` in `bloom run go`: opens the session's link in BloomGO on an Android device that is already
//! connected to `adb`. It never starts or creates an emulator, and never installs anything: the link
//! is a `bloomgo://` intent, so a device without BloomGO says so.

use std::path::PathBuf;
use std::process::Command;

/// A line of `adb devices -l`.
#[derive(Debug, PartialEq, Eq)]
pub struct AdbDevice {
    pub serial: String,
    /// `device` (ready), `offline`, `unauthorized`…
    pub state: String,
    pub model: Option<String>,
}

impl AdbDevice {
    fn ready(&self) -> bool {
        self.state == "device"
    }

    fn label(&self) -> String {
        match &self.model {
            Some(model) => format!("{model} ({})", self.serial),
            None => self.serial.clone(),
        }
    }
}

/// The devices `adb devices -l` lists.
pub fn parse_devices(listing: &str) -> Vec<AdbDevice> {
    listing
        .lines()
        .skip_while(|l| !l.starts_with("List of devices"))
        .skip(1)
        .filter_map(|line| {
            let mut words = line.split_whitespace();
            let serial = words.next()?.to_string();
            let state = words.next()?.to_string();
            let model = words.find_map(|w| w.strip_prefix("model:")).map(|m| m.replace('_', " "));
            Some(AdbDevice { serial, state, model })
        })
        .collect()
}

/// The device to open the link on: the one named by `wanted` (`$ANDROID_SERIAL`), else the only
/// one that is ready.
pub fn pick(devices: &[AdbDevice], wanted: Option<&str>) -> Result<String, String> {
    if let Some(serial) = wanted {
        return match devices.iter().find(|d| d.serial == serial) {
            Some(d) if d.ready() => Ok(d.serial.clone()),
            Some(d) => Err(format!("{serial} is {}: unlock it and accept the debugging prompt", d.state)),
            None => Err(format!("$ANDROID_SERIAL is {serial}, which `adb devices` does not list")),
        };
    }
    let ready: Vec<&AdbDevice> = devices.iter().filter(|d| d.ready()).collect();
    match ready.as_slice() {
        [one] => Ok(one.serial.clone()),
        [] => Err(
            "no Android device is connected to adb (BloomGO never starts an emulator): connect your phone \
                   with USB or `adb connect`, or scan the QR code"
                .into(),
        ),
        many => Err(format!(
            "{} devices are connected ({}): set $ANDROID_SERIAL to the one to use",
            many.len(),
            many.iter().map(|d| d.label()).collect::<Vec<_>>().join(", ")
        )),
    }
}

/// The arguments of the `adb` call that opens `link` on `serial`. The shell on the device reads the
/// link, so it travels in single quotes.
pub fn open_args(serial: &str, link: &str) -> Vec<String> {
    let quoted = format!("'{}'", link.replace('\'', "'\\''"));
    ["-s", serial, "shell", "am", "start", "-a", "android.intent.action.VIEW", "-d", &quoted]
        .map(String::from)
        .to_vec()
}

/// `adb reverse` for a server on the loopback, so the phone reaches it at its own `127.0.0.1`.
pub fn reverse_args(serial: &str, port: u16) -> Vec<String> {
    ["-s", serial, "reverse", &format!("tcp:{port}"), &format!("tcp:{port}")].map(String::from).to_vec()
}

/// What `am start` printed when nothing could open the link.
pub fn open_failure(output: &str) -> Option<&'static str> {
    if output.contains("unable to resolve Intent") || output.contains("No Activity found") {
        Some("BloomGO is not installed on the device (nothing opens bloomgo:// links)")
    } else if output.contains("Error") {
        Some("the device refused to open the link")
    } else {
        None
    }
}

/// `adb` from `$ANDROID_HOME`'s platform tools, else the one on `PATH`.
fn program() -> PathBuf {
    std::env::var_os("ANDROID_HOME")
        .or_else(|| std::env::var_os("ANDROID_SDK_ROOT"))
        .map(|sdk| PathBuf::from(sdk).join("platform-tools/adb"))
        .filter(|adb| adb.is_file())
        .unwrap_or_else(|| PathBuf::from("adb"))
}

fn run(args: &[String]) -> Result<String, String> {
    let out = Command::new(program()).args(args).output().map_err(|e| format!("adb: {e}"))?;
    let text = format!("{}{}", String::from_utf8_lossy(&out.stdout), String::from_utf8_lossy(&out.stderr));
    if out.status.success() {
        Ok(text)
    } else {
        Err(format!("`adb {}` failed: {}", args.join(" "), text.trim()))
    }
}

/// Opens `link` in BloomGO on the connected Android device, and says which one. `forward` is the
/// port of a server on the loopback, which is made reachable from the device first.
pub fn open(link: &str, forward: Option<u16>) -> Result<String, String> {
    let listing = run(&["devices".into(), "-l".into()])?;
    let devices = parse_devices(&listing);
    let serial = pick(&devices, std::env::var("ANDROID_SERIAL").ok().as_deref())?;
    if let Some(port) = forward {
        run(&reverse_args(&serial, port))?;
    }
    let output = run(&open_args(&serial, link))?;
    match open_failure(&output) {
        Some(why) => Err(why.into()),
        None => Ok(devices.iter().find(|d| d.serial == serial).map(AdbDevice::label).unwrap_or(serial)),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const LISTING: &str = "List of devices attached\n\
        adb-ABC123-xyz._adb-tls-connect._tcp device product:frankel model:Pixel_10_Pro device:frankel transport_id:1\n\
        emulator-5554          offline transport_id:2\n\
        R58M12345              unauthorized usb:1-1 transport_id:3\n\n";

    #[test]
    fn the_listing_is_read_with_models_and_states() {
        let devices = parse_devices(LISTING);
        assert_eq!(devices.len(), 3);
        assert_eq!(devices[0].serial, "adb-ABC123-xyz._adb-tls-connect._tcp");
        assert_eq!(devices[0].model.as_deref(), Some("Pixel 10 Pro"));
        assert!(devices[0].ready() && !devices[1].ready());
        assert_eq!(devices[2].state, "unauthorized");
    }

    #[test]
    fn an_empty_listing_has_no_devices() {
        assert!(parse_devices("List of devices attached\n\n").is_empty());
        assert!(parse_devices("").is_empty());
    }

    #[test]
    fn the_only_ready_device_is_picked_and_none_says_no_emulator_is_started() {
        let devices = parse_devices(LISTING);
        assert_eq!(pick(&devices, None).unwrap(), "adb-ABC123-xyz._adb-tls-connect._tcp");
        let none = pick(&parse_devices("List of devices attached\n\n"), None).unwrap_err();
        assert!(none.contains("no Android device") && none.contains("never starts an emulator"), "{none}");
    }

    #[test]
    fn several_ready_devices_need_a_serial_and_a_named_one_must_be_ready() {
        let two = parse_devices(
            "List of devices attached\nAAA device model:One\nBBB device model:Two_X\nCCC offline\n",
        );
        let many = pick(&two, None).unwrap_err();
        assert!(many.contains("2 devices") && many.contains("Two X (BBB)"), "{many}");
        assert_eq!(pick(&two, Some("BBB")).unwrap(), "BBB");
        assert!(pick(&two, Some("CCC")).unwrap_err().contains("offline"));
        assert!(pick(&two, Some("ZZZ")).unwrap_err().contains("does not list"));
    }

    #[test]
    fn the_link_reaches_the_device_shell_in_single_quotes() {
        let args = open_args("S1", "bloomgo://127.0.0.1:4040/abc#def");
        assert_eq!(
            args,
            [
                "-s",
                "S1",
                "shell",
                "am",
                "start",
                "-a",
                "android.intent.action.VIEW",
                "-d",
                "'bloomgo://127.0.0.1:4040/abc#def'"
            ]
        );
        assert!(open_args("S1", "a'b")[8].contains("'\\''"));
        assert_eq!(reverse_args("S1", 4040), ["-s", "S1", "reverse", "tcp:4040", "tcp:4040"]);
    }

    #[test]
    fn an_unresolved_intent_says_the_app_is_not_installed() {
        let out = "Starting: Intent { act=android.intent.action.VIEW dat=bloomgo://... }\nError: Activity not started, unable to resolve Intent { ... }";
        assert!(open_failure(out).unwrap().contains("not installed"));
        assert!(open_failure("Starting: Intent { act=android.intent.action.VIEW }\n").is_none());
    }
}
