"""The Market: market.py market <w|p> [supersample]. The street by day, empty of people. The app lays the
wares' board over the middle, so what is worth seeing stands above it and beside it."""
import sys,os
if __name__=='__main__': os.environ['SIZE']='1920x1080' if sys.argv[2]=='w' else '780x1688'
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from rooms import *
from scene import lamp as street_lamp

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
def house(o,rf,w=3.4,h=2.9):
    """a cottage without its ink spots: the top beam's ends are drawn in, as they pierce the roof, and the corner
    posts stand a little proud, as flush ones ink black where a beam meets them"""
    def tuck(p):
        q=p.copy(); q[(abs(abs(p[:,0])-w/2)<1e-6)&(abs(p[:,2]-h-.08)<1e-6),0]*=1-.4/w; return q
    with at(warp=tuck): cottage(o,rf,w,3.4,h,1.9)
    for s in(-1,1): box(s*(w/2-.09),-.02,0,.24,.13,h-.1,o['beam'],.7)
def market():
    o=dict(warm); H=.98
    if P:
        c=Cam(p=30,ortho=9.0); hs=[(5,318,45,'#D0703A'),(420,190,45,'#C8453A'),(800,290,-45,'#7A5A9C')]
        st=[(150,600,45,RED,0,3.0),(690,585,-45,TEAL,1,3.0)]
        # above the board, then what shows beside it on a tablet, and in the corners while the wares load
        crates=[(345,515,'#F0932E'),(425,615,'#C8453A'),(690,1470,'#8FB04E')]; barrels=[(470,470,.8),(72,1440,.8)]; sacks=[(525,570,'#D0703A'),(148,1478,'#E6B83C')]
        planters=[(500,225,.42,1)]; lamps=[(80,1130),(700,1130)]
    else:
        c=Cam(p=30,ortho=23); hs=[(35,330,45,'#D0703A'),(420,220,45,'#C8453A'),(800,190,-45,'#2A8C96'),(1205,150,45,'#D0703A'),(1470,220,-45,'#C8453A'),(1885,330,-45,'#7A5A9C'),(250,40,45,'#7A5A9C'),(1660,40,-45,'#2A8C96'),(940,20,45,'#C8453A')]
        st=[(300,520,45,RED,0,3.6),(115,880,45,GOLD,1,3.4),(1620,520,-45,TEAL,1,3.6),(1815,880,-45,'#7A5A9C',0,3.4)]
        crates=[(570,304,'#C8453A'),(645,264,'#F0932E'),(1304,302,'#8FB04E')]; barrels=[(1402,302,.95),(1358,254,.95),(70,1050,.95)]; sacks=[(150,1055,'#D0703A'),(1780,1050,'#E6B83C'),(1855,1035,'#8A3A22')]
        planters=[(735,232,.5,1),(1278,222,.5,4)]; lamps=[(300,1010),(1620,1010)]
        with c.at(955,325,0,.92): cloths(0,0)
    G=c.G
    for x,y,r,rf in hs:
        with c.at(x,y,r): house(o,rf)
    for x,y,r,cc,g,w in st:
        with c.at(x,y,r,H): stall(o,cc,g,w); box(0,-.58,2.46,w+.76,.06,.07,DARK,0)   # a rod in the hem: without it a line of light falls through the seam
    for x,y,cc in crates: crate(*G(x,y),cc,rz=20 if P else 25)
    for x,y,k in barrels: barrel(*G(x,y),k)
    for x,y,cc in sacks: sack(*G(x,y),cc)
    for x,y,r,s in planters: planter(*G(x,y),r,s=s)
    for x,y in lamps: street_lamp(x,y,c)
    # the sun stands a little further round than in the rooms: there the awnings' hem throws a thin broken line along the stalls' feet
    tiles('#E6C48E','#E2BF88',s=2.1,lw=.4); return c,(-.22,-.56,.80),{}

if __name__=='__main__':
    os.makedirs('out',exist_ok=True); k,s=sys.argv[1:3]; c,sv,S=globals()[k](); json.dump(S,open(f'out/{k}-{s}.json','w')); c.shoot(f'out/{k}-{s}.exr',sv,float(sys.argv[3]) if len(sys.argv)>3 else 2)
