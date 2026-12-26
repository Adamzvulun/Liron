"""The rare things, three sets of eight, and the scenes they are shown in. Fronts look to -y, as every piece's in art/corner/pieces."""
from kit import *
import market
STAR=lambda r,k=.42,n=5:[((r if i%2==0 else r*k)*math.sin(math.pi*i/n),(r if i%2==0 else r*k)*math.cos(math.pi*i/n)) for i in range(2*n)][::-1]
def diamonds(x0,x1,z,y,r,cs,n,lw=.3):
    for i in range(n): plate(x0+(x1-x0)*(i+.5)/n,y,z,[(-r,0),(0,-r),(r,0),(0,r)],[],.012,cs[i%len(cs)],lw)
def lattice(x,z,w,h,y,c,s=.17,t=.028):
    """crossed laths filling a frame w by h"""
    n=int((w+h)/s)+1
    for i in range(1,n):
        o=i*s
        for m in(-1,1):
            a,b=max(0,o-h),min(w,o); 
            if b-a>.02: beam((x+m*(a-w/2),y,z+o-a),(x+m*(b-w/2),y,z+o-b),t,c,.02,lw=.35)

# ======== A: grand furniture, the room itself changes
def fountain_():
    with at(0,0,0,22.5):
        for r,h,c in((1.32,.05,'#1F7C86'),(1.24,.07,'#F3E6CE')): FLAT(0,0,0,[(r,0),(r,h)],c,n=8,lw=.8)
    with at(0,0,.05,0,.86): fountain()
def canopy():
    w,d=3.1,3.2; V=VIOLET
    for x in(-1,1):
        for y in(-1,1): 
            box(x*w/2,y*d/2,0,.2,.2,.16,DARK); lathe(x*w/2,y*d/2,.16,[(.07,0),(.11,.2),(.07,.5),(.09,.9),(.06,1.4),(.09,1.9),(.06,2.45)],WOOD,12); 
    box(0,0,.16,w,d,.36,'#7A4A28'); box(0,0,.52,w-.1,d-.1,.26,CREAM); box(0,-.35,.56,w-.02,d-.72,.27,V); box(0,-d/2+.22,.565,w,.12,.275,GOLD,.6)
    for i in range(5): 
        for j in range(4): flat(STAR(.13,.45,4),.832,'#E9C46A',.2,.004,-1.1+.55*i,-1.15+.55*j)
    for s in(-1,1): box(s*.7,d/2-.42,.78,1.15,.6,.2,'#FFF6E2')
    plate(0,d/2-.05,.5,[(-w/2,0),(w/2,0),(w/2,1.0),(w*.25,1.25),(0,1.45),(-w*.25,1.25),(-w/2,1.0)],[],.12,WOOD); diamonds(-w/2+.2,w/2-.2,1.35,d/2-.13,.1,(PEARL,GOLD),9)
    for a,b in(((-w/2,-d/2),(w/2,-d/2)),((-w/2,d/2),(w/2,d/2)),((-w/2,-d/2),(-w/2,d/2)),((w/2,-d/2),(w/2,d/2))): beam((*a,2.66),(*b,2.66),.16,DARK)
    # the cloth roof, hung in a shallow tent, and a short fringe
    n=8
    for i in range(n): x0,x1=-w/2+w*i/n,-w/2+w*(i+1)/n; zz=lambda x:2.74+.34*(1-(2*x/w)**2); add([(x0,-d/2,zz(x0)),(x1,-d/2,zz(x1)),(x1,d/2,zz(x1)),(x0,d/2,zz(x0))],[(0,1,2,3)],tint(V,(1.08,.96)[i%2]),.4)
    for y in(-d/2,d/2): plate(0,y,0,[(-w/2,2.7),(w/2,2.7)]+[(x,2.735+.34*(1-(2*x/w)**2)) for x in [w/2-w*j/8 for j in range(9)]],[],.03,tint(V,.9),.6)
    for i in range(10): X=-w/2+w*(i+.5)/10; plate(X,-d/2-.1,2.3,[(-.15,.42),(-.15,.1),(0,0),(.15,.1),(.15,.42)],[],.02,(V,GOLD)[i%2],.6)
    for i in range(10): 
        with at(w/2+.1,-d/2+d*(i+.5)/10,2.3,90): plate(0,0,0,[(-.15,.42),(-.15,.1),(0,0),(.15,.1),(.15,.42)],[],.02,(V,GOLD)[i%2],.6)
    for x,y in((-w/2,-d/2),(w/2,-d/2),(w/2,d/2)): body.limb([(x,y,2.6),(x,y-.02,1.7),(x,y,1.25),(x,y,.7)],[.2,.15,.09,.17],tint(V,1.05),flat=.8); lathe(x,y,1.18,[(.14,0),(.14,.12)],GOLD,12,lw=.6)
def divan():
    """a long corner seat with embroidered cushions"""
    L,D=4.2,1.0
    def run(l,x,y,rz,open_=0):
        with at(x,y,0,rz):
            box(0,0,0,l,D,.2,DARK); plate(0,-D/2-.01,.03,rect(0,0,l-.1,.13),[],.02,WOOD,.6); box(0,0,.2,l,D,.34,'#A8382E')
            for i in range(int(l/.42)): box(-l/2+.21+.42*i,-D/2-.006,.2,.05,.02,.34,GOLD,0)
            quad(-l/2+.05,l/2-.05,-D/2+.06,D/2-.1,.543,'#C8453A',.5)
    run(L,0,.1,0); run(2.4,-L/2+.5,-1.6,90)
    def cush(x,y,rz,c,c2,s=.62):
        with at(x,y,.55,rz,1,-14): 
            body.loft([(0,s*.5,.13),(s*.45,s*.55,.17),(s*.9,s*.5,.12)],c,ch=.2); q_=plate(0,-.18,s*.45,[(-s*.3,0),(0,-s*.3),(s*.3,0),(0,s*.3)],[],.02,c2,.4); plate(0,-.2,s*.45,[(-s*.14,0),(0,-s*.14),(s*.14,0),(0,s*.14)],[],.02,c,.3)
    P_=[(TEAL,GOLD),(GOLD,'#A8382E'),(VIOLET,PEARL),(PEARL,'#A8382E'),(TEAL,PEARL),(GOLD,VIOLET)]
    for i in range(6): cush(-L/2+.5+.65*i,.36,0,*P_[i])
    for i in range(3): cush(-L/2+.24,-.75-.62*i,90,*P_[(i+2)%6])
    cyl(L/2-.18,-.1,.72,.17,.9,VIOLET,rot=(90,0,0),n=14)
