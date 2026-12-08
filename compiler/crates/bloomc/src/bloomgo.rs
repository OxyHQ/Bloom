//! `bloom run go` and `bloom ir --go`: BloomGO's compiler half (ADR 0005, D4, D6).
//!
//! - `bloom ir --go --out <dir>` compiles the package to a `bloom-go/1` bundle
//!   ([`bloom_ir::bloomgo`]) and writes it: `manifest.json` and `ir/<sha256>.blir`;
//! - `bloom run go [--lan] [--port N] [--platform android|ios] [--no-interactive]` serves that
//!   bundle to the BloomGO app, recompiles on every save and tells the app; what it shows on the
//!   terminal (the QR code, the link, the keys, who is connected) is [`crate::bloomgo_cli`].
//!
//! The server is `std::net` alone (the workspace takes no new crates) and answers four things, all
//! `GET`, all behind the session's token: `/manifest.json`, `/ir/<sha256>.blir`, `/poll?rev=N` (a
//! long poll that returns when the revision rises) and nothing else. It refuses a request that
//! carries an `Origin` (a browser's, so a page on the web cannot read a project) or a `Host` it
//! does not answer to (DNS rebinding), and listens on the loopback unless `--lan` says otherwise.
//! The token travels in the link's fragment, which the app turns into `Authorization: Bearer`.
//! A poll may say who is asking (`device=` and `platform=`): the terminal shows it while the poll is
//! open and a few seconds after, and the server keeps it in memory only.

use std::collections::BTreeMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{IpAddr, Ipv4Addr, SocketAddr, TcpListener, TcpStream, UdpSocket};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Condvar, Mutex, mpsc};
use std::time::{Duration, Instant, SystemTime};

use bloom_ir::json::Value;
use bloom_ir::sha256::{hex, hex_digest};
use bloom_ir::{bloomgo, lower, program};

use crate::bloomgo_adb;
use crate::bloomgo_cli::{self as cli, Command, Console, Device, Header, Kind, Mode};
use crate::project::Package;

/// How long a `/poll` waits before it answers that nothing changed.
const POLL_WAIT: Duration = Duration::from_secs(25);
/// How often the files are looked at for a save.
const WATCH_EVERY: Duration = Duration::from_millis(600);
/// The largest request head the server reads.
const MAX_HEAD: usize = 16 * 1024;
/// How long a phone stays in the status line after its poll ends: the app polls again at once, after
/// fetching what a save changed.
const DEVICE_GRACE: Duration = Duration::from_secs(10);

/// The package's program, or every error it has (the message a terminal and the app both show).
fn load(package: &Package, platform: bloom_lang::Platform) -> Result<program::Program, String> {
    program::load(&package.root, platform).map_err(|errors| {
        let mut message: Vec<String> = errors.iter().map(ToString::to_string).collect();
        message.push(format!("the package has {} error(s)", errors.len()));
        message.join("\n")
    })
}

fn platform_of(platform: Option<bloom_lang::Platform>) -> Result<bloom_lang::Platform, String> {
    match platform {
        None => Ok(bloom_lang::Platform::Android),
        Some(bloom_lang::Platform::Web) => Err("BloomGO runs on phones: --platform android or ios".into()),
        Some(p) => Ok(p),
    }
}

/// A package compiled to a bundle.
struct Built {
    bundle: bloomgo::Bundle,
    /// How many functions Bloom IR does not cover yet (they will not run).
    uncovered: usize,
    /// The first of those, for a terminal to show.
    examples: Vec<String>,
}

/// The package compiled to a bundle.
fn compile(
    package: &Package,
    platform: bloom_lang::Platform,
    session: &str,
    revision: u64,
) -> Result<Built, String> {
    let program = load(package, platform)?;
    let lowered = lower::lower(&program);
    let mut uncovered = 0;
    let mut examples = Vec::new();
    for u in &lowered.units {
        if let Err(problems) = &u.ir {
            uncovered += 1;
            if let Some(p) = problems.first()
                && examples.len() < 5
            {
                examples.push(format!("not in Bloom IR yet: {p} (in `{}`)", u.symbol));
            }
        }
    }
    let units: Vec<&lower::Unit> = lowered.units.iter().collect();
    let modules = lower::merge(&units);
    let app = package
        .manifest
        .targets
        .iter()
        .find(|t| matches!(t.kind, bloom_lang::package::TargetKind::App))
        .ok_or("the package has no .app target: BloomGO runs an app")?;
    let name = app.name.clone();
    let view = ["App".to_string(), format!("{name}App")]
        .into_iter()
        .find(|v| lowered.units.iter().any(|u| u.symbol == format!("{name}.{v}$body")))
        .ok_or(format!("the app module `{name}` has no `App` (or `{name}App`) view to start at"))?;
    let options = bloomgo::Options {
        project: package.manifest.name.clone(),
        version: package.manifest.app.version.clone().unwrap_or_else(|| "1.0.0".into()),
        entry_module: name,
        entry_view: view,
        kind: "dev".into(),
        session: session.to_string(),
        revision,
    };
    Ok(Built { bundle: bloomgo::build(&modules, &options), uncovered, examples })
}

