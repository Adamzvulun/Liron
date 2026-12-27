import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from places import *
import json, toon, tall
from scipy.spatial import ConvexHull
warm=dict(plaster='#F6E3B8',stone='#CDB48C',beam='#6E4326',roof='#C8453A',roof2='#C2503A',shutter='#2A8C96',door='#8A5530',glass='#FFC24D',tstone='#BDB0A0',troof='#2A8C96',sand='#EBC98C',dome='#C8453A',tile='#1F7C86',soil='#A87848',arena='#E3C594')
q=random.Random(9)
def lamp(px,py,c):
    with c.at(px,py): cyl(0,0,0,.2,.14,'#6E5A48',n=20); tube([(0,0,.1),(0,0,2.35)],.06,'#4A3326'); box(0,0,2.3,.8,.08,.08,'#4A3326'); lantern(-.36,0,1.72,.9); lantern(.36,0,1.72,.9)
def bench(px,py,rz,c):
    with c.at(px,py,rz):
        for s in(-1,1): box(s*.8,0,0,.14,.5,.42,'#8E8274')
        box(0,0,.42,2.1,.6,.12,'#A86E3C'); box(0,.3,.62,2.1,.09,.34,'#A86E3C')
        for s in(-1,1): box(s*.8,.3,.5,.1,.08,.4,'#8A5530')
def pot(px,py,c):
    with c.at(px,py): lathe(0,0,0,[(.3,0),(.48,.5),(.52,.55)],'#C2703F',24)
    x,y=c.G(px,py); bush(x,y,.45,.5,'#6B9443',int(px))
ROUTES=dict(tower=([(668,600),(690,640),(760,690)],'#2A8C96'),khan=([(1092,560),(1050,605),(1010,650)],'#C2503A'),house=([(345,812),(450,822),(610,800)],'#D99A32'),board=([(590,990),(640,978),(720,940)],'#7A5A9C'),market=([(1610,915),(1540,890),(1430,860)],'#C8453A'),arena=([(470,500),(560,600),(590,690),(700,745)],'#8A5A3A'))
def near(px,py,m=46):
    for pts,_ in ROUTES.values():
        for (a,b),(d,e) in zip(pts,pts[1:]):
            t=max(0,min(1,((px-a)*(d-a)+(py-b)*(e-b))/((d-a)**2+(e-b)**2)))
            if math.hypot(px-a-t*(d-a),(py-b-t*(e-b))*1.6)<m: return True
def route(c,pts,col,w=.62):
    P=[Vector((*c.G(*p),0)) for p in pts]; L=[]
    for i in range(len(P)-1):                       # a soft curve through the points
        a,b,d,e=P[max(i-1,0)],P[i],P[i+1],P[min(i+2,len(P)-1)]
        for k in range(12):
            t=k/12; L.append(.5*((2*b)+(d-a)*t+(2*a-5*b+4*d-e)*t*t+(3*b-a-3*d+e)*t**3))
    L.append(P[-1]); D=[0]
    for a,b in zip(L,L[1:]): D.append(D[-1]+(b-a).length)
    def at_(d):
        i=max(j for j in range(len(D)) if D[j]<=d+1e-6); i=min(i,len(L)-2); v=(L[i+1]-L[i]).normalized(); return L[i]+v*(d-D[i]),Vector((-v.y,v.x,0))
    def strip(d0,d1,s0,s1,z,cc,lw,id=None):
        n=max(1,int((d1-d0)/.15)); v=[]; 
        for k in range(n+1):
            p,q_=at_(d0+(d1-d0)*k/n); v+=[tuple(p+q_*s0+Vector((0,0,z))),tuple(p+q_*s1+Vector((0,0,z)))]
        add(v,[(2*k,2*k+1,2*k+3,2*k+2)[::-1] for k in range(n)],cc,lw,id=id)
    T=D[-1]; strip(0,T,-w-.13,w+.13,.022,'#F0D6A4',1)
    n=max(2,round(T/.62)); g=T/n
    for k in range(n):
        cuts=(-w,-.12+.1*(k%3),w) if k%2 else (-w,-w/3-.05,w/3+.08,w)
        for a,b in zip(cuts,cuts[1:]): strip(k*g+.03,(k+1)*g-.03,a+.03,b-.03,.035,q.choice(('#D69A66','#CB8C5A','#DDA673','#D1935F')),.6)