def pearl():
    """a cabinet inlaid with mother-of-pearl, a mirror over it"""
    w,d=2.45,.72; c='#4A2C1C'
    for x in(-1,1): 
        for y in(-1,1): box(x*(w/2-.12),y*(d/2-.12),0,.14,.14,.2,'#2A1810')
    box(0,0,.18,w,d,1.05,c); box(0,0,1.23,w+.14,d+.12,.09,'#38200F')
    for r in range(3):
        for s in(-1,0,1):
            x=s*w/3; z=.27+.31*r; plate(x,-d/2-.02,z,rect(0,0,w/3-.07,.27),[],.03,'#5E3822',.7); plate(x,-d/2-.04,z+.135,[(-.3,0),(0,-.11),(.3,0),(0,.11)],[],.012,PEARL,.4); plate(x,-d/2-.05,z+.135,[(-.19,0),(0,-.07),(.19,0),(0,.07)],[],.012,'#5E3822',.3); ball(x,-d/2-.09,z+.135,.035,GOLD,lw=.4,n=10)
    for zz in(.21,1.17): diamonds(-w/2+.05,w/2-.05,zz,-d/2-.012,.035,(PEARL,'#D9A24A'),20,.15)
    for y in range(4): 
        with at(w/2+.012,-d/2+d*(y+.5)/4,0,90): plate(0,0,.72,[(-.08,0),(0,-.3),(.08,0),(0,.3)],[],.012,PEARL if y%2 else '#D9A24A',.3)
    o=arch(0,0,1.7,1.9,.3); plate(0,d/2-.16,1.32,o,[],.1,c); plate(0,d/2-.22,1.32,arch(0,.14,1.36,1.6,.3),[],.03,'#D9A24A',.5); plate(0,d/2-.245,1.32,arch(0,.18,1.26,1.5,.3),[],.02,'#CFE0D8',.5)
    for a,b_ in((-.35,.25),(.05,.55)): plate(0,d/2-.262,1.5,[(a,.3),(a+.1,.3),(a+.45,1.05),(a+.35,1.05)],[],.006,'#EAF3EC',0)
    for s in(-1,1): [plate(s*.765,d/2-.222,1.5+.24*i,[(-.045,0),(0,-.09),(.045,0),(0,.09)],[],.012,PEARL,.2) for i in range(4)]
    plate(0,d/2-.225,3.13,STAR(.09,.5,4),[],.02,PEARL,.3); candle(-.95,-.1,1.32,.2); jug(.95,-.08,1.32,TEAL,.85)
def lamptree(lit=True):
    """a brass stand with seven lamps of colored glass"""
    lathe(0,0,0,[(.42,0),(.42,.05),(.16,.13),(.06,.24),(.05,1.4),(.09,1.46),(.05,1.54),(.045,2.85),(.09,2.92),(.01,3.12)],GOLD,20); C=(RED,TEAL,EMBER,VIOLET,LEAF,'#C0587A',GOLD)
    def lamp(x,y,z,c,k=1):
        tube([(x,y,z+.5*k),(x,y,z+.74*k)],.012,GOLD,lw=.3); lathe(x,y,z,[(.02*k,-.05*k),(.09*k,0),(.19*k,.13*k),(.19*k,.24*k),(.1*k,.36*k)],c,10,em=.42,smooth=False); lathe(x,y,z+.34*k,[(.12*k,0),(.12*k,.05*k),(.03*k,.16*k)],GOLD,10,lw=.6); lathe(x,y,z+.17*k,[(.196*k,0),(.196*k,.035*k)],GOLD,10,lw=.4)
    for i in range(4):
        a=R(90*i+28); x,y=.78*math.cos(a),.78*math.sin(a); tube([(0,0,1.75),(x*.5,y*.5,1.62),(x*.9,y*.9,1.8),(x,y,2.02)],.032,GOLD,.02,lw=.6); lamp(x,y,1.2,C[i],1.05)
    for i in range(3):
        a=R(120*i-35); x,y=.52*math.cos(a),.52*math.sin(a); tube([(0,0,2.55),(x*.5,y*.5,2.46),(x*.9,y*.9,2.6),(x,y,2.78)],.028,GOLD,.02,lw=.6); lamp(x,y,2.08,C[4+i],.92)
def screen():
    """a folding screen of turned wood"""
    for i,(x,y,r) in enumerate(((-.95,-.04,24),(0,-.06,-24),(.95,-.04,24))):
        with at(x,y,0,r):
            o=[(-.51,0),(-.51,2.35),(-.3,2.6),(0,2.78),(.3,2.6),(.51,2.35),(.51,0)][::-1]; hole=arch(0,1.0,.8,1.5,.3); plate(0,0,0,o,[hole,rect(0,.3,.8,.52)],.09,WOOD); lattice(0,1.0,.78,1.32,0,DARK); lattice(0,.31,.78,.5,0,DARK,.13); plate(0,-.05,.9,rect(0,-.02,.9,.05),[],.02,GOLD,.4); plate(0,-.055,2.6,STAR(.09,.5,4),[],.02,GOLD,.3)
def lemon():
    c='#F3E6CE'; FLAT(0,0,0,[(.6,0),(.6,.72),(.69,.74),(.69,.86),(.56,.86)],c,n=8)
    for i in range(8):
        a=45*i; r=.558
        with at(r*math.cos(R(a+0))*1.0,r*math.sin(R(a)),.37,a+90): plate(0,-.0,0,[(-.13,0),(0,-.2),(.13,0),(0,.2)],[],.05,TEAL if i%2 else '#C8453A',.5)
    cyl(0,0,.8,.55,.05,'#4A3022',n=20,lw=.5); body.limb([(0,0,.8),(.05,0,1.25),(-.03,0,1.7),(.02,0,2.1)],[.085,.075,.07,.05],'#7A5636'); body.limb([(-.02,0,1.55),(.3,-.05,1.95)],[.05,.03],'#7A5636',.7); bush(0,0,1.75,.82,'#4F8038',3); s=random.Random(8)
    for i in range(17):
        t=R(s.uniform(180,360)) if i<13 else R(s.uniform(0,180)); e=s.uniform(-.05,1.05); r=.86; ball(r*math.cos(t)*math.cos(e),r*.85*math.sin(t)*math.cos(e),1.98+r*math.sin(e),.095,'#F2CB3E',(1,1,1.25),lw=.7,n=10)
def loom():
    """a standing loom, a rug half woven on it"""
    w=2.2
    for s in(-1,1): box(s*w/2,0,0,.18,.2,2.75,WOOD); box(s*w/2,-.05,0,.24,.95,.14,DARK); beam((s*w/2,.4,.12),(s*w/2,.06,1.1),.1,DARK); lathe(s*w/2,0,2.75,[(.12,0),(.14,.08),(.02,.2)],GOLD,10,lw=.6)
    for z,r in((2.5,.12),(.5,.14)): cyl(-w/2-.16,0,z,r,w+.32,PALE,rot=(0,90,0),n=12)
    for i in range(32): X=-.92+1.84*i/31; box(X,-.13,.5,.016,.012,2.0,PEARL,0)
    z0,B=.56,[('#A8382E',.12),(INK_,.05),(GOLD,.07),(INK_,.05),('#A8382E',.34),(INK_,.05),(PEARL,.06),(TEAL,.2),(PEARL,.06),(INK_,.05),('#A8382E',.12)]; z=z0
    for c,h in B: box(0,-.15,z,1.9,.05,h,c,.35); z+=h
    diamonds(-.92,.92,z0+.46,-.182,.14,(GOLD,PEARL),7); diamonds(-.92,.92,z0+.46,-.19,.07,(INK_,'#A8382E'),7); diamonds(-.92,.92,z0+.84,-.182,.075,(PEARL,),12)
    box(.15,-.2,z+.02,1.5,.06,.05,PALE,.7); box(0,-.16,1.95,2.0,.1,.08,DARK,.8)
    for i,cc in enumerate((RED,TEAL,GOLD)): ball(-.6+.34*i,-.62,.13,.13,cc,lw=.7,n=12)

