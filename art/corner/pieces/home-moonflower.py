"""The moonflower on its frame (#1957): buds by day, its flowers open."""
import random
from toon import at,cyl,lathe,plate,tube,tint
from _models import WOOD,GOLD,limb,star

STATES=('open',)

def piece(state=None):
    with at(0,0,0,32): plant(state=='open')   # its frame toward the player

def plant(open_):
    lathe(0,0,0,[(.3,0),(.36,.05),(.46,.5),(.52,.5),(.52,.6),(.42,.6)],'#C2703F',10,smooth=False); cyl(0,0,.54,.42,.04,'#4A3022',n=16,lw=.4)
    for s in(-1,1): tube([(s*.33,.05,.5),(s*.36,.05,1.5),(s*.24,.05,2.1),(0,.05,2.4)],.03,WOOD,lw=.6)
    for z in(1.0,1.45,1.9): tube([(-.36 if z<1.8 else -.3,.05,z),(.36 if z<1.8 else .3,.05,z)],.022,WOOD,lw=.4)
    s=random.Random(4); tube([(0,-.05,.55),(.3,-.06,.9),(-.25,-.06,1.35),(.25,-.05,1.8),(-.05,-.04,2.3)],.03,'#5E8A3A',lw=.5)
    for i in range(34):
        z=s.uniform(.75,2.45); w=.42 if z<1.7 else .42-(z-1.7)*.42; x=s.uniform(-w,w); a=s.uniform(-50,50)
        with at(x,-.08-s.uniform(0,.12),z,s.uniform(-35,35),1.25,ry=a): plate(0,0,0,[(0,.03),(-.07,.1),(-.1,.02),(0,-.14),(.1,.02),(.07,.1)][::-1],[],.015,tint('#5E8A3A',s.choice((1,1.12,.85))),.5)
    for x,z in((-.28,1.05),(.3,1.28),(-.14,1.62),(.2,1.98),(-.05,2.34),(.08,.86)):
        with at(x,-.27,z):
            if open_: plate(0,0,0,star(.21,.72),[],.02,'#FFFBEA',.7,em=.35); plate(0,-.02,0,star(.09,.4),[],.02,'#F5DE8A',0); lathe(0,-.03,0,[(.03,0),(.03,.03)],GOLD,8,rot=(90,0,0),lw=0)
            else: limb([(0,.02,-.12),(0,-.02,.04),(.01,-.03,.17)],[.02,.045,.008],'#EFE7C8',.6)
