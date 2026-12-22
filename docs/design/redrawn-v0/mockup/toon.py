"""Cartoon city kit: simple models as plain meshes, photographed as flat passes, inked and colored in ink.py."""
import bpy, math, os, random, sys, numpy as np
from mathutils import Vector
from mathutils.geometry import tessellate_polygon
R=math.radians; V=[];F=[];FC=[];FI=[];FL=[];FE=[];FS=[]; _t=[]; _id=[0]; rnd=random.Random(5); W,H=map(int,os.environ.get('SIZE','1920x1080').split('x'))
def rgb(h): return h if not isinstance(h,str) else tuple(int(h[i:i+2],16)/255 for i in(1,3,5))
def tint(c,k):
    c=rgb(c); return tuple(min(1,max(0,x*k)) for x in c)
def mixc(a,b,t): a,b=rgb(a),rgb(b); return tuple(x+(y-x)*t for x,y in zip(a,b))
class at:
    def __init__(s,x=0,y=0,z=0,rz=0,k=1,rx=0,ry=0,warp=None):
        cz,sz,cx,sx,cy,sy=(f(R(a)) for a in(rz,rx,ry) for f in(math.cos,math.sin)); k=k if isinstance(k,tuple) else(k,)*3
        M=np.array([[cz,-sz,0],[sz,cz,0],[0,0,1]])@np.array([[1,0,0],[0,cx,-sx],[0,sx,cx]])@np.array([[cy,0,sy],[0,1,0],[-sy,0,cy]])@np.diag(k); T=np.array([x,y,z])
        s.f=(lambda p:warp(p)@M.T+T) if warp else (lambda p:p@M.T+T)
    def __enter__(s): _t.append(s.f)
    def __exit__(s,*a): _t.pop()
def wonk(taper=0,lean=0,h=6,bow=0):
    def f(p):
        q=p.copy(); t=p[:,2]/h; q[:,0]=p[:,0]*(1+taper*t)+lean*t*t; q[:,1]=p[:,1]*(1+taper*.5*t); return q
    return f
def newid(): _id[0]+=1; return _id[0]
def add(v,f,c,lw=1,em=0,smooth=False,id=None):
    p=np.array(v,float)
    for g in reversed(_t): p=g(p)
    b=len(V); V.extend(map(tuple,p)); i=id or newid(); c=rgb(c)
    for q in f: F.append([b+k for k in q]); FC.append(c); FI.append(i); FL.append(lw); FE.append(em); FS.append(smooth)
    return i
