"""Draws the five samples of round 2 from the app's own pictures (src/assets/places):
  python draw.py   writes drawn/* and the samples' markup, *.html
Run it again when art/draw.py has drawn the square or the gate anew."""
import io
import json
from pathlib import Path

import brotli
import cv2
import numpy as np
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from PIL import Image, ImageFilter

from cells import cells, ink, palette, path, simple

HERE = Path(__file__).parent
ROOT = HERE.parents[3]
ART = ROOT / 'src/assets/places'
OUT = HERE / 'drawn'
OUT.mkdir(exist_ok=True)
STAGE = json.loads((ART / 'places.json').read_text())['square']['stage']
INK = '#24160e'


def load(name):
    return np.array(Image.open(ART / name).convert('RGB'))


def weigh(name, text):
    data = text if isinstance(text, bytes) else text.encode()
    print(f'{name}: {len(data) if isinstance(text, bytes) else len(brotli.compress(data))} B')


def flat(found, eps, q=2, origin=(0, 0)):
    """Shapes of one color share a path, in as few layers as what lies on what allows."""
    layers, placed = {}, []
    for c in found:
        x, y, w, h = c['box']
        under = [
            p[4] for p in placed if p[0] < x + w and x < p[0] + p[2] and p[1] < y + h and y < p[1] + p[3]
        ]
        depth = max(under) + 1 if under else 0
        # A color already lying on that layer or one just above costs less than a new path.
        for d in range(depth, depth + 3):
            if (d, c['fill']) in layers:
                depth = d
                break
        layers.setdefault((depth, c['fill']), []).append(simple(c['points'], eps))
        placed.append((x, y, w, h, depth))
    return ''.join(
        f'<path fill="{f}" d="{path(ps, q, origin)}"/>' for (_, f), ps in sorted(layers.items(), key=lambda i: i[0][0])
    )


# ---- The gate -------------------------------------------------------------------------------
# On 1920 x 1080, twice as large while it is traced.
HOLE = [(783, 737), (783, 569), (796, 510), (821, 461), (853, 420), (906, 388), (960, 369)]
HOLE += [(1920 - x, y) for x, y in HOLE[-2::-1]]


def gate():
    big = cv2.resize(load('gate-1920.avif'), None, fx=2, fy=2, interpolation=cv2.INTER_CUBIC)
    found = cells(big, ink(big, 95, 38, 13), 260)
    hole = np.float32(HOLE).reshape(-1, 1, 2)

    def keep(c, x0, x1, small):
        x, y, w, h = (v / 2 for v in c['box'])
        mx, my = x + w / 2, y + h / 2
        if x + w < x0 or x > x1 or y > 1080:
            return False
        if x > 776 and x + w < 1144 and cv2.pointPolygonTest(hole, (float(mx), float(my)), True) > 6:
            return False  # the doors are drawn apart
        if 776 < mx < 1144 and 380 < my < 737 and w > 60 and c['color'][0] < 185 and c['color'][2] < 100:
            return False  # one ran out through a gap in the arch: drawn by hand
        if abs(mx - 960) < 45 and 300 < my < 350 and w < 90:
            return False  # and the compass over them
        if 690 < mx < 760 and 445 < my < 545 or 1160 < mx < 1230 and 445 < my < 545:
            return w > 200  # and the lanterns
        return c['area'] > small(mx, my)

    def by_hand():
        lamp = lambda x: (
            f'<path fill="{INK}" d="M{x - 30} 482l12-26h36l12 26v6h-4v56h-52v-56h-4z"/>'
            f'<path fill="#ffe28a" d="M{x - 17} 496h34v32h-34z"/>'
        )
        return (
            f'<circle cx="960" cy="318" r="36" fill="#f9e9c4" stroke="{INK}" stroke-width="4"/>'
            f'<path fill="#c14438" stroke="{INK}" stroke-width="4" d="M767 509l26-57 27 11-23 46z"/>'
            '<path fill="#1f7c86" d="M960 285l9 33-9 33-9-33z"/><path fill="#b23a2e" d="M927 318l33-8 33 8-33 8z"/>'
            + lamp(724)
            + lamp(1196)
        )

    # The bushes' own dark, under their leaves.
    bushes = ''.join(
        f'<circle cx="{x}" cy="{y}" r="{r}"/>'
        for x, y, r in ((731, 745, 38), (1192, 745, 38), (558, 830, 46), (249, 935, 48), (1391, 862, 46))
    )
    hole_d = 'M' + ' '.join(f'{x} {y}' for x, y in HOLE) + 'z'
    for name, x0, x1, small, eps, colors in (
        ('phone', 640, 1280, lambda x, y: 420 if y > 180 else 2000, 4.5, 18),
        ('wide', 0, 1920, lambda x, y: 420 if abs(x - 960) < 320 and y > 180 or 90 < y < 260 and 280 < x < 1640 else 1500, 5, 22),
    ):
        kept = [c for c in found if keep(c, x0, x1, small)]
        palette(kept, colors)
        svg = (
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x0} 0 {x1 - x0} 1080">'
            f'<path fill="{INK}" fill-rule="evenodd" d="M0 0h1920v1080H0z{hole_d}"/>'
            f'<g fill="#35501f">{bushes}</g>{flat(kept, eps)}'
        )
        # Traced at twice the size in steps of 2: one step is one px of the picture.
        svg += f'{by_hand()}<path fill="none" stroke="{INK}" stroke-width="5" d="{hole_d}"/></svg>'
        (OUT / f'gate-{name}.svg').write_text(svg)
        weigh(f'gate-{name}.svg', svg)



