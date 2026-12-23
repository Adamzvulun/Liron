"""The Radio Room, and the beacon answered: radio.py <radio_room|beacon|beacon_open> <w|p> [supersample].
The beacon is the Signal Tower's lamp room at night, seen closer: its great lamp is dark, and burns in beacon_open.
draw.py cuts the light out of the two,
and gives the size: by hand, the beacon wants SIZE=1200x800 or 640x800 before it."""
import sys,os
if __name__=='__main__': os.environ.setdefault('SIZE','1920x1080' if sys.argv[2]=='w' else '780x1688')
HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,HERE); sys.path+=[HERE+'/people',HERE+'/people/pieces']
from tower_rooms import *
from toon import FC,FE
import model as people, _cloth, shawl
STONE='#BDB0A0'; IRON='#3B2A20'
# the night is plum, never blue: the sky from the top down, and the sea
SKY=('#2A1826','#3A2130','#50303A','#6E4442'); SEA='#33202A'; STAR='#FFE9C2'

def walls(c,base,B,L,h,holes):
    """the Tower's bay, as in its lamp room. holes(i, w): the windows of wall i, each (x, foot, width, height)"""
    W=bay(c,base,B,L)
    for i,(w,t) in enumerate(W):
        with t:
            X=holes(i,w)
            # an opening is a little larger than its window, whose frame hides that: two edges in one place come out torn
            plate(0,.15,0,rect(0,0,w,h),[arch(x,z-.06,ww+.12,hh+.12,.1) for x,z,ww,hh in X],.3,STONE,inside=tint(STONE,.8)); box(0,.15,h,w+.1,.5,.22,DARK); plate(0,.1,h+.2,rect(0,0,w+.2,9),[],.1,'#5A4A44',0); box(0,-.05,0,w,.14,.16,tint(STONE,.8),.8)
    return W
def here(*p):
    """a point of the model being placed, in the room"""
    p=np.array([p],float)
    for g in reversed(toon._t): p=g(p)
    return tuple(p[0])
def glazing(x,z,w,h,frame='#7A4A28'):
    """rooms.py's pane without its daylight"""
    plate(0,-.03,0,arch(x,z-.1,w+.26,h+.24,.1),[arch(x,z,w,h,.1)],.16,frame); box(x,-.02,z,.09,.12,h*.99,frame,.7); box(x,-.02,z+h*.52,w,.12,.09,frame,.7); box(x,-.14,z-.18,w+.5,.42,.14,frame)
def flat(y,out,cc,lw=0): plate(0,y,0,out,[],.004,cc,lw,em=.004)   # em: flat, no shade falls on it
def dot(y,x,z,r,cc): flat(y,[(x+r*math.cos(R(a)),z+r*math.sin(R(a))) for a in range(0,360,15 if r>.1 else 45)],cc)
def night_pane(x,z,w,h,seed,sea=True):
    """the night in a window: bands of plum, a few stars and, high in the tower, the sea"""
    flat(.13,rect(x,z-.1,w+.2,h+.2),SKY[0]); s=random.Random(seed)
    for k,cc in((.74,SKY[1]),(.56,SKY[2])): flat(.13-.01*(1+(k<.7)),rect(x,z-.1,w+.2,h*k+.1),cc)
    for _ in range(7): dot(.1,x+w*s.uniform(-.42,.42),z+h*s.uniform(.6,.92),s.choice((.03,.04,.05)),STAR)
    if sea:
        flat(.09,rect(x,z-.1,w+.2,h*.42+.1),SEA); [flat(.08,rect(x+u*w,z+v*h,.4*w*k,.03),'#6E4A44') for u,v,k in((-.2,.3,.8),(.18,.2,1),(-.05,.1,.7))]
    glazing(x,z,w,h)

