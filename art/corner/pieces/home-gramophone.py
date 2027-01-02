"""The gramophone (#1957). Playing, its arm is on the record and its horn is warm."""
from toon import at,box,beam,cyl,lathe,tube
from _models import WOOD,DARK,GOLD,RED,diamonds

STATES=('playing',)

def flat(prof,c,n,lw,em=0): lathe(0,0,.76,prof,c,n,lw=lw,em=em,smooth=False)

def piece(state=None):
    on=state=='playing'
    box(0,0,0,.95,.8,.12,DARK)
    for x in(-1,1):
        for y in(-1,1): beam((x*.36,y*.3,.72),(x*.42,y*.35,.1),.08,DARK)
    box(0,0,.7,1.0,.84,.09,DARK); box(0,0,.79,.86,.74,.34,WOOD); box(0,0,1.13,.94,.82,.06,DARK); diamonds(-.36,.36,.96,-.378,.07,('#F3E6CE',GOLD),4)
    cyl(0,-.04,1.19,.33,.035,'#2A1A16',n=32,lw=.7); cyl(0,-.04,1.225,.12,.006,RED,n=20,lw=.4); tube([(.43,.02,.95),(.55,.02,.95),(.55,.02,.82)],.022,'#3B2A20',lw=.4)
    tube([(.3,.3,1.2),(.32,.3,1.34),(.16,.02,1.3) if on else (.42,-.04,1.34)],.03,GOLD,lw=.5); tube([(.3,.3,1.3),(.3,.36,1.62),(.18,.3,1.86)],.06,GOLD,.075,lw=.7)
    # the horn, opening toward the room
    with at(.18,.3,1.84,24,.85,66):   # toward the player, and within its square
        lathe(0,0,0,[(.07,0),(.12,.25),(.24,.5),(.44,.68),(.66,.76)],GOLD,9,smooth=False)
        flat([(.62,0),(.62,.004)],'#F0B13C' if on else '#D08A2E',9,.6,.5 if on else 0); flat([(.36,.006),(.36,.01)],'#D08A2E' if on else '#A8622A',9,.4,.5 if on else 0); flat([(.15,.012),(.15,.016)],'#3B2418',9,.4)
