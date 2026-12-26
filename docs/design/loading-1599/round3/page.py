"""The markup and the pictures of round 3, from gate.py's and lines.py's: python page.py"""
import json
import sys
from pathlib import Path

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE.parent / 'round2'))
import draw as two  # noqa: E402

two.OUT = HERE / 'drawn'
gate, gold = (json.loads((HERE / f'drawn/{f}.json').read_text()) for f in ('gate', 'lines'))

canvas, _ = two.square()
two.soft(canvas, (640, 280, 800, 960), 128, 'square', 40)

leaf = f'<div class="gate__half">{gate["door"]}</div>'
pages = {
    'gates3': (
        '<div class="opening__view" aria-hidden="true"><div class="soft"></div></div><div class="gate" aria-hidden="true"><div class="gate__haze"></div>'
        f'{leaf}{leaf.replace("gate__half", "gate__half gate__half--right")}<div class="gate__wall"><svg viewBox="0 0 780 1688">{gate["phone"]}</svg></div>'
        f'<div class="gate__glow"></div></div>{two.BOARD}'
    ),
}
lines = ''.join(f'<path class="line line--{i}" d="{d}"/>' for i, d in enumerate(gold['lines'], 2))
# The near windows first; the rest in three groups that glow in turn.
lamps = sorted(gold['lamps'], key=lambda l: l[0] not in ('house', 'tower'))
near = [d for t, d in lamps if t in ('house', 'tower')]
rest = [d for t, d in lamps if t not in ('house', 'tower')]
groups = [near, *(rest[i::3] for i in range(3))]


def joined(ds):
    """Each path starts from 0 0; together they go on from where the last one began."""
    return ''.join(f'M0 0{d}' for d in ds)


pages['drawing3'] = (
    '<div class="opening__wood"></div><div class="opening__view" aria-hidden="true"><svg class="stage" viewBox="0 0 960 540">'
    f'<g class="line line--1"><g transform="scale(.5)">{gold["plaza"]}</g></g>{lines}</svg>'
    f'<svg class="stage lamps" viewBox="0 0 960 540">{"".join(f"""<path d="{joined(g)}"/>""" for g in groups)}'
    f'<ellipse class="glint" cx="505" cy="421" rx="221" ry="110.500" pathLength="100"/></svg></div>{two.wordmark()}{two.BOARD}'
)
for name, html in pages.items():
    html = f'<div class="opening">{html}</div>'
    (HERE / f'{name}.html').write_text(html + '\n')
    two.weigh(f'{name}.html', html)
