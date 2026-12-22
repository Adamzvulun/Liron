"""The other places in look A: rooms.py <room> <w|p> [supersample]. w is a computer, p a phone; both are laid out, never cropped."""
import sys,os
if __name__=='__main__': os.environ['SIZE']='1920x1080' if sys.argv[2]=='w' else '780x1688'
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from scene import *
from scene import lamp as street_lamp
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
    ledge(w-.1,h1+.2+h2,tint(s0,1.07),.62,.22); battlements(w,h1+.42+h2,s0)
def corners(c,base,B,h,col):
    y=c.G(0,base)[1]
    for s in(-1,1):
        with at(s*B/2,y-.02,0,-22.5*s): box(0,0,0,.95,.95,h,tint(col,1.03)); box(0,0,h,1.2,1.2,.2,tint(col,1.08)); box(0,0,h+.2,.8,.8,.18,tint(col,1.03)); FLAT(0,0,h+.38,[(.42,0),(.02,.5)],'#C8453A',n=4,rot=(0,0,45)) 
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
    FLAT(0,0,.5,[(.24,0),(.17,.2),(.14,.85),(.2,.95)],'#CDB48C',n=8); FLAT(0,0,1.42,[(.16,0),(.5,.12),(.66,.3),(.56,.3)],'#E6D2B0',n=8); cyl(0,0,1.73,.5,.03,'#3FA3B0',n=8,smooth=False,lw=.6); FLAT(0,0,1.62,[(.09,0),(.12,.1),(.05,.3)],'#CDB48C',n=8)
    tube([(0,0,1.9),(0,0,2.3)],.05,'#EAF8F4',.03,lw=.5); ball(0,0,2.32,.1,'#EAF8F4',lw=.6)
    for i in range(6):
        a=R(60*i+30); tube(curve(lambda t:((.56+(r*.72-.56)*t**.6)*math.cos(a),(.56+(r*.72-.56)*t**.6)*math.sin(a),1.66-1.1*t*t),9),.05,'#EAF8F4',.075,lw=.5,n=8); lathe((r*.72)*math.cos(a),(r*.72)*math.sin(a),.55,[(.2,0),(.2,.012)],'#EAF8F4',16,lw=0)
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
    y=c.G(0,base)[1]; z=h1+h2-.25; cs=(RED,TEAL,GOLD,'#7A5A9C'); w=2.8 if P else 4.2; corners(c,base,2*w,h1+h2+.55,o['sand'])
    for s in(-1,1):
        L=3.0 if P else 7.6; a=(s*(1.3 if P else 1.55),y-.75,z); b=(s*(w+L*.707-.25),y-L*.707-.25,z); bunting(a,b,cs[::s],4 if P else 7,.7 if P else 1.0)
        for q_ in(a,b): ball(*q_,.09,DARK,lw=.7)
    tiles('#E6C48E','#E2BF88',5.6 if P else 8.4,y); roofs(c,5.6 if P else 8.4,y); return c,SUN,S
def plaster(w,h,c,holes=(),dado='#8A5530',dh=.85,rail=DARK):
    """an indoor wall: plaster above, boards below"""
    plate(0,.15,0,rect(0,-.3,w,h+.3),list(holes),.3,c,inside=tint(c,.82)); 
    low=[a for a in holes if min(p[1] for p in a)<dh]
    xs=sorted([(min(p[0] for p in a),max(p[0] for p in a)) for a in low]); x=-w/2
    for a,b in xs+[(w/2,w/2)]:
        if a-x>.05:
            box((x+a)/2,-.03,0,a-x,.08,dh,dado,.8); box((x+a)/2,-.06,dh,a-x,.16,.1,rail,.8); box((x+a)/2,-.06,0,a-x,.14,.12,rail,.8)
            n=int((a-x)/.55); [box(x+(a-x)*(j+1)/(n+1),-.075,.12,.03,.02,dh-.12,tint(dado,.7),0) for j in range(n)]
        x=b
    box(0,.15,h,w+.1,.5,.2,rail); plate(0,.1,h+.2,rect(0,0,w+.2,9),[],.1,'#5A3A26',0)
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
def put(c,S,**f):
    for n,(px,py,rz,k,g) in f.items():
        S[n]=(px,py)
        with c.at(px,py,rz,k): g()
