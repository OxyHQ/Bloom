#!/usr/bin/env python3
"""Fail when any crates.io package in Cargo.lock is younger than the quarantine.

Cargo has no stable equivalent of bun's `minimumReleaseAge` (`--publish-time`
is still unstable), so the lockfile is checked after resolution instead.

Each crates.io lookup is retried on a transient failure (a dropped TLS
connection, a timeout, 429 or 5xx) with backoff, so one bad connection no
longer fails the job: `URLError: SSL UNEXPECTED_EOF_WHILE_READING` failed
Language packages on Bloom #1304 and #1255 (2026-12-01). A crate that is not
found, or a run of failures past the attempts, still fails it.

Usage: scripts/audit-crate-ages.py [Cargo.lock] [--days 7]
       scripts/audit-crate-ages.py --self-test
"""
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


def created_at(url, opener=urllib.request.urlopen, sleep=time.sleep):
    """The `created_at` of one crates.io version, retrying transient failures."""
    request = urllib.request.Request(url, headers={"User-Agent": "crate-age-audit"})
    for attempt in range(1, ATTEMPTS + 1):
        delay = BACKOFF_SECONDS[min(attempt, len(BACKOFF_SECONDS)) - 1]
        try:
            with opener(request, timeout=30) as response:
                return json.load(response)["version"]["created_at"]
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
    for package in packages:
        created = created_at(f"https://crates.io/api/v1/crates/{package['name']}/{package['version']}")
        published = datetime.datetime.fromisoformat(created.replace("Z", "+00:00"))
        if published > cutoff:
            too_new.append(f"{package['name']} {package['version']} ({created[:10]})")
        time.sleep(0.05)  # crates.io asks crawlers for at most a few requests a second

    print(f"{len(packages)} registry crates checked against a {days}-day quarantine")
    if too_new:
        print("Too new:\n  " + "\n  ".join(too_new))
        sys.exit(1)


if __name__ == "__main__":
    main()
