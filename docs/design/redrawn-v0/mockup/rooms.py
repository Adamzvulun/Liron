"""The other places in look A: rooms.py <room> <w|p> [supersample]. w is a computer, p a phone; both are laid out, never cropped."""
import sys,os
if __name__=='__main__': os.environ['SIZE']='1920x1080' if sys.argv[2]=='w' else '780x1688'
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from scene import *
import toon
P=toon.W<1000; SUN=(-.30,-.52,.80); q=random.Random(4)
WOOD,DARK,PALE,GOLD,TEAL,RED,CREAM='#A86E3C','#6E4326','#C98A4C','#F0B13C','#2A8C96','#C8453A','#FBEFD2'
FLAT=lambda *a,**k:lathe(*a,smooth=False,**k)
# ---- floors and walls
def quad(x0,x1,y0,y1,z,c,lw=-1,id=None): add([(x0,y0,z),(x1,y0,z),(x1,y1,z),(x0,y1,z)],[(0,1,2,3)],c,lw,id=id)
def inside(x,y,B,y0,m=1.0): return y<y0+m-max(0,abs(x)-B/2)
def tiles(c1,c2,B=0,y0=99,s=1.5,n=26,lw=.5):
    """a floor of square flags laid on the corner grid, a few of them a shade off; it stops behind the walls of the bay"""
    quad(-60,60,-60,60,-.02,c2)
    with at(0,0,0,45):
        for a in range(-n,n):
            for b in range(-n,n):
                g=.0; k=q.choice((1,1,1,.97,1.03,.94)); X,Y=((a+.5)*s-(b+.5)*s)*.7071,((a+.5)*s+(b+.5)*s)*.7071
                if inside(X,Y,B,y0,1.4): quad(a*s+g,(a+1)*s-g,b*s+g,(b+1)*s-g,0,tint(c1,k),lw)
def boards(c,w=.62,rz=45,n=40,lw=.5):
    quad(-60,60,-60,60,-.02,tint(c,.62))
    with at(0,0,0,rz):
        for a in range(-n,n):
            y=-n*.7+q.uniform(0,3)
            while y<n*.7: L=q.uniform(2.6,4.6); quad(a*w+.012,(a+1)*w-.012,y+.012,y+L-.012,0,tint(c,q.choice((1,1,.95,1.05,.9))),lw); y+=L
def bay(c,base,B,L):
    """three walls facing you: a back one B wide at screen height `base`, and two wings L long at 45 degrees. Yields (length, transform)"""
    y=c.G(0,base)[1]; return [(B,at(0,y,0)),(L,at(-B/2-L*.3536,y-L*.3536,0,45)),(L,at(B/2+L*.3536,y-L*.3536,0,-45))]
def ledge(w,z,c,d=.5,h=.2): box(0,-d/2+.15,z,w,d,h,c)
def battlements(w,z,c):
    n=int(w/.62)
    for i in range(n): plate(-w/2+w*(i+.5)/n,0,z,[(-.2,0),(.2,0),(.2,.24),(0,.46),(-.2,.24)],[],.24,c,.8)
def arcade(w,h1,h2,o,n,skip=None,lit=(),seed=1):
    """a khan wall: open arches below, latticed windows above"""
    s0=o['sand']; pt=.3; a=w/n; X=[-w/2+a*(i+.5) for i in range(n)]
    plate(0,.25,0,rect(0,0,w,h1),[arch(x,.02,a*.66,h1*.82,pt) if i!=skip else rect(x,.02,a*.7,h1*.95) for i,x in enumerate(X)],.5,s0,inside=tint(s0,.8)); quad(-w/2,w/2,.3,1.9,h1+h2+.2+(.012 if w<9 else 0),tint(s0,.93),.8)
    for i,x in enumerate(X):
        if i==skip: continue
        quad(x-a*.5,x+a*.5,.5,1.4,.02,tint(s0,.66)); plate(x,1.3,0,rect(0,0,a,h1),[],.1,'#8A5B3C',.6)
        if i in lit: plate(x,1.2,0,arch(0,0,a*.36,h1*.62,pt),[],.1,'#FFC24D',em=.9,lw=.7)
        else: plate(x,1.2,0,arch(0,0,a*.36,h1*.62,pt),[],.1,DARK,lw=.7)
    ledge(w,h1,tint(s0,1.07)); plate(0,.25,h1+.2,rect(0,0,w,h2),[],.5,s0); m=max(1,round(n*1.0))
    for i in range(m):
        x=-w/2+w*(i+.5)/m
        if skip is not None and i==skip and w<9: continue
        plate(x,-.02,h1+.45,arch(0,-.1,.98,1.5,pt),[],.12,tint(s0,.84)); plate(x,-.07,h1+.45,arch(0,0,.74,1.28,pt),[],.1,'#FFC24D',em=.7,lw=.7)
        for k in(-1,0,1):
            for t in(-1,1): beam((x-.33,-.14,h1+.97+k*.27-.3*t),(x+.33,-.14,h1+.97+k*.27+.3*t),.05,DARK,.03,lw=0)
        box(x,-.14,h1+.2,1.15,.4,.12,DARK,.8); [box(x-.48+.16*j,-.3,h1+.3,.04,.04,.34,DARK,.4) for j in range(7)]; box(x,-.3,h1+.62,1.1,.07,.07,DARK,.7)
    ledge(w+.1,h1+.2+h2,tint(s0,1.07),.62,.22); battlements(w,h1+.42+h2,s0)
