"""The gate of round 3, from the app's own two pictures of it (src/assets/places/gate-*.avif):
  python gate.py   writes drawn/gates-wide.svg and gate.json (what page.py puts in the markup)
An upright window gets the upright painting, so both towers and both lanterns are in it."""
import json
import sys
from pathlib import Path

import cv2
import numpy as np

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE.parent / 'round2'))
import draw as two  # noqa: E402
from cells import cells, ink, palette  # noqa: E402

INK = two.INK
CREAM, RED, TEAL, GOLD = '#f7e2b4', '#c8453a', '#1f7c86', '#f0b13c'
num = lambda v: f'{v:.1f}'.rstrip('0').rstrip('.')


# Half the arch from its foot to its point, in painted px: the doors' edge and the stones' edge.
PHONE = dict(
    file='gate-780.avif', size=(780, 1688), mid=390, foot=1077,
    door=[(241, 1077), (241, 889), (248, 841), (269, 799), (302, 766), (343, 739), (390, 724)],
    stone=[(216, 1106), (216, 889), (232, 825), (249, 792), (288, 751), (337, 720), (390, 701.5)],
    lamps=(207.5, 572.5), lamp=(803, 1), compass=(390, 661, 36, 31), sign=(390, 432, 1),
)  # fmt: skip
WIDE = dict(
    file='gate-1920.avif', size=(1920, 1080), mid=960, foot=737,
    door=[(783, 737), (783, 569), (796, 510), (821, 461), (853, 420), (906, 388), (960, 369)],
    stone=[(753, 767), (753, 569), (767, 509), (793, 452), (836, 408), (898, 369), (960, 350)],
    lamps=(724, 1196), lamp=(448, 1.12), compass=(960, 315, 39, 34), sign=(960, 88, 1.12),
)  # fmt: skip


def both(half, mid):
    return half + [(2 * mid - x, y) for x, y in half[-2::-1]]


def shape(ps):
    return 'M' + 'L'.join(f'{num(x)} {num(y)}' for x, y in ps) + 'z'


def arch(g):
    """The red and white stones round the doors, clean: joints from edge to edge."""
    inner, outer, mid = g['door'], g['stone'], g['mid']
    blocks = []
    # The straight foot of the arch in five, then the bow's five.
    x0, x1, y0, y1 = outer[0][0], inner[0][0], outer[0][1], inner[1][1]
    for i in range(5):
        a, b = y0 + (y1 - y0) * i / 5, y0 + (y1 - y0) * (i + 1) / 5
        blocks.append([(x0, a), (x1, a), (x1, b), (x0, b)])
    for i in range(1, 6):
        blocks.append([outer[i], inner[i], inner[i + 1], outer[i + 1]])
    red = [b for i, b in enumerate(blocks) if i % 2]
    flip = lambda b: [(2 * mid - x, y) for x, y in b]
    # The crown is one stone of each color, as in the painting.
    red = [b for b in red if b != blocks[-1]] + [flip(b) for i, b in enumerate(blocks) if i % 2]
    legs = [(inner[0][0], outer[0][1])] + inner[1:]
    ring = shape(both(outer, mid) + both(legs, mid)[::-1])
    white = [b for i, b in enumerate(blocks) if not i % 2]
    return (
        f'<path fill="{CREAM}" d="{ring}"/>'
        f'<g stroke="{INK}" stroke-width="2.4" stroke-linejoin="round"><path fill="{RED}" d="{"".join(map(shape, red))}"/>'
        f'<path fill="none" d="{"".join(map(shape, white + [flip(b) for b in white]))}"/></g>'
    )


def by_hand(g, name):
    ly, k = g['lamp']
    lamp = lambda x: (
        f'<g transform="translate({num(x)} {num(ly)})scale({k})"><path fill="{INK}" d="M-5 0h10v8l20 13v24h-3v42h-44V45h-3V21L-5 8z"/>'
        '<path fill="#ffe28a" d="M-15 45h30v29h-30z"/></g>'
    )
    cx, cy, rx, ry = g['compass']
    x, y, s = g['sign']
    sign = (
        f'<g transform="translate({x} {y})scale({s})"><path fill="#6b3f20" stroke="{INK}" stroke-width="5" d="M-140 0h22v140h-22zM118 0h22v140h-22z"/>'
        f'<path fill="{INK}" d="M-186 10h372v98h-372z"/><path fill="#43281a" d="M-181 15h362v88h-362z"/>'
        f'<path fill="none" stroke="#a8703a" stroke-width="3" d="M-174 22h348v74h-348zM-181 59h24M181 59h-24"/>'
        f'<path fill="{GOLD}" transform="translate({num(-name[1] * 0.41)} 80)scale(.82)" d="{name[0]}"/></g>'
    )
    return (
        f'<ellipse cx="{cx}" cy="{cy}" rx="{rx}" ry="{ry}" fill="#f9e9c4" stroke="{INK}" stroke-width="3.5"/>'
        f'<path fill="{TEAL}" d="M{cx} {cy - ry + 5}l8 {ry - 5}-8 {ry - 5}-8-{ry - 5}z"/><path fill="{RED}" d="M{cx - rx + 5} {cy}l{rx - 5}-7 {rx - 5} 7-{rx - 5} 7z"/>'
        + arch(g) + lamp(g['lamps'][0]) + lamp(g['lamps'][1]) + sign
    )


