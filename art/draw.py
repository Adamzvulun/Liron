"""draw.py <place> draws one place into src/assets/places/; draw.py wares draws the Market's wares
into art/out/. How to install and what to run: art/README.md"""
import hashlib, json, os, subprocess, sys, tempfile
from pathlib import Path
import numpy as np
from PIL import Image
from ink import picture
from tall import BOX, WIDE, tall_picture
from lit import lit, gate_and_milestone, gate_and_lamps, light_spark_and_door, beacon_light

ART=Path(__file__).resolve().parent; OUT=ART.parent/'src/assets/places'; GUIDE=ART.parent/'src/assets/guide'
# a place's name in the app, and the function that builds it, in rooms.py unless OWN names another
# script (the square is scene.py's)
ROOMS=dict(court='court',common='common',ground='ground',lamp='lamp',house='house_room',market='market',arena='stands',notices='notices',
    radio='radio_room',beacon='beacon',
    desk='listening_desk',gate='shut',**{'gate-open':'opened'},**{'inn-table':'inn_table','stranger-table':'stranger_table'})
# the rooms that have a script of their own; the rest are rooms.py's
OWN=dict(court='inn_rooms.py',common='inn_rooms.py',ground='tower_rooms.py',lamp='tower_rooms.py',market='market.py',arena='yards.py',notices='yards.py',
    radio='radio.py',beacon='radio.py',gate='gate.py',**{'gate-open':'gate.py'},
    desk='close_ups.py',**{'inn-table':'close_ups.py','stranger-table':'close_ups.py'})
# places drawn twice, as <room> and <room>_open, for what changes to be cut out of the difference
CUTS=dict(court=gate_and_milestone,ground=gate_and_lamps,lamp=light_spark_and_door,beacon=beacon_light)
# a place shown whole on a card has sizes of its own; the rest are 1920 x 1080 and 780 x 1688
SIZES={'beacon':(('w',1200,800),('p',640,800)),'stranger-table':(('w',1200,800),('p',640,640))}
QUALITY={'square':44}   # AVIF; the rest are 60. The square is the first download, and shows more than the others

# the Guidebook's pictures of the square, 5:3, on its stage: x, y, width, height. guidebook/crop.py cuts the others
CROPS=dict(way=(790,701,440,264),caravanserai=(870,185,700,420),tower=(437,0,460,276))   # way: the compass

PEOPLE=('beacon','stranger-table')   # places with people in them: their hash covers the people's scripts too

def scripts_hash(place):   # tests/places-pictures.test.ts does the same
    h=hashlib.sha256(); files=sorted(ART.glob('*.py'))
    if place in PEOPLE: files+=[*sorted(ART.glob('people/*.py')),*sorted(ART.glob('people/pieces/_*.py')),ART/'people/pieces/shawl.py']
    for f in files: h.update(f.relative_to(ART).as_posix().encode()+b'\0'+f.read_bytes()+b'\0')
    return h.hexdigest()

def shoot(tmp,out,size,*command):
    """a process of its own: a scene is built in module globals, at a size read on import"""
    subprocess.run([sys.executable,ART/command[0],*command[1:]],cwd=tmp,check=True,env={**os.environ,'SIZE':size})
    return str(Path(tmp,'out',out+'.exr')), json.loads(Path(tmp,'out',out+'.json').read_text())

def smaller(img,file,size,quality):
    img.convert('RGB').resize(size,Image.LANCZOS).save(OUT/file,quality=quality); return dict(file=file,width=size[0],height=size[1])

