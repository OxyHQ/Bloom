//! What the tests that run `bloom dev web` share: the binary, a server on a free port, a GET and a scratch app.
#![allow(dead_code)]

use std::fs;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpStream;
use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::time::{Duration, Instant};

pub fn bloom(dir: &Path, args: &[&str]) -> std::process::Output {
    Command::new(env!("CARGO_BIN_EXE_bloom")).current_dir(dir).args(args).output().unwrap()
}

/// `bloom dev web` on a free port, killed when dropped.
pub struct Dev {
    pub child: Child,
    pub port: u16,
}

impl Drop for Dev {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

/// `bloom dev web --port 0`: the server binds a port the system picks and says which. A port the test picked and let go
/// could be taken by another process (a parallel run) while the server compiled, before it bound it.
pub fn start(app: &Path) -> Dev {
    start_with(app, &[])
}

pub fn start_with(app: &Path, flags: &[&str]) -> Dev {
    let mut child = Command::new(env!("CARGO_BIN_EXE_bloom"))
        .current_dir(app)
        .args(["dev", "web", "--port", "0"])
        .args(flags)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .unwrap();
    let mut errors = child.stderr.take().unwrap();
    let mut lines = BufReader::new(child.stdout.take().unwrap());
    let started = Instant::now();
    let port = loop {
        let mut line = String::new();
        if lines.read_line(&mut line).unwrap() == 0 {
            let mut said = String::new();
            let _ = errors.read_to_string(&mut said);
            panic!("the server stopped before it listened: {said}");
        }
        if let Some(rest) = line.split("the page is at http://localhost:").nth(1) {
            break rest.split('/').next().and_then(|port| port.parse::<u16>().ok()).expect("the page's port");
        }
        assert!(started.elapsed() < Duration::from_secs(60), "the server did not start");
    };
    // What the server writes to stderr (a save's problems) is drained too, or a full pipe would stop it.
    std::thread::spawn(move || {
        let mut sink = Vec::new();
        let _ = errors.read_to_end(&mut sink);
    });
    // The rest of what it prints is not read: its pipe is drained by a thread.
    std::thread::spawn(move || {
        let mut sink = Vec::new();
        let _ = lines.read_to_end(&mut sink);
    });
    Dev { child, port }
}

/// One GET, `Connection: close`: the status line and the body.
pub fn get(port: u16, path: &str, host: &str) -> (String, String) {
    let mut stream = TcpStream::connect(("127.0.0.1", port)).unwrap();
    stream.set_read_timeout(Some(Duration::from_secs(20))).unwrap();
    write!(stream, "GET {path} HTTP/1.1\r\nHost: {host}\r\nConnection: close\r\n\r\n").unwrap();
    // A body may be a picture (an icon): read bytes, and keep the text of what is text.
    let mut bytes = Vec::new();
    stream.read_to_end(&mut bytes).unwrap();
    let text = String::from_utf8_lossy(&bytes);
    let (head, body) = text.split_once("\r\n\r\n").unwrap_or((&text, ""));
    (head.lines().next().unwrap_or("").to_string(), body.to_string())
}

pub fn app(name: &str) -> std::path::PathBuf {
    let dir = std::env::temp_dir().join(format!("bloom-dev-web-{name}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    let new = bloom(&dir, &["new", "Probe", "--template", "package-app"]);
    assert!(new.status.success(), "{}", String::from_utf8_lossy(&new.stderr));
    let app = dir.join("Probe");
    fs::remove_dir_all(app.join("Tests")).ok();
    let manifest = fs::read_to_string(app.join("Package.bloom")).unwrap();
    let kept: Vec<&str> = manifest.lines().filter(|l| !l.contains(".tests(")).collect();
    fs::write(app.join("Package.bloom"), kept.join("\n") + "\n").unwrap();
    app
}
