"""The city gate from outside, shut or open: gate.py <shut|opened> <w|p> [supersample]. The screens
before the square show it (#1047)."""
import sys,os
if __name__=='__main__': os.environ['SIZE']='1920x1080' if sys.argv[2]=='w' else '780x1688'
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from rooms import *
def half(gw,gh,s):
    """one leaf's outline: the arch's left (s=-1) or right half, its hinge at x=0"""
    a=arch(0,0,gw,gh,.3); side=[(x-s*gw/2,z) for x,z in a if x*s>=-1e-6]; mid=(-s*gw/2,0)
    return [mid]+side if s>0 else side+[mid]
def leaf(gw,gh,s):
    plate(0,0,0,half(gw,gh,s),[],.18,WOOD,.9)
    for i in range(1,5): x=-s*gw/2*i/5; box(x,-.1,.02,.04,.03,(gh-gw/2*1.3)+gw/2*(i/5)*.9,DARK,0)
    for z in(.55,gh*.36,gh*.62): box(-s*gw/4,-.11,z,gw/2-.12,.05,.17,'#4A3A34',.7); [ball(-s*gw/2*(i+.5)/4,-.15,z+.085,.05,GOLD,lw=.5) for i in range(4)]
    cyl(-s*gw*.4,-.16,gh*.45,.17,.06,GOLD,n=20,rot=(90,0,0)); cyl(-s*gw*.4,-.2,gh*.45,.09,.04,DARK,n=16,rot=(90,0,0),lw=.5)
def tower_(x,y,r,h,s0,roof_):
    cyl(x,y,0,r+.18,.35,tint(s0,.86),n=36); cyl(x,y,0,r,h,s0,n=36)
    for z in(h*.42,h*.72): plate(x,y-r,z,arch(0,0,.42,.95,.3),[],.1,'#FFC24D',em=.8,lw=.8)
    lathe(x,y,h,[(r,0),(r+.3,.12),(r+.3,.45),(r-.1,.45)],tint(s0,1.07),36)
    for i in range(12): a=R(30*i+15); box(x+(r+.16)*math.cos(a),y+(r+.16)*math.sin(a),h+.45,.36,.22,.38,s0,.8,rz=30*i+105)
    FLAT(x,y,h+.45,[(r*.92,0),(r*.6,.75),(.04,2.1)],roof_,n=10)
    tube([(x,y,h+2.45),(x,y,h+3.25)],.04,'#3B2A20'); add([(x,y,h+3.22),(x,y,h+2.72),(x+.85,y,h+2.97)],[(0,1,2),(2,1,0)],GOLD)
def wall(w,h,s0,n):
    """a length of city wall: blank stone, a ledge and teeth"""
    plate(0,.25,0,rect(0,0,w,h),[],.5,s0); marks(w,h,tint(s0,.87),n,int(w*7),0); box(0,.05,0,w,.3,.3,tint(s0,.86)); ledge(w,h,tint(s0,1.07),.7,.24); battlements(w,h+.24,s0)