# ---- the Radio Room
def mast_window(x,z,w=2.2,h=3.0):
    """the aerial mast against the stars, the moon beside it"""
    night_pane(x,z,w,h,3,False); mx=x+w*.2
    dot(.09,x-w*.24,z+h*.66,.25,'#FFF3C8'); dot(.08,x-w*.24+.12,z+h*.66+.07,.21,SKY[1])
    flat(.07,rect(mx,z,.1,h*.78),'#1C1014')
    for k,u in((.66,.62),(.5,.42)): flat(.06,rect(mx,z+h*k,u,.06),'#1C1014')
    for a in(-w/2,w/2): flat(.06,[(mx-.02,z+h*.76),(mx+.02,z+h*.76),(x+a+.02,z+h*.46),(x+a-.02,z+h*.46)][::1 if a<0 else -1],'#1C1014')
    dot(.05,mx,z+h*.79,.08,'#E8543C')
LANDS=(((.40,.60),(.62,.38),(1.0,.36),(1.32,.56),(1.36,.92),(1.18,1.2),(1.05,1.52),(.86,1.66),(.74,1.36),(.76,1.08),(.5,.92)),
       ((1.86,.5),(2.2,.32),(2.72,.3),(3.14,.46),(3.3,.8),(3.0,.98),(2.72,1.04),(2.6,1.4),(2.36,1.6),(2.2,1.3),(2.0,1.02),(1.76,.82)),
       ((2.86,1.42),(3.12,1.32),(3.38,1.46),(3.3,1.66),(3.0,1.68)))
def world_map(x,z,k=1):
    """made-up lands, and a string from the tower to each station answered"""
    w,h=3.7,1.95; X=lambda u:u-w/2; Z=lambda v:h-v
    with at(x,-.04,z,k=k):
        plate(0,0,0,rect(0,-.12,w+.24,h+.24),[],.12,DARK); plate(0,-.08,0,rect(0,0,w,h),[],.04,'#EAD6A6',.7)
        for i in range(1,6): box(X(w*i/6),-.105,0,.018,.01,h,'#C9AC76',0)
        for i in range(1,4): box(0,-.105,h*i/4,w,.01,.018,'#C9AC76',0)
        for l in LANDS: plate(0,-.12,0,[(X(u),Z(v)) for u,v in l][::-1],[],.03,'#8FA36A',.6)
        home=(2.36,.78)
        for u,v,cc in((.86,.7,RED),(1.0,1.36,TEAL),(3.02,.6,GOLD),(3.14,1.5,'#7A5A9C'),(2.34,1.36,RED)):
            beam((X(home[0]),-.17,Z(home[1])),(X(u),-.17,Z(v)),.022,RED,.01,lw=0); ball(X(u),-.17,Z(v),.075,cc,lw=.6,n=12)
        ball(X(home[0]),-.17,Z(home[1]),.1,GOLD,lw=.7,n=12)
def bands(x,z,k=1):
    """the chart of the bands, a color each"""
    with at(x,-.04,z,k=k):
        plate(0,0,0,rect(0,0,3.6,.5),[],.05,CREAM,.8)
        for i,cc in enumerate((RED,'#D0703A',GOLD,'#7A9A3A',TEAL,'#7A5A9C')): box(-1.475+.59*i,-.04,.2,.49,.02,.2,cc,.5); box(-1.475+.59*i,-.04,.08,.36,.02,.045,'#8A6446',0)
def cards(spots,k=1):
    """a card from every station answered. spots: (x, z, turn)"""
    for (x,z,a),cc in zip(spots,(RED,TEAL,GOLD,'#7A5A9C','#7A9A3A')):
        with at(x,-.03,z,0,k,0,a):
            plate(0,0,0,rect(0,-.29,.84,.58),[],.03,CREAM,.8); box(-.2,-.03,-.03,.32,.02,.23,cc,.5)
            for u,v,w in((.2,.12,.28),(.17,.03,.22),(0,-.12,.66),(-.08,-.2,.5)): box(u,-.025,v,w,.01,.028,'#8A6446',0)
            ball(0,-.05,.23,.045,GOLD,lw=.5,n=10)
