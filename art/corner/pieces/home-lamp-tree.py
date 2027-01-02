"""The lamp tree (#1908): a brass stand with seven lamps of colored glass, on one square."""
import math
from toon import lathe,tube,tint,R
from _models import GOLD,TEAL,RED

STATES=('lit',)
GLASS=(RED,TEAL,'#F0932E','#7A5A9C','#6B9443','#C0587A',GOLD)

def lamp(x,y,z,c,k,lit):
    tube([(x,y,z+.5*k),(x,y,z+.74*k)],.012,GOLD,lw=.3)
    lathe(x,y,z,[(.02*k,-.05*k),(.09*k,0),(.19*k,.13*k),(.19*k,.24*k),(.1*k,.36*k)],tint(c,1.25) if lit else tint(c,.6),10,em=1.1 if lit else 0,smooth=False)
    lathe(x,y,z+.34*k,[(.12*k,0),(.12*k,.05*k),(.03*k,.16*k)],GOLD,10,lw=.6); lathe(x,y,z+.17*k,[(.196*k,0),(.196*k,.035*k)],GOLD,10,lw=.4)

def piece(state=None):
    lit=state=='lit'
    lathe(0,0,0,[(.36,0),(.36,.05),(.16,.13),(.06,.24),(.05,1.4),(.09,1.46),(.05,1.54),(.045,2.85),(.09,2.92),(.01,3.12)],GOLD,20)
    for i in range(4):
        a=R(90*i+28); x,y=.5*math.cos(a),.5*math.sin(a); tube([(0,0,1.75),(x*.5,y*.5,1.62),(x*.9,y*.9,1.8),(x,y,2.02)],.032,GOLD,.02,lw=.6); lamp(x,y,1.2,GLASS[i],1.05,lit)
    for i in range(3):
        a=R(120*i-35); x,y=.36*math.cos(a),.36*math.sin(a); tube([(0,0,2.55),(x*.5,y*.5,2.46),(x*.9,y*.9,2.6),(x,y,2.78)],.028,GOLD,.02,lw=.6); lamp(x,y,2.08,GLASS[4+i],.92,lit)
