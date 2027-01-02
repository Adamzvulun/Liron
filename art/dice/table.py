"""Abu Sami's table, seen from the player's side (#1964; the look is docs/design/economy-v0, sample B).
table.py <state> <left die> <right die> <out.exr>, at the size in SIZE: draw.py runs it. Two zeros are no dice.
table.py floor <width in the model's units> 0 <out.exr> is the small one for the common room."""
import json, math, sys
from pathlib import Path
KIT=Path(__file__).resolve().parents[1]; sys.path[:0]=[str(KIT),str(KIT/'people')]
from close_ups import *          # the rooms' and the table's things, the camera, and the people
import close_ups, toon

# a person's colors are names in the model; Abu Sami has some of his own
_paint=paint
body.place=lambda n:n if isinstance(n,tuple) else _paint(n)
def cap(c):
    """a flat cap, as one of the approved ten wears (docs/design/redrawn-v0/A3-people.jpg)"""
    body.loft([(.5,.28,.27,0,.02),(.62,.33,.31,0,.02),(.74,.22,.22,.04,.04)],c); body.wedge([(-.2,-.24,.54),(.2,-.24,.54),(0,-.44,.535),(0,-.24,.6)],tint(c,.8))
close_ups.head_wrap=cap

PEARL,PIP='#FFF6E2','#2A1810'          # the top of a die: the lightest thing on the table
SIDE,SIDE_PIP='#D6BF98','#8C6A4A'      # its sides: in the shade, their pips pale, so that only the top reads as the number
PIPS={1:[(0,0)],2:[(-1,-1),(1,1)],3:[(-1,-1),(0,0),(1,1)],4:[(-1,-1),(1,1),(-1,1),(1,-1)],5:[(-1,-1),(1,1),(-1,1),(1,-1),(0,0)],6:[(-1,-1),(1,1),(-1,1),(1,-1),(-1,0),(1,0)]}
def right_of(top,front):
    """a true die: opposite faces make 7, and 1, 2, 3 run counterclockwise"""
    (i,s),(j,t)=((n,1) if n<4 else (7-n,-1) for n in(top,front)); k=6-i-j; return k if s*t*(1 if (i,j) in((1,2),(2,3),(3,1)) else -1)>0 else 7-k
def quiet_front(top,rz):
    """the way round that shows the fewest pips on the two sides we see"""
    seen=lambda f:right_of(top,f) if rz<0 else 7-right_of(top,f); return min((f for f in range(1,7) if f not in(top,7-top)),key=lambda f:(f+seen(f),f))
def die(x,y,z,s,top,rz,flat_=.47):
    front=quiet_front(top,rz); side=right_of(top,front); r=s*.095; g=s*.26
    with at(x,y,z,rz):
        body.loft([(0,s*.47,s*.47),(s*.05,s*.5,s*.5),(s*.95,s*.5,s*.5),(s*.995,s*flat_,s*flat_)],SIDE,ch=.05); box(0,0,s*.99,s*.94,s*.94,s*.01,PEARL,.6)
        for a,b in PIPS[top]: cyl(a*g,b*g,s-.002,r*1.1,.006,PIP,n=16,lw=0)
        for a,b in PIPS[front]: cyl(a*g,-s*.5+.004,s*.5+b*g,r*.9,.008,SIDE_PIP,n=12,lw=0,rot=(90,0,0))
        for sx in(-1,1):
            for a,b in PIPS[side if sx>0 else 7-side]: cyl(sx*(s*.5-.004),a*g,s*.5+b*g,r*.9,.008,SIDE_PIP,n=12,lw=0,rot=(0,90*sx,0))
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
    for i in range(n): a,b=x+s.uniform(-.015,.015),y+s.uniform(-.015,.015); cyl(a,b,z+.055*i,r,.05,GOLD,n=22,lw=.6)
    cyl(a,b,z+.055*n-.006,r*.72,.006,'#F7C860',n=20,lw=.4); box(a,b,z+.055*n,r*.16,r*.75,.005,'#3B2A20',0)
def tray(x,y,z,r):
    """a round tray of woven straw to throw in, as villages here make them: rings of color, no wheel and no wedges"""
    straw='#D9AE62'; lathe(x,y,z,[(r*.9,0),(r*1.02,.1),(r*1.06,.2),(r*1.0,.21),(r*.95,.1)],straw,48,lw=.9)
    for i,(k,c) in enumerate(((.95,straw),(.88,'#A8382E'),(.82,straw),(.70,TEAL),(.65,straw),(.34,'#A8382E'),(.29,straw),(.12,'#7A5A9C'),(.08,straw))): cyl(x,y,z+.102+.004*i,r*k,.004,c if c!=straw else tint(straw,1.04-.02*(i%2)),n=48,lw=.5)
def tea(x,y,z,k=1):
    with at(x,y,z,0,k): cyl(0,0,0,.17,.025,'#F3E6CE',n=20,lw=.7); lathe(0,0,.025,[(.07,0),(.09,.03),(.065,.1),(.1,.24)],'#B5562A',14,lw=.7); lathe(0,0,.265,[(.1,0),(.1,.04)],'#F3D9B0',14,lw=.4)
def sami(state):
    arms={'cup':('table','cup'),'closed':('cup','lap')}.get(state,('open','table'))
    person(coat='#7C3B2A',skin='tan',hair='#D9D3C8',do='crop',beard='full',hat=('cap','#5F7A3C'),arms=arms,w=1.12,trim='#EADBB8',scarf='#EADBB8',face='calm' if state=='calm' else 'cheerful',turn=6 if P else 12,holds=1 if state=='closed' else None)

