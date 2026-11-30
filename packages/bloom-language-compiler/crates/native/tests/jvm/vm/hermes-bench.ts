// ADR 0004 D4: #1153's VM bench on Hermes, today's interpreted engine, for the Bloom VM to beat.
// The same screen code (crates/ir/tests/fixtures/VMBench and tests/jvm/vm/micro) compiled by the
// TypeScript backend, run by the same loops, units and medians as tests/jvm/vm/VMBench.kt.
import { toggles } from './Sources/Screen/Prefs';
import { makePosts, rows } from './Sources/Screen/Rows';
import { decodeMany } from './Sources/Screen/Feed';
import { sumLoop, callLoop, fieldLoop, makeLoop } from './Sources/Micro/Micro';

declare const PAGE: string;
declare function print(...args: unknown[]): void;
const now: () => number =
  typeof performance !== 'undefined' && performance.now
    ? () => performance.now()
    : () => Date.now();

function median(
  warm: number,
  samples: number,
  units: number,
  work: () => number,
): [number, number] {
  let check = 0;
  for (let i = 0; i < warm; i++) check = work();
  const times: number[] = [];
  for (let i = 0; i < samples; i++) {
    const t0 = now();
    check = work();
    times.push(((now() - t0) * 1000) / units);
  }
  times.sort((a, b) => a - b);
  return [times[Math.floor(samples / 2)], check];
}

const posts = makePosts(500);
const works: [string, number, () => number][] = [
  ['micro: integer loop, per iteration', 1_000_000, () => sumLoop(1_000_000)],
  ['micro: a call, per call', 1_000_000, () => callLoop(1_000_000)],
  ['micro: two field reads, per iteration', 1_000_000, () => fieldLoop(1_000_000)],
  ['micro: a struct built, per iteration', 1_000_000, () => makeLoop(1_000_000)],
  ['toggle (setting + isOn + ==), per toggle', 100_000, () => toggles(100_000)],
  ['feed row (liked + age), per row', 50_000, () => rows(posts, 100)],
  ['decode a 200-post page, per page', 20, () => decodeMany(PAGE, 20)],
];
for (const [name, units, work] of works) {
  const [us, check] = median(3, 7, units, work);
  print(`  ${name}: Hermes ${us.toFixed(3)} µs; checksum ${check}`);
}
