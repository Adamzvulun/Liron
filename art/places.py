from toon import *
import toon
def house(o):
    """stone below, plaster and beams above. o: shape and colors"""
    w,d,h1,h2,rise,ov=o['house']; pl,st,wd,rf,sh,dr,gl=o['plaster'],o['stone'],o['beam'],o['roof'],o['shutter'],o['door'],o['glass']; W2=w+.5; z=h1+.2; h=z+h2
    box(0,d/2,0,w,d,h1,st); 
    marks(w,h1,tint(st,.87),7,3,0,lambda x,z:abs(x)<1.05 or abs(abs(x)-w*.34)<.65 and .5<z<2)
    for s in(-1,1):
        with at(s*w/2,d/2,0,90*s): marks(d,h1,tint(st,.87),6,8+s,0,lambda x,z:abs(x)<.8 and .5<z<2)
    door(0,-.08,0,1.15,o.get('doorh',1.95),dr,tint(st,.75)); box(0,-.5,0,1.8,.8,.16,tint(st,.9))
    for s in(-1,1): window(s*w*.34,-.06,.95,.66,.85,gl,wd,fl=('#E2553F','#F7D05A') if s<0 else ('#F7D05A','#F3E3EE'))
    for s in(-1,1): window(s*(w/2+.06),d/2,.95,.7,.9,gl,wd,rz=90*s)
    box(0,d/2-.02,h1,W2+.1,d+.55,.24,wd); y=-.26; box(0,d/2,z,W2,d+.5,h2,pl)
    B=.2
    def frame(L,mid=True):
        box(0,-.02,z+h2-.18,L,.1,.2,wd)
        for X in(-L/2+B/2,L/2-B/2): box(X,-.02,z,B,.12,h2,wd)
        if mid:
            for X in(-L*.165,L*.165): box(X,-.02,z,B*.85,.1,h2,wd)
        for s in(-1,1): beam((s*L*.45,-.02,z+.05),(s*L*.2,-.02,z+h2*.36),B*.85,wd,.09)
        box(0,-.02,z+h2*.38,L,.1,B*.8,wd)
    with at(0,y): frame(W2)
    for s in(-1,1):
        with at(s*W2/2,d/2,0,90*s): frame(d+.5,False)
    for s in(-1,1): window(s*W2*.33,y-.08,z+h2*.5,.66,h2*.38,gl,wd,sh,arched=False,fl=('#E2553F','#F7D05A') if s>0 else None)
    window(0,y-.08,z+h2*.5,.6,h2*.38,gl,wd)
    for s in(-1,1): window(s*(W2/2+.08),d/2,z+h2*.5,.7,h2*.38,gl,wd,sh,arched=False,rz=90*s)
    for yy in(y+.06,d+.2): plate(0,yy,h,[(-W2/2,0),(W2/2,0),(0,rise)],[],.12,pl)
    for s in(-1,1): beam((s*W2*.3,y-.03,h),(s*.0,y-.03,h+rise*.52),B*.85,wd,.09)
    box(0,y-.03,h+rise*.5,B*.85,.09,rise*.45,wd)
    cyl(0,y+.06,h+rise*.33,.46,.18,wd,rot=(90,0,0),n=36); cyl(0,y-.1,h+rise*.33,.34,.06,gl,rot=(90,0,0),n=36,em=1,lw=.7); box(0,y-.18,h+rise*.33-.34,.07,.03,.68,wd,0); box(0,y-.18,h+rise*.33-.035,.68,.03,.07,wd,0)
    cx,cy,cz=W2*.25,d*.62,h+rise*.25
    with at(cx,cy,cz): box(0,0,0,.85,.85,rise*.72,st); box(0,0,rise*.72,1.08,1.08,.2,tint(st,.85)); cyl(0,0,rise*.72+.2,.22,.36,'#C4603F')
    gable(W2,d+.3,h+.17,rise,rf,wd,ov,o.get('rows',6),o.get('tw',.62),o.get('sag',0),o.get('round',1))
    beam((-1.0,-.05,2.3),(-1.0,-.62,2.3),.09,'#3B2A20'); lantern(-1.0,-.6,1.68,1.0)
    return cx,cy,cz+rise*.72+.56   # the mouth of the chimney's pot
