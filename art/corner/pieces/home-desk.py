"""The writing desk, as in the approved picture (art/rooms.py), without its stool: an open book, a candle and ink."""
from toon import at,add,ball,beam,box,cyl,lathe,tint
from _models import WOOD,PALE,GOLD,CREAM

def book(w,d,c):
    box(0,0,0,w+.08,d+.08,.04,c)
    for s in(-1,1):
        add([(0,-d/2,.05),(s*w/2,-d/2,.09),(s*w/2,d/2,.09),(0,d/2,.05),(0,-d/2,.1),(s*w*.25,-d/2,.17),(s*w/2,-d/2,.12),(s*w/2,d/2,.12),(s*w*.25,d/2,.17),(0,d/2,.1)],[t if s>0 else t[::-1] for t in((4,5,8,9),(5,6,7,8),(0,1,6,5,4),(1,2,7,6))],CREAM,.8)
        for k in range(4): add([(s*w*.07,-d*.33+k*d*.18,.135),(s*w*.23,-d*.33+k*d*.18,.18),(s*w*.23,-d*.33+k*d*.18+.03,.18),(s*w*.07,-d*.33+k*d*.18+.03,.135)],[(0,1,2,3) if s>0 else (3,2,1,0)],'#8A6A4A',0)

def piece(state=None):
    w,d,h=1.74,.87,.85
    for x in(-1,1):
        for y in(-1,1): box(x*(w/2-.15),y*(d/2-.13),0,.13,.13,h,tint(WOOD,.75))
    box(0,0,h*.72,w-.28,d-.22,h*.2,tint(WOOD,.8)); box(0,0,h,w,d,.12,WOOD)
    box(.32,-d/2+.05,.58,.74,.06,.25,PALE,.8); ball(.32,-d/2-.01,.7,.05,GOLD,lw=.6)
    with at(-.06,-.05,.97,4): book(.72,.5,'#7A5A9C')
    with at(-.66,.2,.97): cyl(0,0,0,.13,.04,GOLD,lw=.7,n=16); cyl(0,0,.03,.055,.28,CREAM,n=12,lw=.7); lathe(0,0,.31,[(.02,0),(.06,.07),(.01,.2)],'#FFC24D',10,em=1.6,lw=.6)
    lathe(.62,.17,.97,[(.1,0),(.13,.05),(.1,.14),(.05,.16)],'#34489A',8,.8,smooth=False); beam((.63,.17,1.1),(.79,.24,1.5),.05,CREAM,lw=.6)
