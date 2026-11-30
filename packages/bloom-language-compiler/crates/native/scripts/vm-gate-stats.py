"""The patch gate's every row with its uncertainty (ADR 0004 D4): for vm-gate-device.sh's out dir,
each arm's median, the difference (patched - store), a bootstrap 95% interval on the difference of
the medians (resampling each arm's own samples: runs for the bench rows, taps for the toggle) and a
Mann-Whitney p-value; then the per-round medians.
Usage: python3 scripts/vm-gate-stats.py <out dir> [--md]"""
import glob, random, re, statistics as st, sys

run = sys.argv[1]
md = '--md' in sys.argv
ROWS = [  # key, label, scale, unit, lower is better
    ('total', 'cold start, first frame (TotalTime)', 1, 'ms'),
    ('shown', 'cold start, feed shown', 1, 'ms'),
    ('janky', 'janky frames, 30 flings', 1, '%'),
    ('p50', 'frame p50', 1, 'ms'),
    ('p90', 'frame p90', 1, 'ms'),
    ('p95', 'frame p95', 1, 'ms'),
    ('p99', 'frame p99', 1, 'ms'),
    ('idlepss', 'PSS idle', 1 / 1024, 'MB'),
    ('pss', 'PSS after the feed', 1 / 1024, 'MB'),
]


def bench(arm):
    rows = []
    for d in sorted(glob.glob(f'{run}/run/{arm}-r*')):
        rnd = int(d.rsplit('-r', 1)[1])
        for line in open(f'{d}/summary.txt'):
            if ' run ' in line:
                r = {k: float(v) for k, v in re.findall(r'(\w+)=([0-9.]+)', line)}
                r['round'] = rnd
                rows.append(r)
    return rows


def taps(arm):
    out = []
    for f in sorted(glob.glob(f'{run}/run/{arm}-r*/*-toggle.txt')):
        rnd = int(f.split(f'{arm}-r')[1].split('/')[0])
        out += [(rnd, float(x)) for x in open(f).read().split()]
    return out


def work(arm):
    per_tap, per_frame = [], []
    for f in sorted(glob.glob(f'{run}/run/{arm}-r*/*-frames.txt')):
        ls = [dict(re.findall(r'(\w+)=([0-9]+)', l)) for l in open(f)]
        n = len(open(f.replace('-frames.txt', '-toggle.txt')).read().split())
        ui = sum(int(l['ui']) for l in ls)
        fr = sum(int(l['n']) for l in ls)
        if n:
            per_tap.append(ui / n / 1000)
        if fr:
            per_frame.append(ui / fr)
    return per_tap, per_frame


def ci(a, b, n=10000):
    random.seed(1)
    ds = sorted(st.median(random.choices(b, k=len(b))) - st.median(random.choices(a, k=len(a))) for _ in range(n))
    return ds[int(0.025 * n)], ds[int(0.975 * n) - 1]


def mw_p(a, b):
    """Two-sided Mann-Whitney U p-value, normal approximation with tie correction."""
    xs = sorted([(v, 0) for v in a] + [(v, 1) for v in b])
    ranks, i = [0.0] * len(xs), 0
    ties = 0.0
    while i < len(xs):
        j = i
        while j + 1 < len(xs) and xs[j + 1][0] == xs[i][0]:
            j += 1
        for k in range(i, j + 1):
            ranks[k] = (i + j) / 2 + 1
        t = j - i + 1
        ties += t ** 3 - t
        i = j + 1
    n1, n2 = len(a), len(b)
    r1 = sum(r for r, (_, g) in zip(ranks, xs) if g == 0)
    u = r1 - n1 * (n1 + 1) / 2
    mu = n1 * n2 / 2
    n = n1 + n2
    sd = (n1 * n2 / 12 * ((n + 1) - ties / (n * (n - 1)))) ** 0.5
    if sd == 0:
        return 1.0
    z = max(0.0, abs(u - mu) - 0.5) / sd
    import math
    return math.erfc(z / 2 ** 0.5)


def row(label, a, b, unit, digits=2):
    lo, hi = ci(a, b)
    ma, mb = st.median(a), st.median(b)
    f = f'{{:.{digits}f}}'
    cells = [label, f'{f.format(ma)} {unit} (n={len(a)})', f'{f.format(mb)} {unit} (n={len(b)})',
             f'{mb - ma:+.{digits}f}', f'[{lo:+.{digits}f}, {hi:+.{digits}f}]', f'{mw_p(a, b):.2f}']
    if md:
        print('| ' + ' | '.join(cells) + ' |')
    else:
        print('  '.join(cells))


S, P = bench('store'), bench('patched')
if md:
    print('| row | store, median | patched, median | difference | 95% CI of the difference | Mann-Whitney p |')
    print('|---|---|---|---|---|---|')
for k, label, scale, unit in ROWS:
    a = [r[k] * scale for r in S if k in r]
    b = [r[k] * scale for r in P if k in r]
    if a and b:
        row(label, a, b, unit, 2 if unit != 'ms' or k not in ('total', 'shown') else 1)
ta, tb = taps('store'), taps('patched')
row('toggle, handler to commit', [x for _, x in ta], [x for _, x in tb], 'ms')
wa, wb = work('store'), work('patched')
if wa[0] and wb[0]:
    row("toggle, UI thread's work per tap", wa[0], wb[0], 'ms')
    row("UI thread's work per frame", wa[1], wb[1], 'us', 0)
crash = (sum(r.get('crash', 0) for r in S), sum(r.get('crash', 0) for r in P))
print(f'crashes: store {crash[0]:g}, patched {crash[1]:g}')
# Per round: does one round carry the difference?
print('per round (first frame store/patched, toggle store/patched):')
rounds = sorted({r['round'] for r in S} | {r['round'] for r in P})
for rnd in rounds:
    fa = [r['total'] for r in S if r['round'] == rnd]
    fb = [r['total'] for r in P if r['round'] == rnd]
    xa = [x for r_, x in ta if r_ == rnd]
    xb = [x for r_, x in tb if r_ == rnd]
    m = lambda v: f'{st.median(v):.2f}' if v else '-'
    print(f'  r{rnd}: first frame {m(fa)} / {m(fb)} ms, toggle {m(xa)} / {m(xb)} ms (taps {len(xa)}/{len(xb)})')