def scene(opened):
    o=warm; s0=o['sand']
    if P: c=Cam(p=30,ortho=9.2); base,B,L,h=1080,7.6,10,4.4; gw,gh,pw,ph,tr,th=3.5,5.2,5.2,6.8,1.05,7.4
    else: c=Cam(p=30,ortho=20); base,B,L,h=740,11,13,3.7; gw,gh,pw,ph,tr,th=3.7,4.8,5.8,6.0,1.3,6.0
    y=c.G(0,base)[1]; W=bay(c,base,B,L)
    with W[0][1]:
        for s in(-1,1): 
            with at(s*(pw/2+(B-pw)/4),0,0): wall((B-pw)/2,h,s0,4)
        stone=mixc(s0,'#FFFFFF',.12); plate(0,0,0,rect(0,0,pw,ph),[arch(0,.02,gw,gh,.3)],1.1,stone,inside=mixc(s0,'#E08A4A',.45)); 
        outer=arch(0,0,gw+.6,gh+.3,.3)[::-1]; inner=arch(0,0,gw,gh,.3)[::-1]
        for i in range(1,len(outer)-2,2):
            a,b,c_,d=outer[i],outer[i+2],inner[i+2],inner[i]; add([(p[0],-.6,p[1]) for p in(a,d,c_,b)],[(0,1,2,3)],o['dome'] if (i//2)%2 else '#F7E2B4',.6)
        sp=gh-gw/2*1.3
        for s in(-1,1):
            for k in range(5): box(s*(gw/2+.15),-.59,sp*k/5,.3,.08,sp/5,o['dome'] if k%2 else '#F7E2B4',.6)
            box(s*(pw/2-.45),-.6,gh*.62+.75,.09,.34,.09,'#3B2A20'); lantern(s*(pw/2-.45),-.82,gh*.62,1.5)
        ledge(pw+.3,ph,tint(s0,1.05),1.3,.26)
        m=int(pw/.62)|1
        for i in range(m): plate(-pw/2+pw*(i+.5)/m,-.55,ph+.26,[(-.2,0),(.2,0),(.2,.26),(0,.5),(-.2,.26)],[],.24,tint(s0,1.05),.8)
        disc(0,-.62,gh+(ph-gh)/2+.1,.42,.1,'#F9E9C4'); compass_z=gh+(ph-gh)/2+.1
        for i in range(4):
            a=R(90*i); add([(.36*math.cos(a),-.7,compass_z+.36*math.sin(a)),(.1*math.cos(a+R(90)),-.7,compass_z+.1*math.sin(a+R(90))),(.1*math.cos(a-R(90)),-.7,compass_z+.1*math.sin(a-R(90)))],[(0,1,2),(2,1,0)],TEAL if i%2 else RED,.6)
        for s in(-1,1):
            if opened:
                with at(s*gw/2,.55,0,s*-78): leaf(gw,gh,s)
            else:
                with at(s*gw/2,.1,0): leaf(gw,gh,s)
    for s in(-1,1): tower_(s*B/2,y,tr,th,tint(s0,1.02),o['roof'] if s<0 else TEAL)
    for i in(1,2):
        with W[i][1]: wall(L,h,tint(s0,.97),14)
    # the way in: a brick road, and behind the doors the street it leads to
    X=c.px((0,y,0))[0]
    path(c,[(X,base-10),(X+(20 if P else 30),base+120),(X-(30 if P else 60),base+320),(X+(10 if P else 20),base+520),(X,base+840)],1.15)
    if opened:   # what the open doors let you see
        path(c,[(X,base-10),(X-25,base-90),(X+15,base-170),(X,base-240)],.95)
        with c.at(X,base-(215 if P else 235),0,.75): fountain()
        for s in(-1,1): px,py=c.G(X+s*(105 if P else 130),base-110); planter(px,py,.5,s=s+7)
    for s in(-1,1):
        with at(s*(gw/2+.55),y-1.15,0): planter(0,0,.42,s=s+3)
    for px,py,k in ([(70,1330,1),(715,1390,2),(100,1600,3)] if P else [(560,900,1),(1390,930,2),(250,1000,3)]): X_,Y_=c.G(px,py); planter(X_,Y_,.55,s=k+4)
    for px,py in ([(700,1150),(745,1180)] if P else [(1540,830),(1600,860),(330,850)]): X_,Y_=c.G(px,py); barrel(X_,Y_,1.1)
    for px,py in ([(90,1190),(700,1550)] if P else [(150,760),(1780,780)]):
        with c.at(px,py): palm(3.6)
    a=(-pw/2,y-.75,ph-.3)
    for s in(-1,1): bunting((s*pw/2,y-.75,ph-.6),(s*(B/2-tr*.6),y-tr-.1,h+.6),(RED,TEAL,GOLD,'#7A5A9C')[::s],3 if P else 5,.6)
    tiles('#E6C48E','#E2BF88',B,y); roofs(c,B,y); return c,SUN,{}
def shut(): return scene(False)
def opened(): return scene(True)
if __name__=='__main__':
    os.makedirs('out',exist_ok=True); k,s=sys.argv[1:3]; c,sv,S=globals()[k](); json.dump(S,open(f'out/{k}-{s}.json','w')); c.shoot(f'out/{k}-{s}.exr',sv,float(sys.argv[3]) if len(sys.argv)>3 else 2)
