//! The terminal of `bloom run go`, the way `expo start` is Expo Go's: a banner with the QR code and
//! the link, a status line that says which phones are connected, one log line per rebuild, and, on a
//! terminal, a menu of keys (`a` open on Android, `r` reload, `c` clear, `?` help, `q` quit).
//!
//! Everything that decides what is shown is a pure function or a small state machine over values
//! ([`banner`], [`log_line`], [`status_line`], [`Keys`]), so the tests check the exact text; the
//! only effects are [`Console`] (it writes to what it is given), [`RawMode`] (`stty`) and the
//! thread that reads the keys. Colour is ANSI and only where [`wants_color`] says the terminal has
//! it; on a pipe, in CI or with `--no-interactive` the same information comes as plain lines.

use std::io::{IsTerminal, Read, Write};
use std::sync::mpsc::Sender;
use std::time::Duration;

use crate::qr;

/// The keys of the menu, with what each does, in the order they are shown.
pub const MENU: [(char, &str); 5] = [
    ('a', "open on Android (a device connected to adb)"),
    ('r', "reload the app"),
    ('c', "clear the log"),
    ('?', "show all commands"),
    ('q', "quit (Ctrl-C too)"),
];

/// How the session talks to the person.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Mode {
    /// A terminal that reads keys: the menu, a status line that stays at the bottom.
    Interactive,
    /// Lines only: what a pipe, CI or `--no-interactive` gets.
    Plain,
}

/// ANSI colour, or none.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub struct Style {
    pub color: bool,
}

impl Style {
    fn paint(self, code: &str, text: &str) -> String {
        if self.color { format!("\x1b[{code}m{text}\x1b[0m") } else { text.to_string() }
    }
    pub fn bold(self, text: &str) -> String {
        self.paint("1", text)
    }
    pub fn dim(self, text: &str) -> String {
        self.paint("2", text)
    }
    pub fn red(self, text: &str) -> String {
        self.paint("31", text)
    }
    pub fn green(self, text: &str) -> String {
        self.paint("32", text)
    }
    pub fn yellow(self, text: &str) -> String {
        self.paint("33", text)
    }
    pub fn cyan(self, text: &str) -> String {
        self.paint("36", text)
    }
}

/// Colour only on a terminal that has it: not when `NO_COLOR` is set to something (no-color.org),
/// nor for `TERM=dumb`, nor when the output is not a terminal.
pub fn wants_color(stdout_is_terminal: bool, no_color: Option<&str>, term: Option<&str>) -> bool {
    stdout_is_terminal && no_color.is_none_or(str::is_empty) && term != Some("dumb")
}

/// Keys only when both ends are a terminal, it is not CI and the person did not turn them off.
pub fn wants_keys(
    no_interactive: bool,
    stdin_is_terminal: bool,
    stdout_is_terminal: bool,
    ci: Option<&str>,
) -> bool {
    !no_interactive && stdin_is_terminal && stdout_is_terminal && ci.is_none_or(str::is_empty)
}

/// What the terminal this process runs in is.
pub struct Terminal {
    pub mode: Mode,
    pub style: Style,
    /// The width in columns, when the terminal says.
    pub columns: Option<usize>,
}

impl Terminal {
    pub fn detect(no_interactive: bool) -> Terminal {
        let (stdin, stdout) = (std::io::stdin().is_terminal(), std::io::stdout().is_terminal());
        let env = |name: &str| std::env::var(name).ok();
        let color = wants_color(stdout, env("NO_COLOR").as_deref(), env("TERM").as_deref());
        let keys = wants_keys(no_interactive, stdin, stdout, env("CI").as_deref());
        let columns = if stdin && stdout {
            stty(&["size"]).ok().and_then(|s| parse_columns(&s))
        } else {
            env("COLUMNS").and_then(|c| c.trim().parse().ok())
        };
        Terminal { mode: if keys { Mode::Interactive } else { Mode::Plain }, style: Style { color }, columns }
    }
}

/// The columns of `stty size`'s "rows cols".
fn parse_columns(size: &str) -> Option<usize> {
    size.split_whitespace().nth(1)?.parse().ok().filter(|&c| c > 0)
}

