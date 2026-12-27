"""Draws the gold drawing shown while Waymark opens (#1619): python art/opening/draw.py writes
src/core/opening/opening.html. Its lines come from the model the square is painted from (art/scene.py), not from the
picture, so each is whole, clean and on its painted edge. Run it again when the square changes (art/README.md)."""
import math
import sys
import types
from collections import defaultdict
from pathlib import Path

import cv2
import numpy as np
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'art'))
for name in ('bpy', 'OpenEXR', 'Imath'):  # what only the rendering needs
    sys.modules[name] = types.ModuleType(name)
import mathutils.geometry  # noqa: E402


def tessellate_polygon(loops):
    """Blender's own, which the mathutils package leaves out: ears cut off, each hole first bridged to the outline."""
    pts = [(p[0], p[1]) for loop in loops for p in loop]
    area = lambda r: sum(pts[a][0] * pts[b][1] - pts[b][0] * pts[a][1] for a, b in zip(r, r[1:] + r[:1]))
    at, rings = 0, []
    for loop in loops:
        r = list(range(at, at + len(loop)))
        at += len(loop)
        rings.append(r if (area(r) > 0) == (not rings) else r[::-1])
    ring = rings[0]
    for hole in rings[1:]:
        i, j = min(((i, j) for i in range(len(ring)) for j in range(len(hole))), key=lambda ij: math.dist(pts[ring[ij[0]]], pts[hole[ij[1]]]))
        ring = ring[: i + 1] + hole[j:] + hole[: j + 1] + ring[i:]
    turn = lambda a, b, c: (pts[b][0] - pts[a][0]) * (pts[c][1] - pts[a][1]) - (pts[b][1] - pts[a][1]) * (pts[c][0] - pts[a][0])
    out = []
    while len(ring) > 3:
        for i in range(len(ring)):
            a, b, c = ring[i - 1], ring[i], ring[(i + 1) % len(ring)]
            if turn(a, b, c) > 1e-9 and not any(
                pts[p] not in (pts[a], pts[b], pts[c]) and min(turn(a, b, p), turn(b, c, p), turn(c, a, p)) >= 0 for p in ring
            ):
                break
        else:
            i = next((i for i in range(len(ring)) if abs(turn(ring[i - 1], ring[i], ring[(i + 1) % len(ring)])) <= 1e-9), 0)
        out.append((ring[i - 1], ring[i], ring[(i + 1) % len(ring)]))
        ring = ring[:i] + ring[i + 1 :]
    return out + [tuple(ring)]


mathutils.geometry.tessellate_polygon = tessellate_polygon
sys.modules['mathutils.geometry'] = mathutils.geometry
import toon  # noqa: E402

# ---- The model, with what a pen would leave out -------------------------------------------
WIRES, LAMPS, TAGS, tag = [], [], {}, ['']
real_add, real_window, real_roof = toon.add, toon.window, toon.roof


def placed(pts):
    p = np.array(pts, float)
    for g in reversed(toon._t):
        p = g(p)
    return p


def wire(pts):
    WIRES.append((tag[0], placed(pts)))


def add(v, f, c, lw=1, em=0, smooth=False, id=None):
    if tag[0] == 'tower' and lw <= 0.6:
        return id or 0  # its stones and its vine would break the wall's own line
    i = real_add(v, f, c, lw, em, smooth, id)
    TAGS[i] = 'none' if lw <= (0.65 if tag[0] == 'arena' else 0.7) else tag[0]  # what the painter inks thinly, a pen leaves out
    return i


def roof(p0, p1, p2, p3, c, rows=6, tw=0.6, sag=0, thick=0.16, odd=0.12, round_=1, edge=None):
    P = [toon.Vector(p) for p in (p0, p1, p2, p3)]
    n = (P[1] - P[0]).cross(P[3] - P[0]).normalized()
    add([tuple(p) for p in P] + [tuple(p - n * thick) for p in P], [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], c)
    toon.rnd.random()
    at_ = lambda s, t: tuple(P[0].lerp(P[1], s).lerp(P[3].lerp(P[2], s), t) + n * 0.05)
    if tag[0] == 'house':
        for t, k in ((0.27, 6), (0.52, 7), (0.77, 6)):
            wire([at_((i + u) / k, t - 0.07 * (1 - (2 * u - 1) ** 2) ** 0.5) for i in range(k) for u in (0, 0.18, 0.5, 0.82)] + [at_(1, t)])
    elif tag[0] == 'far' and thick == 0.16:
        wire([at_(0.02, 0.5), at_(0.98, 0.5)])


