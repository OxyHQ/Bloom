#!/usr/bin/env python3
"""Fail when any crates.io package in Cargo.lock is younger than the quarantine.

Cargo has no stable equivalent of bun's `minimumReleaseAge` (`--publish-time`
is still unstable), so the lockfile is checked after resolution instead.

Each version's publish time is read from the crates.io sparse index
(index.crates.io, the files cargo itself reads: one per crate, every version's
`pubtime` in it), not from the crates.io API: the API's crawler policy is one
request a second, and one request per locked version answered 429 past every
retry (Language packages, 2026-12-11). A version the index gives no `pubtime`
is asked of the API.

Each lookup is retried on a transient failure (a dropped TLS connection, a
timeout, 429 or 5xx) with backoff, so one bad connection does not fail the
job: `URLError: SSL UNEXPECTED_EOF_WHILE_READING` failed Language packages on
Bloom #1304 and #1255 (2026-12-01). A crate that is not found, or a run of
failures past the attempts, still fails it.

Usage: scripts/audit-crate-ages.py [Cargo.lock] [--days 7]
       scripts/audit-crate-ages.py --self-test
"""
import concurrent.futures
import datetime
import http.client
import json
import socket
import sys
import time
import tomllib
import urllib.error
import urllib.request

ATTEMPTS = 6
BACKOFF_SECONDS = (2, 4, 8, 16, 32)
RETRY_AFTER_CAP_SECONDS = 60
TRANSIENT_HTTP = {408, 425, 429, 500, 502, 503, 504}


def fetch(url, read, opener=urllib.request.urlopen, sleep=time.sleep):
    """`read(response)` of one GET, retrying transient failures."""
    request = urllib.request.Request(url, headers={"User-Agent": "crate-age-audit"})
    for attempt in range(1, ATTEMPTS + 1):
        delay = BACKOFF_SECONDS[min(attempt, len(BACKOFF_SECONDS)) - 1]
        try:
            with opener(request, timeout=30) as response:
                return read(response)
        except urllib.error.HTTPError as error:
            if error.code not in TRANSIENT_HTTP or attempt == ATTEMPTS:
                raise
            asked = (error.headers or {}).get("Retry-After", "")
            if asked.isdigit():
                delay = max(delay, min(int(asked), RETRY_AFTER_CAP_SECONDS))
            failure = f"HTTP {error.code}"
        except (urllib.error.URLError, socket.timeout, ConnectionError,
                http.client.IncompleteRead, http.client.RemoteDisconnected) as error:
            if attempt == ATTEMPTS:
                raise
            failure = getattr(error, "reason", error)
        print(f"{url}: {failure}; attempt {attempt + 1} of {ATTEMPTS} in {delay} s", flush=True)
        sleep(delay)
    raise AssertionError("unreachable")


def created_at(url, opener=urllib.request.urlopen, sleep=time.sleep):
    """The `created_at` of one crates.io version, from the API."""
    return fetch(url, lambda response: json.load(response)["version"]["created_at"], opener, sleep)


def index_url(name):
    """The sparse index file of a crate: `1/a`, `2/ab`, `3/a/abc`, `se/rd/serde`."""
    name = name.lower()
    if len(name) <= 2:
        return f"https://index.crates.io/{len(name)}/{name}"
    if len(name) == 3:
        return f"https://index.crates.io/3/{name[0]}/{name}"
    return f"https://index.crates.io/{name[:2]}/{name[2:4]}/{name}"


def publish_times(name, opener=urllib.request.urlopen, sleep=time.sleep):
    """Every version of a crate and its `pubtime` (None where the index has none), from the sparse index."""
    def read(response):
        times = {}
        for line in response.read().decode("utf-8").splitlines():
            if line.strip():
                entry = json.loads(line)
                times[entry["vers"]] = entry.get("pubtime")
        return times
    return fetch(index_url(name), read, opener, sleep)


