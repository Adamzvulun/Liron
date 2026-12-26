"""What the samples share: the app's own drawing kit (art/), the approved people, dice and coins.
SIZE is set by draw.py before this is imported. Imports toon.py, which imports bpy (art/LICENSE)."""
import sys, importlib
from pathlib import Path
ROOT=Path(__file__).resolve().parents[4]; ART=ROOT/'art'
sys.path[:0]=[str(ART),str(ART/'people'),str(ART/'corner/pieces'),str(ART/'corner')]
from close_ups import *          # rooms, scene, toon, the people (body, person, paint) and the table things
import toon, importlib.util
ART=ROOT/'art'; _paint=paint
def paint(n): return n if isinstance(n,tuple) else _paint(n)
body.place=paint
VIOLET,INK_,PEARL,LEAF,EMBER='#7A5A9C','#3B2A20','#F3E6CE','#6B9443','#F0932E'
BOARD,DEEP='#43281A','#2A170D'
U=.87
T_=lambda f,*a,**k:(lambda:f(*a,**k))
def flat(pts,z,c,lw=.7,h=.012,x=0,y=0,rz=0):
    """a flat shape lying down, from its outline in x/y"""
    n=len(pts); a=sum(pts[i][0]*pts[(i+1)%n][1]-pts[(i+1)%n][0]*pts[i][1] for i in range(n)); pts=pts if a>0 else pts[::-1]
    with at(x,y,z,rz): add([(p,q_,h) for p,q_ in pts]+[(p,q_,0) for p,q_ in pts],[tuple(range(n))]+[(i+n,(i+1)%n+n,(i+1)%n,i) for i in range(n)],c,lw)
def slab_(x,y,z,w,d,h,c,cut=.12,lw=1):
    """a lying board with cut corners"""
    a,b,e=w/2,d/2,cut; flat([(-a+e,-b),(a-e,-b),(a,-b+e),(a,b-e),(a-e,b),(-a+e,b),(-a,b-e),(-a,-b+e)],z,c,lw,h,x,y)
PIPS={1:[(0,0)],2:[(-1,-1),(1,1)],3:[(-1,-1),(0,0),(1,1)],4:[(-1,-1),(1,1),(-1,1),(1,-1)],5:[(-1,-1),(1,1),(-1,1),(1,-1),(0,0)],6:[(-1,-1),(1,1),(-1,1),(1,-1),(-1,0),(1,0)]}
def die(x,y,z,s,top,front,rz=0):
    side=next(n for n in(1,2,3,4,5,6) if n not in(top,7-top,front,7-front)); r=s*.095; g=s*.26
    with at(x,y,z,rz):
        i=body.loft([(0,s*.47,s*.47),(s*.05,s*.5,s*.5),(s*.95,s*.5,s*.5),(s,s*.47,s*.47)],PEARL,ch=.05)
        for a,b in PIPS[top]: cyl(a*g,b*g,s-.002,r,.006,'#2A1810',n=12,lw=0)
        for a,b in PIPS[front]: cyl(a*g,-s*.5+.004,s*.5+b*g,r,.008,'#2A1810',n=12,lw=0,rot=(90,0,0))
        for sx in(-1,1):
            for a,b in PIPS[side if sx>0 else 7-side]: cyl(sx*(s*.5-.004),a*g,s*.5+b*g,r,.008,'#2A1810',n=12,lw=0,rot=(0,90*sx,0))
def dice_cup(x,y,z,k=1,up=False,c='#7A4A28'):
    """the leather cup: standing on its mouth over the dice, or on its foot"""
    p=[(.40,0),(.40,.07),(.36,.09),(.33,.42),(.30,.62),(.24,.66)] if not up else [(.24,0),(.30,.05),(.34,.52),(.39,.6),(.39,.67),(.33,.67),(.3,.4)]
    with at(x,y,z,0,k):
        lathe(0,0,0,p,c,24); r=.352 if not up else .325
        for zz in(.18,.36): lathe(0,0,zz,[(r-.004*(zz>.3),0),(r-.008,.035)],GOLD,24,lw=.5)
        lathe(0,0,0 if not up else .59,[(.405,0),(.405,.07)],GOLD,24,lw=.7)
        for a in range(0,360,30): 
            with at(.342*math.cos(R(a)) if not up else .318*math.cos(R(a)),(.342 if not up else .318)*math.sin(R(a)),.27,a+90): plate(0,0,0,[(-.035,0),(0,-.05),(.035,0),(0,.05)],[],.012,GOLD,0)
