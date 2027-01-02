"""The carved screen (#1908): three folding panels of turned wood."""
from toon import at,beam,plate,rect,arch
from _models import WOOD,DARK,GOLD

import math
STAR=[((.09 if i%2==0 else .045)*math.sin(math.pi*i/4),(.09 if i%2==0 else .045)*math.cos(math.pi*i/4)) for i in range(8)][::-1]

def lattice(z,w,h,s):
    """crossed laths filling a frame w by h"""
    for i in range(1,int((w+h)/s)+1):
        o=i*s
        for m in(-1,1):
            a,b=max(0,o-h),min(w,o)
            if b-a>.02: beam((m*(a-w/2),0,z+o-a),(m*(b-w/2),0,z+o-b),.028,DARK,.02,lw=.35)

def piece(state=None):
    for x,y,r in((-.85,-.04,24),(0,-.06,-24),(.85,-.04,24)):
        with at(x,y,0,r):
            o=[(-.46,0),(-.46,2.35),(-.27,2.6),(0,2.78),(.27,2.6),(.46,2.35),(.46,0)][::-1]
            plate(0,0,0,o,[arch(0,1.0,.72,1.5,.3),rect(0,.3,.72,.52)],.09,WOOD); lattice(1.0,.7,1.32,.17); lattice(.31,.7,.5,.13)
            plate(0,-.05,.9,rect(0,-.02,.8,.05),[],.02,GOLD,.4); plate(0,-.055,2.6,STAR,[],.02,GOLD,.3)
