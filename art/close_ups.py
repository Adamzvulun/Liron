"""Three tables from close by, for behind and beside the words: close_ups.py <inn_table|listening_desk|stranger_table> <w|p> [supersample].
The first two lie under a lesson's cards, so what is worth seeing stands around the middle. The Stranger's
table is a picture of its own in the finale: 3 by 2, and square on a phone."""
import sys,os
if __name__=='__main__':
    wide=sys.argv[2]=='w'; os.environ['SIZE']=('1200x800' if wide else '640x640') if sys.argv[1]=='stranger_table' else '1920x1080' if wide else '780x1688'
ART=os.path.dirname(os.path.abspath(__file__)); sys.path[:0]=[ART,os.path.join(ART,'people')]
from rooms import *
from tower_rooms import key, drum
import model as body

# ---- things that lie on the tables
def on(w,d,z,c,lw=.8): box(0,0,z,w,d,.012,c,lw)   # a flat thing, w by d
def handle(x,y,z,r,c,t=.028): tube(curve(lambda q_:(x+r*.9*math.sin(math.pi*q_),y,z+r*math.cos(math.pi*q_)),8),t,c,lw=.7)
def runner(w,d,z,h):
    """a red cloth down the middle of a table, over its front edge"""
    for i,(k,c) in enumerate(((1,'#A8382E'),(.86,GOLD),(.8,'#A8382E'),(.62,GOLD),(.58,'#C8453A'))): box(0,-.01-.004*i,z,w*k,d+.02+.008*i,.004*(i+1),c,.7); box(0,-d/2-.02-.008*i,z-h,w*k,.012,h+.004*i,c,.7)
    for i in range(12): box(w*(-.46+.92*i/11),-d/2-.04,z-h-.09,.02,.012,.09,CREAM,.3)
def sesame(x,y,z,r):
    """a round sesame bread"""
    n=20; prof=[(.52,0),(.96,0),(1,.12),(.93,.27),(.76,.35),(.6,.27),(.5,.12)]; k=len(prof); v=[(x+r*a*math.cos(R(18*i)),y+r*a*math.sin(R(18*i)),z+r*b) for i in range(n) for a,b in prof]
    add(v,[(i*k+j,((i+1)%n)*k+j,((i+1)%n)*k+(j+1)%k,i*k+(j+1)%k) for i in range(n) for j in range(k)],'#D8923F',1,0,True); s=random.Random(3)
    for i in range(34): a=R(360*i/34+s.uniform(-4,4)); e=s.uniform(.64,.92); box(x+r*e*math.cos(a),y+r*e*math.sin(a),z+r*(.335-3*(e-.76)**2)-.012,.045,.026,.018,CREAM,.0,rz=s.uniform(0,180))
def cloth(x,y,z,w,rz):
    with at(x,y,z,rz): on(w,w*.8,0,CREAM); on(w*.9,w*.7,.008,'#C8453A',.04); on(w*.87,w*.67,.012,CREAM,.7)   # the lighter line wins: this one keeps the bread's outline
def dates(x,y,z,k=1):
    with at(x,y,z,0,k):
        lathe(0,0,0,[(.16,0),(.18,.04),(.4,.2),(.44,.28),(.38,.28),(.3,.2)],TEAL,24); lathe(0,0,.17,[(.385,0),(.415,.045)],GOLD,24,lw=.6); cyl(0,0,.2,.36,.04,'#4A2416',n=20,lw=.5); s=random.Random(5)
        for r,n_,h in((.25,8,.27),(.12,4,.33),(0,1,.38)):
            for i in range(n_): a=360*i/n_+20*h; ball(r*math.cos(R(a)),r*math.sin(R(a)),h,.085,s.choice(('#7E3A1E','#6A2A16','#8E4826')),(1.35,.82,.75),(0,s.uniform(-14,14),a+s.uniform(50,120)),lw=.6,n=10)
def oil_lamp(x,y,z,k=1,rz=0):
    """a brass lamp on a foot, its flame at the spout"""
    with at(x,y,z,rz,k):
        lathe(0,0,0,[(.22,0),(.22,.04),(.07,.1),(.05,.34),(.1,.4)],GOLD,18); lathe(0,0,.38,[(.08,0),(.25,.08),(.27,.15),(.1,.22),(.04,.27),(.05,.31),(.01,.34)],GOLD,20,s=(1.15,.8,1))
        tube([(.2,0,.47),(.42,0,.52),(.56,0,.6)],.075,GOLD,.045); handle(-.24,0,.5,-.11,GOLD); lathe(.57,0,.6,[(.02,0),(.075,.09),(.01,.27)],'#FFC24D',10,em=1.6,lw=.6)
