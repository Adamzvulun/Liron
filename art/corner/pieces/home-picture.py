"""The framed map, as in the approved picture (art/rooms.py), sized to hang between its neighbors."""
import math
from toon import at,box,plate,rect,tube
from _models import DARK,CREAM,RED

def piece(state=None):
    with at(-.03,0,-.3,k=(.72,1,.72)):
        plate(0,-.05,0,rect(0,0,1.35,.95),[],.1,DARK); plate(0,-.11,.08,rect(0,0,1.15,.79),[],.03,CREAM,.6)
        plate(-.23,-.13,.25,[(-.2,0),(.02,-.04),(.3,.05),(.26,.22),(.02,.3),(-.18,.2)],[],.01,'#A9C98A',.5)
        tube([(-.37+.17*i,-.15,.35+.13*math.sin(i*1.05)) for i in range(6)],.018,'#8A3A22',lw=0)
        for a in(45,-45): box(.4,-.13,.58,.05,.02,.2,RED,0,ry=a)
