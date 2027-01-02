"""The telegraph table (#1957): a key, a sounder, a reel of paper tape and a lamp that lights."""
from toon import at,box,beam,cyl,lathe,tint
from _models import WOOD,DARK,GOLD

STATES=('lit',)
PEARL,INK_='#F3E6CE','#3B2A20'

def piece(state=None):
    on=state=='lit'; w,d,h,T=1.65,.8,.78,.9
    # the table (rooms.py)
    for s in(-1,1):
        for r in(-1,1): box(s*(w/2-.16),r*(d/2-.14),0,.11,.11,h,tint(WOOD,.75))
    box(0,0,h*.72,w-.3,d-.24,h*.2,tint(WOOD,.8)); box(0,0,h,w,d,.12,WOOD)
    box(-.45,.05,T,.62,.4,.09,DARK)
    for s in(-1,1):
        with at(-.45+s*.13,.1,T+.09): lathe(0,0,0,[(.09,0),(.09,.2)],'#C8453A',14,lw=.6); lathe(0,0,.2,[(.1,0),(.1,.03)],GOLD,14,lw=.4)
    # the key (tower_rooms.py)
    with at(.35,-.12,T,-14,.62):
        box(0,0,0,.9,.42,.07,DARK); box(-.02,0,.16,.62,.07,.05,GOLD,.8); [box(x,0,.07,.07,.12,.1,GOLD,.6) for x in(-.2,.1)]; cyl(.32,0,.1,.03,.1,GOLD,n=10,lw=.5); cyl(.34,0,.21,.1,.05,'#22140E',n=16,lw=.8)
    with at(.38,.22,T): box(0,0,0,.6,.22,.06,DARK); box(-.2,0,.06,.05,.05,.5,GOLD,.5); cyl(-.2,-.05,.5,.24,.05,PEARL,rot=(90,0,0),n=24); cyl(-.2,-.1,.5,.08,.03,GOLD,rot=(90,0,0),n=14,lw=.5)
    tape=[(.18,.12,T+.26),(-.02,-.02,T+.1),(-.3,-.41,T+.03),(-.3,-.43,T-.62)]
    for a,b in zip(tape,tape[1:]): beam(a,b,.1,PEARL,.014,.5)
    for i,l in enumerate((.02,.05,.02,.02,.05)): box(-.3,-.452,T-.56+.1*i,.03,.012,l,INK_,0)
    with at(.7,.2,T): lathe(0,0,0,[(.09,0),(.09,.05),(.06,.09)],GOLD,12,lw=.6); lathe(0,0,.09,[(.06,0),(.1,.1),(.05,.22)],'#FFE08A' if on else '#D9A05A',12,em=1.4 if on else .1,lw=.6); lathe(0,0,.3,[(.05,0),(.01,.06)],GOLD,12,lw=.4)