def draw(place,tmp,extra):
    """each picture of a place: (image, its stations in its own pixels, what else its entry holds). The square also fills
    `extra` with its stage, and writes what lights up there"""
    if place=='square':
        # one render for both sizes, twice the larger one's pixels, and the bare stage for what lights up
        exr,_=shoot(tmp,'square-wide','1920x1080','scene.py','square-wide')
        img=tall_picture(exr,WIDE,WIDE[2:]); extra['box']=WIDE
        for w in(1920,2560): yield img.resize((w,w*WIDE[3]//WIDE[2]),Image.LANCZOS),{},{}
        # a phone on its side gets a smaller one: opened, a picture takes width x height x 4 bytes of its memory
        extra['short']=smaller(img,'square-1700.avif',(1700,1195),QUALITY[place])
        big=tall_picture(exr,WIDE,WIDE[2:],2).convert('RGB'); k=big.width/WIDE[2]
        for name,(x,y,w,h) in CROPS.items():
            part=[(v-o)*k for v,o in zip((x,y,x+w,y+h),WIDE[:2]*2)]
            for size in((360,216),(720,432)): big.resize(size,Image.LANCZOS,part).save(GUIDE/f'{name}-{size[0]}.avif',quality=60)
        exr,out=shoot(tmp,'square','1920x1080','scene.py','square',str(8/3))
        extra['stage']=out['stage']
        for name,(img,box) in lit(exr,out['faces'],8/3).items():
            file=f'square-lit-{name}.avif'; img.save(OUT/file,quality=60)
            extra['stage']['places'][name]['lit']=dict(file=file,**box)
        # and the taller one, for a phone held upright
        exr,_=shoot(tmp,'square-tall','1920x1080','scene.py','square-tall')
        img=tall_picture(exr).convert('RGB'); img.save(OUT/'square-tall.avif',quality=50)
        extra['tall']=dict(file='square-tall.avif',width=img.width,height=img.height,box=BOX)
        extra['tallSmall']=smaller(img,'square-tall-1080.avif',(1080,1800),50)
    else:
        for shape,w,h in SIZES.get(place,(('w',1920,1080),('p',780,1688))):
            k=ROOMS[place]; script=OWN.get(place,'rooms.py')
            def room(k):
                exr,out=shoot(tmp,f'{k}-{shape}',f'{w}x{h}',script,k,shape)
                return picture(exr,True,2).resize((w,h),Image.LANCZOS),out
            img,out=room(k); boxes=out.pop('_boxes',None)
            stations={n:[round(v) for v in p] for n,p in out.items()}
            more={'boxes':{n:[round(v) for v in b] for n,b in boxes.items()}} if boxes else {}
            if place in CUTS:
                more['cutouts']={}
                for name,(cut,(x,y)) in CUTS[place](img,room(k+'_open')[0],stations,more.get('boxes',{})).items():
                    file=f'{place}-{name}-{img.width}.avif'; cut.save(OUT/file,quality=80)
                    more['cutouts'][name]=dict(file=file,width=cut.width,height=cut.height)
            yield img,stations,more

def wares(tmp):
    exr,_=shoot(tmp,'wares-w','1920x1080','rooms.py','wares','w'); big=picture(exr,True,2,vignette=False); w=big.width//5
    (ART/'out').mkdir(exist_ok=True)
    for i in range(5): t=big.crop((i*w,0,(i+1)*w,big.height)); t.crop(t.getbbox()).save(ART/'out'/f'ware{i+1}.png')

def main(place):
    scripts=scripts_hash(place)   # before the render: an edit made during it must show
    with tempfile.TemporaryDirectory() as tmp:
        if place=='wares': return wares(tmp)
        OUT.mkdir(parents=True,exist_ok=True); pictures=[]; grounds=[]; extra={}
        for img,stations,more in draw(place,tmp,extra):
            file=f'{place}-{img.width}.avif'; img=img.convert('RGB'); img.save(OUT/file,quality=QUALITY.get(place,60))
            pictures.append(dict(file=file,width=img.width,height=img.height,stations=stations,**more))
            grounds.append(np.median(np.asarray(img).reshape(-1,3),0))
    listing=OUT/'places.json'; places=json.loads(listing.read_text()) if listing.exists() else {}
    # `ground` shows until the picture arrives
    places[place]=dict(hash=scripts,ground='#'+''.join(f'{int(v):02x}' for v in grounds[0]),pictures=pictures,**extra)
    listing.write_text(json.dumps(places,indent=2,sort_keys=True)+'\n')

if __name__=='__main__':
    known=['square',*ROOMS,'wares']
    if len(sys.argv)!=2 or sys.argv[1] not in known: sys.exit('draw.py <'+'|'.join(known)+'>')
    main(sys.argv[1])
