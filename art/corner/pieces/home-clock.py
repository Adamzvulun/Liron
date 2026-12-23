"""A round wall clock in a wooden rim, four strokes for the hours."""
import math
from toon import at,box,ball
from _models import WOOD,GOLD,CREAM,disc

INK='#3B2418'

def piece(state=None):
    disc(0,-.05,0,.375,.1,WOOD); disc(0,-.105,0,.3,.01,CREAM,.8)
    def ray(deg,a,b,w):
        with at(0,-.115,0,ry=deg): box(0,0,a,w,.01,b-a,INK,0)
    for d in(0,90,180,270): ray(d,.21,.275,.045)
    ray(0,-.03,.21,.04); ray(120,-.03,.155,.05); ball(0,-.12,0,.04,GOLD,lw=.6)
