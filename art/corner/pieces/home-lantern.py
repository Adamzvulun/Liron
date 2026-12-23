"""The lantern on its wall bracket: the approved picture's lantern (toon.lantern), hung up."""
from toon import at,box,lathe,tube,ball
from _models import IRON,GOLD

STATES=('lit',)

def piece(state=None):
    box(0,-.03,-.3,.22,.06,.86,IRON); ball(0,-.07,.46,.05,GOLD,lw=.6); ball(0,-.07,-.2,.05,GOLD,lw=.6)
    tube([(0,-.04,.46),(0,-.2,.57),(0,-.36,.56),(0,-.4,.43)],.035,IRON,lw=.7)
    tube([(0,-.04,.0),(0,-.2,.14),(0,-.14,.44),(0,-.08,.46)],.022,IRON,lw=.5)
    with at(0,-.4,-.62,k=1.6):
        box(0,0,0,.34,.34,.07,IRON)
        if state=='lit': box(0,0,.07,.24,.24,.32,'#FFE08A',.8,1.6)
        else: box(0,0,.07,.24,.24,.32,'#9DA89B',.8)
        for x in(-.125,.125):
            for y in(-.125,.125): box(x,y,.07,.03,.03,.32,IRON,.4)
        lathe(0,0,.38,[(.27,0),(.05,.2),(.04,.27)],IRON,4,smooth=False); ball(0,0,-.03,.045,IRON,lw=.6)
