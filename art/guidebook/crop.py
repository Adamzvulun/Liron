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

# name: (source, box). A box is 5:3, in pixels of a 1920 x 1080 picture, whatever the file's size.
# A city page is named by its id; a building on the square by the building (SubjectInfo.building).
CROPS = {
    'way': (SQUARE, (790, 701, 1230, 965)),  # the compass
    'board': ('places/notices-1920.avif', (290, 160, 1630, 964)),
    'market': ('places/market-1920.avif', (60, 80, 1180, 752)),
    # The House's page shows its building until its new room (#1029) is in: replace this line.
    'house': (SQUARE, (0, 334, 800, 814)),
    'arena': ('places/arena-1920.avif', (400, 80, 1800, 920)),
    'caravanserai': (SQUARE, (870, 185, 1570, 605)),
    'tower': (SQUARE, (437, 0, 897, 276)),
}
# The Fellowship's is the letterbox from the room (#1017), on a plain ground of its own.
LETTERBOX = 'corner/pieces/home-letterbox.left.avif'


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


def main():
    OUT.mkdir(exist_ok=True)
    sources = {}
    for name, (source, box) in [*CROPS.items(), ('fellowship', (LETTERBOX, None))]:
        for width, height in SIZES:
            if box is None:
                picture = letterbox(width, height)
            else:
                whole = Image.open(ASSETS / source).convert('RGB')
                scale = whole.width / 1920
                picture = whole.resize((width, height), Image.LANCZOS, tuple(v * scale for v in box))
            picture.save(OUT / f'{name}-{width}.avif', quality=60)
        sources[name] = {
            'source': source,
            'sha256': hashlib.sha256((ASSETS / source).read_bytes()).hexdigest(),
        }
    sources['crop.py'] = {
        'source': '../../art/guidebook/crop.py',
        'sha256': hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
    }
    (OUT / 'sources.json').write_text(json.dumps(sources, indent=2, sort_keys=True) + '\n')


if __name__ == '__main__':
    main()
