"""_make.py [gear id ...] writes each piece in this folder into src/core/avatar/pieces/. A piece is
one file, <gear id>.py, with `piece()` and, for colors of its own, `PLACES` (art/README.md).
Imports toon.py, which imports bpy (art/LICENSE)."""
import hashlib, importlib, sys
from pathlib import Path
HERE=Path(__file__).resolve().parent; sys.path[:0]=[str(HERE.parent),str(HERE)]
import model as m
from parts import OUT, packed, scripts_hash

def main(only):
    out=OUT.parent/'pieces'; base=scripts_hash()
    for f in sorted(HERE.glob('[!_]*.py')):
        if only and f.stem not in only: continue
        mod=importlib.import_module(f.stem); places=getattr(mod,'PLACES',{}); m.PLACES.update(places)
        stamp=hashlib.sha256(base.encode()+f.read_bytes()).hexdigest()   # tests/avatar-parts.test.ts does the same
        out.mkdir(exist_ok=True); (out/f'{f.stem}.json').write_text(packed(dict(hash=stamp,places=places,**mod.piece()))+'\n'); print(f.stem)

if __name__=='__main__': main(sys.argv[1:])
