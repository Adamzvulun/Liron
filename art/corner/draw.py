"""Your House seen from the corner (#1015): the walls once for every wallpaper, the floor once for every
floor style, and the lamp's light, into src/assets/corner/. Run with no arguments.
In a folder of its own, so art/draw.py's places aren't stale when this changes."""
import hashlib, json, os, random, subprocess, sys, tempfile
from pathlib import Path

ART=Path(__file__).resolve().parents[1]; OUT=ART.parent/'src/assets/corner'
# what of the stage the pictures cover (x, y, width, height), the grid's numbers being grid.ts's
BOX=(54,0,1786,1203); K=1.28   # pixels of a picture to a stage unit
COLS,ROWS=18,13   # grid.ts's: the floor grows away from the back corner, so what is set out keeps its place
WALLS=('plaster','sea-wash','rose-stripe','zellige'); FLOORS=('planks','terracotta','flagstone','dark-oak')
U=.87; h=3.15; W=ROWS*U; D=COLS*U   # a square; the walls' height; along the left wall (rows), along the right (columns)
FACE,TRIM,RISE=.15,.5,.24   # the top trim: how far behind the floor's edge its middle is, its depth, its height
# how far the walls reach above the floor (stage units, with their ink line) and behind it (squares):
# the app keeps the lamp's light inside them
TOP=round((h-.02+RISE)*.8660*1920/21.4); BEHIND=round((FACE+TRIM/2)/U,2)

def scripts():
    """what the pictures are drawn from: tests/corner-pictures.test.ts hashes the same files"""
    return [ART/'ink.py',ART/'toon.py',Path(__file__).resolve()]

def scripts_hash():
    s=hashlib.sha256()
    for f in scripts(): s.update(f.relative_to(ART).as_posix().encode()+b'\0'+f.read_bytes()+b'\0')
    return s.hexdigest()