pub fn ir(
    package: &Package,
    platform: Option<bloom_lang::Platform>,
    out: Option<&Path>,
) -> Result<bool, String> {
    let Built { bundle, uncovered, examples } = compile(package, platform_of(platform)?, "local", 1)?;
    for example in &examples {
        eprintln!("{example}");
    }
    let dir = out.map(Path::to_path_buf).unwrap_or_else(|| package.dot().join("bloomgo"));
    std::fs::create_dir_all(dir.join("ir")).map_err(|e| format!("{}: {e}", dir.display()))?;
    std::fs::write(dir.join("manifest.json"), &bundle.manifest).map_err(|e| e.to_string())?;
    for (sha, bytes) in &bundle.modules {
        std::fs::write(dir.join(bloomgo::module_path(sha)), bytes).map_err(|e| e.to_string())?;
    }
    let total: usize = bundle.modules.values().map(Vec::len).sum();
    println!(
        "{}: BloomGO bundle of {} module(s), {total} bytes{}",
        dir.display(),
        bundle.modules.len(),
        if uncovered > 0 { format!("; {uncovered} function(s) not in Bloom IR yet") } else { String::new() }
    );
    Ok(uncovered == 0)
}

/// What the server answers from, replaced on every successful rebuild.
struct State {
    revision: u64,
    manifest: Vec<u8>,
    files: BTreeMap<String, Vec<u8>>,
    /// The last compile error, until a build succeeds.
    error: Option<String>,
}

struct Shared {
    state: Mutex<State>,
    changed: Condvar,
    devices: Devices,
}

/// Who `bloom run go` has seen polling: a phone that names itself in its poll (`device=Pixel+10+Pro`,
/// `platform=android`) is shown while a poll of its is open and for [`DEVICE_GRACE`] after. Only in
/// memory, only for the terminal.
#[derive(Default)]
struct Devices {
    seen: Mutex<BTreeMap<(Device, IpAddr), Seen>>,
}

struct Seen {
    /// Polls of this phone that are open now.
    open: usize,
    last: Instant,
}

impl Devices {
    fn lock(&self) -> std::sync::MutexGuard<'_, BTreeMap<(Device, IpAddr), Seen>> {
        self.seen.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// A poll of `device` from `peer` opens; it closes when the guard is dropped.
    fn poll(&self, device: Device, peer: IpAddr, now: Instant) -> PollGuard<'_> {
        let key = (device, peer);
        let mut seen = self.lock();
        let entry = seen.entry(key.clone()).or_insert(Seen { open: 0, last: now });
        entry.open += 1;
        entry.last = now;
        PollGuard { devices: self, key }
    }

    /// The phones to show at `now`, in order; the ones long gone are forgotten.
    fn connected(&self, now: Instant) -> Vec<Device> {
        let mut seen = self.lock();
        seen.retain(|_, s| s.open > 0 || now.saturating_duration_since(s.last) <= DEVICE_GRACE);
        seen.keys().map(|(device, _)| device.clone()).collect()
    }
}

struct PollGuard<'a> {
    devices: &'a Devices,
    key: (Device, IpAddr),
}

impl Drop for PollGuard<'_> {
    fn drop(&mut self) {
        if let Some(seen) = self.devices.lock().get_mut(&self.key) {
            seen.open = seen.open.saturating_sub(1);
            seen.last = Instant::now();
        }
    }
}