/// A phone that is polling the server, as it named itself.
#[derive(Clone, PartialEq, Eq, Debug, PartialOrd, Ord)]
pub struct Device {
    pub name: String,
    /// `android` or `ios`, or empty when the app did not say.
    pub platform: String,
}

impl std::fmt::Display for Device {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        if self.platform.is_empty() {
            write!(f, "{}", self.name)
        } else {
            write!(f, "{} ({})", self.name, self.platform)
        }
    }
}

/// What the banner says about the session.
pub struct Header {
    pub runtime: i64,
    pub project: String,
    pub version: String,
    pub platform: String,
    pub link: String,
    /// `host:port` the server listens on and the link names.
    pub address: String,
    /// Whether the server listens on the network (`--lan`), or only on the loopback.
    pub lan: bool,
    pub port: u16,
    /// The QR code as text, or why there is none.
    pub qr: Result<String, String>,
}

/// The QR code of `link` for a terminal of `columns` columns (when it is known).
pub fn qr_block(link: &str, style: Style, columns: Option<usize>) -> Result<String, String> {
    let code = qr::encode(link.as_bytes())?;
    match columns {
        Some(c) if c < qr::columns(&code) => {
            Err(format!("the terminal is {c} columns wide and the code needs {}", qr::columns(&code)))
        }
        _ => Ok(qr::render(&code, style.color)),
    }
}

fn press(style: Style, key: char, what: &str) -> String {
    format!("{} Press {} │ {what}\n", style.dim("›"), style.bold(&key.to_string()))
}

/// The banner: the name and runtime, the project, the QR code, the link, the address, and the keys
/// when the terminal has them (`keys`).
pub fn banner(style: Style, header: &Header, keys: bool) -> String {
    let arrow = style.dim("›");
    let mut out =
        format!("{} {}\n", style.bold("BloomGO"), style.dim(&format!("runtime {}", header.runtime)));
    out.push_str(&format!("{} {} for {}\n\n", header.project, header.version, header.platform));
    match &header.qr {
        Ok(code) => {
            out.push_str(code);
            out.push('\n');
            out.push_str(&format!("{arrow} Scan the QR code with BloomGO, or paste this link into it:\n"));
        }
        Err(why) => out.push_str(&format!("{arrow} No QR code ({why}); paste this link into BloomGO:\n")),
    }
    out.push_str(&format!("  {}\n", style.cyan(&header.link)));
    if header.lan {
        out.push_str(&format!("{arrow} Serving on {} (your network)\n", header.address));
    } else {
        out.push_str(&format!("{arrow} Serving on {} (this computer only)\n", header.address));
        let forward = format!("adb reverse tcp:{0} tcp:{0}", header.port);
        if keys {
            out.push_str(&format!(
                "{arrow} A phone on USB reaches it through `{forward}`, which `a` runs; on the same Wi-Fi, run with --lan\n"
            ));
        } else {
            out.push_str(&format!(
                "{arrow} A phone on USB reaches it through `{forward}`; on the same Wi-Fi, run with --lan\n"
            ));
        }
    }
    if keys {
        out.push('\n');
        out.push_str(&menu(style));
    } else {
        out.push_str(&format!("{arrow} Watching for saves; Ctrl-C stops\n"));
    }
    out
}

/// The menu of keys, one line each.
pub fn menu(style: Style) -> String {
    MENU.iter().map(|(key, what)| press(style, *key, what)).collect()
}

/// What a log line is about.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Kind {
    Info,
    Success,
    Warning,
    Error,
}

/// A log line: a mark by kind, then the text; a text of several lines continues indented.
pub fn log_line(style: Style, kind: Kind, text: &str) -> String {
    let mark = match kind {
        Kind::Info => style.dim("›"),
        Kind::Success => style.green("›"),
        Kind::Warning => style.yellow("!"),
        Kind::Error => style.red("✖"),
    };
    let mut lines = text.lines();
    let mut out = format!("{mark} {}\n", lines.next().unwrap_or(""));
    for line in lines {
        out.push_str(&format!("  {line}\n"));
    }
    out
}

/// `412 ms`, `1.3 s`.
pub fn duration(d: Duration) -> String {
    let ms = d.as_millis();
    if ms < 1000 { format!("{ms} ms") } else { format!("{:.1} s", ms as f64 / 1000.0) }
}

