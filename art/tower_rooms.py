"""The Signal Tower's ground floor: tower_rooms.py <ground|ground_open> <w|p> [supersample].
ground_open is the same room with its gate open, one lamp lit and the ninth hung: draw.py cuts those out."""
import sys,os
if __name__=='__main__': os.environ['SIZE']='1920x1080' if sys.argv[2]=='w' else '780x1688'
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from rooms import *
from inn_rooms import framed

def seen(c,boxes,name,g):
    """draws, and boxes what that covers in the picture"""
    n=len(V); g(); x,y=zip(*(c.px(v) for v in V[n:])); boxes[name]=[min(x),min(y),max(x),max(y)]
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
def gateway(opened):
    """the trial's gate at the top of the stair: the bars are down, or up in the arch and the light strong"""
    plate(0,-.04,0,arch(0,0,1.9,2.35,.1),[],.2,tint('#BDB0A0',.72)); plate(0,-.12,0,arch(0,0,1.45,2.05,.1),[],.1,'#FFE08A' if opened else '#FFC24D',em=1.1 if opened else .5)
    lift=1.45 if opened else 0
    for x in(-.54,-.27,0,.27,.54):
        h=2.0-.9*x*x
        if h>lift: box(x,-.24,lift,.08,.08,h-lift,'#3B2A20',.7)
    for z in((1.55,) if opened else (.55,1.35)): box(0,-.27,z,1.45,.06,.09,'#3B2A20',.7)

def ground(opened=False):
    """the stair and its letter lamps climb the round wall. A chapter has eight letters, or nine: lamp2
    to lamp9 (bottom first) hang here, dark, as in the approved picture, and lamp1 is one step further
    down, bare until a chapter of nine"""
    # the approved picture's numbers, but the stair stands lower: 126 on a phone and 16 on a computer,
    # so the gate is below the room switch at 360x640 and 1280x720
    c=Cam(p=30,ortho=9.2 if P else 18.6); r=6.4 if P else 9.4; cx,cy=(390,1111) if P else (960,1031); x0,y0=c.G(cx,cy); st='#BDB0A0'; S={}; boxes={}; h=13.0 if P else 12.0
    a0,a1,top=((50,106,3.9) if P else (28,112,3.1)); n=26
    with at(x0,y0):
        drum(r,h,st)
        for i in range(n):
            a=a0+(a1-a0)*i/n; b=a+(a1-a0)/n; z=top*(i+1)/n; ri,ro=r-1.5,r; v=[(q_*math.cos(R(t)),q_*math.sin(R(t)),zz) for zz in(max(0,z-.55) if i>2 else 0,z) for q_,t in((ri,a),(ro,a),(ro,b),(ri,b))]; add(v,[(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],'#D9CBB4',.8)
        ae=a1+(19 if P else 13); v=[(q_*math.cos(R(t)),q_*math.sin(R(t)),zz) for zz in(top-.55,top) for t in [a1+(ae-a1)*j/4 for j in range(5)] for q_ in(r-1.7,r)]
        add(v,[(2*j,2*j+2,2*j+3,2*j+1)[::-1] for j in range(4)]+[(10+2*j,10+2*j+1,10+2*j+3,10+2*j+2) for j in range(4)]+[(2*j,10+2*j,12+2*j,2*j+2) for j in range(4)]+[(8,18,19,9),(0,1,11,10)],'#D9CBB4',.8)
        for i in range(0,n+1,3): a=a0+(a1-a0)*i/n; z=top*i/n; q_=r-1.42; cyl(q_*math.cos(R(a)),q_*math.sin(R(a)),z,.045,.85,DARK,n=8,lw=.6)
        tube([((r-1.42)*math.cos(R(a0+(a1-a0)*i/n)),(r-1.42)*math.sin(R(a0+(a1-a0)*i/n)),top*i/n+.85) for i in range(n+1)],.05,GOLD,lw=.8)
        am=(a1+ae)/2; gx,gy=(r-.05)*math.cos(R(am)),(r-.05)*math.sin(R(am))
        with at(gx,gy,top,am-90): seen(c,boxes,'gateway',lambda:gateway(opened))
        S['gate']=c.px((x0+gx,y0+gy,top))   # where a trial's sign hangs: the foot of the arch
        S['gateway']=c.px((x0+gx,y0+gy,top+1.175))
        for i in range(9):
            t=(i-.6)/8; a=a0+(a1-a0)*t; z=top*t+1.95; q_=r-.55; X,Y=q_*math.cos(R(a)),q_*math.sin(R(a)); name=f'lamp{i+1}'
            S[name]=c.px((x0+X,y0+Y-.05,z)); lit=opened and i==4   # one lamp: its light is what's cut out
            def globe():
                with at(X,Y-.05,z): lathe(0,0,-.36,[(.01,0),(.24,.08),(.36,.36),(.24,.62),(.1,.68)],'#FFD36A' if lit else '#8C8078',12,em=.75 if lit else 0,smooth=False)
            if i or opened:
                with at(X,Y,z,a-90): tube([(0,.55,.55),(0,.0,.62),(0,-.05,.4)],.035,'#3B2A20',lw=.6); cyl(0,-.05,.3,.12,.12,'#3B2A20',n=10,lw=.6)
                seen(c,boxes,name,globe)
        if not opened:   # the bare place, boxed as the lamp a nine-letter chapter hangs on it
            dx,dy=(S['lamp1'][k]-S['lamp2'][k] for k in(0,1)); l,t,rt,bt=boxes['lamp2']; boxes['lamp1']=[l+dx,t+dy,rt+dx,bt+dy]
        if not P:
            for a,z in((150,1.8),(163,3.6)):
                with at((r-.05)*math.cos(R(a)),(r-.05)*math.sin(R(a)),0,a-90): window(0,-.02,z,.7,1.3,'#FFC24D',DARK)
    x,y=c.G(395,1075) if P else c.G(960,790); round_rug(x,y,2.6 if P else 2.9,'#1F6E78','#2A8C96',GOLD)
    # the signs end above the next step's bar at 360x640 and 1280x720: up from 1255 and from 790/800
    if P: framed(c,boxes,'lessons',200,1085,18,1.3,desk); framed(c,boxes,'instant',600,1085,0,1.3,signal); S.update(lessons=(200,1085),instant=(600,1085))
    else: framed(c,boxes,'lessons',430,770,22,1.2,desk); framed(c,boxes,'instant',1500,770,0,1.3,signal); S.update(lessons=(430,770),instant=(1500,770))
    S['_boxes']=boxes; boards('#A9704A'); return c,SUN,S
def ground_open(): return ground(True)

if __name__=='__main__':
    os.makedirs('out',exist_ok=True); k,s=sys.argv[1:3]; c,sv,S=globals()[k](); json.dump(S,open(f'out/{k}-{s}.json','w')); c.shoot(f'out/{k}-{s}.exr',sv,float(sys.argv[3]) if len(sys.argv)>3 else 2)