def tower(o):
    st=o['tstone']; r0,r1,H,lr=o['tower']; rf=o['troof']; wd=o['beam']; gl=o['glass']; rr=lambda z:r0+(r1-r0)*(z/H)**.75
    lathe(0,0,0,[(r0+.28,0),(r0+.28,.28),(r0+.1,.4)],tint(st,.86)); lathe(0,0,.1,[(rr(H*i/10),H*i/10) for i in range(11)],st,48); q=random.Random(6)
    used=[]
    for i in range(o.get('tmarks',26)*3):
        a=q.uniform(180,345); z=q.uniform(.7,H-1.2); 
        if len(used)>=o.get('tmarks',26)*.5 or any(abs(a-b)<48 and abs(z-c)<.95 for b,c in used): continue
        if abs(a-270)<28 and(z<3 or abs(z-H*.5)<1.0 or abs(z-H*.78)<.9): continue
        used.append((a,z))
        for da,dz in((0,0),(15,.31),(26,0))[:q.choice((1,2,3))]:
            A=a+da; zz=z+dz; box(rr(zz)*math.cos(R(A)),rr(zz)*math.sin(R(A)),zz,.5*q.uniform(.8,1.1),.08,.26,tint(st,.87),.45,rz=A+90)
    door(0,-r0-.0,.1,1.05,2.1,o['door'],tint(st,.72)); box(0,-r0-.5,0,1.6,.8,.16,tint(st,.9))
    for z in(H*.47,H*.76): window(0,-rr(z)-.0,z,.5,.95,gl,wd,d=.2)
    lathe(0,0,H-.25,[(r1+.02,0),(lr*1.38,.4),(lr*1.38,.62),(lr*1.2,.62)],tint(st,.93)); 
    for i in range(14): a=2*math.pi*i/14; cyl(lr*1.28*math.cos(a),lr*1.28*math.sin(a),H+.35,.055,.55,wd,n=8,lw=.6)
    lathe(0,0,H+.88,[(lr*1.24,0),(lr*1.33,0),(lr*1.33,.1),(lr*1.24,.1)],'#E9A93A',lw=.8)
    z=H+.35; cyl(0,0,z,lr*.93,.4,wd,n=8,smooth=False); cyl(0,0,z+.4,lr*.84,1.55,'#FFD98A',n=8,em=1.8,smooth=False,lw=.6); 
    for i in range(8): a=2*math.pi*(i+.5)/8; beam((lr*.9*math.cos(a),lr*.9*math.sin(a),z+.3),(lr*.9*math.cos(a),lr*.9*math.sin(a),z+2),.15,wd)
    lathe(0,0,z+1.1,[(lr*.88,0),(lr*.88,.1)],wd,8,smooth=False,lw=.4)
    z+=1.95; n=8; pr=o['tprof']; 
    for (a0,z0),(a1,z1) in zip(pr,pr[1:]):
        for i in range(n):
            a,b=R(45*i+22.5),R(45*i+67.5); roof((a0*math.cos(a),a0*math.sin(a),z+z0),(a0*math.cos(b),a0*math.sin(b),z+z0),(a1*math.cos(b),a1*math.sin(b),z+z1),(a1*math.cos(a),a1*math.sin(a),z+z1),rf,max(2,round(math.hypot(a0-a1,z1-z0)/.42)),.62,thick=.08,odd=.1,round_=o.get('round',1))
    top=z+pr[-1][1]; tube([(0,0,top-.1),(0,0,top+1.05)],.06,'#3B2A20'); ball(0,0,top+.18,.17,'#F0B13C'); ball(0,0,top+1.1,.15,'#F2683C',em=1.5); add([(.04,0,top+.95),(.04,0,top+.35),(.95,0,top+.62)],[(0,1,2),(2,1,0)],'#F0B13C')
    for i in range(16): t=i/15; a=R(306+9*math.sin(i*1.3)); zz=.2+t*3.6; r=rr(zz)+.08; ball(r*math.cos(a),r*math.sin(a),zz,.27-.09*t,'#5E8A3A' if i%3 else '#76A046',(1,.6,.85),(0,0,36),lw=.6)