def clock(x,z,r=.5):
    with at(x,-.06,z):
        disc(0,0,0,r,.1,DARK); disc(0,-.06,0,r*.84,.04,CREAM,.7)
        for a in range(0,360,30): box(math.cos(R(a))*r*.7,-.085,math.sin(R(a))*r*.7-.02,.03,.01,.04,'#8A6446',0)
        beam((0,-.1,0),(0,-.1,r*.62),.05,IRON,.02,lw=0); beam((0,-.1,0),(r*.4,-.1,-r*.18),.06,IRON,.02,lw=0); disc(0,-.11,0,.05,.02,GOLD,.4)
def valve(x,y,z,k=1):
    """a radio valve, glowing"""
    cyl(x,y,z,.085*k,.09*k,GOLD,n=12,lw=.6); lathe(x,y,z+.09*k,[(.08*k,0),(.11*k,.08*k),(.11*k,.3*k),(.07*k,.38*k),(.03*k,.41*k),(.02*k,.46*k)],'#FFD679',12,lw=.7,em=.5); lathe(x,y,z+.18*k,[(.111*k,0),(.111*k,.12*k)],'#FF9A3A',12,lw=0,em=.5)
def radio_set(simple=False):
    """a cabinet with its valves on top, the tuning dial and the signal meter"""
    box(0,0,0,1.9,.75,.1,DARK); box(0,0,.1,1.8,.68,.86,WOOD); box(0,0,.96,1.9,.76,.08,DARK); plate(0,-.35,0,rect(0,.17,1.62,.72),[],.03,'#4A3024',.8)
    [valve(-.62+.31*i,.05,1.04,(1.15,.9)[i%2]) for i in range(5)]
    disc(-.42,-.4,.53,.33,.06,GOLD); plate(-.42,-.44,0,[(.28*math.cos(R(a)),.53+.28*math.sin(R(a))) for a in range(0,360,12)],[],.03,'#CFE39A',.7,em=.25); [box(-.42+.23*math.cos(R(a)),-.46,.53+.23*math.sin(R(a))-.015,.03,.01,.03,'#3F5A2A',0) for a in range(-30,211,30)]
    beam((-.42,-.47,.53),(-.27,-.47,.7),.035,RED,.02,lw=0); disc(-.42,-.47,.53,.05,.03,IRON,.4)
    plate(.38,-.38,0,rect(0,.5,.62,.33),[],.04,CREAM,.8); tube([(.38+.24*math.cos(R(a)),-.41,.53+.24*math.sin(R(a))) for a in range(20,161,20)],.013,'#8A6446',lw=0,n=6); beam((.38,-.42,.53),(.5,-.42,.74),.025,RED,.02,lw=0)
    for x in(.17,.38,.59): cyl(x,-.36,.33,.075,.09,IRON,n=14,rot=(90,0,0),lw=.7); box(x,-.46,.34,.02,.02,.055,GOLD,0)
def headphones():
    tube([(.34*math.cos(R(a)),0,.2+.4*math.sin(R(a))) for a in range(0,181,15)],.035,IRON,lw=.8)
    for s in(-1,1): cyl(s*.3-.05*s,0,.19,.19,.13,TEAL,n=18,rot=(0,90*s,0),lw=.9); cyl(s*.3+.08*s,0,.19,.1,.05,GOLD,n=14,rot=(0,90*s,0),lw=.6)
def desk_lamp():
    cyl(0,0,0,.22,.06,IRON,n=20,lw=.8); tube([(0,0,.05),(.16,.06,.6),(-.1,-.04,1.02)],.035,GOLD,lw=.8)
    with at(-.16,-.08,1.04,0,1,20,24): lathe(0,0,-.3,[(.34,0),(.13,.3),(.07,.38)],TEAL,20); cyl(0,0,-.31,.27,.03,'#FFF0B8',n=20,lw=.5,em=.7)
