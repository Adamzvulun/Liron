"""The Arena from inside and the Notice Board's wall: yards.py <stands|notices> <w|p> [supersample]."""
import sys,os
if __name__=='__main__': os.environ['SIZE']='1920x1080' if sys.argv[2]=='w' else '780x1688'
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from rooms import *
from scene import slab
PLUM='#7A5A9C'; GUILDS=(RED,TEAL,GOLD,PLUM)

# ---- the Arena
def step(r0,r1,z0,z1,c,a0=-24,a1=204,n=96,lw=.8,id=None):
    """a curved step seen from the sand: its face at r0, its top from r0 to r1"""
    A=[R(a0+(a1-a0)*i/n) for i in range(n+1)]; v=[(r*math.cos(a),r*math.sin(a),z) for a in A for r,z in((r0,z0),(r0,z1),(r1,z1))]
    f=[q_ for i in range(n) for q_ in((3*i,3*i+1,3*i+4,3*i+3),(3*i+1,3*i+2,3*i+5,3*i+4))]; add(v,f,c,lw,id=id)
def round_at(r,a,z=0): return at(r*math.cos(R(a)),r*math.sin(R(a)),z,a-90)   # facing the middle
def way_in(st):
    """the gate the challengers come through: the Caravanserai's striped arch, in the Arena's stone"""
    pw,ph,gw,gh=3.5,3.5,2.0,2.75
    box(0,1.3,0,pw,2.6,ph,tint(st,1.04)); plate(0,-.06,0,rect(0,0,pw,ph),[],.12,tint(st,1.06)); plate(0,-.16,0,arch(0,0,gw,gh),[],.1,'#8A5530')
    for i in range(-3,4): box(i*gw/8,-.23,.04,.04,.02,gh*(.7 if i else .95),DARK,0)
    for z in(.25,.6): box(0,-.24,gh*z,gw*.95,.04,.14,'#4A3326',.6)
    for s in(-1,1): ball(s*.17,-.3,gh*.42,.09,GOLD,lw=.7)
    out=arch(0,0,gw+.5,gh+.25)[::-1]; inn=arch(0,0,gw,gh)[::-1]
    for i in range(1,len(out)-2,2): a,b,c,d=out[i],out[i+2],inn[i+2],inn[i]; add([(p[0],-.25,p[1]) for p in(a,d,c,b)],[(0,1,2,3)],RED if (i//2)%2 else '#F7E2B4',.6)
    for s in(-1,1): [box(s*(gw/2+.125),-.24,(gh-gw/2)*k/5,.25,.06,(gh-gw/2)/5,RED if k%2 else '#F7E2B4',.6) for k in range(5)]
    box(0,1.25,ph,pw+.3,2.9,.2,tint(st,1.08)); battlements(pw,ph+.2,tint(st,1.04))
def flag(cc,h=1.45):
    tube([(0,0,0),(0,0,h)],.06,DARK,lw=.8); ball(0,0,h+.05,.1,GOLD,lw=.6); add([(.05,0,h-.02),(.05,0,h-.75),(1.1,0,h-.4)],[(0,1,2),(2,1,0)],cc,.9)
def cloth(cc,w=1.0,h=1.7):
    """a guild's cloth hung on the wall round the sand"""
    box(0,-.1,h,w+.3,.09,.09,DARK,.6); plate(0,-.1,0,[(-w/2,.28),(0,0),(w/2,.28),(w/2,h),(-w/2,h)],[],.05,cc,.9); plate(0,-.14,0,[(-.2,h*.56),(0,h*.4),(.2,h*.56),(0,h*.72)],[],.03,CREAM,.5)
def score_slate():
    """the slate a finished challenge is chalked on: a side each, and nothing over either"""
    for s in(-1,1): beam((s*1.0,.1,0),(s*.72,.3,2.5),.13,DARK)
    beam((0,1.15,0),(0,.4,2.3),.12,DARK); box(0,-.1,.72,2.3,.26,.1,WOOD)
    with at(0,.05,.82,0,1,-8):
        plate(0,0,0,rect(0,0,2.5,1.6),[],.12,WOOD); plate(0,-.07,0,rect(0,.13,2.22,1.34),[],.03,'#2F4A44',.8)
        for k in range(6): box(0,-.1,.2+.21*k,.04,.02,.12,CREAM,0)
        for s in(-1,1): [box(s*.55+.13*(i-1.5),-.1,.5,.045,.02,.5+.06*(i%2),CREAM,0) for i in range(4)]
    box(-.5,-.14,.81,.22,.07,.06,CREAM,.5)
def mark(cc):
    """where a player stands"""
    for r,z,k in((1.25,.05,CREAM),(1.1,.07,cc)): cyl(0,0,0,r,z,k,n=48,lw=.7)
    add([(-.55,0,.08),(0,-.55,.08),(.55,0,.08),(0,.55,.08)],[(0,1,2,3)],CREAM,.7)
def brazier():
    for a in(90,210,330): beam((.5*math.cos(R(a)),.5*math.sin(R(a)),0),(.14*math.cos(R(a)),.14*math.sin(R(a)),1.35),.09,'#3B2A20')
    FLAT(0,0,1.2,[(.16,0),(.55,.3),(.62,.45),(.5,.45),(.42,.3)],'#4A3A34',n=10)
    for x,y,h,cc in((0,.05,1.0,'#F0932E'),(-.2,-.05,.65,'#F0932E'),(.22,-.05,.72,'#F0932E'),(.02,-.16,.55,'#FFD36A')): FLAT(x,y,1.5,[(.1,0),(.2,.2*h),(.12,.6*h),(.01,h)],cc,n=6,em=.01,lw=.7)
def stands():
    """the Arena from inside: raked sand, stone seats round the far side, flags on the rim, the city's roofs behind"""
    st=warm['arena']
    c=Cam(p=30,ortho=12 if P else 26); r=7.5 if P else 11.5; cx,cy=(390,1240) if P else (960,1110); x0,y0=c.G(cx,cy)
    wall,n,d,rise,rim=(1.75,6,.9,.45,2.3) if P else (1.75,4,.9,.45,2.2)
    ways=(90,) if P else (52,); aisles=(68,112) if P else (26,78,104,130,156)
    with at(x0,y0):
        
        for i,k in enumerate((.86,.68,.5,.32)): cyl(0,0,.008*i,r*k+.04,.004,'#CFA468',n=120,lw=0); cyl(0,0,.008*i,r*k,.008,'#EACB94',n=120,lw=0)   # the rake's rings
        step(r,r+.55,0,wall,tint(st,.96)); step(r-.06,r+.6,wall,wall+.16,tint(st,1.07))
        z=wall-.1; q_=r+.55
        for i in range(n):
            step(q_,q_+d,z,z+rise,tint(st,(1.0,.965)[i%2]),lw=.9)
            for a in aisles:
                with round_at(q_,a,z): box(0,.0,0,1.15,.5,rise*.5,tint(st,.88),.7); box(0,d*.5+.1,0,1.15,d-.2,rise+.02,tint(st,.88),.7)
            q_+=d; z+=rise
        step(q_,q_+1.0,z,z+.1,tint(st,.93)); R1=q_+1.0; m=round(R1*math.pi/1.75)
        step(R1,R1+.7,z,z+rim,st,lw=1); step(R1-.12,R1+.8,z+rim,z+rim+.22,tint(st,1.07))
        for i in range(-3,m+4):
            a=180*(i+.5)/m
            with round_at(R1,a,z): plate(0,-.04,0,arch(0,0,1.2,rim*.8),[],.06,tint(st,.86),.7); plate(0,-.09,0,arch(0,0,.92,rim*.72),[],.06,tint(st,.56),.7)
        for i,a in enumerate(range(15,170,10) if P else range(12,176,14)):
            with at((R1+.35)*math.cos(R(a)),(R1+.35)*math.sin(R(a)),z+rim+.2): flag(GUILDS[i%4])
        for a in ways:
            with round_at(r-.1,a): way_in(st)
        for i,a in enumerate((52,68,112,128) if P else (12,25,38,66,80,94,108,122,136,150,163)):
            with round_at(r-.02,a,.02): cloth(GUILDS[i%4])
    # the city goes on behind the rim
    top=lambda X,Y:math.hypot(X-x0,Y-y0)<R1+3.4 or Y<y0+3
    for a in range(-16,17):
        for b in range(-16,17):
            X=(a-b)*3.1; Y=(a+b)*3.1+1; px,py=c.px((X,Y,0))
            if top(X,Y) or not(-150<px<toon.W+150 and py>-200): continue
            if q.random()<.14:
                with at(X,Y): cypress(q.uniform(2.6,3.4))
            else:
                with at(X,Y,0,q.choice((45,-45)),q.uniform(.86,1)): cottage(warm,q.choice((RED,'#D0703A',TEAL,PLUM)),q.uniform(2.7,3.2),3,q.uniform(1.9,3),q.uniform(1.4,1.8),q.random()<.25)
    for px,py,cc in(((190,1300,TEAL),(590,1300,RED)) if P else ((660,960,TEAL),(1330,960,RED))):
        with c.at(px,py): mark(cc)
    for px,py in(((112,1190),(668,1190)) if P else ((432,868),(1205,782))):
        with c.at(px,py): brazier()
    with c.at(*((560,1560,-14,.95) if P else (1610,1015,-20,1.0))): score_slate()
    quad(-70,70,-70,90,-.01,'#EACB94'); return c,SUN,{}

# ---- the Notice Board
def note(x,z,w,h,rz,pin,seed=1):
    k=random.Random(seed)
    with at(x,-.12,z,0,1,0,rz):
        box(0,0,-h,w,.03,h,CREAM if seed%3 else '#F3DFB2',.8); n=int((h-.3)/.15)
        for i in range(n): L=w*(.74 if i<n-1 else .42)*k.uniform(.86,1); box(-w*.37+L/2,-.03,-.34-.15*i,L,.015,.04,'#8A6A4A',0)
        ball(0,-.05,-.1,.065,pin,lw=.6)
def big_board(w,z0,h,notes):
    """the square's own board, close by: the same posts, red roof and pinned papers"""
    for s in(-1,1): box(s*(w/2+.12),0,0,.34,.34,z0+h+.1,DARK); box(s*(w/2+.12),0,0,.56,.56,.3,'#BDB0A0')
    n=round(h/.62)
    for i in range(n): box(0,.02,z0+h*i/n,w,.12,h/n,tint('#B97B48',(1,.95,1.04)[i%3]),.6)
    for z in(z0-.12,z0+h-.12): box(0,-.02,z,w+.1,.24,.22,WOOD)
    for i,a in enumerate(notes): note(*a,GUILDS[i%3],i+1)
    e=z0+h+.02; L=w/2+.65
    for s in(1,-1): roof((-L*s,-.95*s,e),(L*s,-.95*s,e),((L-.12)*s,0,e+.95),(-(L-.12)*s,0,e+.95),RED,3,.62,thick=.12)
    tube([(-L,0,e+1.0),(L,0,e+1.0)],.14,tint(RED,.86)); [beam((s*(w/2+.12),-.1,e-.75),(s*(w/2+.12),-.8,e-.05),.14,DARK) for s in(-1,1)]
    for s in(-1,1): x=s*(w/2+.12); beam((x,-.1,e-1.25),(x,-.62,e-1.25),.08,'#3B2A20'); lantern(x,-.6,e-1.9,1.1)
def front(w,h1,h2,seed,skip=lambda x,z:False,posts=2.2):
    """a guildhall's wall as the houses on the square have it: stone below, plaster and beams above"""
    s,pl,wd=warm['stone'],warm['plaster'],warm['beam']
    box(0,.25,0,w,.5,h1,s); marks(w,h1,tint(s,.87),int(w*1.3),seed,0,skip); box(0,.2,h1,w+.02,.7,.26,wd); box(0,.2,h1+.26,w,.6,h2,pl); n=max(1,round(w/posts))
    for i in range(n+1): box(-w/2+w*i/n,-.12,h1+.26,.24,.1,h2,wd)
    box(0,-.11,h1+4.6,w,.1,.2,wd)
def notices():
    """the guildhall's front, where the Notice Board stands. The papers keep to its edges: the app's own board hangs over its middle"""
    if P: c=Cam(p=30,ortho=7.6); base,B,L=1210,7.0,5; bw,z0,h=5.7,1.15,5.0
    else: c=Cam(p=30,ortho=13); base,B,L=850,9.7,6; bw,z0,h=8.6,1.0,3.9
    W=bay(c,base,B,L); y=c.G(0,base)[1]; h1,h2=2.5,13; wd=warm['beam']
    with W[0][1]:
        front(B,h1,h2,3)
        if P: window(0,-.12,8.3,.8,1.3,warm['glass'],wd,TEAL,arched=False,fl=('#E2553F','#F7D05A')); [window(x,-.12,8.3,.8,1.3,warm['glass'],wd) for x in(-2.33,2.33)]
    with W[1][1]:
        front(L,h1,h2,5,lambda x,z:abs(x-L/2+1)<1.1); X=L/2-1; door(X,-.1,0,1.25,2.05,warm['door'],tint(warm['stone'],.75)); box(X,-.6,0,1.8,.9,.16,tint(warm['stone'],.9))
    with W[2][1]:
        front(L,h1,h2,7,lambda x,z:abs(x+L/2-1)<1.1); window(1-L/2,-.06,.95,.85,1.1,warm['glass'],wd,fl=('#E2553F','#F7D05A'))
    if P: notes=[(-2.2,5.05,.8,1.0,-4),(-1.1,4.95,.95,.8,3),(0,5.05,.85,1.05,-2),(1.1,4.95,.9,.8,5),(2.2,5.05,.8,1.0,-3),(-2.15,3.75,.95,.8,4),(-1.05,3.85,.8,1.05,-3),(.05,3.7,.95,.8,2),(1.15,3.85,.8,1.0,-5),(2.2,3.7,.85,.85,3),(-2.2,2.6,.8,1.05,-2),(-1.1,2.5,.9,.8,5),(0,2.6,.8,1.0,-4),(1.1,2.5,.95,.8,2),(2.2,2.55,.8,1.05,4)]
    else: notes=[(-3.75,4.0,.8,1.1,-4),(-2.75,3.9,.9,.85,5),(-3.7,2.55,.9,.85,3),(-2.75,2.65,.8,1.15,-3),(2.75,4.0,.8,1.1,3),(3.75,3.9,.85,.85,-5),(2.75,2.55,.9,.85,-3),(3.75,2.65,.8,1.15,4),(-1.4,3.95,.95,.85,2),(0,4.0,.85,1.15,-2),(1.4,3.9,.95,.85,4),(-1.35,2.6,.85,1.1,-4),(.05,2.5,.95,.85,3),(1.4,2.6,.85,1.1,-2)]
    with at(0,y-1.0): big_board(bw,z0,h,notes)
    path(c,[(390,1262),(395,1360),(380,1500),(390,1760)] if P else [(960,905),(970,960),(955,1030),(960,1160)],.8)
    G=c.G
    if P: barrel(*G(690,1400),1); barrel(*G(748,1470),.85); planter(*G(90,1400),.5)
    else: barrel(*G(1660,985),1); barrel(*G(1775,1030),.88); planter(*G(300,985),.5); planter(*G(1480,925),.42,s=4)
    for i in range(70 if P else 90):
        px,py=q.uniform(0,toon.W),q.uniform(base+40,toon.H)
        X,Y=G(px,py)
        for k in range(q.choice((2,3,4))):
            if inside(X+.74*k,Y+.4*(k%2),B,y,-1.4) and abs(c.px((X+.74*k,Y,0))[0]-toon.W/2)>(140 if P else 190): slab(X+.74*k,Y+.4*(k%2),.36,.3,'#D9B27A',i*9+k)
    quad(-60,60,-60,60,-.02,'#E2BF88'); return c,SUN,{}

if __name__=='__main__':
    os.makedirs('out',exist_ok=True); k,s=sys.argv[1:3]; c,sv,S=globals()[k](); toon.FE[:]=[min(e,.01) for e in toon.FE]   # flat light, no glow round it
    json.dump(S,open(f'out/{k}-{s}.json','w')); c.shoot(f'out/{k}-{s}.exr',sv,float(sys.argv[3]) if len(sys.argv)>3 else 2)
