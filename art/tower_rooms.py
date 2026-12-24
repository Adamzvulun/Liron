"""The Signal Tower's two rooms: tower_rooms.py <ground|ground_open|lamp|lamp_open> <w|p> [supersample].
ground_open is the same room with its gate open, one lamp lit and the ninth hung, and lamp_open has the great
lamp at full strength, the Radio Room's door open and the spark over it lit: draw.py cuts those out."""
import sys,os
if __name__=='__main__': os.environ['SIZE']='1920x1080' if sys.argv[2]=='w' else '780x1688'
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from rooms import *
from inn_rooms import framed, seen

def key(k=1):
    """a straight key on its board"""
    with at(k=k): box(0,0,0,.9,.42,.07,DARK); box(-.02,0,.16,.62,.07,.05,GOLD,.8); [box(x,0,.07,.07,.12,.1,GOLD,.6) for x in(-.2,.1)]; cyl(.32,0,.1,.03,.1,GOLD,n=10,lw=.5); cyl(.34,0,.21,.1,.05,'#22140E',n=16,lw=.8)

# ---- the ground floor
def drum(r,h,cc,a0=-5,a1=185,n=40):
    """the inside of a round stone wall"""
    v=[];f=[]
    for i in range(n+1): a=R(a0+(a1-a0)*i/n); v+=[(r*math.cos(a),r*math.sin(a),0),(r*math.cos(a),r*math.sin(a),h)]
    for i in range(n): f.append((2*i,2*i+1,2*i+3,2*i+2))
    add(v,f,cc,1,0,True); q2=random.Random(8); used=[]
    for _ in range(420):
        a=q2.uniform(a0+3,a1-3); z=q2.uniform(.3,min(h,8)-.4)
        if any(abs(a-b)<8 and abs(z-d)<.75 for b,d in used): continue
        used.append((a,z))
        for da,dz in((0,0),(2.6,.3),(5.0,0))[:q2.choice((1,2,2,3))]: A=a+da; box((r-.03)*math.cos(R(A)),(r-.03)*math.sin(R(A)),z+dz,.62*q2.uniform(.8,1.1),.08,.25,tint(cc,.87),.45,rz=A+90)

def desk():
    table(2.5,1.05,.85); box(0,-.44,.55,2.2,.06,.28,WOOD,.8); [ball(x,-.5,.69,.05,GOLD,lw=.6) for x in(-.6,.6)]
    with at(.35,-.12,.97): key(1.15)
    paper(-.65,-.1,.97,.72,.55,8,4); candle(-.98,.3,.97,.26); lathe(.95,.28,.97,[(.12,0),(.14,.04),(.05,.08),(.05,.2)],GOLD,14,lw=.7); lathe(.95,.28,1.17,[(.2,.0),(.22,.12),(.01,.2)],TEAL,16,lw=.8); stool(-.1,-1.0,.5,.32,TEAL)
def signal():
    for a in(90,210,330): beam((.75*math.cos(R(a)),.75*math.sin(R(a)),0),(.1*math.cos(R(a)),.1*math.sin(R(a)),1.25),.09,DARK)
    cyl(0,0,1.2,.16,.12,GOLD,n=16)
    with at(0,0,1.85,-42):
        lathe(0,.45,0,[(.5,0),(.52,.12),(.52,.8),(.46,.95)],TEAL,28,rot=(90,0,0)); lathe(0,-.42,0,[(.56,0),(.6,.06),(.56,.14)],GOLD,28,rot=(90,0,0)); disc(0,-.56,0,.5,.04,'#FFE08A')
        for z in(-.3,-.1,.1,.3): box(0,-.62,z-.03,2*math.sqrt(.25-z*z),.05,.07,'#3B2A20',.5)
        box(0,.15,.5,.34,.34,.2,TEAL,.8); tube([(.5,.1,.2),(.78,.1,.15),(.78,.1,-.15),(.5,.1,-.2)],.045,GOLD,lw=.7)
def gateway(opened):
    """the trial's gate at the top of the stair: the bars are down, or up in the arch and the light strong"""
    plate(0,-.04,0,arch(0,0,1.9,2.35,.1),[],.2,tint('#BDB0A0',.72)); plate(0,-.12,0,arch(0,0,1.45,2.05,.1),[],.1,'#FFE08A' if opened else '#FFC24D',em=.5)   # one strength of light: a stronger one glows over the whole wall, which no cut-out can hold
    lift=1.45 if opened else 0
    for x in(-.54,-.27,0,.27,.54):
        h=2.0-.9*x*x
        if h>lift: box(x,-.24,lift,.08,.08,h-lift,'#3B2A20',.7)
    for z in((1.55,) if opened else (.55,1.35)): box(0,-.27,z,1.45,.06,.09,'#3B2A20',.7)

