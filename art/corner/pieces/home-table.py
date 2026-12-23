"""The table, a bowl of the market's fruit on it (art/rooms.py's table, higher)."""
from toon import box,ball,lathe,tint,tube
from _models import WOOD,TEAL,GOLD,RED

def piece(state=None):
    w=1.62
    for x in(-.66,.66):
        for y in(-.66,.66): box(x,y,0,.16,.16,.8,tint(WOOD,.75))
    box(0,0,.62,w-.26,w-.26,.18,tint(WOOD,.8)); box(0,0,.8,w,w,.13,WOOD)
    lathe(0,0,.93,[(.16,0),(.18,.05),(.36,.2),(.4,.26),(.35,.26),(.2,.16),(.01,.15)],TEAL,24,lw=.8)
    for x,y,z,r,c in((-.02,.17,.3,.15,'#D9552F'),(-.17,-.02,.31,.15,'#E08A3C'),(.17,.0,.31,.15,GOLD),(0,-.16,.29,.14,RED),(0,.02,.45,.14,'#E08A3C')): ball(x,y,.93+z,r,c,lw=.7)
    tube([(0,.02,1.5),(.02,.02,1.57)],.018,'#4A3022',lw=.5)
