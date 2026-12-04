#!/usr/bin/env python3
import datetime
from contextlib import redirect_stdout
import email.utils
import gzip
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import re
import subprocess
import tempfile
import tarfile
import time
import sys
sys.dont_write_bytecode = True
import unittest
from unittest.mock import patch
import zipfile

spec = importlib.util.spec_from_file_location('downloads', Path(__file__).with_name('verified-android-downloads.py'))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


def artifact(body, filename='artifact.jar'):
    return {'filename': filename, 'primary': 'https://primary.invalid/artifact',
            'fallback': 'https://fallback.invalid/artifact', 'size': len(body),
            'sha256': hashlib.sha256(body).hexdigest()}


class VerifiedDownloads(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)

    def test_primary_success_never_calls_fallback(self):
        calls = []
        def transport(url, output):
            calls.append(url)
            output.write_bytes(b'official')
        path, route = module.fetch(artifact(b'official'), self.root, transport)
        self.assertEqual(path.read_bytes(), b'official')
        self.assertEqual(route, 'primary')
        self.assertEqual(calls, ['https://primary.invalid/artifact'])

    def test_transport_failure_uses_only_verified_fallback(self):
        calls = []
        def transport(url, output):
            calls.append(url)
            if 'primary' in url:
                output.write_bytes(b'partial')
                raise module.DownloadFailure('HTTP 504')
            self.assertFalse(output.exists())
            output.write_bytes(b'official')
        path, route = module.fetch(artifact(b'official'), self.root, transport)
        self.assertEqual(path.read_bytes(), b'official')
        self.assertEqual(route, 'official-fallback')
        self.assertEqual(len(calls), 2)

    def test_corrupt_primary_does_not_fall_back_or_publish(self):
        calls = []
        def transport(url, output):
            calls.append(url)
            output.write_bytes(b'corrupt!')
        with self.assertRaisesRegex(ValueError, 'Integrity'):
            module.fetch(artifact(b'official'), self.root, transport)
        self.assertEqual(len(calls), 1)
        self.assertFalse((self.root / 'artifact.jar').exists())

    def test_wrong_size_with_matching_digest_never_retries_or_falls_back(self):
        calls = []
        pin = artifact(b'official')
        pin['size'] += 1
        def transport(url, output):
            calls.append(url)
            output.write_bytes(b'official')
        with self.assertRaisesRegex(ValueError, 'Integrity'):
            module.fetch(pin, self.root, transport)
        self.assertEqual(calls, [pin['primary']])
        self.assertFalse((self.root / 'artifact.jar').exists())

    def test_corrupt_fallback_is_rejected(self):
        def transport(url, output):
            if 'primary' in url:
                raise module.DownloadFailure('HTTP 504')
            output.write_bytes(b'corrupt!')
        with self.assertRaisesRegex(ValueError, 'Integrity'):
            module.fetch(artifact(b'official'), self.root, transport)
        self.assertFalse((self.root / 'artifact.jar').exists())

    def test_transport_error_reports_status_without_sensitive_response(self):
        import subprocess
        result = subprocess.CompletedProcess([],22,stdout='504\n',stderr='signed-url-or-token')
        delays = []
        with patch.object(module.subprocess, 'run', return_value=result) as run:
            with self.assertRaisesRegex(module.DownloadFailure, r'curl 22, HTTP 504') as failure:
                module.download('https://official.invalid', self.root / 'artifact', sleep=delays.append)
            self.assertNotIn('signed-url', str(failure.exception))
            args = run.call_args.args[0]
            self.assertEqual(args[args.index('--max-time') + 1], '90')
            # One attempt per curl run: the backoff below is the only retry policy.
            self.assertNotIn('--retry', args)
            self.assertNotIn('--retry-all-errors', args)
            self.assertNotIn('--insecure', args)
            self.assertNotIn('-k', args)
        self.assertEqual(run.call_count, module.ATTEMPTS)
        self.assertEqual(delays, [2, 4, 8, 16, 32])

    def scripted(self, steps):
        """subprocess.run stand-in: each step is (curl exit, stdout, body or None)."""
        import subprocess
        calls = []
        def run(args, **_kwargs):
            code, stdout, body = steps[len(calls)]
            calls.append(args)
            if body is not None:
                Path(args[args.index('--output') + 1]).write_bytes(body)
            return subprocess.CompletedProcess(args, code, stdout=stdout, stderr='')
        return run, calls

    def test_exit_zero_without_a_file_is_retried_not_trusted(self):
        # Jobs 138058057372 and 138063112723: curl exited 0 and the file it was
        # told to write did not exist, so verify() raised FileNotFoundError.
        run, calls = self.scripted([(0, '200\n', None), (0, '200\n', b'official')])
        delays = []
        output = self.root / 'artifact.jar'
        with patch.object(module.subprocess, 'run', side_effect=run):
            module.download('https://official.invalid', output, sleep=delays.append)
        self.assertEqual(len(calls), 2)
        self.assertEqual(delays, [2])
        self.assertEqual(output.read_bytes(), b'official')

    def test_exit_zero_with_an_empty_body_is_retried_not_an_integrity_failure(self):
        run, calls = self.scripted([(0, '200\n', b''), (0, '200\n', b'official')])
        with patch.object(module.subprocess, 'run', side_effect=run):
            path, route = module.fetch(artifact(b'official'), self.root,
                                       lambda url, output: module.download(url, output, sleep=lambda _: None))
        self.assertEqual((len(calls), route, path.read_bytes()), (2, 'primary', b'official'))

    def test_exit_zero_without_a_file_every_time_is_a_transport_failure(self):
        run, calls = self.scripted([(0, '200\n', None)] * module.ATTEMPTS)
        with patch.object(module.subprocess, 'run', side_effect=run):
            with self.assertRaisesRegex(module.DownloadFailure, 'curl 0 wrote no body, HTTP 200'):
                module.download('https://official.invalid', self.root / 'artifact', sleep=lambda _: None)
        self.assertEqual(len(calls), module.ATTEMPTS)

    def test_rate_limit_honours_retry_after_within_its_cap(self):
        later = email.utils.format_datetime(datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(seconds=50), usegmt=True)
        run, calls = self.scripted([(22, '429\n7', None), (22, '429\n1', None), (22, '503\n' + later, None),
                                    (22, '429\n86400', None), (0, '200\n', b'official')])
        delays = []
        with patch.object(module.subprocess, 'run', side_effect=run):
            module.download('https://official.invalid', self.root / 'artifact', sleep=delays.append)
        self.assertEqual(len(calls), 5)
        # Longer of the backoff and Retry-After (seconds or a date), at most 120 s.
        self.assertEqual(delays[:2], [7, 4])
        self.assertTrue(45 <= delays[2] <= 50, delays)
        self.assertEqual(delays[3], module.RETRY_AFTER_CAP_SECONDS)

    def test_github_rate_limit_403_is_retried_until_its_reset(self):
        reset = str(int(time.time()) + 30)
        run, calls = self.scripted([(22, f'403\n\n0\n{reset}', None), (22, '403\n5\n\n', None),
                                    (0, '200\n', b'official')])
        delays = []
        with patch.object(module.subprocess, 'run', side_effect=run):
            module.download('https://official.invalid', self.root / 'artifact', sleep=delays.append)
        self.assertEqual(len(calls), 3)
        self.assertTrue(28 <= delays[0] <= 30, delays)
        self.assertEqual(delays[1], 5)

    def test_retries_stop_at_the_time_budget(self):
        now = [0.0]
        def sleep(seconds):
            now[0] += seconds
        run, calls = self.scripted([(22, '429\n120', None)] * module.ATTEMPTS)
        with patch.object(module.subprocess, 'run', side_effect=run):
            with self.assertRaisesRegex(module.DownloadFailure, 'HTTP 429'):
                module.download('https://official.invalid', self.root / 'artifact', sleep=sleep, clock=lambda: now[0])
        # 120 + 120 + 120 s fit the 420 s budget; a fourth wait would not.
        self.assertEqual(len(calls), 4)
        self.assertLessEqual(now[0], module.RETRY_BUDGET_SECONDS)

    def test_permanent_failures_are_not_retried(self):
        for code, stdout in [(22, '404\n'), (22, '403\n'), (60, '000\n')]:
            with self.subTest(code=code, stdout=stdout):
                run, calls = self.scripted([(code, stdout, None)])
                with patch.object(module.subprocess, 'run', side_effect=run):
                    with self.assertRaises(module.DownloadFailure):
                        module.download('https://official.invalid', self.root / 'artifact', sleep=self.fail)
                self.assertEqual(len(calls), 1)

    def test_missing_primary_then_corrupt_fallback_is_rejected(self):
        run, calls = self.scripted([(22, '404\n', None), (0, '200\n', b'corrupt!')])
        with patch.object(module.subprocess, 'run', side_effect=run):
            with self.assertRaisesRegex(ValueError, 'Integrity'):
                module.fetch(artifact(b'official'), self.root)
        self.assertEqual(len(calls), 2)
        self.assertEqual(list(self.root.iterdir()), [])

    def test_robolectric_cache_is_saved_under_the_path_it_is_restored_from(self):
        # actions/cache versions an entry by the path text: `$HOME/.m2` and
        # `~/.m2` are different entries, and the restore never found the save.
        github = Path(__file__).parents[1]
        # The warm job saves in validate.yml; the android job restores in its action.
        workflow = (github / 'workflows' / 'validate.yml').read_text()
        action = (github / 'actions' / 'android-native-check' / 'action.yml').read_text()
        restored = re.findall(r'path: (\S*android-all-instrumented)$', action, re.M)
        saved = re.findall(r"paths=(\S*android-all-instrumented)'?$", workflow, re.M)
        self.assertTrue(restored and saved)
        self.assertEqual(set(restored) | set(saved), {'~/.m2/repository/org/robolectric/android-all-instrumented'})

    def test_kotlin_cache_is_saved_under_the_path_it_is_restored_and_read_from(self):
        github = Path(__file__).parents[1]
        workflow = (github / 'workflows' / 'validate.yml').read_text()
        action = (github / 'actions' / 'android-native-check' / 'action.yml').read_text()
        restored = re.findall(r'path: (\S*bloom-verified-kotlin)$', action, re.M)
        saved = re.findall(r"paths=(\S*bloom-verified-kotlin)'?$", workflow, re.M)
        filled = re.findall(r'kotlin-cache --directory (\S+)$', workflow, re.M)
        read = re.findall(r'--cache (\S+)$', action, re.M)
        self.assertTrue(restored and saved and filled and len(read) == 3)
        self.assertEqual(set(restored) | set(saved) | set(filled) | set(read), {'~/.cache/bloom-verified-kotlin'})

    def test_probe_retries_transient_failures_but_not_its_healthy_refusal(self):
        import subprocess
        with patch.object(module.subprocess, 'run', return_value=subprocess.CompletedProcess([], 63, stdout='200', stderr='')) as run:
            module.primary_available('https://official.invalid')
        args = run.call_args.args[0]
        self.assertEqual(args[args.index('--retry') + 1], '3')
        self.assertNotIn('--retry-all-errors', args)
        self.assertNotIn('--retry-delay', args)

    def test_robolectric_runtimes_are_verified_into_the_local_repository(self):
        bodies = {}
        pins = {}
        for version in module.ROBOLECTRIC_RUNTIMES:
            for extension in ('pom', 'jar'):
                body = f'{version}.{extension}'.encode()
                name = f'android-all-instrumented-{version}.{extension}'
                pin = artifact(body, name)
                pin['primary'] = f'https://primary.invalid/{name}'
                pins[f'android-all-instrumented-{version}-{extension}'] = pin
                bodies[pin['primary']] = body
        calls = []
        def transport(url, output):
            calls.append(url)
            output.write_bytes(bodies[url])
        with patch.dict(module.MANIFEST, pins):
            module.prepare_robolectric(self.root, transport)
            self.assertEqual(len(calls), 6)
            for version in module.ROBOLECTRIC_RUNTIMES:
                module_dir = self.root / f'org/robolectric/android-all-instrumented/{version}'
                jar = module_dir / f'android-all-instrumented-{version}.jar'
                self.assertEqual(jar.read_bytes(), f'{version}.jar'.encode())
                self.assertEqual((module_dir / (jar.name + '.sha512')).read_text(),
                                 hashlib.sha512(jar.read_bytes()).hexdigest())
                self.assertEqual(sorted(p.name for p in module_dir.iterdir()),
                                 sorted([jar.name, jar.name + '.sha512', jar.name[:-3] + 'pom', jar.name[:-3] + 'pom.sha512']))
            # A verified repository (the Actions cache) is used as it is.
            calls.clear()
            module.prepare_robolectric(self.root, transport)
            self.assertEqual(calls, [])
            # A corrupt jar is fetched again, not trusted.
            first = module.ROBOLECTRIC_RUNTIMES[0]
            corrupt = self.root / f'org/robolectric/android-all-instrumented/{first}/android-all-instrumented-{first}.jar'
            corrupt.write_bytes(b'truncated')
            module.prepare_robolectric(self.root, transport)
            self.assertEqual(calls, [f'https://primary.invalid/android-all-instrumented-{first}.jar'])
            self.assertEqual(corrupt.read_bytes(), f'{first}.jar'.encode())

    def test_robolectric_pins_are_the_maven_central_runtimes(self):
        for version in module.ROBOLECTRIC_RUNTIMES:
            for extension in ('pom', 'jar'):
                pin = module.MANIFEST[f'android-all-instrumented-{version}-{extension}']
                path = f'org/robolectric/android-all-instrumented/{version}/android-all-instrumented-{version}.{extension}'
                self.assertEqual(pin['primary'], f'https://repo.maven.apache.org/maven2/{path}')
                self.assertEqual(pin['fallback'], f'https://maven-central.storage-download.googleapis.com/maven2/{path}')

    def test_probe_treats_only_success_or_bounded_healthy_body_as_available(self):
        import subprocess
        for code, status, available in [(0,'206',True),(63,'200',True),(22,'504',False),(28,'000',False),(0,'404',False),(63,'302',False),(63,'504',False)]:
            with self.subTest(code=code,status=status), patch.object(module.subprocess,'run',return_value=subprocess.CompletedProcess([],code,stdout=status,stderr='')):
                self.assertEqual(module.primary_available('https://official.invalid'), available)

    def test_healthy_gradle_keeps_action_cache_and_does_not_download(self):
        argv=['helper','gradle','--version','9.4.1','--directory',str(self.root)]
        with patch.object(sys,'argv',argv), patch.object(module,'primary_available',return_value=True), patch.object(module,'install_gradle') as install:
            module.main()
            install.assert_not_called()

    def test_wrong_kotlin_version_is_rejected_before_download(self):
        argv=['helper','kotlin','--version','2.3.0','--directory',str(self.root)]
        with patch.object(sys,'argv',argv), patch.object(module,'prepare_kotlin') as prepare:
            with self.assertRaisesRegex(ValueError,'existing Kotlin compiler'):
                module.main()
            prepare.assert_not_called()

    def test_cleanup_removes_only_own_init_and_handles_unset_home(self):
        home = self.root / 'home'
        init = home / 'init.d/bloom-verified-kotlin-2.2.0.init.gradle'
        init.parent.mkdir(parents=True)
        init.write_text('owned')
        other = init.with_name('other.init.gradle')
        other.write_text('unrelated')
        argv=['helper','cleanup','--directory',str(self.root)]
        with patch.object(sys,'argv',argv), patch.dict(module.os.environ,{'GRADLE_USER_HOME':str(home)}):
            module.main()
        self.assertFalse(init.exists())
        self.assertEqual(other.read_text(),'unrelated')
        with patch.object(sys,'argv',argv), patch.dict(module.os.environ,{},clear=True):
            module.main()

    def test_unknown_gradle_version_cannot_download(self):
        with self.assertRaisesRegex(ValueError, 'existing Android matrix'):
            module.install_gradle('9.5', self.root, lambda *_: self.fail('downloaded'))

    def test_archive_version_must_match(self):
        archive = io.BytesIO()
        with zipfile.ZipFile(archive, 'w') as zipped:
            zipped.writestr('gradle-8.3/bin/gradle', '#!/bin/sh\necho "Gradle 9.4.1"\n')
        data = archive.getvalue()
        with patch.dict(module.MANIFEST, {'gradle-8.3': artifact(data, 'gradle-8.3-bin.zip')}):
            with self.assertRaisesRegex(ValueError, 'version does not match'):
                module.install_gradle('8.3', self.root, lambda _, output: output.write_bytes(data))

    def test_hermes_normal_route_and_unrecognized_version_do_not_override(self):
        rn = self.root / 'rn'
        (rn / 'sdks').mkdir(parents=True)
        version = rn / 'sdks/.hermesv1version'
        version.write_text('hermes-v260318099.0.5')
        self.assertIsNone(module.prepare_hermes(self.root / 'output', rn, lambda *_: self.fail('downloaded'), probe=lambda _: True))
        version.write_text('different-tag')
        with self.assertRaisesRegex(ValueError, 'Only the installed Hermes'):
            module.prepare_hermes(self.root / 'output', rn, lambda *_: self.fail('downloaded'), probe=lambda _: False)

    def test_hermes_verified_tree_and_cleanup_leave_other_files(self):
        rn = self.root / 'rn'
        (rn / 'sdks').mkdir(parents=True)
        (rn / 'sdks/.hermesv1version').write_text('hermes-v260318099.0.5')
        archive = io.BytesIO()
        with tarfile.open(fileobj=archive, mode='w:gz') as tar:
            member = tarfile.TarInfo('meta-hermes-9a115f1/CMakeLists.txt')
            member.size = 5
            tar.addfile(member, io.BytesIO(b'build'))
        data = archive.getvalue()
        pin = {**module.MANIFEST['hermes-v260318099.0.5'], **artifact(data, 'hermes.tar.gz')}
        def fallback(url, output):
            self.assertNotIn('primary', url)
            output.write_bytes(data)
        directory = self.root / 'output'
        with patch.dict(module.MANIFEST, {'hermes-v260318099.0.5': pin}):
            tree = module.prepare_hermes(directory, rn, fallback, probe=lambda _: False)
        self.assertEqual((tree / 'CMakeLists.txt').read_text(), 'build')
        (directory / 'unrelated').write_text('keep')
        with patch.object(sys, 'argv', ['helper', 'cleanup-hermes', '--directory', str(directory)]):
            module.main()
        self.assertFalse(tree.exists())
        self.assertEqual((directory / 'unrelated').read_text(), 'keep')

    def test_hermes_archive_escape_rejected_before_extraction(self):
        rn = self.root / 'rn'
        (rn / 'sdks').mkdir(parents=True)
        (rn / 'sdks/.hermesv1version').write_text('hermes-v260318099.0.5')
        for name, kind in [('meta-hermes-9a115f1/../../escape', tarfile.REGTYPE), ('meta-hermes-9a115f1/link', tarfile.SYMTYPE), ('different-root/CMakeLists.txt', tarfile.REGTYPE)]:
            with self.subTest(name=name):
                archive = io.BytesIO()
                with tarfile.open(fileobj=archive, mode='w:gz') as tar:
                    member = tarfile.TarInfo(name)
                    member.type = kind
                    member.linkname = '/outside'
                    tar.addfile(member)
                data = archive.getvalue()
                pin = {**module.MANIFEST['hermes-v260318099.0.5'], **artifact(data, 'hermes.tar.gz')}
                with patch.dict(module.MANIFEST, {'hermes-v260318099.0.5': pin}):
                    with self.assertRaisesRegex(ValueError, 'Unexpected Hermes archive'):
                        module.prepare_hermes(self.root / 'output', rn, lambda _, out: out.write_bytes(data), probe=lambda _: False)
                self.assertFalse((self.root / 'output/source').exists())


    def test_all_observed_kotlin_versions_are_exclusive_and_cleanup_independent(self):
        home = self.root / 'home'
        pins = {}
        for version in ('2.2.0', '2.2.10', '2.2.21'):
            for suffix, key in [('jar', 'kotlin-compiler-embeddable'), ('pom', 'kotlin-pom')]:
                pins[f'{key}-{version}'] = artifact(f'{version}-{suffix}'.encode(), f'kotlin-compiler-embeddable-{version}.{suffix}')
        def transport(url, output):
            if 'primary' in url:
                raise module.DownloadFailure('HTTP 504')
            version = output.name.removeprefix('kotlin-compiler-embeddable-').rsplit('.', 1)[0]
            output.write_bytes(f'{version}-{output.suffix[1:]}'.encode())
        with patch.dict(module.MANIFEST, pins):
            for version in ('2.2.0', '2.2.10', '2.2.21'):
                module.prepare_kotlin(self.root / 'repo', home, transport, probe=lambda _: False, version=version)
                init = home / f'init.d/bloom-verified-kotlin-{version}.init.gradle'
                self.assertIn(f"includeVersion('org.jetbrains.kotlin', 'kotlin-compiler-embeddable', '{version}')", init.read_text())
            module.prepare_kotlin(self.root / 'repo', home, transport, probe=lambda _: True, version='2.2.0')
            self.assertFalse((home / 'init.d/bloom-verified-kotlin-2.2.0.init.gradle').exists())
            self.assertTrue((home / 'init.d/bloom-verified-kotlin-2.2.10.init.gradle').exists())
        with patch.object(sys,'argv',['helper','cleanup','--directory',str(self.root)]), patch.dict(module.os.environ,{'GRADLE_USER_HOME':str(home)}):
            module.main()
        self.assertFalse((home / 'init.d/bloom-verified-kotlin-2.2.10.init.gradle').exists())
        self.assertFalse((home / 'init.d/bloom-verified-kotlin-2.2.21.init.gradle').exists())

    def test_exact_kotlin_repository_only_after_fallback_and_cleared_on_recovery(self):
        jar, pom = b'jar', b'original-pom-with-dependencies'
        pins = {'kotlin-compiler-embeddable-2.2.0': artifact(jar, 'kotlin-compiler-embeddable-2.2.0.jar'),
                'kotlin-pom-2.2.0': artifact(pom, 'kotlin-compiler-embeddable-2.2.0.pom')}
        home = self.root / 'gradle-home'
        def fallback(url, output):
            if 'primary' in url:
                raise module.DownloadFailure('HTTP 504')
            output.write_bytes(pom if output.suffix == '.pom' else jar)
        with patch.dict(module.MANIFEST, pins):
            module.prepare_kotlin(self.root / 'artifacts', home, fallback, probe=lambda _: False)
            init = home / 'init.d/bloom-verified-kotlin-2.2.0.init.gradle'
            text = init.read_text()
            self.assertIn("includeVersion('org.jetbrains.kotlin', 'kotlin-compiler-embeddable', '2.2.0')", text)
            self.assertNotIn('includeGroup', text)
            copied = self.root / 'artifacts/maven/org/jetbrains/kotlin/kotlin-compiler-embeddable/2.2.0'
            self.assertEqual((copied / pins['kotlin-pom-2.2.0']['filename']).read_bytes(), pom)
            module.prepare_kotlin(self.root / 'artifacts', home, lambda *_: self.fail('healthy transport downloaded'), probe=lambda _: True)
            self.assertFalse(init.exists())

    def kotlin_pins(self):
        pins = {}
        for version in ('2.2.0', '2.2.10', '2.2.21'):
            for suffix, key in [('jar', 'kotlin-compiler-embeddable'), ('pom', 'kotlin-pom')]:
                pins[f'{key}-{version}'] = artifact(f'{version}-{suffix}'.encode(), f'kotlin-compiler-embeddable-{version}.{suffix}')
        return pins

    def test_a_cached_kotlin_copy_installs_with_no_network(self):
        # Bloom #1156 and #1183: Maven Central answered the probe with 429 and the
        # fallback rate-limited too. A verified cached copy needs neither.
        pins = self.kotlin_pins()
        cache, home = self.root / 'cache', self.root / 'home'
        cache.mkdir()
        for name in ('kotlin-compiler-embeddable-2.2.10', 'kotlin-pom-2.2.10'):
            (cache / pins[name]['filename']).write_bytes(b'2.2.10-' + pins[name]['filename'].rsplit('.', 1)[1].encode())
        with patch.dict(module.MANIFEST, pins):
            route = module.prepare_kotlin(self.root / 'repo', home, lambda *_: self.fail('downloaded'),
                                          probe=lambda _: self.fail('probed'), version='2.2.10', cache=cache)
        self.assertEqual(route, 'cache')
        init = (home / 'init.d/bloom-verified-kotlin-2.2.10.init.gradle').read_text()
        self.assertIn("includeVersion('org.jetbrains.kotlin', 'kotlin-compiler-embeddable', '2.2.10')", init)
        module_dir = self.root / 'repo/maven/org/jetbrains/kotlin/kotlin-compiler-embeddable/2.2.10'
        self.assertEqual((module_dir / 'kotlin-compiler-embeddable-2.2.10.jar').read_bytes(), b'2.2.10-jar')
        self.assertEqual((module_dir / 'kotlin-compiler-embeddable-2.2.10.pom').read_bytes(), b'2.2.10-pom')

    def test_the_kotlin_repository_sits_next_to_the_builds_own(self):
        # Bloom #1259: #1244 added it to every project, so a project relying on
        # settings-level google()/mavenCentral() was left with it alone.
        pins = self.kotlin_pins()
        cache, home = self.root / 'cache', self.root / 'home'
        cache.mkdir()
        for name in ('kotlin-compiler-embeddable-2.2.10', 'kotlin-pom-2.2.10'):
            (cache / pins[name]['filename']).write_bytes(b'2.2.10-' + pins[name]['filename'].rsplit('.', 1)[1].encode())
        with patch.dict(module.MANIFEST, pins):
            module.prepare_kotlin(self.root / 'repo', home, lambda *_: self.fail('downloaded'),
                                  probe=lambda _: self.fail('probed'), version='2.2.10', cache=cache)
        init = (home / 'init.d/bloom-verified-kotlin-2.2.10.init.gradle').read_text()
        self.assertIn('beforeSettings { settings -> bloomverifiedkotlin2210(settings.dependencyResolutionManagement.repositories) }', init)
        self.assertIn('if (!project.repositories.isEmpty()', init)
        self.assertNotIn('allprojects', init)

    def test_the_kotlin_init_check_runs_both_shapes_and_fails_on_a_lost_repository(self):
        home, work = self.root / 'home', self.root / 'check'
        self.assertEqual(module.check_kotlin_init(home, work, run=lambda *_a, **_k: self.fail('ran Gradle')), [])
        (home / 'init.d').mkdir(parents=True)
        (home / 'init.d/bloom-verified-kotlin-2.2.10.init.gradle').write_text('// generated')
        calls = []
        def gradle(command, env, **_):
            calls.append(command[command.index('--project-dir') + 1])
            self.assertEqual(env['GRADLE_USER_HOME'], str(home))
            out = 'RESOLVED probe-1.0.jar\nRESOLVED kotlin-compiler-embeddable-2.2.10.jar\n'
            return subprocess.CompletedProcess(command, 0, out, '')
        self.assertEqual(module.check_kotlin_init(home, work, run=gradle), ['2.2.10'])
        self.assertEqual([Path(c).name for c in calls], ['settings-repositories', 'project-repositories'])
        self.assertIn('dependencyResolutionManagement', (work / 'settings-repositories/settings.gradle').read_text())
        self.assertTrue((work / 'project-repositories/build.gradle').read_text().startswith('repositories {'))
        self.assertIn("kotlin2210 'org.jetbrains.kotlin:kotlin-compiler-embeddable:2.2.10'", (work / 'settings-repositories/build.gradle').read_text())
        lost = lambda command, **_: subprocess.CompletedProcess(command, 1, '', 'Could not find org.bloom.check:probe:1.0.')
        with self.assertRaises(SystemExit) as raised, redirect_stdout(io.StringIO()):
            module.check_kotlin_init(home, work, run=lost)
        self.assertIn('settings repositories lost its own repositories', str(raised.exception))
        partial = lambda command, **_: subprocess.CompletedProcess(command, 0, 'RESOLVED probe-1.0.jar\n', '')
        with self.assertRaises(SystemExit) as raised, redirect_stdout(io.StringIO()):
            module.check_kotlin_init(home, work, run=partial)
        self.assertIn('missing: kotlin-compiler-embeddable-2.2.10.jar', str(raised.exception))

    def test_a_corrupt_cached_kotlin_copy_fails_and_never_downloads(self):
        pins = self.kotlin_pins()
        cache = self.root / 'cache'
        cache.mkdir()
        (cache / 'kotlin-compiler-embeddable-2.2.0.jar').write_bytes(b'2.2.0-jaR')
        (cache / 'kotlin-compiler-embeddable-2.2.0.pom').write_bytes(b'2.2.0-pom')
        with patch.dict(module.MANIFEST, pins), self.assertRaisesRegex(ValueError, 'Integrity check failed'):
            module.prepare_kotlin(self.root / 'repo', self.root / 'home', lambda *_: self.fail('downloaded'),
                                  probe=lambda _: self.fail('probed'), cache=cache)

    def test_a_partial_kotlin_cache_takes_the_usual_route(self):
        pins = self.kotlin_pins()
        cache = self.root / 'cache'
        cache.mkdir()
        (cache / 'kotlin-compiler-embeddable-2.2.0.jar').write_bytes(b'2.2.0-jar')  # no POM
        with patch.dict(module.MANIFEST, pins):
            route = module.prepare_kotlin(self.root / 'repo', self.root / 'home', lambda *_: self.fail('downloaded'),
                                          probe=lambda _: True, cache=cache)
        self.assertEqual(route, 'primary-available')

    def test_the_warm_job_fills_every_pinned_kotlin_artifact_verified(self):
        pins = self.kotlin_pins()
        def transport(url, output):
            if 'primary' in url:
                raise module.DownloadFailure('HTTP 429')
            version = output.name.removeprefix('kotlin-compiler-embeddable-').rsplit('.', 1)[0]
            output.write_bytes(f'{version}-{output.suffix[1:]}'.encode())
        with patch.dict(module.MANIFEST, pins):
            module.fill_kotlin_cache(self.root / 'cache', transport)
            for version in ('2.2.0', '2.2.10', '2.2.21'):
                self.assertIsNotNone(module.cached_kotlin(self.root / 'cache', version))

    def test_the_kotlin_cache_key_follows_the_pins(self):
        pins = self.kotlin_pins()
        with patch.dict(module.MANIFEST, pins):
            key = module.kotlin_cache_key()
            self.assertTrue(key.startswith('kotlin-compiler-2.2.0_2.2.10_2.2.21-'), key)
            pins['kotlin-pom-2.2.21'] = artifact(b'another', 'kotlin-compiler-embeddable-2.2.21.pom')
            with patch.dict(module.MANIFEST, pins):
                self.assertNotEqual(module.kotlin_cache_key(), key)

    def test_the_github_api_gets_the_token_from_a_header_file_only(self):
        import subprocess
        seen = []
        def run(args, **_kwargs):
            header = [a for a in args if a.startswith('@')]
            seen.append((args, Path(header[0][1:]).read_text() if header else None))
            Path(args[args.index('--output') + 1]).write_bytes(b'official')
            return subprocess.CompletedProcess(args, 0, stdout='200\n', stderr='')
        with patch.object(module.subprocess, 'run', side_effect=run), \
             patch.dict(module.os.environ, {'GITHUB_TOKEN': 'ghs_secret'}):
            module.download('https://api.github.com/repos/JetBrains/kotlin/releases/assets/1', self.root / 'a.jar')
            module.download('https://repo1.maven.org/maven2/x.pom', self.root / 'x.pom')
        (github_args, github_header), (maven_args, maven_header) = seen
        self.assertEqual(github_header, 'Authorization: Bearer ghs_secret\n')
        self.assertFalse(any('ghs_secret' in arg for arg in github_args))
        self.assertIsNone(maven_header)
        self.assertFalse(any('ghs_secret' in arg for arg in maven_args))
        # The header file does not outlive the download.
        self.assertFalse(Path([a for a in github_args if a.startswith('@')][0][1:]).exists())


