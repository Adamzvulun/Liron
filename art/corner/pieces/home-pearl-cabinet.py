"""The pearl cabinet (#1908): inlaid with mother-of-pearl, a mirror over it, a candle and a jug."""
import math
from toon import at,box,lathe,ball,plate,rect,arch,cyl
from _models import GOLD,CREAM

PEARL,WARM,FACE='#F3E6CE','#D9A24A','#5E3822'
STAR=[((.09 if i%2==0 else .045)*math.sin(math.pi*i/4),(.09 if i%2==0 else .045)*math.cos(math.pi*i/4)) for i in range(8)][::-1]
def diamond(a,b): return [(-a,0),(0,-b),(a,0),(0,b)]

def piece(state=None):
    w,d=2.42,.72; c='#4A2C1C'
    for x in(-1,1):
        for y in(-1,1): box(x*(w/2-.12),y*(d/2-.12),0,.14,.14,.2,'#2A1810')
    box(0,0,.18,w,d,1.05,c); box(0,0,1.23,w+.14,d+.1,.09,'#38200F')
    for r in range(3):
        for s in(-1,0,1):
            x=s*w/3; z=.27+.31*r
            plate(x,-d/2-.02,z,rect(0,0,w/3-.07,.27),[],.03,FACE,.7); plate(x,-d/2-.04,z+.135,diamond(.3,.11),[],.012,PEARL,.4); plate(x,-d/2-.05,z+.135,diamond(.19,.07),[],.012,FACE,.3); ball(x,-d/2-.09,z+.135,.035,GOLD,lw=.4,n=10)
    for z in(.21,1.17):
        for i in range(20): plate(-w/2+.05+(w-.1)*(i+.5)/20,-d/2-.012,z,diamond(.035,.035),[],.012,(PEARL,WARM)[i%2],.15)
    for y in range(4):
        with at(w/2+.012,-d/2+d*(y+.5)/4,0,90): plate(0,0,.72,diamond(.08,.3),[],.012,PEARL if y%2 else WARM,.3)
    plate(0,d/2-.16,1.32,arch(0,0,1.7,1.9,.3),[],.1,c); plate(0,d/2-.22,1.32,arch(0,.14,1.36,1.6,.3),[],.03,WARM,.5); plate(0,d/2-.245,1.32,arch(0,.18,1.26,1.5,.3),[],.02,'#CFE0D8',.5)
    for a in(-.35,.05): plate(0,d/2-.262,1.5,[(a,.3),(a+.1,.3),(a+.45,1.05),(a+.35,1.05)],[],.006,'#EAF3EC',0)
    for s in(-1,1):
        for i in range(4): plate(s*.765,d/2-.222,1.5+.24*i,diamond(.045,.09),[],.012,PEARL,.2)
    plate(0,d/2-.225,3.13,STAR,[],.02,PEARL,.3)
    cyl(-.95,-.1,1.32,.13,.04,GOLD,lw=.7,n=16); cyl(-.95,-.1,1.35,.055,.2,CREAM,n=12,lw=.7); lathe(-.95,-.1,1.58,[(.02,0),(.06,.07),(.01,.2)],'#FFC24D',10,em=1.6,lw=.6)
    lathe(.95,-.08,1.32,[(.085,0),(.16,.11),(.145,.24),(.06,.34),(.094,.41)],'#2A8C96',18,lw=.8)