def disc(x,y,z,r,d,cc,lw=1): plate(x,y,0,[(r*math.cos(R(a)),z+r*math.sin(R(a))) for a in range(0,360,12)],[],d,cc,lw)
# where people stand, as the approved picture has them (A3): feet
YOU=(1010,858); NOUR=(1150,822)
def outline(c,v0):
    """the ring round everything modeled since vertex v0, cut to the stage above and below, and at the sides to the wide
    picture: what is drawn beside the stage is pressed too (#1700)"""
    p=np.array([c.px(v) for v in V[v0:]]); ring=p[ConvexHull(p).vertices]
    return list(dict.fromkeys((min(max(round(float(x)),tall.WIDE[0]),tall.WIDE[0]+tall.WIDE[2]),min(max(round(float(y)),0),1080)) for x,y in ring))
def here(c,x,y,z):
    """the stage pixel of a point of the model being placed"""
    p=np.array([(x,y,z)],float)
    for g in reversed(toon._t): p=g(p)
    return [round(v) for v in c.px(p[0])]
def tree(px,py,r,c,seed):
    with c.at(px,py): tube([(0,0,0),(.06,0,1.5)],.15,'#8A5530',.1); bush(0,0,1.25+r*.6,r,'#6B9443' if seed%2 else '#5E8A3A',seed)
def bed(px,py,r,c,seed):
    """a round green with a stone edge, like the plaza's, and flowers in the grass"""
    x,y=c.G(px,py); z=random.Random(seed)
    with at(x,y): cyl(0,0,0,r,.16,'#CFA067',n=90); cyl(0,0,.16,r-.3,.02,'#A9B765',n=90,lw=.7)
    for i in range(int(r*5)):
        a,d=z.uniform(0,6.283),(r-.7)*z.random()**.5; X,Y=x+d*math.cos(a),y+d*math.sin(a)
        for j in range(3): ball(X+.17*j,Y+.1*(j%2),.24,.1,('#E2553F','#F7D05A','#F3E3EE')[i%3] if j<2 else '#6B9443',lw=.4,n=10)
ROOFS=['#C8453A','#D0703A','#2A8C96','#7A5A9C','#D0703A','#D0703A']
QUIET=('#A9744F','#5E8785','#84708F','#B08055')   # and duller ones, for the houses nearer than the square: nobody's to visit
def quiet(o): return dict(o,plaster='#E3CDA0',beam='#7A543A',glass='#EDB65A')
def rows_behind(c,o,q,sides=False):
    """the rows go on from the square's last, each smaller and closer to the next, its lines thinner; `sides` draws only what
    lies left and right of the others"""
    py,k,row=-119,1,0
    while True:
        py-=83*k; k*=.885; row+=1
        if py<tall.HORIZON+12: break
        first=px=-120+165*k*(row%2); at_=[]
        while px<2060: at_.append(px); px+=330*k
        if sides: at_=[first-330*k*i for i in range(1,20) if first-330*k*i>-480]+[px+330*k*i for i in range(20) if px+330*k*i<2400]
        for px in at_:
            f=len(F); u=q.random()
            with c.at(px+q.uniform(-14,14)*k,py,0,k):
                if u<.09: cypress(q.uniform(2.6,3.6))
                else:
                    with at(rz=q.choice((45,-45))): cottage(o,q.choice(ROOFS),q.uniform(2.7,3.3),q.uniform(2.8,3.4),q.uniform(2,3.4),q.uniform(1.4,1.9),q.random()<.27)
            FL[f:]=[w*(k if k>.7 else .55) for w in FL[f:]]