def pot(k): dallah(0,0,0,k); lathe(0,0,.42*k,[(.125*k,0),(.158*k,.025*k),(.158*k,.065*k),(.14*k,.09*k)],GOLD,16,lw=.7)
def lamp_on_rope(x,z,k): tube([(x,-.42,z+.6*k),(x,-.42,z+9)],.018,'#3B2A20',lw=.4); lantern(x,-.42,z,k)
def ink(x,y,z,k=1):
    with at(x,y,z,0,k): FLAT(0,0,0,[(.13,0),(.16,.06),(.13,.17),(.07,.2),(.08,.24),(.05,.24)],TEAL,n=8,lw=.8); cyl(0,0,.21,.045,.035,'#22140E',n=8,lw=0)
def reed(a,b,t=.026,c=PALE): A,B=Vector(a),Vector(b); tube([a,tuple(A.lerp(B,.86))],t,c,n=8,lw=.8); tube([tuple(A.lerp(B,.86)),b],t,'#3B2A20',.004,n=8,lw=.6)
def striped(w,h,pt,t=.3):
    """the striped arch of the common room, for an opening w by h"""
    a=arch(0,-.02,w,h,pt)[::-1]; o=arch(0,-.02,w+2*t,h+t*1.1,pt)[::-1]; sp=h-w/2*(1+pt)
    for i in range(1,len(o)-2,2): m,n,i1,i0=o[i],o[i+2],a[i+2],a[i]; add([(p[0],-.06,p[1]) for p in(m,i0,i1,n)],[(0,1,2,3)],RED if (i//2)%2 else '#F7E2B4',.6)
    for s in(-1,1): [box(s*(w/2+t/2-.012),.12,sp*k/5,t,.4,sp/5,RED if k%2 else '#F7E2B4',.6) for k in range(5)]
def joint(B,h): [box(s*(B/2+.06),.17,0,.3,.3,h,DARK,.5) for s in(-1,1)]   # outside the corners: no light leaks between the walls
def opening(L,h,x,w,ah,pt=.12):
    """a wall of the common room with one striped arch at x"""
    a=[(p+x,q_) for p,q_ in arch(0,-.2,w,ah+.2,pt)]; plaster(L,h,'#EFCB90',[a])
    with at(x,0): striped(w,ah,pt)

# ---- the innkeeper's table
def inn_table():
    """her low table in the common room. The courtyard shows through three striped arches"""
    if P: c=Cam(p=30,ortho=4.5); B,L,base,h=3.4,6,745,7; ow,oh=2.15,3.35; tw,td,th,k=3.55,5.2,.62,1.2; cx,far,rz=390,800,0
    else: c=Cam(p=30,ortho=8.8); B,L,base,h=5.6,8,452,5; ow,oh=1.95,2.15; tw,td,th,k=7.5,3.3,.62,1.4; cx,far,rz=955,618,5
    W=bay(c,base,B,L); y=c.G(0,base)[1]; sand='#E6C48E'
    with W[0][1]:
        opening(B,h,0,ow,oh); joint(B,h); quad(-9,9,.2,9,.012,sand,.8)
        for x in (-1.32,1.32) if P else (-2.32,2.32): lamp_on_rope(x,2.62 if P else 1.72,.8 if P else .95)
        with at(0,2.9 if P else 2.3,.02,0,.55 if P else .42): arcade(14,2.7,2.3,warm,7,3,(1,5)); gate(2.0,3.0,warm,2.8,3.9)
        if not P:
            for x,cc in((-1.62,RED),(1.62,TEAL)): plate(x,-.07,1.25,rect(0,0,.62,1.2),[],.08,cc,.9); plate(x,-.12,1.34,rect(0,0,.44,1.02),[],.03,GOLD,.5); plate(x,-.14,1.41,rect(0,0,.34,.88),[],.03,cc,.5); box(x,-.08,2.45,.8,.08,.08,DARK,.7)
    for i in(1,2):
        s=1 if i==1 else -1; x=s*(L/2-(1.45 if P else 1.42))
        with W[i][1], at(0,0,.004):   # a hair higher: its rails meet the back wall's
            opening(L,h,x,ow,oh); quad(-9,9,.2,9,.004*i-.002,sand,0)
            with at(x,1.9 if s>0 else 1.35,.02,0,.42): arcade(21,2.7,2.3,warm,10,None,(4,5) if s>0 else (4,6))
            if s>0:
                with at(x+.75,1.3,.02,0,.45): fountain()
    X,Y=c.G(cx,far); T=th+.14
    with at(X,Y,0,rz):
        with at(0,-td/2):
            table(tw,td,th,t=.14,leg=.26); runner(1.15 if P else 1.9,td,T,.3)
            def put(g,a,b,r=0,m=1):
                with at(a,b,T,r,k*m): g()
            guests=lambda:(book(0,0,0,1.02,.8,RED),reed((.18,-.34,.2),(.72,.4,.12)))
            bread=lambda:(cloth(0,0,0,1.0,0),sesame(0,0,.03,.36))
            if P:
                put(lambda:pot(1.15),-1.1,1.9); put(lambda:cup(0,0,0),-.75,1.05,0,1.35); put(lambda:cup(0,0,0),-1.35,.85,0,1.35)
                put(lambda:oil_lamp(0,0,0),1.15,1.95,-40); put(lambda:dates(0,0,0),1.15,.75,0,.9)
                put(guests,-.85,-1.65,8); put(lambda:ink(0,0,0),.2,-1.2); put(bread,1.12,-1.75,-10)
            else:
                put(guests,-2.72,-.72,8); put(lambda:ink(0,0,0),-1.75,.1); put(bread,-2.75,.92,12)
                put(lambda:pot(1.2),3.05,.85); put(lambda:cup(0,0,0),2.35,-.2,0,1.35); put(lambda:cup(0,0,0),1.95,-.75,0,1.35)
                put(lambda:oil_lamp(0,0,0),1.75,1.05,-150); put(lambda:dates(0,0,0),3.0,-.8)
        for a,b,r,cc in ((-.9,-6.2,.68,TEAL),(.95,-6.35,.68,GOLD)) if P else ((-3.05,-4.35,.72,TEAL),(-1.0,-4.6,.72,GOLD),(3.0,-4.3,.72,RED)):
            with at(a,b,0,0,r/.42): cushion(0,0,.42,cc)
    if P: x,yy=c.G(390,1445); rug(x,yy,2.0,.95,'#A8382E','#2A6E78',GOLD)
    boards('#B97B48'); return c,SUN,{}

# ---- the listening desk
KOCH='-.- -- ..- .-. . ... -. .- .--. - .-.. .-- .. .-.-.- .---'.split()   # the lessons' order (content/morse/characters.json): signals, never letters
def harbor(x,z,w,h):
    """an arched window over the harbor at sundown: a gold sky, a brown sea, a ship with its light"""
    a=arch(x,z,w,h); plate(0,-.03,0,arch(x,z-.09,w+.28,h+.24),[a],.18,DARK); plate(0,.12,0,a,[],.02,'#FFC24D',.5,em=.35); sea=z+h*.36
    plate(0,.1,0,rect(x,z,w,h*.36),[],.02,'#B8703C',.7); plate(0,.105,0,[(x-w/2,sea-.02),(x+w/2,sea-.02),(x+w/2,sea+.1),(x+w*.2,sea+.24),(x-w*.1,sea+.13),(x-w*.3,sea+.2),(x-w/2,sea+.12)],[],.02,'#D98E3E',.6)
    for u,v,k in((-.3,.26,.22),(.12,.2,.3),(-.12,.1,.26),(.3,.08,.18)): box(x+u*w,.08,z+v*h,k*w,.01,.03,'#F0B13C',0)
    sx=x-w*.27; plate(0,.08,0,[(sx-.2,sea+.02),(sx+.22,sea+.02),(sx+.15,sea-.09),(sx-.13,sea-.09)][::-1],[],.02,'#4A2C1A',.6); box(sx,.08,sea+.02,.025,.02,.34,'#4A2C1A',.4); plate(0,.07,0,[(sx+.03,sea+.05),(sx+.2,sea+.07),(sx+.03,sea+.33)],[],.02,CREAM,.6); box(sx-.13,.07,sea+.04,.05,.02,.06,'#FFF3C4',.4,em=.9)
    box(x,-.03,z,.08,.12,h*.99,DARK,.7); box(x,-.03,z+h*.64,w,.12,.08,DARK,.7); box(x,-.16,z-.2,w+.5,.44,.14,DARK)
def in_front(*a):   # of the round wall
    with at(0,-.2): harbor(*a)
def chart(x,z,w,h):
    """the lessons' chart, pinned up: each letter's signal, the first two in red"""
    with at(x,-.04,z,ry=2):
        plate(0,0,0,rect(0,0,w,h),[],.04,CREAM,.9); box(0,-.035,h*.87,w*.5,.01,.04,DARK,0); box(0,-.035,h*.81,w*.84,.01,.012,DARK,0); u=w*.019
        for i,code in enumerate(KOCH):
            X=-w*.42+w*.3*(i//5); Z=h*(.68-.14*(i%5)); cc='#C8453A' if i<2 else DARK
            for m in code: L=u*(2.6 if m=='-' else 1); box(X+L/2,-.035,Z,L,.01,u*1.1,cc,0); X+=L+u*.8
        for s in(-1,1): ball(s*w*.44,-.05,h*.95,.045,RED,lw=.6)
def receiver():
    """a wooden receiver: a dial, a green eye, three knobs"""
    box(0,0,0,1.3,.62,.06,DARK); box(0,0,.06,1.22,.56,.66,WOOD); box(0,0,.72,1.3,.64,.07,DARK); plate(-.2,-.3,.37,rect(0,0,.62,.3),[],.05,GOLD,.8); plate(-.2,-.33,.4,rect(0,0,.54,.24),[],.03,CREAM,.6)
    for i in range(9): box(-.42+.055*i,-.35,.54,.012,.01,.06 if i%4 else .085,DARK,0)
    plate(-.18,-.355,.42,[(-.02,0),(.02,0),(.075,.17),(.055,.17)],[],.01,RED,0)
    for r,cc,e in((.13,GOLD,0),(.095,'#8FD06A',.25)): cyl(.4,-.28-(r<.1)*.05,.52,r,.05,cc,rot=(90,0,0),n=20,lw=.7,em=e)
    for x in(-.42,-.06,.4): cyl(x,-.28,.22,.075,.09,'#3B2A20',rot=(90,0,0),n=14,lw=.7); box(x,-.375,.22,.018,.02,.06,GOLD,0)
def headphones():
    """lying on the desk: two cups up, the band behind them"""
    tube(curve(lambda t:(-.42*math.cos(math.pi*t),.1+.5*math.sin(math.pi*t),.12+.05*math.sin(math.pi*t)),14),.035,DARK); tube(curve(lambda t:(-.42*math.cos(math.pi*(.18+.64*t)),.1+.5*math.sin(math.pi*(.18+.64*t)),.13+.05*math.sin(math.pi*(.18+.64*t))),12),.055,RED,lw=.8)
    for s in(-1,1): lathe(s*.42,0,0,[(.2,0),(.25,.04),(.25,.12),(.17,.17)],'#3B2A20',18); cyl(s*.42,0,.17,.14,.04,GOLD,n=18,lw=.8); cyl(s*.42,0,.21,.045,.015,'#3B2A20',n=12,lw=0)
def chimney_lamp():
    """a brass oil lamp under its glass"""
    lathe(0,0,0,[(.26,0),(.26,.05),(.09,.12),(.06,.26),(.1,.32)],GOLD,20); lathe(0,0,.3,[(.1,0),(.27,.12),(.27,.24),(.12,.34),(.15,.36),(.15,.41)],GOLD,20); lathe(0,0,.7,[(.11,0),(.18,.18),(.17,.34),(.09,.52),(.09,.72)],'#FFE08A',16,em=1.1); lathe(0,0,.72,[(.02,0),(.02,.01)],GOLD,8,lw=0)
def mug():
    handle(.19,0,.24,.13,TEAL,.04); lathe(0,0,0,[(.19,0),(.21,.05),(.21,.4),(.17,.4),(.17,.33)],TEAL,20); lathe(0,0,.09,[(.213,0),(.213,.05)],GOLD,20,lw=.6); cyl(0,0,.33,.17,.015,'#7A3A1E',n=20,lw=.4)
def pad():
    """a notepad with rows of copied signals, and a pencil"""
    box(0,0,0,1.0,.74,.05,'#C8453A'); box(0,-.01,.05,.94,.68,.03,CREAM,.8); box(0,.32,.05,1.0,.1,.05,DARK,.8); s=random.Random(9)
    for i in range(4):
        X=-.38
        while X<.3: L=s.choice((.035,.035,.1)); box(X+L/2,.17-.13*i,.08,L,.032,.004,'#8A6A4A',0); X+=L+s.choice((.035,.035,.1))
def listening_desk():
    """the operator's desk on the Signal Tower's ground floor, against the round wall"""
    if P: c=Cam(p=30,ortho=4.5); base=790; r=4.6; tw,td,th,k=3.6,3.9,.8,1.1; cx,far,rz=390,945,0; h=8
    else: c=Cam(p=30,ortho=8.8); base=505; r=6.6; tw,td,th,k=7.3,3.2,.8,1.3; cx,far,rz=965,675,-5; h=6
    st='#BDB0A0'; x0,y0=c.G(960 if not P else 390,base); y0-=r
    with at(x0,y0,0,0,.74): drum(r/.74,h/.74,st,20 if not P else 0,160 if not P else 180)
    def wall(a,g):
        with at(x0+(r-.06)*math.cos(R(a)),y0+(r-.06)*math.sin(R(a)),0,a-90): g()
    if P: wall(109,lambda:in_front(0,2.75,1.3,1.95)); wall(70,lambda:chart(0,2.75,1.25,1.6))
    else: wall(118,lambda:in_front(0,1.85,1.5,1.5)); wall(58,lambda:chart(0,1.5,1.4,1.5))
    def globe(z,s=1): 
        with at(0,0,z,0,s): tube([(0,.05,.45),(0,-.42,.55),(0,-.5,.34)],.035,'#3B2A20',lw=.7); cyl(0,-.5,.24,.11,.12,'#3B2A20',n=10,lw=.7); lathe(0,-.5,-.42,[(.01,0),(.24,.08),(.36,.36),(.24,.62),(.1,.68)],'#FFD36A',12,em=.75,smooth=False)
    if P: wall(90,lambda:globe(4.15,.7))
    else: [wall(a,lambda:globe(2.0,.72)) for a in(101,79)]
    X,Y=c.G(cx,far); T=th+.14
    with at(X,Y,0,rz):
        with at(0,-td/2):
            table(tw,td,th,t=.14,leg=.24); f=-td/2+.09; box(0,f,th*.5,tw-.7,.06,th*.44,WOOD,.8)
            n=2 if P else 3
            for i in range(n): x=(tw-.7)*((i+.5)/n-.5); box(x,f-.04,th*.55,(tw-.7)/n-.12,.04,th*.34,PALE,.7); ball(x,f-.1,th*.71,.06,GOLD,lw=.7)
            on(1.5 if P else 2.5,td*.72 if P else td*.8,T,DARK); on(1.42 if P else 2.4,td*.72-.08 if P else td*.8-.1,T+.008,'#2F4A44',.6)
            def put(g,a,b,r=0,m=1):
                with at(a,b,T,r,k*m): g()
            if P:
                cord=[(-.62,1.08,T+.12),(.15,.95,T+.03),(.1,.0,T+.03),(-.72,-.22,T+.08)]
                put(receiver,-.95,1.42); put(headphones,-1.15,-.25,8,.85); put(chimney_lamp,1.35,1.55); put(mug,1.4,.3,-20)
                put(lambda:key(1.25),1.12,-.95,14); put(pad,-1.1,-1.35,8); put(lambda:reed((-.3,-.2,.03),(.3,.2,.03),.03,GOLD),-.2,-1.45)
            else:
                cord=[(-2.2,.8,T+.12),(-1.2,.75,T+.03),(-1.5,-.4,T+.03),(-2.4,-.3,T+.08)]
                put(receiver,-2.72,1.12,4); put(headphones,-2.88,-.25,10,.88); put(pad,-2.75,-1.14,8,.95); put(lambda:reed((-.3,-.22,.03),(.32,.2,.03),.03,GOLD),-1.75,-1.1)
                put(chimney_lamp,2.95,1.1); put(lambda:key(1.35),2.55,.1,12); put(mug,3.0,-.95,-20)
            tube(curve(lambda t:tuple((1-t)**3*a+3*t*(1-t)**2*b+3*t*t*(1-t)*g+t**3*d for a,b,g,d in zip(*cord)),14),.028,'#3B2A20',lw=.6)
        if P: round_rug(0,-td-1.35,1.95,'#1F6E78','#2A8C96',GOLD)
        a,b=(0,-td-1.25) if P else (-.2,-td-.85)
        with at(a,b,0,0,1.35 if P else 1.5): stool(0,0,.45,.42,TEAL)
    boards('#A9704A'); return c,SUN,{}

# ---- the Stranger's table
SKINS=dict(sand='#F0B884',honey='#E0A070',tan='#C98A5A',bronze='#B5784A',umber='#8A5534'); LOOK={}
def paint(n):   # the people's model names its colors by place (art/people/model.py); here a color is one of the person's, or its own
    if n[0]=='#': return rgb(n)
    p=body.PLACES[n]; c=rgb(p['color']) if 'color' in p else tint(LOOK[p['of']],p.get('tint',1)); return mixc(paint(p['over']),c,p['mix']) if 'over' in p else c
body.place=paint
def head_wrap(c):
    body.loft([(.43,.285,.275,0,.01),(.56,.33,.31,0,.03),(.7,.27,.26,0,.05),(.78,.12,.12,0,.05)],c); body.limb([(-.28,-.18,.47),(.02,-.3,.6),(.28,-.16,.66)],[.05,.06,.05],c,.7); body.limb([(.27,.12,.5),(.38,.14,.3),(.36,.12,.08)],[.06,.075,.05],c,flat=.5)
def turban(c):
    body.loft([(.45,.3,.29,0,.015),(.58,.36,.34,0,.02),(.74,.32,.3,0,.04),(.84,.16,.16,0,.05)],c)
    for z,lean in((.56,12),(.68,-13)):
        with at(0,.02,z,ry=lean): body.loft([(-.05,.335,.315),(0,.355,.335),(.05,.325,.305)],c,.7)
def person(coat,skin,hair='#3A241A',do='crop',hat=None,arms=('table','table'),w=1.0,sit=True,trim=GOLD,scarf=None,beard=None,face='cheerful',turn=0,nod=0,extra=None,holds=None):
    """one of the people approved in A3, looking to -y, seated or standing. The feet are at 0; seated, the hips are behind them"""
    LOOK.update(skin=SKINS[skin],hair=hair,scarf=scarf or trim); b=body; T,L=b.TOP,b.LEG
    if sit:
        for s in(-1,1): b.sitting(s,w)
    else:
        for s in(-1,1): b.leg(s,w)
    with at(0,b.BACK if sit else 0,b.SEAT-L if sit else 0):
        if sit: b.loft([(L-.14,.33*w,.25),(L+.06,.3*w,.22),(b.up(.25),.265*w,.2),(b.up(.7),.35*w,.22),(b.up(.93),.3*w,.18),(T,.12,.12)],coat)
        else: b.loft([(.06,.42*w,.33),(.6,.34*w,.27),(b.up(.25),.265*w,.2),(b.up(.7),.35*w,.22),(b.up(.93),.3*w,.18),(T,.12,.12)],coat)
        zb=b.up(.22); b.loft([(zb,.28*w,.212),(zb+.1,.276*w,.21)],'belt',.7); b.wedge([(-.13,-.2,b.up(.95)),(.13,-.2,b.up(.95)),(0,-.235,b.up(.5)),(0,-.1,b.up(.8))],'shirt',.7)
        for s,pose in zip((-1,1),arms):
            z=b.SHOULDER; a=Vector((s*.25*w,0,z)); e,h=[Vector(v) for v in {'table':((s*.44*w,-.16,z-.32),(s*.26*w,-.6,z-.28)),'cup':((s*.45*w,-.14,z-.34),(s*.12*w,-.56,z-.2)),'raise':((s*.52*w,-.1,z-.3),(s*.36*w,-.46,z+.06)),'open':((s*.5*w,-.06,z-.32),(s*.62*w,-.42,z-.2)),'lap':((s*.45*w,0,z-.36),(s*.2*w,-.3,z-.56)),'chin':((s*.42*w,-.32,z-.3),(s*.12*w,-.42,z+.12)),'wave':((s*.56*w,-.05,z-.12),(s*.62*w,-.16,z+.34)),'down':((s*.45*w,.02,z-.36),(s*.4*w,-.2,z-.62))}[pose]]
            d=(h-e).normalized(); m=a.lerp(e,.3)+Vector((s*.035,0,.03)); b.limb([a,m,e,h-d*.04],[.075,.115,.1,.09],coat); b.limb([h-d*.09,h-d*.02],[.11,.115],trim,.6); b.limb([h-d*.02,h+d*.09,h+d*.17],[.062,.08,.045],'skin',.8,flat=.75)
        b.loft([(T-.05,.09,.09),(T+.12,.085,.085,0,-.01)],'neck',.6)
        if extra: extra(T,w)
        if holds:
            with at(-.34*w,-.6,b.SHOULDER+.08,0,1.5): cup(0,0,0)
        with at(0,-.02,T+.05,turn,b.HEAD,nod):
            b.skull(); b.face(face)
            if beard: b.beard(beard)
            if do=='scarf': b.headscarf()
            else: b.hair('shaved' if hat else do)
            if hat: (turban if hat[0]=='turban' else head_wrap)(hat[1])
def apron(T,w): plate(0,-.3,0,[(-.2,.35),(.2,.35),(.2,1.35),(-.2,1.35)],[],.04,CREAM,.8)
def cloak(T,w):
    """dusty from the road, the hood down"""
    c='#B08A5C'; body.loft([(.42,.5*w,.42,0,.08),(.95,.44*w,.33,0,.05),(1.4,.4*w,.27,0,.02),(1.66,.26*w,.2)],c); body.loft([(T-.1,.24,.22,0,.05),(T+.02,.29,.26,0,.07),(T+.12,.2,.19,0,.06)],'#94704A')
    for x,z in((-.2,.6),(.1,.52),(.24,.75)): body.wedge([(x-.05,-.36,z),(x+.06,-.36,z+.02),(x,-.35,z+.07),(x,-.3,z+.03)],'#D6B98A',0)
def pack():
    """the stranger's pack, a blanket rolled on top"""
    i=newid(); body.loft([(0,.3,.2),(.12,.34,.23),(.55,.3,.2),(.62,.24,.16)],'#8A5530',id=i); body.loft([(.36,.35,.24),(.64,.3,.2)],'#B07440',.8); [box(x,-.25,.18,.07,.04,.36,DARK,.6) for x in(-.15,.15)]; [box(x,-.275,.3,.09,.03,.08,GOLD,.5) for x in(-.15,.15)]
    cyl(-.4,0,.74,.13,.8,RED,rot=(0,90,0),n=10,smooth=False); [cyl(x,0,.74,.14,.05,GOLD,rot=(0,90,0),n=10,smooth=False,lw=.6) for x in(-.2,.15)]
def bench(l,h=.44): box(0,0,h-.09,l,.42,.09,WOOD); [box(x,0,0,.12,.34,h-.09,DARK) for x in(-l/2+.2,l/2-.2)]
def portrait(w,h):
    """the innkeeper in a red scarf, as Leila painted her"""
    plate(0,-.06,0,rect(0,0,w,h),[],.1,DARK); plate(0,-.12,0,rect(0,.09,w-.18,h-.18),[],.04,GOLD,.6); plate(0,-.15,0,rect(0,.13,w-.26,h-.26),[],.03,'#E8C890',.6); f=lambda pts,y,c,l=.6:plate(0,y,0,[(a*w,b_*h) for a,b_ in pts][::-1],[],.02,c,l)
    f([(-.32,.145),(-.28,.32),(-.12,.42),(.12,.42),(.28,.32),(.32,.145)],-.17,'#B5432F'); f([(-.22,.4),(-.24,.66),(-.14,.84),(.0,.88),(.14,.84),(.24,.66),(.22,.4),(0,.32)],-.19,'#C8453A'); f([(-.13,.5),(-.15,.66),(-.08,.76),(.08,.76),(.15,.66),(.13,.5),(.05,.41),(-.05,.41)],-.21,'#C98A5A')
    for s in(-1,1): f([(s*.065-.018,.58),(s*.065-.018,.65),(s*.065+.018,.65),(s*.065+.018,.58)],-.23,'#22140E',0)
    f([(-.06,.505),(0,.485),(.06,.51),(0,.465)],-.23,'#5A2418',0)
def map_(w,h):
    """Nasser's map: a coast, hills, and the road he took"""
    with at(0,-.03,0,ry=-3):
        plate(0,0,0,rect(0,0,w,h),[],.04,'#E8D2A0',.9); plate(0,-.03,0,[(-w/2+.02,.02),(-w*.2,.02),(-w*.26,h*.3),(-w*.4,h*.42),(-w/2+.02,h*.6)][::-1],[],.02,'#8FB8A0',.5)
        for x,z in((.0,.62),(.12,.66),(-.14,.7)): plate(x*w,-.03,z*h,[(-.09,0),(.09,0),(0,.13)],[],.02,'#C98A4C',.5)
        for i in range(12): t=(i+.5)/12; box(w*(-.24+.62*t),-.035,h*(.2+.55*t+.13*math.sin(6.283*t)),.06,.01,.025,'#A8382E',0,ry=-30)
        for x,z in((-.27,.18),(.4,.78)): cyl(x*w,-.02,z*h,.045,.03,RED,rot=(90,0,0),n=12,lw=.5)
        for s in(-1,1): ball(s*w*.44,-.04,h*.94,.03,DARK,lw=.5)
def night(w,h):
    """a window on the night, warm and dark, with a few stars"""
    a=arch(0,0,w,h,.3); plate(0,-.05,0,arch(0,-.1,w+.28,h+.25,.3),[],.14,DARK); plate(0,-.13,0,a,[],.04,'#2E1A18',.7)
    for x,z in((-.25,.72),(.12,.86),(.24,.55),(-.1,.4),(-.3,.3)): plate(x*w,-.16,z*h,[(-.025,0),(0,.035),(.025,0),(0,-.035)],[],.01,'#FFE9C2',0)
    box(0,-.17,0,.07,.05,h*.98,DARK,.6); box(0,-.17,h*.48,w,.05,.07,DARK,.6); box(0,-.2,-.2,w+.42,.4,.12,DARK,.8)
def stranger_table():
    """the full table at night: the innkeeper at its head, the regulars, their keepsakes, and the stranger on the bench"""
    if P: c=Cam(p=30,ortho=6.1); base=372; B,L,h=4.6,6,5.2; tw,td,cx,cy=3.7,1.5,322,500
    else: c=Cam(p=30,ortho=8.8); base=455; B,L,h=7.4,6,5.2; tw,td,cx,cy=5.7,1.5,570,600
    wall='#D9AA6C'; W=bay(c,base,B,L); th=.72; T=th+.12
    with W[0][1]:
        plaster(B,h,wall); joint(B,h)
        with at(0,0,2.42): portrait(1.0,1.2)
        with at(-1.55 if P else -2.4,0,1.75): map_(1.1 if P else 1.35,.95 if P else 1.1)
        with at(1.6 if P else 2.45,0,1.5): night(.85 if P else 1.05,1.55)
        for x in((-.85,.85) if P else (-1.25,1.25)): lamp_on_rope(x,2.75,.75)
    for i in(1,2):
        with W[i][1], at(0,0,.004): plaster(L,h,wall)
    X,Y=c.G(cx,cy)
    with at(X,Y):
        table(tw,td,th,leg=.18)
        def put(g,a,b_,r=0,k=1):
            with at(a,b_,T,r,k): g()
        put(lambda:book(0,0,0,.95,.62,'#8A3A22'),.1,-.28,-4); put(lambda:reed((-.28,-.12,.17),(.24,.2,.1),.02,DARK),.36,-.3); put(lambda:ink(0,0,0),.85,-.05,0,.7)
        far=td/2+.16
        def seat(x,y,r=0,**o):
            with at(x,y,0,r): person(**o)
        if P: folk=[(-1.35,dict(coat='#5F8A4A',skin='bronze',hat=('turban','#F4EAD2'),beard='full',arms=('raise','table'),holds=1,w=1.05)),(1.3,dict(coat='#D9932F',skin='umber',hair='#22161A',do='curly',arms=('cup','table'),trim='#F6E6C4'))]
        else: folk=[(-2.3,dict(coat='#5F8A4A',skin='bronze',hat=('turban','#F4EAD2'),beard='full',arms=('raise','table'),holds=1,w=1.05,turn=14)),(-1.15,dict(coat='#7A5A9C',skin='tan',hair='#2E1C16',do='bun',arms=('chin','table'),w=.9,turn=8)),(1.15,dict(coat='#D9932F',skin='umber',hair='#22161A',do='curly',arms=('table','cup'),trim='#F6E6C4',turn=-8)),(2.25,dict(coat='#A8382E',skin='honey',hair='#5A3018',beard='full',arms=('cup','table'),w=1.1,turn=-14))]
        for x,o in folk: seat(x,far,**o)
        with at(0,far+.55,0,0,1.02): person(coat='#C8453A',skin='tan',do='scarf',scarf='#F0E0BC',arms=('open','open'),trim='#F6E6C4',sit=False,extra=apron,nod=6)
        for x,y in((1.65,.3),) if P else ((-.78,.42),(1.45,.36),(1.95,.28)): put(lambda:cup(0,0,0),x*(.62 if P else 1),y,0,1.5)
        put(lambda:pot(.95),.72 if P else .78,.42); put(lambda:candle(0,0,0,.24),-.62 if P else -.62,.05)
        nx=-1.05 if P else -2.0
        with at(nx,-td/2-.72): bench(1.2 if P else 1.9)
        seat(nx if P else nx-.42,-td/2-.38,180,coat='#3F7F6A',skin='tan',hair='#2E1C16',do='crop',arms=('table','table'),w=1.05)
        if not P: seat(nx+.62,-td/2-.38,172,coat='#C0587A',skin='umber',hat=('wrap','#E9A33A'),arms=('table','lap'),w=.9)
        sx=1.55 if P else 2.35
        with at(sx+.05,-td/2-.55,0,-25): bench(1.1)
        seat(sx-.05,-td/2-.42,-56,coat='#94704A',skin='honey',hair='#3A241A',hat=('wrap','#C2A67C'),arms=('lap','open'),extra=cloak,trim='#94704A',turn=-8)
        with at(sx+.95,-td/2-.75,0,-18): pack()
    if not P: x,y=c.G(600,745); round_rug(x,y,2.4,'#A8382E','#C8453A',GOLD)
    else: x,y=c.G(320,625); round_rug(x,y,2.0,'#A8382E','#C8453A',GOLD)
    boards('#A56B3E'); return c,SUN,{}

if __name__=='__main__':
    os.makedirs('out',exist_ok=True); k,s=sys.argv[1:3]; c,sv,S=globals()[k](); print(k,s,len(F),'faces'); json.dump(S,open(f'out/{k}-{s}.json','w')); c.shoot(f'out/{k}-{s}.exr',sv,float(sys.argv[3]) if len(sys.argv)>3 else 2)