def scene(state,left,right):
    """state: cup (he has thrown), lifted, calm (lifted, and you lost), closed (he has his coffee), today (he has gone home)"""
    S={}; say=lambda p:[round(v) for v in p]
    if P: c=Cam(p=30,ortho=4.3); base=372; B,L,h=5.4,6,6; cx,cy=390,560; tw,td=3.3,1.75
    else: c=Cam(p=30,ortho=9.3); base=560; B,L,h=7.6,8,6; cx,cy=640,800; tw,td=4.1,1.9
    late=state=='today'; wall='#D9AA6C'
    W_=bay(c,base,B,L); th=.72; T=th+.12
    with W_[0][1]:
        plaster(B,h,wall); joint(B,h)
        for x in (-1.35,1.35) if P else (-2.35,2.5):
            plate(x,-.04,1.5,arch(0,-.12,1.3,2.2,.3),[],.14,DARK); plate(x,-.1,1.5,arch(0,0,1.04,1.92,.3),[],.1,'#FFC24D' if not late else '#5B3A33',em=.5 if not late else 0,lw=.7)
            for k in (0,1):
                for t in(-1,1): beam((x-.5,-.18,2.1+k*.45-.35*t),(x+.5,-.18,2.1+k*.45+.35*t),.05,DARK,.03,lw=0)
            box(x,-.2,1.32,1.5,.4,.12,DARK,.8)
        sx=0 if P else .15; box(sx,-.2,1.75 if P else 1.95,1.0 if P else 1.9,.4,.09,DARK)   # the coffee corner's shelf
        for i in range(2 if P else 4): jug(sx+(-.25+.5*i if P else -.66+.44*i),-.2,1.84 if P else 2.04,(TEAL,'#C2703F',GOLD,RED)[i],.9)
        for x in ((0,) if P else (-1.05,1.35)): lamp_on_rope(x,2.75 if P else 2.9,.85)
    for i in(1,2):
        with W_[i][1], at(0,0,.004): plaster(L,h,wall)
    X,Y=c.G(cx,cy)
    with at(X,Y):
        table(tw,td,th,leg=.2); n=9 if P else 11
        for i in range(n): plate((i-(n-1)/2)*(tw-.3)/n,-td/2-.012,T-.06,[(-.07,0),(0,-.045),(.07,0),(0,.045)],[],.012,GOLD,0)
        # the board the gold-only line stands on: its words are the app's
        pw,ph=(3.0,.62) if P else (3.1,.56); y0=-td/2-.1; plate(0,y0,T-.24-ph,rect(0,0,pw,ph),[],.08,'#94602F'); plate(0,y0-.05,T-.24-ph+.045,rect(0,0,pw-.09,ph-.09),[],.03,'#2A170D',.7)
        S['sign']=say((*c.px((X-pw/2,Y+y0-.06,T-.24)),*c.px((X+pw/2,Y+y0-.06,T-.24-ph))))
        tx,ty=0,-.12; tray(tx,ty,T,.74); S['tray']=say(c.px((X+tx,Y+ty,T+.1)))
        S['dice']=[]
        if state=='cup': dice_cup(tx+.1,ty+.16,T+.12,.95)
        if state in('lifted','calm'):
            for top,dx,dy,rz in((left,-.3,-.12,20),(right,.22,-.02,-22)):
                first=toon._id[0]
                if top: die(tx+dx,ty+dy,T+.12,.38,top,rz)
                S['dice'].append([first,toon._id[0]])
            dice_cup(tx+1.05,ty+.05,T,.85,True)
        if state=='closed': dice_cup(tx,ty+.05,T+.12,.8); die(tx-.13,ty+.05,T+.65,.2,6,10); die(tx+.1,ty+.05,T+.65,.2,1,-14)
        if late: dice_cup(tx+.05,ty+.05,T+.12,.8,True); die(tx-.45,ty-.1,T+.12,.2,1,15)
        far=td/2+.16
        with at(0,far+.3): bench(1.5)
        if not late:
            with at(0,far): sami(state)
        s=1.2 if P else 1.62
        with at(-s,.35,T): dallah(0,0,0,.95)
        tea(s-.05,.2,T,1.3); tea(-s+.35,-.52,T,1.3)
        if late: candle(s-.4,-.4,T,.2)
        else: coins(s-.1,-.5,T,3,.13,3); coins(s-.42,-.6,T,1,.13,4)
        if not P:
            for x,y,cc in((-2.1,-1.25,TEAL),(1.7,-1.35,RED)):
                with at(x,-td/2+y): cushion(0,0,.62,cc)
    if not P: x,y=c.G(640,990); round_rug(x,y,2.9,'#A8382E','#C8453A',GOLD)
    boards('#A56B3E'); return c,S

def floor(units):
    """the same tray, cup and dice, small, for the common room's floor: where the way to the table is"""
    c=Cam(p=30,ortho=units); X,Y=c.G(toon.W/2,toon.H*.55)
    with at(X,Y): tray(0,0,0,.74); dice_cup(.12,.2,.12,.8); die(-.34,-.2,.12,.24,5,20); die(.02,-.36,.12,.24,3,-22)
    return c,{}

if __name__=='__main__':
    state,left,right,out=sys.argv[1:5]; c,S=floor(float(left)) if state=='floor' else scene(state,int(left),int(right)); c.shoot(out,SUN)
    # the scripts this picture is drawn from: draw.py notes their hash, and a test compares it
    S['scripts']=sorted(Path(m.__file__).resolve().relative_to(KIT).as_posix() for m in list(sys.modules.values()) if getattr(m,'__file__',None) and KIT in Path(m.__file__).resolve().parents)
    Path(out).with_suffix('.json').write_text(json.dumps(S))
