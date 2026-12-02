// ADR 0004's logic prototype on the TypeScript backend (bloomc's output of
// crates/native/tests/jvm/linked-client, bundled by run.sh): the same steps as the Kotlin
// harness, printed the same way.
import {
  conformance,
  decodeMedian,
} from '../../../crates/native/tests/jvm/linked-client/Sources/OxyLink/Conformance.bloom';
import { feed } from '../../../crates/native/tests/jvm/linked-client/Sources/OxyLink/Feed.bloom';
import {
  OxySession$$init,
  OxySession$refreshCount,
} from '../../../crates/native/tests/jvm/linked-client/Sources/OxyLink/Session.bloom';
import { URL$$parse } from '../../../crates/native/tests/jvm/linked-client/.bloom/std/Bloom/URL.bloom';

const base = process.argv[2];
for (const line of await conformance(base)) console.log(line);
// The same five reads, started concurrently by the host, as the Kotlin harness does.
const url = (path: string) => {
  const parsed = URL$$parse(`${base}/${path}`);
  if (parsed === undefined) throw new Error(`not a URL: ${base}/${path}`);
  return parsed;
};
const http = (path: string) => ({
  baseURL: url(path),
  headers: {},
  timeoutSeconds: 30,
});
const shared = {
  http: http('api/'),
  session: OxySession$$init(http('auth/'), 'revoked-2', Date.now() + 3_600_000, 'refresh-1'),
  language: 'es',
};
const pages = await Promise.all([1, 2, 3, 4, 5].map(() => feed(shared)));
console.log(
  `host-concurrent: ${pages.length} pages, refreshes ${await OxySession$refreshCount(shared.session)}`,
);
const text = await (await fetch(`${base}/fixture/page200`)).text();
console.log(
  `decode-200: median ${decodeMedian(text, 50, 5).toFixed(3)} ms (TypeScript, ${process.release.name} ${process.version})`,
);
