#!/usr/bin/env python3
"""Imports a folder of icon SVGs as glyphs of Bloom's set: each file sanitised (its paths only: no scripts, references, styles, text or
images, nor a doctype), its drawing baked into ONE path filled by the nonzero rule on the 24-unit grid (strokes become their outlines,
even-odd fills are rewound, full-box clips dropped), rounded to 2 decimals and written as compact relative path data.

Usage: import_svg.py <in folder> <out folder>   (prints each file it writes or leaves out, and the byte totals)"""

import math
import os
import re
import sys
import xml.etree.ElementTree as ET

SVG = "{http://www.w3.org/2000/svg}"
# Instagram draws its icons on 22 of the 24 units (the median extent); Material on 20. Scaled by this about the centre, the two
# families share one live area, so a glyph of each beside the other is the same size.
LIVE = 20 / 22
ALLOWED = {"svg", "g", "path", "defs", "clipPath"}
PLACES = 2

# ---- what is left out -------------------------------------------------------------------------------------------------------------

# Instagram's own marks (the camera logo and the wordmark), left out at Meta's request: by name, and checked by eye on a contact sheet.
LOGOS = {"appinstagrampano_outline_24", "custom_instagramwordmarknext_filled", "ic_banner_foreground", "ic_launcher_foreground"}
# Not glyphs: the story rings, a gradient bar and the empty avatar (drawn in several colours).
NOT_GLYPHS = {"custom_closefriendsprofilering", "custom_seenprofilering", "custom_unseenprofilering", "custom_navbargradientrect_filled",
              "custom_profilenull_filled"}


def skipped(stem):
    if stem in LOGOS:
        return "an Instagram logo, left out at Meta's request"
    if stem in NOT_GLYPHS:
        return "not a glyph"
    if stem.startswith(("abc_", "btn_")):
        return "Android's own (AOSP), which the set already has from Material"
    return None


def stored_name(stem):
    """`heartpano_outline_24` → `heartpano.svg`, `heartpano_filled_24` → `heartpano.fill.svg`."""
    m = re.fullmatch(r"(.+?)_(outline|filled)(?:_24)?", stem)
    if not m:
        raise ValueError(f"{stem}: neither _outline nor _filled")
    return m.group(1) + (".fill.svg" if m.group(2) == "filled" else ".svg")


# ---- path data --------------------------------------------------------------------------------------------------------------------

ARGS = {"M": 2, "L": 2, "T": 2, "H": 1, "V": 1, "C": 6, "S": 4, "Q": 4, "A": 7, "Z": 0}
NUMBER = re.compile(r"[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?")


def tokens(d):
    """[(command, [numbers])], arc flags read as single digits."""
    i, out, cmd = 0, [], None

    def skip():
        nonlocal i
        while i < len(d) and d[i] in " \t\r\n,":
            i += 1

    def number():
        nonlocal i
        skip()
        m = NUMBER.match(d, i)
        if not m:
            raise ValueError(f"no number at {i}")
        i = m.end()
        return float(m.group())

    def flag():
        nonlocal i
        skip()
        if d[i] not in "01":
            raise ValueError("bad arc flag")
        i += 1
        return float(d[i - 1])

    while True:
        skip()
        if i >= len(d):
            break
        if d[i].isalpha():
            cmd = d[i]
            i += 1
        elif cmd is None:
            raise ValueError("no command")
        else:
            cmd = {"M": "L", "m": "l"}.get(cmd, cmd)
        n = ARGS[cmd.upper()]
        if cmd.upper() == "A":
            args = [number(), number(), number(), flag(), flag(), number(), number()]
        else:
            args = [number() for _ in range(n)]
        out.append((cmd, args))
        if n == 0:
            continue
    return out


