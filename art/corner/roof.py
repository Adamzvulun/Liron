"""The roof seen from the corner (#1027): one picture, the flat roof at dusk on top of the house,
the two neighbors' walls, the city below and the sky, into src/assets/corner/. Run with no arguments.
Apart from draw.py, so that nothing indoors is stale when this changes. The pieces are the house's."""
import hashlib, json, math, os, random, subprocess, sys, tempfile
from pathlib import Path

ART=Path(__file__).resolve().parents[1]; ROOT=ART.parent; OUT=ROOT/'src/assets/corner'
# what of the stage the picture covers (x, y, width, height). view.ts shows no more than this: as
# high as it looks on a phone with large text from the back corner, as low as whoever stands at the
# front needs to be above the buttons there, and wide enough for a screen 2.4 times as wide as high
BOX=(-250,-455,2400,2050); K=1.28   # pixels of the picture to a stage unit
# the same scene in a taller window, for a phone held upright that sees the whole floor (#1473)
TALL=(-60,-1500,2010,4500); KT=1280/TALL[2]
COLS,ROWS=18,13   # grid.ts's: the floor grows away from the back corner, so what is set out keeps its place
U=.87; SUN=(-.30,-.52,.80)   # a square; the light, as indoors
PPU=1920/21.4   # stage units to a unit of the model
CORNER=(916-2*U*math.sqrt(.5)*PPU, 625-12*U*math.sqrt(.5)*PPU/2)   # grid.ts's back corner
GROUND=-3.4   # the street, below the roof
TOP='#5F3349'  # the sky's top edge
HORIZON=235   # the stage height where the city's ground meets the sky
MARGIN=.6     # squares of slabs outside the grid, so the parapets hide no square

def scripts():
    """what the picture is drawn from: tests/corner-roof.test.ts hashes the same files"""
    return [ART/'ink.py',ART/'toon.py',Path(__file__).resolve()]

def scripts_hash():
    s=hashlib.sha256()
    for f in scripts(): s.update(f.relative_to(ART).as_posix().encode()+b'\0'+f.read_bytes()+b'\0')
    return s.hexdigest()

def roof_room():
    home=json.loads((ROOT/'content/core/home.json').read_text())
    return next(i['data'] for i in home['items'] if i['type']=='home-roof')

def on_grid(col,row):
    """grid.ts's floorPoint: where the picture must put it"""
    hw=U*math.sqrt(.5)*PPU
    return (CORNER[0]+(col-row)*hw, CORNER[1]+(col+row)*hw/2)

