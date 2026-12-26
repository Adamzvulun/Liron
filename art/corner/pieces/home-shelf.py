"""The shelf, as in the approved picture (art/rooms.py): books and a jug below, and above them the cup,
the medal and the shield once there are trophies. It hangs toward the first of its three places, so
that the cupboard under the last one hides little of it."""
from toon import at,beam,box,lathe,plate,tube
from _models import DARK,GOLD,TEAL,RED,disc

STATES=('trophies',)

def piece(state=None):
    with at(-.27,0,-.38):
        up=.8
        for z in(0,up):
            box(0,-.18,z,1.9,.4,.1,DARK)
            for s in(-1,1): beam((s*.68,-.05,z-.28),(s*.68,-.32,z),.07,DARK)
        x=-.8
        for c,h in((TEAL,.5),(RED,.42),(GOLD,.52),('#7A5A9C',.45)): box(x,-.18,.1,.13,.26,h,c,.7); x+=.145
        lathe(.5,-.18,.1,[(.09,0),(.18,.12),(.16,.26),(.065,.37),(.1,.44)],TEAL,18,lw=.8)
        if state=='trophies':
            with at(0,0,up+.1):
                lathe(-.6,-.18,0,[(.13,0),(.05,.08),(.05,.18),(.17,.3),(.2,.5)],GOLD,16,lw=.8)
                for s in(-1,1): tube([(-.6+s*x,-.18,z) for x,z in((.18,.44),(.26,.44),(.29,.38),(.25,.31),(.14,.27))],.025,GOLD,lw=.5)
                disc(-.12,-.2,.18,.17,.06,TEAL); disc(-.12,-.25,.18,.09,.04,GOLD,.6)
                plate(.35,-.2,0,[(-.2,.42),(-.2,.16),(0,0),(.2,.16),(.2,.42)],[],.07,RED); box(.35,-.25,.08,.05,.03,.28,GOLD,0); box(.35,-.25,.22,.28,.03,.05,GOLD,0)