def box(x,y,z,w,d,h,c,lw=1,em=0,rz=0,ry=0,rx=0,tw=1,id=None):
    v=[(sx*w/2*(tw if sz else 1),sy*d/2*(tw if sz else 1),sz*h) for sz in(0,1) for sx,sy in((-1,-1),(1,-1),(1,1),(-1,1))]
    with at(x,y,z,rz,1,rx,ry): return add(v,[(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],c,lw,em,id=id)
def lathe(x,y,z,prof,c,n=40,lw=1,em=0,s=(1,1,1),rot=(0,0,0),smooth=True,id=None):
    v=[(r*math.cos(2*math.pi*(i+.5)/n),r*math.sin(2*math.pi*(i+.5)/n),h) for r,h in prof for i in range(n)]
    f=[(j*n+i,j*n+(i+1)%n,(j+1)*n+(i+1)%n,(j+1)*n+i) for j in range(len(prof)-1) for i in range(n)]
    if prof[0][0]>.002: f.append(tuple(reversed(range(n))))
    if prof[-1][0]>.002: f.append(tuple((len(prof)-1)*n+i for i in range(n)))
    with at(x,y,z,rot[2],s,rot[0],rot[1]): return add(v,f,c,lw,em,smooth,id)
def cyl(x,y,z,r,h,c,r2=None,**k): return lathe(x,y,z,[(r,0),(r if r2 is None else r2,h)],c,**k)
def ball(x,y,z,r,c,s=(1,1,1),rot=(0,0,0),lw=1,em=0,id=None,cut=-1,n=28):
    a0=math.asin(cut); pr=[(math.cos(a0+(math.pi/2-a0)*i/12),math.sin(a0+(math.pi/2-a0)*i/12)) for i in range(13)]; pr[-1]=(.001,1)
    if cut==-1: pr[0]=(.001,-1)
    return lathe(x,y,z,[(a*r,b*r) for a,b in pr],c,n,lw,em,s,rot,True,id)
def tube(pts,r,c,r2=None,lw=1,em=0,n=10,id=None):
    P=[Vector(p) for p in pts]; v=[];f=[]; r2=r if r2 is None else r2
    for i,p in enumerate(P):
        d=(P[min(i+1,len(P)-1)]-P[max(i-1,0)]).normalized(); a=d.orthogonal().normalized() if i==0 else (a-d*a.dot(d)).normalized(); b=d.cross(a); q=r+(r2-r)*i/(len(P)-1)
        v+=[tuple(p+(a*math.cos(6.2832*k/n)+b*math.sin(6.2832*k/n))*q) for k in range(n)]
    for i in range(len(P)-1): f+=[(i*n+k,i*n+(k+1)%n,(i+1)*n+(k+1)%n,(i+1)*n+k) for k in range(n)]
    f+=[tuple(reversed(range(n))),tuple((len(P)-1)*n+k for k in range(n))]; return add(v,f,c,lw,em,True,id)
def curve(fn,n=12): return [fn(i/n) for i in range(n+1)]
def beam(a,b,t,c,d=None,lw=1,id=None):
    A,B=Vector(a),Vector(b); u=(B-A).normalized(); s=u.cross(Vector((0,1,0))); s=(s if s.length>.01 else Vector((1,0,0))).normalized(); q=s.cross(u); d=d or t
    v=[tuple(p+s*i*t/2+q*j*d/2) for p in(A,B) for i,j in((-1,-1),(1,-1),(1,1),(-1,1))]; return add(v,[(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],c,lw,id=id)
def plate(x,y,z,out,holes,d,c,lw=1,em=0,rz=0,id=None,inside=None):
    """upright plate drawn in x/z, front toward -y"""
    loops=[out]+holes; pts=[p for l in loops for p in l]; n=len(pts); tri=tessellate_polygon([[Vector((a,b,0)) for a,b in l] for l in loops])
    v=[(a,-d/2,b) for a,b in pts]+[(a,d/2,b) for a,b in pts]; f=[];g=[]
    def cr(t): a,b,c_=(pts[i] for i in t); return (b[0]-a[0])*(c_[1]-a[1])-(b[1]-a[1])*(c_[0]-a[0])
    for t in tri: t=t if cr(t)>0 else t[::-1]; f+=[tuple(t),tuple(i+n for i in reversed(t))]
    k=0
    for li,l in enumerate(loops):
        m=len(l); area=sum(l[i][0]*l[(i+1)%m][1]-l[(i+1)%m][0]*l[i][1] for i in range(m)); 
        for i in range(m):
            a,b=k+i,k+(i+1)%m; q=(a,a+n,b+n,b) if (area>0)==(li==0) else (b,b+n,a+n,a); (g if li else f).append(q)
        k+=m
    with at(x,y,z,rz):
        i=add(v,f,c,lw,em,False,id)
        if g: add(v,g,inside or tint(c,.7),lw,em)
    return i
def arch(cx,z0,w,h,pt=0,n=10):
    r=w/2; sp=h-r*(1+pt); q=[(cx-r,z0)]
    for i in range(2*n+1):
        a=math.pi*(1-i/(2*n)); q.append((cx+r*math.cos(a),z0+sp+r*(1+pt)*math.sin(a)*(1-pt*.55*abs(math.cos(a))*math.sin(a))))
    return (q+[(cx+r,z0)])[::-1]
def rect(cx,z0,w,h): return [(cx-w/2,z0),(cx+w/2,z0),(cx+w/2,z0+h),(cx-w/2,z0+h)]
def roof(p0,p1,p2,p3,c,rows=6,tw=.6,sag=0,thick=.16,odd=.12,round_=1,edge=None):
    """scalloped courses on the slope p0 p1 (eave) to p3 p2 (ridge)"""
    P=[Vector(p) for p in(p0,p1,p2,p3)]; nr=(P[1]-P[0]).cross(P[3]-P[0]).normalized(); 
    def at_(s,t,o): q=P[0].lerp(P[1],s).lerp(P[3].lerp(P[2],s),t)+nr*o; q.z-=sag*4*s*(1-s)*(.35+.65*t); return tuple(q)
    n=14; v=[at_(i/n,t,o) for o in(-thick,0) for t in(0,1) for i in range(n+1)]; m=n+1; f=[]
    for i in range(n): f+=[(i+1,i,m+i,m+i+1),(2*m+i,2*m+i+1,3*m+i+1,3*m+i),(i,i+1,2*m+i+1,2*m+i),(3*m+i,3*m+i+1,m+i+1,m+i)]
    f+=[(0,2*m,3*m,m),(m-1,2*m-1,4*m-1,3*m-1)]; add(v,f,edge or tint(c,.72))
    for j in range(rows):
        t0,t1=(j-.02)/rows,(j+1)/rows; w0=(P[1]-P[0]).length*(1-t0)+(P[2]-P[3]).length*t0; k=max(1,round(w0/tw)); off=0.5 if j%2 else 0; lift=.05+.0*j; v=[];f=[]; q=8; cc=tint(c,1+(.05 if j%2 else -.02)); base=newid()
        edges=sorted({min(1,max(0,(i+off)/k)) for i in range(-1,k+1)})
        for a,b in zip(edges,edges[1:]):
            if b-a<.01: continue
            pv=[]
            for u in range(q+1):
                s=a+(b-a)*u/q; bump=(1-(2*u/q-1)**2)**.5*round_ if round_ else 0; pv.append(at_(s,t0-bump*.30/rows+.12/rows,.05+lift)); 
            pv+= [at_(b,t1+.06/rows,.02),at_(a,t1+.06/rows,.02)]; o=rnd.random(); special=o<odd
            add(pv+[tuple(Vector(p)-nr*.06) for p in pv[:q+1]],[tuple(range(q+3))]+[(u,u+q+3,u+q+4,u+1) for u in range(q)],tint(cc,.84 if o<odd*.6 else 1.13) if special else cc,.55,id=None if special else base)
def gable(w,d,z,rise,c,trim,over=.4,rows=6,tw=.6,sag=0,round_=1,ty=.14):
    s=rise/(w/2); x=w/2+over; ze=z-over*s; y0,y1=-over*.9,d+over*.9
    roof((x,y0,ze),(x,y1,ze),(0,y1,z+rise),(0,y0,z+rise),c,rows,tw,sag,round_=round_); roof((-x,y1,ze),(-x,y0,ze),(0,y0,z+rise),(0,y1,z+rise),c,rows,tw,sag,round_=round_)
    for sx in(-1,1): beam((sx*(x+.03),y0-.03,ze-.06),(0,y0-.03,z+rise+.02),.24,trim,ty)
    tube(curve(lambda t:(0,y0-.06+(y1-y0+.12)*t,z+rise+.08-sag*4*t*(1-t)),10),.13,tint(c,.86))
def window(x,y,z,w,h,glass,frame,sh=None,arched=True,rz=0,fl=None,sill=True,bars=True,pt=0,d=.12):
    with at(x,y,z,rz):
        o=arch(0,-.08,w+.2,h+.18,pt) if arched else rect(0,-.08,w+.2,h+.18); g=arch(0,0,w,h,pt) if arched else rect(0,0,w,h)
        plate(0,0,0,o,[],d,frame); plate(0,-.05,0,g,[],d,glass,.7,1)
        if bars: box(0,-.12,0,.07,.05,h*.97,frame,.0); box(0,-.12,h*.5,w*.98,.05,.07,frame,.0)
        if sill: box(0,-.12,-.2,w+.4,.34,.13,frame)
        if sh:
            for s in(-1,1): box(s*(w*.77+.12),-.03,-.03,w*.5,.09,h*1.02,sh); [box(s*(w*.77+.12),-.09,h*k,w*.4,.04,.07,tint(sh,.75),0) for k in(.22,.5,.78)]
        if fl:
            box(0,-.3,-.34,w+.3,.3,.26,'#8A5530')
            for i in range(5): ball(-w/2+w*i/4,-.32,-.06+.03*(i%2),.13,'#5E8A3A',lw=.6); ball(-w/2+w*i/4+.03,-.42,.01+.04*(i%2),.085,fl[i%len(fl)],lw=.5)
def door(x,y,z,w,h,c,frame,rz=0,pt=0,blocks=0,d=.16):
    with at(x,y,z,rz):
        plate(0,0,0,arch(0,0,w+.42,h+.24,pt),[],d,frame); plate(0,-.06,0,arch(0,0,w,h,pt),[],d,c)
        for i in(-1,0,1): box(i*w*.25,-.145,.03,.035,.02,h*(.78 if i else .93),tint(c,.62),0)
        ball(w*.3,-.2,h*.43,.075,'#F2B63C',lw=.7)
        for k in(.2,.66): box(-w*.12,-.15,h*k,w*.62,.04,.09,'#3B2A20',.3)
def marks(w,h,c,n,seed=1,y=0,avoid=lambda x,z:False,sz=(.42,.22)):
    """the cartoon shorthand for a stone wall: a few stones, in twos and threes"""
    q=random.Random(seed); used=[]
    for _ in range(n*4):
        if n<=0: break
        x,z=q.uniform(-w/2+.35,w/2-.35),q.uniform(.15,h-.35)
        if avoid(x,z) or any(abs(x-a)<sz[0]*2.3 and abs(z-b)<sz[1]*2.6 for a,b in used): continue
        used.append((x,z)); n-=1; row=sz[1]+.05
        for a,b in((0,0),(sz[0]*.62,row),(sz[0]*1.1,0))[:q.choice((1,2,2,3))]:
            X=x+a; 
            if abs(X)<w/2-sz[0]*.5 and z+b<h-.2 and not avoid(X,z+b): box(X,y-.02,z+b,sz[0]*q.uniform(.75,1.1),.06,sz[1],c,.45)
def lantern(x,y,z,s=1,frame='#3B2A20',g='#FFE08A'):
    with at(x,y,z,k=s):
        box(0,0,0,.34,.34,.07,frame); box(0,0,.07,.24,.24,.32,g,.8,1.6); lathe(0,0,.38,[(.27,0),(.05,.2),(.04,.27)],frame,4,smooth=False)
def barrel(x,y,s=1,c='#9A6234'):
    with at(x,y,0,k=s):
        lathe(0,0,0,[(.36,0),(.44,.25),(.46,.5),(.44,.75),(.36,1.0)],c,24); cyl(0,0,.97,.33,.05,tint(c,.75),lw=.6)
        for z,r in((.17,.43),(.73,.455)): cyl(0,0,z,r,.1,'#4A3A34',lw=.6)
def bush(x,y,z,r,c='#5E8A3A',seed=1,k=9):
    q=random.Random(seed); i=newid(); ball(x,y,z+r*.3,r*.95,tint(c,.8),(1,.8,1),id=i,lw=.6)
    for a in range(34):
        t=q.uniform(0,6.283); e=q.uniform(-.1,1.4); ball(x+r*.95*math.cos(t)*math.cos(e),y+r*.8*math.sin(t)*math.cos(e),z+r*.3+r*.95*math.sin(e),r*q.uniform(.2,.3),tint(c,q.choice((1,1,1.1,.9))),(1.1,.9,.8),lw=.6)
def person(x,y,z=0,rz=0,k=1,kind='trav',hs=1.0,turn=0):
    """hs: head size against the body"""
    L=kind if isinstance(kind,dict) else {}; nour=kind=='nour'; skin='#A5663E' if nour else '#F0B884'; coat='#34489A' if nour else '#2A8C96'; coat=L.get('coat',coat); skin=L.get('skin',skin); dark=tint(coat,.72); gold='#F0B13C'
    with at(x,y,z,rz,k):
        if nour:
            lathe(0,0,.03,[(.44,0),(.46,.05),(.37,.55),(.29,.98),(.31,1.2),(.24,1.42),(.12,1.5)],coat,32,s=(1,.8,1)); lathe(0,0,.04,[(.455,0),(.465,.04),(.45,.13),(.44,.13)],gold,32,s=(1,.8,1),lw=.6)
            box(0,-.31,.15,.09,.1,.88,gold,.5,rx=5); lathe(0,0,.98,[(.3,0),(.325,.05),(.31,.12)],gold,32,s=(1,.8,1),lw=.7)
            for s in(-1,1): ball(s*.16,-.3,.07,.12,'#5A3520',(1,1.5,.65))
        else:
            for s in(-1,1): tube([(s*.15,0,.1),(s*.15,0,.62)],.12,'#4A5A8C',n=16); ball(s*.16,-.09,.1,.16,'#5A3520',(1,1.5,.75)); cyl(s*.15,0,.1,.15,.26,'#5A3520',r2=.165,n=20); cyl(s*.15,0,.32,.185,.09,'#8A5530',lw=.6,n=20)
            lathe(0,0,.55,[(.4,0),(.33,.32),(.3,.45),(.33,.65),(.3,.82),(.13,.94)],coat,32,s=(1,.75,1)); lathe(0,0,.555,[(.405,0),(.41,.02),(.395,.09),(.38,.09)],gold,32,s=(1,.75,1),lw=.6)
            lathe(0,0,.96,[(.315,0),(.335,.03),(.32,.12)],'#7A4A28',32,s=(1,.78,1),lw=.7); box(0,-.27,.97,.13,.05,.11,gold,.6)
            tube([(-.27,-.12,1.42),(-.08,-.29,1.2),(.2,-.29,1.0),(.36,-.1,.86)],.04,'#7A4A28',lw=.6); box(.4,-.06,.6,.2,.36,.3,'#8A5530',rz=8); box(.41,-.07,.76,.23,.39,.15,'#A5683A',.7,rz=8)
        for s in(-1,1):
            a=(26 if (nour and s<0) else 10); X=s*.31; hx=X+s*math.sin(R(a))*.62; hz=1.34-math.cos(R(a))*.6; i=newid(); ball(X,0,1.33,.13,coat,id=i); tube([(X,0,1.33),((X+hx)/2+s*.03,0,(1.33+hz)/2),(hx,-.07,hz)],.12,coat,.105,n=16,id=i); cyl(hx,-.07,hz-.03,.125,.09,gold if nour else dark,lw=.6,n=16); ball(hx+s*.01,-.09,hz-.1,.105,skin)
        cyl(0,0,1.44,.1,.14,skin,lw=.5,n=16); lathe(0,0,1.44,[(.17,0),(.2,.04),(.15,.12)],gold if nour else '#F3E3BE',28,s=(1,.85,1),lw=.7)
        with at(0,-.02,1.52,turn,hs):
            hi=newid(); ball(0,0,.42,.42,skin,(.95,.9,1),id=hi)
            for s in(-1,1):
                ball(s*.4,.02,.38,.085,skin,(.6,1,1.15)); ball(s*.145,-.355,.42,.05,'#2A1A12',(.85,.5,1.35),lw=0); ball(s*.13,-.385,.455,.016,'#FFFFFF',lw=0,em=1); ball(s*.25,-.32,.29,.07,mixc(skin,'#E2553F',.45),(1,.35,.65),lw=0)
                tube([(s*.09,-.37,.575),(s*.16,-.36,.595),(s*.23,-.325,.545)],.02,'#8C8690' if nour else '#4A2A18',lw=0)
            ball(0,-.405,.34,.055,tint(skin,.92),(1,.8,.8),lw=.35); tube(curve(lambda t:(-.1+.2*t,-.365-.02*math.sin(t*3.14),.235-.035*math.sin(t*3.14)),8),.014,'#5A2418',lw=0)
            hc=L.get('hair','#C9C4CE' if nour else '#6A3D20'); h=newid()
            ball(0,.05,.47,.455,hc,(1,.98,1),(-24,0,0),cut=.1,id=h); ball(0,.12,.4,.43,hc,(1,.85,1),id=h) 
            if L.get('hat'): lathe(0,.03,.62,[(.62,0),(.6,.05),(.4,.1),(.36,.34),(.02,.44)],L['hat'],28)
            elif L.get('bun'): ball(0,.22,.95,.2,hc,id=h)
            elif nour: ball(0,.1,.98,.19,hc,(1.05,1,.85)); lathe(0,.09,.87,[(.13,0),(.17,.03),(.13,.07)],'#34489A',20,lw=.6)
            else:
                for a,b,c_,r,t in((-.27,-.25,.66,.15,30),(-.08,-.33,.72,.15,12),(.13,-.32,.73,.15,-10),(.3,-.2,.66,.14,-32)): ball(a,b,c_,r,hc,(1.25,.6,.62),(0,t,0),id=h)
                tube([(.02,0,.9),(.06,-.03,1.02),(.14,-.04,1.05)],.05,hc,.01,id=h)
        if nour:
            tube([(-.66,-.16,0),(-.64,-.14,2.1)],.045,'#8A5530'); tube(curve(lambda t:(-.64-.17*(1-math.cos(t*3.4)),-.14,2.1+.22*math.sin(t*3.4)),10),.04,gold); lantern(-.97,-.14,1.5,1.0)
def compass(x,y,r,rz=0):
    with at(x,y,0,rz):
        cyl(0,0,.0,r,.1,'#E9A93A',n=72); cyl(0,0,.09,r*.91,.03,'#F0D9A6',n=72,lw=.7)
        for i in range(8):
            L=r*(.84 if i%2==0 else .5); w=r*(.13 if i%2==0 else .1)
            with at(0,0,.13,45*i):
                add([(0,0,.01),(0,L,.0),(w,w*1.1,.0)],[(2,1,0)],'#1F6E78' if i%2==0 else '#C2503A',.6); add([(0,0,.01),(0,L,0),(-w,w*1.1,0)],[(0,1,2)],'#F0B13C',.6)
_sl=[]
def slab(x,y,rx,ry,c,seed,lw=.55,z=.02):
    if any(abs(x-a)<(rx+c_)*1.04 and abs(y-b)<(ry+d_)*1.02 for a,b,c_,d_ in _sl): return
    _sl.append((x,y,rx,ry))
    q=random.Random(seed); n=14; pts=[(math.cos(6.283*i/n)*rx*q.uniform(.88,1.06),math.sin(6.283*i/n)*ry*q.uniform(.9,1.05)) for i in range(n)]
    with at(x,y,z,q.uniform(-12,12)): add([(a,b,.045) for a,b in pts]+[(a*1.06,b*1.06,0) for a,b in pts],[tuple(range(n))]+[(i+n,(i+1)%n+n,(i+1)%n,i) for i in range(n)],c,lw)
class Cam:
    def __init__(s,h=9,p=13,lens=32,ortho=0): s.h,s.p,s.o=h,p,ortho; s.f=W/36*lens
    def G(s,px,py,z=0):
        c,k=math.cos(R(s.p)),math.sin(R(s.p))
        if s.o: u=s.o/W; return ((px-W/2)*u,((H/2-py)*u-z*c)/k)
        u=(px-W/2)/s.f; v=(H/2-py)/s.f; t=(z-s.h)/(-k+v*c); return (u*t,(c+v*k)*t)
    def at(s,px,py,rz=0,k=1,warp=None): x,y=s.G(px,py); return at(x,y,0,rz,k,warp=warp)
    def px(s,p):
        c,k=math.cos(R(s.p)),math.sin(R(s.p)); x,y,z=p
        if s.o: u=W/s.o; return (W/2+x*u,H/2-(y*k+z*c)*u)
        z-=s.h; d=y*c-z*k; return (W/2+x/d*s.f,H/2-(y*k+z*c)/d*s.f)
    def shoot(s,out,sunv,ss=2):
        bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene; vl=bpy.context.view_layer
        me=bpy.data.meshes.new('m'); me.from_pydata(V,[],F); o=bpy.data.objects.new('o',me); sc.collection.objects.link(o)
        me.polygons.foreach_set('use_smooth',FS); me.set_sharp_from_angle(angle=R(50))
        a=me.attributes.new('c','FLOAT_VECTOR','FACE'); a.data.foreach_set('vector',np.array(FC,'f').ravel()); b=me.attributes.new('d','FLOAT_VECTOR','FACE'); b.data.foreach_set('vector',np.stack([np.array(FI)/1000,FL,FE],1).astype('f').ravel())
        m=bpy.data.materials.new('m'); m.use_nodes=True; nt=m.node_tree
        for n in('c','d'):
            q=nt.nodes.new('ShaderNodeAttribute'); q.attribute_name=n; w=nt.nodes.new('ShaderNodeOutputAOV'); w.aov_name=n; nt.links.new(q.outputs['Vector'],w.inputs[0]); z=vl.aovs.add(); z.name=n; z.type='COLOR'
        me.materials.append(m); vl.use_pass_normal=vl.use_pass_z=vl.use_pass_diffuse_direct=vl.use_pass_position=True
        l=bpy.data.lights.new('s','SUN'); l.energy=math.pi; l.angle=0; lo=bpy.data.objects.new('s',l); sc.collection.objects.link(lo); lo.rotation_euler=(-Vector(sunv)).to_track_quat('-Z','Y').to_euler()
        c=bpy.data.cameras.new('c'); co=bpy.data.objects.new('c',c); sc.collection.objects.link(co); sc.camera=co; c.clip_end=900; co.rotation_euler=(R(90-s.p),0,0)
        if s.o: c.type='ORTHO'; c.sensor_fit='HORIZONTAL'; c.ortho_scale=s.o; k=200; co.location=(0,-k*math.cos(R(s.p)),k*math.sin(R(s.p)))
        else: c.lens=s.f*36/W; co.location=(0,0,s.h)
        r=sc.render; r.engine='CYCLES'; cy=sc.cycles; cy.device='CPU'; cy.samples=1; cy.use_denoising=False; cy.use_adaptive_sampling=False; cy.filter_width=.01; cy.max_bounces=0; r.film_transparent=True
        r.resolution_x=W*ss; r.resolution_y=H*ss
        try: r.image_settings.media_type='MULTI_LAYER_IMAGE'
        except Exception: pass
        r.image_settings.file_format='OPEN_EXR_MULTILAYER'; r.image_settings.color_depth='32'; r.filepath=out; bpy.ops.render.render(write_still=True)