def leaf():
    """The left door, from its hinge to the middle; the right one is the same, turned over."""
    d = 'M0 380V207l13-59 25-49 32-41 53-32 61-24V380z'
    return (
        f'<svg class="gate__door" viewBox="0 0 184 380"><path fill="#a76a38" d="{d}"/>'
        '<path fill="#7a4a28" d="M0 210l13-62 25-49 32-41 53-32 61-24v46l-58 24-44 38-32 52-16 72v146H0z"/>'
        f'<path fill="none" stroke="#6b3f20" stroke-width="5" d="M38 101v279M74 57v323M111 34v346M148 18v362"/>'
        f'<path fill="{INK}" d="M4 118h176v18H4zM0 221h180v18H0zM0 319h180v18H0z"/>'
        '<path fill="none" stroke="#e8a93a" stroke-width="9" stroke-linecap="round" stroke-dasharray="0 46" d="M20 127h165M20 230h165M20 328h165"/>'
        f'<circle cx="146" cy="203" r="13" fill="none" stroke="{INK}" stroke-width="11"/><circle cx="146" cy="203" r="13" fill="none" stroke="#e8a93a" stroke-width="6"/>'
        f'<path fill="none" stroke="{INK}" stroke-width="5" d="{d}"/></svg>'
    )


# ---- The square ----------------------------------------------------------------------------
# One canvas in stage px: the tall picture (0, -1250, 1920 x 3200) and the wide one over it.
ORIGIN = (320, 1250)


def square():
    """The canvas, and its patches: each with the place it belongs to, if any."""
    canvas = np.full((3200, 2560, 3), 128, np.uint8)
    canvas[:, 320:2240] = cv2.resize(load('square-tall.avif'), (1920, 3200), interpolation=cv2.INTER_CUBIC)
    canvas[770:2570] = load('square-2560.avif')
    outlines = {k: (np.float32(v['outline']) + np.float32(ORIGIN)).reshape(-1, 1, 2) for k, v in STAGE['places'].items()}
    return canvas, outlines