def operators_desk():
    """all of it on one desk: the set in the middle, the key at the right hand, the log at the left"""
    table(4.1,1.45,.85); box(0,-.68,.53,3.6,.06,.3,WOOD,.8); [ball(x,-.74,.68,.05,GOLD,lw=.6) for x in(-1.2,0,1.2)]
    with at(-.1,.3,.97): radio_set()
    with at(1.22,-.3,.97,-6): key(1.05)
    with at(-1.42,.34,.97,14): headphones()
    book(-1.25,-.28,.97,.95,.6,TEAL,5)
    with at(1.55,.38,.97): desk_lamp()
def card_chest():
    """where the cards go that the wall has no room for"""
    box(0,0,0,1.7,.75,.12,DARK); box(0,0,.12,1.6,.7,1.15,WOOD); box(0,0,1.27,1.75,.8,.1,DARK)
    for r in range(3):
        for s in(-1,1): box(s*.39,-.37,.2+.36*r,.68,.04,.29,PALE,.8); box(s*.39,-.4,.32+.36*r,.26,.02,.11,CREAM,.5); ball(s*.39,-.42,.27+.36*r,.035,GOLD,lw=.4,n=10)
    for i,a in enumerate((4,-8,6)): box(-.3,0,1.37+.05*i,.66,.46,.05,CREAM,.7,rz=a)
    jug(.45,.02,1.37,TEAL,1.1)

def radio_room():
    B,L,base=(4.4,12,700) if P else (7.4,17,465); c=Cam(p=30,ortho=9.2 if P else 20); h=5.6 if P else 5.0
    wx=(12/2-1.75) if P else (17/2-2.75)   # along the left wing, from its middle
    W=walls(c,base,B,L,h,lambda i,w:[(wx,1.35,2.2,3.0)] if i==1 else [])
    with W[1][1]:
        mast_window(wx,1.35); marks(L,h,tint(STONE,.87),16,4,-.02,lambda x,z:z<.35 or abs(x-wx)<1.8 and z<4.9)
    with W[0][1]:
        if P: world_map(0,2.75,.98); bands(0,2.0,.98); keep=lambda x,z:abs(x)<2.2 and 1.8<z<5.1
        else: clock(-2.35,3.55,.58); cards([(-.35,3.7,-4),(.9,3.85,4),(2.15,3.6,-3),(.2,2.85,5),(1.5,2.8,-5)],1.12); keep=lambda x,z:abs(x-.2)<3.4 and 2.0<z<4.6
        marks(B,h,tint(STONE,.87),5,5,-.02,lambda x,z:z<.35 or keep(x,z))
    with W[2][1]:
        if P: x=-L/2+1.7; clock(x,4.35,.52); cards([(x-.6,3.3,-4),(x+.5,3.15,5),(x-.5,2.45,3),(x+.65,2.3,-5),(x,1.65,-3)]); keep=lambda a,z:abs(a-x)<1.7 and z<5.1
        else: x=-L/2+5.1; world_map(x,2.35,1.16); bands(x,1.62,1.16); keep=lambda a,z:abs(a-x)<2.9 and 1.5<z<5.0
        marks(L,h,tint(STONE,.87),16,6,-.02,lambda a,z:z<.35 or keep(a,z))
    S={}; boxes={}
    spots=dict(desk=(400,1330,14,1.35,operators_desk),chest=(655,905,-45,1.0,card_chest)) if P else dict(desk=(285,770,45,1.2,operators_desk),chest=(1690,800,-45,1.25,card_chest))
    for n,(px,py,rz,k,g) in spots.items(): framed(c,boxes,n,px,py,rz,k,g)
    if not P:   # the aerial's lead, from the back of the set to the window over it
        with c.at(*spots['desk'][:4]): a=here(-.8,.5,1.5)
        with W[1][1]: b=here(wx+.8,-.25,1.2)
        tube([a,Vector(a).lerp(Vector(b),.5)-Vector((0,0,.35)),b],.03,IRON,lw=.6)
    x,y=c.G(440,1420) if P else c.G(425,850)
    with at(x,y): stool(0,0,.62,.42,RED)
    x,y=c.G(390,1360) if P else c.G(960,800); r=3.0 if P else 2.9
    with at(x,y): [cyl(0,0,.01+.012*i,r*k,.012,cc,n=72,lw=.8) for i,(k,cc) in enumerate(((1,'#1F6E78'),(.92,GOLD),(.89,'#1F6E78')))]
    S['_boxes']=boxes; boards('#A9704A'); return c,SUN,S