def gate(gw,gh,o,pw,ph,light='#FFDf9A'):
    """the big striped arch"""
    s0=mixc(o['sand'],'#FFFFFF',.12); pt=.3; plate(0,-.2,0,rect(0,0,pw,ph),[arch(0,.02,gw,gh,pt)],.9,s0,inside=mixc(s0,'#E08A4A',.5))
    for k,cc,e in((1.08,'#FFBE5C',.8),(.8,'#FFD27A',.9),(.52,'#FFEDB8',1.1)): plate(0,.6+.03*k,0,arch(0,0,gw*k,gh*k,pt),[],.03,cc,em=e,lw=0)
    out=arch(0,0,gw+.5,gh+.25,pt)[::-1]; inn=arch(0,0,gw,gh,pt)[::-1]
    for i in range(1,len(out)-2,2):
        a,b,c,d=out[i],out[min(i+2,len(out)-1)],inn[min(i+2,len(inn)-1)],inn[i]; add([(p[0],-.7,p[1]) for p in(a,d,c,b)],[(0,1,2,3)],o['dome'] if (i//2)%2 else '#F7E2B4',.6)
    sp=gh-gw/2*1.3
    for s in(-1,1):
        for k in range(5): box(s*(gw/2+.125),-.69,sp*k/5,.25,.06,sp/5,o['dome'] if k%2 else '#F7E2B4',.6)
        lantern(s*(pw/2-.42),-.85,gh*.6,1.3)
    ledge(pw+.3,ph,tint(s0,1.05),1.1,.24); m=int(pw/.62)|1
    for i in range(m): plate(-pw/2+pw*(i+.5)/m,-.55,ph+.24,[(-.2,0),(.2,0),(.2,.24),(0,.46),(-.2,.24)],[],.2,tint(s0,1.05),.8)
def roofs(c,B,y0):
    """the city behind the walls"""
    o=warm
    for a in range(-14,15):
        for b in range(-14,15):
            X=(a-b)*3.1; Y=(a+b)*3.1+3; px,py=c.px((X,Y,0))
            if not inside(X,Y,B,y0,5.6) and py>-330 and -200<px<toon.W+200:
                with at(X,Y,0,q.choice((45,-45)),q.uniform(.86,1)): cottage(o,q.choice(['#C8453A','#D0703A','#2A8C96','#7A5A9C']),q.uniform(2.7,3.2),3,q.uniform(1.9,2.8),1.6,q.random()<.25)
def bunting(a,b,cs,n=6,drop=.7,lamps=True):
    A,B=Vector(a),Vector(b); f=lambda t:tuple(A.lerp(B,t)-Vector((0,0,drop*4*t*(1-t)))); tube(curve(f,16),.016,'#4A3326',lw=.3)
    for i in range(n):
        x,y,z=f((i+.5)/n); cc=cs[i%len(cs)]
        with at(x,y,z-.5): FLAT(0,0,0,[(.1,0),(.19,.12),(.19,.26),(.08,.4)],cc,n=8,em=.55,lw=.8); cyl(0,0,.4,.05,.1,'#4A3326',lw=.4,n=8)
# ---- things on the floor
def table(w,d,h,c=WOOD,t=.12,leg=.14):
    for s in(-1,1):
        for r in(-1,1): box(s*(w/2-.16),r*(d/2-.14),0,leg,leg,h,tint(c,.75))
    box(0,0,h*.72,w-.3,d-.24,h*.2,tint(c,.8)); box(0,0,h,w,d,t,c)
def cushion(x,y,r,c,z=0,rz=0): lathe(x,y,z,[(r*.8,0),(r,.1),(r,.18),(r*.8,.27),(.01,.3)],c,20); lathe(x,y,z+.27,[(r*.16,0),(.01,.06)],tint(c,.75),10,lw=.5)
def book(x,y,z,w=.7,d=.5,c=RED,rz=0):
    with at(x,y,z,rz):
        box(0,0,0,w+.08,d+.08,.04,c)
        for s in(-1,1):
            add([(0,-d/2,.05),(s*w/2,-d/2,.09),(s*w/2,d/2,.09),(0,d/2,.05),(0,-d/2,.1),(s*w*.25,-d/2,.17),(s*w/2,-d/2,.12),(s*w/2,d/2,.12),(s*w*.25,d/2,.17),(0,d/2,.1)],[t if s>0 else t[::-1] for t in((4,5,8,9),(5,6,7,8),(0,1,6,5,4),(1,2,7,6))],CREAM,.8)
            for k in range(4): add([(s*w*.07,-d*.33+k*d*.18,.135),(s*w*.23,-d*.33+k*d*.18,.18),(s*w*.23,-d*.33+k*d*.18+.03,.18),(s*w*.07,-d*.33+k*d*.18+.03,.135)],[(0,1,2,3) if s>0 else (3,2,1,0)],'#8A6A4A',0)
def candle(x,y,z,h=.3): cyl(x,y,z,.13,.04,GOLD,lw=.7,n=16); cyl(x,y,z+.03,.055,h,CREAM,n=12,lw=.7); lathe(x,y,z+h+.03,[(.02,0),(.06,.07),(.01,.2)],'#FFC24D',10,em=1.6,lw=.6)
def jug(x,y,z,c,k=1): lathe(x,y,z,[(.1*k,0),(.19*k,.13*k),(.17*k,.28*k),(.07*k,.4*k),(.11*k,.48*k)],c,18,lw=.8)
def paper(x,y,z,w,d,rz=0,n=4,c=CREAM):
    with at(x,y,z,rz): box(0,0,0,w,d,.02,c,.8); [box(0,-d*.32+d*.62*i/max(1,n-1),.02,w*.7,.03,.005,'#8A6A4A',0) for i in range(n)]
def stool(x,y,h=.5,r=.32,c=RED):
    with at(x,y):
        for a in(45,135,225,315): beam((r*.8*math.cos(R(a)),r*.8*math.sin(R(a)),0),(r*.55*math.cos(R(a)),r*.55*math.sin(R(a)),h),.08,DARK)
        cyl(0,0,h,r,.1,WOOD,n=20); lathe(0,0,h+.1,[(r*.92,0),(r*.92,.07),(.01,.12)],c,20,lw=.8)
def rug(x,y,rx,ry,c1,c2,c3,rz=0,z=.02):
    """a woven rug: two borders and a row of diamonds"""
    with at(x,y,z,rz):
        for k,cc,zz in((1,c1,0),(.88,c3,.01),(.84,c1,.02),(.62,c2,.03)): X,Y=rx-(1-k)*ry,ry*k; box(0,0,zz,2*X,2*Y,.012,cc,.8)
        n=max(1,int(rx/ry*1.6))
        for i in range(n):
            X=(i-(n-1)/2)*ry*.72; add([(X-ry*.3,0,.05),(X,-ry*.4,.05),(X+ry*.3,0,.05),(X,ry*.4,.05)],[(0,1,2,3)],c3,.7); add([(X-ry*.15,0,.055),(X,-ry*.2,.055),(X+ry*.15,0,.055),(X,ry*.2,.055)],[(0,1,2,3)],c1,.5)
        for s in(-1,1): [box(s*(rx+.09),-ry+ry*2*(i+.5)/14,0,.18,.035,.01,CREAM,.35) for i in range(14)]
def round_rug(x,y,r,c1,c2,c3):
    with at(x,y): [cyl(0,0,.01+.012*i,r*k,.012,cc,n=72,lw=.8) for i,(k,cc) in enumerate(((1,c1),(.92,c3),(.88,c1),(.6,c2),(.52,c3),(.48,c2)))]; [add([(r*.74+.0,-r*.07,.0),(r*.84,0,.0),(r*.74,r*.07,.0),(r*.64,0,.0)],[(0,1,2,3)],c3,.5) if 0 else None for i in range(1)]
    for i in range(16):
        with at(x,y,.085,22.5*i): add([(r*.66,0,0),(r*.74,-r*.06,0),(r*.82,0,0),(r*.74,r*.06,0)],[(0,1,2,3)],c3,.6)
def slate():
    for s in(-1,1): beam((s*.66,.12,0),(s*.3,.3,2.15),.11,DARK)
    beam((0,1.0,0),(0,.35,1.95),.1,DARK); box(0,-.06,.62,1.5,.22,.09,WOOD)
    with at(0,.05,.7,0,1,-8):
        plate(0,0,0,rect(0,0,1.62,1.24),[],.1,WOOD); plate(0,-.06,0,rect(0,.11,1.4,1.02),[],.03,'#2F4A44',.8)
        tube([(-.38,-.1,.72),(-.36,-.1,.55),(-.15,-.1,.47),(.15,-.1,.47),(.36,-.1,.55),(.38,-.1,.72)],.045,CREAM,lw=0,n=8); plate(0,-.1,0,[(-.07,.3),(0,.23),(.07,.3),(0,.37)],[],.03,CREAM,0)
    box(-.3,-.1,.71,.2,.06,.05,CREAM,.5); box(.3,-.1,.71,.24,.09,.07,'#C2503A',.6)
def scribe():
    rug(0,-.1,1.9,1.15,'#B8503C','#2A6E78',GOLD); table(2.3,.95,.62)
    paper(-.35,-.05,.75,.95,.6,4,3); paper(.45,.12,.75,.5,.55,-14,4); candle(.92,.2,.74); FLAT(-.95,.15,.74,[(.1,0),(.13,.05),(.1,.14),(.05,.16)],'#34489A',n=8,lw=.8); beam((-.94,.15,.86),(-.72,.25,1.35),.035,CREAM,lw=.7)
    for i,cc in enumerate((RED,TEAL,GOLD)): box(-.95,-.22,.74+.1*i,.4,.3,.1,cc,.8,rz=6*i)
    cushion(-.3,-1.0,.42,RED); cushion(.7,-1.05,.38,TEAL)
def fountain(r=1.35,k=1):
    FLAT(0,0,0,[(r*1.16,0),(r*1.16,.14),(r*1.02,.14),(r*1.02,.56),(r*1.1,.56),(r*1.1,.7),(r*.9,.7),(r*.9,.4)],'#D9C3A0',n=8); cyl(0,0,.4,r*.9,.14,'#3FA3B0',n=8,smooth=False,lw=.8)
    for a in(.55,.35): lathe(0,0,.55,[(r*a,0),(r*a+.03,.0),(r*a+.03,.005)],'#A5DDE0',32,lw=0)
    FLAT(0,0,.5,[(.24,0),(.17,.2),(.14,.85),(.2,.95)],'#CDB48C',n=8); FLAT(0,0,1.42,[(.18,0),(.58,.18),(.62,.26),(.54,.26)],'#D9C3A0',n=8); cyl(0,0,1.6,.52,.05,'#3FA3B0',n=8,smooth=False,lw=.6); FLAT(0,0,1.62,[(.09,0),(.12,.1),(.05,.3)],'#CDB48C',n=8)
    for i in range(8):
        a=R(45*i+22.5); tube(curve(lambda t:((.05+.85*r*.8*t)*math.cos(a),(.05+.85*r*.8*t)*math.sin(a),1.9+.75*t-2.05*t*t),9),.035,'#EAF8F4',.022,lw=.2,n=6)
    for i in range(8):
        a=R(45*i+22.5); ra=r*1.17
        with at(ra*math.cos(R(45*i+45))*.93,ra*math.sin(R(45*i+45))*.93,.24,45*i+135): add([(-.14,-.04,.14),(0,-.04,0),(.14,-.04,.14),(0,-.04,.28)],[(0,1,2,3)],TEAL,.6)
def well():
    cyl(0,0,0,.86,.12,'#A89A88',n=28); lathe(0,0,.1,[(.74,0),(.74,.62),(.82,.62),(.82,.76),(.6,.76),(.6,.4)],'#BDB0A0',28); cyl(0,0,.5,.6,.02,'#2F7F92',n=28,lw=.6)
    for j in range(3):
        for i in range(10): a=36*i+18*(j%2)-90; 
        [box(.75*math.cos(R(a)),.75*math.sin(R(a)),.14+.2*j,.36,.04,.15,tint('#BDB0A0',.87),.45,rz=a+90) for a in (range(-170,20,46) if j%2 else range(-150,10,58))]
    for s in(-1,1): box(s*.78,0,0,.13,.13,2.0,DARK)
    for s in(-1,1): roof((-1.1*s,-.62*s,1.9),(1.1*s,-.62*s,1.9),(1.0*s,0,2.5),(-1.0*s,0,2.5),RED,3,.5,thick=.1)
    tube([(-1.05,0,2.54),(1.05,0,2.54)],.09,tint(RED,.86)); cyl(-.72,0,1.6,.1,1.44,WOOD,rot=(0,90,0),n=12); tube([(0,-.02,1.6),(0,-.02,1.18)],.025,CREAM,lw=.5); FLAT(0,-.02,.86,[(.13,0),(.17,.3),(.14,.3)],WOOD,n=10); tube([(.82,0,1.6),(.98,0,1.6),(.98,-.02,1.36)],.035,'#4A3A34',lw=.6)
def milestone(lit,k=1):
    with at(k=k): plate(0,0,0,arch(0,0,.46,.86),[],.3,'#BDB0A0'); cyl(0,0,0,.38,.08,'#A89A88',n=8,smooth=False); disc(0,-.17,.56,.12,.05,'#FFD36A' if lit else '#7C7168',.7); 
def path(c,pts,w=.72): route(c,pts,None,w)
def planter(x,y,r=.5,c='#6B9443',s=1): lathe(x,y,0,[(r*.62,0),(r*.95,r),(r*1.05,r),(r*1.05,r*1.15),(r*.9,r*1.15)],'#C2703F',20); bush(x,y,r*.95,r,c,s)
def court(c=None):
    """the Caravanserai's courtyard"""
    if P:
        c=Cam(p=30,ortho=9.2); base=640; o=warm; y=c.G(0,base)[1]; W=bay(c,base,5.6,12); h1,h2=3.0,2.6
        with W[0][1]: arcade(5.6,h1,h2,o,3,1,(0,)); gate(1.9,3.5,o,2.7,4.9)
        for i in(1,2):
            with W[i][1]: arcade(12,h1,h2,o,6,None,(0,3) if i==1 else (4,1))
        path(c,[(390,650),(385,820),(370,1010),(450,1230),(430,1480),(410,1760)],.62)
        S=dict(slate=(170,880),fountain=(590,900),scribe=(200,1290),well=(610,1290)); M=[(480,745),(290,960),(430,1120),(385,1400)]; pots=[(30,760),(752,745)]; k=1.12
    else:
        c=Cam(p=30,ortho=20); base=470; o=warm; W=bay(c,base,8.4,17); h1,h2=2.7,2.3
        with W[0][1]: arcade(8.4,h1,h2,o,3,1,(0,2)); gate(2.3,3.9,o,3.2,5.0)
        for i in(1,2):
            with W[i][1]: arcade(17,h1,h2,o,7,None,(1,4) if i==1 else (5,2))
        path(c,[(960,480),(985,590),(900,720),(1010,880),(960,1010),(900,1200)],.8)
        S=dict(slate=(640,575),fountain=(1265,610),scribe=(395,815),well=(1590,805)); M=[(1050,545),(850,650),(1085,745),(850,850),(1115,945)]; pots=[(560,500),(1370,500),(60,770),(1870,790),(1290,960),(660,960)]; k=1.12
    for n,(px,py) in S.items():
        with c.at(px,py,dict(slate=22,fountain=0,scribe=-18 if P else 26,well=-20)[n],k): dict(slate=slate,fountain=fountain,scribe=scribe,well=well)[n]()
    for i,(px,py) in enumerate(M):
        with c.at(px,py): milestone(i<2)
    for i,p in enumerate(pots): X,Y=c.G(*p); planter(X,Y,.5,s=i+2)
    y=c.G(0,base)[1]; z=h1+h2-.1; cs=(RED,TEAL,GOLD,'#7A5A9C'); w=2.8 if P else 4.2
    for s in(-1,1): bunting((s*(1.4 if P else 1.9),y-.8,z),(s*(w+4.6),y-5.2,z),cs[::s],6 if not P else 5,.9)
    tiles('#E6C48E','#E2BF88',5.6 if P else 8.4,y); roofs(c,5.6 if P else 8.4,y); return c,SUN,S
def plaster(w,h,c,holes=(),dado='#8A5530',dh=.85,rail=DARK):
    """an indoor wall: plaster above, boards below"""
    plate(0,.15,0,rect(0,0,w,h),list(holes),.3,c,inside=tint(c,.82)); 
    low=[a for a in holes if min(p[1] for p in a)<dh]
    xs=sorted([(min(p[0] for p in a),max(p[0] for p in a)) for a in low]); x=-w/2
    for a,b in xs+[(w/2,w/2)]:
        if a-x>.05:
            box((x+a)/2,-.03,0,a-x,.08,dh,dado,.8); box((x+a)/2,-.06,dh,a-x,.16,.1,rail,.8); box((x+a)/2,-.06,0,a-x,.14,.12,rail,.8)
            n=int((a-x)/.55); [box(x+(a-x)*(j+1)/(n+1),-.075,.12,.03,.02,dh-.12,tint(dado,.7),0) for j in range(n)]
        x=b
    box(0,.15,h,w+.1,.5,.2,rail); plate(0,.1,h+.2,rect(0,0,w,9),[],.1,'#5A3A26',.8)
def pane(x,z,w,h,frame=DARK,sea=True,pt=.3,night=False):
    """a tall window with the sea outside"""
    a=arch(x,z,w,h,pt); plate(0,-.03,0,arch(x,z-.1,w+.26,h+.24,pt),[a],.16,frame); plate(0,.1,0,a,[],.02,'#A9DBE0',lw=.4,em=.12)
    if sea:
        b=arch(x,z,w,h,pt); y=z+h*.42; plate(0,.08,0,rect(x,z,w,h*.42),[],.02,'#3F9AA6',.7,em=.1); [box(x+u*w,.06,z+v*h,.4*w*k,.01,.035,'#CDEBEA',0,em=.2) for u,v,k in((-.2,.3,.8),(.18,.2,1),(-.05,.1,.7))]
    box(x,-.02,z,.09,.12,h*.99,frame,.7); box(x,-.02,z+h*.52,w,.12,.09,frame,.7); box(x,-.14,z-.18,w+.5,.42,.14,frame)
def hanging(x,y,z,k=1.3): tube([(x,y,z+.7*k),(x,y,z+12)],.02,'#3B2A20',lw=.4); lantern(x,y,z,k)
def dallah(x,y,z,k=1):
    with at(x,y,z,0,k): lathe(0,0,0,[(.2,0),(.22,.05),(.13,.3),(.1,.45),(.15,.52),(.13,.58),(.03,.78),(.05,.82),(.01,.9)],GOLD,16); tube([(-.14,0,.42),(-.34,0,.5),(-.5,0,.66)],.05,GOLD,.02,lw=.7); tube([(.13,0,.5),(.33,0,.46),(.3,0,.2),(.17,0,.12)],.028,DARK,lw=.6)
def cup(x,y,z): cyl(x,y,z,.05,.1,CREAM,r2=.08,n=14,lw=.8); cyl(x,y,z+.095,.06,.01,'#5A3520',lw=.3,n=14)
def coffee():
    for a in(45,135,225,315): beam((.55*math.cos(R(a)),.55*math.sin(R(a)),0),(.3*math.cos(R(a)),.3*math.sin(R(a)),.55),.09,DARK)
    lathe(0,0,.55,[(.8,0),(.88,.06),(.84,.06),(.8,.03)],GOLD,36); dallah(-.15,.15,.58,1.25)
    for x,y in((.35,-.2),(.1,-.42),(.5,.12)): cup(x,y,.59)
    cushion(-1.0,-.75,.44,TEAL); cushion(1.1,-.6,.42,RED); cushion(-1.25,.45,.4,GOLD)
def storyteller():
    rug(0,0,1.9,1.2,'#34699A','#7A5A9C',GOLD); cushion(-1.0,.2,.45,TEAL); cushion(.75,-.55,.42,RED)
    for s in(-1,1): beam((s*.3+.1,-.28,.06),(-s*.18+.1,-.2,.5),.06,DARK); beam((s*.3+.1,.22,.06),(-s*.18+.1,.2,.5),.06,DARK)
    book(.1,0,.47,.85,.6,'#7A5A9C')
    for i,cc in enumerate((RED,'#6B9443',GOLD)): box(1.35,.35,.05+.11*i,.5,.36,.11,cc,.8,rz=9*i-8)
def innkeeper():
    table(2.5,1.0,.72); jug(-.9,.15,.84,'#C2703F',1.2); book(-.05,-.1,.84,.8,.55,'#C2503A',4); cyl(.8,.05,.84,.34,.05,'#8A5530',n=20,lw=.8)
    for x,y,z in((.68,0,.9),(.92,.02,.9),(.8,.16,.9),(.8,.03,1.02)): lathe(x,y,z,[(.1,0),(.16,.05),(.12,.12),(.01,.14)],'#E0A050',12,lw=.7)
    candle(.35,.3,.84,.22); cushion(-.6,-1.0,.4,TEAL); cushion(.55,-1.0,.4,GOLD)
def oud():
    cushion(0,0,.7,TEAL)
    with at(.0,-.05,.3,0,1.15,-14,26):
        lathe(0,0,.62,[(.01,-.5),(.3,-.42),(.44,-.12),(.36,.22),(.12,.56),(.07,.66)],'#A8562E',10,s=(1,.55,1),smooth=False); plate(0,-.255,.0,[(.44*math.sin(t)*(1 if math.cos(t)<0 else 1-.0),.55-.45*math.cos(t)) for t in [k*.4487 for k in range(14)]],[],.05,'#E3B26A',.8) if 0 else None
        lathe(0,-.17,.62,[(.01,-.47),(.28,-.4),(.41,-.12),(.33,.22),(.1,.55)],'#E3B26A',18,s=(1,.18,1),lw=.8); disc(0,-.26,.62,.11,.03,DARK,.6); box(0,-.27,.28,.3,.05,.05,DARK,.6)
        box(0,-.12,1.15,.11,.09,.75,DARK,.8); beam((0,-.12,1.88),(0,.14,2.15),.12,DARK)
        for x in(-.03,0,.03): box(x,-.3,.3,.008,.01,1.5,CREAM,0)
    stool(1.15,.2,.5,.3,'#7A5A9C')
KEEP=dict(coat='#C2503A',skin='#C98A5A',hair='#3A241A',wear='robe',hairdo='bun',pose=('open','hip'),wide=1.22,tall=.97,trim='#F6E6C4',sash='#FBEFD2',jaw=1.08)
TALE=dict(coat='#7A5A9C',skin='#8A5534',hair='#CFCAD2',old=1,wear='robe',hat='wrap',hatc='#F0B13C',hairdo='crop',pose=('wave','cross'),wide=1.0,tall=1.0,nose=1.2)
BARD=dict(coat='#2F7F92',skin='#E8AC78',hair='#2E1C16',hairdo='curls',wear='vest',legs='#5A3A4A',pose=('hip','hang'),tall=1.05)
MAST=dict(coat='#3E5A78',skin='#F0B884',hair='#B9B2B8',old=1,wear='coat',hairdo='bun',pose=('cross','back'),tall=1.06,trim='#F0B13C',legs='#3A3448',nose=1.2)
SELL=dict(coat='#6B7A3C',skin='#C98A5A',hair='#2E1C16',hairdo='crop',hat='wrap',hatc='#C8453A',wear='vest',pose=('open','hip'),wide=1.12,jaw=1.1)
def who(o,x,y,rz=0,k=1.05):
    with at(x,y,.02,rz,k): folk(o,CUT)
def put(c,S,**f):
    for n,(px,py,rz,k,g) in f.items():
        S[n]=(px,py)
        with c.at(px,py,rz,k): g()
def common():
    """the Caravanserai's common room, with the courtyard through its arches"""
    B,L,base=(4.6,12,640) if P else (7.6,17,470); c=Cam(p=30,ortho=9.2 if P else 20); W=bay(c,base,B,L); y=c.G(0,base)[1]; h=5.6 if P else 5.0; wall='#EFCB90'; S={}
    a=arch(0,.0,3.0,4.5,.3) if P else arch(0,0,4.6,4.4,.15)
    with W[0][1]:
        plaster(B,h,wall,[a])
        out=arch(0,0,(3.0 if P else 4.6)+.5,(4.5 if P else 4.4)+.25,.3 if P else .15)[::-1]; inn=a[::-1]
        for i in range(1,len(out)-2,2):
            m,n,o_,d=out[i],out[min(i+2,len(out)-1)],inn[min(i+2,len(inn)-1)],inn[i]; add([(p[0],-.06,p[1]) for p in(m,d,o_,n)],[(0,1,2,3)],RED if (i//2)%2 else '#F7E2B4',.6)
        with at(0,2.3,0,0,.8): fountain()
        with at(0,4.9,0): arcade(12,2.7,2.3,warm,5,None,(0,2,4))
    for i in(1,2):
        n=3 if P else 4; 
        with W[i][1]:
            plaster(L,h,wall); X=[-L/2+L*(j+.5)/(n+1)+.3 for j in range(n+1)]
            for x in X:
                plate(x,-.04,1.5,arch(0,-.12,1.5,2.5,.3),[],.14,DARK); plate(x,-.1,1.5,arch(0,0,1.22,2.2,.3),[],.1,'#FFC24D',em=.55,lw=.7)
                for k in range(-1,3):
                    for t in(-1,1): beam((x-.6,-.18,2.2+k*.5-.4*t),(x+.6,-.18,2.2+k*.5+.4*t),.055,DARK,.03,lw=0) if -1<k<2 or k==0 else None
                box(x,-.2,1.3,1.7,.4,.12,DARK,.8)
            if L>12 or 1:
                for x in [(p+r)/2 for p,r in zip(X,X[1:])]: plate(x,-.07,2.0,rect(0,0,.8,1.5),[],.08,RED if i==1 else TEAL,.9); plate(x,-.12,2.12,rect(0,0,.56,1.26),[],.03,GOLD,.5); plate(x,-.14,2.22,rect(0,0,.42,1.06),[],.03,RED if i==1 else TEAL,.5); box(x,-.08,3.5,1.0,.08,.08,DARK,.7)
    with at(0,y): quad(-9,9,.35,9,.01,'#E6C48E',.8)
    if P: put(c,S,inn=(185,890,20,1.05,innkeeper),singer=(610,900,0,1.1,oud),coffee=(190,1290,0,1.12,coffee),story=(595,1290,12,.95,storyteller)); rr=(395,1120,3.4); who_=[(KEEP,215,815,10),(BARD,560,810,-15),(TALE,640,1190,-15)]; hang=((250,430),(530,430))
    else: put(c,S,inn=(660,630,20,1.12,innkeeper),singer=(1280,640,0,1.2,oud),coffee=(370,820,0,1.25,coffee),story=(1560,815,14,1.12,storyteller)); rr=(960,800,3.5); who_=[(KEEP,700,555,10),(BARD,1220,570,-15),(TALE,1590,725,-15)]; hang=((560,250),(1360,250),(300,400),(1620,400))
    for o,px,py,r in who_:
        with c.at(px,py,0,1.05): who(o,0,0,r)
    x,yy=c.G(rr[0],rr[1]); round_rug(x,yy,rr[2],'#A8382E','#C8453A',GOLD)
    for px,py in hang: x,yy=c.G(px,py+230); hanging(x,yy,2.6 if P else 2.7,1.5)
    with at(0,0): pass
    F0=len(F); boards('#B97B48'); 
    return c,SUN,S
def drum(r,h,cc,a0=-5,a1=185,n=40,hole=None):
    """the inside of a round stone wall"""
    v=[];f=[]
    for i in range(n+1): a=R(a0+(a1-a0)*i/n); v+=[(r*math.cos(a),r*math.sin(a),0),(r*math.cos(a),r*math.sin(a),h)]
    for i in range(n): f.append((2*i,2*i+1,2*i+3,2*i+2))
    add(v,f,cc,1,0,True); q2=random.Random(8); used=[]
    for _ in range(420):
        a=q2.uniform(a0+3,a1-3); z=q2.uniform(.3,h-.4)
        if any(abs(a-b)<8 and abs(z-d)<.75 for b,d in used): continue
        used.append((a,z))
        for da,dz in((0,0),(2.6,.3),(5.0,0))[:q2.choice((1,2,2,3))]: A=a+da; box((r-.03)*math.cos(R(A)),(r-.03)*math.sin(R(A)),z+dz,.62*q2.uniform(.8,1.1),.08,.25,tint(cc,.87),.45,rz=A+90)
def key(k=1):
    """a straight key on its board"""
    with at(k=k): box(0,0,0,.9,.42,.07,DARK); box(-.02,0,.16,.62,.07,.05,GOLD,.8); [box(x,0,.07,.07,.12,.1,GOLD,.6) for x in(-.2,.1)]; cyl(.32,0,.1,.03,.1,GOLD,n=10,lw=.5); cyl(.34,0,.21,.1,.05,'#22140E',n=16,lw=.8)
def desk():
    table(2.5,1.05,.85); box(0,-.44,.55,2.2,.06,.28,WOOD,.8); [ball(x,-.5,.69,.05,GOLD,lw=.6) for x in(-.6,.6)]
    with at(.35,-.12,.97): key(1.15)
    paper(-.65,-.1,.97,.72,.55,8,4); candle(-.98,.3,.97,.26); lathe(.95,.28,.97,[(.12,0),(.14,.04),(.05,.08),(.05,.2)],GOLD,14,lw=.7); lathe(.95,.28,1.17,[(.2,.0),(.22,.12),(.01,.2)],TEAL,16,lw=.8); stool(-.1,-1.0,.5,.32,TEAL)
def signal():
    for a in(90,210,330): beam((.75*math.cos(R(a)),.75*math.sin(R(a)),0),(.1*math.cos(R(a)),.1*math.sin(R(a)),1.25),.09,DARK)
    cyl(0,0,1.2,.16,.12,GOLD,n=16)
    with at(0,0,1.85,-42): 
        lathe(0,.45,0,[(.5,0),(.52,.12),(.52,.8),(.46,.95)],TEAL,28,rot=(90,0,0)); lathe(0,-.42,0,[(.56,0),(.6,.06),(.56,.14)],GOLD,28,rot=(90,0,0)); disc(0,-.56,0,.5,.04,'#FFE08A'); 
        for z in(-.3,-.1,.1,.3): box(0,-.62,z-.03,2*math.sqrt(.25-z*z),.05,.07,'#3B2A20',.5)
        box(0,.15,.5,.34,.34,.2,TEAL,.8); tube([(.5,.1,.2),(.78,.1,.15),(.78,.1,-.15),(.5,.1,-.2)],.045,GOLD,lw=.7)
def ground():
    """the Signal Tower's ground floor: the stair and its letter lamps climb the round wall"""
    c=Cam(p=30,ortho=9.2 if P else 18.6); r=6.4 if P else 9.4; cx,cy=(390,960) if P else (960,960); x0,y0=c.G(cx,cy); st='#BDB0A0'; S={}; lamps=[]; h=8.6 if P else 6.2
    a0,a1,top=((42,104,4.1) if P else (28,112,3.5)); n=26
    with at(x0,y0):
        drum(r,h,st)
        for i in range(n):
            a=a0+(a1-a0)*i/n; b=a+(a1-a0)/n; z=top*(i+1)/n; ri,ro=r-1.5,r; v=[(q_*math.cos(R(t)),q_*math.sin(R(t)),zz) for zz in(max(0,z-.55) if i>2 else 0,z) for q_,t in((ri,a),(ro,a),(ro,b),(ri,b))]; add(v,[(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],'#D9CBB4',.8)
        ae=a1+(19 if P else 13); v=[(q_*math.cos(R(t)),q_*math.sin(R(t)),zz) for zz in(top-.55,top) for t in [a1+(ae-a1)*j/4 for j in range(5)] for q_ in(r-1.7,r)]; m=5
        add(v,[(2*j,2*j+2,2*j+3,2*j+1)[::-1] for j in range(4)][::1]+[(10+2*j,10+2*j+1,10+2*j+3,10+2*j+2) for j in range(4)]+[(2*j,10+2*j,12+2*j,2*j+2) for j in range(4)]+[(8,18,19,9),(0,1,11,10)],'#D9CBB4',.8)
        for i in range(0,n+1,3): a=a0+(a1-a0)*i/n; z=top*i/n; q_=r-1.42; cyl(q_*math.cos(R(a)),q_*math.sin(R(a)),z,.045,.85,DARK,n=8,lw=.6)
        tube([((r-1.42)*math.cos(R(a0+(a1-a0)*i/n)),(r-1.42)*math.sin(R(a0+(a1-a0)*i/n)),top*i/n+.85) for i in range(n+1)],.05,GOLD,lw=.8)
        am=(a1+ae)/2
        with at((r-.05)*math.cos(R(am)),(r-.05)*math.sin(R(am)),top,am-90):
            plate(0,-.04,0,arch(0,0,1.9,2.35,.1),[],.2,tint(st,.72)); plate(0,-.12,0,arch(0,0,1.45,2.05,.1),[],.1,'#FFC24D',em=.5)
            for x in(-.54,-.27,0,.27,.54): box(x,-.24,0,.08,.08,2.0-.9*x*x,'#3B2A20',.7)
            for z in(.55,1.35): box(0,-.27,z,1.45,.06,.09,'#3B2A20',.7)
            S['gate']=1
        for i in range(8):
            t=(i+.4)/8; a=a0+(a1-a0)*t; z=top*t+2.15; q_=r-.55; X,Y=q_*math.cos(R(a)),q_*math.sin(R(a)); lit=i<5
            with at(X,Y,z,a-90): tube([(0,.55,.55),(0,.0,.62),(0,-.05,.4)],.035,'#3B2A20',lw=.6); cyl(0,-.05,.3,.12,.12,'#3B2A20',n=10,lw=.6)
            with at(X,Y-.05,z): lathe(0,0,-.36,[(.01,0),(.24,.08),(.36,.36),(.24,.62),(.1,.68)],'#FFD36A' if lit else '#8C8078',12,em=.75 if lit else 0,smooth=False)
            p=c.px((x0+X,y0+Y-.05,z)); lamps.append((round(p[0]),round(p[1]),lit))
        for a,z in ((150,1.8),(163,3.6)) if not P else (): 
            with at((r-.05)*math.cos(R(a)),(r-.05)*math.sin(R(a)),0,a-90): window(0,-.02,z,.7,1.3,'#FFC24D',DARK)
    S['lamps']=lamps; x,y=c.G(395,1130) if P else c.G(960,790); round_rug(x,y,2.6 if P else 2.9,'#1F6E78','#2A8C96',GOLD)
    if P: put(c,S,lessons=(185,1290,18,1.05,desk),instant=(620,1290,0,1.1,signal)); g=(330,1080,-10)
    else: put(c,S,lessons=(430,790,22,1.2,desk),instant=(1500,800,0,1.3,signal)); g=(690,700,-20)
    with c.at(*g[:2],0,1.05): who(MAST,0,0,g[2]+30)
    boards('#A9704A'); return c,SUN,S
def lectern():
    FLAT(0,0,0,[(.5,0),(.5,.12),(.16,.24),(.13,.95),(.2,1.05)],WOOD,n=8)
    with at(0,0,1.12,0,1,24): box(0,0,0,1.35,.95,.1,WOOD); box(0,-.5,.0,1.35,.08,.17,DARK); book(0,0,.1,1.15,.75,TEAL)
    add([(.12,-.52,1.0),(.24,-.52,1.0),(.24,-.56,.55),(.18,-.56,.62),(.12,-.56,.55)],[(0,4,3,2,1)],RED,.7)
def sending():
    table(2.2,1.0,.85); 
    with at(.1,-.05,.97): key(1.75)
    paper(-.8,.1,.97,.45,.55,-8,4); stool(0,-1.05,.5,.34,RED)
def radio():
    """the shut Radio Room door"""
    plate(0,-.02,0,arch(0,0,2.0,3.1,.1),[],.2,'#94897E'); plate(0,-.12,0,arch(0,0,1.5,2.75,.1),[],.12,'#8A5530'); [box(x,-.19,.02,.035,.03,2.4,DARK,0) for x in(-.4,0,.4)]
    for z in(.55,1.75): box(0,-.2,z,1.42,.06,.15,'#3B2A20',.7)
    box(.42,-.27,1.05,.4,.14,.36,GOLD); tube(curve(lambda t:(.42+.13*math.cos(math.pi*t),-.27,1.4+.2*math.sin(math.pi*t)),8),.035,'#8E8274',lw=.8); disc(.42,-.36,1.23,.05,.03,'#3B2A20',0)
    plate(0,-.06,3.45,[(-.12,.1),(.08,.62),(.05,.36),(.2,.36),(-.02,-.14),(.02,.18),(-.12,.18)],[],.06,GOLD,.8)
def lamp():
    """the lamp room at the top of the tower"""
    B,L,base=(4.4,12,640) if P else (7.4,17,465); c=Cam(p=30,ortho=9.2 if P else 20); W=bay(c,base,B,L); y=c.G(0,base)[1]; h=5.6 if P else 5.0; st='#BDB0A0'; S={}
    for i,(w,t) in enumerate(W):
        with t:
            if i==0: X=[0] if P else [-1.85,1.85]
            else: X=[-3.9,-1.2,1.5,4.2] if P else [-6.3,-3.2,-.1,3.0,6.1]
            dr=None if i!=2 else (-3.9 if P else -.1)
            ww=2.0 if i else (2.9 if P else 2.5); hs=[arch(x,1.25,ww,3.0,.1) for x in X if x!=dr]
            plate(0,.15,0,rect(0,0,w,h),hs,.3,st,inside=tint(st,.8)); box(0,.15,h,w+.1,.5,.22,DARK); plate(0,.1,h+.2,rect(0,0,w,9),[],.1,'#5A4A44',.8); box(0,-.05,0,w,.14,.16,tint(st,.8),.8)
            for x in X:
                if x!=dr: pane(x,1.25,ww,3.0,'#7A4A28',pt=.1)
                else:
                    with at(x,0,0): radio(); S['radio']=c.px(tuple(np.array(t.f(np.array([[x,0,0]]))[0])))
            marks(w,1.1,tint(st,.87),5 if i else 3,i+3,-.02)
    x,yy=c.G(390,700) if P else c.G(960,540)
    with at(x,yy,0,0,1.0 if P else 1.15):
        FLAT(0,0,0,[(.95,0),(.95,.2),(.55,.3),(.5,1.0),(.8,1.1),(.8,1.25)],'#7A4A28',n=8); FLAT(0,0,1.25,[(.6,0),(.74,.4),(.74,1.1),(.6,1.5)],'#FFE08A',n=8,em=1.3); [FLAT(0,0,1.25+z,[(a,0),(a+.08,.05),(a,.1)],GOLD,n=8,lw=.8) for z,a in((0,.62),(.33,.73),(.68,.76),(1.03,.74),(1.4,.62))]; FLAT(0,0,2.75,[(.72,0),(.78,.1),(.3,.45),(.12,.6),(.1,.85)],TEAL,n=8)
        [beam((.72*math.cos(R(a)),.72*math.sin(R(a)),1.3),(.72*math.cos(R(a)),.72*math.sin(R(a)),2.75),.05,GOLD,lw=.6) for a in range(0,360,45)]
    if P: put(c,S,codebook=(170,960,14,1.15,lectern),sending=(420,1290,-14,1.2,sending)); rr=(420,1260,2.7); g=(640,1175,-20)
    else: put(c,S,codebook=(500,740,18,1.35,lectern),sending=(985,820,-12,1.35,sending)); rr=(975,810,3.0); g=(1260,745,-25)
    x,yy=c.G(*rr[:2]); round_rug(x,yy,rr[2],'#1F6E78','#2A8C96',GOLD)
    with c.at(*g[:2],0,1.05): who(MAST,0,0,g[2])
    boards('#A9704A'); return c,SUN,S
if __name__=='__main__':
    os.makedirs('out',exist_ok=True); k,s=sys.argv[1:3]; ss=int(sys.argv[3]) if len(sys.argv)>3 else 2; c,sv,S=globals()[k](); print(k,s,len(F),'faces'); json.dump(S,open(f'out/{k}-{s}.json','w')); c.shoot(f'out/{k}-{s}.exr',sv,ss)