def build(part,style):
    """one scene, shot to out.exr; runs in a process of its own"""
    sys.path.insert(0,str(ART))
    from toon import at,box,plate,arch,rect,ball,tube,add,tint,Cam,R
    DARK,PALE,GOLD,WOOD,RED,CREAM='#6E4326','#C98A4C','#F0B13C','#A86E3C','#C8453A','#FBEFD2'
    q=random.Random(4)
    def quad(x0,x1,y0,y1,z,c,lw=.5): add([(x0,y0,z),(x1,y0,z),(x1,y1,z),(x0,y1,z)],[(0,1,2,3)],c,lw)
    c=Cam(p=30,ortho=21.4*BOX[2]/1920)
    # column 7, row 5 stands at (916, 625) on the stage
    ox,oy=c.G(916-BOX[0],625-BOX[1]); X=((ROWS-5)-(COLS-7))*U*.7071; Y=((ROWS-5)+(COLS-7))*U*.7071
    def floor():
        box(W/2,D/2,-.42,W+.3,D+.3,.4,'#6B4024')
        if style in('planks','dark-oak'):
            base,wide={'planks':('#B97B48',U),'dark-oak':('#6A4128',U*.6)}[style]
            quad(0,W,0,D,-.005,tint(base,.62),0)
            for a in range(round(W/wide)):
                y=-q.uniform(0,3)
                while y<D:
                    L=q.uniform(2.4,4.2); y0,y1=max(0,y),min(D,y+L)
                    if y1-y0>.05: quad(a*wide+.012,(a+1)*wide-.012,y0+.012,y1-.012,0,tint(base,q.choice((1,1,.95,1.05,.9))))
                    y+=L
        elif style=='terracotta':
            quad(0,W,0,D,-.005,'#6E3420',0)
            for a in range(ROWS):
                for b in range(COLS): quad(a*U+.02,(a+1)*U-.02,b*U+.02,(b+1)*U-.02,0,tint('#C0663E',q.choice((1,1,.95,1.06,.9))))
        else:   # flagstones: courses two squares wide (one, along the window's wall), each stone a length of its own
            quad(0,W,0,D,-.005,'#4E4A42',0)
            for a in range((ROWS+1)//2):
                y=0
                while y<D-.01:
                    L=q.choice((1,1.5,2,2.5))*U; y1=D if D-y-L<U else y+L
                    quad(a*2*U+.025,min(W,(a+1)*2*U)-.025,y+.025,y1-.025,0,tint('#A29C90',q.choice((1,1,.93,1.07,.88)))); y=y1
    def walls():
        pl={'plaster':'#EFCB90','sea-wash':'#A5CBC2','rose-stripe':'#E8BBA6','zellige':'#F3E3C0'}[style]
        def wall(L,holes=()):
            face=plate(0,.15,0,rect(0,-.02,L,h),list(holes),.3,pl,inside=tint(pl,.8))
            box(0,-.03,0,L,.08,.8,'#8A5530',.8); box(0,-.07,.8,L,.16,.1,DARK,.8); box(0,FACE,h-.02,L,TRIM,RISE,DARK)
            n=int(L/.6); [box(-L/2+L*(j+1)/(n+1),-.075,.1,.03,.02,.7,tint('#8A5530',.7),0) for j in range(n)]
            return face
        def paint(L,face,hidden,hole=None):
            """the wallpaper's own pattern, above the boards. Stripes and waves are painted on the
            wall `face`, so they take its outline and break no other, and run on behind whatever
            stands before it, but not over the window's `hole` = its middle; the tiles run on to
            `hidden`, behind the door's or the window's frame"""
            def dab(y,x0,x1,z0,z1,rise,c):
                """from x0 to x1 and z0 to z1, climbing `rise`; in slices, to go round the window"""
                for i in range(8):
                    a,b=x0+(x1-x0)*i/8,x0+(x1-x0)*(i+1)/8; off=(a+b)/2-hole if hole is not None else 9
                    over=1.93+(.93**2-off*off)**.5 if abs(off)<.93 else None   # under the frame's arch
                    for lo,hi in((-9,9),) if over is None else((-9,1),(over,9)):
                        za,zb=(z0+rise*i/8,z0+rise*(i+1)/8); v=[(a,y,max(za,lo)),(b,y,max(zb,lo)),(b,y,min(zb+z1-z0,hi)),(a,y,min(za+z1-z0,hi))]
                        if v[3][2]>v[0][2] or v[2][2]>v[1][2]: add(v,[(0,1,2,3)],c,.3,id=face)
            if style=='rose-stripe':
                for j in range(int(L/.55)):
                    x=-L/2+.3+.55*j
                    dab(-.004,x-.08,x+.08,.8,h,0,tint(pl,1.1)); dab(-.008,x+.1725,x+.2075,.8,h,0,'#B4676A')
            if style=='sea-wash':
                for j in range(int(L/.8)):
                    x=-L/2+.45+.8*j
                    for k,z in enumerate((1.35,1.95,2.55)):
                        for i in range(4):
                            a=x-.25+.125*i+.4*(k%2); low=z+.07*(i%2)-.018
                            dab(-.012,a,min(a+.125,L/2),low,low+.036,-.07 if i%2 else .07,tint(pl,.84))
            if style=='zellige':   # a tiled band above the boards, in whole tiles up to what hides its ends
                for x0,x1 in((-L/2,hidden[0]),(hidden[1],L/2)):
                    n=round((x1-x0)/.36); s=(x1-x0)/n
                    for j in range(n):
                        x=x0+s/2+s*j
                        for z in(.92,1.28):
                            plate(x,-.012,z,rect(0,0,s-.02,.34),[],.02,'#F3E3C0',.4)
                            for r,cc,y in((.165,'#265965',-.028),(.09,'#3F8C97',-.033),(.035,'#E0B05A',-.038)):
                                plate(x,y,z+.17,[(0,-r),(r,0),(0,r),(-r,0)],[],.006,cc,.25)
                    box((x0+x1)/2,-.04,1.66,x1-x0,.1,.08,DARK,.7)
        # the left wall (rows), with the door on row 4
        with at(W/2,D,0):
            dx=(ROWS/2-4.5)*U; paint(W,wall(W),(dx-.82,dx+.82))
            with at(dx,0,0):
                plate(0,-.1,0,arch(0,0,1.7,2.55,.1),[],.24,DARK); plate(0,-.2,0,arch(0,0,1.35,2.3,.1),[],.12,PALE)
                [box(x,-.27,.03,.035,.02,2.0,tint(WOOD,.7),0) for x in(-.34,0,.34)]; [box(-.12,-.28,z,1.0,.05,.12,'#3B2A20',.6) for z in(.5,1.6)]; ball(.48,-.33,1.1,.08,GOLD,lw=.8)
        # the right wall (columns), with the window between columns 5 and 8, clear of the six wall places
        with at(W,D/2,0,-90):
            # the hole is a hair larger than the frame's opening: with both edges in one place, chance
            # decides which is seen, and a wallpaper can paint over the sill's outline
            xw=(6.5-COLS/2)*U; win=arch(xw,1.03,1.79,1.79,.1); paint(D,wall(D,[win]),(xw-.93,xw+.93),xw)
            plate(xw,.42,.6,rect(0,0,3.2,2.6),[],.02,'#A9DBE0',0,em=.12)
            for x,hh,cc in((-.75,.85,'#C8453A'),(-.15,1.1,'#D0703A'),(.5,.8,'#2A8C96'),(1.0,1.0,'#C8453A')):
                plate(xw+x,.36+.01*hh,.6,[(-.45,0),(.45,0),(.45,hh*.75),(0,hh*.75+.5),(-.45,hh*.75)],[],.02,cc,.6); box(xw+x,.33,.6,.72,.02,hh*.72,'#F3E3BE',.5); box(xw+x,.31,.6+hh*.42,.17,.02,.26,'#FFC24D',.5,em=.5)
            plate(0+xw,-.04,0,arch(0,.95,2.0,1.98,.1),[arch(0,1.05,1.75,1.75,.1)],.16,DARK); box(xw,-.02,1.05,.08,.1,1.72,DARK,.7); box(xw,-.02,1.85,1.75,.1,.08,DARK,.7); box(xw,-.14,.9,2.3,.42,.13,DARK)
            tube([(xw-1.55,-.24,2.86),(xw+1.55,-.24,2.86)],.05,GOLD); [ball(xw+s*1.6,-.24,2.86,.1,GOLD) for s in(-1,1)]
            for s in(-1,1):
                plate(xw+s*1.12,-.24,0,[(-.32,2.86),(.32,2.86),(.32+(0 if s>0 else -.12),1.75),(.32 if s>0 else .12,.98),(-.12 if s>0 else -.32,.98),(-.32+(.12 if s>0 else 0),1.75)][::-1],[],.12,RED)
                [box(xw+s*1.12+t,-.31,1.1,.025,.02,1.7,tint(RED,.75),0) for t in((.05,.2) if s>0 else (-.2,-.05))]
    with at(ox-X,oy-Y,0,45): dict(floor=floor,walls=walls)[part]()
    c.shoot(str(Path.cwd()/'out.exr'),(-.30,-.52,.80),2*K)

def glow():
    """the lamp's light: a warm pool, shown over the room by opacity"""
    import numpy as np
    from PIL import Image
    n=256; y,x=(np.mgrid[0:n,0:n]+.5)/(n/2)-1; a=np.clip(1-np.hypot(x,y),0,1)**1.7*.5
    img=np.zeros((n,n,4),'uint8'); img[...,:3]=(255,180,80); img[...,3]=(a*255+.5).astype('uint8')
    Image.fromarray(img,'RGBA').save(OUT/'glow.avif',quality=80)

def main():
    sys.path.insert(0,str(ART))
    from ink import picture
    from PIL import Image
    stamp=scripts_hash()   # before the render: an edit made during it must show
    OUT.mkdir(parents=True,exist_ok=True)
    for part,styles in(('walls',WALLS),('floor',FLOORS)):
        for style in styles:
            with tempfile.TemporaryDirectory() as tmp:
                subprocess.run([sys.executable,__file__,part,style],cwd=tmp,check=True,env={**os.environ,'SIZE':f'{BOX[2]}x{BOX[3]}'})
                img=picture(str(Path(tmp,'out.exr')),True,2*K,vignette=False).resize((round(BOX[2]*K),round(BOX[3]*K)),Image.LANCZOS)
            img.save(OUT/f'{part}-{style}.avif',quality=60); print(part,style,img.getbbox())
    glow()
    listing=dict(box=BOX,top=TOP,behind=BEHIND,walls={s:f'walls-{s}.avif' for s in WALLS},floors={s:f'floor-{s}.avif' for s in FLOORS},glow='glow.avif',hash=stamp)
    (OUT/'corner.json').write_text(json.dumps(listing,indent=2)+'\n')

if __name__=='__main__':
    if len(sys.argv)==3: build(*sys.argv[1:])
    else: main()