def coins(x,y,z,n,r=.17,seed=1):
    s=random.Random(seed)
    for i in range(n):
        a,b=x+s.uniform(-.015,.015),y+s.uniform(-.015,.015); cyl(a,b,z+.055*i,r,.05,GOLD,n=22,lw=.6)
    cyl(a,b,z+.055*n-.006,r*.72,.006,'#F7C860',n=20,lw=.4); box(a,b,z+.055*n,r*.16,r*.75,.005,INK_,0)
def tray(x,y,z,r):
    """a round tray of woven straw to throw in, as villages here make them: rings of color, no wheel and no wedges"""
    straw='#D9AE62'; lathe(x,y,z,[(r*.9,0),(r*1.02,.1),(r*1.06,.2),(r*1.0,.21),(r*.95,.1)],straw,48,lw=.9)
    for i,(k,c) in enumerate(((.95,straw),(.88,'#A8382E'),(.82,straw),(.70,TEAL),(.65,straw),(.34,'#A8382E'),(.29,straw),(.12,VIOLET),(.08,straw))): cyl(x,y,z+.102+.004*i,r*k,.004,c if c!=straw else tint(straw,1.04-.02*(i%2)),n=48,lw=.5)
def cap(c):
    """a flat cap, as one of the approved ten wears (A3-people.jpg)"""
    body.loft([(.5,.28,.27,0,.02),(.62,.33,.31,0,.02),(.74,.22,.22,.04,.04)],c); body.wedge([(-.2,-.24,.54),(.2,-.24,.54),(0,-.44,.535),(0,-.24,.6)],tint(c,.8))
import close_ups; close_ups.head_wrap=cap
def tea(x,y,z,k=1): 
    with at(x,y,z,0,k): cyl(0,0,0,.17,.025,'#F3E6CE',n=20,lw=.7); lathe(0,0,.025,[(.07,0),(.09,.03),(.065,.1),(.1,.24)],'#B5562A',14,lw=.7); lathe(0,0,.265,[(.1,0),(.1,.04)],'#F3D9B0',14,lw=.4)

# ---- the approved traveler, standing (A3-people.jpg)
POSES={'down':((.45,.02,-.36),(.43,-.1,-.66)),'hip':((.6,.02,-.3),(.3,-.14,-.56)),'raise':((.52,-.1,-.3),(.40,-.46,.06)),'wave':((.56,-.05,-.12),(.62,-.16,.34)),'chest':((.45,-.14,-.34),(.14,-.42,-.24)),'lead':((.55,-.04,-.26),(.82,-.22,-.22)),'pole':((.52,-.08,-.26),(.62,-.26,.0)),'drum':((.5,-.05,-.36),(.24,-.44,-.42))}
def sleeve(s,w,pose,c,trim,wide=0):
    z=body.SHOULDER; a=Vector((s*.25*w,0,z)); e,h=[Vector((s*x*w,y,z+d)) for x,y,d in POSES[pose]]; d=(h-e).normalized(); m=a.lerp(e,.3)+Vector((s*.035,0,.03))
    body.limb([a,m,e,h-d*.04],[.075,.115,.1+wide*.4,.09+wide],c); body.limb([h-d*.09,h-d*.02],[.11+wide,.115+wide],trim,.6); body.limb([h-d*.02,h+d*.09,h+d*.17],[.062,.08,.045],'skin',.8,flat=.75); return h