# ======== B: what friends notice, on you and beside you
def horse(k=1):
    c,m='#D9D2C6','#6A5E54'; i=newid(); b=body
    for x,y in((-.56,.18),(.5,.17),(-.66,-.18),(.6,-.17)):
        f=x<0; b.limb([(x,y,1.12),(x+(-.05 if f else 0),y,.82),(x+(.06 if f else .01),y,.5),(x,y,.12)],[.19 if f else .15,.125 if f else .1,.068,.058],c,.8); b.loft([(0,.095,.1,x+.02,y),(.13,.066,.07,x,y)],INK_,.6)
    b.limb([(-.92,0,1.2),(-.68,0,1.26),(-.1,0,1.16),(.42,0,1.2),(.8,0,1.32)],[.17,.36,.35,.36,.2],c,id=i,flat=.9)
    b.limb([(.5,0,1.34),(.84,0,1.78),(1.02,0,2.14)],[.31,.2,.145],c,id=i,flat=.8); b.limb([(.95,0,2.2),(1.18,0,2.08),(1.36,0,1.86),(1.44,0,1.74)],[.155,.145,.098,.085],c,flat=.85); b.limb([(1.4,0,1.8),(1.47,0,1.7)],[.088,.07],'#9A8E82',.5,flat=.85)
    for y in(-.08,.08): b.wedge([(.93,y-.045,2.3),(1.02,y-.045,2.3),(.98,y+.045,2.29),(.97,y*1.5,2.42)],c,.7)
    box(1.13,-.135,2.09,.06,.02,.065,'#22140E',0)
    b.limb([(1.02,-.02,2.36),(.84,-.03,2.2),(.66,-.04,1.92),(.46,-.05,1.66)],[.05,.1,.115,.05],m,flat=1.5); b.wedge([(1.0,-.06,2.36),(1.04,.05,2.34),(1.12,-.02,2.3),(1.2,-.03,2.12)],m,.5)
    b.limb([(-.98,0,1.36),(-1.16,0,1.16),(-1.18,0,.76),(-1.08,0,.42)],[.07,.12,.11,.02],m)
    # her bridle, blanket, saddle and tassels
    red='#A8382E'; b.limb([(1.27,0,1.965),(1.31,0,1.915)],[.128,.122],red,.6,flat=.87); b.limb([(1.04,0,2.155),(1.09,0,2.13)],[.166,.164],red,.6,flat=.87); tube([(1.13,-.145,2.0),(1.28,-.115,1.9)],.02,red,lw=.3); ball(1.29,-.12,1.92,.03,GOLD,lw=.4,n=10)
    b.limb([(-.38,0,1.2),(.28,0,1.2)],[.385,.385],red,flat=.94); [b.limb([(x,0,1.2),(x+.08,0,1.2)],[.393,.393],GOLD,.6,flat=.94) for x in(-.4,.22)]
    for j in range(6): X=-.29+.115*j; body.wedge([(X-.045,-.33,.93),(X+.045,-.33,.93),(X,-.37,.76),(X,-.3,.9)],GOLD if j%2 else TEAL,.4)
    b.loft([(1.53,.27,.16,-.05,0),(1.62,.25,.15,-.05,0)],'#7A4A28'); b.wedge([(-.3,-.12,1.6),(-.3,.12,1.6),(-.16,0,1.6),(-.33,0,1.8)],'#7A4A28',.8); b.wedge([(.2,-.09,1.6),(.2,.09,1.6),(.1,0,1.6),(.22,0,1.76)],'#7A4A28',.8)
    tube([(1.3,-.12,1.9),(1.02,-.24,1.52),(.6,-.24,1.56),(.18,-.08,1.7)],.02,'#6E4326',lw=.4)
def gazelle():
    c,w_='#C98F52','#F3E6CE'; b=body; i=newid()
    for x,y in((-.3,.09),(.27,.09),(-.34,-.09),(.31,-.09)): b.limb([(x,y,.68),(x+(.05 if x<0 else 0),y,.36),(x-.01,y,.06)],[.075 if x<0 else .06,.034,.028],c,.7); b.loft([(0,.036,.045,x,y),(.07,.028,.032,x-.01,y)],INK_,.4)
    b.limb([(-.46,0,.76),(-.32,0,.8),(0,0,.76),(.28,0,.8),(.42,0,.86)],[.07,.155,.14,.15,.08],c,id=i,flat=.9); b.limb([(-.3,0,.665),(.25,0,.66)],[.1,.1],w_,.5,flat=.7); box(-.02,-.135,.69,.55,.02,.05,'#6E4326',0)
    b.limb([(.32,0,.86),(.44,0,1.12),(.47,0,1.32)],[.1,.065,.055],c,id=i); b.limb([(.42,0,1.36),(.55,0,1.32),(.7,0,1.2)],[.07,.06,.035],c); box(.6,-.05,1.27,.14,.02,.03,w_,0); box(.52,-.068,1.34,.035,.02,.045,'#22140E',0)
    for s in(-1,1): b.wedge([(.38,s*.05,1.38),(.42,s*.05,1.42),(.4,s*.09,1.38),(.3,s*.2,1.46)],c,.6); tube([(.44,s*.035,1.42),(.38,s*.07,1.6),(.34,s*.1,1.76),(.4,s*.07,1.93)],.026,INK_,.008,lw=.5)
    b.limb([(-.47,0,.84),(-.56,0,.72)],[.035,.012],INK_,.6)
    b.loft([(1.0,.085,.085,.4,0),(1.05,.08,.08,.41,0)],'#A8382E',.5); ball(.43,-.09,.98,.035,GOLD,lw=.4,n=10)
