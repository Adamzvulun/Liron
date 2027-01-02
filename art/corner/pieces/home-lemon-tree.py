"""The lemon tree (#1908): full of fruit, in a tiled pot."""
import math, random
from toon import at,lathe,cyl,plate,tube,ball,bush,R

LEAF='#4F8038'

def piece(state=None):
    lathe(0,0,0,[(.6,0),(.6,.72),(.69,.74),(.69,.86),(.56,.86)],'#F3E6CE',8,smooth=False)
    for i in range(8):
        a=45*i; r=.558
        with at(r*math.cos(R(a)),r*math.sin(R(a)),.37,a+90): plate(0,0,0,[(-.13,0),(0,-.2),(.13,0),(0,.2)],[],.05,'#2A8C96' if i%2 else '#C8453A',.5)
    cyl(0,0,.8,.55,.05,'#4A3022',n=20,lw=.5)
    tube([(0,0,.8),(.05,0,1.25),(-.03,0,1.7),(.02,0,2.1)],.085,'#7A5636',.05); tube([(-.02,0,1.55),(.3,-.05,1.95)],.05,'#7A5636',.03,lw=.7)
    bush(0,0,1.75,.74,LEAF,3); s=random.Random(8)
    for i in range(17):
        t=R(s.uniform(180,360)) if i<13 else R(s.uniform(0,180)); e=s.uniform(-.05,1.05); r=.9
        ball(r*math.cos(t)*math.cos(e),r*.85*math.sin(t)*math.cos(e),1.96+r*math.sin(e),.095,'#F2CB3E',(1,1,1.25),lw=.7,n=10)