/// `text` with its `%XX` escapes and `+` (a space) decoded, as a form field is; a malformed escape
/// stays as it is.
fn form_decode(text: &str) -> String {
    let bytes = text.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        match bytes[i] {
            b'+' => out.push(b' '),
            b'%' if i + 2 < bytes.len()
                && bytes[i + 1].is_ascii_hexdigit()
                && bytes[i + 2].is_ascii_hexdigit() =>
            {
                out.push(u8::from_str_radix(&text[i + 1..i + 3], 16).unwrap_or(b'?'));
                i += 2;
            }
            b => out.push(b),
        }
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// The phone a poll's query names. A name is cut to 48 characters and loses its control characters
/// (it reaches a terminal); a platform is `android` or `ios` or nothing.
fn device_of(query: &str) -> Device {
    let field = |name: &str| {
        query
            .split('&')
            .find_map(|kv| kv.strip_prefix(name).and_then(|v| v.strip_prefix('=')))
            .map(form_decode)
            .unwrap_or_default()
    };
    let name: String = field("device").chars().filter(|c| !c.is_control()).take(48).collect();
    let platform = field("platform").to_ascii_lowercase();
    Device {
        name: if name.trim().is_empty() { "a device".into() } else { name.trim().to_string() },
        platform: if matches!(platform.as_str(), "android" | "ios") { platform } else { String::new() },
    }
}

impl Shared {
    fn new(bundle: bloomgo::Bundle) -> Arc<Shared> {
        Arc::new(Shared {
            state: Mutex::new(State {
                revision: 1,
                manifest: bundle.manifest,
                files: bundle.modules,
                error: None,
            }),
            changed: Condvar::new(),
            devices: Devices::default(),
        })
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn publish(&self, bundle: bloomgo::Bundle) {
        let mut state = self.lock();
        state.revision += 1;
        state.manifest = bundle.manifest;
        state.files = bundle.modules;
        state.error = None;
        self.changed.notify_all();
    }

    fn fail(&self, message: String) {
        let mut state = self.lock();
        if state.error.as_deref() != Some(message.as_str()) {
            state.error = Some(message);
            self.changed.notify_all();
        }
    }
}

/// `n` random bytes from the operating system.
fn random(n: usize) -> Result<Vec<u8>, String> {
    let mut buf = vec![0u8; n];
    std::fs::File::open("/dev/urandom")
        .and_then(|mut f| f.read_exact(&mut buf))
        .map_err(|e| format!("no random source for the session's token (/dev/urandom): {e}"))?;
    Ok(buf)
}

fn same(a: &[u8], b: &[u8]) -> bool {
    a.len() == b.len() && a.iter().zip(b).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

struct Request {
    method: String,
    target: String,
    headers: Vec<(String, String)>,
}

impl Request {
    fn header(&self, name: &str) -> Option<&str> {
        self.headers.iter().find(|(k, _)| k.eq_ignore_ascii_case(name)).map(|(_, v)| v.as_str())
    }
}

fn read_request(stream: &TcpStream) -> Option<Request> {
    let mut reader = BufReader::new(stream.take(MAX_HEAD as u64));
    let mut line = String::new();
    reader.read_line(&mut line).ok()?;
    let mut parts = line.split_whitespace();
    let method = parts.next()?.to_string();
    let target = parts.next()?.to_string();
    let mut headers = Vec::new();
    loop {
        let mut h = String::new();
        if reader.read_line(&mut h).ok()? == 0 {
            return None;
        }
        let h = h.trim_end();
        if h.is_empty() {
            break;
        }
        let (k, v) = h.split_once(':')?;
        headers.push((k.trim().to_string(), v.trim().to_string()));
    }
    Some(Request { method, target, headers })
}

fn respond(stream: &mut TcpStream, status: &str, headers: &[(&str, String)], body: &[u8]) {
    let mut head = format!("HTTP/1.1 {status}\r\nConnection: close\r\nContent-Length: {}\r\n", body.len());
    head.push_str("X-Content-Type-Options: nosniff\r\n");
    for (k, v) in headers {
        head.push_str(&format!("{k}: {v}\r\n"));
    }
    head.push_str("\r\n");
    let _ = stream.write_all(head.as_bytes());
    let _ = stream.write_all(body);
}

fn plain(stream: &mut TcpStream, status: &str, message: &str) {
    respond(stream, status, &[("Content-Type", "text/plain; charset=utf-8".into())], message.as_bytes());
}

struct Config {
    token: String,
    /// The `Host` header values the server answers to.
    hosts: Vec<String>,
}

fn handle(mut stream: TcpStream, shared: &Shared, config: &Config) {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(10)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(30)));
    let Some(request) = read_request(&stream) else {
        return plain(&mut stream, "400 Bad Request", "bad request");
    };
    let peer = stream.peer_addr().map(|a| a.ip()).unwrap_or(IpAddr::V4(Ipv4Addr::UNSPECIFIED));
    // A browser always sends an Origin on a cross-origin request; the app sends none.
    if request.header("Origin").is_some() {
        return plain(&mut stream, "403 Forbidden", "no browser origins");
    }
    match request.header("Host") {
        Some(host) if config.hosts.iter().any(|h| h.eq_ignore_ascii_case(host)) => {}
        _ => return plain(&mut stream, "403 Forbidden", "unknown host"),
    }
    let bearer = request.header("Authorization").and_then(|v| v.strip_prefix("Bearer ")).unwrap_or("");
    if !same(bearer.as_bytes(), config.token.as_bytes()) {
        return plain(&mut stream, "401 Unauthorized", "a session token is needed");
    }
    if request.method != "GET" {
        return plain(&mut stream, "405 Method Not Allowed", "GET only");
    }
    let (path, query) = request.target.split_once('?').unwrap_or((request.target.as_str(), ""));
    match path {
        "/manifest.json" => {
            let (bytes, error) = {
                let state = shared.lock();
                (state.manifest.clone(), state.error.clone())
            };
            let etag = format!("\"{}\"", &hex_digest(&bytes)[..32]);
            if request.header("If-None-Match") == Some(etag.as_str()) && error.is_none() {
                return respond(&mut stream, "304 Not Modified", &[("ETag", etag)], b"");
            }
            respond(
                &mut stream,
                "200 OK",
                &[
                    ("Content-Type", "application/json".into()),
                    ("Cache-Control", "no-store".into()),
                    ("ETag", etag),
                ],
                &bytes,
            );
        }
        "/poll" => {
            let seen: u64 = query
                .split('&')
                .find_map(|kv| kv.strip_prefix("rev="))
                .and_then(|n| n.parse().ok())
                .unwrap_or(0);
            let _open = shared.devices.poll(device_of(query), peer, Instant::now());
            let deadline = Instant::now() + POLL_WAIT;
            let mut state = shared.lock();
            let mut seen_error = query.split('&').any(|kv| kv == "error=1");
            while state.revision <= seen && (state.error.is_some() == seen_error) {
                let left = deadline.saturating_duration_since(Instant::now());
                if left.is_zero() {
                    break;
                }
                state = shared.changed.wait_timeout(state, left).unwrap_or_else(|e| e.into_inner()).0;
            }
            seen_error = state.error.is_some();
            let mut body = Value::obj().with("revision", state.revision as i64).with("failing", seen_error);
            if let Some(e) = &state.error {
                body = body.with("error", e.as_str());
            }
            drop(state);
            respond(
                &mut stream,
                "200 OK",
                &[("Content-Type", "application/json".into()), ("Cache-Control", "no-store".into())],
                body.canonical().as_bytes(),
            );
        }
        _ => {
            let sha = path.strip_prefix("/ir/").and_then(|p| p.strip_suffix(".blir"));
            let bytes = sha.and_then(|sha| shared.lock().files.get(sha).cloned());
            match bytes {
                Some(bytes) => respond(
                    &mut stream,
                    "200 OK",
                    &[
                        ("Content-Type", "application/octet-stream".into()),
                        ("Cache-Control", "public, max-age=31536000, immutable".into()),
                    ],
                    &bytes,
                ),
                None => plain(&mut stream, "404 Not Found", "not found"),
            }
        }
    }
}

/// Listens on `bind:port` and serves `shared` to requests that carry `config`'s token. Returns the
/// address it listens on; the threads end with the process.
fn start(shared: Arc<Shared>, config: Config, bind: IpAddr, port: u16) -> Result<SocketAddr, String> {
    let listener = TcpListener::bind((bind, port)).map_err(|e| format!("{bind}:{port}: {e}"))?;
    let addr = listener.local_addr().map_err(|e| e.to_string())?;
    let config = Arc::new(config);
    std::thread::spawn(move || {
        for stream in listener.incoming().flatten() {
            let (shared, config) = (shared.clone(), config.clone());
            std::thread::spawn(move || handle(stream, &shared, &config));
        }
    });
    Ok(addr)
}

/// The address other devices on the network reach this machine at (no packet is sent).
fn lan_address() -> Option<IpAddr> {
    let socket = UdpSocket::bind((Ipv4Addr::UNSPECIFIED, 0)).ok()?;
    socket.connect((Ipv4Addr::new(192, 0, 2, 1), 9)).ok()?;
    let ip = socket.local_addr().ok()?.ip();
    (!ip.is_loopback() && !ip.is_unspecified()).then_some(ip)
}

/// The `.bloom` files under `root` and when each last changed, as a watcher compares them.
fn snapshot(root: &Path) -> Vec<(PathBuf, SystemTime)> {
    let mut out = Vec::new();
    let mut stack = vec![root.to_path_buf()];
    while let Some(dir) = stack.pop() {
        let Ok(entries) = std::fs::read_dir(&dir) else { continue };
        for entry in entries.flatten() {
            let path = entry.path();
            let name = entry.file_name().to_string_lossy().into_owned();
            let Ok(kind) = entry.file_type() else { continue };
            if kind.is_dir() {
                if !name.starts_with('.') && name != "node_modules" {
                    stack.push(path);
                }
            } else if name.ends_with(".bloom")
                && let Ok(modified) = entry.metadata().and_then(|m| m.modified())
            {
                out.push((path, modified));
            }
        }
    }
    out.sort();
    out
}

pub struct ServeOptions {
    pub platform: Option<bloom_lang::Platform>,
    pub lan: bool,
    pub port: Option<u16>,
    /// `--no-interactive`: lines only, whatever the terminal is.
    pub no_interactive: bool,
}

/// A running session: the bundle served, how it is rebuilt and what the terminal says about it.
struct Session<W: std::io::Write> {
    root: PathBuf,
    platform: bloom_lang::Platform,
    id: String,
    shared: Arc<Shared>,
    console: Console<W>,
}

impl<W: std::io::Write> Session<W> {
    /// Compiles the package again and, when it compiles, serves it as the next revision: the apps'
    /// polls return. A package that does not compile is shown, and the last good bundle stays.
    fn rebuild(&mut self, what: &str) {
        let started = Instant::now();
        let revision = self.shared.lock().revision + 1;
        let built = Package::load(&self.root)
            .and_then(|package| compile(&package, self.platform, &self.id, revision));
        match built {
            Ok(built) => {
                self.shared.publish(built.bundle);
                let devices = self.shared.devices.connected(Instant::now()).len();
                self.console.log(Kind::Success, &cli::rebuilt(what, started.elapsed(), devices));
                self.uncovered(built.uncovered, &built.examples);
            }
            Err(error) => {
                self.shared.fail(error.clone());
                let still = self.shared.lock().revision;
                self.console.log(
                    Kind::Error,
                    &format!("Build failed; BloomGO keeps revision {still} until the next save that compiles\n{error}"),
                );
            }
        }
    }

    fn uncovered(&mut self, count: usize, examples: &[String]) {
        if count > 0 {
            let mut text = format!("{count} function(s) are not in Bloom IR yet and will not run");
            for example in examples {
                text.push('\n');
                text.push_str(example);
            }
            self.console.log(Kind::Warning, &text);
        }
    }
}

pub fn serve(package: &Package, options: &ServeOptions) -> Result<bool, String> {
    let platform = platform_of(options.platform)?;
    let session = hex(&random(12)?);
    let token = hex(&random(16)?);
    let built = compile(package, platform, &session, 1)?;
    let shared = Shared::new(built.bundle);
    let bind = if options.lan { IpAddr::V4(Ipv4Addr::UNSPECIFIED) } else { IpAddr::V4(Ipv4Addr::LOCALHOST) };
    let port = options.port.unwrap_or(0);
    // The listener first, to know the port the allowed hosts name.
    let probe = TcpListener::bind((bind, port)).map_err(|e| format!("{bind}:{port}: {e}"))?;
    let chosen = probe.local_addr().map_err(|e| e.to_string())?.port();
    drop(probe);
    let lan = if options.lan { Some(lan_address().ok_or("--lan: no network address found")?) } else { None };
    let advertised = lan.unwrap_or(IpAddr::V4(Ipv4Addr::LOCALHOST));
    let mut hosts = vec![format!("127.0.0.1:{chosen}"), format!("localhost:{chosen}")];
    if let Some(ip) = lan {
        hosts.push(format!("{ip}:{chosen}"));
    }
    let addr = start(shared.clone(), Config { token: token.clone(), hosts }, bind, chosen)?;
    let link = format!("bloomgo://{advertised}:{}/{session}#{token}", addr.port());

    // The terminal: with keys when it has them and they can be turned on, else lines.
    let terminal = cli::Terminal::detect(options.no_interactive);
    let mut mode = terminal.mode;
    let mut keys_note = None;
    let raw = if mode == Mode::Interactive {
        match cli::RawMode::enter() {
            Ok(raw) => Some(raw),
            Err(e) => {
                mode = Mode::Plain;
                keys_note = Some(format!("no keys on this terminal ({e}); lines only"));
                None
            }
        }
    } else {
        None
    };
    let header = Header {
        runtime: bloomgo::RUNTIME,
        project: package.manifest.name.clone(),
        version: package.manifest.app.version.clone().unwrap_or_else(|| "1.0.0".into()),
        platform: format!("{platform:?}").to_lowercase(),
        link: link.clone(),
        address: format!("{advertised}:{}", addr.port()),
        lan: options.lan,
        port: addr.port(),
        qr: cli::qr_block(&link, terminal.style, terminal.columns),
    };
    let mut console = Console::new(std::io::stdout(), terminal.style, mode);
    console.banner(&header);
    if let Some(note) = keys_note {
        console.log(Kind::Warning, &note);
    }
    console.devices(&[]);
    let mut session = Session { root: package.root.clone(), platform, id: session, shared, console };
    session.uncovered(built.uncovered, &built.examples);

    let (tx, rx) = mpsc::channel();
    if raw.is_some() {
        cli::spawn_key_reader(tx);
    }
    let mut keys = cli::Keys::default();
    let mut seen = snapshot(&package.root);
    let mut last_tick = Instant::now();
    loop {
        // A key wakes the loop at once; without keys it only waits for the next look at the files.
        let wait = WATCH_EVERY.saturating_sub(last_tick.elapsed());
        let typed = if raw.is_some() {
            rx.recv_timeout(wait).ok()
        } else {
            std::thread::sleep(wait);
            None
        };
        for command in typed.iter().flat_map(|bytes| keys.feed(bytes)) {
            match command {
                Command::Quit => {
                    session.console.finish();
                    return Ok(true);
                }
                Command::Reload => session.rebuild("Reloaded"),
                Command::Clear => session.console.clear(&header),
                Command::Help => session.console.help(),
                Command::OpenAndroid => open_android(&mut session, &header, platform),
            }
        }
        if last_tick.elapsed() < WATCH_EVERY {
            continue;
        }
        last_tick = Instant::now();
        let now = snapshot(&package.root);
        if now != seen {
            seen = now;
            session.rebuild("Rebuilt");
        }
        let devices = session.shared.devices.connected(Instant::now());
        session.console.devices(&devices);
    }
}

/// `a`: opens the link in BloomGO on the Android device connected to adb.
fn open_android<W: std::io::Write>(
    session: &mut Session<W>,
    header: &Header,
    platform: bloom_lang::Platform,
) {
    if platform != bloom_lang::Platform::Android {
        session.console.log(
            Kind::Warning,
            &format!(
                "this session is for {}: run with --platform android to open it on Android",
                header.platform
            ),
        );
        return;
    }
    session.console.log(Kind::Info, "Opening BloomGO on Android…");
    // A server on the loopback is reached from the phone through `adb reverse`.
    match bloomgo_adb::open(&header.link, (!header.lan).then_some(header.port)) {
        Ok(device) => session.console.log(Kind::Success, &format!("Opened on {device}")),
        Err(why) => session.console.log(Kind::Warning, &why),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use bloom_ir::builder::Builder;

    fn bundle(note: &str) -> bloomgo::Bundle {
        let mut modules = BTreeMap::new();
        let mut b = Builder::new("Demo");
        b.string(note);
        modules.insert("Demo".to_string(), b.finish());
        bloomgo::build(
            &modules,
            &bloomgo::Options {
                project: "Demo".into(),
                version: "1.0.0".into(),
                entry_module: "Demo".into(),
                entry_view: "App".into(),
                kind: "dev".into(),
                session: "s".into(),
                revision: 1,
            },
        )
    }

    struct Reply {
        status: u16,
        headers: String,
        body: Vec<u8>,
    }

    fn get(addr: SocketAddr, target: &str, host: &str, extra: &[(&str, &str)]) -> Reply {
        let mut stream = TcpStream::connect(addr).expect("connect");
        stream.set_read_timeout(Some(Duration::from_secs(40))).unwrap();
        let mut request = format!("GET {target} HTTP/1.1\r\nHost: {host}\r\n");
        for (k, v) in extra {
            request.push_str(&format!("{k}: {v}\r\n"));
        }
        request.push_str("\r\n");
        stream.write_all(request.as_bytes()).unwrap();
        let mut raw = Vec::new();
        stream.read_to_end(&mut raw).unwrap();
        let split = raw.windows(4).position(|w| w == b"\r\n\r\n").expect("a head") + 4;
        let head = String::from_utf8_lossy(&raw[..split]).into_owned();
        let status = head.split_whitespace().nth(1).and_then(|s| s.parse().ok()).expect("a status");
        Reply { status, headers: head, body: raw[split..].to_vec() }
    }

    fn server() -> (Arc<Shared>, SocketAddr, String, String) {
        let b = bundle("one");
        let first_file = b.modules.keys().next().unwrap().clone();
        let shared = Shared::new(b);
        let token = "t0ken".to_string();
        // A free port is probed, then released and bound again: another process (a parallel test run) can take it between
        // the two, so a taken port is tried again with another.
        let mut attempt = 0;
        loop {
            let probe = TcpListener::bind("127.0.0.1:0").unwrap();
            let port = probe.local_addr().unwrap().port();
            drop(probe);
            let hosts = vec![format!("127.0.0.1:{port}")];
            match start(
                shared.clone(),
                Config { token: token.clone(), hosts },
                IpAddr::V4(Ipv4Addr::LOCALHOST),
                port,
            ) {
                Ok(addr) => return (shared, addr, token, first_file),
                Err(error) if attempt < 20 => {
                    attempt += 1;
                    eprintln!("the test server's port {port} was taken ({error:?}); trying another");
                }
                Err(error) => panic!("starts: {error:?}"),
            }
        }
    }

    fn auth(token: &str) -> String {
        format!("Bearer {token}")
    }

    #[test]
    fn the_app_gets_the_manifest_and_every_module_and_verifies_them() {
        let (_, addr, token, _) = server();
        let host = addr.to_string();
        let manifest = get(addr, "/manifest.json", &host, &[("Authorization", &auth(&token))]);
        assert_eq!(manifest.status, 200);
        let mut fetch = |path: &str| -> Result<Vec<u8>, String> {
            let r = get(addr, &format!("/{path}"), &host, &[("Authorization", &auth(&token))]);
            if r.status == 200 { Ok(r.body) } else { Err(format!("{}", r.status)) }
        };
        let verified = bloomgo::verify(&manifest.body, bloomgo::RUNTIME, &mut fetch).expect("verifies");
        assert_eq!(verified.project, "Demo");
    }

    #[test]
    fn a_request_without_the_token_is_refused() {
        let (_, addr, token, _) = server();
        let host = addr.to_string();
        assert_eq!(get(addr, "/manifest.json", &host, &[]).status, 401);
        assert_eq!(get(addr, "/manifest.json", &host, &[("Authorization", "Bearer nope")]).status, 401);
        assert_eq!(get(addr, "/manifest.json", &host, &[("Authorization", &token)]).status, 401);
    }

    #[test]
    fn a_browser_origin_or_a_foreign_host_is_refused_even_with_the_token() {
        let (_, addr, token, _) = server();
        let host = addr.to_string();
        let a = auth(&token);
        let with_origin = [("Authorization", a.as_str()), ("Origin", "https://evil.example")];
        assert_eq!(get(addr, "/manifest.json", &host, &with_origin).status, 403);
        assert_eq!(
            get(addr, "/manifest.json", "evil.example:80", &[("Authorization", a.as_str())]).status,
            403
        );
    }

    #[test]
    fn only_modules_by_their_hash_are_served() {
        let (_, addr, token, sha) = server();
        let host = addr.to_string();
        let a = [("Authorization", auth(&token))];
        let refs: Vec<(&str, &str)> = a.iter().map(|(k, v)| (*k, v.as_str())).collect();
        assert_eq!(get(addr, &format!("/ir/{sha}.blir"), &host, &refs).status, 200);
        assert_eq!(get(addr, "/ir/nothere.blir", &host, &refs).status, 404);
        assert_eq!(get(addr, "/ir/../Package.bloom", &host, &refs).status, 404);
        assert_eq!(get(addr, "/", &host, &refs).status, 404);
    }

    #[test]
    fn a_manifest_the_app_already_has_is_not_sent_again() {
        let (_, addr, token, _) = server();
        let host = addr.to_string();
        let a = auth(&token);
        let first = get(addr, "/manifest.json", &host, &[("Authorization", &a)]);
        let etag = first.headers.lines().find_map(|l| l.strip_prefix("ETag: ")).expect("an etag").to_string();
        let second = get(addr, "/manifest.json", &host, &[("Authorization", &a), ("If-None-Match", &etag)]);
        assert_eq!(second.status, 304);
    }

    #[test]
    fn a_poll_returns_when_a_save_raises_the_revision() {
        let (shared, addr, token, _) = server();
        let host = addr.to_string();
        let a = auth(&token);
        let now = get(addr, "/poll?rev=0", &host, &[("Authorization", &a)]);
        assert!(String::from_utf8_lossy(&now.body).contains("\"revision\":1"));
        let publisher = {
            let shared = shared.clone();
            std::thread::spawn(move || {
                std::thread::sleep(Duration::from_millis(300));
                shared.publish(bundle("two"));
            })
        };
        let started = Instant::now();
        let reply = get(addr, "/poll?rev=1", &host, &[("Authorization", &a)]);
        publisher.join().unwrap();
        assert!(started.elapsed() < Duration::from_secs(20));
        assert!(String::from_utf8_lossy(&reply.body).contains("\"revision\":2"));
    }

    #[test]
    fn a_compile_error_is_sent_to_the_poll() {
        let (shared, addr, token, _) = server();
        let host = addr.to_string();
        let a = auth(&token);
        let failer = {
            let shared = shared.clone();
            std::thread::spawn(move || {
                std::thread::sleep(Duration::from_millis(300));
                shared.fail("Feed.bloom:3: nope".into());
            })
        };
        let reply = get(addr, "/poll?rev=1", &host, &[("Authorization", &a)]);
        failer.join().unwrap();
        let text = String::from_utf8_lossy(&reply.body).into_owned();
        assert!(text.contains("Feed.bloom:3: nope") && text.contains("\"failing\":true"), "{text}");
    }

    #[test]
    fn the_token_comparison_is_exact() {
        assert!(same(b"abc", b"abc"));
        assert!(!same(b"abc", b"abd"));
        assert!(!same(b"abc", b"abcd"));
    }

    #[test]
    fn the_watcher_sees_a_changed_bloom_file_and_ignores_hidden_directories() {
        let dir = std::env::temp_dir().join(format!("bloom-go-watch-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(dir.join(".bloom")).unwrap();
        std::fs::create_dir_all(dir.join("Sources/Demo")).unwrap();
        std::fs::write(dir.join(".bloom/x.bloom"), "a").unwrap();
        std::fs::write(dir.join("Sources/Demo/App.bloom"), "a").unwrap();
        std::fs::write(dir.join("Sources/Demo/notes.txt"), "a").unwrap();
        let a = snapshot(&dir);
        assert_eq!(a.len(), 1);
        std::thread::sleep(Duration::from_millis(1100));
        std::fs::write(dir.join("Sources/Demo/App.bloom"), "b").unwrap();
        assert_ne!(a, snapshot(&dir));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_form_field_is_decoded_and_a_device_is_named_by_its_poll() {
        assert_eq!(form_decode("Pixel+10+Pro"), "Pixel 10 Pro");
        assert_eq!(form_decode("Caf%C3%A9%2"), "Café%2");
        assert_eq!(form_decode("100%"), "100%");
        let device = device_of("rev=3&error=1&device=Pixel+10+Pro&platform=Android");
        assert_eq!((device.name.as_str(), device.platform.as_str()), ("Pixel 10 Pro", "android"));
        // No name, a platform nobody has, control characters and a very long name.
        assert_eq!(device_of("rev=3"), Device { name: "a device".into(), platform: String::new() });
        assert_eq!(
            device_of("device=%1b%5b2Jx&platform=tv"),
            Device { name: "[2Jx".into(), platform: String::new() }
        );
        assert_eq!(device_of(&format!("device={}", "z".repeat(200))).name.len(), 48);
    }

    #[test]
    fn a_phone_is_connected_while_its_poll_is_open_and_a_few_seconds_after() {
        let devices = Devices::default();
        let phone = Device { name: "Pixel".into(), platform: "android".into() };
        let peer = IpAddr::V4(Ipv4Addr::LOCALHOST);
        let t0 = Instant::now();
        assert!(devices.connected(t0).is_empty());
        let open = devices.poll(phone.clone(), peer, t0);
        assert_eq!(
            devices.connected(t0 + Duration::from_secs(60)),
            std::slice::from_ref(&phone),
            "an open poll stays"
        );
        drop(open);
        let closed = Instant::now();
        assert_eq!(
            devices.connected(closed + Duration::from_secs(5)),
            std::slice::from_ref(&phone),
            "the grace"
        );
        assert!(
            devices.connected(closed + DEVICE_GRACE + Duration::from_secs(1)).is_empty(),
            "then it is gone"
        );
        // The same phone twice at once is one phone; two phones with a name each are two.
        let _a = devices.poll(phone.clone(), peer, closed);
        let _b = devices.poll(phone.clone(), peer, closed);
        let other = Device { name: "Galaxy".into(), platform: "android".into() };
        let _c = devices.poll(other.clone(), peer, closed);
        assert_eq!(devices.connected(closed), [other, phone]);
    }

    #[test]
    fn a_poll_that_names_its_device_is_listed_for_the_terminal() {
        let (shared, addr, token, _) = server();
        let host = addr.to_string();
        let a = auth(&token);
        get(addr, "/poll?rev=0&device=Pixel+10+Pro&platform=android", &host, &[("Authorization", &a)]);
        let shown = shared.devices.connected(Instant::now());
        assert_eq!(shown, [Device { name: "Pixel 10 Pro".into(), platform: "android".into() }]);
    }

    fn session(root: &Path) -> Session<Vec<u8>> {
        Session {
            root: root.to_path_buf(),
            platform: bloom_lang::Platform::Android,
            id: "s".into(),
            shared: Shared::new(bundle("one")),
            console: Console::new(Vec::new(), cli::Style { color: false }, Mode::Plain),
        }
    }

    fn said(session: &Session<Vec<u8>>) -> String {
        String::from_utf8_lossy(&session.console.written()).into_owned()
    }

    #[test]
    fn a_package_that_does_not_compile_is_shown_and_the_last_bundle_stays() {
        let dir = std::env::temp_dir().join(format!("bloomgo-broken-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("Package.bloom"), "let package = Package(").unwrap();
        let mut session = session(&dir);
        session.rebuild("Rebuilt");
        let text = said(&session);
        assert!(
            text.starts_with("✖ Build failed; BloomGO keeps revision 1 until the next save that compiles\n"),
            "{text}"
        );
        let state = session.shared.lock();
        assert_eq!(state.revision, 1, "the revision does not move");
        assert!(state.error.is_some(), "the app's poll hears of it");
        drop(state);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_package_that_compiles_is_served_as_the_next_revision_with_its_time_and_devices() {
        let demo = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../examples/Demo");
        let mut session = session(&demo);
        let phone = Device { name: "Pixel".into(), platform: "android".into() };
        let shared = session.shared.clone();
        let _open = shared.devices.poll(phone, IpAddr::V4(Ipv4Addr::LOCALHOST), Instant::now());
        session.rebuild("Reloaded");
        let text = said(&session);
        assert!(text.starts_with("› Reloaded in ") && text.contains(" · 1 device\n"), "{text}");
        assert_eq!(session.shared.lock().revision, 2);
        assert!(session.shared.lock().error.is_none());
    }
}