def peacock():
    """his tail open"""
    n=13; cc=('#2F7D5B','#3C8F62')
    for ring_,(r0,r1,k) in enumerate(((.25,1.28,1),(.22,.98,.9),(.2,.7,.75))):
        for i in range(n-ring_*2):
            m=n-ring_*2; a=-88+176*i/(m-1)
            with at(0,.18-.05*ring_,.52,ry=a): 
                plate(0,0,0,[(-.03,r0),(-.135*k,r1*.8),(-.09*k,r1*.97),(0,r1),(.09*k,r1*.97),(.135*k,r1*.8),(.03,r0)][::-1],[],.015,cc[i%2],.5)
                for r,c_,y in((.095,GOLD,-.012),(.065,'#1F7C86',-.02),(.034,'#3A2A5A',-.028)): plate(0,y,r1*.84,[(r*k*math.cos(R(t)),r*k*1.15*math.sin(R(t))) for t in range(0,360,45)],[],.012,c_,.2)
    b=body; c='#1F7C86'
    for s in(-1,1): b.limb([(s*.07,0,.3),(s*.08,-.04,.03)],[.022,.018],'#8A6A44',.5); box(s*.08,-.09,0,.09,.16,.025,'#8A6A44',.4)
    b.loft([(.24,.1,.12,0,.03),(.42,.19,.22),(.6,.16,.16,0,-.03),(.76,.085,.09,0,-.07),(.98,.055,.06,0,-.1)],c); b.loft([(.95,.075,.08,0,-.11),(1.06,.085,.09,0,-.12),(1.14,.05,.06,0,-.11)],c); b.wedge([(-.03,-.19,1.06),(.03,-.19,1.06),(0,-.3,1.0),(0,-.19,1.02)],GOLD,.5)
    for s in(-1,1): box(s*.045,-.205,1.06,.022,.02,.035,'#22140E',0)
    for a in(-22,0,22):
        with at(0,-.1,1.12,ry=a): tube([(0,0,0),(0,0,.17)],.008,INK_,lw=.2,n=6); ball(0,0,.18,.025,GOLD,lw=.4,n=8)
