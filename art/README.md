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
Places: `square`, `court`, `common`, `ground`, `lamp`, `house`, `market`, and the city gate, `gate` and `gate-open`. A room takes under a minute. It writes the place's AVIF files to `src/assets/places/` (1920 × 1080 and, for a phone, 780 × 1688; the square 1920 × 1080 and 2560 × 1440) and its entry in `places.json`: the color to show until the picture arrives, each picture's size, where its stations are in its pixels, and a hash of the scripts.

**After any edit to an `art/*.py` file, redraw every place listed in `places.json`.** `tests/places-pictures.test.ts` compares the hashes and fails until you do.

`art/draw.py wares` draws the Market's wares as cut-outs into `art/out/` (not in git). The app has no use for them yet.

| Script | What it does |
|---|---|
| `draw.py` | the command |
| `scene.py`, `rooms.py`, `gate.py` | the square; the rooms; the city gate |
| `places.py`, `toon.py` | the buildings; the model kit and camera |
| `ink.py` | inks and colors the render |