def common():
    """the Caravanserai's common room, with the courtyard through its arches"""
    B,L,base=(4.6,12,640) if P else (7.6,17,470); c=Cam(p=30,ortho=9.2 if P else 20); W=bay(c,base,B,L); y=c.G(0,base)[1]; h=5.6 if P else 5.0; wall='#EFCB90'; S={}
    a=arch(0,-.2,3.0,4.7,.3) if P else arch(0,-.2,4.6,4.6,.15)
    with W[0][1]:
        plaster(B,h,wall,[a])
        out=arch(0,-.2,(3.0 if P else 4.6)+.5,(4.7 if P else 4.6)+.25,.3 if P else .15)[::-1]; inn=a[::-1]
        for i in range(1,len(out)-2,2):
            m,n,o_,d=out[i],out[min(i+2,len(out)-1)],inn[min(i+2,len(inn)-1)],inn[i]; add([(p[0],-.06,p[1]) for p in(m,d,o_,n)],[(0,1,2,3)],RED if (i//2)%2 else '#F7E2B4',.6)
        aw,sp=(3.0,2.45) if P else (4.6,1.65)
        for t in(-1,1): [box(t*(aw/2+.125),-.05,sp*k/5,.25,.06,sp/5,RED if k%2 else '#F7E2B4',.6) for k in range(5)]
        with at(-.75 if P else -1.3,1.5,.02,0,.42 if P else .52): fountain()
        with at(0,3.1,.02,0,.62 if P else .7): arcade(14,2.7,2.3,warm,7,3,(1,5)); gate(2.0,3.0,warm,2.8,3.9)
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
    with at(0,y): quad(-9,9,.2,9,.012,'#E6C48E',.8)
    if P: put(c,S,inn=(185,890,20,1.05,innkeeper),singer=(610,900,0,1.1,oud),coffee=(190,1290,0,1.12,coffee),story=(595,1290,12,.95,storyteller)); rr=(395,1120,3.4); hang=((250,430),(530,430))
    else: put(c,S,inn=(660,630,20,1.12,innkeeper),singer=(1280,640,0,1.2,oud),coffee=(370,820,0,1.25,coffee),story=(1560,815,14,1.12,storyteller)); rr=(960,800,3.5); hang=((560,250),(1360,250),(300,400),(1620,400))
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
        a=q2.uniform(a0+3,a1-3); z=q2.uniform(.3,min(h,8)-.4)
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
    c=Cam(p=30,ortho=9.2 if P else 18.6); r=6.4 if P else 9.4; cx,cy=(390,985) if P else (960,1015); x0,y0=c.G(cx,cy); st='#BDB0A0'; S={}; lamps=[]; h=12.0
    a0,a1,top=((50,106,3.9) if P else (28,112,3.1)); n=26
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
            t=(i+.4)/8; a=a0+(a1-a0)*t; z=top*t+1.95; q_=r-.55; X,Y=q_*math.cos(R(a)),q_*math.sin(R(a)); lit=i<5
            with at(X,Y,z,a-90): tube([(0,.55,.55),(0,.0,.62),(0,-.05,.4)],.035,'#3B2A20',lw=.6); cyl(0,-.05,.3,.12,.12,'#3B2A20',n=10,lw=.6)
            with at(X,Y-.05,z): lathe(0,0,-.36,[(.01,0),(.24,.08),(.36,.36),(.24,.62),(.1,.68)],'#FFD36A' if lit else '#8C8078',12,em=.75 if lit else 0,smooth=False)
            p=c.px((x0+X,y0+Y-.05,z)); lamps.append((round(p[0]),round(p[1]),lit))
        for a,z in ((150,1.8),(163,3.6)) if not P else (): 
            with at((r-.05)*math.cos(R(a)),(r-.05)*math.sin(R(a)),0,a-90): window(0,-.02,z,.7,1.3,'#FFC24D',DARK)
    S['lamps']=lamps; x,y=c.G(395,1075) if P else c.G(960,790); round_rug(x,y,2.6 if P else 2.9,'#1F6E78','#2A8C96',GOLD)
    if P: put(c,S,lessons=(200,1255,18,1.3,desk),instant=(600,1255,0,1.3,signal))
    else: put(c,S,lessons=(430,790,22,1.2,desk),instant=(1500,800,0,1.3,signal))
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
    disc(0,-.05,3.62,.42,.08,DARK,.9); disc(0,-.1,3.62,.34,.05,TEAL,.7); plate(0,-.16,3.42,[(-.12,.1),(.08,.62),(.05,.36),(.2,.36),(-.02,-.14),(.02,.18),(-.12,.18)],[],.06,GOLD,.8)
def lamp():
    """the lamp room at the top of the tower"""
    B,L,base=(4.4,12,640) if P else (7.4,17,465); c=Cam(p=30,ortho=9.2 if P else 20); W=bay(c,base,B,L); y=c.G(0,base)[1]; h=5.6 if P else 5.0; st='#BDB0A0'; S={}
    for i,(w,t) in enumerate(W):
        with t:
            if i==0: X=[0] if P else [-1.85,1.85]
            else: X=[-4.45 if i==2 else -3.9,-1.2,1.5,4.2] if P else [-6.3,-3.2,-.1,3.0,6.1]
            dr=None if i!=2 else (-4.45 if P else -3.2)
            ww=2.0 if i else (2.9 if P else 2.5); hs=[arch(x,1.25,ww,3.0,.1) for x in X if x!=dr]
            plate(0,.15,0,rect(0,0,w,h),hs,.3,st,inside=tint(st,.8)); box(0,.15,h,w+.1,.5,.22,DARK); plate(0,.1,h+.2,rect(0,0,w+.2,9),[],.1,'#5A4A44',0); box(0,-.05,0,w,.14,.16,tint(st,.8),.8)
            for x in X:
                if x!=dr: pane(x,1.25,ww,3.0,'#7A4A28',pt=.1)
                else:
                    with at(x,0,0): radio(); S['radio']=c.px(tuple(np.array(t.f(np.array([[x,0,0]]))[0])))
            marks(w,h,tint(st,.87),16 if i else 5,i+3,-.02,lambda x_,z_,X=X,ww=ww:z_<.35 or any(abs(x_-x)<ww/2+.55 for x in X) and z_<4.7)
    x,yy=c.G(390,700) if P else c.G(960,540)
    with at(x,yy,0,0,1.0 if P else 1.15):
        FLAT(0,0,0,[(.95,0),(.95,.2),(.55,.3),(.5,1.0),(.8,1.1),(.8,1.25)],'#7A4A28',n=8); FLAT(0,0,1.25,[(.6,0),(.74,.4),(.74,1.1),(.6,1.5)],'#FFE08A',n=8,em=1.3); [FLAT(0,0,1.25+z,[(a,0),(a+.08,.05),(a,.1)],GOLD,n=8,lw=.8) for z,a in((0,.62),(.33,.73),(.68,.76),(1.03,.74),(1.4,.62))]; FLAT(0,0,2.75,[(.72,0),(.78,.1),(.3,.45),(.12,.6),(.1,.85)],TEAL,n=8)
        [beam((.72*math.cos(R(a)),.72*math.sin(R(a)),1.3),(.72*math.cos(R(a)),.72*math.sin(R(a)),2.75),.05,GOLD,lw=.6) for a in range(0,360,45)]
    if P: put(c,S,codebook=(175,985,14,1.45,lectern),sending=(420,1300,-14,1.45,sending)); rr=(420,1265,3.1)
    else: put(c,S,codebook=(500,740,18,1.35,lectern),sending=(985,820,-12,1.35,sending)); rr=(975,810,3.0)
    x,yy=c.G(*rr[:2]); round_rug(x,yy,rr[2],'#1F6E78','#2A8C96',GOLD)
    boards('#A9704A'); return c,SUN,S
W_=toon.W
U=.87   # one square of the house's grid (ADR 0069: 14 by 10 squares)
def bed():
    """4 squares wide on the wall side, headboard on +x"""
    box(0,0,.1,3.3,2.2,.42,'#7A4A28'); [box(sx*1.5,sy*.98,0,.2,.2,.2,DARK) for sx in(-1,1) for sy in(-1,1)]
    box(0,0,.5,3.2,2.1,.3,CREAM); box(-.5,0,.55,2.25,2.24,.33,TEAL)
    for x in(-1.2,-.5,.2): box(x,0,.885,.03,2.1,.004,'#7CC3C6',0)
    for y in(-.6,.05,.7): box(-.5,y,.885,2.1,.03,.004,'#7CC3C6',0)
    box(1.12,0,.8,.62,1.6,.24,'#FFF8E6'); box(1.72,0,0,.18,2.4,1.75,WOOD); box(1.72,0,1.75,.3,2.6,.16,DARK); box(-1.7,0,0,.16,2.35,.95,WOOD); box(-1.7,0,.95,.26,2.45,.12,DARK)
def shelf_case(w=2.3,h=2.5,d=.6,rows=4,seed=2):
    q2=random.Random(seed); box(0,0,0,w,d,h,WOOD); plate(0,-d/2-.02,0,rect(0,.16,w-.26,h-.3),[],.06,'#3B2418',.8); box(0,0,h,w+.2,d+.16,.14,DARK); rh=(h-.3)/rows
    for r in range(rows):
        z=.16+r*rh; box(0,-d/2-.08,z,w-.2,.2,.08,DARK,.8); x=-w/2+.24
        while x<w/2-.4:
            bw=q2.uniform(.1,.17); bh=rh*q2.uniform(.55,.8)
            if q2.random()<.86: box(x+bw/2,-d/2-.1,z+.08,bw,.16,bh,q2.choice((RED,TEAL,GOLD,'#7A5A9C','#6B9443',CREAM)),.6)
            else: bw=.3
            x+=bw+.015
def cupboard():
    box(0,0,.1,2.3,1.0,2.9,WOOD); box(0,0,0,2.4,1.1,.14,DARK); box(0,0,3.0,2.5,1.2,.18,DARK)
    for sx in(-1,1):
        plate(sx*.55,-.52,.3,rect(0,0,.98,2.55),[],.06,PALE,.9); plate(sx*.55,-.56,.45,rect(0,0,.7,.95),[],.04,WOOD,.7); plate(sx*.55,-.56,1.6,rect(0,0,.7,1.1),[],.04,WOOD,.7); ball(sx*.14,-.62,1.45,.07,GOLD,lw=.7)
def chest(w=1.7,d=1.05):
    box(0,0,0,w,d,.72,'#8A5530')
    with at(0,0,.72): add([(sx*w/2,-d/2*math.cos(a),d*.38*math.sin(a)) for sx in(-1,1) for a in [math.pi*i/8 for i in range(9)]],[(i,9+i,10+i,1+i) for i in range(8)]+[tuple(range(9)),tuple(range(17,8,-1))],'#A5683A')
    for x in(-w*.32,w*.32): box(x,0,0,.16,d+.05,.73,GOLD,.7); add([(x+t,-(d/2+.025)*math.cos(a),.72+(d*.38+.03)*math.sin(a)) for t in(-.08,.08) for a in [math.pi*i/8 for i in range(9)]],[(i,9+i,10+i,1+i) for i in range(8)],GOLD,.7)
    box(0,-d/2-.04,.5,.26,.08,.32,GOLD,.8); disc(0,-d/2-.09,.66,.05,.02,'#3B2418',0)
def low_table():
    table(1.7,1.7,.42); cyl(0,0,.54,.5,.04,GOLD,n=36); lathe(-.1,.05,.58,[(.13,0),(.24,.16),(.2,.36),(.08,.5),(.12,.6)],TEAL,18,lw=.8); cup(.25,-.2,.58); cup(-.02,-.34,.58)
def writing_desk():
    table(2.2,1.0,.85); box(.45,-.46,.58,.9,.06,.25,PALE,.8); ball(.45,-.52,.7,.05,GOLD,lw=.6); book(-.15,-.05,.97,.8,.55,'#7A5A9C',4); candle(-.85,.25,.97,.28); FLAT(.75,.22,.97,[(.1,0),(.13,.05),(.1,.14),(.05,.16)],'#34489A',n=8,lw=.8); beam((.76,.22,1.1),(.95,.3,1.55),.035,CREAM,lw=.7)
def plant():
    lathe(0,0,0,[(.3,0),(.42,.5),(.47,.5),(.47,.6),(.36,.6)],'#C2703F',20); cyl(0,0,.52,.38,.04,'#4A3022',n=20,lw=.5)
    for i in range(9):
        a=R(40*i+10); L=.75+.25*(i%3); add([(0,0,.55),(L*.5*math.cos(a)-.16*math.sin(a),L*.5*math.sin(a)+.16*math.cos(a),1.0+.18*(i%2)),(L*math.cos(a),L*math.sin(a),.95+.35*(i%3)),(L*.5*math.cos(a)+.16*math.sin(a),L*.5*math.sin(a)-.16*math.cos(a),1.0+.18*(i%2))],[(0,1,2,3)],tint('#6B9443',(1,1.12,.88)[i%3]),.8)
def trophies():
    for z,l in((0,1.9),(.85,1.9)): box(0,-.18,z,l,.4,.1,DARK); [beam((s*l*.36,-.05,z-.28),(s*l*.36,-.32,z),.07,DARK) for s in(-1,1)]
    lathe(-.6,-.18,.95,[(.13,0),(.05,.08),(.05,.18),(.17,.3),(.2,.5)],GOLD,16,lw=.8); [tube([(-.6+s*.18,-.18,1.4),(-.6+s*.3,-.18,1.34),(-.6+s*.15,-.18,1.24)],.025,GOLD,lw=.5) for s in(-1,1)]
    disc(0,-.2,1.17,.17,.06,TEAL); disc(0,-.25,1.17,.09,.04,GOLD,.6); plate(.58,-.2,.95,[(-.2,.42),(-.2,.16),(0,0),(.2,.16),(.2,.42)],[],.07,RED); box(.58,-.25,1.03,.05,.03,.28,GOLD,0); box(.58,-.25,1.17,.28,.03,.05,GOLD,0)
    x=-.8
    for cc,h in((TEAL,.5),(RED,.42),(GOLD,.52),('#7A5A9C',.45)): box(x,-.18,.1,.13,.26,h,cc,.7); x+=.145
    jug(.5,-.18,.1,TEAL,1.05)
def house_room():
    """Your House from the corner (ADR 0069): two walls, 14 by 10 squares"""
    c=Cam(p=30,ortho=7.0 if P else 21.4); w,d,h=10*U,14*U,3.15; pl='#EFCB90'; S={}
    # which floor point sits in the middle of the picture
    mx,my,py=(5.7,6.6,960) if P else (5.0,7.0,625); X=(mx-my)*U*.7071; Y=(mx+my)*U*.7071; ox,oy=c.G(W_/2+(0 if P else -44),py); root=lambda:at(ox-X,oy-Y,0,45)
    def spot(n,x,y,z=0): k=.7071; S[n]=[round(v) for v in c.px((ox-X+(x-y)*U*k,oy-Y+(x+y)*U*k,z))]
    with root():
        quad(-160,160,-160,160,-30,'#3A2317',0); box(w/2,d/2,-.42,w+.3,d+.3,.4,'#6B4024')
        for a in range(10):
            y=-q.uniform(0,3)
            while y<d:
                L=q.uniform(2.4,4.2); y0,y1=max(0,y),min(d,y+L); 
                if y1-y0>.05: quad(a*U+.012,(a+1)*U-.012,y0+.012,y1-.012,.0,tint('#B97B48',q.choice((1,1,.95,1.05,.9))),.5)
                y+=L
        # the left wall (y=d) and the right wall (x=w)
        def wall(L,holes=(),name=''):
            plate(0,.15,0,rect(0,-.02,L,h),list(holes),.3,pl,inside=tint(pl,.8)); box(0,-.03,0,L,.08,.8,'#8A5530',.8); box(0,-.07,.8,L,.16,.1,DARK,.8); box(0,.15,h-.02,L,.5,.24,DARK)
            n=int(L/.6); [box(-L/2+L*(j+1)/(n+1),-.075,.1,.03,.02,.7,tint('#8A5530',.7),0) for j in range(n)]
        with at(w/2,d,0): 
            wall(w)
            with at(.55,0,0): plate(0,-.1,0,arch(0,0,1.7,2.55,.1),[],.24,DARK); plate(0,-.2,0,arch(0,0,1.35,2.3,.1),[],.12,PALE); [box(x,-.27,.03,.035,.02,2.0,tint(WOOD,.7),0) for x in(-.34,0,.34)]; [box(-.12,-.28,z,1.0,.05,.12,'#3B2A20',.6) for z in(.5,1.6)]; ball(.48,-.33,1.1,.08,GOLD,lw=.8)
            with at(2.35,-.1,1.5): box(0,-.12,0,.72,.3,.8,TEAL); box(0,-.12,.8,.84,.42,.12,tint(TEAL,.75)); box(0,-.28,.5,.46,.03,.07,'#2A1810',0); add([(-.2,-.285,.14),(.2,-.285,.14),(.2,-.285,.38),(-.2,-.285,.38)],[(0,1,2,3)],CREAM,.6); tube([(-.2,-.3,.38),(0,-.3,.24),(.2,-.3,.38)],.014,'#7A4A28',lw=0)
        with at(w,d/2,0,-90):
            xw=.2; win=arch(xw,1.05,1.75,1.75,.1); wall(d,[win])
            plate(xw,.42,.6,rect(0,0,3.2,2.6),[],.02,'#A9DBE0',0,em=.12)
            for x,hh,cc in((-.75,.85,'#C8453A'),(-.15,1.1,'#D0703A'),(.5,.8,'#2A8C96'),(1.0,1.0,'#C8453A')): plate(xw+x,.36+.01*hh,.6,[(-.45,0),(.45,0),(.45,hh*.75),(0,hh*.75+.5),(-.45,hh*.75)],[],.02,cc,.6); box(xw+x,.33,.6,.72,.02,hh*.72,'#F3E3BE',.5); box(xw+x,.31,.6+hh*.42,.17,.02,.26,'#FFC24D',.5,em=.5)
            out=arch(xw,.95,2.0,1.98,.1); plate(0,-.04,0,out,[win],.16,DARK); box(xw,-.02,1.05,.08,.1,1.72,DARK,.7); box(xw,-.02,1.85,1.75,.1,.08,DARK,.7); box(xw,-.14,.9,2.3,.42,.13,DARK)
            tube([(xw-1.55,-.24,2.86),(xw+1.55,-.24,2.86)],.05,GOLD); [ball(xw+s*1.6,-.24,2.86,.1,GOLD) for s in(-1,1)]
            for s in(-1,1): plate(xw+s*1.12,-.24,0,[(-.32,2.86),(.32,2.86),(.32+(.0 if s>0 else -.12),1.75),(.32 if s>0 else .12,.98),(-.12 if s>0 else -.32,.98),(-.32+(.12 if s>0 else 0),1.75)][::-1],[],.12,RED); [box(xw+s*1.12+t,-.31,1.1,.025,.02,1.7,tint(RED,.75),0) for t in((.05,.2) if s>0 else (-.2,-.05))]
            plate(-3.75,-.08,1.95,rect(0,0,1.35,.95),[],.08,DARK); plate(-3.75,-.13,2.03,rect(0,0,1.15,.79),[],.03,CREAM,.6); plate(-3.98,-.15,2.2,[(-.2,0),(.02,-.04),(.3,.05),(.26,.22),(.02,.3),(-.18,.2)],[],.01,'#A9C98A',.5); tube([(-4.12+.17*i,-.17,2.3+.13*math.sin(i*1.05)) for i in range(6)],.014,'#8A3A22',lw=0); box(-3.25,-.15,2.55,.05,.02,.2,RED,0,ry=45); box(-3.25,-.15,2.55,.05,.02,.2,RED,0,ry=-45)
            with at(3.85,0,1.55): trophies()
        def put_(n,x,y,rz,g,k=1):
            spot(n,x,y)
            with at(x*U,y*U,0,rz,k): g()
        put_('bed',7.85,11.3,0,bed); put_('lantern',9.2,9.25,0,lambda:(table(.9,.9,.7),lantern(0,0,.82,1.3)))
        put_('desk',9.15,6.75,-90,writing_desk); put_('stool',7.75,6.7,0,lambda:stool(0,0,.5,.36,RED)); put_('books',9.5,2.55,-90,lambda:shelf_case(2.3,1.05,.6,2))
        put_('cupboard',1.6,13.2,0,cupboard); put_('chest',5.6,.95,0,chest); put_('cushion',2.4,9.6,0,lambda:cushion(0,0,.55,TEAL)); put_('plant',1.0,1.0,0,plant)
        put_('rug',4.7,5.7,90,lambda:rug(0,0,2.35,1.7,'#A8382E','#2A6E78',GOLD)); put_('table',4.7,5.7,0,low_table)
        spot('you',5.0,8.3); spot('door',5.6,13.6)
    return c,SUN,S
# ---- the Market
def crate(x,y,c,z=0,rz=0,s=1):
    """an open crate of fruit"""
    with at(x,y,z,rz,s):
        box(0,0,0,1.1,.8,.5,PALE); quad(-.47,.47,-.32,.32,.505,'#5A3520',.6)
        for zz in(.17,.34): box(0,-.405,zz,1.1,.012,.03,'#7A4A28',0); box(.555,0,zz,.012,.8,.03,'#7A4A28',0)
        for i in range(4):
            for j in range(3): ball(-.33+.22*i,-.2+.2*j,.56,.125,tint(c,q.choice((1,1.06,.94))),lw=.6)
def sack(x,y,c): lathe(x,y,0,[(.36,0),(.44,.2),(.4,.5),(.34,.62),(.4,.7),(.32,.7)],'#D9BE8E',20); lathe(x,y,.62,[(.32,0),(.2,.1),(.01,.16)],c,18,lw=.7)
def cloths(x,y,rz=0):
    """a rail of hanging cloth"""
    with at(x,y,0,rz):
        for s in(-1,1): cyl(s*1.5,0,0,.07,2.5,DARK,n=12); cyl(s*1.5,0,0,.2,.12,'#8E8274',n=14)
        beam((-1.65,0,2.4),(1.65,0,2.4),.09,DARK)
        for i,cc in enumerate((RED,GOLD,TEAL,'#7A5A9C')): X=-1.08+.72*i; plate(X,-.06,0,[(-.31,2.4),(.31,2.4),(.31,.75+.12*(i%2)),(.16,.68+.12*(i%2)),(0,.76+.12*(i%2)),(-.16,.68+.12*(i%2)),(-.31,.75+.12*(i%2))][::-1],[],.05,cc); box(X,-.1,1.05+.12*(i%2),.62,.015,.07,CREAM,0)
def market():
    """the market street, empty of people; the wares' board stands in the middle"""
    o=dict(warm); H=.98
    if P:
        c=Cam(p=30,ortho=9.0); st=[(150,600,45,RED,0,3.0),(690,585,-45,TEAL,1,3.0)]; hs=[(40,300,45,'#D0703A'),(420,190,45,'#C8453A'),(800,290,-45,'#7A5A9C')]
    else:
        c=Cam(p=30,ortho=23); st=[(330,560,45,RED,0,3.6),(130,850,45,GOLD,1,3.4),(1590,560,-45,TEAL,1,3.6),(1800,850,-45,'#7A5A9C',0,3.4)]; hs=[(90,330,45,'#D0703A'),(420,230,45,'#C8453A'),(800,190,-45,'#2A8C96'),(1190,150,45,'#D0703A'),(1470,230,-45,'#C8453A'),(1830,330,-45,'#7A5A9C'),(250,40,45,'#7A5A9C'),(1660,40,-45,'#2A8C96'),(940,20,45,'#C8453A')]
    for x,y,r,rf in hs:
        with c.at(x,y,r): cottage(o,rf,3.4,3.4,2.9,1.9)
    for x,y,r,cc,g,w in st:
        with c.at(x,y,r,H): stall(o,cc,g,w)
    G=c.G
    if P:
        for x,y,cc in((340,520,'#F0932E'),(400,640,'#C8453A')): crate(*G(x,y),cc,rz=20)
        barrel(*G(478,500),.8); sack(*G(330,720),'#D0703A'); planter(*G(560,700),.42)
    else:
        for x,y,cc in((560,560,'#C8453A'),(640,520,'#F0932E'),(1290,520,'#8FB04E')): crate(*G(x,y),cc,rz=25)
        for x,y in((1380,560),(1430,520),(60,1010)): barrel(*G(x,y),.95)
        for x,y,cc in((380,800,'#D0703A'),(440,840,'#E6B83C'),(1560,820,'#8A3A22')): sack(*G(x,y),cc)
        cloths(*G(960,420)); planter(*G(720,470),.5); planter(*G(1200,460),.5,s=4)
        street_lamp(330,1010,c); street_lamp(1600,1010,c)
    tiles('#E6C48E','#E2BF88',s=2.1,lw=.4); return c,SUN,{}
def shield(cc=TEAL):
    pts=[(-.8,1.75),(-.8,.95),(-.62,.45),(-.3,.12),(0,-.05),(.3,.12),(.62,.45),(.8,.95),(.8,1.75),(.4,1.68),(0,1.85),(-.4,1.68)]; k=lambda f:[(a*f,.88+(b-.88)*f) for a,b in pts]
    plate(0,0,0,pts,[],.16,GOLD); plate(0,-.1,0,k(.84),[],.08,cc); fl=[(0,1.5),(.2,1.18),(.33,.86),(.26,.55),(0,.38),(-.26,.55),(-.33,.86),(-.2,1.0),(-.12,1.2)]; plate(0,-.17,0,fl[::-1],[],.06,'#FBEFD2'); plate(0,-.21,0,[(a*.5,.44+(b-.44)*.5) for a,b in fl][::-1],[],.04,'#F0932E',.6)
def robe():
    """on a wooden stand, never on a person"""
    cyl(0,0,0,.42,.1,DARK,n=20); cyl(0,0,0,.05,2.3,DARK,n=10); cc='#34499A'
    lathe(0,0,.3,[(.62,0),(.56,.5),(.4,1.15),(.42,1.5),(.3,1.72),(.14,1.8)],cc,24,s=(1,.62,1)); ball(0,0,2.2,.09,GOLD,lw=.8)
    for s in(-1,1): tube([(s*.34,0,1.9),(s*.68,-.05,1.55),(s*.86,-.1,1.05)],.15,cc,.24); lathe(s*.86,-.1,.98,[(.24,0),(.25,.09)],GOLD,16,lw=.8)
    lathe(0,0,.29,[(.635,0),(.625,.1)],GOLD,24,s=(1,.62,1),lw=.8); lathe(0,0,1.38,[(.425,0),(.43,.13)],RED,24,s=(1,.62,1),lw=.8); plate(0,-.3,0,[(-.13,2.0),(.13,2.0),(0,1.55)][::-1],[],.05,CREAM,.8)
def dye():
    lathe(-.3,0,0,[(.3,0),(.62,.35),(.66,.7),(.54,.95),(.6,1.05)],'#C2703F',26); lathe(-.3,0,.97,[(.55,0),(.55,.1)],'#34499A',26,lw=.7); lathe(-.3,0,1.07,[(.55,0),(.01,.005)],'#4A62BE',26,lw=.7)
    for zz in(.5,.62): lathe(-.3,0,zz,[(.668,0),(.668,.04)],CREAM,26,lw=0)
    beam((-.2,.05,1.0),(-.55,.15,1.95),.07,PALE)
    for i,cc in enumerate(('#2C3E86','#34499A','#4A62BE')): box(.72,-.35,.16*i,.8-.05*i,.6,.15,cc,.8,rz=6*i-6); box(.72,-.66,.16*i+.06,.7,.02,.02,CREAM,0,rz=6*i-6)
def tarboosh():
    lathe(0,0,.1,[(.66,0),(.6,.55),(.52,1.0),(.0,1.03)],RED,34); lathe(0,0,.08,[(.675,0),(.665,.1)],'#8E2F26',34,lw=.7); tube([(0,0,1.14),(.25,-.25,1.2),(.52,-.42,1.05),(.62,-.45,.7)],.035,GOLD,lw=.7); lathe(.62,-.45,.32,[(.13,0),(.07,.32),(.05,.4)],GOLD,12,lw=.8); ball(0,0,1.15,.06,GOLD,lw=.7)
def sofa():
    c1,c2='#2A8C96','#36A0AA'; box(0,0,.18,2.0,.95,.38,c1); box(0,.42,.4,2.0,.28,.95,c1)
    for s in(-1,1): box(s*1.05,-.02,.18,.3,1.0,.75,c1); box(s*.46,-.08,.56,.88,.8,.2,c2); [box(s*.95,yy,0,.12,.12,.2,DARK,.8) for yy in(-.38,.38)]
    cushion(-.5,.1,.3,RED,.76); cushion(.55,.1,.26,GOLD,.76)
def wares():
    """the day's five wares as things, on no ground: draw.py leaves the paper clear"""
    c=Cam(p=22,ortho=14.5)
    for i,(g,r) in enumerate(((tarboosh,-20),(robe,14),(dye,-10),(shield,24),(sofa,30))):
        with c.at(192+384*i,760,r,.95 if g is sofa else 1.15): g()
    return c,SUN,{}
if __name__=='__main__':
    os.makedirs('out',exist_ok=True); k,s=sys.argv[1:3]; ss=int(sys.argv[3]) if len(sys.argv)>3 else 2; c,sv,S=globals()[k](); print(k,s,len(F),'faces'); json.dump(S,open(f'out/{k}-{s}.json','w')); c.shoot(f'out/{k}-{s}.exr',sv,ss)
