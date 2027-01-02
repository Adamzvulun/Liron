"""The brass telescope on three legs (#1957)."""
import math
from toon import at,ball,beam,cyl,lathe,R
from _models import WOOD,DARK,GOLD

def piece(state=None):
    for a in(90,210,330): beam((.62*math.cos(R(a)),.62*math.sin(R(a)),0),(0,0,1.25),.08,DARK); ball(.62*math.cos(R(a)),.62*math.sin(R(a)),.04,.05,GOLD,lw=.4,n=10)
    lathe(0,0,1.18,[(.12,0),(.14,.1),(.07,.2)],GOLD,14,lw=.7); lathe(0,0,.55,[(.24,0),(.24,.03)],WOOD,16,lw=.6)
    with at(0,0,1.45,10,1,0,58):   # side on, as in the sample
        for z,h,r,c in((-.7,.42,.09,GOLD),(-.3,.62,.125,'#8A5530'),(.3,.72,.165,'#8A5530')): cyl(0,0,z,r,h,c,n=20)
        for z,r in((-.74,.115),(-.32,.14),(.28,.18),(.98,.195)): cyl(0,0,z,r,.07,GOLD,n=20,lw=.6)
        cyl(0,0,1.05,.16,.01,'#CFE0D8',n=20,lw=.4); cyl(.17,0,-.1,.04,.4,GOLD,n=10,lw=.5)
