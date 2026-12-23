"""The Signal Tower's two rooms: tower_rooms.py <room> <w|p>. Laid out like rooms.py's, run by draw.py."""
import sys,os
if __name__=='__main__': os.environ['SIZE']='1920x1080' if sys.argv[2]=='w' else '780x1688'
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from rooms import *

def ids(draw):
    """draws, and says which faces that made: what draw.py cuts out or measures"""
    a=toon._id[0]; draw(); return list(range(a+1,toon._id[0]+1))
def drum(r,h,cc,a0=-5,a1=185,n=40):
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

# ---- the ground floor
def desk():
    table(2.5,1.05,.85); box(0,-.44,.55,2.2,.06,.28,WOOD,.8); [ball(x,-.5,.69,.05,GOLD,lw=.6) for x in(-.6,.6)]
    with at(.35,-.12,.97): key(1.15)
    paper(-.65,-.1,.97,.72,.55,8,4); candle(-.98,.3,.97,.26); lathe(.95,.28,.97,[(.12,0),(.14,.04),(.05,.08),(.05,.2)],GOLD,14,lw=.7); lathe(.95,.28,1.17,[(.2,.0),(.22,.12),(.01,.2)],TEAL,16,lw=.8); stool(-.1,-1.0,.5,.32,TEAL)
def signal():
    for a in(90,210,330): beam((.75*math.cos(R(a)),.75*math.sin(R(a)),0),(.1*math.cos(R(a)),.1*math.sin(R(a)),1.25),.09,DARK)
    cyl(0,0,1.2,.16,.12,GOLD,n=16)
    with at(0,0,1.85,-42):
        lathe(0,.45,0,[(.5,0),(.52,.12),(.52,.8),(.46,.95)],TEAL,28,rot=(90,0,0)); lathe(0,-.42,0,[(.56,0),(.6,.06),(.56,.14)],GOLD,28,rot=(90,0,0)); disc(0,-.56,0,.5,.04,'#FFE08A')
        for z in(-.3,-.1,.1,.3): box(0,-.62,z-.03,2*math.sqrt(.25-z*z),.05,.07,'#3B2A20',.5)
        box(0,.15,.5,.34,.34,.2,TEAL,.8); tube([(.5,.1,.2),(.78,.1,.15),(.78,.1,-.15),(.5,.1,-.2)],.045,GOLD,lw=.7)
def gateway(open_):
    """the trial's gate at the top of the stair: the bars are down, or up in the arch and the light strong"""
    plate(0,-.04,0,arch(0,0,1.9,2.35,.1),[],.2,tint('#BDB0A0',.72)); plate(0,-.12,0,arch(0,0,1.45,2.05,.1),[],.1,'#FFE08A' if open_ else '#FFC24D',em=1.1 if open_ else .5)
    lift=1.45 if open_ else 0
    for x in(-.54,-.27,0,.27,.54):
        h=2.0-.9*x*x
        if h>lift: box(x,-.24,lift,.08,.08,h-lift,'#3B2A20',.7)
    for z in((1.55,) if open_ else (.55,1.35)): box(0,-.27,z,1.45,.06,.09,'#3B2A20',.7)