def build(part,tall=False):
    """one layer of the picture, shot to out.exr; runs in a process of its own. `behind` is the
    ground and the city beyond our house, `house` our roof, the walls and the Tower, `front` the
    city nearer than us. The house writes seen.json: what the app needs to know, read off the camera"""
    os.environ['SIZE']=f'{BOX[2]}x{BOX[3]}'; sys.path.insert(0,str(ART))
    import toon
    from toon import at,box,plate,arch,rect,ball,tube,cyl,lathe,add,newid,tint,mixc,Cam
    door=tuple(roof_room()['door'])
    W,D=ROWS*U,COLS*U
    DARK,PALE,GOLD,WOOD='#6E4326','#C98A4C','#F0B13C','#A86E3C'
    LIME,OCHRE,LIT='#EBD3A6','#D4925C','#FFD15C'
    q=random.Random(7)
    c=Cam(p=30,ortho=21.4*BOX[2]/1920)
    G=lambda x,y,z=0:c.G(x-BOX[0],y-BOX[1],z)
    cx,cy=G(*CORNER); h=math.sqrt(.5)
    home=lambda:at(cx-(W-D)*h,cy-(W+D)*h,0,45)   # +x toward row 0, +y toward column 0
    def P(col,row,z=0): return (W-row*U,D-col*U,z)
    def stage(col,row,z=0):
        x,y,_=P(col,row,z)
        px,py=c.px(((x-y)*h+cx-(W-D)*h,(x+y)*h+cy-(W+D)*h,z)); return [round(float(px)+BOX[0],1),round(float(py)+BOX[1],1)]
    def block(c0,c1,r0,r1,z0,z1,color,lw=1,id=None):
        box(W-(r0+r1)*U/2,D-(c0+c1)*U/2,z0,(r1-r0)*U,(c1-c0)*U,z1-z0,color,lw,id=id)
    def quad(c0,c1,r0,r1,z,color,lw=.5):
        add([P(c0,r1,z),P(c0,r0,z),P(c1,r0,z),P(c1,r1,z)],[(0,1,2,3)],color,lw)
    def on_col(col,row,z,out,color,d=.08,lw=.8):
        """a plate on a face that looks down the columns, its middle at `row`"""
        plate(W-row*U,D-col*U,z,out,[],d,color,lw)
    def on_row(col,row,z,out,color,d=.08,lw=.8):
        """the same on a face that looks down the rows, its middle at `col`"""
        plate(W-row*U,D-col*U,z,out,[],d,color,lw,rz=-90)
    def window(face,col,row,z,w=.6,hh=.85):
        face(col,row,z-.08,arch(0,0,w+.2,hh+.18,.1),DARK,.1); face(col,row,z,arch(0,0,w,hh,.1),LIT,.14,.6)
        face(col,row,z,rect(0,0,.06,hh*.93),DARK,.2,0); face(col,row,z+hh*.45,rect(0,0,w,.06),DARK,.2,0)
    def stones(face,col,row,z):
        """the cartoon shorthand for a stone wall, as indoors and on the square"""
        for a,b in((0,0),(.24,0),(.11,.2)): face(col,row+a/U if face is on_col else row,z+b,rect(0 if face is on_col else a,0,.22,.15),tint(LIME,.86),.03,.45)

    lo,hi=COLS+MARGIN,ROWS+MARGIN; OUTER=.4   # the parapets' middle line's far side
    # where the neighbors' tall walls end: past them the low wall goes on, and the city shows
    LEFT,RIGHT=6.9,14.2
    def house():
        # our own house below the roof, down to the street
        block(-.4,lo+OUTER,-.4,hi+OUTER,GROUND,-.42,LIME)
        block(-.4,lo+OUTER+.12,-.4,hi+OUTER+.12,-.42,-.03,'#8A5530')   # the cornice under the floor
        for col in(1.6,5,8.4,11.4,14.8,17.6): window(on_row,col,hi+OUTER,-2.15)
        for row in(1.3,4,6.9,9.8,12.4): window(on_col,lo+OUTER,row,-2.15)
        for col in(1.6,8.4,14.8):   # flower boxes, as on the square's houses
            on_row(col,hi+OUTER+.09,-2.5,rect(0,0,.85,.22),'#8A5530',.2)
            for i,x in enumerate((-.3,-.1,.1,.3)): ball(*P(col+x/U,hi+OUTER+.16,-2.24),.11,('#5E8A3A','#C8453A','#5E8A3A','#F0B13C')[i],lw=.5)
        for col,z in((3.1,-1.1),(9.9,-2.8),(13.1,-1.2),(16.3,-2.9)): stones(on_row,col,hi+OUTER,z)
        # the slabs: a border all round, one square wide (and the margin), and inside it courses along
        # the columns; stones two or three squares long, or one. The dusk takes them toward the front
        quad(0,lo,0,hi,-.012,'#8C6444',0)
        def slab(c0,c1,r0,r1,color,shades):
            dusk=1.05-.13*(c0+c1+r0+r1)/2/(lo+hi)
            quad(c0+.025,c1-.025,r0+.025,r1-.025,0,tint(color,q.choice(shades)*dusk))
        field=('#D6AC7C',(1,1,1,.93,1.05,.88)); border=('#CB9567',(1,1,.95,1.04))
        def course(a,b,lengths,lay):
            while a<b-.01:
                e=min(b,a+q.choice(lengths))
                if b-e<1: e=b
                lay(a,e); a=e
        for r in range(1,ROWS-1): course(1,COLS-1,(1,2,2,3),lambda a,b:slab(a,b,r,r+1,*field))
        for r0,r1 in((0,1),(ROWS-1,hi)): course(1,COLS-1,(2,3),lambda a,b:slab(a,b,r0,r1,*border))
        for c0,c1,r0,r1 in((0,1,0,door[1]),(0,1,door[1]+1,hi),(COLS-1,lo,0,hi)): course(r0,r1,(2,3),lambda a,b:slab(c0,c1,a,b,*border))
        # the low parapets round the open sides, outside the grid: one wall, no line where they meet
        wall,top=newid(),newid()
        for c0,c1,r0,r1 in((-.4,lo+OUTER,hi,hi+OUTER),(lo,lo+OUTER,0,hi),(-.4,0,LEFT,hi)):
            block(c0,c1,r0,r1,0,.27,LIME,id=wall); block(c0-.05,c1+.05,r0-.02,r1+.05,.27,.36,'#B4693F',.8,id=top)
    def hatch():
        a,b=door
        quad(a+.04,a+.96,b+.04,b+.96,.002,'#24150E',0)
        # the shaft, painted: its two far sides hang from the far edges, `k` squares of screen deep
        k=.42
        add([P(a+.06,b+.06,.004),P(a+.94,b+.06,.004),P(a+.94,b+.06+k,.004),P(a+.06+k,b+.06+k,.004)],[(0,1,2,3)],'#A9855F',.6)
        add([P(a+.06,b+.94,.004),P(a+.06,b+.06,.004),P(a+.06+k,b+.06+k,.004),P(a+.06+k,b+.94,.004)],[(0,1,2,3)],'#7D5F45',.6)
        # the stair below: each tread deeper and darker, going down toward the wall
        for i,(c0,shade) in enumerate(((.74,1.15),(.56,.8),(.40,.52))):
            quad(a+c0,a+c0+.13,b+.06+k*(i+1)/3,b+.93,.006+i*.001,tint('#C98A4C',shade),.7)
        for c0,c1,r0,r1 in((0,1,-.02,.08),(0,1,.92,1.02),(.92,1.02,.08,.92),(0,.08,.08,.92)):
            block(a+c0,a+c1,b+r0,b+r1,0,.07,WOOD,.8)
        # its lid, thrown back against the wall: tall, so it shows past whoever stands here
        on_col(a+.07,b+.5,.05,rect(0,0,.86,1.45),'#8A5530',.09,1)
        for x in(-.21,0,.21): on_col(a+.13,b+.5-x/U,.09,rect(0,0,.025,1.37),'#5E3A22',.02,0)
        for z in(.22,1.22): on_col(a+.15,b+.5,z,rect(0,0,.78,.1),'#3B2A20',.03,.5)
        ball(*P(a+.19,b+.5,.82),.07,GOLD,lw=.7)
        # the ladder's top, at the square's left corner: above it on the stage there is only wall
        rails=[[P(c,b+.95,0),P(c,b+.95,1.12),P(c+.1,b+.93,1.24),P(c+.2,b+.9,1.12)] for c in(.07,.55)]
        for z in(.2,.48,.76): tube([P(.07,b+.95,z),P(.55,b+.95,z)],.04,'#E0A45C',lw=.8)
        for rail in rails: tube(rail,.065,'#E0A45C',lw=1)
    def neighbors():
        # the back wall between them, low, the city beyond it
        block(0,8.75,-.4,0,-.03,.55,LIME); block(0,8.75,-.48,.07,.55,.65,'#B4693F',.8)
        for col in(1.6,5.4): stones(on_row,col,0,.12)
        # past the right neighbor, the same low wall
        block(RIGHT,lo+OUTER,-.4,0,-.03,.55,LIME); block(RIGHT,lo+OUTER+.05,-.48,.07,.55,.65,'#B4693F',.8); stones(on_row,16.4,0,.12)
        # the left neighbor's wall: lime wash, a dark coping, a small window over the hatch
        block(-1.0,0,-.4,LEFT,GROUND,3.0,LIME); block(-1.12,.12,-.52,LEFT+.12,3.0,3.22,'#8A5530')
        window(on_col,0,3.7,1.7,.55,.75)
        for row,z in((1.4,.35),(2.7,.35),(5.4,.9)): stones(on_col,0,row,z)   # low: pieces hang above
        on_col(0,4.7,2.55,rect(0,0,.3,.16),'#8A5530',.3); on_col(0,LEFT/2,.04,rect(0,0,(LEFT-.3)*U,.14),tint(LIME,.8),.02,.5)
        # the right neighbor's: ochre under red tiles
        block(8.75,RIGHT,-1.0,0,GROUND,2.85,OCHRE)
        block(8.65,RIGHT+.13,-1.1,.08,2.85,2.97,DARK)
        col=8.65
        while col<RIGHT+.08:
            on_row(col+.2,-.1,3.19,[(-.19,0),(-.15,-.19),(0,-.27),(.15,-.19),(.19,0)],q.choice(('#C8453A','#C8453A','#B23B33','#D45A40')),.14)
            col+=.44
        block(8.65,RIGHT+.13,-1.1,0,3.17,3.3,'#A93830',.8)
        window(on_col,RIGHT,-.6,.9,.5,.75); stones(on_row,9.2,0,.3); stones(on_row,11.4,0,.6)
        on_row((8.75+RIGHT)/2,0,.04,rect(0,0,(RIGHT-8.75)*U,.14),tint(OCHRE,.8),.02,.5)
        # little lights from one wall to the other
        a,b=P(-.05,.15,3.0),P(8.7,-.1,2.9); n=13
        sag=lambda t:tuple(a[i]+(b[i]-a[i])*t-(.75*4*t*(1-t) if i==2 else 0) for i in range(3))
        tube([sag(i/24) for i in range(25)],.022,'#3B2A20',lw=.0,n=6)
        for i in range(1,n):
            x,y,z=sag(i/n); cyl(x,y,z-.11,.05,.09,DARK,lw=.5); ball(x,y,z-.2,.11,LIT,(1,1,1.15),lw=.8)

    def tower(px,py):
        """the Signal Tower out in the city, its lamp lit: stone, a teal scalloped roof"""
        x,y=G(px,py,GROUND)
        with at(x,y,GROUND):
            lathe(0,0,0,[(.85,0),(.7,3.2),(.62,5.0)],'#C3B3A6',28)
            for z in(1.6,3.1,4.2):
                plate(0,-.76+z*.03,z,arch(0,0,.44,.66,.1),[],.1,DARK); plate(0,-.83+z*.03,z+.07,arch(0,0,.28,.5,.1),[],.06,LIT,.6)
            cyl(0,0,5.0,.86,.2,PALE,n=28); cyl(0,0,5.2,.5,.75,LIT,n=8,smooth=False)
            for i in range(8):
                a=math.tau*(i+.5)/8; cyl(.68*math.cos(a),.68*math.sin(a),5.2,.055,.75,DARK,n=8,lw=.6)
            cyl(0,0,5.95,.82,.14,DARK,n=28)
            for j,(r,z) in enumerate(((.95,6.05),(.76,6.38),(.57,6.7),(.38,7.0))):
                lathe(0,0,z,[(r,0),(r*.62,.42),(.02,.66)],('#2E8C90','#27797F')[j%2],28)
            ball(0,0,7.75,.11,GOLD,lw=.8)

    # out there everything is close dusk tones and thin lines, so the eye lands on our roof
    ROOFS=('#A66E6C','#AD7762','#8D667A'); WALLS=('#C9A08A','#C29785','#BE9486'); GLASS='#E9B675'
    def townhouse(x,y,far):
        """a house of the city, square to ours; `far` 0..1 takes it toward the evening air"""
        air=lambda col:mixc(col,'#C4857A',far*.5)
        w,d=q.uniform(1.4,1.8),q.uniform(1.6,2.1); hh=q.uniform(.9,1.5); wall=air(q.choice(WALLS))
        with at(x,y,GROUND,45):
            box(0,0,0,w,d,hh,wall,.4)
            if q.random()<.2:   # a flat roof with a dome
                box(0,0,hh,w+.12,d+.12,.12,air('#B98D7C'),.4); ball(0,0,hh+.12,min(w,d)*.32,air(q.choice(ROOFS)),cut=0,lw=.4)
            else:
                roofed=air(q.choice(ROOFS)); rise=w*.38; e=w/2+.14; y0,y1=-d/2-.14,d/2+.14
                plate(0,-d/2,0,[(-w/2,hh),(w/2,hh),(0,hh+rise)],[],.04,wall,.4)
                for sx in(-1,1):
                    v=[(sx*e,y0,hh-.1),(sx*e,y1,hh-.1),(0,y1,hh+rise),(0,y0,hh+rise)]
                    add(v if sx>0 else v[::-1],[(0,1,2,3)],roofed,.4)
            if q.random()<.6: plate(q.choice((-.22,.22))*w,-d/2-.04,hh*.3,arch(0,0,.26,.4,.1),[],.03,GLASS,.4)
    # the tall picture's two streets below the old one's foot, along the houses: where they are at `px` on the stage
    STREETS=(lambda px:2350+(px-1150)/2,lambda px:2350-(px-1150)/2)
    def streets():
        for at_ in STREETS:
            for grow,z,color in((56,-.012,'#9C7068'),(44,-.006,'#C99C88')):
                a,b=TALL[0]-80,TALL[0]+TALL[2]+80
                add([(*G(px,at_(px)+d,GROUND+z),GROUND+z) for px,d in((a,grow),(b,grow),(b,-grow),(a,-grow))],[(0,1,2,3)],color,.4 if grow<50 else 0)
            for i,px in enumerate(range(-20,1960,150)):
                if abs(px-1150)<170 or at_(px)<1980: continue   # the old picture's houses stand there
                x,y=G(px,at_(px)-66,GROUND)
                with at(x,y,GROUND):
                    if i%2: tube([(0,0,0),(0,0,.85)],.03,'#5E3F3A',lw=.4); ball(0,0,.95,.12,'#FFD27A',em=1.2,lw=.4)
                    else: tube([(0,0,0),(0,0,.5)],.06,'#7A5148',lw=.4); ball(0,0,.85,.45,('#7F7A5E','#8A8062')[i%4//2],lw=.4)
        x,y=G(1150,2350,GROUND)
        with at(x,y,GROUND):   # where they cross, a round place with a tree
            cyl(0,0,-.01,2.0,.02,'#C99C88',n=60,lw=.4); cyl(0,0,.01,.75,.1,'#B08373',n=40,lw=.4); tube([(0,0,0),(0,0,.8)],.09,'#7A5148',lw=.4); ball(0,0,1.25,.68,'#7F7A5E',lw=.4)
    def on_street(px,py): return py>1860 and (any(-125<py-at_(px)<235 for at_ in STREETS) or math.hypot(px-1150,(py-2410)*1.4)<330)
    def city(front):
        """blocks of houses with calm ground between them, the most of it around our house"""
        foot=TALL[1]+TALL[3] if tall else BOX[1]+BOX[3]
        far_y=G(0,HORIZON,GROUND)[1]; near_y=G(0,foot+40,GROUND)[1]; x0,x1=G(BOX[0]-60,0)[0],G(BOX[0]+BOX[2]+60,0)[0]
        if not front: add([(x0,near_y-3,GROUND-.02),(x1,near_y-3,GROUND-.02),(x1,far_y,GROUND-.02),(x0,far_y,GROUND-.02)],[(0,1,2,3)],'#B4877A',0)
        # the floor's lower edge on the stage: a house in front of ours stays under it
        edge=[on_grid(-.4,hi+OUTER+.2),on_grid(lo+OUTER+.2,hi+OUTER+.2),on_grid(lo+OUTER+.2,-1.8)]
        def under(px):
            for (ax,ay),(bx,by) in zip(edge,edge[1:]):
                if ax<=px<=bx: return ay+(by-ay)*(px-ax)/(bx-ax)
            return None
        p=random.Random(11)   # where the blocks stand, the same in both layers
        row=0; py=HORIZON+16
        while py<foot+260:
            px=BOX[0]-60+(row%2)*180
            while px<BOX[0]+BOX[2]+120:
                gx,gy=px+p.uniform(-40,40),py+p.uniform(-20,20); px+=420 if row>1 else 270
                bx,by=G(gx,gy,GROUND)
                for ox,oy in((0,0),(1.9,.0),(0,-2.25))[:p.choice((2,3,3))]:
                    x,y=bx+(ox-oy)*h,by+(ox+oy)*h
                    far=max(0,min(1,(520-gy)/290))
                    # where it stands on our grid
                    u,v=x-(cx-(W-D)*h),y-(cy-(W+D)*h); col,rr=(D-(v-u)*h)/U,(W-(u+v)*h)/U
                    nearer=col>lo or rr>hi
                    if nearer!=front: continue
                    near,out=(2.8,4.6) if front else (2.8,2.8)
                    if -near<col<lo+out and -near<rr<hi+out: continue
                    sx,sy=c.px((x,y,GROUND)); sx+=BOX[0]; sy+=BOX[1]
                    if front and any((e:=under(sx+dx)) is not None and sy-235<e+12 for dx in(-105,0,105)): continue
                    if tall and on_street(sx,sy): continue
                    townhouse(x,y,far)
            row+=1; py+=172 if row>1 else 100

    if part=='house':
        tower(1150,580)
        with home(): house(); neighbors(); hatch()
    else: city(part=='front')
    if tall and part=='front': streets()
    if tall:   # the same model, moved: toon.py's camera looks at the window's middle
        x,y,w,h_=TALL; dx,dy,_=(*G(x+w/2,y+h_/2),0); toon.V[:]=[(a-dx,b-dy,z) for a,b,z in toon.V]
        toon.W,toon.H,c.o=w,h_,21.4*w/1920; return c.shoot(str(Path.cwd()/'out.exr'),SUN,2*KT)
    c.shoot(str(Path.cwd()/'out.exr'),SUN,2*K)
    if part!='house': return
    slots={}
    for slot,(col,row) in enumerate(((0,2.5),(0,1.5),(0,.5),(9.5,0),(10.5,0),(11.5,0))):   # walls.ts's places
        slots[str(slot)]=stage(col,row,1.9)
    Path('seen.json').write_text(json.dumps(dict(floor=[stage(0,0),stage(COLS,0),stage(COLS,ROWS),stage(0,ROWS)],
        hatch=dict(at=list(door),middle=stage(door[0]+.5,door[1]+.5)),slots=slots)))

HIGH=((80,-560),(610,-540),(840,-690),(1190,-610),(1430,-560),(1790,-590),(30,-790),(480,-850),(700,-980),(1270,-930),(1560,-880),(1850,-960),(330,-1120),(880,-1100),(1080,-1230),(1680,-1180),(60,-1250),(440,-1330),(790,-1400),(1230,-1370),(1530,-1420))   # more stars, for the tall sky (TALL)
def sky(size,s,BOX):
    """the dusk behind the city, in flat bands: no gradient, and no blue"""
    from PIL import Image,ImageChops,ImageDraw
    ss=3; img=Image.new('RGB',(size[0]*ss,size[1]*ss),TOP); d=ImageDraw.Draw(img); q=random.Random(3)
    P=lambda x,y:((x-BOX[0])*s*ss,(y-BOX[1])*s*ss); ink='#2A1810'; lw=round(1.6*s*ss)
    def band(y,wave,color,phase):
        pts=[P(x,y+wave*math.sin(x/260+phase)+wave*.4*math.sin(x/97+phase*2)) for x in range(BOX[0],BOX[0]+BOX[2]+40,20)]
        d.polygon(pts+[P(BOX[0]+BOX[2]+40,HORIZON+200),P(BOX[0],HORIZON+200)],fill=color)
    if BOX==TALL:   # higher up, the evening is further on
        img.paste('#38202F',(0,0,*img.size)); band(-1230,16,'#432538',2.6); band(-960,20,'#4E2A3F',.9); band(-600,15,TOP,4.4)
    band(-330,14,'#743F59',5.2); band(-150,18,'#8D4F6C',3.1); band(5,16,'#AE5E6E',.4); band(80,13,'#D27A6A',2.1); band(150,9,'#EC9C64',4.0); band(205,6,'#F6BE76',1.2)
    def cloud(x,y,w,color):
        parts=[(x-w*.5,y-7,x+w*.5,y+11),(x-w*.28,y-21,x+w*.04,y+7),(x-w*.06,y-15,x+w*.3,y+7)]
        for grow,col in((lw,ink),(0,color)):
            for a,b,c_,e in parts:
                (x0,y0),(x1,y1)=P(a,b),P(c_,e); d.ellipse((x0-grow,y0-grow,x1+grow,y1+grow),fill=col)
    for x,y,w in((60,38,190),(690,-25,150),(1330,62,220),(1880,0,170),(2110,115,130),(380,128,140),(230,-235,200),(1130,-290,170),(1500,-215,210),(900,-400,140),(1450,-395,150),(-120,-390,130)): cloud(x,y,w,'#F3B98C' if y>-150 else '#B8757C')   # the high ones out of the last sun
    if BOX==TALL:
        for x,y,w in((330,-640,210),(1620,-700,190),(980,-820,150),(120,-1010,170),(1380,-1090,220),(620,-1200,180),(1800,-1310,150),(260,-1390,140)): cloud(x,y,w,'#96606C' if y>-960 else '#7A4E5E')
    # a young moon and the first stars. High up on the right the sky is bare: on a computer the title stands there
    def disc(x,y,r):
        m=Image.new('L',img.size); a,b=P(x,y); r*=s*ss; ImageDraw.Draw(m).ellipse((a-r,b-r,a+r,b+r),fill=255); return m
    for inset,col in((0,ink),(1.6,'#FFEFC0')):   # a crescent cut out of its own shape, so the sky's bands run behind it
        img.paste(col,mask=ImageChops.subtract(disc(1475,-12,40-inset),disc(1494,-24,36+inset)))
    for x,y in((-90,-40),(170,-80),(350,-5),(540,-70),(900,-90),(1010,-20),(1240,-60),(1650,-85),(1760,15),(2060,-55),(640,60),(1580,40),(-150,-170),(60,-300),(430,-360),(560,-210),(780,-300),(980,-180),(1330,-220),(1390,-330),(1590,-300),*(HIGH if BOX==TALL else ())):
        r=q.uniform(7,11); d.polygon([P(x,y-r),P(x+r*.28,y-r*.28),P(x+r,y),P(x+r*.28,y+r*.28),P(x,y+r),P(x-r*.28,y+r*.28),P(x-r,y),P(x-r*.28,y-r*.28)],fill='#FFEFC0')
    return img.resize(size,Image.LANCZOS).convert('RGBA')

def draw(box,k,tall=False):
    """the picture of `box` at `k` pixels to a stage unit, and what the app needs to know of it"""
    import ink
    import numpy as np
    from PIL import Image
    size=(round(box[2]*k),round(box[3]*k)); out=sky(size,k,box); dark=ink.h2; seen=None
    with tempfile.TemporaryDirectory() as tmp:
        for part in('behind','house','front'):
            subprocess.run([sys.executable,__file__,part,*(['tall'] if tall else [])],cwd=tmp,check=True)
            # the city's lines are softer than the house's
            ink.h2=dark if part=='house' else lambda _:dark('#7C504C')
            out.alpha_composite(ink.picture(str(Path(tmp,'out.exr')),True,2*k,vignette=False).resize(size,Image.LANCZOS))
        ink.h2=dark
        if not tall: seen=json.loads(Path(tmp,'seen.json').read_text())
    out=out.convert('RGB')
    if tall:   # night falls on the streets further down, so the eye stays on the roof
        y=box[1]+np.arange(size[1])/k; t=np.clip((y-1500)/1300,0,1)[:,None,None]
        out=Image.fromarray((np.asarray(out,'f')*(1-t*(1-np.array([.62,.52,.60],'f')))+.5).astype('uint8'))
    return out,seen

def main():
    sys.path.insert(0,str(ART))
    stamp=scripts_hash()   # before the render: an edit made during it must show
    OUT.mkdir(parents=True,exist_ok=True)
    out,seen=draw(BOX,K); out.save(OUT/'roof.avif',quality=60)
    high,_=draw(TALL,KT,True); high.save(OUT/'roof-tall.avif',quality=58)
    listing=dict(box=BOX,picture='roof.avif',tall=dict(file='roof-tall.avif',width=high.width,height=high.height,box=TALL),**seen,hash=stamp)
    (OUT/'roof.json').write_text(json.dumps(listing,indent=2)+'\n')

if __name__=='__main__':
    if len(sys.argv)>1: build(sys.argv[1],len(sys.argv)==3)
    else: main()
