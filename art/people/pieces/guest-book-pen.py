"""The innkeeper's reed pen, held up with its nib inked and the house's red ribbon, in the hand on the viewer's right."""
import model as m
from _lean import VIEWS, built, shapes
PLACES=dict(pen_reed=dict(color='#D9B274'),pen_nib=dict(color='#2A1A10'),pen_ribbon=dict(color='#B5432F'))
def held(x,y=-.17):
    def p(t): return (x-.03+.25*t,y,.68+.82*t)
    m.limb([p(0),p(.86)],[.035,.035],'pen_reed'); m.limb([p(.86),p(.91),p(1.04)],[.035,.045,.006],'pen_nib',.7,flat=.5)
    a=p(.52); m.limb([p(.48),p(.56)],[.052,.052],'pen_ribbon',.7)
    for dx,dz in((-.12,-.24),(.09,-.27)): m.limb([(a[0],y-.05,a[2]),(a[0]+dx*.8,y-.05,a[2]+dz*.35),(a[0]+dx,y-.05,a[2]+dz)],[.022,.032,.026],'pen_ribbon',.6,flat=.4)
def piece(): return {b:{v:dict(armR=shapes(built(v,lambda:held(.42*w),lambda:m.arm(1,w))[0])) for v in VIEWS} for b,w in m.BUILDS.items()}
