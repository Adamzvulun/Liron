# SPDX-License-Identifier: GPL-3.0-or-later
"""The Guidebook's pictures (#976): crops of finished pictures, so a tile downloads no whole place.

    python art/guidebook/crop.py     (needs Pillow >= 11.3; no Blender)

In a folder of its own: art/*.py is hashed into every place (art/draw.py, scripts_hash).
tests/guide-pictures.test.ts holds the crops to their sources and to this script.
"""
import hashlib
import json
from pathlib import Path

from PIL import Image

ASSETS = Path(__file__).resolve().parents[2] / 'src' / 'assets'
OUT = ASSETS / 'guide'
SIZES = ((360, 216), (720, 432))
SQUARE = 'places/square-2560.avif'
# Where it lies on the 1920 x 1080 stage: x, y, width, height.
SQUARE_BOX = json.loads((ASSETS / 'places/places.json').read_text())['square']['box']

# name: (source, box). A box is 5:3, in pixels of a 1920 x 1080 picture, whatever the file's size;
# on the square, of its stage.
# A city page is named by its id; a building on the square by the building (SubjectInfo.building).
CROPS = {
    'way': (SQUARE, (790, 701, 1230, 965)),  # the compass
    'board': ('places/notices-1920.avif', (290, 160, 1630, 964)),
    'market': ('places/market-1920.avif', (60, 80, 1180, 752)),
    'arena': ('places/arena-1920.avif', (400, 80, 1800, 920)),
    'caravanserai': (SQUARE, (870, 185, 1570, 605)),
    'tower': (SQUARE, (437, 0, 897, 276)),
}
# The Fellowship's is the letterbox from the room (#1017), on a plain ground of its own.
LETTERBOX = 'corner/pieces/home-letterbox.left.avif'
# Your House's is the starter room as the corner view lays it, on the same ground. The box is in
# pixels of the app's stage.
HOUSE_BOX = (250, 30, 1590, 834)


def ground(width, height):
    top, bottom = (0x8A, 0x5A, 0x35), (0x5F, 0x3A, 0x20)
    column = Image.new('RGB', (1, height))
    for y in range(height):
        t = y / (height - 1)
        column.putpixel((0, y), tuple(round(a + (b - a) * t) for a, b in zip(top, bottom)))
    return column.resize((width, height))


def letterbox(width, height):
    piece = Image.open(ASSETS / LETTERBOX).convert('RGBA')
    piece = piece.crop(piece.getbbox())
    tall = round(height * 0.68)
    piece = piece.resize((round(piece.width * tall / piece.height), tall), Image.LANCZOS)
    picture = ground(width, height)
    picture.paste(piece, ((width - piece.width) // 2, (height - tall) // 2), piece)
    return picture


def house():
    """The room on the stage, and the pictures it was laid from."""
    items = json.loads((ASSETS.parents[1] / 'content/core/home.json').read_text())['items']
    room = next(i['data'] for i in items if i['type'] == 'home-room')
    listing = json.loads((ASSETS / 'corner/corner.json').read_text())
    # The grid's numbers, as src/core/home/corner/grid.ts and walls.ts have them.
    unit = 1920 / 21.4
    half_w = 0.87 * 0.5**0.5 * unit
    half_h = half_w / 2

    def floor_point(col, row):
        return (916 - 2 * half_w + (col - row) * half_w, 625 - 12 * half_h + (col + row) * half_h)

    left, top, width, height = listing['box']
    used = [f"corner/{listing[part][room['starter'][style]]}"
            for part, style in (('floors', 'floor'), ('walls', 'wallpaper'))]
    stage = ground(1920, 1204).convert('RGBA')
    for file in used:
        picture = Image.open(ASSETS / file).convert('RGBA').resize((width, height), Image.LANCZOS)
        stage.alpha_composite(picture, (left, top))
    slots = {s['slot']: s for s in room['slots']}
    # What hangs, then the rug, then what stands, the farther first.
    for p in sorted(room['starter']['pieces'],
                    key=lambda p: (0, 0) if 'slot' in p else (1 if p['id'] == 'home:rug' else 2, sum(p['at']))):
        name = p['id'].replace(':', '-')
        views = json.loads((ASSETS / f'corner/pieces/{name}.json').read_text())['views']
        if 'slot' in p:
            slot = slots[p['slot']]
            square = slot['square'] + 0.5
            x, y = floor_point(0, square) if slot['wall'] == 'left' else floor_point(square, 0)
            y -= 1.9 * 0.75**0.5 * unit
            view = views.get(f"{slot['wall']}.lit", views[slot['wall']])
        else:
            x, y = floor_point(*p['at'])
            view = views['room']
        used.append(f"corner/pieces/{view['file']}")
        bx, by, w, h = view['box']
        picture = Image.open(ASSETS / used[-1]).convert('RGBA').resize((round(w), round(h)), Image.LANCZOS)
        stage.alpha_composite(picture, (round(x + bx), round(y + by)))
    return stage.convert('RGB'), used


def stamp(source):
    return {'source': source, 'sha256': hashlib.sha256((ASSETS / source).read_bytes()).hexdigest()}


def main():
    OUT.mkdir(exist_ok=True)
    room, laid = house()
    sources = {f'house:{Path(file).name}': stamp(file) for file in laid}
    # The starter room itself: moved furniture means a new picture.
    sources['house:home.json'] = stamp('../../content/core/home.json')
    for width, height in SIZES:
        room.resize((width, height), Image.LANCZOS, HOUSE_BOX).save(OUT / f'house-{width}.avif', quality=60)
    for name, (source, box) in [*CROPS.items(), ('fellowship', (LETTERBOX, None))]:
        for width, height in SIZES:
            if box is None:
                picture = letterbox(width, height)
            else:
                whole = Image.open(ASSETS / source).convert('RGB')
                left, top, across, _ = SQUARE_BOX if source == SQUARE else (0, 0, 1920, 1080)
                scale = whole.width / across
                part = tuple((v - o) * scale for v, o in zip(box, (left, top) * 2))
                picture = whole.resize((width, height), Image.LANCZOS, part)
            picture.save(OUT / f'{name}-{width}.avif', quality=60)
        sources[name] = stamp(source)
    sources['crop.py'] = stamp('../../art/guidebook/crop.py')
    (OUT / 'sources.json').write_text(json.dumps(sources, indent=2, sort_keys=True) + '\n')


if __name__ == '__main__':
    main()