def dome(x,y,z,r,c,o):
    f=lambda u:(max(.003,r*(1.02*math.cos(u*math.pi/2)**.75*(1+o.get('onion',.12)*math.sin(u*math.pi)))),r*o.get('domeh',1.25)*math.sin(u*math.pi/2)); cyl(x,y,z,r*1.02,r*.5,o['sand'],n=8,smooth=False); lathe(x,y,z+r*.46,[(r*1.12,0),(r*1.12,.12)],tint(o['sand'],1.06)); Z=z+r*.46+.1
    lathe(x,y,Z,[f(i/16) for i in range(17)],c,48)
    for i in range(8): a=R(45*i+22); tube([(x+(q[0]+.0)*math.cos(a),y+q[0]*math.sin(a),Z+q[1]) for q in(f(k/10) for k in range(10))],.045*r+.012,tint(c,.68),lw=.3)
    h=f(1)[1]; tube([(x,y,Z+h-.05),(x,y,Z+h+.75*r**.5)],.05,'#F0B13C',.02); ball(x,y,Z+h+.12,.14*r**.5,'#F0B13C')
def awning(x,y,z,w,d,drop,c1,c2,n=6,rz=0):
    with at(x,y,z,rz):
        for i in range(n):
            a=-w/2+w*i/n; b=a+w/n; m=(a+b)/2; c=c1 if i%2 else c2; v=[(a,0,0),(b,0,0)]+[(X,-d*t,-drop*t-.09*math.sin(3.14*t)) for t in(.33,.66,1) for X in(a,b)]; e=-drop
            q=6; fr=[(a+(b-a)*k/q,-d-.02,e-.12-.2*math.sin(math.pi*k/q)) for k in range(q+1)]; k=len(v); add(v+[(a,-d-.02,e),(b,-d-.02,e)]+fr,[(1,0,2,3),(3,2,4,5),(5,4,6,7),(k,)+tuple(range(k+2,k+3+q))+(k+1,)],c,.8)