def subpaths(d):
    """The path as absolute subpaths: [{'start': p, 'segs': [(kind, ..., end)], 'closed': bool}] with kinds L, C (c1, c2, end),
    Q (q, end) and A (rx, ry, rot, large, sweep, end)."""
    subs, cur = [], None
    x = y = 0.0
    last_c = last_q = None
    for i, (c, a) in enumerate(tokens(d)):
        C, rel = c.upper(), c.islower() and not (i == 0 and c == "m")
        ox, oy = (x, y) if rel else (0.0, 0.0)
        if C == "M":
            x, y = ox + a[0], oy + a[1]
            cur = {"start": (x, y), "segs": [], "closed": False}
            subs.append(cur)
            last_c = last_q = None
            continue
        if cur is None or cur["closed"]:
            cur = {"start": (x, y), "segs": [], "closed": False}
            subs.append(cur)
        if C == "Z":
            cur["closed"] = True
            x, y = cur["start"]
            last_c = last_q = None
        elif C in "LHV":
            if C == "L":
                x, y = ox + a[0], oy + a[1]
            elif C == "H":
                x = ox + a[0]
            else:
                y = oy + a[0]
            cur["segs"].append(("L", (x, y)))
            last_c = last_q = None
        elif C in "CS":
            if C == "C":
                c1, c2, end = (ox + a[0], oy + a[1]), (ox + a[2], oy + a[3]), (ox + a[4], oy + a[5])
            else:
                c1 = (2 * x - last_c[0], 2 * y - last_c[1]) if last_c else (x, y)
                c2, end = (ox + a[0], oy + a[1]), (ox + a[2], oy + a[3])
            cur["segs"].append(("C", c1, c2, end))
            last_c, last_q = c2, None
            x, y = end
        elif C in "QT":
            if C == "Q":
                q, end = (ox + a[0], oy + a[1]), (ox + a[2], oy + a[3])
            else:
                q = (2 * x - last_q[0], 2 * y - last_q[1]) if last_q else (x, y)
                end = (ox + a[0], oy + a[1])
            cur["segs"].append(("Q", q, end))
            last_q, last_c = q, None
            x, y = end
        elif C == "A":
            end = (ox + a[5], oy + a[6])
            cur["segs"].append(("A", a[0], a[1], a[2], a[3], a[4], end))
            x, y = end
            last_c = last_q = None
    return [s for s in subs if s["segs"]]


def arc_points(p0, rx, ry, rot, large, sweep, p1, steps=12):
    if rx == 0 or ry == 0 or p0 == p1:
        return [p1]
    rx, ry = abs(rx), abs(ry)
    phi = math.radians(rot)
    cp, sp = math.cos(phi), math.sin(phi)
    dx, dy = (p0[0] - p1[0]) / 2, (p0[1] - p1[1]) / 2
    x1, y1 = cp * dx + sp * dy, -sp * dx + cp * dy
    lam = x1 * x1 / (rx * rx) + y1 * y1 / (ry * ry)
    if lam > 1:
        rx, ry = rx * math.sqrt(lam), ry * math.sqrt(lam)
    num = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1
    den = rx * rx * y1 * y1 + ry * ry * x1 * x1
    co = math.sqrt(max(0.0, num / den)) * (-1 if large == sweep else 1)
    cx1, cy1 = co * rx * y1 / ry, -co * ry * x1 / rx
    cx = cp * cx1 - sp * cy1 + (p0[0] + p1[0]) / 2
    cy = sp * cx1 + cp * cy1 + (p0[1] + p1[1]) / 2

    def angle(ux, uy, vx, vy):
        return math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)

    t1 = angle(1, 0, (x1 - cx1) / rx, (y1 - cy1) / ry)
    dt = angle((x1 - cx1) / rx, (y1 - cy1) / ry, (-x1 - cx1) / rx, (-y1 - cy1) / ry)
    if not sweep and dt > 0:
        dt -= 2 * math.pi
    elif sweep and dt < 0:
        dt += 2 * math.pi
    n = max(2, int(abs(dt) / (math.pi / steps)) + 1)
    pts = []
    for i in range(1, n + 1):
        t = t1 + dt * i / n
        ex, ey = rx * math.cos(t), ry * math.sin(t)
        pts.append((cp * ex - sp * ey + cx, sp * ex + cp * ey + cy))
    pts[-1] = p1
    return pts