def beyond(c,o):
    """for the tall and the wide picture: the town goes on to the horizon behind the square, and in front of it. Nothing in front
    stands or throws its shadow higher than the stage's lower edge. Drawn after all the rest: the dice before it stay as they fell"""
    rows_behind(c,o,q)
    # the skyline: the city's wall and its towers, as at the gate (gate.py), small and pale against the sky
    f=len(F); far=tall.HORIZON+30
    with c.at(960,far-6,0,.45): plate(0,0,0,rect(0,0,90,3.4),[],.4,o['sand']); [box(-44.5+1.1*i,0,3.4,.6,.4,.5,o['sand']) for i in range(82)]
    for px,h,z,rf in((150,7,.46,'#2A8C96'),(470,6,.4,'#D0703A'),(815,8,.46,'#7A5A9C'),(1120,6.2,.42,'#D0703A'),(1480,7.6,.46,'#C8453A'),(1790,6.4,.42,'#2A8C96')):
        with c.at(px,far,0,z):
            cyl(0,0,0,1.35,h,o['sand'],n=24); cyl(0,0,h,1.65,.5,o['sand'],n=24); lathe(0,0,h+.5,[(1.5,0),(1.0,.9),(.04,2.7)],rf,20)
            tube([(0,0,h+3),(0,0,h+4.2)],.07,o['beam']); add([(0,0,h+4.2),(0,0,h+3.6),(1.1,0,h+3.9)],[(0,1,2),(2,1,0)],'#F0B13C')
    FL[f:]=[.55]*(len(F)-f)
    # in front: the road to the gate, two greens, and the next houses down the hill
    road=[(1010,1050),(1000,1180),(1060,1350),(985,1540),(940,1720),(990,1880),(1000,2060)]; ROUTES['gate']=(road,''); route(c,road,'',.95)
    bed(520,1345,5.2,c,3); bed(1500,1370,4.7,c,4)
    for a in((395,1330,1.0,1),(560,1290,1.15,2),(640,1390,.8,3),(1420,1335,.9,4),(1590,1360,1.15,5)): tree(*a[:3],c,a[3])
    for a in((800,1530),(1200,1610)): lamp(*a,c)
    with c.at(1790,1400,0,.85): palm(4.6)
    with c.at(130,1420,0,.8): palm(4.2)
    for a in((1340,1665),(690,1665)): pot(*a,c)
    calm=quiet(o)
    for n in range(-24,-14):
        for m in range(-12,13):
            if (n+m)%2: continue
            X,Y=m*3.1,n*3.1+3; px,py=c.px((X,Y,0))
            if not(-150<px<2070 and py<2230) or abs(px-975)<max(290,560-(py-1700)*1.1): continue
            with at(X,Y,0,q.choice((45,-45)),q.uniform(.86,1)): cottage(calm,q.choice(QUIET),q.uniform(2.7,3.2),q.uniform(2.8,3.3),q.uniform(1.9,2.9),q.uniform(1.4,1.8),q.random()<.25)
    for i in range(250):
        px,py=q.uniform(0,1920),q.uniform(1085,1950)
        for j in range(q.choice((2,3,4))):
            x,y=px+45*j,py-13*(j%2)
            if not(near(x,y,88) or math.hypot((x-520)/310,(y-1345)/162)<1 or math.hypot((x-1500)/283,(y-1370)/149)<1): slab(*c.G(x,y),.4,.33,'#D9B27A',i*9+j)
    del ROUTES['gate']   # it is no place's path
    y0,y1=c.G(0,2300)[1],c.G(0,tall.HORIZON)[1]; add([(-70,y0,0),(70,y0,0),(70,y1,0),(-70,y1,0)],[(0,1,2,3)],'#E2BF88',-1)
