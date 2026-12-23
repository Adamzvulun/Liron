"""_make.py [gear id ...] writes each piece in this folder into src/core/avatar/pieces/. A piece is
one file, <gear id>.py, with `piece()` and, for colors of its own, `PLACES` (art/README.md).
Imports toon.py, which imports bpy (art/LICENSE)."""
import hashlib, importlib, sys
from pathlib import Path
HERE=Path(__file__).resolve().parent; sys.path[:0]=[str(HERE.parent),str(HERE)]
import model as m
from parts import OUT, packed, scripts_hash
from _covers import covers

def main(only):
    out=OUT.parent/'pieces'; shared=hashlib.sha256(scripts_hash().encode())   # tests/avatar-parts.test.ts does the same
    for f in sorted(HERE.glob('_*.py')): shared.update(f.name.encode()+b'\0'+f.read_bytes()+b'\0')
    for f in sorted(HERE.glob('[!_]*.py')):
        if only and f.stem not in only: continue
        mod=importlib.import_module(f.stem); places=getattr(mod,'PLACES',{}); m.PLACES.update(places)
        stamp=shared.copy(); stamp.update(f.read_bytes())
        out.mkdir(exist_ok=True); piece=mod.piece(); under=covers(piece)
        (out/f'{f.stem}.json').write_text(packed(dict(hash=stamp.hexdigest(),places=places,**piece,**(dict(covers=under) if under else {})))+'\n'); print(f.stem,flush=True)

if __name__=='__main__': main(sys.argv[1:])