/// `no device`, `1 device`, `3 devices`.
pub fn devices_count(n: usize) -> String {
    match n {
        0 => "no device".into(),
        1 => "1 device".into(),
        n => format!("{n} devices"),
    }
}

/// "Rebuilt in 412 ms · 1 device".
pub fn rebuilt(what: &str, took: Duration, devices: usize) -> String {
    format!("{what} in {} · {}", duration(took), devices_count(devices))
}

/// Who is connected, or that BloomGO is awaited.
pub fn status_text(devices: &[Device]) -> String {
    if devices.is_empty() {
        return "waiting for BloomGO to connect…".into();
    }
    let names: Vec<String> = devices.iter().map(Device::to_string).collect();
    format!("{}: {}", devices_count(devices.len()), names.join(", "))
}

/// The status line of a terminal: [`status_text`] with a mark that says whether anyone is there.
pub fn status_line(style: Style, devices: &[Device]) -> String {
    if devices.is_empty() {
        format!("{} {}", style.dim("◌"), style.dim(&status_text(devices)))
    } else {
        format!("{} {}", style.green("●"), status_text(devices))
    }
}

/// A command the person typed.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Command {
    OpenAndroid,
    Reload,
    Clear,
    Help,
    Quit,
}

/// Where the reader is inside an escape sequence (an arrow key sends `ESC [ A`).
#[derive(Default, Clone, Copy, PartialEq, Eq, Debug)]
enum KeyState {
    #[default]
    Ground,
    Escape,
    /// After `ESC [`: parameters until a byte `@` to `~`.
    Csi,
    /// After `ESC O`: one more byte.
    Ss3,
}

/// The keys as a state machine fed the bytes the terminal sends, in whatever pieces they come.
#[derive(Default, Debug)]
pub struct Keys {
    state: KeyState,
}

impl Keys {
    fn ground(byte: u8) -> Option<Command> {
        match byte {
            0x03 | 0x04 => Some(Command::Quit),
            b'a' | b'A' => Some(Command::OpenAndroid),
            b'r' | b'R' => Some(Command::Reload),
            b'c' | b'C' => Some(Command::Clear),
            b'?' => Some(Command::Help),
            b'q' | b'Q' => Some(Command::Quit),
            _ => None,
        }
    }

    pub fn feed(&mut self, bytes: &[u8]) -> Vec<Command> {
        let mut out = Vec::new();
        for &byte in bytes {
            self.state = match (self.state, byte) {
                (KeyState::Ground | KeyState::Escape, 0x1b) => KeyState::Escape,
                (KeyState::Ground, b) => {
                    out.extend(Self::ground(b));
                    KeyState::Ground
                }
                (KeyState::Escape, b'[') => KeyState::Csi,
                (KeyState::Escape, b'O') => KeyState::Ss3,
                // An Escape that began nothing: the byte is a key of its own.
                (KeyState::Escape, b) => {
                    out.extend(Self::ground(b));
                    KeyState::Ground
                }
                (KeyState::Csi, 0x40..=0x7e) | (KeyState::Ss3, _) => KeyState::Ground,
                (KeyState::Csi, _) => KeyState::Csi,
            };
        }
        out
    }
}

/// The erase of the line the cursor is on.
const ERASE_LINE: &str = "\r\x1b[2K";
/// The erase of the screen and its scrollback, the cursor at the top.
const CLEAR_SCREEN: &str = "\x1b[2J\x1b[3J\x1b[H";

/// Writes the session's output, keeping the status line (on a terminal) as the last line.
pub struct Console<W: Write> {
    out: W,
    style: Style,
    mode: Mode,
    /// The devices last shown, `None` before the first time.
    devices: Option<Vec<Device>>,
    status_drawn: bool,
}

impl<W: Write> Console<W> {
    pub fn new(out: W, style: Style, mode: Mode) -> Console<W> {
        Console { out, style, mode, devices: None, status_drawn: false }
    }

    fn erase_status(&mut self) {
        if self.status_drawn {
            let _ = self.out.write_all(ERASE_LINE.as_bytes());
            self.status_drawn = false;
        }
    }

    fn draw_status(&mut self) {
        if self.mode == Mode::Interactive
            && let Some(devices) = &self.devices
        {
            let _ = self.out.write_all(status_line(self.style, devices).as_bytes());
            self.status_drawn = true;
        }
    }