# ---- the beacon
def view_out(c,base,far,lamp,lit):
    """the sea at night behind the back wall's windows, in the picture's own pixels: the far beacon on its headland
    always burns, and the tower's own beam goes out to it once lit"""
    y0=c.G(0,base)[1]; k,cz=math.sin(R(c.p)),math.cos(R(c.p)); u=c.o/toon.W; n=[0]; fx,fy=far; hy=fy+58
    def layer(pts,cc):
        n[0]+=1; y=y0+.29-.0018*n[0]   # inside the wall, behind its openings
        out=[((px-toon.W/2)*u,((toon.H/2-py)*u-y*k)/cz) for px,py in pts]
        if sum(a[0]*b[1]-b[0]*a[1] for a,b in zip(out,out[1:]+out[:1]))<0: out=out[::-1]
        plate(0,y,0,out,[],.001,cc,0,em=.004)
    def bar(x,y,w,h,cc): layer([(x-w/2,y),(x+w/2,y),(x+w/2,y+h),(x-w/2,y+h)],cc)
    def beam_(a,to,cs):
        """a beam from a point, its end the segment `to`, a step paler near the lamp"""
        (x0,y0_),((x1,y1),(x2,y2))=a,to; m=len(cs)
        for i,cc in enumerate(cs): t,v=i/m,(i+1)/m; layer([(x0+(x1-x0)*t,y0_+(y1-y0_)*t),(x0+(x1-x0)*v,y0_+(y1-y0_)*v),(x0+(x2-x0)*v,y0_+(y2-y0_)*v),(x0+(x2-x0)*t,y0_+(y2-y0_)*t+.01)],cc)
    W_=toon.W
    layer([(0,-60),(W_,-60),(W_,base),(0,base)],SKY[0])
    for f,cc in((.42,SKY[1]),(.74,SKY[2]),(.93,SKY[3])): bar(W_/2,hy*f,W_,hy*(1-f)+2,cc)
    s=random.Random(11)
    for _ in range(60):
        x,y,q_=s.uniform(0,W_),s.uniform(0,hy*.8),s.choice((1.6,2.2,3))
        if math.hypot(x-fx,y-fy)>60: layer([(x+q_*math.cos(R(a)),y+q_*math.sin(R(a))) for a in range(0,360,60)],STAR)
    beam_(far,((fx-770,fy-76),(fx-770,fy+54)),['#8A6048','#7E5644','#724C42','#66443F','#5A3A3C'])
    bar(W_/2,hy,W_,base-hy,SEA); bar(W_/2,hy+34,W_,base,tint(SEA,.86))
    if lit: x=W_+60; y=lamp[1]+(fy-lamp[1])*(x-lamp[0])/(fx-lamp[0]); beam_(lamp,((x,y-75),(x,y+45)),['#FFE9B0','#FBDA9A','#EDBF80','#D9A46C','#BD885E','#9C6E54','#7E5648'])
    layer([(fx-150,hy+3),(fx-70,hy-17),(fx+10,hy-25),(fx+120,hy-22),(fx+300,hy-16),(fx+420,hy+4)],'#1E1216')
    layer([(fx-10,hy-20),(fx-7,fy+8),(fx+7,fy+8),(fx+10,hy-20)],'#C9B8A0'); bar(fx,fy-13,26,22,IRON)
    for q_,cc in((19,'#C07E3E'),(13,'#FFC861'),(7,'#FFF8DC')): layer([(fx+q_*math.cos(R(a)),fy-2+q_*math.sin(R(a))) for a in range(0,360,30)],cc)
    layer([(fx-15,fy-14),(fx+15,fy-14),(fx,fy-28)],'#2A8C96')
    for i in range(6): bar(fx+(-1)**i*5,hy+9+i*i*2.6+i*4,16+i*9,2.6+i*.3,'#E0A050' if i<4 else '#A8743E')
    if lit:
        for i in range(7): bar(fx-(110 if P else 170)+(-1)**i*12+i*3,hy+14+i*i*2+i*5,30+i*13,3+i*.3,'#FFE0A0' if i<4 else '#D8A468')

