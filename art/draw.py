"""draw.py <place> draws one place into src/assets/places/; draw.py wares draws the Market's wares
into art/out/. How to install and what to run: art/README.md"""
import hashlib, json, os, subprocess, sys, tempfile
from pathlib import Path
import numpy as np
from PIL import Image
from ink import picture
from lit import lit

ART=Path(__file__).resolve().parent; OUT=ART.parent/'src/assets/places'
# a place's name in the app, and the function of rooms.py that builds it (the square is scene.py's)
ROOMS=dict(court='court',common='common',ground='ground',lamp='lamp',house='house_room',market='market')
GATE={'gate':'shut','gate-open':'opened'}   # the city gate, gate.py's

def scripts_hash():   # tests/places-pictures.test.ts does the same
    h=hashlib.sha256()
    for f in sorted(ART.glob('*.py')): h.update(f.name.encode()+b'\0'+f.read_bytes()+b'\0')
    return h.hexdigest()

def shoot(tmp,out,size,*command):
    """a process of its own: a scene is built in module globals, at a size read on import"""
    subprocess.run([sys.executable,ART/command[0],*command[1:]],cwd=tmp,check=True,env={**os.environ,'SIZE':size})
    return str(Path(tmp,'out',out+'.exr')), json.loads(Path(tmp,'out',out+'.json').read_text())

def draw(place,tmp,extra):
    """each picture of a place: (image, its stations in its own pixels). The square also fills
    `extra` with its stage, and writes what lights up there"""
    if place=='square':
        # one render for both sizes, twice the larger one's pixels
        exr,out=shoot(tmp,'square','1920x1080','scene.py','square',str(8/3))
        extra['stage']=out['stage']
        img=picture(exr,False,8/3)
        for w,h in((1920,1080),(2560,1440)):
            yield img.resize((w,h),Image.LANCZOS),{}
        for name,(img,box) in lit(exr,out['faces'],8/3).items():
            file=f'square-lit-{name}.avif'; img.save(OUT/file,quality=60)
            extra['stage']['places'][name]['lit']=dict(file=file,**box)
    else:
        for shape,w,h in(('w',1920,1080),('p',780,1688)):
            k=ROOMS.get(place) or GATE[place]; exr,stations=shoot(tmp,f'{k}-{shape}',f'{w}x{h}','gate.py' if place in GATE else 'rooms.py',k,shape)
            stations={n:[round(v) for v in p] for n,p in stations.items() if n!='lamps'}
            yield picture(exr,True,2).resize((w,h),Image.LANCZOS),stations

def wares(tmp):
    exr,_=shoot(tmp,'wares-w','1920x1080','rooms.py','wares','w'); big=picture(exr,True,2,vignette=False); w=big.width//5
    (ART/'out').mkdir(exist_ok=True)
    for i in range(5): t=big.crop((i*w,0,(i+1)*w,big.height)); t.crop(t.getbbox()).save(ART/'out'/f'ware{i+1}.png')

def main(place):
    scripts=scripts_hash()   # before the render: an edit made during it must show
    with tempfile.TemporaryDirectory() as tmp:
        if place=='wares': return wares(tmp)
        OUT.mkdir(parents=True,exist_ok=True); pictures=[]; grounds=[]; extra={}
        for img,stations in draw(place,tmp,extra):
            file=f'{place}-{img.width}.avif'; img=img.convert('RGB'); img.save(OUT/file,quality=60)
            pictures.append(dict(file=file,width=img.width,height=img.height,stations=stations))
            grounds.append(np.median(np.asarray(img).reshape(-1,3),0))
    listing=OUT/'places.json'; places=json.loads(listing.read_text()) if listing.exists() else {}
    # `ground` shows until the picture arrives
    places[place]=dict(hash=scripts,ground='#'+''.join(f'{int(v):02x}' for v in grounds[0]),pictures=pictures,**extra)
    listing.write_text(json.dumps(places,indent=2,sort_keys=True)+'\n')

if __name__=='__main__':
    known=['square',*ROOMS,*GATE,'wares']
    if len(sys.argv)!=2 or sys.argv[1] not in known: sys.exit('draw.py <'+'|'.join(known)+'>')
    main(sys.argv[1])