def window(x, y, z, w, h, glass, frame, sh=None, arched=True, rz=0, fl=None, sill=True, bars=True, pt=0, d=0.12):
    with toon.at(x, y, z, rz):
        g = toon.arch(0, 0, w, h, pt) if arched else toon.rect(0, 0, w, h)
        LAMPS.append((tag[0], placed([(a, -0.14, b) for a, b in g]), placed([(0, -1, 0), (0, 0, 0)])))
        if tag[0] != 'far':
            wire([(a, -0.14, b) for a, b in g + g[:1]])


def door(x, y, z, w, h, c, frame, rz=0, pt=0, blocks=0, d=0.16):
    with toon.at(x, y, z, rz):
        if tag[0] != 'far':
            wire([(a, -0.2, b) for a, b in toon.arch(0, 0, w + 0.2, h + 0.1, pt)])


def beam(*a, **k):
    old = tag[0]
    tag[0] = 'none' if old in ('far', 'front', 'khan', 'tower') else old
    real_beam(*a, **k)
    tag[0] = old


def lantern(x, y, z, s=1, **k):
    if tag[0] in ('lamp', 'khan'):
        toon.box(x, y, z, 0.3 * s, 0.3 * s, 0.5 * s, '#000000')


nothing = lambda *a, **k: None
real_beam, toon.beam, toon.lantern = toon.beam, beam, lantern
toon.add, toon.roof, toon.window, toon.door, toon.marks, toon.slab = add, roof, window, door, nothing, nothing
toon.bush = lambda x, y, z, r, c='', seed=1, k=9: toon.ball(x, y, z + r * 0.4, r * 1.1, '#000000', (1, 0.8, 1))
toon.compass = nothing
toon.barrel = nothing
import places  # noqa: E402
import scene  # noqa: E402

CAM = toon.Cam(p=30, ortho=36)


def dome(x, y, z, r, c, o):
    """Its shape and four of its ribs."""
    f = lambda u: (max(0.003, r * 1.02 * math.cos(u * math.pi / 2) ** 0.75 * (1 + 0.12 * math.sin(u * math.pi))), r * 1.25 * math.sin(u * math.pi / 2))
    toon.cyl(x, y, z, r * 1.02, r * 0.5, c, n=8, smooth=False)
    Z = z + r * 0.46 + 0.1
    toon.lathe(x, y, Z, [f(i / 16) for i in range(17)], c, 48)
    for i in range(8):
        a = math.radians(45 * i + 22)
        wire([(x + q[0] * 1.02 * math.cos(a), y + q[0] * 1.02 * math.sin(a), Z + q[1]) for q in (f(k / 8) for k in range(9))])
    h = Z + f(1)[1]
    wire([(x, y, h), (x, y, h + 0.75 * r**0.5)])


places.dome = dome


def tagged(name, draw):
    def run(*a, **k):
        old = tag[0]
        tag[0] = name if isinstance(name, str) else name()
        try:
            return draw(*a, **k)
        finally:
            tag[0] = old

    return run


def which():
    x, y = CAM.px(placed([(0, 0, 0)])[0])
    return 'front' if y > 1100 else 'far'