class TreeSitterCli(unittest.TestCase):
    # Bloom #1259: tree-sitter-cli's npm install script fetched its binary with no
    # retry, got HTTP 618, and failed Language packages, ejecting the PR.
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.binary = b'\x7fELF tree-sitter 0.27.2'
        self.archive = gzip.compress(self.binary)
        pin = artifact(self.archive, 'tree-sitter-linux-x64.gz')
        pin.update(binary_size=len(self.binary), binary_sha256=hashlib.sha256(self.binary).hexdigest())
        patcher = patch.dict(module.MANIFEST, {module.TREE_SITTER: pin})
        patcher.start()
        self.addCleanup(patcher.stop)

    def x64(self):
        return 'x86_64'

    def test_a_miss_downloads_after_retrying_then_extracts_and_verifies(self):
        calls = []
        def transport(url, destination):
            calls.append(url)
            if 'primary' in url:
                raise module.DownloadFailure('HTTP 618')
            destination.write_bytes(self.archive)
        with redirect_stdout(io.StringIO()):
            binary = module.prepare_tree_sitter(self.root / 'cache', transport, machine=self.x64)
        self.assertEqual(calls, ['https://primary.invalid/artifact', 'https://fallback.invalid/artifact'])
        self.assertEqual(binary.read_bytes(), self.binary)
        self.assertTrue(binary.stat().st_mode & 0o100)
        self.assertEqual(sorted(p.name for p in (self.root / 'cache').iterdir()), ['tree-sitter'])

    def test_a_cached_copy_is_used_with_no_network(self):
        cache = self.root / 'cache'
        cache.mkdir()
        (cache / 'tree-sitter').write_bytes(self.binary)
        with redirect_stdout(io.StringIO()) as out:
            binary = module.prepare_tree_sitter(cache, lambda *_: self.fail('downloaded'), machine=self.x64)
        self.assertEqual(binary, cache / 'tree-sitter')
        self.assertIn('verified copy from the Actions cache', out.getvalue())

    def test_a_corrupt_cached_copy_fails_and_never_downloads(self):
        cache = self.root / 'cache'
        cache.mkdir()
        (cache / 'tree-sitter').write_bytes(b'tampered')
        with self.assertRaises(ValueError):
            module.prepare_tree_sitter(cache, lambda *_: self.fail('downloaded'), machine=self.x64)

    def test_a_binary_that_does_not_match_its_pin_is_never_installed(self):
        def transport(url, destination):
            destination.write_bytes(self.archive)
        module.MANIFEST[module.TREE_SITTER]['binary_sha256'] = '0' * 64
        with self.assertRaises(ValueError), redirect_stdout(io.StringIO()):
            module.prepare_tree_sitter(self.root / 'cache', transport, machine=self.x64)
        self.assertFalse((self.root / 'cache/tree-sitter').exists())

    def test_other_machines_keep_the_npm_route(self):
        with redirect_stdout(io.StringIO()):
            self.assertIsNone(module.prepare_tree_sitter(self.root / 'cache', lambda *_: self.fail('downloaded'), machine=lambda: 'aarch64'))

    def test_the_cache_key_follows_the_pins(self):
        key = module.tree_sitter_cache_key()
        self.assertTrue(key.startswith('tree-sitter-0.27.2-linux-x64-'))
        module.MANIFEST[module.TREE_SITTER]['sha256'] = '1' * 64
        self.assertNotEqual(module.tree_sitter_cache_key(), key)

    def test_the_wrapper_pins_the_same_release(self):
        # The npm route (local runs, other machines) and the pinned binary are one release.
        scripts = Path(__file__).resolve().parents[2] / 'packages/tree-sitter-bloom/scripts'
        version = module.TREE_SITTER.split('-')[2]
        for script in ('tree-sitter.mjs', 'parse-repo.mjs'):
            self.assertIn(f"'tree-sitter-cli@{version}'", (scripts / script).read_text())
        pinned = json.loads(Path(module.__file__).with_suffix('.json').read_text())[module.TREE_SITTER]
        self.assertIn(f'/v{version}/', pinned['primary'])