def traveler(wear='tunic',arms=('hip','chest'),w=1.0,do='swept',hair='#5A3018',skin='sand',scarf=GOLD,bag=True,turn=0,holds=None,back=None,hat=None):
    """`wear` draws the garment and gives (sleeve, trim, how much wider the sleeves are)"""
    LOOK.update(skin=SKINS[skin],hair=hair,scarf=scarf or GOLD); b=body
    for s in(-1,1):
        b.leg(s,w); x=s*.185*w; b.loft([(.2,.115,.125,x,0),(.46,.125,.13,x,0),(.5,.14,.145,x,0),(.56,.135,.14,x,0)],'#5A3420')
    if back: back(w)
    c,trim,wide=WEAR[wear](w)
    b.loft([(b.TOP-.05,.09,.09),(b.TOP+.12,.085,.085,0,-.01)],'neck',.6)
    if scarf: b.loft([(b.TOP-.07,.21,.19,0,-.01),(b.TOP+.03,.2,.18,0,-.02),(b.TOP+.09,.13,.13,0,-.01)],scarf); b.limb([(-.08,-.17,b.TOP-.02),(-.12,-.25,b.TOP-.2),(-.1,-.25,b.TOP-.5)],[.06,.075,.06],scarf,.8,flat=.4)
    hands=[sleeve(s,w,p,c,trim,wide) for s,p in zip((-1,1),arms)]
    if bag:
        b.limb([(-.2*w,-.2,b.up(.92)),(.05,-.265,b.up(.55)),(.32*w,-.2,b.up(.2))],[.03,.03,.03],'#6E4224',.7,flat=.5); b.loft([(.62,.13,.1,.4*w,-.1),(.7,.15,.12,.4*w,-.1),(.95,.14,.11,.4*w,-.1)],'#9A6236'); b.loft([(.84,.155,.125,.4*w,-.1),(.99,.145,.115,.4*w,-.1)],'#B47C48',.7)
    if holds: holds(hands)
    with at(0,-.02,b.TOP+.05,turn,b.HEAD):
        b.skull(); b.face('cheerful'); b.hair('crop' if hat else do)
        if do=='braid': pass
        if hat: hat()
def tunic(w,c='#2E8FA3',trim=GOLD):
    b=body; b.loft([(.62,.36*w,.27),(b.up(.2),.285*w,.215),(b.up(.7),.35*w,.22),(b.up(.93),.3*w,.18),(b.TOP,.12,.12)],c); b.loft([(.6,.367*w,.277),(.67,.36*w,.27)],trim,.7)
    b.loft([(b.up(.2),.292*w,.222),(b.up(.2)+.1,.288*w,.22)],'belt',.7); box(0,-.225,b.up(.2)-.01,.13,.05,.12,GOLD,.6); b.wedge([(-.1,-.2,b.up(.95)),(.1,-.2,b.up(.95)),(0,-.235,b.up(.55)),(0,-.1,b.up(.8))],'shirt',.7); return c,trim,0
WEAR=dict(tunic=tunic)
def plain(c,trim=GOLD): return lambda w:tunic(w,c,trim)

# ---- your house, seen from the corner: the app's own room (art/corner/draw.py), its pieces, and mine
def room(wall='plaster',floor='planks'):
    """builds the app's room in this scene; gives (camera, put). put stands a thing on the floor's squares as the app counts them"""
    spec=importlib.util.spec_from_file_location('corner_draw',ART/'corner/draw.py'); d=importlib.util.module_from_spec(spec); spec.loader.exec_module(d)
    shoot=toon.Cam.shoot; toon.Cam.shoot=lambda *a,**k:None; d.build('floor',floor); d.build('walls',wall); toon.Cam.shoot=shoot
    c=Cam(p=30,ortho=21.4*d.BOX[2]/1920); ox,oy=c.G(916-d.BOX[0],625-d.BOX[1]); X=((d.ROWS-5)-(d.COLS-7))*U*.7071; Y=((d.ROWS-5)+(d.COLS-7))*U*.7071
    def put(g,col,row,w=1,d_=1,way='room',z=0,rz=0):
        """w, d_: the squares it covers along the columns and the rows"""
        with at(ox-X,oy-Y,0,45):
            with at(d.W-(row+d_/2)*U,d.D-(col+w/2)*U,z,{'room':-90,'to-right':0,'away':90,'to-left':180}[way]+rz): g()
    return c,put
def own(name,state=None): return lambda:importlib.import_module(name).piece(state)
SUN_ROOM=(-.30,-.52,.80)