def route(c, pts, col, w=0.62):
    P = [toon.Vector((*c.G(*p), 0)) for p in pts]
    L = []
    for i in range(len(P) - 1):
        a, b, d, e = P[max(i - 1, 0)], P[i], P[i + 1], P[min(i + 2, len(P) - 1)]
        for k in range(12):
            t = k / 12
            L.append(0.5 * ((2 * b) + (d - a) * t + (2 * a - 5 * b + 4 * d - e) * t * t + (3 * b - a - 3 * d + e) * t**3))
    L.append(P[-1])
    old, tag[0] = tag[0], 'road' if w > 0.9 else 'paths'
    for s in (-1, 1):
        side = []
        for a, b in zip(L, L[1:]):
            v = (b - a).normalized()
            side.append(tuple(a + toon.Vector((-v.y, v.x, 0)) * s * (w + 0.13)))
        wire(side)
    tag[0] = old


for name, t in dict(house='house', tower='tower', khan='khan', board='board', stall='market', arena='arena', cottage=which, bed='green', tree='tree', palm='tree', lamp='lamp', bench='bench', plot='plot', cypress='far', pot='none').items():
    setattr(scene, name, tagged(t, getattr(scene, name)))
scene.route = route


def palm(h=5):
    """Its trunk and its leaves' ribs, nothing else."""
    wire([(-0.55 * t * t + 0.15 * t, 0, h * t) for t in np.linspace(0, 1, 5)])
    for i in range(9):
        L, dr = 2.0 + 0.25 * (i % 2), 1.0 + 0.35 * (i % 3)
        with toon.at(-0.42, 0, h + 0.35, 40 * i + 10):
            wire([(L * t, 0, 0.75 * math.sin(t * 2.1) - dr * t * t) for t in np.linspace(0, 1, 5)])


scene.palm = tagged('tree', palm)

# ---- Which lines are seen ------------------------------------------------------------------
X0, Y0, W, H = -260, -420, 2440, 2400
TOWARD = np.array([0, -math.cos(math.radians(30)), math.sin(math.radians(30))])


def to_px(p):
    u = 1920 / 36
    return np.stack([960 + p[:, 0] * u, 540 - (p[:, 1] * 0.5 + p[:, 2] * math.cos(math.radians(30))) * u], 1) - [X0, Y0]


def depth_map(V, F, P):
    z = np.full((H, W), -1e9, np.float32)
    D = V @ TOWARD
    for f in F:
        p, d = P[f], D[f]
        x0, y0 = np.floor(p.min(0)).astype(int)
        x1, y1 = np.ceil(p.max(0)).astype(int) + 1
        x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, W), min(y1, H)
        if x0 >= x1 or y0 >= y1:
            continue
        mid = p.mean(0)
        A = np.c_[p - mid, np.ones(len(p))]
        if np.linalg.svd(A, compute_uv=False)[-1] < 0.05:
            continue  # seen from its edge
        k, *_ = np.linalg.lstsq(A, d, rcond=None)
        m = np.zeros((y1 - y0, x1 - x0), np.uint8)
        cv2.fillPoly(m, [np.round((p - [x0, y0]) * 16).astype(np.int32)], 1, shift=4)
        yy, xx = np.mgrid[y0:y1, x0:x1]
        here = np.clip(k[0] * (xx - mid[0]) + k[1] * (yy - mid[1]) + k[2], d.min(), d.max())
        z[y0:y1, x0:x1] = np.where(m > 0, np.maximum(z[y0:y1, x0:x1], here), z[y0:y1, x0:x1])
    return z


def edges(V, F, I, S):
    """The borders, the folds and the outer edges of round things, as the eye sees them."""
    sides, normal = defaultdict(list), []
    for j, f in enumerate(F):
        p = V[f]
        n = np.cross(p - p[0], np.roll(p, -1, 0) - p[0]).sum(0)
        normal.append(n / (np.linalg.norm(n) + 1e-12))
        for a, b in zip(f, f[1:] + f[:1]):
            sides[min(a, b), max(a, b)].append(j)
    for (a, b), js in sides.items():
        n = [normal[j] for j in js]
        front = [v @ TOWARD > 1e-3 for v in n]
        if len(js) > 1 and not any(front):
            continue
        if len(js) == 1 or front[0] != front[1] or n[0] @ n[1] < math.cos(math.radians(38)):
            yield TAGS[I[js[0]]], (a, b)