class RobolectricTestsUseCachedRuntimes(unittest.TestCase):
    """Every Robolectric test pins an SDK whose runtime the verified cache holds.
    An unpinned test runs on the target SDK's runtime, which no cache entry has,
    so Robolectric downloads it from Maven Central inside the test and a dropped
    connection fails the job (AvatarLoopsTest, Bloom #1272, 2026-12-01)."""

    # android-all-instrumented's Android version, as in ROBOLECTRIC_RUNTIMES, to its API level.
    API_LEVELS = {'11': 30, '12': 31, '13': 33, '14': 34, '15': 35, '16': 36}

    def test_every_robolectric_test_pins_a_cached_sdk(self):
        import re
        root = Path(__file__).resolve().parents[2]
        cached = {self.API_LEVELS[v.split('-')[0]] for v in module.ROBOLECTRIC_RUNTIMES}
        files = [p for top in ('android/src', 'scripts/native-check')
                 for p in (root / top).rglob('*.kt') if 'RobolectricTestRunner::class' in p.read_text()]
        self.assertGreaterEqual(len(files), 7, 'the scan found fewer Robolectric tests than exist')
        for path in files:
            text = path.read_text()
            name = path.relative_to(root)
            pins = [int(n) for group in re.findall(r'@Config\([^)]*sdk\s*=\s*\[([^\]]*)\]', text)
                    for n in re.findall(r'\d+', group)]
            header = text[text.index('RobolectricTestRunner::class'):]
            class_level = re.search(r'@Config\([^)]*sdk\s*=', header[:header.index('class ')]) is not None
            tests = len(re.findall(r'@Test\b', text))
            pinned_tests = len(re.findall(r'@Test\b[^\n]*@Config\([^)]*sdk\s*=|@Config\([^)]*sdk\s*=[^\n]*\n\s*@Test\b', text))
            self.assertTrue(class_level or pinned_tests == tests,
                            f'{name}: pin @Config(sdk = [...]) on the class or every test')
            self.assertTrue(pins and set(pins) <= cached,
                            f'{name}: SDK {sorted(set(pins) - cached) or "none"} is not in the verified cache {sorted(cached)}')


