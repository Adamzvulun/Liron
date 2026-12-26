"""A long low seat with a gold mattress and three cushions along its back."""
import math
from toon import at,box,add,lathe,plate,rect
from _models import WOOD,DARK,GOLD,RED

TEAL='#1F6E78'

def pillow(x,y,z,c):
    """an upright cushion, thick in the middle, leaning back"""
    def ring(k,yy):
        q=[]
        for i in range(32):
            a=2*math.pi*(i+.5)/32; C,S=math.cos(a),math.sin(a); f=lambda t:math.copysign(abs(t)**.5,t)
            q.append((k*.37*f(C),yy,.33+k*.33*f(S)))
        return q
    n=12; rs=[ring(max(.02,math.sin(math.pi*j/n)**.8),-.17*math.cos(math.pi*j/n)) for j in range(n+1)]
    with at(x,y,z,rx=-4):
        add([p for r in rs for p in r],[(j*32+i,j*32+(i+1)%32,(j+1)*32+(i+1)%32,(j+1)*32+i) for j in range(n) for i in range(32)],c,smooth=True)
        lathe(0,-.16,.33,[(.055,0),(.055,.03),(.01,.05)],GOLD,12,lw=.6,rot=(90,0,0))

def piece(state=None):
    box(0,0,0,2.5,.8,.42,DARK)
    for x in(-.8,0,.8): plate(x,-.41,.09,rect(0,0,.66,.24),[],.02,WOOD,.7)
    for x in(-.42,.42): box(x,.4,.0,.03,.01,.42,'#4A2E1E',0)
    box(0,0,.42,2.46,.78,.2,GOLD)
    for x,c in((-.8,TEAL),(0,RED),(.8,TEAL)): pillow(x,.2,.6,c)