def seen(P2, D, z, loose):
    """The parts of a line that nothing stands in front of."""
    out, run = [], []
    for a, b, da, db in zip(P2, P2[1:], D, D[1:]):
        n = max(2, int(np.linalg.norm(b - a) / 1.5))
        for t in np.linspace(0, 1, n):
            x, y = a + (b - a) * t
            i, j = int(round(y)), int(round(x))
            ok = 1 <= i < H - 1 and 1 <= j < W - 1 and (z[i - 1 : i + 2, j - 1 : j + 2] <= da + (db - da) * t + loose).sum() >= 3
            if ok:
                run.append((x, y))
            elif run:
                out.append(run)
                run = []
    if run:
        out.append(run)
    return [np.array(r) for r in out if np.linalg.norm(np.ptp(np.array(r), 0)) > 4]


def chain(parts):
    """Ends that meet and go on the same way become one stroke."""
    parts = [p for p in parts if len(p) > 1]
    key = lambda q: (round(q[0] / 3), round(q[1] / 3))
    ends = defaultdict(set)
    for i, p in enumerate(parts):
        ends[key(p[0])].add(i), ends[key(p[-1])].add(i)
    used, out = set(), []

    def go(p):
        while True:
            x, y = key(p[-1])
            v = p[-1] - p[max(-6, -len(p))]
            best = None
            for i in {i for dx in (-1, 0, 1) for dy in (-1, 0, 1) for i in ends[x + dx, y + dy]} - used:
                for q in (parts[i], parts[i][::-1]):
                    if np.linalg.norm(q[0] - p[-1]) > 4:
                        continue
                    w = q[min(5, len(q) - 1)] - q[0]
                    c = v @ w / (np.linalg.norm(v) * np.linalg.norm(w) + 1e-9)
                    if c > 0.2 and (best is None or c > best[0]):
                        best = c, i, q
            if not best:
                return p
            used.add(best[1])
            p = np.vstack([p, best[2][1:]])

    for i in sorted(range(len(parts)), key=lambda i: -len(parts[i])):
        if i not in used:
            used.add(i)
            out.append(go(go(parts[i])[::-1]))
    return out


def once(strokes, near, drawn):
    """One line where the model has two side by side."""
    out = []
    for p in sorted(strokes, key=len, reverse=True):
        q = np.clip(np.round(p).astype(int), 0, [W - 1, H - 1])
        taken = drawn[q[:, 1], q[:, 0]] > 0
        # A crossing isn't a double: only a stretch of 12 steps is.
        runs = np.flatnonzero(np.diff(np.r_[0, taken, 0]))
        for a, b in zip(runs[::2], runs[1::2]):
            if b - a < max(12, near * 2):
                taken[a:b] = False
        cuts = np.flatnonzero(np.diff(np.r_[1, taken, 1]))
        for a, b in zip(cuts[::2], cuts[1::2]):
            if b - a > 5:
                out.append(p[a:b])
                cv2.polylines(drawn, [np.round(p[a:b]).astype(np.int32)], False, 1, near)
    return out


GROUPS = [
    # tags, how close two lines may be, the shortest stroke, how far a point may move
    (('road', 'paths'), 6, 20, 2.0),
    (('board', 'market', 'bench', 'lamp'), 9, 18, 2.0),
    (('green', 'tree', 'front'), 9, 30, 2.6),
    (('house', 'tower'), 9, 18, 2.0),
    (('khan', 'arena'), 9, 20, 2.0),
    (('far',), 10, 40, 3.0),
]


def wanted(t, p):
    """In some window's view: an upright one shows x 385 to 1785 down to y 1860, a wide one y -180 to 1320."""
    (x0, y0), (x1, y1) = p.min(0) + [X0, Y0], p.max(0) + [X0, Y0]
    y = (y0 + y1) / 2
    upright = x1 > 385 and x0 < 1785 and y0 < 1860
    return y > -330 and upright or -180 < y < 1320