class RealCurlTransport(unittest.TestCase):
    """Exercise curl itself against a local HTTPS server, not a mocked retry loop."""
    def setUp(self):
        import http.server
        import socket
        import ssl
        import struct
        import subprocess
        import threading
        import time
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        self.cert = self.root / 'cert.pem'
        key = self.root / 'key.pem'
        subprocess.run(['openssl', 'req', '-x509', '-newkey', 'rsa:2048', '-nodes',
                        '-days', '1', '-subj', '/CN=localhost', '-addext',
                        'subjectAltName=DNS:localhost', '-keyout', str(key), '-out', str(self.cert)],
                       check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        self.requests = 0
        self.mode = 'recover'
        self.payload = b'verified complete artifact'
        test = self
        class Handler(http.server.BaseHTTPRequestHandler):
            def log_message(self, *_args):
                pass
            def do_GET(self):
                test.requests += 1
                if test.mode == 'missing':
                    self.send_error(404)
                    return
                if test.mode == 'rate-limited' and test.requests < 3:
                    self.send_response(429)
                    self.send_header('Retry-After', '3')
                    self.send_header('Content-Length', '0')
                    self.end_headers()
                    return
                if test.mode == 'reset' or (test.mode == 'recover' and test.requests == 1):
                    self.send_response(200)
                    self.send_header('Content-Length', '10000')
                    self.end_headers()
                    self.wfile.write(b'partial-body-' * 20)
                    self.wfile.flush()
                    time.sleep(0.05)  # Deliver a partial body before the deliberate TCP reset.
                    self.connection.setsockopt(socket.SOL_SOCKET, socket.SO_LINGER, struct.pack('ii', 1, 0))
                    self.connection.close()
                    return
                self.send_response(200)
                self.send_header('Content-Length', str(len(test.payload)))
                self.end_headers()
                self.wfile.write(test.payload)
        server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Handler)
        context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        context.load_cert_chain(self.cert, key)
        server.socket = context.wrap_socket(server.socket, server_side=True)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        self.url = f'https://localhost:{server.server_port}/artifact'
        self.trust = patch.dict(module.os.environ, {'CURL_CA_BUNDLE': str(self.cert), 'NO_PROXY': 'localhost'})
        self.trust.start()
        self.addCleanup(self.trust.stop)

    def test_receive_reset_recovers_and_truncates_partial_output(self):
        import subprocess
        output = self.root / 'artifact'
        # A single curl run demonstrably stops with curl 56 and a partial file.
        failed = subprocess.run(['curl', '--fail', '--silent', '--output', str(output), self.url], capture_output=True)
        self.assertEqual(failed.returncode, 56)
        self.assertEqual(self.requests, 1)
        self.assertGreater(output.stat().st_size, 0)
        self.requests = 0
        delays = []
        module.download(self.url, output, sleep=delays.append)
        self.assertEqual(self.requests, 2)
        self.assertEqual(delays, [2])
        self.assertEqual(output.read_bytes(), self.payload)
        module.verify(output, artifact(self.payload))

    def test_receive_reset_exhausts_the_bounded_attempts(self):
        self.mode = 'reset'
        delays = []
        output = self.root / 'artifact'
        with self.assertRaisesRegex(module.DownloadFailure, 'curl 56'):
            module.download(self.url, output, sleep=delays.append)
        self.assertEqual(self.requests, module.ATTEMPTS)
        self.assertEqual(delays, [2, 4, 8, 16, 32])
        self.assertFalse(output.exists())

    def test_404_fails_at_once_for_the_fallback(self):
        self.mode = 'missing'
        with self.assertRaisesRegex(module.DownloadFailure, 'curl 22, HTTP 404'):
            module.download(self.url, self.root / 'artifact', sleep=self.fail)
        self.assertEqual(self.requests, 1)

    def test_rate_limit_waits_out_retry_after_and_recovers(self):
        self.mode = 'rate-limited'
        delays = []
        module.download(self.url, self.root / 'artifact', sleep=delays.append)
        self.assertEqual(self.requests, 3)
        self.assertEqual((self.root / 'artifact').read_bytes(), self.payload)
        # Two 429s with `Retry-After: 3`, read from the real response headers:
        # the longer of it and the 2 s, 4 s backoff.
        self.assertEqual(delays, [3, 4])

    def test_untrusted_tls_still_fails_without_an_http_request(self):
        # An unrelated trust root exercises curl's certificate validation on every host.
        unrelated_ca = self.root / 'unrelated.pem'
        subprocess.run(['openssl', 'req', '-x509', '-newkey', 'rsa:2048', '-nodes',
                        '-days', '1', '-subj', '/CN=unrelated', '-keyout', str(self.root / 'unrelated.key'),
                        '-out', str(unrelated_ca)], check=True, capture_output=True)
        with patch.dict(module.os.environ, {'CURL_CA_BUNDLE': str(unrelated_ca)}):
            with self.assertRaisesRegex(module.DownloadFailure, 'curl 60'):
                module.download(self.url, self.root / 'artifact', sleep=self.fail)
        self.assertEqual(self.requests, 0)


if __name__ == '__main__':
    unittest.main()