    /// Writes `text` above the status line and keeps the line at the bottom.
    fn above(&mut self, text: &str) {
        self.erase_status();
        let _ = self.out.write_all(text.as_bytes());
        self.draw_status();
        let _ = self.out.flush();
    }

    pub fn banner(&mut self, header: &Header) {
        let text = banner(self.style, header, self.mode == Mode::Interactive);
        self.above(&text);
    }

    pub fn log(&mut self, kind: Kind, text: &str) {
        let line = log_line(self.style, kind, text);
        self.above(&line);
    }

    pub fn help(&mut self) {
        let text = format!("{}\n{}", self.style.bold("BloomGO commands"), menu(self.style));
        self.above(&text);
    }

    /// Clears the screen and shows the banner again (`c`).
    pub fn clear(&mut self, header: &Header) {
        self.status_drawn = false;
        let _ = self.out.write_all(CLEAR_SCREEN.as_bytes());
        self.banner(header);
    }

    /// Shows who is connected: a status line on a terminal, and a log line for each phone that came
    /// or went (the first time, a line in plain mode says who is there, or that none is).
    pub fn devices(&mut self, now: &[Device]) {
        let before = self.devices.replace(now.to_vec());
        match before {
            None if self.mode == Mode::Plain => self.log(Kind::Info, &status_text(now)),
            None => self.above(""),
            Some(before) => {
                let came: Vec<&Device> = now.iter().filter(|d| !before.contains(d)).collect();
                let went: Vec<&Device> = before.iter().filter(|d| !now.contains(d)).collect();
                let mut text = String::new();
                for d in came {
                    text.push_str(&log_line(self.style, Kind::Success, &format!("{d} connected")));
                }
                for d in went {
                    text.push_str(&log_line(self.style, Kind::Info, &format!("{d} disconnected")));
                }
                if !text.is_empty() {
                    self.above(&text);
                }
            }
        }
    }

    /// What has been written, for the tests of what a session says.
    #[cfg(test)]
    pub fn written(&self) -> Vec<u8>
    where
        W: AsRef<[u8]>,
    {
        self.out.as_ref().to_vec()
    }

    /// Leaves the line the cursor is on clean when the session ends.
    pub fn finish(&mut self) {
        self.erase_status();
        let _ = self.out.flush();
    }
}

/// `stty` on this terminal (its standard input).
#[cfg(unix)]
fn stty(args: &[&str]) -> Result<String, String> {
    use std::process::{Command, Stdio};
    let out =
        Command::new("stty").args(args).stdin(Stdio::inherit()).output().map_err(|e| format!("stty: {e}"))?;
    if out.status.success() {
        Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
    } else {
        Err(format!("stty {}: {}", args.join(" "), String::from_utf8_lossy(&out.stderr).trim()))
    }
}

#[cfg(not(unix))]
fn stty(_: &[&str]) -> Result<String, String> {
    Err("no stty on this platform".into())
}

/// The terminal reading one key at a time and not echoing it, until dropped. `Ctrl-C` arrives as a
/// byte ([`Keys`] turns it into [`Command::Quit`]) so the terminal is put back as it was.
pub struct RawMode {
    saved: String,
}

impl RawMode {
    pub fn enter() -> Result<RawMode, String> {
        let saved = stty(&["-g"])?;
        // `min 1 time 0` because without the canonical mode those settings share their slots with
        // the end-of-file character.
        if let Err(e) = stty(&["-icanon", "-echo", "-isig", "min", "1", "time", "0"]) {
            let _ = stty(&[&saved]);
            return Err(e);
        }
        Ok(RawMode { saved })
    }
}

impl Drop for RawMode {
    fn drop(&mut self) {
        let _ = stty(&[&self.saved]);
    }
}