def open_path(strokes, q=2):
    todo = []
    for p in strokes:
        r = np.round((p + [X0, Y0]) / q).astype(int)
        r = [t for i, t in enumerate(r) if i == 0 or (t != r[i - 1]).any()]
        if len(r) > 1:
            todo.append((r, (np.abs(r[0] - r[-1]) <= 1).all() and len(r) > 3))
    s, cx, cy = '', 0, 0
    num = lambda v: str(v) if v < 0 or s[-1:] in 'mlz' or not s else f' {v}'
    while todo:
        # The nearest one next: short jumps pack smaller. Each keeps its own direction, so it is drawn the same.
        r, shut = todo.pop(min(range(len(todo)), key=lambda i: math.dist(todo[i][0][0], (cx, cy))))
        s += 'm'
        s += num(int(r[0][0] - cx))
        s += num(int(r[0][1] - cy))
        for a, b in zip(r, r[1 : len(r) - shut]):
            s += num(int(b[0] - a[0]))
            s += num(int(b[1] - a[1]))
        cx, cy = r[-1 - shut]
        if shut:
            s += 'z'
            cx, cy = r[0]
    return s


def plaza():
    """The round square and its compass, as scene.py lays them."""
    u, cx, cy = 1920 / 36, 1010, 845
    ring = lambda r, z: f'<ellipse pathLength="1" cx="{cx}" cy="{cy - z * 46.2:.0f}" rx="{r * u:.0f}" ry="{r * u / 2:.0f}"/>'
    star = []
    for i in range(4):
        for L, w, a in ((1.764, 0.273, 90 * i), (0.29, 0.29, 90 * i + 45)):
            t = math.radians(a)
            star.append((cx + math.sin(t) * L * u, cy - 9 - math.cos(t) * L * u / 2))
    d = 'M' + 'L'.join(f'{x:.0f} {y:.0f}' for x, y in star) + 'z'
    for i in range(4):
        t = math.radians(90 * i + 45)
        d += 'M' + 'L'.join(f'{cx + math.sin(t) * L * u:.0f} {cy - 9 - math.cos(t) * L * u / 2:.0f}' for L in (0.29, 1.05))
    # from the compass outward: the order they are drawn in
    return f'<path pathLength="1" d="{d}"/>' + ring(1.91, 0.22) + ring(2.1, 0.2) + ring(5.15, 0.1) + ring(7.75, 0.08) + ring(8.3, 0.05)


def outside(p):
    """What of a road's edge lies outside the round square, cut where it meets the rim."""
    far = lambda q: np.hypot((q[0] + X0 - 1010) / 443, (q[1] + Y0 - 843) / 221.5) - 1
    runs, run = [], []
    for a, b in zip(p, p[1:]):
        if far(a) >= 0:
            run.append(a)
        if (far(a) < 0) != (far(b) < 0):
            lo, hi = (a, b) if far(a) < 0 else (b, a)
            for _ in range(20):
                mid = (lo + hi) / 2
                lo, hi = (mid, hi) if far(mid) < 0 else (lo, mid)
            run.append(hi)
            if far(b) < 0:
                runs.append(run)
                run = []
    if far(p[-1]) >= 0:
        run.append(p[-1])
    return [np.array(r) for r in [*runs, run] if len(r) > 1]


