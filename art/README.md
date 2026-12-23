# The pictures of the places

These scripts draw the places of the city as pictures ([ADR 0071](../docs/decisions/0071-the-city-in-pictures.md); the look is [redrawn-v0, B2](../docs/design/redrawn-v0/README.md)). The app ships the pictures in `src/assets/places/`, never the scripts.

**License:** [GPL 3 or later](LICENSE), for these scripts only, not the app, the pictures or the lessons.

## Install
Python 3.13, in a venv outside the repo. Nothing here runs in CI ([CI.md](../docs/process/CI.md)).

```bash
python3.13 -m venv ~/.venvs/waymark-art
~/.venvs/waymark-art/bin/pip install bpy==5.3.0 numpy scipy OpenEXR "Pillow>=11.3"
```

## Redraw a place
```bash
~/.venvs/waymark-art/bin/python art/draw.py court
```
Places: `square`, `court`, `common`, `ground`, `lamp`, `house`, `market`. A room takes under a minute. It writes the place's AVIF files to `src/assets/places/` (1920 × 1080 and, for a phone, 780 × 1688; the square 1920 × 1080 and 2560 × 1440) and its entry in `places.json`: the color to show until the picture arrives, each picture's size, where its stations are in its pixels, and a hash of the scripts.

The square's entry has no stations but a `stage`, everything the app lays over the picture, in pixels of a 1920 × 1080 stage whatever size is shown: each place's `outline` to tap (outlines can overlap: stack the links so the one that reaches lowest is on top), its name board (`sign`: center and size), the traveler's `path` from the compass to its door, its `lit` cut-out (a file and its box, faded in over the picture, which is already drawn lit), the two free `plots`, where `you`, `nour` and the `friends` (nearest first) stand, and the `bunting` strings (`from`, `to`, `sag`). Outlines, signs, paths and strings come from the scene; where people stand is as the approved picture has it (`scene.py`).

A room with things that change has `cutouts` in each picture: a file, its `width` and `height` in that picture's pixels, and `at`, the named point in `stations` its middle goes on (`spotStyle`). On the Tower's ground floor the picture has every lamp dark and the gate shut; `lamp` is a lit lamp (on `lamp1` to `lamp9`, not only `at`), `gate` the gate open on `gateway`, and `lamp-dark` the dark lamp that hangs on `lamp9`, which the picture leaves bare, in a chapter of nine letters (under `lamp` once lit). The station `gate` is where the trial's sign hangs. In the lamp room `light` and `spark` are light to fade in over a picture that already shows both things. `boxes` says where some things are seen, for the layout tests.

**After any edit to an `art/*.py` file, redraw every place listed in `places.json`.** `tests/places-pictures.test.ts` compares the hashes and fails until you do.

`art/draw.py wares` draws the Market's wares as cut-outs into `art/out/` (not in git). The app has no use for them yet.

| Script | What it does |
|---|---|
| `draw.py` | the command |
| `scene.py`, `rooms.py` | the square; the rooms |
| `tower_rooms.py` | the Signal Tower's two rooms |
| `places.py`, `toon.py` | the buildings; the model kit and camera |
| `ink.py` | inks and colors the render |
| `lit.py` | cuts out what lights up on the square |