def place_of(c, outlines):
    if c['area'] > 60000:
        return None
    dots = c['points'][:: max(1, len(c['points']) // 16)]
    for k in ('board', 'market', 'house', 'tower', 'caravanserai', 'arena'):
        near = [cv2.pointPolygonTest(outlines[k], (float(x), float(y)), True) > -12 for x, y in dots]
        if sum(near) > (0.75 if k == 'house' else 0.9) * len(near):
            return k


def is_window(c):
    r, g, b = c['color']
    return r > 215 and 130 < g < 225 and b < 135 and r - b > 95 and c['area'] < 2500 and c['box'][3] > c['box'][2] * 0.9


def soft(canvas, box, width, name, quality):
    x, y, w, h = box
    img = Image.fromarray(canvas[y + 1250 : y + 1250 + h, x + 320 : x + 320 + w])
    # Blurred here: a blur in the browser costs a slow phone 0.3 seconds.
    img = img.resize((width, round(h * width / w)), Image.LANCZOS).filter(ImageFilter.GaussianBlur(0.9))
    data = io.BytesIO()
    img.save(data, 'AVIF', quality=quality, speed=0)
    (OUT / f'{name}.avif').write_bytes(data.getvalue())
    weigh(f'{name}.avif', data.getvalue())



def silhouette(found, grow, eps, q=2):
    """The shapes and the ink between them, as one dark shape."""
    x0 = min(c['box'][0] for c in found) - 20
    y0 = min(c['box'][1] for c in found) - 20
    x1 = max(c['box'][0] + c['box'][2] for c in found) + 20
    y1 = max(c['box'][1] + c['box'][3] for c in found) + 20
    m = np.zeros((y1 - y0, x1 - x0), np.uint8)
    for c in found:
        cv2.fillPoly(m, [(c['points'] - [x0, y0]).astype(np.int32)], 1)
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((grow * 2 + 3,) * 2, np.uint8))
    m = cv2.dilate(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (grow * 2 - 1,) * 2))
    outer = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)[0]
    ps = [simple(c.reshape(-1, 2) + [x0, y0], eps) for c in outer if cv2.contourArea(c) > 300]
    return path(ps, q, ORIGIN)


def inside(c, x0, y0, x1, y1):
    x, y, w, h = c['box']
    return x0 < x + w / 2 - ORIGIN[0] < x1 and y0 < y + h / 2 - ORIGIN[1] < y1