PLUM,PLUM_DARK='#B0649C','#7E4A78'
CLOTHES=dict(gown=dict(color=PLUM_DARK),shawl_wool=dict(color=PLUM),shawl_stripe=dict(color=GOLD),wear_gold=dict(color=GOLD),hers=dict(color='#D9A07A'),gray=dict(color='#C4C0C6'),gray_dark=dict(color='#98929C'),dark=dict(color='#4A2C1A'))
def guildmaster(w=1.0):
    """in the operator's chair, as A3's people are made: a plum gown and shawl, gray hair in a bun, her right hand on the key"""
    n=len(FC); people.PLACES.update(CLOTHES); names=dict(skin='hers',neck='hers',nose='hers',hair='gray',brow='gray_dark',shirt='gown',trousers='gown',shoes='dark',belt='gown',buckle='wear_gold')
    with at(**_cloth.LAP):
        people.torso(w); _cloth.shell(w,'gown'); shawl.shawl(w)
        x,y,z=people.NECK
        with at(x,y,z,8,people.HEAD): people.skull(); people.hair('bun'); people.loft([(.1,.16,.1,0,.19),(.3,.27,.15,0,.16),(.5,.3,.28,0,.04),(.62,.26,.25,0,.03),(.72,.12,.14,0,.04)],'hair')
        lift=people.SEAT-people.LEG; S=people.SHOULDER
        for s,e,h in((-1,(-.56*w,-.3,S-.42),(-.8,-.84,.97+.3-lift)),(1,(.5*w,-.2,S-.45),(.42,-.62,.97+.12-lift))):
            e,h=Vector(e),Vector(h); d=(h-e).normalized(); a=Vector((s*.25*w,0,S))
            people.limb([tuple(a),tuple(a.lerp(e,.35)+Vector((s*.04,0,.03))),tuple(e),tuple(h-d*.04)],[.09,.13,.113,.095],'gown'); people.limb([tuple(h-d*.1),tuple(h-d*.02)],[.115,.12],'wear_gold',.6); people.limb([tuple(h-d*.02),tuple(h+d*.09),tuple(h+d*.17)],[.062,.08,.045],'skin',.8,flat=.75)
    for s in(-1,1): people.sitting(s,w)
    people.loft([(.05,.42,.2,0,-.02),(people.SEAT+.06,.34,.2,0,.12)],'gown')
    for i in range(n,len(FC)):
        if isinstance(FC[i][0],str): k=names.get(FC[i][0],FC[i][0]); FC[i]=toon.rgb(people.PLACES[k]['color'])
def chair():
    for x in(-.38,.38):
        box(x,-.02,0,.1,.1,.4,DARK); beam((x,.68,0),(x,.74,.98),.1,DARK)
    box(0,.33,.3,.92,.8,.1,WOOD)
    box(0,.73,.72,.86,.08,.24,WOOD)
