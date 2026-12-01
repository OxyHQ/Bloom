"""vm-gate-perf-device.sh's samples, store against patched (ADR 0004 D4): the main thread's samples by
method, R8's names mapped back through the build's mapping.txt, summed over the rounds of each arm and
sorted by patched minus store; then the samples by thread (the GC's, the JIT's, the render thread's).
Usage: python3 scripts/vm-gate-perf-report.py <out dir> <mapping.txt> [top]"""
import collections, glob, re, sys

out, mapping = sys.argv[1], sys.argv[2]
top = int(sys.argv[3]) if len(sys.argv) > 3 else 40

classes, methods = {}, collections.defaultdict(list)
cur = None
for line in open(mapping):
    if line.lstrip().startswith('#'):
        continue
    m = re.match(r'^(\S+) -> (\S+):$', line)
    if m:
        cur = m.group(1)
        classes[m.group(2)] = cur
        continue
    m = re.match(r'^\s+(?:\d+:\d+:)?\S+ (\S+)\((.*?)\)(?::\d+(?::\d+)?)? -> (\S+)$', line)
    if m and cur:
        params = [t.strip() for t in m.group(2).split(',') if t.strip()]
        entry = (m.group(1).rsplit('.', 1)[-1] if '.' in m.group(1) and not m.group(1).startswith(cur) else m.group(1), params)
        if entry not in methods[(cur, m.group(3))]:
            methods[(cur, m.group(3))].append(entry)


def unobf(t):
    base = t.rstrip('[]')
    return classes.get(base, base) + t[len(base):]


def demangle(sym):
    # `int i00.O(q31, v31, int, int)` or `i00.O`: R8's class, method and parameter types, back to the
    # source's. Without parameters, every method R8 gave that name is listed.
    m = re.search(r'([\w$.]+)\.([\w$<>]+)\((.*)\)', sym)
    if m:
        cls, meth, args = m.group(1), m.group(2), [unobf(a.strip()) for a in m.group(3).split(',') if a.strip()]
    else:
        m = re.search(r'([\w$.]+)\.([\w$<>]+)$', sym)
        if not m:
            return sym
        cls, meth, args = m.group(1), m.group(2), None
    orig = classes.get(cls)
    if not orig:
        return sym
    cands = methods.get((orig, meth), [])
    if args is not None:
        exact = [n for n, ps in cands if ps == args]
        names = exact or [n for n, ps in cands if len(ps) == len(args)]
    else:
        names = [n for n, _ in cands]
    names = sorted(set(names))
    # R8 merges classes: a bare name can stand for many methods.
    shown = '/'.join(names[:3]) + (f'/…({len(names)})' if len(names) > 3 else '')
    return f"{orig}.{shown if names else meth}"


def samples(path):
    out = collections.Counter()
    for line in open(path):
        m = re.match(r'^\s*[\d.]+%\s+(\d+)\s+(\S+)\s+(.*)$', line)
        if m:
            n, dso, sym = int(m.group(1)), m.group(2), m.group(3).strip()
            key = demangle(sym) if dso.endswith(('.odex', '.oat', '.vdex', '.apk')) or 'dalvik-jit' in dso else f'{sym} [{dso.rsplit("/", 1)[-1]}]'
            out[key] += n
    return out


def arm(name, kind):
    total = collections.Counter()
    files = sorted(glob.glob(f'{out}/{name}-r*-{kind}.txt'))
    for f in files:
        total += samples(f) if kind == 'main' else threads(f)
    return total, len(files)


def threads(path):
    out = collections.Counter()
    for line in open(path):
        m = re.match(r'^\s*[\d.]+%\s+(\d+)\s+(\d+)\s+(.+)$', line)
        if m:
            out[re.sub(r'(:\d+_\d+|[-:]\d+)$', '', m.group(3).strip())] += int(m.group(1))
    return out


for kind in ('main', 'threads'):
    s, ns = arm('store', kind)
    p, np_ = arm('patched', kind)
    ts, tp = sum(s.values()), sum(p.values())
    print(f'== {kind}: store {ts} samples ({ns} runs), patched {tp} samples ({np_} runs), {tp - ts:+d}')
    keys = sorted(set(s) | set(p), key=lambda k: -(p[k] - s[k]))
    for k in keys[:top]:
        if p[k] - s[k] == 0:
            continue
        print(f'{p[k] - s[k]:+7d}  store {s[k]:6d}  patched {p[k]:6d}  {k}')
    vm = sum(v for k, v in p.items() if 'so.oxy.bloom.vm.' in k)
    if kind == 'main':
        print(f'   the VM (so.oxy.bloom.vm.*) on the patched main thread: {vm} samples')
