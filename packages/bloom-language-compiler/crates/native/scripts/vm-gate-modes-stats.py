"""The cold-start rows within one install (vm-gate-modes-device.sh's out dir), ADR 0004 D4: each
load mode against `none` (no patch, the control in the same install). Per mode, the median first
frame (TotalTime) and feed shown, the difference of the medians with a bootstrap 95% interval, and
the paired differences: each cycle launches every mode once, back to back, so a cycle's difference
cancels what drifts between cycles (temperature, the device's background work). For those, the
median paired difference with its bootstrap 95% interval and a two-sided sign test.
Usage: python3 scripts/vm-gate-modes-stats.py <out dir> [--md]"""
import math, random, re, statistics as st, sys

out = sys.argv[1]
md = '--md' in sys.argv
rows = [dict(re.findall(r'(\w+)=(\S*)', l)) | {'cycle': int(l.split()[1])}
        for l in open(f'{out}/modes.txt') if l.startswith('cycle')]
modes = list(dict.fromkeys(r['mode'] for r in rows))


def num(r, k):
    try:
        return float(r[k])
    except (KeyError, ValueError):
        return None


def boot(xs, f, n=10000):
    random.seed(1)
    v = sorted(f(random.choices(xs, k=len(xs))) for _ in range(n))
    return v[int(0.025 * n)], v[int(0.975 * n) - 1]


def sign_p(ds):
    pos, neg = sum(d > 0 for d in ds), sum(d < 0 for d in ds)
    n, k = pos + neg, min(pos, neg)
    if n == 0:
        return 1.0
    return min(1.0, 2 * sum(math.comb(n, i) for i in range(k + 1)) / 2 ** n)


if md:
    print('| mode | row | median | vs `none`: difference of medians [95% CI] | paired: median difference [95% CI] | sign test p (n) |')
    print('|---|---|---|---|---|---|')
for key, label in (('total', 'first frame'), ('shown', 'feed shown')):
    by = {m: {r['cycle']: num(r, key) for r in rows if r['mode'] == m and num(r, key) is not None} for m in modes}
    base = by.get('none', {})
    for m in modes:
        xs = list(by[m].values())
        if not xs:
            continue
        if m == 'none' or not base:
            cells = [m, label, f'{st.median(xs):.1f} ms (n={len(xs)})', '', '', '']
        else:
            b = list(base.values())
            random.seed(1)
            ds = sorted(st.median(random.choices(xs, k=len(xs))) - st.median(random.choices(b, k=len(b))) for _ in range(10000))
            paired = [by[m][c] - base[c] for c in by[m] if c in base]
            lo, hi = boot(paired, st.median)
            cells = [m, label, f'{st.median(xs):.1f} ms (n={len(xs)})',
                     f'{st.median(xs) - st.median(b):+.1f} [{ds[250]:+.1f}, {ds[9749]:+.1f}]',
                     f'{st.median(paired):+.1f} [{lo:+.1f}, {hi:+.1f}]',
                     f'{sign_p(paired):.2f} ({len(paired)})']
        print('| ' + ' | '.join(cells) + ' |' if md else '  '.join(c for c in cells if c))
