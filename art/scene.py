import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from places import *
import json, toon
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
def sign(c,cx,cy,w,base,col,icon,h=34):
    """one post: a round emblem in the place's color, its name on a slim painted board below"""
    u=36/1920; x,y=c.G(cx,base); W_=w*u; H_=h*u/.866; z=(base-cy)*u/.866-H_/2; m=z+H_+.43; e=.14
    with at(x,y):
        cyl(0,.1,0,.085,m,'#7A4A28',n=14); cyl(0,.1,0,.17,.12,'#8E8274',n=16)
        plate(0,0,0,[(-W_/2,z),(W_/2,z),(W_/2+e,z+H_/2),(W_/2,z+H_),(-W_/2,z+H_),(-W_/2-e,z+H_/2)],[],.12,'#F9E9C4')
        disc(0,0,m,.5,.14,'#F9E9C4'); disc(0,-.09,m,.41,.06,col,.7); k='#FFF6DC'; y0=-.15
        if icon=='morse': disc(-.17,y0,m,.09,.04,k,.5); box(.1,y0,m-.08,.28,.05,.16,k,.5)
        if icon=='cup': tube(curve(lambda t:(.14+.13*math.sin(t*3.14),y0,m+.1-.2*t),8),.032,k,lw=.5); plate(-.03,y0,0,[(-.13,m-.18),(.13,m-.18),(.19,m+.15),(-.19,m+.15)],[],.05,k,.6)
        if icon=='home': plate(0,y0,0,[(-.16,m-.2),(.16,m-.2),(.16,m+.02),(.24,m+.02),(0,m+.25),(-.24,m+.02),(-.16,m+.02)],[],.05,k,.6)
        if icon=='note': plate(0,y0,0,rect(0,m-.22,.34,.42),[],.04,k,.6); disc(0,y0-.04,m+.13,.05,.03,col,.4); box(0,y0-.03,m-.04,.2,.03,.03,col,.3); box(0,y0-.03,m-.13,.2,.03,.03,col,.3)
        if icon=='fruit': disc(0,y0,m-.04,.2,.05,k,.6); ball(.08,y0-.03,m+.2,.08,'#8FB04E',(1.4,.4,.6),lw=.4)
        if icon=='flag': box(-.13,y0,m-.25,.05,.05,.5,k,.4); add([(-.1,y0-.03,m+.25),(-.1,y0-.03,m-.03),(.25,y0-.03,m+.11)],[(0,1,2)],k,.6)
SIGNS=[   # one for each of ROUTES, in the same order
    (808,590,126,648,'#2A8C96','morse',38),(975,586,138,652,'#C2503A','cup',58),(412,884,116,940,'#D9902A','home',38),(428,1010,132,1062,'#7A5A9C','note',38),(1502,980,84,1038,'#C8453A','fruit',38),(545,468,96,524,'#8A5A3A','flag',34)]
# where people stand, as the approved picture has them (A3): feet, friends nearest first
YOU=(1010,858); NOUR=(1150,822)
FRIENDS=[(778,782),(1248,788),(692,928),(1302,990),(848,757),(1322,795),(848,996),(1160,1010)]
def outline(c,v0):
    """the ring round everything modeled since vertex v0, cut to the stage"""
    p=np.array([c.px(v) for v in V[v0:]]); ring=p[ConvexHull(p).vertices]
    return list(dict.fromkeys((min(max(round(float(x)),0),1920),min(max(round(float(y)),0),1080)) for x,y in ring))
def here(c,x,y,z):
    """the stage pixel of a point of the model being placed"""
    p=np.array([(x,y,z)],float)
    for g in reversed(toon._t): p=g(p)
    return [round(v) for v in c.px(p[0])]
def square():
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
    for a in SIGNS: sign(c,*a)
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
    add([(-70,-40,0),(70,-40,0),(70,110,0),(-70,110,0)],[(0,1,2,3)],'#E2BF88',-1)
    # what the app lays over the picture, in stage pixels (art/README.md)
    for n,(cx,cy,w,*_,h) in zip(ROUTES,[a if len(a)==7 else (*a,34) for a in SIGNS]):
        p=places['caravanserai' if n=='khan' else n]
        p['sign']=dict(x=cx,y=cy,width=w+15,height=h)   # 15: the board's two points
        p['path']=[list(YOU)]+[list(q_) for q_ in ROUTES[n][0][::-1]]
    strings=[(ties['house'],ties['tower'][0],36),(ties['tower'][1],ties['caravanserai'][0],44),(ties['caravanserai'][1],ties['market'],30)]
    stage=dict(width=1920,height=1080,places=places,plots=plots,you=YOU,nour=NOUR,friends=FRIENDS,smoke=smoke,bunting=[{'from':a,'to':b,'sag':d} for a,b,d in strings])
    return c,(-.62,-.42,.66),dict(stage=stage,faces=faces)
if __name__=='__main__':
    os.makedirs('out',exist_ok=True); k,ss=sys.argv[1],float(sys.argv[2]); c,sv,S=globals()[k](); print(k,len(F),'faces'); json.dump(S,open(f'out/{k}.json','w')); c.shoot(f'out/{k}.exr',sv,ss)