def wall(g, small, eps, colors, name, bushes):
    """The painting without its doors, as flat shapes; its hole is where the doors hang."""
    big = cv2.resize(two.load(g['file']), None, fx=2, fy=2, interpolation=cv2.INTER_CUBIC)
    found = cells(big, ink(big, 95, 38, 13), 200)
    w, h = g['size']
    stones = np.float32(both([(g['stone'][0][0], g['foot'])] + g['stone'][1:], g['mid'])).reshape(-1, 1, 2)
    sx, sy, s = g['sign']
    ly, k = g['lamp']
    kept = []
    for c in found:
        x, y, cw, ch = (v / 2 for v in c['box'])
        mx, my = x + cw / 2, y + ch / 2
        dots = c['points'][:: max(1, len(c['points']) // 24)] / 2
        far = [cv2.pointPolygonTest(stones, (float(a), float(b)), True) for a, b in dots]
        if np.mean(np.array(far) > -3) > 0.8:
            continue  # the doors and their stones: drawn clean
        if any(abs(mx - x) < 32 * k and ly - 6 < my < ly + 100 * k and cw < 70 for x in g['lamps']):
            continue
        cx, cy, rx, ry = g['compass']
        if abs(mx - cx) < rx and abs(my - cy) < ry + 4 and cw < 90:
            continue
        if abs(mx - sx) + cw / 2 < 184 * s and sy + 12 * s < y and y + ch < sy + 106 * s:
            continue  # behind the sign
        edge = x < 4 or y < 4 or x + cw > w - 4 or y + ch > h - 4
        if c['area'] > (400 if edge else small(mx, my, c)):
            kept.append(c)
    palette(kept, colors)
    leaves = ''.join(f'<circle cx="{x}" cy="{y}" r="{r}"/>' for x, y, r in bushes)
    hole_d = shape(both(g['door'], g['mid']))
    return (
        f'<clipPath id="g"><path clip-rule="evenodd" d="M0 0h{w}v{h}H0z{hole_d}"/></clipPath><g clip-path="url(#g)"><path fill="{INK}" d="M0 0h{w}v{h}H0z"/><g fill="#35501f">{leaves}</g>'
        f'{two.flat(kept, eps)}</g>{by_hand(g, name)}<path fill="none" stroke="{INK}" stroke-width="4" d="{hole_d}"/>'
    )


def door():
    """The left leaf, from its hinge to the middle; the right one is the same, turned over."""
    d = shape([(x - 241, y - 724) for x, y in PHONE['door']] + [(149, 353)])
    return (
        f'<svg class="gate__door" viewBox="0 0 149 353" preserveAspectRatio="none"><path fill="#a76a38" d="{d}"/>'
        '<path fill="#7a4a28" d="M0 165l7-48 21-42 33-33 41-27 47-15v38l-46 21-37 34-26 48-12 62v150H0z"/>'
        '<path fill="none" stroke="#5f3a1e" stroke-width="3.5" d="M30 90v262M60 60v292M89.500 38v314M119 20v332"/>'
        f'<path fill="{INK}" d="M8 105h136v17H8zM4 204h140v17H4zM4 301h140v17H4z"/>'
        f'<path fill="none" stroke="{GOLD}" stroke-width="8" stroke-linecap="round" stroke-dasharray="0 37" d="M19 113.500h120M19 212.500h120M19 309.500h120"/>'
        f'<circle cx="119" cy="186" r="12" fill="none" stroke="{INK}" stroke-width="10"/><circle cx="119" cy="186" r="12" fill="none" stroke="{GOLD}" stroke-width="5.500"/>'
        f'<path fill="none" stroke="{INK}" stroke-width="4" d="{d}"/></svg>'
    )


def gate():
    mark = two.wordmark()
    name = mark.split(' d="')[1].split('"')[0], int(mark.split('viewBox="0 -72 ')[1].split()[0])
    phone = wall(
        PHONE,
        lambda x, y, c: 560 if 540 < y < 1130 else 1300 if y < 540 else 1700,
        5.4, 14, name,
        ((195, 1085, 40), (585, 1085, 40), (68, 1262, 44), (734, 1322, 34), (100, 1540, 50)),
    )  # fmt: skip
    wide = wall(
        WIDE,
        lambda x, y, c: 420 if abs(x - 960) < 320 and y > 180 or 90 < y < 260 and 280 < x < 1640 else 1500,
        5, 22, name,
        ((731, 745, 38), (1192, 745, 38), (558, 830, 42), (249, 935, 44), (1391, 862, 42)),
    )  # fmt: skip
    head = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {} {}">'
    (HERE / 'drawn/gates-wide.svg').write_text(head.format(*WIDE['size']) + wide + '</svg>')
    two.weigh('gates-wide.svg', wide)
    two.weigh('phone, in the markup', phone)
    d = door()
    two.weigh('door', d)
    (HERE / 'drawn/gate.json').write_text(json.dumps(dict(phone=phone, door=d)))
    return head.format(*PHONE['size']) + phone + '</svg>'


if __name__ == '__main__':
    Path(sys.argv[1]).write_text(gate()) if len(sys.argv) > 1 else gate()
