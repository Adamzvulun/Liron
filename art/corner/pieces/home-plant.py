"""The potted plant of the approved picture (art/rooms.py), on one square, its leaves full and upright."""
import math
from toon import at,add,cyl,lathe,tint,R

def leaf(a,L,m,t,w,c):
    """from the pot out at angle a: its middle m high, its tip L out and t high, folded along the rib"""
    with at(0,0,.48,a): add([(.04,0,0),(L*.55,-w,m+.05),(L,0,t),(L*.55,w,m+.05),(L*.62,0,m)],[(0,1,4),(1,2,4),(2,3,4),(3,0,4)],c,.8)

def piece(state=None):
    lathe(0,0,0,[(.26,0),(.37,.44),(.42,.44),(.42,.55),(.32,.55)],'#C2703F',20); cyl(0,0,.47,.34,.04,'#4A3022',n=20,lw=.5)
    g='#6B9443'
    for i,a in enumerate((20,92,164,236,308)): leaf(a,.56,.36,(.5,.62,.56,.4,.5)[i],.14,tint(g,(1,.88,1.1,.95,1.12)[i]))
    for i,a in enumerate((56,146,236,326)): leaf(a,.34,.62,(1.12,1.0,.86,1.05)[i],.15,tint(g,(.92,1.12,1,1.08)[i]))
    leaf(100,.1,.66,1.32,.13,tint(g,1.04))