def aside(c,o):
    """for the wide picture only: the town goes on left and right. The light comes from the left, so what stands there is
    low or far enough out to throw no shadow to speak of on the stage. It has dice of its own"""
    q=random.Random(14); calm=quiet(o); rows_behind(c,o,q,True)
    for n in range(7,-11,-1):
        for m in(-8,-7,7,8):
            X,Y=m*3.1,n*3.1+3; px,py=c.px((X,Y,0))
            if (n+m)%2 or (m==-7 and py>100) or (m==7 and py>600) or (py>1000 and m!=-8) or 700<py<1200 and m==-8: continue
            with at(X,Y,0,q.choice((45,-45)),q.uniform(.86,1)):
                cottage(calm if py>600 else o,q.choice(QUIET if py>600 else ROOFS),q.uniform(2.7,3.2),q.uniform(2.8,3.3),q.uniform(1.9,2.9),q.uniform(1.4,1.8),q.random()<.25)
    beds=((-195,1010,2.9),(2125,1185,3.3))
    for i,b in enumerate(beds): bed(*b,c,i+6)
    for t in((-255,1000,1.0,6),(-170,1030,.75,7),(2060,1170,1.0,8),(2185,1195,.85,9)): tree(*t[:3],c,t[3])
    with c.at(-255,790,0,.75): palm(4.2)
    lamp(-120,870,c); lamp(2030,900,c); pot(2165,760,c)
    for a in((2150,985),(2190,1000)): barrel(*c.G(*a),1)
    for i in range(130):
        px=q.choice((q.uniform(-360,-140),q.uniform(1930,2250))); py=q.uniform(490,1330)
        for j in range(q.choice((2,3,4))):
            x,y=px+45*j,py-13*(j%2)
            if not(-15<x<1930) and not any(math.hypot((x-a)/(b_*26.7+30),(y-b)/(b_*13.3+20))<1 for a,b,b_ in beds): slab(*c.G(x,y),.4,.33,'#D9B27A',i*7+j)
def shoot_box(c,out,sunv,box=tall.BOX,ss=tall.scale()):
    """the same camera on a window of another size: the model moves, for toon.py's camera looks at its middle"""
    x,y,w,h=box; dx,dy=c.G(x+w/2,y+h/2); V[:]=[(a-dx,b-dy,z) for a,b,z in V]; c.o*=w/toon.W; toon.W,toon.H=w,h; c.shoot(out,sunv,ss)