def ground(opened=False):
    """the stair and its letter lamps climb the round wall. A chapter has eight letters, or nine: lamp2
    to lamp9 (bottom first) hang here, dark, as in the approved picture, and lamp1 is one step further
    down, bare until a chapter of nine"""
    # the approved picture's numbers, but the stair stands lower: 126 on a phone and 16 on a computer,
    # so the gate is below the room switch at 360x640 and 1280x720
    c=Cam(p=30,ortho=9.2 if P else 18.6); r=6.4 if P else 9.4; cx,cy=(390,1111) if P else (960,1031); x0,y0=c.G(cx,cy); st='#BDB0A0'; S={}; boxes={}; h=13.0 if P else 12.0
    a0,a1,top=((50,106,3.9) if P else (28,112,3.1)); n=26
    with at(x0,y0):
        drum(r,h,st)
        for i in range(n):
            a=a0+(a1-a0)*i/n; b=a+(a1-a0)/n; z=top*(i+1)/n; ri,ro=r-1.5,r; v=[(q_*math.cos(R(t)),q_*math.sin(R(t)),zz) for zz in(max(0,z-.55) if i>2 else 0,z) for q_,t in((ri,a),(ro,a),(ro,b),(ri,b))]; add(v,[(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],'#D9CBB4',.8)
        ae=a1+(19 if P else 13); v=[(q_*math.cos(R(t)),q_*math.sin(R(t)),zz) for zz in(top-.55,top) for t in [a1+(ae-a1)*j/4 for j in range(5)] for q_ in(r-1.7,r)]
        add(v,[(2*j,2*j+2,2*j+3,2*j+1)[::-1] for j in range(4)]+[(10+2*j,10+2*j+1,10+2*j+3,10+2*j+2) for j in range(4)]+[(2*j,10+2*j,12+2*j,2*j+2) for j in range(4)]+[(8,18,19,9),(0,1,11,10)],'#D9CBB4',.8)
        for i in range(0,n+1,3): a=a0+(a1-a0)*i/n; z=top*i/n; q_=r-1.42; cyl(q_*math.cos(R(a)),q_*math.sin(R(a)),z,.045,.85,DARK,n=8,lw=.6)
        tube([((r-1.42)*math.cos(R(a0+(a1-a0)*i/n)),(r-1.42)*math.sin(R(a0+(a1-a0)*i/n)),top*i/n+.85) for i in range(n+1)],.05,GOLD,lw=.8)
        am=(a1+ae)/2; gx,gy=(r-.05)*math.cos(R(am)),(r-.05)*math.sin(R(am))
        with at(gx,gy,top,am-90): seen(c,boxes,'gateway',lambda:gateway(opened))
        S['gate']=c.px((x0+gx,y0+gy,top))   # where a trial's sign hangs: the foot of the arch
        S['gateway']=c.px((x0+gx,y0+gy,top+1.175))
        for i in range(9):
            t=(i-.6)/8; a=a0+(a1-a0)*t; z=top*t+1.95; q_=r-.55; X,Y=q_*math.cos(R(a)),q_*math.sin(R(a)); name=f'lamp{i+1}'
            S[name]=c.px((x0+X,y0+Y-.05,z)); lit=opened and i==4   # one lamp: its light is what's cut out
            def globe():
                with at(X,Y-.05,z): lathe(0,0,-.36,[(.01,0),(.24,.08),(.36,.36),(.24,.62),(.1,.68)],'#FFD36A' if lit else '#8C8078',12,em=.75 if lit else 0,smooth=False)
            if i or opened:
                with at(X,Y,z,a-90): tube([(0,.55,.55),(0,.0,.62),(0,-.05,.4)],.035,'#3B2A20',lw=.6); cyl(0,-.05,.3,.12,.12,'#3B2A20',n=10,lw=.6)
                seen(c,boxes,name,globe)
        if not opened:   # the bare place, boxed as the lamp a nine-letter chapter hangs on it
            dx,dy=(S['lamp1'][k]-S['lamp2'][k] for k in(0,1)); l,t,rt,bt=boxes['lamp2']; boxes['lamp1']=[l+dx,t+dy,rt+dx,bt+dy]
        if not P:
            for a,z in((150,1.8),(163,3.6)):
                with at((r-.05)*math.cos(R(a)),(r-.05)*math.sin(R(a)),0,a-90): window(0,-.02,z,.7,1.3,'#FFC24D',DARK)
    x,y=c.G(395,1075) if P else c.G(960,790); round_rug(x,y,2.6 if P else 2.9,'#1F6E78','#2A8C96',GOLD)
    # the signs end above the next step's bar at 360x640 and 1280x720: up from 1255 and from 790/800
    if P: framed(c,boxes,'lessons',200,1085,18,1.3,desk); framed(c,boxes,'instant',600,1085,0,1.3,signal); S.update(lessons=(200,1085),instant=(600,1085))
    else: framed(c,boxes,'lessons',430,770,22,1.2,desk); framed(c,boxes,'instant',1500,770,0,1.3,signal); S.update(lessons=(430,770),instant=(1500,770))
    S['_boxes']=boxes; boards('#A9704A'); return c,SUN,S
def ground_open(): return ground(True)

# ---- the lamp room
def lectern():
    FLAT(0,0,0,[(.5,0),(.5,.12),(.16,.24),(.13,.95),(.2,1.05)],WOOD,n=8)
    with at(0,0,1.12,0,1,24): box(0,0,0,1.35,.95,.1,WOOD); box(0,-.5,.0,1.35,.08,.17,DARK); book(0,0,.1,1.15,.75,TEAL)
    add([(.12,-.52,1.0),(.24,-.52,1.0),(.24,-.56,.55),(.18,-.56,.62),(.12,-.56,.55)],[(0,4,3,2,1)],RED,.7)
def sending():
    table(2.2,1.0,.85)
    with at(.1,-.05,.97): key(1.75)
    paper(-.8,.1,.97,.45,.55,-8,4); stool(0,-1.05,.5,.34,RED)
DOOR=arch(0,.02,1.5,2.73,.1)
def radio(opened):
    """the Radio Room's door: shut under its padlock, or open on the light inside, its leaf out of sight behind the right jamb"""
    plate(0,-.02,0,arch(0,0,2.0,3.1,.1),[DOOR] if opened else [],.22,'#94897E')
    if opened: plate(0,.34,0,rect(0,0,2.6,3.1),[],.04,'#FFE08A',0,em=.02); return   # hardly any light of its own (em): more would glow over the wall, which no cut-out can hold
    plate(0,-.12,0,arch(0,0,1.5,2.75,.1),[],.12,'#8A5530'); [box(x,-.19,.02,.035,.03,2.4,DARK,0) for x in(-.4,0,.4)]
    for z in(.55,1.75): box(0,-.2,z,1.42,.06,.15,'#3B2A20',.7)
    box(.42,-.27,1.05,.4,.14,.36,GOLD); tube(curve(lambda t:(.42+.13*math.cos(math.pi*t),-.27,1.4+.2*math.sin(math.pi*t)),8),.035,'#8E8274',lw=.8); disc(.42,-.36,1.23,.05,.03,'#3B2A20',0)
def spark(lit):
    """the sign over that door: a gold bolt on teal, or pale on gold while the station is on the air"""
    disc(0,-.05,3.62,.42,.08,DARK,.9); plate(0,-.1,0,[(.34*math.cos(R(a)),3.62+.34*math.sin(R(a))) for a in range(0,360,12)],[],.05,GOLD if lit else TEAL,.7,em=.02 if lit else 0)
    plate(0,-.16,3.42,[(-.12,.1),(.08,.62),(.05,.36),(.2,.36),(-.02,-.14),(.02,.18),(-.12,.18)],[],.06,'#FFF8DC' if lit else GOLD,.8,em=.02 if lit else 0)
def great_lamp(c,boxes,full):
    """lit, or at full strength: paler glass, with the same light around it, as lit.py adds the rest"""
    FLAT(0,0,0,[(.95,0),(.95,.2),(.55,.3),(.5,1.0),(.8,1.1),(.8,1.25)],'#7A4A28',n=8); seen(c,boxes,'light',lambda:FLAT(0,0,1.25,[(.6,0),(.74,.4),(.74,1.1),(.6,1.5)],'#FFFBE6' if full else '#FFE08A',n=8,em=1.3))
    [FLAT(0,0,1.25+z,[(a,0),(a+.08,.05),(a,.1)],GOLD,n=8,lw=.8) for z,a in((0,.62),(.33,.73),(.68,.76),(1.03,.74),(1.4,.62))]; FLAT(0,0,2.75,[(.72,0),(.78,.1),(.3,.45),(.12,.6),(.1,.85)],TEAL,n=8)
    [beam((.72*math.cos(R(a)),.72*math.sin(R(a)),1.3),(.72*math.cos(R(a)),.72*math.sin(R(a)),2.75),.05,GOLD,lw=.6) for a in range(0,360,45)]

def wall(w,h,holes,st):
    """one wall of the tower's bay: its stone with the openings, the beam, the dark above and the skirting"""
    plate(0,.15,0,rect(0,0,w,h),holes,.3,st,inside=tint(st,.8)); box(0,.15,h,w+.1,.5,.22,DARK); plate(0,.1,h+.2,rect(0,0,w+.2,9),[],.1,'#5A4A44',0); box(0,-.05,0,w,.14,.16,tint(st,.8),.8)

def lamp(opened=False):
    """the lamp room at the top of the tower: windows over the sea by day, the great lamp, three stations"""
    B,L,base=(4.4,12,700) if P else (7.4,17,465); c=Cam(p=30,ortho=9.2 if P else 20); W=bay(c,base,B,L); h=5.6 if P else 5.0; st='#BDB0A0'; S={}; boxes={}
    for i,(w,t) in enumerate(W):
        with t:
            if i==0: X=[0] if P else [-1.85,1.85]
            else: X=[-4.45 if i==2 else -3.9,-1.2,1.5,4.2] if P else [-6.3,-3.2,-.1,3.0,6.1]
            dr=None if i!=2 else (-4.45 if P else -3.2)
            ww=2.0 if i else (2.9 if P else 2.5); hs=[arch(x,1.25,ww,3.0,.1) for x in X if x!=dr]+([arch(dr,.01,1.54,2.76,.1)] if opened and dr else [])
            wall(w,h,hs,st)
            for x in X:
                if x!=dr: pane(x,1.25,ww,3.0,'#7A4A28',pt=.1); continue
                with at(x,0,0): seen(c,boxes,'radio',lambda:radio(opened)); seen(c,boxes,'spark',lambda:spark(opened))
                S.update({n:c.px(t.f(np.array([[x,0,z]]))[0]) for n,z in(('radio',.3),('doorway',1.19),('spark',3.62))})   # its sign hangs over the door's foot
            marks(w,h,tint(st,.87),16 if i else 5,i+3,-.02,lambda x_,z_,X=X,ww=ww:z_<.35 or any(abs(x_-x)<ww/2+.55 for x in X) and z_<4.7)
    k=1.0 if P else 1.15; x,y=c.G(390,735) if P else c.G(960,540)
    with at(x,y,0,0,k): great_lamp(c,boxes,opened)
    S['light']=c.px((x,y,2.0*k))
    # on a phone the approved picture has the sending desk at 1338, under the next step's bar at 360x640. It stands higher
    # and further right here, where the Codebook's sign, as wide as half the screen, is beside it and not on it
    if P: spots=dict(codebook=(175,905,14,1.45,lectern),sending=(572,1085,-14,1.45,sending)); rug_=(560,1055,2.5)
    else: spots=dict(codebook=(500,740,18,1.35,lectern),sending=(985,768,-12,1.35,sending)); rug_=(975,775,3.0)
    for n,(px,py,rz,sk,g) in spots.items(): S[n]=(px,py); framed(c,boxes,n,px,py if P or n!='sending' else 778,rz,sk,g)   # the desk stands 10 lower than its sign's point, clear of the great lamp
    x,y=c.G(*rug_[:2]); round_rug(x,y,rug_[2],'#1F6E78','#2A8C96',GOLD)
    S['_boxes']=boxes; boards('#A9704A'); return c,SUN,S
def lamp_open(): return lamp(True)

if __name__=='__main__':
    os.makedirs('out',exist_ok=True); k,s=sys.argv[1:3]; c,sv,S=globals()[k](); json.dump(S,open(f'out/{k}-{s}.json','w')); c.shoot(f'out/{k}-{s}.exr',sv,float(sys.argv[3]) if len(sys.argv)>3 else 2)