def her_desk():
    """the Guildmaster at the operator's desk, facing -y: the key under her right hand, the set beyond it, two cups of tea"""
    chair(); guildmaster()
    with at(-.35,-.92): table(4.4,1.25,.85); box(0,.52,.55,3.9,.06,.28,WOOD,.8); [ball(x,.58,.69,.05,GOLD,lw=.6) for x in(-1.4,1.4)]
    with at(-.84,-1.0,.97,90): key(1.0)
    with at(-1.78,-1.0,.97,168,.82): radio_set()
    for x,y in((1.22,-.68),(1.64,-.6)):
        with at(x,y,.97): cyl(0,0,0,.19,.03,CREAM,n=20,lw=.7); lathe(0,0,.03,[(.08,0),(.15,.1),(.16,.2)],CREAM,20); cyl(0,0,.2,.13,.02,'#8A4E28',n=16,lw=.4); tube([(.15,0,.18),(.24,0,.15),(.22,0,.08),(.13,0,.06)],.02,CREAM,lw=.6,n=8)
    tube(curve(lambda t:(1.64+.07*math.sin(9*t),-.6,1.3+.6*t),12),.022,'#E8D2B4',.008,lw=0,n=6)
def night(near=None,reach=1):
    """the room after dark: all that has no light of its own is dimmed toward plum, and round a lit lamp warmed again"""
    points={}
    for f,i in zip(F,FI): points.setdefault(i,set()).update(f)
    # one light to a thing, however large: halfway between how near it comes and how far off it is
    if near is not None: far={i:(lambda d:(d.min()+d.mean())/2)(np.linalg.norm(np.array([V[a] for a in p])-near,axis=1)) for i,p in points.items()}
    cool,warm_=np.array((.56,.43,.47)),np.array((1.06,.92,.76))
    for j,i in enumerate(FI):
        if FE[j]>0: continue
        a=0 if near is None else min(1,max(0,1.15-far[i]/reach))
        FC[j]=tuple(np.clip(np.array(FC[j])*(cool+(warm_-cool)*a),0,1))

def beacon(lit=False):
    B,L,base=(4.6,12,470) if P else (7.8,16,462); c=Cam(p=30,ortho=6.3 if P else 10.6); h=5.0
    side=lambda i,w:[(3-2*i)*(w/2-a) for a in(1.9,5.0)]   # from the corner outward, the left wing's and the right's
    X=[0] if P else [-1.9,1.9]; ww=3.5 if P else 3.1
    W=walls(c,base,B,L,h,lambda i,w:[(x,1.15,ww,3.35) for x in X] if i==0 else [(x,1.25,2.2,3.0) for x in side(i,w)])
    with W[0][1]: [glazing(x,1.15,ww,3.35) for x in X]
    for i in(1,2):
        with W[i][1]:
            for x in side(i,L): night_pane(x,1.25,2.2,3.0,i+int(x))
            marks(L,h,tint(STONE,.87),14,i+3,-.02,lambda x_,z_,i=i:z_<.35 or any(abs(x_-x)<1.7 for x in side(i,L)))
    lx,ly=(172,560) if P else (268,560); k=1.12; x,y=c.G(lx,ly); boxes={}; n=len(F)
    with at(x,y,0,0,k): great_lamp(c,boxes,lit)
    if not lit:
        for j in range(n,len(F)):
            if FE[j]>0: FE[j]=0; FC[j]=toon.rgb('#8C8078')
    boxes['lamp']=boxes.pop('light')   # `light` is all that the light changes: the whole picture
    glass=c.px((x,y,2.0*k)); far=(424,150) if P else (906,140)
    view_out(c,base,far,glass,lit)
    px,py=(372,712) if P else (780,700)
    framed(c,boxes,'guildmaster',px,py,148,1.0 if P else 1.12,her_desk)
    boards('#A9704A'); night((x,y,2.0*k) if lit else None,5.5)
    return c,SUN,dict(lamp=glass,light=(toon.W/2,toon.H/2),_boxes=boxes)
def beacon_open(): return beacon(True)

if __name__=='__main__':
    os.makedirs('out',exist_ok=True); k,s=sys.argv[1:3]; c,sv,S=globals()[k](); json.dump(S,open(f'out/{k}-{s}.json','w')); c.shoot(f'out/{k}-{s}.exr',sv,float(sys.argv[3]) if len(sys.argv)>3 else 2)