def khan(o):
    W2,D,hh,pw,ph,gw,gh=o['khan']; s0=o['sand']; pt=o.get('pt',.3); rd=o['dome']; gl=o['glass']; wd=o['beam']
    sx0=(W2/2+pw/2)/2; sw=(W2-pw)/2
    box(0,D/2+.25,0,W2,D-.5,hh,s0); plate(0,.05,0,rect(0,0,W2,hh),[arch(s*sx0,.02,sw*.56,2.3,pt) for s in(-1,1)]+[arch(0,.02,gw+.24,gh+.12,pt)],.5,s0)
    for s in(-1,1):
        x=s*sx0; plate(x,.24,0,arch(0,0,sw*.56,2.3,pt),[],.06,'#F0A24A',em=.8,lw=0); box(x,-.15,0,sw*.56,.6,.8,'#8A5530')
        for i in range(4): 
            if s<0: lathe(x-.55+.37*i,-.2,.8,[(.07,0),(.17,.12),(.15,.26),(.06,.36),(.1,.44)],['#2A8C96','#C2503A','#F0B13C','#6A4A94'][i],20,lw=.7)
            else: ball(x-.55+.37*i,-.2,.94,.18,['#F0932E','#D24A38','#F0B13C','#7C9A3C'][i],lw=.7)
        awning(x,-.2,2.75,sw*.82,1.0,.5,'#FBEFD2',rd,6)
        for xx in(x-sw*.24,x+sw*.24):
            plate(xx,-.2,hh-1.62,arch(0,-.1,.98,1.42,pt),[],.12,tint(s0,.84)); plate(xx,-.25,hh-1.62,arch(0,0,.74,1.2,pt),[],.1,o.get('lattice','#F2B45A'),em=.7,lw=.7)
            for k in range(-2,3):
                for t in(-1,1):
                    X=lambda u:max(-.33,min(.33,u)); beam((-.33+xx,-.32,hh-1.15+k*.27-.3*t),(.33+xx,-.32,hh-1.15+k*.27+.3*t),.055,wd,.03,lw=0) if abs(k)<2 else None
        box(x,-.24,hh-2.18,sw*.99,.12,.34,o['tile'],.8)
        for i in range(5): X=x-sw*.4+sw*.2*i; add([(X-.16,-.32,hh-2.01),(X,-.32,hh-2.15),(X+.16,-.32,hh-2.01),(X,-.32,hh-1.87)],[(0,1,2,3)],'#F7D05A' if i%2 else rd,.4)
    for s in(-1,1) if o.get('side') else ():
        with at(s*W2/2,D/2,0,90*s):
            for X in(-D*.24,D*.24): plate(X,-.03,.0,arch(0,0,1.15,2.3,pt),[],.12,tint(s0,.82)); plate(X,-.07,0,arch(0,0,.9,2.1,pt),[],.1,mixc(wd,'#6A3A50',.4),lw=.7); plate(X,-.03,hh-1.6,arch(0,0,.7,1.1,pt),[],.12,o.get('lattice','#F2B45A'),em=.7)
    # portal
    g=arch(0,.02,gw,gh,pt); plate(0,-.35,0,rect(0,0,pw,ph),[g],1.0,mixc(s0,'#FFFFFF',.12),inside=mixc(s0,'#E08A4A',.5)); plate(0,.44,0,arch(0,0,gw*1.1,gh*1.03,pt),[],.05,'#FFBE5C',em=.8,lw=0); plate(0,.4,0,arch(0,0,gw*.78,gh*.78,pt),[],.05,'#FFD27A',em=.9,lw=0); plate(0,.36,0,arch(0,0,gw*.5,gh*.55,pt),[],.05,'#FFEDB8',em=1.1,lw=0)
    N=13; cxz=[(p[0],p[1]) for p in arch(0,0,gw+.44,gh+.22,pt)[::-1]]; cin=[(p[0],p[1]) for p in arch(0,0,gw,gh,pt)[::-1]]
    for i in range(1,len(cxz)-2,2):
        a,b,c,d_=cxz[i],cxz[i+2] if i+2<len(cxz) else cxz[-1],cin[min(i+2,len(cin)-1)],cin[i]; add([(p[0],-.9,p[1]) for p in(a,d_,c,b)],[(0,1,2,3)],rd if (i//2)%2 else '#F7E2B4',.6)
    for s in(-1,1):
        for k in range(5): zz=gh-gw/2*(1+pt); box(s*(gw/2+.11),-.88,zz*k/5,.22,.06,zz/5,rd if k%2 else '#F7E2B4',.6)
        lantern(s*(pw/2-.32),-1.05,gh*.62,1.25)
    box(0,-.35,ph,pw+.35,1.25,.24,tint(s0,1.05)); 
    m=max(5,int(pw/.62))|1
    for i in range(m): plate(-pw/2+pw*(i+.5)/m,-.8,ph+.24,[(-.2,0),(.2,0),(.2,.24),(0,.46),(-.2,.24)],[],.2,tint(s0,1.05),.8)
    for s in(-1,1):
        k=max(3,int(sw/.62))
        for i in range(k): plate(s*(pw/2+sw*(i+.5)/k),-.1,hh,[(-.2,0),(.2,0),(.2,.22),(0,.44),(-.2,.22)],[],.22,s0,.8)
        k=int(D/.65)
        for i in range(k if o.get('side') else 0): plate(s*(W2/2-.12),.1+(D-.3)*(i+.5)/k,hh,[(-.2,0),(.2,0),(.2,.22),(0,.44),(-.2,.22)],[],.22,s0,.8,rz=90)
    box(0,-.35,0,pw+.2,1.3,.12,tint(s0,.85)); dr=o['domes']; dome(0,D*.4,hh,dr[0],rd,o)
    for s in(-1,1): dome(s*W2*.36,D*.5,hh,dr[1],rd,o)
def board(o):
    wd,rf=o['beam'],o['roof2']
    for s in(-1,1): box(s*.9,0,0,.2,.2,2.3,wd)
    box(0,0,.85,1.7,.14,1.35,'#C08A4E'); q=random.Random(2)
    for x,z in((-.42,1.55),(.4,1.58),(-.42,.95),(.4,.98)): box(x,-.1,z,.6,.03,.5,'#FBEFD2',.7,ry=q.uniform(-6,6)); [box(x+.0,-.13,z+.12+.11*i,.4,.02,.035,'#8A6A4A',0) for i in range(3)]; ball(x,-.16,z+.48,.05,'#D24A38',lw=.4)
    with at(0,-.0,2.2,90): gable(1.0,2.0,-.0,.62,rf,wd,.3,3,.55,0,o.get('round',1)) if 0 else None
    for s in(-1,1): roof((-1.35*s,-.62*s,2.15),(1.35*s,-.62*s,2.15),(1.25*s,0,2.85),(-1.25*s,0,2.85),rf,3,.55,thick=.1,round_=o.get('round',1))
    tube([(-1.3,0,2.9),(1.3,0,2.9)],.11,tint(rf,.86))
def stall(o,c2,goods=0,w=3.6):
    wd=o['beam']
    for s in(-1,1): box(s*w/2,0,0,.17,.17,2.6,wd); box(s*w/2,1.5,0,.17,.17,3.1,wd)
    box(0,.6,0,w,1.2,.95,'#B0733E')
    for i in range(1,7): box(-w/2+w*i/7,-.01,.05,.04,.03,.85,'#7A4A28',0)
    box(0,.55,.95,w+.35,1.5,.16,'#C98A4C'); awning(0,1.6,3.25,w+.8,2.2,.7,'#FBEFD2',c2,9)
    if goods==0:
        box(-1.1,.3,1.1,1.15,.8,.2,'#8A5530')
        for r in range(3):
            for i in range(5-r): ball(-1.5+.2*i+.1*r,.12+.05*r,1.38+.17*r,.12,'#F0932E',lw=.6)
        ball(.2,.4,1.62,.4,'#2FA0AC'); ball(.07,.05,1.78,.08,'#D8F4F0',(1.2,.4,.8),lw=0,em=1); lathe(.2,.4,1.1,[(.28,0),(.22,.12),(.14,.18)],'#F0B13C',24)
        for i,c in enumerate(('#D24A38','#F0B13C','#6A4A94')): box(1.2,.4,1.11+i*.15,.85-.08*i,.6,.15,c,.8,rz=5*i-4)
    else:
        for i,c in enumerate(('#D24A38','#F0B13C','#6A4A94','#2A8C96')): box(-w*.36+w*.24*i,.4,1.11,.6,.7,.4,c,.8,rz=4*i-6)
    for s in(-1,1): lantern(s*(w/2-.35),-.05,1.75,1.0)
def plot(o):
    wd='#A86E3C'; add([(-1.15,.05,.03),(1.15,.05,.03),(1.15,1.5,.03),(-1.15,1.5,.03)],[(0,1,2,3)],o['soil'],.8)
    for i in range(5): ball(-.8+.4*i,.45+.5*(i%2),.03,.17,tint(o['soil'],.85),(1.3,.8,.5),lw=.4)
    P=[(-1.15,.05),(1.15,.05),(1.15,1.5),(-1.15,1.5)]
    for x,y in P: box(x,y,0,.16,.16,.85,wd)
    for (a,b),(c,d) in zip(P,P[1:]+P[:1]): tube(curve(lambda t:(a+(c-a)*t,b+(d-b)*t,.68-.2*math.sin(t*3.14)),8),.035,'#F3E3BE',lw=.6)
    box(0,.8,0,.16,.14,1.6,wd); box(0,.7,1.05,1.35,.1,.6,'#D09A5A')
def cottage(o,rf,w=3,d=3,h=2.6,rise=1.9,flat=False,pl=None):
    pl=pl or o['plaster']; wd=o['beam']; gl=o['glass']
    box(0,d/2,0,w,d,h,pl)
    if flat:
        box(0,d/2,h,w+.25,d+.25,.22,tint(pl,1.05)); lathe(0,d/2,h+.2,[(w*.36,0),(w*.38,.3),(w*.3,.75),(w*.15,1.05),(.01,1.2)],rf,28)
    else:
        plate(0,.05,h,[(-w/2,0),(w/2,0),(0,rise)],[],.1,pl); plate(0,d-.05,h,[(-w/2,0),(w/2,0),(0,rise)],[],.1,pl); gable(w,d,h,rise,rf,wd,.3,4,.75,o.get('sag',0)*.6,o.get('round',1),.12)
        for X in(-w/2+.09,w/2-.09): box(X,-.02,0,.18,.08,h,wd,.7)
        box(0,-.02,h-.1,w,.08,.18,wd,.7); box(0,-.02,h*.48,w,.08,.15,wd,.7)
    for X in(-w*.24,w*.24): window(X,-.05,h*.58,.5,.7,gl,wd,bars=False,sill=False)
    plate(0,-.05,0,arch(0,0,.75,1.25),[],.08,o['door'],.8); window(w/2+.04,d/2,h*.55,.5,.7,gl,wd,bars=False,sill=False,rz=90); window(-w/2-.04,d/2,h*.55,.5,.7,gl,wd,bars=False,sill=False,rz=-90)
def arena(o,r=8.5,floors=3,hf=1.9):
    s0=o['arena']
    for f in range(floors):
        z=f*hf; rr=r-.12*f; cyl(0,0,z,rr,hf,s0,n=72); lathe(0,0,z+hf-.22,[(rr+.02,0),(rr+.22,0),(rr+.22,.22),(rr-.8,.28),(rr-.8,-1.2),(.01,-1.2)],tint(s0,1.07),72); n=26
        for i in range(n):
            a=360*(i+.5)/n; plate(rr*math.cos(R(a)),rr*math.sin(R(a)),z,arch(0,.25 if f else 0,1.0,1.35 if f else 1.45),[],.12,tint(s0,.6),.7,rz=a+90)
    cyl(0,0,floors*hf-.02,r-1.6,.05,tint(s0,.86),n=60)
    for i in range(9): a=R(190+160*i/8); x,y,z=(r-.5)*math.cos(a),(r-.5)*math.sin(a),floors*hf; tube([(x,y,z),(x,y,z+1.7)],.07,o['beam']); add([(x,y,z+1.7),(x,y,z+1.0),(x+1.0,y,z+1.35)],[(0,1,2),(2,1,0)],['#D24A38','#2A8C96','#F0B13C'][i%3])
def palm(h=5):
    for i in range(11): t=i/10; lathe(-.55*t*t+.15*t,0,h*t,[(.17-.03*t,0),(.25-.06*t,h/11)],'#A86E3C',14,lw=.7)
    for i in range(9):
        a=40*i+10; L=2.0+.25*(i%2); dr=1.0+.35*(i%3); wv=.33; v=[];f=[]; K=9
        for k in range(K+1): t=k/K; ww=wv*math.sin(min(1,t*1.15+.12)*3.0)+.02; zc=.75*math.sin(t*2.1)-dr*t*t; v+=[(L*t,-ww*(1 if k%2 else .72),zc-.16),(L*t,0,zc),(L*t,ww*(1 if k%2 else .72),zc-.16)]
        for k in range(K): f+=[(3*k,3*k+3,3*k+4,3*k+1),(3*k+1,3*k+4,3*k+5,3*k+2)]
        with at(-.42,0,h+.35,a): add(v+[(x,y,z-.03) for x,y,z in v],f+[tuple(reversed([q+len(v) for q in g])) for g in f],'#4F8A3E' if i%2 else '#66A048',.8)
    for i in range(3): ball(-.42+.2*math.cos(i*2.1),-.2+.12*math.sin(i*2.1),h+.12,.16,'#8A5530',lw=.7)
def cypress(h=3.2,c='#4F7E46'): cyl(0,0,0,.12,.5,'#8A5530'); lathe(0,0,.35,[(.1,0),(.52,.35),(.6,h*.3),(.42,h*.65),(.15,h*.93),(.01,h)],c,20)