SLOTS=9   # the longest chapter's letters (content/morse/questline.json)
def ground(on=False):
    """the stair and its letter lamps climb the round wall. Drawn with every lamp dark and the gate shut;
    `on` is the same room lit and open, which the cut-outs are taken from. The ninth lamp's place is left
    bare: only a chapter of nine letters hangs one there"""
    c=Cam(p=30,ortho=9.2 if P else 18.6); r=6.4 if P else 9.4; cx,cy=(390,1095) if P else (960,1035); x0,y0=c.G(cx,cy); st='#BDB0A0'; S={}; h=12.0
    a0,a1,top=((47,106,3.6) if P else (28,112,3.1)); n=26; lamp_ids=[]
    with at(x0,y0):
        drum(r,h,st)
        for i in range(n):
            a=a0+(a1-a0)*i/n; b=a+(a1-a0)/n; z=top*(i+1)/n; ri,ro=r-1.5,r; v=[(q_*math.cos(R(t)),q_*math.sin(R(t)),zz) for zz in(max(0,z-.55) if i>2 else 0,z) for q_,t in((ri,a),(ro,a),(ro,b),(ri,b))]; add(v,[(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],'#D9CBB4',.8)
        ae=a1+(19 if P else 13); v=[(q_*math.cos(R(t)),q_*math.sin(R(t)),zz) for zz in(top-.55,top) for t in [a1+(ae-a1)*j/4 for j in range(5)] for q_ in(r-1.7,r)]
        add(v,[(2*j,2*j+2,2*j+3,2*j+1)[::-1] for j in range(4)]+[(10+2*j,10+2*j+1,10+2*j+3,10+2*j+2) for j in range(4)]+[(2*j,10+2*j,12+2*j,2*j+2) for j in range(4)]+[(8,18,19,9),(0,1,11,10)],'#D9CBB4',.8)
        for i in range(0,n+1,3): a=a0+(a1-a0)*i/n; z=top*i/n; q_=r-1.42; cyl(q_*math.cos(R(a)),q_*math.sin(R(a)),z,.045,.85,DARK,n=8,lw=.6)
        tube([((r-1.42)*math.cos(R(a0+(a1-a0)*i/n)),(r-1.42)*math.sin(R(a0+(a1-a0)*i/n)),top*i/n+.85) for i in range(n+1)],.05,GOLD,lw=.8)
        am=(a1+ae)/2; gx,gy=(r-.05)*math.cos(R(am)),(r-.05)*math.sin(R(am))
        with at(gx,gy,top,am-90): gate_ids=ids(lambda:gateway(on))
        # the gate's sign hangs from the foot of its arch; on a phone from lower, clear of the lamps
        S['gate']=c.px((x0+gx,y0+gy,top-(.35 if P else 0))); S['gateway']=c.px((x0+gx,y0+gy,top+1.175))
        for i in range(SLOTS):
            t=(i+.4)/SLOTS; a=a0+(a1-a0)*t; z=top*t+(1.7 if P else 1.95); q_=r-.55; X,Y=q_*math.cos(R(a)),q_*math.sin(R(a))
            S[f'lamp{i+1}']=c.px((x0+X,y0+Y-.05,z))
            if i==SLOTS-1: break
            def hung():
                with at(X,Y,z,a-90): tube([(0,.55,.55),(0,.0,.62),(0,-.05,.4)],.035,'#3B2A20',lw=.6); cyl(0,-.05,.3,.12,.12,'#3B2A20',n=10,lw=.6)
                with at(X,Y-.05,z): globe.extend(ids(lambda:lathe(0,0,-.36,[(.01,0),(.24,.08),(.36,.36),(.24,.62),(.1,.68)],'#FFD36A' if on else '#8C8078',12,em=.75 if on else 0,smooth=False)))
            globe=[]; lamp_ids.append((ids(hung),globe))
        if not P:
            for a,z in((150,1.8),(163,3.6)):
                with at((r-.05)*math.cos(R(a)),(r-.05)*math.sin(R(a)),0,a-90): window(0,-.02,z,.7,1.3,'#FFC24D',DARK)
    x,y=c.G(390,1025) if P else c.G(960,770); round_rug(x,y,2.6 if P else 2.9,'#1F6E78','#2A8C96',GOLD)
    spots=dict(lessons=(200,1085),instant=(600,1085)) if P else dict(lessons=(430,765),instant=(1500,770))
    boxes={}
    for name,g,rz in(('lessons',desk,18 if P else 22),('instant',signal,0)):
        S[name]=spots[name]
        with c.at(*spots[name],rz,1.3 if P else 1.2): boxes[name]=ids(g)
    # one middle lamp stands for all of them
    hung,globe=lamp_ids[3]; boxes.update(lamp=globe,gate=gate_ids)
    S['boxes']=boxes; S['lit_as']='ground_lit'
    S['cuts']={'lamp':dict(ids=hung[1:],at='lamp4',lit=True,halo=True),'lamp-dark':dict(ids=hung,at='lamp4'),'gate':dict(ids=gate_ids,at='gateway',lit=True,halo=True)}
    boards('#A9704A'); return c,SUN,S
def ground_lit(): return ground(True)

# ---- the lamp room
def lectern():
    FLAT(0,0,0,[(.5,0),(.5,.12),(.16,.24),(.13,.95),(.2,1.05)],WOOD,n=8)
    with at(0,0,1.12,0,1,24): box(0,0,0,1.35,.95,.1,WOOD); box(0,-.5,.0,1.35,.08,.17,DARK); book(0,0,.1,1.15,.75,TEAL)
    add([(.12,-.52,1.0),(.24,-.52,1.0),(.24,-.56,.55),(.18,-.56,.62),(.12,-.56,.55)],[(0,4,3,2,1)],RED,.7)
def sending():
    table(2.2,1.0,.85)
    with at(.1,-.05,.97): key(1.75)
    paper(-.8,.1,.97,.45,.55,-8,4); stool(0,-1.05,.5,.34,RED)
def radio():
    """the shut Radio Room door. Returns the faces of the spark over it"""
    plate(0,-.02,0,arch(0,0,2.0,3.1,.1),[],.2,'#94897E'); plate(0,-.12,0,arch(0,0,1.5,2.75,.1),[],.12,'#8A5530'); [box(x,-.19,.02,.035,.03,2.4,DARK,0) for x in(-.4,0,.4)]
    for z in(.55,1.75): box(0,-.2,z,1.42,.06,.15,'#3B2A20',.7)
    box(.42,-.27,1.05,.4,.14,.36,GOLD); tube(curve(lambda t:(.42+.13*math.cos(math.pi*t),-.27,1.4+.2*math.sin(math.pi*t)),8),.035,'#8E8274',lw=.8); disc(.42,-.36,1.23,.05,.03,'#3B2A20',0)
    disc(0,-.05,3.62,.42,.08,DARK,.9); disc(0,-.1,3.62,.34,.05,TEAL,.7)
    return ids(lambda:plate(0,-.16,3.42,[(-.12,.1),(.08,.62),(.05,.36),(.2,.36),(-.02,-.14),(.02,.18),(-.12,.18)],[],.06,GOLD,.8,em=.05))
def great_lamp():
    """returns the faces of its glass"""
    FLAT(0,0,0,[(.95,0),(.95,.2),(.55,.3),(.5,1.0),(.8,1.1),(.8,1.25)],'#7A4A28',n=8); glass=ids(lambda:FLAT(0,0,1.25,[(.6,0),(.74,.4),(.74,1.1),(.6,1.5)],'#FFE08A',n=8,em=1.3))
    [FLAT(0,0,1.25+z,[(a,0),(a+.08,.05),(a,.1)],GOLD,n=8,lw=.8) for z,a in((0,.62),(.33,.73),(.68,.76),(1.03,.74),(1.4,.62))]; FLAT(0,0,2.75,[(.72,0),(.78,.1),(.3,.45),(.12,.6),(.1,.85)],TEAL,n=8)
    [beam((.72*math.cos(R(a)),.72*math.sin(R(a)),1.3),(.72*math.cos(R(a)),.72*math.sin(R(a)),2.75),.05,GOLD,lw=.6) for a in range(0,360,45)]
    return glass
def lamp():
    """the lamp room at the top of the tower: windows over the sea at night, the great lamp, three stations"""
    B,L,base=(4.4,12,700) if P else (7.4,17,465); c=Cam(p=30,ortho=9.2 if P else 20); W=bay(c,base,B,L); h=5.6 if P else 5.0; st='#BDB0A0'; S={}; spark=[]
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
                    with at(x,0,0): spark=radio(); S['radio']=c.px(tuple(t.f(np.array([[x,0,0]]))[0])); S['spark']=c.px(tuple(t.f(np.array([[x,-.16,3.66]]))[0]))
            marks(w,h,tint(st,.87),16 if i else 5,i+3,-.02,lambda x_,z_,X=X,ww=ww:z_<.35 or any(abs(x_-x)<ww/2+.55 for x in X) and z_<4.7)
    k=1.0 if P else 1.15; x,yy=c.G(390,735) if P else c.G(960,540)
    with at(x,yy,0,0,k): glass=great_lamp()
    S['great-lamp']=c.px((x,yy,2.0*k))
    spots=dict(codebook=(175,880),sending=(390,1085)) if P else dict(codebook=(500,740),sending=(985,765))
    boxes={}
    for name,g,rz in(('codebook',lectern,14 if P else 18),('sending',sending,-14 if P else -12)):
        S[name]=spots[name]
        with c.at(*spots[name],rz,1.45 if P else 1.35): boxes[name]=ids(g)
    x,yy=c.G(390,1050) if P else c.G(975,765); round_rug(x,yy,3.1 if P else 3.0,'#1F6E78','#2A8C96',GOLD)
    S['boxes']={**boxes,'great-lamp':glass}
    S['cuts']={'light':dict(ids=glass,at='great-lamp',glow=True),'spark':dict(ids=spark,at='spark',glow=True)}
    boards('#A9704A'); return c,SUN,S

if __name__=='__main__':
    os.makedirs('out',exist_ok=True); k,s=sys.argv[1:3]; c,sv,S=globals()[k](); json.dump(S,open(f'out/{k}-{s}.json','w')); c.shoot(f'out/{k}-{s}.exr',sv,float(sys.argv[3]) if len(sys.argv)>3 else 2)