def flatten(sub, tolerance=0.02):
    """A subpath's points, curves cut finely enough that a chord strays less than `tolerance` from the curve."""
    p = sub["start"]
    pts = [p]
    for seg in sub["segs"]:
        k = seg[0]
        if k == "L":
            pts.append(seg[1])
        elif k in "CQ":
            ctrl = seg[1:-1]
            end = seg[-1]
            hull = sum(math.dist(a, b) for a, b in zip([p, *ctrl], [*ctrl, end]))
            n = max(2, int(math.sqrt(hull / tolerance) * 0.6) + 1)
            for i in range(1, n + 1):
                t, u = i / n, 1 - i / n
                if k == "C":
                    c1, c2 = ctrl
                    pts.append((u**3 * p[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t**3 * end[0],
                                u**3 * p[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t**3 * end[1]))
                else:
                    (q,) = ctrl
                    pts.append((u * u * p[0] + 2 * u * t * q[0] + t * t * end[0], u * u * p[1] + 2 * u * t * q[1] + t * t * end[1]))
        else:
            pts += arc_points(p, *seg[1:6], seg[6], steps=24)
        p = seg[-1]
    out = [pts[0]]
    for q in pts[1:]:
        if math.dist(q, out[-1]) > 1e-9:
            out.append(q)
    if sub["closed"] and len(out) > 1 and math.dist(out[0], out[-1]) < 1e-9:
        out.pop()
    return out


def area(poly):
    return sum(poly[i][0] * poly[(i + 1) % len(poly)][1] - poly[(i + 1) % len(poly)][0] * poly[i][1] for i in range(len(poly))) / 2


def inside(pt, poly):
    x, y = pt
    w = False
    for i in range(len(poly)):
        (ax, ay), (bx, by) = poly[i], poly[(i + 1) % len(poly)]
        if (ay > y) != (by > y) and x < ax + (y - ay) * (bx - ax) / (by - ay):
            w = not w
    return w


def reverse(sub):
    """The subpath drawn the other way round (its fill's winding flipped)."""
    pts = [sub["start"]] + [s[-1] for s in sub["segs"]]
    segs = list(sub["segs"])
    if sub["closed"] and math.dist(pts[-1], pts[0]) > 1e-9:
        segs.append(("L", sub["start"]))
        pts.append(sub["start"])
    out = []
    for i in range(len(segs) - 1, -1, -1):
        seg, before = segs[i], pts[i]
        k = seg[0]
        if k == "L":
            out.append(("L", before))
        elif k == "C":
            out.append(("C", seg[2], seg[1], before))
        elif k == "Q":
            out.append(("Q", seg[1], before))
        else:
            out.append(("A", seg[1], seg[2], seg[3], seg[4], 1 - seg[5], before))
    return {"start": pts[-1], "segs": out, "closed": sub["closed"]}


def orient_fill(subs, evenodd):
    """Subpaths wound so that nonzero fills what the source filled, every outer contour clockwise (so that two paths merged into one
    still fill their union): even-odd by nesting depth (contours that do not cross), nonzero as a whole."""
    polys = [flatten(s) for s in subs]
    if evenodd:
        out = []
        for i, s in enumerate(subs):
            if len(polys[i]) < 3:
                continue
            depth = sum(1 for j, q in enumerate(polys) if j != i and len(q) > 2 and inside(polys[i][0], q))
            want_cw = depth % 2 == 0
            out.append(s if (area(polys[i]) > 0) == want_cw else reverse(s))
        return out
    total = sum(area(p) for p in polys if len(p) > 2)
    return [s if total > 0 else reverse(s) for s, p in zip(subs, polys) if len(p) > 2]


# ---- strokes as outlines ----------------------------------------------------------------------------------------------------------


def stroke_outline(sub, width, cap, join):
    """A stroked subpath's outline as closed subpaths ('L' and round 'A' segments), clockwise outside and counter-clockwise around a
    closed stroke's hole."""
    h = width / 2
    pts = flatten(sub, 0.02)
    closed = sub["closed"]
    if len(pts) < 2:
        if cap == "round":  # A dot.
            c = pts[0]
            return [circle(c, h)]
        return []
    n = len(pts)
    segs = [(pts[i], pts[(i + 1) % n]) for i in range(n if closed else n - 1)]
    normals = []
    for a, b in segs:
        dx, dy = b[0] - a[0], b[1] - a[1]
        length = math.hypot(dx, dy)
        normals.append((-dy / length, dx / length))

    def side(sign):
        """The offset line on one side: [('L', p) | ('A', r, sweep, p)], one entry per vertex (two at an outer join)."""
        out = []
        count = len(segs)
        vertices = range(n) if closed else range(n)
        for v in vertices:
            p = pts[v]
            if not closed and v == 0:
                nx, ny = normals[0]
                out.append(("L", (p[0] + sign * h * nx, p[1] + sign * h * ny)))
                continue
            if not closed and v == n - 1:
                nx, ny = normals[-1]
                out.append(("L", (p[0] + sign * h * nx, p[1] + sign * h * ny)))
                continue
            n1, n2 = normals[(v - 1) % count], normals[v % count]
            a1 = (p[0] + sign * h * n1[0], p[1] + sign * h * n1[1])
            a2 = (p[0] + sign * h * n2[0], p[1] + sign * h * n2[1])
            d1 = (segs[(v - 1) % count][1][0] - segs[(v - 1) % count][0][0], segs[(v - 1) % count][1][1] - segs[(v - 1) % count][0][1])
            d2 = (segs[v % count][1][0] - segs[v % count][0][0], segs[v % count][1][1] - segs[v % count][0][1])
            turn = d1[0] * d2[1] - d1[1] * d2[0]
            cosang = max(-1.0, min(1.0, n1[0] * n2[0] + n1[1] * n2[1]))
            outer = (turn * sign) < 0
            if math.acos(cosang) < math.radians(12) or not outer:
                # A gentle bend, or the inside of a turn: the two offset lines meet (the mitre point).
                bx, by = n1[0] + n2[0], n1[1] + n2[1]
                k = 1 / max(1e-6, (1 + cosang) / 2)
                limit = 4.0
                if k > limit * limit and not outer:
                    out.append(("L", a1))
                    out.append(("L", a2))
                else:
                    scale = sign * h / max(1e-6, (1 + cosang))
                    out.append(("L", (p[0] + bx * scale, p[1] + by * scale)))
            elif join == "round":
                out.append(("L", a1))
                out.append(("A", h, a1, a2, p))
            else:
                bx, by = n1[0] + n2[0], n1[1] + n2[1]
                scale = sign * h / max(1e-6, (1 + cosang))
                out.append(("L", (p[0] + bx * scale, p[1] + by * scale)))
        return out

    left, right = side(1), side(-1)
    if closed:
        return [ring(left), ring(right)]
    # Left forward, the end cap, right backward, the start cap.
    path = list(left)
    end, start = pts[-1], pts[0]
    path += cap_to(end, left[-1][-1] if left[-1][0] == "L" else left[-1][3], right[-1][1] if right[-1][0] == "L" else right[-1][3],
                   segs[-1], h, cap, forward=True)
    back = reverse_side(right)
    path += back
    path += cap_to(start, back[-1][1] if back[-1][0] == "L" else back[-1][3], left[0][1], segs[0], h, cap, forward=False)
    return [ring(path)]


def reverse_side(entries):
    """A side's entries walked backwards: each arc's ends swap."""
    pts = []
    for e in entries:
        if e[0] == "L":
            pts.append(("L", e[1]))
        else:
            pts.append(("A", e[1], e[2], e[3], e[4]))
    out = []
    for e in reversed(pts):
        if e[0] == "L":
            out.append(("L", e[1]))
        else:
            _, r, a, b, c = e
            out.append(("L", b))
            out.append(("A", r, b, a, c))
    # The arcs were preceded by their start point; walking back, their end point comes first and is already listed.
    cleaned = []
    for e in out:
        if cleaned and e[0] == "L" and cleaned[-1][0] == "L" and math.dist(cleaned[-1][1], e[1]) < 1e-9:
            continue
        cleaned.append(e)
    return cleaned


def cap_to(centre, frm, to, seg, h, cap, forward):
    a, b = seg
    dx, dy = (b[0] - a[0], b[1] - a[1]) if forward else (a[0] - b[0], a[1] - b[1])
    length = math.hypot(dx, dy)
    ux, uy = dx / length, dy / length
    if cap == "round":
        return [("A", h, frm, to, centre, (centre[0] + ux * h, centre[1] + uy * h))]
    if cap == "square":
        return [("L", (frm[0] + ux * h, frm[1] + uy * h)), ("L", (to[0] + ux * h, to[1] + uy * h)), ("L", to)]
    return [("L", to)]


def circle(c, r):
    a, b = (c[0], c[1] - r), (c[0], c[1] + r)
    return {"start": a, "segs": [("A", r, r, 0, 0, 1, b), ("A", r, r, 0, 0, 1, a)], "closed": True}


def ring(entries):
    """Offset entries as a closed subpath: lines, and round joins and caps as SVG arcs (their sweep chosen to bulge away from their
    centre's far side)."""
    first = entries[0][1] if entries[0][0] == "L" else entries[0][2]
    sub = {"start": first, "segs": [], "closed": True}
    cur = first
    for e in entries[1:] if entries[0][0] == "L" else entries:
        if e[0] == "L":
            if math.dist(cur, e[1]) > 1e-9:
                sub["segs"].append(("L", e[1]))
                cur = e[1]
        else:
            r, frm, to, centre = e[1], e[2], e[3], e[4]
            mid = e[5] if len(e) > 5 else None
            if math.dist(cur, frm) > 1e-9:
                sub["segs"].append(("L", frm))
            if mid is None:
                mx, my = (frm[0] - centre[0]) + (to[0] - centre[0]), (frm[1] - centre[1]) + (to[1] - centre[1])
                ml = math.hypot(mx, my) or 1
                mid = (centre[0] + mx / ml * r, centre[1] + my / ml * r)
            cross = (mid[0] - frm[0]) * (to[1] - mid[1]) - (mid[1] - frm[1]) * (to[0] - mid[0])
            sub["segs"].append(("A", r, r, 0, 0, 1 if cross > 0 else 0, to))
            cur = to
    return sub


def orient_rings(subs):
    """Stroke outlines wound for the union: each outermost ring clockwise, a ring inside another counter-clockwise."""
    polys = [flatten(s) for s in subs]
    out = []
    for i, s in enumerate(subs):
        if len(polys[i]) < 3:
            continue
        depth = sum(1 for j, q in enumerate(polys) if j != i and len(q) > 2 and abs(area(q)) > abs(area(polys[i])) and inside(polys[i][0], q))
        want_cw = depth % 2 == 0
        out.append(s if (area(polys[i]) > 0) == want_cw else reverse(s))
    return out


# ---- writing ----------------------------------------------------------------------------------------------------------------------


def num(v):
    s = f"{round(v, PLACES):.{PLACES}f}".rstrip("0").rstrip(".")
    if s in ("-0", ""):
        s = "0"
    if s.startswith("0."):
        s = s[1:]
    elif s.startswith("-0."):
        s = "-" + s[2:]
    return s


def join(values):
    out, prev = "", None
    for t in values:
        if prev is not None and not t.startswith("-") and not (t.startswith(".") and "." in prev):
            out += " "
        out += t
        prev = t
    return out


def rnd(p):
    return (round(p[0], PLACES), round(p[1], PLACES))


def write(subs):
    """Relative path data from rounded absolute points (so rounding never drifts along a contour), with h, v, s and t where they are
    shorter."""
    out = []
    for sub in subs:
        cur = rnd(sub["start"])
        out.append("M" + join([num(cur[0]), num(cur[1])]))
        start = cur
        last_c = last_q = None
        prev_cmd = None
        for seg in sub["segs"]:
            k = seg[0]
            end = rnd(seg[-1])
            if k == "L":
                dx, dy = end[0] - cur[0], end[1] - cur[1]
                if abs(dx) < 1e-9 and abs(dy) < 1e-9:
                    continue
                if abs(dy) < 1e-9:
                    cmd, vals = "h", [num(dx)]
                elif abs(dx) < 1e-9:
                    cmd, vals = "v", [num(dy)]
                else:
                    cmd, vals = "l", [num(dx), num(dy)]
                last_c = last_q = None
            elif k == "C":
                c1, c2 = rnd(seg[1]), rnd(seg[2])
                refl = (round(2 * cur[0] - last_c[0], PLACES), round(2 * cur[1] - last_c[1], PLACES)) if last_c else None
                if refl is not None and abs(refl[0] - c1[0]) < 1e-9 and abs(refl[1] - c1[1]) < 1e-9:
                    cmd, vals = "s", [num(c2[0] - cur[0]), num(c2[1] - cur[1]), num(end[0] - cur[0]), num(end[1] - cur[1])]
                else:
                    cmd, vals = "c", [num(c1[0] - cur[0]), num(c1[1] - cur[1]), num(c2[0] - cur[0]), num(c2[1] - cur[1]),
                                      num(end[0] - cur[0]), num(end[1] - cur[1])]
                last_c, last_q = c2, None
            elif k == "Q":
                q = rnd(seg[1])
                refl = (round(2 * cur[0] - last_q[0], PLACES), round(2 * cur[1] - last_q[1], PLACES)) if last_q else None
                if refl is not None and abs(refl[0] - q[0]) < 1e-9 and abs(refl[1] - q[1]) < 1e-9:
                    cmd, vals = "t", [num(end[0] - cur[0]), num(end[1] - cur[1])]
                else:
                    cmd, vals = "q", [num(q[0] - cur[0]), num(q[1] - cur[1]), num(end[0] - cur[0]), num(end[1] - cur[1])]
                last_q, last_c = q, None
            else:
                cmd = "a"
                vals = [num(seg[1]), num(seg[2]), num(seg[3]), "1" if seg[4] else "0", "1" if seg[5] else "0",
                        num(end[0] - cur[0]), num(end[1] - cur[1])]
                last_c = last_q = None
            # A command repeated is written once ("l1 2 3 4"), except a moveto's.
            body = join(vals)
            if cmd == prev_cmd and cmd != "a":
                out.append((" " if not body.startswith("-") else "") + body)
            else:
                out.append(cmd + body)
            prev_cmd = cmd
            cur = end
        if sub["closed"]:
            out.append("z")
            cur = start
            prev_cmd = None
    return "".join(out)


def simplify(subs, tolerance=0.03):
    """Ramer–Douglas–Peucker over runs of straight segments (a stroke's flattened curves), keeping every arc."""
    out = []
    for sub in subs:
        pts = [sub["start"]]
        segs = []
        run = [sub["start"]]

        def flush():
            if len(run) > 1:
                kept = rdp(run, tolerance)
                for p in kept[1:]:
                    segs.append(("L", p))

        for seg in sub["segs"]:
            if seg[0] == "L":
                run.append(seg[1])
            else:
                flush()
                segs.append(seg)
                run[:] = [seg[-1]]
        flush()
        out.append({"start": sub["start"], "segs": segs, "closed": sub["closed"]})
        del pts
    return out


def rdp(points, eps):
    if len(points) < 3:
        return points
    a, b = points[0], points[-1]
    dx, dy = b[0] - a[0], b[1] - a[1]
    length = math.hypot(dx, dy)
    best, index = 0.0, 0
    for i in range(1, len(points) - 1):
        p = points[i]
        d = math.dist(p, a) if length == 0 else abs(dy * p[0] - dx * p[1] + b[0] * a[1] - b[1] * a[0]) / length
        if d > best:
            best, index = d, i
    if best > eps:
        return rdp(points[: index + 1], eps)[:-1] + rdp(points[index:], eps)
    return [a, b]


# ---- reading one file -------------------------------------------------------------------------------------------------------------


def style_of(el, inherited):
    s = dict(inherited)
    for key in ("fill", "fill-opacity", "fill-rule", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "stroke-opacity",
                "opacity"):
        if el.get(key) is not None:
            s[key] = el.get(key)
    return s


def convert(text, name):
    if re.search(r"<!DOCTYPE|<!ENTITY", text, re.I):
        raise ValueError("a doctype or an entity")
    root = ET.fromstring(text)
    vb = [float(v) for v in root.get("viewBox").replace(",", " ").split()]
    if vb[2] != vb[3]:
        raise ValueError("a view box that is not square")
    scale = 24 / vb[2] * LIVE
    # The view box onto the 24-unit grid, scaled about its centre to the shared live area.
    origin = (vb[0] + vb[2] / 2 - 12 / scale, vb[1] + vb[3] / 2 - 12 / scale)
    out = []

    def visit(el, inherited):
        tag = el.tag.replace(SVG, "")
        if tag not in ALLOWED:
            raise ValueError(f"<{tag}>")
        if el.get("transform"):
            raise ValueError("a transform")
        for attr in el.attrib:
            if attr.startswith("on") or "href" in attr or attr == "style":
                raise ValueError(f"the attribute {attr}")
        if tag in ("defs", "clipPath"):
            return
        st = style_of(el, inherited)
        if tag == "path":
            d = el.get("d")
            subs = subpaths(d)
            for s in subs:
                s["start"] = ((s["start"][0] - origin[0]) * scale, (s["start"][1] - origin[1]) * scale)
                s["segs"] = [move(seg, origin, scale) for seg in s["segs"]]
            fills = st.get("fill", "#000000") not in ("none",) and float(st.get("fill-opacity", "1")) > 0 and float(st.get("opacity", "1")) > 0
            strokes = st.get("stroke") not in (None, "none") and float(st.get("stroke-opacity", "1")) > 0
            if fills:
                out.extend(orient_fill(subs, st.get("fill-rule") == "evenodd"))
            if strokes:
                width = float(st.get("stroke-width", "1")) * scale
                rings = []
                for s in subs:
                    rings += stroke_outline(s, width, st.get("stroke-linecap", "butt"), st.get("stroke-linejoin", "miter"))
                out.extend(orient_rings(simplify(rings)))
        for child in el:
            visit(child, st)

    visit(root, {})
    if not out:
        raise ValueError("nothing drawn")
    return write(out)


def move(seg, origin, s):
    def p(q):
        return ((q[0] - origin[0]) * s, (q[1] - origin[1]) * s)

    k = seg[0]
    if k == "L":
        return ("L", p(seg[1]))
    if k == "C":
        return ("C", p(seg[1]), p(seg[2]), p(seg[3]))
    if k == "Q":
        return ("Q", p(seg[1]), p(seg[2]))
    return ("A", seg[1] * s, seg[2] * s, seg[3], seg[4], seg[5], p(seg[6]))


def main(src, dst):
    os.makedirs(dst, exist_ok=True)
    before = after = 0
    written, left = [], []
    for f in sorted(os.listdir(src)):
        if not f.endswith(".svg"):
            continue
        stem = f[:-4]
        why = skipped(stem)
        if why:
            left.append((f, why))
            continue
        text = open(os.path.join(src, f), encoding="utf8").read()
        d = convert(text, stem)
        target = stored_name(stem)
        svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="{d}"/></svg>\n'
        open(os.path.join(dst, target), "w").write(svg)
        before += len(text.encode())
        after += len(svg.encode())
        written.append((f, target))
    for f, target in written:
        print(f"wrote {target:<34} from {f}")
    for f, why in left:
        print(f"left out {f}: {why}")
    print(f"{len(written)} glyphs: {before} bytes before, {after} after ({100 - 100 * after // max(1, before)}% smaller)")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2])