def square(further=''):
    """A, spaced out: buildings around the rim, an open round plaza in the middle, nobody in it"""
    c=Cam(p=30,ortho=36); o=dict(warm,side=1,house=(4.3,4.3,2.3,2.2,2.3,.45),tower=(1.55,1.25,7.2,1.05),tprof=[(1.62,0),(.95,.95),(.1,2.7)],khan=(9.4,5.2,4.5,3.9,5.3,2.2,3.7),domes=(1.45,.8),rows=6)
    places={}; faces={}; plots=[]; ties={}; smoke=[]
    def mark(name,v0,f0): places[name]=dict(outline=outline(c,v0)); faces[name]=sorted(set(FI[f0:]))
    with c.at(312,775,45,1.0): v,f=len(V),len(F); smoke.append(here(c,*house(o))); mark('house',v,f); ties['house']=here(c,0,0,6.9)
    with c.at(668,560,0,.95): v,f=len(V),len(F); tower(o); mark('tower',v,f); ties['tower']=[here(c,-1.4,0,8.1),here(c,1.4,0,8.1)]
    with c.at(1125,540,-45,.96): v,f=len(V),len(F); khan(o); mark('caravanserai',v,f); ties['caravanserai']=[here(c,-1.95,-.8,5.5),here(c,4.7,0,4.7)]
    with c.at(560,1000,45,1.05): v,f=len(V),len(F); board(o); mark('board',v,f)
    with c.at(1640,925,-45,1.05): v,f=len(V),len(F); stall(o,'#D24A38'); mark('market',v,f); ties['market']=here(c,-1.8,0,2.6)
    with c.at(1850,770,-45,1.0): stall(o,'#2A8C96',1,3.2)
    with c.at(225,1040,45,.85): v=len(V); plot(o); plots.append(outline(c,v))
    with c.at(1530,720,-45,.85): v=len(V); plot(o); plots.append(outline(c,v))
    x,y=c.G(1010,845)
    with at(x,y): cyl(0,0,0,8.3,.05,'#CFA067',n=120); cyl(0,0,.05,7.75,.03,'#F1D6A2',n=120); cyl(0,0,.08,5.15,.02,'#DDB47C',n=100,lw=.6); cyl(0,0,.1,4.85,.02,'#F1D6A2',n=100,lw=.6)
    with at(0,0,.1): compass(x,y,2.1,0)
    for a in((1462,770),(1372,670)): lamp(*a,c)
    for p,cc in ROUTES.values(): route(c,p,cc)
    bench(712,1040,50,c); bench(1392,985,-52,c)
    for a in((1195,640),(1400,700)): pot(*a,c)
    for px,py in((80,935),(1800,990),(1752,1012)): x,y=c.G(px,py); barrel(x,y,1)
    with c.at(1530,600,0,.85): palm(4.8)
    with c.at(230,430,0,.66): v,f=len(V),len(F); arena(o,8.0,3); mark('arena',v,f)
    for a in range(-24,25):
        for b in range(-24,28):
            X=(a-b)*3.1; Y=(a+b)*3.1+3; px,py=c.px((X,Y,0))
            if not(-150<px<2070 and -160<py<1200): continue
            bad=(px<560 and py>150) or (px<840 and py>300) or (px<1430 and py>235) or (px<1600 and py>500) or py>600
            if bad or q.random()<.08:
                if not bad:
                    with at(X,Y+1): cypress(q.uniform(2.6,3.4))
                continue
            with at(X,Y,0,q.choice((45,-45)),q.uniform(.86,1)): cottage(o,q.choice(['#C8453A','#D0703A','#2A8C96','#7A5A9C','#C8453A','#D0703A']),q.uniform(2.7,3.2),q.uniform(2.8,3.3),q.uniform(1.9,3.2),q.uniform(1.4,1.8),q.random()<.25)
    for i in range(190):
        px,py=q.uniform(0,1920),q.uniform(480,1070)
        if math.hypot((px-1010)/540,(py-845)/285)<1 or near(px,py) or near(px+45,py): continue
        X,Y=c.G(px,py)
        for k in range(q.choice((2,3,4))): slab(X+.84*k,Y+.5*(k%2),.4,.33,'#D9B27A',i*9+k)
    for px,py,r in((0,1065,1.7),(1915,1060,1.8)): x,y=c.G(px,py); bush(x,y,0,r,seed=3)
    if further:
        beyond(c,o)
        if further=='wide': aside(c,o)
    else: add([(-70,-40,0),(70,-40,0),(70,110,0),(-70,110,0)],[(0,1,2,3)],'#E2BF88',-1)
    # what the app lays over the picture, in stage pixels (art/README.md)
    for n in ROUTES:
        places['caravanserai' if n=='khan' else n]['path']=[list(YOU)]+[list(q_) for q_ in ROUTES[n][0][::-1]]
    strings=[(ties['house'],ties['tower'][0],36),(ties['tower'][1],ties['caravanserai'][0],44),(ties['caravanserai'][1],ties['market'],30)]
    stage=dict(width=1920,height=1080,places=places,plots=plots,you=YOU,nour=NOUR,smoke=smoke,bunting=[{'from':a,'to':b,'sag':d} for a,b,d in strings])
    return c,(-.62,-.42,.66),dict(stage=stage,faces=faces)
if __name__=='__main__':
    os.makedirs('out',exist_ok=True); k=sys.argv[1]; c,sv,S=square(k[7:]); print(k,len(F),'faces'); json.dump(S,open(f'out/{k}.json','w'))
    if k=='square': c.shoot(f'out/{k}.exr',sv,float(sys.argv[2]))
    else: shoot_box(c,f'out/{k}.exr',sv,*((tall.WIDE,2) if k=='square-wide' else ()))
