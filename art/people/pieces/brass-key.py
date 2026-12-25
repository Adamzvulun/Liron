"""The keyer's straight key on its wooden base, held out in the hand on the viewer's right."""
import model as m
from _lean import VIEWS, built, shapes
PLACES=dict(key_brass=dict(color='#E9A93A'),key_knob=dict(color='#2A1A14'),key_base=dict(color='#9A6234'))
def held(x,y=-.24,z=.75):
    x+=.08
    m.box(x,y,z,.44,.2,.08,m.place('key_base'))
    m.wedge([(x-.01,y-.06,z+.08),(x+.09,y-.06,z+.08),(x+.04,y+.06,z+.08),(x+.04,y,z+.19)],'key_brass',.7)
    m.limb([(x-.18,y,z+.14),(x+.16,y,z+.2)],[.03,.03],'key_brass',.8)
    m.loft([(z+.19,.05,.05,x+.16,y),(z+.25,.085,.085,x+.16,y),(z+.3,.045,.045,x+.16,y)],'key_knob',.8)
def piece(): return {b:{v:dict(armR=shapes(built(v,lambda:held(.42*w),lambda:m.arm(1,w))[0])) for v in VIEWS} for b,w in m.BUILDS.items()}