def self_test():
    import io
    import ssl
    import unittest

    class Response(io.BytesIO):
        def __enter__(self):
            return self

        def __exit__(self, *exc):
            return False

    url = "https://crates.io/api/v1/crates/serde/1.0.0"
    body = b'{"version": {"created_at": "2026-01-01T00:00:00Z"}}'

    def scripted(*outcomes):
        calls = []

        def opener(request, timeout):
            calls.append(timeout)
            outcome = outcomes[len(calls) - 1]
            if isinstance(outcome, BaseException):
                raise outcome
            return Response(outcome)
        return opener, calls

    def http_error(code, retry_after=None):
        headers = {"Retry-After": retry_after} if retry_after else {}
        return urllib.error.HTTPError(url, code, "x", headers, None)

    class Tests(unittest.TestCase):
        def test_a_dropped_tls_connection_is_retried(self):
            eof = urllib.error.URLError(ssl.SSLEOFError(8, "UNEXPECTED_EOF_WHILE_READING"))
            opener, calls = scripted(eof, socket.timeout("t"), body)
            slept = []
            self.assertEqual(created_at(url, opener, slept.append), "2026-01-01T00:00:00Z")
            self.assertEqual((len(calls), slept), (3, [2, 4]))

        def test_429_waits_for_retry_after_capped(self):
            opener, _ = scripted(http_error(429, "300"), body)
            slept = []
            created_at(url, opener, slept.append)
            self.assertEqual(slept, [RETRY_AFTER_CAP_SECONDS])

        def test_not_found_fails_at_once(self):
            opener, calls = scripted(http_error(404))
            with self.assertRaises(urllib.error.HTTPError):
                created_at(url, opener, lambda _: self.fail("slept"))
            self.assertEqual(len(calls), 1)

        def test_the_index_file_of_a_crate(self):
            self.assertEqual(
                [index_url(n) for n in ("a", "ab", "abc", "Serde")],
                ["https://index.crates.io/1/a", "https://index.crates.io/2/ab",
                 "https://index.crates.io/3/a/abc", "https://index.crates.io/se/rd/serde"])

        def test_the_index_gives_each_version_its_pubtime(self):
            lines = b'{"vers":"1.0.0","pubtime":"2026-01-01T00:00:00Z"}\n{"vers":"1.0.1"}\n'
            opener, _ = scripted(lines)
            self.assertEqual(publish_times("serde", opener, lambda _: None),
                             {"1.0.0": "2026-01-01T00:00:00Z", "1.0.1": None})

        def test_gives_up_after_the_attempts(self):
            opener, calls = scripted(*[http_error(503)] * ATTEMPTS)
            with self.assertRaises(urllib.error.HTTPError):
                created_at(url, opener, lambda _: None)
            self.assertEqual(len(calls), ATTEMPTS)

    result = unittest.TextTestRunner(stream=sys.stdout, verbosity=1).run(
        unittest.defaultTestLoader.loadTestsFromTestCase(Tests))
    sys.exit(0 if result.wasSuccessful() else 1)


def main():
    if "--self-test" in sys.argv:
        self_test()
    lock_path = next((a for a in sys.argv[1:] if not a.startswith("--")), "Cargo.lock")
    days = int(sys.argv[sys.argv.index("--days") + 1]) if "--days" in sys.argv else 7
    cutoff = datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(days=days)

    with open(lock_path, "rb") as handle:
        packages = [
            p for p in tomllib.load(handle)["package"]
            if p.get("source", "").startswith("registry+")
        ]

    too_new = []
    # The index's files are static (a CDN, not the API): read them a few at a time.
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        names = sorted({package["name"] for package in packages})
        indexes = dict(zip(names, pool.map(publish_times, names)))
    for package in packages:
        name, version = package["name"], package["version"]
        created = indexes[name].get(version)
        if created is None:
            created = created_at(f"https://crates.io/api/v1/crates/{name}/{version}")
            time.sleep(1)  # the API's crawler policy: at most one request a second
        published = datetime.datetime.fromisoformat(created.replace("Z", "+00:00"))
        if published > cutoff:
            too_new.append(f"{name} {version} ({created[:10]})")

    print(f"{len(packages)} registry crates checked against a {days}-day quarantine")
    if too_new:
        print("Too new:\n  " + "\n  ".join(too_new))
        sys.exit(1)


if __name__ == "__main__":
    main()