def tatreez(z0,z1,w0,w1,y0,y1,cols=('#C8302A','#E08A2E','#3E7A4A')):
    """embroidery on a garment's front, in small diamonds"""
    n=round((z1-z0)/.085)
    for i in range(n):
        t=(i+.5)/n; z=z0+(z1-z0)*t; w=w0+(w1-w0)*t; y=y0+(y1-y0)*t; m=max(1,round(2*w/.1))
        for j in range(m): x=-w+2*w*(j+.5)/m; plate(x,y,z,[(-.036,0),(0,-.036),(.036,0),(0,.036)],[],.012,cols[(i+j)%2 if (i//3)%2==0 else 2 if j%2 else 0],0)
def thobe(w,stand=False):
    """a long embroidered dress: a full front panel, bands down the skirt, wide sleeves"""
    k,red='#2B2126','#A8302A'; b=body
    b.loft([(.14,.47*w,.36),(.6,.38*w,.29),(b.up(.25),.275*w,.21),(b.up(.7),.35*w,.22),(b.up(.93),.3*w,.18),(b.TOP,.12,.12)],k); b.loft([(.13,.475*w,.365),(.3,.44*w,.335)],red,.7)
    f=lambda z:-(.36-(z-.14)*.152) if z<.6 else -.29+(z-.6)*.2
    diamonds(-.36*w,.36*w,.21,-.372,.045,(GOLD,PEARL),9,0)
    for x in(-.24,0,.24):
        for i in range(7): z=.37+.075*i; plate(x*w*(1-.35*(z-.2)),f(z)-.018,z,[(-.045,0),(0,-.045),(.045,0),(0,.045)],[],.02,('#C8302A','#E08A2E')[i%2],0)
    plate(0,-.236,b.up(.34),rect(0,0,.44*w,.56),[],.05,red,.6); tatreez(b.up(.34)+.02,b.up(.34)+.54,.17*w,.17*w,-.272,-.272,(GOLD,'#3E7A4A',PEARL))
    b.loft([(b.up(.2),.288*w,.222),(b.up(.2)+.11,.284*w,.218)],'#8E2F6A',.7); return k,red,.055
def starcoat(w,stand=False):
    """to the ankles, dark as late evening, with a map of the stars in gold thread"""
    c,l='#4A2F5E','#6D4E90'; b=body
    b.loft([(.2,.5*w,.38),(.7,.4*w,.3),(b.up(.25),.3*w,.225),(b.up(.7),.37*w,.235),(b.up(.93),.31*w,.19),(b.TOP,.14,.14)],c); b.loft([(.19,.505*w,.385),(.27,.495*w,.375)],GOLD,.7)
    plate(0,-.32,0,[(-.13,.24),(.13,.24),(.05,.95),(-.05,.95)],[],.12,'#2B1C38',.7)
    for x,z,r,y in((-.3,.42,.07,-.36),(-.2,.75,.05,-.315),(-.33,.93,.04,-.27),(.28,.5,.05,-.35),(.2,.86,.07,-.3),(-.2,1.3,.05,-.25),(.24,1.22,.045,-.25)): plate(x*w,y,z,STAR(r,.4,4),[],.03,'#F5CF6B',0)
    for a,b_,y in(((-.3,.42),(-.2,.75),-.345),((-.2,.75),(-.33,.93),-.3),((.28,.5),(.2,.86),-.335)): beam((a[0]*w,y,a[1]),(b_[0]*w,y,b_[1]),.012,'#D9B45A',.01,lw=0)
    b.loft([(b.TOP-.12,.3,.25,0,.01),(b.TOP+.0,.29,.25,0,.02),(b.TOP+.1,.24,.22,0,.03)],l); b.loft([(b.up(.2),.31*w,.24),(b.up(.2)+.1,.306*w,.237)],GOLD,.7); return c,GOLD,.05
WEAR.update(thobe=thobe,starcoat=starcoat)
def on_stand(g):
    def f():
        cyl(0,.05,0,.42,.1,DARK,n=20); cyl(0,.05,0,.05,2.1,DARK,n=10); ball(0,.05,2.12,.09,GOLD,lw=.8)
        LOOK.update(skin='#000000',hair='#000000',scarf=GOLD); c,t,wd=g(1.0); 
        for s in(-1,1): z=body.SHOULDER; body.limb([(s*.25,0,z),(s*.42,-.03,z-.16),(s*.62,-.08,z-.46),(s*.72,-.1,z-.66)],[.08,.115,.125,.13],c); body.limb([(s*.70,-.1,z-.62),(s*.74,-.1,z-.71)],[.14,.15],t,.6)
    return f
def radiopack(back=None):
    """a field radio carried on the back: dials that glow, a bedroll strap, a whip antenna with a pennant"""
    def f(z=0):
        box(0,0,z,.86,.36,.92,'#5E6B3A'); box(0,0,z+.92,.92,.42,.08,DARK); box(0,0,z-.02,.92,.42,.08,DARK)
        for s in(-1,1): box(s*.32,0,z+.0,.07,.44,.98,'#9A6236',.6); box(s*.32,-.225,z+.3,.1,.02,.09,GOLD,.4)
        plate(0,-.19,z+.16,rect(0,0,.5,.68),[],.03,'#3B2A20',.7); plate(0,-.21,z+.54,rect(0,0,.42,.22),[],.02,'#FFE08A',.5,em=.8); plate(.05,-.225,z+.56,[(-.012,0),(.012,0),(.05,.17),(.03,.17)],[],.01,RED,0)
        for x in(-.13,.13): cyl(x,-.2,z+.36,.075,.05,GOLD,rot=(90,0,0),n=14,lw=.6); box(x,-.255,z+.36,.016,.01,.06,INK_,0)
        for i in range(4): box(0,-.21,z+.19+.028*i,.4,.02,.012,'#8A6A4A',0)
        tube([(.33,.05,z+1.0),(.36,.05,z+1.6),(.46,.05,z+2.2)],.02,INK_,.008,lw=.5); lathe(.33,.05,z+.98,[(.05,0),(.035,.12)],GOLD,10,lw=.5); ball(.46,.05,z+2.22,.045,GOLD,lw=.5,n=10); tube([(-.3,.04,z+1.0),(-.3,.04,z+1.1),(.0,.04,z+1.12),(.05,.04,z+1.0)],.03,'#3B2A20',lw=.5)
    return f if back is None else f(0)
def parasol(x=0,y=0,z=0,h=2.9):
    r=.98; tube([(x,y,z),(x,y,z+h)],.03,WOOD,lw=.7); n=10
    for i in range(n):
        a,b_=R(36*i),R(36*(i+1)); m=(a+b_)/2; f=lambda t,k,q_:(x+r*k*math.cos(t),y+r*k*math.sin(t),z+h-q_)
        add([f(a,1,.42),f(b_,1,.42),f(b_,.55,.12),f(a,.55,.12)],[(0,1,2,3)],(RED,PEARL)[i%2],.5); add([f(a,.55,.12),f(b_,.55,.12),(x,y,z+h)],[(0,1,2)],(RED,PEARL)[i%2],.5)
        add([f(a,1,.42),f(a,1,.56),f(m,1.02,.62),f(b_,1,.56),f(b_,1,.42)],[(0,1,2,3,4)],(GOLD,TEAL)[i%2],.5); add([f(a,.98,.44),f(b_,.98,.44),(x,y,z+h-.2)],[(2,1,0)],'#8E2F26',.2); px_=f(a,1.0,.58); lathe(px_[0],px_[1],px_[2]-.13,[(.03,0),(.018,.13)],GOLD,6,lw=.3)
    ball(x,y,z+h+.04,.05,GOLD,lw=.6)
def drum(k=1):
    """a goblet drum, its body inlaid"""
    with at(k=k):
        lathe(0,0,0,[(.26,0),(.24,.08),(.15,.3),(.15,.45),(.3,.72),(.34,.95)],'#6E4326',20); lathe(0,0,.93,[(.36,0),(.36,.1),(.33,.13)],GOLD,20,lw=.7); cyl(0,0,1.05,.315,.012,'#F6EAD0',n=20,lw=.5); lathe(0,0,.36,[(.156,0),(.156,.04)],GOLD,20,lw=.4)
        for j,(z,r,n) in enumerate(((.84,.327,12),(.62,.25,10),(.12,.232,10))):
            for i in range(n):
                a=360*i/n
                with at(r*math.cos(R(a)),r*math.sin(R(a)),z,a+90): plate(0,0,0,[(-.05,0),(0,-.07),(.05,0),(0,.07)],[],.03,PEARL if i%2 else TEAL,.25)

# ======== C: things that do something. `on` is after sunset, or touched
def orrery(on=False):
    lathe(0,0,0,[(.52,0),(.52,.07),(.4,.12),(.12,.24),(.08,.7),(.14,.78),(.34,.86),(.36,.95),(.06,.96),(.04,1.55)],GOLD,24); ball(0,0,1.62,.2,'#FFD36A',em=1.2 if on else .35)
    turn=70 if on else 0
    for r,z,a,s,c in((.42,1.42,200,.07,'#C98A5A'),(.66,1.3,320,.11,TEAL),(.94,1.18,80,.09,RED),(1.22,1.06,250,.17,'#D9A24A')):
        t=R(a+turn*(1.4-r*.6)); x,y=r*math.cos(t),r*math.sin(t); n=48; pts=[(r*math.cos(R(q_)),r*math.sin(R(q_)),z) for q_ in range(0,361,10)]; tube(pts,.013,GOLD,lw=.35,n=6); tube([(0,0,z-.02),(x,y,z-.02)],.018,'#B9822C',lw=.3,n=6); tube([(x,y,z-.02),(x,y,z+.1)],.014,GOLD,lw=.3,n=6); ball(x,y,z+.12+s*.6,s,c,lw=.7,n=16)
        if s>.15: tube([(x+s*1.65*math.cos(R(q_)),y+s*1.65*math.sin(R(q_)),z+.12+s*.6+s*.5*math.sin(R(q_))) for q_ in range(0,361,20)],.022,PEARL,lw=.5,n=6)
        if c==TEAL: ball(x+.17,y+.03,z+.22,.035,PEARL,lw=.4,n=10)
def gramophone(on=False):
    box(0,0,0,.95,.8,.12,DARK)
    for x in(-1,1): 
        for y in(-1,1): beam((x*.36,y*.3,.72),(x*.42,y*.35,.1),.08,DARK)
    box(0,0,.7,1.0,.84,.09,DARK); box(0,0,.79,.86,.74,.34,WOOD); box(0,0,1.13,.94,.82,.06,DARK); diamonds(-.36,.36,.96,-.378,.07,(PEARL,GOLD),4)
    cyl(0,-.04,1.19,.33,.035,'#2A1A16',n=32,lw=.7); cyl(0,-.04,1.225,.12,.006,RED,n=20,lw=.4); tube([(.43,.02,.95),(.55,.02,.95),(.55,.02,.82)],.022,INK_,lw=.4)
    tube([(.3,.3,1.2),(.32,.3,1.34),(.16,.02,1.3)],.03,GOLD,lw=.5); tube([(.3,.3,1.3),(.3,.36,1.62),(.18,.3,1.86)],.06,GOLD,.075,lw=.7)
    n=9   # the horn, opening toward the room
    with at(.18,.3,1.84,-20,1.05,66): lathe(0,0,0,[(.07,0),(.12,.25),(.24,.5),(.44,.68),(.66,.76)],GOLD,n,smooth=False); FLAT(0,0,.762,[(.62,0),(.62,.004)],'#D08A2E',n=n,lw=.6); FLAT(0,0,.768,[(.36,0),(.36,.004)],'#A8622A',n=n,lw=.4); FLAT(0,0,.774,[(.15,0),(.15,.004)],'#3B2418',n=n,lw=.4)
    if on:
        for x,z,k in((-.75,2.35,1),(-1.05,2.75,.8),(-.45,2.95,.9)):
            with at(x,-.5,z,0,k): plate(0,0,0,[(.05*math.cos(R(t))*1.5,.05*math.sin(R(t))*1.15) for t in range(0,360,30)],[],.03,'#FFE08A',.6,em=.5); box(.065,0,0,.02,.02,.3,'#FFE08A',.4,em=.5); plate(.12,0,.2,[(-.05,.1),(.07,.02),(.07,-.05),(-.05,.03)][::-1],[],.02,'#FFE08A',.4,em=.5)
def telegraph(on=False):
    """an old signal table: a key, a sounder, a reel of paper tape, a small lamp that blinks"""
    table(1.65,.8,.78,leg=.11); T=.9; box(-.45,.05,T,.62,.4,.09,DARK); 
    for s in(-1,1): 
        with at(-.45+s*.13,.1,T+.09): lathe(0,0,0,[(.09,0),(.09,.2)],'#C8453A',14,lw=.6); lathe(0,0,.2,[(.1,0),(.1,.03)],GOLD,14,lw=.4)
    with at(.35,-.12,T,-14): key(.62)
    with at(.38,.22,T): box(0,0,0,.6,.22,.06,DARK); box(-.2,0,.06,.05,.05,.5,GOLD,.5); cyl(-.2,-.05,.5,.24,.05,PEARL,rot=(90,0,0),n=24); cyl(-.2,-.1,.5,.08,.03,GOLD,rot=(90,0,0),n=14,lw=.5)
    tape=[(.18,.12,T+.26),(-.02,-.02,T+.1),(-.3,-.41,T+.03),(-.3,-.43,T-.62)]
    for a,b_ in zip(tape,tape[1:]): beam(a,b_,.1,PEARL,.014,.5)
    for i,l in enumerate((.02,.05,.02,.02,.05)): box(-.3,-.452,T-.56+.1*i,.03,.012,l,INK_,0)
    with at(.7,.2,T): lathe(0,0,0,[(.09,0),(.09,.05),(.06,.09)],GOLD,12,lw=.6); lathe(0,0,.09,[(.06,0),(.1,.1),(.05,.22)],'#FFE08A' if on else '#D9A05A',12,em=1.4 if on else .1,lw=.6); lathe(0,0,.3,[(.05,0),(.01,.06)],GOLD,12,lw=.4)
def railway(on=False):
    """a small train on a loop, round a hill with a tunnel"""
    a,b_=1.55,.98; box(0,0,0,3.5,2.35,.22,DARK); box(0,0,.22,3.42,2.27,.04,'#7F9A4E')
    f=lambda t,k=0:((a+k)*math.cos(t),(b_+k)*math.sin(t))
    for i in range(44):
        t=2*math.pi*i/44; x,y=f(t); ang=math.degrees(math.atan2((b_)*math.cos(t),-(a)*math.sin(t))); box(x*.9,y*.9,.26,.05,.26,.02,'#5A3A22',.3,rz=ang)
    for k in(-.08,.08): pts=[((a*.9+k)*math.cos(R(q_)),(b_*.9+k)*math.sin(R(q_)),.3) for q_ in range(0,361,10)]; tube(pts,.016,'#8E8274',lw=.35,n=6)
    body.loft([(.26,.62,.42,-.62,.72),(.55,.45,.32,-.6,.75),(.86,.2,.16,-.58,.76),(.95,.06,.05,-.58,.76)],'#6B8A42'); 
    with at(-.62,.3,.26): plate(0,0,0,arch(0,0,.52,.5,.1),[arch(0,-.01,.32,.37,.1)],.12,'#BDB0A0',.7); plate(0,.03,0,arch(0,0,.32,.37,.1),[],.02,'#22140E',0)
    with at(.35,.12,.26): box(0,0,0,.62,.4,.32,'#F3E3BE'); roof((-.38,-.28,.3),(.38,-.28,.3),(.38,0,.56),(-.38,0,.56),RED,3,.2,thick=.04); roof((.38,.28,.3),(-.38,.28,.3),(-.38,0,.56),(.38,0,.56),RED,3,.2,thick=.04); box(-.15,-.21,0,.12,.02,.22,'#8A5530',.4); [box(.05+.18*i,-.21,.1,.1,.02,.12,'#FFC24D',.4,em=.9 if on else .2) for i in(0,1)]
    for x,y,h in((-.55,-.25,.3),(-.25,-.35,.24),(1.0,.25,.3),(-1.0,-.1,.26)): lathe(x,y,.26,[(.02,0),(.03,.08),(.13,.1),(.09,h*.8),(.01,h+.18)],'#4F8038',9,smooth=False,lw=.6)
    # the train: pulled up at the station, or on its way
    t0=(-1.15 if on else -1.75)
    for j,(c,l) in enumerate((('#A8382E',.42),(TEAL,.36),(GOLD,.36))):
        t=t0-(.36 if j else 0)-.31*max(0,j-1); x,y=a*.9*math.cos(t),b_*.9*math.sin(t); ang=math.degrees(math.atan2(b_*math.cos(t),-a*math.sin(t)))
        with at(x,y,.3,ang):
            for u_ in(-.12,.12): [cyl(u_,s*.1,.05,.05,.03,INK_,rot=(90,0,0),n=10,lw=.3) for s in(-1,1)]
            if j: box(0,0,.06,l*.85,.2,.2,c,.7); box(0,0,.26,l*.95,.24,.04,DARK,.6); [box(-.09+.09*i,-.105,.13,.055,.01,.08,'#FFE08A',.3,em=.8 if on else .1) for i in range(3)]
            else: box(-.12,0,.06,.16,.22,.28,c,.7); box(-.12,0,.34,.22,.28,.03,DARK,.6); cyl(-.04,0,.16,.085,.28,c,rot=(0,90,0),n=12,lw=.7); lathe(.15,0,.22,[(.03,0),(.03,.1),(.05,.14)],INK_,10,lw=.5); cyl(.23,0,.16,.05,.02,'#FFE08A',rot=(0,90,0),n=10,lw=.3,em=1.2 if on else .1)
            if j==0 and on: [ball(.12-.13*i,.02*i,.5+.13*i,.06+.025*i,'#F3E6CE',lw=.5,n=10) for i in range(3)]
def songbird(on=False):
    """a clockwork bird on its stand"""
    lathe(0,0,0,[(.34,0),(.34,.06),(.12,.14),(.05,.24),(.045,1.0),(.12,1.06),(.3,1.12),(.3,1.2),(.1,1.22)],GOLD,20); box(0,0,1.2,.5,.36,.2,WOOD); box(0,0,1.4,.56,.42,.05,DARK); diamonds(-.22,.22,1.3,-.186,.05,(PEARL,),4); tube([(.25,0,1.3),(.36,0,1.3),(.36,0,1.2)],.018,INK_,lw=.3)
    for i in range(10): a=R(36*i+8); body.limb([(.0,0,1.45),(.2*math.cos(a),.16*math.sin(a),1.52),(.33*math.cos(a),.26*math.sin(a),1.47)],[.02,.05,.01],'#4F8038',.5,flat=.4)
    b=body; c='#E0A03A'; k=1.5
    with at(0,-.02,1.52,-20,k):
        for s in(-1,1): tube([(s*.05,0,0),(s*.05,0,.1)],.012,GOLD,lw=.3,n=6)
        b.limb([(-.17,0,.14),(-.02,0,.18),(.12,0,.27)],[.06,.12,.09],c); b.loft([(.27,.08,.075,.13,0),(.36,.095,.09,.15,0),(.45,.05,.05,.15,0)],c); b.limb([(-.16,0,.16),(-.38,0,.1 if not on else .16)],[.05,.035],RED,flat=.4)
        for s in(-1,1): b.limb([(.08,s*.1,.24),(-.06,s*(.13 if not on else .26),.2 if not on else .34),(-.2,s*(.1 if not on else .36),.14 if not on else .42)],[.04,.07,.015],TEAL,.7,flat=.4); box(.17,s*.09,.36,.03,.02,.035,'#22140E',0)
        b.wedge([(.22,-.03,.38),(.22,.03,.38),(.33,0,.4 if on else .36),(.22,0,.33)],GOLD,.5); b.wedge([(.22,-.025,.34),(.22,.025,.34),(.31,0,.29 if on else .345),(.22,0,.31)],GOLD,.4)
        for z,x in((.2,0),(.24,.04)): ball(x,-.115,z,.014,PEARL,lw=0,n=6)
    if on:
        for i,(x,z) in enumerate(((.65,2.35),(.9,2.65))): box(x,-.2,z,.02,.02,.26,'#FFE08A',.4,em=.5); plate(x-.05,-.2,z,[(.07*math.cos(R(t)),.05*math.sin(R(t))) for t in range(0,360,30)],[],.03,'#FFE08A',.5,em=.5)
def moonflower(on=False):
    """climbs its frame; its flowers open after sunset"""
    FLAT(0,0,0,[(.3,0),(.36,.05),(.46,.5),(.52,.5),(.52,.6),(.42,.6)],'#C2703F',n=10); cyl(0,0,.54,.42,.04,'#4A3022',n=16,lw=.4)
    for s in(-1,1): tube([(s*.33,.05,.5),(s*.36,.05,1.5),(s*.24,.05,2.1),(0,.05,2.4)],.03,WOOD,lw=.6)
    for z in(1.0,1.45,1.9): tube([(-.36 if z<1.8 else -.3,.05,z),(.36 if z<1.8 else .3,.05,z)],.022,WOOD,lw=.4)
    s=random.Random(4); tube([(0,-.05,.55),(.3,-.06,.9),(-.25,-.06,1.35),(.25,-.05,1.8),(-.05,-.04,2.3)],.03,'#5E8A3A',lw=.5)
    for i in range(34):
        z=s.uniform(.75,2.45); w=.42 if z<1.7 else .42-(z-1.7)*.42; x=s.uniform(-w,w); a=s.uniform(-50,50)
        with at(x,-.08-s.uniform(0,.12),z,s.uniform(-35,35),1.25,ry=a): plate(0,0,0,[(0,.03),(-.07,.1),(-.1,.02),(0,-.14),(.1,.02),(.07,.1)][::-1],[],.015,tint('#5E8A3A',s.choice((1,1.12,.85))),.5)
    for x,z in((-.28,1.05),(.3,1.28),(-.14,1.62),(.2,1.98),(-.05,2.34),(.08,.86)):
        with at(x,-.27,z):
            if on: plate(0,0,0,STAR(.21,.72,5),[],.02,'#FFFBEA',.7,em=.35); plate(0,-.02,0,STAR(.09,.4,5),[],.02,'#F5DE8A',0); lathe(0,-.03,0,[(.03,0),(.03,.03)],GOLD,8,rot=(90,0,0),lw=0)
            else: body.limb([(0,.02,-.12),(0,-.02,.04),(.01,-.03,.17)],[.02,.045,.008],'#EFE7C8',.6)
def telescope(on=False):
    for a in(90,210,330): beam((.62*math.cos(R(a)),.62*math.sin(R(a)),0),(0,0,1.25),.08,DARK); ball(.62*math.cos(R(a)),.62*math.sin(R(a)),.04,.05,GOLD,lw=.4,n=10)
    lathe(0,0,1.18,[(.12,0),(.14,.1),(.07,.2)],GOLD,14,lw=.7); lathe(0,0,.55,[(.24,0),(.24,.03)],WOOD,16,lw=.6)
    with at(0,0,1.45,-40,1,0,58):
        for z,h,r,c in((-.7,.42,.09,GOLD),(-.3,.62,.125,'#8A5530'),(.3,.72,.165,'#8A5530')): cyl(0,0,z,r,h,c,n=20)
        for z,r in((-.74,.115),(-.32,.14),(.28,.18),(.98,.195)): cyl(0,0,z,r,.07,GOLD,n=20,lw=.6)
        cyl(0,0,1.05,.16,.01,'#CFE0D8',n=20,lw=.4); cyl(.17,0,-.1,.04,.4,GOLD,n=10,lw=.5)
def shadow(on=False):
    """a shadow theater: figures cut from leather behind a lit cloth"""
    w=2.3; box(0,0,0,w,.8,.75,'#7A2E26'); 
    for i in range(5): plate(-w/2+w*(i+.5)/5,-.42,.12,[(-.17,0),(.17,0),(.17,.42),(0,.55),(-.17,.42)],[],.03,GOLD if i%2 else TEAL,.6)
    box(0,0,.75,w+.16,.92,.1,DARK)
    for s in(-1,1): box(s*(w/2-.08),0,.85,.18,.3,1.5,WOOD); lathe(s*(w/2-.08),0,2.62,[(.09,0),(.11,.08),(.01,.24)],GOLD,10,lw=.6)
    plate(0,.02,.85,rect(0,0,w-.3,1.42),[],.04,'#FFE3A0' if on else '#EADBB8',.6,em=.75 if on else 0); plate(0,-.05,2.2,[(-w/2,.12),(-w/2,.42),(0,.62),(w/2,.42),(w/2,.12),(w*.3,.02),(w*.1,.12),(-w*.1,.02),(-w*.3,.12)][::-1],[],.12,'#A8382E'); plate(0,-.12,2.58,STAR(.11,.5,4),[],.02,GOLD,.4)
    k='#4A2418' if on else '#B79A70'; k2='#A8382E' if on else '#C9AE84'; k3='#1F6E78' if on else '#BFA57C'; L=0
    f=lambda pts,c,x,z,m=1:plate(x,-.02 if c==k else -.035,.9+z,[(m*a,b_) for a,b_ in (pts if m>0 else pts[::-1])],[],.012,c,L)
    man=[(-.1,0),(-.02,0),(0,.2),(.05,0),(.13,0),(.12,.35),(.16,.62),(.34,.78),(.32,.84),(.12,.74),(.1,.8),(.13,.92),(.17,.95),(.1,1.05),(.02,1.18),(-.08,1.02),(-.08,.84),(-.14,.7),(-.16,.35)]
    f(man,k,-.55,0); f([(-.13,.36),(.12,.36),(.14,.6),(-.13,.62)],k2,-.55,.0); f(man,k,.6,0,-1); f([(-.13,.3),(.12,.3),(.14,.6),(-.13,.62)],k3,.6,0,-1)
    f([(-.2,0),(.2,0),(.14,.1),(.05,.14),(.05,.5),(.22,.6),(.3,.8),(.12,.86),(0,1.0),(-.14,.86),(-.3,.78),(-.2,.6),(-.04,.5),(-.05,.14),(-.14,.1)],k,.03,0)

SETS=dict(A=dict(fountain=fountain_,canopy=canopy,divan=divan,pearl=pearl,lamptree=lamptree,screen=screen,lemon=lemon,loom=loom),
    B=dict(horse=horse,thobe=on_stand(thobe),gazelle=gazelle,starcoat=on_stand(starcoat),radiopack=lambda:radiopack(1),peacock=peacock,parasol=parasol,drum=drum),
    C=dict(orrery=orrery,railway=railway,gramophone=gramophone,telegraph=telegraph,telescope=telescope,songbird=songbird,moonflower=moonflower,shadow=shadow))
ALL={k:g for s in SETS.values() for k,g in s.items()}
TURN=dict(horse=-18,gazelle=-18,parasol=0,drum=0,peacock=-12,thobe=12,starcoat=12,lamptree=0,lemon=10,telescope=8,moonflower=-14,songbird=-10,gramophone=16,orrery=0,radiopack=-24)
def ware(name):
    """one thing alone, cut out, filling the picture"""
    name,_,on=name.partition('+'); g=ALL[name]
    with at(0,0,0,TURN.get(name,-32)): g(True) if on else g()
    v=np.array(toon.V); c=Cam(p=30,ortho=1); p=np.array([c.px(q_) for q_ in v]); lo,hi=p.min(0),p.max(0); size=max(hi-lo)/toon.W*1.06; mid=(lo+hi)/2
    c.o=size; X=(mid[0]-toon.W/2)/toon.W; Y=(toon.H/2-mid[1])/toon.W; s_=X; z_=Y/math.cos(R(30))
    toon.V[:]=[(a-s_,b_,e-z_) for a,b_,e in toon.V]; return c,SUN,{}

def house(which):
    on=which=='Con'; which=which[0]; c,put=room('zellige' if which=='A' else 'plaster','planks'); me=lambda **k:(lambda:traveler(**k)); k=.98
    if which=='A':
        put(canopy,0,0,4,4); put(divan,4.3,.1,5,3); put(pearl,9.9,0,3,1); put(loom,14,.3,3,1); put(lamptree,12.6,3.1,1,1); put(lambda:rug(0,0,2.2,1.5,'#A8382E','#2A6E78',GOLD),7.0,3.1,3,2)
        put(low_table,7.0,3.2,2,2); put(fountain_,8.6,7.4,3,3); put(lemon,.6,7.4,2,2,'to-right'); put(screen,1.2,11.0,3,1,'to-right'); put(lemon,15.6,6.6,2,2)
        put(me(arms=('wave','hip')),5.9,7.2,1,1,rz=20)
    else:
        put(own('home-bed'),0,0,3,4); put(own('home-window-seat'),5,0,3,1); put(shadow,9.3,.1,3,1); put(own('home-rug'),6.3,4.7,4,3); put(lambda:orrery(on),7.3,5.0,2,2); put(lambda:gramophone(on),3.5,.2,1,1); put(lambda:telegraph(on),13.6,.2,2,1)
        put(lambda:telescope(on),15.9,5.2,1,1); put(lambda:railway(on),10.2,7.6,4,3); put(lambda:songbird(on),.2,8.2,1,1,'to-right'); put(lambda:moonflower(on),.2,10.6,1,1,'to-right'); put(own('home-chest'),2.6,10.6,2,2,'to-right')
        put(me(arms=('raise','hip'),turn=-10),5.0,7.6,1,1,rz=25)
    if on: toon.FC[:]=[rgb('#3A2A4E') if max(abs(a-b) for a,b in zip(f,rgb('#A9DBE0')))<.01 else f for f in toon.FC]; toon.FE[:]=[0 if abs(e-.12)<1e-6 else e for e in toon.FE]
    return c,SUN_ROOM,{}
def house_(which):
    if which=='Con':
        global shadow
        s0=shadow; shadow=lambda on=False:s0(True)
    return house(which)

def walk(n):
    """the square, close by: you with what you saved for, and a friend who looks up. Three pictures"""
    n=int(n); c=Cam(p=30,ortho=6.4); G=c.G; o=dict(warm); fig=lambda px,py,rz,g,k=1:(lambda t:(t.__enter__(),g(),t.__exit__()))(c.at(px,py,rz,k))
    for x,y,r,rf in {1:((180,250,45,RED),(1010,240,-45,TEAL)),2:((60,240,45,'#7A5A9C'),(860,200,-45,RED)),3:((250,240,45,TEAL),(1060,260,-45,'#D0703A'))}[n]: fig(x,y,r,lambda:market.house(o,rf),1)
    friends={1:dict(wear='f1',arms=('wave','chest'),skin='bronze',do='bun',hair='#22161A',scarf=None,bag=False),2:dict(wear='f2',arms=('wave','hip'),skin='sand',do='crop',hair='#C8803A',scarf=None,bag=False),3:dict(wear='f3',arms=('hip','wave'),skin='umber',do='curly',hair='#1A1214',scarf=None,bag=False)}
    WEAR.update(f1=plain('#C05A86','#F0B13C'),f2=plain('#4F8A4A','#F6E6C4'),f3=plain('#7A5A9C'))
    if n==1:
        fig(440,860,-12,horse,1.12); fig(885,872,-16,lambda:traveler('starcoat',('lead','hip'),bag=False,scarf=None)); fig(150,520,25,lambda:traveler(**friends[1]),.96)
    if n==2:
        fig(500,900,10,lambda:traveler('thobe',('down','pole'),do='long',hair='#2A1A16',skin='tan',bag=False,scarf=None,holds=lambda h:parasol(h[1][0],h[1][1]-.02,.9,3.15))); fig(890,905,-16,gazelle,1.05); fig(170,590,25,lambda:traveler(**friends[2]),.96)
    if n==3:
        def pack(w):
            with at(0,.42,.92,180): radiopack()(0)
        fig(470,900,-150,lambda:traveler('tunic',('hip','wave'),back=pack,bag=False)); fig(870,900,-10,peacock,1.1)
        fig(150,650,30,lambda:traveler('f3',('drum','drum'),skin='umber',do='curly',hair='#1A1214',scarf=None,bag=False,holds=lambda h:(lambda t:(t.__enter__(),drum(),t.__exit__()))(at(.05,-.52,.62,0,.62,-18,0))),.96)
    tiles('#E6C48E','#E2BF88',s=1.9,lw=.4); return c,(-.30,-.52,.80),{}
CUT=('ware',)
SCENES=dict(ware=ware,house=house_,walk=walk)
