"""The dice table in the khan (#1964): its four pictures, both dice with each of their six faces, Abu Sami's
face after a loss, and the small tray for the common room's floor, into src/assets/dice/. Run with no arguments. In a folder of its own, so art/draw.py's
places aren't stale when this changes."""
import hashlib, json, os, subprocess, sys, tempfile
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as nd
HERE=Path(__file__).resolve().parent; KIT=HERE.parent; OUT=KIT.parent/'src/assets/dice'; sys.path.insert(0,str(KIT))
from ink import picture, load

SIZES=((1920,1200),(780,760)); QUALITY=60   # a computer's picture and a phone's; AVIF, as the places'
CUT=('calm','dice','floor')   # with clear pixels around them
FLOOR={1920:(200,165,200/115),780:(140,115,140/80)}   # the small tray: its size, and the model's units it shows (the rooms' own scale)
GAP=4   # clear pixels around each die on its sheet, so that no neighbor shows when it is made smaller

def scripts_hash(names):   # tests/dice-pictures.test.ts does the same
    h=hashlib.sha256()
    for n in names: h.update(n.encode()+b'\0'+(KIT/n).read_bytes()+b'\0')
    return h.hexdigest()

def shoot(tmp,size,state,left=0,right=0,vignette=True):
    """a process of its own: a scene is built in module globals, at a size read on import"""
    exr=Path(tmp,'table.exr'); subprocess.run([sys.executable,HERE/'table.py',state,str(left),str(right),exr],check=True,env={**os.environ,'SIZE':'%dx%d'%size},stdout=subprocess.DEVNULL)
    return picture(str(exr),True,2,vignette).resize(size,Image.LANCZOS), json.loads(exr.with_suffix('.json').read_text()), np.round(load(str(exr))['d'][::2,::2,0]*1000).astype(int)

def differs(a,b,by=3): return np.abs(np.asarray(a.convert('RGB'),'f')-np.asarray(b.convert('RGB'),'f')).max(-1)>by
def box_of(mask,pad=1):
    y,x=np.nonzero(mask); return [int(x.min())-pad,int(y.min())-pad,int(x.max())+1+pad,int(y.max())+1+pad]
def cut(img,mask,box):
    alpha=Image.fromarray((mask*255).astype('uint8')); out=img.convert('RGBA'); out.putalpha(alpha); return out.crop(box)

def dice(tmp,size,bare):
    """both dice, each face: what differs from the table without them, outline and shadow too. The cubes stand the
    same whatever is on top, so any left one goes with any right one"""
    shots=[shoot(tmp,size,'lifted',n,n) for n in range(1,7)]; ids=shots[0][2]; changed=np.any([differs(bare,i) for i,_,_ in shots],0)
    changed=nd.binary_fill_holes(nd.binary_closing(changed,iterations=2)); far=[nd.distance_transform_edt(~((ids>=a)&(ids<b))) for a,b in shots[0][1]['dice']]
    parts,_=nd.label(changed); changed&=np.isin(parts,parts[np.minimum(*far)==0])   # only what hangs together with a die
    # each pixel is the nearer die's; the left one goes two pixels under the right one, so no seam opens when scaled
    masks=changed&(far[0]<=far[1]+2),changed&(far[1]<far[0]); boxes=[box_of(m) for m in masks]
    w,h=(max(b[i+2]-b[i] for b in boxes)+2*GAP for i in(0,1)); sheet=Image.new('RGBA',(6*w,2*h))
    for row,(m,b) in enumerate(zip(masks,boxes)):
        for col,(img,_,_) in enumerate(shots): sheet.paste(cut(img,m,b),(col*w+GAP,row*h+GAP))
    return sheet,dict(cell=[w,h],left=[v-GAP for v in boxes[0][:2]],right=[v-GAP for v in boxes[1][:2]])

def floor(tmp,w):
    """the small tray, with a shadow as the room's things have"""
    *size,units=FLOOR[w]; W,H=size; img=shoot(tmp,tuple(size),'floor',units,vignette=False)[0]; l,t,r,b=img.getchannel('A').getbbox()
    under=Image.new('RGBA',(W*4,H*4)); ImageDraw.Draw(under).ellipse([v*4 for v in(l+(r-l)*.1,t+(b-t)*.5,r+(r-l)*.07,b+(b-t)*.04)],fill=(42,24,16,80)); under=under.resize((W,H),Image.LANCZOS); under.alpha_composite(img); return under

def main():
    OUT.mkdir(parents=True,exist_ok=True); pictures=[]
    def save(img,name,w,quality=QUALITY): file=f'{name}-{w}.avif'; (img if name in CUT else img.convert('RGB')).save(OUT/file,quality=quality); return file
    with tempfile.TemporaryDirectory() as tmp:
        for size in SIZES:
            w,h=size; shots={s:shoot(tmp,size,s) for s in('cup','lifted','closed','today','calm')}; bare=shots['lifted'][0]; S=shots['cup'][1]; names=S['scripts']
            files={s:save(shots[s][0],s,w) for s in('cup','lifted','closed','today')}
            face=nd.binary_dilation(nd.binary_fill_holes(nd.binary_closing(differs(bare,shots['calm'][0]),iterations=3)),iterations=2); box=box_of(face)
            sheet,where=dice(tmp,size,bare)
            pictures.append(dict(width=w,height=h,files=files,sign=S['sign'],tray=S['tray'],
                calm=dict(file=save(cut(shots['calm'][0],face,box),'calm',w,80),box=box),dice=dict(file=save(sheet,'dice',w,70),**where),
                floor=dict(file=save(floor(tmp,w),'floor',w,70),width=FLOOR[w][0],height=FLOOR[w][1])))
            print(w,'drawn')
    ground='#%02x%02x%02x'%tuple(int(v) for v in np.median(np.asarray(Image.open(OUT/pictures[0]['files']['cup']).convert('RGB')).reshape(-1,3),0))
    names=sorted({*names,'dice/draw.py'}); (OUT/'table.json').write_text(json.dumps(dict(scripts=names,hash=scripts_hash(names),ground=ground,pictures=pictures),indent=2)+'\n')

if __name__=='__main__': main()
