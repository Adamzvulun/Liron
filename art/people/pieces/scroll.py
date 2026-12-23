"""The map scroll, rolled, held across the hand on the viewer's right."""
import model as m
from _lean import VIEWS, built, shapes
PLACES=dict(map_paper=dict(color='#F6E8C2'),map_tie=dict(color='#C8553D'),map_knob=dict(color='#8A5530'))
def held(x,y=-.21,z=.8):
    def roll(a,b,r,c,**k): m.limb([(x+a,y,z-a*.25),(x+b,y,z-b*.25)],[r,r],c,**k)
    roll(-.19,.21,.085,'map_paper'); roll(-.01,.05,.092,'map_tie',lw=.6)
    for a in(-.24,.21): roll(a,a+.06,.11,'map_knob',lw=.7)
def piece(): return {b:{v:dict(armR=shapes(built(v,lambda:held(.42*w),lambda:m.arm(1,w))[0])) for v in VIEWS} for b,w in m.BUILDS.items()}