def main():
    scene.square('wide')
    V = np.array(toon.V)
    big = [i for i, f in enumerate(toon.F) if len(toon.V) and np.ptp(V[f][:, 0]) < 60]  # not the ground
    F, I, S = ([l[i] for i in big] for l in (toon.F, toon.FI, toon.FS))
    P = to_px(V)
    print(len(F), 'faces', len(WIRES), 'wires')
    z = depth_map(V, F, P)
    found = defaultdict(list)
    D = V @ TOWARD
    for t, (a, b) in edges(V, F, I, S):
        if t and t not in ('none', 'plot'):
            found[t] += seen(P[[a, b]], D[[a, b]], z, 0.09)
    for t, w in WIRES:
        if t in ('road', 'paths'):  # they end at the round square's edge
            w = w[np.hypot(w[:, 0] - (1010 - 960) * 36 / 1920, w[:, 1] - (540 - 845) * 36 / 960) > 8.35]
        if len(w) and t and t not in ('none', 'plot'):
            found[t] += seen(to_px(w), w @ TOWARD, z, 0.2)
    drawn = np.zeros((H, W), np.uint8)
    out = []
    for tags, near, short, eps in GROUPS:
        strokes = []
        for t in tags:
            strokes += once(chain(found[t]), near, drawn)
        strokes = [cv2.approxPolyDP(p.astype(np.float32).reshape(-1, 1, 2), eps, False).reshape(-1, 2) for p in strokes if len(p) * 1.5 > short and wanted(tags, p)]
        out.append(strokes)
        print(tags, len(strokes), 'strokes', sum(map(len, strokes)), 'points')
    lamps = []
    for t, w, n in LAMPS:
        if (n[0] - n[1]) @ TOWARD < 0.15:
            continue
        p = to_px(w)
        s = seen(np.vstack([p, p[:1]]), np.r_[w @ TOWARD, w[0] @ TOWARD], z, 0.25)
        if s and sum(map(len, s)) * 1.5 > 0.85 * np.linalg.norm(np.diff(np.vstack([p, p[:1]]), axis=0), axis=1).sum():
            if not wanted(t, p) or t == 'far' and (p.mean(0) + [X0, Y0])[1] < 60:
                continue
            lamps.append((t, cv2.approxPolyDP(p.astype(np.float32).reshape(-1, 1, 2), 1.6, True).reshape(-1, 2)))
    print(len(lamps), 'windows')
    return out, lamps


# ---- The markup ----------------------------------------------------------------------------
BOARD = (
    '<div class="opening__board"><div role="status"><p>Opening the gates…</p>'
    '<p class="opening__late">This is taking longer than it should.</p></div>'
    '<button class="opening__late">Try again</button></div>'
)


def wordmark():
    """Waymark in the title's letters (Rakkas, OFL), as an outline: the font itself comes later."""
    font = TTFont(ROOT / 'node_modules/@fontsource/rakkas/files/rakkas-latin-400-normal.woff2')
    glyphs, names, x = font.getGlyphSet(), font.getBestCmap(), 0
    pen = SVGPathPen(glyphs, lambda v: str(round(v)))
    k = 100 / font['head'].unitsPerEm
    for letter in 'Waymark':
        g = glyphs[names[ord(letter)]]
        g.draw(TransformPen(pen, (k, 0, 0, -k, x, 0)))
        x += g.width * k
    return f'<svg class="opening__name" viewBox="0 -72 {round(x)} 98" aria-hidden="true"><path d="{pen.getCommands()}"/></svg>'


def page(drawn, lamps):
    lines = ''.join(f'<path class="line line--{i}" d="{d}"/>' for i, d in enumerate(drawn, 2))
    # The near windows first; the rest in three groups that glow in turn.
    lamps = sorted(lamps, key=lambda l: l[0] not in ('house', 'tower'))
    near = [d for t, d in lamps if t in ('house', 'tower')]
    rest = [d for t, d in lamps if t not in ('house', 'tower')]
    groups = [near, *(rest[i::3] for i in range(3))]
    # Each path starts from 0 0; together they go on from where the last one began.
    glows = ''.join('<path d="' + ''.join(f'M0 0{d}' for d in g) + '"/>' for g in groups)
    return (
        '<div class="opening"><div class="opening__wood"></div><div class="opening__view" aria-hidden="true"><svg class="stage" viewBox="0 0 960 540">'
        f'<g class="line line--1"><g transform="scale(.5)">{plaza()}</g></g>{lines}</svg>'
        f'<svg class="stage lamps" viewBox="0 0 960 540">{glows}'
        f'<ellipse class="glint" cx="505" cy="421" rx="221" ry="110.500" pathLength="100"/></svg></div>{wordmark()}{BOARD}</div>\n'
    )


if __name__ == '__main__':
    out, lamps = main()
    out[0] = [r for p in out[0] for r in outside(np.asarray(p, float))]
    html = page([open_path(s) for s in out], [[t, open_path([np.vstack([p, p[:1]])])] for t, p in lamps])
    (ROOT / 'src/core/opening/opening.html').write_text(html, encoding='utf-8')