def find_windows(canvas):
    """Every lit window, the far pale ones too: found at three strengths of ink."""
    out, seen = [], np.zeros(canvas.shape[:2], bool)
    for dark, ridge in ((105, 35), (135, 26), (160, 18)):
        for c in cells(canvas, ink(canvas, dark, ridge, 9), 45, (1e9, 0)):
            x, y, w, h = c['box']
            if (
                is_window(c)
                and c['area'] > max(70, 0.45 * w * h)
                and w > 7
                and inside(c, -60, -320, 2060, 560 if x > 1120 else 850)
                and not seen[y + h // 2, x + w // 2]
            ):
                out.append(c)
                seen[y : y + h, x : x + w] = True
    return out


STAR = 'M0-94L17-17 94 0 17 17 0 94-17 17-94 0-17-17z'
# The round square, its compass and the road, as art/scene.py lays them, on the stage.
GREENS = '<ellipse cx="521" cy="1297" rx="278" ry="164"/><ellipse cx="1500" cy="1297" rx="250" ry="164"/>'
PLAZA = (
    '<ellipse cx="1010" cy="858" rx="422" ry="203"/><ellipse cx="1010" cy="855" rx="408" ry="193"/>'
    '<ellipse cx="1010" cy="858" rx="274" ry="131"/><ellipse cx="1010" cy="858" rx="111" ry="54"/>'
)
ROAD = 'M947 1058c-10 70-4 100 30 180 40 90 36 170 0 260-40 100-90 230-90 360M1054 1058c-6 50-14 80 14 150 50 120 50 200 20 310-30 100-76 240-76 340'


def lines(places, far):
    """2. The square in gold line: the plaza first, then each place, then the roofs behind."""
    s = f'<g class="line line--1"><g transform="scale(.5)">{GREENS}{PLAZA}<path d="{ROAD}"/><path transform="translate(1010 858)scale(.98 .47)" d="{STAR}"/></g></g>'
    for i, ids in enumerate((('tower', 'board'), ('caravanserai',), ('house', 'market'), ('arena',)), 2):
        d = path([simple(c['points'], 2.6) for c in places if c['place'] in ids], 2, ORIGIN)
        s += f'<path class="line line--{i}" d="{d}"/>'
    d = path([simple(c['points'], 5) for c in far], 2, ORIGIN)
    s += f'<path class="line line--6" d="{d}"/>'
    weigh('lines', s)
    return s


NIGHT = ['#1c110a', '#2d1c11', '#3d2819', '#503521', '#66452b']


def night(places, far, lit):
    """3. The square after dark: browns by how light each patch is by day, and the windows apart."""
    far = [c for c in far if c['area'] > 1400]
    kept = []
    for c in sorted(places + far, key=lambda c: -c['area']):
        if not any(abs(c['box'][0] - w['box'][0]) < 5 and abs(c['box'][1] - w['box'][1]) < 5 for w in lit):
            shade = (c['color'] @ [0.3, 0.59, 0.11] - 58) / 40
            kept.append({**c, 'fill': NIGHT[int(np.clip(shade, 0, 4))]})
    s = f'<path fill="#150c06" d="{silhouette(kept, 4, 4)}"/>{flat(kept, 4, 2, ORIGIN)}'
    weigh('night', s)
    # The places' windows first, then the town's, five groups from near to far.
    order = sorted(lit, key=lambda c: -c['box'][1])
    groups = [order[i::5] for i in range(5)]
    w = ''.join(f'<path d="{path([simple(c["points"], 2.4) for c in g], 2, ORIGIN)}"/>' for g in groups)
    weigh('windows', w)
    return s, w


def painted(places):
    """4. The six places in their own colors, each a group of its own."""
    palette(places, 20)
    out = {}
    for k in ('arena', 'tower', 'caravanserai', 'house', 'board', 'market'):
        mine = [c for c in places if c['place'] == k]
        out[k] = f'<path fill="{INK}" d="{silhouette(mine, 4, 2.6)}"/>{flat(mine, 2.6, 2, ORIGIN)}'
    weigh('painted', ''.join(out.values()))
    return out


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
    d = pen.getCommands()
    weigh('wordmark', d)
    return f'<svg class="opening__name" viewBox="0 -72 {round(x)} 98" aria-hidden="true"><path d="{d}"/></svg>'


BOARD = (
    '<div class="opening__board"><div role="status"><p>Opening the gates…</p>'
    '<p class="opening__late">This is taking longer than it should.</p></div>'
    '<button class="opening__late">Try again</button></div>'
)
ICONS = {
    'arena': 'M5 2h2.4v20H5zM7.4 4l12 4.5-12 5z',
    'tower': 'M3 10h4v4H3zM10 10h11v4H10z',
    'caravanserai': 'M4 8h12v1h2a3.5 3.5 0 010 7h-2.6A6 6 0 014 14zm12 3v3h2a1.5 1.5 0 000-3zM3 20h14v2H3z',
    'board': 'M5 3h14v18H5zM8 8h8v2H8zM8 13h8v2H8z',
    'house': 'M12 3L2.5 12H6v8h12v-8h3.5z',
    'market': 'M12 8a6.5 6.5 0 110 13 6.5 6.5 0 010-13zM11 7q1-5 7-5v2q-4 0-5 3z',
}
SIGNS = {
    'arena': 'The Arena',
    'tower': 'Signal Tower',
    'caravanserai': 'Caravanserai',
    'house': 'Your House',
    'board': 'Notice Board',
    'market': 'Market',
}
DOCK = {'tower': 'Tower', 'caravanserai': 'Khan', 'board': 'Quests', 'house': 'House', 'market': 'Market'}


def pages(d):
    """The markup each sample adds beside #root."""
    icon = lambda k: f'<svg viewBox="0 0 24 24" fill-rule="evenodd"><path d="{ICONS[k]}"/></svg>'
    view = lambda inside, more='': f'<div class="opening__view" aria-hidden="true">{inside}</div>{more}'
    stage = lambda g, cls='': f'<svg class="stage {cls}" viewBox="0 0 960 540">{g}</svg>'
    # Shapes drawn by hand are in stage px; the traced paths in steps of 2.
    half = lambda g: f'<g transform="scale(.5)">{g}</g>'
    plaza = ''.join(
        f'<ellipse cx="1010" cy="{y}" rx="{rx}" ry="{ry}" fill="{f}"/>'
        for y, rx, ry, f in (
            (861, 424, 206, '#150c06'),
            (858, 420, 201, '#6b4629'),
            (856, 405, 191, '#a87743'),
            (858, 275, 132, '#8a5f36'),
            (858, 262, 125, '#b08049'),
            (858, 111, 54, '#e8a93a'),
            (858, 100, 47, '#b08049'),
        )
    )
    ground = (
        f'<g fill="#2b2413" stroke="#150c06" stroke-width="7">{GREENS}</g><g fill="#5a3823" stroke="#150c06" stroke-width="7">'
        '<path d="M947 1058c-10 70-4 100 30 180 40 90 36 170 0 260-40 100-90 230-90 360h111c0-100 46-240 76-340 30-110 30-190-20-310-28-70-20-100-14-150z"/></g>'
    )
    # The street lamps, as the painting has them: (foot x, foot y).
    posts = ((-120, 868), (1372, 658), (1462, 762), (799, 1556), (1212, 1614), (2030, 882))
    lamps = ''.join(
        f'<path fill="#150c06" d="M{x - 4} {y}v-92h-26v-6h60v6h-22v92z"/><path fill="#ffc24d" d="M{x - 28} {y - 90}h14v20h-14zM{x + 14} {y - 90}h14v20h-14z"/>'
        for x, y in posts
    )
    day = ''.join(
        f'<ellipse cx="1010" cy="{y}" rx="{rx}" ry="{ry}" fill="{f}"/>'
        for y, rx, ry, f in (
            (861, 424, 206, INK),
            (858, 420, 201, '#d3a268'),
            (856, 405, 191, '#f7dfaa'),
            (858, 275, 132, '#dfb983'),
            (858, 262, 125, '#f7dfaa'),
            (858, 113, 55, INK),
            (858, 110, 53, '#e8a93a'),
            (858, 99, 47, '#fae9bf'),
        )
    )
    star = lambda x, y: (
        f'<g transform="translate(1010 858)scale(.98 .47)" stroke="{INK}" stroke-width="3"><path fill="{x}" d="{STAR}"/>'
        f'<path fill="{y}" d="M0 0v-94L17-17zM0 0h94L17 17zM0 0v94L-17 17zM0 0h-94L-17-17z"/></g>'
    )
    door = f'<div class="gate__half">{d["door"]}</div>'
    painted = ''.join(f'<g class="place place--{i}">{g}</g>' for i, g in enumerate(d['painted'].values(), 1))
    signs = ''.join(f'<s class="sign sign--{k}"><i>{icon(k)}</i><b>{v}</b></s>' for k, v in SIGNS.items())
    dock = ''.join(f'<span class="sign--{k}"><i>{icon(k)}</i>{v}</span>' for k, v in DOCK.items())
    compass = (
        '<svg class="compass__stone" viewBox="-422 -422 844 844"><g stroke="#24160e" stroke-width="4">'
        '<circle r="420" fill="#d3a268"/><circle r="400" fill="#f7dfaa"/><circle r="275" fill="#dfb983"/>'
        '<circle r="261" fill="#f7dfaa"/><circle r="111" fill="#e8a93a"/><circle r="99" fill="#fae9bf"/></g></svg>'
        '<svg class="compass__star" viewBox="-100 -100 200 200"><g stroke="#24160e" stroke-width="2" stroke-linejoin="round">'
        + ''.join(
            f'<g transform="rotate({a})"><path fill="{l}" d="M0 0L{-w} {-w}L0 {-r}z"/><path fill="{m}" d="M0 0L{w} {-w}L0 {-r}z"/></g>'
            for a, r, w, l, m in (
                *((a, 62, 9, '#f0b13c', '#c8553d') for a in (45, 135, 225, 315)),
                *((a, 93, 15, '#f0b13c', '#1f7c86') for a in (0, 90, 180, 270)),
            )
        )
        + '</g></svg>'
    )
    wood = '<div class="opening__wood"></div>'
    out = {
        'gates': (
            '<div class="gate" aria-hidden="true"><div class="gate__light"></div>'
            f'{door}{door.replace("gate__half", "gate__half gate__half--right")}<div class="gate__wall"></div><div class="gate__glow"></div></div>{BOARD}'
        ),
        'drawing': wood + view(stage(d['lines']), d['name'] + BOARD),
        'night': wood + view(stage(half(ground + plaza + star('#e8a93a', '#6b4629')) + d['night'] + half(lamps), 'town') + stage(d['windows'], 'windows'), BOARD),
        'signs': view(
            f'<div class="soft"></div>{stage(half(day + star('#f0b13c', '#1f7c86')) + painted)}{signs}',
            '<div class="bars" aria-hidden="true"><u></u><u></u><u></u></div>'
            f'<div class="dock" aria-hidden="true">{dock}</div>{BOARD}',
        ),
        'compass': wood + view(f'<div class="compass">{compass}</div>', d['name'] + BOARD),
    }
    for name, html in out.items():
        html = f'<div class="opening">{html}</div>'
        (HERE / f'{name}.html').write_text(html + '\n')
        weigh(f'{name}.html', html)


TALL, WIDE = (0, -1250, 1920, 3200), (-320, -480, 2560, 1800)

if __name__ == '__main__':
    gate()
    canvas, outlines = square()
    line = ink(canvas, 105, 35, 9).astype(np.uint8)
    # The house's roof and the ring of the arena run out into the ground without this.
    for k in ('house', 'arena'):
        cv2.polylines(line, [outlines[k].astype(np.int32)], True, 1, 3)
    line = line > 0
    whole = [{**c, 'place': place_of(c, outlines)} for c in cells(canvas, line, 60, (1e9, 0))]
    cut = [{**c, 'place': place_of(c, outlines)} for c in cells(canvas, line, 60, (2500, 20))]
    places = [c for c in whole if c['place'] and c['area'] > 130 and not (c['place'] == 'tower' and sum(c['box'][1::2]) < 1285)]
    # The roofs behind are paler, and so is their ink.
    pale = cells(canvas, ink(canvas, 165, 14, 9), 60, (1e9, 0))
    far = [
        c
        for c in pale
        if (1100 if 340 < c['box'][0] - 320 else 2800) < c['area'] < 40000
        and inside(c, -60, -330, 2060, 640)
        and not place_of(c, outlines)
        and not any(cv2.pointPolygonTest(o, [float(c['box'][i] + c['box'][i + 2] / 2) for i in (0, 1)], False) > 0 for o in outlines.values())
    ]
    print(len(places), 'and', len(far), 'patches')
    drawn = {
        'door': leaf(),
        'name': wordmark(),
        'lines': lines(places, far),
        'painted': painted([c for c in cut if c['place'] and c['area'] > 130 and not (c['place'] == 'tower' and sum(c['box'][1::2]) < 1285)]),
    }
    soft(canvas, (385, -778, 1400, 2640), 34, 'far', 45)
    soft(canvas, TALL, 120, 'soft-phone', 50)
    soft(canvas, WIDE, 160, 'soft-wide', 50)
    drawn['night'], drawn['windows'] = night(places, far, find_windows(canvas))
    pages(drawn)