/// Reads the keys on a thread that ends with the process, and sends each chunk of bytes. The end of
/// the input is sent as `Ctrl-D`, which quits.
pub fn spawn_key_reader(tx: Sender<Vec<u8>>) {
    std::thread::spawn(move || {
        let mut stdin = std::io::stdin().lock();
        let mut buf = [0u8; 64];
        loop {
            match stdin.read(&mut buf) {
                Ok(n) if n > 0 => {
                    if tx.send(buf[..n].to_vec()).is_err() {
                        return;
                    }
                }
                _ => {
                    let _ = tx.send(vec![0x04]);
                    return;
                }
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    const PLAIN: Style = Style { color: false };
    const COLOR: Style = Style { color: true };

    fn header(lan: bool, qr: Result<String, String>) -> Header {
        Header {
            runtime: 1,
            project: "Demo".into(),
            version: "1.0.0".into(),
            platform: "android".into(),
            link: "bloomgo://192.168.0.2:4040/abc#def".into(),
            address: "192.168.0.2:4040".into(),
            lan,
            port: 4040,
            qr,
        }
    }

    fn phone(name: &str) -> Device {
        Device { name: name.into(), platform: "android".into() }
    }

    #[test]
    fn color_needs_a_terminal_and_respects_no_color_and_dumb() {
        assert!(wants_color(true, None, Some("xterm-256color")));
        assert!(wants_color(true, Some(""), None));
        assert!(!wants_color(true, Some("1"), Some("xterm")));
        assert!(!wants_color(true, None, Some("dumb")));
        assert!(!wants_color(false, None, Some("xterm")));
    }

    #[test]
    fn keys_need_two_terminals_no_ci_and_no_opt_out() {
        assert!(wants_keys(false, true, true, None));
        assert!(wants_keys(false, true, true, Some("")));
        assert!(!wants_keys(true, true, true, None));
        assert!(!wants_keys(false, false, true, None));
        assert!(!wants_keys(false, true, false, None));
        assert!(!wants_keys(false, true, true, Some("true")));
    }

    #[test]
    fn the_width_is_read_from_stty_size() {
        assert_eq!(parse_columns("50 132\n"), Some(132));
        assert_eq!(parse_columns("0 0"), None);
        assert_eq!(parse_columns(""), None);
    }

    #[test]
    fn the_banner_on_a_terminal_has_the_code_the_link_the_address_and_the_keys() {
        let text = banner(PLAIN, &header(true, Ok("[QR]\n".into())), true);
        assert_eq!(
            text,
            "BloomGO runtime 1\n\
             Demo 1.0.0 for android\n\
             \n\
             [QR]\n\
             \n\
             › Scan the QR code with BloomGO, or paste this link into it:\n\
             \x20 bloomgo://192.168.0.2:4040/abc#def\n\
             › Serving on 192.168.0.2:4040 (your network)\n\
             \n\
             › Press a │ open on Android (a device connected to adb)\n\
             › Press r │ reload the app\n\
             › Press c │ clear the log\n\
             › Press ? │ show all commands\n\
             › Press q │ quit (Ctrl-C too)\n"
        );
    }

    #[test]
    fn the_plain_banner_has_no_keys_and_says_how_a_phone_on_usb_gets_there() {
        let text = banner(PLAIN, &header(false, Err("no room".into())), false);
        assert!(text.contains("No QR code (no room); paste this link into BloomGO:"), "{text}");
        assert!(text.contains("Serving on 192.168.0.2:4040 (this computer only)"));
        assert!(text.contains("`adb reverse tcp:4040 tcp:4040`; on the same Wi-Fi, run with --lan"));
        assert!(text.ends_with("› Watching for saves; Ctrl-C stops\n"));
        assert!(!text.contains("Press"));
        let keys = banner(PLAIN, &header(false, Ok(String::new())), true);
        assert!(keys.contains("which `a` runs"), "{keys}");
    }

    #[test]
    fn colour_is_added_only_with_the_style_and_every_escape_is_closed() {
        let colored = banner(COLOR, &header(true, Ok(String::new())), true);
        assert!(colored.contains("\x1b[1mBloomGO\x1b[0m"));
        assert_eq!(colored.matches("\x1b[0m").count(), colored.matches("\x1b[").count() / 2);
        let plain = banner(PLAIN, &header(true, Ok(String::new())), true);
        assert!(!plain.contains('\x1b'));
    }

    #[test]
    fn a_log_line_has_a_mark_by_kind_and_indents_what_follows() {
        assert_eq!(
            log_line(PLAIN, Kind::Success, "Rebuilt in 412 ms · 1 device"),
            "› Rebuilt in 412 ms · 1 device\n"
        );
        assert_eq!(log_line(PLAIN, Kind::Warning, "careful"), "! careful\n");
        assert_eq!(
            log_line(PLAIN, Kind::Error, "Build failed\nFeed.bloom:3: nope\n  ^"),
            "✖ Build failed\n  Feed.bloom:3: nope\n    ^\n"
        );
        assert_eq!(log_line(COLOR, Kind::Error, "x"), "\x1b[31m✖\x1b[0m x\n");
    }

    #[test]
    fn the_rebuild_line_has_the_time_and_the_devices() {
        assert_eq!(rebuilt("Rebuilt", Duration::from_millis(412), 1), "Rebuilt in 412 ms · 1 device");
        assert_eq!(rebuilt("Reloaded", Duration::from_millis(1340), 0), "Reloaded in 1.3 s · no device");
        assert_eq!(rebuilt("Rebuilt", Duration::from_millis(5), 2), "Rebuilt in 5 ms · 2 devices");
    }

    #[test]
    fn the_status_line_waits_or_names_the_devices() {
        assert_eq!(status_line(PLAIN, &[]), "◌ waiting for BloomGO to connect…");
        assert_eq!(status_line(PLAIN, &[phone("Pixel 10 Pro")]), "● 1 device: Pixel 10 Pro (android)");
        let two = [phone("A"), Device { name: "B".into(), platform: String::new() }];
        assert_eq!(status_line(PLAIN, &two), "● 2 devices: A (android), B");
    }

    fn keys(bytes: &[&[u8]]) -> Vec<Command> {
        let mut keys = Keys::default();
        bytes.iter().flat_map(|b| keys.feed(b)).collect()
    }

    #[test]
    fn each_key_is_its_command_in_either_case() {
        assert_eq!(
            keys(&[b"aArRcC?qQ"]),
            [
                Command::OpenAndroid,
                Command::OpenAndroid,
                Command::Reload,
                Command::Reload,
                Command::Clear,
                Command::Clear,
                Command::Help,
                Command::Quit,
                Command::Quit
            ]
        );
        assert_eq!(keys(&[&[0x03]]), [Command::Quit], "Ctrl-C");
        assert_eq!(keys(&[&[0x04]]), [Command::Quit], "Ctrl-D, and the end of the input");
        assert!(keys(&[b"xyz \r\n1"]).is_empty());
    }

    #[test]
    fn an_arrow_key_is_swallowed_even_when_its_bytes_arrive_apart() {
        assert!(keys(&[b"\x1b[A", b"\x1bOB", b"\x1b[1;5C"]).is_empty());
        // `ESC [ A` sent in three reads, then `r`.
        assert_eq!(keys(&[b"\x1b", b"[", b"A", b"r"]), [Command::Reload]);
        // The final byte of a sequence is not a key: `ESC [ 3 ~` (Delete) ends at `~`, and `ESC [ q` is not `q`.
        assert_eq!(keys(&[b"\x1b[3~q"]), [Command::Quit]);
        assert!(keys(&[b"\x1b[q"]).is_empty());
    }

    #[test]
    fn an_escape_that_begins_nothing_leaves_the_next_key_alone() {
        assert_eq!(keys(&[b"\x1br"]), [Command::Reload]);
        assert_eq!(keys(&[b"\x1b\x1b[Aq"]), [Command::Quit]);
    }

    fn console(mode: Mode) -> Console<Vec<u8>> {
        Console::new(Vec::new(), PLAIN, mode)
    }

    fn written(c: &Console<Vec<u8>>) -> String {
        String::from_utf8(c.out.clone()).unwrap()
    }

    #[test]
    fn on_a_terminal_the_status_line_stays_under_the_log() {
        let mut c = console(Mode::Interactive);
        c.devices(&[]);
        c.log(Kind::Success, "Rebuilt in 3 ms · no device");
        c.devices(&[phone("Pixel")]);
        assert_eq!(
            written(&c),
            "◌ waiting for BloomGO to connect…\
             \r\x1b[2K› Rebuilt in 3 ms · no device\n◌ waiting for BloomGO to connect…\
             \r\x1b[2K› Pixel (android) connected\n● 1 device: Pixel (android)"
        );
        c.devices(&[]);
        assert!(
            written(&c)
                .ends_with("\r\x1b[2K› Pixel (android) disconnected\n◌ waiting for BloomGO to connect…")
        );
        c.finish();
        assert!(written(&c).ends_with("waiting for BloomGO to connect…\r\x1b[2K"));
    }

    #[test]
    fn a_pipe_gets_lines_only_and_no_escape() {
        let mut c = console(Mode::Plain);
        c.devices(&[]);
        c.devices(&[]);
        c.devices(&[phone("Pixel")]);
        c.log(Kind::Success, "Rebuilt in 3 ms · 1 device");
        c.devices(&[]);
        assert_eq!(
            written(&c),
            "› waiting for BloomGO to connect…\n\
             › Pixel (android) connected\n\
             › Rebuilt in 3 ms · 1 device\n\
             › Pixel (android) disconnected\n"
        );
    }

    #[test]
    fn clear_wipes_the_screen_and_draws_the_banner_and_status_again() {
        let mut c = console(Mode::Interactive);
        c.devices(&[phone("Pixel")]);
        c.clear(&header(true, Ok("[QR]\n".into())));
        let text = written(&c);
        let after = text.split(CLEAR_SCREEN).nth(1).expect("the clear");
        assert!(after.starts_with("BloomGO runtime 1\n"), "{after}");
        assert!(after.ends_with("● 1 device: Pixel (android)"));
        assert!(!after.contains(ERASE_LINE), "the old status is gone with the screen");
    }

    #[test]
    fn the_qr_block_is_half_blocks_two_rows_a_line_and_has_a_fallback_for_a_narrow_terminal() {
        let link = "bloomgo://192.168.0.2:4040/0123456789abcdef01234567#0123456789abcdef0123456789abcdef";
        let code = qr::encode(link.as_bytes()).unwrap();
        let color = qr_block(link, COLOR, Some(120)).unwrap();
        assert_eq!(color.lines().count(), qr::columns(&code).div_ceil(2));
        assert!(
            color.lines().all(|l| l.starts_with("\x1b[30;47m") && l.ends_with("\x1b[0m")),
            "black on white"
        );
        let plain = qr_block(link, PLAIN, None).unwrap();
        assert!(!plain.contains('\x1b') && plain.contains('█') && plain.contains('▀') && plain.contains('▄'));
        let narrow = qr_block(link, PLAIN, Some(20)).unwrap_err();
        assert!(narrow.contains("20 columns"), "{narrow}");
    }

    #[test]
    fn the_smallest_code_renders_exactly_as_in_the_golden() {
        let code = qr::encode(b"hi").unwrap();
        assert_eq!(code.size, 21);
        let golden = [
            "                             ",
            "                             ",
            "    █▀▀▀▀▀█ ▄▀ ▄▀ █▀▀▀▀▀█    ",
            "    █ ███ █ ▄▀ ▄  █ ███ █    ",
            "    █ ▀▀▀ █ ▄▄█▀█ █ ▀▀▀ █    ",
            "    ▀▀▀▀▀▀▀ ▀ █▄█ ▀▀▀▀▀▀▀    ",
            "    █▀█▀▀▄▀▀▀▀▄ █▀ █ ▀ ▀▄    ",
            "    ▄█▄▄ █▀█  ▀▀ ▀ ▄█▀█▀     ",
            "    ▀ ▀ ▀▀▀ ▄▀▄█▄█▄ ▀▄▀ █    ",
            "    █▀▀▀▀▀█ ▀▄▄▄█▄█▀ ▄ ▀▄    ",
            "    █ ███ █ █▄▀ █  █  █      ",
            "    █ ▀▀▀ █ █▄ ▀ ▀ ▄█▀█      ",
            "    ▀▀▀▀▀▀▀ ▀▀▀▀ ▀  ▀▀▀▀     ",
            "                             ",
            "                             ",
        ];
        let expected: String = golden.iter().map(|l| format!("{l}\n")).collect();
        assert_eq!(qr::render(&code, false), expected);
        // The same rows in colour: each wrapped in black on white.
        let colored = qr::render(&code, true);
        for (plain, color) in golden.iter().zip(colored.lines()) {
            assert_eq!(color, format!("\x1b[30;47m{plain}\x1b[0m"));
        }
    }
}
